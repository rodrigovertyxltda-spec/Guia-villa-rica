// Planilha da obra: orçado × realizado por etapa e por item, na tela e nos arquivos CSV e PDF.
// Só para quem pode ver preços. Os arquivos saem em dois toques: "Gerar" monta o arquivo e só então aparece
// "Enviar ou salvar", que chama o compartilhamento do sistema (o iPhone só aceita logo depois de um toque).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as tempo from '../../tempo.js';
import { planilha, planilhaCsv, avisoDaPlanilha, SEM_PRECO_DE_REFERENCIA } from '../../nucleo/orcamento.js';
import { rotulo, SELO_PRECO_DE_EXEMPLO } from '../../nucleo/modelo.js';
import { formatarReais, formatarQuantidade } from '../../nucleo/dinheiro.js';
import { novoPdf } from '../../pdf.js';
import { entregarArquivo } from '../../compartilhar.js';
import { html, cru, cartao, lista, secao, botao, nota, linhaValor, progresso, selo, dinheiro, mes } from '../../ui.js';
import { lerDaObra, seloDePreco, semPermissaoDeValores, rotaDoItem } from './comum.js';
import { medidasDaObra } from './medidas.js';
import { painelDaObra } from '../../nucleo/painel.js';
import * as bases from '../../bases.js';
import { avisoDoCusto } from '../../nucleo/referencias.js';
import { escolhasGuardadas } from '../../obras.js';
import { orcamentoComReferencia } from '../../nucleo/orcamento-referencia.js';
import * as precos from '../../servicos/precos.js';

/** Linhas de item desenhadas de cada vez dentro de uma etapa da planilha. */
const LINHAS_POR_VEZ = 40;

/** Monta a planilha de uma obra (lê tudo o que ela precisa). */
async function montar(obra) {
  const [lido, escolhas] = await Promise.all([lerDaObra(obra, { pessoas: true }), escolhasGuardadas(obra)]);
  const p = planilha({
    obra,
    locais: lido.locais,
    etapas: lido.etapas,
    itens: lido.itens,
    compras: lido.compras,
    pagamentos: lido.pagamentos,
    combinados: lido.combinados,
    vales: lido.vales,
    // a faixa de custo com as escolhas do "Detalhar a obra": a mesma do Resumo e do Orçamento
    faixas: escolhas?.faixas,
  }, lido.contexto);
  // Algum registro feito em "ver como" entra no arquivo: o PDF ganha a marca "simulado neste aparelho".
  const simulado = [...lido.itens, ...lido.compras, ...lido.pagamentos, ...lido.vales].some((d) => d && d.simulado === true);
  return { p, simulado, lido, escolhas };
}

function nomeDoArquivo(extensao) {
  // Só a data: o nome da obra pode ter nome de pessoa, e dado de pessoa não vai para nome de arquivo.
  return `planilha-da-obra-${tempo.diaLocal()}.${extensao}`;
}

/** Arquivo CSV da planilha (com a marca que as planilhas pedem para ler os acentos). */
export async function arquivoCsv(obra) {
  const { p } = await montar(obra);
  const texto = planilhaCsv(p, { bom: true });
  return { blob: new Blob([texto], { type: 'text/csv;charset=utf-8' }), nome: nomeDoArquivo('csv'), exemplo: p.exemplo, texto };
}

const reais = (centavos) => (centavos === null || centavos === undefined ? '' : formatarReais(centavos));

