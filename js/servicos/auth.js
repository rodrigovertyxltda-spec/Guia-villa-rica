// Serviço Auth: entrada no app.
// - Só com o nome (entrarSoComNome): é como o app abre nesta entrega, sem número e sem código.
// - Pelo número do celular: NESTA ENTREGA É SIMULAÇÃO. O código não é enviado por SMS nem por WhatsApp; ele aparece na tela.
// Ponto de troca para o real: manter as mesmas funções e trocar o que está dentro delas.
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import { darBoasVindas } from '../permissoes.js';
import * as tempo from '../tempo.js';

export const simulado = true;

const PERFIS = ['construir', 'profissional'];
const VALIDADE_MS = 10 * 60 * 1000;
const pedidos = new Map();
const confirmados = new Set();

function soDigitos(texto) {
  return String(texto ?? '').replace(/\D/g, '');
}

/** DDD + número, só dígitos (10 ou 11). Devolve '' se o número não serve. */
export function limparCelular(celular) {
  const d = soDigitos(celular).replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : '';
}

/**
 * Pede o código de entrada para um número.
 * @returns {Promise<{ok: boolean, simulado: true, codigo?: string, motivo?: 'numero-invalido'}>}
 *   Na simulação o código volta em `codigo`, para a tela mostrar. No serviço real ele não volta.
 */
export async function pedirCodigo(celular) {
  const numero = limparCelular(celular);
  if (!numero) return { ok: false, simulado: true, motivo: 'numero-invalido' };
  const sorteio = new Uint32Array(1);
  crypto.getRandomValues(sorteio);
  const codigo = String(sorteio[0] % 1000000).padStart(6, '0');
  pedidos.set(numero, { codigo, ate: tempo.milissegundos() + VALIDADE_MS });
  return { ok: true, simulado: true, codigo };
}

/**
 * Confere o código digitado.
 * @returns {Promise<{ok: boolean, simulado: true, conta: object|null, motivo?: 'codigo-errado'|'codigo-vencido'|'numero-invalido'}>}
 *   conta: a conta que já existe com esse número neste aparelho, ou null se a pessoa é nova.
 */
export async function confirmarCodigo(celular, codigo) {
  const numero = limparCelular(celular);
  if (!numero) return { ok: false, simulado: true, conta: null, motivo: 'numero-invalido' };
  const pedido = pedidos.get(numero);
  if (!pedido || pedido.ate < tempo.milissegundos()) return { ok: false, simulado: true, conta: null, motivo: 'codigo-vencido' };
  if (soDigitos(codigo) !== pedido.codigo) return { ok: false, simulado: true, conta: null, motivo: 'codigo-errado' };
  pedidos.delete(numero);
  confirmados.add(numero);
  const conta = await dados.primeiro('contas', { onde: { celular: numero } });
  if (conta) sessao.entrar(conta.id);
  return { ok: true, simulado: true, conta };
}

/**
 * Cria a conta de quem acabou de confirmar o número e já entra com ela.
 * @param {{celular: string, nome: string, perfis: ('construir'|'profissional')[]}} o
 * @returns {Promise<{ok: boolean, conta: object|null, motivo?: 'numero-nao-confirmado'|'falta-nome'|'falta-perfil'}>}
 */
export async function criarConta(o) {
  const numero = limparCelular(o.celular);
  if (!numero || !confirmados.has(numero)) return { ok: false, conta: null, motivo: 'numero-nao-confirmado' };
  const nome = String(o.nome ?? '').trim().slice(0, 80);
  if (!nome) return { ok: false, conta: null, motivo: 'falta-nome' };
  const perfis = PERFIS.filter((p) => Array.isArray(o.perfis) && o.perfis.includes(p));
  if (!perfis.length) return { ok: false, conta: null, motivo: 'falta-perfil' };
  const existente = await dados.primeiro('contas', { onde: { celular: numero } });
  const conta = existente || await dados.gravar('contas', {
    nome,
    celular: numero,
    perfis,
    assinatura: { plano: 'nenhum', periodo: null, desde: null, ate: null },
  });
  confirmados.delete(numero);
  await darBoasVindas(conta.id);
  sessao.entrar(conta.id);
  return { ok: true, conta };
}

function mesmoNome(a, b) {
  const limpar = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  return limpar(a) === limpar(b);
}

let filaDeEntrada = Promise.resolve();

/**
 * Entrada só com o nome, sem número e sem código (é como o app abre enquanto o login real não existe).
 * Se neste aparelho já existe uma conta sem número com esse mesmo nome, entra nela; senão cria a conta,
 * dá os Tijolos de boas-vindas e entra. Não nascem duas contas com o mesmo nome, nem em duas abas abertas juntas:
 * a conferência "já existe?" e a gravação da conta acontecem na mesma transação do banco, e as boas-vindas também
 * (permissoes.darBoasVindas). Chamadas na mesma aba entram em fila.
 * @param {string} nome
 * @returns {Promise<{ok: boolean, conta: object|null, nova: boolean, motivo?: 'falta-nome'}>}
 */
export function entrarSoComNome(nome) {
  const proxima = filaDeEntrada.then(async () => {
    const limpo = String(nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!limpo) return { ok: false, conta: null, nova: false, motivo: 'falta-nome' };
    const doNome = (c) => !c.removido && !c.celular && mesmoNome(c.nome, limpo);
    const acharConta = () => dados.primeiro('contas', { onde: doNome, ordem: 'criadoEm' });
    let existente = await acharConta();
    let conta = existente;
    if (!conta) {
      const nova = {
        nome: limpo,
        celular: '',
        perfis: ['construir'],
        assinatura: { plano: 'nenhum', periodo: null, desde: null, ate: null },
      };
      const r = await dados.gravarSeConferir({ colecao: 'contas' }, (contas) => !contas.some(doNome), [{ colecao: 'contas', doc: nova }]);
      if (r.gravou) {
        conta = r.docs[0];
      } else {
        // Outra aba criou a conta com esse nome agora há pouco: entra nela.
        existente = await acharConta();
        conta = existente;
      }
    }
    if (!conta) throw new Error('Não deu para criar a conta agora.');
    await darBoasVindas(conta.id);
    sessao.entrar(conta.id);
    return { ok: true, conta, nova: !existente };
  });
  filaDeEntrada = proxima.catch(() => {});
  return proxima;
}

/** Sai da conta neste aparelho. Os dados continuam guardados. */
export function sair() {
  sessao.sair();
}
