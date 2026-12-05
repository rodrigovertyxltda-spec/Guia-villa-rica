// Dinheiro em centavos inteiros, quantidades e percentuais.
// Nada aqui usa navegador: roda igual no Node e na tela.

/**
 * Arredonda para inteiro, com meio para longe do zero, tirando antes o ruído
 * de ponto flutuante (2,675 × 100 vira 268, e não 267).
 * O ruído é tirado guardando pelo menos 4 casas depois da vírgula: com um número fixo de 12
 * algarismos, valor acima de R$ 10 milhões ficava com 2 casas só e o meio centavo era arredondado
 * duas vezes (66.270,662 × 221,79 dava 1 centavo a mais).
 * @param {number} valor
 * @returns {number}
 */
export function arredondar(valor) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return 0;
  const inteiros = Math.abs(valor) >= 1 ? Math.floor(Math.log10(Math.abs(valor))) + 1 : 1;
  const limpo = Number(valor.toPrecision(Math.min(15, Math.max(12, inteiros + 4))));
  return limpo < 0 ? -Math.round(-limpo) : Math.round(limpo);
}

const MILHAR = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/;
const SIMPLES = /^\d+(,\d{1,2})?$/;
const SO_DECIMAL = /^,\d{1,2}$/;
const PONTO_DECIMAL = /^\d+\.\d{1,2}$/;

/**
 * Lê um valor em reais escrito à moda brasileira e devolve centavos inteiros.
 * Aceita "1.234,56", "R$ 1.234,56", "150", "150,5", ",50" e também "12.50"
 * (ponto como decimal quando não forma grupo de milhar). Número é lido como reais.
 * Devolve null quando o texto não é um valor em dinheiro.
 * @param {string|number|null|undefined} entrada
 * @returns {number|null}
 */
export function paraCentavos(entrada) {
  if (typeof entrada === 'number') {
    return Number.isFinite(entrada) ? arredondar(entrada * 100) : null;
  }
  if (typeof entrada !== 'string') return null;
  let texto = entrada.replace(/[\s ]/g, '').replace(/^R\$/i, '');
  let sinal = 1;
  if (texto.startsWith('-')) {
    sinal = -1;
    texto = texto.slice(1).replace(/^R\$/i, '');
  }
  if (texto === '') return null;
  let inteiro;
  let decimal;
  if (MILHAR.test(texto) || SIMPLES.test(texto) || SO_DECIMAL.test(texto)) {
    const [antes, depois = ''] = texto.split(',');
    inteiro = antes.replace(/\./g, '');
    decimal = depois;
  } else if (PONTO_DECIMAL.test(texto)) {
    [inteiro, decimal] = texto.split('.');
  } else {
    return null;
  }
  const centavos = Number(inteiro || '0') * 100 + Number((decimal + '00').slice(0, 2));
  if (!Number.isSafeInteger(centavos)) return null;
  return centavos === 0 ? 0 : sinal * centavos;
}

