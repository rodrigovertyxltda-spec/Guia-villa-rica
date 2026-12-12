// Comunidade: Configurações do espaço (desenho, seção 3.14), "Pessoas bloqueadas" e o que o espaço põe nas
// Configurações do app (`opcoesNoApp`, seção 2.8). "Quem vê" (some para o perfil "Só olhar"), Avisos, Fotos (só com a
// parte da IA ligada pelo dono), os links, "Neste aparelho" (esconder o botão não é sair) e "Meus dados" (baixar, sair,
// apagar em dois passos com "Quer baixar antes?" e o botão de segurar 2 segundos). "Meus dados" funciona sempre, mesmo
// com o espaço desligado: casca.js usa `baixarMeusDados` e `apagarMeuPerfil` no estado "Desligada".

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { lerInstalacao } from '../../instalacao.js';
import { entregarArquivo } from '../../compartilhar.js';
import { NOME_DO_ESPACO } from '../../nucleo/comunidade-nome.js';
import { t } from './textos.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, PRINCIPAL } from './casca.js';
import { desenhoDaConferencia, NOMES_DA_CONFERENCIA } from './desenhos-das-diretrizes.js';

const { html, cru } = ui;

/** Quanto tempo segurar "Sim, apagar tudo" (seção 3.14). */
export const SEGURAR_MS = 2000;
/** Com leitor de tela: o segundo toque vale até este tempo depois do primeiro. */
const SEGUNDO_TOQUE_MS = 8000;
const TAMANHO_DO_CONTATO = 1000;
const QUEM_PODE = Object.freeze(['todos', 'amigos', 'ninguem']);
const TIPOS_DE_AVISO = Object.freeze([
  ['mensagens', 'config.avisoMensagens'],
  ['comentarios', 'config.avisoComentarios'],
  ['marcacoes', 'config.avisoMarcacoes'],
  ['amizade', 'config.avisoAmizade'],
]);

const avisarErro = (erro) => ui.aviso(fraseDoErro(erro), { tipo: 'erro' });

// ───────────────────────── Meus dados: baixar ─────────────────────────

function nomeDoArquivo(blob) {
  return /zip/.test(blob.type || '') ? 'meus-dados-do-espaco.zip' : 'meus-dados-do-espaco.json';
}

/** Baixa o arquivo pronto e entrega (baixar ou o compartilhar do celular). Os erros viram aviso. */
async function entregarExportacao() {
  const r = await porta.baixarExportacao();
  const blob = r instanceof Blob ? r : r && r.blob instanceof Blob ? r.blob : null;
  if (!blob) {
    ui.aviso(t('estado.erro'), { tipo: 'erro' });
    return 'erro';
  }
  const entregue = await entregarArquivo({ blob, nome: nomeDoArquivo(blob), titulo: t('config.baixar') });
  if (entregue && (entregue.como === 'desistiu' || entregue.como === 'indisponivel')) return 'erro';
  return 'entregue';
}

/**
 * Pede o arquivo (se ainda não pediu) e diz onde ele está: 'pronto' (dá para baixar já) ou 'preparando'.
 * @returns {Promise<'pronto'|'preparando'>}
 */
async function prepararExportacao() {
  const st = await porta.exportacao();
  if (st && st.situacao === 'pronto') return 'pronto';
  if (!st || st.situacao !== 'preparando') await porta.pedirExportacao();
  const depois = await porta.exportacao().catch(() => null);
  return depois && depois.situacao === 'pronto' ? 'pronto' : 'preparando';
}

/**
 * "Baixar o que eu publiquei": pronto (antes ou logo depois de pedir), entrega o arquivo; senão pede (um por dia) e
 * avisa que está preparando (o aviso chega em Avisos quando ficar pronto). Nunca diz "preparando" e "baixar" ao mesmo
 * tempo. Nunca falha para fora (os erros viram aviso).
 * @returns {Promise<'entregue'|'preparando'|'erro'>}
 */
export async function baixarMeusDados() {
  try {
    if ((await prepararExportacao()) === 'pronto') return await entregarExportacao();
    ui.aviso(t('config.baixarPreparando'), { tipo: 'ok' });
    return 'preparando';
  } catch (erro) {
    avisarErro(erro);
    return 'erro';
  }
}

