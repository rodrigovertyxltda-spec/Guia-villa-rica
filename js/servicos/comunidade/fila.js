// Fila sem internet do espaço (desenho da Comunidade, seção 4.2): curtir, guardar, comentar, mensagem, "lida" e
// sinais feitos sem internet ficam aqui e saem quando a internet volta, na ordem em que foram feitos.
//
// Regras:
// - Cada item é da conta que o fez (`contaId`). Só sai item da conta de agora; item de outra conta é apagado sem
//   mandar (nada de uma conta sai em nome de outra no mesmo aparelho, seção 7.7).
// - A `chave` de idempotência vai dentro do corpo (seção 5.2), igual à da primeira tentativa: mandar duas vezes não
//   cria duas vezes.
// - 5 tentativas. Depois, o item fica parado ("Não foi possível mandar", com "Tentar de novo" e "Desistir").
// - Resposta que recusa de vez (400, 403, 404, 409, 410, 422) para o item na hora, com o código, e a fila segue.
// - Sem rede, sessão vencida ou servidor fora do ar: a fila para e espera a próxima vez (a ordem não se perde).
// - Publicar e criar perfil não entram aqui: esperam a internet (o rascunho fica).

import * as guarda from './guarda.js';
import { milissegundos } from '../../tempo.js';

/** As ações que podem esperar a internet. */
export const ACOES_DA_FILA = Object.freeze(['curtir', 'descurtir', 'salvar', 'dessalvar', 'comentar', 'mensagem', 'lida', 'sinais']);

/** Tentativas antes de parar o item. */
export const TENTATIVAS = 5;

const METODOS = Object.freeze(['POST', 'PUT', 'DELETE', 'PATCH']);
const RECUSA_DE_VEZ = new Set([400, 403, 404, 409, 410, 422]);
const PARA_A_FILA = new Set(['sem-rede', 'sessao-vencida', 'sem-conta', 'sem-servidor', 'comunidade-desligada']);

let gravando = Promise.resolve();

/** Id do item: sempre maior que o do último da fila, mesmo com o relógio parado ou dois no mesmo milissegundo. */
async function idDoProximo(agoraMs) {
  const ultimo = (await guarda.chaves('fila')).at(-1);
  const msDoUltimo = ultimo ? parseInt(ultimo.slice(0, 9), 36) : -1;
  return guarda.idNovo(Math.max(Math.floor(agoraMs), Number.isFinite(msDoUltimo) ? msDoUltimo + 1 : 0));
}

/**
 * Põe um pedido na fila.
 * @param {{contaId: string, acao: string, caminho: string, metodo: string, corpo?: object|null}} o
 * @param {number} [agoraMs]
 * @returns {Promise<object>} o item gravado
 */
export function enfileirar(o, agoraMs = milissegundos()) {
  const vez = gravando.then(() => enfileirarAgora(o, agoraMs));
  gravando = vez.catch(() => {});
  return vez;
}

async function enfileirarAgora(o, agoraMs) {
  if (!o || typeof o.contaId !== 'string' || !o.contaId) throw new TypeError('item da fila sem conta');
  if (!ACOES_DA_FILA.includes(o.acao)) throw new TypeError(`ação que não espera a internet: ${o.acao}`);
  if (typeof o.caminho !== 'string' || !o.caminho.startsWith('/v1/comunidade/')) throw new TypeError('caminho da fila inválido');
  const metodo = String(o.metodo || '').toUpperCase();
  if (!METODOS.includes(metodo)) throw new TypeError('método da fila inválido');
  const item = {
    id: await idDoProximo(agoraMs),
    contaId: o.contaId,
    acao: o.acao,
    caminho: o.caminho,
    metodo,
    corpo: o.corpo === undefined ? null : o.corpo,
    tentativas: 0,
    parado: false,
    erro: null,
    criadoEm: new Date(agoraMs).toISOString(),
  };
  await guarda.gravar('fila', item);
  return item;
}

/** Os itens da fila desta conta, na ordem em que foram feitos (os parados também). */
export async function itens(contaId) {
  return (await guarda.todos('fila')).filter((i) => i.contaId === contaId);
}

/** Os itens parados desta conta ("Não foi possível mandar"). */
export async function parados(contaId) {
  return (await itens(contaId)).filter((i) => i.parado);
}

/** "Tentar de novo": o item volta a sair na próxima vez (contagem zerada). */
export async function tentarDeNovo(id, contaId) {
  const item = await guarda.ler('fila', id);
  if (!item || item.contaId !== contaId) return false;
  await guarda.gravar('fila', { ...item, tentativas: 0, parado: false, erro: null });
  return true;
}

/** "Desistir": o item sai da fila sem ser mandado. */
export async function desistir(id, contaId) {
  const item = await guarda.ler('fila', id);
  if (!item || item.contaId !== contaId) return false;
  await guarda.apagar('fila', id);
  return true;
}

