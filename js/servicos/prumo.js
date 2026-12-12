// Cliente do Prumo e do crédito para a obra (só no modo servidor).
// O cálculo do Prumo fica SÓ no servidor. Este arquivo é publicado: aqui não há fórmula, pesos, dimensões, motivos
// nem lista de sinais. O app só pede o número, o nível, a semana e a evolução (a lista fechada da API), os pedidos da
// pessoa (revisão, critérios, "não quero o Prumo", "quero de novo") e as autorizações do crédito.
//
// A função que fala com o servidor vem de fora (configurarPrumo), ligada pela junção no cliente do servidor.
// Sem servidor ou sem conta, nenhuma função fala com o servidor nem lança erro: devolvem { semConta: true }
// (e semServidor: true quando o app está sem servidor). Sem a rota da política de privacidade (configurarPrumo
// `politica`), o Prumo não existe no app: nada aparece e nada é pedido ao servidor (só ver e retirar autorizações). O único arquivo que o cliente lê por conta própria é o
// dados/instalacao.json do próprio app (a chave do crédito; veja lerInstalacao).
//
// Contrato de `chamar(metodo, caminho, corpo?)` (caminho com o prefixo: '/v1/prumo'):
//   - resolve com { status, corpo } para qualquer resposta HTTP (aceita `dados` ou `json` no lugar de `corpo`);
//     ou resolve só com o corpo JSON de uma resposta 2xx;
//   - rejeita com um erro que tem `status` (e `corpo`, ou `erro` com o código) para resposta de erro;
//   - rejeita sem `status` quando não houve resposta (sem internet, servidor fora).
//
// Demonstração (chave `prumoDemo` da instalação, sem servidor): js/servicos/prumo-na-nuvem.js liga aqui uma `chamar` de
// mentira (js/servicos/prumo-demonstracao.js) com `demonstracao: true`. Os números são os fixos de dados/prumo-demo.json;
// as telas mostram o selo "demonstração" (emDemonstracao) e o crédito vale como ligado. Trocar a `chamar` sem
// `demonstracao: true` sai da demonstração.
//
// Guarda a última resposta de meuPrumo() em "goi-prumo" (js/dados.js, dados.local): fora do backup e do sync, e
// "Apagar os dados" apaga. Ela é da conta que pediu: outra conta no mesmo aparelho não a vê.

import { ehDia, diasEntre } from '../nucleo/datas.js';
import * as tempo from '../tempo.js';

// ───────────────────────── listas fechadas ─────────────────────────

/** Situações do Prumo que a pessoa vê. */
export const SITUACOES = Object.freeze(['com-prumo', 'sem-prumo-ainda', 'desligado']);

/** Os níveis, na ordem das fases da obra, com o nome que aparece na tela. */
export const NIVEIS = Object.freeze([
  Object.freeze({ id: 'alicerce', nome: 'Alicerce' }),
  Object.freeze({ id: 'parede', nome: 'Parede' }),
  Object.freeze({ id: 'laje', nome: 'Laje' }),
  Object.freeze({ id: 'telhado', nome: 'Telhado' }),
  Object.freeze({ id: 'acabamento', nome: 'Acabamento' }),
  Object.freeze({ id: 'chave-na-mao', nome: 'Chave na mão' }),
]);
const IDS_DOS_NIVEIS = NIVEIS.map((n) => n.id);

/** Nome do nível para a tela ('telhado' → 'Telhado'); nível desconhecido: ''. */
export function nomeDoNivel(nivel) {
  const n = NIVEIS.find((x) => x.id === nivel);
  return n ? n.nome : '';
}

/** Posição do nível (1 a 6); desconhecido: 0. */
export function faseDoNivel(nivel) {
  return IDS_DOS_NIVEIS.indexOf(nivel) + 1;
}

/** Pedidos que a pessoa pode fazer sobre o Prumo. Só revisão e critérios levam texto. */
export const TIPOS_DE_PEDIDO = Object.freeze(['revisao', 'criterios', 'oposicao', 'retomar']);
const COM_TEXTO = Object.freeze(['revisao', 'criterios']);
/** Tamanho máximo do texto de um pedido. */
export const MAXIMO_DO_TEXTO = 500;

/** No máximo tantas semanas na evolução. */
export const SEMANAS_NA_EVOLUCAO = 26;

const CHAVE_LOCAL = 'prumo';
const CHAVE_DAS_AUTORIZACOES = 'prumo-autorizacoes';
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;

// ───────────────────────── configuração (a junção liga) ─────────────────────────

const PADRAO = Object.freeze({
  chamar: null,
  temServidor: () => false,
  temConta: () => false,
  lerInstalacao: null,
  guarda: null,
  rotaDeEntrar: 'entrar',
  politica: null,
  prumoNoServidor: () => null,
  contaApagada: () => false,
  demonstracao: false,
});

let config = { ...PADRAO };
// O que este aparelho já sabe nesta abertura (para o grupo Dinheiro e a barra decidirem sem esperar a rede).
// `pergunta`: a pergunta ao servidor "a conta tem autorização?", feita uma vez por abertura (autorizacoesNaConta).
const memoria = { temAutorizacoes: null, conta: null, pergunta: null };
// O servidor respondeu, nesta abertura, que o Prumo não existe (GET /v1/prumo com 404): daí em diante, nada do Prumo
// aparece até a próxima abertura (ou até configurarPrumo de novo).
let foraNoServidor = false;

