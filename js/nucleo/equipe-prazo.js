// Equipe e prazo da obra: quanta gente de cada função a obra pede, em quanto tempo termina com a equipe que a pessoa
// tem, e quanta gente precisa para terminar num prazo. Tudo sai das etapas da obra (serviço e medida, já calculados pelo
// estimador) e de dados/composicoes.json (dias de trabalho de cada função por unidade e a equipe típica de cada serviço).
//
// Como a conta anda:
// - Cada serviço cai numa das ETAPAS_DA_OBRA pela fase dele. Uma etapa só começa quando a anterior termina (fundação
//   antes das paredes, reboco antes do piso...). Dentro da etapa, cada função trabalha ao mesmo tempo que as outras.
// - Duração da etapa = o maior "dias de serviço da função ÷ pessoas da função", arredondado para cima (dia inteiro).
// - Gente a mais não ajuda sem fim: cada pessoa precisa de pelo menos DIAS_MINIMOS_POR_PESSOA dias de serviço na etapa
//   (gente demais no mesmo cômodo atrapalha mais do que ajuda).
// - Meses = dias de trabalho ÷ dias úteis do mês (padrão 22, a pessoa pode mudar).
// - Dinheiro só com a diária que a própria pessoa informou na folha da obra: o app não inventa salário.
// Puro: sem tela, sem banco, sem relógio. Roda também no Node (testes de unidade).

import { ehDia, mesDoDia, somarMeses } from './datas.js';

/** Dias de trabalho num mês, quando a pessoa não diz outro número. */
export const DIAS_UTEIS_POR_MES = 22;
/** Cada pessoa a mais na mesma função precisa de pelo menos estes dias de serviço na etapa (uma semana de trabalho). */
export const DIAS_MINIMOS_POR_PESSOA = 5;
/** Teto de pessoas de uma função (campo da tela e conta). */
export const LIMITE_DE_PESSOAS = 60;
/** Teto do prazo pedido, em meses. */
export const LIMITE_DE_MESES = 60;

/**
 * As funções que as composições usam (insumo mo-<função>), com o nome de tela, a profissão da rede de profissionais
 * (dados/profissoes.json) e o texto que a busca da rede recebe.
 */
export const FUNCOES = Object.freeze({
  pedreiro: Object.freeze({ nome: 'Pedreiro', plural: 'Pedreiros', profissao: 'pedreiro', busca: 'pedreiro' }),
  servente: Object.freeze({ nome: 'Servente', plural: 'Serventes', profissao: 'ajudante', busca: 'servente' }),
  // O ajudante do eletricista e do encanador (serviços avulsos)
  ajudante: Object.freeze({ nome: 'Ajudante', plural: 'Ajudantes', profissao: 'ajudante', busca: 'ajudante' }),
  carpinteiro: Object.freeze({ nome: 'Carpinteiro', plural: 'Carpinteiros', profissao: 'carpinteiro', busca: 'carpinteiro' }),
  armador: Object.freeze({ nome: 'Armador', plural: 'Armadores', profissao: 'armador', busca: 'armador' }),
  eletricista: Object.freeze({ nome: 'Eletricista', plural: 'Eletricistas', profissao: 'eletricista', busca: 'eletricista' }),
  encanador: Object.freeze({ nome: 'Encanador', plural: 'Encanadores', profissao: 'encanador', busca: 'encanador' }),
  azulejista: Object.freeze({ nome: 'Azulejista', plural: 'Azulejistas', profissao: 'azulejista', busca: 'azulejista' }),
  pintor: Object.freeze({ nome: 'Pintor', plural: 'Pintores', profissao: 'pintor', busca: 'pintor' }),
  instalador: Object.freeze({ nome: 'Instalador de forro, calha e esquadria', plural: 'Instaladores de forro, calha e esquadria', profissao: 'esquadrias', busca: 'esquadria' }),
  serralheiro: Object.freeze({ nome: 'Serralheiro', plural: 'Serralheiros', profissao: 'serralheiro', busca: 'serralheiro' }),
  vidraceiro: Object.freeze({ nome: 'Vidraceiro', plural: 'Vidraceiros', profissao: 'vidraceiro', busca: 'vidraceiro' }),
  cerqueiro: Object.freeze({ nome: 'Cerqueiro', plural: 'Cerqueiros', profissao: 'cerqueiro', busca: 'cerqueiro' }),
  jardineiro: Object.freeze({ nome: 'Jardineiro', plural: 'Jardineiros', profissao: 'jardineiro', busca: 'jardineiro' }),
});
const ORDEM_DAS_FUNCOES = Object.keys(FUNCOES);

