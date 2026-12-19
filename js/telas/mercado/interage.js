// Interage: "Orçamentos pedidos" e "Meus contatos" (pedido do dono, 19/12/2026: "adicionar ele ou a loja, sempre no
// Interage"). O pedido de orçamento à loja ou ao profissional, com a linha do tempo e o que a pessoa faz em cada etapa:
// aceitar, recusar ou pedir ajuste; "Pagamento combinado" (como vai pagar e se já pagou, DIRETO com a loja ou o
// profissional, fora do app); "Recebi" (loja, com a compra indo para a obra se a pessoa quiser) ou "Concluir" com a
// nota de 1 a 5 (profissional). A loja ou o profissional de EXEMPLO responde sozinho (resposta simulada) e as etapas
// dele andam pelo botão "Avançar (simulação)": só para testar.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import * as servico from '../../servicos/mercado.js';
import * as regras from '../../nucleo/mercado.js';
import { mesDaTabelaDaObra } from '../../nucleo/orcamento.js';
import { html, botao, vazio, nota, secao, lista, campo, aviso, perguntar, confirmar, icone, cru, abas } from '../../ui.js';
import {
  ROTA_DAS_LOJAS, ROTA_DOS_PROFISSIONAIS, ROTA_DO_INTERAGE, rotaDaLoja, rotaDoPedido, rotaDoOrcamentoDoProfissional, seloExemplo,
  etiquetaDaSituacao, linhaDoTempo, respostaDaLojaHtml, respostaDoProfissionalHtml, recadoDoPagamento, abrirWhatsApp,
} from './comum.js';

let abaGuardada = 'pedidos';

function subDoPedido(p) {
  const espera = (regras.SITUACOES_DO_PEDIDO[p.situacao] || {}).espera || '';
  const oQue = p.tipo === 'loja' ? `${(p.linhas || []).length} ${(p.linhas || []).length === 1 ? 'item' : 'itens'}` : p.servico || 'serviço';
  return [oQue, espera].filter(Boolean).join(' · ');
}

