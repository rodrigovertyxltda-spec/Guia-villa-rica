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
  html, botao, cartao, lista, secao, abas, progresso, nota, selo, dinheiro, data, mes, comoFunciona,
} from '../../ui.js';
import {
  lerDaObra, gruposPorLocal, nomeCurtoDaEtapa, seloDePreco, semPermissaoDeValores, definirFiltrosDaLista, rotaDaObra,
} from './comum.js';
import { ladoComDuvida } from '../duvida.js';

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
 * Os dois preços (docs/precos-oficiais.md, "Como ligar no orçamento"), no Resumo da obra e na aba Orçamento:
 * "Referência do seu estado, <mês>" com o valor das etapas que têm referência, e "Preço de loja da obra inteira",
 * com as frases que dizem de onde vem o número e o que ele não conta.
 * @param {ReturnType<typeof orcamentoComReferencia>} ref
 * @param {{uf?: string, seloExemplo?: unknown}} [o] uf: a da obra (com estado e sem etapa com referência, só a frase)
 */
export function blocoDosDoisPrecos(ref, { uf, seloExemplo = '' } = {}) {
  const comReferencia = ref.etapasComReferencia > 0;
  return html`${comReferencia ? html`<div class="par-de-valores" data-dois-precos>
      <div data-preco-referencia><p class="mudo">${TEXTOS_DO_ORCAMENTO.rotuloReferencia}, ${mes(ref.mes)}</p><p class="forte dinheiro">${dinheiro(ref.daReferencia)}</p><p class="mudo pequeno">${ref.etapasComReferencia} de ${Object.keys(ref.porEtapa).length} etapas</p></div>
      <div data-preco-loja><p class="mudo">${TEXTOS_DO_ORCAMENTO.rotuloLoja}</p><p class="forte dinheiro">${dinheiro(ref.lojaDaObraInteira)}</p>${seloExemplo}</div>
    </div>` : ''}
    ${comReferencia || ufValida(uf) ? html`<div data-explicacao-da-referencia>${ref.explicacao.frases.map((f) => html`<p class="mudo pequeno">${f}</p>`)}</div>` : ''}`;
}

/**
 * O Resumo da obra, curto (achado da conferência da etapa B: três totais, "9% abaixo" e seis frases técnicas): o total
 * grande fica sozinho com a faixa; aqui vai uma linha só que compara com o preço de loja da obra inteira, a fonte (o
 * estado, o mês e "a conferir na fonte oficial") e uma frase. O detalhe dos dois preços fica na aba Orçamento.
 * @param {ReturnType<typeof orcamentoComReferencia>} ref
 * @param {{uf?: string, exemplo?: boolean}} [o] exemplo: o preço de loja é o de exemplo
 */
