// Orçamento da obra: o total, a faixa de custo, estimado × confirmado, por etapa e por local,
// e as revisões aprovadas (a R00 do app, as de profissional e os ajustes à mão).
// Só para quem pode ver preços: para os outros a tela não monta nenhum valor (nem no HTML).

import { orcamentoDaObra } from '../../nucleo/orcamento.js';
import { orcamentoComReferencia, TEXTOS_DO_ORCAMENTO, lojaPertoDoTotal } from '../../nucleo/orcamento-referencia.js';
import { ufValida } from '../../nucleo/precos-oficiais.js';
import { somar, arredondar } from '../../nucleo/dinheiro.js';
import * as precos from '../../servicos/precos.js';
import { escolhasGuardadas } from '../../obras.js';
import * as bases from '../../bases.js';
import { blocoDoTipo } from '../../nucleo/detalhes.js';
import { nomeDaRevisao } from '../../nucleo/revisoes.js';
import { rotulo, SELO_REFERENCIA } from '../../nucleo/modelo.js';
import {
  html, botao, cartao, lista, secao, abas, progresso, nota, selo, dinheiro, data, mes, comoFunciona, icone,
} from '../../ui.js';
import {
  lerDaObra, gruposPorLocal, nomeCurtoDaEtapa, seloDePreco, semPermissaoDeValores, definirFiltrosDaLista, rotaDaObra,
} from './comum.js';
import { ladoComDuvida } from '../duvida.js';
import { parteLigada } from '../../instalacao.js';
import { blocoDoOrcamento, cotacoesAnexadas, ajusteLigado, ligarAjuste } from '../compras/anexada.js';
import { linkDosTermos } from '../termos.js';
import { emEstimativa } from '../../nucleo/fase.js';

const abaPorObra = new Map();

function sinal(centavos) {
  if (!centavos) return dinheiro(0);
  return centavos > 0 ? `+ ${dinheiro(centavos)}` : `− ${dinheiro(Math.abs(centavos))}`;
}

/** "40% confirmado" (o resto é estimado: o cartão de cima diz). */
function partes(o) {
  return `${o.percentualConfirmado}% confirmado`;
}

/**
 * Os avisos e o que ficou com preço aproximado ou sem preço de referência pelas escolhas do "Detalhar a obra" guardadas
 * na obra (detalhes.escolhasDaObra). Só nesta tela, que só monta para quem pode ver preços. Texto do banco, como texto.
 */
function linhasDasEscolhas(escolhas) {
  const linhas = escolhas?.linhas || [];
  if (!linhas.length) return '';
  return html`<div class="pilha-p" data-escolhas-da-obra>
    <p class="mudo pequeno">Das escolhas do "Detalhar a obra" · ${escolhas.aviso || 'exemplo, a revisar por engenheiro'}</p>
    ${linhas.map((l) => html`<div data-linha-da-escolha="${l.tipo}">${nota({ tipo: l.tipo === 'aviso' ? 'alerta' : 'info', texto: l.texto })}</div>`)}
  </div>`;
}

/**
 * Os dois preços (docs/precos-oficiais.md, "Como ligar no orçamento"), na aba Orçamento, dentro do "Como foi
 * calculado": "Referência do seu estado, <mês>" com o valor das etapas que têm referência, e "Preço de loja da obra
 * inteira" (com o material e a mão de obra dele, que somam esse preço), com as frases que dizem de onde vem o número e
 * o que ele não conta.
 * @param {ReturnType<typeof orcamentoComReferencia>} ref
 * @param {{uf?: string, seloExemplo?: unknown, partesDaLoja?: {material: number, maoDeObra: number}|null}} [o] uf: a da
 *   obra (com estado e sem etapa com referência, só a frase); partesDaLoja: o material e a mão de obra do preço de loja
 */
