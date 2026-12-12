// Comunidade: a conferência automática antes de publicar e ao montar ou mudar o perfil (pedido do dono, 12/12/2026: "Tem que ter uma análise
// automática e já publicar"). Roda no aparelho quando a pessoa toca "Publicar" e de novo na demonstração (e, com
// servidor, o servidor confere do jeito dele e responde na hora: publicada ou recusada com o motivo). Passou, vai ao
// ar na hora; não passou, nada sai e a tela mostra uma frase só do que mudar. Ninguém da equipe olha antes: a equipe
// só entra depois, pelas denúncias.
//
// O que confere no texto: o filtro de forma (comunidade-filtro.js: telefone, e-mail, link e "@", CPF e CNPJ,
// endereço, placa, valor em dinheiro), golpe (pix, depósito, dinheiro adiantado), chamar para conversar fora
// ("me chama no zap"), palavra ofensiva de uma lista curta e o tamanho. Nas fotos, só o barato: é imagem, tem
// tamanho e não passa do peso. O que esta conferência não pega (foto com rosto de criança, endereço escrito na foto,
// ofensa disfarçada) fica para a denúncia e, com servidor, para a IA das fotos de lá.
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda no Node e no navegador.

import { avisos } from './comunidade-filtro.js';
import { TIPOS, TAMANHOS, formaDaPublicacao } from './comunidade-tipos.js';
import { ehObjeto, lista, tamanho } from './comunidade-comum.js';

/**
 * Os motivos de recusa, na ordem em que a frase aparece (o primeiro achado é o que a tela diz).
 * `telefone`, `email` e `link` são o `contato` do filtro, separados para a frase dizer o que tirar.
 */
export const MOTIVOS_DA_CHECAGEM = Object.freeze([
  'telefone', 'email', 'link', 'documento', 'endereco', 'placa', 'valor', 'golpe', 'fora', 'ofensa', 'longo', 'foto',
]);

/** Os tipos de foto que passam (os mesmos que o servidor aceita). */
export const TIPOS_DE_FOTO_DA_CHECAGEM = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

/** Lado mínimo de uma foto, em pixels (menor que isso não é foto de obra que se veja). */
export const LADO_MINIMO_DA_FOTO = 64;

// Golpe: pagamento por fora e adiantado. "Depósito" sozinho é a loja de material ("comprei no depósito") e "obra
// adiantada" é obra em dia: só conta o pedido de depositar e o dinheiro adiantado.
const GOLPE = Object.freeze([
  /(^|[^a-z0-9])(pix)(?=$|[^a-z0-9])/g,
  /(^|[^a-z0-9])(deposit(?:a|e|ar|em|ando)|(?:faz|faca|fazer|manda|mande|mandar)(?: um| o)? deposito)(?=$|[^a-z0-9])/g,
  /(^|[^a-z0-9])((?:pagamento|pagar|paga|pague|dinheiro|metade|sinal|valor) (?:adiantad|antecipad)[oa]s?)(?=$|[^a-z0-9])/g,
  /(^|[^a-z0-9])((?:adiant|antecip)(?:a|e|ar|em) (?:o |um |a )?(?:pagamento|dinheiro|sinal|valor|metade))(?=$|[^a-z0-9])/g,
]);

// Chamar para conversar fora do app (o contato é pela conversa daqui). Link e "@" o filtro de forma já pega.
const FORA = Object.freeze([
  /(^|[^a-z0-9])(zap|zapzap|zap zap|whats|whatsapp|wpp|watsap|uatsap|telegram|instagram)(?=$|[^a-z0-9])/g,
]);

// Uma lista curta de palavras ofensivas (a do servidor é maior e não mora no app). Palavra inteira, sem acento.
const OFENSAS = Object.freeze([
  'idiota', 'idiotas', 'otario', 'otaria', 'otarios', 'imbecil', 'imbecis', 'babaca', 'babacas', 'vagabundo',
  'vagabunda', 'vagabundos', 'arrombado', 'arrombada', 'cuzao', 'fdp', 'filho da puta', 'puta', 'caralho', 'porra',
  'desgracado', 'desgracada', 'viado', 'retardado', 'retardada',
]);
const OFENSA = new RegExp(`(^|[^a-z0-9])(${OFENSAS.join('|')})(?=$|[^a-z0-9])`, 'g');

/**
 * O texto em minúsculas e sem acento, com o mesmo tamanho do original (cada letra vira uma letra): o trecho achado
 * aponta para o lugar certo no texto que a pessoa escreveu.
 */
function dobrado(texto) {
  let s = '';
  for (const ch of texto) {
    const base = ch.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
    const menor = ch.toLowerCase();
    if (base.length === ch.length) s += base;
    else s += menor.length === ch.length ? menor : ch;
  }
  return s;
}

/** Os trechos que casam com as expressões (o grupo 2 é o trecho; o 1 é a borda de antes; a de depois não conta). */
function acharTodos(dob, texto, expressoes, motivo) {
  const saida = [];
  for (const er of expressoes) {
    er.lastIndex = 0;
    let m;
    while ((m = er.exec(dob))) {
      const inicio = m.index + m[1].length;
      const fim = inicio + m[2].length;
      saida.push({ trecho: texto.slice(inicio, fim), inicio, fim, motivo });
      er.lastIndex = fim;
    }
  }
  return saida;
}