/** 'interage': os orçamentos pedidos e os contatos salvos. */
export async function renderInterage(ctx) {
  ctx.observar([servico.COLECAO_PEDIDOS, servico.COLECAO_CONTATOS]);
  const [pedidos, contatos] = await Promise.all([servico.pedidosDoCliente(ctx.conta ? ctx.conta.id : null), servico.contatos()]);
  const aba = abaGuardada;
  const abertos = pedidos.filter(regras.emAberto);
  const fechados = pedidos.filter((p) => !regras.emAberto(p));
  ctx.acoes({
    aba: (el) => {
      abaGuardada = el.dataset.id === 'contatos' ? 'contatos' : 'pedidos';
      ctx.atualizar();
    },
    zap: async (el) => {
      const c = contatos.find((x) => x.id === el.dataset.contato);
      if (!c) return;
      await abrirWhatsApp({ ...c, exemplo: c.exemplo || !c.whatsapp }, `Olá! Te achei no Já deu Obra.`);
    },
    tirar: async (el) => {
      if (!(await confirmar({ titulo: 'Tirar dos contatos?', sim: 'Tirar', perigo: true }))) return;
      await servico.tirarContato(el.dataset.contato);
      ctx.atualizar();
    },
  });
  const linhaDoPedido = (p) => ({
    titulo: p.nome, sub: subDoPedido(p), selos: html`${etiquetaDaSituacao(p)}${p.exemplo ? seloExemplo() : ''}`,
    icone: p.tipo === 'loja' ? 'sacolaDeCompras' : 'lupaPessoa', href: `#${rotaDoPedido(p.id)}`, dados: { pedido: p.id },
  });
  const pedidosHtml = pedidos.length ? html`
    ${abertos.length ? secao('Em andamento', lista(abertos.map(linhaDoPedido))) : ''}
    ${fechados.length ? secao('Terminados', lista(fechados.map(linhaDoPedido))) : ''}`
    : vazio({ icone: 'orcamentoPedido', titulo: 'Nenhum orçamento pedido ainda', texto: 'Peça para uma loja ou um profissional perto de você.', pequeno: true, acoes: [botao({ rotulo: 'Lojas perto', href: `#${ROTA_DAS_LOJAS}`, icone: 'sacolaDeCompras' }), botao({ rotulo: 'Profissionais perto', href: `#${ROTA_DOS_PROFISSIONAIS}`, tipo: 'secundario', icone: 'lupaPessoa' })] });
  const contatoHtml = (c) => html`<li class="mkt-contato" data-contato="${c.id}">
    <span class="mkt-loja-texto"><span class="mkt-loja-nome"><strong>${c.nome}</strong>${c.exemplo ? seloExemplo() : ''}</span><span class="mudo pequeno">${[c.tipo === 'loja' ? 'Loja' : 'Profissional', c.sub, c.bairro, c.cidade].filter(Boolean).join(' · ')}</span></span>
    <span class="lado">
      ${botao({ rotulo: c.tipo === 'loja' ? 'Ver loja' : 'Pedir orçamento', href: `#${c.tipo === 'loja' ? rotaDaLoja(c.ref) : rotaDoOrcamentoDoProfissional(c.ref)}`, tipo: 'secundario' })}
      <button class="botao-icone" type="button" data-acao="zap" data-contato="${c.id}" aria-label="WhatsApp de ${c.nome}">${icone('balao')}</button>
      <button class="botao-icone" type="button" data-acao="tirar" data-contato="${c.id}" aria-label="Tirar ${c.nome} dos contatos">${icone('lixeira')}</button>
    </span>
  </li>`;
  const lojas = contatos.filter((c) => c.tipo === 'loja');
  const pros = contatos.filter((c) => c.tipo !== 'loja');
  const contatosHtml = contatos.length ? html`
    ${lojas.length ? secao('Lojas', html`<ul class="mkt-contatos">${lojas.map(contatoHtml)}</ul>`) : ''}
    ${pros.length ? secao('Profissionais', html`<ul class="mkt-contatos">${pros.map(contatoHtml)}</ul>`) : ''}`
    : vazio({ icone: 'cartaoDeVisita', titulo: 'Nenhum contato ainda', texto: 'Toque em "Adicionar aos contatos" numa loja ou num profissional. Quem você pede orçamento entra sozinho.', pequeno: true, acoes: botao({ rotulo: 'Lojas perto', href: `#${ROTA_DAS_LOJAS}`, tipo: 'secundario' }) });
  return html`<div class="pilha mkt" data-interage data-aba="${aba}">
    ${abas({ itens: [{ id: 'pedidos', rotulo: 'Orçamentos pedidos', contagem: abertos.length }, { id: 'contatos', rotulo: 'Meus contatos', contagem: contatos.length }], ativa: aba })}
    <div data-interage-conteudo>${aba === 'contatos' ? contatosHtml : pedidosHtml}</div>
  </div>`;
}

async function registrarCompraNaObra(p, ctx) {
  const obraId = p.obra;
  if (!obraId || !p.resposta) return false;
  const perm = await permissoes.contexto(obraId).catch(() => null);
  if (!perm || !perm.obra || !perm.atuante || !perm.pode('registrarCompra')) return false;
  const id = `mkt${p.id}`.slice(0, 80);
  if (await dados.ler('compras', id)) return true;
  const itens = p.resposta.itens.filter((l) => l.preco !== null && l.total > 0).map((l) => ({ item: null, codigo: '', descricao: l.nome, unidade: l.unidade, quantidade: Number(l.quantidade), valor: l.total }));
  if (p.resposta.taxa > 0) itens.push({ item: null, codigo: '', descricao: 'Entrega', unidade: 'un', quantidade: 1, valor: p.resposta.taxa });
  const hoje = tempo.diaLocal();
  await dados.gravar('compras', {
    id, obra: obraId, cotacao: null, proposta: null, loja: null, lojaNome: p.nome, tipo: 'material', itens,
    valor: itens.reduce((t, l) => t + l.valor, 0), data: hoje, nota: null, situacaoFiscal: 'sem-nota', tabelaMes: mesDaTabelaDaObra(perm.obra) || null,
    recebimento: { por: ctx.conta ? ctx.conta.id : null, porNome: (ctx.conta && ctx.conta.nome) || '', foto: null, quando: hoje },
    devolucao: null, quem: ctx.conta ? ctx.conta.id : null, quemNome: (ctx.conta && ctx.conta.nome) || '', pedidoDaLoja: p.id,
  });
  return true;
}

