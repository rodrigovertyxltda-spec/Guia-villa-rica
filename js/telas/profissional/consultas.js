// As consultas do lado do profissional: a lista (próximas, em andamento, passadas), o que o relógio decide sozinho
// (o cliente que não veio, o fim do horário) e o cliente de exemplo que marca ou chama agora (simulação: o outro lado
// de verdade chega com o servidor). A sala é uma só para os dois lados: js/telas/consulta-online.js.
// O profissional não paga a consulta: os Tijolos do app são do cliente. Com o cliente de exemplo nada sai do extrato
// de ninguém. Com um cliente de verdade (outra conta neste aparelho), toda passagem que encerra a consulta acerta a
// reserva dos Tijolos do app do cliente pela porta (permissoes.acertarReserva: consome, devolve tudo ou devolve uma
// parte), na MESMA transação da consulta nova e do recebimento: ou entra tudo, ou nada. Sem servidor, quem toca é
// quem acerta. fazerNaConsulta é o motor único: a sala (js/telas/consulta-online.js, aplicarEvento) passa por ele.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import { html, botao, cartao, selo, nota, secao, lista, etiqueta, aviso, dinheiro, tijolosComIcone } from '../../ui.js';
import {
  novaConsulta, transicao, horariosLivres, textoDoHorario, NOMES_DAS_SITUACOES, SITUACOES_FINAIS, diaDoMomento, horaDoMomento, minutosEntre,
  TEXTO_DA_DIVISAO_ERRADA,
} from '../../nucleo/consultas.js';
import { situacaoDaReserva } from '../../nucleo/tijolos.js';
import { recebimentoDaConsulta, dividir, valorConsumido } from '../../nucleo/recebimentos.js';
import { COLECOES, TEXTOS, separarConsultas, clienteDeExemplo } from './regras.js';
import {
  bases, cadastroDaConta, podeMexer, agoraMomento, semCadastro, recusado, garantirEstilo, seloSimulacao,
} from './comum.js';

/** Quantas vezes a passagem lê a consulta de novo quando outra tela acertou a reserva antes. */
const VOLTAS = 3;

/** Textos do acerto da reserva do cliente. */
export const TEXTOS_DO_ACERTO = Object.freeze({
  falhou: 'Não deu para acertar os Tijolos do app do cliente agora. Tente de novo.',
  mudou: 'A consulta mudou em outra tela. Abra de novo.',
  semReserva: 'Consulta encerrada. Nenhum Tijolo do app do cliente estava reservado neste aparelho.',
});

/** As consultas deste cadastro (todas as que o aparelho conhece). */
export async function consultasDoCadastro(cadastroId) {
  if (!cadastroId) return [];
  return dados.listar(COLECOES.consultas, { onde: { profissional: cadastroId } });
}

/**
 * A consulta segura Tijolos do app de verdade (de uma conta deste aparelho)? Com cliente de exemplo, nada foi reservado
 * do extrato de ninguém.
 * @param {object} consulta
 * @returns {boolean}
 */
export function temReservaDeVerdade(consulta) {
  return Boolean(consulta) && consulta.clienteDeExemplo !== true && typeof consulta.alvo === 'string' && consulta.alvo.startsWith(`${COLECOES.consultas}/`);
}

function semMudanca(r, extra = {}) {
  return { ...r, gravada: null, recebimento: null, acerto: null, ...extra };
}

/**
 * A consulta no banco ainda é a que a passagem leu? (ninguém entrou, saiu nem encerrou no meio: outra aba, toque
 * duplo, o outro lado no mesmo aparelho)
 */
export function mesmaVersaoDaConsulta(a, b) {
  return Boolean(a) && Boolean(b) && a.situacao === b.situacao && (a.entrouCliente || null) === (b.entrouCliente || null)
    && (a.entrouProfissional || null) === (b.entrouProfissional || null)
    && (Array.isArray(a.historico) ? a.historico.length : 0) === (Array.isArray(b.historico) ? b.historico.length : 0);
}

