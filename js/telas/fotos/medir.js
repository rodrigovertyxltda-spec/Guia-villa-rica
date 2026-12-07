// Medir pela foto (pedido do dono, 06/12/2026, MVP): a pessoa tira ou escolhe uma ou várias fotos com uma referência
// de tamanho conhecido (régua ou trena, folha A4, cartão, porta, azulejo ou piso), marca a referência (2 pontas ou
// 4 cantos) e marca o que quer medir (distância ou área). QUEM FAZ A CONTA É O APP, pelas regras de
// js/nucleo/medir-foto.js (a IA não mede nem escolhe). A medida aparece como aproximada, com a margem que o app calcula.
//
// Rotas: 'medir' (de onde vem a foto, as medidas guardadas da obra atual e a medição em andamento) e 'medir-<id>' (uma
// foto da obra, pelo id em `fotos`, ou uma medição guardada, pelo id em `medidasDaFoto`). O roteador só aceita
// letras, números e hífen no endereço: por isso 'medir-<id>' e não 'medir/<id>'.
//
// A foto nunca sai do aparelho sem a pessoa mandar. "Mandar" gera aqui mesmo uma imagem nova (canvas) com as linhas,
// os números e os nomes desenhados como texto, sem nada escondido da foto original (localização, aparelho), e entrega
// pela folha de compartilhar do celular (js/compartilhar.js; sem a folha, baixa o arquivo).
// "Guardar na obra" grava a foto como ela é (reduzida e limpa, sem os desenhos) e os pontos marcados; as medidas são
// refeitas pelos pontos sempre que a foto abre.
// "Usar na calculadora": valorParaCalculadora(), separarParaCalculadora() e tomarValorParaCalculadora() (a calculadora
// é de outra frente; a ligação está em docs/PROGRESSO.md).

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import * as N from '../../nucleo/medir-foto.js';
import { pode as podeNoPapel } from '../../nucleo/papeis.js';
import { entregarArquivo } from '../../compartilhar.js';
import { NOME as NOME_DO_APP } from '../../marca.js';
import {
  html, cru, botao, botaoIcone, lista, nota, vazio, aviso, folha, perguntar, confirmar, escolherArquivo, campo,
  lerNumero, numero, acaoPrincipal, secao, nomeDoIcone, dataHora, explica, maisOpcoes, focar,
} from '../../ui.js';
import { LADO_MAXIMO, FOTO_QUE_NAO_ABRE, enderecosDasFotos, maisNovasPrimeiro } from './comum.js';
import { separarParaCalculadora } from './medida-para-calculadora.js';
import { obraAtual, escolherObra } from '../inicio/obra-atual.js';
import { linhaComDuvida } from '../duvida.js';

// ───────────────────────── constantes ─────────────────────────

/** Coleção das medições guardadas (uma por foto). Campos em docs/interfaces.md, "Medir pela foto". */
export const COLECAO_DAS_MEDIDAS = 'medidasDaFoto';

/** Rota da tela. */
export const ROTA_DE_MEDIR = 'medir';

/** Quantas fotos cabem numa medição (cada foto aberta ocupa memória do celular). */
export const MAXIMO_DE_FOTOS = 8;

/** Quantas medidas cabem numa foto (o limite do núcleo). */
export const MAXIMO_DE_MEDIDAS = N.MAXIMO_DE_MEDIDAS;

/** Tamanho máximo do nome de uma medida (o limite do núcleo). */
export const NOME_MAXIMO = N.TAMANHO_DO_NOME;

/** Qualidade do JPEG gerado (a foto guardada e a imagem que vai em "Mandar"). */
const QUALIDADE = 0.88;

/** Raio do toque em volta de um ponto, em pixels da tela (alvo de 44 px). */
const RAIO_DO_TOQUE = 22;

/**
 * Enquanto o passo pede ponto novo, só pega um ponto já marcado o toque bem em cima dele: cantos perto um do outro
 * (a referência pequena no celular de 360 px) ainda entram como pontos novos.
 */
const RAIO_COM_PONTO_NOVO = 12;

/** Desenho do ponto na tela, em pixels da tela. */
const RAIO_DO_PONTO = 7;

/** Lupa: lado em pixels da tela, aumento sobre o que está na tela e distância acima do dedo. */
const LUPA = 128;
const AUMENTO_DA_LUPA = 4;
const LUPA_ACIMA_DO_DEDO = 100;

/** Até quantas vezes a foto aproxima (sobre a foto inteira na tela). */
const APROXIMAR_ATE = 10;
const PASSO_DO_ZOOM = 1.6;

/** O dedo que anda menos que isto (pixels da tela) num ponto já marcado não mexe nele (toque para escolher). */
const ANDOU = 3;

/** Como andar pela foto aproximada sem marcar ponto (no celular e com mouse). */
const TEXTO_DOIS_DEDOS = 'Use dois dedos para aproximar e andar pela foto.';
const TEXTO_DA_RODA = 'A roda do mouse aproxima a foto onde está a seta.';

/** Perto do "Girar a referência": o desenho mostra o tamanho que o app usou em cada lado da referência. */
const TEXTO_DOS_LADOS = 'No desenho, cada lado da referência mostra o tamanho que o app usou. Se não for o lado certo, toque em "Girar a referência".';

/**
 * A calculadora (primeira tela) já lê o valor separado? Desde a junção do MVP (etapa B), sim: js/telas/inicio/
 * calculadora.js chama tomarValorParaCalculadora() ao abrir e põe a medida no campo certo
 * (testes/unidade/integracao-medir.test.js cobra as duas coisas juntas).
 */
export const CALCULADORA_LE_A_MEDIDA = true;

/**
 * Depois de um gesto na foto, o celular ainda manda um "clique" no lugar do dedo; como a tela muda quando o ponto entra
 * (o passo e os botões mudam de lugar), esse clique cairia no botão que ficou embaixo do dedo ("Desfazer", "Girar").
 * Clique em botão até este tempo (ms) depois do dedo sair da foto é ignorado.
 */
const CLIQUE_FANTASMA_MS = 400;

/** Pontos da referência mais perto que isto na tela (px): a dica de aproximar a foto. */
const PERTO_NA_TELA = 44;

/** Quantas medições em andamento ficam na memória (uma por endereço). */
const TRABALHOS_NA_MEMORIA = 4;

const FORMATO_ID = /^[a-z0-9]+$/;

// ───────────────────────── núcleo (js/nucleo/medir-foto.js) ─────────────────────────
// A tela só junta o que a pessoa marcou e mostra o que o núcleo devolve. Toda conta (escala, perspectiva, distância,
// área, margem, avisos e o texto da medida) é do núcleo.

let referenciasLidas = null;

/** dados/referencias-de-medida.json (as referências, os jeitos de marcar e os textos curtos), lido uma vez. */
function lerReferencias() {
  if (!referenciasLidas) {
    referenciasLidas = fetch(new URL('../../../dados/referencias-de-medida.json', import.meta.url))
      .then((resposta) => {
        if (!resposta.ok) throw new Error('não deu para ler dados/referencias-de-medida.json');
        return resposta.json();
      })
      .then((bruto) => montarBase(bruto))
      .catch((erro) => {
        referenciasLidas = null; // deixa tentar de novo na próxima vez
        throw erro;
      });
  }
  return referenciasLidas;
}

function montarBase(bruto) {
  const lista = Array.isArray(bruto && bruto.referencias) ? bruto.referencias.filter((r) => r && typeof r.chave === 'string') : [];
  return {
    bruto,
    lista,
    porChave: new Map(lista.map((r) => [r.chave, r])),
    jeitos: (bruto && bruto.jeitos) || {},
    aviso: (bruto && bruto.aviso) || 'Medida aproximada. Confira com a trena antes de comprar material.',
    privacidade: (bruto && bruto.privacidade) || 'A foto fica só neste aparelho. Ela só sai se você mandar.',
    margem: (bruto && bruto.margem) || '',
    comoFotografar: Array.isArray(bruto && bruto.comoFotografar) ? bruto.comoFotografar.filter((p) => p && typeof p.texto === 'string') : [],
  };
}

/** Quantos pontos a referência pede no jeito escolhido. */
function pontosDoJeito(jeito) {
  return jeito === 'dois-pontos' ? 2 : 4;
}

/** Referência ainda sem nada escolhido. posicao: o que a pessoa disse quando o app perguntou (deitada ou em pé). */
function referenciaVazia() {
  return { tipo: null, jeito: null, tamanho: null, confirmada: false, trocarLados: false, posicao: null, pontos: [] };
}

/** A escala da vista (pixels da tela por pixel da foto) quando o ponto foi marcado: a margem do núcleo depende dela. */
function comEscala(p, escala) {
  return Number.isFinite(escala) && escala > 0 ? { x: p.x, y: p.y, escala } : { x: p.x, y: p.y };
}

// As contas da foto, guardadas enquanto nada muda: a tela repinta a cada quadro do arraste, e a margem (núcleo) faz
// centenas de contas por medida. A chave é o que entra na conta; mudou um ponto, refaz só o que depende dele.
const contasDaFoto = new WeakMap();
const MEDIDAS_NA_MEMORIA = 120;

function chaveDaReferencia(foto) {
  const r = foto.referencia;
  return JSON.stringify([r.tipo, r.jeito, r.tamanho, r.confirmada, r.trocarLados === true, r.posicao || null, r.pontos, foto.largura, foto.altura, foto.lente35mm || null]);
}

/**
 * Tudo o que o núcleo diz da foto agora: a referência (pronta, ou o motivo da recusa) e cada medida (o resultado de
 * N.medir: valor e margem em cm ou cm², os textos e os avisos; ou o motivo da recusa). Nada aqui faz conta: é a ponte
 * entre o que está marcado na tela e o núcleo.
 * @returns {{pronta: boolean, cal: object|null, recusa: {motivo: string, texto: string, ponto?: number}|null,
 *   avisos: {tipo: string, texto: string}[], cantos: {x: number, y: number}[]|null, medidas: Map<string, object>,
 *   marcando: object|null}}
 */
function calcular(foto, base, o = {}) {
  const r = foto.referencia;
  const def = r.tipo ? base.porChave.get(r.tipo) : null;
  const vazio = { pronta: false, cal: null, recusa: null, avisos: [], cantos: null, medidas: new Map(), marcando: null };
  if (!def || !r.jeito || !r.confirmada || r.pontos.length < pontosDoJeito(r.jeito)) return vazio;
  const chave = chaveDaReferencia(foto);
  let memoria = contasDaFoto.get(foto);
  if (!memoria || memoria.chave !== chave) {
    const cal = N.calibrar({
      referencia: def,
      tamanho: r.tamanho,
      jeito: r.jeito,
      pontos: r.pontos,
      imagem: { largura: foto.largura, altura: foto.altura },
      trocarLados: r.trocarLados === true,
      posicao: N.POSICOES.includes(r.posicao) ? r.posicao : undefined,
      lente35mm: Number.isFinite(foto.lente35mm) ? foto.lente35mm : undefined,
    });
    memoria = { chave, cal, medidas: new Map() };
    contasDaFoto.set(foto, memoria);
  }
  const cal = memoria.cal;
  if (!cal || !cal.ok) {
    const motivo = (cal && cal.motivo) || 'cantos-invalidos';
    return { ...vazio, recusa: { motivo, texto: (cal && cal.texto) || N.TEXTOS[motivo] || N.TEXTOS['cantos-invalidos'], ponto: cal && cal.ponto } };
  }
  const medirUma = (tipo, pontos) => {
    const k = `${tipo}${JSON.stringify(pontos)}`;
    if (memoria.medidas.has(k)) return memoria.medidas.get(k);
    const resultado = N.medir(cal, { tipo, pontos });
    if (memoria.medidas.size >= MEDIDAS_NA_MEMORIA) memoria.medidas.clear();
    memoria.medidas.set(k, resultado);
    return resultado;
  };
  const medidas = new Map();
  const em = o.soAReferencia ? null : foto.marcando;
  if (!o.soAReferencia) for (const m of foto.medidas) medidas.set(m.id, medirUma(m.tipo, m.pontos));
  const marcando = em && em.pontos.length >= (em.tipo === 'area' ? 3 : 2) ? medirUma(em.tipo, em.pontos) : null;
  return {
    pronta: true,
    cal,
    recusa: null,
    avisos: Array.isArray(cal.avisos) ? cal.avisos : [],
    cantos: cal.jeito === 'quatro-cantos' ? cal.pontos : null,
    medidas,
    marcando,
  };
}

/** Os textos de um resultado ok do núcleo ({valor, margem, faixa, linha}); null quando a medida foi recusada. */
function textosDe(r) {
  return r && r.ok && r.texto && typeof r.texto === 'object' ? r.texto : null;
}

/** O motivo de uma recusa do núcleo, em texto. */
function motivoDe(r) {
  if (!r) return 'Marque a referência antes de medir.';
  if (r.ok) return '';
  return (typeof r.texto === 'string' && r.texto) || N.TEXTOS[r.motivo] || 'Não deu para medir. Marque de novo.';
}

// ───────────────────────── a calculadora ─────────────────────────

/**
 * O valor de uma medida para a calculadora (a calculadora é de outra frente; a ligação está nos pedidos da integração).
 * Distância vira comprimento em metros; área vira m². Com 2 casas (N.paraACalculadora).
 * @param {object} resultado o que N.medir devolveu (ok)
 * @returns {{tipo: 'area'|'comprimento', valor: number, unidade: 'm²'|'m', texto: string, margem: number}|null}
 */
export function valorParaCalculadora(resultado) {
  const p = N.paraACalculadora(resultado);
  if (!p) return null;
  return { tipo: p.medida, valor: p.valor, unidade: p.unidade, texto: p.texto, margem: p.margem };
}

// separarParaCalculadora, tomarValorParaCalculadora e valorSeparadoParaCalculadora moram em
// ./medida-para-calculadora.js (pequeno: a calculadora da primeira tela lê sem carregar a tela de medir).
export { separarParaCalculadora, tomarValorParaCalculadora, valorSeparadoParaCalculadora } from './medida-para-calculadora.js';

// ───────────────────────── a medição em andamento ─────────────────────────
// Fica na memória enquanto o app está aberto (uma por endereço: 'medir' e cada 'medir-<id>'). Sair da tela e voltar
// não perde o que foi marcado; fechar o app perde o que não foi guardado.

const trabalhos = new Map();

function trabalhoDe(chave) {
  if (trabalhos.has(chave)) {
    const t = trabalhos.get(chave);
    trabalhos.delete(chave);
    trabalhos.set(chave, t); // o mais recente fica por último
    return t;
  }
  return null;
}

function guardarTrabalho(chave, t) {
  trabalhos.set(chave, t);
  while (trabalhos.size > TRABALHOS_NA_MEMORIA) {
    // Sai primeiro o mais antigo que não tem nada por guardar; se todos têm, o mais antigo.
    const chaves = [...trabalhos.keys()];
    const livre = chaves.find((k) => k !== chave && !trabalhos.get(k).fotos.some((f) => f.mudou)) || chaves.find((k) => k !== chave);
    if (!livre) break;
    soltarTrabalho(trabalhos.get(livre));
    trabalhos.delete(livre);
  }
}

function soltarTrabalho(t) {
  for (const f of (t && t.fotos) || []) soltarFoto(f);
}

function soltarFoto(f) {
  if (f && f.imagem && typeof f.imagem.close === 'function') f.imagem.close();
  if (f) f.imagem = null;
}

function novoTrabalho() {
  return { fotos: [], atual: 0, obra: null };
}

let contadorDeFotos = 0;

function novaFoto(o) {
  contadorDeFotos += 1;
  return {
    chave: `f${contadorDeFotos}`,
    origem: o.origem,
    obra: o.obra || null,
    fotoId: o.fotoId || null,
    docId: o.docId || null,
    arquivo: o.arquivo || null,
    blob: o.blob || null,
    imagem: o.imagem,
    largura: o.largura,
    altura: o.altura,
    // A lente do arquivo original (Exif, lida antes de limpar a foto): o núcleo usa para saber qual lado da referência
    // é o maior. Só esse número fica; nada de lugar, aparelho ou data.
    lente35mm: Number.isFinite(o.lente35mm) ? o.lente35mm : null,
    referencia: o.referencia || referenciaVazia(),
    medidas: o.medidas || [],
    marcando: null,
    pilha: [],
    mudou: Boolean(o.mudou),
    vista: null,
  };
}

function fotoAtual(t) {
  return t && t.fotos.length ? t.fotos[Math.min(Math.max(0, t.atual), t.fotos.length - 1)] : null;
}

/** Retrato do que está marcado, para o "Desfazer". */
function retrato(foto) {
  return JSON.stringify({ referencia: foto.referencia, medidas: foto.medidas, marcando: foto.marcando });
}

function lembrar(foto) {
  foto.pilha.push(retrato(foto));
  if (foto.pilha.length > 80) foto.pilha.shift();
  foto.mudou = true;
}

