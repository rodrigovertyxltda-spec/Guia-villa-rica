// Tijolos do app: a loja dos créditos de uso do app (seção "Planos e Tijolos do app").
// Saldo (grátis, do plano e comprados), uso do plano no ciclo, quanto custa cada ação, Tijolos do app avulsos e os
// planos com o preço sugerido em reais (mensal, semestral e anual), uso justo, regras e condições.
// Modelo de 12/12/2026 (dados/tijolos.json): 50 Tijolos do app grátis só no cadastro (vencem em 30 dias), 10
// orçamentos de obra nova por ciclo sem gastar para todo mundo, os do plano acumulam até 3 vezes o ciclo (a tela diz
// quando o teto cortou) e valem 90 dias depois do fim; os comprados nunca vencem. A tabela de antes (gratisPorMes)
// continua com os textos de antes. O fluxo de compra é escolher → resumo do pedido → pagamento → comprovante. Pix e
// cartão ainda não estão ligados ("em breve"): o pedido é liberado pela senha de liberação, conferida neste aparelho
// (js/servicos/pagamentos.js).
// NADA É COBRADO: o app não movimenta dinheiro. Todo número vem de dados/tijolos.json; esta tela não tem nenhum.
// Na tela, sempre "Tijolos do app"; toda quantidade de Tijolos do app vai com o ícone do tijolo (ui.tijolosComIcone).
// O que o app ainda não faz aparece com "em breve" (a marca da tabela, e toda ação que ainda não tem botão no app:
// regras.emBreveNaTela).
// A senha digitada não fica guardada em lugar nenhum: o campo é limpo assim que o pedido é enviado.
//
// MODO SERVIDOR (endereço do servidor preenchido na instalação; vazio, tudo segue como acima):
// - o saldo, o plano e o extrato vêm da conta no servidor; a última resposta fica guardada no aparelho e aparece sem
//   internet ("Atualizado às 14:32"); os Tijolos do app de antes de entrar ficam como histórico ("Antes de entrar");
// - comprar pede para entrar com o número; o pagamento é por Pix (código copia e cola, com "Copiar" e até quando vale)
//   ou cartão (abre a página segura do pagamento, fora do app), e a tela espera o servidor confirmar: "aguardando
//   pagamento", "pago", "não deu certo" ou "venceu". Não há senha de liberação;
// - o plano não se renova sozinho: "Cancelar o plano" explica até quando ele vale;
// - a tela não fica parada esperando a conta: sem resposta em TEMPOS_DO_SERVIDOR.telaMs, aparece o saldo guardado
//   ("Atualizando o saldo…") e a tela muda sozinha quando a resposta chega (ou diz que a conta não respondeu);
// - "Antes de entrar" mostra só o que foi registrado neste aparelho antes da hora em que a pessoa entrou;
// - as condições não dizem "em breve" para o que já funciona (Pix, cartão, cancelar pelo atendimento);
// - o selo "simulação" fica só quando o servidor diz que o pagamento é de demonstração.

import * as pagamentos from '../servicos/pagamentos.js';
import { contaAtiva } from '../sessao.js';
import { extrato, contexto, tabelaDeTijolos } from '../permissoes.js';
import {
  tabelaDeCustos, limitesDoPlanoNaTela, usoDoPlanoNaTela, textoDoMovimento, detalheDoMovimento, mensagemDeBoasVindas,
  TEXTO_DAS_CONSULTAS, TEXTO_DA_RESERVA_EM_UMA_LINHA, tijolosReservados,
  TEXTO_VALOR_A_DEFINIR, DIAS_DO_PERIODO, DIAS_DO_CICLO, assinaturaDoPedido, trocaDePlano, planoVigente,
  textoDoSaldoDoMes, textoDoSaldoComprado, tijolosGratisPorMes, parteDaAcao, textoComAsPartes, compraQueCobre, montarPedido,
  gratisSoNoCadastro, tijolosDoCadastro, linhasDoSaldoSeparado, franquiaDaAcao, regraDoAcumulo, nomeDaAcao,
} from '../nucleo/tijolos.js';
import * as tempo from '../tempo.js';
import { parteLigada } from '../instalacao.js';
import {
  html, botao, campo, cartao, secao, lista, linhaValor, nota, vazio, etiqueta, aviso, numero,
  dinheiro, data, dataHora, rotaDaTrava, esquecerRotaDaTrava, tijolosComIcone, comoFunciona, recadoJaLido, copiar, confirmar, icone,
  faltaDaCompra, esquecerFaltaDaCompra,
} from '../ui.js';
import { ladoComDuvida, linhaComDuvida } from './duvida.js';

/** Quantas linhas do extrato aparecem antes de "Ver o extrato inteiro". */
const LINHAS_DO_EXTRATO = 30;
/** Tamanho máximo do campo da senha de liberação (letras). */
const TAMANHO_DA_SENHA = 200;

const NOME_DO_PERIODO = Object.freeze({ mensal: 'mensal', semestral: 'semestral', anual: 'anual' });
const DIAS_MENSAL = DIAS_DO_PERIODO.mensal;
const DIAS_SEMESTRAL = DIAS_DO_PERIODO.semestral;
const DIAS_ANUAL = DIAS_DO_PERIODO.anual;

/** Como cada meio de pagamento aparece na tela ("só Pix", "Pix ou cartão"). */
const NOME_DO_MEIO = Object.freeze({ pix: 'Pix', cartao: 'cartão' });

/** Mensagens de quando o item escolhido não está (mais) na tabela. */
const FORA_DA_TABELA = Object.freeze({
  pacote: 'Esse pacote não está mais à venda. Escolha outro.',
  plano: 'Esse plano não está mais à venda. Escolha outro.',
});

// ações pagas uma vez por obra (a tela de planos diz "por obra" ao lado do nome)
const POR_OBRA = new Set(['projeto', 'planta3d']);
const AVISO_DO_TIJOLO = 'Tijolos do app são créditos de uso do app: só pagam recursos do próprio app. Não pagam loja nem equipe e não passam de uma pessoa para outra.';
const AVISO_SEM_COBRANCA = 'Nesta versão nada é cobrado: o app não movimenta dinheiro. Pix e cartão chegam em uma versão nova; até lá, o pedido é liberado pela senha de liberação.';
const AVISO_DAS_CONDICOES = 'Condições a validar antes da venda.';

/** Quando o plano começa a valer: na liberação por senha (sem servidor) ou no pagamento (modo servidor). */
const MOMENTO = Object.freeze({
  local: Object.freeze({ da: 'da liberação', na: 'na liberação', desde: 'desde a liberação', renovar: 'Renovar é liberar de novo' }),
  servidor: Object.freeze({ da: 'do pagamento', na: 'no pagamento', desde: 'desde o pagamento', renovar: 'Renovar é pagar de novo' }),
});

function momento(noServidor) {
  return noServidor ? MOMENTO.servidor : MOMENTO.local;
}

// O pedido em andamento (o que pagamentos.pedir() devolveu) e o comprovante do último pedido liberado.
// Ficam só na memória da página: o pedido não grava nada e não cobra nada até a liberação.
let pedidoAtual = null;
let comprovanteAtual = null;
// Conta que pediu o extrato inteiro nesta abertura do app (o redesenho da tela mantém a escolha).
let extratoInteiroDa = null;
// Modo servidor: a cobrança mostrada no pagamento ({ conta, pedido, cobranca, situacao, fresca }) e as páginas do
// extrato do servidor que a pessoa já pediu com "Ver mais" ({ conta, primeiro, movimentos, mais }). Só na memória.
let cobrancaNaTela = null;
let maisDoExtrato = null;
// Modo servidor: o pedido do saldo que ainda não voltou ({ conta, pedido, atrasado }) e a resposta que chegou depois
// que a tela já tinha aparecido com o saldo guardado ({ conta, t }). O redesenho usa a resposta sem pedir de novo.
let saldoPedido = null;
let saldoQueChegou = null;

/** A promessa, ou null se ela não terminar em `ms` (ela segue; a tela só não espera mais). */
function primeiroQueVier(promessa, ms) {
  let relogio = null;
  const prazo = new Promise((resolver) => {
    relogio = setTimeout(() => resolver(null), ms);
  });
  return Promise.race([promessa, prazo]).finally(() => clearTimeout(relogio));
}

/**
 * Modo servidor: o saldo da conta para a tela, sem deixar a tela parada. A resposta do servidor, se vier em
 * TEMPOS_DO_SERVIDOR.telaMs; senão o saldo guardado neste aparelho (atualizando: true, ou motivo 'atualizando' sem
 * cópia). Com `ctx`, quando a resposta atrasada chega e a tela ainda espera por ela (o marcador
 * [data-esperando-o-saldo]), a tela se desenha de novo com ela. Um pedido de cada vez: o redesenho enquanto espera não
 * pede de novo.
 */
async function saldoParaATela(ctx = null) {
  const conta = await pagamentos.contaDoServidor();
  if (saldoQueChegou && saldoQueChegou.conta === conta) {
    const { t } = saldoQueChegou;
    saldoQueChegou = null;
    return t;
  }
  saldoQueChegou = null;
  if (!conta) return pagamentos.tijolosDoServidor(); // sem servidor ou antes de entrar: responde na hora, sem pedido
  if (!saldoPedido || saldoPedido.conta !== conta) {
    const este = { conta, pedido: pagamentos.tijolosDoServidor(), atrasado: false, redesenhar: null };
    saldoPedido = este;
    este.pedido.then((t) => {
      if (saldoPedido === este) saldoPedido = null;
      if (este.atrasado && este.redesenhar && typeof document !== 'undefined' && document.querySelector('[data-esperando-o-saldo]')) {
        saldoQueChegou = { conta, t };
        este.redesenhar();
      }
    }, () => {
      if (saldoPedido === este) saldoPedido = null;
    });
  }
  const este = saldoPedido;
  if (ctx) este.redesenhar = () => ctx.atualizar();
  const t = await primeiroQueVier(este.pedido, pagamentos.temposDoServidor().telaMs);
  if (t) return t;
  este.atrasado = true;
  return pagamentos.tijolosGuardados();
}

/** Marcador da tela que mostra o saldo guardado enquanto a conta responde (a resposta redesenha a tela). */
function marcaDeEspera(t) {
  return (t && t.atualizando) || (t && !t.ok && t.motivo === 'atualizando');
}

/**
 * Começa um pedido de Tijolos do app avulsos ou de plano e guarda para o resumo e o pagamento.
 * Usado pela loja e pelo cartão "seu plano está acabando" da tela inicial (renovar é liberar de novo).
 * @param {{tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'}} escolha
 * @returns {Promise<object>} o que pagamentos.pedir() devolveu
 */
export async function comecarPedido(escolha) {
  const r = await pagamentos.pedir(escolha);
  if (r.ok) {
    pedidoAtual = r;
    comprovanteAtual = null;
  }
  return r;
}

/** Preço sugerido em reais, ou "valor a definir" enquanto a tabela não traz o valor (preço null). */
function valorSugerido(centavos) {
  return typeof centavos === 'number' && Number.isFinite(centavos) ? dinheiro(centavos) : TEXTO_VALOR_A_DEFINIR;
}

/** "1 Tijolo do app" ou "N Tijolos do app" (com separador de milhar). */
function tijolos(n) {
  return n === 1 ? '1 Tijolo do app' : `${numero(n, 0)} Tijolos do app`;
}

/** Texto com o ícone do tijolo na frente. */
function comIcone(texto) {
  return tijolosComIcone(0, texto);
}

function custoNaTela(n) {
  if (n === null || n === undefined) return 'a definir';
  return n === 0 ? 'sem custo' : tijolos(n);
}

/** Custo na tela: com Tijolos do app, com o ícone; "sem custo" e "a definir", só o texto. */
function custoComIcone(n) {
  return typeof n === 'number' && n > 0 ? tijolosComIcone(n) : custoNaTela(n);
}

/**
 * A ação aparece na loja? A Planta 3D e os vídeos dependem da chave planta3d de dados/instalacao.json (fora do MVP,
 * junção A2): desligada, somem da tabela de custos, do cartão do plano, do uso do plano e das plantas da obra.
 */
function naLoja(acao) {
  const parte = parteDaAcao(acao);
  return !parte || parteLigada(parte);
}

/** Um texto da tabela (regra, condição, o que entra no plano) sem falar da parte desligada (textosSemParte). */
function textoDaLoja(texto, tabela) {
  return textoComAsPartes(String(texto), tabela, parteLigada);
}

/** Marca "em breve" (etiqueta com o contraste normal do texto). */
function marcaEmBreve() {
  return html`<span class="selo etiqueta etiqueta-neutro" data-marca="em-breve">em breve</span>`;
}

function quantidadeNoExtrato(q) {
  if (q > 0) return `+${numero(q, 0)}`;
  if (q < 0) return `−${numero(-q, 0)}`;
  return '0';
}

function daConta(ctx, coisa) {
  return coisa && ctx.conta && coisa.conta === ctx.conta.id ? coisa : null;
}

function nomeComPeriodo(rotulo, tipo, periodo) {
  return tipo === 'plano' && periodo ? `${rotulo} · ${NOME_DO_PERIODO[periodo] || periodo}` : rotulo;
}

