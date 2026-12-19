import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularCobertura, SISTEMAS, TELHAS } from '../src/motor.js';
import { PERFIS_UE, PERFIS_W, CATALOGO_W, DENS } from '../src/secoes.js';

test('catálogo W: peso calculado pelas medidas bate com o do catálogo (até 6%)', () => {
  assert.equal(CATALOGO_W.perfis.length, 99);
  for (const p of CATALOGO_W.perfis) {
    const calc = (p.A_cm2 / 1e4) * DENS;
    assert.ok(Math.abs(calc - p.kg_m) / p.kg_m < 0.06, `${p.perfil}: ${calc} x ${p.kg_m}`);
  }
});

test('perfis Ue: nenhuma chapa fina demais para a altura (h/t <= 80)', () => {
  for (const p of PERFIS_UE) assert.ok(p.h_mm / p.t_mm <= 80, p.perfil);
  assert.ok(PERFIS_UE.length > 20);
});

test('sem trava de 60 m: comprimento de 300 m e largura de 120 m calculam', () => {
  const r = calcularCobertura({ largura: 120, comprimento: 300, alturaPilar: 10 });
  assert.ok(r.sistema.modulos >= 3);
  assert.equal(r.sistema.porticos, Math.ceil(300 / 6) + 1);
  assert.ok(r.avisos.some((a) => a.includes('junta de dilatação')));
  assert.ok(r.totais.kg_aco_estrutura > 0);
});

test('grade de tamanhos: 5 a 300 m, todos os sistemas e telhas, sem erro e dentro de faixa sã', () => {
  const tamanhos = [5, 8, 12, 15, 20, 25, 30, 40, 60];
  const comps = [5, 20, 60, 61, 100, 300];
  let n = 0;
  for (const largura of tamanhos) for (const comprimento of comps) for (const sistema of ['auto', ...SISTEMAS]) for (const telha of TELHAS) {
    if (sistema === 'portico' && largura > 25) continue; // vira vários vãos; testado à parte
    const r = calcularCobertura({ largura, comprimento, sistema, telha, alturaPilar: largura > 30 ? 9 : 6, V0: 35 });
    const k = r.totais.kg_por_m2;
    assert.ok(Number.isFinite(k) && k > 3 && k < 70, `${largura}x${comprimento} ${sistema} ${telha}: ${k} kg/m²`);
    if (k > 30) assert.ok(r.avisos.some((a) => a.startsWith('Estrutura pesada')), `sem aviso: ${largura}x${comprimento} ${sistema}`);
    if (sistema === 'auto') assert.ok(k < 30, `auto escolheu sistema pesado: ${largura}x${comprimento} ${telha}: ${k}`);
    assert.ok(r.fundacao.concreto_m3 > 0);
    assert.equal(r.desenho3d.porticos.length, r.sistema.porticos);
    n++;
  }
  assert.ok(n > 900, `rodou ${n} casos`);
});

test('policarbonato é outro sistema: mais linhas de terça que telha de aço, e avisa', () => {
  const aco = calcularCobertura({ largura: 10, comprimento: 20, telha: 'aco_trapezoidal', V0: 35 });
  const pc = calcularCobertura({ largura: 10, comprimento: 20, telha: 'policarbonato_alveolar', V0: 35 });
  assert.ok(pc.totais.terca_linhas > aco.totais.terca_linhas);
  assert.ok(pc.avisos.some((a) => a.includes('Policarbonato')));
  assert.ok(!aco.avisos.some((a) => a.includes('Policarbonato')));
});

test('vento maior pede mais aço', () => {
  const a = calcularCobertura({ largura: 20, comprimento: 40, V0: 30 });
  const b = calcularCobertura({ largura: 20, comprimento: 40, V0: 45 });
  assert.ok(b.totais.kg_aco_estrutura > a.totais.kg_aco_estrutura);
});

test('sem V0 informado avisa que usou o vento de partida', () => {
  const r = calcularCobertura({ largura: 20, comprimento: 40 });
  assert.ok(r.avisos.some((a) => a.startsWith('Vento de partida')));
});

test('sempre avisa que é pré-dimensionamento com ART', () => {
  const r = calcularCobertura({ largura: 10, comprimento: 10 });
  assert.match(r.avisos[0], /ART/);
});

test('entradas inválidas dão erro claro', () => {
  assert.throws(() => calcularCobertura({ largura: 0, comprimento: 10 }), /largura/);
  assert.throws(() => calcularCobertura({ largura: 10, comprimento: 10, telha: 'xyz' }), /telha/);
  assert.throws(() => calcularCobertura({ largura: 10, comprimento: 10, sistema: 'cupula' }), /sistema/);
  assert.throws(() => calcularCobertura({ largura: NaN, comprimento: 10 }), /largura/);
});

test('mesma entrada, mesma saída', () => {
  const e = { largura: 18, comprimento: 45, V0: 38 };
  assert.deepEqual(calcularCobertura(e), calcularCobertura(e));
});

test('dados de 3D: um pilar por linha de apoio em cada pórtico', () => {
  const r = calcularCobertura({ largura: 70, comprimento: 30, V0: 35 });
  assert.equal(r.desenho3d.pilares.length, r.sistema.porticos * (r.sistema.modulos + 1));
  assert.equal(r.sistema.pilares, r.desenho3d.pilares.length);
});

test('compararSistemas põe o mais leve primeiro', async () => {
  const { compararSistemas } = await import('../src/motor.js');
  const lista = compararSistemas({ largura: 25, comprimento: 5, V0: 35 });
  assert.equal(lista.length, 3);
  assert.ok(lista[0].kg <= lista[1].kg && lista[1].kg <= lista[2].kg);
  assert.notEqual(lista[0].sistema, 'portico');
});

test('avisos sem repetição', () => {
  const r = calcularCobertura({ largura: 30, comprimento: 100, V0: 35 });
  assert.equal(new Set(r.avisos).size, r.avisos.length);
});

test('perfis W ordenados por peso', () => {
  for (let i = 1; i < PERFIS_W.length; i++) assert.ok(PERFIS_W[i].kg_m >= PERFIS_W[i - 1].kg_m);
});
