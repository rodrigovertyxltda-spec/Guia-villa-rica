// Microfone dos campos de texto: o mesmo botão em todas as telas (pedido de material, frase da obra, observações…).
//
// Caminhos, nesta ordem:
//  (a) dentro do Claude: a capacidade "dictation" (a voz é transcrita pelo Claude). O start() sai direto do toque,
//      o palpite aparece enquanto a pessoa fala e cada pedaço firme é ACRESCENTADO ao campo;
//  (b) o reconhecimento de voz do navegador (SpeechRecognition ou webkitSpeechRecognition), em pt-BR, com palpites;
//  (c) nenhum dos dois: o toque põe o cursor no campo e diz "Toque no microfone do teclado para falar." (no iPhone o
//      teclado sempre tem o microfone).
// Decisão do dono (06/12/2026): o botão aparece sempre, também no caminho (c).
//
// O texto falado é acrescentado ao que já está no campo (não apaga o que a pessoa digitou) e dispara o evento "input",
// como se a pessoa tivesse digitado. Nenhum som é gravado nem guardado pelo app: só o texto, no próprio campo.
// O texto transcrito entra como valor do campo (texto), nunca como HTML.
//
// Como usar numa tela (o toque é ligado aqui, para a página inteira; a tela não liga nada):
//   campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'O que você precisa?' })   → o campo do kit com o microfone
//   botaoDeVoz({ campo: 'texto' })   → só o botão (e as linhas), para um campo de nome "texto" no mesmo formulário
//   microfone(elementoDoCampo)       → põe o botão ao lado de um campo que já está na página (devolve o botão)

import { html, cru, campo as campoDoKit } from '../ui.js';
import * as ia from '../servicos/ia.js';

/** Textos de tela do microfone (os mesmos em todas as telas). */
export const TEXTOS = Object.freeze({
  falar: 'Falar',
  parar: 'Parar',
  linhaDoNavegador: 'A voz é transcrita pelo seu navegador.',
  linhaDoClaude: 'A voz é transcrita pelo Claude.',
  teclado: 'Toque no microfone do teclado para falar.',
  bloqueado: 'Microfone bloqueado. Libere nas configurações do celular ou use o microfone do teclado.',
  semInternet: 'Sem internet para transcrever. Use o microfone do teclado.',
  nadaOuvido: 'Não ouvi nada. Toque e fale de novo.',
  naoDeu: 'Não deu para transcrever agora. Use o microfone do teclado.',
  ouvindo: 'Ouvindo… fale agora.',
});

// Desenhos do botão (escritos aqui, não vêm de fora): microfone (parado) e quadrado (ouvindo: toque para parar).
const ICONE_MICROFONE = '<svg class="icone voz-icone-falar" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21M8.5 21h7"/></svg>';
const ICONE_PARAR = '<svg class="icone voz-icone-parar" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="7" y="7" width="10" height="10" rx="1.5"/></svg>';

// ───────────────────────── regra pura (roda também no Node) ─────────────────────────

/**
 * Junta o pedaço falado ao que já está no campo: acrescenta, com um espaço entre os dois quando precisa.
 * Nunca apaga o que a pessoa digitou. Respeita o tamanho máximo do campo.
 * @param {string} atual o que já está no campo
 * @param {string} pedaco o que foi falado
 * @param {number} [maximo] maxlength do campo
 * @returns {string}
 */
export function juntarTexto(atual, pedaco, maximo) {
  const antes = String(atual ?? '');
  // Sinais de controle viram espaço: o campo recebe só texto.
  const falado = String(pedaco ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!falado) return antes;
  let saida;
  if (!antes) saida = falado;
  else if (/\s$/.test(antes)) saida = antes + falado;
  else saida = `${antes} ${falado}`;
  const limite = Number(maximo);
  if (Number.isInteger(limite) && limite > 0 && saida.length > limite) saida = saida.slice(0, limite);
  return saida;
}

