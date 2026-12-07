// Sala da consulta online (Marco 6): a peça ÚNICA do cliente e do profissional.
// Cabeçalho com o nome do outro lado e o tempo; chat (texto com microfone, foto, mensagens com hora; o outro lado
// simulado responde por "Simular resposta"); "Vídeo" (a câmera e o microfone do aparelho mostram só a PRÓPRIA imagem,
// com o selo de simulação: a chamada de verdade chega com o servidor; sem permissão, uma linha e o chat segue);
// "Encerrar" (o cliente a qualquer hora da consulta; o profissional no fim do horário), "O profissional não veio" /
// "O cliente não veio" (só depois da tolerância), "Cancelar" (o cliente, antes do horário, com a regra de devolução) e
// "Não vou poder" (o profissional: tudo volta para o cliente); depois, a avaliação (o cliente, uma vez) ou o que o
// profissional recebe. Abrir a sala no horário conta como entrar (uma vez).
// O motor é um só para os dois lados: js/telas/profissional/consultas.js (fazerNaConsulta) passa a consulta pela regra
// (js/nucleo/consultas.js) e grava a consulta nova, o acerto dos Tijolos do app do cliente (permissoes.acertarReserva)
// e o recebimento do profissional na MESMA transação.
// Texto de fora (mensagens, nomes, comentário) entra como texto, nunca como HTML.
//
// INTERFACE:
//   rotas                        ^consulta-online-([a-z0-9]+)$: a sala do lado de quem entrou (o cliente da consulta
//                                ou o dono do cadastro de profissional dela). 'profissional-consulta-<id>'
//                                (js/telas/profissional/sala.js) abre esta mesma sala com lado 'profissional'.
//   renderSala(ctx, consultaId, { lado? })   desenha a sala; lado: 'cliente' | 'profissional' (sem lado, vale o da
//                                conta). Devolve undefined (a sala já está na tela) ou o Trecho do aviso (consulta não
//                                encontrada, de outra conta, "ver como").
//   aplicarEvento(consultaId, evento, { quem? })  lê a consulta e passa pelo motor único (fazerNaConsulta). Devolve o
//                                resultado de transicao com a consulta gravada, ou ok: false e texto quando não deu.
//                                evento: 'entrar-cliente' | 'entrar-profissional' | 'concluir' | 'cancelar-cliente' |
//                                'cancelar-profissional' | 'conferir'
//   conferirConsultas()          o relógio decide as consultas abertas da conta que entrou (faltas, fim do horário)
//   ladoDaConta(consulta, contaId)  'cliente' | 'profissional' | null (pela conta gravada na consulta)
//   aoAbrir                      conferirConsultas() quando o app abre; depois a cada troca de tela, ao voltar à vista
//                                e a cada 30 segundos (conferirSemRepetir)
// Coleções: 'consultas' (js/nucleo/consultas.js), 'recebimentos' (js/nucleo/recebimentos.js), 'consultaMensagens'
//   { id, consulta, de: 'cliente'|'profissional', texto, foto: id do arquivo|null, quando: instante, seq, simulado },
//   'avaliacoes' { id: 'av<consulta>', consulta, profissional, cliente, nota: 1–5, comentario, quando }.

import * as dados from '../dados.js';
import * as rede from '../servicos/rede.js';
import * as sessao from '../sessao.js';
import * as tempo from '../tempo.js';
import { parteLigada } from '../instalacao.js';
import {
  transicao, podeEntrar, minutosEntre, somarMinutos, horaDoMomento, textoDeMinutos, textoDoHorario, SITUACOES_FINAIS,
  NOMES_DAS_SITUACOES,
} from '../nucleo/consultas.js';
import {
  html, cru, botao, nota, selo, etiqueta, vazio, aviso, confirmar, escolherArquivo, reduzirImagem, dinheiro, data,
} from '../ui.js';
import { campoComVoz } from './voz.js';
import {
  COLECOES, ROTA_DAS_CONSULTAS, ROTA_DO_EXTRATO, garantirEstilo, agora, quando, horaDoInstante, numeroDeTijolos,
} from './rede/comum.js';
import {
  fazerNaConsulta, estadoDaReserva, acertarSePendente, resumoDosValores,
} from './profissional/consultas.js';
import { cadastroDaConta, garantirEstilo as garantirEstiloDoProfissional } from './profissional/comum.js';

const TIQUE_MS = 1000;
const MAXIMO_DA_MENSAGEM = 1000;
const MAXIMO_DO_COMENTARIO = 500;

/** Para onde a sala volta, de cada lado. */
const VOLTAR = Object.freeze({ cliente: ROTA_DAS_CONSULTAS, profissional: 'profissional-consultas' });

/** Respostas de exemplo do outro lado (simulação). Não recomendam, não escolhem e não dão preço. */
const RESPOSTAS_DE_EXEMPLO = Object.freeze({
  profissional: Object.freeze(['Oi! Recebi a sua mensagem.', 'Pode mandar uma foto do lugar?', 'Entendi. Vamos conversar sobre isso agora.']),
  cliente: Object.freeze(['Oi! Estou aqui.', 'Vou mandar uma foto.', 'Entendi, obrigado.']),
});

export const TEXTOS = Object.freeze({
  videoSimulado: 'a chamada de verdade chega com o servidor',
  semVideo: 'Sem câmera ou sem permissão: a consulta continua pelo chat.',
  videoNegado: 'A câmera não foi liberada: a consulta continua pelo chat.',
  verComo: 'A sala da consulta não abre no "ver como".',
});

/** Frases do fim da consulta, do lado do profissional, que dependem do acerto dos Tijolos do app do cliente. */
export const TEXTOS_DO_FIM = Object.freeze({
  exemplo: 'O cliente é de exemplo: nenhum Tijolo do app foi cobrado.',
  semReserva: 'Nenhum Tijolo do app do cliente estava reservado neste aparelho.',
  aberta: 'Os Tijolos do app do cliente desta consulta ainda não foram acertados. Abra a consulta de novo para tentar outra vez.',
});

// ───────────────────────── regras de tela (puras) ─────────────────────────

