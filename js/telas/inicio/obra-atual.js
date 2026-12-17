// A "obra atual" da tela inicial (decisão do dono, 06/12/2026): a última obra aberta, guardada por conta neste aparelho
// (js/app.js, obraAtualGuardada). Sem nenhuma aberta ainda, a primeira na ordem de hoje.
// Aqui também: a folha "Trocar de obra" (com a busca quando passa de OBRAS_PARA_TER_BUSCA e "Nova obra" no fim) e a
// linha "Obra: <nome> · Trocar" das telas de destino da barra de baixo (o pedido e a nota nunca vão sem o nome).

import * as sessao from '../../sessao.js';
import { obraAtualGuardada, guardarObraAtual } from '../../app.js';
import { ROTULOS } from '../../nucleo/modelo.js';
import { RESUMO_DOS_TIPOS } from '../../nucleo/estimador.js';
import { emEstimativa } from '../../nucleo/fase.js';
import { html, botao, lista, folha, selo, etiqueta, dataCurta } from '../../ui.js';

/** A partir de quantas obras a busca pelo nome aparece (na lista de obras e na folha "Trocar"). */
export const OBRAS_PARA_TER_BUSCA = 7;

const NOME_DO_TIPO = Object.freeze({ ...Object.fromEntries(RESUMO_DOS_TIPOS.map((t) => [t.tipo, t.nome])), livre: 'Obra montada por serviços' });

/**
 * A linha pequena embaixo do nome da obra no cartão da tela inicial: o tipo e o tamanho ("Casa térrea · 80 m²").
 * Quando o nome já diz os dois ("Casa térrea de 80 m²"), a linha diz a cidade ou o padrão, para não repetir.
 * @returns {string} '' quando não há o que dizer
 */
export function tipoETamanho(obra) {
  if (!obra) return '';
  const tipo = NOME_DO_TIPO[obra.tipo] || '';
  const area = Number(obra.area) > 0 ? `${String(Number(Number(obra.area).toFixed(2))).replace('.', ',')} m²` : '';
  const nome = simples(obra.nome);
  const repete = (!tipo || nome.includes(simples(tipo))) && (!area || nome.includes(simples(area).replace(/\s?m²$/, '')));
  if (!repete) return [tipo, area].filter(Boolean).join(' · ');
  const lugar = [obra.cidade, obra.uf].filter(Boolean).join('/');
  const padrao = obra.padrao && ROTULOS.padrao && ROTULOS.padrao[obra.padrao] ? `Padrão ${String(ROTULOS.padrao[obra.padrao]).toLowerCase()}` : '';
  return lugar || padrao;
}

/** Texto sem acento e em minúsculas, para a busca achar "galpao" em "Galpão". */
export function simples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** As obras criadas pela pessoa vêm primeiro (a mais nova em cima); depois as do pacote, na ordem do pacote. */
export function emOrdem(obras) {
  const criadas = obras.filter((o) => !o.pacote);
  const doPacote = obras.filter((o) => o.pacote).sort((a, b) => (Number(a.ordem) || 0) - (Number(b.ordem) || 0));
  return [...criadas, ...doPacote];
}

/** O tamanho da obra para a linha pequena: "80 m²" ('' sem área). O espaço não quebra a linha (o número fica com a unidade). */
function areaDaObra(obra) {
  return Number(obra.area) > 0 ? `${String(Number(Number(obra.area).toFixed(2))).replace('.', ',')}\u00a0m²` : '';
}

/**
 * A linha pequena da estimativa (estimativa primeiro, js/nucleo/fase.js): o tipo, o tamanho e o dia em que foi feita
 * ("Casa térrea · 80 m² · feita em 17/12"). Para o prestador, que faz uma por cliente, é o que separa uma da outra.
 * Quando o nome da estimativa já é o nome do tipo (ficou sem nome próprio), o tipo não se repete: "80 m² · feita em 17/12".
 * "feita em 17/12" não quebra no meio (espaços que não quebram): em tela estreita, desce inteiro para a linha de baixo.
 */
export function subDaEstimativa(obra) {
  const feita = obra.criadoEm ? dataCurta(obra.criadoEm) : '';
  const tipo = NOME_DO_TIPO[obra.tipo] || '';
  const repete = tipo && simples(obra.nome || '') === simples(tipo);
  return [repete ? '' : tipo, areaDaObra(obra), feita && feita !== '—' ? `feita\u00a0em\u00a0${feita}` : ''].filter(Boolean).join(' · ');
}

/**
 * A linha pequena da obra que nasceu estimativa e já foi iniciada (tem `iniciadaEm`): o tipo, o tamanho e o dia em que
 * a obra começou a ser acompanhada ("80 m² · obra iniciada em 17/12"). Ao lado de uma estimativa, cada linha diz o que
 * é. O tipo não se repete quando o nome já é o tipo. '' para a obra sem a marca (as de antes não mudam).
 */