function desfazer(foto) {
  const antes = foto.pilha.pop();
  if (!antes) return false;
  const r = JSON.parse(antes);
  foto.referencia = r.referencia;
  foto.medidas = r.medidas;
  foto.marcando = r.marcando;
  foto.mudou = true;
  return true;
}

/**
 * Um gesto que virou outro (o segundo dedo chegou: era pinça, não ponto): volta ao retrato de antes dele e tira esse
 * retrato da pilha, como se o gesto não tivesse acontecido ("Desfazer" não fica com um passo a mais).
 */
function cancelarGesto(foto, mudouAntes) {
  if (!desfazer(foto)) return false;
  foto.mudou = mudouAntes;
  return true;
}

let contadorDeMedidas = 0;

function idDeMedida(foto) {
  const usados = new Set(foto.medidas.map((m) => m.id));
  let id;
  do {
    contadorDeMedidas += 1;
    id = `m${contadorDeMedidas}`;
  } while (usados.has(id));
  return id;
}

/** "Medida 1", "Área 2"… (o nome do núcleo), sem repetir um nome que já está na foto. */
function nomePadrao(foto, tipo) {
  const usados = new Set(foto.medidas.map((m) => m.nome));
  const doTipo = foto.medidas.filter((m) => m.tipo === tipo).length;
  for (let i = doTipo + 1; i <= doTipo + MAXIMO_DE_MEDIDAS + 1; i += 1) {
    const nome = N.nomeDaMedida('', { tipo, posicao: i });
    if (!usados.has(nome)) return nome;
  }
  return N.nomeDaMedida('', { tipo, posicao: 1 });
}

/** O nome digitado, limpo pelo núcleo (sem quebra de linha nem caractere invisível, até 60 letras); '' quando vazio. */
function limparNome(texto) {
  if (typeof texto !== 'string') return '';
  const limpo = N.nomeDaMedida(texto, { posicao: 1 });
  return limpo === N.nomeDaMedida('', { posicao: 1 }) && !texto.includes(limpo) ? '' : limpo;
}

// ───────────────────────── a foto: abrir, reduzir e limpar ─────────────────────────

function cor(nome, padrao = '') {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
    return v || padrao;
  } catch {
    return padrao;
  }
}

/**
 * Abre a foto escolhida (câmera ou galeria): gira como o aparelho tirou, reduz para no máximo 1600 px no lado maior e
 * grava de novo em JPEG. O arquivo novo não leva nada escondido da foto original (localização, aparelho, data). Antes
 * de limpar, lê do original só a lente (N.lenteDoExif: milímetros "equivalentes a 35 mm"), que fica na foto aberta.
 * @param {Blob} arquivo
 * @returns {Promise<{blob: Blob, imagem: HTMLCanvasElement, largura: number, altura: number, lente35mm: number|null}|null>}
 */
async function fotoLimpa(arquivo) {
  if (!(arquivo instanceof Blob) || !/^image\//.test(arquivo.type || '') || typeof createImageBitmap !== 'function') return null;
  let lente35mm = null;
  try {
    lente35mm = N.lenteDoExif(new Uint8Array(await arquivo.slice(0, 131072).arrayBuffer()));
  } catch { /* sem a lente: o núcleo usa a faixa das lentes do celular */ }
  let fonte = null;
  try {
    fonte = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    if (!fonte.width || !fonte.height) return null;
    const escala = Math.min(1, LADO_MAXIMO / Math.max(fonte.width, fonte.height));
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(fonte.width * escala));
    tela.height = Math.max(1, Math.round(fonte.height * escala));
    const c = tela.getContext('2d');
    c.fillStyle = cor('--campo-fundo', 'white');
    c.fillRect(0, 0, tela.width, tela.height);
    c.imageSmoothingQuality = 'high';
    c.drawImage(fonte, 0, 0, tela.width, tela.height);
    const blob = await new Promise((resolver) => tela.toBlob(resolver, 'image/jpeg', QUALIDADE));
    if (!blob) return null;
    return { blob, imagem: tela, largura: tela.width, altura: tela.height, lente35mm };
  } finally {
    if (fonte && typeof fonte.close === 'function') fonte.close();
  }
}

/** Abre uma foto já guardada no aparelho (da obra ou de uma medição guardada), sem gravar de novo. */
async function fotoGuardada(arquivoId) {
  if (!dados.idValido(arquivoId) || typeof createImageBitmap !== 'function') return null;
  const blob = await dados.lerArquivo(arquivoId);
  if (!blob) return null;
  try {
    const imagem = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    if (!imagem.width || !imagem.height) return null;
    return { imagem, largura: imagem.width, altura: imagem.height };
  } catch {
    return null;
  }
}

// ───────────────────────── obra: quem vê, quem guarda ─────────────────────────

/** O que a pessoa pode nesta obra: ver as fotos (e as medidas guardadas) e guardar. */
async function acessoNaObra(obraId) {
  if (!obraId || !FORMATO_ID.test(obraId)) return { obra: null, ve: false, guarda: { ok: false, texto: 'Abra uma obra para guardar.' }, perm: null };
  const perm = await permissoes.contexto(obraId);
  const a = perm.atuante;
  const ve = Boolean(perm.obra && a) && (podeNoPapel(a.papel, a.permissoes, 'mandarFoto') || podeNoPapel(a.papel, a.permissoes, 'confirmarMedicao'));
  return { obra: perm.obra, ve, guarda: perm.detalhe('mandarFoto'), perm };
}

/** Pontos {x, y} (e a escala com que foram marcados) que vieram de um documento: só números, dentro da foto. */
function pontosValidos(lista, foto, maximo) {
  if (!Array.isArray(lista)) return [];
  return lista.slice(0, maximo)
    .filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => comEscala({ x: Math.min(foto.largura, Math.max(0, p.x)), y: Math.min(foto.altura, Math.max(0, p.y)) }, p.escala));
}

/** O que foi guardado volta para a tela (texto de fora entra como texto; o que não confere fica de fora). */
function marcasDoDocumento(doc, foto, base) {
  // Os pontos guardados são da foto do tamanho de doc.imagem (o mesmo arquivo: a escala fica 1).
  const img = doc.imagem && typeof doc.imagem === 'object' ? doc.imagem : {};
  const escalaX = Number.isFinite(img.largura) && img.largura > 0 ? foto.largura / img.largura : 1;
  const escalaY = Number.isFinite(img.altura) && img.altura > 0 ? foto.altura / img.altura : 1;
  // A escala do ponto (pixels da tela por pixel da foto) muda junto, se a foto aberta tiver outro tamanho.
  const ajustar = (lista) => (Array.isArray(lista) ? lista.map((p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? comEscala({ x: p.x * escalaX, y: p.y * escalaY }, p.escala / escalaX) : null)).filter(Boolean) : []);
  const def = typeof doc.referencia === 'string' ? base.porChave.get(doc.referencia) : null;
  let referencia = referenciaVazia();
  if (def) {
    const jeito = Array.isArray(def.jeitos) && def.jeitos.includes(doc.jeito) ? doc.jeito : def.jeitos[0];
    // Tamanho fixo (folha, cartão): com 4 cantos, o do arquivo; com 2 pontas, o lado que a pessoa disse (o guardado).
    const informado = def.informa === 'nao' && jeito !== 'dois-pontos' ? undefined : doc.tamanho;
    const t = N.tamanhoDaReferencia(def, informado, jeito);
    const posicao = N.POSICOES.includes(doc.posicao) ? doc.posicao : null;
    referencia = {
      tipo: def.chave,
      jeito,
      tamanho: t.ok ? t.tamanho : null,
      confirmada: t.ok,
      trocarLados: !posicao && doc.trocarLados === true,
      posicao,
      pontos: pontosValidos(ajustar(doc.pontos), foto, pontosDoJeito(jeito)),
    };
  }
  if (Number.isFinite(doc.lente35mm)) foto.lente35mm = doc.lente35mm;
  const medidas = [];
  for (const m of (Array.isArray(doc.medidas) ? doc.medidas : []).slice(0, MAXIMO_DE_MEDIDAS)) {
    if (!m || (m.tipo !== 'distancia' && m.tipo !== 'area')) continue;
    const pontos = pontosValidos(ajustar(m.pontos), foto, m.tipo === 'area' ? N.MAXIMO_DE_PONTOS : 2);
    if (pontos.length < (m.tipo === 'area' ? 3 : 2)) continue;
    const parcial = { medidas };
    medidas.push({ id: `g${medidas.length + 1}`, tipo: m.tipo, nome: limparNome(m.nome) || nomePadrao(parcial, m.tipo), pontos });
  }
  return { referencia, medidas };
}

/**
 * 'medir-<id>': uma medição guardada (id em medidasDaFoto) ou uma foto da obra (id em fotos; se ela já tem medição
 * guardada, abre a medição).
 * @returns {Promise<{foto: object}|{erro: {titulo: string, texto: string}}>}
 */
async function abrirPeloId(id, base) {
  const naoAchou = { erro: { titulo: 'Foto não encontrada', texto: 'Ela pode ter sido apagada deste aparelho.' } };
  if (!FORMATO_ID.test(id)) return naoAchou;
  let doc = await dados.ler(COLECAO_DAS_MEDIDAS, id);
  let fotoDaObra = null;
  if (!doc || doc.removido) {
    doc = null;
    const f = await dados.ler('fotos', id);
    if (!f || f.removido || typeof f.arquivo !== 'string' || typeof f.obra !== 'string') return naoAchou;
    fotoDaObra = f;
  }
  const obraId = doc ? doc.obra : fotoDaObra.obra;
  const acesso = await acessoNaObra(obraId);
  if (!acesso.obra) return { erro: { titulo: 'Obra não encontrada', texto: 'Ela pode ter sido apagada deste aparelho.' } };
  if (!acesso.ve) return { erro: { titulo: 'Fotos só para quem acompanha a obra', texto: 'Seu papel nesta obra não inclui as fotos.' } };
  if (fotoDaObra) {
    const guardadas = await dados.listar(COLECAO_DAS_MEDIDAS, { obra: obraId, onde: (d) => d.foto === fotoDaObra.id });
    doc = maisNovasPrimeiro(guardadas.filter((d) => !d.removido))[0] || null;
  }
  const arquivo = doc ? doc.arquivo : fotoDaObra.arquivo;
  const aberta = await fotoGuardada(arquivo);
  if (!aberta) return { erro: { titulo: 'A foto não está neste aparelho', texto: 'O arquivo desta foto não foi encontrado aqui.' } };
  const foto = novaFoto({
    origem: doc ? 'guardada' : 'obra',
    obra: obraId,
    fotoId: doc ? (typeof doc.foto === 'string' ? doc.foto : null) : fotoDaObra.id,
    docId: doc ? doc.id : null,
    arquivo,
    imagem: aberta.imagem,
    largura: aberta.largura,
    altura: aberta.altura,
  });
  if (doc) Object.assign(foto, marcasDoDocumento(doc, foto, base));
  return { foto };
}

// ───────────────────────── telas ─────────────────────────

let base = null;

async function renderMedir(ctx) {
  return abrir(ctx, null);
}

async function renderMedirFoto(ctx, id) {
  return abrir(ctx, id);
}

async function abrir(ctx, id) {
  try {
    base = await lerReferencias();
  } catch {
    return vazio({
      icone: 'alerta',
      titulo: 'Não deu para abrir a medição',
      texto: 'Abra o app com internet uma vez e tente de novo.',
      acoes: botao({ rotulo: 'Tentar de novo', acao: 'tentar-medir', tipo: 'secundario' }),
    });
  }
  ctx.acoes({ 'tentar-medir': () => ctx.atualizar() });
  const chave = id ? `medir-${id}` : ROTA_DE_MEDIR;
  let t = trabalhoDe(chave);
  if (!t) {
    t = novoTrabalho();
    if (id) {
      const aberto = await abrirPeloId(id, base);
      if (aberto.erro) {
        return vazio({ icone: 'camera', titulo: aberto.erro.titulo, texto: aberto.erro.texto, acoes: botao({ rotulo: 'Medir outra foto', href: `#${ROTA_DE_MEDIR}`, tipo: 'secundario' }) });
      }
      t.fotos.push(aberto.foto);
      t.obra = aberto.foto.obra;
    }
    guardarTrabalho(chave, t);
  }
  const tela = { ctx, t, chave, id };
  // Onde mostrar o andamento das fotos que ainda estão abrindo (pegarArquivos): a tela que está aberta agora.
  t.raiz = ctx.raiz;
  t.repintar = null;
  if (!t.fotos.length) return telaInicial(tela);
  return telaDoTrabalho(tela);
}

// ───────────── de onde vem a foto ─────────────

/** A obra onde a medição é guardada: a da foto (aberta pelo endereço) ou a escolhida (a obra atual, de começo). */
async function obraDoTrabalho(t) {
  if (t.obra) {
    const acesso = await acessoNaObra(t.obra);
    if (acesso.obra) return { id: t.obra, ...acesso, fixa: t.fotos.some((f) => f.obra) };
  }
  const { atual, todas } = await obraAtual().catch(() => ({ atual: null, todas: [] }));
  if (!atual) return { id: null, obra: null, ve: false, guarda: { ok: false, texto: 'Crie ou abra uma obra para guardar.' }, fixa: false, todas: [] };
  const acesso = await acessoNaObra(atual.obra.id);
  return { id: atual.obra.id, ...acesso, fixa: false, todas };
}

function desenhoComoFotografar() {
  // Desenho escrito aqui (sem texto de fora): à esquerda, de frente, com a folha encostada na parede (certo); à
  // direita, de lado e longe (não).
  return cru(`<div class="medir-como" data-como-fotografar>
    <figure><svg viewBox="0 0 120 96" role="img" aria-label="Celular de frente para a parede, com a folha encostada nela">
      <rect class="medir-des-fundo" x="1" y="1" width="118" height="94" rx="8"/>
      <rect class="medir-des-parede" x="10" y="10" width="64" height="62" rx="2"/>
      <rect class="medir-des-folha" x="18" y="26" width="16" height="22"/>
      <path class="medir-des-trena" d="M40 62H68"/>
      <circle class="medir-des-ponta" cx="40" cy="62" r="2.6"/><circle class="medir-des-ponta" cx="68" cy="62" r="2.6"/>
      <rect class="medir-des-celular" x="86" y="22" width="22" height="40" rx="4"/>
      <rect class="medir-des-tela" x="89" y="27" width="16" height="28" rx="1.5"/>
      <path class="medir-des-ok" d="M84 78l6 6 12-12"/>
    </svg><figcaption>Assim: de frente</figcaption></figure>
    <figure><svg viewBox="0 0 120 96" role="img" aria-label="Celular de lado e longe da parede: não serve">
      <rect class="medir-des-fundo" x="1" y="1" width="118" height="94" rx="8"/>
      <path class="medir-des-parede" d="M10 18L60 8V74L10 64Z"/>
      <path class="medir-des-folha" d="M16 30L27 28V44L16 45Z"/>
      <rect class="medir-des-celular" x="88" y="40" width="14" height="26" rx="3" transform="rotate(-35 95 53)"/>
      <path class="medir-des-nao" d="M84 74l14 14M98 74L84 88"/>
    </svg><figcaption>Assim não: de lado</figcaption></figure>
  </div>`);
}

function ajudaComoFotografar() {
  const passos = base.comoFotografar.length
    ? base.comoFotografar.map((p) => p.texto)
    : ['Fique de frente para a parede, ou bem em cima do chão que vai medir.', 'Encoste a referência na parede ou no chão que vai medir, no mesmo plano.'];
  return html`${desenhoComoFotografar()}<ul class="medir-como-passos">${passos.map((p) => html`<li>${p}</li>`)}</ul>`;
}

function abrirComoFotografar() {
  folha({
    titulo: 'Como fotografar',
    conteudo: html`<div class="pilha-p" data-folha-como-fotografar>${ajudaComoFotografar()}
      ${base.margem ? html`<p class="mudo pequeno">${base.margem}</p>` : ''}
      <p class="mudo pequeno">${N.AVISO_APROXIMADA}</p></div>`,
  });
}

/** Ícone da função: o próprio, quando a integração já pôs em js/ui.js; senão, um que existe. */
function iconeDaFuncao() {
  return nomeDoIcone('fotoComMedida') ? 'fotoComMedida' : 'esquadro';
}

