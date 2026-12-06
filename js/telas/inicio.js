// Tela inicial "como app de banco" (decisão do dono, 06/12/2026: "Organizar pras obras ficarem escondidas. Uma barra
// embaixo igual WhatsApp: áudio, foto, anexo. Aí em cima todos os ícones importantes, e dali clicar em Obras."):
// - o cabeçalho na cor da marca, com "Olá", os avisos, as Configurações e o saldo de Tijolos do app (com o olho que
//   esconde os números e "Comprar"); para quem vê preços na obra atual, o gasto dela no mês;
// - a obra atual (a última aberta) com "Trocar";
// - a grade de ícones da obra atual (só o que o papel pode usar) e "Para fazer" (até 3, com "Ver tudo");
// - embaixo, a barra "igual à do WhatsApp" (js/telas/inicio/barra.js).
// A lista das obras saiu da primeira tela: fica na rota 'obras' (o ícone "Obras" e o "Trocar" levam até ela).

import * as sessao from '../sessao.js';
import * as obras from '../obras.js';
import * as conteudo from '../conteudo.js';
import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import * as ia from '../servicos/ia.js';
import { NOME } from '../marca.js';
import * as permissoes from '../permissoes.js';
import * as pagamentos from '../servicos/pagamentos.js';
import { obraAtualGuardada } from '../app.js';
import { textoDoSaldoDoMes, textoDoSaldoComprado } from '../nucleo/tijolos.js';
import { gastoDoMes } from '../nucleo/gasto-do-mes.js';
import { html, cru, botao, cartao, lista, secao, icone, aviso, nota, data, temRascunho, logo, dinheiro } from '../ui.js';
import { formularioDaFrase, aoEnviarFrase, cartoesParaFazer } from './obra.js';
import { comecarPedido } from './tijolos.js';
import {
  OBRAS_PARA_TER_BUSCA, simples, linhaDaObra, emOrdem, obrasEmOrdem, escolherAtual, escolherObra,
} from './inicio/obra-atual.js';
import { iconesDaObra, iconesDaGrade, gradeDeIcones, contextoDaObra } from './inicio/icones.js';
import { desenharBarra } from './inicio/barra.js';

export { OBRAS_PARA_TER_BUSCA };

/** Quantos cartões de "Para fazer" aparecem antes do "Ver tudo". */
export const PARA_FAZER_NA_TELA = 3;

// O olho do saldo: a escolha fica guardada neste aparelho (chave local "goi-inicio-esconder-numeros").
const CHAVE_DO_OLHO = 'inicio-esconder-numeros';
const ESCONDIDO = '•••';
// Sino dos avisos (escrito aqui, não vem de fora).
const ICONE_SINO = '<svg class="icone" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 16.5V11a6 6 0 0112 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 004 0"/></svg>';

// Quantos "Para fazer" a tela inicial achou (o número no sino do cabeçalho).
let quantosParaFazer = 0;

function numerosEscondidos() {
  return dados.local.ler(CHAVE_DO_OLHO) === true;
}

/** Texto que o olho esconde: o número real fica em data-mostra e volta ao tocar de novo. */
function escondivel(texto, escondido, atributos = '') {
  return html`<span data-esconde data-mostra="${texto}"${cru(atributos)}>${escondido ? ESCONDIDO : texto}</span>`;
}

function primeiroNomeDe(conta) {
  return String((conta && conta.nome) || '').trim().split(/\s+/)[0] || '';
}

function textoDoSino(n) {
  if (!n) return 'Avisos: nada para fazer';
  return n === 1 ? 'Avisos: 1 coisa para fazer' : `Avisos: ${n} coisas para fazer`;
}

// ───────────────────────── cabeçalho (cor da marca) ─────────────────────────

/** O gasto da obra atual no mês, só para quem vê preços nela (critério 4: os outros nem recebem o valor). */
async function gastoDaObraAtual(contaId) {
  const { todas } = await obrasEmOrdem();
  const atual = escolherAtual(todas, obraAtualGuardada(contaId));
  if (!atual) return null;
  const perm = await permissoes.contexto(atual.obra.id);
  if (!perm.obra || !perm.atuante || !perm.pode('verPrecos')) return null;
  const comFolha = perm.pode('verFolha');
  const [compras, pagamentosDaObra] = await Promise.all([
    dados.listar('compras', { obra: atual.obra.id }),
    comFolha ? dados.listar('pagamentos', { obra: atual.obra.id }) : [],
  ]);
  return gastoDoMes({ compras, pagamentos: pagamentosDaObra }, tempo.mesLocal(), { comMaoDeObra: comFolha }).total;
}

