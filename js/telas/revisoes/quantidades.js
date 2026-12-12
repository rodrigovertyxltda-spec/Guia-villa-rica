// "Atualizar quantidades pela planta" (Marco 5): com a opção de planta escolhida, mostra antes → depois de cada item
// ESTIMADO ligado à planta (parede, piso, azulejo, pintura, portas e janelas). Quantidade e unidade para todos; R$ e
// o impacto total só para quem vê preços (critério 4). "Aplicar como ajuste" grava UMA revisão de ajuste do autor
// (sem número, valendo na hora), a mesma regra do ajuste à mão, com a origem "pela planta do app". Nada é gravado
// sem o toque. Item confirmado nunca muda; item sem ligação clara fica como está, na lista "não mudou".
// Aplicar: titular, consultor e construtor (porta: podeFazer('ajustarQuantidade')).

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import * as tempo from '../../tempo.js';
import { ajusteManualDeVarios } from '../../nucleo/revisoes.js';
import {
  quantidadesPelaPlanta, quantidadesPeloLevantamento, gruposDaProposta, mudancasDaProposta, ESCOLHA_PRIMEIRO, ORIGEM_DA_PLANTA, TEXTO_DA_ORIGEM, MOTIVOS,
} from '../../nucleo/planta-quantidades.js';
import { textoDaArea, metros } from '../../nucleo/planta.js';
import { orcamentoDaObra, valorDoItem } from '../../nucleo/orcamento.js';
import { vale, itemAtivo } from '../../nucleo/modelo.js';
import { html, botao, cartao, lista, secao, nota, linhaValor, aviso, confirmar, dinheiro, dataCurta, etiqueta } from '../../ui.js';
import { seloDePreco } from '../obra/comum.js';
import { rotaDaPlanta } from '../obra/planta.js';
import { plantaDaObra } from './estudo.js';
import { rotaDaObra, rotaDaRevisao, medida, comSinal, textoMudo, autorDe } from './comum.js';

/** O fim do endereço da tela: obra-<id>-quantidades-pela-planta. */
export const SUFIXO_DA_ROTA = 'quantidades-pela-planta';

export function rotaDasQuantidades(obraId) {
  return rotaDaObra(obraId, SUFIXO_DA_ROTA);
}

const QUANTIDADE_MAXIMA = 10_000_000;

/**
 * Lê tudo o que a proposta pede e monta a proposta.
 * @returns {Promise<{planta: object, proposta: object|null, itens: object[], contexto: object|null}>}
 */
async function lerProposta(obra, { comPreco }) {
  const [planta, itens, etapas, composicoes, contexto] = await Promise.all([
    plantaDaObra(obra),
    dados.listar('itens', { obra: obra.id }),
    dados.listar('etapas', { obra: obra.id }),
    bases.composicoes(),
    comPreco ? bases.contextoDaObra(obra) : Promise.resolve(null),
  ]);
  const validos = itens.filter(vale);
  if (planta.situacao !== 'ok') return { planta, proposta: null, itens: validos, contexto };
  const proposta = quantidadesPelaPlanta({
    opcao: planta.opcao, itens: validos, etapas: etapas.filter(vale), locais: planta.locais.filter(vale), modelo: planta.modelo, composicoes,
  });
  return { planta, proposta, itens: validos, contexto };
}

/**
 * Grava a proposta como UM ajuste do autor. Confere a porta, refaz a proposta com o que está no banco agora (o que
 * a tela mostrou tem de ser o que vale) e grava a revisão e os itens numa transação só, se nenhum item mudou no meio.
 * @param {{obra: object, conferir?: Array<{item: string, quantidade: number}>}} pedido conferir: o que a tela mostrou
 * @returns {Promise<{ok: true, revisao: object, quantos: number} | {ok: false, texto: string, recalcular?: boolean}>}
 */