async function telaInicial(tela) {
  const { t } = tela;
  const onde = await obraDoTrabalho(t);
  let guardadas = [];
  let fotosDaObra = 0;
  if (onde.id && onde.ve) {
    const [docs, fotos] = await Promise.all([
      dados.listar(COLECAO_DAS_MEDIDAS, { obra: onde.id }),
      dados.contar('fotos', { obra: onde.id }),
    ]);
    guardadas = maisNovasPrimeiro(docs.filter((d) => d && !d.removido && dados.idValido(d.id))).slice(0, 20);
    fotosDaObra = fotos;
  }
  ligarOrigens(tela, onde);
  const linhas = guardadas.map((d) => {
    const nomes = (Array.isArray(d.medidas) ? d.medidas : []).map((m) => limparNome(m && m.nome)).filter(Boolean);
    const quantas = Array.isArray(d.medidas) ? d.medidas.length : 0;
    return {
      titulo: nomes.length ? nomes.slice(0, 2).join(' · ') : 'Foto sem medida',
      sub: [quantas === 1 ? '1 medida' : `${quantas} medidas`, d.quando ? dataHora(d.quando) : '', limparNome(d.quemNome)].filter(Boolean).join(' · '),
      icone: iconeDaFuncao(),
      href: `#medir-${d.id}`,
      dados: { 'medida-guardada': d.id },
    };
  });
  return html`<div class="pilha medir" data-medir="inicio">
    ${explica('Com uma régua, folha, cartão, porta ou azulejo à vista na foto, o app calcula distâncias e áreas.')}
    <section class="medir-passo" data-ajuda-como-fotografar>
      ${linhaComDuvida(html`<h2 class="medir-passo-titulo">Como fotografar</h2>`, 'medir-foto', { rotulo: 'medir pela foto' })}
      ${ajudaComoFotografar()}
    </section>
    ${acaoPrincipal(html`<div class="medir-origens" data-medir-origens${t.abrindo ? cru(' aria-busy="true"') : ''}>
      ${botao({ rotulo: 'Tirar foto', acao: 'tirar-foto', icone: 'camera', largo: true })}
      ${botao({ rotulo: 'Escolher da galeria', acao: 'escolher-da-galeria', icone: 'pilhaDeFotos', tipo: 'secundario', largo: true })}
      ${onde.ve && fotosDaObra ? botao({ rotulo: 'Fotos da obra', acao: 'fotos-da-obra', icone: 'filme', tipo: 'secundario', largo: true }) : ''}
    </div>`)}
    ${htmlDoProgresso(t)}
    <p class="mudo pequeno medir-privado" data-medir-privado>${base.privacidade}</p>
    ${linhas.length ? html`<div data-medidas-guardadas>${secao(`Medidas guardadas · ${onde.obra.nome || 'Obra'}`, lista(linhas))}</div>` : ''}
  </div>`;
}

/** Liga "Tirar foto", "Escolher da galeria" e "Fotos da obra" (na tela inicial e na folha "Mais uma foto"). */
function ligarOrigens(tela, onde) {
  const { ctx, t } = tela;
  const depois = () => {
    t.atual = t.fotos.length - 1;
    ctx.atualizar();
  };
  ctx.acoes({
    'tirar-foto': () => pegarArquivos(tela, { camera: true }).then((ok) => { if (ok) depois(); }),
    'escolher-da-galeria': () => pegarArquivos(tela, { varios: true }).then((ok) => { if (ok) depois(); }),
    'fotos-da-obra': () => escolherDaObra(tela, onde).then((ok) => { if (ok) depois(); }),
  });
}

/** "Abrindo a foto 3 de 8…" enquanto as fotos escolhidas abrem (cada uma é reduzida e limpa no aparelho). */
function textoDoProgresso(t) {
  return t.abrindo ? `Abrindo a foto ${t.abrindo.vez} de ${t.abrindo.total}…` : '';
}

/**
 * Mostra o andamento na tela que está aberta (a de começo ou a da medição): o texto num lugar que o leitor de tela lê
 * sozinho (aria-live) e os botões de foto marcados como ocupados (aria-busy).
 */
function mostrarProgresso(t) {
  const raiz = t.raiz && t.raiz.isConnected ? t.raiz : null;
  if (!raiz) return;
  const el = raiz.querySelector('[data-medir-progresso]');
  if (el) el.textContent = textoDoProgresso(t);
  for (const grupo of raiz.querySelectorAll('[data-medir-origens], [data-medir-fotos]')) {
    if (t.abrindo) grupo.setAttribute('aria-busy', 'true');
    else grupo.removeAttribute('aria-busy');
  }
}

function htmlDoProgresso(t) {
  return html`<p class="medir-progresso" data-medir-progresso role="status" aria-live="polite">${textoDoProgresso(t)}</p>`;
}

/**
 * Câmera ou galeria. Chamada dentro do toque (o navegador só abre a escolha assim). A primeira foto que abre já vai
 * para a tela (a promessa responde aí); as outras abrem em seguida, uma de cada vez, com o andamento na tela.
 * @returns {Promise<boolean>} entrou alguma foto
 */
async function pegarArquivos(tela, o) {
  const { t } = tela;
  if (t.abrindo) {
    aviso('Espere as fotos abrirem.', { tipo: 'info' });
    return false;
  }
  const cabem = MAXIMO_DE_FOTOS - t.fotos.length;
  if (cabem <= 0) {
    aviso(`Cabem ${MAXIMO_DE_FOTOS} fotos numa medição. Guarde e comece outra.`, { tipo: 'erro' });
    return false;
  }
  const escolha = await escolherArquivo({ aceita: 'image/*', camera: Boolean(o.camera), varios: Boolean(o.varios) });
  const arquivos = (Array.isArray(escolha) ? escolha : [escolha]).filter(Boolean);
  if (!arquivos.length) return false;
  const escolhidos = arquivos.slice(0, cabem);
  let entrou = 0;
  let falhou = 0;
  let avisarPrimeira = () => {};
  const primeira = new Promise((resolver) => { avisarPrimeira = resolver; });
  t.abrindo = { vez: 1, total: escolhidos.length };
  mostrarProgresso(t);
  (async () => {
    try {
      for (const [i, arquivo] of escolhidos.entries()) {
        t.abrindo = { vez: i + 1, total: escolhidos.length };
        mostrarProgresso(t);
        const pronta = t.fotos.length < MAXIMO_DE_FOTOS ? await fotoLimpa(arquivo) : null;
        if (!pronta) {
          falhou += 1;
          continue;
        }
        t.fotos.push(novaFoto({ origem: o.camera ? 'camera' : 'galeria', ...pronta, mudou: true }));
        entrou += 1;
        if (entrou === 1) avisarPrimeira(true);
        else if (t.repintar) t.repintar();
      }
    } finally {
      t.abrindo = null;
      mostrarProgresso(t);
      if (entrou > 1 && t.repintar) t.repintar();
      if (falhou) aviso(arquivos.length === 1 ? FOTO_QUE_NAO_ABRE : `${falhou === 1 ? '1 foto não abriu' : `${falhou} fotos não abriram`}. Escolha de novo.`, { tipo: 'erro' });
      if (arquivos.length > cabem) aviso(`Entraram ${cabem === 1 ? '1 foto' : `${cabem} fotos`}: cabem ${MAXIMO_DE_FOTOS} numa medição.`, { tipo: 'info' });
      avisarPrimeira(entrou > 0);
    }
  })();
  return primeira;
}

/** Folha com as fotos da obra (as mais novas primeiro): tocar abre a foto para medir. */
async function escolherDaObra(tela, onde) {
  const { t } = tela;
  if (!onde.id || !onde.ve) return false;
  if (t.fotos.length >= MAXIMO_DE_FOTOS) {
    aviso(`Cabem ${MAXIMO_DE_FOTOS} fotos numa medição. Guarde e comece outra.`, { tipo: 'erro' });
    return false;
  }
  const fotos = maisNovasPrimeiro((await dados.listar('fotos', { obra: onde.id })).filter((f) => f && !f.removido && typeof f.arquivo === 'string' && FORMATO_ID.test(f.id))).slice(0, 60);
  const enderecos = await enderecosDasFotos(fotos);
  const comArquivo = fotos.filter((f) => enderecos.has(f.arquivo));
  const f = folha({
    titulo: 'Fotos da obra',
    conteudo: comArquivo.length
      ? html`<p class="folha-texto">Toque na foto que vai medir.</p><ul class="medir-escolha-grade" data-fotos-da-obra-para-medir>${comArquivo.map((foto, i) => html`<li><button class="medir-escolha-foto" type="button" data-acao="escolher-foto-da-obra" data-foto="${foto.id}" aria-label="${`Foto ${i + 1} da obra`}"><img src="${enderecos.get(foto.arquivo)}" alt="" width="96" height="88" loading="lazy" decoding="async"></button></li>`)}</ul>`
      : html`<p class="folha-texto">Nenhuma foto da obra neste aparelho.</p>`,
    acoes: { 'escolher-foto-da-obra': (el) => f.fechar(el.dataset.foto) },
  });
  const escolhida = await f.fechada;
  if (!escolhida) return false;
  const doc = fotos.find((x) => x.id === escolhida);
  const aberta = doc ? await fotoGuardada(doc.arquivo) : null;
  if (!aberta) {
    aviso('Não deu para abrir esta foto aqui.', { tipo: 'erro' });
    return false;
  }
  t.fotos.push(novaFoto({ origem: 'obra', obra: onde.id, fotoId: doc.id, arquivo: doc.arquivo, ...aberta, mudou: true }));
  if (!t.obra) t.obra = onde.id;
  return true;
}

// ───────────── a medição ─────────────

/**
 * Em que passo a foto está: escolher a referência, dizer o tamanho, marcar a referência, dizer se ela está deitada ou
 * em pé (só quando a foto não diz: N.calibrar devolve `perguntar`) ou medir.
 */
function faseDa(foto, calculo = null) {
  const r = foto.referencia;
  const def = r.tipo ? base.porChave.get(r.tipo) : null;
  if (!def || !r.jeito) return 'escolher';
  if (!r.confirmada) return 'tamanho';
  if (r.pontos.length < pontosDoJeito(r.jeito)) return 'referencia';
  // Os pontos estão todos lá, mas a referência foi recusada (cantos que não formam a referência, pequena demais):
  // continua no passo da referência, com o motivo.
  const c = calculo || calcularSoAReferencia(foto);
  if (!c.pronta) return 'referencia';
  if (c.cal && c.cal.perguntar === true) return 'posicao';
  return 'medir';
}

/** Só a referência (sem as medidas): para saber o passo sem refazer a conta de todas as medidas. */
function calcularSoAReferencia(foto) {
  return calcular(foto, base, { soAReferencia: true });
}

function textoDoTamanhoCm(tamanho) {
  if (!tamanho) return '';
  if (Number.isFinite(tamanho.comprimento)) return `${numero(tamanho.comprimento)} cm`;
  if (Number.isFinite(tamanho.largura) && Number.isFinite(tamanho.altura)) return `${numero(tamanho.largura)} × ${numero(tamanho.altura)} cm`;
  return '';
}

function textoDoTamanho(def) {
  if (def.informa === 'nao') return textoDoTamanhoCm(def.tamanho);
  if (def.informa === 'confirma' && def.tamanho) return `Comum: ${textoDoTamanhoCm(def.tamanho)}. Você confirma.`;
  return 'Você diz o tamanho';
}

function nomeDaReferencia(foto) {
  const r = foto.referencia;
  const def = base.porChave.get(r.tipo);
  if (!def) return '';
  const tamanho = textoDoTamanhoCm(r.tamanho || (def.informa === 'nao' ? def.tamanho : null));
  const jeito = Array.isArray(def.jeitos) && def.jeitos.length > 1 && base.jeitos[r.jeito] ? base.jeitos[r.jeito].nome : '';
  return [def.nome, tamanho, jeito].filter(Boolean).join(' · ');
}

function htmlDasFotos(t) {
  return html`${t.fotos.map((f, i) => html`<button class="medir-foto-chip" type="button" data-acao="trocar-foto" data-indice="${i}" aria-pressed="${i === t.atual ? 'true' : 'false'}">Foto ${i + 1}${f.docId && !f.mudou ? ' · guardada' : ''}</button>`)}
    ${t.fotos.length < MAXIMO_DE_FOTOS ? html`<button class="medir-foto-chip" type="button" data-acao="mais-uma-foto">+ Foto</button>` : ''}`;
}

/**
 * O passo de agora em dois pedaços: `topo` (o que fazer, acima da foto) e `opcoes` (escolhas e botões, abaixo dela).
 * @returns {{topo: object, opcoes: object}}
 */
function htmlDoPasso(foto, calculo) {
  const fase = faseDa(foto, calculo);
  const r = foto.referencia;
  const def = r.tipo ? base.porChave.get(r.tipo) : null;
  const trocar = botao({ rotulo: 'Trocar a referência', acao: 'trocar-referencia', tipo: 'texto' });
  const numeroDoPasso = (n) => html`<p class="medir-passo-numero">Passo ${n} de 3</p>`;
  if (fase === 'escolher') {
    return {
      topo: html`${numeroDoPasso(1)}
        <h2 class="medir-passo-titulo" data-titulo-do-passo>Qual referência aparece na foto?</h2>
        <p class="medir-passo-texto mudo">Ela precisa estar encostada na parede ou no chão que você vai medir.</p>`,
      opcoes: html`<div data-referencias>${lista(base.lista.map((d) => ({ titulo: d.nome, sub: textoDoTamanho(d), acao: 'escolher-referencia', dados: { referencia: d.chave } })))}</div>
        ${botao({ rotulo: 'Como fotografar', acao: 'como-fotografar', tipo: 'texto' })}`,
    };
  }
  if (fase === 'tamanho') {
    const dois = r.jeito === 'dois-pontos';
    const padrao = r.tamanho || (def.informa === 'confirma' ? def.tamanho : null) || {};
    const comprimento = Number.isFinite(padrao.comprimento) ? numero(padrao.comprimento) : '';
    const largura = Number.isFinite(padrao.largura) ? numero(padrao.largura) : '';
    const altura = Number.isFinite(padrao.altura) ? numero(padrao.altura) : '';
    const opcoes = Array.isArray(def.opcoes) ? def.opcoes.filter((o) => o && Number.isFinite(o.largura) && Number.isFinite(o.altura)) : [];
    // Com 2 pontas, os tamanhos comuns viram lados (a peça de 60 × 60 tem o lado de 60).
    const ladosComuns = [...new Set(opcoes.flatMap((o) => [o.largura, o.altura]))].sort((a, b) => a - b);
    const pergunta = (dois && def.perguntaDoisPontos) || def.pergunta || 'Qual o tamanho, em centímetros?';
    return {
      topo: html`${numeroDoPasso(1)}
        <h2 class="medir-passo-titulo" data-titulo-do-passo>${def.nome}</h2>
        <p class="medir-passo-texto" data-pergunta-do-tamanho>${pergunta}</p>`,
      opcoes: html`${def.comoUsar ? html`<p class="medir-passo-texto mudo pequeno">${def.comoUsar}</p>` : ''}
        ${htmlDosJeitos(def, r)}
        ${!dois && opcoes.length ? html`<div class="medir-botoes" role="group" aria-label="Tamanhos comuns">${opcoes.map((o) => html`<button class="medir-foto-chip" type="button" data-acao="tamanho-comum" data-largura="${o.largura}" data-altura="${o.altura}">${numero(o.largura)} × ${numero(o.altura)}</button>`)}</div>` : ''}
        ${dois && ladosComuns.length ? html`<div class="medir-botoes" role="group" aria-label="Tamanhos comuns">${ladosComuns.map((l) => html`<button class="medir-foto-chip" type="button" data-acao="tamanho-comum" data-comprimento="${l}">${numero(l)} cm</button>`)}</div>` : ''}
        <form class="pilha-p" data-acao="confirmar-tamanho" novalidate>
          <div class="medir-tamanho">
            ${dois
    ? html`<div class="medir-tamanho-largo">${campo({ rotulo: def.perguntaDoisPontos ? 'Centímetros do lado marcado' : 'Centímetros entre as duas marcas', nome: 'comprimento', modo: 'decimal', valor: comprimento, exemplo: 'Ex.: 100' })}</div>`
    : html`${campo({ rotulo: 'Largura (cm)', nome: 'largura', modo: 'decimal', valor: largura })}${campo({ rotulo: 'Altura (cm)', nome: 'altura', modo: 'decimal', valor: altura })}`}
          </div>
          <p class="campo-erro" data-erro-do-tamanho hidden></p>
          <div class="medir-botoes">${botao({ rotulo: def.informa === 'confirma' ? 'Confirmar o tamanho' : 'Usar este tamanho', envia: true, tipo: 'secundario' })}${trocar}</div>
        </form>`,
    };
  }
  if (fase === 'referencia') {
    const n = pontosDoJeito(r.jeito);
    const marcar = (r.jeito === 'dois-pontos' ? def.marcarDoisPontos : def.marcar)
      || (base.jeitos[r.jeito] && base.jeitos[r.jeito].marcar) || 'Toque nos pontos da referência.';
    const recusa = r.pontos.length >= n && calculo ? calculo.recusa : null;
    return {
      topo: html`${numeroDoPasso(2)}
        <h2 class="medir-passo-titulo" data-titulo-do-passo>Marque a referência</h2>
        <p class="medir-passo-texto" data-como-marcar>${marcar}</p>
        ${precisaAproximar(foto, calculo) ? html`<p class="medir-passo-texto medir-dica-forte" data-dica-aproximar>${textoDeAproximar(r.jeito)}</p>` : dicaDosDedos()}
        <p class="medir-contagem" data-contagem>${r.pontos.length} de ${n} ${n === 2 ? 'pontas' : 'cantos'}</p>`,
      opcoes: html`${recusa ? html`<div data-recusa-da-referencia="${recusa.motivo}">${nota({ tipo: 'alerta', texto: recusa.texto })}</div>
          <div class="medir-botoes">${botao({ rotulo: 'Marcar de novo', acao: 'marcar-de-novo', tipo: 'secundario' })}</div>` : ''}
        ${htmlDosJeitos(def, r)}
        ${htmlDoLado(def, r)}
        <p class="medir-passo-texto mudo pequeno">Arraste o ponto para acertar: a lupa mostra onde ele está.</p>
        <p class="mudo pequeno" data-referencia-usada>${nomeDaReferencia(foto)}</p>
        ${trocar}`,
    };
  }
  if (fase === 'posicao') {
    // A foto não diz qual lado da referência é o maior (N.calibrar: `perguntar`): a pessoa diz, olhando a referência.
    return {
      topo: html`${numeroDoPasso(2)}
        <h2 class="medir-passo-titulo" data-titulo-do-passo>A referência está deitada ou em pé?</h2>
        <p class="medir-passo-texto">${N.TEXTOS['posicao-duvidosa']}</p>`,
      opcoes: html`<div class="medir-posicoes" role="group" aria-label="Como a referência está" data-pergunta-da-posicao>
          <button class="medir-posicao" type="button" data-acao="dizer-posicao" data-posicao="deitada">${DESENHO_DEITADA}<span>Deitada</span></button>
          <button class="medir-posicao" type="button" data-acao="dizer-posicao" data-posicao="em-pe">${DESENHO_EM_PE}<span>Em pé</span></button>
        </div>
        <p class="medir-passo-texto mudo pequeno" data-explica-posicao>${TEXTO_DA_POSICAO}</p>
        <p class="mudo pequeno" data-referencia-usada>${nomeDaReferencia(foto)}</p>
        <div class="medir-botoes">${botao({ rotulo: 'Marcar de novo', acao: 'marcar-de-novo', tipo: 'texto' })}${trocar}</div>`,
    };
  }
  // medir
  const m = foto.marcando;
  if (m) {
    const area = m.tipo === 'area';
    return {
      topo: html`${numeroDoPasso(3)}
        <h2 class="medir-passo-titulo" data-titulo-do-passo>${area ? 'Medindo uma área' : 'Medindo uma distância'}</h2>
        <p class="medir-passo-texto">${area ? 'Toque em cada canto da área, seguindo a volta. Depois toque em "Fechar a área".' : 'Toque no começo e no fim do que vai medir.'}</p>
        ${dicaDosDedos()}
        <p class="medir-contagem" data-contagem>${textoDaContagem(m, calculo.marcando)}</p>`,
      opcoes: html`<div class="medir-botoes">
          ${area ? botao({ rotulo: 'Fechar a área', acao: 'fechar-area', tipo: 'secundario', desligado: m.pontos.length < 3 }) : ''}
          ${botao({ rotulo: 'Cancelar', acao: 'cancelar-marcacao', tipo: 'texto' })}
        </div>`,
    };
  }
  const quatro = r.jeito === 'quatro-cantos';
  const t = r.tamanho || (def && def.tamanho) || {};
  const girar = quatro && Number.isFinite(t.largura) && Number.isFinite(t.altura) && t.largura !== t.altura;
  return {
    topo: html`${numeroDoPasso(3)}
      ${linhaComDuvida(html`<h2 class="medir-passo-titulo" data-titulo-do-passo>O que você quer medir?</h2>`, 'medir-parede', { rotulo: 'medir a parede' })}
      ${linhaComDuvida(html`<p class="medir-passo-texto mudo pequeno">Meça na parede ou no chão onde está a referência.</p>`, 'medir-piso', { rotulo: 'medir o piso' })}`,
    opcoes: html`<div class="medir-botoes">
        ${botao({ rotulo: 'Distância', acao: 'medir-distancia', tipo: 'secundario', desligado: foto.medidas.length >= MAXIMO_DE_MEDIDAS })}
        ${botao({ rotulo: 'Área', acao: 'medir-area', tipo: 'secundario', desligado: foto.medidas.length >= MAXIMO_DE_MEDIDAS })}
      </div>
      <p class="mudo pequeno" data-referencia-usada>Referência: ${nomeDaReferencia(foto)}${girar && r.trocarLados ? ' · girada' : ''}</p>
      ${htmlDoLado(def, r)}
      ${girar ? html`<p class="mudo pequeno" data-explica-girar>${TEXTO_DOS_LADOS}</p>` : ''}
      <div class="medir-botoes">${girar ? botao({ rotulo: 'Girar a referência', acao: 'girar-referencia', tipo: 'texto' }) : ''}${trocar}</div>`,
  };
}