/** De que lado da consulta a conta está, pela conta gravada nela: 'cliente', 'profissional' ou null. */
export function ladoDaConta(consulta, contaId) {
  if (!consulta || !contaId) return null;
  if (consulta.cliente === contaId) return 'cliente';
  if (consulta.profissionalConta && consulta.profissionalConta === contaId) return 'profissional';
  return null;
}

function outroLado(lado) {
  return lado === 'cliente' ? 'profissional' : 'cliente';
}

/**
 * O outro lado é simulado (a sala oferece "Simular: entrou" e "Simular resposta")? Para o cliente, o profissional é
 * sempre simulado nesta versão (sem servidor); para o profissional, só o cliente de exemplo.
 */
export function outroLadoSimulado(consulta, lado) {
  return lado === 'cliente' ? consulta.simulado === true : consulta.clienteDeExemplo === true;
}

/** O nome do outro lado, como a sala mostra. */
function nomeDoOutro(consulta, lado) {
  return lado === 'cliente' ? consulta.profissionalNome || 'Profissional' : consulta.clienteNome || 'Cliente';
}

/**
 * O que a sala mostra agora (botões e linhas), pela situação, pelo relógio e pelo lado.
 * @returns {{final: boolean, euEntrei: boolean, abreEm: string|null, salaFechada: boolean, simularEntrada: boolean,
 *   simularEncerrar: boolean, encerrar: boolean, quemEncerra: boolean, naoVeio: boolean, esperarTolerancia: boolean,
 *   toleranciaAte: string|null, cancelar: boolean, naoVouPoder: boolean, esperando: boolean, chat: boolean,
 *   video: boolean}}
 */
export function estadoDaSala(consulta, lado, agoraM, config) {
  const regras = config && config.consulta;
  const final = SITUACOES_FINAIS.includes(consulta.situacao);
  const euEntrei = lado === 'cliente' ? Boolean(consulta.entrouCliente) : Boolean(consulta.entrouProfissional);
  const vazioDeBotoes = {
    final, euEntrei, abreEm: null, salaFechada: false, simularEntrada: false, simularEncerrar: false, encerrar: false,
    quemEncerra: false, naoVeio: false, esperarTolerancia: false, toleranciaAte: null, cancelar: false,
    naoVouPoder: false, esperando: false, chat: !final, video: !final,
  };
  if (final || !regras) return vazioDeBotoes;
  const reservada = consulta.situacao === 'reservada';
  const andamento = consulta.situacao === 'em-andamento';
  const toleranciaAte = somarMinutos(consulta.inicio, regras.toleranciaDeAtrasoMin);
  const passouTolerancia = minutosEntre(toleranciaAte, agoraM) >= 0;
  const acabou = minutosEntre(consulta.fim, agoraM) >= 0;
  const sala = podeEntrar(consulta, agoraM, config);
  const outroEntrou = lado === 'cliente' ? Boolean(consulta.entrouProfissional) : Boolean(consulta.entrouCliente);
  const estado = { ...vazioDeBotoes, toleranciaAte };
  estado.abreEm = sala.abreEm;
  estado.salaFechada = !euEntrei && !sala.pode && Boolean(sala.abreEm) && minutosEntre(agoraM, sala.abreEm) > 0;
  estado.simularEntrada = outroLadoSimulado(consulta, lado) && reservada && !outroEntrou && sala.pode && !passouTolerancia
    && (lado === 'cliente' || euEntrei);
  if (lado === 'cliente') {
    estado.encerrar = andamento;
    estado.naoVeio = reservada && !consulta.entrouProfissional && passouTolerancia;
    estado.cancelar = reservada && !estado.naoVeio
      && (minutosEntre(agoraM, consulta.inicio) > 0 || (consulta.tipo === 'agora' && !consulta.entrouProfissional));
    estado.esperando = reservada && !consulta.entrouProfissional && sala.pode && !estado.naoVeio;
  } else {
    // O profissional encerra no fim do horário; antes disso, quem encerra é o cliente.
    estado.encerrar = andamento && acabou;
    estado.quemEncerra = andamento && !acabou;
    estado.simularEncerrar = andamento && outroLadoSimulado(consulta, lado);
    estado.naoVeio = reservada && euEntrei && !consulta.entrouCliente && passouTolerancia;
    estado.esperarTolerancia = reservada && euEntrei && !consulta.entrouCliente && !passouTolerancia;
    estado.naoVouPoder = reservada || andamento;
    estado.esperando = reservada && !consulta.entrouCliente && sala.pode && !estado.naoVeio;
  }
  return estado;
}

/** A linha do tempo do cabeçalho: "hoje às 14:00 até 14:30 · começa em 5 minutos". */
export function textoDoTempo(consulta, agoraM) {
  const fim = horaDoMomento(consulta.fim);
  const base = `${quando(consulta.inicio, agoraM)} até ${fim}`;
  if (SITUACOES_FINAIS.includes(consulta.situacao)) return `${base} · ${NOMES_DAS_SITUACOES[consulta.situacao].toLowerCase()}`;
  const paraComecar = minutosEntre(agoraM, consulta.inicio);
  if (paraComecar > 0) return `${base} · começa em ${textoDeMinutos(paraComecar)}`;
  const paraAcabar = minutosEntre(agoraM, consulta.fim);
  if (paraAcabar > 0) return `${base} · acaba em ${textoDeMinutos(paraAcabar)}`;
  return `${base} · o horário acabou`;
}

/**
 * O que aconteceu com os Tijolos do app de uma consulta que terminou, numa frase (o lado do cliente). Com a reserva
 * lida do extrato (estadoDaReserva), diz também quantos dos que voltaram eram do plano e venceram na hora.
 */
