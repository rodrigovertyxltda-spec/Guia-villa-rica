// Biblioteca de fontes: de onde vêm os números do app (pedido do dono, 06/12/2026: "puxar os catálogos técnicos e as
// referências do Brasil e do mundo e jogar no banco de dados; nem que não dê para jogar tudo agora, pega as FONTES").
// Regras puras sobre dados/fontes.json: a lista, os filtros por assunto, por lugar e por palavra, a fonte pelo id e a
// conferência do arquivo. Sem DOM, sem fetch e sem relógio: quem lê o arquivo é a tela (js/telas/fontes.js).
//
// O que pode entrar (plano de importação da pesquisa de 06/12/2026):
// - "arquivo lido": alguém baixou e leu o documento da fonte;
// - "cálculo próprio": conta física feita a partir de uma medida conhecida, conferida com catálogo;
// - "trecho da busca": vista só pela busca; entra marcada "a conferir" e nenhum número dela vai para as contas;
// - "endereço a confirmar" (de memória): não entra.
// Texto de tela (regra 8): sem número de norma, lei, ato, prazo nem "obrigatório"; sem nome de tabela oficial no título.
// Nenhum nome de fabricante, loja ou marca entra no arquivo nem na tela (junção do MVP, etapa A1): a fonte de empresa
// leva `nomeFora: true` e só a descrição genérica; o nome e o endereço completos ficam em docs/fontes-com-marca.md, que
// não vai para o site. A lista de marcas que a conferência procura fica nos testes (testes/unidade/marcas.js), não aqui:
// o código do app também não leva nome de empresa. Estrutura: só a citação, sempre com o aviso fixo do engenheiro.
// Quem faz as contas é o app, com o banco; a IA só explica o que está no banco (não escolhe, não sugere, não dá preço).

/** Versão do formato de dados/fontes.json. */
export const VERSAO_DAS_FONTES = 1;

/** O aviso fixo de toda fonte de estrutura (tabela de carga, de vão, de ferro): só explicação. */
export const AVISO_ESTRUTURA = 'Quem define a estrutura é o engenheiro. Precisa de projeto e de responsável técnico. Confirme com o engenheiro.';

/** Os assuntos, na ordem da tela. `id` sem hífen: vai também na rota 'fontes-<assunto>'. */
export const ASSUNTOS = Object.freeze([
  Object.freeze({ id: 'precos', nome: 'Preço de material e de mão de obra' }),
  Object.freeze({ id: 'faixas', nome: 'Custo por m² e faixas por estado' }),
  Object.freeze({ id: 'indices', nome: 'Quanto os preços sobem' }),
  Object.freeze({ id: 'materiais', nome: 'Consumo e dado técnico de material' }),
  Object.freeze({ id: 'estrutura', nome: 'Estrutura (só a citação)' }),
  Object.freeze({ id: 'construcao', nome: 'Jeitos de construir e de reformar' }),
  Object.freeze({ id: 'estilos', nome: 'Estilos de casa' }),
  Object.freeze({ id: 'clima', nome: 'Clima, sol e chuva' }),
  Object.freeze({ id: 'carbono', nome: 'Material por m² e carbono' }),
  Object.freeze({ id: 'habitacao', nome: 'Casas em números' }),
]);

/** Que tipo de fonte é (o rótulo aparece na tela, no lugar de qualquer nome de empresa). */
export const TIPOS = Object.freeze({
  'tabela-publica': 'tabela pública de custos de obra',
  'custo-m2': 'custo por m² de referência',
  indice: 'índice de custo da construção',
  'caderno-de-encargos': 'caderno de encargos de obra pública',
  'orgao-publico': 'material técnico de órgão público',
  calculo: 'cálculo próprio',
  catalogo: 'catálogo técnico de fabricante',
  associacao: 'material de associação do setor',
  'base-de-custo': 'base de custo de obra',
  estatistica: 'estatística oficial',
  relatorio: 'relatório de consultoria ou de organismo internacional',
  'base-de-dados': 'base de dados técnica ou científica',
  ferramenta: 'ferramenta ou programa',
  guia: 'guia ou manual técnico',
  livro: 'livro técnico ou de referência',
  patrimonio: 'material de patrimônio histórico',
  academico: 'estudo acadêmico',
  museu: 'material de museu ou de exposição',
  divulgacao: 'divulgação ou imprensa (fonte fraca)',
  'referencia-paga': 'referência técnica paga',
  outro: 'outra referência',
});

