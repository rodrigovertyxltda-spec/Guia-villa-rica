// Tela inicial: as obras da pessoa e o começo de uma obra nova (a frase).
// Com o pacote de conteúdo a lista pode ser longa (dezenas de obras): ela rola com a página e,
// passando de algumas obras, ganha uma busca simples pelo nome.

import * as sessao from '../sessao.js';
import * as obras from '../obras.js';
import * as conteudo from '../conteudo.js';
import * as pagamentos from '../servicos/pagamentos.js';
import { ROTULOS } from '../nucleo/modelo.js';
import { RESUMO_DOS_TIPOS } from '../nucleo/estimador.js';
import { html, botao, cartao, lista, secao, selo, etiqueta, icone, aviso, nota, data, temRascunho } from '../ui.js';
import { formularioDaFrase, aoEnviarFrase, cartoesParaFazer } from './obra.js';
import { comecarPedido } from './tijolos.js';

const NOME_DO_TIPO = Object.freeze({ ...Object.fromEntries(RESUMO_DOS_TIPOS.map((t) => [t.tipo, t.nome])), livre: 'Obra montada por serviços' });

/** A partir de quantas obras a busca pelo nome aparece. */
export const OBRAS_PARA_TER_BUSCA = 7;

// O que a pessoa digitou na busca. Fica aqui para a lista não "esquecer" quando a tela se redesenha sozinha.
let busca = '';
let raizAnterior = null;

/** Texto sem acento e em minúsculas, para a busca achar "galpao" em "Galpão". */
function simples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function linhaDaObra(obra, papel) {
  const lugar = [obra.cidade, obra.uf].filter(Boolean).join('/');
  // Obra do pacote de conteúdo: é obra de verdade (sem selo de exemplo) e traz a própria descrição.
  const sub = obra.pacote && obra.descricao
    ? obra.descricao
    : [NOME_DO_TIPO[obra.tipo] || '', lugar, papel ? (ROTULOS.papel?.[papel] || papel) : ''].filter(Boolean).join(' · ');
  return {
    titulo: obra.nome || 'Obra sem nome',
    sub,
    selos: [obra.exemplo ? selo('exemplo', 'obra de exemplo') : '', obra.situacao === 'fechada' ? etiqueta('fechada') : ''].filter(Boolean),
    icone: 'obra',
    href: `#obra-${obra.id}`,
    // A busca é pelo nome (e pelo código da obra, quando ela tem um).
    dados: { obra: obra.id, busca: simples([obra.nome, obra.codigo].filter(Boolean).join(' ')) },
  };
}

/** As obras criadas pela pessoa vêm primeiro (a mais nova em cima); depois as do pacote, na ordem do pacote. */
function emOrdem(lista_) {
  const criadas = lista_.filter((o) => !o.pacote);
  const doPacote = lista_.filter((o) => o.pacote).sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
  return [...criadas, ...doPacote];
}

/** Esconde da lista as obras que não combinam com o texto da busca. */
function aplicarBusca(raiz) {
  const palavras = simples(busca).split(/\s+/).filter(Boolean);
  let visiveis = 0;
  for (const linha of raiz.querySelectorAll('[data-busca]')) {
    const combina = palavras.every((p) => linha.dataset.busca.includes(p));
    const item = linha.closest('li') || linha;
    item.hidden = !combina;
    if (combina) visiveis += 1;
  }
  for (const bloco of raiz.querySelectorAll('[data-lista-de-obras]')) {
    bloco.hidden = !bloco.querySelector('li:not([hidden])');
  }
  const nada = raiz.querySelector('[data-busca-vazia]');
  if (nada) nada.hidden = visiveis > 0 || !palavras.length;
}

/**
 * Cartão "seu plano está acabando": aparece nos 7 dias antes do fim do plano (e no último dia).
 * Renovar é liberar de novo: o botão começa um pedido do mesmo plano e do mesmo período e leva ao resumo.
 */
async function avisoDoPlano() {
  const fim = await pagamentos.avisoDeFim();
  if (!fim) return '';
  const situacao = await pagamentos.situacao();
  const quando = fim.dias === 0 ? 'acaba hoje' : `acaba em ${fim.dias === 1 ? '1 dia' : `${fim.dias} dias`}`;
  return html`<div class="aviso-do-plano" data-aviso-do-plano="${fim.dias}">${cartao({
    titulo: `Seu plano ${quando}`,
    sub: `${situacao.nome || 'Plano'} · vale até ${data(fim.ate)}. Depois disso as ações voltam a custar Tijolos do app; o que você registrou continua aberto.`,
    rodape: botao({ rotulo: 'Renovar o plano', acao: 'renovar-plano', icone: 'tijolo', largo: true, dados: { plano: fim.plano, periodo: situacao.periodo || 'mensal' } }),
  })}</div>`;
}

