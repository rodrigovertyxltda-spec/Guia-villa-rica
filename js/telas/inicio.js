// Tela inicial (decisão do dono, 06/12/2026: "calculadora de obra no alto"; "as funções em camadas podem ficar
// escondidas, porque vai ter a IA: o cara puxa tudo no chat"; cara nova "Canteiro" com a paleta "Cimento e petróleo"):
// - o cabeçalho no fundo da tela: a marca, o saldo pequeno dos Tijolos do app, os avisos e as Configurações; embaixo,
//   a saudação pelo relógio ("Bom dia, Ana"), a data por extenso com a etiqueta "versão de teste" e o desenho da obra;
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
import { html, cru, botao, cartao, lista, secao, icone, aviso, nota, data, temRascunho, logo, selo, etiqueta, familiaDoIcone } from '../ui.js';
import { veFotos, maisNovasPrimeiro } from './fotos/comum.js';
import { formularioDaFrase, aoEnviarFrase, cartoesParaFazer } from './obra.js';
import { comecarPedido } from './tijolos.js';
import {
  OBRAS_PARA_TER_BUSCA, simples, linhaDaObra, emOrdem, obrasEmOrdem, escolherAtual, escolherObra,
} from './inicio/obra-atual.js';
import { desenharBarra } from './inicio/barra.js';
import { htmlDaCalculadora, ligarCalculadora, entradaGuardada, medidaChegando, EVENTO_DE_PREENCHER } from './inicio/calculadora.js';
import { contextoDosGrupos, gruposVisiveis, gradeDosGrupos, destinoDaFuncao, rotas as rotasDosGrupos } from './grupo.js';
import { parteLigada } from '../instalacao.js';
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

// O olho do saldo: a escolha fica guardada neste aparelho (chave local "goi-inicio-esconder-numeros").
const CHAVE_DO_OLHO = 'inicio-esconder-numeros';
const ESCONDIDO = '•••';
const ESCONDIDO_EM_REAIS = 'R$ •••';
// O desenho do cabeçalho (escrito aqui, não vem de fora): guindaste, prédio em alvenaria com andaime e o sol, em traço
// fino na cor do tema. Fica atrás do texto e não recebe toque.
const DESENHO_DO_CABECALHO = '<svg class="cab-desenho" viewBox="0 0 170 84" width="124" height="61" aria-hidden="true" focusable="false">'
  + '<circle cx="150" cy="22" r="9" class="cab-sol"/><g class="cab-traco"><path d="M0 83H170"/>'
  + '<path d="M33 83V12M39 83V12M33 76l6-7-6-7 6-7-6-7 6-7-6-7 6-7-6-7 6-7"/>'
  + '<path d="M6 12h120M36 2L10 12M36 2l84 10M36 2v10M104 12v14"/><rect x="97" y="26" width="14" height="8" rx="1"/>'
  + '<path d="M70 83V44M94 83V44M118 83V44M66 44h56M66 62h56"/>'
  + '<path d="M70 70h24M70 76h24M82 70v6M76 76v7M88 76v7M94 70h24M94 76h24M106 70v6"/>'
  + '<path d="M124 83V52M136 83V52M124 60h12M124 72h12M124 60l12 12M124 72l12 11"/></g></svg>';
// Quantas fotos mais novas a tela tenta, quando o arquivo da mais nova não está neste aparelho.
const FOTOS_PARA_TENTAR = 3;

// A pessoa abriu a calculadora recolhida ("Quanto custa outra obra?") nesta visita: ela fica aberta ao voltar.
let calculadoraAbertaNaVisita = false;

// Quantos "Para hoje" a tela inicial achou (o número no sino do cabeçalho).
let quantosParaFazer = 0;
// O olho fica no cartão da obra, só quando ele mostra valor. Sem o olho na tela, os números aparecem (a escolha guardada
// volta a valer quando o olho volta): ninguém fica com o saldo escondido sem ter como mostrar.
let olhoNaTela = true;

function numerosEscondidos() {
  return dados.local.ler(CHAVE_DO_OLHO) === true;
}