/**
 * O motor único da consulta, para os dois lados (a sala é uma só: js/telas/consulta-online.js; a lista do profissional
 * e o relógio também passam por aqui). Faz um evento da consulta e grava o resultado: a consulta nova e, quando o
 * profissional recebe, o recebimento.
 * Com um cliente de verdade e Tijolos do app para consumir ou devolver, o acerto da reserva do cliente entra na MESMA
 * transação (permissoes.acertarReserva): a consulta só fica encerrada, e o recebimento só nasce, com o acerto feito.
 * Sem acerto, a consulta nova só entra se ninguém a mudou desde a leitura (gravarSeConferir); se mudou, lê de novo.
 * Não grava nada quando a regra recusa, quando nada muda ou quando o acerto não deu.
 * @param {object} consulta
 * @param {string} evento um de consultas.EVENTOS
 * @param {{rede: object}} base
 * @param {{quem?: 'cliente'|'profissional'}} [o]
 * @returns {Promise<ReturnType<typeof transicao> & {gravada: object|null, recebimento: object|null, acerto: object|null}>}
 *   acerto: o que permissoes.acertarReserva devolveu (null quando não houve acerto)
 */
export async function fazerNaConsulta(consulta, evento, base, o = {}) {
  let atual = consulta;
  for (let volta = 0; volta < VOLTAS; volta += 1) {
    const r = transicao(atual, evento, { agora: agoraMomento(), rede: base.rede, quem: o.quem || 'profissional' });
    if (!r.ok || !r.mudou) return semMudanca(r);
    const pares = [{ colecao: COLECOES.consultas, doc: r.consulta }];
    let recebimento = null;
    try {
      recebimento = r.recebimento ? recebimentoDaConsulta(r.consulta, { rede: base.rede }) : null;
    } catch {
      // Divisão errada na consulta E no arquivo da rede: nada muda, com a frase do porquê (não fica erro solto).
      return semMudanca(r, { ok: false, mudou: false, texto: TEXTO_DA_DIVISAO_ERRADA });
    }
    if (recebimento) pares.push({ colecao: COLECOES.recebimentos, doc: recebimento });
    const { consumir, devolver } = r.tijolos;
    if (!(consumir > 0 || devolver > 0) || !temReservaDeVerdade(atual)) {
      const lida = atual;
      const g = await dados.gravarSeConferir(
        { colecao: COLECOES.consultas, onde: { id: lida.id } },
        (docs) => docs.length === 1 && mesmaVersaoDaConsulta(docs[0], lida),
        pares,
      );
      if (g.gravou) return { ...r, gravada: g.docs[0] || r.consulta, recebimento, acerto: null };
      // Outra tela mudou a consulta no meio: confere de novo com a que está no banco.
      const deNovo = await dados.ler(COLECOES.consultas, lida.id);
      if (!deNovo || deNovo.removido) return semMudanca(r, { ok: false, mudou: false, texto: 'Consulta não encontrada.' });
      atual = deNovo;
      continue;
    }
    let acerto;
    try {
      acerto = await permissoes.acertarReserva(r.consulta.alvo, { devolver, inicio: r.consulta.inicio }, { junto: pares });
    } catch (erro) {
      return semMudanca(r, { ok: false, mudou: false, texto: (erro && erro.message) || TEXTOS_DO_ACERTO.falhou });
    }
    if (!acerto.ok && acerto.motivo === 'sem-reserva') {
      // Nenhum Tijolo do app do cliente está reservado neste aparelho (a reserva saiu dele): a consulta encerra sem
      // mexer em extrato nenhum e sem recebimento (nada foi pago).
      const vazia = { ...r.consulta, tijolosConsumidos: 0, tijolosDevolvidos: 0 };
      const [gravada] = await dados.gravarVarios([{ colecao: COLECOES.consultas, doc: vazia }]);
      return { ...r, texto: TEXTOS_DO_ACERTO.semReserva, consulta: vazia, tijolos: { reservar: 0, consumir: 0, devolver: 0 }, recebimento: null, gravada, acerto };
    }
    if (!acerto.ok) return semMudanca(r, { ok: false, mudou: false, texto: acerto.texto || TEXTOS_DO_ACERTO.falhou, acerto });
    if (!acerto.repetido) {
      const gravada = await dados.ler(COLECOES.consultas, r.consulta.id);
      return { ...r, gravada: gravada || r.consulta, recebimento, acerto };
    }
    // Outra tela (a do cliente, outra aba) acertou antes: vale a consulta que ela gravou. Confere de novo com ela.
    const lida = await dados.ler(COLECOES.consultas, atual.id);
    if (!lida || lida.removido) return semMudanca(r, { ok: false, mudou: false, texto: 'Consulta não encontrada.' });
    atual = lida;
  }
  return semMudanca({ ok: false, mudou: false, motivo: 'mudou', texto: TEXTOS_DO_ACERTO.mudou, consulta: atual, tijolos: { reservar: 0, consumir: 0, devolver: 0 } });
}

