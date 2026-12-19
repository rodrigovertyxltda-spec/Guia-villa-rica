// Comunidade, Interage leve: o perfil em grade (`comunidade-perfil-<id>` e `comunidade-eu`). Cabeçalho curto (foto,
// apelido, ofício e cidade, "N obras · N seguidores · N seguindo"), os botões "Acompanhar"/"Acompanhando" e
// "Mensagem" (no meu: "Editar perfil"), o menu "⋯" (denunciar e bloquear nos outros; tudo que é meu no meu) e as
// abas "Obras", "Pessoal" e "Salvos" (só no meu; só eu vejo). A grade tem 3 miniaturas por linha; vídeo com o
// triângulo de tocar; um toque abre em tela cheia e passa de uma para a outra com o dedo.
// Termos do dono: "Acompanhar" é só admirar o trabalho do outro (sem pedido, sem aceite, sem rótulo de relação).
// A amizade de antes continua no menu "⋯" (para quem já usa); nada de telefone, e-mail ou documento no perfil.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, podeAgir, PRINCIPAL } from './casca.js';
import { ic, ehVideo } from './leve.js';
import { abrirVisor } from './visor.js';
import {
  carregarOficios, carregarListas, oficiosDe, cidadeDe, textoDoSelo, avatarDe, seloDeExemplo, conversarCom,
  carregarFotos, fotoDoServidor, cartaoDePerfil,
} from './cartao.js';
import { perguntarBloqueio } from './denunciar.js';
import { telaEu as telaEuDeAntes } from './perfil.js';

const { html } = ui;

const ABAS = Object.freeze([
  { id: 'obras', icone: 'obras', texto: 'leve.abaObras' },
  { id: 'pessoal', icone: 'pessoal', texto: 'leve.abaPessoal' },
  { id: 'salvos', icone: 'guardar', texto: 'leve.abaSalvos', soMeu: true },
]);

// A aba escolhida fica enquanto o app está aberto (por perfil).
const abaDe = new Map();

const valida = (p) => p && typeof p === 'object' && typeof p.id === 'string' && p.id;

/** "12 obras · 3 seguidores · 5 seguindo" (só com os números que o servidor mandou). */
export function linhaDosNumeros(n) {
  if (!n || typeof n !== 'object') return '';
  const partes = [];
  if (Number.isInteger(n.obras)) partes.push(n.obras === 1 ? t('leve.obra1') : t('leve.obras', { n: n.obras }));
  if (Number.isInteger(n.seguidores)) partes.push(n.seguidores === 1 ? t('leve.seguidor1') : t('leve.seguidores', { n: n.seguidores }));
  if (Number.isInteger(n.seguindo)) partes.push(t('leve.seguindo', { n: n.seguindo }));
  return partes.join(' · ');
}

function cabeca(p, botoes) {
  const selo = textoDoSelo(p);
  const sub = [oficiosDe(p), cidadeDe(p.cidade)].filter(Boolean).join(' · ');
  const numeros = linhaDosNumeros(p.numeros);
  return html`<header class="leve-perfil-cabeca" data-esp-perfil-cabeca>
    <div class="leve-perfil-linha">
      ${avatarDe(p, { grande: true })}
      <div class="leve-perfil-nomes">
        <h2 class="leve-perfil-apelido" data-esp-apelido>${p.apelido || ''}</h2>
        ${sub ? html`<p class="leve-perfil-sub">${sub}</p>` : ''}
        ${numeros ? html`<p class="leve-perfil-numeros" data-leve-numeros>${numeros}</p>` : ''}
        ${seloDeExemplo(p) || selo ? html`<p class="leve-perfil-selos">${seloDeExemplo(p)}${selo ? ui.selo('confirmado', selo) : ''}</p>` : ''}
      </div>
    </div>
    ${p.oQueFaz ? html`<p class="leve-perfil-bio" data-esp-oquefaz>${p.oQueFaz}</p>` : ''}
    <div class="leve-perfil-botoes" data-esp-perfil-botoes>${botoes}</div>
  </header>`;
}