export function textoDoFim(consulta, lado = 'cliente', reserva = null) {
  const n = Number(consulta.tijolos) || 0;
  const usados = Number(consulta.tijolosConsumidos) || 0;
  const voltaram = Number(consulta.tijolosDevolvidos) || 0;
  const doCliente = lado === 'cliente' ? 'para você' : 'para o cliente';
  const vencidos = reserva && Number(reserva.vencido) > 0 ? Math.min(voltaram, Number(reserva.vencido)) : 0;
  const venceram = vencidos
    ? ` Destes, ${numeroDeTijolos(vencidos)} ${vencidos === 1 ? 'era' : 'eram'} do plano e ${vencidos === 1 ? 'venceu' : 'venceram'} na hora, porque o ciclo do plano já tinha acabado.`
    : '';
  switch (consulta.situacao) {
    case 'concluida':
      return `Consulta concluída. Foram usados ${numeroDeTijolos(usados)} Tijolos do app.`;
    case 'falta-profissional':
      return `O profissional não apareceu. Os ${numeroDeTijolos(voltaram)} Tijolos do app voltaram ${doCliente}.${venceram}`;
    case 'cancelada-profissional':
      return `O profissional cancelou. Os ${numeroDeTijolos(voltaram)} Tijolos do app voltaram ${doCliente}.${venceram}`;
    case 'falta-cliente':
      return `O cliente não entrou a tempo: os ${numeroDeTijolos(usados)} Tijolos do app foram usados.`;
    case 'cancelada-cliente':
      if (!n || voltaram === n) return `Consulta cancelada. Os ${numeroDeTijolos(voltaram)} Tijolos do app voltaram ${doCliente}.${venceram}`;
      return `Consulta cancelada perto da hora: voltaram ${numeroDeTijolos(voltaram)} de ${numeroDeTijolos(n)} Tijolos do app.${venceram}`;
    default:
      return '';
  }
}

/**
 * O que aconteceu, do lado do profissional, na consulta encerrada: o que ele recebe (do recebimento gravado) e, quando
 * nada foi pago, o que voltou para o cliente. "Voltaram para o cliente" só aparece com o acerto da reserva feito no
 * extrato (reserva: estadoDaReserva); com cliente de exemplo, nada foi cobrado de ninguém.
 */
export function textoDoFimDoProfissional(consulta, recebimento, reserva) {
  const parte = recebimento ? dinheiro(recebimento.parteDoProfissional) : '';
  const libera = recebimento && recebimento.liberaEm ? ` Fica a liberar até ${data(recebimento.liberaEm)}.` : '';
  const estado = reserva ? reserva.estado : 'exemplo';
  if (estado === 'aberta') return TEXTOS_DO_FIM.aberta;
  const voltaram = (comeco) => {
    if (estado === 'exemplo') return `${comeco} ${TEXTOS_DO_FIM.exemplo}`;
    if (estado === 'sem-reserva') return `${comeco} ${TEXTOS_DO_FIM.semReserva}`;
    const n = reserva.devolvido;
    return `${comeco} ${n === 1 ? 'O Tijolo do app voltou' : `Os ${n} Tijolos do app voltaram todos`} para o cliente.`;
  };
  switch (consulta.situacao) {
    case 'concluida': return recebimento ? html`Consulta concluída. Você recebe ${parte}.${libera}` : 'Consulta concluída.';
    case 'falta-cliente': return recebimento ? html`O cliente não veio. Você recebe ${parte}.${libera}` : 'O cliente não veio.';
    case 'cancelada-profissional': return voltaram('Você cancelou.');
    case 'falta-profissional': return voltaram('Você não entrou a tempo.');
    case 'cancelada-cliente': return recebimento ? html`O cliente cancelou em cima da hora. Você recebe ${parte}.${libera}` : 'O cliente cancelou.';
    default: return NOMES_DAS_SITUACOES[consulta.situacao] || '';
  }
}

// ───────────────────────── gravar (pelo motor único) ─────────────────────────

/**
 * Lê a consulta e passa o evento pelo motor único (js/telas/profissional/consultas.js, fazerNaConsulta): a consulta
 * nova, o acerto dos Tijolos do app do cliente e o recebimento do profissional entram juntos, ou nada entra.
 * @param {string} consultaId
 * @param {string} evento
 * @param {{quem?: 'cliente'|'profissional'}} [o] quem encerra ('concluir')
 * @returns {Promise<object>} o resultado de transicao (ok, mudou, texto, consulta, tijolos), com a consulta gravada
 */
export async function aplicarEvento(consultaId, evento, o = {}) {
  const consulta = dados.idValido(consultaId) ? await dados.ler(COLECOES.consultas, consultaId) : null;
  if (!consulta || consulta.removido) return { ok: false, mudou: false, texto: 'Consulta não encontrada.', consulta: null };
  const config = await rede.configuracao();
  const r = await fazerNaConsulta(consulta, evento, { rede: config }, { quem: o.quem });
  return { ...r, consulta: r.gravada || r.consulta };
}

/**
 * O relógio decide as consultas abertas da conta que entrou (como cliente ou pela conta gravada na consulta): o
 * profissional que não apareceu (volta tudo), o cliente que não entrou, a consulta que chegou ao fim do horário. Roda
 * quando o app abre e na lista de consultas. As do cadastro de profissional da conta, a página do profissional confere.
 * @returns {Promise<number>} quantas mudaram
 */
export async function conferirConsultas() {
  const contaId = sessao.contaAtivaId();
  if (!contaId || sessao.emVerComo()) return 0;
  const minhas = (await dados.listar(COLECOES.consultas)).filter((c) => ladoDaConta(c, contaId) && !SITUACOES_FINAIS.includes(c.situacao));
  if (!minhas.length) return 0;
  const config = await rede.configuracao();
  let mudaram = 0;
  for (const c of minhas) {
    const previa = transicao(c, 'conferir', { agora: agora(), rede: config });
    if (!previa.ok || !previa.mudou) continue;
    const r = await aplicarEvento(c.id, 'conferir');
    if (r.ok && r.mudou) mudaram += 1;
  }
  return mudaram;
}

/** De quanto em quanto tempo o app confere as consultas abertas enquanto fica aberto (em qualquer tela). */
export const INTERVALO_DA_CONFERENCIA_MS = 30000;

let conferindo = null;
let deNovo = false;

/**
 * conferirConsultas sem rodar duas vezes ao mesmo tempo: quem chama durante uma conferência ganha mais uma volta no fim
 * dela. Erros não sobem (a próxima troca de tela ou o próximo intervalo tenta de novo).
 * @returns {Promise<void>}
 */
