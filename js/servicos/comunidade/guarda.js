// Guarda do aparelho do espaço (desenho da Comunidade, seção 4.2): o banco IndexedDB separado "goi-comunidade" e as
// cinco chaves de localStorage que a tela inicial lê sem esperar. Só este arquivo abre o banco.
//
// Regras:
// - Nada daqui vai para o banco "goi-app", para o backup, para a sincronização nem para os PDFs (seção 4.1).
// - O banco é da conta: `local.contaId` guarda de quem é. Ao abrir, e sempre que a conta muda (a porta avisa), se a
//   conta de agora é outra, ou não há conta, tudo o que é da conta some na hora (rascunhos, fotos, cópias, fila,
//   demonstração) e as chaves -novidade e -temPerfil também. Ficam -mostrar, -ligada e -convite, que são do aparelho.
// - "Apagar o que o espaço guardou neste aparelho" e "apagar os dados deste aparelho" do app apagam o banco inteiro e
//   as cinco chaves (apagarTudo).
// - Sem IndexedDB (Node, navegador sem banco), tudo fica na memória até a página fechar; sem localStorage, as chaves
//   também ficam na memória. Nunca falha por falta de armazenamento.

import { milissegundos } from '../../tempo.js';

/** Nome do banco do espaço no aparelho. */
export const BANCO = 'goi-comunidade';

/** Versão do banco. */
export const VERSAO_DO_BANCO = 1;

/** As partes do banco (seção 4.2). */
export const PARTES = Object.freeze(['rascunhos', 'imagens', 'copias', 'fila', 'local', 'demonstracao']);

/** As cinco chaves de localStorage do espaço (seção 4.2). */
export const CHAVES = Object.freeze({
  mostrar: 'goi-comunidade-mostrar',
  novidade: 'goi-comunidade-novidade',
  ligada: 'goi-comunidade-ligada',
  convite: 'goi-comunidade-convite',
  temPerfil: 'goi-comunidade-temPerfil',
});

/** Chaves que são da conta: somem na troca de conta (as outras são do aparelho). */
export const CHAVES_DA_CONTA = Object.freeze(['novidade', 'temPerfil']);

/** Id do documento único da parte `local`. */
export const ID_DO_APARELHO = 'aparelho';

/** Fotos vindas do servidor: até 50 MB no total, no máximo 7 dias (seção 4.2). */
export const LIMITE_DAS_FOTOS = Object.freeze({ bytes: 50 * 1024 * 1024, dias: 7 });

/** Cópias para ver sem internet valem 7 dias. */
export const DIAS_DAS_COPIAS = 7;

const DIA_MS = 24 * 60 * 60 * 1000;

// ───────────────────────── chaves de localStorage ─────────────────────────

const memoriaDasChaves = new Map();

function armazenamento() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    s.getItem(CHAVES.mostrar);
    return s;
  } catch {
    return null;
  }
}

function nomeDaChave(nome) {
  const chave = CHAVES[nome];
  if (!chave) throw new TypeError(`chave do espaço desconhecida: ${nome}`);
  return chave;
}

/** Lê uma das cinco chaves (já em JSON). Ausente ou quebrada: null. */
export function lerChave(nome) {
  const chave = nomeDaChave(nome);
  const s = armazenamento();
  let bruto = null;
  try {
    bruto = s ? s.getItem(chave) : (memoriaDasChaves.has(chave) ? memoriaDasChaves.get(chave) : null);
  } catch {
    bruto = null;
  }
  if (bruto === null || bruto === undefined) return null;
  try {
    return JSON.parse(bruto);
  } catch {
    return null;
  }
}

/** Grava uma das cinco chaves (em JSON). */
export function gravarChave(nome, valor) {
  const chave = nomeDaChave(nome);
  const texto = JSON.stringify(valor);
  const s = armazenamento();
  try {
    if (s) s.setItem(chave, texto);
    else memoriaDasChaves.set(chave, texto);
  } catch {
    memoriaDasChaves.set(chave, texto);
  }
}

/** Apaga uma das cinco chaves. */
export function apagarChave(nome) {
  const chave = nomeDaChave(nome);
  const s = armazenamento();
  try {
    if (s) s.removeItem(chave);
  } catch { /* segue */ }
  memoriaDasChaves.delete(chave);
}

// ───────────────────────── ids ─────────────────────────

const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Texto aleatório só com [a-z0-9] (crypto.getRandomValues), sem favorecer nenhuma letra. */
export function aleatorio(tamanho = 16) {
  let saida = '';
  while (saida.length < tamanho) {
    const bytes = new Uint8Array((tamanho - saida.length) * 2);
    globalThis.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length && saida.length < tamanho; i += 1) {
      if (bytes[i] < 252) saida += LETRAS[bytes[i] % 36];
    }
  }
  return saida;
}

