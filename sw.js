// Service worker do Já Deu Obra, o app da obra (VLR).
// - Guarda os arquivos do app no cache "goi-app-<versão>" e responde por ele (funciona sem internet).
// - Guarda uma SEGUNDA cópia dos arquivos no banco "goi-arquivos-do-app", que é só deste arquivo: nenhum
//   outro arquivo do app abre, limpa ou apaga esse banco. Se o cache sumir (outro site do mesmo endereço
//   pode apagar), responde pela cópia e refaz o cache.
// - Guarda sob demanda, no cache "goi-conteudo", as imagens do pacote de conteúdo (pasta conteudo/).
//   É conteúdo estático, não é dado do usuário. Os .json que ficam direto em conteudo/ (pacote.json e
//   cofre.json) NÃO entram em cache nenhum: o pedido passa direto para a rede (a página revalida com
//   cache: 'no-cache' e recebe 304 quando nada mudou; sem rede ela nem pede).
// - Primeira instalação neste aparelho em cima de outro service worker (o de um app que morava neste endereço):
//   assume na hora e recarrega as janelas abertas UMA vez, para ninguém ficar preso na tela do outro app.
//   "Outro app" é o service worker ativo que não responde à pergunta {tipo: 'estado'} com a versão; vale também
//   quando este app já passou por aqui antes (volta ao app antigo e nova publicação).
//   Entre versões deste app, a versão nova espera a pessoa tocar em "Atualizar".
// - Só apaga caches cujo nome começa com "goi-app-". Nunca apaga cache de outro app.
// - Cabe UMA cópia do app por endereço (domínio + porta): os nomes "goi-app-<versão>", "goi-conteudo",
//   "goi-arquivos-do-app" e os dados da pessoa (banco "goi-app") são do endereço inteiro, não da pasta.
//   Cópia de teste vai em outro endereço (outro domínio ou outra porta).
// - Não guarda dado do usuário no cache: só os arquivos do app listados em precache.json e o conteúdo estático.
// A linha VERSAO e o arquivo precache.json são gerados por ferramentas/gerar-precache.mjs.

const VERSAO = '8d7680aef922';
const PREFIXO = 'goi-app-';
const CACHE = PREFIXO + VERSAO;
const CACHE_DO_CONTEUDO = 'goi-conteudo';
const PASTA_DO_CONTEUDO = 'conteudo/';
const BANCO = 'goi-arquivos-do-app';
const DEPOSITO = 'arquivos';
const ESCOPO = new URL('./', self.location.href);
const SEM_GUARDAR = ['precache.json', 'sw.js'];
const MARCA_DA_PRIMEIRA_VEZ = '#primeira-vez';
const TIPOS = {
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webmanifest: 'application/manifest+json; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8',
};

function tipoDe(caminho) {
  return TIPOS[caminho.split('.').pop().toLowerCase()] || 'application/octet-stream';
}

function enderecoDe(caminho) {
  return new URL(caminho, ESCOPO).href;
}

// ───────── segunda cópia, no banco ─────────

function pedido(req) {
  return new Promise((resolver, rejeitar) => {
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rejeitar(req.error);
  });
}

function fimDaTransacao(tx) {
  return new Promise((resolver, rejeitar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => rejeitar(tx.error);
    tx.onabort = () => rejeitar(tx.error || new Error('gravação interrompida'));
  });
}

// Registros: { k: 'versao|caminho', v: versao, caminho, tipo, corpo }
// E um registro fora das versões: { k: '#primeira-vez', v: '#', haviaOutro } (veja ehPrimeiraInstalacao).
let bancoNasceuAgora = false;

function abrirBanco() {
  return new Promise((resolver, rejeitar) => {
    const req = indexedDB.open(BANCO, 1);
    req.onupgradeneeded = (evento) => {
      // oldVersion 0: o banco não existia neste aparelho. É assim que se sabe, sem listar os bancos do endereço.
      if (evento.oldVersion === 0) bancoNasceuAgora = true;
      const deposito = req.result.createObjectStore(DEPOSITO, { keyPath: 'k' });
      deposito.createIndex('porVersao', 'v');
    };
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rejeitar(req.error || new Error('banco indisponível'));
    req.onblocked = () => rejeitar(new Error('banco ocupado'));
  });
}

