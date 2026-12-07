// Botão de dúvida (pedido do dono, 06/12/2026: "um itemzinho lá do lado; a pessoa fica com uma duvidazinha, clica e
// já vai para o assistente, no assunto daquele campo").
//
// botaoDuvida(chave, { rotulo }) desenha um botão pequeno e claro (alvo de 48 px, o mesmo .botao-icone do kit) ao lado
// de um campo ou de uma função. Ele é um link para #assistente?sobre=<chave>&volta=<rota atual>: funciona até sem o
// ouvinte desta página. Com o ouvinte (ligado ao importar este arquivo, como o "Entendi" de js/ui.js), o toque:
//   1. avisa a tela, pelo evento EVENTO_DA_DUVIDA (sobe pela página), que a pessoa vai sair para tirar a dúvida. A tela
//      que tem um jeito de guardar o que está preenchido guarda (detail.esperar(promessa)) e pode mandar o mínimo do que
//      a pessoa preenche para a IA (detail.levar({ tipo, valores })); quem guarda e devolve sozinha chama
//      preventDefault() e fica sem a cópia da memória (passo 2);
//   2. guarda NA MEMÓRIA desta visita (nunca no banco, nunca no aparelho, nunca na IA) o que a pessoa digitou e ainda
//      não mandou na tela (as mesmas regras de ui.temRascunho, sem senha, arquivo nem campo escondido);
//   3. passa o mínimo levado para o assistente (prepararDuvida de js/telas/assistente.js; lá passa de novo pelo filtro
//      do assunto, contextoParaIA de js/nucleo/ajuda.js) e abre o endereço.
// Na volta para a mesma tela ("Voltar para onde eu estava" ou o voltar do celular), assim que ela fica pronta, o que
// estava na memória volta para os campos que ainda estão como a tela desenhou (cada campo recebe "input" e "change",
// como se a pessoa tivesse digitado) e o botão de dúvida tocado volta para a vista, com o foco.
//
// Todo texto vindo de fora entra como TEXTO (html`` escapa). A chave e a rota só entram quando têm cara de chave e de
// rota. Este arquivo não lê relógio, não grava nada e não fala com a IA.

import { html, cru, icone, nomeDoIcone, aviso, focar } from '../ui.js';

/** Textos do botão (um lugar só). */
export const TEXTOS = Object.freeze({
  sobre: 'Dúvida sobre',
  semAssunto: 'Tirar dúvida',
  naoGuardou: 'Não deu para guardar o que você preencheu. Toque de novo para ir à dúvida assim mesmo.',
});

/** O evento que a tela recebe antes de a pessoa sair para o assistente (sobe pela página; dá para cancelar). */
export const EVENTO_DA_DUVIDA = 'goi-antes-da-duvida';
/** O desenho de interrogação pedido para js/ui.js. Enquanto ele não existe, o botão usa ICONE_ENQUANTO. */
export const ICONE_DA_DUVIDA = 'duvida';
export const ICONE_ENQUANTO = 'info';
/** Quanto o toque espera a tela guardar (e o assistente se preparar) antes de abrir a dúvida mesmo assim. */
export const ESPERA_MAXIMA_MS = 2500;
/** Quanto a volta espera a tela de origem ficar pronta para devolver os campos. */
export const ESPERA_DA_TELA_MS = 8000;
/** Limites da cópia da memória e do que vai para o assistente. */
export const CAMPOS_MAXIMOS = 80;
export const VALOR_MAXIMO = 10000;
export const LEVADO_MAXIMO = 4000;
export const ROTULO_MAXIMO = 60;

const CHAVE = /^[a-z0-9][a-z0-9-]{0,59}$/; // a mesma de js/telas/assistente.js
const ROTA = /^[a-z0-9][a-z0-9-]{0,119}$/;
const SEM_COPIA = new Set(['hidden', 'file', 'button', 'submit', 'reset', 'image', 'password']);
const PREENCHIMENTO_SECRETO = /^(one-time-code|current-password|new-password|cc-)/;
const SEGUNDA_TENTATIVA_MS = 400;

// ───────────────────────── endereço ─────────────────────────

/**
 * A rota de um endereço (location.hash), sem o "#" e sem o que vem depois do "?". Endereço vazio é o início.
 * '' quando não tem cara de rota do app.
 * @param {unknown} hash
 * @returns {string}
 */
