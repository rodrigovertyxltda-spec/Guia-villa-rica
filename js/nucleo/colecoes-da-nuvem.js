// Quais coleções do app sobem para o servidor (modo servidor) e quais ficam só no aparelho, e por quê. Lista única:
// o app (js/servicos/sync.js, COLECOES_DO_SERVIDOR) e o servidor de referência (servidor/sync.mjs, COLECOES_ACEITAS)
// importam daqui, sem copiar.
//
// Coleção nova no app (js/nucleo/modelo.js, COLECOES) entra numa das duas listas, senão o teste
// testes/unidade/colecoes-da-nuvem.test.js falha. Entrando em COLECOES_DA_NUVEM, ela precisa também de uma regra de
// leitura e de gravação por papel em servidor/sync.mjs (o teste testes/servidor/sync.test.mjs, "toda coleção aceita
// tem regra de papel", falha sem ela). Regra pura: sem tela, sem banco, sem rede.

import { COLECOES, COLECOES_DE_PESSOAS, COLECOES_DO_COFRE, COLECOES_NOVAS, COLECOES_DA_REDE, COLECOES_DO_ENXOVAL, COLECOES_DO_INTERAGE } from './modelo.js';

/** Coleções que sobem para o servidor e descem para os outros aparelhos da obra. */
export const COLECOES_DA_NUVEM = Object.freeze([
  'casas', 'obras', 'locais', 'etapas', 'itens', 'revisoes', 'pedidos', 'cotacoes', 'propostas', 'compras',
  'fornecedores', 'fotos', 'medicoes', 'fechamentos', 'documentos', 'mensagens', 'historico', 'projetos', 'guias',
  // A cotação anexada (13/12/2026): só nome do fornecedor, itens e preços; quem não vê preço não recebe o preço.
  'cotacoesAnexadas',
].filter((c) => COLECOES.includes(c)));

/** Coleções que ficam só no aparelho, cada uma com o porquê (para quem lê o código e o documento). */
export const FICAM_NO_APARELHO = Object.freeze({
  ...Object.fromEntries(COLECOES_DE_PESSOAS.map((c) => [c, 'dado de pessoa: nesta entrega não sai do aparelho'])),
  ...Object.fromEntries(COLECOES_DO_COFRE.map((c) => [c, 'do cofre: só existe com a senha digitada neste aparelho'])),
  tijolos: 'o saldo de verdade é o do servidor (módulo tijolos), nunca o do aparelho',
  fatos: 'vêm do pacote de conteúdo do app',
  // Junção do MVP, etapa C: as coleções que vieram das outras frentes ficam no aparelho até o servidor ter a regra de
  // papel de cada uma (servidor/sync.mjs). Estão em "O que fica para o desenvolvedor" (docs/PROGRESSO.md).
  ...Object.fromEntries(COLECOES_NOVAS.map((c) => [c, 'medida tirada da foto: fica no aparelho até o servidor ter a regra de papel dela'])),
  ...Object.fromEntries(COLECOES_DA_REDE.map((c) => [c, 'rede de profissionais (desligada por chave): cadastro, conversa e recebimentos não saem do aparelho'])),
  ...Object.fromEntries(COLECOES_DO_ENXOVAL.map((c) => [c, 'enxoval da casa nova: quantas pessoas moram e o que compraram ficam só no aparelho e no backup'])),
  ...Object.fromEntries(COLECOES_DO_INTERAGE.map((c) => [c, 'contatos e pedidos de orçamento das lojas e profissionais: ficam no aparelho até o servidor de docs/loja-servidor.md'])),
});

/**
 * Coleções do app que não estão em nenhuma das duas listas (ou estão nas duas). Vazio é o certo.
 * @param {readonly string[]} [colecoes] as coleções do app (padrão: js/nucleo/modelo.js)
 * @returns {string[]}
 */
export function colecoesSemDestino(colecoes = COLECOES) {
  return colecoes.filter((c) => COLECOES_DA_NUVEM.includes(c) === Object.hasOwn(FICAM_NO_APARELHO, c));
}