async function cabecalho({ perm }) {
  const conta = perm.conta;
  const nome = primeiroNomeDe(conta);
  const escondido = numerosEscondidos();
  const gasto = conta ? await gastoDaObraAtual(conta.id) : null;
  const separado = { doMes: perm.saldoDoMes, comprados: perm.saldoComprado, lotes: perm.lotes };
  const saldo = perm.pagaTijolos ? html`<section class="banco-saldo" data-saldo-do-inicio>
      <div class="banco-saldo-topo">
        <p class="banco-rotulo">Tijolos do app</p>
        <button class="botao-icone banco-olho" type="button" data-acao="olho" aria-pressed="${escondido ? 'true' : 'false'}" aria-label="${escondido ? 'Mostrar os números' : 'Esconder os números'}" title="${escondido ? 'Mostrar os números' : 'Esconder os números'}">${icone('olho')}</button>
      </div>
      <p class="banco-numero">${escondivel(String(perm.saldo), escondido, ' data-saldo')}</p>
      <p class="banco-detalhe">${escondivel(textoDoSaldoDoMes(separado, perm.renovaEm), escondido, ' data-inicio-do-mes')}</p>
      <p class="banco-detalhe">${escondivel(textoDoSaldoComprado(separado), escondido, ' data-inicio-comprados')}</p>
      ${gasto !== null ? html`<p class="banco-gasto" data-gasto-do-mes>Gasto da obra no mês: <strong>${escondivel(dinheiro(gasto), escondido)}</strong></p>` : ''}
      <a class="botao banco-comprar" href="#tijolos-comprar" data-comprar-tijolos>${icone('tijolo')}<span>Comprar</span></a>
    </section>` : '';
  return {
    html: html`<div class="banco" data-banco>
      <div class="banco-linha">
        <div class="topo-marca banco-marca">${logo()}</div>
        <h1 class="topo-titulo banco-ola" data-ola>${nome ? `Olá, ${nome}` : 'Olá'}</h1>
        <div class="topo-lado">
          <button class="botao-icone banco-icone" type="button" data-acao="ver-avisos" data-avisos="${quantosParaFazer}" aria-label="${textoDoSino(quantosParaFazer)}" title="Avisos">${cru(ICONE_SINO)}${quantosParaFazer ? html`<span class="banco-conta" data-avisos-quantos aria-hidden="true">${quantosParaFazer > 9 ? '9+' : String(quantosParaFazer)}</span>` : ''}</button>
          ${conta ? html`<a class="botao-icone banco-icone" href="#config" aria-label="Configurações" title="Configurações">${icone('ajustes')}</a>` : ''}
        </div>
      </div>
      ${saldo}
    </div>`,
    acoes: {
      olho: (el) => {
        const esconder = !numerosEscondidos();
        dados.local.gravar(CHAVE_DO_OLHO, esconder);
        for (const s of document.querySelectorAll('#topo [data-esconde]')) s.textContent = esconder ? ESCONDIDO : s.dataset.mostra;
        el.setAttribute('aria-pressed', esconder ? 'true' : 'false');
        el.setAttribute('aria-label', esconder ? 'Mostrar os números' : 'Esconder os números');
        el.title = el.getAttribute('aria-label');
      },
      'ver-avisos': () => {
        const bloco = document.querySelector('#tela [data-para-fazer]');
        if (!bloco) {
          aviso('Nada para fazer agora.', { tipo: 'ok' });
          return;
        }
        for (const el of bloco.querySelectorAll('[data-a-mais]')) el.hidden = false;
        const ver = bloco.querySelector('[data-acao=ver-tudo]');
        if (ver) ver.hidden = true;
        bloco.scrollIntoView({ block: 'start' });
      },
    },
  };
}

/** Atualiza o número do sino no cabeçalho (os cartões são contados depois do cabeçalho desenhado). */
function marcarSino(n) {
  quantosParaFazer = n;
  const sino = document.querySelector('#topo [data-acao=ver-avisos]');
  if (!sino || Number(sino.dataset.avisos) === n) return;
  sino.dataset.avisos = String(n);
  sino.setAttribute('aria-label', textoDoSino(n));
  let conta = sino.querySelector('[data-avisos-quantos]');
  if (!n) {
    if (conta) conta.remove();
    return;
  }
  if (!conta) {
    conta = document.createElement('span');
    conta.className = 'banco-conta';
    conta.dataset.avisosQuantos = '';
    conta.setAttribute('aria-hidden', 'true');
    sino.append(conta);
  }
  conta.textContent = n > 9 ? '9+' : String(n);
}

// ───────────────────────── avisos comuns às duas telas ─────────────────────────

