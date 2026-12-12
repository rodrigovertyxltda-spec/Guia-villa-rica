// Quantidades pela planta (Marco 5): a partir da opção de planta escolhida na obra, propõe as quantidades novas dos
// itens ESTIMADOS que dependem de parede, piso, revestimento, pintura, portas e janelas. Regra pura, sem tela,
// sem relógio e sem sorteio: a mesma planta e os mesmos itens dão sempre a mesma proposta.
//
// Ligações (serviço da etapa → medida da planta), em cm e cm² na conta e m² com 2 casas na medida da etapa:
//   alvenaria e alvenaria-bloco ... área de parede: (paredes externas + internas) × pé-direito − portas, vãos e janelas
//   reboco-interno (chapisco e reboco) ... parede de dentro do cômodo (faces dos trechos − aberturas)
//   reboco-externo e pintura-externa .... face de fora (quantitativosDaPlanta.areaDeParedeForaM2)
//   contrapiso e piso-* ................. piso do cômodo (largura × comprimento)
//   revestimento-parede ................. revestimento do cômodo (quantitativosDaPlanta.revestimentoDeParedePorComodo)
//   pintura-interna ..................... parede de dentro do cômodo − revestimento
//   portas .............................. quantas portas (sem vão nem portão), com a lista por tamanho
//   janelas ............................. quantas janelas, com a lista por tamanho
// A conta do serviço só liga quando a fórmula do modelo usa apenas as medidas que a planta substitui (ex.: o
// reboco do sobrado soma o teto de laje: não liga). O resto fica como está, na lista "não mudou".
// Item CONFIRMADO nunca muda (só por revisão do profissional). Nenhum valor em reais sai daqui.

import { quantitativosDaPlanta } from './planta.js';
import { quantidadeDoInsumo } from './estimador.js';
import { vale, itemAtivo } from './modelo.js';

/** Texto quando a obra ainda não tem opção de planta escolhida. */
export const ESCOLHA_PRIMEIRO = 'Escolha uma opção de planta primeiro.';

/** O que fica gravado na revisão de ajuste feita por aqui. */
export const ORIGEM_DA_PLANTA = 'planta';
export const TEXTO_DA_ORIGEM = 'pela planta do app';

/** Por que um item não mudou. */
export const MOTIVOS = Object.freeze({
  confirmado: 'Confirmado pelo profissional: só muda por revisão dele.',
  igual: 'A planta dá a mesma quantidade.',
  'fora-do-desenho': 'Este lugar não está no desenho da planta.',
  'conta-diferente': 'A conta deste serviço usa mais do que a planta mostra.',
  'sem-ligacao': 'Sem ligação clara com a planta.',
  'sem-medida': 'Esta planta não mediu isto: fica o que já estava.',
});

/**
 * Diferença grande (pedido do dono, 12/12/2026): a medida da planta muda o item em mais de 30% (a planta pode estar
 * incompleta ou mal lida). A tela destaca e pede para conferir antes de aplicar.
 */
export const DIFERENCA_GRANDE = 0.3;

/** A mudança passa da diferença grande (de 0 para alguma coisa também). */
export function diferencaGrande(de, para) {
  const a = Number(de) || 0;
  const b = Number(para) || 0;
  if (a <= 0) return b > 0;
  return Math.abs(b - a) / a > DIFERENCA_GRANDE;
}

// Serviço → { medidas que a fórmula do modelo pode usar, a que a planta dá }.
const LIGACOES = Object.freeze({
  alvenaria: { pode: ['paredesExternas', 'paredesInternas'], medida: 'alvenaria' },
  'alvenaria-bloco': { pode: ['paredesExternas', 'paredesInternas'], medida: 'alvenaria' },
  'reboco-interno': { pode: ['paredeLocal'], medida: 'parede' },
  'reboco-externo': { pode: ['paredesExternas'], medida: 'fora' },
  'pintura-externa': { pode: ['paredesExternas'], medida: 'fora' },
  contrapiso: { pode: ['areaLocal'], medida: 'piso' },
  'piso-ceramico': { pode: ['areaLocal'], medida: 'piso' },
  'piso-externo': { pode: ['areaLocal'], medida: 'piso' },
  'piso-cimentado': { pode: ['areaLocal'], medida: 'piso' },
  'revestimento-parede': { pode: ['paredeLocal', 'azulejo'], medida: 'revestimento' },
  'pintura-interna': { pode: ['paredeLocal', 'pintura'], medida: 'pintura' },
  portas: { pode: ['portas'], medida: 'portas' },
  janelas: { pode: ['janelas'], medida: 'janelas' },
});