/** Arquivo PDF da planilha: resumo, tabela por etapa e os itens de cada etapa. */
export async function arquivoPdf(obra) {
  const { p, simulado, lido } = await montar(obra);
  const medidas = medidasDaObra(obra, lido.locais);
  const r = p.resumo;
  // Obra do pacote sem tabela: valor orçado vira "sem preço de referência", nunca R$ 0,00.
  const orcado = (centavos) => (p.semReferencia ? SEM_PRECO_DE_REFERENCIA : reais(centavos));
  const pdf = await novoPdf({
    titulo: 'Planilha da obra: orçado × realizado',
    subtitulo: p.mesDaTabela ? `Tabela de preços de ${mes(p.mesDaTabela)}` : 'Obra sem tabela de preços',
    obra: obra.nome || 'Obra',
    exemplo: p.exemplo === true,
    simulado,
  });
  if (p.exemplo) pdf.selo(SELO_PRECO_DE_EXEMPLO);
  // No topo: terreno (quando foi informado), construção, quartos e banheiros, e a área de cada cômodo.
  const linhasDeMedida = [medidas.terreno, medidas.construcao, medidas.areaConstruida, medidas.quartos].filter(Boolean);
  if (linhasDeMedida.length || medidas.comodos.length) {
    pdf.titulo('Medidas da obra');
    for (const linha of linhasDeMedida) pdf.texto(linha);
    if (medidas.comodos.length) {
      pdf.texto('Cômodos', { forte: true });
      pdf.tabela([{ titulo: 'Cômodo', largura: 4 }, { titulo: 'Área', largura: 2, alinhar: 'direita' }], medidas.comodos.map((c) => [c.nome, c.area]));
    }
  }
  pdf.titulo('Resumo');
  pdf.linha('Orçamento da obra', orcado(r.orcado));
  pdf.linha('Faixa de custo', p.semReferencia ? SEM_PRECO_DE_REFERENCIA : `${reais(r.minimo)} a ${reais(r.maximo)}`);
  pdf.linha('Confirmado', p.semReferencia ? `${r.percentualConfirmado}%` : `${r.percentualConfirmado}% (${reais(r.confirmado)})`);
  pdf.linha('Estimado', orcado(r.estimado));
  pdf.linha('Realizado (compras e mão de obra)', reais(r.realizado));
  pdf.linha('Saldo (orçado - realizado)', orcado(r.saldo));
  pdf.linha('Avanço da obra', `${r.avanco}%`);
  if (r.semPreco > 0) pdf.linha('Itens sem preço de referência (fora do total)', String(r.semPreco));
  pdf.texto(`${avisoDaPlanilha(p)} Compras e pagamentos não mudam o orçamento.`, { mudo: true, tamanho: 9 });

  pdf.titulo('Por etapa');
  const nomeDaLinha = (e) => [e.localNome, e.nome].filter(Boolean).join(' · ');
  pdf.tabela(
    [{ titulo: 'Etapa', largura: 4 }, { titulo: 'Andamento', largura: 1.4, alinhar: 'direita' }, { titulo: 'Orçado', largura: 2, alinhar: 'direita' }, { titulo: 'Realizado', largura: 2, alinhar: 'direita' }, { titulo: 'Saldo', largura: 2, alinhar: 'direita' }],
    [
      ...p.etapas.map((e) => [nomeDaLinha(e), `${e.percentual}%`, orcado(e.orcado), reais(e.realizado), orcado(e.saldo)]),
      ...(p.semEtapa.itens.length || p.semEtapa.realizado ? [['Sem etapa', '', orcado(p.semEtapa.orcado), reais(p.semEtapa.realizado), orcado(p.semEtapa.orcado - p.semEtapa.realizado)]] : []),
      ['Compras não distribuídas', '', '', reais(p.comprasNaoDistribuidas), ''],
      ['Mão de obra sem etapa', '', '', reais(p.maoDeObraSemEtapa), ''],
      ['Total da obra', `${r.avanco}%`, orcado(r.orcado), reais(r.realizado), orcado(r.saldo)],
    ],
  );

  pdf.titulo('Itens');
  const colunas = [{ titulo: 'Item', largura: 4 }, { titulo: 'Quantidade', largura: 1.8, alinhar: 'direita' }, { titulo: 'Origem', largura: 1.8 }, { titulo: 'Preço', largura: 1.8, alinhar: 'direita' }, { titulo: 'Orçado', largura: 2, alinhar: 'direita' }, { titulo: 'Realizado', largura: 1.8, alinhar: 'direita' }];
  const linhaDoItem = (i) => [
    `${i.descricao}${i.ativo ? '' : ' (retirado)'}`,
    `${formatarQuantidade(i.quantidade)} ${i.unidade}`.trim(),
    i.origem === 'confirmado' && i.confirmadoPor ? `confirmado por ${i.confirmadoPor}` : rotulo('origem', i.origem),
    i.preco === null ? 'sem preço de referência' : `${reais(i.preco)}${i.origemDoPreco === 'informado' ? ' (informado)' : ''}`,
    i.orcado === null ? '' : reais(i.orcado),
    reais(i.realizado),
  ];
  const grupos = [...p.etapas.map((e) => ({ nome: nomeDaLinha(e), itens: e.itens })), { nome: 'Sem etapa', itens: p.semEtapa.itens }];
  for (const grupo of grupos) {
    if (!grupo.itens.length) continue;
    pdf.texto(grupo.nome, { forte: true });
    pdf.tabela(colunas, grupo.itens.map(linhaDoItem));
  }
  const pronto = pdf.finalizar();
  return { blob: pronto.blob, nome: nomeDoArquivo('pdf'), exemplo: pronto.exemplo, paginas: pronto.paginas };
}

