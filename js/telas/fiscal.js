// Área fiscal: "Notas e contador", material do mês (PDF e CSV), dossiê da obra, estimativa de impostos e contadores
// de exemplo. As telas ficam em js/telas/fiscal/; este arquivo junta as rotas e o que as outras áreas usam:
// - cartaoDoMaterialDoMes(ctx, obra): o cartão do começo do mês, para a tela inicial e para o Resumo da obra;
// - naoEDaSuaFuncao(ctx, obra): a tela "Esta parte não é da sua função" do contador, com "Abrir Notas e contador";
// - gerarDossieDaObra(obraId): PDF e CSV de todos os meses juntos, para a área de fim da obra;
// - gerarMaterial(ctx, mes) e arquivoJaGerado(obraId, mes, formato).
// Regra 8: nada aqui calcula imposto, prazo, multa ou obrigação.

import { rotas as rotasDasNotas } from './fiscal/notas.js';
import { rotas as rotasDoMaterial, documentos as documentosDoMaterial } from './fiscal/material.js';
import { rotas as rotasDaEstimativa } from './fiscal/estimativa.js';

export { cartaoDoMaterialDoMes, gerarDossieDaObra, gerarMaterial, arquivoJaGerado } from './fiscal/material.js';
export { naoEDaSuaFuncao } from './fiscal/comum.js';

export const rotas = [...rotasDasNotas, ...rotasDoMaterial, ...rotasDaEstimativa];

export const documentos = [...documentosDoMaterial];
