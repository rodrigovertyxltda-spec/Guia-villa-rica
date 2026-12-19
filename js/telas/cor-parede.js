// Cor da parede pela foto (pedido do dono, 19/12/2026): a pessoa tira ou escolhe uma foto do ambiente, toca na parede,
// escolhe uma cor e vê a parede pintada na foto, com a luz e a sombra que a foto tinha. Rota 'cor-parede', abre com ou
// sem obra.
//
// Tudo no aparelho: sem rede, sem IA, sem custo. As contas (escolher a parede, pincel, borracha, pintar) são de
// js/nucleo/cor-parede.js; aqui é só a tela.
//
// A foto não sai do aparelho e não é guardada: fica só na memória desta aba enquanto a tela está aberta. Sai só quando
// a pessoa toca em "Salvar ou mandar a imagem" (a folha de compartilhar do celular; sem ela, baixa o arquivo) ou em
// "Guardar nas fotos da obra" (o caminho de sempre das fotos da obra: a imagem espera na tela "Fotos da obra", como a
// foto que vem da barra de baixo, e só é gravada quando a pessoa confirma lá).
// Nada de marca de tinta nem código de catálogo: a paleta tem nomes comuns e o seletor livre de cor.

import * as N from '../nucleo/cor-parede.js';
import * as permissoes from '../permissoes.js';
import { entregarArquivo } from '../compartilhar.js';
import { html, cru, botao, nota, aviso, escolherArquivo, explica, acaoPrincipal, icone } from '../ui.js';
import { obraAtual } from './inicio/obra-atual.js';
import { guardarPendente } from './inicio/pendentes.js';

/** Rota da tela. */
export const ROTA_DA_COR = 'cor-parede';

/** O aviso que fica sempre na tela (a cor da tela não é a da lata). */
export const AVISO_DA_COR = 'A cor na tela muda com a luz e o celular: confira a amostra na loja antes de comprar.';

/** De onde a foto vem e para onde ela não vai. */
export const TEXTO_DA_PRIVACIDADE = 'A foto fica só neste aparelho e não é guardada. Ela só sai se você salvar ou mandar.';

const DICAS = Object.freeze({
  balde: 'Toque na parede que quer pintar.',
  baldeDepois: 'Toque em outra parede para somar. Se pegou demais, use "Pegar menos" ou a borracha.',
  pincel: 'Passe o dedo onde faltou tinta.',
  borracha: 'Passe o dedo onde a tinta passou do ponto.',
});

const NIVEIS = Object.freeze(['bem pouco', 'bem pouco', 'pouco', 'pouco', 'médio', 'mais', 'mais', 'bastante', 'bastante']);

/** Quantos dedos de zoom: até quantas vezes a foto aproxima. */
const APROXIMAR_ATE = 6;

/** O dedo que anda menos que isto (px da tela) é um toque, não um arrasto. */
const ANDOU = 10;

const QUALIDADE = 0.9;

// ───────────────────────── o trabalho (só na memória desta aba) ─────────────────────────

/**
 * t = { largura, altura, original: ImageData, foto: N.prepararFoto(), fundo: ImageData (as paredes já prontas),
 *       prontas: [{passos, tolerancia, cor, mascara}], atual: {passos, tolerancia, cor, mascara}, modo, raio }
 */
let t = null;
let abrindo = false;

function corDaPaleta(id) {
  return N.CORES.find((c) => c.id === id) || null;
}

function novaParede(cor, tolerancia = N.TOLERANCIA_PADRAO) {
  return { passos: [], tolerancia, cor, mascara: null };
}

function nomeDaCor(cor) {
  const c = cor && cor.id ? corDaPaleta(cor.id) : null;
  return c ? c.nome : 'Cor escolhida';
}

// ───────────────────────── abrir a foto ─────────────────────────

async function abrirImagem(arquivo) {
  if (!(arquivo instanceof Blob)) return null;
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch { /* tenta pelo <img> */ }
  }
  const endereco = URL.createObjectURL(arquivo);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = endereco;
    await img.decode();
    return img;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

