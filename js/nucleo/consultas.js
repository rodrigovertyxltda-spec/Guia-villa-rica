// Consulta online com profissional (Marco 6): a máquina de situações, o que acontece com os Tijolos do app em cada
// passagem e o conflito de agenda. Regras puras: o horário de agora chega por parâmetro (agoraDe(tempo) monta a partir
// de js/tempo.js), e os números (duração, tolerância, antecedência, percentuais) vêm de dados/rede.json.
//
// Horários: o relógio do app, em hora local, no formato 'AAAA-MM-DDTHH:MM' (um "momento").
//
// Consulta (coleção 'consultas', fica no aparelho e no backup; não vai na sincronização):
//   { id, tipo: 'marcada'|'agora', situacao, profissional (id do cadastro), profissionalNome, profissionalConta,
//     cliente (id da conta), clienteNome, inicio, fim, duracaoMin, preco (centavos, em reais: o preço do profissional
//     no momento da reserva), valorDoTijolo, tijolos (o equivalente em Tijolos do app), meio: 'tijolos',
//     divisao: {profissional, plataforma}, alvo: 'consultas/<id>', vaga, entrouCliente, entrouProfissional,
//     iniciadaEm, encerradaEm, tijolosConsumidos, tijolosDevolvidos, historico: [{situacao, quando, evento, motivo}],
//     marcadaEm, simulado: true }
//
// Situações: 'marcada' (com horário) ou 'agora' → 'reservada' (Tijolos do app do cliente reservados) → 'em-andamento'
// → 'concluida' | 'cancelada-cliente' | 'cancelada-profissional' | 'falta-profissional' | 'falta-cliente'.

import { ehDia, somarDias, diasEntre, diaDaSemana, formatarDiaCurto, NOMES_DOS_DIAS } from './datas.js';
import { tijolosDaConsulta, minutosDoHorario } from './profissionais.js';
import { idsDoAcerto } from './tijolos.js';
import { divisaoValida } from './recebimentos.js';

/** Quando a divisão do valor (dados/rede.json) está errada: nenhuma consulta nova é marcada. */
export const TEXTO_DA_DIVISAO_ERRADA = 'As consultas estão fora do ar agora: a divisão do valor no arquivo da rede está errada. Nada foi cobrado.';

export const TIPOS = Object.freeze(['marcada', 'agora']);

export const SITUACOES = Object.freeze([
  'marcada', 'agora', 'reservada', 'em-andamento', 'concluida', 'cancelada-cliente', 'cancelada-profissional', 'falta-profissional', 'falta-cliente',
]);

/** Situações em que nada muda mais. */
export const SITUACOES_FINAIS = Object.freeze(['concluida', 'cancelada-cliente', 'cancelada-profissional', 'falta-profissional', 'falta-cliente']);

/** Situações que seguram o horário do profissional (o conflito de agenda conta com elas). */
export const SITUACOES_QUE_SEGURAM = Object.freeze(['marcada', 'agora', 'reservada', 'em-andamento']);

export const NOMES_DAS_SITUACOES = Object.freeze({
  marcada: 'Marcada',
  agora: 'Começando agora',
  reservada: 'Tijolos do app reservados',
  'em-andamento': 'Em andamento',
  concluida: 'Concluída',
  'cancelada-cliente': 'Cancelada pelo cliente',
  'cancelada-profissional': 'Cancelada pelo profissional',
  'falta-profissional': 'O profissional não apareceu',
  'falta-cliente': 'O cliente não apareceu',
});

export const EVENTOS = Object.freeze(['reservar', 'entrar-cliente', 'entrar-profissional', 'concluir', 'cancelar-cliente', 'cancelar-profissional', 'conferir']);

const MINUTOS_DO_DIA = 24 * 60;

// ───────────────────────── horários ─────────────────────────

function pad(n) {
  return String(n).padStart(2, '0');
}

/** 'AAAA-MM-DDTHH:MM' válido? */
export function ehMomento(valor) {
  const [dia, hora, ...resto] = String(valor ?? '').split('T');
  return !resto.length && ehDia(dia) && minutosDoHorario(hora) !== null;
}

