// Peças comuns das telas da obra: leitura dos dados de uma obra, rótulos, selos e o filtro da lista de material.
// Só tela: as contas ficam em js/nucleo (orçamento, cronograma, revisões) e em js/obras.js.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import { obraUsaExemplo } from '../../nucleo/orcamento.js';
import { ordenarEtapas, rotuloDaEtapa } from '../../nucleo/cronograma.js';
import { itemAtivo, porId, normalizar, rotulo } from '../../nucleo/modelo.js';
import { html, selo, etiqueta, vazio, botao } from '../../ui.js';
import { emEstimativa } from '../../nucleo/fase.js';

/** Nome de tela do tipo de local. Tipo desconhecido aparece como veio (texto de fora, sempre escapado). */
const TIPOS_DE_LOCAL = Object.freeze({
  geral: 'toda a obra',
  comodo: 'cômodo',
  externo: 'área externa',
  lado: 'lado',
  parte: 'parte',
  pavimento: 'pavimento',
  eixo: 'eixo',
  tesoura: 'tesoura',
});

export function rotuloDoTipoDeLocal(tipo) {
  if (typeof tipo !== 'string' || !tipo) return '';
  return Object.hasOwn(TIPOS_DE_LOCAL, tipo) ? TIPOS_DE_LOCAL[tipo] : tipo;
}

/** Endereço (sem "#") de uma tela da obra: rotaDaObra('ab12', 'lista') → 'obra-ab12-lista'. */
export function rotaDaObra(obraId, sufixo = '') {
  return sufixo ? `obra-${obraId}-${sufixo}` : `obra-${obraId}`;
}

const ID_DE_ROTA = /^[a-z0-9]+$/;

/** Endereço do detalhe de um item, ou null quando o id não cabe num endereço (registro vindo de fora). */
export function rotaDoItem(obraId, itemId) {
  return ID_DE_ROTA.test(String(itemId || '')) ? `obra-${obraId}-item-${itemId}` : null;
}

/**
 * Lê o que as telas da obra usam, de uma vez.
 * @param {object} obra documento da obra
 * @param {{compras?: boolean, revisoes?: boolean, pessoas?: boolean}} [o] o que mais ler
 *   compras: compras (para o custo real e a quantidade comprada); pessoas: pagamentos, combinados e vales (planilha)
 */
export async function lerDaObra(obra, o = {}) {
  const id = obra.id;
  const pedir = {
    locais: dados.listar('locais', { obra: id, ordem: 'ordem' }),
    etapas: dados.listar('etapas', { obra: id, ordem: 'ordem' }),
    itens: dados.listar('itens', { obra: id }),
    contexto: bases.contextoDaObra(obra),
  };
  if (o.revisoes) pedir.revisoes = dados.listar('revisoes', { obra: id });
  if (o.compras || o.pessoas) pedir.compras = dados.listar('compras', { obra: id });
  if (o.pessoas) {
    pedir.pagamentos = dados.listar('pagamentos', { obra: id });
    pedir.combinados = dados.listar('combinados', { obra: id });
    pedir.vales = dados.listar('vales', { obra: id });
  }
  const nomes = Object.keys(pedir);
  const valores = await Promise.all(nomes.map((n) => pedir[n]));
  const lido = Object.fromEntries(nomes.map((n, i) => [n, valores[i]]));
  lido.etapas = ordenarEtapas(lido.etapas, lido.locais);
  lido.mapaDeLocais = porId(lido.locais);
  lido.mapaDeEtapas = porId(lido.etapas);
  lido.ativos = lido.itens.filter(itemAtivo);
  return lido;
}

/** "Quarto 1 · Contrapiso" (ou só o nome da etapa, quando ela não tem local). */
export function nomeDaEtapa(etapa, mapaDeLocais) {
  return etapa ? rotuloDaEtapa(etapa, mapaDeLocais) : 'Sem etapa';
}

/**
 * As etapas em grupos por local, na ordem em que aparecem ("Toda a obra", "Quarto 1"...): a linha da lista mostra só o
 * nome da etapa e o local vira o título do grupo (o nome do local não se repete em cada linha).
 * @returns {{nome: string, etapas: object[]}[]}
 */
export function gruposPorLocal(etapas, mapaDeLocais) {
  const grupos = new Map();
  for (const etapa of etapas) {
    const local = etapa && etapa.local ? mapaDeLocais.get(etapa.local) : null;
    const nome = local && local.nome ? local.nome : 'Sem local';
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome).push(etapa);
  }
  return [...grupos.entries()].map(([nome, doGrupo]) => ({ nome, etapas: doGrupo }));
}

/** Nome da etapa sem o local (o local já está no título do grupo). */
export function nomeCurtoDaEtapa(etapa) {
  return (etapa && (etapa.nome || etapa.servico)) || 'Etapa';
}