export function subDaObraIniciada(obra) {
  if (!obra || !obra.iniciadaEm) return '';
  const dia = dataCurta(obra.iniciadaEm);
  const tipo = NOME_DO_TIPO[obra.tipo] || '';
  const repete = tipo && simples(obra.nome || '') === simples(tipo);
  return [repete ? '' : tipo, areaDaObra(obra), dia && dia !== '—' ? `obra\u00a0iniciada\u00a0em\u00a0${dia}` : ''].filter(Boolean).join(' · ');
}

/**
 * Linha de uma obra na lista (a da tela "Obras" e a da folha "Trocar"). A obra que ainda é só estimativa leva a
 * etiqueta "estimativa" (menos com `o.semEtiquetaDaFase`, no bloco "Estimativas", que já diz) e a linha da estimativa.
 */
export function linhaDaObra(obra, papel, o = {}) {
  const lugar = [obra.cidade, obra.uf].filter(Boolean).join('/');
  const estimativa = emEstimativa(obra);
  // Obra do pacote de conteúdo: é obra de verdade (sem selo de exemplo) e traz a própria descrição.
  let sub;
  if (obra.pacote && obra.descricao) sub = obra.descricao;
  else if (estimativa) sub = subDaEstimativa(obra);
  else if (obra.iniciadaEm && obra.situacao !== 'fechada') sub = [subDaObraIniciada(obra), papel ? (ROTULOS.papel?.[papel] || papel) : ''].filter(Boolean).join(' · ');
  else sub = [NOME_DO_TIPO[obra.tipo] || '', lugar, papel ? (ROTULOS.papel?.[papel] || papel) : ''].filter(Boolean).join(' · ');
  const base = {
    titulo: obra.nome || (estimativa ? 'Estimativa sem nome' : 'Obra sem nome'),
    sub,
    selos: [
      obra.exemplo ? selo('exemplo', 'obra de exemplo') : '',
      obra.situacao === 'fechada' ? etiqueta('fechada') : '',
      estimativa && !o.semEtiquetaDaFase ? etiqueta('estimativa') : '',
      o.atual ? etiqueta('atual', 'ok') : '',
    ].filter(Boolean),
    icone: estimativa ? 'calculadora' : 'obra',
    // A busca é pelo nome (e pelo código da obra, quando ela tem um).
    dados: { obra: obra.id, busca: simples([obra.nome, obra.codigo].filter(Boolean).join(' ')) },
  };
  return o.acao ? { ...base, acao: o.acao } : { ...base, href: `#obra-${obra.id}` };
}

/**
 * As obras da conta, na ordem de hoje: as minhas abertas, as em que trabalho e as minhas fechadas (o arquivo).
 * @returns {Promise<{todas: {obra: object, papel: string|null}[], minhas: object[], trabalho: {obra: object, papel: string}[]}>}
 */
export async function obrasEmOrdem() {
  const { minhas, trabalho } = await sessao.obrasDaConta();
  const ativas = emOrdem(minhas.filter((o) => o.situacao !== 'fechada')).map((obra) => ({ obra, papel: null }));
  const fechadas = emOrdem(minhas.filter((o) => o.situacao === 'fechada')).map((obra) => ({ obra, papel: null }));
  return { todas: [...ativas, ...trabalho.map((t) => ({ obra: t.obra, papel: t.papel })), ...fechadas], minhas, trabalho };
}

/**
 * A obra atual entre as obras: a guardada (se ainda existe e está aberta) ou a primeira aberta na ordem de hoje. Fechada
 * (no arquivo), a guardada só fica atual quando não há nenhuma aberta.
 */
export function escolherAtual(todas, guardada) {
  const aberta = (t) => t.obra.situacao !== 'fechada';
  const daGuardada = todas.find((t) => t.obra.id === guardada) || null;
  if (daGuardada && aberta(daGuardada)) return daGuardada;
  return todas.find(aberta) || daGuardada || todas[0] || null;
}

/** A obra atual da conta que entrou ({obra, papel} ou null) e a lista de onde ela saiu. */
export async function obraAtual() {
  const lidas = await obrasEmOrdem();
  return { atual: escolherAtual(lidas.todas, obraAtualGuardada(sessao.contaAtivaId())), ...lidas };
}

/** Faz da obra a obra atual da conta que entrou. */
export function trocarObraAtual(obraId) {
  guardarObraAtual(sessao.contaAtivaId(), obraId);
}

function aplicarBusca(raiz, texto) {
  const palavras = simples(texto).split(/\s+/).filter(Boolean);
  let visiveis = 0;
  for (const linha of raiz.querySelectorAll('[data-busca]')) {
    const combina = palavras.every((p) => linha.dataset.busca.includes(p));
    const item = linha.closest('li') || linha;
    item.hidden = !combina;
    if (combina) visiveis += 1;
  }
  const nada = raiz.querySelector('[data-busca-vazia]');
  if (nada) nada.hidden = visiveis > 0 || !palavras.length;
}

