// Calculadora "Quanto custa a sua obra?" da tela inicial (decisão do dono, 06/12/2026: "calculadora de obra no alto").
// Puro: roda também no Node. Nenhuma conta nova de área ou de custo: a área sai de estimador.completar (largura vezes
// comprimento, vezes os andares no sobrado), o custo sai de estimador.estimar + orcamento.orcamentoDaObra com o mesmo
// contexto de preço de obras.criarObra. A faixa "Fica entre R$ X e R$ Y" é a mesma do orçamento da obra (o estimado
// vezes FATOR_MINIMO e FATOR_MAXIMO), arredondada para fora: o total do orçamento completo cai sempre dentro dela.
// Calcular é de graça: nada aqui grava nem gasta Tijolos do app.
//
// A forma do formulário sai do modelo do tipo (dados/modelos/<tipo>.json), nunca escrita à mão:
// - "lados": o bloco da construção do modelo (casa, sobrado, galpão) ou largura, comprimento e área do próprio modelo
//   (piscina, calçada, curral): Largura × Comprimento com a área na hora, ou "Sei só a área";
// - "campos": os campos que o modelo pede (obrigatórios e as medidas em metros sem valor opcional), como no muro;
// - quartos, banheiros e andares com − e +, só quando o modelo tem a construção (casa e sobrado);
// - o terreno, quando o modelo tem o bloco do terreno ("Tenho a medida do terreno": liga o aviso "não cabe").
// O que a frase da barra disse e o formulário não mostra (suítes, vagas, varanda...) fica em `extras` e entra na
// conta, para a faixa conter o orçamento da obra criada a partir da mesma frase.

import { completar, avisosDasMedidas, estimar } from './estimador.js';
import { orcamentoDaObra } from './orcamento.js';
import { avisoDoCusto } from './referencias.js';
import { lerQuantidade, formatarQuantidade, formatarReais } from './dinheiro.js';
import { PADROES } from './modelo.js';

/** Os atalhos de tipo, na ordem da tela. O tipo de cada um precisa existir nos modelos (senão o atalho some). */
export const ATALHOS_DE_TIPO = Object.freeze([
  Object.freeze({ chave: 'casa', rotulo: 'Casa', tipo: 'casa-terrea' }),
  Object.freeze({ chave: 'sobrado', rotulo: 'Sobrado', tipo: 'sobrado' }),
  // Reforma: os modelos cujo tipo começa com "reforma-" (banheiro, cozinha…), escolhidos depois.
  Object.freeze({ chave: 'reforma', rotulo: 'Reforma', prefixo: 'reforma-' }),
  Object.freeze({ chave: 'muro', rotulo: 'Muro', tipo: 'muro' }),
  Object.freeze({ chave: 'piscina', rotulo: 'Piscina', tipo: 'piscina' }),
  // Outra: todos os modelos de dados/modelos, pelo nome.
  Object.freeze({ chave: 'outra', rotulo: 'Outra' }),
]);

/** Padrão de acabamento: os três do app, com o nome da calculadora. Médio já vem marcado. */
export const PADROES_DA_CALCULADORA = Object.freeze([
  Object.freeze({ valor: 'economico', rotulo: 'Simples' }),
  Object.freeze({ valor: 'medio', rotulo: 'Médio' }),
  Object.freeze({ valor: 'alto', rotulo: 'Alto' }),
]);

/** Linha fixa embaixo do resultado. */
export const LINHA_DA_ESTIMATIVA = 'Estimativa pelo preço de referência; o preço de verdade muda com a região e as escolhas.';

/** A faixa é arredondada para fora em R$ 100 (centavos). */
export const ARREDONDAR_A_FAIXA = 10000;

const TAMANHO_DO_TEXTO = 12;
const MAXIMO_DE_EXTRAS = 20;

