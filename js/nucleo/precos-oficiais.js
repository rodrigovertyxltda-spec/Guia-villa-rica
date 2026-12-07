// Preço de referência pública por UF e mês (dados/precos-oficiais/), guardado AO LADO do preço de loja.
// O app tem dois preços: o de loja (dados/precos-exemplo.json hoje; depois o que a pessoa cotar) e a referência
// pública do estado da obra. Na junção do MVP, a referência entra no total do Resumo e da aba Orçamento (no padrão
// médio), etapa por etapa, pela conta de js/nucleo/orcamento-referencia.js, que usa as regras daqui; o preço de loja
// da obra inteira continua ao lado. Nada daqui escolhe ou recomenda: a comparação com a loja é só para a tela
// explicar a diferença.
//
// Formato dos arquivos: docs/precos-oficiais.md. Resumo do que se lê aqui:
// - <UF>.json: { uf, mes, aConferirNaFonteOficial, referencia: { fonteId, regime, lidoDe, mes, origemInformada },
//   servicos: { [servico]: { unidade, custo, composicoes, material?, maoDeObra?, equipamento?, parteDeOutroEstado?,
//   deOutroEstado? } }, semPreco?: [servico], custoMedioM2?: {...}, cub?: {...} } — custo já na unidade do app;
// - de-para.json: { servicos: { [servico]: { unidade, composicoes, fator?, confianca, nota } | { unidade,
//   semEquivalente: true, motivo } } }.
//
// Regra pura: não lê relógio, rede, banco nem tela; recebe os arquivos por parâmetro. Dinheiro em centavos inteiros
// (js/nucleo/dinheiro.js). Texto de tela sem nome de tabela, de empresa ou de sindicato, sem lei, norma nem prazo.

import { arredondar, vezes, somar } from './dinheiro.js';
import { ehMes, formatarMes } from './datas.js';

/** As 27 UFs, na ordem dos arquivos. */
export const UFS = Object.freeze([
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]);

/** Confiança da equivalência entre o serviço do app e a referência (de-para). */
export const CONFIANCAS = Object.freeze(['alta', 'media', 'baixa']);

/** Por que um serviço ficou sem referência. */
export const MOTIVOS = Object.freeze({
  // a obra não tem estado preenchido (UF vazia ou fora das 27): não dá para saber qual tabela usar
  obraSemUf: 'obra-sem-uf',
  // a UF é uma das 27, mas o aparelho não tem o arquivo dela
  ufSemDado: 'uf-sem-dado',
  semEquivalente: 'sem-equivalente',
  semPrecoNoMes: 'sem-preco-no-mes',
  unidadeDiferente: 'unidade-diferente',
  servicoDesconhecido: 'servico-desconhecido',
  semMedida: 'sem-medida',
});

/** Textos fixos para a tela (sem nome de tabela, de empresa ou de sindicato; sem lei, norma, prazo). */
export const TEXTOS = Object.freeze({
  referencia: 'Preço de referência de tabela pública de custos de obra',
  naoECotacao: 'Não é cotação da sua loja.',
  aConferir: 'A conferir na fonte oficial.',
  limites: 'É preço de obra grande: sem frete, sem a margem da loja do bairro e sem lucro do construtor. A mão de obra entra com os encargos, que não é a diária combinada com o pedreiro.',
  outroEstado: 'Preço de outro estado: este estado não teve coleta para parte deste serviço.',
  confiancaBaixa: 'A referência é de um serviço parecido: serve só para a ordem de grandeza.',
  // para a obra inteira (explicacaoDaReferenciaDaObra)
  soEtapasComReferencia: 'A referência conta só as etapas que têm serviço parecido na tabela pública; a comparação, só as que também têm preço de loja.',
  confiancaBaixaNaObra: 'Em parte das etapas, a referência é de um serviço parecido: serve só para a ordem de grandeza.',
  outroEstadoNaObra: 'Em parte das etapas, o preço é de outro estado: este estado não teve coleta para parte do serviço.',
  nenhumaEtapa: 'Nenhuma etapa desta obra tem referência pública ainda.',
  semReferencia: {
    'obra-sem-uf': 'A obra ainda não tem o estado preenchido. Sem o estado, não há referência pública para mostrar.',
    'uf-sem-dado': 'Ainda não há referência pública para este estado.',
    'sem-equivalente': 'Este serviço não tem referência pública parecida. O valor segue o preço de loja.',
    'sem-preco-no-mes': 'A tabela pública não trouxe preço deste serviço neste mês.',
    'unidade-diferente': 'A referência pública deste serviço é medida de outro jeito. O valor segue o preço de loja.',
    'servico-desconhecido': 'Este serviço não tem referência pública.',
    'sem-medida': 'Esta etapa ainda não tem medida.',
  },
});

