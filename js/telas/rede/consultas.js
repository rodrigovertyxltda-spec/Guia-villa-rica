// Consulta online, o lado do cliente (Marco 6): a folha de confirmação (agora ou marcada), os horários livres da
// agenda, "Minhas consultas" e o lembrete do dia para o "Para hoje" da primeira tela.
// Os Tijolos do app ficam RESERVADOS pela porta única (permissoes.reservarComCusto), na mesma transação da consulta:
// sem Tijolos do app comprados ou do plano, abre a folha de trava e nada é gravado. Toque duplo, outra aba ou dois
// clientes no mesmo horário não reservam duas vezes (o alvo e a vaga são conferidos na transação).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import {
  novaConsulta, transicao, horariosLivres, diaDoMomento, horaDoMomento, textoDeMinutos, minutosEntre,
  SITUACOES_FINAIS, SITUACOES_QUE_SEGURAM, NOMES_DAS_SITUACOES,
} from '../../nucleo/consultas.js';
import { situacaoDaReserva, TEXTO_DA_RESERVA_SO_PAGOS } from '../../nucleo/tijolos.js';
import { NOMES_DOS_DIAS, diaDaSemana, formatarDiaCurto } from '../../nucleo/datas.js';
import {
  html, botao, nota, selo, vazio, aviso, folha, lista, secao, cartao, linhaValor, tijolosComIcone, voltarDepoisDaCompra,
} from '../../ui.js';
import { conferirConsultas } from '../consulta-online.js';
import {
  COLECOES, ROTA_DA_BUSCA, ROTA_DAS_CONSULTAS, ROTA_DO_EXTRATO, garantirEstilo, lerBase, lerCadastro, publico,
  rotaDaSala, rotaDoPerfil, rotaDoOrcamento, reaisCurtos, numeroDeTijolos, quando, agora, linhaDeSimulacao,
} from './comum.js';

// ───────────────────────── textos fixos da folha ─────────────────────────

export const TEXTOS = Object.freeze({
  reservados: 'Os Tijolos ficam reservados até a consulta. Se o profissional não vier, voltam para você.',
  soPagos: 'Só Tijolos comprados ou do plano pagam consulta.',
  gratisNaoPagam: 'Os grátis do mês não pagam consulta.',
});

/** O botão da folha quando os Tijolos do app pagos não bastam: leva à loja e, depois da compra, volta à folha. */
export function textoDoFalta(falta) {
  return `Faltam ${numeroDeTijolos(falta)}: comprar Tijolos do app`;
}

// A folha da consulta que a pessoa deixou para comprar o que faltava: o comprovante da loja volta para a rota dela, e
// a rota abre a folha de novo (uma vez). Sair da loja para outra tela esquece.
let depoisDaCompra = null;

/**
 * O pedido de consulta que estava na folha quando a pessoa foi comprar, se a rota for a mesma (e esquece).
 * @param {string} rota sem "#"
 * @param {string} cadastroId
 * @returns {{tipo: 'agora'|'marcada', inicio?: string}|null}
 */
