// Planta 3D e vídeo (seção 6.2; Marco 5).
//
// PLANTA 3D, DE VERDADE: a maquete da opção de planta que a obra escolheu (obra.planta, gravada pela tela da planta),
// montada pela regra pura js/nucleo/planta-3d.js e desenhada num <canvas> 2D (sem WebGL: funciona no visualizador do
// Claude e em celular simples). Sem telhado, para ver dentro. Arrastar gira; pinça, roda do mouse ou + e − aproximam;
// vistas prontas (Frente, Lado, Por cima) e "Girar"; no sobrado, um pavimento ou todos; "Mostrar nomes"; "Salvar
// imagem" gera um PNG com o aviso do dono no canto e entrega por js/compartilhar.js (gerar, depois "Enviar").
//
// Custo: "Ver em 3D · N Tijolos do app" pela porta única (permissoes.fazerComCusto, ação planta3d), UMA vez por obra
// (alvo 'planta3d/<obraId>'). Depois de pago, girar, trocar de opção, mudar medidas e reabrir não cobram. Pago é lido
// do extrato da conta que paga a obra (sem estorno) ou da marca obra.planta3dEm, que a obra leva para quem vê a obra
// em outro aparelho. Quem paga: titular e consultor (a porta confere). Quem vê o 3D já pago: todo papel que vê a obra.
//
// VÍDEO: continua como antes, SIMULAÇÃO (a ilustração de exemplo do serviço de IA, com o selo), com custo e só depois
// da primeira compra; só titular e consultor veem o bloco. O selo de simulação fica só no bloco do vídeo.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import * as bases from '../../bases.js';
import * as ia from '../../servicos/ia.js';
import { entregarArquivo } from '../../compartilhar.js';
import { gastoJaFeito } from '../../nucleo/tijolos.js';
import { AVISO_DA_PLANTA, plantaSeAplica, gerarPlantas, entradaDaObra, textoDaArea } from '../../nucleo/planta.js';
import {
  CAMERA_INICIAL, aproximar, camera, cena, corComLuz, girar, limparNome, maquete, misturarCores, opcaoDaObra,
  preferenciasDaEscolha, temPlantaEscolhida, vista,
} from '../../nucleo/planta-3d.js';
import {
  html, cru, esc, botao, botaoIcone, cartao, nota, selo, linhaValor, vazio, tijolosComIcone, icone, data as dataNaTela,
} from '../../ui.js';
import { rotaDaObra } from './comum.js';

const ACAO = 'planta3d';
const GIRO_POR_SEGUNDO = 24; // graus por segundo no "Girar"
const GIRO_SEM_ANIMACAO = 45; // com movimento reduzido, cada toque em "Girar" gira isto
const PNG = Object.freeze({ largura: 1600, altura: 1200, rodape: 190 });

const VIDEO = Object.freeze({
  acao: 'video', titulo: 'Vídeo por IA, 8 s', rotulo: 'Gerar o vídeo', historico: 'gerou o vídeo (ilustração de exemplo)', servico: () => ia.video(),
});

/** O alvo do gasto: um por obra (a mesma chave nunca cobra duas vezes). */
export function alvoDaPlanta3d(obraId) {
  return `planta3d/${obraId}`;
}

/** Quem paga a planta 3D e gera o vídeo: titular e consultor (as mesmas da porta: permissoes.SO_QUEM_GERE). */
export function geraPlanta3d(ctx) {
  return ctx.papel === 'titular' || ctx.papel === 'consultor';
}

/** Quem vê a tela: todo papel que vê a obra (para o menu da obra). */
export function vePlanta3d(ctx) {
  return Boolean(ctx && ctx.obra);
}

// ───────────────────────── estado de cada obra (fica enquanto o app está aberto) ─────────────────────────

const estados = new Map();

function estadoDe(obraId) {
  if (!estados.has(obraId)) {
    estados.set(obraId, { cam: camera(CAMERA_INICIAL), nomes: true, andares: 'todos', girando: false, png: null, chave: null, maquete: null });
  }
  return estados.get(obraId);
}

// planta gerada de novo (só quando a obra guardou só o id da opção): uma por entrada e preferências
const geradas = new Map();

function gerarComMemoria(entrada, preferencias) {
  const chave = JSON.stringify([entrada, preferencias]);
  if (!geradas.has(chave)) {
    if (geradas.size > 6) geradas.delete(geradas.keys().next().value);
    geradas.set(chave, gerarPlantas(entrada, preferencias));
  }
  return geradas.get(chave);
}

// ───────────────────────── leitura ─────────────────────────