export function conferirSemRepetir() {
  if (conferindo) {
    deNovo = true;
    return conferindo;
  }
  conferindo = (async () => {
    try {
      do {
        deNovo = false;
        await conferirConsultas();
      } while (deNovo);
    } catch {
      // A próxima troca de tela ou o próximo intervalo tenta de novo.
    } finally {
      conferindo = null;
    }
  })();
  return conferindo;
}

let ligado = false;

/**
 * Quando o app abre: acerta pelo relógio as consultas que ficaram para trás (o app estava fechado). Depois, com o app
 * aberto, confere de novo a cada troca de tela, quando o app volta a ficar à vista e a cada 30 segundos: a falta do
 * profissional devolve os Tijolos do app logo depois da tolerância, sem esperar a pessoa abrir "Minhas consultas".
 */
export async function aoAbrir() {
  // Fora do MVP: com a chave 'rede' desligada (js/instalacao.js) não há consulta para conferir.
  if (!parteLigada('rede')) return;
  await conferirSemRepetir();
  if (ligado || typeof window === 'undefined') return;
  ligado = true;
  window.addEventListener('hashchange', () => { conferirSemRepetir(); });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') conferirSemRepetir();
    });
  }
  setInterval(() => { conferirSemRepetir(); }, INTERVALO_DA_CONFERENCIA_MS);
}

// ───────────────────────── desenho ─────────────────────────

function iconeDeEstrela(cheia) {
  return cheia ? '★' : '☆';
}

function estrelas(nota) {
  const n = Math.max(0, Math.min(5, Math.round(Number(nota) || 0)));
  return html`<span class="rede-estrelas" aria-label="${n} de 5 estrelas">${[1, 2, 3, 4, 5].map((i) => html`<span aria-hidden="true">${iconeDeEstrela(i <= n)}</span>`)}</span>`;
}

function linhaDaMensagem(m, lado, consulta) {
  const minha = m.de === lado;
  const de = m.de === 'profissional' ? 'profissional' : 'cliente';
  const quem = minha ? 'Você' : nomeDoOutro(consulta, lado);
  return html`<li class="sala-mensagem${minha ? ' sala-mensagem-minha' : ''}" data-mensagem="${m.id}" data-de="${de}">
    <p class="sala-mensagem-topo"><span class="sala-mensagem-quem">${quem}</span> <span class="mudo pequeno">${horaDoInstante(m.quando)}</span>${m.simulado ? html` ${selo('simulacao')}` : ''}</p>
    ${m.texto ? html`<p class="sala-mensagem-texto" data-texto-da-mensagem>${m.texto}</p>` : ''}
    ${m.foto ? html`<img class="sala-mensagem-foto" alt="Foto mandada na conversa" data-foto-da-mensagem="${m.foto}">` : ''}
  </li>`;
}

async function porFotos(raiz) {
  for (const img of raiz.querySelectorAll('img[data-foto-da-mensagem]:not([src])')) {
    const endereco = await dados.enderecoDoArquivo(img.dataset.fotoDaMensagem);
    if (endereco) img.src = endereco;
    else img.replaceWith(Object.assign(document.createElement('p'), { className: 'mudo pequeno', textContent: 'Foto não encontrada neste aparelho.' }));
  }
}

function botoesHtml(estado, consulta, lado, config) {
  const quemNaoVeio = lado === 'cliente' ? 'O profissional não veio' : 'O cliente não veio';
  const quemEntrou = lado === 'cliente' ? 'Simular: o profissional entrou' : 'Simular: o cliente entrou';
  const tolerancia = config && config.consulta ? config.consulta.toleranciaDeAtrasoMin : 0;
  return html`
    ${estado.salaFechada ? html`<p class="mudo" data-sala-abre>A sala abre às ${horaDoMomento(estado.abreEm)} (${textoDoHorario(estado.abreEm)}).</p>` : ''}
    ${estado.esperando ? html`<p class="mudo" data-sala-esperando>${lado === 'cliente'
      ? 'Esperando o profissional entrar. Se ele não vier, os Tijolos do app voltam para você.'
      : 'Esperando o cliente entrar.'}</p>` : ''}
    ${estado.esperarTolerancia ? html`<p class="mudo pequeno" data-tolerancia>Se o cliente não entrar, dá para marcar "O cliente não veio" a partir de ${horaDoMomento(estado.toleranciaAte)} (${tolerancia} minutos de tolerância).</p>` : ''}
    ${estado.quemEncerra ? html`<p class="mudo pequeno" data-quem-encerra>Você encerra no fim do horário (${horaDoMomento(consulta.fim)}). Antes disso, quem encerra é o cliente.</p>` : ''}
    <div class="acoes-lado sala-botoes">
      ${estado.video ? botao({ rotulo: 'Vídeo', acao: 'sala-video', icone: 'camera', tipo: 'secundario', dados: { salaVideo: '1' } }) : ''}
      ${estado.encerrar ? botao({ rotulo: 'Encerrar', acao: 'sala-encerrar', icone: 'certo', tipo: 'secundario' }) : ''}
      ${estado.naoVeio ? botao({ rotulo: quemNaoVeio, acao: 'sala-nao-veio', icone: 'alerta', tipo: 'secundario' }) : ''}
      ${estado.cancelar ? botao({ rotulo: 'Cancelar', acao: 'sala-cancelar', icone: 'fechar', tipo: 'secundario' }) : ''}
      ${estado.naoVouPoder ? botao({ rotulo: 'Não vou poder', acao: 'sala-nao-vou-poder', icone: 'fechar', tipo: 'secundario' }) : ''}
    </div>
    ${estado.simularEntrada ? html`<div class="lado">${botao({ rotulo: quemEntrou, acao: 'sala-simular-entrada', tipo: 'texto' })}${selo('simulacao')}</div>` : ''}
    ${estado.simularEncerrar ? html`<div class="lado">${botao({ rotulo: 'Simular: o cliente encerrou', acao: 'sala-simular-encerrar', tipo: 'texto' })}${selo('simulacao')}</div>` : ''}`;
}

