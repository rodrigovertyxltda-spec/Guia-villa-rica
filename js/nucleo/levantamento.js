// Levantamento pela planta (pedido do dono, 12/12/2026: "fazer um levantamento anexando as plantas"): a pessoa anexa a
// planta (DXF, foto ou PDF), o app lê os cômodos (ou a pessoa escreve), ela confere numa tabela e o app tira as
// quantidades: parede, alvenaria, reboco de dentro e de fora, contrapiso e piso, azulejo, pintura, portas e janelas.
// A lista de material sai das composições do app (dados/composicoes.json) pela mesma montagem do modo livre
// (estimador.montarLivre): nenhum coeficiente novo aqui. Alturas de azulejo, tamanhos de porta e janela, espessura e a
// proporção da casa vêm das referências da planta (dados/plantas.json, planta.REFERENCIAS).
// Regra pura: sem tela, sem banco, sem relógio. O que a leitura (DXF ou IA) devolve é só uma proposta: a tela sempre
// mostra a tabela para conferir antes de usar.

import { REFERENCIAS } from './planta.js';

export const LIMITES = Object.freeze({
  comodos: 60,
  lado: { minimo: 0.5, maximo: 60 }, // metros
  area: { minimo: 0.5, maximo: 500 }, // m², quando a planta só traz a área
  peDireito: { minimo: 2.2, maximo: 6, padrao: 2.8 },
  aberturas: { maximo: 200 },
  porta: { largura: { minimo: 0.5, maximo: 5 }, altura: { minimo: 1.8, maximo: 5 } },
  janela: { largura: { minimo: 0.3, maximo: 6 }, altura: { minimo: 0.3, maximo: 3 } },
  paredes: { maximo: 2000 }, // metros
  nome: 40,
});

export const TEXTO_CONFIRA = 'Confira as medidas antes de usar: a leitura da planta é uma estimativa.';

/** De onde veio a leitura. */
export const ORIGENS = Object.freeze(['dxf', 'pdf', 'ia', 'manual']);

const PORTA_PADRAO = Object.freeze({ largura: REFERENCIAS.portas.quarto.largura / 100, altura: REFERENCIAS.portas.quarto.altura / 100 });
const JANELA_PADRAO = Object.freeze({ largura: REFERENCIAS.tipos.quarto.janela.largura / 100, altura: REFERENCIAS.tipos.quarto.janela.altura / 100 });

const r2 = (n) => Math.round(n * 100) / 100;

function sem(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** O tipo do cômodo (as chaves da planta e dos modelos) pelo nome escrito: "Banho social" → banheiro. */
export function tipoPeloNome(nome) {
  const t = sem(nome);
  if (/suite/.test(t) && /(banh|wc|bwc)/.test(t)) return 'banheiro-suite';
  if (/(lavabo)/.test(t)) return 'lavabo';
  if (/(banh|wc\b|bwc|sanitario)/.test(t)) return 'banheiro';
  if (/suite/.test(t)) return 'suite';
  if (/(quarto|dormit|dorm\b|qto)/.test(t)) return 'quarto';
  if (/(cozinha|copa)/.test(t)) return 'cozinha';
  if (/(servico|lavanderia|a\.\s*s\.|\bas\b)/.test(t)) return 'servico';
  if (/(gourmet|churrasq)/.test(t)) return 'gourmet';
  if (/(sala|estar|jantar|living)/.test(t)) return 'sala';
  if (/(garagem|abrigo)/.test(t)) return 'garagem';
  if (/(varanda|sacada|alpendre|terraco)/.test(t)) return 'varanda';
  if (/(corredor|circula|hall)/.test(t)) return 'circulacao';
  if (/(closet)/.test(t)) return 'closet';
  if (/(escritorio|home office)/.test(t)) return 'escritorio';
  if (/(despensa|deposito)/.test(t)) return 'despensa';
  return 'ambiente';
}

/** Lê um número da pessoa ou da leitura ("3,45", 3.45); null quando não é número. */
export function lerNumero(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const limpo = String(v ?? '').trim().replace(/\s/g, '').replace(/m$/i, '').replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,3})?$/.test(limpo)) return null;
  return Number(limpo);
}

const dentroDe = (n, f) => typeof n === 'number' && n >= f.minimo && n <= f.maximo;

