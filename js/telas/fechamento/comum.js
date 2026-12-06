// O que as telas do fechamento de sexta usam juntas: quem faz o quê, a leitura dos dados da obra, o endereço onde
// cada pendência se resolve e os textos do dia e da hora do fechamento.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { contextoDaObra } from '../../bases.js';
import { pode as podeNoPapel } from '../../nucleo/papeis.js';
import { vale } from '../../nucleo/modelo.js';
import { momentoDoFechamento } from '../../nucleo/fechamento.js';
import { NOMES_DOS_DIAS, formatarDiaCurto, diaDaSemana, ehDia } from '../../nucleo/datas.js';
import { html, botao, vazio, selo } from '../../ui.js';
import { lerEquipe, rotaDaRemessa } from '../equipe/comum.js';
import { rotaDaRevisao } from '../revisoes/comum.js';

/** Coleções que as telas do fechamento observam para redesenhar sozinhas. */
export const OBSERVADAS = Object.freeze([
  'obras', 'fechamentos', 'medicoes', 'equipe', 'combinados', 'presencas', 'vales', 'pagamentos', 'compras', 'cotacoes',
  'propostas', 'revisoes', 'fotos', 'etapas', 'locais', 'itens', 'pedidos', 'tijolos',
]);

const ID_DE_ROTA = /^[a-z0-9]+$/;

/** Rota da lista "Fechar a semana" de uma obra. */
export function rotaDoFechamento(obraId) {
  return `obra-${obraId}-fechamento`;
}

/** Rota de uma semana fechada (a cópia congelada daquela semana). */
export function rotaDaSemana(obraId, semana) {
  return `obra-${obraId}-semana-${semana}`;
}

/** Rota da tela em que o titular escolhe o dia e a hora do fechamento. */
export function rotaDoDia(obraId) {
  return `obra-${obraId}-fechamento-dia`;
}

/**
 * O que quem está agindo pode no fechamento, pelo papel (a obra fechada continua mostrando as semanas fechadas):
 * - prepara: vê a lista do que falta e as semanas fechadas (titular, consultor e construtor);
 * - fecha: toca em "Atualizar planilha" (titular e consultor); quem paga é sempre o titular;
 * - veValores: vê reais, loja e a cópia da planilha (ver preços);
 * - titular: escolhe o dia e a hora do fechamento.
 * @param {object} ctx
 */
export function quemE(ctx) {
  const a = ctx && ctx.atuante;
  if (!a || !a.papel) return { prepara: false, fecha: false, veValores: false, titular: false, convidado: true };
  const ligadas = Array.isArray(a.permissoes) ? a.permissoes : [];
  const fecha = podeNoPapel(a.papel, ligadas, 'fecharSemana');
  return {
    prepara: fecha || podeNoPapel(a.papel, ligadas, 'prepararFechamento'),
    fecha,
    veValores: podeNoPapel(a.papel, ligadas, 'verPrecos'),
    titular: a.titular === true,
    convidado: a.titular !== true,
  };
}

/** Hora do aparelho em 'HH:MM' (relógio único do app). */
export function horaAgora() {
  const { hora, minuto } = tempo.horaLocal();
  return `${String(hora).padStart(2, '0')}:${String(minuto).padStart(2, '0')}`;
}

/** Dia e hora do aparelho, como as regras do fechamento pedem. */
export function agoraNoAparelho() {
  return { hoje: tempo.diaLocal(), hora: horaAgora() };
}

/** '16h' ou '16h30'. */
export function textoDaHora(hora) {
  const [h, m] = String(hora || '').split(':');
  if (!h) return '';
  return m && m !== '00' ? `${Number(h)}h${m}` : `${Number(h)}h`;
}

/** 'sexta, às 16h' (o dia e a hora do fechamento da obra). */
export function textoDoMomento(obra) {
  const { dia, hora } = momentoDoFechamento(obra);
  return `${NOMES_DOS_DIAS[dia]}, às ${textoDaHora(hora)}`;
}

/** 'sexta, 11/12' (o dia da semana e a data). */
export function textoDoDia(dia) {
  if (!ehDia(dia)) return '';
  return `${NOMES_DOS_DIAS[diaDaSemana(dia)]}, ${formatarDiaCurto(dia)}`;
}

/** Selo "simulado neste aparelho" do registro feito em "ver como". */
export function seloSimulado(doc) {
  return doc && doc.simulado === true ? selo('simulado') : '';
}

/**
 * Tudo o que a lista de sexta lê da obra, de uma vez: equipe, folha e medições (como a remessa lê), itens,
 * compras, cotações, propostas, revisões, fotos, pedidos, fechamentos e o contexto de preço da obra.
 * @param {object} obra
 */
export async function lerParaFechamento(obra) {
  const id = obra.id;
  const daObra = (colecao) => dados.listar(colecao, { obra: id });
  const [equipe, itens, compras, cotacoes, propostas, revisoes, fotos, pedidos, fechamentos, contexto] = await Promise.all([
    lerEquipe(id), daObra('itens'), daObra('compras'), daObra('cotacoes'), daObra('propostas'), daObra('revisoes'),
    daObra('fotos'), daObra('pedidos'), daObra('fechamentos'), contextoDaObra(obra),
  ]);
  return {
    obra,
    locais: equipe.locais,
    etapas: equipe.etapas,
    itens,
    medicoes: equipe.medicoes,
    equipe: equipe.equipe,
    combinados: equipe.combinados,
    presencas: equipe.presencas,
    vales: equipe.vales,
    pagamentos: equipe.pagamentos,
    compras,
    cotacoes,
    propostas,
    revisoes,
    fotos,
    pedidos,
    fechamentos: fechamentos.filter(vale),
    contexto,
  };
}

