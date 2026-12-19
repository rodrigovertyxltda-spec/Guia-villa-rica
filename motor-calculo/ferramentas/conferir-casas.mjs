// Conferência do motor contra licitações reais (PNCP) e cálculo da margem que sobra
// mesmo com tudo respondido. Grava "conferencia" em dados/obras-reais-casas.json.
// Uso: node ferramentas/conferir-casas.mjs [--gravar]
import { readFileSync, writeFileSync } from 'node:fs';
import { dados } from '../src/estimar-node.js';
import { criarEstimador } from '../src/estimar.js';

const arq = new URL('../dados/obras-reais-casas.json', import.meta.url);
const obras = JSON.parse(readFileSync(arq, 'utf8'));
const est = criarEstimador({ ...dados, obras: { ...obras, conferencia: { abaixo: 0, acima: 0 } } });
const adm = 1 + dados.casa.administracaoLocal.percentual / 100;
const mediana = (l) => { const o = [...l].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

export function conferir() {
  const linhas = [];
  for (const o of obras.obras) {
    if (!o.valorEstimado) continue;
    const r = est.estimar({ opcao: 'casa', uf: o.uf, entradas: { area: o.areaConstruidaM2 } });
    const bdi = (o.bdiPct ?? obras.bdi.mediana) / 100;
    const motor = (r.composicao.direto * adm * (1 + bdi)) / 100;
    const real = o.valorEstimado / o.unidades;
    linhas.push({ id: o.id, municipio: o.municipio, uf: o.uf, porCasaPNCP: Math.round(real), porCasaMotor: Math.round(motor), razao: Math.round((real / motor) * 1000) / 1000, fora: o.foraDaConferencia || null });
  }
  const dentro = linhas.filter((l) => !l.fora);
  const med = mediana(dentro.map((l) => l.razao));
  const norm = dentro.map((l) => l.razao / med);
  return {
    explica: 'Para cada licitação: valor estimado no PNCP por casa / conta do motor (mesmo estado, mesma área, padrão popular, BDI da própria licitação). A mediana fica abaixo de 1 porque as licitações usaram tabelas SINAPI de meses anteriores (de 2025-09 a 2026-03); o motor usa 2026-11. Em volta da mediana, a casa mais barata e a mais cara dão a margem que sobra com tudo respondido.',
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
