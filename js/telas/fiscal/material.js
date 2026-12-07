// Material do mês para o contador (PDF e CSV), o cartão do começo do mês e o dossiê da obra.
// - Gerar custa a ação "materialMes" dos Tijolos do app, pela porta única (permissoes.fazerComCusto), com uma chave por
//   obra e mês: gerar de novo o mesmo mês não gasta (dados/tijolos.json).
// - O app monta os dois arquivos primeiro e só então mostra "Enviar o PDF" e "Enviar o CSV" (seção 6.1).
// - O CPF da equipe sai pela regra do material do mês (cpfNoMaterialDoMes): inteiro para titular, contador e consultor
//   autorizado; mascarado para o consultor sem a permissão.
// - Aqui não existe regra de imposto, de lei nem de obrigação (regra 8): só listas e somas dos registros.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import { novoPdf } from '../../pdf.js';
import { entregarArquivo } from '../../compartilhar.js';
import {
  html, botao, cartao, lista, nota, secao, linhaValor, tijolosComIcone, selo, etiqueta, aviso, confirmarGasto,
} from '../../ui.js';
import { rotulo, SELO_SIMULADO } from '../../nucleo/modelo.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { formatarDia, formatarMesCurto, diaDoInstante } from '../../nucleo/datas.js';
import { gastoJaFeito } from '../../nucleo/tijolos.js';
import {
  materialDoMes, materialDoMesCsv, documentoFiscal, mesesComRegistro, mesesParaEscolher, mesPadraoDoMaterial, idDoMaterialDoMes,
  nomeDoArquivoDoMaterial, nomeDoArquivoDoDossie, avisoDoMaterialDoMes, dossieDaObra, dossieCsv, temRegistroSimulado,
  cpfNoMaterialDoMes, OBRA_DE_EXEMPLO, TITULO_DO_DOSSIE,
} from '../../nucleo/fiscal.js';
import {
  rotaFiscal, veFiscal, veValores, modoDoCpf, lerRegistros, lerGerados, selosDaObra, etiquetaFiscal, nomeDoTipo, mesPorExtenso, mesNaFrase,
  escolhaDoMes, textoDoItem, semFuncao, abreACompra,
} from './comum.js';
import { linhaComDuvida } from '../duvida.js';

const TIPO_CSV = 'text/csv;charset=utf-8';
const MOTIVO_DO_ESTORNO = 'Material do mês que não foi gravado: Tijolos do app devolvidos';
// O mês escolhido em cada obra (a rota não leva o mês) e os arquivos já montados, para os botões "Enviar" voltarem
// depois de a tela se redesenhar.
const mesEscolhido = new Map();
const prontos = new Map();

// ───────────────────────── PDF ─────────────────────────

const reais = (centavos) => formatarReais(Number(centavos) || 0);

function tabelaDeNotas(pdf, registros, { comCnpj = true } = {}) {
  if (!registros.length) {
    pdf.texto('Nenhuma.', { mudo: true });
    return;
  }
  const colunas = [
    { titulo: 'Data', largura: 1.3 }, { titulo: 'Loja', largura: 2.4 },
    ...(comCnpj ? [{ titulo: 'CNPJ da loja', largura: 2.1 }] : []),
    { titulo: 'Número', largura: 1.3 }, { titulo: 'Situação', largura: 1.6 }, { titulo: 'Valor', largura: 1.6, alinhar: 'direita' },
  ];
  pdf.tabela(colunas, registros.map((r) => [
    formatarDia(r.data), r.lojaNome || 'loja não informada', ...(comCnpj ? [r.cnpj] : []), r.numero,
    [rotulo('situacaoFiscal', r.situacaoFiscal), r.contaNaFolha ? 'conta na folha' : '', r.simulado ? SELO_SIMULADO : ''].filter(Boolean).join(' · '),
    reais(r.valor),
  ]));
}