/** Id novo do aparelho (16 letras e números): começa pela hora, para a ordem das chaves seguir a ordem de criação. */
export function idNovo(agoraMs = milissegundos()) {
  return Math.max(0, Math.floor(agoraMs)).toString(36).padStart(9, '0').slice(-9) + aleatorio(7);
}

// ───────────────────────── motores (banco e memória) ─────────────────────────

function clonar(valor) {
  try {
    return structuredClone(valor);
  } catch {
    return valor && typeof valor === 'object' ? { ...valor } : valor;
  }
}

function motorMemoria() {
  const partes = new Map(PARTES.map((p) => [p, new Map()]));
  const parte = (nome) => {
    const p = partes.get(nome);
    if (!p) throw new TypeError(`parte do banco desconhecida: ${nome}`);
    return p;
  };
  return {
    nome: 'memoria',
    async ler(nome, id) { const d = parte(nome).get(id); return d === undefined ? null : clonar(d); },
    async todos(nome) {
      return [...parte(nome).entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, d]) => clonar(d));
    },
    async chaves(nome) { return [...parte(nome).keys()].sort(); },
    async gravar(nome, docs) { for (const d of docs) parte(nome).set(d.id, clonar(d)); },
    async apagar(nome, ids) { for (const id of ids) parte(nome).delete(id); },
    async limpar(nomes) { for (const n of nomes) parte(n).clear(); },
    fechar() {},
  };
}

function pedido(req) {
  return new Promise((resolver, recusar) => {
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => recusar(req.error);
  });
}

function fimDa(tx) {
  return new Promise((resolver, recusar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => recusar(tx.error);
    tx.onabort = () => recusar(tx.error || new Error('transação cancelada'));
  });
}

function abrirBanco() {
  return new Promise((resolver, recusar) => {
    const req = globalThis.indexedDB.open(BANCO, VERSAO_DO_BANCO);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const p of PARTES) if (!db.objectStoreNames.contains(p)) db.createObjectStore(p, { keyPath: 'id' });
    };
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => recusar(req.error);
  });
}

function motorBanco(db) {
  const tx = (nomes, modo) => db.transaction(nomes, modo);
  return {
    nome: 'banco',
    async ler(nome, id) {
      const r = await pedido(tx(nome, 'readonly').objectStore(nome).get(id));
      return r === undefined ? null : r;
    },
    async todos(nome) { return pedido(tx(nome, 'readonly').objectStore(nome).getAll()); },
    async chaves(nome) { return (await pedido(tx(nome, 'readonly').objectStore(nome).getAllKeys())).map(String); },
    async gravar(nome, docs) {
      const t = tx(nome, 'readwrite');
      const fim = fimDa(t);
      const s = t.objectStore(nome);
      for (const d of docs) s.put(d);
      await fim;
    },
    async apagar(nome, ids) {
      const t = tx(nome, 'readwrite');
      const fim = fimDa(t);
      const s = t.objectStore(nome);
      for (const id of ids) s.delete(id);
      await fim;
    },
    async limpar(nomes) {
      const t = tx(nomes, 'readwrite');
      const fim = fimDa(t);
      for (const n of nomes) t.objectStore(n).clear();
      await fim;
    },
    fechar() {
      try { db.close(); } catch { /* já fechado */ }
    },
  };
}

let motorPronto = null;
let forcarMemoria = false;

/** Só para testes: usa a memória mesmo com IndexedDB (e esquece o que estava aberto). */
export function usarMemoriaParaTeste(sim = true) {
  forcarMemoria = Boolean(sim);
  motorPronto = null;
}

/** Abre o banco (uma vez). Nunca falha: sem banco, usa a memória. */
export function abrir() {
  if (!motorPronto) {
    motorPronto = (async () => {
      if (forcarMemoria || !globalThis.indexedDB) return motorMemoria();
      try {
        const db = await abrirBanco();
        const motor = motorBanco(db);
        // Outra aba apagou ou mudou o banco: esta fecha e abre de novo na próxima vez.
        db.onversionchange = () => {
          motor.fechar();
          motorPronto = null;
        };
        db.onclose = () => { motorPronto = null; };
        return motor;
      } catch {
        return motorMemoria();
      }
    })();
  }
  return motorPronto;
}

/** 'banco' ou 'memoria'. */
export async function modo() {
  return (await abrir()).nome;
}

function confereParte(nome) {
  if (!PARTES.includes(nome)) throw new TypeError(`parte do banco desconhecida: ${nome}`);
}

