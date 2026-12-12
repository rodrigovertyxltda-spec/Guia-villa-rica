// A leitura de cada anexo (pedido do dono, 12/12/2026: "o app guarda cada um separado"; "use QUALQUER informação que
// ajude a chegar mais perto do preço"). Regra pura, sem tela.
//
// Toda leitura de projeto, de qualquer tipo, devolve a MESMA forma:
//   { ok, tipo, medicoes: [{ chave, nome, quantidade, unidade, origem, confianca }],
//     parametros: [{ chave, valor, origem, confianca }], avisos: string[], naoLido: string }
// - medicoes: quantidades medidas no projeto. Cada chave aponta, pelo leitor do tipo (itensDaMedicao), as etapas do
//   modelo que ela substitui; a quantidade entra no lugar da conta item por item (o material acompanha).
// - parametros: o que muda a CONTA (a mesma da calculadora): um campo do modelo (pavimentos, pé-direito, varanda…) ou
//   uma resposta do "Detalhar a obra" (dados/detalhes.json). O leitor do tipo traduz (respostaDoDetalhar); a pessoa
//   confirma cada um, e a mesma fórmula refaz o preço.
//
// Cada tipo tem o seu leitor, registrado aqui (registrarLeitor). Sem leitor, o anexo fica guardado com a linha
// TEXTO_SEM_LEITOR. A arquitetura é lida pela tela do levantamento (DXF, PDF, imagem com IA, conferência na tabela) e
// usa as chaves de CHAVES_DA_ARQUITETURA.

/** O anexo de um tipo que o app ainda não lê. */
export const TEXTO_SEM_LEITOR = 'Guardado. A leitura deste tipo de projeto vem depois.';

const LEITORES = new Map();

/**
 * Liga o leitor de um tipo de projeto.
 * @param {string} tipo arquitetonico | estrutural | eletrico | hidraulico | memorial | outro
 * @param {{ler?: (arquivo: Blob, o?: object) => Promise<object>, itensDaMedicao?: (chave: string) => unknown,
 *   respostaDoDetalhar?: (parametro: object, o?: {tipo: string}) => ({campo: string, valor: unknown}|{pergunta: string, opcao: string}|null)}} leitor
 *   itensDaMedicao: o que a chave substitui no modelo: uma lista de serviços (["alvenaria"]), { servicos: [...] } ou
 *   uma função (etapa) => boolean
 *   proposta (opcional): (medicoes, itens, servicos) => { mudam, semItemNoModelo, semItemNaObra, avisos }: o leitor
 *   troca insumo por insumo (projetos de engenharia: js/nucleo/leitores-de-projeto.js); com ela, itensDaMedicao só
 *   descreve a ligação
 */
export function registrarLeitor(tipo, leitor) {
  if (typeof tipo !== 'string' || !tipo || !leitor || typeof leitor !== 'object') throw new TypeError('registrarLeitor(tipo, leitor)');
  LEITORES.set(tipo, Object.freeze({ ...leitor }));
}

/** O leitor do tipo, ou null. */
export function leitorDoTipo(tipo) {
  return LEITORES.get(tipo) || null;
}

/** O tipo tem quem leia o arquivo (a arquitetura é lida pela tela do levantamento). */
export function temLeitura(tipo) {
  if (tipo === 'arquitetonico') return true;
  const l = LEITORES.get(tipo);
  return Boolean(l && typeof l.ler === 'function');
}

/** Só para os testes: tira o leitor do tipo. */
export function esquecerLeitor(tipo) {
  if (tipo !== 'arquitetonico') LEITORES.delete(tipo);
}

// ───────────────────────── a arquitetura ─────────────────────────

