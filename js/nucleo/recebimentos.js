// Recebimentos do profissional (Marco 6): o valor da consulta em reais, a divisão entre o profissional e a
// plataforma, a liberação depois do prazo de reclamação, o saldo e o pedido de saque por Pix (simulado nesta versão:
// o dinheiro de verdade depende do servidor). Regras puras, em centavos inteiros (js/nucleo/dinheiro.js); a divisão
// e o prazo vêm de dados/rede.json; o dia de hoje chega por parâmetro.
//
// Recebimento (coleção 'recebimentos', fica no aparelho e no backup; não vai na sincronização):
//   { id: 'rec<id da consulta>', consulta, profissional, profissionalConta, diaDaConsulta, liberaEm, valor (o que o
//     cliente pagou, em centavos), parteDoProfissional, parteDaPlataforma, divisao, tijolosConsumidos, simulado: true,
//     exemplo: true quando a consulta foi de um cliente de exemplo }
// Saque (coleção 'saques', idem): { id, profissional, valor, tipoDaChave, chaveMascarada, situacao: 'pedido'|'pago',
//   pedidoEm, pagoEm, simulado: true }. A chave inteira NÃO vai no saque: fica só na coleção 'chavesPix', que o
//   profissional apaga quando quiser.
//
// Arredondamento da divisão (escrito e testado): a parte do profissional é o valor vezes o percentual dele,
// arredondada ao centavo MAIS PRÓXIMO (meio centavo para cima); a plataforma fica com o resto. A soma é sempre o valor.
// Por ser o mais próximo, o centavo que sobra cai às vezes de um lado, às vezes do outro (no máximo meio centavo por
// consulta). Regra registrada em docs/PROGRESSO.md (conferência do Marco 6, achado 5).

import { porcento, arredondar } from './dinheiro.js';
import { ehDia, somarDias } from './datas.js';

/** Situações de um recebimento. 'pago' é simulado nesta versão. */
export const SITUACOES_DO_RECEBIMENTO = Object.freeze(['a-liberar', 'disponivel', 'saque-pedido', 'pago']);

export const NOMES_DAS_SITUACOES = Object.freeze({
  'a-liberar': 'A liberar',
  disponivel: 'Disponível para saque',
  'saque-pedido': 'Saque pedido',
  pago: 'Pago (simulação)',
});

export const SITUACOES_DO_SAQUE = Object.freeze(['pedido', 'pago']);

export const TIPOS_DE_CHAVE_PIX = Object.freeze(['cpf', 'cnpj', 'email', 'telefone', 'aleatoria']);

export const NOMES_DOS_TIPOS_DE_CHAVE = Object.freeze({
  cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Chave aleatória',
});

/** A única linha sobre como declarar o que o profissional recebe (o app não dá regra sobre isso). */
export const TEXTO_DO_CONTADOR = 'Como declarar o que recebe é com o seu contador.';

// ───────────────────────── divisão ─────────────────────────

/**
 * A divisão de dados/rede.json está certa? Dois inteiros de 0 a 100 que somam 100.
 * @param {{profissional: number, plataforma: number}} divisao
 * @returns {boolean}
 */
export function divisaoValida(divisao) {
  const p = divisao && divisao.profissional;
  const f = divisao && divisao.plataforma;
  return Number.isInteger(p) && Number.isInteger(f) && p >= 0 && f >= 0 && p <= 100 && f <= 100 && p + f === 100;
}

/**
 * Divide o valor entre o profissional e a plataforma, em centavos inteiros.
 * @param {number} valor centavos
 * @param {{profissional: number, plataforma: number}} divisao percentuais (dados/rede.json), somam 100
 * @returns {{profissional: number, plataforma: number}} profissional + plataforma = valor
 */
export function dividir(valor, divisao) {
  if (!Number.isSafeInteger(valor) || valor < 0) throw new TypeError('o valor precisa ser em centavos inteiros');
  const p = divisao && divisao.profissional;
  const f = divisao && divisao.plataforma;
  if (!Number.isFinite(p) || !Number.isFinite(f) || p < 0 || f < 0 || p + f !== 100) throw new TypeError('a divisão precisa somar 100');
  const profissional = porcento(valor, p);
  return { profissional, plataforma: valor - profissional };
}

/**
 * O valor em reais do que a consulta usou: o preço inteiro quando os Tijolos do app foram todos consumidos; na parte
 * (cancelamento perto da hora), a mesma proporção dos Tijolos do app consumidos, arredondada ao centavo.
 * @param {{preco: number, tijolos: number}} consulta
 * @param {number} consumidos Tijolos do app consumidos
 * @returns {number} centavos
 */
