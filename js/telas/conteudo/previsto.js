// Cronograma previsto da obra do pacote: a curva mês a mês do projeto (previstoDaObra) contra o andamento de hoje
// (realizadoDaObra, média das etapas), com o comparativo do mês (comparativoDoMes). Só percentual, sem reais.
// Também os números do quadro geral da casa (desembolso previsto e frentes de serviço), usados aqui e em casa.js.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { previstoDaObra, realizadoDaObra, comparativoDoMes } from '../../nucleo/conteudo.js';
import { html, botao, cartao, linhaValor, nota, vazio, etiqueta, mes, lista } from '../../ui.js';
import { rotaDaObra, pct, mesCurto } from './comum.js';
import { numerosDoGrafico, blocoDoGrafico, ligarGrafico } from './grafico.js';

export const SITUACAO = Object.freeze({
  adiantada: { texto: 'adiantada', tom: 'ok' },
  'no-prazo': { texto: 'no prazo', tom: 'ok' },
  atrasada: { texto: 'atrasada', tom: 'alerta' },
  'antes-do-inicio': { texto: 'ainda não começou', tom: 'neutro' },
});

const ROTULOS_DA_OBRA = Object.freeze({
  titulo: 'Cronograma previsto da obra',
  previsto: 'Previsto até o mês',
  realizado: 'Realizado hoje',
  colunaNoMes: 'Previsto no mês',
  colunaAcumulado: 'Previsto até o mês',
});

export const ROTULOS_DA_CASA = Object.freeze({
  titulo: 'Desembolso previsto do conjunto',
  previsto: 'Desembolso previsto até o mês',
  realizado: 'Andamento hoje',
  colunaNoMes: 'No mês',
  colunaAcumulado: 'Até o mês',
});

/** Desembolso da casa como curva mês a mês: [{ mes, noMes, acumulado }] (percentuais do total). */
export function desembolsoDaCasa(casa) {
  const linhas = Array.isArray(casa && casa.desembolso) ? casa.desembolso : [];
  const validas = linhas.filter((l) => l && typeof l.mes === 'string' && /^\d{4}-\d{2}$/.test(l.mes) && Number.isFinite(l.percentual));
  validas.sort((a, b) => (a.mes < b.mes ? -1 : a.mes > b.mes ? 1 : 0));
  let antes = 0;
  return validas.map((l) => {
    const noMes = Math.round((l.percentual - antes) * 10) / 10;
    antes = l.percentual;
    return { mes: l.mes, noMes, acumulado: l.percentual };
  });
}

/** Frentes de serviço da casa: [{ nome, meses: [{mes, valor}], noMesDeHoje }] (só os meses com previsão). */
export function frentesDaCasa(casa, mesDeHoje) {
  const meses = Array.isArray(casa && casa.meses) ? casa.meses : [];
  const frentes = Array.isArray(casa && casa.pacotes) ? casa.pacotes : [];
  return frentes
    .filter((f) => f && Array.isArray(f.noMes))
    .map((f) => {
      const comValor = meses.map((m, i) => ({ mes: m, valor: Number(f.noMes[i]) || 0 })).filter((m) => m.valor > 0);
      const hoje = comValor.find((m) => m.mes === mesDeHoje);
      return { nome: String(f.nome || 'Frente sem nome'), meses: comValor, noMesDeHoje: hoje ? hoje.valor : 0 };
    });
}

/** Lista das frentes de serviço (a palavra "pacote" fica só para o pacote de conteúdo). */
export function listaDeFrentes(frentes, mesDeHoje) {
  return lista(frentes.map((f) => ({
    titulo: f.nome,
    sub: f.meses.length ? f.meses.map((m) => `${mesCurto(m.mes)} ${pct(m.valor)}`).join(' · ') : 'sem previsão mês a mês',
    lado: f.noMesDeHoje ? `${pct(f.noMesDeHoje)} em ${mesCurto(mesDeHoje)}` : '',
  })));
}

function cartaoDoComparativo(c, previsto, mesDeHoje) {
  const primeiro = previsto[0].mes;
  const situacao = SITUACAO[c.situacao];
  return cartao({
    titulo: `Até ${mes(mesDeHoje)}`,
    selos: situacao ? etiqueta(situacao.texto, situacao.tom) : '',
    conteudo: html`<div data-comparativo>
      ${linhaValor('Previsto até este mês', pct(c.previsto))}
      ${linhaValor('Realizado hoje (média das etapas)', pct(c.realizado))}
      ${c.diferenca !== null ? linhaValor('Diferença', `${c.diferenca > 0 ? '+' : ''}${pct(c.diferenca).replace('%', '')} pontos`) : ''}
    </div>
    ${mesDeHoje < primeiro ? nota({ tipo: 'info', texto: `Pelo previsto do projeto, a obra começa em ${mes(primeiro)}.` }) : ''}
    <p class="mudo pequeno">No prazo é até 5 pontos para mais ou para menos. O realizado é o andamento de hoje: o app não guarda o andamento de cada mês que passou.</p>`,
  });
}

