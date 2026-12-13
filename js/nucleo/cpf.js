// CPF: só a conta dos dígitos verificadores e a máscara. Regras puras (o app e o servidor usam as mesmas).
// O CPF serve só para dar os Tijolos do app grátis do cadastro uma vez por pessoa (modo servidor). O app não guarda o
// CPF; o servidor guarda só um código (HMAC) que não dá para ler de volta.
// Nenhum CPF de verdade aparece aqui nem nos testes (os testes sorteiam um CPF válido na hora).

/** Só os algarismos do que foi digitado (pontos, traço e espaços saem). */
export function soDigitos(texto) {
  return String(texto ?? '').replace(/\D/g, '');
}

/** Os dois dígitos verificadores dos 9 primeiros algarismos (texto com 9 dígitos). */
export function digitosVerificadores(nove) {
  const d = soDigitos(nove);
  if (d.length !== 9) return null;
  const conta = (base) => {
    let soma = 0;
    for (let i = 0; i < base.length; i += 1) soma += Number(base[i]) * (base.length + 1 - i);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  const primeiro = conta(d);
  const segundo = conta(d + primeiro);
  return `${primeiro}${segundo}`;
}

/**
 * O CPF normalizado (11 algarismos) se os dígitos verificadores conferem; senão null. Os 11 algarismos iguais
 * (000.000.000-00, 111...) passam na conta, mas não são CPF: null.
 * @param {string} texto o que a pessoa digitou (com ou sem pontuação)
 * @returns {string|null}
 */
export function normalizarCpf(texto) {
  const d = soDigitos(texto);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return null;
  return digitosVerificadores(d.slice(0, 9)) === d.slice(9) ? d : null;
}

/** O CPF confere? */
export function cpfValido(texto) {
  return normalizarCpf(texto) !== null;
}

/** Máscara enquanto digita: "000.000.000-00" (até 11 algarismos; o resto é cortado). */
export function mascararCpf(texto) {
  const d = soDigitos(texto).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/**
 * Como está o campo enquanto a pessoa digita: vazio, incompleto, confere ou não confere.
 * @returns {'vazio'|'incompleto'|'valido'|'invalido'}
 */
export function situacaoDoCpf(texto) {
  const d = soDigitos(texto);
  if (!d.length) return 'vazio';
  if (d.length < 11) return 'incompleto';
  return cpfValido(d) ? 'valido' : 'invalido';
}

/** A frase do app sobre o CPF (sem palavra de lei). */
export const TEXTO_DO_CPF = 'Usamos o CPF só para dar os 50 Tijolos grátis uma vez por pessoa.';

/** O que aparece quando o CPF não confere. */
export const TEXTO_DO_CPF_INVALIDO = 'Este CPF não confere. Veja se algum número ficou trocado.';

/** O que aparece quando o CPF já deu os Tijolos do app grátis em outra conta. */
export const TEXTO_DO_BONUS_JA_USADO = 'Este CPF já recebeu os Tijolos grátis do cadastro em outra conta. A conta funciona normalmente, só sem os grátis.';
