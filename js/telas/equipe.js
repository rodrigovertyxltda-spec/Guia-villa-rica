// Equipe: pessoas, combinados, presença ("cheguei"), vales, folha, remessa e comprovante.
// As telas ficam em js/telas/equipe/; este arquivo junta as rotas (todas acendem a aba "Equipe" da obra)
// e exporta o que outras áreas usam:
// - rotaDaRemessa(obraId): a remessa da equipe (o fechamento de sexta abre por aqui);
// - rotaDaEquipe(obraId): a tela da equipe;
// - documentos: o "Comprovante de controle da obra" de um pagamento (gerar({ obraId, pagamentoId })).

import { rotas as rotasDoInicio } from './equipe/inicio.js';
import { rotas as rotasDePresenca } from './equipe/presencas.js';
import { rotas as rotasDeCadastro } from './equipe/cadastro.js';
import { rotas as rotasDaPessoa } from './equipe/pessoa.js';
import { rotas as rotasDaRemessa } from './equipe/remessa.js';
import { rotas as rotasDoPagamento } from './equipe/pagamento.js';

export { rotaDaRemessa, rotaDaEquipe } from './equipe/comum.js';
export { documentos, arquivoDoComprovante } from './equipe/comprovante.js';

export const rotas = [
  ...rotasDoInicio,
  ...rotasDePresenca,
  ...rotasDeCadastro,
  ...rotasDaPessoa,
  ...rotasDaRemessa,
  ...rotasDoPagamento,
];