/** Como a fonte foi conferida: o rótulo da etiqueta, o tom e a explicação curta. */
export const COMO_CONFERIDA = Object.freeze({
  'arquivo lido': Object.freeze({
    rotulo: 'conferida no arquivo', tom: 'ok', conferida: true,
    explica: 'Alguém baixou e leu o documento da fonte. Só o dado de fonte assim pode entrar no banco.',
  }),
  'cálculo próprio': Object.freeze({
    rotulo: 'cálculo próprio', tom: 'ok', conferida: true,
    explica: 'Conta feita a partir de uma medida física conhecida, conferida com catálogo.',
  }),
  'trecho da busca': Object.freeze({
    rotulo: 'a conferir', tom: 'alerta', conferida: false,
    explica: 'Vista pela busca, mas o arquivo ainda não foi lido. Nenhum número dela entra nas contas antes disso.',
  }),
});

/** Os 27 estados (para o campo `onde` de fonte de um estado só). */
export const UFS = Object.freeze(['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB',
  'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO']);

/** `onde` de fonte do país inteiro e de fonte de outro país. */
export const ONDE_BRASIL = 'Brasil';
export const ONDE_MUNDO = 'mundo';

/**
 * De onde vem cada tipo de número do app, em linguagem simples (a primeira parte da tela). `filtro`: o que o botão
 * "Ver as fontes" escolhe na lista (um assunto ou um lugar). `exemplo`: o número hoje é de exemplo. Texto do app,
 * sem número, sem norma e sem marca.
 */
export const TIPOS_DE_NUMERO = Object.freeze([
  Object.freeze({
    id: 'preco',
    titulo: 'Preço de material e de mão de obra',
    exemplo: true,
    texto: 'Hoje os preços do app são de exemplo, inventados para demonstração e a revisar por engenheiro. Por isso eles '
      + 'aparecem com o selo "preço de exemplo". O passo seguinte é trocar pelo preço de referência de uma tabela '
      + 'pública de custos de obra, com o estado e o mês. Preço de referência não é a cotação da sua loja: na compra, '
      + 'vale a proposta da loja.',
    filtro: Object.freeze({ assunto: 'precos' }),
  }),
  Object.freeze({
    id: 'consumo',
    titulo: 'Quanto de material vai em cada serviço',
    exemplo: true,
    texto: 'Quanto de cimento, areia, bloco ou tinta vai em cada m², e quantos dias cada profissional leva, vem das '
      + 'composições do app: valores de referência de mercado, revisados. A obra real pede conferência de profissional. '
      + 'Para conferir de novo, o banco usa cadernos de encargos de obras públicas e catálogos técnicos de fabricante. '
      + 'Do catálogo entra só o dado técnico (peso, medida, rendimento), com uma descrição da fonte; o nome do fabricante '
      + 'não aparece no app.',
    filtro: Object.freeze({ assunto: 'materiais' }),
  }),
  Object.freeze({
    id: 'faixa',
    titulo: 'Faixa de custo por m²',
    exemplo: true,
    texto: 'A faixa do que é comum, que faz o app pedir "confira as medidas", é de exemplo e vale para o Brasil todo. '
      + 'As fontes para ter uma faixa de cada estado são o custo por m² de referência dos sindicatos da construção e o '
      + 'custo médio do m² do instituto de estatística. Faixa é referência, nunca regra: nada trava por causa dela.',
    filtro: Object.freeze({ assunto: 'faixas' }),
  }),
  Object.freeze({
    id: 'estilos',
    titulo: 'Estilos de casa',
    exemplo: true,
    texto: 'Os estilos de casa vêm de guias de patrimônio histórico, livros de arquitetura e material de museu. Os '
      + 'textos entram como exemplo, a revisar por arquiteto. O efeito de cada estilo no orçamento entra depois.',
    filtro: Object.freeze({ assunto: 'estilos' }),
  }),
  Object.freeze({
    id: 'clima',
    titulo: 'Clima, sol e chuva',
    exemplo: false,
    texto: 'Para explicar o sol, a chuva e o conforto de cada lugar, o banco guarda as fontes de dados de clima do Brasil '
      + 'e do mundo. As contas de água de chuva e de conforto entram depois.',
    filtro: Object.freeze({ assunto: 'clima' }),
  }),
  Object.freeze({
    id: 'estrutura',
    titulo: 'Estrutura',
    exemplo: false,
    texto: 'Tabela de carga, de vão e de ferro fica só como citação. Nas etapas de estrutura o app mostra só a quantidade '
      + `global, para o orçamento. ${AVISO_ESTRUTURA}`,
    filtro: Object.freeze({ assunto: 'estrutura' }),
  }),
  Object.freeze({
    id: 'mundo',
    titulo: 'Referências de outros países',
    exemplo: false,
    texto: 'Bases de custo, índices e estatísticas de outros países servem para comparar e explicar o jeito de medir. '
      + 'Preço de outro país não entra nas contas do app.',
    filtro: Object.freeze({ onde: 'mundo' }),
  }),
]);

