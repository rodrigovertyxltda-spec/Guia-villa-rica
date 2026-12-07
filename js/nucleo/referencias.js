// Referências de exemplo (dados/referencias.json): o que é comum de área e de custo por m², para o app avisar
// "confira as medidas". É referência, nunca regra: nenhum aviso daqui trava nada, e os números são de exemplo
// (a revisar por engenheiro).
//
// - faixasDosComodos: as faixas de área de cada cômodo, lidas dos modelos (faixaDeReferencia), sem repetir nada;
// - areaComumPorQuartos: a área construída comum de uma casa pelo número de quartos;
// - avisoDoCusto: o total da estimativa dividido pela base do tipo (m², pessoa, m² de muro) fora da faixa do padrão;
// - faixaPorUF: a faixa de custo por m² da casa no estado, a partir do custo por m² de referência do sindicato da
//   construção do estado (bloco faixasPorUF); estado sem valor conferido dá null, e quem chama fica com a faixa
//   nacional (custoComumNaUF já faz essa troca). conferirFaixasPorUF confere o bloco antes de publicar.
//
// Regra pura: não lê relógio, banco nem tela. Dinheiro em centavos inteiros. Roda também no Node.

import { calcular } from './estimador.js';
import { ehDia, ehMes, formatarMes, mesDoDia } from './datas.js';
import { PADROES, UFS } from './modelo.js';

/** Como cada padrão aparece no texto. */
export const NOMES_DOS_PADROES = Object.freeze({ economico: 'econômico', medio: 'médio', alto: 'alto' });

/**
 * @typedef {{minimo: number, maximo: number}} Faixa
 * @typedef {{base: string, rotulo?: string, economico?: Faixa, medio?: Faixa, alto?: Faixa}} CustoDoTipo
 * @typedef {{sem: number, com?: number, material?: number, maoDeObra?: number, despesaAdministrativa?: number,
 *   equipamento?: number}} CustoDoPadrao centavos por m²; as quatro partes somam o `sem`
 * @typedef {{mes?: string, comoConferida: string, lidoEm: string, economico: CustoDoPadrao, medio: CustoDoPadrao,
 *   alto: CustoDoPadrao}} CustoDoEstado
 * @typedef {{mes: string, fonte: string, conferencia?: string, tipos: string[], projetoPadrao?: Record<string, string>,
 *   regra: {base: string, fatorMinimo: number, fatorMaximo: number}, fraseTela: string,
 *   ufs: Record<string, CustoDoEstado>}} FaixasPorUF
 * @typedef {{
 *   areaPorQuartos?: {faixas?: Array<{quartos: number, minimo: number, maximo: number}>},
 *   custoPorM2?: {mes?: string, tipos?: Record<string, CustoDoTipo>},
 *   faixasPorUF?: FaixasPorUF,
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

// ───────────────────────── faixa por estado ─────────────────────────
//
// Bloco faixasPorUF de dados/referencias.json: retrato de um mês do custo por m² de referência do sindicato da
// construção de cada estado (casa de um pavimento), em centavos por m², nos três padrões. A faixa do estado é
// fatorMinimo × e fatorMaximo × o valor sem desoneração do padrão (regra do bloco, a decidir com o engenheiro: o custo
// de referência não inclui fundação, projeto e lucro do construtor, por isso o teto é folgado).
// Só entra valor lido no arquivo do sindicato do estado (comoConferida "arquivo lido"). Valor torto (fora de 1.000 a
// 8.000 por m², "com desoneração" maior que "sem", partes que não somam, padrão faltando, padrões fora de ordem) não
// vira faixa: o estado fica sem faixa própria, e a calculadora continua com a faixa nacional.

/** "Simples" é o nome do padrão econômico na calculadora. */
const APELIDOS_DO_PADRAO = Object.freeze({ simples: 'economico' });

/** A única conferência que deixa o valor de um estado entrar. */
export const CONFERIDA_NO_ARQUIVO = 'arquivo lido';

/** Custo por m² de referência fora disto (centavos por m²) é erro de leitura. */
export const LIMITES_DO_CUSTO_POR_M2 = Object.freeze({ minimo: 100000, maximo: 800000 });

/** Mudança do valor contra o mês anterior acima desta fração vai para revisão. */
export const MUDANCA_PARA_REVISAO = 0.05;

