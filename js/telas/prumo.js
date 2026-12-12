// "Meu Prumo": o número (0 a 1000), o nível com o desenho da fase da obra, a evolução por semana e as dúvidas, com os
// pedidos da pessoa (revisão, critérios, "não quero o Prumo" e "quero de novo").
// Só existe no modo servidor: o cálculo fica no servidor e esta tela só mostra o que ele manda (a lista fechada de
// js/servicos/prumo.js). Este arquivo é publicado: nada de fórmula, pesos, dimensões, motivos ou dica de "como subir".
// Rotas: 'prumo', 'prumo-duvidas', 'prumo-pedidos'. Textos: os da tela do Prumo (curtos, neutros, sem propaganda).
// Na demonstração (chave `prumoDemo`, sem servidor; prumo.emDemonstracao()): as três telas levam o selo "demonstração"
// e a linha de exemplo no alto (faixaDaDemonstracao); os pedidos sobre o Prumo ficam de fora.

import { html, cru, esc, botao, folha, confirmar, aviso, vazio, cartao, etiqueta, selo, data, dataCurta } from '../ui.js';
import { campoComVoz } from './voz.js';
import * as prumo from '../servicos/prumo.js';
import { TEXTO_DA_CONTA_APAGADA } from '../servicos/auth.js';

// ───────────────────────── textos ─────────────────────────

export const TEXTOS = Object.freeze({
  frase: 'O Prumo mostra, com o tempo, como você organiza e cumpre o que planeja na obra pelo app.',
  privacidade: 'Outras pessoas do app não veem o seu Prumo.',
  // Só com o crédito ligado ou quando a conta já autorizou algum parceiro (desligado, nada de parceiro na tela).
  privacidadeParceiro: 'Ele só vai para um parceiro se você autorizar.',
  deMil: 'de 1000',
  provisorio: 'Provisório',
  provisorioLinha: 'Nas primeiras semanas ele ainda pode mudar bastante.',
  carregando: 'Buscando o seu Prumo…',
  carregandoPedidos: 'Buscando os seus pedidos…',
  muda: 'Muda uma vez por semana.',
  evolucao: 'Semana a semana',
  evolucaoDepois: 'A evolução aparece nas próximas semanas.',
  semPrumo: 'Sem prumo ainda',
  // Neutra: vale para quem é novo e para quem está com o número parado para a equipe olhar (não promete prazo nem diz
  // por quê).
  semPrumoLinha: 'Quando houver um número, ele aparece aqui.',
  desligado: 'Você pediu para não ter o Prumo.',
  semConta: 'O Prumo aparece quando você guarda a obra na nuvem.',
  semNada: 'Não deu para ver o Prumo agora. Tente de novo mais tarde.',
  duvidas: 'Dúvidas sobre o Prumo',
  enviado: 'Pedido enviado. A resposta aparece aqui.',
  enviadoEmPedidos: 'Pedido enviado. A resposta aparece em Seus pedidos.',
  muitos: 'Você já fez pedidos recentes. Espere a resposta deles.',
  jaPedido: 'Você já fez este pedido. Espere a resposta.',
  erroAoEnviar: 'Não deu para enviar agora. Tente de novo mais tarde.',
  oposicaoEmAberto: (dia) => `Você pediu para não ter o Prumo em ${dia}. Aguardando resposta.`,
  retomarEmAberto: (dia) => `Você pediu o Prumo de novo em ${dia}. Aguardando resposta.`,
  cedoParaVoltar: 'Ainda não dá para pedir o Prumo de volta.',
  cedoParaVoltarAte: (dia) => `Ainda não dá para pedir o Prumo de volta. Peça de novo a partir de ${dia}.`,
  voceEscreveu: 'Você escreveu:',
  // Sem o Prumo neste app (o link, o servidor com o Prumo desligado): a mesma linha das outras partes desligadas.
  naoDisponivel: 'Esta parte do app não está disponível.',
  contaApagada: TEXTO_DA_CONTA_APAGADA,
  // Demonstração (sem servidor): o selo e a linha no alto das telas.
  seloDaDemonstracao: 'demonstração',
  demonstracao: 'Exemplo: este Prumo tem números fixos de demonstração. Ele não vem da sua obra.',
  pedidosNaDemonstracao: 'Na demonstração, os pedidos sobre o Prumo ficam de fora.',
});

/**
 * O selo "demonstração" e a linha de exemplo, no alto das telas do Prumo e do crédito na demonstração.
 * @param {string} linha
 */
export function faixaDaDemonstracao(linha) {
  return html`<div class="demo-faixa" data-demonstracao>${selo('exemplo', TEXTOS.seloDaDemonstracao)}<p>${linha}</p></div>`;
}