/**
 * Texto da linha embaixo do campo para cada caminho: (a) Claude, (b) navegador, (c) nenhuma linha.
 * @param {'claude'|'navegador'|'teclado'} caminho
 * @returns {string}
 */
export function linhaDoCaminho(caminho) {
  if (caminho === 'claude') return TEXTOS.linhaDoClaude;
  if (caminho === 'navegador') return TEXTOS.linhaDoNavegador;
  return '';
}

/**
 * Frase de erro (uma linha) para o erro do reconhecimento do navegador (SpeechRecognitionErrorEvent.error).
 * '' quando não é para avisar nada (a pessoa parou).
 * @param {string} erro
 * @param {boolean} [semRede] o aparelho diz que está sem internet
 * @returns {string}
 */
export function textoDoErroDoNavegador(erro, semRede = false) {
  switch (erro) {
    case 'not-allowed':
    case 'service-not-allowed':
    case 'audio-capture':
      return TEXTOS.bloqueado;
    case 'network':
      return TEXTOS.semInternet;
    case 'no-speech':
      return TEXTOS.nadaOuvido;
    case 'aborted':
      return '';
    case 'language-not-supported':
      return TEXTOS.teclado;
    default:
      return semRede ? TEXTOS.semInternet : TEXTOS.naoDeu;
  }
}

/**
 * Frase de erro (uma linha) para a recusa do start() do ditado do Claude ({code}). '' quando não é para avisar.
 * @param {string} codigo
 * @param {boolean} [semRede]
 * @returns {string}
 */
export function textoDoErroDoClaude(codigo, semRede = false) {
  switch (codigo) {
    case 'not_granted':
      return TEXTOS.bloqueado;
    case 'dismissed':
    case 'stopped':
    case 'cancelled':
      return '';
    case 'no_gesture':
    case 'unavailable':
      return TEXTOS.teclado;
    default:
      return semRede ? TEXTOS.semInternet : TEXTOS.naoDeu;
  }
}

// Erros que tiram o caminho desta visita (não pergunta de novo; o próximo toque vai pelo caminho seguinte).
const NAVEGADOR_FORA = new Set(['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported']);
// no_gesture não tira o Claude: o próximo toque tenta de novo (o start() sai direto do toque).
const CLAUDE_FORA = new Set(['not_granted', 'unavailable']);

// ───────────────────────── estado da página ─────────────────────────

const temPagina = typeof window !== 'undefined' && typeof document !== 'undefined';

let ditado = null; // a capacidade "dictation" do Claude, quando esta visão pode usar (caminho a)
let ditadoPedido = false;
let semDitado = false; // recusado ou indisponível nesta visita
let semNavegador = false; // o reconhecimento do navegador foi recusado nesta visita
let ativa = null; // a sessão em curso (uma por vez na página)

function reconhecedor() {
  if (!temPagina) return null;
  try {
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    return typeof R === 'function' ? R : null;
  } catch {
    return null;
  }
}

/** O caminho que o próximo toque vai usar: 'claude' (a), 'navegador' (b) ou 'teclado' (c). */
export function caminhoDaVoz() {
  if (ditado && !semDitado) return 'claude';
  if (!semNavegador && reconhecedor()) return 'navegador';
  return 'teclado';
}

function semInternet() {
  return temPagina && typeof navigator !== 'undefined' && navigator.onLine === false;
}

// Pede a capacidade "dictation" uma vez, ao abrir. Fora do Claude (sem window.claude) não pergunta nada.
// Quando ela chega (ou não), as linhas embaixo dos campos passam a dizer quem transcreve.
function pedirDitado() {
  if (!temPagina || ditadoPedido) return;
  ditadoPedido = true;
  // A conversa com a página do Claude fica em js/servicos/ia.js (o único lugar que fala com window.claude).
  if (!ia.noClaude()) return;
  ia.capacidadeDoClaude('dictation')
    .then((capacidade) => {
      if (!capacidade || typeof capacidade.start !== 'function') return;
      ditado = capacidade;
      ouvirDitado(capacidade);
      atualizarLinhas();
    })
    .catch(() => { /* sem ditado: segue pelo navegador ou pelo teclado */ });
}