/** Folga da soma das partes contra o total (fração). */
const FOLGA_DA_SOMA = 0.01;

/** As partes do custo por m² de referência que o arquivo do sindicato traz (somam o total sem desoneração). */
const PARTES_DO_CUSTO = Object.freeze(['material', 'maoDeObra', 'despesaAdministrativa', 'equipamento']);

const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const ehCentavos = (v) => Number.isInteger(v) && v > 0;

function siglaDaUF(uf) {
  if (typeof uf !== 'string') return null;
  const sigla = uf.trim().toUpperCase();
  return UFS.includes(sigla) ? sigla : null;
}

function padraoDaFaixa(padrao) {
  if (typeof padrao !== 'string') return null;
  const chave = Object.hasOwn(APELIDOS_DO_PADRAO, padrao) ? APELIDOS_DO_PADRAO[padrao] : padrao;
  return PADROES.includes(chave) ? chave : null;
}

/** A regra da faixa ({fatorMinimo, fatorMaximo}), ou null se estiver torta. */
function regraDoBloco(bloco) {
  const regra = bloco?.regra;
  if (!ehObjeto(regra) || regra.base !== 'sem') return null;
  const { fatorMinimo, fatorMaximo } = regra;
  if (!Number.isFinite(fatorMinimo) || !Number.isFinite(fatorMaximo)) return null;
  if (!(fatorMinimo > 0 && fatorMinimo < 1 && fatorMaximo > 1)) return null;
  return { fatorMinimo, fatorMaximo };
}

/** O mês do valor de um estado: o dele ou, sem ele, o mês do retrato. */
function mesDoEstado(doEstado, bloco) {
  return doEstado?.mes ?? bloco?.mes;
}

/**
 * O que está torto no valor de um estado. Lista vazia: o valor pode virar faixa.
 * @param {string} sigla
 * @param {unknown} doEstado
 * @param {unknown} bloco
 * @returns {string[]}
 */
function problemasDoEstado(sigla, doEstado, bloco) {
  if (!ehObjeto(doEstado)) return [`${sigla}: sem valores`];
  const problemas = [];
  if (doEstado.comoConferida !== CONFERIDA_NO_ARQUIVO) {
    problemas.push(`${sigla}: só entra valor lido no arquivo do sindicato do estado (comoConferida "${CONFERIDA_NO_ARQUIVO}")`);
  }
  const mes = mesDoEstado(doEstado, bloco);
  if (!ehMes(mes)) problemas.push(`${sigla}: mês torto`);
  else if (ehMes(bloco?.mes) && mes > bloco.mes) problemas.push(`${sigla}: mês depois do mês do retrato`);
  if (!ehDia(doEstado.lidoEm)) problemas.push(`${sigla}: falta o dia em que o arquivo foi lido (lidoEm)`);
  else if (ehMes(mes) && mesDoDia(doEstado.lidoEm) < mes) problemas.push(`${sigla}: lido antes do mês do valor`);
  let anterior = null;
  for (const padrao of PADROES) {
    const valor = doEstado[padrao];
    const nome = `${sigla}, padrão ${NOMES_DOS_PADROES[padrao]}`;
    if (!ehObjeto(valor)) {
      problemas.push(`${nome}: falta o padrão (os três padrões do mesmo mês)`);
      anterior = null;
      continue;
    }
    if (!ehCentavos(valor.sem)) {
      problemas.push(`${nome}: o valor sem desoneração tem de ser centavos inteiros`);
      anterior = null;
      continue;
    }
    if (valor.sem < LIMITES_DO_CUSTO_POR_M2.minimo || valor.sem > LIMITES_DO_CUSTO_POR_M2.maximo) {
      problemas.push(`${nome}: fora de 1.000 a 8.000 por m² (erro de leitura?)`);
    }
    if (valor.com !== undefined && (!ehCentavos(valor.com) || valor.com > valor.sem)) {
      problemas.push(`${nome}: o valor com desoneração tem de ser centavos inteiros e não passar do sem desoneração`);
    }
    const partes = PARTES_DO_CUSTO.filter((k) => valor[k] !== undefined);
    if (partes.some((k) => !Number.isInteger(valor[k]) || valor[k] < 0)) {
      problemas.push(`${nome}: parte do custo que não é centavos inteiros`);
    } else if (partes.length) {
      const soma = partes.reduce((s, k) => s + valor[k], 0);
      const completa = partes.length === PARTES_DO_CUSTO.length;
      if (completa ? Math.abs(soma - valor.sem) > valor.sem * FOLGA_DA_SOMA : soma > valor.sem * (1 + FOLGA_DA_SOMA)) {
        problemas.push(`${nome}: as partes (material, mão de obra, despesa administrativa e equipamento) não somam o total`);
      }
    }
    if (anterior !== null && valor.sem <= anterior) problemas.push(`${nome}: não passa do padrão de baixo (colunas trocadas?)`);
    anterior = valor.sem;
  }
  return problemas;
}

