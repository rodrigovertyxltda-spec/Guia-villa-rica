// Mensagens: a caixa das mensagens prontas do app. Cada cotação tem uma mensagem por loja, já escrita.
// O WhatsApp é sempre enviado pela pessoa: o app só monta o texto e o link ("Abrir no WhatsApp").
// O WhatsApp automático (o app mandando e recebendo sozinho) é SIMULAÇÃO nesta entrega: a resposta da loja
// entra por "Simular resposta" e aparece aqui com o selo "simulação".

import * as whatsapp from '../whatsapp.js';
import * as mensageria from '../servicos/mensageria.js';
import { html, botao, cartao, nota, etiqueta, selo, aviso, copiar, dataHora, vazio } from '../ui.js';
import { vale } from '../nucleo/modelo.js';
import { mensagemDeCotacao } from '../nucleo/pedidos.js';
import {
  rota, lerDaObra, lojasConhecidas, lojasPorId, etiquetaDaCotacao, resumoDasLinhas, semAcesso, podeCotar,
} from './compras/comum.js';
import {
  dadosQueNaoSaem, linkParaLoja, lojaTemWhatsApp, abrirNoWhatsApp, simularResposta, guardarMensagemDeSaida,
  devolverCotacoesSemResposta, simulavel, complementoDaCotacao,
} from './compras/envio.js';
import { custosDoEnvio, blocoDeCustos } from './compras/cotacao.js';

const ABERTA = Object.freeze(['pronta', 'enviada', 'respondida']);

function etiquetaDaMensagem(saida) {
  if (!saida) return etiqueta('pronta para enviar', 'alerta');
  if (saida.situacao === 'respondida') return etiqueta('respondida', 'ok');
  if (saida.situacao === 'enviada') return etiqueta('enviada', 'neutro');
  return etiqueta('a enviar', 'alerta');
}