const FORMATO_DE_CHAVE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const FORMATO_DE_CODIGO = /^[0-9]{1,9}$/;
const FORMATO_DE_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;
const MAXIMO_DE_SERVICOS = 1000;
// R$ 10 milhões por unidade de serviço: acima disso o arquivo está errado.
const MAXIMO_DE_CENTAVOS = 1e9;

const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const ehCentavos = (v, minimo = 0) => Number.isSafeInteger(v) && v >= minimo && v <= MAXIMO_DE_CENTAVOS;
const textoCurto = (v, maximo) => typeof v === 'string' && v.trim() !== '' && v.length <= maximo;

/**
 * UF escrita de qualquer jeito ('sp', ' SP ') → 'SP', ou null se não for uma das 27.
 * @param {unknown} uf
 * @returns {string|null}
 */
export function ufValida(uf) {
  if (typeof uf !== 'string') return null;
  const limpa = uf.trim().toUpperCase();
  return UFS.includes(limpa) ? limpa : null;
}

function congelar(objeto) {
  for (const valor of Object.values(objeto)) if (valor && typeof valor === 'object' && !Object.isFrozen(valor)) congelar(valor);
  return Object.freeze(objeto);
}

function lerServico(chave, s) {
  if (!FORMATO_DE_CHAVE.test(chave)) return { erro: `serviço com nome fora do formato: ${chave.slice(0, 60)}` };
  if (!ehObjeto(s)) return { erro: `${chave}: não é um objeto` };
  if (!textoCurto(s.unidade, 12)) return { erro: `${chave}: unidade` };
  if (!ehCentavos(s.custo, 1)) return { erro: `${chave}: custo em centavos inteiros, maior que zero` };
  const linha = { unidade: s.unidade, custo: s.custo };
  if (s.composicoes !== undefined) {
    if (!ehObjeto(s.composicoes)) return { erro: `${chave}: composições` };
    const composicoes = {};
    for (const [codigo, valor] of Object.entries(s.composicoes)) {
      if (!FORMATO_DE_CODIGO.test(codigo) || !ehCentavos(valor)) return { erro: `${chave}: composição ${codigo.slice(0, 12)}` };
      composicoes[codigo] = valor;
    }
    linha.composicoes = composicoes;
  }
  const partes = ['material', 'maoDeObra', 'equipamento'];
  const quantas = partes.filter((p) => s[p] !== undefined).length;
  if (quantas > 0) {
    if (quantas !== partes.length || !partes.every((p) => ehCentavos(s[p]))) return { erro: `${chave}: material, mão de obra e equipamento vêm juntos, em centavos` };
    if (s.material + s.maoDeObra + s.equipamento !== s.custo) return { erro: `${chave}: as partes não somam o custo` };
    for (const p of partes) linha[p] = s[p];
  }
  if (s.parteDeOutroEstado !== undefined) {
    const p = s.parteDeOutroEstado;
    if (typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 100) return { erro: `${chave}: parte de outro estado entre 0 e 100` };
    linha.parteDeOutroEstado = p;
  }
  if (s.deOutroEstado !== undefined) {
    if (!ehObjeto(s.deOutroEstado)) return { erro: `${chave}: de outro estado` };
    const deOutro = {};
    for (const [codigo, p] of Object.entries(s.deOutroEstado)) {
      if (!FORMATO_DE_CODIGO.test(codigo) || typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 100) return { erro: `${chave}: de outro estado ${codigo.slice(0, 12)}` };
      deOutro[codigo] = p;
    }
    linha.deOutroEstado = deOutro;
  }
  return { linha };
}

function lerCustoMedio(m) {
  if (!ehObjeto(m) || !ehMes(m.mes) || !ehCentavos(m.total, 1)) return null;
  if (m.fonteId !== undefined && !(typeof m.fonteId === 'string' && FORMATO_DE_ID.test(m.fonteId))) return null;
  const bloco = { fonteId: m.fonteId ?? null, regime: typeof m.regime === 'string' ? m.regime.slice(0, 40) : null, mes: m.mes, total: m.total };
  for (const p of ['material', 'maoDeObra']) {
    if (m[p] === undefined) continue;
    if (!ehCentavos(m[p])) return null;
    bloco[p] = m[p];
  }
  return bloco;
}

