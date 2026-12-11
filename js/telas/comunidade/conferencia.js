// Comunidade: a conferência de cada foto antes de publicar (desenho, seção 3.5, passo 2, e 7.5).
//
// Uma tela por foto: a foto grande; os 4 desenhos em linha, cada um com o nome escrito; a linha "Veja se aparece algum
// destes."; e dois botões grandes, "Nada disso aparece" (a única coisa que deixa a foto conferida) e "Aparece: borrar"
// (abre o editor). Não é lista de caixas para marcar.
//
// A IA que só avisa: só com a permissão da pessoa (aceite `iaNasFotos`) e a parte `iaNasFotos` ligada pelo dono. A foto
// já redesenhada vai ao servidor, que devolve só códigos de uma lista fechada; a frase é do app. A IA não decide nada:
// os dois botões são os de sempre, e a foto só fica conferida pelo toque da pessoa.

import { html } from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { MAXIMO_DA_FOTO_DA_IA } from '../../servicos/comunidade/servidor.js';
import { NOMES_DA_CONFERENCIA, desenhoDaConferencia } from './desenhos-das-diretrizes.js';
import { t } from './textos.js';

/** Os códigos que a IA pode devolver (seção 5.4). Qualquer outro é jogado fora. */
export const CODIGOS_DA_IA = Object.freeze(['placa', 'numero-de-casa', 'rosto-de-menor', 'documento', 'contato-na-imagem', 'nome-de-rua']);

/**
 * A IA pode olhar as fotos? Só com o aceite da pessoa e a parte ligada pelo dono.
 * @param {object|null} estado o estado do espaço (porta.estado())
 */
export function iaPodeOlhar(estado) {
  if (!estado || typeof estado !== 'object') return false;
  const aceites = estado.aceites && typeof estado.aceites === 'object' ? estado.aceites : {};
  const partes = estado.partes && typeof estado.partes === 'object' ? estado.partes : {};
  return aceites.iaNasFotos != null && partes.iaNasFotos === true;
}

/** Os códigos da resposta, só os da lista fechada, sem repetir. */
export function codigosDaResposta(resposta) {
  const lista = resposta && Array.isArray(resposta.avisos) ? resposta.avisos : [];
  const saida = [];
  for (const item of lista) {
    const codigo = typeof item === 'string' ? item : (item && typeof item.codigo === 'string' ? item.codigo : '');
    if (CODIGOS_DA_IA.includes(codigo) && !saida.includes(codigo)) saida.push(codigo);
  }
  return saida;
}

/** A foto cabe no que a IA aceita? Se não couber, sai uma cópia menor (só para a IA; nada é guardado). */
async function fotoParaAIA(blob) {
  if (blob.type === 'image/jpeg' && blob.size <= MAXIMO_DA_FOTO_DA_IA) return blob;
  const bitmap = await createImageBitmap(blob);
  try {
    const escala = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * escala));
    canvas.height = Math.max(1, Math.round(bitmap.height * escala));
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const qualidade of [0.8, 0.65, 0.5]) {
      const menor = await new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', qualidade));
      if (menor && menor.size <= MAXIMO_DA_FOTO_DA_IA) return menor;
    }
  } finally {
    if (typeof bitmap.close === 'function') bitmap.close();
  }
  throw new Error('foto grande para a IA');
}

/**
 * Pede à IA os avisos de uma foto. Nunca lança: qualquer falha vira `naoOlhou`.
 * @param {Blob} blob a foto já redesenhada (a grande)
 * @returns {Promise<{situacao: 'avisos'|'nada'|'demonstracao'|'naoOlhou', avisos: string[]}>}
 */
export async function avisosDaIA(blob) {
  try {
    const resposta = await porta.conferirFoto(await fotoParaAIA(blob));
    if (resposta && resposta.demonstracao === true) return { situacao: 'demonstracao', avisos: [] };
    if (!resposta || resposta.semInternet === true || !Array.isArray(resposta.avisos)) return { situacao: 'naoOlhou', avisos: [] };
    const avisos = codigosDaResposta(resposta);
    return { situacao: avisos.length ? 'avisos' : 'nada', avisos };
  } catch {
    return { situacao: 'naoOlhou', avisos: [] };
  }
}

/**
 * O que a IA disse, para a área em cima da foto (vazia quando a IA não olha).
 * @param {{situacao: string, avisos?: string[]}|null} ia
 */
export function blocoDaIA(ia) {
  if (!ia || !ia.situacao) return '';
  if (ia.situacao === 'olhando') return html`<p class="mudo esp-ia-linha">${t('ia.olhando')}</p>`;
  if (ia.situacao === 'naoOlhou') return html`<p class="mudo esp-ia-linha">${t('ia.naoOlhou')}</p>`;
  if (ia.situacao === 'demonstracao') return html`<p class="mudo esp-ia-linha">${t('demo.ia')}</p>`;
  if (ia.situacao !== 'avisos' || !Array.isArray(ia.avisos) || !ia.avisos.length) return '';
  return html`<div class="esp-ia-avisos" data-esp-ia-avisos="${ia.avisos.join(' ')}">
    <ul class="esp-ia-lista">
      ${ia.avisos.map((codigo) => html`<li data-esp-ia-aviso="${codigo}">${t(`ia.aviso.${codigo}`)}</li>`)}
    </ul>
    <p class="esp-ia-decide">${t('ia.soAvisa')}</p>
  </div>`;
}

/**
 * A conferência de uma foto: a IA (se olha), o aviso de fachada, a foto grande, os 4 desenhos com o nome e a linha.
 * Os dois botões ficam com quem usa (revisar.js põe na barra fixa de baixo: `conf-nada` e `conf-borrar`).
 * @param {{url: string, alt?: string, n: number, total: number, fachada?: boolean, ia?: object|null, conferida?: boolean}} o
 */
export function blocoDaConferencia({ url, alt = '', n, total, fachada = false, ia = null, conferida = false }) {
  return html`<section class="esp-conf" data-esp-conf="${n}" data-esp-conferida="${conferida ? 'sim' : 'nao'}" aria-labelledby="esp-conf-titulo">
    <h2 class="esp-passo-titulo" id="esp-conf-titulo">${t('revisar.foto', { n, total })}</h2>
    <div class="esp-ia" data-esp-ia aria-live="polite">${blocoDaIA(ia)}</div>
    ${fachada ? html`<p class="esp-conf-fachada" data-esp-fachada>${t('conf.fachada')}</p>` : ''}
    <div class="esp-conf-foto">
      <img src="${url}" alt="${alt || t('revisar.foto', { n, total })}" data-esp-conf-foto>
    </div>
    <p class="esp-conf-linha">${t('conf.linha')}</p>
    <ul class="esp-conf-desenhos" role="list">
      ${NOMES_DA_CONFERENCIA.map((nome) => html`<li class="esp-conf-item" data-esp-conf-item="${nome}">
        ${desenhoDaConferencia(nome)}
        <span>${t(`conf.${nome}`)}</span>
      </li>`)}
    </ul>
  </section>`;
}

/** A conferência de fachada vale para esta publicação? (Serviço feito e Obra, ou lugar "É meu" ou "De um cliente".) */
export function pedeFachada(rascunho) {
  if (!rascunho) return false;
  if (rascunho.tipo === 'trabalho' || rascunho.tipo === 'obra') return true;
  const lugar = rascunho.campos && rascunho.campos.extra ? rascunho.campos.extra.lugar : null;
  return lugar === 'meu' || lugar === 'cliente-deixou';
}