/**
 * O ctx da tela com a faixa da demonstração antes de tudo o que ela mostrar. Fora da demonstração, o próprio ctx.
 * @param {object} ctx
 * @param {string} linha
 * @param {() => boolean} [ligada] padrão: prumo.emDemonstracao
 */
export function comFaixaDaDemonstracao(ctx, linha, ligada = prumo.emDemonstracao) {
  if (!ligada()) return ctx;
  const mostrar = ctx.mostrar;
  return { ...ctx, mostrar: (conteudo) => mostrar(html`${faixaDaDemonstracao(linha)}${conteudo}`) };
}

/** O que diz "Quem vê?" (a frase do parceiro só com o crédito ligado ou quando a conta já autorizou). */
export function quemVe(parceiro) {
  return 'Você. A equipe que cuida do app usa o cálculo por dentro, para melhorar o app e responder os seus pedidos. '
    + 'Comparamos o cálculo com o uso e o pagamento do plano para melhorar o cálculo. Depois de um tempo, fica sem o seu nome. '
    + 'Outras pessoas do app não veem.'
    + (parceiro ? ' Ele só vai para um parceiro se você autorizar, e você pode retirar quando quiser.' : '');
}

/** Nome de cada pedido na lista "Seus pedidos". */
export const NOMES_DOS_PEDIDOS = Object.freeze({
  revisao: 'Revisão',
  criterios: 'Critérios',
  oposicao: 'Não quero o Prumo',
  retomar: 'Quero o Prumo de novo',
});

function textoDoErroDoPedido(motivo, aPartirDe = null) {
  if (motivo === 'limite') return TEXTOS.muitos;
  if (motivo === 'ja-pedido') return TEXTOS.jaPedido;
  if (motivo === 'cedo-para-voltar') return aPartirDe ? TEXTOS.cedoParaVoltarAte(data(aPartirDe)) : TEXTOS.cedoParaVoltar;
  return TEXTOS.erroAoEnviar;
}

// ───────────────────────── desenhos das fases ─────────────────────────
// Seis desenhos no mesmo traço dos ícones de js/ui.js (grade de 24, traço de 2, camadas com as mesmas classes): as
// cores vêm de css/base.css (".ic" e a família "obras"). Do Alicerce à Chave na mão, a obra vai subindo.

const CHAO = '<path d="M2 21.2h20"/>';
const PAREDES_DA_CASA = '<rect x="5" y="11" width="14" height="8.4" rx=".4"/>';
const TELHADO = '<path d="M2.8 11.2L12 4l9.2 7.2z"/>';

const FASES = Object.freeze({
  // fundação: os blocos no chão e o prumo em cima
  alicerce: Object.freeze({
    fs: '<rect x="3" y="15.4" width="5" height="4" rx=".6"/><rect x="9.5" y="15.4" width="5" height="4" rx=".6"/><rect x="16" y="15.4" width="5" height="4" rx=".6"/>',
    xs: '<path d="M10.4 8.6h3.2L12 11.8z"/>',
    s: `${CHAO}<path d="M12 3v5.6"/>`,
  }),
  // paredes levantadas, com as fiadas
  parede: Object.freeze({
    fs: '<rect x="4" y="8.6" width="16" height="10.8" rx=".6"/>',
    s: CHAO,
    sl: '<path d="M4 12.2h16M4 15.8h16M9.4 8.6v3.6M14.6 8.6v3.6M12 12.2v3.6M7 15.8v3.6M17 15.8v3.6"/>',
  }),
  // paredes com a laje em cima
  laje: Object.freeze({
    fs: '<rect x="5" y="10.4" width="14" height="9" rx=".4"/>',
    d: '<rect x="10.2" y="13.6" width="3.6" height="5.8"/>',
    xs: '<rect x="3" y="7" width="18" height="3.4" rx=".6"/>',
    s: CHAO,
  }),
  // a casa com o telhado
  telhado: Object.freeze({
    fs: PAREDES_DA_CASA,
    xs: TELHADO,
    s: CHAO,
  }),
  // a casa com porta e janela
  acabamento: Object.freeze({
    fs: PAREDES_DA_CASA,
    d: '<rect x="7" y="13.6" width="3.6" height="5.8" rx=".4"/><rect x="13" y="13.4" width="3.8" height="3.2" rx=".4"/>',
    xs: TELHADO,
    s: CHAO,
  }),
  // a casa pronta e a chave
  'chave-na-mao': Object.freeze({
    fs: '<rect x="3.6" y="12" width="10.6" height="7.4" rx=".4"/>',
    d: '<rect x="7.2" y="14.6" width="3.4" height="4.8" rx=".4"/><circle cx="19" cy="8.6" r=".8"/>',
    xs: '<path d="M2 12.2L8.9 6.6l6.9 5.6z"/><circle cx="19" cy="8.6" r="2.4"/>',
    s: '<path d="M2 21.2h13.6M19 11v7.6M19 15.2h1.8M19 17.6h1.4"/>',
  }),
});