// ───────────────────────── Meus dados: apagar ─────────────────────────

/** De quanto em quanto tempo a folha de apagar olha se o arquivo pedido ficou pronto. */
const ESPERA_DO_ARQUIVO_MS = 3000;

function passoDoBaixarAntes() {
  return html`<div class="pilha" data-esp-apagar-passo="baixar-antes">
    <div class="folha-acoes">
      ${ui.botao({ rotulo: t('config.apagarAntesBaixar'), acao: 'apagar-baixar', icone: 'baixar', largo: true })}
      ${ui.botao({ rotulo: t('config.apagarAntesSeguir'), acao: 'apagar-seguir', tipo: 'secundario', largo: true })}
    </div>
  </div>`;
}

/**
 * "Baixar" tocado: a folha não avança enquanto o arquivo não for entregue. Preparando: a frase diz para esperar (ou
 * seguir sem o arquivo, que se perde junto); "Baixar o arquivo" e "Seguir para apagar" ficam desligados. Pronto:
 * "Baixar o arquivo" liga. Entregue: "Seguir para apagar" liga.
 * @param {'preparando'|'pronto'|'entregue'} situacao
 */
function passoDoArquivo(situacao) {
  const frase = situacao === 'entregue' ? t('config.apagarBaixado')
    : situacao === 'pronto' ? t('config.apagarArquivoPronto') : t('config.apagarPreparando');
  return html`<div class="pilha" data-esp-apagar-passo="arquivo" data-esp-arquivo="${situacao}">
    <p role="status" aria-live="polite" data-esp-arquivo-frase>${frase}</p>
    ${situacao === 'entregue' ? '' : html`<p class="mudo pequeno">${t('config.apagarPerdeArquivo')}</p>`}
    <div class="folha-acoes">
      ${situacao === 'entregue' ? '' : ui.botao({ rotulo: t('config.baixarPronto'), acao: 'apagar-baixar-arquivo', icone: 'baixar', largo: true, desligado: situacao !== 'pronto' })}
      ${ui.botao({ rotulo: t('config.apagarSeguirBotao'), acao: 'apagar-seguir', tipo: situacao === 'entregue' ? 'primario' : 'secundario', largo: true, desligado: situacao !== 'entregue' })}
      ${situacao === 'entregue' ? '' : ui.botao({ rotulo: t('config.apagarAntesSeguir'), acao: 'apagar-seguir-sem', tipo: 'texto', largo: true })}
      ${ui.botao({ rotulo: t('comum.cancelar'), acao: 'fechar-folha', tipo: 'texto', largo: true })}
    </div>
  </div>`;
}

function passoDoQueSome() {
  return html`<div class="pilha" data-esp-apagar-passo="o-que-some">
    <ul class="esp-linhas-simples">
      <li>${t('config.apagarLinha1')}</li>
      <li>${t('config.apagarLinha2')}</li>
      <li>${t('config.apagarLinha3')}</li>
      <li>${t('config.apagarLinha4')}</li>
      <li>${t('config.apagarLinha5')}</li>
    </ul>
    <div class="folha-acoes">
      ${ui.botao({ rotulo: t('config.apagarBotao'), acao: 'apagar-ir', tipo: 'perigo', icone: 'lixeira', largo: true })}
      ${ui.botao({ rotulo: t('comum.cancelar'), acao: 'fechar-folha', tipo: 'secundario', largo: true })}
    </div>
  </div>`;
}

function passoDoSegurar() {
  return html`<div class="pilha" data-esp-apagar-passo="segurar">
    <p>${t('config.apagarSegure')}</p>
    <button class="botao botao-perigo botao-largo esp-segurar" type="button" data-esp-segurar aria-describedby="esp-segurar-dica">
      <span class="esp-segurar-enche" aria-hidden="true"></span><span class="esp-segurar-texto">${t('config.apagarSim')}</span>
    </button>
    <p class="mudo pequeno" id="esp-segurar-dica" data-esp-segurar-dica role="status" aria-live="polite"></p>
    ${ui.botao({ rotulo: t('comum.cancelar'), acao: 'fechar-folha', tipo: 'secundario', largo: true })}
  </div>`;
}

