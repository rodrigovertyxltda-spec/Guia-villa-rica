// Estrutura sugerida (pré-dimensionamento PARA ESTUDO) do 3D da obra (js/nucleo/obra-3d.js).
//
// Regra pura: sem tela, sem banco, sem relógio. Os números são os de estudo que se usa para conversar sobre a obra antes
// do projeto (a ordem de grandeza da peça), nunca o cálculo da obra: todo número que sai daqui vai para a tela junto de
// TEXTO_DO_ESTUDO ("Sugestão para estudo. Quem confirma é o engenheiro da obra.").
//
// Concreto (casa, sobrado): carga no pilar pela área de influência × uma carga típica por m² e por pavimento; sapata
// pela carga e por uma resistência de solo típica; pilar com o mínimo de 14 × 30 cm (cabe na parede de 15 cm) e maior
// quando a carga pede; viga com altura de vão/10 a vão/12; laje treliçada pela altura do vão.
//
// Metal (galpão, cobertura, mezanino): tesoura com altura de vão/8 a vão/10 (o desenho usa vão/10 no meio), terças a
// cada 1,2 a 1,8 m conforme a telha, e os perfis de uma tabela pequena de valores típicos pelo vão.
//
// PESO DO AÇO DO GALPÃO (decisão do dono, 13/12/2026): uma regra só, aqui (`acoDoGalpaoKgM2`, pelo vão e pela altura).
// O orçamento lê a mesma regra: o modelo dados/modelos/galpao.json chama `fatorDoAcoDoGalpao(larguraG, peDireito)` na
// medida da etapa "Estrutura metálica" (a função do estimador vem daqui), e a composição põe os 22 kg por m² dessa
// medida. O peso que a tela mostra é o do orçamento da obra; `numerosDoOrcamento` só soma o que o orçamento já tem.

/** O texto que vai junto de todo número de estrutura na tela. */
export const TEXTO_DO_ESTUDO = 'Sugestão para estudo. Quem confirma é o engenheiro da obra.';

/** Valores típicos de estudo (unidades no nome). */
export const VALORES_DE_ESTUDO = Object.freeze({
  cargaPorM2PorPavimentoKN: 10, // laje, paredes, piso e uso de uma casa, por m² de pavimento
  cargaDoTelhadoKN: 1.2, // telhado cerâmico com madeiramento, por m²
  cargaDaCoberturaMetalicaKN: 0.6, // telha metálica, terças, tesoura e o que se pendura, por m²
  cargaDoMezaninoKN: 6, // piso do mezanino com o uso de depósito leve, por m²
  soloKPa: 150, // solo comum, para o estudo da sapata
  acrescimoDaSapata: 1.05, // o peso da própria sapata
  pilarCm2PorKN: 1.2, // seção do pilar de concreto por kN de carga (concreto comum, com folga para o momento)
  sapataMinimaCm: 60,
  sapataAlturaMinimaCm: 30,
  pilarMinimo: Object.freeze({ b: 14, h: 30 }),
  vigaMinimaCm: 30,
  baldrameCm: 30,
});

const PILARES_DE_CONCRETO = Object.freeze([
  Object.freeze({ b: 14, h: 30 }), Object.freeze({ b: 14, h: 40 }), Object.freeze({ b: 19, h: 40 }),
  Object.freeze({ b: 20, h: 50 }), Object.freeze({ b: 25, h: 60 }),
]);

/** Tabela pequena de perfis típicos pelo vão do galpão (m). Valores de estudo. */
export const PERFIS_POR_VAO = Object.freeze([
  Object.freeze({ ate: 8, pilar: 'W 150 × 13', banzo: '2L 50 × 5', terca: 'Ue 100 × 50 × 17 × 2,0', pilarCm: Object.freeze({ b: 10, h: 15 }) }),
  Object.freeze({ ate: 12, pilar: 'W 200 × 19,3', banzo: '2L 63 × 6', terca: 'Ue 127 × 50 × 17 × 2,25', pilarCm: Object.freeze({ b: 10, h: 20 }) }),
  Object.freeze({ ate: 18, pilar: 'W 250 × 25,3', banzo: '2L 76 × 6', terca: 'Ue 150 × 60 × 20 × 2,65', pilarCm: Object.freeze({ b: 15, h: 25 }) }),
  Object.freeze({ ate: 25, pilar: 'W 310 × 32,7', banzo: '2L 89 × 8', terca: 'Ue 200 × 75 × 25 × 3,0', pilarCm: Object.freeze({ b: 17, h: 31 }) }),
  Object.freeze({ ate: Infinity, pilar: 'W 360 × 44', banzo: '2L 102 × 8', terca: 'Ue 200 × 75 × 25 × 3,0', pilarCm: Object.freeze({ b: 17, h: 36 }) }),
]);

