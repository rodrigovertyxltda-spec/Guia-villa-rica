// Serviço Rede: lojas credenciadas, profissionais e contadores da rede.
// NESTA ENTREGA É SIMULAÇÃO: os cadastros vêm de dados/rede-exemplo.json, com nomes claramente
// fictícios e SEM telefone. Para eles não existe botão de WhatsApp, só "simular resposta".
// A interface está descrita em docs/interfaces.md.
// Marco 6: a configuração da rede (dados/rede.json: formas de cobrar, consulta, referência), a lista de profissões
// (dados/profissoes.json), a busca e a referência anônima de preço. As regras ficam em js/nucleo/profissionais.js.

import { buscarProfissionais, referenciaDePrecos, perfilPublico } from '../nucleo/profissionais.js';

export const simulado = true;

/** O que a tela escreve junto da referência de preço sem servidor (a conta roda sobre os exemplos e o aparelho). */
export const TEXTO_DA_REFERENCIA_DE_EXEMPLO = 'referência de exemplo';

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
 * @param {{papel?: string, profissao?: string}} [filtro] papel: 'engenheiro' | 'arquiteto' | 'paisagista' | 'agronomo' |
 *   'construtor' | 'executor' | 'consultor'; profissao: id de dados/profissoes.json
 */
export async function profissionais(filtro = {}) {
  const { profissionais: todos } = await carregar();
  return todos
    .filter((p) => !filtro.papel || p.papel === filtro.papel)
    .filter((p) => !filtro.profissao || (Array.isArray(p.profissoes) && p.profissoes.includes(filtro.profissao)))
    .map(semContato);
}

/** Contadores de exemplo da rede ("falar com um contador"). */
export async function contadores() {
  const { contadores: todos } = await carregar();
  return todos.map(semContato);
}

// ───────────────────────── Marco 6: configuração, profissões, busca e referência ─────────────────────────

let configuracaoPronta = null;
let profissoesPronta = null;

/**
 * A configuração da rede (dados/rede.json): formasDeCobrar, consulta (duração, preço mínimo e máximo, meios de
 * pagamento, divisão, tolerância, cancelamento, dias para liberar, só Tijolos do app pagos), pedidoDeOrcamento e
 * referencia. Lida uma vez; sem o arquivo, a promessa falha (e a próxima chamada tenta de novo).
 * @returns {Promise<object>}
 */
export function configuracao() {
  if (!configuracaoPronta) {
    configuracaoPronta = fetch(new URL('../../dados/rede.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error(`configuração da rede: ${r.status}`);
        return r.json();
      })
      .catch((erro) => {
        configuracaoPronta = null;
        throw erro;
      });
  }
  return configuracaoPronta;
}

/**
 * A lista de profissões (dados/profissoes.json): { grupos, conselhos, profissoes: [{id, nome, grupo, conselho, papel,
 * formas, palavras}] }. Lida uma vez; sem o arquivo, a promessa falha.
 * @returns {Promise<object>}
 */
export function listaDeProfissoes() {
  if (!profissoesPronta) {
    profissoesPronta = fetch(new URL('../../dados/profissoes.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error(`lista de profissões: ${r.status}`);
        return r.json();
      })
      .catch((erro) => {
        profissoesPronta = null;
        throw erro;
      });
  }
  return profissoesPronta;
}

/**
 * Todos os cadastros que este aparelho conhece: os de exemplo (sem contato, exemplo: true) e os cadastros do próprio
 * aparelho que a tela passar (coleção 'profissionais').
 * @param {object[]} [proprios]
 * @returns {Promise<object[]>}
 */
export async function cadastrosDaRede(proprios = []) {
  const exemplos = await profissionais();
  const meus = (Array.isArray(proprios) ? proprios : []).filter((p) => p && !p.removido);
  return [...meus, ...exemplos];
}

/**
 * Busca na rede (veja buscarProfissionais em js/nucleo/profissionais.js), devolvendo o perfil que o cliente vê (sem
 * telefone, e-mail, CPF, CNPJ, endereço nem chave Pix).
 * @param {{texto?: string, profissao?: string, uf?: string, cidade?: string, online?: boolean, forma?: string,
 *   precoMax?: number}} [filtro]
 * @param {object[]} [proprios] os cadastros do aparelho
 * @returns {Promise<object[]>}
 */
export async function buscar(filtro = {}, proprios = []) {
  const [cadastros, profissoes] = await Promise.all([cadastrosDaRede(proprios), listaDeProfissoes()]);
  return buscarProfissionais(cadastros, filtro, { profissoes }).map(perfilPublico);
}

/**
 * Referência anônima de preço por profissão, forma de cobrar e estado. Sem servidor, a conta roda sobre o que existe
 * no aparelho (os exemplos e os cadastros do aparelho): por isso vem com `exemplo: true` e o texto "referência de
 * exemplo", que a tela mostra junto.
 * @param {{profissao: string, forma: string, uf?: string}} filtro
 * @param {object[]} [proprios]
 * @returns {Promise<{n: number, minimo: number, mediana: number, maximo: number, exemplo: true, texto: string}|null>}
 */
export async function referencia(filtro = {}, proprios = []) {
  const [cadastros, rede] = await Promise.all([cadastrosDaRede(proprios), configuracao()]);
  const ref = referenciaDePrecos(cadastros, filtro, { rede });
  return ref ? { ...ref, exemplo: true, texto: TEXTO_DA_REFERENCIA_DE_EXEMPLO } : null;
}
