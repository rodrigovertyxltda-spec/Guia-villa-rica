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
// 3D DE TODAS AS OBRAS (13/12/2026): a mesma tela mostra o 3D de qualquer tipo de obra que tenha receita
// (js/nucleo/obra-3d.js): todo tipo com modelo (a casa com a planta escolhida ou um retângulo pela área, o galpão, o
// prédio, a piscina, o muro, as reformas, as esquadrias, as instalações...). Botões "Com telhado / Sem telhado" (ou
// "Com telha / Sem telha"), "Estrutura" (a estrutura sugerida, para estudo), "Fechamento", "Instalações" e
// "Paisagismo" (o lote da casa com o lazer das outras obras da mesma casa); embaixo, o resumo com as medidas, os números
// do orçamento da obra e a estrutura sugerida com "Sugestão para estudo. Quem confirma é o engenheiro da obra.". Obra
// sem modelo (livre): "O 3D deste tipo de obra chega em breve.", sem cobrar nada.
//
// MOTOR NOVO (13/12/2026): com WebGL 2, a mesma cena sai em WebGL (js/motor-3d.js, Three.js de lib/three.min.js):
// texturas geradas por código, sol com sombra, céu, hora do dia (Manhã, Meio-dia, Tarde) e movimento suave. Celular
// fraco: o modo leve (sem sombra, menos detalhe). Sem WebGL (o visualizador do Claude, aparelho antigo) ou se o WebGL
// falhar: o desenho 2D de sempre, que aparece primeiro e fica até o WebGL estar pronto (nunca tela branca).
// `canvas.dataset.motor` diz qual desenhou ('2d', 'webgl' ou 'leve'). ESTILO DO DESENHO (casas): os estilos de
// dados/estilos.json com `parametros3d` mudam telhado, fachada, cores e janelas (js/nucleo/estilo-3d.js), só no desenho.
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
import { AVISO_DA_PLANTA, gerarPlantas, entradaDaObra, textoDaArea } from '../../nucleo/planta.js';
import {
  CAMERA_INICIAL, aproximar, camera, cena, corComLuz, girar, limparNome, misturarCores, opcaoDaObra,
  preferenciasDaEscolha, temPlantaEscolhida, vista,
} from '../../nucleo/planta-3d.js';
import {
  TEXTO_DO_ESTUDO, TEXTO_SEM_RECEITA, filtrarCamadas, lazerDasObras, receita3d, temReceita, usaPlanta,
} from '../../nucleo/obra-3d.js';
import {
  html, cru, esc, botao, botaoIcone, cartao, nota, selo, linhaValor, vazio, tijolosComIcone, icone, data as dataNaTela,
} from '../../ui.js';
import { rotaDaObra, rotuloDeVoltarParaAObra } from './comum.js';
import { HORAS, NOMES_DAS_HORAS } from '../../nucleo/cena-webgl.js';
import { lerEstilos } from '../../nucleo/estilos.js';
import { criarMotor, motorDoAparelho } from '../../motor-3d.js';
import { desenharTextura } from '../../texturas-3d.js';
import * as obras from '../../obras.js';
import { novidadeLigada } from '../../perfil.js';
import { detalharCena } from '../../nucleo/detalhes-3d.js';
import {
  CAMPO_PEDE, GRUPOS_DE_ACABAMENTO, NOMES_DOS_CAMPOS, OPCOES_DE_ACABAMENTO, acabamentosEfetivos, estiloComAcabamentos,
  levarParaOrcamento, normalizarAcabamentos, normalizarDesenho3d, respostasDoOrcamento,
} from '../../nucleo/acabamentos-3d.js';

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
    estados.set(obraId, {
      cam: camera(CAMERA_INICIAL), nomes: true, andares: 'todos', girando: false, png: null, chave: null, maquete: null,
      // camadas: a cobertura começa ligada fora da casa (na casa, a maquete abre sem telhado, para ver dentro)
      cobertura: null, estrutura: false, fechamento: true, paisagismo: true, instalacoes: true,
      // motor novo: a hora do sol, o estilo do desenho (id de dados/estilos.json; '' = o da obra) e se o WebGL falhou
      hora: 'meio-dia', estilo: '', motorFalhou: false,
      // acabamentos do desenho (só os tocados), móveis, a aba aberta; carregado: já leu o que a obra guardou
      acab: {}, moveis: false, aba: GRUPOS_DE_ACABAMENTO[0].id, carregado: false, sujo: false, detalhada: null, chaveDetalhada: null,
    });
  }
  return estados.get(obraId);
}

// o motor deste aparelho (a sondagem do WebGL roda uma vez por abertura do app)
let motorSondado = null;
function motorDaTela(e) {
  if (e.motorFalhou) return '2d';
  if (!motorSondado) motorSondado = motorDoAparelho();
  return motorSondado;
}

