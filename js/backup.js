// Backup: exportar e importar tudo do app em um arquivo .zip sem compressão.
// Dentro do .zip: dados.json (todos os documentos) e a pasta arquivos/ (fotos, notas, projetos, comprovantes).
// O arquivo é montado com partes Blob, um arquivo por vez, sem carregar tudo na memória.
// O backup NÃO leva endereço nem chave de servidor. Importar substitui só o que é deste app (banco e chaves "goi-").
// O que veio do cofre só vai no backup de quem pode abrir o cofre (titular, ou consultor com "abrirCofre"); sem
// conta, ou com outra conta, o backup sai sem nada do cofre. A chave dos arquivos do cofre nunca vai.

import * as dados from './dados.js';
import * as tempo from './tempo.js';
import { NOME, NOMES_ANTIGOS } from './marca.js';
import { semOCofreDaConta } from './nucleo/privacidade.js';
import { conferirTijolosDoBackup } from './nucleo/tijolos.js';
import { manterEncerradasDoAparelho } from './nucleo/consultas.js';
import { tabelaDeTijolos } from './permissoes.js';

// Data (instante) do último backup entregue neste aparelho (chave "goi-ultimo-backup").
const CHAVE_DO_ULTIMO_BACKUP = 'ultimo-backup';

/** Guarda a hora do backup que acabou de ser entregue (salvo ou enviado). */
export function registrarBackupEntregue(instante = tempo.agora()) {
  dados.local.gravar(CHAVE_DO_ULTIMO_BACKUP, instante);
}

/** Quando foi o último backup entregue neste aparelho, ou null. */
export function ultimoBackup() {
  const valor = dados.local.ler(CHAVE_DO_ULTIMO_BACKUP);
  return typeof valor === 'string' && valor ? valor : null;
}

const FORMATO = 'goi-backup';
const VERSAO = 1;
const NAO_E_BACKUP = `Este arquivo não é um backup do ${NOME}.`;

/**
 * O backup é deste app? Aceita o nome de hoje e os nomes antigos (o backup feito antes da troca de nome para BateLaje,
 * com "Guia de Obra Inteligente", continua entrando). Backup sem o campo também entra (o formato é que diz).
 */
function appAceito(app) {
  return app === undefined || app === null || app === NOME || NOMES_ANTIGOS.includes(app);
}
const PEDACO = 4 * 1024 * 1024;
const LIMITE_ZIP = 0xFFFFFFFF;
const EXTENSOES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'application/pdf': 'pdf', 'text/csv': 'csv', 'text/plain': 'txt' };

// ───────────────────────── CRC-32 ─────────────────────────

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crcSeguir(crc, bytes) {
  let c = crc;
  for (let i = 0; i < bytes.length; i += 1) c = TABELA_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return c;
}

/** CRC-32 de um Blob, lido em pedaços para não encher a memória. */
async function crcDoBlob(blob) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < blob.size; i += PEDACO) {
    c = crcSeguir(c, new Uint8Array(await blob.slice(i, i + PEDACO).arrayBuffer()));
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// ───────────────────────── escrever o .zip ─────────────────────────

function dataDos(d) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const dia = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { hora, dia };
}

function cabecalhoLocal(nome, crc, tamanho, quando) {
  const b = new Uint8Array(30 + nome.length);
  const v = new DataView(b.buffer);
  v.setUint32(0, 0x04034B50, true);
  v.setUint16(4, 20, true);
  v.setUint16(6, 0x0800, true); // nomes em UTF-8
  v.setUint16(8, 0, true); // sem compressão
  v.setUint16(10, quando.hora, true);
  v.setUint16(12, quando.dia, true);
  v.setUint32(14, crc, true);
  v.setUint32(18, tamanho, true);
  v.setUint32(22, tamanho, true);
  v.setUint16(26, nome.length, true);
  v.setUint16(28, 0, true);
  b.set(nome, 30);
  return b;
}

function entradaCentral(nome, crc, tamanho, quando, posicao) {
  const b = new Uint8Array(46 + nome.length);
  const v = new DataView(b.buffer);
  v.setUint32(0, 0x02014B50, true);
  v.setUint16(4, 20, true);
  v.setUint16(6, 20, true);
  v.setUint16(8, 0x0800, true);
  v.setUint16(10, 0, true);
  v.setUint16(12, quando.hora, true);
  v.setUint16(14, quando.dia, true);
  v.setUint32(16, crc, true);
  v.setUint32(20, tamanho, true);
  v.setUint32(24, tamanho, true);
  v.setUint16(28, nome.length, true);
  v.setUint32(42, posicao, true);
  b.set(nome, 46);
  return b;
}

