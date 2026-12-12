// Equipe: pessoas, combinados, presença ("cheguei"), vales, folha, remessa e comprovante.
// As telas ficam em js/telas/equipe/; este arquivo junta as rotas (todas acendem a aba "Equipe" da obra)
// e exporta o que outras áreas usam:
// - rotaDaRemessa(obraId): a remessa da equipe (o fechamento de sexta abre por aqui);
// - rotaDaEquipe(obraId): a tela da equipe;
// - rotaDaEquipeEPrazo(obraId): "Equipe e prazo" (quanta gente a obra pede e em quanto tempo termina);
// - documentos: o "Comprovante de controle da obra" de um pagamento (gerar({ obraId, pagamentoId })).

import { rotas as rotasDoInicio } from './equipe/inicio.js';
import { rotas as rotasDePresenca } from './equipe/presencas.js';
import { rotas as rotasDeCadastro } from './equipe/cadastro.js';
import { rotas as rotasDaPessoa } from './equipe/pessoa.js';
import { rotas as rotasDaRemessa } from './equipe/remessa.js';
import { rotas as rotasDoPagamento } from './equipe/pagamento.js';
import { rotas as rotasDoPrazo } from './equipe/prazo.js';

export { rotaDaRemessa, rotaDaEquipe } from './equipe/comum.js';
export { rotaDaEquipeEPrazo, pedirPelaBarra as pedirEquipeEPrazoPelaBarra } from './equipe/prazo.js';
export { documentos, arquivoDoComprovante } from './equipe/comprovante.js';

export const rotas = [
  ...rotasDoInicio,
  ...rotasDePresenca,
  ...rotasDeCadastro,
  ...rotasDaPessoa,
  ...rotasDaRemessa,
  ...rotasDoPagamento,
  ...rotasDoPrazo,
];