/**
 * A frase da tela para a faixa do estado: "Custo por m² de referência do sindicato da construção do seu estado,
 * novembro de 2026. Não inclui fundação, projeto e lucro do construtor." Texto puro (a tela põe como texto).
 * @param {unknown} fraseTela o modelo do bloco, com {mes}
 * @param {string} mes
 * @returns {string} '' sem modelo ou sem mês
 */
function fraseDaFaixa(fraseTela, mes) {
  const nomeDoMes = formatarMes(mes);
  if (typeof fraseTela !== 'string' || !fraseTela.includes('{mes}') || !nomeDoMes) return '';
  return fraseTela.replaceAll('{mes}', nomeDoMes);
}

/**
 * A faixa de custo por m² da casa no estado e no padrão, pelo custo por m² de referência do sindicato da construção
 * do estado (bloco faixasPorUF de dados/referencias.json). Referência, nunca regra.
 * @param {string} uf sigla do estado ('PR', 'pr' e ' PR ' valem)
 * @param {string} padrao 'economico' (ou 'simples', o nome na calculadora), 'medio' ou 'alto'
 * @param {Referencias} referencias o dados/referencias.json inteiro
 * @returns {{uf: string, padrao: string, mes: string, fonte: string, referencia: number, minimo: number,
 *   maximo: number, frase: string}|null} centavos por m² (referencia: o valor sem desoneração do padrão); null para
 *   estado sem valor conferido, estado ou padrão desconhecido, valor torto ou bloco torto (aí vale a faixa nacional)
 */
export function faixaPorUF(uf, padrao, referencias) {
  const bloco = referencias?.faixasPorUF;
  const sigla = siglaDaUF(uf);
  const chave = padraoDaFaixa(padrao);
  const regra = regraDoBloco(bloco);
  if (!sigla || !chave || !regra || typeof bloco.fonte !== 'string' || !bloco.fonte) return null;
  if (!ehObjeto(bloco.ufs) || !Object.hasOwn(bloco.ufs, sigla)) return null;
  const doEstado = bloco.ufs[sigla];
  if (problemasDoEstado(sigla, doEstado, bloco).length) return null;
  const referencia = doEstado[chave].sem;
  const mes = mesDoEstado(doEstado, bloco);
  return {
    uf: sigla,
    padrao: chave,
    mes,
    fonte: bloco.fonte,
    referencia,
    minimo: Math.round(referencia * regra.fatorMinimo),
    maximo: Math.round(referencia * regra.fatorMaximo),
    frase: fraseDaFaixa(bloco.fraseTela, mes),
  };
}

/**
 * Como custoComum, mas com a faixa do estado quando o tipo usa a faixa por estado (faixasPorUF.tipos), a base é m² e
 * o estado tem valor conferido; senão, a faixa nacional de hoje (o mesmo que custoComum devolve).
 * @param {string} tipo
 * @param {string} padrao economico, medio ou alto
 * @param {string|null|undefined} uf sigla do estado da obra
 * @param {Referencias} referencias
 * @returns {{base: string, rotulo: string, faixa: Faixa, uf?: string, mes?: string, fonte?: string, frase?: string}|null}
 */
export function custoComumNaUF(tipo, padrao, uf, referencias) {
  const nacional = custoComum(tipo, padrao, referencias);
  const tipos = referencias?.faixasPorUF?.tipos;
  if (!nacional || nacional.base !== 'area' || !Array.isArray(tipos) || !tipos.includes(tipo)) return nacional;
  const doEstado = faixaPorUF(uf, padrao, referencias);
  if (!doEstado) return nacional;
  return {
    base: nacional.base,
    rotulo: nacional.rotulo,
    faixa: { minimo: doEstado.minimo, maximo: doEstado.maximo },
    uf: doEstado.uf,
    mes: doEstado.mes,
    fonte: doEstado.fonte,
    frase: doEstado.frase,
  };
}