/** O gasto da planta 3D desta obra no extrato de quem paga (sem estorno), ou null. */
async function gastoDaPlanta3d(obraId) {
  const porta = await permissoes.contexto(obraId);
  if (!porta.contaQuePaga) return null;
  const extrato = await permissoes.extrato(porta.contaQuePaga);
  const comAlvo = gastoJaFeito(extrato, ACAO, alvoDaPlanta3d(obraId));
  if (comAlvo) return comAlvo;
  // gasto antigo, sem alvo (a planta 3D de exemplo das versões de antes): vale como pago
  const devolvidos = new Set(extrato.filter((m) => m && !m.removido && m.tipo === 'ajuste' && m.estornoDe).map((m) => m.estornoDe));
  return extrato.find((m) => m && !m.removido && m.tipo === 'gasto' && m.acao === ACAO && m.obra === obraId && !m.alvo && !devolvidos.has(m.id)) || null;
}

/** O último gasto do vídeo nesta obra, ou null. */
async function ultimoVideo(obraId) {
  const gastos = await dados.listar('tijolos', { onde: (m) => m.tipo === 'gasto' && m.acao === VIDEO.acao && m.obra === obraId, ordem: '-criadoEm', limite: 1 });
  return gastos[0] || null;
}

function tipoDaObra(obra) {
  return String((obra && (obra.tipo || (obra.parametros && obra.parametros.tipo))) || '');
}

/**
 * A opção escolhida para desenhar. A obra guarda a opção inteira (o mesmo desenho que a pessoa viu): ela vale. Só com
 * o id guardado, a regra desenha de novo com as preferências da escolha. `mudou`: as medidas mudaram depois da
 * escolha (a tela da planta pede para escolher de novo).
 */
async function opcaoEscolhida(obra) {
  const planta = obra.planta;
  let apoio = null;
  try {
    apoio = await import('./planta.js');
  } catch {
    apoio = null;
  }
  const precisaGerar = !(planta.opcao && typeof planta.opcao === 'object' && Array.isArray(planta.opcao.pavimentos));
  let entrada = null;
  if (precisaGerar || (apoio && typeof apoio.assinaturaDaEntrada === 'function')) {
    const [modelo, locais] = await Promise.all([bases.modelo(tipoDaObra(obra)), dados.listar('locais', { obra: obra.id, ordem: 'ordem' })]);
    entrada = apoio && typeof apoio.entradaParaPlanta === 'function'
      ? apoio.entradaParaPlanta(obra, modelo, locais)
      : entradaDaObra(obra, modelo || undefined, locais.some((l) => l && l.tipo === 'comodo' && Number(l.area) > 0) ? locais : undefined);
  }
  const gerado = precisaGerar && entrada ? gerarComMemoria(entrada, preferenciasDaEscolha(planta)) : null;
  const achada = opcaoDaObra(planta, gerado);
  if (!achada) return null;
  let mudou = false;
  if (entrada && apoio && typeof apoio.assinaturaDaEntrada === 'function' && typeof planta.assinatura === 'string' && planta.assinatura) {
    try {
      mudou = apoio.assinaturaDaEntrada(entrada) !== planta.assinatura;
    } catch {
      mudou = false;
    }
  }
  return { opcao: achada.opcao, mudou };
}

// ───────────────────────── cores (do tema, nunca escolhidas à mão) ─────────────────────────

const TOKENS = ['--fundo', '--painel', '--painel-2', '--linha', '--borda', '--texto', '--texto-2', '--foco'];

/** As cores do tema lidas na tela (um elemento de prova resolve o var() em rgb). claro: força o tema claro (PNG). */
function paleta(dentro, claro = false) {
  const prova = document.createElement('span');
  prova.className = 'so-leitor';
  prova.setAttribute('aria-hidden', 'true');
  if (claro) prova.setAttribute('data-tema', 'claro');
  (dentro || document.body).append(prova);
  const t = {};
  for (const nome of TOKENS) {
    prova.style.color = `var(${nome})`;
    t[nome] = getComputedStyle(prova).color;
  }
  const fonte = getComputedStyle(prova).fontFamily || 'sans-serif';
  prova.remove();
  const escuro = luminancia(t['--fundo']) < 0.4;
  return {
    escuro,
    fonte,
    fundo: claro ? t['--painel'] : t['--painel-2'],
    parede: escuro ? misturarCores(t['--texto'], t['--painel-2'], 0.22) : misturarCores(t['--painel'], t['--painel-2'], 0.35),
    contorno: escuro ? t['--fundo'] : t['--texto-2'],
    marco: t['--borda'],
    vidro: t['--foco'],
    degrau: escuro ? misturarCores(t['--texto'], t['--painel-2'], 0.4) : t['--linha'],
    laje: escuro ? misturarCores(t['--texto'], t['--painel-2'], 0.45) : t['--linha'],
    base: t['--borda'],
    bancada: t['--texto-2'],
    texto: t['--texto'],
    halo: t['--painel'],
  };
}