// os estilos que mudam o 3D (os que têm parametros3d), lidos uma vez
let leituraDosEstilos3d = null;
function estilosDo3d() {
  if (!leituraDosEstilos3d) {
    leituraDosEstilos3d = fetch(new URL('../../../dados/estilos.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : null))
      .then((a) => lerEstilos(a).estilos.filter((x) => x.parametros3d))
      .catch(() => []);
  }
  return leituraDosEstilos3d;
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
export async function opcaoEscolhida(obra) {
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
    oitao: escuro ? misturarCores(t['--texto'], t['--painel-2'], 0.22) : misturarCores(t['--painel'], t['--painel-2'], 0.35),
    platibanda: escuro ? misturarCores(t['--texto'], t['--painel-2'], 0.22) : misturarCores(t['--painel'], t['--painel-2'], 0.35),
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
    const pts = f.pontos;
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i += 1) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
    const cor = corDe(f.cor || pal[f.material] || pal.parede, f.luz);
    g.fillStyle = cor;
    if (f.material === 'vidro' || f.opacidade !== undefined) {
      g.globalAlpha = f.material === 'vidro' ? 0.45 : f.opacidade;
      g.fill();
      if (f.contorno && f.material !== 'vidro') {
        g.strokeStyle = pal.contorno;
        g.globalAlpha = 0.5;
        g.lineWidth = 0.6;
        g.stroke();
      }
      g.globalAlpha = 1;
      continue;
    }
    g.fill();
    if (f.contorno) {
      const deCima = f.lado === '+z' || f.deCima;
      g.strokeStyle = pal.contorno;
      g.globalAlpha = deCima ? 0.85 : 0.35;
      g.lineWidth = deCima ? 1 : 0.6;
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

/** As camadas ligadas agora (o chão some com a estrutura ligada: ela desce para dentro dele). */
function camadasLigadas(e, entrada) {
  const cobertura = e.cobertura === null ? !usaPlanta(entrada.tipo) : e.cobertura;
  const lista = ['arquitetura'];
  if (e.paisagismo) lista.push('paisagismo');
  if (cobertura) lista.push('cobertura');
  if (e.estrutura) lista.push('estrutura');
  else lista.push('terreno');
  if (e.fechamento) lista.push('fechamento');
  if (e.instalacoes) lista.push('instalacoes');
  return lista;
}

/** A cena da obra (a receita do tipo, só com as camadas ligadas); guardada até mudar o que entra nela. */
function maqueteDo(e, entrada) {
  const visiveis = e.andares === 'todos' ? 'todos' : [e.andares];
  const camadas = camadasLigadas(e, entrada);
  const opcao = entrada.opcao;
  const estilo = usaPlanta(entrada.tipo) && e.estilo ? (entrada.estilos || []).find((x) => x.id === e.estilo) : null;
  // o telhado dos acabamentos (telha, forma, beiral) vai por cima do estilo
  const telhado = usaPlanta(entrada.tipo) ? Object.fromEntries(['telha', 'formaDoTelhado', 'beiral'].filter((k) => e.acab[k]).map((k) => [k, e.acab[k]])) : {};
  const comTelhado = usaPlanta(entrada.tipo) ? estiloComAcabamentos(estilo ? estilo.parametros3d : null, telhado) : null;
  const chave = JSON.stringify([entrada.chave, opcao ? [opcao.assinatura || opcao.id, opcao.largura, opcao.comprimento] : null, visiveis, camadas, estilo ? estilo.id : '', telhado]);
  if (e.chave !== chave || !e.maquete) {
    const c = receita3d(entrada.tipo, entrada.parametros, {
      modelo: entrada.modelo, orcamento: entrada.orcamento, opcao, camadas, pavimentos: visiveis === 'todos' ? undefined : visiveis,
      lazer: entrada.lazer, ...(comTelhado ? { estilo: comTelhado, nomeDoEstilo: estilo ? estilo.nome : 'o escolhido nos acabamentos' } : {}),
    });
    e.maquete = c && c.pecas ? filtrarCamadas(c, camadas) : null;
    e.chave = chave;
  }
  return e.maquete;
}

/** A cena do desenho em WebGL: a da obra com os acabamentos, as peças só do desenho e o jardim (detalhes-3d.js). */
function cenaDoMotor(e, entrada, detalhe) {
  const m = maqueteDo(e, entrada);
  if (!m || !usaPlanta(entrada.tipo)) return m;
  const chave = JSON.stringify([e.chave, e.acab, e.moveis, detalhe]);
  if (e.detalhada && e.chaveDetalhada === chave && e.detalhadaDe === m) return e.detalhada;
  e.detalhada = detalharCena(m, {
    acabamentos: acabamentosEfetivos(e.acab, entrada.respostas), escolhidos: e.acab, moveis: e.moveis, detalhe, semente: entrada.obraId || entrada.chave,
  });
  e.chaveDetalhada = chave;
  e.detalhadaDe = m;
  return e.detalhada;
}

/** O nome do 3D (título do PNG e do cartão). */
function nomeDoDesenho(entrada, m) {
  if (entrada.opcao) return `Opção ${entrada.opcao.id}${entrada.opcao.nome ? `: ${entrada.opcao.nome}` : ''}`;
  const md = m && m.medidas;
  return `${(m && m.titulo) || 'Obra'}${md ? ` · ${String(Math.round(md.largura) / 100).replace('.', ',')} × ${String(Math.round(md.comprimento) / 100).replace('.', ',')} m` : ''}`;
}

/** O PNG da vista de agora, no tema claro, com o título da opção e o aviso do dono no canto de baixo. */
async function imagemDaPlanta(e, entrada, motor = null) {
  const opcao = entrada.opcao;
  const tela = document.createElement('canvas');
  tela.width = PNG.largura;
  tela.height = PNG.altura;
  const g = tela.getContext('2d');
  const pal = paleta(document.body, true);
  const m = maqueteDo(e, entrada);
  const alturaDoDesenho = PNG.altura - PNG.rodape;
  g.fillStyle = pal.fundo;
  g.fillRect(0, 0, PNG.largura, PNG.altura);
  if (motor) {
    // o motor novo desenha a vista de agora no tamanho do PNG; os nomes vão por cima, como no visor
    const r = motor.imagem(PNG.largura, alturaDoDesenho, e.nomes ? m.rotulos : []);
    g.drawImage(r.tela, 0, 0);
    if (e.nomes) pintarNomes(g, { rotulos: r.rotulos, largura: PNG.largura, altura: alturaDoDesenho }, pal, 24);
  } else {
    const s = cena(m, e.cam, { largura: PNG.largura, altura: alturaDoDesenho, margem: 60 });
    pintar(g, s, pal, { nomes: e.nomes, tamanhoDaLetra: 24 });
  }
  g.fillStyle = pal.fundo;
  g.fillRect(0, alturaDoDesenho, PNG.largura, PNG.rodape);
  // título no alto, à esquerda
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.font = `700 34px ${pal.fonte}`;
  g.fillStyle = pal.texto;
  g.fillText(limparNome(opcao ? `Planta 3D · Opção ${opcao.id}: ${opcao.nome || ''}` : `3D · ${nomeDoDesenho(entrada, m)}`), 48, 36);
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
  const nome = opcao ? `planta-3d-opcao-${String(opcao.id).toLowerCase()}` : `obra-3d-${String(entrada.tipo).replace(/[^a-z0-9-]/g, '') || 'obra'}`;
  return { blob, nome: `${nome}-${tempo.diaLocal()}.png` };
}

// ───────────────────────── blocos da tela ─────────────────────────

function botaoAlterna(o) {
  return html`<button class="botao botao-secundario planta3d-botao" type="button" data-acao="${o.acao}"${o.dados ? cru(Object.entries(o.dados).map(([k, v]) => ` data-${esc(k)}="${esc(v)}"`).join('')) : ''} aria-pressed="${o.ligado ? 'true' : 'false'}">${o.icone ? icone(o.icone) : ''}<span>${o.rotulo}</span></button>`;
}

function nomesDosAndares(entrada, m) {
  if (entrada.opcao) return entrada.opcao.pavimentos.map((p, i) => limparNome(p && p.nome) || (i === 0 ? 'Térreo' : `Superior ${i}`));
  const n = (m && m.medidas && m.medidas.pavimentos) || 1;
  return Array.from({ length: n }, (_, i) => (i === 0 ? 'Térreo' : `Superior ${i}`));
}

/** O texto do canvas para quem não vê a imagem. */
function textoDoCanvas(e, entrada, m) {
  const camadas = camadasLigadas(e, entrada);
  const rotulo = (m && m.rotuloDaCobertura) || 'telhado';
  const partes = [`Maquete em 3D ${entrada.opcao ? `da opção ${entrada.opcao.id}` : `de ${(m && m.titulo) || 'obra'}`}`];
  if (m && m.rotuloDaCobertura) partes.push(camadas.includes('cobertura') ? `com ${rotulo}` : `sem ${rotulo}`);
  if (camadas.includes('estrutura')) partes.push('com a estrutura sugerida');
  return `${partes.join(', ')}. Arraste para girar; use as setas do teclado para girar e + ou − para aproximar.`;
}

/** O resumo embaixo do desenho: medidas, números do orçamento e a estrutura sugerida (para estudo). */
function blocoDoResumo(m) {
  if (!m || !Array.isArray(m.resumo)) return '';
  const grupo = (g) => m.resumo.filter((l) => l.grupo === g);
  const linhas = (lista) => lista.map((l) => linhaValor(l.rotulo, l.valor));
  const estrutura = grupo('estrutura');
  return html`<div class="pilha-p obra3d-resumo" data-obra3d-resumo>
    <h3 class="obra3d-resumo-titulo">Resumo</h3>
    <div data-obra3d-medidas>${linhas([...grupo('medidas'), ...grupo('orcamento')])}</div>
    ${estrutura.length ? html`<h3 class="obra3d-resumo-titulo">Estrutura sugerida</h3>
      <div data-obra3d-estudo>${nota({ tipo: 'alerta', texto: TEXTO_DO_ESTUDO })}</div>
      <div data-obra3d-estrutura>${linhas(estrutura)}</div>` : ''}
    ${m.presumidos && m.presumidos.length ? html`<details class="planta3d-comodos" data-obra3d-presumidos>
      <summary>O que o app supôs (${m.presumidos.length})</summary>
      <ul class="obra3d-presumidos">${m.presumidos.map((t) => html`<li><span>${t}</span></li>`)}</ul>
    </details>` : ''}
  </div>`;
}

/** O seletor do estilo do desenho (casas, quando há estilos com parametros3d). */
function blocoDoEstilo(e, entrada) {
  const lista = entrada.estilos || [];
  if (!usaPlanta(entrada.tipo) || !lista.length) return '';
  return html`<div class="campo planta3d-estilo" data-planta3d-estilos>
    <label class="campo-rotulo" for="planta3d-estilo">Estilo do desenho</label>
    <select class="entrada" id="planta3d-estilo" data-mudou="estilo3d" data-planta3d-estilo>
      <option value=""${e.estilo ? '' : cru(' selected')}>O da obra</option>
      ${lista.map((x) => html`<option value="${x.id}"${x.id === e.estilo ? cru(' selected') : ''}>${x.nome}</option>`)}
    </select>
    <p class="campo-dica">Muda o telhado, a fachada, as cores e as janelas só no desenho. O orçamento continua o da obra.</p>
  </div>`;
}

/** Uma amostra tocável (o desenho da amostra sai num canvas, pintado depois de a tela aparecer). */
function amostra(campo, op, ligada) {
  return html`<button type="button" class="acab-amostra" data-acao="acab" data-campo="${campo}" data-valor="${op.id}" aria-pressed="${ligada ? 'true' : 'false'}">
    <canvas class="acab-desenho" width="96" height="96" data-amostra="${JSON.stringify(op.amostra || {})}" aria-hidden="true"></canvas>
    <span class="acab-nome">${op.nome}</span>
  </button>`;
}

/** O painel "Acabamentos" (casas): abas curtas, amostras grandes, e o caminho para o orçamento quando houver. */
function blocoDosAcabamentos(e, entrada, obraId, motor) {
  if (!usaPlanta(entrada.tipo)) return '';
  const ef = acabamentosEfetivos(e.acab, entrada.respostas);
  const grupo = GRUPOS_DE_ACABAMENTO.find((g) => g.id === e.aba) || GRUPOS_DE_ACABAMENTO[0];
  const campos = grupo.campos.filter((c) => !CAMPO_PEDE[c] || CAMPO_PEDE[c](ef));
  const tocados = Object.keys(e.acab).length;
  return html`<details class="planta3d-acabamentos" data-planta3d-acabamentos${e.acabAberto ? cru(' open') : ''}>
    <summary>Acabamentos${tocados ? html` <span class="mudo">(${tocados} escolhido${tocados > 1 ? 's' : ''})</span>` : ''}</summary>
    <div class="pilha-p">
      <p class="campo-dica">Piso, cores, revestimentos, janelas e o lado de fora. Muda só o desenho: o orçamento continua o da obra.${motor === '2d' ? ' Neste aparelho o 3D está no desenho simples: as cores e as texturas aparecem no desenho completo.' : ''}</p>
      <div class="acab-abas" role="tablist" aria-label="Partes da casa">
        ${GRUPOS_DE_ACABAMENTO.map((g) => html`<button type="button" class="acab-aba" role="tab" data-acao="acab-aba" data-aba="${g.id}" aria-selected="${g.id === grupo.id ? 'true' : 'false'}">${g.nome}</button>`)}
      </div>
      <div class="pilha-p" role="tabpanel" data-acab-grupo="${grupo.id}">
        ${campos.map((c) => {
          const valor = ef[c];
          const levar = Object.hasOwn(e.acab, c) ? levarParaOrcamento(c, e.acab[c], entrada.tipo, entrada.respostas, entrada.detalhes) : null;
          return html`<fieldset class="acab-campo" data-acab-campo="${c}">
            <legend>${NOMES_DOS_CAMPOS[c]}</legend>
            <div class="acab-amostras">${OPCOES_DE_ACABAMENTO[c].map((op) => amostra(c, op, op.id === valor))}</div>
            ${levar && !levar.jaEsta ? html`<div class="acab-levar" data-acab-levar="${c}">
              <p class="pequeno">No orçamento está outra opção. Em "Detalhar a obra", escolha "${levar.rotulo}" para ver quanto muda no preço.</p>
              ${botao({ rotulo: 'Levar para o orçamento', href: `#${rotaDaObra(obraId, `detalhar-${levar.assunto}`)}`, tipo: 'secundario', icone: 'avancar' })}
            </div>` : ''}
          </fieldset>`;
        })}
      </div>
      <div class="planta3d-botoes" role="group" aria-label="Mais">
        ${botaoAlterna({ rotulo: 'Mostrar móveis', acao: 'moveis', ligado: e.moveis })}
        ${tocados ? botao({ rotulo: 'Voltar ao da obra', acao: 'acab-limpar', tipo: 'secundario' }) : ''}
      </div>
    </div>
  </details>`;
}

/** Pinta as amostras do painel (texturas do 3D, cores, ícones do telhado). */
function pintarAmostras(raiz) {
  for (const tela of raiz.querySelectorAll('canvas[data-amostra]')) {
    if (tela.dataset.pintada) continue;
    tela.dataset.pintada = 'sim';
    let a = {};
    try { a = JSON.parse(tela.dataset.amostra || '{}'); } catch { a = {}; }
    const g = tela.getContext('2d');
    if (!g) continue;
    const s = tela.width;
    const cor = /^#[0-9a-f]{6}$/i.test(String(a.cor || '')) ? a.cor : '#cccccc';
    if (a.telhadinho) {
      g.fillStyle = '#dfe9ef'; g.fillRect(0, 0, s, s);
      g.fillStyle = '#f2ede4'; g.fillRect(s * 0.2, s * 0.5, s * 0.6, s * 0.35);
      g.fillStyle = cor;
      g.beginPath();
      const beiral = a.telhadinho === 'beiral-largo' ? 0.16 : a.telhadinho === 'beiral-curto' ? 0.04 : 0.1;
      if (a.telhadinho === 'platibanda') { g.fillStyle = '#e9e4da'; g.fillRect(s * 0.18, s * 0.36, s * 0.64, s * 0.16); g.strokeStyle = '#b9b1a3'; g.strokeRect(s * 0.18, s * 0.36, s * 0.64, s * 0.16); continue; }
      if (a.telhadinho === 'uma-agua') { g.moveTo(s * (0.2 - beiral), s * 0.52); g.lineTo(s * (0.8 + beiral), s * 0.34); g.lineTo(s * (0.8 + beiral), s * 0.4); g.lineTo(s * (0.2 - beiral), s * 0.56); }
      else if (a.telhadinho === 'quatro-aguas') { g.moveTo(s * (0.2 - beiral), s * 0.52); g.lineTo(s * 0.38, s * 0.28); g.lineTo(s * 0.62, s * 0.28); g.lineTo(s * (0.8 + beiral), s * 0.52); }
      else { g.moveTo(s * (0.2 - beiral), s * 0.54); g.lineTo(s * 0.5, s * 0.24); g.lineTo(s * (0.8 + beiral), s * 0.54); }
      g.closePath(); g.fill();
      continue;
    }
    const tx = a.textura ? desenharTextura(a.textura, cor, 128, { variante: a.variante, janela: a.janela }) : null;
    if (tx) g.drawImage(tx, 0, 0, s, s);
    else { g.fillStyle = cor; g.fillRect(0, 0, s, s); }
  }
}

/**
 * Estimativa primeiro (pedido do dono: "os caminhos têm que melhorar"): do 3D para a planta, sempre à vista. Sem opção
 * escolhida, "Escolher a planta" (antes de pagar, "Escolher a planta primeiro"); com opção, "Trocar a planta". Só no
 * tipo de obra em que o 3D usa a planta de cômodos.
 */
export const TEXTOS_DO_CAMINHO_DA_PLANTA = Object.freeze({
  primeiro: 'Escolher a planta primeiro',
  escolher: 'Escolher a planta',
  trocar: 'Trocar a planta',
  // Antes de pagar e sem planta escolhida (achado da conferência: a pessoa pagava e via uma caixa sem cômodos): o
  // aviso à vista, "Escolher a planta primeiro" como botão principal e o 3D só das paredes como segunda opção.
  semPlantaTitulo: 'Escolha a planta primeiro',
  semPlanta: 'Sem a planta escolhida, o 3D mostra só as paredes de fora, sem os cômodos.',
  verSemComodos: 'Ver sem os cômodos',
  // Depois de pagar e sem planta escolhida: a frase sem link no meio (o botão "Escolher a planta" fica logo abaixo).
  semPlantaNoVisor: 'Sem planta escolhida, a obra aparece como um retângulo pela área. Escolha a planta para ver os cômodos.',
});

function botaoParaAPlanta(obraId, qual, tipo = 'secundario') {
  return html`<div class="planta3d-para-a-planta" data-obra3d-para-a-planta="${qual}">${botao({
    rotulo: TEXTOS_DO_CAMINHO_DA_PLANTA[qual], href: `#${rotaDaObra(obraId, 'planta')}`, tipo, icone: 'compasso', largo: true,
  })}</div>`;
}

function blocoDoVisor(e, entrada, obraId, motor = '2d') {
  const m = maqueteDo(e, entrada);
  const andares = nomesDosAndares(entrada, m);
  const sobrado = andares.length > 1;
  const opcao = entrada.opcao;
  const comodos = opcao ? opcao.pavimentos.flatMap((p, i) => (p.comodos || []).filter(Boolean).map((c) => ({ ...c, andar: andares[i] }))) : [];
  const camadas = camadasLigadas(e, entrada);
  const presentes = (m && m.camadasDaReceita) || [];
  const rotulo = m && m.rotuloDaCobertura;
  const comCobertura = camadas.includes('cobertura');
  const paraAPlanta = novidadeLigada('estimativaPrimeiro') && usaPlanta(entrada.tipo) ? botaoParaAPlanta(obraId, opcao ? 'trocar' : 'escolher') : '';
  return cartao({
    titulo: opcao ? 'Planta 3D' : 'Obra em 3D',
    sub: nomeDoDesenho(entrada, m),
    conteudo: html`<div class="pilha-p">
      ${!opcao && usaPlanta(entrada.tipo) ? html`<div data-obra3d-sem-planta>${nota({
    tipo: 'info',
    texto: novidadeLigada('estimativaPrimeiro')
      ? TEXTOS_DO_CAMINHO_DA_PLANTA.semPlantaNoVisor
      : html`Sem planta escolhida, a obra aparece como um retângulo pela área. <a href="#${rotaDaObra(obraId, 'planta')}">Escolher uma opção de planta</a> mostra os cômodos.`,
  })}</div>` : ''}
      ${paraAPlanta}
      <div class="planta3d-palco" data-planta3d-palco data-motor-previsto="${motor}">
        <canvas class="planta3d-canvas" data-planta3d-canvas data-motor="2d" role="img" tabindex="0"
          aria-label="${textoDoCanvas(e, entrada, m)}"></canvas>
      </div>
      <p class="mudo pequeno">Arraste para girar. Dois dedos ou os botões + e − aproximam.</p>
      <div class="planta3d-botoes" role="group" aria-label="O que mostrar" data-obra3d-camadas>
        ${rotulo && presentes.includes('cobertura') ? html`
          ${botaoAlterna({ rotulo: `Com ${rotulo}`, acao: 'cobertura', dados: { ligar: 'sim' }, ligado: comCobertura })}
          ${botaoAlterna({ rotulo: `Sem ${rotulo}`, acao: 'cobertura', dados: { ligar: 'nao' }, ligado: !comCobertura })}` : ''}
        ${presentes.includes('estrutura') ? botaoAlterna({ rotulo: 'Estrutura', acao: 'camada', dados: { camada: 'estrutura' }, ligado: e.estrutura }) : ''}
        ${presentes.includes('fechamento') ? botaoAlterna({ rotulo: 'Fechamento', acao: 'camada', dados: { camada: 'fechamento' }, ligado: e.fechamento }) : ''}
        ${presentes.includes('instalacoes') ? botaoAlterna({ rotulo: 'Instalações', acao: 'camada', dados: { camada: 'instalacoes' }, ligado: e.instalacoes }) : ''}
        ${presentes.includes('paisagismo') ? botaoAlterna({ rotulo: 'Paisagismo', acao: 'camada', dados: { camada: 'paisagismo' }, ligado: e.paisagismo }) : ''}
      </div>
      <div class="planta3d-botoes" role="group" aria-label="Vistas">
        ${botao({ rotulo: 'Frente', acao: 'vista', dados: { vista: 'frente' }, tipo: 'secundario' })}
        ${botao({ rotulo: 'Lado', acao: 'vista', dados: { vista: 'lado' }, tipo: 'secundario' })}
        ${botao({ rotulo: 'Por cima', acao: 'vista', dados: { vista: 'cima' }, tipo: 'secundario' })}
        ${botaoAlterna({ rotulo: 'Girar', acao: 'girar', icone: 'recarregar', ligado: e.girando })}
      </div>
      <div class="planta3d-botoes planta3d-zoom" role="group" aria-label="Aproximar">
        ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'zoom', dados: { fator: 'menos' } })}
        ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'zoom', dados: { fator: 'mais' } })}
        ${opcao ? botaoAlterna({ rotulo: 'Mostrar nomes', acao: 'nomes', ligado: e.nomes }) : ''}
      </div>
      ${motor !== '2d' ? html`<div class="planta3d-botoes planta3d-horas" role="group" aria-label="Sol" data-planta3d-horas>
        ${HORAS.map((h) => botaoAlterna({ rotulo: NOMES_DAS_HORAS[h], acao: 'hora', dados: { hora: h }, ligado: e.hora === h }))}
      </div>` : ''}
      ${blocoDoEstilo(e, entrada)}
      ${blocoDosAcabamentos(e, entrada, obraId, motor)}
      ${sobrado ? html`<div class="planta3d-botoes" role="group" aria-label="Pavimentos" data-planta3d-andares>
        ${andares.map((nome, i) => botaoAlterna({ rotulo: nome, acao: 'andar', dados: { andar: String(i) }, ligado: e.andares === i }))}
        ${botaoAlterna({ rotulo: andares.length > 2 ? 'Todos' : 'Os dois', acao: 'andar', dados: { andar: 'todos' }, ligado: e.andares === 'todos' })}
      </div>` : ''}
      ${blocoDoResumo(m)}
      ${opcao ? html`<details class="planta3d-comodos">
        <summary>Cômodos (${comodos.length})</summary>
        <ul class="planta3d-lista">${comodos.map((c) => html`<li><span>${limparNome(c.nome)}${sobrado ? html` <span class="mudo">(${c.andar})</span>` : ''}</span><span class="mudo">${Number(c.area) > 0 ? textoDaArea(Number(c.area)) : ''}</span></li>`)}</ul>
      </details>` : ''}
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

