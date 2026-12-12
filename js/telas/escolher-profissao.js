// Escolher a profissão na lista grande (dados/profissoes.json): busca enquanto escreve (2 letras; pelo nome e pelos
// outros jeitos de dizer, sem acento), os grupos fechados quando o campo está vazio e "Outra: escrever a minha".
// Usado em Meu perfil (o ofício), no convite da obra ("Outra profissão") e, pelos pedaços (htmlDosGrupos e
// filtrarGrupos), no cadastro de profissional.
// Não depende de obra. A lista é lida só quando a tela pede (rede.listaDeProfissoes), uma vez.
// Texto de fora (o que a pessoa escreve) entra sempre como texto: html`` escapa e o resto usa textContent.

import { html } from '../ui.js';
import {
  MINIMO_DA_BUSCA, TAMANHO_DA_OUTRA, buscarProfissoes, gruposDoCatalogo, listaDoCatalogo, paraComparar,
} from '../nucleo/profissoes.js';

/** O valor da opção "Outra: escrever a minha" (nenhum id da lista começa com "_"). */
export const VALOR_DA_OUTRA = '_outra';

let contador = 0;

/**
 * Os grupos da lista, cada um num bloco que abre e fecha (aberto quando tem profissão escolhida). Cada profissão é
 * uma caixa (checkbox, várias) ou uma bolinha (radio, uma só) com `data-profissao="<id>"`.
 * @param {object|object[]} profissoes
 * @param {{tipo?: 'checkbox'|'radio', nome: string|((p: object) => string), escolhidas?: string[]}} o nome: o name
 *   do campo (radio: um nome só, valor = id; checkbox: um nome por profissão)
 */
export function htmlDosGrupos(profissoes, { tipo = 'radio', nome, escolhidas = [] } = {}) {
  const marcadas = new Set(escolhidas);
  const nomeDe = (p) => (typeof nome === 'function' ? nome(p) : nome);
  return html`<div class="escprof-grupos" data-escprof-grupos>${gruposDoCatalogo(profissoes).map((g) => {
    const aberto = g.profissoes.some((p) => marcadas.has(p.id));
    return html`<details class="recolhe escprof-grupo" data-grupo="${g.nome}"${g.daObra ? html` data-da-obra` : ''}${aberto ? html` open` : ''}>
      <summary><span>${g.nome} <span class="mudo pequeno">(${g.profissoes.length})</span></span></summary>
      <div class="escprof-opcoes">${g.profissoes.map((p) => html`<label class="campo campo-marca escprof-opcao" data-profissao="${p.id}"><input type="${tipo}" name="${nomeDe(p)}"${tipo === 'radio' ? html` value="${p.id}"` : ''}${marcadas.has(p.id) ? html` checked` : ''}><span>${p.nome}</span></label>`)}</div>
    </details>`;
  })}</div>`;
}

/**
 * Mostra só as profissões que servem para o texto (menos de 2 letras: todas, nos grupos fechados, menos os que têm
 * escolhida). As marcadas ficam sempre à vista. Os grupos com achada abrem; os sem achada somem.
 * @param {Element} raiz onde estão os grupos
 * @param {object|object[]} profissoes
 * @param {string} texto
 * @param {{mais?: string[]}} [o] mais: ids achados por outro caminho (a frase falada, por exemplo)
 * @returns {{buscando: boolean, achadas: number}}
 */
export function filtrarGrupos(raiz, profissoes, texto, { mais = [] } = {}) {
  const buscando = paraComparar(texto).replace(/ /g, '').length >= MINIMO_DA_BUSCA;
  const achadas = buscando ? new Set([...buscarProfissoes(texto, profissoes, { maximo: listaDoCatalogo(profissoes).length }).map((p) => p.id), ...mais]) : null;
  let quantas = 0;
  for (const el of raiz.querySelectorAll('[data-profissao]')) {
    const entrada = el.querySelector('input');
    const marcada = Boolean(entrada && entrada.checked);
    const mostra = !buscando || marcada || achadas.has(el.dataset.profissao);
    el.hidden = !mostra;
    if (buscando && achadas.has(el.dataset.profissao)) quantas += 1;
  }
  for (const g of raiz.querySelectorAll('details[data-grupo]')) {
    const visiveis = [...g.querySelectorAll('[data-profissao]')].filter((x) => !x.hidden);
    g.hidden = buscando && !visiveis.length;
    if (buscando) g.open = visiveis.length > 0;
    else g.open = visiveis.some((x) => x.querySelector('input:checked'));
  }
  return { buscando, achadas: quantas };
}

/**
 * O seletor inteiro de UMA profissão: a busca, os grupos e "Outra: escrever a minha" (campo de até 60 letras).
 * Lê no formulário: `<nome>` (o id escolhido, ou VALOR_DA_OUTRA) e `<nome>Outra` (o texto escrito).
 * @param {object|object[]} profissoes
 * @param {{nome?: string, rotulo?: string, escolhida?: string|null, outra?: string, exemplo?: string}} [o]
 *   escolhida: o id já escolhido; outra: o texto já escrito (abre com "Outra" marcada quando não há id)
 */
