// Comunidade, Interage leve: "Agora na obra" (as histórias de 24 horas). A fila de bolinhas no alto do início (a
// minha primeiro, com o "+" para pôr uma nova; as de quem tem coisa nova com o anel aceso), o visor em tela cheia
// (barras de tempo em cima, toque à direita avança, à esquerda volta, segurar pausa) e o "pôr no Agora na obra"
// (foto ou vídeo e um texto curto, em dois toques). A história some sozinha 24 horas depois de criada (o servidor
// tira; a tela também não mostra o que passou do prazo). "Visto por" só o dono vê.
// Segurança discreta: o menu "⋯" de cada história tem Denunciar (vai como denúncia do perfil) e Bloquear; o texto
// passa pelo mesmo filtro de contato e golpe dos comentários.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { ic, ehVideo, porVideo, prepararMidia, fraseDaMidia } from './leve.js';
import { avatarDe, haQuanto, fotoDoServidor, carregarFotos, filtroDoTexto, fraseDoMotivo, marcasDoServidor } from './cartao.js';
import { podeAgir, fraseDoErro } from './casca.js';
import { perguntarBloqueio } from './denunciar.js';

const { html } = ui;

/** Uma foto fica 5 segundos; o vídeo, o tempo dele (até 60). */
const TEMPO_DA_FOTO_MS = 5000;

const valida = (g) => g && g.autor && typeof g.autor.id === 'string' && Array.isArray(g.itens) && g.itens.length;

/** O lugar da fila no início (preenchido por ligarHistorias). */
export function faixaDeHistorias() {
  return html`<section class="leve-historias" aria-label="${t('leve.agoraNaObra')}" data-leve-historias>
    <h2 class="so-leitor">${t('leve.agoraNaObra')}</h2>
    <ul class="leve-historias-fila" role="list" data-leve-fila>
      <li><button class="leve-bolinha leve-bolinha-nova" type="button" data-acao="historia-nova" aria-label="${t('leve.novoAgora')}"><span class="leve-bolinha-anel">${ic('novo')}</span><span class="leve-bolinha-nome">${t('leve.novo')}</span></button></li>
    </ul>
  </section>`;
}

function itemDaFila(g, i) {
  const nova = !g.todasVistas;
  const nome = g.minha ? t('leve.seuAgora') : (g.autor.apelido || '');
  return html`<li><button class="leve-bolinha${nova ? ' leve-bolinha-acesa' : ''}" type="button" data-acao="historia-abrir" data-g="${i}" aria-label="${t('leve.agoraDe', { apelido: nome })}${nova ? '' : ', visto'}">
    <span class="leve-bolinha-anel">${avatarDe(g.autor)}</span>
    <span class="leve-bolinha-nome">${nome}</span>
  </button></li>`;
}

/**
 * Busca as histórias e desenha a fila; liga os toques. Falha calada (a fila fica só com o "+").
 * @param {object} ctx
 * @param {object} estado o estado da guarda
 */
export async function ligarHistorias(ctx, estado) {
  let grupos = [];
  const desenhar = () => {
    const fila = ctx.raiz.querySelector('[data-leve-fila]');
    if (!fila) return;
    const minha = grupos.find((g) => g.minha);
    const outros = grupos.filter((g) => !g.minha);
    fila.innerHTML = String(html`<li><button class="leve-bolinha leve-bolinha-nova" type="button" data-acao="historia-nova" aria-label="${t('leve.novoAgora')}"><span class="leve-bolinha-anel">${avatarDe(estado.perfil || {})}<span class="leve-bolinha-mais" aria-hidden="true">${ic('novo')}</span></span><span class="leve-bolinha-nome">${t('leve.novo')}</span></button></li>
      ${minha ? itemDaFila(minha, grupos.indexOf(minha)) : ''}${outros.map((g) => itemDaFila(g, grupos.indexOf(g)))}`);
    carregarFotos(fila);
  };
  const ler = async () => {
    try {
      const r = await porta.historias();
      const agora = Date.now();
      grupos = (Array.isArray(r && r.grupos) ? r.grupos : []).filter(valida).map((g) => ({
        ...g,
        itens: g.itens.filter((h) => h && typeof h.id === 'string' && h.midia && typeof h.midia.id === 'string'
          && (!h.expiraEm || Date.parse(h.expiraEm) > agora)),
      })).filter((g) => g.itens.length);
    } catch {
      grupos = [];
    }
    desenhar();
  };
  await ler();
  ctx.acoes({
    'historia-abrir': (el) => {
      const i = Number(el.dataset.g) || 0;
      if (!grupos[i]) return;
      abrirVisorDeHistorias(grupos, i, estado, () => {
        desenhar();
      });
    },
    'historia-nova': () => {
      if (!podeAgir(estado, 'publicar')) return null;
      return novaHistoria(estado, ler);
    },
  });
}