/** Os serviços que a planta pode mudar (para a tela explicar). */
export const SERVICOS_LIGADOS = Object.freeze(Object.keys(LIGACOES));

const FUNCOES = new Set(['min', 'max', 'teto', 'inteiro', 'arred', 'raiz', 'abs', 'se']);

/** As medidas que uma fórmula do modelo usa (sem as funções). */
export function medidasDaFormula(formula) {
  if (typeof formula === 'number') return [];
  const nomes = String(formula ?? '').match(/[A-Za-z_][A-Za-z0-9_]*/g) || [];
  return [...new Set(nomes.filter((n) => !FUNCOES.has(n)))];
}

/** cm² → m² com 2 casas. */
function m2(cm2) {
  return Math.round(Math.max(0, cm2) / 100) / 100;
}

/** A chave do local sem o número (quarto-2 → quarto). */
function baseDaChave(local) {
  return String(local?.chave || '').replace(/-\d+$/, '');
}

// Os trechos de parede em volta de um retângulo e a área das aberturas num trecho: a mesma conta de
// js/nucleo/planta.js (quantitativosDaPlanta), aqui por cômodo.
function trechosDoRetangulo(c, paredes) {
  const r = { x1: c.x, y1: c.y, x2: c.x + c.largura, y2: c.y + c.comprimento };
  const lista = [];
  const bordas = [
    { o: 'h', fixo: r.y1, a: r.x1, b: r.x2, face: 'y2' },
    { o: 'h', fixo: r.y2, a: r.x1, b: r.x2, face: 'y1' },
    { o: 'v', fixo: r.x1, a: r.y1, b: r.y2, face: 'x2' },
    { o: 'v', fixo: r.x2, a: r.y1, b: r.y2, face: 'x1' },
  ];
  for (const borda of bordas) {
    for (let i = 0; i < paredes.length; i += 1) {
      const p = paredes[i];
      if (p.orientacao !== borda.o || p[borda.face] !== borda.fixo) continue;
      const a = Math.max(borda.a, borda.o === 'h' ? p.x1 : p.y1);
      const b = Math.min(borda.b, borda.o === 'h' ? p.x2 : p.y2);
      if (b > a) lista.push({ parede: i, a, b });
    }
  }
  return lista;
}

function aberturasNoTrecho(pav, trecho) {
  let total = 0;
  const no = (o) => (o.orientacao === 'h' ? [o.x1, o.x2] : [o.y1, o.y2]);
  for (const d of pav.portas || []) {
    if (d.parede !== trecho.parede) continue;
    const [i, f] = no(d);
    total += Math.max(0, Math.min(f, trecho.b) - Math.max(i, trecho.a)) * (Number(d.altura) || 0);
  }
  for (const j of pav.janelas || []) {
    if (j.parede !== trecho.parede) continue;
    const [i, f] = no(j);
    total += Math.max(0, Math.min(f, trecho.b) - Math.max(i, trecho.a)) * (Number(j.altura) || 0);
  }
  return total;
}

/** Parede de dentro de um retângulo (cômodo ou parte de cômodo integrado), em cm². */
function paredeDoRetangulo(ret, pav, pe) {
  return trechosDoRetangulo(ret, pav.paredes || []).reduce((s, t) => s + (t.b - t.a) * pe - aberturasNoTrecho(pav, t), 0);
}

/**
 * As medidas da planta, por cômodo e da obra toda.
 * @param {object} opcao a opção de planta (gerarPlantas)
 * @returns {{peDireito: number, alvenariaM2: number, paredeDentroM2: number, foraM2: number,
 *   paredesExternasMetros: number, paredesInternasMetros: number, portas: number, janelas: number,
 *   portasPorTamanho: object[], janelasPorTamanho: object[],
 *   retangulos: Array<{comodo: string, nome: string, tipo: string, pavimento: string, parte: string|null, criado: boolean,
 *     pisoM2: number, paredeM2: number, revestimentoM2: number}>}}
 */
