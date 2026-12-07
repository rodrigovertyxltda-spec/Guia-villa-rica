// A imagem de um trabalho para o WhatsApp, feita no aparelho (canvas): status 1080×1920 e feed 1080×1080. Leva a foto,
// o título, os selos que o trabalho tem (nunca um inventado), o nome do profissional, o nome do app (js/marca.js) e o
// endereço do perfil. As cores vêm das variáveis do css/base.css (nada de cor escrita aqui).
// "Mandar para o status": navigator.share com o arquivo quando o aparelho deixa; senão, baixa a imagem e explica como pôr.

import { NOME } from '../../marca.js';
import { TAMANHOS_DA_IMAGEM, quebrarLinhas, nomeDaImagem } from './regras.js';

/** Lê uma variável de cor do css/base.css (do tema que está na tela). */
function corDoTema(nome, reserva) {
  if (typeof document === 'undefined') return reserva;
  const v = getComputedStyle(document.documentElement).getPropertyValue(nome).trim();
  return v || reserva;
}

function fonteDoTema(nome) {
  if (typeof document === 'undefined') return 'sans-serif';
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || 'sans-serif';
}

function carregarImagem(endereco) {
  return new Promise((resolver) => {
    if (!endereco) {
      resolver(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolver(img);
    img.onerror = () => resolver(null);
    img.src = endereco;
  });
}

/** Desenha a foto cobrindo o retângulo (corta o que sobra, sem deformar). */
function cobrir(c, img, x, y, w, h) {
  const escala = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / escala;
  const sh = h / escala;
  const sx = (img.naturalWidth - sw) / 2;
  const sy = (img.naturalHeight - sh) / 2;
  c.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function retanguloRedondo(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

/**
 * Faz a imagem do trabalho.
 * @param {{formato: 'status'|'feed', titulo: string, selos: string[], nome: string, endereco: string, foto: string|null}} o
 *   foto: endereço blob: da primeira foto; selos: os textos dos selos do trabalho
 * @returns {Promise<{blob: Blob, largura: number, altura: number}>}
 */
export async function fazerImagem(o) {
  const tamanho = TAMANHOS_DA_IMAGEM[o.formato === 'feed' ? 'feed' : 'status'];
  const W = tamanho.largura;
  const H = tamanho.altura;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d');
  const fundo = corDoTema('--fundo', 'black');
  const texto = corDoTema('--texto', 'white');
  const texto2 = corDoTema('--texto-2', texto);
  const marca = corDoTema('--marca-violeta', texto);
  const sobreMarca = corDoTema('--sobre-marca', fundo);
  const titulo = fonteDoTema('--fonte-titulo');
  const corpo = fonteDoTema('--fonte-texto');

  c.fillStyle = fundo;
  c.fillRect(0, 0, W, H);

  const margem = 72;
  const status = o.formato !== 'feed';
  const alturaDaFoto = status ? Math.round(H * 0.5) : Math.round(H * 0.56);
  const img = await carregarImagem(o.foto);
  if (img) cobrir(c, img, 0, 0, W, alturaDaFoto);
  else {
    c.fillStyle = corDoTema('--painel', fundo);
    c.fillRect(0, 0, W, alturaDaFoto);
  }

  let y = alturaDaFoto + (status ? 96 : 64);
  // Selos (os que o trabalho tem, como no app).
  const selos = (o.selos || []).filter(Boolean).slice(0, 3);
  if (selos.length) {
    c.font = `700 ${status ? 34 : 30}px ${corpo}`;
    let x = margem;
    for (const s of selos) {
      const w = c.measureText(s).width + 40;
      if (x + w > W - margem) {
        x = margem;
        y += 64;
      }
      c.fillStyle = marca;
      retanguloRedondo(c, x, y - 40, w, 56, 28);
      c.fill();
      c.fillStyle = sobreMarca;
      c.fillText(s, x + 20, y);
      x += w + 16;
    }
    y += status ? 96 : 76;
  }

  // Título (até 3 linhas no status, 2 no feed).
  const tamanhoDoTitulo = status ? 76 : 60;
  c.font = `800 ${tamanhoDoTitulo}px ${titulo}`;
  c.fillStyle = texto;
  for (const linha of quebrarLinhas(o.titulo, W - margem * 2, (t) => c.measureText(t).width, status ? 3 : 2)) {
    c.fillText(linha, margem, y);
    y += Math.round(tamanhoDoTitulo * 1.15);
  }

  // Rodapé: nome do profissional, nome do app e endereço do perfil.
  const base = H - (status ? 120 : 64);
  c.font = `700 ${status ? 44 : 38}px ${corpo}`;
  c.fillStyle = texto;
  const nome = quebrarLinhas(o.nome, W - margem * 2, (t) => c.measureText(t).width, 1)[0] || '';
  c.fillText(nome, margem, base - (status ? 120 : 100));
  c.font = `800 ${status ? 40 : 34}px ${titulo}`;
  c.fillStyle = marca;
  c.fillText(NOME, margem, base - (status ? 60 : 50));
  c.font = `500 ${status ? 30 : 26}px ${corpo}`;
  c.fillStyle = texto2;
  const endereco = quebrarLinhas(String(o.endereco || '').replace(/^https?:\/\//, ''), W - margem * 2, (t) => c.measureText(t).width, 1)[0] || '';
  c.fillText(endereco, margem, base);

  const blob = await new Promise((resolver) => canvas.toBlob(resolver, 'image/png'));
  if (!blob) throw new Error('Não deu para fazer a imagem.');
  return { blob, largura: W, altura: H };
}

/**
 * Manda a imagem: com navigator.share (e canShare com arquivo), abre o compartilhar do aparelho (o WhatsApp aparece
 * lá); senão, baixa a imagem.
 * @returns {Promise<'compartilhado'|'baixado'|'cancelado'>}
 */
export async function mandarImagem(blob, formato, dia) {
  const nome = nomeDaImagem(formato, dia);
  let arquivo = null;
  try {
    arquivo = new File([blob], nome, { type: 'image/png' });
  } catch {
    arquivo = null;
  }
  const podeCompartilhar = arquivo && typeof navigator !== 'undefined' && typeof navigator.share === 'function'
    && (typeof navigator.canShare !== 'function' || navigator.canShare({ files: [arquivo] }));
  if (podeCompartilhar) {
    try {
      await navigator.share({ files: [arquivo], title: 'Trabalho' });
      return 'compartilhado';
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return 'cancelado';
      // Outro erro: cai para o download.
    }
  }
  const endereco = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = endereco;
  a.download = nome;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 60000);
  return 'baixado';
}

/** Como pôr a imagem baixada no status ou no feed, em poucas palavras. */
export function instrucoesDoDownload(formato) {
  return formato === 'feed'
    ? 'A imagem foi baixada. Abra a rede social, toque para publicar e escolha a imagem na galeria.'
    : 'A imagem foi baixada. No WhatsApp, abra Atualizações (Status), toque na câmera e escolha a imagem na galeria.';
}
