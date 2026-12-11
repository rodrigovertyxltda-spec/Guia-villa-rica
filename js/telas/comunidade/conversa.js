// Comunidade: uma conversa (`comunidade-conversa-<id>`; desenho, seções 3.11 e 5.6). Em cima, a foto e o apelido de
// quem está do outro lado (o toque abre o perfil) e o menu (Denunciar, Bloquear, Silenciar); logo abaixo, fixo, o
// lembrete de segurança em duas linhas (cinza, não é de ninguém) e, quando a conversa veio de uma publicação, o cartão
// "Sobre: ...". As mensagens: texto (até 2000) e foto (câmera ou galeria, pelo editor, com a linha "Sem menor de idade e
// sem documento na foto."). Telefone e e-mail não saem daqui, nem entre amigos: o filtro do aparelho marca o trecho em
// amarelo antes de mandar e o servidor confere de novo (422 texto-com-contato). Embaixo da mensagem recebida, o aviso
// de golpe e o de "chamou para fora" (o servidor marca; a tela só mostra), cada um com "Denunciar". Foto de quem não é
// amigo chega coberta ("Foto de {apelido}." com "Ver"). "Apagar para os dois" até 10 minutos depois de mandar (o
// servidor guarda o texto escondido por 30 dias, só para uma denúncia daquela conversa com "Sim"); depois, só "Apagar
// para mim". Pedido que chegou: a mensagem aparece sem a outra pessoa saber que foi lida, com "Aceitar" e "Recusar"
// (silencioso). Meu pedido: "Espere {apelido} aceitar para mandar mais." e nada sai. Sem internet: a mensagem de texto
// fica com o relógio e sai quando a internet voltar.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import * as tempo from '../../tempo.js';
import { TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import { avisos as avisosDoFiltro } from '../../nucleo/comunidade-filtro.js';
import { podeApagarParaOsDois } from '../../nucleo/comunidade-conversa.js';
import { campoComVoz } from '../voz.js';
import { t } from './textos.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, podeAgir, PRINCIPAL } from './casca.js';
import { avatarDe, seloDeExemplo, carregarFotos, fotoDoServidor, nomeDoTipo, FORMATO_DO_ID_NA_ROTA } from './cartao.js';
import { abrirEditor } from './editor-foto.js';
import { acharConversa, guardarConversa, esquecerConversa, estadoVazio } from './conversas.js';
import { perguntarBloqueio } from './denunciar.js';

const { html, cru } = ui;

const MAXIMO = TAMANHOS.mensagem;

// ───────────────────────── pedaços ─────────────────────────

const doisDigitos = (n) => String(n).padStart(2, '0');

/** "14:05" de um instante (relógio do aparelho). */
function horaDe(instante) {
  if (typeof instante !== 'string' || !instante) return '';
  const { hora, minuto } = tempo.horaLocal(instante);
  return `${doisDigitos(hora)}:${doisDigitos(minuto)}`;
}

/** "Hoje", "Ontem", "Há 3 dias", "Em 2 de dezembro" (separador dos dias). */
function diaDe(instante) {
  const s = tempo.haQuanto(instante);
  return s ? s.charAt(0).toLocaleUpperCase('pt-BR') + s.slice(1) : '';
}

/**
 * O texto com os trechos marcados pelo filtro (o texto entra como texto; cada trecho num <mark>).
 * @param {string} texto
 * @param {{inicio: number, fim: number, motivo: string}[]} marcas
 */
function textoComMarcas(texto, marcas) {
  const s = typeof texto === 'string' ? texto : '';
  const ordem = (Array.isArray(marcas) ? marcas : [])
    .filter((m) => Number.isInteger(m.inicio) && Number.isInteger(m.fim) && m.fim > m.inicio && m.inicio >= 0 && m.fim <= s.length)
    .sort((a, b) => a.inicio - b.inicio);
  const pedacos = [];
  let ate = 0;
  for (const m of ordem) {
    if (m.inicio < ate) continue;
    pedacos.push(s.slice(ate, m.inicio));
    pedacos.push(html`<mark class="esp-msg-marca" data-esp-marca="${m.motivo}">${s.slice(m.inicio, m.fim)}<span class="so-leitor"> (${t('leitor.marcado', { motivo: t('conversa.contatoAquiDentro') })})</span></mark>`);
    ate = m.fim;
  }
  pedacos.push(s.slice(ate));
  return html`${pedacos}`;
}

/** O aviso que fica embaixo de uma mensagem recebida (golpe ou "chamou para fora"), com "Denunciar". */
function avisoDaMensagem(tipo, m) {
  const frase = tipo === 'golpe' ? t('conversa.golpe') : t('conversa.contatoDeFora');
  return html`<div class="esp-msg-aviso" role="note" data-esp-aviso-msg="${tipo}">
    ${ui.icone('alerta')}<p>${frase}</p>
    ${ui.botao({ rotulo: t('conversa.avisoDenunciar'), href: `#comunidade-denunciar-mensagem-${m.id}`, tipo: 'texto' })}
  </div>`;
}

/**
 * Na demonstração não há quem receba: debaixo da minha mensagem, o aviso que a outra pessoa veria (sem "Denunciar").
 */
function avisoDaDemonstracao(m) {
  const frases = [];
  if (m.avisoDeGolpe === true) frases.push(t('conversa.golpe'));
  if (m.chamouParaFora === true) frases.push(t('conversa.contatoDeFora'));
  return html`<div class="esp-msg-aviso" role="note" data-esp-aviso-demo="${m.avisoDeGolpe === true ? 'golpe' : 'fora'}">
    ${ui.icone('alerta')}<div class="pilha"><p class="mudo">${t('demo.avisoQuemRecebe')}</p>${frases.map((f) => html`<p>${f}</p>`)}</div>
  </div>`;
}

/**
 * Os trechos que o servidor barrou (422 texto-com-contato): com início e fim, ou só o trecho (achado no texto). Sem
 * nada que dê para marcar, vale o filtro do aparelho.
 */
function marcasDoServidor(erro, texto) {
  const marcados = erro && erro.dados && Array.isArray(erro.dados.marcados) ? erro.dados.marcados : [];
  const marcas = [];
  for (const m of marcados) {
    if (!m || typeof m !== 'object') continue;
    if (Number.isInteger(m.inicio) && Number.isInteger(m.fim)) {
      marcas.push({ inicio: m.inicio, fim: m.fim, motivo: m.motivo || 'contato' });
    } else if (typeof m.trecho === 'string' && m.trecho) {
      const i = texto.indexOf(m.trecho);
      if (i >= 0) marcas.push({ inicio: i, fim: i + m.trecho.length, motivo: m.motivo || 'contato' });
    }
  }
  return marcas.length ? marcas : avisosDoFiltro(texto, { onde: 'conversa' });
}

/** Mensagem que a tela entende (as de "sistema" não entram: o lembrete fixo já está em cima). */
function mensagemValida(m) {
  return Boolean(m && typeof m === 'object' && (m.de === 'eu' || m.de === 'outro')
    && (m.id === null || (typeof m.id === 'string' && FORMATO_DO_ID_NA_ROTA.test(m.id)) || typeof m.local === 'string'));
}

// ───────────────────────── a tela ─────────────────────────

/**
 * A tela `comunidade-conversa-<id>`.
 * @param {object} ctx
 * @param {string} id
 */
export async function telaConversa(ctx, id) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  if (typeof id !== 'string' || !FORMATO_DO_ID_NA_ROTA.test(id)) {
    telaQueSumiu(g);
    return;
  }

  // Quem está do outro lado, a situação e de qual lista veio (a lista guarda; sem ela, as três listas).
  let achada = await acharConversa(id);
  let r;
  try {
    r = await porta.mensagens(id);
  } catch (erro) {
    if (erro && (erro.codigo === 'nao-encontrado' || erro.status === 404)) {
      await telaSemConversa(ctx, g, achada);
      return;
    }
    mostrarErro(ctx, erro);
    return;
  }
  if (r && r.conversa && typeof r.conversa === 'object') {
    guardarConversa({ ...r.conversa, id }, r.conversa.pedidoMeu === false ? 'pedidos' : undefined);
    achada = await acharConversa(id);
  }
  const conversa = achada ? { ...achada.conversa } : { id, com: null, situacao: 'aberta' };
  const com = conversa.com && typeof conversa.com === 'object' && typeof conversa.com.id === 'string' ? conversa.com : null;
  const apelido = com && com.apelido ? com.apelido : '';
  if (apelido) ctx.titulo(apelido);

  let msgs = (r && Array.isArray(r.itens) ? r.itens : []).filter(mensagemValida);
  let maisAntigas = Boolean(r && r.maisAntigas);
  const reveladas = new Set();
  let numeroLocal = 0;

  // O modo do fim da tela: escrever, pedido que chegou, meu pedido esperando, mensagens fechadas, bloqueei.
  let modo = 'escrever';
  if (conversa.situacao === 'pedido') {
    if (achada && achada.lista === 'pedidos') modo = 'pedido-recebido';
    else if (achada && achada.lista) modo = 'esperando';
    else modo = msgs.some((m) => m.de === 'eu') ? 'esperando' : 'pedido-recebido';
  } else if (conversa.situacao === 'fechada') {
    modo = 'fechada';
  }
  let idDoBloqueio = null;
  const demonstracao = porta.emDemonstracao() && (conversa.exemplo === true || (com && com.exemplo === true));

  // Marca como lida até a última recebida (pedido que chegou não: quem mandou não sabe que foi lido).
  function marcarComoLida() {
    if (modo === 'pedido-recebido') return;
    const ultima = [...msgs].reverse().find((m) => m.de === 'outro' && typeof m.id === 'string');
    if (!ultima || conversa.lidaAte === ultima.id) return;
    conversa.lidaAte = ultima.id;
    porta.marcarLida(id, ultima.id).then(() => {
      guardarConversa({ ...conversa, naoLidas: 0 }, achada ? achada.lista : undefined);
    }).catch(() => {});
  }

  // ───── desenho ─────

  function mensagemHtml(m, linha = '') {
    const minha = m.de === 'eu';
    const quem = minha ? t('pub.voce') : (apelido || t('conversa.outraPessoa'));
    let corpo;
    if (m.apagada === true) {
      corpo = html`<p class="esp-msg-apagada">${ui.icone('lixeira')}<span>${t('conversa.apagada')}</span></p>`;
    } else {
      const partes = [];
      if (m.tipo === 'foto' && typeof m.foto === 'string' && FORMATO_DO_ID_NA_ROTA.test(m.foto)) {
        const coberta = !minha && m.fotoCoberta === true && !reveladas.has(m.id);
        partes.push(coberta
          ? html`<div class="esp-msg-coberta" data-esp-coberta="${m.id}">
              <span class="esp-msg-coberta-texto" aria-hidden="true">${ui.icone('imagem')}<span>${t('conversa.fotoCoberta', { apelido: quem })}</span></span>
              <button class="botao botao-secundario esp-msg-ver" type="button" data-acao="msg-ver-foto" data-msg="${m.id}" aria-label="${t('leitor.fotoCoberta', { apelido: quem })}"><span>${t('conversa.fotoVer')}</span></button>
            </div>`
          : html`<div class="esp-msg-foto">${fotoDoServidor(m.foto, { tamanho: 'grande', alt: minha ? t('conversa.fotoMinha') : t('conversa.fotoCoberta', { apelido: quem }) })}</div>`);
      }
      if (m.tipo === 'cartao' && typeof m.publicacao === 'string' && FORMATO_DO_ID_NA_ROTA.test(m.publicacao)) {
        partes.push(html`<a class="esp-msg-cartao" href="#comunidade-publicacao-${m.publicacao}">${ui.icone('imagem')}<span>${t('conversa.verPublicacao')}</span></a>`);
      }
      if (typeof m.texto === 'string' && m.texto) partes.push(html`<p class="esp-msg-texto">${m.texto}</p>`);
      corpo = html`${partes}`;
    }
    const chave = typeof m.id === 'string' ? m.id : '';
    let rodape = html`<span class="esp-msg-hora">${horaDe(m.criadoEm)}</span>`;
    if (m.naFila) rodape = html`${rodape}<span class="esp-msg-fila" data-esp-na-fila>${ui.icone('relogio')}<span>${t('estado.vaiQuandoVoltar')}</span></span>`;
    return html`<li class="esp-msg ${minha ? 'esp-msg-eu' : 'esp-msg-outro'}" data-esp-chave="${linha}" data-esp-msg="${chave}"${m.local ? cru(` data-esp-local="${ui.esc(m.local)}"`) : ''}${minha ? cru(' data-esp-minha') : ''}>
      <div class="esp-msg-balao">
        <span class="so-leitor">${quem}: </span>
        ${corpo}
        <div class="esp-msg-rodape mudo pequeno">${rodape}</div>
      </div>
      ${chave && m.apagada !== true ? ui.botaoIcone({ rotulo: t('conversa.opcoesDaMensagem'), icone: 'pontos', acao: 'msg-menu', dados: { msg: chave } }) : ''}
      ${m.falhou ? html`<button class="esp-msg-falhou" type="button" data-acao="msg-de-novo" data-local="${m.local}">${ui.icone('recarregar')}<span>${t('conversa.naoFoi')}</span></button>` : ''}
      ${!minha && m.apagada !== true && m.avisoDeGolpe === true && chave ? avisoDaMensagem('golpe', m) : ''}
      ${!minha && m.apagada !== true && m.chamouParaFora === true && chave ? avisoDaMensagem('fora', m) : ''}
      ${minha && porta.emDemonstracao() && m.apagada !== true && chave && (m.avisoDeGolpe === true || m.chamouParaFora === true) ? avisoDaDemonstracao(m) : ''}
    </li>`;
  }

  /**
   * As linhas da lista, em ordem, cada uma com a sua chave: o separador do dia (o leitor de tela também ouve o dia) e
   * as mensagens (a que saiu daqui pelo número local, a que veio do servidor pelo id).
   */
  function linhasDaLista() {
    const linhas = [];
    const usadas = new Set();
    let diaAntes = '';
    msgs.forEach((m, i) => {
      const dia = typeof m.criadoEm === 'string' ? tempo.diaLocal(m.criadoEm) : '';
      if (dia && dia !== diaAntes) {
        const chave = `d:${dia}`;
        usadas.add(chave);
        linhas.push({ chave, html: String(html`<li class="esp-msg-dia" data-esp-chave="${chave}"><span>${diaDe(m.criadoEm)}</span></li>`) });
        diaAntes = dia;
      }
      let chave = typeof m.local === 'string' && m.local ? `l:${m.local}` : (typeof m.id === 'string' ? `m:${m.id}` : `x:${i}`);
      if (usadas.has(chave)) chave = `${chave}:${i}`;
      usadas.add(chave);
      linhas.push({ chave, html: String(mensagemHtml(m, chave)), m });
    });
    return linhas;
  }

  /** O que está desenhado na lista agora (chave da linha → html), para mexer só no que mudou. */
  let desenhadas = new Map();

  function listaHtml() {
    const linhas = linhasDaLista();
    desenhadas = new Map(linhas.map((l) => [l.chave, l.html]));
    return cru(linhas.map((l) => l.html).join(''));
  }

  /**
   * Põe a lista em dia mexendo só no que mudou: linha nova entra no lugar dela, linha mudada é trocada e linha que
   * saiu é tirada. O resto fica como está (foco, foto já carregada e o ponto da leitura não se perdem).
   * @returns {{ chave: string, el: Element, m?: object, nova: boolean }[]} as linhas que entraram ou foram trocadas
   */
  function sincronizarLista(lista) {
    const linhas = linhasDaLista();
    const querida = new Set(linhas.map((l) => l.chave));
    const naTela = new Map();
    for (const li of [...lista.children]) {
      const k = li.dataset ? li.dataset.espChave : '';
      if (!k || !querida.has(k) || naTela.has(k)) li.remove();
      else naTela.set(k, li);
    }
    const mexidas = [];
    let atual = lista.firstElementChild;
    for (const l of linhas) {
      let el = naTela.get(l.chave);
      if (!el || desenhadas.get(l.chave) !== l.html) {
        const molde = document.createElement('template');
        molde.innerHTML = l.html;
        const nova = molde.content.firstElementChild;
        if (el) {
          if (el === atual) atual = nova;
          el.replaceWith(nova);
        }
        mexidas.push({ ...l, el: nova, nova: !el });
        el = nova;
      }
      if (el === atual) atual = atual.nextElementSibling;
      else lista.insertBefore(el, atual);
    }
    desenhadas = new Map(linhas.map((l) => [l.chave, l.html]));
    return mexidas;
  }

  /** Fala ao leitor de tela o que chegou (a lista não é "ao vivo": carregar as antigas não lê tudo de novo). */
  function anunciar(frase) {
    const el = ctx.raiz.querySelector('[data-esp-msgs-leitor]');
    if (!el) return;
    el.textContent = '';
    if (frase) setTimeout(() => { if (el.isConnected) el.textContent = frase; }, 60);
  }

  function formHtml() {
    return html`<form class="esp-escrever pilha" data-acao="conv-mandar" novalidate data-esp-escrever>
      <div class="esp-escrever-linha">
        ${ui.botaoIcone({ rotulo: t('conversa.foto'), icone: 'camera', acao: 'conv-foto' })}
        ${campoComVoz({ rotulo: t('conversa.escrever'), nome: 'texto', tipo: 'textarea', linhas: 2, maximo: MAXIMO })}
        <button class="botao-icone esp-escrever-mandar" type="submit" aria-label="${t('conversa.mandar')}" title="${t('conversa.mandar')}" data-esp-mandar>${ui.icone('enviar')}</button>
      </div>
      <div class="esp-escrever-marcado" data-esp-marcado hidden></div>
      <p class="campo-erro" data-esp-escrever-erro role="alert" hidden></p>
    </form>`;
  }

  function fimHtml() {
    const simular = demonstracao && (modo === 'escrever' || modo === 'esperando')
      ? ui.botao({ rotulo: t('demo.simularResposta'), acao: 'conv-simular', icone: 'balao', tipo: 'texto', largo: true })
      : '';
    if (modo === 'pedido-recebido') {
      return html`<div class="esp-conv-fim pilha" data-esp-modo="pedido-recebido">
        <p class="esp-conv-fim-texto">${t('conversas.pedidoLinha', { apelido: apelido || t('conversa.outraPessoa') })}</p>
        <p class="mudo pequeno">${t('conversa.pedidoLinha')}</p>
        <div class="esp-conv-fim-botoes">
          ${ui.botao({ rotulo: t('conversas.aceitar'), acao: 'conv-aceitar', icone: 'certo', largo: true, dados: PRINCIPAL })}
          ${ui.botao({ rotulo: t('conversas.recusar'), acao: 'conv-recusar', icone: 'fechar', tipo: 'secundario', largo: true })}
        </div>
      </div>`;
    }
    if (modo === 'esperando') {
      return html`<div class="esp-conv-fim pilha" data-esp-modo="esperando" role="status">
        <p class="esp-conv-fim-texto">${ui.icone('relogio')}<span>${t('conversa.esperando', { apelido: apelido || t('conversa.outraPessoa') })}</span></p>
        ${simular}
      </div>`;
    }
    if (modo === 'fechada') {
      return html`<div class="esp-conv-fim pilha" data-esp-modo="fechada" role="status">
        <p class="esp-conv-fim-texto">${ui.icone('cadeado')}<span>${apelido ? t('conversa.fechada', { apelido }) : t('erro.mensagens-fechadas')}</span></p>
      </div>`;
    }
    if (modo === 'bloqueei') {
      return html`<div class="esp-conv-fim pilha" data-esp-modo="bloqueei" role="status">
        <p class="esp-conv-fim-texto">${ui.icone('cadeado')}<span>${t('conversa.euBloqueei')}</span></p>
        ${idDoBloqueio ? ui.botao({ rotulo: t('conversa.desbloquear'), acao: 'conv-desbloquear', tipo: 'secundario', largo: true }) : ''}
      </div>`;
    }
    return html`${simular}${formHtml()}`;
  }

  function desenhar() {
    const cartao = conversa.cartao && typeof conversa.cartao.publicacao === 'string' && FORMATO_DO_ID_NA_ROTA.test(conversa.cartao.publicacao)
      ? conversa.cartao.publicacao : null;
    g.mostrar(html`<section class="esp-tela esp-conv-tela" data-esp-tela="conversa" data-esp-conversa-id="${id}">
      <div class="esp-conv-cab">
        ${com
    ? html`<a class="esp-conv-quem" href="#comunidade-perfil-${com.id}">${avatarDe(com)}<span class="esp-conv-quem-nome">${apelido}</span>${seloDeExemplo(com.exemplo === true ? com : conversa)}</a>`
    : html`<span class="esp-conv-quem">${avatarDe({ apelido: '' })}<span class="esp-conv-quem-nome">${t('titulo.conversa')}</span></span>`}
        ${ui.botaoIcone({ rotulo: t('conversa.opcoes'), icone: 'pontos', acao: 'conv-menu' })}
      </div>
      <div class="esp-conv-lembrete" role="note" data-esp-lembrete>
        ${ui.icone('cadeado')}
        <div class="esp-conv-lembrete-texto"><p>${t('conversa.lembrete1')}</p><p>${t('conversa.lembrete2')}</p></div>
      </div>
      ${cartao ? html`<a class="esp-conv-cartao" href="#comunidade-publicacao-${cartao}" data-esp-cartao-da-conversa hidden></a>` : ''}
      ${maisAntigas ? html`<div class="esp-conv-antes" data-esp-antigas>${ui.botao({ rotulo: t('conversa.antigas'), acao: 'conv-antigas', tipo: 'texto', largo: true })}</div>` : ''}
      <ol class="esp-msgs" aria-label="${t('conversa.mensagens')}" data-esp-msgs>${listaHtml()}</ol>
      <p class="so-leitor" role="status" data-esp-msgs-leitor></p>
      <p class="mudo esp-conv-sem" data-esp-sem-mensagens${msgs.length ? cru(' hidden') : ''}>${t('conversa.semMensagens')}</p>
      <div class="esp-escrever-lugar" data-esp-fim>${fimHtml()}</div>
    </section>`);
    carregarFotos(ctx.raiz);
    if (cartao) preencherCartao(cartao);
  }

  /** O cartão "Sobre: {tipo} de {apelido}" da publicação de onde a conversa veio (some se a publicação saiu do ar). */
  async function preencherCartao(pubId) {
    try {
      const p = await porta.publicacao(pubId);
      const el = ctx.raiz.querySelector('[data-esp-cartao-da-conversa]');
      if (!el || !p || typeof p.id !== 'string') return;
      const tipo = nomeDoTipo(p.tipo);
      const dono = p.autor && p.autor.apelido ? p.autor.apelido : apelido;
      if (!tipo || !dono) return;
      el.innerHTML = String(html`${ui.icone('imagem')}<span>${t('pub.sobre', { tipo, apelido: dono })}</span>`);
      el.hidden = false;
    } catch {
      // A publicação saiu do ar: a conversa segue sem o cartão.
    }
  }

  function redesenharMensagens({ rolar = true } = {}) {
    const lista = ctx.raiz.querySelector('[data-esp-msgs]');
    if (!lista) {
      desenhar();
      return [];
    }
    const mexidas = sincronizarLista(lista);
    const sem = ctx.raiz.querySelector('[data-esp-sem-mensagens]');
    if (sem) sem.hidden = msgs.length > 0;
    carregarFotos(lista);
    if (rolar) rolarParaOFim();
    return mexidas;
  }

  function redesenharFim() {
    const fim = ctx.raiz.querySelector('[data-esp-fim]');
    if (!fim) {
      desenhar();
      return;
    }
    fim.innerHTML = String(fimHtml());
  }

  function rolarParaOFim() {
    const fim = ctx.raiz.querySelector('[data-esp-fim]');
    if (fim && typeof fim.scrollIntoView === 'function') fim.scrollIntoView({ block: 'end' });
  }

  const textarea = () => ctx.raiz.querySelector('[data-esp-escrever] textarea[name="texto"]');
  const dizer = (frase) => {
    const el = ctx.raiz.querySelector('[data-esp-escrever-erro]');
    if (!el) return;
    el.textContent = frase || '';
    el.hidden = !frase;
  };
  const mostrarMarcas = (texto, marcas) => {
    const el = ctx.raiz.querySelector('[data-esp-marcado]');
    if (!el) return;
    if (!marcas || !marcas.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.innerHTML = String(textoComMarcas(texto, marcas));
    el.hidden = false;
  };

  /** O que o servidor respondeu ao mandar: mensagens fechadas, pedido pendente, contato no texto ou outro erro. */
  function falhouAoMandar(erro, texto) {
    const c = erro && erro.codigo;
    if (c === 'mensagens-fechadas') {
      modo = 'fechada';
      redesenharFim();
      return;
    }
    if (c === 'pedido-pendente') {
      modo = 'esperando';
      redesenharFim();
      return;
    }
    if (c === 'texto-com-contato') {
      mostrarMarcas(texto, marcasDoServidor(erro, texto));
      dizer(t('conversa.contatoAquiDentro'));
      return;
    }
    if (c === 'nao-encontrado' || (erro && erro.status === 404)) {
      esquecerConversa(id);
      telaQueSumiu(g);
      return;
    }
    dizer(fraseDoErro(erro));
  }

  async function mandarTexto(texto, local) {
    const r2 = await porta.mandar(id, { tipo: 'texto', texto });
    const veio = r2 && r2.mensagem && typeof r2.mensagem === 'object' ? r2.mensagem : null;
    const i = msgs.findIndex((m) => m.local === local);
    const nova = {
      id: veio && typeof veio.id === 'string' ? veio.id : null,
      de: 'eu',
      tipo: 'texto',
      texto: veio && typeof veio.texto === 'string' ? veio.texto : texto,
      criadoEm: veio && typeof veio.criadoEm === 'string' ? veio.criadoEm : tempo.agora(),
      apagada: false,
      local,
      naFila: Boolean(r2 && r2.naFila),
      // Na demonstração, o aviso que quem recebe veria aparece debaixo da minha mensagem (rodada 1, achado 12).
      avisoDeGolpe: Boolean(veio && veio.avisoDeGolpe === true),
      chamouParaFora: Boolean(veio && veio.chamouParaFora === true),
    };
    if (i >= 0) msgs[i] = nova;
    else msgs.push(nova);
    if (r2 && typeof r2.situacao === 'string') {
      conversa.situacao = r2.situacao;
      if (r2.situacao === 'pedido') modo = 'esperando';
    }
  }

  desenhar();
  rolarParaOFim();
  marcarComoLida();

  ctx.acoes({
    'conv-mandar': async (form, evento, valores) => {
      const texto = String((valores && valores.texto) || '').trim();
      if (!texto) {
        const campo = textarea();
        if (campo) campo.focus();
        return;
      }
      if (!podeAgir(estado, 'conversar')) return;
      if ([...texto].length > MAXIMO) {
        dizer(t('erro.campo-invalido'));
        return;
      }
      // Telefone e e-mail não saem daqui, nem entre amigos (o servidor confere de novo).
      const marcas = avisosDoFiltro(texto, { onde: 'conversa' });
      if (marcas.length) {
        mostrarMarcas(texto, marcas);
        dizer(t('conversa.contatoAquiDentro'));
        return;
      }
      mostrarMarcas('', []);
      dizer('');
      numeroLocal += 1;
      const local = `l${numeroLocal}`;
      try {
        await mandarTexto(texto, local);
      } catch (erro) {
        const c = erro && erro.codigo;
        if (['mensagens-fechadas', 'pedido-pendente', 'texto-com-contato', 'nao-encontrado'].includes(c) || (erro && erro.status === 404)) {
          falhouAoMandar(erro, texto);
          return;
        }
        // Não foi: a mensagem fica na tela com "Não foi. Tocar para tentar de novo."
        msgs.push({ id: null, de: 'eu', tipo: 'texto', texto, criadoEm: tempo.agora(), local, falhou: true });
      }
      const campo = textarea();
      if (campo) campo.value = '';
      if (modo !== 'escrever') redesenharFim();
      redesenharMensagens();
      if (msgs.some((m) => m.local === local && m.falhou)) anunciar(t('conversa.naoFoi'));
      const naFila = msgs.find((m) => m.local === local && m.naFila);
      if (naFila) ui.aviso(t('estado.vaiQuandoVoltar'), { tipo: 'info' });
      const de = textarea();
      if (de) ui.focar(de);
    },
    'msg-de-novo': async (el) => {
      const m = msgs.find((x) => x.local === el.dataset.local);
      if (!m) return;
      try {
        await mandarTexto(m.texto, m.local);
        redesenharMensagens();
      } catch (erro) {
        falhouAoMandar(erro, m.texto);
      }
    },
    'conv-foto': async () => {
      if (!podeAgir(estado, 'conversar')) return;
      const escolha = await escolherFoto();
      if (!escolha) return;
      const arquivo = await ui.escolherArquivo({ aceita: 'image/*', camera: escolha === 'camera' });
      if (!arquivo) return;
      let pronta = null;
      try {
        pronta = await abrirEditor(arquivo, { uso: 'mensagem' });
      } catch {
        pronta = null;
      }
      if (!pronta || !(pronta.grande instanceof Blob) || !(pronta.mini instanceof Blob)) return;
      ui.aviso(t('conversa.fotoMandando'), { tipo: 'info' });
      try {
        const midia = await porta.enviarFoto({ uso: 'mensagem', grande: pronta.grande, mini: pronta.mini, largura: pronta.largura, altura: pronta.altura });
        const r2 = await porta.mandar(id, { tipo: 'foto', midia });
        const veio = r2 && r2.mensagem && typeof r2.mensagem === 'object' ? r2.mensagem : null;
        msgs.push({ id: veio && typeof veio.id === 'string' ? veio.id : null, de: 'eu', tipo: 'foto', foto: veio && veio.foto ? veio.foto : midia, texto: '', criadoEm: veio && veio.criadoEm ? veio.criadoEm : tempo.agora(), apagada: false });
        if (r2 && typeof r2.situacao === 'string') conversa.situacao = r2.situacao;
        if (conversa.situacao === 'pedido') {
          modo = 'esperando';
          redesenharFim();
        }
        redesenharMensagens();
      } catch (erro) {
        if (erro && ['mensagens-fechadas', 'pedido-pendente', 'nao-encontrado'].includes(erro.codigo)) falhouAoMandar(erro, '');
        else ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'msg-ver-foto': (el) => {
      const mid = el.dataset.msg;
      if (!mid) return;
      reveladas.add(mid);
      if (!msgs.some((x) => x.id === mid)) return;
      redesenharMensagens({ rolar: false });
      const novo = ctx.raiz.querySelector(`[data-esp-msg="${mid}"]`);
      const img = novo && novo.querySelector('img');
      if (img) {
        img.tabIndex = -1;
        ui.focar(img);
      }
    },
    'msg-menu': async (el) => {
      const m = msgs.find((x) => x.id === el.dataset.msg);
      if (!m) return;
      const minha = m.de === 'eu';
      const opcoes = [];
      if (minha && podeApagarParaOsDois(m, tempo.agora(), 'eu')) opcoes.push({ valor: 'os-dois', rotulo: t('conversa.apagarOsDois'), icone: 'lixeira' });
      opcoes.push({ valor: 'mim', rotulo: t('conversa.apagarMim'), icone: 'lixeira' });
      if (!minha) opcoes.push({ valor: 'denunciar', rotulo: t('conversa.denunciarMensagem'), icone: 'alerta' });
      const escolha = await ui.escolher({ titulo: t('conversa.opcoesDaMensagem'), opcoes });
      if (!escolha) return;
      if (escolha === 'denunciar') {
        ctx.ir(`comunidade-denunciar-mensagem-${m.id}`);
        return;
      }
      const sim = await ui.confirmar({
        titulo: escolha === 'os-dois' ? t('conversa.apagarOsDoisPergunta') : t('conversa.apagarMimPergunta'),
        texto: escolha === 'os-dois' ? t('conversa.apagarOsDoisLinha') : t('conversa.apagarMimLinha'),
        sim: t('comum.apagar'),
        nao: t('comum.cancelar'),
        perigo: true,
      });
      if (!sim) return;
      try {
        await porta.apagarMensagem(m.id, escolha);
      } catch (erro) {
        if (erro && erro.codigo === 'tarde-demais') ui.aviso(t('conversa.tardeDemais'), { tipo: 'erro' });
        else ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      if (escolha === 'os-dois') Object.assign(m, { apagada: true, texto: '', foto: null, publicacao: null });
      else msgs = msgs.filter((x) => x !== m);
      redesenharMensagens({ rolar: false });
      ui.aviso(t('conversa.apagadaFeito'), { tipo: 'ok' });
    },
    // Só a lista e o botão mudam: o que está escrito no campo fica, a tela não desce até o fim e o foco vai para a
    // primeira mensagem que chegou (sem nenhuma, fica no botão; sem o botão, na primeira mensagem da lista).
    'conv-antigas': async () => {
      const primeira = msgs.find((m) => typeof m.id === 'string');
      if (!primeira) return;
      let antigas;
      try {
        const r2 = await porta.mensagens(id, primeira.id);
        antigas = (r2 && Array.isArray(r2.itens) ? r2.itens : []).filter(mensagemValida).filter((m) => !msgs.some((x) => x.id === m.id));
        maisAntigas = Boolean(r2 && r2.maisAntigas);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      msgs = [...antigas, ...msgs];
      const lista = ctx.raiz.querySelector('[data-esp-msgs]');
      if (!lista) {
        desenhar();
        return;
      }
      redesenharMensagens({ rolar: false });
      const antes = ctx.raiz.querySelector('[data-esp-antigas]');
      if (antes && !maisAntigas) antes.remove();
      let foco = antigas.length || !antes || !maisAntigas ? lista.querySelector('li.esp-msg') : null;
      if (!foco && antes && maisAntigas) foco = antes.querySelector('[data-acao="conv-antigas"]');
      if (foco) {
        if (foco.matches('li')) foco.tabIndex = -1;
        ui.focar(foco, { preventScroll: false });
      }
      if (antigas.length) anunciar(antigas.length === 1 ? t('conversa.carregouUmaAntiga') : t('conversa.carregouAntigas', { n: antigas.length }));
    },
    'conv-aceitar': async () => {
      try {
        await porta.aceitarConversa(id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      conversa.situacao = 'aberta';
      achada = { conversa, lista: 'conversas' };
      guardarConversa(conversa, 'conversas');
      modo = 'escrever';
      redesenharFim();
      marcarComoLida();
      ui.aviso(t('conversa.aceita'), { tipo: 'ok' });
      const campo = textarea();
      if (campo) ui.focar(campo);
    },
    'conv-recusar': async () => {
      const sim = await ui.confirmar({
        titulo: t('conversa.recusarPergunta'),
        texto: t('conversa.recusarLinha', { apelido: apelido || t('conversa.outraPessoa') }),
        sim: t('conversas.recusar'),
        nao: t('comum.cancelar'),
        perigo: true,
      });
      if (!sim) return;
      try {
        await porta.recusarConversa(id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      esquecerConversa(id);
      ui.aviso(t('conversa.recusada'), { tipo: 'ok' });
      ctx.ir('comunidade-conversas');
    },
    'conv-simular': async () => {
      try {
        const r2 = await porta.simularResposta(id);
        if (r2 && r2.mensagem && mensagemValida(r2.mensagem)) msgs.push(r2.mensagem);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      if (modo === 'esperando') {
        conversa.situacao = 'aberta';
        modo = 'escrever';
        redesenharFim();
      }
      const chegou = redesenharMensagens().some((l) => l.nova && l.m && l.m.de === 'outro');
      if (chegou) anunciar(t('aviso.mensagem.nova', { apelido: apelido || t('conversa.outraPessoa') }));
      marcarComoLida();
    },
    'conv-desbloquear': async () => {
      if (!idDoBloqueio) return;
      try {
        await porta.desbloquear(idDoBloqueio);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      ui.aviso(t('bloqueados.feito'), { tipo: 'ok' });
      // A conversa de antes não volta: quem quiser conversar de novo começa pelo perfil.
      ctx.ir('comunidade-conversas');
    },
    'conv-menu': async () => {
      const opcoes = [{ valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' }];
      if (com && modo !== 'bloqueei') opcoes.push({ valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' });
      if (modo === 'escrever' || modo === 'esperando') opcoes.push({ valor: 'silenciar', rotulo: conversa.silenciada === true ? t('conversas.tirarSilencio') : t('conversas.silenciar'), icone: 'sino' });
      const escolha = await ui.escolher({ titulo: apelido || t('titulo.conversa'), opcoes });
      if (!escolha) return;
      if (escolha === 'denunciar') {
        ctx.ir(`comunidade-denunciar-conversa-${id}`);
        return;
      }
      if (escolha === 'bloquear') {
        if (!(await perguntarBloqueio(com))) return;
        esquecerConversa(id);
        idDoBloqueio = await idDoBloqueioDe(com.id);
        modo = 'bloqueei';
        redesenharFim();
        return;
      }
      try {
        const silenciada = conversa.silenciada !== true;
        await porta.preferenciasDaConversa(id, { silenciada });
        conversa.silenciada = silenciada;
        guardarConversa(conversa, achada ? achada.lista : undefined);
        ui.aviso(silenciada ? t('conversas.silenciadaFeito') : t('conversas.semSilencio'), { tipo: 'ok' });
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
  });
}

/** "Tirar foto" ou "Escolher da galeria", com a linha "Sem menor de idade e sem documento na foto." */
function escolherFoto() {
  return ui.escolher({
    titulo: t('conversa.foto'),
    texto: t('conversa.fotoLembrete'),
    opcoes: [
      { valor: 'camera', rotulo: t('entrar.fotoTirar'), icone: 'camera' },
      { valor: 'galeria', rotulo: t('entrar.fotoEscolher'), icone: 'galeria' },
    ],
  });
}

/** O id do meu bloqueio desta pessoa (para "Desbloquear"), ou null. */
async function idDoBloqueioDe(perfilId) {
  try {
    const r = await porta.bloqueios();
    const b = (r && Array.isArray(r.itens) ? r.itens : []).find((x) => x && x.perfil && x.perfil.id === perfilId);
    return b && typeof b.id === 'string' ? b.id : null;
  } catch {
    return null;
  }
}

/** A conversa não existe mais (ou é de quem me bloqueou): some como se não existisse. */
function telaQueSumiu(g) {
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="conversa" data-esp-conversa-id="">
    ${estadoVazio({
    titulo: t('erro.nao-encontrado'),
    marca: 'conversa-sumiu',
    acoes: [ui.botao({ rotulo: t('conversas.titulo'), href: '#comunidade-conversas', icone: 'voltar', largo: true, dados: PRINCIPAL })],
  })}
  </section>`);
}