export function medidasDaPlanta(opcao) {
  const q = quantitativosDaPlanta(opcao);
  const pe = q.peDireito;
  const revestimentos = new Map();
  for (const r of q.revestimentoDeParedePorComodo) revestimentos.set(`${r.comodo}:${r.tipo}`, r.area);
  let comprimentos = 0;
  let aberturas = 0;
  const retangulos = [];
  for (const pav of opcao?.pavimentos || []) {
    for (const w of pav.paredes || []) comprimentos += w.orientacao === 'h' ? w.x2 - w.x1 : w.y2 - w.y1;
    for (const d of pav.portas || []) aberturas += (Number(d.largura) || 0) * (Number(d.altura) || 0);
    for (const j of pav.janelas || []) aberturas += (Number(j.largura) || 0) * (Number(j.altura) || 0);
    for (const c of pav.comodos || []) {
      const partes = c.integra && Array.isArray(c.partes) && c.partes.length ? c.partes : [null];
      for (const parte of partes) {
        const ret = parte || c;
        const tipo = parte ? parte.tipo : c.tipo;
        retangulos.push({
          comodo: c.id,
          nome: parte ? parte.nome || c.nome : c.nome,
          tipo,
          pavimento: pav.nome,
          parte: parte ? parte.tipo : null,
          criado: c.criado === true,
          pisoM2: m2(ret.largura * ret.comprimento),
          paredeM2: m2(paredeDoRetangulo(ret, pav, pe)),
          revestimentoM2: revestimentos.get(`${c.id}:${tipo}`) || 0,
        });
      }
    }
  }
  const contar = (lista) => lista.reduce((s, x) => s + x.quantidade, 0);
  return {
    peDireito: pe,
    alvenariaM2: m2(comprimentos * pe - aberturas),
    paredeDentroM2: q.areaDeParedeM2,
    foraM2: q.areaDeParedeForaM2,
    paredesExternasMetros: q.paredesExternasMetros,
    paredesInternasMetros: q.paredesInternasMetros,
    portas: contar(q.portasPorTamanho.filter((p) => p.tipo === 'porta')),
    janelas: contar(q.janelasPorTamanho),
    portasPorTamanho: q.portasPorTamanho.filter((p) => p.tipo === 'porta'),
    janelasPorTamanho: q.janelasPorTamanho,
    retangulos,
  };
}

/**
 * Liga cada local da obra a um retângulo da planta: o cômodo com o mesmo id (a planta usa os ids dos locais) ou,
 * no cômodo integrado (sala e cozinha), a parte do mesmo tipo do local que não tem cômodo próprio.
 * @returns {{porLocal: Map<string, object>, semLocal: object[]}}
 */
function ligarLocais(medidas, locais) {
  const porLocal = new Map();
  const comodos = (locais || []).filter((l) => vale(l) && l.tipo === 'comodo');
  const idsDaPlanta = new Set(medidas.retangulos.map((r) => r.comodo));
  const usados = new Set();
  for (const r of medidas.retangulos) {
    if (r.parte) continue;
    const local = comodos.find((l) => l.id === r.comodo);
    if (local) { porLocal.set(local.id, r); usados.add(r); }
  }
  for (const r of medidas.retangulos) {
    if (!r.parte) continue;
    const local = comodos.find((l) => !porLocal.has(l.id) && !idsDaPlanta.has(l.id) && baseDaChave(l) === r.parte);
    if (local) { porLocal.set(local.id, r); usados.add(r); }
  }
  const semLocal = medidas.retangulos.filter((r) => !usados.has(r))
    .map((r) => ({ comodo: r.comodo, nome: r.nome, tipo: r.tipo, pavimento: r.pavimento, pisoM2: r.pisoM2 }));
  return { porLocal, semLocal };
}

