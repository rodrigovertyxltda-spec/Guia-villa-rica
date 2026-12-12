// "Fechar a semana": a lista do que falta (abrir não custa nada) e o toque em "Atualizar planilha", que fecha a
// semana. O toque debita os Tijolos do app UMA vez por semana em cada obra (com a chave da semana), grava numa
// transação só o fechamento numerado com a cópia congelada da planilha e o relatório em PDF, e só então mostra
// "Enviar". Depois oferece o backup. Sem saldo, trava só "Atualizar planilha": a lista continua aberta.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import * as sync from '../../servicos/sync.js';
import { entregarArquivo } from '../../compartilhar.js';
import { planilha as montarPlanilha, obraUsaExemplo } from '../../nucleo/orcamento.js';
import { formatarPeriodo } from '../../nucleo/datas.js';
import { rotuloDaEtapa } from '../../nucleo/cronograma.js';
import { porId } from '../../nucleo/modelo.js';
import {
  pendenciasDaSemana, pendenciasSemValores, semanaParaFechar, montarFechamento, resumoDaSemana, momentoDoFechamento,
  TIPOS_DE_PENDENCIA, TITULOS_DE_PENDENCIA,
} from '../../nucleo/fechamento.js';
import {
  html, cartao, lista, secao, botao, nota, linhaValor, selo, aviso, folha, tijolosComIcone, dataHora, dataCurta, comoFunciona, saibaMais,
} from '../../ui.js';
import { ladoComDuvida } from '../duvida.js';
import {
  OBSERVADAS, quemE, lerParaFechamento, agoraNoAparelho, rotaDaPendencia, rotaDaSemana, rotaDoDia, textoDoMomento,
  textoDoDia, textoDaHora, semanasFechadas, seloSimulado, semAcesso, quantasPendencias, nadaPendente, ONDE_RESOLVE,
  resolveAqui,
} from './comum.js';
import { arquivoDoRelatorio } from './relatorio.js';

/** O símbolo de cada tipo de pendência (decorativo): a lista fica fácil de ler de olho. */
const ICONE_DA_PENDENCIA = Object.freeze({
  medicao: 'fotoComMedida', pagamento: 'envelope', 'compra-sem-nota': 'notaFiscal', 'cotacao-sem-resposta': 'balcaoDaLoja',
  revisao: 'carimbo', 'preco-acima': 'alerta', 'etapa-sem-foto': 'camera', 'material-a-comprar': 'sacoDeCimento',
});

/**
 * A lista do que falta, agrupada pelos tipos da seção 5.8, cada linha levando para onde se resolve.
 * @param {string} obraId
 * @param {Array<{tipo: string, texto: string, alvo: string|null}>} pendencias já sem valores para quem não vê preço
 * @param {{comLinks?: boolean, podeAbrir?: (tipo: string) => boolean}} [o] podeAbrir: só leva para a tela de quem
 *   resolve aquele tipo (o construtor não ganha link para a remessa nem para confirmar medição)
 */
export function listaDePendencias(obraId, pendencias, { comLinks = true, podeAbrir = null } = {}) {
  if (!pendencias.length) return nadaPendente();
  const grupos = TIPOS_DE_PENDENCIA.map((tipo) => ({ tipo, itens: pendencias.filter((p) => p.tipo === tipo) })).filter((g) => g.itens.length);
  return html`<div class="pilha fechamento-pendencias" data-pendencias="${pendencias.length}">
    ${grupos.map((g) => html`<section class="fechamento-grupo" data-grupo="${g.tipo}">
      <h3 class="fechamento-grupo-titulo">${TITULOS_DE_PENDENCIA[g.tipo]} <span class="mudo">(${g.itens.length})</span></h3>
      ${lista(g.itens.map((p) => {
    const destino = comLinks && (!podeAbrir || podeAbrir(p.tipo)) ? rotaDaPendencia(obraId, p) : null;
    return {
      titulo: p.texto,
      icone: ICONE_DA_PENDENCIA[p.tipo] || 'folhinha',
      lado: destino ? ONDE_RESOLVE[p.tipo] : undefined,
      href: destino ? `#${destino}` : undefined,
      dados: { pendencia: p.tipo },
    };
  }))}
    </section>`)}
  </div>`;
}

