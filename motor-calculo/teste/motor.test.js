import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularCobertura, compararSistemas, SISTEMAS, TELHAS } from '../src/motor.js';
import { PERFIS_UE, PERFIS_W, CATALOGO_W, DENS, CONST } from '../src/secoes.js';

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
    // obra de 5 m de comprimento só tem 2 pórticos: o pilar pesa muito por m², por isso a folga
    if (sistema === 'auto') assert.ok(k < (comprimento <= 5 ? 35 : 30), `auto escolheu sistema pesado: ${largura}x${comprimento} ${telha}: ${k}`);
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

// ---------------------------------------------------------------------------
// Conferência de 19/12/2026: um teste por achado do grupo do aço.

const perfilW = (nome) => PERFIS_W.find((p) => p.perfil === nome);
const pilaresDe = (r) => r.pecas.filter((p) => p.grupo === 'pilares');

test('aco-1: pilar de aço confere o eixo fraco (laterais travadas a meia altura, meio sem travamento)', () => {
  const lim = CONST.pilar.esbeltez_max.valor;
  for (const H of [5, 6, 8, 10, 12]) {
    const r = calcularCobertura({ sistema: 'trelica', largura: 70, comprimento: 60, alturaPilar: H, V0: 35 });
    const [borda, meio] = pilaresDe(r);
    assert.equal(pilaresDe(r).length, 2, 'laterais e meio são peças separadas');
    const pb = perfilW(borda.perfil), pm = perfilW(meio.perfil);
    assert.ok((H * 100 * 0.5) / pb.ry_cm <= lim, `lateral H=${H}: ${borda.perfil}`);
    assert.ok((2 * H * 100) / pb.rx_cm <= lim);
    assert.ok((H * 100) / pm.ry_cm <= lim, `meio H=${H}: ${meio.perfil} ry ${pm.ry_cm}`);
    assert.ok((2 * H * 100) / pm.rx_cm <= lim);
  }
  // sem o travamento a meia altura, a lateral também tem de passar com a altura inteira
  for (const H of [6, 8, 10]) {
    const r = calcularCobertura({ sistema: 'trelica', largura: 20, comprimento: 60, alturaPilar: H, V0: 35, pilarTravadoMeiaAltura: false });
    const p = perfilW(pilaresDe(r)[0].perfil);
    assert.ok((H * 100) / p.ry_cm <= lim, `H=${H}: ${p.perfil}`);
  }
  // antes: H=10 dava W 310 x 21 (ry 1,93 cm) inclusive nos pilares do meio
  const g = calcularCobertura({ largura: 120, comprimento: 300, alturaPilar: 10 });
  assert.ok(perfilW(pilaresDe(g)[1].perfil).ry_cm >= 5);
});

test('aco-1: pilar de aço confere a carga vertical (vão maior pede pilar igual ou mais pesado, e a conta fecha)', () => {
  const kgm = (L, sistema) => pilaresDe(calcularCobertura({ sistema, largura: L, comprimento: 60, alturaPilar: 6 }))[0].kg_m;
  for (const sistema of ['trelica', 'arco']) {
    assert.ok(kgm(40, sistema) > kgm(5, sistema), `${sistema}: pilar igual para 5 m e 40 m de vão`);
    assert.ok(kgm(20, sistema) >= kgm(5, sistema));
  }
  // confere a soma carga vertical + momento do perfil escolhido, refazendo a conta fora do motor
  const c = CONST, r = calcularCobertura({ sistema: 'trelica', largura: 40, comprimento: 60, alturaPilar: 6 });
  const p = perfilW(pilaresDe(r)[0].perfil), H = 6, B = r.sistema.distancia_porticos_m;
  const fy = c.aco.fy_perfil_W_MPa.valor, E = c.aco.E_MPa.valor, fi = c.aco.fator_resistencia.valor;
  const g = r.cargas_kN_m2.telha + r.cargas_kN_m2.estrutura;
  const Nd = (1.4 * g + 1.5 * 0.25) * B * 20 + 1.4 * p.kg_m * H * 9.81 / 1000;
  const q = 0.613 * (40 * 0.9) ** 2 / 1000;
  const Md = 1.5 * q * 0.8 * B * H ** 2 / 8;
  const Ny = p.A_cm2 * 100 * fy / 1e3;
  const NeX = Math.PI ** 2 * E * p.Ix_cm4 * 1e4 / (2 * H * 1000) ** 2 / 1e3;
  const NeY = Math.PI ** 2 * E * p.Iy_cm4 * 1e4 / (H * 500) ** 2 / 1e3;
  const Nrd = fi / (1 / Ny + 1 / Math.min(NeX, NeY));
  const uso = Nd / Nrd + (Md / (1 - Nd / NeX)) / (fi * p.Wx_cm3 * fy / 1e3);
  assert.ok(uso <= 1.01 && uso > 0.3, `uso do pilar ${p.perfil}: ${uso}`);
  assert.ok(Nd < Nrd);
});

