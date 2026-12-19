// Nível do terreno (pedido do dono, 19/12/2026: "vamos criar a ferramenta de nível: pedimos a medida ou auxilia a
// pessoa a fazer"). Mede o desnível do lote para a estimativa de terraplenagem, por três caminhos:
//   'digitado'  a pessoa já sabe o desnível (metros, de 0 a 10);
//   'celular'   o sensor de inclinação do celular deitado numa tábua reta (média de 3 medidas, com calibração);
//   'mangueira' a mangueira de nível (do chão até a água no ponto alto e no ponto baixo, em centímetros).
// Depois guarda a área (frente × fundo), o desnível e como a pessoa quer deixar o lote, e dá o volume aproximado de
// corte e de aterro. Quem faz a conta é o app, aqui. Sem DOM e sem relógio: roda também no Node.
//
// AS CONTAS (lote com caimento igual, de um lado para o outro):
// - Celular: o ângulo é o "beta" do DeviceOrientationEvent (o celular deitado, no sentido do comprimento: o beta é a
//   inclinação do eixo comprido em relação ao chão reto, em graus). Cada medida é a média das leituras de ~1,5 s.
//   Desnível = comprimento × tan(ângulo médio das 3 medidas).
// - Calibração: o mesmo ponto da tábua, medido com o celular num sentido (ida) e virado 180° (volta). Se o aparelho tem
//   um erro fixo e, a ida lê θ + e e a volta lê −θ + e. A metade da diferença, (ida − volta) ÷ 2, é o ângulo de
//   verdade; a metade da soma, (ida + volta) ÷ 2, é o erro do aparelho, que passa a ser descontado de toda medida.
// - Margem do celular: o sensor de um celular comum erra perto de 0,9° sem calibrar (uns 40 cm em 25 m) e perto de
//   0,5° calibrado. A tela mostra "pode errar uns X cm em Y m" com a conta comprimento × tan(margem).
// - Volume, "nivelar no meio": a linha de corte passa no meio do caimento; corta-se um triângulo e aterra-se o outro.
//   Corte ≈ aterro ≈ área × desnível ÷ 4.
// - Volume, "na altura da rua": o lote inteiro vai para a altura da frente (a rua). Volume ≈ área × desnível ÷ 2: é
//   corte se o fundo fica acima da rua e aterro se fica abaixo.
// Não entram: empolamento da terra, muro de arrimo, talude, compactação. O preço não sai daqui (vem do motor de
// estimativa, depois).
//
// O RESULTADO (o que a tela guarda e o integrador lê): veja montarResultado.

/** Limites do que a pessoa digita. */
export const LIMITES = Object.freeze({
  desnivelMaximo: 10, // m
  ladoMinimo: 1, // m (frente, fundo e o comprimento medido)
  ladoMaximo: 500, // m
  anguloMaximo: 30, // graus: acima disso a tábua não está deitada no chão (ou o celular está em pé)
  mangueiraMaxima: 1000, // cm, do chão até a água
});

/** Quantas medidas com o celular (em pontos diferentes do caminho) entram na média. */
export const MEDIDAS_DO_CELULAR = 3;

/** Quanto tempo (ms) cada medida junta leituras do sensor. */
export const TEMPO_DA_MEDIDA_MS = 1500;

/** Menos leituras que isto numa medida: o sensor não respondeu direito. */
export const LEITURAS_MINIMAS = 5;

/** Tremendo: desvio padrão das leituras acima disto (graus) ou distância entre a maior e a menor acima de TREMOR_AMPLITUDE. */
export const TREMOR_DESVIO = 0.35;
export const TREMOR_AMPLITUDE = 1.5;

/** Margem do celular, em graus (sem calibrar e calibrado). */
export const MARGEM_SEM_CALIBRAR = 0.9;
export const MARGEM_CALIBRADO = 0.5;

/** Desnível acima disto (m): o aviso do muro de arrimo. */
export const DESNIVEL_DO_ARRIMO = 2;