/**
 * Como está a reserva de Tijolos do app de uma consulta, lida no extrato deste aparelho.
 * @param {object} consulta
 * @param {object[]} [movimentos] os movimentos de Tijolos do app (sem eles, lê a coleção)
 * @returns {Promise<{estado: 'exemplo'|'sem-reserva'|'aberta'|'acertada', quantidade: number, consumido: number,
 *   devolvido: number, vencido: number}>} exemplo: cliente de exemplo (nada foi reservado); sem-reserva: nenhum
 *   movimento de reserva desta consulta; aberta: os Tijolos do app do cliente ainda estão reservados; acertada: já
 *   consumidos ou devolvidos; vencido: dos devolvidos, os do plano que venceram na hora (o ciclo já tinha acabado)
 */
export async function estadoDaReserva(consulta, movimentos = null) {
  const nada = { quantidade: 0, consumido: 0, devolvido: 0, vencido: 0 };
  if (!temReservaDeVerdade(consulta)) return { estado: 'exemplo', ...nada };
  const lista = Array.isArray(movimentos) ? movimentos : await dados.listar('tijolos');
  const s = situacaoDaReserva(lista, consulta.alvo);
  if (!s) return { estado: 'sem-reserva', ...nada };
  return { estado: s.aberta ? 'aberta' : 'acertada', quantidade: s.quantidade, consumido: s.consumido, devolvido: s.devolvido, vencido: s.vencido || 0 };
}

/**
 * Consulta já encerrada cuja reserva de Tijolos do app ainda está aberta (gravada por uma versão antiga, sem o acerto
 * na mesma transação): acerta agora, pelo que a passagem que encerrou mandou (tijolosDevolvidos voltam; o resto é
 * consumido), com o recebimento que faltar na mesma transação. Nada acontece com cliente de exemplo, sem reserva ou
 * com a reserva já acertada.
 * @param {object} consulta
 * @param {{rede: object}} base
 * @param {object[]} [movimentos]
 * @returns {Promise<boolean>} true quando acertou agora
 */
export async function acertarSePendente(consulta, base, movimentos = null) {
  if (!consulta || !SITUACOES_FINAIS.includes(consulta.situacao) || !temReservaDeVerdade(consulta)) return false;
  const lista = Array.isArray(movimentos) ? movimentos : await dados.listar('tijolos');
  const s = situacaoDaReserva(lista, consulta.alvo);
  if (!s || !s.aberta) return false;
  const devolver = Math.min(s.quantidade, Math.max(0, Math.round(Number(consulta.tijolosDevolvidos) || 0)));
  const consumir = s.quantidade - devolver;
  const junto = [];
  if (consumir > 0) {
    const ja = await dados.ler(COLECOES.recebimentos, `rec${consulta.id}`);
    let recebimento = null;
    try {
      recebimento = ja && !ja.removido ? null : recebimentoDaConsulta(consulta, { rede: base.rede, tijolosConsumidos: consumir });
    } catch {
      // Divisão errada: fica para a próxima vez que a lista abrir (com o arquivo certo).
      return false;
    }
    if (recebimento) junto.push({ colecao: COLECOES.recebimentos, doc: recebimento });
  }
  try {
    const r = await permissoes.acertarReserva(consulta.alvo, { devolver, inicio: consulta.inicio }, { junto });
    return Boolean(r.ok && !r.repetido);
  } catch {
    // Fica para a próxima vez que a lista abrir.
    return false;
  }
}

/**
 * Acerta as reservas que ficaram abertas nas consultas encerradas (veja acertarSePendente). Lê o extrato uma vez só.
 * @returns {Promise<number>} quantas acertou agora
 */
