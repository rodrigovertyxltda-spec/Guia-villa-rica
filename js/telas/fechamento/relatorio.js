// Relatório da semana em PDF: gasto da semana, total gasto × orçado, andamento, fotos e pendências.
// É montado só com o que o fechamento guardou (a cópia congelada da planilha e os números do dia): gerar de
// novo depois dá o mesmo relatório, sem gastar Tijolos do app.

import * as dados from '../../dados.js';
import { novoPdf } from '../../pdf.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { formatarPeriodo } from '../../nucleo/datas.js';
import { rotulo, SELO_PRECO_DE_EXEMPLO, SELO_SIMULADO } from '../../nucleo/modelo.js';
import { SEM_PRECO_DE_REFERENCIA } from '../../nucleo/orcamento.js';
import { TIPOS_DE_PENDENCIA, TITULOS_DE_PENDENCIA } from '../../nucleo/fechamento.js';
import { dataHora } from '../../ui.js';

/** Fotos da semana que entram no PDF (as outras aparecem só na conta). */
const FOTOS_NO_PDF = 6;
const LARGURA_DA_FOTO = 86;

const reais = (centavos) => (typeof centavos === 'number' && Number.isFinite(centavos) ? formatarReais(centavos) : '');

/** Nome do arquivo: só a semana e a data (o nome da obra pode ter nome de pessoa). */
export function nomeDoRelatorio(fechamento) {
  return `relatorio-da-semana-${Number(fechamento.semana) || 0}-${fechamento.ate || 'sem-data'}.pdf`;
}

function lerComoEndereco(blob) {
  return new Promise((resolver) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(typeof leitor.result === 'string' ? leitor.result : null);
    leitor.onerror = () => resolver(null);
    leitor.readAsDataURL(blob);
  });
}

/** A foto guardada no aparelho, pronta para o PDF: { endereco, proporcao } ou null. */
async function fotoParaPdf(arquivoId) {
  const blob = await dados.lerArquivo(arquivoId).catch(() => null);
  if (!blob || !/^image\/(jpeg|png)$/.test(blob.type)) return null;
  let proporcao = 0.75;
  try {
    if (typeof createImageBitmap === 'function') {
      const imagem = await createImageBitmap(blob);
      if (imagem.width > 0 && imagem.height > 0) proporcao = Math.min(1.4, Math.max(0.4, imagem.height / imagem.width));
      if (typeof imagem.close === 'function') imagem.close();
    }
  } catch { /* fica a proporção padrão */ }
  const endereco = await lerComoEndereco(blob);
  return endereco ? { endereco, proporcao } : null;
}

/**
 * Monta o PDF de uma semana fechada (ou que está sendo fechada).
 * @param {object} fechamento o documento do fechamento (semana, de, ate, pendencias, planilha, resumo, fechadoEm…)
 * @param {object} obra
 * @param {{simulado?: boolean}} [opcoes] simulado: o fechamento foi feito em "ver como"
 * @returns {Promise<{blob: Blob, nome: string, exemplo: boolean, simulado: boolean, paginas: number}>}
 */