/** "O que é" no resumo e no comprovante: o pacote é uma quantidade de Tijolos do app, e vai com o ícone. */
function oQueE(rotulo, tipo, periodo) {
  const nome = nomeComPeriodo(rotulo, tipo, periodo);
  return tipo === 'pacote' || tipo === 'pacotes' ? comIcone(nome) : nome;
}

/** Quantos pacotes um pedido de pacotes tem ao todo (o mesmo pacote duas vezes conta duas). */
function pacotesDoPedido(p) {
  return p && Array.isArray(p.itens) ? p.itens.reduce((soma, x) => soma + (Number(x.vezes) || 0), 0) : 0;
}

/** "300 Tijolos do app (2 vezes)": o nome curto, com quantas vezes quando é mais de uma. */
function nomeComVezes(x) {
  return x.vezes > 1 ? `${x.nome} (${x.vezes} vezes)` : x.nome;
}

/**
 * Os pacotes de uma compra de vários pacotes, um por linha: o nome curto, os Tijolos do app e o preço sugerido
 * (no resumo do pedido, no comprovante e na compra que cobre o que falta).
 * @param {{nome: string, vezes: number, tijolos: number, preco: number|null}[]} itens
 */
function linhasDosPacotes(itens) {
  return html`<div class="pilha-p" data-pacotes-da-compra>${itens.map((x) => linhaValor(
    nomeComVezes(x),
    comIcone(`${tijolos(x.tijolos * x.vezes)} · ${valorSugerido(typeof x.preco === 'number' ? x.preco * x.vezes : null)}`),
  ))}</div>`;
}

/**
 * "Pagamento: só Pix (em breve)", "Pagamento: Pix ou cartão (em breve)": como o pedido vai poder ser pago quando o
 * pagamento de verdade for ligado. No modo servidor, sem o "(em breve)". Vazio sem meio.
 */
function textoDoPagamento(meios, emBreve = true) {
  const nomes = (Array.isArray(meios) ? meios : []).filter((m) => Object.hasOwn(NOME_DO_MEIO, m)).map((m) => NOME_DO_MEIO[m]);
  if (!nomes.length) return '';
  return `Pagamento: ${nomes.length === 1 ? `só ${nomes[0]}` : nomes.join(' ou ')}${emBreve ? ' (em breve)' : ''}`;
}

/**
 * O plano da conta em uma linha. Sem plano: na tela que tem a tabela de custos (#tijolos), "da tabela abaixo"; nas
 * outras, o link para "Quanto custa cada ação".
 */
function textoDoPlano(s, { comTabela = true } = {}) {
  if (s.plano === 'nenhum') {
    if (s.venceuEm) return `O seu plano valeu até ${data(s.venceuEm)}. As ações voltaram a custar Tijolos do app; tudo o que já está registrado continua aberto.`;
    return comTabela
      ? 'Sem plano: cada ação que custa gasta os Tijolos do app da tabela abaixo.'
      : html`Sem plano: cada ação que custa gasta Tijolos do app. Veja <a href="#tijolos" data-quanto-custa>Quanto custa cada ação</a>.`;
  }
  // Plano que saiu da venda: continua até o fim do que foi pago e não se renova. A tela não repete o nome dele.
  const nome = s.antigo ? 'Plano antigo' : s.nome;
  const partes = [s.periodo ? `${nome} · ${NOME_DO_PERIODO[s.periodo] || s.periodo}` : nome];
  if (s.ate) partes.push(`vale até ${data(s.ate)}`);
  if (typeof s.dias === 'number') {
    if (s.dias === 0) partes.push('acaba hoje');
    else partes.push(s.dias === 1 ? 'falta 1 dia' : `faltam ${s.dias} dias`);
  }
  return partes.join(' · ');
}

// Modo servidor: o pagamento e o cancelamento já funcionam, então as linhas da tabela que começam com
// "<assunto>: em breve." trocam essa frase pelo que vale de fato; o resto da linha (prazos, valores) fica como está.
const EM_BREVE_NO_INICIO = /^([^.:]+):\s*em breve\.\s*/i;
const COMO_E_NO_SERVIDOR = Object.freeze([
  Object.freeze({ assunto: /^cancelar/i, texto: 'Cancelar o plano: pelo atendimento do app. O plano não se renova sozinho.' }),
  Object.freeze({ assunto: /^(pix|cart[aã]o)/i, texto: 'Pagamento por Pix ou cartão, aqui no app.' }),
]);

/**
 * As condições da tabela como valem no modo servidor: sem "em breve" para o que já funciona (Pix, cartão, cancelar).
 * Linha que diz "em breve" de outra coisa sai da lista (no modo servidor ela não descreve o app). Puro.
 * @param {string[]} condicoes
 * @returns {string[]}
 */
export function condicoesNoServidor(condicoes) {
  const saida = [];
  for (const linha of Array.isArray(condicoes) ? condicoes : []) {
    const t = String(linha);
    const m = EM_BREVE_NO_INICIO.exec(t);
    if (!m) {
      if (!/em breve/i.test(t)) saida.push(t);
      continue;
    }
    const troca = COMO_E_NO_SERVIDOR.find((x) => x.assunto.test(m[1].trim()));
    if (!troca) continue;
    const resto = t.slice(m[0].length).trim();
    saida.push(resto ? `${troca.texto} ${resto}` : troca.texto);
  }
  return saida;
}

/** Condições da tabela, com o aviso de que ainda vão ser validadas antes da venda. */
function secaoDasCondicoes(tabela, noServidor = false) {
  const daTabela = Array.isArray(tabela && tabela.condicoes) ? tabela.condicoes.map((x) => textoDaLoja(x, tabela)) : [];
  const condicoes = noServidor ? condicoesNoServidor(daTabela) : daTabela;
  return secao('Condições', html`<div class="pilha-p" data-condicoes>
    ${nota({ tipo: 'alerta', titulo: AVISO_DAS_CONDICOES, texto: noServidor ? 'Ainda podem mudar.' : 'Ainda podem mudar. Nesta versão nada é cobrado.' })}
    ${condicoes.length ? comoFunciona(html`<ul class="tijolos-incluso">${condicoes.map((t) => html`<li>${t}</li>`)}</ul>`, { titulo: 'Ver as condições' }) : html`<p class="mudo">Condições a definir.</p>`}
  </div>`, undefined, 'prancheta');
}

// ───────────────────────── #tijolos: saldo, uso do plano, custos, extrato, regras ─────────────────────────

/** O que o plano já usou no ciclo: "3 de 5 usadas · renova em 24/01", uma linha por ação com limite. */
function blocoDoUso(situacao, tabela, perm) {
  const ciclo = perm.ciclo;
  if (situacao.plano === 'nenhum' || !ciclo) return '';
  const linhas = usoDoPlanoNaTela(situacao.plano, tabela, perm.usoNoCiclo, ciclo).filter((l) => naLoja(l.acao));
  const qual = ciclo.total && ciclo.total > 1 ? `Ciclo ${ciclo.numero} de ${ciclo.total}` : 'Ciclo do plano';
  return html`<div class="tijolos-uso" data-uso-do-plano data-ciclo="${ciclo.numero}">
    <p class="rotulo">${qual}: ${data(ciclo.inicio)} a ${data(ciclo.fim)}</p>
    ${linhas.length
    ? linhas.map((l) => html`<div class="linha-valor" data-uso-de="${l.acao}"><span class="mudo">${l.incluida ? `${l.nome} (incluídas)` : l.nome}${l.emBreve ? html` ${marcaEmBreve()}` : ''}</span><span class="linha-valor-lado"><strong>${l.texto}</strong></span></div>`)
    : html`<p class="mudo pequeno">Este plano não tem limite por ciclo.</p>`}
  </div>`;
}

/**
 * "em breve" (a tabela marca, ou o app ainda não tem o botão da ação) e "só depois da primeira compra". Com descrição,
 * o "em breve" vai no fim dela, na mesma linha do que a descrição promete (veja descricaoDoCusto).
 */
function marcasDoCusto(c) {
  const marcas = [];
  if (c.emBreve) marcas.push(marcaEmBreve());
  if (c.soDepoisDaPrimeiraCompra) marcas.push(html`<span class="selo etiqueta etiqueta-alerta" data-marca="primeira-compra">só depois da primeira compra</span>`);
  return marcas.length ? html`<span class="selos">${marcas}</span>` : '';
}

/**
 * A descrição da ação, fechada em "O que é" (tela mais leve, 12/12/2026): a linha mostra o nome, o custo e o "com
 * plano"; o "em breve" fica à vista, nos selos (marcasDoCusto).
 */
function descricaoDoCusto(c) {
  if (!c.descricao) return '';
  return html`<details class="tijolos-custo-mais"><summary>O que é</summary><span class="lista-sub" data-descricao-do-custo>${c.descricao}</span></details>`;
}

/**
 * O uso justo por ciclo de cada ação, nos planos à venda: { estimativa: 10, ... } (o primeiro plano que limita a ação).
 */
function usoJustoDosPlanos(planos, tabela) {
  const vezes = {};
  for (const p of planos) {
    for (const l of limitesDoPlanoNaTela(p.id, tabela)) {
      if (!Object.hasOwn(vezes, l.acao)) vezes[l.acao] = l.vezes;
    }
  }
  return vezes;
}

/**
 * "Com plano: sem gastar, até 10 por ciclo" (uso justo); "Sempre em Tijolos do app, com ou sem plano" quando o plano
 * não muda o custo; "Com plano: 30 Tijolos do app" quando muda; na planta 3D de um plano que inclua plantas, "; no
 * <plano>, 2 por ciclo sem custo" (as incluídas de cada plano, da tabela).
 */
function custoComPlano(c, usoJusto) {
  const incluidas = (c.incluidas || []).map((i) => `no ${i.nome}, ${i.vezes} por ciclo sem custo`);
  const fim = incluidas.length ? `; ${incluidas.join('; ')}` : '';
  if (typeof c.custoAssinante === 'number' && c.custoAssinante > 0 && c.custoAssinante === c.custo) {
    return `Sempre em Tijolos do app, com ou sem plano${fim}`;
  }
  const vezes = usoJusto && Object.hasOwn(usoJusto, c.acao) ? usoJusto[c.acao] : null;
  const semGastar = c.custoAssinante === 0 && vezes ? `sem gastar, até ${vezes} por ciclo (uso justo)` : custoNaTela(c.custoAssinante);
  const texto = `Com plano: ${semGastar}${fim}`;
  // Com Tijolos do app no texto, a linha inteira vai com o ícone (o texto fica junto, numa linha só).
  return typeof c.custoAssinante === 'number' && c.custoAssinante > 0 ? comIcone(texto) : texto;
}

/**
 * As duas linhas do saldo: "Do mês: 35 · renovam em 05/01, não acumulam" e "Comprados: 100 · não vencem".
 * @param {object} perm o que permissoes.contexto devolveu
 */
function linhasDoSaldo(perm) {
  const separado = { doMes: perm.saldoDoMes, comprados: perm.saldoComprado, lotes: perm.lotes };
  // Modelo de 12/12/2026: grátis, do plano e comprados, cada um com até quando vale (sem "do mês").
  if (gratisSoNoCadastro(perm.tabela)) {
    return html`<div class="tijolos-divisao" data-saldo-dividido>
      ${linhasDoSaldoSeparado(separado).map((l) => html`<p data-saldo-linha="${l.chave}" data-quantidade="${l.quantidade}">${l.texto}</p>`)}
    </div>`;
  }
  return html`<div class="tijolos-divisao" data-saldo-dividido>
    <p data-saldo-do-mes="${perm.saldoDoMes}">${textoDoSaldoDoMes(separado, perm.renovaEm)}</p>
    <p data-saldo-comprado="${perm.saldoComprado}">${textoDoSaldoComprado(separado)}</p>
  </div>`;
}

/** "Quanto custa cada ação": a tabela de custos, com o que muda com plano. */
function secaoDosCustos(tabela, planos) {
  const custos = tabelaDeCustos(tabela).filter((c) => naLoja(c.acao));
  const usoJusto = usoJustoDosPlanos(planos, tabela);
  return secao('Quanto custa cada ação', html`
    <p class="explica">Em Tijolos do app. Valores sugeridos.</p>
    <ul class="lista tijolos-custos" data-custos>
      ${custos.map((c) => html`<li><div class="lista-item" data-acao-de-custo="${c.acao}">
        <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${c.nome}</span>
          <span class="lista-sub" data-custo-com-plano>${custoComPlano(c, usoJusto)}</span>
          ${marcasDoCusto(c)}
          ${descricaoDoCusto(c)}</span>
          <span class="lista-lado" data-custo="${c.custo === null ? '' : c.custo}">${custoComIcone(c.custo)}</span></span>
      </div></li>`)}
      <li><div class="lista-item" data-acao-de-custo="ver-e-registrar"><span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">Ver a obra e registrar o dia a dia</span>
        <span class="lista-sub">Compra feita, foto, presença, pagamento, backup e reabrir um arquivo já gerado</span></span>
        <span class="lista-lado">sem custo</span></span></div></li>
    </ul>
    ${parteLigada('rede') ? html`<p class="mudo pequeno" data-linha-das-consultas>${TEXTO_DAS_CONSULTAS}</p>
    <p class="mudo pequeno" data-linha-da-reserva>${TEXTO_DA_RESERVA_EM_UMA_LINHA}</p>` : ''}`, ladoComDuvida('', 'tijolos', { rotulo: 'os Tijolos do app' }), 'tabela');
}