/** Junta dia e hora: momento('2026-12-10', '14:00') → '2026-12-10T14:00'. */
export function momento(dia, hhmm) {
  return `${dia}T${hhmm}`;
}

/** O dia de um momento. */
export function diaDoMomento(m) {
  return String(m).split('T')[0];
}

/** A hora de um momento ('14:00'). */
export function horaDoMomento(m) {
  return String(m).split('T')[1] || '';
}

/**
 * O momento de agora, pelo relógio do app.
 * @param {{agora: () => string, diaLocal: (instante?: string) => string, horaLocal: (instante?: string) => {hora: number, minuto: number}}} relogio
 *   js/tempo.js
 * @returns {string} 'AAAA-MM-DDTHH:MM'
 */
export function agoraDe(relogio) {
  const instante = relogio.agora();
  const h = relogio.horaLocal(instante);
  return momento(relogio.diaLocal(instante), `${pad(h.hora)}:${pad(h.minuto)}`);
}

/** Minutos de um momento ao outro (negativo quando o segundo vem antes). */
export function minutosEntre(de, ate) {
  return diasEntre(diaDoMomento(de), diaDoMomento(ate)) * MINUTOS_DO_DIA + minutosDoHorario(horaDoMomento(ate)) - minutosDoHorario(horaDoMomento(de));
}

/** Soma minutos a um momento (vira o dia quando passa da meia-noite). */
export function somarMinutos(m, minutos) {
  const total = minutosDoHorario(horaDoMomento(m)) + Math.round(minutos);
  const dias = Math.floor(total / MINUTOS_DO_DIA);
  const resto = total - dias * MINUTOS_DO_DIA;
  return momento(somarDias(diaDoMomento(m), dias), `${pad(Math.floor(resto / 60))}:${pad(resto % 60)}`);
}

/** "quinta, 10/12 às 14:00". */
export function textoDoHorario(m) {
  if (!ehMomento(m)) return '';
  const dia = diaDoMomento(m);
  return `${NOMES_DOS_DIAS[diaDaSemana(dia)]}, ${formatarDiaCurto(dia)} às ${horaDoMomento(m)}`;
}

/** "2 horas", "1 hora", "90 minutos". */
export function textoDeMinutos(minutos) {
  const m = Math.round(Number(minutos) || 0);
  if (m > 0 && m % 60 === 0) return m === 60 ? '1 hora' : `${m / 60} horas`;
  return m === 1 ? '1 minuto' : `${m} minutos`;
}

/** A vaga do profissional que a reserva segura (permissoes.reservar confere na mesma transação). */
export function vagaDaConsulta(consulta) {
  return consulta.tipo === 'agora' ? `${consulta.profissional}/agora` : `${consulta.profissional}/${consulta.inicio}`;
}

// ───────────────────────── agenda ─────────────────────────

/**
 * Outra consulta do mesmo profissional que segura um horário que encosta neste ([inicio, fim)), ou null.
 * @param {object[]} consultas
 * @param {{profissional: string, inicio: string, fim: string, id?: string}} pedido
 */
export function conflitoDeAgenda(consultas, pedido) {
  return (Array.isArray(consultas) ? consultas : []).find((c) => c && !c.removido
    && c.id !== pedido.id
    && c.profissional === pedido.profissional
    && SITUACOES_QUE_SEGURAM.includes(c.situacao)
    && ehMomento(c.inicio) && ehMomento(c.fim)
    && minutosEntre(c.inicio, pedido.fim) > 0 && minutosEntre(pedido.inicio, c.fim) > 0) || null;
}

/** O horário cai inteiro numa janela da agenda, no passo da duração da consulta? */
export function naAgenda(agenda, inicio, duracaoMin) {
  if (!ehMomento(inicio) || !Number.isInteger(duracaoMin) || duracaoMin <= 0) return false;
  const semana = diaDaSemana(diaDoMomento(inicio));
  const ini = minutosDoHorario(horaDoMomento(inicio));
  return (Array.isArray(agenda) ? agenda : []).some((j) => {
    const a = minutosDoHorario(j && j.inicio);
    const b = minutosDoHorario(j && j.fim);
    return j && j.diaDaSemana === semana && a !== null && b !== null && ini >= a && ini + duracaoMin <= b && (ini - a) % duracaoMin === 0;
  });
}

