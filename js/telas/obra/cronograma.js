// Cronograma da obra: etapas com datas e andamento, o avanço da obra e o que começa nesta semana.
// Obra do pacote de conteúdo: as etapas não têm datas próprias; o previsto é a curva mês a mês do pacote.

import * as tempo from '../../tempo.js';
import { avancoDaObra, fimPrevistoDaObra, percentualDaEtapa } from '../../nucleo/cronograma.js';
import { orcadoPorEtapa } from '../../nucleo/orcamento.js';
import { previstoDaObra, comparativoDoMes } from '../../nucleo/conteudo.js';
import { somarDias, noPeriodo, ehDia } from '../../nucleo/datas.js';
import {
  html, cartao, lista, secao, progresso, linhaValor, nota, vazio, data, dataCurta, mes, etiqueta, selo, botao, comoFunciona,
} from '../../ui.js';
import {
  lerDaObra, situacaoDaEtapa, rotaDaObra, gruposPorLocal, nomeCurtoDaEtapa,
} from './comum.js';

const SITUACAO_DO_PRAZO = { adiantada: 'adiantada', 'no-prazo': 'no prazo', atrasada: 'atrasada' };

function linha(etapa, { comDatas = true } = {}) {
  const percentual = percentualDaEtapa(etapa);
  const datas = comDatas && etapa.inicioPrevisto ? `${dataCurta(etapa.inicioPrevisto)} a ${dataCurta(etapa.fimPrevisto)}` : '';
  return {
    titulo: nomeCurtoDaEtapa(etapa),
    sub: [datas, situacaoDaEtapa(etapa)].filter(Boolean).join(' · '),
    lado: `${percentual}%`,
    selos: [etapa.estrutural ? etiqueta('estrutura', 'alerta') : '', etapa.simulado ? selo('simulado') : ''],
    acao: 'ver-etapa',
    dados: { id: etapa.id },
  };
}

/** As etapas numa lista por local: o local vira o título do grupo e a linha mostra só a etapa. */
function listaPorLocal(etapas, mapaDeLocais, o = {}) {
  return html`<div class="pilha-p">${gruposPorLocal(etapas, mapaDeLocais).map((g) => html`<div class="lista-grupo">
    <h3 class="lista-grupo-titulo">${g.nome}</h3>
    ${lista(g.etapas.map((e) => linha(e, o)))}
  </div>`)}</div>`;
}

function previstoDoPacote(obra, etapas) {
  const meses = previstoDaObra(obra);
  if (!meses.length) return nota({ tipo: 'info', texto: 'As etapas desta obra não têm datas próprias e o pacote não trouxe o previsto mês a mês.' });
  const c = comparativoDoMes(obra, etapas, tempo.mesLocal());
  return cartao({
    titulo: 'Previsto × realizado',
    sub: `Até ${mes(tempo.mesLocal())}`,
    conteudo: html`
      <div data-previsto-do-mes>
        ${linhaValor('Previsto até este mês', c.previsto === null ? 'sem previsão' : `${String(c.previsto).replace('.', ',')}%`)}
        ${linhaValor('Realizado (média das etapas)', `${c.realizado}%`)}
        ${c.situacao !== 'sem-previsao' ? linhaValor('Situação', SITUACAO_DO_PRAZO[c.situacao] || c.situacao) : ''}
      </div>
      <details class="recolhe obra-meses">
        <summary>Previsto mês a mês</summary>
        <div class="recolhe-corpo">${lista(meses.map((m) => ({ titulo: mes(m.mes), sub: `no mês: ${String(m.noMes).replace('.', ',')}%`, lado: `${String(m.acumulado).replace('.', ',')}%` })))}</div>
      </details>`,
  });
}