export async function acertarPendentes(consultas, base) {
  const finais = (consultas || []).filter((c) => c && SITUACOES_FINAIS.includes(c.situacao) && temReservaDeVerdade(c)
    && (Number(c.tijolosConsumidos) || 0) + (Number(c.tijolosDevolvidos) || 0) > 0);
  if (!finais.length) return 0;
  const movimentos = await dados.listar('tijolos');
  let acertadas = 0;
  for (const c of finais) if (await acertarSePendente(c, base, movimentos)) acertadas += 1;
  return acertadas;
}

/**
 * O que o relógio decide sozinho nas consultas abertas deste cadastro (o cliente que não veio depois da tolerância,
 * o profissional que não veio, o fim do horário), com o acerto dos Tijolos do app do cliente junto. Depois, acerta as
 * reservas que ficaram abertas em consultas já encerradas. Devolve a lista já acertada.
 */
export async function conferirConsultas(cadastroId, base) {
  const todas = await consultasDoCadastro(cadastroId);
  const saida = [];
  for (const c of todas) {
    if (SITUACOES_FINAIS.includes(c.situacao)) {
      saida.push(c);
      continue;
    }
    const r = await fazerNaConsulta(c, 'conferir', base);
    saida.push(r.gravada || c);
  }
  await acertarPendentes(saida, base);
  return saida;
}

/**
 * A parte do profissional numa consulta (em reais), pela divisão gravada nela: o que vai receber, na consulta que
 * ainda não terminou; o que recebeu (pelos Tijolos do app consumidos), na que terminou (0 quando tudo voltou).
 */
export function parteDaConsulta(consulta) {
  if (!consulta || !Number.isSafeInteger(consulta.preco) || !consulta.divisao) return 0;
  const valor = SITUACOES_FINAIS.includes(consulta.situacao) ? valorConsumido(consulta, consulta.tijolosConsumidos) : consulta.preco;
  try {
    return dividir(valor, consulta.divisao).profissional;
  } catch {
    return 0;
  }
}

/** A linha de uma consulta na lista. */
export function linhaDaConsulta(c) {
  const fim = SITUACOES_FINAIS.includes(c.situacao);
  const tom = c.situacao === 'concluida' || c.situacao === 'falta-cliente' ? 'ok' : (fim ? 'neutro' : 'alerta');
  return {
    titulo: c.clienteNome || 'Cliente',
    sub: `${c.tipo === 'agora' ? 'Agora · ' : ''}${textoDoHorario(c.inicio)}`,
    lado: fim && !parteDaConsulta(c) ? '' : dinheiro(parteDaConsulta(c)),
    selos: [etiqueta(NOMES_DAS_SITUACOES[c.situacao] || c.situacao, tom), c.clienteDeExemplo ? etiqueta('exemplo') : ''],
    icone: 'mensagem',
    href: `#profissional-consulta-${c.id}`,
    dados: { consulta: c.id, situacao: c.situacao },
  };
}

/**
 * Um cliente de exemplo marca (ou chama agora) uma consulta com este cadastro, já com os Tijolos do app reservados.
 * Nada sai do extrato de ninguém: o cliente é de exemplo.
 * @param {object} cadastro
 * @param {'marcada'|'agora'} tipo
 * @param {object} base
 * @returns {Promise<{ok: boolean, texto: string, consulta: object|null}>}
 */
export async function simularCliente(cadastro, tipo, base) {
  const agora = agoraMomento();
  const todas = await dados.listar(COLECOES.consultas);
  let inicio;
  if (tipo === 'marcada') {
    // O cliente de exemplo marca um horário que ainda não abriu a sala (mais de entrarAntesMin à frente): a consulta
    // marcada aparece sempre em "Próximas", seja qual for a hora em que se toca no botão.
    const antes = (base.rede && base.rede.consulta && base.rede.consulta.entrarAntesMin) || 0;
    const livres = horariosLivres(cadastro, todas, { agora, rede: base.rede }).filter((l) => minutosEntre(agora, l.inicio) > antes);
    if (!livres.length) return { ok: false, texto: 'A sua agenda não tem horário livre nos próximos dias. Acerte a agenda no cadastro.', consulta: null };
    inicio = livres[0].inicio;
  }
  const cliente = clienteDeExemplo(todas.filter((c) => c.profissional === cadastro.id).length);
  const nova = novaConsulta(
    { id: dados.novoId(), tipo, profissional: cadastro, cliente: cliente.id, clienteNome: cliente.nome, inicio },
    { agora, rede: base.rede, valorDoTijolo: base.valorDoTijolo, consultas: todas },
  );
  if (!nova.ok) return { ok: false, texto: nova.erros[0] ? nova.erros[0].texto : 'Não deu para marcar.', consulta: null };
  const reservada = transicao(nova.consulta, 'reservar', { agora, rede: base.rede });
  if (!reservada.ok) return { ok: false, texto: reservada.texto, consulta: null };
  const doc = { ...reservada.consulta, clienteDeExemplo: true, exemplo: true, simulado: true };
  const gravada = await dados.gravar(COLECOES.consultas, doc);
  return { ok: true, texto: '', consulta: gravada };
}