export function blocoDaReferenciaNoResumo(ref, { uf, exemplo = true } = {}) {
  const comReferencia = ref.etapasComReferencia > 0;
  if (!comReferencia && !ufValida(uf)) return '';
  const perto = comReferencia && ref.referenciaNoTotal ? lojaPertoDoTotal(ref.total, ref.lojaDaObraInteira) : null;
  const daLoja = exemplo ? 'preço de loja de exemplo' : 'preço de loja';
  let linha = '';
  if (perto && perto.direcao === 'igual') linha = `Só pelo ${daLoja}, a obra inteira daria quase o mesmo: ${dinheiro(perto.loja)}.`;
  else if (perto) linha = `Só pelo ${daLoja}, a obra inteira daria ${dinheiro(perto.loja)}, ${perto.percentual}% a ${perto.direcao}.`;
  const frases = Array.isArray(ref.explicacao.curtas) ? ref.explicacao.curtas : ref.explicacao.frases.slice(0, 1);
  return html`${linha ? html`<p class="mudo" data-comparacao-da-loja>${linha}</p>` : ''}
    <div data-explicacao-da-referencia>${frases.map((f) => html`<p class="mudo pequeno">${f}</p>`)}</div>`;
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

export async function renderOrcamento(ctx, obraId) {
  if (!ctx.pode('verPrecos')) {
    ctx.mostrar(semPermissaoDeValores(obraId));
    return;
  }
  ctx.observar(['itens', 'etapas', 'locais', 'revisoes', 'obras']);
  const { obra } = ctx;
  const [lido, escolhas, banco] = await Promise.all([lerDaObra(obra, { revisoes: true }), escolhasGuardadas(obra), bases.detalhesOuNada()]);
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
  const aba = abaPorObra.get(obraId) || 'etapa';

  const total = cartao({
    destaque: true,
    titulo: 'Orçamento da obra',
    sub: o.mes ? `Tabela de ${mes(o.mes)}` : 'Sem tabela de preços',
    selos: seloExemplo,
    conteudo: html`
      <p class="${semNenhumPreco ? 'forte' : 'numero-grande'}" data-orcamento-total>${valor(o.total)}</p>
      <div class="faixa-de-custo" data-faixa-do-orcamento>
        <p class="faixa-de-custo-topo"><span class="mudo">Faixa de custo</span>${origemDaFaixa(ref, seloExemplo)}</p>
        <p class="faixa-de-custo-valores">${semNenhumPreco ? html`<span class="mudo">sem preço de referência</span>` : html`<strong>${dinheiro(o.minimo)}</strong> <span class="mudo">a</span> <strong>${dinheiro(o.maximo)}</strong>`}</p>
      </div>
      ${progresso({ valor: o.percentualConfirmado, rotulo: 'Estimado × confirmado', detalhe: `${o.percentualConfirmado}% confirmado` })}
      <div class="par-de-valores" data-estimado-confirmado>
        <div data-parte-confirmada><p class="mudo">Confirmado</p><p class="forte dinheiro">${valor(o.confirmado)}</p>${selo('confirmado')}</div>
        <div data-parte-estimada><p class="mudo">Estimado</p><p class="forte dinheiro">${valor(o.estimado)}</p>${selo('estimado')}</div>
      </div>
      <div class="par-de-valores">
        <div><p class="mudo">${ref.referenciaNoTotal ? 'Material (preço de loja)' : 'Material'}</p><p class="forte dinheiro">${valor(o.material)}</p></div>
        <div><p class="mudo">${ref.referenciaNoTotal ? 'Mão de obra (preço de loja)' : 'Mão de obra'}</p><p class="forte dinheiro">${valor(o.maoDeObra)}</p></div>
      </div>
      ${o.semPreco > 0 ? html`<div data-aviso-sem-preco>${nota({ tipo: 'alerta', texto: `${o.semPreco} ${o.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${o.semPreco === 1 ? 'ficou' : 'ficaram'} fora do total.` })}</div>` : ''}
      ${o.comPrecoInformado > 0 ? html`<p class="mudo pequeno">${o.comPrecoInformado} ${o.comPrecoInformado === 1 ? 'item tem' : 'itens têm'} preço informado por alguém da obra.</p>` : ''}
      ${blocoDosDoisPrecos(ref, { uf: obra.uf, seloExemplo })}
      ${linhasDasEscolhas(escolhas)}`,
    rodape: doPacote ? '' : html`<p class="mudo">${SELO_REFERENCIA}</p>`,
  });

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
    return {
      titulo,
      sub: `${partes(orcamentoDaObra(itensDaParte, contexto))}${parte.semPreco ? ` · ${parte.semPreco} sem preço` : ''}${daReferencia.length ? ' · referência do seu estado' : ''}`,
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

  ctx.mostrar(html`
    ${total}
    ${abas({ itens: [{ id: 'etapa', rotulo: 'Por etapa' }, { id: 'local', rotulo: 'Por local' }, { id: 'revisoes', rotulo: 'Revisões' }], ativa: aba, acao: 'aba' })}
    ${secao(aba === 'local' ? 'Por local' : (aba === 'revisoes' ? 'R00 e revisões aprovadas' : 'Por etapa'), corpo, ladoComDuvida(seloExemplo, 'orcamento-previo', { rotulo: 'o orçamento' }))}
    ${botao({ rotulo: 'Ver planilha', href: `#${rotaDaObra(obraId, 'planilha')}`, icone: 'tabela', tipo: 'secundario', largo: true })}
    ${podeDetalhar ? botao({ rotulo: 'Detalhar a obra', href: `#${rotaDaObra(obraId, 'detalhar')}`, icone: 'balaoPergunta', tipo: 'secundario', largo: true, dados: { 'entrada-detalhar': '' } }) : ''}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>A faixa de custo varia só na parte estimada: de 85% a 120% dela.</li>
      ${ufValida(obra.uf) ? html`<li>Com o estado da obra, no padrão médio, cada etapa que tem serviço parecido na tabela pública usa a referência do estado, e os itens que a referência não traz seguem com o preço de loja; as outras etapas, o preço de loja. Nos padrões econômico e alto, o total segue o preço de loja, e a referência aparece ao lado.</li>` : ''}
      ${escolhas?.faixas?.length ? html`<li>O que foi escolhido no "Detalhar a obra" (como o chão ou o terreno) pode subir o topo da faixa de alguns serviços.</li>` : ''}
      <li>A R00 é a estimativa do app (ou a lista do pacote), aprovada sozinha.</li>
      <li>O orçamento só muda por revisão aprovada, pela virada do mês da tabela, por preço informado, pelo estado da obra (a referência do estado) ou, enquanto a obra não andou, pelo "Detalhar a obra".</li>
      <li>Compras e pagamentos não mudam o orçamento: o orçado × realizado fica na planilha.</li>
    </ul>`)}`);

  ctx.acoes({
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