/**
 * Os horários livres do profissional, de agora até `consulta.diasParaMarcar` dias para a frente, no passo da duração.
 * @param {object} profissional o cadastro (agenda)
 * @param {object[]} consultas as consultas que o aparelho conhece
 * @param {{agora: string, rede: object}} o
 * @returns {{inicio: string, fim: string}[]}
 */
export function horariosLivres(profissional, consultas, o) {
  const regras = o.rede && o.rede.consulta;
  if (!regras || !ehMomento(o.agora) || !profissional) return [];
  const duracao = regras.duracaoMin;
  const livres = [];
  const hoje = diaDoMomento(o.agora);
  for (let d = 0; d <= regras.diasParaMarcar; d += 1) {
    const dia = somarDias(hoje, d);
    const semana = diaDaSemana(dia);
    const janelas = (Array.isArray(profissional.agenda) ? profissional.agenda : [])
      .filter((j) => j && j.diaDaSemana === semana)
      .sort((a, b) => minutosDoHorario(a.inicio) - minutosDoHorario(b.inicio));
    for (const j of janelas) {
      const a = minutosDoHorario(j.inicio);
      const b = minutosDoHorario(j.fim);
      if (a === null || b === null) continue;
      for (let ini = a; ini + duracao <= b; ini += duracao) {
        const inicio = momento(dia, `${pad(Math.floor(ini / 60))}:${pad(ini % 60)}`);
        if (minutosEntre(o.agora, inicio) <= 0) continue;
        const fim = somarMinutos(inicio, duracao);
        if (conflitoDeAgenda(consultas, { profissional: profissional.id, inicio, fim })) continue;
        livres.push({ inicio, fim });
      }
    }
  }
  return livres;
}

// ───────────────────────── nova consulta ─────────────────────────

/**
 * Monta uma consulta nova (ainda sem reserva). Não grava nada.
 * @param {{id: string, tipo: 'marcada'|'agora', profissional: object, cliente: string, clienteNome?: string,
 *   inicio?: string}} pedido profissional: o cadastro; inicio: o horário escolhido (só na marcada)
 * @param {{agora: string, rede: object, valorDoTijolo: number|{valorDoTijolo: number}, consultas?: object[]}} contexto
 *   consultas: as que o aparelho conhece (para o conflito de agenda)
 * @returns {{ok: boolean, erros: {campo: string, texto: string}[], consulta: object|null}}
 */