/**
 * Como aproximar e andar pela foto sem marcar ponto. No celular: dois dedos (o primeiro dedo de uma pinça não marca
 * nada). Com mouse: a roda aproxima onde está a seta.
 */
function dicaDosDedos() {
  return html`<p class="medir-passo-texto mudo pequeno" data-dica-dos-dedos>${eToque() ? TEXTO_DOIS_DEDOS : TEXTO_DA_RODA}</p>`;
}

function eToque() {
  try {
    return typeof matchMedia !== 'function' || matchMedia('(pointer: coarse)').matches || !matchMedia('(pointer: fine)').matches;
  } catch {
    return true;
  }
}

/** A referência está pequena na tela para o dedo: o que fazer. */
function textoDeAproximar(jeito) {
  const quais = jeito === 'dois-pontos' ? 'as pontas' : 'os cantos';
  return eToque()
    ? `Aproxime a foto com dois dedos para marcar ${quais}.`
    : `Aproxime a foto com a roda do mouse ou com o botão "Aproximar" para marcar ${quais}.`;
}

/**
 * Os pontos da referência estão perto demais na tela para o dedo acertar (menos de 44 px entre dois deles, na escala de
 * agora), ou o núcleo recusou a referência por ser pequena demais: a tela pede para aproximar a foto.
 */
function precisaAproximar(foto, calculo) {
  if (calculo && calculo.recusa && calculo.recusa.motivo === 'referencia-minuscula') return true;
  const escala = foto.vista && foto.vista.escala;
  const pontos = foto.referencia.pontos;
  if (!(escala > 0) || pontos.length < 2) return false;
  for (let i = 0; i < pontos.length; i += 1) {
    for (let j = i + 1; j < pontos.length; j += 1) {
      if (Math.hypot(pontos[i].x - pontos[j].x, pontos[i].y - pontos[j].y) * escala < PERTO_NA_TELA) return true;
    }
  }
  return false;
}

/** Referência que aceita 4 cantos e 2 pontas (folha, cartão, azulejo, "outra"): os dois jeitos, com o texto do escolhido. */
function htmlDosJeitos(def, r) {
  if (!def || !Array.isArray(def.jeitos) || def.jeitos.length < 2) return '';
  const jeitoTexto = base.jeitos[r.jeito] && base.jeitos[r.jeito].texto;
  return html`<div class="medir-botoes" role="group" aria-label="Como marcar" data-jeitos>${def.jeitos.map((j) => html`<button class="medir-foto-chip" type="button" data-acao="trocar-jeito" data-jeito="${j}" aria-pressed="${j === r.jeito ? 'true' : 'false'}">${(base.jeitos[j] && base.jeitos[j].nome) || j}</button>`)}</div>
    ${jeitoTexto ? html`<p class="medir-passo-texto mudo pequeno" data-texto-do-jeito>${jeitoTexto}</p>` : ''}`;
}

/** Os dois lados de uma referência de tamanho fixo (folha, cartão), do maior para o menor. */
function ladosFixos(def) {
  const t = def && def.informa === 'nao' && def.tamanho;
  if (!t || !Number.isFinite(t.largura) || !Number.isFinite(t.altura)) return null;
  return { maior: Math.max(t.largura, t.altura), menor: Math.min(t.largura, t.altura) };
}

/** Folha ou cartão com 2 pontas: qual lado foi marcado (o comprido, de começo). */
function htmlDoLado(def, r) {
  const lados = r.jeito === 'dois-pontos' ? ladosFixos(def) : null;
  if (!lados) return '';
  const atual = r.tamanho && Number.isFinite(r.tamanho.comprimento) ? r.tamanho.comprimento : lados.maior;
  const chip = (lado, rotulo, cm) => html`<button class="medir-foto-chip" type="button" data-acao="lado-da-referencia" data-lado="${lado}" aria-pressed="${Math.abs(atual - cm) < 0.01 ? 'true' : 'false'}">${rotulo} (${numero(cm)} cm)</button>`;
  return html`<p class="medir-passo-texto pequeno" data-pergunta-do-lado>${def.perguntaDoisPontos || 'Qual lado você marcou?'}</p>
    <div class="medir-botoes" role="group" aria-label="Lado marcado" data-lado-marcado>${chip('maior', 'Lado comprido', lados.maior)}${chip('menor', 'Lado curto', lados.menor)}</div>`;
}

/** A pergunta "deitada ou em pé?": o que cada resposta quer dizer, na foto. */
const TEXTO_DA_POSICAO = 'Deitada: o lado comprido vai de um lado ao outro da foto. Em pé: vai de baixo para cima. No chão, em pé é o lado comprido apontando para longe.';
const DESENHO_DEITADA = cru('<svg class="medir-posicao-desenho" viewBox="0 0 48 32" aria-hidden="true" focusable="false"><rect x="5" y="8" width="38" height="16" rx="1.5"/></svg>');
const DESENHO_EM_PE = cru('<svg class="medir-posicao-desenho" viewBox="0 0 48 32" aria-hidden="true" focusable="false"><rect x="16" y="2" width="16" height="28" rx="1.5"/></svg>');

/** "3 pontos · ≈ 2,40 m²" enquanto marca (o valor só quando o núcleo já mede). */
function textoDaContagem(marcando, parcial) {
  const n = marcando.pontos.length;
  const t = textosDe(parcial);
  return `${n === 1 ? '1 ponto' : `${n} pontos`}${t ? ` · ≈ ${t.valor}` : ''}`;
}

function htmlDoAjuste(foto) {
  const alvo = pontoEscolhido(foto);
  if (!alvo) return '';
  return html`<p class="medir-ajuste-texto" data-ponto-escolhido>Ponto escolhido: ${alvo.nome}. As setas mexem um pouquinho.</p>
    ${botaoIcone({ rotulo: 'Mexer para a esquerda', icone: 'voltar', acao: 'mexer-ponto', dados: { dx: -1, dy: 0 } })}
    <span class="medir-seta-cima">${botaoIcone({ rotulo: 'Mexer para cima', icone: 'avancar', acao: 'mexer-ponto', dados: { dx: 0, dy: -1 } })}</span>
    <span class="medir-seta-baixo">${botaoIcone({ rotulo: 'Mexer para baixo', icone: 'avancar', acao: 'mexer-ponto', dados: { dx: 0, dy: 1 } })}</span>
    ${botaoIcone({ rotulo: 'Mexer para a direita', icone: 'avancar', acao: 'mexer-ponto', dados: { dx: 1, dy: 0 } })}
    ${botao({ rotulo: 'Pronto', acao: 'soltar-ponto', tipo: 'texto' })}`;
}

function htmlDosAvisos(foto, calculo) {
  // "Deitada ou em pé?": o passo já pergunta, o aviso igual não se repete embaixo.
  const avisos = calculo.avisos.filter((a) => !(a && a.tipo === 'posicao-duvidosa' && calculo.cal && calculo.cal.perguntar));
  for (const m of foto.medidas) {
    const r = calculo.medidas.get(m.id);
    if (r && r.ok && Array.isArray(r.avisos)) for (const a of r.avisos) avisos.push(a);
  }
  if (calculo.marcando && calculo.marcando.ok && Array.isArray(calculo.marcando.avisos)) avisos.push(...calculo.marcando.avisos);
  const vistos = new Set();
  const unicos = avisos.filter((a) => a && typeof a.texto === 'string' && a.texto && (vistos.has(a.texto) ? false : vistos.add(a.texto)));
  return html`${unicos.map((a) => html`<div data-aviso-da-medida="${String(a.tipo || 'aviso')}">${nota({ tipo: 'alerta', texto: a.texto })}</div>`)}`;
}

function htmlDaLista(foto, calculo) {
  if (faseDa(foto, calculo) !== 'medir') return '';
  if (!foto.medidas.length) return html`<p class="mudo pequeno" data-sem-medidas>Nenhuma medida ainda. Toque em "Distância" ou "Área".</p>`;
  return secao('Medidas desta foto', html`<ul class="medir-lista" data-lista-de-medidas>${foto.medidas.map((m, i) => {
    const r = calculo.medidas.get(m.id);
    const t = textosDe(r);
    // Para quem confere (e para os testes): valor e margem como o núcleo deu, em cm (distância) ou cm² (área).
    // metodo: 'escala' (2 pontas), 'perspectiva' ou 'de-frente' (4 cantos; o núcleo fica com a menor margem).
    const numeros = t ? cru(` data-valor="${String(r.valor)}" data-margem="${String(r.margem)}" data-metodo="${N.METODOS.includes(r.metodo) ? r.metodo : ''}"`) : '';
    return html`<li><button class="medir-item" type="button" data-acao="abrir-medida" data-medida="${m.id}" data-tipo="${m.tipo}" data-recusada="${t ? 'nao' : 'sim'}"${numeros}>
      <span class="medir-item-marca" aria-hidden="true">${i + 1}</span>
      <span class="medir-item-meio"><span class="medir-item-nome" data-nome-da-medida>${m.nome}</span><span class="medir-item-sub" data-faixa-da-medida>${t ? t.faixa : motivoDe(r)}</span></span>
      ${t ? html`<span class="medir-item-valor"><strong data-valor-da-medida>≈ ${t.valor}</strong><span data-margem-da-medida>${t.margem}</span></span>` : ''}
    </button></li>`;
  })}</ul>`);
}

function htmlDoFim(foto, calculo, onde) {
  const algumaMedida = foto.medidas.some((m) => textosDe(calculo.medidas.get(m.id)));
  if (faseDa(foto, calculo) !== 'medir' || !algumaMedida) return '';
  const guardada = Boolean(foto.docId) && !foto.mudou;
  const podeGuardar = Boolean(onde && onde.id && onde.guarda && onde.guarda.ok);
  const abertas = onde && onde.todas ? onde.todas.filter((x) => x.obra.situacao !== 'fechada') : [];
  const linhaDaObra = onde && onde.obra
    ? html`<div class="medir-obra" data-obra-da-medicao="${onde.id}"><p><span class="mudo">Obra:</span> <strong>${onde.obra.nome || 'Obra sem nome'}</strong></p>${!onde.fixa && abertas.length > 1 ? botao({ rotulo: 'Trocar', acao: 'trocar-obra-da-medicao', tipo: 'texto' }) : ''}</div>`
    : '';
  return html`<div data-aviso-aproximada>${linhaComDuvida(nota({ tipo: 'alerta', texto: N.AVISO_APROXIMADA }), 'medir-trena', { rotulo: 'medir com a trena' })}</div>
    ${linhaDaObra}
    ${guardada ? html`<div data-guardada>${nota({ tipo: 'ok', texto: 'Guardada na obra.' })}</div>` : ''}
    ${!podeGuardar && onde ? html`<p class="mudo pequeno" data-por-que-nao-guarda>${(onde.guarda && onde.guarda.texto) || 'Abra uma obra para guardar.'}</p>` : ''}
    ${acaoPrincipal(html`<div class="medir-botoes">
      ${podeGuardar && !guardada ? botao({ rotulo: 'Guardar na obra', acao: 'guardar-na-obra', icone: 'certo', largo: true }) : ''}
      ${botao({ rotulo: 'Mandar', acao: 'mandar', icone: 'compartilhar', tipo: podeGuardar && !guardada ? 'secundario' : 'primario', largo: true })}
    </div>`)}
    ${maisOpcoes(html`<div class="acoes">
      ${botao({ rotulo: 'Tirar esta foto da medição', acao: 'tirar-da-medicao', tipo: 'secundario', largo: true })}
      ${foto.docId ? botao({ rotulo: 'Apagar da obra', acao: 'apagar-da-obra', tipo: 'perigo', largo: true }) : ''}
      ${botao({ rotulo: 'Como fotografar', acao: 'como-fotografar', tipo: 'texto', largo: true })}
    </div>`)}`;
}

