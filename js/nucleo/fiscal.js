// Material do mês para o contador: listas e somas dos registros da obra.
// Aqui não existe regra de imposto, de lei nem de obrigação: só organização de documentos.

import { vale, porId, rotulo, SELO_SIMULADO } from './modelo.js';
import { arredondar, formatarReais, valorParaCsv } from './dinheiro.js';
import { ehMes, mesDoInstante, diaDoInstante, formatarDia, formatarMesCurto } from './datas.js';
import { montarCsv, dinheiro } from './csv.js';
import { situacaoDoRecibo, AVISO_PAGAR_PESSOAS } from './folha.js';
import { mascararCpf } from './privacidade.js';
import { pode } from './papeis.js';

/** @typedef {import('./modelo.js').Obra} Obra */
/** @typedef {import('./modelo.js').Compra} Compra */
/** @typedef {import('./modelo.js').Pagamento} Pagamento */
/** @typedef {import('./modelo.js').Vale} Vale */
/** @typedef {import('./modelo.js').PessoaDaEquipe} PessoaDaEquipe */

/** Textos fixos pedidos pelo dono do produto; não mude sem falar com ele. */
export const CABECALHO_DO_MATERIAL = 'Organização de documentos para o contador. Não é escrituração contábil nem documento fiscal.';
export const AVISO_ESTIMATIVA_DE_IMPOSTOS = 'peça essa estimativa ao seu contador';
export const CPF_NAO_INFORMADO = 'CPF não informado';
export { AVISO_PAGAR_PESSOAS };

/** Pendências do material do mês: compra sem nota, compra com nota em outro nome e pagamento sem recibo. Só estas. */
export const TIPOS_DE_PENDENCIA_FISCAL = Object.freeze(['sem-nota', 'nota-outro-nome', 'sem-recibo']);

/** Avisos: aparecem no material, mas não são pendência e não entram na contagem. */
export const TIPOS_DE_AVISO_FISCAL = Object.freeze(['nota-incompleta', 'valor-da-nota-diferente', 'cpf-nao-informado']);

/** Observação da nota de serviço que veio anexada a um pagamento: o valor dela já está na folha. */
export const CONTA_NA_FOLHA = 'conta na folha';

/**
 * @typedef {object} RegistroDeNota
 * @property {'compra'|'pagamento'} origem de onde veio: uma compra, ou um pagamento com nota de serviço anexada
 * @property {string} compra id da compra ('' quando a origem é um pagamento)
 * @property {string} [pagamento] id do pagamento, quando a origem é um pagamento
 * @property {string} data dia da compra (ou do pagamento)
 * @property {'material'|'servico'} tipo
 * @property {string} lojaNome loja, ou a pessoa que recebeu quando a origem é um pagamento
 * @property {'com-nota'|'sem-nota'|'nota-outro-nome'} situacaoFiscal
 * @property {string} numero número da nota ('' se não preenchido)
 * @property {string} cnpj CNPJ da loja ('' se não preenchido)
 * @property {string} dataDaNota
 * @property {number} valor valor do registro: o da COMPRA (é ele que entra nas somas), ou o do pagamento
 * @property {number|null} valorDaNota valor escrito na nota, quando foi preenchido (só informação)
 * @property {boolean} valorDiferente a nota traz valor diferente do registro
 * @property {number} devolvido
 * @property {boolean} contaNaFolha nota de pagamento: aparece na lista de serviço e não entra na soma (já está na folha)
 * @property {boolean} simulado
 */

/**
 * @typedef {object} Totais
 * Os quatro totais do material do mês:
 * @property {number} material compras de material do mês − devoluções
 * @property {number} servico compras de serviço do mês (− devoluções, se houver)
 * @property {number} folha pagamentos pagos no mês (valor líquido) + vales dados no mês
 * @property {number} total material + servico + folha
 * Detalhe (as mesmas compras e a mesma folha, separadas de outro jeito):
 * @property {number} notasMaterial compras de material com nota (com nota e nota em outro nome)
 * @property {number} notasServico compras de serviço com nota
 * @property {number} semNota compras sem nota, de material e de serviço
 * @property {number} devolvido devoluções registradas nas compras
 * @property {number} pagamentos pagamentos pagos à equipe (valor líquido)
 * @property {number} vales vales e adiantamentos dados
 */