/** As regras e a explicação maior, em "Como funciona?" (fechado). */
function comoFuncionamOsTijolos(tabela) {
  const regras = Array.isArray(tabela.regras) ? tabela.regras.map((t) => textoDaLoja(t, tabela)) : [];
  return comoFunciona(html`
    <p>O saldo é a soma do extrato.</p>
    <p>Com plano, o que diz "sem gastar" sai sem gastar Tijolos do app até o uso justo do ciclo; depois, gasta como sem plano.</p>
    <p>${gratisSoNoCadastro(tabela) ? 'O app gasta primeiro os grátis, depois os do plano e por último os comprados.' : 'O app gasta primeiro os Tijolos do app do mês e depois os comprados.'}</p>
    <p>Sem Tijolos do app você continua vendo tudo e registrando o dia a dia. Só as ações que custam ficam travadas.</p>
    ${regras.length ? html`<p class="forte">Regras</p><ul class="tijolos-incluso" data-regras>${regras.map((t) => html`<li>${t}</li>`)}</ul>` : ''}`);
}

/** Uma linha do extrato (do aparelho ou do servidor: o movimento tem o mesmo formato). */
function linhaDoExtrato(m, tabela) {
  const detalhe = detalheDoMovimento(m, tabela);
  const sub = [dataHora(m.criadoEm), detalhe, m.tipo === 'gasto' && m.quemNome ? `por ${m.quemNome}` : ''].filter(Boolean).join(' · ');
  return {
    titulo: textoDoMovimento(m, tabela),
    sub,
    lado: comIcone(quantidadeNoExtrato(Number(m.quantidade) || 0)),
    dados: { movimento: m.id, liberacao: m.liberacao || '', tipo: m.tipo },
  };
}

