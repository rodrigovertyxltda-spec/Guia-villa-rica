// Semana fechada: reabre a cópia congelada da planilha daquela semana (como estava no dia do fechamento) e gera o
// relatório em PDF de novo, sem gastar Tijolos do app. Semana fechada não é reaberta: nada aqui grava.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import { entregarArquivo } from '../../compartilhar.js';
import { formatarPeriodo } from '../../nucleo/datas.js';
import { pendenciasSemValores } from '../../nucleo/fechamento.js';
import { SEM_PRECO_DE_REFERENCIA } from '../../nucleo/orcamento.js';
import { SELO_PRECO_DE_EXEMPLO } from '../../nucleo/modelo.js';
import {
  html, cartao, lista, secao, botao, nota, linhaValor, progresso, selo, dinheiro, dataHora,
} from '../../ui.js';
import {
  OBSERVADAS, quemE, rotaDoFechamento, seloSimulado, semAcesso, semanaNaoEncontrada, quantasPendencias,
} from './comum.js';
import { listaDePendencias } from './lista.js';
import { arquivoDoRelatorio } from './relatorio.js';

/** O fechamento de número `semana` da obra, ou null. */
export async function lerSemana(obraId, semana) {
  const n = Number(semana);
  if (!Number.isInteger(n) || n < 1 || String(n) !== String(semana)) return null;
  const achados = (await dados.listar('fechamentos', { obra: obraId })).filter((f) => !f.removido && Number(f.semana) === n);
  return achados[0] || null;
}

/** Gera o relatório de uma semana fechada (para a tela e para a lista de documentos). Confere ver preços. */
export async function relatorioDaSemana(obraId, semana) {
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) throw new Error('obra não encontrada');
  const pode = await permissoes.podeFazer('verPrecos', { obra: obraId });
  if (!pode.ok) throw new Error('o relatório da semana mostra valores: só quem vê preços gera');
  const fechamento = await lerSemana(obraId, semana);
  if (!fechamento) throw new Error('semana não encontrada');
  return arquivoDoRelatorio(fechamento, obra);
}

/**
 * O fechamento que chegou de outro aparelho pela sincronização vem sem a parte da equipe (nome e valor das pessoas
 * não saem do aparelho): no lugar do número, este texto.
 */
const SO_NO_APARELHO = 'no aparelho de quem fechou';

function resumoCongelado(fechamento) {
  const p = fechamento.planilha || {};
  const r = p.resumo || {};
  const g = (fechamento.resumo && fechamento.resumo.gastoDaSemana) || {};
  const exemplo = p.exemplo === true ? selo('exemplo') : '';
  const orcado = (v) => (p.semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(v));
  return cartao({
    titulo: 'Gasto e orçado nesta semana',
    sub: 'Como estava no dia do fechamento',
    selos: exemplo,
    conteudo: html`<div data-copia-da-semana>
      ${linhaValor('Gasto da semana', g.total === null ? SO_NO_APARELHO : dinheiro(g.total || 0))}
      ${linhaValor('Compras', dinheiro(g.compras || 0))}
      ${linhaValor('Pagamentos da equipe e vales', g.pagamentos === null || g.vales === null ? SO_NO_APARELHO : dinheiro((g.pagamentos || 0) + (g.vales || 0)))}
      ${typeof g.ajustes === 'number' && g.ajustes !== 0 ? html`<div data-ajustes-da-semana="${g.ajustes}">${linhaValor('Ajustes de semanas já fechadas', dinheiro(g.ajustes))}</div>` : ''}
      ${linhaValor('Orçamento da obra', orcado(r.orcado), exemplo)}
      ${linhaValor('Total gasto', r.realizado === null ? SO_NO_APARELHO : html`<span data-total-gasto="${Number(r.realizado) || 0}">${dinheiro(r.realizado)}</span>`)}
      ${linhaValor('Saldo (orçado − gasto)', r.saldo === null && !p.semReferencia ? SO_NO_APARELHO : orcado(r.saldo), exemplo)}
      ${progresso({ valor: Number(r.avanco) || 0, rotulo: 'Avanço da obra' })}
    </div>`,
  });
}

function etapasCongeladas(fechamento) {
  const p = fechamento.planilha || {};
  const etapas = (Array.isArray(p.etapas) ? p.etapas : []).filter((e) => (e.itens || []).length || e.realizado || e.realizado === null);
  if (!etapas.length) return '';
  return secao('Por etapa', html`<div data-etapas-da-copia="${etapas.length}">${lista(etapas.map((e) => ({
    titulo: [e.localNome, e.nome].filter(Boolean).join(' · ') || 'Etapa',
    sub: `${Number(e.percentual) || 0}% feito · ${p.semReferencia ? SEM_PRECO_DE_REFERENCIA : `orçado ${dinheiro(e.orcado)}`} · gasto ${e.realizado === null ? SO_NO_APARELHO : dinheiro(e.realizado)}`,
  })))}</div>`, p.exemplo === true ? selo('exemplo') : '', 'degraus');
}

