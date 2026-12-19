// Porta do espaço da Comunidade (desenho da Comunidade, seção 9, "Parte 2"): as telas do espaço só falam com o
// servidor e com o aparelho por aqui, sem saber se é o servidor de verdade ou a demonstração.
//
// Quem responde (o "miolo"):
// - chave `comunidade` da instalação desligada: nada. Nenhuma chamada sai, o banco do espaço nem é aberto. Só
//   "Meus dados" (pedirExportacao, exportacao, baixarExportacao, apagarPerfil) passa, e só no modo servidor com conta
//   (seção 2.8). O resto responde ErroDaComunidade('comunidade-desligada');
// - com servidor configurado (modoServidor() de js/servicos/auth.js): sempre o miolo do servidor (`mostrarExemplos`
//   não muda nada e o que a demonstração guardou é apagado). Sem conta da nuvem: 'sem-conta';
// - sem servidor e com `mostrarExemplos`: o miolo de demonstração (seção 6), carregado só quando precisa;
// - sem servidor e sem `mostrarExemplos`: 'sem-servidor' (o botão nem aparece).
//
// Toda falha volta como ErroDaComunidade { codigo, status, dados } (js/servicos/comunidade/erro.js).
// A porta nunca lê nem grava nada da obra: usa só o banco `goi-comunidade` e as cinco chaves de 4.2.
//
// Além dos nomes da seção 9, exporta (para a casca, o botão e as Configurações): aoMudarBotao, temNovidade,
// emDemonstracao, atualizarBotao, soltarFotos, filaParada, tentarFilaDeNovo, desistirDaFila, mandarSinaisAgora,
// ErroDaComunidade e ambienteDeTeste (só para testes).

import * as auth from './auth.js';
import { aoMudar, contaAtivaId } from '../sessao.js';
import { lerInstalacao } from '../instalacao.js';
import * as tempo from '../tempo.js';
import * as guarda from './comunidade/guarda.js';
import * as fila from './comunidade/fila.js';
import * as imagens from './comunidade/imagens.js';
import * as rascunhosDoAparelho from './comunidade/rascunhos.js';
import { ErroDaComunidade, ehSemResposta } from './comunidade/erro.js';
import { criarMioloDoServidor, FORMATO_DO_ID } from './comunidade/servidor.js';
import { registrarVisivel, ligadaComOEspaco } from './comunidade/aparece.js';

export { ErroDaComunidade };

const HORA_MS = 60 * 60 * 1000;
const DIA_MS = 24 * HORA_MS;

/** O `/ligada` (sem conta) e o `/estado` (com conta) guardados valem para o botão; depois de 1 hora, consulta de novo. */
export const VELHO_DEPOIS_DE_MS = HORA_MS;

/** O código do link de convite vale 14 dias no aparelho (seção 2.6). */
export const DIAS_DO_CONVITE = 14;

/** Formato do código de convite: 8 letras minúsculas e números, sem 0, o, 1, i, l (seção 3.1). */
export const FORMATO_DO_CONVITE = /^[a-hjkmnp-z2-9]{8}$/;

const TIPOS_DE_SINAL = Object.freeze(['visto', 'ver-menos-autor', 'ver-menos-tipo']);
const SINAIS_POR_LOTE = 50;
const SINAIS_A_CADA_MS = 30000;
const TAMANHOS = Object.freeze(['grande', 'mini']);
const MIDIA_VALE_MS = DIA_MS; // foto já mandada de um rascunho: usa de novo por 1 dia; depois, manda de novo
const CHAVE_VALE_MS = 15 * 60 * 1000;
const DADOS_PERMITIDOS = /^[a-z0-9]+(-[a-z0-9]+)*$/;
// Os campos próprios dos tipos (seção 4.3, `extra`): no rascunho podem vir dentro de `campos.extra` ou soltos em `campos`.
const CAMPOS_DO_EXTRA = Object.freeze(['oficios', 'servicos', 'cidadesAtendidas', 'momento', 'assunto', 'lugar', 'pessoasNaFoto', 'molde', 'textoDeCima', 'textoDeBaixo']);

// ───────────────────────── ambiente (o que vem de fora; os testes trocam) ─────────────────────────

// O auth.js desta cópia pode ainda não ter as funções do servidor: função que falta vale como "sem servidor".
const AMBIENTE_PADRAO = Object.freeze({
  /** true com servidor configurado. */
  modoServidor: () => typeof auth.modoServidor === 'function' && auth.modoServidor() === true,
  entrouNoServidor: () => typeof auth.entrouNoServidor === 'function' && auth.entrouNoServidor() === true,
  contaDoServidor: () => {
    const s = typeof auth.sessaoDoServidor === 'function' ? auth.sessaoDoServidor() : null;
    return s && typeof s.conta === 'string' && s.conta ? s.conta : null;
  },
  chamar: (caminho, o) => {
    if (typeof auth.chamarServidor !== 'function') return Promise.reject(new ErroDaComunidade('sem-servidor'));
    return auth.chamarServidor(caminho, o);
  },
  aoMudarServidor: (fn) => (typeof auth.aoMudarServidor === 'function' ? auth.aoMudarServidor(fn) : () => {}),
  aoMudarConta: (fn) => aoMudar(fn),
  contaLocal: () => contaAtivaId() || null,
  agoraMs: () => tempo.milissegundos(),
  lerInstalacao: () => lerInstalacao(),
  carregarDemonstracao: () => import('./comunidade/demonstracao.js'),
  /** Lê um arquivo de dados do espaço: `parte` 'exemplo' lê dados/comunidade-exemplo.json (só esses arquivos). */
  lerDados: async (parte) => {
    const r = await fetch(new URL(`../../dados/comunidade-${parte}.json`, import.meta.url));
    if (!r.ok) throw new Error(`dados comunidade-${parte}: ${r.status}`);
    return r.json();
  },
});

let amb = { ...AMBIENTE_PADRAO };

// ───────────────────────── estado em memória ─────────────────────────

let instalacao = null; // a instalação já lida (null: ainda não)
let lendoInstalacao = null;
let ultimaConta; // undefined: ainda não conferida nesta página
let geracaoDaConta = 0; // muda a cada troca de conta: o envio da fila que começou antes dá-se por vencido
let conferindo = Promise.resolve();
let demonstracaoConferida = false;
let estadoDaConta = null; // { contaId, ligada, perfil, em }
let mioloServidor = null;
let mioloDemo = null;
let filaTalvez = false;
let conviteEsperando = null; // o código do link que espera saber se o espaço aparece (abertura do zero)
let idadeDaConta = null; // { contaId, idade }: a idade do último /estado ou do último "Tenho ... anos" desta página
let conferindoIdadeDoConvite = false;
const ouvintesDoBotao = new Set();
const chavesAbertas = new Map();

function agora() {
  return amb.agoraMs();
}

function instalacaoLida() {
  if (instalacao) return Promise.resolve(instalacao);
  if (!lendoInstalacao) {
    lendoInstalacao = Promise.resolve()
      .then(() => amb.lerInstalacao())
      .catch(() => null)
      .then((i) => {
        instalacao = i && typeof i === 'object' ? i : {};
        return instalacao;
      });
  }
  return lendoInstalacao;
}

function ligadaNaInstalacao(inst = instalacao) {
  return Boolean(inst && inst.comunidade === true);
}

function comExemplos(inst = instalacao) {
  return Boolean(inst && inst.mostrarExemplos === true) && !amb.modoServidor();
}