async function renderInicio(ctx) {
  if (await pagamentos.modoServidor()) return renderInicioDoServidor(ctx);
  ctx.observar(['tijolos', 'contas']);
  const [perm, movimentos, situacao, planos] = await Promise.all([contexto(null), extrato(ctx.conta.id), pagamentos.situacao(), pagamentos.planos()]);
  const { tabela, saldo } = perm;
  const inteiro = extratoInteiroDa === ctx.conta.id;
  const visiveis = inteiro ? movimentos : movimentos.slice(0, LINHAS_DO_EXTRATO);
  const mensagem = mensagemDeBoasVindas(tabela);

  // Reservados para consultas: já fora do saldo (a reserva é um movimento do extrato), numa linha.
  const reservados = tijolosReservados(movimentos);

  const cartaoDoSaldo = cartao({
    destaque: true,
    titulo: 'Seu saldo',
    icone: 'tijolos',
    conteudo: html`<p class="numero-grande tijolos-saldo" data-saldo-da-loja="${saldo}">${comIcone(tijolos(saldo))}</p>
      ${linhasDoSaldo(perm)}
      ${reservados ? html`<p class="mudo pequeno" data-saldo-reservado="${reservados}">${tijolos(reservados)} ${reservados === 1 ? 'reservado' : 'reservados'} para consultas, já fora do saldo.</p>` : ''}
      <div class="tijolos-plano" data-plano="${situacao.plano}">
        <p class="rotulo">Plano</p>
        <p data-texto-do-plano>${textoDoPlano(situacao)}</p>
        ${blocoDoUso(situacao, tabela, perm)}
      </div>`,
    rodape: html`<div class="acoes tijolos-acoes">${botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar', icone: 'tijolo', largo: true })}${botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario', largo: true })}</div>`,
  });

  // A mensagem da tabela (o que os Tijolos do app grátis do mês dão para fazer), para quem não tem plano valendo.
  // Quem já leu toca em "Entendi" e ela some (lembrado por conta).
  const boasVindas = mensagem && !perm.assinante && !recadoJaLido('tijolos-gratis-do-mes')
    ? html`<div data-boas-vindas>${nota({ tipo: 'ok', titulo: gratisSoNoCadastro(tabela) ? 'Tijolos do app grátis no cadastro.' : 'Tijolos do app grátis todo mês.', texto: mensagem, entendi: 'tijolos-gratis-do-mes' })}</div>` : '';

  const tabelaDeAcoes = secaoDosCustos(tabela, planos);

  const linhas = visiveis.map((m) => linhaDoExtrato(m, tabela));
  const verTudo = !inteiro && movimentos.length > LINHAS_DO_EXTRATO
    ? botao({ rotulo: 'Ver o extrato inteiro', acao: 'extrato-inteiro', tipo: 'texto', largo: true }) : '';
  const secaoDoExtrato = secao('Extrato', movimentos.length
    ? html`<div data-extrato>${lista(linhas)}</div>${verTudo}`
    : vazio({ icone: 'tijolos', titulo: 'Nenhum movimento ainda', texto: 'Os Tijolos do app que entram e saem aparecem aqui.', pequeno: true, acoes: botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario' }) }), undefined, 'tijolos');

  // As regras e a explicação maior ficam em "Como funciona?", fechado.
  const comoFuncionam = comoFuncionamOsTijolos(tabela);

  // Como num app de banco: o saldo, o extrato e, depois, quanto custa cada ação.
  ctx.mostrar(html`${cartaoDoSaldo}${boasVindas}${secaoDoExtrato}${tabelaDeAcoes}${secaoDasCondicoes(tabela)}
    ${nota({ tipo: 'info', texto: AVISO_DO_TIJOLO })}
    ${comoFuncionam}`);

  ctx.acoes({
    'extrato-inteiro': () => {
      extratoInteiroDa = ctx.conta.id;
      ctx.atualizar();
    },
  });
  return undefined;
}

// ───────────────────────── #tijolos no modo servidor ─────────────────────────

/** "Atualizado às 14:32" (hoje) ou "Atualizado em 05/12/2026 14:32". */
function textoDaAtualizacao(instante) {
  const quando = dataHora(instante);
  if (quando === '—') return '';
  return tempo.diaLocal(instante) === tempo.diaLocal() ? `Atualizado às ${quando.split(' ').pop()}` : `Atualizado em ${quando}`;
}

/**
 * Para comprar (e usar os Tijolos do app no modo servidor), a pessoa entra com o número. Sem conta, os grátis deste
 * aparelho não aparecem (nunca valem no modo servidor): o cartão diz quantos a conta ganha no cadastro (com o CPF,
 * uma vez por pessoa) ou, na tabela de antes, por mês.
 */
function cartaoParaEntrar(tabela) {
  const noCadastro = tijolosDoCadastro(tabela);
  const porMes = !noCadastro && tabela && Number.isInteger(tabela.gratisPorMes) && tabela.gratisPorMes > 0 ? tabela.gratisPorMes : 0;
  return html`<div data-entrar-para-comprar>${cartao({
    destaque: true,
    titulo: 'Seus Tijolos do app',
    conteudo: html`<p>Para comprar e usar os Tijolos do app, entre com o seu número. Assim eles ficam na sua conta, mesmo se trocar de celular.</p>
      ${noCadastro ? html`<p data-gratis-ao-entrar="${noCadastro}">Ao entrar, você ganha ${noCadastro} Tijolos do app grátis, uma vez por pessoa (com o CPF).</p>` : ''}
      ${porMes ? html`<p data-gratis-ao-entrar="${porMes}">Você ganha ${porMes} Tijolos do app por mês ao entrar.</p>` : ''}`,
    rodape: html`<div class="acoes tijolos-acoes">${botao({ rotulo: 'Entrar com o número', acao: 'entrar-com-numero', icone: 'celular', largo: true })}${botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario', largo: true })}</div>`,
  })}</div>`;
}

/** O título do aviso quando o saldo não veio da conta agora. */
const TITULO_SEM_SALDO = Object.freeze({
  'sem-internet': 'Sem internet agora.',
  'sem-resposta': 'A sua conta não respondeu agora.',
  atualizando: 'Buscando o seu saldo…',
});

/** Sem resposta do servidor e sem cópia guardada neste aparelho (ou ainda esperando a primeira resposta). */
function cartaoSemSaldo(motivo) {
  const esperando = motivo === 'atualizando';
  return html`<div data-saldo-sem-resposta="${motivo}"${esperando ? html` data-esperando-o-saldo` : ''}>${cartao({
    destaque: true,
    titulo: 'Seu saldo',
    conteudo: nota({
      tipo: esperando ? 'info' : 'alerta',
      titulo: TITULO_SEM_SALDO[motivo] || 'Não deu para ver o saldo agora.',
      texto: esperando ? 'O saldo aparece aqui assim que a sua conta responder.' : 'O saldo aparece aqui quando o app conseguir falar com a sua conta.',
    }),
    rodape: esperando ? '' : botao({ rotulo: 'Tentar de novo', acao: 'atualizar-saldo', icone: 'recarregar', tipo: 'secundario', largo: true }),
  })}</div>`;
}

/** O saldo da conta no servidor (ou a cópia guardada neste aparelho, sem internet). */
function cartaoDoSaldoDoServidor(t, tabela, situacao) {
  const r = t.resumo;
  const quando = textoDaAtualizacao(t.atualizadoEm);
  let guardado = '';
  if (t.daCopia && t.atualizando) {
    guardado = html`<div data-saldo-guardado data-esperando-o-saldo>${nota({
      tipo: 'info',
      titulo: 'Atualizando o saldo…',
      texto: 'Este é o saldo guardado neste aparelho. Ele muda aqui assim que a sua conta responder.',
    })}</div>`;
  } else if (t.daCopia) {
    let titulo = 'Não deu para atualizar agora.';
    if (t.semInternet) titulo = 'Sem internet agora.';
    else if (t.semResposta) titulo = 'A sua conta não respondeu agora.';
    guardado = html`<div data-saldo-guardado>${nota({
      tipo: 'alerta',
      titulo,
      texto: 'Este é o saldo guardado neste aparelho. Ele se atualiza quando o app voltar a falar com a sua conta.',
    })}</div>`;
  }
  return cartao({
    destaque: true,
    titulo: 'Seu saldo',
    sub: quando,
    conteudo: html`<p class="numero-grande tijolos-saldo" data-saldo-da-loja="${r.saldo.usavel}" data-saldo-do-servidor="${r.saldo.usavel}">${comIcone(tijolos(r.saldo.usavel))}</p>
      ${gratisSoNoCadastro(tabela) ? html`<div class="tijolos-divisao" data-saldo-dividido>
        ${linhasDoSaldoSeparado(r.saldo).map((l) => html`<p data-saldo-linha="${l.chave}" data-quantidade="${l.quantidade}">${l.texto}</p>`)}
      </div>` : html`<div class="tijolos-divisao" data-saldo-dividido>
        <p data-saldo-do-mes="${r.saldo.doMes}">${textoDoSaldoDoMes(r.saldo, r.renovaEm)}</p>
        <p data-saldo-comprado="${r.saldo.comprados}">${textoDoSaldoComprado(r.saldo)}</p>
      </div>`}
      ${guardado}
      <div class="tijolos-plano" data-plano="${situacao.plano}">
        <p class="rotulo">Plano</p>
        <p data-texto-do-plano>${textoDoPlano(situacao)}</p>
        ${blocoDoUso(situacao, tabela, { ciclo: r.ciclo, usoNoCiclo: r.usoNoCiclo })}
      </div>`,
    rodape: html`<div class="acoes tijolos-acoes">${botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar', icone: 'tijolo', largo: true })}${botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario', largo: true })}</div>`,
  });
}

/** A cobrança que ficou esperando o pagamento (a pessoa saiu da tela ou fechou o app). */
function avisoDaCobranca(pendente) {
  if (!pendente || pendente.situacao !== 'aguardando') return '';
  const { cobranca } = pendente;
  const meio = NOME_DO_MEIO[cobranca.meio] || 'pagamento';
  return html`<div data-cobranca-pendente="${cobranca.id}">${cartao({
    titulo: 'Pagamento aguardando',
    sub: `${meio}${Number.isInteger(cobranca.valor) ? ` · ${dinheiro(cobranca.valor)}` : ''}`,
    selos: etiqueta('aguardando pagamento', 'alerta'),
    rodape: botao({ rotulo: 'Ver o pagamento', href: '#tijolos-pagamento', icone: 'avancar', largo: true }),
  })}</div>`;
}

/** O extrato da conta no servidor, com "Ver mais" (o servidor manda uma página de cada vez). */
function secaoDoExtratoDoServidor(t, tabela) {
  const base = t.extrato;
  const primeiro = base.movimentos.length ? base.movimentos[0].id : '';
  const extra = maisDoExtrato && maisDoExtrato.conta === t.conta && maisDoExtrato.primeiro === primeiro ? maisDoExtrato : null;
  const movimentos = [...base.movimentos, ...(extra ? extra.movimentos : [])];
  const mais = extra ? extra.mais : base.mais;
  const verMais = mais && !t.daCopia ? botao({ rotulo: 'Ver mais', acao: 'extrato-mais', tipo: 'texto', largo: true }) : '';
  return {
    movimentos,
    primeiro,
    extra,
    html: secao('Extrato', movimentos.length
      ? html`<div data-extrato data-extrato-do-servidor>${lista(movimentos.map((m) => linhaDoExtrato(m, tabela)))}</div>${verMais}`
      : vazio({ icone: 'tijolo', titulo: 'Nenhum movimento ainda', texto: 'Os Tijolos do app que entram e saem da sua conta aparecem aqui.' })),
  };
}

/**
 * Os Tijolos do app deste aparelho de antes de entrar com o número: só histórico (o saldo que vale é o da conta).
 * Só o que foi registrado antes da hora em que a pessoa entrou (pagamentos.movimentosDeAntes).
 */
function secaoAntesDeEntrar(movimentos, tabela) {
  if (!movimentos.length) return '';
  return secao('Antes de entrar', html`<p class="explica">Tijolos do app deste aparelho de antes de entrar com o número. Ficam aqui só como histórico: o saldo que vale é o da sua conta.</p>
    <div data-extrato-de-antes>${lista(movimentos.slice(0, LINHAS_DO_EXTRATO).map((m) => linhaDoExtrato(m, tabela)))}</div>`);
}

/**
 * A oferta de volta (repescagem, modo servidor): quem parou de usar e voltou vê os Tijolos do app separados para ele.
 * Eles só entram quando a pessoa toca em "Pegar".
 */
function cartaoDaOfertaDeVolta(oferta) {
  if (!oferta) return '';
  return html`<div data-oferta-de-volta="${oferta.id}">${cartao({
    titulo: `${tijolos(oferta.bonus)} para você`,
    icone: 'tijolos',
    conteudo: html`<p>${oferta.texto}</p>`,
    rodape: botao({ rotulo: `Pegar os ${tijolos(oferta.bonus)}`, acao: 'pegar-oferta-de-volta', icone: 'tijolo', largo: true, dados: { oferta: oferta.id } }),
  })}</div>`;
}

/**
 * Ao abrir o app (modo servidor, com a conta): se houver oferta de volta, um aviso com o botão "Pegar" (uma vez por
 * oferta neste aparelho). A mesma oferta fica em Tijolos do app até vencer.
 */
export async function aoAbrir() {
  const { oferta } = await pagamentos.ofertaDeVolta();
  if (!oferta) return;
  const chave = 'oferta-de-volta-vista';
  const { local } = await import('../dados.js');
  if (local.ler(chave) === oferta.id) return;
  local.gravar(chave, oferta.id);
  aviso(oferta.texto, {
    tipo: 'info',
    duracao: 0,
    acao: {
      rotulo: 'Pegar',
      fn: async () => {
        const r = await pagamentos.pegarOfertaDeVolta(oferta.id);
        aviso(r.texto, { tipo: r.ok ? 'ok' : 'erro' });
      },
    },
  });
}

async function renderInicioDoServidor(ctx) {
  ctx.observar(['tijolos', 'contas']);
  const [t, tabela, doAparelho, entrouEm, planos, pendente, deVolta] = await Promise.all([
    saldoParaATela(ctx), tabelaDeTijolos(), extrato(ctx.conta.id), pagamentos.quandoEntrou(), pagamentos.planos(), pagamentos.cobrancaEmAndamento(),
    pagamentos.ofertaDeVolta(),
  ]);
  const antes = pagamentos.movimentosDeAntes(doAparelho, entrouEm);
  let topo;
  let doExtrato = null;
  if (t.ok) {
    topo = cartaoDoSaldoDoServidor(t, tabela, pagamentos.situacaoDoServidor(t.resumo, tabela));
    doExtrato = secaoDoExtratoDoServidor(t, tabela);
  } else if (t.motivo === 'sem-conta') {
    topo = cartaoParaEntrar(tabela);
  } else {
    topo = cartaoSemSaldo(t.motivo);
  }

  ctx.mostrar(html`${cartaoDaOfertaDeVolta(deVolta.oferta)}<div data-tijolos-do-servidor>${topo}</div>${avisoDaCobranca(pendente)}${doExtrato ? doExtrato.html : ''}
    ${t.motivo === 'sem-conta' ? '' : secaoAntesDeEntrar(antes, tabela)}${secaoDosCustos(tabela, planos)}${secaoDasCondicoes(tabela, true)}
    ${nota({ tipo: 'info', texto: AVISO_DO_TIJOLO })}
    ${comoFuncionamOsTijolos(tabela)}`);

  ctx.acoes({
    'entrar-com-numero': async () => {
      // A pessoa já tocou em "Entrar com o número": a folha abre direto no número, sem a frase de comprar
      // (conferência da etapa C: pedia duas vezes o que ela tinha acabado de pedir).
      if (await pagamentos.pedirParaEntrar('comprar', { direto: true })) ctx.atualizar();
    },
    'atualizar-saldo': () => ctx.atualizar(),
    'pegar-oferta-de-volta': async (el) => {
      el.disabled = true;
      const r = await pagamentos.pegarOfertaDeVolta(el.dataset.oferta);
      aviso(r.texto, { tipo: r.ok ? 'ok' : 'erro' });
      ctx.atualizar();
    },
    'extrato-mais': async (el) => {
      if (!doExtrato || !doExtrato.movimentos.length) return;
      el.disabled = true;
      const ultimo = doExtrato.movimentos[doExtrato.movimentos.length - 1];
      const r = await pagamentos.extratoDoServidor({ antes: ultimo.id });
      if (!r.ok) {
        el.disabled = false;
        aviso(r.motivo === 'sem-internet' ? 'Sem internet agora. Tente de novo quando ela voltar.' : 'Não deu para carregar agora. Tente de novo.', { tipo: 'erro' });
        return;
      }
      maisDoExtrato = { conta: t.conta, primeiro: doExtrato.primeiro, movimentos: [...(doExtrato.extra ? doExtrato.extra.movimentos : []), ...r.movimentos], mais: r.mais };
      ctx.atualizar();
    },
  });

  // Sem internet (ou sem resposta): quando a internet volta, a tela pergunta de novo.
  if (!t.ok || t.daCopia) {
    const aoVoltar = () => ctx.atualizar();
    window.addEventListener('online', aoVoltar);
    ctx.aoSair(() => window.removeEventListener('online', aoVoltar));
  }
  return undefined;
}

// ───────────────────────── #tijolos-comprar: Tijolos do app avulsos ─────────────────────────

/**
 * O alto da loja quando ela abre pela folha da consulta ("Faltam N: comprar Tijolos do app"): quanto falta e a compra
 * que cobre, já escolhida (regras.compraQueCobre: a mais barata com os pacotes da tabela, numa compra só e com uma
 * senha só). Sem pacote com preço, só a frase do que falta.
 */
function alvoDaCompra(falta, pedido) {
  const frase = falta.para === 'consulta' ? `Para esta consulta faltam ${tijolos(falta.falta)}.` : `Faltam ${tijolos(falta.falta)}.`;
  const varios = pedido ? pacotesDoPedido(pedido) > 1 : false;
  const compra = pedido ? cartao({
    titulo: varios ? 'A compra que cobre o que falta, numa compra só' : 'A compra que cobre o que falta',
    conteudo: html`
      ${linhasDosPacotes(pedido.itens)}
      ${linhaValor('Tijolos do app que entram', comIcone(tijolos(pedido.tijolos)))}
      ${linhaValor('Preço sugerido', valorSugerido(pedido.preco))}
      ${textoDoPagamento(pedido.pagamento) ? html`<p class="mudo pequeno">${textoDoPagamento(pedido.pagamento)}</p>` : ''}
      <p class="mudo pequeno">É a compra de menor preço com os Tijolos do app à venda${varios ? '; uma senha libera tudo' : ''}.</p>`,
    rodape: botao({ rotulo: 'Continuar com esta compra', acao: 'escolher-o-que-falta', icone: 'avancar', largo: true }),
  }) : '';
  return html`<div class="pilha" data-para-a-compra="${falta.para || ''}" data-falta="${falta.falta}">
    <p class="forte" data-frase-da-falta>${comIcone(frase)}</p>
    ${falta.para === 'consulta' ? html`<p class="mudo pequeno">Só Tijolos do app comprados ou do plano pagam consulta.</p>` : ''}
    ${compra}
  </div>`;
}

async function renderComprar(ctx) {
  const [avulsos, planos, tabela, noServidor] = await Promise.all([pagamentos.avulsos(), pagamentos.planos(), tabelaDeTijolos(), pagamentos.modoServidor()]);
  const gratis = tijolosGratisPorMes(tabela);
  const plano = planos[0] || null;
  // Veio da folha da consulta: a loja diz quanto falta e já traz a compra que cobre. Nessa entrada, os pacotes aparecem
  // pelo nome curto (sem o "dá N cotações") e qualquer escolha vira um pedido de pacotes.
  const falta = faltaDaCompra();
  const sugerida = falta ? compraQueCobre(falta.falta, tabela) : null;
  const pedidoSugerido = sugerida ? montarPedido({ tipo: 'pacotes', itens: sugerida.itens }, tabela) : null;
  const novo = gratisSoNoCadastro(tabela);
  const textoDaAssinatura = novo ? textoDaAssinaturaNova(planos, tabela) : [
    gratis ? `Sem plano, todo mês entram ${tijolos(gratis)} grátis, que não acumulam.` : '',
    plano ? `Com o ${plano.nome}, entram ${tijolos(plano.tijolosPorMes)} a cada ciclo de ${DIAS_DO_CICLO} dias${gratis ? ' no lugar deles' : ''}, e o dia a dia sai sem gastar, com uso justo.` : 'Com um plano, o dia a dia sai sem gastar, com uso justo.',
  ].filter(Boolean).join(' ');
  // Marco 5: o que as plantas da obra custam, com o texto da tabela (a primeira frase da descrição de cada uma:
  // "Planta completa com PDF, DXF e PNG: 30 Tijolos do app por obra" e "Planta 3D: 20 Tijolos do app por obra").
  // A planta 3D só aparece com a chave planta3d ligada (fora do MVP, js/instalacao.js).
  const plantas = tabelaDeCustos(tabela).filter((c) => ACOES_DAS_PLANTAS.includes(c.acao) && c.descricao && !c.emBreve && naLoja(c.acao))
    .sort((a, b) => ACOES_DAS_PLANTAS.indexOf(a.acao) - ACOES_DAS_PLANTAS.indexOf(b.acao))
    .map((c) => ({ acao: c.acao, texto: String(c.descricao).split('. ')[0].replace(/\.$/, '') }));
  const tituloDosAvulsos = pedidoSugerido ? 'Ou escolha outra quantidade' : 'Tijolos do app avulsos';
  ctx.mostrar(html`
    ${falta
    ? alvoDaCompra(falta, pedidoSugerido)
    : linhaComDuvida(html`<p class="mudo">Escolha quantos Tijolos do app você quer. Depois vem o resumo do pedido e o pagamento.</p>`, 'tijolos', { rotulo: 'comprar Tijolos do app' })}
    ${avulsos.length ? secao(tituloDosAvulsos, html`<div data-avulsos>${lista(avulsos.map((a) => ({
    titulo: falta ? a.nome : a.rotulo,
    sub: comIcone([tijolos(a.tijolos), textoDoPagamento(a.pagamento, !noServidor)].filter(Boolean).join(' · ')),
    lado: valorSugerido(a.preco),
    icone: 'tijolo',
    acao: 'escolher-avulso',
    dados: { item: a.id },
  })))}</div>
      <p class="mudo pequeno">${novo ? 'Preços sugeridos. Tijolos do app comprados não vencem e não têm teto. O app gasta primeiro os grátis, depois os do plano e por último os comprados.' : 'Preços sugeridos. Tijolos do app comprados não vencem. O app gasta primeiro os do mês e depois os comprados.'}</p>
      ${parteLigada('rede') ? html`<p class="mudo pequeno" data-linha-das-consultas>${TEXTO_DAS_CONSULTAS}</p>` : ''}
      ${parteLigada('loja') ? html`<p class="mudo pequeno" data-linha-da-loja>Na Loja do app, só os Tijolos comprados pagam material. ${novo ? 'Os grátis' : 'Os grátis do mês'}, os do plano e os de brinde não pagam loja.</p>` : ''}`, undefined, 'tijolos') : vazio({ icone: 'tijolos', titulo: 'Nenhum pacote de Tijolos do app à venda agora', pequeno: true, acoes: botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario' }) })}
    ${plantas.length ? secao('Plantas da obra', html`<div class="pilha-p" data-plantas-por-obra>
      <ul class="tijolos-incluso">${plantas.map((p) => html`<li data-planta-por-obra="${p.acao}">${comIcone(p.texto)}</li>`)}</ul>
      <p class="mudo pequeno">Sempre em Tijolos do app, com ou sem plano. Abrir de novo, trocar de opção ou mudar as medidas não gasta outra vez.</p>
    </div>`, undefined, 'compasso') : ''}
    ${secao('Assinatura', html`<div class="pilha-p"><p class="mudo" data-texto-da-assinatura>${textoDaAssinatura}</p>
      ${botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario', largo: true })}</div>`, undefined, 'cofrinho')}
    ${nota({ tipo: 'info', texto: AVISO_DO_TIJOLO })}`);

  const pedirEIr = async (escolha) => {
    const r = await comecarPedido(escolha);
    if (!r.ok) {
      aviso(FORA_DA_TABELA.pacote, { tipo: 'erro' });
      return;
    }
    ctx.ir('tijolos-pedido');
  };
  ctx.acoes({
    // Pela folha da consulta, o pacote da lista também sai como pedido de pacotes (o nome curto, sem "dá N cotações").
    'escolher-avulso': (el) => pedirEIr(falta ? { tipo: 'pacotes', itens: [{ item: el.dataset.item, vezes: 1 }] } : { tipo: 'pacote', item: el.dataset.item }),
    'escolher-o-que-falta': () => (pedidoSugerido ? pedirEIr({ tipo: 'pacotes', itens: sugerida.itens }) : undefined),
  });
}

// ───────────────────────── #tijolos-planos ─────────────────────────

/** As plantas da obra (Marco 5): a planta completa (ação 'projeto') e a planta 3D, na ordem em que a loja mostra. */
const ACOES_DAS_PLANTAS = Object.freeze(['projeto', 'planta3d']);

/** As ações que custam sempre Tijolos do app, com ou sem plano (o custo de assinante é o mesmo de quem não tem plano). */
function sempreEmTijolos(tabela) {
  return tabelaDeCustos(tabela).filter((c) => naLoja(c.acao) && typeof c.custoAssinante === 'number' && c.custoAssinante > 0 && c.custoAssinante === c.custo);
}

/** "O Plano Obra guarda até 300 Tijolos do app. Passou disso, o ciclo completa só até esse teto." */
function textoDoTetoNaLoja(p) {
  return `O ${p.nome} guarda até ${tijolos(p.teto)} do plano. Passou disso, o crédito do ciclo completa só até esse teto.`;
}

/** O plano sem uso justo próprio (Básico): o que sai sem gastar é só a franquia de todo mundo. */
function textoDoPlanoSemUsoJusto(tabela) {
  const vezes = franquiaDaAcao('estimativa', tabela);
  return vezes ? `Sem uso justo próprio: ${nomeDaAcao('estimativa', tabela).toLowerCase()} sai sem gastar até ${vezes} vezes por ciclo, como para todo mundo; o resto gasta Tijolos do app.` : 'Sem uso justo próprio: as ações gastam Tijolos do app.';
}

/** Sem plano (modelo de 12/12/2026): os grátis só no cadastro e a franquia. */
function textoSemPlano(tabela) {
  const noCadastro = tijolosDoCadastro(tabela);
  const vezes = franquiaDaAcao('estimativa', tabela);
  return [
    noCadastro ? `Sem plano: ${tijolos(noCadastro)} grátis no cadastro, uma vez, que valem ${DIAS_DO_CICLO} dias.` : 'Sem plano: nada entra sozinho.',
    vezes ? `O orçamento de obra nova sai sem gastar até ${vezes} vezes a cada ${DIAS_DO_CICLO} dias, com ou sem plano.` : '',
    'O resto sai dos Tijolos do app comprados, que não vencem.',
  ].filter(Boolean).join(' ');
}

/** "Assinatura" na loja (modelo de 12/12/2026): quanto cada plano dá por ciclo e que acumula até o teto. */
function textoDaAssinaturaNova(planos, tabela) {
  const lista = planos.map((p) => `${tijolos(p.tijolosPorMes)} no ${p.nome}`);
  const juntos = lista.length > 1 ? `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}` : lista[0] || '';
  const acumulo = regraDoAcumulo(tabela);
  return [
    juntos ? `Com plano, entram Tijolos do app a cada ciclo de ${DIAS_DO_CICLO} dias: ${juntos}.` : '',
    acumulo ? `Eles acumulam até ${acumulo.tetoEmMeses} vezes o que o plano dá por ciclo.` : '',
    textoSemPlano(tabela),
  ].filter(Boolean).join(' ');
}

function cartaoDoPlano(p, tabela, situacao, noServidor = false) {
  const m = momento(noServidor);
  const limites = limitesDoPlanoNaTela(p.id, tabela).filter((l) => naLoja(l.acao));
  const sempre = sempreEmTijolos(tabela);
  const meu = situacao.plano === p.id;
  const rotuloMensal = `${meu ? 'Renovar' : 'Assinar'} por ${DIAS_MENSAL} dias`;
  const rotuloSemestral = `${meu ? 'Renovar' : 'Assinar'} por ${DIAS_SEMESTRAL} dias`;
  const rotuloAnual = meu ? 'Renovar por 1 ano' : 'Assinar por 1 ano';
  // O teto (modelo de 12/12/2026): os do plano acumulam até lá, e a tela diz isso sem rodeio.
  const teto = Number.isInteger(p.teto) && p.teto > 0 ? `, acumulam até ${tijolos(p.teto)}` : '';
  const porCiclo = `${tijolos(p.tijolosPorMes)} a cada ciclo de ${DIAS_DO_CICLO} dias${p.tijolosVencem ? ', não acumulam' : teto}`;
  return html`<section class="cartao tijolos-plano-cartao${meu ? ' cartao-destaque' : ''}" data-plano-da-loja="${p.id}">
    <header class="cartao-topo"><div class="cartao-titulos"><h3>${p.nome}</h3><p class="mudo">${comIcone(porCiclo)}</p></div>
      ${meu ? html`<div class="selos">${etiqueta('seu plano', 'ok')}</div>` : ''}</header>
    <div class="cartao-corpo pilha-p">
      <div data-precos>
        ${linhaValor(`Mensal (${DIAS_MENSAL} dias)`, valorSugerido(p.preco))}
        ${p.semestral ? linhaValor(`Semestral (${DIAS_SEMESTRAL} dias)`, valorSugerido(p.precoSemestral)) : ''}
        ${linhaValor(`Anual (${DIAS_ANUAL} dias)`, valorSugerido(p.precoAnual))}
      </div>
      ${p.semestral && p.textoSemestral ? html`<p class="mudo pequeno" data-texto-semestral>${p.textoSemestral}</p>` : ''}
      ${p.textoAnual ? html`<p class="mudo pequeno" data-texto-anual>${p.textoAnual}</p>` : ''}
      ${teto ? html`<p class="mudo pequeno" data-teto-do-plano="${p.teto}">${textoDoTetoNaLoja(p)}</p>` : ''}
      ${p.incluso.length ? html`<ul class="tijolos-incluso">${p.incluso.map((t) => html`<li>${textoDaLoja(t, tabela)}</li>`)}</ul>` : ''}
      <div data-limites>${limites.length
    ? html`<p class="rotulo">Sem gastar, com uso justo por ciclo</p>${limites.map((l) => linhaValor(l.nome, html`até ${l.vezes} por ciclo${l.emBreve ? html` ${marcaEmBreve()}` : ''}`))}
          <p class="mudo pequeno">Passou do uso justo, a ação gasta os Tijolos do app de quem não tem plano, e o app pergunta antes. O uso justo renova a cada ${DIAS_DO_CICLO} dias ${m.desde} do plano.</p>`
    : html`<p class="mudo pequeno">${gratisSoNoCadastro(tabela) ? textoDoPlanoSemUsoJusto(tabela) : 'Sem limite por ciclo nas ações do plano.'}</p>`}</div>
      ${sempre.length ? html`<div data-sempre-em-tijolos><p class="rotulo">Sempre em Tijolos do app, com ou sem plano</p>${sempre.map((c) => linhaValor(html`${c.nome}${POR_OBRA.has(c.acao) ? ' por obra' : ''}${c.emBreve ? html` ${marcaEmBreve()}` : ''}`, custoComIcone(c.custo)))}</div>` : ''}
      <p class="mudo pequeno">Preço sugerido. Vale a partir ${m.da}.</p>
    </div>
    <footer class="cartao-rodape"><div class="acoes tijolos-acoes">
      ${botao({ rotulo: rotuloMensal, acao: 'escolher-plano', largo: true, dados: { plano: p.id, periodo: 'mensal' } })}
      ${p.semestral ? botao({ rotulo: rotuloSemestral, acao: 'escolher-plano', tipo: 'secundario', largo: true, dados: { plano: p.id, periodo: 'semestral' } }) : ''}
      ${botao({ rotulo: rotuloAnual, acao: 'escolher-plano', tipo: 'secundario', largo: true, dados: { plano: p.id, periodo: 'anual' } })}
    </div></footer>
  </section>`;
}

/** Quem tem um plano que saiu da venda: ele continua até o fim do que foi pago, e não se renova. */
function avisoDoPlanoAntigo(situacao) {
  if (!situacao.antigo) return '';
  return html`<div data-plano-antigo>${nota({ tipo: 'info', titulo: 'Você tem um plano antigo.', texto: `Ele ${situacao.ate ? `vale até ${data(situacao.ate)}` : 'continua valendo'}, com o que já dava. Ele saiu da venda e não se renova; quando acabar, você pode assinar o plano de hoje.` })}</div>`;
}

/**
 * Modo servidor: o plano não tem cobrança automática. "Cancelar o plano" explica até quando ele vale (e como pedir o
 * dinheiro de volta); só aparece com plano valendo.
 */
function secaoCancelarPlano(situacao) {
  if (situacao.plano === 'nenhum') return '';
  return secao('Cancelar o plano', html`<div class="pilha-p" data-cancelar-plano>
    <p class="mudo">O plano não se renova sozinho: nada é cobrado de novo sem você pagar. ${situacao.ate ? `Ele vale até ${data(situacao.ate)} e depois para.` : 'Ele para no fim do período pago.'}</p>
    ${botao({ rotulo: 'Cancelar o plano', acao: 'cancelar-plano', tipo: 'secundario', largo: true })}
  </div>`);
}

/** Modo servidor: o plano da conta no servidor, no formato de contas.assinatura (null sem plano ou antes de entrar). */
async function assinaturaDoServidor() {
  // Sem resposta da conta no prazo da tela, o plano guardado neste aparelho (a tela não fica parada).
  const t = await saldoParaATela();
  const p = t.ok ? t.resumo.plano : null;
  return p && p.plano !== 'nenhum' ? { plano: p.plano, periodo: p.periodo, desde: p.desde, ate: p.ate } : null;
}

async function renderPlanos(ctx) {
  ctx.observar(['contas']);
  const [tabela, planos, noServidor] = await Promise.all([tabelaDeTijolos(), pagamentos.planos(), pagamentos.modoServidor()]);
  let situacao;
  let esperando = false;
  if (noServidor) {
    const t = await saldoParaATela(ctx);
    esperando = marcaDeEspera(t);
    situacao = pagamentos.situacaoDoServidor(t.ok ? t.resumo : null, tabela);
  } else {
    situacao = await pagamentos.situacao();
  }
  const m = momento(noServidor);
  const gratis = tijolosGratisPorMes(tabela);
  const novo = gratisSoNoCadastro(tabela);
  const acumulo = regraDoAcumulo(tabela);
  ctx.mostrar(html`
    ${esperando ? html`<p class="mudo pequeno" data-esperando-o-saldo role="status">Atualizando o seu plano…</p>` : ''}
    <p class="mudo" data-texto-do-plano>${textoDoPlano(situacao, { comTabela: false })}</p>
    ${avisoDoPlanoAntigo(situacao)}
    ${planos.map((p) => cartaoDoPlano(p, tabela, situacao, noServidor))}
    ${secao('Uso justo', html`<div class="pilha-p" data-uso-justo-da-loja>
      <p class="mudo">Uso justo é quantas vezes por ciclo cada ação sai sem gastar no plano. Passou dele, a ação gasta Tijolos do app como sem plano, e o app pergunta antes.</p>
      ${novo ? html`<p class="mudo" data-sem-plano>${textoSemPlano(tabela)}</p>` : ''}
      ${!novo && gratis ? html`<p class="mudo" data-sem-plano>Sem plano: todo mês entram ${tijolos(gratis)} grátis, que não acumulam. Tudo o que custa sai deles e, depois, dos comprados, que não vencem.</p>` : ''}
    </div>`, ladoComDuvida('', 'tijolos', { rotulo: 'os planos' }), 'prancheta')}
    ${noServidor ? secaoCancelarPlano(situacao) : ''}
    ${secaoDasCondicoes(tabela, noServidor)}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      ${novo ? html`<li>O plano vale a partir ${m.da}: ${DIAS_MENSAL} dias no mensal, ${DIAS_SEMESTRAL} no semestral, ${DIAS_ANUAL} no anual.</li>
      <li>O uso justo e os Tijolos do app do plano contam por ciclo de ${DIAS_DO_CICLO} dias ${m.desde}; no semestral e no anual, os Tijolos do app do plano entram no começo de cada ciclo.</li>
      ${acumulo ? html`<li>Eles acumulam até ${acumulo.tetoEmMeses} vezes o que o plano dá por ciclo. Chegou nesse teto, o crédito do ciclo completa só até ele.</li>
      <li>No fim do prazo o plano volta para "nenhum" e as ações voltam a custar. Os Tijolos do app do plano que sobraram ainda valem ${acumulo.diasDepoisDoFim} dias; os seus dados nunca ficam presos.</li>` : ''}`
    : html`<li>O plano vale a partir ${m.da}: ${DIAS_MENSAL} dias no mensal, ${DIAS_ANUAL} no anual.</li>
      <li>O uso justo e os Tijolos do app do plano contam por ciclo de ${DIAS_DO_CICLO} dias ${m.desde}; no anual, os Tijolos do app do plano entram no começo de cada ciclo.</li>
      <li>Eles não acumulam: o que sobra vence no fim do ciclo.</li>
      <li>No fim do prazo o plano volta para "nenhum": voltam os Tijolos do app grátis do mês e as ações voltam a custar; os seus dados nunca ficam presos.</li>`}
      <li>${m.renovar}: o mesmo plano renovado antes do fim soma os dias novos ao fim do atual.</li>
    </ul>`)}`);

  ctx.acoes({
    'escolher-plano': async (el) => {
      const r = await comecarPedido({ tipo: 'plano', item: el.dataset.plano, periodo: el.dataset.periodo });
      if (!r.ok) {
        aviso(r.motivo === 'item-fora-da-tabela' ? FORA_DA_TABELA.plano : 'Este plano não está disponível agora.', { tipo: 'erro' });
        return;
      }
      ctx.ir('tijolos-pedido');
    },
    'cancelar-plano': async () => {
      const ate = situacao.ate ? data(situacao.ate) : '';
      const ok = await confirmar({
        titulo: 'Cancelar o plano?',
        texto: `O plano não tem cobrança automática: ele para sozinho${ate ? ` depois de ${ate}` : ' no fim do período pago'}, e nada é cobrado de novo. Até lá, ele continua valendo. Para pedir o dinheiro de volta, fale com o atendimento do app.`,
        sim: 'Entendi',
        nao: 'Voltar',
      });
      if (!ok) return;
      const r = await pagamentos.cancelarPlano();
      if (r.ok) {
        aviso(r.ate ? `Pronto. O plano não se renova: vale até ${data(r.ate)}.` : 'Pronto. O plano não se renova.', { tipo: 'ok' });
        return;
      }
      aviso(r.motivo === 'sem-internet' ? 'Sem internet agora. Tente de novo quando ela voltar.' : 'Você não tem plano valendo agora.', { tipo: r.motivo === 'sem-plano' ? 'info' : 'erro' });
    },
  });
}

