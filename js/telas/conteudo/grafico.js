// Gráfico do cronograma previsto, desenhado à mão em SVG (sem biblioteca): uma coluna por mês com o previsto
// acumulado e, no mês de hoje, a barra do realizado ao lado. Um eixo só (0 a 100%), grade fina, legenda,
// rótulo de valor só no mês de hoje, leitura do mês ao tocar na coluna e a tabela embaixo com os mesmos números.
// Só percentual: nenhum valor em reais.
// As cores vêm do CSS (css/casa.css): o SVG só leva classes, nada de style="" (a página não aceita).

import { html, cru, mes as mesPorExtenso } from '../../ui.js';
import { mesCurto, pct } from './comum.js';

const COLUNA_MINIMA = 44; // alvo de toque de cada mês
const ESQUERDA = 40;
const DIREITA = 12;
const CIMA = 22;
const BAIXO = 30;
const ALTURA = 230;
const LARGURA_MAXIMA_DA_BARRA = 24;
const VAO_ENTRE_BARRAS = 2;
const RAIO = 4;

/**
 * Prepara os números do gráfico.
 * @param {{mes: string, noMes: number, acumulado: number}[]} previsto mês a mês
 * @param {number|null} realizado percentual de hoje (null: sem realizado)
 * @param {string} mesDeHoje 'AAAA-MM'
 * @returns {{linhas: {mes: string, noMes: number, acumulado: number, realizado: number|null, hoje: boolean}[], antes: boolean, depois: boolean}}
 */
export function numerosDoGrafico(previsto, realizado, mesDeHoje) {
  const linhas = previsto.map((m) => ({ ...m, realizado: null, hoje: false }));
  if (!linhas.length) return { linhas, antes: false, depois: false };
  const antes = mesDeHoje < linhas[0].mes;
  const depois = mesDeHoje > linhas[linhas.length - 1].mes;
  // O realizado é o andamento de hoje: fica na coluna do mês de hoje (depois do último mês, na última coluna).
  let onde = linhas.findIndex((l) => l.mes === mesDeHoje);
  if (onde < 0 && depois) onde = linhas.length - 1;
  if (onde >= 0) {
    linhas[onde].hoje = true;
    if (typeof realizado === 'number' && Number.isFinite(realizado)) linhas[onde].realizado = realizado;
  }
  return { linhas, antes, depois };
}

/** Barra com o topo arredondado (4 px) e a base reta, presa na linha do zero. */
function barra(x, y, largura, altura, classe) {
  if (altura <= 0) return '';
  const r = Math.min(RAIO, altura, largura / 2);
  const d = `M${x},${y + altura}V${y + r}Q${x},${y} ${x + r},${y}H${x + largura - r}Q${x + largura},${y} ${x + largura},${y + r}V${y + altura}Z`;
  return html`<path class="${classe}" d="${d}"></path>`;
}

