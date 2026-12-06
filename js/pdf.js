// PDFs do app, com jsPDF (lib/jspdf.min.js, carregado só quando alguém pede um PDF).
// Todo PDF desta entrega sai com:
// - uma faixa em TODAS as páginas: "Versão de teste do app" ou, quando o documento traz algum número
//   calculado com preço ou índice de exemplo, "Versão de demonstração: valores de exemplo";
// - cabeçalho padrão (marca VLR, título, nome da obra) e rodapé padrão (data, número da página);
// - a frase "simulado neste aparelho" no rodapé, quando o conteúdo veio de ação feita em "ver como".
// Uso: const pdf = await novoPdf({ titulo, obra, exemplo: true }); pdf.texto('…'); const { blob } = pdf.finalizar();

import * as tempo from './tempo.js';

/** Faixa de todo PDF que não traz número de exemplo. */
export const FAIXA_TESTE = 'Versão de teste do app';
/** Faixa do PDF que traz algum número calculado com preço ou índice de exemplo. */
export const FAIXA_EXEMPLO = 'Versão de demonstração: valores de exemplo';

/** Qual faixa vale: faixaDoPdf(true) para documento com valor de exemplo. */
export function faixaDoPdf(exemplo) {
  return exemplo === true ? FAIXA_EXEMPLO : FAIXA_TESTE;
}

const MARGEM = 14;
const LARGURA = 210;
const ALTURA = 297;
const TOPO = 34;
const BASE = ALTURA - 18;
const COR = { texto: [11, 14, 30], mudo: [78, 84, 114], linha: [216, 219, 234], violeta: [139, 61, 255], azul: [47, 107, 255], faixaFundo: [255, 241, 214], faixaTexto: [110, 70, 0], fundoTabela: [233, 235, 245] };

let carregando = null;

/** Carrega o jsPDF uma vez e devolve a classe. */
export function carregarJsPdf() {
  if (globalThis.jspdf && globalThis.jspdf.jsPDF) return Promise.resolve(globalThis.jspdf.jsPDF);
  if (!carregando) {
    carregando = new Promise((resolver, rejeitar) => {
      const s = document.createElement('script');
      s.src = new URL('../lib/jspdf.min.js', import.meta.url).href;
      s.onload = () => (globalThis.jspdf && globalThis.jspdf.jsPDF ? resolver(globalThis.jspdf.jsPDF) : rejeitar(new Error('jsPDF não carregou')));
      s.onerror = () => rejeitar(new Error('jsPDF não carregou'));
      document.head.append(s);
    }).catch((erro) => {
      carregando = null;
      throw erro;
    });
  }
  return carregando;
}