async function telaDoTrabalho(tela) {
  const { ctx, t } = tela;
  const onde = await obraDoTrabalho(t);
  tela.onde = onde;
  const foto = fotoAtual(t);
  const calculo = calcular(foto, base);
  const passo = htmlDoPasso(foto, calculo);
  ctx.mostrar(html`<div class="pilha medir" data-medir="trabalho" data-fase="${faseDa(foto, calculo)}">
    <div class="medir-fotos" data-medir-fotos role="group" aria-label="Fotos desta medição"${t.abrindo ? cru(' aria-busy="true"') : ''}>${htmlDasFotos(t)}</div>
    ${htmlDoProgresso(t)}
    <section class="medir-passo" data-medir-passo aria-live="polite">${passo.topo}</section>
    <div class="medir-moldura" data-medir-moldura>
      <div class="medir-quadro" data-medir-quadro>
        <canvas class="medir-tela" data-medir-tela tabindex="0" role="img" aria-label="Foto para medir. Toque para marcar os pontos; as setas do teclado mexem o ponto escolhido."></canvas>
      </div>
      <canvas class="medir-lupa" data-medir-lupa width="${LUPA}" height="${LUPA}" aria-hidden="true" hidden></canvas>
    </div>
    <div class="medir-ferramentas" data-medir-ferramentas>
      ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
      ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
      ${botao({ rotulo: 'Ver inteira', acao: 'ver-inteira', tipo: 'texto' })}
      <span class="medir-desfazer">${botao({ rotulo: 'Desfazer', acao: 'desfazer', icone: 'voltar', tipo: 'secundario', desligado: !foto.pilha.length })}</span>
    </div>
    <div class="medir-ajuste" data-medir-ajuste${pontoEscolhido(foto) ? '' : cru(' hidden')}>${htmlDoAjuste(foto)}</div>
    <div class="medir-opcoes" data-medir-opcoes>${passo.opcoes}</div>
    <div class="pilha-p" data-medir-avisos>${htmlDosAvisos(foto, calculo)}</div>
    <div data-medir-lista>${htmlDaLista(foto, calculo)}</div>
    <div class="pilha-p" data-medir-fim>${htmlDoFim(foto, calculo, onde)}</div>
  </div>`);
  ligarTrabalho(tela);
  return null;
}

// ───────────── o ponto escolhido ─────────────

let escolhido = null; // { foto: chave, grupo: 'referencia'|'marcando'|<id da medida>, indice }

function listaDoGrupo(foto, grupo) {
  if (grupo === 'referencia') return foto.referencia.pontos;
  if (grupo === 'marcando') return foto.marcando ? foto.marcando.pontos : null;
  const m = foto.medidas.find((x) => x.id === grupo);
  return m ? m.pontos : null;
}

function pontoEscolhido(foto) {
  if (!escolhido || !foto || escolhido.foto !== foto.chave) return null;
  const lista = listaDoGrupo(foto, escolhido.grupo);
  if (!lista || !lista[escolhido.indice]) return null;
  const n = escolhido.indice + 1;
  let nome;
  if (escolhido.grupo === 'referencia') nome = `${foto.referencia.jeito === 'dois-pontos' ? 'ponta' : 'canto'} ${n} da referência`;
  else if (escolhido.grupo === 'marcando') nome = `ponto ${n} da medida nova`;
  else {
    const m = foto.medidas.find((x) => x.id === escolhido.grupo);
    nome = `ponto ${n} de "${m.nome}"`;
  }
  return { ponto: lista[escolhido.indice], nome };
}

// ───────────── ligações ─────────────

function ligarTrabalho(tela) {
  const { ctx, t } = tela;
  const raiz = ctx.raiz;
  const foto = () => fotoAtual(t);
  const quadro = ligarQuadro(raiz.querySelector('[data-medir-moldura]'), {
    foto,
    aoMexer: () => atualizarContagem(),
    aoSoltar: () => pintar(),
  });
  ctx.aoSair(() => {
    quadro.desligar();
    if (t.repintar === pintar) t.repintar = null;
  });
  tela.quadro = quadro;

  // Redesenha só os pedaços que mudam (a foto e o zoom continuam onde estavam).
  function pintar() {
    const f = foto();
    if (!f) {
      ctx.atualizar();
      return;
    }
    const calculo = calcular(f, base);
    const pedaco = (seletor, conteudo) => {
      const el = raiz.querySelector(seletor);
      if (el) el.innerHTML = conteudo.toString();
      return el;
    };
    const medir = raiz.querySelector('[data-medir]');
    if (medir) medir.dataset.fase = faseDa(f, calculo);
    pedaco('[data-medir-fotos]', htmlDasFotos(t));
    const passo = htmlDoPasso(f, calculo);
    pedaco('[data-medir-passo]', passo.topo);
    pedaco('[data-medir-opcoes]', passo.opcoes);
    const ajuste = pedaco('[data-medir-ajuste]', htmlDoAjuste(f));
    if (ajuste) ajuste.hidden = !pontoEscolhido(f);
    pedaco('[data-medir-avisos]', htmlDosAvisos(f, calculo));
    pedaco('[data-medir-lista]', htmlDaLista(f, calculo));
    pedaco('[data-medir-fim]', htmlDoFim(f, calculo, tela.onde));
    const desfazerBotao = raiz.querySelector('[data-acao="desfazer"]');
    if (desfazerBotao) desfazerBotao.disabled = !f.pilha.length;
    const fotos = raiz.querySelector('[data-medir-fotos]');
    if (fotos) {
      if (t.abrindo) fotos.setAttribute('aria-busy', 'true');
      else fotos.removeAttribute('aria-busy');
    }
    quadro.desenhar();
  }
  tela.pintar = pintar;
  // As fotos que ainda abrem (pegarArquivos) entram na lista desta tela.
  t.repintar = pintar;

  function atualizarContagem() {
    // Durante o arraste só a contagem muda (o resto espera o dedo sair).
    const f = foto();
    const el = raiz.querySelector('[data-contagem]');
    if (!f || !el || !f.marcando) return;
    el.textContent = textoDaContagem(f.marcando, calcular(f, base).marcando);
  }

  const mudarEPintar = (fn) => {
    const f = foto();
    if (!f) return;
    fn(f);
    pintar();
  };

  ligarOrigens(tela, tela.onde);
  ctx.acoes({
    'trocar-foto': (el) => {
      const i = Number(el.dataset.indice);
      if (!Number.isInteger(i) || i < 0 || i >= t.fotos.length || i === t.atual) return;
      t.atual = i;
      escolhido = null;
      ctx.atualizar();
    },
    'mais-uma-foto': () => maisUmaFoto(tela),
    'como-fotografar': () => abrirComoFotografar(),
    'escolher-referencia': (el) => mudarEPintar((f) => {
      const def = base.porChave.get(el.dataset.referencia);
      if (!def) return;
      lembrar(f);
      // Tamanho fixo (folha, cartão): não pergunta. A porta pede para confirmar; régua, azulejo e "outra", o tamanho.
      const fixo = def.informa === 'nao' ? N.tamanhoDaReferencia(def, undefined, def.jeitos[0]) : null;
      f.referencia = {
        ...referenciaVazia(),
        tipo: def.chave,
        jeito: def.jeitos[0],
        tamanho: fixo && fixo.ok ? fixo.tamanho : null,
        confirmada: Boolean(fixo && fixo.ok),
      };
      f.marcando = null;
      escolhido = null;
    }),
    'trocar-jeito': (el) => mudarEPintar((f) => {
      const def = base.porChave.get(f.referencia.tipo);
      const jeito = el.dataset.jeito;
      if (!def || !def.jeitos.includes(jeito) || f.referencia.jeito === jeito) return;
      lembrar(f);
      // Tamanho fixo (folha, cartão): o outro jeito já vem com o tamanho (2 pontas: o lado comprido, até a pessoa dizer
      // o outro). Os outros pedem o tamanho de novo (com 2 pontas é um lado; com 4 cantos, largura e altura).
      const fixo = def.informa === 'nao' ? N.tamanhoDaReferencia(def, undefined, jeito) : null;
      f.referencia = {
        ...referenciaVazia(),
        tipo: def.chave,
        jeito,
        tamanho: fixo && fixo.ok ? fixo.tamanho : null,
        confirmada: Boolean(fixo && fixo.ok),
      };
      escolhido = null;
    }),
    'lado-da-referencia': (el) => mudarEPintar((f) => {
      const def = base.porChave.get(f.referencia.tipo);
      if (!def || f.referencia.jeito !== 'dois-pontos' || !ladosFixos(def)) return;
      const t2 = N.tamanhoDaReferencia(def, { lado: el.dataset.lado === 'menor' ? 'menor' : 'maior' }, 'dois-pontos');
      if (!t2.ok || (f.referencia.tamanho && f.referencia.tamanho.comprimento === t2.tamanho.comprimento)) return;
      lembrar(f);
      f.referencia = { ...f.referencia, tamanho: t2.tamanho, confirmada: true };
    }),
    'dizer-posicao': (el) => mudarEPintar((f) => {
      const posicao = el.dataset.posicao;
      if (!N.POSICOES.includes(posicao) || f.referencia.jeito !== 'quatro-cantos') return;
      lembrar(f);
      // A resposta da pessoa vale: o "girar" de antes sai.
      f.referencia = { ...f.referencia, posicao, trocarLados: false };
    }),
    'tamanho-comum': (el) => {
      const form = raiz.querySelector('form[data-acao="confirmar-tamanho"]');
      if (!form) return;
      if (form.elements.largura && el.dataset.largura) form.elements.largura.value = numero(Number(el.dataset.largura));
      if (form.elements.altura && el.dataset.altura) form.elements.altura.value = numero(Number(el.dataset.altura));
      if (form.elements.comprimento && el.dataset.comprimento) form.elements.comprimento.value = numero(Number(el.dataset.comprimento));
      const erro = form.querySelector('[data-erro-do-tamanho]');
      if (erro) erro.hidden = true;
    },
    'confirmar-tamanho': (form, evento, valores) => {
      const f = foto();
      const def = f && base.porChave.get(f.referencia.tipo);
      if (!def) return;
      const dois = f.referencia.jeito === 'dois-pontos';
      // O núcleo lê o número ("29,7", "1.000", "80 cm") e confere com o mínimo e o máximo da referência.
      const informado = dois ? { comprimento: valores.comprimento || '' } : { largura: valores.largura || '', altura: valores.altura || '' };
      const lido = N.tamanhoDaReferencia(def, informado, f.referencia.jeito);
      const erro = form.querySelector('[data-erro-do-tamanho]');
      if (!lido.ok) {
        const minimo = Number.isFinite(def.minimo) ? def.minimo : 1;
        const maximo = Number.isFinite(def.maximo) ? def.maximo : 1000;
        erro.textContent = `${lido.texto} Use de ${numero(minimo)} a ${numero(maximo)} cm.`;
        erro.hidden = false;
        const vazio = (v) => !String(v || '').trim();
        focar(dois ? form.elements.comprimento : (vazio(valores.largura) || lerNumero(valores.largura) === null ? form.elements.largura : form.elements.altura));
        return;
      }
      lembrar(f);
      f.referencia = { ...f.referencia, tamanho: lido.tamanho, confirmada: true };
      pintar();
    },
    'trocar-referencia': () => mudarEPintar((f) => {
      lembrar(f);
      f.referencia = referenciaVazia();
      f.marcando = null;
      escolhido = null;
    }),
    'marcar-de-novo': () => mudarEPintar((f) => {
      if (!f.referencia.pontos.length) return;
      lembrar(f);
      f.referencia = { ...f.referencia, pontos: [], trocarLados: false, posicao: null };
      escolhido = null;
    }),
    'girar-referencia': () => mudarEPintar((f) => {
      if (f.referencia.jeito !== 'quatro-cantos') return;
      lembrar(f);
      f.referencia = { ...f.referencia, trocarLados: !f.referencia.trocarLados };
      aviso(f.referencia.trocarLados ? 'Referência girada: a largura e a altura trocaram de lado.' : 'A referência voltou para a posição de antes.', { tipo: 'info' });
    }),
    'medir-distancia': () => mudarEPintar((f) => comecarMedida(f, 'distancia')),
    'medir-area': () => mudarEPintar((f) => comecarMedida(f, 'area')),
    'fechar-area': () => mudarEPintar((f) => {
      if (!f.marcando || f.marcando.tipo !== 'area' || f.marcando.pontos.length < 3) return;
      // Área que o núcleo não aceita (linhas que se cruzam, pontos em linha) não fecha: mostra o motivo.
      const r = calcular(f, base).marcando;
      if (!r || !r.ok) {
        aviso(motivoDe(r), { tipo: 'erro' });
        return;
      }
      lembrar(f);
      terminarMedida(f);
    }),
    'cancelar-marcacao': () => mudarEPintar((f) => {
      if (!f.marcando) return;
      lembrar(f);
      f.marcando = null;
      escolhido = null;
    }),
    desfazer: () => mudarEPintar((f) => {
      desfazer(f);
      escolhido = null;
    }),
    // Depois do zoom, o passo repinta (a dica de aproximar some quando a referência já está grande na tela).
    aproximar: () => {
      quadro.aproximar();
      pintar();
    },
    afastar: () => {
      quadro.afastar();
      pintar();
    },
    'ver-inteira': () => {
      quadro.ajustar();
      pintar();
    },
    'mexer-ponto': (el) => {
      quadro.mexerEscolhido(Number(el.dataset.dx) || 0, Number(el.dataset.dy) || 0);
      pintar();
    },
    'soltar-ponto': () => {
      escolhido = null;
      pintar();
    },
    'abrir-medida': (el) => abrirMedida(tela, el.dataset.medida),
    'guardar-na-obra': () => guardarNaObra(tela),
    mandar: () => mandar(tela),
    'trocar-obra-da-medicao': async () => {
      const abertas = (tela.onde.todas || []).filter((x) => x.obra.situacao !== 'fechada');
      const id = await escolherObra({ todas: abertas, atualId: tela.onde.id, novaObra: false, texto: 'A medição vai ser guardada na obra escolhida.' });
      if (!id || id === 'nova-obra') return;
      t.obra = id;
      tela.onde = await obraDoTrabalho(t);
      pintar();
    },
    'tirar-da-medicao': () => tirarDaMedicao(tela),
    'apagar-da-obra': () => apagarDaObra(tela),
  });
}

function comecarMedida(foto, tipo) {
  if (faseDa(foto, calcularSoAReferencia(foto)) !== 'medir' || foto.medidas.length >= MAXIMO_DE_MEDIDAS) return;
  lembrar(foto);
  foto.marcando = { tipo, pontos: [] };
  escolhido = null;
}

/** A medida marcada entra na lista (distância com 2 pontos; área com 3 ou mais). */
function terminarMedida(foto) {
  const m = foto.marcando;
  if (!m) return null;
  const precisa = m.tipo === 'area' ? 3 : 2;
  if (m.pontos.length < precisa) return null;
  const nova = { id: idDeMedida(foto), tipo: m.tipo, nome: nomePadrao(foto, m.tipo), pontos: m.pontos.map((p) => comEscala(p, p.escala)) };
  foto.medidas.push(nova);
  foto.marcando = null;
  escolhido = null;
  return nova;
}

/** "Mais uma foto": câmera, galeria ou fotos da obra (cada botão abre a escolha dentro do próprio toque). */
function maisUmaFoto(tela) {
  const { ctx, t } = tela;
  if (t.abrindo) {
    aviso('Espere as fotos abrirem.', { tipo: 'info' });
    return;
  }
  if (t.fotos.length >= MAXIMO_DE_FOTOS) {
    aviso(`Cabem ${MAXIMO_DE_FOTOS} fotos numa medição. Guarde e comece outra.`, { tipo: 'erro' });
    return;
  }
  const onde = tela.onde || {};
  const depois = (ok) => {
    if (!ok) return;
    t.atual = t.fotos.length - 1;
    escolhido = null;
    ctx.atualizar();
  };
  const f = folha({
    titulo: 'Mais uma foto',
    conteudo: html`<div class="acoes" data-folha-mais-uma-foto>
      ${botao({ rotulo: 'Tirar foto', acao: 'folha-tirar', icone: 'camera', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Escolher da galeria', acao: 'folha-galeria', icone: 'pilhaDeFotos', tipo: 'secundario', largo: true })}
      ${onde.ve ? botao({ rotulo: 'Fotos da obra', acao: 'folha-obra', icone: 'filme', tipo: 'secundario', largo: true }) : ''}
    </div>`,
    acoes: {
      'folha-tirar': () => {
        const pedido = pegarArquivos(tela, { camera: true });
        f.fechar(null);
        return pedido.then(depois);
      },
      'folha-galeria': () => {
        const pedido = pegarArquivos(tela, { varios: true });
        f.fechar(null);
        return pedido.then(depois);
      },
      'folha-obra': () => {
        f.fechar(null);
        return escolherDaObra(tela, onde).then(depois);
      },
    },
  });
}

