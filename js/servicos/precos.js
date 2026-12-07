// Serviço Precos: preço de mercado por região e mês.
// NESTA ENTREGA É SIMULAÇÃO: a tabela vem de dados/precos-exemplo.json e todo preço é "preço de exemplo".
// A interface está descrita em docs/interfaces.md.
//
// O app guarda DOIS preços (docs/precos-oficiais.md):
// - o preço de loja (a tabela de exemplo de hoje; depois o que a pessoa cotar);
// - a referência pública por UF e mês (dados/precos-oficiais/<UF>.json no pacote do app e, quando há servidor,
//   GET {servidor}/v1/precos/<UF>/ultimo, com cópia no aparelho para usar sem internet).
// O Resumo e a aba Orçamento juntam os dois com referenciasDaUF + js/nucleo/orcamento-referencia.js (a referência
// entra no total no padrão médio; o preço de loja da obra inteira fica ao lado).
// As regras da referência (escolher o mês, custo de um serviço, comparar com a loja) ficam em
// js/nucleo/precos-oficiais.js, carregado só quando a referência é pedida.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import { obraEntraNaViradaDoMes } from '../nucleo/orcamento.js';

export const simulado = true;
/**
 * O preço muda com o estado (junção do MVP, etapa B): com o estado do perfil, a calculadora e o orçamento usam o preço
 * de referência pública do estado (referenciasDaUF). Por isso a pergunta do estado aparece no primeiro preço
 * (js/telas/perguntas-nas-telas.js, momento 'primeiro-preco').
 */
export const porEstado = true;

const CHAVE = 'precos-mes';
let pronto = null;

function carregar() {
  if (!pronto) {
    pronto = fetch(new URL('../../dados/precos-exemplo.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((d) => ({
        regiao: typeof d.regiao === 'string' ? d.regiao : 'exemplo',
        meses: d.meses && typeof d.meses === 'object' ? d.meses : {},
      }));
  }
  return pronto;
}

/** Meses que a tabela de exemplo tem, do mais antigo para o mais novo: ['AAAA-MM', …]. */
export async function meses() {
  return Object.keys((await carregar()).meses).sort();
}

/** Mês de referência em uso neste aparelho. Começa no mais antigo; "simular virada do mês" passa para o seguinte. */
export async function mesAtual() {
  const lista = await meses();
  const guardado = dados.local.ler(CHAVE);
  if (lista.includes(guardado)) return guardado;
  return lista.length ? lista[0] : null;
}

/**
 * Tabela de um mês.
 * @param {string} [mes] 'AAAA-MM'. Sem mês, usa o mês atual.
 * @returns {Promise<{exemplo: true, regiao: string, mes: string|null, itens: Object<string, {descricao: string, unidade: string, preco: number, categoria: string}>}>}
 *   preco em centavos.
 */
export async function tabela(mes) {
  const d = await carregar();
  const qual = mes && Object.hasOwn(d.meses, mes) ? mes : await mesAtual();
  return { exemplo: true, regiao: d.regiao, mes: qual, itens: qual ? (d.meses[qual] || {}) : {} };
}

/**
 * A tabela inteira, mês a mês, no formato que as contas do orçamento esperam
 * (js/nucleo/orcamento.js: contextoDePreco(obra, tabelaInteira, padroes)).
 * @returns {Promise<{exemplo: true, regiao: string, meses: Object<string, Object<string, {descricao: string, unidade: string, preco: number, categoria: string}>>}>}
 */
export async function tabelaInteira() {
  const d = await carregar();
  return { exemplo: true, regiao: d.regiao, meses: d.meses };
}

/** Preço de exemplo de um código, em centavos, ou null se a tabela não tem. */
export async function preco(codigo, mes) {
  const t = await tabela(mes);
  const linha = Object.hasOwn(t.itens, codigo) ? t.itens[codigo] : null;
  return linha && typeof linha.preco === 'number' ? linha.preco : null;
}

