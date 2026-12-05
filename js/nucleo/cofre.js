// Cofre (área trancada): regras puras. Sem tela, sem banco, sem rede e sem cifra; o relógio e os ids chegam
// por parâmetro. A parte que decifra fica em js/cofre.js; a tela em js/telas/cofre.js.
//
// O que está aqui:
// - validarCofre: confere o arquivo conteudo/cofre.json antes de o app usar qualquer coisa dele;
// - urlDoCofreSegura: endereço relativo aceito para os arquivos cifrados;
// - registrosDoOrcamentoProjeto: o orçamento do projeto (formato orcamento-projeto-v1) vira os registros do app;
// - registrosDosDadosDeCompra: os dados de compra (formato dados-de-compra-v1) viram o campo `compras` da casa e
//   os fornecedores;
// - previstoRealizadoDoMes: o desembolso previsto do mês ao lado do realizado, pelas regras do "Material do mês".
// Todo texto que vem do cofre é texto de fora: aqui ele só é lido como texto e cortado no tamanho; a tela mostra
// sempre escapado.

import { paraCentavos } from './dinheiro.js';
import { ehMes } from './datas.js';
import { normalizar, vale } from './modelo.js';
import { materialDoMes } from './fiscal.js';
import { MINIMO_DE_ITERACOES } from './liberacao.js';

export { MINIMO_DE_ITERACOES };

/** Versão do arquivo do cofre que o app entende. */
export const VERSAO_DO_COFRE = 1;
/** Nome da derivação da chave da senha. */
export const NOME_DO_KDF = 'PBKDF2-SHA256';
/**
 * Maior número de iterações aceito: acima disso o aparelho ficaria parado tempo demais derivando a chave
 * (arquivo do cofre estragado ou mexido). É muito mais que o necessário.
 */
export const MAXIMO_DE_ITERACOES = 10000000;
/** Texto fixo cifrado em `confere`: decifrou e deu este texto, a senha está certa. */
export const TEXTO_DE_CONFERENCIA = 'goi-cofre';
/** Tamanho do iv do AES-GCM, em bytes. */
export const TAMANHO_DO_IV = 12;
/** Tamanho da chave de dados de cada item (AES-256), em bytes. */
export const TAMANHO_DA_CHAVE = 32;
/** Tamanho da etiqueta de autenticação do AES-GCM, em bytes (vem no fim do texto cifrado). */
export const TAMANHO_DA_ETIQUETA = 16;
/** Formatos de item json que o app sabe ler. */
export const FORMATOS_DO_COFRE = Object.freeze(['orcamento-projeto-v1', 'dados-de-compra-v1']);
/** Tipos de item. */
export const TIPOS_DE_ITEM = Object.freeze(['json', 'arquivos']);

const MAXIMO_DE_ITENS = 20;
const MAXIMO_DE_ARQUIVOS = 2000;
const MAXIMO_DE_LINHAS = 50000;
const MAXIMO_DE_ERROS = 30;
const TEXTO_CURTO = 200;
const TEXTO_LONGO = 2000;
const BASE64 = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const ID_DO_ITEM = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ID_DO_ARQUIVO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const NOME_DE_CAMPO = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const TIPO_MIME = /^[a-z]+\/[a-z0-9][a-z0-9.+-]{0,79}$/;
const NOME_DE_ARQUIVO = /^[^/\\:*?"<>|\u0000-\u001f]{1,120}$/;
// Endereço relativo: pedaços com letras, dígitos, ponto, hífen e sublinhado, separados por "/".
// Fica de fora: barra inicial, "..", esquema (http:, data:), barra invertida, espaço, "%", "?" e "#".
const URL_DO_COFRE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;
const NOMES_DOS_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const ehTexto = (valor) => typeof valor === 'string';
const ehNumero = (valor) => typeof valor === 'number' && Number.isFinite(valor);

/** Texto de fora, como texto: sem controle, sem espaço nas pontas e cortado no tamanho. */
function texto(valor, maximo = TEXTO_CURTO) {
  if (valor === null || valor === undefined) return '';
  if (typeof valor !== 'string' && typeof valor !== 'number') return '';
  return String(valor).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, maximo);
}

function textos(lista, maximo = TEXTO_CURTO, quantos = 50) {
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, quantos).map((linha) => texto(linha, maximo)).filter(Boolean);
}

