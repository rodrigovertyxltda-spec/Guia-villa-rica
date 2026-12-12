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
// - "campos": os campos que a conta do modelo precisa e as medidas em metros sem valor opcional, como no muro;
// - quartos, banheiros e andares com − e +, só quando o modelo tem a construção (casa e sobrado);
// - o terreno: na casa e no sobrado, sempre à vista, com o resto do terreno (decisão do dono, 06/12/2026); nos outros
//   tipos com o bloco do terreno (o muro), "Tenho a medida do terreno". Ele liga o aviso "não cabe".
// O que a frase da barra disse e o formulário não mostra (suítes, vagas, varanda...) fica em `extras` e entra na
// conta, para a faixa conter o orçamento da obra criada a partir da mesma frase.
// As escolhas do "Detalhar a obra" ficam em `detalhes` ({ versao, respostas }) e entram na conta pela mesma regra da
// obra criada (js/nucleo/detalhes.js, com o banco dados/detalhes.json em bases.detalhes): mesma obra e mesmas
// respostas dão o mesmo preço aqui e na obra.

import { completar, avisosDasMedidas, alertasDoModelo, estimar, montarLivre, detalhesGuardaveis } from './estimador.js';
import { orcamentoDaObra, valorDoItem, FATOR_MINIMO, FATOR_MAXIMO } from './orcamento.js';
import { estimarComEscolhas, orcamentoComEscolhas } from './detalhes.js';
import { custo as custoEmTijolos, contaUsoNoPlano } from './tijolos.js';
import { avisoDoCusto } from './referencias.js';
import { orcamentoComReferencia } from './orcamento-referencia.js';
import { ufValida } from './precos-oficiais.js';
import { lerQuantidade, formatarQuantidade, formatarReais } from './dinheiro.js';
import { PADROES } from './modelo.js';

/** Os atalhos de tipo, na ordem da tela. O tipo de cada um precisa existir nos modelos (senão o atalho some). */
// Ordem pedida pelo dono (06/12/2026): Casa, Sobrado, Piscina, Área gourmet, Reforma, Muro, Outra. Prédio, Apartamento
// e Chalé (pedido do dono, 12/12/2026: "adiciona prédios, apartamentos, edifícios, chalés") vêm logo depois do Sobrado.
export const ATALHOS_DE_TIPO = Object.freeze([
  Object.freeze({ chave: 'casa', rotulo: 'Casa', tipo: 'casa-terrea' }),
  Object.freeze({ chave: 'sobrado', rotulo: 'Sobrado', tipo: 'sobrado' }),
  Object.freeze({ chave: 'predio', rotulo: 'Prédio', tipo: 'predio' }),
  // Apartamento: a reforma e o acabamento do apartamento novo (os modelos "apartamento-…"), escolhidos depois.
  Object.freeze({ chave: 'apartamento', rotulo: 'Apartamento', prefixo: 'apartamento-' }),
  Object.freeze({ chave: 'chale', rotulo: 'Chalé', tipo: 'chale' }),
  Object.freeze({ chave: 'piscina', rotulo: 'Piscina', tipo: 'piscina' }),
  Object.freeze({ chave: 'gourmet', rotulo: 'Área gourmet', tipo: 'area-gourmet' }),
  // Reforma: os modelos cujo tipo começa com "reforma-" (banheiro, cozinha…), escolhidos depois.
  Object.freeze({ chave: 'reforma', rotulo: 'Reforma', prefixo: 'reforma-' }),
  Object.freeze({ chave: 'muro', rotulo: 'Muro', tipo: 'muro' }),
  // Serralheria (portão, grade, guarda-corpo, cobertura metálica, mezanino, escada, alambrado) e as esquadrias (janelas
  // e portas): pedido do dono, 12/12/2026. Cada um escolhe a peça depois.
  Object.freeze({ chave: 'serralheria', rotulo: 'Serralheria', prefixo: 'serralheria-' }),
  Object.freeze({ chave: 'esquadria', rotulo: 'Janela e porta', prefixo: 'esquadria-' }),
  // Vidraceiro (box, espelho, sacada, vidro sob medida): pedido do dono, 12/12/2026.
  Object.freeze({ chave: 'vidro', rotulo: 'Vidro', prefixo: 'vidro-' }),
  // Serviço avulso (pedido do dono, 12/12/2026): só o serviço do eletricista ou do encanador, sem a casa inteira. Os
  // modelos cujo tipo começa com "eletricista-" ou "encanador-"; o encanador também abre a fossa (`tambem`).
  Object.freeze({ chave: 'eletricista', rotulo: 'Eletricista', prefixo: 'eletricista-' }),
  Object.freeze({ chave: 'encanador', rotulo: 'Encanador', prefixo: 'encanador-', tambem: Object.freeze(['fossa']) }),
  // Outra: os modelos de dados/modelos que nenhum outro atalho abre (galpão, garagem, cerca…), pelo nome. Tocar nela
  // troca o tipo (conferência do Painel da obra, 06/12/2026: com todos os modelos, o toque não mudava nada).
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
  const doAtalho = (a, m) => (a.tipo ? m.tipo === a.tipo
    : (Boolean(a.prefixo) && m.tipo.startsWith(a.prefixo)) || (Array.isArray(a.tambem) && a.tambem.includes(m.tipo)));
  const saida = [];
  for (const a of ATALHOS_DE_TIPO) {
    let tipos;
    if (a.tipo || a.prefixo) tipos = lista.filter((m) => doAtalho(a, m)).sort(porNome);
    else tipos = lista.filter((m) => !ATALHOS_DE_TIPO.some((x) => doAtalho(x, m))).sort(porNome);
    if (tipos.length) saida.push({ chave: a.chave, rotulo: a.rotulo, tipos: tipos.map((m) => ({ tipo: m.tipo, nome: String(m.nome || m.tipo) })) });
  }
  return saida;
}

/** O atalho de um tipo (o único que o contém). */
export function atalhoDoTipo(tipo, modelos) {
  return atalhosDeTipo(modelos).find((a) => a.tipos.some((t) => t.tipo === tipo)) || null;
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
    && (def.obrigatorio === true || def.naCalculadora === true || (!lados && def.tipo === 'numero' && def.unidade === 'm' && def.campo !== 'peDireito')));
  return {
    tipo: modelo.tipo, lados, campos, quartos, banheiros, andares, terreno,
    perimetro: typeof medidas.perimetro === 'string' && defs.has(medidas.perimetro) ? medidas.perimetro : null,
    // A construção e o terreno no mesmo modelo (casa, sobrado, área gourmet, garagem, galpão, ampliação): o terreno e
    // a construção ficam à vista (decisão do dono, 06/12/2026).
    casa: daCasa && Boolean(terreno),
    // Só a moradia (casa e sobrado: o modelo tem a área por quarto) pode virar área de lazer no resto do terreno e se
    // chama "Casa" na tela; a área gourmet, a garagem e o galpão têm o nome deles.
    moradia: daCasa && Boolean(terreno) && ehObjeto(modelo.areaPorQuarto),
    terrenoArea: t && typeof t.area === 'string' && defs.has(t.area) ? t.area : null,
  };
}

// O artigo de cada tipo com a construção e o terreno, para "Criar a obra da área gourmet" e "Falta a medida do
// galpão". Tipo novo sem artigo aqui: "Criar a obra e ver o orçamento" e "Falta a medida da obra".
const ARTIGO_DO_TIPO = Object.freeze({ 'area-gourmet': 'a', garagem: 'a', galpao: 'o', ampliacao: 'a', predio: 'o', chale: 'o',
  'serralheria-portao': 'o', 'serralheria-grade': 'a', 'serralheria-cobertura': 'a', 'serralheria-mezanino': 'o', 'serralheria-escada': 'a',
  'serralheria-alambrado': 'o', 'vidro-box': 'o', 'vidro-espelho': 'o', 'vidro-sacada': 'o', 'vidro-sob-medida': 'o' });

/**
 * O nome da construção na tela: "Casa" na casa e no sobrado; nos outros tipos com o bloco da construção, o nome do
 * tipo ("Área gourmet", "Galpão"). `de` vai no meio da frase ("da casa", "da área gourmet", "do galpão"; "da obra"
 * quando o tipo não tem artigo conhecido) e `criar` é o rótulo do botão de criar.
 * @param {object} modelo
 * @returns {{nome: string, de: string, criar: string}}
 */
export function nomeDaConstrucao(modelo) {
  const forma = formaDoModelo(modelo);
  if (!forma || !forma.casa || forma.moradia) return { nome: 'Casa', de: 'da casa', criar: forma && forma.casa ? 'Criar a obra da casa' : 'Criar a obra e ver o orçamento' };
  const nome = String(modelo.nome || modelo.tipo).slice(0, 60);
  const artigo = ARTIGO_DO_TIPO[modelo.tipo];
  if (!artigo) return { nome, de: 'da obra', criar: 'Criar a obra e ver o orçamento' };
  const de = `d${artigo} ${nome.toLocaleLowerCase('pt-BR')}`;
  return { nome, de, criar: `Criar a obra ${de}` };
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
 * @param {unknown} entrada { tipo, soArea, comTerreno, padrao, valores: { <campo do modelo>: texto }, extras?, detalhes? }
 *   Casa e sobrado também: fundoDiferente (o fundo do terreno é diferente da frente: valores.terrenoFundo),
 *   terrenoSoArea (só a área do terreno: valores.terrenoArea) e lazer (o resto do terreno; veja limparLazer).
 *   detalhes: as escolhas do "Detalhar a obra", { versao, respostas: { idDaPergunta: idDaOpcao | 'pulou' } }
 *   maoDeObra: a frase perguntou o custo da mão de obra (o resultado mostra a parte dela)
 * @returns {{tipo: string, soArea: boolean, comTerreno: boolean, padrao: string, valores: Record<string, string>,
 *   fundoDiferente?: true, terrenoSoArea?: true, maoDeObra?: true, lazer?: object, extras?: object,
 *   detalhes?: {versao: number, respostas: Record<string, string>}}}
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
  if (e.fundoDiferente === true) limpa.fundoDiferente = true;
  if (e.terrenoSoArea === true) limpa.terrenoSoArea = true;
  // A frase da barra perguntou da mão de obra ("quanto cobrar de mão de obra num banheiro de 4 m²"): o resultado mostra
  // a parte dela (achado da conferência da junção A2, 07/12/2026).
  if (e.maoDeObra === true) limpa.maoDeObra = true;
  const lazer = limparLazer(e.lazer);
  if (lazer) limpa.lazer = lazer;
  const detalhes = detalhesGuardaveis(e.detalhes);
  if (detalhes) limpa.detalhes = detalhes;
  // O que já existe (js/nucleo/imovel-e-area.js, limparDoImovel): a resposta de "A casa já existe?" e "Sei só a área".
  if (e.casaExiste === true || e.casaExiste === false) limpa.casaExiste = e.casaExiste;
  if (e.imovelSoArea === true) limpa.imovelSoArea = true;
  // O caminho "Só uma área" (junção do MVP, etapa B): a obra é só a área; a casa que já existe fica fora da conta.
  if (e.soUmaArea === true) limpa.soUmaArea = true;
  return limpa;
}

/**
 * A medida da foto ("Usar na calculadora", js/telas/fotos/medir.js) no campo certo da calculadora (junção do MVP,
 * etapa B): a área (m²) vai para o campo da área (com "Só sei a área"); o comprimento (m), para o primeiro lado vazio
 * da construção (largura, depois comprimento) ou, nos tipos sem lados (o muro), para o primeiro campo em metros vazio
 * (senão, o primeiro). Tipo sem campo que receba a medida: null (a calculadora diz que não coube).
 * @param {object} entrada limparEntrada
 * @param {object} modelo o modelo do tipo da calculadora
 * @param {{tipo: 'area'|'comprimento', valor: number}} medida
 * @returns {{entrada: object, campo: string, rotulo: string, texto: string}|null}
 */
export function entradaComMedidaDaFoto(entrada, modelo, medida) {
  const forma = formaDoModelo(modelo);
  if (!forma || !ehObjeto(medida) || !['area', 'comprimento'].includes(medida.tipo)) return null;
  if (typeof medida.valor !== 'number' || !Number.isFinite(medida.valor) || medida.valor <= 0) return null;
  const e = limparEntrada(entrada);
  const texto = formatarQuantidade(Math.round(medida.valor * 100) / 100);
  const vazio = (campo) => !(typeof e.valores[campo] === 'string' && e.valores[campo].trim());
  const defs = new Map(modelo.campos.filter(ehObjeto).map((c) => [c.campo, c]));
  let campo = null;
  let soArea = e.soArea;
  // "Só uma área" com a área de lazer (achado da conferência da etapa B): a medida é da área (os campos do terreno, que
  // na tela se chamam "Área de lazer"), nunca da casa que já existe.
  if (e.soUmaArea === true && e.casaExiste === true && forma.moradia && forma.terreno) {
    let terrenoSoArea = e.terrenoSoArea;
    if (medida.tipo === 'area') {
      campo = forma.terrenoArea;
      terrenoSoArea = true;
    } else {
      campo = [forma.terreno.largura, forma.terreno.comprimento].find(vazio) || forma.terreno.largura;
      terrenoSoArea = false;
    }
    if (!campo) return null;
    const rotulos = { [forma.terreno.largura]: 'Área de lazer: largura', [forma.terreno.comprimento]: 'Área de lazer: comprimento', [forma.terrenoArea]: 'Área de lazer' };
    return {
      entrada: limparEntrada({ ...e, terrenoSoArea, valores: { ...e.valores, [campo]: texto } }),
      campo,
      rotulo: rotulos[campo] || 'Área de lazer',
      texto: `${texto} ${medida.tipo === 'area' ? 'm²' : 'm'}`,
    };
  }
  if (medida.tipo === 'area') {
    if (forma.lados) {
      campo = forma.lados.area;
      soArea = true;
    } else {
      const def = forma.campos.find((d) => d.unidade === 'm²');
      campo = def ? def.campo : null;
    }
  } else if (forma.lados) {
    campo = [forma.lados.largura, forma.lados.comprimento].find(vazio) || forma.lados.largura;
    soArea = false;
  } else {
    const emMetros = forma.campos.filter((d) => d.unidade === 'm');
    const def = emMetros.find((d) => vazio(d.campo)) || emMetros[0];
    campo = def ? def.campo : null;
  }
  if (!campo) return null;
  const def = defs.get(campo) || { rotulo: campo };
  return {
    entrada: limparEntrada({ ...e, soArea, valores: { ...e.valores, [campo]: texto } }),
    campo,
    rotulo: String(def.rotulo || campo),
    texto: `${texto} ${medida.tipo === 'area' ? 'm²' : 'm'}`,
  };
}