/**
 * Aço da estrutura do galpão leve (pórtico ou tesoura, telha metálica), em kg por m² de área coberta, com a altura
 * livre de 5 m: [vão em m, kg/m²]. Entre dois pontos, a reta (sem degrau no preço); abaixo do primeiro, o primeiro;
 * acima do último, +1 kg/m² por metro de vão. Valores de estudo, arredondados de faixas usuais de consumo de aço em
 * galpões leves (docs/obra-3d.md); quem confirma é o engenheiro da obra. 10 m de vão dá os 22 kg/m² de antes.
 */
export const ACO_DO_GALPAO_POR_VAO = Object.freeze([
  Object.freeze([6, 18]), Object.freeze([10, 22]), Object.freeze([15, 25]), Object.freeze([20, 29]),
  Object.freeze([25, 33]), Object.freeze([30, 38]),
]);

/** A altura livre de referência da tabela (m) e o acréscimo por metro de altura (8% por metro, como antes). */
export const ALTURA_DE_REFERENCIA_DO_GALPAO = 5;
export const ACRESCIMO_POR_METRO_DE_ALTURA = 0.08;

/** Os kg de aço por m² da composição "Estrutura metálica" (dados/composicoes.json, o insumo aco-estrutura). */
export const ACO_DA_COMPOSICAO_KG_M2 = 22;

/**
 * kg de aço por m² de área coberta do galpão, pelo vão (largura livre, m) e pela altura livre (m).
 * @param {number} vao m
 * @param {number} [altura] m (padrão: 5)
 * @returns {number} kg/m² (duas casas)
 */
export function acoDoGalpaoKgM2(vao, altura = ALTURA_DE_REFERENCIA_DO_GALPAO) {
  const v = Math.max(0, numero(vao, 10));
  const t = ACO_DO_GALPAO_POR_VAO;
  let base;
  if (v <= t[0][0]) base = t[0][1];
  else if (v >= t[t.length - 1][0]) base = t[t.length - 1][1] + (v - t[t.length - 1][0]);
  else {
    const k = t.findIndex(([x]) => x >= v);
    const [x1, y1] = t[k - 1];
    const [x2, y2] = t[k];
    base = y1 + ((y2 - y1) * (v - x1)) / (x2 - x1);
  }
  const h = numero(altura, ALTURA_DE_REFERENCIA_DO_GALPAO);
  const fator = Math.max(0.8, 1 + ACRESCIMO_POR_METRO_DE_ALTURA * (h - ALTURA_DE_REFERENCIA_DO_GALPAO));
  return Math.round(base * fator * 100) / 100;
}

/** A mesma regra em "m² da composição" (o que a medida da etapa usa: kg/m² ÷ os 22 kg/m² da composição). */
export function fatorDoAcoDoGalpao(vao, altura) {
  return acoDoGalpaoKgM2(vao, altura) / ACO_DA_COMPOSICAO_KG_M2;
}

/** Distância entre terças pela telha (m), e a inclinação típica do telhado (fração: 0,1 = 10%). */
export const TELHAS = Object.freeze({
  ceramica: Object.freeze({ nome: 'telha cerâmica', terca: 1.2, inclinacao: 0.35, material: 'telha-ceramica' }),
  fibrocimento: Object.freeze({ nome: 'telha de fibrocimento', terca: 1.5, inclinacao: 0.15, material: 'telha-fibrocimento' }),
  metalica: Object.freeze({ nome: 'telha metálica', terca: 1.8, inclinacao: 0.1, material: 'telha-metalica' }),
  termica: Object.freeze({ nome: 'telha térmica', terca: 1.8, inclinacao: 0.1, material: 'telha-metalica' }),
  policarbonato: Object.freeze({ nome: 'policarbonato', terca: 1.2, inclinacao: 0.1, material: 'policarbonato' }),
});