/** A regra do modelo para o serviço no local (a etapa do modelo com o serviço e o "onde" do local). */
function regraDaEtapa(modelo, servico, local) {
  const defs = (modelo?.etapas || []).filter((e) => e && e.servico === servico);
  if (defs.length <= 1) return defs[0] || null;
  const onde = local ? (local.tipo === 'comodo' ? baseDaChave(local) : local.chave || local.tipo) : 'geral';
  return defs.find((e) => Array.isArray(e.onde) && e.onde.includes(onde)) || null;
}

/** A medida da planta para a ligação, no local da etapa; null quando o lugar não está no desenho. */
function medidaDaLigacao(ligacao, local, medidas, porLocal) {
  if (ligacao.medida === 'alvenaria') return { valor: medidas.alvenariaM2, unidade: 'm²' };
  if (ligacao.medida === 'fora') return { valor: medidas.foraM2, unidade: 'm²' };
  if (ligacao.medida === 'portas') return { valor: medidas.portas, unidade: 'un', tamanhos: medidas.portasPorTamanho };
  if (ligacao.medida === 'janelas') return { valor: medidas.janelas, unidade: 'un', tamanhos: medidas.janelasPorTamanho };
  const r = local ? porLocal.get(local.id) : null;
  if (!r) return null;
  if (ligacao.medida === 'piso') return { valor: r.pisoM2, unidade: 'm²', comodo: r.comodo };
  if (ligacao.medida === 'parede') return { valor: r.paredeM2, unidade: 'm²', comodo: r.comodo };
  if (ligacao.medida === 'revestimento') return { valor: r.revestimentoM2, unidade: 'm²', comodo: r.comodo };
  if (ligacao.medida === 'pintura') return { valor: Math.max(0, Math.round((r.paredeM2 - r.revestimentoM2) * 100) / 100), unidade: 'm²', comodo: r.comodo };
  return null;
}

/** Na obra montada por serviços, o serviço de "Toda a obra" recebe o total do levantamento. */
function medidaDoTotal(ligacao, medidas) {
  const t = medidas.totais;
  if (ligacao.medida === 'piso') return { valor: t.piso, unidade: 'm²' };
  if (ligacao.medida === 'parede') return { valor: t.parede, unidade: 'm²' };
  if (ligacao.medida === 'revestimento') return { valor: t.revestimento, unidade: 'm²' };
  if (ligacao.medida === 'pintura') return { valor: t.pintura, unidade: 'm²' };
  return medidaDaLigacao(ligacao, null, medidas, new Map());
}

/**
 * Propõe as quantidades novas pela planta.
 * @param {{opcao: object|null, itens: object[], etapas: object[], locais: object[], modelo: object|null,
 *   composicoes: {servicos: object}}} entrada
 * @returns {{ok: false, motivo: 'sem-opcao', texto: string} | {ok: true,
 *   mudam: Array<{item: string, descricao: string, unidade: string, de: number, para: number, servico: string,
 *     etapa: string, etapaNome: string, local: string|null, localNome: string, base: {medida: string, valor: number,
 *     unidade: string, tamanhos?: object[]}}>,
 *   naoMudam: Array<{item: string, descricao: string, unidade: string, quantidade: number, motivo: string, texto: string,
 *     servico: string|null, etapaNome: string, localNome: string, para?: number}>,
 *   medidas: object, semLocal: object[]}}
 */
export function quantidadesPelaPlanta(entrada) {
  const e = entrada || {};
  const opcao = e.opcao;
  if (!opcao || !Array.isArray(opcao.pavimentos) || !opcao.pavimentos.length) {
    return { ok: false, motivo: 'sem-opcao', texto: ESCOLHA_PRIMEIRO };
  }
  return proporPelasMedidas(medidasDaPlanta(opcao), e, { livre: false });
}

/**
 * A mesma proposta pelo levantamento da planta anexada (js/nucleo/levantamento.js, medidasDoLevantamento): as mesmas
 * regras (item confirmado nunca muda; só item estimado ligado a parede, piso, azulejo, pintura, portas e janelas;
 * nenhum valor em reais). Os cômodos do levantamento se ligam aos locais da obra pelo tipo, na ordem. Na obra montada
 * por serviços (livre: sem modelo), a medida que a pessoa deu é a do serviço inteiro: a conta liga direto e o serviço
 * de um local só ("Toda a obra") recebe o total do levantamento.
 * @param {{medidas: object, itens: object[], etapas: object[], locais: object[], modelo: object|null,
 *   composicoes: {servicos: object}, livre?: boolean}} entrada
 */
