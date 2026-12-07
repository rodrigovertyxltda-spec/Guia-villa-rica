// Pedidos de orçamento recebidos (lado do profissional). Sem o servidor, os clientes ainda não chegam de verdade: a tela
// mostra pedidos de exemplo (marcados "exemplo"). "Responder": texto (com microfone), valor ou faixa em reais e prazo em
// dias. Responder é grátis enquanto dados/rede.json (pedidoDeOrcamento.custo) for 0. Com custo, a resposta passa pela
// porta de Tijolos do app (permissoes.fazerComCusto, ação 'responderOrcamento', uma vez por pedido) quando a porta
// tiver essa ação (pedido à integração); até lá, a tela diz que a cobrança ainda não funciona e não deixa responder
// (regras.cobrancaDaResposta): nada de oferecer uma cobrança que não funciona.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import {
  html, botao, nota, vazio, etiqueta, aviso, folha, campo, data, tijolosComIcone, acaoPrincipal,
} from '../../ui.js';
import { campoComVoz } from '../voz.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import {
  COLECOES, RESPOSTA, ACAO_DA_RESPOSTA, pedidosDeExemplo, lerResposta, cobrancaDaResposta, mandarResposta, textoDaRespostaFechada,
} from './regras.js';
import {
  bases, cadastroDaConta, podeMexer, semCadastro, recusado, garantirEstilo, hoje, erroDe,
} from './comum.js';

/** Os pedidos deste cadastro, do mais novo para o mais velho. */
export async function pedidosDoCadastro(cadastroId) {
  if (!cadastroId) return [];
  return dados.listar(COLECOES.pedidos, { onde: { profissional: cadastroId }, ordem: '-recebidoEm' });
}

/** "R$ 1.000,00" ou "de R$ 800,00 a R$ 1.200,00". */
export function textoDoValor(resposta) {
  if (!resposta) return '';
  if (resposta.valorMin === resposta.valorMax) return formatarReais(resposta.valorMin);
  return `de ${formatarReais(resposta.valorMin)} a ${formatarReais(resposta.valorMax)}`;
}

function cartaoDoPedido(p, fechada) {
  const respondido = p.situacao === 'respondido' && p.resposta;
  return html`<section class="cartao" data-pedido="${p.id}" data-situacao="${respondido ? 'respondido' : 'novo'}">
    <header class="cartao-topo">
      <div class="cartao-titulos">
        <h3 data-pedido-cliente>${p.clienteNome || 'Cliente'}</h3>
        <p class="mudo">${[p.cidade, p.uf].filter(Boolean).join(' · ')}${p.recebidoEm ? ` · recebido em ${data(p.recebidoEm)}` : ''}</p>
      </div>
      <div class="selos">${etiqueta(respondido ? 'respondido' : 'novo', respondido ? 'ok' : 'alerta')}${p.exemplo ? etiqueta('exemplo') : ''}</div>
    </header>
    <div class="cartao-corpo pilha-p">
      <p data-pedido-texto>${p.texto}</p>
      ${respondido ? html`<div class="prof-resposta pilha-p" data-resposta>
        <p class="pequeno"><strong>Sua resposta:</strong> <span data-resposta-texto>${p.resposta.texto}</span></p>
        <p class="pequeno" data-resposta-valor>Valor: ${textoDoValor(p.resposta)} · prazo: ${p.resposta.prazoDias} ${p.resposta.prazoDias === 1 ? 'dia' : 'dias'}</p>
      </div>` : ''}
      ${botao({ rotulo: respondido ? 'Mudar a resposta' : 'Responder', acao: 'responder', tipo: 'secundario', icone: 'mensagem', dados: { pedido: p.id }, desligado: fechada })}
    </div>
  </section>`;
}

function formularioDaResposta(p, erros, valores, cobranca) {
  const r = valores || (p.resposta ? {
    texto: p.resposta.texto,
    valorMin: p.resposta.valorMin === null ? '' : String(p.resposta.valorMin / 100).replace('.', ','),
    valorMax: p.resposta.valorMax === p.resposta.valorMin ? '' : String(p.resposta.valorMax / 100).replace('.', ','),
    prazo: String(p.resposta.prazoDias || ''),
  } : {});
  return html`<form class="pilha" data-acao="gravar-resposta" data-form-resposta novalidate>
    <p class="mudo pequeno" data-texto-do-pedido>${p.texto}</p>
    ${campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'Sua resposta', valor: r.texto, linhas: 4, maximo: RESPOSTA.texto, exemplo: 'Ex.: faço o serviço com material incluso; posso visitar na semana que vem' })}
    ${erroDe(erros, 'texto') ? html`<p class="campo-erro" data-erro-campo="texto">${erroDe(erros, 'texto')}</p>` : ''}
    <div class="grade-2">
      ${campo({ rotulo: 'Valor em reais (ou de)', nome: 'valorMin', valor: r.valorMin, modo: 'decimal', maximo: 16, erro: erroDe(erros, 'valorMin') })}
      ${campo({ rotulo: 'até (se for faixa)', nome: 'valorMax', valor: r.valorMax, modo: 'decimal', maximo: 16, erro: erroDe(erros, 'valorMax') })}
    </div>
    ${campo({ rotulo: 'Prazo em dias', nome: 'prazo', valor: r.prazo, modo: 'numeric', maximo: 4, erro: erroDe(erros, 'prazo') })}
    ${cobranca.modo === 'cobrada'
      ? html`<p class="pequeno" data-custo-da-resposta>Responder custa ${tijolosComIcone(cobranca.custo)}, uma vez por pedido.</p>`
      : html`<p class="mudo pequeno" data-resposta-gratis>Responder é grátis.</p>`}
    <div class="folha-acoes">
      ${botao({ rotulo: 'Mandar a resposta', envia: true, largo: true, icone: 'enviar' })}
      ${botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
    </div>
  </form>`;
}

