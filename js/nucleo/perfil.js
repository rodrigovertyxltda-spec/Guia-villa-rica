// Perfil da pessoa e o início do app (docs/inicio-do-app.md; dados/perguntas-iniciais.json). Decisão do dono de
// 06/12/2026: usar primeiro, perguntar depois; o cadastro se completa com o uso; nada de questionário na entrada.
// Puro: sem DOM, sem banco, sem fetch. Recebe o perfil, o JSON das perguntas e o instante (`agora`, ISO) por parâmetro
// e devolve valores novos: nunca altera o que recebeu. Quem lê e grava `contas.perfil` é js/perfil.js (aparelho).
//
// O que mora aqui:
// - lerPerguntas, validarPerguntas: o JSON das perguntas, conferido antes de usar (quebrado: nenhuma pergunta aparece).
// - perfilVazio, limparPerfil: o formato da seção 7.2, só com os campos da seção 7.3 (nada de CPF, endereço, e-mail,
//   data de nascimento nem renda: campo fora da lista não entra).
// - completarPeloUso: o perfil aprende com o que a pessoa já faz (os acontecimentos da seção 11), pelas regras da 7.4;
//   conferenciaPendente: a conferência de quem já usa (3.4) ainda tem o que aprender das obras criadas.
// - perguntaDaVez: a pergunta ou a sugestão que cabe num momento; uma por tela; nunca o que o app já sabe; o que já
//   apareceu as `vezes` do JSON (1, se não diz) não volta numa visita nova.
// - mostrou: a tela desenhou a pergunta ou a sugestão (guarda que apareceu, para não voltar sem fim).
// - responder, pular, decidirSugestao, tirar: o que a pessoa faz com a pergunta, com a sugestão e em Meu perfil.
// - ufDoPerfil, atuacaoDaConta, perfisDaConta, listaDaContaEhPadrao: o que as outras partes leem.
// - precisaDasBoasVindas, perguntaDaEntrada, destinoDaEntrada, novaMarca, limparMarca, escolhaPendente, podeAplicar:
//   a primeira abertura (seção 2) e a pergunta "O que você quer fazer?" (seção 5.1).
// - oQueSabe, oQueFalta: as linhas de Meu perfil (seção 8), sem porcentagem.
// - juntarPerfis: o perfil do aparelho com o da conta do servidor (seção 7.6, outra frente).
// Quem deduz são estas regras, não a IA: nada do perfil vai para a IA e a IA não preenche nem sugere nada aqui.
// Texto devolvido (perguntas, sugestões, linhas de Meu perfil) é texto: a tela põe como texto, nunca como HTML.

import { UFS } from './modelo.js';

/** Versão do formato de `contas.perfil`. */
export const VERSAO_DO_PERFIL = 1;

/** Os campos do perfil (seção 7.3), na ordem de Meu perfil. Nenhum outro entra. */
export const CAMPOS_DO_PERFIL = Object.freeze(['nome', 'objetivo', 'uf', 'cidade', 'atuacao', 'oficio', 'celular']);

/** O que a pessoa quer fazer. */
export const OBJETIVOS = Object.freeze(['construir', 'uma-area', 'reforma', 'obra-comecada']);

/** Quem a pessoa é na obra. */
export const ATUACOES = Object.freeze(['construir', 'profissional', 'engenheiro-arquiteto', 'loja', 'outro']);

/** Origens do que a pessoa disse (valem mais). */
export const ORIGENS_INFORMADAS = Object.freeze(['resposta', 'entrar', 'conta']);

/** Origens do que o app viu (valem menos; nunca trocam o que a pessoa disse). */
export const ORIGENS_DEDUZIDAS = Object.freeze(['obra', 'calculadora', 'equipe']);

/**
 * Entre duas deduções (seção 7.4, regra 3): a obra criada e o convite aceito valem mais do que uma conta feita na
 * calculadora (um toque de curiosidade não vence a obra de verdade). No mesmo peso, fica a primeira.
 */
export const PESO_DA_DEDUCAO = Object.freeze({ obra: 2, equipe: 2, calculadora: 1 });

/** Todas as origens de um campo. */
export const ORIGENS = Object.freeze([...ORIGENS_INFORMADAS, ...ORIGENS_DEDUZIDAS]);

/**
 * Registros de pergunta que não são uma opção: "Agora não", "Tirar" (Meu perfil), "Pular" (só a pergunta da entrada) e
 * "mostrada" (apareceu e ficou sem resposta: não é recusa; só não volta sozinha numa visita nova).
 */
export const AGORA_NAO = 'agora-nao';
export const TIROU = 'tirou';
export const PULAR = 'pular';
export const MOSTRADA = 'mostrada';

/** Situações de uma sugestão. */
export const SITUACOES_DA_SUGESTAO = Object.freeze(['esperando', 'aceita', 'recusada']);

/** Os acontecimentos que as telas avisam (seção 11). */
export const ACONTECIMENTOS = Object.freeze(['boas-vindas', 'entrou', 'obra-criada', 'calculou', 'entrou-na-equipe', 'conta', 'nome-mudou', 'conferir']);

/** Campos que "Tirar", em Meu perfil, apaga. O nome muda (não some) e o celular só muda pela conta. */
export const CAMPOS_QUE_SE_TIRAM = Object.freeze(['objetivo', 'uf', 'cidade', 'atuacao', 'oficio']);

/** Tamanho máximo dos campos de texto. */
export const TAMANHO = Object.freeze({ nome: 80, cidade: 60, oficio: 60 });

/**
 * A chave local da marca das boas-vindas, sem o prefixo (dados.local grava 'goi-boas-vindas'): só { vista }, o
 * aparelho já viu a tela. A escolha mora em outra chave (CHAVE_DA_ESCOLHA, adiante, com novaMarca).
 */
export const CHAVE_DA_MARCA = 'boas-vindas';

/** As condições de `soSe` no JSON e o nome delas em `tem` (o que existe agora no app). */
export const CONDICOES = Object.freeze({ 'preco-por-estado': 'precoPorEstado', 'rota-medir': 'rotaMedir' });

/** De onde cada campo pode vir. */
const ORIGENS_DO_CAMPO = Object.freeze({
  nome: Object.freeze(['resposta', 'entrar', 'conta', 'equipe']),
  objetivo: Object.freeze(['resposta', 'obra', 'calculadora']),
  uf: Object.freeze(['resposta', 'obra', 'calculadora']),
  cidade: Object.freeze(['resposta', 'obra']),
  atuacao: Object.freeze(['resposta', 'entrar', 'equipe']),
  oficio: Object.freeze(['resposta']),
  celular: Object.freeze(['conta']),
});

/** Campos cuja dedução muda preço ou papel: só entram depois de uma sugestão aceita (confirmado). */
const SO_COM_SUGESTAO = Object.freeze(['uf', 'cidade', 'atuacao']);

/** O campo de cada sugestão quando o JSON não veio (para limpar o perfil sem perder uma recusa). */
const CAMPO_DA_SUGESTAO = Object.freeze({ 'sugestao-estado': 'uf', 'sugestao-profissional': 'atuacao' });

const PERFIS_DE_CONTA = Object.freeze(['construir', 'profissional']);
/** O que um botão das boas-vindas faz além de abrir uma rota. */
const ACOES_DA_ENTRADA = Object.freeze(['obra-de-exemplo']);
const ID = /^[a-z0-9-]{1,40}$/;
const ID_DE_VALOR = /^[A-Za-z0-9-]{1,40}$/;
const ID_DE_DOCUMENTO = /^[A-Za-z0-9_-]{1,64}$/;
const FORMATO_DA_ROTA = /^[a-z0-9-]+$/;
const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const MAXIMO_DE_REGISTROS = 40;
/** Id de valor (texto de verdade: `ID.test(undefined)` daria certo, porque vira 'undefined'). */
const ehId = (v) => typeof v === 'string' && ID.test(v);
const MAXIMO_DO_PORQUE = 90;
const MAXIMO_DE_BOTOES = 5;
/** Teto de `vezes` no JSON e da contagem de vezes que algo apareceu (dado de fora não cresce sem fim). */
const MAXIMO_DE_VEZES = 9;

// ───────────────────────── miudezas ─────────────────────────

const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const proprio = (o, chave) => (ehObjeto(o) && Object.hasOwn(o, chave) ? o[chave] : undefined);
const lista = (v) => (Array.isArray(v) ? v : []);
const copia = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const informado = (registro) => Boolean(registro) && (ORIGENS_INFORMADAS.includes(registro.origem) || registro.confirmado === true);
/** O peso de uma dedução (PESO_DA_DEDUCAO); outra origem: 0. */
const pesoDaDeducao = (origem) => (Object.hasOwn(PESO_DA_DEDUCAO, origem) ? PESO_DA_DEDUCAO[origem] : 0);
/** A dedução `origem` troca o registro que está no campo? Só um deduzido de peso menor (a calculadora, pela obra). */
const deducaoTroca = (registro, origem) => Boolean(registro) && !informado(registro) && pesoDaDeducao(origem) > pesoDaDeducao(registro.origem);
const recusa =(resposta) => resposta === AGORA_NAO || resposta === TIROU;
/** Uma contagem de vezes certa (inteiro de 1 a MAXIMO_DE_VEZES), ou 0. */
const contagem = (v) => (Number.isInteger(v) && v > 0 ? Math.min(v, MAXIMO_DE_VEZES) : 0);
/** Quantas visitas a pergunta ou a sugestão já apareceu (o registro já limpo). */
const vezesMostrada = (registro) => (ehObjeto(registro) ? contagem(registro.mostradas) : 0);
/** Em quantas visitas a pergunta ou a sugestão pode aparecer (`vezes` do JSON; sem o campo, uma). */
const vezesDe = (def) => contagem(def && def.vezes) || 1;
const vezesCertas = (v) => v === undefined || (Number.isInteger(v) && v >= 1 && v <= MAXIMO_DE_VEZES);

/** Um instante ISO completo (ou Date) → texto ISO; o resto → null. */
function instante(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  return typeof v === 'string' && INSTANTE.test(v) && !Number.isNaN(Date.parse(v)) ? v : null;
}

const tempoDe = (registro) => {
  const ms = registro && typeof registro.quando === 'string' ? Date.parse(registro.quando) : NaN;
  return Number.isNaN(ms) ? -Infinity : ms;
};

/** Texto de uma linha: sem caractere de controle nem invisível, espaços juntos, aparado, até `maximo` letras. */
function textoLimpo(v, maximo) {
  if (typeof v !== 'string') return '';
  const limpo = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\u2060\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(limpo).slice(0, maximo).join('').trim();
}

/** DDD + número, só dígitos (10 ou 11), como js/servicos/auth.js; o resto → ''. */
function limparCelular(v) {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : '';
}

const idDeDocumento = (v) => (typeof v === 'string' && ID_DE_DOCUMENTO.test(v) ? v : null);

/** Troca {chave} por texto. Chave sem valor fica como está. */
function trocar(modelo, valores) {
  return String(modelo).replace(/\{(\w+)\}/g, (tudo, chave) => {
    const v = Object.hasOwn(valores, chave) ? valores[chave] : null;
    return v === null || v === undefined || v === '' ? tudo : String(v);
  });
}

const comMaiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function congelar(v) {
  if (v && typeof v === 'object') {
    for (const filho of Object.values(v)) congelar(filho);
    Object.freeze(v);
  }
  return v;
}

/** O interruptor dos testes (seção 12.1): só o valor false desliga uma parte. */
const desligado = (interruptor, parte) => ehObjeto(interruptor) && interruptor[parte] === false;

// ───────────────────────── o JSON das perguntas ─────────────────────────

const conferidas = new WeakMap();

/** O JSON das perguntas, se está certo; senão null (e nenhuma pergunta aparece). Confere uma vez por objeto. */
function regras(perguntas) {
  if (!ehObjeto(perguntas)) return null;
  if (!conferidas.has(perguntas)) conferidas.set(perguntas, validarPerguntas(perguntas).length === 0);
  return conferidas.get(perguntas) ? perguntas : null;
}

const textoCurto = (t, maximo = 200) => typeof t === 'string' && t.trim() !== '' && t.length <= maximo && !/[\n<>]/.test(t);
const mesmoConjunto = (a, b) => a.length === b.length && new Set(a).size === a.length && a.every((x) => b.includes(x));