/** A conta de agora: a da nuvem no modo servidor; a do aparelho sem servidor (a demonstração). */
function contaDeAgora() {
  if (amb.modoServidor()) return amb.contaDoServidor();
  return amb.contaLocal() || null;
}

// ───────────────────────── botão: quem ouve ─────────────────────────

/**
 * Avisa quando o que o botão mostra pode ter mudado (visível, pontinho). Devolve a função que cancela.
 * @param {(o: {visivel: boolean, novidade: boolean}) => void} fn
 */
export function aoMudarBotao(fn) {
  ouvintesDoBotao.add(fn);
  return () => ouvintesDoBotao.delete(fn);
}

function avisarBotao() {
  const o = { visivel: visivel(), novidade: temNovidade() };
  for (const fn of [...ouvintesDoBotao]) {
    try {
      fn(o);
    } catch (erro) {
      console.error('Erro em quem ouve o botão do espaço:', erro);
    }
  }
}

// ───────────────────────── troca de conta (seção 4.2) ─────────────────────────

function esquecerMemoriaDaConta() {
  estadoDaConta = null;
  idadeDaConta = null;
  filaTalvez = false;
  sinais = [];
  contaDosSinais = null;
  chavesAbertas.clear();
  imagens.soltarFotos();
}

function esquecerTemPerfilDeOutra(conta) {
  const tem = guarda.lerChave('temPerfil');
  if (tem && (!conta || tem.contaId !== conta)) guarda.apagarChave('temPerfil');
}

async function carregarEstadoGuardado(conta) {
  if (!conta || !amb.modoServidor()) return;
  const doc = await guarda.aparelho().catch(() => null);
  const u = doc && doc.ultimoEstado;
  if (u && u.contaId === conta && u.json && typeof u.json === 'object' && ultimaConta === conta && !estadoDaConta) {
    estadoDaConta = { contaId: conta, ligada: u.json.ligada === true, perfil: u.json.perfil || null, em: Number(u.em) || 0 };
    if (typeof u.json.idade === 'string' && !idadeDaConta) idadeDaConta = { contaId: conta, idade: u.json.idade };
  }
}

async function limparDemonstracaoSePrecisar(inst) {
  if (demonstracaoConferida) return;
  demonstracaoConferida = true;
  if (amb.modoServidor() || inst.mostrarExemplos !== true) {
    await guarda.limpar('demonstracao').catch(() => {});
  }
}

/**
 * Confere se a conta mudou desde a última vez nesta página. Mudou: esquece o que é da conta (memória, banco e as chaves
 * da conta). Com a instalação desligada, o banco não é aberto: na primeira conferência da página nada é apagado
 * (desligar não apaga nada, seção 2.8; quem religar passa por esta conferência antes de ver qualquer coisa); numa troca
 * de conta durante o uso, o banco é apagado sem ser aberto.
 */
function conferirAConta(inst) {
  const conta = contaDeAgora();
  if (conta === ultimaConta) return conferindo;
  const primeira = ultimaConta === undefined;
  ultimaConta = conta;
  geracaoDaConta += 1;
  esquecerMemoriaDaConta();
  if (amb.modoServidor() && conta) guarda.apagarChave('ligada');
  const ligada = ligadaNaInstalacao(inst);
  conferindo = conferindo.then(async () => {
    if (ligada) {
      // Sem conta, a guarda apaga o banco sem criar um novo; nada mais abre o banco até haver conta (seção 4.2).
      await guarda.conferirConta(conta);
      if (conta) {
        await limparDemonstracaoSePrecisar(inst);
        await carregarEstadoGuardado(conta);
      }
    } else if (primeira) {
      esquecerTemPerfilDeOutra(conta);
    } else {
      await guarda.esquecerConta(conta);
    }
  }).catch(() => {}).then(() => avisarBotao());
  return conferindo;
}

/** A conta pode ter mudado (auth.js ou sessao.js avisaram). */
function contaPodeTerMudado() {
  return instalacaoLida().then((inst) => conferirAConta(inst)).then(() => {
    if (ligadaNaInstalacao()) mandarFila().catch(() => {});
  });
}

// ───────────────────────── miolo ─────────────────────────

function mioloDoServidor() {
  if (!mioloServidor) {
    mioloServidor = criarMioloDoServidor({
      chamar: (caminho, o) => amb.chamar(caminho, o),
      contaDeAgora: () => contaDeAgora(),
      agoraMs: () => agora(),
    });
  }
  return mioloServidor;
}

function mioloDaDemonstracao() {
  if (!mioloDemo) {
    mioloDemo = Promise.resolve()
      .then(() => amb.carregarDemonstracao())
      .then((mod) => mod.criarMioloDaDemonstracao({
        contaDeAgora: () => contaDeAgora(),
        agoraMs: () => agora(),
        lerDados: (parte) => {
          if (typeof parte !== 'string' || !DADOS_PERMITIDOS.test(parte)) return Promise.reject(new TypeError('dados fora do espaço'));
          return amb.lerDados(parte);
        },
      }))
      .catch((erro) => {
        mioloDemo = null;
        throw erro instanceof ErroDaComunidade ? erro : new ErroDaComunidade('fora-do-ar');
      });
  }
  return mioloDemo;
}

/**
 * O miolo de agora, depois de conferir a instalação e a conta.
 * @param {{meusDados?: boolean}} [o] meusDados: "Meus dados" (passa com a instalação desligada, só no modo servidor)
 */
async function mioloDeAgora({ meusDados = false } = {}) {
  const inst = await instalacaoLida();
  await conferirAConta(inst);
  if (!ligadaNaInstalacao(inst)) {
    if (meusDados && amb.modoServidor() && amb.entrouNoServidor()) return mioloDoServidor();
    throw new ErroDaComunidade('comunidade-desligada');
  }
  if (amb.modoServidor()) {
    if (!amb.entrouNoServidor() || !contaDeAgora()) throw new ErroDaComunidade('sem-conta', 401);
    return mioloDoServidor();
  }
  if (inst.mostrarExemplos === true) {
    if (!contaDeAgora()) throw new ErroDaComunidade('sem-conta', 401);
    return mioloDaDemonstracao();
  }
  throw new ErroDaComunidade('sem-servidor');
}

/** Só para o que fica no aparelho (rascunhos): instalação ligada e alguém entrou. Devolve a conta. */
async function contaDoAparelho() {
  const inst = await instalacaoLida();
  await conferirAConta(inst);
  if (!ligadaNaInstalacao(inst)) throw new ErroDaComunidade('comunidade-desligada');
  if (!amb.modoServidor() && inst.mostrarExemplos !== true) throw new ErroDaComunidade('sem-servidor');
  const conta = contaDeAgora();
  if (!conta || (amb.modoServidor() && !amb.entrouNoServidor())) throw new ErroDaComunidade('sem-conta', 401);
  return conta;
}

function notarDesligada(erro) {
  if (erro && erro.codigo === 'comunidade-desligada' && erro.status === 409 && amb.modoServidor()) {
    const conta = contaDeAgora();
    if (conta) {
      estadoDaConta = { ...(estadoDaConta || { perfil: null }), contaId: conta, ligada: false, em: agora() };
      guardarUltimoEstado(conta, { ligada: false, perfil: estadoDaConta.perfil });
    } else {
      guarda.gravarChave('ligada', { ligada: false, em: new Date(agora()).toISOString() });
    }
    avisarBotao();
  }
}