function fimDoZip(quantos, tamanhoCentral, posicaoCentral) {
  const b = new Uint8Array(22);
  const v = new DataView(b.buffer);
  v.setUint32(0, 0x06054B50, true);
  v.setUint16(8, quantos, true);
  v.setUint16(10, quantos, true);
  v.setUint32(12, tamanhoCentral, true);
  v.setUint32(16, posicaoCentral, true);
  return b;
}

/**
 * Monta um .zip sem compressão a partir de arquivos entregues um por vez.
 * @param {AsyncIterable<{nome: string, blob: Blob}>|Iterable<{nome: string, blob: Blob}>} entradas
 * @returns {Promise<Blob>}
 */
export async function montarZip(entradas) {
  const texto = new TextEncoder();
  const quando = dataDos(tempo.data());
  const partes = [];
  const central = [];
  let posicao = 0;
  let quantos = 0;
  for await (const { nome, blob } of entradas) {
    const nomeBytes = texto.encode(nome);
    const crc = await crcDoBlob(blob);
    const local = cabecalhoLocal(nomeBytes, crc, blob.size, quando);
    central.push(entradaCentral(nomeBytes, crc, blob.size, quando, posicao));
    // A parte é o próprio Blob: o navegador guarda a referência, não uma cópia na memória.
    partes.push(local, blob);
    posicao += local.length + blob.size;
    quantos += 1;
    if (posicao > LIMITE_ZIP || quantos > 0xFFFF) throw new Error('backup grande demais para um arquivo só');
  }
  const tamanhoCentral = central.reduce((s, c) => s + c.length, 0);
  if (posicao + tamanhoCentral > LIMITE_ZIP) throw new Error('backup grande demais para um arquivo só');
  return new Blob([...partes, ...central, fimDoZip(quantos, tamanhoCentral, posicao)], { type: 'application/zip' });
}

// ───────────────────────── ler o .zip ─────────────────────────

async function bytesDe(blob, inicio, fim) {
  return new Uint8Array(await blob.slice(inicio, fim).arrayBuffer());
}

/**
 * Lê o índice de um .zip sem carregar o conteúdo.
 * @returns {Promise<Map<string, {nome: string, metodo: number, crc: number, comprimido: number, tamanho: number, posicao: number}>>}
 */