function lerCub(c) {
  if (!ehObjeto(c) || !ehMes(c.mes)) return null;
  if (c.fonteId !== undefined && !(typeof c.fonteId === 'string' && FORMATO_DE_ID.test(c.fonteId))) return null;
  if (!['baixo', 'normal', 'alto'].every((p) => ehCentavos(c[p], 1))) return null;
  if (!(c.baixo <= c.normal && c.normal <= c.alto)) return null;
  return { fonteId: c.fonteId ?? null, regime: typeof c.regime === 'string' ? c.regime.slice(0, 40) : null, mes: c.mes, baixo: c.baixo, normal: c.normal, alto: c.alto };
}

// Cópias limpas feitas aqui (congeladas): passam direto, sem conferir de novo.
const NORMALIZADOS = new WeakSet();

/**
 * Confere o arquivo de uma UF (o do pacote, o que veio do servidor ou a cópia guardada no aparelho).
 * Qualquer coisa fora do formato recusa o arquivo inteiro: o app fica com o outro arquivo (ou só com o preço de loja).
 * Devolve uma cópia limpa e congelada, só com os campos conhecidos (campo novo que o servidor mandar é ignorado).
 * @param {unknown} arquivo
 * @param {string} [ufEsperada] quando dada, o arquivo tem de ser desta UF
 * @returns {{ok: true, arquivo: object} | {ok: false, motivo: string}}
 */
export function validarArquivoDeUF(arquivo, ufEsperada) {
  const r = ehObjeto(arquivo) && NORMALIZADOS.has(arquivo) ? { ok: true, arquivo } : validarAgora(arquivo);
  if (!r.ok || ufEsperada === undefined || ufEsperada === null) return r;
  const uf = ufValida(ufEsperada);
  if (!uf) return { ok: false, motivo: 'a UF pedida não existe' };
  return r.arquivo.uf === uf ? r : { ok: false, motivo: `o arquivo é de ${r.arquivo.uf}, e o pedido era ${uf}` };
}

function validarAgora(arquivo) {
  if (!ehObjeto(arquivo)) return { ok: false, motivo: 'não é um arquivo de preços' };
  const uf = typeof arquivo.uf === 'string' && UFS.includes(arquivo.uf) ? arquivo.uf : null;
  if (!uf) return { ok: false, motivo: 'UF fora da lista' };
  if (!ehMes(arquivo.mes)) return { ok: false, motivo: 'mês fora do formato AAAA-MM' };
  if (arquivo.aConferirNaFonteOficial !== undefined && typeof arquivo.aConferirNaFonteOficial !== 'boolean') return { ok: false, motivo: 'marca "a conferir" fora do formato' };
  const ref = arquivo.referencia;
  if (!ehObjeto(ref) || typeof ref.fonteId !== 'string' || !FORMATO_DE_ID.test(ref.fonteId)) return { ok: false, motivo: 'referência sem fonte' };
  if (ref.mes !== undefined && ref.mes !== arquivo.mes) return { ok: false, motivo: 'mês da referência diferente do mês do arquivo' };
  if (ref.origemInformada !== undefined && typeof ref.origemInformada !== 'boolean') return { ok: false, motivo: 'origem informada fora do formato' };
  if (!ehObjeto(arquivo.servicos)) return { ok: false, motivo: 'sem a lista de serviços' };
  const chaves = Object.keys(arquivo.servicos);
  if (chaves.length > MAXIMO_DE_SERVICOS) return { ok: false, motivo: 'serviços demais' };
  const servicos = {};
  for (const chave of chaves) {
    const { linha, erro } = lerServico(chave, arquivo.servicos[chave]);
    if (erro) return { ok: false, motivo: erro };
    servicos[chave] = linha;
  }
  let semPreco = [];
  if (arquivo.semPreco !== undefined) {
    if (!Array.isArray(arquivo.semPreco) || arquivo.semPreco.length > MAXIMO_DE_SERVICOS || !arquivo.semPreco.every((c) => typeof c === 'string' && FORMATO_DE_CHAVE.test(c))) {
      return { ok: false, motivo: 'lista de serviços sem preço fora do formato' };
    }
    semPreco = [...new Set(arquivo.semPreco)].filter((c) => !Object.hasOwn(servicos, c));
  }
  let custoMedioM2 = null;
  if (arquivo.custoMedioM2 !== undefined && arquivo.custoMedioM2 !== null) {
    custoMedioM2 = lerCustoMedio(arquivo.custoMedioM2);
    if (!custoMedioM2) return { ok: false, motivo: 'custo médio do m² fora do formato' };
  }
  let cub = null;
  if (arquivo.cub !== undefined && arquivo.cub !== null) {
    cub = lerCub(arquivo.cub);
    if (!cub) return { ok: false, motivo: 'custo do m² da casa-padrão fora do formato' };
  }
  const limpo = {
    uf,
    mes: arquivo.mes,
    // Sem a marca, vale "a conferir": só sai quando o arquivo diz que veio direto da fonte.
    aConferirNaFonteOficial: arquivo.aConferirNaFonteOficial !== false,
    referencia: {
      fonteId: ref.fonteId,
      regime: typeof ref.regime === 'string' ? ref.regime.slice(0, 40) : null,
      lidoDe: typeof ref.lidoDe === 'string' ? ref.lidoDe.slice(0, 40) : null,
      mes: arquivo.mes,
      origemInformada: ref.origemInformada === true,
    },
    servicos,
    semPreco,
    custoMedioM2,
    cub,
  };
  congelar(limpo);
  NORMALIZADOS.add(limpo);
  return { ok: true, arquivo: limpo };
}