export async function renderCronograma(ctx, obraId) {
  ctx.observar(['etapas', 'locais', 'itens', 'obras']);
  const { obra } = ctx;
  const { etapas, ativos, contexto, mapaDeLocais } = await lerDaObra(obra);
  if (!etapas.length) {
    ctx.mostrar(vazio({ icone: 'gantt', titulo: 'Esta obra ainda não tem cronograma', texto: 'As etapas e as datas aparecem aqui quando a obra tem a lista.', acoes: botao({ rotulo: 'Voltar para a obra', href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'placaDeObra' }) }));
    return;
  }
  // O avanço pesa cada etapa pelo valor orçado dela. Só o percentual aparece: nenhum valor em reais.
  const avanco = avancoDaObra(etapas, orcadoPorEtapa(ativos, contexto));
  const hoje = tempo.diaLocal();
  const semana = { de: hoje, ate: somarDias(hoje, 6) };
  const comDatas = etapas.some((e) => ehDia(e.inicioPrevisto));
  const naoIniciadas = etapas.filter((e) => e.situacao === 'nao-iniciada');
  const emAndamento = etapas.filter((e) => e.situacao === 'em-andamento');
  const concluidas = etapas.filter((e) => e.situacao === 'concluida');
  const comecamNaSemana = naoIniciadas.filter((e) => noPeriodo(e.inicioPrevisto, semana));
  const atrasadas = naoIniciadas.filter((e) => ehDia(e.inicioPrevisto) && e.inicioPrevisto < hoje);
  const inicio = obra.inicioPrevisto || etapas.map((e) => e.inicioPrevisto).filter(ehDia).sort()[0] || null;
  const fim = fimPrevistoDaObra(etapas);

  const topo = cartao({
    destaque: true,
    titulo: 'Andamento da obra',
    conteudo: html`
      ${progresso({ valor: avanco, rotulo: 'Avanço da obra' })}
      <div class="obra-contagens" data-contagens>
        <p><strong>${concluidas.length}</strong> <span class="mudo">concluídas</span></p>
        <p><strong>${emAndamento.length}</strong> <span class="mudo">em andamento</span></p>
        <p><strong>${naoIniciadas.length}</strong> <span class="mudo">não iniciadas</span></p>
      </div>
      ${comDatas ? html`${linhaValor('Início previsto', inicio ? data(inicio) : 'a definir')}${linhaValor('Fim previsto', fim ? data(fim) : 'a definir')}` : ''}`,
    // O andamento muda pelas fotos (seção 5.7): quem pode mandar foto vai direto para "Fotos da obra".
    rodape: ctx.pode('mandarFoto') ? botao({ rotulo: 'Fotos da obra', href: `#${rotaDaObra(obraId, 'fotos')}`, tipo: 'texto', icone: 'filme', dados: { caminho: 'fotos' } }) : undefined,
  });

  let lista_;
  if (comDatas) {
    // Por mês de início, na ordem das datas.
    const ordenadas = etapas.slice().sort((a, b) => String(a.inicioPrevisto || '9999').localeCompare(String(b.inicioPrevisto || '9999')) || (a.ordem ?? 0) - (b.ordem ?? 0));
    const porMes = new Map();
    for (const etapa of ordenadas) {
      const chave = ehDia(etapa.inicioPrevisto) ? etapa.inicioPrevisto.slice(0, 7) : '';
      if (!porMes.has(chave)) porMes.set(chave, []);
      porMes.get(chave).push(etapa);
    }
    lista_ = html`<div class="pilha" data-etapas-do-cronograma>${[...porMes.entries()].map(([chave, doMes]) => secao(chave ? `Começam em ${mes(chave)}` : 'Sem data', listaPorLocal(doMes, mapaDeLocais)))}</div>`;
  } else {
    lista_ = html`<div class="pilha" data-etapas-do-cronograma>${secao('Etapas', listaPorLocal(etapas, mapaDeLocais, { comDatas: false }))}</div>`;
  }

  ctx.mostrar(html`
    ${topo}
    ${obra.pacote === true && !comDatas ? previstoDoPacote(obra, etapas) : ''}
    ${comDatas ? html`<div data-comeca-na-semana="${comecamNaSemana.length}">${secao('Começa nesta semana', comecamNaSemana.length
      ? listaPorLocal(comecamNaSemana, mapaDeLocais)
      : html`<p class="mudo">Nenhuma etapa começa entre ${dataCurta(semana.de)} e ${dataCurta(semana.ate)}.</p>`)}</div>` : ''}
    ${atrasadas.length ? html`<div data-atrasadas="${atrasadas.length}">${secao('Já deviam ter começado', listaPorLocal(atrasadas, mapaDeLocais))}</div>` : ''}
    ${emAndamento.length ? html`<div data-em-andamento="${emAndamento.length}">${secao('Em andamento', listaPorLocal(emAndamento, mapaDeLocais))}</div>` : ''}
    ${lista_}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>O avanço é a média do andamento das etapas, com peso pelo valor de cada uma.</li>
      <li>O andamento muda pelas fotos da obra.</li>
      ${obra.pacote === true && !comDatas ? html`<li>As etapas desta obra não têm datas próprias: o previsto é a curva mês a mês do projeto.</li>` : ''}
    </ul>`)}`);

  ctx.acoes({
    // A etapa abre a tela dela (situação, "Marcar como feita", foto e o material: js/telas/obra/etapa.js).
    'ver-etapa': (el) => ctx.ir(rotaDaObra(obraId, `etapa-${el.dataset.id}`)),
  });
}
