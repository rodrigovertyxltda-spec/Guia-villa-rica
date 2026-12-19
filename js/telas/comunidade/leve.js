// Comunidade, Interage leve (19/12/2026, pedido do dono): o que as telas novas usam em comum. Os ícones de linha fina,
// a mídia (foto ou vídeo) que entra como blob: e toca sem som, o toque duplo que admira, o "Compartilhar" (só o que é
// aberto para todos, sem dado de ninguém no texto), a preparação da foto e do vídeo antes de mandar (foto redesenhada
// sem dados escondidos; vídeo de até 60 segundos com a capa tirada do próprio vídeo) e o atalho "Contatos e orçamentos"
// (só aparece se o app tiver a tela).
// Termos do dono: "Admirar" (a curtida), "Acompanhar" (seguir o trabalho), "Agora na obra" (histórias de 24 horas) e
// "Vídeos de obra" (vídeos em tela cheia). Nada daqui lê ou grava a obra: tudo passa pela porta.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { MAXIMO_DO_VIDEO, DURACAO_MAXIMA_DO_VIDEO } from '../../servicos/comunidade/servidor.js';
import { t } from './textos.js';
import { redesenhar, exportar } from './editor-foto.js';

const { html, cru } = ui;

// ───────────────────────── ícones de linha fina (grade de 24, traço 1,8) ─────────────────────────

const TRACOS = Object.freeze({
  admirar: '<path d="M12 3.2l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.1 6.9 18.9 8 13.2 3.7 9.2l5.8-.7z"/>',
  comentar: '<path d="M4.5 18.6V7a2.5 2.5 0 0 1 2.5-2.5h10A2.5 2.5 0 0 1 19.5 7v6.6a2.5 2.5 0 0 1-2.5 2.5H8.4z"/>',
  compartilhar: '<path d="M12 14.5V3.8M8 7.6l4-3.8 4 3.8"/><path d="M5.5 11.5v6.2A1.8 1.8 0 0 0 7.3 19.5h9.4a1.8 1.8 0 0 0 1.8-1.8v-6.2"/>',
  guardar: '<path d="M6.5 4.5h11v15l-5.5-3.8-5.5 3.8z"/>',
  mais: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  tocar: '<path d="M8 5.5v13l10.5-6.5z"/>',
  pausar: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
  som: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
  mudo: '<path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5"/>',
  novo: '<path d="M12 5v14M5 12h14"/>',
  foto: '<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><circle cx="9" cy="10.5" r="1.6"/><path d="M20.5 15.5l-4.6-4.4-7.4 7.4"/>',
  video: '<rect x="3.5" y="6" width="12.5" height="12" rx="2.5"/><path d="M16 10.5l4.5-2.7v8.4L16 13.5"/>',
  camera: '<path d="M4 8.5A2 2 0 0 1 6 6.5h2l1.5-2h5L16 6.5h2a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="12.5" r="3.4"/>',
  agora: '<circle cx="12" cy="12" r="8.2" stroke-dasharray="3.2 2.2"/><path d="M12 7.8V12l2.8 1.8"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
  voltar: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  avancar: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  lupa: '<circle cx="10.8" cy="10.8" r="6"/><path d="M15.3 15.3l4.5 4.5"/>',
  enviar: '<path d="M4.5 11.6l15-7-5.2 15-2.9-6.2z"/><path d="M11.4 13.4l3.2-3.2"/>',
  grade: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.2"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.2"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.2"/>',
  pessoa: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>',
  contatos: '<rect x="4" y="4.5" width="16" height="15" rx="2.5"/><circle cx="12" cy="10.5" r="2.6"/><path d="M7.8 16.5c.9-1.6 2.3-2.4 4.2-2.4s3.3.8 4.2 2.4"/>',
  inicio: '<path d="M4.5 11L12 4.5l7.5 6.5v8a1 1 0 0 1-1 1h-4v-5h-5v5h-4a1 1 0 0 1-1-1z"/>',
  conversas: '<path d="M4.5 18.6V7a2.5 2.5 0 0 1 2.5-2.5h10A2.5 2.5 0 0 1 19.5 7v6.6a2.5 2.5 0 0 1-2.5 2.5H8.4z"/><path d="M8.5 9.5h7M8.5 12.5h4.5"/>',
  obras: '<path d="M4 19.5h16M6 19.5V11l6-4.5 6 4.5v8.5"/><path d="M10 19.5v-4.5h4v4.5"/>',
  pessoal: '<circle cx="12" cy="12" r="8"/><path d="M8.8 14c.8 1.1 1.9 1.7 3.2 1.7s2.4-.6 3.2-1.7M9.5 9.8h.01M14.5 9.8h.01"/>',
  olho: '<path d="M2.8 12s3.3-6 9.2-6 9.2 6 9.2 6-3.3 6-9.2 6-9.2-6-9.2-6z"/><circle cx="12" cy="12" r="2.6"/>',
});

