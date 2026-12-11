// Comunidade: o perfil do espaço (desenho, seções 3.2, 3.7, 3.14, 4.3 e 5.2). Apelido, conferência do perfil, o que
// sai para os outros (nunca `conta` nem `marca`), a sugestão a partir do cadastro do app e quem pode aparecer onde.
// O perfil do espaço não é o "Meu perfil" do app: aqui só se LÊ o cadastro, pela origem de cada campo.
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda no Node e no navegador.

import { NOME } from '../marca.js';
import { mesLocal } from '../tempo.js';
import { PALAVRA_DO_ESPACO } from './comunidade-nome.js';
import { UFS, ehObjeto, ehTexto, ehId, lista, aparar, tamanho, simples, msDe } from './comunidade-comum.js';
import { TAMANHOS, ehCidade } from './comunidade-tipos.js';
import { avisos, temLinkOuArroba } from './comunidade-filtro.js';

/** O ofício a mais do espaço, mostrado como "Não trabalho com obra". */
export const OFICIO_OUTRO = 'outro';

/** As situações de um perfil (4.3). */
export const SITUACOES_DO_PERFIL = Object.freeze(['em-analise', 'aprovado', 'recusado', 'oculto', 'saiu', 'suspenso']);

/** As origens do cadastro do app que valem para sugerir (a pessoa respondeu ou informou ao entrar). */
export const ORIGENS_QUE_SUGEREM = Object.freeze(['resposta', 'entrar', 'conta']);

/** Quem pode mandar mensagem e comentar (3.14). */
export const QUEM_PODE = Object.freeze(['todos', 'amigos', 'ninguem']);

/** Palavras que nenhum apelido pode ter, além das de `comunidade-listas.json`. */
const SEMPRE_RESERVADAS = Object.freeze([NOME, PALAVRA_DO_ESPACO]);

// Sem os acentos, só as letras de A a Z, os algarismos de 0 a 9, espaço, ponto e hífen. Letra de outro alfabeto que
// parece latina ("Е" cirílico, "ο" grego), letra de largura cheia ("Ｅ") e algarismo de outro jeito não entram: com
// elas, "Equipe" escrito com uma letra trocada passaria pelas palavras reservadas.
const CARACTERES_DO_APELIDO = /^[A-Za-z0-9 .-]+$/;
// O acento vem logo depois de uma letra, no máximo 2 seguidos ("ễ"); acento solto ou empilhado não entra.
const ACENTO_FORA_DO_LUGAR = /(?:^|[^A-Za-z\p{M}])\p{M}|\p{M}{3,}/u;
/** A chave tem pelo menos 3 letras ou números ("A B" tem 3 letras mas a chave "ab"). */
const MINIMO_DA_CHAVE = 3;

/**
 * A chave do apelido para "um só" e para comparar: na forma comum (letra de largura cheia vira a comum), sem acento,
 * minúsculas, só letras e números ("Zé da Laje" → "zedalaje").
 */
export function chaveDoApelido(apelido) {
  return simples(String(apelido ?? '').normalize('NFKC')).replace(/[^a-z0-9]/g, '');
}

/**
 * Confere o apelido (3.2 passo 5): 3 a 30 letras; só letras de A a Z (com ou sem acento), números, espaço, ponto e
 * hífen; chave com pelo menos 3 letras ou números; no máximo 7 números (para não virar telefone); sem "@" e sem link;
 * sem palavra reservada (com e sem acento, junto ou separado). O apelido que volta é o aparado, na forma composta
 * ("Ze" + acento solto vira "Zé"), para guardar.
 * @param {unknown} apelido
 * @param {{ reservadas?: string[] }} [o] as `palavrasReservadas` de comunidade-listas.json
 * @returns {{ ok: boolean, motivo: null | 'tamanho' | 'caracteres' | 'numeros' | 'contato' | 'reservado', apelido: string }}
 */