/** Faz uma operação no miolo de agora; toda falha sai como ErroDaComunidade. */
async function fazer(fn, o = {}) {
  let m;
  try {
    m = await mioloDeAgora(o);
    const r = await fn(m);
    depoisDeIr(m, r);
    return r;
  } catch (falha) {
    const erro = ErroDaComunidade.de(falha);
    notarDesligada(erro);
    throw erro;
  }
}

function depoisDeIr(m, r) {
  if (!m || m.tipo !== 'servidor') return;
  if (r && typeof r === 'object' && r.naFila === true) {
    filaTalvez = true;
    return;
  }
  if (r && typeof r === 'object' && r.semInternet === true) return;
  if (filaTalvez) mandarFila().catch(() => {});
}

// ───────────────────────── conferências de entrada ─────────────────────────

function conferirId(id, campo = 'id') {
  if (typeof id !== 'string' || !FORMATO_DO_ID.test(id)) throw new ErroDaComunidade('campo-invalido', 400, { campo });
  return id;
}

function conferirCursor(cursor) {
  if (cursor === undefined || cursor === null || cursor === '') return undefined;
  if (typeof cursor !== 'string' || cursor.length > 512) throw new ErroDaComunidade('campo-invalido', 400, { campo: 'cursor' });
  return cursor;
}

function conferirTamanho(tamanho) {
  if (!TAMANHOS.includes(tamanho)) throw new ErroDaComunidade('campo-invalido', 400, { campo: 'tamanho' });
  return tamanho;
}

/** Roda `fn` com a chave de idempotência da operação (a mesma enquanto a resposta não chega, até 15 minutos). */
async function comChave(assinatura, fn) {
  const t = agora();
  for (const [k, v] of chavesAbertas) if (t - v.em > CHAVE_VALE_MS) chavesAbertas.delete(k);
  const nome = `${contaDeAgora() || '-'}|${assinatura}`;
  let c = chavesAbertas.get(nome);
  if (!c) {
    c = { chave: guarda.aleatorio(32), em: t };
    chavesAbertas.set(nome, c);
  }
  try {
    const r = await fn(c.chave);
    chavesAbertas.delete(nome);
    return r;
  } catch (falha) {
    if (!ehSemResposta(ErroDaComunidade.de(falha))) chavesAbertas.delete(nome);
    throw falha;
  }
}

// ───────────────────────── visível, pontinho e chaves do aparelho ─────────────────────────

/**
 * O espaço aparece neste aparelho? (botão, pontinho, entrada da barra, chave das Configurações; seções 2.2 e 2.8)
 * Síncrona: usa a instalação já lida e as respostas guardadas.
 * @param {{ignorarMostrar?: boolean}} [o] ignorarMostrar: sem olhar a chave "Mostrar" da pessoa (Configurações do app)
 */
export function visivel({ ignorarMostrar = false } = {}) {
  return visibilidadeSabida({ ignorarMostrar }) === true;
}

/**
 * O que já se sabe, sem esperar, sobre o espaço aparecer: true, false ou null (ainda não se sabe: a instalação não foi
 * lida, ou a conta da nuvem ainda não tem `/estado` na memória, ou sem conta ainda não há `/ligada` guardado).
 * visivel() trata o null como escondido; o convite do link espera saber (guardarConviteDoLink).
 */
function visibilidadeSabida({ ignorarMostrar = false } = {}) {
  if (!instalacao) return null;
  if (!ligadaNaInstalacao()) return false;
  if (!ignorarMostrar && String(guarda.lerChave('mostrar')) === '0') return false;
  if (amb.modoServidor()) {
    const conta = amb.entrouNoServidor() ? amb.contaDoServidor() : null;
    if (conta) return estadoDaConta && estadoDaConta.contaId === conta ? estadoDaConta.ligada === true : null;
    const l = guarda.lerChave('ligada');
    return l ? l.ligada === true : null;
  }
  return comExemplos();
}

// A barra que acha tudo (seção 2.7) pergunta pelo módulo folha ./comunidade/aparece.js (sem carregar esta porta):
// `ligadaComOEspaco(parteLigada)` devolve `(parte) => boolean` que, para a parte `comunidade`, responde visivel(), e
// para as outras repassa `parteLigada`. A porta se registra lá ao carregar.
registrarVisivel(() => visivel());
export { ligadaComOEspaco };

/** Esta conta criou perfil neste aparelho? (Configurações do app com a instalação desligada, seção 3.14) */
export function temPerfilNesteAparelho() {
  const tem = guarda.lerChave('temPerfil');
  const conta = contaDeAgora();
  return Boolean(tem && conta && tem.contaId === conta);
}

/** O pontinho do botão acende? Só para novidade pessoal ou um convite aberto neste aparelho (seção 2.5). */
export function temNovidade() {
  if (!visivel()) return false;
  if (conviteGuardado()) return true;
  const n = guarda.lerChave('novidade');
  return Boolean(n && n.pessoal === true && temPerfilNesteAparelho());
}

/** true quando quem responde é a demonstração (a casca mostra a faixa "Demonstração"). */
export function emDemonstracao() {
  return ligadaNaInstalacao() && comExemplos();
}

/** A idade desta conta é sabidamente "menor" (o último /estado ou o "Tenho menos de 18" desta página)? */
function menorSabido() {
  return Boolean(idadeDaConta && idadeDaConta.contaId === contaDeAgora() && idadeDaConta.idade === 'menor');
}

/** Quem tem menos de 18 não guarda convite: some o código do link guardado e o que esperava (rodada 1, achado 15). */
function esquecerConviteDeMenor() {
  conviteEsperando = null;
  if (guarda.lerChave('convite') === null) return;
  guarda.apagarChave('convite');
  avisarBotao();
}

function notarIdade(idade) {
  if (typeof idade !== 'string') return;
  idadeDaConta = { contaId: contaDeAgora(), idade };
  if (idade === 'menor') esquecerConviteDeMenor();
}

/**
 * Guarda o código do convite (14 dias), menos para quem sabidamente tem menos de 18. Sem saber a idade desta conta
 * nesta página (abertura do zero): no modo servidor vale a idade do último /estado guardado e, sem ela, o próximo
 * /estado (abrir o espaço) apaga o código se disser "menor"; na demonstração, que responde no aparelho, pergunta o
 * /estado em seguida (notarIdade apaga).
 * @returns {boolean} se guardou
 */
function gravarConvite(c) {
  if (menorSabido()) {
    esquecerConviteDeMenor();
    return false;
  }
  guarda.gravarChave('convite', { codigo: c, ate: new Date(agora() + DIAS_DO_CONVITE * DIA_MS).toISOString() });
  avisarBotao();
  const conta = contaDeAgora();
  if (!amb.modoServidor() && !conferindoIdadeDoConvite && !(idadeDaConta && idadeDaConta.contaId === conta)) {
    conferindoIdadeDoConvite = true;
    estado().catch(() => {}).finally(() => { conferindoIdadeDoConvite = false; });
  }
  return true;
}

/**
 * Guarda o código do link de convite (rota `comunidade-convite-<codigo>`, seção 2.6). Síncrona.
 * - Com o espaço sabidamente invisível (instalação desligada, "Mostrar" desligado, sem servidor nem demonstração,
 *   `/estado` ou `/ligada` com ligada false): não guarda nada e devolve false.
 * - Sabidamente visível: guarda na hora (14 dias) e acende o pontinho.
 * - Ainda sem saber (abertura do app do zero pelo link: a instalação ou o `/estado` guardado da conta ainda não foram
 *   lidos): devolve true e decide logo depois, sem a pessoa fazer nada (lê a instalação e o estado guardado da conta;
 *   sem nada guardado, consulta como a tela inicial faz). Só não guarda se aí souber que o espaço está invisível; sem
 *   resposta (sem internet), guarda (o pontinho e o botão continuam seguindo visivel()).
 * @returns {boolean} false se o código não vale ou o espaço está invisível
 */