/** Tocar numa medida: renomear, usar na calculadora, ajustar os pontos ou apagar. */
function abrirMedida(tela, id) {
  const foto = fotoAtual(tela.t);
  const m = foto && foto.medidas.find((x) => x.id === id);
  if (!m) return;
  const r = calcular(foto, base).medidas.get(m.id);
  const t = textosDe(r);
  const valor = t ? valorParaCalculadora(r) : null;
  const f = folha({
    titulo: m.nome,
    conteudo: html`<div class="pilha-p" data-folha-da-medida="${m.id}">
      ${t ? html`<p class="folha-texto"><strong>≈ ${t.valor}</strong> <span class="mudo">(${t.margem})</span></p><p class="mudo pequeno">${t.faixa}.</p><p class="mudo pequeno">${N.AVISO_APROXIMADA}</p>` : html`<p class="folha-texto">${motivoDe(r)}</p>`}
      <div class="acoes">
        ${botao({ rotulo: 'Renomear', acao: 'renomear-medida', icone: 'lapis', tipo: 'secundario', largo: true })}
        ${valor && CALCULADORA_LE_A_MEDIDA ? botao({ rotulo: 'Usar na calculadora', acao: 'usar-na-calculadora', icone: 'calculadora', tipo: 'secundario', largo: true }) : ''}
        ${botao({ rotulo: 'Ajustar os pontos', acao: 'ajustar-pontos', tipo: 'secundario', largo: true })}
        ${botao({ rotulo: 'Apagar a medida', acao: 'apagar-medida', icone: 'lixeira', tipo: 'perigo', largo: true })}
      </div>
    </div>`,
    acoes: {
      'renomear-medida': async () => {
        f.fechar(null);
        const novo = await perguntar({ titulo: 'Nome da medida', rotulo: 'Como chamar esta medida?', valor: m.nome, exemplo: 'Ex.: parede da sala', dica: `Até ${NOME_MAXIMO} letras.` });
        if (novo === null) return;
        const nome = limparNome(novo);
        if (!nome || nome === m.nome) return;
        lembrar(foto);
        m.nome = nome;
        tela.pintar();
      },
      'usar-na-calculadora': () => {
        f.fechar(null);
        if (!CALCULADORA_LE_A_MEDIDA || !separarParaCalculadora(valor)) return;
        // A calculadora (tela inicial) pega a medida ao abrir, põe no campo certo (área ou comprimento) e diz onde.
        location.hash = '#inicio';
      },
      'ajustar-pontos': () => {
        f.fechar(null);
        escolhido = { foto: foto.chave, grupo: m.id, indice: 0 };
        tela.pintar();
        tela.quadro.mostrarEscolhido();
      },
      'apagar-medida': async () => {
        f.fechar(null);
        const sim = await confirmar({ titulo: 'Apagar esta medida?', texto: `"${m.nome}" sai da lista. "Desfazer" traz de volta.`, sim: 'Apagar', nao: 'Voltar', perigo: true });
        if (!sim) return;
        lembrar(foto);
        foto.medidas = foto.medidas.filter((x) => x.id !== m.id);
        escolhido = null;
        tela.pintar();
      },
    },
  });
}

async function tirarDaMedicao(tela) {
  const { ctx, t } = tela;
  const foto = fotoAtual(t);
  if (!foto) return;
  if (foto.mudou && foto.medidas.length) {
    const sim = await confirmar({ titulo: 'Tirar esta foto da medição?', texto: 'O que não foi guardado nesta foto se perde.', sim: 'Tirar a foto', nao: 'Voltar', perigo: true });
    if (!sim) return;
  }
  soltarFoto(foto);
  t.fotos.splice(t.atual, 1);
  t.atual = Math.max(0, Math.min(t.atual, t.fotos.length - 1));
  escolhido = null;
  if (!t.fotos.length && tela.id) {
    trabalhos.delete(tela.chave);
    ctx.ir(ROTA_DE_MEDIR);
    return;
  }
  ctx.atualizar();
}

// ───────────── guardar, apagar e mandar ─────────────

/**
 * O documento que vai para a coleção medidasDaFoto: o registro do núcleo (referência, tamanho, pontos e medidas com o
 * valor e a margem já arredondados, em cm ou cm²) mais a obra, a foto e quem guardou. As medidas são refeitas pelos
 * pontos sempre que a foto abre; o valor guardado é só para quem lê a lista.
 */
function documentoDaFoto(foto, calculo, obraId, quem) {
  const registro = N.registroDaMedicao(calculo.cal, foto.medidas.map((m) => ({ nome: m.nome, tipo: m.tipo, pontos: m.pontos })));
  if (!registro) return null;
  return {
    ...(foto.docId ? { id: foto.docId } : {}),
    obra: obraId,
    foto: foto.fotoId || null,
    arquivo: foto.arquivo,
    ...registro,
    quem: quem.id,
    quemNome: quem.nome,
    quando: tempo.agora(),
  };
}

async function guardarNaObra(tela) {
  const { t } = tela;
  const foto = fotoAtual(t);
  if (!foto) return;
  const onde = await obraDoTrabalho(t);
  tela.onde = onde;
  if (!onde.id) {
    aviso('Crie ou abra uma obra para guardar.', { tipo: 'erro' });
    return;
  }
  // A porta confere na hora do toque (papel, permissões ligadas, obra fechada).
  if (!onde.guarda || !onde.guarda.ok) {
    aviso((onde.guarda && onde.guarda.texto) || 'Você não pode guardar nesta obra.', { tipo: 'erro' });
    tela.pintar();
    return;
  }
  const calculo = calcular(foto, base);
  if (!calculo.pronta) {
    aviso('Marque a referência antes de guardar.', { tipo: 'erro' });
    return;
  }
  // A foto vai do jeito que está (reduzida e limpa, sem os desenhos). Foto da obra ou já guardada: o mesmo arquivo.
  if (!foto.arquivo) {
    if (!foto.blob) {
      aviso('Não deu para guardar esta foto. Tire de novo.', { tipo: 'erro' });
      return;
    }
    foto.arquivo = await dados.gravarArquivo(foto.blob, { nome: 'foto para medir.jpg' });
  }
  const a = onde.perm && onde.perm.atuante;
  const quem = {
    id: (a && a.membro && a.membro.id) || (onde.perm && onde.perm.conta && onde.perm.conta.id) || null,
    nome: (a && a.nome) || (onde.perm && onde.perm.conta && onde.perm.conta.nome) || '',
  };
  const doc = documentoDaFoto(foto, calculo, onde.id, quem);
  if (!doc) {
    aviso('Marque a referência antes de guardar.', { tipo: 'erro' });
    return;
  }
  const deFora = foto.medidas.length - doc.medidas.length;
  const historico = {
    obra: onde.id,
    quem: quem.id,
    quemNome: quem.nome,
    papel: onde.perm ? onde.perm.papel : null,
    acao: foto.docId ? 'medidas-da-foto-alteradas' : 'medidas-da-foto-guardadas',
    alvo: '',
    quando: tempo.agora(),
  };
  const [gravado] = await dados.gravarVarios([{ colecao: COLECAO_DAS_MEDIDAS, doc }, { colecao: 'historico', doc: { ...historico } }]);
  foto.docId = gravado.id;
  foto.obra = onde.id;
  foto.blob = null; // já está no aparelho, no arquivo guardado
  foto.mudou = false;
  if (!t.obra) t.obra = onde.id;
  const nomeDaObra = onde.obra && onde.obra.nome ? ` ${onde.obra.nome}` : '';
  aviso(deFora > 0
    ? `Guardada na obra${nomeDaObra}. ${deFora === 1 ? '1 medida com problema ficou' : `${deFora} medidas com problema ficaram`} de fora.`
    : `Guardada na obra${nomeDaObra}.`, { tipo: deFora > 0 ? 'info' : 'ok' });
  tela.pintar();
}

async function apagarDaObra(tela) {
  const { ctx, t } = tela;
  const foto = fotoAtual(t);
  if (!foto || !foto.docId) return;
  const acesso = await acessoNaObra(foto.obra);
  if (!acesso.guarda.ok) {
    aviso(acesso.guarda.texto || 'Você não pode apagar nesta obra.', { tipo: 'erro' });
    return;
  }
  const sim = await confirmar({ titulo: 'Apagar as medidas desta foto da obra?', texto: foto.fotoId ? 'A foto da obra continua; só as medidas saem.' : 'As medidas e a foto desta medição saem da obra.', sim: 'Apagar', nao: 'Voltar', perigo: true });
  if (!sim) return;
  if (foto.fotoId) {
    // Foto da galeria da obra: ela continua lá; só a medição sai.
    await dados.remover(COLECAO_DAS_MEDIDAS, foto.docId);
  } else {
    // A foto foi gravada só para esta medição: sai do aparelho (e do backup) junto com as medidas. O registro removido
    // fica sem o arquivo. Se outra medição ainda usa o mesmo arquivo, ele fica.
    const arquivo = foto.arquivo;
    await dados.remover(COLECAO_DAS_MEDIDAS, foto.docId, { esvaziar: ['arquivo'] });
    if (dados.idValido(arquivo)) {
      const [outras, daGaleria] = await Promise.all([
        dados.listar(COLECAO_DAS_MEDIDAS, { onde: (d) => d && !d.removido && d.arquivo === arquivo }),
        dados.listar('fotos', { onde: (d) => d && !d.removido && d.arquivo === arquivo }),
      ]);
      if (!outras.length && !daGaleria.length) await dados.apagarArquivo(arquivo);
    }
    foto.arquivo = null;
  }
  aviso('Apagada da obra.', { tipo: 'ok' });
  soltarFoto(foto);
  t.fotos.splice(t.atual, 1);
  t.atual = Math.max(0, Math.min(t.atual, t.fotos.length - 1));
  escolhido = null;
  if (!t.fotos.length) {
    trabalhos.delete(tela.chave);
    ctx.ir(ROTA_DE_MEDIR);
    return;
  }
  ctx.atualizar();
}

/** As linhas de texto da lista (para a imagem e para o texto que vai junto). */
function linhasDasMedidas(foto, calculo) {
  return foto.medidas.map((m, i) => {
    const t = textosDe(calculo.medidas.get(m.id));
    return t ? `${i + 1}. ${m.nome}: ${t.linha}` : null;
  }).filter(Boolean);
}

/** As medidas que deram certo, no jeito que o núcleo pede para montar o texto de mandar. */
function itensParaMandar(foto, calculo) {
  return foto.medidas.map((m) => ({ nome: m.nome, resultado: calculo.medidas.get(m.id) })).filter((x) => textosDe(x.resultado));
}

async function mandar(tela) {
  const { t } = tela;
  const prontas = t.fotos.map((f, i) => ({ f, i, calculo: calcular(f, base) })).filter((x) => x.calculo.pronta && itensParaMandar(x.f, x.calculo).length);
  if (!prontas.length) {
    aviso('Marque uma medida antes de mandar.', { tipo: 'erro' });
    return;
  }
  if (prontas.length === 1) {
    await mandarUma(prontas[0]);
    return;
  }
  // Várias fotos: uma folha com um botão para cada uma (cada envio precisa do próprio toque).
  const f = folha({
    titulo: 'Mandar as fotos com as medidas',
    conteudo: html`<div class="acoes" data-folha-mandar>
      <p class="folha-texto">Cada foto sai como uma imagem com as medidas desenhadas.</p>
      ${prontas.map((x) => botao({ rotulo: `Mandar a foto ${x.i + 1}`, acao: 'mandar-uma', icone: 'compartilhar', tipo: 'secundario', largo: true, dados: { indice: x.i } }))}
    </div>`,
    acoes: {
      'mandar-uma': (el) => {
        const x = prontas.find((p) => String(p.i) === el.dataset.indice);
        return x ? mandarUma(x) : null;
      },
    },
  });
  return f;
}

async function mandarUma({ f, i, calculo }) {
  const blob = await imagemComMedidas(f, calculo);
  if (!blob) {
    aviso('Não deu para montar a imagem. Tente de novo.', { tipo: 'erro' });
    return;
  }
  // Só as medidas e o aviso: sem nome de pessoa nem de obra (o núcleo monta o texto).
  const r = await entregarArquivo({
    blob,
    nome: `medidas-da-foto-${i + 1}.jpg`,
    titulo: 'Medidas da foto',
    texto: N.textoParaMandar(itensParaMandar(f, calculo), NOME_DO_APP),
  });
  if (r.como === 'compartilhado') aviso('Pronto. A imagem foi mandada.', { tipo: 'ok' });
  else if (r.como === 'baixado') aviso('A imagem foi baixada neste aparelho.', { tipo: 'ok' });
}

// ───────────────────────── o desenho (tela, lupa e imagem para mandar) ─────────────────────────

function coresDoDesenho() {
  return {
    referencia: cor('--fiada', 'brown'),
    medida: cor('--trena', 'gold'),
    contorno: cor('--trena-marca', 'black'),
    claro: cor('--painel', 'white'),
    texto: cor('--texto', 'black'),
    escolhido: cor('--foco', 'blue'),
    fundo: cor('--painel-2', 'gray'),
    fonte: cor('--fonte-texto', 'sans-serif'),
  };
}

/** Cantos em volta (para desenhar o contorno da referência): na ordem do núcleo (N.ordenarCantos) ou como vieram. */
function cantosEmVolta(pontos, doNucleo) {
  if (Array.isArray(doNucleo) && doNucleo.length === pontos.length) return doNucleo;
  const ordem = N.ordenarCantos(pontos);
  return ordem.ok ? ordem.cantos : pontos;
}

function centroDe(pontos) {
  return { x: pontos.reduce((s, p) => s + p.x, 0) / pontos.length, y: pontos.reduce((s, p) => s + p.y, 0) / pontos.length };
}

/**
 * Referência de 4 cantos pronta: o tamanho que o núcleo usou em cada lado (cal.lados, na ordem de cal.pontos), para a
 * pessoa ver qual lado ficou com a largura e qual com a altura e, se estiver trocado, usar "Girar a referência".
 * Um lado de cada par de lados opostos (o mais comprido na foto, onde o número cabe melhor): dois lados vizinhos.
 * Nada de conta aqui: o número é o do núcleo, só escrito com vírgula.
 * @returns {{indice: number, de: {x:number,y:number}, ate: {x:number,y:number}, cm: number, texto: string}[]}
 */
function ladosComTamanho(calculo) {
  const cal = calculo && calculo.pronta ? calculo.cal : null;
  // Enquanto o app pergunta "deitada ou em pé?", nenhum lado tem tamanho escrito (seria um palpite).
  if (!cal || cal.perguntar === true || cal.jeito !== 'quatro-cantos' || !Array.isArray(cal.pontos) || cal.pontos.length !== 4 || !Array.isArray(cal.lados) || cal.lados.length !== 4) return [];
  const p = cal.pontos;
  const lado = (k) => {
    const de = p[k];
    const ate = p[(k + 1) % 4];
    return { indice: k, de, ate, cm: cal.lados[k], px: Math.hypot(ate.x - de.x, ate.y - de.y) };
  };
  const doPar = (a, b) => {
    const la = lado(a);
    const lb = lado(b);
    return lb.px > la.px ? lb : la;
  };
  return [doPar(0, 2), doPar(1, 3)]
    .filter((l) => Number.isFinite(l.cm) && l.cm > 0)
    .map((l) => ({ indice: l.indice, de: { x: l.de.x, y: l.de.y }, ate: { x: l.ate.x, y: l.ate.y }, cm: l.cm, texto: `${numero(l.cm)} cm` }));
}

/**
 * Desenha a referência, as medidas e os pontos sobre a foto.
 * @param {CanvasRenderingContext2D} c já sem transformação (pixels de saída)
 * @param {(p: {x:number,y:number}) => {x:number,y:number}} paraTela da foto para o desenho
 * @param {{k: number, escolhido?: object|null, nomes?: boolean}} o k: escala dos traços e letras
 */