/** Como a pessoa quer o resto do terreno: não construir agora, sugerir pelo padrão ou escolher ela mesma. */
export const MODOS_DO_LAZER = Object.freeze(['nao', 'sugerir', 'escolher']);

const CHAVE_DE_ITEM = /^[a-z0-9-]{1,40}$/;
const MAXIMO_DE_ITENS_DO_LAZER = 16;

function chavesDeItens(lista) {
  return [...new Set((Array.isArray(lista) ? lista : []).filter((c) => typeof c === 'string' && CHAVE_DE_ITEM.test(c)))].slice(0, MAXIMO_DE_ITENS_DO_LAZER);
}

/**
 * O que a pessoa escolheu para o resto do terreno, limpo. null quando não escolheu nada (vale "Não construir agora":
 * a área de lazer é sob pedido; conferência do Painel da obra, decisão do dono, 06/12/2026).
 * @param {unknown} bruto { modo, escolhidos, tirados, criar }
 *   escolhidos: os itens de "Escolher eu mesmo" (lista vazia: nenhum marcado); tirados: os itens da sugestão que a
 *   pessoa tirou no X; criar: true quando ela marcou "Criar também a área de lazer" (false quando desmarcou).
 * @returns {null|{modo?: string, escolhidos?: string[], tirados?: string[], criar?: boolean}}
 */
export function limparLazer(bruto) {
  if (!ehObjeto(bruto)) return null;
  const l = {};
  if (MODOS_DO_LAZER.includes(bruto.modo)) l.modo = bruto.modo;
  if (Array.isArray(bruto.escolhidos)) l.escolhidos = chavesDeItens(bruto.escolhidos);
  const tirados = chavesDeItens(bruto.tirados);
  if (tirados.length) l.tirados = tirados;
  if (typeof bruto.criar === 'boolean') l.criar = bruto.criar;
  return Object.keys(l).length ? l : null;
}

/**
 * As escolhas do "Detalhar a obra" que a calculadora tem, para irem junto ao criar a obra (obras.criarObra aceita
 * pedido.detalhes). null quando não há escolha.
 * @param {unknown} entrada
 * @returns {{versao: number, respostas: Record<string, string>}|null}
 */
export function detalhesDaCalculadora(entrada) {
  return limparEntrada(entrada).detalhes ?? null;
}

