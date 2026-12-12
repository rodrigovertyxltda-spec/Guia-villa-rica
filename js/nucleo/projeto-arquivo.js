// Os leitores dos projetos de engenharia juntos: escolhe o leitor pelo tipo do anexo e abre o arquivo (PDF com
// texto, DXF em texto ou texto solto). Imagem e PDF sem texto (escaneado) não se leem aqui: a resposta diz
// `precisaIA: true` e a tela oferece a leitura com IA (js/servicos/ia-projetos.js). Contrato em docs/projetos-ler.md.

import { textoDoPdf } from './pdf-ler.js';
import { lerEstrutural } from './projeto-estrutural.js';
import { lerEletrico } from './projeto-eletrico.js';
import { lerHidraulico } from './projeto-hidraulico.js';
import { lerMemorial } from './projeto-memorial.js';
import { TIPOS_LIDOS } from './projeto-medicoes.js';

/** O leitor de cada tipo de projeto. */
export const LEITORES = Object.freeze({ estrutural: lerEstrutural, eletrico: lerEletrico, hidraulico: lerHidraulico, memorial: lerMemorial });

function semLeitura(tipo, motivo, extra = {}) {
  return { ok: false, tipo, medicoes: [], parametros: [], avisos: [], naoLido: [motivo], ...extra };
}

/**
 * Lê um projeto já em texto ou em DXF (síncrono, puro).
 * @param {'estrutural'|'eletrico'|'hidraulico'|'memorial'} tipo
 * @param {{texto?: string|string[], dxf?: string, entidades?: object}} entrada
 */
export function lerProjeto(tipo, entrada = {}) {
  const ler = LEITORES[tipo];
  if (!ler) return semLeitura(tipo, 'O app não lê este tipo de projeto.');
  try {
    return ler(entrada || {});
  } catch {
    return semLeitura(tipo, 'Não deu para ler este arquivo.');
  }
}

const decodificar = (bytes) => new TextDecoder('utf-8', { fatal: false }).decode(bytes);

/**
 * Lê o arquivo anexado de um projeto: PDF (o texto, por textoDoPdf), DXF (texto ASCII) ou texto. Imagem: precisaIA.
 * @param {'estrutural'|'eletrico'|'hidraulico'|'memorial'} tipo
 * @param {{bytes: Uint8Array|ArrayBuffer, nome?: string, mime?: string}} arquivo
 * @returns {Promise<{ok: boolean, tipo: string, medicoes: object[], parametros: object[], avisos: string[], naoLido: string[], precisaIA?: boolean}>}
 */
export async function lerArquivoDoProjeto(tipo, arquivo = {}) {
  if (!TIPOS_LIDOS.includes(tipo)) return semLeitura(tipo, 'O app não lê este tipo de projeto.');
  const bytes = arquivo.bytes instanceof Uint8Array ? arquivo.bytes : new Uint8Array(arquivo.bytes || []);
  if (!bytes.length) return semLeitura(tipo, 'O arquivo está vazio.');
  const cabeca = String.fromCharCode(...bytes.subarray(0, Math.min(bytes.length, 1024)));
  const nome = String(arquivo.nome || '').toLowerCase();
  const mime = String(arquivo.mime || '').toLowerCase();
  if (cabeca.includes('%PDF-')) {
    const r = await textoDoPdf(bytes);
    if (!r.ok) return semLeitura(tipo, r.texto, r.motivo === 'sem-texto' ? { precisaIA: true } : {});
    return lerProjeto(tipo, { texto: r.linhas });
  }
  const imagem = /^image\//.test(mime) || /^\x89PNG|^\xff\xd8\xff|^GIF8|^RIFF/.test(cabeca);
  if (imagem) return semLeitura(tipo, 'Imagem: o app só lê com a IA.', { precisaIA: true });
  if (/^AC10\d\d/.test(cabeca)) return semLeitura(tipo, 'Arquivo DWG: salve como DXF ou PDF para o app ler.');
  const texto = decodificar(bytes);
  if (/\bSECTION\b/.test(texto.slice(0, 65536)) && /\b(ENTITIES|HEADER)\b/.test(texto.slice(0, 200000)) || nome.endsWith('.dxf')) {
    return lerProjeto(tipo, { dxf: texto });
  }
  if (/[\x00-\x08\x0e-\x1f]/.test(texto.slice(0, 4096))) return semLeitura(tipo, 'O app não sabe abrir este tipo de arquivo. Mande PDF, DXF ou foto.');
  return lerProjeto(tipo, { texto });
}