/** Quantos bytes um texto base64 tem depois de lido. -1 quando não é base64. */
export function bytesDoBase64(valor) {
  if (!ehTexto(valor) || !valor || !BASE64.test(valor)) return -1;
  const sobra = valor.endsWith('==') ? 2 : valor.endsWith('=') ? 1 : 0;
  return (valor.length / 4) * 3 - sobra;
}

/**
 * Endereço relativo aceito para um arquivo do cofre (o arquivo cifrado de um item, ou um arquivo para baixar).
 * Relativo à pasta do app, sem "..", sem barra inicial, sem esquema.
 * @param {unknown} url
 * @returns {boolean}
 */
export function urlDoCofreSegura(url) {
  return ehTexto(url) && url.length <= TEXTO_CURTO && URL_DO_COFRE.test(url) && !url.split('/').some((p) => p === '.' || p === '..');
}

function conferirCifrado(nome, valor, erros, tamanhoDoDado = null) {
  if (!ehObjeto(valor)) {
    erros.push(`${nome}: falta`);
    return;
  }
  if (bytesDoBase64(valor.iv) !== TAMANHO_DO_IV) erros.push(`${nome}.iv: precisa de ${TAMANHO_DO_IV} bytes em base64`);
  const bytes = bytesDoBase64(valor.dado);
  if (tamanhoDoDado !== null ? bytes !== tamanhoDoDado : bytes <= TAMANHO_DA_ETIQUETA) erros.push(`${nome}.dado: tamanho inesperado`);
}

function conferirArquivoParaBaixar(arquivo, onde, erros, ids) {
  if (!ehObjeto(arquivo)) {
    erros.push(`${onde}: não é um objeto`);
    return;
  }
  if (!ehTexto(arquivo.id) || !ID_DO_ARQUIVO.test(arquivo.id)) erros.push(`${onde}.id: inválido`);
  else if (ids.has(arquivo.id)) erros.push(`${onde}.id: repetido`);
  else ids.add(arquivo.id);
  if (!ehTexto(arquivo.titulo) || !arquivo.titulo.trim() || arquivo.titulo.length > TEXTO_CURTO) erros.push(`${onde}.titulo: inválido`);
  if (!ehTexto(arquivo.nome) || !NOME_DE_ARQUIVO.test(arquivo.nome) || arquivo.nome.trim() !== arquivo.nome || /^\.+$/.test(arquivo.nome)) erros.push(`${onde}.nome: inválido`);
  if (!ehTexto(arquivo.tipoMime) || !TIPO_MIME.test(arquivo.tipoMime)) erros.push(`${onde}.tipoMime: inválido`);
  if (arquivo.grupo !== undefined && arquivo.grupo !== null && (!ehTexto(arquivo.grupo) || arquivo.grupo.length > TEXTO_CURTO)) erros.push(`${onde}.grupo: inválido`);
  if (arquivo.obra !== null && arquivo.obra !== undefined && (!ehTexto(arquivo.obra) || !arquivo.obra.trim() || arquivo.obra.length > 80)) erros.push(`${onde}.obra: inválida`);
  if (!Number.isSafeInteger(arquivo.tamanho) || arquivo.tamanho < 0) erros.push(`${onde}.tamanho: inválido`);
  if (!urlDoCofreSegura(arquivo.url)) erros.push(`${onde}.url: endereço não aceito`);
}

function conferirItem(item, i, erros, ids) {
  const onde = `itens[${i}]`;
  if (!ehObjeto(item)) {
    erros.push(`${onde}: não é um objeto`);
    return;
  }
  if (!ehTexto(item.id) || !ID_DO_ITEM.test(item.id)) erros.push(`${onde}.id: inválido`);
  else if (ids.has(item.id)) erros.push(`${onde}.id: repetido`);
  else ids.add(item.id);
  if (!TIPOS_DE_ITEM.includes(item.tipo)) {
    erros.push(`${onde}.tipo: desconhecido (${texto(item.tipo, 40) || 'vazio'})`);
    return;
  }
  conferirCifrado(`${onde}.chave`, item.chave, erros, TAMANHO_DA_CHAVE + TAMANHO_DA_ETIQUETA);
  if (item.tipo === 'json') {
    if (!FORMATOS_DO_COFRE.includes(item.formato)) erros.push(`${onde}.formato: desconhecido (${texto(item.formato, 40) || 'vazio'})`);
    if (!urlDoCofreSegura(item.arquivo)) erros.push(`${onde}.arquivo: endereço não aceito`);
    if (!ehTexto(item.campoIv) || !NOME_DE_CAMPO.test(item.campoIv)) erros.push(`${onde}.campoIv: inválido`);
    if (!ehTexto(item.campoDado) || !NOME_DE_CAMPO.test(item.campoDado)) erros.push(`${onde}.campoDado: inválido`);
    if (item.campoIv === item.campoDado) erros.push(`${onde}: campoIv e campoDado iguais`);
    return;
  }
  if (item.ivNoComeco !== TAMANHO_DO_IV) erros.push(`${onde}.ivNoComeco: precisa ser ${TAMANHO_DO_IV}`);
  if (!Array.isArray(item.arquivos)) {
    erros.push(`${onde}.arquivos: falta a lista`);
    return;
  }
  if (item.arquivos.length > MAXIMO_DE_ARQUIVOS) {
    erros.push(`${onde}.arquivos: mais de ${MAXIMO_DE_ARQUIVOS}`);
    return;
  }
  const idsDosArquivos = new Set();
  item.arquivos.forEach((arquivo, j) => conferirArquivoParaBaixar(arquivo, `${onde}.arquivos[${j}]`, erros, idsDosArquivos));
}

