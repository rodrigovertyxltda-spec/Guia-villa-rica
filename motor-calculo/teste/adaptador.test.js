import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entradaDoModelo, calcularParaOApp } from '../src/adaptador-app.js';

test('serralheria-cobertura: telha 1 vira policarbonato e 2 vira aço (não mistura)', () => {
  assert.equal(entradaDoModelo('serralheria-cobertura', { largura: 5, comprimento: 8, telha: 1 }).telha, 'policarbonato_alveolar');
  assert.equal(entradaDoModelo('serralheria-cobertura', { largura: 5, comprimento: 8, telha: 2 }).telha, 'aco_trapezoidal');
});

test('galpão só com área usa a regra 2,5 do app', () => {
  const e = entradaDoModelo('galpao', { area: 1000 });
  assert.ok(Math.abs(e.largura * e.comprimento - 1000) < 1e-6);
  assert.ok(Math.abs(e.comprimento / e.largura - 2.5) < 1e-9);
});

test('galpão de 150 m de comprimento sai com 3D em centímetros', () => {
  const { resultado, desenho } = calcularParaOApp('galpao', { largura: 25, comprimento: 150, peDireito: 8 }, { V0: 35 });
  assert.equal(desenho.comprimento, 15000);
  assert.equal(desenho.porticos.length, resultado.sistema.porticos);
  assert.ok(desenho.pilares.every((p) => p.x >= 0 && p.x <= 2500 && p.y >= 0 && p.y <= 15000));
});