/** As chaves que a planta de arquitetura mede, com o nome curto, a unidade e os serviços do modelo que substituem. */
export const CHAVES_DA_ARQUITETURA = Object.freeze({
  'area-construida': { nome: 'Área construída', unidade: 'm²', servicos: [] },
  'alvenaria-m2': { nome: 'Alvenaria', unidade: 'm²', servicos: ['alvenaria', 'alvenaria-bloco'] },
  'reboco-interno-m2': { nome: 'Reboco de dentro', unidade: 'm²', servicos: ['reboco-interno'] },
  'reboco-externo-m2': { nome: 'Reboco de fora', unidade: 'm²', servicos: ['reboco-externo'] },
  'contrapiso-m2': { nome: 'Contrapiso', unidade: 'm²', servicos: ['contrapiso'] },
  'piso-m2': { nome: 'Piso', unidade: 'm²', servicos: ['piso-ceramico', 'piso-externo', 'piso-cimentado'] },
  'azulejo-m2': { nome: 'Azulejo', unidade: 'm²', servicos: ['revestimento-parede'] },
  'pintura-interna-m2': { nome: 'Pintura de dentro', unidade: 'm²', servicos: ['pintura-interna'] },
  'pintura-externa-m2': { nome: 'Pintura de fora', unidade: 'm²', servicos: ['pintura-externa'] },
  'portas-un': { nome: 'Portas', unidade: 'un', servicos: ['portas'] },
  'janelas-un': { nome: 'Janelas', unidade: 'un', servicos: ['janelas'] },
  'pe-direito-m': { nome: 'Pé-direito', unidade: 'm', servicos: [] },
});

/** Os parâmetros que a planta de arquitetura dá, e o campo do modelo de cada um. */
export const PARAMETROS_DA_ARQUITETURA = Object.freeze({
  andares: { nome: 'Andares', campo: 'pavimentos' },
  'pe-direito': { nome: 'Pé-direito', campo: 'peDireito', unidade: 'm' },
  'area-terreno': { nome: 'Área do terreno', campo: 'terrenoArea', unidade: 'm²', foraDoPreco: true },
  varanda: { nome: 'Varanda', campo: 'varanda' },
  gourmet: { nome: 'Área gourmet', campo: 'gourmet' },
  garagem: { nome: 'Vagas de garagem', campo: 'vagas' },
});

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * As medições da planta de arquitetura, na forma de toda leitura, a partir das contas do levantamento conferido.
 * Porta ou janela que a planta não mostrou fica de fora (não é zero: é "não mediu").
 * @param {object} contas levantamento.contasDoLevantamento
 * @param {{origem?: string, area?: number|null, confianca?: string}} [o]
 */
export function medicoesDaArquitetura(contas, o = {}) {
  if (!contas) return [];
  const origem = String(o.origem || '');
  const confianca = o.confianca || 'media';
  const valores = {
    'area-construida': typeof o.area === 'number' && o.area > 0 ? o.area : null,
    'alvenaria-m2': contas.alvenariaM2,
    'reboco-interno-m2': contas.paredeDentroM2,
    'reboco-externo-m2': contas.foraM2,
    'contrapiso-m2': contas.pisoM2,
    'piso-m2': contas.pisoM2,
    'azulejo-m2': contas.revestimentoM2,
    'pintura-interna-m2': contas.pinturaM2,
    'pintura-externa-m2': contas.foraM2,
    'portas-un': contas.portas > 0 ? contas.portas : null,
    'janelas-un': contas.janelas > 0 ? contas.janelas : null,
    'pe-direito-m': contas.peDireito,
  };
  return Object.entries(valores)
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v) && v > 0)
    .map(([chave, v]) => ({ chave, nome: CHAVES_DA_ARQUITETURA[chave].nome, quantidade: r2(v), unidade: CHAVES_DA_ARQUITETURA[chave].unidade, origem, confianca }));
}

/**
 * Os parâmetros que a planta de arquitetura dá: andares, pé-direito, área do terreno (escrita na planta) e, pelos
 * nomes dos cômodos, varanda, área gourmet e garagem.
 * @param {{casa?: object, peDireito?: number|null, areaDoTerreno?: number|null, origem?: string}} o
 */