function formularioDaAvaliacao() {
  return html`<form class="pilha-p sala-avaliar" data-acao="sala-avaliar" novalidate data-avaliar>
    <fieldset class="rede-estrelas-campo" data-estrelas>
      <legend class="campo-rotulo">Sua nota para a consulta</legend>
      <div class="rede-estrelas-escolha">
        ${[1, 2, 3, 4, 5].map((n) => html`<label class="rede-estrela" data-mudou="sala-nota"><input class="so-leitor" type="radio" name="nota" value="${n}"><span aria-hidden="true">★</span><span class="so-leitor">${n === 1 ? '1 estrela' : `${n} estrelas`}</span></label>`)}
      </div>
    </fieldset>
    <p class="campo-erro" data-erro-da-nota role="alert" hidden>Escolha de 1 a 5 estrelas.</p>
    ${campoComVoz({ tipo: 'textarea', nome: 'comentario', rotulo: 'Comentário (se quiser)', linhas: 2, maximo: MAXIMO_DO_COMENTARIO })}
    ${botao({ rotulo: 'Mandar avaliação', envia: true, tipo: 'secundario', largo: true })}
  </form>`;
}

/**
 * O fim da consulta. Cliente: o que aconteceu com os Tijolos do app, o extrato e a avaliação (uma vez, na concluída).
 * Profissional: o que recebe (ou o que voltou para o cliente) e "Ver recebimentos".
 * @param {{avaliacao?: object|null, recebimento?: object|null, reserva?: object|null}} lido
 */