/** SVG do gráfico para a largura disponível. */
function desenho(numeros, larguraDisponivel, rotulos) {
  const { linhas } = numeros;
  const n = linhas.length;
  const util = Math.max(0, larguraDisponivel - ESQUERDA - DIREITA);
  const coluna = Math.max(COLUNA_MINIMA, n ? util / n : COLUNA_MINIMA);
  const largura = Math.round(ESQUERDA + DIREITA + coluna * n);
  const alturaUtil = ALTURA - CIMA - BAIXO;
  const yDe = (valor) => CIMA + alturaUtil * (1 - Math.min(100, Math.max(0, valor)) / 100);
  const comRealizado = linhas.some((l) => l.realizado !== null);

  const grade = [0, 25, 50, 75, 100].map((v) => html`<line class="${v === 0 ? 'grafico-base' : 'grafico-grade'}" x1="${ESQUERDA}" x2="${largura - DIREITA}" y1="${yDe(v)}" y2="${yDe(v)}"></line>
    <text class="grafico-eixo" x="${ESQUERDA - 6}" y="${yDe(v) + 4}" text-anchor="end">${v}%</text>`);

  const colunas = linhas.map((l, i) => {
    const x0 = ESQUERDA + coluna * i;
    const meio = x0 + coluna / 2;
    const dupla = l.realizado !== null;
    const larguraDaBarra = dupla
      ? Math.min(LARGURA_MAXIMA_DA_BARRA, (coluna - 12 - VAO_ENTRE_BARRAS) / 2)
      : Math.min(LARGURA_MAXIMA_DA_BARRA, coluna - 16);
    const xPrevisto = dupla ? meio - VAO_ENTRE_BARRAS / 2 - larguraDaBarra : meio - larguraDaBarra / 2;
    const xRealizado = meio + VAO_ENTRE_BARRAS / 2;
    const yP = yDe(l.acumulado);
    const yR = dupla ? yDe(l.realizado) : 0;
    // Rótulo de valor só no mês de hoje. Com as duas barras, um rótulo fica de cada lado do meio da coluna.
    let rotulo = '';
    if (l.hoje && dupla) {
      rotulo = html`<text class="grafico-valor" x="${meio - 2}" y="${Math.max(12, yP - 6)}" text-anchor="end">${pct(l.acumulado)}</text>
        <text class="grafico-valor" x="${meio + 2}" y="${Math.max(12, yR - 6)}" text-anchor="start">${pct(l.realizado)}</text>`;
    } else if (l.hoje) {
      rotulo = html`<text class="grafico-valor" x="${meio}" y="${Math.max(12, yP - 6)}" text-anchor="middle">${pct(l.acumulado)}</text>`;
    }
    // O alvo de toque é a coluna inteira (mais larga que a barra) e fica atrás das barras.
    return html`<g class="grafico-coluna${l.hoje ? ' grafico-hoje' : ''}" data-ver-mes="${i}">
      <rect class="grafico-alvo" x="${x0}" y="0" width="${coluna}" height="${ALTURA}"></rect>
      ${barra(xPrevisto, yP, larguraDaBarra, yDe(0) - yP, 'grafico-previsto')}
      ${dupla ? barra(xRealizado, yR, larguraDaBarra, yDe(0) - yR, 'grafico-realizado') : ''}
      ${rotulo}
      <text class="grafico-mes${l.hoje ? ' grafico-mes-hoje' : ''}" x="${meio}" y="${ALTURA - 10}" text-anchor="middle">${mesCurto(l.mes)}</text>
    </g>`;
  });

  const resumo = `${rotulos.titulo}: ${linhas.length} meses, de ${mesPorExtenso(linhas[0].mes)} a ${mesPorExtenso(linhas[linhas.length - 1].mes)}.${comRealizado ? ' Mais o realizado de hoje.' : ''} Os números estão na tabela abaixo.`;
  return html`<svg class="grafico-svg" width="${largura}" height="${ALTURA}" viewBox="0 0 ${largura} ${ALTURA}" role="img" aria-label="${resumo}">
    ${grade}${colunas}
  </svg>`;
}

/** Texto da leitura de um mês (o que aparece ao tocar na coluna). */
export function leituraDoMes(linha, rotulos) {
  const partes = [`${mesPorExtenso(linha.mes)}: ${rotulos.previsto.toLowerCase()} ${pct(linha.acumulado)} (${pct(linha.noMes)} no mês)`];
  if (linha.realizado !== null) partes.push(`${rotulos.realizado.toLowerCase()} ${pct(linha.realizado)}`);
  return partes.join(' · ');
}

/**
 * Bloco do gráfico: legenda, lugar do desenho (o SVG entra depois, com a largura da tela), leitura e tabela.
 * @param {ReturnType<typeof numerosDoGrafico>} numeros
 * @param {{titulo: string, previsto: string, realizado: string, colunaNoMes?: string}} rotulos
 */
