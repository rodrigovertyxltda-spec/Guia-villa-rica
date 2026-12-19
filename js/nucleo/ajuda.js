// Assistente de dúvidas: as respostas do próprio app (pedido do dono, 06/12/2026: "um botãozinho de dúvida ao lado
// dos campos e das funções; a pessoa toca e o assistente abre já no assunto").
// O banco fica em dados/ajuda.json, um assunto por chave estável: a resposta curta do app (funciona sem internet), as
// perguntas comuns, o lugar do app para onde a resposta leva ("Ir para lá") e o mínimo que pode ir para a IA.
// Regra do dono: "o banco de dados e a minha métrica de pensamento fazem as contas; a IA tem que ser explicativa, não
// sugestiva". Aqui não há IA nem rede: quem chama passa o banco já lido (o JSON de dados/ajuda.json).
//
// - prepararBanco(json): o banco conferido e congelado (guardado por objeto; as outras funções chamam sozinhas).
// - ajudaDe(chave, banco, { caminhos }): o assunto pronto para a tela. Assunto com `depoisDaJuncao` troca de texto
//   quando o caminho novo existe ("Só uma área" na calculadora, "Medir pela foto"): até lá vale o caminho de hoje.
// - procurar(texto, banco): os assuntos que a frase da pessoa pede, pelos sinônimos do jeito que se fala.
// - assuntoDoLugar(lugar, banco): o assunto do botão de dúvida de um lugar (campo da calculadora ou função do app).
// - contextoParaIA(assunto, valores, { modelos }): só o mínimo da tela (tipo de obra, medidas, padrão, área de lazer),
//   por lista fechada de campos: nome, telefone, endereço, CPF, Pix, valor em dinheiro e senha nunca entram.
// - duvidaParaIA(texto, pessoas, { banco }): a dúvida sem dado de pessoa (filtrarTexto de js/nucleo/ia-validar.js e,
//   por cima, endereço em maiúscula ou minúscula, valor pago por extenso ou com "mil" e nome de fora).
// - conferirBanco(json): os problemas do banco (para os testes e para quem edita o arquivo).
// - fonteOficial(endereco): a fonte de um assunto de orientação geral vale (https em site oficial)? Assunto com
//   `orientacao` dá o nome dos papéis da obra com fonte e "Confirme" em cada resposta (pedido do dono, 19/12/2026).
// Puro: sem tela, sem banco de dados, sem rede, sem relógio. Roda também no Node.

import { COMANDOS, comandoDaChave } from '../comandos.js';
import { palavrasDoComando } from './comandos.js';
import { filtrarTexto, REMOVIDO } from './ia-validar.js';
import { lerQuantidade } from './dinheiro.js';
import { PADROES } from './modelo.js';
import { MODOS_DO_LAZER } from './calculadora.js';
import { NOME } from '../marca.js';

/** Os caminhos que chegam na junção com as outras frentes (o texto de `depoisDaJuncao` espera por eles). */
export const CAMINHOS_DA_JUNCAO = Object.freeze(['so-uma-area', 'medir']);
/** O que pode ir para a IA junto da dúvida, por assunto (campo `contexto` de cada assunto). */
export const CONTEXTOS = Object.freeze(['tipo', 'medidas', 'padrao', 'lazer']);

/** As fases da obra em que o assunto vira a "Dica do dia" (js/telas/inicio/dica.js): começo (0%), meio e fim. */
export const FASES_DA_DICA = Object.freeze(['comeco', 'meio', 'fim']);
/** Os lugares da calculadora onde a tela põe o botão de dúvida. */
export const LUGARES_DA_CALCULADORA = Object.freeze([
  'calc-tipo', 'calc-medidas', 'calc-area', 'calc-terreno', 'calc-padrao', 'calc-comodos', 'calc-lazer', 'calc-resultado',
  'calc-so-uma-area', 'calc-casa-existente',
]);
/** Lugares que não são campo da calculadora nem função de js/comandos.js (a própria tela do assistente). */
export const OUTROS_LUGARES = Object.freeze(['assistente']);
/** As medidas que podem ir para a IA (só número; o resto da tela fica no aparelho). */
export const MEDIDAS_PARA_IA = Object.freeze([
  'area', 'largura', 'comprimento', 'altura', 'peDireito', 'pavimentos', 'quartos', 'banheiros', 'suites', 'lavabos', 'vagas',
  'terrenoLargura', 'terrenoComprimento', 'terrenoArea', 'terrenoFundo', 'construcaoLargura', 'construcaoComprimento',
  'bancada', 'aguas', 'fios', 'porteiras', 'pessoas', 'cochoComprimento', 'breteComprimento',
]);
/** Uma medida tem de ser menor que isto (número maior é engano ou outro dado: telefone, CPF, valor). */
export const MEDIDA_MAXIMA = 100000;
/** Tamanho máximo da dúvida que vai para a IA. */
export const DUVIDA_MAXIMA = 500;
/** Quantos assuntos a busca devolve. */
export const MAXIMO_DE_RESULTADOS = 3;
/** Frases da resposta curta de cada assunto (a do app). */
export const FRASES_DA_RESPOSTA = Object.freeze({ minimo: 2, maximo: 4 });
/** Perguntas comuns de cada assunto. */
export const PERGUNTAS_POR_ASSUNTO = Object.freeze({ minimo: 3, maximo: 5 });
/**
 * Assuntos de orientação geral (pedido do dono, 19/12/2026: "o Seu Zé informando as questões difíceis: documentação,
 * parte tributária, parte ambiental, importância do engenheiro e do arquiteto"). O texto é do próprio app, com a fonte
 * oficial de cada fato (campo `fontes`), e nunca diz o que vale com certeza para o caso da pessoa.
 * Fontes só de site oficial: o endereço termina num destes domínios.
 */
export const DOMINIOS_DAS_FONTES = Object.freeze(['gov.br', 'confea.org.br']);
/** Quantas fontes um assunto guarda. */
export const FONTES_MAXIMAS = 8;
/** A linha que a tela põe junto da resposta de um assunto de orientação. */
export const ORIENTACAO_GERAL = 'Orientação geral, não é consulta jurídica nem contábil. As regras mudam de cidade para cidade.';
/** A frase que a conferência põe no fim da resposta da IA num assunto de orientação, quando ela não manda confirmar. */
export const CONFIRME_NA_ORIENTACAO = 'Confirme na prefeitura, com o contador ou com o profissional da obra.';

const CHAVE = /^[a-z0-9-]{1,40}$/;
const CAMPO = /^[a-zA-Z]{1,40}$/;
const TITULO_MAXIMO = 60;
const TEXTO_MAXIMO = 700;
const MAXIMO_DE_MEDIDAS = 12;
const MAXIMO_DE_ITENS_DO_LAZER = 16;
const MAXIMO_DE_RELACIONADOS = 3;