async function comBanco(fn) {
  const db = await abrirBanco();
  try {
    return await fn(db);
  } finally {
    db.close();
  }
}

async function guardarCopia(arquivos, lista) {
  await comBanco(async (db) => {
    const tx = db.transaction(DEPOSITO, 'readwrite');
    const fim = fimDaTransacao(tx);
    const deposito = tx.objectStore(DEPOSITO);
    for (const a of arquivos) deposito.put({ k: `${VERSAO}|${a.caminho}`, v: VERSAO, caminho: a.caminho, tipo: a.tipo, corpo: a.corpo });
    deposito.put({ k: `${VERSAO}|#lista`, v: VERSAO, caminho: '#lista', tipo: '', corpo: null, lista });
    await fim;
  });
}

async function lerCopia(caminho) {
  try {
    return await comBanco(async (db) => (await pedido(db.transaction(DEPOSITO, 'readonly').objectStore(DEPOSITO).get(`${VERSAO}|${caminho}`))) || null);
  } catch {
    return null;
  }
}

async function contarCopia() {
  try {
    return await comBanco(async (db) => {
      const n = await pedido(db.transaction(DEPOSITO, 'readonly').objectStore(DEPOSITO).index('porVersao').count(IDBKeyRange.only(VERSAO)));
      return Math.max(0, n - 1); // menos o registro da lista
    });
  } catch {
    return 0;
  }
}

async function apagarCopiasAntigas() {
  try {
    await comBanco(async (db) => {
      const tx = db.transaction(DEPOSITO, 'readwrite');
      const fim = fimDaTransacao(tx);
      const cursor = tx.objectStore(DEPOSITO).openCursor();
      cursor.onsuccess = () => {
        const c = cursor.result;
        if (!c) return;
        if (c.value.v !== VERSAO && c.value.k !== MARCA_DA_PRIMEIRA_VEZ) c.delete();
        c.continue();
      };
      await fim;
    });
  } catch { /* a cópia é uma proteção a mais: sem ela o app segue */ }
}

function respostaDaCopia(registro) {
  return new Response(registro.corpo, { status: 200, headers: { 'Content-Type': registro.tipo || tipoDe(registro.caminho), 'X-Goi-Origem': 'copia' } });
}

let refazendo = null;

/** Recria o cache inteiro a partir da cópia do banco. */
function refazerCache() {
  if (!refazendo) {
    refazendo = (async () => {
      const registroLista = await lerCopia('#lista');
      if (!registroLista || !Array.isArray(registroLista.lista)) return;
      const cache = await caches.open(CACHE);
      for (const caminho of registroLista.lista) {
        const registro = await lerCopia(caminho);
        if (registro && registro.corpo) await cache.put(enderecoDe(caminho), respostaDaCopia(registro));
      }
    })().catch(() => {}).finally(() => { refazendo = null; });
  }
  return refazendo;
}

// ───────── primeira instalação neste aparelho ─────────

async function lerMarca() {
  try {
    return await comBanco(async (db) => (await pedido(db.transaction(DEPOSITO, 'readonly').objectStore(DEPOSITO).get(MARCA_DA_PRIMEIRA_VEZ))) || null);
  } catch {
    return null;
  }
}

async function gravarMarca(haviaOutro) {
  await comBanco(async (db) => {
    const tx = db.transaction(DEPOSITO, 'readwrite');
    const fim = fimDaTransacao(tx);
    tx.objectStore(DEPOSITO).put({ k: MARCA_DA_PRIMEIRA_VEZ, v: '#', haviaOutro });
    await fim;
  });
}

async function apagarMarca() {
  await comBanco(async (db) => {
    const tx = db.transaction(DEPOSITO, 'readwrite');
    const fim = fimDaTransacao(tx);
    tx.objectStore(DEPOSITO).delete(MARCA_DA_PRIMEIRA_VEZ);
    await fim;
  });
}

