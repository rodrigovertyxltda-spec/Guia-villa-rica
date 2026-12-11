// Tijolos do app: a loja dos créditos de uso do app (seção "Planos e Tijolos do app").
// Saldo (com a divisão "do mês" e "comprados"), uso do plano no ciclo, quanto custa cada ação, Tijolos do app avulsos
// e o Plano Obra com o preço sugerido em reais (mensal e anual), uso justo, regras e condições.
// Decisão do dono, 06/12/2026: todo mês entram Tijolos do app grátis, que não acumulam; o Plano Obra dá os dele no
// lugar e o dia a dia sai sem gastar, com uso justo por ciclo; os comprados nunca vencem. O fluxo de compra é escolher → resumo do pedido → pagamento → comprovante. Pix e
// cartão ainda não estão ligados ("em breve"): o pedido é liberado pela senha de liberação, conferida neste aparelho
// (js/servicos/pagamentos.js).
// NADA É COBRADO: o app não movimenta dinheiro. Todo número vem de dados/tijolos.json; esta tela não tem nenhum.
// Na tela, sempre "Tijolos do app"; toda quantidade de Tijolos do app vai com o ícone do tijolo (ui.tijolosComIcone).
// O que o app ainda não faz aparece com "em breve" (a marca da tabela, e toda ação que ainda não tem botão no app:
// regras.emBreveNaTela).
// A senha digitada não fica guardada em lugar nenhum: o campo é limpo assim que o pedido é enviado.

import * as pagamentos from '../servicos/pagamentos.js';
import { extrato, contexto, tabelaDeTijolos } from '../permissoes.js';
import {
  tabelaDeCustos, limitesDoPlanoNaTela, usoDoPlanoNaTela, textoDoMovimento, detalheDoMovimento, mensagemDeBoasVindas,
  TEXTO_DAS_CONSULTAS, TEXTO_DA_RESERVA_EM_UMA_LINHA, tijolosReservados,
  TEXTO_VALOR_A_DEFINIR, DIAS_DO_PERIODO, DIAS_DO_CICLO, assinaturaDoPedido, trocaDePlano, planoVigente,
  textoDoSaldoDoMes, textoDoSaldoComprado, tijolosGratisPorMes, parteDaAcao, textoComAsPartes, compraQueCobre, montarPedido,
} from '../nucleo/tijolos.js';
import * as tempo from '../tempo.js';
import { parteLigada } from '../instalacao.js';
import {
  html, botao, campo, cartao, secao, lista, linhaValor, nota, vazio, etiqueta, aviso, numero,
  dinheiro, data, dataHora, rotaDaTrava, esquecerRotaDaTrava, tijolosComIcone, comoFunciona, recadoJaLido,
  faltaDaCompra, esquecerFaltaDaCompra,
} from '../ui.js';
import { ladoComDuvida, linhaComDuvida } from './duvida.js';

/** Quantas linhas do extrato aparecem antes de "Ver o extrato inteiro". */
const LINHAS_DO_EXTRATO = 30;
/** Tamanho máximo do campo da senha de liberação (letras). */
const TAMANHO_DA_SENHA = 200;

const NOME_DO_PERIODO = Object.freeze({ mensal: 'mensal', anual: 'anual' });
const DIAS_MENSAL = DIAS_DO_PERIODO.mensal;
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

// O pedido em andamento (o que pagamentos.pedir() devolveu) e o comprovante do último pedido liberado.
// Ficam só na memória da página: o pedido não grava nada e não cobra nada até a liberação.
let pedidoAtual = null;
let comprovanteAtual = null;
// Conta que pediu o extrato inteiro nesta abertura do app (o redesenho da tela mantém a escolha).
let extratoInteiroDa = null;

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
 * pagamento de verdade for ligado. Vazio sem meio.
 */
