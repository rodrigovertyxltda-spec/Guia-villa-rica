// Rascunhos de publicação do espaço (desenho da Comunidade, seções 3.4, 3.5 e 4.2): ficam só neste aparelho, presos à
// conta que os fez, com as fotos já redesenhadas (sem dados escondidos). Somem depois que o servidor responde a
// publicação (nunca antes), quando a pessoa apaga, ou na troca de conta (guarda.js).
//
// Forma do rascunho: { id, contaId, tipo, campos, fotos, marcados, passo, chave, criadoEm, atualizadoEm }
// - campos: os do tipo (3.4): { texto, extra: { lugar, pessoasNaFoto, ... }, cidade, visibilidade };
// - fotos: [{ imagem, papel, largura, altura, conferida, alt, midia, midiaEm }]; `imagem` é a chave dos bytes, que ficam
//   na parte `imagens` do banco, em 'rascunho/<id>/<imagem>/grande' e '.../mini';
// - chave: a de idempotência da publicação, a mesma em toda tentativa de publicar este rascunho.
//
// Quem guarda manda, em cada foto, ou { imagem } (foto que já estava, os bytes guardados continuam) ou os bytes novos
// { grande: Blob, mini: Blob } (foto nova ou editada). rascunho(id) devolve as fotos com os bytes (`grande`, `mini`);
// devolver esses mesmos bytes ao guardar não grava de novo.

import * as guarda from './guarda.js';
import { milissegundos } from '../../tempo.js';

const ID = /^[a-z0-9]{16}$/;
const ID_DA_IMAGEM = /^[a-z0-9]{4,16}$/;
const PAPEIS = Object.freeze(['antes', 'durante', 'depois']);

const entregues = new WeakMap();

function chaveDaImagem(id, imagem, tamanho) {
  return `rascunho/${id}/${imagem}/${tamanho}`;
}

function ehBlob(v) {
  return typeof Blob !== 'undefined' && v instanceof Blob;
}

function textoCurto(v, maximo) {
  return typeof v === 'string' ? v.slice(0, maximo) : '';
}

function numero(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Id de rascunho válido (16 letras minúsculas e números)? */
export function idDeRascunhoValido(id) {
  return typeof id === 'string' && ID.test(id);
}

function doDono(r, contaId) {
  return Boolean(r && contaId && r.contaId === contaId);
}

/** Os rascunhos desta conta, do mais novo para o mais velho, sem os bytes das fotos. */
export async function listar(contaId) {
  const todos = (await guarda.todos('rascunhos')).filter((r) => doDono(r, contaId));
  return todos.sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)));
}

/** Um rascunho desta conta, com os bytes de cada foto (`grande`, `mini`), ou null. */
export async function ler(id, contaId) {
  if (!idDeRascunhoValido(id)) return null;
  const r = await guarda.ler('rascunhos', id);
  if (!doDono(r, contaId)) return null;
  const fotos = [];
  for (const f of r.fotos || []) {
    const grande = await guarda.imagem(chaveDaImagem(id, f.imagem, 'grande'));
    const mini = await guarda.imagem(chaveDaImagem(id, f.imagem, 'mini'));
    if (grande) entregues.set(grande, chaveDaImagem(id, f.imagem, 'grande'));
    if (mini) entregues.set(mini, chaveDaImagem(id, f.imagem, 'mini'));
    fotos.push({ ...f, grande, mini });
  }
  return { ...r, fotos };
}

/**
 * Grava o rascunho (cria se não tem id). Fotos que saíram têm os bytes apagados.
 * @param {object} r o rascunho (forma no começo do arquivo)
 * @param {string} contaId a conta de agora
 * @param {number} [agoraMs]
 * @returns {Promise<object>} o rascunho gravado, sem os bytes
 */
