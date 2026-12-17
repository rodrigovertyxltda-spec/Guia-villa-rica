// Entregar um arquivo para a pessoa: relatório, material do mês, comprovante, backup.
// DENTRO DO CLAUDE (o link com IA): a página não baixa arquivo sozinha; o arquivo sai pela capacidade "downloads"
// da página (save({filename, data}): a pessoa confirma lá). Recusada ou indisponível, o texto certo aparece.
// FORA DO CLAUDE (o link do GitHub), como sempre:
// 1) compartilhamento do sistema, com o arquivo (navigator.share), quando o aparelho tem;
// 2) senão, download;
// 3) senão, um aviso na tela.
// Chame dentro de um toque (o navegador só deixa compartilhar e baixar assim).
// Também aqui: abrir um link em outra janela (WhatsApp, o outro link do app). Dentro do Claude a janela nova pode
// ser barrada: aí o app mostra o texto para copiar.

import { aviso, folha, html, botao, copiar } from './ui.js';
import * as ia from './servicos/ia.js';

/** Textos de quando o arquivo não sai pelo Claude (os mesmos em todas as telas). */
export const TEXTOS_DO_ARQUIVO = Object.freeze({
  indisponivel: 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.',
  semDownloadsNoClaude: 'Este link não salva arquivos. Abra o app no navegador ou no computador para salvar.',
  espere: 'Muitos arquivos de uma vez. Espere um pouco e tente de novo.',
  grande: 'O arquivo é grande demais para salvar por aqui. Abra o app no navegador ou no computador para salvar.',
  defeito: 'Não deu para salvar este arquivo por aqui. Abra o app no navegador ou no computador para salvar.',
  emZip: 'Este tipo de arquivo não sai sozinho por aqui: ele foi salvo dentro de um .zip. Abra o .zip para usar o arquivo.',
});

let downloadsFora = false; // a página do Claude disse que não dá (unavailable, not_granted...): não tenta de novo nesta visita
if (ia.noClaude()) ia.capacidadeDoClaude('downloads'); // pergunta uma vez ao abrir, para o toque não esperar

function origemRestrita() {
  try {
    return window.origin === 'null';
  } catch {
    return true;
  }
}

/** O que este aparelho consegue fazer com um arquivo: { compartilhar, baixar }. */
export function capacidades(arquivo) {
  let compartilhar = false;
  try {
    compartilhar = typeof navigator.share === 'function' && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [arquivo || new File(['x'], 'teste.pdf', { type: 'application/pdf' })] });
  } catch {
    compartilhar = false;
  }
  let baixar = false;
  try {
    baixar = !origemRestrita() && 'download' in HTMLAnchorElement.prototype && typeof URL.createObjectURL === 'function';
  } catch {
    baixar = false;
  }
  return { compartilhar, baixar };
}

/** Deixa um nome de arquivo só com letras simples, números, ponto e traço. Dado de pessoa nunca entra em nome de arquivo. */
export function nomeLimpo(nome) {
  const limpo = String(nome ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/-*\.+-*/g, '.')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 80);
  return limpo || 'arquivo';
}

function baixar(blob, nome) {
  const endereco = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = endereco;
  link.download = nome;
  link.rel = 'noopener';
  link.className = 'so-leitor';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 60000);
}

/**
 * Entrega um arquivo para a pessoa.
 * @param {{blob: Blob, nome: string, titulo?: string, texto?: string, soBaixar?: boolean, avisar?: boolean}} o
 *   avisar: false quando quem chama mostra o erro no próprio lugar (dentro de uma folha, por exemplo).
 * @returns {Promise<{como: 'compartilhado'|'baixado'|'desistiu'|'indisponivel'}>}
 */