export function blocoDoGrafico(numeros, rotulos, marca) {
  const { linhas } = numeros;
  const comRealizado = linhas.some((l) => l.realizado !== null);
  // A leitura começa no mês de hoje; antes do período, no primeiro mês; depois, no último.
  const hoje = linhas.find((l) => l.hoje) || (numeros.antes ? linhas[0] : linhas[linhas.length - 1]);
  return html`<div class="grafico" data-grafico="${marca}">
    <ul class="grafico-legenda">
      <li><span class="grafico-amostra grafico-amostra-previsto" aria-hidden="true"></span>${rotulos.previsto}</li>
      ${comRealizado ? html`<li><span class="grafico-amostra grafico-amostra-realizado" aria-hidden="true"></span>${rotulos.realizado}</li>` : ''}
    </ul>
    <div class="grafico-rolagem" data-rola-de-lado data-desenho></div>
    <p class="mudo pequeno" data-dica-de-rolar hidden>Arraste o gráfico para o lado para ver os outros meses.</p>
    <p class="grafico-leitura" data-leitura aria-live="polite">${hoje ? leituraDoMes(hoje, rotulos) : ''}</p>
    <div class="tabela-rolagem" data-rola-de-lado>
      <table class="tabela-grafico" data-tabela>
        <caption class="so-leitor">${rotulos.titulo}, mês a mês</caption>
        <thead><tr><th scope="col">Mês</th><th scope="col">${rotulos.colunaNoMes || 'No mês'}</th><th scope="col">${rotulos.colunaAcumulado || 'Até o mês'}</th>${comRealizado ? html`<th scope="col">Realizado</th>` : ''}</tr></thead>
        <tbody>${linhas.map((l) => html`<tr${l.hoje ? cru(' class="tabela-hoje" aria-current="date"') : ''} data-mes="${l.mes}">
          <th scope="row"><span aria-hidden="true">${mesCurto(l.mes)}</span><span class="so-leitor">${mesPorExtenso(l.mes)}</span></th>
          <td>${pct(l.noMes)}</td><td>${pct(l.acumulado)}</td>${comRealizado ? html`<td>${l.realizado === null ? '—' : pct(l.realizado)}</td>` : ''}
        </tr>`)}</tbody>
      </table>
    </div>
  </div>`;
}

/**
 * Desenha o SVG no lugar e liga o toque nas colunas. Redesenha quando a largura muda. Devolve a função que desliga.
 * @param {HTMLElement} grafico o elemento [data-grafico]
 */
export function ligarGrafico(grafico, numeros, rotulos) {
  const lugar = grafico.querySelector('[data-desenho]');
  const leitura = grafico.querySelector('[data-leitura]');
  let largura = -1;
  // Durante a obra a coluna de hoje (com a barra do realizado e o rótulo de valor) pode ficar fora da caixa, que
  // rola de lado. Depois de desenhar, a caixa rola até ela ficar no meio; depois do período, até a última coluna.
  const dica = grafico.querySelector('[data-dica-de-rolar]');
  const mostrarHoje = () => {
    const rola = lugar.scrollWidth > lugar.clientWidth + 1;
    if (dica) dica.hidden = !rola;
    if (!rola) return;
    const coluna = lugar.querySelector('.grafico-hoje .grafico-alvo')
      || (numeros.depois ? lugar.querySelector('.grafico-coluna:last-of-type .grafico-alvo') : null);
    if (!coluna) return;
    const x = Number(coluna.getAttribute('x')) || 0;
    const w = Number(coluna.getAttribute('width')) || 0;
    lugar.scrollLeft = Math.max(0, Math.min(lugar.scrollWidth - lugar.clientWidth, x + w / 2 - lugar.clientWidth / 2));
  };
  const desenhar = () => {
    const agora = Math.round(lugar.clientWidth);
    if (agora === largura) return;
    largura = agora;
    lugar.innerHTML = desenho(numeros, agora || 320, rotulos).toString();
    mostrarHoje();
  };
  const aoTocar = (evento) => {
    const alvo = evento.target instanceof Element ? evento.target.closest('[data-ver-mes]') : null;
    if (!alvo) return;
    const linha = numeros.linhas[Number(alvo.getAttribute('data-ver-mes'))];
    if (!linha) return;
    leitura.textContent = leituraDoMes(linha, rotulos);
    for (const g of lugar.querySelectorAll('.grafico-coluna')) g.classList.toggle('grafico-escolhida', g.contains(alvo));
  };
  lugar.addEventListener('click', aoTocar);
  desenhar();
  const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(() => desenhar()) : null;
  if (observador) observador.observe(lugar);
  return () => {
    lugar.removeEventListener('click', aoTocar);
    if (observador) observador.disconnect();
  };
}