/**
 * Cartão "seu plano está acabando": aparece nos 7 dias antes do fim do plano (e no último dia).
 * Renovar é liberar de novo: o botão começa um pedido do mesmo plano e do mesmo período e leva ao resumo. Plano antigo
 * (saiu da venda) não se renova: o botão leva aos planos de hoje.
 */
async function avisoDoPlano() {
  const fim = await pagamentos.avisoDeFim();
  if (!fim) return '';
  const situacao = await pagamentos.situacao();
  const quando = fim.dias === 0 ? 'acaba hoje' : `acaba em ${fim.dias === 1 ? '1 dia' : `${fim.dias} dias`}`;
  return html`<div class="aviso-do-plano" data-aviso-do-plano="${fim.dias}">${cartao({
    titulo: `Seu plano ${quando}`,
    sub: `${situacao.nome || 'Plano'}${situacao.antigo ? ' (plano antigo)' : ''} · vale até ${data(fim.ate)}. Depois disso as ações voltam a custar Tijolos do app; o que você registrou continua aberto.`,
    // Plano antigo (saiu da venda) não se renova: o botão leva aos planos de hoje.
    rodape: situacao.antigo
      ? botao({ rotulo: 'Ver planos', href: '#tijolos-planos', icone: 'tijolo', largo: true })
      : botao({ rotulo: 'Renovar o plano', acao: 'renovar-plano', icone: 'tijolo', largo: true, dados: { plano: fim.plano, periodo: situacao.periodo || 'mensal' } }),
  })}</div>`;
}

function avisosDoConteudo() {
  const { atualizacao: novidade, carregando } = conteudo.estado();
  const carregandoConteudo = carregando ? html`<div data-conteudo-chegando role="status">${nota({
    tipo: 'info',
    titulo: 'Carregando o conteúdo da obra…',
    texto: 'As obras aparecem aqui assim que chegarem. Pode levar alguns segundos com a rede lenta.',
  })}</div>` : '';
  const conteudoNovo = novidade ? html`<div class="pilha-p" data-conteudo-novo>${nota({
    tipo: 'info',
    titulo: 'Tem conteúdo novo da obra',
    texto: 'O projeto publicado mudou. Atualizar só acrescenta o que é novo: nada do que você já lançou muda ou some.',
  })}
    <div class="acoes">${botao({ rotulo: 'Atualizar o conteúdo da obra', acao: 'atualizar-conteudo', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Ver antes o que entra', href: '#conteudo-atualizar', tipo: 'texto', largo: true, dados: { previa: 'sim' } })}</div></div>` : '';
  return { carregando, carregandoConteudo, conteudoNovo };
}

/** Ações comuns: atualizar o conteúdo, renovar o plano, carregar a obra de exemplo. */
function acoesComuns(ctx) {
  return {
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
  };
}

function textoDeComeco(ctx) {
  const perfis = Array.isArray(ctx.conta.perfis) ? ctx.conta.perfis : [];
  const soProfissional = perfis.includes('profissional') && !perfis.includes('construir');
  return soProfissional
    ? 'As obras em que você trabalha aparecem aqui quando o titular convida você. Você também pode criar uma obra sua.'
    : 'Escreva a obra em uma frase. O app monta locais, etapas, lista de material e custo em faixa para você conferir.';
}

function botaoDoExemplo(temExemplo) {
  return temExemplo ? '' : html`<div class="acoes">
      ${botao({ rotulo: 'Carregar obra de exemplo', acao: 'exemplo', tipo: 'secundario', largo: true })}
      <p class="mudo centro">Uma casa inventada, já com pessoas e registros, para conhecer o app. Não gasta Tijolos do app.</p>
    </div>`;
}

// ───────────────────────── tela inicial ─────────────────────────

/** "Para fazer": até 3 cartões e "Ver tudo" quando há mais. */
function blocoParaFazer(cartoes) {
  if (!cartoes.length) return '';
  const aMais = cartoes.length - PARA_FAZER_NA_TELA;
  return html`<div data-para-fazer="${cartoes.length}">${secao('Para fazer', html`<div class="pilha-p">
    ${cartoes.map((c, i) => (i < PARA_FAZER_NA_TELA ? c : html`<div data-a-mais hidden>${c}</div>`))}
    ${aMais > 0 ? botao({ rotulo: `Ver tudo (${cartoes.length})`, acao: 'ver-tudo', tipo: 'texto', largo: true }) : ''}
  </div>`)}</div>`;
}