export async function lerIndiceDoZip(arquivo) {
  if (arquivo.size < 22) throw new Error('arquivo pequeno demais para ser um backup');
  const caudaInicio = Math.max(0, arquivo.size - 65557);
  const cauda = await bytesDe(arquivo, caudaInicio, arquivo.size);
  const vc = new DataView(cauda.buffer);
  let fim = -1;
  for (let i = cauda.length - 22; i >= 0; i -= 1) {
    if (vc.getUint32(i, true) === 0x06054B50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error('o arquivo não é um .zip');
  const quantos = vc.getUint16(fim + 10, true);
  const tamanhoCentral = vc.getUint32(fim + 12, true);
  const posicaoCentral = vc.getUint32(fim + 16, true);
  if (posicaoCentral + tamanhoCentral > arquivo.size) throw new Error('o .zip está cortado');
  const central = await bytesDe(arquivo, posicaoCentral, posicaoCentral + tamanhoCentral);
  const v = new DataView(central.buffer);
  const texto = new TextDecoder('utf-8');
  const indice = new Map();
  let p = 0;
  for (let n = 0; n < quantos; n += 1) {
    if (p + 46 > central.length || v.getUint32(p, true) !== 0x02014B50) throw new Error('o índice do .zip está quebrado');
    const metodo = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const comprimido = v.getUint32(p + 20, true);
    const tamanho = v.getUint32(p + 24, true);
    const tamanhoNome = v.getUint16(p + 28, true);
    const tamanhoExtra = v.getUint16(p + 30, true);
    const tamanhoComentario = v.getUint16(p + 32, true);
    const posicao = v.getUint32(p + 42, true);
    const nome = texto.decode(central.subarray(p + 46, p + 46 + tamanhoNome));
    indice.set(nome, { nome, metodo, crc, comprimido, tamanho, posicao });
    p += 46 + tamanhoNome + tamanhoExtra + tamanhoComentario;
  }
  return indice;
}

/** Conteúdo de uma entrada do .zip, como Blob. Aceita sem compressão e, se o navegador souber, "deflate". */
async function conteudoDaEntrada(arquivo, entrada, tipo = '') {
  const local = await bytesDe(arquivo, entrada.posicao, entrada.posicao + 30);
  const v = new DataView(local.buffer);
  if (local.length < 30 || v.getUint32(0, true) !== 0x04034B50) throw new Error(`entrada quebrada no .zip: ${entrada.nome}`);
  const inicio = entrada.posicao + 30 + v.getUint16(26, true) + v.getUint16(28, true);
  const bruto = arquivo.slice(inicio, inicio + entrada.comprimido, tipo);
  // Cópia na memória, não um pedaço do .zip: guardado no banco, o pedaço continuaria apontando para o arquivo
  // escolhido, e as fotos sumiriam quando o .zip fosse apagado (aba anônima, por exemplo).
  if (entrada.metodo === 0) return new Blob([await bruto.arrayBuffer()], { type: tipo });
  if (entrada.metodo === 8 && typeof DecompressionStream === 'function') {
    const aberto = bruto.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Blob([await new Response(aberto).blob()], { type: tipo });
  }
  throw new Error('este .zip foi comprimido de um jeito que o app não abre');
}

// ───────────────────────── exportar ─────────────────────────

/** Nome do arquivo de backup: só a data. */
export function nomeDoBackup(dia = tempo.data()) {
  const p = (n) => String(n).padStart(2, '0');
  return `backup-${dia.getFullYear()}-${p(dia.getMonth() + 1)}-${p(dia.getDate())}.zip`;
}

function extensaoDe(tipo) {
  return EXTENSOES[String(tipo || '').split(';')[0].trim().toLowerCase()] || 'bin';
}

/**
 * Exporta tudo do app para um .zip.
 * @param {{aoAndar?: (feitos: number, total: number) => void}} [o]
 * @returns {Promise<{blob: Blob, nome: string, registros: number, arquivos: number}>}
 */
export async function exportar(o = {}) {
  const sessao = dados.local.ler('sessao');
  const contaAtiva = sessao && typeof sessao.conta === 'string' ? sessao.conta : null;
  // A conta precisa existir neste aparelho para contar como "quem está usando".
  const todos = await dados.tudo();
  const contaExiste = Boolean(contaAtiva) && todos.some((p) => p.colecao === 'contas' && p.doc.id === contaAtiva && !p.doc.removido);
  const pares = semOCofreDaConta(todos, contaExiste ? contaAtiva : null);
  const ids = await dados.idsDeArquivos();
  const manifesto = [];
  for (const id of ids) {
    const info = await dados.infoArquivo(id);
    if (info) manifesto.push({ id, caminho: `arquivos/${id}.${extensaoDe(info.tipo)}`, tipo: info.tipo, tamanho: info.tamanho, nome: info.nome || '', criadoEm: info.criadoEm || null });
  }
  const conteudo = {
    formato: FORMATO,
    versao: VERSAO,
    app: NOME,
    geradoEm: tempo.agora(),
    registros: pares.length,
    conta: contaExiste ? contaAtiva : null,
    docs: pares.map(({ colecao, doc }) => ({ colecao, id: doc.id, dados: doc })),
    arquivos: manifesto,
  };
  const total = manifesto.length + 1;
  let feitos = 0;
  const andar = () => {
    feitos += 1;
    if (typeof o.aoAndar === 'function') o.aoAndar(feitos, total);
  };
  async function* entradas() {
    yield { nome: 'dados.json', blob: new Blob([JSON.stringify(conteudo)], { type: 'application/json' }) };
    andar();
    for (const item of manifesto) {
      // Um arquivo por vez: lê do depósito, entrega e segue.
      const blob = await dados.lerArquivo(item.id);
      if (blob) yield { nome: item.caminho, blob };
      andar();
    }
  }
  const blob = await montarZip(entradas());
  return { blob, nome: nomeDoBackup(), registros: pares.length, arquivos: manifesto.length };
}

// ───────────────────────── importar ─────────────────────────

/**
 * Abre um arquivo de backup e diz o que tem dentro, sem mudar nada no aparelho.
 * @param {Blob} arquivo
 * @returns {Promise<{ok: boolean, motivo?: string, geradoEm?: string, registros?: number, arquivos?: number, tamanho?: number,
 *   naoBatem?: number, aplicar?: Function}>} naoBatem: quantos lançamentos de Tijolos e planos não batem com a tabela
 *   do app (conferência barata; veja conferirTijolosDoBackup em js/nucleo/tijolos.js)
 *   aplicar({ aoAndar }) substitui tudo do app pelo conteúdo do backup e devolve { registros, arquivos, ignorados, comDefeito,
 *   mantidas }; mantidas: consultas que já tinham terminado neste aparelho e ficaram como estavam (com o acerto da
 *   reserva), mesmo abertas no backup (veja manterEncerradasDoAparelho em js/nucleo/consultas.js).
 */
export async function ler(arquivo) {
  let indice;
  let conteudo;
  try {
    indice = await lerIndiceDoZip(arquivo);
    const entrada = indice.get('dados.json');
    if (!entrada) return { ok: false, motivo: NAO_E_BACKUP };
    const blob = await conteudoDaEntrada(arquivo, entrada, 'application/json');
    if ((await crcDoBlob(blob)) !== entrada.crc) return { ok: false, motivo: 'O arquivo de backup está com defeito.' };
    conteudo = JSON.parse(await blob.text());
  } catch (erro) {
    return { ok: false, motivo: 'Não foi possível abrir este arquivo como backup.', detalhe: String(erro && erro.message ? erro.message : erro) };
  }
  if (!conteudo || conteudo.formato !== FORMATO || !Array.isArray(conteudo.docs) || !appAceito(conteudo.app)) {
    return { ok: false, motivo: NAO_E_BACKUP };
  }
  if (Number(conteudo.versao) > VERSAO) return { ok: false, motivo: 'Este backup foi feito por uma versão mais nova do app.' };

  const pares = [];
  let ignorados = 0;
  for (const item of conteudo.docs) {
    const doc = item && item.dados;
    if (item && dados.colecaoValida(item.colecao) && doc && typeof doc === 'object' && !Array.isArray(doc) && dados.idValido(doc.id) && doc.id === item.id) {
      pares.push({ colecao: item.colecao, doc });
    } else {
      ignorados += 1;
    }
  }
  const manifesto = (Array.isArray(conteudo.arquivos) ? conteudo.arquivos : []).filter((a) => a && dados.idValido(a.id) && typeof a.caminho === 'string' && indice.has(a.caminho));
  // Conferência barata dos Tijolos e do plano (não é proteção de verdade): a tela avisa o que não bate com a tabela.
  let conferencia = { tijolos: [], contas: [], total: 0 };
  try {
    conferencia = conferirTijolosDoBackup(pares, await tabelaDeTijolos(), tempo.diaLocal());
  } catch (erro) {
    console.error('Não deu para conferir os Tijolos do backup:', erro);
  }

  // Na mesma fila da sincronização: uma volta que esteja recebendo do servidor termina antes da troca, e o que ela
  // trouxe não cai no banco novo (achado da conferência do Marco 3).
  function aplicar(o = {}) {
    return dados.emOrdemNoAparelho(dados.FILA_DA_SINCRONIZACAO, () => aplicarAgora(o));
  }

  async function aplicarAgora(o = {}) {
    const total = manifesto.length + 1;
    let feitos = 0;
    let comDefeito = 0;
    const andar = () => {
      feitos += 1;
      if (typeof o.aoAndar === 'function') o.aoAndar(feitos, total);
    };
    await dados.limparArquivos();
    for (const item of manifesto) {
      const entrada = indice.get(item.caminho);
      try {
        const blob = await conteudoDaEntrada(arquivo, entrada, typeof item.tipo === 'string' ? item.tipo : '');
        if ((await crcDoBlob(blob)) !== entrada.crc) throw new Error('conteúdo diferente do esperado');
        await dados.gravarArquivo(blob, { id: item.id, nome: typeof item.nome === 'string' ? item.nome : '', criadoEm: typeof item.criadoEm === 'string' ? item.criadoEm : undefined });
      } catch {
        comDefeito += 1;
      }
      andar();
    }
    // Só as chaves deste app mudam: a sessão volta para a conta do backup e o resto é apagado uma a uma.
    for (const chave of dados.local.chaves()) {
      if (!dados.CHAVES_QUE_FICAM.includes(chave)) dados.local.apagar(chave);
    }
    const temConta = typeof conteudo.conta === 'string' && pares.some((p) => p.colecao === 'contas' && p.doc.id === conteudo.conta && !p.doc.removido);
    if (temConta) dados.local.gravar('sessao', { conta: conteudo.conta, verComo: null });
    // Consulta que já terminou neste aparelho não reabre com o backup de antes, e o acerto da reserva (consumo,
    // devolução) que já existe aqui fica: os Tijolos do app não voltam duas vezes (conferência do Marco 6).
    const juntos = manterEncerradasDoAparelho(pares, await dados.tudo());
    const registros = await dados.substituirDocumentos(juntos.pares);
    andar();
    return { registros, arquivos: manifesto.length - comDefeito, ignorados, comDefeito, mantidas: juntos.mantidas };
  }

  return {
    ok: true,
    geradoEm: typeof conteudo.geradoEm === 'string' ? conteudo.geradoEm : '',
    registros: pares.length,
    arquivos: manifesto.length,
    ignorados,
    tamanho: arquivo.size,
    naoBatem: conferencia.total,
    aplicar,
  };
}