/**
 * GET .../mensagens respondeu 404: se fui eu que bloqueei, "Você bloqueou esta pessoa." com "Desbloquear"; senão (ela
 * me bloqueou, a conversa foi recusada ou sumiu) a conversa some.
 */
async function telaSemConversa(ctx, g, achada) {
  const com = achada && achada.conversa && achada.conversa.com && typeof achada.conversa.com.id === 'string' ? achada.conversa.com : null;
  const idDoBloqueio = com ? await idDoBloqueioDe(com.id) : null;
  if (achada) esquecerConversa(achada.conversa.id);
  if (!idDoBloqueio) {
    telaQueSumiu(g);
    return;
  }
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="conversa" data-esp-conversa-id="${achada.conversa.id}">
    ${estadoVazio({
    icone: 'doisBaloes',
    titulo: t('conversa.euBloqueei'),
    marca: 'bloqueei',
    acoes: [
      ui.botao({ rotulo: t('conversa.desbloquear'), acao: 'conv-desbloquear', tipo: 'secundario', largo: true }),
      ui.botao({ rotulo: t('conversas.titulo'), href: '#comunidade-conversas', icone: 'voltar', tipo: 'texto', largo: true }),
    ],
  })}
  </section>`);
  ctx.acoes({
    'conv-desbloquear': async () => {
      try {
        await porta.desbloquear(idDoBloqueio);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      ui.aviso(t('bloqueados.feito'), { tipo: 'ok' });
      ctx.ir('comunidade-conversas');
    },
  });
}