/**
 * Confere o arquivo do cofre (conteudo/cofre.json). O app só usa um cofre que passou por aqui.
 * O cofre vazio do repositório ({versao: 1, itens: []}) é válido e vazio: com ele o cofre não aparece.
 * Cofre com item de tipo ou formato desconhecido, iterações abaixo de 600 mil ou endereço fora do combinado
 * é recusado por inteiro.
 * @param {unknown} cofre
 * @returns {{ok: boolean, vazio: boolean, erros: string[]}}
 */
export function validarCofre(cofre) {
  const erros = [];
  if (!ehObjeto(cofre)) return { ok: false, vazio: false, erros: ['o cofre não é um objeto'] };
  if (cofre.versao !== VERSAO_DO_COFRE) erros.push(`versao: o app entende só a versão ${VERSAO_DO_COFRE}`);
  if (!Array.isArray(cofre.itens)) erros.push('itens: falta a lista');
  if (erros.length) return { ok: false, vazio: false, erros };
  if (cofre.itens.length === 0) return { ok: true, vazio: true, erros: [] };
  if (cofre.itens.length > MAXIMO_DE_ITENS) return { ok: false, vazio: false, erros: [`itens: mais de ${MAXIMO_DE_ITENS}`] };

  const kdf = cofre.kdf;
  if (!ehObjeto(kdf)) {
    erros.push('kdf: falta');
  } else {
    if (kdf.nome !== NOME_DO_KDF) erros.push(`kdf.nome: o app entende só ${NOME_DO_KDF}`);
    if (!Number.isSafeInteger(kdf.iteracoes) || kdf.iteracoes < MINIMO_DE_ITERACOES) erros.push(`kdf.iteracoes: precisa de pelo menos ${MINIMO_DE_ITERACOES}`);
    else if (kdf.iteracoes > MAXIMO_DE_ITERACOES) erros.push(`kdf.iteracoes: acima de ${MAXIMO_DE_ITERACOES}`);
    if (bytesDoBase64(kdf.sal) < 16) erros.push('kdf.sal: precisa de pelo menos 16 bytes em base64');
  }
  conferirCifrado('confere', cofre.confere, erros);
  const ids = new Set();
  cofre.itens.forEach((item, i) => conferirItem(item, i, erros, ids));
  return erros.length ? { ok: false, vazio: false, erros: erros.slice(0, MAXIMO_DE_ERROS) } : { ok: true, vazio: false, erros: [] };
}

/**
 * Resumo do cofre publicado, sem nada secreto: quantos itens, quais e quantos arquivos para baixar.
 * Serve para o app saber se mostra a entrada "Cofre" sem ler o arquivo de novo.
 * @param {object} cofre cofre que passou por validarCofre
 * @returns {{itens: number, ids: string[], arquivos: number}}
 */
export function resumoDoCofre(cofre) {
  const itens = ehObjeto(cofre) && Array.isArray(cofre.itens) ? cofre.itens : [];
  return {
    itens: itens.length,
    ids: itens.map((item) => (ehObjeto(item) && ehTexto(item.id) ? item.id : '')).filter(Boolean),
    arquivos: itens.reduce((soma, item) => soma + (ehObjeto(item) && Array.isArray(item.arquivos) ? item.arquivos.length : 0), 0),
  };
}

// ───────────────────────── orçamento do projeto ─────────────────────────