const CAMADAS = ['b', 'f', 'd', 'x', 's', 'si', 'sl', 'k'];

function corpoDaFase(nivel) {
  const i = FASES[nivel] || FASES.alicerce;
  const dentro = {
    b: i.b || '',
    f: (i.fs || '') + (i.f || ''),
    d: (i.d || '') + (i.ds || ''),
    x: (i.x || '') + (i.xs || ''),
    s: (i.fs || '') + (i.s || '') + (i.xs || '') + (i.ds || ''),
    si: i.si || '',
    sl: i.sl || '',
    k: i.k || '',
  };
  return CAMADAS.map((c) => (dentro[c] ? `<g class="ic-${c}">${dentro[c]}</g>` : '')).join('');
}

/**
 * O desenho da fase da obra de um nível. Com `rotulo`, o leitor de tela lê o rótulo; sem ele, é só enfeite.
 * @param {string} nivel 'alicerce' … 'chave-na-mao'
 * @param {{classe?: string, rotulo?: string}} [o]
 */
export function desenhoDaFase(nivel, o = {}) {
  const id = Object.hasOwn(FASES, nivel) ? nivel : 'alicerce';
  const classe = o.classe ? ` ${esc(o.classe)}` : '';
  const acessivel = o.rotulo ? ` role="img" aria-label="${esc(o.rotulo)}"` : ' aria-hidden="true"';
  return cru(`<svg class="ic fam-obras prumo-fase${classe}" data-fase="${id}" viewBox="0 0 24 24" focusable="false"${acessivel}>${corpoDaFase(id)}</svg>`);
}

// ───────────────────────── peças ─────────────────────────

/** As seis fases em fila (não é botão: só mostra onde o nível está). O nome e "Fase n de 6" ficam visíveis no topo. */
function escada(nivel) {
  const atual = prumo.faseDoNivel(nivel);
  const classe = (i) => (i + 1 === atual ? ' prumo-degrau-atual' : (i + 1 < atual ? ' prumo-degrau-feito' : ''));
  return html`<ol class="prumo-escada" aria-label="Fases">
    ${prumo.NIVEIS.map((n, i) => html`<li class="prumo-degrau${classe(i)}"${i + 1 === atual ? cru(' aria-current="step"') : ''}>
      ${desenhoDaFase(n.id)}<span class="so-leitor">Fase ${i + 1} de 6: ${n.nome}</span>
    </li>`)}
  </ol>`;
}

const arred = (n) => Math.round(n * 10) / 10;

/** Gráfico de linha em degraus da evolução (só números do servidor; o texto para o leitor de tela vai à parte). */
function grafico(evolucao) {
  const largura = 300;
  const altura = 120;
  const margem = 8;
  const n = evolucao.length;
  const x = (i) => arred(margem + (n === 1 ? 0 : (i * (largura - 2 * margem)) / (n - 1)));
  const y = (p) => arred(margem + ((1000 - p) / 1000) * (altura - 2 * margem));
  let caminho = `M${x(0)} ${y(evolucao[0].pontos)}`;
  for (let i = 1; i < n; i += 1) caminho += `H${x(i)}V${y(evolucao[i].pontos)}`;
  const ultimo = evolucao[n - 1];
  return cru(`<svg class="prumo-grafico" viewBox="0 0 ${largura} ${altura}" aria-hidden="true" focusable="false">`
    + `<path class="prumo-grafico-base" d="M${margem} ${altura - margem}H${largura - margem}"/>`
    + `<path class="prumo-grafico-linha" d="${caminho}"/>`
    + `<circle class="prumo-grafico-ponto" cx="${x(n - 1)}" cy="${y(ultimo.pontos)}" r="4"/></svg>`);
}