export function valorConsumido(consulta, consumidos) {
  const preco = consulta && consulta.preco;
  const total = consulta && consulta.tijolos;
  if (!Number.isSafeInteger(preco) || preco < 0 || !Number.isInteger(total) || total <= 0) return 0;
  const c = Math.min(total, Math.max(0, Math.round(Number(consumidos) || 0)));
  if (c === total) return preco;
  return arredondar((preco * c) / total);
}

/**
 * O recebimento do profissional de uma consulta (não grava nada). null quando nada foi consumido.
 * @param {object} consulta a consulta já acertada (consultas.transicao: tijolosConsumidos)
 * @param {{rede: object, tijolosConsumidos?: number}} contexto tijolosConsumidos: quando a consulta ainda não tem
 * @returns {object|null}
 */
export function recebimentoDaConsulta(consulta, contexto = {}) {
  const regras = contexto.rede && contexto.rede.consulta;
  if (!regras) throw new TypeError('recebimentoDaConsulta precisa da configuração da rede');
  if (!consulta || !consulta.id) return null;
  const consumidos = Number.isInteger(contexto.tijolosConsumidos) ? contexto.tijolosConsumidos : consulta.tijolosConsumidos;
  const valor = valorConsumido(consulta, consumidos);
  if (!valor) return null;
  // A divisão gravada na consulta (a do dia em que foi marcada); errada, vale a do arquivo da rede.
  const divisao = divisaoValida(consulta.divisao) ? consulta.divisao : regras.divisao;
  const partes = dividir(valor, divisao);
  const diaDaConsulta = String(consulta.inicio || '').split('T')[0];
  return {
    id: `rec${consulta.id}`,
    consulta: consulta.id,
    profissional: consulta.profissional,
    profissionalConta: consulta.profissionalConta || null,
    diaDaConsulta,
    liberaEm: ehDia(diaDaConsulta) ? somarDias(diaDaConsulta, regras.diasParaLiberar) : null,
    valor,
    parteDoProfissional: partes.profissional,
    parteDaPlataforma: partes.plataforma,
    divisao: { profissional: divisao.profissional, plataforma: divisao.plataforma },
    tijolosConsumidos: Math.min(consulta.tijolos, Math.max(0, Math.round(Number(consumidos) || 0))),
    simulado: true,
    // Consulta com cliente de exemplo ("Simular cliente marcando"): o recebimento é de exemplo e a tela diz isso.
    ...(consulta.clienteDeExemplo || consulta.exemplo ? { exemplo: true } : {}),
  };
}

// ───────────────────────── saldo ─────────────────────────

function liberado(recebimento, hoje) {
  return ehDia(recebimento.liberaEm) && ehDia(hoje) && recebimento.liberaEm <= hoje;
}

function emOrdem(a, b) {
  return String(a.liberaEm || '').localeCompare(String(b.liberaEm || '')) || String(a.id || '').localeCompare(String(b.id || ''));
}

/**
 * O saldo do profissional e a situação de cada recebimento hoje. Os saques (pedidos e pagos) saem dos recebimentos já
 * liberados, do mais antigo para o mais novo: primeiro os pagos, depois os pedidos.
 * @param {object[]} recebimentos
 * @param {object[]} saques
 * @param {string} hoje dia local
 * @returns {{aLiberar: number, disponivel: number, sacando: number, pago: number, total: number, excedente: number,
 *   proximaLiberacao: string|null, situacoes: Map<string, {situacao: string, livre: number}>}}
 *   centavos (a parte do profissional); excedente: saques acima do que foi liberado (0 quando está certo);
 *   situacoes: por id do recebimento
 */