/** Selo "preço de exemplo" quando a obra usa preço ou índice de exemplo (a obra do pacote sem tabela não usa). */
export function seloDePreco(obra) {
  return obraUsaExemplo(obra) ? selo('exemplo') : '';
}

/** Selo da origem do item: "estimado" ou "confirmado por <nome>". */
export function seloDaOrigem(item) {
  if (item && item.origem === 'confirmado') {
    return selo('confirmado', item.confirmadoPor ? `confirmado por ${item.confirmadoPor}` : 'confirmado');
  }
  return selo('estimado');
}

/** Selos de uma linha de item: origem, retirado e "simulado neste aparelho". */
export function selosDoItem(item) {
  return [
    seloDaOrigem(item),
    item && item.ativo === false ? etiqueta('retirado') : '',
    item && item.simulado ? selo('simulado') : '',
  ];
}

/** "situação · percentual": "em andamento · 40%". */
export function situacaoDaEtapa(etapa, percentual) {
  const texto = rotulo('situacaoDaEtapa', etapa?.situacao) || 'não iniciada';
  // Sem o percentual (a linha já mostra o número à direita), só a situação.
  return etapa?.situacao === 'em-andamento' && percentual !== undefined ? `${texto} · ${percentual}%` : texto;
}

/** Tela de quem não pode ver valores: diz o motivo, sem número nenhum. */
export function semPermissaoDeValores(obraId) {
  return vazio({
    icone: 'calculadora',
    titulo: 'Esta parte mostra valores',
    texto: 'Só o titular e quem ele liberar veem preços e valores da obra.',
    acoes: botao({ rotulo: 'Ver a lista de material', href: `#${rotaDaObra(obraId, 'lista')}`, tipo: 'secundario', icone: 'caderneta' }),
  });
}

/** Tela de registro que não existe (endereço velho, item apagado ou de outra obra). */
export function naoEncontrado(obraId, oQue = 'Item não encontrado') {
  return vazio({
    icone: 'caderneta',
    titulo: oQue,
    texto: 'Ele pode ter saído da lista ou ser de outra obra.',
    acoes: botao({ rotulo: 'Ver a lista de material', href: `#${rotaDaObra(obraId, 'lista')}`, tipo: 'secundario', icone: 'caderneta' }),
  });
}

/** Texto de busca de um item: descrição, código, grupo e observação, sem acento e em minúsculas. */
export function textoDeBusca(item) {
  return normalizar([item.descricao, item.codigo, item.grupo, item.observacao].filter((t) => typeof t === 'string').join(' '));
}

// ───────────────────────── filtros (guardados enquanto o app está aberto) ─────────────────────────

const FILTRO_VAZIO = Object.freeze({ local: '', etapa: '', origem: '', busca: '' });
const filtrosDaLista = new Map();
const filtrosDasEtapas = new Map();

/** Filtros da lista de material de uma obra: { local, etapa, origem, busca }. */
export function filtrosDaListaDe(obraId) {
  if (!filtrosDaLista.has(obraId)) filtrosDaLista.set(obraId, { ...FILTRO_VAZIO });
  return filtrosDaLista.get(obraId);
}

/** Troca os filtros da lista (o que não vier fica vazio quando `limpar` é true). */
export function definirFiltrosDaLista(obraId, mudanca, { limpar = false } = {}) {
  const atual = limpar ? { ...FILTRO_VAZIO } : filtrosDaListaDe(obraId);
  const novo = { ...atual };
  for (const campo of Object.keys(FILTRO_VAZIO)) {
    if (Object.hasOwn(mudanca || {}, campo)) novo[campo] = String(mudanca[campo] ?? '');
  }
  filtrosDaLista.set(obraId, novo);
  return novo;
}

/** Algum filtro ligado? */
export function temFiltro(f) {
  return Boolean(f.local || f.etapa || f.origem || f.busca);
}

/** Estado da tela de etapas de uma obra: { modo: 'local'|'servico', local }. */
export function estadoDasEtapas(obraId) {
  if (!filtrosDasEtapas.has(obraId)) filtrosDasEtapas.set(obraId, { modo: 'local', local: '' });
  return filtrosDasEtapas.get(obraId);
}

export function definirEstadoDasEtapas(obraId, mudanca) {
  const novo = { ...estadoDasEtapas(obraId), ...mudanca };
  filtrosDasEtapas.set(obraId, novo);
  return novo;
}

/** Nota curta de "texto vazio" para listas filtradas. */
export function nadaAchado(texto = 'Nenhum item com estes filtros.') {
  return html`<p class="mudo obra-nada" data-nada-achado>${texto}</p>`;
}

/**
 * O rótulo do botão que volta para a tela da obra: enquanto ela é só estimativa (js/nucleo/fase.js), a tela se chama
 * Estimativa, e o botão diz isso.
 * @param {object|null|undefined} obra
 * @returns {string}
 */
export function rotuloDeVoltarParaAObra(obra) {
  return emEstimativa(obra) ? 'Voltar para a estimativa' : 'Voltar para a obra';
}