function luminancia(cor) {
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(String(cor));
  if (!m) return 0;
  return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
}

// ───────────────────────── desenho ─────────────────────────

/**
 * Pinta a cena num contexto 2D já na escala certa.
 * @returns {number} quantas faces foram pintadas
 */
function pintar(g, s, pal, o = {}) {
  g.fillStyle = pal.fundo;
  g.fillRect(0, 0, s.largura, s.altura);
  g.lineJoin = 'round';
  const cores = new Map();
  const corDe = (base, luz) => {
    const chave = `${base}|${luz}`;
    if (!cores.has(chave)) cores.set(chave, corComLuz(base, luz));
    return cores.get(chave);
  };
  for (const f of s.faces) {
    const [p0, p1, p2, p3] = f.pontos;
    g.beginPath();
    g.moveTo(p0[0], p0[1]);
    g.lineTo(p1[0], p1[1]);
    g.lineTo(p2[0], p2[1]);
    g.lineTo(p3[0], p3[1]);
    g.closePath();
    const cor = corDe(f.cor || pal[f.material] || pal.parede, f.luz);
    g.fillStyle = cor;
    if (f.material === 'vidro') {
      g.globalAlpha = 0.45;
      g.fill();
      g.globalAlpha = 1;
      continue;
    }
    g.fill();
    if (f.contorno) {
      g.strokeStyle = pal.contorno;
      g.globalAlpha = f.lado === '+z' ? 0.85 : 0.35;
      g.lineWidth = f.lado === '+z' ? 1 : 0.6;
      g.stroke();
      g.globalAlpha = 1;
    } else {
      // a mesma cor por cima da borda tapa a fresta clara entre pisos vizinhos
      g.strokeStyle = cor;
      g.lineWidth = 0.6;
      g.stroke();
    }
  }
  if (o.nomes) pintarNomes(g, s, pal, o.tamanhoDaLetra || 12);
  return s.faces.length;
}