function ehObjeto(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Os atalhos que valem com os modelos de hoje: cada um com os tipos que abre.
 * @param {Array<{tipo: string, nome: string}>} modelos
 * @returns {Array<{chave: string, rotulo: string, tipos: Array<{tipo: string, nome: string}>}>}
 */
export function atalhosDeTipo(modelos) {
  const lista = (Array.isArray(modelos) ? modelos : []).filter((m) => ehObjeto(m) && typeof m.tipo === 'string' && m.tipo);
  const porNome = (a, b) => String(a.nome || a.tipo).localeCompare(String(b.nome || b.tipo), 'pt-BR');
  const saida = [];
  for (const a of ATALHOS_DE_TIPO) {
    let tipos;
    if (a.tipo) tipos = lista.filter((m) => m.tipo === a.tipo);
    else if (a.prefixo) tipos = lista.filter((m) => m.tipo.startsWith(a.prefixo)).sort(porNome);
    else tipos = [...lista].sort(porNome);
    if (tipos.length) saida.push({ chave: a.chave, rotulo: a.rotulo, tipos: tipos.map((m) => ({ tipo: m.tipo, nome: String(m.nome || m.tipo) })) });
  }
  return saida;
}

/** O atalho de um tipo (o primeiro que o contém, "Outra" por último). */
export function atalhoDoTipo(tipo, modelos) {
  const atalhos = atalhosDeTipo(modelos);
  return atalhos.find((a) => a.chave !== 'outra' && a.tipos.some((t) => t.tipo === tipo))
    || atalhos.find((a) => a.chave === 'outra' && a.tipos.some((t) => t.tipo === tipo))
    || null;
}

/**
 * A forma do formulário para o modelo.
 * @param {object} modelo
 * @returns {null|{tipo: string, lados: null|{largura: string, comprimento: string, area: string, andares: string|null},
 *   campos: object[], quartos: object|null, banheiros: object|null, andares: object|null,
 *   terreno: null|{largura: string, comprimento: string}, perimetro: string|null}}
 */
export function formaDoModelo(modelo) {
  if (!ehObjeto(modelo) || !Array.isArray(modelo.campos)) return null;
  const defs = new Map(modelo.campos.filter(ehObjeto).map((c) => [c.campo, c]));
  const medidas = ehObjeto(modelo.medidas) ? modelo.medidas : {};
  const c = ehObjeto(medidas.construcao) ? medidas.construcao : null;
  let lados = null;
  if (c && defs.has(c.largura) && defs.has(c.comprimento) && defs.has(c.area)) {
    lados = { largura: c.largura, comprimento: c.comprimento, area: c.area, andares: c.andares && defs.has(c.andares) ? c.andares : null };
  } else if (defs.has('largura') && defs.has('comprimento') && defs.has('area')) {
    lados = { largura: 'largura', comprimento: 'comprimento', area: 'area', andares: null };
  }
  const daCasa = Boolean(c && lados);
  const quartos = daCasa && defs.get('quartos')?.tipo === 'inteiro' ? defs.get('quartos') : null;
  const banheiros = daCasa && defs.get('banheiros')?.tipo === 'inteiro' ? defs.get('banheiros') : null;
  const andares = lados && lados.andares ? defs.get(lados.andares) : null;
  const t = ehObjeto(medidas.terreno) ? medidas.terreno : null;
  const terreno = t && defs.has(t.largura) && defs.has(t.comprimento) ? { largura: t.largura, comprimento: t.comprimento } : null;
  const usados = new Set([
    ...(lados ? [lados.largura, lados.comprimento, lados.area, lados.andares] : []),
    ...(quartos ? ['quartos'] : []), ...(banheiros ? ['banheiros'] : []),
    ...(terreno ? [terreno.largura, terreno.comprimento] : []),
    ...(t && t.area ? [t.area] : []),
  ].filter(Boolean));
  const campos = modelo.campos.filter((def) => ehObjeto(def) && !usados.has(def.campo) && def.opcional !== true
    && (def.tipo === 'numero' || def.tipo === 'inteiro')
    && (def.obrigatorio === true || (!lados && def.tipo === 'numero' && def.unidade === 'm' && def.campo !== 'peDireito')));
  return {
    tipo: modelo.tipo, lados, campos, quartos, banheiros, andares, terreno,
    perimetro: typeof medidas.perimetro === 'string' && defs.has(medidas.perimetro) ? medidas.perimetro : null,
  };
}

// Um número da tela: "12,5" vira 12.5; texto que não é número fica como veio (completar diz "não deu para ler").
function numeroDaTela(bruto) {
  if (typeof bruto === 'number') return Number.isFinite(bruto) ? bruto : String(bruto);
  const texto = String(bruto ?? '').trim().slice(0, TAMANHO_DO_TEXTO);
  if (!texto) return undefined;
  const n = lerQuantidade(texto);
  return n === null ? texto : n;
}

function numeroLido(bruto) {
  const n = numeroDaTela(bruto);
  return typeof n === 'number' && n > 0 ? n : null;
}

/**
 * O que a pessoa preencheu, limpo (também o que fica guardado neste aparelho).
 * @param {unknown} entrada { tipo, soArea, comTerreno, padrao, valores: { <campo do modelo>: texto } }
 * @returns {{tipo: string, soArea: boolean, comTerreno: boolean, padrao: string, valores: Record<string, string>}}
 */
export function limparEntrada(entrada) {
  const e = ehObjeto(entrada) ? entrada : {};
  const valores = {};
  if (ehObjeto(e.valores)) {
    for (const [campo, valor] of Object.entries(e.valores).slice(0, 40)) {
      if (!/^[a-zA-Z]{1,40}$/.test(campo)) continue;
      if (typeof valor === 'number' && Number.isFinite(valor)) valores[campo] = formatarQuantidade(valor);
      else if (typeof valor === 'string') valores[campo] = valor.trim().slice(0, TAMANHO_DO_TEXTO);
    }
  }
  const extras = {};
  if (ehObjeto(e.extras)) {
    for (const [campo, valor] of Object.entries(e.extras).slice(0, MAXIMO_DE_EXTRAS)) {
      if (!/^[a-zA-Z]{1,40}$/.test(campo)) continue;
      if (typeof valor === 'boolean' || (typeof valor === 'number' && Number.isFinite(valor))) extras[campo] = valor;
    }
  }
  const limpa = {
    tipo: typeof e.tipo === 'string' && /^[a-z0-9-]{1,40}$/.test(e.tipo) ? e.tipo : '',
    soArea: e.soArea === true,
    comTerreno: e.comTerreno === true,
    padrao: PADROES.includes(e.padrao) ? e.padrao : 'medio',
    valores,
  };
  if (Object.keys(extras).length) limpa.extras = extras;
  return limpa;
}

/** Os campos do modelo que o formulário mostra (o resto da frase vai em `extras`). */
function camposDoFormulario(forma) {
  if (!forma) return new Set();
  return new Set([
    ...(forma.lados ? [forma.lados.largura, forma.lados.comprimento, forma.lados.area, forma.lados.andares] : []),
    ...forma.campos.map((d) => d.campo),
    ...[forma.quartos, forma.banheiros, forma.andares].filter(Boolean).map((d) => d.campo),
    ...(forma.terreno ? [forma.terreno.largura, forma.terreno.comprimento] : []),
  ].filter(Boolean));
}

/**
 * O que veio da frase e o formulário não mostra, já conferido com o modelo (só campos do modelo, do tipo certo).
 * @returns {Array<{campo: string, valor: number|boolean, rotulo: string}>}
 */
export function extrasDoModelo(entrada, modelo) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  if (!forma || !e.extras) return [];
  const noFormulario = camposDoFormulario(forma);
  const defs = new Map(modelo.campos.filter(ehObjeto).map((c) => [c.campo, c]));
  const saida = [];
  for (const [campo, valor] of Object.entries(e.extras)) {
    const def = defs.get(campo);
    if (!def || noFormulario.has(campo)) continue;
    if (def.tipo === 'sim-nao' ? typeof valor === 'boolean' : typeof valor === 'number' && valor >= 0) saida.push({ campo, valor, rotulo: String(def.rotulo || campo) });
  }
  return saida;
}

