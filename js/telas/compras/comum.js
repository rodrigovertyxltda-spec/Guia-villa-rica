// Peças comuns das telas de compras: leitura dos dados da obra, lojas conhecidas, permissão antes de gravar,
// abas da área e os nomes de tela das situações. Nada aqui desenha a tela inteira.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import * as rede from '../../servicos/rede.js';
import { html, cru, vazio, botao, etiqueta, aviso } from '../../ui.js';
import { vale, itemAtivo, normalizar } from '../../nucleo/modelo.js';
import { lojasParaCotacao, RAIO_PADRAO_KM, RAIO_AMPLIADO_KM, SITUACOES_EM_ABERTO } from '../../nucleo/pedidos.js';

/** Nome de tela de cada situação do pedido, e o tom da etiqueta. */
export const NOME_DO_PEDIDO = Object.freeze({ pedido: 'pedido', cotando: 'cotando', comprado: 'comprado', chegou: 'chegou', cancelado: 'cancelado' });
const TOM_DO_PEDIDO = Object.freeze({ pedido: 'neutro', cotando: 'alerta', comprado: 'ok', chegou: 'ok', cancelado: 'perigo' });

/** Nome de tela de cada situação da cotação. */
export const NOME_DA_COTACAO = Object.freeze({
  pronta: 'pronta para enviar', enviada: 'enviada', respondida: 'com proposta', comprada: 'comprada', cancelada: 'cancelada',
});
const TOM_DA_COTACAO = Object.freeze({ pronta: 'alerta', enviada: 'neutro', respondida: 'ok', comprada: 'ok', cancelada: 'perigo' });

/** Nome de tela da situação fiscal da compra. */
export const NOME_FISCAL = Object.freeze({ 'com-nota': 'com nota', 'sem-nota': 'sem nota', 'nota-outro-nome': 'nota em outro nome' });

/** Situações fiscais que são pendência (seção 5.9). */
export const PENDENCIA_FISCAL = Object.freeze(['sem-nota', 'nota-outro-nome']);

export function etiquetaDoPedido(situacao) {
  return etiqueta(NOME_DO_PEDIDO[situacao] || String(situacao || ''), TOM_DO_PEDIDO[situacao] || 'neutro');
}

export function etiquetaDaCotacao(situacao) {
  return etiqueta(NOME_DA_COTACAO[situacao] || String(situacao || ''), TOM_DA_COTACAO[situacao] || 'neutro');
}

export function etiquetaFiscal(situacao) {
  const s = NOME_FISCAL[situacao] ? situacao : 'sem-nota';
  return etiqueta(NOME_FISCAL[s], s === 'com-nota' ? 'ok' : 'alerta');
}

/** Rota da área dentro da obra: rota(ctx, 'cotacao', id) → 'obra-<id>-cotacao-<id>'. */
export function rota(ctx, ...partes) {
  return ['obra', ctx.obraId, ...partes].join('-');
}

/** Lê várias coleções da obra de uma vez: { pedidos: [...], cotacoes: [...] }. */
export async function lerDaObra(obraId, colecoes) {
  const saida = {};
  if (!obraId) {
    for (const c of colecoes) saida[c] = [];
    return saida;
  }
  const listas = await Promise.all(colecoes.map((c) => dados.listar(c, { obra: obraId })));
  colecoes.forEach((c, i) => { saida[c] = listas[i]; });
  return saida;
}

/** Lê um documento da obra; null se não existe, foi removido ou é de outra obra. */
export async function lerDaMesmaObra(colecao, id, obraId) {
  if (!dados.idValido(id)) return null;
  const doc = await dados.ler(colecao, id);
  return doc && vale(doc) && doc.obra === obraId ? doc : null;
}

/** Quem está agindo: id do membro e nome (para "quem pediu", "quem recebeu"). */
export function quemAge(ctx) {
  const a = ctx.atuante || {};
  return { id: (a.membro && a.membro.id) || null, nome: a.nome || '' };
}

/** Quem gere a obra (titular e consultor): cadastra loja da casa e escolhe as credenciadas. */
export function gereAObra(ctx) {
  return ctx.papel === 'titular' || ctx.papel === 'consultor';
}

