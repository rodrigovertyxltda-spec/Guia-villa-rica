// Pedido organizado: depois de ler o pedido falado, escrito ou a foto da lista, cada item vira uma linha que a
// pessoa confere e acerta antes de mandar: nome (casado com a lista da obra, ou "fora da lista da obra"), quantidade,
// unidade, botão de tirar a linha e "Adicionar item". Nada é gravado aqui: quem grava é o "Mandar pedido".
//
// Também a leitura pela IA (só quando a IA está ligada): o texto vai limpo de dado de pessoa, a resposta é conferida
// campo por campo (texto.js) e as linhas entram com a marca "lido pela IA, confira". Sem IA, ou quando ela não
// consegue, vale o leitor por regras, com a linha "Lido pelas regras do app.".

import { figuraDoMaterial } from '../../figura-do-material.js';
import * as ia from '../../servicos/ia.js';
import * as tempo from '../../tempo.js';
import { ehDia, somarDias } from '../../nucleo/datas.js';
import { html, botao, etiqueta, selo } from '../../ui.js';
import { pensandoEm } from '../ia-selo.js';
import { lerQuantidade, formatarQuantidade } from '../../nucleo/dinheiro.js';
import {
  religarLinha, unidadeConhecida, limparParaIA, nomesDaLista, validarLinhasDaIA, UNIDADES_DA_TELA, NOME_MAXIMO,
  QUANTIDADE_MAXIMA, LINHAS_MAXIMAS,
} from './texto.js';

/** Linha de leitura embaixo do campo (uma linha curta). */
export const LEITURA = Object.freeze({
  regras: 'Lido pelas regras do app.',
  ia: 'Lido pela IA, confira cada linha antes de mandar.',
  pensando: 'Pensando...',
});

/** A linha ao lado do "Parar" enquanto a IA lê (o "Pensando..." fica na linha da leitura). */
const TEXTO_LENDO = 'A IA está lendo.';


// ───────────────────────── as linhas na tela ─────────────────────────

function quantidadeNaTela(q) {
  return typeof q === 'number' && Number.isFinite(q) ? formatarQuantidade(q, 3) : '';
}

function marcas(l) {
  const lista = [];
  if (l.foraDaLista) lista.push(etiqueta('fora da lista da obra', 'alerta'));
  else lista.push(etiqueta('da lista da obra', 'ok'));
  if (l.lidoPelaIA) lista.push(html`<span data-lido-pela-ia>${etiqueta('lido pela IA, confira', 'alerta')}</span>`);
  // Nome achado no catálogo de materiais com pouca certeza (js/telas/compras/texto.js): a pessoa confere.
  else if (l.confira) lista.push(html`<span data-confira-o-nome>${etiqueta('confira o nome', 'alerta')}</span>`);
  if (l.lidoPelaIA && l.iaSimulada) lista.push(selo('simulacao'));
  // Sem quantidade (a pessoa disse só a medida, ou a IA não achou o número no texto): a pessoa escreve.
  if (typeof l.quantidade !== 'number') lista.push(html`<span data-falta-quantidade>${etiqueta('escreva a quantidade', 'alerta')}</span>`);
  const dica = l.parecido && l.unidadeDaLista
    ? html`<p class="mudo pequeno" data-parecido>Na lista da obra: ${l.parecido}, em ${l.unidadeDaLista}. Para ligar a linha ao item, use ${l.unidadeDaLista}.</p>`
    : '';
  return html`<span class="selos">${lista}</span>${dica}`;
}

function linhaOrganizada(l, i) {
  const nome = l.foraDaLista
    ? html`<label class="compras-org-nome"><span class="so-leitor">${`Nome do item ${i + 1}`}</span><input class="entrada" type="text" name="${`n-${i}`}" value="${l.descricao || ''}" maxlength="${NOME_MAXIMO}" placeholder="Nome do item" autocomplete="off" data-mudou="mudou-linha" data-i="${i}" data-campo="nome"></label>`
    : html`<strong class="compras-org-titulo" data-nome>${l.descricao || l.codigo || 'item'}</strong>`;
  return html`<li class="compras-linha compras-org" data-i="${i}" data-fora="${l.foraDaLista ? 'sim' : 'nao'}" data-ia="${l.lidoPelaIA ? 'sim' : 'nao'}">
    <div class="compras-org-topo">${figuraDoMaterial(l)}${nome}</div>
    <div class="compras-org-marcas" data-marcas>${marcas(l)}</div>
    <div class="compras-org-campos">
      <label class="compras-org-campo"><span>Quantidade</span><input class="entrada" type="text" name="${`q-${i}`}" inputmode="decimal" value="${quantidadeNaTela(l.quantidade)}" autocomplete="off" data-mudou="mudou-linha" data-i="${i}" data-campo="quantidade"></label>
      <label class="compras-org-campo"><span>Unidade</span><input class="entrada" type="text" name="${`u-${i}`}" list="unidades-do-pedido" value="${l.unidade || ''}" maxlength="12" autocomplete="off" data-mudou="mudou-linha" data-i="${i}" data-campo="unidade"></label>
      ${botao({ rotulo: 'Tirar', acao: 'tirar-linha', tipo: 'texto', dados: { i } })}
    </div>
  </li>`;
}

