// Portão na foto (pedido do dono, 19/12/2026: "frentes de casa nas imagens reais"): a pessoa tira ou escolhe a foto da
// frente da casa, arrasta os 4 cantos até o vão do portão, escolhe o modelo e a cor e vê o portão ali, em perspectiva.
// Rotas 'portao-na-foto' e 'portao-na-foto-<modelo>' (já com o modelo escolhido, vindo do catálogo). Abre com ou sem
// obra.
//
// Tudo no aparelho: sem rede, sem IA, sem custo. As contas (cantos, homografia, desenhar sobre a foto) são de
// js/nucleo/portao-na-foto.js; o desenho do portão, de js/nucleo/portoes.js; aqui é só a tela.
//
// A foto não sai do aparelho e não é guardada: fica só na memória desta aba enquanto a tela está aberta. Sai só quando
// a pessoa toca em "Salvar ou mandar a imagem" (a folha de compartilhar do celular; sem ela, baixa o arquivo) ou em
// "Guardar nas fotos da obra" (o caminho de sempre das fotos da obra, como na "Cor da parede pela foto": a imagem
// espera na tela "Fotos da obra" e só é gravada quando a pessoa confirma lá).
//
// Os cantos são botões de verdade (44 px): arrastam com o dedo ou o mouse e andam com as setas do teclado; um toque na
// foto leva o canto mais perto para ali. Dois dedos (ou a roda do mouse) aproximam a foto. Enquanto um canto anda, a
// lupa mostra a foto de perto em volta dele.

import * as N from '../nucleo/portao-na-foto.js';
import * as C from '../nucleo/portoes.js';
import * as permissoes from '../permissoes.js';
import { entregarArquivo } from '../compartilhar.js';
import { html, cru, botao, nota, aviso, escolherArquivo, explica, acaoPrincipal, icone } from '../ui.js';
import { obraAtual } from './inicio/obra-atual.js';
import { guardarPendente } from './inicio/pendentes.js';

/** Rota da tela. */
export const ROTA_DO_PORTAO_NA_FOTO = 'portao-na-foto';

/** De onde a foto vem e para onde ela não vai. */
export const TEXTO_DA_PRIVACIDADE = 'A foto fica só neste aparelho e não é guardada. Ela só sai se você salvar ou mandar.';

/** O aviso que fica sempre na tela. */
export const AVISO_DO_DESENHO = 'É uma ideia de como fica. A medida, o modelo e a cor de verdade você combina com o serralheiro.';

const DICA_DOS_CANTOS = 'Arraste os 4 círculos até os cantos do vão do portão.';

/** Até quantas vezes a foto aproxima. */
const APROXIMAR_ATE = 6;

/** O dedo que anda menos que isto (px da tela) é um toque, não um arrasto. */
const ANDOU = 10;

const QUALIDADE = 0.9;
const LUPA = 120;
const AUMENTO_DA_LUPA = 3;

// ───────────────────────── o trabalho (só na memória desta aba) ─────────────────────────

/** t = { largura, altura, original: ImageData, cantos, modelo, cor: {id, hex}, textura, chave, cantosEscondidos } */
let t = null;
let abrindo = false;
/** O modelo pedido pela rota antes de a foto abrir. */
let modeloPedido = null;

function corDaPaleta(id) {
  return C.CORES_DO_PORTAO.find((c) => c.id === id) || null;
}

function corDeComeco(modelo) {
  const c = corDaPaleta(C.modeloDe(modelo).cor) || C.CORES_DO_PORTAO[0];
  return { id: c.id, hex: c.hex };
}

const NOMES_DOS_MODELOS = Object.freeze({
  basculante: 'Basculante',
  'de-correr': 'De correr',
  'de-abrir': 'De abrir',
  pivotante: 'Pivotante',
  social: 'Social',
  gradil: 'Gradil',
  lambril: 'Lambril',
  'chapa-recortada': 'Com recorte',
  madeira: 'Madeira',
  'vidro-aluminio': 'Vidro',
});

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
    const modelo = modeloPedido && C.modeloDe(modeloPedido) ? modeloPedido : 'de-correr';
    return {
      largura: tam.largura,
      altura: tam.altura,
      original,
      cantos: N.cantosDeComeco(tam.largura, tam.altura),
      modelo,
      cor: corDeComeco(modelo),
      textura: null,
      chave: '',
      cantosEscondidos: false,
    };
  } finally {
    if (typeof fonte.close === 'function') fonte.close();
  }
}