export function validarApelido(apelido, { reservadas = [] } = {}) {
  const limpo = aparar(ehTexto(apelido) ? apelido : '').normalize('NFC');
  const resposta = (motivo) => ({ ok: motivo === null, motivo, apelido: limpo });
  const letras = tamanho(limpo);
  if (letras < TAMANHOS.apelido.minimo || letras > TAMANHOS.apelido.maximo) return resposta('tamanho');
  if (limpo.includes('@') || limpo.includes('＠') || temLinkOuArroba(limpo)) return resposta('contato');
  const decomposto = limpo.normalize('NFD');
  if (ACENTO_FORA_DO_LUGAR.test(decomposto)) return resposta('caracteres');
  const semAcento = decomposto.replace(/\p{M}+/gu, '');
  if (!CARACTERES_DO_APELIDO.test(semAcento) || !/[A-Za-z]/.test(semAcento)) return resposta('caracteres');
  const chave = chaveDoApelido(limpo);
  if (chave.length < MINIMO_DA_CHAVE) return resposta('tamanho');
  if ((limpo.match(/\d/g) || []).length > TAMANHOS.apelido.numeros) return resposta('numeros');
  if (avisos(limpo, { onde: 'apelido' }).length) return resposta('contato');
  const proibidas = [...SEMPRE_RESERVADAS, ...lista(reservadas)].map(chaveDoApelido).filter(Boolean);
  if (proibidas.some((p) => chave.includes(p))) return resposta('reservado');
  return resposta(null);
}

/** Os padrões de "Quem vê" (3.14): quem oferece serviço aparece em Procurar e nas sugestões; os outros, não. */
export function privacidadePadrao(ofereceServico) {
  const oferece = ofereceServico === true;
  return {
    publicacoes: 'todos',
    mensagens: 'todos',
    comentarios: 'todos',
    aparecerEmProcurar: oferece,
    sugerirParaAmizade: oferece,
  };
}

/**
 * Confere a privacidade que a pessoa mandou (`PUT /perfil/eu/privacidade`). "Aparecer em Procurar" só vale para quem
 * oferece serviço (3.3): sem serviço, o campo é aceito mas fica desligado na `privacidade` que volta, que é a que se
 * guarda. Sem `ofereceServico`, volta como veio (e `podeAparecer` ignora o campo de quem não oferece serviço).
 * @param {object} p
 * @param {{ ofereceServico?: boolean }} [o] o "Ofereço serviço" do perfil de quem mandou
 * @returns {{ ok: boolean, erros: { campo: string, motivo: string }[], privacidade: object | null }}
 */
export function validarPrivacidade(p, { ofereceServico } = {}) {
  const erros = [];
  if (!ehObjeto(p)) return { ok: false, erros: [{ campo: 'privacidade', motivo: 'invalido' }], privacidade: null };
  if (!['todos', 'amigos'].includes(p.publicacoes)) erros.push({ campo: 'publicacoes', motivo: 'invalido' });
  if (!QUEM_PODE.includes(p.mensagens)) erros.push({ campo: 'mensagens', motivo: 'invalido' });
  if (!QUEM_PODE.includes(p.comentarios)) erros.push({ campo: 'comentarios', motivo: 'invalido' });
  for (const k of ['aparecerEmProcurar', 'sugerirParaAmizade']) if (typeof p[k] !== 'boolean') erros.push({ campo: k, motivo: 'invalido' });
  if (erros.length) return { ok: false, erros, privacidade: null };
  const privacidade = {
    publicacoes: p.publicacoes,
    mensagens: p.mensagens,
    comentarios: p.comentarios,
    aparecerEmProcurar: p.aparecerEmProcurar && ofereceServico !== false,
    sugerirParaAmizade: p.sugerirParaAmizade,
  };
  return { ok: true, erros, privacidade };
}

/**
 * A privacidade que vale para o perfil: a guardada (ou o padrão), com "Aparecer em Procurar" desligado para quem não
 * oferece serviço (quem desliga "Ofereço serviço" sai de Procurar e de "Quem já está aqui", mesmo com a escolha antiga).
 */
export function privacidadeQueVale(perfil) {
  const p = ehObjeto(perfil) ? perfil : {};
  const priv = ehObjeto(p.privacidade) ? p.privacidade : privacidadePadrao(p.ofereceServico);
  return { ...priv, aparecerEmProcurar: priv.aparecerEmProcurar === true && p.ofereceServico === true };
}

/**
 * Confere o perfil que a pessoa manda (`POST /perfil` e `PATCH /perfil/eu`):
 * "Só olhar" = `{ soOlhar: true, cidade }`; montado = `{ apelido, foto?, oficios, cidade, oQueFaz?, ofereceServico }`.
 * @param {object} perfil
 * @param {{ profissoes?: object, reservadas?: string[], parcial?: boolean }} [o] `parcial`: só confere os campos que vieram (PATCH)
 * @returns {{ ok: boolean, erros: { campo: string, motivo: string }[] }}
 */