/** Lê um documento de uma parte do banco (ou null). */
export async function ler(parte, id) {
  confereParte(parte);
  return (await abrir()).ler(parte, String(id));
}

/** Todos os documentos de uma parte, na ordem das chaves. */
export async function todos(parte) {
  confereParte(parte);
  return (await abrir()).todos(parte);
}

/** As chaves de uma parte, em ordem. */
export async function chaves(parte) {
  confereParte(parte);
  return (await abrir()).chaves(parte);
}

/** Grava um documento (precisa de `id`). */
export async function gravar(parte, doc) {
  return gravarVarios(parte, [doc]);
}

/** Grava vários documentos de uma vez (uma transação). */
export async function gravarVarios(parte, docs) {
  confereParte(parte);
  if (!docs.length) return;
  for (const d of docs) if (!d || typeof d.id !== 'string' || !d.id) throw new TypeError('documento sem id');
  await (await abrir()).gravar(parte, docs);
}

/** Apaga documentos pelo id. */
export async function apagar(parte, ...ids) {
  confereParte(parte);
  const lista = ids.flat().filter((id) => typeof id === 'string' && id);
  if (!lista.length) return;
  await (await abrir()).apagar(parte, lista);
}

/** Apaga os documentos cuja chave começa com o prefixo. Devolve quantos. */
export async function apagarComPrefixo(parte, prefixo) {
  const lista = (await chaves(parte)).filter((k) => k.startsWith(prefixo));
  await apagar(parte, lista);
  return lista.length;
}

/** Esvazia partes do banco (uma transação). */
export async function limpar(...partes) {
  const lista = partes.flat();
  for (const p of lista) confereParte(p);
  if (!lista.length) return;
  await (await abrir()).limpar(lista);
}

// ───────────────────────── o documento do aparelho (parte `local`) ─────────────────────────

/** O documento `local/aparelho`: { contaId, filtro, avisosVistosAte, diretrizesVistas, ultimoEstado }. */
export async function aparelho() {
  return (await ler('local', ID_DO_APARELHO)) || { id: ID_DO_APARELHO, contaId: null };
}

/** Muda campos do documento do aparelho (nunca o `contaId`, que é da troca de conta). */
export async function mudarAparelho(parcial) {
  const atual = await aparelho();
  const novo = { ...atual, ...parcial, id: ID_DO_APARELHO, contaId: atual.contaId ?? null };
  await gravar('local', novo);
  return novo;
}

// ───────────────────────── troca de conta e apagar ─────────────────────────

let filaDaConta = Promise.resolve();

function emFila(fn) {
  const proxima = filaDaConta.then(fn);
  filaDaConta = proxima.catch(() => {});
  return proxima;
}

/** Apaga as chaves da conta: -novidade sempre; -temPerfil quando é de outra conta (ou não há conta). */
function esquecerChavesDaConta(conta) {
  apagarChave('novidade');
  const tem = lerChave('temPerfil');
  if (tem && (conta === null || tem.contaId !== conta)) apagarChave('temPerfil');
}

async function temAlgoGuardado() {
  const listas = await Promise.all(PARTES.filter((p) => p !== 'local').map((p) => chaves(p)));
  return listas.some((l) => l.length > 0);
}

/**
 * Confere de quem é o que está guardado no banco. Conta de agora diferente da guardada: apaga o que é da conta (todas as
 * partes e as chaves da conta) e grava a conta nova (abre o banco). Sem conta (saiu, ou "apagar os dados deste
 * aparelho"): apaga o banco inteiro sem abrir nem criar (apagar banco que não existe não cria nada) e as chaves da
 * conta; o banco só nasce de novo quando houver uma conta. Chamadas em fila.
 * @param {string|null} contaDeAgora
 * @returns {Promise<boolean>} true se apagou alguma coisa do banco (sem conta e com o banco fechado: não dá para saber
 *   sem abrir, e devolve false)
 */
export function conferirConta(contaDeAgora) {
  const conta = typeof contaDeAgora === 'string' && contaDeAgora ? contaDeAgora : null;
  return emFila(async () => {
    if (conta === null) {
      let apagou = false;
      if (motorPronto) {
        const doc = await ler('local', ID_DO_APARELHO).catch(() => null);
        apagou = Boolean(doc && doc.contaId) || await temAlgoGuardado().catch(() => true);
      }
      esquecerChavesDaConta(null);
      await apagarBanco();
      return apagou;
    }
    const guardada = (await aparelho()).contaId ?? null;
    if (guardada !== null && guardada === conta) return false;
    const apagou = guardada !== null || await temAlgoGuardado();
    if (apagou) await limpar(PARTES);
    esquecerChavesDaConta(conta);
    await gravar('local', { id: ID_DO_APARELHO, contaId: conta });
    return apagou;
  });
}