function numero(v, padrao = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : padrao;
}

/** Arredonda para cima, de 5 em 5. */
function acima5(v) {
  return Math.ceil(Math.max(0, v) / 5) * 5;
}

// ───────────────────────── concreto ─────────────────────────

/**
 * Carga num pilar (kN): a área de influência × a carga por m² × os pavimentos, mais o telhado.
 * @param {number} areaDeInfluenciaM2
 * @param {number} pavimentos
 * @param {{telhado?: boolean}} [o]
 */
export function cargaNoPilar(areaDeInfluenciaM2, pavimentos = 1, o = {}) {
  const a = Math.max(0, numero(areaDeInfluenciaM2));
  const n = Math.max(1, Math.round(numero(pavimentos, 1)));
  const V = VALORES_DE_ESTUDO;
  return Math.round(a * (V.cargaPorM2PorPavimentoKN * n + (o.telhado === false ? 0 : V.cargaDoTelhadoKN)) * 10) / 10;
}

/**
 * Seção do pilar de concreto (cm) pela carga: a menor da lista que tem a área pedida (14 × 30 no mínimo).
 * @param {number} cargaKN
 * @returns {{b: number, h: number, areaCm2: number}}
 */
export function sugerirPilar(cargaKN) {
  const precisa = Math.max(0, numero(cargaKN)) * VALORES_DE_ESTUDO.pilarCm2PorKN;
  const p = PILARES_DE_CONCRETO.find((x) => x.b * x.h >= precisa) || PILARES_DE_CONCRETO[PILARES_DE_CONCRETO.length - 1];
  return { b: p.b, h: p.h, areaCm2: p.b * p.h };
}

/**
 * Sapata quadrada (cm) pela carga do pilar e por um solo comum.
 * @param {number} cargaKN
 * @param {{b: number, h: number}} [pilar]
 * @returns {{lado: number, altura: number, areaM2: number}}
 */
export function sugerirSapata(cargaKN, pilar = VALORES_DE_ESTUDO.pilarMinimo) {
  const V = VALORES_DE_ESTUDO;
  const areaM2 = (Math.max(0, numero(cargaKN)) * V.acrescimoDaSapata) / V.soloKPa;
  const lado = Math.max(V.sapataMinimaCm, acima5(Math.sqrt(areaM2) * 100));
  const maior = Math.max(numero(pilar && pilar.b, 14), numero(pilar && pilar.h, 30));
  const altura = Math.max(V.sapataAlturaMinimaCm, acima5((lado - maior) / 3));
  return { lado, altura, areaM2: Math.round((lado / 100) ** 2 * 100) / 100 };
}

/**
 * Altura da viga (cm) pelo vão: de vão/12 a vão/10; a sugerida é vão/11, de 5 em 5, com 30 cm no mínimo.
 * @param {number} vaoCm
 * @returns {{altura: number, minima: number, maxima: number}}
 */
export function sugerirViga(vaoCm) {
  const v = Math.max(0, numero(vaoCm));
  const M = VALORES_DE_ESTUDO.vigaMinimaCm;
  return { altura: Math.max(M, acima5(v / 11)), minima: Math.max(M, acima5(v / 12)), maxima: Math.max(M, acima5(v / 10)) };
}

/**
 * Laje treliçada pelo menor vão (cm): a altura da vigota e a capa, e a espessura total.
 * @param {number} vaoCm
 * @returns {{espessura: number, texto: string}}
 */
export function sugerirLaje(vaoCm) {
  const v = Math.max(0, numero(vaoCm));
  let h = 8;
  let capa = 4;
  if (v > 350) h = 12;
  if (v > 500) h = 16;
  if (v > 650) { h = 20; capa = 5; }
  return { espessura: h + capa, texto: `laje treliçada H${h} + ${capa} cm de capa` };
}

// ───────────────────────── metal ─────────────────────────

/**
 * Tesoura do galpão pelo vão (cm): altura no meio de vão/10 (a faixa vai de vão/10 a vão/8); na ponta, o que sobra
 * da inclinação do telhado (30 cm no mínimo).
 * @param {number} vaoCm
 * @param {number} inclinacao fração (0,1 = 10%)
 * @returns {{meio: number, ponta: number, minima: number, maxima: number}}
 */