/** Monta o documento do fechamento e o relatório em PDF (nada é gravado aqui). */
async function montarOFechamento(ctx, obra, base, semana) {
  const hoje = tempo.diaLocal();
  const agora = tempo.agora();
  const pendencias = pendenciasDaSemana(base, {
    hoje, agora, contexto: base.contexto, periodo: semana.periodo, desde: semana.desde,
  });
  const vivo = montarPlanilha({
    obra, locais: base.locais, etapas: base.etapas, itens: base.itens, compras: base.compras,
    pagamentos: base.pagamentos, combinados: base.combinados, vales: base.vales,
  }, base.contexto);
  const numeros = resumoDaSemana({ ...base, obra }, semana.periodo, base.contexto, { desde: semana.desde });
  const locais = porId(base.locais);
  const etapas = porId(base.etapas);
  const quem = ctx.atuante || {};
  const doc = {
    ...montarFechamento({
      obra, fechamentos: base.fechamentos, pendencias, planilha: vivo, hoje, agora, novoId: dados.novoId, periodo: semana.periodo,
      diaMarcado: semana.diaMarcado,
    }),
    // Os números do relatório, guardados como estavam (gerar o PDF de novo dá o mesmo relatório).
    resumo: {
      gastoDaSemana: numeros.gastoDaSemana,
      totalGasto: numeros.totalGasto,
      orcado: numeros.orcado,
      saldo: numeros.saldo,
      avanco: numeros.avanco,
      percentualConfirmado: numeros.percentualConfirmado,
      exemplo: numeros.exemplo,
      fotos: numeros.fotos.map((f) => ({
        id: f.id, arquivo: f.arquivo || null, tipo: f.tipo, quando: f.quando || null,
        etapa: etapas.has(f.etapa) ? rotuloDaEtapa(etapas.get(f.etapa), locais) : '',
      })),
    },
    quemNome: quem.nome || (ctx.conta && ctx.conta.nome) || '',
  };
  const arquivo = await arquivoDoRelatorio(doc, obra, { simulado: sessao.emVerComo() });
  const relatorio = await dados.gravarArquivo(arquivo.blob, { nome: arquivo.nome });
  return { doc: { ...doc, relatorio }, arquivo, relatorio };
}

function registroDoHistorico(ctx, doc) {
  const quem = ctx.atuante || {};
  return {
    colecao: 'historico',
    doc: {
      id: dados.novoId(),
      obra: doc.obra,
      quem: (quem.membro && quem.membro.id) || (ctx.conta && ctx.conta.id) || null,
      quemNome: quem.nome || (ctx.conta && ctx.conta.nome) || '',
      papel: ctx.papel || null,
      acao: `fechou a semana ${doc.semana}`,
      alvo: `fechamentos/${doc.id}`,
      quando: doc.fechadoEm,
    },
  };
}