/**
 * Simula a virada do mês da tabela: passa para o mês seguinte do arquivo de exemplo
 * e atualiza a tabela de preços das obras abertas que já têm tabela (o orçamento delas passa a usar o mês novo).
 * Obra sem tabela de preços (tabelaPrecos null, como a obra do pacote de conteúdo) continua sem: a virada não
 * cria tabela nela, e assim nenhum preço de exemplo entra em obra que não tem.
 * @returns {Promise<{ok: boolean, de: string|null, para: string|null, obras: number, motivo?: 'sem-tabela'|'ultimo-mes'}>}
 *   obras: quantas obras passaram para o mês novo
 */
export async function simularViradaDoMes() {
  const lista = await meses();
  const de = await mesAtual();
  if (!lista.length || !de) return { ok: false, de: null, para: null, obras: 0, motivo: 'sem-tabela' };
  const para = lista[lista.indexOf(de) + 1];
  if (!para) return { ok: false, de, para: null, obras: 0, motivo: 'ultimo-mes' };
  dados.local.gravar(CHAVE, para);
  const { regiao } = await carregar();
  const obras = await dados.listar('obras', { onde: obraEntraNaViradaDoMes });
  let mudadas = 0;
  for (const obra of obras) {
    // A obra é conferida de novo dentro da alteração: se perdeu a tabela nesse meio tempo, fica como está.
    const nova = await dados.alterar('obras', obra.id, (atual) => (
      obraEntraNaViradaDoMes(atual) ? { ...atual, tabelaPrecos: { regiao: atual.tabelaPrecos.regiao || regiao, mes: para } } : null
    ));
    if (nova) mudadas += 1;
  }
  return { ok: true, de, para, obras: mudadas };
}

// ───────────────────────── referência pública por UF (dados/precos-oficiais/) ─────────────────────────
// Lida do pacote do app (dados/precos-oficiais/<UF>.json, que funciona sem internet) e, quando há endereço de
// servidor, de GET {servidor}/v1/precos/<UF>/ultimo (ou /<AAAA-MM>), com cópia no aparelho. Tudo o que chega é
// conferido (js/nucleo/precos-oficiais.js: validarArquivoDeUF); o que não passa é deixado de lado e o app fica com
// o que já tinha. Quem junta a referência ao orçamento é js/nucleo/orcamento-referencia.js (Resumo e aba Orçamento).
//
// Este arquivo só lê arquivos de dados/ do próprio app (regra de testes/e2e/base-regras.test.cjs). O pedido ao
// servidor sai pela função `buscar` que quem tem o endereço entrega em usarServidor(endereco, buscar) — a
// configuração do app (outra frente), que é quem libera o endereço na política de segurança (connect-src).

/** Quanto esperar o servidor antes de desistir (a tela segue com o arquivo do pacote ou com a cópia). */
export const TEMPO_DO_SERVIDOR = 8000;

/** Resposta maior que isto não é um arquivo de UF (o maior tem perto de 6 KB). */
export const TAMANHO_MAXIMO_DA_RESPOSTA = 256 * 1024;

/** Quantos meses de cada UF a cópia do aparelho guarda (os mais novos). */
export const MESES_NA_COPIA = 3;

/** Prefixo da cópia no aparelho: goi-precos-oficiais-<UF> = { versao: 1, meses: { 'AAAA-MM': { arquivo, servidor, baixadoEm } } }. */
export const CHAVE_DA_COPIA = 'precos-oficiais-';

let nucleoPronto = null;
function nucleo() {
  if (!nucleoPronto) nucleoPronto = import('../nucleo/precos-oficiais.js');
  return nucleoPronto;
}

