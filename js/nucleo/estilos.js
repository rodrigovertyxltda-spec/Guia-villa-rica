// Galeria de estilos de casa (dados/estilos.json): só leitura e busca.
// O banco é "exemplo, a revisar por arquiteto". Cada estilo traz a essência, os elementos (telhado, fachada, janelas
// e portas, piso, varanda, jardim, cores), a adaptação ao clima do Brasil, o que cabe em cada padrão, o que muda na
// reforma, o que o desenho mostra, o que ainda vem de memória, os avisos de estrutura de cada padrão (do banco revisado,
// só como texto) e as fontes da biblioteca (dados/fontes.json).
// NÃO tem efeito no orçamento: as perguntas e os efeitos de cada estilo nas contas da obra entram depois do
// "Detalhar a obra" (veja docs/PROGRESSO.md). Nada aqui escolhe ou sugere estilo: a tela só explica.
// Regra pura: não lê banco, rede nem tela; o arquivo vem de quem chama. Roda também no Node.

import { PADROES } from './modelo.js';
import { AVISO_ESTRUTURA } from './fontes.js';
import { normalizarParametros3d, problemasDosParametros3d } from './estilo-3d.js';

/** Versão do formato de dados/estilos.json que este arquivo lê. */
export const VERSAO_DOS_ESTILOS = 1;

/** O aviso do banco: aparece como selo "exemplo" na tela. */
export const AVISO_DOS_ESTILOS = 'exemplo, a revisar por arquiteto';

/** A linha fixa da galeria e de cada ficha. */
export const LINHA_FIXA = 'Inspiração para conversar com o arquiteto. O efeito no orçamento entra quando você detalhar a obra.';

/** O aviso de estrutura (o mesmo da biblioteca de fontes): vai junto de todo estilo que fala de laje, concreto, aço… */
export { AVISO_ESTRUTURA };

/** Como termina todo aviso de estrutura do banco de estilos (o texto da tela manda confirmar com o engenheiro). */
export const CONFIRME_COM_O_ENGENHEIRO = 'Confirme com o engenheiro.';

/** Os elementos de cada estilo, na ordem da ficha. */
export const ELEMENTOS = Object.freeze([
  Object.freeze({ id: 'telhado', nome: 'Telhado' }),
  Object.freeze({ id: 'fachada', nome: 'Fachada' }),
  Object.freeze({ id: 'janelas', nome: 'Janelas e portas' }),
  Object.freeze({ id: 'piso', nome: 'Piso' }),
  Object.freeze({ id: 'varanda', nome: 'Varanda' }),
  Object.freeze({ id: 'jardim', nome: 'Jardim' }),
  Object.freeze({ id: 'cores', nome: 'Cores' }),
]);

/** As partes de um estilo que podem estar marcadas "a revisar" (o que ainda vem de memória). */
export const PARTES = Object.freeze([
  'origem', 'essencia', 'elementos', ...ELEMENTOS.map((e) => `elementos.${e.id}`), 'clima', 'naReforma', 'padroes',
]);

/** Situações da conferência de um estilo. */
export const SITUACOES = Object.freeze(['conferido', 'em parte de memória']);

// Palavras de estrutura: quando um estilo fala delas, a tela mostra o aviso do engenheiro.
const ESTRUTURA = /\b(?:lajes?|concreto|aco|vigas?|pilar(?:es)?|fundac(?:ao|oes)|estrutur\w*|balanco|mezanino|cargas?|steel frame|wood frame|enxaimel)\b/;
// O que nunca vai para a tela: sinal de HTML, endereço de site.
const HTML_OU_SITE = /[<>]|https?:|www\./i;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TEXTO_MAXIMO = 600;
const AVISO_MAXIMO = 300;
const CAMPO_DO_AVISO = 'avisosDeEstrutura';