/** Como a fonte entra no banco ("Como funciona?" da tela). */
export const COMO_ENTRA = Object.freeze([
  'Conferida no arquivo: alguém baixou e leu o documento. Só o dado de fonte assim (ou de cálculo próprio conferido) pode entrar no banco.',
  'A conferir: a fonte foi vista pela busca, mas o arquivo ainda não foi lido. Nenhum número dela entra antes disso.',
  'Fonte lembrada de memória, sem o endereço conferido, não aparece aqui.',
  'Do catálogo de fabricante entra só o dado técnico, com uma descrição da fonte. O nome da empresa não aparece no app.',
  'Quem faz as contas é o app, com o banco de dados. A IA só explica o que está no banco: não escolhe, não sugere e não dá preço.',
]);

/** A linha da citação de uma fonte de empresa (`nomeFora`): o nome fica fora do app. */
export const NOME_FORA = 'O nome da empresa não aparece no app.';

// ───────────────────────── o que não vai para a tela ─────────────────────────

// Regra 8: norma, lei, ato, prazo e "obrigatório" nunca vão para a tela (nem na citação completa).
const REGRA_8 = /\bNBR\b|\bABNT\b|\bISO\s?\d|portaria|\bleis?\b|decreto|ac[oó]rd[aã]o|obrigat|compuls[oó]ri|exigid|\bnormas?\b|resolu[cç][aã]o|instru[cç][aã]o normativa|\bprazos?\b/i;
// Nome de tabela oficial ou paga (no título nunca; a citação completa pode citar).
const TABELAS = /\bSINAPI\b|\bSICRO\b|\bCUB\b|\bTCPO\b|\bSIURB\b|\bCDHU\b|\bSEINFRA\b|\bSETOP\b|\bORSE\b|\bGOINFRA\b|\bSUDECAP\b|\bSIPROCE\b|\bINCC\b/i;
const TABELAS_CITACAO = /\bSINAPI\b|\bSICRO\b|\bCUB\b|\bTCPO\b/i;
const PRECO = /R\$\s?\d/;

/**
 * O motivo de um texto não poder ir para a tela, ou '' se pode. Nome de empresa não é conferido aqui (o código do app
 * não leva a lista de marcas): a fonte de empresa já entra no arquivo só com a descrição genérica (`nomeFora`), e os
 * testes conferem o arquivo inteiro com a lista de testes/unidade/marcas.js.
 * @param {unknown} texto
 * @param {{tabela?: 'todas'|'citacao'|false}} [o] tabela: confere nome de tabela oficial ('todas', o padrão;
 *   'citacao': só as da biblioteca de trabalho; false: não)
 * @returns {string}
 */
export function textoProibido(texto, o = {}) {
  const t = String(texto ?? '');
  const { tabela = 'todas' } = o;
  if (REGRA_8.test(t)) return `norma, lei, prazo ou obrigação: "${t.match(REGRA_8)[0]}"`;
  if (PRECO.test(t)) return 'preço escrito';
  const tabelas = tabela === 'todas' ? TABELAS : (tabela === 'citacao' ? TABELAS_CITACAO : null);
  if (tabelas && tabelas.test(t)) return `nome de tabela oficial: "${t.match(tabelas)[0]}"`;
  if (/[<>]/.test(t)) return 'sinal de HTML';
  return '';
}

/**
 * Endereço público que a tela pode abrir (a "urlSegura" das fontes): só https, sem usuário e senha, sem espaço,
 * aspas, `<>` nem barra invertida, até 300 letras. Devolve o endereço ou '' (o link some).
 * @param {unknown} endereco
 * @returns {string}
 */