/**
 * Mês do orçamento do projeto ('jan/27', 'jan/2027' ou '2027-01') no formato do app ('2027-01'). null se não der.
 * @param {unknown} valor
 * @returns {string|null}
 */
export function mesDoCofre(valor) {
  if (!ehTexto(valor)) return null;
  const limpo = valor.trim().toLowerCase();
  if (ehMes(limpo)) return limpo;
  const m = /^([a-zç]{3})[./ -]?(\d{2}|\d{4})$/.exec(limpo);
  if (!m) return null;
  const numero = NOMES_DOS_MESES.indexOf(m[1]);
  if (numero < 0) return null;
  const ano = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  const mes = `${ano}-${String(numero + 1).padStart(2, '0')}`;
  return ehMes(mes) ? mes : null;
}

/** Reais com casas decimais (número ou texto numérico) em centavos. null/vazio vale 0. undefined se não der. */
function centavosDe(valor) {
  if (valor === null || valor === undefined || valor === '') return 0;
  if (ehNumero(valor)) return paraCentavos(valor) ?? undefined;
  if (ehTexto(valor)) {
    const lido = paraCentavos(valor.trim());
    if (lido !== null) return lido;
    const numero = Number(valor.trim());
    return Number.isFinite(numero) ? (paraCentavos(numero) ?? undefined) : undefined;
  }
  return undefined;
}

function quantidadeDe(valor) {
  if (valor === null || valor === undefined || valor === '') return 0;
  const numero = ehNumero(valor) ? valor : (ehTexto(valor) ? Number(valor.trim().replace(',', '.')) : NaN);
  if (!Number.isFinite(numero)) return undefined;
  return Math.round(numero * 10000) / 10000;
}

function valoresDoMes(lista, meses, onde, erros) {
  if (lista === undefined || lista === null) return meses.map(() => 0);
  if (!Array.isArray(lista)) {
    erros.push(`${onde}: os valores dos meses não são uma lista`);
    return null;
  }
  if (lista.length > meses.length) {
    erros.push(`${onde}: mais valores do que meses`);
    return null;
  }
  const saida = meses.map((_, i) => centavosDe(lista[i]));
  if (saida.some((v) => v === undefined)) {
    erros.push(`${onde}: valor do mês que não é número`);
    return null;
  }
  return saida;
}

function linhasDe(dados, campo, erros, obrigatorio = false) {
  const lista = dados[campo];
  if (lista === undefined || lista === null) {
    if (obrigatorio) erros.push(`${campo}: falta`);
    return [];
  }
  if (!Array.isArray(lista)) {
    erros.push(`${campo}: não é uma lista`);
    return [];
  }
  if (lista.length > MAXIMO_DE_LINHAS) {
    erros.push(`${campo}: linhas demais`);
    return [];
  }
  return lista;
}

const ORIGENS_DA_LINHA = Object.freeze({ M: 'medido', E: 'estimado' });

/** Id do orçamento do projeto de uma casa. */
export function idDoOrcamentoProjeto(casa) {
  return `orcamento-projeto-${casa}`;
}

/** Id da linha `n` (a partir de 1) do orçamento do projeto de uma casa: fixo, para abrir de novo não duplicar. */
export function idDaLinhaDoOrcamento(casa, n) {
  return `orcamento-linha-${casa}-${n}`;
}

/** Id do registro de controle do cofre de uma casa. */
export function idDoCofre(casa) {
  return `cofre-${casa}`;
}

/**
 * Obras ligadas a uma frente de serviço: as que têm uma curva do cronograma com o mesmo nome
 * (sem diferença de acento, maiúscula ou espaço).
 * @param {string} frente
 * @param {Array<{id: string, curvas?: Array<{nome: string}>, removido?: boolean}>} obras
 * @returns {string[]} ids das obras
 */
export function obrasDaFrente(frente, obras) {
  const alvo = normalizar(frente);
  if (!alvo) return [];
  return (obras || [])
    .filter((obra) => vale(obra) && Array.isArray(obra.curvas) && obra.curvas.some((curva) => curva && normalizar(curva.nome) === alvo))
    .map((obra) => obra.id);
}