export function rotaDoEndereco(hash) {
  const rota = String(hash ?? '').replace(/^#/, '').split('?')[0];
  if (rota === '') return 'inicio';
  return ROTA.test(rota) ? rota : '';
}

/** A rota para onde a dúvida volta: a do endereço, menos o próprio assistente (de lá não se volta para lá). */
export function voltaDoEndereco(hash) {
  const rota = rotaDoEndereco(hash);
  return rota && !rota.startsWith('assistente') ? rota : '';
}

function voltaValida(volta) {
  return typeof volta === 'string' && ROTA.test(volta) && !volta.startsWith('assistente');
}

/**
 * O endereço do assistente, sem o "#": "assistente?sobre=<chave>&volta=<rota>" (o mesmo formato que
 * js/telas/assistente.js lê). Chave ou rota estranha fica de fora; sem as duas, "assistente" (a lista dos assuntos).
 * @param {string} [chave]
 * @param {string} [volta]
 */
export function enderecoDaDuvida(chave = '', volta = '') {
  const partes = [];
  if (typeof chave === 'string' && CHAVE.test(chave)) partes.push(`sobre=${chave}`);
  if (voltaValida(volta)) partes.push(`volta=${volta}`);
  return partes.length ? `assistente?${partes.join('&')}` : 'assistente';
}

function enderecoAgora() {
  return typeof location !== 'undefined' ? location.hash : '';
}

/** A volta da tela de agora ('' fora do navegador). */
function voltaAgora() {
  return typeof location !== 'undefined' ? voltaDoEndereco(location.hash) : '';
}

// ───────────────────────── o botão ─────────────────────────

/** O nome do botão para o leitor de tela: "Dúvida sobre <rotulo>" (sem rótulo, "Tirar dúvida"). */
export function rotuloDaDuvida(rotulo) {
  const r = Array.from(String(rotulo ?? '').replace(/\s+/g, ' ').trim()).slice(0, ROTULO_MAXIMO).join('').trim();
  return r ? `${TEXTOS.sobre} ${r}` : TEXTOS.semAssunto;
}

/** O desenho do botão: a interrogação de js/ui.js quando ela existe; até lá, o "i" de informação. */
export function iconeDaDuvida() {
  return nomeDoIcone(ICONE_DA_DUVIDA) ? ICONE_DA_DUVIDA : ICONE_ENQUANTO;
}

/**
 * O botão de dúvida: um link pequeno (alvo de 48 px) com a interrogação, que abre o assistente já no assunto.
 * Ponha AO LADO do rótulo ou do título (nunca dentro de um <label> nem de um elemento com data-acao).
 * @param {string} chave a chave do assunto em dados/ajuda.json ("calc-tipo", "compras"...)
 * @param {{rotulo?: string, volta?: string}} [o] rotulo: o que vem depois de "Dúvida sobre" ("o tipo de obra");
 *   volta: a rota de volta, quando não é a do endereço atual (raro)
 * @returns {import('../ui.js').Trecho}
 */
export function botaoDuvida(chave, o = {}) {
  const sobre = typeof chave === 'string' && CHAVE.test(chave) ? chave : '';
  const fixa = voltaValida(o.volta) ? o.volta : '';
  const volta = fixa || voltaAgora();
  const nome = rotuloDaDuvida(o.rotulo);
  return html`<a class="botao-icone botao-duvida" href="#${enderecoDaDuvida(sobre, volta)}" data-duvida="${sobre}"${fixa ? html` data-volta="${fixa}"` : ''} aria-label="${nome}" title="${nome}">${icone(iconeDaDuvida())}</a>`;
}

/**
 * Um título, uma linha de texto ou um rótulo solto com o botão de dúvida do lado direito (a linha .linha-com-duvida
 * de css/assistente.css). O conteúdo entra como já veio (um Trecho do html``: o texto de fora já está escapado).
 * @param {import('../ui.js').Trecho|string} conteudo
 * @param {string} chave
 * @param {{rotulo?: string, volta?: string}} [o]
 */
export function linhaComDuvida(conteudo, chave, o = {}) {
  return html`<div class="linha-com-duvida">${conteudo}${botaoDuvida(chave, o)}</div>`;
}

/**
 * Uma linha só com o botão de dúvida, encostado à direita (para o alto de uma tela vazia ou de um formulário sem
 * rótulo onde encostar).
 * @param {string} chave
 * @param {{rotulo?: string, volta?: string}} [o]
 */
export function linhaSoComDuvida(chave, o = {}) {
  return html`<div class="linha-com-duvida linha-com-duvida-so">${botaoDuvida(chave, o)}</div>`;
}

/**
 * O "lado" de uma seção (ui.secao: o que fica à direita do título) com o botão de dúvida no fim. Sem lado, só o botão.
 * @param {import('../ui.js').Trecho|string|null} lado
 * @param {string} chave
 * @param {{rotulo?: string, volta?: string}} [o]
 */
export function ladoComDuvida(lado, chave, o = {}) {
  return html`<span class="lado-com-duvida">${lado || ''}${botaoDuvida(chave, o)}</span>`;
}

/**
 * Um campo já desenhado (ui.campo, campoComVoz) com o botão de dúvida na linha do rótulo: o <label> e o botão ficam
 * lado a lado, com o botão FORA do label (tocar nele não põe o foco no campo). Sem rótulo no trecho, a linha com o
 * botão vem antes do campo.
 * @param {import('../ui.js').Trecho} trecho o HTML do campo (saído de html``, já escapado)
 * @param {string} chave
 * @param {{rotulo?: string, volta?: string}} [o]
 */
export function campoComDuvida(trecho, chave, o = {}) {
  const texto = String(trecho ?? '');
  const botao = botaoDuvida(chave, o).toString();
  const inicio = texto.search(/<label class="campo-rotulo"[^>]*>/);
  const fim = inicio >= 0 ? texto.indexOf('</label>', inicio) : -1;
  if (inicio < 0 || fim < 0) return cru(`${linhaSoComDuvida(chave, o)}${texto}`);
  const depois = fim + '</label>'.length;
  return cru(`${texto.slice(0, inicio)}<div class="linha-com-duvida">${texto.slice(inicio, depois)}${botao}</div>${texto.slice(depois)}`);
}

// ───────────────────────── a cópia da memória (o que a pessoa digitou) ─────────────────────────

function tipoDoCampo(el) {
  const tag = String(el.tagName || '').toLowerCase();
  if (tag === 'textarea' || tag === 'select') return tag;
  return String(el.type || 'text').toLowerCase();
}

function formDe(el) {
  return typeof el.closest === 'function' ? el.closest('form') : null;
}

function dentroDe(el, seletor) {
  return typeof el.closest === 'function' && Boolean(el.closest(seletor));
}

/** Os campos com nome da tela, cada um com uma chave estável: "<data-acao do formulário>|<nome>|<ordem>". */
function camposDaTela(raiz) {
  const saida = [];
  if (!raiz || typeof raiz.querySelectorAll !== 'function') return saida;
  const contagem = new Map();
  for (const el of raiz.querySelectorAll('input, textarea, select')) {
    const nome = typeof el.name === 'string' ? el.name : '';
    if (!nome) continue;
    const form = formDe(el);
    const base = `${form && form.dataset ? form.dataset.acao || '' : ''}|${nome}`;
    const n = contagem.get(base) || 0;
    contagem.set(base, n + 1);
    saida.push({ el, chave: `${base}|${n}` });
  }
  return saida;
}

/** O campo pode ir para a cópia da memória? (Senha, arquivo, escondido, desligado e campo de ação, nunca.) */
function podeCopiar(el) {
  const tipo = tipoDoCampo(el);
  if (SEM_COPIA.has(tipo) || el.disabled || el.readOnly || el.multiple) return false;
  if (PREENCHIMENTO_SECRETO.test(String(el.autocomplete || ''))) return false;
  if (dentroDe(el, '[data-mudou]') || dentroDe(el, '[data-duvida-sem-copia]')) return false;
  const form = formDe(el);
  return !(form && form.dataset && form.dataset.enviado !== undefined);
}

/** A mesma conta de ui.temRascunho: o campo está diferente do que a tela desenhou? */
function campoMudou(el) {
  const tipo = tipoDoCampo(el);
  if (tipo === 'select') {
    const opcoes = Array.from(el.options || []);
    const padrao = opcoes.findIndex((op) => op.defaultSelected);
    return el.selectedIndex !== (padrao < 0 ? 0 : padrao);
  }
  if (tipo === 'checkbox' || tipo === 'radio') return el.checked !== el.defaultChecked;
  return el.value !== el.defaultValue;
}

const marcavel = (tipo) => tipo === 'checkbox' || tipo === 'radio';

/**
 * O que a pessoa digitou e ainda não mandou nesta tela: [{ chave, tipo, valor } | { chave, tipo, marcado }].
 * Só fica na memória desta visita.
 * @param {ParentNode|null} raiz a tela (#tela)
 */
export function guardarCampos(raiz) {
  const saida = [];
  for (const { el, chave } of camposDaTela(raiz)) {
    if (saida.length >= CAMPOS_MAXIMOS) break;
    if (!podeCopiar(el) || !campoMudou(el)) continue;
    const tipo = tipoDoCampo(el);
    if (marcavel(tipo)) {
      saida.push({ chave, tipo, marcado: Boolean(el.checked) });
      continue;
    }
    const valor = typeof el.value === 'string' ? el.value : '';
    if (valor.length > VALOR_MAXIMO) continue; // não devolve pela metade
    saida.push({ chave, tipo, valor });
  }
  return saida;
}

function avisarQueMudou(el) {
  if (typeof el.dispatchEvent !== 'function' || typeof Event !== 'function') return;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Devolve a cópia da memória aos campos da tela. Só mexe no campo que ainda está como a tela desenhou, do mesmo tipo,
 * e que pode ser copiado; a opção da lista precisa existir. Cada campo devolvido recebe "input" e "change".
 * @param {ParentNode|null} raiz
 * @param {Array<object>} campos o que guardarCampos devolveu
 * @returns {{devolvidos: number, faltando: Array<object>}} faltando: os campos que a tela (ainda) não tem
 */
export function devolverCampos(raiz, campos) {
  let devolvidos = 0;
  const faltando = [];
  for (const c of Array.isArray(campos) ? campos : []) {
    if (!c || typeof c.chave !== 'string') continue;
    // Procura de novo a cada campo: o "change" do anterior pode ter redesenhado um pedaço da tela.
    const achado = camposDaTela(raiz).find((x) => x.chave === c.chave);
    if (!achado) {
      faltando.push(c);
      continue;
    }
    const { el } = achado;
    const tipo = tipoDoCampo(el);
    if (tipo !== c.tipo || !podeCopiar(el) || campoMudou(el)) continue; // outra tela no lugar, ou a pessoa já mexeu
    if (marcavel(tipo)) {
      if (el.checked === Boolean(c.marcado)) continue;
      el.checked = Boolean(c.marcado);
    } else {
      const valor = typeof c.valor === 'string' ? c.valor : '';
      if (el.value === valor) continue;
      if (tipo === 'select' && !Array.from(el.options || []).some((op) => op.value === valor)) continue;
      el.value = valor;
    }
    avisarQueMudou(el);
    devolvidos += 1;
  }
  return { devolvidos, faltando };
}

// ───────────────────────── o que vai para o assistente ─────────────────────────

/**
 * O mínimo que a tela manda para o assistente (detail.levar): só um objeto simples de dados (sem função), até
 * LEVADO_MAXIMO letras em JSON. O filtro do que pode ir para a IA é o do assunto (contextoParaIA), lá no assistente.
 * @returns {object|null}
 */
export function limparLevado(valores) {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores)) return null;
  let texto;
  try {
    texto = JSON.stringify(valores);
  } catch {
    return null;
  }
  if (typeof texto !== 'string' || texto.length > LEVADO_MAXIMO) return null;
  const copia = JSON.parse(texto, (k, v) => (k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v));
  return copia && typeof copia === 'object' && !Array.isArray(copia) ? copia : null;
}