export function validarPerfil(perfil, { profissoes = null, reservadas = [], parcial = false } = {}) {
  const erros = [];
  const erro = (campo, motivo) => erros.push({ campo, motivo });
  if (!ehObjeto(perfil)) return { ok: false, erros: [{ campo: 'perfil', motivo: 'invalido' }] };
  const veio = (k) => !parcial || k in perfil;
  if (perfil.soOlhar === true && !parcial) {
    if (!ehCidade(perfil.cidade)) erro('cidade', 'invalido');
    for (const k of ['apelido', 'foto', 'oQueFaz']) if (perfil[k] !== undefined && perfil[k] !== null && perfil[k] !== '') erro(k, 'so-olhar');
    if (lista(perfil.oficios).length) erro('oficios', 'so-olhar');
    return { ok: erros.length === 0, erros };
  }
  if (veio('apelido')) {
    const a = validarApelido(perfil.apelido, { reservadas });
    if (!a.ok) erro('apelido', a.motivo);
  }
  if (veio('cidade') && !ehCidade(perfil.cidade)) erro('cidade', 'invalido');
  if (veio('foto') && perfil.foto !== undefined && perfil.foto !== null && !ehId(perfil.foto)) erro('foto', 'invalido');
  if (veio('oficios')) {
    const oficios = perfil.oficios;
    const ids = profissoes ? new Set(lista(profissoes.profissoes).map((p) => p.id)) : null;
    if (!Array.isArray(oficios) || !oficios.length) erro('oficios', 'falta');
    else if (oficios.length > TAMANHOS.oficios || new Set(oficios).size !== oficios.length) erro('oficios', 'demais');
    else if (oficios.includes(OFICIO_OUTRO) && oficios.length > 1) erro('oficios', 'outro-sozinho');
    else if (!oficios.every((o) => o === OFICIO_OUTRO || (typeof o === 'string' && (!ids || ids.has(o))))) erro('oficios', 'invalido');
  }
  if (veio('oQueFaz') && perfil.oQueFaz !== undefined && perfil.oQueFaz !== null) {
    // O tamanho é o do texto como veio (é o que se guarda): 5000 espaços não viram 1 letra.
    if (!ehTexto(perfil.oQueFaz) || tamanho(perfil.oQueFaz) > TAMANHOS.oQueFaz) erro('oQueFaz', 'longo');
    else if (avisos(perfil.oQueFaz, { onde: 'perfil' }).length) erro('oQueFaz', 'filtro');
  }
  if (veio('ofereceServico')) {
    if (typeof perfil.ofereceServico !== 'boolean') erro('ofereceServico', 'invalido');
    else if (perfil.ofereceServico && Array.isArray(perfil.oficios) && perfil.oficios.length === 1 && perfil.oficios[0] === OFICIO_OUTRO) {
      erro('ofereceServico', 'sem-oficio');
    }
  }
  if (perfil.soOlhar === true && parcial) erro('soOlhar', 'invalido');
  return { ok: erros.length === 0, erros };
}

/** A cidade que aparece: `{ nome, uf }` (nunca o código para os outros; nunca bairro). */
function cidadeCurta(p) {
  if (ehObjeto(p.cidade)) return { nome: p.cidade.nome ?? null, uf: p.cidade.uf ?? null };
  return { nome: p.cidadeNome ?? null, uf: p.uf ?? null };
}

/** O selo só aparece com conferência de verdade (`tipo` cnpj ou conselho). */
function seloCurto(selo) {
  if (ehObjeto(selo) && (selo.tipo === 'cnpj' || selo.tipo === 'conselho')) return selo.tipo;
  return selo === 'cnpj' || selo === 'conselho' ? selo : null;
}

/** `PerfilCurto` (5.2): `{ id, apelido, foto, oficios, cidade: { nome, uf }, selo }`. Nada mais sai. */
export function perfilCurto(perfil) {
  if (!ehObjeto(perfil)) return null;
  return {
    id: perfil.id ?? null,
    apelido: ehTexto(perfil.apelido) ? perfil.apelido : null,
    foto: ehId(perfil.foto) ? perfil.foto : null,
    oficios: lista(perfil.oficios).filter((o) => typeof o === 'string'),
    cidade: cidadeCurta(perfil),
    selo: seloCurto(perfil.selo),
  };
}

/**
 * `PerfilPublico` (5.2): o curto + `{ oQueFaz, ofereceServico, desde: 'AAAA-MM', meuServico, relacao }`. Lista do que
 * sai (e não do que sai fora): `conta`, `marca`, `apelidoChave`, `privacidade`, `avisos`, idade, situação, motivo e
 * qualquer campo novo nunca saem.
 * @param {object} perfil o documento inteiro
 * @param {{ meuServico?: object|null, relacao?: object|null }} [o]
 */