/**
 * Os parâmetros da estimativa (o mesmo formato da tela de conferência) a partir da calculadora.
 * Muro e cerca com o terreno e sem o comprimento: o perímetro do terreno (a mesma conta da leitura da frase).
 * @param {object} entrada
 * @param {object} modelo
 * @returns {{parametros: Record<string, unknown>, presumidos: string[]}}
 */
export function parametrosDaCalculadora(entrada, modelo) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  const parametros = { tipo: modelo && modelo.tipo, padrao: e.padrao };
  const presumidos = [];
  if (!forma) return { parametros, presumidos };
  const por = (campo) => {
    const v = numeroDaTela(e.valores[campo]);
    if (v !== undefined) parametros[campo] = v;
  };
  if (forma.lados) {
    if (e.soArea) por(forma.lados.area);
    else {
      por(forma.lados.largura);
      por(forma.lados.comprimento);
    }
  }
  for (const def of forma.campos) por(def.campo);
  for (const def of [forma.quartos, forma.banheiros, forma.andares]) if (def) por(def.campo);
  if (forma.terreno && e.comTerreno) {
    por(forma.terreno.largura);
    por(forma.terreno.comprimento);
    const tl = numeroLido(e.valores[forma.terreno.largura]);
    const tc = numeroLido(e.valores[forma.terreno.comprimento]);
    if (forma.perimetro && parametros[forma.perimetro] === undefined && tl && tc) {
      parametros[forma.perimetro] = Number((2 * (tl + tc)).toFixed(2));
      presumidos.push(forma.perimetro);
    }
  }
  for (const x of extrasDoModelo(e, modelo)) if (parametros[x.campo] === undefined) parametros[x.campo] = x.valor;
  return { parametros, presumidos };
}