/** Os nomes dos cômodos: o maior primeiro; nome que cobriria outro fica de fora. Sempre texto (fillText). */
function pintarNomes(g, s, pal, tamanho) {
  g.font = `600 ${tamanho}px ${pal.fonte}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const ocupados = [];
  for (const r of s.rotulos) {
    const largura = g.measureText(r.texto).width + 8;
    const altura = tamanho + 6;
    const caixa = { x1: r.x - largura / 2, x2: r.x + largura / 2, y1: r.y - altura / 2, y2: r.y + altura / 2 };
    if (caixa.x1 < 2 || caixa.x2 > s.largura - 2 || caixa.y1 < 2 || caixa.y2 > s.altura - 2) continue;
    if (ocupados.some((c) => c.x1 < caixa.x2 && caixa.x1 < c.x2 && c.y1 < caixa.y2 && caixa.y1 < c.y2)) continue;
    ocupados.push(caixa);
    g.lineWidth = 3;
    g.strokeStyle = pal.halo;
    g.strokeText(r.texto, r.x, r.y);
    g.fillStyle = pal.texto;
    g.fillText(r.texto, r.x, r.y);
  }
}

/** Quebra um texto em linhas que cabem na largura. */
function linhasDoTexto(g, texto, largura) {
  const linhas = [];
  let atual = '';
  for (const palavra of String(texto).split(/\s+/)) {
    const teste = atual ? `${atual} ${palavra}` : palavra;
    if (atual && g.measureText(teste).width > largura) {
      linhas.push(atual);
      atual = palavra;
    } else atual = teste;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

function maqueteDo(e, opcao) {
  const visiveis = e.andares === 'todos' ? 'todos' : [e.andares];
  const chave = JSON.stringify([opcao.assinatura || opcao.id, opcao.largura, opcao.comprimento, visiveis]);
  if (e.chave !== chave || !e.maquete) {
    e.maquete = maquete(opcao, { pavimentos: visiveis });
    e.chave = chave;
  }
  return e.maquete;
}

/** O PNG da vista de agora, no tema claro, com o título da opção e o aviso do dono no canto de baixo. */
async function imagemDaPlanta(e, opcao) {
  const tela = document.createElement('canvas');
  tela.width = PNG.largura;
  tela.height = PNG.altura;
  const g = tela.getContext('2d');
  const pal = paleta(document.body, true);
  const m = maqueteDo(e, opcao);
  const alturaDoDesenho = PNG.altura - PNG.rodape;
  g.fillStyle = pal.fundo;
  g.fillRect(0, 0, PNG.largura, PNG.altura);
  const s = cena(m, e.cam, { largura: PNG.largura, altura: alturaDoDesenho, margem: 60 });
  pintar(g, s, pal, { nomes: e.nomes, tamanhoDaLetra: 24 });
  g.fillStyle = pal.fundo;
  g.fillRect(0, alturaDoDesenho, PNG.largura, PNG.rodape);
  // título no alto, à esquerda
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.font = `700 34px ${pal.fonte}`;
  g.fillStyle = pal.texto;
  g.fillText(limparNome(`Planta 3D · Opção ${opcao.id}: ${opcao.nome || ''}`), 48, 36);
  // o aviso do dono, no canto de baixo, à esquerda, numa caixa
  g.font = `600 26px ${pal.fonte}`;
  const linhas = linhasDoTexto(g, AVISO_DA_PLANTA, PNG.largura * 0.62);
  const alturaDaCaixa = linhas.length * 36 + 36;
  const y0 = PNG.altura - 36 - alturaDaCaixa;
  g.fillStyle = pal.halo;
  g.strokeStyle = pal.marco;
  g.lineWidth = 2;
  g.beginPath();
  g.rect(36, y0, PNG.largura * 0.62 + 36, alturaDaCaixa);
  g.fill();
  g.stroke();
  g.fillStyle = pal.texto;
  linhas.forEach((l, i) => g.fillText(l, 54, y0 + 18 + i * 36));
  const blob = await new Promise((ok) => tela.toBlob((b) => ok(b), 'image/png'));
  if (!blob) throw new Error('A imagem não saiu.');
  return { blob, nome: `planta-3d-opcao-${String(opcao.id).toLowerCase()}-${tempo.diaLocal()}.png` };
}

// ───────────────────────── blocos da tela ─────────────────────────

function botaoAlterna(o) {
  return html`<button class="botao botao-secundario planta3d-botao" type="button" data-acao="${o.acao}"${o.dados ? cru(Object.entries(o.dados).map(([k, v]) => ` data-${esc(k)}="${esc(v)}"`).join('')) : ''} aria-pressed="${o.ligado ? 'true' : 'false'}">${o.icone ? icone(o.icone) : ''}<span>${o.rotulo}</span></button>`;
}

function nomesDosAndares(opcao) {
  const pavs = opcao.pavimentos;
  return pavs.map((p, i) => limparNome(p && p.nome) || (i === 0 ? 'Térreo' : `Superior ${i}`));
}

function blocoDoVisor(e, opcao) {
  const andares = nomesDosAndares(opcao);
  const sobrado = andares.length > 1;
  const comodos = opcao.pavimentos.flatMap((p, i) => (p.comodos || []).filter(Boolean).map((c) => ({ ...c, andar: andares[i] })));
  return cartao({
    titulo: 'Planta 3D',
    sub: `Opção ${opcao.id}${opcao.nome ? `: ${opcao.nome}` : ''}`,
    conteudo: html`<div class="pilha-p">
      <div class="planta3d-palco" data-planta3d-palco>
        <canvas class="planta3d-canvas" data-planta3d-canvas role="img" tabindex="0"
          aria-label="Maquete em 3D da opção ${opcao.id}, sem telhado. Arraste para girar; use as setas do teclado para girar e + ou − para aproximar."></canvas>
      </div>
      <p class="mudo pequeno">Arraste para girar. Dois dedos ou os botões + e − aproximam.</p>
      <div class="planta3d-botoes" role="group" aria-label="Vistas">
        ${botao({ rotulo: 'Frente', acao: 'vista', dados: { vista: 'frente' }, tipo: 'secundario' })}
        ${botao({ rotulo: 'Lado', acao: 'vista', dados: { vista: 'lado' }, tipo: 'secundario' })}
        ${botao({ rotulo: 'Por cima', acao: 'vista', dados: { vista: 'cima' }, tipo: 'secundario' })}
        ${botaoAlterna({ rotulo: 'Girar', acao: 'girar', icone: 'recarregar', ligado: e.girando })}
      </div>
      <div class="planta3d-botoes planta3d-zoom" role="group" aria-label="Aproximar">
        ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'zoom', dados: { fator: 'menos' } })}
        ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'zoom', dados: { fator: 'mais' } })}
        ${botaoAlterna({ rotulo: 'Mostrar nomes', acao: 'nomes', ligado: e.nomes })}
      </div>
      ${sobrado ? html`<div class="planta3d-botoes" role="group" aria-label="Pavimentos" data-planta3d-andares>
        ${andares.map((nome, i) => botaoAlterna({ rotulo: nome, acao: 'andar', dados: { andar: String(i) }, ligado: e.andares === i }))}
        ${botaoAlterna({ rotulo: andares.length > 2 ? 'Todos' : 'Os dois', acao: 'andar', dados: { andar: 'todos' }, ligado: e.andares === 'todos' })}
      </div>` : ''}
      <details class="planta3d-comodos">
        <summary>Cômodos (${comodos.length})</summary>
        <ul class="planta3d-lista">${comodos.map((c) => html`<li><span>${limparNome(c.nome)}${sobrado ? html` <span class="mudo">(${c.andar})</span>` : ''}</span><span class="mudo">${Number(c.area) > 0 ? textoDaArea(Number(c.area)) : ''}</span></li>`)}</ul>
      </details>
    </div>`,
  });
}

function blocoDaImagem(e) {
  const pronta = e.png
    ? html`<div class="pilha-p" data-arquivos-prontos="imagem3d">
        ${nota({ tipo: 'ok', texto: 'Imagem pronta (PNG), com o aviso no canto.' })}
        ${botao({ rotulo: 'Enviar a imagem', acao: 'enviar-imagem', icone: 'compartilhar', largo: true })}
      </div>`
    : '';
  return html`<div class="pilha-p" data-bloco-de-arquivos="imagem3d">
    <div data-estado-dos-arquivos></div>
    ${pronta}
    ${botao({ rotulo: e.png ? 'Salvar outra imagem' : 'Salvar imagem', acao: 'salvar-imagem', icone: 'baixar', tipo: 'secundario', largo: true })}
  </div>`;
}

async function blocoDoVideo(ctx, obraId, fechada) {
  const ultima = await ultimoVideo(obraId);
  const resultado = ultima ? await VIDEO.servico() : null;
  const custo = ctx.permissao(VIDEO.acao);
  return html`<div data-geracao="${VIDEO.acao}">${cartao({
    titulo: VIDEO.titulo,
    selos: selo('simulacao'),
    conteudo: html`<div class="pilha-p">
      ${nota({ tipo: 'info', titulo: 'Simulação.', texto: 'Nesta versão o app não gera vídeo de verdade: mostra uma ilustração de exemplo. O custo em Tijolos do app é o da tabela.' })}
      ${resultado ? html`<figure class="planta3d-figura" data-ilustracao-de-exemplo>
          <img src="${resultado.imagem}" alt="Ilustração de exemplo" width="320" height="200" loading="lazy">
          <figcaption class="mudo pequeno">${resultado.legenda} ${selo('simulacao')}</figcaption>
        </figure>
        <p class="mudo pequeno" data-gerada-em>Gerado em ${dataNaTela(ultima.criadoEm)}.</p>` : html`<p class="mudo">Ainda não gerado nesta obra.</p>`}
      ${linhaValor('Custo', custo.motivo === 'primeira-compra' ? 'disponível depois da primeira compra' : (custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo'))}
      ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
      ${resultado ? html`<p class="mudo pequeno" data-sem-gerar-de-novo>Nesta versão a ilustração é sempre a mesma: gerar de novo não mudaria nada e não gasta Tijolos do app.</p>` : ''}
      ${fechada || resultado ? '' : botao({ rotulo: VIDEO.rotulo, acao: 'gerar', icone: 'mais', largo: true, tipo: 'secundario', dados: { geracao: VIDEO.acao } })}
    </div>`,
  })}</div>`;
}

// ───────────────────────── a tela ─────────────────────────

export async function renderPlanta3d(ctx, obraId) {
  ctx.observar(['tijolos', 'obras']);
  const obra = ctx.obra || (await dados.ler('obras', obraId));
  if (!obra) return;
  const e = estadoDe(obraId);
  const gere = geraPlanta3d(ctx);
  const fechada = obra.situacao === 'fechada';
  const aplica = plantaSeAplica(tipoDaObra(obra));
  const escolhida = aplica.aplica && temPlantaEscolhida(obra) ? await opcaoEscolhida(obra) : null;
  const gasto = await gastoDaPlanta3d(obraId);
  const paga = Boolean(gasto || obra.planta3dEm);
  // pedido do consultor sem saldo: fica aguardando o titular (a tela mostra, como a planta completa)
  const esperando = paga ? [] : await permissoes.aguardandoTitular(obraId).catch(() => []);
  const aguardandoTitular = esperando.some((h) => h.aguardandoTitular && h.aguardandoTitular.acao === ACAO && h.alvo === alvoDaPlanta3d(obraId));
  const custo = ctx.permissao(ACAO);
  const video = gere ? await blocoDoVideo(ctx, obraId, fechada) : '';
  const soGere = gere ? '' : html`<p class="mudo pequeno" data-so-quem-gere>Só o titular e o consultor liberam a planta 3D e geram o vídeo da obra.</p>`;

  let estado;
  let corpo;
  if (!aplica.aplica) {
    estado = 'sem-planta';
    corpo = vazio({
      icone: 'cubo',
      titulo: 'Esta obra não tem planta 3D',
      texto: aplica.motivo,
      acoes: botao({ rotulo: 'Voltar para a obra', href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'voltar' }),
    });
  } else if (!escolhida) {
    estado = 'sem-escolha';
    corpo = vazio({
      icone: 'cubo',
      titulo: 'Escolha uma opção de planta primeiro.',
      texto: 'A planta 3D mostra em maquete a opção de planta que você escolher.',
      acoes: botao({ rotulo: 'Ver as opções de planta', href: `#${rotaDaObra(obraId, 'planta')}`, icone: 'avancar' }),
    });
  } else if (!paga) {
    if (!gere) {
      estado = 'aguardando';
      corpo = cartao({
        titulo: 'Planta 3D',
        conteudo: html`<p data-aguardando-titular>O titular ainda não abriu a planta 3D desta obra.</p>`,
      });
    } else if (fechada) {
      estado = 'fechada';
      corpo = cartao({ titulo: 'Planta 3D', conteudo: html`<p class="mudo">A obra está fechada: a planta 3D não é liberada agora.</p>` });
    } else {
      estado = 'a-pagar';
      const rotulo = custo.custo > 0 ? `Ver em 3D · ${custo.custo} Tijolos do app` : 'Ver em 3D';
      corpo = cartao({
        titulo: 'Planta 3D',
        sub: `Opção ${escolhida.opcao.id}${escolhida.opcao.nome ? `: ${escolhida.opcao.nome}` : ''}`,
        conteudo: html`<div class="pilha-p">
          <p>A maquete da planta escolhida, sem telhado, para ver por dentro: gire, aproxime, veja por cima e salve a imagem.</p>
          ${linhaValor('Custo', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
          <p class="mudo pequeno">Paga uma vez por obra: girar, trocar de opção, mudar as medidas e abrir de novo não cobram.</p>
          ${aguardandoTitular ? html`<div data-aguardando-titular>${nota({ tipo: 'alerta', texto: 'Aguardando o titular: a planta 3D abre quando ele tiver os Tijolos do app.' })}</div>` : ''}
          ${botao({ rotulo, acao: 'ver-3d', icone: 'casa', largo: true })}
        </div>`,
      });
    }
  } else {
    estado = 'pronta';
    corpo = html`${blocoDoVisor(e, escolhida.opcao)}${blocoDaImagem(e)}`;
  }

  const aviso3d = escolhida && aplica.aplica ? nota({ tipo: 'info', texto: AVISO_DA_PLANTA }) : '';
  const mudou = escolhida && escolhida.mudou && estado === 'pronta'
    ? html`<div data-planta3d-medidas-mudaram>${nota({ tipo: 'alerta', texto: html`As medidas da obra mudaram depois da escolha: este 3D é da opção escolhida antes. <a href="#${rotaDaObra(obraId, 'planta')}">Ver as opções de novo</a>.` })}</div>`
    : '';

  ctx.mostrar(html`<div class="pilha planta3d" data-planta3d data-planta3d-estado="${estado}" data-planta3d-paga="${paga ? 'sim' : 'nao'}">
    ${aviso3d}
    ${mudou}
    <div class="pilha" data-planta3d-bloco>${corpo}</div>
    ${soGere}
    ${video}
  </div>`);

  if (estado === 'pronta') ligarVisor(ctx, obraId, e, escolhida.opcao);

  ctx.acoes({
    'ver-3d': async () => {
      if (!escolhida) return;
      const r = await permissoes.fazerComCusto(ACAO, {
        obra: obraId,
        motivo: `Planta 3D: ${obra.nome || 'obra'} (opção ${escolhida.opcao.id})`,
        alvo: alvoDaPlanta3d(obraId),
      }, async () => {
        // a marca na obra: quem vê a obra em outro aparelho sabe que a planta 3D foi liberada
        await dados.alterar('obras', obraId, (o) => ({ ...o, planta3dEm: o.planta3dEm || tempo.agora() }));
        await sessao.registrar(obraId, 'liberou a planta 3D', `obras/${obraId}`);
      });
      if (!r.ok) return;
      ctx.atualizar();
    },
    gerar: async (el) => {
      if (el.dataset.geracao !== VIDEO.acao) return;
      el.disabled = true;
      try {
        const r = await permissoes.fazerComCusto(VIDEO.acao, { obra: obraId, motivo: `${VIDEO.titulo}: ${obra.nome || 'obra'}` });
        if (!r.ok) return;
        await sessao.registrar(obraId, VIDEO.historico, `obras/${obraId}`);
        ctx.atualizar();
      } finally {
        el.disabled = false;
      }
    },
  });
}