function evolucaoDoPrumo(evolucao) {
  const resumo = prumo.resumoDaEvolucao(evolucao);
  if (!resumo) {
    return html`<section class="prumo-evolucao"><h2>${TEXTOS.evolucao}</h2><p class="mudo">${TEXTOS.evolucaoDepois}</p></section>`;
  }
  const primeira = evolucao[0];
  const ultima = evolucao[evolucao.length - 1];
  return html`<section class="prumo-evolucao" data-evolucao>
    <h2>${TEXTOS.evolucao}</h2>
    <p class="prumo-resumo" data-resumo>Há ${resumo.semanas} ${resumo.semanas === 1 ? 'semana' : 'semanas'}: ${resumo.antes}. Agora: ${resumo.agora}.</p>
    <div class="prumo-grafico-caixa">${grafico(evolucao)}</div>
    <div class="prumo-eixo" aria-hidden="true"><span>${dataCurta(primeira.semana)}</span><span>${dataCurta(ultima.semana)}</span></div>
  </section>`;
}

function linkDasDuvidas() {
  return botao({ rotulo: TEXTOS.duvidas, href: '#prumo-duvidas', tipo: 'texto', largo: true });
}

/** "Dúvidas sobre o Prumo" e, quando a conta tem alguma autorização, "Autorizações" (retirar a qualquer hora). */
function links(autorizacoes) {
  return html`${linkDasDuvidas()}${autorizacoes ? botao({ rotulo: 'Autorizações', href: '#autorizacoes', tipo: 'texto', largo: true }) : ''}`;
}

/** A espera curta enquanto o servidor responde: a tela anterior sai na hora e não recebe mais toque. */
export function telaCarregando(texto) {
  return html`<p class="prumo-carregando" role="status" data-prumo-estado="carregando">${texto}</p>`;
}

/** A linha do pedido ainda sem resposta ("não quero o Prumo" ou "quero de novo"), no lugar do botão. */
function linhaDoPedidoEmAberto(pedido) {
  if (!pedido) return '';
  const dia = pedido.criadoEm ? data(pedido.criadoEm) : 'um dia destes';
  const texto = pedido.tipo === 'retomar' ? TEXTOS.retomarEmAberto(dia) : TEXTOS.oposicaoEmAberto(dia);
  return html`<p class="prumo-pedido-aberto" data-pedido-aberto="${pedido.tipo}">${texto}</p>`;
}

/**
 * A linha de quem está sem conta (ou com a sessão vencida), com "Entrar" (só no modo servidor) e "Agora não".
 * Também serve às telas do crédito (com a linha delas). Os toques estão em acoesDeSemConta(ctx).
 * @param {boolean} comServidor
 * @param {string} [linha] padrão: a do Prumo
 * @param {{frase?: string}} [o] uma linha a mais, antes (a do Prumo diz o que ele é)
 */
export function telaSemConta(comServidor, linha = TEXTOS.semConta, { frase = '' } = {}) {
  return html`<div class="prumo-sem-conta pilha" data-prumo-estado="sem-conta">
    ${frase ? html`<p class="prumo-frase">${frase}</p>` : ''}
    <p>${linha}</p>
    <div class="prumo-dois-botoes">
      ${comServidor ? botao({ rotulo: 'Entrar', acao: 'entrar', tipo: 'primario' }) : ''}
      ${botao({ rotulo: 'Agora não', acao: 'agora-nao', tipo: 'secundario' })}
    </div>
  </div>`;
}

function linhaDaPrivacidade(parceiro) {
  return html`<p class="mudo pequeno" data-privacidade>${parceiro ? `${TEXTOS.privacidade} ${TEXTOS.privacidadeParceiro}` : TEXTOS.privacidade}</p>`;
}

/**
 * @param {object} p o Prumo (lista fechada)
 * @param {{vistoEm?: string|null, parceiro?: boolean, autorizacoes?: boolean, emAberto?: object|null}} [o]
 */
function telaComPrumo(p, { vistoEm = null, parceiro = false, autorizacoes = false, emAberto = null } = {}) {
  const nome = prumo.nomeDoNivel(p.nivel);
  const fase = prumo.faseDoNivel(p.nivel);
  return html`<div class="pilha" data-prumo-estado="com-prumo">
    <section class="prumo-topo">
      ${desenhoDaFase(p.nivel, { classe: 'prumo-fase-grande', rotulo: `Desenho da fase ${nome}` })}
      <p class="prumo-numero"><span class="so-leitor">Prumo ${p.pontos} de 1000, nível ${nome}, fase ${fase} de 6${p.provisorio ? ', provisório' : ''}.</span><span aria-hidden="true" data-pontos>${p.pontos}</span></p>
      <p class="prumo-escala" aria-hidden="true">${TEXTOS.deMil}</p>
      <p class="prumo-nivel" aria-hidden="true" data-nivel="${p.nivel}">${nome}</p>
      <p class="prumo-fase-texto" aria-hidden="true" data-numero-da-fase="${fase}">Fase ${fase} de 6</p>
      ${p.provisorio ? html`<p class="prumo-provisorio" data-provisorio>${etiqueta(TEXTOS.provisorio)} <span>${TEXTOS.provisorioLinha}</span></p>` : ''}
      <p class="prumo-frase">${TEXTOS.frase}</p>
    </section>
    ${linhaDoPedidoEmAberto(emAberto)}
    ${escada(p.nivel)}
    <div class="prumo-quando">
      ${vistoEm ? html`<p data-visto>Visto em ${data(vistoEm)}.</p>` : (p.semana ? html`<p>Atualizado na segunda, ${data(p.semana)}.</p>` : '')}
      <p class="mudo">${TEXTOS.muda}</p>
    </div>
    ${evolucaoDoPrumo(p.evolucao)}
    ${linhaDaPrivacidade(parceiro)}
    ${vistoEm ? botao({ rotulo: 'Tentar de novo', acao: 'tentar', tipo: 'texto', largo: true }) : ''}
    ${links(autorizacoes)}
  </div>`;
}