/** As etapas da obra, em ordem: o serviço entra na primeira cuja `ate` é maior ou igual à fase dele. */
export const ETAPAS_DA_OBRA = Object.freeze([
  Object.freeze({ id: 'preparo', nome: 'Preparo do terreno', ate: 19 }),
  Object.freeze({ id: 'fundacao', nome: 'Fundação e base', ate: 29 }),
  Object.freeze({ id: 'paredes', nome: 'Paredes e estrutura', ate: 39 }),
  Object.freeze({ id: 'telhado', nome: 'Telhado e cobertura', ate: 49 }),
  Object.freeze({ id: 'instalacoes', nome: 'Canos e fios', ate: 59 }),
  Object.freeze({ id: 'reboco', nome: 'Reboco, contrapiso e impermeabilização', ate: 69 }),
  Object.freeze({ id: 'acabamento', nome: 'Revestimento, piso, portas e janelas', ate: 84 }),
  Object.freeze({ id: 'final', nome: 'Pintura, louças e arremates', ate: Infinity }),
]);

/** Nome de tela da função: "Pedreiro"; com n, "1 pedreiro", "2 pedreiros". Função de fora da lista aparece como veio. */
export function nomeDaFuncao(funcao, n) {
  const f = FUNCOES[funcao];
  const um = f ? f.nome : String(funcao || '');
  if (n === undefined) return um;
  const varios = f ? f.plural : um;
  return `${n} ${(n === 1 ? um : varios).toLocaleLowerCase('pt-BR')}`;
}

const ordemDaFuncao = (f) => {
  const i = ORDEM_DAS_FUNCOES.indexOf(f);
  return i < 0 ? ORDEM_DAS_FUNCOES.length : i;
};
const porOrdem = (a, b) => ordemDaFuncao(a) - ordemDaFuncao(b) || a.localeCompare(b);
const duasCasas = (n) => Math.round(n * 100) / 100;
const umaCasa = (n) => Math.round(n * 10) / 10;

/** A etapa da obra de uma fase (número de dados/composicoes.json). Sem fase, a última. */
export function etapaDaFase(fase) {
  const f = Number(fase);
  if (!Number.isFinite(f) || f <= 0) return ETAPAS_DA_OBRA[ETAPAS_DA_OBRA.length - 1];
  return ETAPAS_DA_OBRA.find((e) => f <= e.ate) || ETAPAS_DA_OBRA[ETAPAS_DA_OBRA.length - 1];
}

/**
 * @typedef {object} EtapaDeTrabalho
 * @property {string} id
 * @property {string} nome
 * @property {Array<{servico: string, nome: string, medida: number, unidade: string}>} servicos
 * @property {Record<string, number>} homemDia dias de serviço de cada função
 * @property {Record<string, number>} tipica pessoas de cada função na equipe típica dos serviços da etapa
 */

/**
 * @typedef {object} Trabalho
 * @property {EtapaDeTrabalho[]} etapas só as que têm serviço, na ordem da obra
 * @property {Record<string, number>} total dias de serviço de cada função, somados
 * @property {string[]} funcoes as funções que a obra usa, na ordem de FUNCOES
 * @property {string[]} semConta etapas da obra sem composição (ficam fora da conta)
 * @property {number} concluidas etapas já concluídas (fora da conta quando `restante`)
 */