function nomeLimpo(nome, i) {
  const t = String(nome ?? '').replace(/[<>{}\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, LIMITES.nome);
  return t || `Cômodo ${i + 1}`;
}

function abertura(bruto, faixa, padrao) {
  const quantidade = Math.round(lerNumero(bruto?.quantidade) ?? 0);
  const largura = lerNumero(bruto?.largura);
  const altura = lerNumero(bruto?.altura);
  return {
    quantidade: quantidade >= 0 && quantidade <= LIMITES.aberturas.maximo ? quantidade : 0,
    largura: dentroDe(largura, faixa.largura) ? r2(largura) : padrao.largura,
    altura: dentroDe(altura, faixa.altura) ? r2(altura) : padrao.altura,
  };
}

/**
 * O levantamento conferido: só os cômodos com as duas medidas na faixa (os outros voltam em `recusados`), o pé-direito
 * (2,80 m de começo), as portas e as janelas (quantidade e o tamanho mais comum).
 * @param {object} bruto o que a tela juntou ou a leitura devolveu
 * @returns {{levantamento: object, recusados: number[]}} recusados: as posições dos cômodos com medida fora da faixa
 */
export function limparLevantamento(bruto) {
  const b = bruto && typeof bruto === 'object' ? bruto : {};
  const recusados = [];
  const comodos = [];
  (Array.isArray(b.comodos) ? b.comodos : []).slice(0, LIMITES.comodos).forEach((c, i) => {
    let largura = lerNumero(c?.largura);
    let comprimento = lerNumero(c?.comprimento);
    let estimado = c?.estimado === true;
    const area = lerNumero(c?.area);
    // Só a área (a planta em PDF traz "A=23,50m²"): os lados saem da área na proporção de referência da casa (1 : 1,3),
    // marcados como estimados na tabela.
    if ((largura === null || comprimento === null) && dentroDe(area, LIMITES.area)) {
      largura = Math.sqrt(area / REFERENCIAS.proporcaoDaConstrucao.padrao);
      comprimento = area / largura;
      estimado = true;
    }
    if (!dentroDe(largura, LIMITES.lado) || !dentroDe(comprimento, LIMITES.lado)) {
      recusados.push(i);
      return;
    }
    const nome = nomeLimpo(c.nome, i);
    comodos.push({ nome, tipo: tipoPeloNome(nome), largura: r2(largura), comprimento: r2(comprimento), ...(estimado ? { estimado: true } : {}) });
  });
  const pe = lerNumero(b.peDireito);
  const paredes = lerNumero(b.paredesMetros);
  const linhas = lerNumero(b.paredesLinhasMetros);
  const contorno = lerNumero(b.contornoMetros);
  return {
    levantamento: {
      origem: ORIGENS.includes(b.origem) ? b.origem : 'manual',
      comodos,
      peDireito: dentroDe(pe, LIMITES.peDireito) ? r2(pe) : LIMITES.peDireito.padrao,
      portas: abertura(b.portas, LIMITES.porta, PORTA_PADRAO),
      janelas: abertura(b.janelas, LIMITES.janela, JANELA_PADRAO),
      paredesMetros: paredes && paredes > 0 && paredes <= LIMITES.paredes.maximo ? r2(paredes) : null,
      paredesLinhasMetros: linhas && linhas > 0 && linhas <= 2 * LIMITES.paredes.maximo ? r2(linhas) : null,
      contornoMetros: contorno && contorno > 0 && contorno <= LIMITES.paredes.maximo ? r2(contorno) : null,
    },
    recusados,
  };
}

/** Um levantamento vazio para a tela (escrever à mão). */
export function levantamentoVazio() {
  return {
    origem: 'manual',
    comodos: [],
    peDireito: LIMITES.peDireito.padrao,
    portas: { quantidade: 0, ...PORTA_PADRAO },
    janelas: { quantidade: 0, ...JANELA_PADRAO },
    paredesMetros: null,
    paredesLinhasMetros: null,
    contornoMetros: null,
  };
}

/**
 * Portas ou janelas de vários tamanhos numa linha só da tabela: a quantidade total, a altura que mais aparece e a
 * largura que dá a mesma área de vão no total (o tamanho sem medida entra com o padrão).
 */
function aberturaDaLista(lista, padrao) {
  const itens = (lista || []).filter((x) => x && x.quantidade > 0);
  const quantidade = itens.reduce((s, x) => s + x.quantidade, 0);
  if (!quantidade) return { quantidade: 0 };
  const alturas = new Map();
  for (const x of itens) if (x.altura) alturas.set(x.altura, (alturas.get(x.altura) || 0) + x.quantidade);
  const altura = [...alturas].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] || padrao.altura;
  const area = itens.reduce((s, x) => s + x.quantidade * (x.largura || padrao.largura) * (x.altura || padrao.altura), 0);
  return { quantidade, largura: area / quantidade / altura, altura };
}

const tamanhosLidos = (lista) => (lista || []).slice(0, 12).map((x) => ({ largura: x.largura, altura: x.altura, quantidade: x.quantidade }));