function ouvirDitado(d) {
  const registrar = (nome, fn) => {
    try {
      if (typeof d[nome] === 'function') d[nome](fn);
    } catch { /* este aparelho não avisa esse evento */ }
  };
  const texto = (e) => (e && typeof e.text === 'string' ? e.text : '');
  registrar('onPartial', (e) => {
    if (ativa && ativa.caminho === 'claude') mostrarPalpite(ativa, texto(e));
  });
  registrar('onFinal', (e) => {
    if (ativa && ativa.caminho === 'claude') acrescentar(ativa, texto(e));
  });
  registrar('onState', (e) => {
    const s = ativa;
    if (!s || s.caminho !== 'claude') return;
    const estado = e && e.state;
    if (estado === 'starting' || estado === 'listening' || estado === 'finishing') {
      s.viuAtivo = true;
      desenharBotao(s, true);
    } else if (estado === 'idle' && s.viuAtivo) {
      terminar(s);
    }
  });
}

// ───────────────────────── a sessão de fala ─────────────────────────

function grupoDo(botao) {
  return botao.closest('[data-voz-grupo]');
}

function acharCampo(botao) {
  const alvo = botao.dataset.vozAlvo ? document.getElementById(botao.dataset.vozAlvo) : null;
  let campo = alvo;
  if (!campo) {
    const entrada = botao.closest('.voz-entrada');
    if (entrada) campo = entrada.querySelector('textarea, input');
  }
  if (!campo) {
    const grupo = grupoDo(botao);
    const nome = grupo && grupo.dataset.vozNome;
    const dono = botao.closest('form') || (grupo && grupo.parentElement);
    if (nome && dono) campo = [...dono.querySelectorAll('textarea, input')].find((el) => el.name === nome) || null;
  }
  if (!campo) return null;
  if (campo.tagName === 'TEXTAREA') return campo;
  if (campo.tagName === 'INPUT' && ['text', 'search', ''].includes(campo.type || '')) return campo;
  return null;
}

function linhaDeEstado(s) {
  const grupo = s.grupo;
  let el = grupo ? grupo.querySelector('[data-voz-estado]') : null;
  if (!el) {
    el = document.createElement('p');
    el.className = 'voz-estado';
    el.dataset.vozEstado = '';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    (s.botao.closest('.voz-entrada') || s.botao).after(el);
  }
  return el;
}

function mostrarEstado(s, texto, tipo = 'info') {
  const el = linhaDeEstado(s);
  el.textContent = texto || '';
  el.dataset.tipo = tipo;
  el.hidden = !texto;
}

function mostrarPalpite(s, texto) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  mostrarEstado(s, t ? `${TEXTOS.ouvindo.replace(/ fale agora\.$/, '')} “${t.slice(0, 200)}”` : TEXTOS.ouvindo, 'ouvindo');
}

function desenharBotao(s, ouvindo) {
  const b = s.botao;
  b.setAttribute('aria-pressed', ouvindo ? 'true' : 'false');
  // O botão grande da barra de voz (botaoGrandeDoMicrofone) guarda o nome dele em data-voz-rotulo.
  const falar = b.dataset.vozRotulo || TEXTOS.falar;
  b.setAttribute('aria-label', ouvindo ? TEXTOS.parar : falar);
  b.title = ouvindo ? TEXTOS.parar : falar;
  b.classList.toggle('voz-ouvindo', ouvindo);
  if (s.grupo) s.grupo.toggleAttribute('data-voz-ouvindo', ouvindo);
}

function acrescentar(s, pedaco) {
  const campo = s.campo;
  if (!campo || !campo.isConnected) return;
  const maximo = campo.maxLength > 0 ? campo.maxLength : undefined;
  const novo = juntarTexto(campo.value, pedaco, maximo);
  if (novo === campo.value) return;
  campo.value = novo;
  s.ouviu = true;
  campo.dispatchEvent(new Event('input', { bubbles: true }));
}