/**
 * Confere o bloco faixasPorUF antes de publicar (o que o plano de importação manda conferir): os três padrões do
 * mesmo mês, "sem desoneração" maior ou igual a "com", as partes somando o total (folga de 1%), valor entre 1.000 e
 * 8.000 por m², só "arquivo lido" e, com o mês anterior, mudança de até 5% (acima disso, revisão).
 * @param {unknown} bloco o faixasPorUF
 * @param {{fontes?: Array<{id: string, comoConferida?: string, idsAntigos?: string[]}>, anterior?: unknown}} [opcoes]
 *   fontes: a lista de dados/fontes.json (a fonte do bloco tem de estar lá e, com algum estado preenchido, conferida
 *   no arquivo); anterior: o faixasPorUF do mês anterior
 * @returns {{ok: boolean, problemas: string[]}}
 */
export function conferirFaixasPorUF(bloco, opcoes = {}) {
  if (!ehObjeto(bloco)) return { ok: false, problemas: ['faixasPorUF: não é um bloco'] };
  const problemas = [];
  if (!ehMes(bloco.mes)) problemas.push('faixasPorUF: mês do retrato torto (AAAA-MM)');
  if (typeof bloco.fonte !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(bloco.fonte)) problemas.push('faixasPorUF: fonte sem id');
  if (!regraDoBloco(bloco)) problemas.push('faixasPorUF: regra torta (base "sem", fatorMinimo entre 0 e 1, fatorMaximo acima de 1)');
  if (!Array.isArray(bloco.tipos) || !bloco.tipos.length || !bloco.tipos.every((t) => typeof t === 'string' && t)) {
    problemas.push('faixasPorUF: tipos sem lista');
  }
  if (typeof bloco.fraseTela !== 'string' || !bloco.fraseTela.includes('{mes}') || /[<>]/.test(bloco.fraseTela)) {
    problemas.push('faixasPorUF: fraseTela sem {mes} ou com sinal de HTML');
  }
  if (!ehObjeto(bloco.ufs)) {
    problemas.push('faixasPorUF: ufs não é um bloco');
    return { ok: false, problemas };
  }
  const siglas = Object.keys(bloco.ufs);
  for (const sigla of siglas) {
    if (!UFS.includes(sigla)) {
      problemas.push(`${sigla}: não é a sigla de um estado`);
      continue;
    }
    problemas.push(...problemasDoEstado(sigla, bloco.ufs[sigla], bloco));
  }
  if (Array.isArray(opcoes.fontes)) {
    const achar = (id) => opcoes.fontes.find((f) => f?.id === id || (Array.isArray(f?.idsAntigos) && f.idsAntigos.includes(id)));
    const fonte = achar(bloco.fonte);
    if (!fonte) problemas.push(`faixasPorUF: a fonte "${bloco.fonte}" não está na biblioteca de fontes`);
    else if (siglas.length && fonte.comoConferida !== CONFERIDA_NO_ARQUIVO) {
      problemas.push(`faixasPorUF: com estado preenchido, a fonte "${bloco.fonte}" tem de estar conferida no arquivo na biblioteca`);
    }
    if (bloco.conferencia !== undefined && !achar(bloco.conferencia)) {
      problemas.push(`faixasPorUF: a fonte de conferência "${bloco.conferencia}" não está na biblioteca de fontes`);
    }
  }
  const antes = ehObjeto(opcoes.anterior) && ehObjeto(opcoes.anterior.ufs) ? opcoes.anterior.ufs : null;
  if (antes) {
    for (const sigla of siglas) {
      for (const padrao of PADROES) {
        const doMes = bloco.ufs[sigla]?.[padrao]?.sem;
        const doMesAnterior = antes[sigla]?.[padrao]?.sem;
        if (!ehCentavos(doMes) || !ehCentavos(doMesAnterior)) continue;
        if (Math.abs(doMes - doMesAnterior) > doMesAnterior * MUDANCA_PARA_REVISAO) {
          problemas.push(`${sigla}, padrão ${NOMES_DOS_PADROES[padrao]}: mudou mais de 5% contra o mês anterior (vai para revisão)`);
        }
      }
    }
  }
  return { ok: problemas.length === 0, problemas };
}
