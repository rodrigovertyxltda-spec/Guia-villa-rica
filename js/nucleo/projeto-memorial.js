// Leitor do MEMORIAL DESCRITIVO (e das especificações escritas nas folhas): tira do texto os PARÂMETROS que mudam a
// conta da casa inteira, sempre com valor da lista fechada (js/nucleo/projeto-medicoes.js, PARAMETROS), que são as
// opções do "Detalhar a obra" (dados/detalhes.json) ou os campos do modelo da casa: telhado, pé-direito, paredes,
// piso, forro, janelas, azulejo, pintura, água quente e ar, escada, andares, áreas, quartos, banheiros, suítes,
// lavabos, vagas, varanda, área gourmet, muro, esgoto, piscina, padrão, fundação e laje.
// Cada frase é lida dentro da seção onde está ("COBERTURA", "PISOS", "FORROS"...). Frase com "não" ou "sem" antes da
// palavra não conta (menos "sem forro"). O que o memorial cita e o app não tem (piso laminado, telha de concreto...)
// vai para naoLido. Nenhum número é inventado; medidas não saem daqui.

import { NUM, normal, lerNumeroBr, linhasDaEntrada, trechoSeguro } from './projeto-ler.js';
import { valorDoParametro } from './projeto-medicoes.js';
import { entidadesDoDxf } from './dxf-ler.js';

const SECOES = [
  ['cobertura', /^(\d+[.)]?\s*)*(COBERTURA|TELHADO|TELHAMENTO)\b/],
  ['piso', /^(\d+[.)]?\s*)*(PISOS?|PAVIMENTACAO|REVESTIMENTOS?\s+DE\s+PISO|PISOS?\s+E\s+RODAPES?)\b/],
  ['forro', /^(\d+[.)]?\s*)*(FORROS?|TETOS?)\b/],
  ['parede', /^(\d+[.)]?\s*)*(ALVENARIAS?|VEDACAO|VEDACOES|PAREDES)\b/],
  ['esquadria', /^(\d+[.)]?\s*)*(ESQUADRIAS?|JANELAS?|CAIXILHOS?)\b/],
  ['revestimento', /^(\d+[.)]?\s*)*(REVESTIMENTOS?(\s+DE\s+PAREDES?)?|AZULEJOS?)\b/],
  ['pintura', /^(\d+[.)]?\s*)*(PINTURAS?)\b/],
  ['escada', /^(\d+[.)]?\s*)*(ESCADAS?)\b/],
  ['outra', /^(\d+[.)]?\s*)+[A-Z]{4,}/],
];

const PALAVRA_NUMERO = Object.freeze({ UM: 1, UMA: 1, DOIS: 2, DUAS: 2, TRES: 3, QUATRO: 4, CINCO: 5, SEIS: 6 });

function inteiro(t) {
  if (/^\d+$/.test(t)) return Number(t);
  return PALAVRA_NUMERO[t] ?? null;
}

/** As frases do texto, cada uma com a seção onde está. */
function frases(lista) {
  const saida = [];
  let secao = 'geral';
  let atual = '';
  const soltar = () => {
    const t = atual.trim();
    if (t) for (const f of t.split(/(?<=[.;!?])\s+(?=[A-Z0-9])/)) if (f.trim()) saida.push({ secao, texto: f.trim(), n: normal(f) });
    atual = '';
  };
  for (const l of lista) {
    const n = normal(l);
    const titulo = n.length <= 50 && !/[.;]$/.test(n) && n === n.toUpperCase() && /[A-Z]{4,}/.test(n) ? SECOES.find(([, re]) => re.test(n)) : null;
    if (titulo) {
      soltar();
      secao = titulo[0];
      const resto = l.replace(/^[\d.)\s]*[^:–-]*[:–-]\s*/, '');
      if (resto && resto !== l) atual = resto;
      continue;
    }
    // "Piso: porcelanato 60x60" também abre a seção.
    const rotulo = n.match(/^(COBERTURA|TELHADO|PISOS?|FORROS?|TETO|ALVENARIA|PAREDES|ESQUADRIAS|JANELAS|REVESTIMENTOS?|AZULEJOS?|PINTURA|ESCADA)\s*[:–-]/);
    if (rotulo) {
      soltar();
      secao = SECOES.find(([, re]) => re.test(rotulo[1]))?.[0] || secao;
    }
    atual += ` ${l}`;
    if (/[.;]$/.test(l)) soltar();
  }
  soltar();
  return saida;
}