function telaSemPrumoAinda({ parceiro = false, autorizacoes = false, emAberto = null } = {}) {
  return html`<div class="pilha prumo-centro" data-prumo-estado="sem-prumo-ainda">
    ${desenhoDaFase('alicerce', { classe: 'prumo-fase-grande prumo-fase-apagada' })}
    <h2>${TEXTOS.semPrumo}</h2>
    <p class="mudo">${TEXTOS.semPrumoLinha}</p>
    <p class="prumo-frase">${TEXTOS.frase}</p>
    ${linhaDoPedidoEmAberto(emAberto)}
    ${linhaDaPrivacidade(parceiro)}
    ${links(autorizacoes)}
  </div>`;
}

function telaDesligado({ autorizacoes = false, emAberto = null } = {}) {
  return html`<div class="pilha" data-prumo-estado="desligado">
    <p>${TEXTOS.desligado}</p>
    ${emAberto ? linhaDoPedidoEmAberto(emAberto) : botao({ rotulo: 'Quero o Prumo de novo', acao: 'retomar', tipo: 'secundario', largo: true })}
    ${botao({ rotulo: 'Seus pedidos', href: '#prumo-pedidos', tipo: 'texto', largo: true })}
    ${links(autorizacoes)}
  </div>`;
}

function telaSemNada() {
  return html`<div class="pilha" data-prumo-estado="erro">
    <p>${TEXTOS.semNada}</p>
    ${botao({ rotulo: 'Tentar de novo', acao: 'tentar', tipo: 'secundario', largo: true })}
  </div>`;
}

/**
 * Quando o Prumo não existe neste app (situacaoNoApp 'fora': o link, sem a política, o Prumo desligado no servidor):
 * a mesma linha das outras partes desligadas e "Voltar". Com a conta apagada ('conta-apagada'): só a linha da conta
 * apagada e "Voltar", sem "Entrar". Nada do Prumo na tela.
 * @param {object} ctx
 * @param {'fora'|'conta-apagada'} situacao
 */
function semPrumoNoApp(ctx, situacao) {
  const apagada = situacao === 'conta-apagada';
  ctx.titulo(apagada ? 'Conta apagada' : 'Não disponível');
  ctx.acoes({ 'voltar-tela': () => ctx.voltar() });
  ctx.mostrar(html`<div data-prumo-estado="${apagada ? 'conta-apagada' : 'fora'}">
    ${vazio({ icone: 'info', titulo: apagada ? TEXTOS.contaApagada : TEXTOS.naoDisponivel, acoes: botao({ rotulo: 'Voltar', acao: 'voltar-tela', tipo: 'secundario' }) })}
  </div>`);
}

/** O Prumo existe agora? Se não, mostra semPrumoNoApp e devolve false. */
async function prumoNaTela(ctx) {
  const situacao = await prumo.situacaoNoApp();
  if (situacao === 'ok') return true;
  semPrumoNoApp(ctx, situacao);
  return false;
}

/** Os toques de telaSemConta: "Entrar" leva à tela de entrar; "Agora não" volta. */
export function acoesDeSemConta(ctx) {
  return {
    entrar: () => ctx.ir(prumo.rotaDeEntrar()),
    'agora-nao': () => ctx.voltar(),
  };
}