async function render(ctx) {
  // "Para fazer" (seção 7.1): fechamento da semana, material do mês e lembretes de documentação, calculados ao abrir.
  ctx.observar(['obras', 'membros', 'controle', 'fechamentos', 'fiscal']);
  // O estado da IA já calculado: o formulário da frase sabe se mostra a linha de privacidade (a frase vai para a IA).
  const [{ todas, minhas, trabalho }, cartaoDoPlano] = await Promise.all([obrasEmOrdem(), avisoDoPlano(), Promise.resolve().then(() => ia.estado()).catch(() => null)]);
  const atual = escolherAtual(todas, obraAtualGuardada(ctx.conta.id));
  const perm = atual ? await permissoes.contexto(atual.obra.id) : null;
  const daObra = perm && perm.obra && perm.atuante ? contextoDaObra(perm) : null;
  const icones = iconesDaGrade(daObra ? await iconesDaObra(daObra) : [], daObra ? daObra.obraId : null, {
    antes: [{ id: 'obras', rotulo: 'Obras', icone: 'obra', rota: 'obras' }],
  });
  // Uma vez por obra, só para quem pode agir (cada cartão confere).
  const cartoes = await cartoesParaFazer(ctx, [...minhas, ...trabalho.map((t) => t.obra)]);
  const { carregando, carregandoConteudo, conteudoNovo } = avisosDoConteudo();
  const semObras = !todas.length;
  // A carga do pacote passou do tempo de espera da entrada e ainda corre por trás: a lista vazia não quer dizer
  // que o app não tem obras. A tela diz que o conteúdo está chegando e não destaca "Vamos começar".
  const chegando = carregando && semObras;

  const obraAtualNaTela = atual ? html`<section class="obra-atual" data-obra-atual="${atual.obra.id}">
      <a class="obra-atual-link" href="#obra-${atual.obra.id}">
        <span class="rotulo">Obra atual</span>
        <span class="obra-atual-nome" data-nome-da-obra-atual>${atual.obra.nome || 'Obra sem nome'}</span>
      </a>
      ${botao({ rotulo: 'Trocar', acao: 'trocar-obra', tipo: 'secundario' })}
    </section>` : '';
  const comeco = semObras && !chegando ? html`<div data-nova-obra>${cartao({
    titulo: 'Vamos começar a sua obra',
    sub: textoDeComeco(ctx),
    // Sem obra, "Criar obra" é o botão principal da tela (não vira secundário por causa da barra de baixo).
    rodape: html`<div class="acoes">${botao({ rotulo: 'Criar obra', href: '#nova-obra', icone: 'mais', largo: true, dados: { principal: '' } })}</div>${botaoDoExemplo(false)}`,
  })}</div>` : '';
  const faixa = html`<div class="faixa faixa-teste" data-faixa-teste>${icone('info')}<span>Versão de teste · os dados ficam só neste aparelho</span></div>`;

  ctx.mostrar(html`<div class="pilha inicio-banco">
    ${obraAtualNaTela}
    ${comeco}
    ${carregandoConteudo}
    ${gradeDeIcones(icones, 'Atalhos da obra atual')}
    ${cartaoDoPlano}
    ${blocoParaFazer(cartoes)}
    ${conteudoNovo}
    ${faixa}
  </div>`);
  marcarSino(cartoes.length);

  // O aviso de conteúdo novo pode chegar depois da tela (a conferência usa a rede), e a carga do pacote pode
  // terminar depois dela: a tela se refaz sozinha, menos quando a pessoa está escrevendo.
  ctx.aoSair(conteudo.aoMudar(() => {
    if (ctx.raiz.isConnected && !temRascunho(ctx.raiz)) ctx.atualizar();
  }));

  ctx.acoes({
    ...acoesComuns(ctx),
    'trocar-obra': async () => {
      const id = await escolherObra({ todas, atualId: atual ? atual.obra.id : null });
      if (id === 'nova-obra') ctx.ir('obras-nova');
      else if (id) ctx.atualizar();
    },
    'ver-tudo': (el) => {
      for (const c of ctx.raiz.querySelectorAll('[data-a-mais]')) c.hidden = false;
      el.hidden = true;
    },
  });
}

// ───────────────────────── a lista das obras (rota 'obras') ─────────────────────────

// O que a pessoa digitou na busca. Fica aqui para a lista não "esquecer" quando a tela se redesenha sozinha.
let busca = '';
let raizAnterior = null;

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

function blocoDeObras(titulo, linhas, rodape = '') {
  if (!linhas.length) return '';
  return html`<div data-lista-de-obras>${secao(titulo, html`${lista(linhas)}${rodape}`, html`<span class="mudo" data-quantas>${linhas.length}</span>`)}</div>`;
}