/**
 * A área que a tela mostra na hora, enquanto a pessoa digita: largura × comprimento (vezes os andares no sobrado), ou
 * a área digitada. null quando ainda falta número.
 * @returns {number|null} m², duas casas
 */
export function areaNaHora(entrada, modelo) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  if (!forma || !forma.lados) return null;
  if (e.soArea) return numeroLido(e.valores[forma.lados.area]);
  const l = numeroLido(e.valores[forma.lados.largura]);
  const c = numeroLido(e.valores[forma.lados.comprimento]);
  if (!l || !c) return null;
  // A mesma conta do estimador (completar): a área sai de lá, nunca daqui.
  const { parametros } = completar({ [forma.lados.largura]: l, [forma.lados.comprimento]: c, ...(forma.andares ? { [forma.andares.campo]: numeroDaTela(e.valores[forma.andares.campo]) } : {}) }, modelo);
  const area = Number(parametros[forma.lados.area]);
  return Number.isFinite(area) && area > 0 ? area : null;
}

function nomesDosCampos(campos, modelo) {
  const defs = new Map((modelo.campos || []).map((c) => [c.campo, c]));
  return campos.map((campo) => (defs.get(campo)?.rotulo || campo));
}

function faixaDoCampo(def) {
  const unidade = def?.unidade ? ` ${def.unidade}` : '';
  if (typeof def?.minimo === 'number' && typeof def?.maximo === 'number') return `de ${formatarQuantidade(def.minimo)} a ${formatarQuantidade(def.maximo)}${unidade}`;
  if (typeof def?.maximo === 'number') return `até ${formatarQuantidade(def.maximo)}${unidade}`;
  if (typeof def?.minimo === 'number') return `a partir de ${formatarQuantidade(def.minimo)}${unidade}`;
  return '';
}