/** Ícone de linha fina das telas leves (decorativo). `cheio`: o desenho pintado (Admirado, Guardado). */
export function ic(nome, { cheio = false, classe = '' } = {}) {
  const corpo = TRACOS[nome] || TRACOS.mais;
  return cru(`<svg class="icone ic-leve${cheio ? ' ic-leve-cheio' : ''}${classe ? ` ${ui.esc(classe)}` : ''}" data-ic-leve="${nome}" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${corpo}</svg>`);
}

// ───────────────────────── mídia na tela ─────────────────────────

/** A mídia tem vídeo? */
export function ehVideo(f) {
  return Boolean(f && f.video && typeof f.video === 'object');
}

/** "0:08" de segundos. */
export function duracaoCurta(segundos) {
  const s = Math.max(0, Math.round(Number(segundos) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Põe o vídeo (ou a animação de exemplo) dentro de `lugar`, sem som e em laço. Devolve o elemento (vídeo ou imagem).
 * O <video> que não abre a mídia (a animação de exemplo é um desenho) vira <img> do mesmo endereço.
 */
export async function porVideo(lugar, id, { alt = '', autoplay = true, laco = true } = {}) {
  if (!lugar) return null;
  let url;
  try {
    url = await porta.urlDoVideo(id);
  } catch {
    lugar.dataset.levefalhou = 'sim';
    return null;
  }
  if (!lugar.isConnected) return null;
  const video = document.createElement('video');
  video.className = 'leve-video';
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.loop = laco;
  video.preload = 'metadata';
  if (alt) video.setAttribute('aria-label', alt);
  const virarImagem = () => {
    if (!video.isConnected) return;
    const img = document.createElement('img');
    img.className = 'leve-video leve-animacao';
    img.alt = alt;
    img.src = url;
    video.replaceWith(img);
  };
  video.addEventListener('error', virarImagem, { once: true });
  video.src = url;
  lugar.replaceChildren(video);
  if (autoplay) video.play().catch(() => {});
  return video;
}

// ───────────────────────── toque duplo (admirar) ─────────────────────────

const TEMPO_DO_DUPLO = 280;
const duplos = new WeakMap();

/**
 * Toque simples e duplo num mesmo lugar: o simples espera um pouco para ver se vem o segundo.
 * @param {Element} raiz
 * @param {string} seletor os lugares que ouvem
 * @param {{simples?: (el: Element) => void, duplo: (el: Element) => void}} fns
 */
export function ligarToqueDuplo(raiz, seletor, fns) {
  if (!raiz) return;
  if (!duplos.has(raiz)) duplos.set(raiz, new Map());
  const ligados = duplos.get(raiz);
  // A tela pode ser desenhada de novo no mesmo lugar: troca as funções, sem somar ouvintes.
  if (ligados.has(seletor)) {
    ligados.set(seletor, fns);
    return;
  }
  ligados.set(seletor, fns);
  let espera = null;
  let ultimo = null;
  raiz.addEventListener('click', (evento) => {
    const el = evento.target instanceof Element ? evento.target.closest(seletor) : null;
    if (!el || !raiz.contains(el)) return;
    evento.preventDefault();
    const { simples, duplo } = ligados.get(seletor);
    if (espera && ultimo === el) {
      clearTimeout(espera);
      espera = null;
      ultimo = null;
      duplo(el);
      return;
    }
    ultimo = el;
    clearTimeout(espera);
    espera = setTimeout(() => {
      espera = null;
      ultimo = null;
      if (simples) simples(el);
    }, TEMPO_DO_DUPLO);
  });
}

/** A estrela que aparece por cima da mídia ao admirar com o toque duplo. */
export function estrelaNaMidia(el) {
  if (!el) return;
  const s = document.createElement('span');
  s.className = 'leve-estrela';
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = String(ic('admirar', { cheio: true }));
  el.append(s);
  setTimeout(() => s.remove(), 900);
}

/** "3 admiraram" ('' sem número ou zero). */
export function textoDeAdmiraram(n) {
  if (!Number.isInteger(n) || n <= 0) return '';
  return n === 1 ? t('leve.admirouUm') : t('leve.admiraram', { n });
}

// ───────────────────────── compartilhar ─────────────────────────

/**
 * Compartilha uma publicação aberta para todos: só o convite e o endereço (sem apelido, cidade nem nada da pessoa).
 * Usa o compartilhar do celular quando existe; senão copia o endereço.
 */
export async function compartilhar(p) {
  if (!p || typeof p.id !== 'string') return;
  if (p.visibilidade === 'amigos') {
    ui.aviso(t('leve.soPublicas'), { tipo: 'info' });
    return;
  }
  const url = `${location.origin}${location.pathname}#comunidade-publicacao-${p.id}`;
  const texto = t('leve.compartilharTexto');
  try {
    if (typeof navigator.share === 'function') {
      await navigator.share({ title: texto, text: texto, url });
      return;
    }
  } catch (erro) {
    if (erro && erro.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${texto}: ${url}`);
    ui.aviso(t('leve.linkCopiado'), { tipo: 'ok' });
  } catch {
    ui.aviso(url, { tipo: 'info' });
  }
}

// ───────────────────────── preparar a mídia antes de mandar ─────────────────────────

function erro(codigo) {
  return Object.assign(new Error(codigo), { codigo });
}

function abrirVideo(arquivo) {
  return new Promise((resolver, recusar) => {
    const url = URL.createObjectURL(arquivo);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const fim = (fn, x) => {
      v.removeAttribute('src');
      try { v.load(); } catch { /* nada */ }
      URL.revokeObjectURL(url);
      fn(x);
    };
    v.addEventListener('error', () => fim(recusar, erro('video-nao-abre')), { once: true });
    const capa = (duracao) => {
      if (duracao > DURACAO_MAXIMA_DO_VIDEO + 0.5) {
        fim(recusar, erro('video-longo'));
        return;
      }
      v.addEventListener('seeked', () => {
        try {
          const c = document.createElement('canvas');
          c.width = v.videoWidth || 720;
          c.height = v.videoHeight || 1280;
          c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
          fim(resolver, { canvas: c, duracao });
        } catch {
          fim(recusar, erro('video-nao-abre'));
        }
      }, { once: true });
      v.currentTime = Math.min(0.5, duracao / 2);
    };
    v.addEventListener('loadedmetadata', () => {
      const duracao = v.duration;
      if (Number.isFinite(duracao) && duracao > 0) {
        capa(duracao);
        return;
      }
      // Vídeo gravado no próprio navegador (webm) às vezes chega sem duração: pula para o fim para ela aparecer.
      if (duracao !== Infinity) {
        fim(recusar, erro('video-nao-abre'));
        return;
      }
      const desistir = setTimeout(() => fim(recusar, erro('video-nao-abre')), 8000);
      v.addEventListener('seeked', () => {
        clearTimeout(desistir);
        const d = v.duration;
        if (!Number.isFinite(d) || d <= 0) fim(recusar, erro('video-nao-abre'));
        else capa(d);
      }, { once: true });
      v.currentTime = 1e7;
    }, { once: true });
    v.src = url;
  });
}

/**
 * Prepara a foto ou o vídeo escolhido: `{ tipo, grande, mini, largura, altura, video?, duracao?, previa }`.
 * A foto é redesenhada (sem dados escondidos); o vídeo vai como veio, com a capa tirada dele (até 60 s e 40 MB).
 * Falha com `codigo`: 'video-longo', 'video-grande', 'video-nao-abre', 'foto-nao-abre'.
 */
export async function prepararMidia(arquivo) {
  if (!(arquivo instanceof Blob)) throw erro('foto-nao-abre');
  if (/^video\//.test(arquivo.type || '')) {
    if (arquivo.size > MAXIMO_DO_VIDEO) throw erro('video-grande');
    const { canvas, duracao } = await abrirVideo(arquivo);
    const capa = await exportar(canvas);
    return { tipo: 'video', ...capa, video: arquivo, duracao, previa: URL.createObjectURL(arquivo) };
  }
  let feita;
  try {
    feita = await redesenhar(arquivo);
  } catch {
    throw erro('foto-nao-abre');
  }
  return { tipo: 'foto', ...feita, previa: URL.createObjectURL(feita.grande) };
}

/** A frase de uma falha de prepararMidia. */
export function fraseDaMidia(falha) {
  const c = falha && falha.codigo;
  if (c === 'video-longo') return t('leve.videoLongo');
  if (c === 'video-grande') return t('leve.videoGrande');
  if (c === 'video-nao-abre') return t('leve.videoNaoAbre');
  return t('leve.fotoNaoAbre');
}

// ───────────────────────── atalho "Contatos e orçamentos" ─────────────────────────

/**
 * As rotas possíveis da tela de contatos e orçamentos (feita por outra parte do app: `interage`, js/telas/interage.js;
 * `contatos` fica como nome reserva). O atalho só aparece se uma delas existir, e leva à primeira que existe.
 */
export const ROTAS_DOS_CONTATOS = Object.freeze(['contatos', 'interage']);
let rotaDosContatos;

/** A rota da tela de contatos que existe neste app (ou null). Pergunta uma vez às rotas registradas. */
export async function rotaDeContatos() {
  if (rotaDosContatos !== undefined) return rotaDosContatos;
  try {
    const app = await import('../../app.js');
    const lista = typeof app.rotas === 'function' ? await app.rotas() : [];
    rotaDosContatos = ROTAS_DOS_CONTATOS.find((r) => lista.some((d) => d && d.padrao instanceof RegExp && d.padrao.test(r))) || null;
  } catch {
    rotaDosContatos = null;
  }
  return rotaDosContatos;
}

/** O atalho (escondido até saber se a tela existe). */
export function atalhoDeContatos() {
  return html`<a class="leve-atalho" href="#${ROTAS_DOS_CONTATOS[1]}" data-leve-contatos hidden>${ic('contatos')}<span>${t('leve.contatos')}</span>${ic('avancar', { classe: 'leve-atalho-seta' })}</a>`;
}

/** Mostra o atalho se a tela existir (e aponta para ela). */
export function ligarAtalhoDeContatos(raiz) {
  rotaDeContatos().then((rota) => {
    const el = raiz && raiz.querySelector('[data-leve-contatos]');
    if (!el) return;
    el.hidden = !rota;
    if (rota) el.setAttribute('href', `#${rota}`);
  });
}
