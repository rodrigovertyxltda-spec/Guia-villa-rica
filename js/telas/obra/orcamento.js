// Orçamento da obra: o total, a faixa de custo, estimado × confirmado, por etapa e por local,
// e as revisões aprovadas (a R00 do app, as de profissional e os ajustes à mão).
// Só para quem pode ver preços: para os outros a tela não monta nenhum valor (nem no HTML).

import { orcamentoDaObra } from '../../nucleo/orcamento.js';
import { escolhasGuardadas } from '../../obras.js';
import * as bases from '../../bases.js';
import { blocoDoTipo } from '../../nucleo/detalhes.js';
import { nomeDaRevisao } from '../../nucleo/revisoes.js';
import { rotulo, SELO_REFERENCIA } from '../../nucleo/modelo.js';
import {
  html, cru, botao, cartao, lista, secao, abas, progresso, nota, selo, dinheiro, data, mes, comoFunciona,
} from '../../ui.js';
import {
  lerDaObra, gruposPorLocal, nomeCurtoDaEtapa, seloDePreco, semPermissaoDeValores, definirFiltrosDaLista, rotaDaObra,
} from './comum.js';

const abaPorObra = new Map();

function sinal(centavos) {
  if (!centavos) return dinheiro(0);
  return centavos > 0 ? `+ ${dinheiro(centavos)}` : `− ${dinheiro(Math.abs(centavos))}`;
}

/** "40% confirmado" (o resto é estimado: o cartão de cima diz). */
function partes(o) {
  return `${o.percentualConfirmado}% confirmado`;
}

/**
 * Os avisos e o que ficou com preço aproximado ou sem preço de referência pelas escolhas do "Detalhar a obra" guardadas
 * na obra (detalhes.escolhasDaObra). Só nesta tela, que só monta para quem pode ver preços. Texto do banco, como texto.
 */
function linhasDasEscolhas(escolhas) {
  const linhas = escolhas?.linhas || [];
  if (!linhas.length) return '';
  return html`<div class="pilha-p" data-escolhas-da-obra>
    <p class="mudo pequeno">Das escolhas do "Detalhar a obra" · ${escolhas.aviso || 'exemplo, a revisar por engenheiro'}</p>
    ${linhas.map((l) => html`<div data-linha-da-escolha="${l.tipo}">${nota({ tipo: l.tipo === 'aviso' ? 'alerta' : 'info', texto: l.texto })}</div>`)}
  </div>`;
}