// ───────────────────────── pôr no Agora na obra ─────────────────────────

/** Escolher a mídia, um texto curto se quiser, "Pôr no Agora na obra". */
export async function novaHistoria(estado, depois) {
  const arquivo = await ui.escolherArquivo({ aceita: 'image/*,video/*' });
  if (!arquivo) return;
  let midia;
  try {
    midia = await prepararMidia(arquivo);
  } catch (falha) {
    ui.aviso(fraseDaMidia(falha), { tipo: 'erro' });
    return;
  }
  const f = ui.folha({
    titulo: t('leve.agoraPor'),
    conteudo: html`<form class="leve-nova-historia pilha" data-acao="historia-por" novalidate data-leve-nova-historia>
      <div class="leve-previa leve-previa-alta">${midia.tipo === 'video'
        ? html`<video src="${midia.previa}" muted playsinline loop autoplay aria-label="${t('leve.video')}"></video>`
        : html`<img src="${midia.previa}" alt="">`}</div>
      <label class="leve-campo"><span class="so-leitor">${t('leve.agoraTextoCurto')}</span>
        <input name="texto" type="text" maxlength="140" autocomplete="off" enterkeyhint="done" placeholder="${t('leve.agoraTextoCurto')}"></label>
      <p class="leve-comentar-erro" role="alert" data-leve-erro hidden></p>
      <p class="mudo pequeno">${ic('agora')} ${t('leve.agoraNaObraLinha')}</p>
      ${ui.botao({ rotulo: t('leve.agoraPor'), envia: true, largo: true })}
    </form>`,
    acoes: {
      'historia-por': async (form, evento, valores) => {
        const texto = String(valores.texto || '').trim();
        const erro = form.querySelector('[data-leve-erro]');
        const dizer = (x) => {
          erro.textContent = x;
          erro.hidden = !x;
        };
        const achou = texto ? filtroDoTexto(texto, 'comentario') : null;
        if (achou) {
          dizer(achou.marcas.length ? fraseDoMotivo(achou.marcas[0].motivo) : t('texto.trocar'));
          return;
        }
        try {
          await porta.criarHistoria({ ...midia, assinatura: `${midia.previa}|${texto}`, texto });
        } catch (falha) {
          const marcas = marcasDoServidor(falha, texto, 'texto');
          dizer(marcas.length ? fraseDoMotivo(marcas[0].motivo) : fraseDoErro(falha));
          return;
        }
        f.fechar(true);
        ui.aviso(t('leve.agoraPosto'), { tipo: 'ok' });
        if (depois) await depois();
      },
    },
  });
  f.fechada.then(() => URL.revokeObjectURL(midia.previa));
}

// ───────────────────────── o visor ─────────────────────────

function horasQueFaltam(h) {
  const fim = Date.parse(h.expiraEm || '');
  if (!Number.isFinite(fim)) return '';
  return t('leve.agoraSomeEm', { h: Math.max(1, Math.ceil((fim - Date.now()) / 3600000)) });
}

