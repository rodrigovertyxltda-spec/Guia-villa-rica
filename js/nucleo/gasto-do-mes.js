// Quanto a obra gastou num mês (a linha "Gasto da obra no mês" da tela inicial) e o gasto até hoje × o orçado (o topo
// do Resumo). Só para quem vê preços: a tela nem chama estas contas para os outros (critério 4).
// Dinheiro em centavos inteiros. Puro: roda também no Node.

import { vale } from './modelo.js';
import { arredondar } from './dinheiro.js';
import { valorLiquidoDaCompra } from './orcamento.js';
import { mesDoInstante } from './datas.js';

function pagoNoMes(pagamento, mes) {
  return vale(pagamento) && pagamento.situacao === 'pago' && (!mes || mesDoInstante(pagamento.pagoEm) === mes);
}

function somaDasLinhas(pagamento) {
  let total = 0;
  for (const l of pagamento.linhas || []) total += arredondar(Number(l && l.valor) || 0);
  return total;
}

/**
 * Gasto da obra no mês: compras (valor que fica, depois de devolução) com data no mês e, com `comMaoDeObra`, os
 * pagamentos da equipe pagos no mês.
 * @param {{compras?: object[], pagamentos?: object[]}} d documentos da obra
 * @param {string} mes 'AAAA-MM'
 * @param {{comMaoDeObra?: boolean}} [o] comMaoDeObra: só para quem vê a folha
 * @returns {{compras: number, maoDeObra: number, total: number}} centavos
 */
export function gastoDoMes(d, mes, { comMaoDeObra = false } = {}) {
  let compras = 0;
  let maoDeObra = 0;
  for (const c of (d && d.compras) || []) {
    if (vale(c) && String(c.data || '').slice(0, 7) === mes) compras += valorLiquidoDaCompra(c);
  }
  if (comMaoDeObra) {
    for (const p of (d && d.pagamentos) || []) if (pagoNoMes(p, mes)) maoDeObra += somaDasLinhas(p);
  }
  return { compras, maoDeObra, total: compras + maoDeObra };
}

/**
 * Gasto da obra até hoje (todas as compras e, com `comMaoDeObra`, todos os pagamentos pagos) e quanto isso é do orçado.
 * @param {{compras?: object[], pagamentos?: object[]}} d
 * @param {number} orcado centavos (o total do orçamento)
 * @param {{comMaoDeObra?: boolean}} [o]
 * @returns {{gasto: number, orcado: number, percentual: number|null}} percentual de 0 em diante (pode passar de 100);
 *   null quando não há orçado
 */
export function gastoEOrcado(d, orcado, { comMaoDeObra = false } = {}) {
  let gasto = 0;
  for (const c of (d && d.compras) || []) if (vale(c)) gasto += valorLiquidoDaCompra(c);
  if (comMaoDeObra) for (const p of (d && d.pagamentos) || []) if (pagoNoMes(p, null)) gasto += somaDasLinhas(p);
  const total = Number.isSafeInteger(orcado) && orcado > 0 ? orcado : 0;
  return { gasto, orcado: total, percentual: total ? Math.round((gasto / total) * 100) : null };
}
