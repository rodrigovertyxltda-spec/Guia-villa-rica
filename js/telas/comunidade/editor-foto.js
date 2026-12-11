// Comunidade: a limpeza de cada foto que entra e o editor de foto (desenho, seções 3.4 e 3.5).
//
// - `redesenhar(blob)`: toda foto, ao entrar, é desenhada de novo num canvas e sai em JPEG nos dois tamanhos que a porta
//   manda (grande até 1600 px e miniatura até 400 px). Redesenhar é o que tira os dados escondidos do arquivo (local,
//   modelo do celular, data): o JPEG novo nasce só com os pixels. Nada abre na tela.
// - `abrirEditor(blob, o)`: tela cheia por cima da rota (não é rota). Cortar (livre, quadrado, em pé 4:5, alças de 44 px
//   nos cantos), girar 90 graus, borrar (mosaico de blocos de 16 px) e tarja (faixa cheia), passando o dedo ou, sem dedo,
//   com "Pôr um quadrado de borrar", as setas, "Maior" e "Menor" (cada toque 5%) e "Pronto". "Desfazer" e "Voltar à
//   original" valem até "Usar esta foto". Devolve `{ grande, mini, largura, altura }` (JPEG, sem dados escondidos) ou
//   null (fechou sem usar).
// As cores que entram nos pixels (fundo de foto transparente e tarja) vêm das variáveis de css/base.css, lidas na hora.

import * as ui from '../../ui.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import {
  medidaNova, blocosDoMosaico, recorte, quadradoNoMeio, moverQuadrado, crescerQuadrado, lugarDoQuadrado,
  retanguloDoQuadrado, LADO_DO_MOSAICO,
} from '../../nucleo/comunidade-imagem.js';

const { html } = ui;

/** Lado maior da foto grande e da miniatura que o app manda (7.6). */
export const LADO_GRANDE = TAMANHOS.fotoGrande.ladoDoApp;
export const LADO_MINI = TAMANHOS.fotoMini.ladoDoApp;
const QUALIDADES = Object.freeze([0.85, 0.75, 0.62, 0.5, 0.4]);
const MEIA_ALCA = 22; // alça de 44 px: o toque vale até 22 px para cada lado do canto (px da tela)
const BRACO_DA_ALCA = 24; // o desenho da alça: um "L" de 24 px de braço (px da tela)
const GROSSURA_DA_ALCA = 6; // e 6 px de grossura
const MINIMO_DO_CORTE = 32; // px da imagem
const HISTORIA_MAXIMA = 12;

// ───────────────────────── cores das variáveis ─────────────────────────

/** Uma cor de css/base.css (variável), lida na hora no tema de agora. Fora do navegador: ''. */
export function corDaTela(nome) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
    return /^[#a-zA-Z0-9(),.%\s-]{1,60}$/.test(v) ? v : '';
  } catch {
    return '';
  }
}

function luz(cor) {
  const m = /^#([0-9a-f]{6})$/i.exec(cor);
  if (m) {
    const n = parseInt(m[1], 16);
    return ((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11;
  }
  const r = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(cor);
  return r ? Number(r[1]) * 0.3 + Number(r[2]) * 0.59 + Number(r[3]) * 0.11 : 128;
}

/** A cor escura do tema (a mais escura entre o texto e o fundo): a da tarja e do contorno das letras do meme. */
export function corEscura() {
  const a = corDaTela('--texto');
  const b = corDaTela('--fundo');
  if (!a && !b) return 'black';
  if (!a || !b) return a || b;
  return luz(a) <= luz(b) ? a : b;
}

/** A cor clara que vale nos dois temas (letra sobre botão cheio): o fundo de foto transparente e as letras do meme. */
export function corClara() {
  return corDaTela('--sobre-acao') || 'white';
}

// ───────────────────────── abrir, desenhar e exportar ─────────────────────────

function erroDaImagem() {
  const e = new Error('imagem-invalida');
  e.codigo = 'imagem-invalida';
  return e;
}

/** Abre a imagem do arquivo (já virada pelo dado de orientação do próprio arquivo). Não abre: erro `imagem-invalida`. */
async function abrirImagem(blob) {
  if (!(blob instanceof Blob) || !blob.size || !/^image\//.test(blob.type || 'image/')) throw erroDaImagem();
  if (typeof createImageBitmap === 'function') {
    try {
      const b = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      return { fonte: b, largura: b.width, altura: b.height, soltar: () => b.close && b.close() };
    } catch {
      // cai na imagem comum
    }
  }
  const endereco = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolver, rejeitar) => {
      const i = new Image();
      i.onload = () => resolver(i);
      i.onerror = () => rejeitar(erroDaImagem());
      i.src = endereco;
    });
    return { fonte: img, largura: img.naturalWidth, altura: img.naturalHeight, soltar: () => {} };
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

function novaTela(largura, altura) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(largura));
  c.height = Math.max(1, Math.round(altura));
  return c;
}