async function renderObras(ctx, irParaNova = false) {
  ctx.observar(['obras', 'membros']);
  await Promise.resolve().then(() => ia.estado()).catch(() => null); // para a linha de privacidade do formulário da frase
  // A busca vale enquanto a pessoa está nesta tela. Voltando de outra tela, a lista aparece inteira.
  if (!raizAnterior || !raizAnterior.isConnected) busca = '';
  raizAnterior = ctx.raiz;

  const { todas, minhas, trabalho } = await obrasEmOrdem();
  const atual = escolherAtual(todas, obraAtualGuardada(ctx.conta.id));
  const atualId = atual ? atual.obra.id : null;
  const ativas = emOrdem(minhas.filter((o) => o.situacao !== 'fechada'));
  const fechadas = emOrdem(minhas.filter((o) => o.situacao === 'fechada'));
  const temExemplo = minhas.some((o) => o.exemplo);
  const quantas = minhas.length + trabalho.length;
  const semObras = !quantas;
  const comBusca = quantas >= OBRAS_PARA_TER_BUSCA;
  const rascunho = obras.rascunho();
  const { carregando, carregandoConteudo, conteudoNovo } = avisosDoConteudo();
  const chegando = carregando && semObras;
  const chamada = semObras && !chegando ? html`<p class="mudo">${textoDeComeco(ctx)}</p>` : '';
  const campoDaBusca = comBusca ? html`<div class="campo" data-mudou="buscar">
      <label class="campo-rotulo" for="busca-de-obra">Buscar obra pelo nome</label>
      <input class="entrada" id="busca-de-obra" name="busca" type="search" value="${busca}" autocomplete="off" enterkeyhint="search" placeholder="Digite parte do nome">
    </div>
    <div class="acoes">${botao({ rotulo: 'Nova obra', acao: 'ir-para-nova-obra', tipo: 'secundario', icone: 'mais', largo: true })}</div>
    <p class="mudo" data-busca-vazia hidden>Nenhuma obra com esse nome.</p>` : '';
  const linha = (o, papel) => linhaDaObra(o, papel, { atual: o.id === atualId });

  ctx.mostrar(html`<div class="pilha" data-obras>${carregandoConteudo}${chamada}${conteudoNovo}${campoDaBusca}
    ${blocoDeObras('Minhas obras', ativas.map((o) => linha(o)))}
    ${blocoDeObras('Obras em que trabalho', trabalho.map((t) => linha(t.obra, t.papel)),
    // A lista de todas as obras de outras pessoas, com o nome do cliente de cada uma (js/telas/pessoas/trabalho.js).
    botao({ rotulo: 'Ver com o cliente de cada obra', href: '#obras-em-que-trabalho', tipo: 'texto', largo: true, icone: 'equipe', dados: { caminho: 'obras-em-que-trabalho' } }))}
    ${blocoDeObras('Arquivo', fechadas.map((o) => linha(o)))}
    <div data-nova-obra>${secao(semObras && !chegando ? 'Vamos começar a sua obra' : 'Nova obra', html`${formularioDaFrase(rascunho ? rascunho.frase : '')}${chegando ? '' : botaoDoExemplo(temExemplo)}`)}</div></div>`);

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
  ctx.aoSair(conteudo.aoMudar(() => {
    if (ctx.raiz.isConnected && !temRascunho(ctx.raiz)) ctx.atualizar();
  }));

  const irParaANova = () => {
    const bloco = ctx.raiz.querySelector('[data-nova-obra]');
    if (!bloco) return;
    bloco.scrollIntoView({ block: 'start' });
    const caixa = bloco.querySelector('[name=frase]');
    if (caixa) caixa.focus({ preventScroll: true });
  };
  ctx.acoes({
    ...acoesComuns(ctx),
    frase: aoEnviarFrase(ctx),
    buscar: (el) => {
      const entrada = el.querySelector('input');
      busca = entrada ? entrada.value : '';
      aplicarBusca(ctx.raiz);
    },
    'ir-para-nova-obra': irParaANova,
  });
  if (irParaNova) irParaANova();
}

export const rotas = [
  {
    padrao: /^inicio$/, titulo: NOME, simulado: false, exemplo: false, render, cabecalho, barraDeBaixo: desenharBarra,
  },
  { padrao: /^obras$/, titulo: 'Obras', simulado: false, exemplo: false, render: (ctx) => renderObras(ctx) },
  // "Nova obra" da folha "Trocar": a mesma lista, já no campo da frase.
  { padrao: /^obras-nova$/, titulo: 'Obras', simulado: false, exemplo: false, render: (ctx) => renderObras(ctx, true) },
];