// ───────────────────────── #tijolos-pedido: resumo ─────────────────────────

function semPedido() {
  return vazio({
    icone: 'tijolos',
    titulo: 'Nenhum pedido em andamento',
    texto: 'Escolha os Tijolos do app ou o plano para ver o resumo do pedido.',
    acoes: [botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar' }), botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario' })],
  });
}

/**
 * Renovação ou troca de plano: o que muda na conta se o pedido for liberado (ou pago) hoje. No modo servidor, o plano
 * de agora é o da conta no servidor.
 */
async function mudancaDoPlano(ctx, p) {
  if (p.tipo !== 'plano') return { renova: false, depois: null, troca: null };
  const hoje = tempo.diaLocal();
  const atual = p.servidor ? await assinaturaDoServidor() : (ctx.conta && ctx.conta.assinatura ? ctx.conta.assinatura : null);
  const depois = assinaturaDoPedido(p, hoje, atual);
  const renova = Boolean(depois) && planoVigente(atual, hoje) === p.item;
  const tabela = await tabelaDeTijolos();
  const troca = trocaDePlano(p, atual, hoje, tabela);
  // Plano que saiu da venda: a tela não repete o nome dele, diz "O seu plano antigo" (decisão do dono, 06/12/2026).
  const antigo = Boolean(troca) && !(tabela.planos || []).some((x) => x.id === troca.plano);
  return { renova, depois, troca: troca ? { ...troca, antigo } : null };
}

