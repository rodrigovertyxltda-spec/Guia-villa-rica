// Comunidade: o filtro de FORMA dos textos (desenho, seção 7.4). Público e igual no app e no servidor: o app marca o
// trecho em amarelo antes de mandar e o servidor confere de novo com estas mesmas funções. A metade de PALAVRAS
// (ofensa, golpe, chamar para fora) não mora aqui: a conferência automática de publicar (comunidade-checagem.js) tem
// uma versão curta, e a lista completa fica só no servidor (quem quer burlar não lê a lista no site).
//
// O contato em números (telefone, e-mail, CPF, CNPJ) é o da rede de profissionais (temContato de
// js/nucleo/profissionais.js, uma regra só no app); aqui só entra o que ela não pega: telefone por extenso, misturado
// ou com outros separadores, e-mail com espaços ou por extenso, link e "@", endereço, placa e valor em dinheiro
// (temValor, com regra própria). Algarismos e sinais de outro jeito ("９", "𝟗", "＠", "R＄") viram os comuns antes.
// Nada é apagado sozinho: avisos() devolve os trechos, a pessoa vê e troca.
// Nenhuma busca daqui volta atrás sem limite: o tempo cresce junto com o tamanho do texto, e o filtro lê no máximo
// LIMITE_DO_FILTRO letras de cada texto.
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda no Node e no navegador.

import { temContato, tirarContatoDoTexto } from './profissionais.js';

export { temContato, tirarContatoDoTexto };

/** Os motivos de um trecho marcado (a tela mostra `texto.motivo.<motivo>`). */
export const MOTIVOS_DO_FILTRO = Object.freeze(['contato', 'documento', 'endereco', 'placa', 'valor']);

/** Onde o texto vai. Tudo é texto público, menos a conversa (1 com 1). */
export const ONDES = Object.freeze(['publicacao', 'comentario', 'perfil', 'legenda', 'meme', 'apelido', 'conversa']);

/**
 * Quantas unidades de texto o filtro lê de cada texto. O maior campo do espaço tem 2000 letras (TAMANHOS, em
 * comunidade-tipos.js) e cabe inteiro aqui mesmo só com emoji (2 unidades por letra). Texto maior que todo campo é
 * recusado pelo tamanho antes de ser guardado; o corte só garante que um texto enorme colado não prenda o aparelho nem
 * o servidor. `podeIr` responde "não" para texto maior que isto.
 */
export const LIMITE_DO_FILTRO = 4096;

// ───────────────────────── texto dobrado (minúsculas, sem acento) com o lugar no original ─────────────────────────

const ALGARISMO = /^\p{Nd}$/u;
// "nº" e "1ª" ficam como estão: o indicador de ordinal não pode virar "o" ("casa nº 45" não é "casa no 45").
const FICA_COMO_ESTA = new Set(['º', 'ª']);

/** O valor (0 a 9) de um algarismo de outro alfabeto ("٩" é 9): os algarismos vêm em blocos seguidos de 0 a 9. */
function valorDoAlgarismo(algarismo) {
  const cp = algarismo.codePointAt(0);
  let inicio = cp;
  while (inicio > 0 && cp - inicio < 64 && ALGARISMO.test(String.fromCodePoint(inicio - 1))) inicio -= 1;
  return String((cp - inicio) % 10);
}

/**
 * Uma letra do texto, dobrada: a forma comum (algarismo de largura cheia, matemático ou circulado vira o algarismo
 * comum; "＠" vira "@"; "R＄" vira "R$"), sem acento e em minúscula. Pode virar mais de uma ("ﬁ" vira "fi").
 */
function dobrarLetra(ch) {
  if (ch.charCodeAt(0) < 128) return ch.toLowerCase();
  const comum = FICA_COMO_ESTA.has(ch) ? ch : ch.normalize('NFKC');
  const algarismos = comum.replace(/\p{Nd}/gu, (d) => (d >= '0' && d <= '9' ? d : valorDoAlgarismo(d)));
  return algarismos.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

/**
 * O texto (até LIMITE_DO_FILTRO) dobrado, com o índice de cada letra no texto original (para marcar o trecho certo).
 */
function dobrar(texto) {
  const t = String(texto ?? '').slice(0, LIMITE_DO_FILTRO);
  let d = '';
  const origem = [];
  let i = 0;
  for (const ch of t) {
    const f = dobrarLetra(ch);
    for (let k = 0; k < f.length; k += 1) {
      d += f[k];
      origem.push(i);
    }
    i += ch.length;
  }
  origem.push(t.length);
  return { t, d, origem };
}

/** Trecho do texto dobrado [a, b) no texto original. */
function noOriginal(dob, a, b) {
  return { inicio: dob.origem[a], fim: b >= dob.d.length ? dob.t.length : dob.origem[b] };
}

function todas(re, texto) {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  return [...texto.matchAll(r)];
}

// Número em algarismos: até 24 letras de algarismo, ponto e vírgula ("1.500.000,00"). Com limite, a busca nunca volta
// atrás pelo texto inteiro ("1.1.1.1..." colado não prende nada).
const ALGARISMOS = '\\d[\\d.,]{0,24}';

// Número escrito por extenso (sem acento).
const UNIDADE = ['zero', 'um', 'uma', 'dois', 'duas', 'tres', 'quatro', 'cinco', 'seis', 'meia', 'sete', 'oito', 'nove'];
const DEZ_A_DEZENOVE = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'catorze', 'quinze', 'dezesseis', 'dezasseis', 'dezessete', 'dezoito', 'dezenove'];
const DEZENAS = ['vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const CENTENAS = ['cem', 'cento', 'duzentos', 'duzentas', 'trezentos', 'trezentas', 'quatrocentos', 'quatrocentas', 'quinhentos', 'quinhentas',
  'seiscentos', 'seiscentas', 'setecentos', 'setecentas', 'oitocentos', 'oitocentas', 'novecentos', 'novecentas'];
const POR_EXTENSO = `(?:${[...CENTENAS, ...DEZENAS, ...DEZ_A_DEZENOVE, ...UNIDADE].join('|')})`;
// Sem "um", "uma" e "meia", que quase sempre são artigo ("custa uma fortuna", "um conto de obra").
const POR_EXTENSO_SEM_ARTIGO = `(?:${[...CENTENAS, ...DEZENAS, ...DEZ_A_DEZENOVE, ...UNIDADE.filter((p) => !['um', 'uma', 'meia'].includes(p))].join('|')})`;
const E_MAIS = `(?:\\s{1,3}e\\s{1,3}${POR_EXTENSO}\\b){0,6}`;
const NUMERO = `(?:${ALGARISMOS}|${POR_EXTENSO}\\b${E_MAIS})`;
const NUMERO_SEM_ARTIGO = `(?:${ALGARISMOS}|${POR_EXTENSO_SEM_ARTIGO}\\b${E_MAIS})`;

// O que vem depois de um número quando ele é medida, tempo ou contagem (e não dinheiro).
const MEDIDA_DEPOIS = new RegExp('^\\s*(?:de\\s+)?(?:x(?![a-z])|m2|m²|m3|m³|m(?![a-z])|cm|mm|km|kg|g(?![a-z])|t(?![a-z])|ton(?:eladas?)?|'
  + 'metros?|centimetros?|milimetros?|quilos?|quilometros?|litros?|l(?![a-z])|ml|polegadas?|pol(?![a-z])|"|volts?|v(?![a-z])|watts?|kw|w(?![a-z])|'
  + 'dias?|semanas?|meses|mes(?![a-z])|anos?|horas?|h(?![a-z])|hs|min(?:utos?)?|segundos?|vez(?:es)?|graus?|°|%|por cento|'
  + 'quartos?|banheiros?|suites?|comodos?|salas?|cozinhas?|andares|andar|pavimentos?|vagas?|casas?|obras?|predios?|reformas?|clientes?|'
  + 'pessoas?|funcionarios?|ajudantes?|pedreiros?|colegas?|amigos?|filhos?|'
  + 'sacos?|pecas?|unidades?|un(?![a-z])|und|cx|caixas?|milheiros?|camadas?|demaos?|fiadas?|blocos?|tijolos?|telhas?|barras?|latas?|rolos?|'
  + 'pontos?|tomadas?|portas?|janelas?|viagens?|caminho(?:es|ao)|carrinhos?|baldes?|placas?|chapas?|folhas?|degraus?|pilares?|vigas?|'
  + 'colunas?|furos?|ambientes?|lances?|mudas?|pisos?|azulejos?|lampadas?|fotos?|vergalho(?:es|ao)|ferros?|tabuas?|pregos?|parafusos?|'
  + 'canos?|metros? quadrados?|metros? cubicos?)(?![a-z0-9])');