/** O assistente fica sabendo do assunto e do mínimo levado (js/telas/assistente.js, prepararDuvida). */
async function prepararNoAssistente(o) {
  const m = await import('./assistente.js');
  if (m && typeof m.prepararDuvida === 'function') m.prepararDuvida(o);
}

function irPara(endereco) {
  location.hash = `#${endereco}`;
}

/** Espera as promessas, até `espera` ms. { ok: false } quando alguma falhou; a demora conta como ok (segue). */
function esperarTudo(promessas, espera) {
  if (!promessas.length) return Promise.resolve({ ok: true, demorou: false });
  let relogio = null;
  const limite = new Promise((resolve) => {
    relogio = setTimeout(() => resolve({ ok: true, demorou: true }), espera);
  });
  const todas = Promise.allSettled(promessas).then((r) => ({ ok: r.every((x) => x.status === 'fulfilled'), demorou: false }));
  return Promise.race([todas, limite]).finally(() => clearTimeout(relogio));
}

// ───────────────────────── o toque e a volta ─────────────────────────

let abrindo = false;
let pendente = null; // { rota, sobre, vez, campos }: a tela de onde a pessoa saiu para tirar a dúvida
const avisados = new WeakSet(); // botões em que a tela não conseguiu guardar: o segundo toque segue assim mesmo

