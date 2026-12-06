// Fotos do pedido: a foto da lista escrita à mão ou do material (até 5 por pedido). Guardadas como os outros arquivos
// do app (reduzidas e no depósito de arquivos do aparelho, como a foto da nota na compra); o pedido leva só os ids
// (campo `fotos`). Quem vê o pedido vê as fotos: a miniatura abre a foto grande.
// Na cotação, quando o celular manda arquivo junto com o texto (navigator.canShare com files), o comprador manda a
// mensagem com as fotos; quando não manda, a mensagem avisa que tem foto e o app oferece salvar as fotos.

import * as dados from '../../dados.js';
import { html, folha, aviso, reduzirImagem } from '../../ui.js';
import { entregarArquivo, nomeLimpo } from '../../compartilhar.js';
import { fotosDoPedido, FOTOS_POR_PEDIDO } from '../../nucleo/pedidos.js';

export { FOTOS_POR_PEDIDO };

/** Endereço que pode ir para o src de uma imagem: só o blob: do próprio aparelho. */
export function enderecoLocal(endereco) {
  return typeof endereco === 'string' && /^blob:/.test(endereco) ? endereco : '';
}

/**
 * Fotos de um pedido (ou de vários) prontas para a tela: [{id, endereco}] das que estão neste aparelho, e quantas
 * faltam (foto que veio de outro aparelho e ainda não chegou).
 * @param {string[]} ids
 * @returns {Promise<{fotos: Array<{id: string, endereco: string}>, faltam: number}>}
 */
export async function fotosParaTela(ids) {
  const lista = [...new Set((ids || []).filter((id) => typeof id === 'string' && dados.idValido(id)))];
  const enderecos = await Promise.all(lista.map((id) => dados.enderecoDoArquivo(id).catch(() => null)));
  const fotos = [];
  lista.forEach((id, i) => {
    const endereco = enderecoLocal(enderecos[i]);
    if (endereco) fotos.push({ id, endereco });
  });
  return { fotos, faltam: lista.length - fotos.length };
}

/** Ids das fotos de todos os pedidos (sem repetir). */
export function fotosDosPedidos(pedidos) {
  return [...new Set((pedidos || []).flatMap((p) => fotosDoPedido(p && p.fotos)))];
}

/**
 * Miniaturas das fotos. Cada uma é um botão que abre a foto grande (ação `ver-foto`, com data-foto).
 * `extras(foto, i)`: botões embaixo de cada miniatura (tirar, ler a foto).
 * @param {Array<{id: string, endereco: string}>} fotos
 * @param {{extras?: (foto: object, i: number) => any, faltam?: number}} [o]
 */
export function miniaturas(fotos, o = {}) {
  if (!fotos.length && !o.faltam) return '';
  return html`<ul class="compras-fotos" data-fotos>${fotos.map((f, i) => html`<li class="compras-foto-item" data-foto-item="${f.id}">
      <button class="compras-miniatura" type="button" data-acao="ver-foto" data-foto="${f.id}" aria-label="${`Ver a foto ${i + 1} grande`}">
        <img src="${enderecoLocal(f.endereco)}" alt="${`Foto ${i + 1} do pedido`}" decoding="async">
      </button>
      ${o.extras ? o.extras(f, i) : ''}
    </li>`)}</ul>
    ${o.faltam ? html`<p class="mudo pequeno" data-fotos-faltam>${o.faltam === 1 ? '1 foto ainda não chegou a este aparelho.' : `${o.faltam} fotos ainda não chegaram a este aparelho.`}</p>` : ''}`;
}

/** A foto grande, numa folha por cima da tela. */
export function abrirFotoGrande(endereco, titulo = 'Foto do pedido') {
  const src = enderecoLocal(endereco);
  if (!src) return null;
  return folha({
    titulo,
    conteudo: html`<div class="pilha-p" data-foto-grande><img class="compras-foto-grande" src="${src}" alt="${titulo}"></div>`,
  });
}

/** Ação `ver-foto` para uma lista de fotos já na tela ({id, endereco}). */
export function acaoVerFoto(fotos) {
  return (el) => {
    const f = fotos.find((x) => x.id === el.dataset.foto);
    if (f) abrirFotoGrande(f.endereco);
  };
}