export function blocoDosDoisPrecos(ref, { uf, seloExemplo = '', partesDaLoja = null } = {}) {
  const comReferencia = ref.etapasComReferencia > 0;
  const partes = partesDaLoja ? html`<p class="mudo pequeno" data-partes-da-loja>Material ${dinheiro(partesDaLoja.material)} + mão de obra ${dinheiro(partesDaLoja.maoDeObra)}</p>` : '';
  return html`${comReferencia ? html`<div class="par-de-valores" data-dois-precos>
      <div data-preco-referencia><p class="mudo">${TEXTOS_DO_ORCAMENTO.rotuloReferencia}, ${mes(ref.mes)}</p><p class="forte dinheiro">${dinheiro(ref.daReferencia)}</p><p class="mudo pequeno">${ref.etapasComReferencia} de ${Object.keys(ref.porEtapa).length} etapas</p></div>
      <div data-preco-loja><p class="mudo">${TEXTOS_DO_ORCAMENTO.rotuloLoja}</p><p class="forte dinheiro">${dinheiro(ref.lojaDaObraInteira)}</p>${partes}${seloExemplo}</div>
    </div>` : ''}
    ${comReferencia || ufValida(uf) ? html`<div data-explicacao-da-referencia>${ref.explicacao.frases.map((f) => html`<p class="mudo pequeno">${f}</p>`)}</div>` : ''}`;
}

/**
 * O "Como foi calculado" da aba Orçamento (reconferência da etapa B, achado 10: a aba mostrava vários totais e as
 * frases técnicas à vista): recolhido, com os dois preços e as frases da referência (encargos, serviço parecido, ordem
 * de grandeza). Sem estado na obra e sem etapa com referência, nada.
 * @param {ReturnType<typeof orcamentoComReferencia>} ref
 * @param {{uf?: string, seloExemplo?: unknown, partesDaLoja?: {material: number, maoDeObra: number}|null}} [o]
 */
export function comoFoiCalculado(ref, o = {}) {
  if (!(ref.etapasComReferencia > 0) && !ufValida(o.uf)) return '';
  return html`<details class="como-funciona como-foi-calculado" data-como-foi-calculado><summary>${icone('info')}<span>${TEXTOS_DO_ORCAMENTO.comoFoiCalculado}</span></summary><div class="como-funciona-corpo pilha-p">${blocoDosDoisPrecos(ref, o)}</div></details>`;
}

/**
 * A folga para imprevistos (pesquisa com usuários, rodada 2: "ninguém me avisou dos imprevistos"). Só texto: a conta do
 * orçamento não muda.
 */
export const TEXTO_DA_FOLGA = 'Guarde uns 10% a mais para imprevistos e frete.';

/**
 * A linha única que compara o total (com a referência do estado) com o preço de loja da obra inteira, no Resumo e na
 * aba Orçamento: "Só pelo preço de loja de exemplo, a obra inteira daria R$ X, N% a menos." Sem a referência no total
 * (o total já é o preço de loja), ''. Só explica: não diz qual é melhor.
 * @param {ReturnType<typeof orcamentoComReferencia>} ref
 * @param {{exemplo?: boolean}} [o] exemplo: o preço de loja é o de exemplo
 */
export function linhaDaComparacaoDaLoja(ref, { exemplo = true } = {}) {
  const perto = ref.etapasComReferencia > 0 && ref.referenciaNoTotal ? lojaPertoDoTotal(ref.total, ref.lojaDaObraInteira) : null;
  if (!perto) return '';
  const daLoja = exemplo ? 'preço de loja de exemplo' : 'preço de loja';
  const linha = perto.direcao === 'igual'
    ? `Só pelo ${daLoja}, a obra inteira daria quase o mesmo: ${dinheiro(perto.loja)}.`
    : `Só pelo ${daLoja}, a obra inteira daria ${dinheiro(perto.loja)}, ${perto.percentual}% a ${perto.direcao}.`;
  return html`<p class="mudo" data-comparacao-da-loja>${linha}</p>`;
}

/**
 * O Resumo da obra, curto (achado da conferência da etapa B: três totais, "9% abaixo" e seis frases técnicas): o total
 * grande fica sozinho com a faixa; aqui vai uma linha só que compara com o preço de loja da obra inteira, a fonte (o
 * estado, o mês e "a conferir na fonte oficial") e uma frase. O detalhe dos dois preços fica na aba Orçamento.
 * @param {ReturnType<typeof orcamentoComReferencia>} ref
 * @param {{uf?: string, exemplo?: boolean}} [o] exemplo: o preço de loja é o de exemplo
 */