/**
 * O trabalho da obra por etapa e por função, a partir das etapas gravadas (serviço e medida) e das composições.
 * Com `restante` (padrão), conta só o que falta: etapa concluída sai e a em andamento entra pelo que falta.
 * @param {Array<{servico?: string, nome?: string, medida?: number, unidade?: string, situacao?: string,
 *   percentual?: number, removido?: boolean}>} etapas
 * @param {{servicos: Record<string, object>}} composicoes
 * @param {{restante?: boolean}} [o]
 * @returns {Trabalho}
 */
export function trabalhoDaObra(etapas, composicoes, o = {}) {
  const restante = o.restante !== false;
  const servicos = (composicoes && composicoes.servicos) || {};
  const porEtapa = new Map();
  const semConta = new Set();
  let concluidas = 0;
  for (const etapa of etapas || []) {
    if (!etapa || etapa.removido === true) continue;
    const dados = typeof etapa.servico === 'string' && Object.hasOwn(servicos, etapa.servico) ? servicos[etapa.servico] : null;
    const medida = Number(etapa.medida);
    if (!dados || !(medida > 0)) {
      semConta.add(String(etapa.nome || etapa.servico || 'etapa sem nome'));
      continue;
    }
    let fator = 1;
    if (restante) {
      if (etapa.situacao === 'concluida') {
        concluidas += 1;
        continue;
      }
      const feito = Math.min(100, Math.max(0, Number(etapa.percentual) || 0));
      fator = 1 - feito / 100;
      if (fator <= 0) continue;
    }
    const daObra = etapaDaFase(dados.fase);
    if (!porEtapa.has(daObra.id)) porEtapa.set(daObra.id, { id: daObra.id, nome: daObra.nome, servicos: new Map(), homemDia: {}, tipica: {} });
    const alvo = porEtapa.get(daObra.id);
    const equipe = Array.isArray(dados.equipe) ? dados.equipe : [];
    for (const insumo of dados.insumos || []) {
      if (insumo.categoria !== 'mao-de-obra' || typeof insumo.codigo !== 'string' || !insumo.codigo.startsWith('mo-')) continue;
      const funcao = insumo.codigo.slice(3);
      const indice = Number(insumo.porUnidade);
      if (!(indice > 0)) continue;
      const dias = (insumo.fixo ? indice : indice * medida) * fator;
      alvo.homemDia[funcao] = (alvo.homemDia[funcao] || 0) + dias;
      const naEquipe = equipe.find((e) => e && e.funcao === funcao);
      const qtd = naEquipe && Number.isInteger(naEquipe.qtd) && naEquipe.qtd > 0 ? naEquipe.qtd : 1;
      alvo.tipica[funcao] = Math.max(alvo.tipica[funcao] || 0, qtd);
    }
    const ja = alvo.servicos.get(etapa.servico);
    if (ja) ja.medida += medida * fator;
    else alvo.servicos.set(etapa.servico, { servico: etapa.servico, nome: dados.nome, medida: medida * fator, unidade: dados.unidade });
  }
  const total = {};
  const lista = [];
  for (const modelo of ETAPAS_DA_OBRA) {
    const e = porEtapa.get(modelo.id);
    if (!e) continue;
    const homemDia = {};
    for (const f of Object.keys(e.homemDia).sort(porOrdem)) {
      const v = duasCasas(e.homemDia[f]);
      if (v <= 0) continue;
      homemDia[f] = v;
      total[f] = duasCasas((total[f] || 0) + v);
    }
    if (!Object.keys(homemDia).length) continue;
    lista.push({
      id: e.id,
      nome: e.nome,
      servicos: [...e.servicos.values()].map((s) => ({ ...s, medida: duasCasas(s.medida) })),
      homemDia,
      tipica: Object.fromEntries(Object.keys(homemDia).map((f) => [f, Math.min(e.tipica[f] || 1, pessoasUteis(homemDia[f]))])),
    });
  }
  return { etapas: lista, total, funcoes: Object.keys(total).sort(porOrdem), semConta: [...semConta], concluidas };
}

/** Quantas pessoas de uma função ainda adiantam numa etapa com estes dias de serviço. */
export function pessoasUteis(homemDia) {
  const dias = Number(homemDia) || 0;
  return Math.max(1, Math.min(LIMITE_DE_PESSOAS, Math.floor(dias / DIAS_MINIMOS_POR_PESSOA + 1e-9)));
}