/**
 * Liga o botão de segurar: com o dedo ou o mouse, só vale segurando SEGURAR_MS (o fundo enche); soltar antes não conta
 * nada, seja qual for o tempo segurado. Com leitor de tela ou teclado (o toque chega sem dedo na tela antes), o
 * primeiro toque pede "Toque de novo para confirmar." e o segundo confirma.
 * @param {HTMLButtonElement} botao
 * @param {() => void} confirmado
 * @returns {() => void} desliga
 */
export function ligarSegurar(botao, confirmado) {
  const dica = botao.parentElement && botao.parentElement.querySelector('[data-esp-segurar-dica]');
  let relogio = null;
  // Um dedo (ou o mouse) desceu no botão e o "click" que vem dele ainda não chegou: esse click nunca conta.
  let dedoDesceu = false;
  let primeiroToqueEm = -Infinity;
  let feito = false;
  const agora = () => (typeof performance !== 'undefined' ? performance.now() : 0);

  const soltar = () => {
    if (relogio) clearTimeout(relogio);
    relogio = null;
    botao.classList.remove('esp-segurando');
  };
  const confirmar = () => {
    if (feito) return;
    feito = true;
    soltar();
    botao.classList.add('esp-cheio');
    confirmado();
  };
  const aoDescer = (evento) => {
    if (evento.button !== undefined && evento.button !== 0) return;
    dedoDesceu = true;
    soltar();
    botao.classList.add('esp-segurando');
    relogio = setTimeout(confirmar, SEGURAR_MS);
  };
  // Teclado (Enter ou espaço): o click que vem a seguir é do teclado, mesmo que um dedo tenha descido e saído do botão.
  const aoTeclar = (evento) => {
    if (evento.key === 'Enter' || evento.key === ' ') dedoDesceu = false;
  };
  const aoClicar = (evento) => {
    evento.preventDefault();
    // Click que veio de um dedo ou do mouse no próprio botão: não vale (só segurar), nem como primeiro toque.
    if (dedoDesceu) {
      dedoDesceu = false;
      return;
    }
    const t0 = agora();
    if (t0 - primeiroToqueEm < SEGUNDO_TOQUE_MS) {
      confirmar();
      return;
    }
    primeiroToqueEm = t0;
    if (dica) dica.textContent = t('config.apagarDeNovo');
  };
  const naoMenu = (e) => e.preventDefault();
  botao.addEventListener('pointerdown', aoDescer);
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) botao.addEventListener(ev, soltar);
  botao.addEventListener('keydown', aoTeclar);
  botao.addEventListener('contextmenu', naoMenu);
  botao.addEventListener('click', aoClicar);
  return () => {
    soltar();
    botao.removeEventListener('pointerdown', aoDescer);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) botao.removeEventListener(ev, soltar);
    botao.removeEventListener('keydown', aoTeclar);
    botao.removeEventListener('contextmenu', naoMenu);
    botao.removeEventListener('click', aoClicar);
  };
}

/**
 * "Apagar meu perfil do {espaco}": "Quer baixar antes?" → as 5 linhas → "Apagar" → "Sim, apagar tudo" (segurar).
 * Funciona com o espaço desligado (Meus dados). Não mexe na conta do app nem na obra.
 * @param {object|null} [ctx] a tela de onde veio (para redesenhar); dentro do espaço, volta para a tela inicial
 * @returns {Promise<boolean>} true quando apagou
 */