function blocoDeObras(titulo, linhas, rodape = '') {
  if (!linhas.length) return '';
  return html`<div data-lista-de-obras>${secao(titulo, html`${lista(linhas)}${rodape}`, html`<span class="mudo" data-quantas>${linhas.length}</span>`)}</div>`;
}

async function render(ctx) {
  // "Para fazer" (seção 7.1): fechamento da semana, material do mês e lembretes de documentação, calculados ao abrir.
  ctx.observar(['obras', 'membros', 'controle', 'fechamentos', 'fiscal']);
  // A busca vale enquanto a pessoa está nesta tela. Voltando de outra tela, a lista aparece inteira.
  if (!raizAnterior || !raizAnterior.isConnected) busca = '';
  raizAnterior = ctx.raiz;

  const [{ minhas, trabalho }, cartaoDoPlano] = await Promise.all([sessao.obrasDaConta(), avisoDoPlano()]);
  // Uma vez por obra, só para quem pode agir (cada cartão confere).
  const cartoes = await cartoesParaFazer(ctx, [...minhas, ...trabalho.map((t) => t.obra)]);
  const paraFazer = cartoes.length ? html`<div data-para-fazer>${secao('Para fazer', html`<div class="pilha-p">${cartoes}</div>`)}</div>` : '';
  const ativas = emOrdem(minhas.filter((o) => o.situacao !== 'fechada'));
  const fechadas = emOrdem(minhas.filter((o) => o.situacao === 'fechada'));
  const primeiroNome = String(ctx.conta.nome || '').trim().split(/\s+/)[0] || '';
  const perfis = Array.isArray(ctx.conta.perfis) ? ctx.conta.perfis : [];
  const soProfissional = perfis.includes('profissional') && !perfis.includes('construir');
  const temExemplo = minhas.some((o) => o.exemplo);
  const quantas = minhas.length + trabalho.length;
  const semObras = !quantas;
  const comBusca = quantas >= OBRAS_PARA_TER_BUSCA;
  const rascunho = obras.rascunho();
  const { atualizacao: novidade, carregando } = conteudo.estado();
  // A carga do pacote passou do tempo de espera da entrada e ainda corre por trás: a lista vazia não quer dizer
  // que o app não tem obras. A tela diz que o conteúdo está chegando e não destaca "Vamos começar".
  const chegando = carregando && semObras;

  const faixa = html`<div class="faixa faixa-teste" data-faixa-teste>${icone('info')}<span>Versão de teste · os dados ficam só neste aparelho</span></div>`;
  const ola = html`<h2>${primeiroNome ? `Olá, ${primeiroNome}` : 'Olá'}</h2>`;
  const carregandoConteudo = carregando ? html`<div data-conteudo-chegando role="status">${nota({
    tipo: 'info',
    titulo: 'Carregando o conteúdo da obra…',
    texto: 'As obras aparecem aqui assim que chegarem. Pode levar alguns segundos com a rede lenta.',
  })}</div>` : '';
  const chamada = semObras && !chegando
    ? html`<p class="mudo">${soProfissional
      ? 'As obras em que você trabalha aparecem aqui quando o titular convida você. Você também pode criar uma obra sua.'
      : 'Escreva a obra em uma frase. O app monta locais, etapas, lista de material e custo em faixa para você conferir.'}</p>`
    : '';
  const conteudoNovo = novidade ? html`<div class="pilha-p" data-conteudo-novo>${nota({
    tipo: 'info',
    titulo: 'Tem conteúdo novo da obra',
    texto: 'O projeto publicado mudou. Atualizar só acrescenta o que é novo: nada do que você já lançou muda ou some.',
  })}
    <div class="acoes">${botao({ rotulo: 'Atualizar o conteúdo da obra', acao: 'atualizar-conteudo', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Ver antes o que entra', href: '#conteudo-atualizar', tipo: 'texto', largo: true, dados: { previa: 'sim' } })}</div></div>` : '';
  const campoDaBusca = comBusca ? html`<div class="campo" data-mudou="buscar">
      <label class="campo-rotulo" for="busca-de-obra">Buscar obra pelo nome</label>
      <input class="entrada" id="busca-de-obra" name="busca" type="search" value="${busca}" autocomplete="off" enterkeyhint="search" placeholder="Digite parte do nome">
    </div>
    <div class="acoes">${botao({ rotulo: 'Nova obra', acao: 'ir-para-nova-obra', tipo: 'secundario', icone: 'mais', largo: true })}</div>
    <p class="mudo" data-busca-vazia hidden>Nenhuma obra com esse nome.</p>` : '';
  const exemplo = temExemplo ? '' : html`<div class="acoes">
      ${botao({ rotulo: 'Carregar obra de exemplo', acao: 'exemplo', tipo: 'secundario', largo: true })}
      <p class="mudo centro">Uma casa inventada, já com pessoas e registros, para conhecer o app. Não gasta Tijolos do app.</p>
    </div>`;

  ctx.mostrar(html`${faixa}${ola}${cartaoDoPlano}${paraFazer}${carregandoConteudo}${chamada}${conteudoNovo}${campoDaBusca}
    ${blocoDeObras('Minhas obras', ativas.map((o) => linhaDaObra(o)))}
    ${blocoDeObras('Obras em que trabalho', trabalho.map((t) => linhaDaObra(t.obra, t.papel)),
    // A lista de todas as obras de outras pessoas, com o nome do cliente de cada uma (js/telas/pessoas/trabalho.js).
    botao({ rotulo: 'Ver com o cliente de cada obra', href: '#obras-em-que-trabalho', tipo: 'texto', largo: true, icone: 'equipe', dados: { caminho: 'obras-em-que-trabalho' } }))}
    ${blocoDeObras('Arquivo', fechadas.map((o) => linhaDaObra(o)))}
    <div data-nova-obra>${secao(semObras && !chegando ? 'Vamos começar a sua obra' : 'Nova obra', html`${formularioDaFrase(rascunho ? rascunho.frase : '')}${chegando ? '' : exemplo}`)}</div>`);

  if (comBusca) {
    aplicarBusca(ctx.raiz);
    // A lista responde a cada letra (o evento "change" só chega quando a pessoa sai do campo).
    ctx.raiz.addEventListener('input', (evento) => {
      const el = evento.target;
      if (!(el instanceof HTMLInputElement) || el.name !== 'busca') return;
      busca = el.value;
      aplicarBusca(ctx.raiz);
    });
  }

  // O aviso de conteúdo novo pode chegar depois da tela (a conferência usa a rede), e a carga do pacote pode
  // terminar depois dela: a tela se refaz sozinha, menos quando a pessoa está escrevendo (aparece na próxima vez
  // que a tela for desenhada).
  ctx.aoSair(conteudo.aoMudar(() => {
    if (ctx.raiz.isConnected && !temRascunho(ctx.raiz)) ctx.atualizar();
  }));

  ctx.acoes({
    frase: aoEnviarFrase(ctx),
    buscar: (el) => {
      const entrada = el.querySelector('input');
      busca = entrada ? entrada.value : '';
      aplicarBusca(ctx.raiz);
    },
    'ir-para-nova-obra': () => {
      const bloco = ctx.raiz.querySelector('[data-nova-obra]');
      if (!bloco) return;
      bloco.scrollIntoView({ block: 'start' });
      const caixa = bloco.querySelector('[name=frase]');
      if (caixa) caixa.focus({ preventScroll: true });
    },
    'atualizar-conteudo': async () => {
      const feito = await conteudo.atualizarConteudo();
      if (feito.situacao === 'atualizado') {
        aviso(feito.novos ? `Conteúdo atualizado: ${feito.novos === 1 ? '1 novidade' : `${feito.novos} novidades`}.` : 'O conteúdo já estava em dia.', { tipo: 'ok' });
      } else if (feito.situacao === 'sem-rede') {
        aviso('Sem internet agora. Tente de novo quando a rede voltar.');
      } else {
        aviso('Não deu para atualizar o conteúdo agora. Tente de novo mais tarde.', { tipo: 'erro' });
      }
    },
    'renovar-plano': async (el) => {
      const r = await comecarPedido({ tipo: 'plano', item: el.dataset.plano, periodo: el.dataset.periodo });
      if (!r.ok) {
        aviso('Não deu para começar a renovação agora. Abra Tijolos do app e escolha o plano.', { tipo: 'erro' });
        return;
      }
      ctx.ir('tijolos-pedido');
    },
    exemplo: async (el) => {
      el.disabled = true;
      try {
        const obra = await obras.carregarObraDeExemplo(ctx.conta);
        aviso('Obra de exemplo carregada.', { tipo: 'ok' });
        ctx.ir(`obra-${obra.id}`);
      } catch (erro) {
        el.disabled = false;
        throw erro;
      }
    },
  });
}

export const rotas = [
  { padrao: /^inicio$/, titulo: 'Guia de Obra Inteligente', simulado: false, exemplo: false, render },
];