/** Dias de trabalho de uma etapa com estas pessoas por função (todas com pelo menos 1). */
function diasDaEtapa(etapa, pessoas) {
  let maior = 0;
  for (const [f, hd] of Object.entries(etapa.homemDia)) maior = Math.max(maior, hd / Math.max(1, pessoas[f] || 0));
  return Math.max(1, Math.ceil(maior - 1e-6));
}

const inteiroEntre = (v, min, max) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
};

function diasUteisDe(o) {
  return inteiroEntre(o && o.diasUteisPorMes, 1, 31) ?? DIAS_UTEIS_POR_MES;
}

/**
 * Junta as etapas com dias e pessoas numa linha do tempo, o resumo por função e o cronograma por mês.
 * @returns {object}
 */
function montarResultado(trabalho, etapas, o, extra) {
  const diasUteisPorMes = diasUteisDe(o);
  let cursor = 0;
  const comDatas = etapas.map((e) => {
    const linha = { ...e, inicio: cursor, fim: cursor + e.dias };
    cursor += e.dias;
    return linha;
  });
  const totalDias = cursor;
  const quantosMeses = Math.max(1, Math.ceil(totalDias / diasUteisPorMes - 1e-9));
  const inicio = ehDia(o && o.inicio) ? mesDoDia(o.inicio) : null;
  const meses = [];
  for (let i = 0; i < quantosMeses; i += 1) {
    const de = i * diasUteisPorMes;
    const ate = de + diasUteisPorMes;
    const pessoas = {};
    const nomes = [];
    for (const e of comDatas) {
      if (e.fim <= de || e.inicio >= ate) continue;
      nomes.push(e.nome);
      for (const [f, n] of Object.entries(e.pessoas)) pessoas[f] = Math.max(pessoas[f] || 0, n);
    }
    meses.push({
      numero: i + 1,
      mes: inicio ? somarMeses(inicio, i) : null,
      etapas: nomes,
      pessoas: Object.fromEntries(Object.keys(pessoas).sort(porOrdem).map((f) => [f, pessoas[f]])),
      total: Object.values(pessoas).reduce((s, n) => s + n, 0),
    });
  }
  const funcoes = trabalho.funcoes.map((f) => {
    const onde = meses.filter((m) => m.pessoas[f]);
    const etapasDaFuncao = comDatas.filter((e) => e.pessoas[f]);
    return {
      funcao: f,
      nome: nomeDaFuncao(f),
      homemDia: trabalho.total[f],
      pico: Math.max(0, ...etapasDaFuncao.map((e) => e.pessoas[f])),
      entra: onde.length ? onde[0].numero : null,
      sai: onde.length ? onde[onde.length - 1].numero : null,
      diasNaObra: etapasDaFuncao.reduce((s, e) => s + e.dias, 0),
      presumida: Boolean(extra.presumidas && extra.presumidas.includes(f)),
    };
  });
  return {
    ok: true,
    diasUteisPorMes,
    totalDias,
    meses: umaCasa(totalDias / diasUteisPorMes),
    etapas: comDatas,
    funcoes,
    cronograma: meses,
    picoTotal: Math.max(0, ...meses.map((m) => m.total)),
    homemDia: duasCasas(Object.values(trabalho.total).reduce((s, n) => s + n, 0)),
    semConta: trabalho.semConta,
    ...extra,
  };
}

/** Lê a equipe que a pessoa informou: { função: número inteiro de 0 a LIMITE_DE_PESSOAS }. Valor ruim fica de fora. */
export function limparEquipe(equipe) {
  const limpa = {};
  for (const [f, v] of Object.entries(equipe || {})) {
    if (typeof f !== 'string' || !f) continue;
    const n = inteiroEntre(v, 0, LIMITE_DE_PESSOAS);
    if (n === null || v === '' || v === null || v === undefined) continue;
    limpa[f] = n;
  }
  return limpa;
}

/**
 * A equipe típica da obra: em cada função, o maior número de pessoas que a equipe típica de alguma etapa pede.
 * @param {Trabalho} trabalho
 * @returns {Record<string, number>}
 */