/** A volta guardada (cópia), ou null. Para os testes e para quem precisa saber se há algo esperando. */
export function voltaPendente() {
  return pendente ? { ...pendente, campos: pendente.campos.map((c) => ({ ...c })) } : null;
}

/** Esquece a volta guardada (a cópia da memória some). */
export function esquecerVolta() {
  pendente = null;
}

/**
 * Abre o assistente a partir de um botão de dúvida: avisa a tela (EVENTO_DA_DUVIDA), espera ela guardar, guarda a
 * cópia da memória, passa o mínimo para o assistente e abre o endereço.
 * @param {Element} botao o <a data-duvida> tocado
 * @param {{hash?: string, tela?: ParentNode|null, ir?: (endereco: string) => void,
 *   preparar?: (o: {sobre: string, valores: object|null}) => unknown, avisar?: (texto: string) => void,
 *   espera?: number}} [o] o resto é para os testes (o padrão é o da página)
 * @returns {Promise<{ok: boolean, motivo?: string, endereco?: string, guardados?: number}>}
 */
export async function abrirDuvida(botao, o = {}) {
  if (abrindo) return { ok: false, motivo: 'ocupado' };
  abrindo = true;
  try {
    const dados = (botao && botao.dataset) || {};
    const sobre = typeof dados.duvida === 'string' && CHAVE.test(dados.duvida) ? dados.duvida : '';
    let volta = voltaValida(dados.volta) ? dados.volta : '';
    if (!volta) volta = o.hash !== undefined ? voltaDoEndereco(o.hash) : voltaAgora();
    const endereco = enderecoDaDuvida(sobre, volta);
    const espera = Number.isFinite(o.espera) && o.espera >= 0 ? o.espera : ESPERA_MAXIMA_MS;

    // 1. A tela guarda do jeito dela (e pode mandar o mínimo para o assistente).
    const esperas = [];
    let levado = null;
    const detail = Object.freeze({
      sobre,
      volta,
      esperar(algo) {
        esperas.push(Promise.resolve().then(() => (typeof algo === 'function' ? algo() : algo)));
      },
      levar(valores) {
        levado = limparLevado(valores);
      },
    });
    let evento = null;
    if (botao && typeof botao.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      evento = new CustomEvent(EVENTO_DA_DUVIDA, { bubbles: true, cancelable: true, detail });
      botao.dispatchEvent(evento);
    }
    const guardaSozinha = Boolean(evento && evento.defaultPrevented);
    const guardou = await esperarTudo(esperas, espera);
    // A tela que guarda sozinha não conseguiu: avisa e fica (o segundo toque segue). Sem isso, a cópia da memória cobre.
    if (!guardou.ok && guardaSozinha && !avisados.has(botao)) {
      if (botao && typeof botao === 'object') avisados.add(botao);
      (o.avisar || ((texto) => aviso(texto, { tipo: 'erro' })))(TEXTOS.naoGuardou);
      return { ok: false, motivo: 'nao-guardou' };
    }

    // 2. A cópia da memória e a volta.
    let guardados = 0;
    if (volta) {
      const tela = o.tela !== undefined ? o.tela : (typeof document !== 'undefined' ? document.getElementById('tela') : null);
      const campos = guardaSozinha ? [] : guardarCampos(tela);
      guardados = campos.length;
      pendente = { rota: volta, sobre, vez: tela && tela.dataset ? String(tela.dataset.vez ?? '') : '', campos };
    } else {
      pendente = null;
    }

    // 3. O assistente fica sabendo do assunto (e do mínimo levado); uma falha aqui não segura a pessoa.
    try {
      await esperarTudo([Promise.resolve().then(() => (o.preparar || prepararNoAssistente)({ sobre, valores: levado }))], espera);
    } catch { /* o assistente abre sem o contexto */ }

    (o.ir || irPara)(endereco);
    return { ok: true, endereco, guardados };
  } finally {
    abrindo = false;
  }
}