function valorEscritoNaNota(nota) {
  const daNota = Number(nota?.valor);
  return nota && nota.valor !== null && nota.valor !== '' && Number.isFinite(daNota) && daNota > 0 ? arredondar(daNota) : null;
}

function registroDaCompra(compra) {
  const valor = arredondar(Number(compra.valor) || 0);
  const situacaoFiscal = compra.situacaoFiscal ?? 'sem-nota';
  const valorDaNota = situacaoFiscal === 'sem-nota' ? null : valorEscritoNaNota(compra.nota);
  return {
    origem: 'compra',
    compra: compra.id,
    data: diaDoInstante(compra.data) ?? '',
    tipo: compra.tipo === 'servico' ? 'servico' : 'material',
    lojaNome: compra.lojaNome ?? '',
    situacaoFiscal,
    numero: String(compra.nota?.numero ?? ''),
    cnpj: String(compra.nota?.cnpj ?? ''),
    dataDaNota: diaDoInstante(compra.nota?.data) ?? '',
    // O que entra nas somas é sempre o valor da compra: assim o mês fecha com os registros e com o custo real.
    valor,
    valorDaNota,
    valorDiferente: valorDaNota !== null && valorDaNota !== valor,
    devolvido: Math.max(0, arredondar(Number(compra.devolucao?.valor) || 0)),
    contaNaFolha: false,
    simulado: compra.simulado === true,
  };
}

/** Pagamento pago que tem nota fiscal de serviço anexada: aparece também na lista de notas de serviço. */
function registroDaNotaDoPagamento(pagamento, pessoa) {
  const valor = arredondar(Number(pagamento.valor) || 0);
  const valorDaNota = valorEscritoNaNota(pagamento.nota);
  return {
    origem: 'pagamento',
    compra: '',
    pagamento: pagamento.id,
    data: diaDoInstante(pagamento.pagoEm) ?? '',
    tipo: 'servico',
    lojaNome: pessoa?.nome ?? '',
    situacaoFiscal: 'com-nota',
    numero: String(pagamento.nota?.numero ?? ''),
    cnpj: '',
    dataDaNota: diaDoInstante(pagamento.nota?.data) ?? '',
    valor: valorDaNota ?? valor,
    valorDaNota,
    valorDiferente: false,
    devolvido: 0,
    contaNaFolha: true,
    simulado: pagamento.simulado === true,
  };
}

function somaDos(registros, campo = 'valor') {
  return registros.reduce((soma, registro) => soma + (registro[campo] || 0), 0);
}

function temNota(nota) {
  return Boolean(nota && typeof nota === 'object' && (String(nota.numero ?? '').trim() || nota.arquivo || valorEscritoNaNota(nota) !== null));
}

/** Como o CPF da equipe sai no material do mês. */
export const CPF_NO_MATERIAL = Object.freeze(['inteiro', 'mascarado']);

/**
 * Como o CPF da equipe sai no material do mês para quem está gerando:
 * - 'inteiro' para o titular, para o contador e para o consultor que o titular autorizou a ver CPF e Pix;
 * - 'mascarado' ('***.456.789-**') para o consultor sem essa permissão, e para qualquer outro caso.
 * @param {string} papel papel de quem gera
 * @param {string[]} permissoes permissões que o titular ligou para a pessoa
 * @returns {'inteiro'|'mascarado'}
 */
export function cpfNoMaterialDoMes(papel, permissoes) {
  return pode(papel, permissoes, 'verCpfNoMes') ? 'inteiro' : 'mascarado';
}