/**
 * O orçamento do projeto (formato orcamento-projeto-v1, já decifrado) vira os registros do app.
 * Valores em reais com casas decimais viram centavos. Nada aqui é exemplo: são os valores do projeto.
 * - frentes: a união das frentes do cronograma (crono, valores por mês) e das frentes com material e mão de obra
 *   (porobra), na ordem em que aparecem; o total da frente é o de porobra (senão o do crono). Cada frente leva as
 *   obras ligadas pelo nome da curva do cronograma.
 * - total: a soma das frentes (sem frentes, a dos pacotes; sem pacotes, a do desembolso).
 * - riscos: a primeira linha de `risco` é o cabeçalho (fica em cabecalhoDosRiscos); números viram centavos.
 * - linhas: uma por linha de serviço, com id fixo por casa e posição.
 * @param {unknown} dados
 * @param {{casa: string, obras?: object[], novoId?: () => string, agora?: string}} opcoes
 * @returns {{ok: true, orcamentoProjeto: object, orcamentoLinhas: object[]} | {ok: false, erros: string[]}}
 */
export function registrosDoOrcamentoProjeto(dados, opcoes = {}) {
  const { casa, obras = [] } = opcoes;
  if (!ehTexto(casa) || !casa) return { ok: false, erros: ['falta a casa'] };
  if (!ehObjeto(dados)) return { ok: false, erros: ['o orçamento do projeto não é um objeto'] };
  const erros = [];

  if (!Array.isArray(dados.meses)) erros.push('meses: falta a lista');
  const meses = Array.isArray(dados.meses) ? dados.meses.map(mesDoCofre) : [];
  if (meses.some((m) => m === null)) erros.push('meses: mês que não dá para ler');
  if (new Set(meses).size !== meses.length) erros.push('meses: mês repetido');
  if (erros.length) return { ok: false, erros };

  // Frentes: crono (por mês) e porobra (material, mão de obra e total), juntas pelo nome.
  const frentes = new Map();
  const frenteDe = (nome) => {
    const chave = normalizar(nome);
    if (!frentes.has(chave)) frentes.set(chave, { nome: texto(nome), material: 0, maoDeObra: 0, total: 0, noMes: meses.map(() => 0), obras: obrasDaFrente(nome, obras), temTotal: false });
    return frentes.get(chave);
  };
  linhasDe(dados, 'crono', erros).forEach((linha, i) => {
    if (!Array.isArray(linha) || !texto(linha[0])) return erros.push(`crono[${i}]: linha sem frente`);
    const total = centavosDe(linha[1]);
    const noMes = valoresDoMes(linha[2], meses, `crono[${i}]`, erros);
    if (total === undefined) return erros.push(`crono[${i}]: total que não é número`);
    if (!noMes) return undefined;
    const frente = frenteDe(linha[0]);
    frente.noMes = frente.noMes.map((v, j) => v + noMes[j]);
    if (!frente.temTotal) frente.total += total;
    return undefined;
  });
  linhasDe(dados, 'porobra', erros).forEach((linha, i) => {
    if (!Array.isArray(linha) || !texto(linha[0])) return erros.push(`porobra[${i}]: linha sem frente`);
    const [material, maoDeObra, total] = [centavosDe(linha[1]), centavosDe(linha[2]), centavosDe(linha[3])];
    if ([material, maoDeObra, total].includes(undefined)) return erros.push(`porobra[${i}]: valor que não é número`);
    const frente = frenteDe(linha[0]);
    if (!frente.temTotal) frente.total = 0;
    frente.material += material;
    frente.maoDeObra += maoDeObra;
    frente.total += total;
    frente.temTotal = true;
    return undefined;
  });

  const pacotes = [];
  linhasDe(dados, 'pac', erros).forEach((linha, i) => {
    if (!Array.isArray(linha) || !texto(linha[0])) return erros.push(`pac[${i}]: linha sem nome`);
    const total = centavosDe(linha[1]);
    const noMes = valoresDoMes(linha[2], meses, `pac[${i}]`, erros);
    if (total === undefined) return erros.push(`pac[${i}]: total que não é número`);
    if (noMes) pacotes.push({ nome: texto(linha[0]), total, noMes });
    return undefined;
  });

  const desembolso = [];
  linhasDe(dados, 'des', erros).forEach((linha, i) => {
    const mes = Array.isArray(linha) ? mesDoCofre(linha[0]) : null;
    if (!mes) return erros.push(`des[${i}]: mês que não dá para ler`);
    const valores = [1, 2, 3, 4].map((j) => centavosDe(linha[j]));
    if (valores.includes(undefined)) return erros.push(`des[${i}]: valor que não é número`);
    if (desembolso.some((d) => d.mes === mes)) return erros.push(`des[${i}]: mês repetido`);
    const [valor, acumulado, material, maoDeObra] = valores;
    desembolso.push({ mes, valor, acumulado, material, maoDeObra });
    return undefined;
  });
  desembolso.sort((a, b) => a.mes.localeCompare(b.mes));

  const linhasDoRisco = linhasDe(dados, 'risco', erros);
  const cabecalhoDosRiscos = Array.isArray(linhasDoRisco[0]) ? linhasDoRisco[0].map((v) => texto(v)) : [];
  const riscos = [];
  linhasDoRisco.slice(1).forEach((linha, i) => {
    if (!Array.isArray(linha) || !texto(linha[0], TEXTO_LONGO)) return erros.push(`risco[${i + 1}]: linha sem texto`);
    const colunas = linha.slice(1, 12).map((v) => {
      if (v === null || v === undefined || v === '') return null;
      if (ehNumero(v)) return paraCentavos(v);
      return texto(v, TEXTO_LONGO);
    });
    riscos.push({ texto: texto(linha[0], TEXTO_LONGO), colunas });
    return undefined;
  });

  const orcamentoLinhas = [];
  linhasDe(dados, 'linhas', erros).forEach((linha, i) => {
    if (!Array.isArray(linha)) return erros.push(`linhas[${i}]: não é uma lista`);
    const servico = texto(linha[3], TEXTO_LONGO);
    if (!servico) return erros.push(`linhas[${i}]: sem serviço`);
    const quantidade = quantidadeDe(linha[5]);
    const precos = [7, 8, 9, 10].map((j) => centavosDe(linha[j]));
    if (quantidade === undefined || precos.includes(undefined)) return erros.push(`linhas[${i}]: valor que não é número`);
    const [precoMaterial, precoMaoDeObra, totalMaterial, totalMaoDeObra] = precos;
    const letra = texto(linha[6], 10).toUpperCase();
    orcamentoLinhas.push({
      id: idDaLinhaDoOrcamento(casa, orcamentoLinhas.length + 1),
      casa,
      frente: texto(linha[0]),
      pacote: texto(linha[1]),
      etapa: texto(linha[2]),
      servico,
      unidade: texto(linha[4], 20),
      quantidade,
      origem: ORIGENS_DA_LINHA[letra] || 'outro',
      precoMaterial,
      precoMaoDeObra,
      totalMaterial,
      totalMaoDeObra,
      doCofre: true,
    });
    return undefined;
  });

  if (erros.length) return { ok: false, erros: erros.slice(0, MAXIMO_DE_ERROS) };
  const listaDeFrentes = [...frentes.values()].map(({ temTotal, ...frente }) => frente);
  const somar = (lista, campo) => lista.reduce((soma, item) => soma + item[campo], 0);
  let total = somar(listaDeFrentes, 'total');
  if (!listaDeFrentes.length) total = pacotes.length ? somar(pacotes, 'total') : somar(desembolso, 'valor');
  return {
    ok: true,
    orcamentoProjeto: {
      id: idDoOrcamentoProjeto(casa),
      casa,
      meses,
      total,
      frentes: listaDeFrentes,
      pacotes,
      desembolso,
      riscos,
      cabecalhoDosRiscos,
      doCofre: true,
    },
    orcamentoLinhas,
  };
}