/** O portão (modelo, cor, proporção do vão) virado imagem, para ir em perspectiva sobre a foto. */
async function fazerTextura(modelo, hex, proporcao) {
  const tam = N.tamanhoDoPortao(proporcao);
  const altura = C.ALTURA_DO_DESENHO;
  const svg = C.svgDoPortao(modelo, { largura: altura * proporcao, altura, cor: hex, pixelsLargura: tam.largura, pixelsAltura: tam.altura });
  if (!svg) return null;
  const endereco = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    img.src = endereco;
    await img.decode();
    const tela = document.createElement('canvas');
    tela.width = tam.largura;
    tela.height = tam.altura;
    const c = tela.getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0, tam.largura, tam.altura);
    return c.getImageData(0, 0, tam.largura, tam.altura);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

function chaveDaTextura() {
  // A proporção anda em degraus de 5%: o desenho não refaz a cada pixel que o canto anda.
  const p = N.proporcaoDoVao(t.cantos);
  const degrau = Math.round(Math.log(p) / Math.log(1.05));
  return `${t.modelo}|${t.cor.hex}|${degrau}`;
}

/** Refaz a imagem do portão quando o modelo, a cor ou a proporção do vão mudam. Devolve true quando mudou. */
async function garantirTextura() {
  if (!t) return false;
  const chave = chaveDaTextura();
  if (chave === t.chave && t.textura) return false;
  const pedido = t;
  const textura = await fazerTextura(t.modelo, t.cor.hex, N.proporcaoDoVao(t.cantos));
  if (t !== pedido || chaveDaTextura() !== chave) return false; // a foto ou a escolha mudou no meio
  if (!textura) return false;
  t.textura = textura;
  t.chave = chave;
  return true;
}

// ───────────────────────── a tela ─────────────────────────

async function render(ctx, modelo) {
  if (modelo && C.modeloDe(modelo)) {
    modeloPedido = modelo;
    if (t && t.modelo !== modelo) {
      t.modelo = modelo;
      t.cor = corDeComeco(modelo);
    }
  }
  ctx.acoes({
    'pnf-tirar-foto': () => pegarFoto(ctx, true),
    'pnf-escolher-da-galeria': () => pegarFoto(ctx, false),
  });
  if (!t) return telaInicial();
  return telaDaFoto(ctx);
}