/**
 * Do que o DXF leu (js/nucleo/dxf-ler.js) para o levantamento que a tela mostra. Com o contorno achado, o
 * comprimento das paredes vem medido (paredesMetros). `tamanhos` guarda as portas e janelas lidas, só para a tela.
 */
export function levantamentoDoDxf(lido) {
  const { levantamento } = limparLevantamento({
    origem: 'dxf',
    comodos: (lido?.comodos || []).map((c) => ({ nome: c.nome, largura: c.largura, comprimento: c.comprimento })),
    portas: lido?.portasPorTamanho?.length ? aberturaDaLista(lido.portasPorTamanho, PORTA_PADRAO) : { quantidade: lido?.portas || 0 },
    janelas: lido?.janelasPorTamanho?.length ? aberturaDaLista(lido.janelasPorTamanho, JANELA_PADRAO) : { quantidade: lido?.janelas || 0 },
    paredesMetros: lido?.paredesMetros ?? null,
    paredesLinhasMetros: lido?.paredesLinhasMetros ?? null,
    contornoMetros: lido?.contornoMetros ?? null,
  });
  return { ...levantamento, tamanhos: { portas: tamanhosLidos(lido?.portasPorTamanho), janelas: tamanhosLidos(lido?.janelasPorTamanho) } };
}

/**
 * Do que o PDF vetorial leu (js/nucleo/pdf-ler.js, levantamentoDoTextoDoPdf) para o levantamento: cômodos com a área
 * (lados estimados), portas e janelas numa linha cada (aberturaDaLista). `tamanhos` guarda a lista lida, só para a
 * tela mostrar.
 */
export function levantamentoDoPdf(lido) {
  const { levantamento } = limparLevantamento({
    origem: 'pdf',
    comodos: (lido?.comodos || []).map((c) => ({ nome: c.nome, area: c.area })),
    portas: aberturaDaLista(lido?.portas, PORTA_PADRAO),
    janelas: aberturaDaLista(lido?.janelas, JANELA_PADRAO),
  });
  return { ...levantamento, tamanhos: { portas: tamanhosLidos(lido?.portas), janelas: tamanhosLidos(lido?.janelas) } };
}

/**
 * Confere a resposta da IA (a foto da planta), campo por campo. Nada de texto livre passa: só os campos abaixo, com
 * número na faixa; cômodo com medida fora da faixa cai; mais de 60 cômodos, ou nenhum cômodo, recusa.
 * Formato esperado: {"comodos":[{"nome":"Sala","largura":3.5,"comprimento":4.2}], "peDireito":2.8|null,
 *   "portas":{"quantidade":5,"largura":0.8,"altura":2.1}|null, "janelas":{"quantidade":4,"largura":1.2,"altura":1.0}|null,
 *   "espessuraDaParede":0.15|null}
 * @returns {{ok: true, levantamento: object, descartados: number, aviso: string} | {ok: false, aviso: string}}
 */
export function validarLeituraDaPlanta(valor) {
  const recusa = { ok: false, aviso: 'A leitura da planta não veio num formato que o app entenda. Escreva as medidas à mão.' };
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) return recusa;
  if (!Array.isArray(valor.comodos) || !valor.comodos.length) return { ok: false, aviso: 'A IA não achou cômodos com medida nesta imagem. Escreva as medidas à mão.' };
  if (valor.comodos.length > LIMITES.comodos) return recusa;
  const numeroOuNada = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const comodos = valor.comodos.map((c) => (c && typeof c === 'object' && !Array.isArray(c)
    ? { nome: typeof c.nome === 'string' ? c.nome : '', largura: numeroOuNada(c.largura), comprimento: numeroOuNada(c.comprimento) }
    : { nome: '', largura: null, comprimento: null }));
  const abert = (a) => (a && typeof a === 'object' && !Array.isArray(a)
    ? { quantidade: Number.isInteger(a.quantidade) ? a.quantidade : 0, largura: numeroOuNada(a.largura), altura: numeroOuNada(a.altura) }
    : { quantidade: 0 });
  const { levantamento, recusados } = limparLevantamento({
    origem: 'ia',
    comodos,
    peDireito: numeroOuNada(valor.peDireito),
    portas: abert(valor.portas),
    janelas: abert(valor.janelas),
  });
  if (!levantamento.comodos.length) return { ok: false, aviso: 'As medidas lidas ficaram fora do normal. Escreva as medidas à mão.' };
  const aviso = recusados.length ? `${recusados.length} ${recusados.length === 1 ? 'cômodo ficou' : 'cômodos ficaram'} de fora (medida fora do normal).` : '';
  return { ok: true, levantamento, descartados: recusados.length, aviso };
}