function coletar(dados, cabe, mostrarCpf = (cpf) => cpf) {
  const pessoas = porId(dados.equipe);
  const compras = (dados.compras || [])
    .filter((c) => vale(c) && cabe(mesDoInstante(c.data)))
    .map(registroDaCompra)
    .sort((a, b) => a.data.localeCompare(b.data) || a.compra.localeCompare(b.compra));
  const pagos = (dados.pagamentos || []).filter((p) => vale(p) && p.situacao === 'pago' && cabe(mesDoInstante(p.pagoEm)));
  const folha = pagos
    .map((p) => {
      const pessoa = pessoas.get(p.pessoa);
      const cpf = String(pessoa?.cpf ?? '').trim();
      return {
        pagamento: p.id,
        pessoa: p.pessoa,
        nome: pessoa?.nome ?? '',
        cpf: cpf ? mostrarCpf(cpf) : CPF_NAO_INFORMADO,
        cpfInformado: cpf !== '',
        pagoEm: diaDoInstante(p.pagoEm) ?? '',
        bruto: arredondar(Number(p.bruto) || 0),
        vales: arredondar(Number(p.vales) || 0),
        valor: arredondar(Number(p.valor) || 0),
        recibo: situacaoDoRecibo(p),
        comNota: temNota(p.nota),
        simulado: p.simulado === true,
      };
    })
    .sort((a, b) => a.pagoEm.localeCompare(b.pagoEm) || a.nome.localeCompare(b.nome, 'pt-BR') || a.pagamento.localeCompare(b.pagamento));
  const notasDePagamento = pagos
    .filter((p) => temNota(p.nota))
    .map((p) => registroDaNotaDoPagamento(p, pessoas.get(p.pessoa)))
    .sort((a, b) => a.data.localeCompare(b.data) || a.pagamento.localeCompare(b.pagamento));
  const vales = (dados.vales || [])
    .filter((v) => vale(v) && cabe(mesDoInstante(v.dia)))
    .map((v) => {
      const pessoa = pessoas.get(v.pessoa);
      const cpf = String(pessoa?.cpf ?? '').trim();
      return {
        vale: v.id, pessoa: v.pessoa, nome: pessoa?.nome ?? '', cpf: cpf ? mostrarCpf(cpf) : CPF_NAO_INFORMADO, cpfInformado: cpf !== '',
        dia: diaDoInstante(v.dia) ?? '', valor: arredondar(Number(v.valor) || 0), simulado: v.simulado === true,
      };
    })
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.vale.localeCompare(b.vale));
  return { compras, folha, vales, notasDePagamento };
}

function totalizar({ compras, folha, vales }) {
  const deMaterial = compras.filter((c) => c.tipo === 'material');
  const deServico = compras.filter((c) => c.tipo === 'servico');
  const comNota = compras.filter((c) => c.situacaoFiscal !== 'sem-nota');
  const pagamentos = somaDos(folha);
  const dosVales = somaDos(vales);
  const totais = {
    material: somaDos(deMaterial) - somaDos(deMaterial, 'devolvido'),
    servico: somaDos(deServico) - somaDos(deServico, 'devolvido'),
    folha: pagamentos + dosVales,
    total: 0,
    notasMaterial: somaDos(comNota.filter((c) => c.tipo === 'material')),
    notasServico: somaDos(comNota.filter((c) => c.tipo === 'servico')),
    semNota: somaDos(compras.filter((c) => c.situacaoFiscal === 'sem-nota')),
    devolvido: somaDos(compras, 'devolvido'),
    pagamentos,
    vales: dosVales,
  };
  totais.total = totais.material + totais.servico + totais.folha;
  return totais;
}

/**
 * Meses que têm compra, pagamento pago ou vale registrado, do mais antigo ao mais novo.
 * @param {{compras?: Compra[], pagamentos?: Pagamento[], vales?: Vale[]}} dados
 * @returns {string[]}
 */
export function mesesComRegistro(dados) {
  const meses = new Set();
  for (const c of dados?.compras || []) if (vale(c)) meses.add(mesDoInstante(c.data));
  for (const p of dados?.pagamentos || []) if (vale(p) && p.situacao === 'pago') meses.add(mesDoInstante(p.pagoEm));
  for (const v of dados?.vales || []) if (vale(v)) meses.add(mesDoInstante(v.dia));
  meses.delete(null);
  return [...meses].sort();
}

