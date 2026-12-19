// Liga o estimador aos arquivos de dados/ no Node. No navegador, carregue os
// mesmos JSON com fetch (ou import ... with { type: 'json' }) e chame criarEstimador.
import { readFileSync } from 'node:fs';
import { criarEstimador } from './estimar.js';
import { calcularCobertura } from './motor.js';

const aqui = new URL('../dados/', import.meta.url);
const ler = (nome) => JSON.parse(readFileSync(new URL(nome, aqui), 'utf8'));

export const dados = {
  opcoes: ler('opcoes.json'),
  avulsos: ler('servicos-avulsos.json'),
  sinapi: ler('sinapi-2026-11.json'),
  casa: ler('casa-referencia.json'),
  obras: ler('obras-reais-casas.json'),
  reais: ler('precos-reais.json'),
  cobertura: calcularCobertura,
};

export const estimador = criarEstimador(dados);