function fimHtml(consulta, lado, lido = {}) {
  if (!SITUACOES_FINAIS.includes(consulta.situacao)) return '';
  if (lado === 'profissional') {
    const { recebimento = null, reserva = null } = lido;
    return html`<div class="pilha-p" data-sala-fim="${consulta.situacao}">
      <p data-fim-da-consulta data-reserva="${reserva ? reserva.estado : ''}">${textoDoFimDoProfissional(consulta, recebimento, reserva)}</p>
      ${recebimento ? botao({ rotulo: 'Ver recebimentos', href: '#profissional-recebimentos', tipo: 'secundario', icone: 'moeda' }) : ''}
    </div>`;
  }
  const { avaliacao = null, reserva: reservaDoCliente = null } = lido;
  const tipo = consulta.situacao === 'concluida' ? 'ok' : 'info';
  let avaliar = '';
  if (consulta.situacao === 'concluida') {
    avaliar = avaliacao
      ? html`<div class="pilha-p" data-avaliacao-feita><p><strong>Sua avaliação:</strong> ${estrelas(avaliacao.nota)}</p>${avaliacao.comentario ? html`<p class="sala-mensagem-texto">${avaliacao.comentario}</p>` : ''}</div>`
      : formularioDaAvaliacao();
  }
  return html`<div class="pilha" data-sala-fim="${consulta.situacao}">
    ${nota({ tipo, texto: textoDoFim(consulta, lado, reservaDoCliente) })}
    ${botao({ rotulo: 'Ver no extrato de Tijolos do app', href: `#${ROTA_DO_EXTRATO}`, tipo: 'texto' })}
    ${avaliar}
  </div>`;
}

function topoHtml(consulta, lado, agoraM) {
  const exemplo = lado === 'profissional' && consulta.clienteDeExemplo === true;
  return html`<div class="sala-topo">
    <div class="sala-topo-nome"><h2>${nomeDoOutro(consulta, lado)}</h2>${etiqueta(NOMES_DAS_SITUACOES[consulta.situacao] || '', SITUACOES_FINAIS.includes(consulta.situacao) ? 'neutro' : 'ok')}${exemplo ? etiqueta('exemplo') : ''}</div>
    <p class="mudo" data-sala-tempo>${textoDoTempo(consulta, agoraM)}</p>
    ${lado === 'profissional' ? resumoDosValores(consulta) : ''}
  </div>`;
}

/** Mensagens pela hora; na mesma hora, pela sequência e pelo id. */
function emOrdem(a, b) {
  return String(a.quando || '').localeCompare(String(b.quando || '')) || (Number(a.seq) || 0) - (Number(b.seq) || 0)
    || String(a.id).localeCompare(String(b.id));
}

async function lerMensagens(consultaId) {
  return (await dados.listar(COLECOES.mensagens, { onde: { consulta: consultaId } })).sort(emOrdem);
}

/** O que o fim da consulta precisa ler: a avaliação (cliente) ou o recebimento e a reserva (profissional). */
async function lerDoFim(consulta, lado) {
  if (!SITUACOES_FINAIS.includes(consulta.situacao)) return {};
  if (lado === 'cliente') {
    const [avaliacoes, reserva] = await Promise.all([
      dados.listar(COLECOES.avaliacoes, { onde: { consulta: consulta.id } }),
      estadoDaReserva(consulta),
    ]);
    return { avaliacao: avaliacoes[0] || null, reserva };
  }
  const [recebimento, reserva] = await Promise.all([
    dados.ler(COLECOES.recebimentos, `rec${consulta.id}`),
    estadoDaReserva(consulta),
  ]);
  return { recebimento: recebimento && !recebimento.removido ? recebimento : null, reserva };
}

/**
 * De que lado a conta abre a sala: profissional quando o cadastro de profissional da conta é o da consulta; cliente
 * quando a conta é o cliente dela. Com `pedido`, só aquele lado vale.
 */
async function ladoNaSala(consulta, conta, pedido) {
  if (!conta || !conta.id) return null;
  if (pedido !== 'profissional' && consulta.cliente === conta.id) return 'cliente';
  if (pedido === 'cliente') return null;
  const cadastro = await cadastroDaConta(conta.id);
  if (cadastro && consulta.profissional === cadastro.id) return 'profissional';
  if (!pedido && consulta.profissionalConta && consulta.profissionalConta === conta.id) return 'profissional';
  return null;
}

/**
 * Desenha a sala. Veja a interface no alto do arquivo.
 * @param {object} ctx contexto da tela
 * @param {string} consultaId
 * @param {{lado?: 'cliente'|'profissional'}} [o]
 */
export async function renderSala(ctx, consultaId, o = {}) {
  garantirEstilo();
  const pedido = o.lado === 'cliente' || o.lado === 'profissional' ? o.lado : null;
  const voltar = botao({ rotulo: 'Minhas consultas', href: `#${VOLTAR[pedido || 'cliente']}`, tipo: 'secundario' });
  if (ctx.verComo) return vazio({ icone: 'cadeado', titulo: TEXTOS.verComo, texto: 'Saia do "ver como" para entrar na sala.' });
  let consulta = dados.idValido(consultaId) ? await dados.ler(COLECOES.consultas, consultaId) : null;
  if (!consulta || consulta.removido) return vazio({ icone: 'mensagem', titulo: 'Consulta não encontrada', texto: 'Ela pode ter sido apagada deste aparelho.', acoes: voltar });
  const conta = ctx.conta || (await sessao.contaAtiva());
  const lado = await ladoNaSala(consulta, conta, pedido);
  if (!lado) return vazio({ icone: 'cadeado', titulo: 'Esta consulta é de outra conta', texto: 'Só o cliente e o profissional da consulta abrem a sala.', acoes: voltar });
  if (lado === 'profissional') garantirEstiloDoProfissional();
  const config = await rede.configuracao();

  // O relógio decide primeiro (falta, fim do horário); depois, abrir a sala no horário conta como entrar (uma vez).
  const conferida = await aplicarEvento(consulta.id, 'conferir');
  if (conferida.ok && conferida.mudou && conferida.consulta) consulta = conferida.consulta;
  if (lado === 'profissional') await acertarSePendente(consulta, { rede: config });
  const campoDeEntrada = lado === 'cliente' ? 'entrouCliente' : 'entrouProfissional';
  const eventoDeEntrada = lado === 'cliente' ? 'entrar-cliente' : 'entrar-profissional';
  let tentouEntrar = false;
  if (!consulta[campoDeEntrada] && podeEntrar(consulta, agora(), config).pode) {
    tentouEntrar = true;
    const r = await aplicarEvento(consulta.id, eventoDeEntrada);
    if (r.ok && r.consulta) consulta = r.consulta;
  }
  const [mensagens, doFim] = await Promise.all([lerMensagens(consulta.id), lerDoFim(consulta, lado)]);
  let estado = estadoDaSala(consulta, lado, agora(), config);
  const simulado = outroLadoSimulado(consulta, lado);
  ctx.titulo(`Consulta com ${nomeDoOutro(consulta, lado)}`);

  ctx.mostrar(html`<div class="pilha sala" data-sala="${consulta.id}" data-lado="${lado}" data-situacao="${consulta.situacao}" data-entrei="${consulta[campoDeEntrada] ? 'sim' : 'nao'}">
    <div data-sala-parte="topo">${topoHtml(consulta, lado, agora())}</div>
    <div class="sala-video" data-sala-video hidden>
      <video class="sala-video-imagem" muted playsinline autoplay aria-label="A sua imagem"></video>
      <p class="rede-linha-simulacao pequeno">${selo('simulacao')} <span>${TEXTOS.videoSimulado}</span></p>
    </div>
    <p class="mudo pequeno" data-sala-video-erro role="status" hidden></p>
    <div class="pilha-p" data-sala-parte="botoes">${botoesHtml(estado, consulta, lado, config)}</div>
    <div data-sala-parte="fim">${fimHtml(consulta, lado, doFim)}</div>
    <section class="pilha-p sala-chat" aria-label="Conversa">
      <ol class="sala-mensagens" data-sala-mensagens data-mensagens aria-live="polite">${mensagens.map((m) => linhaDaMensagem(m, lado, consulta))}</ol>
      <p class="mudo pequeno" data-sala-sem-mensagens${mensagens.length ? cru(' hidden') : ''}>Nenhuma mensagem ainda.</p>
      <div class="pilha-p" data-sala-parte="chat"${estado.chat ? '' : cru(' hidden')}>
        <form class="pilha-p" data-acao="sala-mandar" data-form-mensagem novalidate>
          ${campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'Mensagem', linhas: 2, maximo: MAXIMO_DA_MENSAGEM })}
          <div class="acoes-lado">
            ${botao({ rotulo: 'Foto', acao: 'sala-foto', icone: 'camera', tipo: 'secundario' })}
            ${botao({ rotulo: 'Mandar', envia: true, icone: 'enviar', tipo: 'secundario' })}
          </div>
        </form>
        ${simulado ? html`<div class="lado">${botao({ rotulo: 'Simular resposta', acao: 'sala-simular-resposta', tipo: 'texto' })}${selo('simulacao')}</div>` : ''}
      </div>
    </section>
    ${botao({ rotulo: 'Minhas consultas', href: `#${VOLTAR[lado]}`, tipo: 'texto', icone: 'voltar' })}
  </div>`);
  porFotos(ctx.raiz).catch((erro) => console.error('Não deu para mostrar as fotos da conversa:', erro));

  // ── vídeo: só a própria imagem; os tracks param ao sair da tela ──
  let fluxo = null;
  let saiu = false;
  // Um pedido de câmera por vez na sala: a trava de toque duplo de ui.ligar é por botão, e os botões se redesenham
  // enquanto a permissão está aberta (o outro lado entra, o relógio muda o estado).
  let pedindoVideo = false;
  const pegar = (seletor) => ctx.raiz.querySelector(seletor);
  const pararVideo = () => {
    if (fluxo) {
      for (const t of fluxo.getTracks()) {
        try {
          t.stop();
        } catch { /* já parado */ }
      }
    }
    fluxo = null;
    const video = pegar('video');
    if (video) video.srcObject = null;
    const area = pegar('div[data-sala-video]');
    if (area) area.hidden = true;
    const b = pegar('button[data-acao="sala-video"]');
    if (b) b.setAttribute('aria-pressed', 'false');
  };
  const erroDoVideo = (texto) => {
    const linha = pegar('[data-sala-video-erro]');
    if (linha) {
      linha.textContent = texto;
      linha.hidden = false;
    }
  };

  // ── relógio: o tempo do cabeçalho e os botões que dependem da hora ──
  let chaveDosBotoes = JSON.stringify(estado);
  const redesenhar = (agoraM = agora()) => {
    estado = estadoDaSala(consulta, lado, agoraM, config);
    const raiz = pegar('[data-sala]');
    if (raiz) {
      raiz.dataset.situacao = consulta.situacao;
      raiz.dataset.entrei = consulta[campoDeEntrada] ? 'sim' : 'nao';
    }
    const topo = pegar('[data-sala-parte="topo"]');
    if (topo) topo.innerHTML = topoHtml(consulta, lado, agoraM).toString();
    const chave = JSON.stringify(estado);
    if (chave !== chaveDosBotoes) {
      chaveDosBotoes = chave;
      const botoes = pegar('[data-sala-parte="botoes"]');
      if (botoes) botoes.innerHTML = botoesHtml(estado, consulta, lado, config).toString();
      if (fluxo) {
        const b = pegar('button[data-acao="sala-video"]');
        if (b) b.setAttribute('aria-pressed', 'true');
      }
      if (estado.final) pararVideo();
      const chat = pegar('[data-sala-parte="chat"]');
      if (chat) chat.hidden = !estado.chat;
    }
  };
  // A sala aberta antes do horário: quando ela abre, entrar conta (uma tentativa por vez que a sala abre).
  const entrarQuandoAbrir = async (agoraM) => {
    if (tentouEntrar || consulta[campoDeEntrada] || !podeEntrar(consulta, agoraM, config).pode) return;
    tentouEntrar = true;
    const r = await aplicarEvento(consulta.id, eventoDeEntrada);
    if (saiu) return;
    if (r.ok && r.consulta) consulta = r.consulta;
    chaveDosBotoes = '';
    redesenhar();
  };
  const relogio = setInterval(() => {
    if (saiu) return;
    const tempoNaTela = pegar('[data-sala-tempo]');
    const agoraM = agora();
    if (tempoNaTela && tempoNaTela.textContent !== textoDoTempo(consulta, agoraM)) tempoNaTela.textContent = textoDoTempo(consulta, agoraM);
    if (JSON.stringify(estadoDaSala(consulta, lado, agoraM, config)) !== chaveDosBotoes) redesenhar(agoraM);
    entrarQuandoAbrir(agoraM).catch((erro) => console.error('Não deu para entrar na sala:', erro));
  }, TIQUE_MS);
  ctx.aoSair(() => {
    saiu = true;
    clearInterval(relogio);
    pararVideo();
  });

  const depoisDoEvento = async (r) => {
    if (!r.ok) {
      aviso(r.texto || 'Não deu certo. Tente de novo.', { tipo: 'erro' });
    } else if (r.mudou && r.texto) {
      aviso(r.texto, { tipo: r.consulta && r.consulta.situacao === 'cancelada-profissional' ? 'info' : 'ok' });
    }
    const lida = await dados.ler(COLECOES.consultas, consulta.id);
    if (lida) consulta = lida;
    if (saiu) return;
    const fim = pegar('[data-sala-parte="fim"]');
    if (fim) fim.innerHTML = fimHtml(consulta, lado, await lerDoFim(consulta, lado)).toString();
    chaveDosBotoes = '';
    redesenhar();
  };

  const mandarMensagem = async (doc) => {
    const seq = (await dados.listar(COLECOES.mensagens, { onde: { consulta: consulta.id } })).length;
    const gravado = await dados.gravar(COLECOES.mensagens, {
      id: dados.novoId(), consulta: consulta.id, de: lado, texto: '', foto: null, quando: tempo.agora(), seq, simulado: false, ...doc,
    });
    const lista = pegar('[data-sala-mensagens]');
    if (lista) {
      lista.insertAdjacentHTML('beforeend', linhaDaMensagem(gravado, lado, consulta).toString());
      const vazia = pegar('[data-sala-sem-mensagens]');
      if (vazia) vazia.hidden = true;
      await porFotos(lista);
      const ultima = lista.lastElementChild;
      if (ultima && typeof ultima.scrollIntoView === 'function') ultima.scrollIntoView({ block: 'nearest' });
    }
    return gravado;
  };

  /** A consulta ainda aberta? (outra tela pode ter encerrado) */
  const aindaAberta = async () => {
    const lida = await dados.ler(COLECOES.consultas, consulta.id);
    if (lida) consulta = lida;
    if (!SITUACOES_FINAIS.includes(consulta.situacao)) return true;
    aviso('Esta consulta já terminou.', { tipo: 'info' });
    await depoisDoEvento({ ok: true, mudou: false });
    return false;
  };

  ctx.acoes({
    'sala-video': async () => {
      if (fluxo) {
        pararVideo();
        return;
      }
      if (pedindoVideo) return;
      const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : null;
      if (!md || typeof md.getUserMedia !== 'function') {
        erroDoVideo(TEXTOS.semVideo);
        return;
      }
      pedindoVideo = true;
      let novo;
      try {
        try {
          novo = await md.getUserMedia({ video: true, audio: true });
        } catch (erro) {
          // Sem microfone (ou sem áudio): tenta só a câmera. Permissão negada não pergunta de novo.
          if (erro && erro.name === 'NotAllowedError') {
            erroDoVideo(TEXTOS.videoNegado);
            return;
          }
          if (saiu) return;
          try {
            novo = await md.getUserMedia({ video: true });
          } catch (erro2) {
            erroDoVideo(erro2 && erro2.name === 'NotAllowedError' ? TEXTOS.videoNegado : TEXTOS.semVideo);
            return;
          }
        }
      } finally {
        pedindoVideo = false;
      }
      // Saiu da sala, a consulta acabou ou já tem câmera ligada enquanto a permissão estava aberta: a câmera nova para.
      if (saiu || fluxo || estado.final) {
        for (const t of novo.getTracks()) {
          try {
            t.stop();
          } catch { /* já parado */ }
        }
        return;
      }
      fluxo = novo;
      const linha = pegar('[data-sala-video-erro]');
      if (linha) linha.hidden = true;
      const video = pegar('video');
      const area = pegar('div[data-sala-video]');
      if (area) area.hidden = false;
      if (video) {
        video.srcObject = novo;
        const tocando = video.play();
        if (tocando && typeof tocando.catch === 'function') tocando.catch(() => { /* o navegador segura até o toque */ });
      }
      const b = pegar('button[data-acao="sala-video"]');
      if (b) b.setAttribute('aria-pressed', 'true');
    },
    'sala-encerrar': async () => {
      const n = numeroDeTijolos(consulta.tijolos);
      let texto = `Os ${n} Tijolos do app reservados são usados.`;
      if (lado === 'profissional') {
        texto = consulta.clienteDeExemplo === true
          ? TEXTOS_DO_FIM.exemplo
          : `O cliente paga os ${n} Tijolos do app reservados.`;
      }
      if (!(await confirmar({ titulo: 'Encerrar a consulta?', texto, sim: 'Encerrar' }))) return;
      await depoisDoEvento(await aplicarEvento(consulta.id, 'concluir', { quem: lado }));
    },
    'sala-simular-encerrar': async () => {
      if (lado !== 'profissional' || !outroLadoSimulado(consulta, lado)) return;
      await depoisDoEvento(await aplicarEvento(consulta.id, 'concluir', { quem: 'cliente' }));
    },
    'sala-nao-veio': async () => {
      await depoisDoEvento(await aplicarEvento(consulta.id, 'conferir'));
    },
    'sala-cancelar': async () => {
      if (lado !== 'cliente') return;
      const previa = transicao(consulta, 'cancelar-cliente', { agora: agora(), rede: config });
      if (!previa.ok) {
        aviso(previa.texto, { tipo: 'erro' });
        return;
      }
      const volta = previa.tijolos.devolver;
      const total = Number(consulta.tijolos) || 0;
      const texto = volta === total
        ? `Os ${numeroDeTijolos(total)} Tijolos do app voltam para você.`
        : `Faltam menos de ${textoDeMinutos(config.consulta.cancelamento.antecedenciaMin)} para a consulta: voltam ${numeroDeTijolos(volta)} de ${numeroDeTijolos(total)} Tijolos do app.`;
      if (!(await confirmar({ titulo: 'Cancelar a consulta?', texto, sim: 'Cancelar a consulta', nao: 'Voltar', perigo: true }))) return;
      await depoisDoEvento(await aplicarEvento(consulta.id, 'cancelar-cliente'));
    },
    'sala-nao-vou-poder': async () => {
      if (lado !== 'profissional') return;
      const texto = consulta.clienteDeExemplo === true
        ? `A consulta é cancelada. ${TEXTOS_DO_FIM.exemplo}`
        : 'A consulta é cancelada e os Tijolos do app voltam todos para o cliente.';
      if (!(await confirmar({ titulo: 'Não vai poder atender?', texto, sim: 'Cancelar a consulta', nao: 'Voltar', perigo: true }))) return;
      await depoisDoEvento(await aplicarEvento(consulta.id, 'cancelar-profissional'));
    },
    'sala-simular-entrada': async () => {
      if (!outroLadoSimulado(consulta, lado)) return;
      await depoisDoEvento(await aplicarEvento(consulta.id, lado === 'cliente' ? 'entrar-profissional' : 'entrar-cliente'));
    },
    'sala-mandar': async (form, _evento, valores) => {
      const texto = String(valores.texto || '').trim().slice(0, MAXIMO_DA_MENSAGEM);
      if (!texto) {
        aviso('Escreva a mensagem.', { tipo: 'erro' });
        return;
      }
      if (!(await aindaAberta())) return;
      await mandarMensagem({ texto });
      form.reset();
    },
    'sala-foto': async () => {
      const arquivo = await escolherArquivo({ aceita: 'image/*' });
      if (!arquivo) return;
      if (!(await aindaAberta())) return;
      const reduzida = await reduzirImagem(arquivo);
      const id = await dados.gravarArquivo(reduzida, { nome: 'foto da consulta' });
      await mandarMensagem({ foto: id });
    },
    'sala-simular-resposta': async () => {
      if (!outroLadoSimulado(consulta, lado)) return;
      const respostas = RESPOSTAS_DE_EXEMPLO[outroLado(lado)];
      const doOutro = (await lerMensagens(consulta.id)).filter((m) => m.de !== lado).length;
      await mandarMensagem({ de: outroLado(lado), texto: respostas[doOutro % respostas.length], simulado: true });
    },
    'sala-nota': (el) => {
      const caixa = el.closest('[data-estrelas]');
      const marcada = caixa ? caixa.querySelector('input[name="nota"]:checked') : null;
      if (caixa) caixa.dataset.nota = marcada ? marcada.value : '';
      const erro = pegar('[data-erro-da-nota]');
      if (erro) erro.hidden = true;
    },
    'sala-avaliar': async (form, _evento, valores) => {
      if (lado !== 'cliente') return;
      const nota = Number(valores.nota);
      if (!Number.isInteger(nota) || nota < 1 || nota > 5) {
        const erro = form.querySelector('[data-erro-da-nota]');
        if (erro) erro.hidden = false;
        return;
      }
      const doc = {
        id: `av${consulta.id}`,
        consulta: consulta.id,
        profissional: consulta.profissional,
        cliente: consulta.cliente,
        nota,
        comentario: String(valores.comentario || '').trim().slice(0, MAXIMO_DO_COMENTARIO),
        quando: tempo.agora(),
      };
      // Uma avaliação por consulta: a conferência e a gravação na mesma transação (toque duplo, outra aba).
      const g = await dados.gravarSeConferir(
        { colecao: COLECOES.avaliacoes, onde: { consulta: consulta.id } },
        (docs) => docs.length === 0,
        [{ colecao: COLECOES.avaliacoes, doc }],
      );
      aviso(g.gravou ? 'Avaliação mandada. Obrigado.' : 'Esta consulta já foi avaliada.', { tipo: g.gravou ? 'ok' : 'info' });
      const fim = pegar('[data-sala-parte="fim"]');
      if (fim) fim.innerHTML = fimHtml(consulta, lado, await lerDoFim(consulta, lado)).toString();
    },
  });
  return undefined;
}

// Fora do MVP: as rotas levam parte 'rede' e só abrem com a chave 'rede' da instalação ligada (js/instalacao.js).
export const rotas = [
  {
    padrao: /^consulta-online-([a-z0-9]+)$/,
    parte: 'rede',
    titulo: 'Consulta online',
    simulado: true,
    exemplo: false,
    render: (ctx, consultaId) => renderSala(ctx, consultaId),
  },
];