export function blocoDaReferenciaNoResumo(ref, { uf, exemplo = true, explicacao = true } = {}) {
  const comReferencia = ref.etapasComReferencia > 0;
  if (!comReferencia && !ufValida(uf)) return '';
  return html`${linhaDaComparacaoDaLoja(ref, { exemplo })}${explicacao ? explicacaoDaReferencia(ref, { uf }) : ''}`;
}

/** As frases curtas da fonte (no Resumo, dentro do "Saiba mais"; revisão 3, achado 10). */
export function explicacaoDaReferencia(ref, { uf } = {}) {
  if (!ref || (!(ref.etapasComReferencia > 0) && !ufValida(uf))) return '';
  const frases = Array.isArray(ref.explicacao.curtas) ? ref.explicacao.curtas : ref.explicacao.frases.slice(0, 1);
  return html`<div data-explicacao-da-referencia>${frases.map((f) => html`<p class="mudo pequeno">${f}</p>`)}</div>`;
}

/**
 * De onde vem a faixa de custo, ao lado de "Faixa de custo" (achado da conferência da etapa B: com a referência no
 * total, a faixa dizia só "preço de exemplo"): "referência do estado + preço de loja de exemplo"; sem ela, o selo de
 * sempre.
 * @param {ReturnType<typeof orcamentoComReferencia>|null} ref
 * @param {unknown} seloExemplo o selo "preço de exemplo" (ou '' quando o preço não é de exemplo)
 */
export function origemDaFaixa(ref, seloExemplo) {
  if (!ref || !ref.referenciaNoTotal) return seloExemplo;
  const texto = seloExemplo ? TEXTOS_DO_ORCAMENTO.origemDaFaixa : TEXTOS_DO_ORCAMENTO.origemDaFaixa.replace(' de exemplo', '');
  return html`<span class="mudo pequeno faixa-de-custo-origem" data-origem-da-faixa>${texto}</span>`;
}

/**
 * De onde vem o total ("Orçamento da obra") e o "orçado" do alto do Resumo (reconferência da etapa B: com a referência
 * no total, diziam "Tabela de novembro de 2026 · preço de exemplo"). Com a referência no total: o subtítulo
 * "Referência do estado de <mês> + preço de loja de exemplo de <mês>" e, no lugar do selo, o texto da faixa
 * ("referência do estado + preço de loja de exemplo"); sem ela (sem estado, ou no padrão que segue o preço de loja),
 * "Tabela de <mês>" e o selo de sempre.
 * @param {ReturnType<typeof orcamentoComReferencia>|null} ref
 * @param {{mesDaLoja: string|null, seloExemplo: unknown}} o seloExemplo: o selo "preço de exemplo" ou ''
 * @returns {{sub: unknown, selo: unknown, origem: unknown, texto: string}} origem: o que vai ao lado do "orçado";
 *   texto: a origem em texto ('' sem a referência no total)
 */
export function origemDoTotal(ref, { mesDaLoja, seloExemplo }) {
  if (!ref || !ref.referenciaNoTotal) {
    return { sub: mesDaLoja ? `Tabela de ${mes(mesDaLoja)}` : 'Sem tabela de preços', selo: seloExemplo, origem: seloExemplo, texto: '' };
  }
  const daLoja = seloExemplo ? 'preço de loja de exemplo' : 'preço de loja';
  const texto = seloExemplo ? TEXTOS_DO_ORCAMENTO.origemDaFaixa : TEXTOS_DO_ORCAMENTO.origemDaFaixa.replace(' de exemplo', '');
  return {
    sub: html`<span data-origem-do-total>Referência do estado${ref.mes ? ` de ${mes(ref.mes)}` : ''} + ${daLoja}${mesDaLoja ? ` de ${mes(mesDaLoja)}` : ''}</span>`,
    selo: '',
    origem: html` <span class="mudo pequeno" data-origem-do-orcado>(${texto})</span>`,
    texto,
  };
}

/** Os textos da tela quando a obra ainda é estimativa (a tela se chama como o item que a abre). */
export const TEXTOS_DO_CUSTO_POR_ETAPA = Object.freeze({ titulo: 'Custo por etapa' });