async function obraParaDocumento(o) {
  const id = typeof o === 'string' ? o : (o && (o.obraId || (o.obra && o.obra.id) || o.id));
  const obra = o && typeof o === 'object' && o.obra && typeof o.obra === 'object' ? o.obra : await dados.ler('obras', id);
  if (!obra || obra.removido) throw new Error('obra não encontrada');
  const pode = await permissoes.podeFazer('verPrecos', { obra: obra.id });
  if (!pode.ok) throw new Error('quem gera a planilha precisa poder ver preços');
  return obra;
}

/**
 * Geradores de documento da área (lista única de simulados e de exemplo, em js/app.js).
 * gerar({ obraId }) devolve { blob, nome, exemplo }. A marca "preço de exemplo" depende da obra (obraUsaExemplo):
 * `exemplo: 'obra'` (EXEMPLO_PELA_OBRA), como nas rotas da obra; a obra do pacote sem tabela não leva a marca.
 */
export const documentos = [
  { id: 'planilha-da-obra-csv', titulo: 'Planilha da obra (CSV)', formato: 'csv', simulado: false, exemplo: 'obra', gerar: async (o) => arquivoCsv(await obraParaDocumento(o)) },
  { id: 'planilha-da-obra-pdf', titulo: 'Planilha da obra (PDF)', formato: 'pdf', simulado: false, exemplo: 'obra', gerar: async (o) => arquivoPdf(await obraParaDocumento(o)) },
];

// ───────────────────────── tela ─────────────────────────

function corpoDaEtapa(etapa, obraId, quantos, semReferencia = false) {
  const linhas = etapa.itens.slice(0, quantos).map((i) => {
    const destino = rotaDoItem(obraId, i.item);
    return {
      titulo: `${i.descricao || i.codigo || 'Item'}${i.ativo ? '' : ' (retirado)'}`,
      sub: [`${formatarQuantidade(i.quantidade)} ${i.unidade}`.trim(), i.preco === null ? 'sem preço de referência' : `${dinheiro(i.preco)} cada`, i.realizado ? `realizado ${dinheiro(i.realizado)}` : ''].filter(Boolean).join(' · '),
      lado: i.orcado === null ? 'sem preço' : dinheiro(i.orcado),
      href: destino ? `#${destino}` : undefined,
    };
  });
  const resta = etapa.itens.length - quantos;
  return html`
    ${linhaValor('Orçado', semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(etapa.orcado))}
    ${linhaValor('Realizado', dinheiro(etapa.realizado))}
    ${linhaValor('Saldo', semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(etapa.saldo))}
    ${etapa.maoDeObraPaga ? linhaValor('Mão de obra paga por medição', dinheiro(etapa.maoDeObraPaga)) : ''}
    ${lista(linhas)}
    ${resta > 0 ? botao({ rotulo: `Mostrar mais ${Math.min(resta, LINHAS_POR_VEZ)} (faltam ${resta})`, acao: 'mais-da-etapa', tipo: 'secundario', largo: true, dados: { etapa: etapa.etapa } }) : ''}`;
}

