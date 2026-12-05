// Visor de prancha: zoom com dois dedos, com a roda do mouse e com botões; arrastar com um dedo ou com o mouse;
// toque duplo (ou clique duplo) alterna entre "ajustar à tela" e aproximar no ponto tocado. Sem biblioteca.
// A imagem fica no tamanho natural e anda com transform (translate + scale), sempre presa dentro do visor.
// A escala mostrada para a pessoa é relativa ao "ajustar": 100% = a página inteira cabe no visor.

const ESCALA_MAXIMA_RELATIVA = 6; // até 6 vezes o "ajustar"
const ESCALA_MAXIMA_NATURAL = 3; // ou até 3 vezes o tamanho natural, o que for maior
const PASSO_DOS_BOTOES = 1.6;
const APROXIMAR_NO_TOQUE_DUPLO = 2.5;
const TOQUE_CURTO_MS = 300;
const TOQUE_DUPLO_MS = 320;
const TOQUE_PARADO_PX = 12;
const TOQUE_DUPLO_PX = 40;

/**
 * Liga o visor.
 * @param {HTMLElement} caixa o visor (overflow escondido, touch-action: none)
 * @param {HTMLImageElement} imagem a página, dentro do visor
 * @param {{ aoMudar?: (estado: {relativa: number, ajustada: boolean}) => void }} [opcoes]
 * @returns {{ ajustar: () => void, aproximar: () => void, afastar: () => void, relativa: () => number, desligar: () => void }}
 */