function contexto(c) {
  const x = c.getContext('2d');
  if (!x) throw erroDaImagem();
  return x;
}

/** Desenha a fonte num canvas novo, no tamanho dado, sobre o fundo claro (foto com transparência). */
function desenhar(fonte, largura, altura) {
  const c = novaTela(largura, altura);
  const x = contexto(c);
  x.fillStyle = corClara();
  x.fillRect(0, 0, c.width, c.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(fonte, 0, 0, c.width, c.height);
  return c;
}

function jpeg(c, qualidade) {
  return new Promise((resolver) => {
    try {
      c.toBlob((b) => resolver(b), 'image/jpeg', qualidade);
    } catch {
      resolver(null);
    }
  });
}

/** O JPEG do canvas que cabe em `bytes` (baixa a qualidade aos poucos). */
async function jpegQueCabe(c, bytes) {
  for (const q of QUALIDADES) {
    const b = await jpeg(c, q);
    if (b && b.type === 'image/jpeg' && b.size <= bytes) return b;
  }
  throw erroDaImagem();
}

/** O canvas reduzido para caber em `maximo` (sem aumentar). */
function reduzir(c, maximo) {
  const m = medidaNova(c.width, c.height, maximo);
  if (!m || (m.largura === c.width && m.altura === c.height)) return c;
  return desenhar(c, m.largura, m.altura);
}

/** Os dois tamanhos em JPEG, desenhados de novo (sem dados escondidos), a partir de um canvas. */
export async function exportar(c) {
  const grande = reduzir(c, LADO_GRANDE);
  const mini = reduzir(grande, LADO_MINI);
  return {
    grande: await jpegQueCabe(grande, TAMANHOS.fotoGrande.bytes),
    mini: await jpegQueCabe(mini, TAMANHOS.fotoMini.bytes),
    largura: grande.width,
    altura: grande.height,
  };
}

/** O canvas de trabalho de uma foto: a imagem inteira, já virada, com até 1600 px no lado maior. */
async function telaDaFoto(blob) {
  const img = await abrirImagem(blob);
  try {
    const m = medidaNova(img.largura, img.altura, LADO_GRANDE);
    if (!m) throw erroDaImagem();
    return desenhar(img.fonte, m.largura, m.altura);
  } finally {
    img.soltar();
  }
}

/**
 * A limpeza automática na entrada da foto (3.4): desenha de novo no canvas e devolve os dois tamanhos em JPEG, sem
 * dados escondidos. Foto que não abre: erro com `codigo: 'imagem-invalida'`.
 * @param {Blob} blob
 * @returns {Promise<{grande: Blob, mini: Blob, largura: number, altura: number}>}
 */
export async function redesenhar(blob) {
  return exportar(await telaDaFoto(blob));
}

// ───────────────────────── o que o editor faz nos pixels ─────────────────────────

function copiar(c) {
  return desenhar(c, c.width, c.height);
}

/** Gira 90 graus no sentido do relógio. */
export function girar(c) {
  const n = novaTela(c.height, c.width);
  const x = contexto(n);
  x.translate(n.width, 0);
  x.rotate(Math.PI / 2);
  x.drawImage(c, 0, 0);
  return n;
}

/** Corta no retângulo (px da imagem). */
export function cortar(c, r) {
  const n = novaTela(r.largura, r.altura);
  contexto(n).drawImage(c, r.x, r.y, r.largura, r.altura, 0, 0, n.width, n.height);
  return n;
}

/** Mosaico de blocos de 16 px no retângulo: cada bloco vira a cor média dele. Não se desfaz depois de salvar. */
export function mosaico(c, r) {
  const n = copiar(c);
  const x = contexto(n);
  for (const b of blocosDoMosaico(r, LADO_DO_MOSAICO, { largura: n.width, altura: n.height })) {
    const d = x.getImageData(b.x, b.y, b.largura, b.altura).data;
    let vr = 0;
    let vg = 0;
    let vb = 0;
    const total = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      vr += d[i];
      vg += d[i + 1];
      vb += d[i + 2];
    }
    x.fillStyle = `rgb(${Math.round(vr / total)}, ${Math.round(vg / total)}, ${Math.round(vb / total)})`;
    x.fillRect(b.x, b.y, b.largura, b.altura);
  }
  return n;
}