/**
 * Abre o visor das histórias no grupo `gi`, passando para os grupos seguintes no fim.
 * @param {object[]} grupos
 * @param {number} gi
 * @param {object} estado
 * @param {() => void} aoFechar
 */
export function abrirVisorDeHistorias(grupos, gi, estado, aoFechar) {
  const antes = document.activeElement;
  const caixa = document.createElement('div');
  caixa.className = 'leve-agora';
  caixa.setAttribute('role', 'dialog');
  caixa.setAttribute('aria-modal', 'true');
  caixa.dataset.leveAgora = '';
  document.body.append(caixa);
  document.documentElement.classList.add('leve-sem-rolar');
  let g = gi;
  let i = Math.max(0, grupos[g].itens.findIndex((h) => !h.visto));
  let relogio = null;
  let comeco = 0;
  let duracao = TEMPO_DA_FOTO_MS;
  let parado = false;
  let gasto = 0;
  let video = null;

  const fechar = () => {
    clearInterval(relogio);
    if (video && typeof video.pause === 'function') video.pause();
    document.removeEventListener('keydown', tecla);
    window.removeEventListener('hashchange', fechar);
    document.documentElement.classList.remove('leve-sem-rolar');
    caixa.remove();
    if (antes && typeof antes.focus === 'function') antes.focus({ preventScroll: true });
    if (aoFechar) aoFechar();
  };
  const tecla = (e) => {
    if (e.key === 'Escape') fechar();
    else if (e.key === 'ArrowRight') avancar();
    else if (e.key === 'ArrowLeft') voltar();
  };

  const barra = () => caixa.querySelector(`[data-leve-barra="${i}"] i`);
  const correr = () => {
    clearInterval(relogio);
    comeco = Date.now() - gasto;
    relogio = setInterval(() => {
      if (parado) return;
      gasto = Date.now() - comeco;
      const b = barra();
      if (b) b.style.width = `${Math.min(100, (gasto / duracao) * 100)}%`;
      if (gasto >= duracao) avancar();
    }, 80);
  };
  const pausar = (sim) => {
    parado = sim;
    if (sim) gasto = Date.now() - comeco;
    else comeco = Date.now() - gasto;
    if (video && typeof video.pause === 'function') {
      if (sim) video.pause();
      else video.play().catch(() => {});
    }
  };

  function mostrar() {
    const grupo = grupos[g];
    const h = grupo.itens[i];
    const autor = grupo.autor;
    const minha = grupo.minha === true;
    clearInterval(relogio);
    gasto = 0;
    parado = false;
    video = null;
    duracao = ehVideo(h.midia) ? Math.min(60, Math.max(3, Number(h.midia.video.duracao) || 8)) * 1000 : TEMPO_DA_FOTO_MS;
    caixa.setAttribute('aria-label', t('leve.agoraDe', { apelido: autor.apelido || '' }));
    caixa.innerHTML = String(html`<div class="leve-agora-barras" aria-hidden="true">${grupo.itens.map((x, n) => html`<span class="leve-agora-barra${n < i ? ' leve-agora-barra-cheia' : ''}" data-leve-barra="${n}"><i></i></span>`)}</div>
      <header class="leve-agora-topo">
        <a class="leve-agora-autor" href="#comunidade-${minha ? 'eu' : `perfil-${autor.id}`}">${avatarDe(autor)}<span><b>${minha ? t('leve.seuAgora') : (autor.apelido || '')}</b><small>${haQuanto(h.criadoEm)} · ${horasQueFaltam(h)}</small></span></a>
        ${h.exemplo || autor.exemplo ? ui.selo('exemplo', t('comum.exemplo')) : ''}
        <button class="leve-botao-icone" type="button" data-leve-menu aria-label="${t('pub.mais')}">${ic('mais')}</button>
        <button class="leve-botao-icone" type="button" data-leve-fechar aria-label="${t('leve.fechar')}">${ic('fechar')}</button>
      </header>
      <div class="leve-agora-midia" data-leve-midia-agora>${ehVideo(h.midia) ? '' : fotoDoServidor(h.midia.id, { tamanho: 'grande', alt: h.texto || '' })}</div>
      <button class="leve-agora-lado leve-agora-esq" type="button" data-leve-voltar aria-label="${t('leve.anterior')}"></button>
      <button class="leve-agora-lado leve-agora-dir" type="button" data-leve-avancar aria-label="${t('leve.proximo')}"></button>
      ${h.texto ? html`<p class="leve-agora-texto">${h.texto}</p>` : ''}
      <footer class="leve-agora-baixo">
        ${minha
          ? html`<button class="leve-agora-vistos" type="button" data-leve-vistos>${ic('olho')}<span>${t('leve.agoraVistoPor')}${Number.isInteger(h.vistos) ? ` · ${h.vistos}` : ''}</span></button>`
          : html`<form class="leve-agora-responder" data-leve-responder novalidate>
            <label class="so-leitor" for="leve-agora-r">${t('leve.responderAgora', { apelido: autor.apelido || '' })}</label>
            <input id="leve-agora-r" name="texto" type="text" maxlength="500" autocomplete="off" enterkeyhint="send" placeholder="${t('leve.responderAgora', { apelido: autor.apelido || '' })}">
            <button class="leve-botao-icone" type="submit" aria-label="${t('leve.enviar')}">${ic('enviar')}</button>
          </form>
          <button class="leve-botao-icone${h.admirado ? ' leve-acao-acesa' : ''}" type="button" data-leve-admirar aria-pressed="${h.admirado ? 'true' : 'false'}" aria-label="${t('leve.admirar')}">${ic('admirar', { cheio: h.admirado === true })}</button>`}
      </footer>`);
    carregarFotos(caixa);
    if (ehVideo(h.midia)) {
      porVideo(caixa.querySelector('[data-leve-midia-agora]'), h.midia.id, { alt: h.texto || t('leve.video'), laco: false }).then((v) => {
        video = v;
        if (v && parado && typeof v.pause === 'function') v.pause();
      });
    }
    if (!h.visto && !minha) {
      h.visto = true;
      porta.verHistoria(h.id).catch(() => {});
    }
    grupo.todasVistas = grupo.itens.every((x) => x.visto);
    correr();
  }

  function avancar() {
    if (i < grupos[g].itens.length - 1) i += 1;
    else if (g < grupos.length - 1) {
      g += 1;
      i = Math.max(0, grupos[g].itens.findIndex((h) => !h.visto));
    } else {
      fechar();
      return;
    }
    mostrar();
  }
  function voltar() {
    if (i > 0) i -= 1;
    else if (g > 0) {
      g -= 1;
      i = grupos[g].itens.length - 1;
    }
    mostrar();
  }

  async function menu() {
    const grupo = grupos[g];
    const h = grupo.itens[i];
    pausar(true);
    const opcoes = grupo.minha
      ? [{ valor: 'apagar', rotulo: t('leve.agoraApagar'), icone: 'lixeira' }]
      : [{ valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' }, { valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' }];
    const escolha = await ui.escolher({ titulo: t('pub.mais'), opcoes });
    if (escolha === 'apagar') {
      try {
        await porta.apagarHistoria(h.id);
        ui.aviso(t('leve.agoraApagado'), { tipo: 'ok' });
        grupo.itens.splice(i, 1);
        if (!grupo.itens.length) grupos.splice(g, 1);
        fechar();
        return;
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    } else if (escolha === 'denunciar') {
      fechar();
      location.hash = `#comunidade-denunciar-perfil-${grupo.autor.id}`;
      return;
    } else if (escolha === 'bloquear') {
      if (await perguntarBloqueio(grupo.autor)) {
        grupos.splice(g, 1);
        fechar();
        return;
      }
    }
    pausar(false);
  }

  async function vistos() {
    const h = grupos[g].itens[i];
    pausar(true);
    let r = null;
    try {
      r = await porta.quemViuHistoria(h.id);
    } catch (erro) {
      ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    }
    const itens = Array.isArray(r && r.itens) ? r.itens.filter((x) => x && x.perfil) : [];
    const f = ui.folha({
      titulo: t('leve.agoraVistoPor'),
      conteudo: itens.length
        ? html`<ul class="leve-lista" role="list">${itens.map((x) => html`<li>${avatarDe(x.perfil)}<span>${x.perfil.apelido || ''}</span><small class="mudo">${haQuanto(x.em)}</small></li>`)}</ul>`
        : html`<p class="mudo">${t('leve.agoraNinguemViu')}</p>`,
    });
    carregarFotos(f.raiz);
    await f.fechada;
    pausar(false);
  }

  caixa.addEventListener('click', async (e) => {
    const el = e.target instanceof Element ? e.target : null;
    if (!el) return;
    if (el.closest('[data-leve-fechar]')) fechar();
    else if (el.closest('[data-leve-avancar]')) avancar();
    else if (el.closest('[data-leve-voltar]')) voltar();
    else if (el.closest('[data-leve-menu]')) menu();
    else if (el.closest('[data-leve-vistos]')) vistos();
    else if (el.closest('[data-leve-admirar]')) {
      const b = el.closest('[data-leve-admirar]');
      const h = grupos[g].itens[i];
      if (!podeAgir(estado, 'mandouBem')) return;
      const sim = !h.admirado;
      try {
        await porta.admirarHistoria(h.id, sim);
        h.admirado = sim;
        b.classList.toggle('leve-acao-acesa', sim);
        b.setAttribute('aria-pressed', sim ? 'true' : 'false');
        const d = b.querySelector('.ic-leve');
        if (d) d.classList.toggle('ic-leve-cheio', sim);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    } else if (el.closest('a[href]')) fechar();
  });
  // Escrever a resposta pausa a história; mandar vira mensagem na conversa com a pessoa.
  caixa.addEventListener('focusin', (e) => { if (e.target instanceof HTMLInputElement) pausar(true); });
  caixa.addEventListener('focusout', (e) => { if (e.target instanceof HTMLInputElement) pausar(false); });
  caixa.addEventListener('submit', async (e) => {
    const form = e.target;
    if (!(form instanceof HTMLFormElement) || !form.matches('[data-leve-responder]')) return;
    e.preventDefault();
    const campo = form.elements.texto;
    const texto = String(campo.value || '').trim();
    if (!texto || !podeAgir(estado, 'conversar')) return;
    const achou = filtroDoTexto(texto, 'conversa');
    if (achou) {
      ui.aviso(t('conversa.contatoAquiDentro'), { tipo: 'erro' });
      return;
    }
    try {
      await porta.abrirConversa(grupos[g].autor.id, texto, null);
      campo.value = '';
      ui.aviso(t('leve.respostaMandada'), { tipo: 'ok' });
    } catch (falha) {
      ui.aviso(fraseDoErro(falha), { tipo: 'erro' });
    }
  });
  // Segurar pausa; soltar continua.
  caixa.addEventListener('pointerdown', (e) => {
    if (e.target instanceof Element && e.target.closest('.leve-agora-lado')) pausar(true);
  });
  caixa.addEventListener('pointerup', () => { if (parado && !(document.activeElement instanceof HTMLInputElement)) pausar(false); });
  // Deslizar para baixo fecha.
  let y0 = null;
  caixa.addEventListener('touchstart', (e) => { y0 = e.touches[0] ? e.touches[0].clientY : null; }, { passive: true });
  caixa.addEventListener('touchend', (e) => {
    const y1 = e.changedTouches[0] ? e.changedTouches[0].clientY : null;
    if (y0 !== null && y1 !== null && y1 - y0 > 120) fechar();
    y0 = null;
  }, { passive: true });
  document.addEventListener('keydown', tecla);
  window.addEventListener('hashchange', fechar);
  mostrar();
  const f = caixa.querySelector('[data-leve-fechar]');
  if (f) f.focus({ preventScroll: true });
}