export function quantidadesPeloLevantamento(entrada) {
  const e = entrada || {};
  if (!e.medidas || !Array.isArray(e.medidas.retangulos)) return { ok: false, motivo: 'sem-opcao', texto: 'Confira o levantamento primeiro.' };
  return proporPelasMedidas(e.medidas, e, { livre: e.livre === true });
}

function proporPelasMedidas(medidas, e, { livre }) {
  const { porLocal, semLocal } = ligarLocais(medidas, e.locais);
  const etapas = new Map((e.etapas || []).filter(vale).map((x) => [x.id, x]));
  const locais = new Map((e.locais || []).filter(vale).map((x) => [x.id, x]));
  const servicos = e.composicoes?.servicos || {};
  const mudam = [];
  const naoMudam = [];
  const regrasVistas = new Map();

  for (const item of (e.itens || []).filter(itemAtivo)) {
    const etapa = item.etapa ? etapas.get(item.etapa) : null;
    const local = locais.get(etapa?.local ?? item.local) || null;
    const comum = {
      item: item.id,
      descricao: item.descricao || '',
      unidade: item.unidade || '',
      servico: etapa ? etapa.servico : null,
      etapa: etapa ? etapa.id : null,
      etapaNome: etapa ? etapa.nome || etapa.servico : '',
      local: local ? local.id : null,
      localNome: local ? local.nome || '' : '',
      ordem: etapa ? Number(etapa.ordem) || 0 : 9999,
    };
    const naoMuda = (motivo, extra = {}) => naoMudam.push({ ...comum, quantidade: Number(item.quantidade) || 0, motivo, texto: MOTIVOS[motivo], ...extra });

    const ligacao = etapa ? LIGACOES[etapa.servico] : null;
    if (!ligacao) { naoMuda('sem-ligacao'); continue; }
    const chaveDaRegra = `${etapa.servico}:${local ? local.id : ''}`;
    if (!regrasVistas.has(chaveDaRegra)) {
      if (livre) regrasVistas.set(chaveDaRegra, true);
      else {
        const regra = regraDaEtapa(e.modelo, etapa.servico, local);
        const usa = regra ? medidasDaFormula(regra.medida) : null;
        regrasVistas.set(chaveDaRegra, Boolean(usa && usa.length && usa.every((n) => ligacao.pode.includes(n))));
      }
    }
    if (!regrasVistas.get(chaveDaRegra)) { naoMuda('conta-diferente'); continue; }
    const base = livre && (!local || local.tipo === 'geral') && medidas.totais
      ? medidaDoTotal(ligacao, medidas)
      : medidaDaLigacao(ligacao, local, medidas, porLocal);
    if (!base) { naoMuda('fora-do-desenho'); continue; }
    // A planta não mediu isto (o PDF sem os códigos das portas, por exemplo): fica o que já estava, inclusive o que
    // outra planta já pôs (as plantas se somam: cada uma muda só o que mediu).
    if (base.valor === null || base.valor === undefined || !Number.isFinite(Number(base.valor))) { naoMuda('sem-medida'); continue; }
    const insumo = (servicos[etapa.servico]?.insumos || []).find((i) => i.codigo === item.codigo && i.unidade === item.unidade);
    if (!insumo) { naoMuda('sem-ligacao'); continue; }
    const para = quantidadeDoInsumo(insumo, base.valor);
    const de = Number(item.quantidade) || 0;
    if (item.origem === 'confirmado') { naoMuda('confirmado', { para, confirmadoPor: item.confirmadoPor || '' }); continue; }
    if (item.origem !== 'estimado') { naoMuda('sem-ligacao'); continue; }
    if (Math.abs(para - de) < 1e-9) { naoMuda('igual', { para }); continue; }
    mudam.push({ ...comum, de, para, base: { medida: ligacao.medida, ...base }, ...(diferencaGrande(de, para) ? { grande: true } : {}) });
  }

  const emOrdem = (a, b) => a.ordem - b.ordem || a.etapaNome.localeCompare(b.etapaNome, 'pt-BR')
    || a.localNome.localeCompare(b.localNome, 'pt-BR') || a.descricao.localeCompare(b.descricao, 'pt-BR') || String(a.item).localeCompare(String(b.item));
  mudam.sort(emOrdem);
  naoMudam.sort(emOrdem);
  return { ok: true, mudam, naoMudam, medidas, semLocal };
}