function desenharMarcas(c, foto, calculo, paraTela, cores, o) {
  const k = o.k;
  const traco = (pontos, fechado, corDoTraco, largura, tracejado = false) => {
    if (pontos.length < 2) return;
    c.beginPath();
    pontos.forEach((p, i) => {
      const s = paraTela(p);
      if (i === 0) c.moveTo(s.x, s.y);
      else c.lineTo(s.x, s.y);
    });
    if (fechado) c.closePath();
    c.setLineDash(tracejado ? [6 * k, 5 * k] : []);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.strokeStyle = cores.contorno;
    c.lineWidth = largura + 3 * k;
    c.stroke();
    c.strokeStyle = corDoTraco;
    c.lineWidth = largura;
    c.stroke();
    c.setLineDash([]);
  };
  const preencher = (pontos, corDoFundo) => {
    if (pontos.length < 3) return;
    c.beginPath();
    pontos.forEach((p, i) => {
      const s = paraTela(p);
      if (i === 0) c.moveTo(s.x, s.y);
      else c.lineTo(s.x, s.y);
    });
    c.closePath();
    c.globalAlpha = 0.22;
    c.fillStyle = corDoFundo;
    c.fill();
    c.globalAlpha = 1;
  };
  const pontas = (a, b, corDoTraco) => {
    // Os risquinhos nas pontas de uma distância (como numa cota).
    const sa = paraTela(a);
    const sb = paraTela(b);
    const dx = sb.x - sa.x;
    const dy = sb.y - sa.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = (-dy / d) * 8 * k;
    const ny = (dx / d) * 8 * k;
    for (const s of [sa, sb]) {
      c.beginPath();
      c.moveTo(s.x - nx, s.y - ny);
      c.lineTo(s.x + nx, s.y + ny);
      c.strokeStyle = cores.contorno;
      c.lineWidth = 5 * k;
      c.stroke();
      c.strokeStyle = corDoTraco;
      c.lineWidth = 2.5 * k;
      c.stroke();
    }
  };
  const etiqueta = (centro, texto, numeroDaMedida) => {
    const s = paraTela(centro);
    const tamanho = 13 * k;
    c.font = `700 ${tamanho}px ${cores.fonte}`;
    const largura = Math.min(c.measureText(texto).width, 260 * k);
    const raio = 10 * k;
    const alto = tamanho + 10 * k;
    const total = (numeroDaMedida ? raio * 2 + 4 * k : 0) + largura + 12 * k;
    let x = s.x - total / 2;
    const y = s.y - alto / 2;
    c.globalAlpha = 0.92;
    c.fillStyle = cores.claro;
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(x, y, total, alto, 6 * k);
    else c.rect(x, y, total, alto);
    c.fill();
    c.globalAlpha = 1;
    if (numeroDaMedida) {
      c.fillStyle = cores.medida;
      c.beginPath();
      c.arc(x + 4 * k + raio, s.y, raio * 0.9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = cores.contorno;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(numeroDaMedida), x + 4 * k + raio, s.y + 0.5 * k);
      x += raio * 2 + 4 * k;
    }
    c.fillStyle = cores.texto;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.fillText(texto, x + 6 * k, s.y + 0.5 * k, 260 * k);
  };
  // O tamanho de um lado da referência, do lado de fora do contorno, no meio do lado (fillText: texto, nunca HTML).
  const etiquetaDoLado = (lado, centroDaReferencia) => {
    const a = paraTela(lado.de);
    const b = paraTela(lado.ate);
    const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    let nx = -dy / d;
    let ny = dx / d;
    const dentro = paraTela(centroDaReferencia);
    if (nx * (dentro.x - meio.x) + ny * (dentro.y - meio.y) > 0) {
      nx = -nx;
      ny = -ny;
    }
    const tamanho = 12 * k;
    c.font = `700 ${tamanho}px ${cores.fonte}`;
    const largura = c.measureText(lado.texto).width + 10 * k;
    const alto = tamanho + 8 * k;
    // Longe do lado o bastante para a caixa não cobrir o contorno, seja o lado deitado ou em pé.
    const afastar = Math.abs(nx) * (largura / 2) + Math.abs(ny) * (alto / 2) + 5 * k;
    let x = meio.x + nx * afastar - largura / 2;
    let y = meio.y + ny * afastar - alto / 2;
    if (o.limites) {
      x = Math.min(Math.max(x, 2 * k), Math.max(2 * k, o.limites.largura - largura - 2 * k));
      y = Math.min(Math.max(y, 2 * k), Math.max(2 * k, o.limites.altura - alto - 2 * k));
    }
    c.globalAlpha = 0.94;
    c.fillStyle = cores.claro;
    c.beginPath();
    if (typeof c.roundRect === 'function') c.roundRect(x, y, largura, alto, 5 * k);
    else c.rect(x, y, largura, alto);
    c.fill();
    c.globalAlpha = 1;
    c.lineWidth = 2 * k;
    c.strokeStyle = cores.referencia;
    c.stroke();
    c.fillStyle = cores.texto;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(lado.texto, x + largura / 2, y + alto / 2 + 0.5 * k);
  };
  const bolinha = (p, corDoPonto, destaque) => {
    const s = paraTela(p);
    c.beginPath();
    c.arc(s.x, s.y, (destaque ? RAIO_DO_PONTO + 3 : RAIO_DO_PONTO) * k, 0, Math.PI * 2);
    c.fillStyle = corDoPonto;
    c.fill();
    c.lineWidth = 2.5 * k;
    c.strokeStyle = destaque ? cores.escolhido : cores.contorno;
    c.stroke();
    c.beginPath();
    c.arc(s.x, s.y, 1.6 * k, 0, Math.PI * 2);
    c.fillStyle = cores.contorno;
    c.fill();
  };

  // Referência.
  const r = foto.referencia;
  if (r.pontos.length) {
    if (r.jeito === 'dois-pontos') {
      traco(r.pontos, false, cores.referencia, 3 * k);
      if (r.pontos.length === 2) pontas(r.pontos[0], r.pontos[1], cores.referencia);
    } else if (r.pontos.length === 4) {
      const volta = cantosEmVolta(r.pontos, calculo.cantos);
      preencher(volta, cores.referencia);
      traco(volta, true, cores.referencia, 3 * k);
    } else {
      traco(r.pontos, false, cores.referencia, 2 * k, true);
    }
  }
  // Duas passadas: primeiro todos os traços (referência, medidas e a medida em andamento), depois os nomes e números,
  // por cima de tudo. Assim o traço de uma medida nunca cobre o número de outra (na tela e na imagem de "Mandar").
  const etiquetas = [];
  // Medidas.
  foto.medidas.forEach((m, i) => {
    const t = textosDe(calculo.medidas.get(m.id));
    if (m.tipo === 'area') {
      preencher(m.pontos, cores.medida);
      traco(m.pontos, true, cores.medida, 3.5 * k);
    } else {
      traco(m.pontos, false, cores.medida, 3.5 * k);
      if (m.pontos.length === 2) pontas(m.pontos[0], m.pontos[1], cores.medida);
    }
    // Nome e número entram no desenho como texto (fillText), nunca como HTML.
    const texto = t ? (o.nomes ? `${m.nome}: ≈ ${t.valor}` : `≈ ${t.valor}`) : (o.nomes ? m.nome : '?');
    etiquetas.push(() => etiqueta(N.pontoDoRotulo(m.tipo, m.pontos) || centroDe(m.pontos), texto, i + 1));
  });
  // Medida em andamento.
  if (foto.marcando && foto.marcando.pontos.length) {
    traco(foto.marcando.pontos, false, cores.medida, 3 * k, true);
    const parcial = textosDe(calculo.marcando);
    const em = foto.marcando;
    if (parcial) etiquetas.push(() => etiqueta(N.pontoDoRotulo(em.tipo, em.pontos) || centroDe(em.pontos), `≈ ${parcial.valor}`, 0));
  }
  // Segunda passada: os números.
  for (const desenharEtiqueta of etiquetas) desenharEtiqueta();
  // O tamanho usado em cada lado da referência de 4 cantos (na tela e na imagem de "Mandar"; na lupa, não).
  if (o.lados !== false && r.pontos.length === 4) {
    const lados = ladosComTamanho(calculo);
    if (lados.length) {
      const centro = centroDe(calculo.cal.pontos);
      for (const lado of lados) etiquetaDoLado(lado, centro);
    }
  }
  // Pontos (só na tela: a imagem que vai em "Mandar" fica só com as linhas).
  if (o.pontos !== false) {
    const alvo = o.escolhido;
    r.pontos.forEach((p, i) => bolinha(p, cores.referencia, Boolean(alvo && alvo.grupo === 'referencia' && alvo.indice === i)));
    foto.medidas.forEach((m) => m.pontos.forEach((p, i) => bolinha(p, cores.medida, Boolean(alvo && alvo.grupo === m.id && alvo.indice === i))));
    if (foto.marcando) foto.marcando.pontos.forEach((p, i) => bolinha(p, cores.medida, Boolean(alvo && alvo.grupo === 'marcando' && alvo.indice === i)));
  }
}

/**
 * A imagem que vai em "Mandar": a foto, as linhas, os números e os nomes, e embaixo a lista com o aviso.
 * Gerada no aparelho (canvas → JPEG novo): nada escondido da foto original vai junto.
 * @returns {Promise<Blob|null>}
 */
async function imagemComMedidas(foto, calculo) {
  if (!foto.imagem) return null;
  const cores = coresDoDesenho();
  const W = foto.largura;
  const H = foto.altura;
  const k = Math.max(1, Math.max(W, H) / 700);
  const letra = Math.round(15 * k);
  const entre = Math.round(letra * 1.45);
  const margem = Math.round(16 * k);
  try {
    if (document.fonts && typeof document.fonts.load === 'function') await document.fonts.load(`700 ${letra}px ${cores.fonte}`);
  } catch { /* segue com a letra que houver */ }
  const medidor = document.createElement('canvas').getContext('2d');
  medidor.font = `600 ${letra}px ${cores.fonte}`;
  const quebrar = (texto) => {
    const palavras = String(texto).split(' ');
    const linhas = [];
    let linha = '';
    for (const p of palavras) {
      const teste = linha ? `${linha} ${p}` : p;
      if (medidor.measureText(teste).width > W - margem * 2 && linha) {
        linhas.push(linha);
        linha = p;
      } else linha = teste;
    }
    if (linha) linhas.push(linha);
    return linhas;
  };
  const texto = [
    ...linhasDasMedidas(foto, calculo).flatMap(quebrar),
    ...quebrar(`Referência: ${nomeDaReferencia(foto)}.`),
    ...quebrar(N.AVISO_APROXIMADA),
  ];
  const rodape = margem * 2 + entre * texto.length;
  const tela = document.createElement('canvas');
  tela.width = W;
  tela.height = H + rodape;
  const c = tela.getContext('2d');
  c.fillStyle = cores.claro;
  c.fillRect(0, 0, tela.width, tela.height);
  c.drawImage(foto.imagem, 0, 0, W, H);
  desenharMarcas(c, foto, calculo, (p) => p, cores, { k, nomes: true, pontos: false, limites: { largura: W, altura: H } });
  c.fillStyle = cores.texto;
  c.textAlign = 'left';
  c.textBaseline = 'top';
  const fortes = linhasDasMedidas(foto, calculo).flatMap(quebrar).length;
  texto.forEach((linha, i) => {
    c.font = `${i < fortes ? 700 : 500} ${letra}px ${cores.fonte}`;
    c.fillText(linha, margem, H + margem + i * entre, W - margem * 2);
  });
  const blob = await new Promise((resolver) => tela.toBlob(resolver, 'image/jpeg', QUALIDADE));
  tela.width = 1;
  tela.height = 1;
  return blob;
}

// ───────────────────────── o quadro: a foto, os toques, o zoom e a lupa ─────────────────────────

/**
 * Liga o quadro da foto.
 * Um dedo: num ponto, arrasta o ponto (com a lupa); fora dos pontos, marca um ponto novo quando o passo pede (e já
 * arrasta, com a lupa), ou anda pela foto aproximada. Dois dedos: aproximam e andam, sem marcar nada: quando o segundo
 * dedo chega, o que o primeiro fez sai (o ponto novo some; o ponto arrastado volta para onde estava). Roda do mouse:
 * aproxima. Teclado (com o quadro escolhido): as setas mexem o ponto escolhido (Shift: 10 pontos de cada vez); + e −
 * aproximam.
 * @returns {{desenhar: Function, ajustar: Function, aproximar: Function, afastar: Function, mexerEscolhido: Function,
 *   mostrarEscolhido: Function, desligar: Function}}
 */
