// Miolo da demonstração do espaço (desenho da Comunidade, seções 4.8 e 6): só sem servidor e com `mostrarExemplos`
// ligado na instalação. Responde as MESMAS rotas e as MESMAS formas do contrato (5.2 a 5.4), guardando tudo no store
// `demonstracao` do banco `goi-comunidade` deste aparelho, só da conta de agora.
//
// Como: um "servidor de mentira" pequeno (`chamar`, as rotas abaixo) atrás do mesmo miolo do servidor
// (`criarMioloDoServidor`). Assim a porta, a idempotência pela `chave` no corpo e as formas são exatamente as mesmas;
// a bateria de testes roda igual nos dois miolos.
//
// O que a demonstração mostra (seção 6):
// - os perfis, publicações, comentários e a conversa de `dados/comunidade-exemplo.json`, todos com `exemplo: true`
//   (a tela põe o selo "exemplo"); as fotos de exemplo são desenhos feitos aqui, com as cores do app;
// - o perfil (montar e mudar), a publicação e o comentário passam pela conferência automática
//   (js/nucleo/comunidade-checagem.js) e valem na hora, como no servidor (nada espera a equipe); um estado gravado
//   antes disso, com coisa "em análise", passa a valer ao ser lido (`publicarOQueEsperava`); o pedido de amizade a um
//   perfil de exemplo vira amizade com "Simular aceite" (`simularAprovacao`); numa conversa com perfil de exemplo,
//   "Simular resposta" (`simularResposta`) põe uma frase fixa;
// - denúncia e bloqueio funcionam (a tela diz o que aconteceria); a IA das fotos responde `{ avisos: [], demonstracao: true }`;
// - a abertura vem de `dados/comunidade-abertura-demo.json` (idade por declaração, só aqui).
//
// As regras de forma são as do núcleo (filtro de contato, valor e endereço; apelido; tipos; ordem; conversa). As que
// no servidor de verdade ficam só nele (palavras barradas, golpe, limites do dia, limiares) têm aqui uma versão fixa e
// pequena, só para a tela aparecer, sem copiar valores de verdade. Nunca se finge número: nada de contagem de pessoas,
// e "Mandou bem" de exemplo não existe.

import * as guarda from './guarda.js';
import { ErroDaComunidade } from './erro.js';
import { criarMioloDoServidor, conferirBlobDaFoto, CAMINHO, FORMATO_DO_ID, MAXIMOS_DA_FOTO, MAXIMO_DA_FOTO_DA_IA, TIPOS_DE_FOTO, TIPOS_DE_VIDEO, MAXIMO_DO_VIDEO, DURACAO_MAXIMA_DO_VIDEO } from './servidor.js';
import * as tempo from '../../tempo.js';
import * as comum from '../../nucleo/comunidade-comum.js';
import * as filtro from '../../nucleo/comunidade-filtro.js';
import * as nucleoPerfil from '../../nucleo/comunidade-perfil.js';
import * as tipos from '../../nucleo/comunidade-tipos.js';
import * as checagem from '../../nucleo/comunidade-checagem.js';
import * as nucleoOrdem from '../../nucleo/comunidade-ordem.js';
import * as nucleoAbertura from '../../nucleo/comunidade-abertura.js';
import * as nucleoConversa from '../../nucleo/comunidade-conversa.js';
import * as moderacao from '../../nucleo/comunidade-moderacao.js';
import * as entrada from '../../nucleo/comunidade-entrada.js';

/** A frase fixa de "Simular resposta" (textos-tela.md, `demo.resposta`). */
export const RESPOSTA_DE_EXEMPLO = 'Esta é uma resposta de exemplo.';

/** Versões das diretrizes e dos termos na demonstração. */
export const VERSOES = Object.freeze({ diretrizes: 1, termos: 1 });


/**
 * Os avisos da conversa na versão fixa e pequena da demonstração (desenho 7.7: as regras que ficam só no servidor têm
 * aqui uma versão só para mostrar a tela). Dinheiro adiantado ou pix acende "golpe"; zap, whats ou qualquer link acende
 * "chamou para fora". Não são as regras do servidor.
 */
const GOLPE_DA_DEMONSTRACAO = Object.freeze([/(^|[^a-z0-9])adiantad[oa]s?($|[^a-z0-9])/, /(^|[^a-z0-9])pix($|[^a-z0-9])/]);
const FORA_DA_DEMONSTRACAO = Object.freeze([
  /(^|[^a-z0-9])(zap|zapzap|whats|whatsapp|wpp)($|[^a-z0-9])/,
  /https?:\/\//,
  /(^|[^a-z0-9])www\./,
  /[a-z0-9-]\.(com|net|org|br|ly|me|io|app|site|link)($|[^a-z0-9])/,
]);

/**
 * Os dois avisos de uma mensagem de texto na demonstração.
 * @param {string} texto
 * @returns {{ avisoDeGolpe: boolean, chamouParaFora: boolean }}
 */
