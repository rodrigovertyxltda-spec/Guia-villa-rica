// Desenhos dos materiais: uma figura chapada para cada família de material do catálogo (dados/materiais.json), para a
// lista de material, as compras e a loja mostrarem "a cara" de cada item. Originais, sem foto, sem marca e sem texto.
// Grade de 48, traço redondo (o tamanho vem do <svg> em js/figura-do-material.js), linha na cor da tinta da categoria
// (currentColor) e miolos chapados suaves. Cores só por classe, ligadas aos tokens de css/base.css em css/materiais.css:
//   o laranja   b azul      v violeta   c cimento   cc cimento claro   t tijolo   tc tijolo claro   y amarelo
//   m madeira   a areia     e aço       g verde     w branco           d escuro (furo, borracha)
//   l linha fina   h brilho (linha clara)   f ponto cheio na cor da linha   r nervura (tracejado, largura no elemento)
//   So/Sw/Se/Sg/Sy/Sb/Sd: traço grosso colorido (fio, cano, mangueira), largura no próprio elemento.
// `cat` é a categoria do catálogo que dá a cor do quadrinho. Módulo folha: não importa nada.
// O mapa material → desenho fica em js/nucleo/imagem-do-material.js.

// Peças que se repetem.
const saco = (corpo, faixa) => `<path class="${corpo}" d="M11 8h26l3.4 5-1.3 25q-.2 3.4-3.6 3.4H12.5q-3.4 0-3.6-3.4L7.6 13z"/>`
  + `<path class="${faixa}" d="M8.2 21.5h31.6l-.4 8.5H8.6z"/><path class="l" d="M11.5 13h25"/>`;
const chapa = (cor) => `<path class="${cor}" d="M10 7h22l6 4v31H16l-6-4z"/><path class="l" d="M32 7v31M10 38h22l6 4"/>`
  + '<g class="f"><circle cx="14" cy="11.5" r="1"/><circle cx="28" cy="11.5" r="1"/><circle cx="14" cy="33.5" r="1"/><circle cx="28" cy="33.5" r="1"/><circle cx="21" cy="22.5" r="1"/></g>';
// Cano deitado na diagonal com a boca aparecendo.
const cano = (cor) => '<g transform="rotate(-32 24 24)">'
  + `<path class="${cor}" d="M7 16.5h31a3.8 7.5 0 0 1 0 15H7z"/><ellipse class="${cor}" cx="7" cy="24" rx="3.8" ry="7.5"/>`
  + '<ellipse class="d" cx="7" cy="24" rx="2" ry="4.6"/><path class="h" d="M13 19.5h22"/></g>';
// Fio/arame/mangueira: um traço grosso com borda fina na cor da linha.
const fio = (d, cor = 'e', w = 3) => `<path d="${d}" stroke-width="${w + 2.2}"/><path class="S${cor}" d="${d}" stroke-width="${w}"/>`;
const gota = (x, y, r = 4) => `<path class="b" d="M${x} ${y - r * 1.9}c${r * 0.6} ${r * 0.9} ${r} ${r * 1.4} ${r} ${r * 1.9}a${r} ${r} 0 0 1-${r * 2} 0c0-${r * 0.5} ${r * 0.4}-${r} ${r}-${r * 1.9}z"/>`;
// Tampa de tomada/interruptor.
const espelho = '<rect class="w" x="11" y="5" width="26" height="38" rx="5"/><g class="f"><circle cx="24" cy="9" r=".9"/><circle cx="24" cy="39" r=".9"/></g>';
// Bloco em perspectiva: frente (x,y,l,a), profundidade (dx,dy) e cores das faces.
const caixa3d = (x, y, l, a, dx, dy, frente, topo, lado) => `<path class="${lado}" d="M${x + l} ${y}l${dx} ${dy}v${a}l${-dx} ${-dy}z"/>`
  + `<path class="${topo}" d="M${x} ${y}l${dx} ${dy}h${l}l${-dx} ${-dy}z"/><rect class="${frente}" x="${x}" y="${y}" width="${l}" height="${a}"/>`;
const tijolo = (x, y) => caixa3d(x, y, 18, 8, 6, -5, 't', 'tc', 't');
// Nervuras curtas ao longo de uma barra deitada (vergalhão).
const nervuras = (y) => Array.from({ length: 9 }, (_, i) => `M${7 + i * 4.2} ${y}l1.6 3.4`).join('');

const d = (cat, svg) => Object.freeze({ cat, svg });