export async function apagarMeuPerfil(ctx = null) {
  let apagou = false;
  let aberta = true;
  let desligar = () => {};
  let espera = 0;
  let ocupado = false;
  const pararDeEsperar = () => {
    if (espera) clearTimeout(espera);
    espera = 0;
  };
  const f = ui.folha({
    titulo: t('config.apagarAntes'),
    conteudo: html`<div data-esp-apagar>${passoDoBaixarAntes()}</div>`,
    aoFechar: () => {
      aberta = false;
      pararDeEsperar();
      desligar();
    },
    acoes: {
      // "Baixar": a folha só avança depois de entregar o arquivo (ou de a pessoa escolher seguir sem ele).
      'apagar-baixar': () => baixarAntes(),
      'apagar-baixar-arquivo': () => baixarAntes(),
      'apagar-seguir': () => irPara('o-que-some'),
      'apagar-seguir-sem': () => irPara('o-que-some'),
      'apagar-ir': () => irPara('segurar'),
    },
  });
  const lugar = f.raiz.querySelector('[data-esp-apagar]');
  const tituloDaFolha = f.caixa.querySelector('.folha-topo h2');

  async function baixarAntes() {
    if (ocupado || !aberta) return;
    ocupado = true;
    try {
      const onde = await prepararExportacao();
      if (!aberta) return;
      if (onde === 'pronto') {
        const r = await entregarExportacao();
        if (aberta) mostrarArquivo(r === 'entregue' ? 'entregue' : 'pronto');
      } else {
        mostrarArquivo('preparando');
      }
    } catch (erro) {
      avisarErro(erro);
    } finally {
      ocupado = false;
    }
  }

  /** Preparando: olha de novo a cada pouco, enquanto a folha estiver aberta; pronto, liga "Baixar o arquivo". */
  function esperarFicarPronto() {
    pararDeEsperar();
    espera = setTimeout(async () => {
      espera = 0;
      if (!aberta) return;
      const st = await porta.exportacao().catch(() => null);
      if (!aberta || !lugar.querySelector('[data-esp-arquivo="preparando"]')) return;
      if (st && st.situacao === 'pronto') mostrarArquivo('pronto');
      else esperarFicarPronto();
    }, ESPERA_DO_ARQUIVO_MS);
  }

  function mostrarArquivo(situacao) {
    desligar();
    pararDeEsperar();
    lugar.innerHTML = passoDoArquivo(situacao).toString();
    if (situacao === 'preparando') esperarFicarPronto();
    const foco = lugar.querySelector('button:not([disabled])');
    if (foco) foco.focus();
  }

  function irPara(passo) {
    desligar();
    pararDeEsperar();
    if (passo === 'o-que-some') {
      if (tituloDaFolha) tituloDaFolha.textContent = t('config.apagar');
      lugar.innerHTML = passoDoQueSome().toString();
    } else {
      lugar.innerHTML = passoDoSegurar().toString();
      const botao = lugar.querySelector('[data-esp-segurar]');
      desligar = ligarSegurar(botao, () => apagarDeVez());
    }
    const foco = lugar.querySelector('button');
    if (foco) foco.focus();
  }

  async function apagarDeVez() {
    try {
      await porta.apagarPerfil();
      apagou = true;
      f.fechar(true);
      ui.aviso(t('config.apagado'), { tipo: 'ok' });
      if (location.hash.startsWith('#comunidade')) location.hash = '#inicio';
      else if (ctx && typeof ctx.atualizar === 'function') ctx.atualizar();
    } catch (erro) {
      avisarErro(erro);
      irPara('o-que-some');
    }
  }

  await f.fechada;
  return apagou;
}

// ───────────────────────── a tela de Configurações ─────────────────────────

function radios(nome, rotulo, valor, opcoes, linha = '') {
  return html`<fieldset class="esp-escolha" data-esp-privacidade="${nome}">
    <legend class="campo-rotulo">${rotulo}</legend>
    ${opcoes.map(([v, texto]) => html`<label class="campo campo-marca esp-radio"><input type="radio" name="${nome}" value="${v}" data-mudou="mudar-privacidade"${v === valor ? cru(' checked') : ''}><span>${texto}</span></label>`)}
    ${linha ? html`<p class="mudo pequeno">${linha}</p>` : ''}
  </fieldset>`;
}

function chave(nome, rotulo, ligado, acao, linha = '') {
  return html`<div class="esp-chave-bloco"><label class="campo campo-marca esp-chave"><input type="checkbox" name="${nome}" data-mudou="${acao}"${ligado ? cru(' checked') : ''}><span>${rotulo}</span></label>
    ${linha ? html`<p class="mudo pequeno">${linha}</p>` : ''}</div>`;
}