/**
 * As mudanças para o ajuste (o que a tela grava ao tocar "Aplicar como ajuste").
 * @param {{mudam: Array<{item: string, para: number}>}} proposta
 * @returns {Array<{item: string, quantidade: number}>}
 */
export function mudancasDaProposta(proposta) {
  return (proposta?.mudam || []).map((m) => ({ item: m.item, quantidade: m.para }));
}

/**
 * Os grupos da proposta por etapa e local, para a tela: [{chave, etapaNome, localNome, base, linhas}].
 * @param {object[]} linhas mudam da proposta
 */
export function gruposDaProposta(linhas) {
  const grupos = [];
  const porChave = new Map();
  for (const l of linhas || []) {
    const chave = `${l.etapa || ''}:${l.local || ''}`;
    if (!porChave.has(chave)) {
      const g = { chave, etapaNome: l.etapaNome, localNome: l.localNome, base: l.base || null, linhas: [] };
      porChave.set(chave, g);
      grupos.push(g);
    }
    porChave.get(chave).linhas.push(l);
  }
  return grupos;
}

/**
 * Várias plantas de uma vez (pedido do dono, 12/12/2026): cada planta tem a sua proposta. O item que só uma planta
 * muda fica com ela; o item que duas ou mais mudam para o MESMO número fica com a primeira; o item que elas mudam para
 * números diferentes vira um conflito, com os valores de cada planta, para a pessoa escolher (nunca a média).
 * @param {Array<{chave: string, mudam: Array<{item: string, de: number, para: number}>}>} propostas na ordem dos anexos
 * @returns {{porPlanta: Map<string, object[]>, conflitos: Array<{item: string, descricao: string, unidade: string,
 *   de: number, opcoes: Array<{chave: string, para: number}>}>}}
 */
export function juntarPropostas(propostas) {
  const porItem = new Map();
  for (const p of propostas || []) {
    for (const m of p.mudam || []) {
      if (!porItem.has(m.item)) porItem.set(m.item, []);
      porItem.get(m.item).push({ chave: p.chave, linha: m });
    }
  }
  const porPlanta = new Map((propostas || []).map((p) => [p.chave, []]));
  const conflitos = [];
  for (const [item, lista] of porItem) {
    const valores = new Set(lista.map((x) => Math.round(x.linha.para * 1e6)));
    if (valores.size === 1) {
      porPlanta.get(lista[0].chave).push(lista[0].linha);
      continue;
    }
    const l = lista[0].linha;
    conflitos.push({ item, descricao: l.descricao || '', unidade: l.unidade || '', de: l.de, opcoes: lista.map((x) => ({ chave: x.chave, para: x.linha.para })) });
  }
  return { porPlanta, conflitos };
}

/**
 * A proposta de uma lista de medições de qualquer projeto (a forma de js/nucleo/leitura-de-anexos.js): cada medição
 * entra no lugar da medida das etapas que o leitor do tipo diz que ela substitui (itensDaMedicao); com várias etapas
 * (o piso de cada cômodo), a medição se divide na proporção das medidas de agora. Os itens de cada etapa seguem pela
 * composição do serviço (quantidadeDoInsumo), como na estimativa. Item confirmado nunca muda; só item estimado muda.
 * A mesma linha de proposta do levantamento (de, para, grande, base), para a mesma tela.
 * @param {{medicoes: Array<{chave: string, nome?: string, quantidade: number, unidade?: string}>,
 *   itensDaMedicao: (chave: string) => unknown, itens: object[], etapas: object[], locais?: object[], composicoes: object}} e
 */