// ───────────────────────── a tela ─────────────────────────

export async function renderConsultas(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const base = await bases();
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  ctx.observar([COLECOES.consultas, COLECOES.cadastro]);
  const consultas = await conferirConsultas(cadastro.id, base);
  const { proximas, emAndamento, passadas } = separarConsultas(consultas, agoraMomento(), base.rede);
  const darConsulta = Number.isSafeInteger(cadastro.precoDaConsulta) && cadastro.precoDaConsulta > 0;

  ctx.acoes({
    'simular-marcada': () => simular('marcada'),
    'simular-agora': () => simular('agora'),
  });

  async function simular(tipo) {
    const porta2 = podeMexer(ctx);
    if (!porta2.ok) {
      aviso(porta2.texto, { tipo: 'erro' });
      return;
    }
    const atual = await cadastroDaConta(ctx.conta.id);
    const r = await simularCliente(atual, tipo, base);
    if (!r.ok) {
      aviso(r.texto, { tipo: 'erro' });
      return;
    }
    aviso(tipo === 'agora' ? 'Um cliente de exemplo está chamando agora.' : `Um cliente de exemplo marcou ${textoDoHorario(r.consulta.inicio)}.`, { tipo: 'ok' });
    if (tipo === 'agora') ctx.ir(`profissional-consulta-${r.consulta.id}`);
    else ctx.atualizar();
  }

  const bloco = (titulo, itens, marca, vazioTexto) => html`<div data-grupo-consultas="${marca}">${secao(titulo, itens.length
    ? lista(itens.map(linhaDaConsulta))
    : html`<p class="mudo pequeno">${vazioTexto}</p>`)}</div>`;

  return html`<div class="pilha prof-consultas" data-prof-consultas>
    ${seloSimulacao(TEXTOS.videoSimulado)}
    ${darConsulta ? '' : nota({ tipo: 'info', texto: 'Para receber consultas, ponha o preço da consulta online no seu cadastro.' })}
    ${bloco('Em andamento', emAndamento, 'em-andamento', 'Nenhuma consulta agora.')}
    ${bloco('Próximas', proximas, 'proximas', 'Nenhuma consulta marcada.')}
    ${bloco('Passadas', passadas, 'passadas', 'Nenhuma consulta passada.')}
    ${secao('Simulação', html`<div class="pilha-p" data-simular>
      <p class="mudo pequeno">Sem o servidor, os clientes ainda não chegam de verdade. Para ver como funciona, um cliente de exemplo pode marcar um horário da sua agenda ou chamar agora (só com você online).</p>
      <div class="lado">
        ${botao({ rotulo: 'Simular um cliente marcando', acao: 'simular-marcada', tipo: 'secundario', icone: 'calendario', desligado: !darConsulta })}
        ${botao({ rotulo: 'Simular um cliente chamando agora', acao: 'simular-agora', tipo: 'secundario', icone: 'mensagem', desligado: !darConsulta || cadastro.online !== true })}
      </div>
      ${darConsulta && cadastro.online !== true ? html`<p class="mudo pequeno" data-precisa-online>Para a consulta "agora", ligue "Online agora" na sua página de profissional.</p>` : ''}
    </div>`)}
    ${botao({ rotulo: 'Voltar para a minha página', href: '#profissional', tipo: 'texto', icone: 'voltar' })}
  </div>`;
}