function esquecerMemoria() {
  memoria.temAutorizacoes = null;
  memoria.conta = null;
  memoria.pergunta = null;
}

function funcaoOuValor(v) {
  return typeof v === 'function' ? v : () => v;
}

/**
 * Liga o cliente. Chame de novo para trocar só o que mudou (as outras opções ficam).
 * @param {object} o
 * @param {(metodo: string, caminho: string, corpo?: object) => Promise<any>} [o.chamar] fala com o servidor (veja o topo)
 * @param {() => boolean|Promise<boolean>} [o.temServidor] o app está no modo servidor?
 * @param {() => string|boolean|null|Promise<string|boolean|null>} [o.temConta] a pessoa entrou na conta do servidor?
 *   Devolva o id da conta (recomendado: o último Prumo visto fica preso a ela) ou true.
 * @param {() => Promise<{credito?: boolean}>} [o.lerInstalacao] padrão: o campo `credito` de dados/instalacao.json
 *   (pelo js/instalacao.js quando ele devolve o campo; senão, lido do arquivo por este cliente)
 * @param {{ler: Function, gravar: Function, apagar: Function}} [o.guarda] padrão: dados.local (js/dados.js)
 * @param {string} [o.rotaDeEntrar] a tela de entrar na conta (padrão 'entrar')
 * @param {string|null} [o.politica] a rota da política de privacidade. Sem ela, o Prumo não existe no app (a política
 *   publicada vem antes de mostrar ou enviar qualquer coisa do Prumo).
 * @param {() => boolean|null|Promise<boolean|null>} [o.prumoNoServidor] o servidor diz que o Prumo existe agora
 *   (GET /v1/status, campo `prumo`)? false: nada do Prumo aparece; null (padrão): não sabe, vale o resto.
 * @param {() => boolean|Promise<boolean>} [o.contaApagada] a conta da nuvem deste aparelho foi apagada (e ninguém
 *   entrou de novo)? Sim: o Prumo some do app e a tela dele diz só isso, sem "Entrar".
 * @param {boolean} [o.demonstracao] a `chamar` é a da demonstração (sem servidor, números de exemplo). Vale só junto
 *   com a `chamar` dada na mesma vez: trocar a `chamar` sem ela sai da demonstração.
 */
export function configurarPrumo(o = {}) {
  const novo = { ...config };
  if (Object.hasOwn(o, 'chamar')) novo.chamar = typeof o.chamar === 'function' ? o.chamar : null;
  if (Object.hasOwn(o, 'temServidor')) novo.temServidor = funcaoOuValor(o.temServidor);
  if (Object.hasOwn(o, 'temConta')) novo.temConta = funcaoOuValor(o.temConta);
  if (Object.hasOwn(o, 'lerInstalacao')) novo.lerInstalacao = typeof o.lerInstalacao === 'function' ? o.lerInstalacao : null;
  if (Object.hasOwn(o, 'guarda')) novo.guarda = o.guarda && typeof o.guarda.ler === 'function' && typeof o.guarda.gravar === 'function' ? o.guarda : null;
  if (Object.hasOwn(o, 'rotaDeEntrar')) novo.rotaDeEntrar = typeof o.rotaDeEntrar === 'string' && /^[a-z0-9-]+$/.test(o.rotaDeEntrar) ? o.rotaDeEntrar : 'entrar';
  if (Object.hasOwn(o, 'politica')) novo.politica = typeof o.politica === 'string' && /^[a-z0-9-]+$/.test(o.politica) ? o.politica : null;
  if (Object.hasOwn(o, 'prumoNoServidor')) novo.prumoNoServidor = funcaoOuValor(o.prumoNoServidor);
  if (Object.hasOwn(o, 'contaApagada')) novo.contaApagada = funcaoOuValor(o.contaApagada);
  if (Object.hasOwn(o, 'chamar') || Object.hasOwn(o, 'demonstracao')) novo.demonstracao = novo.chamar !== null && o.demonstracao === true;
  config = novo;
  foraNoServidor = false;
  esquecerMemoria();
}

/** Volta ao padrão (sem servidor). Para os testes e para o "sair" da conta. */
export function desligarPrumo() {
  config = { ...PADRAO };
  foraNoServidor = false;
  esquecerMemoria();
}

/** A rota da tela de entrar (o botão "Entrar" do Prumo leva para lá). */
export function rotaDeEntrar() {
  return config.rotaDeEntrar;
}

/**
 * O Prumo e o crédito estão na demonstração (sem servidor, números de exemplo fixos, nada sai do aparelho)? As telas
 * mostram o selo "demonstração" e param antes de qualquer passo de verdade.
 */
export function emDemonstracao() {
  return config.demonstracao === true && typeof config.chamar === 'function';
}

/** A rota da política de privacidade, ou null (sem ela, o Prumo não aparece no app). */
export function rotaDaPolitica() {
  return config.politica;
}

async function guarda() {
  if (config.guarda) return config.guarda;
  const dados = await import('../dados.js');
  return dados.local;
}

// A chave do crédito é o campo `credito` de dados/instalacao.json. Quando js/instalacao.js devolve o campo, vale o
// dele; enquanto ele não devolve (normalizarInstalacao só conhece os campos dele), este cliente lê só este campo do
// mesmo arquivo, uma vez por abertura. Arquivo ausente ou quebrado: desligado.
let creditoDoArquivo = null;