const seguidoDeMedida = (depois) => MEDIDA_DEPOIS.test(depois);

// ───────────────────────── contato em números (a regra da rede de profissionais) ─────────────────────────

const CPF = /\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;
const CNPJ = /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g;
const TELEFONE = /(?:\(?\d{2}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}\b/g;
const DOCUMENTO_COM_PONTOS = /^(?:\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/;
const ANTES_DE_DOCUMENTO = /\b(?:cpf|cnpj|rg)\b/;

/** Os trechos de CPF, CNPJ e telefone em números, iguais aos que temContato (rede de profissionais) acha. */
function acharContatoEmNumeros(dob) {
  const saida = [];
  const marcar = (m, motivo) => saida.push({ ...noOriginal(dob, m.index, m.index + m[0].length), motivo });
  for (const re of [CNPJ, CPF]) {
    for (const m of todas(re, dob.d)) {
      const antes = dob.d.slice(Math.max(0, m.index - 12), m.index);
      marcar(m, DOCUMENTO_COM_PONTOS.test(m[0]) || ANTES_DE_DOCUMENTO.test(antes) ? 'documento' : 'contato');
    }
  }
  // O valor em dinheiro ("R$ 12.000") não conta como telefone: some antes (com espaços, para não mudar as posições).
  const semDinheiro = dob.d.replace(/r\$\s*[\d.,]+/g, (a) => ' '.repeat(a.length));
  for (const m of todas(TELEFONE, semDinheiro)) marcar(m, 'contato');
  return saida;
}

/**
 * O que a regra da rede de profissionais acha e nenhuma das buscas daqui achou (fica marcado o texto inteiro). Só
 * pergunta a ela quando pode dar sim: e-mail precisa de "@"; CPF, CNPJ e telefone, de 8 algarismos ou mais.
 */
function contatoDaRede(dob, achados) {
  if (achados.some((a) => a.motivo === 'contato' || a.motivo === 'documento')) return [];
  if (!dob.t.includes('@') && (dob.t.match(/\d/g) || []).length < 8) return [];
  return temContato(dob.t) ? [{ inicio: 0, fim: dob.t.length, motivo: 'contato' }] : [];
}

// ───────────────────────── e-mail ─────────────────────────

// Junto, como a rede de profissionais pega: "fulano@exemplo.com".
const ANTES_DO_ARROBA_JUNTO = /[^\s@]{1,64}$/;
const DEPOIS_DO_ARROBA_JUNTO = /^[^\s@]{1,253}/;
const DOMINIO_JUNTO = /^[^\s@]+\.[^\s@]+/;
// Com espaço ou escrito de outro jeito: "fulano @ exemplo . com", "fulano [at] exemplo [dot] com", "fulano(arroba)...".
const ARROBA_ENTRE_SINAIS = /[([{]\s{0,2}(?:at|arroba)\s{0,2}[)\]}]/g;
const ARROBA_DITO = /\barroba\b/g;
const NOME_DO_EMAIL = /([a-z0-9._%+-]{1,64})\s{0,2}$/;
const NOME_DO_EMAIL_DITO = /([a-z0-9._-]{1,64})\s{1,3}$/;
const PONTO_DO_EMAIL = String.raw`(?:\s{0,2}\.\s{0,2}|\s{0,2}[([{]\s{0,2}(?:dot|ponto)\s{0,2}[)\]}]\s{0,2}|\s{1,2}(?:ponto|dot)\s{1,2})`;
const DOMINIO_ESCRITO = new RegExp(String.raw`^\s{0,2}[a-z0-9-]{1,63}(?:${PONTO_DO_EMAIL}[a-z0-9-]{1,63}){1,4}`);
const DOMINIO_DITO = new RegExp(String.raw`^\s{1,3}[a-z0-9._-]{1,64}(?:${PONTO_DO_EMAIL}[a-z]{1,24}){0,4}`);
// "uma arroba de carne": depois de "arroba" vem palavra de ligação, não endereço.
const DEPOIS_DA_ARROBA_DE_PESO = /^\s{1,3}(?:de|do|da|dos|das|e|a|o)\b/;
// "fulano at gmail dot com": "at" solto só conta com um domínio de ponto depois (ou um provedor conhecido).
const AT_DITO = /\bat\b/g;
// Os provedores de e-mail mais usados: com eles, o domínio sem ".com" já é e-mail ("fulano@gmail", "fulano no gmail").
const PROVEDOR = '(?:gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|bol|uol|icloud|terra|ig|globo|globomail|r7|proton|protonmail|zoho|aol|gmx)';
const PROVEDOR_DEPOIS = new RegExp(String.raw`^\s{0,3}${PROVEDOR}(?![a-z0-9])(?:${PONTO_DO_EMAIL}[a-z]{2,6}){0,2}`);
const PALAVRA_DEPOIS_JUNTA = /^[a-z][a-z0-9-]{1,62}(?![a-z0-9])/;
const NOME_JUNTO = /[a-z0-9][a-z0-9._%+-]{1,63}$/;
// "meu email é fulano no gmail": o nome, "no" e o provedor. Só conta com a palavra e-mail logo antes ou com nome que
// parece de e-mail (algarismo, ponto ou traço baixo: "fulano.silva no gmail"), para "me chama no gmail" passar.
const NOME_NO_PROVEDOR = new RegExp(String.raw`(?<![a-z0-9._-])([a-z0-9][a-z0-9._-]{1,63})\s{1,3}(?:no|na|do|da|em|pelo|pela)\s{1,3}${PROVEDOR}(?![a-z0-9])(?:${PONTO_DO_EMAIL}[a-z]{2,6}){0,2}`, 'g');
const PALAVRA_EMAIL_ANTES = /\b(?:e-?mails?|imeil|emeil|meil|correio eletronico)\b/;
const NAO_E_NOME = new Set(['me', 'te', 'eu', 'ta', 'esta', 'estou', 'fica', 'tem', 'voce', 'vc', 'meu', 'minha', 'seu', 'sua',
  'manda', 'mando', 'mandei', 'chama', 'chamo', 'aqui', 'la', 'so', 'tambem', 'tbm', 'mesmo', 'isso', 'nao', 'sim', 'ja', 'agora']);
// Letra por letra com espaço ("f u l a n o @ g m a i l . c o m"): pelo menos 3 letras soltas, cada uma com 1 espaço.
const LETRAS_SOLTAS = /(?<!\S)\S(?:[ \t]\S(?!\S)){2,}/g;

/**
 * O texto dobrado com as letras soltas juntadas ("f u l a n o" vira "fulano"), cada letra com o seu lugar no original.
 * Devolve null quando não há letra solta para juntar.
 */
function juntarLetrasSoltas(dob) {
  const d = dob.d;
  const corridas = [...d.matchAll(LETRAS_SOLTAS)];
  if (!corridas.length) return null;
  let novo = '';
  const origem = [];
  let desde = 0;
  for (const m of corridas) {
    for (let k = desde; k < m.index; k += 1) {
      novo += d[k];
      origem.push(dob.origem[k]);
    }
    for (let k = m.index; k < m.index + m[0].length; k += 1) {
      if (d[k] === ' ' || d[k] === '\t') continue;
      novo += d[k];
      origem.push(dob.origem[k]);
    }
    desde = m.index + m[0].length;
  }
  for (let k = desde; k < d.length; k += 1) {
    novo += d[k];
    origem.push(dob.origem[k]);
  }
  origem.push(dob.origem[d.length]);
  return { t: dob.t, d: novo, origem };
}

/**
 * Os e-mails: junto ("fulano@exemplo.com"), com espaço ("fulano @ exemplo . com"), entre sinais ("fulano [at]
 * exemplo [dot] com", "fulano(arroba)exemplo.com"), dito ("fulano arroba exemplo ponto com", "fulano at gmail dot
 * com"), sem o ".com" ("fulano@gmail", "fulano@empresa"), com o provedor dito ("meu email é fulano no gmail") e letra
 * por letra ("f u l a n o @ g m a i l . c o m").
 */
function acharEmail(dob) {
  const juntas = juntarLetrasSoltas(dob);
  return juntas ? [...acharEmailNoTexto(dob), ...acharEmailNoTexto(juntas)] : acharEmailNoTexto(dob);
}

function acharEmailNoTexto(dob) {
  const d = dob.d;
  const saida = [];
  const marcar = (inicio, fim) => saida.push({ ...noOriginal(dob, inicio, fim), motivo: 'contato' });
  for (let i = d.indexOf('@'); i >= 0; i = d.indexOf('@', i + 1)) {
    const antesJunto = ANTES_DO_ARROBA_JUNTO.exec(d.slice(Math.max(0, i - 64), i));
    const depoisJunto = DEPOIS_DO_ARROBA_JUNTO.exec(d.slice(i + 1, i + 254));
    if (antesJunto && depoisJunto && DOMINIO_JUNTO.test(depoisJunto[0])) {
      const dominio = depoisJunto[0].replace(/[.,;:!?)\]]+$/, '');
      marcar(i - antesJunto[0].length, i + 1 + (DOMINIO_JUNTO.test(dominio) ? dominio : depoisJunto[0]).length);
      continue;
    }
    const nome = NOME_DO_EMAIL.exec(d.slice(Math.max(0, i - 70), i));
    const dominio = DOMINIO_ESCRITO.exec(d.slice(i + 1, i + 400)) || PROVEDOR_DEPOIS.exec(d.slice(i + 1, i + 60));
    if (nome && dominio) {
      marcar(i - nome[0].length, i + 1 + dominio[0].length);
      continue;
    }
    // Junto, sem o ".com": "fulano@gmail", "fulano@empresa".
    const nomeJunto = NOME_JUNTO.exec(d.slice(Math.max(0, i - 64), i));
    const palavra = PALAVRA_DEPOIS_JUNTA.exec(d.slice(i + 1, i + 66));
    if (nomeJunto && palavra) marcar(i - nomeJunto[0].length, i + 1 + palavra[0].length);
  }
  for (const m of todas(ARROBA_ENTRE_SINAIS, d)) {
    const fim = m.index + m[0].length;
    const nome = NOME_DO_EMAIL.exec(d.slice(Math.max(0, m.index - 70), m.index));
    const dominio = DOMINIO_ESCRITO.exec(d.slice(fim, fim + 400));
    if (nome && dominio) marcar(m.index - nome[0].length, fim + dominio[0].length);
  }
  for (const m of todas(ARROBA_DITO, d)) {
    const fim = m.index + m[0].length;
    const depois = d.slice(fim, fim + 400);
    const nome = NOME_DO_EMAIL_DITO.exec(d.slice(Math.max(0, m.index - 70), m.index));
    const dominio = DOMINIO_DITO.exec(depois);
    if (!nome || !dominio) continue;
    if (DEPOIS_DA_ARROBA_DE_PESO.test(depois) && !/(?:ponto|\.)/.test(dominio[0])) continue;
    marcar(m.index - nome[0].length, fim + dominio[0].length);
  }
  for (const m of todas(AT_DITO, d)) {
    const fim = m.index + m[0].length;
    const depois = d.slice(fim, fim + 400);
    const nome = NOME_DO_EMAIL_DITO.exec(d.slice(Math.max(0, m.index - 70), m.index));
    const dominio = /^\s/.test(depois) ? (DOMINIO_ESCRITO.exec(depois) || PROVEDOR_DEPOIS.exec(depois)) : null;
    if (nome && dominio) marcar(m.index - nome[0].length, fim + dominio[0].length);
  }
  for (const m of todas(NOME_NO_PROVEDOR, d)) {
    const nome = m[1];
    if (NAO_E_NOME.has(nome)) continue;
    const comCaraDeEmail = /[0-9._]/.test(nome) || PALAVRA_EMAIL_ANTES.test(d.slice(Math.max(0, m.index - 40), m.index));
    if (comCaraDeEmail) marcar(m.index, m.index + m[0].length);
  }
  return saida;
}

