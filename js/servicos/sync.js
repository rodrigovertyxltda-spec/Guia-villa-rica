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
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import { COLECOES } from '../nucleo/modelo.js';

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
      saida = await dados.emOrdemNoAparelho(dados.FILA_DA_SINCRONIZACAO, () => umaVolta());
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

function agendar(ms) {
  if (!ligadoNaPagina || !configurada()) return;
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
  agendar(ESPERA_AO_ABRIR);
}