/** Tarja: cobre o retângulo com uma faixa cheia (a cor escura do tema). */
export function tarja(c, r) {
  const n = copiar(c);
  const x = contexto(n);
  x.fillStyle = corEscura();
  x.fillRect(Math.round(r.x), Math.round(r.y), Math.round(r.largura), Math.round(r.altura));
  return n;
}

// ───────────────────────── a tela do editor ─────────────────────────

// Cada botão do editor com um desenho só dele (nenhum repete outro na mesma tela).
const FERRAMENTAS = Object.freeze([
  ['cortar', 'editor.cortar', 'cortarFoto'],
  ['girar', 'editor.girar', 'girarFoto'],
  ['borrar', 'editor.borrar', 'mosaico'],
  ['tarja', 'editor.tarja', 'tarjaNaFoto'],
]);
const PROPORCOES = Object.freeze([['livre', 'editor.livre'], ['quadrado', 'editor.quadrado'], ['emPe', 'editor.emPe']]);
const SETAS = Object.freeze([
  ['cima', 'editor.cima', 'setaParaCima'],
  ['esquerda', 'editor.esquerda', 'setaParaEsquerda'],
  ['direita', 'editor.direita', 'setaParaDireita'],
  ['baixo', 'editor.baixo', 'setaParaBaixo'],
]);

/** Para que lado a alça de cada canto entra no corte (na ordem de `cantos`). */
const LADOS_DAS_ALCAS = Object.freeze([[1, 1], [-1, 1], [1, -1], [-1, -1]]);

function razao(proporcao) {
  if (proporcao === 'quadrado') return 1;
  if (proporcao === 'emPe') return 4 / 5;
  return null;
}

function normalizar(r) {
  const x = Math.min(r.x, r.x + r.largura);
  const y = Math.min(r.y, r.y + r.altura);
  return { x, y, largura: Math.abs(r.largura), altura: Math.abs(r.altura) };
}