export async function renderPedidos(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const base = await bases();
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  ctx.observar([COLECOES.pedidos]);
  const pedidos = await pedidosDoCadastro(cadastro.id);
  const custoDaRede = base.rede.pedidoDeOrcamento && base.rede.pedidoDeOrcamento.custo;
  // Com custo, pergunta à porta se ela já sabe cobrar a resposta (só confere: não grava nada).
  const cobranca = cobrancaDaResposta(custoDaRede, Number(custoDaRede) > 0 ? await permissoes.podeFazer(ACAO_DA_RESPOSTA, {}) : null);
  const fechada = cobranca.modo === 'fechada';

  ctx.acoes({
    'gerar-exemplos': async () => {
      const porta2 = podeMexer(ctx);
      if (!porta2.ok) {
        aviso(porta2.texto, { tipo: 'erro' });
        return;
      }
      const novos = pedidosDeExemplo(cadastro, base.profissoes, hoje());
      const ja = new Set((await pedidosDoCadastro(cadastro.id)).map((p) => p.id));
      await dados.gravarVarios(COLECOES.pedidos, novos.filter((p) => !ja.has(p.id)));
    },
    responder: async (el) => {
      if (fechada) {
        aviso(textoDaRespostaFechada(cobranca.custo), { tipo: 'info' });
        return;
      }
      const pedido = await dados.ler(COLECOES.pedidos, el.dataset.pedido);
      if (!pedido || pedido.profissional !== cadastro.id) return;
      abrirResposta(pedido);
    },
  });

  function abrirResposta(pedido, erros = [], valores = null) {
    const f = folha({
      titulo: `Responder a ${pedido.clienteNome || 'cliente'}`,
      conteudo: formularioDaResposta(pedido, erros, valores, cobranca),
      acoes: {
        'gravar-resposta': async (form, evento, v) => {
          const lida = lerResposta({ texto: v.texto, valorMin: v.valorMin, valorMax: v.valorMax, prazo: v.prazo });
          if (!lida.ok) {
            f.fechar(null);
            abrirResposta(pedido, lida.erros, v);
            return;
          }
          const porta2 = podeMexer(ctx);
          if (!porta2.ok) {
            aviso(porta2.texto, { tipo: 'erro' });
            return;
          }
          const mudancas = { resposta: lida.resposta, situacao: 'respondido', respondidoEm: tempo.agora() };
          const r = await mandarResposta(cobranca, {
            gravar: () => dados.alterar(COLECOES.pedidos, pedido.id, mudancas),
            // A resposta entra na MESMA transação do gasto (uma vez por pedido: a chave é o pedido).
            cobrar: async () => {
              const atual = (await dados.ler(COLECOES.pedidos, pedido.id)) || pedido;
              return permissoes.fazerComCusto(ACAO_DA_RESPOSTA, { alvo: `${COLECOES.pedidos}/${pedido.id}` }, null, {
                junto: [{ colecao: COLECOES.pedidos, doc: { ...atual, ...mudancas } }],
              });
            },
          });
          if (!r.ok) {
            // Sem Tijolos do app, a porta já abriu a folha de trava; "Agora não" não grava nada.
            if (r.motivo === 'fechada') aviso(textoDaRespostaFechada(cobranca.custo), { tipo: 'info' });
            return;
          }
          f.fechar(true);
          aviso('Resposta mandada.', { tipo: 'ok' });
        },
      },
    });
    return f;
  }

  const novos = pedidos.filter((p) => p.situacao !== 'respondido').length;
  return html`<div class="pilha prof-pedidos" data-prof-pedidos>
    ${nota({ tipo: 'info', texto: 'Sem o servidor, os pedidos de clientes ainda não chegam de verdade. Os desta tela são de exemplo, para você ver como funciona.' })}
    ${cobranca.modo === 'gratis' ? html`<p class="mudo pequeno" data-resposta-gratis>Responder pedido de orçamento é grátis.</p>` : ''}
    ${cobranca.modo === 'cobrada' ? html`<p class="pequeno" data-custo-da-resposta>Responder pedido de orçamento custa ${tijolosComIcone(cobranca.custo)}, uma vez por pedido.</p>` : ''}
    ${fechada ? html`<div data-resposta-fechada>${nota({ tipo: 'alerta', texto: textoDaRespostaFechada(cobranca.custo) })}</div>` : ''}
    ${pedidos.length
      ? html`<p class="mudo" data-contagem-pedidos>${novos ? `${novos} sem resposta.` : 'Todos respondidos.'}</p>
        <div class="pilha" data-lista-pedidos>${pedidos.map((p) => cartaoDoPedido(p, fechada))}</div>`
      : vazio({
        icone: 'documento',
        titulo: 'Nenhum pedido de orçamento ainda',
        texto: 'Quando um cliente pedir orçamento, ele aparece aqui.',
        acoes: acaoPrincipal(botao({ rotulo: 'Ver pedidos de exemplo', acao: 'gerar-exemplos', icone: 'documento' })),
      })}
    ${botao({ rotulo: 'Voltar para a minha página', href: '#profissional', tipo: 'texto', icone: 'voltar' })}
  </div>`;
}