function ligarQuadro(moldura, o) {
  const caixa = moldura.querySelector('[data-medir-quadro]');
  const tela = moldura.querySelector('[data-medir-tela]');
  const lupa = moldura.querySelector('[data-medir-lupa]');
  const c = tela.getContext('2d');
  const cl = lupa.getContext('2d');
  const vista = { escala: 1, x: 0, y: 0, ajuste: 1, largura: 0, altura: 0 };
  const dedos = new Map();
  let gesto = null; // { tipo: 'ponto'|'andar'|'pinca', … }
  let houvePinca = false; // desde que o primeiro dedo desceu, chegou um segundo (o fim repinta a tela)
  let pedido = 0;
  let desligado = false;
  let dpr = 1;
  // Quando o último dedo (ou caneta) saiu da foto: o clique que o celular manda depois disso não vale (veja
  // CLIQUE_FANTASMA_MS).
  let soltouODedoEm = 0;

  const foto = () => o.foto();
  const paraTela = (p) => ({ x: p.x * vista.escala + vista.x, y: p.y * vista.escala + vista.y });
  const daTela = (s) => ({ x: (s.x - vista.x) / vista.escala, y: (s.y - vista.y) / vista.escala });
  const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
  // Ponto dentro da foto. Sem arredondar: com a referência pequena, um décimo de pixel já muda a medida (o núcleo
  // arredonda só ao guardar).
  const naFoto = (p, f) => ({ x: limitar(p.x, 0, f.largura), y: limitar(p.y, 0, f.altura) });

  function medirCaixa() {
    const f = foto();
    const largura = caixa.clientWidth || 300;
    const proporcao = f ? f.altura / f.largura : 0.75;
    const maximo = Math.max(240, Math.round((window.innerHeight || 700) * 0.62));
    const altura = Math.round(limitar(largura * proporcao, 180, maximo));
    if (caixa.style.height !== `${altura}px`) caixa.style.height = `${altura}px`;
    dpr = Math.min(3, window.devicePixelRatio || 1);
    vista.largura = largura;
    vista.altura = altura;
    const lw = Math.round(largura * dpr);
    const lh = Math.round(altura * dpr);
    if (tela.width !== lw || tela.height !== lh) {
      tela.width = lw;
      tela.height = lh;
    }
    if (lupa.width !== Math.round(LUPA * dpr)) {
      lupa.width = Math.round(LUPA * dpr);
      lupa.height = Math.round(LUPA * dpr);
    }
  }

  function escalaDeAjuste() {
    const f = foto();
    if (!f) return 1;
    return Math.min(vista.largura / f.largura, vista.altura / f.altura);
  }

  function prender() {
    const f = foto();
    if (!f) return;
    vista.ajuste = escalaDeAjuste();
    vista.escala = limitar(vista.escala, vista.ajuste, vista.ajuste * APROXIMAR_ATE);
    const lv = f.largura * vista.escala;
    const av = f.altura * vista.escala;
    vista.x = lv <= vista.largura ? (vista.largura - lv) / 2 : limitar(vista.x, vista.largura - lv, 0);
    vista.y = av <= vista.altura ? (vista.altura - av) / 2 : limitar(vista.y, vista.altura - av, 0);
    // Os testes (e quem quiser conferir) leem a vista: escala e deslocamento em pixels da tela.
    tela.dataset.escala = String(vista.escala);
    tela.dataset.x = String(vista.x);
    tela.dataset.y = String(vista.y);
    tela.dataset.largura = String(f.largura);
    tela.dataset.altura = String(f.altura);
    f.vista = { escala: vista.escala, escalaRelativa: vista.escala / vista.ajuste, cx: (vista.largura / 2 - vista.x) / vista.escala, cy: (vista.altura / 2 - vista.y) / vista.escala };
  }

  function ajustar() {
    vista.escala = escalaDeAjuste();
    prender();
    desenhar();
  }

  function zoom(fator, sx = vista.largura / 2, sy = vista.altura / 2) {
    const antes = daTela({ x: sx, y: sy });
    vista.escala = limitar(vista.escala * fator, vista.ajuste, vista.ajuste * APROXIMAR_ATE);
    vista.x = sx - antes.x * vista.escala;
    vista.y = sy - antes.y * vista.escala;
    prender();
    desenhar();
  }

  function desenhar() {
    if (pedido || desligado) return;
    pedido = requestAnimationFrame(() => {
      pedido = 0;
      pintarAgora();
    });
  }

  function pintarAgora() {
    const f = foto();
    if (!f || desligado) return;
    const cores = coresDoDesenho();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = cores.fundo;
    c.fillRect(0, 0, tela.width, tela.height);
    if (f.imagem) {
      c.setTransform(dpr * vista.escala, 0, 0, dpr * vista.escala, dpr * vista.x, dpr * vista.y);
      c.imageSmoothingQuality = 'high';
      c.drawImage(f.imagem, 0, 0, f.largura, f.altura);
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const calculo = calcular(f, base);
    desenharMarcas(c, f, calculo, paraTela, cores, { k: 1, escolhido: escolhido && escolhido.foto === f.chave ? escolhido : null, limites: { largura: vista.largura, altura: vista.altura } });
    tela.dataset.pontosDaReferencia = String(f.referencia.pontos.length);
    tela.dataset.medidas = String(f.medidas.length);
    // Para quem confere (e para os testes): os lados da referência com o tamanho escrito no desenho, em pixels da foto.
    const lados = f.referencia.pontos.length === 4 ? ladosComTamanho(calculo) : [];
    if (lados.length) tela.dataset.ladosDaReferencia = JSON.stringify(lados.map((l) => ({ de: l.de, ate: l.ate, texto: l.texto })));
    else delete tela.dataset.ladosDaReferencia;
    if (gesto && gesto.tipo === 'ponto') pintarLupa(f, calculo, cores);
  }

  function pintarLupa(f, calculo, cores) {
    const alvo = listaDoGrupo(f, gesto.grupo);
    const p = alvo && alvo[gesto.indice];
    if (!p) return;
    const aumento = limitar(vista.escala * AUMENTO_DA_LUPA, 0.5, 8);
    const meio = LUPA / 2;
    cl.setTransform(1, 0, 0, 1, 0, 0);
    cl.fillStyle = cores.fundo;
    cl.fillRect(0, 0, lupa.width, lupa.height);
    cl.setTransform(dpr * aumento, 0, 0, dpr * aumento, dpr * (meio - p.x * aumento), dpr * (meio - p.y * aumento));
    if (f.imagem) cl.drawImage(f.imagem, 0, 0, f.largura, f.altura);
    cl.setTransform(dpr, 0, 0, dpr, 0, 0);
    const daLupa = (q) => ({ x: meio + (q.x - p.x) * aumento, y: meio + (q.y - p.y) * aumento });
    desenharMarcas(cl, f, calculo, daLupa, cores, { k: 0.8, escolhido: null, pontos: false, lados: false });
    // A mira: duas linhas com um vão no meio, para o ponto ficar à vista.
    cl.lineWidth = 3;
    cl.strokeStyle = cores.claro;
    const mira = () => {
      cl.beginPath();
      cl.moveTo(meio - 18, meio); cl.lineTo(meio - 5, meio);
      cl.moveTo(meio + 5, meio); cl.lineTo(meio + 18, meio);
      cl.moveTo(meio, meio - 18); cl.lineTo(meio, meio - 5);
      cl.moveTo(meio, meio + 5); cl.lineTo(meio, meio + 18);
      cl.stroke();
    };
    mira();
    cl.lineWidth = 1.5;
    cl.strokeStyle = cores.contorno;
    mira();
    // Posição: acima do dedo; perto do alto, ao lado.
    const s = paraTela(p);
    let lx = s.x - LUPA / 2;
    let ly = s.y - LUPA / 2 - LUPA_ACIMA_DO_DEDO;
    // Sairia pelo alto da janela: vai para o lado do dedo.
    if (tela.getBoundingClientRect().top + ly < 4) {
      ly = s.y - LUPA / 2;
      lx = s.x > vista.largura / 2 ? s.x - LUPA - 44 : s.x + 44;
    }
    lx = limitar(lx, 0, Math.max(0, vista.largura - LUPA));
    lupa.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly + caixa.offsetTop)}px)`;
    lupa.hidden = false;
  }

  function esconderLupa() {
    lupa.hidden = true;
  }

  function posicao(evento) {
    const r = tela.getBoundingClientRect();
    return { x: evento.clientX - r.left, y: evento.clientY - r.top };
  }

  /** O ponto mais perto do dedo (dentro do raio do toque), só dos grupos dados (todos, sem a lista). */
  function acharPonto(f, s, grupos = null, raio = RAIO_DO_TOQUE) {
    let melhor = null;
    const olhar = (grupo, lista) => {
      if (grupos && !grupos.includes(grupo)) return;
      lista.forEach((p, indice) => {
        const t = paraTela(p);
        const d = Math.hypot(t.x - s.x, t.y - s.y);
        if (d <= raio && (!melhor || d < melhor.d)) melhor = { grupo, indice, d };
      });
    };
    olhar('referencia', f.referencia.pontos);
    f.medidas.forEach((m) => olhar(m.id, m.pontos));
    if (f.marcando) olhar('marcando', f.marcando.pontos);
    return melhor;
  }

  /** Que pontos o dedo pode arrastar agora: marcando uma medida, só os dela; marcando a referência, só os dela. */
  function gruposQueMexem(f) {
    if (f.marcando) return ['marcando'];
    if (faseDa(f) !== 'medir') return ['referencia'];
    return null;
  }

  /** O passo pede um ponto novo agora? Para onde ele vai. */
  function pedePontoNovo(f) {
    const fase = faseDa(f);
    if (fase === 'referencia') return f.referencia.pontos.length < pontosDoJeito(f.referencia.jeito) ? 'referencia' : null;
    if (fase === 'medir' && f.marcando) {
      if (f.marcando.tipo === 'distancia' && f.marcando.pontos.length >= 2) return null;
      if (f.marcando.tipo === 'area' && f.marcando.pontos.length >= N.MAXIMO_DE_PONTOS) return null;
      return 'marcando';
    }
    return null;
  }

  /** Dois dedos na foto: começa (ou recomeça, quando um terceiro saiu) a pinça com os dois que estão nela. */
  function comecarPinca() {
    const [a, b] = [...dedos.values()];
    gesto = { tipo: 'pinca', distancia: Math.hypot(a.x - b.x, a.y - b.y) || 1, escala: vista.escala, meio: daTela({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) };
    houvePinca = true;
    esconderLupa();
    caixa.dataset.arrastando = 'nao';
  }

  /**
   * O segundo dedo chegou enquanto o primeiro marcava ou arrastava um ponto: era o começo de uma pinça. O que o
   * primeiro dedo fez sai: o ponto novo some e o ponto arrastado volta para onde estava (e a pilha do "Desfazer" fica
   * como antes). Sem isso, o primeiro dedo da pinça deixava um ponto a mais na medida ou na referência.
   */
  function cancelarOPrimeiroDedo() {
    if (!gesto || gesto.tipo !== 'ponto') return;
    const f = foto();
    if (f && gesto.lembrou) cancelarGesto(f, gesto.mudouAntes);
    escolhido = gesto.escolhidoAntes;
  }

  function aoDescer(evento) {
    const f = foto();
    if (!f || (evento.pointerType === 'mouse' && evento.button !== 0)) return;
    evento.preventDefault();
    // Foco no quadro (para as setas do teclado) sem a página pular.
    if (document.activeElement !== tela) tela.focus({ preventScroll: true });
    try {
      tela.setPointerCapture(evento.pointerId);
    } catch { /* segue sem a captura */ }
    const s = posicao(evento);
    if (!dedos.size) houvePinca = false;
    dedos.set(evento.pointerId, s);
    if (dedos.size === 2) {
      // Dois dedos: aproximar e andar, sem marcar nada.
      cancelarOPrimeiroDedo();
      comecarPinca();
      desenhar();
      return;
    }
    if (dedos.size > 2) return;
    const para = pedePontoNovo(f);
    const achado = acharPonto(f, s, gruposQueMexem(f), para ? RAIO_COM_PONTO_NOVO : RAIO_DO_TOQUE);
    // Como estava antes deste dedo (para voltar, se ele for o primeiro de uma pinça).
    const antes = { mudouAntes: f.mudou, escolhidoAntes: escolhido };
    if (achado) {
      const p = listaDoGrupo(f, achado.grupo)[achado.indice];
      gesto = { tipo: 'ponto', grupo: achado.grupo, indice: achado.indice, inicio: s, ponto0: { x: p.x, y: p.y }, lembrou: false, novo: false, ...antes };
      escolhido = { foto: f.chave, grupo: achado.grupo, indice: achado.indice };
    } else {
      if (para) {
        lembrar(f);
        const lista = para === 'referencia' ? f.referencia.pontos : f.marcando.pontos;
        // Em cima de um ponto de outra medida: o ponto novo começa no mesmo lugar (canto em comum); o dedo ainda mexe.
        const vizinho = acharPonto(f, s, null, RAIO_COM_PONTO_NOVO);
        const outro = vizinho ? listaDoGrupo(f, vizinho.grupo)[vizinho.indice] : null;
        // Cada ponto leva a escala da vista (o zoom) de quando foi marcado: a margem do núcleo depende dela.
        lista.push(outro ? comEscala(outro, Number.isFinite(outro.escala) ? outro.escala : vista.escala) : comEscala(naFoto(daTela(s), f), vista.escala));
        const ponto0 = outro ? { x: outro.x, y: outro.y } : null;
        gesto = { tipo: 'ponto', grupo: para, indice: lista.length - 1, inicio: s, ponto0, lembrou: true, novo: !outro, ...antes };
        escolhido = { foto: f.chave, grupo: para, indice: lista.length - 1 };
      } else {
        gesto = { tipo: 'andar', inicio: s, x0: vista.x, y0: vista.y };
        return;
      }
    }
    caixa.dataset.arrastando = 'sim';
    desenhar();
  }

  function aoMover(evento) {
    if (!dedos.has(evento.pointerId) || !gesto) return;
    const f = foto();
    if (!f) return;
    const s = posicao(evento);
    dedos.set(evento.pointerId, s);
    if (gesto.tipo === 'pinca' && dedos.size >= 2) {
      const [a, b] = [...dedos.values()];
      const distancia = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      vista.escala = limitar(gesto.escala * (distancia / gesto.distancia), vista.ajuste, vista.ajuste * APROXIMAR_ATE);
      const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      vista.x = meio.x - gesto.meio.x * vista.escala;
      vista.y = meio.y - gesto.meio.y * vista.escala;
      prender();
      desenhar();
      return;
    }
    if (gesto.tipo === 'andar') {
      vista.x = gesto.x0 + (s.x - gesto.inicio.x);
      vista.y = gesto.y0 + (s.y - gesto.inicio.y);
      prender();
      desenhar();
      return;
    }
    if (gesto.tipo === 'ponto') {
      const lista = listaDoGrupo(f, gesto.grupo);
      if (!lista || !lista[gesto.indice]) return;
      if (gesto.novo) {
        // Ponto novo: segue o dedo.
        lista[gesto.indice] = comEscala(naFoto(daTela(s), f), vista.escala);
      } else {
        // Ponto que já existia: anda o quanto o dedo andou (não pula para baixo do dedo).
        if (!gesto.lembrou) {
          if (Math.hypot(s.x - gesto.inicio.x, s.y - gesto.inicio.y) < ANDOU) return;
          lembrar(f);
          gesto.lembrou = true;
        }
        lista[gesto.indice] = comEscala(naFoto({ x: gesto.ponto0.x + (s.x - gesto.inicio.x) / vista.escala, y: gesto.ponto0.y + (s.y - gesto.inicio.y) / vista.escala }, f), vista.escala);
      }
      desenhar();
      o.aoMexer();
    }
  }

  function lembrarDoDedo(evento) {
    if (evento.pointerType !== 'mouse') soltouODedoEm = performance.now();
  }

  /**
   * O "clique" que o celular manda depois do toque na foto cai onde o dedo estava; se a tela mudou (o 4º canto mudou o
   * passo), cai num botão. Clique que não veio do mouse nem do teclado logo depois do dedo sair da foto é ignorado.
   */
  function bloquearCliqueFantasma(evento) {
    if (!soltouODedoEm || performance.now() - soltouODedoEm > CLIQUE_FANTASMA_MS) return;
    if (evento.pointerType === 'mouse' || evento.detail === 0) return;
    const alvo = evento.target instanceof Element ? evento.target : null;
    if (!alvo || tela.contains(alvo) || !alvo.closest('button, a, summary, label, input, [data-acao]')) return;
    evento.preventDefault();
    evento.stopPropagation();
  }

  // Sem o clique de compatibilidade do toque na foto (o navegador não manda o "clique" depois do touchend).
  function aoTirarODedo(evento) {
    if (evento.cancelable) evento.preventDefault();
  }

  function aoSubir(evento) {
    if (!dedos.has(evento.pointerId)) return;
    lembrarDoDedo(evento);
    dedos.delete(evento.pointerId);
    try {
      tela.releasePointerCapture(evento.pointerId);
    } catch { /* já solto */ }
    if (dedos.size) {
      seguirComOsQueFicaram();
      return;
    }
    const era = gesto;
    gesto = null;
    esconderLupa();
    caixa.dataset.arrastando = 'nao';
    if (!era || era.tipo !== 'ponto') {
      // Fim da pinça (ou do andar que veio dela): repinta a contagem, o "Desfazer" e o resto do passo.
      if (houvePinca) o.aoSoltar();
      else desenhar();
      houvePinca = false;
      return;
    }
    houvePinca = false;
    const f = foto();
    if (f && era.grupo === 'marcando' && f.marcando && f.marcando.tipo === 'distancia' && f.marcando.pontos.length >= 2) terminarMedida(f);
    o.aoSoltar();
  }

  /** Saiu um dedo e ficaram outros: com dois, a pinça recomeça com eles; com um, ele anda pela foto (não marca). */
  function seguirComOsQueFicaram() {
    if (dedos.size >= 2) {
      comecarPinca();
      return;
    }
    const [s] = [...dedos.values()];
    gesto = { tipo: 'andar', inicio: s, x0: vista.x, y0: vista.y };
  }

  function aoCancelar(evento) {
    if (!dedos.has(evento.pointerId)) return;
    lembrarDoDedo(evento);
    dedos.delete(evento.pointerId);
    if (dedos.size) {
      seguirComOsQueFicaram();
      return;
    }
    gesto = null;
    houvePinca = false;
    esconderLupa();
    caixa.dataset.arrastando = 'nao';
    o.aoSoltar();
  }

  function aoRodar(evento) {
    if (!foto()) return;
    evento.preventDefault();
    const s = posicao(evento);
    zoom(evento.deltaY < 0 ? 1.15 : 1 / 1.15, s.x, s.y);
  }

  function mexerEscolhido(dx, dy) {
    const f = foto();
    if (!f) return false;
    const alvo = pontoEscolhido(f);
    if (!alvo) return false;
    lembrar(f);
    const lista = listaDoGrupo(f, escolhido.grupo);
    // As setas andam 1 pixel da foto: a escala de quando o ponto foi marcado continua valendo.
    lista[escolhido.indice] = comEscala(naFoto({ x: alvo.ponto.x + dx, y: alvo.ponto.y + dy }, f), alvo.ponto.escala);
    desenhar();
    return true;
  }

  function mostrarEscolhido() {
    const f = foto();
    const alvo = f && pontoEscolhido(f);
    if (!alvo) return;
    const s = paraTela(alvo.ponto);
    if (s.x < 0 || s.y < 0 || s.x > vista.largura || s.y > vista.altura) {
      vista.x += vista.largura / 2 - s.x;
      vista.y += vista.altura / 2 - s.y;
      prender();
    }
    desenhar();
  }

  function aoTeclar(evento) {
    const passo = evento.shiftKey ? 10 : 1;
    const setas = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] };
    if (setas[evento.key]) {
      if (mexerEscolhido(...setas[evento.key])) {
        evento.preventDefault();
        o.aoSoltar();
      }
      return;
    }
    if (evento.key === '+' || evento.key === '=') {
      evento.preventDefault();
      zoom(PASSO_DO_ZOOM);
    } else if (evento.key === '-') {
      evento.preventDefault();
      zoom(1 / PASSO_DO_ZOOM);
    }
  }

  tela.addEventListener('pointerdown', aoDescer);
  tela.addEventListener('pointermove', aoMover);
  tela.addEventListener('pointerup', aoSubir);
  tela.addEventListener('pointercancel', aoCancelar);
  tela.addEventListener('lostpointercapture', (evento) => { if (dedos.has(evento.pointerId)) aoSubir(evento); });
  tela.addEventListener('wheel', aoRodar, { passive: false });
  tela.addEventListener('keydown', aoTeclar);
  tela.addEventListener('contextmenu', (evento) => evento.preventDefault());
  tela.addEventListener('touchend', aoTirarODedo, { passive: false });
  document.addEventListener('click', bloquearCliqueFantasma, true);

  let observador = null;
  const aoMudarTamanho = () => {
    const f = foto();
    const relativa = vista.ajuste ? vista.escala / vista.ajuste : 1;
    const centro = daTela({ x: vista.largura / 2, y: vista.altura / 2 });
    medirCaixa();
    vista.ajuste = escalaDeAjuste();
    vista.escala = vista.ajuste * relativa;
    vista.x = vista.largura / 2 - centro.x * vista.escala;
    vista.y = vista.altura / 2 - centro.y * vista.escala;
    prender();
    if (f) pintarAgora();
  };
  if (typeof ResizeObserver === 'function') {
    let largura = 0;
    observador = new ResizeObserver(() => {
      if (caixa.clientWidth !== largura) {
        largura = caixa.clientWidth;
        aoMudarTamanho();
      }
    });
    observador.observe(caixa);
  }

  // Troca de tema (claro/escuro): as cores do desenho vêm de css/base.css, então redesenha.
  let temaObservado = null;
  if (typeof MutationObserver === 'function') {
    temaObservado = new MutationObserver(() => desenhar());
    temaObservado.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });
  }

  // Começo: a foto inteira (ou a vista de antes, quando a foto já estava aberta).
  medirCaixa();
  const f0 = foto();
  if (f0 && f0.vista) {
    vista.ajuste = escalaDeAjuste();
    vista.escala = vista.ajuste * f0.vista.escalaRelativa;
    vista.x = vista.largura / 2 - f0.vista.cx * vista.escala;
    vista.y = vista.altura / 2 - f0.vista.cy * vista.escala;
    prender();
  } else {
    vista.escala = escalaDeAjuste();
    prender();
  }
  pintarAgora();

  return {
    desenhar,
    ajustar,
    aproximar: () => zoom(PASSO_DO_ZOOM),
    afastar: () => zoom(1 / PASSO_DO_ZOOM),
    mexerEscolhido,
    mostrarEscolhido,
    desligar() {
      desligado = true;
      document.removeEventListener('click', bloquearCliqueFantasma, true);
      if (pedido) cancelAnimationFrame(pedido);
      if (observador) observador.disconnect();
      if (temaObservado) temaObservado.disconnect();
    },
  };
}

// ───────────────────────── rotas ─────────────────────────

export const rotas = [
  { padrao: /^medir$/, titulo: 'Medir pela foto', simulado: false, exemplo: false, render: renderMedir },
  { padrao: /^medir-([a-z0-9]+)$/, titulo: 'Medir pela foto', simulado: false, exemplo: false, render: renderMedirFoto },
];