/** Abre a foto na cópia de trabalho (lado maior N.LADO_DE_TRABALHO) e prepara a escolha da parede. */
async function prepararTrabalho(arquivo) {
  const fonte = await abrirImagem(arquivo);
  if (!fonte) return null;
  try {
    const w0 = fonte.width || fonte.naturalWidth;
    const h0 = fonte.height || fonte.naturalHeight;
    const tam = N.tamanhoDeTrabalho(w0, h0);
    if (!tam.largura) return null;
    const tela = document.createElement('canvas');
    tela.width = tam.largura;
    tela.height = tam.altura;
    const c = tela.getContext('2d', { willReadFrequently: true });
    c.imageSmoothingQuality = 'high';
    c.drawImage(fonte, 0, 0, tam.largura, tam.altura);
    const original = c.getImageData(0, 0, tam.largura, tam.altura);
    // Dá uma volta ao navegador antes da conta (o "Abrindo a foto" aparece).
    await new Promise((r) => setTimeout(r, 0));
    const foto = N.prepararFoto(original);
    if (!foto) return null;
    return {
      largura: tam.largura,
      altura: tam.altura,
      original,
      foto,
      fundo: null,
      bloqueio: null,
      prontas: [],
      atual: novaParede({ id: 'azul-claro', hex: corDaPaleta('azul-claro').hex }),
      modo: 'balde',
      raio: N.RAIO_PADRAO,
    };
  } finally {
    if (typeof fonte.close === 'function') fonte.close();
  }
}

// ───────────────────────── a tela ─────────────────────────

async function render(ctx) {
  ctx.acoes({
    'cor-tirar-foto': () => pegarFoto(ctx, true),
    'cor-escolher-da-galeria': () => pegarFoto(ctx, false),
  });
  if (!t) return telaInicial();
  return telaDaFoto(ctx);
}

function telaInicial() {
  return html`<div class="pilha corp" data-cor-parede="inicio">
    ${explica('Tire uma foto do cômodo, toque na parede e veja como fica com outra cor.')}
    <div class="corp-como">
      ${icone('roloNaFoto')}
      <ol class="corp-passos">
        <li>Fotografe a parede de frente, com a luz de sempre.</li>
        <li>Toque na parede que quer pintar.</li>
        <li>Escolha a cor. Segure "Ver antes" para comparar.</li>
      </ol>
    </div>
    ${abrindo ? html`<p class="mudo" data-corp-abrindo aria-live="polite">Abrindo a foto…</p>` : ''}
    ${acaoPrincipal(html`<div class="corp-origens" data-corp-origens${abrindo ? cru(' aria-busy="true"') : ''}>
      ${botao({ rotulo: 'Tirar foto', acao: 'cor-tirar-foto', icone: 'camera', largo: true })}
      ${botao({ rotulo: 'Escolher da galeria', acao: 'cor-escolher-da-galeria', icone: 'pilhaDeFotos', tipo: 'secundario', largo: true })}
    </div>`)}
    <p class="mudo pequeno corp-privado" data-corp-privado>${TEXTO_DA_PRIVACIDADE}</p>
    <p class="mudo pequeno corp-aviso" data-corp-aviso>${AVISO_DA_COR}</p>
  </div>`;
}

async function pegarFoto(ctx, camera) {
  if (abrindo) return;
  const arquivo = await escolherArquivo({ aceita: 'image/*', camera });
  if (!arquivo) return;
  abrindo = true;
  if (!t) ctx.atualizar();
  try {
    const novo = await prepararTrabalho(arquivo);
    if (!novo) {
      aviso('Esta foto não abriu. Escolha outra.', { tipo: 'erro' });
      return;
    }
    // Trocou a foto: a cor e o jeito do dedo continuam.
    if (t) {
      novo.atual.cor = t.atual.cor;
      novo.raio = t.raio;
    }
    t = novo;
  } finally {
    abrindo = false;
    ctx.atualizar();
  }
}

function botaoDeModo(modo, rotulo, nomeDoIcone) {
  const ligado = t.modo === modo;
  return html`<button class="botao botao-secundario corp-modo" type="button" data-acao="cor-modo" data-modo="${modo}" aria-pressed="${ligado ? 'true' : 'false'}">${icone(nomeDoIcone)}<span>${rotulo}</span></button>`;
}

function htmlDaPaleta() {
  const escolhida = t.atual.cor;
  return html`<ul class="corp-paleta" data-corp-paleta>
    ${N.CORES.map((c) => html`<li><button class="corp-amostra" type="button" data-acao="cor-escolher" data-cor="${c.id}" aria-pressed="${escolhida && escolhida.id === c.id ? 'true' : 'false'}" aria-label="${c.nome}"><span class="corp-tinta" data-tinta="${c.hex}" aria-hidden="true"></span><span class="corp-nome">${c.nome}</span></button></li>`)}
  </ul>`;
}