export function perfilPublico(perfil, { meuServico = null, relacao = null } = {}) {
  const curto = perfilCurto(perfil);
  if (!curto) return null;
  const desde = perfil.aprovadoEm ?? perfil.criadoEm;
  return {
    ...curto,
    oQueFaz: ehTexto(perfil.oQueFaz) ? perfil.oQueFaz : '',
    ofereceServico: perfil.ofereceServico === true,
    desde: msDe(desde) === null ? null : mesLocal(desde),
    meuServico: meuServico ?? null,
    relacao: ehObjeto(relacao)
      ? {
        amizade: ['nenhuma', 'pedido-enviado', 'pedido-recebido', 'amigos'].includes(relacao.amizade) ? relacao.amizade : 'nenhuma',
        guardado: relacao.guardado === true,
        podeConversar: relacao.podeConversar === true,
        podeComentar: relacao.podeComentar === true,
      }
      : { amizade: 'nenhuma', guardado: false, podeConversar: false, podeComentar: false },
  };
}

/** O ofício do espaço para um ofício do cadastro do app (perguntas iniciais), ou null. */
export function oficioDoCadastro(id, { profissoes = null } = {}) {
  if (typeof id !== 'string' || !id || id === OFICIO_OUTRO) return null;
  const ids = profissoes ? new Set(lista(profissoes.profissoes).map((p) => p.id)) : null;
  const troca = { servente: 'ajudante' };
  const alvo = troca[id] ?? id;
  if (!ids) return alvo === 'empreiteiro' ? null : alvo;
  return ids.has(alvo) ? alvo : null;
}

const registro = (campos, nome) => (ehObjeto(campos) && ehObjeto(campos[nome]) ? campos[nome] : null);
const informado = (r) => Boolean(r) && ORIGENS_QUE_SUGEREM.includes(r.origem);

/**
 * A sugestão de um toque a partir do "Meu perfil" do app (3.2 passos 3 e 5). Olha SÓ a origem de cada campo:
 * `resposta`, `entrar` ou `conta`. Nunca `obra`, `calculadora` nem `equipe`, mesmo confirmada pela pessoa (o
 * `confirmado` não conta aqui). Nunca o celular nem o nome.
 * @param {object} perfilDoApp o perfil do cadastro (`{ campos: { uf, cidade, oficio, ... } }`)
 * @param {{ profissoes?: object }} [o]
 * @returns {{ cidade: { nome: string, uf: string } | null, oficios: string[] }}
 */
export function sugestaoDoCadastro(perfilDoApp, { profissoes = null } = {}) {
  const campos = ehObjeto(perfilDoApp) ? perfilDoApp.campos : null;
  const uf = registro(campos, 'uf');
  const cidade = registro(campos, 'cidade');
  let sugerida = null;
  if (informado(uf) && informado(cidade) && UFS.includes(uf.valor) && ehTexto(cidade.valor) && aparar(cidade.valor)) {
    sugerida = { nome: aparar(cidade.valor), uf: uf.valor };
  }
  const oficio = registro(campos, 'oficio');
  const oficios = [];
  if (informado(oficio)) {
    const valores = Array.isArray(oficio.valor) ? oficio.valor : [oficio.valor];
    for (const v of valores) {
      const o = oficioDoCadastro(v, { profissoes });
      if (o && !oficios.includes(o) && oficios.length < TAMANHOS.oficios) oficios.push(o);
    }
  }
  return { cidade: sugerida, oficios };
}

/**
 * O perfil pode aparecer neste lugar para quem é de fora? Nunca "Só olhar", nem perfil que não está aprovado, nem
 * perfil de teste (`teste: true`, invisível para quem é de fora, 3.2; a tela da equipe usa outro caminho).
 * - `procurar`: oferece serviço e deixa aparecer em Procurar;
 * - `quemJaEsta`: o mesmo de Procurar (3.3: quem oferece serviço e deixa aparecer em Procurar);
 * - `sugestoes`: deixa ser sugerido para amizade;
 * - `autor`: aparece como autor (aprovado, de qualquer jeito).
 */
export function podeAparecer(perfil, onde) {
  if (!ehObjeto(perfil) || perfil.soOlhar === true || perfil.situacao !== 'aprovado' || perfil.teste === true) return false;
  const priv = privacidadeQueVale(perfil);
  switch (onde) {
    case 'procurar':
    case 'quemJaEsta': return perfil.ofereceServico === true && priv.aparecerEmProcurar === true;
    case 'sugestoes': return priv.sugerirParaAmizade === true;
    case 'autor': return true;
    default: return false;
  }
}