/** O corpo de um mês: totais, notas, compras sem nota, devoluções, folha, vales, pendências e avisos. */
function corpoDoMes(pdf, m) {
  pdf.titulo('Totais');
  pdf.tabela(
    [{ titulo: '', largura: 2.6 }, { titulo: 'Do mês', largura: 1.6, alinhar: 'direita' }, { titulo: 'Acumulado até o mês', largura: 1.8, alinhar: 'direita' }],
    [
      ['Total de material', reais(m.totais.material), reais(m.acumulado.material)],
      ['Total de serviço', reais(m.totais.servico), reais(m.acumulado.servico)],
      ['Total da folha', reais(m.totais.folha), reais(m.acumulado.folha)],
      ['Total do mês', reais(m.totais.total), reais(m.acumulado.total)],
    ],
  );
  pdf.titulo('Notas de material');
  tabelaDeNotas(pdf, m.notasDeMaterial);
  pdf.titulo('Notas de serviço');
  tabelaDeNotas(pdf, m.notasDeServico);
  if (m.notasDeServico.some((n) => n.contaNaFolha)) pdf.texto('As notas marcadas "conta na folha" já estão no total da folha.', { mudo: true, tamanho: 9 });
  pdf.titulo('Compras sem nota');
  tabelaDeNotas(pdf, m.comprasSemNota, { comCnpj: false });
  if (m.devolucoes.length) {
    pdf.titulo('Devoluções');
    pdf.tabela(
      [{ titulo: 'Data da compra', largura: 1.4 }, { titulo: 'Loja', largura: 3 }, { titulo: 'Valor devolvido', largura: 1.6, alinhar: 'direita' }],
      m.devolucoes.map((d) => [formatarDia(d.data), d.lojaNome || 'loja não informada', reais(d.devolvido)]),
    );
  }
  pdf.titulo('Folha');
  pdf.texto(`${m.aviso}.`, { mudo: true, tamanho: 9 });
  if (m.folha.length) {
    pdf.tabela(
      [{ titulo: 'Pago em', largura: 1.3 }, { titulo: 'Nome', largura: 2.3 }, { titulo: 'CPF', largura: 2 }, { titulo: 'Recibo', largura: 1.6 }, { titulo: 'Valor', largura: 1.5, alinhar: 'direita' }],
      m.folha.map((f) => [
        formatarDia(f.pagoEm), f.nome || 'pessoa da equipe', f.cpf,
        [rotulo('recibo', f.recibo), f.simulado ? SELO_SIMULADO : ''].filter(Boolean).join(' · '), reais(f.valor),
      ]),
    );
  } else {
    pdf.texto('Nenhum pagamento no mês.', { mudo: true });
  }
  if (m.vales.length) {
    pdf.titulo('Vales e adiantamentos');
    pdf.tabela(
      [{ titulo: 'Dia', largura: 1.3 }, { titulo: 'Nome', largura: 2.5 }, { titulo: 'CPF', largura: 2 }, { titulo: 'Valor', largura: 1.5, alinhar: 'direita' }],
      m.vales.map((v) => [formatarDia(v.dia), v.nome || 'pessoa da equipe', v.cpf, reais(v.valor)]),
    );
  }
  pdf.titulo(`Pendências (${m.pendencias.length})`);
  if (m.pendencias.length) for (const p of m.pendencias) pdf.texto(`- ${p.texto}`);
  else pdf.texto('Nenhuma pendência.', { mudo: true });
  if (m.avisos.length) {
    pdf.titulo('Avisos (não são pendência)');
    for (const a of m.avisos) pdf.texto(`- ${a.texto}`, { mudo: true });
  }
}

function cabecalhoDoDocumento(pdf, doc, simulado) {
  pdf.texto(doc.cabecalho, { forte: true, tamanho: 9 });
  pdf.texto(`${doc.aviso.charAt(0).toUpperCase()}${doc.aviso.slice(1)}.`, { tamanho: 9 });
  if (doc.exemplo) pdf.selo(OBRA_DE_EXEMPLO);
  if (simulado) pdf.selo(SELO_SIMULADO);
  if (doc.cpfMascarado) pdf.texto('O CPF da equipe sai mascarado para quem gerou este arquivo.', { mudo: true, tamanho: 9 });
  pdf.espaco(2);
  pdf.linha('Obra', doc.obra.nome || 'Obra');
  pdf.linha('Notas em nome de', [doc.notaEm.nome, doc.notaEm.documento].filter(Boolean).join(' · ') || 'não informado');
}

/**
 * O PDF do material de um mês. A faixa é a de teste: o material só soma registros, não traz preço de exemplo.
 * @returns {Promise<{blob: Blob, paginas: number, simulado: boolean}>}
 */
export async function pdfDoMaterial(material, { simulado = false } = {}) {
  const pdf = await novoPdf({ titulo: 'Material do mês', subtitulo: mesPorExtenso(material.mes), obra: material.obra.nome || 'Obra', exemplo: false, simulado });
  cabecalhoDoDocumento(pdf, material, simulado);
  pdf.linha('Mês', formatarMesCurto(material.mes));
  corpoDoMes(pdf, material);
  return pdf.finalizar();
}