async function lerCreditoDoArquivo() {
  try {
    const resposta = await globalThis.fetch(new URL('../../dados/instalacao.json', import.meta.url));
    if (!resposta.ok) return false;
    const bruto = await resposta.json();
    return objeto(bruto) && bruto.credito === true;
  } catch {
    return false;
  }
}

async function lerInstalacao() {
  // Na demonstração o crédito vale como ligado (o parceiro e as ofertas são de exemplo).
  if (emDemonstracao()) return { credito: true };
  try {
    if (config.lerInstalacao) return (await config.lerInstalacao()) || {};
    const m = await import('../instalacao.js');
    const instalacao = (await m.lerInstalacao()) || {};
    if (Object.hasOwn(instalacao, 'credito')) return instalacao;
    if (!creditoDoArquivo) creditoDoArquivo = lerCreditoDoArquivo();
    return { ...instalacao, credito: await creditoDoArquivo };
  } catch {
    return {};
  }
}

async function perguntar(fn) {
  try {
    return await fn();
  } catch {
    return null;
  }
}

/**
 * Em que pé está o acesso: sem servidor, sem conta ou com a conta (id, ou '' quando a junção só disse "tem").
 * Sem a política publicada, conta como sem servidor; `soAutorizacoes` (ver e retirar autorizações) não exige a
 * política: retirar tem de ser sempre possível.
 */
async function acesso({ soAutorizacoes = false } = {}) {
  if (!config.chamar || (!soAutorizacoes && !config.politica)) return { semServidor: true, semConta: true };
  if ((await perguntar(config.temServidor)) !== true) return { semServidor: true, semConta: true };
  const conta = await perguntar(config.temConta);
  if (!conta) return { semConta: true };
  const id = typeof conta === 'string' ? conta : '';
  if (memoria.conta !== id) {
    esquecerMemoria();
    memoria.conta = id;
  }
  return { conta: id };
}

const temAcesso = (a) => typeof a.conta === 'string';

/**
 * Em que pé está o Prumo neste app:
 *   'fora': não existe aqui (sem servidor, sem a política publicada, ou o servidor diz que o Prumo está desligado);
 *   'conta-apagada': a conta da nuvem deste aparelho foi apagada e ninguém entrou de novo;
 *   'ok': existe (com ou sem conta).
 * @returns {Promise<'fora'|'conta-apagada'|'ok'>}
 */
export async function situacaoNoApp() {
  if (!config.chamar || !config.politica || foraNoServidor) return 'fora';
  if ((await perguntar(config.temServidor)) !== true) return 'fora';
  if ((await perguntar(config.prumoNoServidor)) === false) return 'fora';
  if ((await perguntar(config.contaApagada)) === true && !(await perguntar(config.temConta))) return 'conta-apagada';
  return 'ok';
}

/**
 * O Prumo existe neste app? Só no modo servidor, com a política de privacidade publicada (configurarPrumo
 * `politica`), com o Prumo ligado no servidor e sem a conta apagada (veja situacaoNoApp); sem isso, nenhum Prumo em
 * lugar nenhum.
 */
export async function prumoNoApp() {
  return (await situacaoNoApp()) === 'ok';
}

// ───────────────────────── falar com o servidor ─────────────────────────