export function seletorDeProfissao(profissoes, o = {}) {
  contador += 1;
  const id = `escprof-${contador}`;
  const nome = o.nome || 'profissao';
  const ids = new Set(listaDoCatalogo(profissoes).map((p) => p.id));
  const escolhida = typeof o.escolhida === 'string' && ids.has(o.escolhida) ? o.escolhida : null;
  const outra = typeof o.outra === 'string' ? o.outra.slice(0, TAMANHO_DA_OUTRA) : '';
  const comOutra = !escolhida && Boolean(outra);
  return html`<div class="escprof pilha-p" data-escprof="${nome}">
    <div class="campo">
      <label class="campo-rotulo" for="${id}-busca">${o.rotulo || 'Procure a profissão'}</label>
      <input class="entrada" id="${id}-busca" type="search" data-escprof-busca autocomplete="off" enterkeyhint="search" maxlength="60" placeholder="${o.exemplo || 'Escreva 2 letras. Ex.: pedreiro, diarista'}" aria-describedby="${id}-dica">
    </div>
    <p class="mudo pequeno" id="${id}-dica" data-escprof-dica role="status" aria-live="polite">Escreva 2 letras para procurar ou abra um grupo.</p>
    ${htmlDosGrupos(profissoes, { tipo: 'radio', nome, escolhidas: escolhida ? [escolhida] : [] })}
    <div class="escprof-outra pilha-p">
      <label class="campo campo-marca escprof-opcao" data-escprof-outra><input type="radio" name="${nome}" value="${VALOR_DA_OUTRA}"${comOutra ? html` checked` : ''}><span>Outra: escrever a minha</span></label>
      <div class="campo" data-escprof-outra-campo${comOutra ? '' : html` hidden`}>
        <label class="campo-rotulo" for="${id}-outra">Sua profissão</label>
        <input class="entrada" id="${id}-outra" type="text" name="${nome}Outra" value="${outra}" maxlength="${TAMANHO_DA_OUTRA}" autocomplete="off" placeholder="Ex.: restaurador de vitrais">
        <p class="campo-dica">Até ${TAMANHO_DA_OUTRA} letras.</p>
      </div>
    </div>
  </div>`;
}

/**
 * Liga a busca e "Outra" de um seletorDeProfissao já na tela. Devolve a função que solta os ouvintes.
 * @param {Element} raiz o elemento [data-escprof] (ou um que o contenha)
 * @param {object|object[]} profissoes
 * @param {{aoMudar?: (escolha: {profissao: string|null, outra: string}) => void}} [o]
 * @returns {() => void}
 */
export function ligarSeletor(raiz, profissoes, o = {}) {
  const caixa = raiz.matches && raiz.matches('[data-escprof]') ? raiz : raiz.querySelector('[data-escprof]');
  if (!caixa) return () => {};
  const nome = caixa.dataset.escprof;
  const busca = caixa.querySelector('[data-escprof-busca]');
  const dica = caixa.querySelector('[data-escprof-dica]');
  const campoOutra = caixa.querySelector('[data-escprof-outra-campo]');
  const textoOutra = campoOutra ? campoOutra.querySelector('input') : null;
  const soltar = [];
  const ouvir = (el, evento, fn) => {
    if (!el) return;
    el.addEventListener(evento, fn);
    soltar.push(() => el.removeEventListener(evento, fn));
  };
  const escolha = () => {
    const marcada = caixa.querySelector(`input[type="radio"][name="${CSS.escape(nome)}"]:checked`);
    const valor = marcada ? marcada.value : '';
    return { profissao: valor && valor !== VALOR_DA_OUTRA ? valor : null, outra: valor === VALOR_DA_OUTRA && textoOutra ? textoOutra.value : '' };
  };
  const filtrar = () => {
    const r = filtrarGrupos(caixa, profissoes, busca ? busca.value : '');
    if (!dica) return;
    if (!r.buscando) dica.textContent = 'Escreva 2 letras para procurar ou abra um grupo.';
    else if (!r.achadas) dica.textContent = 'Nada com esse nome. Escolha "Outra: escrever a minha".';
    else dica.textContent = r.achadas === 1 ? '1 profissão achada.' : `${r.achadas} profissões achadas.`;
  };
  ouvir(busca, 'input', filtrar);
  // Enter na busca não envia o formulário.
  ouvir(busca, 'keydown', (e) => { if (e.key === 'Enter') e.preventDefault(); });
  ouvir(caixa, 'change', (e) => {
    if (!(e.target instanceof HTMLInputElement) || e.target.type !== 'radio') return;
    const outra = e.target.value === VALOR_DA_OUTRA;
    if (campoOutra) campoOutra.hidden = !outra;
    if (outra && textoOutra) {
      // O que a pessoa procurou e não achou já vem escrito.
      if (!textoOutra.value.trim() && busca && busca.value.trim()) textoOutra.value = busca.value.replace(/\s+/g, ' ').trim().slice(0, TAMANHO_DA_OUTRA);
      textoOutra.focus();
    }
    if (typeof o.aoMudar === 'function') o.aoMudar(escolha());
  });
  ouvir(textoOutra, 'input', () => { if (typeof o.aoMudar === 'function') o.aoMudar(escolha()); });
  filtrar();
  return () => soltar.forEach((f) => f());
}