export async function entregarArquivo(o) {
  if (ia.noClaude()) return entregarPeloClaude(o);
  const nome = nomeLimpo(o.nome);
  const tipo = o.blob.type || 'application/octet-stream';
  let arquivo;
  try {
    arquivo = new File([o.blob], nome, { type: tipo });
  } catch {
    arquivo = null;
  }
  const pode = capacidades(arquivo);

  if (pode.compartilhar && arquivo && !o.soBaixar) {
    try {
      await navigator.share({ files: [arquivo], title: o.titulo || nome, text: o.texto || undefined });
      return { como: 'compartilhado' };
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return { como: 'desistiu' };
      // Qualquer outro erro (aparelho recusou o tipo, faltou o toque): tenta baixar.
    }
  }
  if (pode.baixar) {
    try {
      baixar(o.blob, nome);
      return { como: 'baixado' };
    } catch { /* cai no aviso */ }
  }
  if (o.avisar !== false) aviso(TEXTOS_DO_ARQUIVO.indisponivel, { tipo: 'erro' });
  return { como: 'indisponivel', texto: TEXTOS_DO_ARQUIVO.indisponivel };
}

/**
 * Dentro do Claude: o arquivo sai pela capacidade "downloads" da página. A pessoa confirma lá (no app do iPhone,
 * abre o menu de compartilhar do aparelho). Recusou ("declined"): não repete e não mostra erro.
 * @returns {Promise<{como: 'baixado'|'desistiu'|'indisponivel', texto?: string}>}
 */
async function entregarPeloClaude(o) {
  const nome = nomeLimpo(o.nome);
  const falhou = (texto) => {
    if (o.avisar !== false) aviso(texto, { tipo: 'erro' });
    return { como: 'indisponivel', texto };
  };
  const dl = downloadsFora ? null : await ia.capacidadeDoClaude('downloads');
  if (!dl || typeof dl.save !== 'function') return falhou(TEXTOS_DO_ARQUIVO.semDownloadsNoClaude);
  const codigoDe = (erro) => (erro && typeof erro.code === 'string' ? erro.code : '');
  const respostaDoErro = (codigo) => {
    if (codigo === 'declined' || codigo === 'cancelled') return { como: 'desistiu' };
    if (codigo === 'rate_limited') return falhou(TEXTOS_DO_ARQUIVO.espere);
    if (codigo === 'too_large') return falhou(TEXTOS_DO_ARQUIVO.grande);
    if (codigo === 'rejected_extension' || codigo === 'bad_request') return falhou(TEXTOS_DO_ARQUIVO.defeito);
    // host_unavailable, unavailable, not_granted e o que não se conhece: não tenta de novo nesta visita.
    downloadsFora = true;
    return falhou(TEXTOS_DO_ARQUIVO.semDownloadsNoClaude);
  };
  try {
    await dl.save({ filename: nome, data: o.blob });
    return { como: 'baixado' };
  } catch (erro) {
    const codigo = codigoDe(erro);
    // Tipo de arquivo que a página não aceita (o .dxf da planta, por exemplo): vai uma vez dentro de um .zip, que ela
    // aceita. O .zip é o mesmo do backup (sem compressão); o arquivo dentro dele fica igual, com o mesmo nome.
    if (codigo !== 'rejected_extension' || nome.endsWith('.zip')) return respostaDoErro(codigo);
    let zip;
    try {
      const { montarZip } = await import('./backup.js');
      zip = await montarZip([{ nome, blob: o.blob }]);
    } catch {
      return respostaDoErro(codigo);
    }
    try {
      await dl.save({ filename: `${nome}.zip`, data: zip });
      if (o.avisar !== false) aviso(TEXTOS_DO_ARQUIVO.emZip, { tipo: 'info' });
      return { como: 'baixado', zip: true, texto: TEXTOS_DO_ARQUIVO.emZip };
    } catch (deNovo) {
      return respostaDoErro(codigoDe(deNovo));
    }
  }
}

/**
 * Dentro do Claude, este aparelho consegue salvar arquivo? Fora do Claude, true (o caminho de sempre decide na hora).
 * @returns {Promise<boolean>}
 */
export async function salvaArquivo() {
  if (!ia.noClaude()) return true;
  if (downloadsFora) return false;
  const dl = await ia.capacidadeDoClaude('downloads');
  return Boolean(dl && typeof dl.save === 'function');
}

// ───────────────────────── link em outra janela ─────────────────────────

/**
 * Mostra o texto para copiar quando a janela nova não abriu (dentro do Claude ela pode ser barrada).
 * Texto de fora entra como texto (critério 22).
 * @param {{titulo?: string, explica?: string, texto: string, linhas?: number, inteiro?: boolean}} o
 *   inteiro: a caixa cresce até mostrar o texto todo (até 16 linhas), sem rolar dentro dela
 */