export const DESENHOS_DE_MATERIAL = Object.freeze({
  // ───────── básico ─────────
  cimento: d('basico', saco('cc', 'o')),
  saco: d('basico', saco('o', 'cc')), // argamassa pronta, argamassa colante
  'saco-branco': d('basico', saco('w', 'b')), // cal, gesso, rejunte
  areia: d('basico', '<path class="a" d="M3 40c4-9 9-16 15-19.5 4-2.3 8-2.3 12 0C36 24 41 31 45 40z"/>'
    + '<g class="f"><circle cx="18" cy="30" r="1.1"/><circle cx="26" cy="26" r="1.1"/><circle cx="31" cy="33" r="1.1"/><circle cx="13" cy="36" r="1.1"/><circle cx="23" cy="35" r="1.1"/><circle cx="37" cy="37" r="1.1"/></g>'
    + '<path class="l" d="M2 40h44"/>'),
  brita: d('basico', '<path class="cc" d="M16 24l3-7 6-1 3 8z"/>'
    + '<path class="c" d="M10 32l3-7 6-1 2 8z"/><path class="cc" d="M21 32l2-7 6-1 2 8z"/><path class="c" d="M31 32l2-6 4 1 1 5z"/>'
    + '<path class="cc" d="M4 40l2-7 6-1 3 8z"/><path class="c" d="M15 40l2-7 7-1 2 8z"/><path class="cc" d="M26 40l2-7 6-1 2 8z"/><path class="c" d="M36 40l2-6 5 1 1 5z"/>'),
  terra: d('basico', '<path class="m" d="M3 41c5-9 11-14 21-14s16 5 21 14z"/><g class="f"><circle cx="14" cy="36" r="1.1"/><circle cx="30" cy="34" r="1.1"/><circle cx="36" cy="38" r="1.1"/><circle cx="22" cy="38" r="1.1"/></g>'
    + '<path d="M24 27v-9"/><path class="g" d="M24 19c-1-5-5-7.5-10-7.5 0 5 4 8.5 10 7.5z"/><path class="g" d="M24 17c1-5 5-7.5 10-7.5 0 5-4 8.5-10 7.5z"/>'),
  cacamba: d('basico', '<path class="c" d="M8 21l4-6 6 2 3-5 7 3 5-3 5 4 3 1 1 4z"/><path class="t" d="M14 12.5l6.5-1.8 1.2 4-6.5 1.8z"/>'
    + '<path class="o" d="M4 21h40l-5 17H9z"/><path class="l" d="M14 25v9M24 25v9M34 25v9"/><circle class="d" cx="13" cy="41" r="2.6"/><circle class="d" cx="35" cy="41" r="2.6"/>'),
  betoneira: d('basico', '<path d="M14 42l10-12 10 12M9 42h30"/><path class="o" d="M9 13l10-6 13 3 8 11-2 9-9 4-11-3-8-9z"/>'
    + '<ellipse class="d" cx="12.6" cy="10.6" rx="5.2" ry="2.8" transform="rotate(-32 12.6 10.6)"/><path class="l" d="M19 12l9 19M27 11l8 15"/><circle class="d" cx="39" cy="39" r="3.6"/>'),
  retro: d('basico', '<path class="y" d="M30 25l9-14 2.6 1.6-8.2 13.4z"/><path class="cc" d="M39.4 9.4l6 4-2.2 6.4-5.2-2.4z"/>'
    + '<path class="y" d="M15 15h12l3 13H15z"/><path class="b" d="M18 18h7l1.8 7H18z"/><rect class="y" x="5" y="27" width="31" height="8" rx="1.5"/>'
    + '<path class="cc" d="M1.5 29h5v8H3z"/><circle class="d" cx="12" cy="38" r="5"/><circle class="d" cx="31" cy="38" r="5"/><circle class="cc" cx="12" cy="38" r="1.8"/><circle class="cc" cx="31" cy="38" r="1.8"/>'),
  toras: d('basico', '<circle class="m" cx="24" cy="18" r="8"/><circle class="m" cx="15" cy="32" r="8"/><circle class="m" cx="33" cy="32" r="8"/>'
    + '<g class="l"><circle cx="24" cy="18" r="4"/><circle cx="15" cy="32" r="4"/><circle cx="33" cy="32" r="4"/></g><g class="f"><circle cx="24" cy="18" r="1"/><circle cx="15" cy="32" r="1"/><circle cx="33" cy="32" r="1"/></g>'),
  grama: d('basico', '<path class="m" d="M5 28v5l19 9v-5zM24 37v5l19-9v-5z"/><path class="g" d="M5 28l19-9 19 9-19 9z"/>'
    + '<path class="l" d="M12 27l-1-4M18 25l1-5M23 29l-1-5M29 26l1-5M34 29l1-4M19 32l-1-4M28 32l1-4"/>'),
  'balde-produto': d('basico', '<path d="M11 13c0-10 26-10 26 0"/><path class="v" d="M11 15h26l-3 26H14z"/><rect class="v" x="9" y="11" width="30" height="5" rx="2"/>'
    + gota(24, 31, 4.2).replace('class="b"', 'class="w"')),
  galao: d('basico', '<path class="b" d="M14 14v-5h12v5"/><rect class="b" x="10" y="14" width="28" height="28" rx="3.5"/><rect class="w" x="29" y="7" width="7" height="7" rx="1.2"/>'
    + '<rect class="w" x="15" y="22" width="18" height="12" rx="1.5"/>'),
  lona: d('basico', '<path class="b" d="M5 31v5l19 8 19-8v-5"/><path class="l" d="M5 33.5l19 8 19-8"/><path class="b" d="M5 31l19-9 19 9-19 9z"/>'
    + '<path class="b" d="M10 22l14-7 14 7-14 7z"/><g class="w"><circle cx="10" cy="31" r="1.3"/><circle cx="38" cy="31" r="1.3"/><circle cx="24" cy="38.6" r="1.3"/></g>'),
  'rolo-manta': d('basico', '<path class="d" d="M15 34h29l-2 6H13z"/><path class="d" d="M15 12h22c3.2 0 5.5 5 5.5 11s-2.3 11-5.5 11H15z"/>'
    + '<ellipse class="c" cx="15" cy="23" rx="5.5" ry="11"/><ellipse class="l" cx="15" cy="23" rx="3" ry="6.4"/><ellipse class="d" cx="15" cy="23" rx="1.2" ry="2.6"/>'),
  placa: d('basico', chapa('c')),
  drywall: d('alvenaria', chapa('w')),
  tabua: d('estrutura', '<rect class="m" x="4" y="12" width="36" height="7" rx="1"/><rect class="m" x="8" y="21" width="36" height="7" rx="1"/><rect class="m" x="5" y="30" width="36" height="7" rx="1"/>'
    + '<path class="l" d="M9 15.5h10M24 16h10M14 24.5h9M28 24h11M10 33.5h12M27 34h9"/>'),
  caibro: d('cobertura', '<rect class="m" x="19" y="10" width="10" height="10" rx="1"/><rect class="m" x="13" y="20" width="10" height="10" rx="1"/><rect class="m" x="25" y="20" width="10" height="10" rx="1"/>'
    + '<rect class="m" x="7" y="30" width="10" height="10" rx="1"/><rect class="m" x="19" y="30" width="10" height="10" rx="1"/><rect class="m" x="31" y="30" width="10" height="10" rx="1"/>'
    + '<g class="l">' + [[24, 15], [18, 25], [30, 25], [12, 35], [24, 35], [36, 35]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join('') + '</g>'),
  andaime: d('basico', '<path class="l" d="M11 8l13 13M24 8l13 13M24 27l13 13M11 27l13 13"/>'
    + '<rect class="e" x="9.5" y="5" width="3" height="37" rx="1"/><rect class="e" x="22.5" y="5" width="3" height="37" rx="1"/><rect class="e" x="35.5" y="5" width="3" height="37" rx="1"/>'
    + '<rect class="m" x="5" y="22" width="38" height="4.5" rx="1"/><path d="M6 43h8M19 43h10M32 43h10"/>'),
  // ───────── estrutura ─────────
  vergalhao: d('estrutura', '<g transform="rotate(-28 24 24)">'
    + [13, 20, 27, 34].map((y) => `<rect class="e" x="3" y="${y}" width="42" height="4" rx="2"/><path class="l" d="${nervuras(y + 0.3)}"/>`).join('') + '</g>'),
  estribo: d('estrutura', fio('M18 17.5l-5-5H36v24H12V13.5l5 5', 'e', 3.2)),
  armadura: d('estrutura', fio('M8 12v24M16 12v24M24 12v24M32 12v24M40 12v24', 'e', 2.2) + fio('M3 14h42M3 34h42', 'e', 3.2)),
  'tela-soldada': d('estrutura', '<g transform="rotate(-8 24 24)">' + fio('M5 12h38M5 20h38M5 28h38M5 36h38M10 7v34M18 7v34M26 7v34M34 7v34', 'e', 2.2) + '</g>'),
  arame: d('ferragens', fio('M10 16a14 5.5 0 1 0 28 0a14 5.5 0 1 0-28 0M10 21a14 5.5 0 1 0 28 0a14 5.5 0 1 0-28 0M10 26a14 5.5 0 1 0 28 0a14 5.5 0 1 0-28 0M10 31a14 5.5 0 1 0 28 0a14 5.5 0 1 0-28 0M37 34l7 8', 'e', 2.2)),
  'perfil-i': d('estrutura', '<path class="c" d="M15 23l22-12v12L15 35z"/><path class="c" d="M20 35l22-12v3L20 38z"/><path class="cc" d="M6 20l22-12h14L20 20z"/><path class="c" d="M20 20l22-12v3L20 23z"/>'
    + '<path class="e" d="M6 20h14v3h-5v12h5v3H6v-3h5V23H6z"/>'),
  cantoneira: d('estrutura', '<path class="c" d="M12 22l16-14v14L12 36z"/><path class="cc" d="M12 36l16-14h14L26 36z"/><path class="c" d="M26 36l16-14v4L26 40z"/><path class="cc" d="M8 22l16-14h4L12 22z"/>'
    + '<path class="e" d="M8 22h4v14h14v4H8z"/>'),
  'tubo-quadrado': d('estrutura', '<path class="cc" d="M8 22l18-14h16L24 22z"/><path class="c" d="M24 22l18-14v16L24 38z"/><rect class="e" x="8" y="22" width="16" height="16"/><rect class="d" x="11.5" y="25.5" width="9" height="9"/>'),
  'tubo-metal': d('estrutura', cano('e')),
  'chapa-metal': d('estrutura', '<path class="c" d="M4 33l20-8 20 8-20 8z" transform="translate(0 2)"/><path class="e" d="M4 30l20-14 20 9-20 14z"/>'
    + '<path class="l" d="M12 26l3 1M18 22l3 1M24 19l3 1M17 30l3 1M23 26l3 1M29 23l3 1M22 34l3 1M28 30l3 1M34 27l3 1"/>'),
  compensado: d('estrutura', '<path class="m" d="M4 26v6l20 9v-6zM24 35v6l20-14v-6z"/><path class="l" d="M4 28l20 9 20-14M4 30l20 9 20-14"/><path class="m" d="M4 26l20-13 20 8-20 14z"/>'
    + '<path class="l" d="M14 21c4 1 6 4 10 3s5-3 9-2"/>'),
  laje: d('estrutura', '<rect class="cc" x="3" y="12" width="42" height="7" rx="1"/><path class="w" d="M10 34V23q0-4 5-4t5 4v11zM28 34V23q0-4 5-4t5 4v11z"/>'
    + '<path class="c" d="M3 19h7v15h-7zM20 19h8v15h-8zM38 19h7v15h-7z"/><path class="c" d="M3 34h42v5H3z"/><g class="f"><circle cx="6.5" cy="36.5" r="1.1"/><circle cx="24" cy="36.5" r="1.1"/><circle cx="41.5" cy="36.5" r="1.1"/></g>'),
  'porta-enrolar': d('estrutura', '<rect class="cc" x="5" y="5" width="38" height="7" rx="1.5"/><rect class="e" x="8" y="12" width="32" height="28"/><path class="l" d="M8 16h32M8 20h32M8 24h32M8 28h32M8 32h32M8 36h32"/>'
    + '<rect class="d" x="8" y="38" width="32" height="3"/><path d="M6 12v31M42 12v31"/>'),
  // ───────── alvenaria ─────────
  'bloco-ceramico': d('alvenaria', caixa3d(5, 18, 25, 22, 12, -8, 't', 'tc', 't')
    + '<g class="d">' + [21, 30].map((y) => [8, 14, 20, 25.5].map((x) => `<rect x="${x}" y="${y}" width="3.6" height="6" rx=".6"/>`).join('')).join('') + '</g>'),
  tijolo: d('alvenaria', tijolo(5, 32) + tijolo(23, 32) + tijolo(17, 21.5)),
  'bloco-concreto': d('alvenaria', caixa3d(5, 24, 26, 16, 12, -9, 'c', 'cc', 'c')
    + '<path class="d" d="M12.2 21.3h7.3l4.8-3.6h-7.3zM23.7 21.3h7.3l4.8-3.6h-7.3z"/>'),
  cobogo: d('alvenaria', '<rect class="cc" x="7" y="7" width="34" height="34" rx="2"/><g class="w"><circle cx="16" cy="16" r="5.5"/><circle cx="32" cy="16" r="5.5"/><circle cx="16" cy="32" r="5.5"/><circle cx="32" cy="32" r="5.5"/></g>'
    + '<path class="d" d="M24 19l5 5-5 5-5-5z"/>'),
  parede: d('alvenaria', '<rect class="t" x="4" y="8" width="40" height="32" rx="1.5"/><path class="h" d="M4 16h40M4 24h40M4 32h40M14 8v8M30 8v8M22 16v8M38 16v8M10 24v8M26 24v8M18 32v8M34 32v8"/>'),
  // ───────── hidráulica ─────────
  tubo: d('hidraulica', cano('o')),
  'tubo-esgoto': d('hidraulica', cano('w')),
  joelho: d('hidraulica', '<path class="o" d="M10 42V24Q10 10 24 10h18v12H24q-2 0-2 2v18z"/><rect class="o" x="7.5" y="33" width="17" height="9" rx="1"/><rect class="o" x="33" y="7.5" width="9" height="17" rx="1"/>'
    + '<path class="h" d="M13.5 30v-6q0-10 10-10h8"/>'),
  te: d('hidraulica', '<path class="o" d="M4 11h40v12H30v20H18V23H4z"/><rect class="o" x="3" y="8.5" width="9" height="17" rx="1"/><rect class="o" x="36" y="8.5" width="9" height="17" rx="1"/><rect class="o" x="15.5" y="34" width="17" height="9" rx="1"/>'
    + '<path class="h" d="M14 15h20"/>'),
  conexao: d('hidraulica', '<path class="o" d="M13 13h20a6 11 0 0 1 0 22H13z"/><ellipse class="o" cx="13" cy="24" rx="6" ry="11"/><ellipse class="d" cx="13" cy="24" rx="3.4" ry="7.2"/>'
    + '<path class="l" d="M23 13.2a6 11 0 0 1 0 21.6"/><path class="h" d="M18 17h12"/>'),
  registro: d('hidraulica', '<rect class="e" x="3" y="28" width="10" height="9" rx="1"/><rect class="e" x="35" y="28" width="10" height="9" rx="1"/><path class="e" d="M14 24h20l2 8.5-2 8.5H14l-2-8.5z"/>'
    + '<rect class="e" x="21.5" y="14" width="5" height="10"/><ellipse class="o" cx="24" cy="12" rx="13" ry="4.6"/><circle class="f" cx="24" cy="12" r="1.4"/>'),
  'caixa-dagua': d('hidraulica', '<path class="b" d="M8 17h32l-3 24H11z"/><path class="b" d="M6 17c0-5.5 8-9 18-9s18 3.5 18 9z"/><rect class="b" x="21" y="4.5" width="6" height="4" rx="1"/>'
    + '<path class="l" d="M9.2 25h29.6M10.2 33h27.6"/>'),
  'caixa-inspecao': d('hidraulica', caixa3d(7, 24, 25, 17, 9, -9, 'c', 'cc', 'c') + '<path class="d" d="M13 22.2l5-5M17.5 22.2l5-5M22 22.2l5-5M26.5 22.2l5-5"/>'
    + '<rect class="w" x="2" y="29" width="5" height="7" rx="1"/>'),
  bisnaga: d('hidraulica', '<g transform="rotate(-32 24 24)"><rect class="b" x="5" y="17" width="5" height="14" rx="1"/><path class="b" d="M10 17h22l6 4v6l-6 4H10z"/>'
    + '<rect class="w" x="38" y="21" width="6" height="6" rx="1.2"/><rect class="w" x="15" y="20" width="10" height="8" rx="1"/></g>'),
  fita: d('hidraulica', '<path class="w" d="M22 36h20l-2 5H22z"/><circle class="w" cx="22" cy="22" r="14"/><circle class="l" cx="22" cy="22" r="10"/><circle class="cc" cx="22" cy="22" r="6"/>'),
  sifao: d('hidraulica', '<rect class="e" x="11" y="3" width="10" height="6" rx="1"/>' + fio('M16 9v19a8 8 0 0 0 16 0v-4h12', 'w', 9)
    + '<path d="M16 9v19a8 8 0 0 0 16 0v-4h12" stroke-width="9" stroke-dasharray="1.2 3" stroke-linecap="butt" class="r"/>'),
  bomba: d('hidraulica', '<rect class="c" x="5" y="36" width="38" height="5" rx="1"/><rect class="e" x="18" y="14" width="24" height="20" rx="3"/><path class="l" d="M24 14v20M29 14v20M34 14v20"/>'
    + '<circle class="b" cx="13" cy="24" r="9"/><rect class="b" x="10" y="6" width="6" height="8" rx="1"/><circle class="w" cx="13" cy="24" r="3"/>'),
  mangueira: d('hidraulica', fio('M8 30a16 7 0 1 0 32 0a16 7 0 1 0-32 0M10 25a14 6 0 1 0 28 0a14 6 0 1 0-28 0M12 20.5a12 5 0 1 0 24 0a12 5 0 1 0-24 0', 'g', 3)
    + fio('M36 21c4-6 6-10 6-14', 'g', 3) + '<rect class="o" x="38.5" y="3" width="6" height="6" rx="1.2"/>'),
  corrugado: d('eletrica', '<g transform="rotate(-32 24 24)"><path class="y" d="M6 16.5h32a3.8 7.5 0 0 1 0 15H6z"/><ellipse class="y" cx="6" cy="24" rx="3.8" ry="7.5"/>'
    + '<ellipse class="d" cx="6" cy="24" rx="2" ry="4.6"/><path class="l" d="' + Array.from({ length: 10 }, (_, k) => `M${11 + k * 3} 16.5v15`).join('') + '"/></g>'),
  ralo: d('hidraulica', '<rect class="e" x="7" y="7" width="34" height="34" rx="4"/><rect class="cc" x="11" y="11" width="26" height="26" rx="2"/>'
    + '<path class="d" d="M16 15v18M21 15v18M27 15v18M32 15v18" stroke-width="2.6"/>'),
  // ───────── elétrica ─────────
  fio: d('eletrica', '<circle class="o" cx="22" cy="24" r="16"/><circle class="l" cx="22" cy="24" r="12.5"/><circle class="l" cx="22" cy="24" r="9.5"/><circle class="w" cx="22" cy="24" r="6"/>'
    + fio('M36 32c4 2 6 5 6 9', 'o', 3) + '<path class="Sy" d="M42 41v3" stroke-width="3"/>'),
  disjuntor: d('eletrica', '<rect class="w" x="13" y="5" width="22" height="38" rx="2.5"/><g class="f"><circle cx="18.5" cy="10" r="1.6"/><circle cx="29.5" cy="10" r="1.6"/><circle cx="18.5" cy="38" r="1.6"/><circle cx="29.5" cy="38" r="1.6"/></g>'
    + '<rect class="cc" x="18" y="16" width="12" height="16" rx="1.5"/><rect class="o" x="20.5" y="15" width="7" height="9" rx="1.5"/>'),
  quadro: d('eletrica', '<rect class="cc" x="5" y="6" width="38" height="36" rx="3"/><rect class="w" x="9" y="12" width="30" height="24" rx="1"/><path class="l" d="M9 18h30M9 30h30"/>'
    + [12, 18, 24, 30].map((x) => `<rect class="w" x="${x}" y="19.5" width="5" height="9" rx="1"/><rect class="o" x="${x + 1.2}" y="21" width="2.6" height="3.6" rx=".6"/>`).join('')),
  tomada: d('eletrica', espelho + '<circle class="cc" cx="24" cy="24" r="9.5"/><g class="f"><circle cx="20" cy="21.5" r="1.7"/><circle cx="28" cy="21.5" r="1.7"/><circle cx="24" cy="28" r="1.7"/></g>'),
  interruptor: d('eletrica', espelho + '<rect class="cc" x="17" y="13" width="14" height="22" rx="2"/><path class="w" d="M18.5 15h11v9h-11z"/><circle class="o" cx="24" cy="31" r="1.4"/>'),
  'caixa-luz': d('eletrica', '<rect class="o" x="9" y="7" width="30" height="34" rx="2.5"/><rect class="l" x="13" y="11" width="22" height="26" rx="1"/>'
    + '<g class="w"><circle cx="19" cy="7" r="2.6"/><circle cx="29" cy="7" r="2.6"/><circle cx="19" cy="41" r="2.6"/><circle cx="29" cy="41" r="2.6"/></g><g class="f"><circle cx="24" cy="15" r="1"/><circle cx="24" cy="33" r="1"/></g>'),
  'fita-isolante': d('eletrica', '<path class="d" d="M22 36h20l-2 5H22z"/><circle class="d" cx="22" cy="22" r="14"/><path class="h" d="M12 16a12 12 0 0 1 9-5.8"/><circle class="w" cx="22" cy="22" r="6"/>'),
  lampada: d('eletrica', '<path class="y" d="M24 4a13 13 0 0 1 8 23.3c-1.6 1.3-2.5 3-2.5 5V34h-11v-1.7c0-2-.9-3.7-2.5-5A13 13 0 0 1 24 4z"/>'
    + '<path class="l" d="M21 32v-8l3-3 3 3v8"/><rect class="cc" x="18" y="34" width="12" height="7" rx="1.5"/><path class="l" d="M18 37.5h12"/><path class="d" d="M21 41h6l-1 3h-4z"/>'),
  luminaria: d('eletrica', '<rect class="cc" x="5" y="8" width="38" height="4" rx="1"/><path class="w" d="M8 12h32c0 7-7 11-16 11S8 19 8 12z"/>'
    + '<path class="Sy" d="M13 29l-3 6M24 29v8M35 29l3 6" stroke-width="3"/>'),
  plugue: d('eletrica', '<rect class="e" x="17" y="6" width="4" height="13" rx="1.8"/><rect class="e" x="27" y="6" width="4" height="13" rx="1.8"/>'
    + '<path class="w" d="M12 18h24v10a7 7 0 0 1-7 7h-10a7 7 0 0 1-7-7z"/><rect class="w" x="20" y="35" width="8" height="4" rx="1"/>' + fio('M24 39c0 4-4 5-10 6', 'd', 2.4)),
  // ───────── cobertura ─────────
  'telha-ceramica': d('cobertura', [6, 15, 24, 33].map((x) => `<rect class="t" x="${x}" y="5" width="9" height="38" rx="4.5"/><path class="h" d="M${x + 3} 9v30"/>`).join('')
    + '<path class="l" d="M6 18q4.5 3 9 0t9 0 9 0 9 0M6 31q4.5 3 9 0t9 0 9 0 9 0"/>'),
  'telha-ondulada': d('cobertura', '<path class="cc" d="M4 13q3.5-4 7 0t7 0 7 0 7 0 7 0 7 0V37q-3.5-4-7 0t-7 0-7 0-7 0-7 0-7 0z"/>'
    + '<path class="l" d="M7.5 11v24M14.5 15v24M21.5 11v24M28.5 15v24M35.5 11v24M42.5 15v24"/>'),
  calha: d('cobertura', '<path class="e" d="M4 12h40l-4 13H8z"/><path class="d" d="M6 12h36l-.8 3H6.8z"/><rect class="e" x="31" y="25" width="7" height="13"/><path class="e" d="M31 38h7l-2 4h-3z"/>' + gota(34.5, 45.6, 2)),
  telhado: d('cobertura', '<path class="w" d="M10 23h28v19H10z"/><rect class="m" x="20" y="30" width="8" height="12"/><path class="t" d="M3 25L24 7l21 18-3 3-18-15L6 28z"/><rect class="b" x="30" y="28" width="5" height="5"/>'),
  // ───────── acabamento ─────────
  piso: d('acabamento', '<path class="cc" d="M4 22v5l20 12v-5zM24 34v5l20-12v-5z"/><path class="a" d="M24 10l20 12-20 12L4 22z"/>'
    + '<path class="h" d="M10.7 18l20 12M17.3 14l20 12M17.3 30l20-12M10.7 26l20-12"/>'),
  azulejo: d('acabamento', '<rect class="w" x="6" y="6" width="36" height="36" rx="1.5"/><path class="b" d="M18 6h12v12H18zM6 18h12v12H6zM30 18h12v12H30zM18 30h12v12H18z"/>'
    + '<path class="l" d="M6 18h36M6 30h36M18 6v36M30 6v36"/><path class="h" d="M8.5 15l5-5M32.5 15l5-5M20.5 27l5-5"/>'),
  'piso-madeira': d('acabamento', '<path class="m" d="M4 24v4l20 12v-4zM24 36v4l20-12v-4z"/><path class="m" d="M24 12l20 12-20 12L4 24z"/>'
    + '<path class="l" d="M9 21l20 12M14 18l20 12M19 15l20 12M16.5 25.5l4-2.4M27 19l4-2.4M22 29l4-2.4M33 22.5l3.5-2.1"/>'),
  janela: d('acabamento', '<rect class="e" x="6" y="6" width="36" height="31" rx="1.5"/><rect class="b" x="9.5" y="9.5" width="13.5" height="24"/><rect class="b" x="25" y="9.5" width="13.5" height="24"/>'
    + '<path class="h" d="M12 18l6-6M27.5 18l6-6"/><rect class="cc" x="3" y="37" width="42" height="5" rx="1"/>'),
  porta: d('acabamento', '<path d="M4 43h40"/><rect class="m" x="12" y="4" width="24" height="39" rx="1"/><rect class="l" x="16" y="8" width="16" height="13" rx="1"/><rect class="l" x="16" y="25" width="16" height="14" rx="1"/><circle class="y" cx="31.5" cy="24" r="2"/>'),
  portao: d('acabamento', '<rect class="cc" x="3" y="6" width="5" height="37" rx="1"/><rect class="cc" x="40" y="6" width="5" height="37" rx="1"/>'
    + '<rect class="e" x="8" y="12" width="32" height="3.5"/><rect class="e" x="8" y="34" width="32" height="3.5"/>'
    + [12, 18, 24, 30, 36].map((x) => `<path class="e" d="M${x - 1.3} 40V11l1.3-3 1.3 3v29z"/>`).join('')),
  vidro: d('acabamento', '<path class="b" d="M11 5l24 5v33l-24-5z" fill-opacity=".55"/><path class="l" d="M35 10l3 2v33l-3-2"/><path class="h" d="M16 17l9-6M16 25l14-9M22 32l8-5" stroke-width="2"/>'),
  'pedra-chapa': d('acabamento', '<path class="c" d="M4 26v6l20 10v-6zM24 36v6l20-12v-6z"/><path class="cc" d="M4 26l20-14 20 12-20 12z"/>'
    + '<g class="f"><circle cx="15" cy="24" r=".9"/><circle cx="22" cy="19" r=".9"/><circle cx="28" cy="26" r=".9"/><circle cx="33" cy="22" r=".9"/><circle cx="20" cy="29" r=".9"/><circle cx="26" cy="32" r=".9"/></g>'
    + '<path class="l" d="M12 27c5-2 8 1 13-2s7-4 11-3"/>'),
  'guarda-corpo': d('acabamento', '<rect class="b" x="9" y="14" width="13" height="24" fill-opacity=".55"/><rect class="b" x="26" y="14" width="13" height="24" fill-opacity=".55"/>'
    + '<rect class="e" x="4" y="9" width="40" height="4" rx="2"/><rect class="e" x="5" y="13" width="3.4" height="30"/><rect class="e" x="22.3" y="13" width="3.4" height="30"/><rect class="e" x="39.6" y="13" width="3.4" height="30"/><path class="h" d="M12 22l5-5M29 22l5-5"/>'),
  cartucho: d('acabamento', '<g transform="rotate(-32 24 24)"><rect class="c" x="3" y="16" width="5" height="16" rx="1"/><rect class="w" x="8" y="17" width="25" height="14" rx="1.5"/><rect class="b" x="14" y="17" width="10" height="14"/>'
    + '<path class="o" d="M33 20l13 3v2l-13 3z"/></g>'),
  forro: d('acabamento', '<path class="w" d="M3 8h42l-9 16H12z"/><path class="l" d="M10 8l5.5 16M17 8l3.5 16M24 8v16M31 8l-3.5 16M38 8l-5.5 16"/><path d="M12 24v18M36 24v18"/><circle class="y" cx="24" cy="16" r="2.4"/>'),
  paver: d('acabamento', [[12, 12], [24, 12], [36, 12], [18, 22.4], [30, 22.4], [12, 32.8], [24, 32.8], [36, 32.8]]
    .map(([x, y], i) => `<path class="${i % 3 === 1 ? 't' : 'cc'}" d="M${x} ${y - 6}l5.2 3v6l-5.2 3-5.2-3v-6z"/>`).join('')),
  // ───────── pintura ─────────
  'lata-tinta': d('pintura', '<path d="M10 17c0-12 28-12 28 0"/><path class="w" d="M10 16h28v24a3 3 0 0 1-3 3H13a3 3 0 0 1-3-3z"/><rect class="b" x="10" y="25" width="28" height="9"/>'
    + '<ellipse class="o" cx="24" cy="16" rx="14" ry="4"/><path class="o" d="M13 18.5V26a2.2 2.2 0 0 0 4.4 0v-5a2 2 0 0 0 4 0v-1.4"/>'),
  rolo: d('pintura', '<path d="M36 12h5v10H24v8" stroke-width="2.6"/><rect class="o" x="5" y="6" width="31" height="12" rx="6"/><path class="h" d="M10 9.5h20"/><rect class="m" x="20.5" y="29" width="7" height="15" rx="3"/>'),
  pincel: d('pintura', '<g transform="rotate(30 24 24)"><rect class="m" x="20" y="2" width="8" height="18" rx="3.5"/><rect class="e" x="17" y="20" width="14" height="7" rx="1"/>'
    + '<path class="y" d="M17 27h14v9q0 4-3 7h-8q-3-3-3-7z"/><path class="o" d="M17 35h14v1q0 4-3 7h-8q-3-3-3-7z"/><path class="l" d="M22 28v8M26 28v8"/></g>'),
  lixa: d('pintura', '<path class="y" d="M8 8h32v24l-10 10H8z"/><path class="w" d="M40 32L30 42V32z"/>'
    + '<g class="f">' + [[13, 13], [19, 16], [26, 12], [33, 15], [15, 21], [23, 23], [30, 20], [35, 25], [12, 29], [19, 32], [26, 29], [14, 37], [22, 38]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9"/>`).join('') + '</g>'),
  'balde-massa': d('pintura', '<path class="w" d="M9 16h30l-3 26H12z"/><rect class="w" x="7" y="13" width="34" height="5" rx="2"/><path class="cc" d="M10 13c3-4 7-2 10-4s8-2 11 0 6 2 7 4z"/>'
    + '<path class="e" d="M29 3l8 2-3 10-6-1z"/><path d="M33 4l-3-3"/>'),
  // ───────── ferragens ─────────
  prego: d('ferragens', '<g transform="rotate(-40 24 24)"><rect class="e" x="5" y="13" width="3.4" height="12" rx="1"/><path class="e" d="M8.4 17h24l5 2-5 2h-24z"/>'
    + '<rect class="e" x="11" y="26" width="3.4" height="12" rx="1"/><path class="e" d="M14.4 30h22l5 2-5 2h-22z"/></g>'),
  parafuso: d('ferragens', '<path class="e" d="M9 7h20l-2 5H11z"/><path class="e" d="M15 12h8v24l-4 7-4-7z"/><path class="l" d="M15 15l8 2.4M15 19.5l8 2.4M15 24l8 2.4M15 28.5l8 2.4M15 33l8 2"/>'
    + '<rect class="o" x="31" y="16" width="9" height="25" rx="2.5"/><path class="l" d="M31 22h9M31 28h9M31 34h9"/><path class="l" d="M35.5 16v25"/>'),
  dobradica: d('ferragens', '<rect class="e" x="5" y="10" width="17" height="28" rx="2"/><rect class="e" x="26" y="10" width="17" height="28" rx="2"/><rect class="cc" x="20.5" y="7" width="7" height="34" rx="3.5"/>'
    + '<path class="l" d="M20.5 18h7M20.5 30h7"/><g class="w"><circle cx="13" cy="16" r="2"/><circle cx="13" cy="32" r="2"/><circle cx="35" cy="16" r="2"/><circle cx="35" cy="32" r="2"/></g>'),
  fechadura: d('ferragens', '<rect class="e" x="12" y="5" width="12" height="38" rx="6"/><path class="cc" d="M18 15h21a3.2 3.2 0 0 1 0 6.4H18z"/><circle class="cc" cx="18" cy="18.2" r="4.4"/>'
    + '<circle class="f" cx="18" cy="31" r="2"/><path class="f" d="M17 31h2l.8 5h-3.6z"/>'),
  cadeado: d('ferragens', fio('M15 22v-6a9 9 0 0 1 18 0v6', 'e', 3.6) + '<rect class="y" x="9" y="21" width="30" height="22" rx="4"/><circle class="f" cx="24" cy="30" r="2.4"/><path class="f" d="M22.8 30h2.4l1 6h-4.4z"/>'),
  disco: d('ferragens', '<circle class="d" cx="24" cy="24" r="18"/><circle class="o" cx="24" cy="24" r="9"/><circle class="w" cx="24" cy="24" r="3"/><path class="h" d="M12 18a13 13 0 0 1 6-6"/>'),
  'carrinho-mao': d('ferragens', '<path class="a" d="M8 17c3-6 9-8 14-8s10 3 12 8z"/><path class="o" d="M4 17h33l-6 13H12z"/>'
    + '<path d="M26 29l17-6M30 30l2 9" stroke-width="2.6"/><circle class="d" cx="12" cy="36" r="5.5"/><circle class="cc" cx="12" cy="36" r="1.8"/>'),
  pa: d('ferragens', '<g transform="rotate(35 24 24)"><rect class="m" x="22" y="5" width="4" height="22" rx="1.5"/><path d="M18 4h12" stroke-width="3"/>'
    + '<path class="e" d="M16 27h16v8q0 8-8 10-8-2-8-10z"/><path class="h" d="M20 31v4q0 4 4 5.5"/></g>'),
  colher: d('ferragens', '<path class="e" d="M4 6l26 7c1.2.4 1.6 1.6.9 2.6L20 30c-.8.9-2.2.8-2.8-.2z"/><path d="M25 21l6 6" stroke-width="2.6"/>'
    + '<rect class="m" x="28" y="27" width="16" height="7" rx="3.5" transform="rotate(38 36 30.5)"/>'),
  nivel: d('ferragens', '<rect class="y" x="3" y="18" width="42" height="12" rx="2"/><rect class="d" x="3" y="18" width="5" height="12" rx="1"/><rect class="d" x="40" y="18" width="5" height="12" rx="1"/>'
    + '<rect class="w" x="17" y="20.5" width="14" height="7" rx="3.5"/><circle class="b" cx="25" cy="24" r="2.2"/><path class="l" d="M21 20.5v7M27 20.5v7"/>'),
  balde: d('ferragens', '<path d="M10 15c0-11 28-11 28 0"/><path class="d" d="M10 15h28l-4 27H14z"/><rect class="d" x="8" y="12" width="32" height="5" rx="2"/><path class="h" d="M14 22h20"/>'),
  martelo: d('ferragens', '<g transform="rotate(-35 24 24)"><rect class="m" x="21" y="15" width="6" height="30" rx="2.6"/><path class="e" d="M9 6h23l6 3v6H9z"/><path class="l" d="M15 6v9"/></g>'),
  trena: d('ferragens', '<path class="w" d="M28 28h15v6H28z"/><path class="l" d="M32 28v2.4M36 28v3.4M40 28v2.4"/><path d="M43 26v10" stroke-width="2.6"/>'
    + '<rect class="y" x="5" y="10" width="26" height="26" rx="7"/><circle class="d" cx="18" cy="23" r="5.5"/><circle class="cc" cx="18" cy="23" r="2"/>'),
  capacete: d('ferragens', '<path class="y" d="M8 31a16 16 0 0 1 32 0z"/><rect class="y" x="4" y="30" width="40" height="7" rx="3.5"/><path class="l" d="M24 15v15M18 17.5v12.5M30 17.5v12.5"/>'),
  'caixa-ferramentas': d('ferragens', '<path d="M17 17v-6h14v6" stroke-width="3"/><rect class="o" x="4" y="16" width="40" height="25" rx="3"/><path class="l" d="M4 25h40"/><rect class="y" x="20" y="21" width="8" height="8" rx="1.5"/>'),
  // ───────── louças e metais ─────────
  vaso: d('loucas-e-metais', '<rect class="w" x="29" y="5" width="13" height="19" rx="2"/><path class="w" d="M6 24h36v4c0 6-5 10-11 11l1 5H17l1-5C11 37 6 33 6 28z"/>'
    + '<rect class="cc" x="4" y="21" width="28" height="4" rx="2"/><rect class="e" x="33" y="9" width="5" height="2.4" rx="1"/>'),
  pia: d('loucas-e-metais', fio('M30 22V12a5 5 0 0 0-10 0v3', 'e', 2.6) + '<rect class="cc" x="3" y="22" width="42" height="6" rx="1"/><rect class="d" x="11" y="22" width="20" height="2.6"/>'
    + '<rect class="w" x="5" y="28" width="38" height="15"/><path class="l" d="M24 28v15"/><path d="M20 33v4M28 33v4"/>'),
  lavatorio: d('loucas-e-metais', fio('M24 15V9h6', 'e', 2.6) + '<path class="w" d="M19 28h10l2 15H17z"/><path class="w" d="M5 15h38c0 8-8 13.5-19 13.5S5 23 5 15z"/><ellipse class="cc" cx="24" cy="15.5" rx="14" ry="2.4"/>'),
  tanque: d('loucas-e-metais', '<path d="M10 30v13M38 30v13"/><rect class="w" x="5" y="12" width="38" height="18" rx="2"/><rect class="cc" x="8.5" y="15" width="16" height="11" rx="1.5"/>'
    + '<path class="l" d="M28 15l8 11M31 15l8 11M34 15l5 7"/>' + fio('M17 12V6h5', 'e', 2.4)),
  torneira: d('loucas-e-metais', '<rect class="cc" x="3" y="11" width="6" height="15" rx="1.5"/><path class="e" d="M9 15h21a6 6 0 0 1 6 6v6h-7v-4a1.6 1.6 0 0 0-1.6-1.6H9z"/>'
    + '<path class="o" d="M15 5h12v4h-3.5v6h-5V9H15z"/>' + gota(32.5, 39, 3.6)),
  chuveiro: d('loucas-e-metais', fio('M3 7h19v6', 'e', 3) + '<path class="w" d="M13 13h18l4 10H9z"/><ellipse class="cc" cx="22" cy="23.4" rx="13" ry="3"/>'
    + '<path class="Sb" d="M14 30l-2.5 6M22 30v8M30 30l2.5 6" stroke-width="3"/>'),
  papeleira: d('loucas-e-metais', '<rect class="e" x="4" y="10" width="6" height="18" rx="2"/><path class="e" d="M10 17h5v3h-5z"/><path class="w" d="M14 28h13v13l-3.2-2-3.2 2-3.3-2-3.3 2z"/>'
    + '<path class="w" d="M14 10h18c3 0 5 4 5 9s-2 9-5 9H14z"/><ellipse class="w" cx="14" cy="19" rx="5" ry="9"/><ellipse class="d" cx="14" cy="19" rx="1.8" ry="3.4"/>'),
  // ───────── eletrodomésticos (a loja vende) ─────────
  fogao: d('eletrica', '<path class="l" d="M12 9q3-4 6 0M30 9q3-4 6 0"/><rect class="w" x="8" y="10" width="32" height="33" rx="2"/><rect class="cc" x="8" y="10" width="32" height="7" rx="2"/>'
    + '<g class="f"><circle cx="14" cy="13.5" r="1.3"/><circle cx="20" cy="13.5" r="1.3"/><circle cx="28" cy="13.5" r="1.3"/><circle cx="34" cy="13.5" r="1.3"/></g>'
    + '<rect class="d" x="13" y="23" width="22" height="14" rx="1.5"/><path class="h" d="M16 33l6-6"/><path d="M14 20.5h20" stroke-width="2.4"/>'),
  geladeira: d('eletrica', '<rect class="w" x="12" y="4" width="24" height="39" rx="3"/><path class="l" d="M12 18h24"/><rect class="e" x="15" y="8" width="2.6" height="7" rx="1"/><rect class="e" x="15" y="22" width="2.6" height="10" rx="1"/><path d="M15 43v2M33 43v2"/>'),
  'maquina-lavar': d('eletrica', '<rect class="w" x="8" y="5" width="32" height="38" rx="3"/><path class="l" d="M8 13h32"/><circle class="o" cx="33" cy="9" r="2"/><rect class="cc" x="12" y="7.6" width="10" height="2.8" rx="1"/>'
    + '<circle class="cc" cx="24" cy="28" r="11"/><circle class="b" cx="24" cy="28" r="7.5"/><path class="h" d="M19.5 26a5 5 0 0 1 4-4"/>'),
  // ───────── gente e o que não tem desenho próprio ─────────
  trabalhador: d('mao-de-obra', '<path class="o" d="M6 44c0-9 8-14 18-14s18 5 18 14z"/><path class="h" d="M13 38h22"/><circle class="tc" cx="24" cy="22" r="8"/>'
    + '<path class="y" d="M14 19a10 10 0 0 1 20 0z"/><rect class="y" x="11" y="18" width="26" height="3.6" rx="1.8"/>'),
  caixa: d('material', caixa3d(7, 20, 22, 21, 12, -9, 'a', 'a', 'm') + '<path class="y" d="M14 20l12-9h5l-12 9z"/><path class="l" d="M11 26h8"/>'),
});

/** Os nomes dos desenhos. */
export const NOMES_DOS_DESENHOS_DE_MATERIAL = Object.freeze(Object.keys(DESENHOS_DE_MATERIAL));