function corpoJson(pedido) {
  return pedido.then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

const doPacote = new Map();
let indicePronto = null;
let deParaPronto = null;
let servidorConfigurado = null;
let buscarConfigurado = null;
const jaPerguntado = new Set();
const emAndamento = new Map();

/**
 * Confere o endereço do servidor de preços: https (ou http só em localhost e 127.0.0.1, para teste), sem usuário,
 * senha, ? nem #. Pode ter um caminho ('https://servidor.exemplo/app').
 * @param {unknown} texto
 * @returns {string|null} o endereço sem a barra do fim, ou null
 */
export function normalizarServidor(texto) {
  const bruto = typeof texto === 'string' ? texto.trim() : '';
  if (!bruto || bruto.length > 300 || bruto.includes('?') || bruto.includes('#')) return null;
  let url;
  try {
    url = new URL(bruto);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local))) return null;
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/**
 * Liga (ou desliga, com vazio) o servidor de preços deste aparelho. Quem chama é a configuração do app
 * (js/config.js, de outra frente), com o endereço e a função que faz o pedido GET (a de sempre:
 * `(url, opcoes) => fetch(url, opcoes)`). Sem servidor, a referência vem só do pacote do app e da cópia do aparelho.
 * @param {string|null} endereco
 * @param {(url: string, opcoes: object) => Promise<{ok: boolean, status: number, text?: () => Promise<string>, json?: () => Promise<unknown>}>} [buscar]
 * @returns {boolean} false se o endereço ou a função não foram aceitos (nada muda)
 */
export function usarServidor(endereco, buscar) {
  if (endereco === null || endereco === undefined || endereco === '') {
    servidorConfigurado = null;
    buscarConfigurado = null;
    jaPerguntado.clear();
    return true;
  }
  const n = normalizarServidor(endereco);
  if (!n || typeof buscar !== 'function') return false;
  if (n !== servidorConfigurado) jaPerguntado.clear();
  servidorConfigurado = n;
  buscarConfigurado = buscar;
  return true;
}

/** O servidor de preços em uso, ou null. */
export function servidorEmUso() {
  return servidorConfigurado;
}

/**
 * O arquivo da UF que vem no pacote do app (dados/precos-oficiais/<UF>.json), conferido, ou null.
 * @param {string} uf
 * @returns {Promise<object|null>}
 */
export async function arquivoDoPacote(uf) {
  const n = await nucleo();
  const qual = n.ufValida(uf);
  if (!qual) return null;
  if (!doPacote.has(qual)) {
    doPacote.set(qual, corpoJson(fetch(new URL(`../../dados/precos-oficiais/${qual}.json`, import.meta.url))).then((conteudo) => {
      const r = n.validarArquivoDeUF(conteudo, qual);
      if (!r.ok && conteudo) console.warn(`Preço de referência de ${qual} fora do formato: ${r.motivo}`);
      return r.ok ? r.arquivo : null;
    }));
  }
  return doPacote.get(qual);
}

/**
 * O índice do pacote (dados/precos-oficiais/indice.json): UFs, mês de cada uma e o texto curto da fonte.
 * @returns {Promise<{versao: number, aConferirNaFonteOficial: boolean, fonte: string, fonteIds: string[], regime: string, ufs: Record<string, {mes: string, servicos: number, custoMedioM2?: string, cub?: string}>}|null>}
 */
export function indiceOficial() {
  if (!indicePronto) {
    indicePronto = corpoJson(fetch(new URL('../../dados/precos-oficiais/indice.json', import.meta.url)))
      .then((d) => (d && typeof d === 'object' && d.ufs && typeof d.ufs === 'object' ? d : null));
  }
  return indicePronto;
}

/**
 * O de-para (dados/precos-oficiais/de-para.json): para cada serviço do app, a referência usada, a confiança e a nota,
 * ou o motivo de não ter equivalente.
 * @returns {Promise<object|null>}
 */
export function deParaOficial() {
  if (!deParaPronto) {
    deParaPronto = corpoJson(fetch(new URL('../../dados/precos-oficiais/de-para.json', import.meta.url)))
      .then((d) => (d && typeof d === 'object' && d.servicos && typeof d.servicos === 'object' ? d : null));
  }
  return deParaPronto;
}

function lerCopiaCrua(uf) {
  const c = dados.local.ler(CHAVE_DA_COPIA + uf);
  return c && typeof c === 'object' && c.versao === 1 && c.meses && typeof c.meses === 'object' && !Array.isArray(c.meses) ? c : null;
}

