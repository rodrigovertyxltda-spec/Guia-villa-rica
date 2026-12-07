// Tela "Revisões de projeto" da obra: estimado × confirmado, o que espera decisão do titular, os rascunhos do
// profissional (com "Montar revisão") e o histórico por disciplina: R00 (estimativa do app ou lista do pacote),
// ajustes à mão (sem número) e R01, R02… com a situação de cada uma.
// Valores em reais só para quem vê preços: para os outros, nenhum valor entra no HTML.

import { nomeDaRevisao, disciplinasDaObra } from '../../nucleo/revisoes.js';
import {
  html, cru, botao, lista, secao, nota, aviso, escolher, data, etiqueta, dinheiro, comoFunciona, vazio,
} from '../../ui.js';
import { seloDePreco } from '../obra/comum.js';
import { origemDoTotal } from '../obra/orcamento.js';
import { resumoDaObra } from '../../obras.js';
import { montarRascunho, anexarArquivo } from './acoes.js';
import { verPendente, pegarPendente, avisoDoPendente } from '../inicio/pendentes.js';
import { projetoDaObra } from '../../nucleo/revisoes.js';
import { mostraPlanta } from '../obra/planta.js';
import { infoDoProjeto, abrirOuBaixar } from './arquivo.js';
import { cartaoDoProjetoDaObra } from './projeto.js';
import { cartaoDasQuantidades } from './quantidades.js';
import { estadoDoEstudo, cartaoDoEstudo, ligarEstudo } from './estudo.js';
import {
  lerDaObra, rotaDaRevisao, nomeDaDisciplina, tituloDaRevisao, seloDaSituacao, seloDoSimulado, comSinal, ehAutor,
  disciplinasDoAtuante, disciplinaDoItem, emOrdemDeHistorico, cartaoEstimadoConfirmado, semRevisoesParaOPapel, textoMudo,
  revisaoSemPreco, SEM_PRECO,
} from './comum.js';

// Disciplinas abertas no histórico, por obra (vale enquanto o app está aberto).
const abertasPorObra = new Map();
function abertas(obraId) {
  if (!abertasPorObra.has(obraId)) abertasPorObra.set(obraId, new Set());
  return abertasPorObra.get(obraId);
}

/** Texto curto do que uma revisão é, para a linha do histórico. */
function subDaRevisao(r, ctxLinha) {
  const { obra, itens } = ctxLinha;
  if (r.tipo === 'estimativa') {
    const quantos = obra.pacote === true || !(r.mudancas || []).length
      ? itens.filter((i) => disciplinaDoItem(i) === r.disciplina).length
      : r.mudancas.length;
    const deOnde = obra.pacote === true || r.autorNome === 'projeto' ? 'lista do pacote, com a origem de cada item' : 'estimativa do app';
    return `${deOnde} · ${quantos} ${quantos === 1 ? 'item' : 'itens'}`;
  }
  const partes = [];
  if (r.tipo === 'ajuste') partes.push(r.origem === 'planta' ? 'ajuste pela planta do app' : 'ajuste à mão');
  partes.push(r.autorNome || 'Sem nome');
  if (r.situacao === 'rascunho') partes.push(`${(r.mudancas || []).length} ${(r.mudancas || []).length === 1 ? 'mudança' : 'mudanças'}`);
  else if (r.situacao === 'publicada') partes.push(`publicada em ${data(r.publicadaEm)}`);
  else partes.push(`${r.situacao === 'recusada' ? 'recusada' : 'aprovada'} em ${data(r.decididaEm || r.publicadaEm || r.criadoEm)}`);
  return partes.join(' · ');
}

/** Valor do lado da linha (só para quem vê preços). Sem preço de referência, sem número. */
function ladoDaRevisao(r, ctxLinha) {
  if (!ctxLinha.vePrecos) return '';
  if (r.tipo === 'estimativa') return r.impacto ? html`<span class="dinheiro">${dinheiro(r.impacto)}</span>` : '';
  if (r.situacao !== 'aprovada' && r.situacao !== 'publicada') return '';
  if (revisaoSemPreco(r, ctxLinha.mapaDeItens, ctxLinha.contexto)) return html`<span class="mudo pequeno">${SEM_PRECO}</span>`;
  return html`<span class="dinheiro">${comSinal(r.impacto)}</span>`;
}

function linhaDaRevisao(r, ctxLinha) {
  const destino = rotaDaRevisao(ctxLinha.obra.id, r.id);
  const recusada = r.situacao === 'recusada' && r.motivo ? `motivo: ${r.motivo}` : '';
  return {
    titulo: tituloDaRevisao(r),
    sub: [subDaRevisao(r, ctxLinha), recusada].filter(Boolean).join(' · '),
    lado: ladoDaRevisao(r, ctxLinha),
    selos: [seloDaSituacao(r), seloDoSimulado(r)],
    href: destino ? `#${destino}` : undefined,
    dados: { revisao: r.id },
  };
}