function objeto(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function corpoDoErro(e) {
  for (const k of ['corpo', 'dados', 'json']) if (objeto(e[k])) return e[k];
  const codigo = typeof e.erro === 'string' ? e.erro : (typeof e.codigo === 'string' ? e.codigo : '');
  return codigo ? { erro: codigo } : {};
}

/** Chama o servidor e devolve sempre { status, corpo } (status 0: não houve resposta). Nunca lança. */
async function servidor(metodo, caminho, corpo) {
  let r;
  try {
    r = await (corpo === undefined ? config.chamar(metodo, caminho) : config.chamar(metodo, caminho, corpo));
  } catch (e) {
    if (e && Number.isInteger(e.status) && e.status > 0) return { status: e.status, corpo: corpoDoErro(e) };
    return { status: 0, corpo: {} };
  }
  if (!objeto(r)) return { status: 0, corpo: {} };
  if (Number.isInteger(r.status) && (Object.hasOwn(r, 'corpo') || Object.hasOwn(r, 'dados') || Object.hasOwn(r, 'json'))) {
    const c = [r.corpo, r.dados, r.json].find(objeto) || {};
    return { status: r.status, corpo: c };
  }
  if (Number.isInteger(r.status) && Object.keys(r).length === 1) return { status: r.status, corpo: {} };
  return { status: 200, corpo: r };
}

const ok = (r) => r.status >= 200 && r.status < 300;

const ERROS_CONHECIDOS = Object.freeze({
  400: ['campo-invalido', 'aceite-necessario'],
  409: ['precisa-autorizar', 'termo-mudou', 'ja-pedido', 'chave-reusada', 'cedo-para-voltar'],
});

/** O motivo de um pedido que não deu certo, pelo status e pelo código (o app decide o texto pelo motivo). */
function motivoDe(r) {
  if (r.status === 0) return 'sem-internet';
  if (r.status === 401) return 'sem-conta';
  if (r.status === 404) return 'nao-encontrado';
  if (r.status === 429) return 'limite';
  const erro = typeof r.corpo.erro === 'string' ? r.corpo.erro : '';
  if (r.status === 502 && erro === 'parceiro-fora') return 'parceiro-fora';
  if ((ERROS_CONHECIDOS[r.status] || []).includes(erro)) return erro;
  return 'erro';
}

function falha(r, extra = {}) {
  const motivo = motivoDe(r);
  return { ok: false, motivo, ...(motivo === 'sem-conta' ? { semConta: true } : {}), ...extra };
}

// ───────────────────────── leitura do que vem do servidor (só o combinado) ─────────────────────────

function texto(v, maximo = 400) {
  return typeof v === 'string' ? v.slice(0, maximo) : '';
}

function pontosValidos(v) {
  return Number.isInteger(v) && v >= 0 && v <= 1000;
}

function instante(v) {
  return typeof v === 'string' && INSTANTE.test(v) && Number.isFinite(Date.parse(v)) ? v : null;
}

/** A evolução: só { semana, pontos, nivel }, a mais antiga primeiro, sem repetir semana, no máximo 26. */
export function lerEvolucao(lista) {
  if (!Array.isArray(lista)) return [];
  const porSemana = new Map();
  for (const e of lista) {
    if (!objeto(e) || !ehDia(e.semana) || !pontosValidos(e.pontos) || !IDS_DOS_NIVEIS.includes(e.nivel)) continue;
    porSemana.set(e.semana, { semana: e.semana, pontos: e.pontos, nivel: e.nivel });
  }
  return [...porSemana.values()].sort((a, b) => (a.semana < b.semana ? -1 : 1)).slice(-SEMANAS_NA_EVOLUCAO);
}

/**
 * A resposta de GET /v1/prumo, só com a lista fechada: { situacao, pontos, nivel, provisorio, semana, proxima,
 * evolucao }. `provisorio`: só sim ou não (true só com 'com-prumo', quando o servidor diz que o número ainda é
 * provisório). Qualquer outra chave é descartada. Resposta fora do formato: null.
 */
export function lerPrumo(c) {
  if (!objeto(c) || !SITUACOES.includes(c.situacao)) return null;
  const semana = ehDia(c.semana) ? c.semana : null;
  const proxima = ehDia(c.proxima) ? c.proxima : null;
  if (c.situacao === 'com-prumo') {
    if (!pontosValidos(c.pontos) || !IDS_DOS_NIVEIS.includes(c.nivel)) return null;
    return { situacao: 'com-prumo', pontos: c.pontos, nivel: c.nivel, provisorio: c.provisorio === true, semana, proxima, evolucao: lerEvolucao(c.evolucao) };
  }
  if (c.situacao === 'desligado') return { situacao: 'desligado', pontos: null, nivel: null, provisorio: false, semana: null, proxima: null, evolucao: [] };
  return { situacao: 'sem-prumo-ainda', pontos: null, nivel: null, provisorio: false, semana, proxima, evolucao: lerEvolucao(c.evolucao) };
}

/**
 * Para o leitor de tela e para o resumo da evolução: quantas semanas desde a primeira da lista e os pontos de antes.
 * @returns {{semanas: number, antes: number, agora: number}|null} null com menos de duas semanas
 */
export function resumoDaEvolucao(evolucao) {
  if (!Array.isArray(evolucao) || evolucao.length < 2) return null;
  const primeira = evolucao[0];
  const ultima = evolucao[evolucao.length - 1];
  return { semanas: Math.max(1, Math.round(diasEntre(primeira.semana, ultima.semana) / 7)), antes: primeira.pontos, agora: ultima.pontos };
}

function lerPedido(p) {
  if (!objeto(p) || typeof p.id !== 'string' || !TIPOS_DE_PEDIDO.includes(p.tipo)) return null;
  const situacao = p.situacao === 'respondido' ? 'respondido' : 'recebido';
  return {
    id: texto(p.id, 80),
    tipo: p.tipo,
    criadoEm: instante(p.criadoEm),
    situacao,
    texto: typeof p.texto === 'string' ? texto(p.texto, MAXIMO_DO_TEXTO) : null,
    resposta: situacao === 'respondido' && typeof p.resposta === 'string' ? texto(p.resposta, 4000) : null,
    respondidoEm: situacao === 'respondido' ? instante(p.respondidoEm) : null,
  };
}

function lerParceiro(p) {
  if (!objeto(p) || typeof p.id !== 'string' || !ID.test(p.id)) return null;
  return { id: p.id, nome: texto(p.nome, 80) || p.id };
}

function listaDeTextos(v) {
  return Array.isArray(v) ? v.filter((t) => typeof t === 'string' && t.trim()).map((t) => texto(t)).slice(0, 20) : [];
}

function centavos(v) {
  return Number.isSafeInteger(v) && v >= 0 ? v : null;
}

function lerAutorizacao(a) {
  if (!objeto(a) || typeof a.id !== 'string' || !ID.test(a.id)) return null;
  const parceiro = lerParceiro(a.parceiro);
  if (!parceiro) return null;
  const situacao = ['valida', 'retirada', 'vencida'].includes(a.situacao) ? a.situacao : 'vencida';
  const envios = Array.isArray(a.envios)
    ? a.envios.filter((e) => objeto(e) && ['simulacao', 'continuar'].includes(e.tipo)).map((e) => ({ em: instante(e.em), tipo: e.tipo, resultado: texto(e.resultado, 40) || null }))
    : [];
  return {
    id: a.id,
    parceiro,
    termoVersao: texto(a.termoVersao, 40),
    aceitaEm: instante(a.aceitaEm),
    validaAte: instante(a.validaAte),
    situacao,
    retiradaEm: instante(a.retiradaEm),
    vai: listaDeTextos(a.vai),
    envios,
  };
}

/** Endereço que o app aceita abrir: só https, sem usuário e senha. */
export function enderecoSeguro(v) {
  if (typeof v !== 'string' || v.length > 2000 || /[\s"'<>`\\]/.test(v)) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && u.hostname && !u.username && !u.password ? v : null;
  } catch {
    return null;
  }
}

function lerOferta(o) {
  if (!objeto(o) || typeof o.id !== 'string' || !ID.test(o.id)) return null;
  const valor = centavos(o.valor);
  const parcela = centavos(o.parcela);
  const prazoMeses = Number.isInteger(o.prazoMeses) && o.prazoMeses > 0 && o.prazoMeses <= 600 ? o.prazoMeses : null;
  const taxaMesBp = Number.isInteger(o.taxaMesBp) && o.taxaMesBp >= 0 && o.taxaMesBp <= 100000 ? o.taxaMesBp : null;
  const cetAnoBp = Number.isInteger(o.cetAnoBp) && o.cetAnoBp >= 0 && o.cetAnoBp <= 1000000 ? o.cetAnoBp : null;
  const validaAte = instante(o.validaAte);
  if (valor === null || parcela === null || prazoMeses === null || taxaMesBp === null) return null;
  return { id: o.id, valor, prazoMeses, parcela, taxaMesBp, cetAnoBp, validaAte };
}

const SITUACOES_DA_SIMULACAO = Object.freeze(['com-ofertas', 'sem-oferta', 'recusada', 'parceiro-fora']);

/** A simulação como o parceiro mandou (pelo servidor). Oferta fora do formato não aparece; nada é inventado. */
export function lerSimulacao(s) {
  if (!objeto(s) || typeof s.id !== 'string' || !ID.test(s.id)) return null;
  const parceiro = lerParceiro(s.parceiro);
  if (!parceiro) return null;
  let situacao = SITUACOES_DA_SIMULACAO.includes(s.situacao) ? s.situacao : 'parceiro-fora';
  const ofertas = situacao === 'com-ofertas' && Array.isArray(s.ofertas) ? s.ofertas.map(lerOferta).filter(Boolean).slice(0, 10) : [];
  if (situacao === 'com-ofertas' && !ofertas.length) situacao = 'parceiro-fora';
  return {
    id: s.id,
    parceiro,
    valor: centavos(s.valor),
    prazoMeses: Number.isInteger(s.prazoMeses) ? s.prazoMeses : null,
    criadaEm: instante(s.criadaEm),
    situacao,
    ofertas,
    contato: situacao === 'recusada' ? enderecoSeguro(s.contato) : null,
    simulado: s.simulado === true,
  };
}

// ───────────────────────── Prumo ─────────────────────────

async function guardarUltimo(conta, prumo) {
  try {
    (await guarda()).gravar(CHAVE_LOCAL, { conta, vistoEm: tempo.agora(), prumo });
  } catch { /* sem armazenamento: só não fica o último visto */ }
}

async function lerUltimo(conta) {
  try {
    const g = (await guarda()).ler(CHAVE_LOCAL);
    if (!objeto(g) || g.conta !== conta) return null;
    const prumo = lerPrumo(g.prumo);
    return prumo ? { ...prumo, vistoEm: instante(g.vistoEm) } : null;
  } catch {
    return null;
  }
}

/** Esquece o último Prumo visto e o que o aparelho sabia das autorizações (ao sair da conta). */
export async function esquecerPrumo() {
  esquecerMemoria();
  try {
    const g = await guarda();
    if (typeof g.apagar === 'function') {
      g.apagar(CHAVE_LOCAL);
      g.apagar(CHAVE_DAS_AUTORIZACOES);
    }
  } catch { /* nada guardado */ }
}

/**
 * O Prumo da pessoa.
 * @returns {Promise<object>} uma destas formas:
 *   { situacao, pontos, nivel, provisorio, semana, proxima, evolucao } (a lista fechada; também guardada como "último
 *   visto");
 *   { semServidor: true, semConta: true } sem servidor; { semConta: true } sem conta (ou a sessão acabou);
 *   { indisponivel: true } o servidor não calcula o Prumo agora (daí em diante, nesta abertura, prumoNoApp() é false);
 *   { erro: 'sem-internet'|'erro', ultimo } não deu para perguntar (ultimo: o último visto, com `vistoEm`, ou null).
 */
export async function meuPrumo() {
  const a = await acesso();
  if (!temAcesso(a)) return a;
  const r = await servidor('GET', '/v1/prumo');
  if (ok(r)) {
    const prumo = lerPrumo(r.corpo);
    if (prumo) {
      await guardarUltimo(a.conta, prumo);
      return prumo;
    }
    return { erro: 'erro', ultimo: await lerUltimo(a.conta) };
  }
  if (r.status === 401) return { semConta: true };
  if (r.status === 404) {
    foraNoServidor = true;
    return { indisponivel: true };
  }
  return { erro: r.status === 0 ? 'sem-internet' : 'erro', ultimo: await lerUltimo(a.conta) };
}

/**
 * Faz um pedido sobre o Prumo.
 * @param {'revisao'|'criterios'|'oposicao'|'retomar'} tipo
 * @param {string} [textoDaPessoa] só em revisão e critérios (até 500 letras; opcional)
 * @returns {Promise<{ok: true, pedido: object}|{ok: false, motivo: string, aPartirDe?: string}>}
 *   motivo: 'sem-conta', 'campo-invalido', 'ja-pedido', 'cedo-para-voltar' (com `aPartirDe`, o dia em que já dá para
 *   pedir o Prumo de volta), 'limite', 'sem-internet', 'nao-encontrado' ou 'erro'
 */
export async function pedir(tipo, textoDaPessoa) {
  if (!TIPOS_DE_PEDIDO.includes(tipo)) return { ok: false, motivo: 'campo-invalido' };
  const corpo = { tipo };
  if (COM_TEXTO.includes(tipo) && typeof textoDaPessoa === 'string' && textoDaPessoa.trim()) {
    const limpo = textoDaPessoa.trim();
    if (limpo.length > MAXIMO_DO_TEXTO) return { ok: false, motivo: 'campo-invalido' };
    corpo.texto = limpo;
  }
  const a = await acesso();
  if (!temAcesso(a)) return { ok: false, motivo: 'sem-conta', ...a };
  const r = await servidor('POST', '/v1/prumo/pedidos', corpo);
  if (!ok(r)) return falha(r, ehDia(r.corpo.aPartirDe) ? { aPartirDe: r.corpo.aPartirDe } : {});
  const pedido = lerPedido(r.corpo.pedido);
  return pedido ? { ok: true, pedido } : { ok: false, motivo: 'erro' };
}

/**
 * Os pedidos da pessoa, o mais novo primeiro.
 * @returns {Promise<{pedidos: object[]}|{semConta: true}|{erro: string}>}
 */
export async function meusPedidos() {
  const a = await acesso();
  if (!temAcesso(a)) return a;
  const r = await servidor('GET', '/v1/prumo/pedidos');
  if (r.status === 401) return { semConta: true };
  if (!ok(r)) return { erro: motivoDe(r) };
  const pedidos = (Array.isArray(r.corpo.pedidos) ? r.corpo.pedidos : []).map(lerPedido).filter(Boolean);
  pedidos.sort((x, y) => String(y.criadoEm || '').localeCompare(String(x.criadoEm || '')));
  return { pedidos };
}

/** O pedido daquele tipo ainda sem resposta (o mais novo), numa lista de meusPedidos(); senão null. */
export function pedidoEmAberto(pedidos, tipo) {
  return (Array.isArray(pedidos) ? pedidos : []).find((p) => p && p.tipo === tipo && p.situacao === 'recebido') || null;
}

// ───────────────────────── crédito ─────────────────────────

/**
 * O crédito está ligado para esta pessoa? Só com o Prumo no app (prumoNoApp), `credito: true` na instalação E o
 * servidor respondendo `ligado: true` (com pelo menos um parceiro). Desligado, nada de crédito aparece no app.
 * Com a chave da instalação ligada e sem conta (ou com a sessão vencida): { ligado: false, semConta: true }, para a
 * tela pedir para entrar. Sem servidor ou com a chave desligada, nunca vem semConta (nada de crédito aparece).
 * @returns {Promise<{ligado: false, motivo?: string, semConta?: true}|{ligado: true,
 *   parceiros: {id, nome, termoVersao, simulado}[], valorMinimo: number, valorMaximo: number, prazosMeses: number[]}>}
 */
export async function estadoDoCredito() {
  const a = await acesso();
  if (a.semServidor || !(await prumoNoApp())) return { ligado: false };
  const instalacao = await lerInstalacao();
  if (!instalacao || instalacao.credito !== true) return { ligado: false };
  if (!temAcesso(a)) return { ligado: false, semConta: true };
  const r = await servidor('GET', '/v1/credito');
  if (r.status === 401) return { ligado: false, semConta: true };
  if (!ok(r)) return { ligado: false, ...(r.status === 0 ? { motivo: 'sem-internet' } : {}) };
  const c = r.corpo;
  if (c.ligado !== true) return { ligado: false };
  const parceiros = (Array.isArray(c.parceiros) ? c.parceiros : [])
    .map((p) => {
      const base = lerParceiro(p);
      return base ? { ...base, termoVersao: texto(p.termoVersao, 40), simulado: p.simulado === true } : null;
    })
    .filter(Boolean);
  const valorMinimo = centavos(c.valorMinimo);
  const valorMaximo = centavos(c.valorMaximo);
  const prazosMeses = (Array.isArray(c.prazosMeses) ? c.prazosMeses : []).filter((m) => Number.isInteger(m) && m > 0 && m <= 600);
  if (!parceiros.length || valorMinimo === null || valorMaximo === null || valorMaximo < valorMinimo || !prazosMeses.length) return { ligado: false };
  return { ligado: true, parceiros, valorMinimo, valorMaximo, prazosMeses: [...new Set(prazosMeses)].sort((x, y) => x - y) };
}

/** O texto do termo de um parceiro e o resumo (as listas `vai` e `naoVai` vêm do servidor, como estão no termo). */
export async function termo(parceiro) {
  if (typeof parceiro !== 'string' || !ID.test(parceiro)) return { ok: false, motivo: 'campo-invalido' };
  const a = await acesso();
  if (!temAcesso(a)) return { ok: false, motivo: 'sem-conta', ...a };
  const r = await servidor('GET', `/v1/credito/termos/${encodeURIComponent(parceiro)}`);
  if (!ok(r)) return falha(r);
  const c = r.corpo;
  const p = lerParceiro(c.parceiro);
  if (!p || typeof c.versao !== 'string' || !c.versao || typeof c.texto !== 'string') return { ok: false, motivo: 'erro' };
  return {
    ok: true,
    termo: {
      parceiro: p,
      versao: texto(c.versao, 40),
      texto: texto(c.texto, 100000),
      validadeDias: Number.isInteger(c.validadeDias) && c.validadeDias > 0 && c.validadeDias <= 3650 ? c.validadeDias : null,
      vai: listaDeTextos(c.vai),
      naoVai: listaDeTextos(c.naoVai),
    },
  };
}

/**
 * Grava o aceite do termo (a pessoa tocou "Autorizo"). Nada é marcado por ela antes.
 * @returns {Promise<{ok: true, autorizacao: object}|{ok: false, motivo: string, versao?: string}>}
 *   motivo 'termo-mudou' traz a versão nova do termo.
 */
export async function autorizar(parceiro, versao) {
  if (typeof parceiro !== 'string' || !ID.test(parceiro) || typeof versao !== 'string' || !versao) return { ok: false, motivo: 'campo-invalido' };
  const a = await acesso();
  if (!temAcesso(a)) return { ok: false, motivo: 'sem-conta', ...a };
  const r = await servidor('POST', '/v1/credito/autorizacoes', { parceiro, versao, aceito: true });
  if (!ok(r)) return falha(r, typeof r.corpo.versao === 'string' ? { versao: texto(r.corpo.versao, 40) } : {});
  const autorizacao = lerAutorizacao(r.corpo.autorizacao);
  if (!autorizacao) return { ok: false, motivo: 'erro' };
  await lembrarAutorizacoes(a.conta, true);
  return { ok: true, autorizacao };
}

async function lembrarAutorizacoes(conta, tem) {
  // Uma resposta que chega depois de trocar de conta não vale para a conta nova.
  if (memoria.conta === conta) memoria.temAutorizacoes = tem;
  try {
    (await guarda()).gravar(CHAVE_DAS_AUTORIZACOES, { conta, tem });
  } catch { /* fica só na memória */ }
}

/**
 * As autorizações da pessoa (válidas, retiradas e vencidas). Funciona mesmo com o crédito desligado: retirar tem de
 * ser sempre possível.
 * @returns {Promise<{autorizacoes: object[]}|{semConta: true}|{erro: string}>}
 */
export async function autorizacoes() {
  const a = await acesso({ soAutorizacoes: true });
  if (!temAcesso(a)) return a;
  const r = await servidor('GET', '/v1/credito/autorizacoes');
  if (r.status === 401) return { semConta: true };
  if (!ok(r)) return { erro: motivoDe(r) };
  const lista = (Array.isArray(r.corpo.autorizacoes) ? r.corpo.autorizacoes : []).map(lerAutorizacao).filter(Boolean);
  await lembrarAutorizacoes(a.conta, lista.length > 0);
  return { autorizacoes: lista };
}

/**
 * A pessoa tem alguma autorização (válida, retirada ou vencida)? Pergunta ao servidor e guarda a resposta.
 * Sem internet, vale o que o aparelho já sabia.
 */
export async function temAutorizacoes() {
  const a = await acesso({ soAutorizacoes: true });
  if (!temAcesso(a)) return false;
  const r = await autorizacoes();
  if (Array.isArray(r.autorizacoes)) return r.autorizacoes.length > 0;
  return temAutorizacoesNoAparelho();
}

/** O que o aparelho sabe, sem perguntar ao servidor (para desenhar o grupo e a barra na hora). */
export function temAutorizacoesGuardado() {
  if (typeof memoria.temAutorizacoes === 'boolean') return memoria.temAutorizacoes;
  return false;
}

/** Lê do aparelho se a conta tinha autorização (para a primeira tela depois de abrir o app, antes da rede). */
export async function temAutorizacoesNoAparelho() {
  const a = await acesso({ soAutorizacoes: true });
  if (!temAcesso(a)) return false;
  if (typeof memoria.temAutorizacoes === 'boolean') return memoria.temAutorizacoes;
  let tem = false;
  try {
    const g = (await guarda()).ler(CHAVE_DAS_AUTORIZACOES);
    tem = objeto(g) && g.conta === a.conta && g.tem === true;
  } catch { /* nada guardado */ }
  // A resposta do servidor pode ter chegado enquanto o aparelho era lido: ela vale mais.
  if (memoria.conta !== a.conta) return tem;
  if (typeof memoria.temAutorizacoes !== 'boolean') memoria.temAutorizacoes = tem;
  return memoria.temAutorizacoes;
}

/**
 * Para o grupo Dinheiro, a barra e "Meu Prumo": a conta tem alguma autorização? O aparelho pode não saber (aparelho
 * novo, depois de sair da conta ou de "Apagar os dados"): na primeira vez de cada abertura, pergunta ao servidor em
 * segundo plano; a resposta fica na memória para as próximas. Sem `esperar`, devolve na hora o que o aparelho sabe;
 * com `esperar` (ms), espera a resposta do servidor até esse tempo.
 * @param {{esperar?: number}} [o]
 * @returns {Promise<boolean>}
 */
export async function autorizacoesNaConta({ esperar = 0 } = {}) {
  const a = await acesso({ soAutorizacoes: true });
  if (!temAcesso(a)) return false;
  if (!memoria.pergunta) memoria.pergunta = temAutorizacoes().catch(() => false);
  const pergunta = memoria.pergunta;
  if (await temAutorizacoesNoAparelho()) return true;
  if (!(esperar > 0)) return false;
  let relogio = null;
  const tempoEsgotado = new Promise((resolver) => { relogio = setTimeout(() => resolver(false), esperar); });
  try {
    await Promise.race([pergunta, tempoEsgotado]);
  } finally {
    clearTimeout(relogio);
  }
  // Vale o que ficou na memória (a resposta do servidor, se chegou e é desta conta; senão, o aparelho).
  return temAutorizacoesNoAparelho();
}

/** A chave do crédito desta instalação está ligada? (`credito: true` em dados/instalacao.json; sem servidor: não.) */
export async function chaveDoCredito() {
  if (!(await prumoNoApp())) return false;
  const instalacao = await lerInstalacao();
  return Boolean(instalacao && instalacao.credito === true);
}

/**
 * Retira uma autorização (repetir é seguro). O servidor avisa o parceiro; nenhum envio sai depois.
 * @returns {Promise<{ok: true, autorizacao: object}|{ok: false, motivo: string}>}
 */
export async function retirar(id) {
  if (typeof id !== 'string' || !ID.test(id)) return { ok: false, motivo: 'campo-invalido' };
  const a = await acesso({ soAutorizacoes: true });
  if (!temAcesso(a)) return { ok: false, motivo: 'sem-conta', ...a };
  const r = await servidor('DELETE', `/v1/credito/autorizacoes/${encodeURIComponent(id)}`);
  if (!ok(r)) return falha(r);
  const autorizacao = lerAutorizacao(r.corpo.autorizacao);
  return autorizacao ? { ok: true, autorizacao } : { ok: false, motivo: 'erro' };
}

/** Uma chave nova para uma simulação (a mesma chave devolve a mesma simulação no servidor). */
export function novaChave() {
  const letras = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(20);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => letras[b % letras.length]).join('');
}

/**
 * Pede as ofertas ao parceiro (pelo servidor). Sem autorização válida, o servidor não envia nada e responde
 * 'precisa-autorizar' (ou 'termo-mudou'): o app mostra o termo.
 * @param {{parceiro: string, valor: number, prazoMeses: number, chave?: string}} o valor em centavos
 * @returns {Promise<{ok: true, simulacao: object, chave: string}|{ok: false, motivo: string, chave?: string,
 *   versao?: string}>} motivo: 'precisa-autorizar', 'termo-mudou', 'campo-invalido', 'limite', 'nao-encontrado',
 *   'sem-internet', 'sem-conta' ou 'erro'
 */
export async function simular(o = {}) {
  const { parceiro, valor, prazoMeses } = o;
  const chave = typeof o.chave === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(o.chave) ? o.chave : novaChave();
  if (typeof parceiro !== 'string' || !ID.test(parceiro) || !Number.isSafeInteger(valor) || valor <= 0 || !Number.isInteger(prazoMeses) || prazoMeses <= 0) {
    return { ok: false, motivo: 'campo-invalido', chave };
  }
  const a = await acesso();
  if (!temAcesso(a)) return { ok: false, motivo: 'sem-conta', chave, ...a };
  const r = await servidor('POST', '/v1/credito/simulacoes', { parceiro, valor, prazoMeses, chave });
  if (!ok(r)) return falha(r, { chave, ...(typeof r.corpo.versao === 'string' ? { versao: texto(r.corpo.versao, 40) } : {}) });
  const simulacao = lerSimulacao(r.corpo.simulacao);
  return simulacao ? { ok: true, simulacao, chave } : { ok: false, motivo: 'erro', chave };
}

/**
 * "Continuar com o parceiro": o servidor manda a escolha e devolve o endereço https do site do parceiro.
 * @returns {Promise<{ok: true, endereco: string}|{ok: false, motivo: string}>}
 */
export async function continuar(simulacao, oferta) {
  const id = objeto(simulacao) ? simulacao.id : simulacao;
  if (typeof id !== 'string' || !ID.test(id) || typeof oferta !== 'string' || !ID.test(oferta)) return { ok: false, motivo: 'campo-invalido' };
  const a = await acesso();
  if (!temAcesso(a)) return { ok: false, motivo: 'sem-conta', ...a };
  const r = await servidor('POST', `/v1/credito/simulacoes/${encodeURIComponent(id)}/continuar`, { oferta });
  if (!ok(r)) return falha(r);
  const endereco = enderecoSeguro(r.corpo.endereco);
  return endereco ? { ok: true, endereco } : { ok: false, motivo: 'parceiro-fora' };
}