export function equipeTipica(trabalho) {
  const r = {};
  for (const e of trabalho.etapas) for (const [f, n] of Object.entries(e.tipica)) r[f] = Math.max(r[f] || 0, n);
  return Object.fromEntries(Object.keys(r).sort(porOrdem).map((f) => [f, r[f]]));
}

/**
 * Modo "tenho esta equipe, em quanto tempo termino". A função que a pessoa não disse usa a equipe típica da etapa
 * (marcada como `presumida`); a função que a obra pede e a pessoa disse 0 deixa a conta sem fim (`ok: false`, `faltam`).
 * Gente a mais do que adianta numa etapa não encurta a etapa (`sobram`).
 * @param {Trabalho} trabalho
 * @param {Record<string, number>} equipe pessoas de cada função
 * @param {{diasUteisPorMes?: number, inicio?: string}} [o]
 */
export function prazoComEquipe(trabalho, equipe, o = {}) {
  const informada = limparEquipe(equipe);
  const faltam = trabalho.funcoes.filter((f) => informada[f] === 0);
  const presumidas = trabalho.funcoes.filter((f) => informada[f] === undefined);
  if (!trabalho.etapas.length) return { ok: false, motivo: 'sem-trabalho', faltam: [], presumidas: [] };
  if (faltam.length) return { ok: false, motivo: 'falta-gente', faltam, presumidas };
  // gente que não adianta em etapa nenhuma (cada pessoa precisa de serviço para pelo menos alguns dias)
  const maisUteis = {};
  for (const e of trabalho.etapas) for (const f of Object.keys(e.homemDia)) maisUteis[f] = Math.max(maisUteis[f] || 0, pessoasUteis(e.homemDia[f]));
  const sobram = trabalho.funcoes.filter((f) => informada[f] > maisUteis[f]);
  const etapas = trabalho.etapas.map((e) => {
    const pessoas = {};
    for (const f of Object.keys(e.homemDia)) {
      const quer = informada[f] ?? e.tipica[f] ?? 1;
      pessoas[f] = Math.max(1, Math.min(quer, pessoasUteis(e.homemDia[f])));
    }
    return { id: e.id, nome: e.nome, servicos: e.servicos, homemDia: e.homemDia, pessoas, dias: diasDaEtapa(e, pessoas) };
  });
  return montarResultado(trabalho, etapas, o, { modo: 'prazo', equipe: informada, presumidas, faltam: [], sobram });
}

/** O prazo mais curto que a obra aceita (todas as funções com o máximo de gente que ainda adianta), em dias. */
export function prazoMinimo(trabalho) {
  return trabalho.etapas.reduce((s, e) => {
    const pessoas = Object.fromEntries(Object.keys(e.homemDia).map((f) => [f, pessoasUteis(e.homemDia[f])]));
    return s + diasDaEtapa(e, pessoas);
  }, 0);
}

/**
 * Modo "quero terminar em N meses, quanta gente preciso". O prazo é repartido entre as etapas na proporção da duração
 * de cada uma com a equipe típica; em cada etapa, cada função leva o menor número inteiro de pessoas que cabe no prazo
 * dela. Prazo curto demais: `ok: false`, `motivo: 'prazo-curto'` e `minimoMeses`, com a conta do prazo mais curto.
 * @param {Trabalho} trabalho
 * @param {number} meses
 * @param {{diasUteisPorMes?: number, inicio?: string}} [o]
 */
