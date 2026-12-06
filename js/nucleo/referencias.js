// Referências de exemplo (dados/referencias.json): o que é comum de área e de custo por m², para o app avisar
// "confira as medidas". É referência, nunca regra: nenhum aviso daqui trava nada, e os números são de exemplo
// (a revisar por engenheiro).
//
// - faixasDosComodos: as faixas de área de cada cômodo, lidas dos modelos (faixaDeReferencia), sem repetir nada;
// - areaComumPorQuartos: a área construída comum de uma casa pelo número de quartos;
// - avisoDoCusto: o total da estimativa dividido pela base do tipo (m², pessoa, m² de muro) fora da faixa do padrão.
//
// Regra pura: não lê relógio, banco nem tela. Dinheiro em centavos inteiros. Roda também no Node.

import { calcular } from './estimador.js';

/** Como cada padrão aparece no texto. */
export const NOMES_DOS_PADROES = Object.freeze({ economico: 'econômico', medio: 'médio', alto: 'alto' });

/**
 * @typedef {{minimo: number, maximo: number}} Faixa
 * @typedef {{base: string, rotulo?: string, economico?: Faixa, medio?: Faixa, alto?: Faixa}} CustoDoTipo
 * @typedef {{
 *   areaPorQuartos?: {faixas?: Array<{quartos: number, minimo: number, maximo: number}>},
 *   custoPorM2?: {mes?: string, tipos?: Record<string, CustoDoTipo>},
 * }} Referencias
 */

function ehFaixa(faixa) {
  return Boolean(faixa) && Number.isFinite(faixa.minimo) && Number.isFinite(faixa.maximo) && faixa.minimo <= faixa.maximo;
}

/**
 * Faixas de área de cada cômodo, como estão nos modelos (`faixaDeReferencia` de cada local). Um item por tipo e
 * cômodo, na ordem dos modelos e dos locais.
 * @param {Array<{tipo: string, locais?: Array<{chave: string, nome: string, faixaDeReferencia?: Faixa}>}>} modelos
 * @returns {Array<{tipo: string, chave: string, nome: string, faixa: Faixa}>}
 */
export function faixasDosComodos(modelos) {
  const lista = [];
  for (const modelo of Array.isArray(modelos) ? modelos : []) {
    for (const local of modelo?.locais || []) {
      const faixa = local?.faixaDeReferencia;
      if (!ehFaixa(faixa)) continue;
      lista.push({ tipo: modelo.tipo, chave: local.chave, nome: local.nome, faixa: { minimo: faixa.minimo, maximo: faixa.maximo } });
    }
  }
  return lista;
}

/**
 * Área construída comum (m²) para o número de quartos. Mais quartos que a última faixa usam a última.
 * @param {number} quartos
 * @param {Referencias} referencias
 * @returns {Faixa|null} null sem quartos ou sem a tabela
 */
export function areaComumPorQuartos(quartos, referencias) {
  const n = Math.floor(Number(quartos));
  if (!Number.isFinite(n) || n < 1) return null;
  const faixas = (referencias?.areaPorQuartos?.faixas || []).filter((f) => ehFaixa(f) && Number.isFinite(f.quartos))
    .sort((a, b) => a.quartos - b.quartos);
  if (!faixas.length) return null;
  const achada = faixas.find((f) => f.quartos === n) ?? (n > faixas[faixas.length - 1].quartos ? faixas[faixas.length - 1] : null);
  return achada ? { minimo: achada.minimo, maximo: achada.maximo } : null;
}

/**
 * Faixa de custo comum (centavos por unidade da base) do tipo e do padrão.
 * @param {string} tipo
 * @param {string} padrao economico, medio ou alto
 * @param {Referencias} referencias
 * @returns {{base: string, rotulo: string, faixa: Faixa}|null}
 */
export function custoComum(tipo, padrao, referencias) {
  const doTipo = referencias?.custoPorM2?.tipos?.[tipo];
  const faixa = doTipo?.[padrao];
  if (!doTipo || typeof doTipo.base !== 'string' || !ehFaixa(faixa)) return null;
  return { base: doTipo.base, rotulo: doTipo.rotulo || 'por m²', faixa: { minimo: faixa.minimo, maximo: faixa.maximo } };
}

/**
 * Aviso quando o total por m² (ou por pessoa, ou por m² de muro) fica fora do comum para o padrão:
 * "O total por m² ficou bem acima do comum para o padrão médio: confira as medidas." Não trava nada.
 * @param {{tipo: string, padrao?: string, total: number, parametros?: Record<string, unknown>}} obra
 *   total em centavos (o total da estimativa no padrão); parametros como a estimativa guardou
 * @param {Referencias} referencias
 * @returns {{tipo: string, padrao: string, direcao: 'acima'|'abaixo', texto: string, porUnidade: number,
 *   faixa: Faixa, rotulo: string}|null} null quando está no comum, quando o tipo não tem referência ou falta medida
 */
export function avisoDoCusto(obra, referencias) {
  const padrao = obra?.padrao || obra?.parametros?.padrao || 'medio';
  const comum = custoComum(obra?.tipo, padrao, referencias);
  const total = Number(obra?.total);
  if (!comum || !Number.isFinite(total) || total <= 0) return null;
  let base = 0;
  try {
    base = calcular(comum.base, obra?.parametros || {});
  } catch {
    return null;
  }
  if (!(base > 0)) return null;
  const porUnidade = Math.round(total / base);
  const direcao = porUnidade > comum.faixa.maximo ? 'acima' : porUnidade < comum.faixa.minimo ? 'abaixo' : null;
  if (!direcao) return null;
  const nomeDoPadrao = NOMES_DOS_PADROES[padrao] || padrao;
  return {
    tipo: obra.tipo,
    padrao,
    direcao,
    texto: `O total ${comum.rotulo} ficou bem ${direcao} do comum para o padrão ${nomeDoPadrao}: confira as medidas.`,
    porUnidade,
    faixa: comum.faixa,
    rotulo: comum.rotulo,
  };
}