export function pedidoDepoisDaCompra(rota, cadastroId) {
  const p = depoisDaCompra;
  if (!p || p.rota !== rota || p.cadastro !== cadastroId) return null;
  depoisDaCompra = null;
  return p.pedido;
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('hashchange', () => {
    const rota = location.hash.replace(/^#/, '');
    if (depoisDaCompra && rota !== depoisDaCompra.rota && !/^tijolos(?:-|$)/.test(rota)) depoisDaCompra = null;
  });
}

/** O que a folha diz da consulta "agora" (sempre menos de 2 h antes): a regra é outra (js/nucleo/consultas.js). */
export const CANCELAMENTO_DA_AGORA = 'Se cancelar antes de o profissional entrar, os Tijolos do app voltam todos.';

/**
 * A regra de cancelamento em uma linha, com os números de dados/rede.json. A consulta "agora" tem a regra dela:
 * cancelada antes de o profissional entrar, volta toda.
 * @param {object} config
 * @param {'agora'|'marcada'} [tipo]
 */
export function linhaDoCancelamento(config, tipo = 'marcada') {
  if (tipo === 'agora') return CANCELAMENTO_DA_AGORA;
  const c = config && config.consulta && config.consulta.cancelamento;
  if (!c) return '';
  const quanto = (p) => (p >= 100 ? 'tudo' : `${p}%`);
  return `Cancelar com mais de ${textoDeMinutos(c.antecedenciaMin)} de antecedência devolve ${quanto(c.devolveComAntecedencia)}; depois, devolve ${quanto(c.devolveDepois)}.`;
}

// ───────────────────────── pedir a consulta ─────────────────────────

function botaoDosReais(config) {
  const reais = config.consulta.meios && config.consulta.meios.reais;
  if (!reais) return '';
  if (reais.disponivel === true && config.consulta.meiosDePagamento.includes('reais')) return '';
  return html`<div class="lado rede-em-breve">${botao({ rotulo: 'Pagar em reais (Pix) · em breve', acao: 'reais-em-breve', tipo: 'secundario', desligado: true })}${selo('simulacao')}</div>`;
}

/**
 * Abre a folha de confirmação da consulta e, no "Confirmar", reserva os Tijolos do app (com a consulta, na mesma
 * transação). Agora: leva à sala. Marcada: leva a "Minhas consultas".
 * @param {object} ctx
 * @param {object} cadastro o cadastro inteiro (lerCadastro)
 * @param {{tipo: 'agora'|'marcada', inicio?: string}} pedido
 * @returns {Promise<boolean>} true quando a consulta ficou reservada
 */
export async function pedirConsulta(ctx, cadastro, pedido) {
  const conta = await sessao.contaAtiva();
  if (!conta) {
    aviso('Entre no app para marcar a consulta.', { tipo: 'erro' });
    return false;
  }
  const base = await lerBase();
  const config = base.config;
  const consultas = await dados.listar(COLECOES.consultas);
  // Já tem consulta "agora" aberta com este profissional: volta para a sala dela (não pede outra).
  const aberta = pedido.tipo === 'agora'
    ? consultas.find((c) => c.cliente === conta.id && c.profissional === cadastro.id && c.tipo === 'agora' && ['reservada', 'em-andamento'].includes(c.situacao))
    : null;
  if (aberta) {
    aviso('Você já tem uma consulta aberta com este profissional.', { tipo: 'info' });
    ctx.ir(rotaDaSala(aberta.id));
    return false;
  }
  const montada = novaConsulta(
    { id: dados.novoId(), tipo: pedido.tipo, profissional: cadastro, cliente: conta.id, clienteNome: conta.nome || '', inicio: pedido.inicio },
    { agora: agora(), rede: config, valorDoTijolo: base.valorDoTijolo, consultas },
  );
  if (!montada.ok) {
    aviso(montada.erros[0] ? montada.erros[0].texto : 'Não deu para marcar esta consulta.', { tipo: 'erro' });
    return false;
  }
  const consulta = montada.consulta;
  const soPagos = config.consulta.soTijolosPagos !== false;
  const previa = await permissoes.podeReservar({ quantidade: consulta.tijolos, alvo: consulta.alvo, inicio: consulta.inicio, soPagos });
  const avisoDoCiclo = previa.avisoDoCiclo && previa.avisoDoCiclo.texto ? previa.avisoDoCiclo.texto : '';
  const perfil = publico(cadastro);
  // Os pagos não bastam: em vez de "Confirmar" (que abriria a folha de trava), o botão já diz quanto falta e leva à loja.
  const falta = previa.motivo === 'tijolos' && Number.isInteger(previa.falta) && previa.falta > 0 ? previa.falta : 0;
  const deOnde = typeof location !== 'undefined' ? location.hash.replace(/^#/, '') : '';

  let feito = false;
  const f = folha({
    titulo: pedido.tipo === 'agora' ? 'Consulta online agora' : 'Marcar consulta online',
    selos: selo('simulacao'),
    conteudo: html`<div class="pilha" data-confirmar-consulta="${consulta.id}">
      <p><strong>${perfil.nome || 'Profissional'}</strong><br><span class="mudo">${quando(consulta.inicio)} até ${horaDoMomento(consulta.fim)} · ${config.consulta.duracaoMin} min, por chat e vídeo</span></p>
      <div class="pilha-p">
        ${linhaValor('Preço da consulta', reaisCurtos(consulta.preco))}
        ${linhaValor('Em Tijolos do app', tijolosComIcone(consulta.tijolos))}
        ${previa.motivo === 'tijolos' || previa.ok ? linhaValor(soPagos ? 'Seus Tijolos do app comprados ou do plano' : 'Seus Tijolos do app', numeroDeTijolos(soPagos ? previa.saldoPago : previa.saldo)) : ''}
      </div>
      <ul class="rede-regras-da-consulta">
        <li>${TEXTOS.reservados}</li>
        <li data-linha-cancelamento>${linhaDoCancelamento(config, consulta.tipo)}</li>
        ${soPagos ? html`<li>${TEXTOS.soPagos} ${TEXTOS.gratisNaoPagam}</li>` : ''}
      </ul>
      ${avisoDoCiclo ? nota({ tipo: 'alerta', texto: avisoDoCiclo }) : ''}
      <div class="folha-acoes">
        ${falta
    ? botao({ rotulo: textoDoFalta(falta), acao: 'comprar-o-que-falta', icone: 'tijolo', largo: true, dados: { falta } })
    : botao({ rotulo: 'Confirmar', acao: 'confirmar-consulta', icone: 'certo', largo: true })}
        ${botaoDosReais(config)}
        ${botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'texto', largo: true })}
      </div>
    </div>`,
    acoes: {
      'comprar-o-que-falta': () => {
        depoisDaCompra = { rota: deOnde, cadastro: cadastro.id, pedido: { tipo: pedido.tipo, inicio: pedido.inicio } };
        // A loja abre com "Para esta consulta faltam N" e a compra que cobre já escolhida (uma senha só).
        voltarDepoisDaCompra(deOnde, { falta, para: 'consulta' });
        f.fechar(false);
        ctx.ir('tijolos-comprar');
      },
      'confirmar-consulta': async () => {
        const reservada = transicao(consulta, 'reservar', { agora: agora(), rede: config });
        if (!reservada.ok) {
          aviso(reservada.texto, { tipo: 'erro' });
          return;
        }
        const r = await permissoes.reservarComCusto(
          { quantidade: consulta.tijolos, alvo: consulta.alvo, inicio: consulta.inicio, vaga: consulta.vaga, soPagos },
          null,
          // A pergunta do gasto grande é esta folha: ela já mostra o preço, o saldo e o aviso do ciclo.
          { junto: [{ colecao: COLECOES.consultas, doc: reservada.consulta }], confirmar: async () => true },
        );
        if (!r.ok) {
          f.fechar(false);
          if (r.motivo === 'vaga-ocupada') ctx.atualizar();
          return;
        }
        feito = true;
        f.fechar(true);
      },
    },
  });
  await f.fechada;
  if (!feito) return false;
  if (pedido.tipo === 'agora') {
    ctx.ir(rotaDaSala(consulta.id));
  } else {
    aviso(`Consulta marcada para ${quando(consulta.inicio)}. Os Tijolos do app ficaram reservados.`, { tipo: 'ok' });
    ctx.ir(ROTA_DAS_CONSULTAS);
  }
  return true;
}

// ───────────────────────── marcar: os horários livres ─────────────────────────

function nomeDoDia(dia, hoje) {
  if (dia === hoje) return `Hoje, ${formatarDiaCurto(dia)}`;
  const nome = NOMES_DOS_DIAS[diaDaSemana(dia)];
  return `${nome.charAt(0).toUpperCase()}${nome.slice(1)}, ${formatarDiaCurto(dia)}`;
}

/** 'profissional-<id>-marcar': os horários livres da agenda, por dia. Horário marcado por alguém some da lista. */
export async function renderMarcar(ctx, id) {
  garantirEstilo();
  ctx.observar([COLECOES.consultas]);
  const [base, cadastro] = await Promise.all([lerBase(), lerCadastro(id)]);
  if (!cadastro) {
    return vazio({ icone: 'pessoa', titulo: 'Profissional não encontrado', texto: 'O cadastro pode ter saído da rede.', acoes: botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}` }) });
  }
  const perfil = publico(cadastro);
  ctx.titulo('Marcar consulta');
  const agoraM = agora();
  const livres = horariosLivres(cadastro, await dados.listar(COLECOES.consultas), { agora: agoraM, rede: base.config });
  const porDia = new Map();
  for (const h of livres) {
    const dia = diaDoMomento(h.inicio);
    if (!porDia.has(dia)) porDia.set(dia, []);
    porDia.get(dia).push(h);
  }
  const hoje = diaDoMomento(agoraM);
  const topo = html`<div class="pilha-p">
    <p><strong>${perfil.nome || 'Profissional'}</strong></p>
    <p class="mudo">${base.config.consulta.duracaoMin} min por chat e vídeo · ${reaisCurtos(cadastro.precoDaConsulta)}</p>
    ${linhaDeSimulacao('O profissional de exemplo é simulado: ele "entra" na sala por um botão.')}
  </div>`;
  if (!livres.length) {
    ctx.mostrar(html`<div class="pilha rede">${topo}${vazio({
      icone: 'calendario',
      titulo: `Sem horário livre nos próximos ${base.config.consulta.diasParaMarcar} dias.`,
      acoes: botao({ rotulo: 'Pedir orçamento', href: `#${rotaDoOrcamento(id)}` }),
    })}</div>`);
    return undefined;
  }
  ctx.mostrar(html`<div class="pilha rede" data-marcar="${id}">
    ${topo}
    <p>Escolha o dia e o horário.</p>
    ${[...porDia.entries()].map(([dia, horarios]) => secao(nomeDoDia(dia, hoje), html`<div class="rede-horarios">
      ${horarios.map((h) => html`<button class="botao botao-secundario rede-horario" type="button" data-acao="horario" data-inicio="${h.inicio}">${horaDoMomento(h.inicio)}</button>`)}
    </div>`))}
    ${botao({ rotulo: 'Voltar para o perfil', href: `#${rotaDoPerfil(id)}`, tipo: 'texto', largo: true })}
  </div>`);
  ctx.acoes({
    horario: async (el) => {
      const atual = await lerCadastro(id);
      if (!atual) return;
      await pedirConsulta(ctx, atual, { tipo: 'marcada', inicio: el.dataset.inicio });
    },
  });
  // Voltou da compra do que faltava: a folha do mesmo horário abre de novo.
  const pendente = pedidoDepoisDaCompra(`profissional-${id}-marcar`, cadastro.id);
  if (pendente) queueMicrotask(() => pedirConsulta(ctx, cadastro, pendente).catch((erro) => console.error('Não deu para abrir a consulta:', erro)));
  return undefined;
}

// ───────────────────────── Minhas consultas ─────────────────────────

function linhaDosTijolos(consulta, situacao) {
  if (!situacao) return '';
  if (situacao.aberta) return `${numeroDeTijolos(situacao.quantidade)} reservados`;
  const partes = [];
  if (situacao.consumido) partes.push(`${numeroDeTijolos(situacao.consumido)} usados`);
  if (situacao.devolvido) partes.push(`${numeroDeTijolos(situacao.devolvido)} voltaram`);
  return partes.join(' · ') || `${numeroDeTijolos(consulta.tijolos)} Tijolos do app`;
}

function cartaoDoDia(c) {
  return html`<div data-lembrete-consulta="${c.id}">${cartao({
    titulo: `Consulta online ${quando(c.inicio)}`,
    sub: `Com ${c.profissionalNome || 'o profissional'} · ${c.duracaoMin || 30} min`,
    selos: selo('simulacao'),
    rodape: botao({ rotulo: 'Entrar na sala', href: `#${rotaDaSala(c.id)}`, icone: 'mensagem', tipo: 'secundario', largo: true }),
  })}</div>`;
}

/**
 * O lembrete do dia: um cartão por consulta de hoje que ainda não terminou, da conta que entrou (cliente).
 * Para o "Para hoje" da primeira tela (entra por js/telas/obra.js, cartoesParaFazer).
 * @returns {Promise<import('../../ui.js').Trecho[]>}
 */
export async function cartoesDeHoje() {
  const contaId = sessao.contaAtivaId();
  if (!contaId) return [];
  const hoje = tempo.diaLocal();
  const agoraM = agora();
  return (await dados.listar(COLECOES.consultas))
    .filter((c) => c.cliente === contaId && SITUACOES_QUE_SEGURAM.includes(c.situacao) && diaDoMomento(c.inicio) === hoje && minutosEntre(agoraM, c.fim) > 0)
    .sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)))
    .map(cartaoDoDia);
}

/** 'minhas-consultas': próximas e passadas, com a reserva e a devolução de cada uma (do extrato de Tijolos do app). */
export async function renderMinhasConsultas(ctx) {
  garantirEstilo();
  ctx.observar([COLECOES.consultas]);
  const conta = ctx.conta || (await sessao.contaAtiva());
  if (!conta) return vazio({ icone: 'pessoa', titulo: 'Entre no app para ver as suas consultas.' });
  await conferirConsultas();
  const [todas, movimentos, hoje] = await Promise.all([
    dados.listar(COLECOES.consultas, { onde: { cliente: conta.id } }),
    permissoes.extrato(conta.id),
    cartoesDeHoje(),
  ]);
  if (!todas.length) {
    ctx.mostrar(html`<div class="pilha rede">${vazio({
      icone: 'mensagem',
      titulo: 'Você ainda não marcou consulta online.',
      acoes: botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}`, icone: 'pessoa' }),
    })}</div>`);
    return undefined;
  }
  const proximas = todas.filter((c) => !SITUACOES_FINAIS.includes(c.situacao)).sort((a, b) => String(a.inicio).localeCompare(String(b.inicio)));
  const passadas = todas.filter((c) => SITUACOES_FINAIS.includes(c.situacao)).sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));
  const linha = (c) => {
    const situacao = situacaoDaReserva(movimentos, c.alvo);
    return {
      titulo: c.profissionalNome || 'Profissional',
      sub: `${quando(c.inicio)} · ${NOMES_DAS_SITUACOES[c.situacao] || ''}`,
      lado: tijolosComIcone(0, linhaDosTijolos(c, situacao)),
      icone: 'mensagem',
      href: `#${rotaDaSala(c.id)}`,
      dados: { consulta: c.id, situacao: c.situacao },
    };
  };
  ctx.mostrar(html`<div class="pilha rede" data-minhas-consultas>
    ${hoje.length ? html`<div class="pilha-p" data-consultas-de-hoje>${hoje}</div>` : ''}
    ${proximas.length ? secao('Próximas', lista(proximas.map(linha))) : ''}
    ${passadas.length ? secao('Passadas', lista(passadas.map(linha))) : ''}
    <p class="mudo pequeno">${TEXTOS.reservados} ${TEXTO_DA_RESERVA_SO_PAGOS}</p>
    <div class="acoes">
      ${botao({ rotulo: 'Ver o extrato de Tijolos do app', href: `#${ROTA_DO_EXTRATO}`, icone: 'tijolo', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}`, icone: 'pessoa', tipo: 'texto', largo: true })}
    </div>
  </div>`);
  return undefined;
}