// ───────────────────────── dados de compra ─────────────────────────

function bloco(valor, onde, erros, comObs = false) {
  if (valor === undefined || valor === null) return comObs ? { titulo: '', linhas: [], obs: '' } : { titulo: '', linhas: [] };
  if (!ehObjeto(valor)) {
    erros.push(`${onde}: não é um objeto`);
    return null;
  }
  const saida = { titulo: texto(valor.titulo), linhas: textos(valor.linhas) };
  if (comObs) saida.obs = texto(valor.obs, TEXTO_LONGO);
  return saida;
}

function listaDeTextos(valor, onde, erros) {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) {
    erros.push(`${onde}: não é uma lista`);
    return [];
  }
  return textos(valor, TEXTO_LONGO);
}

/**
 * Os dados de compra (formato dados-de-compra-v1, já decifrado) viram o campo `compras` da casa e os fornecedores
 * da lista de lojas do titular (origem 'titular', WhatsApp vazio, marca doCofre). O campo `lib` é ignorado.
 * Fornecedor sem nome fica de fora; o repetido (mesmo nome e mesmo CNPJ) entra uma vez só.
 * @param {unknown} dados
 * @param {{casa: string, novoId: () => string, agora?: string}} opcoes
 * @returns {{ok: true, compras: object, fornecedores: object[], ignorados: number} | {ok: false, erros: string[]}}
 */
