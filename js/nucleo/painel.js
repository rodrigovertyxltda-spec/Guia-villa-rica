// Cartão "Sua obra agora" da tela inicial (decisão do dono, 06/12/2026): quatro indicadores pequenos da obra atual,
// cada um um botão para a tela dele. Puro: recebe os documentos da obra por parâmetro e devolve números e textos.
// Nenhuma conta nova: o gasto é o mesmo da linha "Gasto da obra no mês" (gasto-do-mes.js), o andamento é o do
// cronograma (cronograma.avancoDaObra, pesado pelo orçado de cada etapa), os pedidos abertos são os de
// pedidos.SITUACOES_EM_ABERTO. Dinheiro em centavos inteiros; percentual inteiro; nada de NaN.
// Critério 4: sem `podeVerValores`, o gasto nem é calculado (o indicador não existe).

import { vale } from './modelo.js';
import { gastoDoMes } from './gasto-do-mes.js';
import { avancoDaObra, ordenarEtapas, percentualDaEtapa } from './cronograma.js';
import { orcadoPorEtapa } from './orcamento.js';
import { SITUACOES_EM_ABERTO } from './pedidos.js';
import { ehDia, ehMes, diasEntre, mesDoDia, periodoDoMes } from './datas.js';
import { formatarReais, limitarPercentual } from './dinheiro.js';

/** Os quatro indicadores, na ordem da tela (2 × 2 em 360 px). */
export const INDICADORES = Object.freeze(['gasto', 'andamento', 'equipe', 'pedidos']);

const lista = (v) => (Array.isArray(v) ? v.filter(vale) : []);
const inteiro = (v) => (Number.isFinite(v) ? Math.round(v) : 0);

/**
 * O previsto de gasto da obra num mês, pelo cronograma: o orçado de cada etapa com datas (início e fim previstos)
 * repartido pelos dias da etapa, e somados os dias que caem no mês. Só referência para a barra do cartão.
 * @param {object[]} etapas
 * @param {Record<string, number>} orcado centavos por id de etapa (orcamento.orcadoPorEtapa)
 * @param {string} mes 'AAAA-MM'
 * @returns {number|null} centavos; null quando nenhuma etapa com data e valor cai no mês
 */
export function previstoDoMes(etapas, orcado, mes) {
  if (!ehMes(mes)) return null;
  const { de, ate } = periodoDoMes(mes);
  let total = 0;
  for (const etapa of lista(etapas)) {
    const valor = Number(orcado && orcado[etapa.id]);
    if (!(valor > 0) || !ehDia(etapa.inicioPrevisto) || !ehDia(etapa.fimPrevisto) || etapa.fimPrevisto < etapa.inicioPrevisto) continue;
    const dias = diasEntre(etapa.inicioPrevisto, etapa.fimPrevisto) + 1;
    const comeco = etapa.inicioPrevisto > de ? etapa.inicioPrevisto : de;
    const fim = etapa.fimPrevisto < ate ? etapa.fimPrevisto : ate;
    if (fim < comeco) continue;
    total += (valor * (diasEntre(comeco, fim) + 1)) / dias;
  }
  const centavos = Math.round(total);
  return centavos > 0 ? centavos : null;
}

/** A etapa de agora: a primeira em andamento, senão a primeira que não começou (na ordem do cronograma). */
function etapaDeAgora(etapas, locais) {
  const ordem = ordenarEtapas(lista(etapas), lista(locais));
  return ordem.find((e) => e.situacao === 'em-andamento' && percentualDaEtapa(e) < 100)
    || ordem.find((e) => percentualDaEtapa(e) < 100)
    || null;
}

/**
 * Os números do cartão "Sua obra agora".
 * @param {{obra: object, hoje: string, compras?: object[], pagamentos?: object[], vales?: object[], etapas?: object[], locais?: object[],
 *   itens?: object[], contexto?: object|null, equipe?: object[], presencas?: object[], pedidos?: object[],
 *   podeVerValores?: boolean, comMaoDeObra?: boolean}} d
 *   hoje: o dia local de hoje (tempo.diaLocal()); podeVerValores: a pessoa vê preço nesta obra (critério 4);
 *   comMaoDeObra: a pessoa vê a folha (o gasto inclui os pagamentos da equipe e os vales dados no mês).
 * @returns {null|{obra: {id: string, nome: string, fechada: boolean, exemplo: boolean},
 *   gasto: null|{valor: number, previsto: number|null, percentual: number|null, acima: boolean, texto: string, de: string},
 *   andamento: {percentual: number|null, etapa: string, texto: string},
 *   equipe: {naObra: number, total: number, vazia: boolean, texto: string},
 *   pedidos: {abertos: number, texto: string}}}
 */
