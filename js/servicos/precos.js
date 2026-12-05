// Serviço Precos: preço de mercado por região e mês.
// NESTA ENTREGA É SIMULAÇÃO: a tabela vem de dados/precos-exemplo.json e todo preço é "preço de exemplo".
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import { obraEntraNaViradaDoMes } from '../nucleo/orcamento.js';

export const simulado = true;

const CHAVE = 'precos-mes';
let pronto = null;

function carregar() {
  if (!pronto) {
    pronto = fetch(new URL('../../dados/precos-exemplo.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((d) => ({
        regiao: typeof d.regiao === 'string' ? d.regiao : 'exemplo',
        meses: d.meses && typeof d.meses === 'object' ? d.meses : {},
      }));
  }
  return pronto;
}

/** Meses que a tabela de exemplo tem, do mais antigo para o mais novo: ['AAAA-MM', …]. */
export async function meses() {
  return Object.keys((await carregar()).meses).sort();
}

/** Mês de referência em uso neste aparelho. Começa no mais antigo; "simular virada do mês" passa para o seguinte. */
export async function mesAtual() {
  const lista = await meses();
  const guardado = dados.local.ler(CHAVE);
  if (lista.includes(guardado)) return guardado;
  return lista.length ? lista[0] : null;
}

/**
 * Tabela de um mês.
 * @param {string} [mes] 'AAAA-MM'. Sem mês, usa o mês atual.
 * @returns {Promise<{exemplo: true, regiao: string, mes: string|null, itens: Object<string, {descricao: string, unidade: string, preco: number, categoria: string}>}>}
 *   preco em centavos.
 */
export async function tabela(mes) {
  const d = await carregar();
  const qual = mes && Object.hasOwn(d.meses, mes) ? mes : await mesAtual();
  return { exemplo: true, regiao: d.regiao, mes: qual, itens: qual ? (d.meses[qual] || {}) : {} };
}

/**
 * A tabela inteira, mês a mês, no formato que as contas do orçamento esperam
 * (js/nucleo/orcamento.js: contextoDePreco(obra, tabelaInteira, padroes)).
 * @returns {Promise<{exemplo: true, regiao: string, meses: Object<string, Object<string, {descricao: string, unidade: string, preco: number, categoria: string}>>}>}
 */
export async function tabelaInteira() {
  const d = await carregar();
  return { exemplo: true, regiao: d.regiao, meses: d.meses };
}

/** Preço de exemplo de um código, em centavos, ou null se a tabela não tem. */
export async function preco(codigo, mes) {
  const t = await tabela(mes);
  const linha = Object.hasOwn(t.itens, codigo) ? t.itens[codigo] : null;
  return linha && typeof linha.preco === 'number' ? linha.preco : null;
}

/**
 * Simula a virada do mês da tabela: passa para o mês seguinte do arquivo de exemplo
 * e atualiza a tabela de preços das obras abertas que já têm tabela (o orçamento delas passa a usar o mês novo).
 * Obra sem tabela de preços (tabelaPrecos null, como a obra do pacote de conteúdo) continua sem: a virada não
 * cria tabela nela, e assim nenhum preço de exemplo entra em obra que não tem.
 * @returns {Promise<{ok: boolean, de: string|null, para: string|null, obras: number, motivo?: 'sem-tabela'|'ultimo-mes'}>}
 *   obras: quantas obras passaram para o mês novo
 */
export async function simularViradaDoMes() {
  const lista = await meses();
  const de = await mesAtual();
  if (!lista.length || !de) return { ok: false, de: null, para: null, obras: 0, motivo: 'sem-tabela' };
  const para = lista[lista.indexOf(de) + 1];
  if (!para) return { ok: false, de, para: null, obras: 0, motivo: 'ultimo-mes' };
  dados.local.gravar(CHAVE, para);
  const { regiao } = await carregar();
  const obras = await dados.listar('obras', { onde: obraEntraNaViradaDoMes });
  let mudadas = 0;
  for (const obra of obras) {
    // A obra é conferida de novo dentro da alteração: se perdeu a tabela nesse meio tempo, fica como está.
    const nova = await dados.alterar('obras', obra.id, (atual) => (
      obraEntraNaViradaDoMes(atual) ? { ...atual, tabelaPrecos: { regiao: atual.tabelaPrecos.regiao || regiao, mes: para } } : null
    ));
    if (nova) mudadas += 1;
  }
  return { ok: true, de, para, obras: mudadas };
}
