// Confere o motor contra obras públicas reais (dados/obras-reais-pncp.json).
// Só os arcos entram como teste: são o grupo com dados coerentes entre si.
// Treliça plana: os dados variam de 5,9 a 29,6 kg/m² (cada edital inclui coisas diferentes),
// então só imprimimos a comparação para o engenheiro olhar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { calcularCobertura } from '../src/motor.js';

const dados = JSON.parse(readFileSync(new URL('../dados/obras-reais-pncp.json', import.meta.url), 'utf8'));
const VENTO_SUL = ['RS', 'SC', 'PR'];

// campo: 'kg_por_m2' (estrutura com pilares) ou 'kg_por_m2_sem_pilares' (só a cobertura)
function faixa(area, sistema, ventos, campo = 'kg_por_m2') {
  const vals = [];
  for (const largura of [16, 20, 22]) for (const V0 of ventos) {
    const r = calcularCobertura({ largura, comprimento: area / largura, sistema, V0, alturaPilar: 7, uso: 'quadra' });
    vals.push(r.totais[campo]);
  }
  return [Math.min(...vals), Math.max(...vals)];
}

test('arcos reais caem na faixa do motor (±15%)', () => {
  const arcos = dados.obras.filter((o) => o.usar_na_calibracao && o.tipo.includes('arco'));
  assert.ok(arcos.length >= 5);
  for (const o of arcos) {
    const ventos = VENTO_SUL.includes(o.uf) ? [40, 45] : [30, 35];
    // O kg do edital é só do arco (sem linha de pilar) em quase todas as obras: compara com o motor sem pilares.
    // Só quando o edital traz a linha do pilar de aço junto (tipo "arco + pilares") a comparação é com o total.
    const comPilar = /pilar/i.test(o.tipo);
    const [min, max] = faixa(o.area_m2, 'arco', ventos, comPilar ? 'kg_por_m2' : 'kg_por_m2_sem_pilares');
    const ok = o.kg_por_m2 >= min * 0.85 && o.kg_por_m2 <= max * 1.15;
    console.log(`${o.uf} ${o.municipio}: real ${o.kg_por_m2} kg/m² | motor ${comPilar ? 'com pilares' : 'sem pilares'} ${min.toFixed(1)}–${max.toFixed(1)} ${ok ? 'OK' : 'FORA'}`);
    assert.ok(ok, `${o.municipio}: ${o.kg_por_m2} fora de ${min}-${max}`);
  }
});

test('treliça plana: comparação impressa (sem trava)', () => {
  for (const o of dados.obras.filter((x) => !x.tipo.includes('arco'))) {
    const ventos = VENTO_SUL.includes(o.uf) ? [40, 45] : [30, 35];
    const [min, max] = faixa(o.area_m2, 'trelica', ventos);
    console.log(`${o.uf} ${o.municipio} (${o.tipo}): real ${o.kg_por_m2} | motor ${min.toFixed(1)}–${max.toFixed(1)}${o.usar_na_calibracao ? '' : ' [fora da média]'}`);
  }
});