/**
 * O lazer da casa para o paisagismo: as outras obras da mesma casa (a área de lazer da calculadora, a piscina, a área
 * gourmet, o muro) e os locais delas.
 */
async function lazerDaCasa(obra) {
  if (!obra.casa) return [];
  const irmas = await dados.listar('obras', { onde: (o) => o.casa === obra.casa && o.id !== obra.id && !o.removido });
  if (!irmas.length) return [];
  const [itensDoLazer, ...locais] = await Promise.all([
    bases.lazerOuNada(),
    ...irmas.map((o) => dados.listar('locais', { obra: o.id })),
  ]);
  const locaisPorObra = Object.fromEntries(irmas.map((o, i) => [o.id, (locais[i] || []).map((l) => l.nome)]));
  return lazerDasObras(irmas, locaisPorObra, (itensDoLazer && itensDoLazer.itens) || []);
}

/** O que a receita do 3D precisa da obra: o tipo, os parâmetros, o modelo, o orçamento e a planta escolhida. */
export async function entradaDaObra3d(obra, escolhida) {
  const tipo = tipoDaObra(obra);
  const [modelo, itens, etapas, locais] = await Promise.all([
    bases.modelo(tipo),
    dados.listar('itens', { obra: obra.id }),
    dados.listar('etapas', { obra: obra.id }),
    dados.listar('locais', { obra: obra.id }),
  ]);
  const orcamento = itens.length || etapas.length ? { itens, etapas, locais } : null;
  const lazer = usaPlanta(tipo) ? await lazerDaCasa(obra).catch(() => []) : [];
  const estilos = usaPlanta(tipo) ? await estilosDo3d() : [];
  // as respostas do Detalhar que valem no orçamento: o ponto de partida dos acabamentos
  const detalhes = usaPlanta(tipo) ? await bases.detalhesOuNada() : null;
  const respostas = detalhes ? respostasDoOrcamento({ ...obra, parametros: { ...(obra.parametros || {}), tipo } }, detalhes) : {};
  // a chave muda quando muda o que entra na conta (parâmetros, a planilha e o lazer da casa)
  const chave = JSON.stringify([tipo, obra.parametros || {}, itens.length, etapas.length,
    itens.reduce((s, i) => s + (Number(i.quantidade) || 0) * (i.ativo === false ? 0 : 1), 0), lazer]);
  return { tipo, parametros: { ...(obra.parametros || {}), ...(obra.area > 0 && !(obra.parametros && obra.parametros.area) ? { area: obra.area } : {}) }, modelo, orcamento, opcao: escolhida ? escolhida.opcao : null, lazer, estilos, detalhes, respostas, obraId: obra.id, chave };
}