/** Os campos do modelo que o formulário mostra (o resto da frase vai em `extras`). */
function camposDoFormulario(forma) {
  if (!forma) return new Set();
  return new Set([
    ...(forma.lados ? [forma.lados.largura, forma.lados.comprimento, forma.lados.area, forma.lados.andares] : []),
    ...forma.campos.map((d) => d.campo),
    ...[forma.quartos, forma.banheiros, forma.andares].filter(Boolean).map((d) => d.campo),
    ...(forma.terreno ? [forma.terreno.largura, forma.terreno.comprimento] : []),
    ...(forma.casa && forma.terrenoArea ? [forma.terrenoArea] : []),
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
  if (forma.casa && (e.terrenoSoArea || e.fundoDiferente)) {
    // Casa e sobrado: o terreno fica sempre à vista. Só a área: ela vale como a área do terreno. Fundo diferente da
    // frente (trapézio): a largura que vai para o modelo é a média, (frente + fundo) ÷ 2, e a área fica a do trapézio.
    if (e.terrenoSoArea) {
      if (forma.terrenoArea) por(forma.terrenoArea);
    } else {
      por(forma.terreno.largura);
      por(forma.terreno.comprimento);
      const frente = numeroLido(e.valores[forma.terreno.largura]);
      const fundo = numeroLido(e.valores.terrenoFundo);
      if (frente && fundo) parametros[forma.terreno.largura] = Number(((frente + fundo) / 2).toFixed(2));
    }
  } else if (forma.terreno && (e.comTerreno || forma.casa)) {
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
  if (e.detalhes) parametros.detalhes = e.detalhes;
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
  // A mesma conta do estimador (completar): a área sai de lá, nunca daqui. A área à vista é o produto de verdade, sem
  // o corte na faixa do modelo (1000 × 1000 mostra 1.000.000 m², e avisoDaArea diz até onde a conta vai).
  const semCorte = { ...modelo, campos: modelo.campos.map((d) => (d.campo === forma.lados.area ? { ...d, minimo: undefined, maximo: undefined } : d)) };
  const { parametros } = completar({ [forma.lados.largura]: l, [forma.lados.comprimento]: c, ...(forma.andares ? { [forma.andares.campo]: numeroDaTela(e.valores[forma.andares.campo]) } : {}) }, semCorte);
  const area = Number(parametros[forma.lados.area]);
  return Number.isFinite(area) && area > 0 ? area : null;
}

/**
 * A área fora da faixa que a conta aceita: a frase curta que vai ao lado da área à vista. '' quando está na faixa.
 * @param {number|null} area m² (areaNaHora)
 * @param {object} modelo
 * @returns {string}
 */
export function avisoDaArea(area, modelo) {
  const forma = formaDoModelo(modelo);
  if (!forma || !forma.lados || !(Number(area) > 0)) return '';
  const def = (modelo.campos || []).find((d) => d.campo === forma.lados.area);
  if (!def) return '';
  if (typeof def.maximo === 'number' && area > def.maximo) return `a conta vai até ${formatarQuantidade(def.maximo)} m²`;
  if (typeof def.minimo === 'number' && area < def.minimo) return `a conta começa em ${formatarQuantidade(def.minimo)} m²`;
  return '';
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
 * Faltou a área (casa, sobrado, piscina…): a frase com as palavras da tela ("Falta a medida da casa: largura e
 * comprimento.") e o campo da caixa que está na tela (a largura, ou a área em "Sei só a área"). Zero e vazio têm
 * frases diferentes. Casa só com o terreno preenchido: `soTerreno` (a tela pergunta "Essas medidas são da casa?").
 * null quando o que faltou não é a área. (Antes: "Falta informar: Área construída.", um nome que a tela não mostra.)
 */
function faltaDaArea(entrada, modelo, faltou) {
  const forma = formaDoModelo(modelo);
  if (!forma || !forma.lados || !faltou.includes(forma.lados.area)) return null;
  const e = limparEntrada(entrada);
  const de = forma.casa ? nomeDaConstrucao(modelo).de : 'da obra';
  const lido = (campo) => numeroDaTela(e.valores[campo]);
  const zero = (v) => typeof v === 'number' && v <= 0;
  const base = { ok: false, motivo: 'faltou' };
  if (e.soArea) {
    const area = lido(forma.lados.area);
    return { ...base, texto: zero(area) ? `A área ${de} precisa ser maior que zero.` : `Falta a área ${de}, em m².`, campos: [forma.lados.area] };
  }
  const l = lido(forma.lados.largura);
  const c = lido(forma.lados.comprimento);
  if (zero(l) || zero(c)) {
    const campo = zero(l) ? forma.lados.largura : forma.lados.comprimento;
    return { ...base, texto: `${zero(l) ? 'A largura' : 'O comprimento'} ${de} precisa ser maior que zero.`, campos: [campo] };
  }
  if (typeof l === 'number' && l > 0) return { ...base, texto: `Falta o comprimento ${de}.`, campos: [forma.lados.comprimento] };
  if (typeof c === 'number' && c > 0) return { ...base, texto: `Falta a largura ${de}.`, campos: [forma.lados.largura] };
  const comTerreno = Boolean(forma.casa && forma.terreno && numeroLido(e.valores[forma.terreno.largura]) && numeroLido(e.valores[forma.terreno.comprimento]));
  return { ...base, texto: `Falta a medida ${de}: largura e comprimento.`, campos: [forma.lados.largura], ...(comTerreno && !e.terrenoSoArea ? { soTerreno: true } : {}) };
}

/**
 * Calcula a faixa de custo. Não grava nada e não gasta nada.
 * @param {object} entrada o que a pessoa preencheu (limparEntrada), com as escolhas do "Detalhar a obra" em detalhes
 * @param {{modelo: object, composicoes: object, contexto: object, referencias?: object|null, detalhes?: object|null,
 *   hoje: string, agora: string}} bases
 *   contexto: o contexto de preço que obras.criarObra usaria hoje (tabela do mês e padrão escolhido)
 *   detalhes: o banco dados/detalhes.json (bases.detalhes()); só é preciso quando a entrada tem escolhas
 * @returns {{ok: false, motivo: 'sem-modelo'|'nao-lido'|'faltou'|'fora-da-faixa'|'sem-preco'|'sem-banco', texto: string, campos: string[]}
 *   | {ok: true, tipo: string, nomeDoTipo: string, parametros: object, presumido: string[], area: number|null,
 *      total: number, faixa: {minimo: number, maximo: number}, porM2: number|null, avisos: object[],
 *      avisoDoCusto: object|null, detalhes: string[], escolhas: object|null, linha: string}}
 *   total, faixa e porM2 em centavos inteiros; porM2 arredondado em R$ 1. escolhas: { respostas, avisos, pendentes }
 *   do "Detalhar a obra" (null sem escolha); a faixa já tem o topo alargado pelas escolhas (chão fraco, declive...).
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
    const daArea = faltaDaArea(entrada, modelo, conferido.faltou);
    if (daArea) return daArea;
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
  const banco = ehObjeto(bases.detalhes) ? bases.detalhes : null;
  if (conferido.parametros.detalhes && !banco) {
    return { ok: false, motivo: 'sem-banco', texto: 'Não deu para ler as perguntas do "Detalhar a obra". Confira a internet e tente de novo.', campos: [] };
  }
  let n = 0;
  let estimativa;
  try {
    estimativa = estimarComEscolhas(conferido.parametros, {
      composicoes: bases.composicoes, modelo, novoId: () => `calculadora${(n += 1)}`, hoje: bases.hoje, agora: bases.agora, obra: 'calculadora', contexto: bases.contexto,
      detalhes: banco,
    });
  } catch {
    return { ok: false, motivo: 'faltou', texto: 'Falta informar as medidas.', campos: [] };
  }
  // O preço de referência do estado (docs/precos-oficiais.md): com a UF, a mesma conta do Resumo e da aba Orçamento da
  // obra criada (orcamentoComReferencia, com as etapas da estimativa e o padrão); sem ela, o preço de loja de sempre.
  const ref = referenciaDaConta(estimativa, bases);
  const orcamento = ref ? ref.orcamento : orcamentoComEscolhas(estimativa, bases.contexto);
  if (!(orcamento.total > 0)) return { ok: false, motivo: 'sem-preco', texto: 'Sem preço de referência para este tipo de obra agora.', campos: [] };
  const faixa = {
    minimo: Math.max(0, Math.floor(orcamento.minimo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA),
    maximo: Math.ceil(orcamento.maximo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA,
  };
  const area = typeof estimativa.area === 'number' && estimativa.area > 0 ? estimativa.area : null;
  const porM2 = area ? Math.round(orcamento.total / area / 100) * 100 : null;
  const referencias = ehObjeto(bases.referencias) ? bases.referencias : null;
  // As medidas que a conta usou: com as respostas do "Detalhar a obra" (a altura "3,0 m" do muro), as da estimativa,
  // nunca as da calculadora de antes da conversa (achado da conferência das contas, 06/12/2026).
  const usados = ehObjeto(estimativa.parametros) ? estimativa.parametros : conferido.parametros;
  // As medidas que não são área (o comprimento e a altura do muro, as pessoas da fossa), para o resumo.
  const forma = formaDoModelo(modelo);
  const alertas = alertasDoModelo(usados, modelo);
  const detalhes = (forma ? forma.campos : [])
    .filter((def) => typeof usados[def.campo] === 'number' && def.campo !== 'area' && def.campo !== (forma.lados && forma.lados.area))
    .map((def) => `${def.rotulo.toLocaleLowerCase('pt-BR')} ${formatarQuantidade(usados[def.campo])}${def.unidade ? ` ${def.unidade}` : ''}`);
  return {
    ok: true,
    tipo: modelo.tipo,
    nomeDoTipo: String(modelo.nome || modelo.tipo),
    parametros: usados,
    presumido: [...new Set([...conferido.presumido, ...presumidos])],
    area,
    total: orcamento.total,
    faixa,
    // O mínimo e o máximo do orçamento, antes de arredondar (para somar com a área de lazer no "Total").
    bruto: { minimo: orcamento.minimo, maximo: orcamento.maximo },
    // Só a mão de obra, na mesma regra da faixa (achado da conferência da junção A2): null sem mão de obra com preço.
    maoDeObra: faixaDaParte(orcamento.maoDeObra),
    porM2,
    avisos: avisosDasMedidas(parametros, modelo),
    // O que fica fora do total, a cotar (o elevador do prédio, o vidro da fachada...), e a obra que pede projeto e
    // cálculo de profissional (o prédio alto): a tela mostra só a faixa.
    aCotar: [...new Set(alertas.filter((a) => a.aCotar).map((a) => a.aCotar))],
    soFaixa: alertas.some((a) => a.soFaixa === true),
    avisoDoCusto: referencias ? avisoDoCusto({ tipo: modelo.tipo, padrao: usados.padrao, total: orcamento.total, parametros: usados }, referencias) : null,
    detalhes,
    escolhas: estimativa.escolhas
      ? { respostas: estimativa.escolhas.respostas, avisos: estimativa.escolhas.avisos, pendentes: estimativa.escolhas.pendentes }
      : null,
    linha: LINHA_DA_ESTIMATIVA,
    referencia: ref ? resumoDaReferencia(ref, bases.contexto) : null,
    principais: materiaisPrincipais(estimativa.itens, bases.contexto),
  };
}

/**
 * Os materiais que mais pesam no preço (a conta rápida da tela inicial mostra 2 ou 3): os itens de material da
 * estimativa somados pelo código do insumo, na ordem do valor (preço de loja do contexto). Sem preço, fora.
 * @param {object[]} itens os itens da estimativa
 * @param {object} contexto o contexto de preço
 * @param {number} [quantos]
 * @returns {{codigo: string, descricao: string, quantidade: number, unidade: string}[]}
 */
export function materiaisPrincipais(itens, contexto, quantos = 3) {
  const porCodigo = new Map();
  for (const item of Array.isArray(itens) ? itens : []) {
    if (!ehObjeto(item) || item.categoria === 'mao-de-obra' || item.ativo === false || !(Number(item.quantidade) > 0)) continue;
    const { valor } = valorDoItem(item, contexto);
    if (!(valor > 0)) continue;
    const chave = String(item.codigo || item.descricao || '');
    const junto = porCodigo.get(chave) || { codigo: chave, descricao: String(item.descricao || ''), quantidade: 0, unidade: String(item.unidade || ''), valor: 0 };
    junto.quantidade += Number(item.quantidade);
    junto.valor += valor;
    porCodigo.set(chave, junto);
  }
  return [...porCodigo.values()]
    .sort((a, b) => b.valor - a.valor || a.descricao.localeCompare(b.descricao))
    .slice(0, quantos)
    .map(({ codigo, descricao, quantidade, unidade }) => ({ codigo, descricao, quantidade: Math.round(quantidade * 100) / 100, unidade }));
}

/**
 * A conta com o preço de referência do estado (orcamentoComReferencia), ou null sem UF válida.
 * @param {object} estimativa estimarComEscolhas
 * @param {{referencia?: {uf: string, tabelas: unknown[], dePara?: object|null}|null, contexto: object}} bases
 */
function referenciaDaConta(estimativa, bases) {
  const r = bases && ehObjeto(bases.referencia) ? bases.referencia : null;
  const uf = r ? ufValida(r.uf) : null;
  if (!uf) return null;
  return orcamentoComReferencia(estimativa.itens, bases.contexto, estimativa.etapas, uf, {
    tabelas: Array.isArray(r.tabelas) ? r.tabelas : [], dePara: r.dePara ?? null, padrao: estimativa.parametros?.padrao, faixas: estimativa.escolhas?.faixas,
  });
}

/**
 * De onde vem o preço (para a linha embaixo da faixa): o estado, o mês da referência, se ela entrou no total, se está
 * "a conferir na fonte oficial" e as frases de explicacaoDaReferenciaDaObra (a primeira diz a origem e o mês).
 * mesDaLoja: o mês da tabela do preço de loja (o contexto da conta).
 */
function resumoDaReferencia(ref, contexto) {
  return {
    uf: ref.uf,
    mes: ref.mes,
    noTotal: ref.referenciaNoTotal,
    aConferir: ref.aConferir !== false,
    etapas: ref.etapasComReferencia,
    daReferencia: ref.daReferencia,
    lojaDaObraInteira: ref.lojaDaObraInteira,
    mesDaLoja: contexto && typeof contexto.mes === 'string' ? contexto.mes : null,
    frases: Array.isArray(ref.explicacao?.frases) ? [...ref.explicacao.frases] : [],
  };
}

/**
 * Uma parte do orçamento (a mão de obra) na mesma regra da faixa: o valor vezes FATOR_MINIMO e FATOR_MAXIMO,
 * arredondado para fora em R$ 100. null quando a parte não tem valor.
 * @param {number} valor centavos
 * @returns {{minimo: number, maximo: number}|null}
 */
export function faixaDaParte(valor) {
  const v = Number(valor);
  if (!Number.isFinite(v) || v <= 0) return null;
  return {
    minimo: Math.max(0, Math.floor((v * FATOR_MINIMO) / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA),
    maximo: Math.ceil((v * FATOR_MAXIMO) / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA,
  };
}

/**
 * A faixa de custo dos serviços da tela "Por serviços" (o modo livre), de graça e ao vivo, como a calculadora (achado
 * da conferência da junção A2, 07/12/2026: antes a tela não mostrava preço nenhum antes de "Criar obra", que gasta
 * Tijolos do app). A conta é a mesma da obra criada (estimador.montarLivre + orcamento.orcamentoDaObra, com o mesmo
 * contexto de preço de obras.criarObraLivre); a faixa é arredondada para fora como a da calculadora, então o total da
 * obra criada cai dentro dela. Não grava nada e não gasta nada.
 * @param {Array<{servico: string, medida: number}>} linhas os serviços escolhidos, com a medida já lida
 * @param {{composicoes: object, contexto: object, padrao?: string, hoje: string, agora: string}} bases
 * @returns {{ok: false, motivo: 'faltou'|'sem-preco'} | {ok: true, total: number, faixa: {minimo: number, maximo: number},
 *   maoDeObra: {minimo: number, maximo: number}|null, servicos: number, linha: string}}
 */
export function faixaDosServicos(linhas, bases) {
  const servicos = (bases && bases.composicoes && bases.composicoes.servicos) || {};
  const validas = (Array.isArray(linhas) ? linhas : [])
    .filter((l) => l && typeof l.servico === 'string' && Object.hasOwn(servicos, l.servico)
      && typeof l.medida === 'number' && Number.isFinite(l.medida) && l.medida > 0 && l.medida <= 1e6)
    .map((l) => ({ servico: l.servico, medida: l.medida, local: '' }));
  if (!validas.length) return { ok: false, motivo: 'faltou' };
  let n = 0;
  const estimativa = montarLivre(validas, {
    composicoes: bases.composicoes, novoId: () => `servicos${(n += 1)}`, hoje: bases.hoje, agora: bases.agora, obra: 'servicos',
    contexto: bases.contexto, parametros: { padrao: PADROES.includes(bases.padrao) ? bases.padrao : 'medio' },
  });
  const orcamento = orcamentoDaObra(estimativa.itens, bases.contexto);
  if (!(orcamento.total > 0)) return { ok: false, motivo: 'sem-preco' };
  return {
    ok: true,
    total: orcamento.total,
    faixa: {
      minimo: Math.max(0, Math.floor(orcamento.minimo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA),
      maximo: Math.ceil(orcamento.maximo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA,
    },
    maoDeObra: faixaDaParte(orcamento.maoDeObra),
    servicos: validas.length,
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
  if (forma.terreno && (e.comTerreno || forma.casa)) {
    const soArea = forma.casa && e.terrenoSoArea;
    const l = soArea ? undefined : numero(forma.terreno.largura);
    const c = soArea ? undefined : numero(forma.terreno.comprimento);
    const a = soArea && forma.terrenoArea ? numero(forma.terrenoArea) : undefined;
    if (l !== undefined || c !== undefined || a !== undefined) entendido.terreno = Object.fromEntries(Object.entries({ largura: l, comprimento: c, area: a }).filter(([, v]) => v !== undefined));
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
  // Sem "(calculadora)" no fim (revisão 3, achado 23): a origem fica no rascunho (origem: 'calculadora').
  return partes.join(', ');
}

/**
 * Preenche a calculadora com a leitura da frase da barra (estimador.interpretar ou a IA, já conferida por
 * obras.lerFrase / obras.lerEntendido). Não grava nada.
 * @param {{tipo: string|null, modelo: object|null, lido: {entendido: object}}} leitura
 * @param {object} [anterior] a entrada de agora (o padrão e o que não veio na frase ficam)
 * @returns {object|null} a entrada nova, ou null quando a leitura não tem tipo com modelo
 */
export function entradaDaLeitura(leitura, anterior = {}, lazerLido = null) {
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
  const terrenoSoArea = Boolean(forma && forma.casa && forma.terrenoArea && valores[forma.terrenoArea] && !comTerreno);
  if (forma && forma.casa && comTerreno) delete valores[forma.terrenoArea];
  const lazer = forma && forma.moradia ? lazerDaLeitura(lazerLido) : null;
  // "Casa com piscina e churrasqueira" com o terreno: a churrasqueira é da área de lazer (outra obra), não a área
  // gourmet dentro da casa; sem o terreno, fica como antes (dentro da casa).
  if (lazer && (comTerreno || terrenoSoArea) && (lazer.escolhidos || []).some((c) => c === 'area-churrasqueira' || c === 'area-gourmet')) delete extras.gourmet;
  return limparEntrada({ tipo: leitura.tipo, soArea, comTerreno, terrenoSoArea, padrao, valores, extras, ...(lazer ? { lazer } : {}) });
}

/**
 * Os itens de lazer que a frase pediu e que não entram na conta do tipo escolhido ("área de lazer com piscina e
 * churrasqueira" vira a conta da piscina: a churrasqueira fica de fora e a tela diz isso, em vez de sumir com ela;
 * achado da conferência da junção A2, 07/12/2026). Na casa e no sobrado (moradia) o resto do terreno leva todos: nada
 * fica de fora.
 * @param {object|null} modelo o modelo do tipo escolhido
 * @param {{itens?: string[]}|null} lido lerLazerDaFrase
 * @param {object|null} lazer dados/lazer.json
 * @returns {string[]} os nomes dos itens de fora, na ordem da frase
 */
export function lazerForaDaConta(modelo, lido, lazer) {
  if (!ehObjeto(modelo) || !ehObjeto(lido) || !lazerValido(lazer)) return [];
  const forma = formaDoModelo(modelo);
  if (forma && forma.moradia) return [];
  const porChave = new Map(lazer.itens.filter(ehObjeto).map((i) => [i.chave, i]));
  return chavesDeItens(lido.itens)
    .map((c) => porChave.get(c))
    .filter((i) => i && i.modelo !== modelo.tipo && i.chave !== modelo.tipo)
    .map((i) => String(i.nome || i.chave));
}

/** O que a frase disse do resto do terreno (lerLazerDaFrase) no formato da entrada. */
function lazerDaLeitura(lido) {
  if (!ehObjeto(lido)) return null;
  if (lido.nada === true) return { modo: 'nao' };
  const itens = chavesDeItens(lido.itens);
  if (itens.length) return { modo: 'escolher', escolhidos: itens };
  const negados = chavesDeItens(lido.negados);
  if (negados.length) return { modo: 'sugerir', tirados: negados };
  // "quanto custa a área de lazer": a área de lazer sem dizer o quê (falaDaAreaDeLazer) fica pela sugestão do padrão.
  if (lido.geral === true) return { modo: 'sugerir' };
  return null;
}

// "área de lazer", "espaço de lazer", "lazer": a frase fala da área de lazer sem dizer o quê (junção A1, 07/12/2026).
const AREA_DE_LAZER = /(^| )(area|espaco|parte) (de |do )?lazer( |$)|(^| )lazer( |$)/;

/**
 * A frase fala da área de lazer do resto do terreno sem dizer os itens ("quanto custa a área de lazer")? Quem lê os
 * itens é lerLazerDaFrase (a lista fechada); isto só diz que a área de lazer foi citada.
 * @param {string} texto
 * @returns {boolean}
 */
export function falaDaAreaDeLazer(texto) {
  return typeof texto === 'string' && AREA_DE_LAZER.test(textoPlano(texto));
}

// "Só uma área" (junção do MVP, etapa B): a frase pede só uma área de uma casa que já existe ("só a área de lazer",
// "a área aqui de casa", "lazer 6 por 8 no fundo de casa").
const SO_UMA_AREA = / (so|somente|apenas) (a |uma )?(area|parte) | area (aqui )?(de|da|do|no|na|em) (minha |nossa )?casa | (no|na|do|da) (fundo|quintal) (de|da|do) (minha |nossa )?casa | casa ja (existe|esta pronta|pronta) | ja tenho (a )?casa /;
// A casa que já existe com um pedaço da área de lazer ("a área de lazer da minha casa", "minha casa já tá pronta, quero
// a piscina"): as mesmas frases que a barra leva para cá (js/nucleo/intencao.js).
const DA_CASA_QUE_EXISTE = / (da|na|pra|para) (minha|nossa) casa | (da|na) casa (dele|dela|deles|delas) | aqui (de|da|em|na) casa | casa (ja )?(ta|esta|tah) pronta | casa (ja )?(existe|esta de pe|ta de pe) | casa que ja (existe|tenho) /;
const PEDACO_DE_LAZER = / (lazer|piscinas?|gourmet|churrasqueiras?|churrasco|quintal|deck|ducha) /;

/**
 * A frase pede só uma área de uma casa que já existe? Também a área de lazer com o terreno e sem a casa ("área de lazer
 * num terreno de 6 por 8 com piscina e churrasqueira"): o terreno é a área. Regras do app (a IA não decide).
 * @param {string} texto
 * @returns {boolean}
 */
export function falaDeSoUmaArea(texto) {
  if (typeof texto !== 'string') return false;
  const t = textoPlano(texto);
  if (SO_A_CASA.test(t)) return false;
  if (SO_UMA_AREA.test(t) || (DA_CASA_QUE_EXISTE.test(t) && PEDACO_DE_LAZER.test(t))) return true;
  return AREA_DE_LAZER.test(t) && / terreno /.test(t) && !/ (casa|sobrado|quartos?|banheiros?) /.test(t);
}

/**
 * A frase diz que a casa já existe ("minha casa já tá pronta", "a casa já existe", "aqui de casa"), sem dizer qual
 * área: com tipoDaAreaNaFrase, "minha casa já tá pronta, quero fazer o muro" vai para o caminho "Só uma área".
 * @param {string} texto
 * @returns {boolean}
 */
export function falaDaCasaQueExiste(texto) {
  if (typeof texto !== 'string') return false;
  const t = textoPlano(texto);
  return !SO_A_CASA.test(t) && (SO_UMA_AREA.test(t) || DA_CASA_QUE_EXISTE.test(t));
}

/** Os tipos do caminho "Só uma área": a área de lazer (a casa que já existe) e as obras de uma área só. */
export const AREA_DE_LAZER_DO_CAMINHO = 'casa-terrea';

/**
 * A área que a frase pede, pelas palavras dos modelos (dados/modelos/*.json), sem contar a casa que já existe: "a casa
 * já existe, quero fazer só a garagem" é a garagem (a leitura de sempre acha a casa, que vem primeiro). Só os tipos do
 * caminho que não são moradia; a palavra mais longa ganha ("reforma do banheiro" antes de "banheiro"). A área de lazer
 * ("área de lazer com piscina e churrasqueira") fica de fora: a piscina e a churrasqueira são itens dela. null sem área.
 * @param {string} texto
 * @param {object[]} modelos
 * @param {string[]} tiposDaArea os tipos que separam (tiposComImovel)
 * @returns {string|null}
 */
export function tipoDaAreaNaFrase(texto, modelos, tiposDaArea = []) {
  if (typeof texto !== 'string' || falaDaAreaDeLazer(texto)) return null;
  const t = textoPlano(texto);
  let achado = null;
  for (const m of Array.isArray(modelos) ? modelos : []) {
    if (!ehObjeto(m) || !tiposDaArea.includes(m.tipo)) continue;
    const forma = formaDoModelo(m);
    if (forma && forma.moradia) continue;
    for (const palavra of Array.isArray(m.palavras) ? m.palavras : []) {
      const p = textoPlano(palavra);
      if (p.trim() && t.includes(p) && (!achado || p.length > achado.tamanho)) achado = { tipo: m.tipo, tamanho: p.length };
    }
  }
  return achado ? achado.tipo : null;
}

/**
 * A entrada no caminho "Só uma área" com o tipo dado: a casa já existe (casaExiste) e fica fora da conta (soUmaArea);
 * a área de lazer começa em "Sugerir pelo padrão" (aqui ela é a obra, então "Não construir agora" não vale).
 * @param {object|null} base a entrada de agora (as medidas e o padrão ficam)
 * @param {string} tipo
 * @returns {object} limparEntrada
 */
export function entradaDoCaminho(base, tipo) {
  const e = limparEntrada({ ...(ehObjeto(base) ? base : {}), tipo, soUmaArea: true, casaExiste: true });
  const semModo = !e.lazer || !e.lazer.modo || e.lazer.modo === 'nao';
  return tipo === AREA_DE_LAZER_DO_CAMINHO && semModo ? limparEntrada({ ...e, lazer: { ...(e.lazer || {}), modo: 'sugerir' } }) : e;
}

/**
 * A medida que a leitura da barra deixou fora dos campos: a dúvida "terreno ou construção?" ("lazer 6 por 8") ou o
 * terreno de um tipo sem o bloco do terreno ("área de lazer num terreno de 6 por 8 com piscina": a leitura acha a
 * piscina, e o 6 por 8 fica em doTerreno). null sem medida.
 * @param {object|null} lido a leitura (obras.lerFrase(...).lido)
 * @returns {{largura: number, comprimento: number}|{area: number}|null}
 */
export function medidaDaLeituraParaArea(lido) {
  if (!ehObjeto(lido)) return null;
  const ok = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
  const duvida = (Array.isArray(lido.duvidas) ? lido.duvidas : []).find((d) => ehObjeto(d) && d.campo === 'terrenoOuConstrucao');
  if (duvida && ok(duvida.largura) && ok(duvida.comprimento)) return { largura: duvida.largura, comprimento: duvida.comprimento };
  if (duvida && ok(duvida.area)) return { area: duvida.area };
  const doTerreno = (Array.isArray(lido.doTerreno) ? lido.doTerreno : []).filter(ok);
  if (doTerreno.length >= 2) return { largura: doTerreno[0], comprimento: doTerreno[1] };
  if (doTerreno.length === 1) return { area: doTerreno[0] };
  return null;
}

/**
 * A entrada da calculadora no caminho "Só uma área", a partir do que a barra leu (entradaDaLeitura) e da área de lazer
 * da frase (lerLazerDaFrase). A casa já existe (casaExiste) e fica fora da conta (soUmaArea). Na área de lazer, a medida
 * que a frase deu é a da área (o terreno da obra): "num terreno de 6 por 8" fica no terreno; "lazer 6 por 8" (sem
 * terreno) também vai para o terreno; a medida da casa que já existe é opcional. Nos outros tipos (garagem, muro,
 * calçada, reforma...), as medidas ficam como a barra leu.
 * @param {object|null} lida entradaDaLeitura (ou null, quando a barra não achou tipo)
 * @param {object} anterior a entrada de agora (o padrão fica)
 * @param {object|null} lazerLido lerLazerDaFrase
 * @param {object[]} modelos
 * @param {string[]} [tiposDaArea] os tipos que separam (tiposComImovel); sem a lista, só a área de lazer
 * @param {{daAreaDeLazer?: boolean, medida?: {largura?: number, comprimento?: number, area?: number}|null}} [o]
 *   daAreaDeLazer: a frase fala da área de lazer (falaDaAreaDeLazer): "com piscina e churrasqueira" são itens dela, não
 *   a obra da piscina; medida: a medida que a leitura deixou fora dos campos (medidaDaLeituraParaArea)
 * @returns {object|null}
 */
export function entradaDeSoUmaArea(lida, anterior, lazerLido, modelos, tiposDaArea = [], o = {}) {
  const lista = Array.isArray(modelos) ? modelos : [];
  const antes = limparEntrada(anterior);
  const nova = ehObjeto(lida) ? limparEntrada(lida) : null;
  const doTipo = nova ? lista.find((m) => m.tipo === nova.tipo) : null;
  const forma = formaDoModelo(doTipo);
  const padrao = nova && nova.padrao ? nova.padrao : antes.padrao;
  const opcoes = ehObjeto(o) ? o : {};
  // Garagem, muro, calçada, reforma...: o tipo lido, com a casa que já existe fora da conta.
  if (doTipo && !(forma && forma.moradia) && tiposDaArea.includes(doTipo.tipo) && opcoes.daAreaDeLazer !== true) {
    return limparEntrada({ ...nova, padrao, soUmaArea: true, casaExiste: true });
  }
  const modelo = lista.find((m) => m.tipo === AREA_DE_LAZER_DO_CAMINHO);
  const f = formaDoModelo(modelo);
  if (!modelo || !f || !f.terreno || !f.lados) return null;
  const v = nova && nova.tipo === modelo.tipo ? nova.valores : {};
  const tem = (campo) => typeof v[campo] === 'string' && v[campo].trim() !== '';
  const valores = {};
  let terrenoSoArea = false;
  if (tem(f.terreno.largura) || tem(f.terreno.comprimento)) {
    valores[f.terreno.largura] = v[f.terreno.largura] || '';
    valores[f.terreno.comprimento] = v[f.terreno.comprimento] || '';
  } else if (f.terrenoArea && tem(f.terrenoArea)) {
    valores[f.terrenoArea] = v[f.terrenoArea];
    terrenoSoArea = true;
  } else if (tem(f.lados.largura) || tem(f.lados.comprimento)) {
    // "lazer 6 por 8 no fundo de casa": a medida é a da área de lazer, não a de uma casa nova.
    valores[f.terreno.largura] = v[f.lados.largura] || '';
    valores[f.terreno.comprimento] = v[f.lados.comprimento] || '';
  } else if (f.terrenoArea && tem(f.lados.area)) {
    valores[f.terrenoArea] = v[f.lados.area];
    terrenoSoArea = true;
  } else if (ehObjeto(opcoes.medida)) {
    // A medida que a leitura deixou fora dos campos ("6 x 8 é o terreno ou a construção?", "num terreno de 6 por 8"
    // na conta da piscina): no caminho "Só uma área", é a medida da área de lazer.
    const { largura, comprimento, area } = opcoes.medida;
    const ok = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
    if (ok(largura) && ok(comprimento)) {
      valores[f.terreno.largura] = formatarQuantidade(largura);
      valores[f.terreno.comprimento] = formatarQuantidade(comprimento);
    } else if (f.terrenoArea && ok(area)) {
      valores[f.terrenoArea] = formatarQuantidade(area);
      terrenoSoArea = true;
    }
  }
  const doLazer = lazerDaLeitura(lazerLido);
  const lazerDaArea = doLazer && doLazer.modo !== 'nao' ? doLazer : { modo: 'sugerir' };
  return limparEntrada({
    tipo: modelo.tipo, padrao, valores, lazer: lazerDaArea, soUmaArea: true, casaExiste: true,
    ...(terrenoSoArea ? { terrenoSoArea: true } : {}),
  });
}

/**
 * A frase fala só do resto do terreno ("só a casa, sem área de lazer", "casa com piscina" sem medida nenhuma): o tipo
 * é o de agora e a frase não traz medida nem contador. Aí a casa fica como está e só a área de lazer muda
 * (entradaDoLazerLido), em vez de a calculadora começar de novo.
 * @param {object|null} nova entradaDaLeitura
 * @param {object} anterior a entrada de agora
 * @param {object|null} lazerLido lerLazerDaFrase
 * @returns {boolean}
 */
export function falaSoDoLazer(nova, anterior, lazerLido) {
  if (!ehObjeto(nova) || !ehObjeto(lazerLido)) return false;
  const fala = chavesDeItens(lazerLido.itens).length > 0 || chavesDeItens(lazerLido.negados).length > 0 || lazerLido.nada === true || lazerLido.geral === true;
  if (!fala || nova.tipo !== limparEntrada(anterior).tipo) return false;
  return !Object.values(ehObjeto(nova.valores) ? nova.valores : {}).some((v) => String(v ?? '').trim() !== '');
}

/**
 * A calculadora com só o resto do terreno vindo da barra ("quero um jardim e uma ducha"): a casa continua como está
 * (Casa, quando o tipo de agora não é casa nem sobrado) e os itens ficam marcados em "Escolher eu mesmo".
 * @param {object} anterior a entrada de agora
 * @param {object} lazerLido lerLazerDaFrase
 * @param {object[]} modelos
 * @returns {object|null} a entrada nova, ou null quando a frase não fala de área de lazer
 */
export function entradaDoLazerLido(anterior, lazerLido, modelos) {
  const lazer = lazerDaLeitura(lazerLido);
  if (!lazer) return null;
  const e = limparEntrada(anterior);
  const lista = Array.isArray(modelos) ? modelos : [];
  const atual = lista.find((m) => m.tipo === e.tipo);
  const forma = formaDoModelo(atual);
  if (forma && forma.moradia) return limparEntrada({ ...e, lazer });
  const casa = lista.find((m) => m.tipo === 'casa-terrea');
  if (!casa) return null;
  return limparEntrada({ tipo: casa.tipo, padrao: e.padrao, valores: {}, lazer });
}

// ───────────────────────── o terreno e o resto dele (decisão do dono, 06/12/2026) ─────────────────────────
// "O que fazer com o resto do terreno?": a área de lazer sai de dados/lazer.json (itens, tamanhos, área livre mínima e
// prioridade por padrão), nunca de uma sugestão da IA. O tamanho de cada item é o maior da faixa do padrão que cabe no
// fundo do terreno (depois da casa), deixando livre a folga de circulação (referência de conforto, não regra). Quando
// não cabe tudo, o de menor prioridade sai primeiro. O custo de cada item sai do modelo dele (dados/modelos ou os
// modelos de dados/lazer.json), pelo mesmo estimador; as etapas viram linhas "serviço, medida, local" e o total é o de
// montarLivre com essas linhas: as mesmas que criam a obra da área de lazer (obras.criarObraLivreNaCasa). Assim a
// faixa mostrada contém o orçamento da obra criada.

/** A linha embaixo do desenho do terreno. */
export const TEXTO_DO_CROQUI = 'Estudo de ocupação do terreno feito pelo app. Não é projeto.';
/** "Não construir agora": a linha no lugar da área de lazer. */
export const TEXTO_SEM_LAZER = 'Quando quiser, calcule a área de lazer aqui mesmo.';
/** O nome da obra da área de lazer criada na mesma casa. */
export const NOME_DA_OBRA_DE_LAZER = 'Área de lazer';

const ESPACOS_INICIAIS = Object.freeze({ passagem: 1, entreItens: 0.5, divisa: 0.5, frenteDaCasa: 2, proporcaoSuposta: 2.5 });
const QUASE = 1e-6;

const arred = (n, casas = 2) => Number(Number(n).toFixed(casas));
const meio = (n) => Math.round(n * 2) / 2;
const meioPraBaixo = (n) => Math.floor(n * 2 + QUASE) / 2;
const numeroPositivo = (v, inicial) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : inicial);

function espacosDe(lazer) {
  const e = ehObjeto(lazer) && ehObjeto(lazer.espacos) ? lazer.espacos : {};
  return Object.fromEntries(Object.entries(ESPACOS_INICIAIS).map(([k, v]) => [k, numeroPositivo(e[k], v)]));
}

function folgaDe(lazer) {
  const f = ehObjeto(lazer) && ehObjeto(lazer.folga) ? Number(lazer.folga.fracao) : NaN;
  return Number.isFinite(f) && f >= 0 && f < 0.9 ? f : 0.3;
}

/** O arquivo dados/lazer.json tem o mínimo para a conta? */
function lazerValido(lazer) {
  return ehObjeto(lazer) && Array.isArray(lazer.itens) && ehObjeto(lazer.padroes);
}

/**
 * O terreno que a pessoa deu (casa e sobrado): frente, fundo, comprimento e área. Fundo diferente da frente: trapézio,
 * área = (frente + fundo) ÷ 2 × comprimento. Só a área: o desenho supõe a frente (suposto: true).
 * @returns {null|{frente: number, fundo: number, comprimento: number, area: number, suposto: boolean}}
 */
export function terrenoDaEntrada(entrada, modelo, lazer = null) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  if (!forma || !forma.terreno) return null;
  const v = e.valores;
  if (forma.casa && e.terrenoSoArea) {
    const area = forma.terrenoArea ? numeroLido(v[forma.terrenoArea]) : null;
    if (!area) return null;
    const frente = Math.max(1, meio(Math.sqrt(area / Math.max(1, espacosDe(lazer).proporcaoSuposta))));
    return { frente, fundo: frente, comprimento: arred(area / frente), area: arred(area), suposto: true };
  }
  const frente = numeroLido(v[forma.terreno.largura]);
  const comprimento = numeroLido(v[forma.terreno.comprimento]);
  if (!frente || !comprimento) return null;
  const fundo = forma.casa && e.fundoDiferente ? numeroLido(v.terrenoFundo) : frente;
  if (!fundo) return null;
  return { frente, fundo, comprimento, area: arred(((frente + fundo) / 2) * comprimento), suposto: false };
}

/**
 * A casa no chão (projeção do térreo): largura × comprimento; no sobrado, o térreo (a área construída é ele vezes os
 * andares). Só a área: a projeção é a área ÷ andares e o desenho supõe os lados (suposta: true).
 * @returns {null|{largura: number, comprimento: number, projecao: number, andares: number, suposta: boolean}}
 */
export function casaDaEntrada(entrada, modelo) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  if (!forma || !forma.casa || !forma.lados) return null;
  const v = e.valores;
  const andares = forma.andares ? Math.max(1, Math.round(numeroLido(v[forma.andares.campo]) || Number(forma.andares.padrao) || 1)) : 1;
  if (e.soArea) {
    const area = numeroLido(v[forma.lados.area]);
    if (!area) return null;
    const projecao = area / andares;
    const largura = Math.max(2, meio(Math.sqrt(projecao / 1.25)));
    return { largura, comprimento: arred(projecao / largura), projecao: arred(projecao), andares, suposta: true };
  }
  const largura = numeroLido(v[forma.lados.largura]);
  const comprimento = numeroLido(v[forma.lados.comprimento]);
  if (!largura || !comprimento) return null;
  return { largura, comprimento, projecao: arred(largura * comprimento), andares, suposta: false };
}

/** A largura do terreno a `y` metros da frente (trapézio). */
function larguraNoFundo(terreno, y) {
  return terreno.frente + ((terreno.fundo - terreno.frente) * y) / terreno.comprimento;
}

/**
 * Onde a casa fica no desenho: perto da frente (um pedaço de quintal na frente, quando o terreno deixa), no meio da
 * largura. No trapézio, a casa inteira fica dentro (a largura vale na frente e no fundo dela). null quando não cabe
 * (nem virada).
 */
function colocarCasa(terreno, casa, espacos) {
  const L = terreno.comprimento;
  const naFrente = (c) => Math.min(espacos.frenteDaCasa, meioPraBaixo(Math.max(0, (L - c) * 0.1)));
  const cabeEm = (w, c, y) => y + c <= L + QUASE && w <= Math.min(larguraNoFundo(terreno, y), larguraNoFundo(terreno, Math.min(y + c, L))) + QUASE;
  const W = Math.max(terreno.frente, terreno.fundo);
  for (const [w, c] of [[casa.largura, casa.comprimento], [casa.comprimento, casa.largura]]) {
    for (const y of [naFrente(c), 0]) {
      if (cabeEm(w, c, y)) return { x: arred((W - w) / 2), y, largura: w, comprimento: c };
    }
  }
  return null;
}

/** O item do catálogo com o que o padrão diz dele (tamanho, parâmetros, prioridade, área livre mínima). */
function itemDoPadrao(lazer, padrao, chave) {
  const base = lazer.itens.find((i) => ehObjeto(i) && i.chave === chave);
  if (!base) return null;
  const lista = Array.isArray(lazer.padroes[padrao]) ? lazer.padroes[padrao] : [];
  const doPadrao = lista.find((x) => ehObjeto(x) && x.item === chave) || {};
  return {
    chave: base.chave,
    nome: String(base.nome || base.chave),
    local: String(base.local || base.nome || base.chave).slice(0, 60),
    modelo: base.modelo,
    medidas: ehObjeto(base.medidas) ? base.medidas : {},
    cor: typeof base.cor === 'string' ? base.cor : '',
    tamanho: ehObjeto(doPadrao.tamanho) ? doPadrao.tamanho : (ehObjeto(base.tamanho) ? base.tamanho : {}),
    parametros: { ...(ehObjeto(base.parametros) ? base.parametros : {}), ...(ehObjeto(doPadrao.parametros) ? doPadrao.parametros : {}) },
    prioridade: Number(doPadrao.prioridade ?? base.prioridade) || 0,
    areaMinimaLivre: Number(doPadrao.areaMinimaLivre ?? base.areaMinimaLivre) || 0,
    complemento: String(doPadrao.complemento ?? base.complemento ?? ''),
    seCouber: ehObjeto(doPadrao.seCouber) ? doPadrao.seCouber : (ehObjeto(base.seCouber) ? base.seCouber : null),
  };
}

/** Os itens que o padrão sugere, da maior prioridade para a menor. */
function itensDoPadrao(lazer, padrao) {
  const lista = Array.isArray(lazer.padroes[padrao]) ? lazer.padroes[padrao] : [];
  return lista.map((x) => (ehObjeto(x) ? itemDoPadrao(lazer, padrao, x.item) : null)).filter(Boolean)
    .sort((a, b) => b.prioridade - a.prioridade);
}

/**
 * Os itens de "Escolher eu mesmo", na ordem da tela (a ordem de dados/lazer.json).
 * @returns {Array<{chave: string, nome: string}>}
 */
export function itensParaEscolher(lazer) {
  if (!lazerValido(lazer)) return [];
  return lazer.itens.filter((i) => ehObjeto(i) && typeof i.chave === 'string' && CHAVE_DE_ITEM.test(i.chave))
    .map((i) => ({ chave: i.chave, nome: String(i.nome || i.chave) }));
}

function tamanhosPossiveis(t, passo) {
  const faixa = (par) => (Array.isArray(par) ? [Math.min(...par), Math.max(...par)] : [Number(par), Number(par)]);
  const [lMin, lMax] = faixa(t.largura);
  const [cMin, cMax] = faixa(t.comprimento);
  if (![lMin, lMax, cMin, cMax].every((n) => Number.isFinite(n) && n > 0)) return [];
  const lista = [];
  for (let l = lMax; l >= lMin - QUASE; l -= passo) {
    for (let c = cMax; c >= cMin - QUASE; c -= passo) lista.push({ largura: arred(Math.min(l, c)), comprimento: arred(Math.max(l, c)) });
  }
  return lista.sort((a, b) => b.largura * b.comprimento - a.largura * a.comprimento || b.largura - a.largura);
}

/**
 * Arruma retângulos no fundo do terreno em fileiras, do fundo para a frente (o maior primeiro; o lado comprido ao
 * longo da largura quando cabe). null quando algum não cabe.
 * @param {Array<{chave: string, w: number, c: number}>} retangulos w e c com o piso em volta (margem)
 * @param {{x0: number, largura: number, yFrente: number, yFundo: number}} regiao em metros
 */
function arrumar(retangulos, regiao, entre) {
  if (regiao.largura <= 0 || regiao.yFundo - regiao.yFrente <= 0) return retangulos.length ? null : { lugares: [], fileiras: [] };
  const ordem = [...retangulos].sort((a, b) => Math.max(b.w, b.c) - Math.max(a.w, a.c) || b.w * b.c - a.w * a.c || String(a.chave).localeCompare(String(b.chave)));
  const fileiras = [];
  const lugares = [];
  for (const r of ordem) {
    const longo = Math.max(r.w, r.c);
    const curto = Math.min(r.w, r.c);
    const jeitos = [[longo, curto], [curto, longo]];
    const atual = fileiras[fileiras.length - 1];
    let posto = false;
    if (atual) {
      for (const [w, c] of jeitos) {
        const x = atual.usado + entre;
        if (x + w <= regiao.largura + QUASE && c <= atual.fundura + QUASE) {
          lugares.push({ chave: r.chave, x: regiao.x0 + x, y: atual.topo - c, w, c });
          atual.usado = x + w;
          posto = true;
          break;
        }
      }
    }
    if (posto) continue;
    const topo = atual ? atual.topo - atual.fundura - entre : regiao.yFundo;
    const jeito = jeitos.find(([w, c]) => w <= regiao.largura + QUASE && topo - c >= regiao.yFrente - QUASE);
    if (!jeito) return null;
    const [w, c] = jeito;
    fileiras.push({ topo, fundura: c, usado: w });
    lugares.push({ chave: r.chave, x: regiao.x0, y: topo - c, w, c });
  }
  return { lugares, fileiras };
}

/** A faixa do fundo onde os itens cabem: da casa (e da calçada em volta) até a divisa do fundo. */
function regiaoDoFundo(terreno, casa, contorno, espacos) {
  const yFrente = casa.y + casa.comprimento + (contorno ? contorno.largura : 0) + espacos.passagem;
  const yFundo = terreno.comprimento - espacos.divisa;
  const W = Math.max(terreno.frente, terreno.fundo);
  const largura = Math.max(0, Math.min(larguraNoFundo(terreno, Math.min(yFrente, terreno.comprimento)), larguraNoFundo(terreno, terreno.comprimento)) - 2 * espacos.divisa);
  return { x0: (W - largura) / 2, largura, yFrente, yFundo };
}

/** A calçada em volta da casa: dos lados (se der) e atrás. Fica toda dentro do terreno (no trapézio também). */
function contornoDaCasa(terreno, casa, largura) {
  const W = Math.max(terreno.frente, terreno.fundo);
  const atras = casa.y + casa.comprimento + largura;
  if (atras > terreno.comprimento + QUASE) return null;
  const naCasa = Math.min(larguraNoFundo(terreno, casa.y), larguraNoFundo(terreno, atras));
  if (casa.largura > naCasa + QUASE) return null;
  const sobraDoLado = (naCasa - casa.largura) / 2;
  const lado = sobraDoLado >= largura ? largura : (sobraDoLado >= 0.3 ? Math.floor(sobraDoLado * 10) / 10 : 0);
  const area = 2 * lado * casa.comprimento + (casa.largura + 2 * lado) * largura;
  const x = (W - casa.largura) / 2 - lado;
  return {
    largura,
    lado,
    area: arred(area, 1),
    partes: [
      ...(lado > 0 ? [{ x, y: casa.y, w: lado, c: casa.comprimento }, { x: x + lado + casa.largura, y: casa.y, w: lado, c: casa.comprimento }] : []),
      { x, y: casa.y + casa.comprimento, w: casa.largura + 2 * lado, c: largura },
    ],
  };
}

/** O perímetro do terreno (o muro em volta): frente, fundo e os dois lados (no trapézio, inclinados). */
function perimetroDoTerreno(terreno) {
  const lado = Math.sqrt(terreno.comprimento ** 2 + ((terreno.frente - terreno.fundo) / 2) ** 2);
  return arred(terreno.frente + terreno.fundo + 2 * lado, 1);
}

function textoDoTamanho(item) {
  const m = (n) => formatarQuantidade(n, 2);
  switch (item.forma) {
    case 'lados': return `${m(item.largura)} × ${m(item.comprimento)} m`;
    case 'fracao': return `${formatarQuantidade(item.area, 0)} m² (${m(item.largura)} × ${m(item.comprimento)} m)`;
    case 'contorno': return `${formatarQuantidade(item.area, 0)} m²`;
    case 'unidade': return item.quantidade > 1 ? `${item.quantidade} unidades` : '';
    case 'perimetro': return `${formatarQuantidade(item.comprimento, 0)} m`;
    case 'frente': return `${m(item.largura)} × ${m(item.comprimento)} m`;
    default: return '';
  }
}

function itemPronto(base, forma, medidas) {
  const item = { ...base, forma, ...medidas };
  if (item.seCouber && typeof item.area === 'number' && item.area >= Number(item.seCouber.areaMinima || Infinity)
    && typeof item.seCouber.campo === 'string') {
    item.parametros = { ...item.parametros, [item.seCouber.campo]: item.seCouber.valor };
    item.complemento = [item.complemento, String(item.seCouber.complemento || '')].filter(Boolean).join(', ');
  }
  delete item.seCouber;
  item.tamanhoTexto = textoDoTamanho(item);
  return item;
}

/**
 * O tamanho mínimo que o item pede, em texto ("3 × 3 m", "8 m²"; com o piso em volta, "3 × 5 m e o piso em volta"),
 * e a área dele no chão (m², com o piso). null quando o item não tem um tamanho para dizer (o contorno, o muro).
 */
function minimoDoItem(item) {
  const t = ehObjeto(item.tamanho) ? item.tamanho : {};
  const menor = (par) => (Array.isArray(par) ? Math.min(...par) : Number(par));
  if (t.tipo === 'lados') {
    const l = menor(t.largura);
    const c = menor(t.comprimento);
    if (!(l > 0 && c > 0)) return null;
    const m = numeroPositivo(t.margem, 0);
    const lados = `${formatarQuantidade(Math.min(l, c))} × ${formatarQuantidade(Math.max(l, c))} m`;
    return { texto: m ? `${lados} e o piso em volta` : lados, area: (l + 2 * m) * (c + 2 * m) };
  }
  if (t.tipo === 'unidade') {
    const lado = numeroPositivo(t.lado, 1.5) || 1.5;
    const q = Math.max(1, Math.round(numeroPositivo(t.quantidade, 1)));
    return { texto: `${formatarQuantidade(lado)} × ${formatarQuantidade(lado * q)} m`, area: lado * lado * q };
  }
  if (t.tipo === 'fracao') {
    const minimo = numeroPositivo(t.minimo, 2) || 2;
    return { texto: `${formatarQuantidade(minimo)} m²`, area: minimo };
  }
  return null;
}

/**
 * O item que não coube, com o porquê (achado da conferência da etapa B: "Não coube" ao lado de "Fica livre: 127 m²"
 * parecia contradição): pede (o tamanho mínimo) e motivo — 'falta-espaco' (o que sobra é menor que o item) ou
 * 'formato' (a soma dá, mas o espaço livre não tem esse tamanho num lugar só).
 */
function naoCoube(item, sobra) {
  const minimo = minimoDoItem(item);
  return {
    chave: item.chave,
    nome: item.nome,
    pede: minimo ? minimo.texto : null,
    motivo: minimo && minimo.area <= sobra + QUASE ? 'formato' : 'falta-espaco',
  };
}

/**
 * Os retângulos livres da região (os maiores, um dentro do outro não conta), a "entre" de distância de cada lugar
 * ocupado. Reconferência da etapa B: o jardim e a ducha procuram lugar em qualquer pedaço livre, não só no resto da
 * última fileira (antes, em 10 × 12 o jardim "não coube" com uma faixa de 2,6 × 8,5 m vazia ao lado da piscina).
 * @param {{x0: number, largura: number, yFrente: number, yFundo: number}} regiao
 * @param {Array<{x: number, y: number, w: number, c: number}>} ocupados com o piso em volta
 * @returns {Array<{x: number, y: number, w: number, c: number}>} do fundo para a frente
 */
function retangulosLivres(regiao, ocupados, entre) {
  const x1 = regiao.x0;
  const x2 = regiao.x0 + regiao.largura;
  const y1 = regiao.yFrente;
  const y2 = regiao.yFundo;
  if (x2 - x1 < 1 - QUASE || y2 - y1 < 1 - QUASE) return [];
  const corte = (lista, a, b) => [...new Set([a, b, ...lista].map((v) => arred(Math.min(b, Math.max(a, v)))))].sort((m, n) => m - n);
  const xs = corte(ocupados.flatMap((o) => [o.x - entre, o.x + o.w + entre]), x1, x2);
  const ys = corte(ocupados.flatMap((o) => [o.y - entre, o.y + o.c + entre]), y1, y2);
  const vazio = (a, b, c, d) => ocupados.every((o) => b <= o.x - entre + QUASE || a >= o.x + o.w + entre - QUASE
    || d <= o.y - entre + QUASE || c >= o.y + o.c + entre - QUASE);
  const lista = [];
  for (let i = 0; i < xs.length; i += 1) {
    for (let j = i + 1; j < xs.length; j += 1) {
      for (let k = 0; k < ys.length; k += 1) {
        for (let l = k + 1; l < ys.length; l += 1) {
          if (vazio(xs[i], xs[j], ys[k], ys[l])) lista.push({ x: xs[i], y: ys[k], w: arred(xs[j] - xs[i]), c: arred(ys[l] - ys[k]) });
        }
      }
    }
  }
  const dentroDe = (r, s) => s !== r && s.x <= r.x + QUASE && s.y <= r.y + QUASE && s.x + s.w >= r.x + r.w - QUASE
    && s.y + s.c >= r.y + r.c - QUASE;
  return lista.filter((r) => !lista.some((s) => dentroDe(r, s) && (s.w * s.c > r.w * r.c + QUASE)))
    .sort((r, s) => (s.y + s.c) - (r.y + r.c) || r.x - s.x || s.w * s.c - r.w * r.c);
}

/** Um lugar para o retângulo (w × c, com o piso) num dos retângulos livres, no canto do fundo; null quando não há. */
function lugarLivre(livres, w, c) {
  for (const r of livres) {
    for (const [lw, lc] of [[w, c], [c, w]]) {
      if (lw <= r.w + QUASE && lc <= r.c + QUASE) return { x: r.x, y: arred(r.y + r.c - lc), w: lw, c: lc };
    }
  }
  return null;
}

/** Os tamanhos do item de lados ou de unidade (o maior primeiro), com o piso em volta. */
function tamanhosDoItem(t, passo) {
  const margem = numeroPositivo(t.margem, 0);
  if (t.tipo === 'unidade') {
    const quantidade = Math.max(1, Math.round(numeroPositivo(t.quantidade, 1)));
    const lado = numeroPositivo(t.lado, 1.5) || 1.5;
    return { margem, quantidade, tamanhos: [{ largura: lado, comprimento: lado * quantidade }] };
  }
  return { margem, quantidade: null, tamanhos: tamanhosPossiveis(t, passo) };
}

function medidasDoItem(t, tam, quantidade) {
  const area = arred(tam.largura * tam.comprimento, 1);
  return t.tipo === 'unidade'
    ? { quantidade, largura: tam.largura, comprimento: tam.comprimento, area }
    : { largura: tam.largura, comprimento: tam.comprimento, area };
}

/**
 * Escolhe o tamanho e o lugar de cada item, na ordem da prioridade. sugerindo: só entra o item com a área livre mínima
 * dele (os escolhidos pela pessoa entram se couberem). O item que não entra nas fileiras procura um retângulo livre
 * depois; o jardim (parte do que sobra) também, e encolhe até o mínimo dele antes de ficar de fora.
 * foraDaSugestao: o que a sugestão deixou de fora para sobrar espaço livre (a área livre mínima do padrão), mas que
 * caberia; não é "não coube".
 */
function encaixarItens(lista, { terreno, casa, livre, lazer, sugerindo }) {
  const espacos = espacosDe(lazer);
  const passo = numeroPositivo(lazer.passo, 0.5) || 0.5;
  let sobra = livre * (1 - folgaDe(lazer));
  const fixos = [];
  let contorno = null;
  let flexivel = null;
  const fora = [];
  const naoCouberam = [];
  const adiados = [];
  const cortados = [];
  const regiao = () => regiaoDoFundo(terreno, casa, contorno, espacos);
  // Sem a casa ("Só uma área", a medida da casa que já existe não veio): a calçada em volta da casa, a da frente e o
  // muro do lote ficam de fora (a área de lazer é só o terreno dado).
  const semCasa = !(casa.largura > 0);
  for (const item of lista) {
    if (semCasa && ['contorno', 'frente', 'perimetro'].includes(item.tamanho && item.tamanho.tipo)) continue;
    if (sugerindo && livre < item.areaMinimaLivre) {
      cortados.push(item);
      continue;
    }
    const t = item.tamanho;
    if (t.tipo === 'perimetro') {
      fora.push(itemPronto(item, 'perimetro', { comprimento: perimetroDoTerreno(terreno), area: null }));
    } else if (t.tipo === 'frente') {
      const fundura = numeroPositivo(t.largura, 1.5) || 1.5;
      fora.push(itemPronto(item, 'frente', { largura: terreno.frente, comprimento: fundura, area: arred(terreno.frente * fundura, 1) }));
    } else if (t.tipo === 'contorno') {
      const c = contornoDaCasa(terreno, casa, numeroPositivo(t.largura, 0.8) || 0.8);
      const antes = contorno;
      contorno = c;
      const cabe = c && c.area <= sobra + QUASE && arrumar(fixos.map((f) => f.ret), regiao(), espacos.entreItens);
      if (cabe) {
        sobra -= c.area;
        fora.push(itemPronto(item, 'contorno', { area: c.area, largura: c.largura, partes: c.partes }));
      } else {
        contorno = antes;
        naoCouberam.push(naoCoube(item, sobra));
      }
    } else if (t.tipo === 'fracao') {
      const minimo = numeroPositivo(t.minimo, 2) || 2;
      const alvo = Math.min(numeroPositivo(t.maximo, Infinity), Math.max(minimo, (numeroPositivo(t.fracao, 0.5)) * sobra));
      if (alvo <= sobra + QUASE && !flexivel) {
        flexivel = { item, alvo, minimo };
        sobra -= alvo;
      } else naoCouberam.push(naoCoube(item, sobra));
    } else if (t.tipo === 'lados' || t.tipo === 'unidade') {
      const { margem, quantidade, tamanhos } = tamanhosDoItem(t, passo);
      let aceito = null;
      for (const tam of tamanhos) {
        const ret = { chave: item.chave, w: tam.largura + 2 * margem, c: tam.comprimento + 2 * margem };
        if (ret.w * ret.c > sobra + QUASE) continue;
        if (!arrumar([...fixos.map((f) => f.ret), ret], regiao(), espacos.entreItens)) continue;
        aceito = { tam, ret };
        break;
      }
      if (!aceito) {
        // não coube nas fileiras: procura um retângulo livre depois de arrumar os outros (o porquê, se não couber, é o
        // da vez dele)
        adiados.push({ item, sobraNaVez: sobra });
        continue;
      }
      sobra -= aceito.ret.w * aceito.ret.c;
      fixos.push({ item: itemPronto(item, t.tipo === 'unidade' ? 'unidade' : 'lados', { ...medidasDoItem(t, aceito.tam, quantidade), margem }), ret: aceito.ret });
    } else {
      naoCouberam.push(naoCoube(item, sobra));
    }
  }
  const r = regiao();
  const arrumado = arrumar(fixos.map((f) => f.ret), r, espacos.entreItens) || { lugares: [], fileiras: [] };
  const lugarDe = new Map(arrumado.lugares.map((l) => [l.chave, l]));
  const ocupados = arrumado.lugares.map((l) => ({ x: l.x, y: l.y, w: l.w, c: l.c }));
  const comLugar = (item, l) => {
    const m = item.margem || 0;
    return { ...item, lugar: { x: arred(l.x + m), y: arred(l.y + m), w: arred(l.w - 2 * m), c: arred(l.c - 2 * m), margem: m } };
  };
  const itens = fixos.map((f) => comLugar(f.item, lugarDe.get(f.item.chave)));
  // O que não coube nas fileiras procura um retângulo livre (na ordem da prioridade).
  for (const { item, sobraNaVez } of adiados) {
    const t = item.tamanho;
    const { margem, quantidade, tamanhos } = tamanhosDoItem(t, passo);
    const livres = retangulosLivres(r, ocupados, espacos.entreItens);
    let posto = null;
    let temLugar = false;
    for (const tam of tamanhos) {
      const w = tam.largura + 2 * margem;
      const c = tam.comprimento + 2 * margem;
      const l = lugarLivre(livres, Math.max(w, c), Math.min(w, c));
      if (l) temLugar = true;
      if (!l || w * c > sobra + QUASE) continue;
      posto = { tam, l };
      break;
    }
    if (!posto) {
      // com lugar, mas sem o que sobra (a folga e os outros itens já levaram): falta espaço; sem lugar: o da vez dele
      naoCouberam.push(temLugar ? { ...naoCoube(item, sobra), motivo: 'falta-espaco' } : naoCoube(item, sobraNaVez));
      continue;
    }
    sobra -= posto.l.w * posto.l.c;
    ocupados.push(posto.l);
    itens.push(comLugar(itemPronto(item, t.tipo === 'unidade' ? 'unidade' : 'lados', { ...medidasDoItem(t, posto.tam, quantidade), margem }), posto.l));
  }
  // O jardim (parte do que sobra): no resto da última fileira, numa fileira nova ou em qualquer retângulo livre, até o
  // tamanho dele; encolhe até o mínimo antes de ficar de fora.
  if (flexivel) {
    const ultima = arrumado.fileiras[arrumado.fileiras.length - 1];
    const opcoes = [];
    if (ultima) {
      const x = ultima.usado + espacos.entreItens;
      const w = meioPraBaixo(r.largura - x);
      const c = meioPraBaixo(ultima.fundura);
      if (w >= 1 && c >= 1) opcoes.push({ x: r.x0 + x, y: ultima.topo - c, w, cMax: c });
    }
    const topo = ultima ? ultima.topo - ultima.fundura - espacos.entreItens : r.yFundo;
    const w = meioPraBaixo(r.largura);
    const cMax = meioPraBaixo(topo - r.yFrente);
    if (w >= 1 && cMax >= 1) opcoes.push({ x: r.x0, y: null, topo, w, cMax });
    const comoRetangulo = (o, c) => ({ x: o.x, y: o.y === null ? o.topo - c : o.y + (o.cMax - c), w: o.w, c });
    const vazio = (q) => ocupados.every((o) => q.x + q.w <= o.x - espacos.entreItens + QUASE || q.x >= o.x + o.w + espacos.entreItens - QUASE
      || q.y + q.c <= o.y - espacos.entreItens + QUASE || q.y >= o.y + o.c + espacos.entreItens - QUASE);
    const candidatos = [];
    for (const o of opcoes) {
      const c = Math.min(o.cMax, Math.max(1, meio(flexivel.alvo / o.w)));
      const q = comoRetangulo(o, c);
      if (vazio(q)) candidatos.push(q);
    }
    for (const livreAqui of retangulosLivres(r, ocupados, espacos.entreItens)) {
      const lw = meioPraBaixo(livreAqui.w);
      const lc = meioPraBaixo(livreAqui.c);
      if (lw < 1 || lc < 1) continue;
      const fundo = livreAqui.y + livreAqui.c;
      // de lado a lado do retângulo, ou ao comprido dele
      const c = Math.min(lc, Math.max(1, meio(flexivel.alvo / lw)));
      candidatos.push({ x: livreAqui.x, y: arred(fundo - c), w: lw, c });
      const w2 = Math.min(lw, Math.max(1, meio(flexivel.alvo / lc)));
      if (w2 !== lw) candidatos.push({ x: livreAqui.x, y: arred(fundo - lc), w: w2, c: lc });
    }
    let melhor = null;
    for (const q of candidatos) {
      const area = q.w * q.c;
      const nota = area >= flexivel.alvo - q.w ? 2 : 1; // chega no tamanho: fica com a primeira que chega
      if (!melhor || nota > melhor.nota || (nota === melhor.nota && area > melhor.area + QUASE && nota === 1)) melhor = { q, area, nota };
    }
    if (melhor && melhor.area >= flexivel.minimo - QUASE) {
      const { q } = melhor;
      ocupados.push(q);
      itens.push({
        ...itemPronto(flexivel.item, 'fracao', { largura: Math.min(q.w, q.c), comprimento: Math.max(q.w, q.c), area: arred(q.w * q.c, 1) }),
        lugar: { x: arred(q.x), y: arred(q.y), w: q.w, c: q.c, margem: 0 },
      });
    } else naoCouberam.push(naoCoube(flexivel.item, sobra + flexivel.alvo));
  }
  // O que a sugestão deixou de fora (reconferência da etapa B, 2ª rodada): "Não coube" só vale para o item que não
  // cabe nesta área nem sozinho (escolhido em "Escolher eu mesmo"). O resto fica "fora da sugestão": cortado pela área
  // livre mínima do padrão ou pela folga ('espaco-livre'), ou sem lugar depois dos itens de mais prioridade
  // ('outros-itens'). Antes, a ducha cortada em 6 × 8 virava "não tem esse tamanho num lugar só" porque o jardim já
  // tinha ocupado a faixa livre, e em 5 × 6 o jardim "não sobra espaço livre" ao lado de "Fica livre 12 m²".
  const foraDaSugestao = [];
  let ficaramDeFora = naoCouberam;
  if (sugerindo) {
    ficaramDeFora = [];
    const doItem = new Map(lista.map((i) => [i.chave, i]));
    const sozinho = (item) => encaixarItens([item], { terreno, casa, livre, lazer, sugerindo: false });
    const julgar = (item, antes, motivoSeCouber) => {
      const s = sozinho(item);
      if (s.itens.some((i) => i.chave === item.chave)) foraDaSugestao.push({ chave: item.chave, nome: item.nome, motivo: motivoSeCouber });
      else ficaramDeFora.push(s.naoCouberam.find((n) => n.chave === item.chave) || antes || naoCoube(item, sobra));
    };
    for (const item of cortados) julgar(item, null, 'espaco-livre');
    for (const n of naoCouberam) {
      const item = doItem.get(n.chave);
      if (item) julgar(item, n, n.motivo === 'formato' ? 'outros-itens' : 'espaco-livre');
      else ficaramDeFora.push(n);
    }
  }
  const ordem = new Map(lista.map((i, n) => [i.chave, n]));
  const pelaOrdem = (a, b) => ordem.get(a.chave) - ordem.get(b.chave);
  const todos = [...itens, ...fora].sort(pelaOrdem);
  return { itens: todos, naoCouberam: ficaramDeFora.sort(pelaOrdem), foraDaSugestao: foraDaSugestao.sort(pelaOrdem), contorno };
}

/**
 * O resto do terreno: quanto sobra livre, a sugestão do padrão e os itens que valem agora (sugeridos sem os tirados,
 * escolhidos pela pessoa, ou nenhum), cada um com o tamanho e o lugar no desenho. Não dá preço (custoDoLazer dá).
 * @param {object} entrada limparEntrada
 * @param {object} modelo o modelo da casa ou do sobrado
 * @param {object} lazer dados/lazer.json
 * @returns {{ok: false, motivo: 'nao-se-aplica'|'sem-dados'|'sem-terreno'|'sem-casa'|'sem-espaco', terreno?: object,
 *   casa?: object, livre?: number}
 *   | {ok: true, terreno: object, casa: object, livre: number, folga: number, modo: 'nao'|'sugerir'|'escolher',
 *     escolhido: boolean, sugeridos: string[], itens: object[], naoCouberam: Array<{chave: string, nome: string}>,
 *     tirados: string[], criar: boolean, padrao: string}}
 *   livre: m² do terreno sem a casa (projeção do térreo). escolhido: a pessoa tocou num dos três cartões.
 */
export function planoDoLazer(entrada, modelo, lazer) {
  const e = limparEntrada(entrada);
  const forma = formaDoModelo(modelo);
  // Só na casa e no sobrado: na área gourmet, na garagem ou no galpão, o resto do terreno não vira área de lazer (a
  // churrasqueira não aparece em dobro na área gourmet).
  if (!forma || !forma.moradia) return { ok: false, motivo: 'nao-se-aplica' };
  if (!lazerValido(lazer)) return { ok: false, motivo: 'sem-dados' };
  const terreno = terrenoDaEntrada(e, modelo, lazer);
  const lida = casaDaEntrada(e, modelo);
  if (!terreno) return { ok: false, motivo: 'sem-terreno' };
  // "Só uma área" (junção do MVP, etapa B): a casa já existe e a medida dela é opcional. A medida dada é a da própria
  // área de lazer (achado da conferência da etapa B: antes, a casa que já existe tirava espaço dela): a casa nunca
  // ocupa a área nem entra na conta; fica só como referência (separarLazer). Sem a calçada em volta da casa, a da frente
  // e o muro (que dependem da casa e do lote).
  const semCasa = e.soUmaArea === true && e.casaExiste === true;
  if (!lida && !semCasa) return { ok: false, motivo: 'sem-casa', terreno };
  const casa = semCasa || !lida ? { largura: 0, comprimento: 0, projecao: 0, andares: 1, suposta: false } : lida;
  const livre = arred(Math.max(0, terreno.area - casa.projecao));
  const espacos = espacosDe(lazer);
  const noTerreno = semCasa
    ? { x: arred(Math.max(terreno.frente, terreno.fundo) / 2), y: 0, largura: 0, comprimento: 0 }
    : colocarCasa(terreno, casa, espacos);
  if (!noTerreno || livre < 1) return { ok: false, motivo: 'sem-espaco', terreno, casa, livre };
  const contexto = { terreno, casa: noTerreno, livre, lazer };
  const sugestao = encaixarItens(itensDoPadrao(lazer, e.padrao), { ...contexto, sugerindo: true });
  const sugeridos = sugestao.itens.map((i) => i.chave);
  const escolha = e.lazer || {};
  // A área de lazer é sob pedido: sem escolha, "Não construir agora" (a sugestão fica pronta para quando pedir).
  const modo = escolha.modo || 'nao';
  let itens = [];
  let naoCouberam = [];
  let foraDaSugestao = [];
  let tirados = [];
  let contorno = null;
  if (modo === 'sugerir') {
    tirados = (escolha.tirados || []).filter((c) => sugeridos.includes(c));
    itens = sugestao.itens.filter((i) => !tirados.includes(i.chave));
    naoCouberam = sugestao.naoCouberam;
    foraDaSugestao = sugestao.foraDaSugestao;
    contorno = itens.some((i) => i.forma === 'contorno') ? sugestao.contorno : null;
  } else if (modo === 'escolher') {
    const chaves = escolha.escolhidos || sugeridos;
    const lista = chaves.map((c) => itemDoPadrao(lazer, e.padrao, c)).filter(Boolean).sort((a, b) => b.prioridade - a.prioridade);
    const r = encaixarItens(lista, { ...contexto, sugerindo: false });
    itens = r.itens;
    naoCouberam = r.naoCouberam;
    contorno = r.contorno;
  }
  return {
    ok: true,
    terreno,
    casa: { ...casa, lugar: noTerreno },
    ...(semCasa ? { semCasa: true } : {}),
    livre,
    folga: folgaDe(lazer),
    textoDaFolga: ehObjeto(lazer.folga) && typeof lazer.folga.texto === 'string' ? lazer.folga.texto : '',
    modo,
    escolhido: Boolean(escolha.modo),
    sugeridos,
    escolhidos: modo === 'escolher' ? (escolha.escolhidos || sugeridos) : [],
    itens,
    naoCouberam,
    foraDaSugestao,
    tirados,
    contorno,
    criar: escolha.criar === true,
    padrao: e.padrao,
  };
}

/** Os parâmetros do modelo de um item (o tamanho vai nos campos que o item diz em "medidas"). */
function parametrosDoItem(item, padrao) {
  const p = { tipo: item.modelo, padrao, ...item.parametros };
  const tamanho = { area: item.area, largura: item.largura, comprimento: item.comprimento, quantidade: item.quantidade };
  for (const [parte, campo] of Object.entries(item.medidas || {})) {
    if (typeof campo === 'string' && typeof tamanho[parte] === 'number') p[campo] = tamanho[parte];
  }
  return p;
}

function faixaArredondada(minimo, maximo) {
  return {
    minimo: Math.max(0, Math.floor(minimo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA),
    maximo: Math.ceil(maximo / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA,
  };
}

/**
 * O custo da área de lazer: cada item pelo modelo dele (mesmo estimador), as etapas viram linhas "serviço, medida,
 * local" (o local é o item) e o total é o de montarLivre com essas linhas, as mesmas que criam a obra.
 * @param {object} plano planoDoLazer (ok)
 * @param {{modelos: object[], lazer: object, composicoes: object, contexto: object, hoje: string, agora: string,
 *   referencia?: {uf: string, tabelas: unknown[], dePara?: object|null}|null}} bases
 *   modelos: os de dados/modelos; contexto: o mesmo contexto de preço da casa (tabela do mês e padrão); referencia: a
 *   do estado do perfil (a mesma de calcularFaixa)
 * @returns {{ok: false, motivo: 'sem-itens'|'sem-preco', texto: string}
 *   | {ok: true, total: number, faixa: {minimo: number, maximo: number}, bruto: {minimo: number, maximo: number},
 *     itens: Array<object & {total: number}>, linhas: Array<{servico: string, medida: number, local: string}>,
 *     semConta: string[]}}
 */
export function custoDoLazer(plano, bases) {
  if (!plano || !plano.ok || !plano.itens.length) return { ok: false, motivo: 'sem-itens', texto: 'Nenhum item na área de lazer.' };
  const lazer = bases.lazer || {};
  const todos = [...(Array.isArray(bases.modelos) ? bases.modelos : []), ...(Array.isArray(lazer.modelos) ? lazer.modelos : [])];
  let n = 0;
  const novoId = () => `lazer${(n += 1)}`;
  const comum = { composicoes: bases.composicoes, novoId, hoje: bases.hoje, agora: bases.agora, obra: 'calculadora-lazer', contexto: bases.contexto };
  const linhas = [];
  const comConta = [];
  const semConta = [];
  for (const item of plano.itens) {
    const modelo = todos.find((m) => ehObjeto(m) && m.tipo === item.modelo);
    if (!modelo) {
      semConta.push(item.chave);
      continue;
    }
    const conferido = completar(parametrosDoItem(item, plano.padrao), modelo);
    if (conferido.naoLido.length || conferido.faltou.length || conferido.ajustado.length) {
      semConta.push(item.chave);
      continue;
    }
    let estimativa;
    try {
      estimativa = estimar(conferido.parametros, { ...comum, modelo });
    } catch {
      semConta.push(item.chave);
      continue;
    }
    for (const etapa of estimativa.etapas) linhas.push({ servico: etapa.servico, medida: etapa.medida, local: item.local });
    comConta.push(item);
  }
  if (!linhas.length) return { ok: false, motivo: 'sem-preco', texto: 'Sem preço de referência para a área de lazer agora.' };
  // As linhas juntas (o mesmo serviço no mesmo item vira uma linha só), com as medidas como vão para a obra.
  const juntas = montarLivre(linhas, { ...comum, parametros: { padrao: plano.padrao } }).parametros.servicos;
  const montada = montarLivre(juntas, { ...comum, parametros: { padrao: plano.padrao } });
  // Com o estado do perfil, o preço de referência do estado, a mesma conta da obra criada (orcamentoComReferencia com
  // as etapas e o padrão: achado da conferência da etapa B, antes a área de lazer ficava só no preço de loja na
  // calculadora e com a referência na obra criada); sem ele, o preço de loja de sempre.
  const ref = referenciaDoLazer(montada, plano.padrao, bases);
  const orcamento = ref ? ref.orcamento : orcamentoDaObra(montada.itens, bases.contexto);
  if (!(orcamento.total > 0)) return { ok: false, motivo: 'sem-preco', texto: 'Sem preço de referência para a área de lazer agora.' };
  const localDe = new Map(montada.locais.map((l) => [l.nome, l.id]));
  const itens = comConta.map((item) => {
    const id = localDe.get(item.local);
    const total = ref
      ? montada.etapas.filter((e) => e.local === id && ref.porEtapa[e.id]).reduce((soma, e) => soma + ref.porEtapa[e.id].valor, 0)
        + orcamentoDaObra(montada.itens.filter((i) => i.local === id && !montada.etapas.some((e) => e.id === i.etapa)), bases.contexto).total
      : orcamentoDaObra(montada.itens.filter((i) => i.local === id), bases.contexto).total;
    return { ...item, total: Math.round(total / ARREDONDAR_A_FAIXA) * ARREDONDAR_A_FAIXA };
  });
  return {
    ok: true,
    total: orcamento.total,
    faixa: faixaArredondada(orcamento.minimo, orcamento.maximo),
    bruto: { minimo: orcamento.minimo, maximo: orcamento.maximo },
    itens,
    linhas: juntas.map((l) => ({ servico: l.servico, medida: l.medida, local: l.local })),
    semConta,
    referencia: ref ? resumoDaReferencia(ref, bases.contexto) : null,
  };
}

/** A conta da área de lazer com o preço de referência do estado, ou null sem UF válida. */
function referenciaDoLazer(montada, padrao, bases) {
  const r = bases && ehObjeto(bases.referencia) ? bases.referencia : null;
  const uf = r ? ufValida(r.uf) : null;
  if (!uf) return null;
  return orcamentoComReferencia(montada.itens, bases.contexto, montada.etapas, uf, {
    tabelas: Array.isArray(r.tabelas) ? r.tabelas : [], dePara: r.dePara ?? null, padrao,
  });
}

/** "Total: entre R$ X e R$ Y": a casa e a área de lazer somadas, arredondadas para fora. */
export function faixaDoTotal(casa, lazer) {
  const partes = [casa, lazer].filter((r) => r && r.ok && r.bruto);
  if (!partes.length) return null;
  const total = partes.reduce((s, r) => s + r.total, 0);
  return { total, faixa: faixaArredondada(partes.reduce((s, r) => s + r.bruto.minimo, 0), partes.reduce((s, r) => s + r.bruto.maximo, 0)) };
}

// ───────────────────────── o desenho do terreno (croqui) ─────────────────────────

/**
 * O desenho do terreno visto de cima, em escala: a frente embaixo, a casa na frente, os itens no fundo. Devolve só
 * números e textos (a tela monta o SVG, com o texto como texto).
 * @param {object} plano planoDoLazer (ok)
 * @param {{largura?: number, alturaMaxima?: number}} [o] o tamanho do desenho (unidades do SVG)
 * @returns {null|{largura: number, altura: number, escala: number, lote: Array<[number, number]>, casa: object,
 *   itens: object[], contorno: object[], calcadaDaFrente: object|null, muro: boolean, regua: object, rua: object,
 *   suposto: boolean}}
 *   escala: unidades do desenho por metro (igual nos dois sentidos).
 */
export function desenhoDoTerreno(plano, o = {}) {
  if (!plano || !plano.ok) return null;
  const largura = Number(o.largura) > 0 ? Number(o.largura) : 320;
  const alturaMaxima = Number(o.alturaMaxima) > 0 ? Number(o.alturaMaxima) : 420;
  const { terreno } = plano;
  const W = Math.max(terreno.frente, terreno.fundo);
  const L = terreno.comprimento;
  const frente = plano.itens.find((i) => i.forma === 'frente');
  const abaixo = frente ? frente.comprimento : 0;
  const margemX = 12;
  const topo = 12;
  const embaixo = 34; // a rua e a régua
  const escala = arred(Math.min((largura - 2 * margemX) / W, (alturaMaxima - topo - embaixo) / (L + abaixo)), 3);
  const desenhadoW = W * escala;
  const x0 = (largura - desenhadoW) / 2;
  const px = (x) => arred(x0 + x * escala, 1);
  const py = (y) => arred(topo + (L - y) * escala, 1);
  const ret = (x, y, w, c) => ({ x: px(x), y: py(y + c), w: arred(w * escala, 1), h: arred(c * escala, 1) });
  const esquerda = (y) => (W - larguraNoFundo(terreno, y)) / 2;
  const direita = (y) => (W + larguraNoFundo(terreno, y)) / 2;
  const lote = [[px(esquerda(0)), py(0)], [px(direita(0)), py(0)], [px(direita(L)), py(L)], [px(esquerda(L)), py(L)]];
  const c = plano.casa.lugar;
  const LETRA = 6.2; // largura média de uma letra no tamanho 11
  const rotular = (r, texto) => {
    const cabeTexto = r.w >= texto.length * LETRA + 6 && r.h >= 15;
    return { texto, dentro: cabeTexto };
  };
  // Só o item sem o nome dentro ganha número (1, 2, 3… sem pular): a legenda usa o mesmo número.
  let numero = 0;
  const itens = plano.itens.filter((i) => i.lugar).map((i) => {
    const r = ret(i.lugar.x, i.lugar.y, i.lugar.w, i.lugar.c);
    const piso = i.lugar.margem > 0 ? ret(i.lugar.x - i.lugar.margem, i.lugar.y - i.lugar.margem, i.lugar.w + 2 * i.lugar.margem, i.lugar.c + 2 * i.lugar.margem) : null;
    const rotulo = rotular(r, i.nome);
    if (!rotulo.dentro) numero += 1;
    return { chave: i.chave, nome: i.nome, cor: i.cor, numero: rotulo.dentro ? 0 : numero, ...r, piso, rotulo, metros: { largura: i.lugar.w, comprimento: i.lugar.c } };
  });
  const contornoItem = plano.itens.find((i) => i.forma === 'contorno');
  const contorno = contornoItem ? contornoItem.partes.map((p) => ({ ...ret(p.x, p.y, p.w, p.c), cor: contornoItem.cor })) : [];
  const calcadaDaFrente = frente ? { ...ret(esquerda(0), -frente.comprimento, terreno.frente, frente.comprimento), cor: frente.cor, nome: frente.nome } : null;
  const casaRet = plano.semCasa ? null : ret(c.x, c.y, c.largura, c.comprimento);
  const metrosDaRegua = [1, 2, 5, 10, 20, 50].find((m) => m * escala >= 40) || 50;
  const baseY = py(-abaixo);
  return {
    largura,
    altura: arred(baseY + embaixo, 1),
    escala,
    lote,
    casa: casaRet ? { ...casaRet, nome: 'Casa', rotulo: rotular(casaRet, 'Casa'), metros: { largura: c.largura, comprimento: c.comprimento } } : null,
    itens,
    contorno,
    calcadaDaFrente,
    muro: plano.itens.some((i) => i.forma === 'perimetro'),
    regua: { x: arred(largura - margemX - metrosDaRegua * escala, 1), y: arred(baseY + 24, 1), w: arred(metrosDaRegua * escala, 1), metros: metrosDaRegua },
    rua: { x: arred(margemX, 1), y: arred(baseY + 16, 1), texto: 'Frente (rua)' },
    suposto: Boolean(terreno.suposto || plano.casa.suposta),
  };
}

// ───────────────────────── a frase da barra e o resto do terreno ─────────────────────────

function textoPlano(texto) {
  return ` ${String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
}

const SO_A_CASA = / (so|somente|apenas) (a |o |uma |um )?(casa|sobrado) | sem (a |uma )?(area de )?lazer | nada de lazer | nao (quero )?construir (agora|mais nada|nada) | sem nada (no|em) volta /;
const NEGA_ANTES = /(^| )(sem|nao quero|nada de|tira|tirar|tirando|menos)( (a|o|as|os|um|uma|de))?\s*$/;

/**
 * O que a frase fala do resto do terreno, só pela lista fechada de dados/lazer.json (as "palavras" de cada item):
 * itens pedidos, itens negados ("sem piscina") e "só a casa". Nada é sugerido aqui.
 * @param {string} texto
 * @param {object} lazer dados/lazer.json
 * @returns {{itens: string[], negados: string[], nada: boolean}}
 */
export function lerLazerDaFrase(texto, lazer) {
  const vazio = { itens: [], negados: [], nada: false };
  if (!lazerValido(lazer)) return vazio;
  const t = textoPlano(texto);
  if (t.trim() === '') return vazio;
  const itens = [];
  const negados = [];
  const ocupado = [];
  // As palavras compridas primeiro ("area de churrasco" antes de "churrasco"): um trecho vale para um item só.
  const palavras = [];
  for (const item of lazer.itens) {
    if (!ehObjeto(item) || !Array.isArray(item.palavras)) continue;
    for (const p of item.palavras) if (typeof p === 'string' && p.trim()) palavras.push({ chave: item.chave, p: textoPlano(p).trim() });
  }
  palavras.sort((a, b) => b.p.length - a.p.length);
  for (const { chave, p } of palavras) {
    const busca = ` ${p} `;
    let de = t.indexOf(busca);
    while (de >= 0) {
      const ate = de + busca.length;
      if (!ocupado.some(([a, b]) => de < b - 1 && ate - 1 > a)) {
        ocupado.push([de, ate]);
        const antes = t.slice(Math.max(0, de - 24), de + 1);
        if (NEGA_ANTES.test(antes)) {
          if (!negados.includes(chave)) negados.push(chave);
        } else if (!itens.includes(chave)) itens.push(chave);
      }
      de = t.indexOf(busca, de + 1);
    }
  }
  const pedidos = itens.filter((c) => !negados.includes(c));
  const nada = SO_A_CASA.test(t) && !pedidos.length;
  return { itens: pedidos, negados, nada };
}

/**
 * Confere o que a IA disse do resto do terreno: só itens da lista fechada, e só os que a frase cita pelas palavras do
 * item (a IA explica, não sugere). "Só a casa" só vale quando a frase diz.
 * @param {unknown} resposta { itens?: string[], nada?: boolean } ou a lista de chaves
 * @param {string} frase
 * @param {object} lazer
 * @returns {null|{itens: string[], nada: boolean}}
 */
export function conferirLazerDaIA(resposta, frase, lazer) {
  if (!lazerValido(lazer)) return null;
  const bruto = Array.isArray(resposta) ? { itens: resposta } : (ehObjeto(resposta) ? resposta : null);
  if (!bruto) return null;
  const lido = lerLazerDaFrase(frase, lazer);
  const conhecidos = new Set(lazer.itens.filter(ehObjeto).map((i) => i.chave));
  const itens = chavesDeItens(bruto.itens).filter((c) => conhecidos.has(c) && lido.itens.includes(c));
  const nada = bruto.nada === true && lido.nada;
  if (!itens.length && !nada) return null;
  return { itens, nada };
}

// ───────────────────────── Tijolos do app das duas obras ─────────────────────────

/**
 * Quanto custam as duas estimativas (a casa e a área de lazer, uma depois da outra), pela mesma tabela e pelas mesmas
 * regras de js/nucleo/tijolos.js. A segunda conta o uso da primeira no plano.
 * @param {{plano: string, usoNoCiclo: Record<string, number>, tabela: object, saldo: number}} ctx permissoes.contexto(null)
 * @returns {null|{casa: number, lazer: number, total: number, cobre: boolean, saldo: number}}
 */
export function tijolosDasDuasObras(ctx) {
  if (!ehObjeto(ctx) || !ehObjeto(ctx.tabela)) return null;
  try {
    const uso = ehObjeto(ctx.usoNoCiclo) ? ctx.usoNoCiclo : {};
    const casa = custoEmTijolos('estimativa', { plano: ctx.plano, usoNoCiclo: uso }, ctx.tabela);
    const conta = contaUsoNoPlano('estimativa', ctx.plano, ctx.tabela) ? 1 : 0;
    const depois = { ...uso, estimativa: (Number(uso.estimativa) || 0) + conta };
    const lazer = custoEmTijolos('estimativa', { plano: ctx.plano, usoNoCiclo: depois }, ctx.tabela);
    const saldo = Math.max(0, Math.round(Number(ctx.saldo) || 0));
    return { casa, lazer, total: casa + lazer, cobre: saldo >= casa + lazer, saldo };
  } catch {
    return null;
  }
}

// ───────────────────────── o que vai para a obra e para o WhatsApp ─────────────────────────

/**
 * A área de lazer para o rascunho da conferência (obras.guardarRascunho): os itens com o tamanho, as linhas que criam a
 * obra, a faixa e o padrão. null sem área de lazer.
 */
export function lazerParaORascunho(custo, plano) {
  if (!custo || !custo.ok || !plano || !plano.ok) return null;
  return {
    itens: custo.itens.map((i) => ({ chave: i.chave, nome: i.nome, tamanho: i.tamanhoTexto })),
    linhas: custo.linhas.map((l) => ({ ...l })),
    faixa: { ...custo.faixa },
    padrao: plano.padrao,
    criar: plano.criar === true,
    // A referência do estado entrou no total (achado da conferência da etapa B): a conferência diz de onde vem a faixa.
    ...(custo.referencia && custo.referencia.noTotal && custo.referencia.etapas > 0 ? { referencia: { uf: custo.referencia.uf, noTotal: true } } : {}),
  };
}

/** A linha de um item: "Piscina 3 × 6 m, com piso em volta". */
export function linhaDoItem(item) {
  return [`${item.nome} ${item.tamanhoTexto}`.trim(), item.complemento].filter(Boolean).join(', ');
}

/**
 * O resumo com a área de lazer, para o WhatsApp: a casa (resumoParaMandar), os itens com o tamanho, as faixas e o total.
 * Sem nome, endereço nem telefone.
 */
export function resumoComLazer(r, custo, nomeDoApp) {
  const daCasa = resumoParaMandar(r, nomeDoApp);
  if (!daCasa || !custo || !custo.ok) return daCasa;
  const linhas = daCasa.split('\n');
  const assinatura = linhas.pop();
  const total = faixaDoTotal(r, custo);
  return [
    ...linhas,
    `Área de lazer: ${custo.itens.map((i) => linhaDoItem(i).toLocaleLowerCase('pt-BR')).join('; ')}.`,
    `Fica entre ${formatarReais(custo.faixa.minimo)} e ${formatarReais(custo.faixa.maximo)}.`,
    ...(total ? [`Total: entre ${formatarReais(total.faixa.minimo)} e ${formatarReais(total.faixa.maximo)}.`] : []),
    assinatura,
  ].join('\n');
}

// ───────────────────────── conferência de dados/lazer.json ─────────────────────────

/**
 * Confere dados/lazer.json com os modelos e as composições: cada item com modelo que existe, medidas e parâmetros que
 * são campos do modelo, cada padrão só com itens do catálogo, cada etapa dos modelos novos com serviço que existe.
 * @returns {string[]} os problemas (vazio: tudo certo)
 */
export function conferirLazer(lazer, modelos, composicoes) {
  const problemas = [];
  if (!lazerValido(lazer)) return ['dados/lazer.json sem itens ou padroes'];
  if (lazer.exemplo !== true) problemas.push('falta "exemplo": true');
  const todos = [...(Array.isArray(modelos) ? modelos : []), ...(Array.isArray(lazer.modelos) ? lazer.modelos : [])];
  const servicos = (composicoes && composicoes.servicos) || {};
  const chaves = new Set();
  for (const item of lazer.itens) {
    if (!ehObjeto(item) || !CHAVE_DE_ITEM.test(String(item.chave))) {
      problemas.push('item sem chave');
      continue;
    }
    if (chaves.has(item.chave)) problemas.push(`item repetido: ${item.chave}`);
    chaves.add(item.chave);
    const modelo = todos.find((m) => ehObjeto(m) && m.tipo === item.modelo);
    if (!modelo) {
      problemas.push(`${item.chave}: modelo "${item.modelo}" não existe`);
      continue;
    }
    const campos = new Set((modelo.campos || []).map((c) => c.campo));
    for (const campo of Object.values(item.medidas || {})) if (!campos.has(campo)) problemas.push(`${item.chave}: medida "${campo}" não é campo de ${modelo.tipo}`);
    for (const campo of Object.keys(item.parametros || {})) if (!campos.has(campo)) problemas.push(`${item.chave}: parâmetro "${campo}" não é campo de ${modelo.tipo}`);
    if (!Array.isArray(item.palavras) || !item.palavras.length) problemas.push(`${item.chave}: sem palavras`);
    if (!['lados', 'fracao', 'contorno', 'unidade', 'perimetro', 'frente'].includes(item.tamanho?.tipo)) problemas.push(`${item.chave}: tamanho sem tipo`);
  }
  for (const [padrao, lista] of Object.entries(lazer.padroes)) {
    if (!PADROES.includes(padrao)) problemas.push(`padrão desconhecido: ${padrao}`);
    for (const x of Array.isArray(lista) ? lista : []) {
      if (!chaves.has(x.item)) {
        problemas.push(`${padrao}: item "${x.item}" fora do catálogo`);
        continue;
      }
      const base = lazer.itens.find((i) => i.chave === x.item);
      const modelo = todos.find((m) => ehObjeto(m) && m.tipo === base.modelo);
      const campos = new Set(((modelo && modelo.campos) || []).map((c) => c.campo));
      for (const campo of Object.keys(x.parametros || {})) if (!campos.has(campo)) problemas.push(`${padrao}/${x.item}: parâmetro "${campo}" não é campo de ${base.modelo}`);
      if (typeof x.prioridade !== 'number') problemas.push(`${padrao}/${x.item}: sem prioridade`);
    }
  }
  for (const modelo of Array.isArray(lazer.modelos) ? lazer.modelos : []) {
    if (modelo.exemplo !== true) problemas.push(`modelo ${modelo.tipo}: falta "exemplo": true`);
    for (const etapa of modelo.etapas || []) if (!Object.hasOwn(servicos, etapa.servico)) problemas.push(`modelo ${modelo.tipo}: serviço "${etapa.servico}" sem composição`);
  }
  return problemas;
}