export function novaConsulta(pedido, contexto) {
  const regras = contexto && contexto.rede && contexto.rede.consulta;
  if (!regras) throw new TypeError('novaConsulta precisa da configuração da rede');
  const erros = [];
  const erro = (campo, texto) => {
    erros.push({ campo, texto });
    return { ok: false, erros, consulta: null };
  };
  const p = pedido && pedido.profissional;
  const agora = contexto.agora;
  if (!ehMomento(agora)) return erro('agora', 'O relógio do app não respondeu. Tente de novo.');
  if (!pedido || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(String(pedido.id || ''))) return erro('id', 'A consulta precisa de um id.');
  if (!TIPOS.includes(pedido.tipo)) return erro('tipo', 'Escolha: agora ou com horário marcado.');
  if (!p || !p.id) return erro('profissional', 'Escolha o profissional.');
  if (!Array.isArray(regras.meiosDePagamento) || !regras.meiosDePagamento.includes('tijolos')) return erro('meio', 'A consulta ainda não pode ser paga com Tijolos do app.');
  // Divisão errada no arquivo da rede: a consulta não é marcada (senão ela não fecharia depois).
  if (!divisaoValida(regras.divisao)) return erro('divisao', TEXTO_DA_DIVISAO_ERRADA);
  if (!Number.isSafeInteger(p.precoDaConsulta) || p.precoDaConsulta < regras.precoMinimo || p.precoDaConsulta > regras.precoMaximo) {
    return erro('profissional', 'Este profissional não dá consulta online.');
  }
  if (!pedido.cliente) return erro('cliente', 'Entre no app para marcar a consulta.');
  if (p.conta && p.conta === pedido.cliente) return erro('cliente', 'Não dá para marcar consulta com você mesmo.');
  const tijolos = tijolosDaConsulta(p.precoDaConsulta, contexto.valorDoTijolo);
  if (!tijolos) return erro('tijolos', 'O valor do Tijolo do app não foi encontrado.');
  const duracao = regras.duracaoMin;
  let inicio;
  if (pedido.tipo === 'agora') {
    if (p.online !== true) return erro('tipo', 'O profissional não está online agora. Marque um horário.');
    inicio = agora;
  } else {
    inicio = pedido.inicio;
    if (!ehMomento(inicio)) return erro('inicio', 'Escolha o dia e o horário.');
    if (minutosEntre(agora, inicio) <= 0) return erro('inicio', 'Este horário já passou. Escolha outro.');
    if (diasEntre(diaDoMomento(agora), diaDoMomento(inicio)) > regras.diasParaMarcar) return erro('inicio', `Dá para marcar até ${regras.diasParaMarcar} dias para a frente.`);
    if (!naAgenda(p.agenda, inicio, duracao)) return erro('inicio', 'Este horário não está na agenda do profissional.');
  }
  const fim = somarMinutos(inicio, duracao);
  const conflito = conflitoDeAgenda(contexto.consultas, { profissional: p.id, inicio, fim, id: pedido.id });
  if (conflito) {
    // A própria pessoa já tem consulta com este profissional neste horário: o texto não fala de "outra pessoa".
    if (conflito.cliente && conflito.cliente === pedido.cliente) return erro('inicio', 'Você já tem uma consulta com este profissional neste horário. Veja em Minhas consultas.');
    return erro('inicio', 'Este horário já foi marcado por outra pessoa. Escolha outro.');
  }
  const valorDoTijolo = typeof contexto.valorDoTijolo === 'object' ? contexto.valorDoTijolo.valorDoTijolo : contexto.valorDoTijolo;
  const consulta = {
    id: pedido.id,
    tipo: pedido.tipo,
    situacao: pedido.tipo,
    profissional: p.id,
    profissionalNome: String(p.nome || ''),
    profissionalConta: p.conta || null,
    cliente: pedido.cliente,
    clienteNome: String(pedido.clienteNome || ''),
    inicio,
    fim,
    duracaoMin: duracao,
    // O que o cliente paga é tijolos × valor do Tijolo do app: o recebimento sai deste valor (um preço antigo com
    // centavos soltos, como R$ 20,01, vira R$ 20,10 = 201 Tijolos do app, e nada fica sem dono).
    preco: Number.isSafeInteger(valorDoTijolo) && valorDoTijolo > 0 ? tijolos * valorDoTijolo : p.precoDaConsulta,
    valorDoTijolo,
    tijolos,
    meio: 'tijolos',
    divisao: { profissional: regras.divisao.profissional, plataforma: regras.divisao.plataforma },
    alvo: `consultas/${pedido.id}`,
    vaga: '',
    entrouCliente: null,
    entrouProfissional: null,
    iniciadaEm: null,
    encerradaEm: null,
    tijolosConsumidos: 0,
    tijolosDevolvidos: 0,
    historico: [{ situacao: pedido.tipo, quando: agora, evento: 'criar', motivo: null }],
    marcadaEm: agora,
    // O outro lado (profissional ou cliente) é simulado nesta versão, sem servidor.
    simulado: true,
  };
  consulta.vaga = vagaDaConsulta(consulta);
  return { ok: true, erros, consulta };
}

// ───────────────────────── a máquina de situações ─────────────────────────

/** Quantos Tijolos do app voltam com um percentual: arredonda para cima (a favor do cliente). */
export function tijolosDevolvidos(total, percentual) {
  const t = Math.max(0, Math.round(Number(total) || 0));
  const p = Math.min(100, Math.max(0, Number(percentual) || 0));
  return Math.min(t, Math.ceil((t * p) / 100));
}

