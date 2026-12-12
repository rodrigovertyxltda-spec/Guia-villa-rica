// Serviço Sync: sincronização com um servidor criado só para este app (seções 6.1, 7.1 e 5.12 da especificação).
// Desligada por padrão. Liga em Configurações › Avançado, com o endereço e a chave do servidor.
// Nesta entrega só aceita o servidor de exemplo (testes/servidor-exemplo.cjs), nos dois endereços que a política de
// segurança da página deixa (index.html): http://localhost:8768 e http://127.0.0.1:8768. Qualquer outro endereço
// precisa entrar na política em uma versão nova do app.
//
// Contrato: GET /status, POST /arquivos, POST /registros, GET /registros?desde=. Toda chamada leva a chave em
// "Authorization: Bearer". O app nunca chama /sequencia: ele numera as cotações sozinho, por obra.
//
// O que NÃO sai do aparelho:
// - as coleções com dados de pessoas (COLECOES_DE_PESSOAS) e as da rede de profissionais (COLECOES_DA_REDE: cadastro,
//   consultas, chat, recebimentos, saques, chave Pix, pedidos de orçamento, trabalhos e avaliações; a vaga da reserva
//   de consulta, no movimento de Tijolos, sai vazia), o histórico que fala delas (alvo numa dessas coleções:
//   "marcou pago: <nome>, R$ …") e o que é só do aparelho (controle, cofre): a camada de dados já não põe esses
//   documentos na fila (dados.pendentes) nem aceita de fora (dados.receber);
// - notaEm de obras e de casas vai vazio, e o fechamento vai sem nome e valor da equipe (a pendência de pagamento
//   vira "Pagamento da equipe a fazer" e o gasto da semana vai sem pagamentos, vales e total): dados.pendentes já
//   entrega a cópia assim (dados.copiaParaEnviar);
// - os Tijolos do app saem, mas não entram: o saldo é da conta deste aparelho (COLECOES_QUE_NAO_ENTRAM);
// - arquivo gerado com CPF ou com valores de pessoas: o material do mês e o comprovante (ligados a coleções que não
//   saem) e o relatório da semana (ARQUIVOS_QUE_NAO_SAEM). Arquivo ligado a documento que não sai também não sai,
//   mesmo que outro documento aponte para ele.
//
// Fila: só tira a marca _pend do documento que não mudou desde que foi lido (mesmo atualizadoEm e mesmo conteúdo);
// um arquivo recusado, ou que caiu na rede com o servidor no ar, não trava os outros (o documento dele fica na fila,
// o resto vai); todo arquivo ligado ao documento é enviado, em qualquer campo. Desligar, trocar o servidor ou a chave
// no meio de uma volta para a volta; servidor novo recebe tudo de novo. "Apagar os dados" e "importar backup"
// esperam a volta que estiver no meio (mesma fila: dados.FILA_DA_SINCRONIZACAO).
//
// Limites do contrato de hoje: o servidor não separa usuários nem obras (quem tem a chave recebe tudo), não apaga
// registro (remover é gravar removido: true) e, se duas pessoas mudarem o mesmo registro, vale a última gravação
// que chegou ao servidor.
//
// MODO SERVIDOR (docs/servidor-api.md, seções 2.5, 6.5, 6.6 e 6.9): com `servidor` em dados/instalacao.json, a
// sincronização é por obra, com o token da conta (js/servicos/auth.js, chamarServidor). Liga sozinha quando a pessoa
// entra com o número; sem conta, tudo fica só no aparelho. O bloco manual de Configurações › Avançado some. O que sai
// e o que fica é o mesmo de cima, e mais: registro feito em "ver como" (simulado) não sobe; arquivo vai exatamente
// como está guardado (os bytes, sem FormData); nenhuma senha vai junto.
//
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import * as sessao from '../sessao.js';
import * as auth from './auth.js';
import { COLECOES } from '../nucleo/modelo.js';
import { COLECOES_DA_NUVEM } from '../nucleo/colecoes-da-nuvem.js';

/** A implementação real está ligada (a tela de Configurações deixa configurar). */
export const implementada = true;

/** Coleções com dados de pessoas e as da rede: nunca são enviadas nesta entrega (a mesma lista da camada de dados). */
export const COLECOES_QUE_NAO_SAEM = dados.COLECOES_QUE_NAO_SINCRONIZAM;

/** Coleções que saem mas não entram nesta entrega (os Tijolos do app; a mesma lista da camada de dados). */
export const COLECOES_QUE_NAO_ENTRAM = dados.COLECOES_QUE_NAO_ENTRAM;

/** Os únicos endereços aceitos nesta entrega: os do servidor de exemplo, iguais aos da política de segurança. */
export const ENDERECOS_ACEITOS = Object.freeze(['http://localhost:8768', 'http://127.0.0.1:8768']);

/** Quantos registros vão, no máximo, em cada POST /registros. */
export const TAMANHO_DO_LOTE = 200;

/** Tamanho máximo (em caracteres do JSON) de um lote. Um registro maior que isso vai sozinho. */
export const BYTES_DO_LOTE = 4 * 1024 * 1024;

/**
 * Campos com arquivo gerado pelo app com dados de pessoas, em coleções que sincronizam: o arquivo nunca sai
 * (o documento sai, com o id do arquivo). O material do mês e o comprovante ficam em `fiscal` e `pagamentos`,
 * que já não saem. Caminho com ponto para campo dentro de objeto; posição de lista não entra no caminho.
 */
export const ARQUIVOS_QUE_NAO_SAEM = Object.freeze({
  fechamentos: Object.freeze(['relatorio']),
});

/** Textos para a tela. */
export const TEXTOS = Object.freeze({
  soNoAparelho: 'Guardado só neste aparelho.',
  tudoEnviado: 'Tudo enviado ao servidor.',
  enderecoNaoLiberado: 'Este endereço precisa ser liberado em uma versão nova do app.',
  faltaEndereco: 'Escreva o endereço do servidor.',
  faltaChave: 'Escreva a chave do servidor.',
  chaveInvalida: 'A chave tem espaço ou sinais que o app não aceita.',
  semRede: 'Sem internet agora. A fila fica guardada neste aparelho e sai quando a internet voltar.',
  foraDoAr: 'O servidor não respondeu. A fila fica guardada neste aparelho e sai na próxima vez.',
  chaveRecusada: 'O servidor não aceitou a chave. Confira a chave e salve de novo.',
  respostaEstranha: 'O servidor respondeu de um jeito que o app não entende. A fila fica guardada neste aparelho.',
  servidorOk: 'O servidor respondeu. Tudo certo.',
});

const CHAVE = 'sync'; // goi-sync: { endereco, chave, ligada, dispositivo, desde, ultimo, ultimoEnvio }
const CHAVE_DOS_ARQUIVOS = 'sync-arquivos'; // goi-sync-arquivos: { endereco, ids: { <id do arquivo>: url } }
const ESPERA_DEPOIS_DE_GRAVAR = 1500;
const ESPERA_AO_ABRIR = 1500;
const ESPERA_QUANDO_A_REDE_VOLTA = 300;
const TEMPO_DA_CHAMADA = 20000;
const TEMPO_DO_ARQUIVO = 120000;
const VOLTAS_SEGUIDAS = 3;
const FORMATO_DA_CHAVE = /^[\x21-\x7E]{1,200}$/;
const FORMATO_DO_DISPOSITIVO = /^[a-z0-9]{16}$/;

// ───────────────────────── regras (sem rede; testadas em testes/unidade/sync.test.js) ─────────────────────────

/**
 * Confere o endereço digitado. Vazio quer dizer "sem servidor".
 * @param {string} texto
 * @returns {{ok: true, endereco: string} | {ok: false, motivo: 'nao-liberado'}}
 */
export function normalizarEndereco(texto) {
  const bruto = typeof texto === 'string' ? texto.trim() : '';
  if (!bruto) return { ok: true, endereco: '' };
  let url;
  try {
    url = new URL(bruto);
  } catch {
    return { ok: false, motivo: 'nao-liberado' };
  }
  const limpo = url.username === '' && url.password === '' && url.pathname === '/' && !url.search && !url.hash && !bruto.includes('?') && !bruto.includes('#');
  if (!limpo || !ENDERECOS_ACEITOS.includes(url.origin)) return { ok: false, motivo: 'nao-liberado' };
  return { ok: true, endereco: url.origin };
}

/** true para uma chave que pode ir no cabeçalho (só letras, números e sinais, sem espaço). */
export function chaveValida(chave) {
  return typeof chave === 'string' && FORMATO_DA_CHAVE.test(chave);
}

function enderecoAceito(endereco) {
  return typeof endereco === 'string' && ENDERECOS_ACEITOS.includes(endereco) ? endereco : '';
}

/**
 * Ids de arquivo (do depósito do aparelho) ligados a um documento, em qualquer campo, menos os campos de
 * ARQUIVOS_QUE_NAO_SAEM. Um texto conta como arquivo quando tem o formato de id e `existe(id)` diz que ele está no
 * depósito.
 * @param {string} colecao
 * @param {object} doc
 * @param {(id: string) => boolean} existe
 * @param {{todos?: boolean}} [o] todos: true inclui também os campos que não saem (o que o documento usa)
 * @returns {string[]}
 */
export function arquivosDoDocumento(colecao, doc, existe, o = {}) {
  const negados = o.todos ? [] : (ARQUIVOS_QUE_NAO_SAEM[colecao] || []);
  const achados = new Set();
  const andar = (valor, caminho, fundo) => {
    if (fundo > 16 || valor === null || valor === undefined) return;
    if (typeof valor === 'string') {
      if (!negados.includes(caminho) && dados.idValido(valor) && existe(valor)) achados.add(valor);
      return;
    }
    if (Array.isArray(valor)) {
      for (const v of valor) andar(v, caminho, fundo + 1);
      return;
    }
    if (typeof valor === 'object') {
      for (const [k, v] of Object.entries(valor)) andar(v, caminho ? `${caminho}.${k}` : k, fundo + 1);
    }
  };
  andar(doc, '', 0);
  return [...achados];
}

/**
 * O registro como vai para o servidor: {colecao, id, dados}. As marcas locais (_pend e qualquer campo que comece
 * com "_") não vão.
 * @param {{colecao: string, doc: object}} par um item de dados.pendentes()
 */
export function registroParaEnviar({ colecao, doc }) {
  const limpo = {};
  for (const [k, v] of Object.entries(doc || {})) {
    if (!k.startsWith('_')) limpo[k] = v;
  }
  return { colecao, id: doc.id, dados: limpo };
}

/**
 * Separa os registros em lotes de até `tamanho` registros e até `bytes` caracteres de JSON, na mesma ordem.
 * Um registro sozinho maior que `bytes` vai num lote só dele.
 * @template T
 * @param {T[]} registros
 * @param {{tamanho?: number, bytes?: number}} [o]
 * @returns {T[][]}
 */
export function montarLotes(registros, o = {}) {
  const tamanho = Number.isInteger(o.tamanho) && o.tamanho > 0 ? o.tamanho : TAMANHO_DO_LOTE;
  const bytes = Number.isFinite(o.bytes) && o.bytes > 0 ? o.bytes : BYTES_DO_LOTE;
  const lotes = [];
  let atual = [];
  let somado = 0;
  for (const r of registros || []) {
    const peso = JSON.stringify(r).length + 1;
    if (atual.length && (atual.length >= tamanho || somado + peso > bytes)) {
      lotes.push(atual);
      atual = [];
      somado = 0;
    }
    atual.push(r);
    somado += peso;
  }
  if (atual.length) lotes.push(atual);
  return lotes;
}