function codigoDa(falha) {
  if (falha && typeof falha.codigo === 'string') return falha.codigo;
  if (falha && typeof falha.motivo === 'string') return falha.motivo;
  return 'fora-do-ar';
}

/** O código de `parou` quando a conta mudou no meio do envio (o resto fica para a conta nova decidir: é apagado sem ir). */
export const CONTA_MUDOU = 'conta-mudou';

let enviando = null; // { conta, contaDeAgora, promessa }

/**
 * Manda o que está na fila, na ordem. Um envio por vez neste aparelho: quem chama durante o envio, com a mesma conta,
 * recebe o mesmo envio (que no fim confere se entrou coisa nova); com outra conta, espera esse acabar e começa o seu.
 *
 * A conta é conferida antes de cada item, logo antes de chamar (sem espera no meio), e de novo antes de gravar a
 * resposta: se ela mudou (ou a porta deu o envio por vencido), o envio para na hora, sem mandar nem gravar mais nada
 * (`parou: 'conta-mudou'`). Assim nada escrito por uma conta sai com a sessão de outra, mesmo com os itens já lidos.
 * @param {{contaDeAgora: (() => string|null)|string|null,
 *   chamar: (caminho: string, o: object) => Promise<{ok: boolean, status: number, json: any}>}} o
 *   contaDeAgora: de preferência uma função (lida de novo a cada item); um texto vale como conta fixa
 * @returns {Promise<{mandados: object[], apagados: number, parados: number, restam: number, parou: string|null}>}
 *   mandados: [{ item, json }]; apagados: de outra conta; parou: o código que fez a fila parar (sem-rede…)
 */
export function mandar({ contaDeAgora, chamar }) {
  const lerConta = typeof contaDeAgora === 'function' ? () => contaDeAgora() || null : () => contaDeAgora || null;
  const conta = lerConta();
  if (enviando && enviando.conta === conta && enviando.contaDeAgora() === conta) return enviando.promessa;
  const antes = enviando ? enviando.promessa.catch(() => {}) : Promise.resolve();
  const meu = { conta, contaDeAgora: lerConta, promessa: null };
  meu.promessa = antes.then(() => enviar(conta, lerConta, chamar)).finally(() => {
    if (enviando === meu) enviando = null;
  });
  enviando = meu;
  return meu.promessa;
}

async function enviar(conta, lerConta, chamar) {
  const saida = { mandados: [], apagados: 0, parados: 0, restam: 0, parou: null };
  const vistos = new Set();
  const mesmaConta = () => lerConta() === conta;
  try {
    for (;;) {
      if (!mesmaConta()) {
        saida.parou = CONTA_MUDOU;
        return saida;
      }
      const novos = (await guarda.todos('fila')).filter((i) => !vistos.has(i.id));
      if (!novos.length) break;
      for (const item of novos) {
        vistos.add(item.id);
        // Conferida aqui e chamada logo em seguida, sem espera no meio (a sessão é lida no começo da chamada).
        if (!mesmaConta()) {
          saida.parou = CONTA_MUDOU;
          return saida;
        }
        if (!conta || item.contaId !== conta) {
          await guarda.apagar('fila', item.id);
          saida.apagados += 1;
          continue;
        }
        if (item.parado) continue;
        let r;
        let falhou = null;
        try {
          r = await chamar(item.caminho, { metodo: item.metodo, corpo: item.corpo });
        } catch (falha) {
          falhou = falha;
        }
        if (!falhou && r && r.ok) {
          await guarda.apagar('fila', item.id);
          saida.mandados.push({ item, json: r.json });
          continue;
        }
        // A conta mudou durante a chamada: o banco já é da outra conta; nada desta é gravado de volta.
        if (!mesmaConta()) {
          saida.parou = CONTA_MUDOU;
          return saida;
        }
        if (falhou) {
          const codigo = codigoDa(falhou);
          if (!PARA_A_FILA.has(codigo)) await contarTentativa(item, codigo);
          saida.parou = codigo;
          return saida;
        }
        const status = r ? Number(r.status) || 0 : 0;
        const codigo = (r && r.json && typeof r.json.erro === 'string' && r.json.erro) || `http-${status}`;
        if (RECUSA_DE_VEZ.has(status)) {
          await guarda.gravar('fila', { ...item, tentativas: TENTATIVAS, parado: true, erro: codigo });
          continue;
        }
        // 401 depois da renovação, 408, 429, 5xx: tenta de novo mais tarde, sem pular a ordem.
        await contarTentativa(item, codigo);
        saida.parou = codigo;
        return saida;
      }
    }
    return saida;
  } finally {
    const resto = conta && mesmaConta() ? await itens(conta).catch(() => []) : [];
    saida.parados = resto.filter((i) => i.parado).length;
    saida.restam = resto.filter((i) => !i.parado).length;
  }
}

async function contarTentativa(item, codigo) {
  const tentativas = (Number(item.tentativas) || 0) + 1;
  await guarda.gravar('fila', { ...item, tentativas, parado: tentativas >= TENTATIVAS, erro: codigo });
}