const ehTexto = (v, maximo = TEXTO_MAXIMO) => typeof v === 'string' && v.trim() !== '' && v.length <= maximo;
const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Texto para comparar: minúsculas, sem acento, apóstrofo único e espaços simples. */
export function textoDeBusca(texto) {
  return String(texto ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Os textos de um estilo que vão para a tela, com o campo de onde vêm (os avisos de estrutura vêm depois dos padrões). */
export function textosDoEstilo(estilo) {
  if (!ehObjeto(estilo)) return [];
  const e = estilo.elementos || {};
  const p = estilo.padroes || {};
  const avisos = Array.isArray(estilo[CAMPO_DO_AVISO]) ? estilo[CAMPO_DO_AVISO] : [];
  return [
    { campo: 'nome', texto: estilo.nome },
    { campo: 'origem', texto: estilo.origem },
    { campo: 'essencia', texto: estilo.essencia },
    ...ELEMENTOS.map((el) => ({ campo: `elementos.${el.id}`, texto: e[el.id] })),
    { campo: 'clima', texto: estilo.clima },
    { campo: 'naReforma', texto: estilo.naReforma },
    ...PADROES.map((padrao) => ({ campo: `padroes.${padrao}`, texto: p[padrao] })),
    ...avisos.map((a, i) => ({ campo: `${CAMPO_DO_AVISO}.${i}`, texto: ehObjeto(a) ? a.texto : undefined })),
    { campo: 'desenho.mostra', texto: estilo.desenho && estilo.desenho.mostra },
  ].filter((t) => typeof t.texto === 'string');
}

const ehDoAviso = (t) => t.campo.startsWith(`${CAMPO_DO_AVISO}.`);

/** Os problemas da lista de avisos de estrutura de um estilo (o campo é opcional: sem ele, o estilo não tem aviso). */
function problemasDosAvisos(avisos) {
  if (avisos === undefined) return [];
  if (!Array.isArray(avisos)) return ['avisos de estrutura fora do formato'];
  const p = [];
  const vistos = new Set();
  avisos.forEach((a, i) => {
    const onde = `aviso de estrutura ${i + 1}`;
    if (!ehObjeto(a)) { p.push(`${onde}: não é objeto`); return; }
    for (const chave of Object.keys(a)) if (!['texto', 'padroes'].includes(chave)) p.push(`${onde}: campo ${chave} desconhecido`);
    if (!ehTexto(a.texto, AVISO_MAXIMO)) p.push(`${onde}: texto vazio ou grande demais`);
    else {
      if (!a.texto.trim().endsWith(CONFIRME_COM_O_ENGENHEIRO)) p.push(`${onde}: não termina em "${CONFIRME_COM_O_ENGENHEIRO}"`);
      if (vistos.has(a.texto)) p.push(`${onde}: repetido`);
      vistos.add(a.texto);
    }
    if (!Array.isArray(a.padroes) || !a.padroes.length || a.padroes.some((x) => !PADROES.includes(x))
      || new Set(a.padroes).size !== a.padroes.length) p.push(`${onde}: padrões fora do formato`);
  });
  return p;
}

/** Os problemas de um estilo (lista vazia: está bom). `regioes`: ids de região que valem. */
function problemasDoEstilo(s, regioes) {
  if (!ehObjeto(s)) return ['estilo que não é objeto'];
  const p = [];
  if (typeof s.id !== 'string' || !ID.test(s.id) || s.id.length > 60) p.push(`id "${String(s.id)}" fora do formato`);
  if (!Number.isInteger(s.ordem) || s.ordem < 1) p.push('ordem fora do formato');
  for (const campo of ['nome', 'origem', 'essencia', 'clima', 'naReforma']) {
    if (!ehTexto(s[campo], campo === 'nome' ? 60 : TEXTO_MAXIMO)) p.push(`${campo} vazio ou grande demais`);
  }
  if (!regioes.has(s.regiao)) p.push(`região "${String(s.regiao)}" fora da lista`);
  if (!ehObjeto(s.elementos)) p.push('sem elementos');
  else {
    for (const el of ELEMENTOS) if (!ehTexto(s.elementos[el.id])) p.push(`elemento ${el.id} vazio`);
    for (const chave of Object.keys(s.elementos)) if (!ELEMENTOS.some((el) => el.id === chave)) p.push(`elemento ${chave} desconhecido`);
  }
  if (!ehObjeto(s.padroes)) p.push('sem padrões');
  else {
    for (const padrao of PADROES) if (!ehTexto(s.padroes[padrao])) p.push(`padrão ${padrao} vazio`);
    for (const chave of Object.keys(s.padroes)) if (!PADROES.includes(chave)) p.push(`padrão ${chave} desconhecido`);
  }
  if (!ehObjeto(s.desenho) || !ehTexto(s.desenho.mostra, 300)) p.push('desenho sem "mostra"');
  // parâmetros do 3D (opcional): listas fechadas de js/nucleo/estilo-3d.js
  if (s.parametros3d !== undefined) p.push(...problemasDosParametros3d(s.parametros3d));
  if (!ehObjeto(s.conferencia) || !SITUACOES.includes(s.conferencia.situacao) || !Array.isArray(s.conferencia.aRevisar)) {
    p.push('conferência fora do formato');
  } else {
    for (const parte of s.conferencia.aRevisar) if (!PARTES.includes(parte)) p.push(`parte a revisar "${String(parte)}" desconhecida`);
    const deMemoria = s.conferencia.aRevisar.length > 0;
    if (deMemoria !== (s.conferencia.situacao === 'em parte de memória')) p.push('situação não bate com as partes a revisar');
  }
  if (!Array.isArray(s.fontes) || s.fontes.some((id) => typeof id !== 'string' || !ID.test(id))) p.push('fontes fora do formato');
  p.push(...problemasDosAvisos(s[CAMPO_DO_AVISO]));
  for (const t of textosDoEstilo(s)) if (HTML_OU_SITE.test(t.texto)) p.push(`${t.campo}: sinal de HTML ou endereço de site`);
  // Sem nada do orçamento: os efeitos ficam para depois do Detalhar.
  for (const campo of ['efeitos', 'perguntas', 'noExemplo', 'faltaNoApp', 'respostasSugeridas', 'sugereNoDetalhar']) {
    if (Object.hasOwn(s, campo)) p.push(`campo de orçamento "${campo}" não entra na galeria`);
  }
  return p;
}

function problemasDoVerbete(g) {
  if (!ehObjeto(g)) return ['verbete que não é objeto'];
  const p = [];
  if (!ehTexto(g.termo, 60)) p.push('termo vazio');
  if (!ehTexto(g.oQueE, 300)) p.push(`"${String(g.termo)}": explicação vazia`);
  if (g.tambem !== undefined && (!Array.isArray(g.tambem) || !g.tambem.every((t) => ehTexto(t, 60)))) p.push(`"${String(g.termo)}": "tambem" fora do formato`);
  for (const t of [g.termo, g.oQueE, ...(Array.isArray(g.tambem) ? g.tambem : [])]) {
    if (typeof t === 'string' && HTML_OU_SITE.test(t)) p.push(`"${String(g.termo)}": sinal de HTML ou endereço de site`);
  }
  return p;
}

// Campos de uma fachada de casa comum (a seção "Fachadas" da galeria).
const CAMPOS_DA_FACHADA = Object.freeze(['id', 'ordem', 'nome', 'oQueE', 'materiais', 'dica', 'desenho']);

/** Os problemas de uma fachada de casa comum (lista vazia: está boa). */
function problemasDaFachada(f) {
  if (!ehObjeto(f)) return ['fachada que não é objeto'];
  const p = [];
  if (typeof f.id !== 'string' || !ID.test(f.id) || f.id.length > 60) p.push(`id "${String(f.id)}" fora do formato`);
  if (!Number.isInteger(f.ordem) || f.ordem < 1) p.push('ordem fora do formato');
  if (!ehTexto(f.nome, 60)) p.push('nome vazio ou grande demais');
  if (!ehTexto(f.oQueE, 300)) p.push('"oQueE" vazio ou grande demais');
  if (!Array.isArray(f.materiais) || f.materiais.length < 2 || f.materiais.length > 6 || !f.materiais.every((m) => ehTexto(m, 120))) p.push('materiais fora do formato');
  if (f.dica !== undefined && !ehTexto(f.dica, 200)) p.push('dica vazia ou grande demais');
  if (!ehObjeto(f.desenho) || !ehTexto(f.desenho.mostra, 300)) p.push('desenho sem "mostra"');
  for (const chave of Object.keys(f)) if (!CAMPOS_DA_FACHADA.includes(chave)) p.push(`campo ${chave} desconhecido`);
  const textos = [f.nome, f.oQueE, f.dica, f.desenho && f.desenho.mostra, ...(Array.isArray(f.materiais) ? f.materiais : [])];
  for (const t of textos) if (typeof t === 'string' && HTML_OU_SITE.test(t)) p.push('sinal de HTML ou endereço de site');
  return p;
}

/**
 * Confere dados/estilos.json inteiro.
 * @param {unknown} arquivo
 * @returns {{ok: boolean, erros: string[]}}
 */
export function validarEstilos(arquivo) {
  const erros = [];
  if (!ehObjeto(arquivo)) return { ok: false, erros: ['o arquivo não é um objeto'] };
  if (arquivo.versao !== VERSAO_DOS_ESTILOS) erros.push(`versão ${String(arquivo.versao)} (esperada ${VERSAO_DOS_ESTILOS})`);
  if (arquivo.exemplo !== true) erros.push('falta "exemplo": true');
  if (arquivo.aviso !== AVISO_DOS_ESTILOS) erros.push(`aviso diferente de "${AVISO_DOS_ESTILOS}"`);
  const regioes = new Set();
  if (!Array.isArray(arquivo.regioes) || !arquivo.regioes.length) erros.push('sem regiões');
  else {
    for (const r of arquivo.regioes) {
      if (!ehObjeto(r) || typeof r.id !== 'string' || !ID.test(r.id) || !ehTexto(r.nome, 40)) erros.push('região fora do formato');
      else if (regioes.has(r.id)) erros.push(`região "${r.id}" repetida`);
      else regioes.add(r.id);
    }
  }
  const ids = new Set();
  const ordens = new Set();
  if (!Array.isArray(arquivo.estilos) || !arquivo.estilos.length) erros.push('sem estilos');
  else {
    arquivo.estilos.forEach((s, i) => {
      for (const problema of problemasDoEstilo(s, regioes)) erros.push(`estilo ${i + 1}: ${problema}`);
      if (ehObjeto(s) && typeof s.id === 'string') {
        if (ids.has(s.id)) erros.push(`id "${s.id}" repetido`);
        ids.add(s.id);
      }
      if (ehObjeto(s) && Number.isInteger(s.ordem)) {
        if (ordens.has(s.ordem)) erros.push(`ordem ${s.ordem} repetida`);
        ordens.add(s.ordem);
      }
    });
  }
  if (arquivo.fachadas !== undefined) {
    if (!Array.isArray(arquivo.fachadas)) erros.push('fachadas fora do formato');
    else {
      const idsDasFachadas = new Set();
      arquivo.fachadas.forEach((f, i) => {
        for (const problema of problemasDaFachada(f)) erros.push(`fachada ${i + 1}: ${problema}`);
        if (ehObjeto(f) && typeof f.id === 'string') {
          if (idsDasFachadas.has(f.id)) erros.push(`fachada "${f.id}" repetida`);
          idsDasFachadas.add(f.id);
        }
      });
    }
  }
  const termos = new Set();
  if (!Array.isArray(arquivo.glossario)) erros.push('sem glossário');
  else {
    for (const g of arquivo.glossario) {
      for (const problema of problemasDoVerbete(g)) erros.push(`glossário: ${problema}`);
      if (ehObjeto(g) && typeof g.termo === 'string') {
        const chave = textoDeBusca(g.termo);
        if (termos.has(chave)) erros.push(`glossário: "${g.termo}" repetido`);
        termos.add(chave);
      }
    }
  }
  return { ok: erros.length === 0, erros };
}

function congelarEstilo(s) {
  return Object.freeze({
    id: s.id,
    ordem: s.ordem,
    nome: s.nome,
    regiao: s.regiao,
    origem: s.origem,
    essencia: s.essencia,
    elementos: Object.freeze(Object.fromEntries(ELEMENTOS.map((el) => [el.id, s.elementos[el.id]]))),
    clima: s.clima,
    naReforma: s.naReforma,
    padroes: Object.freeze(Object.fromEntries(PADROES.map((p) => [p, s.padroes[p]]))),
    avisosDeEstrutura: Object.freeze((s[CAMPO_DO_AVISO] || []).map((a) => Object.freeze({
      texto: a.texto,
      padroes: Object.freeze(PADROES.filter((p) => a.padroes.includes(p))),
    }))),
    desenho: Object.freeze({ mostra: s.desenho.mostra }),
    // como o 3D desenha a casa neste estilo (só o desenho; null quando o estilo não diz)
    parametros3d: normalizarParametros3d(s.parametros3d),
    conferencia: Object.freeze({ situacao: s.conferencia.situacao, aRevisar: Object.freeze([...s.conferencia.aRevisar]) }),
    fontes: Object.freeze([...new Set(s.fontes)]),
  });
}

/**
 * O banco pronto para a tela: estilo ou verbete com problema fica de fora (não derruba a tela). Tudo congelado,
 * estilos na ordem do campo `ordem`, regiões só as que têm estilo.
 * @param {unknown} arquivo dados/estilos.json já lido
 * @returns {{regioes: ReadonlyArray<{id: string, nome: string}>, estilos: ReadonlyArray<object>,
 *   glossario: ReadonlyArray<{termo: string, oQueE: string, tambem: ReadonlyArray<string>}>,
 *   fachadas: ReadonlyArray<{id: string, nome: string, oQueE: string, materiais: ReadonlyArray<string>, dica: string,
 *   desenho: {mostra: string}}>}} fachadas: as frentes de casa comum (seção "Fachadas"), na ordem
 */
export function lerEstilos(arquivo) {
  const a = ehObjeto(arquivo) ? arquivo : {};
  const todasAsRegioes = [];
  const vistas = new Set();
  for (const r of Array.isArray(a.regioes) ? a.regioes : []) {
    if (!ehObjeto(r) || typeof r.id !== 'string' || !ID.test(r.id) || !ehTexto(r.nome, 40) || vistas.has(r.id)) continue;
    vistas.add(r.id);
    todasAsRegioes.push(Object.freeze({ id: r.id, nome: r.nome }));
  }
  const estilos = [];
  const ids = new Set();
  for (const s of Array.isArray(a.estilos) ? a.estilos : []) {
    if (problemasDoEstilo(s, vistas).length || ids.has(s.id)) continue;
    ids.add(s.id);
    estilos.push(congelarEstilo(s));
  }
  estilos.sort((x, y) => x.ordem - y.ordem);
  const glossario = [];
  const termos = new Set();
  for (const g of Array.isArray(a.glossario) ? a.glossario : []) {
    if (problemasDoVerbete(g).length || termos.has(textoDeBusca(g.termo))) continue;
    termos.add(textoDeBusca(g.termo));
    glossario.push(Object.freeze({ termo: g.termo, oQueE: g.oQueE, tambem: Object.freeze([...(g.tambem || [])]) }));
  }
  glossario.sort((x, y) => x.termo.localeCompare(y.termo, 'pt-BR'));
  const fachadas = [];
  const idsDasFachadas = new Set();
  for (const f of Array.isArray(a.fachadas) ? a.fachadas : []) {
    if (problemasDaFachada(f).length || idsDasFachadas.has(f.id)) continue;
    idsDasFachadas.add(f.id);
    fachadas.push(Object.freeze({
      id: f.id,
      ordem: f.ordem,
      nome: f.nome,
      oQueE: f.oQueE,
      materiais: Object.freeze([...f.materiais]),
      dica: typeof f.dica === 'string' ? f.dica : '',
      desenho: Object.freeze({ mostra: f.desenho.mostra }),
    }));
  }
  fachadas.sort((x, y) => x.ordem - y.ordem);
  return Object.freeze({
    fachadas: Object.freeze(fachadas),
    regioes: Object.freeze(todasAsRegioes.filter((r) => estilos.some((s) => s.regiao === r.id))),
    estilos: Object.freeze(estilos),
    glossario: Object.freeze(glossario),
  });
}

/** O estilo pelo id (ou null). */
export function estiloDe(id, banco) {
  if (typeof id !== 'string' || !ID.test(id)) return null;
  return ((banco && banco.estilos) || []).find((s) => s.id === id) || null;
}

/** A região pelo id (ou null). */
export function regiaoDe(id, banco) {
  return ((banco && banco.regioes) || []).find((r) => r.id === id) || null;
}

/** Os estilos de uma região, na ordem; região vazia ou desconhecida: todos. */
export function estilosDaRegiao(banco, regiao) {
  const estilos = (banco && banco.estilos) || [];
  return regiaoDe(regiao, banco) ? estilos.filter((s) => s.regiao === regiao) : [...estilos];
}

/** Quantos estilos em cada região: { [id]: n }. */
export function contarPorRegiao(banco) {
  const contagem = {};
  for (const r of (banco && banco.regioes) || []) contagem[r.id] = 0;
  for (const s of (banco && banco.estilos) || []) if (Object.hasOwn(contagem, s.regiao)) contagem[s.regiao] += 1;
  return contagem;
}

/**
 * Busca por palavras (sem acento, sem diferença de maiúscula): o estilo entra quando todas as palavras aparecem no
 * nome, na região, na origem ou nos textos dele. Primeiro os que têm as palavras no nome. Texto vazio: nenhum.
 * Ex.: "casa americana" acha a casa de campo americana; "chale" acha o chalé.
 * @returns {object[]}
 */
export function buscarEstilos(texto, banco) {
  const palavras = textoDeBusca(texto).split(/[^a-z0-9'-]+/).filter((p) => p.length >= 2).slice(0, 12);
  if (!palavras.length) return [];
  const achados = [];
  for (const s of (banco && banco.estilos) || []) {
    const regiao = regiaoDe(s.regiao, banco);
    const nome = textoDeBusca(`${s.nome} ${regiao ? regiao.nome : ''}`);
    // Os avisos de estrutura não contam: a busca acha o estilo pelo que ele é, não pelo aviso ("concreto" do aviso do
    // telhado não traz o balinês).
    const tudo = textoDeBusca(`${nome} ${textosDoEstilo(s).filter((t) => !ehDoAviso(t)).map((t) => t.texto).join(' ')}`);
    if (!palavras.every((p) => tudo.includes(p))) continue;
    achados.push({ s, noNome: palavras.filter((p) => nome.includes(p)).length });
  }
  return achados.sort((a, b) => b.noNome - a.noNome || a.s.ordem - b.s.ordem).map((a) => a.s);
}

/** O endereço do desenho do estilo, relativo à raiz do app (o mesmo para todo id válido; null para id estranho). */
export function desenhoDoEstilo(id) {
  return typeof id === 'string' && ID.test(id) ? `img/estilos/${id}.svg` : null;
}

/** O endereço do desenho da fachada de casa comum, relativo à raiz do app (null para id estranho). */
export function desenhoDaFachada(id) {
  return typeof id === 'string' && ID.test(id) ? `img/fachadas/${id}.svg` : null;
}

/** A rota da seção de fachadas de casa comum. */
export const ROTA_DAS_FACHADAS = 'fachadas';

// Na fachada, só laje e estrutura pedem o aviso ("bloco de concreto" é material de parede, não estrutura nova).
const ESTRUTURA_DA_FACHADA = /\b(?:lajes?|estrutur\w*|balanco|mezanino)\b/;

/** A fachada cita laje ou mexe na estrutura? (A tela mostra o aviso do engenheiro.) */
export function fachadaFalaDeEstrutura(fachada) {
  if (!ehObjeto(fachada)) return false;
  const texto = textoDeBusca([fachada.oQueE, fachada.dica, ...(fachada.materiais || [])].filter(Boolean).join(' '));
  return ESTRUTURA_DA_FACHADA.test(texto);
}

// O estilo pela palavra da frase da barra ("casa estilo japonês", "casa japonesa", "chalé"): a lista FECHADA dos ids
// de dados/estilos.json, com o nome de cada um (o teste confere ids e nomes com o banco). "moderno" sozinho não
// escolhe um estilo (há mais de um moderno): fica a galeria. Conferência da junção A1, 07/12/2026.
const ESTILO_PELA_PALAVRA = Object.freeze([
  [/\bjapones(a|as|es)?\b/, 'japones', 'Japonês'],
  [/\bportugues(a|as)?\b/, 'portugues', 'Português'],
  [/\bbalines(a|as)?\b/, 'balines', 'Balinês'],
  [/\b(nordic[oa]s?|escandinav[oa]s?)\b/, 'nordico', 'Nórdico'],
  [/\bmediterrane[oa]s?\b/, 'mediterraneo', 'Mediterrâneo'],
  [/\btoscan[oa]s?\b/, 'toscano', 'Toscano'],
  [/\bminimalistas?\b/, 'minimalista', 'Minimalista'],
  [/\bindustrial\b/, 'industrial', 'Industrial'],
  [/\bcolonia(l|is)\b/, 'colonial', 'Colonial brasileiro'],
  [/\b(chales?|alpin[oa]s?)\b/, 'chale-alpino', 'Chalé de montanha'],
  [/\bfazenda\b/, 'casa-de-fazenda', 'Casa de fazenda'],
  [/\bpraia\b/, 'casa-de-praia', 'Casa de praia'],
  [/\b(american[oa]s?|farmhouse)\b/, 'farmhouse-moderno', 'Casa de campo americana'],
  [/\btropica(l|is)\b/, 'tropical-moderno', 'Tropical moderno'],
  [/\brustic[oa]s?\b/, 'rustico-madeira', 'Rústico de madeira'],
  [/\bcontemporane[oa]s?\b/, 'brasileiro-contemporaneo', 'Brasileiro contemporâneo'],
]);

/** As palavras de cada estilo (para o teste conferir com o banco). */
export const ESTILOS_PELA_PALAVRA = Object.freeze(ESTILO_PELA_PALAVRA.map(([, id, nome]) => Object.freeze({ id, nome })));

/**
 * O estilo que a frase nomeia ("casa estilo japonês" → japones), ou null (nenhum, ou "estilo moderno": a galeria).
 * @param {string} texto
 * @returns {{id: string, nome: string}|null}
 */
export function estiloPelaPalavra(texto) {
  const t = textoDeBusca(texto);
  if (!t) return null;
  const achado = ESTILO_PELA_PALAVRA.find(([re]) => re.test(t));
  return achado ? { id: achado[1], nome: achado[2] } : null;
}

/** A rota da ficha do estilo ('estilo-<id>') ou a da galeria ('estilos') quando o id é estranho. */
export function rotaDoEstilo(id) {
  return typeof id === 'string' && ID.test(id) ? `estilo-${id}` : 'estilos';
}

/** A rota da galeria já numa região ('estilos-<regiao>') ou a galeria inteira. */
export function rotaDaRegiao(regiao) {
  return typeof regiao === 'string' && /^[a-z]+$/.test(regiao) ? `estilos-${regiao}` : 'estilos';
}

/**
 * A parte do estilo ainda vem de memória (está "a revisar")? `parte`: 'origem', 'essencia', 'elementos.telhado',
 * 'clima', 'naReforma', 'padroes'… Um elemento fica a revisar também quando "elementos" inteiro está na lista.
 */
export function aRevisar(estilo, parte) {
  const lista = (estilo && estilo.conferencia && estilo.conferencia.aRevisar) || [];
  if (lista.includes(parte)) return true;
  return parte.startsWith('elementos.') && lista.includes('elementos');
}

/**
 * Os avisos de estrutura do estilo, do banco revisado: cada um com o texto (termina em "Confirme com o engenheiro.") e
 * os padrões em que vale, na ordem simples, médio, alto. Lista vazia quando não tem ou quando o campo está estranho.
 * @returns {ReadonlyArray<{texto: string, padroes: ReadonlyArray<string>}>}
 */
export function avisosDoEstilo(estilo) {
  if (!ehObjeto(estilo) || problemasDosAvisos(estilo[CAMPO_DO_AVISO]).length) return [];
  return (estilo[CAMPO_DO_AVISO] || []).map((a) => ({ texto: a.texto, padroes: PADROES.filter((p) => a.padroes.includes(p)) }));
}

/** Algum texto do estilo (fora os avisos) cita laje, concreto, aço, viga, pilar, fundação, mezanino…? (O aviso geral.) */
export function citaEstrutura(estilo) {
  return textosDoEstilo(estilo).some((t) => !ehDoAviso(t) && ESTRUTURA.test(textoDeBusca(t.texto)));
}

/**
 * O estilo fala de estrutura? Sim quando tem aviso de estrutura no padrão (telhado muito inclinado, varanda grande,
 * laje em balanço, perto do mar…) ou cita laje, concreto, aço, viga, pilar, fundação, mezanino… A tela mostra o aviso
 * do engenheiro.
 */
export function falaDeEstrutura(estilo) {
  return avisosDoEstilo(estilo).length > 0 || citaEstrutura(estilo);
}

// Uma palavra do glossário em forma de expressão: aceita o plural comum ("beirais", "arcos", "venezianas").
function expressaoDoTermo(termo) {
  const palavras = textoDeBusca(termo).split(' ').map((p) => {
    const limpa = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (/l$/.test(p)) return `${limpa.slice(0, -1)}(?:l|is)`;
    if (/ao$/.test(p)) return `${limpa.slice(0, -2)}(?:ao|oes|aes)`;
    if (/[rzs]$/.test(p)) return `${limpa}(?:es)?`;
    if (/[aeiou]$/.test(p)) return `${limpa}s?`;
    return limpa;
  });
  return new RegExp(`(?<![a-z0-9])${palavras.join('\\s+')}(?![a-z0-9])`);
}

/**
 * As palavras do glossário que aparecem nos textos do estilo (pelo termo ou por um nome em `tambem`), na ordem do
 * glossário. É o "O que é isso?" da ficha.
 */
export function termosDoEstilo(estilo, glossario) {
  const texto = textoDeBusca(textosDoEstilo(estilo).filter((t) => t.campo !== 'nome').map((t) => t.texto).join(' \n '));
  if (!texto) return [];
  return (glossario || []).filter((g) => [g.termo, ...(g.tambem || [])].some((t) => expressaoDoTermo(t).test(texto)));
}