/** 'interage-pedido-<id>': o pedido, a resposta, a linha do tempo e o que fazer agora. */
export async function renderPedido(ctx, id) {
  let p = await servico.pedido(id);
  if (!p) return vazio({ icone: 'orcamentoPedido', titulo: 'Pedido não encontrado', acoes: botao({ rotulo: 'Voltar para o Interage', href: `#${ROTA_DO_INTERAGE}` }) });
  ctx.observar([servico.COLECAO_PEDIDOS]);
  p = await servico.simularRespostaSeHora(p);
  ctx.titulo(p.nome);
  // O exemplo ainda não "respondeu": a tela se refaz quando der a hora da resposta simulada.
  if (p.exemplo && p.situacao === 'enviado' && p.respostaSimuladaEm) {
    const falta = Math.max(300, Date.parse(p.respostaSimuladaEm) - tempo.milissegundos() + 200);
    const relogio = setTimeout(() => ctx.atualizar(), falta);
    ctx.aoSair(() => clearTimeout(relogio));
  }
  const hoje = tempo.diaLocal();
  const pode = regras.acoesPossiveis(p, 'cliente');
  const alvo = p.tipo === 'loja' ? await servico.loja(p.ref) : await servico.profissional(p.ref);
  let obraNome = '';
  if (p.obra) {
    const obra = await dados.ler('obras', p.obra).catch(() => null);
    obraNome = obra && !obra.removido ? obra.nome || 'a obra' : '';
  }
  const agir = async (acao, extra = {}) => {
    const r = await servico.agir(p.id, acao, { quem: 'cliente', ...extra });
    if (r.erro) {
      aviso(r.erro === 'nota' ? 'Escolha a nota de 1 a 5.' : r.erro === 'forma' ? 'Diga como vai pagar.' : 'O pedido mudou. Veja de novo.', { tipo: 'erro' });
      ctx.atualizar();
      return null;
    }
    ctx.atualizar();
    return r.pedido;
  };
  ctx.acoes({
    aceitar: async () => {
      const feito = await agir('aceitar');
      if (feito) aviso(p.tipo === 'profissional' ? 'Aceito. A data entrou na agenda do profissional.' : 'Aceito. Agora combine o pagamento com a loja.', { tipo: 'ok' });
    },
    recusar: async () => {
      if (await confirmar({ titulo: 'Recusar o orçamento?', sim: 'Recusar', perigo: true })) await agir('recusar');
    },
    ajuste: async () => {
      const texto = await perguntar({ titulo: 'O que mudar no orçamento?', rotulo: 'Pedido de ajuste', linhas: 3, exemplo: 'Ex.: dá para fazer mais barato à vista? Troque a marca do cimento.', sim: 'Pedir ajuste' });
      if (texto) await agir('ajuste', { texto });
    },
    pagamento: (_f, _e, v) => agir('pagamento', { pagamento: { forma: v.forma, pago: v.pago === true, obs: v.obs } }),
    pago: () => agir('pago'),
    recebi: async (_form, _e, v) => {
      const feito = await agir('recebi');
      if (feito && v && v.obra === true) {
        const ok = await registrarCompraNaObra(feito, ctx).catch(() => false);
        aviso(ok ? `Recebido. A compra entrou nas compras de ${obraNome}.` : 'Recebido. Não deu para pôr nas compras da obra.', { tipo: ok ? 'ok' : 'info' });
      } else if (feito) aviso('Recebido.', { tipo: 'ok' });
    },
    concluir: (_f, _e, v) => agir('concluir', { avaliacao: { nota: Number(v.nota), comentario: v.comentario } }),
    cancelar: async () => {
      if (await confirmar({ titulo: 'Cancelar o pedido?', texto: 'Avise a loja ou o profissional no WhatsApp também.', sim: 'Cancelar o pedido', nao: 'Voltar', perigo: true })) await agir('cancelar');
    },
    simular: async () => {
      await servico.simularVendedor(p);
      ctx.atualizar();
    },
    zap: () => abrirWhatsApp(alvo || { exemplo: true }, p.mensagem || `Olá! Sobre o meu pedido no Já deu Obra.`),
  });

  const r = p.resposta;
  const temSimulacao = p.exemplo && regras.proximaDoVendedor(p) && !(p.situacao === 'enviado' && p.respostaSimuladaEm && Date.parse(p.respostaSimuladaEm) > tempo.milissegundos());
  const acoesHtml = [];
  if (pode.includes('aceitar')) {
    acoesHtml.push(html`<div class="pilha-p" data-decidir>
      ${botao({ rotulo: 'Aceitar o orçamento', acao: 'aceitar', largo: true, icone: 'certo' })}
      ${botao({ rotulo: 'Pedir ajuste', acao: 'ajuste', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Recusar', acao: 'recusar', tipo: 'texto', largo: true })}
    </div>`);
  }
  if (pode.includes('pagamento')) {
    const formas = r && r.formas && r.formas.length ? r.formas : regras.FORMAS_DE_PAGAR;
    acoesHtml.push(html`<form class="pilha cartao" data-acao="pagamento" novalidate data-form-pagamento>
      <h3>Pagamento combinado</h3>
      <p class="mudo pequeno">Combine com ${p.tipo === 'loja' ? 'a loja' : 'o profissional'} no WhatsApp e marque aqui como vai pagar. O pagamento é direto com ${p.tipo === 'loja' ? 'a loja' : 'ele'}, fora do app.</p>
      ${campo({ rotulo: 'Como vai pagar', nome: 'forma', tipo: 'select', valor: formas[0], opcoes: [...formas, 'Outro jeito'].map((f) => ({ valor: f, rotulo: f })) })}
      ${campo({ rotulo: p.tipo === 'profissional' ? 'Sinal, parcelas ou recado (opcional)' : 'Recado (opcional)', nome: 'obs', exemplo: p.tipo === 'profissional' ? 'Ex.: sinal de 30% e o resto no fim' : 'Ex.: pago na entrega' })}
      <label class="campo campo-marca"><input type="checkbox" name="pago"><span>Já paguei</span></label>
      ${botao({ rotulo: 'Guardar o pagamento combinado', envia: true, largo: true })}
    </form>`);
  }
  if (pode.includes('recebi')) {
    acoesHtml.push(html`<form class="pilha cartao" data-acao="recebi" novalidate data-form-recebi>
      <h3>${p.situacao === 'pronto' ? 'Já retirou?' : 'O material chegou?'}</h3>
      <p class="mudo pequeno">Confira a quantidade e se nada veio quebrado.</p>
      ${obraNome && r ? html`<label class="campo campo-marca"><input type="checkbox" name="obra" checked><span>Pôr nas compras da obra <strong>${obraNome}</strong> com o valor do orçamento</span></label>` : ''}
      ${botao({ rotulo: 'Recebi', envia: true, largo: true, icone: 'certo' })}
    </form>`);
  }
  if (pode.includes('concluir')) {
    acoesHtml.push(html`<form class="pilha cartao" data-acao="concluir" novalidate data-form-nota>
      <h3>O serviço ficou bom?</h3>
      <fieldset class="mkt-nota"><legend>Nota de 1 a 5</legend>${[1, 2, 3, 4, 5].map((n) => html`<label class="mkt-nota-op"><input type="radio" name="nota" value="${String(n)}"${n === 5 ? cru(' checked') : ''}><span>${String(n)}</span></label>`)}</fieldset>
      ${campo({ rotulo: 'Comentário curto (opcional)', nome: 'comentario', maximo: 200, exemplo: 'Ex.: caprichoso e pontual' })}
      ${botao({ rotulo: 'Concluir e dar a nota', envia: true, largo: true })}
    </form>`);
  }
  if (pode.includes('pago')) acoesHtml.push(botao({ rotulo: 'Marcar que já paguei', acao: 'pago', tipo: 'secundario', largo: true }));

  return html`<div class="pilha mkt" data-pedido="${p.id}" data-situacao-do-pedido="${p.situacao}">
    <p class="lado">${etiquetaDaSituacao(p)}${p.exemplo ? seloExemplo() : ''}</p>
    ${p.situacao === 'enviado' ? nota({ tipo: 'info', texto: p.exemplo ? 'Esperando a resposta. Este exemplo responde sozinho em alguns segundos.' : `Esperando ${p.tipo === 'loja' ? 'a loja' : 'o profissional'} responder no WhatsApp. Quando chegar o orçamento, ele aparece aqui.` }) : ''}
    ${r ? secao(p.tipo === 'loja' ? 'O orçamento da loja' : 'O orçamento do profissional', p.tipo === 'loja' ? respostaDaLojaHtml(p) : respostaDoProfissionalHtml(p, hoje)) : ''}
    ${p.tipo === 'profissional' && r && ['aceito', 'pagamento', 'comecou', 'terminado'].includes(p.situacao) ? html`<p class="pequeno" data-data-marcada>${icone('data')} Marcado para <strong>${regras.textoDoDia(r.inicio, hoje)}</strong> na agenda do profissional.</p>` : ''}
    ${p.pagamento ? html`<p class="pequeno" data-pagamento-combinado>Pagamento: <strong>${p.pagamento.forma}</strong>${p.pagamento.obs ? ` · ${p.pagamento.obs}` : ''} · ${p.pagamento.pago ? 'já pago' : 'falta pagar'}</p>` : ''}
    ${p.avaliacao ? html`<p class="pequeno" data-nota="${String(p.avaliacao.nota)}">Sua nota: <strong>${String(p.avaliacao.nota)} de 5</strong>${p.avaliacao.comentario ? ` · "${p.avaliacao.comentario}"` : ''}</p>` : ''}
    ${acoesHtml}
    ${temSimulacao ? html`<div class="mkt-simulacao" data-simulacao>${botao({ rotulo: `Avançar (simulação): ${regras.ACOES_DO_PEDIDO[regras.proximaDoVendedor(p)].nome.toLowerCase()}`, acao: 'simular', tipo: 'secundario', largo: true })}<p class="mudo pequeno">${p.tipo === 'loja' ? 'A loja' : 'O profissional'} é de exemplo: toque para ver o próximo passo.</p></div>` : ''}
    ${regras.emAberto(p) ? recadoDoPagamento(p.tipo) : ''}
    ${secao('O que você pediu', p.tipo === 'loja' ? html`<div class="pilha-p">
      <ul class="mkt-lista-obra">${(p.linhas || []).map((l) => html`<li>${regras.quantidadeTexto(l.quantidade)} ${regras.unidadeNoPlural(l.unidade, l.quantidade)} · ${l.nome}</li>`)}</ul>
      <p class="pequeno">${p.entrega === 'retirar' ? 'Vou retirar na loja.' : `Entrega no ${[p.onde && p.onde.bairro, p.onde && p.onde.cidade].filter(Boolean).join(', ')}.`}</p>
      ${p.obs ? html`<p class="pequeno">Observação: ${p.obs}</p>` : ''}
    </div>` : html`<div class="pilha-p"><p><strong>${p.servico}</strong></p>${p.oQue ? html`<p class="pequeno">${p.oQue}</p>` : ''}${p.quando ? html`<p class="pequeno">Quando: ${p.quando}</p>` : ''}</div>`)}
    ${secao('Linha do tempo', linhaDoTempo(p))}
    <div class="lado">
      ${botao({ rotulo: 'Falar no WhatsApp', acao: 'zap', tipo: 'secundario', icone: 'balao' })}
      ${pode.includes('cancelar') ? botao({ rotulo: 'Cancelar o pedido', acao: 'cancelar', tipo: 'texto' }) : ''}
    </div>
  </div>`;
}