function blocoQuemVe(perfil) {
  const p = perfil.privacidade || {};
  return ui.secao(t('config.quemVe'), ui.cartao({
    conteudo: html`<div class="pilha" data-esp-quem-ve>
      ${radios('publicacoes', t('config.minhasPublicacoes'), p.publicacoes || 'todos', [['todos', t('config.todos')], ['amigos', t('config.soAmigos')]])}
      ${radios('mensagens', t('config.mensagens'), QUEM_PODE.includes(p.mensagens) ? p.mensagens : 'todos', [['todos', t('config.mensagensTodos')], ['amigos', t('config.soAmigos')], ['ninguem', t('config.ninguem')]])}
      ${radios('comentarios', t('config.comentarios'), QUEM_PODE.includes(p.comentarios) ? p.comentarios : 'todos', [['todos', t('config.todos')], ['amigos', t('config.soAmigos')], ['ninguem', t('config.ninguem')]], t('config.comentariosLinha'))}
      ${perfil.ofereceServico === true ? chave('aparecerEmProcurar', t('config.procurar'), p.aparecerEmProcurar !== false, 'mudar-privacidade', t('config.procurarLinha')) : ''}
      ${chave('sugerirParaAmizade', t('config.sugestoes'), p.sugerirParaAmizade === true, 'mudar-privacidade')}
    </div>`,
  }));
}

function blocoAvisos(perfil) {
  const a = perfil.avisos || {};
  const porTipo = a.porTipo || {};
  return ui.secao(t('config.avisos'), ui.cartao({
    conteudo: html`<div class="pilha" data-esp-avisos-config>
      ${chave('pontinho', t('config.pontinho'), a.pontinho !== false, 'mudar-avisos')}
      ${TIPOS_DE_AVISO.map(([k, rotulo]) => chave(`aviso-${k}`, t(rotulo), porTipo[k] !== false, 'mudar-avisos'))}
    </div>`,
  }));
}

function blocoFotos(estado) {
  const ligada = estado.aceites && estado.aceites.iaNasFotos != null;
  return ui.secao(t('config.fotos'), ui.cartao({
    conteudo: html`<div class="pilha" data-esp-fotos-config>
      ${chave('iaNasFotos', t('config.ia'), ligada, 'mudar-ia', t('config.iaLinha'))}
      ${ui.botao({ rotulo: t('config.iaOQueVe'), acao: 'o-que-a-ia-ve', tipo: 'texto', icone: 'olho' })}
    </div>`,
  }));
}

function blocoLinks() {
  return ui.cartao({
    conteudo: ui.lista([
      { titulo: t('config.bloqueados'), icone: 'cadeado', href: '#comunidade-bloqueados' },
      { titulo: t('eu.denuncias'), icone: 'alerta', href: '#comunidade-denuncias' },
      { titulo: t('eu.diretrizes'), icone: 'info', href: '#comunidade-diretrizes' },
      { titulo: t('eu.ordem'), icone: 'info', href: '#comunidade-ordem' },
    ]),
  });
}

function blocoAparelho() {
  return ui.secao(t('config.aparelho'), ui.cartao({
    conteudo: html`<div class="pilha" data-esp-aparelho>
      <div class="pilha">
        ${ui.botao({ rotulo: t('config.esconderBotao'), acao: 'esconder-botao', tipo: 'secundario', largo: true })}
        <p class="mudo pequeno">${t('config.esconderBotaoLinha')}</p>
      </div>
      <div class="pilha">
        ${ui.botao({ rotulo: t('config.apagarAparelho'), acao: 'apagar-aparelho', tipo: 'secundario', icone: 'lixeira', largo: true })}
        <p class="mudo pequeno">${t('config.apagarAparelhoLinha')}</p>
      </div>
    </div>`,
  }));
}