function conferirLeva(leva, onde, erro, idsDePergunta) {
  if (!ehObjeto(leva)) return erro(`${onde}: leva`);
  if (leva.rota !== undefined && !(typeof leva.rota === 'string' && FORMATO_DA_ROTA.test(leva.rota))) erro(`${onde}: rota`);
  for (const chave of ['comObras', 'comObrasProprias']) {
    if (leva[chave] !== undefined && !(typeof leva[chave] === 'string' && FORMATO_DA_ROTA.test(leva[chave]))) erro(`${onde}: ${chave}`);
  }
  if (leva.acao !== undefined && !ACOES_DA_ENTRADA.includes(leva.acao)) erro(`${onde}: acao`);
  if (leva.abrirAObra !== undefined && !(leva.abrirAObra === true && leva.acao === 'obra-de-exemplo')) erro(`${onde}: abrirAObra só com a obra de exemplo`);
  if (leva.calculadora !== undefined && !(ehObjeto(leva.calculadora) && typeof leva.calculadora.tipo === 'string' && ID.test(leva.calculadora.tipo))) erro(`${onde}: calculadora.tipo`);
  if (leva.pergunta !== undefined && !(idsDePergunta && idsDePergunta.includes(leva.pergunta))) erro(`${onde}: pergunta ${leva.pergunta}`);
  return undefined;
}

function conferirGrava(grava, onde, erro, campos) {
  if (!ehObjeto(grava)) return erro(`${onde}: grava`);
  for (const [campo, valor] of Object.entries(grava)) {
    if (!campos.includes(campo)) erro(`${onde}: grava ${campo}, que não é campo do perfil`);
    else if (typeof valor !== 'string' || (!/\{\w+\}/.test(valor) && valorDoCampo(campo, valor, null) === null)) erro(`${onde}: grava ${campo} = ${valor}`);
  }
  return undefined;
}

/**
 * Confere o JSON das perguntas (dados/perguntas-iniciais.json). Nunca falha.
 * @param {any} bruto
 * @returns {string[]} o que está errado (vazio: pode usar)
 */
export function validarPerguntas(bruto) {
  const erros = [];
  const erro = (t) => { erros.push(t); };
  if (!ehObjeto(bruto)) return ['o arquivo não é um objeto'];
  if (bruto.versao !== 1) erro('versao: 1');
  if (!textoCurto(bruto.rotuloAgoraNao, 30)) erro('rotuloAgoraNao');
  // As listas são lidas com .find e .map adiante: precisam ser listas de verdade.
  for (const nome of ['momentos', 'estados', 'oficios', 'campos', 'perguntas', 'sugestoes']) {
    if (!Array.isArray(bruto[nome])) erro(`${nome}: lista`);
  }

  const momentos = lista(bruto.momentos).filter((m) => ehObjeto(m) && typeof m.id === 'string' && ID.test(m.id)).map((m) => m.id);
  if (!momentos.length || momentos.length !== lista(bruto.momentos).length || new Set(momentos).size !== momentos.length) erro('momentos: ids únicos');

  const estados = lista(bruto.estados);
  if (!mesmoConjunto(estados.map((e) => (ehObjeto(e) ? e.sigla : null)), [...UFS]) || !estados.every((e) => textoCurto(e.nome, 40))) erro('estados: as 27 siglas, cada uma com o nome');
  const oficios = lista(bruto.oficios);
  const idsDeOficio = oficios.map((o) => (ehObjeto(o) ? o.id : null));
  if (!oficios.length || new Set(idsDeOficio).size !== oficios.length || !oficios.every((o) => ehObjeto(o) && ehId(o.id) && textoCurto(o.rotulo, 40))) erro('oficios: ids únicos, cada um com o rótulo');

  const valores = ehObjeto(bruto.valores) ? bruto.valores : {};
  if (!ehObjeto(valores.objetivo) || !mesmoConjunto(Object.keys(valores.objetivo), [...OBJETIVOS]) || !Object.values(valores.objetivo).every((t) => textoCurto(t, 60))) erro('valores.objetivo');
  if (!ehObjeto(valores.atuacao) || !mesmoConjunto(Object.keys(valores.atuacao), [...ATUACOES]) || !Object.values(valores.atuacao).every((t) => textoCurto(t, 60))) erro('valores.atuacao');

  const campos = lista(bruto.campos);
  const nomesDeCampo = campos.map((c) => (ehObjeto(c) ? c.campo : null));
  if (!mesmoConjunto(nomesDeCampo, [...CAMPOS_DO_PERFIL])) erro('campos: exatamente os campos do perfil (seção 7.3)');
  for (const c of campos) {
    if (ehObjeto(c) && !(textoCurto(c.rotulo, 40) && textoCurto(c.porQue, MAXIMO_DO_PORQUE))) erro(`campos ${c.campo}: rótulo e porquê em uma linha`);
  }

  if (!ehObjeto(bruto.origens) || !ORIGENS.every((o) => textoCurto(bruto.origens[o], 60)) || !textoCurto(bruto.origens.obraQueSaiu, 60)) erro('origens: o texto de cada origem');
  const qvm = ehObjeto(bruto.quemValeMais) ? bruto.quemValeMais : {};
  if (!mesmoConjunto(lista(qvm.informado), [...ORIGENS_INFORMADAS]) || !mesmoConjunto(lista(qvm.deduzido), [...ORIGENS_DEDUZIDAS])) erro('quemValeMais');
  if (!ehObjeto(bruto.objetivoPeloTipo) || !Object.entries(bruto.objetivoPeloTipo).every(([t, o]) => ehId(t) && OBJETIVOS.includes(o))) erro('objetivoPeloTipo');

  const idsDePergunta = lista(bruto.perguntas).map((q) => (ehObjeto(q) ? q.id : null));
  const entrada = bruto.entrada;
  if (!ehObjeto(entrada)) erro('entrada');
  else {
    if (!(typeof entrada.id === 'string' && ID.test(entrada.id)) || idsDePergunta.includes(entrada.id)) erro('entrada.id');
    if (!textoCurto(entrada.texto, 60) || !textoCurto(entrada.porQue, MAXIMO_DO_PORQUE)) erro('entrada: texto e porquê');
    if (entrada.campo !== 'objetivo') erro('entrada.campo: objetivo');
    if (!momentos.includes(entrada.momento)) erro('entrada.momento');
    const opcoes = lista(entrada.opcoes);
    if (!opcoes.length || new Set(opcoes.map((o) => o && o.id)).size !== opcoes.length || opcoes.some((o) => o && (o.id === PULAR || o.id === MOSTRADA))) erro('entrada.opcoes: ids únicos');
    for (const o of opcoes) {
      const onde = `entrada ${o && o.id}`;
      if (!ehObjeto(o) || !ehId(o.id) || !textoCurto(o.rotulo, 60) || (o.sub !== undefined && !textoCurto(o.sub, 60))) { erro(`${onde}: id e rótulo`); continue; }
      conferirGrava(o.grava, onde, erro, CAMPOS_DO_PERFIL);
      if (o.escolhas !== undefined) {
        const escolhas = lista(o.escolhas);
        if (!escolhas.length || new Set(escolhas.map((e) => e && e.id)).size !== escolhas.length) erro(`${onde}: escolhas`);
        for (const e of escolhas) {
          if (!ehObjeto(e) || !ehId(e.id) || !textoCurto(e.rotulo, 40)) erro(`${onde}: escolha`);
          else conferirLeva(e.leva, `${onde} ${e.id}`, erro, null);
        }
        // O título do grupo também é um botão: leva ao lugar mais geral (a calculadora em "Reforma de quê?" ou em
        // "Outra"). Opcional; sem ele, o título é só o nome do grupo.
        if (o.leva !== undefined) conferirLeva(o.leva, `${onde} (o título)`, erro, null);
      } else conferirLeva(o.leva, onde, erro, null);
    }
    if (!ehObjeto(entrada.pular) || !textoCurto(entrada.pular.rotulo, 30)) erro('entrada.pular');
    else conferirLeva(entrada.pular.leva, 'entrada pular', erro, null);
  }

  const perguntas = lista(bruto.perguntas);
  if (!perguntas.length || new Set(idsDePergunta).size !== perguntas.length) erro('perguntas: ids únicos');
  for (const q of perguntas) {
    const onde = `pergunta ${q && q.id}`;
    if (!ehObjeto(q) || !ehId(q.id)) { erro(`${onde}: id`); continue; }
    if (!textoCurto(q.texto, 60) || !textoCurto(q.porQue, MAXIMO_DO_PORQUE)) erro(`${onde}: texto e porquê em uma linha`);
    if (q.textoNoPerfil !== undefined && !textoCurto(q.textoNoPerfil, 60)) erro(`${onde}: textoNoPerfil`);
    if (q.campo !== null && !CAMPOS_DO_PERFIL.includes(q.campo)) erro(`${onde}: campo`);
    if (q.forma !== 'botoes' && q.forma !== 'lista') erro(`${onde}: forma`);
    if (!momentos.includes(q.momento)) erro(`${onde}: momento`);
    if (q.soSe !== undefined && !lista(q.soSe).every((c) => Object.hasOwn(CONDICOES, c))) erro(`${onde}: soSe`);
    if (q.agoraNao !== undefined && q.agoraNao !== false && !ehObjeto(q.agoraNao)) erro(`${onde}: agoraNao`);
    if (!vezesCertas(q.vezes)) erro(`${onde}: vezes, de 1 a ${MAXIMO_DE_VEZES}`);
    if (q.extra !== undefined && !(ehObjeto(q.extra) && CAMPOS_DO_PERFIL.includes(q.extra.campo) && textoCurto(q.extra.rotulo, 40) && Number.isInteger(q.extra.maximo))) erro(`${onde}: extra`);
    if (q.opcoes === 'estados' || q.opcoes === 'oficios') {
      if (q.forma !== 'lista') erro(`${onde}: ${q.opcoes} é lista`);
      conferirGrava(q.grava, onde, erro, CAMPOS_DO_PERFIL);
    } else {
      const opcoes = lista(q.opcoes);
      if (!opcoes.length || opcoes.length > MAXIMO_DE_BOTOES || new Set(opcoes.map((o) => o && o.id)).size !== opcoes.length) erro(`${onde}: de 1 a ${MAXIMO_DE_BOTOES} opções com ids únicos`);
      for (const o of opcoes) {
        if (!ehObjeto(o) || !ehId(o.id) || recusa(o.id) || o.id === PULAR || o.id === MOSTRADA || !textoCurto(o.rotulo, 40) || (o.sub !== undefined && !textoCurto(o.sub, 60))) { erro(`${onde}: opção`); continue; }
        conferirGrava(o.grava, `${onde} ${o.id}`, erro, CAMPOS_DO_PERFIL);
        if (o.soSe !== undefined && !lista(o.soSe).every((c) => Object.hasOwn(CONDICOES, c))) erro(`${onde} ${o.id}: soSe`);
        if (o.leva !== undefined) conferirLeva(o.leva, `${onde} ${o.id}`, erro, idsDePergunta);
      }
    }
  }
  // semOpcoes aponta opções que existem na pergunta seguinte.
  for (const q of perguntas) {
    for (const o of Array.isArray(q && q.opcoes) ? q.opcoes : []) {
      const leva = ehObjeto(o) ? o.leva : null;
      if (!ehObjeto(leva) || leva.semOpcoes === undefined) continue;
      const seguinte = perguntas.find((p) => p && p.id === leva.pergunta);
      const ids = seguinte && Array.isArray(seguinte.opcoes) ? seguinte.opcoes.map((x) => x && x.id) : [];
      if (!lista(leva.semOpcoes).every((id) => ids.includes(id))) erro(`pergunta ${q.id} ${o.id}: semOpcoes`);
    }
  }

  const sugestoes = lista(bruto.sugestoes);
  if (new Set(sugestoes.map((s) => s && s.id)).size !== sugestoes.length) erro('sugestoes: ids únicos');
  for (const s of sugestoes) {
    const onde = `sugestão ${s && s.id}`;
    if (!ehObjeto(s) || !ehId(s.id)) { erro(`${onde}: id`); continue; }
    if (!SO_COM_SUGESTAO.includes(s.campo)) erro(`${onde}: campo (só o que muda preço ou papel vira sugestão)`);
    const origensDoCampo = Object.hasOwn(ORIGENS_DO_CAMPO, s.campo) ? ORIGENS_DO_CAMPO[s.campo] : [];
    if (!lista(s.de).length || !lista(s.de).every((o) => ORIGENS_DEDUZIDAS.includes(o) && origensDoCampo.includes(o))) erro(`${onde}: de`);
    const textos = typeof s.texto === 'string' ? [s.texto] : (ehObjeto(s.texto) ? Object.values(s.texto) : []);
    if (!textos.length || !textos.every((t) => textoCurto(t, 70))) erro(`${onde}: texto`);
    if (!ehObjeto(s.linha) || !lista(s.de).every((o) => textoCurto(s.linha[o], 70))) erro(`${onde}: linha de cada origem`);
    if (ehObjeto(s.linha) && s.linha.pacote !== undefined && !textoCurto(s.linha.pacote, 70)) erro(`${onde}: linha do pacote`);
    if (!textoCurto(s.porQue, MAXIMO_DO_PORQUE)) erro(`${onde}: porquê`);
    const ids = lista(s.opcoes).map((o) => o && o.id);
    if (!mesmoConjunto(ids, ['usar', 'nao']) || !lista(s.opcoes).every((o) => textoCurto(o.rotulo, 30))) erro(`${onde}: opções usar e nao`);
    if (!momentos.includes(s.momento)) erro(`${onde}: momento`);
    if (!vezesCertas(s.vezes)) erro(`${onde}: vezes, de 1 a ${MAXIMO_DE_VEZES}`);
    if (s.junto !== undefined && !lista(s.junto).every((c) => c === 'cidade')) erro(`${onde}: junto`);
    if (s.valorPeloPapel !== undefined && !(ehObjeto(s.valorPeloPapel) && Object.values(s.valorPeloPapel).every((v) => valorDoCampo(s.campo, v, null) !== null))) erro(`${onde}: valorPeloPapel`);
    if (ehObjeto(s.texto) && ehObjeto(s.valorPeloPapel) && !Object.values(s.valorPeloPapel).every((v) => textoCurto(s.texto[v], 70))) erro(`${onde}: texto de cada valor`);
  }

  const ape = bruto.atuacaoPelaEntrada;
  if (!ehObjeto(ape) || typeof ape.soComCelular !== 'boolean' || !ORIGENS_INFORMADAS.includes(ape.origem)
    || !lista(ape.pelosPerfis).length || !lista(ape.pelosPerfis).every((r) => ehObjeto(r) && PERFIS_DE_CONTA.includes(r.tem) && ATUACOES.includes(r.atuacao))
    || !ehObjeto(ape.escolhas) || !Object.values(ape.escolhas).every((e) => ehObjeto(e) && lista(e.perfis).every((x) => PERFIS_DE_CONTA.includes(x)) && ATUACOES.includes(e.atuacao))) {
    erro('atuacaoPelaEntrada');
  }
  const pdc = bruto.perfisDaConta;
  if (!ehObjeto(pdc) || !mesmoConjunto(lista(pdc.valores), [...PERFIS_DE_CONTA]) || !ehObjeto(pdc.poe) || !mesmoConjunto(Object.keys(pdc.poe), [...ATUACOES])
    || !Object.values(pdc.poe).every((v) => v === null || PERFIS_DE_CONTA.includes(v))
    || !lista(pdc.nuncaTira).every((v) => PERFIS_DE_CONTA.includes(v)) || !lista(pdc.padrao).length || !lista(pdc.padrao).every((v) => PERFIS_DE_CONTA.includes(v))) {
    erro('perfisDaConta');
  }
  return erros;
}