export function equipeParaPrazo(trabalho, meses, o = {}) {
  const diasUteisPorMes = diasUteisDe(o);
  if (!trabalho.etapas.length) return { ok: false, motivo: 'sem-trabalho' };
  const pedido = Number(meses);
  if (!(pedido > 0)) return { ok: false, motivo: 'sem-prazo' };
  const alvo = Math.max(1, Math.round(Math.min(pedido, LIMITE_DE_MESES) * diasUteisPorMes));
  const minimos = trabalho.etapas.map((e) => diasDaEtapa(e, Object.fromEntries(Object.keys(e.homemDia).map((f) => [f, pessoasUteis(e.homemDia[f])]))));
  const minimo = minimos.reduce((s, n) => s + n, 0);
  const minimoMeses = umaCasa(Math.ceil((minimo / diasUteisPorMes) * 10 - 1e-9) / 10);
  const cabe = alvo >= minimo;
  // a parte de cada etapa no prazo: pela duração com a equipe típica, nunca abaixo do mínimo dela
  const tipicas = trabalho.etapas.map((e) => Object.entries(e.homemDia).reduce((m, [f, hd]) => Math.max(m, hd / (e.tipica[f] || 1)), 0));
  const partes = trabalho.etapas.map((_, i) => minimos[i]);
  if (cabe) {
    let livres = trabalho.etapas.map((_, i) => i);
    let sobra = alvo;
    for (let volta = 0; volta < trabalho.etapas.length && livres.length; volta += 1) {
      const peso = livres.reduce((s, i) => s + tipicas[i], 0) || 1;
      const presas = livres.filter((i) => (sobra * tipicas[i]) / peso < minimos[i]);
      if (!presas.length) {
        for (const i of livres) partes[i] = (sobra * tipicas[i]) / peso;
        break;
      }
      for (const i of presas) {
        partes[i] = minimos[i];
        sobra -= minimos[i];
      }
      livres = livres.filter((i) => !presas.includes(i));
    }
  }
  const etapas = trabalho.etapas.map((e, i) => {
    const prazoDaEtapa = Math.max(1, partes[i]);
    const pessoas = {};
    for (const [f, hd] of Object.entries(e.homemDia)) {
      pessoas[f] = cabe ? Math.min(pessoasUteis(hd), Math.max(1, Math.ceil(hd / prazoDaEtapa - 1e-6))) : pessoasUteis(hd);
    }
    return { id: e.id, nome: e.nome, servicos: e.servicos, homemDia: e.homemDia, pessoas, dias: diasDaEtapa(e, pessoas) };
  });
  // o arredondamento para dia inteiro pode passar do prazo: mais uma pessoa na função que mais segura, até caber
  if (cabe) {
    let total = etapas.reduce((s, e) => s + e.dias, 0);
    for (let volta = 0; total > alvo && volta < 500; volta += 1) {
      let melhor = null;
      etapas.forEach((e, i) => {
        const [f, d] = Object.entries(e.homemDia)
          .map(([fn, hd]) => [fn, hd / e.pessoas[fn]])
          .sort((a, b) => b[1] - a[1])[0];
        if (e.pessoas[f] >= pessoasUteis(e.homemDia[f])) return;
        if (!melhor || d > melhor.d) melhor = { i, f, d };
      });
      if (!melhor) break;
      const e = etapas[melhor.i];
      e.pessoas = { ...e.pessoas, [melhor.f]: e.pessoas[melhor.f] + 1 };
      e.dias = diasDaEtapa(e, e.pessoas);
      total = etapas.reduce((s, x) => s + x.dias, 0);
    }
  }
  // o arredondamento para cima pode ter posto gente demais: tira uma pessoa onde isso custa menos dias, enquanto couber
  if (cabe) {
    const somaDias = () => etapas.reduce((s, x) => s + x.dias, 0);
    for (let volta = 0; volta < 500; volta += 1) {
      const total = somaDias();
      let melhor = null;
      etapas.forEach((e, i) => {
        for (const f of Object.keys(e.pessoas)) {
          if (e.pessoas[f] <= 1) continue;
          const menos = { ...e.pessoas, [f]: e.pessoas[f] - 1 };
          const dias = diasDaEtapa(e, menos);
          const custo = dias - e.dias;
          if (total + custo > alvo) continue;
          if (!melhor || custo < melhor.custo || (custo === melhor.custo && e.pessoas[f] > etapas[melhor.i].pessoas[melhor.f])) melhor = { i, f, custo, menos, dias };
        }
      });
      if (!melhor) break;
      etapas[melhor.i].pessoas = melhor.menos;
      etapas[melhor.i].dias = melhor.dias;
    }
  }
  const r = montarResultado(trabalho, etapas, o, { modo: 'equipe', mesesPedidos: umaCasa(pedido), minimoMeses });
  // prazo curto demais: a conta que volta é a do prazo mais curto, e os meses dela são o mínimo (arredondado para cima)
  if (!cabe || r.totalDias > alvo) return { ...r, ok: false, motivo: 'prazo-curto', meses: minimoMeses };
  return r;
}