export function saldoDeRecebimentos(recebimentos, saques, hoje) {
  const vivos = (Array.isArray(recebimentos) ? recebimentos : []).filter((r) => r && !r.removido && Number.isSafeInteger(r.parteDoProfissional)).sort(emOrdem);
  const pedidos = (Array.isArray(saques) ? saques : []).filter((s) => s && !s.removido && SITUACOES_DO_SAQUE.includes(s.situacao) && Number.isSafeInteger(s.valor) && s.valor > 0);
  let pago = pedidos.filter((s) => s.situacao === 'pago').reduce((t, s) => t + s.valor, 0);
  let sacando = pedidos.filter((s) => s.situacao === 'pedido').reduce((t, s) => t + s.valor, 0);
  const totalPago = pago;
  const totalSacando = sacando;
  const situacoes = new Map();
  let aLiberar = 0;
  let livre = 0;
  let proximaLiberacao = null;
  for (const r of vivos) {
    const parte = r.parteDoProfissional;
    if (!liberado(r, hoje)) {
      aLiberar += parte;
      if (ehDia(r.liberaEm) && (!proximaLiberacao || r.liberaEm < proximaLiberacao)) proximaLiberacao = r.liberaEm;
      situacoes.set(r.id, { situacao: 'a-liberar', livre: 0 });
      continue;
    }
    const doPago = Math.min(parte, pago);
    pago -= doPago;
    const doPedido = Math.min(parte - doPago, sacando);
    sacando -= doPedido;
    const resto = parte - doPago - doPedido;
    livre += resto;
    let situacao = 'disponivel';
    if (resto === 0) situacao = doPedido > 0 ? 'saque-pedido' : 'pago';
    situacoes.set(r.id, { situacao, livre: resto });
  }
  return {
    aLiberar,
    disponivel: livre,
    sacando: totalSacando,
    pago: totalPago,
    total: vivos.reduce((t, r) => t + r.parteDoProfissional, 0),
    // Saques (pedidos e pagos) que passam do que já foi liberado: não deveria existir; a tela avisa.
    excedente: pago + sacando,
    proximaLiberacao,
    situacoes,
  };
}

/** A situação de um recebimento hoje (veja saldoDeRecebimentos). */
export function situacaoDoRecebimento(recebimento, recebimentos, saques, hoje) {
  const s = saldoDeRecebimentos(recebimentos, saques, hoje).situacoes.get(recebimento && recebimento.id);
  return s ? s.situacao : null;
}

// ───────────────────────── chave Pix ─────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function soDigitos(texto) {
  return String(texto || '').replace(/\D/g, '');
}

/**
 * Confere só o FORMATO da chave Pix (o app não confere se ela existe nem de quem é).
 * CPF: 11 algarismos; CNPJ: 14; e-mail; telefone: DDD e número (10 ou 11 algarismos, com ou sem +55); aleatória: o
 * formato 8-4-4-4-12. Sem o tipo, o app descobre; 11 algarismos sem pontuação pode ser CPF ou telefone: pede o tipo.
 * @param {string} valor
 * @param {string} [tipo] um de TIPOS_DE_CHAVE_PIX
 * @returns {{ok: boolean, tipo: string|null, chave: string, texto: string}} chave: normalizada (CPF e CNPJ só com
 *   algarismos, telefone como +55DDNNNNNNNNN, e-mail em minúsculas)
 */
export function validarChavePix(valor, tipo) {
  const bruto = String(valor ?? '').trim();
  const nao = (texto) => ({ ok: false, tipo: tipo || null, chave: '', texto });
  if (!bruto) return nao('Escreva a chave Pix.');
  if (bruto.length > 80) return nao('A chave Pix está grande demais.');
  let t = tipo;
  if (t !== undefined && t !== null && !TIPOS_DE_CHAVE_PIX.includes(t)) return nao('Escolha o tipo da chave Pix.');
  const digitos = soDigitos(bruto);
  if (!t) {
    if (bruto.includes('@')) t = 'email';
    else if (UUID.test(bruto)) t = 'aleatoria';
    else if (/^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(bruto)) t = 'cpf';
    else if (/^\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}$/.test(bruto) || digitos.length === 14) t = 'cnpj';
    else if (/^\+|\(/.test(bruto) || digitos.length === 10 || digitos.length === 13 || digitos.length === 12) t = 'telefone';
    else if (digitos.length === 11) return nao('Diga se a chave é CPF ou telefone.');
    else return nao('A chave Pix não está num formato conhecido (CPF, CNPJ, e-mail, telefone ou chave aleatória).');
  }
  if (t === 'cpf') {
    return /^[\d.\-\s]+$/.test(bruto) && digitos.length === 11 ? { ok: true, tipo: t, chave: digitos, texto: '' } : nao('O CPF tem 11 números.');
  }
  if (t === 'cnpj') {
    return /^[\d./\-\s]+$/.test(bruto) && digitos.length === 14 ? { ok: true, tipo: t, chave: digitos, texto: '' } : nao('O CNPJ tem 14 números.');
  }
  if (t === 'email') {
    return EMAIL.test(bruto) && bruto.length <= 77 ? { ok: true, tipo: t, chave: bruto.toLowerCase(), texto: '' } : nao('Confira o e-mail.');
  }
  if (t === 'telefone') {
    if (!/^[\d+()\-\s.]+$/.test(bruto)) return nao('Confira o telefone, com DDD.');
    const local = digitos.startsWith('55') && (digitos.length === 12 || digitos.length === 13) ? digitos.slice(2) : digitos;
    return local.length === 10 || local.length === 11 ? { ok: true, tipo: t, chave: `+55${local}`, texto: '' } : nao('Confira o telefone, com DDD.');
  }
  return UUID.test(bruto) ? { ok: true, tipo: 'aleatoria', chave: bruto.toLowerCase(), texto: '' } : nao('A chave aleatória tem o formato 00000000-0000-0000-0000-000000000000.');
}