/**
 * Os arquivos válidos de uma UF, um por mês. Arquivo fora do formato é deixado de lado.
 * No mesmo mês, fica o que veio direto da fonte (sem a marca "a conferir"); empatou, o primeiro da lista
 * (quem chama põe primeiro a cópia que veio do servidor: é a importação mais nova do mesmo mês).
 * @param {unknown[]|unknown} tabelas um arquivo ou uma lista (pode misturar UFs)
 * @param {string} uf
 * @returns {object[]} do mês mais novo para o mais velho
 */
export function arquivosDaUF(tabelas, uf) {
  const qual = ufValida(uf);
  if (!qual) return [];
  const lista = Array.isArray(tabelas) ? tabelas : (tabelas ? [tabelas] : []);
  const porMes = new Map();
  for (const t of lista) {
    const r = validarArquivoDeUF(t);
    if (!r.ok || r.arquivo.uf !== qual) continue;
    const atual = porMes.get(r.arquivo.mes);
    if (!atual || (atual.aConferirNaFonteOficial && !r.arquivo.aConferirNaFonteOficial)) porMes.set(r.arquivo.mes, r.arquivo);
  }
  return [...porMes.values()].sort((a, b) => (a.mes < b.mes ? 1 : -1));
}

/**
 * Meses com referência para a UF, do mais novo para o mais velho.
 * @param {unknown[]|unknown} tabelas
 * @param {string} uf
 * @returns {string[]}
 */
export function mesesDaUF(tabelas, uf) {
  return arquivosDaUF(tabelas, uf).map((a) => a.mes);
}

/**
 * Escolhe o arquivo do mês: o mês pedido, quando existe; sem pedido, ou sem o mês pedido, o mais novo.
 * @param {unknown[]|unknown} tabelas
 * @param {string} uf
 * @param {string|null} [mes] 'AAAA-MM'
 * @returns {object|null}
 */
export function escolherMes(tabelas, uf, mes) {
  const arquivos = arquivosDaUF(tabelas, uf);
  if (!arquivos.length) return null;
  if (ehMes(mes)) {
    const doMes = arquivos.find((a) => a.mes === mes);
    if (doMes) return doMes;
  }
  return arquivos[0];
}

function entradaDoDePara(dePara, servicoId) {
  const servicos = ehObjeto(dePara) && ehObjeto(dePara.servicos) ? dePara.servicos : null;
  if (!servicos || !Object.hasOwn(servicos, servicoId)) return null;
  const e = servicos[servicoId];
  return ehObjeto(e) ? e : null;
}