// ───────────────────────── telefone escrito, misturado ou separado ─────────────────────────

const PALAVRA_DE_ALGARISMO = new Map([
  ...UNIDADE.map((p) => [p, { digitos: 1, classe: 'unidade' }]),
  ...DEZ_A_DEZENOVE.map((p) => [p, { digitos: 2, classe: 'dez' }]),
  ...DEZENAS.map((p) => [p, { digitos: 2, classe: 'dezena' }]),
  ...CENTENAS.map((p) => [p, { digitos: 3, classe: 'centena' }]),
]);

// Entre dois pedaços do mesmo número: um separador curto, sem letra nem algarismo (" ", "-", " - ", "_", "*", "+",
// " . ", "/", ", ", emoji).
const SEPARADOR_CURTO = /^[^\p{L}\p{N}]{0,5}$/u;
// Letra no lugar do algarismo: "98765o4321" (o no lugar do zero), "9876l5432" (l no lugar do 1), "19 99999 OOOO",
// "1 9 9 9 9 9 O O O O". Uma letra só ("o", "l", "i") conta quando vem grudada num algarismo ou quando a seguinte da
// sequência também é algarismo ou letra no lugar de algarismo ("trabalhei 2019 2020 o ano todo" não junta o "o"); a
// mesma letra repetida ("oooo", "ll") conta sempre que vier na sequência.
const LETRA_NO_LUGAR_DE_ALGARISMO = /^(?:o{1,5}|l{1,5}|i{1,5})$/;
// "S" no lugar do 5 e "B" no lugar do 8 ("9I23 4S67", "OO9I234S678"): só a letra sozinha grudada no algarismo que vem
// depois, dentro da sequência ("anos 1990s, 2000s" e "apto 12b" não juntam). E a sequência pode começar pela letra no
// lugar do algarismo quando ela vem grudada no algarismo seguinte ("O0 9I23...", "OO9I234...").
const LETRA_ENTRE_ALGARISMOS = /^[sb]$/;

// O que tem 8 algarismos ou mais e não é telefone: CEP, data, hora, dinheiro com centavos, anos.
const CEP_INTEIRO = /^(?:\d{5}-\d{3}|\d{2}\.\d{3}-\d{3})$/;
const DIA_MES = '(?:0?[1-9]|[12]\\d|3[01])';
const MES = '(?:0?[1-9]|1[0-2])';
const ANO = '(?:\\d{4}|\\d{2})';
const DATA_INTEIRA = new RegExp(`^${DIA_MES}([/.-])${MES}\\1${ANO}(?:\\s{0,2}[-–/]\\s{0,2}${DIA_MES}([/.-])${MES}\\2${ANO})?$`);
const HORA = '(?:[01]?\\d|2[0-3]):[0-5]\\d';
const HORAS_INTEIRAS = new RegExp(`^${HORA}(?:[^\\p{L}\\p{N}]{1,5}${HORA}){0,8}$`, 'u');
const COM_CENTAVOS = '(?:\\d{1,3}(?:\\.\\d{3}){1,5}|\\d{1,6}),\\d{2}';
const DINHEIRO_COM_CENTAVOS = new RegExp(`^${COM_CENTAVOS}(?:[^\\p{L}\\p{N}]{1,5}${COM_CENTAVOS}){0,8}$`, 'u');
const UM_VALOR = /^(?:\d{1,3}(?:\.\d{3}){1,5}|\d{1,9})(?:,\d{1,2})?$/;
const MOEDA_ANTES = /(?:r|us)?\$\s{0,2}$/;
const MOEDA_DEPOIS = /^\s{0,2}(?:reais|real|mil|contos?|pilas?)\b/;
const SO_ANOS = /^(?:19|20)\d{2}(?:[^\p{L}\p{N}]{1,5}(?:19|20)\d{2}){0,8}$/u;

/** A sequência só de algarismos (sem número por extenso) é CEP, data, hora, dinheiro ou ano, e não telefone? */
function naoEhTelefone(dob, inicio, fim) {
  const trecho = dob.d.slice(inicio, fim);
  if (CEP_INTEIRO.test(trecho) || DATA_INTEIRA.test(trecho) || HORAS_INTEIRAS.test(trecho)) return true;
  if (DINHEIRO_COM_CENTAVOS.test(trecho) || SO_ANOS.test(trecho)) return true;
  if (!UM_VALOR.test(trecho)) return false;
  return MOEDA_ANTES.test(dob.d.slice(Math.max(0, inicio - 6), inicio)) || MOEDA_DEPOIS.test(dob.d.slice(fim, fim + 12));
}

/**
 * Os trechos com cara de telefone ou documento: uma sequência de algarismos e números por extenso, separados por um
 * separador curto sem letra nem algarismo, com 8 algarismos ou mais no total ("98765 - 4321", "9876 54321",
 * "9_8_7_6_5_4_3_2_1", "nove nove oito sete...", "9 nove 8 7...", "98765o4321"). CEP, data, hora, dinheiro com
 * centavos e anos ("2015, 2018") não contam. Com "cpf", "cnpj" ou "rg" logo antes, o motivo é documento.
 */
