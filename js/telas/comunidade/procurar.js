// Comunidade: Procurar (`comunidade-procurar`; desenho, seção 3.8). Para achar quem faz um serviço ou ver serviços de
// um tipo, não para rolar fotos. A busca no alto (escrita ou falada) sugere ofícios, assuntos e cidades das listas do
// app, sem IA. Três abas, todas listas de uma coluna (linhas de 44 px ou mais, texto primeiro), sempre na ordem que a
// porta mandou:
// - Ofício: quem oferece serviço, por ofício e cidade (padrão: a minha), com "Serviço feito há {quanto}" e "Ver perfil";
// - Cidade: os serviços feitos de uma cidade, um por linha (a foto "Depois" pequena, o serviço, o apelido, "há quanto");
// - Assunto: a lista dos assuntos; tocar mostra as dicas e tendências daquele assunto.
// Cidade que ainda não abriu: "Ainda não abriu em {cidade}." e nada de lá.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { campoComVoz } from '../voz.js';
import { t } from './textos.js';
import { carregarCidades, buscarCidades, semAcento, escolhaDeCidade, ligarEscolhaDeCidade } from './cidades.js';
import { abrirComGuarda, fraseDoErro, podeAgir } from './casca.js';
import {
  cartaoDePublicacao, cartaoDePerfil, ligarCartoes, cartoesNovos, carregarOficios, carregarListas, listaDeOficios,
  listaDeAssuntos, nomeDoOficio, nomeDoServico, nomeDoAssunto, nomeDoTipo, haQuanto, cidadeDe, fotoDoServidor,
  seloDeExemplo,
} from './cartao.js';

const { html } = ui;

const ABAS = Object.freeze(['oficio', 'cidade', 'assunto']);
const SUGESTOES = 8;

// O que a pessoa escolheu fica enquanto o app está aberto.
const escolha = { aba: 'oficio', oficio: '', cidade: null, assunto: null };

const valido = (x) => x && typeof x === 'object' && typeof x.id === 'string' && x.id;

/** A foto pequena "Depois" de um serviço feito (ou a última). */
function fotoDoDepois(p) {
  const fotos = (Array.isArray(p.fotos) ? p.fotos : []).filter((f) => f && typeof f.id === 'string');
  if (!fotos.length) return html`<span class="esp-trabalho-sem-foto" aria-hidden="true">${ui.icone('antesEDepois')}</span>`;
  const depois = [...fotos].reverse().find((f) => f.papel === 'depois') || fotos[fotos.length - 1];
  return fotoDoServidor(depois.id, { tamanho: 'mini', classe: 'esp-trabalho-foto' });
}

/** Uma linha de "Cidade": o serviço feito, quem fez e "há quanto"; toque abre a publicação. */
function linhaDoTrabalho(p) {
  const servicos = (p.extra && Array.isArray(p.extra.servicos) ? p.extra.servicos : []).map(nomeDoServico).filter(Boolean).join(', ');
  const quem = p.autor && p.autor.apelido ? p.autor.apelido : '';
  const quando = haQuanto(p.publicadaEm);
  return html`<li><a class="esp-trabalho" href="#comunidade-publicacao-${p.id}" data-esp-trabalho="${p.id}">
    <span class="esp-trabalho-midia" aria-hidden="true">${fotoDoDepois(p)}</span>
    <span class="esp-trabalho-texto">
      <span class="esp-trabalho-servico">${servicos || nomeDoTipo(p.tipo)}</span>
      <span class="esp-trabalho-linha">${[quem, quando].filter(Boolean).join(' · ')}</span>
    </span>
    ${seloDeExemplo(p)}
  </a></li>`;
}

