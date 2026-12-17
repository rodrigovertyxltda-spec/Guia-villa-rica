// A grade de ícones (decisão do dono, 06/12/2026: "em cima todos os ícones importantes, igual a um app de banco").
// Na tela inicial: Obras e os ícones da obra atual. No Resumo da obra: os ícones da obra.
// Só aparece o que o papel da pessoa na obra pode usar: a mesma conta das rotas (rotaDoPapel e o `se` do menu, como
// o "Mais") e, para as abas sem menu, a mesma permissão que a tela confere. Sem buracos: a grade só tem o que aparece.

import { rotas as todasAsRotas, rotaDoPapel } from '../../app.js';
import { html, icone, familiaDoIcone } from '../../ui.js';
import { todasAsFuncoes } from '../../grupos.js';
import { emEstimativa, rotaNaFase } from '../../nucleo/fase.js';

/** Máximo de ícones na grade (4 por linha, 3 linhas). */
export const MAXIMO_DE_ICONES = 12;

// Os mais usados, nesta ordem. `sufixo`: o fim da rota da obra; `pode`: a conta das abas sem menu (a mesma da tela).
// O nome e o desenho de cada ícone vêm da função de js/grupos.js com a mesma rota (um nome e um símbolo por função:
// "Planilha" com a tabela, "Fotos da obra" com o filme, "Consultar a obra" com a lupa); o rotulo e o icone daqui só
// valem se a função sair de lá.
const PRINCIPAIS = Object.freeze([
  { id: 'pedir', sufixo: 'pedir', rotulo: 'Pedir material', icone: 'sacoDeCimento', pode: (c) => c.pode('pedirMaterial') },
  { id: 'compras', sufixo: 'compras', rotulo: 'Compras', icone: 'caminhao', pode: (c) => c.pode('pedirMaterial') || c.pode('enviarCotacao') || c.pode('verPrecos') || c.pode('registrarCompra') || c.pode('confirmarChegada') },
  { id: 'fotos', sufixo: 'fotos', rotulo: 'Fotos', icone: 'filme', pode: (c) => c.pode('mandarFoto') || c.pode('confirmarMedicao') },
  { id: 'equipe', sufixo: 'equipe', rotulo: 'Equipe', icone: 'turma', pode: (c) => ['verFolha', 'cadastrarEquipe', 'marcarPresencaOutros', 'marcarPresencaPropria', 'verProprioPagamento'].some((a) => c.pode(a)) },
  { id: 'fechamento', sufixo: 'fechamento', rotulo: 'Fechar semana', icone: 'folhinha' },
  { id: 'notas', sufixo: 'fiscal', rotulo: 'Notas', icone: 'notaFiscal' },
  { id: 'projetos', sufixo: 'projetos', rotulo: 'Projetos', icone: 'prancha' },
  { id: 'documentos', sufixo: 'documentos', rotulo: 'Documentos', icone: 'pasta' },
  { id: 'orcamento', sufixo: 'planilha', rotulo: 'Orçamento', icone: 'tabela' },
  { id: 'consulta', sufixo: 'consulta', rotulo: 'Consulta', icone: 'lupa' },
  { id: 'lista', sufixo: 'lista', rotulo: 'Lista de material', icone: 'caderneta' },
  { id: 'cronograma', sufixo: 'cronograma', rotulo: 'Cronograma', icone: 'gantt' },
]);

const OBRA_SIMPLES = /^\^obra-\(\[a-z0-9\]\+\)-([a-z0-9-]+)\$$/;

let funcoesPelaRota = null;
/** A função de js/grupos.js que abre `obra-<id>-<sufixo>` ({nome, icone}), ou null. */
function funcaoDoSufixo(sufixo) {
  if (!funcoesPelaRota) funcoesPelaRota = new Map(todasAsFuncoes().filter((f) => f.sufixo).map((f) => [f.sufixo, f]));
  return funcoesPelaRota.get(sufixo) || null;
}

function rodar(fn, ctx, nome) {
  try {
    return fn(ctx) === true;
  } catch (erro) {
    console.error(`Erro ao conferir o ícone "${nome}":`, erro);
    return false;
  }
}

/**
 * Contexto mínimo de uma obra para as contas do menu (o mesmo formato do ctx das telas), a partir de
 * permissoes.contexto(obraId).
 */
export function contextoDaObra(perm) {
  return {
    obraId: perm && perm.obra ? perm.obra.id : null,
    obra: perm ? perm.obra : null,
    conta: perm ? perm.conta : null,
    atuante: perm ? perm.atuante : null,
    papel: perm ? perm.papel : null,
    pode: (acao) => Boolean(perm && perm.pode(acao)),
    permissao: (acao) => (perm ? perm.detalhe(acao) : { ok: false }),
  };
}

/**
 * Os ícones da obra que a pessoa pode usar, na ordem: os principais e, depois, as entradas do menu da obra (as do
 * "Mais") pela ordem de hoje.
 * @param {object} ctx contexto da obra (ctx da tela ou contextoDaObra)
 * @returns {Promise<{id: string, rotulo: string, icone: string, rota: string}[]>}
 */