export function enderecoSeguro(endereco) {
  if (typeof endereco !== 'string') return '';
  const t = endereco.trim();
  if (!t || t.length > 300 || !/^https:\/\//i.test(t) || /[\s"'<>`\\]/.test(t)) return '';
  try {
    const u = new URL(t);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname || !u.hostname.includes('.')) return '';
  } catch {
    return '';
  }
  return t;
}

// ───────────────────────── conferência do arquivo ─────────────────────────

const CHAVE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DIA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CAMPOS = new Set(['id', 'titulo', 'tipo', 'onde', 'pais', 'assunto', 'citacaoTela', 'citacaoCompleta', 'nomeFora',
  'comoConferida', 'data', 'estrutural', 'endereco', 'idsAntigos']);
const IDS_DOS_ASSUNTOS = new Set(ASSUNTOS.map((a) => a.id));
const ONDES = new Set([ONDE_BRASIL, ONDE_MUNDO, ...UFS]);

const ehTexto = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max && v === v.trim();

/** Os problemas de uma fonte (lista vazia: está boa). */
function problemasDaFonte(f) {
  const p = [];
  if (!f || typeof f !== 'object' || Array.isArray(f)) return ['não é um objeto'];
  for (const campo of Object.keys(f)) if (!CAMPOS.has(campo)) p.push(`campo desconhecido "${campo}"`);
  if (typeof f.id !== 'string' || !CHAVE.test(f.id) || f.id.length > 80) p.push('id fora do formato');
  if (!ehTexto(f.titulo, 3, 90)) p.push('titulo vazio ou longo');
  else if (textoProibido(f.titulo)) p.push(`titulo: ${textoProibido(f.titulo)}`);
  if (!ehTexto(f.citacaoTela, 3, 110)) p.push('citacaoTela vazia ou longa');
  else if (textoProibido(f.citacaoTela, { tabela: 'citacao' })) p.push(`citacaoTela: ${textoProibido(f.citacaoTela, { tabela: 'citacao' })}`);
  if (f.citacaoCompleta !== undefined) {
    if (!ehTexto(f.citacaoCompleta, 3, 300)) p.push('citacaoCompleta vazia ou longa');
    else if (textoProibido(f.citacaoCompleta, { tabela: false })) p.push(`citacaoCompleta: ${textoProibido(f.citacaoCompleta, { tabela: false })}`);
  }
  // Fonte de empresa: só a descrição genérica, sem endereço (o endereço traria o nome). Catálogo de fabricante é sempre.
  if (f.nomeFora !== undefined && f.nomeFora !== true) p.push('nomeFora só true (ou fora)');
  if (f.tipo === 'catalogo' && f.nomeFora !== true) p.push('catálogo de fabricante sem nomeFora');
  if (f.nomeFora === true && f.endereco !== undefined) p.push('fonte de empresa não leva endereco (o nome fica fora do app)');
  if (!Object.hasOwn(TIPOS, f.tipo)) p.push(`tipo "${String(f.tipo)}" fora da lista`);
  if (!IDS_DOS_ASSUNTOS.has(f.assunto)) p.push(`assunto "${String(f.assunto)}" fora da lista`);
  if (!ONDES.has(f.onde)) p.push(`onde "${String(f.onde)}" fora da lista`);
  if (f.pais !== undefined) {
    if (f.onde !== ONDE_MUNDO) p.push('pais só para fonte de outro país');
    else if (!ehTexto(f.pais, 2, 60) || textoProibido(f.pais)) p.push('pais fora do formato');
  }
  if (f.comoConferida === 'endereço a confirmar') p.push('fonte de memória não entra');
  else if (!Object.hasOwn(COMO_CONFERIDA, f.comoConferida)) p.push(`comoConferida "${String(f.comoConferida)}" fora da lista`);
  if (typeof f.data !== 'string' || !DIA.test(f.data)) p.push('data fora do formato AAAA-MM-DD');
  if (f.estrutural !== undefined && typeof f.estrutural !== 'boolean') p.push('estrutural tem de ser true ou false');
  if (f.endereco !== undefined && !enderecoSeguro(f.endereco)) p.push('endereco não é público e seguro (só https)');
  if (f.idsAntigos !== undefined && (!Array.isArray(f.idsAntigos) || f.idsAntigos.some((a) => typeof a !== 'string' || !CHAVE.test(a)))) p.push('idsAntigos fora do formato');
  return p;
}

/**
 * Confere dados/fontes.json inteiro.
 * @param {unknown} arquivo
 * @returns {{ok: boolean, erros: string[], validas: number, total: number}}
 */