/** Ações comuns: entrar, agora não, tentar de novo e "quero o Prumo de novo". */
function acoesComuns(ctx) {
  return {
    ...acoesDeSemConta(ctx),
    tentar: () => ctx.atualizar(),
    retomar: async () => {
      const sim = await confirmar({ titulo: 'Quero o Prumo de novo', texto: 'Quando o pedido for aceito, o Prumo volta a ser calculado e começa do zero.', sim: 'Quero de novo', nao: 'Voltar' });
      if (!sim) return;
      const r = await prumo.pedir('retomar');
      if (r.ok) {
        aviso(TEXTOS.enviadoEmPedidos, { tipo: 'ok' });
        ctx.atualizar();
      } else {
        aviso(textoDoErroDoPedido(r.motivo, r.aPartirDe), { tipo: 'erro' });
      }
    },
  };
}

// ───────────────────────── tela "Meu Prumo" ─────────────────────────

/** O pedido em aberto que muda a tela: "não quero o Prumo" (com Prumo) ou "quero de novo" (desligado). */
function pedidoQueEspera(pedidos, situacao) {
  const lista = pedidos && Array.isArray(pedidos.pedidos) ? pedidos.pedidos : [];
  return prumo.pedidoEmAberto(lista, situacao === 'desligado' ? 'retomar' : 'oposicao');
}

async function renderPrumo(ctxDaRota) {
  const ctx = comFaixaDaDemonstracao(ctxDaRota, TEXTOS.demonstracao);
  ctx.acoes(acoesComuns(ctx));
  ctx.mostrar(telaCarregando(TEXTOS.carregando));
  if (!(await prumoNaTela(ctx))) return;
  const [r, pedidos, credito, autorizacoes] = await Promise.all([
    prumo.meuPrumo(),
    prumo.meusPedidos(),
    prumo.chaveDoCredito(),
    prumo.autorizacoesNaConta({ esperar: 5000 }),
  ]);
  if (r.indisponivel || r.semServidor) {
    // O servidor respondeu que o Prumo não existe agora (ou o app deixou de estar no modo servidor).
    semPrumoNoApp(ctx, 'fora');
    return;
  }
  if (r.semConta) {
    ctx.mostrar(telaSemConta(true, TEXTOS.semConta, { frase: TEXTOS.frase }));
    return;
  }
  const p = r.erro ? r.ultimo : r;
  if (!p) {
    ctx.mostrar(telaSemNada());
    return;
  }
  const o = { parceiro: credito || autorizacoes, autorizacoes, emAberto: pedidoQueEspera(pedidos, p.situacao) };
  if (p.situacao === 'com-prumo') ctx.mostrar(telaComPrumo(p, { ...o, vistoEm: r.erro ? (p.vistoEm || null) : null }));
  else if (p.situacao === 'desligado') ctx.mostrar(telaDesligado(o));
  else ctx.mostrar(telaSemPrumoAinda(o));
}

// ───────────────────────── "Dúvidas sobre o Prumo" ─────────────────────────

/** As dúvidas, com a resposta de "Quem vê?" conforme o crédito (veja quemVe). */
function duvidas(parceiro) {
  return [
    ['O que é?', 'Um número de 0 a 1000 e uma fase da obra. Ele mostra, com o tempo, como você organiza e cumpre o que planeja na obra pelo app.'],
    ['O que ele nunca usa?', 'Onde você mora ou onde fica a obra, idade, gênero, fotos, o que você escreve, seus contatos e os dados da sua equipe.'],
    ['Quando muda?', 'Uma vez por semana, na segunda. No começo aparece "sem prumo ainda" e, nas primeiras semanas, "provisório".'],
    ['Quem vê?', quemVe(parceiro)],
  ];
}

