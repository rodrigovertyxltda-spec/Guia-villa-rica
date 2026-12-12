// Presença da equipe: o "cheguei" de quem trabalha e a marcação (e a correção) que titular, consultor e
// construtor fazem para qualquer pessoa, em qualquer dia ainda não pago. Toda correção fica no histórico.
// O dia é sempre o do relógio único (js/tempo.js), no fuso do aparelho: o "cheguei" às 22h de sexta conta na sexta.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { html, botao, campo, lista, nota, secao, aviso, etiqueta, dataHora, vazio, icone } from '../../ui.js';
import { vale } from '../../nucleo/modelo.js';
import { marcarPresenca, idDaPresenca } from '../../nucleo/folha.js';
import { ehDia, formatarDiaCurto, diaDaSemana } from '../../nucleo/datas.js';
import { resumoDoDia } from '../../nucleo/ponto.js';
import { seloDoPonto, sugestaoDoPonto } from './ponto-selo.js';
import {
  lerEquipe, exigir, registroDoHistorico, diaJaPago, quemAge, nomeDoDia, NOME_DA_FRACAO, OBSERVADAS,
  semAcesso, seloSimulado, rotaDaEquipe,
} from './comum.js';

const FRACOES = Object.freeze([
  { valor: '0', rotulo: 'Não veio' },
  { valor: '0.5', rotulo: 'Meio dia' },
  { valor: '1', rotulo: 'Dia inteiro' },
]);

/** "sexta, 12/03". */
export function textoDoDia(dia) {
  return ehDia(dia) ? `${nomeDoDia(diaDaSemana(dia))}, ${formatarDiaCurto(dia)}` : '';
}

/** Presença válida de uma pessoa em um dia, ou null. */
export function presencaDoDia(presencas, pessoaId, dia) {
  return (presencas || []).find((p) => vale(p) && p.pessoa === pessoaId && p.dia === dia) || null;
}

/** Alguém marcou "Não veio" para a pessoa neste dia (a presença tirada de propósito)? */
export function naoVeioNoDia(naoVieram, pessoaId, dia) {
  return (naoVieram || []).some((p) => p.pessoa === pessoaId && p.dia === dia);
}

/** Correções de presença de uma pessoa, do histórico (alvo 'presencas/<pessoa><dia>'). */
export async function correcoesDaPessoa(obraId, pessoaId, limite = 20) {
  const alvo = new RegExp(`^presencas/${pessoaId}\\d{8}$`);
  const historico = await dados.listar('historico', { obra: obraId, onde: (h) => alvo.test(String(h.alvo || '')), ordem: '-quando' });
  return historico.slice(0, limite);
}

/**
 * Marca, troca ou tira a presença de uma pessoa em um dia. fracao: 1 (dia inteiro), 0.5 (meio dia) ou 0 (não veio).
 * A própria pessoa só marca o dia de hoje ("cheguei"); titular, consultor e construtor marcam e corrigem a de
 * qualquer um, em qualquer dia até hoje que ainda não foi pago. Grava a presença e o histórico juntos.
 * @returns {Promise<boolean>} true se gravou
 */