/** Quanto tempo esperar a resposta do service worker ativo antes de concluir que ele é de outro app. */
const PRAZO_DA_PERGUNTA = 3000;

/**
 * O service worker ativo deste registro é deste app? Pergunta a ele {tipo: 'estado'} por um canal: toda versão
 * deste app responde com a versão. Quem não responde no prazo (ou responde sem versão) é de outro app.
 * O prazo é folgado de propósito: um service worker parado leva um tempo para acordar no celular, e concluir
 * "é outro app" por engano recarregaria as janelas sem a pessoa pedir.
 */
function ativoEhDesteApp() {
  const ativo = self.registration.active;
  if (!ativo) return Promise.resolve(false);
  return new Promise((resolver) => {
    const canal = new MessageChannel();
    const relogio = setTimeout(() => resolver(false), PRAZO_DA_PERGUNTA);
    canal.port1.onmessage = (evento) => {
      clearTimeout(relogio);
      const resposta = evento.data || {};
      resolver(typeof resposta.versao === 'string' && resposta.versao !== '' && typeof resposta.total === 'number');
    };
    try {
      ativo.postMessage({ tipo: 'estado' }, [canal.port2]);
    } catch {
      clearTimeout(relogio);
      resolver(false);
    }
  });
}

/**
 * É a primeira vez que este app se instala neste aparelho? Olha no começo da instalação, antes de criar
 * qualquer cache. Dois jeitos de ser a primeira vez:
 * - já existe um service worker ativo neste registro e ele NÃO é deste app (veja ativoEhDesteApp). Cobre a volta
 *   ao app antigo seguida de nova publicação (o antigo apagou os caches, mas o banco ficou) e o app já aberto em
 *   outra pasta do mesmo endereço;
 * - não existe nenhum cache "goi-*" e o banco "goi-arquivos-do-app" não existia (nasce agora).
 * A resposta fica guardada no próprio banco, porque o service worker pode ser reiniciado entre instalar e
 * ativar, e porque uma instalação que falhou no meio precisa continuar valendo como a primeira.
 * @returns {Promise<{primeiraVez: boolean, haviaOutro: boolean}>} haviaOutro: já existia um service worker ativo aqui
 */
async function ehPrimeiraInstalacao() {
  try {
    const semCacheDoApp = !(await caches.keys()).some((nome) => nome.startsWith('goi-'));
    bancoNasceuAgora = false;
    const marca = await lerMarca(); // abre o banco: se ele não existia, nasce aqui
    if (marca) return { primeiraVez: true, haviaOutro: marca.haviaOutro === true };
    if (self.registration.active && !(await ativoEhDesteApp())) {
      // O que está respondendo neste registro é outro app: assume e recarrega as janelas uma vez.
      await gravarMarca(true);
      return { primeiraVez: true, haviaOutro: true };
    }
    if (!semCacheDoApp || !bancoNasceuAgora) return { primeiraVez: false, haviaOutro: false };
    const haviaOutro = Boolean(self.registration.active);
    await gravarMarca(haviaOutro);
    return { primeiraVez: true, haviaOutro };
  } catch {
    return { primeiraVez: false, haviaOutro: false };
  }
}

/** Depois de assumir na primeira instalação: recarrega uma vez as janelas que estavam com o outro app. */
async function recarregarJanelasUmaVez() {
  const marca = await lerMarca();
  if (!marca) return;
  try {
    await apagarMarca(); // antes de recarregar: é uma vez só, dê certo ou não
  } catch {
    return;
  }
  if (marca.haviaOutro !== true) return; // não havia outro app na tela: a página aberta já é a deste app
  let janelas = [];
  try {
    janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  } catch {
    return;
  }
  for (const janela of janelas) {
    try {
      // Sem a parte depois de "#": com ela o navegador não recarrega a página.
      // Sem esperar a resposta: a página nova só chega depois que a ativação termina, e a ativação termina
      // quando esta função volta. Esperar aqui travaria os dois.
      janela.navigate(janela.url.split('#')[0]).catch(() => { /* se a recarga falhar, não faz mais nada */ });
    } catch { /* se a recarga falhar, não faz mais nada */ }
  }
}

