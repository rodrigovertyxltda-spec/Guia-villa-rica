// Assistente de dúvidas: o PEDIDO que vai para a IA, em funções puras (sem tela, sem rede, sem relógio; roda no Node).
// O app e o servidor montam o pedido com as MESMAS funções (docs do servidor, §2.8: "o app manda só a pergunta e ids;
// o servidor monta o contexto"; "texto do app nunca vira instrução").
//
// - filtrarDuvida(texto, pessoas, { banco }): a dúvida sem dado de pessoa. Usa duvidaParaIA de js/nucleo/ajuda.js
//   (CPF, CNPJ, telefone, e-mail, Pix, valor pago, senha, nome das pessoas da obra, endereço em maiúscula ou minúscula
//   e nome de fora com maiúscula) e tira, por cima, o nome que vem logo depois de "meu nome é", "me chamo", "sou o/a",
//   "aqui é o/a" e de quem é a pessoa ("meu padrasto", "o pedreiro", "dona", "seu"), EM MAIÚSCULA OU MINÚSCULA (no
//   celular e na voz muita gente escreve tudo em minúscula). Para na primeira palavra comum ou de obra.
// - pedidoDaDuvida({ assunto, pergunta, anteriores, contexto, funcoes }): o pedido ESTRUTURADO, só com ids e a
//   pergunta já filtrada: { assunto, pergunta, anteriores, contexto, destinos }. É o que vai ao servidor
//   (POST /v1/ia/duvida, pedido para a junção).
// - textoDoPedido(pedido, { assunto, nomes, modelos, pessoas, banco }): o texto para a IA, montado a partir do pedido
//   (o servidor usa esta função com o assunto de dados/ajuda.json e os nomes do índice de funções; o app usa a mesma,
//   quando pergunta ao Claude direto). A pergunta passa de novo pelo filtro.
// - textoParaDuvida, linhasDoContexto, funcoesParaIA, contextoDaDuvida: as peças (exportadas para os testes).

import { COMANDOS } from '../comandos.js';
import { duvidaParaIA, vocabularioDoApp, prepararBanco } from './ajuda.js';
import { REMOVIDO } from './ia-validar.js';
import { regrasParaAIA, FORMATO_DA_RESPOSTA, DESTINOS_SO_DO_APP } from './assistente-validar.js';

/** Tamanho máximo da dúvida (o campo da tela tem o mesmo limite). */
export const DUVIDA_MAXIMA = 500;
/** Funções da lista fechada do "Ir para lá" que vão para a IA. */
export const FUNCOES_MAXIMAS = 60;
/** Perguntas anteriores do mesmo assunto que vão junto (só as perguntas, filtradas), para a IA entender "e a parede?". */
export const PERGUNTAS_ANTERIORES = 2;
/** Quantas palavras de nome saem depois de "meu nome é", "meu padrasto"... (fora as ligações "de", "da", "dos"). */
export const PALAVRAS_DE_NOME = 3;

const CHAVE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const CHAVE_DE_ITEM = /^[a-z0-9-]{1,40}$/;
const CAMPO = /^[a-zA-Z]{1,40}$/;
const PADRAO = /^[a-z]{1,20}$/;

const objeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function semAcento(t) {
  return String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function emLinhaSo(texto, maximo = 600) {
  return String(texto ?? '').replace(/<\/?dado>/gi, ' ').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

// ───────────────────────── a dúvida sem nome de pessoa ─────────────────────────

// Depois destas falas vem um nome: "meu nome é carla souza", "me chamo ana", "sou a Bia", "aqui é o Zé".
const APRESENTACAO = [
  'meu nome é', 'meu nome e', 'meu nome eh', 'o nome é', 'o nome e', 'nome dele é', 'nome dela é', 'nome dele e', 'nome dela e',
  'me chamo', 'eu me chamo', 'se chama', 'chamado', 'chamada', 'sou o', 'sou a', 'aqui é o', 'aqui é a', 'aqui e o', 'aqui e a',
  'quem fala é o', 'quem fala é a', 'quem fala e o', 'quem fala e a', 'quem fala é', 'quem fala e', 'fala o', 'fala a',
];
// Quem é a pessoa: "meu padrasto joaquim", "o pedreiro Beltrano", "a vizinha sicrana", "seu Zé", "dona Maria".
const QUEM = [
  'padrasto', 'madrasta', 'pai', 'mãe', 'mae', 'marido', 'esposa', 'esposo', 'mulher', 'filho', 'filha', 'enteado', 'enteada',
  'irmão', 'irmao', 'irmã', 'irma', 'tio', 'tia', 'avô', 'avó', 'avo', 'vô', 'vó', 'sogro', 'sogra', 'cunhado', 'cunhada',
  'genro', 'nora', 'primo', 'prima', 'neto', 'neta', 'sobrinho', 'sobrinha', 'namorado', 'namorada', 'noivo', 'noiva',
  'compadre', 'comadre', 'padrinho', 'madrinha', 'vizinho', 'vizinha', 'amigo', 'amiga', 'colega', 'chefe',
  'pedreiro', 'servente', 'ajudante', 'mestre de obras', 'mestre', 'encarregado', 'engenheiro', 'engenheira', 'arquiteto',
  'arquiteta', 'agrônomo', 'agrônoma', 'agronomo', 'agronoma', 'eletricista', 'encanador', 'bombeiro', 'pintor', 'pintora', 'carpinteiro', 'marceneiro', 'serralheiro',
  'gesseiro', 'azulejista', 'empreiteiro', 'construtor', 'dono', 'dona', 'patrão', 'patroa', 'senhor', 'senhora', 'seu',
  'sr.', 'sra.', 'dr.', 'dra.', 'tal de',
];
const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
const GATILHO = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${[...APRESENTACAO, ...QUEM].sort((a, b) => b.length - a.length).map(escapar).join('|')})(?![\\p{L}\\p{N}])`,
  'giu',
);
const PALAVRA = /[ \t]+([\p{L}\p{M}][\p{L}\p{M}'’-]*)/uy;
const REMOVIDO_AQUI = /[ \t]+\[removido\]/uy;
const LIGACAO = new Set(['de', 'da', 'do', 'das', 'dos']);

// Palavras que não são nome: as de ligação da frase, pronomes, os verbos de quem conta a dúvida, o que vem depois de
// "seu"/"sua" ("seu terreno") e os dados que a pessoa cita. A lista é para parar ANTES delas; nome nenhum depende dela.
const NAO_E_NOME = new Set(semAcento(`
  a o as os um uma uns umas e ou mas nem que se de da do das dos em no na nos nas num numa ao aos com sem por pra pro
  pras pros para ate sobre entre contra desde perto longe junto
  eu tu ele ela eles elas voce voces vc vcs gente nos me mim te ti lhe lhes comigo dele dela deles delas
  meu minha meus minhas seu sua seus suas nosso nossa nossos nossas teu tua este esta esse essa isso isto aquele aquela
  aquilo aqui ali la ai ca agora hoje ontem amanha depois antes logo ja so sempre nunca ainda tambem tb tbm mais menos
  muito muita muitos muitas pouco pouca bem mal sim nao ne q pq porque pois entao assim tipo mesmo mesma todo toda todos
  todas tudo nada algo alguem ninguem cada outro outra outros outras qual quais quem como quando onde quanto quanta
  quantos quantas oi ola bom boa bons boas dia tarde noite obrigado obrigada favor ok blz beleza certo
  novo nova velho velha antigo antiga grande pequeno pequena maior menor primeiro primeira ultimo ultima proprio propria
  responsavel sozinho sozinha tal
  e eh era foi sera seria sao estou esta estava estao ta tava to tou fica ficou ficar tem tenho tinha temos tiveram teve
  ter vai vou vamos vao ia iam ir vem veio vir pode posso podia poderia podemos quer quero queria queriam quis querem
  querendo gostaria gosta gostou preciso precisa precisamos precisava sei sabe sabia saber acha acho achou pensa pensou
  pensando disse diz dizer dizendo falou fala falar falando contou conta perguntou pergunta pediu pede pedir mandou manda
  fez faz faco fazer fazendo fizeram mede medir medi mediu medindo calcula calcular calculou coloca colocar colocou
  bota botar botou poe por usar usa usou ver ve viu olha olhou entende entendeu entender explica explicar explicou
  comecou comeca comecar termina terminou acabou acaba chega chegou trabalha trabalhou ajuda ajudou mora morou deixa
  deixou pega pegou compra comprou vende vendeu monta montou levanta levantou constroi construiu construir reboca rebocou
  assenta assentou pinta pintou quebra quebrou cobra cobrou cobrar assina assinou instala instalou deu bateu perdeu
  recebeu escreveu esqueceu conhece conheceu
  nome sobrenome telefone celular zap whatsapp email endereco cpf cnpj pix senha numero
  casa obra terreno lote area lazer muro parede piso laje telhado quarto sala banheiro cozinha garagem varanda calcada
  piscina churrasqueira gourmet medida medidas metro metros conta app calculadora projeto planta reforma
  telha telhas bloco blocos tijolo tijolos cimento areia brita azulejo porcelanato ceramica tinta cano canos fio fios viga
  vigas pilar pilares janela janelas porta portas portao grade reboco contrapiso massa argamassa ferro madeira forro
  gesso vidro deck jardim ducha grama quintal calcada fundacao sapata estaca rodape pastilha ralo torneira pia
`).split(/\s+/).filter(Boolean));
// Sobrenomes que também são palavras do banco ("dias", "campos", "graça"): continuam sendo nome depois de um nome.
const SOBRENOMES_QUE_SAO_PALAVRAS = new Set(semAcento(`
  dias campos graca rosa clara branca luz flor prado neves reis paz vitoria gloria cruz leite pinto rios matos fontes
  franco leal mar sol serra vale rocha pedra monte bastos ramos sales salles barros pires lago porto pereira oliveira
  moreira lima costa
`).split(/\s+/).filter(Boolean));
const QUEM_SEM_ACENTO = new Set(QUEM.map((q) => semAcento(q)));

let vocabularioDasFuncoes = null;
const vocabularios = new WeakMap(); // banco → palavras do app (dados/ajuda.json e funções)

function palavrasDoApp(banco) {
  if (!vocabularioDasFuncoes) {
    vocabularioDasFuncoes = new Set();
    for (const c of COMANDOS) {
      for (const t of [c.nome, ...(Array.isArray(c.sinonimos) ? c.sinonimos : [])]) {
        for (const p of semAcento(t).match(/[a-z0-9]+/g) || []) vocabularioDasFuncoes.add(p);
      }
    }
    // "ze" vem do nome do assistente (Seu Zé), mas é também nome de gente: não conta como palavra do app.
    vocabularioDasFuncoes.delete('ze');
  }
  if (!objeto(banco)) return vocabularioDasFuncoes;
  if (!vocabularios.has(banco)) {
    let v = null;
    try {
      v = new Set([...vocabularioDasFuncoes, ...vocabularioDoApp(banco)]);
      v.delete('ze');
    } catch {
      v = vocabularioDasFuncoes;
    }
    vocabularios.set(banco, v);
  }
  return vocabularios.get(banco);
}

/**
 * A palavra é comum ou de obra (não é nome)? Verbo no passado ("mediu", "falou") também não é nome. Depois de um nome,
 * palavra com maiúscula que não é de ligação nem verbo continua sendo nome ("Carla Exemplo", "Joaquim Campos"), mesmo
 * que o app também use a palavra.
 */
function naoENome(palavra, doApp, depoisDeNome) {
  const p = semAcento(palavra).replace(/['’-].*$/, '');
  if (p.length <= 1) return true;
  if (depoisDeNome && SOBRENOMES_QUE_SAO_PALAVRAS.has(p)) return false;
  if (NAO_E_NOME.has(p) || QUEM_SEM_ACENTO.has(p)) return true;
  if (/(?:ou|iu|aram|eram|iram)$/.test(p) && p.length >= 4) return true;
  if (depoisDeNome && /^\p{Lu}/u.test(palavra)) return false;
  return doApp.has(p);
}

/**
 * Até onde vai o nome que começa em `inicio` (logo depois de uma fala de apresentação ou de quem é a pessoa): até
 * PALAVRAS_DE_NOME palavras, com as ligações do meio ("maria da silva"), sem olhar maiúscula; para na primeira palavra
 * comum ou de obra, em pontuação ou em número. Devolve `inicio` quando não há nome.
 */
function fimDoNome(t, inicio, doApp) {
  let pos = inicio;
  let fim = inicio;
  let nomes = 0;
  while (nomes < PALAVRAS_DE_NOME) {
    // O pedaço que já saiu ("meu nome é [removido] maria [removido]") conta como palavra do nome e o nome segue.
    REMOVIDO_AQUI.lastIndex = pos;
    if (REMOVIDO_AQUI.exec(t)) {
      pos = REMOVIDO_AQUI.lastIndex;
      fim = pos;
      nomes += 1;
      continue;
    }
    PALAVRA.lastIndex = pos;
    const m = PALAVRA.exec(t);
    if (!m) break;
    // "ana@exemplo.com", "ana.souza": é e-mail ou site, e quem tira é o filtro de e-mail (sem partir o endereço)
    if (/^[@.]\S/u.test(t.slice(PALAVRA.lastIndex))) break;
    const palavra = m[1];
    if (LIGACAO.has(semAcento(palavra))) {
      if (!nomes) break;
      const depois = PALAVRA.exec(t); // a palavra depois da ligação (lastIndex já está no fim dela)
      if (!depois || LIGACAO.has(semAcento(depois[1])) || naoENome(depois[1], doApp, true)) break;
      pos = PALAVRA.lastIndex;
      fim = pos;
      nomes += 1;
      continue;
    }
    if (naoENome(palavra, doApp, nomes > 0)) break;
    pos = PALAVRA.lastIndex;
    fim = pos;
    nomes += 1;
  }
  return fim;
}

function tirarNomesDepoisDeQuem(t, doApp) {
  let saida = '';
  let desde = 0;
  for (const m of t.matchAll(GATILHO)) {
    if (m.index < desde) continue;
    const inicio = m.index + m[0].length;
    const fim = fimDoNome(t, inicio, doApp);
    if (fim === inicio) continue;
    saida += `${t.slice(desde, inicio)} ${REMOVIDO}`;
    desde = fim;
  }
  return saida + t.slice(desde);
}

// O nome em minúscula sem gatilho, no começo da frase, logo antes de quem fala ou faz ("carlos alberto falou que a
// área tem 30 m²", "o fulano mediu errado"): de 1 a PALAVRAS_DE_NOME palavras que não são comuns nem do app, antes de
// um destes verbos. Sem o verbo, o app não tem como saber que é nome (limite conhecido, em docs/PROGRESSO.md).
const VERBO_DE_QUEM_FALA = new Set(semAcento(`
  falou fala disse diz mediu mede pediu pede mandou manda acha achou contou explicou calculou garantiu avisou reclamou
  perguntou quer queria sugeriu indicou orcou cobrou
`).split(/\s+/).filter(Boolean));
const COMECO_DA_FRASE = /[.!?;:\n]?\s*(?:(?:o|a|os|as)[ \t]+)?/iuy;

function tirarNomeSemGatilho(t, doApp) {
  const frases = [];
  // cada começo de frase (o início, depois de . ! ? ; : e da quebra de linha), com o artigo ("o fulano mediu")
  for (const m of t.matchAll(/^|[.!?;:\n]/gu)) {
    COMECO_DA_FRASE.lastIndex = m.index;
    COMECO_DA_FRASE.exec(t);
    const alvo = COMECO_DA_FRASE.lastIndex;
    const palavras = [];
    let pos = alvo;
    while (palavras.length <= PALAVRAS_DE_NOME) {
      const p = /[\p{L}\p{M}][\p{L}\p{M}'’-]*/uy;
      p.lastIndex = pos;
      const achada = p.exec(t);
      if (!achada) break;
      palavras.push({ palavra: achada[0], inicio: achada.index, fim: p.lastIndex });
      const espaco = /[ \t]+/y;
      espaco.lastIndex = p.lastIndex;
      if (!espaco.exec(t)) break;
      pos = espaco.lastIndex;
    }
    const verbo = palavras.findIndex((w) => VERBO_DE_QUEM_FALA.has(semAcento(w.palavra)));
    if (verbo < 1 || verbo > PALAVRAS_DE_NOME) continue;
    const nome = palavras.slice(0, verbo);
    if (nome.some((w) => naoENome(w.palavra, doApp, false) || LIGACAO.has(semAcento(w.palavra)))) continue;
    frases.push([nome[0].inicio, nome[nome.length - 1].fim]);
  }
  let saida = t;
  for (const [ini, fim] of frases.reverse()) saida = `${saida.slice(0, ini)}${REMOVIDO}${saida.slice(fim)}`;
  return saida;
}

/**
 * A dúvida como ela vai para a IA: o filtro do banco de respostas (duvidaParaIA de js/nucleo/ajuda.js: CPF, CNPJ,
 * telefone, e-mail, Pix, valor pago, senha, o nome das pessoas da conta e da obra, endereço e nome de fora com
 * maiúscula) e, por cima, o nome de quem se apresenta ou de quem a pessoa fala ("meu nome é carla souza", "meu padrasto
 * joaquim antonio", "o pedreiro Zé"), em maiúscula ou minúscula, com o nome do meio, antes e depois do filtro (o nome
 * colado no que o filtro tirou sai junto), e o nome no começo da frase antes de quem fala ("carlos alberto falou",
 * "zé mediu"), se não é palavra do app nem de obra. Tudo vira "[removido]". Ficam as medidas ("6 x 4", "rua 12
 * metros") e o que a pessoa quer fazer. Vazio quando não sobra letra. O endereço é só o de duvidaParaIA (sem filtro
 * repetido: ele sabe parar antes de uma medida). Nome com maiúscula no meio da frase sai mesmo sozinho ("quem mede é o
 * Bira"). Número que não é medida nem quantidade sai ("já mandei 900 pro pedreiro"). Limites: nome em minúscula sem
 * gatilho e sem verbo de fala ("a obra do carlos") e nome de uma palavra só no COMEÇO da frase sem verbo de fala
 * ("Carlos tem uma obra") não têm como ser separados de uma palavra comum e ficam.
 * @param {unknown} texto
 * @param {unknown} [pessoas] nomes que nunca vão
 * @param {{banco?: unknown}} [opcoes] banco: dados/ajuda.json, para o nome depois de quem parar nas palavras do app
 * @returns {string}
 */
export function filtrarDuvida(texto, pessoas = [], opcoes = {}) {
  const banco = objeto(opcoes) && objeto(opcoes.banco) ? opcoes.banco : null;
  const doApp = palavrasDoApp(banco);
  // O nome depois de quem sai ANTES do filtro do banco (conferência de 07/12): com o nome da conta conhecido, o filtro
  // trocava só "ana" e "souza" e o nome do meio ("maria") ia para a IA. Depois, de novo, com o que sobrou.
  const bruto = Array.from(String(texto ?? '')).slice(0, DUVIDA_MAXIMA).join('');
  const semNome = tirarNomeSemGatilho(tirarNomesDepoisDeQuem(bruto, doApp), doApp);
  // Com o banco em duvidaParaIA (fiscal, 07/12): o nome com maiúscula segue nas palavras do app ("Carla Exemplo", "João
  // Campos") e os nomes que também são palavras ("Graça", "Campos") contam como nome; as palavras do app com maiúscula
  // ("Terreno", "Deck") ficam.
  let t = duvidaParaIA(semNome, Array.isArray(pessoas) ? pessoas.filter((p) => typeof p === 'string') : [], { banco });
  t = tirarNomesDepoisDeQuem(t, doApp);
  t = t.replace(/\[removido\](?:[\s.,-]*\[removido\])+/g, REMOVIDO).replace(/[ \t]+/g, ' ').trim();
  return /[\p{L}\p{N}]/u.test(t.split(REMOVIDO).join(' ')) ? t : '';
}

// ───────────────────────── as peças do pedido ─────────────────────────

/**
 * A lista fechada do "Ir para lá": chave (minúsculas, números e hífen) e nome, sem repetir. Os destinos de compra, de
 * dados do aparelho, de fechar a obra e de falar com profissional (DESTINOS_SO_DO_APP) nunca vão para a IA.
 */
export function funcoesParaIA(funcoes) {
  const vistas = new Set();
  const saida = [];
  for (const f of Array.isArray(funcoes) ? funcoes.slice(0, 300) : []) {
    if (!f || typeof f !== 'object' || typeof f.chave !== 'string' || !/^[a-z0-9-]{1,40}$/.test(f.chave) || vistas.has(f.chave)) continue;
    if (DESTINOS_SO_DO_APP.includes(f.chave)) continue;
    const nome = emLinhaSo(f.nome, 80);
    if (!nome) continue;
    vistas.add(f.chave);
    saida.push({ chave: f.chave, nome });
    if (saida.length >= FUNCOES_MAXIMAS) break;
  }
  return saida;
}

/**
 * O contexto mínimo por lista fechada (o que contextoParaIA de js/nucleo/ajuda.js deixou): tipo de obra (a chave),
 * padrão, medidas (número finito), "só pela área" e a área de lazer (modo e chaves dos itens). Nada de texto solto: o
 * nome do tipo quem põe é quem monta o texto (pelos modelos de dados/).
 * @returns {{tipo?: string, padrao?: string, medidas?: Record<string, number>, soArea?: true, terrenoSoArea?: true,
 *   lazer?: {modo?: string, itens?: string[]}}}
 */
export function contextoDaDuvida(contexto) {
  const saida = {};
  if (!objeto(contexto)) return saida;
  if (typeof contexto.tipo === 'string' && CHAVE.test(contexto.tipo)) saida.tipo = contexto.tipo;
  if (typeof contexto.padrao === 'string' && PADRAO.test(contexto.padrao)) saida.padrao = contexto.padrao;
  if (objeto(contexto.medidas)) {
    const medidas = {};
    for (const [campo, n] of Object.entries(contexto.medidas).slice(0, 12)) {
      if (CAMPO.test(campo) && typeof n === 'number' && Number.isFinite(n)) medidas[campo] = n;
    }
    if (Object.keys(medidas).length) saida.medidas = medidas;
  }
  if (contexto.soArea === true) saida.soArea = true;
  if (contexto.terrenoSoArea === true) saida.terrenoSoArea = true;
  if (objeto(contexto.lazer)) {
    const lazer = {};
    if (typeof contexto.lazer.modo === 'string' && CHAVE_DE_ITEM.test(contexto.lazer.modo)) lazer.modo = contexto.lazer.modo;
    const itens = (Array.isArray(contexto.lazer.itens) ? contexto.lazer.itens : []).filter((i) => typeof i === 'string' && CHAVE_DE_ITEM.test(i)).slice(0, 16);
    if (itens.length) lazer.itens = itens;
    if (Object.keys(lazer).length) saida.lazer = lazer;
  }
  return saida;
}

/**
 * O contexto mínimo em linhas "rótulo: valor". Só os campos conhecidos (contextoDaDuvida); o nome do tipo vem de
 * `nomeDoTipo` (o que contextoParaIA pôs pelos modelos), senão a chave.
 */
export function linhasDoContexto(contexto) {
  if (!objeto(contexto)) return [];
  const c = contextoDaDuvida(contexto);
  const saida = [];
  if (c.tipo) saida.push(`tipo de obra: ${emLinhaSo(typeof contexto.nomeDoTipo === 'string' && contexto.nomeDoTipo ? contexto.nomeDoTipo : c.tipo, 60)}`);
  if (c.padrao) saida.push(`padrão: ${c.padrao}`);
  for (const [campo, n] of Object.entries(c.medidas || {})) saida.push(`${campo}: ${n}`);
  if (c.soArea) saida.push('só pela área: sim');
  if (c.terrenoSoArea) saida.push('terreno só pela área: sim');
  if (c.lazer && c.lazer.modo) saida.push(`área de lazer: ${c.lazer.modo}`);
  if (c.lazer && c.lazer.itens) saida.push(`itens da área de lazer: ${c.lazer.itens.join(', ')}`);
  return saida;
}

/**
 * O texto para a IA: as regras do dono (REGRAS_PARA_A_IA de js/nucleo/assistente-validar.js, as mesmas que a
 * conferência cobra; num assunto de orientação geral, com a regra da orientação no lugar da de lei e prazo), o
 * assunto, a resposta do app, o contexto mínimo, a lista fechada de destinos, as perguntas anteriores e a dúvida (tudo
 * de fora entre as marcas de dado).
 * @param {{titulo: string, respostaDoApp: string, pergunta: string, anteriores?: string[], contexto?: object,
 *   funcoes?: Array<{chave: string, nome: string}>, orientacao?: boolean}} o pergunta e anteriores já filtradas;
 *   contexto já o mínimo; orientacao: o assunto é de orientação geral (dados/ajuda.json)
 */
export function textoParaDuvida(o) {
  const funcoes = funcoesParaIA(o.funcoes);
  const contexto = linhasDoContexto(o.contexto);
  const anteriores = (Array.isArray(o.anteriores) ? o.anteriores : []).map((p) => emLinhaSo(p, 300)).filter(Boolean).slice(-PERGUNTAS_ANTERIORES);
  return [
    ...regrasParaAIA(o.orientacao === true),
    '"irPara": a chave de UM dos destinos da lista abaixo, escrita exatamente como está, só quando a resposta leva a pessoa para lá; senão null.',
    `Assunto: ${emLinhaSo(o.titulo, 120)}`,
    `O que o app já explica sobre o assunto: <dado>${emLinhaSo(o.respostaDoApp, 800)}</dado>`,
    ...(contexto.length ? [`O que a pessoa está preenchendo: <dado>${contexto.join('; ')}</dado>`] : []),
    `Destinos do app (chave: nome): ${funcoes.length ? funcoes.map((f) => `${f.chave}: ${f.nome}`).join('; ') : 'nenhum'}`,
    ...(anteriores.length ? [`Perguntas anteriores, só para entender a de agora: <dado>${anteriores.join(' | ')}</dado>`] : []),
    `Dúvida: <dado>${emLinhaSo(o.pergunta, DUVIDA_MAXIMA)}</dado>`,
    `Formato (exemplo, numa linha só): ${FORMATO_DA_RESPOSTA}`,
  ].join('\n');
}

// ───────────────────────── o pedido estruturado (app → servidor) ─────────────────────────

/**
 * O pedido estruturado: só a chave do assunto (dados/ajuda.json), a pergunta e as anteriores (já filtradas), o
 * contexto mínimo por lista fechada e as CHAVES dos destinos que a pessoa abre agora. Nenhum texto do app, nenhuma
 * instrução: quem monta o texto é textoDoPedido (no servidor, ou no app quando pergunta ao Claude direto).
 * @param {{assunto: string, pergunta: string, anteriores?: string[], contexto?: object,
 *   funcoes?: Array<{chave: string, nome?: string}>|string[]}} o
 * @returns {{assunto: string, pergunta: string, anteriores: string[], contexto: object, destinos: string[]}|null}
 *   null sem assunto válido
 */
export function pedidoDaDuvida(o = {}) {
  if (!objeto(o) || typeof o.assunto !== 'string' || !CHAVE.test(o.assunto)) return null;
  const destinos = [];
  for (const f of Array.isArray(o.funcoes) ? o.funcoes.slice(0, 300) : []) {
    const chave = typeof f === 'string' ? f : (objeto(f) ? f.chave : null);
    if (typeof chave === 'string' && /^[a-z0-9-]{1,40}$/.test(chave) && !destinos.includes(chave)) destinos.push(chave);
    if (destinos.length >= FUNCOES_MAXIMAS) break;
  }
  return {
    assunto: o.assunto,
    pergunta: emLinhaSo(o.pergunta, DUVIDA_MAXIMA),
    anteriores: (Array.isArray(o.anteriores) ? o.anteriores : []).map((p) => emLinhaSo(p, 300)).filter(Boolean).slice(-PERGUNTAS_ANTERIORES),
    contexto: contextoDaDuvida(o.contexto),
    destinos,
  };
}

/**
 * As funções que podem ser destino (para quem monta o texto do lado do servidor): o índice de js/comandos.js (sem as
 * telas de grupo) e os destinos do banco de respostas. O "Ir para lá" que a IA devolver ainda passa pela conferência e
 * pela regra do papel no aparelho.
 * @returns {Array<{chave: string, nome: string}>}
 */
export function destinosConhecidos(banco) {
  const saida = COMANDOS.filter((c) => c.tipo !== 'grupo').map((c) => ({ chave: c.chave, nome: c.nome }));
  let b = null;
  try {
    b = banco ? prepararBanco(banco) : null;
  } catch {
    b = null;
  }
  for (const [chave, d] of Object.entries((b && b.destinos) || {})) {
    if (!saida.some((f) => f.chave === chave) && d && typeof d.nome === 'string') saida.push({ chave, nome: d.nome });
  }
  return saida;
}

/**
 * O texto para a IA a partir do pedido estruturado. A pergunta e as anteriores passam DE NOVO pelo filtro (o pedido
 * pode vir de fora); só vão os destinos do pedido que têm nome em `nomes`; o nome do tipo vem dos modelos.
 * @param {{assunto: string, pergunta: string, anteriores?: string[], contexto?: object, destinos?: string[]}} pedido
 * @param {{assunto: {titulo: string, resposta: string}, nomes?: Array<{chave: string, nome: string}>,
 *   modelos?: Array<{tipo: string, nome: string}>, pessoas?: string[], banco?: object}} fontes
 *   assunto: ajudaDe(pedido.assunto, banco); nomes: as funções com nome (funcoesQueAbre no app, destinosConhecidos no
 *   servidor)
 * @returns {string} '' quando o pedido não serve (sem assunto ou sem dúvida que sobre do filtro)
 */
export function textoDoPedido(pedido, fontes = {}) {
  const p = pedidoDaDuvida({ ...(objeto(pedido) ? pedido : {}), funcoes: objeto(pedido) ? pedido.destinos : [] });
  const assunto = objeto(fontes) && objeto(fontes.assunto) ? fontes.assunto : null;
  if (!p || !assunto) return '';
  const pessoas = Array.isArray(fontes.pessoas) ? fontes.pessoas : [];
  const banco = objeto(fontes.banco) ? fontes.banco : undefined;
  const pergunta = filtrarDuvida(p.pergunta, pessoas, { banco });
  if (!pergunta) return '';
  const anteriores = p.anteriores.map((a) => filtrarDuvida(a, pessoas, { banco })).filter(Boolean);
  const nomes = funcoesParaIA(fontes.nomes);
  const funcoes = p.destinos.map((chave) => nomes.find((f) => f.chave === chave)).filter(Boolean);
  const modelo = p.contexto.tipo && Array.isArray(fontes.modelos)
    ? fontes.modelos.find((m) => objeto(m) && m.tipo === p.contexto.tipo && typeof m.nome === 'string' && m.nome.trim())
    : null;
  return textoParaDuvida({
    titulo: assunto.titulo,
    respostaDoApp: assunto.resposta,
    pergunta,
    anteriores,
    contexto: modelo ? { ...p.contexto, nomeDoTipo: modelo.nome } : p.contexto,
    funcoes,
    ...(assunto.orientacao === true ? { orientacao: true } : {}),
  });
}