export async function gravarPresenca(ctx, { pessoaId, dia, fracao }) {
  const hoje = tempo.diaLocal();
  if (!ehDia(dia) || dia > hoje) {
    aviso('Escolha um dia até hoje.', { tipo: 'erro' });
    return false;
  }
  const base = await lerEquipe(ctx.obraId);
  const pessoa = base.ativos.find((p) => p.id === pessoaId);
  if (!pessoa) {
    aviso('Essa pessoa não está mais na equipe.', { tipo: 'erro' });
    return false;
  }
  const minha = ctx.atuante && ctx.atuante.membro && ctx.atuante.membro.equipe === pessoaId;
  // Quem marca a de outra pessoa (ou um dia que não é hoje) precisa de "marcar presença de outras pessoas".
  const acao = minha && dia === hoje && !ctx.pode('marcarPresencaOutros') ? 'marcarPresencaPropria' : 'marcarPresencaOutros';
  if (!(await exigir(ctx, acao))) return false;
  if (diaJaPago(pessoaId, dia, base.pagamentos)) {
    aviso('Esse dia já foi pago: a presença não muda mais.', { tipo: 'erro' });
    return false;
  }
  const existente = presencaDoDia(base.presencas, pessoaId, dia);
  const nova = Number(fracao) === 0.5 ? 0.5 : (Number(fracao) === 1 ? 1 : 0);
  const antes = existente ? Number(existente.fracao) === 0.5 ? 0.5 : 1 : 0;
  const jaNaoVeio = !existente && naoVeioNoDia(base.naoVieram, pessoaId, dia);
  if (antes === nova && (nova !== 0 || existente || jaNaoVeio)) return true;
  const quem = quemAge(ctx);
  const id = idDaPresenca(pessoaId, dia);
  const pares = [];
  if (nova === 0 && existente) {
    pares.push({ colecao: 'presencas', doc: { id }, mudar: (atual) => ({ ...atual, removido: true, removidoEm: tempo.agora(), marcadoPor: quem.id }) });
  } else if (nova === 0) {
    // "Não veio" sem presença antes: fica guardado como presença tirada (não conta na folha), para a tela mostrar
    // que alguém marcou (revisão de uso, rodada 2, item 4: nada aceso até a pessoa marcar).
    pares.push({ colecao: 'presencas', doc: { id, obra: ctx.obraId, pessoa: pessoaId, dia, fracao: 0, marcadoPor: quem.id, removido: true, removidoEm: tempo.agora() } });
  } else {
    const doc = marcarPresenca(base.presencas, { obra: ctx.obraId, pessoa: pessoaId, dia, fracao: nova, marcadoPor: quem.id, agora: tempo.agora() });
    pares.push({ colecao: 'presencas', doc: { ...doc, id, removido: false } });
  }
  const nome = pessoa.nome || 'pessoa da equipe';
  let texto;
  if (nova === 0 && !existente) texto = `marcou que ${nome} não veio em ${formatarDiaCurto(dia)}`;
  else if (minha && dia === hoje && !existente) texto = `marcou "cheguei" (${NOME_DA_FRACAO[nova]})`;
  else if (!existente) texto = `marcou ${NOME_DA_FRACAO[nova]} para ${nome} em ${formatarDiaCurto(dia)}`;
  else if (nova === 0) texto = `tirou a presença de ${nome} em ${formatarDiaCurto(dia)} (era ${NOME_DA_FRACAO[antes]})`;
  else texto = `corrigiu a presença de ${nome} em ${formatarDiaCurto(dia)}: de ${NOME_DA_FRACAO[antes]} para ${NOME_DA_FRACAO[nova]}`;
  pares.push(registroDoHistorico(ctx, texto, `presencas/${id}`));
  await dados.gravarVarios(pares);
  return true;
}

/**
 * Três botões de presença de uma pessoa em um dia: "Não veio", "Meio dia", "Dia inteiro".
 * O que está marcado fica com aria-pressed="true". Dia já pago: só a situação, sem botões.
 */
export function controleDePresenca({ pessoa, dia, presenca, pago, pode, naoVeio = false }) {
  // Nada aceso até alguém marcar: sem presença e sem "Não veio" marcado, os três botões ficam apagados.
  const atual = presenca ? (Number(presenca.fracao) === 0.5 ? '0.5' : '1') : (naoVeio ? '0' : '');
  if (pago) {
    return html`<p class="equipe-presenca-fixa">${etiqueta('dia já pago', 'neutro')} <span>${presenca ? NOME_DA_FRACAO[Number(atual)] : 'não veio'}</span></p>`;
  }
  if (!pode) {
    return html`<p class="equipe-presenca-fixa mudo">${presenca ? NOME_DA_FRACAO[Number(atual)] : (naoVeio ? 'não veio' : 'sem presença')}</p>`;
  }
  return html`<div class="equipe-presenca" role="group" aria-label="Presença de ${pessoa.nome || 'pessoa'} em ${formatarDiaCurto(dia)}">
    ${FRACOES.map((f) => html`<button type="button" class="equipe-opcao" data-acao="presenca" data-pessoa="${pessoa.id}" data-dia="${dia}" data-fracao="${f.valor}" aria-pressed="${f.valor === atual ? 'true' : 'false'}">${f.valor === atual ? icone('certo') : ''}<span>${f.rotulo}</span></button>`)}
  </div>`;
}