export function painelDaObra(d) {
  const obra = d && d.obra;
  if (!obra || !vale(obra) || typeof obra.id !== 'string') return null;
  const hoje = ehDia(d.hoje) ? d.hoje : null;
  const mes = hoje ? mesDoDia(hoje) : null;
  const etapas = lista(d.etapas);
  const orcado = d.contexto ? orcadoPorEtapa(lista(d.itens), d.contexto) : {};

  let gasto = null;
  if (d.podeVerValores === true && mes) {
    const comMaoDeObra = d.comMaoDeObra === true;
    const valor = inteiro(gastoDoMes({ compras: lista(d.compras), pagamentos: comMaoDeObra ? lista(d.pagamentos) : [], vales: comMaoDeObra ? lista(d.vales) : [] }, mes, { comMaoDeObra }).total);
    // O previsto compara o mesmo tipo de gasto: sem a folha, só o material orçado.
    const itensDoPrevisto = comMaoDeObra ? lista(d.itens) : lista(d.itens).filter((i) => i.categoria !== 'mao-de-obra');
    const previsto = d.contexto ? previstoDoMes(etapas, orcadoPorEtapa(itensDoPrevisto, d.contexto), mes) : null;
    const percentual = previsto ? inteiro((valor / previsto) * 100) : null;
    gasto = {
      valor,
      previsto,
      percentual,
      acima: Boolean(previsto) && valor > previsto,
      texto: formatarReais(valor),
      de: previsto ? `de ${formatarReais(previsto)}` : '',
    };
  }

  const temEtapas = etapas.length > 0;
  const percentual = temEtapas ? limitarPercentual(avancoDaObra(etapas, orcado)) : null;
  const agora = temEtapas ? etapaDeAgora(etapas, d.locais) : null;
  const nomeDaEtapa = agora ? String(agora.nome || agora.servico || '').trim() : '';
  let textoDoAndamento = 'Sem etapas ainda';
  if (temEtapas) textoDoAndamento = percentual >= 100 ? '100% · Concluída' : `${percentual}%${nomeDaEtapa ? ` · ${nomeDaEtapa}` : ''}`;

  const ativos = lista(d.equipe).filter((p) => p.situacao !== 'removido');
  const ids = new Set(ativos.map((p) => p.id));
  const naObra = hoje ? new Set(lista(d.presencas).filter((p) => p.dia === hoje && ids.has(p.pessoa) && Number(p.fracao) > 0).map((p) => p.pessoa)).size : 0;
  let textoDaEquipe = 'Cadastrar';
  if (ativos.length) textoDaEquipe = naObra > 0 ? `${naObra} de ${ativos.length} na obra` : `${ativos.length} na equipe`;

  const abertos = lista(d.pedidos).filter((p) => SITUACOES_EM_ABERTO.includes(p.situacao)).length;

  return {
    obra: { id: obra.id, nome: String(obra.nome || 'Obra sem nome'), fechada: obra.situacao === 'fechada', exemplo: obra.exemplo === true },
    gasto,
    andamento: { percentual, etapa: nomeDaEtapa, texto: textoDoAndamento },
    equipe: { naObra, total: ativos.length, vazia: ativos.length === 0, texto: textoDaEquipe },
    pedidos: { abertos, texto: abertos === 0 ? 'Nenhum aberto' : `${abertos} ${abertos === 1 ? 'aberto' : 'abertos'}` },
  };
}

/**
 * A calculadora aparece para quem pode criar obra: a conta com obra própria, ou ainda sem obra nenhuma. Quem só
 * trabalha em obra de outra pessoa (executor, contador, convidado…) não vê; o cartão da obra sobe.
 * @param {{minhas?: number, trabalho?: number}} o quantas obras a conta tem (dela e em que trabalha)
 * @returns {boolean}
 */
export function mostraCalculadora(o = {}) {
  const minhas = Number(o.minhas) || 0;
  const trabalho = Number(o.trabalho) || 0;
  return minhas > 0 || trabalho === 0;
}

// O nome da saudação "Bom dia, Ana": a primeira palavra do nome. Com um tratamento na frente ("Seu Zé", "Dona Maria",
// "Dr. Paulo"), as duas primeiras: antes saía "Boa noite, Seu" (achado da conferência da junção A2, 07/12/2026).
const TRATAMENTOS = new Set(['seu', 'sr', 'sr.', 'dona', 'd.', 'sra', 'sra.', 'dr', 'dr.', 'dra', 'dra.', 'mestre']);

/**
 * O nome que vai na saudação da tela inicial, como a pessoa escreveu (sem mudar maiúsculas).
 * @param {string} nome o nome da conta
 * @returns {string} "Ana" para "Ana Souza"; "Seu Zé" para "Seu Zé da Obra"; "" sem nome
 */
export function nomeDaSaudacao(nome) {
  const palavras = String(nome ?? '').trim().split(/\s+/).filter(Boolean);
  if (!palavras.length) return '';
  if (palavras.length > 1 && TRATAMENTOS.has(palavras[0].toLowerCase())) return `${palavras[0]} ${palavras[1]}`;
  return palavras[0];
}