// As fontes padrão do PDF só têm as letras do alfabeto latino comum: troca o que não existe nelas.
function limpar(valor) {
  return String(valor ?? '')
    .replace(/[–—−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/•/g, '·')
    .replace(/→/g, '->')
    .replace(/ /g, ' ')
    .replace(/[^\u0009\u000A -~¡-ÿ]/g, '');
}

function dataHoraAgora() {
  const d = tempo.data();
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/**
 * Começa um PDF A4 em pé.
 * @param {{titulo: string, exemplo: boolean, subtitulo?: string, obra?: string, simulado?: boolean}} o
 *   titulo: nome do documento; obra: nome da obra; simulado: true se tem ação feita em "ver como".
 *   exemplo (sempre presente, true ou false): true quando o documento traz algum número calculado com preço
 *   ou índice de exemplo (a faixa passa a ser a de demonstração). Em documento de obra, use o `exemplo`
 *   do orçamento (orcamentoDaObra) ou da planilha: obra do pacote sem preço de exemplo fica false.
 * @returns {Promise<object>} o documento, com as funções abaixo. Todas devolvem o próprio documento, menos finalizar().
 *   titulo(texto) · texto(texto, { tamanho, forte, mudo }) · linha(rotulo, valor) · tabela(colunas, linhas) ·
 *   selo(texto) · espaco(mm) · imagem(dataUrl, { largura, altura }) · novaPagina() · finalizar()
 */
export async function novoPdf(o) {
  if (!o || typeof o.exemplo !== 'boolean') throw new TypeError('novoPdf: diga exemplo: true ou false (o documento traz valor de exemplo?)');
  const FAIXA = faixaDoPdf(o.exemplo);
  const JsPdf = await carregarJsPdf();
  const doc = new JsPdf({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const largura = LARGURA - MARGEM * 2;
  let y = TOPO;
  let fechado = false;

  const cor = (c) => doc.setTextColor(c[0], c[1], c[2]);
  const fonte = (tamanho, forte = false) => {
    doc.setFont('helvetica', forte ? 'bold' : 'normal');
    doc.setFontSize(tamanho);
  };
  const cabe = (altura) => {
    if (y + altura > BASE) {
      doc.addPage();
      y = TOPO;
    }
  };

  const pdf = {
    /** o documento jsPDF, para quem precisar de algo que o ajudante não tem */
    doc,
    /** largura útil da página, em mm */
    largura,
    /** posição vertical atual, em mm */
    get y() { return y; },
    set y(valor) { y = valor; },

    /** Título de seção. */
    titulo(texto) {
      cabe(12);
      y += 3;
      fonte(13, true);
      cor(COR.texto);
      doc.text(limpar(texto), MARGEM, y);
      y += 2;
      doc.setDrawColor(COR.linha[0], COR.linha[1], COR.linha[2]);
      doc.setLineWidth(0.3);
      doc.line(MARGEM, y, MARGEM + largura, y);
      y += 5;
      return pdf;
    },

    /** Parágrafo, com quebra de linha automática. */
    texto(texto, op = {}) {
      const tamanho = op.tamanho || 10;
      fonte(tamanho, op.forte === true);
      cor(op.mudo ? COR.mudo : COR.texto);
      const passo = tamanho * 0.45;
      for (const linha of doc.splitTextToSize(limpar(texto), largura)) {
        cabe(passo);
        doc.text(linha, MARGEM, y);
        y += passo;
      }
      y += 1.5;
      return pdf;
    },

    /** Linha "rótulo ........ valor". */
    linha(rotulo, valor) {
      fonte(10, false);
      const linhasRotulo = doc.splitTextToSize(limpar(rotulo), largura * 0.6);
      const altura = Math.max(1, linhasRotulo.length) * 4.6;
      cabe(altura + 1);
      cor(COR.mudo);
      doc.text(linhasRotulo, MARGEM, y);
      fonte(10, true);
      cor(COR.texto);
      doc.text(limpar(valor), MARGEM + largura, y, { align: 'right' });
      y += altura + 1;
      return pdf;
    },

    /**
     * Tabela simples.
     * @param {{titulo: string, largura?: number, alinhar?: 'esquerda'|'direita'}[]} colunas largura em partes (2 = o dobro de 1)
     * @param {(string|number)[][]} linhas
     */
    tabela(colunas, linhas) {
      const partes = colunas.reduce((s, c) => s + (c.largura || 1), 0);
      const larguras = colunas.map((c) => ((c.largura || 1) / partes) * largura);
      const desenharLinha = (celulas, forte) => {
        fonte(9, forte);
        const quebradas = celulas.map((c, i) => doc.splitTextToSize(limpar(c), larguras[i] - 3));
        const altura = Math.max(...quebradas.map((q) => q.length), 1) * 4.1 + 2.4;
        cabe(altura);
        if (forte) {
          doc.setFillColor(COR.fundoTabela[0], COR.fundoTabela[1], COR.fundoTabela[2]);
          doc.rect(MARGEM, y - 4, largura, altura, 'F');
        }
        cor(COR.texto);
        let x = MARGEM;
        quebradas.forEach((q, i) => {
          const direita = colunas[i].alinhar === 'direita';
          doc.text(q, direita ? x + larguras[i] - 1.5 : x + 1.5, y, direita ? { align: 'right' } : undefined);
          x += larguras[i];
        });
        y += altura;
        doc.setDrawColor(COR.linha[0], COR.linha[1], COR.linha[2]);
        doc.setLineWidth(0.2);
        doc.line(MARGEM, y - 4, MARGEM + largura, y - 4);
      };
      desenharLinha(colunas.map((c) => c.titulo), true);
      for (const l of linhas) desenharLinha(l, false);
      y += 2;
      return pdf;
    },

    /** Selo em texto ("preço de exemplo", "simulado neste aparelho", "estimado"…), dentro de uma caixinha. */
    selo(texto) {
      const t = limpar(texto).toUpperCase();
      fonte(8, true);
      const w = doc.getTextWidth(t) + 5;
      cabe(8);
      doc.setFillColor(COR.faixaFundo[0], COR.faixaFundo[1], COR.faixaFundo[2]);
      doc.setDrawColor(COR.faixaTexto[0], COR.faixaTexto[1], COR.faixaTexto[2]);
      doc.setLineWidth(0.25);
      doc.roundedRect(MARGEM, y - 4, w, 5.6, 1.4, 1.4, 'FD');
      cor(COR.faixaTexto);
      doc.text(t, MARGEM + 2.5, y);
      y += 6;
      return pdf;
    },

    /** Espaço em branco, em mm. */
    espaco(mm = 4) {
      y += mm;
      return pdf;
    },

    /** Imagem (data URL JPEG ou PNG). Sem largura, ocupa a largura útil. */
    imagem(dataUrl, op = {}) {
      const w = Math.min(op.largura || largura, largura);
      const h = op.altura || w * 0.66;
      cabe(h + 3);
      try {
        doc.addImage(dataUrl, /^data:image\/png/.test(dataUrl) ? 'PNG' : 'JPEG', MARGEM, y, w, h);
      } catch {
        fonte(9, false);
        cor(COR.mudo);
        doc.text('(imagem que não pôde ser incluída)', MARGEM, y + 4);
      }
      y += h + 3;
      return pdf;
    },

    /** Começa uma página nova. */
    novaPagina() {
      doc.addPage();
      y = TOPO;
      return pdf;
    },

    /**
     * Fecha o PDF: desenha a faixa, o cabeçalho e o rodapé em todas as páginas.
     * @returns {{blob: Blob, paginas: number, faixa: string, exemplo: boolean, paginasComFaixa: number, simulado: boolean}}
     */
    finalizar() {
      if (fechado) throw new Error('este PDF já foi finalizado');
      fechado = true;
      const paginas = doc.getNumberOfPages();
      const quando = dataHoraAgora();
      let paginasComFaixa = 0;
      for (let n = 1; n <= paginas; n += 1) {
        doc.setPage(n);
        // Faixa de demonstração, no alto de todas as páginas.
        doc.setFillColor(COR.faixaFundo[0], COR.faixaFundo[1], COR.faixaFundo[2]);
        doc.rect(0, 0, LARGURA, 9, 'F');
        fonte(9, true);
        cor(COR.faixaTexto);
        doc.text(FAIXA, LARGURA / 2, 6, { align: 'center' });
        paginasComFaixa += 1;
        // Cabeçalho: marca VLR, título do documento e nome da obra.
        fonte(15, true);
        cor(COR.texto);
        doc.text('v', MARGEM, 21);
        const xBarra = MARGEM + doc.getTextWidth('v') + 0.6;
        for (let i = 0; i < 10; i += 1) {
          const t = i / 9;
          doc.setFillColor(Math.round(COR.violeta[0] + (COR.azul[0] - COR.violeta[0]) * t), Math.round(COR.violeta[1] + (COR.azul[1] - COR.violeta[1]) * t), Math.round(COR.violeta[2] + (COR.azul[2] - COR.violeta[2]) * t));
          doc.rect(xBarra, 14.2 + i * 0.7, 1.9, 0.75, 'F');
        }
        doc.text('r', xBarra + 2.5, 21);
        fonte(8, false);
        cor(COR.mudo);
        doc.text('Guia de Obra Inteligente', MARGEM, 25.5);
        fonte(12, true);
        cor(COR.texto);
        doc.text(limpar(o.titulo || 'Documento'), MARGEM + largura, 18, { align: 'right' });
        fonte(9, false);
        cor(COR.mudo);
        const sub = [o.obra, o.subtitulo].filter(Boolean).map(limpar).join(' · ');
        if (sub) doc.text(doc.splitTextToSize(sub, largura * 0.62)[0], MARGEM + largura, 23, { align: 'right' });
        doc.setDrawColor(COR.linha[0], COR.linha[1], COR.linha[2]);
        doc.setLineWidth(0.3);
        doc.line(MARGEM, 28, MARGEM + largura, 28);
        // Rodapé: de onde veio, quando foi gerado e a página.
        doc.line(MARGEM, ALTURA - 13, MARGEM + largura, ALTURA - 13);
        fonte(8, false);
        cor(COR.mudo);
        doc.text(`Guia de Obra Inteligente · VLR · gerado em ${quando}${o.simulado ? ' · simulado neste aparelho' : ''}`, MARGEM, ALTURA - 8.5);
        doc.text(`página ${n} de ${paginas}`, MARGEM + largura, ALTURA - 8.5, { align: 'right' });
      }
      doc.setProperties({ title: limpar(o.titulo || 'Documento'), subject: FAIXA, creator: 'Guia de Obra Inteligente (VLR)' });
      return { blob: doc.output('blob'), paginas, faixa: FAIXA, exemplo: o.exemplo, paginasComFaixa, simulado: o.simulado === true };
    },
  };
  return pdf;
}