/**
 * As linhas do pedido organizado (ou o aviso de pedido vazio). As linhas ficam em ul[data-linhas], uma li por item.
 * @param {object[]} linhas
 * @param {{vazio?: string}} [o]
 */
export function linhasOrganizadas(linhas, o = {}) {
  if (!linhas.length) return html`<p class="mudo" data-sem-linhas>${o.vazio || 'Nenhum item ainda. Fale, escreva, escolha da lista ou anexe a foto da lista.'}</p>`;
  return html`<ul class="compras-linhas compras-organizado" data-linhas>${linhas.map((l, i) => linhaOrganizada(l, i))}</ul>`;
}

/** A lista de unidades para o campo "Unidade" (uma vez na tela). */
export function listaDeUnidades() {
  return html`<datalist id="unidades-do-pedido">${UNIDADES_DA_TELA.map((u) => html`<option value="${u}"></option>`)}</datalist>`;
}

/**
 * Lê da tela o que a pessoa escreveu nas linhas (quantidade, unidade e nome das linhas fora da lista) e liga de novo
 * à lista da obra. Linha nova vazia (sem nome e sem quantidade) sai. Não grava nada.
 * @param {HTMLElement} raiz onde estão as linhas
 * @param {object[]} linhas a lista do rascunho (muda aqui)
 * @param {object[]} itens itens da obra
 * @returns {{ok: boolean, erro?: string, linha?: number}}
 */
export function conferirLinhas(raiz, linhas, itens) {
  const lugar = raiz && raiz.querySelector('[data-linhas]');
  if (lugar) {
    for (const li of lugar.querySelectorAll(':scope > li[data-i]')) {
      const i = Number(li.dataset.i);
      if (!linhas[i]) continue;
      const q = li.querySelector('[data-campo=quantidade]');
      const u = li.querySelector('[data-campo=unidade]');
      const n = li.querySelector('[data-campo=nome]');
      const nova = { ...linhas[i] };
      if (q) nova.quantidade = lerQuantidade(q.value.trim());
      if (u) nova.unidade = unidadeConhecida(u.value) || u.value.trim().slice(0, 12);
      if (n) nova.descricao = n.value.replace(/\s+/g, ' ').trim().slice(0, NOME_MAXIMO);
      linhas[i] = religarLinha(nova, itens);
    }
  }
  for (let i = linhas.length - 1; i >= 0; i -= 1) {
    const l = linhas[i];
    if (l.nova && !String(l.descricao || '').trim() && (l.quantidade === null || l.quantidade === undefined)) linhas.splice(i, 1);
  }
  for (const [i, l] of linhas.entries()) {
    if (!String(l.descricao || l.codigo || '').trim()) return { ok: false, linha: i, erro: `Escreva o nome do item da linha ${i + 1}.` };
    const q = l.quantidade;
    if (typeof q !== 'number' || !Number.isFinite(q) || q <= 0 || q > QUANTIDADE_MAXIMA) return { ok: false, linha: i, erro: `Confira a quantidade da linha ${i + 1}.` };
  }
  return { ok: true };
}

/**
 * Ações das linhas (tirar, adicionar, mudar um campo), para ligar na tela com ctx.acoes.
 * @param {{linhas: () => object[], itens: object[], desenhar: () => void, raiz: () => HTMLElement}} o
 */
