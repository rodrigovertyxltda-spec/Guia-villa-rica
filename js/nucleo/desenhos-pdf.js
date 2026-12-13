// PDF dos desenhos do estudo: uma folha por desenho (A4 deitada; A3 quando o desenho não cabe a 1:100 na A4), o
// desenho em vetor na escala que cabe e, na coluna da direita, o carimbo (obra, desenho, data, escala, a nota fixa
// e as notas do desenho). O quadro de esquadrias vai "sem escala", do tamanho que cabe.
//
// Puro: recebe a classe do jsPDF (a tela carrega a de lib/ com carregarJsPdf; o teste carrega a mesma no Node).
// Quem chama dá as datas em texto; a data do arquivo e a identificação são passadas prontas (o PDF sai igual para
// os mesmos desenhos no mesmo dia).

import { ESTILOS_DO_DESENHO, caixaDoDesenho } from './desenhos-base.js';
import { linhasDoCarimbo } from './desenhos.js';

/** Papéis (mm, deitados). */
export const PAPEIS_DOS_DESENHOS = Object.freeze({
  a4: Object.freeze({ nome: 'A4', largura: 297, altura: 210 }),
  a3: Object.freeze({ nome: 'A3', largura: 420, altura: 297 }),
});

/** As escalas, da maior (mais detalhe) para a menor. Até 1:100 tenta a A4 e depois a A3; acima, só A3. */
export const ESCALAS_DOS_DESENHOS = Object.freeze([25, 50, 75, 100, 125, 150, 200, 250, 300, 400, 500]);

const FOLHA = Object.freeze({ margem: 10, faixa: 8, coluna: 78, vao: 6, rodape: 7 });

/** O retângulo do desenho na folha (mm). */
export function areaDaFolha(papel) {
  const p = PAPEIS_DOS_DESENHOS[papel] || PAPEIS_DOS_DESENHOS.a4;
  const x = FOLHA.margem;
  const y = FOLHA.margem + FOLHA.faixa;
  return { x, y, largura: p.largura - FOLHA.margem - FOLHA.coluna - FOLHA.vao - x, altura: p.altura - FOLHA.margem - FOLHA.rodape - y };
}

/**
 * O papel e a escala de um desenho (caixa em cm). Tabela (d.escala === false): A4, sem escala.
 * @returns {{papel: 'a4'|'a3', escala: number|null}}
 */
export function folhaDoDesenho(d) {
  const k = d.caixa || caixaDoDesenho(d);
  if (d.escala === false) return { papel: 'a4', escala: null };
  const w = k.x2 - k.x1;
  const h = k.y2 - k.y1;
  const cabe = (papel, e) => {
    const a = areaDaFolha(papel);
    return (w * 10) / e <= a.largura && (h * 10) / e <= a.altura;
  };
  for (const papel of ['a4', 'a3']) {
    for (const e of ESCALAS_DOS_DESENHOS) if (e <= 100 && cabe(papel, e)) return { papel, escala: e };
  }
  for (const e of ESCALAS_DOS_DESENHOS) if (e > 100 && cabe('a3', e)) return { papel: 'a3', escala: e };
  return { papel: 'a3', escala: ESCALAS_DOS_DESENHOS[ESCALAS_DOS_DESENHOS.length - 1] };
}