/** "Este plano troca o seu plano atual." (no resumo e no pagamento, logo acima do campo da senha). */
function avisoDeTroca(troca, noServidor = false) {
  if (!troca) return '';
  const m = momento(noServidor);
  return html`<div data-troca-de-plano>${nota({ tipo: 'alerta', titulo: 'Este plano troca o seu plano atual.', texto: `${troca.antigo ? 'O seu plano antigo' : troca.nome}${troca.ate ? `, que vale até ${data(troca.ate)},` : ''} deixa de valer ${m.na}. O novo plano vale a partir do dia ${m.da}.` })}</div>`;
}

/** Tijolos do app do pedido; no plano anual, "a cada 30 dias (12 vezes)". */
function textoDosTijolosDoPedido(p) {
  return p.tipo === 'plano' && p.ciclos && p.ciclos > 1
    ? `${tijolos(p.tijolos)} a cada ${DIAS_DO_CICLO} dias (${p.ciclos} vezes)`
    : tijolos(p.tijolos);
}

/** Tijolos do app do pedido, com o ícone. */
function tijolosDoPedido(p) {
  return comIcone(textoDosTijolosDoPedido(p));
}

async function renderPedido(ctx) {
  const p = daConta(ctx, pedidoAtual);
  if (!p) return semPedido();
  ctx.observar(['contas']);
  // Plano: renovar o mesmo plano que ainda vale soma os dias ao fim do atual; outro plano troca o atual (aviso).
  const [{ renova, depois, troca }, tabela] = await Promise.all([mudancaDoPlano(ctx, p), tabelaDeTijolos()]);
  const noServidor = p.servidor === true;
  let vale = '';
  if (p.tipo === 'plano' && p.dias) {
    vale = renova
      ? linhaValor('Vale', `mais ${p.dias} dias, depois do fim do plano atual (até ${data(depois.ate)})`)
      : linhaValor('Vale', `${p.dias} dias a partir ${momento(noServidor).da}`);
  }
  ctx.mostrar(html`
    <div data-resumo-do-pedido="${p.tipo}">${cartao({
    titulo: 'Resumo do pedido',
    conteudo: html`
        ${linhaValor('O que é', oQueE(p.rotulo, p.tipo, p.periodo))}
        ${p.tipo === 'pacotes' && pacotesDoPedido(p) > 1 ? linhasDosPacotes(p.itens) : ''}
        ${linhaValor(p.tipo === 'plano' ? 'Tijolos do app do plano' : 'Tijolos do app que entram', tijolosDoPedido(p))}
        ${vale}
        ${linhaValor('Preço sugerido', valorSugerido(p.preco))}
        ${p.tipo !== 'plano' && textoDoPagamento(p.pagamento) ? html`<p class="mudo pequeno" data-pagamento-do-pedido>${textoDoPagamento(p.pagamento, !noServidor)}</p>` : ''}
        ${linhaValor('Conta que recebe', noServidor ? 'sua conta' : (p.contaNome || 'sua conta'))}`,
  })}</div>
    ${renova ? html`<div data-renovacao>${nota({ tipo: 'info', texto: `Renovação: os dias que faltam no plano atual continuam valendo. O plano passa a valer até ${data(depois.ate)}.` })}</div>` : ''}
    ${avisoDeTroca(troca, noServidor)}
    ${p.tipo === 'plano' && p.incluso && p.incluso.length ? secao('O que entra no plano', html`<ul class="tijolos-incluso">${p.incluso.map((t) => html`<li>${textoDaLoja(t, tabela)}</li>`)}</ul>`) : ''}
    ${noServidor
    ? html`<p class="mudo">Os Tijolos do app entram na sua conta assim que o pagamento for confirmado.</p>`
    : html`<p class="mudo">Os Tijolos do app entram na conta de ${p.contaNome || 'quem pediu'}, neste app. Nada é cobrado nesta versão.</p>`}
    <div class="acoes">
      ${botao({ rotulo: 'Ir para o pagamento', href: '#tijolos-pagamento', icone: 'avancar', largo: true })}
      ${botao({ rotulo: 'Escolher outro', href: p.tipo === 'plano' ? '#tijolos-planos' : '#tijolos-comprar', tipo: 'texto', largo: true })}
    </div>`);
  return undefined;
}

// ───────────────────────── #tijolos-pagamento ─────────────────────────

const ERRO_DA_LIBERACAO = Object.freeze({
  'senha-errada': 'Senha errada. Nada foi liberado.',
  indisponivel: 'Pagamento ainda não disponível. Nada foi liberado.',
  'sem-conta': 'Entre na sua conta para continuar.',
  'item-desconhecido': 'Este pedido não vale mais. Escolha de novo.',
});

function textoDoErro(r, pedido) {
  if (r.motivo === 'espere') return `Muitas tentativas erradas. Espere ${r.espera} segundos e tente de novo. Nada foi liberado.`;
  if (r.motivo === 'item-fora-da-tabela') return pedido && pedido.tipo === 'plano' ? FORA_DA_TABELA.plano : FORA_DA_TABELA.pacote;
  return ERRO_DA_LIBERACAO[r.motivo] || 'Não deu para liberar agora. Nada foi liberado.';
}

async function renderPagamento(ctx) {
  if (await pagamentos.modoServidor()) return renderPagamentoDoServidor(ctx);
  const p = daConta(ctx, pedidoAtual);
  if (!p) return semPedido();
  const [disponivel, { troca }] = await Promise.all([pagamentos.liberacaoDisponivel(), mudancaDoPlano(ctx, p)]);
  // Só os meios que o pedido aceita (o pacote de 100 é "só Pix").
  const meios = pagamentos.meios(p.pagamento);
  const formulario = disponivel
    ? html`<form class="pilha" data-acao="liberar" data-liberacao-por-senha novalidate>
        <p class="mudo">Quem tem a senha de liberação digita aqui. O app confere neste aparelho e libera o pedido.</p>
        ${avisoDeTroca(troca)}
        ${campo({ rotulo: 'Senha de liberação', nome: 'senha', tipo: 'password', completar: 'off', maximo: TAMANHO_DA_SENHA })}
        <p class="campo-erro" data-erro-da-liberacao role="alert" hidden></p>
        ${botao({ rotulo: 'Liberar o pedido', envia: true, icone: 'cadeado', largo: true })}
      </form>`
    : html`<div class="pilha">${avisoDeTroca(troca)}<div data-pagamento-indisponivel>${nota({ tipo: 'alerta', titulo: 'Pagamento ainda não disponível.', texto: 'Nada foi cobrado e nada foi liberado. Quando o pagamento for ligado, é só voltar aqui.' })}</div></div>`;

  ctx.mostrar(html`
    ${cartao({ titulo: nomeComPeriodo(p.rotulo, p.tipo, p.periodo), sub: comIcone(`${textoDosTijolosDoPedido(p)} · preço sugerido: ${valorSugerido(p.preco)}`) })}
    ${secao('Como pagar', html`<div class="pilha-p">
      ${textoDoPagamento(p.pagamento) ? html`<p class="mudo" data-pagamento-do-pedido>${textoDoPagamento(p.pagamento)}</p>` : ''}
      <div class="acoes" data-meios>
      ${meios.map((m) => html`<div class="tijolos-meio">${botao({ rotulo: html`${m.nome}${m.disponivel ? '' : html`<span class="so-leitor">, ${m.aviso}</span>`}`, tipo: 'secundario', largo: true, desligado: !m.disponivel, dados: { meio: m.id } })}${m.disponivel ? '' : html`<span class="selo etiqueta etiqueta-neutro tijolos-meio-aviso" data-aviso-do-meio="${m.id}">${m.aviso}</span>`}</div>`)}
      </div>
    </div>`, undefined, 'cofrinho')}
    ${secao('Liberação por senha', formulario, undefined, 'cadeado')}
    ${nota({ tipo: 'info', texto: AVISO_SEM_COBRANCA })}`);

  ctx.acoes({
    liberar: async (form, evento, valores) => {
      const entrada = form.querySelector('input[name=senha]');
      const erro = form.querySelector('[data-erro-da-liberacao]');
      let senha = String(valores.senha || '');
      // A senha sai do campo antes de qualquer outra coisa: não fica na tela nem no HTML.
      if (entrada) entrada.value = '';
      erro.hidden = true;
      erro.textContent = '';
      if (!senha) {
        erro.textContent = 'Digite a senha de liberação.';
        erro.hidden = false;
        if (entrada) entrada.focus();
        return;
      }
      const pedido = daConta(ctx, pedidoAtual);
      let r;
      try {
        r = await pagamentos.liberarComSenha(pedido, senha);
      } finally {
        senha = '';
      }
      if (r.ok) {
        comprovanteAtual = r.comprovante;
        if (pedidoAtual && pedido && pedidoAtual.id === pedido.id) pedidoAtual = null;
        // A compra que cobria o que faltava já entrou: a loja deixa de dizer "faltam N" (a rota para voltar fica).
        esquecerFaltaDaCompra();
        // A conferência da senha leva de meio a dois segundos no celular: se a pessoa já saiu do pagamento,
        // ela não é puxada de volta. Recebe um aviso com o caminho para o comprovante.
        if (form.isConnected) {
          ctx.ir('tijolos-comprovante');
        } else {
          aviso('Pedido liberado. Os Tijolos do app já estão na conta.', { tipo: 'ok', acao: { rotulo: 'Ver o comprovante', fn: () => ctx.ir('tijolos-comprovante') } });
        }
        return;
      }
      if (!form.isConnected) {
        aviso(textoDoErro(r, pedido), { tipo: 'erro' });
        return;
      }
      erro.textContent = textoDoErro(r, pedido);
      erro.hidden = false;
      if (entrada) entrada.focus();
    },
  });
  return undefined;
}