export function ligarVisor(caixa, imagem, opcoes = {}) {
  let escala = 1;
  let x = 0;
  let y = 0;
  let largura = 0; // tamanho natural da imagem
  let altura = 0;
  let ajustada = true;
  const dedos = new Map(); // pointerId → { x, y }
  let arraste = null; // { x, y, tx, ty }
  let pinca = null; // { distancia, escala, px, py } (px/py: ponto da imagem sob o meio dos dedos)
  let toque = null; // { id, x, y, t, moveu }
  let ultimoToque = null; // { x, y, t }

  const tamanhoDaCaixa = () => ({ l: caixa.clientWidth, a: caixa.clientHeight });
  const escalaDeAjuste = () => {
    const { l, a } = tamanhoDaCaixa();
    if (!largura || !altura || !l || !a) return 1;
    return Math.min(l / largura, a / altura);
  };
  const escalaMinima = () => escalaDeAjuste();
  const escalaMaxima = () => Math.max(escalaDeAjuste() * ESCALA_MAXIMA_RELATIVA, ESCALA_MAXIMA_NATURAL);
  const limitar = (valor, min, max) => Math.min(max, Math.max(min, valor));

  function prender() {
    const { l, a } = tamanhoDaCaixa();
    const lv = largura * escala;
    const av = altura * escala;
    x = lv <= l ? (l - lv) / 2 : limitar(x, l - lv, 0);
    y = av <= a ? (a - av) / 2 : limitar(y, a - av, 0);
  }

  function aplicar() {
    prender();
    imagem.style.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) scale(${escala.toFixed(5)})`;
    const relativa = escala / escalaDeAjuste();
    ajustada = Math.abs(relativa - 1) < 0.01;
    caixa.dataset.escala = relativa.toFixed(2);
    caixa.classList.toggle('visor-aproximado', !ajustada);
    if (typeof opcoes.aoMudar === 'function') opcoes.aoMudar({ relativa, ajustada });
  }

  /** Muda a escala mantendo parado o ponto (cx, cy) do visor. */
  function escalarEm(nova, cx, cy) {
    const alvo = limitar(nova, escalaMinima(), escalaMaxima());
    const px = (cx - x) / escala;
    const py = (cy - y) / escala;
    escala = alvo;
    x = cx - px * escala;
    y = cy - py * escala;
    aplicar();
  }

  function ajustar() {
    escala = escalaDeAjuste();
    x = 0;
    y = 0;
    aplicar();
  }

  const centro = () => {
    const { l, a } = tamanhoDaCaixa();
    return [l / 2, a / 2];
  };

  function aoCarregar() {
    largura = imagem.naturalWidth || 0;
    altura = imagem.naturalHeight || 0;
    ajustar();
  }

  const pontoNaCaixa = (evento) => {
    const r = caixa.getBoundingClientRect();
    return { x: evento.clientX - r.left, y: evento.clientY - r.top };
  };

  function comecarArraste() {
    const [p] = [...dedos.values()];
    arraste = p ? { x: p.x, y: p.y, tx: x, ty: y } : null;
  }

  function comecarPinca() {
    const [a, b] = [...dedos.values()];
    const distancia = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    pinca = { distancia, escala, px: (mx - x) / escala, py: (my - y) / escala };
    arraste = null;
  }

  function aoApertar(evento) {
    if (!largura) return;
    if (evento.pointerType === 'mouse' && evento.button !== 0) return;
    const p = pontoNaCaixa(evento);
    dedos.set(evento.pointerId, p);
    try { caixa.setPointerCapture(evento.pointerId); } catch { /* ponteiro que o navegador não conhece */ }
    if (dedos.size === 1) {
      toque = { id: evento.pointerId, x: p.x, y: p.y, t: evento.timeStamp, moveu: false };
      comecarArraste();
    } else if (dedos.size === 2) {
      toque = null;
      comecarPinca();
    }
    evento.preventDefault();
  }

  function aoMover(evento) {
    if (!dedos.has(evento.pointerId)) return;
    const p = pontoNaCaixa(evento);
    dedos.set(evento.pointerId, p);
    if (toque && toque.id === evento.pointerId && Math.hypot(p.x - toque.x, p.y - toque.y) > TOQUE_PARADO_PX) toque.moveu = true;
    if (dedos.size >= 2 && pinca) {
      const [a, b] = [...dedos.values()];
      const distancia = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      escala = limitar(pinca.escala * (distancia / pinca.distancia), escalaMinima(), escalaMaxima());
      x = mx - pinca.px * escala;
      y = my - pinca.py * escala;
      aplicar();
    } else if (arraste) {
      x = arraste.tx + (p.x - arraste.x);
      y = arraste.ty + (p.y - arraste.y);
      aplicar();
    }
  }

  function aoSoltar(evento) {
    if (!dedos.has(evento.pointerId)) return;
    const p = pontoNaCaixa(evento);
    dedos.delete(evento.pointerId);
    try { caixa.releasePointerCapture(evento.pointerId); } catch { /* já solto */ }
    if (dedos.size === 1) {
      pinca = null;
      comecarArraste(); // sobrou um dedo: continua arrastando com ele
      return;
    }
    if (dedos.size === 0) {
      arraste = null;
      pinca = null;
      const foiToque = evento.type === 'pointerup' && toque && toque.id === evento.pointerId && !toque.moveu
        && evento.timeStamp - toque.t <= TOQUE_CURTO_MS;
      toque = null;
      if (!foiToque) {
        ultimoToque = null;
        return;
      }
      const duplo = ultimoToque && evento.timeStamp - ultimoToque.t <= TOQUE_DUPLO_MS
        && Math.hypot(p.x - ultimoToque.x, p.y - ultimoToque.y) <= TOQUE_DUPLO_PX;
      if (duplo) {
        ultimoToque = null;
        if (ajustada) escalarEm(escalaDeAjuste() * APROXIMAR_NO_TOQUE_DUPLO, p.x, p.y);
        else ajustar();
      } else {
        ultimoToque = { x: p.x, y: p.y, t: evento.timeStamp };
      }
    }
  }

  function aoRolar(evento) {
    if (!largura) return;
    evento.preventDefault();
    const p = pontoNaCaixa(evento);
    const passo = evento.deltaMode === 1 ? evento.deltaY * 16 : evento.deltaY;
    escalarEm(escala * Math.exp(-passo * 0.0015), p.x, p.y);
  }

  function aoTeclar(evento) {
    if (!largura || evento.altKey || evento.ctrlKey || evento.metaKey) return;
    const [cx, cy] = centro();
    const passo = 48;
    const acoes = {
      '+': () => escalarEm(escala * PASSO_DOS_BOTOES, cx, cy),
      '=': () => escalarEm(escala * PASSO_DOS_BOTOES, cx, cy),
      '-': () => escalarEm(escala / PASSO_DOS_BOTOES, cx, cy),
      0: () => ajustar(),
      ArrowLeft: () => { x += passo; aplicar(); },
      ArrowRight: () => { x -= passo; aplicar(); },
      ArrowUp: () => { y += passo; aplicar(); },
      ArrowDown: () => { y -= passo; aplicar(); },
    };
    const fn = acoes[evento.key];
    if (!fn) return;
    // Setas só mexem na imagem quando ela está maior que o visor; senão a página rola como sempre.
    if (evento.key.startsWith('Arrow') && ajustada) return;
    evento.preventDefault();
    fn();
  }

  const aoMudarDeTamanho = () => {
    if (!largura) return;
    if (ajustada) ajustar();
    else aplicar();
  };

  caixa.addEventListener('pointerdown', aoApertar);
  caixa.addEventListener('pointermove', aoMover);
  caixa.addEventListener('pointerup', aoSoltar);
  caixa.addEventListener('pointercancel', aoSoltar);
  caixa.addEventListener('wheel', aoRolar, { passive: false });
  caixa.addEventListener('keydown', aoTeclar);
  // Sem isto o navegador arrasta a imagem como arquivo.
  const semArrastarArquivo = (evento) => evento.preventDefault();
  imagem.addEventListener('dragstart', semArrastarArquivo);
  imagem.addEventListener('load', aoCarregar);
  const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(aoMudarDeTamanho) : null;
  if (observador) observador.observe(caixa);
  if (imagem.complete && imagem.naturalWidth) aoCarregar();

  return {
    ajustar,
    aproximar() {
      const [cx, cy] = centro();
      escalarEm(escala * PASSO_DOS_BOTOES, cx, cy);
    },
    afastar() {
      const [cx, cy] = centro();
      escalarEm(escala / PASSO_DOS_BOTOES, cx, cy);
    },
    relativa: () => escala / escalaDeAjuste(),
    /** Esquece a página atual (antes de trocar o src): os gestos param até a próxima carregar. */
    esquecer() {
      largura = 0;
      altura = 0;
      dedos.clear();
      arraste = null;
      pinca = null;
      toque = null;
      ultimoToque = null;
      escala = 1;
      x = 0;
      y = 0;
      imagem.style.transform = '';
      caixa.dataset.escala = '1.00';
      caixa.classList.remove('visor-aproximado');
      ajustada = true;
    },
    desligar() {
      caixa.removeEventListener('pointerdown', aoApertar);
      caixa.removeEventListener('pointermove', aoMover);
      caixa.removeEventListener('pointerup', aoSoltar);
      caixa.removeEventListener('pointercancel', aoSoltar);
      caixa.removeEventListener('wheel', aoRolar);
      caixa.removeEventListener('keydown', aoTeclar);
      imagem.removeEventListener('dragstart', semArrastarArquivo);
      imagem.removeEventListener('load', aoCarregar);
      if (observador) observador.disconnect();
    },
  };
}
