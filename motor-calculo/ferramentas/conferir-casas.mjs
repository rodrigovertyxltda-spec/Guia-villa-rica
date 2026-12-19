// Conferência do motor contra licitações reais (PNCP) e cálculo da margem que sobra
// mesmo com tudo respondido. Grava "conferencia" em dados/obras-reais-casas.json.
// Uso: node ferramentas/conferir-casas.mjs [--gravar]
import { readFileSync, writeFileSync } from 'node:fs';
import { dados } from '../src/estimar-node.js';
import { criarEstimador } from '../src/estimar.js';

const arq = new URL('../dados/obras-reais-casas.json', import.meta.url);
const obras = JSON.parse(readFileSync(arq, 'utf8'));
// o que a esteira (ingestao/) leu de cada licitação: valor levado a 2026-11 pelo IBGE do estado, BDI medido na planilha
const esteira = JSON.parse(readFileSync(new URL('../dados/esteira-casa.json', import.meta.url), 'utf8'));
const lida = Object.fromEntries(esteira.obras.map((o) => [o.id, o]));
const est = criarEstimador({ ...dados, obras: { ...obras, conferencia: { abaixo: 0, acima: 0 } } });
const adm = 1 + dados.casa.administracaoLocal.percentual / 100;
const mediana = (l) => { const o = [...l].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

export function conferir() {
  const linhas = [];
  for (const o of obras.obras) {
    const e = lida[o.id];
    if (!e) continue;
    const r = est.estimar({ opcao: 'casa', uf: o.uf, entradas: { area: o.areaConstruidaM2 } });
    const bdi = (e.bdi?.usado ?? o.bdiPct ?? obras.bdi.mediana) / 100;
    const motor = (r.composicao.direto * adm * (1 + bdi)) / 100;
    const real = e.valorAtualizado ? e.valorAtualizado / o.unidades : null;
    linhas.push({ id: o.id, municipio: o.municipio, uf: o.uf, mesBase: e.mesBase, fatorIbge: e.fatorIbge, bdiUsado: Math.round(bdi * 10000) / 100,
      porCasaPNCPAtualizado: real && Math.round(real), porCasaMotor: Math.round(motor), razao: real && Math.round((real / motor) * 1000) / 1000, fora: e.fora || null });
  }
  const dentro = linhas.filter((l) => !l.fora);
  const med = mediana(dentro.map((l) => l.razao));
  const norm = dentro.map((l) => l.razao / med);
  return {
    explica: 'Para cada licitação lida pela esteira (dados/esteira-casa.json): valor da planilha levado a 2026-11 pelo custo do m² do estado (IBGE), por casa, dividido pela conta do motor (mesmo estado, mesma área, padrão popular, BDI medido na própria planilha). Mesma data dos dois lados. Obra fora (planilha não lida inteira, estimado não publicado, R$/m² fora da faixa de Tukey) não entra, com o motivo. Em volta da mediana, a casa mais barata e a mais cara dão a margem que sobra com tudo respondido.',
    medianaRazao: Math.round(med * 1000) / 1000,
    abaixo: Math.round((1 - Math.min(...norm)) * 1000) / 1000,
    acima: Math.round((Math.max(...norm) - 1) * 1000) / 1000,
    n: dentro.length,
    obras: linhas,
  };
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  if (process.argv.includes('--gravar')) {
    obras.conferencia = conferir();
    writeFileSync(arq, JSON.stringify(obras, null, 1) + '\n');
  }
  console.log(JSON.stringify(conferir(), null, 1));
}