function abas(atual, meu) {
  return html`<div class="leve-abas" role="tablist" aria-label="${t('leve.abaObras')}, ${t('leve.abaPessoal')}">${ABAS.filter((a) => meu || !a.soMeu).map((a) => html`<button class="leve-aba" type="button" role="tab" data-acao="grade-aba" data-id="${a.id}" aria-selected="${a.id === atual ? 'true' : 'false'}">${ic(a.icone)}<span>${t(a.texto)}</span></button>`)}</div>`;
}

/** Uma miniatura da grade: a primeira foto (ou a capa do vídeo); sem foto, o começo do texto. */
function miniatura(p, i) {
  const fotos = (Array.isArray(p.fotos) ? p.fotos : []).filter((f) => f && typeof f.id === 'string');
  const f = fotos[0];
  const texto = typeof p.texto === 'string' ? p.texto.trim() : '';
  const rotulo = texto ? texto.slice(0, 80) : (f && f.alt) || t('pub.abrir');
  return html`<li><button class="leve-mini${f ? '' : ' leve-mini-texto'}" type="button" data-acao="grade-abrir" data-n="${i}" aria-label="${f && ehVideo(f) ? `${t('leve.video')}: ` : ''}${rotulo}">
    ${f ? fotoDoServidor(f.id, { tamanho: 'mini', alt: '' }) : html`<span class="leve-mini-frase">${texto.slice(0, 90)}</span>`}
    ${f && ehVideo(f) ? html`<span class="leve-mini-marca" aria-hidden="true">${ic('tocar', { cheio: true })}</span>` : (fotos.length > 1 ? html`<span class="leve-mini-marca" aria-hidden="true">${ic('grade')}</span>` : '')}
    ${p.exemplo ? html`<span class="leve-mini-exemplo" aria-hidden="true">${t('comum.exemplo')}</span>` : ''}
  </button></li>`;
}

/**
 * Liga a grade: lê a aba, desenha, abre em tela cheia.
 * @param {object} ctx
 * @param {{id: string, meu: boolean}} o
 */