/** O PDF do dossiê: o cabeçalho, os totais da obra, um resumo por mês e, depois, cada mês numa página. */
export async function pdfDoDossie(dossie, { simulado = false } = {}) {
  const periodo = dossie.de ? `${formatarMesCurto(dossie.de)} a ${formatarMesCurto(dossie.ate)}` : 'nenhum mês com registro';
  const pdf = await novoPdf({ titulo: TITULO_DO_DOSSIE, subtitulo: periodo, obra: dossie.obra.nome || 'Obra', exemplo: false, simulado });
  cabecalhoDoDocumento(pdf, dossie, simulado);
  pdf.linha('Meses', periodo);
  pdf.titulo('Totais da obra');
  pdf.tabela(
    [{ titulo: '', largura: 3 }, { titulo: 'Total', largura: 2, alinhar: 'direita' }],
    [
      ['Total de material', reais(dossie.totais.material)],
      ['Total de serviço', reais(dossie.totais.servico)],
      ['Total da folha', reais(dossie.totais.folha)],
      ['Total da obra', reais(dossie.totais.total)],
      ['Pendências', String(dossie.pendencias.length)],
    ],
  );
  if (dossie.meses.length) {
    pdf.titulo('Por mês');
    pdf.tabela(
      [{ titulo: 'Mês', largura: 1.2 }, { titulo: 'Material', largura: 1.6, alinhar: 'direita' }, { titulo: 'Serviço', largura: 1.6, alinhar: 'direita' },
        { titulo: 'Folha', largura: 1.6, alinhar: 'direita' }, { titulo: 'Total do mês', largura: 1.7, alinhar: 'direita' }, { titulo: 'Pendências', largura: 1.2, alinhar: 'direita' }],
      dossie.meses.map((m) => [formatarMesCurto(m.mes), reais(m.totais.material), reais(m.totais.servico), reais(m.totais.folha), reais(m.totais.total), String(m.pendencias.length)]),
    );
  }
  for (const m of dossie.meses) {
    pdf.novaPagina();
    pdf.texto(`Mês: ${mesNaFrase(m.mes)}`, { tamanho: 14, forte: true });
    corpoDoMes(pdf, m);
  }
  return pdf.finalizar();
}

// ───────────────────────── gerar e guardar ─────────────────────────

/** Os dois arquivos de um mês, montados na hora: { pdf: {blob, nome}, csv: {blob, nome} }. */
async function montarArquivosDoMes(material, simulado) {
  const pdf = await pdfDoMaterial(material, { simulado });
  return {
    pdf: { blob: pdf.blob, nome: nomeDoArquivoDoMaterial(material.mes, 'pdf') },
    csv: { blob: new Blob([materialDoMesCsv(material)], { type: TIPO_CSV }), nome: nomeDoArquivoDoMaterial(material.mes, 'csv') },
  };
}

/** Guarda os arquivos e o documento `fiscal` do mês (um por obra e mês: gerar de novo troca os arquivos). */
async function guardarMaterial(id, material, arquivos, emVerComo) {
  const pdfId = `${id}-pdf`;
  const csvId = `${id}-csv`;
  await dados.gravarArquivo(arquivos.pdf.blob, { id: pdfId, nome: arquivos.pdf.nome });
  await dados.gravarArquivo(arquivos.csv.blob, { id: csvId, nome: arquivos.csv.nome });
  const doc = documentoFiscal(material, { id, agora: tempo.agora(), arquivos: { pdf: pdfId, csv: csvId } });
  // Fora do "ver como", o material gerado de novo deixa de ser simulação (dados.js só tira a marca com false escrito).
  if (!emVerComo) doc.simulado = false;
  return dados.gravar('fiscal', doc);
}

/** A ação existe para quem está na tela? (Tijolos do app à parte: sem saldo, a folha de trava abre no toque.) */
function podeGerar(d) {
  return d.ok || d.motivo === 'tijolos' || d.motivo === 'primeira-compra';
}

/**
 * Gera o material de um mês: monta o PDF e o CSV, paga a ação (uma vez por obra e mês) e guarda os dois.
 * Sem Tijolos do app, a folha de trava abre e nada é guardado.
 * @param {object} ctx contexto da tela (obraId, obra, papel, atuante)
 * @param {string} mes 'AAAA-MM'
 * @returns {Promise<{material: object, arquivos: object, gastou: number, simulado: boolean}|null>}
 */
