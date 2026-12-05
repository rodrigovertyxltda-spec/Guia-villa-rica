// Tijolos: a loja dos créditos de uso do app (seção "Planos e Tijolos").
// Saldo, extrato, quanto custa cada ação, Tijolos avulsos e planos, com o valor sugerido. O fluxo de compra é
// escolher → resumo do pedido → pagamento → comprovante. Pix e cartão ainda não estão ligados ("em breve"): o
// pedido é liberado pela senha de liberação, conferida neste aparelho (js/servicos/pagamentos.js).
// NADA É COBRADO: o app não movimenta dinheiro. Todo número vem de dados/tijolos.json; esta tela não tem nenhum.
// A senha digitada não fica guardada em lugar nenhum: o campo é limpo assim que o pedido é enviado.

import * as pagamentos from '../servicos/pagamentos.js';
import { extrato, saldoDe, tabelaDeTijolos } from '../permissoes.js';
import {
  tabelaDeCustos, limitesDoPlanoNaTela, textoDoMovimento, detalheDoMovimento, TEXTO_VALOR_A_DEFINIR, DIAS_DO_PERIODO,
  assinaturaDoPedido, trocaDePlano, planoVigente,
} from '../nucleo/tijolos.js';
import * as tempo from '../tempo.js';
import {
  html, botao, campo, cartao, secao, lista, linhaValor, nota, vazio, etiqueta, aviso, numero,
  dinheiro, data, dataHora, rotaDaTrava, esquecerRotaDaTrava,
} from '../ui.js';

/** Quantas linhas do extrato aparecem antes de "Ver o extrato inteiro". */
const LINHAS_DO_EXTRATO = 30;
/** Tamanho máximo do campo da senha de liberação (letras). */
const TAMANHO_DA_SENHA = 200;

const NOME_DO_PERIODO = Object.freeze({ mensal: 'mensal', anual: 'anual' });
const DIAS_MENSAL = DIAS_DO_PERIODO.mensal;
const DIAS_ANUAL = DIAS_DO_PERIODO.anual;

// O pedido em andamento (o que pagamentos.pedir() devolveu) e o comprovante do último pedido liberado.
// Ficam só na memória da página: o pedido não grava nada e não cobra nada até a liberação.
let pedidoAtual = null;
let comprovanteAtual = null;
// Conta que pediu o extrato inteiro nesta abertura do app (o redesenho da tela mantém a escolha).
let extratoInteiroDa = null;

/**
 * Começa um pedido de Tijolos avulsos ou de plano e guarda para o resumo e o pagamento.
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

/** Preço sugerido em reais, ou "valor a definir" enquanto o dono não define (preço null na tabela). */
function valorSugerido(centavos) {
  return typeof centavos === 'number' && Number.isFinite(centavos) ? dinheiro(centavos) : TEXTO_VALOR_A_DEFINIR;
}

function tijolos(n) {
  return n === 1 ? '1 Tijolo' : `${numero(n, 0)} Tijolos`;
}

