// Cofre (área trancada): a parte que busca e decifra. Usa crypto.subtle; as regras puras ficam em js/nucleo/cofre.js
// e a tela em js/telas/cofre.js. O formato está no contrato de dados ("Cofre").
//
// - O cofre publicado (conteudo/cofre.json) é buscado ao lado do app, sempre conferido com o servidor
//   (cache: 'no-cache'); o service worker não guarda esse arquivo. Sem rede, nem pede.
// - A pessoa digita a senha uma vez. A chave da senha (PBKDF2-SHA256 → AES-GCM 256) nasce no aparelho, não pode ser
//   extraída e serve só para decifrar. Confere o texto fixo, desembrulha as chaves de dados, busca e decifra os
//   arquivos e traz os dados para o banco do aparelho em UMA transação (tudo com doCofre: nada sincroniza).
// - A senha nunca é gravada, nem enviada, nem escrita em log. Do cofre fica guardada só a chave dos arquivos de
//   baixar, como CryptoKey não extraível, no registro "cofre" da casa.
// - "Trancar de novo" apaga do aparelho o orçamento do projeto e a chave dos arquivos. Os dados de compra e os
//   fornecedores que já entraram ficam.
// - Senha errada: aviso simples e nada abre. Depois de 5 erros seguidos, espera de 30 segundos (a mesma regra e o
//   mesmo relógio ancorado da senha de liberação, com a contagem própria do cofre).
// - Arquivo para baixar: busca o arquivo cifrado, decifra na memória e entrega por compartilhamento ou download.
//   O arquivo decifrado não é guardado em lugar nenhum.

import * as dados from './dados.js';
import * as tempo from './tempo.js';
import { podeFazer } from './permissoes.js';
import { entregarArquivo } from './compartilhar.js';
import {
  validarCofre, resumoDoCofre, urlDoCofreSegura, registrosDoOrcamentoProjeto, registrosDosDadosDeCompra,
  idDoCofre, idDoOrcamentoProjeto, chaveDoFornecedor, TEXTO_DE_CONFERENCIA, TAMANHO_DO_IV, TAMANHO_DA_CHAVE,
} from './nucleo/cofre.js';
import { normalizarSenha, lerTentativas, esperaRestante, ancorarEspera, aposErro, aposAcerto } from './nucleo/liberacao.js';

const COLECAO = 'cofre';
// Resumo do cofre publicado da última vez que o app olhou (sem nada secreto): { itens, arquivos }.
const CHAVE_DO_PUBLICADO = 'cofre-publicado';
// Senhas erradas seguidas e o fim da espera: { erros, liberaEm }.
const CHAVE_DAS_TENTATIVAS = 'cofre-tentativas';
// Fila do aparelho: duas abas não conferem a senha nem gravam o cofre ao mesmo tempo.
const FILA = 'goi-cofre';

/** Textos simples para cada motivo de não abrir. */
export const TEXTOS = Object.freeze({
  'senha-errada': 'Senha errada. Confira e tente de novo.',
  espere: 'Muitas tentativas. Espere um pouco e tente de novo.',
  'sem-rede': 'Sem internet agora. Para abrir o cofre, conecte e tente de novo.',
  'sem-arquivo': 'Os arquivos do cofre não foram encontrados. Tente de novo mais tarde.',
  invalido: 'O cofre publicado tem um problema e não abriu. Avise quem publica o app.',
  vazio: 'Não há cofre publicado para esta obra.',
  'sem-cifra': 'Este navegador não consegue abrir o cofre. Abra o app pelo endereço seguro (https).',
  papel: 'Só quem pode abrir o cofre usa esta área.',
  'sem-casa': 'Esta obra não tem o empreendimento do cofre.',
  'sem-chave': 'A chave dos arquivos não está neste aparelho. Tranque e abra o cofre de novo.',
  'sem-senha': 'Digite a senha.',
});

// ───────────────────────── base64 e cifra ─────────────────────────

