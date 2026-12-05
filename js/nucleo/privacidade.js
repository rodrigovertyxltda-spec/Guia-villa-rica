// Cuidados com dados de pessoas em texto: máscara de CPF e limpeza de documentos em mensagens.
// E o cuidado com o que veio do cofre: quem não pode abrir o cofre não vê nem leva nada dele.

import { COLECOES_DO_COFRE } from './modelo.js';
import { pode } from './papeis.js';

const SO_DIGITOS = /\D/g;

/**
 * CPF mascarado para as telas comuns: '***.456.789-**'.
 * Sem 11 dígitos, devolve '***' (nunca mostra pedaço de documento mal digitado). Vazio devolve ''.
 * @param {string|null|undefined} cpf
 * @returns {string}
 */
export function mascararCpf(cpf) {
  const digitos = String(cpf ?? '').replace(SO_DIGITOS, '');
  if (digitos === '') return '';
  if (digitos.length !== 11) return '***';
  return `***.${digitos.slice(3, 6)}.${digitos.slice(6, 9)}-**`;
}

const CPF_FORMATADO = /\d{3}\.\d{3}\.\d{3}-\d{2}/g;
const CNPJ_FORMATADO = /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g;
const SEQUENCIA_DE_DIGITOS = /\d+/g;

/**
 * Tira de um texto livre qualquer coisa com formato de CPF ou CNPJ.
 * Usado no texto que sai por mensagem, onde documento nunca pode aparecer.
 * @param {unknown} texto
 * @returns {string}
 */
export function semDocumentos(texto) {
  return String(texto ?? '')
    .replace(CNPJ_FORMATADO, '***')
    .replace(CPF_FORMATADO, '***')
    .replace(SEQUENCIA_DE_DIGITOS, (digitos) => (digitos.length === 11 || digitos.length === 14 ? '***' : digitos));
}

/**
 * Diz se o texto contém algo com formato de CPF ou CNPJ.
 * @param {unknown} texto
 * @returns {boolean}
 */
export function temDocumento(texto) {
  return semDocumentos(texto) !== String(texto ?? '');
}

/** Campos que o cofre acrescenta a um documento que já existia fora dele, por coleção. */
export const CAMPOS_DO_COFRE = Object.freeze({
  casas: Object.freeze(['compras']),
});

/**
 * O documento veio do cofre? Vale para as três coleções do cofre e para qualquer documento com a marca doCofre
 * (o fornecedor que o cofre trouxe, por exemplo). O que veio do cofre nunca entra na sincronização.
 * @param {string} colecao
 * @param {{doCofre?: boolean}|null|undefined} doc
 * @returns {boolean}
 */
export function ehDoCofre(colecao, doc) {
  return COLECOES_DO_COFRE.includes(colecao) || Boolean(doc && doc.doCofre === true);
}

/**
 * Quem está agindo pode abrir o cofre? (titular sim; consultor só se o titular liberou; os outros não).
 * Em "ver como", passe o papel e as permissões da pessoa escolhida: se ela não pode, nada do cofre aparece.
 * @param {string} papel
 * @param {string[]} permissoes
 * @returns {boolean}
 */
export function podeVerOCofre(papel, permissoes) {
  return pode(papel, permissoes, 'abrirCofre');
}

/**
 * Lista de documentos como quem está agindo pode ver, mostrar ou levar em arquivo.
 * Quem pode abrir o cofre recebe a lista como veio. Quem não pode recebe uma lista nova, sem os documentos do
 * cofre e sem os campos que o cofre acrescentou (os dados de compra da casa). Nada é alterado na entrada.
 * @template {{colecao: string, doc: object}} T
 * @param {T[]|null|undefined} pares documentos com a coleção de cada um
 * @param {boolean} podeAbrir resposta de podeVerOCofre
 * @returns {T[]}
 */
export function semOCofre(pares, podeAbrir) {
  const lista = Array.isArray(pares) ? pares : [];
  if (podeAbrir === true) return lista;
  return lista
    .filter((par) => par && !ehDoCofre(par.colecao, par.doc))
    .map((par) => {
      const campos = (CAMPOS_DO_COFRE[par.colecao] || []).filter((campo) => par.doc && Object.hasOwn(par.doc, campo));
      if (!campos.length) return par;
      const doc = { ...par.doc };
      for (const campo of campos) delete doc[campo];
      return { ...par, doc };
    });
}