export async function arquivoDoRelatorio(fechamento, obra, opcoes = {}) {
  const p = fechamento.planilha || {};
  const r = fechamento.resumo || {};
  const resumo = p.resumo || {};
  const exemplo = p.exemplo === true;
  const simulado = opcoes.simulado === true || fechamento.simulado === true;
  const semReferencia = p.semReferencia === true;
  const comSelo = exemplo ? ` (${SELO_PRECO_DE_EXEMPLO})` : '';
  const orcado = (centavos) => (semReferencia ? SEM_PRECO_DE_REFERENCIA : reais(centavos));
  const periodo = formatarPeriodo({ de: fechamento.de, ate: fechamento.ate });

  const pdf = await novoPdf({
    titulo: `Relatório da semana ${fechamento.semana}`,
    subtitulo: periodo ? `Semana de ${periodo}` : undefined,
    obra: (obra && obra.nome) || 'Obra',
    exemplo,
    simulado,
  });
  if (exemplo) pdf.selo(SELO_PRECO_DE_EXEMPLO);
  if (simulado) pdf.selo(SELO_SIMULADO);
  pdf.texto(`Semana ${fechamento.semana}, fechada em ${dataHora(fechamento.fechadoEm)}${fechamento.quemNome ? ` por ${fechamento.quemNome}` : ''}. `
    + 'Os números abaixo são os da cópia da planilha guardada neste dia: compra e pagamento lançados depois entram na semana seguinte.', { mudo: true, tamanho: 9 });

  // 1. Gasto da semana
  const g = r.gastoDaSemana || {};
  // Fechamento que chegou de outro aparelho: a parte da equipe não sai do aparelho de quem fechou.
  const daEquipe = (v) => (v === null ? 'no aparelho de quem fechou' : reais(v || 0));
  pdf.titulo('Gasto da semana');
  pdf.linha('Compras', reais(g.compras || 0));
  pdf.linha('Pagamentos da equipe', daEquipe(g.pagamentos));
  pdf.linha('Vales', daEquipe(g.vales));
  pdf.linha('Total da semana', daEquipe(g.total));
  if (typeof g.ajustes === 'number' && g.ajustes !== 0) {
    pdf.linha('Ajustes de semanas já fechadas', reais(g.ajustes));
    pdf.texto('Devolução, vale apagado ou correção registrados depois do fechamento da semana em que o lançamento entrou.', { mudo: true, tamanho: 9 });
  }

  // 2. Total gasto × orçado
  pdf.titulo('Total gasto × orçado');
  pdf.linha(`Orçamento da obra${comSelo}`, orcado(resumo.orcado));
  pdf.linha('Total gasto até a semana', daEquipe(resumo.realizado));
  pdf.linha(`Saldo (orçado - gasto)${comSelo}`, resumo.saldo === null && !semReferencia ? daEquipe(null) : orcado(resumo.saldo));
  if (typeof resumo.percentualConfirmado === 'number') pdf.linha('Parte confirmada do orçamento', `${resumo.percentualConfirmado}%`);
  pdf.texto('Compra e pagamento nunca mudam o orçamento: aparecem como gasto.', { mudo: true, tamanho: 9 });

  // 3. Andamento
  pdf.titulo('Andamento');
  pdf.linha('Avanço da obra', `${Number(resumo.avanco) || 0}%`);
  const etapas = Array.isArray(p.etapas) ? p.etapas : [];
  const andando = etapas.filter((e) => e.situacao === 'em-andamento' || e.situacao === 'concluida');
  const naoIniciadas = etapas.length - andando.length;
  if (andando.length) {
    pdf.tabela(
      [{ titulo: 'Etapa', largura: 4 }, { titulo: 'Situação', largura: 2 }, { titulo: 'Feito', largura: 1, alinhar: 'direita' }],
      andando.map((e) => [[e.localNome, e.nome].filter(Boolean).join(' · '), rotulo('situacaoDaEtapa', e.situacao), `${Number(e.percentual) || 0}%`]),
    );
  } else {
    pdf.texto('Nenhuma etapa começou ainda.');
  }
  if (naoIniciadas > 0) pdf.texto(naoIniciadas === 1 ? '1 etapa ainda não começou.' : `${naoIniciadas} etapas ainda não começaram.`, { mudo: true, tamanho: 9 });

  // 4. Fotos
  const fotos = Array.isArray(r.fotos) ? r.fotos : [];
  pdf.titulo('Fotos da semana');
  if (!fotos.length) {
    pdf.texto('Nenhuma foto de andamento nesta semana.');
  } else {
    pdf.texto(fotos.length === 1 ? '1 foto de andamento nesta semana.' : `${fotos.length} fotos de andamento nesta semana.`);
    for (const foto of fotos.slice(0, FOTOS_NO_PDF)) {
      const pronta = foto.arquivo ? await fotoParaPdf(foto.arquivo) : null;
      pdf.texto([foto.etapa, foto.quando ? dataHora(foto.quando) : ''].filter(Boolean).join(' · ') || 'Foto da obra', { forte: true, tamanho: 9 });
      if (pronta) pdf.imagem(pronta.endereco, { largura: LARGURA_DA_FOTO, altura: LARGURA_DA_FOTO * pronta.proporcao });
      else pdf.texto('(foto que não está neste aparelho)', { mudo: true, tamanho: 9 });
    }
    if (fotos.length > FOTOS_NO_PDF) pdf.texto(`As outras ${fotos.length - FOTOS_NO_PDF} fotos estão no app, em "Fotos".`, { mudo: true, tamanho: 9 });
  }

  // 5. Pendências
  const pendencias = Array.isArray(fechamento.pendencias) ? fechamento.pendencias : [];
  pdf.titulo('Pendências');
  if (!pendencias.length) {
    pdf.texto('Nada ficou pendente nesta semana.');
  } else {
    pdf.texto(`${pendencias.length === 1 ? '1 pendência ficou' : `${pendencias.length} pendências ficaram`} em aberto e passa${pendencias.length === 1 ? '' : 'm'} para a semana seguinte.`, { mudo: true, tamanho: 9 });
    for (const tipo of TIPOS_DE_PENDENCIA) {
      const doTipo = pendencias.filter((x) => x.tipo === tipo);
      if (!doTipo.length) continue;
      pdf.texto(TITULOS_DE_PENDENCIA[tipo], { forte: true });
      for (const x of doTipo) pdf.texto(`- ${x.texto || x.textoSimples || ''}`, { tamanho: 9 });
    }
  }
  const pronto = pdf.finalizar();
  return { blob: pronto.blob, nome: nomeDoRelatorio(fechamento), exemplo: pronto.exemplo, simulado, paginas: pronto.paginas };
}