/**
 * Os arquivos da UF guardados neste aparelho (vindos do servidor), conferidos de novo, do mais novo para o mais velho.
 * Cópia fora do formato é apagada.
 * @param {string} uf
 * @returns {Promise<Array<{arquivo: object, servidor: string|null, baixadoEm: string|null}>>}
 */
export async function copiaNoAparelho(uf) {
  const n = await nucleo();
  const qual = n.ufValida(uf);
  if (!qual) return [];
  const bruto = dados.local.ler(CHAVE_DA_COPIA + qual);
  if (bruto === null) return [];
  const copia = lerCopiaCrua(qual);
  if (!copia) {
    dados.local.apagar(CHAVE_DA_COPIA + qual);
    return [];
  }
  const lista = [];
  let estragada = false;
  for (const [mes, e] of Object.entries(copia.meses)) {
    const r = n.validarArquivoDeUF(e && e.arquivo, qual);
    if (!r.ok || r.arquivo.mes !== mes) {
      estragada = true;
      continue;
    }
    lista.push({ arquivo: r.arquivo, servidor: typeof e.servidor === 'string' ? e.servidor : null, baixadoEm: typeof e.baixadoEm === 'string' ? e.baixadoEm : null });
  }
  if (estragada) guardarCopia(qual, lista);
  return lista.sort((a, b) => (a.arquivo.mes < b.arquivo.mes ? 1 : -1));
}

function guardarCopia(uf, lista) {
  const meses = {};
  for (const e of [...lista].sort((a, b) => (a.arquivo.mes < b.arquivo.mes ? 1 : -1)).slice(0, MESES_NA_COPIA)) {
    meses[e.arquivo.mes] = { arquivo: e.arquivo, servidor: e.servidor, baixadoEm: e.baixadoEm };
  }
  if (Object.keys(meses).length) dados.local.gravar(CHAVE_DA_COPIA + uf, { versao: 1, meses });
  else dados.local.apagar(CHAVE_DA_COPIA + uf);
}

async function lerResposta(r) {
  if (typeof r.text === 'function') {
    const texto = await r.text();
    if (typeof texto !== 'string' || texto.length > TAMANHO_MAXIMO_DA_RESPOSTA) return undefined;
    try {
      return JSON.parse(texto);
    } catch {
      return undefined;
    }
  }
  return typeof r.json === 'function' ? r.json() : undefined;
}

/**
 * Baixa a referência da UF do servidor: GET {servidor}/v1/precos/<UF>/ultimo (ou /<AAAA-MM> com `mes`).
 * Arquivo conferido vai para a cópia do aparelho (os MESES_NA_COPIA mais novos). Nada é apagado se der errado.
 * @param {string} uf
 * @param {{servidor?: string, buscar?: Function, mes?: string, tempoMaximo?: number}} [opcoes]
 *   servidor e buscar: sem eles, os de usarServidor(); tempoMaximo: milissegundos de espera (padrão TEMPO_DO_SERVIDOR)
 * @returns {Promise<{ok: true, arquivo: object, servidor: string} | {ok: false, motivo: 'uf-invalida'|'sem-servidor'|'endereco-invalido'|'mes-invalido'|'fora-do-ar'|'nao-tem'|'recusado'|'resposta-estranha'}>}
 *   sem-servidor: falta o endereço ou a função que faz o pedido
 */
export async function baixarReferencia(uf, opcoes = {}) {
  const n = await nucleo();
  const qual = n.ufValida(uf);
  if (!qual) return { ok: false, motivo: 'uf-invalida' };
  const pedido = opcoes.servidor !== undefined && opcoes.servidor !== null && opcoes.servidor !== '' ? opcoes.servidor : servidorConfigurado;
  if (!pedido) return { ok: false, motivo: 'sem-servidor' };
  const servidor = normalizarServidor(pedido);
  if (!servidor) return { ok: false, motivo: 'endereco-invalido' };
  const buscar = typeof opcoes.buscar === 'function' ? opcoes.buscar : buscarConfigurado;
  if (!buscar) return { ok: false, motivo: 'sem-servidor' };
  const mes = opcoes.mes ?? null;
  if (mes !== null && !(typeof mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes))) return { ok: false, motivo: 'mes-invalido' };
  const chave = `${servidor}|${qual}|${mes || 'ultimo'}`;
  if (emAndamento.has(chave)) return emAndamento.get(chave);
  const espera = Number.isFinite(opcoes.tempoMaximo) && opcoes.tempoMaximo > 0 ? opcoes.tempoMaximo : TEMPO_DO_SERVIDOR;
  const promessa = baixarAgora(n, { servidor, buscar, uf: qual, mes, espera }).finally(() => emAndamento.delete(chave));
  emAndamento.set(chave, promessa);
  return promessa;
}

