// Ações que mudam a lista de material: ajuste de quantidade à mão e preço informado.
// Cada uma confere a permissão pela porta única (permissoes.podeFazer) antes de gravar, mesmo que a tela
// já tenha escondido o botão: o botão escondido não é a trava.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import * as tempo from '../../tempo.js';
import { ajusteManual } from '../../nucleo/revisoes.js';
import { precoDoItem } from '../../nucleo/orcamento.js';
import { formatarQuantidade } from '../../nucleo/dinheiro.js';
import { itemAtivo } from '../../nucleo/modelo.js';

/** Maior quantidade aceita num ajuste à mão (evita número digitado por engano, como 1e12). */
const QUANTIDADE_MAXIMA = 10_000_000;
/** Maior preço aceito: R$ 10 milhões por unidade, em centavos. */
const PRECO_MAXIMO = 1_000_000_000;

/**
 * Ajuste de quantidade feito à mão (seção 5.3): vira revisão do próprio autor, tipo "ajuste", sem número,
 * vale na hora e o item continua "estimado". Só para item "estimado".
 * A revisão e o item entram na MESMA transação, e só se o item ainda estiver como foi lido
 * (outra aba ou uma revisão aprovada no meio fazem o ajuste ser recusado, sem gravar nada).
 * @param {{obra: object, itemId: string, quantidade: number}} pedido
 * @returns {Promise<{ok: true, item: object, revisao: object} | {ok: false, texto: string}>}
 */
export async function ajustarQuantidade(pedido) {
  const { obra, itemId } = pedido;
  const quantidade = Number(pedido.quantidade);
  const pode = await permissoes.podeFazer('ajustarQuantidade', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode ajustar quantidades nesta obra.' };
  if (!Number.isFinite(quantidade) || quantidade < 0 || quantidade > QUANTIDADE_MAXIMA) {
    return { ok: false, texto: 'Escreva a quantidade só com números. Exemplo: 12,5' };
  }
  const [itens, revisoes, contexto, quem] = await Promise.all([
    dados.listar('itens', { obra: obra.id }),
    dados.listar('revisoes', { obra: obra.id }),
    bases.contextoDaObra(obra),
    sessao.atuante(obra),
  ]);
  const item = itens.find((i) => i.id === itemId);
  if (!item || !itemAtivo(item)) return { ok: false, texto: 'Este item não está mais na lista.' };
  if (item.origem !== 'estimado') return { ok: false, texto: 'Item confirmado só muda por nova revisão de profissional.' };
  if (Number(item.quantidade) === quantidade) return { ok: false, texto: 'A quantidade é a mesma de antes.' };

  let feito;
  try {
    feito = ajusteManual({
      item,
      quantidade,
      autor: quem?.membro?.conta || quem?.membro?.id || null,
      autorNome: quem?.nome || 'Sem nome',
      revisoes,
      itens,
      novoId: dados.novoId,
      agora: tempo.agora(),
    }, contexto);
  } catch (erro) {
    return { ok: false, texto: erro && /confirmado/.test(erro.message) ? 'Item confirmado só muda por nova revisão de profissional.' : 'Escreva a quantidade só com números. Exemplo: 12,5' };
  }
  const novo = feito.itens.find((i) => i.id === itemId);
  const antes = Number(item.quantidade);
  const r = await dados.gravarSeConferir(
    { colecao: 'itens', onde: { obra: obra.id } },
    (docs) => {
      const atual = docs.find((d) => d.id === itemId);
      return Boolean(atual) && itemAtivo(atual) && atual.origem === 'estimado' && Number(atual.quantidade) === antes;
    },
    [{ colecao: 'revisoes', doc: feito.revisao }, { colecao: 'itens', doc: novo }],
  );
  if (!r.gravou) return { ok: false, texto: 'A lista mudou enquanto você ajustava. Confira o item e tente de novo.' };
  await sessao.registrar(
    obra.id,
    `ajustou à mão "${item.descricao}": de ${formatarQuantidade(antes)} para ${formatarQuantidade(quantidade)} ${item.unidade || ''}`.trim(),
    `itens/${itemId}`,
  );
  return { ok: true, item: r.docs[1], revisao: r.docs[0] };
}

/**
 * Preço informado de um item sem preço de referência (seção 5.4): o orçamento passa a contar quantidade × esse preço.
 * Vale como foi digitado (o multiplicador do padrão é só do preço de tabela). Item com preço na tabela recusa.
 * @param {{obra: object, itemId: string, centavos: number}} pedido
 * @returns {Promise<{ok: true, item: object} | {ok: false, texto: string}>}
 */
export async function informarPreco(pedido) {
  const { obra, itemId, centavos } = pedido;
  const pode = await permissoes.podeFazer('informarPreco', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode informar preço nesta obra.' };
  if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos > PRECO_MAXIMO) {
    return { ok: false, texto: 'Informe um preço maior que zero. Exemplo: 35,90' };
  }
  const contexto = await bases.contextoDaObra(obra);
  let recusa = 'Este item não está mais na lista.';
  const novo = await dados.alterar('itens', itemId, (atual) => {
    if (!atual || atual.removido || atual.obra !== obra.id) return null;
    if (precoDoItem(atual, contexto).origem === 'tabela') {
      recusa = 'Este item já tem preço de referência na tabela.';
      return null;
    }
    return { ...atual, precoInformado: centavos };
  });
  if (!novo) return { ok: false, texto: recusa };
  await sessao.registrar(obra.id, `informou o preço de "${novo.descricao}"`, `itens/${itemId}`);
  return { ok: true, item: novo };
}