export function guardarConviteDoLink(codigo) {
  const c = typeof codigo === 'string' ? codigo.trim().toLowerCase() : '';
  if (!FORMATO_DO_CONVITE.test(c)) return false;
  const sabida = visibilidadeSabida();
  if (sabida === false) return false;
  if (sabida === true) {
    conviteEsperando = null;
    return gravarConvite(c);
  }
  const primeiro = !conviteEsperando;
  conviteEsperando = c;
  if (primeiro) decidirConviteEsperando().catch(() => {});
  return true;
}

async function decidirConviteEsperando() {
  try {
    const inst = await instalacaoLida();
    await conferirAConta(inst);
    if (visibilidadeSabida() === null && ligadaNaInstalacao(inst)) await atualizarBotao();
  } catch {
    // sem resposta: decide com o que se sabe
  }
  const c = conviteEsperando;
  conviteEsperando = null; // apagarTudoDoAparelho e ambienteDeTeste também zeram: o que foi apagado não volta
  if (!c || visibilidadeSabida() === false) return;
  gravarConvite(c);
}

/** O código de convite guardado pelo link (ainda valendo), ou null. Síncrona. */
export function conviteGuardado() {
  const c = guarda.lerChave('convite');
  if (!c || typeof c.codigo !== 'string' || !FORMATO_DO_CONVITE.test(c.codigo)) {
    if (c) guarda.apagarChave('convite');
    return null;
  }
  const ate = Date.parse(c.ate);
  if (!Number.isFinite(ate) || ate <= agora()) {
    guarda.apagarChave('convite');
    return null;
  }
  return c.codigo;
}

/** "Mostrar o {espaco}" neste aparelho (só esconde: não é sair, seção 2.8). */
export async function mostrar(sim) {
  if (sim) guarda.apagarChave('mostrar');
  else guarda.gravarChave('mostrar', '0');
  avisarBotao();
  return { mostrar: Boolean(sim) };
}

/**
 * Apaga tudo o que o espaço guardou neste aparelho: o banco `goi-comunidade` e as cinco chaves (Configurações do
 * espaço e "apagar os dados deste aparelho" do app). Funciona com a instalação desligada. Não mexe no que está
 * publicado nem em nada da obra.
 */
export async function apagarTudoDoAparelho() {
  esquecerMemoriaDaConta();
  ultimaConta = undefined;
  geracaoDaConta += 1;
  conviteEsperando = null;
  demonstracaoConferida = false;
  await guarda.apagarTudo();
  avisarBotao();
  return { ok: true };
}

/** Solta as fotos (endereços blob:) da tela que saiu. */
export function soltarFotos() {
  imagens.soltarFotos();
}

// ───────────────────────── estado, /ligada e novidade ─────────────────────────

function guardarUltimoEstado(conta, json) {
  if (!ligadaNaInstalacao()) return;
  const guardado = { ligada: json.ligada === true, perfil: json.perfil || null };
  if (typeof json.idade === 'string') guardado.idade = json.idade;
  guarda.mudarAparelho({ ultimoEstado: { contaId: conta, json: guardado, em: agora() } })
    .catch(() => {});
}

function notarEstado(json) {
  if (!json || typeof json !== 'object') return;
  if (json.semInternet !== true) notarIdade(json.idade);
  const conta = contaDeAgora();
  if (!conta) return;
  if (json.perfil && typeof json.perfil === 'object') guarda.gravarChave('temPerfil', { contaId: conta });
  else if (json.perfil === null) esquecerTemPerfilDeOutra(null);
  if (typeof json.novidade === 'boolean') guarda.gravarChave('novidade', { pessoal: json.novidade, em: new Date(agora()).toISOString() });
  if (json.semInternet === true) return;
  estadoDaConta = { contaId: conta, ligada: json.ligada === true, perfil: json.perfil || null, em: agora() };
  if (amb.modoServidor()) guardarUltimoEstado(conta, json);
}

/**
 * GET /estado (seção 5.4); `uf` e `cidade` só no passo da região (não grava nada no servidor).
 * No modo servidor sem conta da nuvem, antes de responder 'sem-conta' (a apresentação do espaço e "Entrar"), olha a
 * chave geral pelo `/ligada` guardado (ou pergunta, se não há ou tem mais de 1 hora): desligada, responde
 * 'comunidade-desligada' (estado "Desligada", 2.10 item 5 caso b). Sem resposta e nada guardado, fica 'sem-conta'.
 */
export async function estado({ uf, cidade } = {}) {
  const u = typeof uf === 'string' && /^[A-Z]{2}$/.test(uf) ? uf : undefined;
  const c = typeof cidade === 'string' && cidade.trim() && cidade.length <= 80 ? cidade.trim() : undefined;
  let json;
  try {
    json = await fazer((m) => m.estado({ uf: u, cidade: c }));
  } catch (erro) {
    if (erro && erro.codigo === 'sem-conta' && amb.modoServidor() && (await desligadaSemConta())) {
      throw new ErroDaComunidade('comunidade-desligada', 409);
    }
    throw erro;
  }
  notarEstado(json);
  avisarBotao();
  return json;
}

/** Sem conta da nuvem: a chave geral está sabidamente desligada? (o `/ligada` guardado; velho ou ausente, pergunta) */
async function desligadaSemConta() {
  const guardada = guarda.lerChave('ligada');
  const em = guardada ? Date.parse(guardada.em) : NaN;
  if (!Number.isFinite(em) || agora() - em > VELHO_DEPOIS_DE_MS) await ligada().catch(() => {});
  const l = guarda.lerChave('ligada');
  return Boolean(l && l.ligada === false);
}