async function baixarAgora(n, { servidor, buscar, uf, mes, espera }) {
  const controle = typeof AbortController === 'function' ? new AbortController() : null;
  const relogio = controle ? setTimeout(() => controle.abort(), espera) : null;
  let conteudo;
  try {
    const r = await buscar(`${servidor}/v1/precos/${uf}/${mes || 'ultimo'}`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      credentials: 'omit',
      signal: controle ? controle.signal : undefined,
    });
    if (!r || typeof r !== 'object') return { ok: false, motivo: 'resposta-estranha' };
    if (r.status === 404) return { ok: false, motivo: 'nao-tem' };
    if (!r.ok) return { ok: false, motivo: 'recusado' };
    conteudo = await lerResposta(r);
  } catch {
    return { ok: false, motivo: 'fora-do-ar' };
  } finally {
    if (relogio) clearTimeout(relogio);
  }
  const v = n.validarArquivoDeUF(conteudo, uf);
  if (!v.ok || (mes && v.arquivo.mes !== mes)) {
    console.warn(`O servidor mandou a referência de ${uf} fora do formato${v.ok ? ' (outro mês)' : `: ${v.motivo}`}.`);
    return { ok: false, motivo: 'resposta-estranha' };
  }
  const atual = await copiaNoAparelho(uf);
  guardarCopia(uf, [{ arquivo: v.arquivo, servidor, baixadoEm: tempo.agora() }, ...atual.filter((e) => e.arquivo.mes !== v.arquivo.mes)]);
  return { ok: true, arquivo: v.arquivo, servidor };
}

/**
 * Tudo o que o aparelho tem da referência da UF, pronto para js/nucleo/precos-oficiais.js:
 * a cópia que veio do servidor (primeiro: no mesmo mês, é a importação mais nova) e o arquivo do pacote do app.
 * Com servidor (o de `opcoes.servidor` ou o de usarServidor()), pergunta ao servidor uma vez por UF a cada abertura
 * do app (`atualizar: true` pergunta de novo; `false` não pergunta; servidor fora do ar, pergunta de novo na próxima).
 * A tela não espera o servidor: recebe já o que o aparelho tem e `atualizando`, que diz quando o servidor respondeu
 * (com `ok: true`, vale desenhar de novo: a próxima chamada já pega a cópia nova). Com `esperar: true`, espera.
 * @param {string} uf
 * @param {{servidor?: string, buscar?: Function, atualizar?: boolean, esperar?: boolean}} [opcoes]
 *   servidor e buscar: sem eles, os de usarServidor()
 * @returns {Promise<{uf: string|null, tabelas: object[], dePara: object|null,
 *   atualizando: Promise<{ok: true, mes: string} | {ok: false, motivo: string}>|null}>}
 *   tabelas: arquivos conferidos (um por mês, o do servidor antes do pacote); atualizando: null quando não perguntou
 */