test('aco-2: V0 indefinido cai no vento de partida com aviso; nulo, zero, negativo ou texto dão erro claro de vento', () => {
  const base = { sistema: 'trelica', largura: 20, comprimento: 40 };
  const semCampo = calcularCobertura(base), indefinido = calcularCobertura({ ...base, V0: undefined });
  assert.deepEqual(indefinido.totais, semCampo.totais);
  assert.ok(indefinido.cargas_kN_m2.succao_vento > 0);
  assert.ok(indefinido.avisos.some((a) => a.startsWith('Vento de partida')));
  assert.ok(calcularCobertura({ largura: 20, comprimento: 40, V0: undefined }).totais.kg_aco_estrutura > 0, 'no automático também');
  for (const V0 of [null, 0, -5, NaN, '35', '']) {
    assert.throws(() => calcularCobertura({ ...base, V0 }), /V0 \(velocidade do vento da cidade/, `V0 = ${String(V0)}`);
    assert.throws(() => calcularCobertura({ ...base, V0 }), (erro) => !/terça/i.test(erro.message));
  }
  // vento fora da faixa conferida calcula, mas avisa
  assert.ok(calcularCobertura({ ...base, V0: 12 }).avisos.some((a) => a.includes('fora da faixa')));
  assert.ok(!calcularCobertura({ ...base, V0: 35 }).avisos.some((a) => a.includes('fora da faixa')));
});

test('aco-3: a fundação confere o arrancamento do vento e devolve a sapata que segura com o próprio peso', () => {
  const c = CONST;
  for (const [largura, comprimento] of [[10, 20], [20, 60], [30, 100], [40, 100]]) {
    const r = calcularCobertura({ sistema: 'trelica', largura, comprimento, alturaPilar: 6 });
    const f = r.fundacao, seg = f.com_arrancamento, cg = r.cargas_kN_m2, B = r.sistema.distancia_porticos_m;
    const pilar = pilaresDe(r)[0];
    const arranc = (1.5 * cg.succao_vento - (cg.telha + cg.estrutura)) * B * largura / 2 - pilar.kg_m * 6 * 9.81 / 1000;
    const pesoSapata = seg.lado_borda_m ** 2 * seg.altura_m * c.fundacao.peso_concreto_kN_m3.valor;
    assert.ok(arranc > 8, 'neste caso o vento puxa mais que a sapata mínima pesa');
    // item g da 2ª correção: o lado da sapata é arredondado para cima; o peso nunca fica abaixo da força (era até 1,6% abaixo)
    assert.ok(pesoSapata >= arranc, `${largura}x${comprimento}: sapata ${pesoSapata.toFixed(2)} kN x arrancamento ${arranc.toFixed(2)} kN`);
    assert.ok(Math.abs(f.arrancamento_borda_kN - arranc) / arranc < 0.03);
    assert.equal(f.o_que_manda, 'arrancamento do vento');
    assert.ok(seg.concreto_m3 > 2 * f.sapata_carga_vertical.concreto_m3);
    assert.ok(seg.aco_ca50_kg > f.sapata_carga_vertical.aco_ca50_kg);
    assert.match(f.como_ler, /com_arrancamento/);
    const aviso = r.avisos.find((a) => a.startsWith('O vento pode puxar a cobertura para cima'));
    assert.ok(aviso && aviso.includes(`${String(Math.round(seg.concreto_m3 * 10) / 10).replace('.', ',')} m³`), aviso);
  }
  // o número só da carga para baixo continua no nível de cima: é contra ele que o fator medido do galpão foi calculado
  const r = calcularCobertura({ sistema: 'trelica', largura: 30, comprimento: 100, alturaPilar: 6 });
  assert.equal(r.fundacao.concreto_m3, 11.52);
  assert.equal(r.fundacao.lado_borda_m, 0.8);
  assert.deepEqual({ ...r.fundacao.sapata_carga_vertical }, { lado_borda_m: 0.8, lado_meio_m: 0.8, concreto_m3: 11.52, aco_ca50_kg: r.fundacao.aco_ca50_kg });
  // telha pesada com vento bem fraco: o peso segura, as duas sapatas são iguais
  const pesada = calcularCobertura({ sistema: 'trelica', largura: 10, comprimento: 20, telha: 'fibrocimento', V0: 15 });
  assert.equal(pesada.fundacao.o_que_manda, 'carga para baixo');
  assert.equal(pesada.fundacao.com_arrancamento.concreto_m3, pesada.fundacao.concreto_m3);
});

test('aco-4: arco conta o tirante que segura o empuxo, e arco de vão único grande não entra no automático', () => {
  const c = CONST;
  for (const [largura, comprimento] of [[20, 32], [30, 100], [45, 60]]) {
    const r = calcularCobertura({ sistema: 'arco', largura, comprimento, alturaPilar: 8, V0: 35 });
    const t = r.pecas.find((p) => p.grupo === 'tirante');
    assert.ok(t, 'tem a peça tirante');
    assert.equal(t.qtd, r.sistema.porticos);
    assert.equal(t.comprimento_m, largura);
    // área do tirante = empuxo do peso + sobrecarga / (redução x resistência do aço comum)
    const B = r.sistema.distancia_porticos_m, g = r.cargas_kN_m2.telha + r.cargas_kN_m2.estrutura;
    const empuxo = (1.4 * g + 1.5 * 0.25) * B * largura ** 2 / (8 * r.sistema.flecha_m);
    const area = empuxo * 1e3 / (c.aco.fator_resistencia.valor * c.aco.fy_perfil_dobrado_MPa.valor) / 100;
    assert.ok(Math.abs(r.sistema.tirante_area_cm2 - area) / area < 0.03, `${r.sistema.tirante_area_cm2} x ${area}`);
    const soma = r.pecas.reduce((a, p) => a + p.kg, 0);
    assert.ok(Math.abs(soma - r.totais.kg_aco_estrutura) <= 1, 'o tirante entra no total');
    assert.ok(r.avisos.some((a) => a.includes('tirante')));
  }
  assert.ok(!calcularCobertura({ sistema: 'trelica', largura: 20, comprimento: 32 }).pecas.some((p) => p.grupo === 'tirante'));
  for (const largura of [45, 50]) {
    const r = calcularCobertura({ largura, comprimento: 100, alturaPilar: 8, uso: 'galpao' });
    assert.notEqual(r.sistema.tipo, 'arco', `${largura} m`);
    assert.ok(r.avisos.some((a) => a.startsWith('Arco não entrou na comparação')));
    const forcado = calcularCobertura({ sistema: 'arco', largura, comprimento: 100, alturaPilar: 8 });
    assert.ok(forcado.avisos.some((a) => a.startsWith('Arco de vão único')));
  }
});

test('aco-5: texto do vento não promete segurança e o fator de terreno fixo é avisado', () => {
  for (const entrada of [{ largura: 20, comprimento: 40 }, { largura: 20, comprimento: 40, V0: 45 }, { largura: 20, comprimento: 60, alturaPilar: 12, sistema: 'trelica' }]) {
    const r = calcularCobertura(entrada);
    assert.ok(!r.avisos.some((a) => /a favor da segurança/i.test(a)), r.avisos.join(' | '));
    assert.ok(r.avisos.some((a) => a.includes('fator de terreno fixo')));
  }
  const partida = calcularCobertura({ largura: 20, comprimento: 40 }).avisos.find((a) => a.startsWith('Vento de partida'));
  assert.match(partida, /Não é garantia de segurança/);
  assert.ok(!/terreno aberto/.test(CONST.cargas.fator_vento_terreno_S2.origem.split('.')[0]));
  assert.ok(!/a favor da segurança/i.test(JSON.stringify(CONST.cargas)));
});

test('aco-6: campos opcionais ruins dão erro com o nome do campo', () => {
  const base = { sistema: 'trelica', largura: 20, comprimento: 40 };
  assert.throws(() => calcularCobertura({ ...base, tensaoSolo: 0 }), /tensaoSolo/);
  assert.throws(() => calcularCobertura({ ...base, tensaoSolo: null }), /tensaoSolo/);
  assert.throws(() => calcularCobertura({ ...base, espacamentoPorticos: 0 }), /espacamentoPorticos/);
  assert.throws(() => calcularCobertura({ ...base, espacamentoPorticos: -3 }), /espacamentoPorticos/);
  assert.throws(() => calcularCobertura({ ...base, inclinacao: 89 }), /inclinacao/);
  assert.throws(() => calcularCobertura({ ...base, inclinacao: -10 }), /inclinacao/);
  assert.throws(() => calcularCobertura({ ...base, vaos: 1.5 }), /vaos/);
  assert.throws(() => calcularCobertura({ ...base, sistema: 'arco', vaos: 2 }), /arco/);
  const r = calcularCobertura({ ...base, tensaoSolo: 300, espacamentoPorticos: 5, inclinacao: 15 });
  assert.ok(Number.isFinite(r.fundacao.concreto_m3) && Number.isFinite(r.totais.kg_por_m2));
});

test('aco-7: pilar de concreto 30x40 não é aceito em altura para a qual fica fino demais', () => {
  const base = { sistema: 'trelica', largura: 20, comprimento: 40, pilares: 'concreto' };
  assert.throws(() => calcularCobertura({ ...base, alturaPilar: 25 }), /Pilar de concreto de 30x40 cm fica fino demais/);
  assert.throws(() => calcularCobertura({ ...base, alturaPilar: 100 }), /fino demais/);
  const r = calcularCobertura({ ...base, alturaPilar: 6 });
  assert.ok(r.avisos.some((a) => a.startsWith('Pilar de concreto') && a.includes('provisória')));
  assert.equal(r.desenho3d.pilares[0].perfil, 'concreto 30x40 cm');
  assert.ok(!r.pecas.some((p) => p.grupo === 'pilares'));
});

test('aco-9: pilar do meio leva o dobro da carga do telhado (peso do pilar contado uma vez só)', () => {
  const r = calcularCobertura({ sistema: 'trelica', largura: 80, comprimento: 60, alturaPilar: 6, V0: 30, telha: 'fibrocimento', tensaoSolo: 20 });
  const f = r.fundacao.sapata_carga_vertical, cg = r.cargas_kN_m2, B = r.sistema.distancia_porticos_m, vao = r.sistema.vao_m;
  const [borda, meio] = pilaresDe(r);
  const Rb = (cg.telha + cg.estrutura + cg.sobrecarga) * B * vao / 2 + borda.kg_m * 6 * 9.81 / 1000;
  const Rm = (cg.telha + cg.estrutura + cg.sobrecarga) * B * vao + meio.kg_m * 6 * 9.81 / 1000;
  assert.ok(Math.abs(f.lado_borda_m - Math.sqrt(Rb / 20)) < 0.02, `${f.lado_borda_m} x ${Math.sqrt(Rb / 20)}`);
  assert.ok(Math.abs(f.lado_meio_m - Math.sqrt(Rm / 20)) < 0.02, `${f.lado_meio_m} x ${Math.sqrt(Rm / 20)}`);
});

test('aco-6 (2ª rodada): distância entre pórticos fora da faixa dá erro em português com o nome do campo', () => {
  const base = { sistema: 'trelica', largura: 20, comprimento: 40 };
  const [min, max] = CONST.geometria.espacamento_porticos_faixa_m.valor;
  assert.equal(CONST.geometria.espacamento_porticos_faixa_m.conferir, true);
  for (const x of [1e-9, 0.01, 0.5, min - 0.01, max + 0.01, 1e9, NaN, Infinity, '6', null]) {
    assert.throws(() => calcularCobertura({ ...base, espacamentoPorticos: x }), (erro) => {
      assert.match(erro.message, /espacamentoPorticos \(distância entre pórticos, em m\) precisa ser número entre/, String(x));
      assert.ok(!/Invalid|array|length/i.test(erro.message), erro.message);
      return true;
    });
  }
  assert.ok(calcularCobertura({ ...base, espacamentoPorticos: min }).totais.kg_aco_estrutura > 0);
  // pelo automático o erro também sai uma vez só, em português (não repetido por sistema)
  assert.throws(() => calcularCobertura({ largura: 20, comprimento: 40, espacamentoPorticos: 1e-9 }), /^(?!.*Invalid).*espacamentoPorticos/);
});

test('degrau de vãos: largura já dividida em vãos avisa quanto aço sairia com mais uma fila de pilares', () => {
  // 60 m sai em 2 vãos e 60,5 m em 3: o peso cai na divisa. O aviso mostra a opção com mais pilares.
  for (const [largura, modulos] of [[60, 2], [60.5, 3], [90, 3], [90.5, 4]]) {
    const r = calcularCobertura({ sistema: 'trelica', largura, comprimento: 60, alturaPilar: 6 });
    assert.equal(r.sistema.modulos, modulos);
    const aviso = r.avisos.find((a) => a.startsWith('A conta dividiu a largura'));
    assert.ok(aviso, `largura ${largura}: ${r.avisos.join(' | ')}`);
    const mais = calcularCobertura({ sistema: 'trelica', largura, comprimento: 60, alturaPilar: 6, vaos: modulos + 1 });
    assert.ok(aviso.includes(`${r.totais.kg_aco_estrutura} kg`) && aviso.includes(`${mais.totais.kg_aco_estrutura} kg`), aviso);
    assert.ok(aviso.includes(`${modulos + 1} vãos`));
    assert.ok(!/undefined|NaN|\d\.\d/.test(aviso), aviso);
    // quem pede a quantidade de vãos não recebe a comparação
    assert.ok(!mais.avisos.some((a) => a.startsWith('A conta dividiu a largura')));
  }
  const auto = calcularCobertura({ largura: 60, comprimento: 60, alturaPilar: 6 });
  assert.ok(auto.avisos.some((a) => a.startsWith('A conta dividiu a largura')), 'o automático também avisa');
  const portico = calcularCobertura({ sistema: 'portico', largura: 40, comprimento: 60 });
  assert.ok(portico.avisos.some((a) => a.startsWith('A conta dividiu a largura de 40 m em 2 vãos')));
});

test('arco: o empuxo do tirante sai com nome próprio e é o mesmo número do aviso', () => {
  const r = calcularCobertura({ sistema: 'arco', largura: 30, comprimento: 100, V0: 35, alturaPilar: 8 });
  const s = r.sistema;
  assert.ok(s.empuxo_tirante_kN > 0);
  assert.equal(s.empuxo_carga_que_manda_kN, s.empuxo_kN);
  assert.ok(s.empuxo_kN >= s.empuxo_tirante_kN);
  assert.ok(r.avisos.some((a) => a.includes(`empuxo de ${Math.round(s.empuxo_tirante_kN)} kN`)), r.avisos.join(' | '));
  assert.match(s.empuxo_como_ler, /empuxo_tirante_kN/);
  // área do tirante sai do empuxo do tirante, não do outro
  const c = CONST.aco;
  assert.ok(Math.abs(s.tirante_area_cm2 - s.empuxo_tirante_kN * 1e3 / (c.fator_resistencia.valor * c.fy_perfil_dobrado_MPa.valor) / 100) < 0.06);
});

test('estimativa-16: perto do limite do vão livre, avisa quanto aço sairia com pilar no meio', () => {
  const r40 = calcularCobertura({ sistema: 'trelica', largura: 40, comprimento: 20, alturaPilar: 5 });
  const aviso = r40.avisos.find((a) => a.startsWith('Vão livre de 40 m'));
  assert.ok(aviso, r40.avisos.join(' | '));
  const dois = calcularCobertura({ sistema: 'trelica', largura: 40, comprimento: 20, alturaPilar: 5, vaos: 2 });
  assert.equal(dois.sistema.modulos, 2);
  assert.ok(aviso.includes(`${dois.totais.kg_aco_estrutura} kg`));
  assert.ok(dois.totais.kg_aco_estrutura < r40.totais.kg_aco_estrutura);
  assert.ok(!calcularCobertura({ sistema: 'trelica', largura: 20, comprimento: 20 }).avisos.some((a) => a.startsWith('Vão livre')));
});

test('textos dos avisos: sem undefined, sem NaN, com vírgula e nome do sistema em português', () => {
  const casos = [
    { largura: 20, comprimento: 32, uso: 'quadra', alturaPilar: 7 }, { largura: 120, comprimento: 300, alturaPilar: 10 },
    { largura: 37.5, comprimento: 150.5, V0: 32.5 }, { largura: 12, comprimento: 20, pilares: 'concreto', sistema: 'portico' },
    { largura: 50, comprimento: 40, sistema: 'arco' }, { largura: 5, comprimento: 8, telha: 'policarbonato_alveolar', alturaPilar: 2.8 },
  ];
  for (const entrada of casos) {
    const r = calcularCobertura(entrada);
    for (const a of r.avisos) {
      assert.ok(!/undefined|NaN|null|\d\.\d{1,2}(?!\d)/.test(a), a);
      assert.ok(!/trelica|portico|compararSistemas/.test(a), a);
    }
    for (const p of r.pecas) assert.ok(!/undefined|NaN|\d\.\d/.test(`${p.nome} ${p.perfil}`), `${p.nome} ${p.perfil}`);
  }
  assert.equal(compararSistemas({ largura: 20, comprimento: 32 }).length, 3);
});

test('exemplos/ batem com o que o motor calcula hoje', async () => {
  const { readFileSync } = await import('node:fs');
  for (const nome of ['galpao-30x100', 'cobertura-policarbonato-5x8', 'quadra-20x32']) {
    const ex = JSON.parse(readFileSync(new URL(`../exemplos/${nome}.json`, import.meta.url), 'utf8'));
    const { sistema, telha, pilares, uso, alturaPilar, V0, largura, comprimento } = ex.entrada;
    const r = JSON.parse(JSON.stringify(calcularCobertura({ sistema, telha, pilares, uso, alturaPilar, V0, largura, comprimento })));
    assert.deepEqual(r, ex, nome);
    assert.ok(!ex.avisos.some((a) => /a favor da segurança/i.test(a)));
  }
  const arco = JSON.parse(readFileSync(new URL('../exemplos/galpao-30x100.json', import.meta.url), 'utf8'));
  assert.ok(arco.pecas.some((p) => p.grupo === 'tirante'), 'o exemplo em arco traz o tirante');
});

test('item g da 2ª correção: "vaos" tem teto, com erro em português, e a sapata do arrancamento nunca pesa menos que a força', () => {
  // 1000 vãos em 20 m travava a conta; agora o motor diz quantos cabem
  for (const vaos of [6, 1000, 1e9]) {
    assert.throws(() => calcularCobertura({ largura: 20, comprimento: 40, vaos }), /vaos \(quantidade de vãos na largura\) é demais para esta largura: em 20 m cabem no máximo 5 vãos \(cada vão precisa ter pelo menos 4 m\)/, String(vaos));
  }
  assert.equal(calcularCobertura({ largura: 20, comprimento: 40, vaos: 5, sistema: 'trelica' }).sistema.modulos, 5);
  assert.equal(CONST.geometria.vao_min_por_modulo_m.valor, 4);
  // sapata: em várias medidas, alturas e ventos, peso do concreto >= arrancamento (lado arredondado para cima, em centímetros)
  let vistos = 0;
  for (const largura of [5, 8, 12, 20, 30]) for (const comprimento of [10, 40, 100]) for (const alturaPilar of [2.5, 4, 6, 9]) for (const V0 of [30, 40, 45]) {
    let r;
    try { r = calcularCobertura({ largura, comprimento, alturaPilar, V0 }); } catch { continue; }
    const seg = r.fundacao.com_arrancamento;
    if (!seg || !(r.fundacao.arrancamento_borda_kN > 0)) continue;
    vistos++;
    const peso = (lado) => lado ** 2 * seg.altura_m * CONST.fundacao.peso_concreto_kN_m3.valor;
    const onde = `${largura}x${comprimento} pilar ${alturaPilar} vento ${V0}`;
    // a força gravada tem 1 casa (até 0,05 kN de arredondamento); o lado sai em centímetros, sempre para cima
    assert.ok(peso(seg.lado_borda_m) >= r.fundacao.arrancamento_borda_kN - 0.05, `${onde}: borda ${peso(seg.lado_borda_m).toFixed(2)} kN x ${r.fundacao.arrancamento_borda_kN} kN`);
    if (r.fundacao.arrancamento_meio_kN > 0) assert.ok(peso(seg.lado_meio_m) >= r.fundacao.arrancamento_meio_kN - 0.05, `${onde}: meio`);
    for (const lado of [seg.lado_borda_m, seg.lado_meio_m]) assert.ok(Math.abs(lado * 100 - Math.round(lado * 100)) < 1e-6, `${onde}: lado ${lado}`);
  }
  assert.ok(vistos > 50, `só ${vistos} casos com arrancamento`);
});
