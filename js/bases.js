// Bases das contas: os arquivos de dados/ que o estimador e o orçamento usam.
// Cada arquivo é lido uma vez e fica na memória. As regras (js/nucleo) não leem arquivo:
// a tela pega as bases aqui e passa por parâmetro.
// Todos esses arquivos são EXEMPLO, a revisar por engenheiro.

import { TIPOS_COM_MODELO } from './nucleo/estimador.js';
import { contextoDePreco } from './nucleo/orcamento.js';
import * as precos from './servicos/precos.js';

const guardados = new Map();

function lerJson(caminho) {
  if (!guardados.has(caminho)) {
    const pedido = fetch(new URL(`../dados/${caminho}`, import.meta.url))
      .then((resposta) => {
        if (!resposta.ok) throw new Error(`não deu para ler dados/${caminho}`);
        return resposta.json();
      })
      .catch((erro) => {
        guardados.delete(caminho); // deixa tentar de novo na próxima vez
        throw erro;
      });
    guardados.set(caminho, pedido);
  }
  return guardados.get(caminho);
}

/** Consumo por unidade de cada serviço: dados/composicoes.json. */
export function composicoes() {
  return lerJson('composicoes.json');
}

/** Todos os modelos de obra (dados/modelos/<tipo>.json), na ordem de TIPOS_COM_MODELO. */
export function modelos() {
  return Promise.all(TIPOS_COM_MODELO.map((tipo) => lerJson(`modelos/${tipo}.json`)));
}

/** O modelo de um tipo, ou null se o tipo não tem modelo. */
export async function modelo(tipo) {
  return TIPOS_COM_MODELO.includes(tipo) ? lerJson(`modelos/${tipo}.json`) : null;
}

/**
 * O resto do terreno (área de lazer da calculadora, decisão do dono, 06/12/2026): itens, tamanhos e prioridades por
 * padrão e os modelos que não são tipo de obra sozinhos (jardim, ducha, deck): dados/lazer.json.
 */
export function lazer() {
  return lerJson('lazer.json');
}

/** dados/lazer.json, ou null se não deu para ler (a calculadora segue só com a casa). */
export function lazerOuNada() {
  return lazer().catch(() => null);
}

/**
 * Taxas de referência dos bancos, faixas do Minha Casa, Minha Vida, TR e encargos (estimativa) para o simulador de
 * financiamento da obra: dados/financiamento.json. Valores de referência, a confirmar no banco.
 */
export function financiamento() {
  return lerJson('financiamento.json');
}

/** Multiplicadores do padrão de acabamento: dados/padroes.json. */
export function padroes() {
  return lerJson('padroes.json');
}

/** Catálogo de materiais (nome de loja, embalagem, insumo): dados/materiais.json. Veja js/nucleo/materiais.js. */
export function materiais() {
  return lerJson('materiais.json');
}

/** O catálogo de materiais, ou null se não deu para ler (o leitor do pedido segue só com a lista da obra). */
export function materiaisOuNada() {
  return materiais().catch(() => null);
}

/** Referências de exemplo (área comum por quartos, custo por m² comum): dados/referencias.json. Veja js/nucleo/referencias.js. */
export function referencias() {
  return lerJson('referencias.json');
}

/** Banco de perguntas do "Detalhar a obra" (opções, efeitos e textos): dados/detalhes.json. Veja js/nucleo/detalhes.js. */
export function detalhes() {
  return lerJson('detalhes.json');
}

/** O banco do "Detalhar a obra", ou null se não deu para ler (a obra sem escolhas segue com a conta de sempre). */
export function detalhesOuNada() {
  return detalhes().catch(() => null);
}

/** Roteiro da obra de demonstração: dados/obra-exemplo.json. */
export function obraDeExemplo() {
  return lerJson('obra-exemplo.json');
}

/**
 * Tudo que é preciso para dar preço aos itens de uma obra (tabela do mês dela e multiplicadores do padrão).
 * @param {object} obra documento da obra
 * @returns {Promise<import('./nucleo/orcamento.js').ContextoDePreco>}
 */
export async function contextoDaObra(obra) {
  const [tabela, multiplicadores] = await Promise.all([precos.tabelaInteira(), padroes()]);
  return contextoDePreco(obra, tabela, multiplicadores);
}