function telaInicial() {
  const nome = modeloPedido ? NOMES_DOS_MODELOS[modeloPedido] : '';
  return html`<div class="pilha pnf" data-portao-na-foto="inicio">
    ${explica('Tire uma foto da frente da casa, marque o vão e veja como fica o portão.')}
    <div class="pnf-como">
      ${icone('portaoNaFoto')}
      <ol class="pnf-passos">
        <li>Fotografe a frente da casa de frente, com o vão do portão inteiro na foto.</li>
        <li>Arraste os 4 círculos até os cantos do vão.</li>
        <li>Escolha o modelo${nome ? html` (começa no <strong>${nome}</strong>)` : ''} e a cor.</li>
      </ol>
    </div>
    ${abrindo ? html`<p class="mudo" data-pnf-abrindo aria-live="polite">Abrindo a foto…</p>` : ''}
    ${acaoPrincipal(html`<div class="pnf-origens" data-pnf-origens${abrindo ? cru(' aria-busy="true"') : ''}>
      ${botao({ rotulo: 'Tirar foto', acao: 'pnf-tirar-foto', icone: 'camera', largo: true })}
      ${botao({ rotulo: 'Escolher da galeria', acao: 'pnf-escolher-da-galeria', icone: 'pilhaDeFotos', tipo: 'secundario', largo: true })}
    </div>`)}
    <p class="mudo pequeno pnf-privado" data-pnf-privado>${TEXTO_DA_PRIVACIDADE}</p>
    <div class="pnf-atalhos">
      ${botao({ rotulo: 'Ver os modelos de portão', href: '#portoes', tipo: 'texto', icone: 'portao' })}
      ${botao({ rotulo: 'Cor da fachada pela foto', href: '#cor-parede', tipo: 'texto', icone: 'roloNaFoto' })}
    </div>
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
    // Trocou a foto: o modelo e a cor continuam.
    if (t) {
      novo.modelo = t.modelo;
      novo.cor = t.cor;
    }
    t = novo;
    await garantirTextura();
  } finally {
    abrindo = false;
    ctx.atualizar();
  }
}

function htmlDosModelos() {
  return html`${C.MODELOS.map((m) => {
    const ligado = t.modelo === m.id;
    const desenho = C.desenhoDoPortao(m.id, { largura: 300, altura: 210, cor: t.cor.hex });
    return html`<li><button class="pnf-modelo" type="button" data-acao="pnf-modelo" data-modelo="${m.id}" aria-pressed="${ligado ? 'true' : 'false'}">
      <svg class="pnf-modelo-desenho" viewBox="-4 -4 308 218" aria-hidden="true" focusable="false">${cru(desenho)}</svg>
      <span class="pnf-modelo-nome">${NOMES_DOS_MODELOS[m.id]}</span>
    </button></li>`;
  })}`;
}

function htmlDaPaleta() {
  return html`<ul class="corp-paleta pnf-paleta" data-pnf-paleta>
    ${C.CORES_DO_PORTAO.map((c) => html`<li><button class="corp-amostra" type="button" data-acao="pnf-cor" data-cor="${c.id}" aria-pressed="${t.cor.id === c.id ? 'true' : 'false'}" aria-label="${c.nome}"><span class="corp-tinta" data-tinta="${c.hex}" aria-hidden="true"></span><span class="corp-nome">${c.nome}</span></button></li>`)}
  </ul>`;
}

const ORDINAIS = ['1', '2', '3', '4'];

async function telaDaFoto(ctx) {
  let obra = null;
  try {
    const { atual } = await obraAtual();
    if (atual && atual.obra && atual.obra.situacao !== 'fechada') {
      const perm = await permissoes.contexto(atual.obra.id);
      if (perm.detalhe('mandarFoto').ok) obra = atual.obra;
    }
  } catch { /* sem obra: o botão não aparece */ }
  if (!t) return;
  const livre = t.cor.id ? '#6C6F72' : t.cor.hex;
  ctx.mostrar(html`<div class="pilha pnf" data-portao-na-foto="foto">
    <p class="pnf-dica" data-pnf-dica role="status" aria-live="polite">${DICA_DOS_CANTOS}</p>
    <div class="pnf-palco" data-pnf-palco>
      <div class="pnf-camada" data-pnf-camada>
        <canvas class="pnf-tela" data-pnf-tela width="${t.largura}" height="${t.altura}" role="img" aria-label="A foto com o portão desenhado no vão"></canvas>
        <svg class="pnf-linhas" data-pnf-linhas viewBox="0 0 ${t.largura} ${t.altura}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><polygon data-pnf-contorno points=""/></svg>
      </div>
      <div class="pnf-cantos" data-pnf-cantos>
        ${N.NOMES_DOS_CANTOS.map((nome, i) => html`<button class="pnf-canto" type="button" data-pnf-canto="${i}" aria-label="${`Mover o ${nome} do vão. Use as setas do teclado.`}"><span class="pnf-canto-anel" aria-hidden="true">${ORDINAIS[i]}</span></button>`)}
      </div>
      <canvas class="pnf-lupa" data-pnf-lupa width="${LUPA}" height="${LUPA}" aria-hidden="true" hidden></canvas>
      <button class="pnf-inteira" type="button" data-acao="pnf-ver-inteira" data-pnf-inteira hidden>Ver a foto inteira</button>
    </div>
    <div class="pnf-linha">
      <button class="botao botao-secundario pnf-antes" type="button" data-pnf-antes aria-pressed="false">${icone('olho')}<span>Segure para ver antes</span></button>
      <button class="botao botao-secundario" type="button" data-acao="pnf-esconder-cantos" data-pnf-esconder aria-pressed="false">${icone('olho')}<span>Esconder os cantos</span></button>
    </div>
    <button class="botao botao-texto pnf-recomecar" type="button" data-acao="pnf-recomecar">${icone('recarregar')}<span>Pôr os cantos no meio de novo</span></button>
    <section class="pnf-bloco" aria-labelledby="pnf-titulo-modelo">
      <h2 class="pnf-titulo" id="pnf-titulo-modelo">O modelo <span class="mudo pnf-agora" data-pnf-modelo-agora>${NOMES_DOS_MODELOS[t.modelo]}</span></h2>
      <ul class="pnf-modelos" data-pnf-modelos>${htmlDosModelos()}</ul>
      ${botao({ rotulo: 'Ver onde cada modelo serve', href: '#portoes', tipo: 'texto', icone: 'portao' })}
    </section>
    <section class="pnf-bloco" aria-labelledby="pnf-titulo-cor">
      <h2 class="pnf-titulo" id="pnf-titulo-cor">A cor <span class="mudo pnf-agora" data-pnf-cor-agora>${nomeDaCor()}</span></h2>
      ${htmlDaPaleta()}
      <label class="corp-livre">
        <span>Outra cor</span>
        <input type="color" data-mudou="pnf-cor-livre" data-pnf-livre value="${livre}">
      </label>
    </section>
    ${nota({ tipo: 'info', texto: AVISO_DO_DESENHO })}
    ${acaoPrincipal(botao({ rotulo: 'Salvar ou mandar a imagem', acao: 'pnf-salvar', icone: 'compartilhar', largo: true }))}
    ${obra ? botao({ rotulo: 'Guardar nas fotos da obra', acao: 'pnf-guardar-na-obra', icone: 'filme', tipo: 'secundario', largo: true, dados: { obra: obra.id } }) : ''}
    <section class="pnf-bloco" aria-labelledby="pnf-titulo-fachada">
      <h2 class="pnf-titulo" id="pnf-titulo-fachada">E a cor da fachada?</h2>
      <p class="pnf-texto">Na "Cor da parede pela foto", abra a mesma foto e toque na fachada para ver com outra cor.</p>
      ${botao({ rotulo: 'Cor da fachada pela foto', href: '#cor-parede', tipo: 'secundario', icone: 'roloNaFoto', largo: true, dados: { atalho: 'cor-parede' } })}
    </section>
    <div class="pnf-linha">
      ${botao({ rotulo: 'Tirar outra foto', acao: 'pnf-tirar-foto', icone: 'camera', tipo: 'texto' })}
      ${botao({ rotulo: 'Da galeria', acao: 'pnf-escolher-da-galeria', icone: 'pilhaDeFotos', tipo: 'texto' })}
    </div>
    <p class="mudo pequeno pnf-privado" data-pnf-privado>${TEXTO_DA_PRIVACIDADE}</p>
  </div>`);
  const raiz = ctx.raiz;
  pintarAmostras(raiz);
  const palco = montarPalco(raiz);
  ctx.aoSair(() => palco.desligar());
  ctx.acoes({
    'pnf-modelo': async (el) => {
      if (!C.modeloDe(el.dataset.modelo) || el.dataset.modelo === t.modelo) return;
      t.modelo = el.dataset.modelo;
      atualizarEscolhas(raiz);
      if (await garantirTextura()) palco.desenhar();
    },
    'pnf-cor': async (el) => {
      const c = corDaPaleta(el.dataset.cor);
      if (!c) return;
      t.cor = { id: c.id, hex: c.hex };
      atualizarEscolhas(raiz, true);
      if (await garantirTextura()) palco.desenhar();
    },
    'pnf-cor-livre': async (el) => {
      const rgb = C.hexParaRgb(el.value);
      if (!rgb) return;
      t.cor = { id: null, hex: C.rgbParaHex(rgb) };
      atualizarEscolhas(raiz, true);
      if (await garantirTextura()) palco.desenhar();
    },
    'pnf-esconder-cantos': (el) => {
      t.cantosEscondidos = !t.cantosEscondidos;
      el.setAttribute('aria-pressed', t.cantosEscondidos ? 'true' : 'false');
      el.querySelector('span').textContent = t.cantosEscondidos ? 'Mostrar os cantos' : 'Esconder os cantos';
      palco.desenhar();
    },
    'pnf-recomecar': async () => {
      t.cantos = N.cantosDeComeco(t.largura, t.altura);
      await garantirTextura();
      palco.desenhar();
      aviso('Os cantos voltaram para o meio da foto.', { tipo: 'info' });
    },
    'pnf-ver-inteira': () => palco.verInteira(),
    'pnf-salvar': () => salvar(),
    'pnf-guardar-na-obra': (el) => guardarNaObra(ctx, el.dataset.obra),
  });
  ligarAntes(raiz, palco);
  palco.desenhar();
}

function nomeDaCor() {
  const c = t.cor.id ? corDaPaleta(t.cor.id) : null;
  return c ? c.nome : 'Cor escolhida';
}

/** As amostras de cor: a cor entra pelo estilo do elemento (a política de segurança não deixa estilo no HTML). */
function pintarAmostras(raiz) {
  for (const el of raiz.querySelectorAll('[data-tinta]')) el.style.backgroundColor = el.dataset.tinta;
}

function atualizarEscolhas(raiz, mudouACor = false) {
  for (const b of raiz.querySelectorAll('[data-acao="pnf-modelo"]')) b.setAttribute('aria-pressed', b.dataset.modelo === t.modelo ? 'true' : 'false');
  for (const b of raiz.querySelectorAll('[data-acao="pnf-cor"]')) b.setAttribute('aria-pressed', t.cor.id === b.dataset.cor ? 'true' : 'false');
  const modelo = raiz.querySelector('[data-pnf-modelo-agora]');
  if (modelo) modelo.textContent = NOMES_DOS_MODELOS[t.modelo];
  const cor = raiz.querySelector('[data-pnf-cor-agora]');
  if (cor) cor.textContent = nomeDaCor();
  if (mudouACor) {
    // Os desenhos dos modelos mudam de cor junto (o foco fica no botão em que a pessoa estava).
    const lista = raiz.querySelector('[data-pnf-modelos]');
    const focado = document.activeElement && lista && lista.contains(document.activeElement) ? document.activeElement.dataset.modelo : null;
    if (lista) lista.innerHTML = htmlDosModelos().toString();
    if (focado) lista.querySelector(`[data-modelo="${focado}"]`)?.focus();
  }
}

// ───────────────────────── a foto, os cantos, o zoom ─────────────────────────

function montarPalco(raiz) {
  const palco = raiz.querySelector('[data-pnf-palco]');
  const camada = raiz.querySelector('[data-pnf-camada]');
  const tela = raiz.querySelector('[data-pnf-tela]');
  const contorno = raiz.querySelector('[data-pnf-contorno]');
  const linhas = raiz.querySelector('[data-pnf-linhas]');
  const botoes = [...raiz.querySelectorAll('[data-pnf-canto]')];
  const lupa = raiz.querySelector('[data-pnf-lupa]');
  const inteira = raiz.querySelector('[data-pnf-inteira]');
  const dica = raiz.querySelector('[data-pnf-dica]');
  const c = tela.getContext('2d');
  const cl = lupa.getContext('2d');
  let antes = false;
  let desligado = false;
  let pedido = 0;
  let zoom = 1;
  let dx = 0;
  let dy = 0;
  // A foto original num canvas (para a lupa).
  const original = document.createElement('canvas');
  original.width = t.largura;
  original.height = t.altura;
  original.getContext('2d').putImageData(t.original, 0, 0);

  const baseLargura = () => tela.offsetWidth || palco.clientWidth || 1;
  const baseAltura = () => tela.offsetHeight || 1;

  /** Ponto da foto → posição no palco (px), com o zoom. */
  function naTela(p) {
    return { x: dx + (p.x / t.largura) * baseLargura() * zoom, y: dy + (p.y / t.altura) * baseAltura() * zoom };
  }
  /** Posição no palco (px) → ponto da foto. */
  function naFoto(s) {
    return { x: (((s.x - dx) / zoom) / baseLargura()) * t.largura, y: (((s.y - dy) / zoom) / baseAltura()) * t.altura };
  }
  function doPalco(ev) {
    const r = palco.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }
  const prender = (p) => ({ x: Math.max(0, Math.min(t.largura, p.x)), y: Math.max(0, Math.min(t.altura, p.y)) });

  function resultado() {
    const conferido = N.conferirCantos(t.cantos, t);
    if (!conferido.ok || !t.textura) return { imagem: t.original, conferido };
    // A saída é um ImageData de verdade (o canvas só aceita esse), começando como cópia da foto.
    const saida = new ImageData(new Uint8ClampedArray(t.original.data), t.largura, t.altura);
    const r = N.portaoNaFoto(t.original, t.textura, t.cantos, { saida });
    return { imagem: r.ok ? r.imagem : t.original, conferido: r.ok ? conferido : r };
  }

  function posicionarCantos(conferido) {
    botoes.forEach((b, i) => {
      const s = naTela(t.cantos[i]);
      b.style.transform = `translate(${s.x}px, ${s.y}px)`;
      b.hidden = t.cantosEscondidos;
    });
    contorno.setAttribute('points', t.cantos.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
    linhas.dataset.estado = conferido.ok ? 'ok' : 'erro';
    // (o atributo hidden não esconde elemento SVG: vai por data-escondido, no CSS)
    linhas.dataset.escondido = t.cantosEscondidos && conferido.ok ? 'sim' : 'nao';
  }

  function desenharAgora() {
    pedido = 0;
    if (desligado || !t) return;
    const r = resultado();
    c.putImageData(antes ? t.original : r.imagem, 0, 0);
    posicionarCantos(r.conferido);
    const texto = r.conferido.ok ? DICA_DOS_CANTOS : r.conferido.texto;
    if (dica.textContent !== texto) dica.textContent = texto;
    dica.dataset.estado = r.conferido.ok ? 'ok' : 'erro';
  }

  /** Desenha no próximo quadro (vários pedidos seguidos viram um desenho só). */
  function desenhar() {
    if (pedido) return;
    pedido = requestAnimationFrame(desenharAgora);
  }

  function aplicarZoom() {
    const w = palco.clientWidth;
    const h = palco.clientHeight;
    dx = Math.min(0, Math.max(w - w * zoom, dx));
    dy = Math.min(0, Math.max(h - h * zoom, dy));
    camada.style.transform = zoom === 1 ? '' : `translate(${dx}px, ${dy}px) scale(${zoom})`;
    inteira.hidden = zoom === 1;
    palco.dataset.zoom = zoom === 1 ? 'nao' : 'sim';
    posicionarCantos(N.conferirCantos(t.cantos, t));
  }

  function zoomEm(px, py, novo) {
    const z = Math.max(1, Math.min(APROXIMAR_ATE, novo));
    dx = px - ((px - dx) * z) / zoom;
    dy = py - ((py - dy) * z) / zoom;
    zoom = z;
    if (zoom === 1) { dx = 0; dy = 0; }
    aplicarZoom();
  }

  // ───── a lupa ─────
  function mostrarLupa(i) {
    const p = t.cantos[i];
    const s = naTela(p);
    // Fica no canto do palco longe do dedo.
    const esquerda = s.x > palco.clientWidth / 2;
    lupa.style.left = esquerda ? '8px' : `${palco.clientWidth - LUPA - 8}px`;
    lupa.style.top = '8px';
    lupa.hidden = false;
    const lado = LUPA / AUMENTO_DA_LUPA;
    // Um pixel da tela da lupa vale quantos da foto: pela escala da foto na tela.
    const porPixel = (t.largura / baseLargura()) / zoom;
    const area = lado * porPixel;
    cl.imageSmoothingEnabled = false;
    cl.fillStyle = '#000';
    cl.fillRect(0, 0, LUPA, LUPA);
    cl.drawImage(original, p.x - area / 2, p.y - area / 2, area, area, 0, 0, LUPA, LUPA);
    cl.strokeStyle = '#FFFFFF';
    cl.lineWidth = 3;
    cl.beginPath();
    cl.moveTo(LUPA / 2, 6); cl.lineTo(LUPA / 2, LUPA / 2 - 6);
    cl.moveTo(LUPA / 2, LUPA / 2 + 6); cl.lineTo(LUPA / 2, LUPA - 6);
    cl.moveTo(6, LUPA / 2); cl.lineTo(LUPA / 2 - 6, LUPA / 2);
    cl.moveTo(LUPA / 2 + 6, LUPA / 2); cl.lineTo(LUPA - 6, LUPA / 2);
    cl.stroke();
    cl.strokeStyle = '#C2410C';
    cl.lineWidth = 1.5;
    cl.stroke();
  }
  const esconderLupa = () => { lupa.hidden = true; };

  // ───── os cantos ─────
  let arrastando = null; // {i, pointerId, desloca: {x, y}}

  function moverCanto(i, p) {
    t.cantos[i] = prender(p);
    desenhar();
  }

  async function soltouCanto() {
    esconderLupa();
    if (await garantirTextura()) desenhar();
  }

  botoes.forEach((b, i) => {
    b.addEventListener('pointerdown', (ev) => {
      if (ev.button !== undefined && ev.button > 0) return;
      ev.preventDefault();
      ev.stopPropagation();
      b.setPointerCapture?.(ev.pointerId);
      const s = naTela(t.cantos[i]);
      const agora = doPalco(ev);
      arrastando = { i, pointerId: ev.pointerId, desloca: { x: s.x - agora.x, y: s.y - agora.y } };
      b.dataset.arrastando = 'sim';
      b.focus({ preventScroll: true });
      mostrarLupa(i);
    });
    b.addEventListener('pointermove', (ev) => {
      if (!arrastando || arrastando.pointerId !== ev.pointerId) return;
      const agora = doPalco(ev);
      moverCanto(i, naFoto({ x: agora.x + arrastando.desloca.x, y: agora.y + arrastando.desloca.y }));
      mostrarLupa(i);
    });
    const soltar = (ev) => {
      if (!arrastando || arrastando.pointerId !== ev.pointerId) return;
      arrastando = null;
      delete b.dataset.arrastando;
      soltouCanto();
    };
    b.addEventListener('pointerup', soltar);
    b.addEventListener('pointercancel', soltar);
    b.addEventListener('lostpointercapture', soltar);
    b.addEventListener('keydown', (ev) => {
      const passo = Math.max(1, t.largura / 400) * (ev.shiftKey ? 8 : 1);
      const setas = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] };
      if (!setas[ev.key]) return;
      ev.preventDefault();
      const [mx, my] = setas[ev.key];
      moverCanto(i, { x: t.cantos[i].x + mx, y: t.cantos[i].y + my });
      mostrarLupa(i);
    });
    b.addEventListener('keyup', (ev) => {
      if (ev.key.startsWith('Arrow')) soltouCanto();
    });
    b.addEventListener('blur', esconderLupa);
    b.addEventListener('contextmenu', (ev) => ev.preventDefault());
  });

  // ───── a foto: toque (o canto mais perto vem para cá), arrasto com zoom, pinça, roda ─────
  const dedos = new Map();
  let gesto = null;

  function maisPerto(p) {
    let melhor = 0;
    for (let i = 1; i < 4; i++) {
      if (Math.hypot(t.cantos[i].x - p.x, t.cantos[i].y - p.y) < Math.hypot(t.cantos[melhor].x - p.x, t.cantos[melhor].y - p.y)) melhor = i;
    }
    return melhor;
  }

  function aoDescer(ev) {
    if (ev.target.closest('[data-pnf-canto], [data-pnf-inteira]')) return;
    if (ev.button !== undefined && ev.button > 0) return;
    palco.setPointerCapture?.(ev.pointerId);
    dedos.set(ev.pointerId, doPalco(ev));
    if (dedos.size === 2) {
      const [a, b] = [...dedos.values()];
      gesto = { tipo: 'pinca', dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom, meio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dx, dy };
      return;
    }
    if (dedos.size > 2) return;
    const inicio = doPalco(ev);
    gesto = { tipo: 'toque', inicio, dx, dy };
  }

  function aoMover(ev) {
    if (!dedos.has(ev.pointerId)) return;
    dedos.set(ev.pointerId, doPalco(ev));
    if (!gesto) return;
    if (gesto.tipo === 'pinca' && dedos.size >= 2) {
      const [a, b] = [...dedos.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      zoom = gesto.zoom;
      dx = gesto.dx + (meio.x - gesto.meio.x);
      dy = gesto.dy + (meio.y - gesto.meio.y);
      zoomEm(meio.x, meio.y, gesto.zoom * (dist / gesto.dist));
      return;
    }
    const agora = doPalco(ev);
    if (gesto.tipo === 'toque' && Math.hypot(agora.x - gesto.inicio.x, agora.y - gesto.inicio.y) > ANDOU) gesto.tipo = 'arrasto';
    if (gesto.tipo === 'arrasto' && zoom > 1) {
      dx = gesto.dx + agora.x - gesto.inicio.x;
      dy = gesto.dy + agora.y - gesto.inicio.y;
      aplicarZoom();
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
    if (ev.type === 'pointercancel' || g.tipo !== 'toque') return;
    // Toque na foto: o canto mais perto vem para cá.
    const p = prender(naFoto(g.inicio));
    const i = maisPerto(p);
    moverCanto(i, p);
    botoes[i].focus({ preventScroll: true });
    soltouCanto();
  }

  function aoRolar(ev) {
    ev.preventDefault();
    const p = doPalco(ev);
    zoomEm(p.x, p.y, zoom * (ev.deltaY < 0 ? 1.25 : 0.8));
  }

  palco.addEventListener('pointerdown', aoDescer);
  palco.addEventListener('pointermove', aoMover);
  palco.addEventListener('pointerup', aoSubir);
  palco.addEventListener('pointercancel', aoSubir);
  palco.addEventListener('wheel', aoRolar, { passive: false });
  const aoMudarTamanho = () => aplicarZoom();
  window.addEventListener('resize', aoMudarTamanho);
  let observador = null;
  if (typeof ResizeObserver === 'function') {
    observador = new ResizeObserver(() => aplicarZoom());
    observador.observe(palco);
  }

  return {
    desenhar,
    resultado,
    mostrarAntes(sim) {
      antes = Boolean(sim);
      palco.dataset.antes = antes ? 'sim' : 'nao';
      desenharAgora();
    },
    verInteira() {
      zoom = 1; dx = 0; dy = 0;
      aplicarZoom();
    },
    desligar() {
      desligado = true;
      if (pedido) cancelAnimationFrame(pedido);
      palco.removeEventListener('wheel', aoRolar);
      window.removeEventListener('resize', aoMudarTamanho);
      if (observador) observador.disconnect();
    },
  };
}

/** "Segure para ver antes": enquanto o dedo (ou a tecla) segura, a foto sem o portão. */
function ligarAntes(raiz, palco) {
  const b = raiz.querySelector('[data-pnf-antes]');
  if (!b) return;
  const ligar = (sim) => {
    b.setAttribute('aria-pressed', sim ? 'true' : 'false');
    palco.mostrarAntes(sim);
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

/** A foto com o portão (sem os cantos nem as linhas), ou o motivo de não dar. */
function imagemFinal() {
  if (!t) return { ok: false, texto: 'Abra a foto antes.' };
  const conferido = N.conferirCantos(t.cantos, t);
  if (!conferido.ok) return conferido;
  if (!t.textura) return { ok: false, texto: 'O portão ainda está sendo desenhado. Tente de novo.' };
  const saida = new ImageData(new Uint8ClampedArray(t.original.data), t.largura, t.altura);
  const r = N.portaoNaFoto(t.original, t.textura, t.cantos, { saida });
  if (!r.ok) return r;
  const tela = document.createElement('canvas');
  tela.width = t.largura;
  tela.height = t.altura;
  tela.getContext('2d').putImageData(saida, 0, 0);
  return { ok: true, blob: new Promise((resolver) => tela.toBlob(resolver, 'image/jpeg', QUALIDADE)) };
}

async function salvar() {
  const r = imagemFinal();
  if (!r.ok) {
    aviso(r.texto, { tipo: 'info' });
    return;
  }
  const blob = await r.blob;
  if (!blob) {
    aviso('Não deu para montar a imagem. Tente de novo.', { tipo: 'erro' });
    return;
  }
  const e = await entregarArquivo({
    blob,
    nome: 'portao-na-foto.jpg',
    titulo: 'Portão na foto',
    texto: `Simulação de portão pela foto. ${AVISO_DO_DESENHO}`,
  });
  if (e.como === 'compartilhado') aviso('Pronto. A imagem foi mandada.', { tipo: 'ok' });
  else if (e.como === 'baixado') aviso('A imagem foi salva neste aparelho.', { tipo: 'ok' });
}

async function guardarNaObra(ctx, obraId) {
  if (!t || !/^[a-z0-9]+$/.test(String(obraId || ''))) return;
  const r = imagemFinal();
  if (!r.ok) {
    aviso(r.texto, { tipo: 'info' });
    return;
  }
  // A porta confere na hora do toque (papel, obra fechada).
  const perm = await permissoes.contexto(obraId);
  const pode = perm.detalhe('mandarFoto');
  if (!pode.ok) {
    aviso(pode.texto || 'Você não pode guardar foto nesta obra.', { tipo: 'erro' });
    return;
  }
  const blob = await r.blob;
  if (!blob) {
    aviso('Não deu para montar a imagem. Tente de novo.', { tipo: 'erro' });
    return;
  }
  let arquivo = blob;
  try {
    arquivo = new File([blob], 'portao-na-foto.jpg', { type: 'image/jpeg' });
  } catch { /* sem File: vai o blob */ }
  // O caminho de sempre das fotos da obra: a imagem espera na tela "Fotos da obra" e só é gravada lá.
  guardarPendente('foto-da-obra', obraId, arquivo);
  ctx.ir(`obra-${obraId}-fotografar`);
}

/** Esquece a foto (a tela de testes e quem sai do app). */
export function esquecerFoto() {
  t = null;
  abrindo = false;
  modeloPedido = null;
}

// ───────────────────────── rotas ─────────────────────────

export const rotas = [
  { padrao: /^portao-na-foto$/, titulo: 'Portão na foto', simulado: false, exemplo: false, render: (ctx) => render(ctx, null) },
  { padrao: /^portao-na-foto-([a-z]+(?:-[a-z]+)*)$/, titulo: 'Portão na foto', simulado: false, exemplo: false, render: (ctx, modelo) => render(ctx, modelo) },
];