export async function renderOrcamento(ctx, obraId) {
  if (!ctx.pode('verPrecos')) {
    ctx.mostrar(semPermissaoDeValores(obraId));
    return;
  }
  ctx.observar(['itens', 'etapas', 'locais', 'revisoes', 'obras', 'cotacoesAnexadas']);
  const { obra } = ctx;
  const [lido, escolhas, banco, anexadas] = await Promise.all([lerDaObra(obra, { revisoes: true }), escolhasGuardadas(obra), bases.detalhesOuNada(), cotacoesAnexadas(obraId)]);
  // "Detalhar a obra" (js/telas/detalhar.js): para quem mexe no orçamento, na obra aberta, quando o tipo tem perguntas.
  const podeDetalhar = obra.situacao !== 'fechada' && ['ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'].some((a) => ctx.pode(a))
    && Boolean(blocoDoTipo(banco, obra.parametros?.tipo ?? obra.tipo));
  const { etapas, locais, itens, ativos, contexto, mapaDeEtapas, mapaDeLocais, revisoes } = lido;
  // Os dois preços (docs/precos-oficiais.md, "Como ligar no orçamento"): em cada etapa, a referência pública do
  // estado da obra (obra.uf) quando há e o padrão da obra a usa no total; senão, o preço de hoje. O preço de loja da
  // obra inteira fica ao lado. O Resumo da obra (obras.resumoDaObra) faz a mesma conta: o mesmo total nas duas telas.
  // A faixa com as escolhas do "Detalhar a obra" guardadas na obra: a mesma da calculadora e da conversa.
  const refs = await precos.referenciasDaUF(obra.uf);
  if (refs.atualizando) {
    refs.atualizando.then((r) => { if (r.ok && location.hash === `#${rotaDaObra(obraId, 'orcamento')}`) ctx.atualizar(); });
  }
  const ref = orcamentoComReferencia(itens, contexto, etapas, obra.uf, {
    tabelas: refs.tabelas, dePara: refs.dePara, padrao: obra.padrao, faixas: escolhas?.faixas,
  });
  const o = ref.orcamento;
  const seloExemplo = seloDePreco(obra);
  const semNenhumPreco = o.total === 0 && o.semPreco > 0;
  const valor = (centavos) => (semNenhumPreco ? 'sem preço de referência' : dinheiro(centavos));
  const doPacote = obra.pacote === true;
  // Na estimativa a obra ainda não começou (js/nucleo/fase.js): a tela é o "Custo por etapa" da estimativa. A lista
  // por etapa vem primeiro (é o que o nome promete), sem o "confirmado" (nada foi comprado nem medido ainda) e sem a
  // aba das revisões; comprar e o orçado × realizado (planilha) ficam para depois.
  const estimativa = emEstimativa(obra);
  if (estimativa) ctx.titulo(TEXTOS_DO_CUSTO_POR_ETAPA.titulo);
  const abaGuardada = abaPorObra.get(obraId) || 'etapa';
  const aba = estimativa && abaGuardada === 'revisoes' ? 'etapa' : abaGuardada;

  const doTotal = origemDoTotal(ref, { mesDaLoja: o.mes, seloExemplo });
  // Com a referência do estado no total (reconferência da etapa B, achados 10 e 18): um total só (o mesmo do Resumo),
  // uma linha que compara com o preço de loja e o resto em "Como foi calculado", recolhido. O material e a mão de obra
  // são do preço de loja e não somam o total: ficam lá dentro, ao lado do preço de loja que eles somam. O selo do
  // cabeçalho e o do "Por etapa" dizem "referência do estado + exemplo".
  const noTotal = ref.referenciaNoTotal;
  ctx.seloDeExemplo?.(noTotal && seloExemplo ? TEXTOS_DO_ORCAMENTO.seloComReferencia : null);
  const total = cartao({
    destaque: true,
    titulo: 'Orçamento da obra',
    icone: 'calculadora',
    sub: doTotal.sub,
    selos: doTotal.selo,
    conteudo: html`
      <p class="${semNenhumPreco ? 'forte' : 'numero-grande'}" data-orcamento-total>${valor(o.total)}</p>
      <div class="faixa-de-custo" data-faixa-do-orcamento>
        <p class="faixa-de-custo-topo"><span class="mudo">Faixa de custo</span>${origemDaFaixa(ref, seloExemplo)}</p>
        <p class="faixa-de-custo-valores">${semNenhumPreco ? html`<span class="mudo">sem preço de referência</span>` : html`<strong>${dinheiro(o.minimo)}</strong> <span class="mudo">a</span> <strong>${dinheiro(o.maximo)}</strong>`}</p>
      </div>
      ${linkDosTermos()}
      ${linhaDaComparacaoDaLoja(ref, { exemplo: Boolean(seloExemplo) })}
      ${semNenhumPreco ? '' : html`<p class="mudo pequeno" data-folga-do-orcamento>${TEXTO_DA_FOLGA}</p>`}
      ${estimativa ? '' : html`${progresso({ valor: o.percentualConfirmado, rotulo: 'Estimado × confirmado', detalhe: `${o.percentualConfirmado}% confirmado` })}
      <div class="par-de-valores" data-estimado-confirmado>
        <div data-parte-confirmada>${icone('certo', 'par-icone')}<p class="mudo">Confirmado</p><p class="forte dinheiro">${valor(o.confirmado)}</p>${selo('confirmado')}</div>
        <div data-parte-estimada>${icone('calculadora', 'par-icone')}<p class="mudo">Estimado</p><p class="forte dinheiro">${valor(o.estimado)}</p>${selo('estimado')}</div>
      </div>`}
      ${noTotal ? '' : html`<div class="par-de-valores" data-material-e-mao-de-obra>
        <div data-material>${icone('sacoDeCimento', 'par-icone')}<p class="mudo">Material</p><p class="forte dinheiro">${valor(o.material)}</p></div>
        <div data-mao-de-obra>${icone('colher', 'par-icone')}<p class="mudo">Mão de obra</p><p class="forte dinheiro">${valor(o.maoDeObra)}</p></div>
      </div>`}
      ${o.semPreco > 0 ? html`<div data-aviso-sem-preco>${nota({ tipo: 'alerta', texto: `${o.semPreco} ${o.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${o.semPreco === 1 ? 'ficou' : 'ficaram'} fora do total.` })}</div>` : ''}
      ${o.comPrecoInformado > 0 ? html`<p class="mudo pequeno">${o.comPrecoInformado} ${o.comPrecoInformado === 1 ? 'item tem' : 'itens têm'} preço informado por alguém da obra.</p>` : ''}
      ${linhasDasEscolhas(escolhas)}
      ${comoFoiCalculado(ref, { uf: obra.uf, seloExemplo, partesDaLoja: noTotal ? { material: o.material, maoDeObra: o.maoDeObra } : null })}`,
    rodape: doPacote ? '' : html`<p class="mudo">${SELO_REFERENCIA}</p>`,
  });
  // O selo do "Por etapa" e do "Por local": as linhas com referência usam a do estado, as outras o preço de exemplo.
  const seloDasPartes = noTotal && seloExemplo && aba !== 'revisoes' ? selo('exemplo', TEXTOS_DO_ORCAMENTO.seloComReferencia) : seloExemplo;

  // Por etapa e por local: o orçamento de cada parte, com o quanto dela está confirmado.
  const porEtapa = new Map();
  const porLocal = new Map();
  for (const item of ativos) {
    const etapa = mapaDeEtapas.get(item.etapa);
    const chaveEtapa = etapa ? etapa.id : '';
    const chaveLocal = item.local || (etapa ? etapa.local : '') || '';
    if (!porEtapa.has(chaveEtapa)) porEtapa.set(chaveEtapa, []);
    porEtapa.get(chaveEtapa).push(item);
    if (!porLocal.has(chaveLocal)) porLocal.set(chaveLocal, []);
    porLocal.get(chaveLocal).push(item);
  }
  // Valor de uma etapa com referência dentro de uma parte: o da etapa inteira; se os itens dela estão em mais de um
  // local, cada local fica com a sua parte (pela conta de loja dos itens), para a etapa não contar duas vezes.
  const daEtapaNaParte = (id, itensDaParte) => {
    const todos = porEtapa.get(id) ?? [];
    const aqui = itensDaParte.filter((i) => i.etapa === id);
    if (aqui.length === todos.length) return ref.porEtapa[id].valor;
    const lojaDaEtapa = orcamentoDaObra(todos, contexto).total;
    const fracao = lojaDaEtapa > 0 ? orcamentoDaObra(aqui, contexto).total / lojaDaEtapa : aqui.length / todos.length;
    return arredondar(ref.porEtapa[id].valor * fracao);
  };
  const linhaDeParte = (titulo, itensDaParte, extra = {}) => {
    // Etapas desta parte que usam a referência do estado entram pelo valor dela; o resto, pelo preço de hoje.
    const daReferencia = [...new Set(itensDaParte.map((i) => i.etapa))].filter((id) => Object.hasOwn(ref.porEtapa, id) && ref.porEtapa[id].origem === 'referencia');
    const parte = orcamentoDaObra(itensDaParte.filter((i) => !daReferencia.includes(i.etapa)), contexto);
    const semPreco = !daReferencia.length && parte.total === 0 && parte.semPreco > 0;
    const valorDaParte = parte.total + somar(daReferencia.map((id) => daEtapaNaParte(id, itensDaParte)));
    // Na estimativa, a linha diz quantos itens a parte tem (o "% confirmado" é da obra andando).
    const comeco = estimativa ? `${itensDaParte.length} ${itensDaParte.length === 1 ? 'item' : 'itens'}` : partes(orcamentoDaObra(itensDaParte, contexto));
    return {
      titulo,
      sub: `${comeco}${parte.semPreco ? ` · ${parte.semPreco} sem preço` : ''}${daReferencia.length ? ' · referência do seu estado' : ''}`,
      lado: semPreco ? 'sem preço' : dinheiro(valorDaParte),
      ...extra,
    };
  };

  let corpo;
  if (aba === 'local') {
    const linhas = locais.filter((l) => porLocal.has(l.id)).map((l) => linhaDeParte(l.nome || 'Local sem nome', porLocal.get(l.id), { acao: 'ver-local', dados: { id: l.id } }));
    if (porLocal.has('')) linhas.push(linhaDeParte('Toda a obra (sem local)', porLocal.get('')));
    corpo = html`<div data-orcamento-por="local">${lista(linhas)}</div>`;
  } else if (aba === 'revisoes') {
    const aprovadas = (revisoes || []).filter((r) => r.situacao === 'aprovada')
      .sort((a, b) => String(a.decididaEm || a.criadoEm || '').localeCompare(String(b.decididaEm || b.criadoEm || '')));
    const publicadas = (revisoes || []).filter((r) => r.situacao === 'publicada').length;
    corpo = html`<div data-orcamento-por="revisoes" class="pilha-p">
      ${publicadas ? nota({ tipo: 'alerta', texto: html`${publicadas} ${publicadas === 1 ? 'revisão publicada espera' : 'revisões publicadas esperam'} aprovação. <a href="#${rotaDaObra(obraId, 'revisoes')}">Ver revisões</a>` }) : ''}
      ${aprovadas.length ? lista(aprovadas.map((r) => ({
        titulo: `${nomeDaRevisao(r)} · ${rotulo('disciplina', r.disciplina) || 'outras'}`,
        sub: [rotulo('tipoDeRevisao', r.tipo), r.autorNome, data(r.decididaEm || r.criadoEm)].filter(Boolean).join(' · '),
        lado: r.tipo === 'estimativa' ? dinheiro(r.impacto || 0) : sinal(r.impacto || 0),
        selos: r.simulado ? selo('simulado') : '',
      }))) : html`<p class="mudo">Nenhuma revisão aprovada.</p>`}
    </div>`;
  } else {
    // Uma lista por local: a linha mostra só a etapa (o local fica no título do grupo).
    const grupos = gruposPorLocal(etapas.filter((e) => porEtapa.has(e.id)), mapaDeLocais).map((g) => html`<div class="lista-grupo">
      <h3 class="lista-grupo-titulo">${g.nome}</h3>
      ${lista(g.etapas.map((e) => linhaDeParte(nomeCurtoDaEtapa(e), porEtapa.get(e.id), { acao: 'ver-etapa', dados: { id: e.id } })))}
    </div>`);
    const semEtapa = porEtapa.has('') ? html`<div class="lista-grupo">${lista([linhaDeParte('Sem etapa', porEtapa.get(''))])}</div>` : '';
    corpo = html`<div data-orcamento-por="etapa" class="pilha-p">${grupos}${semEtapa}</div>`;
  }

  // A cotação do fornecedor anexada (13/12/2026): à parte do total, com a chave que desliga o ajuste.
  const daCotacao = blocoDoOrcamento(ctx, { itens, contexto, cotacoes: anexadas });

  const asAbas = abas({
    itens: [{ id: 'etapa', rotulo: 'Por etapa' }, { id: 'local', rotulo: 'Por local' }, ...(estimativa ? [] : [{ id: 'revisoes', rotulo: 'Revisões' }])],
    ativa: aba,
    acao: 'aba',
  });
  const asPartes = secao(aba === 'local' ? 'Por local' : (aba === 'revisoes' ? 'R00 e revisões aprovadas' : 'Por etapa'), corpo, ladoComDuvida(seloDasPartes, 'orcamento-previo', { rotulo: 'o orçamento' }));

  ctx.mostrar(html`
    ${estimativa ? html`<div data-custo-por-etapa-da-estimativa>${asAbas}${asPartes}</div>${total}` : html`${total}
    ${daCotacao}
    ${asAbas}
    ${asPartes}`}
    ${!estimativa && (ctx.pode('pedirMaterial') || ctx.pode('registrarCompra')) ? html`<div data-proximo-passo="compras">${botao({ rotulo: 'Ver compras', href: `#${rotaDaObra(obraId, 'compras')}`, icone: 'caminhao', largo: true })}</div>` : ''}
    ${estimativa ? '' : botao({ rotulo: 'Ver planilha', href: `#${rotaDaObra(obraId, 'planilha')}`, icone: 'tabela', tipo: 'secundario', largo: true })}
    ${parteLigada('loja') && !estimativa ? botao({ rotulo: 'Comprar esta lista', href: `#loja-lista-${obraId}-orcamento`, icone: 'sacolaDeCompras', tipo: 'secundario', largo: true, dados: { 'comprar-esta-lista': 'orcamento' } }) : ''}
    ${podeDetalhar ? botao({ rotulo: 'Detalhar a obra', href: `#${rotaDaObra(obraId, 'detalhar')}`, icone: 'balaoPergunta', tipo: 'secundario', largo: true, dados: { 'entrada-detalhar': '' } }) : ''}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>A faixa de custo varia só na parte estimada: de 85% a 120% dela.</li>
      ${ufValida(obra.uf) ? html`<li>Com o estado da obra, no padrão médio, cada etapa que tem serviço parecido na tabela pública usa a referência do estado, e os itens que a referência não traz seguem com o preço de loja; as outras etapas, o preço de loja. Nos padrões econômico e alto, o total segue o preço de loja, e a referência aparece ao lado.</li>` : ''}
      ${escolhas?.faixas?.length ? html`<li>O que foi escolhido no "Detalhar a obra" (como o chão ou o terreno) pode subir o topo da faixa de alguns serviços.</li>` : ''}
      <li>A R00 é a estimativa do app (ou a lista do pacote), aprovada sozinha.</li>
      <li>O orçamento só muda por revisão aprovada, pela virada do mês da tabela, por preço informado, pelo estado da obra (a referência do estado) ou, enquanto a obra não andou, pelo "Detalhar a obra".</li>
      <li>Compras e pagamentos não mudam o orçamento: o orçado × realizado fica na planilha.</li>
      <li>As cotações que você anexa aparecem à parte, em "Com as suas cotações": o item cotado usa o preço real e o resto sobe ou desce pelo ajuste delas. Dá para desligar.</li>
    </ul>`)}`);

  ctx.acoes({
    'trocar-ajuste-das-cotacoes': () => {
      ligarAjuste(obraId, !ajusteLigado(obraId));
      ctx.atualizar();
    },
    aba: (el) => {
      abaPorObra.set(obraId, ['etapa', 'local', 'revisoes'].includes(el.dataset.id) ? el.dataset.id : 'etapa');
      ctx.atualizar();
    },
    'ver-etapa': (el) => {
      definirFiltrosDaLista(obraId, { etapa: el.dataset.id }, { limpar: true });
      ctx.ir(rotaDaObra(obraId, 'lista'));
    },
    'ver-local': (el) => {
      definirFiltrosDaLista(obraId, { local: el.dataset.id }, { limpar: true });
      ctx.ir(rotaDaObra(obraId, 'lista'));
    },
  });
}
