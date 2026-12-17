// Tela inicial (decisão do dono, 06/12/2026: "calculadora de obra no alto"; "as funções em camadas podem ficar
// escondidas, porque vai ter a IA: o cara puxa tudo no chat"; cara nova "Canteiro" com a paleta "Cimento e petróleo"):
// - o cabeçalho no fundo da tela: a marca, o saldo pequeno dos Tijolos do app, os avisos e as Configurações; embaixo,
//   a saudação pelo relógio ("Bom dia, Ana"), a data por extenso com a etiqueta "versão de teste" e o desenho da obra;
// - no alto, até a pessoa aceitar a versão de agora dos termos de uso, o cartão "Antes de usar" (js/telas/termos.js),
//   que não trava nada;
// - a calculadora "Quanto custa a sua obra?" (js/telas/inicio/calculadora.js), para quem pode criar obra;
// - a grade dos 8 grupos (js/grupos.js, cada um abre 'grupo-<chave>'), só com o que o papel abre;
// - o cartão "Sua obra agora" (js/nucleo/painel.js): a última foto da obra para quem vê as fotos (senão a fiada de
//   tijolo), o olho que esconde os números quando o cartão mostra valor, e o gasto do mês, o andamento, a equipe de
//   hoje e os pedidos abertos, cada um um botão para a tela dele; para quem não vê a calculadora, ele sobe;
// - "Para hoje" (até 3, com "Ver tudo");
// - embaixo, a linha "Versão de teste" e a barra "igual à do WhatsApp" (js/telas/inicio/barra.js), que acha e abre
//   qualquer função.
// A lista das obras fica na rota 'obras'.

import * as obras from '../obras.js';
import * as conteudo from '../conteudo.js';
import * as dados from '../dados.js';
import * as bases from '../bases.js';
import * as tempo from '../tempo.js';
import * as ia from '../servicos/ia.js';
import * as auth from '../servicos/auth.js';
import { linhaDosTijolosSemConta } from '../permissoes.js';
import { NOME } from '../marca.js';
import * as pagamentos from '../servicos/pagamentos.js';
import { obraAtualGuardada } from '../app.js';
import { todasAsFuncoes } from '../grupos.js';
import { painelDaObra, nomeDaSaudacao } from '../nucleo/painel.js';
import { SITUACOES_EM_ABERTO } from '../nucleo/pedidos.js';
import { resumoDoDia } from '../nucleo/ponto.js';
import { html, cru, botao, cartao, lista, secao, icone, aviso, nota, data, temRascunho, logo, selo, etiqueta, familiaDoIcone, ilustracao, vazio } from '../ui.js';
import { formularioDaFrase, aoEnviarFrase, cartoesParaFazer } from './obra.js';
import { comecarPedido } from './tijolos.js';
import {
  OBRAS_PARA_TER_BUSCA, simples, linhaDaObra, emOrdem, obrasEmOrdem, escolherAtual, escolherObra, tipoETamanho, subDaEstimativa, subDaObraIniciada, obraAtual,
} from './inicio/obra-atual.js';
import { desenharBarra } from './inicio/barra.js';
import {
  htmlDaCalculadora, ligarCalculadora, entradaGuardada, medidaChegando, EVENTO_DE_PREENCHER, EVENTO_DE_ABRIR, contaParaCliente, guardarEntrada,
} from './inicio/calculadora.js';
import { contextoDosGrupos, gruposVisiveis, gradeDosGrupos, destinoDaFuncao, rotas as rotasDosGrupos } from './grupo.js';
import { parteLigada } from '../instalacao.js';
import { marcarAvisos } from '../abas.js';
import { agendarTour } from './inicio/tour.js';
import { temObraDeVerdade, tirarPedidoDoInicio, tirarEstimativaMontada } from './inicio/pedido.js';
import { dicaDoDia, acoesDaDica, faseDaObra } from './inicio/dica.js';
import { cartaoDosTermos, acoesDoCartao as acoesDosTermos } from './termos.js';
import { htmlDasFerramentas, ligarFerramentas } from './inicio/ferramentas.js';
import { plantaSeAplica } from '../nucleo/planta.js';
import { GRUPOS } from '../grupos.js';
import { vigiarEtapas, lembrarEtapasDaObra } from '../festa.js';
import { novidadeLigada, nasceComoEstimativa } from '../perfil.js';
import { emEstimativa } from '../nucleo/fase.js';
import { limparEntrada } from '../nucleo/calculadora.js';
import * as backup from '../backup.js';
import { saldoSeparadoDe } from '../permissoes.js';
import * as servicoDaLoja from '../servicos/loja.js';
import { NOMES_DAS_SITUACOES } from '../nucleo/loja.js';
import { estadoSemInternet } from '../app.js';
import {
  diasSemCopia, cartaoDaCopia, adiarCopia, pedidosQueMudaram, linhasDosPedidos, tijolosVencendo, linhaDosTijolosVencendo,
  falaDoSemInternet, semInternetVisto, linhaSemInternet,
} from './inicio/lembretes.js';

export { OBRAS_PARA_TER_BUSCA };

/** Quantos itens de "Para hoje" aparecem antes do "Ver tudo". */
export const PARA_FAZER_NA_TELA = 3;

// O desenho do cabeçalho (escrito aqui, não vem de fora): guindaste, prédio em alvenaria com andaime e o sol, em traço
// fino na cor do tema. Fica atrás do texto e não recebe toque.
const DESENHO_DO_CABECALHO = '<svg class="cab-desenho" viewBox="0 0 170 84" width="124" height="61" aria-hidden="true" focusable="false">'
  + '<circle cx="150" cy="22" r="9" class="cab-sol"/><g class="cab-traco"><path d="M0 83H170"/>'
  + '<path d="M33 83V12M39 83V12M33 76l6-7-6-7 6-7-6-7 6-7-6-7 6-7-6-7 6-7"/>'
  + '<path d="M6 12h120M36 2L10 12M36 2l84 10M36 2v10M104 12v14"/><rect x="97" y="26" width="14" height="8" rx="1"/>'
  + '<path d="M70 83V44M94 83V44M118 83V44M66 44h56M66 62h56"/>'
  + '<path d="M70 70h24M70 76h24M82 70v6M76 76v7M88 76v7M94 70h24M94 76h24M106 70v6"/>'
  + '<path d="M124 83V52M136 83V52M124 60h12M124 72h12M124 60l12 12M124 72l12 11"/></g></svg>';

// A pessoa abriu a calculadora recolhida ("Quanto custa outra obra?") nesta visita: ela fica aberta ao voltar.
let calculadoraAbertaNaVisita = false;

// Quantos "Para hoje" a tela inicial achou (o número no sino do cabeçalho).
let quantosParaFazer = 0;
/** "Bom dia, Ana" ("Boa noite, Seu Zé") pelo relógio do aparelho, em js/tempo.js; sem nome, só "Bom dia". */
export function saudacaoDe(conta, instante) {
  const nome = primeiroNomeDe(conta);
  return `${tempo.saudacao(instante)}${nome ? `, ${nome}` : ''}`;
}

function primeiroNomeDe(conta) {
  return nomeDaSaudacao(conta && conta.nome);
}

function textoDoSino(n) {
  if (!n) return 'Avisos: nada para fazer';
  return n === 1 ? 'Avisos: 1 coisa para fazer' : `Avisos: ${n} coisas para fazer`;
}

function rotuloDoSaldo(saldo) {
  if (Number(saldo) === 0) return 'Tijolos do app (créditos do app): 0, acabaram. Abrir Tijolos para comprar';
  return `Tijolos do app (créditos do app): ${saldo}. Abrir Tijolos`;
}

// A primeira vez neste aparelho, o saldo do cabeçalho ganha uma linha curta embaixo ("Tijolos: créditos do app"):
// o número sozinho não diz o que é. Fica a visita inteira; a marca local "goi-saldo-explicado" guarda que já foi visto.
const CHAVE_DO_SALDO_EXPLICADO = 'saldo-explicado';
let saldoExplicadoNaVisita = null;

function explicarOSaldo() {
  if (saldoExplicadoNaVisita === null) {
    let visto = false;
    try {
      visto = dados.local.ler(CHAVE_DO_SALDO_EXPLICADO) === 'sim';
      if (!visto) dados.local.gravar(CHAVE_DO_SALDO_EXPLICADO, 'sim');
    } catch { /* sem armazenamento: explica nesta visita */ }
    saldoExplicadoNaVisita = !visto;
  }
  return saldoExplicadoNaVisita;
}

// ───────────────────────── cabeçalho ─────────────────────────

// ── O espaço da Comunidade (desenho da Comunidade, seções 2.2 e 2.5): só com a chave `comunidade` da instalação.
// Desligada, nada do espaço é carregado nem desenhado aqui.

// O botão do espaço saiu do cabeçalho: agora é a aba "Interage" da barra de abas de baixo (js/abas.js).

// A conferência da novidade do botão: ao abrir a tela inicial e a cada 5 minutos enquanto ela está aberta. Uma só,
// mesmo com a tela se redesenhando; para quando a pessoa sai da tela inicial.
let pararANovidade = null;
const naTelaInicial = () => ['', '#', '#inicio'].includes(location.hash || '');

function vigiarOEspaco(ctx) {
  if (!parteLigada('comunidade')) return;
  ctx.aoSair(() => {
    if (naTelaInicial() || !pararANovidade) return;
    pararANovidade();
    pararANovidade = null;
  });
  if (pararANovidade) return;
  pararANovidade = () => {};
  import('../servicos/comunidade/novidade.js').then((m) => {
    if (pararANovidade) pararANovidade = m.vigiarNovidade();
  }).catch(() => { pararANovidade = null; });
}