export async function renderRevisoes(ctx, obraId) {
  if (ctx.papel === 'contador') {
    ctx.mostrar(semRevisoesParaOPapel(obraId));
    return;
  }
  ctx.observar(['itens', 'revisoes', 'obras', 'membros']);
  const { obra } = ctx;
  const lido = await lerDaObra(obra, { membros: true });
  const { itens, revisoes, contexto, membros } = lido;
  const vePrecos = ctx.pode('verPrecos');
  const podeAprovar = ctx.pode('aprovarRevisao');
  const podePublicar = ctx.pode('publicarRevisao');
  const quem = ctx.atuante;
  const minhas = podePublicar ? disciplinasDoAtuante(quem, itens, revisoes, membros) : [];
  const publicadas = emOrdemDeHistorico(revisoes.filter((r) => r.situacao === 'publicada'));
  const meusRascunhos = emOrdemDeHistorico(revisoes.filter((r) => r.situacao === 'rascunho' && ehAutor(r, quem)));
  const minhasPublicadas = publicadas.filter((r) => ehAutor(r, quem));
  const ctxLinha = { obra, itens, vePrecos, mapaDeItens: lido.mapaDeItens, contexto };

  // Marco 5: o projeto da obra (revisão aprovada com arquivo), as quantidades pela planta e o estudo para o profissional.
  const projeto = projetoDaObra(revisoes);
  const [infoDoProjetoDaObra, estudo] = await Promise.all([
    projeto ? infoDoProjeto(projeto.arquivo) : Promise.resolve(null),
    estadoDoEstudo(ctx, obra, revisoes),
  ]);
  const comPlanta = mostraPlanta(ctx);
  // O "Estimado" é o mesmo do Resumo e da aba Orçamento: o orçamento com a referência do estado (reconferência da
  // etapa B). Só para quem vê preços.
  const doResumo = vePrecos ? await resumoDaObra(obra) : null;
  const doTotal = doResumo ? origemDoTotal(doResumo.referencia, { mesDaLoja: doResumo.mes, seloExemplo: seloDePreco(obra) }) : null;

  // Para decidir: o titular (e o consultor com a permissão) vê as publicadas.
  const paraDecidir = podeAprovar ? secao('Para decidir', html`<div class="pilha-p" data-para-decidir="${publicadas.length}">
    ${publicadas.length ? lista(publicadas.map((r) => linhaDaRevisao(r, ctxLinha))) : html`<p class="mudo">Nenhuma revisão esperando decisão.</p>`}
    ${publicadas.length ? textoMudo('Abra a revisão para ver o que entrou, saiu e mudou, com o impacto, e então aprovar ou recusar.') : ''}
  </div>`, vePrecos ? seloDePreco(obra) || cru('') : cru('')) : '';

  // Profissional: monta revisão só nas próprias disciplinas.
  let doProfissional = '';
  if (podePublicar) {
    doProfissional = secao('Suas revisões', html`<div class="pilha-p" data-do-profissional>
      ${minhas.length
    ? html`<p class="mudo pequeno" data-minhas-disciplinas>Suas disciplinas nesta obra: ${minhas.map(nomeDaDisciplina).join(', ')}.</p>
        <div class="acoes">${botao({ rotulo: 'Montar revisão', acao: 'montar', icone: 'lapis', largo: true })}</div>`
    : nota({ tipo: 'alerta', texto: 'Nenhuma disciplina sua nesta obra. Peça ao titular para escolher as suas no convite.' })}
      ${meusRascunhos.length ? html`<p class="rotulo">Rascunhos</p>${lista(meusRascunhos.map((r) => linhaDaRevisao(r, ctxLinha)))}` : ''}
      ${minhasPublicadas.length ? html`<p class="rotulo">Esperando o titular</p>${lista(minhasPublicadas.map((r) => linhaDaRevisao(r, ctxLinha)))}` : ''}
      ${textoMudo('Enquanto a revisão é rascunho, nada muda no orçamento. Depois de publicar, o titular aprova ou recusa.')}
    </div>`);
  }

  // Histórico por disciplina: as fixas e as de texto livre do pacote.
  const todas = disciplinasDaObra(itens, revisoes, membros);
  const comRevisao = todas.filter((d) => revisoes.some((r) => r.disciplina === d));
  const semRevisao = todas.filter((d) => !comRevisao.includes(d));
  const abertasAqui = abertas(obraId);
  const grupos = comRevisao.map((d) => {
    const daDisciplina = emOrdemDeHistorico(revisoes.filter((r) => r.disciplina === d));
    const numeradas = daDisciplina.filter((r) => r.tipo !== 'ajuste').length;
    const ajustes = daDisciplina.length - numeradas;
    const resumo = [`${numeradas} ${numeradas === 1 ? 'revisão' : 'revisões'}`, ajustes ? `${ajustes} ${ajustes === 1 ? 'ajuste' : 'ajustes'}` : ''].filter(Boolean).join(' · ');
    const pendente = daDisciplina.some((r) => r.situacao === 'publicada');
    return html`<details class="recolhe revisoes-disciplina" data-disciplina="${d}"${abertasAqui.has(d) ? cru(' open') : ''}>
      <summary><span class="revisoes-disciplina-nome">${nomeDaDisciplina(d)}</span><span class="revisoes-disciplina-lado"><span class="mudo pequeno">${resumo}</span>${pendente ? etiqueta('espera decisão', 'alerta') : ''}</span></summary>
      <div class="recolhe-corpo">${lista(daDisciplina.map((r) => linhaDaRevisao(r, ctxLinha)))}</div>
    </details>`;
  });
  const historico = secao('Histórico por disciplina', html`<div class="pilha-p" data-historico>
    ${grupos.length ? grupos : vazio({ icone: 'carimbo', titulo: 'Nenhuma revisão nesta obra ainda', texto: 'Quando um profissional mudar o projeto, a revisão aparece aqui, com o que muda no orçamento.', pequeno: true, acoes: botao({ rotulo: 'Ver os projetos', href: `#obra-${obraId}-projetos`, tipo: 'secundario', icone: 'prancha' }) })}
    ${semRevisao.length ? html`<p class="mudo pequeno" data-sem-revisao>Sem revisão ainda: ${semRevisao.map(nomeDaDisciplina).join(', ')}.</p>` : ''}
  </div>`);

  // O projeto que veio da barra de baixo da tela inicial: entra no rascunho quando a pessoa toca "Montar revisão".
  const daBarra = podePublicar ? verPendente('projeto', obraId) : null;
  ctx.mostrar(html`<div class="pilha revisoes" data-revisoes-da-obra>
    ${daBarra ? avisoDoPendente(daBarra, 'Toque em "Montar revisão" e escolha a disciplina: o arquivo entra no rascunho.') : ''}
    ${cartaoEstimadoConfirmado({
    obra, itens, contexto, vePrecos, publicadas: podeAprovar ? 0 : publicadas.length,
    ...(doResumo ? { orcamento: doResumo.orcamento, selos: doTotal.selo, origem: doTotal.texto } : {}),
  })}
    ${cartaoDoProjetoDaObra({ obra, revisoes, info: infoDoProjetoDaObra })}
    ${paraDecidir}
    ${doProfissional}
    ${comPlanta ? cartaoDasQuantidades({ obraId }) : ''}
    ${cartaoDoEstudo({ obra, estado: estudo })}
    ${historico}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>A R00 de cada disciplina é ${obra.pacote === true ? 'a lista do pacote' : 'a estimativa do app'}, aprovada sozinha.</li>
      <li>O ajuste à mão vale na hora e não ocupa número.</li>
      <li>R01, R02… são do profissional: o orçamento só muda quando o titular aprova, e os itens citados viram "confirmado por" quem assinou.</li>
    </ul>`)}
  </div>`);

  // Guarda quais disciplinas a pessoa abriu, para o redesenho não fechar.
  for (const el of ctx.raiz.querySelectorAll('details[data-disciplina]')) {
    el.addEventListener('toggle', () => {
      if (el.open) abertasAqui.add(el.dataset.disciplina);
      else abertasAqui.delete(el.dataset.disciplina);
    });
  }

  ligarEstudo(ctx, obra, estudo);
  ctx.acoes({
    'abrir-projeto-da-obra': async () => {
      const r = projeto ? revisoes.find((x) => x.id === projeto.revisao) : null;
      if (r) await abrirOuBaixar(r);
    },
    montar: async () => {
      let disciplina = minhas.length === 1 ? minhas[0] : null;
      if (!disciplina) {
        disciplina = await escolher({
          titulo: 'Montar revisão de qual disciplina?',
          opcoes: minhas.map((d) => {
            const rascunho = meusRascunhos.find((r) => r.disciplina === d);
            return { valor: d, rotulo: nomeDaDisciplina(d), sub: rascunho ? `continuar o rascunho ${nomeDaRevisao(rascunho)}` : '', icone: 'lapis' };
          }),
        });
        if (!disciplina) return;
      }
      const r = await montarRascunho({ obra, disciplina });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      if (r.existia) aviso(`Você já tinha o rascunho ${nomeDaRevisao(r.revisao)}: continue nele.`, { tipo: 'info' });
      const doProjeto = pegarPendente('projeto', obraId);
      if (doProjeto) {
        const anexo = await anexarArquivo({ obra, revisaoId: r.revisao.id, arquivo: doProjeto.arquivo });
        aviso(anexo.ok ? 'Projeto anexado ao rascunho.' : anexo.texto, { tipo: anexo.ok ? 'ok' : 'erro' });
      }
      ctx.ir(rotaDaRevisao(obraId, r.revisao.id));
    },
  });
}