function resultado(consulta, mudancas, agora, evento, extra = {}) {
  const nova = { ...structuredClone(consulta), ...mudancas };
  if (mudancas.situacao && mudancas.situacao !== consulta.situacao) {
    nova.historico = [...(Array.isArray(consulta.historico) ? consulta.historico : []), { situacao: mudancas.situacao, quando: agora, evento, motivo: extra.motivo || null }];
  }
  const tijolos = { reservar: 0, consumir: 0, devolver: 0, ...(extra.tijolos || {}) };
  if (SITUACOES_FINAIS.includes(nova.situacao) && !SITUACOES_FINAIS.includes(consulta.situacao)) {
    nova.encerradaEm = agora;
    nova.tijolosConsumidos = tijolos.consumir;
    nova.tijolosDevolvidos = tijolos.devolver;
  }
  return {
    ok: true,
    mudou: nova.situacao !== consulta.situacao || mudancas.entrouCliente !== undefined || mudancas.entrouProfissional !== undefined,
    motivo: extra.motivo || null,
    texto: extra.texto || '',
    consulta: nova,
    tijolos,
    recebimento: tijolos.consumir > 0 ? { tijolosConsumidos: tijolos.consumir } : null,
    // O momento em que a mudança passou a valer: o do evento ou, quando quem decide é o relógio, o fim da
    // tolerância (falta) ou o fim do horário (conclusão), mesmo que o app só tenha conferido depois.
    efeitoEm: agora,
  };
}

function recusa(consulta, motivo, texto) {
  return { ok: false, mudou: false, motivo, texto, consulta, tijolos: { reservar: 0, consumir: 0, devolver: 0 }, recebimento: null };
}

function semMudar(consulta) {
  return { ok: true, mudou: false, motivo: null, texto: '', consulta, tijolos: { reservar: 0, consumir: 0, devolver: 0 }, recebimento: null, efeitoEm: null };
}

/** Os Tijolos do app que a consulta segura agora (só depois de reservar). */
function reservados(consulta) {
  return ['reservada', 'em-andamento'].includes(consulta.situacao) ? consulta.tijolos : 0;
}

/**
 * O que o relógio decide sozinho: faltas, fim da consulta, consulta sem reserva cujo horário passou. A decisão vale
 * desde o momento em que aconteceu (fim da tolerância ou fim do horário), não desde a hora em que o app conferiu:
 * é esse momento que fica no histórico e em encerradaEm (o app pode ter ficado fechado, ou noutra tela).
 */
function conferirPeloRelogio(consulta, agora, regras) {
  const tolerancia = regras.toleranciaDeAtrasoMin;
  const passouTolerancia = minutosEntre(consulta.inicio, agora) >= tolerancia;
  const fimDaTolerancia = ehMomento(consulta.inicio) ? somarMinutos(consulta.inicio, tolerancia) : agora;
  const naHora = (momento) => (ehMomento(momento) && minutosEntre(momento, agora) >= 0 ? momento : agora);
  const n = reservados(consulta);
  if (consulta.situacao === 'reservada' && passouTolerancia) {
    // O profissional que não apareceu: tudo volta (vale também quando nenhum dos dois apareceu).
    if (!consulta.entrouProfissional) {
      return resultado(consulta, { situacao: 'falta-profissional' }, naHora(fimDaTolerancia), 'conferir', {
        motivo: 'falta-profissional', texto: 'O profissional não apareceu. Os Tijolos do app voltam todos.', tijolos: { devolver: n },
      });
    }
    if (!consulta.entrouCliente) {
      return resultado(consulta, { situacao: 'falta-cliente' }, naHora(fimDaTolerancia), 'conferir', {
        motivo: 'falta-cliente', texto: `O cliente não entrou em ${tolerancia} minutos e perdeu a consulta.`, tijolos: { consumir: n },
      });
    }
  }
  if (consulta.situacao === 'em-andamento' && minutosEntre(consulta.fim, agora) >= 0) {
    return resultado(consulta, { situacao: 'concluida' }, naHora(consulta.fim), 'conferir', { motivo: 'fim-do-horario', texto: 'A consulta chegou ao fim do horário.', tijolos: { consumir: n } });
  }
  if ((consulta.situacao === 'marcada' || consulta.situacao === 'agora') && passouTolerancia) {
    // Sem reserva, nada foi cobrado: a consulta só sai da agenda.
    return resultado(consulta, { situacao: 'cancelada-cliente' }, naHora(fimDaTolerancia), 'conferir', { motivo: 'sem-reserva', texto: 'A consulta não foi paga a tempo e saiu da agenda.' });
  }
  return null;
}