function blocoMeusDados(saiu) {
  return ui.secao(t('config.meusDados'), ui.cartao({
    conteudo: html`<div class="pilha" data-esp-meus-dados>
      <div class="pilha">
        ${ui.botao({ rotulo: t('config.baixar'), acao: 'baixar-meus-dados', icone: 'baixar', tipo: 'secundario', largo: true })}
        <p class="mudo pequeno">${t('config.baixarLinha')}</p>
      </div>
      <div class="pilha">
        ${saiu
          ? ui.botao({ rotulo: t('estado.saiuVoltar'), acao: 'voltar-ao-espaco', largo: true, dados: PRINCIPAL })
          : ui.botao({ rotulo: t('config.sair'), acao: 'sair-do-espaco', tipo: 'secundario', largo: true })}
        <p class="mudo pequeno">${saiu ? t('estado.saiu') : t('config.sairLinha')}</p>
      </div>
      ${ui.botao({ rotulo: t('config.apagar'), acao: 'apagar-meu-perfil', icone: 'lixeira', tipo: 'perigo', largo: true })}
    </div>`,
  }));
}

function blocoEquipe() {
  return ui.secao(t('config.equipe'), ui.cartao({
    conteudo: html`<form class="pilha" data-acao="falar-com-equipe" data-esp-contato novalidate>
      ${ui.campo({ rotulo: t('contato.texto'), nome: 'texto', tipo: 'textarea', linhas: 4, maximo: TAMANHO_DO_CONTATO })}
      ${ui.botao({ rotulo: t('contato.enviar'), envia: true, tipo: 'secundario', largo: true })}
    </form>`,
  }));
}

function lerPrivacidade(raiz, perfil) {
  const marcado = (nome, padrao) => {
    const el = raiz.querySelector(`input[name="${nome}"]:checked`);
    return el ? el.value : padrao;
  };
  const caixa = (nome, padrao) => {
    const el = raiz.querySelector(`input[name="${nome}"]`);
    return el ? el.checked : padrao;
  };
  const p = perfil.privacidade || {};
  return {
    publicacoes: marcado('publicacoes', p.publicacoes || 'todos'),
    mensagens: marcado('mensagens', p.mensagens || 'todos'),
    comentarios: marcado('comentarios', p.comentarios || 'todos'),
    aparecerEmProcurar: perfil.ofereceServico === true ? caixa('aparecerEmProcurar', true) : false,
    sugerirParaAmizade: caixa('sugerirParaAmizade', p.sugerirParaAmizade === true),
  };
}

function lerAvisos(raiz) {
  const caixa = (nome) => {
    const el = raiz.querySelector(`input[name="${nome}"]`);
    return el ? el.checked : true;
  };
  return { pontinho: caixa('pontinho'), porTipo: Object.fromEntries(TIPOS_DE_AVISO.map(([k]) => [k, caixa(`aviso-${k}`)])) };
}

function abrirOQueAIaVe() {
  const f = ui.folha({
    titulo: t('config.iaOQueVe'),
    conteudo: html`<div class="pilha" data-esp-o-que-a-ia-ve>
      <p>${t('config.iaLinha')}</p>
      <ul class="esp-conferencia" role="list">${NOMES_DA_CONFERENCIA.map((n) => html`<li>${desenhoDaConferencia(n)}<span>${t(`conf.${n}`)}</span></li>`)}</ul>
      ${ui.botao({ rotulo: t('comum.pronto'), acao: 'fechar-folha', tipo: 'secundario', largo: true })}
    </div>`,
  });
  return f.fechada;
}