/**
 * Material do mês para o contador: notas de material, notas de serviço (as compras de serviço e os pagamentos
 * com nota anexada), compras sem nota, folha (quem, CPF, valor, com ou sem recibo), vales, pendências,
 * total do mês e acumulado. Só somas e listas dos registros da obra.
 * - Total de material = compras de material do mês − devoluções. Total de serviço = compras de serviço do mês.
 * - Folha = pagamentos pagos no mês (valor líquido) + vales dados no mês. Total do mês = os três somados.
 * - Pendências: compra sem nota, compra com nota em outro nome e pagamento sem recibo. O resto é aviso.
 * Por padrão este material leva o CPF inteiro da equipe: só titular, consultor autorizado e contador podem ver.
 * Para o consultor sem a permissão de ver CPF e Pix, passe { cpf: 'mascarado' } (veja cpfNoMaterialDoMes):
 * o CPF sai como '***.456.789-**' na folha e nos vales, no PDF e no CSV. Quem não informou CPF continua
 * aparecendo como "CPF não informado".
 * @param {{obra: Obra, compras?: Compra[], pagamentos?: Pagamento[], vales?: Vale[], equipe?: PessoaDaEquipe[]}} dados
 * @param {string} mes 'AAAA-MM'
 * @param {{cpf?: 'inteiro'|'mascarado'}} [opcoes]
 * @returns {{
 *   cabecalho: string, aviso: string, obra: {id: string|null, nome: string}, mes: string, cpfMascarado: boolean,
 *   notaEm: {nome: string, documento: string},
 *   notasDeMaterial: RegistroDeNota[], notasDeServico: RegistroDeNota[], comprasSemNota: RegistroDeNota[],
 *   devolucoes: RegistroDeNota[], folha: object[], vales: object[],
 *   pendencias: Array<{tipo: string, texto: string, alvo: string}>,
 *   avisos: Array<{tipo: string, texto: string, alvo: string}>,
 *   totais: Totais, acumulado: Totais
 * }}
 */
export function materialDoMes(dados, mes, opcoes = {}) {
  if (!ehMes(mes)) throw new Error(`mês inválido: ${String(mes)}`);
  if (opcoes.cpf !== undefined && !CPF_NO_MATERIAL.includes(opcoes.cpf)) throw new Error(`modo de CPF desconhecido: ${String(opcoes.cpf)}`);
  const cpfMascarado = opcoes.cpf === 'mascarado';
  const mostrarCpf = cpfMascarado ? mascararCpf : (cpf) => cpf;
  const doMes = coletar(dados, (m) => m === mes, mostrarCpf);
  const ateOMes = coletar(dados, (m) => m !== null && m <= mes, mostrarCpf);
  const comNota = doMes.compras.filter((c) => c.situacaoFiscal !== 'sem-nota');

  const pendencias = [];
  const avisos = [];
  for (const compra of doMes.compras) {
    const resumo = `${compra.lojaNome || 'loja não informada'}, ${formatarDia(compra.data)}, ${formatarReais(compra.valor)}`;
    if (compra.situacaoFiscal === 'sem-nota') {
      pendencias.push({ tipo: 'sem-nota', texto: `Compra sem nota: ${resumo}`, alvo: compra.compra });
      continue;
    }
    if (compra.situacaoFiscal === 'nota-outro-nome') {
      pendencias.push({ tipo: 'nota-outro-nome', texto: `Nota em outro nome: ${resumo}`, alvo: compra.compra });
    } else if (compra.numero === '' || compra.cnpj === '') {
      avisos.push({ tipo: 'nota-incompleta', texto: `Nota sem número ou sem CNPJ da loja preenchido: ${resumo}`, alvo: compra.compra });
    }
    if (compra.valorDiferente) {
      avisos.push({ tipo: 'valor-da-nota-diferente', texto: `Nota de ${formatarReais(compra.valorDaNota)} para compra de ${formatarReais(compra.valor)}: ${compra.lojaNome || 'loja não informada'}, ${formatarDia(compra.data)}`, alvo: compra.compra });
    }
  }
  const semCpf = new Map();
  for (const linha of doMes.folha) {
    if (linha.recibo === 'sem-recibo') {
      pendencias.push({ tipo: 'sem-recibo', texto: `Pagamento sem recibo: ${linha.nome}, ${formatarDia(linha.pagoEm)}, ${formatarReais(linha.valor)}`, alvo: linha.pagamento });
    }
    if (!linha.cpfInformado) semCpf.set(linha.pessoa, linha.nome);
  }
  for (const linha of doMes.vales) if (!linha.cpfInformado) semCpf.set(linha.pessoa, linha.nome);
  for (const [pessoa, nome] of semCpf) {
    avisos.push({ tipo: 'cpf-nao-informado', texto: `${CPF_NAO_INFORMADO}: ${nome}`, alvo: pessoa });
  }
  pendencias.sort((a, b) => TIPOS_DE_PENDENCIA_FISCAL.indexOf(a.tipo) - TIPOS_DE_PENDENCIA_FISCAL.indexOf(b.tipo));
  avisos.sort((a, b) => TIPOS_DE_AVISO_FISCAL.indexOf(a.tipo) - TIPOS_DE_AVISO_FISCAL.indexOf(b.tipo));

  return {
    cabecalho: CABECALHO_DO_MATERIAL,
    aviso: AVISO_PAGAR_PESSOAS,
    obra: { id: dados.obra?.id ?? null, nome: dados.obra?.nome ?? '' },
    mes,
    cpfMascarado,
    notaEm: { nome: dados.obra?.notaEm?.nome ?? '', documento: dados.obra?.notaEm?.documento ?? '' },
    notasDeMaterial: comNota.filter((c) => c.tipo === 'material'),
    // As compras de serviço com nota e, depois, os pagamentos com nota anexada (estes contam só na folha).
    notasDeServico: [...comNota.filter((c) => c.tipo === 'servico'), ...doMes.notasDePagamento],
    comprasSemNota: doMes.compras.filter((c) => c.situacaoFiscal === 'sem-nota'),
    devolucoes: doMes.compras.filter((c) => c.devolvido > 0),
    folha: doMes.folha,
    vales: doMes.vales,
    pendencias,
    avisos,
    totais: totalizar(doMes),
    acumulado: totalizar(ateOMes),
  };
}