async function apagarBanco() {
  const motor = motorPronto ? await motorPronto : null;
  if (motor) {
    try {
      await motor.limpar(PARTES);
    } catch { /* segue para apagar o banco */ }
    motor.fechar();
  }
  motorPronto = null;
  if (forcarMemoria || !globalThis.indexedDB) return;
  await new Promise((resolver) => {
    let req;
    try {
      req = globalThis.indexedDB.deleteDatabase(BANCO);
    } catch {
      resolver();
      return;
    }
    req.onsuccess = () => resolver();
    req.onerror = () => resolver();
    // Outra aba com o banco aberto: aqui as partes já foram esvaziadas; o banco some quando ela fechar.
    req.onblocked = () => resolver();
  });
}

/**
 * A conta mudou sem o espaço ligado (a porta não abre o banco nesse caso): apaga o banco, se existir (apagar banco que
 * não existe não cria nada), e as chaves da conta.
 */
export function esquecerConta(contaDeAgora) {
  const conta = typeof contaDeAgora === 'string' && contaDeAgora ? contaDeAgora : null;
  return emFila(async () => {
    esquecerChavesDaConta(conta);
    await apagarBanco();
  });
}

/**
 * Apaga tudo o que o espaço guardou neste aparelho: o banco inteiro e as cinco chaves. Não mexe no que está publicado
 * nem no banco do app.
 */
export function apagarTudo() {
  return emFila(async () => {
    for (const nome of Object.keys(CHAVES)) apagarChave(nome);
    await apagarBanco();
  });
}

// ───────────────────────── cópias para ver sem internet ─────────────────────────

/** Guarda a cópia de uma resposta (id como 'estado', 'inicio-tudo', 'perfil-<id>'). */
export async function guardarCopia(id, json, agoraMs = milissegundos()) {
  await gravar('copias', { id: String(id), json, guardadoEm: new Date(agoraMs).toISOString() });
}

/** A cópia guardada há no máximo 7 dias, ou null (a vencida é apagada). */
export async function copia(id, agoraMs = milissegundos()) {
  const c = await ler('copias', String(id));
  if (!c) return null;
  const quando = Date.parse(c.guardadoEm);
  if (!Number.isFinite(quando) || agoraMs - quando > DIAS_DAS_COPIAS * DIA_MS) {
    await apagar('copias', c.id);
    return null;
  }
  return c;
}

// ───────────────────────── fotos guardadas ─────────────────────────

/** Guarda a foto de uma chave ('midia/<id>/<tamanho>' ou 'rascunho/<id>/<foto>/<tamanho>'). */
export async function guardarImagem(id, blob, agoraMs = milissegundos()) {
  const bytes = Number(blob && blob.size) || 0;
  await gravar('imagens', { id, blob, tipo: (blob && blob.type) || '', bytes, usadoEm: new Date(agoraMs).toISOString() });
}

/** A foto de uma chave, ou null. As do servidor vencidas (7 dias) são apagadas; ler marca como usada agora. */
export async function imagem(id, agoraMs = milissegundos()) {
  const r = await ler('imagens', id);
  if (!r) return null;
  if (id.startsWith('midia/')) {
    const usada = Date.parse(r.usadoEm);
    if (!Number.isFinite(usada) || agoraMs - usada > LIMITE_DAS_FOTOS.dias * DIA_MS) {
      await apagar('imagens', id);
      return null;
    }
    await gravar('imagens', { ...r, usadoEm: new Date(agoraMs).toISOString() });
  }
  return r.blob || null;
}

/**
 * Fotos vindas do servidor: tira as de mais de 7 dias e, passando de 50 MB, as menos usadas. As de rascunho ficam.
 * @returns {Promise<number>} quantas saíram
 */
export async function arrumarImagens(agoraMs = milissegundos(), limite = LIMITE_DAS_FOTOS) {
  const doServidor = (await todos('imagens')).filter((r) => r.id.startsWith('midia/'));
  const sair = new Set();
  for (const r of doServidor) {
    const usada = Date.parse(r.usadoEm);
    if (!Number.isFinite(usada) || agoraMs - usada > limite.dias * DIA_MS) sair.add(r.id);
  }
  const ficam = doServidor.filter((r) => !sair.has(r.id)).sort((a, b) => Date.parse(a.usadoEm) - Date.parse(b.usadoEm));
  let total = ficam.reduce((s, r) => s + (Number(r.bytes) || 0), 0);
  for (const r of ficam) {
    if (total <= limite.bytes) break;
    sair.add(r.id);
    total -= Number(r.bytes) || 0;
  }
  await apagar('imagens', [...sair]);
  return sair.size;
}