/** Linha de uma pessoa na lista de presença do dia (com o selo do ponto, quando a pessoa bateu o ponto). */
export function linhaDePresenca(ctx, base, pessoa, dia) {
  const presenca = presencaDoDia(base.presencas, pessoa.id, dia);
  const pago = diaJaPago(pessoa.id, dia, base.pagamentos);
  const pode = ctx.pode('marcarPresencaOutros');
  const naoVeio = !presenca && naoVeioNoDia(base.naoVieram, pessoa.id, dia);
  const marcada = Boolean(presenca) || naoVeio;
  // O ponto do dia (Cheguei/Saí com a localização): só um selo e, com poucas horas, a sugestão de meio dia.
  const ponto = resumoDoDia(base.pontos, pessoa.id, dia);
  return html`<li class="equipe-linha-presenca${marcada ? ' equipe-linha-marcada' : ''}" data-presenca-de="${pessoa.id}">
    <div class="equipe-linha-topo">
      <span class="equipe-nome">${pessoa.nome || 'Sem nome'}</span>
      <span class="mudo pequeno">${pessoa.funcao || ''}</span>
      ${presenca ? seloSimulado(presenca) : ''}
      ${seloDoPonto(ponto)}
    </div>
    ${pode && !pago ? sugestaoDoPonto(ponto, presenca) : ''}
    ${controleDePresenca({ pessoa, dia, presenca, pago, pode, naoVeio })}
  </li>`;
}

/** Quem ainda não tem nada marcado no dia (nem presença, nem "Não veio") e pode ser marcado (dia não pago). */
export function semMarcacaoNoDia(base, pessoas, dia) {
  return pessoas.filter((p) => !presencaDoDia(base.presencas, p.id, dia) && !naoVeioNoDia(base.naoVieram, p.id, dia) && !diaJaPago(p.id, dia, base.pagamentos));
}

/** O botão "Todos vieram (dia inteiro)": marca dia inteiro em quem ainda não tem nada marcado no dia. */
export function botaoTodosVieram(base, pessoas, dia) {
  const faltam = semMarcacaoNoDia(base, pessoas, dia);
  if (faltam.length < 1) return '';
  return html`<div data-todos-vieram="${faltam.length}">${botao({ rotulo: faltam.length === pessoas.length ? 'Todos vieram (dia inteiro)' : `Os outros ${faltam.length} vieram (dia inteiro)`, acao: 'todos-vieram', icone: 'certo', largo: true, dados: { dia } })}</div>`;
}

/** As ações de presença de uma tela: tocar num botão (com o aviso curto) e "Todos vieram". */
export function acoesDePresenca(ctx, pessoasDaTela) {
  return {
    presenca: async (el) => {
      const ok = await gravarPresenca(ctx, { pessoaId: el.dataset.pessoa, dia: el.dataset.dia, fracao: el.dataset.fracao });
      if (!ok) return;
      const linha = el.closest('[data-presenca-de]');
      const nome = linha ? (linha.querySelector('.equipe-nome') || {}).textContent || '' : '';
      const rotulo = (FRACOES.find((f) => f.valor === el.dataset.fracao) || {}).rotulo || '';
      aviso(`${nome ? `${nome.trim()}: ` : ''}${rotulo.toLocaleLowerCase('pt-BR')}`, { tipo: 'ok' });
    },
    'todos-vieram': async (el) => {
      const dia = el.dataset.dia;
      const base = await lerEquipe(ctx.obraId);
      const faltam = semMarcacaoNoDia(base, await pessoasDaTela(base), dia);
      let feitas = 0;
      for (const p of faltam) {
        if (await gravarPresenca(ctx, { pessoaId: p.id, dia, fracao: 1 })) feitas += 1;
        else break;
      }
      if (feitas) aviso(`${feitas} ${feitas === 1 ? 'pessoa marcada' : 'pessoas marcadas'}: dia inteiro.`, { tipo: 'ok' });
    },
  };
}