function acharSequencias(dob) {
  const fichas = todas(/[a-z]+|\d+/g, dob.d).map((m) => ({ texto: m[0], inicio: m.index, fim: m.index + m[0].length }));
  const ehAlgarismos = (f) => Boolean(f) && /^\d/.test(f.texto);
  const ehPalavraDeNumero = (f) => Boolean(f) && PALAVRA_DE_ALGARISMO.has(f.texto);
  const ehLetraDeAlgarismo = (f) => Boolean(f) && LETRA_NO_LUGAR_DE_ALGARISMO.test(f.texto);
  const pertoSemLetra = (a, b) => Boolean(a) && Boolean(b) && SEPARADOR_CURTO.test(dob.d.slice(a.fim, b.inicio));
  const saida = [];
  let corrida = null;
  const abrir = (f) => ({ inicio: f.inicio, fim: f.fim, digitos: 0, temPalavra: false, ultimaFoiPalavra: false, temLetra: false, ultimaFoiLetra: false });
  const fechar = () => {
    const c = corrida;
    corrida = null;
    if (!c || c.digitos < 8) return;
    if (!c.temPalavra && !c.temLetra && naoEhTelefone(dob, c.inicio, c.fim)) return;
    const antes = dob.d.slice(Math.max(0, c.inicio - 12), c.inicio);
    saida.push({ ...noOriginal(dob, c.inicio, c.fim), motivo: ANTES_DE_DOCUMENTO.test(antes) ? 'documento' : 'contato' });
  };
  let i = 0;
  while (i < fichas.length) {
    const f = fichas[i];
    if (corrida && !SEPARADOR_CURTO.test(dob.d.slice(corrida.fim, f.inicio))) fechar();
    if (ehAlgarismos(f)) {
      if (!corrida) corrida = abrir(f);
      corrida.digitos += f.texto.length;
      corrida.fim = f.fim;
      corrida.ultimaFoiPalavra = false;
      corrida.ultimaFoiLetra = false;
      i += 1;
      continue;
    }
    const proxima = fichas[i + 1];
    const grudadaNaProxima = ehAlgarismos(proxima) && proxima.inicio === f.fim;
    if (!corrida && grudadaNaProxima && ehLetraDeAlgarismo(f)) {
      corrida = abrir(f);
      corrida.digitos += f.texto.length;
      corrida.ultimaFoiLetra = true;
      corrida.temLetra = true;
      i += 1;
      continue;
    }
    if (corrida && corrida.digitos > 0 && !corrida.ultimaFoiPalavra && grudadaNaProxima && LETRA_ENTRE_ALGARISMOS.test(f.texto)) {
      corrida.digitos += 1;
      corrida.fim = f.fim;
      corrida.ultimaFoiLetra = true;
      corrida.temLetra = true;
      i += 1;
      continue;
    }
    if (corrida && corrida.digitos > 0 && !corrida.ultimaFoiPalavra && ehLetraDeAlgarismo(f)) {
      const grudada = corrida.fim === f.inicio || (ehAlgarismos(proxima) && proxima.inicio === f.fim);
      const segue = (ehAlgarismos(proxima) || ehLetraDeAlgarismo(proxima)) && pertoSemLetra(f, proxima);
      if (f.texto.length > 1 || grudada || segue || corrida.ultimaFoiLetra) {
        corrida.digitos += f.texto.length;
        corrida.fim = f.fim;
        corrida.ultimaFoiLetra = true;
        corrida.temLetra = true;
        i += 1;
        continue;
      }
    }
    // "nove e oito e sete...": o "e" entre dois números por extenso liga a sequência.
    if (corrida && f.texto === 'e' && corrida.ultimaFoiPalavra && ehPalavraDeNumero(proxima)
      && /^\s{1,3}$/.test(dob.d.slice(corrida.fim, f.inicio)) && /^\s{1,3}$/.test(dob.d.slice(f.fim, proxima.inicio))) {
      corrida.fim = f.fim;
      i += 1;
      continue;
    }
    const palavra = PALAVRA_DE_ALGARISMO.get(f.texto);
    if (!palavra) {
      fechar();
      i += 1;
      continue;
    }
    if (!corrida) corrida = abrir(f);
    corrida.temPalavra = true;
    corrida.ultimaFoiPalavra = true;
    corrida.ultimaFoiLetra = false;
    corrida.digitos += palavra.digitos;
    corrida.fim = f.fim;
    i += 1;
    // "noventa e oito", "trezentos e quarenta e dois": o que vem depois do "e" é parte do mesmo número.
    let classe = palavra.classe;
    while ((classe === 'centena' || classe === 'dezena') && fichas[i] && fichas[i].texto === 'e' && fichas[i + 1]) {
      const depois = PALAVRA_DE_ALGARISMO.get(fichas[i + 1].texto);
      const cabe = depois && (classe === 'centena' ? depois.classe !== 'centena' : depois.classe === 'unidade');
      if (!cabe || !/^\s+$/.test(dob.d.slice(corrida.fim, fichas[i].inicio))) break;
      corrida.fim = fichas[i + 1].fim;
      classe = depois.classe;
      i += 2;
    }
  }
  fechar();
  return saida;
}

// O telefone partido no meio da frase ("começa com 19 99999 e termina em 0000"): pedaços de 2 algarismos ou mais, perto
// um do outro (até DISTANCIA_DO_PEDACO letras entre eles, sem fim de frase no meio), que somam 10 ou 11 algarismos (DDD
// mais o número), com um pedaço de 4 algarismos ou mais. Não contam: o pedaço com medida, tempo ou contagem logo depois
// ("3 dias", "120 m²"), o dinheiro ("R$ 1500", "1500 reais"), o ano (1900 a 2099), a data, a hora e o decimal.
const DISTANCIA_DO_PEDACO = 40;
const PEDACO = /(?<![\d.,:/])\d{2,5}(?![\d.,:/]\d|\d)/g;
const ANO_SOZINHO = /^(?:19|20)\d{2}$/;

function acharTelefoneEspalhado(dob) {
  const pedacos = [];
  for (const m of todas(PEDACO, dob.d)) {
    const fim = m.index + m[0].length;
    const depois = dob.d.slice(fim, fim + 30);
    if (ANO_SOZINHO.test(m[0]) || seguidoDeMedida(depois) || MOEDA_ANTES.test(dob.d.slice(Math.max(0, m.index - 6), m.index))
      || MOEDA_DEPOIS.test(depois) || /^\s{0,2}(?:h\b|hs\b|horas?\b)/.test(depois)) continue;
    pedacos.push({ inicio: m.index, fim, n: m[0].length });
  }
  const saida = [];
  for (let a = 0; a < pedacos.length; a += 1) {
    let soma = 0;
    let grande = false;
    for (let b = a; b < pedacos.length; b += 1) {
      if (b > a) {
        const entre = dob.d.slice(pedacos[b - 1].fim, pedacos[b].inicio);
        if (entre.length > DISTANCIA_DO_PEDACO || /[.!?;\n]/.test(entre)) break;
      }
      soma += pedacos[b].n;
      grande = grande || pedacos[b].n >= 4;
      if (soma > 11) break;
      if (b > a && grande && (soma === 10 || soma === 11)) {
        saida.push({ ...noOriginal(dob, pedacos[a].inicio, pedacos[b].fim), motivo: 'contato' });
        a = b;
        break;
      }
    }
  }
  return saida;
}

/**
 * O texto tem telefone que a regra da rede de profissionais não pega? Por extenso ("nove nove oito sete seis cinco
 * quatro três dois"), misturado ("9 nove 8 7 6 5 4 3 2"), com outro separador ("98765 - 4321", "9876 54321",
 * "9_8_7_6_5_4_3_2_1") ou com algarismo de outro jeito ("zap 11９８７６５４３２１").
 */
export function temTelefoneEscrito(texto) {
  const dob = dobrar(texto);
  return [...acharSequencias(dob), ...acharTelefoneEspalhado(dob)].some((a) => a.motivo === 'contato' && !temContato(dob.t.slice(a.inicio, a.fim)));
}

// ───────────────────────── link e "@" ─────────────────────────