async function telaDaFoto(ctx) {
  // A obra atual: "Guardar nas fotos da obra" só aparece com uma obra onde a pessoa manda foto.
  let obra = null;
  try {
    const { atual } = await obraAtual();
    if (atual && atual.obra && atual.obra.situacao !== 'fechada') {
      const perm = await permissoes.contexto(atual.obra.id);
      if (perm.detalhe('mandarFoto').ok) obra = atual.obra;
    }
  } catch { /* sem obra: o botão não aparece */ }
  const livre = t.atual.cor && !t.atual.cor.id ? t.atual.cor.hex : '#A8C7E2';
  ctx.mostrar(html`<div class="pilha corp" data-cor-parede="foto">
    <p class="corp-dica" data-corp-dica aria-live="polite">${dicaAgora()}</p>
    <div class="corp-palco" data-corp-palco>
      <div class="corp-camada" data-corp-camada>
        <canvas class="corp-tela" data-corp-tela width="${t.largura}" height="${t.altura}" role="img" aria-label="A foto com a parede pintada"></canvas>
        <canvas class="corp-traco" data-corp-traco width="${t.largura}" height="${t.altura}" aria-hidden="true"></canvas>
      </div>
      <button class="corp-inteira" type="button" data-acao="cor-ver-inteira" data-corp-inteira hidden>Ver a foto inteira</button>
    </div>
    <div class="corp-linha" data-corp-antes-linha>
      <button class="botao botao-secundario corp-antes" type="button" data-corp-antes aria-pressed="false">${icone('olho')}<span>Segure para ver antes</span></button>
      <button class="botao botao-secundario corp-desfazer" type="button" data-acao="cor-desfazer" data-corp-desfazer>${icone('voltar')}<span>Desfazer</span></button>
    </div>
    <section class="corp-bloco" aria-labelledby="corp-titulo-dedo">
      <h2 class="corp-titulo" id="corp-titulo-dedo">O dedo</h2>
      <div class="corp-modos" role="group" aria-label="O que o dedo faz" data-corp-modos>
        ${botaoDeModo('balde', 'Tocar na parede', 'roloNaFoto')}
        ${botaoDeModo('pincel', 'Pincel', 'lapis')}
        ${botaoDeModo('borracha', 'Borracha', 'lixeira')}
      </div>
      <div class="corp-linha" data-corp-tolerancia>
        <button class="botao botao-secundario" type="button" data-acao="cor-menos">${icone('menos')}<span>Pegar menos</span></button>
        <button class="botao botao-secundario" type="button" data-acao="cor-mais">${icone('mais')}<span>Pegar mais</span></button>
      </div>
      <p class="mudo pequeno corp-nivel" data-corp-nivel>${textoDoNivel()}</p>
      <div class="corp-linha corp-raio" data-corp-raio${t.modo === 'balde' ? cru(' hidden') : ''}>
        <button class="botao botao-secundario" type="button" data-acao="cor-raio-menor" aria-label="Pincel mais fino">${icone('menos')}<span>Mais fino</span></button>
        <button class="botao botao-secundario" type="button" data-acao="cor-raio-maior" aria-label="Pincel mais grosso">${icone('mais')}<span>Mais grosso</span></button>
      </div>
    </section>
    <section class="corp-bloco" aria-labelledby="corp-titulo-cor">
      <h2 class="corp-titulo" id="corp-titulo-cor">A cor <span class="mudo corp-cor-agora" data-corp-cor-agora>${nomeDaCor(t.atual.cor)}${t.prontas.length ? ` · parede ${t.prontas.length + 1}` : ''}</span></h2>
      ${htmlDaPaleta()}
      <label class="corp-livre">
        <span>Outra cor</span>
        <input type="color" data-mudou="cor-livre" data-corp-livre value="${livre}">
      </label>
      ${botao({ rotulo: 'Pintar outra parede com outra cor', acao: 'cor-outra-parede', icone: 'mais', tipo: 'secundario', largo: true })}
    </section>
    ${nota({ tipo: 'info', texto: AVISO_DA_COR })}
    ${acaoPrincipal(botao({ rotulo: 'Salvar ou mandar a imagem', acao: 'cor-salvar', icone: 'compartilhar', largo: true }))}
    ${obra ? botao({ rotulo: 'Guardar nas fotos da obra', acao: 'cor-guardar-na-obra', icone: 'filme', tipo: 'secundario', largo: true, dados: { obra: obra.id } }) : ''}
    <div class="corp-linha">
      ${botao({ rotulo: 'Tirar outra foto', acao: 'cor-tirar-foto', icone: 'camera', tipo: 'texto' })}
      ${botao({ rotulo: 'Da galeria', acao: 'cor-escolher-da-galeria', icone: 'pilhaDeFotos', tipo: 'texto' })}
    </div>
    <p class="mudo pequeno corp-privado" data-corp-privado>${TEXTO_DA_PRIVACIDADE}</p>
  </div>`);
  const raiz = ctx.raiz;
  pintarAmostras(raiz);
  const tela = montarPalco(ctx, raiz);
  ctx.aoSair(() => tela.desligar());
  ctx.acoes({
    'cor-modo': (el) => {
      t.modo = ['balde', 'pincel', 'borracha'].includes(el.dataset.modo) ? el.dataset.modo : 'balde';
      atualizarControles(raiz);
    },
    'cor-menos': () => mudarTolerancia(raiz, tela, -1),
    'cor-mais': () => mudarTolerancia(raiz, tela, 1),
    'cor-raio-menor': () => mudarRaio(-1),
    'cor-raio-maior': () => mudarRaio(1),
    'cor-desfazer': () => desfazer(raiz, tela),
    'cor-escolher': (el) => {
      const c = corDaPaleta(el.dataset.cor);
      if (!c) return;
      t.atual.cor = { id: c.id, hex: c.hex };
      tela.desenhar(true);
      atualizarControles(raiz);
    },
    'cor-livre': (el) => {
      const rgb = N.hexParaRgb(el.value);
      if (!rgb) return;
      t.atual.cor = { id: null, hex: N.rgbParaHex(rgb) };
      tela.desenhar(true);
      atualizarControles(raiz);
    },
    'cor-outra-parede': () => outraParede(raiz, tela),
    'cor-ver-inteira': () => tela.verInteira(),
    'cor-salvar': () => salvar(),
    'cor-guardar-na-obra': (el) => guardarNaObra(ctx, el.dataset.obra),
  });
  ligarAntes(raiz, tela);
  atualizarControles(raiz);
}