function usarTeclado(s, texto = TEXTOS.teclado) {
  const campo = s.campo;
  try {
    campo.focus();
    const fim = campo.value.length;
    if (typeof campo.setSelectionRange === 'function') campo.setSelectionRange(fim, fim);
  } catch { /* campo que não aceita cursor */ }
  mostrarEstado(s, texto, 'info');
}

function terminar(s) {
  if (s.relogio) clearTimeout(s.relogio);
  s.relogio = null;
  if (ativa !== s) return;
  ativa = null;
  desenharBotao(s, false);
  if (!s.botao.isConnected) return;
  // A pessoa trocou para escrever (o lápis da barra): para sem linha nenhuma.
  if (s.semAviso) {
    mostrarEstado(s, '', 'info');
    return;
  }
  if (s.erro !== null && s.erro !== undefined) {
    const texto = s.caminho === 'claude' ? textoDoErroDoClaude(s.erro, semInternet()) : textoDoErroDoNavegador(s.erro, semInternet());
    mostrarEstado(s, texto, 'erro');
  } else if (!s.ouviu) {
    mostrarEstado(s, TEXTOS.nadaOuvido, 'erro');
  } else {
    mostrarEstado(s, '', 'info');
  }
}

function tirarCaminho(s) {
  if (s.caminho === 'claude' && CLAUDE_FORA.has(s.erro)) semDitado = true;
  if (s.caminho === 'navegador' && NAVEGADOR_FORA.has(s.erro)) semNavegador = true;
  atualizarLinhas();
}

function comecarPeloClaude(s) {
  s.caminho = 'claude';
  ativa = s;
  let inicio;
  try {
    inicio = ditado.start(); // direto do toque: nada de await antes
  } catch (erro) {
    inicio = Promise.reject(erro);
  }
  desenharBotao(s, true);
  mostrarEstado(s, TEXTOS.ouvindo, 'ouvindo');
  Promise.resolve(inicio).catch((erro) => {
    s.erro = (erro && typeof erro.code === 'string' && erro.code) || 'upstream_error';
    tirarCaminho(s);
    terminar(s);
  });
}

/** Depois do "Parar", quanto o app espera o 'idle' do Claude (o último pedaço firme pode chegar no 'finishing'). */
const ESPERA_DO_FIM_MS = 2000;

function pararPeloClaude(s) {
  let fim;
  try {
    fim = ditado.stop();
  } catch {
    fim = null;
  }
  // A sessão fica até o 'idle' (o onFinal que chega no 'finishing' ainda entra no campo), com um tempo de segurança.
  // Sem nenhum estado do Claude até aqui, acaba quando o stop() volta.
  s.relogio = setTimeout(() => terminar(s), ESPERA_DO_FIM_MS);
  Promise.resolve(fim).catch(() => null).then(() => {
    if (!s.viuAtivo) terminar(s);
  });
}

function comecarPeloNavegador(s, R) {
  s.caminho = 'navegador';
  let r;
  try {
    r = new R();
  } catch {
    semNavegador = true;
    atualizarLinhas();
    usarTeclado(s);
    return;
  }
  r.lang = 'pt-BR';
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  s.parar = () => {
    try {
      r.stop();
    } catch { /* já parou */ }
  };
  r.onresult = (e) => {
    if (ativa !== s) return;
    let palpite = '';
    const resultados = e && e.results ? e.results : [];
    for (let i = Number(e && e.resultIndex) || 0; i < resultados.length; i += 1) {
      const resultado = resultados[i];
      const texto = resultado && resultado[0] && typeof resultado[0].transcript === 'string' ? resultado[0].transcript : '';
      if (resultado && resultado.isFinal) acrescentar(s, texto);
      else palpite += texto;
    }
    mostrarPalpite(s, palpite);
  };
  r.onerror = (e) => {
    s.erro = (e && typeof e.error === 'string' && e.error) || 'erro';
  };
  r.onend = () => {
    if (s.erro) tirarCaminho(s);
    terminar(s);
  };
  ativa = s;
  try {
    r.start();
  } catch {
    ativa = null;
    semNavegador = true;
    atualizarLinhas();
    usarTeclado(s);
    return;
  }
  desenharBotao(s, true);
  mostrarEstado(s, TEXTOS.ouvindo, 'ouvindo');
}