/** "Bom dia, Ana" ("Boa noite, Seu Zé") pelo relógio do aparelho, em js/tempo.js; sem nome, só "Bom dia". */
export function saudacaoDe(conta, instante) {
  const nome = primeiroNomeDe(conta);
  return `${tempo.saudacao(instante)}${nome ? `, ${nome}` : ''}`;
}

/** Texto que o olho esconde: o número real fica em data-mostra e volta ao tocar de novo. */
function escondivel(texto, escondido, atributos = '', oculto = ESCONDIDO) {
  return html`<span data-esconde data-mostra="${texto}" data-oculto="${oculto}"${cru(atributos)}>${escondido ? oculto : texto}</span>`;
}

function primeiroNomeDe(conta) {
  return nomeDaSaudacao(conta && conta.nome);
}

function textoDoSino(n) {
  if (!n) return 'Avisos: nada para fazer';
  return n === 1 ? 'Avisos: 1 coisa para fazer' : `Avisos: ${n} coisas para fazer`;
}

function rotuloDoSaldo(saldo, escondido) {
  if (!escondido && Number(saldo) === 0) return 'Tijolos do app: 0, acabaram. Abrir Tijolos para comprar';
  return `Tijolos do app: ${escondido ? 'escondido' : saldo}. Abrir Tijolos`;
}

// ───────────────────────── cabeçalho ─────────────────────────

/** Mostra ou esconde os números do cabeçalho e do cartão da obra (o olho). */
function aplicarOlho(esconder) {
  for (const s of document.querySelectorAll('#topo [data-esconde], #tela [data-esconde]')) s.textContent = esconder ? (s.dataset.oculto || ESCONDIDO) : s.dataset.mostra;
  const saldo = document.querySelector('#topo [data-saldo-do-inicio]');
  if (saldo) saldo.setAttribute('aria-label', rotuloDoSaldo(saldo.dataset.saldoDoInicio, esconder));
}

// ── O espaço da Comunidade (desenho da Comunidade, seções 2.2 e 2.5): só com a chave `comunidade` da instalação.
// Desligada, nada do espaço é carregado nem desenhado aqui.

const SEM_ESPACO = Object.freeze({ html: '', acoes: {} });