function ligarGrade(ctx, { id, meu, apelido = '' }) {
  let itens = [];
  let cursor = null;
  let aba = abaDe.get(id) || 'obras';
  if (!meu && aba === 'salvos') aba = 'obras';
  const lugar = () => ctx.raiz.querySelector('[data-leve-grade]');
  const ler = async (mais = false) => {
    const r = aba === 'salvos'
      ? await porta.guardados('publicacoes', mais ? cursor : undefined)
      : await porta.publicacoesDoPerfil(id, aba, mais ? cursor : undefined);
    const novos = (Array.isArray(r && r.itens) ? r.itens : []).filter(valida).filter((p) => !itens.some((x) => x.id === p.id));
    itens = mais ? itens.concat(novos) : novos;
    cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
    return r;
  };
  const desenhar = (r, erro = null) => {
    const el = lugar();
    if (!el) return;
    if (erro) {
      el.innerHTML = String(html`<p class="mudo leve-vazio">${fraseDoErro(erro)}</p>`);
      return;
    }
    if (!itens.length) {
      const frase = aba === 'salvos' ? t('leve.salvosVazio')
        : (r && r.soAmigos ? t('perfil.soAmigos', { apelido }) : (meu ? t('leve.gradeVaziaMinha') : t('leve.gradeVazia')));
      el.innerHTML = String(html`<div class="leve-vazio">${ic(aba === 'salvos' ? 'guardar' : 'grade')}<p class="mudo">${frase}</p>${meu && aba !== 'salvos' ? ui.botao({ rotulo: t('leve.publicar'), href: '#comunidade-publicar', icone: 'camera', tipo: 'secundario' }) : ''}</div>`);
      return;
    }
    el.innerHTML = String(html`<ul class="leve-grade" role="list" data-leve-grade-lista>${itens.map(miniatura)}</ul>
      ${cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'grade-mais', tipo: 'texto', largo: true }) : ''}`);
    carregarFotos(el);
  };
  const carregar = async () => {
    try {
      desenhar(await ler());
    } catch (erro) {
      itens = [];
      desenhar(null, erro);
    }
  };
  ctx.acoes({
    'grade-aba': async (el) => {
      const nova = el.dataset.id;
      if (!ABAS.some((a) => a.id === nova) || nova === aba) return;
      aba = nova;
      abaDe.set(id, aba);
      for (const b of ctx.raiz.querySelectorAll('[data-acao="grade-aba"]')) b.setAttribute('aria-selected', b.dataset.id === aba ? 'true' : 'false');
      itens = [];
      cursor = null;
      await carregar();
    },
    'grade-mais': async () => {
      try {
        desenhar(await ler(true));
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'grade-abrir': (el) => {
      const n = Number(el.dataset.n) || 0;
      const comMidia = [];
      let inicio = 0;
      itens.forEach((p, i) => {
        const f = (Array.isArray(p.fotos) ? p.fotos : []).find((x) => x && typeof x.id === 'string');
        if (!f) return;
        if (i === n) inicio = comMidia.length;
        comMidia.push({ id: f.id, video: f.video || null, alt: f.alt || '', publicacao: p.id, legenda: typeof p.texto === 'string' ? p.texto.trim().slice(0, 140) : '', exemplo: p.exemplo === true });
      });
      const p = itens[n];
      const temMidia = p && Array.isArray(p.fotos) && p.fotos.some((x) => x && typeof x.id === 'string');
      if (!temMidia) {
        if (p) location.hash = `#comunidade-publicacao-${p.id}`;
        return;
      }
      abrirVisor(comMidia, inicio);
    },
  });
  return carregar();
}

function botaoAcompanhar(sim) {
  return html`<button class="leve-botao${sim ? ' leve-botao-calmo' : ' leve-botao-cheio'}" type="button" data-acao="perfil-acompanhar" aria-pressed="${sim ? 'true' : 'false'}" data-leve-acompanhar>${sim ? ic('olho') : ic('novo')}<span>${sim ? t('leve.acompanhando') : t('leve.acompanhar')}</span></button>`;
}

function telaQueNaoExiste(g) {
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="perfil" data-esp-perfil-tela="nao-existe">
    <div class="esp-estado" data-esp-estado="perfil-saiu">
      <h2 class="esp-estado-titulo">${t('erro.nao-encontrado')}</h2>
      <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('estado.irAoInicio'), href: '#comunidade', largo: true, dados: PRINCIPAL })}</div>
    </div>
  </section>`);
}

/** `comunidade-perfil-<id>` */
export async function telaPerfilLeve(ctx, id) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const eu = estado.perfil ? estado.perfil.id : null;
  if (eu && id === eu) {
    location.replace('#comunidade-eu');
    return;
  }
  await Promise.all([carregarOficios(), carregarListas()]);
  let p;
  try {
    p = await porta.perfil(id);
  } catch (erro) {
    if (erro && (erro.codigo === 'nao-encontrado' || erro.status === 404)) {
      telaQueNaoExiste(g);
      return;
    }
    mostrarErro(ctx, erro);
    return;
  }
  if (!valida(p)) {
    telaQueNaoExiste(g);
    return;
  }
  const relacao = p.relacao && typeof p.relacao === 'object' ? { ...p.relacao } : { amizade: 'nenhuma', guardado: false, podeConversar: false };
  const botoes = () => html`${botaoAcompanhar(relacao.acompanho === true)}
    ${relacao.podeConversar ? html`<button class="leve-botao leve-botao-calmo" type="button" data-acao="perfil-mensagem">${ic('conversas')}<span>${t('leve.mensagem')}</span></button>` : ''}
    <button class="leve-botao-icone leve-botao-borda" type="button" data-acao="perfil-menu-leve" aria-label="${t('pub.mais')}">${ic('mais')}</button>`;
  g.mostrar(html`<section class="leve-perfil" data-esp-tela="perfil" data-esp-perfil="${p.id}" data-esp-amizade="${relacao.amizade || 'nenhuma'}">
    ${cabeca(p, botoes())}
    ${abas(abaDe.get(p.id) === 'pessoal' ? 'pessoal' : 'obras', false)}
    <div class="leve-grade-lugar" data-leve-grade></div>
  </section>`);
  carregarFotos(ctx.raiz);
  await ligarGrade(ctx, { id: p.id, meu: false, apelido: p.apelido || '' });

  const atualizarNumeros = (mais) => {
    if (p.numeros && Number.isInteger(p.numeros.seguidores)) {
      p.numeros.seguidores = Math.max(0, p.numeros.seguidores + mais);
      const el = ctx.raiz.querySelector('[data-leve-numeros]');
      if (el) el.textContent = linhaDosNumeros(p.numeros);
    }
  };

  ctx.acoes({
    'perfil-acompanhar': async (el) => {
      if (!podeAgir(estado, 'amizade')) return;
      const sim = !(relacao.acompanho === true);
      try {
        const r = await porta.acompanhar(p.id, sim);
        const agora = r && typeof r.acompanho === 'boolean' ? r.acompanho : sim;
        if (agora !== relacao.acompanho) atualizarNumeros(agora ? 1 : -1);
        relacao.acompanho = agora;
        el.outerHTML = String(botaoAcompanhar(agora));
        const novo = ctx.raiz.querySelector('[data-leve-acompanhar]');
        if (novo) novo.focus({ preventScroll: true });
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-mensagem': () => {
      if (!podeAgir(estado, 'conversar')) return null;
      return conversarCom(p);
    },
    'perfil-menu-leve': async () => {
      const amizade = relacao.amizade || 'nenhuma';
      const opcoes = [];
      if (amizade === 'nenhuma') opcoes.push({ valor: 'amizade-pedir', rotulo: t('perfil.adicionar'), icone: 'turma' });
      if (amizade === 'pedido-recebido') opcoes.push({ valor: 'amizade-aceitar', rotulo: t('perfil.aceitar'), icone: 'certo' });
      if (amizade === 'pedido-enviado') opcoes.push({ valor: 'amizade-desfazer', rotulo: t('amigos.cancelar'), icone: 'fechar' });
      if (amizade === 'amigos') opcoes.push({ valor: 'amizade-desfazer', rotulo: t('amigos.desfazer'), icone: 'menos' });
      opcoes.push({ valor: 'guardar', rotulo: relacao.guardado ? t('perfil.guardado') : t('perfil.guardar'), icone: 'bandeira' });
      opcoes.push({ valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' });
      opcoes.push({ valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' });
      const escolha = await ui.escolher({ titulo: t('pub.mais'), opcoes });
      try {
        if (escolha === 'amizade-pedir') {
          if (!podeAgir(estado, 'amizade')) return;
          const r = await porta.pedirAmizade(p.id);
          relacao.amizade = r && r.situacao === 'amigos' ? 'amigos' : 'pedido-enviado';
          ui.aviso(relacao.amizade === 'amigos' ? t('amigos.aceito') : t('perfil.pedidoEnviado'), { tipo: 'ok' });
        } else if (escolha === 'amizade-aceitar') {
          await porta.aceitarAmizade(p.id);
          relacao.amizade = 'amigos';
          ui.aviso(t('amigos.aceito'), { tipo: 'ok' });
        } else if (escolha === 'amizade-desfazer') {
          await porta.desfazerAmizade(p.id);
          relacao.amizade = 'nenhuma';
        } else if (escolha === 'guardar') {
          const r = await porta.guardarPerfil(p.id, !relacao.guardado);
          relacao.guardado = r && typeof r.guardado === 'boolean' ? r.guardado : !relacao.guardado;
          if (relacao.guardado) ui.aviso(t('perfil.guardado'), { tipo: 'ok' });
        } else if (escolha === 'denunciar') {
          ctx.ir(`comunidade-denunciar-perfil-${p.id}`);
        } else if (escolha === 'bloquear') {
          if (await perguntarBloqueio(p)) ctx.ir('comunidade');
        }
      } catch (erro) {
        if (erro && erro.codigo === 'pedido-pendente') relacao.amizade = 'pedido-enviado';
        else ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
  });
}

/** A lista simples de "Quem acompanha você" ou "Você acompanha" (só o dono do perfil abre). */
async function abrirLista(lista) {
  let r = null;
  try {
    r = await porta.acompanhamentos(lista);
  } catch (erro) {
    ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    return;
  }
  const itens = (Array.isArray(r && r.itens) ? r.itens : []).filter(valida);
  const f = ui.folha({
    titulo: lista === 'acompanho' ? t('leve.voceAcompanha') : t('leve.quemAcompanha'),
    conteudo: itens.length
      ? html`<ul class="esp-pessoas" role="list">${itens.map((x) => html`<li>${cartaoDePerfil(x)}</li>`)}</ul>`
      : html`<p class="mudo">${t('leve.ninguemAinda')}</p>`,
  });
  carregarFotos(f.raiz);
  f.raiz.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('a[href]')) f.fechar(null);
  });
}

/** `comunidade-eu` */
export async function telaEuLeve(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  // "Só olhar" (sem apelido) e perfil recusado continuam na tela de antes (o caminho para montar o perfil).
  if (estado.perfil && estado.perfil.soOlhar === true) {
    await telaEuDeAntes(ctx);
    return;
  }
  await Promise.all([carregarOficios(), carregarListas()]);
  let meu;
  let publico = null;
  let temPedido = false;
  try {
    const [r, pedidos] = await Promise.all([porta.meuPerfil(), porta.amizades('recebidos').catch(() => null)]);
    meu = r && r.perfil ? r.perfil : null;
    temPedido = Boolean(pedidos && Array.isArray(pedidos.itens) && pedidos.itens.length);
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  if (!meu) {
    location.replace('#comunidade-entrar');
    return;
  }
  if (meu.situacao === 'recusado') {
    await telaEuDeAntes(ctx);
    return;
  }
  const eu = meu.id || (estado.perfil && estado.perfil.id);
  try {
    publico = await porta.perfil(eu);
  } catch {
    publico = null;
  }
  const p = { ...meu, ...(publico && typeof publico === 'object' ? { numeros: publico.numeros } : {}) };
  const botoes = html`<a class="leve-botao leve-botao-calmo" href="#comunidade-eu-editar">${ic('pessoa')}<span>${t('leve.editarPerfil')}</span></a>
    <a class="leve-botao leve-botao-calmo" href="#comunidade-publicar">${ic('novo')}<span>${t('leve.publicar')}</span></a>
    <button class="leve-botao-icone leve-botao-borda" type="button" data-acao="eu-menu" aria-label="${t('leve.menuDoPerfil')}">${ic('mais')}${temPedido ? html`<span class="esp-pontinho" aria-hidden="true"></span>` : ''}</button>`;
  g.mostrar(html`<section class="leve-perfil leve-eu" data-esp-tela="eu" data-esp-eu="${meu.situacao || 'aprovado'}">
    ${cabeca(p, botoes)}
    ${abas(abaDe.get(eu) || 'obras', true)}
    <div class="leve-grade-lugar" data-leve-grade></div>
  </section>`);
  carregarFotos(ctx.raiz);
  await ligarGrade(ctx, { id: eu, meu: true });

  ctx.acoes({
    'eu-menu': async () => {
      const escolha = await ui.escolher({
        titulo: t('leve.menuDoPerfil'),
        opcoes: [
          { valor: 'me-acompanham', rotulo: t('leve.quemAcompanha'), icone: 'pessoa' },
          { valor: 'acompanho', rotulo: t('leve.voceAcompanha'), icone: 'olho' },
          { valor: '#comunidade-amigos', rotulo: t('eu.amigos'), sub: temPedido ? t('leitor.pedidoNovo') : '', icone: 'turma' },
          { valor: '#comunidade-convites', rotulo: t('eu.convites'), icone: 'convite' },
          { valor: '#comunidade-config', rotulo: t('eu.config'), icone: 'chaveDeBoca' },
          { valor: '#comunidade-denuncias', rotulo: t('eu.denuncias'), icone: 'alerta' },
          { valor: '#comunidade-diretrizes', rotulo: t('eu.diretrizes'), icone: 'caderneta' },
          { valor: '#comunidade-ordem', rotulo: t('eu.ordem'), icone: 'lista' },
        ],
      });
      if (!escolha) return;
      if (escolha.startsWith('#')) location.hash = escolha;
      else await abrirLista(escolha);
    },
  });
}