export async function renderPlanilha(ctx, obraId) {
  if (!ctx.pode('verPrecos')) {
    ctx.mostrar(semPermissaoDeValores(obraId));
    return;
  }
  ctx.observar(['itens', 'etapas', 'locais', 'compras', 'pagamentos', 'vales', 'combinados', 'obras']);
  const { obra } = ctx;
  const { p, lido, escolhas } = await montar(obra);
  const r = p.resumo;
  // A planilha é item por item, pelo preço de loja. Com a referência do estado no total do Resumo
  // (docs/precos-oficiais.md, "Como ligar no orçamento"), o resumo diz que este é o preço de loja e mostra ao lado o
  // orçamento do Resumo, pela mesma conta.
  const refs = await precos.referenciasDaUF(obra.uf);
  const ref = orcamentoComReferencia(lido.itens, lido.contexto, lido.etapas, obra.uf, {
    tabelas: refs.tabelas, dePara: refs.dePara, padrao: obra.padrao, faixas: escolhas?.faixas,
  });
  const comReferencia = ref.referenciaNoTotal && !p.semReferencia;
  const seloExemplo = seloDePreco(obra);
  const medidas = medidasDaObra(obra, lido.locais);
  const linhasDeMedida = [
    ['terreno', medidas.terreno], ['construcao', medidas.construcao], ['area-construida', medidas.areaConstruida], ['quartos', medidas.quartos],
  ].filter(([, texto]) => texto);
  const cartaoDeMedidas = linhasDeMedida.length || medidas.comodos.length ? html`<div data-medidas-da-obra>${cartao({
    titulo: 'Medidas da obra',
    conteudo: html`
      ${linhasDeMedida.map(([chave, texto]) => html`<p data-medida="${chave}">${texto}</p>`)}
      ${medidas.comodos.length ? html`<p class="forte medidas-comodos-titulo">Cômodos</p>
        <ul class="lista" data-comodos>${medidas.comodos.map((c) => html`<li><div class="lista-item"><span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${c.nome}</span></span><span class="lista-lado" data-area-do-comodo>${c.area}</span></span></div></li>`)}</ul>` : ''}`,
  })}</div>` : '';
  // Total bem acima ou bem abaixo do comum por m² para o tipo e o padrão (dados/referencias.json): referência, nunca
  // regra. Só o texto, sem valor; a tela já é de quem vê preços.
  const referencias = p.semReferencia ? null : await bases.referencias().catch(() => null);
  const avisoDoTotal = referencias
    ? avisoDoCusto({ tipo: obra.tipo, padrao: obra.padrao || obra.parametros?.padrao, total: r.orcado, parametros: obra.parametros }, referencias)
    : null;
  const caixaDoAvisoDoCusto = avisoDoTotal
    ? html`<div data-aviso-do-custo="${avisoDoTotal.direcao}">${nota({ tipo: 'alerta', texto: avisoDoTotal.texto })}</div>`
    : '';
  const abertas = new Map();
  const etapasComItens = p.etapas.filter((e) => e.itens.length || e.realizado);

  const resumo = cartao({
    destaque: true,
    titulo: 'Orçado × realizado',
    sub: p.mesDaTabela ? `Tabela de ${mes(p.mesDaTabela)}` : 'Sem tabela de preços',
    selos: seloExemplo,
    conteudo: html`<div data-resumo-da-planilha>
      ${linhaValor(comReferencia ? 'Orçamento da obra (preço de loja)' : 'Orçamento da obra', p.semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(r.orcado), seloExemplo)}
      ${comReferencia ? html`<div data-orcamento-com-referencia>${linhaValor('Orçamento com a referência do seu estado', dinheiro(ref.total), seloExemplo)}</div>` : ''}
      ${linhaValor('Realizado', dinheiro(r.realizado))}
      ${linhaValor('Saldo (orçado − realizado)', p.semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(r.saldo), seloExemplo)}
      ${linhaValor('Compras', dinheiro(r.compras))}
      ${linhaValor('Mão de obra paga', dinheiro(r.maoDeObra))}
      ${r.semPreco ? linhaValor('Itens sem preço de referência', String(r.semPreco)) : ''}
      ${progresso({ valor: r.avanco, rotulo: 'Avanço da obra' })}
      ${progresso({ valor: r.percentualConfirmado, rotulo: 'Confirmado', detalhe: `${r.percentualConfirmado}%` })}
    </div>`,
    rodape: html`<p class="mudo pequeno">Compra e pagamento nunca mudam o orçamento: aparecem ao lado, como realizado.${comReferencia ? ' As linhas desta planilha são pelo preço de loja, item por item.' : ''}</p>`,
  });

  // "Este mês": os mesmos números do cartão "Sua obra agora" da tela inicial (achados da conferência do Painel da obra:
  // o dono confere de onde vem o "Gasto do mês" e o "de R$ ..." do previsto). A mesma conta (js/nucleo/painel.js), com
  // a mão de obra só para quem vê a folha, como no cartão.
  const doMes = painelDaObra({
    obra, hoje: tempo.diaLocal(), compras: lido.compras, pagamentos: lido.pagamentos, vales: lido.vales, etapas: lido.etapas,
    locais: lido.locais, itens: lido.itens, contexto: lido.contexto, podeVerValores: true, comMaoDeObra: ctx.pode('verFolha'),
  });
  const g = doMes && doMes.gasto;
  const esteMes = g ? cartao({
    titulo: `Este mês (${mes(tempo.diaLocal().slice(0, 7))})`,
    conteudo: html`<div data-planilha-do-mes>
      ${html`<div data-gasto-do-mes="${String(g.valor)}">${linhaValor('Gasto deste mês', dinheiro(g.valor))}</div>`}
      ${g.previsto ? html`<div data-previsto-do-mes="${String(g.previsto)}">${linhaValor('Previsto para este mês, pelo cronograma', dinheiro(g.previsto), seloExemplo)}</div>` : ''}
    </div>`,
    rodape: html`<p class="mudo pequeno">${ctx.pode('verFolha') ? 'Compras com data no mês, pagamentos da equipe pagos no mês e vales dados no mês.' : 'Compras com data no mês.'}${g.previsto ? ' O previsto reparte o orçado de cada etapa pelos dias dela no cronograma.' : ''} É o mesmo número da tela inicial.</p>`,
  }) : '';

  const arquivos = cartao({
    titulo: 'Arquivos da planilha',
    conteudo: html`
      <p class="mudo">O arquivo leva as mesmas colunas desta tela${p.exemplo ? ', com "preço de exemplo" nos valores' : ''}.</p>
      <div class="pilha-p" data-arquivo="csv">
        <div data-estado-do-arquivo role="status"></div>
        ${botao({ rotulo: 'Gerar planilha (CSV)', acao: 'gerar-csv', icone: 'documento', tipo: 'secundario', largo: true })}
      </div>
      <div class="pilha-p" data-arquivo="pdf">
        <div data-estado-do-arquivo role="status"></div>
        ${botao({ rotulo: 'Gerar planilha (PDF)', acao: 'gerar-pdf', icone: 'documento', tipo: 'secundario', largo: true })}
      </div>`,
  });

  const grupo = (etapa) => html`<details class="recolhe obra-grupo" data-etapa-da-planilha="${etapa.etapa}">
    <summary data-acao="abrir-etapa" data-etapa="${etapa.etapa}">
      <span class="obra-grupo-titulo"><span class="forte">${[etapa.localNome, etapa.nome].filter(Boolean).join(' · ')}</span>
      <span class="mudo pequeno">${etapa.percentual}% feito · ${p.semReferencia ? SEM_PRECO_DE_REFERENCIA : `orçado ${dinheiro(etapa.orcado)}`} · realizado ${dinheiro(etapa.realizado)}</span></span>
    </summary>
    <div class="recolhe-corpo" data-corpo></div>
  </details>`;

  ctx.mostrar(html`
    ${caixaDoAvisoDoCusto}
    ${cartaoDeMedidas}
    ${resumo}
    ${esteMes}
    ${p.exemplo ? '' : nota({ tipo: 'info', texto: 'Esta obra não tem tabela de preços: vale o preço que alguém da obra informou.' })}
    ${arquivos}
    ${secao('Por etapa', html`<div class="pilha-p" data-etapas-da-planilha="${etapasComItens.length}">${etapasComItens.map(grupo)}</div>`, seloExemplo || cru(''))}
    ${secao('Fora das etapas', html`
      ${p.semEtapa.itens.length || p.semEtapa.realizado ? linhaValor('Itens sem etapa', `${dinheiro(p.semEtapa.orcado)} orçado · ${dinheiro(p.semEtapa.realizado)} realizado`) : ''}
      ${linhaValor('Compras não distribuídas', dinheiro(p.comprasNaoDistribuidas))}
      ${linhaValor('Mão de obra sem etapa (diária, fixo e adiantamentos)', dinheiro(p.maoDeObraSemEtapa))}`)}`);

  const prontos = {};
  async function gerar(tipo, el) {
    const caixa = el.closest('[data-arquivo]');
    const estado = caixa.querySelector('[data-estado-do-arquivo]');
    el.disabled = true;
    estado.innerHTML = nota({ tipo: 'info', texto: 'Montando o arquivo…' }).toString();
    try {
      // O documento é montado com o que está gravado agora (e confere de novo a permissão de ver preços).
      const obraAgora = await obraParaDocumento({ obraId });
      prontos[tipo] = tipo === 'csv' ? await arquivoCsv(obraAgora) : await arquivoPdf(obraAgora);
    } catch (erro) {
      console.error('Erro ao montar a planilha:', erro);
      el.disabled = false;
      estado.innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para montar o arquivo. Tente de novo.' }).toString();
      return;
    }
    estado.innerHTML = html`<div data-arquivo-pronto="${tipo}">${nota({ tipo: 'ok', texto: html`Arquivo pronto: ${prontos[tipo].nome}${prontos[tipo].exemplo ? html` ${selo('exemplo')}` : ''}` })}</div>`.toString();
    el.outerHTML = botao({ rotulo: 'Enviar ou salvar o arquivo', acao: `enviar-${tipo}`, icone: 'compartilhar', largo: true }).toString();
    const enviar = caixa.querySelector(`[data-acao=enviar-${tipo}]`);
    if (enviar) enviar.focus({ preventScroll: true });
  }
  async function enviar(tipo, el) {
    const pronto = prontos[tipo];
    if (!pronto) return;
    const estado = el.closest('[data-arquivo]').querySelector('[data-estado-do-arquivo]');
    const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: 'Planilha da obra', avisar: false });
    if (r.como === 'indisponivel') {
      estado.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
    } else if (r.como !== 'desistiu') {
      estado.innerHTML = html`<div data-arquivo-entregue="${tipo}">${nota({ tipo: 'ok', texto: r.como === 'baixado' ? 'Arquivo salvo.' : 'Arquivo enviado.' })}</div>`.toString();
    }
  }

  ctx.acoes({
    'gerar-csv': (el) => gerar('csv', el),
    'gerar-pdf': (el) => gerar('pdf', el),
    'enviar-csv': (el) => enviar('csv', el),
    'enviar-pdf': (el) => enviar('pdf', el),
    'abrir-etapa': (el) => {
      const detalhes = el.closest('details');
      if (!detalhes || detalhes.open) return;
      const etapa = p.etapas.find((e) => e.etapa === el.dataset.etapa);
      const corpo = detalhes.querySelector('[data-corpo]');
      if (etapa && corpo && !corpo.childElementCount) {
        abertas.set(etapa.etapa, LINHAS_POR_VEZ);
        corpo.innerHTML = corpoDaEtapa(etapa, obraId, LINHAS_POR_VEZ, p.semReferencia).toString();
      }
    },
    'mais-da-etapa': (el) => {
      const etapa = p.etapas.find((e) => e.etapa === el.dataset.etapa);
      const corpo = el.closest('[data-corpo]');
      if (!etapa || !corpo) return;
      const quantos = (abertas.get(etapa.etapa) || LINHAS_POR_VEZ) + LINHAS_POR_VEZ;
      abertas.set(etapa.etapa, quantos);
      corpo.innerHTML = corpoDaEtapa(etapa, obraId, quantos, p.semReferencia).toString();
    },
  });
}
