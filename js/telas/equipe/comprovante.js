// Comprovante de pagamento da equipe, em PDF: "Comprovante de controle da obra".
// Gerado por quem pagou; não substitui recibo assinado. O app não movimenta dinheiro: o comprovante só registra
// o que a pessoa disse que pagou, com o cálculo da folha. Nome do arquivo só com a data (dado de pessoa nunca
// entra em nome de arquivo). A chave Pix não entra no comprovante.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import { novoPdf } from '../../pdf.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { formatarDia, diaDoInstante } from '../../nucleo/datas.js';
import { mascararCpf } from '../../nucleo/privacidade.js';
import {
  TITULO_DO_COMPROVANTE, FRASE_DO_COMPROVANTE, AVISO_PAGAR_PESSOAS, AVISO_PESSOA_REMOVIDA, pessoaRemovida, situacaoDoRecibo,
} from '../../nucleo/folha.js';
import { NOME_DA_FORMA, textoDoPeriodo } from './comum.js';

const NOME_DO_RECIBO = Object.freeze({ 'com-recibo': 'com recibo (a pessoa confirmou que recebeu)', 'sem-recibo': 'sem recibo (ainda não confirmado pela pessoa)' });

/**
 * Pode gerar o comprovante deste pagamento? Quem vê a folha (titular, consultor), ou a própria pessoa que recebeu.
 * @returns {Promise<boolean>}
 */
async function podeGerar(pagamento, obraId) {
  const porta = await permissoes.contexto(obraId);
  if (porta.pode('verFolha')) return true;
  const eu = porta.atuante && porta.atuante.membro ? porta.atuante.membro.equipe : null;
  return Boolean(eu && eu === pagamento.pessoa && porta.pode('verProprioPagamento'));
}

/**
 * Monta o PDF do comprovante de um pagamento já marcado "pago".
 * @param {string} pagamentoId
 * @param {{obraId: string}} o
 * @returns {Promise<{blob: Blob, nome: string, exemplo: false, paginas: number, simulado: boolean}>}
 */
export async function arquivoDoComprovante(pagamentoId, o) {
  const pagamento = await dados.ler('pagamentos', pagamentoId);
  if (!pagamento || pagamento.removido || pagamento.obra !== o.obraId) throw new Error('pagamento não encontrado');
  if (pagamento.situacao !== 'pago') throw new Error('o comprovante é de pagamento já pago');
  if (!(await podeGerar(pagamento, o.obraId))) throw new Error('quem gera o comprovante precisa ver a folha ou ser quem recebeu');
  const [obra, pessoa, combinados] = await Promise.all([
    dados.ler('obras', o.obraId),
    dados.ler('equipe', pagamento.pessoa),
    dados.listar('combinados', { obra: o.obraId }),
  ]);
  const porta = await permissoes.contexto(o.obraId);
  // CPF por inteiro só para quem pode ver CPF e Pix (titular; consultor liberado) ou para a própria pessoa.
  const propria = Boolean(porta.atuante && porta.atuante.membro && porta.atuante.membro.equipe === pagamento.pessoa);
  const cpf = pessoa && pessoa.cpf ? (porta.pode('verCpfPix') || propria ? String(pessoa.cpf) : mascararCpf(pessoa.cpf)) : 'CPF não informado';
  const simulado = pagamento.simulado === true;

  const pdf = await novoPdf({
    titulo: TITULO_DO_COMPROVANTE,
    subtitulo: `Pagamento ${textoDoPeriodo(pagamento.periodo)}`,
    obra: (obra && obra.nome) || 'Obra',
    exemplo: false,
    simulado,
  });
  pdf.texto(TITULO_DO_COMPROVANTE, { tamanho: 14, forte: true });
  pdf.texto(`${FRASE_DO_COMPROVANTE}.`, { forte: true });
  if (simulado) pdf.selo('simulado neste aparelho');

  pdf.titulo('Quem recebeu');
  pdf.linha('Nome', (pessoa && pessoa.nome) || 'pessoa da equipe');
  if (pessoa && pessoa.funcao) pdf.linha('Função', pessoa.funcao);
  pdf.linha('CPF', cpf);
  if (pessoaRemovida(pessoa)) pdf.linha('Situação', AVISO_PESSOA_REMOVIDA);

  pdf.titulo('Cálculo');
  pdf.linha('Período', textoDoPeriodo(pagamento.periodo));
  const porId = new Map(combinados.map((c) => [c.id, c]));
  const linhas = (pagamento.linhas || []).filter((l) => Number(l.valor) > 0 || (pagamento.linhas || []).length === 1);
  if (linhas.length) {
    pdf.tabela(
      [{ titulo: 'Combinado', largura: 1.6 }, { titulo: 'Cálculo', largura: 4 }, { titulo: 'Valor', largura: 1.6, alinhar: 'direita' }],
      linhas.map((l) => [NOME_DA_FORMA[l.forma] || NOME_DA_FORMA[(porId.get(l.combinado) || {}).forma] || 'Combinado', l.base || '', formatarReais(Number(l.valor) || 0)]),
    );
  }
  pdf.linha('Soma dos combinados', formatarReais(Number(pagamento.bruto) || 0));
  if (Number(pagamento.vales) > 0) pdf.linha('Vale descontado', `-${formatarReais(Number(pagamento.vales) || 0)}`);
  pdf.linha('Valor pago', formatarReais(Number(pagamento.valor) || 0));
  pdf.linha('Pago em', formatarDia(diaDoInstante(pagamento.pagoEm)) || '');
  if (pagamento.pagoPorNome) pdf.linha('Marcado como pago por', pagamento.pagoPorNome);
  pdf.linha('Recebimento', NOME_DO_RECIBO[situacaoDoRecibo(pagamento)] || '');
  pdf.linha('Comprovante do banco anexado', pagamento.comprovante ? 'sim' : 'não');
  if (pagamento.nota) {
    pdf.titulo('Nota fiscal de serviço');
    if (pagamento.nota.numero) pdf.linha('Número', pagamento.nota.numero);
    if (typeof pagamento.nota.valor === 'number') pdf.linha('Valor da nota', formatarReais(pagamento.nota.valor));
    pdf.linha('Arquivo da nota', pagamento.nota.arquivo ? 'anexado' : 'não anexado');
  }
  pdf.espaco(4);
  pdf.texto(`${AVISO_PAGAR_PESSOAS}.`, { mudo: true, tamanho: 9 });
  pdf.texto('O app não movimenta dinheiro: este documento só registra o pagamento que quem pagou informou.', { mudo: true, tamanho: 9 });
  const pronto = pdf.finalizar();
  const dia = diaDoInstante(pagamento.pagoEm) || 'pagamento';
  return { blob: pronto.blob, nome: `comprovante-${dia}.pdf`, exemplo: false, paginas: pronto.paginas, simulado: pronto.simulado };
}

/**
 * Gerador do comprovante para a lista de documentos do app (js/app.js). Não é simulação nem valor de exemplo:
 * fica fora da lista de simulados.
 */
export const documentos = [
  {
    id: 'comprovante-de-pagamento',
    titulo: TITULO_DO_COMPROVANTE,
    formato: 'pdf',
    simulado: false,
    exemplo: false,
    gerar: (o) => arquivoDoComprovante(o && o.pagamentoId, { obraId: o && o.obraId }),
  },
];