// ───────────────────────── a equipe da folha ─────────────────────────

const PALAVRAS_DA_FUNCAO = Object.freeze([
  [/\b(pedreir[oa]s?|oficial|oficiais)\b/, 'pedreiro'],
  [/\b(serventes?|ajudantes?|auxiliar(es)? de obra|auxiliar(es)?|peo(es)?|peao|meio oficial)\b/, 'servente'],
  [/\b(carpinteir[oa]s?|carpintaria)\b/, 'carpinteiro'],
  [/\b(armador(es|a)?|ferreir[oa]s?|armacao)\b/, 'armador'],
  [/\b(eletricistas?)\b/, 'eletricista'],
  [/\b(encanador(es|a)?|bombeir[oa]s?( hidraulicos?)?|hidraulic[oa]s?)\b/, 'encanador'],
  [/\b(azulejistas?|assentador(es|a)?|ladrilheir[oa]s?|porcelanateir[oa]s?)\b/, 'azulejista'],
  [/\b(pintor(es|a)?)\b/, 'pintor'],
  [/\b(instalador(es|a)?|gesseir[oa]s?|forrador(es)?|calheir[oa]s?)\b/, 'instalador'],
  [/\b(serralheir[oa]s?|soldador(es)?|montador(es)?)\b/, 'serralheiro'],
  [/\b(vidraceir[oa]s?)\b/, 'vidraceiro'],
  [/\b(cerqueir[oa]s?)\b/, 'cerqueiro'],
  [/\b(jardineir[oa]s?|paisagistas?)\b/, 'jardineiro'],
]);