export function sugerirTesoura(vaoCm, inclinacao = 0.1) {
  const v = Math.max(0, numero(vaoCm));
  const i = Math.max(0, numero(inclinacao, 0.1));
  const meio = Math.max(40, acima5(v / 10));
  const subida = (v / 2) * i;
  const ponta = Math.max(30, acima5(meio - subida));
  return { meio: Math.round(ponta + subida), ponta, minima: acima5(v / 10), maxima: acima5(v / 8) };
}

/**
 * Distância entre as terças (cm) pela telha, e quantas terças em cada água.
 * @param {string} telha id de TELHAS
 * @param {number} aguaCm o comprimento da água (do beiral à cumeeira, na horizontal)
 */
export function espacamentoDasTercas(telha, aguaCm) {
  const t = Object.hasOwn(TELHAS, telha) ? TELHAS[telha] : TELHAS.metalica;
  const maximo = t.terca * 100;
  const agua = Math.max(1, numero(aguaCm, 1));
  const vaos = Math.max(1, Math.ceil(agua / maximo - 1e-9));
  return { maximo, espacamento: Math.round(agua / vaos), porAgua: vaos + 1 };
}

/**
 * Os perfis típicos pelo vão (m), da tabela PERFIS_POR_VAO.
 * @param {number} vaoM
 */
export function perfilDoVao(vaoM) {
  const v = Math.max(0, numero(vaoM));
  return PERFIS_POR_VAO.find((p) => v <= p.ate);
}

// ───────────────────────── os números do orçamento ─────────────────────────

const ATIVO = (x) => x && typeof x === 'object' && x.ativo !== false && !x.removido;

/**
 * Os números que o 3D mostra e que vêm do orçamento da obra (os mesmos da planilha): o peso do aço da estrutura
 * metálica, o tubo de aço da cobertura, o aço das armaduras, a área de telha e de fechamento, pela soma dos itens e
 * das etapas ativos. Nada é calculado aqui: sem o item no orçamento, o número fica null.
 * @param {{itens?: object[], etapas?: object[]}} orcamento
 * @returns {{acoEstruturaKg: number|null, tuboDeAcoM: number|null, acoArmaduraKg: number|null, areaDeTelhaM2: number|null,
 *   fechamentoMetalicoM2: number|null, alvenariaDoFechamentoM2: number|null, areaDoTelhadoM2: number|null}}
 */
export function numerosDoOrcamento(orcamento) {
  const itens = Array.isArray(orcamento && orcamento.itens) ? orcamento.itens.filter(ATIVO) : [];
  const etapas = Array.isArray(orcamento && orcamento.etapas) ? orcamento.etapas.filter(ATIVO) : [];
  const somaItem = (codigo) => {
    const achados = itens.filter((i) => i.codigo === codigo && Number.isFinite(Number(i.quantidade)));
    return achados.length ? Math.round(achados.reduce((s, i) => s + Number(i.quantidade), 0) * 100) / 100 : null;
  };
  const somaEtapa = (servicos) => {
    const achadas = etapas.filter((e) => servicos.includes(e.servico) && Number.isFinite(Number(e.medida)));
    return achadas.length ? Math.round(achadas.reduce((s, e) => s + Number(e.medida), 0) * 100) / 100 : null;
  };
  return {
    acoEstruturaKg: somaItem('aco-estrutura'),
    tuboDeAcoM: somaItem('tubo-aco'),
    acoArmaduraKg: somaItem('aco'),
    areaDeTelhaM2: somaEtapa(['telha-metalica', 'serralheria-policarbonato']),
    areaDoTelhadoM2: somaEtapa(['telhamento']),
    fechamentoMetalicoM2: somaEtapa(['fechamento-metalico']),
    alvenariaDoFechamentoM2: (() => {
      const e = etapas.filter((x) => x.servico === 'alvenaria-bloco' && Number.isFinite(Number(x.medida)));
      return e.length ? Math.round(e.reduce((s, x) => s + Number(x.medida), 0) * 100) / 100 : null;
    })(),
  };
}