function prender(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function cantos(r) {
  return [[r.x, r.y], [r.x + r.largura, r.y], [r.x, r.y + r.altura], [r.x + r.largura, r.y + r.altura]];
}

function conteudoDoEditor({ redondo }) {
  const ferramentas = FERRAMENTAS.filter(([id]) => !(redondo && id === 'tarja'));
  const proporcoes = PROPORCOES.filter(([id]) => !redondo || id === 'quadrado');
  return html`<div class="esp-editor-miolo" data-esp-editor>
    <div class="esp-editor-quadro" data-esp-editor-quadro>
      <canvas class="esp-editor-vista" data-esp-editor-vista role="img" aria-label="${t('leitor.fotoEditando')}"></canvas>
    </div>
    <p class="so-leitor" data-esp-editor-fala role="status" aria-live="polite"></p>
    <div class="esp-chips esp-editor-ferramentas" role="group" aria-label="${t('editor.titulo')}">
      ${ferramentas.map(([id, chave, icone]) => html`<button class="esp-chip" type="button" data-acao="editor-ferramenta" data-ferramenta="${id}" aria-pressed="false">${iconeDoEspaco(icone)}<span>${t(chave)}</span></button>`)}
    </div>
    <div class="esp-editor-painel pilha" data-esp-editor-painel="cortar" hidden>
      <div class="esp-chips" role="group" aria-label="${t('editor.cortar')}">
        ${proporcoes.map(([id, chave]) => html`<button class="esp-chip" type="button" data-acao="editor-proporcao" data-proporcao="${id}" aria-pressed="false">${t(chave)}</button>`)}
      </div>
      ${redondo ? '' : ui.botao({ rotulo: t('comum.pronto'), acao: 'editor-cortar-pronto', tipo: 'secundario', largo: true })}
    </div>
    <div class="esp-editor-painel pilha" data-esp-editor-painel="borrar" hidden>
      <p class="mudo esp-editor-linha" data-esp-editor-linha></p>
      <button class="botao botao-secundario botao-largo" type="button" data-acao="editor-por-quadrado">${ui.icone('mais')}<span data-esp-editor-por>${t('editor.porQuadrado')}</span></button>
      <div class="esp-editor-quadrado pilha" data-esp-editor-quadrado hidden>
        <p class="esp-editor-onde" data-esp-editor-onde></p>
        <div class="esp-editor-setas">
          ${SETAS.map(([direcao, chave, icone]) => html`<button class="botao botao-secundario esp-editor-seta" type="button" data-acao="editor-mover" data-direcao="${direcao}">${iconeDoEspaco(icone)}<span>${t(chave)}</span></button>`)}
        </div>
        <div class="esp-editor-tamanho">
          ${ui.botao({ rotulo: t('editor.menor'), acao: 'editor-menor', icone: 'menos', tipo: 'secundario' })}
          ${ui.botao({ rotulo: t('editor.maior'), acao: 'editor-maior', icone: 'mais', tipo: 'secundario' })}
        </div>
        ${ui.botao({ rotulo: t('comum.pronto'), acao: 'editor-quadrado-pronto', tipo: 'secundario', largo: true })}
      </div>
    </div>
    <div class="esp-editor-fim">
      <div class="esp-editor-voltas">
        ${ui.botao({ rotulo: t('editor.desfazer'), acao: 'editor-desfazer', icone: 'desfazer', tipo: 'texto', desligado: true })}
        ${ui.botao({ rotulo: t('editor.original'), acao: 'editor-original', icone: 'recarregar', tipo: 'texto', desligado: true })}
      </div>
      ${ui.botao({ rotulo: t('editor.salvar'), acao: 'editor-usar', icone: 'certo', largo: true })}
    </div>
  </div>`;
}

/**
 * Abre o editor numa foto. Fechou sem usar (botão Fechar, tecla Esc, troca de tela): null.
 * @param {Blob} blob a foto (de preferência a já redesenhada)
 * @param {{ uso?: 'publicacao'|'perfil', redondo?: boolean }} [o] redondo: a foto do perfil (corte quadrado com a guia
 *   redonda, sem tarja)
 * @returns {Promise<{grande: Blob, mini: Blob, largura: number, altura: number} | null>}
 */
export async function abrirEditor(blob, o = {}) {
  if (!(blob instanceof Blob)) return null;
  let original;
  try {
    original = await telaDaFoto(blob);
  } catch {
    ui.aviso(t('publicar.fotoRuim'), { tipo: 'erro' });
    return null;
  }
  const redondo = o.redondo === true;
  const molde = document.createElement('template');
  molde.innerHTML = conteudoDoEditor({ redondo }).toString();
  const miolo = molde.content.firstElementChild;

  let atual = original;
  const historia = [];
  let ferramenta = null; // 'cortar' | 'borrar' | 'tarja' | null
  let proporcao = redondo ? 'quadrado' : 'livre';
  let corte = null; // o retângulo do corte (px da imagem)
  let quadrado = null; // o quadrado sem dedo { x, y, lado }
  let traco = null; // o retângulo que o dedo está desenhando (borrar ou tarja)
  let arrasto = null; // { tipo: 'canto'|'mover'|'traco', ... }
  let pedido = 0;
  let terminou = false;

  const vista = miolo.querySelector('[data-esp-editor-vista]');
  const quadro = miolo.querySelector('[data-esp-editor-quadro]');
  const fala = miolo.querySelector('[data-esp-editor-fala]');
  const onde = miolo.querySelector('[data-esp-editor-onde]');
  const imagem = () => ({ largura: atual.width, altura: atual.height });

  function dizer(texto) {
    fala.textContent = '';
    if (texto) setTimeout(() => { fala.textContent = texto; }, 30);
  }

  function escala() {
    const r = vista.getBoundingClientRect();
    return r.width > 0 ? atual.width / r.width : 1;
  }

  function desenharVista() {
    pedido = 0;
    if (vista.width !== atual.width || vista.height !== atual.height) {
      vista.width = atual.width;
      vista.height = atual.height;
    }
    const x = vista.getContext('2d');
    if (!x) return;
    x.clearRect(0, 0, vista.width, vista.height);
    x.drawImage(atual, 0, 0);
    const e = escala();
    const linha = Math.max(2, 2 * e);
    const claro = corClara();
    const escuro = corEscura();
    if (ferramenta === 'cortar' && corte) {
      x.save();
      x.fillStyle = corDaTela('--veu') || escuro;
      x.beginPath();
      x.rect(0, 0, vista.width, vista.height);
      if (redondo) x.arc(corte.x + corte.largura / 2, corte.y + corte.altura / 2, Math.min(corte.largura, corte.altura) / 2, 0, Math.PI * 2);
      else x.rect(corte.x, corte.y, corte.largura, corte.altura);
      x.fill('evenodd');
      x.strokeStyle = claro;
      x.lineWidth = linha;
      x.strokeRect(corte.x, corte.y, corte.largura, corte.altura);
      // As alças: um "L" grosso em cada canto, por dentro do corte (aparece inteiro mesmo no canto da foto), claro com
      // contorno escuro, para aparecer em foto clara e escura, nos dois temas. O toque vale 22 px para cada lado do
      // canto (44 px), também fora da foto: o quadro em volta do canvas tem essa folga e recebe o toque.
      const braco = BRACO_DA_ALCA * e;
      const grossura = GROSSURA_DA_ALCA * e;
      x.lineJoin = 'round';
      cantos(corte).forEach(([cx, cy], i) => {
        const [dx, dy] = LADOS_DAS_ALCAS[i];
        x.beginPath();
        x.moveTo(cx, cy);
        x.lineTo(cx + dx * braco, cy);
        x.lineTo(cx + dx * braco, cy + dy * grossura);
        x.lineTo(cx + dx * grossura, cy + dy * grossura);
        x.lineTo(cx + dx * grossura, cy + dy * braco);
        x.lineTo(cx, cy + dy * braco);
        x.closePath();
        x.fillStyle = claro;
        x.fill();
        x.lineWidth = Math.max(1.5, 1.5 * e);
        x.strokeStyle = escuro;
        x.stroke();
      });
      x.restore();
    }
    const marcar = (r) => {
      x.save();
      x.lineWidth = linha;
      x.strokeStyle = escuro;
      x.strokeRect(r.x - linha, r.y - linha, r.largura + 2 * linha, r.altura + 2 * linha);
      x.setLineDash([8 * e, 6 * e]);
      x.strokeStyle = claro;
      x.strokeRect(r.x, r.y, r.largura, r.altura);
      x.restore();
    };
    if (traco) marcar(normalizar(traco));
    if (quadrado) marcar(retanguloDoQuadrado(quadrado));
  }

  function pedirDesenho() {
    if (!pedido) pedido = requestAnimationFrame(desenharVista);
  }

  function lugarAgora() {
    return quadrado ? t(`editor.lugar.${lugarDoQuadrado(quadrado, imagem())}`) : '';
  }

  function atualizarBotoes() {
    for (const b of miolo.querySelectorAll('[data-acao="editor-ferramenta"]')) b.setAttribute('aria-pressed', String(b.dataset.ferramenta === ferramenta));
    for (const b of miolo.querySelectorAll('[data-acao="editor-proporcao"]')) b.setAttribute('aria-pressed', String(b.dataset.proporcao === proporcao));
    for (const p of miolo.querySelectorAll('[data-esp-editor-painel]')) {
      const qual = p.dataset.espEditorPainel;
      p.hidden = !(qual === ferramenta || (qual === 'borrar' && ferramenta === 'tarja'));
    }
    miolo.querySelector('[data-esp-editor-linha]').textContent = ferramenta === 'tarja' ? t('editor.tarjaLinha') : t('editor.borrarLinha');
    miolo.querySelector('[data-esp-editor-por]').textContent = ferramenta === 'tarja' ? t('editor.porTarja') : t('editor.porQuadrado');
    miolo.querySelector('[data-esp-editor-quadrado]').hidden = !quadrado;
    miolo.querySelector('[data-acao="editor-por-quadrado"]').hidden = Boolean(quadrado);
    if (quadrado) {
      const lugar = lugarAgora();
      onde.textContent = t('editor.onde', { lugar });
      const n = Math.round((quadrado.lado / Math.min(atual.width, atual.height)) * 100);
      vista.setAttribute('aria-label', t('leitor.quadrado', { lugar, n }));
      for (const b of miolo.querySelectorAll('[data-acao="editor-mover"], [data-acao="editor-maior"], [data-acao="editor-menor"]')) {
        b.setAttribute('aria-describedby', 'esp-editor-onde');
      }
    } else {
      onde.textContent = '';
      vista.setAttribute('aria-label', t('leitor.fotoEditando'));
    }
    onde.id = 'esp-editor-onde';
    miolo.querySelector('[data-acao="editor-desfazer"]').disabled = historia.length === 0;
    miolo.querySelector('[data-acao="editor-original"]').disabled = historia.length === 0;
    vista.classList.toggle('esp-editor-dedo', Boolean(ferramenta));
    quadro.classList.toggle('esp-editor-dedo', Boolean(ferramenta));
    miolo.dataset.espEditorFerramenta = ferramenta || '';
    miolo.dataset.espEditorMudancas = String(historia.length);
  }

  function mudou(novo) {
    historia.push(atual);
    if (historia.length > HISTORIA_MAXIMA) historia.shift();
    atual = novo;
    if (corte) corte = recorte(proporcao, atual.width, atual.height);
    quadrado = null;
    atualizarBotoes();
    pedirDesenho();
  }

  function escolherFerramenta(qual) {
    if (qual === 'girar') {
      mudou(girar(atual));
      return;
    }
    ferramenta = ferramenta === qual && !redondo ? null : qual;
    traco = null;
    quadrado = null;
    corte = ferramenta === 'cortar' ? recorte(proporcao, atual.width, atual.height) : null;
    atualizarBotoes();
    pedirDesenho();
  }

  function aplicarCorte() {
    if (!corte) return;
    const r = normalizar(corte);
    const inteiro = r.x <= 0 && r.y <= 0 && r.largura >= atual.width && r.altura >= atual.height;
    if (!inteiro && r.largura >= 1 && r.altura >= 1) {
      mudou(cortar(atual, { x: Math.round(r.x), y: Math.round(r.y), largura: Math.round(r.largura), altura: Math.round(r.altura) }));
    }
    if (!redondo) {
      ferramenta = null;
      corte = null;
    }
    atualizarBotoes();
    pedirDesenho();
  }

  function aplicarNoRetangulo(r) {
    if (!r || r.largura < 1 || r.altura < 1) return;
    mudou(ferramenta === 'tarja' ? tarja(atual, r) : mosaico(atual, r));
  }

  function aplicarQuadrado() {
    if (!quadrado) return;
    const r = retanguloDoQuadrado(quadrado);
    quadrado = null;
    aplicarNoRetangulo(r);
  }

  // Dedo (ou mouse): as alças do corte, mover o corte, desenhar o retângulo de borrar ou da tarja. O toque é ouvido no
  // quadro em volta da foto (com 22 px de folga de cada lado), não só no canvas: a alça do canto vale 44 x 44 px
  // inteira, metade dela fora da foto.
  function ponto(evento) {
    const r = vista.getBoundingClientRect();
    const e = r.width > 0 ? atual.width / r.width : 1;
    const solto = { x: (evento.clientX - r.left) * e, y: (evento.clientY - r.top) * e };
    return {
      x: prender(solto.x, 0, atual.width),
      y: prender(solto.y, 0, atual.height),
      solto,
      dentro: solto.x >= 0 && solto.y >= 0 && solto.x <= atual.width && solto.y <= atual.height,
      e,
    };
  }

  /** O canto do corte mais perto do toque, se o toque cai na alça dele (até 22 px da tela para cada lado). */
  function alcaTocada(p) {
    const alca = MEIA_ALCA * p.e;
    let melhor = -1;
    let menor = Infinity;
    cantos(corte).forEach(([cx, cy], i) => {
      const dx = Math.abs(cx - p.solto.x);
      const dy = Math.abs(cy - p.solto.y);
      if (dx <= alca && dy <= alca && dx + dy < menor) {
        menor = dx + dy;
        melhor = i;
      }
    });
    return melhor;
  }

  quadro.addEventListener('pointerdown', (evento) => {
    if (!ferramenta) return;
    const p = ponto(evento);
    if (ferramenta === 'cortar' && corte) {
      const i = alcaTocada(p);
      if (i >= 0) {
        const [ox, oy] = cantos(corte)[3 - i];
        arrasto = { tipo: 'canto', ox, oy };
      } else if (p.dentro && p.x >= corte.x && p.x <= corte.x + corte.largura && p.y >= corte.y && p.y <= corte.y + corte.altura) {
        arrasto = { tipo: 'mover', dx: p.x - corte.x, dy: p.y - corte.y };
      } else return;
    } else if ((ferramenta === 'borrar' || ferramenta === 'tarja') && p.dentro) {
      quadrado = null;
      traco = { x: p.x, y: p.y, largura: 0, altura: 0 };
      arrasto = { tipo: 'traco' };
    } else return;
    evento.preventDefault();
    try {
      quadro.setPointerCapture(evento.pointerId);
    } catch { /* sem captura */ }
    pedirDesenho();
  });

  quadro.addEventListener('pointermove', (evento) => {
    if (!arrasto) return;
    const p = ponto(evento);
    if (arrasto.tipo === 'traco' && traco) {
      traco.largura = p.x - traco.x;
      traco.altura = p.y - traco.y;
    } else if (arrasto.tipo === 'mover' && corte) {
      corte.x = prender(p.x - arrasto.dx, 0, atual.width - corte.largura);
      corte.y = prender(p.y - arrasto.dy, 0, atual.height - corte.altura);
    } else if (arrasto.tipo === 'canto' && corte) {
      let l = p.x - arrasto.ox;
      let a = p.y - arrasto.oy;
      const k = razao(proporcao);
      if (k) {
        const lado = Math.max(Math.abs(l), Math.abs(a) * k);
        l = Math.sign(l || 1) * lado;
        a = Math.sign(a || 1) * (lado / k);
      }
      const r = normalizar({ x: arrasto.ox, y: arrasto.oy, largura: l, altura: a });
      const cabe = r.x >= 0 && r.y >= 0 && r.x + r.largura <= atual.width + 0.5 && r.y + r.altura <= atual.height + 0.5;
      if (cabe && r.largura >= MINIMO_DO_CORTE && r.altura >= MINIMO_DO_CORTE) corte = r;
    }
    pedirDesenho();
  });

  quadro.addEventListener('pointerup', () => {
    if (!arrasto) return;
    const tipo = arrasto.tipo;
    arrasto = null;
    if (tipo === 'traco' && traco) {
      let r = normalizar(traco);
      traco = null;
      if (r.largura < LADO_DO_MOSAICO || r.altura < LADO_DO_MOSAICO) {
        // Um toque só: um pedaço em volta do dedo.
        const lado = LADO_DO_MOSAICO * 3;
        r = { x: r.x - lado / 2, y: r.y - lado / 2, largura: lado, altura: lado };
      }
      aplicarNoRetangulo(r);
    }
    pedirDesenho();
  });
  quadro.addEventListener('pointercancel', () => {
    arrasto = null;
    traco = null;
    pedirDesenho();
  });

  return new Promise((resolver) => {
    let f = null;
    const sair = () => {
      if (!terminou && f) f.fechar(null);
    };
    const mexeuNoQuadrado = (novo) => {
      quadrado = novo;
      atualizarBotoes();
      pedirDesenho();
      dizer(vista.getAttribute('aria-label'));
    };
    f = ui.folha({
      titulo: t('editor.titulo'),
      conteudo: miolo,
      aoFechar: (valor) => {
        terminou = true;
        window.removeEventListener('hashchange', sair);
        resolver(valor || null);
      },
      acoes: {
        'editor-ferramenta': (el) => escolherFerramenta(el.dataset.ferramenta),
        'editor-proporcao': (el) => {
          proporcao = el.dataset.proporcao;
          corte = recorte(proporcao, atual.width, atual.height);
          atualizarBotoes();
          pedirDesenho();
        },
        'editor-cortar-pronto': () => aplicarCorte(),
        'editor-por-quadrado': () => {
          mexeuNoQuadrado(quadradoNoMeio(atual.width, atual.height));
          const primeira = miolo.querySelector('[data-acao="editor-mover"]');
          if (primeira) ui.focar(primeira);
        },
        'editor-mover': (el) => mexeuNoQuadrado(moverQuadrado(quadrado, el.dataset.direcao, imagem())),
        'editor-maior': () => mexeuNoQuadrado(crescerQuadrado(quadrado, 1, imagem())),
        'editor-menor': () => mexeuNoQuadrado(crescerQuadrado(quadrado, -1, imagem())),
        'editor-quadrado-pronto': () => {
          aplicarQuadrado();
          const por = miolo.querySelector('[data-acao="editor-por-quadrado"]');
          if (por) ui.focar(por);
        },
        'editor-desfazer': () => {
          if (!historia.length) return;
          atual = historia.pop();
          quadrado = null;
          corte = ferramenta === 'cortar' ? recorte(proporcao, atual.width, atual.height) : null;
          atualizarBotoes();
          pedirDesenho();
        },
        'editor-original': () => {
          if (!historia.length) return;
          historia.length = 0;
          atual = original;
          quadrado = null;
          corte = ferramenta === 'cortar' ? recorte(proporcao, atual.width, atual.height) : null;
          atualizarBotoes();
          pedirDesenho();
        },
        'editor-usar': async () => {
          // O que ficou por aplicar (o corte escolhido, o quadrado posto) entra antes de salvar.
          if (ferramenta === 'cortar' && corte) aplicarCorte();
          if (quadrado) aplicarQuadrado();
          try {
            f.fechar(await exportar(atual));
          } catch {
            dizer(t('publicar.fotoRuim'));
          }
        },
      },
    });
    f.caixa.classList.add('esp-editor');
    f.caixa.dataset.espEditorAberto = '';
    window.addEventListener('hashchange', sair);
    if (redondo) escolherFerramenta('cortar');
    else atualizarBotoes();
    desenharVista();
  });
}