/**
 * Para a fala em curso (troca de tela, outro toque).
 * @param {{semAviso?: boolean}} [o] semAviso: para sem a linha do fim ("Não ouvi nada"): a pessoa foi escrever.
 */
export function pararDeOuvir(o = {}) {
  const s = ativa;
  if (!s) return;
  if (o.semAviso) s.semAviso = true;
  if (s.parando) return;
  s.parando = true;
  if (s.caminho === 'claude') pararPeloClaude(s);
  else if (typeof s.parar === 'function') s.parar();
  else terminar(s);
}

/** Para a sessão cujo campo saiu da página (a folha fechou), sem linha nenhuma: não há onde mostrar. */
function largarSessao(s) {
  if (s.relogio) clearTimeout(s.relogio);
  s.relogio = null;
  try {
    if (s.caminho === 'claude' && ditado) ditado.stop();
    else if (typeof s.parar === 'function') s.parar();
  } catch { /* já parou */ }
  if (ativa === s) ativa = null;
}

function aoTocar(evento) {
  const botao = evento.target instanceof Element ? evento.target.closest('[data-voz-botao]') : null;
  if (!botao || botao.disabled) return;
  evento.preventDefault();
  // Sessão de um campo que já saiu da página: larga e segue com este toque.
  if (ativa && !ativa.botao.isConnected) largarSessao(ativa);
  // O toque no botão de quem está ouvindo para a fala (e em outro botão também: um microfone por vez).
  if (ativa) {
    pararDeOuvir();
    return;
  }
  const campo = acharCampo(botao);
  if (!campo || campo.disabled || campo.readOnly) return;
  mostrarLinhaNaPrimeiraVez(botao);
  const s = { botao, campo, grupo: grupoDo(botao), caminho: null, ouviu: false, erro: null, viuAtivo: false, parando: false };
  const caminho = caminhoDaVoz();
  if (caminho === 'teclado') {
    usarTeclado(s);
    return;
  }
  if (semInternet()) {
    usarTeclado(s, TEXTOS.semInternet);
    return;
  }
  if (caminho === 'claude') comecarPeloClaude(s);
  else comecarPeloNavegador(s, reconhecedor());
}

// ───────────────────────── a linha "A voz é transcrita pelo…" só na primeira vez ─────────────────────────
// Revisão de uso (rodada 2, item 6): a frase ocupava uma linha fixa no rodapé e embaixo de cada campo. Agora fica
// escondida e aparece uma vez só, no primeiro toque no microfone; o aparelho guarda que a pessoa já viu (a frase
// continua em Configurações).

/** O nome da chave local (js/dados.js põe o prefixo goi-) que guarda que a pessoa já viu a linha. */
export const CHAVE_DA_LINHA_VISTA = 'voz-linha-vista';

/** A pessoa já viu a linha da voz neste aparelho? */
export function linhaJaVista() {
  // Sem a camada de dados ainda (ou fora da página): conta como já vista, para nunca mostrar a linha à toa.
  return !dadosDaPagina || dadosDaPagina.local.ler(CHAVE_DA_LINHA_VISTA) === 'sim';
}

function marcarLinhaVista() {
  if (dadosDaPagina) dadosDaPagina.local.gravar(CHAVE_DA_LINHA_VISTA, 'sim');
}

// A camada de dados (js/dados.js, a única que mexe no armazenamento do navegador), carregada só na página: no Node,
// onde as regras deste arquivo são testadas, ela não entra.
let dadosDaPagina = null;
if (temPagina) {
  import('../dados.js').then((m) => { dadosDaPagina = m; }).catch(() => { /* sem dados: a linha não aparece */ });
}