/** A tela `comunidade-config`. */
export async function telaConfig(ctx) {
  const g = await abrirComGuarda(ctx, { aceitaSaiu: true });
  if (!g) return;
  const e = g.estado;
  const saiu = e.perfil && e.perfil.situacao === 'saiu';
  let perfil = null;
  if (!saiu) {
    try {
      const r = await porta.meuPerfil();
      perfil = r && r.perfil ? r.perfil : null;
    } catch (erro) {
      mostrarErro(ctx, erro);
      return;
    }
  }
  const montado = Boolean(perfil && perfil.soOlhar !== true);
  const comIa = Boolean(e.partes && e.partes.iaNasFotos === true) && montado;
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="config">
    ${montado ? blocoQuemVe(perfil) : ''}
    ${perfil ? blocoAvisos(perfil) : ''}
    ${comIa ? blocoFotos(e) : ''}
    ${blocoLinks()}
    ${blocoAparelho()}
    ${blocoMeusDados(saiu)}
    ${blocoEquipe()}
  </section>`);

  ctx.acoes({
    'mudar-privacidade': async () => {
      if (!perfil) return;
      const nova = lerPrivacidade(ctx.raiz, perfil);
      try {
        const r = await porta.mudarPrivacidade(nova);
        perfil = { ...perfil, privacidade: (r && r.privacidade) || nova };
        ui.aviso(t('config.mudou'), { tipo: 'ok' });
      } catch (erro) {
        avisarErro(erro);
        ctx.atualizar();
      }
    },
    'mudar-avisos': async () => {
      try {
        await porta.mudarAvisos(lerAvisos(ctx.raiz));
        ui.aviso(t('config.mudou'), { tipo: 'ok' });
      } catch (erro) {
        avisarErro(erro);
        ctx.atualizar();
      }
    },
    'mudar-ia': async (el) => {
      try {
        const versao = (e.versoes && Number.isInteger(e.versoes.iaNasFotos)) ? e.versoes.iaNasFotos : 1;
        await porta.aceitar({ iaNasFotos: el.checked ? versao : null });
        ui.aviso(t('config.mudou'), { tipo: 'ok' });
      } catch (erro) {
        avisarErro(erro);
        ctx.atualizar();
      }
    },
    'o-que-a-ia-ve': () => abrirOQueAIaVe(),
    'esconder-botao': async () => {
      try {
        await porta.mostrar(false);
        ui.aviso(t('config.escondido'), { tipo: 'ok' });
        location.hash = '#inicio';
      } catch (erro) {
        avisarErro(erro);
      }
    },
    'apagar-aparelho': async () => {
      const ok = await ui.confirmar({ titulo: t('config.apagarAparelho'), texto: t('config.apagarAparelhoLinha'), sim: t('comum.apagar'), nao: t('comum.cancelar'), perigo: true });
      if (!ok) return;
      try {
        await porta.apagarTudoDoAparelho();
        ui.aviso(t('config.apagadoAparelho'), { tipo: 'ok' });
        ctx.atualizar();
      } catch (erro) {
        avisarErro(erro);
      }
    },
    'baixar-meus-dados': () => baixarMeusDados(),
    'sair-do-espaco': async () => {
      const ok = await ui.confirmar({ titulo: t('config.sair'), texto: t('config.sairLinha'), sim: t('configApp.sair'), nao: t('comum.cancelar') });
      if (!ok) return;
      try {
        await porta.sair();
        ui.aviso(t('estado.saiu'), { tipo: 'ok' });
        ctx.atualizar();
      } catch (erro) {
        avisarErro(erro);
      }
    },
    'voltar-ao-espaco': async () => {
      try {
        await porta.voltar();
        ui.aviso(t('config.voltou'), { tipo: 'ok' });
        ctx.atualizar();
      } catch (erro) {
        avisarErro(erro);
      }
    },
    'apagar-meu-perfil': () => apagarMeuPerfil(ctx),
    'falar-com-equipe': async (form, _evento, dados) => {
      const texto = String((dados && dados.texto) || '').trim();
      if (!texto) {
        const campo = form.querySelector('textarea[name="texto"]');
        if (campo) campo.focus();
        return;
      }
      try {
        await porta.falarComAEquipe({ assunto: 'outro', texto: texto.slice(0, TAMANHO_DO_CONTATO) });
        form.reset();
        ui.aviso(t('contato.enviado'), { tipo: 'ok' });
      } catch (erro) {
        avisarErro(erro);
      }
    },
  });
}

// ───────────────────────── Pessoas bloqueadas ─────────────────────────

/** A tela `comunidade-bloqueados`. */
export async function telaBloqueados(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  let r;
  try {
    r = await porta.bloqueios();
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  const itens = (Array.isArray(r && r.itens) ? r.itens : []).filter((b) => b && typeof b.id === 'string');
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="bloqueados">
    ${itens.length
      ? html`<ul class="lista esp-bloqueados" role="list">${itens.map((b) => {
        const nome = b.perfil && typeof b.perfil.apelido === 'string' && b.perfil.apelido ? b.perfil.apelido : t('bloqueados.saiu');
        return html`<li class="esp-bloqueado" data-esp-bloqueio="${b.id}">
          ${ui.avatar(nome)}<span class="esp-bloqueado-nome">${nome}</span>
          ${ui.botao({ rotulo: t('bloqueados.desbloquear'), acao: 'desbloquear', tipo: 'secundario', dados: { id: b.id } })}
        </li>`;
      })}</ul>`
      : html`<p class="mudo" data-esp-vazio>${t('bloqueados.vazio')}</p>`}
  </section>`);
  ctx.acoes({
    desbloquear: async (el) => {
      try {
        await porta.desbloquear(el.dataset.id);
        ui.aviso(t('bloqueados.feito'), { tipo: 'ok' });
        ctx.atualizar();
      } catch (erro) {
        avisarErro(erro);
      }
    },
  });
}