/**
 * As quantidades do levantamento (m² com 2 casas):
 * - piso: largura × comprimento de cada cômodo;
 * - perímetro de fora: o contorno medido no DXF ou, sem ele, o de um retângulo com a área dos cômodos na proporção de
 *   referência da casa (1 : 1,3);
 * - paredes (eixo): as linhas da camada de parede do DXF (a soma ou a metade, se desenhadas com as duas faces: a que
 *   chega mais perto da conta pelos cômodos) ou, sem elas, (soma dos perímetros dos cômodos + perímetro de fora) ÷ 2
 *   (cada parede de dentro é lado de dois cômodos);
 * - alvenaria: paredes × pé-direito − portas − janelas;
 * - parede de dentro (reboco interno): perímetros × pé-direito − portas (as duas faces) − janelas;
 * - parede de fora (reboco e pintura externos): perímetro de fora × pé-direito − janelas − uma porta de entrada;
 * - azulejo: cozinha, banheiros, lavabo e área de serviço, até a altura de referência;
 * - pintura interna: parede de dentro − azulejo.
 */
export function contasDoLevantamento(lev) {
  const pe = lev.peDireito;
  const portaArea = lev.portas.quantidade * lev.portas.largura * lev.portas.altura;
  const janelaArea = lev.janelas.quantidade * lev.janelas.largura * lev.janelas.altura;
  const comodos = lev.comodos.map((c) => ({ ...c, piso: c.largura * c.comprimento, perimetro: 2 * (c.largura + c.comprimento) }));
  const piso = comodos.reduce((s, c) => s + c.piso, 0);
  const somaDosPerimetros = comodos.reduce((s, c) => s + c.perimetro, 0);
  const proporcao = REFERENCIAS.proporcaoDaConstrucao.padrao;
  const contornoEstimado = piso > 0 ? 2 * (1 + proporcao) * Math.sqrt(piso / proporcao) : 0;
  const contorno = lev.contornoMetros || contornoEstimado;
  const pelosComodos = (somaDosPerimetros + contorno) / 2;
  // As linhas da camada de parede do DXF: com as duas faces desenhadas, a parede é a metade da soma; com uma linha só,
  // a soma. Fica a que chega mais perto da conta pelos cômodos.
  const linhas = lev.paredesLinhasMetros;
  const pelasLinhas = linhas ? (Math.abs(linhas / 2 - pelosComodos) <= Math.abs(linhas - pelosComodos) ? linhas / 2 : linhas) : null;
  const paredes = lev.paredesMetros || pelasLinhas || pelosComodos;
  const dentroBruto = somaDosPerimetros * pe;
  const dentroLiquido = Math.max(0, dentroBruto - 2 * portaArea - janelaArea);
  const fator = dentroBruto > 0 ? dentroLiquido / dentroBruto : 0;
  const umaPorta = lev.portas.quantidade > 0 ? lev.portas.largura * lev.portas.altura : 0;
  const porComodo = comodos.map((c) => {
    const parede = c.perimetro * pe * fator;
    const altura = REFERENCIAS.tipos[c.tipo]?.revestimento;
    const revestimento = altura ? c.perimetro * Math.min(altura / 100, pe) * fator : 0;
    return {
      nome: c.nome,
      tipo: c.tipo,
      largura: c.largura,
      comprimento: c.comprimento,
      pisoM2: r2(c.piso),
      perimetro: r2(c.perimetro),
      paredeM2: r2(parede),
      revestimentoM2: r2(revestimento),
      pinturaM2: r2(Math.max(0, parede - revestimento)),
    };
  });
  const soma = (campo) => r2(porComodo.reduce((s, c) => s + c[campo], 0));
  return {
    peDireito: pe,
    comodos: porComodo,
    pisoM2: r2(piso),
    contornoMetros: r2(contorno),
    contornoMedido: Boolean(lev.contornoMetros),
    paredesMetros: r2(paredes),
    paredesMedidas: Boolean(lev.paredesMetros || pelasLinhas),
    alvenariaM2: r2(Math.max(0, paredes * pe - portaArea - janelaArea)),
    paredeDentroM2: soma('paredeM2'),
    foraM2: r2(Math.max(0, contorno * pe - janelaArea - umaPorta)),
    revestimentoM2: soma('revestimentoM2'),
    pinturaM2: soma('pinturaM2'),
    portas: lev.portas.quantidade,
    janelas: lev.janelas.quantidade,
    portaTamanho: { largura: lev.portas.largura, altura: lev.portas.altura },
    janelaTamanho: { largura: lev.janelas.largura, altura: lev.janelas.altura },
  };
}