export async function gerarMaterial(ctx, mes) {
  const porta = await permissoes.podeFazer('gerarMaterialMes', { obra: ctx.obraId });
  if (!podeGerar(porta)) {
    aviso(porta.texto || 'Não é possível agora.', { tipo: 'erro' });
    return null;
  }
  const emVerComo = sessao.emVerComo();
  const [obra, registros] = await Promise.all([dados.ler('obras', ctx.obraId), lerRegistros(ctx.obraId)]);
  const material = materialDoMes({ obra, ...registros }, mes, { cpf: modoDoCpf(ctx) });
  const simulado = emVerComo || temRegistroSimulado(material);
  const arquivos = await montarArquivosDoMes(material, simulado);
  const id = idDoMaterialDoMes(ctx.obraId, mes, { simulado: emVerComo });
  const guardar = () => guardarMaterial(id, material, arquivos, emVerComo);
  // A chave dos Tijolos do app é a do mês de verdade, também em "ver como": o mês que o titular já pagou não é
  // cobrado de novo quando alguém o gera em "ver como" (o documento guardado é que fica à parte, com "-simulado").
  const r = await permissoes.fazerComCusto(
    'gerarMaterialMes',
    { obra: ctx.obraId, alvo: `fiscal/${idDoMaterialDoMes(ctx.obraId, mes)}`, motivo: `Material do mês ${formatarMesCurto(mes)}` },
    guardar,
    { motivoDoEstorno: MOTIVO_DO_ESTORNO },
  );
  if (!r.ok) return null;
  // Mês já pago (gerado antes): não gasta de novo, e os arquivos novos entram no lugar dos antigos.
  if (r.repetido) await guardar();
  await sessao.registrar(ctx.obraId, 'gerou o material do mês', `fiscal/${id}`);
  return { material, arquivos, gastou: r.feito ? r.custo : 0, simulado };
}

/**
 * Dossiê da obra para o contador (para a área de fim da obra): PDF e CSV com todos os meses que têm registro.
 * Cobrança: o dossiê não tem linha própria na tabela de Tijolos do app. Cada mês dentro dele é o material daquele mês:
 * mês já gerado não gasta de novo; mês que nunca foi gerado gasta como "Gerar o material do mês" (uma pergunta só,
 * antes, com o total) e fica guardado como gerado.
 * @param {string} obraId
 * @param {{perguntar?: boolean}} [opcoes] perguntar: false pula a pergunta do total (quem chama já perguntou)
 * @returns {Promise<{dossie: object, arquivos: {pdf: {blob: Blob, nome: string}, csv: {blob: Blob, nome: string}}, gastou: number,
 *   simulado: boolean}|null>} null quando a pessoa não pode, desistiu ou faltaram Tijolos do app (a folha de trava já abriu)
 */
export async function gerarDossieDaObra(obraId, opcoes = {}) {
  const porta = await permissoes.contexto(obraId);
  const d = porta.detalhe('gerarMaterialMes');
  if (!porta.pode('verFiscal') || !podeGerar(d)) {
    aviso(d.texto || 'O dossiê é de quem gere a obra e do contador.', { tipo: 'erro' });
    return null;
  }
  const emVerComo = sessao.emVerComo();
  const modo = cpfNoMaterialDoMes(porta.papel, porta.permissoes);
  const registros = await lerRegistros(obraId);
  const dadosDaObra = { obra: porta.obra, ...registros };
  const meses = mesesComRegistro(registros);
  // A chave dos Tijolos do app é a do mês de verdade, também em "ver como" (veja gerarMaterial).
  const alvoDoMes = (mes) => `fiscal/${idDoMaterialDoMes(obraId, mes)}`;
  const extrato = await permissoes.extrato(porta.contaQuePaga);
  const faltam = meses.filter((mes) => !gastoJaFeito(extrato, 'materialMes', alvoDoMes(mes)));
  const custo = Number(d.custo) || 0;
  if (faltam.length && custo > 0 && opcoes.perguntar !== false) {
    const quantos = faltam.length === 1 ? '1 mês ainda não foi gerado' : `${faltam.length} meses ainda não foram gerados`;
    const ok = await confirmarGasto({
      titulo: `Vai usar ${faltam.length * custo} Tijolos do app`,
      texto: `O dossiê junta os meses da obra. ${quantos}: cada um conta como "Gerar o material do mês". Os meses já gerados não gastam de novo.`,
    });
    if (!ok) return null;
  }
  let gastou = 0;
  for (const mes of faltam) {
    const material = materialDoMes(dadosDaObra, mes, { cpf: modo });
    const arquivos = await montarArquivosDoMes(material, emVerComo || temRegistroSimulado(material));
    const id = idDoMaterialDoMes(obraId, mes, { simulado: emVerComo });
    const guardar = () => guardarMaterial(id, material, arquivos, emVerComo);
    const r = await permissoes.fazerComCusto(
      'gerarMaterialMes',
      { obra: obraId, alvo: alvoDoMes(mes), motivo: `Material do mês ${formatarMesCurto(mes)} (dossiê)` },
      guardar,
      { motivoDoEstorno: MOTIVO_DO_ESTORNO, confirmar: () => true },
    );
    if (!r.ok) return null;
    if (r.repetido) await guardar();
    if (r.feito) gastou += r.custo;
  }
  const dossie = dossieDaObra(dadosDaObra, { cpf: modo });
  const simulado = emVerComo || dossie.meses.some(temRegistroSimulado);
  const pdf = await pdfDoDossie(dossie, { simulado });
  await sessao.registrar(obraId, 'gerou o dossiê da obra', '');
  return {
    dossie,
    arquivos: {
      pdf: { blob: pdf.blob, nome: nomeDoArquivoDoDossie(dossie, 'pdf') },
      csv: { blob: new Blob([dossieCsv(dossie)], { type: TIPO_CSV }), nome: nomeDoArquivoDoDossie(dossie, 'csv') },
    },
    gastou,
    simulado,
  };
}