const FINAIS_DE_SITE = 'com|net|org|br|io|app|me|ly|site|online|store|shop|link|info|biz|tv|co|blog|page|xyz|art|eng|arq|ind|wiki|gg|to|cc';
const LINK = new RegExp(`\\bhttps?:\\/\\/\\S+|\\bwww\\.\\S+|(?<![@\\w.-])[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:${FINAIS_DE_SITE})(?:\\.[a-z]{2})?(?![a-z0-9])(?:\\/\\S*)?`, 'g');
const ARROBA = /(?<![\w.@])@[a-z0-9_][a-z0-9_.]{1,30}/g;
const PONTO_COM = /\b[a-z0-9-]{1,63}\s{1,3}ponto\s{1,3}(?:com|net|org)(?:\s{1,3}ponto\s{1,3}br)?\b/g;
// "exemplo(ponto)com", "exemplo [dot] com [dot] br": o ponto entre sinais, com qualquer final de site.
const PONTO_ENTRE_SINAIS = String.raw`\s{0,3}[([{]\s{0,3}(?:ponto|dot)\s{0,3}[)\]}]\s{0,3}`;
const LINK_ENTRE_SINAIS = new RegExp(String.raw`(?<![\w@.-])[a-z0-9][a-z0-9-]{0,62}(?:(?:${PONTO_ENTRE_SINAIS}|\.)[a-z0-9-]{1,63}){0,3}${PONTO_ENTRE_SINAIS}(?:${FINAIS_DE_SITE})(?![a-z0-9])`, 'g');
// "exemplo . com . br", "exemplo .com": espaço ANTES do ponto (frase comum não tem) e só os finais mais usados.
const PONTO_COM_ESPACO = String.raw`\s{1,3}\.\s{0,3}`;
const LINK_COM_ESPACO = new RegExp(String.raw`(?<![\w@.-])[a-z0-9][a-z0-9-]{0,62}(?:${PONTO_COM_ESPACO}[a-z0-9-]{1,63}){0,3}${PONTO_COM_ESPACO}(?:com|net|org|br|io|app)(?![a-z0-9])`, 'g');

/** A letra logo depois do último ponto do trecho [inicio, fim) do texto dobrado é grande no original (começo de frase)? */
function letraGrandeDepoisDoPonto(dob, inicio, fim) {
  const trecho = dob.d.slice(inicio, fim);
  const ate = trecho.includes('/') ? trecho.indexOf('/') : trecho.length;
  const ponto = trecho.lastIndexOf('.', ate);
  if (ponto < 0) return false;
  let k = inicio + ponto + 1;
  while (k < fim && /\s/.test(dob.d[k])) k += 1;
  const original = dob.t.slice(dob.origem[k], dob.origem[k] + 1);
  return Boolean(original) && original !== original.toLowerCase();
}

// Rede social sem "@": o nome da rede e, logo depois, o nome da pessoa na rede ("instagram fulano.obras", "me acha no
// face: Fulano Obras", "tiktok Fulano"). Conta quando o nome tem cara de usuário (ponto, traço baixo ou algarismo),
// vem depois de ":" ou começa com letra grande. "Face" sozinho é a face da parede: só conta com "no", "meu", "pelo"
// (e afins) antes, ou com ":" depois. "Posto no instagram as fotos" passa.
const REDE_FORTE = '(?:instagram|insta|facebook|tiktok|tik\\s?tok|kwai|youtube|linkedin|telegram|twitter|threads|pinterest)';
const REDE_FRACA = '(?:face|fb|ig|yt|tt)';
const REDE_SOCIAL = new RegExp(`(?<![a-z0-9])(?:${REDE_FORTE}|(?<=(?:no|na|meu|minha|pelo|pela|do|da|de)\\s{1,3})${REDE_FRACA})(?![a-z0-9])(\\s{0,3}:)?\\s{0,3}(?:(?:e|eh|é|tá|ta|esta|está)\\s{1,3})?([a-z0-9][a-z0-9._]{1,29})`, 'g');
const NAO_E_USUARIO = new Set(['as', 'os', 'a', 'o', 'e', 'de', 'do', 'da', 'dos', 'das', 'que', 'tem', 'mas', 'pra', 'para', 'com', 'em', 'no', 'na',
  'uma', 'um', 'meu', 'minha', 'seu', 'sua', 'tambem', 'mais', 'muito', 'foto', 'fotos', 'video', 'videos', 'post', 'posts', 'perfil', 'pagina']);

function acharRedeSocial(dob) {
  const saida = [];
  for (const m of todas(REDE_SOCIAL, dob.d)) {
    const nome = m[2];
    const inicioDoNome = m.index + m[0].length - nome.length;
    const fraca = new RegExp(`^${REDE_FRACA}$`).test(m[0].slice(0, m[0].search(/[^a-z]|$/)));
    const comDoisPontos = Boolean(m[1]);
    const caraDeUsuario = /[._\d]/.test(nome) && /[a-z]/.test(nome);
    const letraGrande = /^\p{Lu}/u.test(dob.t.slice(dob.origem[inicioDoNome], dob.origem[inicioDoNome] + 1));
    if (NAO_E_USUARIO.has(nome) && !comDoisPontos) continue;
    if (fraca ? !(comDoisPontos || caraDeUsuario) : !(comDoisPontos || caraDeUsuario || letraGrande)) continue;
    // O nome pode ter mais de uma palavra com letra grande ("Fulano Obras"): marca até a última.
    let fim = m.index + m[0].length;
    const resto = /^(?:\s{1,2}[a-z0-9._]{2,30}){0,3}/.exec(dob.d.slice(fim));
    if (resto) {
      for (const palavra of resto[0].matchAll(/[a-z0-9._]+/g)) {
        const k = fim + palavra.index;
        const original = dob.t.slice(dob.origem[k], dob.origem[k] + 1);
        if (!/^\p{Lu}/u.test(original)) break;
        fim = k + palavra[0].length;
      }
    }
    saida.push({ ...noOriginal(dob, m.index, fim), motivo: 'contato' });
  }
  return saida;
}

function acharLinkOuArroba(dob) {
  const saida = [...acharRedeSocial(dob)];
  const marcar = (inicio, fim) => saida.push({ ...noOriginal(dob, inicio, fim), motivo: 'contato' });
  for (const m of todas(LINK, dob.d)) {
    // "Terminei hoje.Com muito trabalho": a letra grande depois do ponto é começo de frase, não endereço de site.
    if (!/^(?:https?:|www\.)/.test(m[0]) && letraGrandeDepoisDoPonto(dob, m.index, m.index + m[0].length)) continue;
    marcar(m.index, m.index + m[0].replace(/[.,;:!?)]+$/, '').length);
  }
  for (const m of todas(LINK_COM_ESPACO, dob.d)) {
    if (letraGrandeDepoisDoPonto(dob, m.index, m.index + m[0].length)) continue;
    marcar(m.index, m.index + m[0].length);
  }
  for (const re of [ARROBA, PONTO_COM, LINK_ENTRE_SINAIS]) {
    for (const m of todas(re, dob.d)) marcar(m.index, m.index + m[0].replace(/[.]+$/, '').length);
  }
  return saida;
}

/** O texto tem link, endereço de site ou "@usuario"? (no texto público barra; na conversa passa) */
export function temLinkOuArroba(texto) {
  return acharLinkOuArroba(dobrar(texto)).length > 0;
}

// ───────────────────────── endereço ─────────────────────────

const TIPO_DE_RUA = '(?:rua|r\\.|avenida|av\\.?|travessa|trav\\.?|tv\\.|alameda|al\\.|estrada|rodovia|praca|largo|beco|viela)';
const LOGRADOURO = new RegExp(`\\b${TIPO_DE_RUA}\\s{1,3}([^\\n,;:!?]{1,40}?)(?:,\\s{0,3}|\\s{1,3})(?:n(?:o|º|°|\\.|umero)?\\.?\\s{0,3})?(\\d{1,5})(?![\\d,.]\\d)`, 'g');
// Logo depois do número da casa, um complemento ("casa 3", "sala 2", "loja B", "bloco 2", "apto 31", "fundos") é parte
// do endereço, não contagem ("3 casas", "2 salas", "20 blocos"): aí a lista de medidas não vale.
const COMPLEMENTO_COM_NUMERO = /^\s{0,3}[,;-]?\s{0,3}(?:casa|sala|loja|bloco|bl\.?|apto\.?|apartamento|ap\.|lote|lt\.?|quadra|qd\.?|conjunto|cj\.?|box|galpao|kitnet|kit)(?![a-z])\s{0,3}(?:n(?:o|º|°|\.|umero)?\.?\s{0,3})?(?:\d{1,4}[a-z]?|[a-z])(?![a-z0-9])/;
const COMPLEMENTO_SOZINHO = /^\s{0,3}[,;-]?\s{0,3}(?:fundos|frente|terreo)(?![a-z])/;
// "Rua das Flores 120 casa": "casa" no singular depois de número que não é 1 também é complemento (contagem seria "casas").
const COMPLEMENTO_NO_SINGULAR = /^\s{0,3}[,;-]?\s{0,3}(?:casa|sala|loja|bloco|lote|galpao|box)(?![a-z])/;