// A linha que está aberta agora (a do primeiro toque), até a tela trocar.
let linhaAberta = null;

/** No primeiro toque no microfone: mostra a linha do grupo do botão e guarda que a pessoa viu. */
function mostrarLinhaNaPrimeiraVez(botao) {
  if (linhaJaVista()) return;
  const texto = linhaDoCaminho(caminhoDaVoz());
  if (!texto) return;
  const grupo = grupoDo(botao);
  const el = (grupo && grupo.querySelector('[data-voz-linha]')) || null;
  if (!el) return;
  el.textContent = texto;
  el.hidden = false;
  linhaAberta = el;
  marcarLinhaVista();
}

/** Atualiza a linha embaixo de todos os campos com microfone (quando o caminho muda). Ela continua escondida. */
function atualizarLinhas() {
  if (!temPagina) return;
  const texto = linhaDoCaminho(caminhoDaVoz());
  for (const el of document.querySelectorAll('[data-voz-linha]')) {
    el.textContent = texto;
    el.hidden = !texto || el !== linhaAberta;
  }
}

// O estilo do microfone está em css/compras.css (bloco "Microfone"), que o index.html liga em todas as telas.
if (temPagina) {
  document.addEventListener('click', aoTocar);
  // Trocou de tela: a fala para (o campo saiu da página).
  window.addEventListener('hashchange', () => pararDeOuvir());
  // A folha com o campo fechou: a fala para (js/ui.js avisa antes de tirar a folha da página).
  document.addEventListener('folha-fechando', (evento) => {
    const caixa = evento.detail && evento.detail.caixa;
    if (ativa && caixa instanceof Element && caixa.contains(ativa.botao)) largarSessao(ativa);
  });
  pedirDitado();
}

// ───────────────────────── peças de tela ─────────────────────────

function botaoHtml(alvo) {
  return html`<button class="voz-botao" type="button" data-voz-botao${alvo ? cru(` data-voz-alvo="${String(alvo).replace(/[^a-zA-Z0-9_-]/g, '')}"`) : ''} aria-label="${TEXTOS.falar}" title="${TEXTOS.falar}" aria-pressed="false">${cru(ICONE_MICROFONE)}${cru(ICONE_PARAR)}</button>`;
}

/**
 * Só o botão do microfone, ligado a um campo pelo id (data-voz-alvo). A tela põe o botão dentro de um bloco com
 * data-voz-grupo (que ganha data-voz-ouvindo enquanto ouve) e um [data-voz-estado] para a linha de estado.
 * Usado pela barra de baixo da tela inicial (js/telas/inicio/barra.js).
 * @param {string} alvo id do campo de texto
 * @returns {import('../ui.js').Trecho}
 */
export function botaoDoMicrofone(alvo) {
  return botaoHtml(alvo);
}

/**
 * O microfone grande, com o nome escrito ao lado (a barra "fale primeiro" da tela inicial, js/telas/inicio/barra.js).
 * O mesmo caminho do botão pequeno: o toque fala (ou abre o teclado quando o aparelho não ouve) e o texto cai no campo.
 * @param {string} alvo id do campo de texto
 * @param {string} rotulo o nome do botão ("Fale o que precisa")
 * @returns {import('../ui.js').Trecho}
 */
