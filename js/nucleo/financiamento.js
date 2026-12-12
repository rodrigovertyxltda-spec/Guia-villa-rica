// Financiamento da obra (pedido do dono, 12/12/2026: "uma calculadora de financiamento de obra, aplicando na tabela
// da banca. Caixa, Banco do Brasil e outros bancos. Recurso de apoio à construção. E recurso de financiamento próprio").
//
// Como a conta anda:
// - Valor do imóvel = obra + terreno (se for comprar o terreno). Valor financiado = imóvel − entrada − FGTS − desconto
//   do governo (subsídio, que a pessoa escreve).
// - Taxa ao mês: taxa efetiva ao ano → (1 + a)^(1/12) − 1; taxa nominal ao ano (Minha Casa, Minha Vida) → a ÷ 12.
// - TR (opcional): todo mês o saldo é corrigido pela TR antes dos juros.
// - Fase de obra (modelo genérico, do jeito que os bancos descrevem "aquisição de terreno e construção"): a parte do
//   terreno sai no primeiro mês; a da obra sai em parcelas iguais, uma por mês de obra (cada medição). Enquanto a obra
//   anda, a pessoa paga só os juros (e a TR) do que já saiu, mais os seguros e a tarifa. A amortização começa depois.
// - SAC: amortização = saldo ÷ meses que faltam (parcela cai com o tempo). PRICE: parcela igual (com TR, recalculada
//   todo mês sobre o saldo corrigido). O último mês zera o saldo.
// - Encargos: seguro de morte e invalidez (MIP, % do saldo), seguro do imóvel (DFI, % do valor do imóvel) e tarifa
//   mensal (R$). Valores padrão em dados/financiamento.json, marcados "estimativa".
// - Total pago = tudo o que sai do bolso depois da entrada: fase de obra + parcelas (parecido com o CET, sem as
//   tarifas de contrato e de avaliação).
// Dinheiro sempre em centavos inteiros (Math.round a cada mês). Puro: sem tela, sem banco, sem relógio.

/** Teto do prazo, somando obra e parcelas (35 anos). */
export const LIMITE_DE_MESES = 420;
/** Teto dos meses de obra aceitos pela conta. */
export const LIMITE_DE_MESES_DE_OBRA = 60;
export const SISTEMAS = Object.freeze(['sac', 'price']);

/**
 * Taxa ao mês (fração) de uma taxa ao ano em %.
 * @param {number} anualPct ex.: 12 (12% ao ano)
 * @param {'efetiva'|'nominal'} [tipo]
 */
export function taxaMensalDaAnual(anualPct, tipo = 'efetiva') {
  const a = Number(anualPct) / 100;
  if (!Number.isFinite(a) || a <= 0) return 0;
  return tipo === 'nominal' ? a / 12 : (1 + a) ** (1 / 12) - 1;
}

/** Taxa efetiva ao ano (em %) de uma taxa ao mês (fração). */
export function taxaAnualDaMensal(mensal) {
  return ((1 + mensal) ** 12 - 1) * 100;
}