function localizar(servicoId, uf, opcoes = {}) {
  const qual = ufValida(uf);
  const chave = typeof servicoId === 'string' ? servicoId : '';
  if (!FORMATO_DE_CHAVE.test(chave)) return { motivo: MOTIVOS.servicoDesconhecido };
  const temDePara = ehObjeto(opcoes.dePara) && ehObjeto(opcoes.dePara.servicos);
  const entrada = temDePara ? entradaDoDePara(opcoes.dePara, chave) : null;
  if (temDePara && !entrada) return { motivo: MOTIVOS.servicoDesconhecido };
  if (entrada && entrada.semEquivalente === true) {
    return { motivo: MOTIVOS.semEquivalente, explicacao: typeof entrada.motivo === 'string' ? entrada.motivo : null };
  }
  if (!qual) return { motivo: MOTIVOS.obraSemUf };
  const arquivo = escolherMes(opcoes.tabelas, qual, opcoes.mes);
  if (!arquivo) return { motivo: MOTIVOS.ufSemDado };
  const linha = Object.hasOwn(arquivo.servicos, chave) ? arquivo.servicos[chave] : null;
  if (!linha) {
    const motivo = arquivo.semPreco.includes(chave) || entrada ? MOTIVOS.semPrecoNoMes : MOTIVOS.servicoDesconhecido;
    return { motivo, arquivo };
  }
  const unidadeDoApp = typeof opcoes.unidade === 'string' && opcoes.unidade ? opcoes.unidade : null;
  if ((unidadeDoApp && unidadeDoApp !== linha.unidade) || (entrada && typeof entrada.unidade === 'string' && entrada.unidade !== linha.unidade)) {
    return { motivo: MOTIVOS.unidadeDiferente, arquivo };
  }
  return { arquivo, linha, entrada };
}

/**
 * Custo de referência pública de UMA unidade de um serviço do app (a mesma unidade de dados/composicoes.json).
 * UF sem dado, serviço sem equivalente, sem preço no mês ou com unidade diferente → null: o orçamento continua
 * com o preço de hoje. Quem põe a referência na conta da obra é js/nucleo/orcamento-referencia.js.
 * @param {string} servicoId chave do serviço (`alvenaria`)
 * @param {string} uf
 * @param {{mes?: string|null, tabelas: unknown[]|unknown, dePara?: object, unidade?: string}} opcoes
 *   tabelas: arquivos <UF>.json (um ou vários meses; os fora do formato são deixados de lado);
 *   dePara: dados/precos-oficiais/de-para.json (dá a confiança e a nota; sem ele, confianca null);
 *   unidade: a unidade do serviço no app, para conferir (diferente → null)
 * @returns {{
 *   servico: string, uf: string, mes: string, mesPedido: string|null, centavos: number, unidade: string,
 *   material: number|null, maoDeObra: number|null, equipamento: number|null,
 *   fonteId: string, regime: string|null, confianca: 'alta'|'media'|'baixa'|null, nota: string|null,
 *   aConferir: boolean, origemInformada: boolean, parteDeOutroEstado: number|null
 * }|null}
 *   material, maoDeObra e equipamento só quando o arquivo traz a separação (somam centavos); senão null.
 *   parteDeOutroEstado: % do custo com preço de outro estado, só quando a fonte informou a origem; senão null.
 */
export function custoDeReferencia(servicoId, uf, opcoes = {}) {
  const r = localizar(servicoId, uf, opcoes || {});
  if (!r.linha) return null;
  const { arquivo, linha, entrada } = r;
  const separado = linha.material !== undefined;
  const confianca = entrada && CONFIANCAS.includes(entrada.confianca) ? entrada.confianca : null;
  return {
    servico: servicoId,
    uf: arquivo.uf,
    mes: arquivo.mes,
    mesPedido: ehMes(opcoes?.mes) ? opcoes.mes : null,
    centavos: linha.custo,
    unidade: linha.unidade,
    material: separado ? linha.material : null,
    maoDeObra: separado ? linha.maoDeObra : null,
    equipamento: separado ? linha.equipamento : null,
    fonteId: arquivo.referencia.fonteId,
    regime: arquivo.referencia.regime,
    confianca,
    nota: entrada && typeof entrada.nota === 'string' ? entrada.nota : null,
    aConferir: arquivo.aConferirNaFonteOficial,
    origemInformada: arquivo.referencia.origemInformada,
    parteDeOutroEstado: arquivo.referencia.origemInformada && typeof linha.parteDeOutroEstado === 'number' ? linha.parteDeOutroEstado : null,
  };
}