function custoNaTela(n) {
  if (n === null || n === undefined) return 'a definir';
  return n === 0 ? 'sem custo' : tijolos(n);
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

function textoDoPlano(s) {
  if (s.plano === 'nenhum') {
    return s.venceuEm
      ? `O seu plano valeu até ${data(s.venceuEm)}. As ações voltaram a custar Tijolos; tudo o que já está registrado continua aberto.`
      : 'Sem plano: cada ação que custa gasta os Tijolos da tabela abaixo.';
  }
  const partes = [s.periodo ? `${s.nome} · ${NOME_DO_PERIODO[s.periodo] || s.periodo}` : s.nome];
  if (s.ate) partes.push(`vale até ${data(s.ate)}`);
  if (typeof s.dias === 'number') {
    if (s.dias === 0) partes.push('acaba hoje');
    else partes.push(s.dias === 1 ? 'falta 1 dia' : `faltam ${s.dias} dias`);
  }
  return partes.join(' · ');
}

const AVISO_DO_TIJOLO = 'Tijolos são créditos de uso do app: só pagam recursos do próprio app. Não pagam loja nem equipe e não passam de uma pessoa para outra.';
const AVISO_SEM_COBRANCA = 'Nesta versão nada é cobrado: o app não movimenta dinheiro. Pix e cartão chegam em uma versão nova; até lá, o pedido é liberado pela senha de liberação.';

// ───────────────────────── #tijolos: saldo, custos e extrato ─────────────────────────

async function renderInicio(ctx) {
  ctx.observar(['tijolos', 'contas']);
  const [tabela, movimentos, situacao, saldo] = await Promise.all([
    tabelaDeTijolos(), extrato(ctx.conta.id), pagamentos.situacao(), saldoDe(ctx.conta.id),
  ]);
  const custos = tabelaDeCustos(tabela);
  const inteiro = extratoInteiroDa === ctx.conta.id;
  const visiveis = inteiro ? movimentos : movimentos.slice(0, LINHAS_DO_EXTRATO);

  const cartaoDoSaldo = cartao({
    destaque: true,
    titulo: 'Seu saldo',
    sub: 'Créditos de uso do app. O saldo é a soma do extrato.',
    conteudo: html`<p class="numero-grande tijolos-saldo" data-saldo-da-loja="${saldo}">${tijolos(saldo)}</p>
      <div class="tijolos-plano" data-plano="${situacao.plano}">
        <p class="rotulo">Plano</p>
        <p data-texto-do-plano>${textoDoPlano(situacao)}</p>
      </div>`,
    rodape: html`<div class="acoes tijolos-acoes">${botao({ rotulo: 'Comprar Tijolos', href: '#tijolos-comprar', icone: 'tijolo', largo: true })}${botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario', largo: true })}</div>`,
  });

  const tabelaDeAcoes = secao('Quanto custa cada ação', html`
    <p class="mudo pequeno">Valores sugeridos, que ainda podem mudar. Com assinatura, o dia a dia sai sem custo.</p>
    <ul class="lista tijolos-custos" data-custos>
      ${custos.map((c) => html`<li><div class="lista-item" data-acao-de-custo="${c.acao}">
        <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${c.nome}</span>
          <span class="lista-sub">Com assinatura: ${custoNaTela(c.custoAssinante)}</span></span>
          <span class="lista-lado">${custoNaTela(c.custo)}</span></span>
      </div></li>`)}
      <li><div class="lista-item" data-acao-de-custo="ver-e-registrar"><span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">Ver a obra e registrar o dia a dia</span>
        <span class="lista-sub">Compra feita, foto, presença, pagamento, backup e reabrir um arquivo já gerado</span></span>
        <span class="lista-lado">sem custo</span></span></div></li>
    </ul>
    <p class="mudo pequeno">Sem Tijolos você continua vendo tudo e registrando o dia a dia. Só as ações que custam ficam travadas.</p>`);

  const linhas = visiveis.map((m) => {
    const detalhe = detalheDoMovimento(m);
    const sub = [dataHora(m.criadoEm), detalhe, m.tipo === 'gasto' && m.quemNome ? `por ${m.quemNome}` : ''].filter(Boolean).join(' · ');
    return {
      titulo: textoDoMovimento(m),
      sub,
      lado: quantidadeNoExtrato(Number(m.quantidade) || 0),
      dados: { movimento: m.id, liberacao: m.liberacao || '' },
    };
  });
  const verTudo = !inteiro && movimentos.length > LINHAS_DO_EXTRATO
    ? botao({ rotulo: 'Ver o extrato inteiro', acao: 'extrato-inteiro', tipo: 'texto', largo: true }) : '';
  const secaoDoExtrato = secao('Extrato', movimentos.length
    ? html`<div data-extrato>${lista(linhas)}</div>${verTudo}`
    : vazio({ icone: 'tijolo', titulo: 'Nenhum movimento ainda', texto: 'Os Tijolos que entram e saem aparecem aqui.' }));

  ctx.mostrar(html`${cartaoDoSaldo}${tabelaDeAcoes}${secaoDoExtrato}
    ${nota({ tipo: 'info', texto: AVISO_DO_TIJOLO })}
    <p class="mudo pequeno">Tijolos não vencem nesta versão. Reembolso e cancelamento: condições a definir.</p>`);

  ctx.acoes({
    'extrato-inteiro': () => {
      extratoInteiroDa = ctx.conta.id;
      ctx.atualizar();
    },
  });
}

// ───────────────────────── #tijolos-comprar: Tijolos avulsos ─────────────────────────

async function renderComprar(ctx) {
  const avulsos = await pagamentos.avulsos();
  ctx.mostrar(html`
    <p class="mudo">Escolha quantos Tijolos você quer. Depois vem o resumo do pedido e o pagamento.</p>
    ${avulsos.length ? secao('Tijolos avulsos', html`<div data-avulsos>${lista(avulsos.map((a) => ({
      titulo: a.rotulo,
      sub: `${tijolos(a.tijolos)} · valor sugerido`,
      lado: valorSugerido(a.preco),
      icone: 'tijolo',
      acao: 'escolher-avulso',
      dados: { item: a.id },
    })))}</div>`) : vazio({ icone: 'tijolo', titulo: 'Nenhum pacote de Tijolos à venda agora' })}
    ${secao('Assinatura', html`<div class="pilha-p"><p class="mudo">Com um plano, o dia a dia deixa de custar e entram Tijolos a cada liberação.</p>
      ${botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario', largo: true })}</div>`)}
    ${nota({ tipo: 'info', texto: AVISO_DO_TIJOLO })}`);

  ctx.acoes({
    'escolher-avulso': async (el) => {
      const r = await comecarPedido({ tipo: 'pacote', item: el.dataset.item });
      if (!r.ok) {
        aviso('Este pacote não está mais à venda. Escolha outro.', { tipo: 'erro' });
        return;
      }
      ctx.ir('tijolos-pedido');
    },
  });
}

// ───────────────────────── #tijolos-planos ─────────────────────────

function cartaoDoPlano(p, tabela, situacao) {
  const limites = limitesDoPlanoNaTela(p.id, tabela);
  const meu = situacao.plano === p.id;
  const rotuloMensal = `${meu ? 'Renovar' : 'Assinar'} por ${DIAS_MENSAL} dias`;
  const rotuloAnual = meu ? 'Renovar por 1 ano' : 'Assinar por 1 ano';
  return html`<section class="cartao tijolos-plano-cartao${meu ? ' cartao-destaque' : ''}" data-plano-da-loja="${p.id}">
    <header class="cartao-topo"><div class="cartao-titulos"><h3>${p.nome}</h3><p class="mudo">${tijolos(p.tijolosPorMes)} a cada liberação</p></div>
      ${meu ? html`<div class="selos">${etiqueta('seu plano', 'ok')}</div>` : ''}</header>
    <div class="cartao-corpo pilha-p">
      ${p.incluso.length ? html`<ul class="tijolos-incluso">${p.incluso.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
      <div data-limites>${limites.length
        ? html`<p class="rotulo">Limites por mês</p>${limites.map((l) => linhaValor(l.nome, `até ${l.vezes} por mês`))}
          <p class="mudo pequeno">Acima do limite, a ação custa os Tijolos de quem não assina. A conta recomeça a cada mês do calendário.</p>`
        : html`<p class="mudo pequeno">Sem limite por mês nas ações do plano.</p>`}</div>
      <div data-precos>
        ${linhaValor(`Mensal (${DIAS_MENSAL} dias)`, valorSugerido(p.preco))}
        ${linhaValor(`Anual (${DIAS_ANUAL} dias)`, valorSugerido(p.precoAnual))}
      </div>
      <p class="mudo pequeno">Valor sugerido. Vale a partir da liberação.</p>
    </div>
    <footer class="cartao-rodape"><div class="acoes tijolos-acoes">
      ${botao({ rotulo: rotuloMensal, acao: 'escolher-plano', largo: true, dados: { plano: p.id, periodo: 'mensal' } })}
      ${botao({ rotulo: rotuloAnual, acao: 'escolher-plano', tipo: 'secundario', largo: true, dados: { plano: p.id, periodo: 'anual' } })}
    </div></footer>
  </section>`;
}

async function renderPlanos(ctx) {
  ctx.observar(['contas']);
  const [tabela, planos, situacao] = await Promise.all([tabelaDeTijolos(), pagamentos.planos(), pagamentos.situacao()]);
  ctx.mostrar(html`
    <p class="mudo" data-texto-do-plano>${textoDoPlano(situacao)}</p>
    ${planos.map((p) => cartaoDoPlano(p, tabela, situacao))}
    ${nota({ tipo: 'info', texto: `O plano vale a partir da liberação: ${DIAS_MENSAL} dias no mensal, ${DIAS_ANUAL} no anual. No fim do prazo ele volta para "nenhum" e as ações voltam a custar Tijolos; os seus dados nunca ficam presos. Renovar é liberar de novo: o mesmo plano renovado antes do fim soma os dias novos ao fim do atual; outro plano troca o atual.` })}
    <p class="mudo pequeno">Reembolso e cancelamento: condições a definir.</p>`);

  ctx.acoes({
    'escolher-plano': async (el) => {
      const r = await comecarPedido({ tipo: 'plano', item: el.dataset.plano, periodo: el.dataset.periodo });
      if (!r.ok) {
        aviso('Este plano não está disponível agora.', { tipo: 'erro' });
        return;
      }
      ctx.ir('tijolos-pedido');
    },
  });
}

// ───────────────────────── #tijolos-pedido: resumo ─────────────────────────

function semPedido() {
  return vazio({
    icone: 'tijolo',
    titulo: 'Nenhum pedido em andamento',
    texto: 'Escolha os Tijolos ou o plano para ver o resumo do pedido.',
    acoes: [botao({ rotulo: 'Comprar Tijolos', href: '#tijolos-comprar' }), botao({ rotulo: 'Ver planos', href: '#tijolos-planos', tipo: 'secundario' })],
  });
}

async function renderPedido(ctx) {
  const p = daConta(ctx, pedidoAtual);
  if (!p) return semPedido();
  ctx.observar(['contas']);
  // Plano: renovar o mesmo plano que ainda vale soma os dias ao fim do atual; outro plano troca o atual (aviso).
  const hoje = tempo.diaLocal();
  const atual = ctx.conta && ctx.conta.assinatura ? ctx.conta.assinatura : null;
  const depois = p.tipo === 'plano' ? assinaturaDoPedido(p, hoje, atual) : null;
  const renova = Boolean(depois) && planoVigente(atual, hoje) === p.item;
  const troca = p.tipo === 'plano' ? trocaDePlano(p, atual, hoje, await tabelaDeTijolos()) : null;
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
        ${linhaValor('O que é', nomeComPeriodo(p.rotulo, p.tipo, p.periodo))}
        ${linhaValor(p.tipo === 'plano' ? 'Tijolos do plano' : 'Tijolos que entram', tijolos(p.tijolos))}
        ${vale}
        ${linhaValor('Valor sugerido', valorSugerido(p.preco))}
        ${linhaValor('Conta que recebe', p.contaNome || 'sua conta')}`,
    })}</div>
    ${renova ? html`<div data-renovacao>${nota({ tipo: 'info', texto: `Renovação: os dias que faltam no plano atual continuam valendo. O plano passa a valer até ${data(depois.ate)}.` })}</div>` : ''}
    ${troca ? html`<div data-troca-de-plano>${nota({ tipo: 'alerta', titulo: 'Este plano troca o seu plano atual.', texto: `${troca.nome}${troca.ate ? `, que vale até ${data(troca.ate)},` : ''} deixa de valer na liberação. O novo plano vale a partir do dia da liberação.` })}</div>` : ''}
    ${p.tipo === 'plano' && p.incluso && p.incluso.length ? secao('O que entra no plano', html`<ul class="tijolos-incluso">${p.incluso.map((t) => html`<li>${t}</li>`)}</ul>`) : ''}
    <p class="mudo">Os Tijolos entram na conta de ${p.contaNome || 'quem pediu'}, neste app. Nada é cobrado nesta versão.</p>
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

function textoDoErro(r) {
  if (r.motivo === 'espere') return `Muitas tentativas erradas. Espere ${r.espera} segundos e tente de novo. Nada foi liberado.`;
  return ERRO_DA_LIBERACAO[r.motivo] || 'Não deu para liberar agora. Nada foi liberado.';
}

async function renderPagamento(ctx) {
  const p = daConta(ctx, pedidoAtual);
  if (!p) return semPedido();
  const disponivel = await pagamentos.liberacaoDisponivel();
  const meios = pagamentos.meios();
  const formulario = disponivel
    ? html`<form class="pilha" data-acao="liberar" data-liberacao-por-senha novalidate>
        <p class="mudo">Quem tem a senha de liberação digita aqui. O app confere neste aparelho e libera o pedido.</p>
        ${campo({ rotulo: 'Senha de liberação', nome: 'senha', tipo: 'password', completar: 'off', maximo: TAMANHO_DA_SENHA })}
        <p class="campo-erro" data-erro-da-liberacao role="alert" hidden></p>
        ${botao({ rotulo: 'Liberar o pedido', envia: true, icone: 'cadeado', largo: true })}
      </form>`
    : html`<div data-pagamento-indisponivel>${nota({ tipo: 'alerta', titulo: 'Pagamento ainda não disponível.', texto: 'Nada foi cobrado e nada foi liberado. Quando o pagamento for ligado, é só voltar aqui.' })}</div>`;

  ctx.mostrar(html`
    ${cartao({ titulo: nomeComPeriodo(p.rotulo, p.tipo, p.periodo), sub: `${tijolos(p.tijolos)} · valor sugerido: ${valorSugerido(p.preco)}` })}
    ${secao('Como pagar', html`<div class="acoes" data-meios>
      ${meios.map((m) => botao({ rotulo: `${m.nome} · ${m.aviso}`, tipo: 'secundario', largo: true, desligado: !m.disponivel, dados: { meio: m.id } }))}
    </div>`)}
    ${secao('Liberação por senha', formulario)}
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
        // A conferência da senha leva de meio a dois segundos no celular: se a pessoa já saiu do pagamento,
        // ela não é puxada de volta. Recebe um aviso com o caminho para o comprovante.
        if (form.isConnected) {
          ctx.ir('tijolos-comprovante');
        } else {
          aviso('Pedido liberado. Os Tijolos já estão na conta.', { tipo: 'ok', acao: { rotulo: 'Ver o comprovante', fn: () => ctx.ir('tijolos-comprovante') } });
        }
        return;
      }
      if (!form.isConnected) {
        aviso(textoDoErro(r), { tipo: 'erro' });
        return;
      }
      erro.textContent = textoDoErro(r);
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
      icone: 'tijolo',
      titulo: 'Nenhum comprovante para mostrar',
      texto: 'Os pedidos liberados ficam no extrato, com a data e "liberado por senha".',
      acoes: botao({ rotulo: 'Ver meus Tijolos', href: '#tijolos' }),
    });
  }
  const voltarPara = rotaDaTrava();
  ctx.mostrar(html`
    <div data-comprovante="${c.tipo}">${nota({ tipo: 'ok', titulo: 'Pedido liberado.', texto: `${tijolos(c.tijolos)} na conta, ${c.texto}.` })}</div>
    ${cartao({
      titulo: 'Comprovante',
      sub: 'Liberação de Tijolos neste app. Não é recibo de pagamento.',
      conteudo: html`
        ${linhaValor('O que é', nomeComPeriodo(c.rotulo, c.tipo, c.periodo))}
        ${linhaValor('Tijolos que entraram', `+${numero(c.tijolos, 0)}`)}
        ${linhaValor('Valor sugerido', valorSugerido(c.preco))}
        ${linhaValor('Conta que recebeu', c.contaNome || 'sua conta')}
        ${linhaValor('Liberado em', dataHora(c.liberadoEm))}
        ${linhaValor('Como', c.texto)}
        ${c.ate ? linhaValor('Plano vale até', data(c.ate)) : ''}
        ${linhaValor('Saldo agora', tijolos(c.saldo))}`,
    })}
    <p class="mudo pequeno">Nada foi cobrado: nesta versão o app não movimenta dinheiro.</p>
    <div class="acoes">
      ${voltarPara ? botao({ rotulo: 'Voltar para onde eu estava', acao: 'voltar-para-a-trava', icone: 'voltar', largo: true }) : ''}
      ${botao({ rotulo: 'Ver meus Tijolos', href: '#tijolos', tipo: voltarPara ? 'secundario' : 'primario', largo: true })}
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

const COMUM = Object.freeze({ simulado: true, exemplo: 'valores de exemplo' });

export const rotas = [
  { padrao: /^tijolos$/, titulo: 'Tijolos', ...COMUM, render: renderInicio },
  { padrao: /^tijolos-comprar$/, titulo: 'Comprar Tijolos', ...COMUM, render: renderComprar },
  { padrao: /^tijolos-planos$/, titulo: 'Planos', ...COMUM, render: renderPlanos },
  { padrao: /^tijolos-pedido$/, titulo: 'Resumo do pedido', ...COMUM, render: renderPedido },
  { padrao: /^tijolos-pagamento$/, titulo: 'Pagamento', ...COMUM, render: renderPagamento },
  { padrao: /^tijolos-comprovante$/, titulo: 'Comprovante', ...COMUM, render: renderComprovante },
];