export async function renderSemana(ctx, obraId, semana) {
  ctx.observar(OBSERVADAS);
  const quem = quemE(ctx);
  if (!quem.prepara) {
    ctx.mostrar(semAcesso(obraId));
    return;
  }
  const fechamento = await lerSemana(obraId, semana);
  if (!fechamento) {
    ctx.mostrar(semanaNaoEncontrada(obraId));
    return;
  }
  ctx.titulo(`Semana ${fechamento.semana}`);
  const pendencias = quem.veValores ? (fechamento.pendencias || []) : pendenciasSemValores(fechamento.pendencias || []);
  const fotos = (fechamento.resumo && Array.isArray(fechamento.resumo.fotos)) ? fechamento.resumo.fotos.length : 0;

  ctx.mostrar(html`<div class="pilha fechamento" data-semana-fechada="${fechamento.semana}">
    ${cartao({
    destaque: true,
    titulo: `Semana ${fechamento.semana}`,
    sub: formatarPeriodo({ de: fechamento.de, ate: fechamento.ate }),
    selos: seloSimulado(fechamento),
    conteudo: html`<p>Fechada em ${dataHora(fechamento.fechadoEm)}${fechamento.quemNome ? html` por ${fechamento.quemNome}` : ''}.</p>
      <p class="mudo pequeno">Semana fechada não é reaberta: esta é a cópia guardada naquele dia. O que foi lançado depois está na semana seguinte, com a data real.</p>
      <p class="mudo pequeno">${quantasPendencias(pendencias.length)} · ${fotos === 1 ? '1 foto' : `${fotos} fotos`} de andamento.</p>`,
  })}
    ${quem.veValores ? resumoCongelado(fechamento) : nota({ tipo: 'info', texto: 'A cópia da planilha mostra valores: só quem vê preços abre os números.' })}
    ${quem.veValores ? etapasCongeladas(fechamento) : ''}
    ${secao('Pendências desta semana', html`<p class="mudo pequeno">O que ficou em aberto passou para a semana seguinte.</p>${listaDePendencias(obraId, pendencias, { comLinks: false })}`, undefined, 'bandeira')}
    ${quem.veValores ? cartao({
    titulo: 'Relatório da semana (PDF)',
    sub: 'Gerar de novo não gasta Tijolos do app',
    conteudo: html`<div class="pilha-p" data-arquivo="relatorio">
      <div data-estado-do-arquivo role="status"></div>
      ${botao({ rotulo: 'Gerar o relatório de novo', acao: 'gerar-relatorio', icone: 'documento', tipo: 'secundario', largo: true })}
    </div>`,
  }) : ''}
    ${botao({ rotulo: 'Voltar para o fechamento', href: `#${rotaDoFechamento(obraId)}`, tipo: 'texto', icone: 'voltar', largo: true })}
  </div>`);

  let pronto = null;
  ctx.acoes({
    'gerar-relatorio': async (el) => {
      const caixa = el.closest('[data-arquivo]');
      const estado = caixa.querySelector('[data-estado-do-arquivo]');
      el.disabled = true;
      estado.innerHTML = nota({ tipo: 'info', texto: 'Montando o relatório…' }).toString();
      try {
        pronto = await relatorioDaSemana(obraId, fechamento.semana);
      } catch (erro) {
        console.error('Erro ao montar o relatório da semana:', erro);
        el.disabled = false;
        estado.innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para montar o relatório. Tente de novo.' }).toString();
        return;
      }
      estado.innerHTML = html`<div data-arquivo-pronto="relatorio">${nota({ tipo: 'ok', texto: html`Relatório pronto: ${pronto.nome}${pronto.exemplo ? html` ${selo('exemplo', SELO_PRECO_DE_EXEMPLO)}` : ''}` })}</div>`.toString();
      el.outerHTML = botao({ rotulo: 'Enviar ou salvar o relatório', acao: 'enviar-relatorio', icone: 'compartilhar', largo: true }).toString();
      const enviar = caixa.querySelector('[data-acao=enviar-relatorio]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'enviar-relatorio': async (el) => {
      if (!pronto) return;
      const estado = el.closest('[data-arquivo]').querySelector('[data-estado-do-arquivo]');
      const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: `Relatório da semana ${fechamento.semana}`, avisar: false });
      if (r.como === 'indisponivel') {
        estado.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
      } else if (r.como !== 'desistiu') {
        estado.innerHTML = html`<div data-arquivo-entregue="relatorio">${nota({ tipo: 'ok', texto: r.como === 'baixado' ? 'Relatório salvo.' : 'Relatório enviado.' })}</div>`.toString();
      }
    },
  });
}