async function render(ctx) {
  ctx.observar(['mensagens', 'cotacoes', 'propostas', 'fornecedores', 'pedidos']);
  if (!podeCotar(ctx)) return semAcesso(ctx, 'As mensagens para as lojas são de quem cota e compra.');
  await devolverCotacoesSemResposta(ctx.obraId);
  const [d, lojas, mensagens, custos, sensiveis, complemento] = await Promise.all([
    lerDaObra(ctx.obraId, ['cotacoes', 'pedidos']),
    lojasConhecidas(ctx.obra),
    mensageria.listar(ctx.obraId),
    custosDoEnvio(ctx),
    dadosQueNaoSaem(ctx.obra),
    complementoDaCotacao(ctx.obra),
  ]);
  const porLoja = lojasPorId(lojas);
  const cotacoes = d.cotacoes
    .filter((c) => vale(c) && c.situacao !== 'cancelada')
    .sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0));
  const doApp = new Set(cotacoes.map((c) => c.id));

  // Texto e link de cada (cotação, loja), prontos antes do toque: depois do envio, o WhatsApp abre na hora.
  const textos = new Map();
  const links = new Map();
  for (const c of cotacoes) {
    const texto = mensagemDeCotacao({ cotacao: c, obra: ctx.obra, pedidos: d.pedidos, complemento });
    for (const id of c.lojas || []) {
      const loja = porLoja.get(id);
      const saida = loja && mensagens.find((m) => m.cotacao === c.id && m.sentido === 'saida' && m.para === loja.nome);
      textos.set(`${c.id}:${id}`, saida ? saida.texto : texto);
      if (lojaTemWhatsApp(loja)) {
        const r = await linkParaLoja(loja, texto, ctx.obra, sensiveis);
        if (r.ok) links.set(`${c.id}:${id}`, r.link);
      }
    }
  }
  const situacaoDe = new Map(cotacoes.map((c) => [c.id, c.situacao]));

  ctx.acoes({
    'abrir-whatsapp': (el) => {
      const { cotacao, loja } = el.dataset;
      const link = links.get(`${cotacao}:${loja}`);
      if (situacaoDe.get(cotacao) !== 'pronta' && link) {
        whatsapp.abrir(link);
        const c = cotacoes.find((x) => x.id === cotacao);
        return guardarMensagemDeSaida(c, porLoja.get(loja), textos.get(`${cotacao}:${loja}`));
      }
      return abrirNoWhatsApp(ctx, cotacao, loja);
    },
    'simular-resposta': (el) => simularResposta(ctx, el.dataset.cotacao, el.dataset.loja),
    'copiar-mensagem': async (el) => {
      const texto = textos.get(`${el.dataset.cotacao}:${el.dataset.loja}`) || '';
      aviso((await copiar(texto)) ? 'Mensagem copiada.' : 'Não deu para copiar. Selecione o texto e copie.', { tipo: 'info' });
    },
  });

  const blocoDaLoja = (c, id) => {
    const loja = porLoja.get(id) || { id, nome: 'Loja que saiu da lista' };
    const chave = `${c.id}:${id}`;
    const saida = mensagens.find((m) => m.cotacao === c.id && m.sentido === 'saida' && m.para === loja.nome);
    const entradas = mensagens.filter((m) => m.cotacao === c.id && m.sentido === 'entrada' && m.para === loja.nome)
      .sort((a, b) => String(a.quando || '').localeCompare(String(b.quando || '')));
    const aberta = ABERTA.includes(c.situacao);
    const botoes = [];
    if (aberta && links.has(chave)) botoes.push(botao({ rotulo: 'Abrir no WhatsApp', acao: 'abrir-whatsapp', dados: { cotacao: c.id, loja: id }, icone: 'enviar' }));
    if (aberta && porLoja.has(id) && simulavel(c, loja)) botoes.push(botao({ rotulo: 'Simular resposta', acao: 'simular-resposta', dados: { cotacao: c.id, loja: id }, tipo: 'secundario' }));
    botoes.push(botao({ rotulo: 'Copiar', acao: 'copiar-mensagem', dados: { cotacao: c.id, loja: id }, icone: 'copiar', tipo: 'texto' }));
    return html`<li class="mensagens-conversa pilha-p" data-mensagem="${chave}">
      <div class="lado entre"><strong class="cresce">${loja.nome || 'Loja'}</strong>${etiquetaDaMensagem(saida)}</div>
      <p class="mudo pequeno">${lojaTemWhatsApp(loja) ? 'pelo seu WhatsApp ou pelo app' : 'sem WhatsApp: só pelo app (simulação)'}${saida && saida.quando ? ` · ${dataHora(saida.quando)}` : ''}</p>
      <p class="mensagens-balao mensagens-saida">${textos.get(chave)}</p>
      ${entradas.map((m) => html`<div class="mensagens-entrada pilha-p" data-resposta>
        <p class="mudo pequeno">${selo('simulacao')} resposta de ${m.para || 'loja'} · ${dataHora(m.quando)}</p>
        <p class="mensagens-balao">${m.texto}</p>
      </div>`)}
      <div class="acoes-lado">${botoes}</div>
    </li>`;
  };

  const blocoDaCotacao = (c) => cartao({
    titulo: `Cotação nº ${c.numero}`,
    sub: resumoDasLinhas(c.itens),
    selos: etiquetaDaCotacao(c.situacao),
    conteudo: (c.lojas || []).length
      ? html`<ul class="mensagens-lista pilha">${c.lojas.map((id) => blocoDaLoja(c, id))}</ul>`
      : html`<p class="mudo">Sem loja nesta cotação.</p>`,
    rodape: botao({ rotulo: 'Ver a cotação', href: `#${rota(ctx, 'cotacao', c.id)}`, tipo: 'texto' }),
  });

  // Mensagens que não são de cotação (ou de cotação que já não aparece aqui).
  const outras = mensagens.filter((m) => !m.cotacao || !doApp.has(m.cotacao));
  const algumaPronta = cotacoes.some((c) => c.situacao === 'pronta' && (c.lojas || []).length);

  return html`<div class="pilha mensagens" data-mensagens>
    ${nota({ tipo: 'info', texto: 'O WhatsApp é sempre enviado por você: o app escreve a mensagem e abre o WhatsApp com ela. A mensagem não leva CPF nem Pix.', entendi: 'whatsapp-enviado-por-voce' })}
    ${algumaPronta ? blocoDeCustos(custos) : ''}
    ${cotacoes.length ? cotacoes.map(blocoDaCotacao) : vazio({ icone: 'balao', titulo: 'Nenhuma mensagem ainda', texto: 'A mensagem para a loja nasce com a cotação, depois do pedido de material.', pequeno: true, dados: { 'sem-mensagens': '' }, acoes: ctx.pode('pedirMaterial') ? botao({ rotulo: 'Pedir material', href: `#${rota(ctx, 'pedir')}`, tipo: 'secundario', icone: 'sacoDeCimento' }) : botao({ rotulo: 'Ver os pedidos', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario', icone: 'caminhao' }) })}
    ${outras.length ? cartao({
    titulo: 'Outras mensagens',
    conteudo: html`<ul class="mensagens-lista pilha">${outras.map((m) => html`<li class="mensagens-conversa pilha-p">
        <p class="mudo pequeno">${m.simulada ? html`${selo('simulacao')} ` : ''}${m.sentido === 'entrada' ? `de ${m.para || '—'}` : `para ${m.para || '—'}`} · ${dataHora(m.quando)}</p>
        <p class="mensagens-balao${m.sentido === 'saida' ? ' mensagens-saida' : ''}">${m.texto}</p>
      </li>`)}</ul>`,
  }) : ''}
  </div>`;
}

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-mensagens$/,
    titulo: 'Mensagens',
    simulado: true,
    exemplo: false,
    menu: { rotulo: 'Mensagens', icone: 'balao', ordem: 60, se: (ctx) => podeCotar(ctx) },
    render,
  },
];