/**
 * O JSON das perguntas pronto para usar (cópia congelada), ou null se está errado.
 * @param {any} bruto conteúdo de dados/perguntas-iniciais.json
 * @returns {object|null}
 */
export function lerPerguntas(bruto) {
  if (validarPerguntas(bruto).length) return null;
  const pronto = congelar(copia(bruto));
  conferidas.set(pronto, true);
  return pronto;
}

function acharPergunta(json, id) {
  if (json.entrada.id === id) return json.entrada;
  return json.perguntas.find((q) => q.id === id) || null;
}

/** As opções de uma pergunta, com o id e o rótulo (as listas de estados e de ofícios vêm do JSON). */
function opcoesDaPergunta(q, json) {
  if (q.opcoes === 'estados') return json.estados.map((e) => ({ id: e.sigla, rotulo: trocar(q.rotuloDaOpcao || '{nome}', { nome: e.nome, sigla: e.sigla }) }));
  if (q.opcoes === 'oficios') return json.oficios.map((o) => ({ id: o.id, rotulo: o.rotulo }));
  return lista(q.opcoes);
}

/** O que `tem` diz que existe agora cobre todas as condições? */
function cumpre(condicoes, tem) {
  return lista(condicoes).every((c) => Object.hasOwn(CONDICOES, c) && ehObjeto(tem) && tem[CONDICOES[c]] === true);
}

/** As perguntas que falam de um campo (inclusive a entrada e o extra do estado, para a cidade). */
const perguntasDoCampo = (json, campo) => [json.entrada, ...json.perguntas].filter((q) => q.campo === campo || (ehObjeto(q.extra) && q.extra.campo === campo));

/** A pergunta que abre o campo em Meu perfil (e onde "Tirar" fica marcado). */
function perguntaDoCampo(json, campo) {
  if (json.entrada.campo === campo) return json.entrada;
  const doCampo = json.perguntas.filter((q) => q.campo === campo);
  return doCampo.find((q) => !q.discreta && !q.depoisDe) || doCampo[0] || json.perguntas.find((q) => ehObjeto(q.extra) && q.extra.campo === campo) || null;
}

// ───────────────────────── o perfil ─────────────────────────