/**
 * Reabre o arquivo de um mês já gerado (não gasta). Arquivo gerado com CPF inteiro não reabre para quem só pode ver o
 * CPF mascarado: essa pessoa gera de novo (sem gastar, se o mês já foi pago).
 * @param {string} obraId
 * @param {string} mes
 * @param {'pdf'|'csv'} formato
 * @returns {Promise<{blob: Blob, nome: string, exemplo: false, simulado: boolean}>}
 */
export async function arquivoJaGerado(obraId, mes, formato) {
  const porta = await permissoes.contexto(obraId);
  if (!porta.pode('verFiscal')) throw new Error('o material do mês é de quem gere a obra e do contador');
  const emVerComo = sessao.emVerComo();
  const doc = await dados.ler('fiscal', idDoMaterialDoMes(obraId, mes, { simulado: emVerComo }));
  if (!doc || doc.removido || doc.obra !== obraId) throw new Error('o material deste mês ainda não foi gerado');
  if (doc.cpf !== 'mascarado' && cpfNoMaterialDoMes(porta.papel, porta.permissoes) === 'mascarado') {
    throw new Error('este arquivo leva CPF inteiro: gere o material de novo');
  }
  const arquivoId = doc.arquivos && doc.arquivos[formato === 'csv' ? 'csv' : 'pdf'];
  const blob = arquivoId ? await dados.lerArquivo(arquivoId) : null;
  if (!blob) throw new Error('o arquivo deste mês não está neste aparelho');
  return { blob, nome: nomeDoArquivoDoMaterial(mes, formato), exemplo: false, simulado: doc.simulado === true };
}

/**
 * O dossiê da obra como documento da lista única: gera na hora (gerarDossieDaObra, sem a pergunta do total: quem chama
 * já decidiu), com a mesma porta e a mesma cobrança da tela. Não é guardado.
 */
async function arquivoDoDossie(obraId, formato) {
  const r = await gerarDossieDaObra(obraId, { perguntar: false });
  if (!r) throw new Error('o dossiê não saiu: a pessoa não pode gerar ou faltaram Tijolos do app');
  const arquivo = r.arquivos[formato === 'csv' ? 'csv' : 'pdf'];
  return { blob: arquivo.blob, nome: arquivo.nome, exemplo: false, simulado: r.simulado === true };
}

/**
 * Geradores da lista única de documentos do app: o material já gerado (reabre, sem gastar) e o dossiê da obra.
 * Nenhum é simulação nem valor de exemplo: os números são os registros da obra.
 */
export const documentos = [
  { id: 'material-do-mes', titulo: 'Material do mês', formato: 'pdf', simulado: false, exemplo: false, gerar: (o) => arquivoJaGerado(o && o.obraId, o && o.mes, 'pdf') },
  { id: 'material-do-mes-csv', titulo: 'Material do mês (planilha)', formato: 'csv', simulado: false, exemplo: false, gerar: (o) => arquivoJaGerado(o && o.obraId, o && o.mes, 'csv') },
  { id: 'dossie-da-obra', titulo: 'Dossiê da obra', formato: 'pdf', simulado: false, exemplo: false, gerar: (o) => arquivoDoDossie(o && o.obraId, 'pdf') },
  { id: 'dossie-da-obra-csv', titulo: 'Dossiê da obra (planilha)', formato: 'csv', simulado: false, exemplo: false, gerar: (o) => arquivoDoDossie(o && o.obraId, 'csv') },
];

// ───────────────────────── bloco "gerar e enviar" ─────────────────────────

/**
 * Bloco com "Gerar" e, depois de gerar, "Enviar o PDF" e "Enviar o CSV".
 * @param {{qual: 'material'|'dossie', pronto: object|null, rotulo: string, custo?: import('../../ui.js').Trecho|string}} o
 */