// ───────────────────────── #tijolos-pagamento no modo servidor ─────────────────────────

/** Como cada meio aparece no começo de uma linha. */
const MEIO_NA_TELA = Object.freeze({ pix: 'Pix', cartao: 'Cartão' });

/** Erros ao criar ou conferir o pagamento (nada foi cobrado em nenhum deles). */
const ERRO_DA_COMPRA = Object.freeze({
  'sem-conta': 'Entre com o seu número para pagar.',
  'sem-internet': 'Sem internet agora. Nada foi cobrado. Tente de novo quando a internet voltar.',
  limite: 'Muitos pedidos seguidos. Espere um pouco e tente de novo.',
  'meio-nao-aceito': 'Este pedido não aceita esse jeito de pagar. Escolha outro.',
  'provedor-falhou': 'O pagamento não respondeu agora. Nada foi cobrado. Tente de novo daqui a pouco.',
  'conta-em-analise': 'A sua conta está em análise. Por enquanto, não dá para comprar.',
  'nao-encontrado': 'Este pagamento não foi encontrado. Escolha de novo.',
  'pagamento-desligado': 'Pagamento ainda não disponível. Nada foi cobrado.',
});

/** O servidor ainda não vende (PROVEDOR_DE_PAGAMENTO=desligado): o mesmo aviso do app sem pagamento. */
function avisoDeComprasDesligadas() {
  return html`<div data-pagamento-indisponivel>${nota({ tipo: 'alerta', titulo: 'Pagamento ainda não disponível.', texto: 'Nada foi cobrado. Os Tijolos grátis e o resto do app continuam funcionando. Quando o pagamento for ligado, é só voltar aqui.' })}</div>`;
}

function textoDoErroDaCompra(r, pedido) {
  if (r.motivo === 'item-desconhecido' || r.motivo === 'item-fora-da-tabela') return pedido && pedido.tipo === 'plano' ? FORA_DA_TABELA.plano : FORA_DA_TABELA.pacote;
  return ERRO_DA_COMPRA[r.motivo] || 'Não deu para criar o pagamento agora. Nada foi cobrado. Tente de novo.';
}

/** A etiqueta de cada situação na tela. */
const SITUACAO_DA_COBRANCA = Object.freeze({
  aguardando: Object.freeze({ rotulo: 'aguardando pagamento', tom: 'alerta' }),
  pago: Object.freeze({ rotulo: 'pago', tom: 'ok' }),
  'nao-deu-certo': Object.freeze({ rotulo: 'não deu certo', tom: 'perigo' }),
  venceu: Object.freeze({ rotulo: 'venceu', tom: 'neutro' }),
});

/** Por que não deu certo, pela situação do servidor. */
const NAO_DEU_CERTO = Object.freeze({
  cancelada: 'O pagamento foi cancelado. Nada entrou na conta.',
  estornada: 'O pagamento foi devolvido. Os Tijolos do app dele que não foram usados saíram da conta.',
  contestada: 'O pagamento foi contestado no banco. Os Tijolos do app dele que não foram usados saíram da conta.',
  divergente: 'O valor pago não bateu com o pedido, e nada entrou na conta. Fale com o atendimento do app.',
});

/** "14:32" no mesmo dia; "05/12/2026 14:32" em outro dia. */
function horaOuDataHora(instante) {
  const quando = dataHora(instante);
  if (quando === '—') return '';
  return tempo.diaLocal(instante) === tempo.diaLocal() ? quando.split(' ').pop() : quando;
}

/** O pedido que vai junto da cobrança (o que a tela mostra e o que "Gerar outro" manda de novo). */
function pedidoDaCobranca(p) {
  return {
    id: p.id, tipo: p.tipo, item: p.item, periodo: p.periodo || null, rotulo: p.rotulo || '', tijolos: p.tijolos, ciclos: p.ciclos || null,
  };
}

/** O pedido no alto do pagamento: o que é e quantos Tijolos do app entram. */
function cartaoDoPedidoNoServidor(pedido, o = {}) {
  if (!pedido) return cartao({ titulo: 'Pagamento', selos: o.selos });
  return cartao({
    titulo: nomeComPeriodo(pedido.rotulo, pedido.tipo, pedido.periodo),
    sub: Number.isInteger(pedido.tijolos) ? comIcone(textoDosTijolosDoPedido(pedido)) : '',
    selos: o.selos,
    conteudo: o.conteudo,
  });
}

/** Pix esperando o pagamento: o código copia e cola, "Copiar", a imagem (se o servidor mandou) e até quando vale. */
function blocoDoPix(cobranca) {
  if (!cobranca.pix) return nota({ tipo: 'alerta', texto: 'O código deste Pix não está mais aqui. Gere outro para pagar.' });
  const vale = cobranca.validoAte ? horaOuDataHora(cobranca.validoAte) : '';
  return html`<div class="pilha-p tijolos-pix" data-pix>
    <p class="mudo">Copie o código e cole no app do seu banco, na opção Pix copia e cola.</p>
    ${cobranca.pix.imagemPng ? html`<img class="tijolos-pix-qr" src="data:image/png;base64,${cobranca.pix.imagemPng}" alt="Código do Pix para ler com a câmera do banco" data-pix-imagem>` : ''}
    <label class="campo-rotulo" for="tijolos-pix-codigo">Código Pix</label>
    <textarea id="tijolos-pix-codigo" class="entrada tijolos-pix-codigo" readonly spellcheck="false" data-pix-codigo>${cobranca.pix.copiaECola}</textarea>
    ${botao({ rotulo: 'Copiar código Pix', acao: 'copiar-pix', icone: 'copiar', largo: true })}
    ${vale ? html`<p class="mudo pequeno" data-vale-ate>${icone('relogio')} Vale até ${vale}.</p>` : ''}
  </div>`;
}

/** Cartão esperando o pagamento: o botão que abre a página segura do pagamento (fora do app). */
function blocoDoCartao(cobranca) {
  if (!cobranca.cartao) return nota({ tipo: 'alerta', texto: 'A página deste pagamento não está mais aqui. Abra outra para pagar.' });
  const vale = cobranca.validoAte ? horaOuDataHora(cobranca.validoAte) : '';
  return html`<div class="pilha-p" data-cartao>
    <p class="mudo">O cartão é pago na página segura do pagamento, fora do app. Depois de pagar, volte aqui.</p>
    <a class="botao botao-primario botao-largo" href="${cobranca.cartao.endereco}" target="_blank" rel="noopener noreferrer" data-abrir-cartao>${icone('cadeado')}<span>Abrir a página do pagamento</span></a>
    ${vale ? html`<p class="mudo pequeno" data-vale-ate>${icone('relogio')} Vale até ${vale}.</p>` : ''}
  </div>`;
}

/** O que a tela mostra em cada situação da cobrança. */
function vistaDaCobranca(atual, voltarPara) {
  const { cobranca, situacao, pedido } = atual;
  const s = SITUACAO_DA_COBRANCA[situacao];
  const ehPix = cobranca.meio === 'pix';
  const topo = cartaoDoPedidoNoServidor(pedido, {
    selos: html`<span data-situacao-da-cobranca="${situacao}">${etiqueta(s.rotulo, s.tom)}</span>`,
    conteudo: html`${linhaValor(situacao === 'pago' ? 'Valor pago' : 'Valor', Number.isInteger(cobranca.valor) ? dinheiro(cobranca.valor) : TEXTO_VALOR_A_DEFINIR)}
      ${linhaValor('Como', MEIO_NA_TELA[cobranca.meio] || 'Pagamento')}
      ${situacao === 'pago' && cobranca.pagaEm ? linhaValor('Pago em', dataHora(cobranca.pagaEm)) : ''}`,
  });
  const erro = html`<p class="campo-erro" data-erro-da-compra role="alert" hidden></p>`;
  if (situacao === 'aguardando') {
    return html`${topo}
      ${secao(ehPix ? 'Pagar com Pix' : 'Pagar com cartão', ehPix ? blocoDoPix(cobranca) : blocoDoCartao(cobranca))}
      <div class="pilha-p" data-esperando-pagamento>
        <p class="mudo">Assim que o pagamento for confirmado, os Tijolos do app entram na sua conta. Esta tela se atualiza sozinha.</p>
        ${botao({ rotulo: 'Já paguei', acao: 'conferir', icone: 'certo', tipo: 'secundario', largo: true })}
        ${erro}
        ${botao({ rotulo: 'Escolher outro jeito de pagar', acao: 'outro-meio', tipo: 'texto', largo: true })}
      </div>`;
  }
  if (situacao === 'pago') {
    const n = Number.isInteger(cobranca.tijolos) ? cobranca.tijolos : null;
    return html`<div data-pagamento-confirmado>${nota({
      tipo: 'ok',
      titulo: 'Pagamento confirmado.',
      texto: n !== null ? comIcone(`Entraram ${tijolos(n)} na sua conta.`) : 'Os Tijolos do app entram na sua conta em instantes.',
    })}</div>
      ${topo}
      <div class="acoes">
        ${voltarPara ? botao({ rotulo: 'Voltar para onde eu estava', acao: 'voltar-para-a-trava', icone: 'voltar', largo: true }) : ''}
        ${botao({ rotulo: 'Ver meus Tijolos do app', href: '#tijolos', tipo: voltarPara ? 'secundario' : 'primario', largo: true })}
      </div>`;
  }
  if (situacao === 'venceu') {
    return html`<div data-pagamento-venceu>${nota({
      tipo: 'alerta',
      titulo: ehPix ? 'O Pix venceu.' : 'A página do pagamento venceu.',
      texto: ehPix ? 'Nada foi cobrado. Gere outro código para pagar.' : 'Nada foi cobrado. Abra outra página para pagar.',
    })}</div>
      ${topo}
      <div class="acoes">
        ${botao({ rotulo: ehPix ? 'Gerar outro Pix' : 'Abrir outra página', acao: 'nova-cobranca', icone: 'recarregar', largo: true, dados: { meio: cobranca.meio } })}
        ${erro}
        ${botao({ rotulo: 'Escolher outro jeito de pagar', acao: 'outro-meio', tipo: 'texto', largo: true })}
      </div>`;
  }
  return html`<div data-pagamento-nao-deu-certo>${nota({
    tipo: 'perigo',
    titulo: 'O pagamento não deu certo.',
    texto: NAO_DEU_CERTO[cobranca.situacao] || 'Nada entrou na conta.',
  })}</div>
    ${topo}
    <div class="acoes">
      ${botao({ rotulo: 'Tentar de novo', acao: 'nova-cobranca', icone: 'recarregar', largo: true, dados: { meio: cobranca.meio } })}
      ${erro}
      ${botao({ rotulo: 'Escolher outro jeito de pagar', acao: 'outro-meio', tipo: 'texto', largo: true })}
    </div>`;
}

/** Mostra um erro da compra embaixo dos botões (ou num aviso, se a pessoa já saiu da tela). */
function mostrarErroDaCompra(el, texto) {
  const raiz = el && el.isConnected ? el.closest('[data-tela-de-pagamento]') : null;
  const caixa = raiz ? raiz.querySelector('[data-erro-da-compra]') : null;
  if (!caixa) {
    aviso(texto, { tipo: 'erro' });
    return;
  }
  caixa.textContent = texto;
  caixa.hidden = false;
}

/**
 * Pede para entrar com o número antes de pagar. Ao entrar, a conta deste aparelho pode trocar de id (vira a da
 * nuvem): o pedido em andamento segue com ela.
 */
async function entrarParaPagar(ctx, p) {
  if (!(await pagamentos.pedirParaEntrar('comprar', { direto: true }))) return; // já leu "Entre para pagar" e tocou
  const agora = await contaAtiva();
  if (agora && pedidoAtual && p && pedidoAtual.id === p.id) pedidoAtual = { ...pedidoAtual, conta: agora.id };
  ctx.atualizar();
}

