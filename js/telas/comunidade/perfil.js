// Comunidade: os perfis (desenho, seção 3.7). Três rotas:
// - `comunidade-perfil-<id>`: o perfil de outra pessoa (foto, apelido, ofícios, cidade, "o que faz", selo só do que
//   foi conferido, "No {espaco} desde"), os botões de amizade, "Conversar", "Guardar perfil", o menu (denunciar,
//   bloquear), "Meu serviço" no topo e as abas "Serviços feitos" · "Tudo". Nunca telefone, e-mail, número de amigos nem
//   soma de "Mandou bem".
// - `comunidade-eu`: o meu perfil no espaço. "Só olhar" vê só a frase e "Montar meu perfil"; com perfil, o mesmo
//   cartão, o caminho para tudo que é meu e as abas "Publicadas" · "Em análise" · "Recusadas".
// - `comunidade-eu-editar`: mudar o perfil (os campos da montagem; apelido, foto e "o que faz" voltam à análise).
// O perfil do espaço é separado do "Meu perfil" do app e do cadastro de profissional: nada daqui lê ou grava neles.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { validarApelido, OFICIO_OUTRO } from '../../nucleo/comunidade-perfil.js';
import { TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import { campoComVoz } from '../voz.js';
import { t, temTexto } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { escolhaDeCidade, ligarEscolhaDeCidade } from './cidades.js';
import { abrirEditor } from './editor-foto.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, podeAgir, tirarAbaDoEuPedida, PRINCIPAL } from './casca.js';
import {
  cartaoDePublicacao, ligarCartoes, cartoesNovos, carregarOficios, carregarListas, listaDeOficios, palavrasReservadas,
  oficiosDe, cidadeDe, textoDoSelo, avatarDe, seloDeExemplo, conversarCom, carregarFotos,
  filtroDoTexto, marcasDoServidor, mostrarTrechos, fotoDoServidor,
} from './cartao.js';
import { perguntarBloqueio } from './denunciar.js';

const { html } = ui;

const MAXIMO_DE_OFICIOS = TAMANHOS.oficios || 3;
const MAXIMO_DO_QUE_FAZ = TAMANHOS.oQueFaz || 300;
const OFICIOS_NA_BUSCA = 12;
const MOTIVOS_DO_APELIDO = Object.freeze({
  tamanho: 'entrar.apelidoTamanho',
  caracteres: 'entrar.apelidoCaracteres',
  numeros: 'entrar.apelidoNumeros',
  contato: 'entrar.apelidoContato',
  reservado: 'entrar.apelidoReservado',
});

// A aba escolhida fica enquanto o app está aberto.
let abaDoPerfil = { id: null, aba: 'trabalhos' };
let abaDoEu = 'publicada';

const publicacaoValida = (p) => p && typeof p === 'object' && typeof p.id === 'string' && p.id;

/** "No {espaco} desde dezembro de 2026" (ou ''). */
function linhaDoDesde(desde) {
  return typeof desde === 'string' && /^\d{4}-\d{2}$/.test(desde) ? t('comum.desde', { data: ui.mes(desde) }) : '';
}

/** O alto do perfil (de outra pessoa ou o meu): foto, apelido, ofícios, cidade, selo, "o que faz" e "desde". */
function cabecaDoPerfil(p) {
  const selo = textoDoSelo(p);
  const desde = linhaDoDesde(p.desde);
  const oficios = oficiosDe(p);
  const cidade = cidadeDe(p.cidade);
  return html`<header class="esp-perfil-cabeca" data-esp-perfil-cabeca>
    ${avatarDe(p, { grande: true })}
    <div class="esp-perfil-nomes">
      <h2 class="esp-perfil-apelido" data-esp-apelido>${p.apelido || ''}</h2>
      ${oficios ? html`<p class="esp-perfil-oficios" data-esp-oficios>${oficios}</p>` : ''}
      ${cidade ? html`<p class="esp-perfil-cidade mudo">${ui.icone('pino')}<span>${cidade}</span></p>` : ''}
      ${seloDeExemplo(p) || selo ? html`<p class="esp-perfil-selos">${seloDeExemplo(p)}${selo ? html`<button class="esp-selo-botao" type="button" data-acao="perfil-selo" aria-expanded="false" data-esp-selo>${ui.selo('confirmado', selo)}</button>` : ''}</p>` : ''}
      ${selo ? html`<p class="mudo pequeno" data-esp-selo-linha hidden>${t('selo.linha')}</p>` : ''}
    </div>
  </header>
  ${p.oQueFaz ? html`<p class="esp-perfil-oquefaz" data-esp-oquefaz>${p.oQueFaz}</p>` : ''}
  ${desde ? html`<p class="mudo pequeno" data-esp-desde>${desde}</p>` : ''}`;
}

function abrirLinhaDoSelo(el) {
  const linha = el.closest('[data-esp-perfil-cabeca]') && el.closest('[data-esp-perfil-cabeca]').querySelector('[data-esp-selo-linha]');
  if (!linha) return;
  linha.hidden = !linha.hidden;
  el.setAttribute('aria-expanded', linha.hidden ? 'false' : 'true');
}

function telaQueNaoExiste(g) {
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="perfil" data-esp-perfil-tela="nao-existe">
    <div class="esp-estado" data-esp-estado="perfil-saiu">
      <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('retratoDeCapacete')}</span>
      <h2 class="esp-estado-titulo">${t('erro.nao-encontrado')}</h2>
      <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('estado.irAoInicio'), href: '#comunidade', largo: true, dados: PRINCIPAL })}</div>
    </div>
  </section>`);
}

// ───────────────────────── perfil de outra pessoa ─────────────────────────

function botoesDaAmizade(amizade) {
  if (amizade === 'amigos') {
    return ui.botao({ rotulo: t('perfil.amigos'), acao: 'perfil-amizade', icone: 'certo', tipo: 'secundario', largo: true, dados: { amizade } });
  }
  if (amizade === 'pedido-enviado') {
    return ui.botao({ rotulo: t('perfil.pedidoEnviado'), acao: 'perfil-pedido-enviado', icone: 'relogio', tipo: 'secundario', largo: true, dados: { amizade } });
  }
  if (amizade === 'pedido-recebido') {
    return html`${ui.botao({ rotulo: t('perfil.aceitar'), acao: 'perfil-aceitar', icone: 'certo', largo: true, dados: { amizade, principal: '' } })}
      ${ui.botao({ rotulo: t('amigos.recusar'), acao: 'perfil-recusar', tipo: 'texto', largo: true })}`;
  }
  return ui.botao({ rotulo: t('perfil.adicionar'), acao: 'perfil-adicionar', icone: 'mais', largo: true, dados: { amizade: 'nenhuma', principal: '' } });
}

/** `comunidade-perfil-<id>` */
export async function telaPerfil(ctx, id) {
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
  if (!p || typeof p.id !== 'string') {
    telaQueNaoExiste(g);
    return;
  }
  const relacao = p.relacao && typeof p.relacao === 'object' ? { ...p.relacao } : { amizade: 'nenhuma', guardado: false, podeConversar: false };
  if (abaDoPerfil.id !== p.id) abaDoPerfil = { id: p.id, aba: 'trabalhos' };

  const meuServico = publicacaoValida(p.meuServico) && p.ofereceServico !== false ? p.meuServico : null;
  const porId = new Map();
  if (meuServico) porId.set(meuServico.id, meuServico);
  // O que já está na lista da aba (para "Carregar mais" não repetir); trocar de aba começa de novo.
  const naLista = new Set();
  let pubs = [];
  let cursor = null;
  let soAmigos = false;
  let erroDaLista = null;
  const lerPublicacoes = async (mais = false) => {
    const r = await porta.publicacoesDoPerfil(p.id, abaDoPerfil.aba, mais ? cursor : undefined);
    if (!mais) naLista.clear();
    const novas = [];
    for (const x of Array.isArray(r && r.itens) ? r.itens : []) {
      // "Meu serviço" já está no alto: não repete na lista.
      if (!publicacaoValida(x) || naLista.has(x.id) || (meuServico && x.id === meuServico.id)) continue;
      naLista.add(x.id);
      porId.set(x.id, x);
      novas.push(x);
    }
    pubs = mais ? pubs.concat(novas) : novas;
    cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
    soAmigos = Boolean(r && r.soAmigos === true);
    return novas;
  };
  try {
    await lerPublicacoes();
  } catch (erro) {
    erroDaLista = erro;
  }

  const listaDePublicacoes = () => {
    if (erroDaLista) return html`<p class="mudo" data-esp-lista-erro>${fraseDoErro(erroDaLista)}</p>`;
    if (!pubs.length) {
      return html`<p class="mudo" data-esp-sem-publicacoes>${soAmigos ? t('perfil.soAmigos', { apelido: p.apelido || '' }) : t('perfil.semPublicacoes')}</p>`;
    }
    return html`<ul class="esp-lista-pub" role="list" data-esp-lista>${pubs.map((x) => html`<li class="esp-item">${cartaoDePublicacao(x, { eu })}</li>`)}</ul>
      ${cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'perfil-mais', tipo: 'secundario', largo: true }) : ''}`;
  };

  const desenhar = () => {
    g.mostrar(html`<section class="esp-tela esp-perfil pilha" data-esp-tela="perfil" data-esp-perfil="${p.id}" data-esp-amizade="${relacao.amizade}">
      <div class="esp-perfil-topo">
        ${cabecaDoPerfil(p)}
        ${ui.botaoIcone({ rotulo: t('pub.mais'), icone: 'pontos', acao: 'perfil-menu' })}
      </div>
      <div class="esp-perfil-botoes pilha" data-esp-perfil-botoes>
        ${botoesDaAmizade(relacao.amizade)}
        ${relacao.podeConversar ? ui.botao({ rotulo: t('perfil.conversar'), acao: 'perfil-conversar', icone: 'enviar', tipo: 'secundario', largo: true }) : ''}
        <button class="botao botao-secundario botao-largo" type="button" data-acao="perfil-guardar" aria-pressed="${relacao.guardado ? 'true' : 'false'}" data-esp-guardar-perfil>${ui.icone('bandeira')}<span>${relacao.guardado ? t('perfil.guardado') : t('perfil.guardar')}</span></button>
      </div>
      ${meuServico ? html`<section class="esp-meu-servico pilha" aria-labelledby="esp-meu-servico-titulo" data-esp-meu-servico>
        <h3 id="esp-meu-servico-titulo" class="esp-sub">${t('perfil.meuServico')}</h3>
        ${cartaoDePublicacao(meuServico, { eu })}
      </section>` : ''}
      <section class="esp-perfil-publicacoes pilha" aria-label="${t('leitor.lista')}" data-esp-eu-abas>
        ${ui.abas({ itens: [{ id: 'trabalhos', rotulo: t('perfil.abaTrabalhos') }, { id: 'tudo', rotulo: t('perfil.abaTudo') }], ativa: abaDoPerfil.aba, acao: 'perfil-aba' })}
        <div class="pilha" data-esp-perfil-lista>${listaDePublicacoes()}</div>
      </section>
    </section>`);
    cartoesNovos(ctx.raiz);
  };
  desenhar();

  const redesenharLista = () => {
    const lugar = ctx.raiz.querySelector('[data-esp-perfil-lista]');
    if (!lugar) return;
    lugar.innerHTML = String(listaDePublicacoes());
    cartoesNovos(lugar);
  };
  const mudarAmizade = (amizade) => {
    relacao.amizade = amizade;
    desenhar();
    const botao = ctx.raiz.querySelector('[data-esp-perfil-botoes] [data-amizade]');
    if (botao) ui.focar(botao);
  };

  ligarCartoes(ctx, { estado, achar: (pid) => porId.get(pid) || null });
  ctx.acoes({
    'perfil-selo': (el) => abrirLinhaDoSelo(el),
    'perfil-aba': async (el) => {
      const aba = el.dataset.id === 'tudo' ? 'tudo' : 'trabalhos';
      if (aba === abaDoPerfil.aba) return;
      abaDoPerfil.aba = aba;
      for (const b of ctx.raiz.querySelectorAll('[data-acao="perfil-aba"]')) b.setAttribute('aria-selected', b.dataset.id === aba ? 'true' : 'false');
      erroDaLista = null;
      try {
        await lerPublicacoes();
      } catch (erro) {
        erroDaLista = erro;
      }
      redesenharLista();
    },
    'perfil-mais': async () => {
      try {
        await lerPublicacoes(true);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      redesenharLista();
    },
    'perfil-adicionar': async () => {
      if (!podeAgir(estado, 'amizade')) return;
      try {
        const r = await porta.pedirAmizade(p.id);
        const amigos = r && r.situacao === 'amigos';
        mudarAmizade(amigos ? 'amigos' : 'pedido-enviado');
        if (amigos) ui.aviso(t('amigos.aceito'), { tipo: 'ok' });
      } catch (erro) {
        if (erro && erro.codigo === 'pedido-pendente') mudarAmizade('pedido-enviado');
        else ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-aceitar': async () => {
      if (!podeAgir(estado, 'amizade')) return;
      try {
        await porta.aceitarAmizade(p.id);
        mudarAmizade('amigos');
        ui.aviso(t('amigos.aceito'), { tipo: 'ok' });
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-recusar': async () => {
      try {
        await porta.recusarAmizade(p.id);
        mudarAmizade('nenhuma');
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-pedido-enviado': async () => {
      const escolha = await ui.escolher({ titulo: t('perfil.pedidoEnviado'), opcoes: [{ valor: 'cancelar', rotulo: t('amigos.cancelar'), icone: 'fechar' }] });
      if (escolha !== 'cancelar') return;
      try {
        await porta.desfazerAmizade(p.id);
        mudarAmizade('nenhuma');
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-amizade': async () => {
      const escolha = await ui.escolher({ titulo: t('perfil.amigos'), opcoes: [{ valor: 'desfazer', rotulo: t('amigos.desfazer'), icone: 'menos' }] });
      if (escolha !== 'desfazer') return;
      const sim = await ui.confirmar({ titulo: t('amigos.desfazer'), texto: t('amigos.desfazerCerteza', { apelido: p.apelido || '' }), sim: t('amigos.desfazer'), nao: t('comum.cancelar'), perigo: true });
      if (!sim) return;
      try {
        await porta.desfazerAmizade(p.id);
        mudarAmizade('nenhuma');
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-conversar': () => {
      if (!podeAgir(estado, 'conversar')) return null;
      return conversarCom(p);
    },
    'perfil-guardar': async (el) => {
      const sim = !relacao.guardado;
      try {
        const r = await porta.guardarPerfil(p.id, sim);
        relacao.guardado = r && typeof r.guardado === 'boolean' ? r.guardado : sim;
        el.setAttribute('aria-pressed', relacao.guardado ? 'true' : 'false');
        const rotulo = el.querySelector('span');
        if (rotulo) rotulo.textContent = relacao.guardado ? t('perfil.guardado') : t('perfil.guardar');
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'perfil-menu': async () => {
      const escolha = await ui.escolher({
        titulo: t('pub.mais'),
        opcoes: [
          { valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' },
          { valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' },
        ],
      });
      if (escolha === 'denunciar') ctx.ir(`comunidade-denunciar-perfil-${p.id}`);
      else if (escolha === 'bloquear' && await perguntarBloqueio(p)) ctx.ir('comunidade');
    },
  });
}

// ───────────────────────── meu perfil ─────────────────────────

function linhaDoPedido() {
  return html`<span class="esp-pontinho" aria-hidden="true" data-esp-pedido-novo></span><span class="so-leitor">${t('leitor.pedidoNovo')}</span>`;
}

function menuDoEu(meu, { temPedido }) {
  const recusado = meu.situacao === 'recusado';
  return ui.lista([
    { titulo: t('eu.mudar'), icone: 'lapis', href: recusado ? '#comunidade-eu-montar' : '#comunidade-eu-editar' },
    { titulo: t('eu.amigos'), icone: 'turma', href: '#comunidade-amigos', selos: temPedido ? linhaDoPedido() : '' },
    { titulo: t('eu.guardados'), icone: 'bandeira', href: '#comunidade-guardados' },
    { titulo: t('eu.convites'), icone: 'convite', href: '#comunidade-convites' },
    { titulo: t('eu.config'), icone: 'chaveDeBoca', href: '#comunidade-config' },
    { titulo: t('eu.denuncias'), icone: 'alerta', href: '#comunidade-denuncias' },
    { titulo: t('eu.diretrizes'), icone: 'caderneta', href: '#comunidade-diretrizes' },
    { titulo: t('eu.ordem'), icone: 'lista', href: '#comunidade-ordem' },
  ]);
}

/** `comunidade-eu` */
export async function telaEu(ctx) {
  // Depois de publicar, "Meu perfil" abre na aba "Em análise" (desenho 3.5, item 4), com as abas à vista.
  const abaPedida = tirarAbaDoEuPedida();
  if (['publicada', 'em-analise', 'recusada'].includes(abaPedida)) abaDoEu = abaPedida;
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const soOlhar = Boolean(estado.perfil && estado.perfil.soOlhar === true);
  if (soOlhar) {
    g.mostrar(html`<section class="esp-tela esp-eu pilha" data-esp-tela="eu" data-esp-eu="so-olhar">
      <div class="esp-estado" data-esp-estado="so-olhando">
        <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('retratoDeCapacete')}</span>
        <h2 class="esp-estado-titulo">${t('eu.soOlhando')}</h2>
        <div class="esp-estado-acoes pilha">
          ${ui.botao({ rotulo: t('eu.montar'), href: '#comunidade-eu-montar', icone: 'lapis', largo: true, dados: PRINCIPAL })}
          ${ui.botao({ rotulo: t('eu.config'), href: '#comunidade-config', icone: 'chaveDeBoca', tipo: 'secundario', largo: true })}
          ${ui.botao({ rotulo: t('eu.diretrizes'), href: '#comunidade-diretrizes', tipo: 'texto', largo: true })}
        </div>
      </div>
    </section>`);
    return;
  }
  await Promise.all([carregarOficios(), carregarListas()]);
  let meu;
  let temPedido = false;
  try {
    const [r, pedidos] = await Promise.all([
      porta.meuPerfil(),
      porta.amizades('recebidos').catch(() => null),
    ]);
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
  const eu = meu.id || (estado.perfil && estado.perfil.id) || null;

  const porId = new Map();
  let pubs = [];
  let cursor = null;
  let erroDaLista = null;
  const lerPublicacoes = async (mais = false) => {
    const r = await porta.minhasPublicacoes(abaDoEu, mais ? cursor : undefined);
    const novas = (Array.isArray(r && r.itens) ? r.itens : []).filter(publicacaoValida).filter((x) => !porId.has(x.id));
    for (const x of novas) porId.set(x.id, x);
    pubs = mais ? pubs.concat(novas) : novas;
    cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
  };
  try {
    await lerPublicacoes();
  } catch (erro) {
    erroDaLista = erro;
  }

  const motivo = meu.situacao === 'recusado' && typeof meu.motivo === 'string' && temTexto(`recusa.${meu.motivo}`) ? t(`recusa.${meu.motivo}`) : '';
  const demo = porta.emDemonstracao() && (meu.situacao === 'em-analise' || Boolean(meu.versaoNova));

  const itemDaMinha = (x) => html`<li class="esp-item">
    ${cartaoDePublicacao(x, { eu, quemMandouBem: abaDoEu === 'publicada' })}
    ${abaDoEu === 'recusada' ? html`<div class="esp-recusada-acoes pilha" data-esp-recusada-acoes>
      ${ui.botao({ rotulo: t('eu.mudarEMandar'), href: `#comunidade-editar-${x.id}`, icone: 'lapis', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: t('eu.pedirRevisao'), href: '#comunidade-denuncias', tipo: 'texto', largo: true })}
    </div>` : ''}
  </li>`;

  const listaDasMinhas = () => {
    if (erroDaLista) return html`<p class="mudo" data-esp-lista-erro>${fraseDoErro(erroDaLista)}</p>`;
    if (!pubs.length) {
      if (abaDoEu !== 'publicada') {
        return html`<p class="mudo" data-esp-sem-publicar="${abaDoEu}">${abaDoEu === 'em-analise' ? t('eu.nadaEmAnalise') : t('eu.nadaRecusado')}</p>`;
      }
      return html`<div data-esp-sem-publicar="publicada">${ui.vazio({
        icone: 'camera',
        titulo: t('eu.semPublicar'),
        pequeno: true,
        acoes: ui.botao({ rotulo: t('eu.publicarAgora'), acao: 'eu-publicar', icone: 'mais', tipo: 'secundario' }),
      })}</div>`;
    }
    return html`<ul class="esp-lista-pub" role="list" data-esp-lista>${pubs.map(itemDaMinha)}</ul>
      ${cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'eu-mais', tipo: 'secundario', largo: true }) : ''}`;
  };

  g.mostrar(html`<section class="esp-tela esp-eu esp-perfil pilha" data-esp-tela="eu" data-esp-eu="${meu.situacao || 'aprovado'}">
    ${meu.situacao === 'em-analise' ? ui.nota({ tipo: 'info', texto: t('eu.perfilEmAnalise') }) : ''}
    ${meu.versaoNova ? html`<div data-esp-mudanca-em-analise>${ui.nota({ tipo: 'info', texto: t('eu.mudancaEmAnalise') })}</div>` : ''}
    ${meu.situacao === 'recusado' ? html`<div class="pilha" data-esp-perfil-recusado>
      ${ui.nota({ tipo: 'alerta', texto: motivo ? t('aviso.perfil.recusado', { motivo }) : t('eu.mudarEMandar') })}
      ${ui.botao({ rotulo: t('eu.mudarEMandar'), href: '#comunidade-eu-montar', icone: 'lapis', largo: true, dados: PRINCIPAL })}
    </div>` : ''}
    ${demo ? ui.botao({ rotulo: t('demo.simularAprovacao'), acao: 'eu-simular', icone: 'certo', tipo: 'texto', largo: true }) : ''}
    <div class="esp-perfil-topo">${cabecaDoPerfil(meu)}</div>
    <nav class="esp-eu-menu" aria-label="${t('barra.perfil')}" data-esp-eu-menu>${menuDoEu(meu, { temPedido })}</nav>
    <section class="esp-perfil-publicacoes pilha" aria-label="${t('leitor.lista')}" data-esp-eu-abas>
      ${ui.abas({
        itens: [
          { id: 'publicada', rotulo: t('eu.abaPublicadas') },
          { id: 'em-analise', rotulo: t('eu.abaEmAnalise') },
          { id: 'recusada', rotulo: t('eu.abaRecusadas') },
        ],
        ativa: abaDoEu,
        acao: 'eu-aba',
      })}
      <div class="pilha" data-esp-eu-lista>${listaDasMinhas()}</div>
    </section>
  </section>`);
  cartoesNovos(ctx.raiz);
  if (abaPedida) {
    const ativa = ctx.raiz.querySelector('[data-esp-eu-abas] [data-acao="eu-aba"][aria-selected="true"]');
    const abas = ctx.raiz.querySelector('[data-esp-eu-abas]');
    if (abas && typeof abas.scrollIntoView === 'function') abas.scrollIntoView({ block: 'start' });
    if (ativa) ativa.focus({ preventScroll: true });
  }

  const redesenharLista = () => {
    const lugar = ctx.raiz.querySelector('[data-esp-eu-lista]');
    if (!lugar) return;
    lugar.innerHTML = String(listaDasMinhas());
    cartoesNovos(lugar);
  };
  const tirar = (pid) => {
    pubs = pubs.filter((x) => x.id !== pid);
    porId.delete(pid);
    redesenharLista();
  };

  ligarCartoes(ctx, { estado, achar: (pid) => porId.get(pid) || null, aoSumir: tirar });
  ctx.acoes({
    'perfil-selo': (el) => abrirLinhaDoSelo(el),
    'eu-aba': async (el) => {
      const aba = ['publicada', 'em-analise', 'recusada'].includes(el.dataset.id) ? el.dataset.id : 'publicada';
      if (aba === abaDoEu) return;
      abaDoEu = aba;
      for (const b of ctx.raiz.querySelectorAll('[data-acao="eu-aba"]')) b.setAttribute('aria-selected', b.dataset.id === aba ? 'true' : 'false');
      porId.clear();
      erroDaLista = null;
      try {
        await lerPublicacoes();
      } catch (erro) {
        erroDaLista = erro;
      }
      redesenharLista();
    },
    'eu-mais': async () => {
      try {
        await lerPublicacoes(true);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      redesenharLista();
    },
    'eu-publicar': () => {
      if (podeAgir(estado, 'publicar')) ctx.ir('comunidade-publicar');
    },
    'eu-simular': async () => {
      try {
        await porta.simularAprovacao(meu.id);
        ctx.atualizar();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
  });
}

// ───────────────────────── mudar meu perfil ─────────────────────────

function chipDoOficio(id, nome, marcado) {
  return html`<li><button class="esp-chip" type="button" data-acao="editar-oficio" data-id="${id}" data-esp-oficio="${id}" aria-pressed="${marcado ? 'true' : 'false'}">${nome}</button></li>`;
}

/** `comunidade-eu-editar` */
export async function telaEditarPerfil(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  if (!estado.perfil || estado.perfil.soOlhar === true || estado.perfil.situacao === 'recusado') {
    location.replace('#comunidade-eu-montar');
    return;
  }
  await Promise.all([carregarOficios(), carregarListas()]);
  let meu;
  try {
    const r = await porta.meuPerfil();
    meu = r && r.perfil ? r.perfil : null;
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  if (!meu || meu.soOlhar === true) {
    location.replace('#comunidade-eu-montar');
    return;
  }
  // O que a pessoa vê no formulário: a mudança que já mandou (em análise) por cima do perfil no ar.
  const nova = meu.versaoNova && typeof meu.versaoNova === 'object' ? meu.versaoNova : {};
  const antes = {
    apelido: typeof nova.apelido === 'string' ? nova.apelido : (meu.apelido || ''),
    foto: 'foto' in nova ? (nova.foto || null) : (meu.foto || null),
    oQueFaz: typeof nova.oQueFaz === 'string' ? nova.oQueFaz : (meu.oQueFaz || ''),
    oficios: Array.isArray(meu.oficios) ? meu.oficios.slice(0, MAXIMO_DE_OFICIOS) : [],
    cidade: meu.cidade && typeof meu.cidade.nome === 'string' ? { ...meu.cidade } : null,
    ofereceServico: meu.ofereceServico === true,
  };
  const r = { ...antes, oficios: antes.oficios.slice(), fotoBlob: null };
  const todos = listaDeOficios();
  let urlDaPrevia = null;
  ctx.aoSair(() => {
    if (urlDaPrevia) URL.revokeObjectURL(urlDaPrevia);
    urlDaPrevia = null;
  });

  const previaDaFoto = () => {
    if (r.fotoBlob) {
      if (!urlDaPrevia) urlDaPrevia = URL.createObjectURL(r.fotoBlob);
      return html`<img class="esp-foto-redonda" src="${urlDaPrevia}" alt="${t('entrar.foto')}">`;
    }
    if (r.foto) return fotoDoServidor(r.foto, { tamanho: 'mini', alt: t('entrar.foto'), classe: 'esp-foto-redonda' });
    return avatarDe({ apelido: r.apelido }, { grande: true });
  };

  g.mostrar(html`<section class="esp-tela esp-editar-perfil pilha" data-esp-tela="eu-editar">
    <p class="mudo">${t('entrar.perfilLinha')}</p>
    <form class="pilha" data-acao="perfil-salvar" novalidate data-esp-editar-perfil>
      <p class="campo-erro" data-esp-editar-erro role="alert" hidden></p>
      <div class="pilha" data-esp-campo-apelido>
        ${ui.campo({ rotulo: t('entrar.apelido'), nome: 'apelido', valor: r.apelido, dica: t('eu.apelidoUmaVez'), maximo: 30, completar: 'off' })}
        <p class="campo-erro" data-esp-apelido-erro role="status" aria-live="polite" hidden></p>
        <div class="esp-chips" data-esp-apelido-sugestoes hidden></div>
      </div>
      <fieldset class="esp-grupo pilha" data-esp-campo-foto>
        <legend class="campo-rotulo">${t('entrar.foto')}</legend>
        <div class="esp-foto-previa" data-esp-foto-previa>${previaDaFoto()}</div>
        <p class="mudo" data-esp-foto-enviando role="status" hidden>${t('estado.carregando')}</p>
        <div class="esp-foto-botoes">
          ${ui.botao({ rotulo: t('entrar.fotoTirar'), acao: 'editar-foto-tirar', icone: 'camera', tipo: 'secundario' })}
          ${ui.botao({ rotulo: t('entrar.fotoEscolher'), acao: 'editar-foto-escolher', icone: 'baixar', tipo: 'secundario' })}
          ${ui.botao({ rotulo: t('entrar.fotoSem'), acao: 'editar-foto-sem', tipo: 'texto' })}
        </div>
      </fieldset>
      <fieldset class="esp-grupo pilha" data-esp-campo-oficios>
        <legend class="campo-rotulo">${t('entrar.oficio')}</legend>
        <p class="mudo pequeno">${t('entrar.oficioAjuda')}</p>
        ${todos.length ? ui.campo({ rotulo: t('entrar.oficioBuscar'), nome: 'busca-oficio', completar: 'off' }) : html`<p class="mudo">${t('erro.sem-rede')}</p>`}
        <ul class="esp-chips esp-oficios" role="list" data-esp-oficios></ul>
        <ul class="esp-chips" role="list">${chipDoOficio(OFICIO_OUTRO, t('entrar.semOficio'), r.oficios.includes(OFICIO_OUTRO))}</ul>
        <p class="campo-erro" data-esp-oficio-erro role="status" aria-live="polite" hidden></p>
      </fieldset>
      <fieldset class="esp-grupo pilha" data-esp-campo-cidade>
        <legend class="campo-rotulo">${t('entrar.cidade')}</legend>
        ${escolhaDeCidade({ uf: r.cidade ? r.cidade.uf : '' })}
      </fieldset>
      <div class="pilha" data-esp-campo-oquefaz>
        ${campoComVoz({ rotulo: t('entrar.oQueFaz'), nome: 'oQueFaz', tipo: 'textarea', linhas: 3, maximo: MAXIMO_DO_QUE_FAZ, valor: r.oQueFaz, dica: t('entrar.oQueFazAjuda') })}
        <p class="campo-erro" data-esp-oquefaz-erro role="status" aria-live="polite" hidden></p>
        <ul class="esp-trechos" role="list" data-esp-trechos="oquefaz" hidden></ul>
      </div>
      <div class="pilha" data-esp-campo-ofereco>
        ${ui.campo({ rotulo: t('entrar.ofereco'), nome: 'ofereceServico', tipo: 'checkbox', marcado: r.ofereceServico })}
        <p class="mudo pequeno">${t('entrar.oferecoLinha')}</p>
        <p class="mudo pequeno" data-esp-ofereco-sem-oficio hidden>${t('entrar.oferecoSemOficio')}</p>
      </div>
      <p class="mudo pequeno">${t('entrar.revisarNumero')}</p>
      ${ui.botao({ rotulo: t('comum.salvarMudanca'), envia: true, largo: true, icone: 'certo', dados: PRINCIPAL })}
    </form>
  </section>`);

  const raiz = ctx.raiz;
  const form = raiz.querySelector('[data-esp-editar-perfil]');
  const listaDeChips = raiz.querySelector('[data-esp-oficios]');
  const busca = raiz.querySelector('input[name="busca-oficio"]');
  const erroDoOficio = raiz.querySelector('[data-esp-oficio-erro]');
  const caixaDoOferece = form.elements.ofereceServico;
  const semOficio = raiz.querySelector('[data-esp-ofereco-sem-oficio]');
  const dizerEm = (seletor, frase) => {
    const el = raiz.querySelector(seletor);
    if (!el) return;
    el.textContent = frase || '';
    el.hidden = !frase;
  };
  // "O que faz": a frase do erro e, embaixo, o trecho marcado com o motivo (desenho, seção 7.4).
  const dizerNoQueFaz = (frase, marcas = []) => {
    dizerEm('[data-esp-oquefaz-erro]', frase);
    mostrarTrechos(raiz.querySelector('[data-esp-trechos="oquefaz"]'), frase ? marcas : []);
  };
  carregarFotos(raiz);

  const desenharOficios = () => {
    const termo = busca ? busca.value.trim().toLocaleLowerCase('pt-BR') : '';
    const escolhidos = todos.filter((x) => r.oficios.includes(x.id));
    const achados = todos.filter((x) => !r.oficios.includes(x.id) && (!termo
      || x.nome.toLocaleLowerCase('pt-BR').includes(termo)
      || (Array.isArray(x.palavras) && x.palavras.some((p) => String(p).toLocaleLowerCase('pt-BR').includes(termo)))))
      .slice(0, termo ? OFICIOS_NA_BUSCA : 0);
    listaDeChips.innerHTML = [...escolhidos, ...achados].map((x) => String(chipDoOficio(x.id, x.nome, r.oficios.includes(x.id)))).join('');
    const outro = raiz.querySelector(`[data-esp-oficio="${OFICIO_OUTRO}"]`);
    if (outro) outro.setAttribute('aria-pressed', r.oficios.includes(OFICIO_OUTRO) ? 'true' : 'false');
    const soOutro = r.oficios.length === 1 && r.oficios[0] === OFICIO_OUTRO;
    if (caixaDoOferece) {
      caixaDoOferece.disabled = soOutro || !r.oficios.length;
      if (caixaDoOferece.disabled) caixaDoOferece.checked = false;
    }
    if (semOficio) semOficio.hidden = !soOutro;
  };
  desenharOficios();
  if (busca) busca.addEventListener('input', desenharOficios);

  const cidade = ligarEscolhaDeCidade(raiz, { inicial: r.cidade });

  const desenharFoto = () => {
    const lugar = raiz.querySelector('[data-esp-foto-previa]');
    if (lugar) lugar.innerHTML = String(previaDaFoto());
    carregarFotos(raiz);
  };
  const pegarFoto = async (camera) => {
    const arquivo = await ui.escolherArquivo({ aceita: 'image/*', camera });
    if (!arquivo) return;
    let pronta = null;
    try {
      pronta = await abrirEditor(arquivo, { uso: 'perfil', redondo: true });
    } catch {
      pronta = null;
    }
    if (!pronta || !(pronta.grande instanceof Blob) || !(pronta.mini instanceof Blob)) return;
    const enviando = raiz.querySelector('[data-esp-foto-enviando]');
    if (enviando) enviando.hidden = false;
    try {
      const id = await porta.enviarFoto({ uso: 'perfil', grande: pronta.grande, mini: pronta.mini, largura: pronta.largura, altura: pronta.altura });
      r.foto = id;
      r.fotoBlob = pronta.mini;
      if (urlDaPrevia) URL.revokeObjectURL(urlDaPrevia);
      urlDaPrevia = null;
      desenharFoto();
    } catch (erro) {
      ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    } finally {
      if (enviando) enviando.hidden = true;
    }
  };

  const mostrarSugestoes = (sugestoes) => {
    const caixa = raiz.querySelector('[data-esp-apelido-sugestoes]');
    if (!caixa) return;
    const validas = (Array.isArray(sugestoes) ? sugestoes : []).filter((s) => typeof s === 'string' && s).slice(0, 3);
    caixa.innerHTML = validas.map((s) => String(html`<button class="esp-chip" type="button" data-acao="editar-apelido-sugestao" data-apelido="${s}">${s}</button>`)).join('');
    caixa.hidden = !validas.length;
  };

  ctx.acoes({
    'editar-foto-tirar': () => pegarFoto(true),
    'editar-foto-escolher': () => pegarFoto(false),
    'editar-foto-sem': () => {
      r.foto = null;
      r.fotoBlob = null;
      if (urlDaPrevia) URL.revokeObjectURL(urlDaPrevia);
      urlDaPrevia = null;
      desenharFoto();
    },
    'editar-oficio': (el) => {
      const id = el.dataset.id;
      dizerEm('[data-esp-oficio-erro]', '');
      if (r.oficios.includes(id)) r.oficios = r.oficios.filter((x) => x !== id);
      else if (id === OFICIO_OUTRO) r.oficios = [OFICIO_OUTRO];
      else {
        const sem = r.oficios.filter((x) => x !== OFICIO_OUTRO);
        if (sem.length >= MAXIMO_DE_OFICIOS) {
          dizerEm('[data-esp-oficio-erro]', t('entrar.oficioAjuda'));
          return;
        }
        r.oficios = [...sem, id];
      }
      desenharOficios();
      const igual = raiz.querySelector(`[data-esp-oficio="${id}"]`);
      if (igual) ui.focar(igual);
    },
    'editar-apelido-sugestao': (el) => {
      const campo = form.elements.apelido;
      campo.value = el.dataset.apelido || '';
      mostrarSugestoes([]);
      dizerEm('[data-esp-apelido-erro]', '');
      ui.focar(campo);
    },
    'perfil-salvar': async (formulario, evento, valores) => {
      dizerEm('[data-esp-editar-erro]', '');
      dizerEm('[data-esp-apelido-erro]', '');
      dizerNoQueFaz('');
      if (erroDoOficio) erroDoOficio.hidden = true;
      const apelido = String(valores.apelido || '').trim();
      const oQueFaz = String(valores.oQueFaz || '').trim();
      const v = validarApelido(apelido, { reservadas: palavrasReservadas() });
      if (!v.ok) {
        dizerEm('[data-esp-apelido-erro]', t(MOTIVOS_DO_APELIDO[v.motivo] || 'entrar.apelidoTamanho'));
        ui.focar(form.elements.apelido);
        return;
      }
      if (!r.oficios.length) {
        dizerEm('[data-esp-oficio-erro]', t('entrar.oficioFalta'));
        return;
      }
      const filtro = oQueFaz ? filtroDoTexto(oQueFaz, 'perfil') : null;
      if (filtro) {
        dizerNoQueFaz(t(`erro.${filtro.codigo}`), filtro.marcas);
        ui.focar(form.elements.oQueFaz);
        return;
      }
      const c = cidade.cidade();
      const oferece = Boolean(caixaDoOferece && caixaDoOferece.checked && !caixaDoOferece.disabled);
      const d = {};
      if (v.apelido !== antes.apelido) d.apelido = v.apelido;
      if ((r.foto || null) !== (antes.foto || null)) d.foto = r.foto || null;
      if (oQueFaz !== antes.oQueFaz) d.oQueFaz = oQueFaz;
      if (r.oficios.join('|') !== antes.oficios.join('|')) d.oficios = r.oficios.slice();
      if (c && (!antes.cidade || c.nome !== antes.cidade.nome || c.uf !== antes.cidade.uf)) d.cidade = c;
      if (oferece !== antes.ofereceServico) d.ofereceServico = oferece;
      if (!Object.keys(d).length) {
        ctx.ir('comunidade-eu');
        return;
      }
      try {
        await porta.mudarPerfil(d);
      } catch (erro) {
        const cod = erro && erro.codigo;
        const dados = (erro && erro.dados) || {};
        if (cod === 'apelido-em-uso') {
          dizerEm('[data-esp-apelido-erro]', t('entrar.apelidoEmUso'));
          mostrarSugestoes(dados.sugestoes);
          ui.focar(form.elements.apelido);
          return;
        }
        if (cod === 'apelido-reservado') {
          dizerEm('[data-esp-apelido-erro]', t('entrar.apelidoReservado'));
          ui.focar(form.elements.apelido);
          return;
        }
        if (cod === 'texto-com-contato' || cod === 'texto-com-valor' || cod === 'texto-ofensivo') {
          // O servidor confere de novo: o trecho que ele barrou volta marcado embaixo do campo dele.
          const doServidor = Array.isArray(dados.campos) ? dados.campos.filter((x) => x && typeof x.campo === 'string') : [];
          const noApelido = doServidor.some((x) => x.campo === 'apelido');
          if (noApelido) dizerEm('[data-esp-apelido-erro]', fraseDoErro(erro));
          if (!noApelido || doServidor.some((x) => x.campo === 'oQueFaz')) dizerNoQueFaz(fraseDoErro(erro), marcasDoServidor(erro, oQueFaz, 'oQueFaz'));
          ui.focar(noApelido ? form.elements.apelido : form.elements.oQueFaz);
          return;
        }
        if (cod === 'imagem-invalida') {
          r.foto = antes.foto;
          r.fotoBlob = null;
          desenharFoto();
        }
        const campos = Array.isArray(dados.campos) ? dados.campos.map((x) => x && x.campo).filter(Boolean) : [];
        if (campos.includes('apelido')) dizerEm('[data-esp-apelido-erro]', t('eu.apelidoUmaVez'));
        dizerEm('[data-esp-editar-erro]', fraseDoErro(erro));
        return;
      }
      const vaiParaAnalise = 'apelido' in d || 'foto' in d || 'oQueFaz' in d;
      ui.aviso(vaiParaAnalise ? t('eu.mudancaEmAnalise') : t('eu.salvo'), { tipo: 'ok' });
      ctx.ir('comunidade-eu');
    },
  });
}