/**
 * O que acontece com a consulta, os Tijolos do app do cliente e o recebimento do profissional num evento.
 * Não grava nada: a tela grava a consulta nova e acerta os Tijolos do app pela porta (permissoes.reservarComCusto
 * para 'reservar'; permissoes.acertarReserva com tijolos.devolver para o resto), na mesma transação.
 * Eventos:
 * - 'reservar': 'marcada' ou 'agora' → 'reservada' (tijolos.reservar: os Tijolos do app da consulta);
 * - 'entrar-cliente', 'entrar-profissional': de `consulta.entrarAntesMin` minutos antes do início até o fim; com os dois
 *   dentro, 'em-andamento'. Depois da tolerância, quem não entrou faltou (veja 'conferir');
 * - 'concluir': 'em-andamento' → 'concluida' (consome tudo). O profissional só conclui no fim do horário; o cliente,
 *   quando quiser;
 * - 'cancelar-cliente': antes de começar. Com mais de `cancelamento.antecedenciaMin` minutos, volta
 *   `devolveComAntecedencia`% (tudo); depois, `devolveDepois`% (metade, arredondada a favor do cliente) e o resto é
 *   consumido (vai para o profissional). A consulta "agora" cancelada antes de o profissional entrar volta toda;
 * - 'cancelar-profissional': antes do fim; volta tudo;
 * - 'conferir': o relógio decide: passou a tolerância sem o profissional → 'falta-profissional' (volta tudo); com o
 *   profissional e sem o cliente → 'falta-cliente' (consome tudo); passou o fim em andamento → 'concluida'.
 * @param {object} consulta
 * @param {string} evento um de EVENTOS
 * @param {{agora: string, rede: object, quem?: 'cliente'|'profissional'}} o
 * @returns {{ok: boolean, mudou: boolean, motivo: string|null, texto: string, consulta: object,
 *   tijolos: {reservar: number, consumir: number, devolver: number}, recebimento: {tijolosConsumidos: number}|null,
 *   efeitoEm: string|null}}
 *   recebimento: quando o profissional recebe (recebimentos.recebimentoDaConsulta faz a conta em reais); efeitoEm: o
 *   momento em que a mudança vale (o do evento; no relógio, o fim da tolerância ou o fim do horário)
 */