/** O contato do filtro, dito do jeito certo: telefone, e-mail ou link. */
export function tipoDoContato(trecho) {
  const s = dobrado(String(trecho || ''));
  if (/[a-z0-9._-] ?(@|arroba) ?[a-z0-9-]/.test(s)) return 'email';
  if (/https?:|www\.|\.(com|net|org|br|me|io|app|site|link|ly)\b|@|\/\/|\bponto com\b/.test(s)) return 'link';
  return 'telefone';
}

/** O motivo do filtro de forma no vocabulário da conferência. */
function motivoDoFiltro(a) {
  return a.motivo === 'contato' ? tipoDoContato(a.trecho) : a.motivo;
}

/**
 * Confere um texto. Devolve os problemas em ordem de lugar, sem trecho repetido.
 * @param {unknown} texto
 * @param {{onde?: string, maximo?: number|null, golpe?: boolean}} [o] `onde` como no filtro; `maximo` em letras;
 *   `golpe: false` não procura golpe nem "chamar para fora" (a conversa tem os avisos próprios)
 * @returns {{trecho?: string, inicio?: number, fim?: number, motivo: string}[]}
 */
export function checarTexto(texto, { onde = 'publicacao', maximo = null, golpe = true } = {}) {
  if (typeof texto !== 'string' || !texto.trim()) return [];
  const saida = [];
  if (Number.isInteger(maximo) && maximo > 0 && tamanho(texto) > maximo) saida.push({ motivo: 'longo' });
  const dob = dobrado(texto);
  const achados = avisos(texto, { onde }).map((a) => ({ ...a, motivo: motivoDoFiltro(a) }));
  if (golpe) achados.push(...acharTodos(dob, texto, GOLPE, 'golpe'), ...acharTodos(dob, texto, FORA, 'fora'));
  achados.push(...acharTodos(dob, texto, [OFENSA], 'ofensa'));
  achados.sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  let ate = -1;
  for (const a of achados) {
    if (a.inicio < ate) continue;
    saida.push(a);
    ate = a.fim;
  }
  return saida;
}

/** É uma foto que dá para mandar? (só o barato: tipo, peso e tamanho em pixels) */
export function checarFoto(f) {
  if (!ehObjeto(f)) return 'foto';
  const blob = f.grande;
  if (blob !== undefined && blob !== null) {
    if (typeof blob !== 'object' || !Number.isFinite(blob.size) || blob.size <= 0) return 'foto';
    if (blob.type && !TIPOS_DE_FOTO_DA_CHECAGEM.includes(blob.type)) return 'foto';
    if (blob.size > TAMANHOS.fotoGrande.bytes) return 'foto';
  }
  for (const lado of [f.largura, f.altura]) {
    if (lado !== undefined && lado !== null && (!Number.isFinite(lado) || lado < LADO_MINIMO_DA_FOTO)) return 'foto';
  }
  return null;
}

/**
 * A conferência inteira de uma publicação (rascunho do aparelho ou corpo da API).
 * @returns {{ ok: boolean, problemas: {campo: string, motivo: string, trecho?: string, inicio?: number, fim?: number}[],
 *   motivo: string|null }} `motivo`: o do primeiro problema (é o que a frase diz)
 */
export function checarPublicacao(rascunho) {
  const p = formaDaPublicacao(rascunho);
  const tipo = TIPOS[p.tipo];
  const problemas = [];
  const olhar = (campo, texto, onde, maximo) => {
    for (const x of checarTexto(texto, { onde, maximo })) problemas.push({ campo, ...x });
  };
  olhar('texto', p.texto, 'publicacao', tipo && tipo.texto.maximo > 0 ? tipo.texto.maximo : null);
  if (p.tipo === 'meme') {
    olhar('extra.textoDeCima', p.extra.textoDeCima, 'meme', TAMANHOS.meme);
    olhar('extra.textoDeBaixo', p.extra.textoDeBaixo, 'meme', TAMANHOS.meme);
  }
  lista(p.fotos).forEach((f, i) => {
    olhar(`fotos.${i}.alt`, f.alt ?? f.legenda, 'legenda', TAMANHOS.legenda);
    if (checarFoto(f)) problemas.push({ campo: `fotos.${i}`, motivo: 'foto' });
  });
  return { ok: problemas.length === 0, problemas, motivo: problemas.length ? problemas[0].motivo : null };
}

/**
 * A conferência dos textos do perfil (montar e mudar): o apelido e o "O que faço" (a descrição do serviço). Mesmo
 * filtro, golpe, "chamar para fora" e palavra ofensiva da publicação; o tamanho e a forma do apelido são do
 * comunidade-perfil.js. Passou, o perfil vale na hora.
 * @param {{apelido?: unknown, oQueFaz?: unknown}} perfil
 * @returns {{ ok: boolean, problemas: {campo: string, motivo: string, trecho?: string, inicio?: number, fim?: number}[],
 *   motivo: string|null }}
 */
export function checarPerfil(perfil) {
  const p = ehObjeto(perfil) ? perfil : {};
  const problemas = [];
  for (const x of checarTexto(p.apelido, { onde: 'apelido' })) problemas.push({ campo: 'apelido', ...x });
  for (const x of checarTexto(p.oQueFaz, { onde: 'perfil' })) problemas.push({ campo: 'oQueFaz', ...x });
  return { ok: problemas.length === 0, problemas, motivo: problemas.length ? problemas[0].motivo : null };
}