export function acoesDasLinhas(o) {
  return {
    'tirar-linha': (el) => {
      const lista = o.linhas();
      const i = Number(el.dataset.i);
      conferirLinhas(o.raiz(), lista, o.itens);
      if (Number.isInteger(i) && i >= 0 && i < lista.length) lista.splice(i, 1);
      o.desenhar();
    },
    'adicionar-item': () => {
      const lista = o.linhas();
      conferirLinhas(o.raiz(), lista, o.itens);
      if (lista.length >= LINHAS_MAXIMAS) return;
      lista.push({ item: null, codigo: '', descricao: '', unidade: 'un', quantidade: null, foraDaLista: true, nova: true });
      o.desenhar();
      const ultimo = o.raiz().querySelector('[data-linhas] > li:last-child [data-campo=nome]');
      if (ultimo) ultimo.focus();
    },
    'mudou-linha': (el) => {
      const lista = o.linhas();
      const i = Number(el.dataset.i);
      const l = lista[i];
      if (!l) return;
      const campo = el.dataset.campo;
      const nova = { ...l };
      if (campo === 'quantidade') {
        const q = lerQuantidade(el.value.trim());
        nova.quantidade = q;
        const ruim = el.value.trim() !== '' && (q === null || q <= 0 || q > QUANTIDADE_MAXIMA);
        if (ruim) el.setAttribute('aria-invalid', 'true');
        else el.removeAttribute('aria-invalid');
        lista[i] = nova;
        return;
      }
      if (campo === 'unidade') nova.unidade = unidadeConhecida(el.value) || el.value.trim().slice(0, 12);
      if (campo === 'nome') nova.descricao = el.value.replace(/\s+/g, ' ').trim().slice(0, NOME_MAXIMO);
      const ligada = religarLinha(nova, o.itens);
      lista[i] = ligada;
      // Acerta só a linha (sem redesenhar: o cursor pode já estar no campo seguinte).
      const li = el.closest('li[data-i]');
      if (!li) return;
      li.dataset.fora = ligada.foraDaLista ? 'sim' : 'nao';
      const lugar = li.querySelector('[data-marcas]');
      if (lugar) lugar.innerHTML = marcas(ligada).toString();
      const u = li.querySelector('[data-campo=unidade]');
      if (u && u !== document.activeElement) u.value = ligada.unidade || '';
      const n = li.querySelector('[data-campo=nome]');
      if (n && n !== document.activeElement && !ligada.foraDaLista) n.value = ligada.descricao || '';
    },
  };
}

// ───────────────────────── leitura pela IA ─────────────────────────

/**
 * A IA está ligada agora? Só quando o serviço de IA diz que sim (ia.estado()). Sem a função, ou com qualquer erro,
 * não: o app segue pelas regras.
 * @returns {Promise<boolean>}
 */
export async function iaLigada() {
  if (typeof ia.estado !== 'function') return false;
  try {
    const e = await ia.estado();
    if (e === 'ligada' || e === true) return true;
    if (e && typeof e === 'object') return e.ligada === true || e.estado === 'ligada';
  } catch { /* sem IA */ }
  return false;
}

/** O serviço sabe ler a foto da lista (e a IA daqui lê imagem: estado().imagens não é false)? */
export function iaLeFoto() {
  if (typeof ia.lerListaDaFoto !== 'function') return false;
  try {
    const agora = typeof ia.estadoAgora === 'function' ? ia.estadoAgora() : null;
    return !(agora && agora.imagens === false);
  } catch {
    return true;
  }
}

/** O serviço sabe entender o pedido escrito ou falado? */
export function iaEntendePedido() {
  return typeof ia.entenderPedido === 'function';
}

function limparAviso(texto) {
  return typeof texto === 'string' ? texto.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
}

/**
 * Confere a resposta da IA ({ok, linhas, aviso, simulado, dia, urgente}). Só fica o que passa campo por campo:
 * linhas por validarLinhasDaIA; dia só 'AAAA-MM-DD' que existe, de hoje até um ano depois (senão null); urgente só
 * o valor true.
 * @param {unknown} r
 * @param {string} [hoje] dia de hoje (tempo.diaLocal())
 * @returns {{ok: boolean, linhas: Array<{nome: string, quantidade: number, unidade: string}>, aviso: string,
 *   simulado: boolean, dia: string|null, urgente: boolean, cancelado?: true, tentarDepois?: true}}
 *   cancelado: a pessoa parou (a tela não avisa); tentarDepois: falha passageira (a tela mostra "Tentar de novo").
 */