/** GET /ligada (sem conta): guarda `{ ligada, em }` para o botão. Sem servidor: só a instalação e a demonstração. */
export async function ligada() {
  const inst = await instalacaoLida();
  await conferirAConta(inst);
  if (!ligadaNaInstalacao(inst)) return { ligada: false };
  if (!amb.modoServidor()) return { ligada: inst.mostrarExemplos === true };
  let json;
  try {
    json = await mioloDoServidor().ligada();
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
  const resposta = { ligada: Boolean(json && json.ligada === true) };
  if (!amb.entrouNoServidor()) guarda.gravarChave('ligada', { ligada: resposta.ligada, em: new Date(agora()).toISOString() });
  avisarBotao();
  return resposta;
}

/** GET /novidade: grava `{ pessoal, em }` para o pontinho. */
export async function novidade() {
  const json = await fazer((m) => m.novidade());
  const pessoal = Boolean(json && json.pessoal === true);
  guarda.gravarChave('novidade', { pessoal, em: new Date(agora()).toISOString() });
  avisarBotao();
  return { pessoal };
}

function apagarNovidade() {
  const n = guarda.lerChave('novidade');
  if (n && n.pessoal) {
    guarda.gravarChave('novidade', { pessoal: false, em: new Date(agora()).toISOString() });
    avisarBotao();
  }
}

/**
 * O que a tela inicial faz ao abrir e a cada 5 minutos (novidade.js): sem conta no modo servidor, `/ligada` se o guardado
 * tem mais de 1 hora; com conta, `/estado` se o guardado tem mais de 1 hora, e `/novidade` com o botão visível e perfil
 * criado. Nunca falha (sem resposta, fica o que estava guardado). Com a instalação desligada, nada sai.
 */
export async function atualizarBotao() {
  try {
    const inst = await instalacaoLida();
    await conferirAConta(inst);
    if (!ligadaNaInstalacao(inst)) return;
    if (amb.modoServidor()) {
      if (!amb.entrouNoServidor() || !contaDeAgora()) {
        const l = guarda.lerChave('ligada');
        const em = l ? Date.parse(l.em) : NaN;
        if (!Number.isFinite(em) || agora() - em > VELHO_DEPOIS_DE_MS) await ligada().catch(() => {});
        return;
      }
      const conta = contaDeAgora();
      const e = estadoDaConta && estadoDaConta.contaId === conta ? estadoDaConta : null;
      if (!e || agora() - e.em > VELHO_DEPOIS_DE_MS) await estado().catch(() => {});
    } else if (inst.mostrarExemplos !== true || !contaDeAgora()) {
      return;
    }
    if (visivel() && temPerfilNesteAparelho()) await novidade().catch(() => {});
  } finally {
    avisarBotao();
  }
}

// ───────────────────────── estado e entrada ─────────────────────────

export const ordem = () => fazer((m) => m.ordem());
/** POST /idade. "Tenho menos de 18": o código de convite guardado neste aparelho some (rodada 1, achado 15). */
export async function declararIdade(tenho18) {
  const json = await fazer((m) => m.declararIdade(tenho18 === true));
  notarIdade(tenho18 === true ? '18+' : 'menor');
  return json;
}
export async function confirmarIdade(sinal) {
  const json = await fazer((m) => m.confirmarIdade(sinal));
  idadeDaConta = null; // a idade nova vem no próximo /estado
  return json;
}
export const aceitar = (o) => fazer((m) => m.aceitar(o));

/** POST /convites/usar (o código vai em minúsculas). Usado: some o código guardado do link. */
export async function usarConvite(codigo) {
  const c = typeof codigo === 'string' ? codigo.trim().toLowerCase() : '';
  const json = await fazer((m) => m.usarConvite(c));
  const guardado = guarda.lerChave('convite');
  if (guardado) {
    guarda.apagarChave('convite');
    avisarBotao();
  }
  return json;
}

export const esperar = (cidade) => fazer((m) => m.esperar(cidade));
export const naoEsperar = () => fazer((m) => m.naoEsperar());
export const convites = () => fazer((m) => m.convites());
export const criarConvite = () => fazer((m) => comChave('convite', (chave) => m.criarConvite(chave)));

// ───────────────────────── perfil ─────────────────────────

function notarPerfilCriado(json) {
  const conta = contaDeAgora();
  if (conta && json && json.perfil) guarda.gravarChave('temPerfil', { contaId: conta });
  if (estadoDaConta && json && json.perfil) estadoDaConta = { ...estadoDaConta, perfil: json.perfil };
  avisarBotao();
  return json;
}

export const soOlhar = (cidade) => fazer((m) => comChave(`soOlhar|${JSON.stringify(cidade)}`, (chave) => m.soOlhar(cidade, chave)))
  .then(notarPerfilCriado);
export const criarPerfil = (d) => fazer((m) => comChave(`perfil|${JSON.stringify(d)}`, (chave) => m.criarPerfil(d, chave)))
  .then(notarPerfilCriado);
export const montarPerfil = (d) => fazer((m) => m.montarPerfil(d));
export const meuPerfil = () => fazer((m) => m.meuPerfil());
export const mudarPerfil = (d) => fazer((m) => m.mudarPerfil(d));
export const mudarPrivacidade = (d) => fazer((m) => m.mudarPrivacidade(d));
export const mudarAvisos = (d) => fazer((m) => m.mudarAvisos(d));
export const sair = () => fazer((m) => m.sair());
export const voltar = () => fazer((m) => m.voltar());

/**
 * DELETE /perfil/eu com `{ confirmo: 'apagar' }` ("Meus dados": passa com a instalação desligada, no modo servidor).
 * Apagado: o que o espaço guardou desta conta no aparelho some junto.
 */
export async function apagarPerfil() {
  const json = await fazer((m) => m.apagarPerfil(), { meusDados: true });
  const conta = contaDeAgora();
  guarda.apagarChave('temPerfil');
  guarda.apagarChave('novidade');
  if (estadoDaConta) estadoDaConta = { ...estadoDaConta, perfil: null };
  imagens.soltarFotos();
  if (ligadaNaInstalacao()) {
    await guarda.limpar('rascunhos', 'imagens', 'copias', 'fila').catch(() => {});
    if (conta) guardarUltimoEstado(conta, { ligada: estadoDaConta ? estadoDaConta.ligada : true, perfil: null });
  } else {
    await guarda.esquecerConta(conta).catch(() => {});
  }
  avisarBotao();
  return json;
}

export const pedirSelo = (d) => fazer((m) => m.pedirSelo(d));
export const perfil = (id) => fazer((m) => m.perfil(conferirId(id)));
export const publicacoesDoPerfil = (id, aba, cursor) => fazer((m) => m.publicacoesDoPerfil(conferirId(id), aba, conferirCursor(cursor)));
export const minhasPublicacoes = (situacao, cursor) => fazer((m) => m.minhasPublicacoes(situacao, conferirCursor(cursor)));
export const pedirExportacao = () => fazer((m) => m.pedirExportacao(), { meusDados: true });
export const exportacao = () => fazer((m) => m.exportacao(), { meusDados: true });
export const baixarExportacao = () => fazer((m) => m.baixarExportacao(), { meusDados: true });

// ───────────────────────── amizades e guardados ─────────────────────────

export const amizades = (lista, cursor) => fazer((m) => m.amizades(lista, conferirCursor(cursor)));
/** Todos os amigos (segue o cursor, até 50 páginas): para a folha "marcar amigos" e os apelidos dos marcados. */
export const todosOsAmigos = () => fazer(async (m) => {
  const itens = [];
  let cursor;
  for (let pagina = 0; pagina < 50; pagina += 1) {
    const r = await m.amizades('amigos', conferirCursor(cursor));
    itens.push(...((r && Array.isArray(r.itens)) ? r.itens : []));
    cursor = r && r.cursor;
    if (!cursor) break;
  }
  return { itens, cursor: null };
});
export const pedirAmizade = (id) => fazer((m) => m.pedirAmizade(conferirId(id)));
export const aceitarAmizade = (id) => fazer((m) => m.aceitarAmizade(conferirId(id)));
export const recusarAmizade = (id) => fazer((m) => m.recusarAmizade(conferirId(id)));
export const desfazerAmizade = (id) => fazer((m) => m.desfazerAmizade(conferirId(id)));
export const sugestoes = () => fazer((m) => m.sugestoes());
export const agoraNao = (id) => fazer((m) => m.agoraNao(conferirId(id)));
export const guardarPerfil = (id, sim) => fazer((m) => m.guardarPerfil(conferirId(id), Boolean(sim)));
export const guardados = (tipo, cursor) => fazer((m) => m.guardados(tipo, conferirCursor(cursor)));

// ───────────────────────── fotos ─────────────────────────

/** Cria a mídia e manda os dois tamanhos (já redesenhados pelo editor). Devolve o id da mídia. */
export const enviarFoto = (o) => fazer((m) => m.enviarFoto(o || {}));
/** DELETE /midias/:id (5.4): apaga uma foto minha que não entrou em nada. */
export const apagarFoto = (id) => fazer((m) => m.apagarFoto(conferirId(id)));

/** Endereço blob: da foto (buscada com o token, guardada no aparelho); solto quando a tela sai. */
export function urlDaFoto(id, tamanho) {
  return fazer(async (m) => {
    conferirId(id);
    conferirTamanho(tamanho);
    if (m.demonstracao) return imagens.criarUrl(await m.foto(id, tamanho));
    return imagens.urlDaFoto(id, tamanho, (i, t) => m.foto(i, t), agora());
  });
}

// ───────────────────────── Interage leve: vídeo, Agora na obra, Vídeos de obra, Acompanhar ─────────────────────────

/** Endereço blob: do vídeo (guardado no aparelho como as fotos; na demonstração, do banco do aparelho). */
export function urlDoVideo(id) {
  return fazer(async (m) => {
    conferirId(id);
    if (typeof m.video !== 'function') throw new ErroDaComunidade('nao-encontrado', 404, null);
    if (m.demonstracao) return imagens.criarUrl(await m.video(id));
    return imagens.urlDaFoto(id, 'video', (i) => m.video(i), agora());
  });
}

/** Manda uma mídia (foto ou vídeo) já preparada pela tela. Devolve o id da mídia. */
function enviarMidia(m, uso, x) {
  if (x && x.video) return m.enviarVideo({ uso, video: x.video, grande: x.grande, mini: x.mini, largura: x.largura, altura: x.altura, duracao: x.duracao });
  return m.enviarFoto({ uso, grande: x.grande, mini: x.mini, largura: x.largura, altura: x.altura });
}

/**
 * Publicar em dois toques (escolher a mídia, legenda opcional, Publicar): manda as mídias e cria a publicação com uma
 * chave só (tocar duas vezes não publica duas vezes). O servidor confere tudo como sempre (filtro, fotos, forma).
 * @param {{tipo: string, texto?: string, extra?: object, cidade?: object|null, midias: object[], conferiFotos: boolean}} d
 */
export const publicarRapido = (d) => fazer((m) => comChave(`rapido|${(d && d.assinatura) || ''}`, async (chave) => {
  const midias = Array.isArray(d && d.midias) ? d.midias : [];
  const fotos = [];
  for (const x of midias) fotos.push({ midia: await enviarMidia(m, 'publicacao', x) });
  const json = await m.criarPublicacao({
    tipo: d.tipo, texto: typeof d.texto === 'string' ? d.texto : '', extra: ehObjeto(d.extra) ? d.extra : {}, fotos,
    cidade: d.cidade ?? null, marcados: [], visibilidade: 'todos', conferiFotos: d.conferiFotos === true, chave,
  });
  const criada = json && json.publicacao;
  if (criada && criada.situacao === 'recusada') {
    throw new ErroDaComunidade('publicacao-recusada', 422, { erro: 'publicacao-recusada', motivo: typeof criada.motivo === 'string' ? criada.motivo : null, campos: [] });
  }
  return json;
}));

/** As regras curtinhas antes da primeira publicação já foram vistas neste aparelho (por esta conta)? */
export async function regrasRapidasVistas() {
  try {
    const a = await guarda.aparelho();
    return a.regrasRapidas === true;
  } catch {
    return false;
  }
}
export async function marcarRegrasRapidas() {
  try {
    await guarda.mudarAparelho({ regrasRapidas: true });
  } catch { /* sem guardar: mostra de novo na próxima vez, nada além disso */ }
}

/** "Agora na obra": as histórias de 24 horas, por pessoa (`{ grupos }`). */
export const historias = () => fazer((m) => m.historias());
/** Cria uma história (foto ou vídeo e um texto curto). Some sozinha em 24 horas. */
export const criarHistoria = (d) => fazer((m) => comChave(`historia|${(d && d.assinatura) || ''}`, async (chave) => {
  const midia = await enviarMidia(m, 'historia', d);
  return m.criarHistoria({ midia, texto: typeof d.texto === 'string' ? d.texto : '', chave });
}));
export const verHistoria = (id) => fazer((m) => m.verHistoria(conferirId(id)));
export const quemViuHistoria = (id) => fazer((m) => m.quemViuHistoria(conferirId(id)));
export const apagarHistoria = (id) => fazer((m) => m.apagarHistoria(conferirId(id)));
export const admirarHistoria = (id, sim) => fazer((m) => m.admirarHistoria(conferirId(id), Boolean(sim)));
/** "Vídeos de obra": as publicações com vídeo. */
export const videos = (cursor) => fazer((m) => m.videos(conferirCursor(cursor)));
/** "Acompanhar" um perfil (só admirar o trabalho; sem pedido nem aceite). */
export const acompanhar = (id, sim) => fazer((m) => m.acompanhar(conferirId(id), Boolean(sim)));
/** As listas do meu perfil: 'me-acompanham' ou 'acompanho'. */
export const acompanhamentos = (lista, cursor) => fazer((m) => m.acompanhamentos(lista, conferirCursor(cursor)));

// ───────────────────────── rascunhos (só no aparelho) ─────────────────────────

/** Os rascunhos desta conta neste aparelho (do mais novo ao mais velho), sem os bytes das fotos. */
export async function rascunhos() {
  try {
    return await rascunhosDoAparelho.listar(await contaDoAparelho());
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
}

/** Um rascunho com os bytes das fotos (`grande`, `mini`), ou null. */
export async function rascunho(id) {
  try {
    return await rascunhosDoAparelho.ler(id, await contaDoAparelho());
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
}

/** Grava o rascunho (cria quando vem sem id). Devolve o rascunho gravado, com o id. */
export async function guardarRascunho(r) {
  let conta;
  try {
    conta = await contaDoAparelho();
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
  try {
    return await rascunhosDoAparelho.guardar(r, conta, agora());
  } catch (falha) {
    if (falha instanceof TypeError) throw new ErroDaComunidade('campo-invalido', 400, { campo: 'rascunho' });
    throw ErroDaComunidade.de(falha);
  }
}

export async function apagarRascunho(id) {
  try {
    return { apagado: await rascunhosDoAparelho.apagar(id, await contaDoAparelho()) };
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
}

function ehObjeto(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Publica um rascunho (o id, ou o próprio rascunho com `id`): manda as fotos que faltam, cria a publicação com a
 * `chave` do rascunho e só então apaga o rascunho. Sem internet ou sem resposta, o rascunho fica (com as fotos já
 * mandadas anotadas, para não mandar de novo).
 * O servidor confere na hora (a conferência automática) e responde `publicada`, ou recusa com o motivo (422, ou
 * `situacao: 'recusada'` com `motivo`): recusada, o rascunho fica para a pessoa mudar, e a porta falha com
 * `publicacao-recusada`.
 */
const publicandoAgora = new Map();
export function publicar(rascunhoOuId) {
  const id = typeof rascunhoOuId === 'string' ? rascunhoOuId : (rascunhoOuId && rascunhoOuId.id);
  // Duas chamadas ao mesmo tempo no mesmo rascunho (duas abas, toque duplo) recebem a mesma promessa: uma publicação só.
  const chaveDaVez = `${contaDeAgora() || ''}:${id}`;
  if (publicandoAgora.has(chaveDaVez)) return publicandoAgora.get(chaveDaVez);
  const vez = publicarUmaVez(id).finally(() => publicandoAgora.delete(chaveDaVez));
  publicandoAgora.set(chaveDaVez, vez);
  return vez;
}

function publicarUmaVez(id) {
  return fazer(async (m) => {
    const conta = contaDeAgora();
    const r = await rascunhosDoAparelho.ler(id, conta);
    if (!r) throw new ErroDaComunidade('nao-encontrado', 404, { campo: 'rascunho' });
    let chave = r.chave;
    if (!chave) {
      // A chave sai do id do rascunho (sorteado, 16 letras): duas abas que publicam o mesmo rascunho mandam a mesma
      // chave e o servidor devolve a mesma publicação (achado 23 da parte 7).
      chave = `rascunho.${r.id}`;
      await rascunhosDoAparelho.anotar(id, conta, { chave });
    }
    const fotos = r.fotos.map(({ grande, mini, ...f }) => f);
    for (let i = 0; i < r.fotos.length; i += 1) {
      const f = r.fotos[i];
      const vale = typeof f.midia === 'string' && Number.isFinite(f.midiaEm) && agora() - f.midiaEm < MIDIA_VALE_MS;
      if (vale) continue;
      const midia = await m.enviarFoto({ uso: 'publicacao', grande: f.grande, mini: f.mini, largura: f.largura, altura: f.altura });
      fotos[i] = { ...fotos[i], midia, midiaEm: agora() };
      await rascunhosDoAparelho.anotar(id, conta, { fotos });
    }
    const campos = ehObjeto(r.campos) ? r.campos : {};
    const extra = { ...(ehObjeto(campos.extra) ? campos.extra : {}) };
    for (const k of CAMPOS_DO_EXTRA) if (k in campos && !(k in extra)) extra[k] = campos[k];
    const corpo = {
      tipo: r.tipo,
      texto: typeof campos.texto === 'string' ? campos.texto : '',
      extra,
      fotos: fotos.map((f) => ({ midia: f.midia, ...(f.papel ? { papel: f.papel } : {}), ...(f.alt ? { alt: f.alt } : {}) })),
      cidade: campos.cidade ?? null,
      marcados: Array.isArray(r.marcados) ? r.marcados : [],
      visibilidade: campos.visibilidade === 'amigos' ? 'amigos' : 'todos',
      conferiFotos: fotos.every((f) => f.conferida === true),
      chave,
    };
    const json = await m.criarPublicacao(corpo);
    const criada = json && json.publicacao;
    if (criada && criada.situacao === 'recusada') {
      const motivo = typeof criada.motivo === 'string' ? criada.motivo : null;
      throw new ErroDaComunidade('publicacao-recusada', 422, { erro: 'publicacao-recusada', motivo, campos: [] });
    }
    await rascunhosDoAparelho.apagar(id, conta);
    return json;
  });
}

// ───────────────────────── publicações e comentários ─────────────────────────

export const publicacao = (id) => fazer((m) => m.publicacao(conferirId(id)));
export const mudarPublicacao = (id, d) => fazer((m) => m.mudarPublicacao(conferirId(id), d));
export const apagarPublicacao = (id) => fazer((m) => m.apagarPublicacao(conferirId(id)));
export const responderMarcacao = (id, aceitar) => fazer((m) => m.responderMarcacao(conferirId(id), aceitar === true));
export const mandouBem = (id, sim) => fazer((m) => m.mandouBem(conferirId(id), Boolean(sim)));
export const quemMandouBem = (id, cursor) => fazer((m) => m.quemMandouBem(conferirId(id), conferirCursor(cursor)));
export const salvar = (id, sim) => fazer((m) => m.salvar(conferirId(id), Boolean(sim)));
export const comentarios = (id, cursor) => fazer((m) => m.comentarios(conferirId(id), conferirCursor(cursor)));
export const comentar = (id, texto, respostaA) => fazer((m) => {
  conferirId(id);
  if (respostaA) conferirId(respostaA, 'respostaA');
  return comChave(`comentar|${id}|${respostaA || ''}|${texto}`, (chave) => m.comentar(id, texto, respostaA || null, chave));
});
export const apagarComentario = (id) => fazer((m) => m.apagarComentario(conferirId(id)));

// ───────────────────────── início, Procurar e sinais ─────────────────────────

export const inicio = (filtro, cursor) => fazer((m) => m.inicio(filtro, conferirCursor(cursor)));
export const procurarPessoas = (f) => fazer((m) => m.procurarPessoas({ ...(f || {}), cursor: conferirCursor(f && f.cursor) }));
export const procurarTrabalhos = (f) => fazer((m) => m.procurarTrabalhos({ ...(f || {}), cursor: conferirCursor(f && f.cursor) }));
export const procurarAssunto = (assunto, cursor) => fazer((m) => {
  if (typeof assunto !== 'string' || !assunto || assunto.length > 64) throw new ErroDaComunidade('campo-invalido', 400, { campo: 'assunto' });
  return m.procurarAssunto(assunto, conferirCursor(cursor));
});

let sinais = [];
let contaDosSinais = null;
let relogioDosSinais = null;

function agendarSinais() {
  if (relogioDosSinais || !sinais.length) return;
  relogioDosSinais = setTimeout(() => { mandarSinaisAgora().catch(() => {}); }, SINAIS_A_CADA_MS);
  if (relogioDosSinais && typeof relogioDosSinais.unref === 'function') relogioDosSinais.unref();
}

/**
 * Um sinal do início ("visto", "ver menos"): junta e manda em lote (a cada 30 s, com 50 juntos, ou ao sair da página).
 * @param {string} publicacao id
 * @param {'visto'|'ver-menos-autor'|'ver-menos-tipo'} tipo
 */
export async function sinal(publicacao, tipo) {
  try {
    conferirId(publicacao, 'publicacao');
    if (!TIPOS_DE_SINAL.includes(tipo)) throw new ErroDaComunidade('campo-invalido', 400, { campo: 'tipo' });
    await mioloDeAgora();
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
  const conta = contaDeAgora();
  if (contaDosSinais !== conta) {
    sinais = [];
    contaDosSinais = conta;
  }
  if (!sinais.some((s) => s.publicacao === publicacao && s.tipo === tipo)) sinais.push({ publicacao, tipo });
  if (sinais.length >= SINAIS_POR_LOTE) mandarSinaisAgora().catch(() => {});
  else agendarSinais();
  return { ok: true };
}

/** Manda já os sinais juntados (ao sair da página). Nunca falha: sinal é só ajuda para a ordem. */
export async function mandarSinaisAgora() {
  if (relogioDosSinais) clearTimeout(relogioDosSinais);
  relogioDosSinais = null;
  while (sinais.length) {
    const conta = contaDosSinais;
    const lote = sinais.splice(0, SINAIS_POR_LOTE);
    if (!conta || conta !== contaDeAgora()) {
      sinais = [];
      return { mandados: 0 };
    }
    try {
      const m = await mioloDeAgora();
      depoisDeIr(m, await m.mandarSinais(lote));
    } catch {
      return { mandados: 0 };
    }
  }
  return { ok: true };
}

// ───────────────────────── conversas ─────────────────────────

export const conversas = (lista, cursor) => fazer((m) => m.conversas(lista, conferirCursor(cursor)));
export const abrirConversa = (para, texto, cartao) => fazer((m) => {
  conferirId(para, 'para');
  const c = cartao && cartao.publicacao ? { publicacao: conferirId(cartao.publicacao, 'publicacao') } : null;
  return comChave(`conversa|${para}|${texto}|${c ? c.publicacao : ''}`, (chave) => m.abrirConversa(para, texto, c, chave));
});

/** Mensagens da conversa; a primeira página apaga o pontinho (seção 2.5). */
export async function mensagens(id, antesDe) {
  const json = await fazer((m) => m.mensagens(conferirId(id), antesDe ? conferirId(antesDe, 'antesDe') : undefined));
  if (!antesDe && !(json && json.semInternet)) apagarNovidade();
  return json;
}

/** Manda uma mensagem `{ tipo: 'texto' | 'foto' | 'cartao', texto?, midia?, publicacao? }`. Texto sem internet: fila. */
export const mandar = (id, msg) => fazer((m) => {
  conferirId(id);
  const mm = msg && typeof msg === 'object' ? msg : {};
  if (mm.midia) conferirId(mm.midia, 'midia');
  if (mm.publicacao) conferirId(mm.publicacao, 'publicacao');
  return comChave(`mensagem|${id}|${JSON.stringify(mm)}`, (chave) => m.mandar(id, mm, chave));
});
export const aceitarConversa = (id) => fazer((m) => m.aceitarConversa(conferirId(id)));
export const recusarConversa = (id) => fazer((m) => m.recusarConversa(conferirId(id)));
export const marcarLida = (id, ate) => fazer((m) => m.marcarLida(conferirId(id), conferirId(ate, 'ate')));
export const preferenciasDaConversa = (id, d) => fazer((m) => m.preferenciasDaConversa(conferirId(id), d));
export const apagarMensagem = (id, para) => fazer((m) => {
  if (para !== 'os-dois' && para !== 'mim') throw new ErroDaComunidade('campo-invalido', 400, { campo: 'para' });
  return m.apagarMensagem(conferirId(id), para);
});

// ───────────────────────── segurança, avisos e IA ─────────────────────────

export const bloqueios = () => fazer((m) => m.bloqueios());
export const bloquear = (perfilId) => fazer((m) => m.bloquear(conferirId(perfilId, 'perfil')));
export const desbloquear = (idDoBloqueio) => fazer((m) => m.desbloquear(conferirId(idDoBloqueio)));
export const denunciar = (d) => fazer((m) => {
  const alvo = d && d.alvo;
  if (!alvo || typeof alvo.tipo !== 'string') throw new ErroDaComunidade('campo-invalido', 400, { campo: 'alvo' });
  conferirId(alvo.id, 'alvo');
  return comChave(`denuncia|${alvo.tipo}|${alvo.id}|${d.motivo}`, (chave) => m.denunciar(d, chave));
});
export const minhasDenuncias = (lista, cursor) => fazer((m) => m.minhasDenuncias(lista, conferirCursor(cursor)));
export const pedirRevisao = (decisao, texto) => fazer((m) => m.pedirRevisao(conferirId(decisao, 'decisao'), texto));
export const falarComAEquipe = (d) => fazer((m) => m.falarComAEquipe(d));

/** Avisos do espaço; a primeira página apaga o pontinho (seção 2.5). */
export async function avisos(cursor) {
  const json = await fazer((m) => m.avisos(conferirCursor(cursor)));
  if (!cursor && !(json && json.semInternet)) apagarNovidade();
  return json;
}
export const avisosLidos = (ate) => fazer((m) => m.avisosLidos(conferirId(ate, 'ate')));

/** A IA confere a foto já redesenhada (só avisa; seção 7.5). Na demonstração: `{ avisos: [], demonstracao: true }`. */
export const conferirFoto = (blob) => fazer((m) => m.conferirFoto(blob));

// ───────────────────────── só na demonstração ─────────────────────────

export const simularAprovacao = (id) => fazer((m) => {
  if (!m.demonstracao) throw new ErroDaComunidade('so-na-demonstracao');
  return m.simularAprovacao(conferirId(id));
});
export const simularResposta = (conversa) => fazer((m) => {
  if (!m.demonstracao) throw new ErroDaComunidade('so-na-demonstracao');
  return m.simularResposta(conferirId(conversa, 'conversa'));
});

// ───────────────────────── fila sem internet ─────────────────────────

/**
 * Manda o que está na fila (ao abrir, quando a internet volta e depois de uma chamada que deu certo). Só no modo
 * servidor, com a instalação ligada e conta; só os itens da conta de agora (os de outra conta são apagados sem ir).
 * Cada envio leva a conta com que começou: se a conta muda no meio (sair, entrar com outra), o envio para antes do
 * próximo item, mesmo que a troca ainda não tenha passado por conferirAConta.
 */
export async function mandarFila() {
  const inst = await instalacaoLida();
  await conferirAConta(inst);
  if (!ligadaNaInstalacao(inst) || !amb.modoServidor() || !amb.entrouNoServidor()) return null;
  const conta = contaDeAgora();
  if (!conta) return null;
  const geracao = geracaoDaConta;
  const contaDoEnvio = () => {
    if (geracao !== geracaoDaConta || !amb.modoServidor() || !amb.entrouNoServidor()) return null;
    return contaDeAgora();
  };
  const m = mioloDoServidor();
  const r = await fila.mandar({ contaDeAgora: contaDoEnvio, chamar: (caminho, o) => m.chamarCru(caminho, o) });
  if (geracao === geracaoDaConta) filaTalvez = r.restam > 0;
  return r;
}

/** Os itens que não deu para mandar ("Não foi possível mandar"), desta conta. */
export async function filaParada() {
  try {
    return await fila.parados(await contaDoAparelho());
  } catch (falha) {
    throw ErroDaComunidade.de(falha);
  }
}

/** "Tentar de novo" num item parado. */
export async function tentarFilaDeNovo(id) {
  const conta = await contaDoAparelho().catch((f) => { throw ErroDaComunidade.de(f); });
  const ok = await fila.tentarDeNovo(id, conta);
  if (ok) mandarFila().catch(() => {});
  return { ok };
}

/** "Desistir" de um item parado. */
export async function desistirDaFila(id) {
  const conta = await contaDoAparelho().catch((f) => { throw ErroDaComunidade.de(f); });
  return { ok: await fila.desistir(id, conta) };
}

// ───────────────────────── testes ─────────────────────────

/**
 * Só para testes: troca partes do ambiente (modoServidor, entrouNoServidor, contaDoServidor, chamar, contaLocal,
 * agoraMs, lerInstalacao, carregarDemonstracao, lerDados) e esquece tudo o que estava na memória da porta. Sem
 * argumento, volta ao ambiente de verdade.
 */
export function ambienteDeTeste(parcial) {
  amb = parcial ? { ...AMBIENTE_PADRAO, ...parcial } : { ...AMBIENTE_PADRAO };
  instalacao = null;
  lendoInstalacao = null;
  ultimaConta = undefined;
  geracaoDaConta += 1;
  conviteEsperando = null;
  conferindo = Promise.resolve();
  demonstracaoConferida = false;
  mioloServidor = null;
  mioloDemo = null;
  esquecerMemoriaDaConta();
  if (relogioDosSinais) clearTimeout(relogioDosSinais);
  relogioDosSinais = null;
  return instalacaoLida();
}

// ───────────────────────── partida (só no navegador) ─────────────────────────

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  AMBIENTE_PADRAO.aoMudarServidor(() => { contaPodeTerMudado().catch(() => {}); });
  AMBIENTE_PADRAO.aoMudarConta(() => { contaPodeTerMudado().catch(() => {}); });
  window.addEventListener('online', () => { mandarFila().catch(() => {}); });
  window.addEventListener('pagehide', () => { mandarSinaisAgora().catch(() => {}); });
  instalacaoLida().then((inst) => {
    if (!ligadaNaInstalacao(inst)) return null;
    return conferirAConta(inst).then(() => mandarFila());
  }).catch(() => {});
}