function textoEstavel(valor) {
  if (Array.isArray(valor)) return `[${valor.map(textoEstavel).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const chaves = Object.keys(valor).sort().filter((k) => valor[k] !== undefined);
    return `{${chaves.map((k) => `${JSON.stringify(k)}:${textoEstavel(valor[k])}`).join(',')}}`;
  }
  return JSON.stringify(valor === undefined ? null : valor);
}

/** O documento do jeito que sai do aparelho (para comparar com o que foi enviado): a mesma cópia da fila. */
function comoSai(colecao, doc) {
  return registroParaEnviar({ colecao, doc: dados.copiaParaEnviar(colecao, doc) }).dados;
}

/**
 * A regra do _pend: o documento mudou depois de lido para o envio? Mudou quando sumiu, quando o atualizadoEm é outro,
 * ou quando o conteúdo que sai é outro (com o relógio parado, duas gravações podem ter o mesmo atualizadoEm).
 * @param {string} colecao
 * @param {object} enviado os dados que foram ao servidor
 * @param {object|null} atual o documento como está agora no aparelho
 */
export function mudouDesdeQueFoiLido(colecao, enviado, atual) {
  if (!atual || !enviado) return true;
  if (atual.atualizadoEm !== enviado.atualizadoEm) return true;
  return textoEstavel(comoSai(colecao, atual)) !== textoEstavel(comoSai(colecao, enviado));
}

/**
 * Confere um registro que veio do servidor e devolve o que pode entrar no aparelho, ou null.
 * Só coleções do app; nada de pessoas nem do que é só deste aparelho; o id do registro e o do documento batem;
 * marcas locais (campos que começam com "_") ficam de fora. O texto continua texto: as telas sempre escapam.
 * @param {*} bruto {colecao, id, dados, atualizado, dispositivo}
 * @returns {{colecao: string, doc: object}|null}
 */
export function registroRecebido(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return null;
  const { colecao, id } = bruto;
  if (typeof colecao !== 'string' || !COLECOES.includes(colecao)) return null;
  if (!dados.idValido(id)) return null;
  const d = bruto.dados;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  if (Object.hasOwn(d, 'id') && d.id !== id) return null;
  const doc = {};
  for (const [k, v] of Object.entries(d)) {
    if (!k.startsWith('_')) doc[k] = v;
  }
  doc.id = id;
  if (dados.naoSincroniza(colecao, doc) || COLECOES_QUE_NAO_ENTRAM.includes(colecao)) return null;
  return { colecao, doc };
}

/** Texto curto da fila, para as telas ("3 para enviar."). */
export function textoDaFila({ pendentes = 0, semRede = false, enviando = false } = {}) {
  const n = Math.max(0, Math.round(Number(pendentes) || 0));
  if (n === 0) return TEXTOS.tudoEnviado;
  const fila = `${n} para enviar`;
  if (semRede) return `Sem internet: ${fila}. A fila sai quando a internet voltar.`;
  if (enviando) return `Enviando ao servidor: ${fila}.`;
  return `${fila}.`;
}

function textoDosRecusados(arquivos, lotes, codigo, caidos = 0) {
  const partes = [];
  if (arquivos === 1) partes.push('1 arquivo foi recusado pelo servidor. O registro ligado a ele fica na fila; o resto foi enviado.');
  else if (arquivos > 1) partes.push(`${arquivos} arquivos foram recusados pelo servidor. Os registros ligados a eles ficam na fila; o resto foi enviado.`);
  if (caidos === 1) partes.push('1 arquivo não chegou ao servidor (a conexão caiu no meio). O registro ligado a ele fica na fila e vai na próxima vez; o resto foi enviado.');
  else if (caidos > 1) partes.push(`${caidos} arquivos não chegaram ao servidor (a conexão caiu no meio). Os registros ligados a eles ficam na fila e vão na próxima vez; o resto foi enviado.`);
  if (lotes) partes.push(`O servidor recusou parte do envio${codigo ? ` (código ${codigo})` : ''}. Essa parte fica na fila.`);
  return partes.join(' ');
}

// ───────────────────────── configuração (só neste aparelho; não entra no backup) ─────────────────────────

const ouvintes = new Set();
let avisoMarcado = null;

function avisarMudanca() {
  if (avisoMarcado) return;
  avisoMarcado = setTimeout(() => {
    avisoMarcado = null;
    for (const fn of [...ouvintes]) {
      try {
        fn();
      } catch (erro) {
        console.error('Erro em quem ouve a sincronização:', erro);
      }
    }
  }, 30);
}

function lida() {
  const c = dados.local.ler(CHAVE);
  return c && typeof c === 'object' && !Array.isArray(c) ? c : {};
}

function semRede() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * O que está configurado. A chave do servidor nunca é devolvida, só se existe.
 * @returns {{endereco: string, temChave: boolean, ligada: boolean}}
 */
export function configuracao() {
  if (auth.modoServidor()) {
    const entrou = auth.entrouNoServidor();
    return { endereco: auth.enderecoDoServidor(), temChave: entrou, ligada: entrou };
  }
  const c = lida();
  const endereco = enderecoAceito(c.endereco);
  const temChave = chaveValida(c.chave);
  return { endereco, temChave, ligada: Boolean(endereco) && temChave && c.ligada === true };
}

/** true quando há endereço aceito, chave e a sincronização está ligada. */
export function configurada() {
  return configuracao().ligada;
}

/**
 * Guarda o endereço, a chave e se está ligada. Tudo fica só neste aparelho e não entra no backup.
 * - endereco vazio: esquece o servidor (endereço, chave e a lista de arquivos já enviados) e desliga.
 * - endereco fora do servidor de exemplo: não guarda nada ({ ok: false, motivo: 'nao-liberado' }).
 * - chave vazia ou ausente: mantém a chave que já estava guardada.
 * - ligada: true sincroniza logo em seguida.
 * @param {{endereco?: string, chave?: string, ligada?: boolean}} [o]
 * @returns {Promise<{ok: boolean, motivo?: string, texto?: string, esquecido?: boolean}>}
 */
export async function configurar(o = {}) {
  // No modo servidor, quem escolhe o servidor é quem publica o app; a pessoa só entra ou sai com o número.
  if (auth.modoServidor()) return { ok: false, motivo: 'modo-servidor', texto: TEXTOS_DA_NUVEM.modoServidor };
  const atual = lida();
  const novo = { ...atual };
  if (Object.hasOwn(o, 'endereco')) {
    const n = normalizarEndereco(o.endereco);
    if (!n.ok) return { ok: false, motivo: n.motivo, texto: TEXTOS.enderecoNaoLiberado };
    if (!n.endereco) {
      dados.local.apagar(CHAVE);
      dados.local.apagar(CHAVE_DOS_ARQUIVOS);
      avisarMudanca();
      return { ok: true, esquecido: true };
    }
    if (n.endereco !== atual.endereco) {
      // Servidor novo: recebe tudo de novo e envia tudo de novo (registros e arquivos; veja abaixo).
      novo.endereco = n.endereco;
      novo.desde = '';
      novo.ultimo = null;
      novo.ultimoEnvio = null;
    }
  }
  if (typeof o.chave === 'string' && o.chave.trim()) {
    const chave = o.chave.trim();
    if (!chaveValida(chave)) return { ok: false, motivo: 'chave-invalida', texto: TEXTOS.chaveInvalida };
    if (chave !== atual.chave) novo.ultimo = null;
    novo.chave = chave;
  }
  if (Object.hasOwn(o, 'ligada')) {
    if (o.ligada === true) {
      if (!enderecoAceito(novo.endereco)) return { ok: false, motivo: 'falta-endereco', texto: TEXTOS.faltaEndereco };
      if (!chaveValida(novo.chave)) return { ok: false, motivo: 'falta-chave', texto: TEXTOS.faltaChave };
    }
    novo.ligada = o.ligada === true;
  }
  if (typeof novo.dispositivo !== 'string' || !FORMATO_DO_DISPOSITIVO.test(novo.dispositivo)) novo.dispositivo = dados.idAleatorio(16);
  dados.local.gravar(CHAVE, novo);
  // Desligou, trocou o servidor ou a chave: a volta que estiver no meio para (a chamada em andamento é cortada).
  if (novo.ligada !== true || novo.endereco !== atual.endereco || novo.chave !== atual.chave) cortarChamadas();
  // O servidor novo não tem nada daqui: tudo o que sincroniza volta para a fila (os arquivos já vão de novo,
  // porque a lista dos enviados é por servidor).
  if (atual.endereco && novo.endereco !== atual.endereco) await dados.marcarTudoParaEnviar();
  avisarMudanca();
  if (novo.ligada === true && atual.ligada !== true) agendar(0);
  return { ok: true };
}

/** Grava a situação do último envio, se o servidor configurado ainda é o mesmo. */
function anotar(endereco, mudancas) {
  const c = lida();
  if (c.endereco !== endereco) return;
  dados.local.gravar(CHAVE, { ...c, ...mudancas });
}

function arquivosEnviados(endereco) {
  const a = dados.local.ler(CHAVE_DOS_ARQUIVOS);
  return a && typeof a === 'object' && a.endereco === endereco && a.ids && typeof a.ids === 'object' ? { ...a.ids } : {};
}

function anotarArquivoEnviado(endereco, id, url) {
  if (lida().endereco !== endereco) return;
  const ids = arquivosEnviados(endereco);
  ids[id] = typeof url === 'string' ? url.slice(0, 500) : '';
  dados.local.gravar(CHAVE_DOS_ARQUIVOS, { endereco, ids });
}

// ───────────────────────── chamadas ao servidor ─────────────────────────

class ErroDoServidor extends Error {
  constructor(motivo, texto) {
    super(texto);
    this.motivo = motivo;
    this.texto = texto;
  }
}

/** Chamadas em andamento: configurar corta todas quando a sincronização é desligada ou muda de servidor. */
const emAndamento = new Set();

function cortarChamadas() {
  for (const controle of [...emAndamento]) {
    try {
      controle.abort();
    } catch { /* já terminou */ }
  }
}

/** A configuração ainda é a mesma com que a volta começou (ligada, mesmo endereço e mesma chave)? */
function aindaVale(conexao) {
  // O teste do servidor (botão "Testar") não é volta: vale mesmo com a sincronização desligada.
  if (conexao.avulsa === true) return true;
  const c = lida();
  return c.ligada === true && enderecoAceito(c.endereco) === conexao.endereco && c.chave === conexao.chave;
}

/** Para a volta se a sincronização foi desligada (ou mudou de servidor ou de chave) no meio dela. */
function conferirSeAindaVale(conexao) {
  if (!aindaVale(conexao)) throw new ErroDoServidor('desligada', '');
}

async function chamar(conexao, caminho, o = {}) {
  conferirSeAindaVale(conexao);
  const controle = typeof AbortController === 'function' ? new AbortController() : null;
  if (controle) emAndamento.add(controle);
  const relogio = controle ? setTimeout(() => controle.abort(), o.tempoMaximo || TEMPO_DA_CHAMADA) : null;
  const cabecalhos = { Authorization: `Bearer ${conexao.chave}` };
  if (o.tipo) cabecalhos['Content-Type'] = o.tipo;
  try {
    return await fetch(`${conexao.endereco}${caminho}`, {
      method: o.metodo || 'GET',
      headers: cabecalhos,
      body: o.corpo === undefined ? null : o.corpo,
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: controle ? controle.signal : undefined,
    });
  } catch {
    // Cortada porque a sincronização foi desligada no meio: não é erro do servidor.
    conferirSeAindaVale(conexao);
    // Sem conexão, servidor fora do ar, tempo esgotado ou endereço barrado: tudo vira o mesmo recado simples.
    throw new ErroDoServidor('fora-do-ar', TEXTOS.foraDoAr);
  } finally {
    if (relogio) clearTimeout(relogio);
    if (controle) emAndamento.delete(controle);
  }
}

/** O servidor responde ao /status agora? (depois de um arquivo que caiu na rede) */
async function servidorResponde(conexao) {
  try {
    const resposta = await chamar(conexao, '/status');
    conferirResposta(resposta);
    return resposta.ok;
  } catch (erro) {
    if (erro instanceof ErroDoServidor && (erro.motivo === 'chave-recusada' || erro.motivo === 'desligada')) throw erro;
    return false;
  }
}

async function lerJson(resposta) {
  try {
    return await resposta.json();
  } catch {
    return null;
  }
}

function conferirResposta(resposta) {
  if (resposta.status === 401 || resposta.status === 403) throw new ErroDoServidor('chave-recusada', TEXTOS.chaveRecusada);
}

function conexaoDe(c) {
  const endereco = enderecoAceito(c.endereco);
  if (!endereco || !chaveValida(c.chave)) return null;
  return { endereco, chave: c.chave, dispositivo: typeof c.dispositivo === 'string' ? c.dispositivo : '' };
}

/**
 * Testa o servidor configurado (GET /status). Não precisa estar ligada.
 * @returns {Promise<{ok: boolean, motivo?: string, texto: string}>}
 */
export async function testar() {
  if (auth.modoServidor()) {
    const status = await auth.statusDoServidor();
    return status ? { ok: true, texto: TEXTOS_DA_NUVEM.servidorOk } : { ok: false, motivo: semRede() ? 'sem-rede' : 'fora-do-ar', texto: semRede() ? TEXTOS_DA_NUVEM.semRede : TEXTOS_DA_NUVEM.foraDoAr };
  }
  const c = lida();
  if (!enderecoAceito(c.endereco)) return { ok: false, motivo: 'falta-endereco', texto: TEXTOS.faltaEndereco };
  if (!chaveValida(c.chave)) return { ok: false, motivo: 'falta-chave', texto: TEXTOS.faltaChave };
  if (semRede()) return { ok: false, motivo: 'sem-rede', texto: TEXTOS.semRede };
  try {
    const resposta = await chamar({ ...conexaoDe(c), avulsa: true }, '/status');
    conferirResposta(resposta);
    if (!resposta.ok) return { ok: false, motivo: 'recusou', texto: `O servidor respondeu com erro (código ${resposta.status}).` };
    const j = await lerJson(resposta);
    if (!j || j.ok !== true) return { ok: false, motivo: 'resposta-estranha', texto: TEXTOS.respostaEstranha };
    return { ok: true, texto: TEXTOS.servidorOk };
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return { ok: false, motivo: erro.motivo, texto: erro.texto };
    throw erro;
  }
}

/** Ids de arquivo que nunca saem: os ligados a documentos que não sincronizam e os dos campos que não saem. */
async function arquivosQueFicam(existe) {
  const ids = new Set();
  const colecoes = new Set([...dados.COLECOES_QUE_NAO_SINCRONIZAM, ...dados.COLECOES_SO_DO_APARELHO, ...Object.keys(ARQUIVOS_QUE_NAO_SAEM)]);
  for (const colecao of colecoes) {
    for (const doc of await dados.listar(colecao, { removidos: true })) {
      const todos = arquivosDoDocumento(colecao, doc, existe, { todos: true });
      if (dados.naoSincroniza(colecao, doc)) {
        for (const id of todos) ids.add(id);
        continue;
      }
      const saem = new Set(arquivosDoDocumento(colecao, doc, existe));
      for (const id of todos) if (!saem.has(id)) ids.add(id);
    }
  }
  return ids;
}

async function enviarArquivo(conexao, id) {
  const blob = await dados.lerArquivo(id);
  if (!blob) return { ok: false, motivo: 'sumiu' };
  const corpo = new FormData();
  corpo.append('id', id);
  // O nome do arquivo que vai é o id: o nome dado no aparelho pode ter texto da pessoa.
  corpo.append('arquivo', blob, id);
  const resposta = await chamar(conexao, '/arquivos', { metodo: 'POST', corpo, tempoMaximo: TEMPO_DO_ARQUIVO });
  conferirResposta(resposta);
  if (!resposta.ok) return { ok: false, motivo: 'recusado', codigo: resposta.status };
  const j = await lerJson(resposta);
  if (!j || typeof j !== 'object') return { ok: false, motivo: 'resposta-estranha' };
  return { ok: true, url: typeof j.url === 'string' ? j.url : '' };
}

/** Envia os arquivos e os registros que faltam. Lança ErroDoServidor quando não dá para seguir (rede, chave). */
async function enviar(conexao) {
  const saida = { enviados: 0, arquivos: 0, arquivosRecusados: 0, arquivosCaidos: 0, lotesRecusados: 0, codigo: null };
  const fila = await dados.pendentes();
  if (!fila.length) return saida;

  const existentes = new Set(await dados.idsDeArquivos());
  const existe = (id) => existentes.has(id);
  const jaEnviados = arquivosEnviados(conexao.endereco);
  const doDocumento = fila.map(({ colecao, doc }) => arquivosDoDocumento(colecao, doc, existe));
  const faltam = new Set(doDocumento.flat().filter((id) => !Object.hasOwn(jaEnviados, id)));

  const ficam = faltam.size ? await arquivosQueFicam(existe) : new Set();
  const recusados = new Set();
  for (const id of faltam) {
    if (ficam.has(id)) continue;
    let r;
    try {
      r = await enviarArquivo(conexao, id);
    } catch (erro) {
      // A rede caiu neste arquivo (conexão reiniciada, envio que passou do tempo). Se o servidor ainda responde,
      // só este arquivo fica para a próxima vez e o resto segue; se não responde, a volta para (a fila fica).
      if (!(erro instanceof ErroDoServidor) || erro.motivo !== 'fora-do-ar' || !(await servidorResponde(conexao))) throw erro;
      saida.arquivosCaidos += 1;
      recusados.add(id);
      continue;
    }
    if (r.ok) {
      jaEnviados[id] = r.url;
      anotarArquivoEnviado(conexao.endereco, id, r.url);
      saida.arquivos += 1;
    } else {
      recusados.add(id);
      if (r.codigo) saida.codigo = r.codigo;
    }
  }
  saida.arquivosRecusados = recusados.size - saida.arquivosCaidos;

  // O documento vai quando todos os arquivos dele já estão no servidor (ou não saem, como o relatório da semana).
  const prontos = fila.filter((_, i) => doDocumento[i].every((id) => ficam.has(id) || Object.hasOwn(jaEnviados, id)));
  for (const lote of montarLotes(prontos.map(registroParaEnviar))) {
    const resposta = await chamar(conexao, '/registros', {
      metodo: 'POST',
      tipo: 'application/json',
      corpo: JSON.stringify({ dispositivo: conexao.dispositivo, registros: lote }),
    });
    conferirResposta(resposta);
    if (!resposta.ok) {
      saida.lotesRecusados += 1;
      saida.codigo = resposta.status;
      continue;
    }
    const j = await lerJson(resposta);
    if (!j || !Array.isArray(j.ok)) throw new ErroDoServidor('resposta-estranha', TEXTOS.respostaEstranha);
    const aceitos = new Set(j.ok.filter((x) => typeof x === 'string'));
    for (const r of lote) {
      if (!aceitos.has(r.id)) continue;
      saida.enviados += 1;
      // Só tira a marca se o documento não mudou desde que foi lido: o que mudou no meio vai na próxima volta.
      const agoraNoAparelho = await dados.ler(r.colecao, r.id);
      if (mudouDesdeQueFoiLido(r.colecao, r.dados, agoraNoAparelho)) continue;
      await dados.marcarEnviado(r.colecao, r.id, r.dados.atualizadoEm);
    }
  }
  return saida;
}

/** Recebe o que mudou no servidor desde a última vez. */
async function receber(conexao, desde) {
  const resposta = await chamar(conexao, `/registros?desde=${encodeURIComponent(desde || '')}`);
  conferirResposta(resposta);
  if (!resposta.ok) throw new ErroDoServidor('recusou', `O servidor respondeu com erro (código ${resposta.status}). A fila fica guardada neste aparelho.`);
  const j = await lerJson(resposta);
  if (!j || !Array.isArray(j.registros)) throw new ErroDoServidor('resposta-estranha', TEXTOS.respostaEstranha);
  let recebidos = 0;
  let recusados = 0;
  for (const bruto of j.registros) {
    // Desligada (ou os dados apagados) no meio da chegada: o resto não entra.
    conferirSeAindaVale(conexao);
    // O que saiu deste aparelho volta igual: não precisa gravar de novo.
    if (bruto && typeof bruto === 'object' && conexao.dispositivo && bruto.dispositivo === conexao.dispositivo) continue;
    const pronto = registroRecebido(bruto);
    if (!pronto) {
      recusados += 1;
      continue;
    }
    try {
      if (await dados.receber(pronto.colecao, pronto.doc)) recebidos += 1;
    } catch (erro) {
      recusados += 1;
      console.warn('Um registro do servidor não pôde ser guardado:', erro && erro.message ? erro.message : erro);
    }
  }
  const agora = typeof j.agora === 'string' && j.agora.length <= 64 ? j.agora : null;
  return { recebidos, recusados, agora };
}

// ───────────────────────── sincronizar ─────────────────────────

let rodando = null;
let deNovo = false;

async function umaVolta() {
  const c = lida();
  const conexao = conexaoDe(c);
  if (!conexao || c.ligada !== true) return { ok: false, motivo: 'desligada', enviados: 0, recebidos: 0 };
  if (semRede()) return { ok: false, motivo: 'sem-rede', texto: TEXTOS.semRede, enviados: 0, recebidos: 0 };
  const quando = tempo.agora();
  let envio = { enviados: 0, arquivos: 0, arquivosRecusados: 0, arquivosCaidos: 0, lotesRecusados: 0, codigo: null };
  let chegada = { recebidos: 0, recusados: 0, agora: null };
  try {
    envio = await enviar(conexao);
    chegada = await receber(conexao, typeof c.desde === 'string' ? c.desde : '');
  } catch (erro) {
    if (!(erro instanceof ErroDoServidor)) throw erro;
    // Desligada no meio: para sem anotar erro (não foi o servidor).
    if (erro.motivo === 'desligada') return { ok: false, motivo: 'desligada', enviados: envio.enviados, recebidos: 0 };
    anotar(conexao.endereco, { ultimo: { quando, enviados: envio.enviados, recebidos: 0, erro: erro.texto, motivo: erro.motivo } });
    return { ok: false, motivo: erro.motivo, texto: erro.texto, enviados: envio.enviados, recebidos: 0 };
  }
  const problema = textoDosRecusados(envio.arquivosRecusados, envio.lotesRecusados, envio.codigo, envio.arquivosCaidos);
  const mudancas = {
    ultimo: { quando, enviados: envio.enviados, recebidos: chegada.recebidos, erro: problema, motivo: problema ? 'recusado' : null },
  };
  if (!problema) mudancas.ultimoEnvio = quando;
  if (chegada.agora) mudancas.desde = chegada.agora;
  anotar(conexao.endereco, mudancas);
  return {
    ok: !problema,
    ...(problema ? { motivo: 'recusado', texto: problema } : {}),
    enviados: envio.enviados,
    arquivos: envio.arquivos,
    arquivosRecusados: envio.arquivosRecusados,
    arquivosCaidos: envio.arquivosCaidos,
    recebidos: chegada.recebidos,
  };
}

/**
 * Envia o que falta e recebe o que mudou. Desligada, não faz nenhuma chamada. Sem rede, não tenta (a fila fica).
 * Uma sincronização por vez em todas as abas do aparelho; pedida durante outra, roda de novo no fim.
 * @returns {Promise<{ok: boolean, motivo?: string, texto?: string, enviados: number, recebidos: number}>}
 */
export function sincronizar() {
  if (!configurada()) return Promise.resolve({ ok: false, motivo: 'desligada', enviados: 0, recebidos: 0 });
  if (rodando) {
    deNovo = true;
    return rodando;
  }
  rodando = (async () => {
    let saida;
    let voltas = 0;
    do {
      deNovo = false;
      voltas += 1;
      saida = await dados.emOrdemNoAparelho(dados.FILA_DA_SINCRONIZACAO, () => (auth.modoServidor() ? umaVoltaNaNuvem() : umaVolta()));
    } while (deNovo && saida.ok && voltas < VOLTAS_SEGUIDAS);
    return saida;
  })().finally(() => {
    rodando = null;
    // Pedido que chegou na última volta: vai daqui a pouco, sem segurar quem esperava esta.
    if (deNovo) {
      deNovo = false;
      agendar(ESPERA_DEPOIS_DE_GRAVAR);
    }
    avisarMudanca();
  });
  avisarMudanca();
  return rodando;
}

/**
 * Situação para mostrar na tela.
 * @returns {Promise<{implementada: boolean, ligada: boolean, endereco: string, temChave: boolean, pendentes: number,
 *   enviando: boolean, semRede: boolean, ultimo: null|{quando: string, enviados: number, recebidos: number, erro: string},
 *   ultimoEnvio: string|null, texto: string}>}
 */
export async function estado() {
  if (auth.modoServidor()) return estadoNaNuvem();
  const cfg = configuracao();
  const c = lida();
  const base = {
    implementada,
    ligada: cfg.ligada,
    endereco: cfg.endereco,
    temChave: cfg.temChave,
    enviando: Boolean(rodando),
    semRede: semRede(),
    ultimo: c.ultimo && typeof c.ultimo === 'object' && !Array.isArray(c.ultimo) ? c.ultimo : null,
    ultimoEnvio: typeof c.ultimoEnvio === 'string' ? c.ultimoEnvio : null,
  };
  if (!cfg.ligada) return { ...base, pendentes: 0, texto: TEXTOS.soNoAparelho };
  let pendentes = 0;
  try {
    pendentes = (await dados.pendentes()).length;
  } catch {
    pendentes = 0;
  }
  return { ...base, pendentes, texto: textoDaFila({ pendentes, semRede: base.semRede, enviando: base.enviando }) };
}

/** Avisa quando a situação muda (fila, erro, fim de um envio, rede). Devolve a função que cancela. */
export function aoMudar(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

// ───────────────────────── quando sincroniza sozinha ─────────────────────────

let ligadoNaPagina = false;
let relogioAgendado = null;
let disparaEm = 0;

function marcaDeEspera() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : 0;
}

function agendar(pedido) {
  if (!ligadoNaPagina || !configurada()) return;
  // Modo servidor depois de um 408: nunca tenta de novo antes da espera (30 s, 2 min, 10 min).
  const ms = auth.modoServidor() ? Math.max(pedido, esperaRestante()) : pedido;
  const quando = marcaDeEspera() + ms;
  // Já marcado para antes: fica como está (gravações seguidas não empurram o envio para sempre).
  if (relogioAgendado && disparaEm <= quando) return;
  clearTimeout(relogioAgendado);
  disparaEm = quando;
  relogioAgendado = setTimeout(() => {
    relogioAgendado = null;
    sincronizar().catch((erro) => console.warn('A sincronização não terminou:', erro && erro.message ? erro.message : erro));
  }, ms);
}

/**
 * Liga a sincronização automática nesta página: ao abrir o app, ao voltar a rede (evento online), ao voltar para a
 * frente e a cada gravação (com espera curta). Sem servidor ligado, não faz nada. Pode ser chamada mais de uma vez.
 * Quem chama é a partida do app (js/app.js, iniciar).
 */
export function iniciar() {
  if (ligadoNaPagina || typeof window === 'undefined' || typeof document === 'undefined') return;
  ligadoNaPagina = true;
  window.addEventListener('online', () => {
    avisarMudanca();
    agendar(ESPERA_QUANDO_A_REDE_VOLTA);
  });
  window.addEventListener('offline', () => avisarMudanca());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') agendar(ESPERA_AO_ABRIR);
  });
  dados.aoMudar(({ origem }) => {
    avisarMudanca();
    if (origem === 'local' || origem === 'importacao') agendar(ESPERA_DEPOIS_DE_GRAVAR);
  });
  // Modo servidor: o endereço vem da instalação; entrar ou sair da conta da nuvem liga ou desliga a sincronização.
  auth.aoMudarServidor(() => {
    avisarMudanca();
    agendar(ESPERA_QUANDO_A_REDE_VOLTA);
  });
  auth.prepararServidor().then(() => {
    avisarMudanca();
    agendar(ESPERA_AO_ABRIR);
  }).catch(() => {});
  agendar(ESPERA_AO_ABRIR);
}


// ═════════════════════════ MODO SERVIDOR: sincronização por obra (docs/servidor-api.md, 2.5 e 6.9) ═════════════════════════

/**
 * O único pedido de rede do modo servidor: entrar, sair, convites e sincronização passam por aqui (js/servicos/auth.js
 * monta o pedido, com o token só no cabeçalho Authorization). Sem cookie, sem cache, sem seguir redirecionamento e sem
 * dizer de que página veio. Só é chamado com o endereço do servidor da instalação.
 * @param {string} url
 * @param {RequestInit} [init] método, cabeçalhos, corpo e sinal de corte
 * @returns {Promise<Response>}
 */
export function pedirAoServidorDaNuvem(url, init = {}) {
  return fetch(url, {
    ...init,
    mode: 'cors',
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
}

/**
 * O campo `servidor` de dados/instalacao.json, do próprio app ('' sem o campo ou sem o arquivo). Enquanto
 * js/instalacao.js não guarda o campo (PEDIDO PARA A INTEGRAÇÃO), ele é lido aqui.
 * @returns {Promise<string>}
 */
export async function lerServidorDaInstalacao() {
  if (typeof fetch !== 'function' || typeof location === 'undefined') return '';
  try {
    const resposta = await fetch(new URL('../../dados/instalacao.json', import.meta.url), { cache: 'no-cache' });
    if (!resposta.ok) return '';
    const j = await resposta.json();
    return j && typeof j === 'object' && typeof j.servidor === 'string' ? j.servidor : '';
  } catch {
    return '';
  }
}

/**
 * Coleções que o servidor aceita (as de pessoas, as do cofre, tijolos e fatos ficam no aparelho): a mesma lista do
 * servidor, de js/nucleo/colecoes-da-nuvem.js.
 */
export const COLECOES_DO_SERVIDOR = COLECOES_DA_NUVEM;

/** Esperas depois de um 408 (tempo-esgotado): 30 s, 2 min e 10 min (e fica nos 10 min). Nunca repete na hora. */
export const ESPERAS_DO_TEMPO_ESGOTADO = Object.freeze([30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000]);

/** Tempo do app para um arquivo, no modo servidor (o servidor aceita até 10 min de envio lento). */
export const TEMPO_DO_ARQUIVO_NA_NUVEM = 11 * 60 * 1000;

const PAGINA_DE_REGISTROS = 500;
const PAGINAS_POR_VOLTA = 40;
/** Quantos arquivos, no máximo, cada volta baixa. O que passar fica na lista "a baixar" e vai na volta seguinte. */
export const ARQUIVOS_BAIXADOS_POR_VOLTA = 30;
/** Falhas seguidas (contadas entre as voltas) antes de dar um tempo para aquele arquivo. */
export const TENTATIVAS_DE_BAIXAR = 3;
/** O tempo que um arquivo espera depois de TENTATIVAS_DE_BAIXAR falhas seguidas (depois, tenta de novo do zero). */
export const ESPERA_DEPOIS_DAS_TENTATIVAS = 6 * 60 * 60 * 1000;
const CHAVE_DA_NUVEM = 'servidor-sync'; // goi-servidor-sync: { conta, obras, fora, soNoAparelho, eu, ultimo, ultimoEnvio }
const CHAVE_DO_DESDE = 'servidor-desde'; // goi-servidor-desde: { <obra>: desde }
const CHAVE_DOS_MEMBROS = 'servidor-membros'; // goi-servidor-membros: { <obra>: { versao, marca } } (marca: o espelho como ficou)
// goi-servidor-arquivos: { conta, ids: { '<obra>/<arquivo>': 1 } (já está na nuvem e neste aparelho),
//   baixar: { '<obra>/<arquivo>': { falhas, depois } } (falta chegar; guardado fora da volta),
//   nao: { '<obra>/<arquivo>': 1 } (a nuvem respondeu 404: não é arquivo, ou este papel não lê; não pede de novo) }
const CHAVE_DOS_ARQUIVOS_NA_NUVEM = 'servidor-arquivos';
const FORMATO_DO_CURSOR = /^\d{1,15}$/;
const FORMATO_DO_NOME_DO_COFRE = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/** Textos do modo servidor, para a tela. */
export const TEXTOS_DA_NUVEM = Object.freeze({
  semConta: 'Guardado só neste aparelho. Entre com o seu número para guardar na nuvem.',
  tudoNaNuvem: 'Tudo guardado na nuvem.',
  conflito: 'Outra pessoa mudou isto antes. Ficou a versão mais nova.',
  relogio: 'Confira a data e a hora do celular.',
  'fora-da-obra': 'Você não participa mais desta obra. A cópia fica neste aparelho.',
  'obra-apagada': 'Esta obra foi apagada pelo titular. A cópia fica neste aparelho.',
  recusados: 'Parte do que mudou não foi aceita pela nuvem e ficou só neste aparelho.',
  arquivoRecusado: 'Um arquivo não foi aceito pela nuvem. O que está ligado a ele fica na fila.',
  loteRecusado: 'A nuvem recusou parte do envio. Essa parte fica na fila.',
  soNoAparelho: 'Uma obra ficou só neste aparelho.',
  contaApagada: 'Esta conta foi apagada da nuvem. O que está neste aparelho continua aqui.', // = auth.TEXTO_DA_CONTA_APAGADA
  tempoEsgotado: 'A internet está lenta. O app tenta de novo daqui a pouco.',
  semRede: 'Sem internet agora. As suas obras continuam no aparelho e vão para a nuvem quando a internet voltar.',
  foraDoAr: 'A nuvem não respondeu agora. A fila fica guardada neste aparelho e sai na próxima vez.',
  sessaoVencida: 'Entre de novo com o seu número para continuar guardando na nuvem.',
  respostaEstranha: 'A nuvem respondeu de um jeito que o app não entende. A fila fica guardada neste aparelho.',
  modoServidor: 'Neste app a nuvem já vem escolhida. Para guardar na nuvem, entre com o seu número.',
  servidorOk: 'A nuvem respondeu. Tudo certo.',
});

/**
 * Nomes de campo que guardam id de arquivo do depósito, em qualquer nível do documento (numa lista, vale o nome da
 * lista: `fotos: [id, id]`, `paginas: [id]`; num objeto, o nome de dentro: `nota.arquivo`, `recebimento.foto`).
 * É a regra de QUEM RECEBE: o aparelho que recebe ainda não tem o arquivo e, pelo id, não sabe se é arquivo ou
 * documento. Quem envia acha os arquivos em qualquer campo (arquivosDoDocumento: o id está no depósito) e o servidor
 * também (qualquer campo cujo valor é um arquivo guardado lá). Por isso esta lista cobre todo campo de arquivo do
 * modelo (docs/CONTRATO-dados: fotos.arquivo, revisoes.arquivo, documentos.arquivo, compras.nota.arquivo,
 * compras.recebimento.foto, compras.devolucao.foto, pedidos.fotos, mensagens.anexo, projetos.paginas,
 * projetos.miniatura, …). CAMPO NOVO QUE GUARDA ARQUIVO ENTRA AQUI (e no teste "todo campo de arquivo do modelo").
 * Nome a mais não custa: o id que não é arquivo recebe 404 uma vez e não é pedido de novo.
 */
export const CAMPOS_DE_ARQUIVO = Object.freeze([
  'arquivo', 'arquivos', 'anexo', 'anexos', 'foto', 'fotos', 'imagem', 'imagens', 'planta', 'plantas',
  'pagina', 'paginas', 'miniatura', 'miniaturas', 'comprovante', 'relatorio',
]);

/** Campos com nome de arquivo que guardam id de DOCUMENTO (medicoes.foto é o id do registro em `fotos`). */
export const CAMPOS_QUE_NAO_SAO_ARQUIVO = Object.freeze({ medicoes: Object.freeze(['foto']) });

/**
 * Ids de arquivo que um registro que CHEGOU cita (a regra de quem recebe; veja CAMPOS_DE_ARQUIVO). Fora: os campos de
 * ARQUIVOS_QUE_NAO_SAEM (o arquivo nunca sobe), os de CAMPOS_QUE_NAO_SAO_ARQUIVO e o próprio id do registro.
 * @param {string} colecao
 * @param {object} doc
 * @returns {string[]}
 */
export function arquivosCitadosNaChegada(colecao, doc) {
  const negados = [...(ARQUIVOS_QUE_NAO_SAEM[colecao] || []), ...(CAMPOS_QUE_NAO_SAO_ARQUIVO[colecao] || [])];
  const achados = new Set();
  if (!doc || typeof doc !== 'object') return [];
  const andar = (valor, caminho, campo, fundo) => {
    if (fundo > 16 || valor === null || valor === undefined) return;
    if (typeof valor === 'string') {
      if (CAMPOS_DE_ARQUIVO.includes(campo) && !negados.includes(caminho) && dados.idValido(valor) && valor !== doc.id) achados.add(valor);
      return;
    }
    if (Array.isArray(valor)) {
      for (const v of valor) andar(v, caminho, campo, fundo + 1);
      return;
    }
    if (typeof valor === 'object') {
      for (const [k, v] of Object.entries(valor)) andar(v, caminho ? `${caminho}.${k}` : k, k, fundo + 1);
    }
  };
  andar(doc, '', '', 0);
  return [...achados];
}

/**
 * Quantas obras ficaram só neste aparelho, em texto ("Uma obra ficou…", "2 obras ficaram…"). Zero: ''.
 * @param {number} quantas
 */
export function textoDeObrasSoNoAparelho(quantas) {
  const n = Math.max(0, Math.round(Number(quantas) || 0));
  if (n === 0) return '';
  return n === 1 ? TEXTOS_DA_NUVEM.soNoAparelho : `${n} obras ficaram só neste aparelho.`;
}

/**
 * Texto curto da fila no modo servidor. Com obra que ficou só neste aparelho (`presas`: id em uso, fora da obra,
 * obra apagada), nunca diz "Tudo guardado na nuvem": conta as obras.
 */
export function textoDaFilaNaNuvem({ pendentes = 0, semRede: sem = false, enviando = false, presas = 0 } = {}) {
  const n = Math.max(0, Math.round(Number(pendentes) || 0));
  const soAqui = textoDeObrasSoNoAparelho(presas);
  if (n === 0) return soAqui || TEXTOS_DA_NUVEM.tudoNaNuvem;
  const fila = n === 1 ? '1 mudança para guardar na nuvem' : `${n} mudanças para guardar na nuvem`;
  let texto = `${fila}.`;
  if (sem) texto = `Sem internet: ${fila}. Vai quando a internet voltar.`;
  else if (enviando) texto = `Guardando na nuvem: ${fila}.`;
  return soAqui ? `${texto} ${soAqui}` : texto;
}

/**
 * A obra pode subir como obra nova desta conta? (titular aqui, não removida, não é a obra de exemplo, não é simulação)
 * @param {object|null} obra
 * @param {string} conta
 */
export function obraQueSobe(obra, conta) {
  return Boolean(obra && !obra.removido && obra.titular === conta && obra.exemplo !== true && obra.simulado !== true);
}

/** Quantas vezes o app troca o id de uma obra que a nuvem diz que está em uso, numa volta. */
export const TROCAS_DE_ID_DA_OBRA = 2;

function contemTexto(valor, velho) {
  if (typeof valor === 'string') return valor.includes(velho);
  if (Array.isArray(valor)) return valor.some((v) => contemTexto(v, velho));
  if (valor && typeof valor === 'object') return Object.entries(valor).some(([k, v]) => k.includes(velho) || contemTexto(v, velho));
  return false;
}

/**
 * Troca o id de uma obra deste aparelho por outro (409 id-em-uso ao subir): a obra nasce com o id novo e a velha fica
 * removida; todo documento que aponta para ela (`obra`, ids que levam o id da obra, listas) muda junto, e também as
 * chaves locais (obra aberta, rascunhos). Os arquivos não mudam (o id do arquivo não leva o da obra). Tudo o que muda
 * vai para a fila, para subir com o id novo. A sessão e o estado da nuvem não são tocados (a volta cuida deles).
 * PEDIDO PARA A INTEGRAÇÃO: virar dados.trocarIdDaObra(velho, novo) em js/dados.js (seção 2.4).
 * @param {string} velho id da obra hoje (id do app: 12 letras ou mais)
 * @param {string} novo id novo (dados.novoId())
 * @returns {Promise<number>} quantos documentos mudaram
 */
export async function trocarIdDaObraNoAparelho(velho, novo) {
  if (!dados.idValido(velho) || !dados.idValido(novo) || velho === novo || velho.length < 12) return 0;
  const pares = [];
  for (const { colecao, doc } of await dados.tudo()) {
    if (!doc || !contemTexto(doc, velho)) continue;
    const limpo = {};
    for (const [k, v] of Object.entries(doc)) if (!k.startsWith('_')) limpo[k] = v;
    const trocado = auth.trocarIdNoValor(limpo, velho, novo);
    if (trocado.id !== doc.id) {
      if (!(await dados.ler(colecao, trocado.id))) pares.push({ colecao, doc: trocado });
      if (!doc.removido) pares.push({ colecao, doc: { ...limpo, removido: true } });
    } else {
      pares.push({ colecao, doc: trocado });
    }
  }
  if (pares.length) await dados.gravarVarios(pares);
  const intocadas = new Set([`goi-${CHAVE_DA_NUVEM}`, 'goi-servidor-sessao']);
  for (const chave of dados.local.chaves()) {
    if (intocadas.has(chave)) continue;
    const valor = dados.local.ler(chave);
    if (!chave.includes(velho) && !contemTexto(valor, velho)) continue;
    const nova = chave.split(velho).join(novo);
    dados.local.gravar(nova, auth.trocarIdNoValor(valor, velho, novo));
    if (nova !== chave) dados.local.apagar(chave);
  }
  return pares.length;
}

/**
 * Para quais obras um registro da fila vai (o canal é por obra). A casa e a loja da casa (fornecedor sem obra) vão em
 * cada obra que aponta para a casa. Fora das coleções do servidor e registro feito em "ver como": nenhuma.
 * @param {{colecao: string, doc: object}} par
 * @param {Map<string, object>} obrasLocais id → obra deste aparelho
 * @param {(obraId: string) => boolean} vale a obra sincroniza
 * @returns {string[]}
 */
export function destinosDoRegistro({ colecao, doc }, obrasLocais, vale) {
  if (!doc || !COLECOES_DO_SERVIDOR.includes(colecao) || doc.simulado === true) return [];
  const daCasa = (casa) => (casa ? [...obrasLocais.values()].filter((o) => o && !o.removido && o.casa === casa && vale(o.id)).map((o) => o.id) : []);
  if (colecao === 'obras') return vale(doc.id) ? [doc.id] : [];
  if (colecao === 'casas') return daCasa(doc.id);
  if (colecao === 'fornecedores' && (doc.obra === null || doc.obra === undefined)) return daCasa(doc.casa);
  return typeof doc.obra === 'string' && vale(doc.obra) ? [doc.obra] : [];
}

function lerMapaLocal(chave) {
  const m = dados.local.ler(chave);
  return m && typeof m === 'object' && !Array.isArray(m) ? { ...m } : {};
}

function lerNuvem(conta) {
  const n = dados.local.ler(CHAVE_DA_NUVEM);
  const base = { conta, obras: [], fora: {}, soNoAparelho: {}, eu: {}, ultimo: null, ultimoEnvio: null };
  if (!n || typeof n !== 'object' || n.conta !== conta) return base;
  return {
    ...base,
    obras: Array.isArray(n.obras) ? n.obras.filter((o) => o && dados.idValido(o.id)) : [],
    fora: n.fora && typeof n.fora === 'object' ? { ...n.fora } : {},
    soNoAparelho: n.soNoAparelho && typeof n.soNoAparelho === 'object' ? { ...n.soNoAparelho } : {},
    eu: n.eu && typeof n.eu === 'object' ? { ...n.eu } : {},
    ultimo: n.ultimo && typeof n.ultimo === 'object' ? n.ultimo : null,
    ultimoEnvio: typeof n.ultimoEnvio === 'string' ? n.ultimoEnvio : null,
  };
}

/** Outra conta entrou neste aparelho: o cursor, os membros e a lista de arquivos da nuvem começam do zero. */
function zerarSeOutraConta(conta) {
  const n = dados.local.ler(CHAVE_DA_NUVEM);
  if (n && typeof n === 'object' && n.conta === conta) return;
  dados.local.apagar(CHAVE_DO_DESDE);
  dados.local.apagar(CHAVE_DOS_MEMBROS);
  dados.local.apagar(CHAVE_DOS_ARQUIVOS_NA_NUVEM);
  dados.local.gravar(CHAVE_DA_NUVEM, { conta });
}

function lerArquivosDaNuvem(conta) {
  const a = dados.local.ler(CHAVE_DOS_ARQUIVOS_NA_NUVEM);
  const daConta = a && typeof a === 'object' && !Array.isArray(a) && a.conta === conta;
  const mapa = (m) => (daConta && m && typeof m === 'object' && !Array.isArray(m) ? m : {});
  const ids = {};
  for (const [k, v] of Object.entries(mapa(a && a.ids))) if (v === 1) ids[k] = 1;
  const baixar = {};
  for (const [k, v] of Object.entries(mapa(a && a.baixar))) {
    if (v && typeof v === 'object') baixar[k] = { falhas: Number.isInteger(v.falhas) && v.falhas > 0 ? v.falhas : 0, depois: Number.isFinite(v.depois) ? v.depois : 0 };
  }
  const nao = {};
  for (const [k, v] of Object.entries(mapa(a && a.nao))) if (v === 1) nao[k] = 1;
  return { ids, baixar, nao };
}

/** Muda a lista de arquivos da nuvem desta conta (lida na hora, para duas partes da volta não se apagarem). */
function mudarArquivosDaNuvem(conta, mudar) {
  const atual = lerArquivosDaNuvem(conta);
  mudar(atual);
  dados.local.gravar(CHAVE_DOS_ARQUIVOS_NA_NUVEM, { conta, ...atual });
  return atual;
}

function arquivosNaNuvem(conta) {
  return lerArquivosDaNuvem(conta).ids;
}

/**
 * Põe na lista "a baixar" os arquivos que um registro que chegou cita e que este aparelho não tem. A lista fica fora
 * da volta (goi-servidor-arquivos): o que não coube numa volta, ou falhou, vai na seguinte.
 * @param {object} volta
 * @param {string} obraId
 * @param {{colecao: string, doc: object}[]} pares registros que chegaram
 */
function anotarParaBaixar(volta, obraId, pares) {
  const chaves = new Set();
  for (const { colecao, doc } of pares) {
    if (!doc || doc.removido) continue;
    for (const id of arquivosCitadosNaChegada(colecao, doc)) if (!volta.existentes.has(id)) chaves.add(`${obraId}/${id}`);
  }
  if (!chaves.size) return;
  mudarArquivosDaNuvem(volta.conta, (a) => {
    for (const chave of chaves) if (!a.nao[chave] && !a.baixar[chave]) a.baixar[chave] = { falhas: 0, depois: 0 };
  });
}

/** Quantos arquivos da nuvem ainda faltam chegar neste aparelho (não conta os que a nuvem disse que não existem). */
export function arquivosParaChegar() {
  const s = auth.sessaoDoServidor();
  return s ? Object.keys(lerArquivosDaNuvem(s.conta).baixar).length : 0;
}

let controleDaNuvem = null;

/**
 * Esquece a nuvem neste aparelho (a pessoa saiu da conta da nuvem): para a volta que estiver no meio e apaga o
 * cursor, a lista de obras e de arquivos da nuvem. Nada do que está guardado no aparelho é apagado.
 */
export function esquecerNuvem() {
  if (controleDaNuvem) controleDaNuvem.abort();
  for (const chave of [CHAVE_DA_NUVEM, CHAVE_DO_DESDE, CHAVE_DOS_MEMBROS, CHAVE_DOS_ARQUIVOS_NA_NUVEM]) dados.local.apagar(chave);
  esperaPasso = 0;
  esperaAte = 0;
  avisarMudanca();
}

/**
 * Logo depois de entrar com o número (auth.confirmarCodigoDoServidor): põe tudo o que sincroniza na fila (a conta
 * nova na nuvem não tem nada daqui) e começa a subir. Devolve quantos registros vão para a nuvem.
 * @returns {Promise<number>}
 */
export async function depoisDeEntrar() {
  const s = auth.sessaoDoServidor();
  if (!s) return 0;
  zerarSeOutraConta(s.conta);
  await dados.marcarTudoParaEnviar();
  const n = (await filaDaNuvem(lerNuvem(s.conta), s.conta)).length;
  avisarMudanca();
  agendar(0);
  return n;
}

/**
 * Quantas obras deste aparelho sobem para a nuvem da conta que entrou (as de que ela é titular, sem as de exemplo e
 * as que pararam de sincronizar): o aviso de quem acabou de entrar conta obras, não registros da fila.
 * @returns {Promise<number>}
 */
export async function quantasObrasSobem() {
  const s = auth.sessaoDoServidor();
  if (!s) return 0;
  const n = lerNuvem(s.conta);
  const obras = await dados.listar('obras');
  return obras.filter((o) => obraQueSobe(o, s.conta) && !n.fora[o.id] && !n.soNoAparelho[o.id]).length;
}

async function filaDaNuvem(estadoDaNuvem, conta) {
  const [fila, obras] = await Promise.all([dados.pendentes(), dados.listar('obras', { removidos: true })]);
  const mapa = new Map(obras.map((o) => [o.id, o]));
  const naLista = new Set(estadoDaNuvem.obras.map((o) => o.id));
  const vale = (id) => !estadoDaNuvem.fora[id] && !estadoDaNuvem.soNoAparelho[id] && (naLista.has(id) || obraQueSobe(mapa.get(id), conta));
  return fila.filter((par) => destinosDoRegistro(par, mapa, vale).length > 0);
}

/**
 * A obra está na nuvem desta conta (veio na lista do servidor e não parou de sincronizar)? Usado para saber se cortar
 * o acesso ou mudar o papel de alguém precisa passar primeiro pelo servidor (auth.membroPelaNuvem).
 * @param {string} obraId
 * @returns {boolean}
 */
export function obraNaNuvem(obraId) {
  const s = auth.sessaoDoServidor();
  if (!s || !dados.idValido(obraId)) return false;
  const n = lerNuvem(s.conta);
  return n.obras.some((o) => o.id === obraId) && !n.fora[obraId];
}

/** Obras que pararam de sincronizar: { <obra>: 'fora-da-obra' | 'obra-apagada' | 'id-em-uso' }. */
export function obrasForaDaNuvem() {
  const s = auth.sessaoDoServidor();
  if (!s) return {};
  const n = lerNuvem(s.conta);
  return { ...n.soNoAparelho, ...n.fora };
}

async function estadoNaNuvem() {
  const s = auth.sessaoDoServidor();
  const base = {
    implementada,
    nuvem: true,
    ligada: Boolean(s),
    endereco: auth.enderecoDoServidor(),
    temChave: Boolean(s),
    enviando: Boolean(rodando),
    semRede: semRede(),
    ultimo: null,
    ultimoEnvio: null,
    telefoneFinal: s ? s.telefoneFinal : '',
  };
  // Conta apagada na nuvem (por este ou por outro aparelho): diz o que houve, sem chamar para entrar de novo.
  if (!s) return { ...base, pendentes: 0, contaApagada: auth.contaApagadaNaNuvem(), texto: auth.contaApagadaNaNuvem() ? TEXTOS_DA_NUVEM.contaApagada : TEXTOS_DA_NUVEM.semConta };
  const n = lerNuvem(s.conta);
  let pendentes = 0;
  try {
    pendentes = (await filaDaNuvem(n, s.conta)).length;
  } catch {
    pendentes = 0;
  }
  return {
    ...base,
    ultimo: n.ultimo,
    ultimoEnvio: n.ultimoEnvio,
    pendentes,
    paraChegar: arquivosParaChegar(),
    fora: { ...n.soNoAparelho, ...n.fora },
    texto: textoDaFilaNaNuvem({ pendentes, semRede: base.semRede, enviando: base.enviando, presas: Object.keys({ ...n.soNoAparelho, ...n.fora }).length }),
  };
}

// ── espera depois de 408 ──

let esperaPasso = 0;
let esperaAte = 0;

function esperaRestante() {
  return Math.max(0, esperaAte - marcaDeEspera());
}

function marcarTempoEsgotado() {
  esperaPasso = Math.min(esperaPasso + 1, ESPERAS_DO_TEMPO_ESGOTADO.length);
  const ms = ESPERAS_DO_TEMPO_ESGOTADO[esperaPasso - 1];
  esperaAte = marcaDeEspera() + ms;
  agendar(ms);
}

// ── uma volta ──

function textoDoErroDaNuvem(erro) {
  const porMotivo = {
    'sem-rede': TEXTOS_DA_NUVEM.semRede,
    'fora-do-ar': TEXTOS_DA_NUVEM.foraDoAr,
    'tempo-esgotado': TEXTOS_DA_NUVEM.tempoEsgotado,
    'sessao-vencida': TEXTOS_DA_NUVEM.sessaoVencida,
    'conta-apagada': TEXTOS_DA_NUVEM.contaApagada,
    'resposta-estranha': TEXTOS_DA_NUVEM.respostaEstranha,
  };
  return porMotivo[erro.motivo] || `A nuvem respondeu com erro${erro.status ? ` (código ${erro.status})` : ''}. A fila fica guardada neste aparelho.`;
}

/** Chama o servidor dentro de uma volta: para se a conta mudou; 403 fora-da-obra, 410 obra-apagada e 408 viram erro. */
async function pedir(volta, caminho, o = {}) {
  const s = auth.sessaoDoServidor();
  if (!s || s.conta !== volta.conta || volta.sinal.aborted) throw new auth.ErroDoServidor('cortada');
  const r = await auth.chamarServidor(caminho, { ...o, sinal: volta.sinal });
  const codigo = r.json && typeof r.json.erro === 'string' ? r.json.erro : '';
  if (r.status === 408) throw new auth.ErroDoServidor('tempo-esgotado', { status: 408 });
  if (r.status === 403 && codigo === 'fora-da-obra') throw new auth.ErroDoServidor('fora-da-obra', { status: 403 });
  if (r.status === 410 && codigo === 'obra-apagada') throw new auth.ErroDoServidor('obra-apagada', { status: 410 });
  return r;
}

async function tirarDaFila(reg) {
  const atual = await dados.ler(reg.colecao, reg.id);
  if (mudouDesdeQueFoiLido(reg.colecao, reg.dados, atual)) return false;
  return dados.marcarEnviado(reg.colecao, reg.id, reg.dados.atualizadoEm);
}

/**
 * O vencedor de um conflito entra por cima do que foi enviado daqui (o mais novo ganha; seção 2.5). PEDIDO PARA A
 * INTEGRAÇÃO: dados.receber(..., { vencedor: true }). Enquanto isso: tira a marca do que foi enviado (se não mudou
 * de novo aqui) e grava o vencedor como qualquer registro que chega.
 */
async function gravarVencedor(volta, obraId, reg, conflito) {
  await tirarDaFila(reg);
  const pronto = registroRecebido({ colecao: conflito.colecao, id: conflito.id, dados: conflito.dados });
  if (!pronto) return;
  await dados.receber(pronto.colecao, pronto.doc);
  // Os arquivos que a versão que ganhou cita também precisam chegar aqui.
  anotarParaBaixar(volta, obraId, [pronto]);
}

function chaveDoEu(eu) {
  const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').sort() : []);
  return textoEstavel({ papel: typeof eu.papel === 'string' ? eu.papel : '', permissoes: lista(eu.permissoes), disciplinas: lista(eu.disciplinas) });
}

/** O papel de quem chama veio na resposta: papel ou permissões novas zeram o `desde` (o filtro de leitura mudou). */
function olharEu(volta, obraId, eu, versao) {
  let zerou = false;
  if (eu && typeof eu === 'object' && !Array.isArray(eu)) {
    const chave = chaveDoEu(eu);
    const antes = volta.estado.eu[obraId];
    if (antes && antes !== chave) {
      const desde = lerMapaLocal(CHAVE_DO_DESDE);
      delete desde[obraId];
      dados.local.gravar(CHAVE_DO_DESDE, desde);
      // O papel mudou: o arquivo que este papel não lia (404) pode ser lido agora.
      mudarArquivosDaNuvem(volta.conta, (a) => {
        for (const chave of Object.keys(a.nao)) if (chave.startsWith(`${obraId}/`)) delete a.nao[chave];
      });
      zerou = true;
    }
    volta.estado.eu[obraId] = chave;
    const naLista = volta.estado.obras.find((o) => o.id === obraId);
    if (naLista && typeof eu.papel === 'string') naLista.papel = eu.papel;
  }
  if (Number.isInteger(versao)) volta.versoes.set(obraId, versao);
  return zerou;
}

async function enviarArquivosDaObra(volta, obraId, daObra) {
  const existe = (id) => volta.existentes.has(id);
  const porDoc = daObra.map((par) => arquivosDoDocumento(par.colecao, par.doc, existe));
  const enviados = arquivosNaNuvem(volta.conta);
  const faltam = [...new Set(porDoc.flat())].filter((id) => enviados[`${obraId}/${id}`] !== 1);
  if (faltam.length && !volta.ficam) volta.ficam = await arquivosQueFicam(existe);
  const ficam = volta.ficam || new Set();
  for (const id of faltam) {
    if (ficam.has(id)) continue;
    const blob = await dados.lerArquivo(id);
    if (!blob) continue;
    // Os bytes vão exatamente como estão guardados (o arquivo cifrado continua cifrado).
    const r = await pedir(volta, `/v1/obras/${obraId}/arquivos/${id}`, { metodo: 'PUT', corpo: blob, tipo: blob.type || 'application/octet-stream', tempoMaximo: TEMPO_DO_ARQUIVO_NA_NUVEM });
    if (r.status === 200 || r.status === 201) {
      const chave = `${obraId}/${id}`;
      mudarArquivosDaNuvem(volta.conta, (a) => {
        a.ids[chave] = 1;
        delete a.baixar[chave];
        delete a.nao[chave];
      });
      enviados[chave] = 1;
      volta.arquivos += 1;
    } else {
      volta.avisos.add(TEXTOS_DA_NUVEM.arquivoRecusado);
    }
  }
  return daObra.filter((_, i) => porDoc[i].every((id) => ficam.has(id) || enviados[`${obraId}/${id}`] === 1));
}

const ORDEM_NO_LOTE = { obras: 0, casas: 1 };

async function enviarRegistrosDaObra(volta, obraId, prontos) {
  const ordenados = prontos.map((par, i) => ({ par, i })).sort((a, b) => ((ORDEM_NO_LOTE[a.par.colecao] ?? 2) - (ORDEM_NO_LOTE[b.par.colecao] ?? 2)) || a.i - b.i).map((x) => x.par);
  for (const lote of montarLotes(ordenados.map(registroParaEnviar))) {
    const r = await pedir(volta, `/v1/obras/${obraId}/registros`, { metodo: 'POST', corpo: { dispositivo: volta.dispositivo, registros: lote } });
    if (!r.ok) {
      volta.avisos.add(TEXTOS_DA_NUVEM.loteRecusado);
      continue;
    }
    const j = r.json;
    if (!j || !Array.isArray(j.ok)) throw new auth.ErroDoServidor('resposta-estranha', { status: r.status });
    const doLote = (colecao, id) => lote.find((x) => x.id === id && (colecao === undefined || x.colecao === colecao)) || null;
    const daCasa = (reg) => volta.daCasa.get(`${reg.colecao}/${reg.id}`) || null;
    for (const id of j.ok) {
      for (const reg of lote.filter((x) => x.id === id)) {
        const casa = daCasa(reg);
        if (casa) casa.aceitos.add(obraId);
        else if (await tirarDaFila(reg)) volta.enviados += 1;
      }
    }
    for (const c of Array.isArray(j.conflitos) ? j.conflitos : []) {
      const reg = c && doLote(c.colecao, c.id);
      if (!reg) continue;
      await gravarVencedor(volta, obraId, reg, c);
      const casa = daCasa(reg);
      if (casa) casa.aceitos.add(obraId);
      volta.avisos.add(TEXTOS_DA_NUVEM.conflito);
    }
    for (const rec of Array.isArray(j.recusados) ? j.recusados : []) {
      const reg = rec && doLote(rec.colecao, rec.id);
      if (!reg) continue;
      if (rec.motivo === 'relogio-adiantado') {
        volta.avisos.add(TEXTOS_DA_NUVEM.relogio);
        continue;
      }
      const casa = daCasa(reg);
      if (casa) casa.aceitos.add(obraId);
      else await tirarDaFila(reg);
      if (rec.motivo === 'apagado') {
        // Apagado na nuvem: a lápide ganha sempre. Aqui também fica apagado.
        const atual = await dados.ler(reg.colecao, reg.id);
        if (atual && !atual.removido) {
          const limpo = {};
          for (const [k, v] of Object.entries(atual)) if (!k.startsWith('_')) limpo[k] = v;
          await dados.receber(reg.colecao, { ...limpo, removido: true });
        }
      } else if (rec.motivo !== 'cofre' && rec.motivo !== 'papel') {
        volta.avisos.add(TEXTOS_DA_NUVEM.recusados);
      }
    }
    olharEu(volta, obraId, j.eu, j.versaoDosMembros);
  }
}

async function receberDaObra(volta, obraId) {
  let desde = lerMapaLocal(CHAVE_DO_DESDE)[obraId] || '';
  for (let pagina = 0; pagina < PAGINAS_POR_VOLTA; pagina += 1) {
    const r = await pedir(volta, `/v1/obras/${obraId}/registros?desde=${encodeURIComponent(desde)}&limite=${PAGINA_DE_REGISTROS}`);
    if (!r.ok) throw new auth.ErroDoServidor((r.json && r.json.erro) || 'recusou', { status: r.status });
    const j = r.json;
    if (!j || !Array.isArray(j.registros)) throw new auth.ErroDoServidor('resposta-estranha', { status: r.status });
    if (olharEu(volta, obraId, j.eu, j.versaoDosMembros) && desde) {
      // O papel mudou agora: recebe tudo de novo, já com o filtro novo.
      desde = '';
      continue;
    }
    const chegaram = [];
    for (const bruto of j.registros) {
      if (!bruto || typeof bruto !== 'object') continue;
      // O que saiu deste aparelho volta igual: não precisa gravar de novo.
      if (bruto.dispositivo === volta.dispositivo) continue;
      let entrada = bruto;
      if (bruto.dados && bruto.dados.removido === true) {
        // Lápide: só a marca de apagado. Apaga o que existe aqui; o que não existe não precisa nascer.
        const atual = dados.idValido(bruto.id) && typeof bruto.colecao === 'string' && COLECOES.includes(bruto.colecao) ? await dados.ler(bruto.colecao, bruto.id) : null;
        if (!atual || atual.removido) continue;
        const limpo = {};
        for (const [k, v] of Object.entries(atual)) if (!k.startsWith('_')) limpo[k] = v;
        entrada = { colecao: bruto.colecao, id: bruto.id, dados: { ...limpo, removido: true, atualizadoEm: bruto.dados.atualizadoEm || limpo.atualizadoEm } };
      }
      const pronto = registroRecebido(entrada);
      if (!pronto) continue;
      // Os arquivos que o registro cita vão para a lista "a baixar" mesmo que ele não seja gravado agora (o daqui
      // ainda tem mudança para enviar): a lista é guardada junto com o cursor, então nada se perde entre as voltas.
      chegaram.push(pronto);
      try {
        if (await dados.receber(pronto.colecao, pronto.doc)) volta.recebidos += 1;
      } catch (erro) {
        console.warn('Um registro da nuvem não pôde ser guardado:', erro && erro.message ? erro.message : erro);
      }
    }
    // Primeiro a lista dos arquivos, depois o cursor: o cursor só passa do registro quando o arquivo dele já está
    // anotado para baixar.
    anotarParaBaixar(volta, obraId, chegaram);
    const agora = typeof j.agora === 'string' && FORMATO_DO_CURSOR.test(j.agora) ? j.agora : null;
    if (agora) {
      desde = agora;
      const mapa = lerMapaLocal(CHAVE_DO_DESDE);
      mapa[obraId] = agora;
      dados.local.gravar(CHAVE_DO_DESDE, mapa);
    }
    if (!j.mais) break;
  }
}

/** O que goi-servidor-membros guarda de uma obra: { versao, marca } (antes era só o número da versão). */
function versaoGuardadaDosMembros(v) {
  if (Number.isInteger(v)) return { versao: v, marca: null };
  if (v && typeof v === 'object' && Number.isInteger(v.versao)) return { versao: v.versao, marca: typeof v.marca === 'string' ? v.marca : null };
  return { versao: null, marca: null };
}

/**
 * Marca do espelho dos membros desta obra como está no aparelho agora: os que vieram do servidor e os daqui que já têm
 * conta (os dois podem ser gente da nuvem). Uma tela que corta ou muda alguém só no aparelho muda a marca, e a volta
 * seguinte espelha de novo o que vale no servidor.
 */
async function marcaDoEspelho(obraId) {
  const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').sort() : []);
  const espelho = (await dados.listar('membros', { obra: obraId, removidos: true }))
    .filter((m) => m.doServidor === true || dados.idValido(m.conta))
    .map((m) => ({ id: m.id, conta: m.conta, papel: m.papel, permissoes: lista(m.permissoes), disciplinas: lista(m.disciplinas), situacao: m.situacao, removido: m.removido === true }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return textoEstavel(espelho);
}

/**
 * Espelha os membros da obra no aparelho (doServidor: true; nunca sobem). O titular e quem já está aqui não duplicam.
 * O convite que esperava resposta neste aparelho (membro sem conta, com o `convite` que o servidor devolve junto da
 * pessoa que aceitou) dá lugar à pessoa de verdade: o espelho leva o nome digitado por quem convidou (quando a nuvem
 * não tem nome), a pessoa da equipe ligada e quem convidou; o convite que esperava sai da lista (removido).
 * O id do espelho é `<obra><conta>`, sem hífen: a rota da pessoa (obra-<obra>-pessoa-<id>) abre com ele. O espelho de
 * antes (`<obra>-<conta>`, que a rota não abria) dá lugar ao novo, com o que só este aparelho sabia.
 */
export function idDoEspelho(obraId, conta) {
  return `${obraId}${conta}`.slice(0, 80);
}

async function espelharMembros(volta, obraId) {
  if (sessao.emVerComo()) return false;
  const r = await pedir(volta, `/v1/obras/${obraId}/membros`);
  if (!r.ok || !r.json || !Array.isArray(r.json.membros)) return false;
  const existentes = await dados.listar('membros', { obra: obraId, removidos: true });
  const vistos = new Set();
  const pares = [];
  const texto = (t, max) => (typeof t === 'string' ? t.replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 40) : []);
  const semInternos = (doc) => {
    const limpo = {};
    for (const [k, v] of Object.entries(doc)) if (!k.startsWith('_')) limpo[k] = v;
    return limpo;
  };
  const trocados = new Set();
  for (const m of r.json.membros) {
    if (!m || !dados.idValido(m.conta) || typeof m.papel !== 'string') continue;
    const id = idDoEspelho(obraId, m.conta);
    if (!dados.idValido(id)) continue;
    vistos.add(id);
    const daqui = existentes.find((e) => e.conta === m.conta && e.doServidor !== true && !e.removido && e.situacao !== 'removido');
    if (daqui) continue;
    // O convite deste aparelho que a pessoa aceitou (o mesmo id na nuvem): ele sai e a pessoa entra no lugar.
    const esperava = typeof m.convite === 'string' && m.convite
      ? existentes.find((e) => e.convite === m.convite && !e.conta && e.doServidor !== true && !e.removido)
      : null;
    const atual = existentes.find((e) => e.id === id);
    const antigo = existentes.find((e) => e.doServidor === true && e.conta === m.conta && e.id !== id && !e.removido);
    // O que só este aparelho sabe (o nome digitado por quem convidou, a pessoa da equipe, quem convidou) vem do
    // convite que esperava e, nas voltas seguintes, do próprio espelho (ou do espelho de antes).
    const base = esperava || (atual && !atual.removido ? atual : null) || antigo || null;
    const doc = {
      id, obra: obraId, conta: m.conta, nome: texto(m.nome, 80) || (base ? texto(base.nome, 80) : ''), celular: '', papel: texto(m.papel, 20),
      permissoes: lista(m.permissoes), disciplinas: lista(m.disciplinas), situacao: 'ativo', convite: null,
      equipe: base && dados.idValido(base.equipe) ? base.equipe : null,
      doServidor: true, desde: typeof m.desde === 'string' ? m.desde.slice(0, 40) : null,
    };
    if (base && typeof base.convidadoPor === 'string' && base.convidadoPor) doc.convidadoPor = base.convidadoPor;
    if (base && typeof base.convidadoPorNome === 'string' && base.convidadoPorNome) doc.convidadoPorNome = texto(base.convidadoPorNome, 80);
    if (base && typeof base.convidadoEm === 'string' && base.convidadoEm) doc.convidadoEm = base.convidadoEm;
    // A profissão escolhida no convite ("Pedreiro") só este aparelho sabe: vem do convite e fica no espelho.
    if (base && typeof base.funcao === 'string' && base.funcao) doc.funcao = texto(base.funcao, 60);
    if (base && typeof base.profissao === 'string' && dados.idValido(base.profissao)) doc.profissao = base.profissao;
    if (esperava) pares.push({ colecao: 'membros', doc: { ...semInternos(esperava), celular: '', removido: true } });
    if (antigo) {
      trocados.add(antigo.id);
      pares.push({ colecao: 'membros', doc: { ...semInternos(antigo), removido: true } });
    }
    if (atual && !atual.removido && textoEstavel(comoSai('membros', doc)) === textoEstavel(comoSai('membros', { ...atual, criadoEm: undefined, atualizadoEm: undefined, removido: undefined, simulado: undefined }))) continue;
    pares.push({ colecao: 'membros', doc });
  }
  for (const e of existentes) {
    if (e.doServidor === true && !vistos.has(e.id) && !trocados.has(e.id) && e.situacao !== 'removido') {
      pares.push({ colecao: 'membros', doc: { ...semInternos(e), situacao: 'removido' } });
    }
  }
  if (pares.length) await dados.gravarVarios(pares);
  return true;
}

/**
 * Uma falha a mais para o arquivo (contada entre as voltas). Na TENTATIVAS_DE_BAIXAR-ésima, o arquivo descansa
 * ESPERA_DEPOIS_DAS_TENTATIVAS e depois volta a ser pedido do zero: ele nunca sai da lista por falha.
 */
function anotarFalhaAoBaixar(conta, chave) {
  mudarArquivosDaNuvem(conta, (a) => {
    const e = a.baixar[chave] || { falhas: 0, depois: 0 };
    const falhas = e.falhas + 1;
    a.baixar[chave] = falhas >= TENTATIVAS_DE_BAIXAR
      ? { falhas: 0, depois: tempo.milissegundos() + ESPERA_DEPOIS_DAS_TENTATIVAS }
      : { falhas, depois: 0 };
  });
}

/**
 * Baixa os arquivos da lista "a baixar" (goi-servidor-arquivos), no máximo ARQUIVOS_BAIXADOS_POR_VOLTA por volta,
 * primeiro os que falharam menos. Chegou: sai da lista. 404: a nuvem não tem (ou este papel não lê) e o id não é
 * pedido de novo. Outra resposta ou a rede caindo: conta uma falha (a rede caindo para a volta, e a lista fica).
 */
async function baixarArquivos(volta) {
  const { baixar } = lerArquivosDaNuvem(volta.conta);
  const naLista = new Set(volta.estado.obras.map((o) => o.id));
  const agora = tempo.milissegundos();
  const fila = Object.entries(baixar)
    .filter(([chave, e]) => {
      const obraId = chave.split('/')[0];
      return naLista.has(obraId) && !volta.estado.fora[obraId] && !volta.foraNestaVolta.has(obraId) && !(e.depois > agora);
    })
    .sort((a, b) => a[1].falhas - b[1].falhas);
  let feitos = 0;
  for (const [chave] of fila) {
    const [obraId, arquivo] = chave.split('/');
    if (volta.foraNestaVolta.has(obraId)) continue;
    if (!dados.idValido(obraId) || !dados.idValido(arquivo)) {
      mudarArquivosDaNuvem(volta.conta, (a) => { delete a.baixar[chave]; });
      continue;
    }
    if (volta.existentes.has(arquivo)) {
      mudarArquivosDaNuvem(volta.conta, (a) => {
        delete a.baixar[chave];
        a.ids[chave] = 1;
      });
      continue;
    }
    if (feitos >= ARQUIVOS_BAIXADOS_POR_VOLTA) {
      volta.faltamBaixar = true;
      break;
    }
    feitos += 1;
    let r;
    try {
      r = await pedir(volta, `/v1/obras/${obraId}/arquivos/${arquivo}`, { bytes: true, tempoMaximo: TEMPO_DO_ARQUIVO_NA_NUVEM });
    } catch (erro) {
      if (erro instanceof auth.ErroDoServidor && (erro.motivo === 'fora-da-obra' || erro.motivo === 'obra-apagada')) {
        volta.foraNestaVolta.add(obraId);
        continue;
      }
      // Conta mudou no meio: não é falha do arquivo.
      if (!(erro instanceof auth.ErroDoServidor) || erro.motivo !== 'cortada') anotarFalhaAoBaixar(volta.conta, chave);
      throw erro;
    }
    if (r.ok && r.blob) {
      await dados.gravarArquivo(r.blob, { id: arquivo });
      volta.existentes.add(arquivo);
      mudarArquivosDaNuvem(volta.conta, (a) => {
        delete a.baixar[chave];
        a.ids[chave] = 1;
      });
      volta.baixados += 1;
    } else if (r.status === 404) {
      mudarArquivosDaNuvem(volta.conta, (a) => {
        delete a.baixar[chave];
        a.nao[chave] = 1;
      });
    } else {
      anotarFalhaAoBaixar(volta.conta, chave);
    }
  }
}

async function voltaNaNuvem(volta) {
  const { estado: est } = volta;
  // 1. A lista de obras da conta (o servidor confere o papel de cada uma).
  const r = await pedir(volta, '/v1/obras');
  if (!r.ok || !r.json || !Array.isArray(r.json.obras)) throw new auth.ErroDoServidor(r.ok ? 'resposta-estranha' : ((r.json && r.json.erro) || 'recusou'), { status: r.status });
  const lista = r.json.obras.filter((o) => o && dados.idValido(o.id));
  const antes = new Set(est.obras.map((o) => o.id));
  est.obras = lista.map((o) => ({ id: o.id, papel: typeof o.papel === 'string' ? o.papel : '', titular: o.titular === true }));
  for (const o of lista) {
    delete est.fora[o.id];
    delete est.soNoAparelho[o.id];
  }
  // 2. Obra que sumiu da lista: a pessoa saiu (ou foi tirada) ou o titular apagou. A cópia fica no aparelho.
  for (const id of antes) {
    if (lista.some((o) => o.id === id) || est.fora[id]) continue;
    let motivo = 'fora-da-obra';
    try {
      const p = await pedir(volta, `/v1/obras/${id}/registros?limite=1`);
      if (p.ok) {
        est.obras.push({ id, papel: '', titular: false });
        continue;
      }
    } catch (erro) {
      if (!(erro instanceof auth.ErroDoServidor) || (erro.motivo !== 'fora-da-obra' && erro.motivo !== 'obra-apagada')) throw erro;
      motivo = erro.motivo;
    }
    est.fora[id] = motivo;
    volta.avisos.add(TEXTOS_DA_NUVEM[motivo]);
  }
  // 3. Obras deste aparelho em que a pessoa é titular e que a nuvem ainda não tem (repetir é seguro).
  const obrasLocais = await dados.listar('obras', { removidos: true });
  const mapa = new Map(obrasLocais.map((o) => [o.id, o]));
  let presasAgora = 0;
  for (const obra of obrasLocais) {
    if (!obraQueSobe(obra, volta.conta) || est.obras.some((o) => o.id === obra.id) || est.fora[obra.id]) continue;
    let id = obra.id;
    let c = await pedir(volta, '/v1/obras', { metodo: 'POST', corpo: { id } });
    // 409 id-em-uso: o id já é de outra obra na nuvem (a de outra conta, ou a marca de uma obra apagada, como depois
    // de apagar a conta e entrar de novo com o mesmo número). O app troca o id da obra neste aparelho e tenta de novo;
    // a pessoa não vê nada (seção 2.4). Só se o id novo também estiver em uso a obra fica só neste aparelho.
    for (let troca = 0; c.status === 409 && troca < TROCAS_DE_ID_DA_OBRA; troca += 1) {
      const novo = dados.novoId();
      await trocarIdDaObraNoAparelho(id, novo);
      delete est.soNoAparelho[id];
      mapa.delete(id);
      id = novo;
      mapa.set(id, { ...obra, id });
      c = await pedir(volta, '/v1/obras', { metodo: 'POST', corpo: { id } });
    }
    if (c.status === 200 || c.status === 201) {
      delete est.soNoAparelho[id];
      est.obras.push({ id, papel: 'titular', titular: true });
    } else if (c.status === 409) {
      est.soNoAparelho[id] = 'id-em-uso';
      presasAgora += 1;
    } else if (c.status === 429) {
      break;
    }
  }
  if (presasAgora) volta.avisos.add(textoDeObrasSoNoAparelho(Object.keys(est.soNoAparelho).length));
  // 4. Cada obra: arquivos, registros, o que chegou, membros.
  const fila = await dados.pendentes();
  const naLista = new Set(est.obras.map((o) => o.id));
  const vale = (id) => naLista.has(id) && !est.fora[id];
  for (const par of fila) {
    const destinos = destinosDoRegistro(par, mapa, vale);
    const ehDaCasa = par.colecao === 'casas' || (par.colecao === 'fornecedores' && (par.doc.obra === null || par.doc.obra === undefined));
    if (ehDaCasa && destinos.length) volta.daCasa.set(`${par.colecao}/${par.doc.id}`, { par, destinos: new Set(destinos), aceitos: new Set() });
  }
  const versoes = lerMapaLocal(CHAVE_DOS_MEMBROS);
  for (const obra of [...est.obras]) {
    if (est.fora[obra.id]) continue;
    try {
      const daObra = fila.filter((par) => destinosDoRegistro(par, mapa, vale).includes(obra.id));
      const prontos = await enviarArquivosDaObra(volta, obra.id, daObra);
      await enviarRegistrosDaObra(volta, obra.id, prontos);
      await receberDaObra(volta, obra.id);
      const versao = volta.versoes.get(obra.id);
      if (versao !== undefined) {
        // Espelha de novo quando a versão do servidor mudou OU quando o espelho mudou aqui (uma tela gravou no
        // aparelho um corte ou um papel que o servidor não fez): o que vale é o servidor.
        const guardado = versaoGuardadaDosMembros(versoes[obra.id]);
        if ((guardado.versao !== versao || guardado.marca !== await marcaDoEspelho(obra.id)) && await espelharMembros(volta, obra.id)) {
          versoes[obra.id] = { versao, marca: await marcaDoEspelho(obra.id) };
          dados.local.gravar(CHAVE_DOS_MEMBROS, versoes);
        }
      }
    } catch (erro) {
      if (!(erro instanceof auth.ErroDoServidor) || (erro.motivo !== 'fora-da-obra' && erro.motivo !== 'obra-apagada')) throw erro;
      // PEDIDO PARA A INTEGRAÇÃO: arquivar a obra no aparelho (dados). Aqui ela para de sincronizar; a cópia fica.
      est.fora[obra.id] = erro.motivo;
      volta.foraNestaVolta.add(obra.id);
      volta.avisos.add(TEXTOS_DA_NUVEM[erro.motivo]);
    }
  }
  est.obras = est.obras.filter((o) => !est.fora[o.id]);
  // 5. A casa e a loja da casa saem da fila quando todas as obras da casa já receberam.
  for (const c of volta.daCasa.values()) {
    if ([...c.destinos].every((id) => c.aceitos.has(id) || est.fora[id])) {
      if (await tirarDaFila(registroParaEnviar(c.par))) volta.enviados += 1;
    }
  }
  // 6. Arquivos citados pelo que chegou e que este aparelho ainda não tem.
  await baixarArquivos(volta);
}

async function umaVoltaNaNuvem() {
  const s = auth.sessaoDoServidor();
  const nada = { enviados: 0, recebidos: 0 };
  if (!s) return { ok: false, motivo: 'sem-conta', texto: TEXTOS_DA_NUVEM.semConta, ...nada };
  if (semRede()) return { ok: false, motivo: 'sem-rede', texto: TEXTOS_DA_NUVEM.semRede, ...nada };
  if (esperaRestante() > 0) return { ok: false, motivo: 'tempo-esgotado', texto: TEXTOS_DA_NUVEM.tempoEsgotado, ...nada };
  zerarSeOutraConta(s.conta);
  const controle = new AbortController();
  controleDaNuvem = controle;
  const volta = {
    conta: s.conta,
    dispositivo: auth.dispositivoDoServidor(),
    sinal: controle.signal,
    estado: lerNuvem(s.conta),
    existentes: new Set(await dados.idsDeArquivos()),
    ficam: null,
    daCasa: new Map(),
    versoes: new Map(),
    faltamBaixar: false,
    foraNestaVolta: new Set(),
    enviados: 0,
    recebidos: 0,
    arquivos: 0,
    baixados: 0,
    avisos: new Set(),
  };
  const quando = tempo.agora();
  const guardar = (mudancas) => {
    const agora = auth.sessaoDoServidor();
    if (!agora || agora.conta !== volta.conta || controle.signal.aborted) return;
    dados.local.gravar(CHAVE_DA_NUVEM, { ...volta.estado, ...mudancas, conta: volta.conta });
  };
  try {
    await voltaNaNuvem(volta);
  } catch (erro) {
    if (!(erro instanceof auth.ErroDoServidor)) throw erro;
    if (erro.motivo === 'cortada') return { ok: false, motivo: 'desligada', ...nada, enviados: volta.enviados, recebidos: volta.recebidos };
    if (erro.motivo === 'tempo-esgotado') marcarTempoEsgotado();
    const texto = textoDoErroDaNuvem(erro);
    guardar({ ultimo: { quando, enviados: volta.enviados, recebidos: volta.recebidos, erro: texto, motivo: erro.motivo } });
    return { ok: false, motivo: erro.motivo, texto, enviados: volta.enviados, recebidos: volta.recebidos };
  } finally {
    if (controleDaNuvem === controle) controleDaNuvem = null;
  }
  esperaPasso = 0;
  esperaAte = 0;
  // Ficaram arquivos para baixar (passou do limite desta volta): a próxima volta vem logo.
  if (volta.faltamBaixar) agendar(ESPERA_DEPOIS_DE_GRAVAR);
  const avisos = [...volta.avisos];
  guardar({ ultimo: { quando, enviados: volta.enviados, recebidos: volta.recebidos, erro: avisos.join(' '), motivo: avisos.length ? 'aviso' : null }, ultimoEnvio: quando });
  return { ok: true, enviados: volta.enviados, recebidos: volta.recebidos, arquivos: volta.arquivos, baixados: volta.baixados, avisos };
}

// ── cofre: os arquivos cifrados vão e voltam exatamente como estão (o servidor nunca abre; nenhuma senha vai) ──

/**
 * Guarda um arquivo cifrado do cofre na nuvem, byte a byte (só o titular). O app não abre, não muda e não manda senha.
 * @param {string} obraId
 * @param {string} nome `^[a-z0-9][a-z0-9._-]{0,99}$`
 * @param {Blob|ArrayBuffer|Uint8Array} bytes os bytes cifrados
 * @returns {Promise<{ok: boolean, motivo?: string, tamanho?: number, resumo?: string}>}
 */
export async function enviarArquivoDoCofre(obraId, nome, bytes) {
  if (!auth.entrouNoServidor()) return { ok: false, motivo: 'sem-conta' };
  if (!dados.idValido(obraId) || typeof nome !== 'string' || !FORMATO_DO_NOME_DO_COFRE.test(nome) || nome.includes('..')) return { ok: false, motivo: 'nome' };
  if (!bytes || !((typeof Blob !== 'undefined' && bytes instanceof Blob) || bytes instanceof ArrayBuffer || ArrayBuffer.isView(bytes))) return { ok: false, motivo: 'bytes' };
  const r = await auth.chamarServidor(`/v1/obras/${obraId}/cofre/${nome}`, { metodo: 'PUT', corpo: bytes, tipo: 'application/octet-stream', tempoMaximo: TEMPO_DO_ARQUIVO_NA_NUVEM });
  if (!r.ok) return { ok: false, motivo: (r.json && r.json.erro) || 'recusou' };
  return { ok: true, tamanho: r.json && r.json.tamanho, resumo: r.json && r.json.resumo };
}

/**
 * Traz um arquivo cifrado do cofre da nuvem, exatamente como foi guardado (quem pode abrir o cofre).
 * @returns {Promise<{ok: boolean, blob?: Blob, motivo?: string}>}
 */
export async function baixarArquivoDoCofre(obraId, nome) {
  if (!auth.entrouNoServidor()) return { ok: false, motivo: 'sem-conta' };
  if (!dados.idValido(obraId) || typeof nome !== 'string' || !FORMATO_DO_NOME_DO_COFRE.test(nome) || nome.includes('..')) return { ok: false, motivo: 'nome' };
  const r = await auth.chamarServidor(`/v1/obras/${obraId}/cofre/${nome}`, { bytes: true, tempoMaximo: TEMPO_DO_ARQUIVO_NA_NUVEM });
  return r.ok && r.blob ? { ok: true, blob: r.blob } : { ok: false, motivo: (r.json && r.json.erro) || 'recusou' };
}