export function validarFontes(arquivo) {
  const erros = [];
  if (!arquivo || typeof arquivo !== 'object' || Array.isArray(arquivo)) return { ok: false, erros: ['o arquivo não é um objeto'], validas: 0, total: 0 };
  if (arquivo.versao !== VERSAO_DAS_FONTES) erros.push(`versao tem de ser ${VERSAO_DAS_FONTES}`);
  if (arquivo.exemplo !== true) erros.push('exemplo tem de ser true (a revisar por engenheiro e arquiteto)');
  if (!ehTexto(arquivo.aviso, 3, 200)) erros.push('sem aviso');
  if (typeof arquivo.data !== 'string' || !DIA.test(arquivo.data)) erros.push('data do arquivo fora do formato AAAA-MM-DD');
  if (!Array.isArray(arquivo.fontes)) return { ok: false, erros: [...erros, 'sem a lista fontes'], validas: 0, total: 0 };
  const vistos = new Set();
  let validas = 0;
  arquivo.fontes.forEach((f, i) => {
    const onde = `fonte ${f && typeof f.id === 'string' ? f.id : `#${i + 1}`}`;
    const p = problemasDaFonte(f);
    for (const id of [f?.id, ...(Array.isArray(f?.idsAntigos) ? f.idsAntigos : [])]) {
      if (typeof id !== 'string') continue;
      // Sem hífen e a chave neutra também não podem repetir: são as chaves da rota 'fontes-<chave>'.
      const chave = chaveDaRota(id);
      if (vistos.has(chave) || vistos.has(chaveNeutra(id))) p.push(`id "${id}" repetido`);
      vistos.add(chave);
      vistos.add(chaveNeutra(id));
      if (IDS_DOS_ASSUNTOS.has(chave) || chave === ONDE_MUNDO) p.push(`id "${id}" igual a um assunto ou a "mundo"`);
    }
    if (p.length) erros.push(...p.map((x) => `${onde}: ${x}`));
    else validas += 1;
  });
  return { ok: erros.length === 0, erros, validas, total: arquivo.fontes.length };
}

/**
 * As fontes que podem ir para a tela, na ordem do arquivo: a que tem problema fica de fora (não derruba a tela).
 * Endereço que não é https público e seguro sai da fonte (a fonte fica, sem o link).
 * Cada uma sai congelada, com `estrutural` sempre true ou false.
 * @param {unknown} arquivo dados/fontes.json já lido
 * @returns {ReadonlyArray<object>}
 */
export function lerFontes(arquivo) {
  const lista = arquivo && Array.isArray(arquivo.fontes) ? arquivo.fontes : [];
  const vistos = new Set();
  const saida = [];
  for (const original of lista) {
    let f = original;
    if (f && typeof f === 'object' && !Array.isArray(f) && Object.hasOwn(f, 'endereco')) {
      const { endereco, ...resto } = f;
      const seguro = enderecoSeguro(endereco);
      f = seguro ? { ...resto, endereco: seguro } : resto;
    }
    if (problemasDaFonte(f).length) continue;
    const todos = [f.id, ...(f.idsAntigos || [])];
    const ids = todos.map(chaveDaRota);
    const neutras = todos.map(chaveNeutra);
    if (ids.some((id) => vistos.has(id) || IDS_DOS_ASSUNTOS.has(id) || id === ONDE_MUNDO) || neutras.some((c) => vistos.has(c))) continue;
    [...ids, ...neutras].forEach((id) => vistos.add(id));
    saida.push(Object.freeze({
      ...f,
      estrutural: f.estrutural === true,
      ...(f.idsAntigos ? { idsAntigos: Object.freeze([...f.idsAntigos]) } : {}),
    }));
  }
  return Object.freeze(saida);
}

/**
 * A fonte pelo id (ou por um id antigo); null quando não há.
 * @param {string} id
 * @param {ReadonlyArray<object>} fontes o que lerFontes devolveu
 */
export function fonteDe(id, fontes) {
  if (typeof id !== 'string' || !id) return null;
  return (fontes || []).find((f) => f.id === id || (f.idsAntigos || []).includes(id)) || null;
}

/**
 * O id sem hífen: a chave da rota das versões anteriores ('fontes-<id sem hífen>'), que a tela ainda aceita. A rota
 * nova de uma fonte usa a chave neutra (chaveNeutra), que não leva o nome que o id pode ter.
 */