/** O botão do espaço, logo à esquerda do saldo (ele mesmo some quando o espaço não aparece para a pessoa). */
async function botaoDoEspacoOuNada() {
  if (!parteLigada('comunidade')) return SEM_ESPACO;
  try {
    return (await import('./comunidade/botao.js')).botaoDoEspaco();
  } catch {
    return SEM_ESPACO;
  }
}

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
  // O selo do Prumo (modo servidor, com a conta da nuvem e o Prumo ligado lá): o último visto nesta visita, para o
  // cabeçalho não piscar; porOSeloDoPrumo põe o de agora quando o servidor responder.
  const seloGuardado = auth.modoServidor() && auth.entrouNoServidor() ? seloDoPrumoNaVisita : '';
  const espaco = await botaoDoEspacoOuNada();
  const escondido = numerosEscondidos() && olhoNaTela;
  const saldo = Math.max(0, Math.round(Number(perm.saldo) || 0));
  // O saldo pequeno (do mês + comprados): um toque abre Tijolos do app. Zerado, na cor de alerta.
  // Modo servidor sem a conta da nuvem: o saldo deste aparelho não vale lá; o botão leva a Tijolos do app sem número.
  const semContaNoServidor = linhaDosTijolosSemConta(perm);
  let saldoPequeno = '';
  if (perm.pagaTijolos && semContaNoServidor) {
    saldoPequeno = html`<a class="saldo-botao" href="#tijolos" data-saldo-sem-conta aria-label="Tijolos do app: entrar" title="${semContaNoServidor}">${icone('tijolos')}<span>Entrar</span></a>`;
  } else if (perm.pagaTijolos) {
    saldoPequeno = html`<a class="saldo-botao${saldo === 0 ? ' saldo-zerado' : ''}" href="#tijolos" data-saldo-do-inicio="${saldo}" aria-label="${rotuloDoSaldo(saldo, escondido)}" title="Tijolos do app">${icone('tijolos')}${escondivel(String(saldo), escondido, ' data-saldo')}${saldo === 0 ? html`<span class="saldo-alerta" data-saldo-zerado aria-hidden="true">!</span>` : ''}</a>`;
  }
  return {
    html: html`<div class="banco cab" data-banco>
      ${cru(DESENHO_DO_CABECALHO)}
      <div class="banco-linha">
        <div class="topo-marca banco-marca">${logo()}<span class="cab-nome">${NOME}</span></div>
        <div class="topo-lado saldo-lado">
          <span class="inicio-prumo" data-prumo-no-inicio${seloGuardado ? '' : cru(' hidden')}>${seloGuardado ? cru(seloGuardado) : ''}</span>
          ${espaco.html}
          ${saldoPequeno}
          <button class="botao-icone banco-icone" type="button" data-acao="ver-avisos" data-avisos="${quantosParaFazer}" aria-label="${textoDoSino(quantosParaFazer)}" title="Avisos">${icone('sino')}${quantosParaFazer ? html`<span class="banco-conta" data-avisos-quantos aria-hidden="true">${quantosParaFazer > 9 ? '9+' : String(quantosParaFazer)}</span>` : ''}</button>
          ${conta ? html`<a class="botao-icone banco-icone" href="#config" aria-label="Configurações" title="Configurações">${icone('chaveDeBoca')}</a>` : ''}
        </div>
      </div>
      <div class="cab-ola">
        <h1 class="banco-ola" data-ola>${saudacaoDe(conta)}</h1>
        <p class="cab-data"><span data-dia-de-hoje>${tempo.diaPorExtenso()}</span><span class="cab-teste" data-faixa-teste>${selo('teste')}</span></p>
      </div>
    </div>`,
    acoes: {
      ...espaco.acoes,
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

/** O olho do cartão da obra: esconde ou mostra os números do cartão e o saldo do cabeçalho. */
function tocarNoOlho(el) {
  const esconder = !numerosEscondidos();
  dados.local.gravar(CHAVE_DO_OLHO, esconder);
  aplicarOlho(esconder);
  el.setAttribute('aria-pressed', esconder ? 'true' : 'false');
  el.setAttribute('aria-label', esconder ? 'Mostrar os números' : 'Esconder os números');
  el.title = el.getAttribute('aria-label');
}

function botaoDoOlho(escondido) {
  const rotulo = escondido ? 'Mostrar os números' : 'Esconder os números';
  return html`<button class="botao-icone painel-olho" type="button" data-acao="olho" aria-pressed="${escondido ? 'true' : 'false'}" aria-label="${rotulo}" title="${rotulo}">${icone('olho')}</button>`;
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
const destinoDe = (id, c) => (FUNCOES.has(id) ? destinoDaFuncao(FUNCOES.get(id), c) : null);

/**
 * Os números do cartão da obra atual. Cada indicador só existe para quem abre a tela dele; o gasto, só para quem vê
 * preço na obra (critério 4: para os outros o valor nem é lido). Os documentos são lidos em paralelo.
 */
async function dadosDoPainel(c) {
  const ctxDaObra = c.daObra;
  const obra = c.atual.obra;
  if (!ctxDaObra || obra.situacao === 'fechada') return { painel: painelDaObra({ obra, hoje: tempo.diaLocal() }), destinos: {} };
  const destinos = {
    gasto: ctxDaObra.pode('verPrecos') ? destinoDe('planilha', c) : null,
    andamento: destinoDe('cronograma', c) || destinoDe('etapas', c),
    equipe: destinoDe('presencas', c) || destinoDe('equipe', c),
    pedidos: destinoDe('compras', c),
  };
  const podeVerValores = Boolean(destinos.gasto);
  const comFolha = podeVerValores && ctxDaObra.pode('verFolha');
  const precisaDoOrcado = Boolean(destinos.andamento) || podeVerValores;
  const daObra = (colecao) => dados.listar(colecao, { obra: obra.id });
  const [compras, pagamentosDaObra, vales, etapas, locais, itens, contexto, equipe, presencas, pedidos] = await Promise.all([
    podeVerValores ? daObra('compras') : [],
    comFolha ? daObra('pagamentos') : [],
    comFolha ? daObra('vales') : [],
    precisaDoOrcado ? daObra('etapas') : [],
    destinos.andamento ? daObra('locais') : [],
    precisaDoOrcado ? daObra('itens') : [],
    precisaDoOrcado ? bases.contextoDaObra(obra).catch(() => null) : null,
    destinos.equipe ? daObra('equipe') : [],
    destinos.equipe ? daObra('presencas') : [],
    destinos.pedidos ? daObra('pedidos') : [],
  ]);
  const painel = painelDaObra({
    obra, hoje: tempo.diaLocal(), compras, pagamentos: pagamentosDaObra, vales, etapas, locais, itens, contexto, equipe, presencas, pedidos,
    podeVerValores, comMaoDeObra: comFolha,
  });
  // Equipe vazia: quem cadastra vai direto para o cadastro.
  if (destinos.equipe && painel.equipe.vazia) {
    destinos.equipe = ctxDaObra.pode('cadastrarEquipe') ? { href: `#obra-${obra.id}-equipe-cadastrar` } : destinos.equipe;
    if (!ctxDaObra.pode('cadastrarEquipe')) painel.equipe.texto = 'Ninguém ainda';
  }
  return { painel, destinos };
}

/**
 * A última foto da obra atual, para o alto do cartão (enxerto do júri, 06/12/2026): só para quem vê as fotos da obra,
 * pela mesma regra da tela de Fotos (veFotos), e só com o arquivo neste aparelho. O endereço (blob:) é solto pelo app
 * ao trocar de tela. Sem foto, o cartão mostra a fiada de tijolo.
 * @returns {Promise<{endereco: string, quando: string}|null>}
 */
async function ultimaFoto(c) {
  const ctxDaObra = c.daObra;
  if (!ctxDaObra || !ctxDaObra.obra || ctxDaObra.obra.situacao === 'fechada' || !veFotos(ctxDaObra)) return null;
  try {
    const fotos = (await dados.listar('fotos', { obra: ctxDaObra.obra.id }))
      .filter((f) => f && !f.removido && typeof f.arquivo === 'string' && dados.idValido(f.arquivo));
    for (const f of maisNovasPrimeiro(fotos).slice(0, FOTOS_PARA_TENTAR)) {
      const endereco = await dados.enderecoDoArquivo(f.arquivo).catch(() => null);
      if (typeof endereco === 'string' && endereco.startsWith('blob:')) return { endereco, quando: tempo.haQuanto(f.quando || f.criadoEm) };
    }
  } catch (erro) {
    console.error('Não deu para ler a última foto da obra:', erro);
  }
  return null;
}

function trilho(valor, tipo, acima = false) {
  const v = Math.max(0, Math.min(100, Math.round(Number(valor) || 0)));
  return html`<span class="progresso-trilho painel-trilho painel-trilho-${tipo}${acima ? ' painel-acima' : ''}" aria-hidden="true"><span class="progresso-barra" data-valor="${v}"></span></span>`;
}

/** As bolinhas da equipe de hoje: cheias as que estão na obra; até 10 pessoas (mais que isso, só o número). */
function bolinhas(equipe) {
  const total = Math.max(0, Math.round(Number(equipe.total) || 0));
  if (!total || total > 10) return '';
  const naObra = Math.max(0, Math.min(total, Math.round(Number(equipe.naObra) || 0)));
  return html`<span class="painel-gente" aria-hidden="true">${Array.from({ length: total }, (_, i) => html`<i class="${i < naObra ? 'dentro' : 'fora'}"></i>`)}</span>`;
}

function indicador({ id, rotulo, destino, valor, sub = '', barra = '', acima = false, palavra = false, falado }) {
  return html`<a class="painel-indicador${acima ? ' painel-acima' : ''}" href="${destino.href}" data-indicador="${id}" aria-label="${falado}">
    <span class="painel-rotulo">${rotulo}</span>
    <span class="painel-valor${palavra ? ' painel-valor-palavra' : ''}">${valor}</span>
    ${sub ? html`<span class="painel-sub">${sub}</span>` : ''}
    ${barra}
  </a>`;
}

function htmlDoPainel(c, { painel, destinos }, escondido, foto) {
  const obra = c.atual.obra;
  const p = painel;
  const fechada = !p || p.obra.fechada;
  const comValor = !fechada && Boolean(destinos.gasto && p.gasto);
  const selos = [obra.exemplo ? selo('exemplo', 'obra de exemplo') : '', fechada ? etiqueta('fechada') : ''].filter(Boolean);
  const comFoto = Boolean(foto) && !fechada;
  // O nome e os botões: sobre a foto (com o véu) ou embaixo da fiada de tijolo.
  const linhaDoNome = html`<div class="painel-topo">
      <a class="painel-nome-link" href="#obra-${obra.id}">
        <span class="painel-titulo-linha"><span class="painel-titulo">Sua obra agora</span>${selos.length ? html`<span class="selos painel-selos">${selos}</span>` : ''}</span>
        <span class="painel-nome" data-nome-da-obra-atual>${obra.nome || 'Obra sem nome'}</span>
      </a>
      <div class="painel-botoes">
        ${comValor ? botaoDoOlho(escondido) : ''}
        ${botao({ rotulo: 'Trocar', acao: 'trocar-obra', icone: 'trocar', tipo: 'secundario' })}
      </div>
    </div>`;
  const alto = comFoto
    ? html`<div class="painel-foto" data-foto-da-obra>
        <img class="painel-foto-img" src="${foto.endereco}" alt="" width="480" height="120" decoding="async">
        <span class="painel-veu" aria-hidden="true"></span>
        ${foto.quando ? html`<span class="painel-quando" data-foto-quando>Última foto · ${foto.quando}</span>` : ''}
        ${linhaDoNome}
      </div>`
    : html`<span class="fiada" aria-hidden="true" data-fiada></span>${linhaDoNome}`;
  const todas = html`<a class="painel-todas" href="#obras" data-icone="obras" aria-label="Todas as obras"><span>Todas as obras</span>${icone('avancar')}</a>`;
  if (fechada) {
    return html`<section class="painel" data-obra-atual="${obra.id}" data-painel-da-obra data-fechada aria-label="Sua obra agora">
      ${alto}
      <p class="painel-fechada" data-painel-fechada>Esta obra está fechada (no arquivo). Toque em "Trocar" para escolher outra.</p>
      ${todas}
    </section>`;
  }
  const itens = [];
  if (comValor) {
    const g = p.gasto;
    const valor = escondivel(g.texto, escondido, '', ESCONDIDO_EM_REAIS);
    const sub = g.previsto ? html`de ${escondivel(g.de.replace(/^de /, ''), escondido, '', ESCONDIDO_EM_REAIS)}${g.acima ? ' · acima do previsto' : ''}` : '';
    itens.push(indicador({
      id: 'gasto', rotulo: 'Gasto do mês', destino: destinos.gasto, valor, sub, acima: g.acima,
      barra: g.previsto ? trilho(g.percentual, 'gasto', g.acima) : '',
      falado: `Gasto do mês${g.acima ? ', acima do previsto' : ''}. Abrir a planilha`,
    }));
  }
  // O número grande e, embaixo, a palavra (júri, seção 11): "42%" / "Alvenaria", "2 de 3" / "na obra", "3" / "abertos".
  if (destinos.andamento) {
    const a = p.andamento;
    const comNumero = a.percentual !== null;
    itens.push(indicador({
      id: 'andamento', rotulo: 'Andamento', destino: destinos.andamento,
      valor: comNumero ? `${a.percentual}%` : a.texto, palavra: !comNumero,
      sub: comNumero ? (a.percentual >= 100 ? 'Concluída' : a.etapa) : '',
      barra: comNumero ? trilho(a.percentual, 'andamento') : '',
      falado: `Andamento: ${a.texto}. Abrir o cronograma`,
    }));
  }
  if (destinos.equipe) {
    const e = p.equipe;
    const comNumero = !e.vazia && e.total > 0;
    itens.push(indicador({
      id: 'equipe', rotulo: 'Equipe hoje', destino: destinos.equipe,
      valor: comNumero ? `${e.naObra} de ${e.total}` : e.texto, palavra: !comNumero,
      sub: comNumero ? 'na obra' : '', barra: bolinhas(e),
      falado: `Equipe hoje: ${e.texto}. Abrir a equipe`,
    }));
  }
  if (destinos.pedidos) {
    const n = p.pedidos.abertos;
    itens.push(indicador({
      id: 'pedidos', rotulo: 'Pedidos', destino: destinos.pedidos,
      valor: n > 0 ? String(n) : 'Nenhum', sub: n > 1 ? 'abertos' : 'aberto',
      falado: `Pedidos: ${p.pedidos.texto}. Abrir as compras`,
    }));
  }
  return html`<section class="painel${comFoto ? ' painel-com-foto' : ''}" data-obra-atual="${obra.id}" data-painel-da-obra aria-label="Sua obra agora">
    ${alto}
    ${itens.length ? html`<div class="painel-indicadores" data-indicadores="${itens.length}">${itens}</div>` : ''}
    ${todas}
  </section>`;
}

// ───────────────────────── "Para hoje" ─────────────────────────

/**
 * O que falta no "Para hoje" da obra atual, além dos cartões de hoje (fechamento, material do mês e lembretes): a
 * semana fechada com pendência, a revisão esperando a aprovação e o pedido esperando cotação. Só para quem pode agir.
 */
async function linhasParaHoje(c) {
  const ctxDaObra = c.daObra;
  if (!ctxDaObra || !ctxDaObra.obra || ctxDaObra.obra.situacao === 'fechada') return [];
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
  const [fechamentos, revisoes, pedidos] = await Promise.all([
    podeFechar ? daObra('fechamentos') : [],
    podeAprovar ? daObra('revisoes') : [],
    podeCotar ? daObra('pedidos') : [],
  ]);
  const linhas = [];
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
function blocoParaHoje(cartoes, linhas) {
  const total = cartoes.length + linhas.length;
  if (!total) return '';
  const aMais = total - PARA_FAZER_NA_TELA;
  const escondido = (i) => (i < PARA_FAZER_NA_TELA ? '' : html` data-a-mais hidden`);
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

/** "Pronto para usar sem internet", uma vez: chega depois da tela (a conferência da cópia leva um instante). */
async function porOProntoSemInternet(ctx) {
  try {
    if (!falaDoSemInternet()) return;
    const e = await estadoSemInternet();
    if (!e.pronto) return;
    const lugar = ctx.raiz && ctx.raiz.isConnected ? ctx.raiz.querySelector('[data-sem-internet-no-inicio]') : null;
    if (!lugar) return;
    lugar.innerHTML = linhaSemInternet().toString();
    lugar.hidden = false;
  } catch {
    /* sem a conferência agora: a linha fica para a próxima abertura */
  }
}

async function render(ctx) {
  // "Para hoje" (seção 7.1): fechamento da semana, material do mês e lembretes de documentação, calculados ao abrir.
  ctx.observar(['obras', 'membros', 'controle', 'fechamentos', 'fiscal']);
  // Tudo lido em paralelo, antes de desenhar: a tela aparece de uma vez, sem pular.
  const [c, cartaoDoPlano, modelos, lazer] = await Promise.all([
    contextoDosGrupos(), avisoDoPlano(), bases.modelos().catch(() => []), bases.lazerOuNada(), Promise.resolve().then(() => ia.estado()).catch(() => null),
    auth.prepararServidor().catch(() => ''),
  ]);
  const { todas, minhas, trabalho, atual } = c;
  const comCalculadora = c.criaObra && modelos.length > 0;
  const entrada = comCalculadora ? entradaGuardada(modelos) : null;
  const grupos = gruposVisiveis(c);
  const [cartoes, doPainel, linhas, foto] = await Promise.all([
    // Uma vez por obra, só para quem pode agir (cada cartão confere).
    cartoesParaFazer(ctx, [...minhas, ...trabalho.map((t) => t.obra)]),
    atual ? dadosDoPainel(c) : null,
    linhasParaHoje(c),
    atual ? ultimaFoto(c) : null,
  ]);
  const { carregando, carregandoConteudo, conteudoNovo } = avisosDoConteudo();
  const lembretes = await lembretesDoInicio(ctx, c);
  const semObras = !todas.length;
  // A carga do pacote passou do tempo de espera da entrada e ainda corre por trás: a lista vazia não quer dizer
  // que o app não tem obras. A tela diz que o conteúdo está chegando e não destaca "Vamos começar".
  const chegando = carregando && semObras;
  const escondido = numerosEscondidos();
  const painel = atual && doPainel ? htmlDoPainel(c, doPainel, escondido, foto) : '';
  const comeco = semObras && !chegando ? html`<div data-nova-obra>${cartao({
    titulo: 'Vamos começar a sua obra',
    sub: textoDeComeco(ctx),
    // Um botão principal por tela: com a calculadora no alto, é o "Calcular" dela (o começo da obra nova); sem ela,
    // "Criar obra" é o principal (não vira secundário por causa da barra de baixo).
    // Com a calculadora, o "Criar obra" daqui leva a conta feita (achado da conferência da junção A2, 07/12/2026):
    // com resultado na tela, é o mesmo "Criar a obra" da calculadora (a confirmação já preenchida); sem, a frase.
    rodape: html`<div class="acoes">${botao({ rotulo: 'Criar obra', href: '#nova-obra', icone: 'pa', largo: true, ...(comCalculadora ? { tipo: 'secundario', acao: 'comeco-criar' } : { dados: { principal: '' } }) })}</div>${botaoDoExemplo(false)}`,
  })}</div>` : '';
  // A frase da antiga faixa de versão de teste (a etiqueta fica no cabeçalho, ao lado da data). Diz onde ficam as obras:
  // sem servidor, só neste aparelho; no modo servidor sem a conta, as obras estão só aqui; com a conta, nenhuma linha.
  const ondeFicam = auth.linhaDeOndeFicamAsObras();
  const rodapeDeTeste = ondeFicam ? html`<p class="inicio-teste" data-linha-de-teste>${ondeFicam}</p>` : '';
  const grade = gradeDosGrupos(grupos);

  // Revisão de uso (rodada 2, item 1): com uma obra aberta, quem volta todo dia vê a obra primeiro ("Sua obra agora" e
  // "Para hoje"); a calculadora desce, recolhida em "Quanto custa outra obra?", e abre com um toque. Sem obra, a
  // calculadora continua no alto.
  const obraPrimeiro = Boolean(comCalculadora && painel);
  const calcAberta = !obraPrimeiro || calculadoraAbertaNaVisita || medidaChegando();
  const calculadora = comCalculadora ? htmlDaCalculadora(entrada, modelos, lazer) : '';
  const calcRecolhida = obraPrimeiro ? html`<section class="calc-outra" data-calc-outra${calcAberta ? cru(' data-aberta') : ''}>
    <button class="calc-outra-abrir" type="button" data-acao="calc-abrir" aria-expanded="${calcAberta ? 'true' : 'false'}"${calcAberta ? cru(' hidden') : ''}>
      <span class="azulejo g-obras calc-outra-icone">${icone('calculadora')}</span>
      <span class="calc-outra-texto"><strong>Quanto custa outra obra?</strong><span>Ponha as medidas e veja na hora.</span></span>
      ${icone('avancar')}
    </button>
    <div data-calc-outra-corpo${calcAberta ? '' : cru(' hidden')}>${calculadora}</div>
  </section>` : '';
  ctx.mostrar(html`<div class="pilha inicio-banco" data-inicio${comCalculadora ? cru(' data-com-calculadora') : ''}${obraPrimeiro ? cru(' data-obra-primeiro') : ''}>
    ${obraPrimeiro ? painel : (comCalculadora ? calculadora : painel)}
    ${obraPrimeiro ? blocoParaHoje(cartoes, linhas) : ''}
    ${obraPrimeiro ? lembretes : ''}
    ${carregandoConteudo}
    ${grade}
    ${comeco}
    ${cartaoDoPlano}
    ${obraPrimeiro ? '' : blocoParaHoje(cartoes, linhas)}
    ${obraPrimeiro ? '' : lembretes}
    ${calcRecolhida}
    ${conteudoNovo}
    <div data-nuvem-no-inicio hidden></div>
    <div data-sem-internet-no-inicio hidden></div>
    ${rodapeDeTeste}
  </div>`);
  porOProntoSemInternet(ctx);
  // Modo servidor: o selo do Prumo e o cartão "Guardar na nuvem" chegam depois, sem segurar a tela.
  if (auth.modoServidor()) {
    porOSeloDoPrumo();
    porOCartaoDaNuvem(ctx);
  }
  const totalParaHoje = cartoes.length + linhas.length;
  marcarSino(totalParaHoje);
  // Sem o olho na tela (o cartão não mostra valor), os números do cabeçalho aparecem.
  const tinhaOlho = olhoNaTela;
  olhoNaTela = Boolean(ctx.raiz.querySelector('[data-acao=olho]'));
  if (tinhaOlho !== olhoNaTela && numerosEscondidos()) aplicarOlho(olhoNaTela);
  if (comCalculadora) ligarCalculadora(ctx, { modelos, entrada, lazer });
  const abrirCalculadora = () => {
    const caixa = ctx.raiz.querySelector('[data-calc-outra]');
    if (!caixa || caixa.hasAttribute('data-aberta')) return false;
    calculadoraAbertaNaVisita = true;
    caixa.setAttribute('data-aberta', '');
    const corpo = caixa.querySelector('[data-calc-outra-corpo]');
    if (corpo) corpo.hidden = false;
    const botaoAbrir = caixa.querySelector('[data-acao=calc-abrir]');
    if (botaoAbrir) {
      botaoAbrir.setAttribute('aria-expanded', 'true');
      botaoAbrir.hidden = true;
    }
    return true;
  };
  // A frase da barra ("casa de 8 por 10") preenche a calculadora: recolhida, ela abre antes.
  const secaoDaCalc = ctx.raiz.querySelector('[data-calc-outra] [data-calculadora]');
  if (secaoDaCalc) secaoDaCalc.addEventListener(EVENTO_DE_PREENCHER, () => abrirCalculadora());
  vigiarOEspaco(ctx);

  // O aviso de conteúdo novo pode chegar depois da tela (a conferência usa a rede), e a carga do pacote pode
  // terminar depois dela: a tela se refaz sozinha, menos quando a pessoa está escrevendo.
  ctx.aoSair(conteudo.aoMudar(() => {
    if (ctx.raiz.isConnected && !temRascunho(ctx.raiz)) ctx.atualizar();
  }));

  ctx.acoes({
    ...acoesComuns(ctx),
    olho: tocarNoOlho,
    'trocar-obra': async () => {
      const id = await escolherObra({ todas, atualId: atual ? atual.obra.id : null });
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
    'sem-internet-visto': () => {
      semInternetVisto();
      const lugar = ctx.raiz.querySelector('[data-sem-internet-no-inicio]');
      if (lugar) {
        lugar.hidden = true;
        lugar.textContent = '';
      }
    },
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
    botao({ rotulo: 'Ver com o cliente de cada obra', href: '#obras-em-que-trabalho', tipo: 'texto', largo: true, icone: 'martelo', dados: { caminho: 'obras-em-que-trabalho' } }))}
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
  // Os 8 grupos da tela inicial (js/telas/grupo.js).
  ...rotasDosGrupos,
  { padrao: /^obras$/, titulo: 'Minhas obras', simulado: false, exemplo: false, render: (ctx) => renderObras(ctx) },
  // "Nova obra" da folha "Trocar": a mesma lista, já no campo da frase.
  { padrao: /^obras-nova$/, titulo: 'Obras', simulado: false, exemplo: false, render: (ctx) => renderObras(ctx, true) },
];