/**
 * A cada troca de endereço: a volta guardada que vale para a tela que está abrindo. Enquanto a pessoa está no
 * assistente, a volta continua guardada; na tela de origem, sai daqui para ser devolvida; em outra tela, é esquecida.
 * @param {string} hash
 * @returns {object|null}
 */
export function voltaParaDevolver(hash) {
  if (!pendente) return null;
  const rota = rotaDoEndereco(hash);
  if (!rota || rota.startsWith('assistente')) return null;
  const guardada = pendente;
  pendente = null;
  return rota === guardada.rota ? guardada : null;
}

/** Espera a tela de origem ficar pronta (o roteador marca #tela com data-rota e data-vez). */
function esperarATela(guardada) {
  return new Promise((resolve) => {
    const tela = document.getElementById('tela');
    if (!tela) {
      resolve(null);
      return;
    }
    const pronta = () => tela.dataset.rota === guardada.rota && String(tela.dataset.vez ?? '') !== guardada.vez;
    if (pronta()) {
      resolve(tela);
      return;
    }
    let relogio = null;
    const observador = new MutationObserver(() => {
      if (!pronta()) return;
      observador.disconnect();
      clearTimeout(relogio);
      resolve(tela);
    });
    observador.observe(tela, { attributes: true, attributeFilter: ['data-rota', 'data-vez'] });
    relogio = setTimeout(() => {
      observador.disconnect();
      resolve(null);
    }, ESPERA_DA_TELA_MS);
  });
}