export function parametrosDaArquitetura(o = {}) {
  const origem = String(o.origem || '');
  const saida = [];
  const por = (chave, valor, confianca = 'media') => saida.push({ chave, valor, origem, confianca });
  const casa = o.casa || {};
  if (Number(casa.andares) >= 1) por('andares', Number(casa.andares), casa.areaOrigem === 'pessoa' ? 'alta' : 'media');
  const pe = Number(o.peDireito);
  if (Number.isFinite(pe) && pe >= 2.4 && pe <= 4) por('pe-direito', r2(pe));
  const terreno = Number(o.areaDoTerreno);
  if (Number.isFinite(terreno) && terreno > 0) por('area-terreno', r2(terreno));
  const k = casa.contagem || {};
  if (k.varanda === true) por('varanda', true);
  if (k.gourmet === true) por('gourmet', true);
  if (Number(k.vagas) > 0) por('garagem', Math.min(4, Number(k.vagas)));
  return saida;
}

/** O que cada medição da arquitetura substitui no modelo. */
export function itensDaMedicaoDaArquitetura(chave) {
  const c = CHAVES_DA_ARQUITETURA[chave];
  return c ? { servicos: c.servicos } : null;
}

/** Parâmetro da arquitetura → campo do modelo. */
export function respostaDaArquitetura(parametro) {
  const p = parametro && PARAMETROS_DA_ARQUITETURA[parametro.chave];
  return p ? { campo: p.campo, valor: parametro.valor, ...(p.foraDoPreco ? { foraDoPreco: true } : {}) } : null;
}

registrarLeitor('arquitetonico', { itensDaMedicao: itensDaMedicaoDaArquitetura, respostaDoDetalhar: respostaDaArquitetura });

/**
 * O que o parâmetro muda na conta, pelo leitor do tipo: { campo, valor } (campo do modelo) ou { pergunta, opcao }
 * (resposta do "Detalhar a obra"). null quando o leitor não sabe.
 * @param {object} parametro
 * @param {string} tipo o tipo do anexo que deu o parâmetro
 * @param {{tipoDaObra?: string}} [o] casa-terrea | sobrado (a pergunta do "Detalhar a obra" muda de nome)
 */
export function alvoDoParametro(parametro, tipo, o = {}) {
  const l = leitorDoTipo(tipo);
  if (!parametro || !l || typeof l.respostaDoDetalhar !== 'function') return null;
  let alvo = null;
  try {
    alvo = l.respostaDoDetalhar(parametro, { tipo, tipoDaObra: o.tipoDaObra || 'casa-terrea' });
  } catch {
    return null;
  }
  if (!alvo || typeof alvo !== 'object') return null;
  if (typeof alvo.campo === 'string' && alvo.campo) return { campo: alvo.campo, valor: alvo.valor, ...(alvo.foraDoPreco ? { foraDoPreco: true } : {}) };
  if (typeof alvo.pergunta === 'string' && typeof alvo.opcao === 'string') return { pergunta: alvo.pergunta, opcao: alvo.opcao };
  return null;
}

/**
 * As linhas do leitor (avisos, o que não leu) prontas para a tela: curtas e simples. Sai o exemplo tirado do arquivo
 * ("ex.: …": texto cru, pode ter nome de loja ou de pessoa) e a linha que fala de norma, lei, imposto ou obrigação.
 * @param {string|string[]} linhas
 * @param {number} [maximo]
 */
export function linhasParaATela(linhas, maximo = 4) {
  const lista = Array.isArray(linhas) ? linhas : typeof linhas === 'string' && linhas ? [linhas] : [];
  const saida = [];
  for (const bruta of lista) {
    let t = String(bruta ?? '').replace(/[\u0000-\u001f<>]/g, ' ');
    t = t.replace(/\s*\(ex\.:[^)]*\)/gi, '').replace(/\s+/g, ' ').trim();
    if (!t || /\b(nbr|abnt|normas?|leis?|decreto|obrigat[óo]ri[oa]s?|impostos?|tributos?|icms|iss|inss)\b/i.test(t)) continue;
    if (t.length > 160) t = `${t.slice(0, 157).trimEnd()}…`;
    if (!saida.includes(t)) saida.push(t);
    if (saida.length >= maximo) break;
  }
  return saida;
}