/** A imagem abre neste aparelho? Bytes quebrados com tipo de foto não abrem (nem pelo createImageBitmap, nem pela Image). */
async function imagemAbre(arquivo) {
  if (typeof document === 'undefined') return true;
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(arquivo);
      const abre = bitmap.width > 0 && bitmap.height > 0;
      if (typeof bitmap.close === 'function') bitmap.close();
      if (abre) return true;
    } catch { /* tenta pela Image (o SVG, por exemplo) */ }
  }
  const endereco = URL.createObjectURL(arquivo);
  try {
    return await new Promise((resolver) => {
      const img = new Image();
      img.onload = () => resolver((img.naturalWidth || 0) > 0 && (img.naturalHeight || 0) > 0);
      img.onerror = () => resolver(false);
      img.src = endereco;
    });
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

/** O aviso de quando a foto escolhida não abre. */
export const TEXTO_FOTO_NAO_ABRIU = 'Esta foto não abriu. Tire outra.';

/**
 * Prepara a foto escolhida para o pedido: só imagem que abre, reduzida (1600 px, JPEG), como a foto da nota.
 * @param {File} arquivo
 * @returns {Promise<{blob: Blob, nome: string}|{naoAbriu: true}|null>} null: não é imagem; naoAbriu: a imagem não abre
 */
export async function prepararFoto(arquivo) {
  if (!(arquivo instanceof Blob) || !/^image\//.test(arquivo.type || '')) return null;
  if (!(await imagemAbre(arquivo))) return { naoAbriu: true };
  const blob = await reduzirImagem(arquivo);
  const nome = nomeLimpo(`${String(arquivo.name || 'foto-do-pedido').replace(/\.[a-z0-9]+$/i, '')}.jpg`);
  return { blob, nome };
}

/** Os arquivos das fotos (File), para mandar junto com a mensagem. */
export async function arquivosDasFotos(ids) {
  const saida = [];
  for (const [i, id] of (ids || []).entries()) {
    const [blob, info] = await Promise.all([dados.lerArquivo(id).catch(() => null), dados.infoArquivo(id).catch(() => null)]);
    if (!blob) continue;
    const tipo = blob.type || (info && info.tipo) || 'image/jpeg';
    try {
      saida.push(new File([blob], nomeLimpo((info && info.nome) || `foto-${i + 1}.jpg`), { type: tipo }));
    } catch { /* aparelho sem File: fica sem esta foto */ }
  }
  return saida;
}

/**
 * Este aparelho manda arquivo junto com o texto (navigator.share com files)? Sem a lista, confere com uma foto de teste.
 * @param {File[]} [arquivos]
 * @returns {boolean}
 */
export function podeMandarArquivos(arquivos) {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
    const files = arquivos && arquivos.length ? arquivos : [new File([new Uint8Array([0xff, 0xd8, 0xff])], 'foto.jpg', { type: 'image/jpeg' })];
    return navigator.canShare({ files }) === true;
  } catch {
    return false;
  }
}

/**
 * Manda o texto com as fotos pela folha de compartilhar do aparelho (a pessoa escolhe o WhatsApp e a loja).
 * Precisa ser chamada direto do toque. Devolve 'mandou', 'desistiu' ou 'falhou' (o toque já passou, o aparelho
 * recusou).
 * @param {{texto: string, arquivos: File[], titulo?: string}} o
 * @returns {Promise<'mandou'|'desistiu'|'falhou'>}
 */
export async function mandarComFotos(o) {
  try {
    await navigator.share({ text: o.texto, files: o.arquivos, title: o.titulo || undefined });
    return 'mandou';
  } catch (erro) {
    if (erro && erro.name === 'AbortError') return 'desistiu';
    return 'falhou';
  }
}

/** Salva as fotos no aparelho (uma por uma), para o comprador mandar à loja. */
export async function salvarAsFotos(ids, base = 'foto-do-pedido') {
  let salvas = 0;
  for (const [i, id] of (ids || []).entries()) {
    const blob = await dados.lerArquivo(id).catch(() => null);
    if (!blob) continue;
    const r = await entregarArquivo({ blob, nome: `${base}-${i + 1}.jpg`, soBaixar: true, avisar: false });
    if (r.como === 'baixado' || r.como === 'compartilhado') salvas += 1;
  }
  if (!salvas) aviso('Este aparelho não deixou salvar as fotos aqui. Abra o app direto no navegador e tente de novo.', { tipo: 'erro' });
  else aviso(salvas === 1 ? 'Foto salva no aparelho.' : `${salvas} fotos salvas no aparelho.`, { tipo: 'ok' });
  return salvas;
}