function inteiro(n) {
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function fracao(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/**
 * Parcela fixa da PRICE (sem encargos), em centavos.
 * @param {number} valor centavos
 * @param {number} i taxa ao mês (fração)
 * @param {number} n meses
 */
export function parcelaPrice(valor, i, n) {
  if (n <= 0 || valor <= 0) return 0;
  if (i === 0) return Math.round(valor / n);
  return Math.round((valor * i) / (1 - (1 + i) ** -n));
}

/**
 * Liberações da obra, mês a mês, em centavos: `inicial` (o terreno) no mês 1 e `valor` dividido em `meses` partes
 * iguais (a sobra de centavos vai na última). A soma é sempre inicial + valor.
 */
export function liberacoesIguais(valor, meses, inicial = 0) {
  const n = Math.max(1, Math.round(Number(meses) || 1));
  const v = inteiro(valor);
  const parte = Math.floor(v / n);
  const lista = Array.from({ length: n }, () => parte);
  lista[n - 1] += v - parte * n;
  lista[0] += inteiro(inicial);
  return lista;
}

/**
 * Fase de obra: a pessoa paga juros (e TR) do que já foi liberado, mais os encargos.
 * @param {{liberacoes: number[], taxaMensal: number, tr?: number, mip?: number, dfi?: number, valorDoImovel?: number,
 *   tarifa?: number}} o  tr, mip e dfi em fração ao mês; tarifa em centavos ao mês
 * @returns {{meses: {mes: number, liberado: number, saldo: number, juros: number, encargos: number, total: number}[],
 *   totalJuros: number, totalEncargos: number, total: number, maior: number, saldo: number}}
 */
export function faseDeObra(o) {
  const i = fracao(o.taxaMensal);
  const tr = fracao(o.tr);
  const mip = fracao(o.mip);
  const dfiMes = Math.round(inteiro(o.valorDoImovel) * fracao(o.dfi));
  const tarifa = inteiro(o.tarifa);
  let saldo = 0;
  const meses = [];
  let totalJuros = 0;
  let totalEncargos = 0;
  for (const [k, liberado] of (o.liberacoes || []).entries()) {
    saldo += inteiro(liberado);
    // Juros e TR do mês são pagos: o saldo não cresce.
    const juros = Math.round(saldo * ((1 + i) * (1 + tr) - 1));
    const encargos = Math.round(saldo * mip) + dfiMes + tarifa;
    totalJuros += juros;
    totalEncargos += encargos;
    meses.push({ mes: k + 1, liberado: inteiro(liberado), saldo, juros, encargos, total: juros + encargos });
  }
  const maior = meses.reduce((m, x) => Math.max(m, x.total), 0);
  return { meses, totalJuros, totalEncargos, total: totalJuros + totalEncargos, maior, saldo };
}

/**
 * Tabela de amortização (SAC ou PRICE), mês a mês.
 * @param {{valor: number, meses: number, taxaMensal: number, sistema?: 'sac'|'price', tr?: number, mip?: number,
 *   dfi?: number, valorDoImovel?: number, tarifa?: number}} o
 * @returns {{parcelas: {mes: number, saldoInicial: number, correcao: number, juros: number, amortizacao: number,
 *   encargos: number, prestacao: number, total: number, saldoFinal: number}[], primeira: number, ultima: number,
 *   maior: number, totalPago: number, totalJuros: number, totalCorrecao: number, totalEncargos: number}}
 */
export function tabela(o) {
  const n = Math.max(0, Math.round(Number(o.meses) || 0));
  const i = fracao(o.taxaMensal);
  const tr = fracao(o.tr);
  const mip = fracao(o.mip);
  const dfiMes = Math.round(inteiro(o.valorDoImovel) * fracao(o.dfi));
  const tarifa = inteiro(o.tarifa);
  const sistema = o.sistema === 'price' ? 'price' : 'sac';
  let saldo = inteiro(o.valor);
  const parcelas = [];
  const fixa = sistema === 'price' && tr === 0 ? parcelaPrice(saldo, i, n) : null;
  let totalJuros = 0;
  let totalCorrecao = 0;
  let totalEncargos = 0;
  let totalPago = 0;
  for (let k = 0; k < n && saldo > 0; k += 1) {
    const faltam = n - k;
    const saldoInicial = saldo;
    const correcao = Math.round(saldo * tr);
    saldo += correcao;
    const juros = Math.round(saldo * i);
    let amortizacao;
    if (faltam === 1) amortizacao = saldo;
    else if (sistema === 'sac') amortizacao = Math.round(saldo / faltam);
    else amortizacao = Math.min(saldo, (fixa ?? parcelaPrice(saldo, i, faltam)) - juros);
    amortizacao = Math.max(0, amortizacao);
    const encargos = Math.round(saldo * mip) + dfiMes + tarifa;
    const prestacao = juros + amortizacao;
    saldo -= amortizacao;
    totalJuros += juros;
    totalCorrecao += correcao;
    totalEncargos += encargos;
    totalPago += prestacao + encargos;
    parcelas.push({ mes: k + 1, saldoInicial, correcao, juros, amortizacao, encargos, prestacao, total: prestacao + encargos, saldoFinal: saldo });
  }
  const primeira = parcelas.length ? parcelas[0].total : 0;
  const ultima = parcelas.length ? parcelas[parcelas.length - 1].total : 0;
  const maior = parcelas.reduce((m, p) => Math.max(m, p.total), 0);
  return { parcelas, primeira, ultima, maior, totalPago, totalJuros, totalCorrecao, totalEncargos };
}

/**
 * Quanto dá para financiar com uma parcela máxima (a primeira parcela, a maior no SAC), em centavos. Conta direta:
 * primeira = F × (1 + TR) × fator + F × (1 + TR) × MIP + DFI + tarifa, com fator = 1/n + i (SAC) ou o da PRICE.
 * @returns {number} centavos (0 quando a parcela não cobre nem os encargos fixos)
 */
export function financiavelPelaParcela(parcela, o) {
  const n = Math.max(1, Math.round(Number(o.meses) || 1));
  const i = fracao(o.taxaMensal);
  const tr = fracao(o.tr);
  const fixos = Math.round(inteiro(o.valorDoImovel) * fracao(o.dfi)) + inteiro(o.tarifa);
  const sobra = inteiro(parcela) - fixos;
  if (sobra <= 0) return 0;
  const fator = o.sistema === 'price' ? (i === 0 ? 1 / n : i / (1 - (1 + i) ** -n)) : 1 / n + i;
  return Math.floor(sobra / ((1 + tr) * (fator + fracao(o.mip))));
}

/**
 * A simulação inteira.
 * @param {{valorObra: number, valorTerreno?: number, entrada?: number, fgts?: number, subsidio?: number,
 *   meses: number, mesesDeObra?: number, sistema?: 'sac'|'price', taxaAnual: number, tipoTaxa?: 'efetiva'|'nominal',
 *   trAoMes?: number, mipAoMes?: number, dfiAoMes?: number, tarifa?: number, parcelaMaxima?: number|null,
 *   cotaMaxima?: number|null}} e  valores em centavos; taxas em % (trAoMes, mipAoMes, dfiAoMes: % ao mês)
 */
export function simular(e) {
  const valorObra = inteiro(e.valorObra);
  const valorTerreno = inteiro(e.valorTerreno);
  const valorDoImovel = valorObra + valorTerreno;
  const proprios = inteiro(e.entrada) + inteiro(e.fgts);
  const subsidio = inteiro(e.subsidio);
  const meses = Math.round(Number(e.meses) || 0);
  const mesesDeObra = Math.round(Number(e.mesesDeObra) || 0);
  const sistema = e.sistema === 'price' ? 'price' : 'sac';
  const erros = [];
  if (valorDoImovel <= 0) erros.push('sem-valor');
  if (meses < 1) erros.push('sem-prazo');
  if (mesesDeObra < 0 || mesesDeObra > LIMITE_DE_MESES_DE_OBRA) erros.push('obra-longa');
  if (meses + mesesDeObra > LIMITE_DE_MESES) erros.push('prazo-longo');
  const financiado = valorDoImovel - proprios - subsidio;
  if (!erros.length && financiado <= 0) erros.push('sem-financiamento');
  const base = { sistema, valorObra, valorTerreno, valorDoImovel, recursosProprios: proprios, subsidio, financiado: Math.max(0, financiado), meses, mesesDeObra };
  if (erros.length) return { ok: false, erros, ...base };

  const taxaMensal = taxaMensalDaAnual(e.taxaAnual, e.tipoTaxa);
  const tr = fracao(e.trAoMes) / 100;
  const encargos = { mip: fracao(e.mipAoMes) / 100, dfi: fracao(e.dfiAoMes) / 100, valorDoImovel, tarifa: inteiro(e.tarifa) };

  let fase = null;
  if (mesesDeObra > 0) {
    // A parte do terreno sai no primeiro mês; a da obra, em partes iguais. O dinheiro próprio e o desconto entram
    // na mesma proporção nas duas partes.
    const doTerreno = valorDoImovel ? Math.round((financiado * valorTerreno) / valorDoImovel) : 0;
    fase = faseDeObra({ liberacoes: liberacoesIguais(financiado - doTerreno, mesesDeObra, doTerreno), taxaMensal, tr, ...encargos });
  }
  const amortizacao = tabela({ valor: financiado, meses, taxaMensal, sistema, tr, ...encargos });
  const totalPago = amortizacao.totalPago + (fase ? fase.total : 0);
  const totalJuros = amortizacao.totalJuros + amortizacao.totalCorrecao + (fase ? fase.totalJuros : 0);
  const totalEncargos = amortizacao.totalEncargos + (fase ? fase.totalEncargos : 0);
  const parcelaMaxima = Number.isSafeInteger(e.parcelaMaxima) && e.parcelaMaxima > 0 ? e.parcelaMaxima : null;
  const maiorParcela = Math.max(amortizacao.maior, fase ? fase.maior : 0);
  const cota = Number(e.cotaMaxima) > 0 ? Number(e.cotaMaxima) : null;
  return {
    ok: true,
    erros: [],
    ...base,
    taxaMensal,
    taxaAnualEfetiva: taxaAnualDaMensal(taxaMensal),
    fase,
    amortizacao,
    parcelaNaObra: fase ? fase.maior : 0,
    primeira: amortizacao.primeira,
    ultima: amortizacao.ultima,
    maiorParcela,
    totalPago,
    totalJuros,
    totalEncargos,
    parcelaMaxima,
    cabe: parcelaMaxima === null ? null : maiorParcela <= parcelaMaxima,
    financiavelPelaParcela: parcelaMaxima === null ? null : financiavelPelaParcela(parcelaMaxima, { meses, taxaMensal, sistema, tr, ...encargos }),
    acimaDaCota: cota !== null && financiado > Math.round((valorDoImovel * cota) / 100),
    cotaMaxima: cota,
  };
}

/**
 * As propostas que a pessoa recebeu (a taxa que cada banco informou, com ou sem TR, SAC ou PRICE), do menor para o
 * maior total pago; empate: a menor primeira parcela. O app não tem taxa de banco: só compara o que a pessoa digitou.
 * Proposta sem taxa (campo em branco) fica de fora. Cada item: { proposta, r, menorTotal, menorParcela }.
 * @param {object} entrada a de simular, sem taxaAnual/tipoTaxa/sistema
 * @param {{taxaAnual: number|null, tipoTaxa?: string, comTR?: boolean, sistema?: 'sac'|'price'}[]} propostas
 */
export function compararPropostas(entrada, propostas) {
  const lista = (propostas || [])
    .filter((p) => p && Number.isFinite(Number(p.taxaAnual)) && p.taxaAnual !== null && p.taxaAnual !== '' && Number(p.taxaAnual) >= 0)
    .map((p) => ({
      proposta: p,
      r: simular({
        ...entrada, taxaAnual: Number(p.taxaAnual), tipoTaxa: p.tipoTaxa || 'efetiva',
        trAoMes: p.comTR === false ? 0 : entrada.trAoMes, sistema: p.sistema === 'price' ? 'price' : (p.sistema === 'sac' ? 'sac' : entrada.sistema),
      }),
    }))
    .filter((x) => x.r.ok)
    .sort((a, b) => a.r.totalPago - b.r.totalPago || a.r.maiorParcela - b.r.maiorParcela);
  if (!lista.length) return [];
  const menorParcela = Math.min(...lista.map((x) => x.r.primeira));
  return lista.map((x, k) => ({ ...x, menorTotal: k === 0, menorParcela: x.r.primeira === menorParcela }));
}

/**
 * Pontos para o desenho da parcela ao longo do tempo (fase de obra + parcelas), no máximo `pontos` (média por trecho).
 * @returns {{mes: number, valor: number, obra: boolean}[]}
 */
export function serieDaParcela(r, pontos = 60) {
  if (!r || !r.ok) return [];
  const todos = [
    ...(r.fase ? r.fase.meses.map((m) => ({ valor: m.total, obra: true })) : []),
    ...r.amortizacao.parcelas.map((p) => ({ valor: p.total, obra: false })),
  ];
  if (todos.length <= pontos) return todos.map((x, k) => ({ mes: k + 1, ...x }));
  const passo = todos.length / pontos;
  const saida = [];
  for (let k = 0; k < pontos; k += 1) {
    const ini = Math.floor(k * passo);
    const fim = Math.max(ini + 1, Math.floor((k + 1) * passo));
    const trecho = todos.slice(ini, fim);
    saida.push({ mes: ini + 1, valor: Math.round(trecho.reduce((s, x) => s + x.valor, 0) / trecho.length), obra: trecho.some((x) => x.obra) });
  }
  return saida;
}
