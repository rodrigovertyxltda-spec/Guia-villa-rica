// Comunidade, Interage leve: "Vídeos de obra" (`comunidade-videos` e `comunidade-videos-<id>`, que começa naquele
// vídeo). Os vídeos em tela cheia, um por vez, rolando para cima. Começa sem som (o botão do som vale para todos); um
// toque pausa ou continua, dois toques admiram. Do lado: Admirar, Comentar, Compartilhar e o menu "⋯" (guardar,
// denunciar, bloquear), o mesmo do cartão. Só toca o vídeo que está na tela.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, voltarNoEspaco } from './casca.js';
import { ic, ehVideo, porVideo, ligarToqueDuplo, estrelaNaMidia, textoDeAdmiraram } from './leve.js';
import { avatarDe, seloDeExemplo, ligarCartoes, fotoDoServidor, carregarFotos, admirarPublicacao, ehMinha, rotuloDeComentar } from './cartao.js';

const { html } = ui;

/** O som fica como a pessoa deixou enquanto o app está aberto (começa sem som). */
let comSom = false;

const comVideo = (p) => p && typeof p.id === 'string' && Array.isArray(p.fotos) && p.fotos.some(ehVideo);

function itemDoVideo(p, eu) {
  const f = p.fotos.find(ehVideo);
  const autor = p.autor && typeof p.autor.id === 'string' ? p.autor : null;
  const curti = Boolean(p.eu && p.eu.curti);
  const minha = ehMinha(p, eu);
  const n = Number.isInteger(p.comentarios) ? p.comentarios : 0;
  const texto = typeof p.texto === 'string' ? p.texto.trim() : '';
  return html`<article class="leve-v-item" data-leve-v="${p.id}" data-esp-pub="${p.id}" aria-label="${t('leve.video')}${autor ? `: ${autor.apelido || ''}` : ''}">
    <div class="leve-v-midia" data-leve-v-tela="${p.id}" data-midia="${f.id}">${fotoDoServidor(f.id, { tamanho: 'grande', alt: f.alt || '', classe: 'leve-v-capa' })}</div>
    <span class="leve-v-pausa" aria-hidden="true">${ic('tocar', { cheio: true })}</span>
    <div class="leve-v-info">
      ${autor ? html`<a class="leve-v-autor" href="#comunidade-perfil-${autor.id}">${avatarDe(autor)}<b>${autor.apelido || ''}</b></a>` : ''}
      ${seloDeExemplo(p)}${p.exemplo ? html`<small class="leve-v-nota">${t('leve.animacaoExemplo')}</small>` : ''}
      ${texto ? html`<p class="leve-v-texto">${texto}</p>` : ''}
    </div>
    <div class="leve-v-lado">
      <button class="leve-v-acao${curti ? ' leve-acao-acesa' : ''}" type="button" data-acao="pub-mandou-bem" data-pub="${p.id}" aria-pressed="${curti ? 'true' : 'false'}"${minha ? ui.cru(' disabled') : ''}>${ic('admirar', { cheio: curti })}<span>${curti ? t('leve.admirado') : t('leve.admirar')}</span></button>
      <small class="leve-v-conta" data-leve-admiraram="${p.id}"${Number.isInteger(p.curtidas) && p.curtidas > 0 ? '' : ui.cru(' hidden')}>${textoDeAdmiraram(p.curtidas)}</small>
      <a class="leve-v-acao" href="#comunidade-publicacao-${p.id}" aria-label="${rotuloDeComentar(n)}">${ic('comentar')}<span>${n ? String(n) : t('leve.comentar')}</span></a>
      <button class="leve-v-acao" type="button" data-acao="pub-compartilhar" data-pub="${p.id}">${ic('compartilhar')}<span>${t('leve.compartilhar')}</span></button>
      <button class="leve-v-acao" type="button" data-acao="pub-menu" data-pub="${p.id}" aria-label="${t('pub.mais')}">${ic('mais')}</button>
    </div>
  </article>`;
}