/** Folha que aparece depois de fechar: o relatório já pronto, "Enviar" e a oferta do backup. */
function abrirFolhaDoFechamento(obraId, doc, arquivo) {
  const n = doc.pendencias.length;
  const f = folha({
    titulo: `Semana ${doc.semana} fechada`,
    selos: html`${arquivo.exemplo ? selo('exemplo') : ''}${arquivo.simulado ? selo('simulado') : ''}`,
    conteudo: html`<div class="pilha" data-fechamento-feito="${doc.semana}">
      <p>A cópia da planilha da semana ${doc.semana} (${formatarPeriodo({ de: doc.de, ate: doc.ate })}) foi guardada. Nenhum número mudou.</p>
      ${n ? html`<p class="mudo" data-pendencias-passam="${n}">${quantasPendencias(n)} ${n === 1 ? 'passa' : 'passam'} para a semana seguinte.</p>` : ''}
      <div class="pilha-p" data-arquivo="relatorio">
        <div data-estado-do-arquivo role="status"><div data-arquivo-pronto="relatorio">${nota({ tipo: 'ok', texto: html`Relatório pronto: ${arquivo.nome}${arquivo.exemplo ? html` ${selo('exemplo')}` : ''}` })}</div></div>
        ${botao({ rotulo: 'Enviar o relatório', acao: 'enviar-relatorio', icone: 'compartilhar', largo: true })}
      </div>
      <div class="pilha-p" data-oferta-de-backup>
        ${nota({ tipo: 'info', titulo: 'Faça o backup.', texto: 'O backup guarda a obra inteira (fotos e notas também) num arquivo seu.' })}
        ${botao({ rotulo: 'Fazer o backup agora', href: '#config', tipo: 'secundario', icone: 'baixar', largo: true, dados: { backup: 'config' } })}
      </div>
      ${botao({ rotulo: `Ver a semana ${doc.semana}`, href: `#${rotaDaSemana(obraId, doc.semana)}`, tipo: 'texto', icone: 'calendario', largo: true })}
    </div>`,
    acoes: {
      'enviar-relatorio': async (el) => {
        const estado = el.closest('[data-arquivo]').querySelector('[data-estado-do-arquivo]');
        const r = await entregarArquivo({ blob: arquivo.blob, nome: arquivo.nome, titulo: `Relatório da semana ${doc.semana}`, avisar: false });
        if (r.como === 'indisponivel') {
          estado.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
        } else if (r.como !== 'desistiu') {
          estado.innerHTML = html`<div data-arquivo-entregue="relatorio">${nota({ tipo: 'ok', texto: r.como === 'baixado' ? 'Relatório salvo.' : 'Relatório enviado.' })}</div>`.toString();
        }
      },
    },
  });
  const enviar = f.raiz.querySelector('[data-acao=enviar-relatorio]');
  if (enviar) enviar.focus({ preventScroll: true });
  return f;
}

/** Fecha a semana pelo toque em "Atualizar planilha". */
async function atualizarPlanilha(ctx, obraId, el) {
  const caixa = el.closest('[data-atualizar-planilha]');
  const estado = caixa ? caixa.querySelector('[data-estado-do-fechamento]') : null;
  const mostrar = (trecho) => { if (estado) estado.innerHTML = trecho ? trecho.toString() : ''; };
  // A porta, na hora do toque: papel, obra fechada e Tijolos do app (sem saldo, a folha de trava abre).
  const d = await permissoes.podeFazer('fecharSemana', { obra: obraId });
  if (!d.ok && d.motivo !== 'tijolos' && d.motivo !== 'primeira-compra') {
    aviso(d.texto || 'Você não pode fechar a semana desta obra.', { tipo: 'erro' });
    return;
  }
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return;
  const base = await lerParaFechamento(obra);
  const semana = semanaParaFechar(obra, base.fechamentos, agoraNoAparelho(), base);
  const motivo = `Fechar a semana ${semana.semana}`;
  if (semana.jaFechada) {
    aviso('Esta semana já foi fechada. A próxima fecha no dia marcado.', { tipo: 'info' });
    ctx.atualizar();
    return;
  }
  if (semana.antesDaObra) {
    aviso(`A primeira semana desta obra fecha em ${textoDoDia(semana.proximoDia)}.`, { tipo: 'info' });
    ctx.atualizar();
    return;
  }
  if (!d.ok) {
    // Sem Tijolos do app: a ação não acontece e a folha de trava abre (nada é montado nem gravado).
    await permissoes.fazerComCusto('fecharSemana', { obra: obraId, motivo, alvo: semana.alvo });
    return;
  }
  el.disabled = true;
  mostrar(nota({ tipo: 'info', texto: 'Montando a cópia da planilha e o relatório…' }));
  let pronto;
  try {
    pronto = await montarOFechamento(ctx, obra, base, semana);
  } catch (erro) {
    console.error('Erro ao montar o fechamento:', erro);
    el.disabled = false;
    mostrar(nota({ tipo: 'perigo', texto: 'Não deu para montar o relatório. Nada foi gravado e nenhum Tijolo do app foi usado.' }));
    return;
  }
  const junto = [{ colecao: 'fechamentos', doc: pronto.doc }, registroDoHistorico(ctx, pronto.doc)];
  // Quem não é o titular confirma o uso dos Tijolos do app dele numa folha: a cópia já está montada.
  if (d.confirmar) mostrar('');
  let r;
  try {
    r = await permissoes.fazerComCusto('fecharSemana', { obra: obraId, motivo, alvo: semana.alvo }, null, { junto });
  } catch (erro) {
    await dados.apagarArquivo(pronto.relatorio).catch(() => {});
    el.disabled = false;
    mostrar('');
    throw erro;
  }
  if (r.ok && r.repetido) {
    // A semana já foi paga (toque em outra aba). Se a cópia dela não está aqui, grava agora, sem gastar de novo.
    const agora = semanaParaFechar(obra, (await dados.listar('fechamentos', { obra: obraId })).filter((x) => !x.removido), agoraNoAparelho(), base);
    if (agora.jaFechada) {
      await dados.apagarArquivo(pronto.relatorio).catch(() => {});
      mostrar('');
      aviso('Esta semana já foi fechada.', { tipo: 'info' });
      ctx.atualizar();
      return;
    }
    await dados.gravarVarios(junto);
  } else if (!r.ok) {
    // "Agora não", falta de Tijolos do app (a folha já abriu) ou outra recusa: nada foi gravado.
    await dados.apagarArquivo(pronto.relatorio).catch(() => {});
    el.disabled = false;
    mostrar('');
    return;
  }
  mostrar('');
  abrirFolhaDoFechamento(obraId, pronto.doc, pronto.arquivo);
}

function cartaoDaSemana(ctx, obra, semana, quem) {
  const { ultimo } = semana;
  const quando = textoDoMomento(obra);
  let texto;
  if (obra.situacao === 'fechada') {
    // Obra no arquivo: não há semana aberta nem aviso; só as semanas fechadas, para consulta.
    return cartao({
      titulo: 'Obra no arquivo',
      conteudo: html`<p data-situacao-da-semana="arquivo">A obra está no arquivo: as semanas fechadas continuam abertas para consulta. Nenhuma semana nova é fechada.</p>`,
    });
  }
  if (semana.antesDaObra) {
    texto = `A obra começou depois da última ${textoDoDia(semana.diaMarcado)}. A primeira semana fecha em ${textoDoDia(semana.proximoDia)}, às ${textoDaHora(momentoDoFechamento(obra).hora)}.`;
  } else if (semana.jaFechada) {
    texto = `A semana ${ultimo.semana} foi fechada em ${dataHora(ultimo.fechadoEm)}. A próxima fecha em ${textoDoDia(semana.proximoDia)}, às ${textoDaHora(momentoDoFechamento(obra).hora)}.`;
  } else if (semana.diaMarcado === tempo.diaLocal()) {
    texto = 'Hoje é dia de fechar a semana.';
  } else {
    texto = `A semana de ${textoDoDia(semana.diaMarcado)} ainda não foi fechada.`;
  }
  const titulo = semana.jaFechada ? `Semana ${semana.semana}, aberta` : `Semana ${semana.semana}`;
  let situacao = 'aberta';
  if (semana.jaFechada) situacao = 'fechada';
  else if (semana.antesDaObra) situacao = 'antes-da-obra';
  return cartao({
    destaque: !semana.jaFechada && !semana.antesDaObra,
    titulo,
    sub: semana.jaFechada ? `Começou com o fechamento de ${dataCurta(ultimo.fechadoEm)}` : `De ${formatarPeriodo(semana.periodo)}`,
    selos: ctx.verComo ? selo('simulado') : '',
    conteudo: html`<p data-situacao-da-semana="${situacao}">${texto}</p>
      <p class="mudo pequeno">Fechamento: ${quando}.${quem.titular ? '' : ' O titular escolhe o dia e a hora.'}</p>`,
  });
}

function cartaoDeAtualizar(ctx, obra, semana, quem) {
  if (!quem.fecha || obra.situacao === 'fechada') return '';
  if (semana.antesDaObra) {
    return html`<div data-atualizar-planilha="antes-da-obra">${cartao({
      titulo: 'Atualizar planilha',
      conteudo: html`<p>A primeira semana desta obra fecha em ${textoDoDia(semana.proximoDia)}. Até lá, a lista acima continua aberta e nada é cobrado.</p>`,
    })}</div>`;
  }
  if (semana.jaFechada) {
    return html`<div data-atualizar-planilha="fechada">${cartao({
      titulo: 'Atualizar planilha',
      conteudo: html`<p>Esta semana já foi fechada: a cópia da planilha e o relatório estão na semana ${semana.ultimo.semana}. O que ficou em aberto está na lista abaixo, para a semana seguinte.</p>`,
      rodape: botao({ rotulo: `Ver a semana ${semana.ultimo.semana}`, href: `#${rotaDaSemana(obra.id, semana.ultimo.semana)}`, tipo: 'secundario', icone: 'calendario', largo: true }),
    })}</div>`;
  }
  const d = ctx.permissao('fecharSemana');
  const custo = Number(d.custo) || 0;
  const doTitular = quem.convidado ? ' do titular' : '';
  let preco;
  if (d.ok && custo > 0) preco = tijolosComIcone(custo, `Usa ${custo === 1 ? '1 Tijolo' : `${custo} Tijolos`} do app${doTitular}, uma vez nesta semana`);
  else if (d.ok) preco = tijolosComIcone(0, 'Sem custo no plano');
  else preco = tijolosComIcone(custo, `Usa ${custo} Tijolos do app${doTitular}`);
  const falta = !d.ok && (d.motivo === 'tijolos' || d.motivo === 'primeira-compra');
  return html`<div data-atualizar-planilha="aberta" data-trava="${falta ? d.motivo : ''}">${cartao({
    titulo: 'Atualizar planilha',
    sub: 'Fecha a semana',
    icone: 'tabela',
    conteudo: html`<p>Copia a planilha da semana ${semana.semana} e gera o PDF.</p>
      ${comoFunciona(html`<ul class="como-funciona-lista">
        <li>A cópia da planilha fica numerada. Nenhum número muda.</li>
        <li>Dá para fechar com pendência: o que ficar em aberto passa para a semana seguinte.</li>
        <li>Semana fechada não é reaberta; o que for lançado depois entra na semana seguinte, com a data real.</li>
      </ul>`)}
      <p class="fechamento-preco">${preco}</p>
      ${falta ? nota({ tipo: 'alerta', texto: quem.convidado ? 'Aguardando o titular: os Tijolos do app dele não bastam para atualizar a planilha. A lista continua aberta.' : `${d.texto} A lista, a remessa e o "pago" continuam abertos.` }) : ''}
      <div data-estado-do-fechamento role="status"></div>`,
    rodape: botao({ rotulo: 'Atualizar planilha', acao: 'atualizar-planilha', icone: 'recarregar', largo: true }),
  })}</div>`;
}

function secaoDasSemanas(obraId, fechamentos) {
  const fechadas = semanasFechadas(fechamentos);
  if (!fechadas.length) {
    return secao('Semanas fechadas', html`<p class="mudo" data-semanas-fechadas="0">Nenhuma semana fechada ainda.</p>`, undefined, 'folhinha');
  }
  return secao('Semanas fechadas', html`<div data-semanas-fechadas="${fechadas.length}">${lista(fechadas.map((f) => ({
    titulo: `Semana ${f.semana}`,
    sub: `${formatarPeriodo({ de: f.de, ate: f.ate })} · fechada em ${dataHora(f.fechadoEm)}`,
    lado: quantasPendencias((f.pendencias || []).length),
    selos: seloSimulado(f),
    icone: 'calendario',
    href: `#${rotaDaSemana(obraId, f.semana)}`,
    dados: { semana: f.semana },
  })))}</div>`, undefined, 'folhinha');
}

export async function renderFechamento(ctx, obraId) {
  ctx.observar(OBSERVADAS);
  const quem = quemE(ctx);
  if (!quem.prepara) {
    ctx.mostrar(semAcesso(obraId));
    return;
  }
  const { obra } = ctx;
  const base = await lerParaFechamento(obra);
  const semana = semanaParaFechar(obra, base.fechamentos, agoraNoAparelho(), base);
  const arquivada = obra.situacao === 'fechada';
  const completas = arquivada ? [] : pendenciasDaSemana(base, {
    hoje: tempo.diaLocal(), agora: tempo.agora(), contexto: base.contexto, periodo: semana.periodo, desde: semana.desde,
  });
  // Quem não vê preço recebe a lista sem reais e sem loja (o texto simples).
  const pendencias = quem.veValores ? completas : pendenciasSemValores(completas);
  const guardado = await sync.estado().catch(() => null);
  const exemplo = quem.veValores && obraUsaExemplo(obra) && completas.some((p) => / \(preço de exemplo\)$/.test(p.texto));

  ctx.mostrar(html`<div class="pilha fechamento" data-fechamento="${obraId}">
    ${cartaoDaSemana(ctx, obra, semana, quem)}
    ${arquivada ? '' : secao(semana.jaFechada ? 'Para a semana seguinte' : 'O que falta', html`
      <p class="mudo pequeno">Toque na linha para resolver. Ver não custa nada.${quem.veValores ? '' : ' Valores e lojas: só para quem vê preços.'}</p>
      ${listaDePendencias(obraId, pendencias, { podeAbrir: (tipo) => resolveAqui(ctx, tipo) })}`, ladoComDuvida(exemplo ? selo('exemplo') : '', 'fechamento', { rotulo: 'fechar a semana' }))}
    ${cartaoDeAtualizar(ctx, obra, semana, quem)}
    ${secaoDasSemanas(obraId, base.fechamentos)}
    ${arquivada ? '' : secao('Dia do fechamento', html`<div class="pilha-p" data-dia-do-fechamento>
      ${linhaValor('Aviso', textoDoMomento(obra))}
      ${saibaMais(html`<p>O aviso aparece dentro do app, no dia e na hora marcados, e volta nos dias seguintes até alguém fechar.</p>`, 'Como é o aviso')}
      ${quem.titular ? botao({ rotulo: 'Mudar o dia e a hora', href: `#${rotaDoDia(obraId)}`, tipo: 'texto', icone: 'despertador', largo: true }) : ''}
    </div>`, undefined, 'despertador')}
    ${guardado && guardado.texto ? html`<p class="mudo pequeno" data-guardado>${guardado.texto}</p>` : ''}
  </div>`);

  ctx.acoes({
    'atualizar-planilha': (el) => atualizarPlanilha(ctx, obraId, el),
  });
}