/** Fechamentos da obra que valem, do mais novo para o mais velho. */
export function semanasFechadas(fechamentos) {
  return (fechamentos || []).filter(vale).sort((a, b) => (Number(b.semana) || 0) - (Number(a.semana) || 0));
}

/**
 * Onde cada pendência se resolve: medições, remessa, compra, cotação, revisão, "Fotos da obra" e pedido de material.
 * Id que não cabe num endereço (registro vindo de fora) leva para a lista da área.
 * @param {string} obraId
 * @param {{tipo: string, alvo: string|null, itens?: Array<{item: string}>}} p
 * @returns {string|null}
 */
export function rotaDaPendencia(obraId, p) {
  const alvo = String((p && p.alvo) || '');
  const comId = ID_DE_ROTA.test(alvo);
  switch (p && p.tipo) {
    case 'medicao': return `obra-${obraId}-medicoes`;
    case 'pagamento': return rotaDaRemessa(obraId);
    case 'compra-sem-nota':
    case 'preco-acima': return comId ? `obra-${obraId}-compra-${alvo}` : `obra-${obraId}-lista-de-compras`;
    case 'cotacao-sem-resposta': return comId ? `obra-${obraId}-cotacao-${alvo}` : `obra-${obraId}-cotacoes`;
    case 'revisao': return rotaDaRevisao(obraId, alvo) || `obra-${obraId}-revisoes`;
    case 'etapa-sem-foto': return `obra-${obraId}-fotografar`;
    case 'material-a-comprar': {
      const itens = Array.isArray(p.itens) ? p.itens : [];
      const um = itens.length === 1 && ID_DE_ROTA.test(String(itens[0].item || '')) ? itens[0].item : null;
      return um ? `obra-${obraId}-pedir-${um}` : `obra-${obraId}-pedir`;
    }
    default: return null;
  }
}

/**
 * O que é preciso poder (js/nucleo/papeis.js) para resolver cada tipo de pendência na tela para onde ela leva.
 * Quem não pode vê a linha sem link: a tela de destino só diria "esta parte não é da sua função".
 */
export const QUEM_RESOLVE = Object.freeze({
  medicao: Object.freeze(['confirmarMedicao']),
  pagamento: Object.freeze(['verFolha']),
  'compra-sem-nota': Object.freeze(['anexarNota', 'registrarCompra']),
  'cotacao-sem-resposta': Object.freeze(['enviarCotacao']),
  revisao: Object.freeze(['aprovarRevisao']),
  'preco-acima': Object.freeze(['verPrecos']),
  'etapa-sem-foto': Object.freeze(['mandarFoto']),
  'material-a-comprar': Object.freeze(['pedirMaterial']),
});

/** Quem está na tela resolve este tipo de pendência? (pelo papel e pelo que o titular ligou) */
export function resolveAqui(ctx, tipo) {
  const a = ctx && ctx.atuante;
  if (!a || !a.papel) return false;
  const ligadas = Array.isArray(a.permissoes) ? a.permissoes : [];
  return (QUEM_RESOLVE[tipo] || []).some((acao) => podeNoPapel(a.papel, ligadas, acao));
}

/** Ação curta que aparece ao lado de cada pendência. */
export const ONDE_RESOLVE = Object.freeze({
  medicao: 'Confirmar',
  pagamento: 'Remessa',
  'compra-sem-nota': 'Anexar nota',
  'cotacao-sem-resposta': 'Ver cotação',
  revisao: 'Abrir',
  'preco-acima': 'Ver compra',
  'etapa-sem-foto': 'Fotografar',
  'material-a-comprar': 'Pedir',
});

/** Tela para quem não tem o fechamento no papel. */
export function semAcesso(obraId) {
  return vazio({
    icone: 'cadeado',
    titulo: 'Esta parte é de quem fecha a semana',
    texto: 'O fechamento de sexta é do titular e do consultor. O construtor prepara a lista.',
    acoes: botao({ rotulo: 'Voltar para o resumo', href: `#obra-${obraId}`, tipo: 'secundario', icone: 'voltar' }),
  });
}

/** Tela de semana que não existe (endereço velho ou de outra obra). */
export function semanaNaoEncontrada(obraId) {
  return vazio({
    icone: 'calendario',
    titulo: 'Semana não encontrada',
    texto: 'Ela pode ser de outra obra, ou ainda não foi fechada.',
    acoes: botao({ rotulo: 'Ver as semanas fechadas', href: `#${rotaDoFechamento(obraId)}`, tipo: 'secundario', icone: 'calendario' }),
  });
}

/** Texto "N pendência(s)". */
export function quantasPendencias(n) {
  if (!n) return 'sem pendência';
  return n === 1 ? '1 pendência' : `${n} pendências`;
}

/** Cartão vazio de "nada pendente". */
export function nadaPendente(texto = 'Nada pendente nesta semana.') {
  return html`<p class="fechamento-nada" data-pendencias="0">${texto}</p>`;
}