function dicaAgora() {
  if (!t) return DICAS.balde;
  if (t.modo === 'pincel') return DICAS.pincel;
  if (t.modo === 'borracha') return DICAS.borracha;
  return t.atual.passos.length || t.prontas.length ? DICAS.baldeDepois : DICAS.balde;
}

function nivelDaTolerancia(tol) {
  return Math.max(0, Math.min(NIVEIS.length - 1, Math.round((tol - 2) / N.PASSO_DA_TOLERANCIA)));
}

function textoDoNivel() {
  return `Pegando: ${NIVEIS[nivelDaTolerancia(t.atual.tolerancia)]}.`;
}

/** As amostras de cor: a cor entra pelo estilo do elemento (a política de segurança não deixa estilo no HTML). */
function pintarAmostras(raiz) {
  for (const el of raiz.querySelectorAll('[data-tinta]')) el.style.backgroundColor = el.dataset.tinta;
}

function atualizarControles(raiz) {
  if (!t) return;
  const dica = raiz.querySelector('[data-corp-dica]');
  if (dica) dica.textContent = dicaAgora();
  for (const b of raiz.querySelectorAll('[data-acao="cor-modo"]')) b.setAttribute('aria-pressed', b.dataset.modo === t.modo ? 'true' : 'false');
  for (const b of raiz.querySelectorAll('[data-acao="cor-escolher"]')) b.setAttribute('aria-pressed', t.atual.cor && t.atual.cor.id === b.dataset.cor ? 'true' : 'false');
  const raio = raiz.querySelector('[data-corp-raio]');
  if (raio) raio.hidden = t.modo === 'balde';
  const nivel = raiz.querySelector('[data-corp-nivel]');
  if (nivel) nivel.textContent = textoDoNivel();
  const agora = raiz.querySelector('[data-corp-cor-agora]');
  if (agora) agora.textContent = `${nomeDaCor(t.atual.cor)}${t.prontas.length ? ` · parede ${t.prontas.length + 1}` : ''}`;
  const desfazer = raiz.querySelector('[data-corp-desfazer]');
  if (desfazer) desfazer.disabled = !t.atual.passos.length && !t.prontas.length;
  const palco = raiz.querySelector('[data-corp-palco]');
  if (palco) palco.dataset.dedo = t.modo;
}

