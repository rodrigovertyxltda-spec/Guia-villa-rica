// Serviço IA: leitura de nota, de foto e de projeto, planta 3D e vídeo.
// NESTA ENTREGA É SIMULAÇÃO: o app não lê nada sozinho. A pessoa preenche à mão,
// e a sugestão de avanço da foto segue uma regra simples.
// A interface está descrita em docs/interfaces.md.

export const simulado = true;

const ILUSTRACAO = new URL('../../icons/ilustracao-exemplo.svg', import.meta.url).href;

/**
 * Lê os dados de uma nota fiscal a partir da foto.
 * Simulação: não lê; devolve os campos vazios para a pessoa preencher.
 * @returns {Promise<{ok: boolean, simulado: true, campos: {numero: string, cnpj: string, data: string, valor: number|null}, aviso: string}>}
 */
export async function lerNota() {
  return { ok: false, simulado: true, campos: { numero: '', cnpj: '', data: '', valor: null }, aviso: 'Preencha os dados da nota à mão.' };
}

/**
 * Sugere o avanço de uma etapa a partir da foto.
 * Simulação: último percentual mais 10 pontos, até 90. Só a "foto de conclusão" leva a 100.
 * @param {number} ultimoPercentual percentual atual da etapa (0 a 100)
 * @returns {number} percentual sugerido
 */
export function sugerirAvanco(ultimoPercentual) {
  const atual = Math.max(0, Math.min(100, Math.round(Number(ultimoPercentual) || 0)));
  return Math.max(atual, Math.min(90, atual + 10));
}

/**
 * Lê um projeto (PDF, DWG ou imagem) e propõe as mudanças da revisão.
 * Simulação: não lê; o profissional monta a revisão à mão.
 * @returns {Promise<{ok: boolean, simulado: true, mudancas: object[], aviso: string}>}
 */
export async function lerProjeto() {
  return { ok: false, simulado: true, mudancas: [], aviso: 'Monte a revisão à mão.' };
}

/**
 * Gera a planta 3D da obra. Simulação: devolve uma imagem de exemplo.
 * @returns {Promise<{simulado: true, exemplo: true, imagem: string, legenda: string}>}
 */
export async function planta3d() {
  return { simulado: true, exemplo: true, imagem: ILUSTRACAO, legenda: 'ilustração de exemplo' };
}

/**
 * Gera o vídeo da obra. Simulação: devolve uma imagem de exemplo.
 * @returns {Promise<{simulado: true, exemplo: true, imagem: string, legenda: string}>}
 */
export async function video() {
  return { simulado: true, exemplo: true, imagem: ILUSTRACAO, legenda: 'ilustração de exemplo' };
}