/**
 * Calcula a faixa de custo. Não grava nada e não gasta nada.
 * @param {object} entrada o que a pessoa preencheu (limparEntrada)
 * @param {{modelo: object, composicoes: object, contexto: object, referencias?: object|null, hoje: string, agora: string}} bases
 *   contexto: o contexto de preço que obras.criarObra usaria hoje (tabela do mês e padrão escolhido)
 * @returns {{ok: false, motivo: 'sem-modelo'|'nao-lido'|'faltou'|'fora-da-faixa'|'sem-preco', texto: string, campos: string[]}
 *   | {ok: true, tipo: string, nomeDoTipo: string, parametros: object, presumido: string[], area: number|null,
 *      total: number, faixa: {minimo: number, maximo: number}, porM2: number|null, avisos: object[],
 *      avisoDoCusto: object|null, detalhes: string[], linha: string}}
 *   total, faixa e porM2 em centavos inteiros; porM2 arredondado em R$ 1.
 */
export function calcularFaixa(entrada, bases) {
  const modelo = bases && bases.modelo;
  if (!ehObjeto(modelo) || !Array.isArray(modelo.campos)) return { ok: false, motivo: 'sem-modelo', texto: 'Escolha o tipo de obra.', campos: [] };
  const { parametros, presumidos } = parametrosDaCalculadora(entrada, modelo);
  const conferido = completar(parametros, modelo);
  if (conferido.naoLido.length) {
    return { ok: false, motivo: 'nao-lido', texto: `Não deu para ler o número em: ${nomesDosCampos(conferido.naoLido, modelo).join(', ')}. Use só algarismos, como 8 ou 12,5.`, campos: conferido.naoLido };
  }
  if (conferido.faltou.length) {
    return { ok: false, motivo: 'faltou', texto: `Falta informar: ${nomesDosCampos(conferido.faltou, modelo).join(', ')}.`, campos: conferido.faltou };
  }
  if (conferido.ajustado.length) {
    const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
    const partes = conferido.ajustado.map((campo) => {
      const def = defs.get(campo) || { rotulo: campo };
      const faixa = faixaDoCampo(def);
      return faixa ? `${def.rotulo}: o app aceita ${faixa}` : def.rotulo;
    });
    return { ok: false, motivo: 'fora-da-faixa', texto: `${partes.join('. ')}.`, campos: conferido.ajustado };
  }
  let n = 0;
  let estimativa;
  try {
    estimativa = estimar(conferido.parametros, {
      composicoes: bases.composicoes, modelo, novoId: () => `calculadora${(n += 1)}`, hoje: bases.hoje, agora: bases.agora, obra: 'calculadora', contexto: bases.contexto,
    });
  } catch {
    return { ok: false, motivo: 'faltou', texto: 'Falta informar as medidas.', campos: [] };
  }
  const orcamento = orcamentoDaObra(estimativa.itens, bases.contexto);
  if (!(orcamento.total > 0)) return { ok: false, motivo: 'sem-preco', texto: 'Sem preço de referência para este tipo de obra agora.', campos: [] };
  const faixa = {
    minimo: Math.max(0, Math.floor(orcamento.minimo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA),
    maximo: Math.ceil(orcamento.maximo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA,
  };
  const area = typeof estimativa.area === 'number' && estimativa.area > 0 ? estimativa.area : null;
  const porM2 = area ? Math.round(orcamento.total / area / 100) * 100 : null;
  const referencias = ehObjeto(bases.referencias) ? bases.referencias : null;
  // As medidas que não são área (o comprimento e a altura do muro, as pessoas da fossa), para o resumo.
  const forma = formaDoModelo(modelo);
  const detalhes = (forma ? forma.campos : [])
    .filter((def) => typeof conferido.parametros[def.campo] === 'number' && def.campo !== 'area' && def.campo !== (forma.lados && forma.lados.area))
    .map((def) => `${def.rotulo.toLocaleLowerCase('pt-BR')} ${formatarQuantidade(conferido.parametros[def.campo])}${def.unidade ? ` ${def.unidade}` : ''}`);
  return {
    ok: true,
    tipo: modelo.tipo,
    nomeDoTipo: String(modelo.nome || modelo.tipo),
    parametros: conferido.parametros,
    presumido: [...new Set([...conferido.presumido, ...presumidos])],
    area,
    total: orcamento.total,
    faixa,
    porM2,
    avisos: avisosDasMedidas(parametros, modelo),
    avisoDoCusto: referencias ? avisoDoCusto({ tipo: modelo.tipo, padrao: conferido.parametros.padrao, total: orcamento.total, parametros: conferido.parametros }, referencias) : null,
    detalhes,
    linha: LINHA_DA_ESTIMATIVA,
  };
}

/** Nome do padrão na calculadora ("Simples", "Médio", "Alto"). */
export function nomeDoPadrao(padrao) {
  return (PADROES_DA_CALCULADORA.find((p) => p.valor === padrao) || PADROES_DA_CALCULADORA[1]).rotulo;
}

/**
 * O resumo curto do resultado, para mandar no WhatsApp: tipo, área, quartos, padrão, faixa e o nome do app.
 * Só isso: sem nome de pessoa, sem endereço, sem obra gravada.
 * @param {object} r resultado ok de calcularFaixa
 * @param {string} nomeDoApp js/marca.js
 * @returns {string}
 */
export function resumoParaMandar(r, nomeDoApp) {
  if (!r || !r.ok) return '';
  const p = r.parametros || {};
  const partes = [r.nomeDoTipo];
  if (r.area) partes.push(`${formatarQuantidade(r.area, 1)} m²`);
  for (const d of Array.isArray(r.detalhes) ? r.detalhes : []) partes.push(d);
  if (typeof p.quartos === 'number') partes.push(`${p.quartos} ${p.quartos === 1 ? 'quarto' : 'quartos'}`);
  if (typeof p.banheiros === 'number') partes.push(`${p.banheiros} ${p.banheiros === 1 ? 'banheiro' : 'banheiros'}`);
  partes.push(`padrão ${nomeDoPadrao(p.padrao).toLocaleLowerCase('pt-BR')}`);
  return [
    `Quanto custa a obra: ${partes.join(', ')}.`,
    `Fica entre ${formatarReais(r.faixa.minimo)} e ${formatarReais(r.faixa.maximo)}.`,
    r.linha,
    `Calculado no ${String(nomeDoApp || '').trim()}.`,
  ].join('\n');
}

/**
 * O "entendido" para a tela de conferência (obras.lerEntendido): o mesmo formato que a IA devolve, então a conferência
 * mostra os mesmos números, com a mesma validação, e a obra nasce do mesmo jeito (obras.criarObra).
 * @param {object} entrada
 * @param {object} modelo
 * @returns {object}
 */
export function entendidoDaCalculadora(entrada, modelo) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  const { parametros } = parametrosDaCalculadora(e, modelo);
  const entendido = { tipo: modelo && modelo.tipo, padrao: e.padrao };
  if (!forma) return entendido;
  const medidas = modelo.medidas || {};
  const numero = (campo) => (typeof parametros[campo] === 'number' ? parametros[campo] : undefined);
  const daConstrucao = forma.lados && ehObjeto(medidas.construcao) && medidas.construcao.largura === forma.lados.largura;
  if (forma.lados) {
    const bloco = {};
    if (e.soArea) bloco.area = numero(forma.lados.area);
    else {
      bloco.largura = numero(forma.lados.largura);
      bloco.comprimento = numero(forma.lados.comprimento);
    }
    if (daConstrucao) {
      if (forma.andares && numero(forma.andares.campo) !== undefined) bloco.andares = numero(forma.andares.campo);
      const limpo = Object.fromEntries(Object.entries(bloco).filter(([, v]) => v !== undefined));
      if (Object.keys(limpo).length) entendido.construcao = limpo;
    } else {
      for (const [parte, campo] of [['largura', forma.lados.largura], ['comprimento', forma.lados.comprimento], ['area', forma.lados.area]]) {
        if (bloco[parte] !== undefined) entendido[campo] = bloco[parte];
      }
    }
  }
  for (const def of [...forma.campos, forma.quartos, forma.banheiros]) {
    if (def && numero(def.campo) !== undefined) entendido[def.campo] = numero(def.campo);
  }
  if (forma.andares && !daConstrucao && numero(forma.andares.campo) !== undefined) entendido[forma.andares.campo] = numero(forma.andares.campo);
  if (forma.terreno && e.comTerreno) {
    const l = numero(forma.terreno.largura);
    const c = numero(forma.terreno.comprimento);
    if (l !== undefined || c !== undefined) entendido.terreno = Object.fromEntries(Object.entries({ largura: l, comprimento: c }).filter(([, v]) => v !== undefined));
    if (forma.perimetro && numero(forma.perimetro) !== undefined) entendido[forma.perimetro] = numero(forma.perimetro);
  }
  for (const x of extrasDoModelo(e, modelo)) if (entendido[x.campo] === undefined) entendido[x.campo] = x.valor;
  return entendido;
}

/** Frase curta que acompanha a obra criada pela calculadora (vai no rascunho como a "frase"). */
export function fraseDaCalculadora(entrada, modelo) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  if (!forma) return '';
  const partes = [String(modelo.nome || modelo.tipo)];
  const area = areaNaHora(e, modelo);
  if (area) partes.push(`${formatarQuantidade(area, 1)} m²`);
  for (const def of forma.campos) {
    const v = numeroLido(e.valores[def.campo]);
    if (v) partes.push(`${def.rotulo.toLocaleLowerCase('pt-BR')} ${formatarQuantidade(v)}${def.unidade ? ` ${def.unidade}` : ''}`);
  }
  for (const [def, um, varios] of [[forma.quartos, 'quarto', 'quartos'], [forma.banheiros, 'banheiro', 'banheiros'], [forma.andares, 'andar', 'andares']]) {
    const v = def ? numeroLido(e.valores[def.campo]) : null;
    if (v) partes.push(`${v} ${v === 1 ? um : varios}`);
  }
  partes.push(`padrão ${nomeDoPadrao(e.padrao).toLocaleLowerCase('pt-BR')}`);
  return `${partes.join(', ')} (calculadora)`;
}