export function blocoDeArquivos(o) {
  const enviar = o.pronto
    ? html`<div class="pilha-p" data-arquivos-prontos="${o.qual}">
        ${nota({ tipo: 'ok', texto: o.qual === 'dossie' ? 'Dossiê pronto: PDF e CSV.' : `Material de ${mesNaFrase(o.pronto.mes)} pronto: PDF e CSV.` })}
        ${botao({ rotulo: 'Enviar o PDF', acao: 'enviar-arquivo', dados: { qual: o.qual, formato: 'pdf' }, icone: 'compartilhar', largo: true })}
        ${botao({ rotulo: 'Enviar o CSV', acao: 'enviar-arquivo', dados: { qual: o.qual, formato: 'csv' }, icone: 'compartilhar', tipo: 'secundario', largo: true })}
      </div>`
    : '';
  return html`<div class="pilha-p fiscal-arquivos" data-bloco-de-arquivos="${o.qual}">
    <div data-estado-dos-arquivos></div>
    ${enviar}
    ${o.custo ? html`<p class="mudo pequeno fiscal-custo">${o.custo}</p>` : ''}
    ${botao({ rotulo: o.rotulo, acao: o.qual === 'dossie' ? 'gerar-dossie' : 'gerar-material', icone: 'documento', largo: true, tipo: o.pronto ? 'secundario' : 'primario' })}
  </div>`;
}

/** Entrega um dos arquivos prontos e escreve o resultado no lugar do estado. */
export async function enviarArquivo(el, pronto, titulo) {
  if (!pronto) return;
  const formato = el.dataset.formato === 'csv' ? 'csv' : 'pdf';
  const arquivo = pronto.arquivos[formato];
  const estado = el.closest('[data-bloco-de-arquivos]').querySelector('[data-estado-dos-arquivos]');
  const r = await entregarArquivo({ blob: arquivo.blob, nome: arquivo.nome, titulo, avisar: false });
  if (r.como === 'indisponivel') {
    estado.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
  } else if (r.como !== 'desistiu') {
    estado.innerHTML = html`<div data-arquivo-entregue="${formato}">${nota({ tipo: 'ok', texto: r.como === 'baixado' ? `${formato.toUpperCase()} salvo.` : `${formato.toUpperCase()} enviado.` })}</div>`.toString();
  }
}

/** Troca o bloco na tela pelo novo (sem redesenhar a tela inteira) e põe o foco no primeiro "Enviar". */
function trocarBloco(el, novo, ctx) {
  const bloco = el.closest('[data-bloco-de-arquivos]');
  if (!bloco || !bloco.isConnected) {
    ctx.atualizar();
    return;
  }
  bloco.outerHTML = novo.toString();
  const enviar = document.querySelector(`[data-arquivos-prontos] [data-acao=enviar-arquivo]`);
  if (enviar) enviar.focus({ preventScroll: true });
}

// ───────────────────────── tela "Material do mês" ─────────────────────────

/** O gasto do material deste mês já está no extrato da conta que paga a obra (sem estorno)? */
async function mesJaPago(obraId, mes) {
  const porta = await permissoes.contexto(obraId);
  if (!porta.contaQuePaga) return false;
  const extrato = await permissoes.extrato(porta.contaQuePaga);
  return Boolean(gastoJaFeito(extrato, 'materialMes', `fiscal/${idDoMaterialDoMes(obraId, mes)}`));
}

function chaveDoPronto(ctx, mes) {
  return [ctx.obraId, mes, modoDoCpf(ctx), ctx.verComo ? 'simulado' : 'real'].join('/');
}

/**
 * Texto do custo de gerar o material do mês. O mês já pago conta pelo extrato da conta que paga (o gasto com o alvo
 * fiscal/material-<obra>-<mês>), não só pelo documento guardado: em "ver como" o documento fica à parte (com
 * "-simulado"), mas o mês que o titular já pagou não é cobrado de novo, e a tela diz isso.
 */
function textoDoCusto(ctx, gerado, jaPago) {
  const d = ctx.permissao('gerarMaterialMes');
  const quando = gerado ? diaDoInstante(gerado.geradoEm || gerado.criadoEm) : null;
  if (gerado) return html`${quando ? `Gerado em ${formatarDia(quando)}. ` : ''}Gerar de novo o mesmo mês não gasta Tijolos do app.`;
  if (jaPago) return 'Já pago. Gerar de novo não gasta Tijolos do app.';
  const custo = Number(d.custo) || 0;
  if (custo > 0) return html`<span class="fiscal-custo-linha"><span>Custa</span>${tijolosComIcone(custo)}<span>· gerar de novo o mesmo mês não gasta.</span></span>`;
  return 'Sem gasto de Tijolos do app.';
}

function listaDeNotas(ctx, registros, comValor, vazioTexto) {
  if (!registros.length) return html`<p class="mudo">${vazioTexto}</p>`;
  const abre = abreACompra(ctx);
  return lista(registros.map((r) => ({
    titulo: r.lojaNome || 'loja não informada',
    sub: [formatarDia(r.data), nomeDoTipo(r.tipo), r.numero ? `nota nº ${r.numero}` : '', r.cnpj ? `CNPJ ${r.cnpj}` : '', r.contaNaFolha ? 'conta na folha' : ''].filter(Boolean).join(' · '),
    lado: comValor ? formatarReais(r.valor) : '',
    selos: [etiquetaFiscal(r.situacaoFiscal), r.simulado ? selo('simulado') : ''].filter(Boolean),
    href: abre && r.origem === 'compra' && r.compra ? `#obra-${ctx.obraId}-compra-${r.compra}` : undefined,
    dados: { registro: r.compra || r.pagamento },
  })));
}