/**
 * Folha "Trocar de obra": a lista das obras (busca pelo nome quando passa de OBRAS_PARA_TER_BUSCA) e "Nova obra" no fim.
 * Escolher uma obra a faz obra atual.
 * @param {{titulo?: string, todas: {obra: object, papel: string|null}[], atualId?: string|null, novaObra?: boolean,
 *   texto?: string, rotuloDaNova?: string}} o rotuloDaNova: o nome do botão do fim (estimativa primeiro: "Nova
 *   estimativa" ou "Novo orçamento"); sem ele, "Nova obra"
 * @returns {Promise<string|null>} o id da obra escolhida, 'nova-obra' ou null
 */
export function escolherObra(o) {
  const todas = o.todas || [];
  const comBusca = todas.length >= OBRAS_PARA_TER_BUSCA;
  const f = folha({
    titulo: o.titulo || 'Trocar de obra',
    conteudo: html`<div class="pilha-p" data-folha-de-obras="${todas.length}">
      ${o.texto ? html`<p class="folha-texto">${o.texto}</p>` : ''}
      ${comBusca ? html`<div class="campo">
        <label class="campo-rotulo" for="busca-na-folha">Buscar obra pelo nome</label>
        <input class="entrada" id="busca-na-folha" name="busca" type="search" autocomplete="off" enterkeyhint="search" placeholder="Digite parte do nome">
      </div><p class="mudo" data-busca-vazia hidden>Nenhuma obra com esse nome.</p>` : ''}
      ${todas.length ? lista(todas.map((t) => linhaDaObra(t.obra, t.papel, { acao: 'escolher-obra', atual: t.obra.id === o.atualId }))) : html`<p class="mudo">Nenhuma obra ainda.</p>`}
      ${o.novaObra === false ? '' : html`<div class="acoes">${botao({ rotulo: o.rotuloDaNova || 'Nova obra', acao: 'nova-obra', icone: 'mais', tipo: 'secundario', largo: true })}</div>`}
    </div>`,
    acoes: {
      'escolher-obra': (el) => {
        const id = el.dataset.obra;
        if (!id) return;
        trocarObraAtual(id);
        f.fechar(id);
      },
      'nova-obra': () => f.fechar('nova-obra'),
    },
  });
  if (comBusca) {
    const entrada = f.caixa.querySelector('#busca-na-folha');
    entrada.addEventListener('input', () => aplicarBusca(f.raiz, entrada.value));
  }
  return f.fechada;
}

/**
 * Linha "Obra: <nome>" com "Trocar", para as telas onde o pedido e a nota vão (o nome sempre à vista).
 * "Trocar" aparece quando a conta tem mais de uma obra aberta.
 * @param {object} ctx contexto da tela
 * @param {number} quantas quantas obras abertas a conta tem
 */
export function linhaDaObraDoDestino(ctx, quantas) {
  return html`<div class="obra-do-destino" data-obra-do-destino="${ctx.obraId}">
    <p class="obra-do-destino-nome"><span class="mudo">Obra:</span> <strong>${ctx.obra ? ctx.obra.nome || 'Obra sem nome' : ''}</strong></p>
    ${quantas > 1 ? botao({ rotulo: 'Trocar', acao: 'trocar-obra-do-destino', tipo: 'texto' }) : ''}
  </div>`;
}

/**
 * A linha do destino com a ação "Trocar" ligada: escolhe outra obra (que vira a obra atual), chama `aoTrocar` (para
 * levar junto o que veio da barra) e abre a mesma tela na outra obra.
 * @param {object} ctx
 * @param {string} sufixo o fim da rota: 'pedir', 'comprei'…
 * @param {(de: string, para: string) => Promise<void>|void} [aoTrocar]
 * @returns {Promise<{linha: import('../../ui.js').Trecho, acoes: object}>}
 */
export async function obraDoDestino(ctx, sufixo, aoTrocar) {
  const { todas } = await obrasEmOrdem();
  const abertas = todas.filter((t) => t.obra.situacao !== 'fechada');
  return {
    linha: linhaDaObraDoDestino(ctx, abertas.length),
    acoes: {
      'trocar-obra-do-destino': async () => {
        const id = await escolherObra({ todas: abertas, atualId: ctx.obraId, novaObra: false, texto: 'O que veio da barra vai junto para a obra escolhida.' });
        if (!id || id === ctx.obraId || id === 'nova-obra') return;
        if (typeof aoTrocar === 'function') await aoTrocar(ctx.obraId, id);
        ctx.ir(`obra-${id}-${sufixo}`);
      },
    },
  };
}