function casaDoPar(par, casaDaObra) {
  const doc = par && par.doc;
  if (!doc) return null;
  if (par.colecao === 'casas') return doc.id || null;
  if (typeof doc.casa === 'string' && doc.casa) return doc.casa;
  if (typeof doc.obra === 'string' && doc.obra) return casaDaObra.get(doc.obra) || null;
  return null;
}

/**
 * Casas cujo cofre esta conta pode abrir: a casa de uma obra em que ela é titular, ou consultora com "abrirCofre"
 * ligado pelo titular. Sem conta: nenhuma.
 * @param {{colecao: string, doc: object}[]} pares todos os documentos do aparelho
 * @param {string|null} contaId
 * @returns {Set<string>}
 */
export function casasComCofreAberto(pares, contaId) {
  const casas = new Set();
  if (typeof contaId !== 'string' || !contaId) return casas;
  const lista = Array.isArray(pares) ? pares : [];
  const vivo = (doc) => doc && !doc.removido && doc.situacao !== 'removido';
  const membros = lista.filter((p) => p && p.colecao === 'membros' && vivo(p.doc) && p.doc.conta === contaId).map((p) => p.doc);
  for (const par of lista) {
    if (!par || par.colecao !== 'obras' || !par.doc || par.doc.removido || !par.doc.casa) continue;
    const obra = par.doc;
    const abre = obra.titular === contaId
      || membros.some((m) => m.obra === obra.id && podeVerOCofre(m.papel, Array.isArray(m.permissoes) ? m.permissoes : []));
    if (abre) casas.add(obra.casa);
  }
  return casas;
}

/**
 * O que pode sair do aparelho (no backup, por exemplo) quando quem está usando é esta conta: o cofre só vai junto
 * para quem pode abri-lo, casa por casa (titular, ou consultor com "abrirCofre"). Sem conta, nada do cofre sai.
 * Documento do cofre sem casa conhecida (um fornecedor sem obra, por exemplo) só sai para quem abre o cofre de
 * todas as casas que têm cofre neste aparelho. A chave dos arquivos do cofre (cofre.chaveArquivos) nunca sai:
 * vai como null.
 * @template {{colecao: string, doc: object}} T
 * @param {T[]} pares
 * @param {string|null} contaId
 * @returns {T[]}
 */
export function semOCofreDaConta(pares, contaId) {
  const lista = Array.isArray(pares) ? pares : [];
  const casas = casasComCofreAberto(lista, contaId);
  const casaDaObra = new Map(lista.filter((p) => p && p.colecao === 'obras' && p.doc).map((p) => [p.doc.id, p.doc.casa || null]));
  // Casas que têm algo do cofre neste aparelho (pelos registros do próprio cofre); sem eles, todas as casas.
  let comCofre = new Set(lista.filter((p) => p && p.doc && COLECOES_DO_COFRE.includes(p.colecao) && typeof p.doc.casa === 'string').map((p) => p.doc.casa));
  if (!comCofre.size) comCofre = new Set(lista.filter((p) => p && p.colecao === 'casas' && p.doc && p.doc.id).map((p) => p.doc.id));
  // Documento do cofre sem casa conhecida: só sai para quem abre o cofre de TODAS essas casas.
  const abreTodas = comCofre.size > 0 && [...comCofre].every((c) => casas.has(c));
  const saida = [];
  for (const par of lista) {
    const casa = casaDoPar(par, casaDaObra);
    const pode = casa ? casas.has(casa) : abreTodas;
    const [pronto] = semOCofre([par], pode);
    if (!pronto) continue;
    if (pronto.colecao === 'cofre' && pronto.doc && Object.hasOwn(pronto.doc, 'chaveArquivos')) saida.push({ ...pronto, doc: { ...pronto.doc, chaveArquivos: null } });
    else saida.push(pronto);
  }
  return saida;
}