/**
 * A leitura de um anexo, limpa: a forma de sempre, com as listas filtradas (o que vem de outro leitor não quebra a
 * tela). Uma leitura que falhou vira { ok: false, naoLido }. naoLido e avisos (texto ou lista) passam por
 * linhasParaATela; o trecho cru do arquivo não passa. precisaIA (foto ou PDF escaneado) e foto ficam.
 */
export function leituraLimpa(lida, tipo) {
  const l = lida && typeof lida === 'object' ? lida : {};
  const texto = (v, max = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, max);
  const medicoes = (Array.isArray(l.medicoes) ? l.medicoes : []).filter((m) => m && typeof m.chave === 'string' && m.chave.trim() && Number.isFinite(Number(m.quantidade)) && Number(m.quantidade) >= 0)
    .slice(0, 200).map((m) => ({ chave: texto(m.chave, 60), nome: texto(m.nome || m.chave, 80), quantidade: Number(m.quantidade), unidade: texto(m.unidade, 12), origem: texto(m.origem, 120), confianca: texto(m.confianca, 12) }));
  const parametros = (Array.isArray(l.parametros) ? l.parametros : []).filter((p) => p && typeof p.chave === 'string' && p.chave.trim() && p.valor !== undefined && p.valor !== null)
    .slice(0, 60).map((p) => ({ chave: texto(p.chave, 60), valor: typeof p.valor === 'number' || typeof p.valor === 'boolean' ? p.valor : texto(p.valor, 80), origem: texto(p.origem, 120), confianca: texto(p.confianca, 12) }));
  return {
    ok: l.ok === true,
    tipo: typeof l.tipo === 'string' ? l.tipo : tipo,
    medicoes,
    parametros,
    avisos: linhasParaATela(l.avisos, 6),
    naoLido: linhasParaATela(l.naoLido, 3).join(' '),
    ...(l.precisaIA === true ? { precisaIA: true } : {}),
    ...(l.foto === true ? { foto: true } : {}),
  };
}

// ───────────────────────── os parâmetros na conta da calculadora ─────────────────────────

const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const numeroNaTela = (v) => (typeof v === 'number' ? String(Math.round(v * 100) / 100).replace('.', ',') : String(v ?? ''));
const textoDoValor = (v, unidade = '') => {
  if (v === true) return 'sim';
  if (v === false || v === null || v === undefined || v === '') return 'não';
  return `${numeroNaTela(v)}${unidade ? ` ${unidade}` : ''}`;
};

function perguntaDoBanco(banco, tipo, perguntaId) {
  const bloco = ehObjeto(banco) && ehObjeto(banco.tipos) ? banco.tipos[tipo] : null;
  if (!bloco || !Array.isArray(bloco.perguntas)) return null;
  return [...bloco.perguntas, ...(Array.isArray(bloco.ligados) ? bloco.ligados : [])].find((p) => p && p.id === perguntaId) || null;
}

/** O nome curto da pergunta do "Detalhar a obra" ("casa-telhado" → "Telhado"). */
function nomeDaPergunta(pergunta, id) {
  if (pergunta && typeof pergunta.nome === 'string' && pergunta.nome) return pergunta.nome;
  const curto = String(id || '').replace(/^(casa|sobrado|obra)-/, '').replace(/-/g, ' ');
  return curto ? curto.charAt(0).toUpperCase() + curto.slice(1) : 'Escolha';
}

/**
 * A linha "antes → depois" de um parâmetro na conta: { rotulo, antes, depois }. Para um campo do modelo, o valor da
 * entrada de agora (ou o do modelo); para uma resposta do "Detalhar a obra", a opção respondida (ou a do padrão).
 * @param {{chave: string, valor: unknown}} parametro
 * @param {{campo?: string, valor?: unknown, pergunta?: string, opcao?: string}} alvo alvoDoParametro
 * @param {{entrada: object, modelo?: object|null, banco?: object|null}} o
 */