export async function renderOrcamento(ctx, obraId) {
  if (!ctx.pode('verPrecos')) {
    ctx.mostrar(semPermissaoDeValores(obraId));
    return;
  }
  ctx.observar(['itens', 'etapas', 'locais', 'revisoes', 'obras']);
  const { obra } = ctx;
  const [lido, escolhas, banco] = await Promise.all([lerDaObra(obra, { revisoes: true }), escolhasGuardadas(obra), bases.detalhesOuNada()]);
  // "Detalhar a obra" (js/telas/detalhar.js): para quem mexe no orçamento, na obra aberta, quando o tipo tem perguntas.
  const podeDetalhar = obra.situacao !== 'fechada' && ['ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'].some((a) => ctx.pode(a))
    && Boolean(blocoDoTipo(banco, obra.parametros?.tipo ?? obra.tipo));
  const { etapas, locais, ativos, contexto, mapaDeEtapas, mapaDeLocais, revisoes } = lido;
  // A faixa com as escolhas do "Detalhar a obra" guardadas na obra: a mesma da calculadora e da conversa.
  const o = orcamentoDaObra(ativos, contexto, { etapas, faixas: escolhas?.faixas });
  const seloExemplo = seloDePreco(obra);
  const semNenhumPreco = o.total === 0 && o.semPreco > 0;
  const valor = (centavos) => (semNenhumPreco ? 'sem preço de referência' : dinheiro(centavos));
  const doPacote = obra.pacote === true;
  const aba = abaPorObra.get(obraId) || 'etapa';

  const total = cartao({
    destaque: true,
    titulo: 'Orçamento da obra',
    sub: o.mes ? `Tabela de ${mes(o.mes)}` : 'Sem tabela de preços',
    selos: seloExemplo,
    conteudo: html`
      <p class="${semNenhumPreco ? 'forte' : 'numero-grande'}" data-orcamento-total>${valor(o.total)}</p>
      <div class="faixa-de-custo" data-faixa-do-orcamento>
        <p class="faixa-de-custo-topo"><span class="mudo">Faixa de custo</span>${seloExemplo}</p>
        <p class="faixa-de-custo-valores">${semNenhumPreco ? html`<span class="mudo">sem preço de referência</span>` : html`<strong>${dinheiro(o.minimo)}</strong> <span class="mudo">a</span> <strong>${dinheiro(o.maximo)}</strong>`}</p>
      </div>
      ${progresso({ valor: o.percentualConfirmado, rotulo: 'Estimado × confirmado', detalhe: `${o.percentualConfirmado}% confirmado` })}
      <div class="par-de-valores" data-estimado-confirmado>
        <div data-parte-confirmada><p class="mudo">Confirmado</p><p class="forte dinheiro">${valor(o.confirmado)}</p>${selo('confirmado')}</div>
        <div data-parte-estimada><p class="mudo">Estimado</p><p class="forte dinheiro">${valor(o.estimado)}</p>${selo('estimado')}</div>
      </div>
      <div class="par-de-valores">
        <div><p class="mudo">Material</p><p class="forte dinheiro">${valor(o.material)}</p></div>
        <div><p class="mudo">Mão de obra</p><p class="forte dinheiro">${valor(o.maoDeObra)}</p></div>
      </div>
      ${o.semPreco > 0 ? html`<div data-aviso-sem-preco>${nota({ tipo: 'alerta', texto: `${o.semPreco} ${o.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${o.semPreco === 1 ? 'ficou' : 'ficaram'} fora do total.` })}</div>` : ''}
      ${o.comPrecoInformado > 0 ? html`<p class="mudo pequeno">${o.comPrecoInformado} ${o.comPrecoInformado === 1 ? 'item tem' : 'itens têm'} preço informado por alguém da obra.</p>` : ''}
      ${linhasDasEscolhas(escolhas)}`,
    rodape: doPacote ? '' : html`<p class="mudo">${SELO_REFERENCIA}</p>`,
  });

  // Por etapa e por local: o orçamento de cada parte, com o quanto dela está confirmado.
  const porEtapa = new Map();
  const porLocal = new Map();
  for (const item of ativos) {
    const etapa = mapaDeEtapas.get(item.etapa);
    const chaveEtapa = etapa ? etapa.id : '';
    const chaveLocal = item.local || (etapa ? etapa.local : '') || '';
    if (!porEtapa.has(chaveEtapa)) porEtapa.set(chaveEtapa, []);
    porEtapa.get(chaveEtapa).push(item);
    if (!porLocal.has(chaveLocal)) porLocal.set(chaveLocal, []);
    porLocal.get(chaveLocal).push(item);
  }
  const linhaDeParte = (titulo, itens, extra = {}) => {
    const parte = orcamentoDaObra(itens, contexto);
    const semPreco = parte.total === 0 && parte.semPreco > 0;
    return {
      titulo,
      sub: `${partes(parte)}${parte.semPreco ? ` · ${parte.semPreco} sem preço` : ''}`,
      lado: semPreco ? 'sem preço' : dinheiro(parte.total),
      ...extra,
    };
  };

  let corpo;
  if (aba === 'local') {
    const linhas = locais.filter((l) => porLocal.has(l.id)).map((l) => linhaDeParte(l.nome || 'Local sem nome', porLocal.get(l.id), { acao: 'ver-local', dados: { id: l.id } }));
    if (porLocal.has('')) linhas.push(linhaDeParte('Toda a obra (sem local)', porLocal.get('')));
    corpo = html`<div data-orcamento-por="local">${lista(linhas)}</div>`;
  } else if (aba === 'revisoes') {
    const aprovadas = (revisoes || []).filter((r) => r.situacao === 'aprovada')
      .sort((a, b) => String(a.decididaEm || a.criadoEm || '').localeCompare(String(b.decididaEm || b.criadoEm || '')));
    const publicadas = (revisoes || []).filter((r) => r.situacao === 'publicada').length;
    corpo = html`<div data-orcamento-por="revisoes" class="pilha-p">
      ${publicadas ? nota({ tipo: 'alerta', texto: html`${publicadas} ${publicadas === 1 ? 'revisão publicada espera' : 'revisões publicadas esperam'} aprovação. <a href="#${rotaDaObra(obraId, 'revisoes')}">Ver revisões</a>` }) : ''}
      ${aprovadas.length ? lista(aprovadas.map((r) => ({
        titulo: `${nomeDaRevisao(r)} · ${rotulo('disciplina', r.disciplina) || 'outras'}`,
        sub: [rotulo('tipoDeRevisao', r.tipo), r.autorNome, data(r.decididaEm || r.criadoEm)].filter(Boolean).join(' · '),
        lado: r.tipo === 'estimativa' ? dinheiro(r.impacto || 0) : sinal(r.impacto || 0),
        selos: r.simulado ? selo('simulado') : '',
      }))) : html`<p class="mudo">Nenhuma revisão aprovada.</p>`}
    </div>`;
  } else {
    // Uma lista por local: a linha mostra só a etapa (o local fica no título do grupo).
    const grupos = gruposPorLocal(etapas.filter((e) => porEtapa.has(e.id)), mapaDeLocais).map((g) => html`<div class="lista-grupo">
      <h3 class="lista-grupo-titulo">${g.nome}</h3>
      ${lista(g.etapas.map((e) => linhaDeParte(nomeCurtoDaEtapa(e), porEtapa.get(e.id), { acao: 'ver-etapa', dados: { id: e.id } })))}
    </div>`);
    const semEtapa = porEtapa.has('') ? html`<div class="lista-grupo">${lista([linhaDeParte('Sem etapa', porEtapa.get(''))])}</div>` : '';
    corpo = html`<div data-orcamento-por="etapa" class="pilha-p">${grupos}${semEtapa}</div>`;
  }

  ctx.mostrar(html`
    ${total}
    ${abas({ itens: [{ id: 'etapa', rotulo: 'Por etapa' }, { id: 'local', rotulo: 'Por local' }, { id: 'revisoes', rotulo: 'Revisões' }], ativa: aba, acao: 'aba' })}
    ${secao(aba === 'local' ? 'Por local' : (aba === 'revisoes' ? 'R00 e revisões aprovadas' : 'Por etapa'), corpo, seloExemplo || cru(''))}
    ${botao({ rotulo: 'Ver planilha', href: `#${rotaDaObra(obraId, 'planilha')}`, icone: 'tabela', tipo: 'secundario', largo: true })}
    ${podeDetalhar ? botao({ rotulo: 'Detalhar a obra', href: `#${rotaDaObra(obraId, 'detalhar')}`, icone: 'balaoPergunta', tipo: 'secundario', largo: true, dados: { 'entrada-detalhar': '' } }) : ''}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>A faixa de custo varia só na parte estimada: de 85% a 120% dela.</li>
      ${escolhas?.faixas?.length ? html`<li>O que foi escolhido no "Detalhar a obra" (como o chão ou o terreno) pode subir o topo da faixa de alguns serviços.</li>` : ''}
      <li>A R00 é a estimativa do app (ou a lista do pacote), aprovada sozinha.</li>
      <li>O orçamento só muda por revisão aprovada, pela virada do mês da tabela, por preço informado ou, enquanto a obra não andou, pelo "Detalhar a obra".</li>
      <li>Compras e pagamentos não mudam o orçamento: o orçado × realizado fica na planilha.</li>
    </ul>`)}`);

  ctx.acoes({
    aba: (el) => {
      abaPorObra.set(obraId, ['etapa', 'local', 'revisoes'].includes(el.dataset.id) ? el.dataset.id : 'etapa');
      ctx.atualizar();
    },
    'ver-etapa': (el) => {
      definirFiltrosDaLista(obraId, { etapa: el.dataset.id }, { limpar: true });
      ctx.ir(rotaDaObra(obraId, 'lista'));
    },
    'ver-local': (el) => {
      definirFiltrosDaLista(obraId, { local: el.dataset.id }, { limpar: true });
      ctx.ir(rotaDaObra(obraId, 'lista'));
    },
  });
}