/**
 * Por que o serviço ficou sem referência (para a tela explicar), ou null se ele tem referência.
 * @param {string} servicoId
 * @param {string} uf
 * @param {{mes?: string|null, tabelas: unknown[]|unknown, dePara?: object, unidade?: string}} opcoes
 * @returns {{motivo: string, texto: string, explicacao: string|null}|null}
 *   motivo: um de MOTIVOS; texto: frase fixa de TEXTOS.semReferencia; explicacao: o motivo do de-para, quando há
 */
export function porQueSemReferencia(servicoId, uf, opcoes = {}) {
  const r = localizar(servicoId, uf, opcoes || {});
  if (r.linha) return null;
  return { motivo: r.motivo, texto: TEXTOS.semReferencia[r.motivo], explicacao: r.explicacao ?? null };
}

/**
 * Compara a referência pública com o preço de loja do mesmo serviço (ou da mesma obra). Só para EXPLICAR na tela:
 * não diz qual é melhor, não escolhe nem recomenda.
 * @param {number} referencia centavos (> 0)
 * @param {number} loja centavos (> 0)
 * @returns {{referencia: number, loja: number, diferenca: number, percentual: number, direcao: 'acima'|'abaixo'|'igual'}|null}
 *   diferenca = loja − referência (centavos); percentual = diferença ÷ referência, em pontos inteiros;
 *   direcao: onde o preço de loja ficou em relação à referência ('igual' quando o percentual arredondado é zero).
 *   null quando um dos dois falta ou não é positivo.
 */
export function compararComLoja(referencia, loja) {
  if (!(Number.isSafeInteger(referencia) && referencia > 0) || !(Number.isSafeInteger(loja) && loja > 0)) return null;
  const diferenca = loja - referencia;
  const percentual = arredondar((diferenca / referencia) * 100);
  const direcao = percentual === 0 ? 'igual' : (percentual > 0 ? 'acima' : 'abaixo');
  return { referencia, loja, diferenca, percentual, direcao };
}

/**
 * A frase que explica a comparação. Não recomenda nada: diz onde ficou o preço de loja e o que a referência é.
 * @param {ReturnType<typeof compararComLoja>} comparacao
 * @returns {string} '' sem comparação
 */
export function textoDaComparacao(comparacao) {
  const onde = ondeFicouALoja(comparacao);
  if (!onde || comparacao.direcao === 'igual') return onde;
  if (comparacao.direcao === 'acima') return `${onde} A referência é preço de obra grande: sem frete, sem a margem da loja do bairro e sem lucro do construtor.`;
  return `${onde} A referência conta a mão de obra com os encargos, que não é a diária combinada com o pedreiro.`;
}

// Só a primeira frase da comparação ("Nas etapas com os dois preços, o preço de loja ficou 24% acima da referência
// pública."), ou ''. Achado da conferência da etapa B: "Aqui o preço de loja ficou 9% abaixo" aparecia ao lado da
// referência só das etapas que a têm (menor que o preço de loja da obra inteira) e parecia errado; a frase diz agora
// sobre o que é a conta.
function ondeFicouALoja(comparacao) {
  if (!comparacao || typeof comparacao.percentual !== 'number' || !Number.isFinite(comparacao.percentual)) return '';
  if (comparacao.direcao === 'igual') return 'Nas etapas com os dois preços, o preço de loja ficou perto da referência pública.';
  if (comparacao.direcao !== 'acima' && comparacao.direcao !== 'abaixo') return '';
  return `Nas etapas com os dois preços, o preço de loja ficou ${Math.abs(comparacao.percentual)}% ${comparacao.direcao} da referência pública.`;
}

/**
 * A frase da fonte, para ir junto do número na tela: "Preço de referência de tabela pública de custos de obra,
 * SP, outubro de 2026. Não é cotação da sua loja. A conferir na fonte oficial." O nome da tabela fica só na
 * biblioteca de fontes (pelo fonteId).
 * @param {{uf: string, mes: string, aConferir?: boolean, parteDeOutroEstado?: number|null, confianca?: string|null}} ref
 * @returns {string}
 */