/** O complemento que vem logo depois do número (ou null): o trecho, para marcar junto. */
function complementoDepois(depois, numero) {
  const m = COMPLEMENTO_COM_NUMERO.exec(depois) || COMPLEMENTO_SOZINHO.exec(depois)
    || (Number(numero) !== 1 ? COMPLEMENTO_NO_SINGULAR.exec(depois) : null);
  return m ? m[0] : null;
}
// "rua das palmeiras, cinquenta e cinco", "rua das palmeiras número cinquenta e cinco": o número da casa por extenso,
// só depois de vírgula ou de "número" (sem isso, "na rua tem dois..." seria endereço).
const NUMERO_DA_CASA_POR_EXTENSO = `${POR_EXTENSO_SEM_ARTIGO}\\b(?:\\s{1,3}e\\s{1,3}${POR_EXTENSO}\\b){0,3}`;
const LOGRADOURO_POR_EXTENSO = new RegExp(`\\b${TIPO_DE_RUA}\\s{1,3}([^\\n,;:!?]{1,40}?)(?:,\\s{0,3}|\\s{1,3}(?:numero|nro\\.?|n[º°.])\\s{0,3}:?\\s{0,3})(${NUMERO_DA_CASA_POR_EXTENSO})`, 'g');
const NUMERO_DA_CASA = /(?:\bnumero|\bnro\.?|\bn[º°])\s{0,3}:?\s{0,3}(\d{1,5})\b/g;
const CEP = /\bcep\s{0,3}:?\s{0,3}\d{2}\.?\d{3}-?\d{3}\b|\b\d{5}-\d{3}\b/g;
// Também abreviado: "cond jardim bl 3 ap 21", "cond. das flores qd 2 lt 5".
const CONDOMINIO = /\b(?:condominio|cond)\b\.?[^.\n]{0,40}?\b(?:bloco|bl\.?|torre|apto\.?|apartamento|ap\b\.?|casa|lote|lt\b\.?|quadra|qd\b\.?)\s{0,3}[a-z]?\d{1,4}\b/g;
const BLOCO_E_APTO = /\b(?:bloco|bl\.?|torre)\s{0,3}[a-z0-9]{1,3}\b[,\s-]{0,5}(?:apto|apartamento|ap)\b\.?\s{0,3}\d{1,4}\b/g;
const APTO = /\b(?:apto\.?|apartamento|ap\.)\s{0,3}(\d{1,4})\b/g;
const QUADRA_E_LOTE = /\b(?:quadra|qd\.?)\s{0,3}[a-z]?\d{1,4}\b[,\s-]{0,5}(?:lote|lt\.?)\s{0,3}\d{1,4}\b|\b(?:lote|lt\.?)\s{0,3}\d{1,4}\b[,\s-]{0,5}(?:quadra|qd\.?)\s{0,3}[a-z]?\d{1,4}\b/g;
// "lixa número 120", "prego nº 18", "massa corrida nº 2", "dica número 3": número de ferramenta, material ou lista, não
// de casa. A palavra pode estar até duas palavras antes do número, desde que no meio não haja lugar ("foto da casa nº 3"
// continua endereço).
const ANTES_DE_NUMERO_QUE_NAO_E_CASA = /\b(?:lixa|prego|pregos|broca|fio|cabo|disco|tela|ferro|vergalhao|bitola|chave|parafuso|rolo|pincel|tamanho|calcado|sapato|bota|bucha|mangueira|cano|camisa|luva|serra|lamina|ponteira|talhadeira|espatula|desempenadeira|massa|areia|brita|pedra|tinta|telha|tijolo|bloco|arame|dica|item|passo|etapa|foto|modelo|opcao|corrida)s?\b((?:\s+\S+){0,2})\s*$/;
const LUGAR_NO_MEIO = /\b(?:casa|rua|avenida|av|travessa|alameda|estrada|rodovia|apto|apartamento|ap|condominio|cond|lote|quadra|predio|numero|n)\b/;
const naoECasa = (antes) => {
  const m = ANTES_DE_NUMERO_QUE_NAO_E_CASA.exec(antes);
  return Boolean(m) && !LUGAR_NO_MEIO.test(m[1] || '');
};

function acharEndereco(dob) {
  const saida = [];
  const marcar = (inicio, fim) => saida.push({ ...noOriginal(dob, inicio, fim), motivo: 'endereco' });
  // Número de casa seguido de medida ("rua de 8 metros", "número 3 dias") não conta; seguido de complemento, conta.
  const marcarNumero = (m) => {
    const fim = m.index + m[0].length;
    const depois = dob.d.slice(fim, fim + 30);
    const complemento = complementoDepois(depois, m[m.length - 1]);
    if (!complemento && seguidoDeMedida(depois)) return;
    marcar(m.index, fim + (complemento ? complemento.length : 0));
  };
  for (const re of [LOGRADOURO, LOGRADOURO_POR_EXTENSO]) {
    for (const m of todas(re, dob.d)) marcarNumero(m);
  }
  for (const m of todas(NUMERO_DA_CASA, dob.d)) {
    if (naoECasa(dob.d.slice(Math.max(0, m.index - 40), m.index))) continue;
    marcarNumero(m);
  }
  for (const re of [CEP, CONDOMINIO, BLOCO_E_APTO, QUADRA_E_LOTE]) {
    for (const m of todas(re, dob.d)) marcar(m.index, m.index + m[0].length);
  }
  for (const m of todas(APTO, dob.d)) marcarNumero(m);
  return saida;
}

/**
 * O texto tem endereço? Rua, avenida, travessa (e afins) com número (em algarismos, ou por extenso depois de vírgula
 * ou de "número"), com o complemento logo depois ("casa 3", "fundos"); "número 123" ou "nº 123" de casa; CEP;
 * condomínio com bloco ou apartamento; quadra e lote. "Rua de 8 metros", "na rua em 3 dias" e "lixa número 120" não
 * contam.
 */
export function temEndereco(texto) {
  return acharEndereco(dobrar(texto)).length > 0;
}

// ───────────────────────── placa ─────────────────────────

// Os dois padrões: ABC1234 (antigo) e ABC1D23 (Mercosul), com ou sem traço.
const PLACA_JUNTA = /(?<![\p{L}\p{N}])[a-z]{3}-?\d[a-z0-9]\d{2}(?![\p{L}\p{N}])/gu;
// Com ponto no meio ("abc.1234", "ABC·1234"), nos dois padrões; com espaço, só o Mercosul (letra no meio dos
// algarismos: "abc 1d23"), porque "com 1500" e "uns 2000" são frases comuns.
const PLACA_SEPARADA = /(?<![\p{L}\p{N}])[a-z]{3}[.·]\d[a-z0-9]\d{2}(?![\p{L}\p{N}])|(?<![\p{L}\p{N}])[a-z]{3}[\s.·-]{1,2}\d[a-z]\d{2}(?![\p{L}\p{N}])/gu;
// Com espaço no meio, só em letra grande ("ABC 1234", "A B C 1 2 3 4") ou logo depois da palavra "placa".
const PLACA_COM_ESPACO_GRANDE = /(?<![\p{L}\p{N}])(?:[A-Z]{3} \d[A-Z0-9]\d{2}|[A-Z] [A-Z] [A-Z] \d [A-Z0-9] \d \d)(?![\p{L}\p{N}])/gu;
const PLACA_DEPOIS_DA_PALAVRA = /\bplaca\b(?:\s{1,3}(?:do|da|de)\s{1,3}[a-z]{1,20})?\s{0,3}:?\s{0,3}([a-z]{3})\s{1,3}(\d[a-z0-9]\d{2})\b/g;
// O padrão antigo com espaço e em letra pequena ("carro abc 1234 parado"): só com uma palavra de veículo por perto
// (até PERTO_DO_VEICULO letras antes ou depois). Sozinho, "abc 1234" é quase sempre frase comum ("com 1500", "uns 2000").
const PLACA_COM_ESPACO = /(?<![\p{L}\p{N}])([a-z]{3})[\s.·-]{1,2}(\d{4})(?![\p{L}\p{N}])/gu;
const VEICULO = /(?<![a-z])(?:carros?|motos?|motocicletas?|caminh(?:ao|oes)|caminhonetes?|picapes?|vans?|kombis?|onibus|veiculos?|automove(?:l|is)|utilitarios?|carretas?|cacambas?|furg(?:ao|oes)|peruas?|tratores?|viaturas?|placas?)(?![a-z])/;
const PERTO_DO_VEICULO = 40;
// Palavras de três letras que vêm antes de número em frase comum ("o carro com 1500 km", "carro ano 2015").
const PALAVRAS_ANTES_DE_NUMERO = new Set(['com', 'por', 'uns', 'das', 'dos', 'nas', 'nos', 'aos', 'ano', 'mes', 'dia', 'ate',
  'tem', 'sem', 'que', 'faz', 'fez', 'foi', 'era', 'sao', 'vai', 'uma', 'ele', 'ela', 'seu', 'sua', 'meu', 'mil', 'deu',
  'dei', 'dou', 'dar', 'ver', 'mas', 'nem', 'pra', 'pro', 'num', 'ter', 'ser', 'sou', 'via', 'tal', 'fiz', 'vou', 'sai',
  'cor']);