/**
 * Preenche a calculadora com a leitura da frase da barra (estimador.interpretar ou a IA, já conferida por
 * obras.lerFrase / obras.lerEntendido). Não grava nada.
 * @param {{tipo: string|null, modelo: object|null, lido: {entendido: object}}} leitura
 * @param {object} [anterior] a entrada de agora (o padrão e o que não veio na frase ficam)
 * @returns {object|null} a entrada nova, ou null quando a leitura não tem tipo com modelo
 */
export function entradaDaLeitura(leitura, anterior = {}) {
  if (!leitura || !leitura.modelo || !leitura.tipo) return null;
  const modelo = leitura.modelo;
  const forma = formaDoModelo(modelo);
  const e = limparEntrada(anterior);
  const lido = ehObjeto(leitura.lido) && ehObjeto(leitura.lido.entendido) ? leitura.lido.entendido : {};
  const valores = {};
  const extras = {};
  const noFormulario = camposDoFormulario(forma);
  const defs = new Map((modelo.campos || []).filter(ehObjeto).map((c) => [c.campo, c]));
  const texto = (v) => (typeof v === 'number' && Number.isFinite(v) ? formatarQuantidade(v) : '');
  for (const [campo, v] of Object.entries(lido)) {
    if (noFormulario.has(campo)) {
      if (typeof v === 'number') valores[campo] = texto(v);
    } else if (defs.has(campo) && (typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)))) extras[campo] = v;
  }
  let soArea = false;
  if (forma && forma.lados) {
    const temLados = valores[forma.lados.largura] && valores[forma.lados.comprimento];
    soArea = !temLados && Boolean(valores[forma.lados.area]);
  }
  const comTerreno = Boolean(forma && forma.terreno && (valores[forma.terreno.largura] || valores[forma.terreno.comprimento]));
  const padrao = PADROES.includes(lido.padrao) ? lido.padrao : e.padrao;
  return limparEntrada({ tipo: leitura.tipo, soArea, comTerreno, padrao, valores, extras });
}