/**
 * Documento da coleção `fiscal` para guardar o material gerado de um mês.
 * @param {ReturnType<typeof materialDoMes>} material
 * @param {{novoId: () => string, agora: string, arquivos?: {pdf: string|null, csv: string|null}}} opcoes
 * @returns {import('./modelo.js').FiscalDoMes}
 */
export function documentoFiscal(material, opcoes) {
  return {
    id: opcoes.novoId(),
    obra: material.obra.id,
    mes: material.mes,
    totais: { ...material.totais, acumulado: { ...material.acumulado } },
    pendencias: material.pendencias.map((p) => ({ ...p })),
    avisos: (material.avisos || []).map((a) => ({ ...a })),
    arquivos: { pdf: opcoes.arquivos?.pdf ?? null, csv: opcoes.arquivos?.csv ?? null },
    criadoEm: opcoes.agora,
  };
}

/**
 * O material do mês em CSV: ponto e vírgula, valores em pt-BR, campos escapados.
 * A primeira linha é o cabeçalho fixo. O arquivo leva CPF: o nome dele nunca pode levar.
 * @param {ReturnType<typeof materialDoMes>} material
 * @param {{bom?: boolean}} [opcoes]
 * @returns {string}
 */
export function materialDoMesCsv(material, opcoes = {}) {
  const m = material;
  const observacao = (registro) => [
    registro.contaNaFolha ? CONTA_NA_FOLHA : '',
    registro.valorDiferente ? `valor da nota: ${valorParaCsv(registro.valorDaNota)}` : '',
    registro.simulado ? SELO_SIMULADO : '',
  ].filter(Boolean).join('; ');
  const linhaDaNota = (n) => [
    formatarDia(n.data), n.lojaNome, n.cnpj, n.numero, formatarDia(n.dataDaNota), rotulo('situacaoFiscal', n.situacaoFiscal),
    dinheiro(n.valor), observacao(n),
  ];
  const cabecalhoDeNota = ['Data da compra', 'Loja', 'CNPJ da loja', 'Número da nota', 'Data da nota', 'Situação', 'Valor', 'Observação'];
  const linhas = [
    [m.cabecalho],
    ['Obra', m.obra.nome],
    ['Mês', formatarMesCurto(m.mes)],
    ['Notas em nome de', m.notaEm.nome, m.notaEm.documento],
    [],
    ['Notas de material'],
    cabecalhoDeNota,
    ...m.notasDeMaterial.map(linhaDaNota),
    ['Soma das notas de material', '', '', '', '', '', dinheiro(m.totais.notasMaterial)],
    [],
    ['Notas de serviço'],
    ['Data', 'Loja ou pessoa', 'CNPJ da loja', 'Número da nota', 'Data da nota', 'Situação', 'Valor', 'Observação'],
    ...m.notasDeServico.map(linhaDaNota),
    ['Soma das notas de serviço (sem as que contam na folha)', '', '', '', '', '', dinheiro(m.totais.notasServico)],
    [],
    ['Compras sem nota'],
    cabecalhoDeNota,
    ...m.comprasSemNota.map(linhaDaNota),
    ['Soma das compras sem nota', '', '', '', '', '', dinheiro(m.totais.semNota)],
    [],
    ['Devoluções'],
    ['Data da compra', 'Loja', 'Valor devolvido'],
    ...m.devolucoes.map((d) => [formatarDia(d.data), d.lojaNome, dinheiro(d.devolvido)]),
    ['Soma das devoluções', '', dinheiro(m.totais.devolvido)],
    [],
    ['Folha'],
    [m.aviso],
    ['Data do pagamento', 'Nome', 'CPF', 'Valor do período', 'Vale descontado', 'Valor pago', 'Recibo', 'Observação'],
    ...m.folha.map((f) => [
      formatarDia(f.pagoEm), f.nome, f.cpf, dinheiro(f.bruto), dinheiro(f.vales), dinheiro(f.valor), rotulo('recibo', f.recibo), observacao(f),
    ]),
    ['Soma dos pagamentos', '', '', '', '', dinheiro(m.totais.pagamentos)],
    [],
    ['Vales e adiantamentos'],
    ['Data', 'Nome', 'CPF', 'Valor', 'Observação'],
    ...m.vales.map((v) => [formatarDia(v.dia), v.nome, v.cpf, dinheiro(v.valor), observacao(v)]),
    ['Soma dos vales e adiantamentos', '', '', dinheiro(m.totais.vales)],
    [],
    ['Pendências'],
    ['Tipo', 'Descrição'],
    ...m.pendencias.map((p) => [p.tipo, p.texto]),
    [],
    ['Avisos (não são pendência)'],
    ['Tipo', 'Descrição'],
    ...(m.avisos || []).map((a) => [a.tipo, a.texto]),
    [],
    ['Totais', 'Do mês', 'Acumulado até o mês'],
    ['Total de material', dinheiro(m.totais.material), dinheiro(m.acumulado.material)],
    ['Total de serviço', dinheiro(m.totais.servico), dinheiro(m.acumulado.servico)],
    ['Total da folha', dinheiro(m.totais.folha), dinheiro(m.acumulado.folha)],
    ['Total do mês', dinheiro(m.totais.total), dinheiro(m.acumulado.total)],
    [],
    ['Detalhe dos totais', 'Do mês', 'Acumulado até o mês'],
    ['Compras de material com nota', dinheiro(m.totais.notasMaterial), dinheiro(m.acumulado.notasMaterial)],
    ['Compras de serviço com nota', dinheiro(m.totais.notasServico), dinheiro(m.acumulado.notasServico)],
    ['Compras sem nota', dinheiro(m.totais.semNota), dinheiro(m.acumulado.semNota)],
    ['Devoluções (abatem)', dinheiro(m.totais.devolvido), dinheiro(m.acumulado.devolvido)],
    ['Pagamentos da equipe (valor pago)', dinheiro(m.totais.pagamentos), dinheiro(m.acumulado.pagamentos)],
    ['Vales e adiantamentos', dinheiro(m.totais.vales), dinheiro(m.acumulado.vales)],
  ];
  return montarCsv(linhas, opcoes);
}