// ───────────────────────── nas Configurações do app (js/config.js) ─────────────────────────

const NADA = Object.freeze({ html: html``, acoes: Object.freeze({}) });

/**
 * O que o espaço põe nas Configurações do app (seção 2.8 e 3.14). Só uma destas, nunca as duas:
 * - instalação ligada e o espaço podendo aparecer (`visivel({ ignorarMostrar: true })`): a chave "Mostrar o {espaco}";
 *   ao desligar com perfil feito, pergunta uma vez "Quer também sair do {espaco}?" ("Sair" / "Só esconder o botão");
 * - instalação desligada e perfil feito neste aparelho: só "Baixar o que eu publiquei" e "Apagar meu perfil".
 * Fora disso, nada (nem o nome do espaço).
 * @returns {Promise<{ html: import('../../ui.js').Trecho, acoes: Record<string, Function> }>}
 */
export async function opcoesNoApp() {
  let inst = null;
  try {
    inst = await lerInstalacao();
  } catch {
    inst = null;
  }
  const ligada = Boolean(inst && inst.comunidade === true);
  if (ligada) {
    if (!porta.visivel({ ignorarMostrar: true })) return NADA;
    return {
      html: ui.secao(NOME_DO_ESPACO, ui.cartao({
        conteudo: html`<div class="pilha" data-esp-config-app="mostrar">
          ${chave('comunidade-mostrar', t('configApp.mostrar'), porta.visivel(), 'comunidade-mostrar', t('configApp.mostrarLinha'))}
        </div>`,
      }), undefined, 'capacetesConversando'),
      acoes: {
        'comunidade-mostrar': async (el) => {
          try {
            if (el.checked) {
              await porta.mostrar(true);
            } else {
              if (porta.temPerfilNesteAparelho()) {
                const sair = await ui.confirmar({ titulo: t('configApp.sairPergunta'), texto: t('configApp.mostrarLinha'), sim: t('configApp.sair'), nao: t('configApp.soEsconder') });
                if (sair) await porta.sair().catch((erro) => avisarErro(erro));
              }
              await porta.mostrar(false);
            }
            ui.aviso(t('config.mudou'), { tipo: 'ok' });
          } catch (erro) {
            avisarErro(erro);
          }
        },
      },
    };
  }
  if (!porta.temPerfilNesteAparelho()) return NADA;
  return {
    html: ui.secao(NOME_DO_ESPACO, ui.cartao({
      conteudo: html`<div class="pilha" data-esp-config-app="meus-dados">
        ${ui.botao({ rotulo: t('config.baixar'), acao: 'comunidade-baixar', icone: 'baixar', tipo: 'secundario', largo: true })}
        ${ui.botao({ rotulo: t('config.apagar'), acao: 'comunidade-apagar', icone: 'lixeira', tipo: 'perigo', largo: true })}
      </div>`,
    }), undefined, 'capacetesConversando'),
    acoes: {
      'comunidade-baixar': () => baixarMeusDados(),
      'comunidade-apagar': () => apagarMeuPerfil(null),
    },
  };
}