export function botaoGrandeDoMicrofone(alvo, rotulo) {
  const id = String(alvo || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return html`<button class="voz-botao voz-botao-grande" type="button" data-voz-botao data-voz-alvo="${id}" data-voz-rotulo="${rotulo}" aria-label="${rotulo}" title="${rotulo}" aria-pressed="false">${cru(ICONE_MICROFONE)}${cru(ICONE_PARAR)}<span class="voz-botao-grande-texto" aria-hidden="true">${rotulo}</span></button>`;
}

/**
 * A linha "A voz é transcrita pelo…" (atualizada quando o caminho muda), escondida até o primeiro toque no microfone.
 * Usada pela barra de baixo, que já tem a linha de estado dela.
 * @returns {import('../ui.js').Trecho}
 */
export function linhaDaVoz() {
  const linha = linhaDoCaminho(caminhoDaVoz());
  // Sempre escondida ao desenhar: só o primeiro toque no microfone abre (mostrarLinhaNaPrimeiraVez).
  return html`<p class="voz-linha" data-voz-linha hidden>${linha}</p>`;
}

function linhasHtml() {
  return html`${linhaDaVoz()}<p class="voz-estado" data-voz-estado role="status" aria-live="polite" hidden></p>`;
}

/**
 * O campo do kit (ui.campo) com o microfone ao lado e as linhas embaixo. Mesmas opções de ui.campo; só faz sentido
 * para texto (tipo 'text', o padrão, ou 'textarea'): os outros tipos voltam sem microfone.
 * @param {object} o opções de ui.campo
 * @returns {import('../ui.js').Trecho}
 */
export function campoComVoz(o) {
  const base = campoDoKit(o);
  const tipo = (o && o.tipo) || 'text';
  if (tipo !== 'text' && tipo !== 'textarea') return base;
  const texto = base.toString();
  const botao = botaoHtml().toString();
  let junto;
  if (tipo === 'textarea') {
    // O conteúdo do campo já vem escapado pelo kit: o primeiro "</textarea>" é o fim do campo.
    junto = texto.replace('<textarea ', '<div class="voz-entrada"><textarea ').replace('</textarea>', `</textarea>${botao}</div>`);
  } else {
    junto = texto.replace(/<input class="entrada"[^>]*>/, (m) => `<div class="voz-entrada">${m}${botao}</div>`);
  }
  return cru(`<div class="voz-grupo" data-voz-grupo>${junto}${linhasHtml().toString()}</div>`);
}

/**
 * Só o botão do microfone, com as linhas, para um campo de texto que a tela já desenhou com outro jeito.
 * O campo é achado pelo nome dentro do mesmo formulário (ou do mesmo bloco).
 * @param {{campo: string}} o campo: o atributo name do campo
 * @returns {import('../ui.js').Trecho}
 */
export function botaoDeVoz(o) {
  const nome = String((o && o.campo) || '');
  return html`<div class="voz-grupo voz-solto" data-voz-grupo data-voz-nome="${nome}"><div class="lado">${botaoHtml()}<span class="voz-solto-rotulo" aria-hidden="true">${TEXTOS.falar}</span></div>${linhasHtml()}</div>`;
}

/**
 * Põe o microfone num campo que já está na página (input de texto ou textarea). Chamar de novo no mesmo campo não
 * repete o botão. Sem elemento, faz o mesmo que botaoDeVoz (devolve o HTML do botão).
 * @param {HTMLInputElement|HTMLTextAreaElement|{campo: string}} alvo
 * @returns {HTMLButtonElement|import('../ui.js').Trecho|null}
 */
export function microfone(alvo) {
  if (!temPagina || !(alvo instanceof Element)) return botaoDeVoz(alvo || {});
  if (alvo.tagName !== 'TEXTAREA' && alvo.tagName !== 'INPUT') return null;
  const ja = alvo.closest('.voz-entrada');
  if (ja) return ja.querySelector('[data-voz-botao]');
  const entrada = document.createElement('div');
  entrada.className = 'voz-entrada';
  alvo.before(entrada);
  entrada.append(alvo);
  entrada.insertAdjacentHTML('beforeend', botaoHtml().toString());
  const caixa = entrada.closest('.campo') || entrada;
  const grupo = document.createElement('div');
  grupo.className = 'voz-grupo';
  grupo.dataset.vozGrupo = '';
  caixa.before(grupo);
  grupo.append(caixa);
  grupo.insertAdjacentHTML('beforeend', linhasHtml().toString());
  return entrada.querySelector('[data-voz-botao]');
}