export function fraseDaReferencia(ref) {
  if (!ref || !ufValida(ref.uf) || !ehMes(ref.mes)) return '';
  const partes = [`${TEXTOS.referencia}, ${ufValida(ref.uf)}, ${formatarMes(ref.mes)}.`, TEXTOS.naoECotacao];
  if (ref.aConferir !== false) partes.push(TEXTOS.aConferir);
  if (typeof ref.parteDeOutroEstado === 'number' && ref.parteDeOutroEstado > 0) partes.push(TEXTOS.outroEstado);
  if (ref.confianca === 'baixa') partes.push(TEXTOS.confiancaBaixa);
  return partes.join(' ');
}

/**
 * Custo médio do m² e custo do m² da casa-padrão de 1 pavimento da UF (cada um com o seu mês), do arquivo escolhido.
 * @param {string} uf
 * @param {{mes?: string|null, tabelas: unknown[]|unknown}} opcoes
 * @returns {{uf: string, mes: string, aConferir: boolean, custoMedioM2: object|null, cub: object|null}|null}
 */
export function custoPorM2DeReferencia(uf, opcoes = {}) {
  const arquivo = escolherMes(opcoes?.tabelas, uf, opcoes?.mes);
  if (!arquivo) return null;
  return { uf: arquivo.uf, mes: arquivo.mes, aConferir: arquivo.aConferirNaFonteOficial, custoMedioM2: arquivo.custoMedioM2, cub: arquivo.cub };
}

/**
 * A referência pública da obra inteira, etapa por etapa, ao lado do orçamento de loja. Não muda o orçamento:
 * é para a tela explicar ("a referência pública dos serviços que têm equivalente dá tanto").
 * O mês é escolhido uma vez (o pedido ou o mais novo) e vale para todas as etapas.
 * @param {Array<{id: string, servico: string, medida?: number, unidade?: string, removido?: boolean}>} etapas
 * @param {string} uf a UF da obra
 * @param {{mes?: string|null, tabelas: unknown[]|unknown, dePara?: object, orcadoPorEtapa?: Record<string, number>}} opcoes
 *   orcadoPorEtapa: o orçamento de loja de cada etapa (js/nucleo/orcamento.js: orcadoPorEtapa(itens, contexto)).
 *   Etapa com 0 (nenhum item dela tem preço de loja) conta como sem preço de loja: loja null e fora da comparação.
 *   Obra sem estado (UF vazia ou fora das 27): uf null e toda etapa sem referência ('obra-sem-uf', ou o motivo do
 *   próprio serviço, como 'sem-equivalente').
 * @returns {{
 *   uf: string|null, mes: string|null, aConferir: boolean, fonteId: string|null,
 *   referencia: number, loja: number, comparacao: object|null,
 *   comReferencia: number, semReferencia: Array<{etapa: string, servico: string, motivo: string}>,
 *   confiancaBaixa: number, outroEstado: number,
 *   porEtapa: Record<string, {servico: string, medida: number, unidade: string, unitario: number, referencia: number,
 *     loja: number|null, comparacao: object|null, confianca: string|null, parteDeOutroEstado: number|null}>
 * }}
 *   referencia: soma das etapas com referência; loja: soma do preço de loja das etapas que têm referência E preço de
 *   loja; comparacao: só dessas mesmas etapas (as que têm os dois números), para comparar igual com igual.
 */
