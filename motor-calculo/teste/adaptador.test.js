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

test('aco-2: chamada do doc com a cidade ainda sem vento (V0 indefinido) calcula com o vento de partida e avisa', () => {
  const ventoDaCidade = undefined;
  const { resultado } = calcularParaOApp('galpao', { largura: 20, comprimento: 40 }, { V0: ventoDaCidade });
  const semExtra = calcularParaOApp('galpao', { largura: 20, comprimento: 40 }).resultado;
  assert.equal(resultado.totais.kg_aco_estrutura, semExtra.totais.kg_aco_estrutura);
  assert.ok(resultado.cargas_kN_m2.succao_vento > 0);
  assert.ok(resultado.avisos.some((a) => a.startsWith('Vento de partida')));
});

test('aco-2: V0 nulo, zero ou vazio dá erro que fala de vento; texto com número é aceito', () => {
  for (const V0 of [null, 0, '', 'abc']) {
    assert.throws(() => calcularParaOApp('galpao', { largura: 20, comprimento: 40 }, { V0 }), /vento/, `V0 = ${String(V0)}`);
  }
  const texto = calcularParaOApp('galpao', { largura: 20, comprimento: 40 }, { V0: '37,5' }).resultado;
  assert.equal(texto.entrada.V0, 37.5);
  assert.ok(!texto.avisos.some((a) => a.startsWith('Vento de partida')));
});

test('estimativa-18: adaptador recusa medida acima do limite, com erro em português', () => {
  assert.throws(() => calcularParaOApp('galpao', { largura: 1e6, comprimento: 30 }), /Largura: o máximo é 120 m/);
  assert.throws(() => calcularParaOApp('galpao', { largura: 20, comprimento: 301 }), /Comprimento: o máximo é 300 m/);
  assert.throws(() => calcularParaOApp('galpao', { largura: 20, comprimento: 30, peDireito: 40 }), /Altura do pilar: o máximo é 15 m/);
  assert.throws(() => calcularParaOApp('quadra', { largura: 0, comprimento: 30 }), /Largura: informe um número maior que zero/);
  assert.throws(() => calcularParaOApp('serralheria-cobertura', { largura: '1.250,5', comprimento: 8 }), /Largura/);
  assert.ok(calcularParaOApp('galpao', { largura: 120, comprimento: 300, peDireito: 10 }).resultado.totais.kg_aco_estrutura > 0);
  assert.ok(calcularParaOApp('galpao', { largura: '12,5', comprimento: 30 }).resultado.totais.kg_aco_estrutura > 0);
});

test('estimativa-18 (2ª rodada): adaptador recusa medida abaixo do mínimo, com erro em português', () => {
  assert.throws(() => calcularParaOApp('galpao', { largura: 0.01, comprimento: 0.01 }), /Largura: o mínimo é 4 m \(foi informado 0,01 m\); Comprimento: o mínimo é 4 m/);
  assert.throws(() => calcularParaOApp('galpao', { largura: 20, comprimento: 30, peDireito: 0.01 }), /Altura do pilar: o mínimo é 2,5 m/);
  assert.throws(() => calcularParaOApp('quadra', { largura: 3, comprimento: 30 }), /Largura: o mínimo é 4 m/);
  assert.throws(() => calcularParaOApp('serralheria-cobertura', { largura: 0.5, comprimento: 8 }), /Largura: o mínimo é 1 m/);
  assert.throws(() => calcularParaOApp('galpao', { area: 10 }), /Área: o mínimo é 16 m²/);
  assert.throws(() => calcularParaOApp('galpao', { area: 1000000 }), /Largura: o máximo é 120 m \(foi informado 632,46 m\)/);
  // nas divisas calcula: galpão 4 x 4 com pilar de 2,5 m, área de 16 m², cobertura de 1 x 1 m
  assert.ok(calcularParaOApp('galpao', { largura: 4, comprimento: 4, peDireito: 2.5 }).resultado.totais.kg_aco_estrutura > 0);
  assert.ok(calcularParaOApp('galpao', { area: 16 }).resultado.totais.kg_aco_estrutura > 0);
  assert.ok(calcularParaOApp('serralheria-cobertura', { largura: 1, comprimento: 1 }).resultado.totais.kg_aco_estrutura > 0);
});