export async function renderPlanta3d(ctx, obraId) {
  ctx.observar(['tijolos', 'obras']);
  const obra = ctx.obra || (await dados.ler('obras', obraId));
  if (!obra) return;
  const e = estadoDe(obraId);
  if (!e.carregado) {
    // o estilo e os acabamentos que a obra guardou (obras.desenho3d)
    const d = normalizarDesenho3d(obra.desenho3d);
    if (d) { e.acab = d.acabamentos; e.moveis = d.moveis; e.estilo = d.estilo; }
    e.carregado = true;
  }
  const gere = geraPlanta3d(ctx);
  const fechada = obra.situacao === 'fechada';
  const tipo = tipoDaObra(obra);
  const tem = temReceita(tipo);
  const escolhida = tem && usaPlanta(tipo) && temPlantaEscolhida(obra) ? await opcaoEscolhida(obra) : null;
  const gasto = tem ? await gastoDaPlanta3d(obraId) : null;
  const paga = Boolean(gasto || obra.planta3dEm);
  // pedido do consultor sem saldo: fica aguardando o titular (a tela mostra, como a planta completa)
  const esperando = paga || !tem ? [] : await permissoes.aguardandoTitular(obraId).catch(() => []);
  const aguardandoTitular = esperando.some((h) => h.aguardandoTitular && h.aguardandoTitular.acao === ACAO && h.alvo === alvoDaPlanta3d(obraId));
  const custo = ctx.permissao(ACAO);
  const video = gere ? await blocoDoVideo(ctx, obraId, fechada) : '';
  const soGere = gere ? '' : html`<p class="mudo pequeno" data-so-quem-gere>Só o titular e o consultor liberam a planta 3D e geram o vídeo da obra.</p>`;
  const entrada = tem ? await entradaDaObra3d(obra, escolhida) : null;
  const sub = escolhida ? `Opção ${escolhida.opcao.id}${escolhida.opcao.nome ? `: ${escolhida.opcao.nome}` : ''}` : ((entrada && entrada.modelo && entrada.modelo.nome) || '');

  let estado;
  let corpo;
  if (!tem) {
    estado = 'em-breve';
    corpo = vazio({
      icone: 'cubo',
      titulo: TEXTO_SEM_RECEITA,
      texto: 'O 3D sai do modelo do tipo de obra, e esta obra não tem um (foi montada serviço por serviço). Nada é cobrado.',
      acoes: botao({ rotulo: rotuloDeVoltarParaAObra(obra), href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'voltar' }),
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
      const doCusto = custo.custo > 0 ? ` · ${custo.custo} Tijolos do app` : '';
      const rotulo = `Ver em 3D${doCusto}`;
      const semPlanta = !escolhida && usaPlanta(tipo);
      // Estimativa primeiro, sem planta escolhida: quem paga agora vê só as paredes de fora. O aviso fica à vista, o
      // botão principal leva à planta e o 3D sem os cômodos vira a segunda opção (o mesmo data-acao, o mesmo custo).
      const plantaAntes = semPlanta && novidadeLigada('estimativaPrimeiro');
      let avisoSemPlanta = '';
      if (plantaAntes) avisoSemPlanta = html`<div data-obra3d-sem-planta>${nota({ tipo: 'alerta', titulo: TEXTOS_DO_CAMINHO_DA_PLANTA.semPlantaTitulo, texto: TEXTOS_DO_CAMINHO_DA_PLANTA.semPlanta })}</div>`;
      else if (semPlanta) avisoSemPlanta = html`<p class="mudo pequeno" data-obra3d-sem-planta>Sem planta escolhida, a obra aparece como um retângulo pela área. <a href="#${rotaDaObra(obraId, 'planta')}">Escolher uma opção de planta</a> mostra os cômodos.</p>`;
      corpo = cartao({
        titulo: 'Planta 3D',
        sub,
        conteudo: html`<div class="pilha-p">
          <p>A obra em maquete 3D: gire, aproxime, veja por cima, com e sem telhado, com a estrutura sugerida para estudo, e salve a imagem.</p>
          ${avisoSemPlanta}
          ${linhaValor('Custo', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
          <p class="mudo pequeno">Paga uma vez por obra: girar, trocar de opção, mudar as medidas e abrir de novo não cobram.</p>
          ${aguardandoTitular ? html`<div data-aguardando-titular>${nota({ tipo: 'alerta', texto: 'Aguardando o titular: a planta 3D abre quando ele tiver os Tijolos do app.' })}</div>` : ''}
          ${plantaAntes ? botaoParaAPlanta(obraId, 'primeiro', 'primario') : ''}
          ${plantaAntes
    ? botao({ rotulo: `${TEXTOS_DO_CAMINHO_DA_PLANTA.verSemComodos}${doCusto}`, acao: 'ver-3d', icone: 'casa', tipo: 'secundario', largo: true, dados: { 'sem-comodos': '' } })
    : botao({ rotulo, acao: 'ver-3d', icone: 'casa', largo: true })}
        </div>`,
      });
    }
  } else if (!maqueteDo(e, entrada)) {
    estado = 'sem-medidas';
    corpo = cartao({ titulo: 'Planta 3D', conteudo: html`<p class="mudo" data-obra3d-sem-medidas>Faltam medidas da obra para montar o 3D. Confira as medidas na obra.</p>` });
  } else {
    estado = 'pronta';
    corpo = html`${blocoDoVisor(e, entrada, obraId, motorDaTela(e))}${blocoDaImagem(e)}`;
  }

  const aviso3d = tem ? nota({ tipo: 'info', texto: AVISO_DA_PLANTA }) : '';
  const mudou = escolhida && escolhida.mudou && estado === 'pronta'
    ? html`<div data-planta3d-medidas-mudaram>${nota({ tipo: 'alerta', texto: html`As medidas da obra mudaram depois da escolha: este 3D é da opção escolhida antes. <a href="#${rotaDaObra(obraId, 'planta')}">Ver as opções de novo</a>.` })}</div>`
    : '';

  ctx.mostrar(html`<div class="pilha planta3d" data-planta3d data-planta3d-estado="${estado}" data-planta3d-paga="${paga ? 'sim' : 'nao'}" data-obra3d-tipo="${tipo}">
    ${aviso3d}
    ${mudou}
    <div class="pilha" data-planta3d-bloco>${corpo}</div>
    ${soGere}
    ${video}
  </div>`);

  if (estado === 'pronta') ligarVisor(ctx, obraId, e, entrada, motorDaTela(e));

  ctx.acoes({
    'ver-3d': async () => {
      if (!tem) return;
      const r = await permissoes.fazerComCusto(ACAO, {
        obra: obraId,
        motivo: escolhida ? `Planta 3D: ${obra.nome || 'obra'} (opção ${escolhida.opcao.id})` : `Planta 3D: ${obra.nome || 'obra'}`,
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

function ligarVisor(ctx, obraId, e, entrada, motorPrevisto = '2d') {
  const raiz = ctx.raiz;
  let canvas = raiz.querySelector('[data-planta3d-canvas]');
  const palco = raiz.querySelector('[data-planta3d-palco]');
  if (!canvas || !palco) return;
  // o desenho 2D sai primeiro (nunca tela branca); com WebGL, o canvas do motor novo entra no lugar quando fica pronto
  let g = canvas.getContext('2d');
  let motor = null;
  let rotulosTela = null;
  const menosMovimento = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pal = paleta(raiz.querySelector('[data-planta3d]') || raiz);
  let pedido = 0;
  let desenhos = 0;
  let animacao = 0;
  let ultimoQuadro = 0;
  let encerrado = false;

  /** Os nomes dos cômodos por cima do WebGL (um canvas 2D transparente, do mesmo tamanho). */
  const pintarRotulos = () => {
    if (!motor || !rotulosTela) return;
    const largura = Math.max(1, Math.round(canvas.clientWidth || palco.clientWidth));
    const altura = Math.max(1, Math.round(canvas.clientHeight || largura * 0.8));
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    if (rotulosTela.width !== Math.round(largura * dpr) || rotulosTela.height !== Math.round(altura * dpr)) {
      rotulosTela.width = Math.round(largura * dpr);
      rotulosTela.height = Math.round(altura * dpr);
    }
    const gr = rotulosTela.getContext('2d');
    gr.setTransform(1, 0, 0, 1, 0, 0);
    gr.clearRect(0, 0, rotulosTela.width, rotulosTela.height);
    const m = e.maquete;
    if (!e.nomes || !m || !m.rotulos || !m.rotulos.length) return;
    gr.setTransform(dpr, 0, 0, dpr, 0, 0);
    pintarNomes(gr, { rotulos: motor.rotulos(m.rotulos), largura, altura }, pal, 12);
  };

  const desenharAgora = () => {
    pedido = 0;
    if (encerrado || !canvas.isConnected) {
      if (motor && !canvas.isConnected) { motor.liberar(); motor = null; }
      return;
    }
    const t0 = performance.now();
    const largura = Math.max(1, Math.round(canvas.clientWidth || palco.clientWidth));
    const altura = Math.max(1, Math.round(canvas.clientHeight || largura * 0.8));
    const m = maqueteDo(e, entrada);
    let faces;
    if (motor) {
      motor.tamanho(largura, altura);
      motor.hora(e.hora);
      motor.cena(cenaDoMotor(e, entrada, motor.motor === 'leve' ? 0 : 1));
      motor.camera(e.cam);
      faces = motor.info.faces;
    } else {
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      const w = Math.round(largura * dpr);
      const h = Math.round(altura * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const s = cena(m, e.cam, { largura, altura, margem: 10 });
      faces = pintar(g, s, pal, { nomes: e.nomes });
    }
    desenhos += 1;
    const ms = performance.now() - t0;
    const d = canvas.dataset;
    d.motor = motor ? motor.motor : '2d';
    d.azimute = String(e.cam.azimute);
    d.inclinacao = String(e.cam.inclinacao);
    d.zoom = String(e.cam.zoom);
    d.projecao = e.cam.projecao;
    d.faces = String(faces);
    d.nomes = e.nomes ? 'sim' : 'nao';
    d.andares = String(e.andares);
    d.camadas = camadasLigadas(e, entrada).join(' ');
    d.hora = e.hora;
    d.estilo = e.estilo || '';
    d.acabamentos = Object.entries(e.acab).map(([k, v]) => `${k}=${v}`).join(' ');
    d.moveis = e.moveis ? 'sim' : 'nao';
    canvas.setAttribute('aria-label', textoDoCanvas(e, entrada, m));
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

  // o WebGL falhou (não carregou, perdeu o contexto): a tela volta para o desenho 2D
  const voltarPara2d = (erro) => {
    if (encerrado || e.motorFalhou) return;
    console.error('3D em WebGL indisponível, desenho 2D:', erro);
    e.motorFalhou = true;
    if (motor) { try { motor.liberar(); } catch { /* já solto */ } motor = null; }
    ctx.atualizar();
  };

  if (motorPrevisto === 'webgl' || motorPrevisto === 'leve') {
    const novo = canvas.cloneNode(false);
    novo.dataset.motor = motorPrevisto;
    criarMotor(novo, {
      motor: motorPrevisto,
      menosMovimento,
      aoFalhar: voltarPara2d,
      aoDesenhar: ({ desenhos: quadros }) => {
        if (novo.isConnected) {
          novo.dataset.quadros = String(quadros);
          pintarRotulos();
        }
      },
    }).then((pronto) => {
      if (encerrado || !canvas.isConnected) { pronto.liberar(); return; }
      const comFoco = document.activeElement === canvas;
      canvas.replaceWith(novo);
      canvas = novo;
      g = null;
      motor = pronto;
      rotulosTela = document.createElement('canvas');
      rotulosTela.className = 'planta3d-rotulos';
      rotulosTela.setAttribute('aria-hidden', 'true');
      rotulosTela.dataset.planta3dRotulos = '';
      palco.append(rotulosTela);
      if (comFoco) canvas.focus({ preventScroll: true });
      desenharAgora();
    }).catch(voltarPara2d);
  }

  // o estilo e os acabamentos ficam na obra: guarda ao sair da tela e quando o app vai para o fundo (guardar na hora
  // redesenharia a tela inteira a cada toque, porque a tela acompanha a obra)
  const guardar = () => {
    if (!e.sujo) return;
    e.sujo = false;
    obras.guardarDesenho3d(obraId, { estilo: e.estilo, acabamentos: e.acab, moveis: e.moveis })
      .catch((erro) => console.error('Não deu para guardar os acabamentos do 3D:', erro));
  };
  const aoEsconder = () => { if (document.visibilityState === 'hidden') guardar(); };
  document.addEventListener('visibilitychange', aoEsconder);
  pintarAmostras(raiz);
  const trocarPainel = () => {
    const painel = raiz.querySelector('[data-planta3d-acabamentos]');
    if (!painel) return;
    e.acabAberto = painel.open;
    painel.outerHTML = blocoDosAcabamentos(e, entrada, obraId, motor ? motor.motor : '2d').toString();
    pintarAmostras(raiz);
  };
  const trocarResumo = () => {
    const resumo = raiz.querySelector('[data-obra3d-resumo]');
    if (resumo) resumo.outerHTML = blocoDoResumo(maqueteDo(e, entrada)).toString();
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

  // dedo e mouse: um ponteiro gira; dois aproximam (pinça). Os ouvintes ficam no palco: o canvas pode ser trocado.
  const ponteiros = new Map();
  let distancia = 0;
  const dist = () => {
    const [a, b] = [...ponteiros.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const noCanvas = (ev) => ev.target instanceof Element && ev.target.closest('[data-planta3d-canvas]');
  palco.addEventListener('pointerdown', (ev) => {
    if (!noCanvas(ev)) return;
    if (e.girando) pararDeGirar();
    try { canvas.setPointerCapture(ev.pointerId); } catch { /* ponteiro que já saiu */ }
    ponteiros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ponteiros.size === 2) distancia = dist();
    ev.preventDefault();
  });
  palco.addEventListener('pointermove', (ev) => {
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
  palco.addEventListener('pointerup', soltar);
  palco.addEventListener('pointercancel', soltar);
  palco.addEventListener('wheel', (ev) => {
    if (!noCanvas(ev)) return;
    ev.preventDefault();
    mudarCamera(aproximar(e.cam, ev.deltaY < 0 ? 1.1 : 1 / 1.1));
  }, { passive: false });
  palco.addEventListener('keydown', (ev) => {
    if (!noCanvas(ev)) return;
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
    pintarRotulos();
  });
  tema.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

  ctx.aoSair(() => {
    encerrado = true;
    if (pedido) cancelAnimationFrame(pedido);
    if (animacao) cancelAnimationFrame(animacao);
    animacao = 0;
    if (tamanho) tamanho.disconnect();
    tema.disconnect();
    if (motor) { motor.liberar(); motor = null; }
    document.removeEventListener('visibilitychange', aoEsconder);
    guardar();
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
      pintarRotulos();
    },
    hora: (el) => {
      const h = el.dataset.hora;
      if (!HORAS.includes(h)) return;
      e.hora = h;
      for (const b of raiz.querySelectorAll('[data-acao=hora]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      desenhar();
    },
    estilo3d: (el) => {
      const id = String(el.value || '');
      e.estilo = (entrada.estilos || []).some((x) => x.id === id) ? id : '';
      e.sujo = true;
      // o resumo diz o estilo (nos presumidos): troca só o bloco do resumo
      trocarResumo();
      desenhar();
    },
    'acab-aba': (el) => {
      const id = el.dataset.aba;
      if (!GRUPOS_DE_ACABAMENTO.some((g) => g.id === id)) return;
      e.aba = id;
      trocarPainel();
      const aba = raiz.querySelector(`[data-acao="acab-aba"][data-aba="${id}"]`);
      if (aba) aba.focus({ preventScroll: true });
    },
    acab: (el) => {
      const campo = el.dataset.campo;
      const novo = normalizarAcabamentos({ ...e.acab, [campo]: el.dataset.valor });
      if (novo[campo] !== el.dataset.valor) return;
      e.acab = novo;
      e.sujo = true;
      const rolagem = window.scrollY;
      trocarPainel();
      window.scrollTo(0, rolagem);
      const b = raiz.querySelector(`[data-acao="acab"][data-campo="${campo}"][data-valor="${el.dataset.valor}"]`);
      if (b) b.focus({ preventScroll: true });
      if (['telha', 'formaDoTelhado', 'beiral'].includes(campo)) trocarResumo();
      desenhar();
    },
    moveis: (el) => {
      e.moveis = !e.moveis;
      e.sujo = true;
      el.setAttribute('aria-pressed', e.moveis ? 'true' : 'false');
      desenhar();
    },
    'acab-limpar': () => {
      e.acab = {};
      e.sujo = true;
      trocarPainel();
      trocarResumo();
      desenhar();
    },
    cobertura: (el) => {
      e.cobertura = el.dataset.ligar === 'sim';
      for (const b of raiz.querySelectorAll('[data-acao=cobertura]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      desenhar();
    },
    camada: (el) => {
      const nome = el.dataset.camada;
      if (!['estrutura', 'fechamento', 'paisagismo', 'instalacoes'].includes(nome)) return;
      e[nome] = !e[nome];
      el.setAttribute('aria-pressed', e[nome] ? 'true' : 'false');
      desenhar();
    },
    andar: (el) => {
      const v = el.dataset.andar;
      e.andares = v === 'todos' ? 'todos' : Math.max(0, Math.min(nomesDosAndares(entrada, e.maquete).length - 1, Number(v) || 0));
      for (const b of raiz.querySelectorAll('[data-acao=andar]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      desenhar();
    },
    'salvar-imagem': async (el) => {
      el.disabled = true;
      try {
        e.png = await imagemDaPlanta(e, entrada, motor);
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