/** Os textos curtos dos avisos (a tela mostra como estão). */
export const AVISOS = Object.freeze({
  arrimo: 'Com esse desnível quase sempre precisa de muro de arrimo: procure um engenheiro.',
  pedra: 'Terreno com pedra pede máquina e jeito próprio de tirar: procure um profissional antes de fechar o preço.',
});

export const METODOS = Object.freeze(['digitado', 'celular', 'mangueira']);
export const JEITOS = Object.freeze(['meio', 'rua']);

const RAD = Math.PI / 180;
const finito = (n) => typeof n === 'number' && Number.isFinite(n);
const arredondar = (n, casas = 2) => {
  const f = 10 ** casas;
  return Math.round(n * f) / f;
};

/** Média de uma lista de números (ignora o que não é número). null quando não sobra nenhum. */
export function media(lista) {
  const ns = (Array.isArray(lista) ? lista : []).filter(finito);
  if (!ns.length) return null;
  return ns.reduce((s, n) => s + n, 0) / ns.length;
}

/**
 * O ângulo do eixo comprido do celular, em graus, de um evento deviceorientation ({ beta, gamma }). Positivo quando a
 * parte de cima do celular está mais alta. null quando o evento não tem o beta ou o celular está de cabeça para baixo.
 */
export function anguloDoEvento(evento) {
  const beta = evento ? evento.beta : null;
  if (!finito(beta)) return null;
  if (Math.abs(beta) > 90) return null; // tela virada para baixo
  return beta;
}

/**
 * Resume as leituras de uma medida (~1,5 s): média, desvio padrão, amplitude e se estava tremendo.
 * @param {number[]} leituras graus
 * @returns {{ok: boolean, angulo: number|null, desvio: number, amplitude: number, quantas: number, tremendo: boolean,
 *   erro?: 'sem-leitura'|'pouca-leitura'|'muito-inclinado'}}
 */
export function resumoDasLeituras(leituras) {
  const ns = (Array.isArray(leituras) ? leituras : []).filter(finito);
  const quantas = ns.length;
  if (!quantas) return { ok: false, angulo: null, desvio: 0, amplitude: 0, quantas, tremendo: false, erro: 'sem-leitura' };
  const m = media(ns);
  const desvio = Math.sqrt(ns.reduce((s, n) => s + (n - m) ** 2, 0) / quantas);
  const amplitude = Math.max(...ns) - Math.min(...ns);
  const tremendo = desvio > TREMOR_DESVIO || amplitude > TREMOR_AMPLITUDE;
  const base = { angulo: m, desvio, amplitude, quantas, tremendo };
  if (quantas < LEITURAS_MINIMAS) return { ...base, ok: false, erro: 'pouca-leitura' };
  if (Math.abs(m) > LIMITES.anguloMaximo) return { ...base, ok: false, erro: 'muito-inclinado' };
  return { ...base, ok: !tremendo };
}

/**
 * Calibração pela tábua virada: ida (o celular num sentido) e volta (virado 180°, no mesmo lugar).
 * @returns {{ok: boolean, erro: number|null, angulo: number|null}} erro: o erro do aparelho (graus), a descontar
 */
export function calibrar(ida, volta) {
  if (!finito(ida) || !finito(volta)) return { ok: false, erro: null, angulo: null };
  const erro = (ida + volta) / 2;
  // Mais de 5° de erro: não é erro do aparelho, a tábua ou o celular mudaram de lugar entre as duas medidas.
  if (Math.abs(erro) > 5) return { ok: false, erro: null, angulo: null };
  return { ok: true, erro, angulo: (ida - volta) / 2 };
}

/** O ângulo com o erro do aparelho descontado (sem calibração, o mesmo ângulo). */
export function corrigir(angulo, erroDoAparelho) {
  if (!finito(angulo)) return null;
  return finito(erroDoAparelho) ? angulo - erroDoAparelho : angulo;
}

/** Desnível (m, sempre positivo) de um comprimento (m) com um ângulo (graus). null fora dos limites. */
export function desnivelPeloAngulo(comprimento, anguloGraus) {
  if (!finito(comprimento) || comprimento < LIMITES.ladoMinimo || comprimento > LIMITES.ladoMaximo) return null;
  if (!finito(anguloGraus) || Math.abs(anguloGraus) > LIMITES.anguloMaximo) return null;
  return comprimento * Math.tan(Math.abs(anguloGraus) * RAD);
}