// As fontes padrão do PDF só têm o alfabeto latino comum.
export function limparTextoDoPdf(valor) {
  return String(valor ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/×/g, 'x')
    .replace(/²/g, '2')
    .replace(/[^ -~¡-ÿ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  const v = m ? parseInt(m[1], 16) : 0x1d2130;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/**
 * Desenha os desenhos num PDF novo, um por folha.
 * @param {Function} JsPdf a classe do jsPDF
 * @param {object[]} lista desenhos de desenhosDoEstudo
 * @param {{obra?: string, data?: string, quando?: string, faixa?: string, simulado?: boolean,
 *   criacao?: string, id?: string, assinatura?: string}} [o]
 * @returns {{doc: object, paginas: number, folhas: {id: string, papel: string, escala: number|null}[]}}
 */
export function desenharPdfDosDesenhos(JsPdf, lista, o = {}) {
  const desenhos = (Array.isArray(lista) ? lista : []).filter((d) => d && Array.isArray(d.elementos));
  if (!desenhos.length) throw new Error('sem desenho para o PDF');
  let doc = null;
  const folhas = [];
  const PT = 0.3528; // mm por ponto

  desenhos.forEach((d, indice) => {
    const { papel, escala } = folhaDoDesenho(d);
    const P = PAPEIS_DOS_DESENHOS[papel];
    if (!doc) doc = new JsPdf({ unit: 'mm', format: papel, orientation: 'landscape' });
    else doc.addPage(papel, 'landscape');
    folhas.push({ id: d.id, papel, escala });
    const area = areaDaFolha(papel);
    const k = d.caixa || caixaDoDesenho(d);
    const w = k.x2 - k.x1;
    const h = k.y2 - k.y1;
    const mm = escala ? 10 / escala : Math.min(area.largura / w, area.altura / h); // mm por cm
    const x0 = area.x + (area.largura - w * mm) / 2 - k.x1 * mm;
    const y0 = area.y + (area.altura - h * mm) / 2 - k.y1 * mm;
    const X = (x) => x0 + x * mm;
    const Y = (y) => y0 + y * mm;
    const fino = (d.f / 12) * mm;
    const fonte = (tam, forte) => {
      doc.setFont('helvetica', forte ? 'bold' : 'normal');
      doc.setFontSize(tam);
    };

    // faixa de cima (a versão do app, quando houver)
    if (o.faixa) {
      doc.setFillColor(235, 235, 235);
      doc.rect(0, 0, P.largura, FOLHA.faixa, 'F');
      fonte(8, true);
      doc.setTextColor(40, 40, 40);
      doc.text(limparTextoDoPdf(o.faixa), P.largura / 2, FOLHA.faixa - 1.4, { align: 'center' });
    }

    // o desenho
    const estiloDe = (nome) => ESTILOS_DO_DESENHO[nome] || ESTILOS_DO_DESENHO.contorno;
    const prepararTraco = (s, e) => {
      if (!s.traco || (e && e.semTraco)) return false;
      doc.setDrawColor(...rgb(s.traco));
      doc.setLineWidth(Math.max(0.05, s.largura * fino));
      if (s.tracejado) doc.setLineDashPattern(s.tracejado.map((v) => v * fino), 0);
      else if (e && e.tracejado) doc.setLineDashPattern([fino * 4, fino * 3], 0);
      else doc.setLineDashPattern([], 0);
      return true;
    };
    doc.setLineCap('round');
    doc.setLineJoin('round');
    for (const e of d.elementos) {
      const s = estiloDe(e.estilo);
      if (e.t === 'linha') {
        if (!prepararTraco(s, e)) continue;
        e.pts.forEach(([x, y], i) => (i === 0 ? doc.moveTo(X(x), Y(y)) : doc.lineTo(X(x), Y(y))));
        doc.stroke();
      } else if (e.t === 'area') {
        const cheio = e.cor || s.preenche;
        const traco = prepararTraco(s, e);
        if (!cheio && !traco) continue;
        if (cheio) doc.setFillColor(...rgb(cheio));
        for (const anel of [e.pts, ...(e.buracos || [])]) {
          anel.forEach(([x, y], i) => (i === 0 ? doc.moveTo(X(x), Y(y)) : doc.lineTo(X(x), Y(y))));
          doc.close();
        }
        if (cheio && traco) doc.fillStrokeEvenOdd();
        else if (cheio) doc.fillEvenOdd();
        else doc.stroke();
      } else if (e.t === 'circulo') {
        const traco = prepararTraco(s, e);
        const cheio = e.preenche ? (s.preenche || '#ffffff') : null;
        if (cheio) doc.setFillColor(...rgb(cheio));
        if (cheio || traco) doc.circle(X(e.x), Y(e.y), e.r * mm, cheio && traco ? 'FD' : (cheio ? 'F' : 'S'));
      } else if (e.t === 'texto') {
        const t = limparTextoDoPdf(e.texto);
        if (!t) continue;
        const tamPt = Math.max(3, (e.tam * mm) / PT);
        fonte(tamPt, e.peso >= 600);
        doc.setTextColor(...rgb((ESTILOS_DO_DESENHO[e.estilo] && ESTILOS_DO_DESENHO[e.estilo].cor) || '#1d2130'));
        const largura = doc.getTextWidth(t);
        const meio = tamPt * PT * 0.35; // do meio da letra até a linha de base
        const desloc = e.ancora === 'middle' ? largura / 2 : (e.ancora === 'end' ? largura : 0);
        // o giro do SVG é no sentido horário (y para baixo); o do jsPDF, no anti-horário
        const a = ((Number(e.girar) || 0) * Math.PI) / 180;
        const u = [Math.cos(a), Math.sin(a)]; // direção do texto, na folha
        const v = [Math.sin(a), -Math.cos(a)]; // "para cima" das letras
        const bx = X(e.x) - v[0] * meio - u[0] * desloc;
        const by = Y(e.y) - v[1] * meio - u[1] * desloc;
        if (a) doc.text(t, bx, by, { angle: -Number(e.girar) });
        else doc.text(t, bx, by);
      }
    }
    doc.setLineDashPattern([], 0);

    // barra de escala (só com escala)
    if (escala) {
      const metrosDaBarra = escala <= 50 ? 2 : (escala <= 150 ? 5 : 10);
      const barra = (metrosDaBarra * 100 * 10) / escala;
      const bx = area.x;
      const by = P.altura - FOLHA.margem - 1;
      doc.setDrawColor(30, 30, 30);
      doc.setFillColor(30, 30, 30);
      doc.setLineWidth(0.2);
      for (let i = 0; i < metrosDaBarra; i += 1) {
        const passo = barra / metrosDaBarra;
        doc.rect(bx + i * passo, by - 1.6, passo, 1.6, i % 2 === 0 ? 'FD' : 'S');
      }
      fonte(6.5, false);
      doc.setTextColor(30, 30, 30);
      doc.text('0', bx, by - 2.4, { align: 'center' });
      doc.text(`${metrosDaBarra} m`, bx + barra, by - 2.4, { align: 'center' });
    }

    // coluna da direita: o carimbo
    const cx0 = P.largura - FOLHA.margem - FOLHA.coluna;
    const cl = FOLHA.coluna;
    const escalaTexto = escala ? `1:${escala} (folha ${P.nome}; imprima em tamanho real)` : 'sem escala';
    const linhas = linhasDoCarimbo(d, { obra: o.obra, data: o.data, escalaTexto });
    const quebradas = [];
    for (const [t, rel, peso] of linhas) {
      const tam = rel >= 0.95 ? 10 : (rel >= 0.8 ? 8 : 7.2);
      fonte(tam, peso >= 600);
      for (const l of doc.splitTextToSize(limparTextoDoPdf(t), cl - 4)) quebradas.push([l, tam, peso >= 600]);
    }
    const passo = (tam) => tam * PT * 1.35;
    const altura = quebradas.reduce((s, [, tam]) => s + passo(tam), 0) + 5;
    const yCarimbo = Math.max(FOLHA.margem + FOLHA.faixa + 2, P.altura - FOLHA.margem - FOLHA.rodape - altura);
    doc.setDrawColor(29, 33, 48);
    doc.setLineWidth(0.35);
    doc.rect(cx0, yCarimbo, cl, altura, 'S');
    let yl = yCarimbo + 4.5;
    doc.setTextColor(29, 33, 48);
    for (const [l, tam, forte] of quebradas) {
      fonte(tam, forte);
      doc.text(l, cx0 + 2, yl);
      yl += passo(tam);
    }
    // o nome do desenho no alto da coluna, grande
    fonte(12, true);
    doc.text(doc.splitTextToSize(limparTextoDoPdf(d.nome), cl), cx0, FOLHA.margem + FOLHA.faixa + 6);

    // rodapé
    fonte(7, false);
    doc.setTextColor(60, 60, 60);
    doc.text(limparTextoDoPdf(`Gerado em ${o.quando || o.data || ''}${o.simulado ? ' · simulado neste aparelho' : ''}`), cx0, P.altura - FOLHA.margem + 2);
    doc.text(`página ${indice + 1} de ${desenhos.length}`, P.largura - FOLHA.margem, P.altura - FOLHA.margem + 2, { align: 'right' });
  });
  doc.setProperties({ title: limparTextoDoPdf('Desenhos do estudo'), ...(o.assinatura ? { creator: o.assinatura } : {}) });
  if (o.criacao) doc.setCreationDate(o.criacao);
  if (o.id) doc.setFileId(o.id);
  return { doc, paginas: desenhos.length, folhas };
}