// Letra por letra, com qualquer separador: "A-B-C-1-D-2-3", "a.b.c.1.2.3.4", "A B C 1 D 2 3" (em letra pequena também).
const SEP_DA_PLACA = '[\\s.·_/-]{1,3}';
const PLACA_LETRA_POR_LETRA = new RegExp(`(?<![\\p{L}\\p{N}])[a-z]${SEP_DA_PLACA}[a-z]${SEP_DA_PLACA}[a-z][\\s.·_/-]{0,3}\\d${SEP_DA_PLACA}[a-z0-9]${SEP_DA_PLACA}\\d${SEP_DA_PLACA}\\d(?![\\p{L}\\p{N}])`, 'gu');
// Depois da palavra "placa": os pedaços (letras, algarismos e algarismo por extenso, "abc um d dois tres") juntos dão
// uma placa nos dois padrões. "placa de gesso", "placa cimentícia de 12 mm" não dão.
const DEPOIS_DA_PLACA = /\bplacas?\b(?:\s{1,3}(?:do|da|de)\s{1,3}(?:carro|moto|caminhao|caminhonete|van|kombi|veiculo|picape|caminhonete|carreta|cacamba)\b)?\s{0,3}(?:e|eh|é)?\s{0,3}:?\s{0,3}/g;
const ALGARISMO_POR_EXTENSO = new Map([['zero', '0'], ['um', '1'], ['uma', '1'], ['dois', '2'], ['duas', '2'], ['tres', '3'],
  ['quatro', '4'], ['cinco', '5'], ['seis', '6'], ['meia', '6'], ['sete', '7'], ['oito', '8'], ['nove', '9']]);
const PADRAO_DA_PLACA = /^[a-z]{3}\d[a-z0-9]\d{2}$/;

/** Junta os pedaços que vêm logo depois de "placa" e diz até onde vai a placa, se der uma (ou -1). */
function placaJuntandoPedacos(dob, desde) {
  const fichas = [...dob.d.slice(desde, desde + 80).matchAll(/[a-z]+|\d+/g)];
  let junto = '';
  let ate = desde;
  let ultimoFim = 0;
  for (const f of fichas) {
    if (f.index - ultimoFim > 3 || (ultimoFim > 0 && /[^\s.·_/:-]/.test(dob.d.slice(desde + ultimoFim, desde + f.index)))) break;
    const pedaco = ALGARISMO_POR_EXTENSO.get(f[0]) || f[0];
    junto += pedaco;
    ultimoFim = f.index + f[0].length;
    ate = desde + ultimoFim;
    if (junto.length >= 7) break;
  }
  return junto.length === 7 && PADRAO_DA_PLACA.test(junto) ? ate : -1;
}

function acharPlaca(dob) {
  const saida = [];
  for (const m of todas(PLACA_LETRA_POR_LETRA, dob.d)) saida.push({ ...noOriginal(dob, m.index, m.index + m[0].length), motivo: 'placa' });
  for (const m of todas(DEPOIS_DA_PLACA, dob.d)) {
    const desde = m.index + m[0].length;
    const fim = placaJuntandoPedacos(dob, desde);
    if (fim > desde) saida.push({ ...noOriginal(dob, desde, fim), motivo: 'placa' });
  }
  for (const re of [PLACA_JUNTA, PLACA_SEPARADA]) {
    for (const m of todas(re, dob.d)) saida.push({ ...noOriginal(dob, m.index, m.index + m[0].length), motivo: 'placa' });
  }
  for (const m of todas(PLACA_COM_ESPACO_GRANDE, dob.t)) saida.push({ inicio: m.index, fim: m.index + m[0].length, motivo: 'placa' });
  for (const m of todas(PLACA_DEPOIS_DA_PALAVRA, dob.d)) {
    const inicio = m.index + m[0].search(new RegExp(`${m[1]}\\s+${m[2]}$`));
    saida.push({ ...noOriginal(dob, inicio, m.index + m[0].length), motivo: 'placa' });
  }
  for (const m of todas(PLACA_COM_ESPACO, dob.d)) {
    if (PALAVRAS_ANTES_DE_NUMERO.has(m[1])) continue;
    const fim = m.index + m[0].length;
    if (MEDIDA_DEPOIS.test(dob.d.slice(fim))) continue;
    const perto = dob.d.slice(Math.max(0, m.index - PERTO_DO_VEICULO), m.index) + ' ' + dob.d.slice(fim, fim + PERTO_DO_VEICULO);
    if (VEICULO.test(perto)) saida.push({ ...noOriginal(dob, m.index, fim), motivo: 'placa' });
  }
  return saida;
}

/** O texto tem placa de carro ou moto, nos dois padrões (ABC-1234 e ABC1D23)? */
export function temPlaca(texto) {
  return acharPlaca(dobrar(texto)).length > 0;
}

// ───────────────────────── valor em dinheiro ─────────────────────────

const MOEDA = new RegExp(`(?<![a-z])(?:r|us)\\s?\\$(?:\\s{0,3}${NUMERO}(?:\\s{0,3}(?:mil|k)\\b)?)?|(?<![a-z\\d])\\$\\s?${ALGARISMOS}`, 'g');
const DINHEIRO = '(?:reais|real|centavos?|merreis)';
const DINHEIRO_DE_GIRIA = '(?:contos?|pilas?|mangos?|paus?(?!\\s+de\\b))';
const NUMERO_COM_DINHEIRO = new RegExp(`(?<![\\w])(?:(?:(?:${NUMERO}\\s{0,3})?mil(?:\\s{1,3}e\\s{1,3}${NUMERO})?|${NUMERO})\\s{0,3}(?:de\\s{1,3})?${DINHEIRO}|${NUMERO_SEM_ARTIGO}\\s{0,3}(?:mil\\s{1,3})?${DINHEIRO_DE_GIRIA})(?![a-z])`, 'g');
const EM_MIL_PEDACO = `(?:${ALGARISMOS}|${POR_EXTENSO}\\b)`;
const EM_MIL = new RegExp(`(?<![\\w])(?:${ALGARISMOS}|${POR_EXTENSO})\\s{0,3}(?:mil|milhao|milhoes)\\b(?:\\s{1,3}e\\s{1,3}${EM_MIL_PEDACO}){0,6}|\\bmil\\s{1,3}e\\s{1,3}${EM_MIL_PEDACO}(?:\\s{1,3}e\\s{1,3}${EM_MIL_PEDACO}){0,6}`, 'g');
const EM_K = /(?<![\w])\d{1,9}(?:[.,]\d{1,3})?\s?k(?![a-z0-9])/g;
const UNIDADE_DE_PRECO = '(?:m2|m²|m3|m³|metro quadrado|metro cubico|metro linear|metro|diaria|saco|hora|milheiro|ponto|empreitada|servico|visita)';
// Depois do número, também "por dia" ("150 por dia", "150 ao dia"); antes do número, "dia" não ("o dia 15 de março").
const UNIDADE_DE_PRECO_DEPOIS = `(?:${UNIDADE_DE_PRECO}|dia)`;
const POR_UNIDADE = new RegExp(`(?<![\\w])${ALGARISMOS}\\s{0,3}(?:\\/|\\bo\\b|\\ba\\b|\\bao\\b|\\bpor\\b|\\bcada\\b)\\s{0,3}${UNIDADE_DE_PRECO_DEPOIS}(?![a-z0-9])`, 'g');
const UNIDADE_ANTES = new RegExp(`\\b(?:o\\s+|a\\s+)?${UNIDADE_DE_PRECO}\\s{1,3}(?:(?:a|por|de|e|sai|sai a|sai por|fica|fica em|custa|ta|esta|era|foi|ficou)\\s{1,3})(?:uns\\s+|umas\\s+|so\\s+|apenas\\s+)?(\\d[\\d.,]{0,24})`, 'g');
const PALAVRA_DE_PRECO = /\b(?:valor|valores|preco|precos|orcamento|orcado|custa|custam|custou|custo|cobro|cobra|cobram|cobrei|cobrou|cobrar|cobrando|paguei|pagou|pago|pagar|pagam|pagando|recebi|recebo|ganhei|ganho|fechei|fechamos|fechado|sai|saiu|saem|sai por|saiu por|fica em|ficou em|fica por|ficou por|investimento|gastei|gasto|gastou|levei|faco por|fiz por|faz por|feito por|vendo|vendi|vende|cobranca|taxa|sinal|pix)\b/g;
// "300 no pix", "500 via pix": o número antes do pix.
const NUMERO_E_PIX = new RegExp(`(?<![\\w])${ALGARISMOS}\\s{0,3}(?:(?:no|pelo|via|de|em|por)\\s{1,3})?pix\\b`, 'g');
const DECIMAL_DE_DINHEIRO = /(?<![\d.,])\d{1,3}(?:\.\d{3}){0,5},\d{2}(?![\d,])/g;
const DA_COM_ACENTO = /(?<![\p{L}\p{N}])(?:dá|dão|daria|dariam)(?![\p{L}\p{N}])/gu;
// Número logo depois da palavra de preço: algarismos, por extenso ou "um e meio" (mil e quinhentos, na fala).
const NUMERO_DEPOIS = new RegExp(`(?<![\\w])(${ALGARISMOS}|(?:um|uma|dois|duas|tres)\\s{1,3}e\\s{1,3}mei[oa]\\b|${POR_EXTENSO_SEM_ARTIGO}\\b)`);