/** Quem vê a lista de compras: quem vê preço, quem registra compra e quem confirma chegada. */
export function veListaDeCompras(ctx) {
  return ctx.pode('verPrecos') || ctx.pode('registrarCompra') || ctx.pode('confirmarChegada');
}

/**
 * A porta antes de gravar: confere de novo, na hora do toque, se a pessoa pode (papel, permissões, obra fechada).
 * Mostra o motivo quando não pode.
 */
export async function exigir(ctx, acao) {
  const d = await permissoes.podeFazer(acao, { obra: ctx.obraId });
  const ok = valeNoPapel(d);
  if (!ok) aviso(d.texto || 'Você não pode fazer isso nesta obra.', { tipo: 'erro' });
  return ok;
}

// "enviarCotacao" também é ação com custo (a cotação pelo app): a resposta da porta diz não quando faltam Tijolos
// do app ou a primeira compra. Para ver as telas e mexer na cotação vale só o papel; quem cobra é a porta do gasto
// (permissoes.fazerComCusto), no toque que envia.
function valeNoPapel(d) {
  return Boolean(d) && (d.ok || d.motivo === 'tijolos' || d.motivo === 'primeira-compra');
}

/** A pessoa cota e vê as propostas (papel e permissões), com ou sem Tijolos do app na conta do titular. */
export function podeCotar(ctx) {
  return valeNoPapel(ctx.permissao('enviarCotacao'));
}

/** Itens ativos da lista da obra, só material, em ordem de descrição. */
export function itensDeMaterial(itens) {
  return (itens || [])
    .filter((i) => itemAtivo(i) && i.categoria !== 'mao-de-obra')
    .sort((a, b) => String(a.descricao || '').localeCompare(String(b.descricao || ''), 'pt-BR'));
}

/** Nome do item para escolher na lista: "Cimento (saco de 50 kg) · Contrapiso · Sala (6 saco)". */
export function rotuloDoItem(item, etapas, locais) {
  const etapa = etapas && item.etapa ? etapas.get(item.etapa) : null;
  const local = locais && item.local ? locais.get(item.local) : null;
  const onde = [etapa && etapa.nome, local && local.nome].filter(Boolean).join(' · ');
  return `${item.descricao || item.codigo || 'item'}${onde ? ` · ${onde}` : ''} (${numeroCurto(Number(item.quantidade) || 0)} ${item.unidade || 'un'})`;
}