/**
 * Os serviços do levantamento para a montagem do modo livre (estimador.montarLivre) e para obras.criarObraLivre:
 * um serviço por linha, a medida da obra toda (até 10 linhas, dentro do limite do modo livre).
 * @returns {Array<{servico: string, medida: number, local: string}>}
 */
export function servicosDoLevantamento(q) {
  const linhas = [
    ['alvenaria', q.alvenariaM2],
    ['reboco-interno', q.paredeDentroM2],
    ['reboco-externo', q.foraM2],
    ['contrapiso', q.pisoM2],
    ['piso-ceramico', q.pisoM2],
    ['revestimento-parede', q.revestimentoM2],
    ['pintura-interna', q.pinturaM2],
    ['pintura-externa', q.foraM2],
    ['portas', q.portas],
    ['janelas', q.janelas],
  ];
  return linhas.filter(([, m]) => m > 0).map(([servico, medida]) => ({ servico, medida, local: '' }));
}

/**
 * As medidas no formato de planta-quantidades.medidasDaPlanta, para "Atualizar a obra" pelo mesmo caminho do
 * "Atualizar quantidades pela planta". Cada cômodo vira um retângulo ligado aos locais da obra pelo tipo (quarto,
 * banheiro...), na ordem; `totais` serve à obra montada por serviços (um local só).
 */
export function medidasDoLevantamento(q) {
  const porTamanho = (n, t, tipo) => (n > 0 ? [{ ...(tipo ? { tipo } : {}), largura: Math.round(t.largura * 100), altura: Math.round(t.altura * 100), quantidade: n }] : []);
  return {
    peDireito: Math.round(q.peDireito * 100),
    alvenariaM2: q.alvenariaM2,
    paredeDentroM2: q.paredeDentroM2,
    foraM2: q.foraM2,
    paredesExternasMetros: q.contornoMetros,
    paredesInternasMetros: r2(Math.max(0, q.paredesMetros - q.contornoMetros)),
    // Sem porta ou sem janela na planta (o PDF sem os códigos): a planta não mediu; o item fica como está.
    portas: q.portas > 0 ? q.portas : null,
    janelas: q.janelas > 0 ? q.janelas : null,
    portasPorTamanho: porTamanho(q.portas, q.portaTamanho, 'porta'),
    janelasPorTamanho: porTamanho(q.janelas, q.janelaTamanho),
    retangulos: q.comodos.map((c, i) => ({
      comodo: `levantamento-${i + 1}`,
      nome: c.nome,
      tipo: c.tipo,
      pavimento: '',
      parte: c.tipo,
      criado: false,
      pisoM2: c.pisoM2,
      paredeM2: c.paredeM2,
      revestimentoM2: c.revestimentoM2,
    })),
    totais: { piso: q.pisoM2, parede: q.paredeDentroM2, revestimento: q.revestimentoM2, pintura: q.pinturaM2 },
  };
}

/**
 * A lista de material (só material, sem mão de obra) da estimativa montada, somada por código e unidade, na ordem
 * da primeira vez que aparece.
 * @param {object[]} itens os itens de montarLivre
 * @returns {Array<{codigo: string, descricao: string, unidade: string, quantidade: number}>}
 */
export function materiaisDosItens(itens) {
  const mapa = new Map();
  for (const i of itens || []) {
    if (!i || i.categoria !== 'material') continue;
    const chave = `${i.codigo}|${i.unidade}`;
    const atual = mapa.get(chave) || { codigo: i.codigo, descricao: i.descricao || i.codigo, unidade: i.unidade, quantidade: 0 };
    atual.quantidade = Math.round((atual.quantidade + (Number(i.quantidade) || 0)) * 100) / 100;
    mapa.set(chave, atual);
  }
  return [...mapa.values()];
}

// ───────────────────────── a casa inteira: a mesma conta da calculadora ─────────────────────────
// Pedido do dono (12/12/2026): "com a planta, use só as medidas e faça o preço estimado; digitando na calculadora sai
// certo, com a planta saiu errado". O preço da planta é o da calculadora (calcularFaixa, a casa inteira pelo modelo
// casa-terrea ou sobrado): daqui sai só a entrada da calculadora. As medidas da planta (piso, parede, azulejo...)
// refinam depois os itens da obra criada, item por item (planta-quantidades.js), nunca um segundo preço.

/** Os campos da casa que a tela pede (o mesmo nome e a mesma faixa dos modelos casa-terrea e sobrado). */
export const LIMITES_DA_CASA = Object.freeze({
  area: { minimo: 15, maximo: 1500 },
  andares: { minimo: 1, maximo: 3 },
  quartos: { minimo: 1, maximo: 8 },
  banheiros: { minimo: 1, maximo: 6 },
});

