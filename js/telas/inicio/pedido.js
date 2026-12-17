// O pedido que a barra (ou a folha "Anexar") deixa para a tela inicial simples: 'quanto-custa' (a calculadora) ou
// 'comecar' (o caminho "Começar minha obra"). Módulo folha: a barra e a tela inicial usam sem importar uma à outra.
// Também guarda a intenção da folha "Anexar" sem obra (foto, nota, projeto): depois de criar a obra, o Resumo dela
// oferece continuar ("Anexar a foto agora").
// E o destino da estimativa (estimativa primeiro, js/nucleo/fase.js): quem tocou em "Ver a planta e o 3D" no resultado
// da calculadora passa pela conferência e, criada a estimativa, cai na planta (ou no 3D) dela, não na tela Estimativa.

let pedido = null;
let intencao = null;
let destinoDaEstimativa = '';
let fraseDoDestino = '';
let estimativaMontada = false;

/** A pessoa tem obra de verdade? (a sua, fora a de exemplo, ou uma em que trabalha) */
export function temObraDeVerdade({ minhas = [], trabalho = [] } = {}) {
  return minhas.some((o) => o && !o.exemplo) || trabalho.length > 0;
}

/** Deixa o pedido e avisa a tela inicial aberta (que se refaz). */
export function pedirAoInicio(qual) {
  pedido = qual === 'comecar' || qual === 'quanto-custa' ? qual : null;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('inicio-pedido'));
}

/** O pedido que está esperando (e o tira). */
export function tirarPedidoDoInicio() {
  const p = pedido;
  pedido = null;
  return p;
}

/** A intenção da folha "Anexar" sem obra: 'foto', 'nota' ou 'projeto'. */
export function guardarIntencaoDeAnexar(valor) {
  intencao = ['foto', 'nota', 'projeto'].includes(valor) ? valor : null;
}

/** A intenção guardada (e a tira). */
export function tirarIntencaoDeAnexar() {
  const i = intencao;
  intencao = null;
  return i;
}

/** A intenção guardada, sem tirar. */
export function intencaoDeAnexar() {
  return intencao;
}

/** Os destinos que a calculadora pode pedir: o fim do endereço da obra ('obra-<id>-planta', 'obra-<id>-planta-3d'). */
export const DESTINOS_DA_ESTIMATIVA = Object.freeze(['planta', 'planta-3d']);

/**
 * Guarda para onde ir depois de criar a estimativa: 'planta', 'planta-3d' ou '' (a própria tela Estimativa). Qualquer
 * outro valor limpa. Fica só na memória desta abertura do app, como a intenção de anexar.
 * Com `frase` (a frase do rascunho que a calculadora deixou para a conferência), o destino vale só para a estimativa
 * dessa frase: quem desiste na conferência e depois monta outra estimativa (por outra frase, pelo "Detalhar a obra",
 * pela barra) não cai na planta sem ter pedido.
 * @param {string} valor
 * @param {string} [frase]
 */
export function guardarDestinoDaEstimativa(valor, frase = '') {
  destinoDaEstimativa = DESTINOS_DA_ESTIMATIVA.includes(valor) ? valor : '';
  fraseDoDestino = destinoDaEstimativa && typeof frase === 'string' ? frase : '';
}

/**
 * O destino guardado ('planta', 'planta-3d' ou ''), e o tira. O destino guardado com uma frase só sai para quem
 * entrega a mesma frase; para outra (ou nenhuma), '' (e o destino some do mesmo jeito).
 * @param {string} [frase] a frase do rascunho que virou a estimativa
 */
export function tirarDestinoDaEstimativa(frase = '') {
  const d = !fraseDoDestino || fraseDoDestino === frase ? destinoDaEstimativa : '';
  destinoDaEstimativa = '';
  fraseDoDestino = '';
  return d;
}

/**
 * A conferência acabou de montar uma estimativa (estimativa primeiro): a conta que a calculadora da tela inicial
 * guardava virou a estimativa. A tela inicial lê na próxima vez que abre (tirarEstimativaMontada) e recolhe a
 * calculadora, limpa, para a conta antiga não ficar aberta embaixo da estimativa pronta.
 */
export function anotarEstimativaMontada() {
  estimativaMontada = true;
}

/** Uma estimativa foi montada desde a última vez que a tela inicial abriu? (e esquece) */
export function tirarEstimativaMontada() {
  const montada = estimativaMontada;
  estimativaMontada = false;
  return montada;
}