export async function referenciasDaUF(uf, opcoes = {}) {
  const n = await nucleo();
  const qual = n.ufValida(uf);
  if (!qual) return { uf: null, tabelas: [], dePara: await deParaOficial(), atualizando: null };
  const pedido = opcoes.servidor !== undefined && opcoes.servidor !== null && opcoes.servidor !== '';
  const servidor = pedido ? normalizarServidor(opcoes.servidor) : servidorConfigurado;
  let atualizando = null;
  if (pedido && !servidor) {
    atualizando = Promise.resolve({ ok: false, motivo: 'endereco-invalido' });
  } else if (servidor) {
    const marca = `${servidor}|${qual}`;
    if (opcoes.atualizar === true || (opcoes.atualizar !== false && !jaPerguntado.has(marca))) {
      jaPerguntado.add(marca);
      atualizando = baixarReferencia(qual, { servidor, buscar: opcoes.buscar }).then((r) => {
        if (r.ok) return { ok: true, mes: r.arquivo.mes };
        if (r.motivo === 'fora-do-ar') jaPerguntado.delete(marca);
        return { ok: false, motivo: r.motivo };
      });
      if (opcoes.esperar === true) await atualizando;
    }
  }
  const [copia, pacote, dePara] = await Promise.all([copiaNoAparelho(qual), arquivoDoPacote(qual), deParaOficial()]);
  const tabelas = [...copia.map((e) => e.arquivo), ...(pacote ? [pacote] : [])];
  return { uf: qual, tabelas, dePara, atualizando };
}

/**
 * Custo de referência pública de uma unidade do serviço na UF (js/nucleo/precos-oficiais.js: custoDeReferencia),
 * ou null (UF sem dado, serviço sem equivalente, sem preço no mês): o orçamento continua com o preço de hoje.
 * Não espera o servidor, a não ser com `esperar: true` (veja referenciasDaUF).
 * @param {string} servicoId
 * @param {string} uf
 * @param {{mes?: string, unidade?: string, servidor?: string, buscar?: Function, atualizar?: boolean, esperar?: boolean}} [opcoes]
 * @returns {Promise<ReturnType<typeof import('../nucleo/precos-oficiais.js').custoDeReferencia>>}
 */
export async function referenciaDoServico(servicoId, uf, opcoes = {}) {
  const n = await nucleo();
  const { tabelas, dePara } = await referenciasDaUF(uf, opcoes);
  return n.custoDeReferencia(servicoId, uf, { mes: opcoes.mes, unidade: opcoes.unidade, tabelas, dePara });
}

/**
 * A referência pública da obra inteira, etapa por etapa, ao lado do orçamento de loja
 * (js/nucleo/precos-oficiais.js: referenciaDaObra), com as frases que a tela escreve junto
 * (explicacaoDaReferenciaDaObra). Esta função só lê e explica; quem põe a referência no total é
 * js/nucleo/orcamento-referencia.js (orcamentoComReferencia), com as mesmas tabelas de referenciasDaUF.
 * Obra sem estado (uf vazia ou fora das 27): não pergunta ao servidor; volta com uf null e a frase de obra sem estado.
 * Não espera o servidor, a não ser com `esperar: true` (veja referenciasDaUF).
 * @param {{uf?: string}|null} obra o documento da obra (só a UF é lida)
 * @param {object[]} etapas as etapas da obra (servico, medida e unidade, como o estimador grava)
 * @param {Record<string, number>} orcado o orçamento de loja de cada etapa (js/nucleo/orcamento.js: orcadoPorEtapa)
 * @param {{mes?: string, servidor?: string, buscar?: Function, atualizar?: boolean, esperar?: boolean}} [opcoes]
 * @returns {Promise<ReturnType<typeof import('../nucleo/precos-oficiais.js').referenciaDaObra> & {
 *   explicacao: {mostrarValor: boolean, frases: string[]},
 *   atualizando: Promise<{ok: true, mes: string} | {ok: false, motivo: string}>|null}>}
 */
export async function referenciaDaObra(obra, etapas, orcado, opcoes = {}) {
  const o = opcoes && typeof opcoes === 'object' ? opcoes : {};
  const n = await nucleo();
  const uf = obra && typeof obra === 'object' ? obra.uf : undefined;
  const { tabelas, dePara, atualizando } = await referenciasDaUF(uf, o);
  const ref = n.referenciaDaObra(etapas, uf, { mes: o.mes, tabelas, dePara, orcadoPorEtapa: orcado });
  return { ...ref, explicacao: n.explicacaoDaReferenciaDaObra(ref), atualizando };
}