// ───────── instalar e ativar ─────────

async function instalar() {
  const { primeiraVez } = await ehPrimeiraInstalacao();
  const resposta = await fetch(enderecoDe('precache.json'), { cache: 'no-store' });
  if (!resposta.ok) throw new Error(`precache.json: ${resposta.status}`);
  const lista = (await resposta.json()).arquivos;
  if (!Array.isArray(lista) || !lista.length) throw new Error('precache.json sem arquivos');

  const cache = await caches.open(CACHE);
  const copias = [];
  for (let i = 0; i < lista.length; i += 8) {
    await Promise.all(lista.slice(i, i + 8).map(async (caminho) => {
      // no-store: o arquivo novo não fica no cache HTTP do navegador. Se ficasse, a volta ao app antigo dentro do
      // prazo do cabeçalho (max-age) pegaria o index.html deste app em vez do dele.
      const r = await fetch(enderecoDe(caminho), { cache: 'no-store' });
      if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
      const corpo = await r.arrayBuffer();
      const tipo = r.headers.get('Content-Type') || tipoDe(caminho);
      await cache.put(enderecoDe(caminho), new Response(corpo.slice(0), { status: 200, headers: { 'Content-Type': tipo } }));
      copias.push({ caminho, tipo, corpo });
    }));
  }
  try {
    await guardarCopia(copias, lista);
  } catch { /* sem a cópia o app ainda funciona pelo cache */ }

  // Primeira instalação neste aparelho: assume logo, mesmo se já houver outro service worker ativo neste
  // endereço (o de outro app), para o app já abrir sem internet e a pessoa não ficar presa na tela antiga.
  // Atualização entre versões deste app: espera a pessoa tocar em "Atualizar" (ou fechar todas as abas).
  if (primeiraVez || !self.registration.active) await self.skipWaiting();
}

async function ativar() {
  const nomes = await caches.keys();
  await Promise.all(nomes.filter((n) => n.startsWith(PREFIXO) && n !== CACHE).map((n) => caches.delete(n)));
  await apagarCopiasAntigas();
  await self.clients.claim();
  await recarregarJanelasUmaVez();
}

self.addEventListener('install', (evento) => evento.waitUntil(instalar()));
self.addEventListener('activate', (evento) => evento.waitUntil(ativar()));

// ───────── responder ─────────

async function doCache(caminho) {
  try {
    // caches.open criaria vazio o cache que sumiu; has() só olha.
    if (!(await caches.has(CACHE))) return null;
    const cache = await caches.open(CACHE);
    return (await cache.match(enderecoDe(caminho))) || null;
  } catch {
    return null;
  }
}

async function guardado(caminho) {
  const achado = await doCache(caminho);
  if (achado) return achado;
  const registro = await lerCopia(caminho);
  if (registro && registro.corpo) {
    refazerCache();
    return respostaDaCopia(registro);
  }
  return null;
}

async function responder(pedidoDaPagina, caminho) {
  const local = await guardado(caminho);
  if (local) return local;
  try {
    return await fetch(pedidoDaPagina);
  } catch (erro) {
    if (pedidoDaPagina.mode === 'navigate') {
      const inicio = await guardado('index.html');
      if (inicio) return inicio;
    }
    throw erro;
  }
}

// ───────── pacote de conteúdo (pasta conteudo/) ─────────

async function guardarConteudo(req, resposta) {
  if (!resposta || !resposta.ok || resposta.type === 'opaque' || resposta.status !== 200) return;
  try {
    const cache = await caches.open(CACHE_DO_CONTEUDO);
    await cache.put(req.url, resposta);
  } catch { /* sem espaço: segue sem guardar */ }
}