/** `comunidade-videos` e `comunidade-videos-<id>` */
export async function telaVideos(ctx, inicioId = null) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const eu = estado.perfil ? estado.perfil.id : null;
  let r;
  try {
    r = await porta.videos();
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  const porId = new Map();
  let itens = (Array.isArray(r && r.itens) ? r.itens : []).filter(comVideo);
  let cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
  // Veio de um vídeo do Início ou do perfil: ele primeiro (mesmo que não esteja na primeira página).
  if (inicioId && !itens.some((p) => p.id === inicioId)) {
    try {
      const p = await porta.publicacao(inicioId);
      const pub = p && p.publicacao ? p.publicacao : p;
      if (comVideo(pub)) itens = [pub, ...itens];
    } catch { /* abre a lista normal */ }
  }
  if (inicioId) {
    const i = itens.findIndex((p) => p.id === inicioId);
    if (i > 0) itens = [...itens.slice(i), ...itens.slice(0, i)];
  }
  for (const p of itens) porId.set(p.id, p);

  g.mostrar(html`<section class="leve-videos" data-esp-tela="videos" data-leve-videos>
    <header class="leve-v-topo">
      <button class="leve-botao-icone" type="button" data-acao="videos-voltar" aria-label="${t('comum.voltar')}">${ic('voltar')}</button>
      <h2 class="leve-v-titulo">${t('leve.videosDeObra')}</h2>
      <button class="leve-botao-icone" type="button" data-acao="videos-som" aria-pressed="${comSom ? 'true' : 'false'}" aria-label="${comSom ? t('leve.semSom') : t('leve.som')}" data-leve-som>${ic(comSom ? 'som' : 'mudo')}</button>
    </header>
    ${itens.length
      ? html`<div class="leve-v-trilho" data-leve-v-trilho>${itens.map((p) => itemDoVideo(p, eu))}</div>`
      : html`<div class="leve-v-vazio">${ic('video')}<p>${t('leve.videosVazio')}</p>${ui.botao({ rotulo: t('leve.videosPublicar'), href: '#comunidade-publicar', icone: 'camera' })}</div>`}
  </section>`);
  carregarFotos(ctx.raiz);
  document.documentElement.classList.add('leve-sem-rolar');
  ctx.aoSair(() => document.documentElement.classList.remove('leve-sem-rolar'));

  const trilho = ctx.raiz.querySelector('[data-leve-v-trilho]');
  const videos = new Map();
  const acender = async (item) => {
    const id = item.dataset.leveV;
    for (const [outro, v] of videos) {
      if (outro !== id && v && typeof v.pause === 'function') v.pause();
    }
    if (videos.has(id)) {
      const v = videos.get(id);
      if (v && typeof v.play === 'function') {
        v.muted = !comSom;
        v.play().catch(() => {});
      }
      return;
    }
    videos.set(id, null);
    const lugar = item.querySelector('[data-leve-v-tela]');
    const capa = lugar.innerHTML;
    const v = await porVideo(lugar, lugar.dataset.midia, { alt: t('leve.video') });
    if (!v) {
      lugar.innerHTML = capa;
      carregarFotos(lugar);
      return;
    }
    if (typeof v.play === 'function') {
      v.muted = !comSom;
      v.play().catch(() => {});
    }
    videos.set(id, v);
  };
  if (trilho && typeof IntersectionObserver === 'function') {
    const vigia = new IntersectionObserver((entradas) => {
      for (const e of entradas) if (e.isIntersecting) acender(e.target);
    }, { root: trilho, threshold: 0.65 });
    for (const el of trilho.querySelectorAll('[data-leve-v]')) vigia.observe(el);
    ctx.aoSair(() => {
      vigia.disconnect();
      for (const v of videos.values()) if (v && typeof v.pause === 'function') v.pause();
    });
    // Mais vídeos quando chega perto do fim.
    let pedindo = false;
    trilho.addEventListener('scroll', async () => {
      if (!cursor || pedindo || trilho.scrollTop + trilho.clientHeight * 2 < trilho.scrollHeight) return;
      pedindo = true;
      try {
        const r2 = await porta.videos(cursor);
        cursor = r2 && typeof r2.cursor === 'string' && r2.cursor ? r2.cursor : null;
        const novos = (Array.isArray(r2 && r2.itens) ? r2.itens : []).filter(comVideo).filter((p) => !porId.has(p.id));
        for (const p of novos) porId.set(p.id, p);
        trilho.insertAdjacentHTML('beforeend', novos.map((p) => String(itemDoVideo(p, eu))).join(''));
        for (const p of novos) vigia.observe(trilho.querySelector(`[data-leve-v="${p.id}"]`));
        carregarFotos(trilho);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      } finally {
        pedindo = false;
      }
    }, { passive: true });
  }

  ligarCartoes(ctx, { estado, achar: (id) => porId.get(id) || null, aoBloquear: () => ctx.atualizar() });
  ligarToqueDuplo(ctx.raiz, '[data-leve-v-tela]', {
    simples: (el) => {
      const v = videos.get(el.dataset.leveVTela);
      const item = el.closest('[data-leve-v]');
      if (!v || typeof v.pause !== 'function') return;
      if (v.paused) v.play().catch(() => {});
      else v.pause();
      if (item) item.classList.toggle('leve-v-parado', v.paused);
    },
    duplo: (el) => {
      const p = porId.get(el.dataset.leveVTela);
      if (!p || ehMinha(p, eu)) return;
      estrelaNaMidia(el);
      admirarPublicacao(p, estado, null, { so: true });
    },
  });
  ctx.acoes({
    'videos-voltar': () => voltarNoEspaco(),
    'videos-som': (el) => {
      comSom = !comSom;
      el.setAttribute('aria-pressed', comSom ? 'true' : 'false');
      el.setAttribute('aria-label', comSom ? t('leve.semSom') : t('leve.som'));
      el.innerHTML = String(ic(comSom ? 'som' : 'mudo'));
      for (const v of videos.values()) if (v && 'muted' in v) v.muted = !comSom;
    },
  });
}