/**
 * A chave Pix para a tela, nunca inteira: CPF "***.***.**0-00", CNPJ com só os 2 últimos algarismos à vista,
 * telefone "(**) *****-0000", e-mail "n***@exemplo.invalid", aleatória "0000…0000".
 * @param {string} chave a chave normalizada (validarChavePix)
 * @param {string} tipo
 * @returns {string}
 */
export function mascararChavePix(chave, tipo) {
  const c = String(chave || '');
  const d = soDigitos(c);
  if (tipo === 'cpf' && d.length === 11) return `***.***.**${d[8]}-${d.slice(9)}`;
  if (tipo === 'cnpj' && d.length === 14) return `**.***.***/****-${d.slice(12)}`;
  if (tipo === 'telefone' && d.length >= 4) return `(**) *****-${d.slice(-4)}`;
  if (tipo === 'email' && c.includes('@')) {
    const [nome, dominio] = c.split('@');
    return `${nome.slice(0, 1)}***@${dominio}`;
  }
  if (tipo === 'aleatoria' && c.length > 8) return `${c.slice(0, 4)}…${c.slice(-4)}`;
  return '***';
}

// ───────────────────────── saque ─────────────────────────

/**
 * O pedido de saque por Pix (simulado). Não grava nada.
 * @param {{id: string, profissional: string, valor: number, chave: string, tipo?: string}} pedido valor em centavos
 * @param {{recebimentos: object[], saques: object[], hoje: string, quando?: string}} contexto quando: o instante do
 *   pedido (js/tempo.js), guardado em pedidoEm
 * @returns {{ok: boolean, erros: {campo: string, texto: string}[], saque: object|null, chave: string|null}} chave: a
 *   chave normalizada, para guardar na coleção 'chavesPix' (o saque leva só a chave mascarada)
 */
export function pedidoDeSaque(pedido, contexto = {}) {
  const erros = [];
  const saldo = saldoDeRecebimentos(contexto.recebimentos, contexto.saques, contexto.hoje);
  const valor = pedido && pedido.valor;
  if (!pedido || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(String(pedido.id || ''))) erros.push({ campo: 'id', texto: 'O saque precisa de um id.' });
  if (!pedido || !pedido.profissional) erros.push({ campo: 'profissional', texto: 'O saque precisa do cadastro de profissional.' });
  if (!Number.isSafeInteger(valor) || valor <= 0) erros.push({ campo: 'valor', texto: 'Escreva o valor do saque.' });
  else if (valor > saldo.disponivel) erros.push({ campo: 'valor', texto: saldo.disponivel > 0 ? 'O valor passa do que está disponível para saque.' : 'Ainda não há valor disponível para saque.' });
  const chave = validarChavePix(pedido && pedido.chave, pedido && pedido.tipo);
  if (!chave.ok) erros.push({ campo: 'chave', texto: chave.texto });
  if (erros.length) return { ok: false, erros, saque: null, chave: null };
  return {
    ok: true,
    erros,
    chave: chave.chave,
    saque: {
      id: pedido.id,
      profissional: pedido.profissional,
      valor,
      tipoDaChave: chave.tipo,
      chaveMascarada: mascararChavePix(chave.chave, chave.tipo),
      situacao: 'pedido',
      pedidoEm: contexto.quando || contexto.hoje || null,
      pagoEm: null,
      simulado: true,
    },
  };
}

/** O saque marcado como pago (simulação: o dinheiro de verdade depende do servidor). */
export function marcarSaquePago(saque, quando) {
  if (!saque || saque.situacao !== 'pedido') return null;
  return { ...saque, situacao: 'pago', pagoEm: quando || null, simulado: true };
}