export function registrosDosDadosDeCompra(dados, opcoes = {}) {
  const { casa, novoId } = opcoes;
  if (!ehTexto(casa) || !casa) return { ok: false, erros: ['falta a casa'] };
  if (typeof novoId !== 'function') return { ok: false, erros: ['falta o gerador de ids'] };
  if (!ehObjeto(dados)) return { ok: false, erros: ['os dados de compra não são um objeto'] };
  const erros = [];
  let comprador = { nome: '', linhas: [] };
  if (ehObjeto(dados.comprador)) comprador = { nome: texto(dados.comprador.nome), linhas: textos(dados.comprador.linhas) };
  else if (dados.comprador !== undefined && dados.comprador !== null) erros.push('comprador: não é um objeto');
  const entrega = bloco(dados.entrega, 'entrega', erros, true);
  const faturamento = bloco(dados.faturamento, 'faturamento', erros);
  const assinatura = listaDeTextos(dados.assinatura, 'assinatura', erros);
  const instrucoesPedido = listaDeTextos(dados.instrOC, 'instrOC', erros);
  const instrucoesCotacao = listaDeTextos(dados.instrCOT, 'instrCOT', erros);
  if (dados.rodape !== undefined && dados.rodape !== null && !ehTexto(dados.rodape)) erros.push('rodape: não é texto');
  let numeroInicialCotacao = 1;
  if (dados.seqBase !== undefined && dados.seqBase !== null) {
    if (!ehObjeto(dados.seqBase)) erros.push('seqBase: não é um objeto');
    else if (dados.seqBase.cotacoes !== undefined && dados.seqBase.cotacoes !== null) {
      const n = Number(dados.seqBase.cotacoes);
      if (!Number.isSafeInteger(n) || n < 0) erros.push('seqBase.cotacoes: não é um número inteiro');
      else numeroInicialCotacao = Math.max(1, n);
    }
  }
  if (dados.fornecedores !== undefined && dados.fornecedores !== null && !Array.isArray(dados.fornecedores)) erros.push('fornecedores: não é uma lista');
  if (erros.length) return { ok: false, erros };

  const fornecedores = [];
  const vistos = new Set();
  let ignorados = 0;
  for (const f of (dados.fornecedores || []).slice(0, 2000)) {
    const nome = ehObjeto(f) ? texto(f.nome) : '';
    if (!nome) {
      ignorados += 1;
      continue;
    }
    const documento = texto(f.cnpj, 40);
    const chave = chaveDoFornecedor({ nome, documento });
    if (vistos.has(chave)) {
      ignorados += 1;
      continue;
    }
    vistos.add(chave);
    fornecedores.push({
      id: novoId(),
      casa,
      obra: null,
      nome,
      whatsapp: '',
      categorias: [],
      origem: 'titular',
      indicadoPor: null,
      indicadoPorNome: '',
      distanciaKm: null,
      avaliacao: null,
      pedidoMinimo: null,
      exemplo: false,
      documento,
      endereco: texto(f.end),
      cidade: texto(f.cidade, 80),
      contato: texto(f.ac),
      email: texto(f.email, 120),
      doCofre: true,
    });
  }
  return {
    ok: true,
    compras: {
      comprador,
      entrega,
      faturamento,
      assinatura,
      rodape: texto(dados.rodape, TEXTO_LONGO),
      instrucoesPedido,
      instrucoesCotacao,
      numeroInicialCotacao,
    },
    fornecedores,
    ignorados,
  };
}

/**
 * Chave para saber se um fornecedor já está na lista (mesmo nome e mesmo CNPJ, sem pontuação).
 * @param {{nome?: string, documento?: string}} fornecedor
 * @returns {string}
 */
export function chaveDoFornecedor(fornecedor) {
  return `${normalizar(fornecedor && fornecedor.nome)}|${String((fornecedor && fornecedor.documento) || '').replace(/\D/g, '')}`;
}

// ───────────────────────── previsto × realizado ─────────────────────────

