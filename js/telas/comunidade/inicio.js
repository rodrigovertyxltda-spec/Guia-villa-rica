// Comunidade: o início do espaço (`comunidade`; desenho, seção 3.3). Filtros no alto (chips que rolam de lado), as
// minhas publicações novas no topo (as do último dia, que o servidor manda em `minhasNovas`: quem acabou de publicar
// vê a sua no Mural na hora; a ordem 4.6 não põe a minha no meu início), a lista na ordem do servidor, 10 por vez com "Carregar mais" e,
// depois de 50, "Você viu tudo de hoje por aqui" com "Procurar" e "Ver de novo do começo". Cada cartão tem "De onde
// veio isto" e o menu com "Ver menos disto". Começando (o servidor diz `comecando`): o bloco com "Quem já está aqui"
// (perfis reais que a porta mandou), "Publicar um serviço feito", "Chamar alguém" e "Ver as diretrizes", nunca com
// número. Sem internet: a cópia guardada da primeira página, com a faixa.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { FILTROS } from '../../nucleo/comunidade-ordem.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, podeAgir, faixas, PRINCIPAL } from './casca.js';
import { cartaoDePublicacao, cartaoDePerfil, ligarCartoes, cartoesNovos, carregarOficios, carregarListas } from './cartao.js';
// Interage leve: "Agora na obra" no alto, "Para você" e "Vídeos de obra", e o atalho de contatos e orçamentos.
import { faixaDeHistorias, ligarHistorias } from './historias.js';
import { ic, atalhoDeContatos, ligarAtalhoDeContatos } from './leve.js';

const { html } = ui;

/** Quantos cartões entram de cada vez. */
export const POR_VEZ = 10;
/** Depois de quantos cartões a lista para ("Você viu tudo de hoje por aqui"). */
export const NO_MAXIMO = 50;
/** Quantos perfis entram em "Quem já está aqui". */
const QUEM_JA_ESTA = 6;
/** Quantas linhas "Mostrando também" no máximo. */
const LINHAS_DE_REGIAO = 3;

// O filtro escolhido fica enquanto o app está aberto (voltar ao início não volta para "Tudo").
let filtroAtual = 'tudo';
// "Ver de novo do começo": a próxima abertura sobe para o alto.
let subirAoAbrir = false;

const publicacaoValida = (p) => p && typeof p === 'object' && typeof p.id === 'string' && p.id;

function chipsDosFiltros() {
  return html`<div class="esp-filtros" role="group" aria-label="${t('inicio.filtros')}" data-esp-filtros>
    ${FILTROS.map((f) => html`<button class="esp-chip" type="button" data-acao="inicio-filtro" data-filtro="${f}" aria-pressed="${f === filtroAtual ? 'true' : 'false'}">${t(`inicio.filtro.${f}`)}</button>`)}
  </div>`;
}

/** As linhas "Mostrando também {cidade}/{uf}" das cidades da lista que não são a minha. */
function linhasDeRegiao(itens, minha) {
  const vistas = new Map();
  let daMinha = 0;
  for (const p of itens) {
    const c = p.cidade;
    if (!c || typeof c.nome !== 'string' || !c.nome || typeof c.uf !== 'string') continue;
    if (minha && c.nome === minha.nome && c.uf === minha.uf) {
      daMinha += 1;
      continue;
    }
    const chave = `${c.nome}|${c.uf}`;
    if (!vistas.has(chave)) vistas.set(chave, { ...c, exemplo: true });
    // A cidade é "exemplo" quando tudo dela na lista é publicação de exemplo (a demonstração).
    if (p.exemplo !== true) vistas.get(chave).exemplo = false;
  }
  // Uma linha só (revisão de uso, rodada 2, item 25): "Mostrando também Sorocaba/SP, Bauru/SP e Jundiaí/SP".
  const cidades = [...vistas.values()].slice(0, LINHAS_DE_REGIAO);
  if (!cidades.length) return [];
  const partes = cidades.map((c, i) => html`${i === 0 ? '' : (i === cidades.length - 1 ? ' e ' : ', ')}<span data-esp-regiao>${`${c.nome}/${c.uf}`}</span>${c.exemplo ? html` ${ui.selo('exemplo', t('comum.exemplo'))}` : ''}`);
  // A minha cidade sem nenhuma publicação (revisão 3, achado 7): a tela diz isso antes das outras cidades.
  if (minha && minha.nome && !daMinha) {
    const soExemplos = cidades.every((c) => c.exemplo);
    return [html`<p class="esp-regiao esp-regiao-vazia" data-esp-sem-na-cidade>${ui.icone('pino')}<span>${t('inicio.semNaCidade', { cidade: minha.nome })} ${t(soExemplos ? 'inicio.vejaExemplos' : 'inicio.vejaOutras')}</span></p>
      <p class="esp-regiao mudo pequeno">${ui.icone('pino')}<span>${partes}</span></p>`];
  }
  return [html`<p class="esp-regiao mudo pequeno">${ui.icone('pino')}<span>${t('inicio.regiaoTambemVarias')} ${partes}</span></p>`];
}