export function propostaDasMedicoes(e) {
  const etapas = (e.etapas || []).filter(vale);
  const locais = new Map((e.locais || []).filter(vale).map((x) => [x.id, x]));
  const servicos = e.composicoes?.servicos || {};
  const itens = (e.itens || []).filter(itemAtivo);
  const mudam = [];
  const naoMudam = [];
  const vistos = new Set();
  const casa = (alvo) => {
    if (typeof alvo === 'function') return alvo;
    const lista = Array.isArray(alvo) ? alvo : alvo && Array.isArray(alvo.servicos) ? alvo.servicos : null;
    return lista && lista.length ? (etapa) => lista.includes(etapa.servico) : null;
  };
  for (const m of e.medicoes || []) {
    const quanto = Number(m && m.quantidade);
    if (!m || !Number.isFinite(quanto) || quanto <= 0) continue;
    let alvo = null;
    try {
      alvo = casa(typeof e.itensDaMedicao === 'function' ? e.itensDaMedicao(m.chave) : null);
    } catch {
      alvo = null;
    }
    if (!alvo) continue;
    const ligadas = etapas.filter((x) => !vistos.has(x.id) && alvo(x));
    if (!ligadas.length) continue;
    const soma = ligadas.reduce((s, x) => s + (Number(x.medida) || 0), 0);
    for (const etapa of ligadas) {
      vistos.add(etapa.id);
      const medida = soma > 0 ? quanto * (Number(etapa.medida) || 0) / soma : quanto / ligadas.length;
      const local = locais.get(etapa.local) || null;
      for (const item of itens.filter((i) => i.etapa === etapa.id)) {
        const comum = {
          item: item.id, descricao: item.descricao || '', unidade: item.unidade || '', servico: etapa.servico, etapa: etapa.id,
          etapaNome: etapa.nome || etapa.servico, local: local ? local.id : null, localNome: local ? local.nome || '' : '', ordem: Number(etapa.ordem) || 0,
        };
        const naoMuda = (motivo, extra = {}) => naoMudam.push({ ...comum, quantidade: Number(item.quantidade) || 0, motivo, texto: MOTIVOS[motivo], ...extra });
        const insumo = (servicos[etapa.servico]?.insumos || []).find((i) => i.codigo === item.codigo && i.unidade === item.unidade);
        if (!insumo) { naoMuda('sem-ligacao'); continue; }
        const para = quantidadeDoInsumo(insumo, medida);
        const de = Number(item.quantidade) || 0;
        if (item.origem === 'confirmado') { naoMuda('confirmado', { para, confirmadoPor: item.confirmadoPor || '' }); continue; }
        if (item.origem !== 'estimado') { naoMuda('sem-ligacao'); continue; }
        if (Math.abs(para - de) < 1e-9) { naoMuda('igual', { para }); continue; }
        mudam.push({ ...comum, de, para, base: { medida: m.chave, nome: m.nome || m.chave, valor: Math.round(medida * 100) / 100, unidade: m.unidade || etapa.unidade || '' }, ...(diferencaGrande(de, para) ? { grande: true } : {}) });
      }
    }
  }
  const emOrdem = (a, b) => a.ordem - b.ordem || a.etapaNome.localeCompare(b.etapaNome, 'pt-BR') || a.localNome.localeCompare(b.localNome, 'pt-BR')
    || a.descricao.localeCompare(b.descricao, 'pt-BR') || String(a.item).localeCompare(String(b.item));
  mudam.sort(emOrdem);
  naoMudam.sort(emOrdem);
  return { ok: true, mudam, naoMudam };
}

/**
 * Os projetos de engenharia trocam insumo por insumo (o aço da fundação, da estrutura e da laje, somados): a proposta
 * do leitor (js/nucleo/projeto-medicoes.js) na linha de sempre da tela (de, para, grande, base, etapa, local). Só
 * item estimado muda; o confirmado que a medida tocaria fica em naoMudam, com o motivo. Nada é gravado.
 * @param {{medicoes: object[], proposta: Function, itensDaMedicao?: Function, itens: object[], etapas: object[],
 *   locais?: object[], composicoes: object}} e proposta e itensDaMedicao: os do leitor (js/nucleo/leitores-de-projeto.js)
 */