async function quadroDaCasa(obra, mesDeHoje) {
  if (!obra.casa || !dados.idValido(obra.casa)) return '';
  const casa = await dados.ler('casas', obra.casa);
  if (!casa || casa.removido) return '';
  const desembolso = desembolsoDaCasa(casa);
  const frentes = frentesDaCasa(casa, mesDeHoje).filter((f) => f.noMesDeHoje > 0);
  if (!desembolso.length && !frentes.length) return '';
  let ateHoje = null;
  for (const l of desembolso) if (l.mes <= mesDeHoje) ateHoje = l.acumulado;
  return cartao({
    titulo: 'Quadro geral da casa',
    sub: casa.nome || '',
    conteudo: html`<div data-quadro-da-casa>
      ${desembolso.length ? linhaValor('Desembolso previsto até este mês', ateHoje === null ? 'ainda não começou' : pct(ateHoje)) : ''}
      ${frentes.length ? html`<p class="mudo">Frentes de serviço previstas para ${mes(mesDeHoje)}:</p>${listaDeFrentes(frentes, mesDeHoje)}` : ''}
    </div>`,
    rodape: botao({ rotulo: 'Ver o quadro geral da casa', href: `#casa-${casa.id}`, tipo: 'texto', icone: 'chaveDaCasa' }),
  });
}

export async function renderPrevisto(ctx, obraId) {
  ctx.observar(['etapas', 'obras', 'casas']);
  const { obra } = ctx;
  const previsto = previstoDaObra(obra);
  if (!previsto.length) {
    ctx.mostrar(vazio({
      icone: 'calendario',
      titulo: 'Esta obra não tem cronograma previsto mês a mês',
      texto: 'O previsto mês a mês vem com o projeto da obra. As datas das etapas ficam no Cronograma.',
      acoes: botao({ rotulo: 'Ver o cronograma', href: `#${rotaDaObra(obraId, 'cronograma')}`, tipo: 'secundario', icone: 'calendario' }),
    }));
    return;
  }
  const etapas = await dados.listar('etapas', { obra: obraId });
  const mesDeHoje = tempo.mesLocal();
  const c = comparativoDoMes(obra, etapas, mesDeHoje);
  const numeros = numerosDoGrafico(previsto, realizadoDaObra(etapas), mesDeHoje);
  const curvas = (Array.isArray(obra.curvas) ? obra.curvas : []).filter((k) => k && Array.isArray(k.acumulado));
  const meses = Array.isArray(obra.meses) ? obra.meses : [];
  let posicao = -1;
  meses.forEach((m, i) => { if (m <= mesDeHoje) posicao = i; });

  ctx.mostrar(html`<div class="pilha conteudo-previsto" data-previsto>
    ${cartaoDoComparativo(c, previsto, mesDeHoje)}
    ${cartao({ titulo: 'Mês a mês', conteudo: blocoDoGrafico(numeros, ROTULOS_DA_OBRA, 'obra') })}
    ${curvas.length > 1 ? html`<details class="recolhe" data-curvas>
      <summary>As ${curvas.length} curvas desta obra</summary>
      <div class="recolhe-corpo"><p class="mudo pequeno">O previsto da obra é a média destas curvas do projeto.</p>${lista(curvas.map((k) => ({
    titulo: String(k.nome || 'Curva sem nome'),
    lado: posicao >= 0 ? pct(Number(k.acumulado[posicao]) || 0) : pct(0),
    sub: 'previsto até este mês',
  })))}</div>
    </details>` : ''}
    ${await quadroDaCasa(obra, mesDeHoje)}
    ${botao({ rotulo: 'Ver o cronograma das etapas', href: `#${rotaDaObra(obraId, 'cronograma')}`, tipo: 'texto', icone: 'calendario' })}
  </div>`);

  const grafico = ctx.raiz.querySelector('[data-grafico=obra]');
  if (grafico) ctx.aoSair(ligarGrafico(grafico, numeros, ROTULOS_DA_OBRA));
}