function mudarTolerancia(raiz, tela, sinal) {
  const antes = t.atual.tolerancia;
  const nova = Math.max(2, Math.min(98, antes + sinal * N.PASSO_DA_TOLERANCIA));
  if (nova === antes) {
    aviso(sinal > 0 ? 'Já está pegando o máximo. Use o pincel onde faltou.' : 'Já está pegando o mínimo. Use a borracha onde sobrou.', { tipo: 'info' });
    return;
  }
  t.atual.tolerancia = nova;
  if (t.atual.passos.some((p) => p.tipo === 'toque')) {
    const r = N.refazerMascara(t.foto, t.atual.passos, nova, bloqueio());
    t.atual.mascara = r.mascara;
    if (r.falhas.some((f) => f.motivo === 'grande-demais')) aviso(N.textoDoMotivo('grande-demais'), { tipo: 'info' });
    tela.desenhar(true);
  }
  atualizarControles(raiz);
}

function mudarRaio(sinal) {
  const fator = sinal > 0 ? 1.5 : 1 / 1.5;
  t.raio = Math.round(Math.max(N.RAIO_MINIMO + 1, Math.min(N.RAIO_MAXIMO, t.raio * fator)));
  aviso(`Pincel de ${t.raio <= 8 ? 'ponta fina' : t.raio <= 30 ? 'ponta média' : 'ponta grossa'}.`, { tipo: 'info' });
}

function desfazer(raiz, tela) {
  if (t.atual.passos.length) {
    t.atual.passos.pop();
    t.atual.mascara = t.atual.passos.length ? N.refazerMascara(t.foto, t.atual.passos, t.atual.tolerancia, bloqueio()).mascara : null;
  } else if (t.prontas.length) {
    // A parede de antes volta a ser a de agora (com a cor dela).
    t.atual = t.prontas.pop();
    t.fundo = null;
    t.bloqueio = null;
  } else {
    return;
  }
  tela.desenhar(true);
  atualizarControles(raiz);
}

function outraParede(raiz, tela) {
  if (!t.atual.mascara || !N.contar(t.atual.mascara)) {
    aviso('Pinte uma parede antes. Toque na parede da foto.', { tipo: 'info' });
    return;
  }
  t.prontas.push(t.atual);
  t.fundo = null;
  t.bloqueio = null;
  const usadas = new Set([...t.prontas.map((p) => p.cor && p.cor.id)]);
  const proxima = N.CORES.find((c) => !usadas.has(c.id) && c.id !== 'branco') || N.CORES[0];
  t.atual = novaParede({ id: proxima.id, hex: proxima.hex }, t.atual.tolerancia);
  t.modo = 'balde';
  tela.desenhar(true);
  atualizarControles(raiz);
  aviso('Toque na outra parede e escolha a cor dela.', { tipo: 'info' });
}

// ───────────────────────── o desenho ─────────────────────────

/** As paredes que já têm cor (o toque da parede de agora não entra nelas), guardado até mudar. */
function bloqueio() {
  if (!t.prontas.length) return null;
  if (t.bloqueio) return t.bloqueio;
  const b = new Uint8Array(t.largura * t.altura);
  for (const p of t.prontas) if (p.mascara) for (let i = 0; i < b.length; i++) if (p.mascara[i]) b[i] = 255;
  t.bloqueio = b;
  return b;
}

/** As paredes prontas, juntas sobre a foto (guardado até mudar). */
function fundoPronto() {
  if (t.fundo) return t.fundo;
  const fundo = new ImageData(new Uint8ClampedArray(t.original.data), t.largura, t.altura);
  for (const p of t.prontas) if (p.mascara) N.pintar(t.original, p.mascara, p.cor.hex, { saida: fundo });
  t.fundo = fundo;
  return fundo;
}

/** A foto com todas as paredes pintadas (ImageData). */
function resultado() {
  const fundo = fundoPronto();
  const saida = new ImageData(new Uint8ClampedArray(fundo.data), t.largura, t.altura);
  if (t.atual.mascara && t.atual.cor) N.pintar(t.original, t.atual.mascara, t.atual.cor.hex, { saida });
  return saida;
}