export function linhaDoParametro(parametro, alvo, o = {}) {
  const e = ehObjeto(o.entrada) ? o.entrada : {};
  if (alvo && alvo.campo) {
    const def = (o.modelo && Array.isArray(o.modelo.campos) ? o.modelo.campos : []).find((c) => c && c.campo === alvo.campo) || null;
    const daArq = Object.values(PARAMETROS_DA_ARQUITETURA).find((p) => p.campo === alvo.campo);
    const rotulo = (daArq && daArq.nome) || (def && def.rotulo) || alvo.campo;
    const unidade = (def && def.unidade) || (daArq && daArq.unidade) || '';
    let antes = ehObjeto(e.extras) && Object.hasOwn(e.extras, alvo.campo) ? e.extras[alvo.campo] : ehObjeto(e.valores) ? e.valores[alvo.campo] : undefined;
    if ((antes === undefined || antes === '') && def) antes = def.tipo === 'sim-nao' ? false : def.padrao ?? (def.tipo === 'inteiro' ? 0 : undefined);
    if (alvo.campo === 'pavimentos' && (antes === undefined || antes === '')) antes = e.tipo === 'sobrado' ? 2 : 1;
    return { rotulo, antes: antes === undefined ? 'pela conta' : textoDoValor(antes, unidade), depois: textoDoValor(alvo.valor, unidade) };
  }
  if (alvo && alvo.pergunta) {
    const p = perguntaDoBanco(o.banco, e.tipo, alvo.pergunta);
    const opcoes = p && Array.isArray(p.opcoes) ? p.opcoes : [];
    const rotuloDe = (id) => (opcoes.find((x) => x && x.id === id) || {}).rotulo || id;
    const respondida = ehObjeto(e.detalhes) && ehObjeto(e.detalhes.respostas) ? e.detalhes.respostas[alvo.pergunta] : null;
    const doPadrao = p && ehObjeto(p.padrao) ? p.padrao[e.padrao || 'medio'] : null;
    return {
      rotulo: nomeDaPergunta(p, alvo.pergunta),
      antes: respondida && respondida !== 'pulou' ? rotuloDe(respondida) : doPadrao ? `${rotuloDe(doPadrao)} (padrão)` : 'padrão',
      depois: rotuloDe(alvo.opcao),
    };
  }
  return { rotulo: String(parametro && parametro.chave || ''), antes: '', depois: textoDoValor(parametro && parametro.valor) };
}

/**
 * A entrada da calculadora com os parâmetros escolhidos: campo do modelo em valores (quando já é da tela) ou em extras;
 * resposta do "Detalhar a obra" em detalhes.respostas. O que fica fora do preço (área do terreno, na casa sem
 * terreno) e o campo "pavimentos" (o tipo da casa sai dos andares, no bloco da casa) não mudam a entrada aqui.
 * @param {object} entrada a entrada da calculadora (entradaDaCasa)
 * @param {Array<{campo?: string, valor?: unknown, pergunta?: string, opcao?: string, foraDoPreco?: boolean}>} alvos
 * @param {number} versao a versão dos detalhes (VERSAO_DOS_DETALHES)
 */
export function entradaComParametros(entrada, alvos, versao) {
  const e = { ...entrada, valores: { ...(entrada.valores || {}) }, extras: { ...(entrada.extras || {}) } };
  const respostas = { ...(ehObjeto(entrada.detalhes) && ehObjeto(entrada.detalhes.respostas) ? entrada.detalhes.respostas : {}) };
  for (const a of alvos || []) {
    if (!a) continue;
    if (a.campo) {
      if (a.foraDoPreco || a.campo === 'pavimentos') continue;
      if (Object.hasOwn(e.valores, a.campo)) e.valores[a.campo] = numeroNaTela(a.valor);
      else if (typeof a.valor === 'boolean') {
        if (a.valor) e.extras[a.campo] = true;
        else delete e.extras[a.campo];
      } else if (typeof a.valor === 'number' && Number.isFinite(a.valor)) e.extras[a.campo] = a.valor;
    } else if (a.pergunta && a.opcao) respostas[a.pergunta] = a.opcao;
  }
  if (!Object.keys(e.extras).length) delete e.extras;
  if (Object.keys(respostas).length) e.detalhes = { versao, respostas };
  return e;
}