function blocoComecando(quemJaEsta) {
  const pessoas = (Array.isArray(quemJaEsta) ? quemJaEsta : []).filter((p) => p && typeof p.id === 'string').slice(0, QUEM_JA_ESTA);
  return html`<section class="esp-comecando cartao pilha" data-esp-comecando aria-labelledby="esp-comecando-titulo">
    <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('mapaDaCidade')}</span>
    <h2 id="esp-comecando-titulo" class="esp-comecando-titulo">${t('inicio.comecandoTitulo')}</h2>
    <p class="mudo">${t('inicio.comecandoLinha')}</p>
    ${pessoas.length ? html`<h3 class="esp-sub">${t('inicio.quemJaEsta')}</h3>
      <ul class="esp-pessoas" role="list" data-esp-quem-ja-esta>${pessoas.map((p) => html`<li>${cartaoDePerfil(p, {
        acoes: ui.botao({ rotulo: t('inicio.verPerfil'), href: `#comunidade-perfil-${p.id}`, tipo: 'secundario' }),
      })}</li>`)}</ul>` : ''}
    <div class="pilha">
      ${ui.botao({ rotulo: t('inicio.publicarServico'), acao: 'inicio-publicar', icone: 'camera', largo: true, dados: PRINCIPAL })}
      ${ui.botao({ rotulo: t('inicio.chamarAlguem'), acao: 'inicio-chamar', icone: 'compartilhar', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: t('inicio.verDiretrizes'), href: '#comunidade-diretrizes', tipo: 'texto', largo: true })}
    </div>
  </section>`;
}

function blocoDoFim() {
  return html`<div class="esp-fim pilha" data-esp-fim>
    <p class="esp-fim-titulo">${ui.icone('certo')}<span>${t('inicio.fim')}</span></p>
    ${ui.botao({ rotulo: t('inicio.fimProcurar'), href: '#comunidade-procurar', icone: 'lupa', tipo: 'secundario', largo: true })}
    ${ui.botao({ rotulo: t('inicio.fimDeNovo'), acao: 'inicio-de-novo', tipo: 'texto', largo: true })}
  </div>`;
}

/** `comunidade` */
export async function telaInicio(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const eu = estado.perfil ? estado.perfil.id : null;
  await Promise.all([carregarOficios(), carregarListas()]);
  if (!FILTROS.includes(filtroAtual)) filtroAtual = 'tudo';
  let r;
  try {
    r = await porta.inicio(filtroAtual);
  } catch (erro) {
    if (erro && erro.codigo === 'campo-invalido' && filtroAtual !== 'tudo') {
      filtroAtual = 'tudo';
      ctx.atualizar();
      return;
    }
    mostrarErro(ctx, erro);
    return;
  }

  // A lista: o que já está na tela, o que já veio e espera, e o cursor da página seguinte.
  const porId = new Map();
  const guardar = (p) => {
    porId.set(p.id, p);
    return p;
  };
  const minhasNovas = (Array.isArray(r && r.minhasNovas) ? r.minhasNovas : []).filter(publicacaoValida).map(guardar);
  const idsDasMinhas = new Set(minhasNovas.map((p) => p.id));
  let espera = (Array.isArray(r && r.itens) ? r.itens : []).filter(publicacaoValida).filter((p) => !idsDasMinhas.has(p.id)).map(guardar);
  let cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
  const naTela = [];
  const comecando = Boolean(r && r.comecando === true);
  const quemJaEsta = comecando && Array.isArray(r.quemJaEsta) ? r.quemJaEsta : [];
  const minhaCidade = r && r.regiaoMostrada && typeof r.regiaoMostrada.cidade === 'string'
    ? { nome: r.regiaoMostrada.cidade, uf: r.regiaoMostrada.uf }
    : (estado.regiao && estado.regiao.cidade) || null;

  naTela.push(...espera.splice(0, POR_VEZ));
  const acabou = () => !espera.length && !cursor;
  const chegouNoFim = () => naTela.length >= NO_MAXIMO || acabou();
  const cartao = (p) => html`<li class="esp-item">${cartaoDePublicacao(p, { eu, porque: true })}</li>`;
  // Sem internet: a porta devolveu a cópia guardada; a faixa só entra se a guarda ainda não pôs.
  const faixaDaCopia = r && r.semInternet === true && !estado.semInternet ? faixas({ semInternet: true }) : '';

  g.mostrar(html`${faixaDaCopia}<section class="esp-tela esp-inicio leve-inicio pilha" data-esp-tela="inicio" data-esp-filtro="${filtroAtual}">
    ${faixaDeHistorias()}
    <nav class="leve-topo-inicio" aria-label="${t('leve.paraVoce')}">
      <a class="leve-modo" href="#comunidade" aria-current="page">${t('leve.paraVoce')}</a>
      <a class="leve-modo" href="#comunidade-videos">${ic('video')}<span>${t('leve.videosDeObra')}</span></a>
      <a class="leve-botao-icone leve-topo-lupa" href="#comunidade-procurar" aria-label="${t('leve.procurar')}" title="${t('leve.procurar')}">${ic('lupa')}</a>
    </nav>
    ${atalhoDeContatos()}
    ${chipsDosFiltros()}
    ${minhasNovas.length ? html`<section class="esp-minhas-novas pilha" data-esp-minhas-novas aria-labelledby="esp-minhas-titulo">
      <h2 id="esp-minhas-titulo" class="esp-sub">${t('inicio.minhasNovas')}</h2>
      <ul class="esp-lista-pub" role="list">${minhasNovas.map((p) => html`<li class="esp-item">${cartaoDePublicacao(p, { eu })}</li>`)}</ul>
    </section>` : ''}
    <div class="esp-regioes" data-esp-regioes>${linhasDeRegiao(naTela, minhaCidade)}</div>
    ${naTela.length ? html`<ul class="esp-lista-pub" role="list" aria-label="${t('leitor.lista')}" data-esp-lista>${naTela.map(cartao)}</ul>` : ''}
    ${!naTela.length && !comecando ? html`<div data-esp-vazio>${ui.vazio({
      icone: 'lupa',
      titulo: filtroAtual === 'tudo' ? t('inicio.vazioTudo') : t('inicio.vazioFiltro'),
      pequeno: true,
      acoes: filtroAtual === 'tudo'
        ? ui.botao({ rotulo: t('inicio.fimProcurar'), href: '#comunidade-procurar', icone: 'lupa', tipo: 'secundario' })
        : ui.botao({ rotulo: t('inicio.verTudo'), acao: 'inicio-ver-tudo', tipo: 'secundario' }),
    })}</div>` : ''}
    <div data-esp-mais>${naTela.length && !chegouNoFim() ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'inicio-mais', tipo: 'secundario', largo: true }) : ''}</div>
    <div data-esp-fim-lugar>${naTela.length && chegouNoFim() ? blocoDoFim() : ''}</div>
    ${comecando ? blocoComecando(quemJaEsta) : ''}
    <p class="so-leitor" role="status" aria-live="polite" data-esp-anuncio></p>
  </section>`);

  ligarAtalhoDeContatos(ctx.raiz);
  ligarHistorias(ctx, estado).catch(() => {});

  if (subirAoAbrir) {
    subirAoAbrir = false;
    window.scrollTo(0, 0);
    const primeiro = ctx.raiz.querySelector('[data-esp-lista] [data-esp-pub]');
    if (primeiro) {
      primeiro.tabIndex = -1;
      ui.focar(primeiro);
    }
  }

  // "Visto": um sinal por cartão que ficou à vista (só ajuda a ordem; nunca falha na tela).
  const vistos = new Set();
  let vigia = null;
  const vigiar = (raiz) => {
    if (typeof IntersectionObserver !== 'function') return;
    if (!vigia) {
      vigia = new IntersectionObserver((entradas) => {
        for (const e of entradas) {
          if (!e.isIntersecting) continue;
          const id = e.target.dataset.espPub;
          vigia.unobserve(e.target);
          const p = porId.get(id);
          if (!p || vistos.has(id) || (p.autor && p.autor.id === eu)) continue;
          vistos.add(id);
          porta.sinal(id, 'visto').catch(() => {});
        }
      }, { threshold: 0.6 });
      ctx.aoSair(() => vigia.disconnect());
    }
    for (const el of raiz.querySelectorAll('[data-esp-lista] [data-esp-pub]')) vigia.observe(el);
  };
  vigiar(ctx.raiz);

  const tirarDaTela = (id) => {
    for (const el of ctx.raiz.querySelectorAll(`[data-esp-pub="${id}"]`)) {
      const item = el.closest('li');
      if (item) item.remove();
    }
    const i = naTela.findIndex((p) => p.id === id);
    if (i >= 0) naTela.splice(i, 1);
    espera = espera.filter((p) => p.id !== id);
  };

  const carregarMais = async () => {
    const lista = ctx.raiz.querySelector('[data-esp-lista]');
    if (!lista) return;
    if (espera.length < POR_VEZ && cursor) {
      try {
        const r2 = await porta.inicio(filtroAtual, cursor);
        const novos = (Array.isArray(r2 && r2.itens) ? r2.itens : []).filter(publicacaoValida).filter((p) => !porId.has(p.id)).map(guardar);
        espera = espera.concat(novos);
        cursor = r2 && typeof r2.cursor === 'string' && r2.cursor ? r2.cursor : null;
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
    }
    const novos = espera.splice(0, Math.min(POR_VEZ, NO_MAXIMO - naTela.length));
    naTela.push(...novos);
    if (novos.length) {
      const antes = lista.children.length;
      lista.insertAdjacentHTML('beforeend', novos.map((p) => String(cartao(p))).join(''));
      cartoesNovos(lista);
      vigiar(ctx.raiz);
      const anuncio = ctx.raiz.querySelector('[data-esp-anuncio]');
      if (anuncio) anuncio.textContent = novos.length === 1 ? t('leitor.carregouUma') : t('leitor.carregouMais', { n: novos.length });
      const primeiroNovo = lista.children[antes] && lista.children[antes].querySelector('[data-esp-pub]');
      if (primeiroNovo) {
        primeiroNovo.tabIndex = -1;
        ui.focar(primeiroNovo);
      }
      const regioes = ctx.raiz.querySelector('[data-esp-regioes]');
      if (regioes) regioes.innerHTML = String(html`${linhasDeRegiao(naTela, minhaCidade)}`);
    }
    if (chegouNoFim()) {
      const mais = ctx.raiz.querySelector('[data-esp-mais]');
      if (mais) mais.replaceChildren();
      const fim = ctx.raiz.querySelector('[data-esp-fim-lugar]');
      if (fim) fim.innerHTML = String(blocoDoFim());
    }
  };

  ligarCartoes(ctx, {
    estado,
    achar: (id) => porId.get(id) || null,
    noInicio: true,
    aoSumir: tirarDaTela,
  });
  ctx.acoes({
    'inicio-filtro': (el) => {
      const f = el.dataset.filtro;
      if (!FILTROS.includes(f) || f === filtroAtual) return;
      filtroAtual = f;
      ctx.atualizar();
    },
    'inicio-ver-tudo': () => {
      filtroAtual = 'tudo';
      ctx.atualizar();
    },
    'inicio-mais': () => carregarMais(),
    'inicio-de-novo': () => {
      subirAoAbrir = true;
      ctx.atualizar();
    },
    'inicio-publicar': () => {
      if (podeAgir(estado, 'publicar')) ctx.ir('comunidade-publicar');
    },
    'inicio-chamar': () => {
      if (podeAgir(estado, 'convidar')) ctx.ir('comunidade-convites');
    },
  });
}