/** Quanto o celular pode errar (m) nesse comprimento. */
export function margemDoCelular(comprimento, calibrado = false) {
  if (!finito(comprimento) || comprimento <= 0) return null;
  return comprimento * Math.tan((calibrado ? MARGEM_CALIBRADO : MARGEM_SEM_CALIBRAR) * RAD);
}

/** Centímetros arredondados de 5 em 5 (no mínimo 5): "uns 40 cm". */
export function cmDeCincoEmCinco(metros) {
  if (!finito(metros)) return null;
  return Math.max(5, Math.round((metros * 100) / 5) * 5);
}

/** Ângulo abaixo disto (graus) conta como "reto": não diz para que lado o celular estava. */
export const QUASE_RETO = 0.5;

/**
 * Alguma medida ficou com o celular virado ao contrário? (uma inclinada para um lado e outra para o outro, as duas
 * acima de QUASE_RETO). A média de sentidos misturados não vale.
 */
export function sentidosMisturados(medidas) {
  const ns = (Array.isArray(medidas) ? medidas : []).filter(finito);
  return ns.some((n) => n > QUASE_RETO) && ns.some((n) => n < -QUASE_RETO);
}

/**
 * A conta inteira do celular: as medidas (graus, já resumidas), o erro do aparelho (ou null) e o comprimento (m).
 * @returns {{ok: boolean, angulo?: number, desnivel?: number, margem?: number, margemCm?: number, calibrado?: boolean,
 *   erro?: 'poucas-medidas'|'comprimento'|'sentidos'|'angulo'|'desnivel-alto'}}
 */
export function desnivelDoCelular({ medidas, erroDoAparelho = null, comprimento }) {
  const ns = (Array.isArray(medidas) ? medidas : []).filter(finito);
  if (ns.length < MEDIDAS_DO_CELULAR) return { ok: false, erro: 'poucas-medidas' };
  if (!finito(comprimento) || comprimento < LIMITES.ladoMinimo || comprimento > LIMITES.ladoMaximo) return { ok: false, erro: 'comprimento' };
  if (sentidosMisturados(ns.map((n) => corrigir(n, erroDoAparelho)))) return { ok: false, erro: 'sentidos' };
  const angulo = corrigir(media(ns), erroDoAparelho);
  const d = desnivelPeloAngulo(comprimento, angulo);
  if (d === null) return { ok: false, erro: 'angulo' };
  const calibrado = finito(erroDoAparelho);
  const margem = margemDoCelular(comprimento, calibrado);
  if (d > LIMITES.desnivelMaximo) return { ok: false, erro: 'desnivel-alto', desnivel: d };
  return { ok: true, angulo, desnivel: d, margem, margemCm: cmDeCincoEmCinco(margem), calibrado };
}

/**
 * Mangueira de nível: do chão até a água no ponto alto e no ponto baixo (cm). Desnível = baixo − alto (m).
 * @returns {{ok: boolean, desnivel?: number, erro?: 'campos'|'invertido'|'desnivel-alto'}}
 */
export function desnivelDaMangueira(altoCm, baixoCm) {
  const dentro = (n) => finito(n) && n >= 0 && n <= LIMITES.mangueiraMaxima;
  if (!dentro(altoCm) || !dentro(baixoCm)) return { ok: false, erro: 'campos' };
  const d = (baixoCm - altoCm) / 100;
  if (d < 0) return { ok: false, erro: 'invertido' };
  if (d > LIMITES.desnivelMaximo) return { ok: false, erro: 'desnivel-alto' };
  return { ok: true, desnivel: d };
}

/** Desnível digitado (m): de 0 a 10. null fora disso. */
export function desnivelValido(n) {
  return finito(n) && n >= 0 && n <= LIMITES.desnivelMaximo ? n : null;
}

