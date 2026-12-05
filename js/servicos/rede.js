// Serviço Rede: lojas credenciadas, profissionais e contadores da rede.
// NESTA ENTREGA É SIMULAÇÃO: os cadastros vêm de dados/rede-exemplo.json, com nomes claramente
// fictícios e SEM telefone. Para eles não existe botão de WhatsApp, só "simular resposta".
// A interface está descrita em docs/interfaces.md.

export const simulado = true;

let pronto = null;

function carregar() {
  if (!pronto) {
    pronto = fetch(new URL('../../dados/rede-exemplo.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((d) => ({
        lojas: Array.isArray(d.lojas) ? d.lojas : [],
        profissionais: Array.isArray(d.profissionais) ? d.profissionais : [],
        contadores: Array.isArray(d.contadores) ? d.contadores : [],
      }));
  }
  return pronto;
}

// Cadastro de exemplo nunca tem contato, venha o que vier no arquivo.
function semContato(cadastro) {
  const limpo = { ...cadastro, exemplo: true };
  for (const campo of ['whatsapp', 'telefone', 'celular', 'email', 'cnpj', 'cpf', 'endereco']) {
    if (Object.hasOwn(limpo, campo)) limpo[campo] = '';
  }
  return limpo;
}

/**
 * Lojas credenciadas de exemplo perto da obra.
 * @param {{categoria?: string, raioKm?: number}} [filtro] a distância de cada loja é um número fixo do arquivo
 * @returns {Promise<object[]>} cada loja no formato de "fornecedores": origem 'credenciado', whatsapp '', exemplo true
 */
export async function lojas(filtro = {}) {
  const { lojas: todas } = await carregar();
  return todas
    .filter((l) => !filtro.categoria || (Array.isArray(l.categorias) && l.categorias.includes(filtro.categoria)))
    .filter((l) => typeof filtro.raioKm !== 'number' || typeof l.distanciaKm !== 'number' || l.distanciaKm <= filtro.raioKm)
    .map((l) => ({ ...semContato(l), whatsapp: '', origem: 'credenciado' }))
    .sort((a, b) => (a.distanciaKm ?? 0) - (b.distanciaKm ?? 0));
}

/**
 * Profissionais de exemplo da rede.
 * @param {{papel?: string}} [filtro] 'engenheiro' | 'arquiteto' | 'paisagista' | 'construtor' | 'executor'
 */
export async function profissionais(filtro = {}) {
  const { profissionais: todos } = await carregar();
  return todos.filter((p) => !filtro.papel || p.papel === filtro.papel).map(semContato);
}

/** Contadores de exemplo da rede ("falar com um contador"). */
export async function contadores() {
  const { contadores: todos } = await carregar();
  return todos.map(semContato);
}