/** A palavra vem depois de um "não" ou "sem" na frase? */
function negada(n, re) {
  const m = n.match(re);
  if (!m) return false;
  return /\b(NAO|SEM|NENHUM|NENHUMA|EXCETO)\b/.test(n.slice(0, m.index));
}

/**
 * Lê o memorial descritivo (ou as notas escritas de qualquer folha).
 * @param {{texto?: string|string[], dxf?: string, entidades?: object}} entrada
 * @returns {{ok: boolean, tipo: 'memorial', medicoes: [], parametros: object[], avisos: string[], naoLido: string[]}}
 */
export function lerMemorial(entrada = {}) {
  const avisos = [];
  const naoLido = [];
  const ent = entrada.entidades || (typeof entrada.dxf === 'string' ? entidadesDoDxf(entrada.dxf) : null);
  if (ent && ent.ok === false) naoLido.push(ent.texto);
  const lista = linhasDaEntrada({ texto: entrada.texto, entidades: ent && ent.ok ? ent : null });
  if (!lista.length) {
    return { ok: false, tipo: 'memorial', medicoes: [], parametros: [], avisos, naoLido: naoLido.length ? naoLido : ['O arquivo não tem texto para ler (pode ser imagem escaneada). Mande a foto da página para a leitura com IA.'] };
  }
  const fs = frases(lista);
  const achados = new Map(); // chave → Map(valor → {conta, trecho})
  const marcar = (chave, valor, frase, peso = 1) => {
    const v = valorDoParametro(chave, valor);
    if (v === null) return;
    if (!achados.has(chave)) achados.set(chave, new Map());
    const m = achados.get(chave);
    const k = JSON.stringify(v);
    const atual = m.get(k) || { valor: v, conta: 0, trecho: frase.texto };
    atual.conta += peso;
    m.set(k, atual);
  };
  const semOpcao = new Set();
  for (const f of fs) {
    const n = f.n;
    const em = (...secoes) => secoes.includes(f.secao);
    // Telhado
    if (em('cobertura') || /\bTELHAS?\b/.test(n)) {
      if (/TERMO.?ACUSTIC|SANDUICHE/.test(n) && !negada(n, /TERMO.?ACUSTIC|SANDUICHE/)) marcar('telhado', 'termica', f, 2);
      else if (/FIBROCIMENTO|ONDULADAS? DE FIBRO/.test(n)) marcar('telhado', 'fibrocimento', f, 2);
      else if (/TELHAS?\s+(METALICAS?|DE ACO|ZINCADAS?|TRAPEZOIDA|GALVANIZADAS?)/.test(n)) marcar('telhado', 'metalica', f, 2);
      else if (/TELHAS?\s+(CERAMICAS?|COLONIA|ROMANA|PORTUGUESA|FRANCESA|PLAN|AMERICANA|DE BARRO)/.test(n)) marcar('telhado', 'ceramica', f, 2);
      else if (/TELHAS?\s+DE\s+CONCRETO/.test(n)) semOpcao.add('Telha de concreto: o app não tem essa opção de telhado.');
      if (/LAJE\s+IMPERMEABILIZADA|COBERTURA\s+(EM|DE)\s+LAJE|TERRACO\s+IMPERMEABILIZADO/.test(n) && !/\bTELHA/.test(n)) marcar('telhado', 'laje-impermeabilizada', f, 2);
    }
    // Laje embaixo do telhado ("forro em laje", "laje de forro")
    if (/LAJES?\s+(PRE.?MOLDADA|TRELICADA|MACICA)?\s*(DE\s+FORRO|DE\s+COBERTURA|COMO\s+FORRO|NO\s+TETO)|FORRO\s+(EM|DE)\s+LAJE|TETO\s+EM\s+LAJE/.test(n)) {
      f.lajeNoTeto = true;
    }
    // Pé-direito
    const pe = n.match(new RegExp(`PE.?DIREITO[^0-9]{0,25}(${NUM})\\s*(M|METROS?|CM)\\b`));
    if (pe) {
      let v = lerNumeroBr(pe[1], { milhar: false });
      if (pe[2] === 'CM') v /= 100;
      marcar('peDireito', v, f, 2);
    }
    // Paredes
    if (em('parede') || /ALVENARIA|PAREDES?\s+(DE|EM)/.test(n)) {
      if (/BLOCOS?\s+CERAMICOS?|TIJOLOS?\s+(CERAMICOS?|BAIANOS?|FURADOS?|DE\s+\d\s+FUROS)|\d\s+FUROS/.test(n)) marcar('paredes', 'bloco-ceramico', f);
      if (/BLOCOS?\s+DE\s+CONCRETO|BLOCOS?\s+ESTRUTURA(IS|L)\s+DE\s+CONCRETO/.test(n)) marcar('paredes', 'bloco-concreto', f);
      if (/TIJOLOS?\s+MACICOS?|TIJOLINHO/.test(n)) marcar('paredes', 'tijolo-macico', f);
      if (/PAINE(L|IS)\s+(TERMICO|SANDUICHE|DE\s+EPS)/.test(n)) marcar('paredes', 'painel-termico', f);
    }
    // Piso
    if (em('piso') || /\bPISOS?\b/.test(n)) {
      if (/PORCELANATO/.test(n) && !negada(n, /PORCELANATO/)) marcar('piso', 'porcelanato', f);
      if (/PISOS?\s+CERAMICO|CERAMICA|\bPEI\b/.test(n) && !/PORCELANATO/.test(n)) marcar('piso', 'ceramica', f);
      if (/VINILICO|VINIL\b/.test(n)) marcar('piso', 'vinilico', f);
      if (/CIMENTO\s+QUEIMADO/.test(n)) marcar('piso', 'cimento-queimado', f);
      if (/LAMINADO|TACOS?\b|ASSOALHO|PISO\s+DE\s+MADEIRA/.test(n)) semOpcao.add('Piso laminado ou de madeira: o app não tem essa opção de piso.');
    }
    // Forro
    if (em('forro') || /\bFORROS?\b/.test(n)) {
      if (/SEM\s+FORRO|TELHA\s+APARENTE/.test(n)) marcar('forro', 'sem-forro', f);
      else if (/GESSO|DRYWALL|ACARTONADO|SANCA/.test(n)) marcar('forro', 'gesso', f, 2);
      else if (/\bPVC\b/.test(n)) marcar('forro', 'pvc', f, 2);
      else if (/MADEIRA|LAMBRI/.test(n)) marcar('forro', 'madeira', f, 2);
      else if (/LAJE.*(REBOC|PINTAD)|(REBOCO|PINTURA).*LAJE/.test(n)) marcar('forro', 'laje-rebocada', f, 2);
    }
    // Janelas
    if (em('esquadria') || /\bJANELAS?\b|ESQUADRIAS?/.test(n)) {
      if (/VENEZIANA|PERSIANA/.test(n) && /ALUMINIO/.test(n)) marcar('esquadrias', 'persiana', f, 2);
      else if (/ALUMINIO/.test(n)) marcar('esquadrias', 'aluminio', f);
      if (/\bFERRO\b|METALON|\bACO\b/.test(n) && /JANELA|ESQUADRIA|BASCULANTE|VITRO/.test(n)) marcar('esquadrias', 'ferro', f);
      if (/\bPVC\b/.test(n) && /JANELA|ESQUADRIA/.test(n)) marcar('esquadrias', 'pvc', f);
      if (/MADEIRA/.test(n) && /JANELA/.test(n)) marcar('esquadrias', 'madeira', f);
    }
    // Azulejo
    if (em('revestimento') || /AZULEJO|REVESTIMENTO\s+(CERAMICO\s+)?(DE\s+|NAS?\s+)?PAREDE/.test(n)) {
      if (/PORCELANATO/.test(n) && /PAREDE|ATE O TETO|BANHEIRO/.test(n)) marcar('azulejo', 'porcelanato', f);
      else if (/ATE\s+O\s+(TETO|FORRO)|ALTURA\s+TOTAL|PE.?DIREITO\s+TODO/.test(n)) marcar('azulejo', 'padrao', f);
      else if (/(SO|APENAS|SOMENTE)\s+(NA\s+AREA\s+DO\s+|NO\s+)BOX/.test(n)) marcar('azulejo', 'so-box', f);
    }
    // Pintura
    if (em('pintura') || /\bPINTURA\b/.test(n)) {
      if (/MASSA\s+ACRILICA|TEXTURA/.test(n)) marcar('pintura', 'massa-acrilica', f);
      else if (/MASSA\s+(CORRIDA|PVA)/.test(n)) marcar('pintura', 'massa-corrida', f);
      else if (/SEM\s+MASSA|DIRETO\s+(NO|SOBRE\s+O)\s+REBOCO/.test(n)) marcar('pintura', 'so-tinta', f);
    }
    // Água quente e ar
    if (/AQUEC\w*\s+SOLAR|COLETOR(ES)?\s+SOLAR|PLACAS?\s+SOLAR(ES)?\s+(DE|PARA)\s+AQUEC/.test(n) && !negada(n, /SOLAR/)) marcar('conforto', 'solar', f);
    if (/AR.?CONDICIONADO|\bSPLIT\b|PONTOS?\s+DE\s+AR\b/.test(n) && !negada(n, /AR.?CONDICIONADO|SPLIT|PONTOS?\s+DE\s+AR/)) marcar('conforto', 'ar', f);
    // Escada
    if (em('escada') || /\bESCADA\b/.test(n)) {
      if (/DEGRAUS?\s+(DE|EM|REVESTIDOS?\s+(DE|EM|COM))\s+(GRANITO|MARMORE|PEDRA)/.test(n)) marcar('escada', 'concreto-pedra', f);
      else if (/ESCADA\s+(METALICA|DE\s+(FERRO|ACO))/.test(n)) marcar('escada', 'metalica', f);
      else if (/ESCADA\s+DE\s+MADEIRA|DEGRAUS?\s+DE\s+MADEIRA/.test(n)) marcar('escada', 'madeira', f);
      else if (/ESCADA\s+(DE|EM)\s+CONCRETO/.test(n)) marcar('escada', 'concreto', f);
    }
    // Andares
    const pav = n.match(/\b(\d|UM|DOIS|TRES)\s+(PAVIMENTOS|ANDARES|PISOS\s+\(PAVIMENTOS\))\b/);
    if (pav && inteiro(pav[1])) marcar('pavimentos', inteiro(pav[1]), f, 2);
    else if (/TERREO\s+E\s+(PAVIMENTO\s+)?SUPERIOR|\bSOBRADO\b|DOIS\s+PAVIMENTOS/.test(n)) marcar('pavimentos', 2, f);
    else if (/(CASA|RESIDENCIA|EDIFICACAO)\s+TERREA|PAVIMENTO\s+UNICO|UM\s+SO\s+PAVIMENTO/.test(n)) marcar('pavimentos', 1, f);
    // Áreas
    const area = n.match(new RegExp(`AREA\\s+(TOTAL\\s+)?CONSTRUIDA(\\s+TOTAL)?[^0-9]{0,20}(${NUM})\\s*M(2|²)`));
    if (area) marcar('area', lerNumeroBr(area[3]), f, 2);
    const terreno = n.match(new RegExp(`(AREA\\s+DO\\s+(TERRENO|LOTE)|TERRENO\\s+COM(\\s+AREA\\s+DE)?|LOTE\\s+COM(\\s+AREA\\s+DE)?)[^0-9]{0,20}(${NUM})\\s*M(2|²)`));
    if (terreno) marcar('terrenoArea', lerNumeroBr(terreno[5]), f, 2);
    const dims = /TERRENO|LOTE/.test(n) ? n.match(new RegExp(`(?:^|[^0-9])(${NUM})\\s*M?\\s*[X×]\\s*(${NUM})\\s*M\\b`)) : null;
    if (dims) {
      const a = lerNumeroBr(dims[1], { milhar: false });
      const b = lerNumeroBr(dims[2], { milhar: false });
      if (a > 0 && b > 0) { marcar('terrenoLargura', Math.min(a, b), f); marcar('terrenoComprimento', Math.max(a, b), f); }
    }
    // Cômodos
    const conta = (re) => {
      const m = n.match(re);
      return m ? inteiro(m[1]) : null;
    };
    const quartos = conta(/\b(\d{1,2}|UM|DOIS|TRES|QUATRO|CINCO)\s+(?:\(\w+\)\s+)?(QUARTOS|DORMITORIOS|DORMS?\b)/);
    if (quartos !== null) marcar('quartos', quartos, f);
    const suites = conta(/\b(\d{1,2}|UMA|DUAS|TRES|QUATRO)\s+(?:\(\w+\)\s+)?SUITES?\b/);
    if (suites !== null) marcar('suites', suites, f);
    const banheiros = conta(/\b(\d{1,2}|UM|DOIS|TRES|QUATRO)\s+(?:\(\w+\)\s+)?(BANHEIROS?|BWCS?|WCS?)\b/);
    if (banheiros !== null) marcar('banheiros', banheiros, f);
    const lavabos = conta(/\b(\d|UM|DOIS)\s+LAVABOS?\b/);
    if (lavabos !== null) marcar('lavabos', lavabos, f);
    else if (/\bLAVABO\b/.test(n) && !negada(n, /LAVABO/)) marcar('lavabos', 1, f);
    const vagas = conta(/\b(\d|UMA|DUAS|TRES|QUATRO)\s+VAGAS?\b/) ?? conta(/GARAGEM\s+(?:COBERTA\s+)?PARA\s+(\d|UM|DOIS|TRES|QUATRO)\s+(CARROS?|VEICULOS?)/);
    if (vagas !== null) marcar('vagas', vagas, f);
    if (/\b(VARANDA|ALPENDRE|SACADA)\b/.test(n) && !negada(n, /VARANDA|ALPENDRE|SACADA/)) marcar('varanda', true, f);
    if (/GOURMET|CHURRASQUEIRA/.test(n) && !negada(n, /GOURMET|CHURRASQUEIRA/)) marcar('gourmet', true, f);
    // Muro, esgoto, piscina
    if (/\bMUROS?\b/.test(n) && !negada(n, /\bMUROS?\b/)) {
      if (/MUROS?\s+(FRONTAL|DE\s+FRENTE|NA\s+FRENTE)/.test(n)) marcar('muro', 'frente', f);
      else if (/MUROS?\s+(DE\s+)?(DIVISA|FECHAMENTO|EM\s+VOLTA|NO\s+PERIMETRO|LATERAIS\s+E\s+(DE\s+)?FUNDO)/.test(n)) marcar('muro', 'todo', f);
    }
    if (/FOSSA|SUMIDOURO|FILTRO\s+ANAEROBIO/.test(n) && !negada(n, /FOSSA|SUMIDOURO/)) marcar('esgoto', 'fossa', f, 2);
    else if (/REDE\s+(PUBLICA|COLETORA)(\s+DE\s+ESGOTO)?/.test(n) && /ESGOTO/.test(n)) marcar('esgoto', 'rede', f);
    if (/\bPISCINA\b/.test(n) && !negada(n, /PISCINA/)) marcar('piscina', true, f);
    // Padrão e estrutura
    const padrao = n.match(/PADRAO\s+(DE\s+ACABAMENTO\s+|CONSTRUTIVO\s+)?(ALTO|ELEVADO|LUXO|MEDIO|NORMAL|BAIXO|POPULAR|SIMPLES|ECONOMICO)\b/);
    if (padrao) marcar('padrao', { ALTO: 'alto', ELEVADO: 'alto', LUXO: 'alto', MEDIO: 'medio', NORMAL: 'medio' }[padrao[2]] || 'economico', f, 2);
    if (/\bRADIER\b/.test(n)) marcar('fundacao', 'radier', f, 3);
    else if (/\bESTACAS?\b/.test(n)) marcar('fundacao', 'estaca', f, 2);
    else if (/\bBROCAS?\b/.test(n)) marcar('fundacao', 'broca', f, 2);
    else if (/\bSAPATAS?\b/.test(n)) marcar('fundacao', 'sapata', f);
    if (/TRELICAD/.test(n) && /LAJE/.test(n)) marcar('laje', 'trelicada', f);
    else if (/LAJES?\s+MACICA/.test(n)) marcar('laje', 'macica', f);
    else if (/LAJES?\s+NERVURADA/.test(n)) marcar('laje', 'nervurada', f);
    else if (/LAJES?\s+(PRE.?MOLDADA|PRE.?FABRICADA)|VIGOTAS?\b/.test(n)) marcar('laje', 'pre-moldada', f);
  }
  // Laje no teto e nenhum forro escrito: teto da laje rebocado.
  const comLaje = fs.find((f) => f.lajeNoTeto);
  if (comLaje && !achados.has('forro')) marcar('forro', 'laje-rebocada', comLaje);
  // Ar-condicionado e aquecimento solar: "os dois".
  if (achados.has('conforto') && achados.get('conforto').size > 1) {
    const c = achados.get('conforto');
    if (c.has('"ar"') && c.has('"solar"')) achados.set('conforto', new Map([['"os-dois"', { valor: 'os-dois', conta: 1, trecho: c.get('"solar"').trecho }]]));
  }
  // Telha + laje no teto: a opção "laje com telhado em cima".
  if (fs.some((f) => f.lajeNoTeto) && achados.has('telhado') && [...achados.get('telhado').values()].some((v) => ['ceramica', 'fibrocimento', 'metalica', 'termica'].includes(v.valor))) {
    const antes = [...achados.get('telhado').values()].sort((a, b) => b.conta - a.conta)[0];
    achados.set('telhado', new Map([['"laje-telhado"', { valor: 'laje-telhado', conta: 1, trecho: antes.trecho }]]));
    avisos.push(`O memorial tem laje embaixo do telhado: ficou "laje com telhado em cima" (a telha escrita é ${{ ceramica: 'cerâmica', fibrocimento: 'de fibrocimento', metalica: 'metálica', termica: 'térmica' }[antes.valor]}).`);
  }
  const parametros = [];
  for (const [chave, mapa] of achados) {
    const lista2 = [...mapa.values()].sort((a, b) => b.conta - a.conta);
    const empate = lista2.length > 1 && lista2[0].conta === lista2[1].conta;
    const conf = lista2.length === 1 ? 'alta' : empate ? 'baixa' : 'media';
    if (lista2.length > 1) avisos.push(`O memorial cita mais de uma opção para ${NOMES[chave] || chave}: ficou a mais citada. Confira.`);
    parametros.push({ chave, valor: lista2[0].valor, origem: 'texto', confianca: conf, trecho: trechoSeguro(lista2[0].trecho) });
  }
  naoLido.push(...semOpcao);
  if (!parametros.length) naoLido.push('O app não achou no texto nada da lista do Detalhar a obra.');
  return { ok: parametros.length > 0, tipo: 'memorial', medicoes: [], parametros, avisos, naoLido };
}

const NOMES = Object.freeze({
  telhado: 'o telhado', piso: 'o piso', forro: 'o forro', paredes: 'as paredes', esquadrias: 'as janelas', azulejo: 'o azulejo',
  pintura: 'a pintura', escada: 'a escada', pavimentos: 'os andares', fundacao: 'a fundação', laje: 'a laje', conforto: 'água quente e ar',
});