function linhaDaPessoa(p) {
  const feito = typeof p.servicoFeitoEm === 'string' && p.servicoFeitoEm ? t('procurar.servicoFeitoHa', { haQuanto: haQuanto(p.servicoFeitoEm) }) : '';
  return html`<li>${cartaoDePerfil(p, {
    linha: feito,
    acoes: ui.botao({ rotulo: t('inicio.verPerfil'), href: `#comunidade-perfil-${p.id}`, tipo: 'secundario' }),
  })}</li>`;
}

/** A cidade escolhida (ou a minha). */
function cidadeDaBusca(estado) {
  if (escolha.cidade) return escolha.cidade;
  const c = estado.regiao && estado.regiao.cidade;
  return c && typeof c.nome === 'string' && typeof c.uf === 'string' ? { nome: c.nome, uf: c.uf } : null;
}

/** Escolher outra cidade (folha com estado, busca e lista). Devolve a cidade ou null. */
function trocarCidade(atual) {
  const f = ui.folha({
    titulo: t('procurar.escolhaCidade'),
    conteudo: html`<div class="pilha" data-esp-procurar-cidade>${escolhaDeCidade({ uf: atual ? atual.uf : '' })}</div>`,
  });
  ligarEscolhaDeCidade(f.raiz, {
    inicial: atual,
    aoMudar: (c) => {
      if (c && (!atual || c.nome !== atual.nome || c.uf !== atual.uf)) f.fechar({ nome: c.nome, uf: c.uf });
    },
  });
  return f.fechada;
}

/** `comunidade-procurar` */
export async function telaProcurar(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const eu = estado.perfil ? estado.perfil.id : null;
  await Promise.all([carregarOficios(), carregarListas()]);
  if (!ABAS.includes(escolha.aba)) escolha.aba = 'oficio';
  const oficios = listaDeOficios();
  const assuntos = listaDeAssuntos();
  const cidade = cidadeDaBusca(estado);

  // O resultado da aba aberta.
  const porId = new Map();
  let itens = [];
  let cursor = null;
  let fechada = false;
  let erro = null;
  const buscar = async (mais = false) => {
    let r;
    const filtro = { cidade: cidade ? cidade.nome : undefined, uf: cidade ? cidade.uf : undefined, cursor: mais ? cursor : undefined };
    if (escolha.aba === 'oficio') r = await porta.procurarPessoas({ ...filtro, oficio: escolha.oficio || undefined });
    else if (escolha.aba === 'cidade') r = await porta.procurarTrabalhos(filtro);
    else if (escolha.assunto) r = await porta.procurarAssunto(escolha.assunto, mais ? cursor : undefined);
    else return;
    const novos = (Array.isArray(r && r.itens) ? r.itens : []).filter(valido).filter((x) => !porId.has(x.id));
    for (const x of novos) porId.set(x.id, x);
    itens = mais ? itens.concat(novos) : novos;
    cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
    fechada = Boolean(r && (r.regiaoFechada === true || (r.regiao && r.regiao.fase && r.regiao.fase !== 'aberta')));
  };
  try {
    await buscar();
  } catch (falha) {
    if (falha && falha.codigo === 'regiao-fechada') fechada = true;
    else erro = falha;
  }

  const linhaDaCidade = () => html`<div class="esp-procurar-cidade" data-esp-cidade-da-busca>
    <p>${ui.icone('pino')}<span>${cidade ? cidadeDe(cidade) : t('procurar.escolhaCidade')}</span></p>
    ${ui.botao({ rotulo: cidade ? t('comum.mudar') : t('procurar.escolhaCidade'), acao: 'procurar-trocar-cidade', tipo: 'texto' })}
  </div>`;

  const resultado = () => {
    if (erro) return html`<p class="mudo" data-esp-procurar-erro>${fraseDoErro(erro)}</p>`;
    if (fechada) return html`<p class="mudo" data-esp-nao-abriu>${t('procurar.naoAbriu', { cidade: cidade ? cidade.nome : '' })}</p>`;
    const mais = cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'procurar-mais', tipo: 'secundario', largo: true }) : '';
    if (escolha.aba === 'oficio') {
      if (!itens.length) {
        const frase = escolha.oficio
          ? t('procurar.vazio', { oficio: nomeDoOficio(escolha.oficio), cidade: cidade ? cidade.nome : '' })
          : t('procurar.ninguemNaCidade', { cidade: cidade ? cidade.nome : '' });
        return html`<div class="pilha" data-esp-procurar-vazio="oficio"><p>${frase}</p>
          ${ui.botao({ rotulo: t('inicio.chamarAlguem'), acao: 'procurar-chamar', icone: 'compartilhar', tipo: 'secundario', largo: true })}</div>`;
      }
      return html`<ul class="esp-pessoas" role="list" data-esp-resultado="pessoas">${itens.map(linhaDaPessoa)}</ul>${mais}`;
    }
    if (escolha.aba === 'cidade') {
      if (!itens.length) return html`<p data-esp-procurar-vazio="cidade">${t('procurar.nadaNaCidade', { cidade: cidade ? cidade.nome : '' })}</p>`;
      return html`<ul class="esp-trabalhos" role="list" data-esp-resultado="trabalhos">${itens.map(linhaDoTrabalho)}</ul>${mais}`;
    }
    if (!escolha.assunto) {
      return html`<div data-esp-assuntos>${ui.lista(assuntos.map((a) => ({ titulo: a.nome, icone: 'caderninhoComLapis', acao: 'procurar-assunto', dados: { assunto: a.id } })))}</div>`;
    }
    const nome = nomeDoAssunto(escolha.assunto);
    return html`<div class="pilha" data-esp-assunto="${escolha.assunto}">
      ${ui.botao({ rotulo: t('procurar.voltarAssuntos'), acao: 'procurar-assuntos', icone: 'voltar', tipo: 'texto' })}
      <h3 class="esp-sub">${nome}</h3>
      ${itens.length
        ? html`<ul class="esp-lista-pub" role="list" data-esp-resultado="assunto">${itens.map((p) => html`<li class="esp-item">${cartaoDePublicacao(p, { eu })}</li>`)}</ul>${mais}`
        : html`<p data-esp-procurar-vazio="assunto">${t('procurar.nadaNoAssunto', { isso: nome })}</p>`}
    </div>`;
  };

  const filtrosDaAba = () => {
    if (escolha.aba === 'oficio') {
      return html`<h2 class="esp-sub">${t('procurar.quemOferece')}</h2>
        ${ui.campo({
          rotulo: t('procurar.abaOficio'),
          nome: 'oficio',
          tipo: 'select',
          valor: escolha.oficio,
          opcoes: [{ valor: '', rotulo: t('procurar.todosOficios') }, ...oficios.map((o) => ({ valor: o.id, rotulo: o.nome }))],
        })}
        ${linhaDaCidade()}`;
    }
    if (escolha.aba === 'cidade') return html`<h2 class="esp-sub">${t('tipo.trabalho')}</h2>${linhaDaCidade()}`;
    return html`<h2 class="esp-sub">${t('procurar.abaAssunto')}</h2>`;
  };

  g.mostrar(html`<section class="esp-tela esp-procurar pilha" data-esp-tela="procurar" data-esp-aba="${escolha.aba}">
    <div class="esp-busca pilha" data-esp-busca>
      ${campoComVoz({ rotulo: t('procurar.buscar'), nome: 'busca', completar: 'off' })}
      <ul class="esp-sugestoes" role="list" data-esp-sugestoes hidden></ul>
      <p class="esp-busca-nada mudo" role="status" data-esp-busca-nada></p>
    </div>
    ${ui.abas({
      itens: [
        { id: 'oficio', rotulo: t('procurar.abaOficio') },
        { id: 'cidade', rotulo: t('procurar.abaCidade') },
        { id: 'assunto', rotulo: t('procurar.abaAssunto') },
      ],
      ativa: escolha.aba,
      acao: 'procurar-aba',
    })}
    <div class="pilha" data-esp-filtros-da-aba>${filtrosDaAba()}</div>
    <div class="pilha" data-esp-resultado-lugar aria-live="polite">${resultado()}</div>
  </section>`);
  cartoesNovos(ctx.raiz);

  const redesenhar = () => {
    const lugar = ctx.raiz.querySelector('[data-esp-resultado-lugar]');
    if (!lugar) return;
    lugar.innerHTML = String(resultado());
    cartoesNovos(lugar);
  };

  // Sugestões da busca: ofícios, assuntos e cidades do meu estado (sem IA).
  const campoDaBusca = ctx.raiz.querySelector('input[name="busca"]');
  const listaDeSugestoes = ctx.raiz.querySelector('[data-esp-sugestoes]');
  // "Nada encontrado": numa linha que o leitor de tela lê sozinha (fica na página, vazia, enquanto não precisa).
  const linhaDoNada = ctx.raiz.querySelector('[data-esp-busca-nada]');
  const dizerNada = (sim) => {
    if (!linhaDoNada) return;
    const frase = sim ? t('procurar.semNada') : '';
    if (linhaDoNada.textContent !== frase) linhaDoNada.textContent = frase;
  };
  let cidadesDoEstado = [];
  if (cidade) carregarCidades(cidade.uf).then((l) => { cidadesDoEstado = l; }, () => {});
  const sugerir = () => {
    const termo = semAcento(campoDaBusca.value || '');
    if (termo.length < 2) {
      listaDeSugestoes.replaceChildren();
      listaDeSugestoes.hidden = true;
      dizerNada(false);
      return;
    }
    const bate = (texto) => semAcento(texto).includes(termo);
    const s = [
      ...oficios.filter((o) => bate(o.nome) || (Array.isArray(o.palavras) && o.palavras.some((p) => bate(String(p)))))
        .slice(0, 4).map((o) => ({ tipo: 'oficio', id: o.id, nome: o.nome, icone: 'pessoa' })),
      ...assuntos.filter((a) => bate(a.nome)).slice(0, 3).map((a) => ({ tipo: 'assunto', id: a.id, nome: a.nome, icone: 'caderninhoComLapis' })),
      ...(cidade ? buscarCidades(cidadesDoEstado, campoDaBusca.value, 3).map((c) => ({ tipo: 'cidade', id: c.nome, nome: `${c.nome}/${cidade.uf}`, icone: 'pino' })) : []),
    ].slice(0, SUGESTOES);
    listaDeSugestoes.innerHTML = s.map((x) => String(html`<li><button class="esp-sugerido" type="button" data-acao="procurar-sugestao" data-tipo="${x.tipo}" data-id="${x.id}">${ui.icone(x.icone)}<span>${x.nome}</span></button></li>`)).join('');
    listaDeSugestoes.hidden = !s.length;
    dizerNada(!s.length);
  };
  if (campoDaBusca) campoDaBusca.addEventListener('input', sugerir);

  const selectDoOficio = ctx.raiz.querySelector('select[name="oficio"]');
  if (selectDoOficio) {
    selectDoOficio.addEventListener('change', () => {
      escolha.oficio = selectDoOficio.value;
      ctx.atualizar();
    });
  }

  ligarCartoes(ctx, { estado, achar: (id) => porId.get(id) || null });
  ctx.acoes({
    'procurar-aba': (el) => {
      const aba = ABAS.includes(el.dataset.id) ? el.dataset.id : 'oficio';
      if (aba === escolha.aba) return;
      escolha.aba = aba;
      ctx.atualizar();
    },
    'procurar-mais': async () => {
      try {
        await buscar(true);
      } catch (falha) {
        ui.aviso(fraseDoErro(falha), { tipo: 'erro' });
        return;
      }
      redesenhar();
    },
    'procurar-assunto': (el) => {
      escolha.assunto = el.dataset.assunto || null;
      ctx.atualizar();
    },
    'procurar-assuntos': () => {
      escolha.assunto = null;
      ctx.atualizar();
    },
    'procurar-trocar-cidade': async () => {
      const nova = await trocarCidade(cidade);
      if (!nova) return;
      escolha.cidade = nova;
      ctx.atualizar();
    },
    'procurar-chamar': () => {
      if (podeAgir(estado, 'convidar')) ctx.ir('comunidade-convites');
    },
    'procurar-sugestao': (el) => {
      const { tipo, id } = el.dataset;
      if (tipo === 'oficio') {
        escolha.aba = 'oficio';
        escolha.oficio = id;
      } else if (tipo === 'assunto') {
        escolha.aba = 'assunto';
        escolha.assunto = id;
      } else if (tipo === 'cidade' && cidade) {
        escolha.cidade = { nome: id, uf: cidade.uf };
        if (escolha.aba === 'assunto') escolha.aba = 'cidade';
      }
      ctx.atualizar();
    },
  });
}