// ───────────────────────── o visor (canvas, toque, botões) ─────────────────────────

function ligarVisor(ctx, obraId, e, opcao) {
  const raiz = ctx.raiz;
  const canvas = raiz.querySelector('[data-planta3d-canvas]');
  const palco = raiz.querySelector('[data-planta3d-palco]');
  if (!canvas || !palco) return;
  const g = canvas.getContext('2d');
  const menosMovimento = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pal = paleta(raiz.querySelector('[data-planta3d]') || raiz);
  let pedido = 0;
  let desenhos = 0;
  let animacao = 0;
  let ultimoQuadro = 0;
  let encerrado = false;

  const desenharAgora = () => {
    pedido = 0;
    if (encerrado || !canvas.isConnected) return;
    const t0 = performance.now();
    const largura = Math.max(1, Math.round(canvas.clientWidth || palco.clientWidth));
    const altura = Math.max(1, Math.round(canvas.clientHeight || largura * 0.8));
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    const w = Math.round(largura * dpr);
    const h = Math.round(altura * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const m = maqueteDo(e, opcao);
    const s = cena(m, e.cam, { largura, altura, margem: 10 });
    const faces = pintar(g, s, pal, { nomes: e.nomes });
    desenhos += 1;
    const ms = performance.now() - t0;
    const d = canvas.dataset;
    d.azimute = String(e.cam.azimute);
    d.inclinacao = String(e.cam.inclinacao);
    d.zoom = String(e.cam.zoom);
    d.projecao = e.cam.projecao;
    d.faces = String(faces);
    d.nomes = e.nomes ? 'sim' : 'nao';
    d.andares = String(e.andares);
    d.desenhoMs = String(Math.round(ms * 10) / 10);
    d.desenhos = String(desenhos);
  };
  const desenhar = () => {
    if (!pedido) pedido = requestAnimationFrame(desenharAgora);
  };
  const mudarCamera = (nova) => {
    e.cam = camera(nova);
    desenhar();
  };

  // girar sozinho (sem animação quando a pessoa pede menos movimento)
  const botaoGirar = () => raiz.querySelector('[data-acao=girar]');
  const pararDeGirar = () => {
    e.girando = false;
    if (animacao) cancelAnimationFrame(animacao);
    animacao = 0;
    const b = botaoGirar();
    if (b) b.setAttribute('aria-pressed', 'false');
  };
  const quadro = (agora) => {
    animacao = 0;
    if (!e.girando || encerrado || !canvas.isConnected) return;
    const dt = ultimoQuadro ? Math.min(0.1, (agora - ultimoQuadro) / 1000) : 0;
    ultimoQuadro = agora;
    e.cam = girar(e.cam, GIRO_POR_SEGUNDO * dt, 0);
    desenharAgora();
    animacao = requestAnimationFrame(quadro);
  };
  const comecarAGirar = () => {
    e.girando = true;
    ultimoQuadro = 0;
    const b = botaoGirar();
    if (b) b.setAttribute('aria-pressed', 'true');
    if (!animacao) animacao = requestAnimationFrame(quadro);
  };

  // dedo e mouse: um ponteiro gira; dois aproximam (pinça)
  const ponteiros = new Map();
  let distancia = 0;
  const dist = () => {
    const [a, b] = [...ponteiros.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  canvas.addEventListener('pointerdown', (ev) => {
    if (e.girando) pararDeGirar();
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* ponteiro que já saiu */ }
    ponteiros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ponteiros.size === 2) distancia = dist();
    ev.preventDefault();
  });
  canvas.addEventListener('pointermove', (ev) => {
    const antes = ponteiros.get(ev.pointerId);
    if (!antes) return;
    const agora = { x: ev.clientX, y: ev.clientY };
    ponteiros.set(ev.pointerId, agora);
    if (ponteiros.size === 1) {
      mudarCamera(girar(e.cam, -(agora.x - antes.x) * 0.45, (agora.y - antes.y) * 0.35));
    } else if (ponteiros.size === 2) {
      const d = dist();
      if (distancia > 0 && d > 0) mudarCamera(aproximar(e.cam, d / distancia));
      distancia = d;
    }
  });
  const soltar = (ev) => {
    ponteiros.delete(ev.pointerId);
    if (ponteiros.size < 2) distancia = 0;
  };
  canvas.addEventListener('pointerup', soltar);
  canvas.addEventListener('pointercancel', soltar);
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    mudarCamera(aproximar(e.cam, ev.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });
  canvas.addEventListener('keydown', (ev) => {
    const passos = { ArrowLeft: [15, 0], ArrowRight: [-15, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] };
    if (Object.hasOwn(passos, ev.key)) {
      mudarCamera(girar(e.cam, ...passos[ev.key]));
      ev.preventDefault();
    } else if (ev.key === '+' || ev.key === '=') {
      mudarCamera(aproximar(e.cam, 1.25));
      ev.preventDefault();
    } else if (ev.key === '-') {
      mudarCamera(aproximar(e.cam, 1 / 1.25));
      ev.preventDefault();
    }
  });

  // tamanho da tela e troca de tema
  const tamanho = typeof ResizeObserver === 'function' ? new ResizeObserver(() => desenhar()) : null;
  if (tamanho) tamanho.observe(palco);
  const tema = new MutationObserver(() => {
    pal = paleta(raiz.querySelector('[data-planta3d]') || raiz);
    desenhar();
  });
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  ctx.aoSair(() => {
    encerrado = true;
    if (pedido) cancelAnimationFrame(pedido);
    if (animacao) cancelAnimationFrame(animacao);
    animacao = 0;
    if (tamanho) tamanho.disconnect();
    tema.disconnect();
  });

  ctx.acoes({
    vista: (el) => {
      const nome = el.dataset.vista;
      if (e.girando) pararDeGirar();
      mudarCamera(vista(nome, { ...e.cam, projecao: nome === 'cima' ? 'isometrica' : 'perspectiva' }));
    },
    girar: () => {
      if (menosMovimento) {
        mudarCamera(girar(e.cam, GIRO_SEM_ANIMACAO, 0));
        return;
      }
      if (e.girando) pararDeGirar();
      else comecarAGirar();
    },
    zoom: (el) => mudarCamera(aproximar(e.cam, el.dataset.fator === 'menos' ? 1 / 1.25 : 1.25)),
    nomes: (el) => {
      e.nomes = !e.nomes;
      el.setAttribute('aria-pressed', e.nomes ? 'true' : 'false');
      desenhar();
    },
    andar: (el) => {
      const v = el.dataset.andar;
      e.andares = v === 'todos' ? 'todos' : Math.max(0, Math.min(opcao.pavimentos.length - 1, Number(v) || 0));
      for (const b of raiz.querySelectorAll('[data-acao=andar]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      desenhar();
    },
    'salvar-imagem': async (el) => {
      el.disabled = true;
      try {
        e.png = await imagemDaPlanta(e, opcao);
      } finally {
        el.disabled = false;
      }
      const bloco = el.closest('[data-bloco-de-arquivos]');
      if (!bloco || !bloco.isConnected) {
        ctx.atualizar();
        return;
      }
      bloco.outerHTML = blocoDaImagem(e).toString();
      const enviar = raiz.querySelector('[data-arquivos-prontos=imagem3d] [data-acao=enviar-imagem]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'enviar-imagem': async (el) => {
      if (!e.png) return;
      const estado = el.closest('[data-bloco-de-arquivos]').querySelector('[data-estado-dos-arquivos]');
      const r = await entregarArquivo({ blob: e.png.blob, nome: e.png.nome, titulo: 'Planta 3D', avisar: false });
      if (r.como === 'indisponivel') {
        estado.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'A imagem não foi salva.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
      } else if (r.como !== 'desistiu') {
        estado.innerHTML = html`<div data-arquivo-entregue="png">${nota({ tipo: 'ok', texto: r.como === 'baixado' ? 'Imagem salva.' : 'Imagem enviada.' })}</div>`.toString();
      }
    },
  });

  if (e.girando && !menosMovimento) comecarAGirar();
  desenharAgora();
}