function numeroDepois(dob, desde, ate = 25) {
  const trecho = dob.d.slice(desde, desde + 40).split(/[;!?\n]|\.(?!\d)/)[0];
  const n = NUMERO_DEPOIS.exec(trecho);
  if (!n || n.index > ate) return null;
  const fim = desde + n.index + n[0].length;
  return { inicio: desde + n.index, fim };
}

function acharValor(dob) {
  const saida = [];
  const marcar = (inicio, fim) => saida.push({ ...noOriginal(dob, inicio, fim), motivo: 'valor' });
  for (const re of [MOEDA, NUMERO_COM_DINHEIRO, EM_K, POR_UNIDADE, NUMERO_E_PIX]) {
    for (const m of todas(re, dob.d)) marcar(m.index, m.index + m[0].trimEnd().length);
  }
  for (const m of todas(EM_MIL, dob.d)) {
    const fim = m.index + m[0].length;
    if (seguidoDeMedida(dob.d.slice(fim, fim + 30))) continue;
    marcar(m.index, fim);
  }
  for (const m of todas(UNIDADE_ANTES, dob.d)) {
    const fim = m.index + m[0].length;
    if (seguidoDeMedida(dob.d.slice(fim, fim + 30))) continue;
    marcar(m.index, fim);
  }
  for (const m of todas(DECIMAL_DE_DINHEIRO, dob.d)) {
    const fim = m.index + m[0].length;
    const valor = Number(m[0].replace(/\./g, '').replace(',', '.'));
    if (valor < 10 || seguidoDeMedida(dob.d.slice(fim, fim + 30))) continue;
    marcar(m.index, fim);
  }
  for (const m of todas(PALAVRA_DE_PRECO, dob.d)) {
    const n = numeroDepois(dob, m.index + m[0].length);
    if (!n || seguidoDeMedida(dob.d.slice(n.fim, n.fim + 30))) continue;
    // "fechei 2 obras", "levei 3 dias": medida logo depois do número; "sai às 7": hora.
    if (/^\s*(?:h\b|:\d)/.test(dob.d.slice(n.fim, n.fim + 4)) || /\b(?:as|às)\s*$/.test(dob.d.slice(m.index, n.inicio))) continue;
    marcar(m.index, n.fim);
  }
  // "Dá uns 300 no total": o "dá" com acento (sem acento, "da" é só a preposição).
  for (const m of todas(DA_COM_ACENTO, dob.t.toLowerCase())) {
    const desde = dob.origem.indexOf(m.index + m[0].length);
    if (desde < 0) continue;
    const n = numeroDepois(dob, desde, 12);
    if (!n || seguidoDeMedida(dob.d.slice(n.fim, n.fim + 30))) continue;
    saida.push({ inicio: m.index, fim: noOriginal(dob, n.inicio, n.fim).fim, motivo: 'valor' });
  }
  return saida;
}

/**
 * O texto põe valor em dinheiro? R$ (e US$, também "R＄"), número com "reais", "conto", "pila", "pau"; "3 mil" sem
 * medida depois; "2k"; preço por unidade ("40 o metro", "150 a diária", "150 por dia", "35/m²", "a diária é 150");
 * "350,00"; palavra de preço com número perto ("cobro 300", "paguei 2000", "sai por 500", "cobro um e meio", "pix
 * 300"); "300 no pix". Medida, tempo e contagem não contam ("laje de 12 cm", "3 dias de obra", "3 mil tijolos",
 * "cobro por metro quadrado", "levei 2 semanas", "3 vezes por dia").
 */
export function temValor(texto) {
  return acharValor(dobrar(texto)).length > 0;
}

// ───────────────────────── tudo junto ─────────────────────────

const PRIORIDADE = { documento: 0, contato: 1, endereco: 2, placa: 3, valor: 4 };

/**
 * Os trechos que não podem ir, para a tela marcar em amarelo (e o servidor recusar com 422).
 * Texto público (publicação, comentário, perfil, legenda, meme, apelido): contato (telefone em números, por extenso ou
 * separado; e-mail junto, com espaço ou por extenso; link, "@"), documento, endereço, placa e valor. Conversa: só
 * telefone, e-mail e documento (link e "@" passam e o servidor avisa quem recebe; valor se combina ali mesmo; endereço
 * e placa também passam). Lê só as primeiras LIMITE_DO_FILTRO unidades do texto.
 * @param {unknown} texto
 * @param {{onde?: string}} [o] um de ONDES (sem `onde` ou com outro valor: texto público)
 * @returns {{trecho: string, inicio: number, fim: number, motivo: string}[]} em ordem, sem trecho sobreposto
 */
export function avisos(texto, { onde } = {}) {
  if (typeof texto !== 'string' || !texto.trim()) return [];
  const dob = dobrar(texto);
  const conversa = onde === 'conversa';
  const achados = [...acharContatoEmNumeros(dob), ...acharSequencias(dob), ...acharTelefoneEspalhado(dob), ...acharEmail(dob)];
  achados.push(...contatoDaRede(dob, achados));
  if (!conversa) achados.push(...acharLinkOuArroba(dob), ...acharEndereco(dob), ...acharPlaca(dob), ...acharValor(dob));
  const validos = achados.filter((a) => a.fim > a.inicio);
  validos.sort((a, b) => a.inicio - b.inicio || (b.fim - b.inicio) - (a.fim - a.inicio) || PRIORIDADE[a.motivo] - PRIORIDADE[b.motivo]);
  const juntos = [];
  for (const a of validos) {
    const ultimo = juntos[juntos.length - 1];
    if (ultimo && a.inicio < ultimo.fim) {
      // Mesmo motivo encostado ("cobro 300" e "300 a diária"): vira um trecho só. Motivo diferente: fica o primeiro.
      if (a.motivo === ultimo.motivo) ultimo.fim = Math.max(ultimo.fim, a.fim);
      continue;
    }
    juntos.push({ inicio: a.inicio, fim: a.fim, motivo: a.motivo });
  }
  return juntos.map((a) => ({ trecho: texto.slice(a.inicio, a.fim), inicio: a.inicio, fim: a.fim, motivo: a.motivo }));
}

/**
 * Só a pergunta: o texto pode ir como está? Texto maior que LIMITE_DO_FILTRO não pode (o filtro não o lê inteiro, e
 * nenhum campo do espaço é tão grande).
 */
export function podeIr(texto, o = {}) {
  if (typeof texto === 'string' && texto.length > LIMITE_DO_FILTRO) return false;
  return avisos(texto, o).length === 0;
}

/** O código de erro do servidor para o primeiro trecho marcado (texto-com-contato ou texto-com-valor), ou null. */
export function codigoDoErro(lista) {
  if (!Array.isArray(lista) || !lista.length) return null;
  return lista.some((a) => a.motivo !== 'valor') ? 'texto-com-contato' : 'texto-com-valor';
}