function listaDeItens(itens, material, comValor, vazioTexto, tipo) {
  if (!itens.length) return html`<p class="mudo" data-sem-${tipo}>${vazioTexto}</p>`;
  return html`<ul class="fiscal-itens" data-lista-de-${tipo}="${itens.length}">${itens.map((i) => html`<li data-tipo="${i.tipo}" data-alvo="${i.alvo}">${textoDoItem(i, material, comValor)}</li>`)}</ul>`;
}

async function renderMaterial(ctx) {
  ctx.observar(['compras', 'pagamentos', 'vales', 'equipe', 'obras', 'tijolos']);
  if (!veFiscal(ctx)) return semFuncao(ctx, 'O material do mês é de quem gere a obra e do contador.');
  const hoje = tempo.diaLocal();
  const [registros, gerados] = await Promise.all([lerRegistros(ctx.obraId), lerGerados(ctx.obraId)]);
  const meses = mesesParaEscolher({ hoje, meses: mesesComRegistro(registros) });
  let mes = mesEscolhido.get(ctx.obraId);
  if (!meses.includes(mes)) mes = mesPadraoDoMaterial(hoje);
  const material = materialDoMes({ obra: ctx.obra, ...registros }, mes, { cpf: modoDoCpf(ctx) });
  const comValor = veValores(ctx);
  const gerado = gerados.find((g) => g.id === idDoMaterialDoMes(ctx.obraId, mes, { simulado: ctx.verComo })) || null;
  // O mês já pago pela conta que paga (também quando foi o titular e agora é "ver como"): olha o extrato.
  const jaPago = gerado ? null : await mesJaPago(ctx.obraId, mes);
  const guardado = prontos.get(ctx.obraId);
  const pronto = guardado && guardado.chave === chaveDoPronto(ctx, mes) ? guardado : null;
  const m = material;

  ctx.acoes({
    'trocar-mes-do-material': (campo) => {
      mesEscolhido.set(ctx.obraId, campo.value);
      ctx.atualizar();
    },
    'gerar-material': async (el) => {
      const estado = el.closest('[data-bloco-de-arquivos]').querySelector('[data-estado-dos-arquivos]');
      estado.innerHTML = nota({ tipo: 'info', texto: 'Montando o PDF e o CSV…' }).toString();
      let r;
      try {
        r = await gerarMaterial(ctx, mes);
      } catch (erro) {
        console.error('Erro ao gerar o material do mês:', erro);
        estado.innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para gerar o material. Tente de novo.' }).toString();
        return;
      }
      if (!r) {
        estado.innerHTML = '';
        return;
      }
      const novo = { chave: chaveDoPronto(ctx, mes), mes, arquivos: r.arquivos };
      prontos.set(ctx.obraId, novo);
      trocarBloco(el, blocoDeArquivos({ qual: 'material', pronto: novo, rotulo: 'Gerar material do mês', custo: 'Gerar de novo o mesmo mês não gasta Tijolos do app.' }), ctx);
    },
    'enviar-arquivo': (el) => enviarArquivo(el, prontos.get(ctx.obraId), 'Material do mês'),
  });

  const folhaDoMes = m.folha.length
    ? lista(m.folha.map((f) => ({
      titulo: f.nome || 'pessoa da equipe',
      sub: [f.cpf, `pago em ${formatarDia(f.pagoEm)}`, f.comNota ? 'com nota de serviço' : ''].filter(Boolean).join(' · '),
      lado: comValor ? formatarReais(f.valor) : '',
      selos: [etiqueta(rotulo('recibo', f.recibo), f.recibo === 'com-recibo' ? 'ok' : 'alerta'), f.simulado ? selo('simulado') : ''].filter(Boolean),
      dados: { folha: f.pagamento },
    })))
    : html`<p class="mudo">Nenhum pagamento no mês.</p>`;

  return html`<div class="pilha fiscal" data-material-do-mes="${mes}">
    <header class="pilha-p">
      ${selosDaObra(ctx.obra).length ? html`<div class="selos">${selosDaObra(ctx.obra)}</div>` : ''}
      ${linhaComDuvida(html`<p class="mudo">Notas, folha e pendências do mês, em PDF e CSV, para mandar ao contador.</p>`, 'material-do-mes', { rotulo: 'o material do mês' })}
      ${escolhaDoMes(meses, mes, 'trocar-mes-do-material')}
    </header>
    ${nota({ tipo: 'info', texto: m.cabecalho })}
    <p class="fiscal-nota-em">Notas em nome de: <strong>${[m.notaEm.nome, m.notaEm.documento].filter(Boolean).join(' · ') || 'ainda não informado'}</strong></p>
    ${blocoDeArquivos({ qual: 'material', pronto, rotulo: 'Gerar material do mês', custo: textoDoCusto(ctx, gerado, jaPago) })}
    ${secao(`Totais de ${mesNaFrase(mes)}`, comValor
    ? html`<div class="pilha-p" data-totais>
        ${linhaValor('Total de material', formatarReais(m.totais.material))}
        ${linhaValor('Total de serviço', formatarReais(m.totais.servico))}
        ${linhaValor('Total da folha', formatarReais(m.totais.folha))}
        ${linhaValor('Total do mês', formatarReais(m.totais.total))}
        ${linhaValor('Acumulado até o mês', formatarReais(m.acumulado.total))}
      </div>`
    : html`<p class="mudo" data-totais-no-arquivo>Os valores estão no PDF e no CSV.</p>`)}
    ${secao(`Notas de material (${m.notasDeMaterial.length})`, listaDeNotas(ctx, m.notasDeMaterial, comValor, 'Nenhuma nota de material no mês.'))}
    ${secao(`Notas de serviço (${m.notasDeServico.length})`, listaDeNotas(ctx, m.notasDeServico, comValor, 'Nenhuma nota de serviço no mês.'))}
    ${secao(`Compras sem nota (${m.comprasSemNota.length})`, listaDeNotas(ctx, m.comprasSemNota, comValor, 'Nenhuma compra sem nota no mês.'))}
    ${secao(`Folha (${m.folha.length})`, html`${nota({ tipo: 'alerta', texto: m.aviso })}${folhaDoMes}`)}
    ${m.vales.length ? secao(`Vales e adiantamentos (${m.vales.length})`, lista(m.vales.map((v) => ({
    titulo: v.nome || 'pessoa da equipe', sub: [v.cpf, formatarDia(v.dia)].join(' · '), lado: comValor ? formatarReais(v.valor) : '',
  })))) : ''}
    ${secao(`Pendências (${m.pendencias.length})`, listaDeItens(m.pendencias, m, comValor, 'Nenhuma pendência no mês.', 'pendencias'))}
    ${secao(`Avisos (${m.avisos.length})`, listaDeItens(m.avisos, m, comValor, 'Nenhum aviso no mês.', 'avisos'))}
    ${botao({ rotulo: 'Voltar para Notas e contador', href: `#${rotaFiscal(ctx.obraId)}`, tipo: 'texto', largo: true })}
  </div>`;
}

// ───────────────────────── cartão do começo do mês ─────────────────────────

/**
 * Cartão "Material do mês" para a tela inicial e para o Resumo da obra: aparece no começo do mês, quando o mês
 * anterior tem registro e o material dele ainda não foi gerado, e só para quem pode gerar (titular, consultor e
 * contador). O botão leva para a tela do material, já no mês anterior.
 * @param {object} ctx contexto da tela que mostra o cartão (não precisa ser da obra)
 * @param {{id: string, nome?: string}} obra
 * @returns {Promise<import('../../ui.js').Trecho|''>}
 */
export async function cartaoDoMaterialDoMes(ctx, obra) {
  if (!obra || !dados.idValido(obra.id)) return '';
  const porta = await permissoes.contexto(obra.id);
  if (!porta.obra || !porta.pode('verFiscal') || !podeGerar(porta.detalhe('gerarMaterialMes'))) return '';
  const emVerComo = sessao.emVerComo();
  const [registros, gerados] = await Promise.all([lerRegistros(obra.id), lerGerados(obra.id)]);
  const lembrete = avisoDoMaterialDoMes({
    hoje: tempo.diaLocal(),
    meses: mesesComRegistro(registros),
    // No "ver como", o que foi gerado na simulação também conta (é o que a pessoa simulada fez).
    gerados: emVerComo ? gerados.map((g) => ({ ...g, simulado: false })) : gerados,
  });
  if (!lembrete) return '';
  return html`<div data-cartao-material-do-mes="${obra.id}">${cartao({
    titulo: `Material do mês de ${mesNaFrase(lembrete.mes)}`,
    sub: porta.obra.nome || '',
    destaque: true,
    conteudo: html`<p>Notas, folha e pendências do mês para mandar ao contador, em PDF e CSV.</p>`,
    rodape: botao({ rotulo: 'Gerar material do mês', href: `#${rotaFiscal(obra.id, 'material-do-mes')}`, icone: 'caixaDePapelao', largo: true }),
  })}</div>`;
}

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-material-do-mes$/,
    titulo: 'Material do mês',
    simulado: false,
    exemplo: false,
    render: renderMaterial,
  },
];