function agruparMilhar(digitos) {
  return digitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * "1.234,56" (sem o símbolo). Devolve '' se o valor não for número.
 * @param {number|null|undefined} centavos
 * @returns {string}
 */
export function formatarValor(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return '';
  const inteiro = arredondar(centavos);
  const absoluto = Math.abs(inteiro);
  const reais = agruparMilhar(String(Math.trunc(absoluto / 100)));
  const resto = String(absoluto % 100).padStart(2, '0');
  return `${inteiro < 0 ? '-' : ''}${reais},${resto}`;
}

/**
 * "R$ 1.234,56". Negativo sai como "-R$ 10,00". Devolve '' se não for número.
 * @param {number|null|undefined} centavos
 * @returns {string}
 */
export function formatarReais(centavos) {
  const texto = formatarValor(centavos);
  if (texto === '') return '';
  return texto.startsWith('-') ? `-R$ ${texto.slice(1)}` : `R$ ${texto}`;
}

/**
 * Valor para célula de planilha: "1234,56" (vírgula decimal, sem ponto de milhar).
 * @param {number|null|undefined} centavos
 * @returns {string}
 */
export function valorParaCsv(centavos) {
  return formatarValor(centavos).replace(/\./g, '');
}

/**
 * Soma valores em centavos. Ignora null e undefined.
 * @param {Array<number|null|undefined>} valores
 * @returns {number}
 */
export function somar(valores) {
  let total = 0;
  for (const valor of valores || []) {
    if (typeof valor === 'number' && Number.isFinite(valor)) total += arredondar(valor);
  }
  return total;
}

// R$ 10 milhões, em centavos: daqui para cima `vezes` faz a conta em inteiros.
const GRANDE = 1e9;

/**
 * Quantidade (pode ter casas decimais) vezes um preço em centavos.
 * @param {number} quantidade
 * @param {number} centavos
 * @returns {number} centavos inteiros
 */
export function vezes(quantidade, centavos) {
  const q = Number(quantidade);
  const c = Number(centavos);
  // Valor grande: a conta é feita em inteiros (quantidade em milionésimos × centavos), que não perde casa.
  // Abaixo de R$ 10 milhões o caminho comum já é exato.
  if (Math.abs(q * c) >= GRANDE && Number.isSafeInteger(c)) {
    const milionesimos = Math.round(q * 1e6);
    if (Number.isSafeInteger(milionesimos) && Math.abs(q * 1e6 - milionesimos) < 1e-3) {
      const produto = BigInt(milionesimos) * BigInt(c);
      const positivo = produto < 0n ? -produto : produto;
      const inteiro = positivo / 1000000n + (positivo % 1000000n >= 500000n ? 1n : 0n);
      const centavosInteiros = Number(produto < 0n ? -inteiro : inteiro);
      if (Number.isSafeInteger(centavosInteiros)) return centavosInteiros;
    }
  }
  return arredondar(q * c);
}

/**
 * Parte de um valor: porcento(80000, 70) → 56000.
 * @param {number} centavos
 * @param {number} pontos percentual de 0 a 100 (aceita decimais)
 * @returns {number}
 */
export function porcento(centavos, pontos) {
  return arredondar((Number(centavos) * Number(pontos)) / 100);
}

/**
 * Divide um total em partes proporcionais aos pesos, sem perder nem criar centavo.
 * Pesos todos zero: partes iguais.
 * @param {number} total centavos
 * @param {number[]} pesos
 * @returns {number[]} partes inteiras que somam exatamente o total
 */
export function repartir(total, pesos) {
  const n = (pesos || []).length;
  if (n === 0) return [];
  const inteiro = arredondar(total);
  let usados = pesos.map((p) => (typeof p === 'number' && p > 0 ? p : 0));
  let soma = usados.reduce((a, b) => a + b, 0);
  if (soma === 0) {
    usados = pesos.map(() => 1);
    soma = n;
  }
  const sinal = inteiro < 0 ? -1 : 1;
  const absoluto = Math.abs(inteiro);
  const exatas = usados.map((p) => (absoluto * p) / soma);
  const partes = exatas.map((e) => Math.floor(Number(e.toPrecision(12))));
  let falta = absoluto - partes.reduce((a, b) => a + b, 0);
  const ordem = exatas
    .map((e, i) => ({ i, resto: e - partes[i] }))
    .sort((a, b) => b.resto - a.resto || a.i - b.i);
  for (let k = 0; falta > 0; k = (k + 1) % n) {
    partes[ordem[k].i] += 1;
    falta -= 1;
  }
  return partes.map((p) => (p === 0 ? 0 : sinal * p));
}

/**
 * Lê uma quantidade escrita à moda brasileira: "2,5", "1.234,5", "10".
 * Também aceita "2.5" (ponto como decimal quando não forma grupo de milhar).
 * @param {string|number|null|undefined} entrada
 * @returns {number|null}
 */
export function lerQuantidade(entrada) {
  if (typeof entrada === 'number') return Number.isFinite(entrada) ? entrada : null;
  if (typeof entrada !== 'string') return null;
  const texto = entrada.replace(/[\s ]/g, '');
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(texto) || /^\d+(,\d+)?$/.test(texto) || /^,\d+$/.test(texto)) {
    return Number(texto.replace(/\./g, '').replace(',', '.'));
  }
  if (/^\d+\.\d+$/.test(texto)) return Number(texto);
  return null;
}

/**
 * Quantidade para a tela: 1234.5 → "1.234,5"; 10 → "10". Corta zeros à direita.
 * @param {number|null|undefined} quantidade
 * @param {number} [casas] máximo de casas decimais
 * @returns {string}
 */
export function formatarQuantidade(quantidade, casas = 2) {
  if (typeof quantidade !== 'number' || !Number.isFinite(quantidade)) return '';
  const fator = 10 ** casas;
  const arredondado = arredondar(quantidade * fator) / fator;
  const [inteiro, decimal = ''] = Math.abs(arredondado).toFixed(casas).split('.');
  const limpo = decimal.replace(/0+$/, '');
  const sinal = arredondado < 0 ? '-' : '';
  return `${sinal}${agruparMilhar(inteiro)}${limpo ? `,${limpo}` : ''}`;
}

/**
 * Quantidade para célula de planilha: "1234,5".
 * @param {number|null|undefined} quantidade
 * @param {number} [casas]
 * @returns {string}
 */
export function quantidadeParaCsv(quantidade, casas = 2) {
  return formatarQuantidade(quantidade, casas).replace(/\./g, '');
}

/**
 * "40%". Devolve '' se não for número.
 * @param {number|null|undefined} pontos
 * @returns {string}
 */
export function formatarPercentual(pontos) {
  if (typeof pontos !== 'number' || !Number.isFinite(pontos)) return '';
  return `${formatarQuantidade(pontos, 2)}%`;
}

/**
 * Mantém um percentual entre 0 e 100.
 * @param {number} pontos
 * @returns {number}
 */
export function limitarPercentual(pontos) {
  const numero = Number(pontos);
  if (!Number.isFinite(numero)) return 0;
  return Math.min(100, Math.max(0, numero));
}