export function transicao(consulta, evento, o = {}) {
  const regras = o.rede && o.rede.consulta;
  if (!regras) throw new TypeError('transicao precisa da configuração da rede');
  const agora = o.agora;
  if (!consulta || !SITUACOES.includes(consulta.situacao)) return recusa(consulta, 'consulta', 'Consulta não encontrada.');
  if (!ehMomento(agora)) return recusa(consulta, 'agora', 'O relógio do app não respondeu. Tente de novo.');
  if (!EVENTOS.includes(evento)) return recusa(consulta, 'evento-desconhecido', 'Ação desconhecida.');
  if (SITUACOES_FINAIS.includes(consulta.situacao)) return recusa(consulta, 'final', `Esta consulta já terminou: ${NOMES_DAS_SITUACOES[consulta.situacao].toLowerCase()}.`);

  if (evento === 'reservar') {
    if (consulta.situacao !== 'marcada' && consulta.situacao !== 'agora') return recusa(consulta, 'situacao', 'Os Tijolos do app desta consulta já estão reservados.');
    // A marcada reserva antes do horário; a "agora", até o fim da tolerância.
    const passou = consulta.tipo === 'agora'
      ? minutosEntre(consulta.inicio, agora) >= regras.toleranciaDeAtrasoMin
      : minutosEntre(agora, consulta.inicio) <= 0;
    if (passou) {
      return recusa(consulta, 'passou', 'O horário desta consulta já passou. Escolha outro.');
    }
    return resultado(consulta, { situacao: 'reservada' }, agora, evento, { tijolos: { reservar: consulta.tijolos } });
  }

  // O relógio vem antes: quem chega depois da tolerância encontra a falta já decidida.
  const pelaHora = conferirPeloRelogio(consulta, agora, regras);
  if (evento === 'conferir') return pelaHora || semMudar(consulta);

  if (evento === 'entrar-cliente' || evento === 'entrar-profissional') {
    if (pelaHora) return pelaHora;
    if (consulta.situacao !== 'reservada' && consulta.situacao !== 'em-andamento') return recusa(consulta, 'situacao', 'Primeiro, os Tijolos do app da consulta precisam ser reservados.');
    if (minutosEntre(agora, consulta.inicio) > regras.entrarAntesMin) {
      return recusa(consulta, 'cedo', `A sala abre ${regras.entrarAntesMin} minutos antes: ${textoDoHorario(somarMinutos(consulta.inicio, -regras.entrarAntesMin))}.`);
    }
    if (minutosEntre(consulta.fim, agora) >= 0) return recusa(consulta, 'acabou', 'O horário desta consulta já acabou.');
    const campo = evento === 'entrar-cliente' ? 'entrouCliente' : 'entrouProfissional';
    if (consulta[campo]) return semMudar(consulta);
    const mudancas = { [campo]: agora };
    const outro = campo === 'entrouCliente' ? consulta.entrouProfissional : consulta.entrouCliente;
    if (outro && consulta.situacao === 'reservada') {
      mudancas.situacao = 'em-andamento';
      mudancas.iniciadaEm = agora;
    }
    return resultado(consulta, mudancas, agora, evento);
  }

  if (evento === 'concluir') {
    if (pelaHora) return pelaHora;
    if (consulta.situacao !== 'em-andamento') return recusa(consulta, 'situacao', 'A consulta ainda não começou.');
    if (o.quem !== 'cliente' && minutosEntre(consulta.fim, agora) < 0) return recusa(consulta, 'cedo', `A consulta vai até ${horaDoMomento(consulta.fim)}. Quem encerra antes é o cliente.`);
    return resultado(consulta, { situacao: 'concluida' }, agora, evento, { motivo: 'concluida', texto: 'Consulta concluída.', tijolos: { consumir: reservados(consulta) } });
  }

  if (evento === 'cancelar-profissional') {
    if (pelaHora) return pelaHora;
    return resultado(consulta, { situacao: 'cancelada-profissional' }, agora, evento, {
      motivo: 'cancelada-profissional', texto: 'O profissional cancelou. Os Tijolos do app voltam todos.', tijolos: { devolver: reservados(consulta) },
    });
  }

  // cancelar-cliente
  if (pelaHora) return pelaHora;
  if (consulta.situacao === 'em-andamento') return recusa(consulta, 'situacao', 'A consulta já começou. Para terminar, toque em encerrar.');
  const n = reservados(consulta);
  if (!n) return resultado(consulta, { situacao: 'cancelada-cliente' }, agora, evento, { motivo: 'sem-reserva', texto: 'Consulta cancelada. Nada foi cobrado.' });
  const cancelamento = regras.cancelamento;
  const comAntecedencia = minutosEntre(agora, consulta.inicio) > cancelamento.antecedenciaMin;
  const agoraSemProfissional = consulta.tipo === 'agora' && !consulta.entrouProfissional;
  const percentual = comAntecedencia || agoraSemProfissional ? cancelamento.devolveComAntecedencia : cancelamento.devolveDepois;
  const devolver = tijolosDevolvidos(n, percentual);
  const texto = devolver === n
    ? 'Consulta cancelada. Os Tijolos do app voltam todos.'
    : `Consulta cancelada com menos de ${textoDeMinutos(cancelamento.antecedenciaMin)} de antecedência: voltam ${devolver} de ${n} Tijolos do app.`;
  return resultado(consulta, { situacao: 'cancelada-cliente' }, agora, evento, {
    motivo: comAntecedencia ? 'com-antecedencia' : (agoraSemProfissional ? 'antes-do-profissional' : 'perto-da-hora'),
    texto,
    tijolos: { consumir: n - devolver, devolver },
  });
}

/**
 * O que a tela mostra para entrar: a sala abre `entrarAntesMin` minutos antes e fecha no fim.
 * @returns {{pode: boolean, abreEm: string|null, fechaEm: string|null}}
 */