export function propostaDosProjetos(e) {
  const { medicoes = [], itens = [], etapas = [], locais = [], composicoes = null } = e || {};
  const leitor = { proposta: e && e.proposta, itensDaMedicao: e && e.itensDaMedicao };
  if (typeof leitor.proposta !== 'function') return { ok: true, mudam: [], naoMudam: [], semItemNoModelo: [], semItemNaObra: [], avisos: [] };
  const etapaDe = new Map((etapas || []).filter(vale).map((x) => [x.id, x]));
  const localDe = new Map((locais || []).filter(vale).map((l) => [l.id, l]));
  const ativos = (itens || []).filter(vale).filter(itemAtivo).filter((i) => etapaDe.has(i.etapa));
  const doLeitor = ativos.map((i) => ({
    id: i.id, servico: etapaDe.get(i.etapa).servico, codigo: i.codigo, unidade: i.unidade, quantidade: Number(i.quantidade) || 0,
    // Só "estimado" muda (sem origem não é estimado: veio de outro lugar).
    origem: i.origem || 'sem-origem',
  }));
  const r = leitor.proposta(medicoes, doLeitor, composicoes && composicoes.servicos ? composicoes.servicos : {}) || {};
  const porId = new Map(ativos.map((i) => [i.id, i]));
  const comum = (item) => {
    const etapa = etapaDe.get(item.etapa);
    const local = localDe.get(etapa.local) || null;
    return {
      item: item.id, descricao: item.descricao || '', unidade: item.unidade || '', servico: etapa.servico, etapa: etapa.id,
      etapaNome: etapa.nome || etapa.servico, local: local ? local.id : null, localNome: local ? local.nome || '' : '', ordem: Number(etapa.ordem) || 0,
    };
  };
  const totalDe = (chaves) => (medicoes || []).filter((m) => chaves.includes(m.chave)).reduce((s, m) => s + (Number(m.quantidade) || 0), 0);
  const mudam = (Array.isArray(r.mudam) ? r.mudam : []).filter((m) => porId.has(m.id)).map((m) => {
    const chaves = Array.isArray(m.chaves) ? m.chaves : [];
    const primeira = (medicoes || []).find((x) => chaves.includes(x.chave)) || {};
    return {
      ...comum(porId.get(m.id)), de: m.de, para: m.para,
      base: { medida: m.grupo, texto: m.texto || '', nome: primeira.nome || m.grupo, valor: Math.round(totalDe(chaves) * 100) / 100, unidade: primeira.unidade || '' },
      ...(diferencaGrande(m.de, m.para) ? { grande: true } : {}),
    };
  });
  // O confirmado que a medida tocaria: fica, com o motivo de sempre.
  const naoMudam = [];
  const vistos = new Set(mudam.map((m) => m.item));
  for (const med of medicoes || []) {
    const lig = typeof leitor.itensDaMedicao === 'function' ? leitor.itensDaMedicao(med.chave) : null;
    for (const g of (lig && Array.isArray(lig.grupos) ? lig.grupos : [])) {
      for (const alvo of g.itens || []) {
        for (const i of ativos) {
          if (vistos.has(i.id) || i.origem !== 'confirmado' || etapaDe.get(i.etapa).servico !== alvo.servico || (alvo.insumo && i.codigo !== alvo.insumo)) continue;
          vistos.add(i.id);
          naoMudam.push({ ...comum(i), quantidade: Number(i.quantidade) || 0, motivo: 'confirmado', texto: MOTIVOS.confirmado, confirmadoPor: i.confirmadoPor || '' });
        }
      }
    }
  }
  const emOrdem = (a, b) => a.ordem - b.ordem || a.etapaNome.localeCompare(b.etapaNome, 'pt-BR') || a.localNome.localeCompare(b.localNome, 'pt-BR')
    || a.descricao.localeCompare(b.descricao, 'pt-BR') || String(a.item).localeCompare(String(b.item));
  mudam.sort(emOrdem);
  naoMudam.sort(emOrdem);
  return {
    ok: true, mudam, naoMudam,
    semItemNoModelo: Array.isArray(r.semItemNoModelo) ? r.semItemNoModelo : [],
    semItemNaObra: Array.isArray(r.semItemNaObra) ? r.semItemNaObra : [],
    avisos: Array.isArray(r.avisos) ? r.avisos : [],
  };
}