export function mostrarParaCopiar(o) {
  const texto = String(o.texto ?? '');
  // A altura da caixa do texto, em linhas (5 sem pedido; quem tem texto mais comprido pede mais, de 3 a 12).
  const linhas = Number.isInteger(o.linhas) && o.linhas >= 3 && o.linhas <= 12 ? o.linhas : 5;
  const f = folha({
    titulo: o.titulo || 'Copie o texto',
    conteudo: html`<div class="pilha-p" data-para-copiar>
      <p class="mudo">${o.explica || 'A janela nova não abriu por aqui. Copie o texto abaixo e cole onde precisar.'}</p>
      <textarea class="entrada" rows="${linhas}" readonly data-texto-para-copiar aria-label="Texto para copiar">${texto}</textarea>
      ${botao({ rotulo: 'Copiar', acao: 'copiar-texto', icone: 'copiar', largo: true })}
    </div>`,
    acoes: {
      'copiar-texto': async () => {
        const ok = await copiar(texto);
        aviso(ok ? 'Copiado.' : 'Não deu para copiar. Segure o dedo no texto para copiar.', { tipo: ok ? 'ok' : 'erro' });
      },
    },
  });
  if (o.inteiro === true) caberOTexto(f.raiz.querySelector('[data-texto-para-copiar]'));
  return f;
}

// A caixa do texto para copiar cresce, linha a linha, até o texto caber: a frase comprida quebra em mais linhas do que
// o texto tem, e contar as linhas do texto não basta (no celular, o fim ficava escondido).
const MAXIMO_DE_LINHAS_DA_CAIXA = 16;
function caberOTexto(caixa) {
  if (!caixa) return;
  while (caixa.rows < MAXIMO_DE_LINHAS_DA_CAIXA && caixa.scrollHeight > caixa.clientHeight + 1) caixa.rows += 1;
}

/**
 * Abre um endereço https em outra janela. Fora do Claude, como sempre (noopener). Dentro do Claude, a janela nova
 * pode ser barrada: aí aparece o texto para copiar (o endereço, ou o texto que quem chama mandar).
 * @param {string} endereco só https://
 * @param {{titulo?: string, explica?: string, texto?: string}} [o]
 * @returns {'aberto'|'copiar'|'recusado'}
 */
export function abrirLink(endereco, o = {}) {
  const url = String(endereco ?? '');
  if (!/^https:\/\/[^\s<>"']+$/.test(url)) return 'recusado';
  if (!ia.noClaude()) {
    globalThis.open(url, '_blank', 'noopener,noreferrer');
    return 'aberto';
  }
  let janela = null;
  try {
    janela = globalThis.open(url, '_blank');
  } catch {
    janela = null;
  }
  if (janela) {
    try {
      janela.opener = null;
    } catch { /* outra origem: já não tem acesso */ }
    return 'aberto';
  }
  mostrarParaCopiar({ titulo: o.titulo, explica: o.explica, texto: o.texto || url });
  return 'copiar';
}

// O WhatsApp (js/whatsapp.js, sem tela) avisa quando a janela foi barrada dentro do Claude: o texto vai para copiar.
if (typeof window !== 'undefined') {
  window.addEventListener('goi-link-barrado', (e) => {
    const d = (e && e.detail) || {};
    mostrarParaCopiar({
      titulo: d.titulo || 'O WhatsApp não abriu',
      explica: d.explica || 'Dentro do Claude a janela do WhatsApp pode não abrir. Copie a mensagem e mande pelo WhatsApp.',
      texto: d.texto || d.link || '',
    });
  });
}

/**
 * Entrega um texto como arquivo (um CSV, por exemplo).
 * Para montar o CSV, use js/nucleo/csv.js (montarCsv já põe a marca que as planilhas pedem para ler os acentos).
 * @param {{texto: string, nome: string, tipo?: string, titulo?: string}} o tipo padrão: 'text/csv'
 */
export function entregarTexto(o) {
  const blob = new Blob([String(o.texto ?? '')], { type: o.tipo || 'text/csv' });
  return entregarArquivo({ blob, nome: o.nome, titulo: o.titulo });
}