/** O botão de dúvida tocado volta para a vista, com o foco, se ninguém pôs o foco em outro lugar. */
function focarOBotao(tela, sobre) {
  const ativo = document.activeElement;
  if (ativo && ativo !== document.body && ativo.isConnected) return;
  const el = tela.querySelector(`a[data-duvida="${sobre}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  focar(el);
}

async function devolverNaTela(guardada) {
  const tela = await esperarATela(guardada);
  if (!tela) return;
  const { faltando } = devolverCampos(tela, guardada.campos);
  // Um pedaço da tela que chega um pouco depois (lista lida do banco) ganha uma segunda tentativa.
  if (faltando.length) {
    setTimeout(() => {
      if (tela.isConnected && tela.dataset.rota === guardada.rota) devolverCampos(tela, faltando);
    }, SEGUNDA_TENTATIVA_MS);
  }
  setTimeout(() => {
    if (tela.isConnected && tela.dataset.rota === guardada.rota) focarOBotao(tela, guardada.sobre);
  }, 0);
}

function aoTocar(evento) {
  if (evento.defaultPrevented || evento.button > 0 || evento.metaKey || evento.ctrlKey || evento.shiftKey || evento.altKey) return;
  const botao = evento.target instanceof Element ? evento.target.closest('a[data-duvida]') : null;
  if (!botao) return;
  evento.preventDefault();
  abrirDuvida(botao).catch(() => {
    // Sem a preparação, o link ainda leva ao assistente.
    irPara(enderecoDaDuvida(botao.dataset.duvida, voltaAgora()));
  });
}

function aoTrocarDeEndereco() {
  const guardada = voltaParaDevolver(enderecoAgora());
  if (guardada) devolverNaTela(guardada);
}

let ligado = false;

/** Liga o toque dos botões de dúvida e a volta (uma vez por página). Já roda ao importar este arquivo. */
export function ligarDuvidas() {
  if (ligado || typeof document === 'undefined' || typeof window === 'undefined' || typeof document.addEventListener !== 'function') return false;
  ligado = true;
  document.addEventListener('click', aoTocar);
  window.addEventListener('hashchange', aoTrocarDeEndereco);
  return true;
}

ligarDuvidas();

// ───────────────────────── onde o botão entra (para a junção) ─────────────────────────

/**
 * Onde o botão de dúvida entra, tela por tela e campo por campo, com a chave do assunto de dados/ajuda.json.
 * tela: o arquivo; rota: o endereço; onde: o lugar na tela (o seletor que já existe); chave e rotulo: os de
 * botaoDuvida; lugar: o lugar com o mesmo nome em `lugares` do banco, quando há; depoisDaJuncao: o lugar só existe
 * depois que a junção liga o caminho novo ("Só uma área" na calculadora, "Medir pela foto").
 */
export const ONDE_ENTRA = Object.freeze([
  // Tela inicial: a calculadora (js/telas/inicio/calculadora.js).
  // Um "?" por assunto (achado da conferência da etapa B): o título fala da conta toda; "Só uma área" tem o dele em "Qual área?".
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'no canto do cartão, na linha do título "Quanto custa a sua obra?" (#calc-titulo)', chave: 'orcamento-previo', rotulo: 'o orçamento prévio' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'no fim da fila dos tipos ([data-calc-tipos])', chave: 'calc-tipo', rotulo: 'o tipo de obra', lugar: 'calc-tipo' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'no topo do bloco Terreno ([data-calc-bloco=terreno] .calc-bloco-topo), depois do nome', chave: 'calc-terreno', rotulo: 'o terreno', lugar: 'calc-terreno' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'no topo do bloco Casa ([data-calc-bloco=casa] .calc-bloco-topo); nos outros tipos, ao lado do grupo Medidas (.calc-medidas), perto de "Sei só a área"', chave: 'calc-medidas', rotulo: 'as medidas e a área', lugar: 'calc-medidas' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'ao lado da caixa de quartos, banheiros e andares (.calc-contadores-linha)', chave: 'calc-comodos', rotulo: 'quartos, banheiros e andares', lugar: 'calc-comodos' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'depois da palavra Padrão (.calc-padroes .calc-rotulo)', chave: 'calc-padrao', rotulo: 'o padrão de acabamento', lugar: 'calc-padrao' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'na frase "Sobram uns ... m² livres" ([data-calc-lazer-caixa] .calc-lazer-titulo)', chave: 'calc-lazer', rotulo: 'o resto do terreno e a área de lazer', lugar: 'calc-lazer' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'ao lado da faixa do resultado ([data-calc-saida] [data-calc-faixa])', chave: 'calc-resultado', rotulo: 'o resultado da conta', lugar: 'calc-resultado' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'na linha do custo de criar a obra ([data-calc-custo])', chave: 'tijolos', rotulo: 'os Tijolos do app' },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'no caminho "Só uma área", na escolha da área ("Qual área?", [data-calc-subtipo-caixa])', chave: 'calc-so-uma-area', rotulo: 'calcular só uma área', lugar: 'calc-so-uma-area', depoisDaJuncao: true },
  { tela: 'js/telas/inicio/calculadora.js', rota: 'inicio', onde: 'no caminho "Só uma área", em "A casa que já existe (opcional)" (fica fora da conta)', chave: 'calc-casa-existente', rotulo: 'a casa que já existe', lugar: 'calc-casa-existente', depoisDaJuncao: true },

  // Criar obra e a conferência das medidas (js/telas/obra.js, js/telas/obra/medidas.js).
  // Conferência de 07/12/2026: a frase e o select "Tipo de obra" têm o assunto próprio (o de calc-tipo fala dos botões
  // da calculadora, que não existem nesta tela); a nota "Não entendi" leva a calcular só o pedaço.
  { tela: 'js/telas/obra.js', rota: 'nova-obra', onde: 'na linha do rótulo "Conte em uma frase o que você vai construir" (form[data-acao=frase])', chave: 'frase-da-obra', rotulo: 'o que escrever na frase' },
  { tela: 'js/telas/obra.js', rota: 'nova-obra', onde: 'na linha do rótulo "Tipo de obra" (label[for=tipo-da-obra])', chave: 'frase-da-obra', rotulo: 'o tipo de obra' },
  { tela: 'js/telas/obra.js', rota: 'nova-obra', onde: 'ao lado da nota "Não entendi: ..." ([data-nao-entendido])', chave: 'calc-so-uma-area', rotulo: 'calcular só esse pedaço' },
  { tela: 'js/telas/obra/medidas.js', rota: 'nova-obra', onde: 'no rótulo "Padrão de acabamento" (campoDoModelo, campo padrao)', chave: 'calc-padrao', rotulo: 'o padrão de acabamento' },
  { tela: 'js/telas/obra/medidas.js', rota: 'nova-obra', onde: 'no rótulo "Altura das paredes" (campoDoModelo, campo peDireito)', chave: 'medir-parede', rotulo: 'medir a parede' },
  { tela: 'js/telas/obra/medidas.js', rota: 'nova-obra', onde: 'no rótulo "Altura do muro" (campoDoModelo, campo altura)', chave: 'medir-parede', rotulo: 'medir a altura' },
  { tela: 'js/telas/obra/medidas.js', rota: 'nova-obra', onde: 'na legenda Terreno (fieldset[data-bloco=terreno] legend) e na pergunta "terreno ou construção" ([data-duvida-de-medida])', chave: 'calc-terreno', rotulo: 'o terreno' },
  { tela: 'js/telas/obra/medidas.js', rota: 'nova-obra', onde: 'na legenda Construção (fieldset[data-bloco=construcao] legend)', chave: 'calc-medidas', rotulo: 'as medidas da construção' },
  { tela: 'js/telas/obra/medidas.js', rota: 'nova-obra', onde: 'na legenda Cômodos (fieldset[data-bloco=comodos] legend)', chave: 'calc-comodos', rotulo: 'os cômodos' },
  { tela: 'js/telas/obra.js', rota: 'nova-obra', onde: 'no bloco Área de lazer ([data-lazer-da-calculadora] h3)', chave: 'calc-lazer', rotulo: 'a área de lazer' },
  { tela: 'js/telas/obra.js', rota: 'nova-obra', onde: 'no cartão "Montar a estimativa" (custo em Tijolos do app)', chave: 'tijolos', rotulo: 'os Tijolos do app' },
  { tela: 'js/telas/obra.js', rota: 'nova-obra', onde: 'na nota "Estimativa não é projeto"', chave: 'orcamento-previo', rotulo: 'o orçamento prévio' },
  { tela: 'js/telas/obra/orcamento.js', rota: 'obra-<obra>-orcamento', onde: 'no topo da seção Por etapa / Por local / Revisões (no lado do secao(), depois do selo de exemplo)', chave: 'orcamento-previo', rotulo: 'o orçamento prévio', lugar: 'orcamento' },

  // Compras (js/telas/compras/*).
  { tela: 'js/telas/compras/pedidos.js', rota: 'obra-<obra>-compras', onde: 'na seção "Pedidos em aberto", que aparece sempre (secao(..., lado))', chave: 'compras', rotulo: 'compras e cotação', lugar: 'compras' },
  { tela: 'js/telas/compras/pedidos.js', rota: 'obra-<obra>-pedir', onde: 'no cartão "Fale ou escreva o pedido" (form[data-acao=por-texto])', chave: 'compras', rotulo: 'pedir material', lugar: 'pedir' },
  { tela: 'js/telas/compras/compra.js', rota: 'obra-<obra>-comprei', onde: 'na linha do primeiro rótulo do formulário da compra (Loja ou Nome da loja; com a loja fixa, numa linha só do botão) (form[data-acao=registrar-compra])', chave: 'compras', rotulo: 'lançar a compra', lugar: 'comprei' },
  { tela: 'js/telas/compras/cotacao.js', rota: 'obra-<obra>-cotacao-<cotacao>', onde: 'na seção Lojas, que aparece sempre (secao(\'Lojas\', ..., lado)); a seção Propostas só existe depois da primeira resposta', chave: 'compras', rotulo: 'a cotação e as propostas' },
  { tela: 'js/telas/compras/lojas.js', rota: 'obra-<obra>-lojas', onde: 'na fila de botões do alto, depois de "Buscar fornecedor" (.acoes-lado)', chave: 'preco-origem', rotulo: 'de onde vem o preço', lugar: 'lojas' },
  { tela: 'js/telas/fiscal/material.js', rota: 'obra-<obra>-material-do-mes', onde: 'no topo da tela Material do mês, na linha "Notas, folha e pendências do mês"', chave: 'material-do-mes', rotulo: 'o material do mês', lugar: 'material-do-mes' },

  // Tijolos do app (js/telas/tijolos.js).
  { tela: 'js/telas/tijolos.js', rota: 'tijolos', onde: 'na seção "Quanto custa cada ação" (secao(..., lado))', chave: 'tijolos', rotulo: 'os Tijolos do app', lugar: 'tijolos' },
  { tela: 'js/telas/tijolos.js', rota: 'tijolos-planos', onde: 'na seção "Uso justo" (secao(..., lado)); "O que entra no plano" fica no resumo do pedido', chave: 'tijolos', rotulo: 'os planos', lugar: 'tijolos-planos' },
  { tela: 'js/telas/tijolos.js', rota: 'tijolos-comprar', onde: 'na linha do alto "Escolha quantos Tijolos do app você quer" (a seção dos avulsos some quando não há pacote)', chave: 'tijolos', rotulo: 'comprar Tijolos do app', lugar: 'tijolos-comprar' },

  // Fotos (js/telas/fotos*.js).
  { tela: 'js/telas/fotos/inicio.js', rota: 'obra-<obra>-fotos', onde: 'no cartão "Fotos da obra", na linha que explica a tela', chave: 'fotos', rotulo: 'as fotos da obra', lugar: 'fotos' },
  { tela: 'js/telas/fotos/sequencia.js', rota: 'obra-<obra>-fotografar', onde: 'na linha do alto, ao lado de "Parar" (.fotos-seq-topo), em todos os passos; na confirmação da foto, sobre quanto a etapa andou (o "Confirmar" precisa caber acima da barra de baixo)', chave: 'fotos', rotulo: 'quanto a etapa andou', lugar: 'fotografar' },
  { tela: 'js/telas/fotos/medicoes.js', rota: 'obra-<obra>-medicoes', onde: 'no rótulo "Percentual medido (%)" (form[data-acao=confirmar-medicao])', chave: 'fotos', rotulo: 'a medição', lugar: 'medicoes' },
  { tela: 'js/telas/fotos/embutidos.js', rota: 'obra-<obra>-embutidos', onde: 'na nota "Memória da casa" do alto da tela Canos e fios (sem foto ainda, numa linha só do botão, antes do vazio)', chave: 'fotos', rotulo: 'as fotos de canos e fios', lugar: 'embutidos' },

  // Medir pela foto (js/telas/fotos/medir.js, rota medir): ligado na junção do MVP, etapa B. Medir o terreno e a área
  // de lazer não têm botão próprio nesta tela (ela mede distância e área, sem escolher o lugar): chegam pelos assuntos
  // ligados de "Medir com a trena" e de "Só a área de lazer".
  { tela: 'js/telas/fotos/medir.js', rota: 'medir', onde: 'no título "Como fotografar" da tela inicial', chave: 'medir-foto', rotulo: 'medir pela foto', lugar: 'medir', depoisDaJuncao: true },
  { tela: 'js/telas/fotos/medir.js', rota: 'medir', onde: 'no passo "O que você quer medir?" (o título do passo)', chave: 'medir-parede', rotulo: 'medir a parede', depoisDaJuncao: true },
  { tela: 'js/telas/fotos/medir.js', rota: 'medir', onde: 'no passo "O que você quer medir?", na linha "Meça na parede ou no chão"', chave: 'medir-piso', rotulo: 'medir o piso', depoisDaJuncao: true },
  { tela: 'js/telas/fotos/medir.js', rota: 'medir', onde: 'ao lado do aviso de que a medida pela foto é aproximada ([data-aviso-aproximada])', chave: 'medir-trena', rotulo: 'medir com a trena', depoisDaJuncao: true },

  // Fechar a semana (js/telas/fechamento*.js).
  { tela: 'js/telas/fechamento/lista.js', rota: 'obra-<obra>-fechamento', onde: 'na seção "O que falta" (ou "Para a semana seguinte") (secao(..., lado), depois do selo de exemplo)', chave: 'fechamento', rotulo: 'fechar a semana', lugar: 'fechamento' },
  { tela: 'js/telas/fechamento/dia.js', rota: 'obra-<obra>-fechamento-dia', onde: 'no rótulo "Dia da semana" (form[data-acao=salvar-dia])', chave: 'fechamento', rotulo: 'o dia do fechamento', lugar: 'fechamento-dia' },
].map((l) => Object.freeze(l)));