async function renderPagamentoDoServidor(ctx) {
  const p = daConta(ctx, pedidoAtual);
  const conta = await pagamentos.contaDoServidor();

  // Comprar pede a conta: antes de entrar com o número, só o pedido e o convite para entrar.
  if (!conta) {
    if (!p) return semPedido();
    ctx.mostrar(html`<div data-tela-de-pagamento>
      ${cartaoDoPedidoNoServidor(p, { conteudo: linhaValor('Valor', valorSugerido(p.preco)) })}
      <div data-entrar-para-pagar>${nota({ tipo: 'info', titulo: 'Entre para pagar.', texto: 'Para comprar, entre com o seu número. Assim os Tijolos do app ficam na sua conta, mesmo se trocar de celular.' })}</div>
      <div class="acoes">
        ${botao({ rotulo: 'Entrar com o número', acao: 'entrar-com-numero', icone: 'celular', largo: true })}
        ${botao({ rotulo: 'Agora não', href: '#tijolos', tipo: 'texto', largo: true })}
      </div>
    </div>`);
    ctx.acoes({
      'entrar-com-numero': () => entrarParaPagar(ctx, p),
    });
    return undefined;
  }

  // A cobrança da tela: a que foi criada agora ou a que ficou guardada neste aparelho (a pessoa saiu ou fechou o
  // app). Um pedido novo (outro item) começa sem cobrança.
  let atual = cobrancaNaTela && cobrancaNaTela.conta === conta ? cobrancaNaTela : null;
  if (atual && p && (!atual.pedido || atual.pedido.id !== p.id)) atual = null;
  if (!atual) {
    const guardada = await pagamentos.cobrancaEmAndamento();
    if (guardada && (!p || (guardada.pedido && guardada.pedido.id === p.id))) {
      atual = { conta, pedido: guardada.pedido, cobranca: guardada.cobranca, situacao: guardada.situacao, fresca: false };
    }
  }
  if (atual && !atual.fresca && atual.situacao === 'aguardando') {
    const r = await pagamentos.consultarCobranca(atual.cobranca.id);
    if (r.ok) atual = { ...atual, cobranca: r.cobranca, situacao: r.situacao };
  }
  if (atual) {
    cobrancaNaTela = { ...atual, fresca: false };
    // Resultado final: a cobrança sai do aparelho (a tela ainda mostra, da memória) e o pedido acaba.
    if (atual.situacao !== 'aguardando') {
      pagamentos.esquecerCobranca();
      if (atual.situacao === 'pago' && pedidoAtual && atual.pedido && pedidoAtual.id === atual.pedido.id) pedidoAtual = null;
    }
  }
  if (!atual && !p) return semPedido();

  const pedidoDaTela = atual ? (p && atual.pedido && p.id === atual.pedido.id ? p : atual.pedido) : p;

  async function novaCobranca(el, meio, nova) {
    if (el) el.disabled = true;
    const r = await pagamentos.criarCobranca(pedidoDaTela, meio, { nova });
    if (el) el.disabled = false;
    if (r.ok) {
      cobrancaNaTela = { conta, pedido: pedidoDaCobranca(pedidoDaTela), cobranca: r.cobranca, situacao: r.situacao, fresca: true };
      ctx.atualizar();
      return;
    }
    if (r.motivo === 'sem-conta') {
      await entrarParaPagar(ctx, p);
      return;
    }
    mostrarErroDaCompra(el, textoDoErroDaCompra(r, pedidoDaTela));
  }

  if (!atual && !(await pagamentos.comprasNoServidor())) {
    ctx.mostrar(html`<div data-tela-de-pagamento>
      ${cartaoDoPedidoNoServidor(p, { conteudo: linhaValor('Valor', valorSugerido(p.preco)) })}
      ${avisoDeComprasDesligadas()}
      <div class="acoes">${botao({ rotulo: 'Voltar aos Tijolos', href: '#tijolos', tipo: 'secundario', largo: true })}</div>
    </div>`);
    return undefined;
  }

  if (!atual) {
    // Escolher como pagar: Pix ou cartão (só os meios que o pedido aceita).
    const { troca } = await mudancaDoPlano(ctx, p);
    const meios = Array.isArray(p.meios) ? p.meios : pagamentos.meiosDoServidor(p.pagamento);
    ctx.mostrar(html`<div data-tela-de-pagamento data-escolher-meio>
      ${cartaoDoPedidoNoServidor(p, { conteudo: linhaValor('Valor', valorSugerido(p.preco)) })}
      ${avisoDeTroca(troca, true)}
      ${secao('Como pagar', html`<div class="pilha-p">
        <p class="mudo">Os Tijolos do app entram na sua conta assim que o pagamento for confirmado.</p>
        <div class="acoes" data-meios>
          ${meios.map((m) => html`<div class="tijolos-meio">${botao({ rotulo: m.id === 'pix' ? 'Pagar com Pix' : 'Pagar com cartão', acao: 'pagar', icone: m.id === 'pix' ? 'moeda' : 'cadeado', tipo: m.id === 'pix' ? 'primario' : 'secundario', largo: true, dados: { meio: m.id } })}</div>`)}
        </div>
        <p class="campo-erro" data-erro-da-compra role="alert" hidden></p>
      </div>`)}
    </div>`);
    ctx.acoes({ pagar: (el) => novaCobranca(el, el.dataset.meio, false) });
    return undefined;
  }

  ctx.mostrar(html`<div data-tela-de-pagamento data-cobranca="${atual.cobranca.id}" data-situacao-na-tela="${atual.situacao}" data-meio="${atual.cobranca.meio || ''}">
    ${vistaDaCobranca(atual, atual.situacao === 'pago' ? rotaDaTrava() : null)}
  </div>`);

  ctx.acoes({
    'copiar-pix': async (el) => {
      const codigo = atual.cobranca.pix ? atual.cobranca.pix.copiaECola : '';
      if (codigo && await copiar(codigo)) {
        aviso('Código Pix copiado. Agora cole no app do seu banco.', { tipo: 'ok' });
        return;
      }
      const caixa = el.closest('[data-pix]') && el.closest('[data-pix]').querySelector('[data-pix-codigo]');
      if (caixa) caixa.select();
      aviso('Não deu para copiar sozinho. O código ficou marcado: copie e cole no app do seu banco.', { tipo: 'erro' });
    },
    conferir: async (el) => {
      el.disabled = true;
      const r = await pagamentos.consultarCobranca(atual.cobranca.id, { conferir: true });
      el.disabled = false;
      if (r.ok && r.situacao !== atual.situacao) {
        cobrancaNaTela = { ...atual, cobranca: r.cobranca, situacao: r.situacao, fresca: true };
        ctx.atualizar();
        return;
      }
      if (r.ok) {
        aviso('O pagamento ainda não foi confirmado. Assim que for, esta tela muda sozinha.', { tipo: 'info' });
        return;
      }
      mostrarErroDaCompra(el, r.motivo === 'limite' ? 'Já conferimos muitas vezes. Espere um pouco: esta tela se atualiza sozinha.' : textoDoErroDaCompra(r, pedidoDaTela));
    },
    'nova-cobranca': (el) => novaCobranca(el, el.dataset.meio, true),
    'outro-meio': () => {
      pagamentos.esquecerCobranca();
      cobrancaNaTela = null;
      if (!daConta(ctx, pedidoAtual) && atual.pedido) {
        // O pedido da cobrança guardada volta a ser o pedido da tela (para escolher Pix ou cartão de novo).
        comecarPedido({ tipo: atual.pedido.tipo, item: atual.pedido.item, periodo: atual.pedido.periodo || undefined }).then(() => ctx.atualizar());
        return;
      }
      ctx.atualizar();
    },
    'voltar-para-a-trava': () => {
      const rota = rotaDaTrava();
      esquecerRotaDaTrava();
      ctx.ir(rota || 'inicio');
    },
  });

  // Esperando: a tela pergunta ao servidor de tempos em tempos e muda sozinha quando o pagamento é confirmado,
  // vence ou não dá certo. Sair da tela para a consulta.
  if (atual.situacao === 'aguardando') {
    const controle = new AbortController();
    ctx.aoSair(() => controle.abort());
    pagamentos.acompanharCobranca(atual.cobranca.id, {
      sinal: controle.signal,
      aoMudar: (r) => {
        if (!r.ok || r.situacao === atual.situacao) return;
        cobrancaNaTela = { ...atual, cobranca: r.cobranca, situacao: r.situacao, fresca: true };
        // Pago: o saldo do cabeçalho pede a conta de novo agora (js/app.js), como depois de gastar (conferência da
        // etapa C: ficava o número de antes até trocar de tela).
        if ((r.situacao === 'pago' || r.situacao === 'creditada') && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('goi-tijolos-do-servidor'));
        }
        ctx.atualizar();
      },
    });
  }
  return undefined;
}

// ───────────────────────── #tijolos-comprovante ─────────────────────────

async function renderComprovante(ctx) {
  const c = daConta(ctx, comprovanteAtual);
  if (!c) {
    return vazio({
      icone: 'tijolos',
      titulo: 'Nenhum comprovante para mostrar',
      texto: 'Os pedidos liberados ficam no extrato, com a data e "liberado por senha".',
      acoes: botao({ rotulo: 'Ver meus Tijolos do app', href: '#tijolos' }),
    });
  }
  const voltarPara = rotaDaTrava();
  const proximos = c.tipo === 'plano' && c.ciclos && c.ciclos > 1
    ? linhaValor('Nos próximos ciclos', comIcone(`${tijolos(c.tijolos)} a cada ${DIAS_DO_CICLO} dias`)) : '';
  ctx.mostrar(html`
    <div data-comprovante="${c.tipo}">${nota({ tipo: 'ok', titulo: 'Pedido liberado.', texto: comIcone(`${tijolos(c.tijolos)} na conta, ${c.texto}.`) })}</div>
    ${cartao({
    titulo: 'Comprovante',
    sub: 'Liberação de Tijolos do app neste app. Não é recibo de pagamento.',
    conteudo: html`
        ${linhaValor('O que é', oQueE(c.rotulo, c.tipo, c.periodo))}
        ${c.tipo === 'pacotes' && pacotesDoPedido(c) > 1 ? linhasDosPacotes(c.itens) : ''}
        ${linhaValor('Tijolos do app que entraram', comIcone(`+${numero(c.tijolos, 0)}`))}
        ${proximos}
        ${linhaValor('Preço sugerido', valorSugerido(c.preco))}
        ${linhaValor('Conta que recebeu', c.contaNome || 'sua conta')}
        ${linhaValor('Liberado em', dataHora(c.liberadoEm))}
        ${linhaValor('Como', c.texto)}
        ${c.ate ? linhaValor('Plano vale até', data(c.ate)) : ''}
        ${linhaValor('Saldo agora', tijolosComIcone(c.saldo))}`,
  })}
    <p class="mudo pequeno">Nada foi cobrado: nesta versão o app não movimenta dinheiro.</p>
    <div class="acoes">
      ${voltarPara ? botao({ rotulo: 'Voltar para onde eu estava', acao: 'voltar-para-a-trava', icone: 'voltar', largo: true }) : ''}
      ${botao({ rotulo: 'Ver meus Tijolos do app', href: '#tijolos', tipo: voltarPara ? 'secundario' : 'primario', largo: true })}
    </div>`);

  ctx.acoes({
    'voltar-para-a-trava': () => {
      const rota = rotaDaTrava();
      esquecerRotaDaTrava();
      ctx.ir(rota || 'inicio');
    },
  });
  return undefined;
}

/**
 * Selo "simulação" das telas de Tijolos. Sem servidor, o pedido é liberado pela senha: é simulação, e o selo fica
 * (a marca fixa `simulado: true` da rota, que a lista de simulados do app usa). No modo servidor, o selo vale só quando
 * o servidor diz que o pagamento é de demonstração (GET /v1/status: simulacao.pagamento; sem resposta, fica).
 * `simuladoAgora` diz isso para o cabeçalho; enquanto o cabeçalho do app não pergunta (pedido para a integração), a
 * própria tela tira o selo do cabeçalho quando o pagamento é de verdade e o mantém fora enquanto ela estiver aberta.
 */
async function tirarSeloSeForDeVerdade(ctx) {
  try {
    if (typeof document === 'undefined' || typeof MutationObserver !== 'function') return;
    if (await pagamentos.pagamentoSimulado()) return;
    const topo = document.getElementById('topo');
    if (!topo) return;
    const tirar = () => {
      for (const el of topo.querySelectorAll('[data-selos-da-rota] [data-selo="simulacao"]')) el.remove();
    };
    tirar();
    const olho = new MutationObserver(tirar);
    olho.observe(topo, { childList: true, subtree: true });
    ctx.aoSair(() => olho.disconnect());
  } catch (erro) {
    console.error('Não deu para conferir o selo do pagamento:', erro);
  }
}

/** A tela de Tijolos com a conferência do selo (sem esperar por ela: o desenho não fica parado). */
function comSeloDoPagamento(render) {
  return (ctx) => {
    tirarSeloSeForDeVerdade(ctx);
    return render(ctx);
  };
}

const COMUM = Object.freeze({ simulado: true, exemplo: 'valores sugeridos', simuladoAgora: pagamentos.pagamentoSimulado });

export const rotas = [
  { padrao: /^tijolos$/, titulo: 'Tijolos do app', ...COMUM, render: comSeloDoPagamento(renderInicio) },
  // "Comprar": o título inteiro cabe no topo em 360 px (a tela já diz "Tijolos do app" logo abaixo).
  { padrao: /^tijolos-comprar$/, titulo: 'Comprar', ...COMUM, render: comSeloDoPagamento(renderComprar) },
  { padrao: /^tijolos-planos$/, titulo: 'Planos', ...COMUM, render: comSeloDoPagamento(renderPlanos) },
  { padrao: /^tijolos-pedido$/, titulo: 'Resumo do pedido', ...COMUM, render: comSeloDoPagamento(renderPedido) },
  { padrao: /^tijolos-pagamento$/, titulo: 'Pagamento', ...COMUM, render: comSeloDoPagamento(renderPagamento) },
  { padrao: /^tijolos-comprovante$/, titulo: 'Comprovante', ...COMUM, render: comSeloDoPagamento(renderComprovante) },
];