/** Um valor certo para o campo, ou null. */
function valorDoCampo(campo, v, json) {
  switch (campo) {
    case 'nome': return textoLimpo(v, TAMANHO.nome) || null;
    case 'cidade': return textoLimpo(v, TAMANHO.cidade) || null;
    case 'objetivo': return OBJETIVOS.includes(v) ? v : null;
    case 'atuacao': return ATUACOES.includes(v) ? v : null;
    case 'uf': {
      const sigla = typeof v === 'string' ? v.trim().toUpperCase() : '';
      return UFS.includes(sigla) ? sigla : null;
    }
    case 'oficio': {
      // Um id (os ofícios da pergunta ou a lista grande de dados/profissoes.json) ou a profissão escrita pela pessoa
      // ("Outra: escrever a minha"): texto limpo, sem sinal de código, até 60 letras. Sempre mostrado como texto.
      if (typeof v !== 'string') return null;
      if (ID.test(v) && v.length >= 2) return v;
      const escrita = textoLimpo(v.replace(/[<>{}`\\]/g, ' '), TAMANHO.oficio);
      return escrita.length >= 2 ? escrita : null;
    }
    case 'celular': return limparCelular(v) || null;
    default: return null;
  }
}

function limparCampo(campo, bruto, json) {
  if (!ehObjeto(bruto)) return null;
  const valor = valorDoCampo(campo, bruto.valor, json);
  const { origem } = bruto;
  if (valor === null || !ORIGENS_DO_CAMPO[campo].includes(origem)) return null;
  const deduzido = ORIGENS_DEDUZIDAS.includes(origem);
  const confirmado = deduzido && bruto.confirmado === true;
  if (deduzido && SO_COM_SUGESTAO.includes(campo) && !confirmado) return null;
  const limpo = { valor, origem, obra: origem === 'obra' || origem === 'equipe' ? idDeDocumento(bruto.obra) : null };
  if (confirmado) limpo.confirmado = true;
  limpo.quando = instante(bruto.quando);
  return limpo;
}

function limparRegistroDePergunta(bruto) {
  if (!ehObjeto(bruto) || typeof bruto.resposta !== 'string' || !ID_DE_VALOR.test(bruto.resposta)) return null;
  const limpo = {
    resposta: bruto.resposta,
    detalhe: typeof bruto.detalhe === 'string' && ID_DE_VALOR.test(bruto.detalhe) ? bruto.detalhe : null,
    quando: instante(bruto.quando),
  };
  // Apareceu e ficou sem resposta: quantas visitas (sem a contagem, uma). Só esse registro tem a contagem.
  if (limpo.resposta === MOSTRADA) limpo.mostradas = contagem(bruto.mostradas) || 1;
  return limpo;
}

function campoDaSugestao(id, json) {
  if (json) {
    const def = json.sugestoes.find((s) => s.id === id);
    return def ? def.campo : null;
  }
  return Object.hasOwn(CAMPO_DA_SUGESTAO, id) ? CAMPO_DA_SUGESTAO[id] : null;
}

function limparSugestao(id, bruto, json) {
  const campo = campoDaSugestao(id, json);
  if (!campo || !ehObjeto(bruto)) return null;
  const valor = valorDoCampo(campo, bruto.valor, json);
  const { origem } = bruto;
  if (valor === null || !ORIGENS_DEDUZIDAS.includes(origem) || !ORIGENS_DO_CAMPO[campo].includes(origem) || !SITUACOES_DA_SUGESTAO.includes(bruto.situacao)) return null;
  const limpa = { valor, origem, obra: origem === 'obra' || origem === 'equipe' ? idDeDocumento(bruto.obra) : null, situacao: bruto.situacao, quando: instante(bruto.quando) };
  const cidade = campo === 'uf' && ehObjeto(bruto.junto) ? valorDoCampo('cidade', bruto.junto.cidade, json) : null;
  if (cidade) limpa.junto = { cidade };
  // Já apareceu na tela (mostrou): quantas visitas e quando foi a última. Sem a contagem, a data sozinha vale uma.
  const mostradaEm = instante(bruto.mostradaEm);
  const mostradas = contagem(bruto.mostradas) || (mostradaEm ? 1 : 0);
  if (mostradas) {
    limpa.mostradas = mostradas;
    limpa.mostradaEm = mostradaEm;
  }
  return limpa;
}

/** O perfil de quem ainda não disse nada (conta sem o campo `perfil` vale como este). */
export function perfilVazio() {
  return { versao: VERSAO_DO_PERFIL, campos: {}, perguntas: {}, sugestoes: {}, conferidoEm: null };
}

/**
 * O perfil no formato da seção 7.2, só com o que o app entende: campo fora da lista da 7.3, valor errado, origem que
 * não serve para o campo e dedução de estado ou papel que não foi aceita ficam de fora. Recusas nunca se perdem.
 * O que já apareceu também não se perde: `perguntas[id] = { resposta: 'mostrada', detalhe: null, quando, mostradas }`
 * e, na sugestão, `mostradas` (visitas) e `mostradaEm` (ISO | null), só quando já apareceu (função mostrou).
 * @param {any} bruto `contas.perfil` como veio do banco (ou qualquer outra coisa)
 * @param {{perguntas?: object}} [o] o JSON das perguntas: com ele, ofícios e sugestões são conferidos pela lista
 * @returns {{versao: number, campos: object, perguntas: object, sugestoes: object, conferidoEm: string|null}}
 */
export function limparPerfil(bruto, { perguntas } = {}) {
  const json = regras(perguntas);
  const p = perfilVazio();
  if (!ehObjeto(bruto)) return p;
  for (const campo of CAMPOS_DO_PERFIL) {
    const limpo = limparCampo(campo, proprio(bruto.campos, campo), json);
    if (limpo) p.campos[campo] = limpo;
  }
  if (ehObjeto(bruto.perguntas)) {
    for (const [id, registro] of Object.entries(bruto.perguntas).slice(0, MAXIMO_DE_REGISTROS)) {
      const limpo = ID.test(id) ? limparRegistroDePergunta(registro) : null;
      if (limpo) p.perguntas[id] = limpo;
    }
  }
  if (ehObjeto(bruto.sugestoes)) {
    for (const [id, registro] of Object.entries(bruto.sugestoes).slice(0, MAXIMO_DE_REGISTROS)) {
      const limpa = ID.test(id) ? limparSugestao(id, registro, json) : null;
      if (limpa) p.sugestoes[id] = limpa;
    }
  }
  p.conferidoEm = instante(bruto.conferidoEm);
  return p;
}

/** A pessoa pulou ou tirou alguma pergunta deste campo: nem pergunta, nem sugestão, nem dedução calada voltam. */
function campoRecusado(p, campo, json) {
  return perguntasDoCampo(json, campo).some((q) => {
    const r = proprio(p.perguntas, q.id);
    return Boolean(r) && recusa(r.resposta);
  });
}

/** O app já sabe o campo, venha de onde vier (o perfil e, de segurança, a conta). */
function sabe(p, campo, conta, json) {
  if (p.campos[campo]) return true;
  if (!ehObjeto(conta)) return false;
  if (campo === 'atuacao') return atuacaoDaConta(conta, { perguntas: json }) !== null;
  if (campo === 'nome') return textoLimpo(conta.nome, TAMANHO.nome) !== '';
  if (campo === 'celular') return limparCelular(conta.celular) !== '';
  return false;
}

function gravar(p, campo, valor, origem, obra, quando, confirmado = false) {
  const registro = { valor, origem, obra: obra || null };
  if (confirmado) registro.confirmado = true;
  registro.quando = quando;
  p.campos[campo] = registro;
}

/**
 * Seção 7.4. modo 'informado': a pessoa disse (troca o que havia, menos o mesmo valor já informado);
 * 'preencher': informado que só completa (não troca informado e respeita a recusa);
 * 'deducao': o app viu (só entra se o campo está vazio, ou com uma dedução de peso menor: a obra troca a da
 * calculadora; e se o campo não foi recusado). Devolve true se gravou.
 */
function aprender(p, campo, valorBruto, origem, obra, quando, json, modo) {
  const valor = valorDoCampo(campo, valorBruto, json);
  if (valor === null || !ORIGENS_DO_CAMPO[campo].includes(origem)) return false;
  const atual = p.campos[campo];
  if (modo === 'deducao') {
    if ((atual && !deducaoTroca(atual, origem)) || campoRecusado(p, campo, json) || SO_COM_SUGESTAO.includes(campo)) return false;
  } else if (modo === 'preencher') {
    if (informado(atual) || campoRecusado(p, campo, json)) return false;
  } else if (informado(atual) && atual.valor === valor) {
    return false;
  }
  gravar(p, campo, valor, origem, obra, quando);
  return true;
}

/** Cria a sugestão (uma vez só por id: nem de outra obra), se o campo ainda não é sabido nem foi recusado. */
function criarSugestao(p, id, valorBruto, origem, obra, junto, quando, json) {
  const def = json.sugestoes.find((s) => s.id === id);
  if (!def || !lista(def.de).includes(origem)) return null;
  const valor = valorDoCampo(def.campo, valorBruto, json);
  if (valor === null || Object.hasOwn(p.sugestoes, id) || p.campos[def.campo] || campoRecusado(p, def.campo, json)) return null;
  const registro = { valor, origem, obra: origem === 'calculadora' ? null : idDeDocumento(obra), situacao: 'esperando', quando };
  const cidade = lista(def.junto).includes('cidade') && ehObjeto(junto) ? valorDoCampo('cidade', junto.cidade, json) : null;
  if (cidade) registro.junto = { cidade };
  p.sugestoes[id] = registro;
  return id;
}

/** O nome de uma obra pela lista (texto, até 80 letras), ou ''. */
function nomeDaObra(obras, id) {
  if (!id) return '';
  const obra = lista(obras).find((o) => ehObjeto(o) && o.id === id);
  return obra ? textoLimpo(obra.nome, 80) : '';
}

/** O texto da origem ("da obra Casa nova"), com o nome da obra; obra que não está mais aqui: "de uma obra sua". */
function textoDaOrigem(json, origem, nome) {
  const modelo = json.origens[origem];
  if (!/\{obra\}/.test(modelo)) return modelo;
  if (nome) return trocar(modelo, { obra: nome });
  return origem === 'obra' ? json.origens.obraQueSaiu : modelo.replace(/\s*\{obra\}/, '');
}

function montarSugestao(def, registro, json, nome) {
  const valores = { uf: registro.valor, papel: registro.valor };
  const texto = typeof def.texto === 'string' ? def.texto : def.texto[registro.valor];
  const modeloDaLinha = def.linha[registro.origem];
  let linha = '';
  if (modeloDaLinha) {
    if (!/\{obra\}/.test(modeloDaLinha) || nome) linha = trocar(modeloDaLinha, { obra: nome });
    else if (registro.origem === 'obra' && !registro.obra && typeof def.linha.pacote === 'string') linha = def.linha.pacote; // das obras do pacote
    else linha = registro.origem === 'obra' ? `${comMaiuscula(json.origens.obraQueSaiu)}.` : modeloDaLinha.replace(/\s*\{obra\}/, '');
  }
  return {
    tipo: 'sugestao',
    id: def.id,
    campo: def.campo,
    valor: registro.valor,
    origem: registro.origem,
    obra: registro.obra,
    texto: trocar(texto, valores),
    linha,
    porQue: def.porQue,
    opcoes: def.opcoes.map((o) => ({ id: o.id, rotulo: trocar(o.rotulo, valores) })),
  };
}

function montarPergunta(q, json, tem, sem = []) {
  const opcoes = opcoesDaPergunta(q, json)
    .filter((o) => !sem.includes(o.id) && cumpre(o.soSe, tem))
    .map((o) => (o.sub ? { id: o.id, rotulo: o.rotulo, sub: o.sub } : { id: o.id, rotulo: o.rotulo }));
  return {
    tipo: 'pergunta',
    id: q.id,
    campo: q.campo ?? null,
    texto: q.texto,
    porQue: q.porQue,
    forma: q.forma,
    momento: q.momento,
    discreta: q.discreta === true,
    opcoes,
    agoraNao: q.agoraNao === false ? null : json.rotuloAgoraNao,
    extra: ehObjeto(q.extra) ? { campo: q.extra.campo, rotulo: q.extra.rotulo, maximo: q.extra.maximo, opcional: q.extra.opcional !== false } : null,
  };
}

/** A sugestão esperando para o campo, se ainda vale (o campo não é sabido nem foi recusado). */
function sugestaoQueVale(p, def, conta, json) {
  const registro = proprio(p.sugestoes, def.id);
  if (!registro || registro.situacao !== 'esperando') return null;
  if (sabe(p, def.campo, conta, json) || campoRecusado(p, def.campo, json)) return null;
  return registro;
}

/**
 * Ainda pode aparecer? Na visita em que já apareceu (redesenho da mesma tela), sempre; numa visita nova, só se ainda não
 * apareceu as `vezes` do JSON. O que apareceu e ficou sem resposta não volta sozinho: fica em Meu perfil.
 */
const aindaPode = (registro, def, nestaVisita) => nestaVisita || vezesMostrada(registro) < vezesDe(def);

/**
 * A pergunta cabe agora? Olha o perfil inteiro: o que o app sabe, o que já foi respondido, pulado, tirado ou mostrado.
 * nestaVisita: a pergunta já está na tela que chama (`apareceu`).
 */
function perguntaCabe(p, q, json, tem, conta, nestaVisita) {
  if (q.depoisDe || q.momento === json.entrada.momento) return false; // só em seguida da resposta que leva a ela
  if (!cumpre(q.soSe, tem)) return false;
  const registro = proprio(p.perguntas, q.id);
  if (registro && (registro.resposta !== MOSTRADA || !aindaPode(registro, q, nestaVisita))) return false; // já respondida, pulada, tirada ou mostrada
  if (q.campo && (sabe(p, q.campo, conta, json) || campoRecusado(p, q.campo, json))) return false;
  return opcoesDaPergunta(q, json).some((o) => cumpre(o.soSe, tem));
}

// ───────────────────────── a pergunta da vez ─────────────────────────

/**
 * A pergunta (ou a sugestão de um toque) que cabe neste momento, ou null. Uma só por tela: com algo já mostrado nesta
 * tela (`apareceu`), outra não aparece, nem depois da resposta (nunca duas seguidas). Com uma sugestão esperando para
 * o campo, ela aparece no lugar da pergunta (o app não pergunta do zero o que já deduziu).
 * No máximo uma vez (`vezes` do JSON; sem o campo, uma): o que a tela já mostrou (mostrou) e ficou sem resposta não
 * volta numa visita nova (sem lembrete insistente); o redesenho da mesma visita continua valendo por `apareceu`. A
 * sugestão mostrada e deixada de lado também segura a pergunta do mesmo campo (nem do zero); as duas ficam em Meu
 * perfil (oQueFalta). Na visita seguinte pode vir a próxima que ainda não apareceu (o estado antes do profissional).
 * @param {object} perfil `contas.perfil`
 * @param {string} momento id de `momentos` no JSON: 'calculadora-sem-medida', 'primeiro-preco', 'depois-do-resultado',
 *   'algo-de-profissional' ou 'tela-inicial'
 * @param {{perguntas: object, tem?: {precoPorEstado?: boolean, rotaMedir?: boolean}, verComo?: boolean,
 *   apareceu?: string[]|boolean, obras?: object[], conta?: object|null, interruptor?: object}} o
 *   apareceu: ids da pergunta ou sugestão já mostradas nesta tela (a mesma volta a aparecer ao redesenhar);
 *   obras: para o nome da obra na linha da sugestão; conta: a conta ativa (a escolha da tela de entrar conta como
 *   sabida); interruptor: window.GOI_INICIO_DO_APP (perfil: false → null)
 * @returns {null|{tipo: 'pergunta', id: string, campo: string|null, texto: string, porQue: string, forma: string,
 *   momento: string, discreta: boolean, opcoes: Array<{id: string, rotulo: string, sub?: string}>, agoraNao: string|null,
 *   extra: object|null}|{tipo: 'sugestao', id: string, campo: string, valor: string, origem: string, obra: string|null,
 *   texto: string, linha: string, porQue: string, opcoes: Array<{id: 'usar'|'nao', rotulo: string}>}}
 */
export function perguntaDaVez(perfil, momento, { perguntas, tem = {}, verComo = false, apareceu = [], obras = [], conta = null, interruptor } = {}) {
  const json = regras(perguntas);
  if (!json || verComo || desligado(interruptor, 'perfil') || typeof momento !== 'string' || apareceu === true) return null;
  const p = limparPerfil(perfil, { perguntas: json });
  const vistas = lista(apareceu).filter((x) => typeof x === 'string');
  const nestaVisita = (id) => vistas.includes(id);
  /** A sugestão ainda vale e ainda pode aparecer agora (registro), ou null. */
  const sugestaoDaVez = (def) => {
    const registro = sugestaoQueVale(p, def, conta, json);
    return registro && aindaPode(registro, def, nestaVisita(def.id)) ? registro : null;
  };
  let achada = null;
  for (const q of json.perguntas) {
    if (q.momento !== momento || !perguntaCabe(p, q, json, tem, conta, nestaVisita(q.id))) continue;
    const def = q.campo ? json.sugestoes.find((s) => s.campo === q.campo && sugestaoQueVale(p, s, conta, json)) : null;
    if (def && !sugestaoDaVez(def)) continue; // deduzida, já mostrada e deixada de lado: nem ela nem a pergunta do zero
    achada = def ? montarSugestao(def, p.sugestoes[def.id], json, nomeDaObra(obras, p.sugestoes[def.id].obra)) : montarPergunta(q, json, tem);
    break;
  }
  if (!achada) {
    const def = json.sugestoes.find((s) => s.momento === momento && sugestaoDaVez(s));
    if (def) achada = montarSugestao(def, p.sugestoes[def.id], json, nomeDaObra(obras, p.sugestoes[def.id].obra));
  }
  if (!achada) return null;
  if (vistas.length && !nestaVisita(achada.id)) return null;
  return achada;
}

/**
 * A pessoa viu a pergunta ou a sugestão que perguntaDaVez devolveu: guarda que apareceu, para ela não voltar sem fim
 * numa visita nova (no máximo as `vezes` do JSON; sem o campo, uma). Vista quer dizer que o texto do cartão entrou de
 * fato na vista, ou que a pessoa tocou nele (js/telas/pergunta-rapida.js): desenhado abaixo da dobra e nunca visto, não
 * conta, e a mesma pergunta pode aparecer na visita seguinte. Conta uma vez por visita; no redesenho da mesma visita a
 * tela passa `seAindaNao` (só conta se nunca contou: o cartão que ficou fora da vista e só agora foi visto).
 * Sugestão: `mostradas` e `mostradaEm` no registro dela. Pergunta: `{ resposta: 'mostrada', detalhe: null, quando,
 * mostradas }`, que não é recusa (o campo continua em "O que falta" e as outras perguntas do campo continuam valendo).
 * Nada muda com: pergunta já respondida, pulada ou tirada; sugestão já decidida; a pergunta da entrada (ela tem a marca
 * do aparelho); id que não existe; JSON quebrado; `seAindaNao` com a contagem já em 1 ou mais.
 * @param {object} perfil
 * @param {string} id o `id` que perguntaDaVez (ou completarPeloUso, em `sugestao`) devolveu
 * @param {{agora: string, perguntas: object, seAindaNao?: boolean}} o
 * @returns {object} o perfil novo
 */
export function mostrou(perfil, id, { agora, perguntas, seAindaNao = false } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  if (!json || typeof id !== 'string') return p;
  const quando = instante(agora);
  const def = json.sugestoes.find((s) => s.id === id);
  if (def) {
    const registro = proprio(p.sugestoes, id);
    if (!registro || registro.situacao !== 'esperando' || (seAindaNao === true && vezesMostrada(registro) > 0)) return p;
    p.sugestoes[id] = { ...registro, mostradas: contagem(vezesMostrada(registro) + 1), mostradaEm: quando };
    return p;
  }
  if (!json.perguntas.some((q) => q.id === id)) return p;
  const antes = proprio(p.perguntas, id);
  if (antes && antes.resposta !== MOSTRADA) return p;
  if (seAindaNao === true && vezesMostrada(antes) > 0) return p;
  p.perguntas[id] = { resposta: MOSTRADA, detalhe: null, quando, mostradas: contagem(vezesMostrada(antes) + 1) };
  return p;
}

/**
 * A pergunta seguinte (a que responder devolveu em `seguinte`: o ofício depois de "Profissional da construção") ainda
 * cabe? Para a tela redesenhada no meio da resposta, que desenha de novo o cartão que estava na caixa: só enquanto ela
 * não foi respondida, pulada nem tirada e o app ainda não sabe o campo dela (nunca pergunta o que já sabe).
 * @param {object} perfil
 * @param {string} id o id da pergunta seguinte
 * @param {{perguntas: object, conta?: object|null}} o
 * @returns {boolean}
 */
export function seguinteCabe(perfil, id, { perguntas, conta = null } = {}) {
  const json = regras(perguntas);
  if (!json || typeof id !== 'string') return false;
  const q = json.perguntas.find((x) => x.id === id);
  if (!q) return false;
  const p = limparPerfil(perfil, { perguntas: json });
  const registro = proprio(p.perguntas, q.id);
  if (registro && registro.resposta !== MOSTRADA) return false;
  return !(q.campo && (sabe(p, q.campo, conta, json) || campoRecusado(p, q.campo, json)));
}

// ───────────────────────── o que a pessoa faz ─────────────────────────

function detalheDaEntrada(json, escolha, detalhe) {
  const opcao = json.entrada.opcoes.find((o) => o.id === escolha);
  return opcao && lista(opcao.escolhas).some((e) => e.id === detalhe) ? detalhe : null;
}

/**
 * A pessoa respondeu (pergunta da hora certa, a da entrada ou Meu perfil): grava como resposta, que vale mais do que
 * qualquer dedução, e diz o que vem em seguida no mesmo cartão (o ofício depois de "Profissional da construção").
 * @param {object} perfil
 * @param {string} idDaPergunta
 * @param {string} idDaOpcao id da opção (a sigla na lista de estados; 'pular' na pergunta da entrada)
 * @param {{agora: string, perguntas: object, extra?: {cidade?: string}, detalhe?: string, tem?: object,
 *   modelos?: Array, temObras?: boolean}} o detalhe: a área ou a reforma, na pergunta da entrada
 * @returns {{perfil: object, seguinte: object|null, leva: object|null}} leva: o que a opção faz (na entrada, o destino)
 */
export function responder(perfil, idDaPergunta, idDaOpcao, { agora, perguntas, extra, detalhe, tem = {}, modelos, temObras = false } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  const nada = { perfil: p, seguinte: null, leva: null };
  if (!json) return nada;
  const q = acharPergunta(json, idDaPergunta);
  if (!q) return nada;
  const quando = instante(agora);
  if (q === json.entrada) {
    if (idDaOpcao !== PULAR && !json.entrada.opcoes.some((o) => o.id === idDaOpcao)) return nada;
    const d = idDaOpcao === PULAR ? null : detalheDaEntrada(json, idDaOpcao, detalhe);
    const opcao = json.entrada.opcoes.find((o) => o.id === idDaOpcao) || json.entrada.pular;
    for (const [campo, valor] of Object.entries(opcao.grava || {})) {
      const certo = valorDoCampo(campo, valor, json);
      if (certo !== null) gravar(p, campo, certo, 'resposta', null, quando);
    }
    p.perguntas[q.id] = { resposta: idDaOpcao, detalhe: d, quando };
    return { perfil: p, seguinte: null, leva: destinoDaEntrada(idDaOpcao, d, { modelos, temObras, perguntas: json }) };
  }
  const opcao = opcoesDaPergunta(q, json).find((o) => o.id === idDaOpcao);
  if (!opcao && q.opcoes === 'oficios' && q.campo === 'oficio') {
    // Fora dos ofícios da pergunta: uma profissão da lista grande ou a escrita pela pessoa.
    const valor = valorDoCampo('oficio', idDaOpcao, json);
    if (valor === null) return nada;
    gravar(p, 'oficio', valor, 'resposta', null, quando);
    p.perguntas[q.id] = { resposta: ID.test(valor) ? valor : 'outro', detalhe: null, quando };
    return { perfil: p, seguinte: null, leva: copia(q.leva ?? null) };
  }
  if (!opcao) return nada;
  const antes = q.campo && p.campos[q.campo] ? p.campos[q.campo].valor : null;
  const grava = ehObjeto(opcao.grava) ? opcao.grava : (ehObjeto(q.grava) ? q.grava : {});
  for (const [campo, modelo] of Object.entries(grava)) {
    const valor = valorDoCampo(campo, trocar(modelo, { sigla: opcao.id, id: opcao.id }), json);
    if (valor !== null) gravar(p, campo, valor, 'resposta', null, quando);
  }
  if (ehObjeto(q.extra)) {
    const campoExtra = q.extra.campo;
    const veio = ehObjeto(extra) && Object.hasOwn(extra, campoExtra);
    const valorExtra = veio ? valorDoCampo(campoExtra, extra[campoExtra], json) : null;
    const mudou = q.campo && p.campos[q.campo] && p.campos[q.campo].valor !== antes;
    if (valorExtra !== null) gravar(p, campoExtra, valorExtra, 'resposta', null, quando);
    else if (veio || mudou) delete p.campos[campoExtra]; // a cidade é do estado: outro estado sem cidade, sem cidade
  }
  p.perguntas[q.id] = { resposta: opcao.id, detalhe: null, quando };
  let seguinte = null;
  const leva = ehObjeto(opcao.leva) ? opcao.leva : null;
  if (leva && leva.pergunta) {
    const q2 = acharPergunta(json, leva.pergunta);
    if (q2 && q2 !== json.entrada && !(q2.campo && (p.campos[q2.campo] || campoRecusado(p, q2.campo, json)))) {
      seguinte = montarPergunta(q2, json, tem, lista(leva.semOpcoes));
    }
  }
  return { perfil: p, seguinte, leva: copia(leva ?? q.leva) };
}

/**
 * "Agora não" (ou "Pular", na pergunta da entrada): a pergunta não volta sozinha; fica em Meu perfil.
 * @returns {object} o perfil novo
 */
export function pular(perfil, idDaPergunta, { agora, perguntas } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  if (!json) return p;
  const q = acharPergunta(json, idDaPergunta);
  if (!q) return p;
  const antes = proprio(p.perguntas, q.id);
  if (antes && !recusa(antes.resposta) && antes.resposta !== PULAR && q.campo && p.campos[q.campo]) return p; // já respondida
  p.perguntas[q.id] = { resposta: q === json.entrada ? PULAR : AGORA_NAO, detalhe: null, quando: instante(agora) };
  return p;
}

/**
 * A pessoa decidiu uma sugestão. "Usar": o valor entra confirmado (vale como informado; com o estado, a cidade da
 * mesma obra). "Não": recusada, não volta, nem de outra obra.
 * @param {object} perfil
 * @param {string} id 'sugestao-estado' | 'sugestao-profissional'
 * @param {boolean} usar
 * @returns {object} o perfil novo
 */
export function decidirSugestao(perfil, id, usar, { agora, perguntas } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  const registro = proprio(p.sugestoes, id);
  const campo = campoDaSugestao(id, json);
  if (!registro || registro.situacao !== 'esperando' || !campo) return p;
  const quando = instante(agora);
  if (usar === true) {
    const antes = p.campos[campo] ? p.campos[campo].valor : null;
    gravar(p, campo, registro.valor, registro.origem, registro.obra, quando, true);
    if (registro.junto && registro.junto.cidade) gravar(p, 'cidade', registro.junto.cidade, registro.origem, registro.obra, quando, true);
    else if (campo === 'uf' && antes !== registro.valor) delete p.campos.cidade;
  }
  p.sugestoes[id] = { ...registro, situacao: usar === true ? 'aceita' : 'recusada', quando };
  return p;
}

/**
 * "Tirar", em Meu perfil: apaga o valor e vale como recusa do campo (nem pergunta, nem sugestão, nem dedução voltam
 * por ele). A pessoa põe de novo quando quiser, respondendo em Meu perfil. Tirar o estado leva a cidade junto.
 * @returns {object} o perfil novo
 */
export function tirar(perfil, campo, { agora, perguntas } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  if (!json || !CAMPOS_QUE_SE_TIRAM.includes(campo)) return p;
  delete p.campos[campo];
  if (campo === 'uf') delete p.campos.cidade;
  const q = perguntaDoCampo(json, campo);
  if (q && q.campo === campo) p.perguntas[q.id] = { resposta: TIROU, detalhe: null, quando: instante(agora) };
  return p;
}

// ───────────────────────── o cadastro que se completa com o uso ─────────────────────────

/** Obras que contam como "criadas pela pessoa": nem a de exemplo, nem as do pacote, nem as removidas. */
function obrasCriadas(obras, contaId) {
  return lista(obras)
    .filter((o) => ehObjeto(o) && o.removido !== true && o.exemplo !== true && o.pacote !== true && (!contaId || o.titular === contaId))
    .sort((a, b) => String(a.criadoEm || '').localeCompare(String(b.criadoEm || '')) || String(a.id || '').localeCompare(String(b.id || '')));
}

/**
 * As obras criadas ainda podem ensinar alguma coisa? Falta o objetivo, ou ele veio só da calculadora (a obra vale mais;
 * sem recusa), ou falta o estado sem sugestão de estado criada (esperando, aceita ou recusada: a sugestão é uma só por
 * campo) e sem recusa.
 */
function aprendeDasObras(p, json) {
  const faltaObjetivo = (!p.campos.objetivo || deducaoTroca(p.campos.objetivo, 'obra')) && !campoRecusado(p, 'objetivo', json);
  const faltaEstado = !p.campos.uf && !Object.hasOwn(p.sugestoes, 'sugestao-estado') && !campoRecusado(p, 'uf', json);
  return faltaObjetivo || faltaEstado;
}

/** O objetivo pelo tipo da primeira obra criada e a sugestão de estado pela primeira obra com estado (seção 3.4). */
function aprenderDasObrasCriadas(p, criadas, quando, json, nova) {
  const comTipo = criadas.find((o) => Object.hasOwn(json.objetivoPeloTipo, o.tipo));
  if (comTipo) aprender(p, 'objetivo', json.objetivoPeloTipo[comTipo.tipo], 'obra', idDeDocumento(comTipo.id), quando, json, 'deducao');
  const comEstado = criadas.find((o) => valorDoCampo('uf', o.uf, json) !== null);
  if (comEstado) nova(criarSugestao(p, 'sugestao-estado', comEstado.uf, 'obra', comEstado.id, { cidade: comEstado.cidade }, quando, json), textoLimpo(comEstado.nome, 80));
}

/** "Quase todas" (achado 12 da junção B): a parte das obras do pacote que precisa estar no mesmo estado. */
const QUASE_TODAS = 0.8;

/**
 * O estado em que estão todas (ou quase todas) as obras do pacote da conta, ou null. A conta inicial chega com as obras
 * do pacote: elas não ensinam o objetivo (não foi a pessoa que criou), mas o estado delas vira a sugestão de um toque
 * ("Usar MG como seu estado?"), em vez da lista dos 27 estados no primeiro preço.
 */
function estadoDoPacote(obras, contaId, json) {
  const ufs = lista(obras)
    .filter((o) => ehObjeto(o) && o.pacote === true && o.removido !== true && o.exemplo !== true && (!contaId || o.titular === contaId))
    .map((o) => valorDoCampo('uf', o.uf, json))
    .filter((uf) => uf !== null);
  if (!ufs.length) return null;
  const quantas = new Map();
  for (const uf of ufs) quantas.set(uf, (quantas.get(uf) || 0) + 1);
  const [uf, n] = [...quantas].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return n / ufs.length >= QUASE_TODAS ? uf : null;
}

/** A sugestão de estado pelas obras do pacote, quando nenhuma obra criada já sugeriu (criarSugestao: uma só por campo). */
function sugerirPeloPacote(p, obras, contaId, quando, json, nova) {
  const uf = estadoDoPacote(obras, contaId, json);
  if (uf) nova(criarSugestao(p, 'sugestao-estado', uf, 'obra', null, null, quando, json), '');
}

/**
 * A conferência (seção 3.4) ainda tem o que fazer? Antes da primeira, sempre. Depois, só enquanto o perfil não tem o
 * objetivo (ou só o da calculadora) ou o estado (sem sugestão de estado criada): a obra que a pessoa criar depois
 * ensina na abertura seguinte.
 * Quem chama (js/telas/pergunta-rapida.js, conferirUmaVez) usa para não ler as obras à toa a cada abertura.
 * @param {any} perfil
 * @param {{perguntas: object}} o
 * @returns {boolean}
 */
export function conferenciaPendente(perfil, { perguntas } = {}) {
  const json = regras(perguntas);
  if (!json) return false;
  const p = limparPerfil(perfil, { perguntas: json });
  return !p.conferidoEm || aprendeDasObras(p, json);
}

/** A atuação pelos perfis gravados pela tela de entrar (a primeira regra que casa decide). */
function atuacaoPelosPerfis(perfis, json) {
  const lidos = lista(perfis);
  const regra = json.atuacaoPelaEntrada.pelosPerfis.find((r) => lidos.includes(r.tem));
  return regra ? regra.atuacao : null;
}

/**
 * O perfil aprende com o que a pessoa já faz no app (seção 11), sem perguntar: valor, origem e quando por campo.
 * O que a pessoa disse vale mais do que o que o app deduziu; dedução nunca apaga resposta nem outra dedução do mesmo
 * peso (a obra troca só o que veio da calculadora: PESO_DA_DEDUCAO); dedução de estado ou de papel não entra calada:
 * vira uma sugestão de um toque, no máximo uma vez. Em "ver como", nada muda.
 * Acontecimentos:
 *   { tipo: 'boas-vindas', escolha, detalhe }
 *   { tipo: 'entrou', nome, como: 'nome'|'celular'|'conta-inicial'|'convite', perfis }  (perfis = contas.perfis)
 *   { tipo: 'obra-criada', obra: { id, nome, tipo, uf, cidade } }  (só esses; obra de exemplo e do pacote não contam)
 *   { tipo: 'calculou', tipoDaObra, uf }
 *   { tipo: 'entrou-na-equipe', obra: { id, nome }, papel, nome }
 *   { tipo: 'conta', celular, nome }  (modo servidor, outra frente)
 *   { tipo: 'nome-mudou', nome }
 *   { tipo: 'conferir', conta: { id, nome, celular, perfis }, obras, membros, como? }  (tudo na primeira vez; depois,
 *     só as obras criadas depois de conferidoEm, enquanto falta o objetivo (ou ele veio só da calculadora) ou o estado:
 *     conferenciaPendente). As obras do pacote não ensinam o objetivo; o estado em que (quase) todas estão vira a
 *     sugestão de um toque quando nenhuma obra criada sugeriu (estadoDoPacote)
 * @param {object} perfil
 * @param {object} acontecimento
 * @param {{agora: string, perguntas: object, verComo?: boolean}} o
 * @returns {{perfil: object, sugestao: object|null, mudou: boolean}} sugestao: a sugestão nova (no máximo uma),
 *   pronta para mostrar, como em perguntaDaVez
 */
export function completarPeloUso(perfil, acontecimento, { agora, perguntas, verComo = false } = {}) {
  const json = regras(perguntas);
  const inicial = limparPerfil(perfil, { perguntas: json });
  const p = limparPerfil(inicial, { perguntas: json });
  const parado = { perfil: inicial, sugestao: null, mudou: false };
  if (verComo || !ehObjeto(acontecimento) || !ACONTECIMENTOS.includes(acontecimento.tipo)) return parado;
  const a = acontecimento;
  const quando = instante(agora);
  const novas = [];
  const nomes = {};
  const nova = (id, nome) => {
    if (id) { novas.push(id); nomes[id] = nome; }
  };

  switch (a.tipo) {
    case 'nome-mudou':
      aprender(p, 'nome', a.nome, 'resposta', null, quando, json, 'informado');
      break;
    case 'conta':
      aprender(p, 'celular', a.celular, 'conta', null, quando, json, 'informado');
      aprender(p, 'nome', a.nome, 'conta', null, quando, json, 'informado');
      break;
    case 'entrou':
      aprender(p, 'nome', a.nome, a.como === 'conta-inicial' ? 'conta' : 'entrar', null, quando, json, 'informado');
      if (json && a.como === 'celular') aprender(p, 'atuacao', atuacaoPelosPerfis(a.perfis, json), json.atuacaoPelaEntrada.origem, null, quando, json, 'preencher');
      break;
    default:
      break;
  }
  if (!json) {
    const mudou = JSON.stringify(p) !== JSON.stringify(inicial);
    return { perfil: mudou ? p : inicial, sugestao: null, mudou };
  }

  switch (a.tipo) {
    case 'boas-vindas': {
      if (a.escolha !== PULAR && !json.entrada.opcoes.some((o) => o.id === a.escolha)) break;
      const r = responder(p, json.entrada.id, a.escolha, { agora: quando, perguntas: json, detalhe: a.detalhe });
      Object.assign(p, r.perfil);
      break;
    }
    case 'obra-criada': {
      const obra = ehObjeto(a.obra) ? a.obra : null;
      if (!obra || obra.exemplo === true || obra.pacote === true) break;
      const id = idDeDocumento(obra.id);
      const objetivo = Object.hasOwn(json.objetivoPeloTipo, obra.tipo) ? json.objetivoPeloTipo[obra.tipo] : null;
      aprender(p, 'objetivo', objetivo, 'obra', id, quando, json, 'deducao');
      nova(criarSugestao(p, 'sugestao-estado', obra.uf, 'obra', id, { cidade: obra.cidade }, quando, json), textoLimpo(obra.nome, 80));
      break;
    }
    case 'calculou': {
      const objetivo = Object.hasOwn(json.objetivoPeloTipo, a.tipoDaObra) ? json.objetivoPeloTipo[a.tipoDaObra] : null;
      aprender(p, 'objetivo', objetivo, 'calculadora', null, quando, json, 'deducao');
      nova(criarSugestao(p, 'sugestao-estado', a.uf, 'calculadora', null, null, quando, json), '');
      break;
    }
    case 'entrou-na-equipe': {
      const obra = ehObjeto(a.obra) ? a.obra : {};
      const id = idDeDocumento(obra.id);
      aprender(p, 'nome', a.nome, 'equipe', id, quando, json, 'deducao');
      const def = json.sugestoes.find((s) => s.id === 'sugestao-profissional');
      const valor = def && ehObjeto(def.valorPeloPapel) && Object.hasOwn(def.valorPeloPapel, a.papel) ? def.valorPeloPapel[a.papel] : null;
      nova(criarSugestao(p, 'sugestao-profissional', valor, 'equipe', id, null, quando, json), textoLimpo(obra.nome, 80));
      break;
    }
    case 'conferir': {
      const conta = ehObjeto(a.conta) ? a.conta : {};
      const contaId = typeof conta.id === 'string' && conta.id ? conta.id : null;
      if (p.conferidoEm) {
        // De novo (3.4): a obra que a pessoa criou depois da última conferência, por qualquer tela, ensina o objetivo e
        // o estado (como sugestão) na abertura seguinte. Só enquanto falta um deles; nada mais é olhado de novo.
        if (!aprendeDasObras(p, json)) break;
        const desde = Date.parse(p.conferidoEm);
        const depois = obrasCriadas(a.obras, contaId).filter((o) => tempoDe({ quando: o.criadoEm }) > desde);
        if (depois.length) aprenderDasObrasCriadas(p, depois, quando, json, nova);
        const antes = novas.length;
        sugerirPeloPacote(p, a.obras, contaId, quando, json, nova);
        if (!depois.length && novas.length === antes) break;
        p.conferidoEm = quando;
        break;
      }
      const comoConta = a.como === 'conta-inicial' ? 'conta' : 'entrar';
      aprender(p, 'nome', conta.nome, comoConta, null, quando, json, 'preencher');
      aprender(p, 'atuacao', atuacaoDaConta(conta, { perguntas: json }), json.atuacaoPelaEntrada.origem, null, quando, json, 'preencher');
      aprenderDasObrasCriadas(p, obrasCriadas(a.obras, contaId), quando, json, nova);
      sugerirPeloPacote(p, a.obras, contaId, quando, json, nova);
      const def = json.sugestoes.find((s) => s.id === 'sugestao-profissional');
      if (def && contaId && ehObjeto(def.valorPeloPapel)) {
        const todas = lista(a.obras).filter(ehObjeto);
        const membro = lista(a.membros)
          .filter((m) => ehObjeto(m) && m.removido !== true && m.conta === contaId && m.situacao === 'ativo' && Object.hasOwn(def.valorPeloPapel, m.papel))
          .filter((m) => {
            const obra = todas.find((o) => o.id === m.obra);
            return !obra || (obra.titular !== contaId && obra.exemplo !== true && obra.pacote !== true && obra.removido !== true);
          })
          .sort((x, y) => String(x.criadoEm || '').localeCompare(String(y.criadoEm || '')))[0];
        if (membro) nova(criarSugestao(p, 'sugestao-profissional', def.valorPeloPapel[membro.papel], 'equipe', membro.obra, null, quando, json), nomeDaObra(todas, membro.obra));
      }
      p.conferidoEm = quando;
      break;
    }
    default:
      break;
  }

  const mudou = JSON.stringify(p) !== JSON.stringify(inicial);
  const id = novas[0];
  const def = id ? json.sugestoes.find((s) => s.id === id) : null;
  return { perfil: mudou ? p : inicial, sugestao: def ? montarSugestao(def, p.sugestoes[id], json, nomes[id]) : null, mudou };
}

// ───────────────────────── o que as outras partes leem ─────────────────────────

/**
 * O estado do perfil, para o preço de referência e para a obra nova (outra frente). Só o que a pessoa disse ou
 * aceitou: dedução esperando não conta.
 * @param {any} perfil
 * @returns {string|null} sigla de UFS
 */
export function ufDoPerfil(perfil) {
  const uf = limparCampo('uf', proprio(ehObjeto(perfil) ? perfil.campos : null, 'uf'), null);
  return uf ? uf.valor : null;
}

/**
 * A atuação que a tela de entrar já sabe: a escolha "O que você vai fazer no app?" gravada em `contas.perfis`. Só a
 * conta com celular escolheu; a conta só com o nome e a conta inicial ganharam ['construir'] sozinhas (padrão).
 * @param {object|null} conta
 * @param {{perguntas: object}} o
 * @returns {'construir'|'profissional'|null}
 */
export function atuacaoDaConta(conta, { perguntas } = {}) {
  const json = regras(perguntas);
  if (!json || !ehObjeto(conta)) return null;
  if (json.atuacaoPelaEntrada.soComCelular && !limparCelular(conta.celular)) return null;
  return atuacaoPelosPerfis(conta.perfis, json);
}

/**
 * `contas.perfis` depois que a pessoa diz quem é dentro do app (seção 5.2): 'profissional' nunca sai; 'construir' só
 * entra quando ela responde construir; a lista padrão é trocada pela primeira resposta; loja e outro não mudam nada.
 * @param {string[]} atuais
 * @param {string} atuacao
 * @param {{padrao?: boolean, perguntas: object}} o padrao: listaDaContaEhPadrao
 * @returns {string[]}
 */
export function perfisDaConta(atuais, atuacao, { padrao = false, perguntas } = {}) {
  const json = regras(perguntas);
  const regra = json ? json.perfisDaConta : { valores: PERFIS_DE_CONTA, poe: {}, nuncaTira: ['profissional'], padrao: ['construir'], primeiraRespostaTrocaOPadrao: true };
  const atual = lista(atuais);
  const poe = Object.hasOwn(regra.poe, atuacao) ? regra.poe[atuacao] : null;
  let fica;
  if (!poe) fica = new Set(atual);
  else {
    const ehPadrao = padrao === true && regra.primeiraRespostaTrocaOPadrao && atual.length === regra.padrao.length && regra.padrao.every((v) => atual.includes(v));
    fica = new Set([...(ehPadrao ? [] : atual), poe, ...regra.nuncaTira.filter((v) => atual.includes(v))]);
  }
  const lista2 = regra.valores.filter((v) => fica.has(v));
  return lista2.length ? lista2 : [...regra.padrao];
}

/**
 * A lista `contas.perfis` é a que a conta ganhou sozinha (padrão, não resposta)? Conta sem celular, lista igual ao
 * padrão e perfil sem atuação informada.
 */
export function listaDaContaEhPadrao(conta, perfil, { perguntas } = {}) {
  const json = regras(perguntas);
  if (!json || !ehObjeto(conta) || limparCelular(conta.celular)) return false;
  const atual = lista(conta.perfis);
  const { padrao } = json.perfisDaConta;
  if (atual.length !== padrao.length || !padrao.every((v) => atual.includes(v))) return false;
  return !informado(limparPerfil(perfil, { perguntas: json }).campos.atuacao);
}

// ───────────────────────── a primeira abertura ─────────────────────────

/**
 * As boas-vindas aparecem sozinhas? (seção 2, passo 4; o código de acesso e o aviso do iPhone vêm antes, em js/app.js)
 * Só num aparelho sem conta, sem obra e que ainda não viu a tela, sem conta inicial na instalação, aberto pela tela
 * inicial (link de convite e link direto não passam por ela). O interruptor dos testes com boasVindas: false desliga.
 * @param {{instalacao?: object, rota?: string, temConta?: boolean, temObra?: boolean, marca?: any, interruptor?: any}} s
 * @returns {boolean}
 */
export function precisaDasBoasVindas({ instalacao, rota, temConta, temObra, marca, interruptor } = {}) {
  if (desligado(interruptor, 'boasVindas')) return false;
  if (ehObjeto(instalacao) && instalacao.contaInicial) return false;
  if (temConta || temObra || marca) return false;
  const r = typeof rota === 'string' ? rota.replace(/^#/, '') : '';
  return r === '' || r === 'inicio';
}

const tiposDosModelos = (modelos) => (Array.isArray(modelos)
  ? new Set(modelos.map((m) => (typeof m === 'string' ? m : (ehObjeto(m) ? m.tipo : null))).filter(Boolean))
  : null);
const temOTipo = (leva, tipos) => !leva.calculadora || !tipos || tipos.has(leva.calculadora.tipo);

/**
 * A pergunta das boas-vindas ("O que você quer fazer?") pronta para a tela: área e reforma com os botões na mesma
 * tela; botão cujo tipo não existe em dados/modelos não aparece ("Uma casa nova" sem o tipo continua).
 * @param {object} perguntas o JSON
 * @param {{modelos?: Array<object|string>}} [o] os modelos (ou os tipos); sem a lista, nada é escondido
 */
export function perguntaDaEntrada(perguntas, { modelos } = {}) {
  const json = regras(perguntas);
  if (!json) return null;
  const tipos = tiposDosModelos(modelos);
  const opcoes = [];
  for (const o of json.entrada.opcoes) {
    const item = { id: o.id, rotulo: o.rotulo, sub: o.sub || null, icone: o.icone || null, escolhas: [] };
    if (Array.isArray(o.escolhas)) {
      item.escolhas = o.escolhas.filter((e) => temOTipo(e.leva, tipos)).map((e) => ({ id: e.id, rotulo: e.rotulo }));
      if (!item.escolhas.length) continue;
      // O título do grupo é um botão quando o grupo tem destino próprio (e o tipo dele existe).
      item.tituloLeva = ehObjeto(o.leva) && temOTipo(o.leva, tipos);
    }
    opcoes.push(item);
  }
  return { id: json.entrada.id, texto: json.entrada.texto, porQue: json.entrada.porQue, opcoes, pular: { id: PULAR, rotulo: json.entrada.pular.rotulo } };
}

/**
 * Para onde a resposta das boas-vindas leva (seção 5.1).
 * @param {string} escolha id da opção, ou 'pular'
 * @param {string|null} detalhe a área ou a reforma; null no título do grupo ("Só uma área", "Uma reforma")
 * @param {{modelos?: Array<object|string>, temObras?: boolean, temObrasProprias?: boolean, perguntas: object}} o
 *   temObras: a conta já tem obra (as do pacote contam); temObrasProprias: a conta já tem obra que não é a de exemplo
 *   nem a do pacote (criada por ela, ou em que trabalha)
 * @returns {{rota: string, calculadora?: {tipo: string}, acao?: string, abrirAObra?: boolean, juncao?: string}}
 *   calculadora: o tipo que vai para o rascunho 'goi-calculadora'; acao 'obra-de-exemplo': carregar a obra de exemplo;
 *   abrirAObra: depois de carregar, abrir o Resumo dela (rota obra-<id>), que vira a obra atual; quem já tem obra
 *   própria vai para a lista (comObrasProprias) e a obra atual não muda; juncao: o que a junção ainda troca (o modo só
 *   lazer da calculadora)
 */
export function destinoDaEntrada(escolha, detalhe, { modelos, temObras = false, temObrasProprias = false, perguntas } = {}) {
  const json = regras(perguntas);
  if (!json) return { rota: 'inicio' };
  const tipos = tiposDosModelos(modelos);
  let leva = null;
  if (escolha === PULAR) leva = json.entrada.pular.leva;
  else {
    const opcao = json.entrada.opcoes.find((o) => o.id === escolha);
    if (!opcao) return { rota: 'inicio' };
    if (Array.isArray(opcao.escolhas)) {
      // Sem detalhe: o título do grupo (se ele tem destino). Detalhe de outro grupo: a tela inicial, como estiver.
      const e = detalhe === null || detalhe === undefined ? null : opcao.escolhas.find((x) => x.id === detalhe);
      if (e) leva = e.leva;
      else if ((detalhe === null || detalhe === undefined) && ehObjeto(opcao.leva)) leva = opcao.leva;
      else return { rota: 'inicio' };
    } else leva = opcao.leva;
  }
  const proprias = temObrasProprias === true && leva.comObrasProprias;
  let rota = leva.rota || 'inicio';
  if (proprias) rota = leva.comObrasProprias;
  else if (temObras === true && leva.comObras) rota = leva.comObras;
  const destino = { rota };
  if (leva.calculadora && temOTipo(leva, tipos)) destino.calculadora = { tipo: leva.calculadora.tipo };
  if (leva.acao) destino.acao = leva.acao;
  if (leva.abrirAObra === true && !proprias) destino.abrirAObra = true;
  if (leva.juncao && destino.calculadora) destino.juncao = leva.juncao;
  return destino;
}

/**
 * A marca das boas-vindas (seção 7.5), guardada no aparelho em DUAS chaves locais:
 * - 'goi-boas-vindas' (CHAVE_DA_MARCA): só { vista }, o aparelho já viu a tela. Fica depois de "Apagar os dados" e
 *   da importação de um backup (js/dados.js, CHAVES_QUE_FICAM): as boas-vindas não voltam sozinhas;
 * - 'goi-boas-vindas-escolha' (CHAVE_DA_ESCOLHA): { escolha, detalhe, aplicando, aplicada, tentativas }, a escolha
 *   guardada até a conta existir e o andamento dela. É dado da pessoa: sai com "Apagar os dados" e com a importação.
 * Aqui as duas andam juntas, num objeto só.
 * @returns {{vista: string|null, escolha: string|null, detalhe: string|null, aplicando: null, aplicada: null, tentativas: 0}}
 */
export function novaMarca(escolha, detalhe, { agora, perguntas } = {}) {
  const json = regras(perguntas);
  const valida = json ? (escolha === PULAR || json.entrada.opcoes.some((o) => o.id === escolha)) : (typeof escolha === 'string' && ID.test(escolha));
  return {
    vista: instante(agora),
    escolha: valida ? escolha : null,
    detalhe: valida && json && escolha !== PULAR ? detalheDaEntrada(json, escolha, detalhe) : null,
    aplicando: null,
    aplicada: null,
    tentativas: 0,
  };
}

/** A chave local da escolha (sem o prefixo; dados.local grava 'goi-boas-vindas-escolha'). */
export const CHAVE_DA_ESCOLHA = 'boas-vindas-escolha';

/** Quanto tempo a aplicação da escolha começada (aplicando) segura as outras abas: depois disso, outra termina. */
export const ESPERA_DA_APLICACAO = 30000;

/** Tentativas de aplicar a escolha (a obra de exemplo que não carregou, por exemplo) antes de desistir dela. */
export const TENTATIVAS_DA_APLICACAO = 3;

/** A marca como veio do aparelho (as duas chaves já juntas), conferida (null se não há marca). */
export function limparMarca(bruto) {
  if (!ehObjeto(bruto)) return null;
  const id = (v) => (typeof v === 'string' && ID.test(v) ? v : null);
  const tentativas = Number.isInteger(bruto.tentativas) && bruto.tentativas > 0 ? Math.min(bruto.tentativas, MAXIMO_DE_VEZES) : 0;
  return {
    vista: instante(bruto.vista),
    escolha: id(bruto.escolha),
    detalhe: id(bruto.detalhe),
    aplicando: instante(bruto.aplicando),
    aplicada: instante(bruto.aplicada),
    tentativas,
  };
}

/** A escolha das boas-vindas que ainda não foi aplicada a uma conta, ou null. */
export function escolhaPendente(marca) {
  const m = limparMarca(marca);
  return m && m.escolha && !m.aplicada ? { escolha: m.escolha, detalhe: m.detalhe } : null;
}

/**
 * Esta aba pode aplicar a escolha agora? Só se há escolha não aplicada e ninguém está no meio dela: "aplicando" mais
 * novo que ESPERA_DA_APLICACAO é outra aba (ou a navegação de antes) trabalhando. "Aplicando" mais velho é trabalho
 * que parou no meio (o app fechou enquanto a obra de exemplo carregava): esta abertura termina.
 * @param {any} marca
 * @param {{agora: string}} o
 */
export function podeAplicar(marca, { agora } = {}) {
  const m = limparMarca(marca);
  if (!m || !m.escolha || m.aplicada) return false;
  if (!m.aplicando) return true;
  const desde = Date.parse(m.aplicando);
  const ja = Date.parse(instante(agora) || '');
  // Relógio que voltou (desde no futuro) também libera: senão a escolha ficaria presa.
  return Number.isNaN(ja) || ja - desde >= ESPERA_DA_APLICACAO || ja < desde;
}

// ───────────────────────── Meu perfil ─────────────────────────

function textoDoValor(campo, valor, json) {
  if (campo === 'objetivo' || campo === 'atuacao') return json.valores[campo][valor] || valor;
  if (campo === 'oficio') return (json.oficios.find((o) => o.id === valor) || {}).rotulo || valor;
  if (campo === 'celular') return valor.length === 11 ? `(${valor.slice(0, 2)}) ${valor.slice(2, 7)}-${valor.slice(7)}` : `(${valor.slice(0, 2)}) ${valor.slice(2, 6)}-${valor.slice(6)}`;
  return valor;
}

/**
 * O que o app já sabe, uma linha por campo, com a origem numa linha pequena ("da obra Casa nova").
 * @param {object} perfil
 * @param {{obras?: object[], perguntas: object}} o obras: para o nome da obra da origem
 * @returns {Array<{campo: string, rotulo: string, valor: string, texto: string, origem: string, linha: string,
 *   obra: string|null, informado: boolean, pergunta: string|null, podeMudar: boolean, podeTirar: boolean}>}
 */
export function oQueSabe(perfil, { obras = [], perguntas } = {}) {
  const json = regras(perguntas);
  if (!json) return [];
  const p = limparPerfil(perfil, { perguntas: json });
  const linhas = [];
  for (const def of json.campos) {
    const registro = p.campos[def.campo];
    if (!registro) continue;
    const q = perguntaDoCampo(json, def.campo);
    linhas.push({
      campo: def.campo,
      rotulo: def.rotulo,
      valor: registro.valor,
      texto: textoDoValor(def.campo, registro.valor, json),
      origem: registro.origem,
      linha: textoDaOrigem(json, registro.origem, nomeDaObra(obras, registro.obra)),
      obra: registro.obra,
      informado: informado(registro),
      pergunta: q ? q.id : null,
      podeMudar: def.campo !== 'celular',
      podeTirar: CAMPOS_QUE_SE_TIRAM.includes(def.campo),
    });
  }
  return linhas;
}

/**
 * O que falta, discreto, cada item com o porquê numa linha. O ofício só para profissional; o celular, só no modo
 * servidor. Pulado ou tirado continua aqui (pulou: true), para quando a pessoa quiser. Uma sugestão esperando vem na
 * linha do campo. Sem porcentagem e sem lembrete (decisão sugerida 10.2).
 * @param {object} perfil
 * @param {object} perguntas o JSON
 * @param {{modoServidor?: boolean, obras?: object[], conta?: object|null}} [o]
 * @returns {Array<{campo: string, rotulo: string, porQue: string, pergunta: string|null, pulou: boolean, sugestao: object|null}>}
 */
export function oQueFalta(perfil, perguntas, { modoServidor = false, obras = [], conta = null } = {}) {
  const json = regras(perguntas);
  if (!json) return [];
  const p = limparPerfil(perfil, { perguntas: json });
  const itens = [];
  // A sugestão de estado esperando traz a cidade junto ("Usar MG?" com a cidade da obra): ela fica na linha do estado e
  // a cidade não aparece como um item à parte, que abriria a mesma pergunta.
  const cidadeNaSugestao = json.sugestoes.some((s) => lista(s.junto).includes('cidade') && sugestaoQueVale(p, s, conta, json));
  for (const def of json.campos) {
    if (sabe(p, def.campo, conta, json)) continue;
    if (def.campo === 'cidade' && cidadeNaSugestao) continue;
    if (def.soNoModoServidor && modoServidor !== true) continue;
    if (typeof def.soSe === 'string') {
      const [campo, valor] = def.soSe.split(':');
      if (!p.campos[campo] || p.campos[campo].valor !== valor) continue;
    }
    const q = def.soDaConta ? null : perguntaDoCampo(json, def.campo);
    const s = json.sugestoes.find((x) => x.campo === def.campo && sugestaoQueVale(p, x, conta, json));
    itens.push({
      campo: def.campo,
      rotulo: def.rotulo,
      porQue: def.porQue,
      pergunta: q ? q.id : null,
      pulou: campoRecusado(p, def.campo, json),
      sugestao: s ? montarSugestao(s, p.sugestoes[s.id], json, nomeDaObra(obras, p.sugestoes[s.id].obra)) : null,
    });
  }
  return itens;
}

// ───────────────────────── modo servidor (outra frente) ─────────────────────────

/**
 * Junta o perfil do aparelho com o da conta do servidor (seção 7.6), campo a campo pelas regras da 7.4: informado
 * vence deduzido; entre dois informados, o mais novo; entre duas deduções, a de mais peso (a obra vence a calculadora,
 * PESO_DA_DEDUCAO) e, no mesmo peso, a primeira. Puladas, tiradas e sugestões recusadas dos dois lados continuam
 * valendo.
 * @returns {object} o perfil junto
 */
export function juntarPerfis(a, b, { perguntas } = {}) {
  const json = regras(perguntas);
  const x = limparPerfil(a, { perguntas: json });
  const y = limparPerfil(b, { perguntas: json });
  const p = perfilVazio();
  for (const campo of CAMPOS_DO_PERFIL) {
    const cx = x.campos[campo];
    const cy = y.campos[campo];
    let fica = cx || cy;
    if (cx && cy) {
      if (informado(cx) !== informado(cy)) fica = informado(cx) ? cx : cy;
      else if (informado(cx)) fica = tempoDe(cy) > tempoDe(cx) ? cy : cx;
      else if (pesoDaDeducao(cx.origem) !== pesoDaDeducao(cy.origem)) fica = pesoDaDeducao(cy.origem) > pesoDaDeducao(cx.origem) ? cy : cx;
      else fica = tempoDe(cy) < tempoDe(cx) ? cy : cx;
    }
    if (fica) p.campos[campo] = { ...fica };
  }
  // Recusa vence resposta, que vence "mostrada" (só apareceu); no mesmo peso, a mais nova. Duas "mostrada": a contagem maior.
  const pesoDaResposta = (r) => (recusa(r.resposta) ? 3 : (r.resposta === MOSTRADA ? 1 : 2));
  for (const id of new Set([...Object.keys(x.perguntas), ...Object.keys(y.perguntas)])) {
    const rx = proprio(x.perguntas, id);
    const ry = proprio(y.perguntas, id);
    let fica = rx || ry;
    if (rx && ry) {
      if (pesoDaResposta(rx) !== pesoDaResposta(ry)) fica = pesoDaResposta(ry) > pesoDaResposta(rx) ? ry : rx;
      else fica = tempoDe(ry) > tempoDe(rx) ? ry : rx;
      if (fica.resposta === MOSTRADA) fica = { ...fica, mostradas: Math.max(vezesMostrada(rx), vezesMostrada(ry)) };
    }
    p.perguntas[id] = { ...fica };
  }
  const peso = { recusada: 3, aceita: 2, esperando: 1 };
  for (const id of new Set([...Object.keys(x.sugestoes), ...Object.keys(y.sugestoes)])) {
    const sx = proprio(x.sugestoes, id);
    const sy = proprio(y.sugestoes, id);
    let fica = sx || sy;
    if (sx && sy) {
      fica = peso[sy.situacao] > peso[sx.situacao] ? sy : sx;
      // Apareceu num aparelho: não volta no outro.
      const mostradas = Math.max(vezesMostrada(sx), vezesMostrada(sy));
      if (mostradas) {
        const mostradaEm = tempoDe({ quando: sy.mostradaEm }) > tempoDe({ quando: sx.mostradaEm }) ? sy.mostradaEm : sx.mostradaEm;
        fica = { ...fica, mostradas, mostradaEm: mostradaEm || null };
      }
    }
    p.sugestoes[id] = copia(fica);
  }
  const conferidos = [x.conferidoEm, y.conferidoEm].filter(Boolean).sort();
  p.conferidoEm = conferidos[0] || null;
  return p;
}

// ───────────────────────── o perfil na nuvem (docs/servidor-api.md, seções 2.3 e 6.5) ─────────────────────────

/**
 * Os campos do perfil que vão para a nuvem e o nome de cada um lá: só estes 6. O celular é da conta e nunca vai por
 * aqui; CPF, endereço, e-mail e data de nascimento nem existem no perfil.
 */
export const CAMPOS_NA_NUVEM = Object.freeze({ nome: 'nome', uf: 'estado', cidade: 'cidade', objetivo: 'objetivo', atuacao: 'papelNaObra', oficio: 'oficio' });

/** A origem de um campo na nuvem: o que a pessoa disse (ou aceitou numa sugestão) é resposta; o resto, dedução. */
const origemNaNuvem = (registro) => (informado(registro) ? 'resposta' : 'deducao');

// Uma dedução que chega da nuvem não diz de onde veio: entra com o menor peso (não troca o que este aparelho viu numa
// obra de verdade). Estado, cidade e papel deduzidos só valem depois de uma sugestão aceita, e aí já são resposta.
const DEDUCAO_DA_NUVEM = Object.freeze({ nome: 'equipe', objetivo: 'calculadora' });

/**
 * O que o perfil deste aparelho manda para a nuvem (auth.enviarPerfil): `{ estado: { valor, origem, em }, … }`, com
 * os nomes de lá. Com `antes`, só o que mudou desde ele; sem, tudo o que o perfil tem. O nome não vai por aqui: é o
 * da conta (auth.mudarNomeDaConta e o envio da entrada mandam, com a data em que foi escrito).
 * @param {object} perfil `contas.perfil`
 * @param {{antes?: object|null, agora?: string, perguntas?: object}} [o] agora: a data de um campo que não tem a dele
 * @returns {Record<string, {valor: string, origem: 'resposta'|'deducao', em: string}>}
 */
export function paraANuvem(perfil, { antes = null, agora = null, perguntas } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  const a = antes ? limparPerfil(antes, { perguntas: json }) : null;
  const saida = {};
  for (const [campo, la] of Object.entries(CAMPOS_NA_NUVEM)) {
    if (campo === 'nome') continue;
    const r = p.campos[campo];
    if (!r) continue;
    const origem = origemNaNuvem(r);
    const ra = a ? a.campos[campo] : null;
    if (ra && ra.valor === r.valor && origemNaNuvem(ra) === origem && ra.quando === r.quando) continue;
    const em = instante(r.quando) || instante(agora);
    if (em) saida[la] = { valor: r.valor, origem, em };
  }
  return saida;
}

/**
 * O perfil deste aparelho com o que veio da nuvem (o `perfil` de `POST /v1/perfil`), campo a campo pelas regras de
 * juntarPerfis: o que a pessoa já respondeu em outro aparelho entra aqui, e o app não pergunta de novo. Valor que o
 * app não entende fica de fora. "Tirar" e "Agora não" deste aparelho, feitos depois do valor da nuvem, continuam
 * valendo (o campo não volta). O nome é o que a nuvem devolveu: ela já juntou pelo mais novo.
 * @param {object} perfil `contas.perfil`
 * @param {Record<string, {valor: unknown, origem: string, em: string}>} daNuvem
 * @param {{perguntas?: object}} [o]
 * @returns {object} o perfil junto (igual ao de antes quando nada mudou)
 */
export function receberDaNuvem(perfil, daNuvem, { perguntas } = {}) {
  const json = regras(perguntas);
  const p = limparPerfil(perfil, { perguntas: json });
  if (!ehObjeto(daNuvem)) return p;
  const chegou = perfilVazio();
  for (const [campo, la] of Object.entries(CAMPOS_NA_NUVEM)) {
    const c = proprio(daNuvem, la);
    if (!ehObjeto(c)) continue;
    const origem = c.origem === 'resposta' ? 'resposta' : (c.origem === 'deducao' && Object.hasOwn(DEDUCAO_DA_NUVEM, campo) ? DEDUCAO_DA_NUVEM[campo] : null);
    if (!origem) continue;
    const limpo = limparCampo(campo, { valor: c.valor, origem, quando: c.em }, json);
    if (!limpo) continue;
    if (campo !== 'nome' && json && perguntasDoCampo(json, campo).some((q) => {
      const r = proprio(p.perguntas, q.id);
      return Boolean(r) && recusa(r.resposta) && tempoDe(r) >= tempoDe(limpo);
    })) continue;
    chegou.campos[campo] = limpo;
  }
  const junto = juntarPerfis(p, chegou, { perguntas: json });
  const nome = chegou.campos.nome;
  if (nome && (!p.campos.nome || p.campos.nome.valor !== nome.valor)) junto.campos.nome = { ...nome };
  return junto;
}