function deBase64(texto) {
  const bruto = atob(texto);
  const bytes = new Uint8Array(bruto.length);
  for (let i = 0; i < bruto.length; i += 1) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

function cifra() {
  return globalThis.crypto && globalThis.crypto.subtle ? globalThis.crypto.subtle : null;
}

/** true se este navegador consegue abrir o cofre (precisa de endereço seguro). */
export function consegueAbrir() {
  const subtle = cifra();
  return Boolean(subtle && typeof subtle.importKey === 'function' && typeof subtle.deriveKey === 'function' && typeof subtle.decrypt === 'function');
}

async function decifrar(chave, iv, dado) {
  return new Uint8Array(await cifra().decrypt({ name: 'AES-GCM', iv }, chave, dado));
}

/** Chave da senha: PBKDF2-SHA256 → AES-GCM 256, não extraível, só para decifrar. */
async function chaveDaSenha(senha, kdf) {
  const subtle = cifra();
  const material = await subtle.importKey('raw', new TextEncoder().encode(normalizarSenha(senha)), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: deBase64(kdf.sal), iterations: kdf.iteracoes },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
}

/** A chave da senha decifra o texto fixo? Erro do AES-GCM (chave errada, dado mexido) vale como "não". */
async function senhaConfere(chave, confere) {
  try {
    const claro = await decifrar(chave, deBase64(confere.iv), deBase64(confere.dado));
    return new TextDecoder().decode(claro) === TEXTO_DE_CONFERENCIA;
  } catch {
    return false;
  }
}

/** Desembrulha a chave de dados de um item e a importa como não extraível (os bytes são zerados em seguida). */
async function chaveDoItem(chave, embrulhada) {
  const bruta = await decifrar(chave, deBase64(embrulhada.iv), deBase64(embrulhada.dado));
  try {
    if (bruta.length !== TAMANHO_DA_CHAVE) throw new ErroDoCofre('invalido');
    return await cifra().importKey('raw', bruta, { name: 'AES-GCM' }, false, ['decrypt']);
  } finally {
    bruta.fill(0);
  }
}

class ErroDoCofre extends Error {
  constructor(motivo) {
    super(motivo);
    this.motivo = motivo;
  }
}

// ───────────────────────── cofre publicado ─────────────────────────

function semRedeAgora() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Endereço de um arquivo do cofre: relativo à pasta do app (onde fica o index.html). */
function enderecoDoArquivo(url) {
  return new URL(`../${url}`, import.meta.url);
}

const ouvintes = new Set();
let conferencia = null;
let conferidoNestaAbertura = false;

/**
 * Avisa quando o resumo do cofre publicado muda (de vazio para com itens, ou o contrário).
 * @param {(resumo: {itens: number, arquivos: number}) => void} fn
 * @returns {() => void} desliga
 */
export function aoMudarPublicado(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

function lerResumoGuardado() {
  const r = dados.local.ler(CHAVE_DO_PUBLICADO);
  return r && Number.isInteger(r.itens) && r.itens >= 0 ? { itens: r.itens, arquivos: Number.isInteger(r.arquivos) ? r.arquivos : 0 } : null;
}

function guardarResumo(resumo) {
  const antes = lerResumoGuardado();
  const novo = { itens: resumo.itens, arquivos: resumo.arquivos };
  dados.local.gravar(CHAVE_DO_PUBLICADO, novo);
  if (!antes || antes.itens !== novo.itens || antes.arquivos !== novo.arquivos) {
    for (const fn of ouvintes) {
      try {
        fn(novo);
      } catch (erro) {
        console.error('Erro ao avisar a mudança do cofre:', erro);
      }
    }
  }
}

/**
 * O cofre publicado tem itens? Resposta na hora (sem rede), pelo que o app viu da última vez.
 * Para conferir com o servidor, use conferirPublicado().
 * @returns {boolean}
 */
export function publicadoTemItens() {
  const r = lerResumoGuardado();
  return Boolean(r && r.itens > 0);
}

/** O app já conferiu o cofre publicado nesta abertura? */
export function conferidoAgora() {
  return conferidoNestaAbertura;
}

/**
 * Busca e confere o cofre publicado. Nunca falha: o problema vem no motivo.
 * Cofre que não passa na conferência vale como vazio (a entrada "Cofre" não aparece) e não sai nada no console.
 * @returns {Promise<{ok: true, cofre: object, vazio: boolean, resumo: object} | {ok: false, motivo: 'sem-rede'|'sem-arquivo'|'invalido'}>}
 */
export async function cofrePublicado() {
  if (semRedeAgora()) return { ok: false, motivo: 'sem-rede' };
  let resposta;
  try {
    resposta = await fetch(new URL('../conteudo/cofre.json', import.meta.url), { cache: 'no-cache' });
  } catch {
    return { ok: false, motivo: 'sem-rede' };
  }
  if (!resposta.ok) return { ok: false, motivo: resposta.status === 404 ? 'sem-arquivo' : 'sem-rede' };
  let cofre;
  try {
    cofre = await resposta.json();
  } catch {
    guardarResumo({ itens: 0, arquivos: 0 });
    return { ok: false, motivo: 'invalido' };
  }
  const conferido = validarCofre(cofre);
  if (!conferido.ok) {
    guardarResumo({ itens: 0, arquivos: 0 });
    return { ok: false, motivo: 'invalido' };
  }
  const resumo = resumoDoCofre(cofre);
  guardarResumo(resumo);
  return { ok: true, cofre, vazio: conferido.vazio, resumo };
}

/**
 * Confere o cofre publicado uma vez por abertura do app (de novo só se a anterior ficou sem rede).
 * Sem rede, nem pede. Quem quer a resposta na hora usa publicadoTemItens().
 * @returns {Promise<boolean>} o cofre publicado tem itens
 */
export function conferirPublicado() {
  if (conferidoNestaAbertura) return Promise.resolve(publicadoTemItens());
  if (semRedeAgora()) return Promise.resolve(publicadoTemItens());
  if (!conferencia) {
    conferencia = cofrePublicado()
      .then((r) => {
        if (r.ok || r.motivo === 'invalido' || r.motivo === 'sem-arquivo') conferidoNestaAbertura = true;
        return publicadoTemItens();
      })
      .catch(() => publicadoTemItens())
      .finally(() => { conferencia = null; });
  }
  return conferencia;
}

// ───────────────────────── estado no aparelho ─────────────────────────

/**
 * Registro do cofre aberto de uma casa, ou null (nunca aberto ou trancado de novo).
 * @param {string} casa
 */
export async function cofreAberto(casa) {
  if (!dados.idValido(casa)) return null;
  const registro = await dados.ler(COLECAO, idDoCofre(casa));
  return registro && !registro.removido && registro.abertoEm ? registro : null;
}

/** Orçamento do projeto de uma casa (o que veio do cofre), ou null. */
export async function orcamentoDoProjeto(casa) {
  if (!dados.idValido(casa)) return null;
  const doc = await dados.ler('orcamentoProjeto', idDoOrcamentoProjeto(casa));
  return doc && !doc.removido ? doc : null;
}

/** Linhas de serviço do orçamento do projeto de uma casa, na ordem do cofre. */
export async function linhasDoOrcamento(casa) {
  const linhas = await dados.listar('orcamentoLinhas', { onde: { casa } });
  const posicao = (l) => Number(String(l.id).split('-').pop()) || 0;
  return linhas.sort((a, b) => posicao(a) - posicao(b));
}

/** Tentativas guardadas e quantos segundos ainda falta esperar. */
export function esperaAgora() {
  return esperaRestante(dados.local.ler(CHAVE_DAS_TENTATIVAS), tempo.milissegundos());
}

// ───────────────────────── abrir ─────────────────────────

async function buscarJson(url) {
  if (semRedeAgora()) throw new ErroDoCofre('sem-rede');
  let resposta;
  try {
    resposta = await fetch(enderecoDoArquivo(url), { cache: 'no-store' });
  } catch {
    throw new ErroDoCofre('sem-rede');
  }
  if (!resposta.ok) throw new ErroDoCofre(resposta.status === 404 ? 'sem-arquivo' : 'sem-rede');
  try {
    return await resposta.json();
  } catch {
    throw new ErroDoCofre('invalido');
  }
}

async function abrirItemJson(item, chave) {
  const corpo = await buscarJson(item.arquivo);
  const iv = corpo && typeof corpo[item.campoIv] === 'string' ? corpo[item.campoIv] : null;
  const dado = corpo && typeof corpo[item.campoDado] === 'string' ? corpo[item.campoDado] : null;
  if (!iv || !dado) throw new ErroDoCofre('invalido');
  let claro;
  try {
    const ivBytes = deBase64(iv);
    if (ivBytes.length !== TAMANHO_DO_IV) throw new Error('iv');
    claro = await decifrar(chave, ivBytes, deBase64(dado));
  } catch {
    // AES-GCM recusa arquivo mexido: nada abre.
    throw new ErroDoCofre('invalido');
  }
  try {
    return JSON.parse(new TextDecoder().decode(claro));
  } catch {
    throw new ErroDoCofre('invalido');
  } finally {
    claro.fill(0);
  }
}

function geradorDeIds() {
  const usados = new Set();
  return () => {
    let id = dados.novoId();
    while (usados.has(id)) id = dados.novoId();
    usados.add(id);
    return id;
  };
}

/**
 * Decifra e grava o que o cofre traz, para a casa da obra. Tudo em UMA transação, e só se o cofre dessa casa
 * ainda não estiver aberto (outra aba pode ter chegado antes).
 */
async function trazerParaOAparelho(cofre, chaveDaSenhaDoCofre, casa) {
  const agora = tempo.agora();
  const novoId = geradorDeIds();
  const obras = await dados.listar('obras', { onde: { casa: casa.id } });
  const abertos = [];
  const pares = [];
  let chaveArquivos = null;
  let arquivos = [];
  let compras = null;

  for (const item of cofre.itens) {
    let chave;
    try {
      chave = await chaveDoItem(chaveDaSenhaDoCofre, item.chave);
    } catch (erro) {
      throw erro instanceof ErroDoCofre ? erro : new ErroDoCofre('invalido');
    }
    if (item.tipo === 'arquivos') {
      if (!chaveArquivos) {
        chaveArquivos = chave;
        arquivos = item.arquivos.map((a) => ({ id: a.id, titulo: a.titulo, nome: a.nome, tipoMime: a.tipoMime, grupo: a.grupo || '', obra: a.obra || null, tamanho: a.tamanho, url: a.url }));
      }
      abertos.push(item.id);
      continue;
    }
    const conteudo = await abrirItemJson(item, chave);
    if (item.formato === 'orcamento-projeto-v1') {
      const r = registrosDoOrcamentoProjeto(conteudo, { casa: casa.id, obras, novoId, agora });
      if (!r.ok) throw new ErroDoCofre('invalido');
      pares.push({ colecao: 'orcamentoProjeto', doc: r.orcamentoProjeto });
      const ids = new Set(r.orcamentoLinhas.map((l) => l.id));
      for (const linha of r.orcamentoLinhas) pares.push({ colecao: 'orcamentoLinhas', doc: linha });
      // Linhas de uma abertura anterior que não estão neste cofre: saem.
      const antigas = await dados.listar('orcamentoLinhas', { onde: { casa: casa.id }, removidos: true });
      for (const antiga of antigas) {
        if (!ids.has(antiga.id) && !antiga.removido) pares.push({ colecao: 'orcamentoLinhas', doc: { id: antiga.id, casa: casa.id, removido: true, doCofre: true } });
      }
    } else if (item.formato === 'dados-de-compra-v1') {
      const r = registrosDosDadosDeCompra(conteudo, { casa: casa.id, novoId, agora });
      if (!r.ok) throw new ErroDoCofre('invalido');
      compras = r.compras;
      // Fornecedor que já está na lista da casa (mesmo nome e CNPJ) não entra de novo.
      const existentes = await dados.listar('fornecedores', { onde: (f) => !f.obra || f.casa === casa.id });
      const conhecidos = new Set(existentes.map(chaveDoFornecedor));
      for (const f of r.fornecedores) if (!conhecidos.has(chaveDoFornecedor(f))) pares.push({ colecao: 'fornecedores', doc: f });
    }
    abertos.push(item.id);
  }

  if (compras) {
    // A casa é lida de novo agora, para não desfazer o que mudou nela enquanto o cofre era decifrado.
    const atual = await dados.ler('casas', casa.id);
    pares.push({ colecao: 'casas', doc: { ...(atual && !atual.removido ? atual : casa), compras } });
  }
  const registro = { id: idDoCofre(casa.id), casa: casa.id, abertoEm: agora, itens: abertos, chaveArquivos, arquivos, doCofre: true };
  const gravado = await dados.gravarComMarca({ colecao: COLECAO, doc: registro }, pares, (atual) => !atual || atual.removido === true || !atual.abertoEm);
  return gravado.gravou ? 'aberto' : 'ja-aberto';
}

/** Casa do cofre para uma obra: a casa do empreendimento do pacote (a obra precisa ser do pacote). */
async function casaDaObra(obra) {
  if (!obra || obra.pacote !== true || !dados.idValido(obra.casa)) return null;
  const casa = await dados.ler('casas', obra.casa);
  return casa && !casa.removido ? casa : null;
}

/**
 * Abre o cofre com a senha e traz os dados para o aparelho (a casa da obra).
 * A senha só passa por aqui: não é gravada, nem enviada, nem escrita em log.
 * @param {string} senha como foi digitada
 * @param {{obraId: string}} onde
 * @returns {Promise<{ok: true, situacao: 'aberto'|'ja-aberto'} | {ok: false, motivo: string, texto: string, espera?: number}>}
 */
export async function abrir(senha, { obraId } = {}) {
  const negar = (motivo, extra = {}) => ({ ok: false, motivo, texto: TEXTOS[motivo] || TEXTOS.invalido, ...extra });
  const permissao = await podeFazer('abrirCofre', { obra: obraId });
  if (!permissao.ok) return negar('papel', { texto: permissao.texto || TEXTOS.papel });
  if (!normalizarSenha(senha)) return negar('sem-senha');
  if (!consegueAbrir()) return negar('sem-cifra');
  const obra = await dados.ler('obras', obraId);
  const casa = await casaDaObra(obra);
  if (!casa) return negar('sem-casa');

  return dados.emOrdemNoAparelho(FILA, async () => {
    const agoraMs = tempo.milissegundos();
    const tentativas = ancorarEspera(lerTentativas(dados.local.ler(CHAVE_DAS_TENTATIVAS)), agoraMs);
    dados.local.gravar(CHAVE_DAS_TENTATIVAS, tentativas);
    const espera = esperaRestante(tentativas, agoraMs);
    if (espera > 0) return negar('espere', { espera });

    if (await cofreAberto(casa.id)) return { ok: true, situacao: 'ja-aberto' };
    const lido = await cofrePublicado();
    if (!lido.ok) return negar(lido.motivo);
    if (lido.vazio) return negar('vazio');

    let chave;
    try {
      chave = await chaveDaSenha(senha, lido.cofre.kdf);
    } catch {
      return negar('sem-cifra');
    }
    if (!(await senhaConfere(chave, lido.cofre.confere))) {
      const r = aposErro(tentativas, tempo.milissegundos());
      dados.local.gravar(CHAVE_DAS_TENTATIVAS, r.tentativas);
      return negar(r.motivo, { espera: r.espera });
    }
    dados.local.gravar(CHAVE_DAS_TENTATIVAS, aposAcerto());
    try {
      const situacao = await trazerParaOAparelho(lido.cofre, chave, casa);
      return { ok: true, situacao };
    } catch (erro) {
      if (erro instanceof ErroDoCofre) return negar(erro.motivo);
      throw erro;
    }
  });
}

// ───────────────────────── trancar de novo ─────────────────────────

/**
 * "Trancar de novo": apaga do aparelho o orçamento do projeto (com as linhas) e o registro do cofre, com a chave
 * dos arquivos. Os dados de compra da casa e os fornecedores que já entraram ficam.
 * O que sai fica só como marca de removido, sem nenhum conteúdo.
 * @param {{obraId: string}} onde
 * @returns {Promise<{ok: boolean, motivo?: string, texto?: string}>}
 */
export async function trancar({ obraId } = {}) {
  const permissao = await podeFazer('abrirCofre', { obra: obraId });
  if (!permissao.ok) return { ok: false, motivo: 'papel', texto: permissao.texto || TEXTOS.papel };
  const obra = await dados.ler('obras', obraId);
  const casa = obra && dados.idValido(obra.casa) ? obra.casa : null;
  if (!casa) return { ok: false, motivo: 'sem-casa', texto: TEXTOS['sem-casa'] };
  return dados.emOrdemNoAparelho(FILA, async () => {
    const vazio = (id) => ({ id, casa, removido: true, doCofre: true });
    const pares = [{ colecao: 'orcamentoProjeto', doc: vazio(idDoOrcamentoProjeto(casa)) }];
    for (const linha of await dados.listar('orcamentoLinhas', { onde: { casa }, removidos: true })) {
      pares.push({ colecao: 'orcamentoLinhas', doc: vazio(linha.id) });
    }
    const marca = { colecao: COLECAO, doc: { ...vazio(idDoCofre(casa)), abertoEm: null, itens: [], chaveArquivos: null, arquivos: [] } };
    await dados.gravarComMarca(marca, pares, () => true);
    return { ok: true };
  });
}

// ───────────────────────── arquivos para baixar ─────────────────────────

/**
 * Baixa um arquivo do cofre: busca o arquivo cifrado, decifra na memória com a chave guardada e entrega
 * (compartilhamento ou download). Nada decifrado é guardado. Chame dentro de um toque.
 * @param {{obraId: string, arquivoId: string}} o
 * @returns {Promise<{ok: true, como: string} | {ok: false, motivo: string, texto: string}>}
 */
export async function baixar({ obraId, arquivoId } = {}) {
  const negar = (motivo) => ({ ok: false, motivo, texto: TEXTOS[motivo] || TEXTOS.invalido });
  const permissao = await podeFazer('abrirCofre', { obra: obraId });
  if (!permissao.ok) return { ok: false, motivo: 'papel', texto: permissao.texto || TEXTOS.papel };
  if (!consegueAbrir()) return negar('sem-cifra');
  const obra = await dados.ler('obras', obraId);
  const registro = obra ? await cofreAberto(obra.casa) : null;
  if (!registro) return negar('sem-chave');
  const arquivo = (registro.arquivos || []).find((a) => a && a.id === arquivoId);
  if (!arquivo || !urlDoCofreSegura(arquivo.url)) return negar('sem-arquivo');
  if (!registro.chaveArquivos || typeof registro.chaveArquivos !== 'object' || !registro.chaveArquivos.type) return negar('sem-chave');
  if (semRedeAgora()) return negar('sem-rede');
  let resposta;
  try {
    resposta = await fetch(enderecoDoArquivo(arquivo.url), { cache: 'no-store' });
  } catch {
    return negar('sem-rede');
  }
  if (!resposta.ok) return negar(resposta.status === 404 ? 'sem-arquivo' : 'sem-rede');
  let claro;
  try {
    const bytes = new Uint8Array(await resposta.arrayBuffer());
    if (bytes.length <= TAMANHO_DO_IV) throw new Error('curto');
    claro = await decifrar(registro.chaveArquivos, bytes.slice(0, TAMANHO_DO_IV), bytes.slice(TAMANHO_DO_IV));
  } catch {
    return negar('invalido');
  }
  const blob = new Blob([claro], { type: arquivo.tipoMime || 'application/octet-stream' });
  const r = await entregarArquivo({ blob, nome: arquivo.nome, titulo: arquivo.titulo, avisar: false });
  return r.como === 'indisponivel' ? { ok: false, motivo: 'indisponivel', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' } : { ok: true, como: r.como };
}
