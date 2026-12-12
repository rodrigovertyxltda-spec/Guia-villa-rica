// O pedido que a barra (ou a folha "Anexar") deixa para a tela inicial simples: 'quanto-custa' (a calculadora) ou
// 'comecar' (o caminho "Começar minha obra"). Módulo folha: a barra e a tela inicial usam sem importar uma à outra.
// Também guarda a intenção da folha "Anexar" sem obra (foto, nota, projeto): depois de criar a obra, o Resumo dela
// oferece continuar ("Anexar a foto agora").

let pedido = null;
let intencao = null;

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
