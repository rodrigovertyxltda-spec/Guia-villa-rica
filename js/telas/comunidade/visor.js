// Comunidade, Interage leve: a mídia em tela cheia (foto ou vídeo), passando de lado com o dedo. Abre por cima da
// tela, fecha no X, no "Voltar" do celular (Esc) ou deslizando para baixo. Vídeo toca sem som; um toque liga o som.
// Usado no cartão (as fotos de uma publicação) e no perfil (a grade inteira: passa de uma publicação para a outra).

import * as ui from '../../ui.js';
import { t } from './textos.js';
import { ic, ehVideo, porVideo, duracaoCurta } from './leve.js';
import { fotoDoServidor, carregarFotos } from './cartao.js';

const { html } = ui;

/**
 * @param {{id: string, video?: object|null, alt?: string, publicacao?: string, legenda?: string, exemplo?: boolean}[]} itens
 * @param {number} [inicio] o item que abre primeiro
 */
export function abrirVisor(itens, inicio = 0) {
  const lista = (Array.isArray(itens) ? itens : []).filter((x) => x && typeof x.id === 'string');
  if (!lista.length) return;
  const antes = document.activeElement;
  const caixa = document.createElement('div');
  caixa.className = 'leve-visor';
  caixa.setAttribute('role', 'dialog');
  caixa.setAttribute('aria-modal', 'true');
  caixa.setAttribute('aria-label', t('pub.fotoDe', { n: inicio + 1, total: lista.length }));
  caixa.dataset.leveVisor = '';
  caixa.innerHTML = String(html`<div class="leve-visor-trilho" data-leve-trilho>${lista.map((x, i) => html`<figure class="leve-visor-item" data-n="${i}">
      <div class="leve-visor-midia" data-leve-midia-visor="${x.id}">${ehVideo(x) ? '' : fotoDoServidor(x.id, { tamanho: 'grande', alt: x.alt || '' })}</div>
      ${x.legenda || x.publicacao ? html`<figcaption class="leve-visor-legenda">${x.exemplo ? ui.selo('exemplo', t('comum.exemplo')) : ''}${x.legenda ? html`<span>${x.legenda}</span>` : ''}${x.publicacao ? html`<a href="#comunidade-publicacao-${x.publicacao}" data-leve-abrir-pub>${t('pub.abrir')}</a>` : ''}</figcaption>` : ''}
      ${ehVideo(x) ? html`<span class="leve-visor-duracao" aria-hidden="true">${duracaoCurta(x.video.duracao)}</span>` : ''}
    </figure>`)}</div>
    <p class="leve-visor-conta" aria-hidden="true" data-leve-conta>${lista.length > 1 ? `${inicio + 1}/${lista.length}` : ''}</p>
    <button class="leve-visor-fechar" type="button" aria-label="${t('leve.fechar')}" data-leve-fechar>${ic('fechar')}</button>`);
  document.body.append(caixa);
  document.documentElement.classList.add('leve-sem-rolar');
  const trilho = caixa.querySelector('[data-leve-trilho]');
  const conta = caixa.querySelector('[data-leve-conta]');
  carregarFotos(caixa);
  const tocando = new Map();

  const atual = () => Math.max(0, Math.min(lista.length - 1, Math.round(trilho.scrollLeft / (trilho.clientWidth || 1))));
  const acenderVideo = async (n) => {
    for (const [i, v] of tocando) if (i !== n && v && typeof v.pause === 'function') v.pause();
    const x = lista[n];
    if (!ehVideo(x)) return;
    if (tocando.has(n)) {
      const v = tocando.get(n);
      if (v && typeof v.play === 'function') v.play().catch(() => {});
      return;
    }
    tocando.set(n, null);
    const lugar = caixa.querySelector(`[data-n="${n}"] [data-leve-midia-visor]`);
    const v = await porVideo(lugar, x.id, { alt: x.alt || t('leve.video') });
    tocando.set(n, v);
  };
  trilho.scrollLeft = inicio * (trilho.clientWidth || 0);
  acenderVideo(inicio);
  let vez = null;
  trilho.addEventListener('scroll', () => {
    clearTimeout(vez);
    vez = setTimeout(() => {
      const n = atual();
      if (conta && lista.length > 1) conta.textContent = `${n + 1}/${lista.length}`;
      caixa.setAttribute('aria-label', t('pub.fotoDe', { n: n + 1, total: lista.length }));
      acenderVideo(n);
    }, 120);
  }, { passive: true });

  const fechar = () => {
    for (const v of tocando.values()) if (v && typeof v.pause === 'function') v.pause();
    document.removeEventListener('keydown', tecla);
    window.removeEventListener('hashchange', fechar);
    document.documentElement.classList.remove('leve-sem-rolar');
    caixa.remove();
    if (antes && typeof antes.focus === 'function') antes.focus({ preventScroll: true });
  };
  const tecla = (e) => {
    if (e.key === 'Escape') fechar();
    else if (e.key === 'ArrowRight') trilho.scrollBy({ left: trilho.clientWidth, behavior: 'smooth' });
    else if (e.key === 'ArrowLeft') trilho.scrollBy({ left: -trilho.clientWidth, behavior: 'smooth' });
  };
  document.addEventListener('keydown', tecla);
  window.addEventListener('hashchange', fechar);
  caixa.addEventListener('click', (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;
    if (el.closest('[data-leve-fechar]')) {
      fechar();
      return;
    }
    const v = el.closest('.leve-visor-midia') && el.closest('.leve-visor-midia').querySelector('video');
    if (v) {
      v.muted = !v.muted;
      if (v.paused) v.play().catch(() => {});
    }
  });
  // Deslizar para baixo fecha.
  let y0 = null;
  caixa.addEventListener('touchstart', (e) => { y0 = e.touches[0] ? e.touches[0].clientY : null; }, { passive: true });
  caixa.addEventListener('touchend', (e) => {
    const y1 = e.changedTouches[0] ? e.changedTouches[0].clientY : null;
    if (y0 !== null && y1 !== null && y1 - y0 > 120) fechar();
    y0 = null;
  }, { passive: true });
  const botao = caixa.querySelector('[data-leve-fechar]');
  if (botao) botao.focus({ preventScroll: true });
}