export function avisosDaDemonstracao(texto) {
  const t = String(texto || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
  return {
    avisoDeGolpe: GOLPE_DA_DEMONSTRACAO.some((r) => r.test(t)),
    chamouParaFora: FORA_DA_DEMONSTRACAO.some((r) => r.test(t)),
  };
}

const PARTE = 'demonstracao';
/** As abas do perfil (Interage leve: obras, pessoal e vídeos; trabalhos e tudo continuam valendo). */
const ABAS_DO_PERFIL = Object.freeze(['trabalhos', 'tudo', 'obras', 'pessoal', 'videos']);
/** Os tipos que entram em "Obras". */
const TIPOS_DE_OBRA = Object.freeze(['servico', 'trabalho', 'obra']);
const ID_DO_ESTADO = 'estado';
const VERSAO_DO_ESTADO = 1;
const DIA_MS = 86400000;
const LIMITE = 20;
/** Quantas publicações minhas do último dia vão no topo do Mural. */
const MINHAS_NOVAS = 3;
const MENSAGENS_POR_PAGINA = 30;
const DIAS_DA_ESPERA_DEPOIS_DE_APAGAR = 30;
const HORAS_DA_CHAVE = 24;
/** O arquivo de "Baixar o que eu publiquei" fica "preparando" este tempo depois do pedido (no servidor, demora mais). */
const PREPARA_EXPORTACAO_MS = 2000;
const HORAS_DA_EXPORTACAO_MS = 24 * 60 * 60 * 1000;
const USOS_DA_FOTO = Object.freeze(['perfil', 'publicacao', 'mensagem', 'historia']);
/** "Agora na obra": a história some 24 horas depois de criada. */
const HISTORIA_VALE_MS = DIA_MS;
const HORA_MS = 3600000;
const TAMANHOS_DA_FOTO = Object.freeze(['grande', 'mini']);
const ASSUNTOS_DO_CONTATO = Object.freeze(['idade', 'decisao', 'conta', 'outro']);
const SINAIS = Object.freeze(['visto', 'ver-menos-autor', 'ver-menos-tipo']);
const TIPOS_DE_MENSAGEM = Object.freeze(['texto', 'foto', 'cartao']);

// ───────────────────────── respostas e erros ─────────────────────────

function falha(status, codigo, extra = {}) {
  return Object.assign(new Error(codigo), { falhaLocal: true, status, codigo, extra });
}
const naoEncontrado = () => falha(404, 'nao-encontrado');
const invalido = (campo, motivo = 'invalido') => falha(422, 'campo-invalido', { campos: [{ campo, motivo }] });
const pedidoMalFeito = (campo) => falha(400, 'campo-invalido', { campo });
const ok = (json, status = 200) => ({ ok: true, status, json });

const ehObjeto = comum.ehObjeto;
const lista = comum.lista;
const ehId = (v) => typeof v === 'string' && FORMATO_DO_ID.test(v);
const texto = (v) => (typeof v === 'string' ? v : '');

/** A palavra ofensiva (a lista curta da conferência automática). Como no servidor, o trecho não volta. */
function semPalavraBarrada(campo, valor) {
  const achou = checagem.checarTexto(texto(valor), { golpe: false }).some((x) => x.motivo === 'ofensa');
  return achou ? { campo, motivo: 'palavra' } : null;
}

/** Golpe (pix, depósito, dinheiro adiantado) e chamar para conversar fora: 422 `texto-recusado` com o trecho. */
function semGolpe(pares) {
  const achados = [];
  for (const [campo, valor] of pares) {
    for (const x of checagem.checarTexto(texto(valor))) if (x.motivo === 'golpe' || x.motivo === 'fora') achados.push({ campo, trecho: x.trecho, motivo: x.motivo });
  }
  if (achados.length) throw falha(422, 'texto-recusado', { motivo: achados[0].motivo, campos: achados });
}

/**
 * Os textos passam pelo filtro de forma do núcleo e pela conferência automática (422 como o servidor). O comentário
 * e o perfil também passam pela de golpe; a conversa, não (ela tem os avisos próprios).
 */
function conferirTextos(pares, onde) {
  const marcados = [];
  for (const [campo, valor, ondeDoCampo] of pares) {
    for (const a of filtro.avisos(texto(valor), { onde: ondeDoCampo || onde })) marcados.push({ campo, trecho: a.trecho, motivo: a.motivo });
  }
  if (marcados.length) throw falha(422, filtro.codigoDoErro(marcados), { campos: marcados });
  if (onde === 'comentario' || onde === 'perfil') semGolpe(pares);
  const palavras = pares.map(([campo, valor]) => semPalavraBarrada(campo, valor)).filter(Boolean);
  if (palavras.length) throw falha(422, 'texto-ofensivo', { campos: palavras });
}

// ───────────────────────── desenhos das fotos de exemplo ─────────────────────────

/** Uma cor do app (variável de css/base.css), lida na hora; fora do navegador, a cor do texto. */
function corDoApp(nome) {
  try {
    const doc = globalThis.document;
    const v = doc && typeof globalThis.getComputedStyle === 'function'
      ? globalThis.getComputedStyle(doc.documentElement).getPropertyValue(nome).trim()
      : '';
    return /^[#a-zA-Z0-9(),.%\s-]{1,60}$/.test(v) ? v : 'currentColor';
  } catch {
    return 'currentColor';
  }
}

/** O desenho (SVG, sem texto e sem gente) de uma foto de exemplo, pelo nome do desenho. */
export function desenhoDeExemplo(nome) {
  const n = String(nome || '').toLowerCase();
  const c = { fundo: corDoApp('--painel-2'), parede: corDoApp('--fiada'), junta: corDoApp('--fiada-junta'), traco: corDoApp('--texto-2'), acento: corDoApp('--trena') };
  const f = [];
  const ret = (x, y, w, h, cor, extra = '') => f.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${cor}"${extra}/>`);
  const linha = (x1, y1, x2, y2, cor, w = 2) => f.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${cor}" stroke-width="${w}"/>`);
  const tijolos = (x0, largura) => {
    ret(x0, 0, largura, 120, c.junta);
    for (let r = 0; r < 9; r += 1) {
      const y = 2 + r * 13;
      for (let x = x0 - (r % 2 ? 14 : 0); x < x0 + largura; x += 30) {
        const xi = Math.max(x, x0);
        const w = Math.min(x + 28, x0 + largura) - xi;
        if (w > 2) ret(xi, y, w, 11, c.parede);
      }
    }
  };
  // A parede rebocada (revisão 3, achado 22: o "Depois" era um quadro vazio com um risco): o reboco na cor da massa,
  // as marcas da desempenadeira, o rodapé e o chão.
  const liso = (x0, largura) => {
    ret(x0, 0, largura, 120, c.parede, ' fill-opacity="0.22"');
    for (let i = 0; i < Math.floor(largura / 26); i += 1) {
      const x = x0 + 8 + i * 26;
      f.push(`<path d="M${x} ${18 + (i % 3) * 22} q8 -5 16 0" fill="none" stroke="${c.traco}" stroke-opacity="0.25" stroke-width="1.5" stroke-linecap="round"/>`);
      f.push(`<path d="M${x + 6} ${58 + (i % 2) * 16} q8 -5 16 0" fill="none" stroke="${c.traco}" stroke-opacity="0.25" stroke-width="1.5" stroke-linecap="round"/>`);
    }
    ret(x0, 96, largura, 6, c.traco, ' fill-opacity="0.35"');
    ret(x0, 102, largura, 18, c.junta);
    linha(x0, 102, x0 + largura, 102, c.traco);
  };
  ret(0, 0, 160, 120, c.fundo);
  if (n.includes('telhado')) {
    f.push(`<polygon points="10,100 80,20 150,100" fill="${c.parede}" fill-opacity="0.35"/>`);
    for (let i = 0; i <= 6; i += 1) linha(80, 20, 10 + i * (140 / 6), 100, c.traco);
    linha(10, 100, 150, 100, c.traco, 3);
  } else if (n.includes('laje')) {
    ret(10, 30, 140, 14, c.parede, ' fill-opacity="0.8"');
    for (let x = 20; x <= 140; x += 24) linha(x, 44, x, 110, c.traco);
    linha(0, 110, 160, 110, c.traco, 3);
  } else if (n.includes('marmita')) {
    ret(40, 50, 80, 45, c.acento, ' rx="10"');
    ret(36, 42, 88, 10, c.traco, ' rx="5"');
    linha(70, 42, 90, 42, c.traco, 4);
  } else if (n.includes('piso') || (n.includes('banheiro') && !n.includes('antes'))) {
    for (let x = 0; x < 160; x += 32) for (let y = 0; y < 120; y += 30) ret(x + 1, y + 1, 30, 28, c.fundo, ` stroke="${c.traco}" stroke-width="1"`);
  } else if (n.includes('antes')) {
    tijolos(0, 160);
  } else if (n.includes('durante')) {
    tijolos(0, 80);
    liso(80, 80);
  } else {
    // Depois: a parede lisa e, encostado nela, o nível com a bolha no meio ("no nível e no esquadro").
    liso(0, 160);
    ret(34, 58, 92, 12, c.acento, ` rx="3" stroke="${c.traco}" stroke-width="1.5"`);
    ret(70, 60, 20, 8, c.fundo, ` rx="4" stroke="${c.traco}" stroke-width="1"`);
    f.push(`<circle cx="80" cy="64" r="2.6" fill="${c.traco}"/>`);
    linha(76, 60, 76, 68, c.traco, 1);
    linha(84, 60, 84, 68, c.traco, 1);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" width="1600" height="1200">${f.join('')}</svg>`;
}

/**
 * O "vídeo" de exemplo da demonstração: um desenho animado (SVG com animação, sem gente e sem som) da parede subindo
 * fiada por fiada. Entra no lugar do vídeo só nos exemplos; o vídeo de verdade de quem publica é um vídeo mesmo.
 */
export function animacaoDeExemplo(nome) {
  const n = String(nome || '').toLowerCase();
  const c = { fundo: corDoApp('--painel-2'), parede: corDoApp('--fiada'), junta: corDoApp('--fiada-junta'), traco: corDoApp('--texto-2'), acento: corDoApp('--trena') };
  const f = [`<rect width="90" height="160" fill="${c.fundo}"/>`];
  const fiadas = 10;
  const ciclo = 8;
  if (n.includes('laje')) {
    for (let i = 0; i < 6; i += 1) {
      const x = 8 + i * 13;
      f.push(`<rect x="${x}" y="60" width="9" height="80" fill="${c.traco}" fill-opacity="0.5"><animate attributeName="height" values="0;80;80" keyTimes="0;${(0.1 + i * 0.08).toFixed(2)};1" dur="${ciclo}s" repeatCount="indefinite"/></rect>`);
    }
    f.push(`<rect x="4" y="48" width="82" height="12" fill="${c.parede}"><animate attributeName="width" values="0;0;82;82" keyTimes="0;0.6;0.85;1" dur="${ciclo}s" repeatCount="indefinite"/></rect>`);
  } else {
    for (let r = 0; r < fiadas; r += 1) {
      const y = 140 - r * 11;
      const ini = (r / fiadas) * 0.8;
      for (let x = r % 2 ? -10 : 0; x < 90; x += 22) {
        const xi = Math.max(x, 4);
        const w = Math.min(x + 20, 86) - xi;
        if (w < 3) continue;
        f.push(`<rect x="${xi}" y="${y}" width="${w}" height="9" rx="1" fill="${c.parede}" opacity="0"><animate attributeName="opacity" values="0;0;1;1" keyTimes="0;${ini.toFixed(2)};${Math.min(0.99, ini + 0.06).toFixed(2)};1" dur="${ciclo}s" repeatCount="indefinite"/></rect>`);
      }
    }
    f.push(`<rect x="0" y="150" width="90" height="10" fill="${c.junta}"/>`);
    f.push(`<rect x="34" y="20" width="22" height="6" rx="2" fill="${c.acento}"><animate attributeName="y" values="140;30;140" dur="${ciclo}s" repeatCount="indefinite"/></rect>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 90 160" width="900" height="1600">${f.join('')}</svg>`;
}

// ───────────────────────── os exemplos ─────────────────────────

function prepararExemplos(json) {
  if (!ehObjeto(json)) throw new Error('exemplos');
  const perfis = new Map();
  for (const p of lista(json.perfis)) {
    if (!ehObjeto(p) || p.exemplo !== true || !ehId(p.id)) throw new Error('perfil de exemplo');
    perfis.set(p.id, p);
  }
  const fotos = new Map();
  const animacoes = new Map();
  const publicacoes = lista(json.publicacoes).map((p, i) => {
    if (!ehObjeto(p) || p.exemplo !== true || !ehId(p.id) || !perfis.has(p.autor)) throw new Error('publicação de exemplo');
    const suas = lista(p.fotos).map((foto, j) => {
      const id = `exemploFoto${String(i + 1).padStart(3, '0')}${String(j + 1).padStart(2, '0')}`;
      fotos.set(id, String(foto.desenho || ''));
      if (ehObjeto(foto.video)) {
        animacoes.set(id, String(foto.desenho || ''));
        return { id, papel: null, alt: texto(foto.alt), largura: 900, altura: 1600, video: { duracao: Number(foto.video.duracao) || 8 } };
      }
      return { id, papel: foto.papel ?? null, alt: texto(foto.alt), largura: 1600, altura: 1200 };
    });
    return { ...p, fotos: suas, marcados: [], comentariosFechados: false };
  });
  const comentarios = lista(json.comentarios).map((c) => {
    if (!ehObjeto(c) || c.exemplo !== true || !ehId(c.id) || !perfis.has(c.autor)) throw new Error('comentário de exemplo');
    return { ...c, situacao: 'publicado' };
  });
  const conversas = lista(json.conversas).filter((c) => ehObjeto(c) && c.exemplo === true && ehId(c.id) && perfis.has(c.com));
  // "Agora na obra" de exemplo: a hora é contada a partir de agora (sempre dentro das 24 horas).
  const historias = lista(json.historias).map((h, i) => {
    if (!ehObjeto(h) || h.exemplo !== true || !ehId(h.id) || !perfis.has(h.autor)) throw new Error('história de exemplo');
    const midia = `exemploHistMidia${String(i + 1).padStart(3, '0')}`.slice(-16);
    fotos.set(midia, String(h.desenho || ''));
    if (h.video === true) animacoes.set(midia, String(h.desenho || ''));
    return { id: h.id, autor: h.autor, midia, video: h.video === true, texto: texto(h.texto), criadoHaHoras: Number(h.criadoHaHoras) || 1, exemplo: true };
  });
  // Quem acompanha quem entre os perfis de exemplo (os números do perfil contam só isto e o que a pessoa fez aqui).
  const acompanham = lista(json.acompanham).filter((x) => Array.isArray(x) && perfis.has(x[0]) && perfis.has(x[1]) && x[0] !== x[1]);
  return { perfis, publicacoes, comentarios, conversas, fotos, animacoes, historias, acompanham };
}

// ───────────────────────── o miolo ─────────────────────────

/**
 * Monta o miolo da demonstração (lê os exemplos, a abertura, a ordem e as listas primeiro; arquivo errado = falha).
 * @param {{ contaDeAgora: () => string|null, agoraMs?: () => number,
 *   lerDados: (parte: 'exemplo'|'abertura-demo'|'ordem'|'listas') => Promise<object> }} ctx
 */
export async function criarMioloDaDemonstracao(ctx) {
  const agoraMs = () => (typeof ctx.agoraMs === 'function' ? ctx.agoraMs() : tempo.milissegundos());
  const iso = (ms = agoraMs()) => new Date(ms).toISOString();
  const haDias = (n) => iso(agoraMs() - (Number(n) || 0) * DIA_MS);
  const hoje = () => tempo.diaLocal(agoraMs());

  const [exemploJson, aberturaJson, ordemJson, listas] = await Promise.all(['exemplo', 'abertura-demo', 'ordem', 'listas'].map((p) => ctx.lerDados(p)));
  if (!nucleoAbertura.validarAbertura(aberturaJson, { demonstracao: true }).ok) throw new Error('abertura da demonstração');
  if (!nucleoOrdem.validarOrdem(ordemJson).ok) throw new Error('ordem');
  const EX = prepararExemplos(exemploJson);
  const AB = aberturaJson;
  const ORDEM = ordemJson;
  const RESERVADAS = lista(listas && listas.palavrasReservadas);

  // ───────── estado guardado (um documento por aparelho, só da conta de agora) ─────────

  function estadoNovo(contaId) {
    const st = {
      id: ID_DO_ESTADO, versao: VERSAO_DO_ESTADO, contaId, seq: 0, criadoEm: iso(),
      idade: null, idadeOrigem: null, idadeConfirmada: false,
      aceites: { diretrizes: null, termos: null, iaNasFotos: null },
      convite: false, espera: null, perfil: null, apagadoEm: null,
      publicacoes: {}, comentarios: {}, midias: {},
      curtidas: [], salvos: [], perfisGuardados: [],
      amizades: {}, agoraNao: [], conversas: {}, bloqueios: [], denuncias: [], avisos: [],
      convitesCriados: [], exportacao: null, verMenos: [], porChave: {},
    };
    for (const c of EX.conversas) {
      st.conversas[c.id] = {
        id: c.id, exemplo: true, com: c.com, situacao: c.situacao === 'pedido' ? 'pedido' : 'aberta', pediu: c.com,
        cartao: ehObjeto(c.cartao) && ehId(c.cartao.publicacao) ? { publicacao: c.cartao.publicacao } : null,
        mensagens: lista(c.mensagens).map((m) => ({
          id: m.id, seq: proximo(st), de: 'outro', tipo: 'texto', texto: texto(m.texto), criadoEm: haDias(m.criadoHaDias), exemplo: true,
        })),
        silenciada: false, arquivada: false, lidaAte: null, criadoEm: haDias(Math.max(0, ...lista(c.mensagens).map((m) => Number(m.criadoHaDias) || 0))),
      };
    }
    return st;
  }

  function proximo(st) {
    st.seq += 1;
    return st.seq;
  }

  async function lerEstado() {
    const conta = ctx.contaDeAgora();
    if (!conta) throw falha(401, 'sem-conta');
    const doc = await guarda.ler(PARTE, ID_DO_ESTADO);
    if (doc && doc.contaId === conta && doc.versao === VERSAO_DO_ESTADO) return publicarOQueEsperava(doc);
    if (doc) await guarda.limpar(PARTE);
    return estadoNovo(conta);
  }

  /**
   * Estado gravado antes da conferência na hora: o perfil, as publicações e os comentários que ficaram "em análise"
   * passam a valer (com a versão nova, se havia), como se tivessem passado pela conferência agora.
   */
  function publicarOQueEsperava(st) {
    const p = st.perfil;
    if (p && !p.soOlhar) {
      if (p.versaoNova) Object.assign(p, p.versaoNova);
      p.versaoNova = null;
      if (p.situacao === 'em-analise') {
        p.situacao = 'aprovado';
        p.aprovadoEm = p.aprovadoEm || iso();
      }
      if (p.situacaoAntes === 'em-analise') p.situacaoAntes = 'aprovado';
    }
    for (const pub of Object.values(st.publicacoes || {})) {
      if (pub.autor !== (p && p.id)) continue;
      if (pub.versaoNova) Object.assign(pub, pub.versaoNova);
      pub.versaoNova = null;
      if (pub.situacao === 'em-analise') {
        pub.situacao = 'publicada';
        pub.publicadaEm = pub.publicadaEm || iso();
      }
    }
    for (const c of Object.values(st.comentarios || {})) if (c.situacao === 'em-analise') c.situacao = 'publicado';
    return st;
  }

  let vez = Promise.resolve();
  function emFila(fn) {
    const p = vez.then(fn);
    vez = p.catch(() => {});
    return p;
  }

  /** Roda `fn(st)` com o estado da conta; grava se deu certo e `gravar`. */
  function comEstado(fn, { gravar = true } = {}) {
    return emFila(async () => {
      const st = await lerEstado();
      const r = await fn(st);
      if (gravar) await guarda.gravar(PARTE, st);
      return r;
    });
  }

  const novoId = () => guarda.idNovo(agoraMs());

  // ───────── perfis ─────────

  function perfilDeExemplo(id) {
    const p = EX.perfis.get(id);
    if (!p) return null;
    const em = haDias(p.aprovadoHaDias);
    return { ...p, aprovadoEm: em, criadoEm: em };
  }
  const eu = (st) => (st.perfil ? st.perfil.id : null);
  const perfilPorId = (st, id) => (st.perfil && st.perfil.id === id ? st.perfil : perfilDeExemplo(id));
  const bloqueado = (st, id) => st.bloqueios.some((b) => b.perfil === id);
  const ehAmigo = (st, id) => Boolean(st.amizades[id] && st.amizades[id].situacao === 'amigos');
  const amigos = (st) => Object.keys(st.amizades).filter((id) => ehAmigo(st, id));

  function curto(p) {
    const c = nucleoPerfil.perfilCurto(p);
    if (c && p.exemplo === true) c.exemplo = true;
    return c;
  }

  /** O perfil que posso ver (o meu sempre; o dos outros aprovado, montado e sem bloqueio). */
  function perfilVisivel(st, id) {
    const p = perfilPorId(st, id);
    if (!p) return null;
    if (p.id === eu(st)) return p;
    if (bloqueado(st, id) || p.soOlhar === true || p.situacao !== 'aprovado') return null;
    return p;
  }

  function privacidadeDe(p) {
    return ehObjeto(p.privacidade) ? p.privacidade : nucleoPerfil.privacidadePadrao(p.ofereceServico);
  }

  function meuPerfilPara(st) {
    const p = st.perfil;
    return {
      ...curto(p),
      cidade: p.cidade ? { ...p.cidade } : null,
      soOlhar: p.soOlhar === true,
      situacao: p.situacao,
      motivo: p.motivo ?? null,
      oQueFaz: texto(p.oQueFaz),
      ofereceServico: p.ofereceServico === true,
      desde: p.aprovadoEm ? tempo.mesLocal(p.aprovadoEm) : null,
      versaoNova: p.versaoNova ? { ...p.versaoNova } : null,
      privacidade: { ...privacidadeDe(p) },
      avisos: { pontinho: p.avisos ? p.avisos.pontinho !== false : true, porTipo: { ...(p.avisos && p.avisos.porTipo) } },
    };
  }

  function apelidosEmUso(st) {
    const chaves = new Set([...EX.perfis.values()].map((p) => nucleoPerfil.chaveDoApelido(p.apelido)));
    if (st.perfil && st.perfil.apelido) chaves.add(nucleoPerfil.chaveDoApelido(st.perfil.apelido));
    return chaves;
  }

  function sugestoesDeApelido(st, apelido) {
    const usados = apelidosEmUso(st);
    const base = comum.aparar(texto(apelido)).slice(0, 26);
    const saida = [];
    for (let n = 2; n < 10 && saida.length < 3; n += 1) {
      const a = `${base} ${n}`;
      if (nucleoPerfil.validarApelido(a, { reservadas: RESERVADAS }).ok && !usados.has(nucleoPerfil.chaveDoApelido(a))) saida.push(a);
    }
    return saida;
  }

  /** Confere um perfil montado (criar, montar, mudar): apelido reservado, em uso, filtro de texto, forma. */
  function conferirPerfilMontado(st, d, { parcial = false, apelidoAtual = null } = {}) {
    const v = nucleoPerfil.validarPerfil(d, { reservadas: RESERVADAS, parcial });
    const doApelido = v.erros.find((e) => e.campo === 'apelido');
    if (doApelido && doApelido.motivo === 'reservado') throw falha(422, 'apelido-reservado');
    if (doApelido && doApelido.motivo === 'contato') conferirTextos([['apelido', d.apelido, 'apelido']]);
    if (v.erros.some((e) => e.campo === 'oQueFaz' && e.motivo === 'filtro')) conferirTextos([['oQueFaz', d.oQueFaz, 'perfil']]);
    if (!v.ok) throw falha(422, 'campo-invalido', { campos: v.erros });
    conferirTextos([['apelido', d.apelido, 'apelido'], ['oQueFaz', d.oQueFaz, 'perfil']], 'perfil');
    if ('apelido' in d || !parcial) {
      const chave = nucleoPerfil.chaveDoApelido(d.apelido);
      if (chave !== (apelidoAtual ? nucleoPerfil.chaveDoApelido(apelidoAtual) : null) && apelidosEmUso(st).has(chave)) {
        throw falha(409, 'apelido-em-uso', { sugestoes: sugestoesDeApelido(st, d.apelido) });
      }
    }
    if (d.foto != null) {
      const m = st.midias[d.foto];
      if (!m || m.uso !== 'perfil' || !m.prontos.includes('grande') || !m.prontos.includes('mini')) throw falha(422, 'imagem-invalida');
    }
  }

  // ───────── travas (5.2), na ordem ─────────

  function idadeVale(st) {
    return entrada.passoDaIdade({ idade: st.idade, idadeConfirmada: st.idadeConfirmada, metodoDaIdade: AB.idade.metodo }) === 'pronto';
  }

  /**
   * @param {object} st
   * @param {{ nivel: 'conta'|'18+'|'olhar'|'perfil'|'aprovado', parte?: string, aceite?: boolean }} o
   */
  function travas(st, { nivel, parte = null, aceite = false }) {
    if (AB.ligada !== true) throw falha(409, 'comunidade-desligada');
    if (nivel === 'conta') return;
    if (!st.idade) throw falha(403, 'idade', { faltaDeclarar: true });
    if (st.idade === 'menor') throw falha(403, 'idade', st.idadeOrigem === 'pessoa' ? { podeConfirmar: true } : {});
    if (!idadeVale(st)) throw falha(403, 'idade', { faltaConfirmar: true });
    if (nivel !== '18+') {
      const p = st.perfil;
      if (!p) throw falha(403, 'sem-perfil');
      if (p.situacao === 'saiu') throw falha(403, 'sem-perfil', { saiu: true });
      if ((nivel === 'perfil' || nivel === 'aprovado') && p.soOlhar === true) throw falha(403, 'perfil-incompleto');
      if (nivel === 'aprovado' && p.situacao !== 'aprovado') throw falha(403, 'perfil-em-analise');
    }
    if (aceite && (st.aceites.diretrizes !== VERSOES.diretrizes || st.aceites.termos !== VERSOES.termos)) {
      throw falha(403, 'aceite-pendente', { versao: VERSOES.diretrizes });
    }
    if (parte && !(AB.partes && AB.partes[parte] === true)) throw falha(409, 'parte-fechada', { parte });
  }

  /** "Meus dados": só a conta e o dono (5.2). */
  function meusDados(st) {
    if (!st.perfil) throw falha(403, 'sem-perfil');
  }

  /** Idempotência (5.2): a mesma `chave` em 24 horas devolve a mesma resposta sem criar de novo. */
  function idempotente(st, chave, fazer) {
    const t = agoraMs();
    for (const [k, v] of Object.entries(st.porChave)) if (t - v.em > HORAS_DA_CHAVE * 3600000) delete st.porChave[k];
    if (typeof chave === 'string' && chave.length > 64) throw pedidoMalFeito('chave');
    if (typeof chave === 'string' && chave && st.porChave[chave]) return ok(st.porChave[chave].json, st.porChave[chave].status);
    const r = fazer();
    if (typeof chave === 'string' && chave && r.ok) st.porChave[chave] = { em: t, status: r.status, json: r.json };
    return r;
  }

  // ───────── região ─────────

  function faseDa(cidade) {
    return ehObjeto(cidade) ? nucleoAbertura.faseDaCidade(AB, cidade, hoje()) : 'fechada';
  }
  function regiaoDoPerfil(st, cidade) {
    if (st.convite) return;
    if (faseDa(cidade) !== 'aberta') throw falha(403, 'regiao-fechada');
  }
  function esperaDepoisDeApagar(st) {
    if (!st.apagadoEm) return;
    const ate = Date.parse(st.apagadoEm) + DIAS_DA_ESPERA_DEPOIS_DE_APAGAR * DIA_MS;
    if (agoraMs() < ate) throw falha(409, 'espera-depois-de-apagar', { podeEm: tempo.diaLocal(ate) });
  }

  // ───────── publicações e comentários ─────────

  function publicacaoDeExemplo(id) {
    const p = EX.publicacoes.find((x) => x.id === id);
    return p ? { ...p, publicadaEm: haDias(p.publicadaHaDias) } : null;
  }
  function todasAsPublicacoes(st) {
    return [...EX.publicacoes.map((p) => publicacaoDeExemplo(p.id)), ...Object.values(st.publicacoes)];
  }
  /** A publicação que posso ver: a minha sempre; a dos outros publicada, sem bloqueio e com a visibilidade certa. */
  function publicacaoVisivel(st, id) {
    if (st.publicacoes[id]) return st.publicacoes[id];
    const p = publicacaoDeExemplo(id);
    if (!p || p.situacao !== 'publicada' || bloqueado(st, p.autor) || !perfilVisivel(st, p.autor)) return null;
    if (p.visibilidade === 'amigos' && !ehAmigo(st, p.autor)) return null;
    return p;
  }
  const publicadasVisiveis = (st) => todasAsPublicacoes(st).filter((p) => p.situacao === 'publicada' && publicacaoVisivel(st, p.id));

  function comentariosDe(st, pub) {
    const meus = Object.values(st.comentarios).filter((c) => c.publicacao === pub.id);
    const deExemplo = EX.comentarios.filter((c) => c.publicacao === pub.id).map((c) => ({ ...c, criadoEm: haDias(c.criadoHaDias) }));
    return [...deExemplo, ...meus].filter((c) => {
      if (bloqueado(st, c.autor)) return false;
      if (c.situacao === 'oculto') return false;
      if (c.autor === eu(st)) return true;
      return c.situacao === 'publicado';
    });
  }
  function comentarioPara(st, c) {
    const autor = perfilPorId(st, c.autor);
    const saida = { id: c.id, autor: autor ? curto(autor) : null, texto: c.texto, respostaA: c.respostaA ?? null, criadoEm: c.criadoEm };
    if (c.situacao === 'em-analise') saida.emAnalise = true;
    if (c.exemplo === true) saida.exemplo = true;
    return saida;
  }

  function publicacaoPara(st, p, porque = null) {
    const autor = perfilPorId(st, p.autor);
    const minha = p.autor === eu(st);
    const saida = {
      id: p.id,
      autor: autor ? curto(autor) : null,
      tipo: p.tipo,
      texto: texto(p.texto),
      extra: { ...(ehObjeto(p.extra) ? p.extra : {}) },
      fotos: lista(p.fotos).map((f) => ({ id: f.id, papel: f.papel ?? null, alt: texto(f.alt), largura: f.largura ?? 1600, altura: f.altura ?? 1200, ...(ehObjeto(f.video) ? { video: { duracao: Number(f.video.duracao) || 1 } } : {}) })),
      cidade: ehObjeto(p.cidade) ? { ...p.cidade } : null,
      marcados: lista(p.marcados).filter((m) => m.situacao === 'aceito').map((m) => perfilPorId(st, m.perfil)).filter(Boolean).map(curto),
      publicadaEm: p.publicadaEm ?? null,
      etiqueta: p.etiqueta ?? null,
      comentarios: comentariosDe(st, p).filter((c) => c.situacao === 'publicado').length,
      eu: { curti: st.curtidas.includes(p.id), salvei: st.salvos.includes(p.id) },
      // "Admirar" (a curtida): o número de verdade. Na demonstração conta só a minha: nada de exemplo inventado.
      curtidas: st.curtidas.includes(p.id) ? 1 : 0,
    };
    if (porque) saida.porque = porque;
    if (p.exemplo === true) saida.exemplo = true;
    if (minha) {
      Object.assign(saida, {
        situacao: p.situacao,
        motivo: p.motivo ?? null,
        versaoNova: p.versaoNova ? { ...p.versaoNova } : null,
        visibilidade: p.visibilidade,
        comentariosFechados: p.comentariosFechados === true,
        curtidas: st.curtidas.includes(p.id) ? 1 : 0,
        comentariosEsperando: 0,
      });
    }
    return saida;
  }

  function paginar(itens, cursor, limite = LIMITE) {
    let de = 0;
    if (cursor !== undefined && cursor !== null && cursor !== '') {
      if (!/^\d{1,6}$/.test(String(cursor))) throw pedidoMalFeito('cursor');
      de = Number(cursor);
    }
    const pagina = itens.slice(de, de + limite);
    return { pagina, cursor: de + limite < itens.length ? String(de + limite) : null };
  }

  const maisNovaPrimeiro = (a, b) => (Date.parse(b.publicadaEm || b.criadoEm || 0) - Date.parse(a.publicadaEm || a.criadoEm || 0)) || (a.id < b.id ? -1 : 1);

  /** Quem sou eu para a ordem do núcleo. */
  function quemParaAOrdem(st, filtroDoInicio = 'tudo') {
    const p = st.perfil || {};
    return {
      id: p.id ?? null,
      cidadeCodigo: p.cidade && p.cidade.codigo ? p.cidade.codigo : null,
      uf: p.cidade ? p.cidade.uf : null,
      oficios: lista(p.oficios),
      amigos: amigos(st),
      pedidos: Object.keys(st.amizades).filter((id) => !ehAmigo(st, id)),
      bloqueios: st.bloqueios.map((b) => b.perfil),
      // Na demonstração os exemplos são poucos: "visto" não tira nenhum do início (só "ver menos" conta).
      vistas: {},
      verMenos: st.verMenos,
      agoraNao: st.agoraNao,
      regioesAbertas: lista(AB.regioes).filter((r) => r.fase === 'aberta').map((r) => ({ uf: r.uf, cidadeCodigo: r.cidade ? r.cidade.codigo : null })),
      filtro: filtroDoInicio,
    };
  }

  /** As publicações com o que a ordem precisa (interações dos exemplos: quem comentou). */
  function candidatas(st) {
    return publicadasVisiveis(st).map((p) => ({
      ...p,
      interacoes: comentariosDe(st, p).filter((c) => c.exemplo === true).map((c) => {
        const autor = perfilDeExemplo(c.autor);
        return { quem: c.autor, tipo: 'comentar', em: c.criadoEm, contaDesde: autor ? autor.aprovadoEm : null };
      }),
    }));
  }

  /** Perfis montados e aprovados que posso ver (para Procurar, sugestões e "Quem já está aqui"). */
  function perfisParaListas(st) {
    return [...EX.perfis.keys()].map((id) => perfilVisivel(st, id)).filter(Boolean).map((p) => ({
      ...p,
      cidadeCodigo: p.cidade ? p.cidade.codigo : null,
      uf: p.cidade ? p.cidade.uf : null,
      servicoFeitoEm: servicoFeitoEm(st, p.id),
    }));
  }
  function servicoFeitoEm(st, autor) {
    const feitas = publicadasVisiveis(st).filter((p) => p.autor === autor && p.tipo === 'trabalho').sort(maisNovaPrimeiro);
    return feitas.length ? tempo.diaLocal(feitas[0].publicadaEm) : null;
  }

  function aviso(st, tipo, alvo, de = null) {
    st.avisos.push({ id: novoId(), seq: proximo(st), tipo, alvo, de, quantos: 1, lido: false, criadoEm: iso() });
  }
  function avisoPara(st, a) {
    const de = a.de ? perfilPorId(st, a.de) : null;
    return { id: a.id, tipo: a.tipo, alvo: { ...a.alvo }, de: de ? curto(de) : null, quantos: a.quantos, lido: a.lido, criadoEm: a.criadoEm };
  }
  function temNovidade(st) {
    if (st.perfil && st.perfil.avisos && st.perfil.avisos.pontinho === false) return false;
    return st.avisos.some((a) => !a.lido && a.tipo !== 'regiao.abriu');
  }

  // ───────── conversas ─────────

  function conversaPara(st, c) {
    const com = perfilPorId(st, c.com);
    const vistas = c.mensagens.filter((m) => !m.apagadaParaMim);
    const u = vistas[vistas.length - 1];
    const lidaAte = c.lidaAte ? c.mensagens.findIndex((m) => m.id === c.lidaAte) : -1;
    const saida = {
      id: c.id,
      com: com ? curto(com) : null,
      situacao: c.situacao,
      // tipo e apagada: a lista diz "Foto" ou "Mensagem apagada" sem adivinhar pelo texto vazio.
      ultima: u ? {
        texto: u.apagada ? '' : texto(u.texto).slice(0, 60),
        de: u.de,
        em: u.criadoEm,
        tipo: TIPOS_DE_MENSAGEM.includes(u.tipo) ? u.tipo : 'texto',
        apagada: u.apagada === true,
      } : null,
      naoLidas: c.mensagens.filter((m, i) => i > lidaAte && m.de === 'outro' && !m.apagadaParaMim).length,
      silenciada: c.silenciada === true,
      arquivada: c.arquivada === true,
      cartao: c.cartao ? { ...c.cartao } : null,
    };
    if (c.exemplo === true) saida.exemplo = true;
    return saida;
  }
  /**
   * O que acende o pontinho de Conversas na barra do espaço (vai no /estado, para toda tela com a barra saber):
   * mensagem não lida numa conversa da lista (silenciada não conta) e pedido que chegou. Só com perfil montado.
   */
  function conversasNovas(st) {
    const minhaVez = eu(st);
    if (!st.perfil || st.perfil.soOlhar === true || st.perfil.situacao === 'saiu') return { mensagem: false, pedido: false };
    const vistas = Object.values(st.conversas).filter((x) => !bloqueado(st, x.com) && !['fechada', 'recusada'].includes(x.situacao)
      && perfilVisivel(st, x.com) && x.arquivada !== true);
    return {
      mensagem: vistas.some((x) => x.silenciada !== true && (x.situacao === 'aberta' || x.pediu === minhaVez) && conversaPara(st, x).naoLidas > 0),
      pedido: vistas.some((x) => x.situacao === 'pedido' && x.pediu !== minhaVez),
    };
  }
  function mensagemPara(st, c, m) {
    return {
      id: m.id,
      de: m.de,
      tipo: m.tipo,
      texto: m.apagada ? '' : texto(m.texto),
      foto: m.apagada ? null : m.foto ?? null,
      fotoCoberta: m.de === 'outro' && nucleoConversa.fotoCoberta(m, ehAmigo(st, c.com)),
      publicacao: m.apagada ? null : m.publicacao ?? null,
      ...(m.apagada || m.tipo !== 'texto' ? { avisoDeGolpe: false, chamouParaFora: false } : avisosDaDemonstracao(m.texto)),
      criadoEm: m.criadoEm,
      apagada: m.apagada === true,
    };
  }
  function conversaDe(st, id) {
    const c = st.conversas[id];
    if (!c || bloqueado(st, c.com) || c.situacao === 'fechada') throw naoEncontrado();
    return c;
  }
  /** Monta uma mensagem que pode ir (forma, filtro da conversa, foto, cartão). */
  function novaMensagem(st, corpo) {
    const tipo = TIPOS_DE_MENSAGEM.includes(corpo.tipo) ? corpo.tipo : 'texto';
    const t = texto(corpo.texto);
    if (tipo === 'texto' && !comum.aparar(t)) throw invalido('texto', 'vazio');
    if (comum.tamanho(t) > tipos.TAMANHOS.mensagem) throw invalido('texto', 'longo');
    conferirTextos([['texto', t, 'conversa']], 'conversa');
    const m = { id: novoId(), seq: proximo(st), de: 'eu', tipo, texto: t, criadoEm: iso() };
    if (tipo === 'foto') {
      const midia = st.midias[corpo.midia];
      if (!midia || midia.uso !== 'mensagem' || !midia.prontos.includes('grande') || !midia.prontos.includes('mini')) throw falha(422, 'imagem-invalida');
      m.foto = corpo.midia;
    }
    if (tipo === 'cartao') {
      if (!ehId(corpo.publicacao) || !publicacaoVisivel(st, corpo.publicacao)) throw naoEncontrado();
      m.publicacao = corpo.publicacao;
    }
    return m;
  }
  function podeMandar(st, c, para) {
    const outro = perfilVisivel(st, para);
    if (!outro || outro.id === eu(st)) throw naoEncontrado();
    const r = nucleoConversa.podeMandar(c || null, eu(st), {
      amizade: ehAmigo(st, para), privacidade: privacidadeDe(outro), agora: iso(), bloqueio: bloqueado(st, para),
    });
    if (!r.pode) {
      if (r.motivo === 'mensagens-fechadas') throw falha(403, 'mensagens-fechadas');
      if (r.motivo === 'pedido-pendente') throw falha(409, 'pedido-pendente');
      throw naoEncontrado();
    }
    return r;
  }

  // ───────── Interage leve: abas do perfil, Acompanhar e Agora na obra ─────────

  /** A publicação entra na aba? obras: serviço, serviço feito e obra; pessoal: os outros tipos; videos: com vídeo. */
  function daAba(x, aba) {
    if (!aba || aba === 'tudo') return true;
    if (aba === 'trabalhos' || aba === 'obras') return TIPOS_DE_OBRA.includes(x.tipo);
    if (aba === 'pessoal') return !TIPOS_DE_OBRA.includes(x.tipo);
    if (aba === 'videos') return lista(x.fotos).some((f) => ehObjeto(f.video));
    return false;
  }
  function acompanhoLista(st) {
    if (!Array.isArray(st.acompanho)) st.acompanho = [];
    return st.acompanho;
  }
  /** Quem acompanha o perfil (os pares de exemplo e eu). */
  function quemAcompanha(st, id) {
    const ids = EX.acompanham.filter(([, para]) => para === id).map(([de]) => de);
    if (eu(st) && id !== eu(st) && acompanhoLista(st).includes(id)) ids.push(eu(st));
    return ids.filter((x) => !bloqueado(st, x));
  }
  /** Quem o perfil acompanha. */
  function quemEleAcompanha(st, id) {
    if (id === eu(st)) return acompanhoLista(st).slice();
    return EX.acompanham.filter(([de]) => de === id).map(([, para]) => para);
  }
  function historiasDeExemplo() {
    return EX.historias.map((h) => {
      const criado = agoraMs() - h.criadoHaHoras * HORA_MS;
      return { id: h.id, autor: h.autor, midia: h.midia, video: h.video ? { duracao: 8 } : null, texto: h.texto, criadoEm: iso(criado), expiraEm: iso(criado + HISTORIA_VALE_MS), exemplo: true, vistos: [] };
    });
  }
  function historiasDe(st) {
    if (!ehObjeto(st.historias)) st.historias = {};
    const t = agoraMs();
    // Passou de 24 horas: some (a mídia fica sem uso e sai junto).
    for (const [id, h] of Object.entries(st.historias)) {
      if (Date.parse(h.expiraEm) <= t) {
        delete st.historias[id];
        if (st.midias[h.midia]) st.midias[h.midia].emUso = false;
      }
    }
    return [...historiasDeExemplo(), ...Object.values(st.historias)].filter((h) => Date.parse(h.expiraEm) > t);
  }
  function historiaVisivel(st, id) {
    const h = historiasDe(st).find((x) => x.id === id);
    if (!h) return null;
    if (h.autor !== eu(st) && (bloqueado(st, h.autor) || !perfilVisivel(st, h.autor))) return null;
    return h;
  }
  function historiaPara(st, h) {
    const m = h.exemplo ? null : st.midias[h.midia];
    const video = h.video || (m && m.video) || null;
    const saida = {
      id: h.id, midia: { id: h.midia, ...(video ? { video: { duracao: video.duracao } } : {}) }, texto: texto(h.texto),
      criadoEm: h.criadoEm, expiraEm: h.expiraEm, visto: h.autor === eu(st) || lista(st.historiasVistas).includes(h.id),
      admirado: lista(st.historiasAdmiradas).includes(h.id),
    };
    if (h.exemplo) saida.exemplo = true;
    if (h.autor === eu(st)) saida.vistos = lista(h.vistos).length;
    return saida;
  }
  /** As histórias por pessoa: a minha primeiro; depois quem tem coisa nova; as já vistas por último. */
  function gruposDeHistorias(st) {
    const porAutor = new Map();
    for (const h of historiasDe(st)) {
      if (h.autor !== eu(st) && (bloqueado(st, h.autor) || !perfilVisivel(st, h.autor))) continue;
      if (!porAutor.has(h.autor)) porAutor.set(h.autor, []);
      porAutor.get(h.autor).push(h);
    }
    const grupos = [...porAutor.entries()].map(([autor, hs]) => {
      const itens = hs.sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm)).map((h) => historiaPara(st, h));
      const p = perfilPorId(st, autor);
      return { autor: p ? curto(p) : null, minha: autor === eu(st), itens, todasVistas: itens.every((i) => i.visto) };
    }).filter((g) => g.autor);
    return grupos.sort((a, b) => (b.minha - a.minha) || (a.todasVistas - b.todasVistas)
      || (Date.parse(b.itens[b.itens.length - 1].criadoEm) - Date.parse(a.itens[a.itens.length - 1].criadoEm)));
  }
  function criarHistoria(st, c) {
    const m = ehId(c.midia) ? st.midias[c.midia] : null;
    if (!m || m.uso !== 'historia' || !m.prontos.includes('grande') || !m.prontos.includes('mini') || (m.video && !m.prontos.includes('video'))) throw falha(422, 'imagem-invalida', { campos: [{ campo: 'midia', motivo: 'midia' }] });
    const t = comum.aparar(texto(c.texto));
    if (comum.tamanho(t) > tipos.TAMANHOS.legenda) throw invalido('texto', 'longo');
    if (t) conferirTextos([['texto', t, 'comentario']], 'comentario');
    const criado = agoraMs();
    const h = { id: novoId(), autor: eu(st), midia: c.midia, texto: t, criadoEm: iso(criado), expiraEm: iso(criado + HISTORIA_VALE_MS), vistos: [] };
    m.emUso = true;
    historiasDe(st);
    st.historias[h.id] = h;
    return ok({ historia: historiaPara(st, h) }, 201);
  }

  // ───────── fotos ─────────

  const chaveDaFoto = (id, t) => `foto/${id}/${t}`;
  async function apagarFotos(st, ids) {
    for (const id of ids) {
      delete st.midias[id];
      await guarda.apagarComPrefixo(PARTE, `foto/${id}/`);
    }
  }

  // ───────── as rotas (5.4) ─────────

  async function rota(st, metodo, partes, q, corpo) {
    const [r0, r1, r2, r3] = partes;
    const c = ehObjeto(corpo) ? corpo : {};
    const id1 = () => {
      if (!ehId(r1)) throw pedidoMalFeito('id');
      return r1;
    };

    switch (`${metodo} ${r0}`) {
      // ───── estado e entrada ─────
      case 'GET ligada':
        return ok({ ligada: AB.ligada === true });

      case 'GET estado': {
        travas(st, { nivel: 'conta' });
        const daConsulta = typeof q.uf === 'string' && comum.UFS.includes(q.uf) ? { nome: texto(q.cidade), uf: q.uf } : null;
        const cidade = daConsulta || (st.perfil && st.perfil.cidade) || st.espera || null;
        const pub = publicadasVisiveis(st).filter((p) => !cidade || (p.cidade && p.cidade.uf === cidade.uf));
        return ok({
          ligada: true,
          idade: st.idade,
          idadeConfirmada: st.idadeConfirmada === true,
          metodoDaIdade: AB.idade.metodo,
          podeConfirmarIdade: entrada.podeConfirmarIdade({ idade: st.idade, idadeConfirmada: st.idadeConfirmada, metodoDaIdade: AB.idade.metodo, origemDaIdade: st.idadeOrigem ?? undefined }),
          regiao: { fase: faseDa(cidade), cidade: cidade ? { nome: cidade.nome, uf: cidade.uf } : null },
          convite: st.convite === true,
          perfil: st.perfil ? { id: st.perfil.id, situacao: st.perfil.situacao, soOlhar: st.perfil.soOlhar === true } : null,
          podeCriarPerfilEm: st.apagadoEm && agoraMs() < Date.parse(st.apagadoEm) + DIAS_DA_ESPERA_DEPOIS_DE_APAGAR * DIA_MS
            ? tempo.diaLocal(Date.parse(st.apagadoEm) + DIAS_DA_ESPERA_DEPOIS_DE_APAGAR * DIA_MS) : null,
          aceites: { ...st.aceites },
          versoes: { diretrizes: VERSOES.diretrizes, termos: VERSOES.termos, ordem: ORDEM.versao },
          partes: { ...AB.partes },
          suspensoAte: null,
          comecando: nucleoAbertura.comecando(AB, {
            publicacoesNaRegiao: pub.length,
            perfisQueOferecemServico: perfisParaListas(st).filter((p) => p.ofereceServico === true && (!cidade || p.uf === cidade.uf)).length,
          }),
          novidade: temNovidade(st),
          conversasNovas: conversasNovas(st),
          demonstracao: true,
        });
      }

      case 'POST idade': {
        if (r1 === 'confirmar') {
          travas(st, { nivel: 'conta' });
          const sinal = ehObjeto(c.sinal) ? c.sinal : {};
          if (!lista(AB.idade.fontesAceitas).includes(sinal.fonte) || typeof sinal.prova !== 'string' || !sinal.prova) throw invalido('sinal');
          if (st.idade === 'menor' && st.idadeOrigem !== 'pessoa') throw falha(403, 'idade');
          Object.assign(st, { idade: '18+', idadeConfirmada: true, idadeOrigem: sinal.fonte });
          return ok({ faixa: '18+', confirmada: true });
        }
        travas(st, { nivel: 'conta' });
        if (st.idade === 'menor') throw falha(403, 'idade', st.idadeOrigem === 'pessoa' ? { podeConfirmar: true } : {});
        if (typeof c.tenho18 !== 'boolean') throw invalido('tenho18');
        st.idade = c.tenho18 ? '18+' : 'menor';
        st.idadeOrigem = 'pessoa';
        return ok({ faixa: st.idade, confirmada: st.idadeConfirmada === true });
      }

      case 'POST aceites': {
        travas(st, { nivel: '18+' });
        for (const k of ['diretrizes', 'termos']) {
          if (c[k] === undefined) continue;
          if (c[k] !== VERSOES[k]) throw invalido(k);
          st.aceites[k] = c[k];
        }
        if (c.iaNasFotos !== undefined) {
          if (c.iaNasFotos !== null && !comum.ehInteiro(c.iaNasFotos, 1)) throw invalido('iaNasFotos');
          st.aceites.iaNasFotos = c.iaNasFotos;
        }
        return ok({ aceites: { ...st.aceites } });
      }

      case 'PUT espera':
        travas(st, { nivel: '18+' });
        if (!tipos.ehCidade(c.cidade)) throw invalido('cidade');
        st.espera = { ...(c.cidade.codigo ? { codigo: c.cidade.codigo } : {}), nome: c.cidade.nome, uf: c.cidade.uf };
        return ok({ ok: true });
      case 'DELETE espera':
        travas(st, { nivel: '18+' });
        st.espera = null;
        return ok({ ok: true });

      case 'POST convites': {
        if (r1 === 'usar') {
          travas(st, { nivel: '18+' });
          const codigo = nucleoAbertura.formatoDoCodigo(c.codigo);
          if (!codigo || st.convitesCriados.some((x) => x.codigo === codigo)) throw falha(400, 'convite-invalido');
          st.convite = true;
          return ok({ ok: true, regiao: { fase: 'convite', cidade: null } });
        }
        travas(st, { nivel: 'aprovado' });
        if (!['convite', 'aberta'].includes(faseDa(st.perfil.cidade))) throw falha(403, 'regiao-fechada');
        return idempotente(st, c.chave, () => {
          const semUso = st.convitesCriados.filter((x) => !x.usado && x.validoAte >= hoje()).length;
          const disponiveis = nucleoAbertura.convitesDisponiveis(AB, { criados: st.convitesCriados.length, semUso }, st.perfil.aprovadoEm, iso());
          if (disponiveis <= 0) throw falha(429, 'limite');
          let codigo = null;
          while (!codigo) codigo = nucleoAbertura.codigoDosBytes(globalThis.crypto.getRandomValues(new Uint8Array(16)));
          const item = { codigo, validoAte: tempo.diaLocal(agoraMs() + AB.convites.validadeDias * DIA_MS), usado: false };
          st.convitesCriados.push(item);
          return ok({ codigo, link: `#comunidade-convite-${codigo}`, validoAte: item.validoAte }, 201);
        });
      }
      case 'GET convites': {
        travas(st, { nivel: 'aprovado' });
        const semUso = st.convitesCriados.filter((x) => !x.usado && x.validoAte >= hoje()).length;
        return ok({
          disponiveis: nucleoAbertura.convitesDisponiveis(AB, { criados: st.convitesCriados.length, semUso }, st.perfil.aprovadoEm, iso()),
          travados: false,
          itens: st.convitesCriados.map((x) => ({ ...x })),
        });
      }

      case 'GET novidade':
        travas(st, { nivel: 'olhar' });
        return ok({ pessoal: temNovidade(st) });

      case 'GET ordem': {
        travas(st, { nivel: 'conta' });
        const { versao, pesos, tipos: tiposDaOrdem, humor, jaVista, procurar, filtros } = ORDEM;
        return ok(structuredClone({ versao, pesos, tipos: tiposDaOrdem, humor, jaVista, procurar, filtros }));
      }

      // ───── perfil ─────
      case 'POST perfil': {
        if (r1 === 'eu' && r2 === 'montar') {
          travas(st, { nivel: 'olhar' });
          if (st.perfil.soOlhar !== true) throw falha(409, 'campo-invalido');
          const d = { apelido: c.apelido, oficios: c.oficios, cidade: st.perfil.cidade, ofereceServico: c.ofereceServico, oQueFaz: c.oQueFaz ?? null, foto: c.foto ?? null };
          conferirPerfilMontado(st, d);
          Object.assign(st.perfil, {
            apelido: comum.aparar(d.apelido), oficios: [...d.oficios], oQueFaz: d.oQueFaz ? comum.aparar(d.oQueFaz) : '', foto: d.foto,
            ofereceServico: d.ofereceServico === true, soOlhar: false, situacao: 'aprovado', motivo: null,
            aprovadoEm: st.perfil.aprovadoEm || iso(), versaoNova: null,
            privacidade: nucleoPerfil.privacidadePadrao(d.ofereceServico === true),
          });
          if (d.foto) st.midias[d.foto].emUso = true;
          return ok({ perfil: meuPerfilPara(st) });
        }
        if (r1 === 'eu' && r2 === 'sair') {
          meusDados(st);
          if (st.perfil.situacao !== 'saiu') st.perfil.situacaoAntes = st.perfil.situacao;
          st.perfil.situacao = 'saiu';
          return ok({ situacao: 'saiu' });
        }
        if (r1 === 'eu' && r2 === 'voltar') {
          travas(st, { nivel: '18+' });
          if (!st.perfil || st.perfil.situacao !== 'saiu') throw falha(409, 'campo-invalido');
          st.perfil.situacao = st.perfil.situacaoAntes || 'aprovado';
          delete st.perfil.situacaoAntes;
          return ok({ situacao: st.perfil.situacao });
        }
        if (r1 === 'eu' && r2 === 'selo') {
          travas(st, { nivel: 'aprovado', parte: 'seloConferido' });
          return ok({ situacao: 'em-analise' });
        }
        if (r1 !== undefined) throw naoEncontrado();
        travas(st, { nivel: '18+' });
        return idempotente(st, c.chave, () => {
          if (st.perfil) throw falha(409, 'campo-invalido', { campos: [{ campo: 'perfil', motivo: 'ja-existe' }] });
          esperaDepoisDeApagar(st);
          const soOlhar = c.soOlhar === true;
          if (soOlhar) {
            const v = nucleoPerfil.validarPerfil({ soOlhar: true, cidade: c.cidade }, { reservadas: RESERVADAS });
            if (!v.ok) throw falha(422, 'campo-invalido', { campos: v.erros });
          } else {
            conferirPerfilMontado(st, c);
          }
          regiaoDoPerfil(st, c.cidade);
          const cidade = { ...(c.cidade.codigo ? { codigo: c.cidade.codigo } : {}), nome: comum.aparar(c.cidade.nome), uf: c.cidade.uf };
          const perfil = soOlhar
            ? { id: novoId(), soOlhar: true, situacao: 'aprovado', apelido: null, foto: null, oficios: [], oQueFaz: '', ofereceServico: false, cidade, criadoEm: iso(), aprovadoEm: iso(), motivo: null, privacidade: nucleoPerfil.privacidadePadrao(false), avisos: { pontinho: true, porTipo: {} } }
            : {
              id: novoId(), soOlhar: false, situacao: 'aprovado', apelido: comum.aparar(c.apelido), foto: c.foto ?? null, oficios: [...c.oficios],
              oQueFaz: c.oQueFaz ? comum.aparar(c.oQueFaz) : '', ofereceServico: c.ofereceServico === true, cidade, criadoEm: iso(), aprovadoEm: iso(), motivo: null,
              privacidade: nucleoPerfil.privacidadePadrao(c.ofereceServico === true), avisos: { pontinho: true, porTipo: {} },
            };
          if (perfil.foto) st.midias[perfil.foto].emUso = true;
          st.perfil = perfil;
          return ok({ perfil: meuPerfilPara(st) }, 201);
        });
      }
      case 'GET perfil':
        if (r1 !== 'eu' || r2 !== undefined) throw naoEncontrado();
        travas(st, { nivel: 'olhar' });
        return ok({ perfil: meuPerfilPara(st) });
      case 'PATCH perfil': {
        if (r1 !== 'eu' || r2 !== undefined) throw naoEncontrado();
        travas(st, { nivel: 'perfil' });
        const d = {};
        for (const k of ['apelido', 'foto', 'oficios', 'cidade', 'oQueFaz', 'ofereceServico']) if (c[k] !== undefined) d[k] = c[k];
        conferirPerfilMontado(st, d, { parcial: true, apelidoAtual: st.perfil.apelido });
        // Passou pela conferência automática: tudo muda na hora (a equipe só olha o que for denunciado).
        for (const k of ['apelido', 'foto', 'oQueFaz']) if (k in d) st.perfil[k] = typeof d[k] === 'string' ? comum.aparar(d[k]) : d[k];
        st.perfil.versaoNova = null;
        if ('foto' in d && d.foto && st.midias[d.foto]) st.midias[d.foto].emUso = true;
        if ('oficios' in d) st.perfil.oficios = [...d.oficios];
        if ('cidade' in d) st.perfil.cidade = { ...(d.cidade.codigo ? { codigo: d.cidade.codigo } : {}), nome: comum.aparar(d.cidade.nome), uf: d.cidade.uf };
        if ('ofereceServico' in d) st.perfil.ofereceServico = d.ofereceServico;
        return ok({ perfil: meuPerfilPara(st) });
      }
      case 'PUT perfil': {
        if (r1 !== 'eu') throw naoEncontrado();
        if (r2 === 'privacidade') {
          travas(st, { nivel: 'perfil' });
          const v = nucleoPerfil.validarPrivacidade(c);
          if (!v.ok) throw falha(422, 'campo-invalido', { campos: v.erros });
          st.perfil.privacidade = { publicacoes: c.publicacoes, mensagens: c.mensagens, comentarios: c.comentarios, aparecerEmProcurar: c.aparecerEmProcurar, sugerirParaAmizade: c.sugerirParaAmizade };
          return ok({ privacidade: { ...st.perfil.privacidade } });
        }
        if (r2 === 'avisos') {
          travas(st, { nivel: 'olhar' });
          if (c.pontinho !== undefined && typeof c.pontinho !== 'boolean') throw invalido('pontinho');
          if (c.porTipo !== undefined && (!ehObjeto(c.porTipo) || !Object.values(c.porTipo).every((x) => typeof x === 'boolean'))) throw invalido('porTipo');
          const atual = st.perfil.avisos || { pontinho: true, porTipo: {} };
          st.perfil.avisos = { pontinho: c.pontinho ?? atual.pontinho, porTipo: { ...atual.porTipo, ...(c.porTipo || {}) } };
          return ok({ avisos: { ...st.perfil.avisos, porTipo: { ...st.perfil.avisos.porTipo } } });
        }
        throw naoEncontrado();
      }
      case 'DELETE perfil': {
        if (r1 !== 'eu' || r2 !== undefined) throw naoEncontrado();
        meusDados(st);
        if (!c || c.confirmo !== 'apagar') throw pedidoMalFeito('confirmo');
        await apagarFotos(st, Object.keys(st.midias));
        const conversasDeExemplo = estadoNovo(st.contaId).conversas;
        Object.assign(st, {
          perfil: null, apagadoEm: iso(), publicacoes: {}, comentarios: {}, midias: {}, curtidas: [], salvos: [], perfisGuardados: [],
          amizades: {}, agoraNao: [], conversas: conversasDeExemplo, avisos: [], convitesCriados: [], exportacao: null, verMenos: [],
        });
        const podeEm = tempo.diaLocal(agoraMs() + DIAS_DA_ESPERA_DEPOIS_DE_APAGAR * DIA_MS);
        return ok({ apagado: true, ficou: [], podeCriarPerfilEm: podeEm });
      }

      case 'GET perfis': {
        const id = id1();
        travas(st, { nivel: 'olhar' });
        const p = perfilVisivel(st, id);
        if (!p || (p.soOlhar === true && p.id !== eu(st))) throw naoEncontrado();
        if (r2 === 'publicacoes') {
          if (q.aba !== undefined && !ABAS_DO_PERFIL.includes(q.aba)) throw pedidoMalFeito('aba');
          const daPessoa = todasAsPublicacoes(st)
            .filter((x) => x.autor === id && (x.situacao === 'publicada' || id === eu(st)) && publicacaoVisivel(st, x.id))
            .filter((x) => daAba(x, q.aba))
            .sort(maisNovaPrimeiro);
          const { pagina, cursor } = paginar(daPessoa, q.cursor);
          // soAmigos (rodada 1, achado 19; pedido à junção para a 5.2/5.4): a pessoa mostra as publicações só para
          // amigos e eu não sou amigo; a tela diz "{apelido} mostra as publicações só para amigos." com a lista vazia.
          const soAmigos = id !== eu(st) && !ehAmigo(st, id) && (privacidadeDe(p).publicacoes === 'amigos'
            || todasAsPublicacoes(st).some((x) => x.autor === id && x.situacao === 'publicada' && x.visibilidade === 'amigos'));
          return ok({ itens: pagina.map((x) => publicacaoPara(st, x)), cursor, soAmigos });
        }
        if (r2 !== undefined) throw naoEncontrado();
        const servicos = publicadasVisiveis(st).filter((x) => x.autor === id && x.tipo === 'servico').sort(maisNovaPrimeiro);
        const minhaVez = Boolean(st.perfil) && st.perfil.soOlhar !== true && st.perfil.situacao === 'aprovado' && id !== eu(st);
        const priv = privacidadeDe(p);
        const amizade = st.amizades[id] ? st.amizades[id].situacao : 'nenhuma';
        const publico = nucleoPerfil.perfilPublico(p, {
          meuServico: servicos.length ? publicacaoPara(st, servicos[0]) : null,
          relacao: {
            amizade,
            guardado: st.perfisGuardados.includes(id),
            podeConversar: minhaVez && (priv.mensagens === 'todos' || (priv.mensagens === 'amigos' && amizade === 'amigos')),
            podeComentar: minhaVez && (priv.comentarios === 'todos' || (priv.comentarios === 'amigos' && amizade === 'amigos')),
          },
        });
        if (p.exemplo === true) publico.exemplo = true;
        // Interage leve: os números do trabalho e de quem acompanha (contados aqui, nunca inventados) e o "Acompanhar".
        const daPessoa = publicadasVisiveis(st).filter((x) => x.autor === id);
        publico.numeros = {
          obras: daPessoa.filter((x) => daAba(x, 'obras')).length,
          videos: daPessoa.filter((x) => daAba(x, 'videos')).length,
          seguidores: quemAcompanha(st, id).length,
          seguindo: quemEleAcompanha(st, id).length,
        };
        publico.relacao = { ...(publico.relacao || {}), acompanho: acompanhoLista(st).includes(id) };
        return ok(publico);
      }
      case 'PUT perfis':
      case 'DELETE perfis': {
        const id = id1();
        if (r2 === 'acompanho') {
          travas(st, { nivel: 'olhar' });
          const minhaLista = acompanhoLista(st);
          if (metodo === 'PUT') {
            if (!perfilVisivel(st, id) || id === eu(st)) throw naoEncontrado();
            if (!minhaLista.includes(id)) minhaLista.push(id);
          } else {
            st.acompanho = minhaLista.filter((x) => x !== id);
          }
          return ok({ acompanho: metodo === 'PUT' });
        }
        if (r2 !== 'guardado') throw naoEncontrado();
        travas(st, { nivel: 'olhar' });
        if (metodo === 'PUT') {
          if (!perfilVisivel(st, id) || id === eu(st)) throw naoEncontrado();
          if (!st.perfisGuardados.includes(id)) st.perfisGuardados.push(id);
        } else {
          st.perfisGuardados = st.perfisGuardados.filter((x) => x !== id);
        }
        return ok({ guardado: metodo === 'PUT' });
      }

      case 'GET eu': {
        if (r1 === 'acompanhamentos') {
          travas(st, { nivel: 'olhar' });
          if (!['me-acompanham', 'acompanho'].includes(q.lista)) throw pedidoMalFeito('lista');
          const ids = q.lista === 'acompanho' ? acompanhoLista(st) : quemAcompanha(st, eu(st));
          const perfis = ids.map((x) => perfilVisivel(st, x)).filter(Boolean).map(curto);
          const { pagina, cursor } = paginar(perfis, q.cursor);
          return ok({ itens: pagina, cursor });
        }
        if (r1 === 'publicacoes') {
          travas(st, { nivel: 'perfil' });
          if (q.situacao !== undefined && !['publicada', 'em-analise', 'recusada'].includes(q.situacao)) throw pedidoMalFeito('situacao');
          const minhas = Object.values(st.publicacoes).filter((p) => !q.situacao || p.situacao === q.situacao).sort((a, b) => b.seq - a.seq);
          const { pagina, cursor } = paginar(minhas, q.cursor);
          return ok({ itens: pagina.map((p) => publicacaoPara(st, p)), cursor });
        }
        if (r1 === 'exportar' && r2 === undefined) {
          meusDados(st);
          if (!st.exportacao) return ok({ situacao: 'nenhum', baixarAte: null });
          // Como no servidor, o arquivo não sai na hora: fica "preparando" um pouco depois do pedido.
          if (agoraMs() - Date.parse(st.exportacao.em) < PREPARA_EXPORTACAO_MS) return ok({ situacao: 'preparando', baixarAte: null });
          // Como no servidor: o arquivo fica 24 h depois de pronto (instante ISO); depois disso, 'nenhum'.
          const baixarAteMs = Date.parse(st.exportacao.em) + PREPARA_EXPORTACAO_MS + HORAS_DA_EXPORTACAO_MS;
          if (agoraMs() >= baixarAteMs) return ok({ situacao: 'nenhum', baixarAte: null });
          return ok({ situacao: 'pronto', baixarAte: new Date(baixarAteMs).toISOString() });
        }
        if (r1 === 'exportar' && r2 === 'arquivo') {
          meusDados(st);
          if (!st.exportacao || agoraMs() >= Date.parse(st.exportacao.em) + PREPARA_EXPORTACAO_MS + HORAS_DA_EXPORTACAO_MS) throw naoEncontrado();
          // O que a tela promete (config.baixarLinha) e o desenho lista (5.11, exportarDaConta): perfil, publicações,
          // comentários, amigos (apelidos), guardados, bloqueios, minhas denúncias e só as mensagens que eu mandei, com
          // a data e o apelido de quem recebeu (também nas conversas com perfil de exemplo).
          const apelidoDe = (id) => {
            const p = perfilPorId(st, id);
            return p && typeof p.apelido === 'string' ? p.apelido : null;
          };
          const dadosMeus = {
            perfil: meuPerfilPara(st),
            publicacoes: Object.values(st.publicacoes).map((p) => publicacaoPara(st, p)),
            comentarios: Object.values(st.comentarios).map((x) => comentarioPara(st, x)),
            amigos: amigos(st).map((id) => ({ apelido: apelidoDe(id), desde: st.amizades[id].desde || null })),
            guardados: {
              publicacoes: st.salvos.map((id) => ({ publicacao: id })),
              perfis: st.perfisGuardados.map((id) => ({ apelido: apelidoDe(id) })),
            },
            bloqueios: st.bloqueios.map((b) => ({ apelido: apelidoDe(b.perfil) })),
            denuncias: st.denuncias.map((d) => ({ alvo: { ...d.alvo }, motivo: d.motivo, situacao: d.situacao, em: d.criadoEm })),
            mensagens: Object.values(st.conversas).flatMap((c) => c.mensagens.filter((m) => m.de === 'eu').map((m) => ({
              para: apelidoDe(c.com),
              em: m.criadoEm,
              tipo: m.tipo,
              texto: m.apagada ? '' : texto(m.texto),
              apagada: m.apagada === true,
            }))),
            demonstracao: true,
          };
          return { ok: true, status: 200, json: null, blob: new Blob([JSON.stringify(dadosMeus, null, 2)], { type: 'application/json' }) };
        }
        if (r1 === 'guardados') {
          travas(st, { nivel: 'olhar' });
          if (q.tipo === 'perfis') {
            const ps = st.perfisGuardados.map((id) => perfilVisivel(st, id)).filter(Boolean);
            const { pagina, cursor } = paginar(ps, q.cursor);
            return ok({ itens: pagina.map(curto), cursor });
          }
          if (q.tipo !== undefined && q.tipo !== 'publicacoes') throw pedidoMalFeito('tipo');
          const pubs = [...st.salvos].reverse().map((id) => publicacaoVisivel(st, id)).filter(Boolean);
          const { pagina, cursor } = paginar(pubs, q.cursor);
          return ok({ itens: pagina.map((p) => publicacaoPara(st, p)), cursor });
        }
        if (r1 === 'denuncias') {
          travas(st, { nivel: 'olhar' });
          if (q.lista !== undefined && !['feitas', 'sobre-mim'].includes(q.lista)) throw pedidoMalFeito('lista');
          const itens = q.lista === 'sobre-mim' ? [] : [...st.denuncias].reverse();
          const { pagina, cursor } = paginar(itens, q.cursor);
          return ok({ itens: pagina.map((d) => ({ id: d.id, alvo: { ...d.alvo }, motivo: d.motivo, situacao: d.situacao, decisao: null })), cursor });
        }
        throw naoEncontrado();
      }
      case 'POST eu':
        if (r1 !== 'exportar' || r2 !== undefined) throw naoEncontrado();
        meusDados(st);
        if (!st.exportacao) {
          st.exportacao = { em: iso() };
          aviso(st, 'conta.exportacao-pronta', { tipo: 'conta', id: st.perfil.id });
        }
        return ok({ situacao: 'preparando' }, 202);

      // ───── amizades ─────
      case 'GET amizades': {
        if (r1 === 'sugestoes') {
          travas(st, { nivel: 'aprovado', parte: 'amigos' });
          const quem = quemParaAOrdem(st);
          const s = nucleoOrdem.ordenarSugestoes(perfisParaListas(st), quem, ORDEM.sugestoes, hoje());
          return ok({ daCidade: s.daCidade.map(curto), doOficio: s.doOficio.map(curto) });
        }
        travas(st, { nivel: 'perfil' });
        const qual = q.lista || 'amigos';
        const situacao = { amigos: 'amigos', recebidos: 'pedido-recebido', enviados: 'pedido-enviado' }[qual];
        if (!situacao) throw pedidoMalFeito('lista');
        const itens = Object.entries(st.amizades).filter(([id, a]) => a.situacao === situacao && perfilVisivel(st, id))
          .map(([id, a]) => ({ perfil: curto(perfilPorId(st, id)), desde: a.desde }));
        const { pagina, cursor } = paginar(itens, q.cursor);
        return ok({ itens: pagina, cursor });
      }
      case 'POST amizades': {
        if (r1 === undefined) {
          travas(st, { nivel: 'aprovado', parte: 'amigos' });
          const id = c.perfil;
          if (!ehId(id)) throw invalido('perfil');
          const outro = perfilVisivel(st, id);
          if (!outro || id === eu(st)) throw naoEncontrado();
          const atual = st.amizades[id];
          if (atual && atual.situacao === 'amigos') return ok({ situacao: 'amigos' });
          if (atual && atual.situacao === 'pedido-recebido') {
            st.amizades[id] = { situacao: 'amigos', desde: iso() };
            return ok({ situacao: 'amigos' });
          }
          st.amizades[id] = { situacao: 'pedido-enviado', desde: iso() };
          return ok({ situacao: 'pedido' });
        }
        const id = id1();
        if (r2 === 'aceitar') {
          travas(st, { nivel: 'aprovado', parte: 'amigos' });
          if (!st.amizades[id] || st.amizades[id].situacao !== 'pedido-recebido') throw naoEncontrado();
          st.amizades[id] = { situacao: 'amigos', desde: iso() };
          return ok({ situacao: 'amigos' });
        }
        if (r2 === 'recusar') {
          travas(st, { nivel: 'perfil' });
          if (st.amizades[id] && st.amizades[id].situacao === 'pedido-recebido') delete st.amizades[id];
          return ok({ ok: true });
        }
        if (r1 === 'sugestoes' && ehId(r2) && r3 === 'agora-nao') {
          travas(st, { nivel: 'perfil' });
          st.agoraNao = [...st.agoraNao.filter((a) => a.perfil !== r2), { perfil: r2, em: iso() }];
          return ok({ ok: true });
        }
        throw naoEncontrado();
      }
      case 'DELETE amizades': {
        const id = id1();
        travas(st, { nivel: 'perfil' });
        delete st.amizades[id];
        return ok({ ok: true });
      }

      // ───── fotos ─────
      case 'POST midias': {
        travas(st, { nivel: 'olhar' });
        if (!USOS_DA_FOTO.includes(c.uso)) throw invalido('uso');
        if (st.perfil.soOlhar === true && c.uso !== 'perfil') throw falha(403, 'perfil-incompleto');
        if (!comum.ehInteiro(c.largura, 1, 10000) || !comum.ehInteiro(c.altura, 1, 10000)) throw invalido('largura');
        let video = null;
        if (c.video !== undefined && c.video !== null) {
          if (!ehObjeto(c.video) || !comum.ehInteiro(c.video.duracao, 1, DURACAO_MAXIMA_DO_VIDEO + 1)) throw invalido('video', 'longo');
          if (!['publicacao', 'historia'].includes(c.uso)) throw invalido('uso');
          video = { duracao: c.video.duracao };
        }
        const id = novoId();
        st.midias[id] = { uso: c.uso, largura: c.largura, altura: c.altura, prontos: [], criadoEm: iso(), ...(video ? { video } : {}) };
        return ok({ id, maximos: { ...MAXIMOS_DA_FOTO } }, 201);
      }
      case 'PUT midias': {
        const id = id1();
        const m = st.midias[id];
        if (m && m.video && r2 === 'video') {
          if (typeof Blob === 'undefined' || !(corpo instanceof Blob) || !TIPOS_DE_VIDEO.includes(String(corpo.type).split(';')[0])) throw falha(415, 'tipo-de-conteudo');
          if (!corpo.size || corpo.size > MAXIMO_DO_VIDEO) throw falha(422, 'video-invalido');
          await guarda.gravar(PARTE, { id: chaveDaFoto(id, 'video'), blob: corpo });
          if (!m.prontos.includes('video')) m.prontos.push('video');
          return ok({ ok: true, bytes: corpo.size });
        }
        if (!m || !TAMANHOS_DA_FOTO.includes(r2)) throw naoEncontrado();
        if (typeof Blob === 'undefined' || !(corpo instanceof Blob) || !TIPOS_DE_FOTO.includes(corpo.type)) throw falha(415, 'tipo-de-conteudo');
        if (!corpo.size || corpo.size > MAXIMOS_DA_FOTO[r2]) throw falha(422, 'imagem-invalida');
        if (m.prontos.includes(r2) && m.prontos.length === TAMANHOS_DA_FOTO.length && m.emUso) throw falha(409, 'campo-invalido');
        await guarda.gravar(PARTE, { id: chaveDaFoto(id, r2), blob: corpo });
        if (!m.prontos.includes(r2)) m.prontos.push(r2);
        return ok({ ok: true, bytes: corpo.size });
      }
      case 'GET midias': {
        const id = id1();
        if (r2 === 'video') {
          travas(st, { nivel: 'olhar' });
          if (EX.animacoes.has(id)) return { ok: true, status: 200, json: null, blob: new Blob([animacaoDeExemplo(EX.animacoes.get(id))], { type: 'image/svg+xml' }) };
          if (!st.midias[id] || !st.midias[id].video) throw naoEncontrado();
          const doc = await guarda.ler(PARTE, chaveDaFoto(id, 'video'));
          if (!doc || !doc.blob) throw naoEncontrado();
          return { ok: true, status: 200, json: null, blob: doc.blob };
        }
        if (!TAMANHOS_DA_FOTO.includes(r2)) throw naoEncontrado();
        travas(st, { nivel: 'olhar' });
        if (EX.animacoes.has(id)) {
          return { ok: true, status: 200, json: null, blob: new Blob([animacaoDeExemplo(EX.animacoes.get(id))], { type: 'image/svg+xml' }) };
        }
        if (EX.fotos.has(id)) {
          return { ok: true, status: 200, json: null, blob: new Blob([desenhoDeExemplo(EX.fotos.get(id))], { type: 'image/svg+xml' }) };
        }
        if (!st.midias[id]) throw naoEncontrado();
        const doc = await guarda.ler(PARTE, chaveDaFoto(id, r2));
        if (!doc || !doc.blob) throw naoEncontrado();
        return { ok: true, status: 200, json: null, blob: doc.blob };
      }
      case 'DELETE midias': {
        const id = id1();
        const m = st.midias[id];
        if (!m) throw naoEncontrado();
        if (m.emUso) throw falha(409, 'campo-invalido');
        await apagarFotos(st, [id]);
        return ok({ ok: true });
      }

      // ───── Agora na obra (histórias de 24 h) ─────
      case 'GET historias': {
        travas(st, { nivel: 'olhar' });
        if (r1 !== undefined && r2 === 'vistos') {
          const h = historiasDe(st).find((x) => x.id === id1());
          if (!h || h.autor !== eu(st)) throw naoEncontrado();
          return ok({ itens: lista(h.vistos).map((v) => ({ perfil: perfilPorId(st, v.perfil) ? curto(perfilPorId(st, v.perfil)) : null, em: v.em })).filter((v) => v.perfil) });
        }
        if (r1 !== undefined) throw naoEncontrado();
        return ok({ grupos: gruposDeHistorias(st) });
      }
      case 'POST historias': {
        if (r1 === undefined) {
          travas(st, { nivel: 'perfil', aceite: true });
          return idempotente(st, c.chave, () => criarHistoria(st, c));
        }
        const id = id1();
        if (r2 !== 'visto') throw naoEncontrado();
        travas(st, { nivel: 'olhar' });
        const h = historiaVisivel(st, id);
        if (!h) throw naoEncontrado();
        st.historiasVistas = lista(st.historiasVistas).filter((x) => x !== id).concat(id).slice(-300);
        return ok({ ok: true });
      }
      case 'PUT historias': {
        const id = id1();
        if (r2 !== 'admirado') throw naoEncontrado();
        travas(st, { nivel: 'perfil' });
        if (!historiaVisivel(st, id)) throw naoEncontrado();
        st.historiasAdmiradas = lista(st.historiasAdmiradas).filter((x) => x !== id).concat(id).slice(-300);
        return ok({ admirado: true });
      }
      case 'DELETE historias': {
        const id = id1();
        if (r2 === 'admirado') {
          travas(st, { nivel: 'perfil' });
          st.historiasAdmiradas = lista(st.historiasAdmiradas).filter((x) => x !== id);
          return ok({ admirado: false });
        }
        travas(st, { nivel: 'perfil' });
        const h = historiasDe(st).find((x) => x.id === id);
        if (!h || h.autor !== eu(st)) throw naoEncontrado();
        delete st.historias[id];
        await apagarFotos(st, [h.midia]);
        return ok({ ok: true });
      }

      // ───── Vídeos de obra (as publicações com vídeo, a mais nova primeiro) ─────
      case 'GET videos': {
        travas(st, { nivel: 'olhar' });
        const comVideo = publicadasVisiveis(st).filter((x) => daAba(x, 'videos')).sort(maisNovaPrimeiro);
        const { pagina, cursor } = paginar(comVideo, q.cursor, 10);
        return ok({ itens: pagina.map((x) => publicacaoPara(st, x)), cursor });
      }

      // ───── publicações e comentários ─────
      case 'POST publicacoes': {
        if (r1 === undefined) {
          travas(st, { nivel: 'perfil', aceite: true, parte: 'publicar' });
          return idempotente(st, c.chave, () => criarPublicacao(st, c));
        }
        const id = id1();
        if (r2 === 'comentarios') {
          travas(st, { nivel: 'aprovado', aceite: true, parte: 'comentarios' });
          return idempotente(st, c.chave, () => criarComentario(st, id, c));
        }
        if (r2 === 'marcacao' && (r3 === 'aceitar' || r3 === 'recusar')) {
          travas(st, { nivel: 'perfil' });
          const p = publicacaoVisivel(st, id);
          const marca = p && lista(p.marcados).find((m) => m.perfil === eu(st));
          if (!marca) throw naoEncontrado();
          marca.situacao = r3 === 'aceitar' ? 'aceito' : 'recusado';
          return ok({ ok: true });
        }
        throw naoEncontrado();
      }
      case 'GET publicacoes': {
        const id = id1();
        travas(st, { nivel: 'olhar' });
        const p = publicacaoVisivel(st, id);
        if (!p) throw naoEncontrado();
        if (r2 === undefined) return ok(publicacaoPara(st, p));
        if (r2 === 'comentarios') {
          const todos = comentariosDe(st, p).sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm) || (a.id < b.id ? -1 : 1));
          const { pagina, cursor } = paginar(todos, q.cursor);
          const saida = { itens: pagina.map((x) => comentarioPara(st, x)), cursor, fechados: p.comentariosFechados === true };
          if (p.autor === eu(st)) saida.esperando = 0;
          return ok(saida);
        }
        if (r2 === 'curtidas') {
          if (p.autor !== eu(st)) throw naoEncontrado();
          const minha = st.curtidas.includes(id);
          return ok({ total: minha ? 1 : 0, itens: minha ? [curto(st.perfil)] : [], cursor: null });
        }
        throw naoEncontrado();
      }
      case 'PATCH publicacoes': {
        const id = id1();
        travas(st, { nivel: 'perfil' });
        const p = st.publicacoes[id];
        if (!p || r2 !== undefined) throw naoEncontrado();
        if (c.visibilidade !== undefined) {
          if (!tipos.VISIBILIDADES.includes(c.visibilidade)) throw invalido('visibilidade');
          p.visibilidade = c.visibilidade;
        }
        if (c.comentariosFechados !== undefined) {
          if (typeof c.comentariosFechados !== 'boolean') throw invalido('comentariosFechados');
          p.comentariosFechados = c.comentariosFechados;
        }
        const mudou = {};
        for (const k of ['texto', 'extra', 'fotos', 'cidade']) if (c[k] !== undefined) mudou[k] = c[k];
        if (Object.keys(mudou).length) {
          const junto = { ...p, ...(p.versaoNova || {}), ...mudou };
          const corpoNovo = { tipo: p.tipo, texto: junto.texto, extra: junto.extra, fotos: mudou.fotos ?? p.fotos.map((f) => ({ midia: f.id, papel: f.papel, alt: f.alt })), cidade: junto.cidade, marcados: [], visibilidade: p.visibilidade, conferiFotos: true };
          const fotos = conferirPublicacao(st, corpoNovo);
          const novos = { ...mudou };
          if (mudou.fotos) novos.fotos = fotos;
          // Passou pela conferência automática: a mudança vale na hora (nada espera a equipe).
          Object.assign(p, p.versaoNova || {}, novos);
          p.versaoNova = null;
        }
        return ok({ publicacao: publicacaoPara(st, p) });
      }
      case 'DELETE publicacoes': {
        const id = id1();
        if (r2 === undefined) {
          meusDados(st);
          const p = st.publicacoes[id];
          if (!p) throw naoEncontrado();
          await apagarFotos(st, lista(p.fotos).map((f) => f.id));
          delete st.publicacoes[id];
          for (const [cid, x] of Object.entries(st.comentarios)) if (x.publicacao === id) delete st.comentarios[cid];
          st.curtidas = st.curtidas.filter((x) => x !== id);
          st.salvos = st.salvos.filter((x) => x !== id);
          return ok({ ok: true });
        }
        if (r2 === 'curtida') {
          travas(st, { nivel: 'perfil' });
          st.curtidas = st.curtidas.filter((x) => x !== id);
          return ok({ curti: false });
        }
        if (r2 === 'salvo') {
          travas(st, { nivel: 'olhar' });
          st.salvos = st.salvos.filter((x) => x !== id);
          return ok({ salvei: false });
        }
        throw naoEncontrado();
      }
      case 'PUT publicacoes': {
        const id = id1();
        if (r2 === 'curtida') {
          travas(st, { nivel: 'aprovado' });
          const p = publicacaoVisivel(st, id);
          if (!p || p.situacao !== 'publicada') throw naoEncontrado();
          if (!st.curtidas.includes(id)) st.curtidas.push(id);
          return ok({ curti: true });
        }
        if (r2 === 'salvo') {
          travas(st, { nivel: 'olhar' });
          const p = publicacaoVisivel(st, id);
          if (!p || p.situacao !== 'publicada') throw naoEncontrado();
          if (!st.salvos.includes(id)) st.salvos.push(id);
          return ok({ salvei: true });
        }
        throw naoEncontrado();
      }
      case 'DELETE comentarios': {
        const id = id1();
        meusDados(st);
        const x = st.comentarios[id];
        if (x && x.autor === eu(st)) {
          delete st.comentarios[id];
          return ok({ ok: true });
        }
        if (x && st.publicacoes[x.publicacao]) {
          x.situacao = 'oculto';
          return ok({ ok: true });
        }
        throw naoEncontrado();
      }

      // ───── início e Procurar ─────
      case 'GET inicio': {
        travas(st, { nivel: 'olhar' });
        const filtroDoInicio = q.filtro || 'tudo';
        if (!nucleoOrdem.FILTROS.includes(filtroDoInicio)) throw pedidoMalFeito('filtro');
        const quem = quemParaAOrdem(st, filtroDoInicio);
        const ordem = nucleoOrdem.ordenar(candidatas(st), quem, ORDEM, iso());
        const porId = new Map(publicadasVisiveis(st).map((p) => [p.id, p]));
        const { pagina, cursor } = paginar(ordem, q.cursor);
        const cidade = st.perfil.cidade;
        const comecando = nucleoAbertura.comecando(AB, {
          publicacoesNaRegiao: publicadasVisiveis(st).filter((p) => p.cidade && cidade && p.cidade.uf === cidade.uf).length,
          perfisQueOferecemServico: perfisParaListas(st).filter((p) => p.ofereceServico === true && cidade && p.uf === cidade.uf).length,
        });
        return ok({
          itens: pagina.map((o) => publicacaoPara(st, porId.get(o.id), o.porque)),
          cursor,
          comecando,
          quemJaEsta: comecando ? nucleoOrdem.ordenarQuemJaEsta(perfisParaListas(st), quem, ORDEM.quemJaEsta, hoje()).map(curto) : [],
          regiaoMostrada: { cidade: cidade ? cidade.nome : null, uf: cidade ? cidade.uf : null, outras: AB.vizinhanca.mostrarOutrasRegioesAbertas === true },
          // As minhas do último dia, no topo do Mural em "Tudo" (só eu vejo ali): publicou, já aparece.
          minhasNovas: filtroDoInicio !== 'tudo' || q.cursor ? [] : Object.values(st.publicacoes)
            .filter((p) => p.situacao === 'publicada' && agoraMs() - Date.parse(p.publicadaEm) < DIA_MS)
            .sort((a, b) => b.seq - a.seq).slice(0, MINHAS_NOVAS).map((p) => publicacaoPara(st, p)),
        });
      }
      case 'GET procurar': {
        travas(st, { nivel: 'olhar', parte: 'procurar' });
        const uf = typeof q.uf === 'string' && q.uf ? q.uf : null;
        const cidade = typeof q.cidade === 'string' && q.cidade ? comum.simples(q.cidade) : null;
        const naCidade = (x) => (!uf || (x.cidade && x.cidade.uf === uf)) && (!cidade || (x.cidade && comum.simples(x.cidade.nome) === cidade));
        const quem = quemParaAOrdem(st);
        if (r1 === 'pessoas') {
          const ps = perfisParaListas(st).filter(naCidade).filter((p) => !q.oficio || lista(p.oficios).includes(q.oficio));
          const ordem = nucleoOrdem.ordenarPessoas(ps, quem, ORDEM.procurar.pessoas, hoje());
          const { pagina, cursor } = paginar(ordem, q.cursor);
          return ok({ itens: pagina.map((p) => ({ ...curto(p), servicoFeitoEm: p.servicoFeitoEm })), cursor });
        }
        if (r1 === 'trabalhos') {
          const pubs = publicadasVisiveis(st).filter((p) => p.tipo === 'trabalho' && p.autor !== eu(st)).filter(naCidade)
            .filter((p) => !q.servico || lista(p.extra && p.extra.servicos).includes(q.servico));
          const ordem = nucleoOrdem.ordenarServicosFeitos(pubs, quem, ORDEM.procurar.servicosFeitos);
          const { pagina, cursor } = paginar(ordem, q.cursor);
          return ok({ itens: pagina.map((p) => publicacaoPara(st, p)), cursor });
        }
        if (r1 === 'assuntos' && r2) {
          const pubs = publicadasVisiveis(st).filter((p) => p.extra && p.extra.assunto === r2).sort(maisNovaPrimeiro);
          const { pagina, cursor } = paginar(pubs, q.cursor);
          return ok({ itens: pagina.map((p) => publicacaoPara(st, p)), cursor });
        }
        throw naoEncontrado();
      }
      case 'POST sinais': {
        travas(st, { nivel: 'olhar' });
        const lote = lista(c.lote);
        if (!lote.length || lote.length > 50) throw invalido('lote');
        for (const s of lote) {
          if (!ehObjeto(s) || !ehId(s.publicacao) || !SINAIS.includes(s.tipo)) throw invalido('lote');
        }
        for (const s of lote) {
          if (s.tipo === 'visto') continue;
          const p = publicacaoVisivel(st, s.publicacao);
          if (!p) continue;
          st.verMenos.push(s.tipo === 'ver-menos-autor'
            ? { tipo: s.tipo, autor: p.autor, em: iso() }
            : { tipo: s.tipo, tipoDaPublicacao: p.tipo, em: iso() });
        }
        st.verMenos = st.verMenos.slice(-100);
        return ok({ ok: true });
      }

      // ───── conversas ─────
      case 'GET conversas': {
        travas(st, { nivel: 'perfil' });
        if (r1 === undefined) {
          const qual = q.lista || 'conversas';
          if (!['conversas', 'pedidos', 'arquivadas'].includes(qual)) throw pedidoMalFeito('lista');
          const minhaVez = eu(st);
          const todas = Object.values(st.conversas).filter((x) => !bloqueado(st, x.com) && !['fechada', 'recusada'].includes(x.situacao) && perfilVisivel(st, x.com));
          const escolhidas = todas.filter((x) => {
            if (qual === 'arquivadas') return x.arquivada === true;
            if (x.arquivada === true) return false;
            if (qual === 'pedidos') return x.situacao === 'pedido' && x.pediu !== minhaVez;
            return x.situacao === 'aberta' || (x.situacao === 'pedido' && x.pediu === minhaVez);
          }).sort((a, b) => (b.mensagens.at(-1)?.seq ?? 0) - (a.mensagens.at(-1)?.seq ?? 0));
          const { pagina, cursor } = paginar(escolhidas, q.cursor);
          return ok({ itens: pagina.map((x) => conversaPara(st, x)), cursor });
        }
        const conversa = conversaDe(st, id1());
        if (r2 !== 'mensagens') throw naoEncontrado();
        let vistas = conversa.mensagens.filter((m) => !m.apagadaParaMim).sort((a, b) => a.seq - b.seq);
        if (q.antesDe) {
          const i = vistas.findIndex((m) => m.id === q.antesDe);
          if (i < 0) throw naoEncontrado();
          vistas = vistas.slice(0, i);
        }
        const pagina = vistas.slice(-MENSAGENS_POR_PAGINA);
        return ok({ itens: pagina.map((m) => mensagemPara(st, conversa, m)), maisAntigas: vistas.length > pagina.length });
      }
      case 'POST conversas': {
        if (r1 === undefined) {
          travas(st, { nivel: 'aprovado', parte: 'conversas' });
          return idempotente(st, c.chave, () => {
            if (!ehId(c.para)) throw invalido('para');
            let conversa = Object.values(st.conversas).find((x) => x.com === c.para && x.situacao !== 'fechada');
            const pode = podeMandar(st, conversa || null, c.para);
            const m = novaMensagem(st, { tipo: 'texto', texto: c.texto });
            if (!conversa) {
              const cartao = ehObjeto(c.cartao) && ehId(c.cartao.publicacao) && publicacaoVisivel(st, c.cartao.publicacao) ? { publicacao: c.cartao.publicacao } : null;
              conversa = { id: novoId(), com: c.para, situacao: pode.situacao, pediu: eu(st), cartao, mensagens: [], silenciada: false, arquivada: false, lidaAte: null, criadoEm: iso() };
              st.conversas[conversa.id] = conversa;
            }
            conversa.mensagens.push(m);
            conversa.situacao = nucleoConversa.situacaoDepois(conversa, { de: eu(st) }, { amizade: ehAmigo(st, c.para) });
            return ok({ conversa: conversaPara(st, conversa), situacao: conversa.situacao }, 201);
          });
        }
        const conversa = conversaDe(st, id1());
        if (r2 === 'mensagens') {
          travas(st, { nivel: 'aprovado', parte: 'conversas' });
          return idempotente(st, c.chave, () => {
            podeMandar(st, conversa, conversa.com);
            const m = novaMensagem(st, c);
            conversa.mensagens.push(m);
            conversa.situacao = nucleoConversa.situacaoDepois(conversa, { de: eu(st) }, { amizade: ehAmigo(st, conversa.com) });
            return ok({ mensagem: mensagemPara(st, conversa, m) }, 201);
          });
        }
        travas(st, { nivel: 'perfil' });
        if (r2 === 'aceitar') {
          if (conversa.situacao !== 'pedido' || conversa.pediu === eu(st)) throw naoEncontrado();
          conversa.situacao = 'aberta';
          return ok({ situacao: 'aberta' });
        }
        if (r2 === 'recusar') {
          if (conversa.situacao !== 'pedido' || conversa.pediu === eu(st)) throw naoEncontrado();
          conversa.situacao = 'recusada';
          return ok({ ok: true });
        }
        if (r2 === 'lida') {
          if (!ehId(c.ate) || !conversa.mensagens.some((m) => m.id === c.ate)) throw invalido('ate');
          conversa.lidaAte = c.ate;
          return ok({ ok: true });
        }
        throw naoEncontrado();
      }
      case 'PUT conversas': {
        const conversa = conversaDe(st, id1());
        if (r2 !== 'preferencias') throw naoEncontrado();
        travas(st, { nivel: 'perfil' });
        for (const k of ['silenciada', 'arquivada']) {
          if (c[k] === undefined) continue;
          if (typeof c[k] !== 'boolean') throw invalido(k);
          conversa[k] = c[k];
        }
        return ok({ ok: true });
      }
      case 'DELETE mensagens': {
        const id = id1();
        const para = q.para;
        if (para !== 'os-dois' && para !== 'mim') throw pedidoMalFeito('para');
        if (para === 'mim') meusDados(st);
        else travas(st, { nivel: 'perfil' });
        const conversa = Object.values(st.conversas).find((x) => x.mensagens.some((m) => m.id === id));
        const m = conversa && conversa.mensagens.find((x) => x.id === id);
        if (!m || m.apagadaParaMim) throw naoEncontrado();
        if (para === 'mim') {
          m.apagadaParaMim = true;
          return ok({ ok: true });
        }
        if (m.de !== 'eu') throw naoEncontrado();
        if (!nucleoConversa.podeApagarParaOsDois(m, iso())) throw falha(409, 'tarde-demais');
        Object.assign(m, { apagada: true, apagadaParaOsDois: true, texto: '', foto: null, publicacao: null });
        return ok({ ok: true });
      }

      // ───── segurança, avisos e IA ─────
      case 'GET bloqueios':
        travas(st, { nivel: 'olhar' });
        return ok({ itens: st.bloqueios.map((b) => {
          const p = perfilPorId(st, b.perfil);
          return { id: b.id, perfil: p ? curto(p) : null };
        }) });
      case 'PUT bloqueios': {
        const id = id1();
        travas(st, { nivel: 'olhar' });
        if (id === eu(st) || !perfilPorId(st, id)) throw naoEncontrado();
        return ok({ ok: true, id: bloquear(st, id) });
      }
      case 'DELETE bloqueios': {
        const id = id1();
        travas(st, { nivel: 'olhar' });
        st.bloqueios = st.bloqueios.filter((b) => b.id !== id);
        return ok({ ok: true });
      }
      case 'POST denuncias': {
        travas(st, { nivel: 'olhar' });
        return idempotente(st, c.chave, () => {
          const alvo = ehObjeto(c.alvo) ? c.alvo : {};
          if (!moderacao.ALVOS.includes(alvo.tipo) || !ehId(alvo.id)) throw invalido('alvo');
          if (!moderacao.motivosDoAlvo(alvo.tipo).includes(c.motivo)) throw invalido('motivo');
          if (c.texto !== undefined && (typeof c.texto !== 'string' || comum.tamanho(c.texto) > tipos.TAMANHOS.denuncia)) throw invalido('texto', 'longo');
          const dono = donoDoAlvo(st, alvo);
          if (!dono || dono === eu(st)) throw naoEncontrado();
          const d = { id: novoId(), alvo: { tipo: alvo.tipo, id: alvo.id }, motivo: c.motivo, situacao: 'recebida', criadoEm: iso() };
          st.denuncias.push(d);
          if (c.bloquear === true) bloquear(st, dono);
          return ok({ id: d.id, situacao: 'recebida' }, 201);
        });
      }
      case 'POST decisoes':
        id1();
        travas(st, { nivel: 'olhar' });
        throw naoEncontrado();
      case 'POST contato': {
        meusDados(st);
        if (!ASSUNTOS_DO_CONTATO.includes(c.assunto)) throw invalido('assunto');
        const t = comum.aparar(texto(c.texto));
        if (!t || comum.tamanho(t) > tipos.TAMANHOS.contato) throw invalido('texto');
        return ok({ ok: true });
      }
      case 'GET avisos': {
        travas(st, { nivel: 'olhar' });
        const todos = [...st.avisos].sort((a, b) => b.seq - a.seq);
        const { pagina, cursor } = paginar(todos, q.cursor);
        return ok({ itens: pagina.map((a) => avisoPara(st, a)), naoLidos: st.avisos.filter((a) => !a.lido).length, cursor });
      }
      case 'POST avisos': {
        if (r1 !== 'lidos') throw naoEncontrado();
        travas(st, { nivel: 'olhar' });
        const alvo = st.avisos.find((a) => a.id === c.ate);
        if (!alvo) throw invalido('ate');
        for (const a of st.avisos) if (a.seq <= alvo.seq) a.lido = true;
        return ok({ ok: true });
      }
      case 'POST ia':
        travas(st, { nivel: 'perfil' });
        return ok({ avisos: [], demonstracao: true });

      default:
        throw naoEncontrado();
    }
  }

  function bloquear(st, perfilId) {
    let b = st.bloqueios.find((x) => x.perfil === perfilId);
    if (!b) {
      b = { id: novoId(), perfil: perfilId };
      st.bloqueios.push(b);
    }
    delete st.amizades[perfilId];
    for (const conversa of Object.values(st.conversas)) if (conversa.com === perfilId) conversa.situacao = 'fechada';
    for (const p of Object.values(st.publicacoes)) p.marcados = lista(p.marcados).filter((m) => m.perfil !== perfilId);
    return b.id;
  }

  /** O perfil dono do alvo da denúncia (que eu posso ver), ou null. */
  function donoDoAlvo(st, alvo) {
    switch (alvo.tipo) {
      case 'perfil': return perfilVisivel(st, alvo.id) ? alvo.id : null;
      case 'publicacao': { const p = publicacaoVisivel(st, alvo.id); return p ? p.autor : null; }
      case 'comentario': {
        for (const p of publicadasVisiveis(st)) {
          const x = comentariosDe(st, p).find((k) => k.id === alvo.id);
          if (x) return x.autor;
        }
        return null;
      }
      case 'conversa': { const x = st.conversas[alvo.id]; return x ? x.com : null; }
      case 'mensagem': {
        const x = Object.values(st.conversas).find((k) => k.mensagens.some((m) => m.id === alvo.id && m.de === 'outro'));
        return x ? x.com : null;
      }
      default: return null;
    }
  }

  /** Confere o corpo de uma publicação (forma do núcleo, filtro, fotos minhas e prontas). Devolve as fotos prontas. */
  function conferirPublicacao(st, c) {
    const v = tipos.validarPublicacao(c, st.perfil, { listas, paraPublicar: true });
    if (!v.ok) {
      const doPerfil = v.erros.find((e) => e.campo === 'perfil');
      if (doPerfil && ['perfil-incompleto', 'perfil-em-analise', 'suspenso', 'sem-perfil'].includes(doPerfil.motivo)) throw falha(403, doPerfil.motivo);
      throw falha(422, 'campo-invalido', { campos: v.erros });
    }
    const marcados = tipos.trechosMarcados(c);
    if (marcados.length) throw falha(422, filtro.codigoDoErro(marcados), { campos: marcados.map(({ campo, trecho, motivo }) => ({ campo, trecho, motivo })) });
    const forma = tipos.formaDaPublicacao(c);
    semGolpe([['texto', forma.texto], ['extra.textoDeCima', forma.extra.textoDeCima], ['extra.textoDeBaixo', forma.extra.textoDeBaixo], ...forma.fotos.map((f, i) => [`fotos.${i}.alt`, f.alt])]);
    const palavras = [
      semPalavraBarrada('texto', forma.texto),
      semPalavraBarrada('extra.textoDeCima', forma.extra.textoDeCima),
      semPalavraBarrada('extra.textoDeBaixo', forma.extra.textoDeBaixo),
      ...forma.fotos.map((f, i) => semPalavraBarrada(`fotos.${i}.alt`, f.alt)),
    ].filter(Boolean);
    if (palavras.length) throw falha(422, 'texto-ofensivo', { campos: palavras });
    return forma.fotos.map((f, i) => {
      const idDaMidia = f.midia ?? f.id;
      const m = ehId(idDaMidia) ? st.midias[idDaMidia] : null;
      if (!m || m.uso !== 'publicacao' || !m.prontos.includes('grande') || !m.prontos.includes('mini') || (m.video && !m.prontos.includes('video'))) throw falha(422, 'imagem-invalida', { campos: [{ campo: `fotos.${i}`, motivo: 'midia' }] });
      return { id: idDaMidia, papel: f.papel ?? null, alt: comum.aparar(texto(f.alt)), largura: m.largura, altura: m.altura, ...(m.video ? { video: { ...m.video } } : {}) };
    });
  }

  /**
   * Cria a publicação. A conferência automática (conferirPublicacao) roda antes: passou, vai ao ar na hora
   * (`publicada`); não passou, 422 com o motivo e nada fica guardado. Não há teto de "em análise": nada espera.
   */
  function criarPublicacao(st, c) {
    const fotos = conferirPublicacao(st, c);
    const marcados = lista(c.marcados).map((m) => (ehObjeto(m) ? m.perfil ?? m.id : m));
    if (!marcados.every((id) => ehAmigo(st, id))) throw invalido('marcados', 'so-amigos');
    const forma = tipos.formaDaPublicacao(c);
    const p = {
      id: novoId(), seq: proximo(st), autor: eu(st), tipo: forma.tipo, texto: comum.aparar(forma.texto), extra: forma.extra, fotos,
      cidade: forma.cidade ? { ...(forma.cidade.codigo ? { codigo: forma.cidade.codigo } : {}), nome: forma.cidade.nome, uf: forma.cidade.uf } : null,
      marcados: marcados.map((id) => ({ perfil: id, situacao: 'pendente' })), visibilidade: forma.visibilidade,
      situacao: 'publicada', motivo: null, publicadaEm: iso(), criadoEm: iso(), etiqueta: null, comentariosFechados: false, versaoNova: null,
    };
    for (const f of fotos) st.midias[f.id].emUso = true;
    st.publicacoes[p.id] = p;
    return ok({ publicacao: publicacaoPara(st, p) }, 201);
  }

  function criarComentario(st, pubId, c) {
    const p = publicacaoVisivel(st, pubId);
    if (!p || p.situacao !== 'publicada') throw naoEncontrado();
    const dono = perfilPorId(st, p.autor);
    const quem = dono && p.autor !== eu(st) ? privacidadeDe(dono).comentarios : 'todos';
    if (p.comentariosFechados === true || quem === 'ninguem' || (quem === 'amigos' && !ehAmigo(st, p.autor))) throw falha(403, 'comentarios-fechados');
    const t = comum.aparar(texto(c.texto));
    if (!t) throw invalido('texto', 'vazio');
    if (comum.tamanho(t) > tipos.TAMANHOS.comentario) throw invalido('texto', 'longo');
    conferirTextos([['texto', t, 'comentario']], 'comentario');
    if (c.respostaA != null && !comentariosDe(st, p).some((x) => x.id === c.respostaA)) throw invalido('respostaA');
    // Passou pela conferência automática: vai ao ar na hora.
    const x = { id: novoId(), seq: proximo(st), publicacao: pubId, autor: eu(st), texto: t, respostaA: c.respostaA ?? null, criadoEm: iso(), situacao: 'publicado' };
    st.comentarios[x.id] = x;
    return ok({ comentario: comentarioPara(st, x) }, 201);
  }

  // ───────── o "servidor" local, no formato do chamarServidor ─────────

  async function chamar(caminho, o = {}) {
    const metodo = o.metodo || 'GET';
    if (typeof caminho !== 'string' || !caminho.startsWith(`${CAMINHO}/`)) {
      return { ok: false, status: 404, json: { erro: 'nao-encontrado', mensagem: 'nao-encontrado' } };
    }
    const [semConsulta, consulta = ''] = caminho.split('?');
    const q = Object.fromEntries(new URLSearchParams(consulta));
    let partes;
    try {
      partes = semConsulta.slice(CAMINHO.length + 1).split('/').map(decodeURIComponent);
    } catch {
      return { ok: false, status: 400, json: { erro: 'campo-invalido', mensagem: 'campo-invalido' } };
    }
    try {
      return await comEstado((st) => rota(st, metodo, partes, q, o.corpo), { gravar: metodo !== 'GET' });
    } catch (erro) {
      if (erro && erro.falhaLocal) return { ok: false, status: erro.status, json: { ...erro.extra, erro: erro.codigo, mensagem: erro.codigo } };
      throw erro;
    }
  }

  /** Roda uma ação só da demonstração com o estado; erro local vira ErroDaComunidade. */
  async function soDaDemonstracao(fn) {
    try {
      return await comEstado(fn);
    } catch (erro) {
      if (erro && erro.falhaLocal) throw new ErroDaComunidade(erro.codigo, erro.status, { ...erro.extra, erro: erro.codigo });
      throw erro;
    }
  }

  const base = criarMioloDoServidor({ chamar, contaDeAgora: ctx.contaDeAgora, agoraMs });

  return Object.freeze({
    ...base,
    tipo: 'demonstracao',
    demonstracao: true,

    /** Sem servidor: a chave geral é a da abertura da demonstração. */
    ligada: async () => ({ ligada: AB.ligada === true }),

    /** A IA das fotos na demonstração: não olha a foto (textos-tela, `demo.ia`). */
    async conferirFoto(blob) {
      conferirBlobDaFoto(blob, MAXIMO_DA_FOTO_DA_IA);
      if (blob.type !== 'image/jpeg') throw new ErroDaComunidade('imagem-invalida', 422, { motivo: 'tipo' });
      return soDaDemonstracao((st) => {
        travas(st, { nivel: 'perfil' });
        return { avisos: [], demonstracao: true };
      });
    },

    /**
     * "Simular aceite": um pedido de amizade meu a um perfil de exemplo vira amizade. Também deixa valendo o meu perfil,
     * uma publicação minha ou um comentário meu que ainda estivessem em análise (só de estado antigo: hoje tudo vale
     * na hora).
     */
    simularAprovacao(id) {
      return soDaDemonstracao((st) => {
        travas(st, { nivel: 'olhar' });
        if (st.perfil && st.perfil.id === id) {
          const p = st.perfil;
          if (p.versaoNova) {
            Object.assign(p, p.versaoNova);
            p.versaoNova = null;
          }
          if (p.situacao === 'em-analise' || p.situacao === 'recusado') {
            p.situacao = 'aprovado';
            p.aprovadoEm = p.aprovadoEm || iso();
            aviso(st, 'perfil.aprovado', { tipo: 'perfil', id: p.id });
          }
          return { ok: true, situacao: p.situacao };
        }
        const pub = st.publicacoes[id];
        if (pub) {
          if (pub.versaoNova) {
            Object.assign(pub, pub.versaoNova);
            pub.versaoNova = null;
          }
          if (pub.situacao === 'em-analise') {
            pub.situacao = 'publicada';
            pub.publicadaEm = iso();
            aviso(st, 'publicacao.aprovada', { tipo: 'publicacao', id: pub.id });
          }
          return { ok: true, situacao: pub.situacao };
        }
        const comentario = st.comentarios[id];
        if (comentario) {
          if (comentario.situacao === 'em-analise') comentario.situacao = 'publicado';
          return { ok: true, situacao: comentario.situacao };
        }
        if (EX.perfis.has(id) && st.amizades[id] && st.amizades[id].situacao === 'pedido-enviado') {
          st.amizades[id] = { situacao: 'amigos', desde: iso() };
          aviso(st, 'amizade.aceita', { tipo: 'perfil', id }, id);
          return { ok: true, situacao: 'amigos' };
        }
        throw naoEncontrado();
      });
    },

    /** "Simular resposta": numa conversa com perfil de exemplo, o outro lado responde a frase fixa. */
    simularResposta(conversaId) {
      return soDaDemonstracao((st) => {
        travas(st, { nivel: 'perfil' });
        const conversa = conversaDe(st, conversaId);
        if (!EX.perfis.has(conversa.com)) throw naoEncontrado();
        const m = { id: novoId(), seq: proximo(st), de: 'outro', tipo: 'texto', texto: RESPOSTA_DE_EXEMPLO, criadoEm: iso(), exemplo: true };
        conversa.mensagens.push(m);
        if (conversa.situacao === 'pedido') conversa.situacao = 'aberta';
        if (!conversa.silenciada) aviso(st, 'mensagem.nova', { tipo: 'conversa', id: conversa.id }, conversa.com);
        return { mensagem: mensagemPara(st, conversa, m) };
      });
    },
  });
}
