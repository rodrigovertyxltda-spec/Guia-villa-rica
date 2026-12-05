// Entregar um arquivo para a pessoa: relatório, material do mês, comprovante, backup.
// 1) compartilhamento do sistema, com o arquivo (navigator.share), quando o aparelho tem;
// 2) senão, download;
// 3) senão, um aviso na tela.
// Chame dentro de um toque (o navegador só deixa compartilhar e baixar assim).

import { aviso } from './ui.js';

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
  if (o.avisar !== false) aviso('Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.', { tipo: 'erro' });
  return { como: 'indisponivel' };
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