async function conteudoGuardado(req) {
  try {
    if (!(await caches.has(CACHE_DO_CONTEUDO))) return null;
    const cache = await caches.open(CACHE_DO_CONTEUDO);
    return (await cache.match(req.url)) || null;
  } catch {
    return null;
  }
}

// Imagens e pranchas: primeiro o que já está guardado; senão a rede, guardando para a próxima vez.
async function responderConteudo(req) {
  const local = await conteudoGuardado(req);
  if (local) return local;
  const resposta = await fetch(req);
  await guardarConteudo(req, resposta.clone());
  return resposta;
}

// Os .json direto em conteudo/ (pacote.json e cofre.json) não entram no cache goi-conteudo (contrato,
// "Acertos depois da conferência do conversor"): o pedido passa direto, e a página revalida com o servidor.
function ehJsonDoConteudo(caminho) {
  return /^[^/]+\.json$/.test(caminho.slice(PASTA_DO_CONTEUDO.length));
}

self.addEventListener('fetch', (evento) => {
  const req = evento.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(ESCOPO.pathname)) return;
  let caminho = url.pathname.slice(ESCOPO.pathname.length);
  if (caminho === '') caminho = 'index.html';
  if (SEM_GUARDAR.includes(caminho)) return;
  if (caminho.startsWith(PASTA_DO_CONTEUDO)) {
    if (req.headers.has('range')) return; // pedido de pedaço de arquivo: deixa o navegador resolver
    if (ehJsonDoConteudo(caminho)) return; // pacote.json e cofre.json: direto da rede, sem guardar
    evento.respondWith(responderConteudo(req));
    return;
  }
  evento.respondWith(responder(req, caminho));
});

// ───────── conversa com a página ─────────

async function estado() {
  let total = 0;
  let noCache = 0;
  const registroLista = await lerCopia('#lista');
  const lista = registroLista && Array.isArray(registroLista.lista) ? registroLista.lista : null;
  try {
    if (await caches.has(CACHE)) {
      const cache = await caches.open(CACHE);
      noCache = (await cache.keys()).length;
    }
  } catch {
    noCache = 0;
  }
  const naCopia = await contarCopia();
  total = lista ? lista.length : Math.max(noCache, naCopia);
  return { versao: VERSAO, total, noCache, naCopia };
}

// Quais destas imagens do pacote (endereços completos) já estão no cache do conteúdo: a página pergunta antes de
// pôr o src sem rede (js/telas/conteudo/comum.js), e só o service worker abre o cache pelo nome.
const MAXIMO_DE_ENDERECOS = 1000;
async function guardadosNoConteudo(enderecos) {
  const lista = (Array.isArray(enderecos) ? enderecos : []).slice(0, MAXIMO_DE_ENDERECOS);
  const nao = lista.map(() => false);
  try {
    if (!(await caches.has(CACHE_DO_CONTEUDO))) return nao;
    const cache = await caches.open(CACHE_DO_CONTEUDO);
    return await Promise.all(lista.map(async (endereco) => {
      try {
        const url = new URL(String(endereco), self.location.href);
        if (url.origin !== self.location.origin || !url.pathname.startsWith(ESCOPO.pathname + PASTA_DO_CONTEUDO)) return false;
        return Boolean(await cache.match(url.href));
      } catch {
        return false;
      }
    }));
  } catch {
    return nao;
  }
}

self.addEventListener('message', (evento) => {
  const m = evento.data || {};
  if (m.tipo === 'ativar') {
    self.skipWaiting();
  } else if (m.tipo === 'estado' && evento.ports && evento.ports[0]) {
    evento.waitUntil(estado().then((e) => evento.ports[0].postMessage(e)).catch(() => evento.ports[0].postMessage({ versao: VERSAO, total: 0, noCache: 0, naCopia: 0 })));
  } else if (m.tipo === 'guardados' && evento.ports && evento.ports[0]) {
    evento.waitUntil(guardadosNoConteudo(m.enderecos).then((r) => evento.ports[0].postMessage(r)));
  }
});