/** Os padrões da calculadora (js/nucleo/calculadora.js, PADROES_DA_CALCULADORA). */
const PADROES = Object.freeze(['economico', 'medio', 'alto']);

/** De onde veio a área construída (a linha curta embaixo do campo). */
export const ORIGENS_DA_AREA = Object.freeze({
  planta: 'Escrita na planta.',
  desenho: 'Medida no desenho, pela face de fora das paredes.',
  comodos: 'Soma dos cômodos mais as paredes (15 cm por fora, 10 cm por dentro).',
  pessoa: 'Escrita por você.',
});

/**
 * Quantos de cada coisa a planta tem, pelo tipo de cada cômodo (tipoPeloNome): quartos (suítes contam como
 * quartos), banheiros (o da suíte também), suítes, lavabos e o que o modelo da casa tem como "sim/não" (varanda,
 * área gourmet, escritório, closet, despensa, corredor) e as vagas de garagem (pela área: 2,70 × 5,00 m por vaga).
 * @param {Array<{nome?: string, tipo?: string, largura?: number, comprimento?: number, area?: number}>} comodos
 */
export function contagemDosComodos(comodos) {
  const c = { quartos: 0, banheiros: 0, suites: 0, lavabos: 0, vagas: 0, varanda: false, gourmet: false, escritorio: false, closet: false, despensa: false, circulacao: false };
  const vaga = (REFERENCIAS.garagem.larguraPorVaga * REFERENCIAS.garagem.comprimento) / 10000;
  for (const x of Array.isArray(comodos) ? comodos : []) {
    if (!x) continue;
    const tipo = x.tipo || tipoPeloNome(x.nome);
    const area = Number(x.area) > 0 ? Number(x.area) : (Number(x.largura) || 0) * (Number(x.comprimento) || 0);
    if (tipo === 'quarto') c.quartos += 1;
    else if (tipo === 'suite') { c.quartos += 1; c.suites += 1; }
    else if (tipo === 'banheiro' || tipo === 'banheiro-suite') c.banheiros += 1;
    else if (tipo === 'lavabo') c.lavabos += 1;
    else if (tipo === 'garagem') c.vagas += Math.max(1, Math.round(area / vaga));
    else if (Object.hasOwn(c, tipo) && typeof c[tipo] === 'boolean') c[tipo] = true;
  }
  return c;
}

/**
 * A área construída pelos cômodos: a soma dos pisos mais as paredes (o comprimento das paredes do levantamento vezes
 * a espessura de referência da planta: 15 cm as de fora, pelo contorno, e 10 cm as de dentro). m², duas casas.
 * @param {object} contas contasDoLevantamento
 */
export function areaPelosComodos(contas) {
  if (!contas || !(contas.pisoM2 > 0)) return null;
  const fora = Math.max(0, Number(contas.contornoMetros) || 0);
  const dentro = Math.max(0, (Number(contas.paredesMetros) || 0) - fora);
  return r2(contas.pisoM2 + fora * (REFERENCIAS.paredes.externa / 100) + dentro * (REFERENCIAS.paredes.interna / 100));
}

const inteiroNaFaixa = (v, f, padrao) => {
  const n = lerNumero(v);
  if (n === null || !Number.isFinite(n)) return padrao;
  return Math.min(f.maximo, Math.max(f.minimo, Math.round(n)));
};

/**
 * A casa que a tela mostra para conferir, pelo que foi lido: a área escrita na planta (DXF ou PDF) vence; sem ela, a
 * soma dos cômodos e das paredes. Quartos e banheiros pelos cômodos (pelo menos 1 de cada, como os modelos).
 * @param {{levantamento?: object|null, areaEscrita?: number|null, areaDoDesenho?: number|null, andares?: number|null, padrao?: string}} o
 * @returns {{area: number|null, areaOrigem: string, andares: number, quartos: number, banheiros: number, padrao: string, contagem: object}}
 */