/** A folha do pedido de revisão ou de critérios. Devolve true quando o pedido foi enviado. */
function folhaDoPedido(tipo) {
  const titulo = tipo === 'revisao' ? 'Pedir revisão' : 'Pedir os critérios';
  const f = folha({
    titulo,
    conteudo: html`<form class="pilha" data-acao="enviar-pedido" data-pedido="${tipo}" novalidate>
      ${campoComVoz({ rotulo: 'Quer contar o que aconteceu?', nome: 'texto', tipo: 'textarea', linhas: 4, maximo: prumo.MAXIMO_DO_TEXTO, dica: 'Conte só o que aconteceu na obra. Não escreva nada sobre saúde, doença ou família.' })}
      <p class="campo-erro" data-erro-do-pedido role="alert" hidden></p>
      <div class="folha-acoes">
        ${botao({ rotulo: 'Enviar pedido', envia: true, largo: true })}
        ${botao({ rotulo: 'Voltar', acao: 'voltar-do-pedido', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      'enviar-pedido': async (form, evento, valores) => {
        const r = await prumo.pedir(tipo, valores.texto || '');
        if (r.ok) {
          f.fechar(true);
          return;
        }
        const erro = form.querySelector('[data-erro-do-pedido]');
        erro.textContent = textoDoErroDoPedido(r.motivo);
        erro.hidden = false;
      },
      'voltar-do-pedido': () => f.fechar(false),
    },
  });
  return f.fechada.then((v) => v === true);
}

async function renderDuvidas(ctxDaRota) {
  const ctx = comFaixaDaDemonstracao(ctxDaRota, TEXTOS.demonstracao);
  const demo = prumo.emDemonstracao();
  ctx.mostrar(telaCarregando(TEXTOS.carregando));
  if (!(await prumoNaTela(ctx))) return;
  const [r, pedidos, credito, autorizacoes] = await Promise.all([prumo.meuPrumo(), prumo.meusPedidos(), prumo.chaveDoCredito(), prumo.temAutorizacoes()]);
  if (r.indisponivel || r.semServidor) {
    semPrumoNoApp(ctx, 'fora');
    return;
  }
  // Na demonstração não há conta de verdade: sem pedidos (revisão, critérios, "não quero o Prumo").
  const comConta = !r.semConta && !demo;
  const situacao = r.situacao || (r.ultimo && r.ultimo.situacao) || null;
  // A "política" desta tela é ela mesma na demonstração (o texto de "Quem vê?"): sem link para si mesma.
  const politica = prumo.rotaDaPolitica() === ctx.rota ? null : prumo.rotaDaPolitica();
  const lista = pedidos && Array.isArray(pedidos.pedidos) ? pedidos.pedidos : [];
  const oposicaoEmAberto = prumo.pedidoEmAberto(lista, 'oposicao');

  ctx.mostrar(html`<div class="pilha prumo-duvidas">
    ${duvidas(credito || autorizacoes).map(([pergunta, resposta]) => html`<section class="prumo-duvida"><h2>${pergunta}</h2><p>${resposta}</p></section>`)}
    ${comConta && situacao === 'com-prumo' ? html`<section class="prumo-duvida">
      <h2>Não concorda com o seu Prumo?</h2>
      <p>Peça uma revisão. Uma pessoa vai olhar e responder aqui. Pedir nunca baixa o seu Prumo.</p>
      ${botao({ rotulo: 'Pedir revisão', acao: 'pedir-revisao', tipo: 'secundario', largo: true })}
    </section>` : ''}
    ${comConta ? html`<section class="prumo-duvida">
      <h2>Quer saber o que é considerado?</h2>
      ${botao({ rotulo: 'Pedir os critérios', acao: 'pedir-criterios', tipo: 'secundario', largo: true })}
    </section>` : ''}
    ${comConta && situacao !== 'desligado' ? html`<section class="prumo-duvida" data-duvida="oposicao">
      <h2>Não quer o Prumo?</h2>
      ${oposicaoEmAberto
    ? linhaDoPedidoEmAberto(oposicaoEmAberto)
    : html`<p>Você pode pedir para ele não ser calculado.</p>${botao({ rotulo: 'Não quero o Prumo', acao: 'oposicao', tipo: 'secundario', largo: true })}`}
    </section>` : ''}
    ${demo ? html`<p class="mudo" data-pedidos-na-demonstracao>${TEXTOS.pedidosNaDemonstracao}</p>` : ''}
    <nav class="prumo-links" aria-label="Mais sobre o Prumo">
      ${comConta ? botao({ rotulo: 'Seus pedidos', href: '#prumo-pedidos', tipo: 'texto', largo: true }) : ''}
      ${autorizacoes ? botao({ rotulo: 'Autorizações', href: '#autorizacoes', tipo: 'texto', largo: true }) : ''}
      ${politica ? botao({ rotulo: 'Política de privacidade', href: `#${politica}`, tipo: 'texto', largo: true }) : ''}
    </nav>
  </div>`);

  const enviarComTexto = async (tipo) => {
    if (await folhaDoPedido(tipo)) {
      aviso(TEXTOS.enviado, { tipo: 'ok' });
      ctx.ir('prumo-pedidos');
    }
  };
  ctx.acoes({
    'pedir-revisao': () => enviarComTexto('revisao'),
    'pedir-criterios': () => enviarComTexto('criterios'),
    oposicao: async () => {
      const sim = await confirmar({
        titulo: 'Não quero o Prumo',
        texto: 'Quando o pedido for aceito, o Prumo deixa de ser calculado. O que foi guardado com a sua conta é apagado; fica só uma cópia sem o seu nome, para estatística. Você pode pedir de volta depois.',
        sim: 'Não quero',
        nao: 'Voltar',
      });
      if (!sim) return;
      const p = await prumo.pedir('oposicao');
      if (p.ok) {
        aviso(TEXTOS.enviadoEmPedidos, { tipo: 'ok' });
        ctx.atualizar();
      } else {
        aviso(textoDoErroDoPedido(p.motivo, p.aPartirDe), { tipo: 'erro' });
      }
    },
  });
}

// ───────────────────────── "Seus pedidos" ─────────────────────────

async function renderPedidos(ctxDaRota) {
  const ctx = comFaixaDaDemonstracao(ctxDaRota, TEXTOS.demonstracao);
  ctx.acoes(acoesComuns(ctx));
  ctx.mostrar(telaCarregando(TEXTOS.carregandoPedidos));
  if (!(await prumoNaTela(ctx))) return;
  const r = await prumo.meusPedidos();
  if (r.semServidor) {
    semPrumoNoApp(ctx, 'fora');
    return;
  }
  if (r.semConta) {
    ctx.mostrar(telaSemConta(true));
    return;
  }
  if (r.erro) {
    ctx.mostrar(html`<div class="pilha" data-prumo-estado="erro">
      <p>Não deu para ver os pedidos agora. Tente de novo mais tarde.</p>
      ${botao({ rotulo: 'Tentar de novo', acao: 'tentar', tipo: 'secundario', largo: true })}
    </div>`);
    return;
  }
  if (!r.pedidos.length) {
    ctx.mostrar(vazio({ icone: 'folha', titulo: 'Nenhum pedido.' }));
    return;
  }
  ctx.mostrar(html`<div class="pilha" data-pedidos>
    ${r.pedidos.map((p) => cartao({
    titulo: NOMES_DOS_PEDIDOS[p.tipo],
    sub: p.criadoEm ? `Pedido em ${data(p.criadoEm)}` : '',
    selos: p.situacao === 'respondido'
      ? etiqueta(p.respondidoEm ? `Respondido em ${data(p.respondidoEm)}` : 'Respondido', 'ok')
      : etiqueta('Aguardando resposta'),
    conteudo: p.texto || p.resposta
      ? html`${p.texto ? html`<p class="prumo-texto-do-pedido" data-texto-do-pedido><span class="mudo">${TEXTOS.voceEscreveu}</span> ${p.texto}</p>` : ''}${p.resposta ? html`<p class="prumo-resposta" data-resposta>${p.resposta}</p>` : ''}`
      : '',
  }))}
  </div>`);
}

// ───────────────────────── selo e cartão (para a tela inicial e o perfil) ─────────────────────────

/**
 * O selo pequeno do Prumo (tela inicial): o desenho do nível e o número, que abre "Meu Prumo".
 * Recebe o que meuPrumo() devolveu; sem Prumo, sem conta ou desligado: nada.
 */
export function seloDoPrumo(p) {
  if (!p || p.situacao !== 'com-prumo') return html``;
  const nome = prumo.nomeDoNivel(p.nivel);
  return html`<a class="prumo-selo" href="#prumo" aria-label="Meu Prumo: ${p.pontos} de 1000, ${nome}" data-prumo-selo>${desenhoDaFase(p.nivel)}<span aria-hidden="true">${p.pontos}</span></a>`;
}

/**
 * O cartão "Meu Prumo" (para "Meu perfil"): "{pontos} · {nivel}" ou "Sem prumo ainda"; desligado ou sem conta: nada.
 * Recebe o que meuPrumo() devolveu.
 */
export function cartaoDoPrumo(p) {
  const r = p && p.erro && p.ultimo ? p.ultimo : p;
  if (!r || !['com-prumo', 'sem-prumo-ainda'].includes(r.situacao)) return html``;
  const linha = r.situacao === 'com-prumo' ? `${r.pontos} · ${prumo.nomeDoNivel(r.nivel)}` : TEXTOS.semPrumo;
  return html`<a class="cartao prumo-cartao" href="#prumo" data-prumo-cartao>
    ${desenhoDaFase(r.situacao === 'com-prumo' ? r.nivel : 'alicerce', { classe: r.situacao === 'com-prumo' ? '' : 'prumo-fase-apagada' })}
    <span class="prumo-cartao-texto"><strong>Meu Prumo</strong><span class="mudo">${linha}</span></span>
  </a>`;
}

export const rotas = [
  { padrao: /^prumo$/, titulo: 'Meu Prumo', simulado: false, exemplo: false, render: renderPrumo },
  { padrao: /^prumo-duvidas$/, titulo: 'Dúvidas sobre o Prumo', simulado: false, exemplo: false, render: renderDuvidas },
  { padrao: /^prumo-pedidos$/, titulo: 'Seus pedidos', simulado: false, exemplo: false, render: renderPedidos },
];