/** Lado do lote válido (m), ou null. */
export function ladoValido(n) {
  return finito(n) && n >= LIMITES.ladoMinimo && n <= LIMITES.ladoMaximo ? n : null;
}

/**
 * Volume aproximado de corte e de aterro (m³).
 * @param {{area: number, desnivel: number, como: 'meio'|'rua', fundoFica?: 'acima'|'abaixo'}} o
 * @returns {{cortaM3: number, aterroM3: number}|null}
 */
export function volumes({ area, desnivel, como, fundoFica }) {
  if (!finito(area) || area <= 0 || desnivelValido(desnivel) === null) return null;
  if (como === 'meio') {
    const v = (area * desnivel) / 4;
    return { cortaM3: v, aterroM3: v };
  }
  if (como === 'rua') {
    if (fundoFica !== 'acima' && fundoFica !== 'abaixo') return null;
    const v = (area * desnivel) / 2;
    return fundoFica === 'acima' ? { cortaM3: v, aterroM3: 0 } : { cortaM3: 0, aterroM3: v };
  }
  return null;
}

/** Os avisos que valem (chaves de AVISOS), na ordem. */
export function avisosDoTerreno({ desnivel, pedra = false }) {
  const lista = [];
  if (finito(desnivel) && desnivel > DESNIVEL_DO_ARRIMO) lista.push('arrimo');
  if (pedra === true) lista.push('pedra');
  return lista;
}

/**
 * O resultado guardado (chave local "goi-nivel-do-terreno"; o integrador lê este objeto):
 *   area      m² (frente × fundo), 2 casas
 *   desnivel  m, 2 casas
 *   como      'meio' (nivelar no meio) | 'rua' (na altura da rua)
 *   cortaM3   m³ de corte (terra que sai), 1 casa
 *   aterroM3  m³ de aterro (terra que entra), 1 casa
 *   metodo    'digitado' | 'celular' | 'mangueira'
 * e, a mais, para a tela voltar como estava: frente e fundo (m), fundoFica ('acima' | 'abaixo' | null, só com
 * como 'rua'), pedra (true | false), avisos (chaves de AVISOS) e versao (1).
 * @returns {{ok: true, resultado: object}|{ok: false, erro: 'frente'|'fundo'|'desnivel'|'como'|'fundo-fica'|'metodo'}}
 */
export function montarResultado({ frente, fundo, desnivel, como, fundoFica = null, metodo, pedra = false }) {
  if (ladoValido(frente) === null) return { ok: false, erro: 'frente' };
  if (ladoValido(fundo) === null) return { ok: false, erro: 'fundo' };
  if (desnivelValido(desnivel) === null) return { ok: false, erro: 'desnivel' };
  if (!JEITOS.includes(como)) return { ok: false, erro: 'como' };
  if (como === 'rua' && fundoFica !== 'acima' && fundoFica !== 'abaixo') return { ok: false, erro: 'fundo-fica' };
  if (!METODOS.includes(metodo)) return { ok: false, erro: 'metodo' };
  const area = frente * fundo;
  const v = volumes({ area, desnivel, como, fundoFica });
  return {
    ok: true,
    resultado: {
      area: arredondar(area, 2),
      desnivel: arredondar(desnivel, 2),
      como,
      cortaM3: arredondar(v.cortaM3, 1),
      aterroM3: arredondar(v.aterroM3, 1),
      metodo,
      frente: arredondar(frente, 2),
      fundo: arredondar(fundo, 2),
      fundoFica: como === 'rua' ? fundoFica : null,
      pedra: pedra === true,
      avisos: avisosDoTerreno({ desnivel, pedra }),
      versao: 1,
    },
  };
}

/** Lê de volta um resultado guardado (confere os campos); null quando não serve. */
export function resultadoGuardado(bruto) {
  if (!bruto || typeof bruto !== 'object') return null;
  const r = montarResultado({
    frente: bruto.frente, fundo: bruto.fundo, desnivel: bruto.desnivel, como: bruto.como,
    fundoFica: bruto.fundoFica, metodo: bruto.metodo, pedra: bruto.pedra,
  });
  return r.ok ? r.resultado : null;
}