export function chaveDaRota(id) {
  return String(id ?? '').replace(/-/g, '');
}

/** Tamanho da chave neutra de uma fonte: 'f' e 7 letras ou números. */
export const TAMANHO_DA_CHAVE = 8;
/** Quantas fontes uma rota escolhe, no máximo. */
const FONTES_POR_ROTA = 20;

/**
 * A chave neutra de uma fonte na rota: 'f' e 7 letras ou números tirados do id (conta FNV-1a de 32 bits, na base 36).
 * O id pode trazer o nome de um órgão ou de uma tabela oficial ("fab-sudecap-..."); a chave não traz, e o endereço da
 * tela fica sem nome. O mesmo id dá sempre a mesma chave.
 * @param {string} id
 * @returns {string}
 */
export function chaveNeutra(id) {
  let h = 0x811c9dc5;
  for (const letra of String(id ?? '')) {
    h ^= letra.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `f${h.toString(36).padStart(TAMANHO_DA_CHAVE - 1, '0')}`;
}

/**
 * A rota da tela que abre a lista já num assunto, nas fontes de outros países ('mundo'), numa fonte só ou em
 * algumas fontes (as chaves neutras delas, uma depois da outra).
 * @param {string|string[]} [alvo] id de assunto, 'mundo', id de fonte ou lista de ids de fonte; vazio: a lista inteira
 * @returns {string} 'fontes' ou 'fontes-<chave>'
 */
export function rotaDasFontes(alvo) {
  if (Array.isArray(alvo)) {
    const ids = [...new Set(alvo)].slice(0, FONTES_POR_ROTA);
    if (!ids.length || ids.some((id) => typeof id !== 'string' || !CHAVE.test(id))) return 'fontes';
    return `fontes-${ids.map(chaveNeutra).join('')}`;
  }
  const a = String(alvo ?? '');
  if (IDS_DOS_ASSUNTOS.has(a) || a === ONDE_MUNDO) return `fontes-${a}`;
  return CHAVE.test(a) ? `fontes-${chaveNeutra(a)}` : 'fontes';
}

/**
 * O que o pedaço da rota 'fontes-<chave>' escolhe: um assunto, o filtro de outros países, uma fonte (pela chave neutra
 * ou pela chave das versões anteriores, o id sem hífen, também de um id antigo) ou algumas fontes (as chaves neutras
 * uma depois da outra). Chave desconhecida: nada (a lista inteira).
 * @param {string} chave
 * @param {ReadonlyArray<object>} fontes
 * @returns {{assunto?: string, onde?: string, fonte?: object, fontes?: object[]}|null}
 */
export function alvoDaRota(chave, fontes) {
  const c = String(chave ?? '');
  if (!c) return null;
  if (IDS_DOS_ASSUNTOS.has(c)) return { assunto: c };
  if (c === ONDE_MUNDO) return { onde: ONDE_MUNDO };
  const lista = fontes || [];
  const ids = (f) => [f.id, ...(f.idsAntigos || [])];
  const antiga = lista.find((f) => ids(f).some((id) => chaveDaRota(id) === c));
  if (antiga) return { fonte: antiga };
  if (c.length % TAMANHO_DA_CHAVE || c.length > TAMANHO_DA_CHAVE * FONTES_POR_ROTA) return null;
  const achadas = [];
  for (let i = 0; i < c.length; i += TAMANHO_DA_CHAVE) {
    const pedaco = c.slice(i, i + TAMANHO_DA_CHAVE);
    const f = lista.find((x) => ids(x).some((id) => chaveNeutra(id) === pedaco));
    if (!f) return null;
    if (!achadas.includes(f)) achadas.push(f);
  }
  return achadas.length === 1 ? { fonte: achadas[0] } : { fontes: achadas };
}

/**
 * Fonte de empresa (fabricante, loja ou marca comercial)? O arquivo traz só a descrição genérica e a tela diz que o
 * nome fica fora do app (NOME_FORA). O nome e o endereço completos estão em docs/fontes-com-marca.md.
 * @param {object} fonte
 * @returns {boolean}
 */
export function fonteDeEmpresa(fonte) {
  return Boolean(fonte) && fonte.nomeFora === true;
}

/** O assunto pelo id (ou null). */
export function assuntoDe(id) {
  return ASSUNTOS.find((a) => a.id === id) || null;
}

/** Texto sem acento, minúsculas, só letras e números, um espaço entre as palavras (para a busca). */
export function textoDeBusca(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Onde, para ler: 'Brasil', 'Brasil, SP' ou o país (fonte de fora). */
export function nomeDoOnde(fonte) {
  if (!fonte) return '';
  if (fonte.onde === ONDE_MUNDO) return fonte.pais || 'outros países';
  if (fonte.onde === ONDE_BRASIL) return 'Brasil';
  return `Brasil, ${fonte.onde}`;
}

/** A fonte casa com o lugar escolhido? '' = todos; 'Brasil' = o país inteiro e os estados; UF = só o estado. */
function casaOnde(fonte, onde) {
  if (!onde) return true;
  if (onde === ONDE_BRASIL) return fonte.onde !== ONDE_MUNDO;
  return fonte.onde === onde;
}

/**
 * Filtra as fontes por assunto, lugar e palavras (todas as palavras têm de aparecer, sem ligar para acento).
 * Assunto ou lugar desconhecido não filtra nada.
 * @param {ReadonlyArray<object>} fontes
 * @param {{assunto?: string, onde?: string, texto?: string}} [filtro]
 * @returns {object[]}
 */
export function filtrarFontes(fontes, filtro = {}) {
  const assunto = IDS_DOS_ASSUNTOS.has(filtro.assunto) ? filtro.assunto : '';
  const onde = ONDES.has(filtro.onde) ? filtro.onde : '';
  const palavras = textoDeBusca(String(filtro.texto ?? '').slice(0, 120)).split(' ').filter(Boolean);
  return (fontes || []).filter((f) => {
    if (assunto && f.assunto !== assunto) return false;
    if (!casaOnde(f, onde)) return false;
    if (!palavras.length) return true;
    const alvo = ` ${textoDeBusca([f.titulo, f.citacaoTela, f.citacaoCompleta, TIPOS[f.tipo], assuntoDe(f.assunto)?.nome, nomeDoOnde(f),
      COMO_CONFERIDA[f.comoConferida]?.rotulo].join(' '))} `;
    return palavras.every((p) => alvo.includes(p));
  });
}

/**
 * As fontes separadas por assunto, na ordem de ASSUNTOS; assunto sem fonte não aparece.
 * @param {ReadonlyArray<object>} fontes
 * @returns {{assunto: string, nome: string, fontes: object[]}[]}
 */
export function porAssunto(fontes) {
  return ASSUNTOS.map((a) => ({ assunto: a.id, nome: a.nome, fontes: (fontes || []).filter((f) => f.assunto === a.id) }))
    .filter((g) => g.fontes.length);
}

/**
 * As opções do filtro de lugar que têm fonte: todos, o Brasil, cada estado (em ordem) e outros países.
 * @param {ReadonlyArray<object>} fontes
 * @returns {{valor: string, rotulo: string, quantas: number}[]}
 */
export function opcoesDeOnde(fontes) {
  const lista = fontes || [];
  const saida = [{ valor: '', rotulo: 'Todos os lugares', quantas: lista.length }];
  const doBrasil = lista.filter((f) => f.onde !== ONDE_MUNDO).length;
  if (doBrasil) saida.push({ valor: ONDE_BRASIL, rotulo: 'Brasil (o país e os estados)', quantas: doBrasil });
  for (const uf of UFS) {
    const n = lista.filter((f) => f.onde === uf).length;
    if (n) saida.push({ valor: uf, rotulo: `Só o estado: ${uf}`, quantas: n });
  }
  const deFora = lista.filter((f) => f.onde === ONDE_MUNDO).length;
  if (deFora) saida.push({ valor: ONDE_MUNDO, rotulo: 'Outros países', quantas: deFora });
  return saida;
}

/**
 * Quantas fontes há, quantas foram conferidas (no arquivo ou por cálculo próprio) e quantas estão a conferir.
 * @param {ReadonlyArray<object>} fontes
 */
export function contarFontes(fontes) {
  const lista = fontes || [];
  const conferidas = lista.filter((f) => COMO_CONFERIDA[f.comoConferida]?.conferida === true).length;
  const porAssuntoContagem = {};
  for (const a of ASSUNTOS) porAssuntoContagem[a.id] = lista.filter((f) => f.assunto === a.id).length;
  return { total: lista.length, conferidas, aConferir: lista.length - conferidas, porAssunto: porAssuntoContagem };
}