export function casaDoLevantamento(o = {}) {
  const lev = o.levantamento && Array.isArray(o.levantamento.comodos) ? o.levantamento : null;
  const contagem = contagemDosComodos(lev ? lev.comodos : []);
  let area = null;
  let areaOrigem = 'pessoa';
  const naFaixa = (a) => typeof a === 'number' && a >= LIMITES_DA_CASA.area.minimo && a <= LIMITES_DA_CASA.area.maximo;
  if (naFaixa(o.areaEscrita)) { area = r2(o.areaEscrita); areaOrigem = 'planta'; }
  else if (naFaixa(o.areaDoDesenho)) { area = r2(o.areaDoDesenho); areaOrigem = 'desenho'; }
  else if (lev && lev.comodos.length) {
    const pelos = areaPelosComodos(contasDoLevantamento(lev));
    if (pelos) { area = pelos; areaOrigem = 'comodos'; }
  }
  return {
    area,
    areaOrigem,
    andares: inteiroNaFaixa(o.andares, LIMITES_DA_CASA.andares, 1),
    // Sem cômodos lidos: 2 quartos e 1 banheiro (o começo da calculadora, o padrão do modelo da casa térrea).
    quartos: inteiroNaFaixa(contagem.quartos || null, LIMITES_DA_CASA.quartos, lev && lev.comodos.length ? LIMITES_DA_CASA.quartos.minimo : 2),
    banheiros: inteiroNaFaixa(contagem.banheiros || null, LIMITES_DA_CASA.banheiros, LIMITES_DA_CASA.banheiros.minimo),
    padrao: PADROES.includes(o.padrao) ? o.padrao : 'medio',
    contagem,
  };
}

/**
 * A entrada da calculadora (limparEntrada, js/nucleo/calculadora.js) para a casa da planta: casa térrea, ou sobrado
 * com mais de um andar; "Só sei a área" (soArea) com a área construída; quartos, banheiros e andares nos campos da
 * calculadora; o resto que a planta mostra (suítes, lavabos, vagas, varanda, área gourmet...) nos "extras" do modelo,
 * o mesmo lugar onde a frase da barra põe o que o formulário não mostra. O pé-direito só vai quando não é o de
 * referência (2,80 m). A conta é a da calculadora: calcularFaixa(entrada, as mesmas bases).
 * @param {{area: number|string, andares?: number|string, quartos?: number|string, banheiros?: number|string, padrao?: string,
 *   contagem?: object, peDireito?: number}} casa
 */
export function entradaDaCasa(casa) {
  const c = casa && typeof casa === 'object' ? casa : {};
  const andares = inteiroNaFaixa(c.andares, LIMITES_DA_CASA.andares, 1);
  const valores = {
    area: typeof c.area === 'number' ? c.area : String(c.area ?? ''),
    quartos: inteiroNaFaixa(c.quartos, LIMITES_DA_CASA.quartos, LIMITES_DA_CASA.quartos.minimo),
    banheiros: inteiroNaFaixa(c.banheiros, LIMITES_DA_CASA.banheiros, LIMITES_DA_CASA.banheiros.minimo),
  };
  if (andares > 1) valores.pavimentos = andares;
  const extras = {};
  const k = c.contagem && typeof c.contagem === 'object' ? c.contagem : {};
  const suites = Math.min(Number(k.suites) || 0, valores.quartos);
  if (suites > 0) extras.suites = suites;
  if (Number(k.lavabos) > 0) extras.lavabos = Math.min(3, k.lavabos);
  if (Number(k.vagas) > 0) extras.vagas = Math.min(4, k.vagas);
  for (const campo of ['varanda', 'gourmet', 'escritorio', 'closet', 'despensa', 'circulacao']) if (k[campo] === true) extras[campo] = true;
  const pe = lerNumero(c.peDireito);
  if (pe !== null && Math.abs(pe - LIMITES.peDireito.padrao) > 1e-9 && pe >= 2.4 && pe <= 4) extras.peDireito = r2(pe);
  return {
    tipo: andares > 1 ? 'sobrado' : 'casa-terrea',
    soArea: true,
    comTerreno: false,
    padrao: PADROES.includes(c.padrao) ? c.padrao : 'medio',
    valores: Object.fromEntries(Object.entries(valores).map(([campo, v]) => [campo, typeof v === 'number' ? String(v).replace('.', ',') : v])),
    ...(Object.keys(extras).length ? { extras } : {}),
  };
}

// ───────────────────────── o tipo do arquivo pelo conteúdo ─────────────────────────

/**
 * O tipo da planta pelos primeiros bytes (o arquivo do WhatsApp chega com nome e tipo estranhos): PDF ("%PDF"), DWG
 * ("AC10…"), PNG, JPEG, WebP, GIF, HEIC e DXF (texto com SECTION e ENTITIES ou HEADER). Sem resposta pelo conteúdo,
 * vale o nome e o tipo (`peloNome`). null quando nada diz.
 * @param {Uint8Array} cabeca os primeiros bytes (até 64 KB)
 * @param {'dxf'|'dwg'|'pdf'|'imagem'|null} [peloNome]
 * @returns {'dxf'|'dwg'|'pdf'|'imagem'|null}
 */