// ───────────────────────── tela: presença de um dia ─────────────────────────

// Dia escolhido na tela de presença (fica enquanto o app estiver aberto; volta para hoje ao abrir de novo).
const diaEscolhido = new Map();

async function renderPresencas(ctx, obraId) {
  ctx.observar([...OBSERVADAS, 'historico']);
  if (!ctx.pode('marcarPresencaOutros')) {
    return semAcesso(ctx, 'Marcar a presença de outras pessoas é do titular, do consultor e do construtor. A sua, você marca na tela da equipe.');
  }
  const hoje = tempo.diaLocal();
  const escolhido = diaEscolhido.get(obraId);
  const dia = ehDia(escolhido) && escolhido <= hoje ? escolhido : hoje;
  const base = await lerEquipe(obraId);
  const historico = await dados.listar('historico', {
    obra: obraId,
    onde: (h) => /^presencas\//.test(String(h.alvo || '')) && String(h.alvo).endsWith(dia.replace(/-/g, '')),
    ordem: '-quando',
  });
  const marcados = base.ativos.filter((p) => presencaDoDia(base.presencas, p.id, dia) || naoVeioNoDia(base.naoVieram, p.id, dia)).length;

  ctx.mostrar(html`
    <div class="pilha-p" data-mudou="trocar-dia">
      ${campo({ tipo: 'date', nome: 'dia', rotulo: 'Dia', valor: dia, dica: 'Dá para marcar e corrigir qualquer dia até hoje que ainda não foi pago.' })}
    </div>
    <p class="mudo" data-dia-da-presenca="${dia}">${dia === hoje ? 'Hoje' : 'Dia'}: ${textoDoDia(dia)} · ${marcados} ${marcados === 1 ? 'pessoa marcada' : 'pessoas marcadas'}</p>
    ${base.ativos.length ? botaoTodosVieram(base, base.ativos, dia) : ''}
    ${base.ativos.length
    ? html`<ul class="equipe-presencas" data-lista-de-presenca>${base.ativos.map((p) => linhaDePresenca(ctx, base, p, dia))}</ul>`
    : vazio({ icone: 'cracha', titulo: 'Ninguém na equipe ainda', texto: 'Cadastre quem trabalha na obra para marcar quem veio.', pequeno: true, acoes: ctx.pode('cadastrarEquipe') ? botao({ rotulo: 'Cadastrar pessoa', href: `#obra-${ctx.obraId}-equipe-cadastrar`, icone: 'mais' }) : botao({ rotulo: 'Voltar para a equipe', href: `#obra-${ctx.obraId}-equipe`, tipo: 'secundario', icone: 'turma' }) })}
    ${historico.length ? secao('Correções deste dia', html`<div data-correcoes>${lista(historico.map((h) => ({
    titulo: h.acao,
    sub: [h.quemNome, dataHora(h.quando)].filter(Boolean).join(' · '),
    selos: h.simulado ? seloSimulado(h) : undefined,
  })))}</div>`) : ''}
    ${botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(obraId)}`, tipo: 'secundario', largo: true })}`);

  ctx.acoes({
    'trocar-dia': (el, evento) => {
      const entrada = evento && evento.target instanceof HTMLInputElement ? evento.target : el.querySelector('input');
      const valor = entrada ? entrada.value : '';
      if (!ehDia(valor)) return;
      if (valor > tempo.diaLocal()) {
        aviso('Escolha um dia até hoje.', { tipo: 'erro' });
        entrada.value = dia;
        return;
      }
      diaEscolhido.set(obraId, valor);
      ctx.atualizar();
    },
    ...acoesDePresenca(ctx, (b) => b.ativos),
  });
  return undefined;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe-presencas$/, titulo: 'Presença da equipe', simulado: false, exemplo: false, render: renderPresencas },
];