export async function guardar(r, contaId, agoraMs = milissegundos()) {
  if (!contaId) throw new TypeError('rascunho sem conta');
  if (!r || typeof r !== 'object') throw new TypeError('rascunho inválido');
  const agora = new Date(agoraMs).toISOString();
  const antes = idDeRascunhoValido(r.id) ? await guarda.ler('rascunhos', r.id) : null;
  if (antes && !doDono(antes, contaId)) throw new TypeError('rascunho de outra conta');
  const id = antes ? antes.id : (idDeRascunhoValido(r.id) ? r.id : guarda.idNovo(agoraMs));
  const fotosAntes = new Map((antes && antes.fotos ? antes.fotos : []).map((f) => [f.imagem, f]));
  const fotos = [];
  for (const f of Array.isArray(r.fotos) ? r.fotos : []) {
    if (!f || typeof f !== 'object') continue;
    const ja = typeof f.imagem === 'string' && fotosAntes.has(f.imagem) ? fotosAntes.get(f.imagem) : null;
    const imagem = ja ? ja.imagem : (typeof f.imagem === 'string' && ID_DA_IMAGEM.test(f.imagem) ? f.imagem : guarda.aleatorio(8));
    let mudou = false;
    for (const tamanho of ['grande', 'mini']) {
      const blob = f[tamanho];
      const chave = chaveDaImagem(id, imagem, tamanho);
      if (ehBlob(blob) && entregues.get(blob) !== chave) {
        await guarda.guardarImagem(chave, blob, agoraMs);
        entregues.set(blob, chave);
        mudou = true;
      }
    }
    if (!ja && !mudou) continue; // foto sem bytes: não entra
    const base = {
      imagem,
      papel: PAPEIS.includes(f.papel) ? f.papel : null,
      largura: numero(f.largura ?? (ja && ja.largura)),
      altura: numero(f.altura ?? (ja && ja.altura)),
      conferida: f.conferida === true,
      alt: textoCurto(f.alt ?? (ja && ja.alt), 140),
    };
    // Foto editada (bytes novos) precisa subir de novo; a que não mudou guarda a mídia já mandada.
    const midia = !mudou && ja && typeof ja.midia === 'string' ? { midia: ja.midia, midiaEm: ja.midiaEm || null } : {};
    fotos.push({ ...base, ...midia });
  }
  const novo = {
    id,
    contaId,
    tipo: typeof r.tipo === 'string' ? r.tipo : (antes ? antes.tipo : null),
    campos: r.campos && typeof r.campos === 'object' ? r.campos : (antes ? antes.campos : {}),
    fotos,
    marcados: Array.isArray(r.marcados) ? r.marcados.filter((m) => typeof m === 'string') : (antes ? antes.marcados || [] : []),
    passo: r.passo ?? (antes ? antes.passo : null),
    chave: antes && antes.chave ? antes.chave : null,
    criadoEm: antes ? antes.criadoEm : agora,
    atualizadoEm: agora,
  };
  await guarda.gravar('rascunhos', novo);
  // Bytes das fotos que saíram do rascunho.
  const ficam = new Set(fotos.map((f) => f.imagem));
  const sobras = (await guarda.chaves('imagens')).filter((k) => {
    if (!k.startsWith(`rascunho/${id}/`)) return false;
    return !ficam.has(k.split('/')[2]);
  });
  await guarda.apagar('imagens', sobras);
  return novo;
}

/** Muda só campos de controle do rascunho (chave da publicação, mídias já mandadas), sem mexer nos bytes. */
export async function anotar(id, contaId, mudar) {
  const r = await guarda.ler('rascunhos', id);
  if (!doDono(r, contaId)) return null;
  const novo = { ...r, ...mudar, id: r.id, contaId: r.contaId };
  await guarda.gravar('rascunhos', novo);
  return novo;
}

/** Apaga o rascunho e os bytes das fotos dele. */
export async function apagar(id, contaId) {
  if (!idDeRascunhoValido(id)) return false;
  const r = await guarda.ler('rascunhos', id);
  if (!doDono(r, contaId)) return false;
  await guarda.apagar('rascunhos', id);
  await guarda.apagarComPrefixo('imagens', `rascunho/${id}/`);
  return true;
}