export function podeEntrar(consulta, agora, rede) {
  const regras = rede && rede.consulta;
  if (!consulta || !regras || !ehMomento(agora) || !['reservada', 'em-andamento'].includes(consulta.situacao)) return { pode: false, abreEm: null, fechaEm: null };
  const abreEm = somarMinutos(consulta.inicio, -regras.entrarAntesMin);
  return { pode: minutosEntre(abreEm, agora) >= 0 && minutosEntre(agora, consulta.fim) > 0, abreEm, fechaEm: consulta.fim };
}

// ───────────────────────── backup ─────────────────────────

const chaveDoPar = (p) => `${p.colecao}/${p.doc && p.doc.id}`;

/**
 * Voltar um backup de antes não reabre consulta que já terminou neste aparelho (conferência do Marco 6, achado 3).
 * Não grava nada: recebe os documentos do backup e os do aparelho e devolve os do backup com estas trocas:
 * - a consulta que está ENCERRADA no aparelho e ABERTA no backup fica como está no aparelho, quando o backup já tem a
 *   reserva dela (o dinheiro já estava reservado) ou quando o aparelho não tem reserva para ela (nada foi cobrado);
 * - para cada reserva do backup, o acerto que já existe no aparelho (consumo, devolução e vencimento, ids fixos de
 *   idsDoAcerto) entra junto: o acerto ganha, e a reserva não é acertada de novo;
 * - o recebimento do profissional da consulta mantida, quando o backup não tem.
 * @param {{colecao: string, doc: object}[]} pares os documentos do backup
 * @param {{colecao: string, doc: object}[]} doAparelho os documentos que estão no aparelho agora
 * @returns {{pares: {colecao: string, doc: object}[], mantidas: number, acertos: number}} mantidas: consultas que
 *   ficaram como no aparelho; acertos: movimentos de acerto que vieram do aparelho
 */
export function manterEncerradasDoAparelho(pares, doAparelho) {
  const saida = (Array.isArray(pares) ? pares : []).map((p) => ({ colecao: p.colecao, doc: p.doc }));
  const indice = new Map(saida.map((p, i) => [chaveDoPar(p), i]));
  const aparelho = new Map((Array.isArray(doAparelho) ? doAparelho : []).filter((p) => p && p.doc && p.doc.id).map((p) => [chaveDoPar(p), p]));
  const vivo = (p) => p && p.doc && !p.doc.removido;
  const reservasDe = (lista, alvo) => lista.filter((p) => p.colecao === 'tijolos' && vivo(p) && p.doc.tipo === 'reserva' && p.doc.alvo === alvo);
  const doAparelhoEmLista = [...aparelho.values()];
  const trazer = (chave) => {
    const doDevice = aparelho.get(chave);
    if (!doDevice) return false;
    const copia = { colecao: doDevice.colecao, doc: structuredClone(doDevice.doc) };
    if (indice.has(chave)) {
      saida[indice.get(chave)] = copia;
    } else {
      indice.set(chave, saida.length);
      saida.push(copia);
    }
    return true;
  };
  let mantidas = 0;
  let acertos = 0;
  for (const p of doAparelhoEmLista) {
    if (p.colecao !== 'consultas' || !vivo(p) || !SITUACOES_FINAIS.includes(p.doc.situacao)) continue;
    const chave = chaveDoPar(p);
    if (!indice.has(chave)) continue;
    const noBackup = saida[indice.get(chave)];
    if (!vivo(noBackup) || SITUACOES_FINAIS.includes(noBackup.doc.situacao)) continue;
    const alvo = p.doc.alvo || `consultas/${p.doc.id}`;
    if (!reservasDe(saida, alvo).length && reservasDe(doAparelhoEmLista, alvo).length) continue;
    trazer(chave);
    mantidas += 1;
    const rec = `recebimentos/rec${p.doc.id}`;
    if (!indice.has(rec)) trazer(rec);
  }
  for (const r of saida.filter((p) => p.colecao === 'tijolos' && vivo(p) && p.doc.tipo === 'reserva')) {
    for (const id of Object.values(idsDoAcerto(r.doc.id))) {
      const chave = `tijolos/${id}`;
      if (indice.has(chave)) continue;
      if (trazer(chave)) acertos += 1;
    }
  }
  return { pares: saida, mantidas, acertos };
}