function montarPalco(ctx, raiz) {
  const palco = raiz.querySelector('[data-corp-palco]');
  const camada = raiz.querySelector('[data-corp-camada]');
  const tela = raiz.querySelector('[data-corp-tela]');
  const traco = raiz.querySelector('[data-corp-traco]');
  const inteira = raiz.querySelector('[data-corp-inteira]');
  const c = tela.getContext('2d');
  const ct = traco.getContext('2d');
  let ultimo = null; // o resultado desenhado por último
  let antes = false;
  let desligado = false;
  // Zoom: escala e deslocamento (px da tela) da camada dentro do palco.
  let zoom = 1;
  let dx = 0;
  let dy = 0;
  // A foto original num canvas (a borracha mostra o original enquanto o dedo passa).
  const original = document.createElement('canvas');
  original.width = t.largura;
  original.height = t.altura;
  original.getContext('2d').putImageData(t.original, 0, 0);

  function desenhar(refazer = false) {
    if (desligado) return;
    if (antes) {
      c.putImageData(t.original, 0, 0);
      return;
    }
    if (refazer || !ultimo) ultimo = resultado();
    c.putImageData(ultimo, 0, 0);
  }

  function aplicarZoom() {
    const w = palco.clientWidth;
    const h = palco.clientHeight;
    // Não deixa a foto sair do palco.
    dx = Math.min(0, Math.max(w - w * zoom, dx));
    dy = Math.min(0, Math.max(h - h * zoom, dy));
    camada.style.transform = zoom === 1 ? '' : `translate(${dx}px, ${dy}px) scale(${zoom})`;
    inteira.hidden = zoom === 1;
    palco.dataset.zoom = zoom === 1 ? 'nao' : 'sim';
  }

  function zoomEm(px, py, novo) {
    const z = Math.max(1, Math.min(APROXIMAR_ATE, novo));
    // O ponto (px, py) do palco fica no mesmo lugar.
    dx = px - ((px - dx) * z) / zoom;
    dy = py - ((py - dy) * z) / zoom;
    zoom = z;
    if (zoom === 1) { dx = 0; dy = 0; }
    aplicarZoom();
  }

  /** Ponto da tela → pixel da foto (a conta do getBoundingClientRect já leva o zoom). */
  function pontoDaFoto(ev) {
    const r = tela.getBoundingClientRect();
    return {
      x: ((ev.clientX - r.left) / r.width) * t.largura,
      y: ((ev.clientY - r.top) / r.height) * t.altura,
    };
  }

  function pontoDoPalco(ev) {
    const r = palco.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }

  // ───── traço do pincel e da borracha (prévia por cima; a máscara muda quando o dedo sai) ─────
  let tracoAtual = null;

  function previaDoTraco() {
    ct.clearRect(0, 0, t.largura, t.altura);
    if (!tracoAtual || !tracoAtual.pontos.length) return;
    const { pontos, raio } = tracoAtual;
    // Os mesmos carimbos que o núcleo passa (um círculo a cada terço do raio pelo caminho).
    ct.save();
    ct.beginPath();
    const carimbo = (x, y) => {
      ct.moveTo(x + raio, y);
      ct.arc(x, y, raio, 0, Math.PI * 2);
    };
    carimbo(pontos[0].x, pontos[0].y);
    const passo = Math.max(1, raio / 3);
    for (let i = 1; i < pontos.length; i++) {
      const a = pontos[i - 1];
      const b = pontos[i];
      const vezes = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / passo);
      for (let k = 1; k <= vezes; k++) carimbo(a.x + ((b.x - a.x) * k) / vezes, a.y + ((b.y - a.y) * k) / vezes);
    }
    if (tracoAtual.tipo === 'borracha') {
      // A borracha mostra a foto original por onde o dedo passa.
      ct.clip();
      ct.drawImage(original, 0, 0);
    } else {
      ct.fillStyle = (t.atual.cor && t.atual.cor.hex) || '#A8C7E2';
      ct.globalAlpha = 0.75;
      ct.fill();
    }
    ct.restore();
  }

  function terminarTraco() {
    const tr = tracoAtual;
    tracoAtual = null;
    if (!tr || !tr.pontos.length) {
      ct.clearRect(0, 0, t.largura, t.altura);
      return;
    }
    if (!t.atual.mascara) t.atual.mascara = new Uint8Array(t.largura * t.altura);
    const mudou = N.passarPincel(t.atual.mascara, t.largura, t.altura, tr.pontos, tr.raio, tr.tipo === 'pincel' ? 255 : 0);
    ct.clearRect(0, 0, t.largura, t.altura);
    if (mudou) {
      t.atual.passos.push({ tipo: tr.tipo, pontos: tr.pontos, raio: tr.raio });
      desenhar(true);
      atualizarControles(raiz);
    } else if (tr.tipo === 'borracha' && !N.contar(t.atual.mascara) && t.prontas.length) {
      aviso('A borracha tira só a tinta da parede de agora. Toque em "Desfazer" para voltar à parede de antes.', { tipo: 'info' });
    }
  }

  // ───── toque na parede ─────
  function tocar(p) {
    const r = N.escolherParede(t.foto, p.x, p.y, { tolerancia: t.atual.tolerancia, mascara: t.atual.mascara, bloqueio: bloqueio() });
    if (!r.ok) {
      aviso(N.textoDoMotivo(r.motivo), { tipo: 'info' });
      return;
    }
    if (!r.novos) {
      aviso('Esta parte já está pintada. Toque em outra parede, ou use "Pegar mais".', { tipo: 'info' });
      return;
    }
    t.atual.passos.push({ tipo: 'toque', x: Math.floor(p.x), y: Math.floor(p.y) });
    t.atual.mascara = r.mascara;
    desenhar(true);
    atualizarControles(raiz);
  }

  // ───── dedos e mouse ─────
  const dedos = new Map(); // pointerId → {x, y} no palco
  let gesto = null; // {tipo: 'toque'|'traco'|'arrasto'|'pinca', ...}

  function aoDescer(ev) {
    if (ev.button !== undefined && ev.button > 0) return;
    palco.setPointerCapture?.(ev.pointerId);
    dedos.set(ev.pointerId, pontoDoPalco(ev));
    if (dedos.size === 2) {
      // Dois dedos: pinça (o traço que começou não vale).
      tracoAtual = null;
      ct.clearRect(0, 0, t.largura, t.altura);
      const [a, b] = [...dedos.values()];
      gesto = { tipo: 'pinca', dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom, meio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dx, dy };
      return;
    }
    if (dedos.size > 2) return;
    const inicio = pontoDoPalco(ev);
    if (t.modo === 'pincel' || t.modo === 'borracha') {
      tracoAtual = { tipo: t.modo, raio: t.raio, pontos: [pontoDaFoto(ev)] };
      gesto = { tipo: 'traco', inicio };
      previaDoTraco();
    } else {
      gesto = { tipo: 'toque', inicio, dx, dy, ponto: pontoDaFoto(ev) };
    }
    ev.preventDefault();
  }

  function aoMover(ev) {
    if (!dedos.has(ev.pointerId)) return;
    dedos.set(ev.pointerId, pontoDoPalco(ev));
    if (!gesto) return;
    if (gesto.tipo === 'pinca' && dedos.size >= 2) {
      const [a, b] = [...dedos.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Volta ao começo da pinça e aplica escala e arrasto de uma vez.
      zoom = gesto.zoom;
      dx = gesto.dx + (meio.x - gesto.meio.x);
      dy = gesto.dy + (meio.y - gesto.meio.y);
      zoomEm(meio.x, meio.y, gesto.zoom * (dist / gesto.dist));
      return;
    }
    const agora = pontoDoPalco(ev);
    if (gesto.tipo === 'traco' && tracoAtual) {
      tracoAtual.pontos.push(pontoDaFoto(ev));
      previaDoTraco();
      return;
    }
    if (gesto.tipo === 'toque' || gesto.tipo === 'arrasto') {
      const andou = Math.hypot(agora.x - gesto.inicio.x, agora.y - gesto.inicio.y);
      if (gesto.tipo === 'toque' && andou > ANDOU) gesto.tipo = 'arrasto';
      if (gesto.tipo === 'arrasto' && zoom > 1) {
        dx = gesto.dx + agora.x - gesto.inicio.x;
        dy = gesto.dy + agora.y - gesto.inicio.y;
        aplicarZoom();
      }
    }
  }

  function aoSubir(ev) {
    if (!dedos.has(ev.pointerId)) return;
    dedos.delete(ev.pointerId);
    if (!gesto) return;
    if (gesto.tipo === 'pinca') {
      if (dedos.size === 0) gesto = null;
      return;
    }
    const g = gesto;
    gesto = null;
    if (ev.type === 'pointercancel') {
      tracoAtual = null;
      ct.clearRect(0, 0, t.largura, t.altura);
      return;
    }
    if (g.tipo === 'traco') terminarTraco();
    else if (g.tipo === 'toque') tocar(g.ponto);
  }

  function aoRolar(ev) {
    // Roda do mouse: aproxima onde está a seta.
    ev.preventDefault();
    const p = pontoDoPalco(ev);
    zoomEm(p.x, p.y, zoom * (ev.deltaY < 0 ? 1.25 : 0.8));
  }

  palco.addEventListener('pointerdown', aoDescer);
  palco.addEventListener('pointermove', aoMover);
  palco.addEventListener('pointerup', aoSubir);
  palco.addEventListener('pointercancel', aoSubir);
  palco.addEventListener('wheel', aoRolar, { passive: false });
  const aoMudarTamanho = () => aplicarZoom();
  window.addEventListener('resize', aoMudarTamanho);

  desenhar(true);

  return {
    desenhar,
    mostrarAntes(sim) {
      antes = Boolean(sim);
      palco.dataset.antes = antes ? 'sim' : 'nao';
      desenhar(false);
    },
    verInteira() {
      zoom = 1; dx = 0; dy = 0;
      aplicarZoom();
    },
    desligar() {
      desligado = true;
      palco.removeEventListener('wheel', aoRolar);
      window.removeEventListener('resize', aoMudarTamanho);
    },
  };
}