function objeto(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function texto(valor, maximo = TEXTO_MAXIMO) {
  if (typeof valor !== 'string') return '';
  const limpo = valor.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(limpo).slice(0, maximo).join('').trim();
}

function chaves(lista, maximo = 50) {
  return [...new Set((Array.isArray(lista) ? lista : []).filter((c) => typeof c === 'string' && CHAVE.test(c)))].slice(0, maximo);
}

// ───────────────────────── as palavras da pessoa ─────────────────────────

// Formas da fala que viram uma só, além das da barra (js/nucleo/comandos.js): "meço", "ponho", "tiro a medida", "tá"
// (conferência de 07/12/2026: "o preço tá certo?" não achava "preço está certo").
const FORMAS = Object.freeze({
  ta: 'esta', tah: 'esta', to: 'estou',
  meco: 'medir', meca: 'medir', mede: 'medir', medi: 'medir', medindo: 'medir', medimos: 'medir',
  coloco: 'colocar', colocar: 'colocar', ponho: 'colocar', poe: 'colocar', boto: 'colocar', botar: 'colocar', pondo: 'colocar',
  calculo: 'calcular', calculando: 'calcular', tiro: 'tirar', tirando: 'tirar', paguei: 'pagar', pago: 'pagar',
  acho: 'achar', achei: 'achar', achando: 'achar', faco: 'fazer', fiz: 'fazer', fazendo: 'fazer',
});

/** As palavras de uma frase, prontas para comparar: as da barra (sem ligação, no singular) e as formas da fala. */
export function palavrasDaDuvida(frase) {
  return palavrasDoComando(frase).map((p) => (Object.hasOwn(FORMAS, p) ? FORMAS[p] : p));
}

// Distância de edição simples (sem troca de vizinhas: "quarto" e "quatro" ficam longe).
function distancia(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  let anterior = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const atual = [i];
    for (let j = 1; j <= b.length; j += 1) {
      atual[j] = Math.min(anterior[j] + 1, atual[j - 1] + 1, anterior[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    anterior = atual;
  }
  return anterior[b.length];
}

// Palavras comuns que nunca aceitam erro de digitação: "quanto" não é "quarto", "quero" não é "quebro".
const SEMPRE_EXATAS = new Set([
  'quanto', 'quanta', 'quando', 'quarto', 'quatro', 'quero', 'queria', 'quais', 'preciso', 'precisa', 'posso', 'pode',
  'tenho', 'sobre', 'entre', 'depois', 'antes', 'ainda', 'outra', 'outro', 'mesmo', 'mesma', 'minha', 'nossa', 'aquele',
  'aquela', 'fazer', 'feito', 'feita', 'custa', 'custo', 'certo', 'certa', 'tirar', 'pagar', 'achar', 'medir', 'colocar',
]);

function casa(palavraDaFrase, palavrasDoTexto) {
  if (palavrasDoTexto.includes(palavraDaFrase)) return true;
  // Erro de digitação de uma letra, só em palavra comprida e que não é comum ("laser" é "lazer"; "areia" nunca vira
  // "área"; "quanto" nunca vira "quarto").
  if (palavraDaFrase.length < 5 || SEMPRE_EXATAS.has(palavraDaFrase)) return false;
  return palavrasDoTexto.some((p) => p.length >= 5 && !SEMPRE_EXATAS.has(p) && distancia(p, palavraDaFrase) <= 1);
}

// ───────────────────────── o banco ─────────────────────────

const preparados = new WeakMap();

function limparVariante(bruta, caminhos) {
  if (!objeto(bruta) || typeof bruta.caminho !== 'string' || !caminhos.includes(bruta.caminho)) return null;
  const v = { caminho: bruta.caminho };
  const resposta = texto(bruta.resposta);
  if (resposta) v.resposta = resposta;
  if (typeof bruta.irPara === 'string' && CHAVE.test(bruta.irPara)) v.irPara = bruta.irPara;
  if (Array.isArray(bruta.perguntas)) v.perguntas = limparPerguntas(bruta.perguntas, caminhos);
  return Object.freeze(v);
}

const DATA_DA_LEITURA = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A fonte vale com https, sem usuário nem porta, num domínio de DOMINIOS_DAS_FONTES. O campo se chama `endereco`, como
 * em dados/fontes.json (a trava de dados dos testes só deixa endereço de site nesse campo).
 */
export function fonteOficial(url) {
  if (typeof url !== 'string' || url.length > 400) return false;
  let u = null;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  return DOMINIOS_DAS_FONTES.some((d) => host === d || host.endsWith(`.${d}`));
}

function limparFontes(lista) {
  const saida = [];
  for (const f of Array.isArray(lista) ? lista.slice(0, FONTES_MAXIMAS) : []) {
    if (!objeto(f) || !fonteOficial(f.endereco) || typeof f.lidoEm !== 'string' || !DATA_DA_LEITURA.test(f.lidoEm)) continue;
    const titulo = texto(f.titulo, 160);
    if (!titulo) continue;
    saida.push(Object.freeze({ titulo, endereco: f.endereco, lidoEm: f.lidoEm, como: f.como === 'busca' ? 'busca' : 'pagina' }));
  }
  return Object.freeze(saida);
}

function limparPerguntas(lista, caminhos) {
  const saida = [];
  for (const p of Array.isArray(lista) ? lista.slice(0, 10) : []) {
    if (!objeto(p)) continue;
    const pergunta = texto(p.pergunta, 160);
    const resposta = texto(p.resposta);
    if (!pergunta || !resposta) continue;
    const limpa = { pergunta, resposta };
    if (typeof p.irPara === 'string' && CHAVE.test(p.irPara)) limpa.irPara = p.irPara;
    const variante = limparVariante(p.depoisDaJuncao, caminhos);
    if (variante) limpa.depoisDaJuncao = variante;
    saida.push(Object.freeze(limpa));
  }
  return Object.freeze(saida);
}

/**
 * O banco de dados/ajuda.json conferido e congelado. Assunto sem chave, título ou resposta fica de fora; chave repetida
 * vale a primeira. Guardado por objeto: chamar de novo com o mesmo JSON não refaz nada. Aceita também um banco já
 * preparado.
 * @param {unknown} json
 * @returns {{versao: number, caminhos: string[], caminhosLigados: string[], destinos: Record<string, {nome: string,
 *   endereco: string, caminho: string}>, assuntos: object[], porChave: Map<string, object>, porLugar: Map<string, string>}}
 */
export function prepararBanco(json) {
  if (objeto(json) && json.preparado === true && json.porChave instanceof Map) return json;
  const bruto = objeto(json) ? json : {};
  if (objeto(json) && preparados.has(json)) return preparados.get(json);
  const caminhos = objeto(bruto.caminhos) ? Object.keys(bruto.caminhos).filter((c) => CHAVE.test(c)) : [];
  const destinos = {};
  for (const [chave, d] of Object.entries(objeto(bruto.destinos) ? bruto.destinos : {})) {
    if (!CHAVE.test(chave) || !objeto(d) || !caminhos.includes(d.caminho)) continue;
    const nome = texto(d.nome, TITULO_MAXIMO);
    const endereco = typeof d.endereco === 'string' && CHAVE.test(d.endereco) ? d.endereco : '';
    if (nome && endereco) destinos[chave] = Object.freeze({ nome, endereco, caminho: d.caminho });
  }
  const assuntos = [];
  const porChave = new Map();
  const porLugar = new Map();
  for (const a of Array.isArray(bruto.assuntos) ? bruto.assuntos.slice(0, 200) : []) {
    if (!objeto(a) || typeof a.chave !== 'string' || !CHAVE.test(a.chave) || porChave.has(a.chave)) continue;
    const titulo = texto(a.titulo, TITULO_MAXIMO);
    const resposta = texto(a.resposta);
    if (!titulo || !resposta) continue;
    const palavras = [...new Set((Array.isArray(a.palavras) ? a.palavras : []).filter((p) => typeof p === 'string').map((p) => texto(p, 120)).filter(Boolean))];
    const frases = [titulo, ...palavras].map(palavrasDaDuvida).filter((f) => f.length);
    const assunto = Object.freeze({
      chave: a.chave,
      titulo,
      resposta,
      perguntas: limparPerguntas(a.perguntas, caminhos),
      irPara: typeof a.irPara === 'string' && CHAVE.test(a.irPara) ? a.irPara : null,
      lugares: Object.freeze(chaves(a.lugares)),
      relacionados: Object.freeze(chaves(a.relacionados).filter((c) => c !== a.chave)),
      contexto: Object.freeze(chaves(a.contexto).filter((c) => CONTEXTOS.includes(c))),
      fases: Object.freeze(chaves(a.fases).filter((f) => FASES_DA_DICA.includes(f))),
      palavras: Object.freeze(palavras),
      frases: Object.freeze(frases.map((f) => Object.freeze(f))),
      depoisDaJuncao: limparVariante(a.depoisDaJuncao, caminhos),
      orientacao: a.orientacao === true,
      fontes: limparFontes(a.fontes),
      ordem: assuntos.length,
    });
    assuntos.push(assunto);
    porChave.set(assunto.chave, assunto);
    for (const lugar of assunto.lugares) if (!porLugar.has(lugar)) porLugar.set(lugar, assunto.chave);
  }
  const banco = Object.freeze({
    preparado: true,
    versao: Number.isInteger(bruto.versao) ? bruto.versao : 1,
    caminhos: Object.freeze(caminhos),
    caminhosLigados: Object.freeze(chaves(bruto.caminhosLigados).filter((c) => caminhos.includes(c))),
    destinos: Object.freeze(destinos),
    assuntos: Object.freeze(assuntos),
    porChave,
    porLugar,
  });
  if (objeto(json)) preparados.set(json, banco);
  return banco;
}

/**
 * Os caminhos novos que valem agora: os que a tela diz (ou os `caminhosLigados` do banco) e os destinos que já têm a
 * função em js/comandos.js (quando a junção põe "medir" no índice, "Medir pela foto" passa a valer sozinho).
 */
export function caminhosLigados(banco, caminhos) {
  const b = prepararBanco(banco);
  const ditos = Array.isArray(caminhos) ? chaves(caminhos) : [...b.caminhosLigados];
  const pelosComandos = Object.entries(b.destinos).filter(([chave]) => comandoDaChave(chave)).map(([, d]) => d.caminho);
  return [...new Set([...ditos, ...pelosComandos])];
}

/**
 * O lugar do app para onde a resposta leva: uma função de js/comandos.js (com o endereço e a regra de lá) ou um
 * destino do banco que só vale com o caminho dele ligado. null quando não existe ou ainda não chegou.
 * @returns {null|{chave: string, nome: string, endereco: string, precisaDeObra: boolean, especial?: string}}
 */
export function destinoDe(chave, banco, caminhos) {
  if (typeof chave !== 'string' || !CHAVE.test(chave)) return null;
  const c = comandoDaChave(chave);
  if (c) return { chave, nome: c.nome, endereco: c.endereco, precisaDeObra: Boolean(c.precisaDeObra), ...(c.especial ? { especial: c.especial } : {}) };
  const b = prepararBanco(banco);
  const d = b.destinos[chave];
  if (!d || !caminhosLigados(b, caminhos).includes(d.caminho)) return null;
  return { chave, nome: d.nome, endereco: d.endereco, precisaDeObra: false };
}

function comVariante(base, ligados) {
  const v = base.depoisDaJuncao;
  if (!v || !ligados.includes(v.caminho)) return { ...base, juncao: false, espera: v ? v.caminho : null };
  return {
    ...base,
    ...(v.resposta ? { resposta: v.resposta } : {}),
    ...(v.irPara ? { irPara: v.irPara } : {}),
    ...(v.perguntas ? { perguntas: v.perguntas } : {}),
    juncao: true,
    espera: null,
  };
}

/**
 * O assunto pronto para a tela. Com o caminho novo ligado, vale o texto de `depoisDaJuncao`; sem ele, o caminho de
 * hoje. O "Ir para lá" (`destino`) só aparece quando o lugar existe nesta cópia.
 * @param {string} chave
 * @param {unknown} banco o JSON de dados/ajuda.json (ou prepararBanco)
 * @param {{caminhos?: string[]}} [opcoes] caminhos: os caminhos novos que existem (sem ele, os `caminhosLigados` do banco)
 * @returns {null|{chave: string, titulo: string, resposta: string, irPara: string|null, destino: object|null,
 *   perguntas: Array<{pergunta: string, resposta: string, irPara: string|null, destino: object|null}>,
 *   relacionados: Array<{chave: string, titulo: string}>, contexto: string[], juncao: boolean, espera: string[]}}
 *   juncao: o texto da junção está valendo em alguma parte; espera: os caminhos que ainda vão mudar o texto.
 */
export function ajudaDe(chave, banco, opcoes = {}) {
  const b = prepararBanco(banco);
  const a = typeof chave === 'string' ? b.porChave.get(chave) : null;
  if (!a) return null;
  const ligados = caminhosLigados(b, opcoes.caminhos);
  const assunto = comVariante(a, ligados);
  const espera = new Set(assunto.espera ? [assunto.espera] : []);
  let juncao = assunto.juncao;
  const perguntas = assunto.perguntas.map((p) => {
    const q = comVariante(p, ligados);
    if (q.espera) espera.add(q.espera);
    if (q.juncao) juncao = true;
    const destino = destinoDe(q.irPara, b, ligados);
    return { pergunta: q.pergunta, resposta: q.resposta, irPara: destino ? q.irPara : null, destino };
  });
  const destino = destinoDe(assunto.irPara, b, ligados);
  return {
    chave: a.chave,
    titulo: a.titulo,
    resposta: assunto.resposta,
    irPara: destino ? assunto.irPara : null,
    destino,
    perguntas,
    relacionados: a.relacionados.filter((c) => b.porChave.has(c)).slice(0, MAXIMO_DE_RELACIONADOS).map((c) => ({ chave: c, titulo: b.porChave.get(c).titulo })),
    contexto: [...a.contexto],
    fases: [...(a.fases || [])],
    orientacao: a.orientacao === true,
    fontes: (a.fontes || []).map((f) => ({ ...f })),
    juncao,
    espera: [...espera],
  };
}

/** Todos os assuntos, na ordem do banco (para a lista "Outras dúvidas"). */
export function assuntos(banco) {
  return prepararBanco(banco).assuntos.map((a) => ({ chave: a.chave, titulo: a.titulo }));
}

/**
 * O assunto do botão de dúvida de um lugar: um campo da calculadora (LUGARES_DA_CALCULADORA), a chave de uma função
 * de js/comandos.js ("compras", "equipe", "tijolos") ou um destino do banco ("medir"). null quando o lugar não tem.
 * @returns {string|null}
 */
export function assuntoDoLugar(lugar, banco) {
  if (typeof lugar !== 'string') return null;
  return prepararBanco(banco).porLugar.get(lugar) || null;
}

/**
 * Os assuntos que a frase da pessoa pede ("quero fazer só a área de lazer da casa", "como meço a parede?"). Cada
 * frase do assunto (o título e as `palavras`) vale quando todas as palavras dela estão na dúvida (sem acento, no
 * singular, com as formas da fala e um erro de digitação nas palavras compridas); vale mais a frase mais comprida.
 * @param {string} texto
 * @param {unknown} banco
 * @returns {Array<{chave: string, titulo: string, pontos: number}>} até MAXIMO_DE_RESULTADOS, o melhor primeiro
 */
export function procurar(texto, banco) {
  const b = prepararBanco(banco);
  const ditas = palavrasDaDuvida(String(texto ?? '').slice(0, DUVIDA_MAXIMA));
  if (!ditas.length) return [];
  const achados = [];
  for (const a of b.assuntos) {
    let melhor = 0;
    let quantas = 0;
    for (const frase of a.frases) {
      if (!frase.every((p) => casa(p, ditas))) continue;
      const pontos = frase.reduce((soma, p) => soma + p.length, 0);
      quantas += 1;
      if (pontos > melhor) melhor = pontos;
    }
    if (melhor > 0) achados.push({ chave: a.chave, titulo: a.titulo, pontos: melhor, quantas, ordem: a.ordem });
  }
  achados.sort((x, y) => y.pontos - x.pontos || y.quantas - x.quantas || x.ordem - y.ordem);
  return achados.slice(0, MAXIMO_DE_RESULTADOS).map(({ chave, titulo, pontos }) => ({ chave, titulo, pontos }));
}

// ───────────────────────── o que vai para a IA ─────────────────────────

function medida(bruto) {
  let n = null;
  if (typeof bruto === 'number') n = bruto;
  else if (typeof bruto === 'string' && bruto.trim().length <= 12) n = lerQuantidade(bruto.trim());
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n >= MEDIDA_MAXIMA) return null;
  return Math.round(n * 100) / 100;
}

/**
 * O mínimo da tela que vai para a IA junto da dúvida, de propósito por lista fechada: o assunto, o tipo de obra (a
 * chave do modelo e o nome dele), o padrão, as medidas que a pessoa está preenchendo (só os campos de MEDIDAS_PARA_IA,
 * só número entre 0 e MEDIDA_MAXIMA) e a escolha da área de lazer (modo e chaves dos itens). Cada parte só vai se o
 * assunto deixa (campo `contexto` do banco). Nome, telefone, endereço, CPF, Pix, valor em dinheiro, senha, nome de
 * obra e qualquer outro campo nunca entram, nem como texto solto.
 * @param {object|string} assunto o que ajudaDe devolveu (ou a chave, com `opcoes.banco`)
 * @param {unknown} valores a entrada da calculadora (limparEntrada: { tipo, padrao, soArea, valores: {...}, lazer }) ou
 *   um objeto simples ({ tipo, area: 80, ... })
 * @param {{banco?: unknown, modelos?: Array<{tipo: string, nome: string}>}} [opcoes]
 * @returns {{assunto: string|null, titulo?: string, tipo?: string, nomeDoTipo?: string, padrao?: string,
 *   medidas?: Record<string, number>, soArea?: true, terrenoSoArea?: true, lazer?: {modo?: string, itens?: string[]}}}
 */
export function contextoParaIA(assunto, valores, opcoes = {}) {
  let a = null;
  if (objeto(assunto) && typeof assunto.chave === 'string' && CHAVE.test(assunto.chave)) a = assunto;
  else if (typeof assunto === 'string' && CHAVE.test(assunto) && opcoes.banco) a = ajudaDe(assunto, opcoes.banco);
  if (!a) return { assunto: typeof assunto === 'string' && CHAVE.test(assunto) ? assunto : null };
  const saida = { assunto: a.chave };
  const titulo = texto(a.titulo, TITULO_MAXIMO);
  if (titulo) saida.titulo = titulo;
  const deixa = new Set(Array.isArray(a.contexto) ? a.contexto.filter((c) => CONTEXTOS.includes(c)) : []);
  const v = objeto(valores) ? valores : {};
  const modelos = Array.isArray(opcoes.modelos) ? opcoes.modelos.filter((m) => objeto(m) && typeof m.tipo === 'string') : null;

  if (deixa.has('tipo') && typeof v.tipo === 'string' && CHAVE.test(v.tipo)) {
    const modelo = modelos ? modelos.find((m) => m.tipo === v.tipo) : null;
    if (!modelos || modelo) {
      saida.tipo = v.tipo;
      const nome = modelo ? texto(modelo.nome, TITULO_MAXIMO) : '';
      if (nome) saida.nomeDoTipo = nome;
    }
  }
  if (deixa.has('padrao') && PADROES.includes(v.padrao)) saida.padrao = v.padrao;
  if (deixa.has('medidas')) {
    const fonte = objeto(v.valores) ? v.valores : v;
    const medidas = {};
    for (const campo of MEDIDAS_PARA_IA) {
      if (!Object.hasOwn(fonte, campo) || !CAMPO.test(campo)) continue;
      const n = medida(fonte[campo]);
      if (n !== null) medidas[campo] = n;
      if (Object.keys(medidas).length >= MAXIMO_DE_MEDIDAS) break;
    }
    if (Object.keys(medidas).length) saida.medidas = medidas;
    if (v.soArea === true) saida.soArea = true;
    if (v.terrenoSoArea === true) saida.terrenoSoArea = true;
  }
  if (deixa.has('lazer') && objeto(v.lazer)) {
    const lazer = {};
    if (MODOS_DO_LAZER.includes(v.lazer.modo)) lazer.modo = v.lazer.modo;
    const itens = chaves(v.lazer.escolhidos ?? v.lazer.itens, MAXIMO_DE_ITENS_DO_LAZER);
    if (itens.length) lazer.itens = itens;
    if (Object.keys(lazer).length) saida.lazer = lazer;
  }
  return saida;
}

function semAcento(t) {
  return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Endereço: a palavra de lugar (rua, avenida, "av" sem ponto, bairro, vila, parque, residencial, conjunto, sítio,
// CEP...) fica e o que vem depois sai até a vírgula, o ponto, o fim ou o resto da frase ("e quero", "tem 10 metros");
// o número da casa depois ("casa 12", "nº 45", ", 123") sai junto. Sem olhar maiúscula: voz e celular escrevem tudo em
// minúscula. "lote", "quadra", "bloco" e "jardim" não entram sozinhos (são de obra: "lote de 10 x 25", "um jardim de
// 3 x 4"); depois de "moro no/na/em" ou "meu endereço é", o lugar sai qualquer que seja ("moro no jardim das flores").
const PALAVRAS_DE_ENDERECO = [
  'rua', 'r\\.', 'avenida', 'av\\.', 'av', 'travessa', 'tv\\.', 'alameda', 'estrada', 'rodovia', 'rod\\.', 'pra[cç]a', 'viela',
  'beco', 'bairro', 'vila', 'parque', 'residencial', 'conjunto', 'conj\\.', 'conj', 'condom[ií]nio', 'loteamento', 's[ií]tio',
  'ch[aá]cara', 'fazenda', 'cep',
];
const ENDERECO = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PALAVRAS_DE_ENDERECO.join('|')})(?![\\p{L}\\p{N}])`, 'giu');
const UMA_PALAVRA_DE_ENDERECO = new RegExp(`^(?:${PALAVRAS_DE_ENDERECO.join('|')})$`, 'iu');
// "moro no jardim das flores", "mora em campinas", "meu endereço é ...": o lugar depois sai, mesmo sem palavra de rua.
const ONDE_MORA = /(?<![\p{L}\p{N}])(?:moro|mora|moram|moramos|morava|resido|reside|(?:meu|o|nosso)\s+endere[cç]o\s+d[aoe]\s+(?:obra|casa)\s+(?:é|e|eh)|(?:meu|o|nosso)\s+endere[cç]o\s*(?:é|e|eh|:|fica)|endere[cç]o\s*:)(?:\s+(?:em|no|na|nos|nas|num|numa))?(?![\p{L}\p{N}])/giu;
// Depois de "moro no/na/em", estas não são lugar de endereço: "moro numa casa de 80 m²", "moro no terreno da obra".
const NAO_E_LUGAR = new Set(['casa', 'apartamento', 'apto', 'sobrado', 'terreno', 'lote', 'obra', 'aluguel', 'kitnet', 'edicula', 'fundos', 'frente', 'cima', 'baixo', 'removido']);
const PALAVRA_DO_ENDERECO = /[ \t]+([\p{L}\p{M}\p{N}'’º°/-]+(?:\.\d+)*)/uy;
// O número da casa depois do endereço: ", 123", ", nº 45", "casa 12", "apto 3", "bloco 2", "lote 12", "quadra 3".
const NUMERO_DA_CASA = /(?:[ \t]*,[ \t]*|[ \t]+)((?:(?:casa|n[º°o]\.?|n[uú]mero|num\.?|apto\.?|apartamento|ap\.?|bloco|bl\.?|lote|lt\.?|quadra|qd\.?)[ \t]*)?\d+[a-z]?)(?![\p{L}\p{N}.,]*[ \t]*(?:x|×|por\b|m\b|m2|m²|metros?|cm))/iuy;
// Onde o endereço acaba: o resto da frase continua ("moro na rua tal e quero...", "o muro da rua tem 10 metros").
const FIM_DO_ENDERECO = new Set([
  'e', 'mas', 'que', 'quero', 'queria', 'quer', 'vou', 'vai', 'vamos', 'tem', 'tenho', 'temos', 'tinha', 'como', 'onde',
  'preciso', 'precisa', 'pra', 'para', 'com', 'porque', 'pois', 'aqui', 'ai', 'la', 'eu', 'meu', 'minha', 'nosso',
  'nossa', 'ja', 'so', 'quanto', 'quantos', 'quanta', 'qual', 'fazer', 'faz', 'fica', 'ficou', 'esta', 'estou', 'moro',
  'mora', 'perto', 'ao', 'no', 'na', 'nos', 'nas', 'num', 'numa', 'em', 'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas',
  'ou', 'se', 'foi', 'era', 'sera', 'deu', 'tambem', 'depois', 'antes', 'agora', 'hoje', 'entao',
]);
// Ligação dentro de um nome ("Rua das Flores", "Maria da Silva"): sozinha, não conta como parte do endereço.
const LIGACAO_DO_NOME = new Set(['de', 'da', 'do', 'das', 'dos']);
// Medida logo depois de um número ("de 10 x 25", "2 mil metros"): o endereço acaba antes dela.
const MEDIDA_A_SEGUIR = /^[ \t]*(?:x|×|por[ \t]+\d|m\b|m2|m²|m³|metros?|cm|mil[ \t]+(?:metros?|m\b|m2|m²))/iu;

function fimDoEndereco(t, inicio) {
  let pos = inicio;
  let fim = inicio;
  for (let n = 0; n < 10; n += 1) {
    PALAVRA_DO_ENDERECO.lastIndex = pos;
    const m = PALAVRA_DO_ENDERECO.exec(t);
    if (!m) break;
    const palavra = semAcento(m[1]);
    if (FIM_DO_ENDERECO.has(palavra)) break;
    if (/^\d/.test(palavra) && (MEDIDA_A_SEGUIR.test(t.slice(PALAVRA_DO_ENDERECO.lastIndex)) || /\d[x×]\d/.test(palavra))) break;
    pos = PALAVRA_DO_ENDERECO.lastIndex;
    if (!LIGACAO_DO_NOME.has(palavra)) fim = pos;
  }
  // "Rua das Flores, 123", "jardim das flores, casa 12", "av paulista 1000 nº 4": o número da casa sai junto
  for (let n = 0; fim > inicio && n < 3; n += 1) {
    NUMERO_DA_CASA.lastIndex = fim;
    if (!NUMERO_DA_CASA.exec(t)) break;
    fim = NUMERO_DA_CASA.lastIndex;
  }
  return fim;
}

function tirarEnderecoDepoisDe(t, regra, aceita = () => true) {
  let saida = '';
  let desde = 0;
  for (const m of t.matchAll(regra)) {
    if (m.index < desde) continue;
    const inicio = m.index + m[0].length;
    if (!aceita(t, inicio)) continue;
    const fim = fimDoEndereco(t, inicio);
    if (fim === inicio) continue;
    saida += `${t.slice(desde, inicio)} ${REMOVIDO}`;
    desde = fim;
  }
  return saida + t.slice(desde);
}

/** Depois de "moro no/na/em": a primeira palavra não é palavra de rua (essa tem a vez dela) nem casa, terreno... */
function lugarDepoisDeMorar(t, inicio) {
  PALAVRA_DO_ENDERECO.lastIndex = inicio;
  const m = PALAVRA_DO_ENDERECO.exec(t);
  if (!m) return false;
  const palavra = semAcento(m[1]);
  return !UMA_PALAVRA_DE_ENDERECO.test(m[1]) && !NAO_E_LUGAR.has(palavra) && !FIM_DO_ENDERECO.has(palavra) && !LIGACAO_DO_NOME.has(palavra);
}

function tirarEndereco(t) {
  return tirarEnderecoDepoisDe(tirarEnderecoDepoisDe(t, ENDERECO), ONDE_MORA, lugarDepoisDeMorar);
}

// Valor pago: número (em algarismo ou por extenso) com "mil" ou "milhão" que não vem antes de medida ou quantidade
// ("paguei quinze mil", "gastei 40 mil"; fica "2 mil metros", "10 mil tijolos"), e o número logo depois de gastar,
// dar, cobrar ou custar ("dei 3500 pro pedreiro"; fica "gastei 20 sacos").
const NUMERO_DO_VALOR = '(?:\\d[\\d.,]*|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|[cq]uatorze|catorze'
  + '|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento'
  + '|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s)';
const NUMERO_DO_MIL = `(?:${NUMERO_DO_VALOR}|um|uma|meio)`;
const QUANTIDADE_A_SEGUIR = '(?:metros?|m|m2|m²|m³|cm|mm|km|tijolos?|blocos?|telhas?|litros?|quilos?|kg|pe[cç]as?|unidades?|sacos?|pessoas?'
  + '|dem[aã]os|m[aã]os|camadas?|voltas?|viagens?|vezes|dias?|horas?|semanas?|meses|m[eê]s|anos?|carrinhos?|latas?|baldes?'
  + '|caminh(?:[aã]o|[oõ]es)|quartos?|banheiros?|andares|x|×|por)';
const NAO_E_QUANTIDADE = `(?!(?:\\s+e\\s+${NUMERO_DO_MIL})*\\s*${QUANTIDADE_A_SEGUIR}(?![\\p{L}\\p{N}]))`;
const VALOR_EM_MIL = new RegExp(`(?<![\\p{L}\\p{N}])(?:${NUMERO_DO_MIL}(?:\\s+e\\s+${NUMERO_DO_MIL})*\\s*)?(?:mil|milh(?:[aã]o|[oõ]es)|(?<=\\d\\s?)k)(?:\\s+e\\s+${NUMERO_DO_MIL}(?:\\s+e\\s+${NUMERO_DO_MIL})*)?(?![\\p{L}\\p{N}])${NAO_E_QUANTIDADE}`, 'giu');
const DEPOIS_DE_GASTAR = new RegExp(`(?<![\\p{L}])((?:pag(?:uei|amos|ou|aram|o|ar|ando|amento)|gast(?:ei|amos|ou|aram|o|ar|ando)|dei|demos|cobr(?:ou|aram|a|am|ar|ei|ando)|custou|custaram|investi|investimos|torrei)(?![\\p{L}])\\s+(?:(?:uns|umas|quase|mais\\s+de|menos\\s+de|cerca\\s+de|por\\s+volta\\s+de|em\\s+torno\\s+de|r\\$)\\s*)*)${NUMERO_DO_VALOR}(?:\\s+e\\s+${NUMERO_DO_VALOR})*(?![\\p{L}\\p{N}])${NAO_E_QUANTIDADE}`, 'giu');

// Valor por tempo ou por serviço (conferência de 07/12: "o pedreiro quer 200 por dia", "cobra 150 a diária", "fechou
// 3 mil a empreita"): o número logo antes de "por dia", "a diária", "por semana", "a empreita" sai, com ou sem verbo.
const VALOR_POR_TEMPO = new RegExp(`(?<![\\p{L}\\p{N}.,])(?:${NUMERO_DO_VALOR}|um|uma)(?:\\s+e\\s+${NUMERO_DO_VALOR})*(?=\\s*(?:reais\\s+|conto\\s+|contos\\s+)?(?:por|a|o|na|pela|pelo|de|cada)\\s+(?:dia|di[aá]ria|semana|quinzena|m[eê]s|hora|empreita(?:da)?|servi[cç]o|empreitada)(?![\\p{L}\\p{N}]))`, 'giu');
// Palavra de dinheiro no mesmo trecho (entre vírgulas ou pontos): "meu orçamento é 50000", "o orçamento deu 80000",
// "tenho 30000 pra gastar", "quero gastar até 15000 na piscina". Ali, o número solto (sem medida nem quantidade
// depois e fora de "6 por 4") é dinheiro e sai.
const PALAVRA_DE_DINHEIRO = /(?<![\p{L}\p{N}])(?:or[cç]amentos?|or[cç]ad[oa]s?|gast(?:o|os|ar|ei|amos|ou|aram|ando|ou)|invest(?:ir|i|imos|iu|imento|imentos)|pag(?:ar|uei|o|ou|amos|aram|ando|amento|amentos)|cust(?:o|os|a|am|ar|ou|aram|aria)|pre[cç]os?|valor(?:es)?|di[aá]rias?|empreit(?:a|ada|eiro)|cobr(?:a|am|ar|ou|aram|ei|ando)|sal[aá]rios?|grana|dinheiro|verba|economias?|financiamento|financiar|parcelas?|empr[eé]stimo|reais|contos|pilas|bolso)(?![\p{L}\p{N}])/iu;
const NUMERO_SOLTO = /(?<![\p{L}\p{N}.,])\d(?:[\d.,]*\d)?(?![\p{L}\p{N}])/gu;
const QUANTIDADE_LOGO_DEPOIS = new RegExp(`^(?:\\s+e\\s+${NUMERO_DO_MIL})*\\s*${QUANTIDADE_A_SEGUIR}(?![\\p{L}\\p{N}])`, 'iu');
const MEDIDA_LOGO_ANTES = /\d\s*(?:x|×|por|vezes)\s*$/iu;

/** O trecho da frase em volta da posição: até a vírgula, o ponto, o ponto e vírgula ou o fim (a vírgula do número fica). */
function trechoEmVolta(t, inicio, fim) {
  const separa = (i) => /[;!?\n]/.test(t[i]) || (/[.,]/.test(t[i]) && !(/\d/.test(t[i - 1] || '') && /\d/.test(t[i + 1] || '')));
  let a = inicio;
  while (a > 0 && !separa(a - 1)) a -= 1;
  let b = fim;
  while (b < t.length && !separa(b)) b += 1;
  return t.slice(a, b);
}

function tirarNumeroDeDinheiro(t) {
  return t.replace(NUMERO_SOLTO, (numero, i) => {
    const depois = t.slice(i + numero.length);
    if (QUANTIDADE_LOGO_DEPOIS.test(depois) || MEDIDA_LOGO_ANTES.test(t.slice(0, i))) return numero;
    return PALAVRA_DE_DINHEIRO.test(trechoEmVolta(t, i, i + numero.length)) ? REMOVIDO : numero;
  });
}

// Telefone dito por extenso ("nove nove oito sete seis cinco quatro três dois um"): 8 algarismos ou mais seguidos,
// por extenso ou misturados com número, saem.
const ALGARISMO_FALADO = /(?<![\p{L}\p{N}])(?:zero|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|meia|sete|oito|nove|\d+)(?![\p{L}\p{N}])/giu;

function tirarNumeroPorExtenso(t) {
  const corridas = [];
  let atual = null;
  for (const m of t.matchAll(ALGARISMO_FALADO)) {
    const digitos = /^\d/.test(m[0]) ? m[0].length : 1;
    if (atual && /^[ \t,.-]{1,3}$/.test(t.slice(atual.fim, m.index))) {
      atual.fim = m.index + m[0].length;
      atual.digitos += digitos;
      atual.palavras += /^\d/.test(m[0]) ? 0 : 1;
    } else {
      if (atual) corridas.push(atual);
      atual = { inicio: m.index, fim: m.index + m[0].length, digitos, palavras: /^\d/.test(m[0]) ? 0 : 1 };
    }
  }
  if (atual) corridas.push(atual);
  let saida = t;
  for (const c of corridas.reverse()) {
    if (c.digitos >= 8 && c.palavras >= 2) saida = `${saida.slice(0, c.inicio)}${REMOVIDO}${saida.slice(c.fim)}`;
  }
  return saida;
}

// E-mail e Pix ditos por extenso ("ana arroba gmail ponto com"; "meu pix é ana arroba gmail ponto com").
const EMAIL_POR_EXTENSO = /(?:\[removido\]|(?<![\p{L}\p{N}])[\p{L}\p{N}._-]+)\s+arroba\s+[\p{L}\p{N}._-]+(?:\s+ponto\s+[\p{L}]{2,8})*/giu;
const PIX_POR_EXTENSO = /((?<![\p{L}\p{N}])pix(?:\s+(?:é|e|eh|:|=|da|do|de))?)\s+[^,;!?\n]*?(?:arroba|ponto\s+(?:com|br|net|org))[^,;!?\n]*/giu;

// Fiscal, 07/12 (2ª volta): valor pago sem "R$", sem "mil" e sem verbo de pagar ("já mandei 900 pro pedreiro", "ele
// fechou por 12000 a piscina", "combinei 2500", "dei entrada de 1500", "paguei metade, 2000", "o pedreiro quer 200",
// "foi 1500 a mão de obra", "transferi 500"). Na dúvida só vai o número que é MEDIDA ou QUANTIDADE: com a unidade logo
// depois ("6 m", "24 m²", "3 quartos", "20 sacos", "2 mil metros"), no par "6 por 4" / "6 x 4" / "8 metros por 5",
// logo depois de largura, comprimento, altura, fundo, frente, lado, área, mede, ou o resultado "6 vezes 4 deu 24". O
// resto (em algarismo, ou por extenso de dez para cima: "novecentos", "cento e cinquenta") vira [removido]: as medidas
// da tela já vão pelo contexto (contextoParaIA).
const GRANDE_POR_EXTENSO = 'dez|onze|doze|treze|[cq]uatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta'
  + '|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s'
  + '|setecent[oa]s|oitocent[oa]s|novecent[oa]s';
const PEQUENO_POR_EXTENSO = 'um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|meia|meio';
const QUALQUER_POR_EXTENSO = `(?:${GRANDE_POR_EXTENSO}|${PEQUENO_POR_EXTENSO})`;
const UNIDADE_DA_DUVIDA = '(?:metros?|mts?|m|m2|m²|m³|cm|mm|km|cent[ií]metros?|mil[ií]metros?|quil[oô]metros?|polegadas?|h|hs|horas?|min'
  + '|minutos?|tijolos?|blocos?|telhas?|litros?|l|quilos?|kg|toneladas?|pe[cç]as?|unidades?|sacos?|pessoas?|dem[aã]os|m[aã]os|camadas?'
  + '|voltas?|viagens?|vezes|dias?|semanas?|meses|m[eê]s|anos?|carrinhos?|latas?|baldes?|caminh(?:[aã]o|[oõ]es)|quartos?|banheiros?'
  + '|su[ií]tes?|lavabos?|andares|andar|pavimentos?|c[oô]modos?|salas?|vagas?|carros?|portas?|janelas?|degraus?|lados?|paredes?'
  + '|pontos?|tomadas?|l[aâ]mpadas?|fiadas?|graus?|pisos?|pilares?|vigas?|colunas?|furos?|caixas?|rolos?|placas?|barras?|varas?'
  + '|filhos?|filhas?|moradores?|crian[cç]as?|piscinas?|churrasqueiras?|cadeiras?|mesas?|°|º|ª)';
const MEDIDA_DEPOIS_NA_DUVIDA = new RegExp(
  `^(?:\\s*(?:e|ou|a|at[eé])\\s+(?:\\d[\\d.,]*|${QUALQUER_POR_EXTENSO}))*\\s*(?:(?:mil|milh(?:[aã]o|[oõ]es))\\s+(?:de\\s+)?)?${UNIDADE_DA_DUVIDA}(?![\\p{L}\\p{N}])`
  + `|^\\s*(?:x|×|por|vezes)\\s*(?:\\d|(?:${QUALQUER_POR_EXTENSO})(?![\\p{L}\\p{N}]))`
  + '|^\\s*(?:de|na|no)\\s+(?:largura|comprimento|altura|fundos?|frente|profundidade|lados?|p[eé][\\s-]direito|di[aâ]metro|espessura|raio)(?![\\p{L}\\p{N}])',
  'iu',
);
const MEDIDA_ANTES_NA_DUVIDA = new RegExp(
  `(?:\\d[\\d.,]*|(?<![\\p{L}\\p{N}])${QUALQUER_POR_EXTENSO})\\s*(?:metros?|mts?|m|cm)?\\s*(?:x|×|por|vezes)\\s*$`
  + '|(?<![\\p{L}\\p{N}])(?:largura|comprimento|altura|fundos?|frente|profundidade|lados?|p[eé][\\s-]direito|di[aâ]metro|espessura|raio|[aá]rea'
  + '|metragem|tamanho|medida|medidas|mede|medem|mediu|medi|medindo|medimos)\\s*(?:(?:de|da|do|é|e|eh|tem|com|:|=|uns|umas|quase|cerca\\s+de'
  + '|mais\\s+ou\\s+menos|aproximadamente)\\s*)*$'
  + '|\\d[\\d.,]*\\s*(?:x|×|vezes|por)\\s*\\d[\\d.,]*\\s*(?:deu|d[aá]|=|é|e|eh|fica|ficou|s[aã]o|daria)\\s*$'
  // a bitola ou a espessura do material: "bloco de 14", "cano de 100", "ferro de 10", "parede de 15"
  + '|(?<![\\p{L}\\p{N}])(?:blocos?|tijolos?|canos?|tubos?|ferros?|vergalh(?:[aã]o|[oõ]es)|fios?|cabos?|paredes?|lajes?|vigas?|pilares?'
  + '|muros?|telhas?|caixas?(?:\\s+d\\W?[aá]gua)?)\\s+de\\s*$',
  'iu',
);
// Mesmo depois de medida, o número seguido de dinheiro ou de "o metro", "por metro", "cada" é preço: sai.
const PRECO_DEPOIS_NA_DUVIDA = /^\s*(?:reais|real|contos?|pilas?|centavos?|(?:o|a|por|cada|pelo|pela|no|na)\s+(?:metro|m2|m²|m\b|unidade|pe[cç]a|saco|milheiro|metro\s+quadrado|dia|di[aá]ria|semana|m[eê]s|hora|servi[cç]o|empreita\w*)|cada\b)/iu;
const NUMERO_NA_DUVIDA = /(?<![\p{L}\p{N}.,])\d(?:[\d.,]*\d)?(?!\p{N})/gu;
const GRANDE_NA_DUVIDA = new RegExp(`(?<![\\p{L}\\p{N}])(?:${GRANDE_POR_EXTENSO})(?:\\s+e\\s+${QUALQUER_POR_EXTENSO})*(?![\\p{L}\\p{N}])`, 'giu');

function eMedida(t, inicio, fim) {
  const depois = t.slice(fim, fim + 60);
  if (PRECO_DEPOIS_NA_DUVIDA.test(depois)) return false;
  return MEDIDA_DEPOIS_NA_DUVIDA.test(depois) || MEDIDA_ANTES_NA_DUVIDA.test(t.slice(Math.max(0, inicio - 60), inicio));
}

function tirarNumeroQueNaoEMedida(t) {
  const porExtenso = t.replace(GRANDE_NA_DUVIDA, (numero, i, todo) => (eMedida(todo, i, i + numero.length) ? numero : REMOVIDO));
  return porExtenso.replace(NUMERO_NA_DUVIDA, (numero, i, todo) => (eMedida(todo, i, i + numero.length) ? numero : REMOVIDO));
}

function tirarValor(t) {
  return tirarNumeroQueNaoEMedida(tirarNumeroDeDinheiro(t
    .replace(PIX_POR_EXTENSO, (trecho, antes) => `${antes} ${REMOVIDO}`)
    .replace(EMAIL_POR_EXTENSO, REMOVIDO)
    .replace(VALOR_EM_MIL, REMOVIDO)
    .replace(DEPOIS_DE_GASTAR, (trecho, antes) => `${antes}${REMOVIDO}`)
    .replace(VALOR_POR_TEMPO, REMOVIDO)));
}

// Nome de fora com letra maiúscula, a mesma regra de temNomeDeFora (js/nucleo/assistente-validar.js; fiscal, 07/12):
// - no meio da frase, UMA palavra com maiúscula que não é do app nem sigla já é nome ("quem mede é o Bira", "a obra do
//   Carlos tem 30 m2");
// - no começo da frase, duas ou mais palavras com maiúscula, a primeira de fora do app ("Maria da Silva vai...",
//   "Carla Exemplo disse...");
// - depois de um nome, as palavras seguintes com maiúscula entram no nome mesmo que o app as use ("a Carla Exemplo
//   disse", "o João Campos"), com as ligações do meio ("Maria da Silva").
// Ficam os nomes do app com maiúscula ("Área Gourmet", "Medir pela foto", "Sei Só A Área") e a sigla curta ("PVC").
const PALAVRAS_COMUNS = Object.freeze([
  'oi', 'ola', 'bom', 'boa', 'dia', 'tarde', 'noite', 'tudo', 'bem', 'obrigado', 'obrigada', 'por', 'favor', 'eu', 'meu',
  'minha', 'nosso', 'nossa', 'voce', 'voces', 'ele', 'ela', 'quero', 'queria', 'preciso', 'como', 'onde', 'quando',
  'quanto', 'qual', 'que', 'o', 'a', 'os', 'as', 'um', 'uma', 'e', 'na', 'no', 'em', 'para', 'pra', 'com', 'sem', 'sim',
  'nao', 'senhor', 'senhora', 'dona', 'seu', 'sua', 'casa', 'obra', 'area', 'lazer', 'piscina', 'churrasqueira',
  'gourmet', 'garagem', 'quarto', 'sala', 'cozinha', 'banheiro', 'varanda', 'muro', 'calculadora', 'app', 'ia', 'sei',
  'so', 'medir', 'pela', 'foto', 'outra', 'tipo', 'padrao', 'simples', 'medio', 'alto', 'segunda', 'terca', 'quarta',
  'quinta', 'sexta', 'sabado', 'domingo', 'janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto',
  'setembro', 'outubro', 'novembro', 'dezembro', 'whatsapp', 'pix', 'cpf', 'cnpj', 'claude', 'assistente',
  ...(semAcento(NOME).match(/[a-z0-9]+/g) || []),
  // as palavras de endereço ("Moro na Rua [removido]") e os tratamentos ("o Sr. [removido]") não são nome
  'rua', 'avenida', 'av', 'travessa', 'alameda', 'estrada', 'rodovia', 'praca', 'viela', 'beco', 'bairro', 'vila', 'parque',
  'residencial', 'conjunto', 'condominio', 'loteamento', 'sitio', 'chacara', 'fazenda', 'cep', 'sr', 'sra', 'srta', 'dr', 'dra',
  'prof', 'profa', 'eng', 'arq',
]);
// Nomes de gente que também são palavras do app ou do dia a dia: com maiúscula, contam como nome ("a Graça disse", "o
// Campos mediu", "a Rosa quer piscina").
const NOMES_QUE_SAO_PALAVRAS = new Set([
  'graca', 'campos', 'dias', 'rosa', 'clara', 'luz', 'flor', 'socorro', 'gloria', 'vitoria', 'paz', 'neves', 'reis', 'cruz',
  'leite', 'pinto', 'rios', 'matos', 'fontes', 'franco', 'leal', 'serra', 'vale', 'rocha', 'pedra', 'monte', 'bastos', 'ramos',
  'sales', 'barros', 'pires', 'lago', 'porto', 'branca', 'prado', 'aurora', 'esperanca', 'dores', 'penha', 'fatima',
  'conceicao', 'aparecida', 'exemplo', 'lima', 'costa', 'pereira', 'oliveira', 'moreira', 'silva', 'santos', 'souza', 'sousa',
  'ferreira', 'alves', 'ribeiro', 'martins', 'barbosa', 'duarte', 'teixeira', 'mendes', 'nunes', 'vieira', 'cardoso',
  'castro', 'freitas', 'pinheiro', 'machado', 'moura', 'araujo', 'bonfim', 'amparo', 'carmo', 'gracas', 'angela',
  // "ze" é o nome do assistente (Seu Zé) e também nome de gente: na dúvida, conta como nome (a barra tira o chamado antes)
  'ze',
]);
let vocabularioBase = null;

function palavrasConhecidas(banco) {
  if (!vocabularioBase) {
    vocabularioBase = new Set(PALAVRAS_COMUNS);
    for (const c of COMANDOS) {
      for (const t of [c.nome, ...(Array.isArray(c.sinonimos) ? c.sinonimos : [])]) {
        for (const p of semAcento(t).match(/[a-z0-9]+/g) || []) vocabularioBase.add(p);
      }
    }
    // "ze" vem do nome do assistente (Seu Zé), mas é também nome de gente: não entra como palavra do app.
    vocabularioBase.delete('ze');
  }
  if (!objeto(banco)) return vocabularioBase;
  const saida = new Set(vocabularioBase);
  for (const p of vocabularioDoApp(banco)) if (p !== 'ze') saida.add(p);
  return saida;
}

function tirarNomes(t, conhecidas) {
  const palavras = [...t.matchAll(/[\p{L}][\p{L}\p{M}'’-]*/gu)];
  const sigla = (p) => p.length <= 4 && p === p.toUpperCase();
  const comMaiuscula = (p) => /^\p{Lu}/u.test(p) && !sigla(p);
  const deFora = (p) => {
    const normal = semAcento(p).replace(/['’-].*$/, '');
    return !conhecidas.has(normal) || NOMES_QUE_SAO_PALAVRAS.has(normal);
  };
  const nome = (p) => comMaiuscula(p) && deFora(p);
  const soEspaco = (a, b) => /^[ \t]+$/.test(t.slice(a.index + a[0].length, b.index));
  const noComeco = (m) => {
    const antes = t.slice(0, m.index).trimEnd();
    // o ponto de "Sr.", "Dr." e "Av." não acaba a frase ("o Sr. Bira")
    if (/(?<![\p{L}\p{N}])(?:sr|sra|srta|dr|dra|prof|profa|eng|arq|av)\.$/iu.test(antes)) return false;
    return !antes || /[.!?:;•\-–—"“”'(]$/.test(antes);
  };
  const trechos = [];
  let i = 0;
  while (i < palavras.length) {
    if (!nome(palavras[i][0])) { i += 1; continue; }
    let fim = i;
    let quantos = 1;
    let j = i + 1;
    while (j < palavras.length && soEspaco(palavras[j - 1], palavras[j])) {
      // depois de um nome, a palavra com maiúscula segue no nome, mesmo que o app a use ("Carla Exemplo")
      if (comMaiuscula(palavras[j][0])) { fim = j; quantos += 1; j += 1; continue; }
      if (LIGACAO_DO_NOME.has(palavras[j][0]) && j + 1 < palavras.length && comMaiuscula(palavras[j + 1][0])
        && soEspaco(palavras[j], palavras[j + 1])) { j += 1; continue; }
      break;
    }
    // no meio da frase basta uma palavra; no começo, só com outra de maiúscula junto (o começo da frase tem maiúscula)
    if (quantos >= 2 || !noComeco(palavras[i])) trechos.push([palavras[i].index, palavras[fim].index + palavras[fim][0].length]);
    i = fim + 1;
  }
  let saida = t;
  for (const [ini, fim] of trechos.reverse()) saida = `${saida.slice(0, ini)}${REMOVIDO}${saida.slice(fim)}`;
  return saida;
}

/**
 * A dúvida que vai para a IA: até DUVIDA_MAXIMA letras, sem CPF, CNPJ, telefone, e-mail, chave Pix, valor em dinheiro,
 * senha e nome das pessoas da obra (filtrarTexto), sem endereço (rua, bairro, sítio, CEP..., em maiúscula ou
 * minúscula, com o número; também "av", "jardim", "residencial", "parque" e o lugar depois de "moro em/no/na"), sem
 * valor de dinheiro ("quinze mil", "40 mil", "dei 3500", "200 por dia" e o número solto na frase que fala de
 * orçamento, gastar, pagar, cobrar), sem telefone e Pix por extenso ("onze nove oito...", "ana arroba gmail ponto
 * com"), sem nome de fora (duas palavras seguidas com maiúscula que não são do app) e sem os sinais < e > (a dúvida vai
 * entre as marcas de dado). Ficam as medidas ("6 por 4", "lote de 10 x 25", "2 mil metros", "casa de 80 m²") e o que
 * a pessoa quer fazer ("moro numa casa de 80 m²"). Vazio quando não sobra nenhuma letra além das marcas de removido.
 * @param {unknown} texto
 * @param {string[]} [pessoas] nomes de quem é da equipe ou da obra
 * @param {{banco?: unknown}} [opcoes] banco: dados/ajuda.json, para conhecer mais nomes do app (sem ele, os nomes das
 *   funções de js/comandos.js e as palavras comuns)
 * @returns {string}
 */
export function duvidaParaIA(texto, pessoas = [], opcoes = {}) {
  const curto = Array.from(String(texto ?? '')).slice(0, DUVIDA_MAXIMA).join('').replace(/[<>]/g, ' ');
  let limpo = filtrarTexto(tirarNumeroPorExtenso(curto), pessoas);
  limpo = tirarNomes(tirarValor(tirarEndereco(limpo)), palavrasConhecidas(objeto(opcoes) ? opcoes.banco : null));
  limpo = limpo.replace(/\[removido\](?:[\s.,-]*\[removido\])+/g, REMOVIDO).replace(/[ \t]+/g, ' ').trim();
  return /\p{L}/u.test(limpo.split(REMOVIDO).join(' ')) ? limpo : '';
}

/**
 * As palavras de todos os textos do banco e dos nomes das funções do app (sem acento, minúsculas). A conferência da
 * resposta da IA usa para saber que "Piscina", "Outra" ou "Tijolos" são nomes do app, não marca nem pessoa.
 * @returns {Set<string>}
 */
export function vocabularioDoApp(banco) {
  const b = prepararBanco(banco);
  const saida = new Set();
  const juntar = (t) => {
    for (const p of String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]+/g) || []) saida.add(p);
  };
  const variante = (v) => {
    if (!v) return;
    juntar(v.resposta);
    for (const p of v.perguntas || []) { juntar(p.pergunta); juntar(p.resposta); variante(p.depoisDaJuncao); }
  };
  for (const a of b.assuntos) {
    juntar(a.titulo);
    juntar(a.resposta);
    for (const p of a.perguntas) { juntar(p.pergunta); juntar(p.resposta); variante(p.depoisDaJuncao); }
    variante(a.depoisDaJuncao);
  }
  for (const d of Object.values(b.destinos)) juntar(d.nome);
  // A entrada do espaço da Comunidade (foraDosGrupos) fica de fora: o nome dela leva o nome do app, que aqui tem que
  // continuar sendo marca (a resposta da IA não fala do app pelo nome).
  for (const c of COMANDOS) if (!c.foraDosGrupos) juntar(c.nome);
  return saida;
}

// ───────────────────────── conferência do banco ─────────────────────────

/** Frases de um texto (o fim é ponto, exclamação ou interrogação seguido de espaço ou do fim). */
export function frasesDoTexto(t) {
  return String(t ?? '').split(/(?<=[.!?])\s+(?=\S)/).map((f) => f.trim()).filter(Boolean);
}

/** Palavras de estrutura: o texto que fala delas termina com "Confirme com o engenheiro." (regra 8). */
export const PALAVRAS_DE_ESTRUTURA = /\b(estruturas?|estrutural|estruturais|vigas?|pilar(es)?|lajes?|funda[cç](ao|ão|oes|ões)|sapatas?|baldrames?|ferragens?|armadura|estacas?|radier|concreto armado)\b/iu;
/** A frase que acompanha qualquer explicação de estrutura. */
export const CONFIRME_COM_O_ENGENHEIRO = 'Confirme com o engenheiro.';

const PROIBIDAS_NO_BANCO = [
  [/R\s?\$/u, 'valor em reais'],
  [/\d\s*(reais|real|centavos)\b/iu, 'valor em reais'],
  [/<|>/u, 'marcação'],
  [/https?:|www\.|\.com\b/iu, 'endereço de site'],
  [/\b(lei|leis|norma|normas|nbr|abnt|decreto|portaria|obrigat[oó]ri[oa]s?|prazos?|multas?|exig\w*|alvar[aá]s?|licen[cç]as?|habite-se|aprova[cç][aã]o\s+(?:na|da|pela)\s+prefeitura)\b/iu, 'lei, norma, prazo ou obrigação'],
  // "alvará" com acento: o \b do JavaScript não vê o fim da palavra depois do "á" (achado de 19/12/2026)
  [/\balvar[aá]s?(?![\p{L}\p{N}])/iu, 'lei, norma, prazo ou obrigação'],
  [/\b(recomendo|recomendamos|sugiro|sugerimos|aconselho|indico|indicamos|prefira|opte)\b/iu, 'recomendação'],
];

// Na orientação geral o app dá o nome dos papéis (alvará, licença, habite-se, ART, RRT, CNO), mas continua sem dizer
// que algo é obrigatório, proibido ou dispensado, sem multa, sem alíquota e sem citar artigo no texto (a fonte fica
// no campo `fontes`). Número só com "pode mudar".
const PROIBIDAS_NA_ORIENTACAO = [
  ...PROIBIDAS_NO_BANCO.filter(([, nome]) => nome !== 'lei, norma, prazo ou obrigação'),
  [/\b(lei|leis|norma|normas|nbr|abnt|decreto|portaria|resolu[cç][aã]o|legisla\w*|obrigat[oó]ri\w*|proibid\w*|prazos?|multas?|exig\w*|al[ií]quotas?|isen[tç]\w*|dispensad\w*)\b/iu, 'lei, norma, prazo ou obrigação'],
];

function conferirTexto(t, onde, problemas, orientacao = false) {
  for (const [padrao, nome] of orientacao ? PROIBIDAS_NA_ORIENTACAO : PROIBIDAS_NO_BANCO) if (padrao.test(t)) problemas.push(`${onde}: ${nome}`);
  if (orientacao && /\d/.test(t) && !/pode mudar/i.test(t) && !onde.endsWith('(título)')) problemas.push(`${onde}: número sem "pode mudar"`);
  if (orientacao && !onde.endsWith('(título)') && !/\bconfirme\b/iu.test(t)) problemas.push(`${onde}: orientação sem "Confirme"`);
  if (t.includes(NOME)) problemas.push(`${onde}: o nome do app escrito à mão`);
  if (PALAVRAS_DE_ESTRUTURA.test(t) && !t.includes(CONFIRME_COM_O_ENGENHEIRO)) problemas.push(`${onde}: estrutura sem "${CONFIRME_COM_O_ENGENHEIRO}"`);
}

/**
 * Confere dados/ajuda.json: formato, tamanhos (2 a 4 frases, 3 a 5 perguntas), chaves, destinos e lugares que existem,
 * caminhos da junção conhecidos e as regras de texto (sem preço, sem marcação, sem site, sem lei, norma, prazo ou
 * "obrigatório", sem recomendação, sem o nome do app escrito à mão, estrutura com "Confirme com o engenheiro.").
 * @param {unknown} json
 * @returns {string[]} os problemas (vazio quando está tudo certo)
 */
export function conferirBanco(json) {
  const problemas = [];
  if (!objeto(json) || !Array.isArray(json.assuntos) || !json.assuntos.length) return ['sem assuntos'];
  const b = prepararBanco(json);
  if (b.assuntos.length !== json.assuntos.length) problemas.push('assunto sem chave, título ou resposta, ou chave repetida');
  const caminhos = objeto(json.caminhos) ? Object.keys(json.caminhos) : [];
  for (const c of caminhos) if (!CAMINHOS_DA_JUNCAO.includes(c)) problemas.push(`caminho desconhecido: ${c}`);
  for (const c of Array.isArray(json.caminhosLigados) ? json.caminhosLigados : []) if (!caminhos.includes(c)) problemas.push(`caminho ligado desconhecido: ${c}`);
  for (const [chave, d] of Object.entries(objeto(json.destinos) ? json.destinos : {})) if (!b.destinos[chave]) problemas.push(`destino ${chave}: formato (${JSON.stringify(d).slice(0, 60)})`);
  const todos = [...caminhos];
  const destinoValido = (chave) => Boolean(comandoDaChave(chave) || b.destinos[chave]);
  const lugarValido = (lugar) => LUGARES_DA_CALCULADORA.includes(lugar) || OUTROS_LUGARES.includes(lugar) || destinoValido(lugar);
  const lugares = new Map();
  json.assuntos.forEach((bruto, i) => {
    const onde = objeto(bruto) && typeof bruto.chave === 'string' ? bruto.chave : `assunto ${i + 1}`;
    const a = objeto(bruto) ? b.porChave.get(bruto.chave) : null;
    if (!a) return;
    const frases = frasesDoTexto(a.resposta).length;
    if (frases < FRASES_DA_RESPOSTA.minimo || frases > FRASES_DA_RESPOSTA.maximo) problemas.push(`${onde}: resposta com ${frases} frases`);
    const n = a.perguntas.length;
    if (n < PERGUNTAS_POR_ASSUNTO.minimo || n > PERGUNTAS_POR_ASSUNTO.maximo) problemas.push(`${onde}: ${n} perguntas`);
    if (Array.isArray(bruto.perguntas) && bruto.perguntas.length !== n) problemas.push(`${onde}: pergunta sem texto ou sem resposta`);
    if (bruto.irPara !== undefined && bruto.irPara !== null && !destinoValido(bruto.irPara)) problemas.push(`${onde}: irPara ${bruto.irPara} não existe`);
    if (!a.palavras.length) problemas.push(`${onde}: sem palavras`);
    for (const c of Array.isArray(bruto.contexto) ? bruto.contexto : []) if (!CONTEXTOS.includes(c)) problemas.push(`${onde}: contexto ${c} desconhecido`);
    for (const r of Array.isArray(bruto.relacionados) ? bruto.relacionados : []) if (r === a.chave || !json.assuntos.some((x) => objeto(x) && x.chave === r)) problemas.push(`${onde}: relacionado ${r}`);
    for (const lugar of Array.isArray(bruto.lugares) ? bruto.lugares : []) {
      if (!lugarValido(lugar)) problemas.push(`${onde}: lugar ${lugar} não existe`);
      if (lugares.has(lugar)) problemas.push(`${onde}: lugar ${lugar} já é de ${lugares.get(lugar)}`);
      else lugares.set(lugar, onde);
    }
    const orientacao = a.orientacao;
    if (bruto.orientacao !== undefined && typeof bruto.orientacao !== 'boolean') problemas.push(`${onde}: orientacao tem de ser true ou false`);
    if (Array.isArray(bruto.fontes) && bruto.fontes.length !== a.fontes.length) problemas.push(`${onde}: fonte sem título, sem data ou fora de site oficial`);
    if (orientacao && !a.fontes.length) problemas.push(`${onde}: orientação sem fonte`);
    if (orientacao && (a.depoisDaJuncao || a.perguntas.some((p) => p.depoisDaJuncao))) problemas.push(`${onde}: orientação com depoisDaJuncao`);
    conferirTexto(a.titulo, `${onde} (título)`, problemas, orientacao);
    conferirTexto(a.resposta, `${onde} (resposta)`, problemas, orientacao);
    const conferirPerguntas = (lista, prefixo) => lista.forEach((p, j) => {
      conferirTexto(p.resposta, `${prefixo} pergunta ${j + 1}`, problemas, orientacao);
      if (p.irPara && !destinoValido(p.irPara)) problemas.push(`${prefixo} pergunta ${j + 1}: irPara ${p.irPara} não existe`);
      if (p.depoisDaJuncao) {
        if (p.depoisDaJuncao.resposta) conferirTexto(p.depoisDaJuncao.resposta, `${prefixo} pergunta ${j + 1} (junção)`, problemas);
        if (p.depoisDaJuncao.irPara && !destinoValido(p.depoisDaJuncao.irPara)) problemas.push(`${prefixo} pergunta ${j + 1} (junção): irPara ${p.depoisDaJuncao.irPara}`);
      }
    });
    conferirPerguntas(a.perguntas, onde);
    const juncoes = [bruto.depoisDaJuncao, ...(Array.isArray(bruto.perguntas) ? bruto.perguntas.map((p) => objeto(p) && p.depoisDaJuncao) : [])].filter(Boolean);
    for (const j of juncoes) if (!objeto(j) || !todos.includes(j.caminho)) problemas.push(`${onde}: depoisDaJuncao sem caminho conhecido`);
    const v = a.depoisDaJuncao;
    if (v) {
      if (v.resposta) {
        conferirTexto(v.resposta, `${onde} (junção)`, problemas);
        const f = frasesDoTexto(v.resposta).length;
        if (f < FRASES_DA_RESPOSTA.minimo || f > FRASES_DA_RESPOSTA.maximo) problemas.push(`${onde} (junção): resposta com ${f} frases`);
      }
      if (v.irPara && !destinoValido(v.irPara)) problemas.push(`${onde} (junção): irPara ${v.irPara} não existe`);
      if (v.perguntas) {
        if (v.perguntas.length < PERGUNTAS_POR_ASSUNTO.minimo || v.perguntas.length > PERGUNTAS_POR_ASSUNTO.maximo) problemas.push(`${onde} (junção): ${v.perguntas.length} perguntas`);
        conferirPerguntas(v.perguntas, `${onde} (junção)`);
      }
    }
  });
  return problemas;
}