test('adaptador: campos nulos ou ausentes dão erro em português, não erro do JavaScript', () => {
  for (const completos of [null, undefined, 'abc', 7]) {
    for (const tipo of ['galpao', 'serralheria-cobertura', 'quadra']) {
      assert.throws(() => calcularParaOApp(tipo, completos), (erro) => {
        assert.match(erro.message, /Largura: informe um número maior que zero/);
        assert.ok(!/Cannot read|properties|undefined|null/i.test(erro.message), erro.message);
        return true;
      });
    }
  }
  assert.ok(calcularParaOApp('galpao', { largura: 20, comprimento: 30 }, null).resultado.totais.kg_aco_estrutura > 0);
  assert.throws(() => calcularParaOApp('galpao', { largura: 20, comprimento: 40 }, { espacamentoPorticos: 1e-9 }), /^(?!.*Invalid).*espacamentoPorticos/);
});

test('adaptador: padrão só quando o campo vem vazio; valor preenchido errado dá erro (não troca calado)', () => {
  for (const peDireito of [undefined, null, '', '  ']) {
    assert.equal(entradaDoModelo('galpao', { largura: 20, comprimento: 30, peDireito }).alturaPilar, 5);
  }
  assert.equal(entradaDoModelo('galpao', { largura: 20, comprimento: 30, peDireito: '7,5' }).alturaPilar, 7.5);
  assert.throws(() => entradaDoModelo('galpao', { largura: 20, comprimento: 30, peDireito: 'abc' }), /Altura do pilar: informe um número \(foi informado "abc"\)/);
  assert.throws(() => entradaDoModelo('galpao', { largura: 20, comprimento: 30, peDireito: 0 }), /Altura do pilar: informe um número maior que zero/);
  assert.throws(() => entradaDoModelo('quadra', { largura: 20, comprimento: 30, altura: 'alta' }), /Altura do pilar: informe um número/);
  assert.equal(entradaDoModelo('quadra', { largura: 20, comprimento: 30 }).alturaPilar, 7);
  assert.equal(entradaDoModelo('serralheria-cobertura', { largura: 5, comprimento: 8 }).alturaPilar, 2.8);
  // telha: vazio usa telha de aço; 9 ou texto não vira telha de aço calado
  assert.equal(entradaDoModelo('serralheria-cobertura', { largura: 5, comprimento: 8 }).telha, 'aco_trapezoidal');
  assert.equal(entradaDoModelo('serralheria-cobertura', { largura: 5, comprimento: 8, telha: '1' }).telha, 'policarbonato_alveolar');
  for (const telha of [9, 0, 'abc', 1.5]) {
    assert.throws(() => entradaDoModelo('serralheria-cobertura', { largura: 5, comprimento: 8, telha }), /Telha: escolha 1 \(policarbonato\) ou 2 \(telha de aço\)/, String(telha));
  }
});

test('3D: cada pilar sai com o seu perfil (lateral e meio) e o arco leva a marca do tirante', () => {
  const { resultado, desenho } = calcularParaOApp('galpao', { largura: 70, comprimento: 30, peDireito: 8 }, { V0: 35 });
  const pecas = resultado.pecas.filter((p) => p.grupo === 'pilares');
  assert.equal(pecas.length, 2);
  for (const p of desenho.pilares) {
    const lateral = p.x === 0 || p.x === 7000;
    assert.equal(p.perfil, pecas[lateral ? 0 : 1].perfil);
  }
  assert.ok(!desenho.pilares.some((p) => /undefined/.test(String(p.perfil))));
  const quadra = calcularParaOApp('quadra', { largura: 20, comprimento: 32 }, { V0: 32, sistema: 'arco' });
  assert.ok(quadra.desenho.porticos.every((p) => p.tirante === true));
  assert.ok(quadra.resultado.pecas.some((p) => p.grupo === 'tirante'));
});

test('aco-3: o orçamento do adaptador usa a fundação que segura o arrancamento do vento', () => {
  const { resultado, orcamento } = calcularParaOApp('galpao', { largura: 30, comprimento: 100, peDireito: 6 });
  assert.equal(orcamento.fundacao_concreto_m3, resultado.fundacao.com_arrancamento.concreto_m3);
  assert.equal(orcamento.fundacao_aco_ca50_kg, resultado.fundacao.com_arrancamento.aco_ca50_kg);
  assert.ok(orcamento.fundacao_concreto_m3 > 3 * resultado.fundacao.sapata_carga_vertical.concreto_m3);
  assert.equal(orcamento.fundacao_o_que_manda, 'arrancamento do vento');
  assert.equal(orcamento.aco_estrutura_kg, resultado.totais.kg_aco_estrutura);
  assert.equal(orcamento.telha_m2, resultado.totais.area_telha_m2);
});