function semAcento(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** A função de uma pessoa da equipe pelo que está escrito em "Função" ("Pedreiro", "ajudante de obra"…), ou null. */
export function funcaoDoTexto(texto) {
  const t = semAcento(texto);
  if (!t.trim()) return null;
  for (const [regra, funcao] of PALAVRAS_DA_FUNCAO) if (regra.test(t)) return funcao;
  return null;
}

/**
 * Quantas pessoas de cada função a folha da obra tem e a diária média de cada função, quando a própria pessoa informou a
 * diária no combinado (forma "diaria"). Sem diária informada, a função não tem valor: o app não inventa.
 * @param {Array<{id: string, funcao?: string, removido?: boolean}>} pessoas quem está na obra
 * @param {Array<{pessoa: string, forma: string, valor: number, ativo?: boolean, removido?: boolean}>} [combinados]
 * @returns {{quantos: Record<string, number>, diarias: Record<string, number>, semFuncao: number}}
 */
export function equipeDaFolha(pessoas, combinados = []) {
  const quantos = {};
  const somas = {};
  let semFuncao = 0;
  for (const p of pessoas || []) {
    if (!p || p.removido === true) continue;
    const f = funcaoDoTexto(p.funcao);
    if (!f) {
      semFuncao += 1;
      continue;
    }
    quantos[f] = (quantos[f] || 0) + 1;
    const diaria = (combinados || []).find((c) => c && c.pessoa === p.id && c.forma === 'diaria' && c.ativo !== false && c.removido !== true && Number(c.valor) > 0);
    if (diaria) {
      somas[f] = somas[f] || { soma: 0, n: 0 };
      somas[f].soma += Number(diaria.valor);
      somas[f].n += 1;
    }
  }
  const diarias = Object.fromEntries(Object.entries(somas).map(([f, s]) => [f, Math.round(s.soma / s.n)]));
  return { quantos, diarias, semFuncao };
}

/**
 * Quanto a mão de obra custa pelas diárias da folha: dias de serviço × diária, só nas funções com diária informada.
 * @param {Array<{funcao: string, homemDia: number}>} funcoes
 * @param {Record<string, number>} diarias centavos por dia
 * @returns {{total: number, porFuncao: Array<{funcao: string, homemDia: number, diaria: number, valor: number}>, semDiaria: string[]}}
 */
export function custoPelasDiarias(funcoes, diarias) {
  const porFuncao = [];
  const semDiaria = [];
  for (const f of funcoes || []) {
    const diaria = Number(diarias && diarias[f.funcao]);
    if (!(diaria > 0)) {
      semDiaria.push(f.funcao);
      continue;
    }
    porFuncao.push({ funcao: f.funcao, homemDia: f.homemDia, diaria, valor: Math.round(f.homemDia * diaria) });
  }
  return { total: porFuncao.reduce((s, x) => s + x.valor, 0), porFuncao, semDiaria };
}

// ───────────────────────── a pergunta da barra ─────────────────────────

const NUMEROS_ESCRITOS = Object.freeze({
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, meio: 0.5,
});
const PALAVRA_DE_FUNCAO = '(pedreir[oa]s?|serventes?|ajudantes?|peoes|peao|carpinteir[oa]s?|armador(?:es)?|eletricistas?|encanador(?:es)?|'
  + 'bombeir[oa]s?|azulejistas?|assentador(?:es)?|pintor(?:es)?|instalador(?:es)?|gesseir[oa]s?|serralheir[oa]s?|vidraceir[oa]s?|cerqueir[oa]s?|jardineir[oa]s?)';
const NUMERO = '(\\d+(?:[.,]\\d+)?|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)';
const lerNumero = (t) => (Object.hasOwn(NUMEROS_ESCRITOS, t) ? NUMEROS_ESCRITOS[t] : Number(String(t).replace(',', '.')));

/**
 * A pergunta de equipe e prazo que a barra entende, ou null:
 * - "em quanto tempo termino com 2 pedreiros", "quanto tempo leva com 3 pedreiros e 2 serventes" →
 *   { modo: 'prazo', equipe: { pedreiro: 2 } };
 * - "quantos pedreiros preciso", "quanta gente preciso para terminar em 4 meses" →
 *   { modo: 'equipe', funcao: 'pedreiro' | null, meses: 4 | null }.
 * @param {string} texto
 */
export function perguntaDeEquipe(texto) {
  const t = semAcento(texto).replace(/[?!.;]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 300) return null;
  const pares = [...t.matchAll(new RegExp(`\\b${NUMERO} ${PALAVRA_DE_FUNCAO}\\b`, 'g'))];
  const equipe = {};
  for (const [, n, palavra] of pares) {
    const f = funcaoDoTexto(palavra);
    const q = lerNumero(n);
    if (f && Number.isFinite(q) && q >= 0) equipe[f] = (equipe[f] || 0) + Math.round(q);
  }
  const perguntaTempo = /\b(em quanto tempo|quanto tempo|quantos (dias|meses)|quando (eu )?(termino|terminamos|acabo|acaba|termina|fica pronta?)|que dia termin|prazo)\b/.test(t);
  if (perguntaTempo && Object.keys(equipe).length) return { modo: 'prazo', equipe };
  const quantos = new RegExp(`\\bquant[oa]s? (${PALAVRA_DE_FUNCAO.slice(1, -1)}|gente|pessoas?|funcionarios?|trabalhadores|profissionais|mao de obra|peoes)\\b`).exec(t);
  const precisa = /\b(precis\w*|preciso|vou precisar|necessari\w*|tenho que ter|devo ter|pede|leva)\b/.test(t);
  if (quantos && (precisa || /\bpara terminar\b|\bpra terminar\b/.test(t))) {
    const prazo = new RegExp(`\\b(?:em|para|pra|de) ${NUMERO} (mes|meses)\\b`).exec(t);
    const palavra = quantos[1];
    return { modo: 'equipe', funcao: funcaoDoTexto(palavra), meses: prazo ? lerNumero(prazo[1]) : null };
  }
  if (perguntaTempo && /\b(equipe|gente|pessoal|turma)\b/.test(t) && /\b(com|tenho)\b/.test(t)) return { modo: 'prazo', equipe };
  return null;
}