/** "Segure para ver antes": enquanto o dedo (ou a tecla) segura, a foto original. */
function ligarAntes(raiz, tela) {
  const b = raiz.querySelector('[data-corp-antes]');
  if (!b) return;
  const ligar = (sim) => {
    b.setAttribute('aria-pressed', sim ? 'true' : 'false');
    tela.mostrarAntes(sim);
  };
  b.addEventListener('pointerdown', (ev) => {
    b.setPointerCapture?.(ev.pointerId);
    ligar(true);
  });
  for (const nome of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(nome, () => ligar(false));
  b.addEventListener('keydown', (ev) => {
    if ((ev.key === ' ' || ev.key === 'Enter') && !ev.repeat) {
      ev.preventDefault();
      ligar(true);
    }
  });
  b.addEventListener('keyup', (ev) => {
    if (ev.key === ' ' || ev.key === 'Enter') ligar(false);
  });
  b.addEventListener('blur', () => ligar(false));
  b.addEventListener('contextmenu', (ev) => ev.preventDefault());
}

// ───────────────────────── salvar, mandar, guardar ─────────────────────────

function imagemPronta() {
  const tela = document.createElement('canvas');
  tela.width = t.largura;
  tela.height = t.altura;
  tela.getContext('2d').putImageData(resultado(), 0, 0);
  return new Promise((resolver) => tela.toBlob(resolver, 'image/jpeg', QUALIDADE));
}

async function salvar() {
  if (!t) return;
  if (!t.atual.mascara && !t.prontas.length) {
    aviso('Toque na parede para pintar antes de salvar.', { tipo: 'info' });
    return;
  }
  const blob = await imagemPronta();
  if (!blob) {
    aviso('Não deu para montar a imagem. Tente de novo.', { tipo: 'erro' });
    return;
  }
  const r = await entregarArquivo({
    blob,
    nome: 'cor-da-parede.jpg',
    titulo: 'Cor da parede',
    texto: `Simulação de cor pela foto. ${AVISO_DA_COR}`,
  });
  if (r.como === 'compartilhado') aviso('Pronto. A imagem foi mandada.', { tipo: 'ok' });
  else if (r.como === 'baixado') aviso('A imagem foi salva neste aparelho.', { tipo: 'ok' });
}

async function guardarNaObra(ctx, obraId) {
  if (!t || !/^[a-z0-9]+$/.test(String(obraId || ''))) return;
  if (!t.atual.mascara && !t.prontas.length) {
    aviso('Toque na parede para pintar antes de guardar.', { tipo: 'info' });
    return;
  }
  // A porta confere na hora do toque (papel, obra fechada).
  const perm = await permissoes.contexto(obraId);
  const pode = perm.detalhe('mandarFoto');
  if (!pode.ok) {
    aviso(pode.texto || 'Você não pode guardar foto nesta obra.', { tipo: 'erro' });
    return;
  }
  const blob = await imagemPronta();
  if (!blob) {
    aviso('Não deu para montar a imagem. Tente de novo.', { tipo: 'erro' });
    return;
  }
  let arquivo = blob;
  try {
    arquivo = new File([blob], 'cor-da-parede.jpg', { type: 'image/jpeg' });
  } catch { /* sem File: vai o blob */ }
  // O caminho de sempre das fotos da obra: a imagem espera na tela "Fotos da obra" e só é gravada lá.
  guardarPendente('foto-da-obra', obraId, arquivo);
  ctx.ir(`obra-${obraId}-fotografar`);
}

/** Esquece a foto (a tela de testes e quem sai do app). */
export function esquecerFoto() {
  t = null;
  abrindo = false;
}

// ───────────────────────── rotas ─────────────────────────

export const rotas = [
  { padrao: /^cor-parede$/, titulo: 'Cor da parede pela foto', simulado: false, exemplo: false, render },
];