function textoDoPagamento(meios) {
  const nomes = (Array.isArray(meios) ? meios : []).filter((m) => Object.hasOwn(NOME_DO_MEIO, m)).map((m) => NOME_DO_MEIO[m]);
  if (!nomes.length) return '';
  return `Pagamento: ${nomes.length === 1 ? `só ${nomes[0]}` : nomes.join(' ou ')} (em breve)`;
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

/** Condições da tabela, com o aviso de que ainda vão ser validadas antes da venda. */
function secaoDasCondicoes(tabela) {
  const condicoes = Array.isArray(tabela && tabela.condicoes) ? tabela.condicoes.map((t) => textoDaLoja(t, tabela)) : [];
  return secao('Condições', html`<div class="pilha-p" data-condicoes>
    ${nota({ tipo: 'alerta', titulo: AVISO_DAS_CONDICOES, texto: 'Ainda podem mudar. Nesta versão nada é cobrado.' })}
    ${condicoes.length ? html`<ul class="tijolos-incluso">${condicoes.map((t) => html`<li>${t}</li>`)}</ul>` : html`<p class="mudo">Condições a definir.</p>`}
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
  if (c.emBreve && !c.descricao) marcas.push(marcaEmBreve());
  if (c.soDepoisDaPrimeiraCompra) marcas.push(html`<span class="selo etiqueta etiqueta-alerta" data-marca="primeira-compra">só depois da primeira compra</span>`);
  return marcas.length ? html`<span class="selos">${marcas}</span>` : '';
}

/** A descrição da ação, com o "em breve" no fim quando o app ainda não faz. */
function descricaoDoCusto(c) {
  if (!c.descricao) return '';
  return html`<span class="lista-sub">${c.descricao}${c.emBreve ? html` ${marcaEmBreve()}` : ''}</span>`;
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
  return html`<div class="tijolos-divisao" data-saldo-dividido>
    <p data-saldo-do-mes="${perm.saldoDoMes}">${textoDoSaldoDoMes(separado, perm.renovaEm)}</p>
    <p data-saldo-comprado="${perm.saldoComprado}">${textoDoSaldoComprado(separado)}</p>
  </div>`;
}

async function renderInicio(ctx) {
  ctx.observar(['tijolos', 'contas']);
  const [perm, movimentos, situacao, planos] = await Promise.all([contexto(null), extrato(ctx.conta.id), pagamentos.situacao(), pagamentos.planos()]);
  const { tabela, saldo } = perm;
  const custos = tabelaDeCustos(tabela).filter((c) => naLoja(c.acao));
  const usoJusto = usoJustoDosPlanos(planos, tabela);
  const inteiro = extratoInteiroDa === ctx.conta.id;
  const visiveis = inteiro ? movimentos : movimentos.slice(0, LINHAS_DO_EXTRATO);
  const mensagem = mensagemDeBoasVindas(tabela);

  // Reservados para consultas: já fora do saldo (a reserva é um movimento do extrato), numa linha.
  const reservados = tijolosReservados(movimentos);

  const cartaoDoSaldo = cartao({
    destaque: true,
    titulo: 'Seu saldo',
    icone: 'tijolos',
    sub: 'O saldo é a soma do extrato.',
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
    ? html`<div data-boas-vindas>${nota({ tipo: 'ok', titulo: 'Tijolos do app grátis todo mês.', texto: mensagem, entendi: 'tijolos-gratis-do-mes' })}</div>` : '';

  const tabelaDeAcoes = secao('Quanto custa cada ação', html`
    <p class="explica">Em Tijolos do app. Valores sugeridos, que ainda podem mudar.</p>
    <ul class="lista tijolos-custos" data-custos>
      ${custos.map((c) => html`<li><div class="lista-item" data-acao-de-custo="${c.acao}">
        <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${c.nome}</span>
          ${descricaoDoCusto(c)}
          <span class="lista-sub" data-custo-com-plano>${custoComPlano(c, usoJusto)}</span>
          ${marcasDoCusto(c)}</span>
          <span class="lista-lado" data-custo="${c.custo === null ? '' : c.custo}">${custoComIcone(c.custo)}</span></span>
      </div></li>`)}
      <li><div class="lista-item" data-acao-de-custo="ver-e-registrar"><span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">Ver a obra e registrar o dia a dia</span>
        <span class="lista-sub">Compra feita, foto, presença, pagamento, backup e reabrir um arquivo já gerado</span></span>
        <span class="lista-lado">sem custo</span></span></div></li>
    </ul>
    ${parteLigada('rede') ? html`<p class="mudo pequeno" data-linha-das-consultas>${TEXTO_DAS_CONSULTAS}</p>
    <p class="mudo pequeno" data-linha-da-reserva>${TEXTO_DA_RESERVA_EM_UMA_LINHA}</p>` : ''}`, ladoComDuvida('', 'tijolos', { rotulo: 'os Tijolos do app' }), 'tabela');

  const linhas = visiveis.map((m) => {
    const detalhe = detalheDoMovimento(m, tabela);
    const sub = [dataHora(m.criadoEm), detalhe, m.tipo === 'gasto' && m.quemNome ? `por ${m.quemNome}` : ''].filter(Boolean).join(' · ');
    return {
      titulo: textoDoMovimento(m, tabela),
      sub,
      lado: comIcone(quantidadeNoExtrato(Number(m.quantidade) || 0)),
      dados: { movimento: m.id, liberacao: m.liberacao || '', tipo: m.tipo },
    };
  });
  const verTudo = !inteiro && movimentos.length > LINHAS_DO_EXTRATO
    ? botao({ rotulo: 'Ver o extrato inteiro', acao: 'extrato-inteiro', tipo: 'texto', largo: true }) : '';
  const secaoDoExtrato = secao('Extrato', movimentos.length
    ? html`<div data-extrato>${lista(linhas)}</div>${verTudo}`
    : vazio({ icone: 'tijolos', titulo: 'Nenhum movimento ainda', texto: 'Os Tijolos do app que entram e saem aparecem aqui.', pequeno: true, acoes: botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario' }) }), undefined, 'tijolos');

  const regras = Array.isArray(tabela.regras) ? tabela.regras.map((t) => textoDaLoja(t, tabela)) : [];
  // As regras e a explicação maior ficam em "Como funciona?", fechado.
  const comoFuncionam = comoFunciona(html`
    <p>Com plano, o que diz "sem gastar" sai sem gastar Tijolos do app até o uso justo do ciclo; depois, gasta como sem plano.</p>
    <p>O app gasta primeiro os Tijolos do app do mês e depois os comprados.</p>
    <p>Sem Tijolos do app você continua vendo tudo e registrando o dia a dia. Só as ações que custam ficam travadas.</p>
    ${regras.length ? html`<p class="forte">Regras</p><ul class="tijolos-incluso" data-regras>${regras.map((t) => html`<li>${t}</li>`)}</ul>` : ''}`);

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
  const [avulsos, planos, tabela] = await Promise.all([pagamentos.avulsos(), pagamentos.planos(), tabelaDeTijolos()]);
  const gratis = tijolosGratisPorMes(tabela);
  const plano = planos[0] || null;
  // Veio da folha da consulta: a loja diz quanto falta e já traz a compra que cobre. Nessa entrada, os pacotes aparecem
  // pelo nome curto (sem o "dá N cotações") e qualquer escolha vira um pedido de pacotes.
  const falta = faltaDaCompra();
  const sugerida = falta ? compraQueCobre(falta.falta, tabela) : null;
  const pedidoSugerido = sugerida ? montarPedido({ tipo: 'pacotes', itens: sugerida.itens }, tabela) : null;
  const textoDaAssinatura = [
    gratis ? `Sem plano, todo mês entram ${tijolos(gratis)} grátis, que não acumulam.` : '',
    plano ? `Com o ${plano.nome}, entram ${tijolos(plano.tijolosPorMes)} a cada ciclo de ${DIAS_DO_CICLO} dias${gratis ? ' no lugar deles' : ''}, e o dia a dia sai sem gastar, com uso justo.` : 'Com um plano, o dia a dia sai sem gastar, com uso justo.',
  ].filter(Boolean).join(' ');
  // Marco 5: o que as plantas da obra custam, com o texto da tabela (a primeira frase da descrição de cada uma:
  // "Planta completa com PDF, DXF e PNG: 30 Tijolos do app por obra" e "Planta 3D: 50 Tijolos do app por obra").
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
    sub: comIcone([tijolos(a.tijolos), textoDoPagamento(a.pagamento)].filter(Boolean).join(' · ')),
    lado: valorSugerido(a.preco),
    icone: 'tijolo',
    acao: 'escolher-avulso',
    dados: { item: a.id },
  })))}</div>
      <p class="mudo pequeno">Preços sugeridos. Tijolos do app comprados não vencem. O app gasta primeiro os do mês e depois os comprados.</p>
      ${parteLigada('rede') ? html`<p class="mudo pequeno" data-linha-das-consultas>${TEXTO_DAS_CONSULTAS}</p>` : ''}
      ${parteLigada('loja') ? html`<p class="mudo pequeno" data-linha-da-loja>Na Loja do app, só os Tijolos comprados pagam material. Os grátis do mês, os do plano e os de brinde não pagam loja.</p>` : ''}`, undefined, 'tijolos') : vazio({ icone: 'tijolos', titulo: 'Nenhum pacote de Tijolos do app à venda agora', pequeno: true, acoes: botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario' }) })}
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

function cartaoDoPlano(p, tabela, situacao) {
  const limites = limitesDoPlanoNaTela(p.id, tabela).filter((l) => naLoja(l.acao));
  const sempre = sempreEmTijolos(tabela);
  const meu = situacao.plano === p.id;
  const rotuloMensal = `${meu ? 'Renovar' : 'Assinar'} por ${DIAS_MENSAL} dias`;
  const rotuloAnual = meu ? 'Renovar por 1 ano' : 'Assinar por 1 ano';
  const porCiclo = `${tijolos(p.tijolosPorMes)} a cada ciclo de ${DIAS_DO_CICLO} dias${p.tijolosVencem ? ', não acumulam' : ''}`;
  return html`<section class="cartao tijolos-plano-cartao${meu ? ' cartao-destaque' : ''}" data-plano-da-loja="${p.id}">
    <header class="cartao-topo"><div class="cartao-titulos"><h3>${p.nome}</h3><p class="mudo">${comIcone(porCiclo)}</p></div>
      ${meu ? html`<div class="selos">${etiqueta('seu plano', 'ok')}</div>` : ''}</header>
    <div class="cartao-corpo pilha-p">
      <div data-precos>
        ${linhaValor(`Mensal (${DIAS_MENSAL} dias)`, valorSugerido(p.preco))}
        ${linhaValor(`Anual (${DIAS_ANUAL} dias)`, valorSugerido(p.precoAnual))}
      </div>
      ${p.textoAnual ? html`<p class="mudo pequeno" data-texto-anual>${p.textoAnual}</p>` : ''}
      ${p.incluso.length ? html`<ul class="tijolos-incluso">${p.incluso.map((t) => html`<li>${textoDaLoja(t, tabela)}</li>`)}</ul>` : ''}
      <div data-limites>${limites.length
    ? html`<p class="rotulo">Sem gastar, com uso justo por ciclo</p>${limites.map((l) => linhaValor(l.nome, html`até ${l.vezes} por ciclo${l.emBreve ? html` ${marcaEmBreve()}` : ''}`))}
          <p class="mudo pequeno">Passou do uso justo, a ação gasta os Tijolos do app de quem não tem plano, e o app pergunta antes. O uso justo renova a cada ${DIAS_DO_CICLO} dias desde a liberação do plano.</p>`
    : html`<p class="mudo pequeno">Sem limite por ciclo nas ações do plano.</p>`}</div>
      ${sempre.length ? html`<div data-sempre-em-tijolos><p class="rotulo">Sempre em Tijolos do app, com ou sem plano</p>${sempre.map((c) => linhaValor(html`${c.nome}${POR_OBRA.has(c.acao) ? ' por obra' : ''}${c.emBreve ? html` ${marcaEmBreve()}` : ''}`, custoComIcone(c.custo)))}</div>` : ''}
      <p class="mudo pequeno">Preço sugerido. Vale a partir da liberação.</p>
    </div>
    <footer class="cartao-rodape"><div class="acoes tijolos-acoes">
      ${botao({ rotulo: rotuloMensal, acao: 'escolher-plano', largo: true, dados: { plano: p.id, periodo: 'mensal' } })}
      ${botao({ rotulo: rotuloAnual, acao: 'escolher-plano', tipo: 'secundario', largo: true, dados: { plano: p.id, periodo: 'anual' } })}
    </div></footer>
  </section>`;
}

/** Quem tem um plano que saiu da venda: ele continua até o fim do que foi pago, e não se renova. */
function avisoDoPlanoAntigo(situacao) {
  if (!situacao.antigo) return '';
  return html`<div data-plano-antigo>${nota({ tipo: 'info', titulo: 'Você tem um plano antigo.', texto: `Ele ${situacao.ate ? `vale até ${data(situacao.ate)}` : 'continua valendo'}, com o que já dava. Ele saiu da venda e não se renova; quando acabar, você pode assinar o plano de hoje.` })}</div>`;
}

async function renderPlanos(ctx) {
  ctx.observar(['contas']);
  const [tabela, planos, situacao] = await Promise.all([tabelaDeTijolos(), pagamentos.planos(), pagamentos.situacao()]);
  const gratis = tijolosGratisPorMes(tabela);
  ctx.mostrar(html`
    <p class="mudo" data-texto-do-plano>${textoDoPlano(situacao, { comTabela: false })}</p>
    ${avisoDoPlanoAntigo(situacao)}
    ${planos.map((p) => cartaoDoPlano(p, tabela, situacao))}
    ${secao('Uso justo', html`<div class="pilha-p" data-uso-justo-da-loja>
      <p class="mudo">Uso justo é quantas vezes por ciclo cada ação sai sem gastar no plano. Passou dele, a ação gasta Tijolos do app como sem plano, e o app pergunta antes.</p>
      ${gratis ? html`<p class="mudo" data-sem-plano>Sem plano: todo mês entram ${tijolos(gratis)} grátis, que não acumulam. Tudo o que custa sai deles e, depois, dos comprados, que não vencem.</p>` : ''}
    </div>`, ladoComDuvida('', 'tijolos', { rotulo: 'os planos' }), 'prancheta')}
    ${secaoDasCondicoes(tabela)}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>O plano vale a partir da liberação: ${DIAS_MENSAL} dias no mensal, ${DIAS_ANUAL} no anual.</li>
      <li>O uso justo e os Tijolos do app do plano contam por ciclo de ${DIAS_DO_CICLO} dias desde a liberação; no anual, os Tijolos do app do plano entram no começo de cada ciclo.</li>
      <li>Eles não acumulam: o que sobra vence no fim do ciclo.</li>
      <li>No fim do prazo o plano volta para "nenhum": voltam os Tijolos do app grátis do mês e as ações voltam a custar; os seus dados nunca ficam presos.</li>
      <li>Renovar é liberar de novo: o mesmo plano renovado antes do fim soma os dias novos ao fim do atual.</li>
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

/** Renovação ou troca de plano: o que muda na conta se o pedido for liberado hoje. */
async function mudancaDoPlano(ctx, p) {
  if (p.tipo !== 'plano') return { renova: false, depois: null, troca: null };
  const hoje = tempo.diaLocal();
  const atual = ctx.conta && ctx.conta.assinatura ? ctx.conta.assinatura : null;
  const depois = assinaturaDoPedido(p, hoje, atual);
  const renova = Boolean(depois) && planoVigente(atual, hoje) === p.item;
  const tabela = await tabelaDeTijolos();
  const troca = trocaDePlano(p, atual, hoje, tabela);
  // Plano que saiu da venda: a tela não repete o nome dele, diz "O seu plano antigo" (decisão do dono, 06/12/2026).
  const antigo = Boolean(troca) && !(tabela.planos || []).some((x) => x.id === troca.plano);
  return { renova, depois, troca: troca ? { ...troca, antigo } : null };
}

/** "Este plano troca o seu plano atual." (no resumo e no pagamento, logo acima do campo da senha). */
function avisoDeTroca(troca) {
  if (!troca) return '';
  return html`<div data-troca-de-plano>${nota({ tipo: 'alerta', titulo: 'Este plano troca o seu plano atual.', texto: `${troca.antigo ? 'O seu plano antigo' : troca.nome}${troca.ate ? `, que vale até ${data(troca.ate)},` : ''} deixa de valer na liberação. O novo plano vale a partir do dia da liberação.` })}</div>`;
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
  let vale = '';
  if (p.tipo === 'plano' && p.dias) {
    vale = renova
      ? linhaValor('Vale', `mais ${p.dias} dias, depois do fim do plano atual (até ${data(depois.ate)})`)
      : linhaValor('Vale', `${p.dias} dias a partir da liberação`);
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
        ${p.tipo !== 'plano' && textoDoPagamento(p.pagamento) ? html`<p class="mudo pequeno" data-pagamento-do-pedido>${textoDoPagamento(p.pagamento)}</p>` : ''}
        ${linhaValor('Conta que recebe', p.contaNome || 'sua conta')}`,
  })}</div>
    ${renova ? html`<div data-renovacao>${nota({ tipo: 'info', texto: `Renovação: os dias que faltam no plano atual continuam valendo. O plano passa a valer até ${data(depois.ate)}.` })}</div>` : ''}
    ${avisoDeTroca(troca)}
    ${p.tipo === 'plano' && p.incluso && p.incluso.length ? secao('O que entra no plano', html`<ul class="tijolos-incluso">${p.incluso.map((t) => html`<li>${textoDaLoja(t, tabela)}</li>`)}</ul>`) : ''}
    <p class="mudo">Os Tijolos do app entram na conta de ${p.contaNome || 'quem pediu'}, neste app. Nada é cobrado nesta versão.</p>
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

const COMUM = Object.freeze({ simulado: true, exemplo: 'valores sugeridos' });

export const rotas = [
  { padrao: /^tijolos$/, titulo: 'Tijolos do app', ...COMUM, render: renderInicio },
  // "Comprar": o título inteiro cabe no topo em 360 px (a tela já diz "Tijolos do app" logo abaixo).
  { padrao: /^tijolos-comprar$/, titulo: 'Comprar', ...COMUM, render: renderComprar },
  { padrao: /^tijolos-planos$/, titulo: 'Planos', ...COMUM, render: renderPlanos },
  { padrao: /^tijolos-pedido$/, titulo: 'Resumo do pedido', ...COMUM, render: renderPedido },
  { padrao: /^tijolos-pagamento$/, titulo: 'Pagamento', ...COMUM, render: renderPagamento },
  { padrao: /^tijolos-comprovante$/, titulo: 'Comprovante', ...COMUM, render: renderComprovante },
];