/**
 * Previsto × realizado do empreendimento em um mês.
 * - Previsto: o desembolso do mês no orçamento do projeto (valor, material, mão de obra e acumulado).
 * - Realizado: compras e pagamentos de todas as obras da casa no mês, pelas regras do "Material do mês"
 *   (materialDoMes): material − devoluções, serviço e folha (pagamentos pagos no mês, valor líquido, mais os
 *   vales do mês, quando vierem em opcoes.vales). O acumulado é tudo até o fim do mês.
 * Quem chama passa só as compras e os pagamentos das obras da casa.
 * @param {object|null} orcamentoProjeto registro do orçamento do projeto (ou null)
 * @param {object[]} compras
 * @param {object[]} pagamentos
 * @param {string} mes 'AAAA-MM'
 * @param {{vales?: object[]}} [opcoes]
 * @returns {{mes: string,
 *   previsto: {valor: number, material: number, maoDeObra: number, acumulado: number}|null,
 *   realizado: {material: number, servico: number, folha: number, total: number, acumulado: number},
 *   diferenca: number|null, mesesDoPrevisto: string[]}}
 *   diferenca: realizado − previsto (positivo: gastou mais que o previsto); null sem previsto no mês.
 */
export function previstoRealizadoDoMes(orcamentoProjeto, compras, pagamentos, mes, opcoes = {}) {
  if (!ehMes(mes)) throw new Error(`mês inválido: ${String(mes)}`);
  const desembolso = ehObjeto(orcamentoProjeto) && Array.isArray(orcamentoProjeto.desembolso) ? orcamentoProjeto.desembolso : [];
  const doMes = desembolso.find((d) => ehObjeto(d) && d.mes === mes) || null;
  const material = materialDoMes({ compras: compras || [], pagamentos: pagamentos || [], vales: opcoes.vales || [], equipe: [] }, mes);
  const realizado = {
    material: material.totais.material,
    servico: material.totais.servico,
    folha: material.totais.folha,
    total: material.totais.total,
    acumulado: material.acumulado.total,
  };
  const previsto = doMes
    ? { valor: doMes.valor || 0, material: doMes.material || 0, maoDeObra: doMes.maoDeObra || 0, acumulado: doMes.acumulado || 0 }
    : null;
  return {
    mes,
    previsto,
    realizado,
    diferenca: previsto ? realizado.total - previsto.valor : null,
    mesesDoPrevisto: desembolso.filter((d) => ehObjeto(d) && ehMes(d.mes)).map((d) => d.mes),
  };
}

// ───────────────────────── obras e arquivos ─────────────────────────

/**
 * Frentes do orçamento do projeto que tocam uma obra, com as outras obras que dividem cada frente.
 * Frente sem obra fica só no empreendimento (não entra aqui).
 * @param {object} orcamentoProjeto
 * @param {string} obraId
 * @returns {Array<{nome: string, material: number, maoDeObra: number, total: number, noMes: number[], obras: string[], outras: string[]}>}
 */
export function frentesDaObra(orcamentoProjeto, obraId) {
  const frentes = ehObjeto(orcamentoProjeto) && Array.isArray(orcamentoProjeto.frentes) ? orcamentoProjeto.frentes : [];
  return frentes
    .filter((f) => ehObjeto(f) && Array.isArray(f.obras) && f.obras.includes(obraId))
    .map((f) => ({ ...f, outras: f.obras.filter((id) => id !== obraId) }));
}

/**
 * Busca e filtro das linhas de serviço: texto em frente, pacote, etapa, serviço ou unidade (sem diferença de
 * acento e maiúscula) e, se vier, só uma frente.
 * @param {object[]} linhas
 * @param {{busca?: string, frente?: string}} [filtro]
 * @returns {object[]}
 */
export function filtrarLinhas(linhas, filtro = {}) {
  const busca = normalizar(filtro.busca);
  const frente = filtro.frente ? normalizar(filtro.frente) : '';
  return (linhas || []).filter((l) => {
    if (!vale(l)) return false;
    if (frente && normalizar(l.frente) !== frente) return false;
    if (!busca) return true;
    return normalizar([l.frente, l.pacote, l.etapa, l.servico, l.unidade].join(' ')).includes(busca);
  });
}

/**
 * Arquivos para baixar de uma obra: os do cofre cujo `obra` é o código da obra no pacote, e os sem obra
 * (do empreendimento todo).
 * @param {Array<{obra: string|null}>} arquivos
 * @param {{codigo?: string}|null} obra
 * @returns {{daObra: object[], gerais: object[]}}
 */
export function arquivosDaObra(arquivos, obra) {
  const lista = Array.isArray(arquivos) ? arquivos : [];
  const codigo = obra && ehTexto(obra.codigo) ? obra.codigo : null;
  return {
    daObra: codigo ? lista.filter((a) => a && a.obra === codigo) : [],
    gerais: lista.filter((a) => a && (a.obra === null || a.obra === undefined)),
  };
}