export function tipoPeloConteudo(cabeca, peloNome = null) {
  const b = cabeca instanceof Uint8Array ? cabeca : new Uint8Array(0);
  const asc = (ini, fim) => String.fromCharCode(...b.subarray(ini, Math.min(fim, b.length)));
  const comeca = (...bytes) => bytes.every((x, i) => b[i] === x);
  if (b.length >= 4) {
    if (asc(0, 1024).includes('%PDF-')) return 'pdf';
    if (/^AC10\d\d/.test(asc(0, 6))) return 'dwg';
    if (comeca(0x89, 0x50, 0x4e, 0x47)) return 'imagem';
    if (comeca(0xff, 0xd8, 0xff)) return 'imagem';
    if (asc(0, 4) === 'RIFF' && asc(8, 12) === 'WEBP') return 'imagem';
    if (asc(0, 4) === 'GIF8') return 'imagem';
    if (asc(4, 8) === 'ftyp' && /^(heic|heix|hevc|heif|mif1|msf1|avif)$/.test(asc(8, 12))) return 'imagem';
    // DXF é texto: as palavras das seções logo no começo (sem byte de controle, fora tab e quebra de linha).
    const texto = asc(0, Math.min(b.length, 65536));
    if (!/[\x00-\x08\x0e-\x1f]/.test(texto.slice(0, 4096)) && /\bSECTION\b/.test(texto) && /\b(ENTITIES|HEADER|TABLES|BLOCKS)\b/.test(texto)) return 'dxf';
  }
  return peloNome || null;
}

// ───────────────────────── vários anexos de uma vez ─────────────────────────
// Pedido do dono (12/12/2026): "tudo no mesmo botão de anexar; o app guarda cada um separado; até 5 ou 6 anexos".

/** Quantos arquivos o "Anexar planta" aceita de uma vez. */
export const LIMITE_DE_ANEXOS = 6;

/** Os tipos de projeto de cada anexo, com o nome curto da tela. Quem lê cada um: js/nucleo/leitura-de-anexos.js. */
export const TIPOS_DE_PROJETO = Object.freeze({
  arquitetonico: 'Arquitetônico',
  estrutural: 'Estrutural',
  eletrico: 'Elétrico',
  hidraulico: 'Hidráulico',
  memorial: 'Memorial',
  outro: 'Outro',
});

const PALAVRAS_DO_TIPO = Object.freeze([
  ['estrutural', /estrutur|\bformas?\b|armac|fundac|sapata|baldrame|\bpilar|\bvigas?\b|\bestr?\b|(^|[^a-z])est[-_ .]/],
  ['eletrico', /eletric|quadro de (carga|distribuic)|tomadas?\b|iluminac|luminotec|\bspda\b|(^|[^a-z])ele?[-_ .]/],
  ['hidraulico', /hidraul|hidross|sanitari|esgoto|agua (fria|quente)|pluvia|\bhid\b|(^|[^a-z])hid[-_ .]/],
  ['memorial', /memorial|especificac|caderno de encargos|descritivo/],
  ['arquitetonico', /arquitet|planta baixa|\blayout|leiaute|fachada|\barq\b|(^|[^a-z])arq[-_ .0-9]/],
]);

/**
 * O tipo de projeto de um anexo pelo nome do arquivo e, quando há, pelo texto lido (PDF) e pelos cômodos achados:
 * uma palavra de um tipo só → certo; nenhuma ou de mais de um tipo → a tela pergunta (o palpite vem marcado).
 * Cômodos com área lidos contam como arquitetônico.
 * @param {{nome?: string, texto?: string[]|string, comComodos?: boolean}} o
 * @returns {{tipo: keyof TIPOS_DE_PROJETO, certo: boolean}}
 */
export function tipoDoProjeto(o = {}) {
  const achar = (t) => PALAVRAS_DO_TIPO.filter(([, re]) => re.test(t)).map(([tipo]) => tipo);
  const pelo = achar(sem(o.nome).replace(/\.[a-z0-9]{2,5}$/, ' '));
  if (pelo.length === 1) return { tipo: pelo[0], certo: true };
  const texto = sem(Array.isArray(o.texto) ? o.texto.slice(0, 4000).join('\n') : o.texto || '');
  const peloTexto = texto ? achar(texto) : [];
  // Cômodos com área lidos: é planta de arquitetura; com outra palavra no nome ou só outra no texto, a tela pergunta.
  if (o.comComodos) return { tipo: 'arquitetonico', certo: !pelo.length && (!peloTexto.length || peloTexto.includes('arquitetonico')) };
  if (peloTexto.length === 1 && !pelo.length) return { tipo: peloTexto[0], certo: true };
  const palpite = pelo[0] || peloTexto[0] || 'arquitetonico';
  return { tipo: palpite, certo: false };
}