export function referenciaDaObra(etapas, uf, opcoes = {}) {
  const arquivo = escolherMes(opcoes?.tabelas, uf, opcoes?.mes);
  const orcado = ehObjeto(opcoes?.orcadoPorEtapa) ? opcoes.orcadoPorEtapa : {};
  const porEtapa = {};
  const semReferencia = [];
  const referencias = [];
  const lojas = [];
  let confiancaBaixa = 0;
  let outroEstado = 0;
  const tabelas = arquivo ? [arquivo] : [];
  for (const etapa of Array.isArray(etapas) ? etapas : []) {
    if (!ehObjeto(etapa) || etapa.removido === true || typeof etapa.id !== 'string') continue;
    const medida = typeof etapa.medida === 'number' ? etapa.medida : Number.NaN;
    const servico = typeof etapa.servico === 'string' ? etapa.servico : '';
    const busca = { tabelas, dePara: opcoes?.dePara, unidade: etapa.unidade };
    const ref = custoDeReferencia(servico, uf, busca);
    if (!ref) {
      semReferencia.push({ etapa: etapa.id, servico, motivo: porQueSemReferencia(servico, uf, busca)?.motivo ?? MOTIVOS.servicoDesconhecido });
      continue;
    }
    if (!Number.isFinite(medida) || medida < 0) {
      semReferencia.push({ etapa: etapa.id, servico, motivo: MOTIVOS.semMedida });
      continue;
    }
    const valor = vezes(medida, ref.centavos);
    // 0 é "nenhum item desta etapa tem preço de loja" (orcadoPorEtapa soma 0 para item sem preço): sem o número.
    const loja = Object.hasOwn(orcado, etapa.id) && Number.isSafeInteger(orcado[etapa.id]) && orcado[etapa.id] > 0 ? orcado[etapa.id] : null;
    porEtapa[etapa.id] = {
      servico,
      medida,
      unidade: ref.unidade,
      unitario: ref.centavos,
      referencia: valor,
      loja,
      comparacao: loja !== null ? compararComLoja(valor, loja) : null,
      confianca: ref.confianca,
      parteDeOutroEstado: ref.parteDeOutroEstado,
    };
    referencias.push(valor);
    if (loja !== null) lojas.push(loja);
    if (ref.confianca === 'baixa') confiancaBaixa += 1;
    if (ref.parteDeOutroEstado > 0) outroEstado += 1;
  }
  const comLoja = Object.values(porEtapa).filter((e) => e.loja !== null);
  const referencia = somar(referencias);
  const referenciaComLoja = somar(comLoja.map((e) => e.referencia));
  const loja = somar(lojas);
  return {
    uf: arquivo ? arquivo.uf : ufValida(uf),
    mes: arquivo ? arquivo.mes : null,
    aConferir: arquivo ? arquivo.aConferirNaFonteOficial : true,
    fonteId: arquivo ? arquivo.referencia.fonteId : null,
    referencia,
    loja,
    comparacao: comLoja.length ? compararComLoja(referenciaComLoja, loja) : null,
    comReferencia: Object.keys(porEtapa).length,
    semReferencia,
    confiancaBaixa,
    outroEstado,
    porEtapa,
  };
}

/**
 * O que a tela escreve junto da referência da obra inteira (o resultado de referenciaDaObra), em ordem.
 * As frases não têm número de preço: o valor a tela escreve com dinheiro(ref.referencia), só quando `mostrarValor`.
 * Não recomenda nada: diz de onde vem o número, o que ele não conta e onde ficou o preço de loja.
 * - obra sem estado → só a frase de 'obra-sem-uf' (sem valor);
 * - estado sem arquivo no aparelho → só a frase de 'uf-sem-dado' (sem valor);
 * - nenhuma etapa com referência → só TEXTOS.nenhumaEtapa (sem valor);
 * - senão: a fonte (fraseDaReferencia), onde ficou o preço de loja, os limites e, quando for o caso, que a
 *   referência não conta todas as etapas, que parte é de serviço parecido e que parte é preço de outro estado.
 * @param {ReturnType<typeof referenciaDaObra>|null} ref
 * @returns {{mostrarValor: boolean, frases: string[]}}
 */
export function explicacaoDaReferenciaDaObra(ref) {
  if (!ehObjeto(ref) || !ufValida(ref.uf)) return { mostrarValor: false, frases: [TEXTOS.semReferencia[MOTIVOS.obraSemUf]] };
  if (!ehMes(ref.mes)) return { mostrarValor: false, frases: [TEXTOS.semReferencia[MOTIVOS.ufSemDado]] };
  const etapas = ehObjeto(ref.porEtapa) ? Object.values(ref.porEtapa) : [];
  if (!(ref.comReferencia > 0) || !etapas.length) return { mostrarValor: false, frases: [TEXTOS.nenhumaEtapa] };
  const algumaFora = (Array.isArray(ref.semReferencia) && ref.semReferencia.length > 0) || etapas.some((e) => !ehObjeto(e) || e.loja === null);
  const frases = [
    fraseDaReferencia({ uf: ref.uf, mes: ref.mes, aConferir: ref.aConferir }),
    ondeFicouALoja(ref.comparacao),
    TEXTOS.limites,
    algumaFora ? TEXTOS.soEtapasComReferencia : '',
    ref.confiancaBaixa > 0 ? TEXTOS.confiancaBaixaNaObra : '',
    ref.outroEstado > 0 ? TEXTOS.outroEstadoNaObra : '',
  ].filter(Boolean);
  return { mostrarValor: true, frases };
}