/** As próximas consultas (e as em andamento) para o resumo da página do profissional: até `n`. */
export function proximasParaResumo(consultas, base, n = 3) {
  const { proximas, emAndamento } = separarConsultas(consultas, agoraMomento(), base.rede);
  return [...emAndamento, ...proximas].slice(0, n);
}

/**
 * O cartão das consultas de hoje do profissional, para o "Para hoje" da primeira tela e o "Para fazer"
 * (js/telas/obra.js, cartoesParaFazer): as consultas de hoje que ainda não terminaram, do cadastro da conta que entrou.
 * Só lê: o que o relógio decide fica para a página do profissional (conferirConsultas). No "ver como", sem conta ou
 * sem cadastro: nada.
 * @param {object} ctx contexto da tela
 * @returns {Promise<import('../../ui.js').Trecho|''>}
 */
export async function cartaoDasProximas(ctx) {
  if (!podeMexer(ctx).ok) return '';
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return cartaoDoCadastroQueFalta(ctx);
  const [consultas, base] = await Promise.all([consultasDoCadastro(cadastro.id), bases()]);
  const agora = agoraMomento();
  const hoje = diaDoMomento(agora);
  const deHoje = proximasParaResumo(consultas, base, Infinity)
    .filter((c) => diaDoMomento(c.inicio) === hoje && minutosEntre(agora, c.fim) > 0);
  if (!deHoje.length) return '';
  const uma = deHoje.length === 1 ? deHoje[0] : null;
  return html`<div data-lembrete-profissional="${deHoje.length}">${cartao({
    titulo: uma ? 'Você tem 1 consulta online hoje' : `Você tem ${deHoje.length} consultas online hoje`,
    sub: deHoje.slice(0, 3).map((c) => `${horaDoMomento(c.inicio)} · ${c.clienteNome || 'Cliente'}`).join(' · '),
    selos: selo('simulacao'),
    rodape: botao({
      rotulo: uma ? 'Abrir a consulta' : 'Ver as consultas',
      href: uma ? `#profissional-consulta-${uma.id}` : '#profissional-consultas',
      icone: 'mensagem',
      tipo: 'secundario',
      largo: true,
    }),
  })}</div>`;
}

/** O texto do cartão de quem entrou como "Sou profissional" e ainda não fez o cadastro. */
export const TEXTO_DO_CADASTRO_QUE_FALTA = Object.freeze({
  titulo: 'Faça o seu cadastro de profissional',
  sub: 'Assim os clientes acham você na rede do app. O cadastro não custa nada a mais.',
  botao: 'Fazer meu cadastro',
});

/**
 * Quem escolheu "Sou profissional" ao entrar e ainda não tem cadastro: o caminho para ele no "Para hoje" da primeira
 * tela (conferência do Marco 6, uso 6: antes, a primeira tela só mostrava a calculadora de obra).
 */
function cartaoDoCadastroQueFalta(ctx) {
  const perfis = Array.isArray(ctx.conta.perfis) ? ctx.conta.perfis : [];
  if (!perfis.includes('profissional')) return '';
  return html`<div data-cadastro-de-profissional-falta>${cartao({
    titulo: TEXTO_DO_CADASTRO_QUE_FALTA.titulo,
    sub: TEXTO_DO_CADASTRO_QUE_FALTA.sub,
    rodape: botao({ rotulo: TEXTO_DO_CADASTRO_QUE_FALTA.botao, href: '#profissional', icone: 'cracha', tipo: 'secundario', largo: true }),
  })}</div>`;
}

/**
 * Texto curto dos Tijolos do app e da parte do profissional de uma consulta (para a sala). Na consulta encerrada, o
 * que ele recebe fica no texto do fim (consulta-online.js, textoDoFimDoProfissional): aqui só os Tijolos do app.
 */
export function resumoDosValores(consulta) {
  if (SITUACOES_FINAIS.includes(consulta.situacao)) return html`<p class="prof-perfil-linha">${tijolosComIcone(consulta.tijolos)}</p>`;
  return html`<p class="prof-perfil-linha">${tijolosComIcone(consulta.tijolos)}<span>· você recebe ${dinheiro(parteDaConsulta(consulta))}</span></p>`;
}