export async function iconesDaObra(ctx) {
  if (!ctx || !ctx.obra || !ctx.atuante) return [];
  const obraId = ctx.obra.id;
  const defs = await todasAsRotas();
  const defDoSufixo = (sufixo) => defs.find((d) => d.padrao.test(`obra-${obraId}-${sufixo}`)) || null;
  const usados = new Set();
  const saida = [];
  const estimativa = emEstimativa(ctx.obra);
  for (const p of PRINCIPAIS) {
    const def = defDoSufixo(p.sufixo);
    if (!def || !rotaDoPapel(def, ctx.papel)) continue;
    // Estimativa primeiro (js/nucleo/fase.js): na estimativa, só o que é de estimativa.
    if (!rotaNaFase(`obra-${obraId}-${p.sufixo}`, ctx.obra)) continue;
    let mostra;
    if (def.menu && typeof def.menu.se === 'function') mostra = rodar(def.menu.se, ctx, p.id);
    else if (p.pode) mostra = rodar(p.pode, ctx, p.id);
    else mostra = true;
    usados.add(def.padrao.source);
    const fn = funcaoDoSufixo(p.sufixo);
    if (mostra) saida.push({ id: p.id, rotulo: fn ? fn.nome : p.rotulo, icone: fn ? fn.icone : p.icone, rota: `obra-${obraId}-${p.sufixo}` });
  }
  // O resto do menu da obra (o que o "Mais" lista), pela ordem do menu.
  const doMenu = defs
    .filter((d) => d.menu && typeof d.menu.rotulo === 'string' && !usados.has(d.padrao.source))
    .sort((a, b) => (typeof a.menu.ordem === 'number' ? a.menu.ordem : 100) - (typeof b.menu.ordem === 'number' ? b.menu.ordem : 100));
  for (const def of doMenu) {
    if (!rotaDoPapel(def, ctx.papel)) continue;
    if (typeof def.menu.se === 'function' && !rodar(def.menu.se, ctx, def.menu.rotulo)) continue;
    let rota = null;
    if (typeof def.menu.rota === 'function') {
      try {
        rota = def.menu.rota(ctx.obra);
      } catch {
        rota = null;
      }
    } else {
      const m = OBRA_SIMPLES.exec(def.padrao.source);
      rota = m ? `obra-${obraId}-${m[1]}` : null;
    }
    if (!rota || !/^[a-z0-9-]+$/.test(rota)) continue;
    // Na estimativa: só as telas da estimativa, e nada de fora da obra (a Memória da casa é da obra iniciada).
    if (!rotaNaFase(rota, ctx.obra) || (estimativa && !rota.startsWith(`obra-${obraId}-`))) continue;
    const noArquivo = ctx.obra.situacao === 'fechada' && def.menu.noArquivo && typeof def.menu.noArquivo.rotulo === 'string' ? def.menu.noArquivo : null;
    const fn = funcaoDoSufixo(rota.replace(`obra-${obraId}-`, ''));
    saida.push({ id: rota.replace(`obra-${obraId}-`, ''), rotulo: noArquivo ? noArquivo.rotulo : (fn ? fn.nome : def.menu.rotulo), icone: fn ? fn.icone : (def.menu.icone || 'avancar'), rota });
  }
  return saida;
}

/**
 * Corta a lista para caber na grade: `primeiros` ícones (os mais usados) e, no fim, "Mais" com o resto.
 * @param {object[]} icones de iconesDaObra
 * @param {string|null} obraId para o "Mais" da obra
 * @param {{antes?: object[], maximo?: number}} [o] antes: ícones que vêm antes (o "Obras" da tela inicial)
 */
export function iconesDaGrade(icones, obraId, { antes = [], maximo = MAXIMO_DE_ICONES } = {}) {
  const cabem = Math.max(0, maximo - antes.length - (obraId ? 1 : 0));
  // O "Mais desta obra" com o nome e o balde de js/grupos.js (os três pontos são glifo, de nenhuma função).
  const doMais = funcaoDoSufixo('mais');
  const mais = obraId ? [{ id: 'mais', rotulo: doMais ? doMais.nome : 'Mais', icone: doMais ? doMais.icone : 'balde', rota: `obra-${obraId}-mais` }] : [];
  return [...antes, ...icones.slice(0, cabem), ...mais];
}

/** A grade de ícones (botões grandes de 4 por linha, nome em até 2 linhas). */
export function gradeDeIcones(icones, titulo = 'Atalhos') {
  return html`<nav class="grade-de-icones" aria-label="${titulo}" data-grade-de-icones="${icones.length}">
    ${icones.map((i) => html`<a class="icone-da-grade" href="#${i.rota}" data-icone="${i.id}" aria-label="${i.rotulo}"><span class="icone-da-grade-desenho azulejo g-${familiaDoIcone(i.icone)}">${icone(i.icone)}</span><span class="icone-da-grade-nome">${i.rotulo}</span></a>`)}
  </nav>`;
}