/** Opções do campo "item" (itens de material da lista da obra), com a etapa e o local de cada um. */
export function opcoesDeItens(material, etapas, locais) {
  const e = new Map((etapas || []).map((x) => [x.id, x]));
  const l = new Map((locais || []).map((x) => [x.id, x]));
  return material
    .map((i) => ({ valor: i.id, rotulo: rotuloDoItem(i, e, l) }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

/**
 * Fornecedor que veio do cofre (marca doCofre) só aparece para quem abre o cofre: no "ver como" de quem não abre,
 * a lista fica como a dessa pessoa no aparelho dela (onde o cofre não chega). Regra única para todas as telas
 * de compras que mostram lojas (lista, uma loja, cotação).
 * @param {object[]} fornecedores
 * @param {string} obraId
 * @returns {Promise<object[]>}
 */
export async function semFornecedoresDoCofre(fornecedores, obraId) {
  const lista = Array.isArray(fornecedores) ? fornecedores : [];
  if (!lista.some((f) => f && f.doCofre === true)) return lista;
  const porta = await permissoes.podeFazer('abrirCofre', { obra: obraId });
  return porta && porta.ok ? lista : lista.filter((f) => f.doCofre !== true);
}

/**
 * Lojas que a obra conhece: as cadastradas e indicadas nesta obra, as da mesma casa (de outra obra dela) e as
 * credenciadas de exemplo da rede (sem telefone). A credenciada salva na lista da obra substitui a da rede.
 * @returns {Promise<object[]>}
 */
export async function lojasConhecidas(obra) {
  if (!obra) return [];
  const salvas = await semFornecedoresDoCofre(await dados.listar('fornecedores', {
    onde: (f) => !f.obra || f.obra === obra.id || (obra.casa && f.casa === obra.casa),
  }), obra.id);
  const daRede = await rede.lojas({ raioKm: RAIO_AMPLIADO_KM }).catch(() => []);
  const tem = new Set(salvas.flatMap((f) => [f.id, f.credenciadaDe].filter(Boolean)));
  return [...salvas, ...daRede.filter((l) => !tem.has(l.id))];
}

/** Lojas da própria obra (e da casa) que o titular e a equipe cadastraram: sem as credenciadas da rede. */
export function lojasDaCasa(lojas) {
  return (lojas || []).filter((l) => vale(l) && l.origem !== 'credenciado');
}

/** Índice das lojas por id. */
export function lojasPorId(lojas) {
  return new Map((lojas || []).map((l) => [l.id, l]));
}

/** Categoria de loja de um código de material: o grupo da tabela de preços de exemplo (qualquer mês). */
export function categoriaDoCodigo(contextoDePreco, codigo) {
  if (!codigo || !contextoDePreco) return null;
  const doMes = contextoDePreco.tabela && contextoDePreco.tabela[codigo];
  if (doMes && doMes.grupo) return doMes.grupo;
  for (const tabela of Object.values(contextoDePreco.meses || {})) {
    if (tabela && tabela[codigo] && tabela[codigo].grupo) return tabela[codigo].grupo;
  }
  return null;
}

/**
 * Lojas que recebem uma cotação nova: as da obra (do titular e indicadas) das categorias dos itens e, se o titular
 * escolheu "sempre", as credenciadas no raio da obra. Item sem categoria conhecida não filtra.
 * @returns {object[]}
 */
export function lojasPadrao(linhas, lojas, obra, contextoDePreco) {
  // A loja de outra obra da mesma casa vale aqui também (a regra pura só aceita a da própria obra ou sem obra).
  const daCasa = (lojas || []).map((l) => (obra && obra.casa && l.casa === obra.casa && l.obra !== obra.id ? { ...l, obra: null } : l));
  const opcoes = { credenciadas: obra && obra.lojasCredenciadas === 'sempre', raioKm: Number(obra && obra.raioKm) || RAIO_PADRAO_KM };
  const categorias = [...new Set((linhas || []).map((l) => categoriaDoCodigo(contextoDePreco, l.codigo)).filter(Boolean))];
  if (!categorias.length) return lojasParaCotacao(daCasa, obra, opcoes);
  const vistas = new Set();
  const saida = [];
  for (const categoria of categorias) {
    for (const loja of lojasParaCotacao(daCasa, obra, { ...opcoes, categoria })) {
      if (!vistas.has(loja.id)) {
        vistas.add(loja.id);
        saida.push(loja);
      }
    }
  }
  return saida;
}

/** Credenciadas da rede no raio da obra, das categorias dos itens (para a pergunta "incluir credenciadas?"). */
export function credenciadasNoRaio(linhas, lojas, obra, contextoDePreco) {
  const raio = Number(obra && obra.raioKm) || RAIO_PADRAO_KM;
  const categorias = new Set((linhas || []).map((l) => categoriaDoCodigo(contextoDePreco, l.codigo)).filter(Boolean));
  return (lojas || []).filter((l) => vale(l) && l.origem === 'credenciado'
    && Number.isFinite(Number(l.distanciaKm)) && Number(l.distanciaKm) <= raio
    && (!categorias.size || (l.categorias || []).some((c) => categorias.has(c))));
}

/** Pedido ainda em aberto (pedido ou cotando). */
export function emAberto(pedido) {
  return vale(pedido) && SITUACOES_EM_ABERTO.includes(pedido.situacao);
}

/** "10 sacos de cimento" de uma linha de pedido, cotação ou compra. */
export function textoDaLinha(linha) {
  const unidade = (linha && linha.unidade) || '';
  const nome = (linha && (linha.descricao || linha.codigo)) || 'item';
  // Linha sem quantidade (a pessoa disse só a medida: "cano de cem"): a tela pede a quantidade.
  if (!linha || linha.quantidade === null || linha.quantidade === undefined || linha.quantidade === '') return `${nome}: falta a quantidade`;
  const q = Number(linha.quantidade) || 0;
  return `${numeroCurto(q)}${unidade ? ` ${unidadeNoPlural(unidade, q)}` : ''} de ${nome}`;
}

/**
 * A unidade por extenso no plural quando a quantidade passa de 1 ("10 sacos", "3 barras", "2 galões"). Sigla
 * ("m", "m²", "kg", "un") e unidade com espaço ou número ficam como estão. Revisão de uso, rodada 2, item 9.
 */
export function unidadeNoPlural(unidade, quantidade) {
  const u = String(unidade || '');
  if (!(Math.abs(Number(quantidade)) >= 2) || !/^[a-zà-ú]{4,}$/i.test(u)) return u;
  if (/[sx]$/i.test(u)) return u;
  if (/ão$/i.test(u)) return u.replace(/ão$/i, 'ões');
  if (/[rz]$/i.test(u)) return `${u}es`;
  if (/l$/i.test(u)) return u.replace(/l$/i, 'is');
  if (/m$/i.test(u)) return u.replace(/m$/i, 'ns');
  return `${u}s`;
}

/** Resumo curto das linhas: "10 saco de Cimento e mais 2 itens". */
export function resumoDasLinhas(linhas) {
  const lista = linhas || [];
  if (!lista.length) return 'sem itens';
  const primeiro = textoDaLinha(lista[0]);
  if (lista.length === 1) return primeiro;
  return `${primeiro} e mais ${lista.length - 1} ${lista.length === 2 ? 'item' : 'itens'}`;
}

function numeroCurto(n) {
  const arredondado = Math.round(n * 100) / 100;
  return String(arredondado).replace('.', ',');
}

/** Texto em uma linha só, sem espaços sobrando (para comparar e para mostrar curto). */
export function limpo(texto, maximo = 200) {
  return String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

/** Compara textos sem acento e sem maiúsculas. */
export function mesmoTexto(a, b) {
  return normalizar(a) === normalizar(b);
}

/** Tela de "não achei" (rota com id que não existe, ou de outra obra). */
export function naoAchado(ctx, titulo) {
  return vazio({
    icone: 'caminhao',
    titulo,
    texto: 'Pode ter sido apagado deste aparelho.',
    acoes: botao({ rotulo: 'Voltar para Compras', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario' }),
  });
}

/** Tela de "esta parte não é da sua função". */
export function semAcesso(ctx, texto) {
  return vazio({
    icone: 'caminhao',
    titulo: 'Esta parte não é da sua função',
    texto,
    acoes: botao({ rotulo: 'Voltar para Compras', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario' }),
  });
}

/**
 * Abas da área de compras (links, uma por parte). Cada pessoa vê só as partes da função dela.
 * @param {'pedidos'|'cotacoes'|'compras'|'lojas'} ativa
 */
export function abasDeCompras(ctx, ativa) {
  const itens = [{ id: 'pedidos', rotulo: 'Pedidos', rota: rota(ctx, 'compras') }];
  if (podeCotar(ctx)) itens.push({ id: 'cotacoes', rotulo: 'Cotações', rota: rota(ctx, 'cotacoes') });
  if (veListaDeCompras(ctx)) itens.push({ id: 'compras', rotulo: 'Compras', rota: rota(ctx, 'lista', 'de', 'compras') });
  if (ctx.pode('verLoja')) itens.push({ id: 'lojas', rotulo: 'Lojas', rota: rota(ctx, 'lojas') });
  if (itens.length < 2) return '';
  return html`<nav class="abas compras-abas" aria-label="Partes de compras">${itens.map((a) => html`<a class="aba" href="#${a.rota}"${a.id === ativa ? cru(' aria-current="page"') : ''}>${a.rotulo}</a>`)}</nav>`;
}

/** Agora, instante ISO (o relógio único do app). */
export function agora() {
  return tempo.agora();
}