async function cabecalho({ perm }) {
  const conta = perm.conta;
  // O desenho do canteiro só na tela sem obra (pedido do dono, 12/12/2026): com obra, o cabeçalho fica só com a marca,
  // a saudação e a data (o desenho fica atrás do texto: tirar não muda a altura).
  const comObra = await obraAtual().then((r) => Boolean(r && r.atual)).catch(() => false);
  // O selo do Prumo (modo servidor, com a conta da nuvem e o Prumo ligado lá): o último visto nesta visita, para o
  // cabeçalho não piscar; porOSeloDoPrumo põe o de agora quando o servidor responder.
  const seloGuardado = auth.modoServidor() && auth.entrouNoServidor() ? seloDoPrumoNaVisita : '';
  const saldo = Math.max(0, Math.round(Number(perm.saldo) || 0));
  // O saldo pequeno (do mês + comprados): um toque abre Tijolos do app. Zerado, na cor de alerta.
  // Modo servidor sem a conta da nuvem: o saldo deste aparelho não vale lá; o botão leva a Tijolos do app sem número.
  const semContaNoServidor = linhaDosTijolosSemConta(perm);
  let saldoPequeno = '';
  // Estimativa primeiro: com a linha "Tijolos: créditos do app" à vista (a primeira visita), a data e o selo "versão
  // de teste" descem um pouco, para a linha não ficar por cima do selo (css/inicio.css, [data-lugar-da-dica]).
  let lugarDaDica = false;
  if (perm.pagaTijolos && semContaNoServidor) {
    saldoPequeno = html`<a class="saldo-botao" href="#tijolos" data-saldo-sem-conta aria-label="Tijolos do app: entrar" title="${semContaNoServidor}">${icone('tijolos')}<span>Entrar</span></a>`;
  } else if (perm.pagaTijolos) {
    const comDica = explicarOSaldo();
    lugarDaDica = comDica && novidadeLigada('estimativaPrimeiro');
    saldoPequeno = html`<a class="saldo-botao${saldo === 0 ? ' saldo-zerado' : ''}" href="#tijolos" data-saldo-do-inicio="${saldo}" aria-label="${rotuloDoSaldo(saldo)}" title="Tijolos: créditos do app">${icone('tijolos')}<span data-saldo>${String(saldo)}</span>${saldo === 0 ? html`<span class="saldo-alerta" data-saldo-zerado aria-hidden="true">!</span>` : ''}${comDica ? html`<span class="saldo-dica" data-saldo-dica aria-hidden="true">Tijolos: créditos do app</span>` : ''}</a>`;
  }
  return {
    html: html`<div class="banco cab" data-banco${comObra ? cru(' data-com-obra') : ''}${lugarDaDica ? cru(' data-lugar-da-dica') : ''}>
      ${comObra ? '' : cru(DESENHO_DO_CABECALHO)}
      <div class="banco-linha">
        <div class="topo-marca banco-marca">${logo()}<span class="cab-nome">${NOME}</span></div>
        <div class="topo-lado saldo-lado">
          <span class="inicio-prumo" data-prumo-no-inicio${seloGuardado ? '' : cru(' hidden')}>${seloGuardado ? cru(seloGuardado) : ''}</span>
          ${saldoPequeno}
          <button class="botao-icone banco-icone" type="button" data-acao="ver-avisos" data-avisos="${quantosParaFazer}" aria-label="${textoDoSino(quantosParaFazer)}" title="Avisos">${icone('sino')}${quantosParaFazer ? html`<span class="banco-conta" data-avisos-quantos aria-hidden="true">${quantosParaFazer > 9 ? '9+' : String(quantosParaFazer)}</span>` : ''}</button>
          ${conta ? html`<a class="botao-icone banco-icone" href="#config" aria-label="Configurações" title="Configurações">${icone('chaveDeBoca')}</a>` : ''}
        </div>
      </div>
      <div class="cab-ola">
        <h1 class="banco-ola" data-ola>${saudacaoDe(conta)}</h1>
        <p class="cab-data"><span data-dia-de-hoje>${tempo.diaPorExtenso()}</span><button class="cab-teste" type="button" data-faixa-teste data-acao="ver-teste" aria-label="Versão de teste: o que quer dizer">${selo('teste')}</button></p>
      </div>
    </div>`,
    acoes: {
      // O selo "versão de teste": um toque diz onde ficam os dados (a linha que antes ficava no fim da tela).
      'ver-teste': () => aviso(auth.linhaDeOndeFicamAsObras() || 'Versão de teste do app.', { tipo: 'info' }),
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
  marcarAvisos(n);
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
      ? botao({ rotulo: 'Ver planos', href: '#tijolos-planos', icone: 'tijolos', largo: true })
      : botao({ rotulo: 'Renovar o plano', acao: 'renovar-plano', icone: 'tijolos', largo: true, dados: { plano: fim.plano, periodo: situacao.periodo || 'mensal' } }),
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

// ───────────────────────── "Sua obra agora" ─────────────────────────

const FUNCOES = new Map(todasAsFuncoes().map((f) => [f.id, f]));
const GRUPOS_POR_CHAVE = new Map(GRUPOS.map((g) => [g.chave, g]));
const destinoDe = (id, c) => (FUNCOES.has(id) ? destinoDaFuncao(FUNCOES.get(id), c) : null);

/**
 * O que o cartão da obra atual precisa (pedido do dono, 12/12/2026: "o cartão mínimo, uma informação pequena e o
 * andamento"): o andamento do cronograma, pesado pelo orçado de cada etapa (js/nucleo/painel.js). O gasto fica em
 * Dinheiro, os pedidos em Material e a equipe dentro da obra. Só para quem abre o cronograma ou as etapas.
 */
async function dadosDoPainel(c) {
  const ctxDaObra = c.daObra;
  const obra = c.atual.obra;
  // A estimativa (js/nucleo/fase.js) não tem andamento: a obra ainda não começou.
  if (!ctxDaObra || obra.situacao === 'fechada' || emEstimativa(obra)) return { painel: painelDaObra({ obra, hoje: tempo.diaLocal() }), destinos: {} };
  const destinos = { andamento: destinoDe('cronograma', c) || destinoDe('etapas', c) };
  const daObra = (colecao) => dados.listar(colecao, { obra: obra.id });
  const [etapas, locais, itens, contexto] = destinos.andamento
    ? await Promise.all([daObra('etapas'), daObra('locais'), daObra('itens'), bases.contextoDaObra(obra).catch(() => null)])
    : [[], [], [], null];
  const painel = painelDaObra({ obra, hoje: tempo.diaLocal(), etapas, locais, itens, contexto });
  return { painel, destinos };
}

/**
 * O anel do andamento da obra (pedido do dono, 12/12/2026). Em 0% não há arco nenhum (antes, a ponta redonda de um arco
 * de tamanho zero desenhava um ponto sozinho). Nos valores pequenos a ponta é reta: a ponta redonda faria de 1% uma
 * bolinha maior que o próprio arco. O desenho é SVG com atributos (a página não aceita style="" escrito no HTML).
 */
export function anelDoAndamento(percentual) {
  const v = Math.max(0, Math.min(100, Math.round(Number(percentual) || 0)));
  const volta = 2 * Math.PI * 20;
  const cheio = ((v / 100) * volta).toFixed(2);
  const ponta = v >= 6 ? 'round' : 'butt';
  const arco = v > 0 ? html`<circle class="painel-anel-cheio" cx="24" cy="24" r="20" stroke-linecap="${ponta}" stroke-dasharray="${cheio} ${volta.toFixed(2)}" transform="rotate(-90 24 24)"/>` : '';
  return html`<span class="painel-anel" data-anel-da-obra="${v}" role="img" aria-label="A obra está ${v}% pronta">
    <svg viewBox="0 0 48 48" width="64" height="64" aria-hidden="true" focusable="false"><circle class="painel-anel-fundo" cx="24" cy="24" r="20"/>${arco}</svg>
  </span>`;
}

/** A linha do cartão da estimativa: o que ela já tem para ver (a planta só entra no tipo de obra que tem planta). */
function textoDaEstimativaPronta(obra) {
  const tipo = (obra && ((obra.parametros && obra.parametros.tipo) || obra.tipo)) || '';
  return plantaSeAplica(tipo).aplica ? TEXTOS_DO_INICIO_NA_ESTIMATIVA.pronta : TEXTOS_DO_INICIO_NA_ESTIMATIVA.prontaSemPlanta;
}

/**
 * O cartão da obra atual, mínimo (pedido do dono, 12/12/2026: "uma informação pequena e o andamento"): o nome, a linha
 * pequena do tipo e do tamanho, "Agora: <etapa>" e, à direita, o anel do andamento com o percentual no meio. O cartão
 * inteiro é um toque só: abre a obra. O gasto fica em Dinheiro, os pedidos em Material e a equipe dentro da obra; a
 * foto da obra fica na tela de Fotos. "Trocar" (pequeno, só o ícone) só com duas obras ou mais, ou com a obra fechada.
 * Estimativa primeiro (js/nucleo/fase.js): a obra que ainda é só estimativa mostra a etiqueta "estimativa" e a linha
 * "Estimativa pronta: preço, planta e prazo"; sem "Agora:" e sem o anel (não há andamento antes de "Iniciar a obra").
 */
function htmlDoPainel(c, { painel, destinos }) {
  const obra = c.atual.obra;
  const p = painel;
  const fechada = !p || p.obra.fechada;
  const estimativa = !fechada && emEstimativa(obra);
  const selos = [obra.exemplo ? selo('exemplo', 'obra de exemplo') : '', fechada ? etiqueta('fechada') : '', estimativa ? html`<span data-etiqueta-da-estimativa>${etiqueta('estimativa')}</span>` : ''].filter(Boolean);
  const trocar = fechada || c.todas.length > 1
    ? html`<button class="botao-icone painel-trocar" type="button" data-acao="trocar-obra" aria-label="Trocar de obra" title="Trocar de obra">${icone('trocar')}</button>`
    : '';
  // A estimativa diz o mesmo que a linha dela na lista: sem repetir o tipo quando o nome já é o tipo, e com o dia.
  // A obra que nasceu estimativa e já foi iniciada diz o dia em que começou (ao lado de uma estimativa, cada uma diz o que é).
  const sub = estimativa ? subDaEstimativa(obra) : ((!fechada && subDaObraIniciada(obra)) || tipoETamanho(obra));
  const a = !fechada && !estimativa && destinos.andamento && p ? p.andamento : null;
  const comNumero = Boolean(a) && a.percentual !== null;
  const pronta = estimativa ? textoDaEstimativaPronta(obra) : '';
  let agora = '';
  if (a) agora = comNumero ? (a.percentual >= 100 ? 'Obra concluída' : (a.etapa ? `Agora: ${a.etapa}` : '')) : a.texto;
  const falado = [`Abrir a ${estimativa ? 'estimativa' : 'obra'} ${obra.nome || 'sem nome'}`, sub, a ? `Andamento: ${a.texto}` : '', pronta].filter(Boolean).join('. ');
  return html`<section class="painel painel-minimo${trocar ? ' painel-com-trocar' : ''}" data-obra-atual="${obra.id}" data-painel-da-obra${fechada ? cru(' data-fechada') : ''}${estimativa ? cru(' data-em-estimativa') : ''} aria-label="${estimativa ? 'Sua estimativa' : 'Sua obra agora'}">
    <a class="painel-link" href="#obra-${obra.id}" data-abrir-obra aria-label="${falado}">
      <span class="painel-texto">
        ${selos.length ? html`<span class="selos painel-selos">${selos}</span>` : ''}
        <span class="painel-nome" data-nome-da-obra-atual>${obra.nome || 'Obra sem nome'}</span>
        ${sub ? html`<span class="painel-tipo" data-tipo-da-obra>${sub}</span>` : ''}
        ${agora ? html`<span class="painel-agora" data-etapa-de-agora>${agora}</span>` : ''}
        ${pronta ? html`<span class="painel-agora" data-estimativa-pronta>${pronta}</span>` : ''}
        ${fechada ? html`<span class="painel-fechada" data-painel-fechada>Esta obra está fechada (no arquivo).</span>` : ''}
      </span>
      ${comNumero ? html`<span class="painel-andamento" data-indicador="andamento">${anelDoAndamento(a.percentual)}<span class="painel-valor" aria-hidden="true">${a.percentual}%</span></span>` : ''}
    </a>
    ${trocar}
  </section>`;
}

/**
 * Os 5 atalhos da tela inicial (decisão do dono, 12/12/2026), numa linha: Obra (o Resumo da obra atual), Material,
 * Dinheiro, Projetos e Mais (todas as funções). O grupo que o papel não abre dá lugar ao melhor que ele abre (Equipe,
 * Fotos, Papéis), nunca a um buraco. Sem obra, os que pedem obra levam a "Começar minha obra" (com a etiqueta pequena
 * "precisa de obra" no nome falado), e Mais leva às funções de sempre.
 * Estimativa primeiro: com a obra atual ainda em estimativa, o primeiro atalho chama "Estimativa" (abre a tela
 * Estimativa); sem obra, os que pedem obra levam ao mesmo começo, com o nome dele (`comecar`: "Fazer a estimativa").
 * @param {{chave: string, nome: string, icone: string}[]} grupos os grupos que a pessoa abre agora (gruposVisiveis)
 * @param {{obraId?: string|null, semObra?: boolean, estimativa?: boolean, comecar?: string}} o
 */
function atalhosDoInicio(grupos, { obraId = null, semObra = false, estimativa = false, comecar = '' } = {}) {
  const visiveis = new Map(grupos.map((g) => [g.chave, g]));
  const reserva = ['equipe', 'fotos', 'papeis'].filter((k) => visiveis.has(k));
  const usados = new Set();
  const grupoOuReserva = (chave) => {
    if (semObra || visiveis.has(chave)) return GRUPOS_POR_CHAVE.get(chave);
    const outra = reserva.find((k) => !usados.has(k));
    return outra ? GRUPOS_POR_CHAVE.get(outra) : null;
  };
  const itens = [];
  itens.push({ id: 'obra', nome: estimativa ? 'Estimativa' : 'Obra', icone: estimativa ? 'calculadora' : 'placaDeObra', href: obraId ? `#obra-${obraId}` : null });
  for (const chave of ['material', 'dinheiro', 'projetos']) {
    const g = grupoOuReserva(chave);
    if (!g || usados.has(g.chave)) continue;
    usados.add(g.chave);
    itens.push({ id: g.chave, nome: g.nome, icone: g.icone, href: semObra ? null : `#grupo-${g.chave}`, grupo: g.chave });
  }
  itens.push({ id: 'mais', nome: 'Mais', icone: 'pontos', href: '#funcoes' });
  return html`<nav class="atalhos-do-inicio" aria-label="Atalhos" data-atalhos="${itens.length}">
    ${itens.map((i) => {
    const desenho = html`<span class="icone-da-grade-desenho azulejo g-${familiaDoIcone(i.icone)}">${icone(i.icone)}</span><span class="icone-da-grade-nome">${i.nome}</span>`;
    if (i.href) return html`<a class="icone-da-grade atalho-do-inicio" href="${i.href}" data-atalho="${i.id}">${desenho}</a>`;
    return html`<button class="icone-da-grade atalho-do-inicio" type="button" data-acao="simples-comecar" data-atalho="${i.id}" data-precisa-de-obra aria-label="${comecar ? `${i.nome}: comece pela estimativa. ${comecar}` : `${i.nome}: precisa de obra. Começar minha obra`}">${desenho}</button>`;
  })}
  </nav>`;
}

// ───────────────────────── "Para hoje" ─────────────────────────

/**
 * O que falta no "Para hoje" da obra atual, além dos cartões de hoje (fechamento, material do mês e lembretes): a
 * semana fechada com pendência, a revisão esperando a aprovação e o pedido esperando cotação. Só para quem pode agir.
 */
async function linhasParaHoje(c) {
  const ctxDaObra = c.daObra;
  if (!ctxDaObra || !ctxDaObra.obra || ctxDaObra.obra.situacao === 'fechada') return [];
  // A estimativa (js/nucleo/fase.js) não tem o que fazer hoje: ponto, semana, revisão e cotação são da obra iniciada.
  if (emEstimativa(ctxDaObra.obra)) return [];
  const obra = ctxDaObra.obra;
  const daObra = (colecao) => dados.listar(colecao, { obra: obra.id });
  // Só o papel decide se o lembrete aparece (achado da conferência do Painel da obra): fechar a semana e mandar a
  // cotação custam Tijolos do app, e a porta (permissoes.fazerComCusto) cobra na hora do gasto. Sem saldo, ou antes da
  // primeira compra, a pessoa continua podendo abrir a lista e resolver (o mesmo valeNoPapel de compras/comum.js).
  const valeNoPapel = (acao) => {
    const d = ctxDaObra.permissao(acao);
    return Boolean(d) && (d.ok || d.motivo === 'tijolos' || d.motivo === 'primeira-compra');
  };
  const podeFechar = valeNoPapel('fecharSemana') && destinoDe('fechamento', c);
  const podeAprovar = valeNoPapel('aprovarRevisao') && destinoDe('revisoes', c);
  const podeCotar = valeNoPapel('enviarCotacao') && destinoDe('compras', c);
  // O ponto de quem trabalha (ligado a uma pessoa da equipe): "Bater o ponto" até a saída do dia.
  const euNaEquipe = ctxDaObra.atuante && ctxDaObra.atuante.membro ? ctxDaObra.atuante.membro.equipe : null;
  const podePonto = euNaEquipe && ctxDaObra.pode('marcarPresencaPropria') ? destinoDe('ponto', c) : null;
  const [fechamentos, revisoes, pedidos, pessoaDoPonto, pontos] = await Promise.all([
    podeFechar ? daObra('fechamentos') : [],
    podeAprovar ? daObra('revisoes') : [],
    podeCotar ? daObra('pedidos') : [],
    podePonto ? dados.ler('equipe', euNaEquipe).catch(() => null) : null,
    podePonto ? dados.listar('pontos', { obra: obra.id, onde: (p) => p.pessoa === euNaEquipe }) : [],
  ]);
  const linhas = [];
  if (podePonto && pessoaDoPonto && !pessoaDoPonto.removido && pessoaDoPonto.situacao !== 'removido' && pessoaDoPonto.registrado !== true) {
    const r = resumoDoDia(pontos, euNaEquipe, tempo.diaLocal());
    if (!r.entrada || r.aberto) {
      linhas.push({ titulo: r.aberto ? `Bater o ponto: Saí (chegou ${r.entrada.hora})` : 'Bater o ponto: Cheguei', sub: obra.nome || 'Obra', icone: 'pinoRelogio', href: podePonto.href, dados: { paraHoje: 'ponto' } });
    }
  }
  const ultima = fechamentos.filter((f) => !f.removido).sort((a, b) => (Number(b.semana) || 0) - (Number(a.semana) || 0))[0];
  const pendencias = ultima && Array.isArray(ultima.pendencias) ? ultima.pendencias.length : 0;
  if (pendencias) {
    const qual = Number(ultima.semana) > 0 ? `A semana ${Number(ultima.semana)}` : 'A última semana';
    const quantas = pendencias === 1 ? '1 pendência' : `${pendencias} pendências`;
    linhas.push({ titulo: `${qual} fechou com ${quantas}`, sub: obra.nome || 'Obra', icone: 'folhinha', href: podeFechar.href, dados: { paraHoje: 'semana' } });
  }
  const publicadas = revisoes.filter((r) => !r.removido && r.situacao === 'publicada').length;
  if (publicadas) {
    linhas.push({ titulo: publicadas === 1 ? 'Revisão esperando a sua aprovação' : `${publicadas} revisões esperando a sua aprovação`, sub: obra.nome || 'Obra', icone: 'carimbo', href: podeAprovar.href, dados: { paraHoje: 'revisao' } });
  }
  const semCotacao = pedidos.filter((p) => !p.removido && p.situacao === 'pedido' && SITUACOES_EM_ABERTO.includes(p.situacao)).length;
  if (semCotacao) {
    linhas.push({ titulo: semCotacao === 1 ? 'Pedido esperando cotação' : `${semCotacao} pedidos esperando cotação`, sub: obra.nome || 'Obra', icone: 'caminhao', href: podeCotar.href, dados: { paraHoje: 'cotacao' } });
  }
  return linhas;
}

/** Uma linha do "Para hoje": o azulejo com o símbolo da função que ela abre (na cor do grupo), o título e a seta. */
function linhaParaHoje(l) {
  const dadosDaLinha = l.dados && l.dados.paraHoje ? html` data-para-hoje="${l.dados.paraHoje}"` : '';
  return html`<a class="hoje-linha" href="${l.href}"${dadosDaLinha}>
    <span class="azulejo hoje-azulejo g-${familiaDoIcone(l.icone)}">${icone(l.icone)}</span>
    <span class="hoje-texto"><span class="hoje-titulo">${l.titulo}</span>${l.sub ? html`<span class="hoje-sub">${l.sub}</span>` : ''}</span>
    ${icone('avancar', 'hoje-seta')}
  </a>`;
}

/** "Para hoje": até 3 e "Ver tudo" quando há mais. Os cartões de hoje primeiro, depois as linhas (num cartão só). */
function blocoParaHoje(cartoes, linhas, { todos = false, naTela = PARA_FAZER_NA_TELA } = {}) {
  const total = cartoes.length + linhas.length;
  if (!total) return '';
  const aMais = todos ? 0 : total - naTela;
  const escondido = (i) => (todos || i < naTela ? '' : html` data-a-mais hidden`);
  return html`<div class="para-hoje" data-para-fazer="${total}">${secao('Para hoje', html`<div class="pilha-p">
    ${cartoes.map((c, i) => html`<div data-para-hoje-item${escondido(i)}>${c}</div>`)}
    ${linhas.length ? html`<ul class="hoje-lista">${linhas.map((l, j) => html`<li data-para-hoje-item${escondido(cartoes.length + j)}>${linhaParaHoje(l)}</li>`)}</ul>` : ''}
    ${aMais > 0 ? botao({ rotulo: `Ver tudo (${total})`, acao: 'ver-tudo', tipo: 'texto', largo: true }) : ''}
  </div>`)}</div>`;
}

// ───────────────────────── tela inicial ─────────────────────────

// ── Modo servidor (junção do MVP, etapa C). Sem servidor nada disto aparece e nenhum pedido sai. ──

// O último selo do Prumo desenhado nesta visita (HTML feito por js/telas/prumo.js, seloDoPrumo).
let seloDoPrumoNaVisita = '';

/**
 * O selo do Prumo no cabeçalho, perto do saldo (pedidos do Prumo, seção 10): só no modo servidor, com a conta da
 * nuvem e o Prumo ligado no servidor, e só com prumo calculado. Não segura a tela: chega quando meuPrumo() responder.
 */
async function porOSeloDoPrumo() {
  try {
    if (!auth.modoServidor() || !auth.entrouNoServidor()) {
      seloDoPrumoNaVisita = '';
      return;
    }
    const servico = await import('../servicos/prumo.js');
    if (!(await servico.prumoNoApp())) {
      seloDoPrumoNaVisita = '';
    } else {
      const [{ seloDoPrumo }, p] = await Promise.all([import('./prumo.js'), servico.meuPrumo()]);
      const r = p && p.erro && p.ultimo ? p.ultimo : p;
      seloDoPrumoNaVisita = seloDoPrumo(r).toString().trim();
    }
    const lugar = typeof document !== 'undefined' ? document.querySelector('#topo [data-prumo-no-inicio]') : null;
    if (!lugar) return;
    lugar.innerHTML = seloDoPrumoNaVisita;
    lugar.hidden = !seloDoPrumoNaVisita;
  } catch (erro) {
    console.warn('O selo do Prumo não apareceu agora:', erro && erro.message ? erro.message : erro);
  }
}

// O cartão "Guardar na nuvem" ficou na tela nesta visita (aparece uma vez a cada 7 dias e fica até "Agora não").
let cartaoDaNuvemNaVisita = false;

/**
 * O cartão discreto "Guardar na nuvem" (seção 6.3 de docs/servidor-api.md): modo servidor, sem a conta da nuvem, com
 * uma obra neste aparelho; "Guardar na nuvem" abre a folha do número (com "Agora não"), "Agora não" some na visita.
 */
async function porOCartaoDaNuvem(ctx) {
  try {
    if (!auth.mostrarGuardarNaNuvem()) {
      cartaoDaNuvemNaVisita = false;
      return;
    }
    if (!cartaoDaNuvemNaVisita) {
      if (!(await auth.cartaoDaNuvemNoInicio())) return;
      cartaoDaNuvemNaVisita = true;
      auth.marcarCartaoDaNuvemVisto();
    }
    const lugar = ctx.raiz && ctx.raiz.isConnected ? ctx.raiz.querySelector('[data-nuvem-no-inicio]') : null;
    if (!lugar) return;
    lugar.innerHTML = html`<div class="pilha-p" data-cartao-da-nuvem>${nota({ tipo: 'info', texto: auth.CARTAO_DA_NUVEM.texto })}<div class="acoes">${botao({ rotulo: auth.CARTAO_DA_NUVEM.sim, acao: 'nuvem-guardar', tipo: 'secundario', icone: 'nuvemComSeta' })}${botao({ rotulo: auth.CARTAO_DA_NUVEM.nao, acao: 'nuvem-agora-nao', tipo: 'texto' })}</div></div>`.toString();
    lugar.hidden = false;
  } catch (erro) {
    console.warn('O cartão da nuvem não apareceu agora:', erro && erro.message ? erro.message : erro);
  }
}

/**
 * Os lembretes curtos da tela inicial (js/telas/inicio/lembretes.js): a cópia da obra, o pedido da Loja do app que
 * mudou e os Tijolos do app do mês que acabam logo. Fora do "ver como" (são da pessoa, não da obra).
 */
async function lembretesDoInicio(ctx, c) {
  if (!ctx.conta || ctx.verComo) return '';
  try {
    const hoje = tempo.diaLocal();
    const copia = cartaoDaCopia(diasSemCopia(c, backup.ultimoBackup(), hoje));
    const pedidos = parteLigada('loja') ? linhasDosPedidos(pedidosQueMudaram(servicoDaLoja.pedidosDoCliente(ctx.conta.id)), NOMES_DAS_SITUACOES) : '';
    const pagaTijolos = Boolean(c.foraDaObra && c.foraDaObra.pagaTijolos);
    const tijolos = pagaTijolos ? linhaDosTijolosVencendo(tijolosVencendo((await saldoSeparadoDe(ctx.conta.id)).lotes, hoje)) : '';
    if (!copia && !pedidos && !tijolos) return '';
    return html`<div class="pilha-p inicio-lembretes" data-lembretes>${copia}${pedidos}${tijolos}</div>`;
  } catch (erro) {
    console.warn('Os lembretes da tela inicial não vieram agora:', erro && erro.message ? erro.message : erro);
    return '';
  }
}

// "Pronto para usar sem internet" apareceu nesta visita: a linha fica até "Entendi" ou até sair do app; já está
// marcada como vista neste aparelho (chave local), então não volta em outra abertura.
let semInternetNaVisita = false;

/** "Pronto para usar sem internet", uma vez por aparelho: chega depois da tela (a conferência da cópia leva um instante). */
async function porOProntoSemInternet(ctx) {
  try {
    if (!semInternetNaVisita) {
      if (!falaDoSemInternet()) return;
      const e = await estadoSemInternet();
      if (!e.pronto || !falaDoSemInternet()) return;
      // Visto ao aparecer: a linha não volta numa próxima abertura, mesmo sem o "Entendi".
      semInternetVisto();
      semInternetNaVisita = true;
    }
    const lugar = ctx.raiz && ctx.raiz.isConnected ? ctx.raiz.querySelector('[data-sem-internet-no-inicio]') : null;
    if (!lugar) return;
    lugar.innerHTML = linhaSemInternet().toString();
    lugar.hidden = false;
  } catch {
    /* sem a conferência agora: a linha fica para a próxima abertura */
  }
}

/** "Entendi": a linha sai agora e não volta. */
function fecharSemInternet(ctx) {
  semInternetVisto();
  semInternetNaVisita = false;
  const lugar = ctx.raiz.querySelector('[data-sem-internet-no-inicio]');
  if (lugar) {
    lugar.hidden = true;
    lugar.textContent = '';
  }
}

// ───────────────────────── primeira tela simples (sem obra) ─────────────────────────

// Pedido do parceiro (12/12/2026): quem ainda não tem obra (a de exemplo não conta) vê uma tela limpa, com uma ação
// grande ("Começar minha obra") e duas portas ("Quanto custa?" e "Medir com a foto"). "Ver tudo" mostra a tela inicial
// inteira de sempre, nesta visita. Com a primeira obra, a tela inicial volta a ser a de sempre.
let verTudoNaVisita = false;
// "Quanto custa?" abre a tela inteira com a calculadora no alto e o cursor nela.
let focarCalculadoraDepois = false;
// "Começar minha obra": a calculadora no caminho de criar (o passo, o custo e "Voltar"), nesta visita.
let modoCriarNaVisita = false;
// "Ver todas as funções": a tela inteira rola até a grade.
let rolarParaAGradeDepois = false;
/** Com a tela inicial aberta, o pedido da barra refaz a tela (fora dela, a barra leva para a tela inicial). */
function ouvirPedidosDaBarra(ctx) {
  const ouvir = () => {
    if (ctx.raiz && ctx.raiz.isConnected) ctx.atualizar();
  };
  window.addEventListener('inicio-pedido', ouvir);
  ctx.aoSair(() => window.removeEventListener('inicio-pedido', ouvir));
}

/** O caminho "Começar minha obra": só o passo e a calculadora (a tela não mostra mais nada). */
function renderModoCriar(ctx, { modelos, entrada, lazer, custo, rodapeDeTeste, textos = TEXTOS_DE_COMECAR, paraCliente = false }) {
  ctx.mostrar(html`<div class="pilha inicio-banco inicio-criar" data-inicio data-com-calculadora data-inicio-criar>
    ${htmlDoModoCriar(custo, textos)}
    ${htmlDaCalculadora(entrada, modelos, lazer, { paraCliente })}
    ${rodapeDeTeste}
  </div>`);
  ligarCalculadora(ctx, { modelos, entrada, lazer });
  const passo = ctx.raiz.querySelector('[data-criar-passo]');
  const texto = ctx.raiz.querySelector('[data-criar-texto]');
  const resultado = ctx.raiz.querySelector('[data-calc-resultado]');
  // Com a conta na tela (o "Criar a obra" do resultado), o passo 2: conferir e criar.
  const marcarPasso = () => {
    const pronto = Boolean(resultado && resultado.querySelector('[data-acao=calc-criar]'));
    if (passo) passo.textContent = pronto ? textos.passo2 : textos.passo1;
    if (texto) texto.textContent = pronto ? textos.texto2 : textos.texto1;
  };
  if (resultado && typeof MutationObserver === 'function') {
    const vigia = new MutationObserver(marcarPasso);
    vigia.observe(resultado, { childList: true, subtree: true });
    ctx.aoSair(() => vigia.disconnect());
  }
  marcarPasso();
  ouvirPedidosDaBarra(ctx);
  requestAnimationFrame(() => {
    const calc = ctx.raiz.querySelector('[data-calculadora]');
    const campo = calc && (calc.querySelector('input[data-calc-valor]') || calc.querySelector('input, select, button'));
    if (campo) campo.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  });
  ctx.acoes({
    ...acoesComuns(ctx),
    'criar-voltar': () => {
      modoCriarNaVisita = false;
      verTudoNaVisita = false;
      ctx.atualizar();
    },
  });
}

export { temObraDeVerdade };

/**
 * Quanto custa criar a obra, pelas regras dos Tijolos do app (permissoes.contexto fora de obra, ação 'estimativa'): a
 * linha que aparece antes de começar ("Criar a obra usa 20 Tijolos — você tem 50"). '' quando não custa, quando a
 * pessoa não paga os Tijolos ou quando o saldo deste aparelho não vale (modo servidor sem a conta).
 * Estimativa primeiro: com `o.paraEstimativa`, a linha fala da estimativa ("A estimativa usa 20 Tijolos — você tem 50");
 * com `o.paraCliente` também, do orçamento. O custo é o mesmo de sempre (a ação 'estimativa').
 * @param {object} foraDaObra
 * @param {{paraEstimativa?: boolean, paraCliente?: boolean}} [o]
 */
export function linhaDoCustoDeCriar(foraDaObra, o = {}) {
  if (!foraDaObra || !foraDaObra.pagaTijolos || foraDaObra.semContaNoServidor) return '';
  const d = typeof foraDaObra.detalhe === 'function' ? foraDaObra.detalhe('estimativa') : null;
  if (!d || (d.motivo && d.motivo !== 'tijolos')) return '';
  const oQue = o && o.paraEstimativa ? (o.paraCliente ? 'O orçamento' : 'A estimativa') : '';
  if (d.usoDoPlano) return oQue ? `${oQue} está no seu plano` : 'Criar a obra está incluído no seu plano';
  const custo = Math.max(0, Math.round(Number(d.custo) || 0));
  if (!custo) return '';
  const saldo = Math.max(0, Math.round(Number(d.saldo) || 0));
  const palavra = (n) => (n === 1 ? 'Tijolo' : 'Tijolos');
  return `${oQue || 'Criar a obra'} usa ${custo} ${palavra(custo)} — você tem ${saldo}`;
}

/**
 * Os textos do começo (a tela simples sem obra e o caminho de criar). Os de sempre: a obra nasce iniciada.
 * `linhaSempre`: a linha fica mesmo quando a linha do custo aparece (na estimativa, ela diz o que a pessoa vai ver).
 */
const TEXTOS_DE_COMECAR = Object.freeze({
  titulo: 'Sua obra começa aqui',
  linha: 'O tipo e o tamanho, conferir e criar.',
  linhaSempre: false,
  botao: 'Começar minha obra',
  icone: 'placaDeObra',
  criar: 'Começar minha obra',
  passo1: 'Passo 1 de 2 · O tipo e o tamanho',
  passo2: 'Passo 2 de 2 · Conferir e criar',
  texto1: 'Escolha o tipo e as medidas e toque em Calcular. Depois, confira e crie.',
  texto2: 'Confira o preço e toque em "Criar a obra".',
});

/**
 * Estimativa primeiro (pedido do dono, 12/2026; js/nucleo/fase.js): os textos da tela inicial quando o que nasce é uma
 * estimativa (perfil.nasceComoEstimativa). `leigo`: "Pra mim"; `cliente`: "Pra um cliente" (o prestador faz o orçamento
 * e manda). `pronta`: a linha do cartão da estimativa atual. `outra` e `novoOrcamento`: o botão abaixo do cartão.
 */
export const TEXTOS_DO_INICIO_NA_ESTIMATIVA = Object.freeze({
  leigo: Object.freeze({
    titulo: 'Quanto custa a sua obra?',
    linha: 'Veja o preço, a planta e o prazo. A obra só começa quando você quiser.',
    linhaSempre: true,
    botao: 'Fazer a estimativa',
    icone: 'calculadora',
    criar: 'Fazer a estimativa',
    passo1: 'Passo 1 de 2 · O tipo e o tamanho',
    passo2: 'Passo 2 de 2 · Ver o preço',
    texto1: 'Escolha o tipo e as medidas e toque em Calcular.',
    texto2: 'Veja o preço. Depois abra a planta ou a estimativa completa.',
  }),
  cliente: Object.freeze({
    titulo: 'Orçamento para o cliente',
    linha: 'Faça a conta, veja a planta e mande.',
    linhaSempre: true,
    botao: 'Novo orçamento',
    icone: 'mais',
    criar: 'Novo orçamento',
    passo1: 'Passo 1 de 2 · O tipo e o tamanho',
    passo2: 'Passo 2 de 2 · Ver o preço',
    texto1: 'Escolha o tipo e as medidas e toque em Calcular.',
    texto2: 'Veja o preço. Depois mande para o cliente ou abra a planta.',
  }),
  pronta: 'Estimativa pronta: preço, planta e prazo',
  prontaSemPlanta: 'Estimativa pronta: preço, prazo e lista',
  outra: 'Fazer outra estimativa',
  novoOrcamento: 'Novo orçamento',
  estimativas: 'Estimativas',
  nova: 'Nova estimativa',
  minhasEstimativas: 'Minhas estimativas',
  meusOrcamentos: 'Meus orçamentos',
});

/** Os textos do começo que valem agora: os da estimativa (leigo ou cliente) ou os de sempre. */
function textosDeComecar({ paraEstimativa = false, paraCliente = false } = {}) {
  if (!paraEstimativa) return TEXTOS_DE_COMECAR;
  return paraCliente ? TEXTOS_DO_INICIO_NA_ESTIMATIVA.cliente : TEXTOS_DO_INICIO_NA_ESTIMATIVA.leigo;
}

function htmlDoInicioSimples(rodapeDeTeste, { custo = '', exemplo = null, ferramentas = '', atalhos = '', termos = '', textos = TEXTOS_DE_COMECAR } = {}) {
  // A tela inicial única (pedido do dono, 12/12/2026), sem obra: o cartão "Sua obra começa aqui" com "Começar minha
  // obra", as contas rápidas (o preço e a planta na hora) e os 5 atalhos, numa tela só. A obra de exemplo, quando
  // carregada, numa linha.
  const cartaoDoExemplo = exemplo ? html`<a class="simples-exemplo" href="#obra-${exemplo.id}" data-simples="exemplo">
      <span class="azulejo g-${familiaDoIcone('casa')} simples-exemplo-icone">${icone('casa')}</span>
      <span class="simples-exemplo-texto"><strong>Obra de exemplo</strong><span>${exemplo.nome || 'Casa de exemplo'}</span></span>
      <span class="simples-exemplo-abrir">Abrir${icone('avancar')}</span>
    </a>` : '';
  return html`<div class="pilha inicio-simples inicio-unico" data-inicio data-inicio-simples>
    ${termos}
    <section class="simples-heroi" data-simples-heroi aria-labelledby="simples-heroi-titulo">
      <div class="simples-heroi-texto">
        <h2 id="simples-heroi-titulo">${textos.titulo}</h2>
        ${textos.linhaSempre ? html`<p data-simples-linha>${textos.linha}</p>` : ''}
        ${custo ? html`<p class="simples-custo" data-custo-de-criar>${icone('tijolos')}<span>${custo}</span></p>` : (textos.linhaSempre ? '' : html`<p>${textos.linha}</p>`)}
      </div>
      <button class="botao botao-primario simples-comecar" type="button" data-acao="simples-comecar" data-simples="comecar" data-principal>${icone(textos.icone)}<span>${textos.botao}</span></button>
    </section>
    ${cartaoDoExemplo}
    ${ferramentas}
    ${atalhos}
    ${rodapeDeTeste}
  </div>`;
}

/**
 * O alto da calculadora no caminho "Começar minha obra": o passo (1 de 2: o tipo e o tamanho; 2 de 2: conferir e
 * criar), o custo em Tijolos do app antes de começar e "Voltar" para a tela simples.
 */
function htmlDoModoCriar(custo, textos = TEXTOS_DE_COMECAR) {
  return html`<section class="criar-passos" data-modo-criar aria-labelledby="criar-titulo">
    <p class="criar-passo" data-criar-passo>${textos.passo1}</p>
    <h2 class="criar-titulo" id="criar-titulo" tabindex="-1">${textos.criar}</h2>
    <p class="criar-texto" data-criar-texto>${textos.texto1}</p>
    ${custo ? html`<p class="simples-custo" data-custo-de-criar>${icone('tijolos')}<span>${custo}</span></p>` : ''}
    ${botao({ rotulo: 'Voltar', acao: 'criar-voltar', tipo: 'texto', icone: 'voltar' })}
  </section>`;
}

// ───────────────────────── Avisos (a aba de baixo) ─────────────────────────

/** As ações dos lembretes (a cópia da obra), na tela inicial e em Avisos. */
function acoesDosLembretes(ctx) {
  return {
    'lembrete-copia-guardar': async () => {
      const { fluxoExportar } = await import('../config.js');
      await fluxoExportar();
      if (backup.ultimoBackup()) ctx.atualizar();
    },
    'lembrete-copia-depois': () => {
      adiarCopia();
      const cartaoDaCopia = ctx.raiz.querySelector('[data-lembrete-copia]');
      if (cartaoDaCopia) cartaoDaCopia.remove();
    },
  };
}

/** "Avisos": o "Para hoje" inteiro (das obras que a pessoa toca) e os lembretes curtos, num lugar só. */
async function renderAvisos(ctx) {
  ctx.observar(['obras', 'membros', 'controle', 'fechamentos', 'fiscal']);
  const c = await contextoDosGrupos();
  const [cartoes, linhas] = await Promise.all([
    cartoesParaFazer(ctx, [...c.minhas, ...c.trabalho.map((t) => t.obra)]),
    linhasParaHoje(c),
  ]);
  const lembretes = await lembretesDoInicio(ctx, c);
  marcarSino(cartoes.length + linhas.length);
  const bloco = blocoParaHoje(cartoes, linhas, { todos: true });
  // A "Dica do dia" (js/telas/inicio/dica.js) saiu da tela inicial (a tela única, sem rolar) e mora aqui, pela fase da
  // obra atual (0% é a primeira semana).
  let dica = '';
  // Na estimativa não há dica: as dicas são do dia a dia da obra, e a obra ainda não começou.
  if (c.atual && novidadeLigada('dica') && !emEstimativa(c.atual.obra)) {
    const doPainel = await dadosDoPainel(c).catch(() => null);
    const andamento = doPainel && doPainel.painel && doPainel.painel.andamento ? doPainel.painel.andamento.percentual : null;
    dica = await dicaDoDia(faseDaObra(andamento));
  }
  if (!bloco && !lembretes && !dica) {
    // A aba Avisos é raiz: sem "Voltar para o início" (a aba Início está embaixo); o desenho do sino no lugar do cartão
    // vazio (revisão 3, achado 25).
    ctx.mostrar(html`<div class="pilha" data-avisos-vazio>${vazio({
      icone: 'sino',
      titulo: 'Nada para fazer agora',
      texto: 'Quando a obra pedir alguma coisa, o aviso aparece aqui.',
      semAcao: true,
    })}</div>`);
    return;
  }
  ctx.mostrar(html`<div class="pilha" data-avisos>${dica}${bloco}${lembretes}</div>`);
  ctx.acoes({ ...acoesDosLembretes(ctx), ...acoesDaDica(ctx) });
}

async function render(ctx) {
  // "Para hoje" (seção 7.1): fechamento da semana, material do mês e lembretes de documentação, calculados ao abrir.
  ctx.observar(['obras', 'membros', 'controle', 'fechamentos', 'fiscal']);
  // Tudo lido em paralelo, antes de desenhar: a tela aparece de uma vez, sem pular.
  const [c, cartaoDoPlano, modelos, lazer, , , paraEstimativa] = await Promise.all([
    contextoDosGrupos(), avisoDoPlano(), bases.modelos().catch(() => []), bases.lazerOuNada(), Promise.resolve().then(() => ia.estado()).catch(() => null),
    auth.prepararServidor().catch(() => ''),
    // Estimativa primeiro (js/nucleo/fase.js): o que nasce pela calculadora é uma estimativa; os textos do começo mudam.
    nasceComoEstimativa().catch(() => false),
  ]);
  const paraCliente = paraEstimativa && await contaParaCliente().catch(() => false);
  const textos = textosDeComecar({ paraEstimativa, paraCliente });
  const { todas, minhas, trabalho, atual } = c;
  const comCalculadora = c.criaObra && modelos.length > 0;
  // A conferência acabou de montar uma estimativa com a conta da calculadora: a calculadora volta recolhida e limpa
  // (a conta antiga não fica aberta embaixo da estimativa pronta). Vem antes do pedido "Novo orçamento", que a reabre.
  if (tirarEstimativaMontada()) {
    calculadoraAbertaNaVisita = false;
    if (comCalculadora) guardarEntrada(limparEntrada({}));
  }
  const entrada = comCalculadora ? entradaGuardada(modelos) : null;
  const grupos = gruposVisiveis(c);
  const [cartoes, doPainel, linhas] = await Promise.all([
    // Uma vez por obra, só para quem pode agir (cada cartão confere).
    cartoesParaFazer(ctx, [...minhas, ...trabalho.map((t) => t.obra)]),
    atual ? dadosDoPainel(c) : null,
    linhasParaHoje(c),
  ]);
  const { carregando, carregandoConteudo, conteudoNovo } = avisosDoConteudo();
  const lembretes = await lembretesDoInicio(ctx, c);
  const semObras = !todas.length;
  // A carga do pacote passou do tempo de espera da entrada e ainda corre por trás: a lista vazia não quer dizer
  // que o app não tem obras. A tela diz que o conteúdo está chegando e não destaca "Vamos começar".
  const chegando = carregando && semObras;
  const painel = atual && doPainel ? htmlDoPainel(c, doPainel) : '';
  const comeco = semObras && !chegando ? html`<div data-nova-obra>${cartao({
    titulo: paraEstimativa ? (paraCliente ? 'Vamos fazer o orçamento' : 'Vamos fazer a sua estimativa') : 'Vamos começar a sua obra',
    sub: textoDeComeco(ctx),
    // Um botão principal por tela: com a calculadora no alto, é o "Calcular" dela (o começo da obra nova); sem ela,
    // "Criar obra" é o principal (não vira secundário por causa da barra de baixo).
    // Com a calculadora, o "Criar obra" daqui leva a conta feita (achado da conferência da junção A2, 07/12/2026):
    // com resultado na tela, é o mesmo "Criar a obra" da calculadora (a confirmação já preenchida); sem, a frase.
    rodape: html`<div class="acoes">${botao({ rotulo: paraEstimativa ? textos.botao : 'Criar obra', href: '#nova-obra', icone: paraEstimativa ? textos.icone : 'pa', largo: true, ...(comCalculadora ? { tipo: 'secundario', acao: 'comeco-criar' } : { dados: { principal: '' } }) })}</div>${botaoDoExemplo(false)}`,
  })}</div>` : '';
  // A frase da antiga faixa de versão de teste (a etiqueta fica no cabeçalho, ao lado da data). Diz onde ficam as obras:
  // sem servidor, só neste aparelho; no modo servidor sem a conta, as obras estão só aqui; com a conta, nenhuma linha.
  const ondeFicam = auth.linhaDeOndeFicamAsObras();
  const rodapeDeTeste = ondeFicam ? html`<p class="inicio-teste" data-linha-de-teste>${ondeFicam}</p>` : '';
  // Na tela inicial única (com obra, e a simples sem obra), a linha "Versão de teste" não repete o selo do cabeçalho:
  // o selo pequeno, tocado, diz a mesma coisa. A linha do modo servidor sem a conta (as obras só aqui) continua.
  const rodapeUnico = ondeFicam && ondeFicam !== auth.TEXTOS_DE_ONDE_FICAM_AS_OBRAS.semServidor ? rodapeDeTeste : '';
  const grade = gradeDosGrupos(grupos);

  // Sem obra de verdade: a primeira tela simples (a não ser que a pessoa tenha pedido "Ver tudo" nesta visita).
  const simples = !chegando && c.criaObra && !ctx.verComo && !temObraDeVerdade(c) && novidadeLigada('inicioSimples');
  const custoDeCriar = simples ? linhaDoCustoDeCriar(c.foraDaObra, { paraEstimativa, paraCliente }) : '';
  // O pedido da barra (as dicas da tela simples: "Quanto custa?", "Começar minha obra") chega por aqui.
  const pedidoDaBarra = tirarPedidoDoInicio();
  if (pedidoDaBarra && simples) {
    modoCriarNaVisita = pedidoDaBarra === 'comecar' && comCalculadora;
    if (pedidoDaBarra === 'quanto-custa' || pedidoDaBarra === 'comecar') {
      verTudoNaVisita = true;
      focarCalculadoraDepois = true;
    }
  } else if (pedidoDaBarra === 'quanto-custa' && comCalculadora) {
    // Com obra (o "Novo orçamento" da tela Estimativa): a calculadora guardada embaixo abre, com o cursor nela.
    calculadoraAbertaNaVisita = true;
    focarCalculadoraDepois = true;
  }
  if (simples && modoCriarNaVisita && comCalculadora) {
    renderModoCriar(ctx, { modelos, entrada, lazer, custo: custoDeCriar, rodapeDeTeste, textos, paraCliente });
    marcarSino(cartoes.length + linhas.length);
    return;
  }
  if (simples && !verTudoNaVisita) {
    const exemplo = minhas.find((o) => o && o.exemplo && o.situacao !== 'fechada') || null;
    // Estimativa primeiro: sem obra nem estimativa, o cartão grande já é a calculadora ("Fazer a estimativa"). As
    // contas rápidas ao lado eram a mesma conta outra vez (duas calculadoras na primeira tela); com a novidade ligada
    // ficam de fora daqui. "Anexar planta" continua no clipe da barra e em Projetos; com obra ou estimativa, voltam.
    const comContasRapidas = comCalculadora && !novidadeLigada('estimativaPrimeiro');
    ctx.mostrar(htmlDoInicioSimples(rodapeUnico, {
      custo: custoDeCriar, exemplo,
      ferramentas: comContasRapidas ? htmlDasFerramentas({ comPlanta: true, modelos }) : '',
      atalhos: atalhosDoInicio(grupos, { semObra: true, comecar: paraEstimativa ? textos.botao : '' }),
      termos: cartaoDosTermos(ctx),
      textos,
    }));
    marcarSino(cartoes.length + linhas.length);
    porOProntoSemInternet(ctx);
    const verTudo = (focar) => {
      verTudoNaVisita = true;
      focarCalculadoraDepois = focar;
      ctx.atualizar();
    };
    const comecar = () => {
      if (!comCalculadora) {
        ctx.ir('nova-obra');
        return;
      }
      modoCriarNaVisita = true;
      ctx.atualizar();
    };
    ctx.acoes({
      ...(comContasRapidas ? ligarFerramentas(ctx, { modelos, abrirDetalhado: () => verTudo(true), abrirPlanta: comecar }) : {}),
      ...acoesDosTermos(ctx),
      'sem-internet-visto': () => fecharSemInternet(ctx),
      // "Começar minha obra": o caminho de criar (o passo na tela e o custo em Tijolos do app antes de começar); o tipo
      // e o tamanho dão o preço antes de qualquer pergunta e o "Criar a obra" do resultado cria a obra com a conta
      // feita. "Quanto custa?" é só a calculadora. Sem a calculadora, a tela "Criar obra".
      'simples-comecar': comecar,
      'simples-quanto-custa': () => (comCalculadora ? verTudo(true) : ctx.ir('nova-obra')),
      // "Ver todas as funções": a tela inteira, já na grade das funções (não na calculadora).
      'simples-ver-tudo': () => {
        rolarParaAGradeDepois = true;
        verTudo(false);
      },
    });
    ouvirPedidosDaBarra(ctx);
    agendarTour(ctx);
    return;
  }

  // A tela inicial única (pedido do dono, 12/12/2026: "tá poluída"; uma coisa clara agora, o resto a um toque), com
  // uma obra aberta: o cartão mínimo da obra, as contas rápidas (o preço e a planta na hora, para quem faz a conta),
  // os 5 atalhos e, só quando há, uma linha do "Para hoje" (o resto na aba Avisos). Tudo numa tela, sem rolar. A
  // calculadora inteira fica guardada embaixo e abre por "Ver detalhado" (ou pela frase da barra).
  const obraPrimeiro = Boolean(painel);
  if (atual) {
    vigiarEtapas();
    lembrarEtapasDaObra(atual.obra.id);
  }
  const calcAberta = !obraPrimeiro || calculadoraAbertaNaVisita || medidaChegando();
  const calculadora = comCalculadora ? htmlDaCalculadora(entrada, modelos, lazer, { paraCliente }) : '';
  const calcRecolhida = obraPrimeiro && comCalculadora ? html`<section class="calc-outra" data-calc-outra${calcAberta ? cru(' data-aberta') : cru(' hidden')}>
    <div data-calc-outra-corpo>${calculadora}</div>
  </section>` : '';
  const destinoDaPlanta = atual ? destinoDe('planta', c) : null;
  const comPlanta = Boolean(destinoDaPlanta && atual && plantaSeAplica(atual.obra.tipo));
  const ferramentas = obraPrimeiro && comCalculadora ? htmlDasFerramentas({ comPlanta, modelos }) : '';
  // Estimativa primeiro: a obra atual ainda em estimativa (o cartão diz "estimativa") ganha, logo abaixo, o caminho
  // para a próxima: "Fazer outra estimativa" (o prestador, "Novo orçamento", com qualquer obra atual: ele faz vários).
  const atualEmEstimativa = Boolean(atual) && emEstimativa(atual.obra);
  // Com a obra atual já iniciada, o botão continua (conferência, 12/2026): a próxima estimativa fica a um toque.
  const novaEstimativa = obraPrimeiro && comCalculadora && (atualEmEstimativa || paraEstimativa)
    ? html`<div class="inicio-nova-estimativa">${botao({
      rotulo: paraCliente ? TEXTOS_DO_INICIO_NA_ESTIMATIVA.novoOrcamento : TEXTOS_DO_INICIO_NA_ESTIMATIVA.outra,
      acao: 'nova-estimativa', tipo: 'secundario', icone: 'mais', largo: true, dados: { 'nova-estimativa': '' },
    })}</div>`
    : '';
  const atalhos = obraPrimeiro ? atalhosDoInicio(grupos, { obraId: atual.obra.id, estimativa: atualEmEstimativa }) : '';
  ctx.mostrar(html`<div class="pilha inicio-banco${obraPrimeiro ? ' inicio-unico' : ''}" data-inicio${comCalculadora ? cru(' data-com-calculadora') : ''}${obraPrimeiro ? cru(' data-obra-primeiro') : ''}>
    ${cartaoDosTermos(ctx)}
    ${obraPrimeiro ? painel : (comCalculadora ? calculadora : painel)}
    ${novaEstimativa}
    ${ferramentas}
    ${atalhos}
    ${obraPrimeiro ? blocoParaHoje(cartoes, linhas, { naTela: 1 }) : ''}
    ${obraPrimeiro ? lembretes : ''}
    ${carregandoConteudo}
    ${obraPrimeiro ? '' : grade}
    ${comeco}
    ${cartaoDoPlano}
    ${obraPrimeiro ? '' : blocoParaHoje(cartoes, linhas)}
    ${obraPrimeiro ? '' : lembretes}
    ${calcRecolhida}
    ${conteudoNovo}
    <div data-nuvem-no-inicio hidden></div>
    <div data-sem-internet-no-inicio hidden></div>
    ${obraPrimeiro ? rodapeUnico : rodapeDeTeste}
  </div>`);
  porOProntoSemInternet(ctx);
  // Modo servidor: o selo do Prumo e o cartão "Guardar na nuvem" chegam depois, sem segurar a tela.
  if (auth.modoServidor()) {
    porOSeloDoPrumo();
    porOCartaoDaNuvem(ctx);
  }
  const totalParaHoje = cartoes.length + linhas.length;
  marcarSino(totalParaHoje);
  if (comCalculadora) ligarCalculadora(ctx, { modelos, entrada, lazer });
  const abrirCalculadora = () => {
    const caixa = ctx.raiz.querySelector('[data-calc-outra]');
    if (!caixa || caixa.hasAttribute('data-aberta')) return false;
    calculadoraAbertaNaVisita = true;
    caixa.setAttribute('data-aberta', '');
    caixa.hidden = false;
    return true;
  };
  // A frase da barra ("casa de 8 por 10") preenche a calculadora: recolhida, ela abre antes.
  const secaoDaCalc = ctx.raiz.querySelector('[data-calc-outra] [data-calculadora]');
  if (secaoDaCalc) secaoDaCalc.addEventListener(EVENTO_DE_PREENCHER, () => abrirCalculadora());
  const caixaDaCalc = ctx.raiz.querySelector('[data-calc-outra]');
  if (caixaDaCalc) caixaDaCalc.addEventListener(EVENTO_DE_ABRIR, () => abrirCalculadora());
  vigiarOEspaco(ctx);
  if (rolarParaAGradeDepois) {
    rolarParaAGradeDepois = false;
    const grade = ctx.raiz.querySelector('[data-grade-dos-grupos]');
    if (grade) requestAnimationFrame(() => grade.isConnected && grade.scrollIntoView({ block: 'start' }));
  }
  if (focarCalculadoraDepois) {
    focarCalculadoraDepois = false;
    const calc = ctx.raiz.querySelector('[data-calculadora]');
    if (calc) {
      requestAnimationFrame(() => {
        if (!calc.isConnected) return;
        calc.scrollIntoView({ block: 'start' });
        const campo = calc.querySelector('input[data-calc-valor]') || calc.querySelector('input, select, button');
        if (campo) campo.focus({ preventScroll: true });
      });
    }
  }
  agendarTour(ctx);

  // O aviso de conteúdo novo pode chegar depois da tela (a conferência usa a rede), e a carga do pacote pode
  // terminar depois dela: a tela se refaz sozinha, menos quando a pessoa está escrevendo.
  ctx.aoSair(conteudo.aoMudar(() => {
    if (ctx.raiz.isConnected && !temRascunho(ctx.raiz)) ctx.atualizar();
  }));

  ctx.acoes({
    ...acoesComuns(ctx),
    ...acoesDosTermos(ctx),
    ...(ferramentas ? ligarFerramentas(ctx, {
      modelos,
      abrirDetalhado: () => {
        calculadoraAbertaNaVisita = true;
        focarCalculadoraDepois = true;
        ctx.atualizar();
      },
      abrirPlanta: () => (destinoDaPlanta ? ctx.ir(destinoDaPlanta.rota) : null),
    }) : {}),
    // "Fazer outra estimativa" / "Novo orçamento": a calculadora começa do zero, aberta e com o cursor nela.
    'nova-estimativa': () => {
      guardarEntrada(limparEntrada({}));
      calculadoraAbertaNaVisita = true;
      focarCalculadoraDepois = true;
      ctx.atualizar();
    },
    'trocar-obra': async () => {
      const id = await escolherObra({
        todas, atualId: atual ? atual.obra.id : null,
        ...(paraEstimativa ? { rotuloDaNova: paraCliente ? TEXTOS_DO_INICIO_NA_ESTIMATIVA.novoOrcamento : TEXTOS_DO_INICIO_NA_ESTIMATIVA.nova } : {}),
      });
      if (id === 'nova-obra') ctx.ir('obras-nova');
      else if (id) ctx.atualizar();
    },
    'ver-tudo': (el) => {
      for (const item of ctx.raiz.querySelectorAll('[data-a-mais]')) item.hidden = false;
      el.hidden = true;
    },
    'nuvem-guardar': async () => {
      const { pedirParaEntrar } = await import('./entrar.js');
      const entrou = await pedirParaEntrar('guardar');
      if (entrou) {
        cartaoDaNuvemNaVisita = false;
        ctx.atualizar();
      }
    },
    ...acoesDosLembretes(ctx),
    'sem-internet-visto': () => fecharSemInternet(ctx),
    'nuvem-agora-nao': () => {
      auth.dispensarCartaoDaNuvem();
      cartaoDaNuvemNaVisita = false;
      const lugar = ctx.raiz.querySelector('[data-nuvem-no-inicio]');
      if (lugar) {
        lugar.hidden = true;
        lugar.textContent = '';
      }
    },
    'calc-abrir': () => {
      if (!abrirCalculadora()) return;
      const campo = ctx.raiz.querySelector('[data-calc-outra] [data-calculadora] input[data-calc-valor]');
      const caixa = ctx.raiz.querySelector('[data-calc-outra]');
      if (caixa) caixa.scrollIntoView({ block: 'start' });
      if (campo) campo.focus({ preventScroll: true });
    },
    'comeco-criar': () => {
      const daConta = ctx.raiz.querySelector('[data-calculadora] [data-acao=calc-criar]');
      if (daConta) daConta.click();
      else ctx.ir('nova-obra');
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

// O título da lista quando ela só tem estimativas ('' quando tem obra): lembrado para a casca não piscar "Minhas obras".
let soEstimativasNaLista = '';

async function renderObras(ctx, irParaNova = false) {
  ctx.observar(['obras', 'membros']);
  await Promise.resolve().then(() => ia.estado()).catch(() => null); // para a linha de privacidade do formulário da frase
  // A busca vale enquanto a pessoa está nesta tela. Voltando de outra tela, a lista aparece inteira.
  if (!raizAnterior || !raizAnterior.isConnected) busca = '';
  raizAnterior = ctx.raiz;

  const { todas, minhas, trabalho } = await obrasEmOrdem();
  const atual = escolherAtual(todas, obraAtualGuardada(ctx.conta.id));
  const atualId = atual ? atual.obra.id : null;
  const abertas = emOrdem(minhas.filter((o) => o.situacao !== 'fechada'));
  // Estimativa primeiro (js/nucleo/fase.js): as estimativas (a obra que ainda não começou) ficam num bloco só delas,
  // antes de "Minhas obras". O prestador faz uma por cliente: é a lista dos orçamentos dele.
  const estimativas = abertas.filter((o) => emEstimativa(o));
  const ativas = abertas.filter((o) => !emEstimativa(o));
  const fechadas = emOrdem(minhas.filter((o) => o.situacao === 'fechada'));
  const paraEstimativa = await nasceComoEstimativa().catch(() => false);
  const paraCliente = paraEstimativa && await contaParaCliente().catch(() => false);
  const nova = paraEstimativa ? (paraCliente ? TEXTOS_DO_INICIO_NA_ESTIMATIVA.novoOrcamento : TEXTOS_DO_INICIO_NA_ESTIMATIVA.nova) : 'Nova obra';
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
    <div class="acoes">${botao({ rotulo: nova, acao: 'ir-para-nova-obra', tipo: 'secundario', icone: 'mais', largo: true })}</div>
    <p class="mudo" data-busca-vazia hidden>Nenhuma obra com esse nome.</p>` : '';
  const linha = (o, papel) => linhaDaObra(o, papel, { atual: o.id === atualId });
  // Só estimativas na lista (nenhuma obra iniciada, de trabalho ou no arquivo): o título da tela diz o que ela mostra.
  soEstimativasNaLista = estimativas.length > 0 && !ativas.length && !trabalho.length && !fechadas.length
    ? (paraCliente ? TEXTOS_DO_INICIO_NA_ESTIMATIVA.meusOrcamentos : TEXTOS_DO_INICIO_NA_ESTIMATIVA.minhasEstimativas)
    : '';
  if (soEstimativasNaLista) ctx.titulo(soEstimativasNaLista);

  ctx.mostrar(html`<div class="pilha" data-obras>${carregandoConteudo}${chamada}${conteudoNovo}${campoDaBusca}
    ${estimativas.length ? html`<div data-estimativas="${estimativas.length}">${blocoDeObras(TEXTOS_DO_INICIO_NA_ESTIMATIVA.estimativas, estimativas.map((o) => linhaDaObra(o, null, { atual: o.id === atualId, semEtiquetaDaFase: true })))}</div>` : ''}
    ${blocoDeObras('Minhas obras', ativas.map((o) => linha(o)))}
    ${blocoDeObras('Obras em que trabalho', trabalho.map((t) => linha(t.obra, t.papel)),
    // A lista de todas as obras de outras pessoas, com o nome do cliente de cada uma (js/telas/pessoas/trabalho.js).
    botao({ rotulo: 'Ver com o cliente de cada obra', href: '#obras-em-que-trabalho', tipo: 'texto', largo: true, icone: 'martelo', dados: { caminho: 'obras-em-que-trabalho' } }))}
    ${blocoDeObras('Arquivo', fechadas.map((o) => linha(o)))}
    <div data-nova-obra>${secao(semObras && !chegando && !paraEstimativa ? 'Vamos começar a sua obra' : nova, html`${formularioDaFrase(rascunho ? rascunho.frase : '', { paraCliente, paraEstimativa })}${chegando ? '' : botaoDoExemplo(temExemplo)}`)}</div></div>`);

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
  // Os 8 grupos da tela inicial (js/telas/grupo.js).
  ...rotasDosGrupos,
  // A aba "Avisos" da barra de baixo (js/abas.js): o "Para hoje" inteiro e os lembretes.
  { padrao: /^avisos$/, titulo: 'Avisos', simulado: false, exemplo: false, render: renderAvisos },
  { padrao: /^obras$/, titulo: 'Minhas obras', simulado: false, exemplo: false, render: (ctx) => renderObras(ctx), tituloAntes: () => soEstimativasNaLista },
  // "Nova obra" da folha "Trocar": a mesma lista, já no campo da frase.
  { padrao: /^obras-nova$/, titulo: 'Obras', simulado: false, exemplo: false, render: (ctx) => renderObras(ctx, true) },
];