export function conferirRespostaDaIA(r, hoje = '') {
  const nada = { linhas: [], dia: null, urgente: false };
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false, ...nada, aviso: 'A IA não respondeu direito.', simulado: false };
  const aviso = limparAviso(r.aviso);
  const simulado = r.simulado === true;
  // A pessoa tocou "Parar": sem aviso (o contrato do Claude: cancelado não avisa).
  if (r.cancelado === true) return { ok: false, ...nada, aviso: '', simulado, cancelado: true };
  const tentar = r.tentarDepois === true ? { tentarDepois: true } : {};
  if (r.ok !== true) return { ok: false, ...nada, aviso: aviso || 'A IA não conseguiu ler.', simulado, ...tentar };
  const linhas = validarLinhasDaIA(r.linhas);
  if (!linhas.length) return { ok: false, ...nada, aviso: aviso || 'A IA não achou item com quantidade.', simulado };
  const dia = typeof r.dia === 'string' && ehDia(r.dia) && ehDia(hoje) && r.dia >= hoje && r.dia <= somarDias(hoje, 366) ? r.dia : null;
  return { ok: true, linhas, aviso, simulado, dia, urgente: r.urgente === true };
}

/**
 * Chama a IA. O app não tem relógio próprio (o contrato do Claude): enquanto ela pensa, "Pensando..." e, com
 * `o.lugar`, o botão "Parar" aparece ali (js/telas/ia-selo.js); parar cancela a pergunta, sem aviso.
 * @param {(extra: {aoComecar?: Function, aoTerminar?: Function}) => Promise<object>} fn
 * @param {{lugar?: HTMLElement|null, catalogo?: object|null}} [o] catalogo: dados/materiais.json (os nomes vão junto)
 */
async function chamarIA(fn, o = {}) {
  const vez = o.lugar ? pensandoEm(o.lugar, { texto: TEXTO_LENDO }) : null;
  const extra = {
    ...(vez ? { aoComecar: vez.aoComecar, aoTerminar: vez.aoTerminar } : {}),
    // Sinal da tela (ex.: a barra saiu): a pergunta para e a trava "uma por vez" do js/servicos/ia.js solta.
    ...(o.sinal ? { sinal: o.sinal } : {}),
  };
  try {
    const r = await Promise.resolve().then(() => fn(extra));
    return conferirRespostaDaIA(r, tempo.diaLocal());
  } catch {
    return { ok: false, linhas: [], dia: null, urgente: false, aviso: 'Não deu para usar a IA agora.', simulado: false };
  } finally {
    if (vez) vez.aoTerminar();
  }
}

/**
 * O pedido escrito ou falado pela IA. Vai só o texto (sem CPF, telefone, e-mail, Pix e nome de pessoa da obra) e
 * os nomes dos itens da lista.
 * @param {string} texto
 * @param {object[]} itens
 * @param {string[]} [pessoas] nomes da equipe e de quem está na obra, que saem do texto
 * @returns {Promise<{ok: boolean, linhas: object[], aviso: string, simulado: boolean}>}
 */
export function entenderComIA(texto, itens, pessoas = [], o = {}) {
  return chamarIA((extra) => ia.entenderPedido(limparParaIA(texto, pessoas), nomesDaLista(itens, o.catalogo), { pessoas, ...extra }), o);
}

/**
 * A foto da lista pela IA. Vai a foto que a pessoa escolheu e os nomes dos itens da lista.
 * Com `onde.obra`, a leitura passa pela porta dos Tijolos do app (permissoes.lerComIA, ação 'leituraIA'): antes de
 * chamar a IA, confere e pergunta; só gasta quando a IA respondeu (sem IA, ou se ela não conseguiu ler, nada é usado;
 * no plano, sai sem gastar até o uso justo do ciclo). Sem Tijolos do app, a IA não é chamada e a folha de trava abre
 * (a resposta vem com `avisado: true`: quem chama não mostra outro aviso).
 * @param {Blob} arquivo
 * @param {object[]} itens
 * @param {{obra?: string}} [onde]
 * @returns {Promise<{ok: boolean, linhas: object[], aviso: string, simulado: boolean, avisado?: boolean}>}
 */
export async function lerFotoComIA(arquivo, itens, onde = null, o = {}) {
  const ler = () => chamarIA((extra) => ia.lerListaDaFoto(arquivo, nomesDaLista(itens, o.catalogo), extra), o);
  if (!onde || !onde.obra) return ler();
  // A porta é carregada só aqui: as regras desta tela continuam importáveis sem o banco (testes de unidade).
  const { lerComIA } = await import('../../permissoes.js');
  const r = await lerComIA({ obra: onde.obra, motivo: 'Leitura da lista por foto (IA)' }, ler);
  if (!r.ok) return { ok: false, linhas: [], dia: null, urgente: false, aviso: r.motivo === 'cancelado' ? '' : (r.texto || ''), simulado: false, avisado: r.avisado || r.motivo === 'cancelado' };
  return r.resposta;
}