export async function aplicarPelaPlanta({ obra, conferir = null }) {
  const pode = await permissoes.podeFazer('ajustarQuantidade', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode ajustar quantidades nesta obra.' };
  const [lido, quem, contexto] = await Promise.all([lerProposta(obra, { comPreco: false }), sessao.atuante(obra), bases.contextoDaObra(obra)]);
  if (lido.planta.situacao === 'sem-opcao' || lido.planta.situacao === 'sem-planta') return { ok: false, texto: ESCOLHA_PRIMEIRO };
  if (lido.planta.situacao === 'mudaram') return { ok: false, texto: 'As medidas da obra mudaram depois da escolha. Escolha a opção de novo na planta.' };
  const mudancas = mudancasDaProposta(lido.proposta);
  if (!mudancas.length) return { ok: false, texto: 'A planta não muda nenhuma quantidade agora.' };
  if (mudancas.some((m) => !(m.quantidade >= 0 && m.quantidade <= QUANTIDADE_MAXIMA))) return { ok: false, texto: 'Uma quantidade ficou fora do normal. Confira a planta.' };
  if (Array.isArray(conferir)) {
    const igual = conferir.length === mudancas.length && conferir.every((c, i) => c.item === mudancas[i].item && Number(c.quantidade) === mudancas[i].quantidade);
    if (!igual) return { ok: false, recalcular: true, texto: 'A lista mudou enquanto você olhava. A conta foi refeita: confira e toque de novo.' };
  }
  return gravarAjuste({
    obra, itens: lido.itens, mudancas, quem, contexto, origem: ORIGEM_DA_PLANTA, textoDaOrigem: TEXTO_DA_ORIGEM,
    planta: { opcao: lido.planta.opcao.id, assinatura: lido.planta.opcao.assinatura || '', nome: lido.planta.opcao.nome || '' },
  });
}

/** A origem gravada no ajuste feito pelo levantamento da planta anexada (js/telas/levantamento.js). */
export const ORIGEM_DO_LEVANTAMENTO = 'levantamento';
const TEXTO_DO_LEVANTAMENTO = 'pelo levantamento da planta anexada';

/**
 * A proposta do levantamento para uma obra: as mesmas regras do "Atualizar quantidades pela planta" (item
 * confirmado nunca muda; só item estimado ligado à planta). Nada é gravado.
 * @param {object} obra
 * @param {object} medidas levantamento.medidasDoLevantamento
 * @returns {Promise<{proposta: object, itens: object[], contexto: object}>}
 */
export async function propostaDoLevantamento(obra, medidas) {
  const [itens, etapas, locais, composicoes, modelo, contexto] = await Promise.all([
    dados.listar('itens', { obra: obra.id }),
    dados.listar('etapas', { obra: obra.id }),
    dados.listar('locais', { obra: obra.id }),
    bases.composicoes(),
    obra.tipo && obra.tipo !== 'livre' ? bases.modelo(obra.tipo).catch(() => null) : Promise.resolve(null),
    bases.contextoDaObra(obra),
  ]);
  const validos = itens.filter(vale);
  const proposta = quantidadesPeloLevantamento({
    medidas, itens: validos, etapas: etapas.filter(vale), locais: locais.filter(vale), modelo, composicoes, livre: !modelo,
  });
  return { proposta, itens: validos, contexto };
}

/**
 * Aplica o levantamento na obra como UM ajuste (a mesma gravação do "Aplicar como ajuste" pela planta). A planta
 * anexada (Blob) fica guardada no arquivo da revisão do ajuste.
 * @param {{obra: object, medidas: object, arquivo?: Blob|null, conferir?: Array<{item: string, quantidade: number}>}} pedido
 */
export async function aplicarPeloLevantamento({ obra, medidas, arquivo = null, conferir = null }) {
  const pode = await permissoes.podeFazer('ajustarQuantidade', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode ajustar quantidades nesta obra.' };
  const [lido, quem] = await Promise.all([propostaDoLevantamento(obra, medidas), sessao.atuante(obra)]);
  if (!lido.proposta.ok) return { ok: false, texto: lido.proposta.texto };
  const mudancas = mudancasDaProposta(lido.proposta);
  if (!mudancas.length) return { ok: false, texto: 'O levantamento não muda nenhuma quantidade desta obra.' };
  if (mudancas.some((m) => !(m.quantidade >= 0 && m.quantidade <= QUANTIDADE_MAXIMA))) return { ok: false, texto: 'Uma quantidade ficou fora do normal. Confira as medidas.' };
  if (Array.isArray(conferir)) {
    const igual = conferir.length === mudancas.length && conferir.every((c, i) => c.item === mudancas[i].item && Number(c.quantidade) === mudancas[i].quantidade);
    if (!igual) return { ok: false, recalcular: true, texto: 'A lista mudou enquanto você olhava. A conta foi refeita: confira e toque de novo.' };
  }
  let arquivoId = null;
  if (arquivo instanceof Blob && arquivo.size > 0) arquivoId = await dados.gravarArquivo(arquivo, { nome: String(arquivo.name || 'planta') });
  const r = await gravarAjuste({
    obra, itens: lido.itens, mudancas, quem, contexto: lido.contexto, origem: ORIGEM_DO_LEVANTAMENTO, textoDaOrigem: TEXTO_DO_LEVANTAMENTO, arquivo: arquivoId,
  });
  if (!r.ok && arquivoId) await dados.apagarArquivo(arquivoId);
  return r;
}

/**
 * Grava as mudanças como UM ajuste do autor (revisão sem número, valendo na hora), numa transação só, se nenhum item
 * mudou no meio. arquivo: o id do arquivo da planta anexada (levantamento), guardado na revisão do ajuste.
 */
async function gravarAjuste({ obra, itens, mudancas, quem, contexto, origem, textoDaOrigem, planta = null, arquivo = null }) {
  let feito;
  try {
    feito = ajusteManualDeVarios({
      itens,
      mudancas,
      autor: autorDe(quem),
      autorNome: quem?.nome || 'Sem nome',
      origem,
      ...(planta ? { planta } : {}),
      novoId: dados.novoId,
      agora: tempo.agora(),
    }, contexto);
  } catch (erro) {
    return { ok: false, recalcular: true, texto: erro && /confirmado/.test(erro.message) ? 'Item confirmado só muda por nova revisão de profissional.' : 'A lista mudou. A conta foi refeita: confira e toque de novo.' };
  }
  if (arquivo) feito.revisao = { ...feito.revisao, arquivo };
  const antes = new Map(itens.map((i) => [i.id, Number(i.quantidade)]));
  const mudados = new Map(feito.itens.filter((i) => mudancas.some((m) => m.item === i.id)).map((i) => [i.id, i]));
  const pares = [{ colecao: 'revisoes', doc: feito.revisao }];
  for (const [id, novo] of mudados) {
    // Só os campos do ajuste mudam: o resto do item fica como está no banco agora.
    const campos = { quantidade: novo.quantidade, origem: novo.origem, confirmadoPor: novo.confirmadoPor };
    if (novo.origemNaR00 !== undefined) campos.origemNaR00 = novo.origemNaR00;
    pares.push({ colecao: 'itens', doc: { id }, mudar: (atual) => (vale(atual) ? { ...atual, ...campos } : null) });
  }
  const r = await dados.gravarSeConferir(
    { colecao: 'itens', onde: { obra: obra.id } },
    (docs) => [...mudados.keys()].every((id) => {
      const atual = docs.find((d) => d.id === id);
      return Boolean(atual) && itemAtivo(atual) && atual.origem === 'estimado' && Number(atual.quantidade) === antes.get(id);
    }),
    pares,
  );
  if (!r.gravou) return { ok: false, recalcular: true, texto: 'A lista mudou enquanto você olhava. A conta foi refeita: confira e toque de novo.' };
  await sessao.registrar(obra.id, `ajustou ${mudancas.length} ${mudancas.length === 1 ? 'quantidade' : 'quantidades'} ${textoDaOrigem}`, `revisoes/${feito.revisao.id}`);
  return { ok: true, revisao: r.docs[0], quantos: mudancas.length };
}

// ───────────────────────── a tela ─────────────────────────

function lista2(valores, fazer) {
  return valores.map(fazer).join(', ');
}

/** "piso pela planta: 11,8 m²", "6 portas pela planta: 1 de 0,90 × 2,10…" */
export function textoDaBase(base, medidas) {
  if (!base) return '';
  if (base.medida === 'portas' || base.medida === 'janelas') {
    const nome = base.medida === 'portas' ? ['porta', 'portas'] : ['janela', 'janelas'];
    const tamanhos = (base.tamanhos || []).length ? `: ${lista2(base.tamanhos, (t) => `${t.quantidade} de ${metros(t.largura)} × ${metros(t.altura)}`)}` : '';
    return `${base.valor} ${base.valor === 1 ? nome[0] : nome[1]} pela planta${tamanhos}`;
  }
  const area = textoDaArea(base.valor);
  if (base.medida === 'alvenaria') return `parede pela planta: ${area} (paredes × pé-direito de ${metros(medidas.peDireito)}, menos portas, vãos e janelas)`;
  if (base.medida === 'fora') return `parede de fora pela planta: ${area}`;
  if (base.medida === 'parede') return `parede do cômodo pela planta: ${area}`;
  if (base.medida === 'piso') return `piso pela planta: ${area}`;
  if (base.medida === 'revestimento') return `azulejo pela planta: ${area}`;
  if (base.medida === 'pintura') return `pintura pela planta: ${area} (parede menos azulejo)`;
  return '';
}

export function linhaDoItem(l, o) {
  let lado = '';
  let selos = '';
  if (o.vePrecos) {
    const item = o.mapa.get(l.item);
    const antes = valorDoItem(item, o.contexto).valor;
    const depois = valorDoItem({ ...item, quantidade: l.para }, o.contexto).valor;
    if (antes === null || depois === null) selos = etiqueta('sem preço de referência');
    else lado = html`<span class="dinheiro">${comSinal(depois - antes)}</span>`;
  }
  return {
    titulo: l.descricao || 'Item',
    sub: html`<span data-de-para="${l.item}">${medida(l.de, l.unidade)} → ${medida(l.para, l.unidade)}</span>`,
    lado,
    selos,
    dados: { item: l.item },
  };
}

export function blocoDoNaoMudou(naoMudam) {
  if (!naoMudam.length) return '';
  const porMotivo = new Map();
  for (const l of naoMudam) {
    if (!porMotivo.has(l.motivo)) porMotivo.set(l.motivo, []);
    porMotivo.get(l.motivo).push(l);
  }
  const partes = [];
  // Os confirmados aparecem um a um (quem confirmou e a quantidade que fica).
  const confirmados = porMotivo.get('confirmado') || [];
  if (confirmados.length) {
    partes.push(html`<div data-nao-mudou="confirmado"><p class="rotulo">Confirmados</p>${lista(confirmados.map((l) => ({
      titulo: l.descricao || 'Item',
      sub: `fica ${medida(l.quantidade, l.unidade)}${l.localNome ? ` · ${l.localNome}` : ''}${l.confirmadoPor ? ` · confirmado por ${l.confirmadoPor}` : ''}`,
      selos: etiqueta('não muda'),
    })))}${textoMudo(MOTIVOS.confirmado)}</div>`);
  }
  // O resto vai por etapa, com quantos itens.
  for (const motivo of ['igual', 'fora-do-desenho', 'conta-diferente', 'sem-ligacao']) {
    const linhas = porMotivo.get(motivo) || [];
    if (!linhas.length) continue;
    const porEtapa = new Map();
    for (const l of linhas) {
      const nome = [l.etapaNome || 'Sem etapa', l.localNome].filter(Boolean).join(' · ');
      porEtapa.set(nome, (porEtapa.get(nome) || 0) + 1);
    }
    partes.push(html`<div data-nao-mudou="${motivo}"><p class="rotulo">${MOTIVOS[motivo]}</p>${lista([...porEtapa.entries()].map(([nome, n]) => ({
      titulo: nome,
      sub: `${n} ${n === 1 ? 'item fica' : 'itens ficam'} como ${n === 1 ? 'está' : 'estão'}`,
    })))}</div>`);
  }
  return html`<details class="recolhe" data-nao-mudou-lista="${naoMudam.length}">
    <summary>Não mudou (${naoMudam.length} ${naoMudam.length === 1 ? 'item' : 'itens'})</summary>
    <div class="recolhe-corpo pilha-p">${partes}</div>
  </details>`;
}

export async function renderQuantidadesPelaPlanta(ctx, obraId) {
  ctx.observar(['itens', 'etapas', 'locais', 'obras', 'revisoes']);
  const { obra } = ctx;
  if (!obra) return;
  const vePrecos = ctx.pode('verPrecos');
  const podeAplicar = ctx.pode('ajustarQuantidade');
  const voltar = botao({ rotulo: 'Voltar para as revisões', href: `#${rotaDaObra(obraId, 'revisoes')}`, tipo: 'texto', icone: 'voltar' });
  const { planta, proposta, itens, contexto } = await lerProposta(obra, { comPreco: vePrecos });
  const topo = html`<header class="revisoes-topo"><h2>Atualizar quantidades pela planta</h2>
    ${planta.opcao ? html`<p class="mudo">Opção ${planta.opcao.id}${planta.opcao.nome ? ` · ${planta.opcao.nome}` : ''}${planta.escolhidaEm ? ` · escolhida em ${dataCurta(planta.escolhidaEm)}` : ''}</p>` : ''}
  </header>`;

  if (planta.situacao !== 'ok') {
    const texto = {
      'sem-planta': 'Este tipo de obra não tem planta de cômodos: as quantidades ficam como estão.',
      'sem-opcao': ESCOLHA_PRIMEIRO,
      mudaram: 'As medidas da obra mudaram depois da escolha. Escolha a opção de novo na planta.',
    }[planta.situacao];
    ctx.mostrar(html`<div class="pilha revisoes" data-quantidades-pela-planta="${planta.situacao}">
      ${topo}
      <div data-sem-opcao>${nota({ tipo: planta.situacao === 'mudaram' ? 'alerta' : 'info', texto })}</div>
      ${planta.situacao !== 'sem-planta' ? html`<div class="acoes">${botao({ rotulo: 'Abrir a planta', href: `#${rotaDaPlanta(obraId)}`, icone: 'compasso', largo: true })}</div>` : ''}
      ${voltar}
    </div>`);
    return;
  }

  const mapa = new Map(itens.map((i) => [i.id, i]));
  const { mudam, naoMudam, medidas, semLocal } = proposta;
  const o = { vePrecos, mapa, contexto };
  let total = '';
  if (vePrecos && mudam.length) {
    const depois = itens.map((i) => {
      const m = mudam.find((x) => x.item === i.id);
      return m ? { ...i, quantidade: m.para } : i;
    });
    const antesTotal = orcamentoDaObra(itens, contexto).total;
    const depoisTotal = orcamentoDaObra(depois, contexto).total;
    total = html`<div data-impacto-da-planta>${cartao({
      destaque: true,
      titulo: 'Impacto no orçamento',
      selos: seloDePreco(obra) || undefined,
      conteudo: html`<p class="numero-grande dinheiro" data-impacto="${depoisTotal - antesTotal}">${comSinal(depoisTotal - antesTotal)}</p>
        ${linhaValor('Hoje', dinheiro(antesTotal))}
        ${linhaValor('Se aplicar', dinheiro(depoisTotal))}`,
    })}</div>`;
  }

  const grupos = gruposDaProposta(mudam).map((g) => html`<div class="revisoes-grupo-planta" data-grupo="${g.chave}">
    <p class="rotulo">${[g.etapaNome, g.localNome].filter(Boolean).join(' · ')}</p>
    <p class="mudo pequeno">${textoDaBase(g.base, medidas)}</p>
    ${lista(g.linhas.map((l) => linhaDoItem(l, o)))}
  </div>`);

  const resumoDasMedidas = html`<div data-medidas-da-planta>${cartao({
    titulo: 'Medidas da planta',
    conteudo: html`${linhaValor('Parede (paredes × pé-direito, sem aberturas)', textoDaArea(medidas.alvenariaM2))}
      ${linhaValor('Parede de dentro (as duas faces)', textoDaArea(medidas.paredeDentroM2))}
      ${linhaValor('Parede de fora', textoDaArea(medidas.foraM2))}
      ${linhaValor('Portas', String(medidas.portas))}
      ${linhaValor('Janelas', String(medidas.janelas))}
      ${semLocal.length ? textoMudo(`Só a planta tem (sem item no orçamento): ${semLocal.map((s) => `${s.nome} ${textoDaArea(s.pisoM2)}`).join(', ')}.`) : ''}`,
  })}</div>`;

  ctx.mostrar(html`<div class="pilha revisoes" data-quantidades-pela-planta="ok" data-mudam="${mudam.length}">
    ${topo}
    ${nota({ tipo: 'info', texto: podeAplicar
    ? 'Nada muda até você tocar em "Aplicar como ajuste". Item confirmado pelo profissional não muda.'
    : 'Só quem ajusta quantidades nesta obra aplica estas mudanças. Item confirmado pelo profissional não muda.' })}
    ${resumoDasMedidas}
    ${secao(`Muda (${mudam.length} ${mudam.length === 1 ? 'item' : 'itens'})`, html`<div class="pilha-p" data-muda="${mudam.length}">
      ${mudam.length ? grupos : html`<p class="mudo">A planta não muda nenhuma quantidade agora.</p>`}
    </div>`, vePrecos ? seloDePreco(obra) || undefined : undefined)}
    ${total}
    ${blocoDoNaoMudou(naoMudam)}
    ${podeAplicar && mudam.length ? html`<div class="acoes">${botao({ rotulo: 'Aplicar como ajuste', acao: 'aplicar-planta', icone: 'certo', largo: true })}</div>
      ${textoMudo('Vira um ajuste no histórico das revisões, sem número, valendo na hora, com a origem "pela planta do app".')}` : ''}
    ${voltar}
  </div>`);

  const mostradas = mudancasDaProposta(proposta);
  ctx.acoes({
    'aplicar-planta': async () => {
      const sim = await confirmar({
        titulo: 'Aplicar como ajuste?',
        texto: `${mudam.length} ${mudam.length === 1 ? 'quantidade muda' : 'quantidades mudam'} na hora, num ajuste só, ${TEXTO_DA_ORIGEM}.`,
        sim: 'Aplicar',
      });
      if (!sim) return;
      const r = await aplicarPelaPlanta({ obra, conferir: mostradas });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        if (r.recalcular) ctx.atualizar();
        return;
      }
      aviso(`Ajuste gravado: ${r.quantos} ${r.quantos === 1 ? 'quantidade mudou' : 'quantidades mudaram'}.`, { tipo: 'ok' });
      const destino = rotaDaRevisao(obraId, r.revisao.id);
      if (destino) ctx.ir(destino);
      else ctx.atualizar();
    },
  });
}

/**
 * Cartão de entrada para a lista de revisões: leva à tela "Atualizar quantidades pela planta".
 * @param {{obraId: string}} o
 */
export function cartaoDasQuantidades({ obraId }) {
  return html`<div data-entrada-quantidades>${cartao({
    titulo: 'Quantidades pela planta',
    conteudo: html`${textoMudo('Com a opção de planta escolhida, o app refaz parede, piso, azulejo, pintura, portas e janelas dos itens estimados. Você vê antes e depois e decide.')}
      <div class="acoes">${botao({ rotulo: 'Atualizar quantidades pela planta', href: `#${rotaDasQuantidades(obraId)}`, icone: 'plantaComRegua', tipo: 'secundario', largo: true, dados: { ir: 'quantidades-pela-planta' } })}</div>`,
  })}</div>`;
}
