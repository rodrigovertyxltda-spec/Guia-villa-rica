import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimador as e, dados } from '../src/estimar-node.js';
import { avaliar, NIVEIS, lerNumero } from '../src/estimar.js';
import { conferir } from '../ferramentas/conferir-casas.mjs';

const ENTRADAS = {
  casa: { area: 60 }, ampliacao: { area: 15 }, reforma: { area: 8 }, telhado: { area: 70 },
  galpao: { largura: 12, comprimento: 24 }, muro: { comprimento: 25 }, piscina: { comprimento: 6, largura: 3 },
  calcada: { area: 30 }, fossa: { pessoas: 5 }, terraplenagem: { area: 300, desnivel: 1 }, pintura: { area: 60 }, poco: {}, 'caixa-dagua': {}, 'energia-solar': {},
};

test('as 14 opções dão preço nos 27 estados, com mínimo <= provável <= máximo', () => {
  assert.equal(e.listarOpcoes().length, 14);
  for (const { id } of e.listarOpcoes()) {
    for (const uf of e.ufs) {
      const r = e.estimar({ opcao: id, uf, entradas: ENTRADAS[id] });
      const { min, provavel, max } = r.referencia;
      assert.ok(min > 0 && min <= provavel && provavel <= max, `${id} ${uf}`);
      assert.ok(r.mercado.texto !== undefined);
      assert.ok(r.fontes.length >= 1);
    }
  }
});

test('cada resposta enche o termômetro até 100% e a faixa nunca abre', () => {
  for (const { id } of e.listarOpcoes()) {
    const respostas = {};
    let r = e.estimar({ opcao: id, uf: 'GO', entradas: ENTRADAS[id], respostas });
    let pct = r.precisao.pct;
    let largura = r.precisao.faixaPct.abaixo + r.precisao.faixaPct.acima;
    for (let i = 0; r.precisao.proxima && i < 20; i++) {
      const p = e.formulario(id, respostas).perguntas.find((x) => x.id === r.precisao.proxima.id);
      respostas[p.id] = p.padrao ?? p.opcoes[0].id;
      r = e.estimar({ opcao: id, uf: 'GO', entradas: ENTRADAS[id], respostas });
      assert.ok(r.precisao.pct >= pct, `${id}: termômetro desceu`);
      const l = r.precisao.faixaPct.abaixo + r.precisao.faixaPct.acima;
      // responder com a opção padrão não pode abrir a faixa (tolerância de 1 ponto do arredondamento)
      if (p.padrao) assert.ok(l <= largura + 1, `${id}: faixa abriu ao responder ${p.id}`);
      pct = r.precisao.pct;
      largura = l;
    }
    // tudo respondido: a parte das perguntas chega a 100; o número mostrado é o menor entre ela, a largura da faixa
    // e o teto de poucas obras (dados/opcoes.json, termometro)
    assert.equal(r.precisao.partes.perguntas, 100, id);
    assert.equal(r.precisao.pct, Math.min(100, r.precisao.partes.faixa, r.precisao.partes.poucasObras), id);
    assert.equal(r.precisao.proxima, null, id);
  }
  // onde a faixa medida é fina e há 5 obras ou mais, tudo respondido dá 100%
  for (const [id, resp] of [['casa', {}], ['calcada', {}], ['muro', { tipo: 'muro-tijolo', acabamento: 'reboco-1', chao: 'firme' }]]) {
    const form = e.formulario(id, resp).perguntas;
    const tudo = { ...Object.fromEntries(form.filter((p) => p.padrao != null).map((p) => [p.id, p.padrao])), ...resp };
    assert.equal(e.estimar({ opcao: id, uf: 'GO', entradas: ENTRADAS[id], respostas: tudo }).precisao.pct, 100, id);
  }
});

test('casa: a pergunta que mais mexe no preço vem primeiro', () => {
  const r = e.estimar({ opcao: 'casa', uf: 'SP', entradas: { area: 54 } });
  const imp = r.precisao.faltam.map((f) => f.impacto);
  assert.deepEqual(imp, [...imp].sort((a, b) => b - a));
  assert.equal(r.precisao.proxima.id, r.precisao.faltam[0].id);
  assert.equal(r.precisao.pct, 25);
});

test('mesma pergunta, mesma resposta (determinístico)', () => {
  const p = { opcao: 'casa', uf: 'BA', entradas: { area: 54 }, respostas: { padrao: 'medio', banheiros: '2' } };
  assert.deepEqual(e.estimar(p), e.estimar(p));
});

test('padrão mais alto custa mais; sobrado e mais banheiros também', () => {
  const t = (respostas) => e.estimar({ opcao: 'casa', uf: 'MG', entradas: { area: 54 }, respostas }).referencia.provavel;
  assert.ok(t({ padrao: 'popular' }) < t({ padrao: 'medio' }));
  assert.ok(t({ padrao: 'medio' }) < t({ padrao: 'alto' }));
  assert.ok(t({ banheiros: '1' }) < t({ banheiros: '2' }));
  assert.ok(t({ esgoto: 'rede' }) < t({ esgoto: 'fossa' }));
});

test('toda linha tem código oficial e fonte', () => {
  for (const { id } of e.listarOpcoes()) {
    const r = e.estimar({ opcao: id, uf: 'PA', entradas: ENTRADAS[id] });
    for (const l of r.linhas) {
      assert.ok(l.fonte, `${id} ${l.cod}`);
      assert.ok(l.unitario > 0, `${id} ${l.cod} sem preço`);
      if (l.cod.startsWith('R:')) {
        // preço medido em licitações: o item diz quantas e de onde, e o arquivo das obras existe
        const it = dados.reais.itens[l.cod.slice(2)];
        assert.ok(it && it.n >= 1 && it.como && it.obras.startsWith('dados/obras-reais-'), l.cod);
        assert.match(l.fonte, /licitaç(ão real|ões reais)/);
      } else if (!l.fonte.startsWith('planilha')) assert.ok(dados.sinapi.composicoes[l.cod], `${l.cod} fora do SINAPI`);
    }
  }
  for (const l of dados.casa.linhas) {
    assert.ok(['sinapi', 'sinapi-adaptada', 'sinapi-substituta', 'planilha'].includes(l.origem), l.cod);
    if (l.origem === 'planilha') assert.ok(l.precoCentavosMG > 0, l.cod);
  }
  assert.match(dados.casa.fonte.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\//);
});

test('fossa: tamanho pelo número de pessoas que a composição oficial informa', () => {
  const cods = (pessoas, respostas = {}) => e.estimar({ opcao: 'fossa', uf: 'GO', entradas: { pessoas }, respostas }).linhas.map((l) => l.cod);
  assert.ok(cods(5).includes('98052') && cods(5).includes('98062'));
  assert.ok(cods(6).includes('98053') && cods(6).includes('98063'));
  assert.ok(cods(10, { material: 'alvenaria', filtro: 'sim' }).includes('98083'));
  assert.ok(cods(10, { material: 'alvenaria', filtro: 'sim' }).includes('98089'));
  const muitos = e.estimar({ opcao: 'fossa', uf: 'GO', entradas: { pessoas: 30 } });
  assert.ok(muitos.avisos.some((a) => a.includes('Mais de')));
});

test('galpão usa o aço do motor de cobertura a preço de kg da tesoura oficial', () => {
  const r = e.estimar({ opcao: 'galpao', uf: 'GO', entradas: { largura: 12, comprimento: 20, alturaPilar: 5 } });
  const aco = r.linhas.find((l) => l.cod === '92620');
  const kgs = ['portico', 'trelica'].map((sistema) => dados.cobertura({ largura: 12, comprimento: 20, alturaPilar: 5, telha: 'aco_trapezoidal', sistema }).totais.kg_aco_estrutura);
  const kg = Math.min(...kgs);
  assert.ok(aco.nota.startsWith(`${kg} kg`));
  assert.ok(r.avisos.some((a) => a.includes('ART')));
  assert.ok(!r.avisos.some((a) => /Sistema escolhido: arco/.test(a)), 'galpão não pode sair em arco');
  assert.ok(r.linhas.some((l) => l.cod === '104918'), 'aço da sapata com a composição de sapata');
});

test('pedidos errados dão erro claro', () => {
  assert.throws(() => e.estimar({ opcao: 'casa', uf: 'XX', entradas: { area: 50 } }), /estado/);
  assert.throws(() => e.estimar({ opcao: 'casa', uf: 'GO', entradas: {} }), /falta area/);
  assert.throws(() => e.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 5000 } }), /fora do limite/);
  assert.throws(() => e.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 50 }, respostas: { padrao: 'luxo' } }), /não existe/);
  assert.throws(() => e.estimar({ opcao: 'castelo', uf: 'GO', entradas: {} }), /não existe/);
});

test('a conta é segura: só números, variáveis conhecidas e funções da lista', () => {
  assert.equal(avaliar('2*(area+1)-sqrt(16)', { area: 3 }), 4);
  assert.equal(avaliar('max(1,ceil(d/15))', { d: 31 }), 3);
  assert.throws(() => avaliar('process.exit()', {}));
  assert.throws(() => avaliar('constructor(5)', {}));
  assert.throws(() => avaliar('toString', {}));
  assert.throws(() => avaliar('constructor', {}));
  assert.throws(() => avaliar('area', {}));
  assert.throws(() => avaliar('1/0', {}));
});

test('serviço avulso: todos dão preço nos 27 estados; até 6 mais pedidos por grupo; busca', () => {
  for (const g of dados.avulsos.grupos) {
    for (const s of g.servicos) {
      for (const uf of e.ufs) {
        const r = e.estimarAvulso({ servico: s.id, uf, q: 2, opcao: s.opcoes?.[0].id });
        assert.ok(r.referencia.min > 0 && r.referencia.min <= r.referencia.provavel && r.referencia.provavel <= r.referencia.max, `${s.id} ${uf}`);
      }
    }
  }
  for (const g of e.maisPedidos()) assert.ok(g.servicos.length >= 1 && g.servicos.length <= 6, g.id);
  assert.ok(e.buscarServicos('tomada').servicos.some((s) => s.id === 'tomada'));
  assert.ok(e.buscarServicos('box').semReferencia.length === 1);
  const uma = e.estimarAvulso({ servico: 'porta-madeira', uf: 'GO', q: 1 }).referencia.provavel;
  assert.ok(Math.abs(e.estimarAvulso({ servico: 'porta-madeira', uf: 'GO', q: 3 }).referencia.provavel - uma * 3) <= 2);
});

test('obras reais: BDI, mercado e conferência batem com o que está gravado', () => {
  const o = dados.obras;
  assert.equal(o.bdi.mediana, 22.23);
  assert.equal(o.bdi.n, 11);
  assert.equal(o.mercado.n, 7);
  for (const x of o.obras) assert.match(x.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\/\d{14}\/\d{4}\/\d+$/);
  const agora = conferir();
  assert.equal(agora.abaixo, o.conferencia.abaixo);
  assert.equal(agora.acima, o.conferencia.acima);
  assert.ok(agora.n >= 8);
  // toda licitação conferida cai dentro da margem em volta da mediana
  for (const l of agora.obras.filter((x) => !x.fora)) {
    assert.ok(l.razaoTela >= agora.medianaRazao * (1 - agora.abaixo) - 1e-9 && l.razaoTela <= agora.medianaRazao * (1 + agora.acima) + 1e-9, l.municipio);
  }
  // pedido do grupo dados: obra marcada com foraDaConferencia no arquivo de obras nunca entra na margem
  for (const x of o.obras.filter((y) => y.foraDaConferencia)) assert.ok(agora.obras.find((l) => l.id === x.id).fora, x.municipio);
});

const prov = (opcao, entradas, respostas) => e.estimar({ opcao, uf: 'GO', entradas, respostas }).referencia.provavel;

test('coerência: sobrado > térrea, laje >= cerâmica, reforma completa > banheiro', () => {
  for (const area of [54, 100]) {
    assert.ok(prov('casa', { area }, { andares: 'sobrado' }) > prov('casa', { area }, { andares: 'terrea' }), `sobrado ${area}`);
    assert.ok(prov('casa', { area }, { telhado: 'laje' }) >= prov('casa', { area }, { telhado: 'ceramica' }), `laje ${area}`);
  }
  assert.ok(prov('telhado', { area: 60 }, { telhado: 'laje' }) >= prov('telhado', { area: 60 }, { telhado: 'ceramica' }));
  assert.ok(prov('reforma', { area: 30 }, { tipo: 'completa' }) > prov('reforma', { area: 5 }, { tipo: 'banheiro' }));
  assert.throws(() => e.estimar({ opcao: 'reforma', uf: 'GO', entradas: { area: 10 }, respostas: { tipo: 'completa' } }), /30 m²/);
});

test('pergunta condicional conta no termômetro; formulário e estimativa pedem as mesmas perguntas', () => {
  const r = e.estimar({ opcao: 'reforma', uf: 'GO', entradas: { area: 6 }, respostas: { tipo: 'banheiro', padrao: 'popular' } });
  assert.ok(r.precisao.pct < 100);
  assert.deepEqual(r.precisao.faltam.map(f => f.id).sort(), ['encanamento', 'uso']);
  for (const { id } of e.listarOpcoes()) {
    const form = e.formulario(id).perguntas.map(p => p.id).sort();
    const faltam = e.estimar({ opcao: id, uf: 'GO', entradas: ENTRADAS[id] }).precisao.faltam.map(f => f.id).sort();
    assert.deepEqual(form, faltam, id);
  }
  assert.throws(() => e.formulario('reforma', { tipo: 'x' }), /não existe/);
});

test('avulso: quantidade multiplica o kit; opção errada dá erro', () => {
  const um = e.estimarAvulso({ servico: 'caixa-dagua', uf: 'GO', q: 1, opcao: '1000' }).referencia.provavel;
  const tres = e.estimarAvulso({ servico: 'caixa-dagua', uf: 'GO', q: 3, opcao: '1000' }).referencia.provavel;
  assert.ok(Math.abs(tres - 3 * um) <= 2);
  assert.throws(() => e.estimarAvulso({ servico: 'caixa-dagua', uf: 'GO', opcao: 'x' }), /não existe/);
});

test('opção do meio de pergunta sem padrão (ninguém escolheu) não gera alerta para o engenheiro', () => {
  assert.deepEqual(e.estimar({ opcao: 'ampliacao', uf: 'GO', entradas: { area: 15 } }).revisarEngenheiro, []);
});

test('telhado "só trocar as telhas" não cobra madeira nova em nenhuma telha', () => {
  const madeira = ['92539', '92543', '92548', '92558', '102233'];
  for (const telhado of ['ceramica', 'concreto', 'fibrocimento', 'aco', 'termoacustica']) {
    const r = e.estimar({ opcao: 'telhado', uf: 'GO', entradas: { area: 60 }, respostas: { telhado, estrutura: 'aproveita' } });
    const sobrou = r.linhas.filter((l) => madeira.includes(l.cod)).map((l) => l.cod);
    assert.deepEqual(sobrou, [], telhado);
  }
});

test('galpão: as licitações reais (atualizadas pelo IBGE) caem dentro da faixa do motor', async () => {
  const { readFileSync } = await import('node:fs');
  const b = JSON.parse(readFileSync(new URL('../dados/obras-reais-galpao.json', import.meta.url), 'utf8'));
  const inc = dados.opcoes.opcoes.find((o) => o.id === 'galpao').incerteza;
  for (const c of b.conferencia.obras) assert.ok(c.razao >= 1 - inc.abaixo - 0.005 && c.razao <= 1 + inc.acima + 0.005, c.municipio);
  assert.ok(b.conferencia.n >= 10);
});

test('telhado: as licitações reais na conta caem dentro da faixa medida em volta da mediana', async () => {
  const { readFileSync } = await import('node:fs');
  const b = JSON.parse(readFileSync(new URL('../dados/obras-reais-telhado.json', import.meta.url), 'utf8'));
  const inc = dados.opcoes.opcoes.find((o) => o.id === 'telhado').incerteza;
  const med = b.conferencia.mediana;
  const dentro = b.obras.filter((o) => o.razao != null && !o.foraDaConferencia);
  assert.equal(dentro.length, b.conferencia.n);
  for (const o of dentro) assert.ok(o.razao >= med * (1 - inc.abaixo) - 0.005 && o.razao <= med * (1 + inc.acima) + 0.005, o.municipio);
});

test('piscina e fossa: todas as licitações reais (até as fora da conta) caem na faixa do motor', async () => {
  const { readFileSync } = await import('node:fs');
  for (const op of ['piscina', 'fossa']) {
    const b = JSON.parse(readFileSync(new URL(`../dados/obras-reais-${op}.json`, import.meta.url), 'utf8'));
    const inc = dados.opcoes.opcoes.find((o) => o.id === op).incerteza;
    const com = b.obras.filter((o) => o.razao != null && !o.fora);
    assert.ok(com.length >= 5, op);
    for (const o of com) assert.ok(o.razao >= 1 - inc.abaixo - 0.005 && o.razao <= 1 + inc.acima + 0.005, `${op} ${o.municipio} ${o.razao}`);
  }
});

test('piscina: pastilha, uma impermeabilização só, bomba de 1 CV acima de 30 m² e concreto armado sem bloco', () => {
  const p = (c, l, r = {}) => e.estimar({ opcao: 'piscina', uf: 'GO', entradas: { comprimento: c, largura: l }, respostas: r }).linhas.map((x) => x.cod);
  const pequena = p(6, 3);
  assert.ok(pequena.includes('104617') && pequena.includes('98555') && pequena.includes('102111'));
  assert.ok(!pequena.includes('87273') && !pequena.includes('98546') && !pequena.includes('98562') && !pequena.includes('102113'));
  const grande = p(8, 4);
  assert.ok(grande.includes('102113') && !grande.includes('102111'));
  const concreto = p(8, 4, { estrutura: 'concreto' });
  assert.ok(!concreto.includes('89282') && concreto.includes('92415'));
});

test('fossa: acima do maior sumidouro usa um só (não multiplica) e a de alvenaria leva o fator medido', () => {
  const r = e.estimar({ opcao: 'fossa', uf: 'SC', entradas: { pessoas: 13 } });
  const sum = r.linhas.filter((l) => l.cod === '98065');
  assert.equal(sum.length, 1);
  assert.equal(sum[0].qtd, 1);
  assert.ok(r.avisos.some((a) => a.includes('maior sumidouro')));
  const a = e.estimar({ opcao: 'fossa', uf: 'MG', entradas: { pessoas: 5 }, respostas: { material: 'alvenaria' } });
  assert.ok(a.linhas.find((l) => l.cod === '98082').fonte.includes('× 0,55'));
});

test('muro e calçada: as licitações reais na conta caem dentro da faixa medida em volta da mediana', async () => {
  const { readFileSync } = await import('node:fs');
  for (const op of ['muro', 'calcada']) {
    const b = JSON.parse(readFileSync(new URL(`../dados/obras-reais-${op}.json`, import.meta.url), 'utf8'));
    const inc = dados.opcoes.opcoes.find((o) => o.id === op).incerteza;
    const med = b.conferencia.mediana;
    const dentro = b.obras.filter((o) => o.razao != null && !o.fora && !o.foraDaConferencia);
    assert.equal(dentro.length, b.conferencia.n, op);
    for (const o of dentro) assert.ok(o.razao >= med * (1 - inc.abaixo) - 0.005 && o.razao <= med * (1 + inc.acima) + 0.005, `${op} ${o.municipio} ${o.razao}`);
  }
});

test('calçada: intertravado de passeio, base regularizada, tátil e concreto armado por m²', () => {
  const c = (r, en = {}) => e.estimar({ opcao: 'calcada', uf: 'GO', entradas: { area: 100, ...en }, respostas: r }).linhas.map((l) => l.cod);
  assert.ok(c({ tipo: 'intertravado' }).includes('92396') && !c({ tipo: 'intertravado' }).includes('92397'));
  assert.ok(c({ tipo: 'concreto' }).includes('100576'));
  assert.ok(c({ tipo: 'concreto-armado' }).includes('94992'));
  assert.ok(c({ tipo: 'concreto' }, { tatil: 10 }).includes('104658'));
  assert.ok(!c({ tipo: 'concreto' }).includes('104658'));
});

test('muro: bloco de concreto leva cinta e impermeabilização; chão fraco põe broca', () => {
  const m = (r) => e.estimar({ opcao: 'muro', uf: 'GO', entradas: { comprimento: 30, altura: 2 }, respostas: r }).linhas.map((l) => l.cod);
  assert.ok(m({ tipo: 'muro-bloco-concreto' }).includes('98557'));
  assert.ok(m({ tipo: 'muro-tijolo', chao: 'fraco' }).includes('101175'));
  assert.ok(!m({ tipo: 'muro-tijolo' }).includes('101175'));
});

test('reforma e ampliação: prédio coletivo usa o fator medido; as obras ficam na margem medida', async () => {
  const { readFileSync } = await import('node:fs');
  for (const op of ['reforma', 'ampliacao']) {
    const b = JSON.parse(readFileSync(new URL(`../dados/obras-reais-${op}.json`, import.meta.url), 'utf8'));
    const med = dados.opcoes.opcoes.find((o) => o.id === op).medido;
    for (const [tipo, m] of Object.entries(med)) {
      if (tipo === 'fonte') continue;
      const c = b.conferencia[tipo];
      assert.equal(m.n, c.n, `${op} ${tipo}`);
      const dentro = b.obras.filter((o) => o.tipo === tipo && o.razao != null && !o.foraDaConferencia);
      assert.equal(dentro.length, c.n, `${op} ${tipo}`);
      for (const o of dentro) assert.ok(o.razao >= c.mediana * (1 - m.incerteza.abaixo) - 0.01 && o.razao <= c.mediana * (1 + m.incerteza.acima) + 0.01, `${op} ${tipo} ${o.municipio} ${o.razao}`);
    }
  }
  const r = (uso) => e.estimar({ opcao: 'reforma', uf: 'GO', entradas: { area: 30 }, respostas: { tipo: 'banheiro', uso } });
  const casa = r('casa'); const col = r('coletivo');
  const f = dados.opcoes.opcoes.find((o) => o.id === 'reforma').medido.banheiro.fator;
  assert.ok(Math.abs(col.referencia.provavel / casa.referencia.provavel - f) < 0.02);
  assert.ok(col.linhas[0].fonte.includes(`× ${String(f).replace('.', ',')}`));
  assert.ok((col.referencia.max - col.referencia.provavel) / col.referencia.provavel > (casa.referencia.max - casa.referencia.provavel) / casa.referencia.provavel);
});

test('reforma: massa, vinílico e contrapiso; completa com telhado e forro', () => {
  const c = (r, area = 40) => e.estimar({ opcao: 'reforma', uf: 'GO', entradas: { area }, respostas: r }).linhas.map((l) => l.cod);
  assert.ok(c({ tipo: 'pintura', preparo: 'massa' }).includes('88495') && !c({ tipo: 'pintura' }).includes('88495'));
  assert.ok(c({ tipo: 'piso', pisoNovo: 'vinilico' }).includes('101727') && !c({ tipo: 'piso', pisoNovo: 'vinilico' }).includes('87248'));
  assert.ok(c({ tipo: 'piso', contrapiso: 'nao' }).includes('87630'));
  const comp = c({ tipo: 'completa', telhadoJunto: 'sim', forroJunto: 'sim' }, 80);
  assert.ok(comp.includes('94447') && comp.includes('96111'));
  assert.ok(e.estimar({ opcao: 'reforma', uf: 'GO', entradas: { area: 1500 }, respostas: { tipo: 'pintura' } }));
});

test('ampliação: coberta sem piso e sem parede; banheiro com azulejo na parede toda; cozinha fechada', () => {
  const x = (r, area = 30) => e.estimar({ opcao: 'ampliacao', uf: 'GO', entradas: { area }, respostas: r });
  const cob = x({ tipo: 'coberta' });
  assert.ok(!cob.linhas.some((l) => l.etapa === 'piso' || l.etapa === 'alvenaria'));
  assert.ok(x({ tipo: 'coberta', pisoCoberta: 'concreto' }).linhas.some((l) => l.cod === '94994'));
  assert.ok(x({ tipo: 'comodo' }).referencia.provavel > cob.referencia.provavel * 1.8);
  const ban = x({ tipo: 'banheiro' }, 6).linhas;
  const az = ban.filter((l) => l.cod === '87273').reduce((a, l) => a + l.qtd, 0);
  assert.ok(az > 6 * 3 && !ban.some((l) => l.cod === '93441' || l.cod === '86925'));
  const coz = x({ tipo: 'cozinha' }, 12).linhas;
  assert.ok(coz.some((l) => l.cod === '87273' && Math.abs(l.qtd - 18) < 0.01) && coz.some((l) => l.cod === '93441'));
});

test('terraplenagem: volumes iguais aos da ferramenta de nível; sobra e falta de terra; pedra e desnível alto', () => {
  const x = (r, ent = { area: 300, desnivel: 1 }) => e.estimar({ opcao: 'terraplenagem', uf: 'GO', entradas: ent, respostas: r });
  const q = (r, cod) => r.linhas.filter((l) => l.cod === cod).reduce((a, l) => a + l.qtd, 0);
  const meio = x({ como: 'meio' });
  assert.equal(q(meio, '101114'), 75); // caimento em degrau (o padrão): área x desnível / 4, como no Nível do terreno; em rampa por igual é / 8
  assert.equal(q(meio, '96385'), 75);
  const baixa = x({ como: 'baixar' }, { area: 300, desnivel: 1, dmt: 5 });
  assert.equal(q(baixa, '101134'), 150); // área x desnível / 2
  assert.ok(Math.abs(q(baixa, '95875') - 150 * 1.25 * 5) < 0.01);
  // subir: terra comprada ou de perto, preço medido nas licitações (com frete e compactação)
  const sobe = x({ como: 'subir', terra: 'comprar' });
  const perto = x({ como: 'subir', terra: 'perto' });
  assert.equal(q(sobe, 'R:aterro-terra-comprada'), 150);
  assert.equal(q(perto, 'R:aterro-jazida'), 150);
  assert.ok(sobe.referencia.provavel > perto.referencia.provavel);
  assert.ok(sobe.referencia.provavel > baixa.referencia.provavel && baixa.referencia.provavel > meio.referencia.provavel);
  // o frete da máquina entra sempre, uma vez, e não recebe o fator de lote pequeno
  const mob = meio.linhas.find((l) => l.cod === 'R:terra-mobilizacao');
  assert.ok(mob && mob.qtd === 1 && !mob.fonte.includes('×'));
  // lote pequeno: fator medido nas linhas da tabela e aviso; lote grande sem fator
  assert.ok(meio.linhas.find((l) => l.cod === '101114').fonte.includes('× 1,78'));
  assert.ok(meio.avisos.some((a) => a.includes('Lote pequeno')));
  // (o fator inteiro vale até 3.000 m²; dali até 3.000 x 1,78 = 5.340 m² ele desce aos poucos; depois some)
  const grande = x({ como: 'meio' }, { area: 5400, desnivel: 1 });
  assert.ok(!grande.linhas.find((l) => l.cod === '101114').fonte.includes('×') && !grande.avisos.some((a) => a.includes('Lote pequeno')));
  // distância do bota-fora só aparece quando sobra terra
  assert.deepEqual(e.formulario('terraplenagem', { como: 'meio' }).entradas.map((y) => y.id), ['area', 'desnivel']);
  assert.ok(e.formulario('terraplenagem', { como: 'baixar' }).entradas.some((y) => y.id === 'dmt'));
  const pedra = x({ como: 'meio', solo: 'pedra' });
  assert.ok(q(pedra, '101119') === 75 && q(pedra, '101114') === 0 && pedra.revisarEngenheiro.length > 0);
  assert.ok(x({ limpeza: 'arvores' }).avisos.some((a) => a.includes('autorização')));
  const alto = x({ como: 'meio' }, { area: 300, desnivel: 2 });
  assert.ok(alto.avisos.some((a) => a.includes('arrimo')) && alto.revisarEngenheiro.length > 0);
  assert.ok(!meio.avisos.some((a) => a.includes('arrimo')));
  const plano = x({ como: 'meio', limpeza: 'limpo' }, { area: 300, desnivel: 0 });
  assert.deepEqual([...new Set(plano.linhas.map((l) => l.cod))], ['R:terra-mobilizacao']);
});

test('pintura: parede pela área do chão, teto opcional, tinta, massa, fachada, grade e sobrado', () => {
  const x = (r, ent = { area: 60 }) => e.estimar({ opcao: 'pintura', uf: 'GO', entradas: ent, respostas: r });
  const q = (r, cod) => r.linhas.filter((l) => l.cod === cod).reduce((a, l) => a + l.qtd, 0);
  const dentro = x({ onde: 'interna' });
  assert.ok(Math.abs(q(dentro, '104642') - 60 * 2.09) < 0.01); // casa: paredes dos dois lados ~ 2,09 x área
  assert.ok(Math.abs(q(x({ onde: 'interna' }, { area: 12 }), '104642') - (4 * Math.sqrt(12) * 2.6 - 1.7)) < 0.01); // cômodo: perímetro x pé-direito
  assert.equal(q(dentro, '104640'), 60);
  assert.equal(q(x({ onde: 'interna', teto: 'nao' }), '104640') + q(x({ onde: 'interna', teto: 'nao' }), '88484'), 0);
  const prem = x({ onde: 'interna', tinta: 'premium' }), eco = x({ onde: 'interna', tinta: 'economica' });
  assert.ok(prem.referencia.provavel > dentro.referencia.provavel && dentro.referencia.provavel > eco.referencia.provavel);
  assert.ok(q(x({ onde: 'interna', preparo: 'massa2' }), '88497') > 0);
  const fora = x({ onde: 'externa' });
  assert.ok(q(fora, '95626') > 0 && q(fora, '104642') === 0);
  assert.ok(q(x({ onde: 'externa', fachadaAcab: 'textura' }), '88423') > 0);
  const ambas = x({ onde: 'ambas' });
  assert.ok(Math.abs(ambas.composicao.direto - dentro.composicao.direto - fora.composicao.direto) < 5);
  assert.equal(q(x({ onde: 'interna' }, { area: 60, grade: 12 }), '100758'), 12);
  assert.ok(x({ onde: 'externa' }, { area: 120, pavimentos: 2 }).avisos.some((a) => a.includes('andaime')));
  assert.ok(x({ descascando: 'sim' }).avisos.some((a) => a.includes('raspada')));
});

test('poço, caixa d\'água e solar: preço medido em licitações reais, fator conferido e faixa sem número negativo', async () => {
  const { readFileSync } = await import('node:fs');
  const x = (o, ent, r) => e.estimar({ opcao: o, uf: 'GO', entradas: ent, respostas: r });
  for (const [o, arq] of [['poco', 'poco'], ['caixa-dagua', 'reservatorio'], ['energia-solar', 'solar']]) {
    const conf = JSON.parse(readFileSync(new URL(`../dados/obras-reais-${arq}.json`, import.meta.url), 'utf8'));
    // depois do ajuste, a mediana das obras na conta é 1 e todas ficam dentro da margem da opção
    const dentro = conf.obras.filter((b) => !b.foraDaConferencia).map((b) => b.razaoDepoisDoAjuste);
    assert.ok(dentro.length >= 12, o);
    const inc = dados.opcoes.opcoes.find((y) => y.id === o).incerteza;
    for (const r of dentro) assert.ok(r >= 1 - inc.abaixo - 0.01 && r <= 1 + inc.acima + 0.01, `${o} ${r}`);
    for (const b of conf.obras) assert.match(b.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\//);
    const r = x(o, {}, {});
    assert.ok(r.referencia.min > 0 && r.mercado.provavel < r.referencia.provavel * 1.001, o);
    assert.ok(r.fontes.some((f) => f.texto.includes('licitações reais')), o);
    // o preço não muda por estado
    assert.equal(x(o, {}, {}).referencia.provavel, e.estimar({ opcao: o, uf: 'SP', entradas: {}, respostas: {} }).referencia.provavel);
  }
  // poço: parte fixa + metro; bomba cresce com a profundidade
  const p100 = x('poco', { profundidade: 100 }, { bomba: 'nao' }).referencia.provavel;
  const p200 = x('poco', { profundidade: 200 }, { bomba: 'nao' }).referencia.provavel;
  const it = dados.reais.itens;
  assert.ok(Math.abs(p200 - p100 - 100 * it['poco-metro'].valor) < 100);
  assert.ok(x('poco', { profundidade: 100 }, { bomba: 'sim' }).referencia.provavel > p100);
  // caixa: maior custa mais; tubular 15% menos no tanque; base soma fixo + litros
  const c = (cap, t = 'taca', b = 'nao') => x('caixa-dagua', {}, { capacidade: cap, tipo: t, base: b }).referencia.provavel;
  assert.ok(c('5000') < c('10000') && c('10000') < c('20000') && c('30000') < c('50000'));
  assert.ok(Math.abs(c('20000', 'tubular') / c('20000') - 0.85) < 0.001);
  assert.ok(Math.abs(c('20000', 'taca', 'sim') - c('20000') - (it['caixa-base-fixo'].valor + 20 * it['caixa-base-mil-litros'].valor)) < 100);
  // solar: kWp = consumo / 120; telhado de barro 5% e chão 15% a mais; aquecedor pela tabela oficial
  const s = x('energia-solar', { consumo: 600 }, { tipo: 'fotovoltaica', onde: 'metalico' });
  assert.ok(Math.abs(s.linhas.find((l) => l.cod === 'R:solar-kwp').qtd - 5) < 0.001);
  assert.ok(Math.abs(x('energia-solar', { consumo: 600 }, { tipo: 'fotovoltaica', onde: 'solo' }).referencia.provavel / s.referencia.provavel - 1.15) < 0.001);
  const aq = x('energia-solar', {}, { tipo: 'aquecedor', pessoas: '5a6' });
  assert.ok(aq.linhas.some((l) => l.cod === '103521') && !aq.linhas.some((l) => l.cod === 'R:solar-kwp'));
  // sem resposta, a pergunta que troca o produto (placa x aquecedor) não deixa a faixa negativa
  assert.ok(x('energia-solar', {}, {}).referencia.min > 0);
});

test('formulário só pede a medida que a resposta usa (consumo só na fotovoltaica)', () => {
  const ids = (r) => e.formulario('energia-solar', r).entradas.map((e) => e.id);
  assert.deepEqual(ids({ tipo: 'aquecedor' }), []);
  assert.deepEqual(ids({ tipo: 'fotovoltaica' }), ['consumo']);
  assert.deepEqual(ids({}), ['consumo']);
});

test('terraplenagem: conferida em licitações reais, cada uma com link, e mercado medido', async () => {
  const { readFileSync } = await import('node:fs');
  const conf = JSON.parse(readFileSync(new URL('../dados/obras-reais-terraplenagem.json', import.meta.url), 'utf8'));
  const dentro = conf.obras.filter((b) => !b.foraDaConferencia).map((b) => b.razaoDepoisDoAjuste);
  assert.ok(dentro.length >= 10);
  const inc = dados.opcoes.opcoes.find((y) => y.id === 'terraplenagem').incerteza;
  for (const r of dentro) assert.ok(r >= 1 - inc.abaixo - 0.01 && r <= 1 + inc.acima + 0.01, String(r));
  for (const b of conf.obras) assert.match(b.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\//);
  for (const b of conf.foraDaConta) assert.ok(b.motivo && b.pncp, b.pasta);
  const r = e.estimar({ opcao: 'terraplenagem', uf: 'GO', entradas: { area: 300, desnivel: 1 }, respostas: {} });
  assert.ok(r.referencia.min > 0 && r.mercado.provavel < r.referencia.provavel);
});

test('pintura: conferida por m² pintado em orçamentos reais, cada um com link', async () => {
  const { readFileSync } = await import('node:fs');
  const conf = JSON.parse(readFileSync(new URL('../dados/obras-reais-pintura.json', import.meta.url), 'utf8'));
  const inc = dados.opcoes.opcoes.find((y) => y.id === 'pintura').incerteza;
  const dentro = conf.obras.filter((b) => !b.foraDaConferencia).map((b) => b.razaoDepoisDoAjuste);
  assert.ok(dentro.length >= 10);
  for (const r of dentro) assert.ok(r >= 1 - inc.abaixo - 0.01 && r <= 1 + inc.acima + 0.01, String(r));
  for (const b of [...conf.obras, ...conf.foraDaConta]) assert.match(b.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\//);
  const r = e.estimar({ opcao: 'pintura', uf: 'GO', entradas: { area: 60 }, respostas: {} });
  assert.ok(r.referencia.min > 0 && r.mercado.provavel < r.referencia.provavel);
});

// ---------------------------------------------------------------------------------------------
// Conferência de 19/12/2026: cada teste abaixo leva o nome do achado que ele trava.
// ---------------------------------------------------------------------------------------------
import { readFileSync as lerArquivo } from 'node:fs';

const lerDados = (nome) => JSON.parse(lerArquivo(new URL(`../dados/${nome}`, import.meta.url), 'utf8'));
const opcaoDe = (id) => dados.opcoes.opcoes.find((o) => o.id === id);
const E = (opcao, entradas, respostas, uf = 'GO') => e.estimar({ opcao, uf, entradas, respostas });
// conjunto de todos os cenários ainda possíveis (a faixa mostrada, ou seMudar quando a faixa supõe uma resposta)
const todos = (r) => r.referencia.seMudar || r.referencia;
// o rótulo que a regra do número manda (dados/opcoes.json, termometro.niveis): o mesmo número, a mesma tabela
const rotuloDoPct = (pr) => {
  const T = dados.opcoes.termometro;
  const nivel = NIVEIS.find((n) => pr.pct >= n[0]);
  return !pr.faltam.length && nivel[1] === 'baixa' ? T.faixaLarga.rotuloTudoRespondido : nivel[2];
};
const obraDaCasa = (id) => dados.obras.obras.find((o) => o.id === id);
// medidas nos limites e no meio de cada campo (inteiro onde o campo pede inteiro)
function grades(op) {
  let lista = [{}];
  for (const en of op.entradas) {
    const meio = en.inteiro ? Math.round((en.min + en.max) / 2) : (en.min + en.max) / 2;
    const novos = [];
    for (const base of lista) for (const v of [en.min, meio, en.max]) novos.push({ ...base, [en.id]: v });
    lista = novos;
  }
  return lista;
}
// sorteio que se repete igual
function sorteador(semente) {
  let s = semente;
  return () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}

test('estimativa-1 e abas-1: o mínimo nunca é zero nem negativo, em toda opção, nos limites das medidas', () => {
  // os casos da conferência
  for (const [op, ent, resp] of [['pintura', { area: 150 }, {}], ['pintura', { area: 300 }, {}], ['pintura', { area: 5000 }, {}],
    ['energia-solar', { consumo: 9000 }, {}], ['energia-solar', { consumo: 7000 }, {}], ['reforma', { area: 40 }, { uso: 'coletivo' }]]) {
    const r = E(op, ent, resp);
    assert.ok(r.referencia.min > 0 && r.mercado.min > 0, `${op} ${JSON.stringify(ent)}: mínimo ${r.referencia.min}, mercado ${r.mercado.min}`);
    if (r.porM2) assert.ok(r.porM2.min > 0, op);
  }
  // varredura: sem respostas e com cada resposta sozinha
  for (const op of dados.opcoes.opcoes) {
    for (const ent of grades(op)) {
      let primeira;
      try { primeira = E(op.id, ent, {}); } catch (erro) { assert.match(erro.message, /nenhum sistema/, `${op.id} ${JSON.stringify(ent)}: ${erro.message}`); continue; }
      const todas = [primeira];
      for (const p of e.formulario(op.id).perguntas) {
        for (const o of p.opcoes) { try { todas.push(E(op.id, ent, { [p.id]: o.id })); } catch (erro) { assert.match(erro.message, /m²|casa inteira/); } }
      }
      for (const r of todas) {
        const onde = `${op.id} ${JSON.stringify(ent)}`;
        assert.ok(r.referencia.min > 0 && r.referencia.min <= r.referencia.provavel && r.referencia.provavel <= r.referencia.max, `${onde}: ${JSON.stringify(r.referencia)}`);
        assert.ok(r.precisao.faixaPct.abaixo < 100, `${onde}: faixa de ${r.precisao.faixaPct.abaixo}% para baixo`);
        if (r.porM2) assert.ok(r.porM2.min > 0 && r.porM2.min <= r.porM2.provavel, onde);
        if (r.mercado.provavel != null) assert.ok(r.mercado.min > 0 && r.mercado.min <= r.mercado.provavel && r.mercado.provavel <= r.mercado.max, onde);
      }
    }
  }
  // serviço avulso também
  assert.ok(e.estimarAvulso({ servico: 'tomada', uf: 'GO', q: 10000 }).referencia.min > 0);
});

test('estimativa-3 e abas-2: o termômetro segue a largura da faixa, nunca cai, e só marca 100% sem pergunta aberta', () => {
  const sorteio = sorteador(20261219);
  for (const op of dados.opcoes.opcoes) {
    const ents = grades(op);
    for (let vez = 0; vez < 12; vez++) {
      const ent = ents[Math.floor(sorteio() * ents.length)];
      const respostas = {};
      let antes = null;
      for (let passo = 0; passo < 14; passo++) {
        let r;
        try { r = E(op.id, ent, respostas); } catch (erro) { break; }
        const onde = `${op.id} ${JSON.stringify(ent)} ${JSON.stringify(respostas)}`;
        if (antes) {
          assert.ok(r.precisao.pct >= antes.precisao.pct, `${onde}: termômetro caiu de ${antes.precisao.pct} para ${r.precisao.pct}`);
          // cada resposta só tira cenários: no conjunto de TODOS os cenários (a faixa mostrada ou, quando a faixa supõe
          // a resposta mais comum de uma pergunta obrigatória, o campo seMudar) o mínimo nunca desce e o máximo nunca sobe
          assert.ok(todos(r).min >= todos(antes).min - 1, `${onde}: mínimo desceu`);
          assert.ok(todos(r).max <= todos(antes).max + 1, `${onde}: máximo subiu`);
        }
        // a faixa mostrada fica sempre dentro do conjunto de todos os cenários, e o mínimo é sempre maior que zero
        assert.ok(r.referencia.min > 0 && r.referencia.min >= todos(r).min && r.referencia.max <= todos(r).max, `${onde}: faixa fora do conjunto`);
        // o termômetro é o MENOR de três números (perguntas, largura da faixa, poucas obras) e o rótulo sai dele
        const pt = r.precisao.partes;
        assert.equal(r.precisao.pct, Math.min(pt.perguntas, pt.faixa, pt.poucasObras), onde);
        assert.equal(pt.perguntas === 100, r.precisao.faltam.length === 0, `${onde}: ${pt.perguntas}% das perguntas com ${r.precisao.faltam.length} aberta(s)`);
        if (r.precisao.pct === 100) assert.equal(r.precisao.faltam.length, 0, `${onde}: 100% com pergunta aberta`);
        assert.equal(r.precisao.rotulo, rotuloDoPct(r.precisao), `${onde}: rótulo fora da regra do número`);
        if (!r.precisao.faltam.length) break;
        // responde uma pergunta aberta qualquer, com uma opção qualquer que caiba
        const form = e.formulario(op.id, respostas).perguntas.filter((p) => respostas[p.id] == null);
        const p = form[Math.floor(sorteio() * form.length)];
        const ops = p.opcoes.filter((o) => !o.areaMin || ent.area >= o.areaMin);
        respostas[p.id] = ops[Math.floor(sorteio() * ops.length)].id;
        antes = r;
      }
    }
  }
  // os casos da conferência: rótulo "boa" ou "afinada" só com a faixa das perguntas quase fechada
  const soUso = E('reforma', { area: 40 }, { uso: 'casa' });
  assert.equal(soUso.precisao.nivel, 'baixa'); // era 85% "Estimativa boa" sem dizer o que vai reformar
  const semUso = E('reforma', { area: 4 }, { tipo: 'banheiro', encanamento: 'sim', padrao: 'popular' });
  assert.equal(semUso.precisao.nivel, 'baixa'); // era 94% "Estimativa afinada" com +450% aberto
  assert.equal(semUso.precisao.proxima.id, 'uso');
  assert.equal(E('reforma', { area: 4 }, { tipo: 'banheiro', encanamento: 'sim', padrao: 'popular', uso: 'casa' }).precisao.pct, 100);
  const telhado = E('telhado', { area: 80 }, { estrutura: 'aproveita', forro: 'nao', retirada: 'nao' });
  assert.ok(telhado.precisao.pct < 60, `telhado sem a telha: ${telhado.precisao.pct}%`); // era 70% "boa" com máximo 3 vezes o provável
  const casa600 = E('casa', { area: 600 }, { banheiros: '1', forro: 'pvc', padrao: 'alto', esgoto: 'rede', telhado: 'aco' }, 'MG');
  assert.ok(casa600.precisao.pct < 100 && casa600.precisao.proxima.id === 'andares'); // era 100% com pergunta aberta
  // solar: responder "aquecedor" depois do tipo de telhado não derruba o termômetro
  assert.ok(E('energia-solar', {}, { onde: 'metalico', tipo: 'aquecedor' }).precisao.pct >= E('energia-solar', {}, { onde: 'metalico' }).precisao.pct);
  // caminho normal da casa: a faixa em reais só fecha
  let r0 = E('casa', { area: 55 }, {});
  const caminho = {};
  for (const [k, v] of [['padrao', 'medio'], ['andares', 'sobrado'], ['forro', 'gesso'], ['banheiros', '2'], ['telhado', 'ceramica'], ['esgoto', 'rede']]) {
    caminho[k] = v;
    const r1 = E('casa', { area: 55 }, caminho);
    assert.ok(r1.referencia.max - r1.referencia.min <= r0.referencia.max - r0.referencia.min, `faixa abriu ao responder ${k}`);
    r0 = r1;
  }
  assert.equal(r0.precisao.pct, 100);
});

test('estimativa-4: responder a opção que a conta já supunha não muda o valor (muro, reforma, ampliação)', () => {
  const casos = [];
  for (const uf of ['MG', 'GO', 'SP', 'AC']) {
    for (const comprimento of [1, 30, 500, 2000]) for (const altura of [0.5, 2, 4]) casos.push(['muro', { comprimento, altura }, uf]);
    for (const area of [2, 8, 29, 30, 40, 500]) casos.push(['reforma', { area }, uf]);
    for (const area of [4, 15, 30, 600]) casos.push(['ampliacao', { area }, uf]);
  }
  for (const [op, ent, uf] of casos) {
    const semResposta = E(op, ent, {}, uf);
    const suposto = semResposta.precisao.faltam.find((f) => f.id === 'tipo');
    const id = opcaoDe(op).perguntas.find((p) => p.id === 'tipo').opcoes.find((o) => o.texto === suposto.supostoComo).id;
    const respondido = E(op, ent, { tipo: id }, uf);
    assert.equal(respondido.referencia.provavel, semResposta.referencia.provavel, `${op} ${uf} ${JSON.stringify(ent)}: suposto ${id}`);
  }
});

test('estimativa-9 e abas-4: pergunta que muda a obra inteira é cobrada; sem ela o valor do meio sai marcado como suposto', () => {
  // as perguntas marcadas
  const marcadas = { reforma: ['tipo', 'uso'], ampliacao: ['tipo', 'uso'], muro: ['tipo'], terraplenagem: ['como'], pintura: ['onde'], 'energia-solar': ['tipo'] };
  for (const [op, ids] of Object.entries(marcadas)) {
    const form = e.formulario(op).perguntas;
    // vêm primeiro no formulário, marcadas como obrigatórias
    assert.deepEqual(form.slice(0, ids.length).map((p) => p.id).sort(), [...ids].sort(), op);
    for (const p of form) assert.equal(p.obrigatoria, ids.includes(p.id), `${op} ${p.id}`);
    const r = E(op, ENTRADAS[op], {});
    assert.deepEqual(r.precisao.obrigatorias.map((x) => x.id).sort(), [...ids].sort(), op);
    assert.equal(r.referencia.provavelSuposto, true, op);
    assert.equal(r.precisao.nivel, 'baixa', op);
    assert.ok(ids.includes(r.precisao.proxima.id), `${op}: a próxima pergunta é ${r.precisao.proxima.id}`);
    for (const id of ids) {
      const texto = form.find((p) => p.id === id).texto;
      assert.ok(r.avisos.some((a) => a.startsWith(`Falta responder: "${texto}"`)), `${op} ${id}`);
      assert.ok(r.referencia.avisos.some((a) => a.includes(texto)), `${op} ${id}: o aviso anda junto do valor`);
    }
    // respondidas: o valor do meio volta a valer
    const resp = {};
    for (const id of ids) resp[id] = form.find((p) => p.id === id).opcoes[0].id;
    const ok = E(op, op === 'reforma' ? { area: 40 } : ENTRADAS[op], resp);
    assert.equal(ok.referencia.provavelSuposto, undefined, op);
    assert.deepEqual(ok.precisao.obrigatorias, [], op);
    assert.ok(!ok.avisos.some((a) => a.startsWith('Falta responder')), op);
  }
  // opção sem pergunta marcada não ganha a marca
  assert.equal(E('casa', { area: 60 }, {}).referencia.provavelSuposto, undefined);
  // reforma: 1 m² a mais troca a opção do meio (29 m²: piso; 30 m²: cozinha), mas o valor sai marcado como suposto nos dois
  assert.equal(E('reforma', { area: 29 }, {}).referencia.provavelSuposto, true);
  assert.equal(E('reforma', { area: 30 }, {}).referencia.provavelSuposto, true);
  // solar: com o consumo digitado e sem dizer "placas ou aquecedor", o mínimo não cai quando o consumo sobe
  const minimo = (consumo) => E('energia-solar', { consumo }, {}).referencia.min;
  assert.ok(minimo(2000) >= minimo(300) && minimo(5000) >= minimo(2000));
  // sem dizer o tipo, a faixa supõe a resposta mais comum (placas) e guarda em seMudar o que as outras respostas dariam
  const semTipo = E('energia-solar', { consumo: 5000 }, {});
  assert.ok(E('energia-solar', { consumo: 5000 }, { tipo: 'fotovoltaica' }).referencia.min >= minimo(5000));
  assert.ok(semTipo.referencia.seMudar.min < semTipo.referencia.min && semTipo.referencia.seMudar.perguntas.some((q) => q.id === 'tipo'));
  assert.ok(semTipo.avisos.includes(semTipo.referencia.seMudar.texto));
});

test('estimativa-2: casa, telhado, muro e calçada: as obras reais da conferência caem dentro da faixa mostrada em volta da conta', () => {
  const tudo = (op) => Object.fromEntries(e.formulario(op).perguntas.filter((p) => p.padrao != null).map((p) => [p.id, p.padrao]));
  // casa: a margem medida em volta da mediana (0,911 da conta) é trazida para a conta do motor
  const conf = conferir();
  const casa = E('casa', { area: 53.86 }, tudo('casa'));
  assert.equal(casa.precisao.pct, 100);
  const baixo = casa.referencia.min / casa.referencia.provavel;
  const alto = casa.referencia.max / casa.referencia.provavel;
  const dentro = conf.obras.filter((x) => !x.fora);
  assert.ok(dentro.length >= 8);
  // item d da 2ª correção: a obra real é comparada com o valor que a TELA mostra (mesmo BDI da tela), em reais;
  // nenhuma obra da conta fica fora da faixa, nem por arredondamento
  for (const l of dentro) {
    assert.ok(l.razaoTela >= baixo && l.razaoTela <= alto, `casa ${l.municipio}: ${l.razaoTela} fora de ${baixo.toFixed(4)} a ${alto.toFixed(4)}`);
    const naTela = E('casa', { area: obraDaCasa(l.id).areaConstruidaM2 }, tudo('casa'), l.uf);
    assert.ok(Math.abs(naTela.referencia.provavel / 100 - l.porCasaNaTela) <= 1, `${l.municipio}: o valor conferido é o da tela`);
    assert.ok(l.porCasaPNCPAtualizado * 100 >= naTela.referencia.min && l.porCasaPNCPAtualizado * 100 <= naTela.referencia.max, `casa ${l.municipio}: R$ ${l.porCasaPNCPAtualizado} fora da faixa da tela`);
  }
  // quem fica fora da conta tem o motivo escrito
  for (const l of conf.obras.filter((x) => x.fora)) assert.ok(String(l.fora).length > 10, l.municipio);
  // e a faixa não fica solta: as pontas ficam na obra mais barata e na mais cara
  assert.ok(Math.abs(baixo - conf.emVoltaDaConta.menorRazao) < 0.002 && Math.abs(alto - conf.emVoltaDaConta.maiorRazao) < 0.002, `${baixo} ${alto}`);
  assert.ok(Math.abs(conf.emVoltaDaConta.abaixo - (1 - conf.medianaRazao * (1 - conf.abaixo))) < 0.002);
  assert.ok(Math.abs(conf.emVoltaDaConta.acima - (conf.medianaRazao * (1 + conf.acima) - 1)) < 0.002);
  // telhado, muro e calçada: mesma regra, com a mediana gravada na opção igual à do arquivo de obras
  for (const [op, ent, resp] of [['telhado', { area: 70 }, tudo('telhado')], ['muro', { comprimento: 30, altura: 2 }, { tipo: 'muro-tijolo', acabamento: 'reboco-1', chao: 'firme' }], ['calcada', { area: 30 }, tudo('calcada')]]) {
    const b = lerDados(`obras-reais-${op}.json`);
    const inc = opcaoDe(op).incerteza;
    assert.equal(inc.medianaRazao, b.conferencia.mediana, op);
    const r = E(op, ent, resp);
    assert.equal(r.precisao.pct, 100, op);
    const lo = r.referencia.min / r.referencia.provavel, hi = r.referencia.max / r.referencia.provavel;
    const obras = b.obras.filter((o) => o.razao != null && !o.fora && !o.foraDaConferencia);
    assert.equal(obras.length, b.conferencia.n, op);
    for (const o of obras) assert.ok(o.razao >= lo - 0.005 && o.razao <= hi + 0.005, `${op} ${o.municipio}: ${o.razao} fora de ${lo.toFixed(3)} a ${hi.toFixed(3)}`);
  }
  // telhado: as licitações fecham abaixo da conta cheia, então a faixa abre mais para baixo que para cima
  const t = E('telhado', { area: 70 }, tudo('telhado'));
  assert.ok(t.precisao.faixaPct.abaixo > 20 && t.precisao.faixaPct.acima < 10, JSON.stringify(t.precisao.faixaPct));
});

test('estimativa-5: as 14 opções trazem a faixa de mercado em número; o avulso diz por escrito que não há', () => {
  for (const { id } of e.listarOpcoes()) {
    const r = E(id, ENTRADAS[id], {});
    const m = r.mercado;
    assert.ok(m.min > 0 && m.min <= m.provavel && m.provavel <= m.max && m.n >= 1, `${id}: ${JSON.stringify(m)}`);
    assert.ok(m.texto.length > 20 && !/[{}]|undefined|NaN/.test(m.texto), id);
    const base = dados.opcoes.mercados[opcaoDe(id).mercado];
    // o número sai dos casos gravados, um por licitação, cada um com o link do PNCP
    assert.ok(base.casos.length === m.n && base.casos.every((c) => /^https:\/\/pncp\.gov\.br\//.test(c.pncp)), id);
    // menos que o mínimo para medir: marcado e dito no texto
    assert.equal(m.poucasLicitacoes === true, m.n < 5, id);
    if (m.n < 5) assert.match(m.texto, /pouco|poucos/, id);
  }
  for (const id of ['telhado', 'fossa', 'piscina']) assert.match(E(id, ENTRADAS[id], {}).mercado.texto, /^Só \d licitações de /);
  const av = e.estimarAvulso({ servico: 'tomada', uf: 'GO', q: 1 }).mercado;
  assert.equal(av.provavel, undefined);
  assert.match(av.texto, /^Ainda sem faixa de mercado medida/);
});

test('estimativa-10: a faixa de mercado é uma conta só e bate com a frase (valor do meio vezes o que as licitações fecharam)', () => {
  for (const { id } of e.listarOpcoes()) {
    for (const resp of [{}, Object.fromEntries(e.formulario(id).perguntas.map((p) => [p.id, p.opcoes[0].id]))]) {
      const r = E(id, id === 'reforma' ? { area: 40 } : ENTRADAS[id], resp);
      const m = r.mercado;
      const pc = (x) => Math.round((100 * x) / r.referencia.provavel);
      const numeros = m.texto.match(/entre (\d+)% e (\d+)%.*?mediana (\d+)%/);
      assert.ok(numeros, `${id}: ${m.texto}`);
      // (a frase arredonda o fator; a conta arredonda os centavos: 1 ponto de diferença é só arredondamento)
      [pc(m.min), pc(m.max), pc(m.provavel)].forEach((v, i) => assert.ok(Math.abs(v - Number(numeros[i + 1])) <= 1, `${id}: ${v}% na conta, frase: ${m.texto}`));
    }
  }
  // o caso da conferência: poço de 100 m com bomba (o mínimo de mercado era 20% do provável e o máximo 208%)
  const poco = E('poco', { profundidade: 100 }, { bomba: 'sim' });
  const f = dados.opcoes.mercados['licitacoes-poco'].fatores;
  assert.ok(Math.abs(poco.mercado.min / poco.referencia.provavel - f.min) < 0.001 && Math.abs(poco.mercado.max / poco.referencia.provavel - f.max) < 0.001);
});

test('estimativa-6: terraplenagem não tem degrau: lote maior nunca sai mais barato', () => {
  const fx = opcaoDe('terraplenagem').fatoresMedidos[0];
  for (const resp of [{}, { como: 'meio' }, { como: 'baixar' }, { como: 'subir', terra: 'perto' }]) {
    for (const desnivel of [0.5, 1, 3]) {
      let antes = 0;
      for (let area = 100; area < 20000; area += area < 6000 ? 50 : 500) {
        for (const a of [area, area + 1]) {
          const r = E('terraplenagem', { area: a, desnivel }, resp);
          for (const k of ['min', 'provavel', 'max']) assert.ok(r.referencia[k] > 0);
          // (o preço unitário é arredondado no centavo: no trecho em que o ajuste desce, a conta fica parada e oscila alguns reais, menos de 0,3%)
          assert.ok(r.referencia.provavel >= antes * 0.997, `${JSON.stringify(resp)} desnível ${desnivel}: ${a} m² sai mais barato que o lote anterior`);
          antes = r.referencia.provavel;
        }
      }
    }
  }
  const p = (area) => E('terraplenagem', { area, desnivel: 1 }, { como: 'meio' });
  assert.ok(Math.abs(p(fx.ate + 1).referencia.provavel / p(fx.ate).referencia.provavel - 1) < 0.001); // era 39% de queda
  assert.ok(p(fx.ate + 1).referencia.provavel > p(1850).referencia.provavel);
  // acima do limite o ajuste desce aos poucos e a linha diz isso; quando some, some o aviso
  const meio = p(4000);
  const linha = meio.linhas.find((l) => l.cod === '101114');
  assert.match(linha.fonte, /× 1,335 \(ajuste de lote pequeno medido em 4 licitações reais, diminuindo aos poucos acima de 3\.000 m²\)/);
  assert.ok(meio.avisos.some((a) => a.includes('Lote pouco maior que 3.000 m²')));
  const grande = p(Math.ceil(fx.ate * fx.fator) + 1);
  assert.ok(!grande.linhas.find((l) => l.cod === '101114').fonte.includes('×') && !grande.avisos.some((a) => /Lote (pequeno|pouco maior)/.test(a)));
});

test('estimativa-7: casa fora de 48 a 60 m²: a margem cresce aos poucos, sem degrau, e o aviso lê a área dos dados', () => {
  const fm = opcaoDe('casa').faixaMedida;
  const tudo = { padrao: 'popular', banheiros: '1', forro: 'pvc', telhado: 'ceramica', andares: 'terrea', esgoto: 'rede' };
  const porM2 = (area) => E('casa', { area }, tudo).porM2;
  // 0,1 m² de diferença não pode mexer mais que 1% nas pontas da faixa por m² (antes: máximo 17% maior em 47,9 que em 48)
  for (const [a, b] of [[fm.areaMin - 0.1, fm.areaMin], [fm.areaMax, fm.areaMax + 0.1], [fm.menor.areaObra - 0.1, fm.menor.areaObra + 0.1]]) {
    for (const k of ['min', 'max']) assert.ok(Math.abs(porM2(a)[k] / porM2(b)[k] - 1) < 0.01, `${k} por m² pula entre ${a} e ${b} m²`);
  }
  // o valor do meio e o mínimo sempre sobem com a área; o máximo também, menos no trecho entre a obra real pequena
  // (Guiratinga, que saiu bem acima da conta) e 48 m², onde a margem extra vai sumindo (pendência anotada para o engenheiro)
  let antes = { min: 0, provavel: 0, max: 0 };
  // (cada área nova refaz todos os cenários da casa: por isso uma lista de áreas, e não de meio em meio metro)
  for (const area of [20, 30, 40, 42, fm.menor.areaObra, 43, 44, 45, 46, 47, 48, 48.5, 50, 54, 58, 60, 60.5, 62, 64, 67, 70, 100, 200, 400, 600]) {
    const r = E('casa', { area }, tudo).referencia;
    assert.ok(r.provavel >= antes.provavel && r.min >= antes.min, `valor desce em ${area} m²`);
    if (area <= fm.menor.areaObra || area > fm.areaMin) assert.ok(r.max >= antes.max, `máximo desce em ${area} m²`);
    antes = r;
  }
  // a margem extra cresce com a distância e fica inteira na área da obra real pequena (Guiratinga)
  const largura = (area) => { const r = E('casa', { area }, tudo); return (r.referencia.max - r.referencia.min) / r.referencia.provavel; };
  assert.ok(largura(46) > largura(48) && largura(fm.menor.areaObra) > largura(46));
  assert.ok(Math.abs(largura(fm.menor.areaObra) - largura(30)) < 0.002);
  assert.ok(largura(64) > largura(60) && largura(200) > largura(64));
  assert.equal(fm.menor.areaObra, dados.obras.obras.find((o) => o.municipio === 'Guiratinga').areaConstruidaM2);
  // texto: a área das obras conferidas vem do dado, não fica escrita no código
  const aviso = E('casa', { area: 40 }, tudo).avisos.find((a) => a.startsWith('As obras reais conferidas'));
  assert.ok(aviso.includes(`${String(dados.casa.fonte.areaConstruidaM2).replace('.', ',')} m²`) && !aviso.includes('perto de 54'), aviso);
  assert.ok(!E('casa', { area: 54 }, tudo).avisos.some((a) => a.startsWith('As obras reais conferidas')));
});

test('estimativa-11: medidas e pedidos estranhos: vírgula aceita, lixo recusado, erro sempre em português', () => {
  const area = (v) => e.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: v } }).referencia.provavel;
  assert.equal(area('70,5'), area(70.5));
  assert.equal(area('70.5'), area(70.5));
  assert.equal(area(' 70 '), area(70));
  for (const lixo of ['0x46', '1e2', [70], true, {}, 'abc', NaN, Infinity]) assert.throws(() => area(lixo), /area precisa ser número/, String(lixo));
  // estado em minúscula e com espaço
  assert.equal(e.estimar({ opcao: 'casa', uf: ' go', entradas: { area: 70 } }).uf, 'GO');
  // null no lugar da lista, pedido vazio, opção com nome de coisa do JavaScript: erro em português, nunca TypeError
  const emPortugues = (fn, padrao) => assert.throws(fn, (erro) => { assert.ok(!(erro instanceof TypeError), erro.message); assert.match(erro.message, padrao); return true; });
  emPortugues(() => e.estimar({ opcao: 'casa', uf: 'GO', entradas: null }), /falta area/);
  assert.ok(e.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 70 }, respostas: null }).referencia.provavel > 0);
  emPortugues(() => e.estimar(), /diga a opção/);
  emPortugues(() => e.estimarAvulso(), /diga o serviço/);
  for (const nome of ['constructor', 'toString', '__proto__', 'hasOwnProperty', undefined, null, 5]) {
    emPortugues(() => e.estimar({ opcao: nome, uf: 'GO', entradas: {} }), /não existe/);
    emPortugues(() => e.formulario(nome), /não existe/);
    emPortugues(() => e.estimarAvulso({ servico: nome, uf: 'GO' }), /não existe/);
  }
  emPortugues(() => e.estimar({ opcao: 'casa', uf: null, entradas: { area: 70 } }), /estado/);
  assert.deepEqual(e.buscarServicos(null), { servicos: [], semReferencia: [] });
  assert.deepEqual(e.buscarServicos(undefined), { servicos: [], semReferencia: [] });
  // medida ou pergunta que a opção não tem: avisa em vez de ignorar
  emPortugues(() => e.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 70, banana: 3 } }), /não usa a medida "banana"/);
  emPortugues(() => e.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 70 }, respostas: { xyz: '1' } }), /não tem a pergunta "xyz"/);
  // avulso: quantidade com vírgula
  assert.equal(e.estimarAvulso({ servico: 'fio', uf: 'GO', q: '2,5' }).q, 2.5);
  emPortugues(() => e.estimarAvulso({ servico: 'fio', uf: 'GO', q: 'muito' }), /quantidade precisa ser número/);
});

test('estimativa-12: caixa d\'água fora de 5 a 50 mil litros manda procurar engenheiro; medida que não existe não é ignorada', () => {
  for (const litros of ['60000', 60000, '60.000']) {
    assert.throws(() => E('caixa-dagua', {}, { capacidade: litros }), /5 mil a 50 mil litros.*procure um engenheiro/);
    assert.throws(() => e.formulario('caixa-dagua', { capacidade: litros }), /procure um engenheiro/);
  }
  // item f da 2ª correção: dentro de 5 a 50 mil litros mas fora da lista (12000), abaixo dela (4000) ou texto que não
  // é número ("abc"): a mensagem diz os tamanhos aceitos, em português simples
  for (const litros of ['12000', 12000, '4000', 'abc', '12.000']) {
    assert.throws(() => E('caixa-dagua', {}, { capacidade: litros }), /aceita estes tamanhos: 5 mil, 10 mil, 15 mil, 20 mil, 30 mil ou 50 mil litros/, String(litros));
    assert.throws(() => e.formulario('caixa-dagua', { capacidade: litros }), /aceita estes tamanhos/, String(litros));
  }
  // e o tamanho da lista escrito com ponto de milhar vale
  assert.equal(E('caixa-dagua', {}, { capacidade: '10.000' }).referencia.provavel, E('caixa-dagua', {}, { capacidade: '10000' }).referencia.provavel);
  assert.throws(() => E('caixa-dagua', { litros: 60000 }, {}), /não usa a medida "litros"/); // antes saía o preço da caixa de 10 mil L, sem aviso
  assert.ok(E('caixa-dagua', {}, { capacidade: 50000 }).referencia.provavel > E('caixa-dagua', {}, { capacidade: '30000' }).referencia.provavel);
});

test('estimativa-13 e 14: medida que a resposta esconde não aparece, não gera alerta e não trava a conta', () => {
  // pintura só por dentro: "quantos andares" não aparece, não muda nada e não solta o alerta de andaime
  assert.ok(!e.formulario('pintura', { onde: 'interna' }).entradas.some((x) => x.id === 'pavimentos'));
  for (const onde of ['externa', 'ambas']) assert.ok(e.formulario('pintura', { onde }).entradas.some((x) => x.id === 'pavimentos'), onde);
  const um = E('pintura', { area: 80, pavimentos: 1 }, { onde: 'interna' });
  const dois = E('pintura', { area: 80, pavimentos: 2 }, { onde: 'interna' });
  assert.deepEqual(dois.referencia, um.referencia);
  assert.ok(!dois.avisos.some((a) => a.includes('andaime')));
  assert.ok(!E('pintura', { area: 80 }, { onde: 'interna' }).avisos.some((a) => a.includes('andares')));
  const fora = E('pintura', { area: 80, pavimentos: 2 }, { onde: 'externa' });
  assert.ok(fora.avisos.some((a) => a.includes('andaime')));
  // valor fora do limite num campo que a resposta escondeu não dá erro
  assert.ok(E('muro', { comprimento: 30, altura: 99 }, { tipo: 'cerca' }).referencia.provavel > 0);
  assert.ok(E('energia-solar', { consumo: 99999 }, { tipo: 'aquecedor' }).referencia.provavel > 0);
  assert.ok(E('pintura', { area: 80, pavimentos: 2.6 }, { onde: 'interna' }).referencia.provavel > 0);
  // mas com o campo valendo o limite continua valendo
  assert.throws(() => E('muro', { comprimento: 30, altura: 99 }, { tipo: 'muro-tijolo' }), /altura fora do limite/);
  assert.throws(() => E('muro', { comprimento: 30, altura: 99 }, {}), /altura fora do limite/);
  assert.throws(() => E('energia-solar', { consumo: 99999 }, {}), /consumo fora do limite/);
});

test('estimativa-15 e abas-7: as fontes dizem só o que a conta usou (poço, caixa d\'água e placas não citam SINAPI nem BDI)', () => {
  for (const [op, resp] of [['poco', {}], ['caixa-dagua', {}], ['energia-solar', { tipo: 'fotovoltaica' }]]) {
    const r = E(op, {}, resp, 'RS');
    assert.ok(r.linhas.every((l) => l.cod.startsWith('R:')), op);
    assert.ok(!r.fontes.some((f) => /SINAPI|BDI de/.test(f.texto)), `${op}: ${r.fontes.map((f) => f.texto).join(' | ')}`);
    assert.ok(r.fontes.length === 1 && r.fontes[0].texto.includes('licitações reais'), op);
    assert.equal(r.composicao.precoMedido, true, op);
    assert.equal(r.composicao.bdiPct, null, op);
    assert.match(r.composicao.explica, /já com o BDI/, op);
    // preço medido não leva a folga do BDI das casas: a faixa de quem respondeu tudo é só a medida na opção
    const tudo = E(op, {}, { ...resp, ...Object.fromEntries(e.formulario(op, resp).perguntas.filter((p) => p.padrao != null && resp[p.id] == null).map((p) => [p.id, p.id === 'base' ? 'nao' : p.padrao])) });
    const inc = opcaoDe(op).incerteza;
    assert.ok(Math.abs(tudo.referencia.min / tudo.referencia.provavel - (1 - inc.abaixo)) < 0.001, `${op}: ${tudo.referencia.min / tudo.referencia.provavel}`);
    assert.ok(Math.abs(tudo.referencia.max / tudo.referencia.provavel - (1 + inc.acima)) < 0.001, op);
  }
  // aquecedor solar usa a tabela oficial: aí a fonte SINAPI e o BDI aparecem
  const aq = E('energia-solar', {}, { tipo: 'aquecedor' });
  assert.ok(aq.fontes.some((f) => f.texto.startsWith('SINAPI')) && aq.fontes.some((f) => f.texto.startsWith('BDI de')));
  assert.ok(aq.composicao.bdiPct > 0);
  // casa: as fontes de sempre
  const casa = E('casa', { area: 60 }, {});
  assert.ok(casa.fontes.some((f) => f.texto.startsWith('SINAPI')) && casa.fontes.some((f) => f.texto.startsWith('BDI de')) && casa.composicao.direto > 0);
});

test('estimativa-17: a busca do serviço avulso acha plural e frase com palavra a mais; palavra vazia não traz nada', () => {
  const ids = (t) => e.buscarServicos(t).servicos.map((s) => s.id);
  assert.equal(ids('tomada')[0], 'tomada');
  assert.equal(ids('TOMADAS')[0], 'tomada');
  assert.equal(ids('trocar tomada')[0], 'tomada');
  assert.equal(ids('quero instalar duas tomadas novas')[0], 'tomada');
  assert.deepEqual(ids('de'), []); // antes: 22 serviços
  assert.deepEqual(ids('da do'), []);
  assert.ok(ids('torneiras').includes('torneira'));
  assert.equal(e.buscarServicos('box').semReferencia.length, 1);
  // todo serviço é achado pelo próprio título
  for (const g of dados.avulsos.grupos) for (const s of g.servicos) assert.ok(ids(s.titulo).includes(s.id), s.titulo);
});

test('abas-6: a margem extra, o aviso e a conferência do engenheiro valem para o que está na conta, respondido ou não', () => {
  const antes = E('caixa-dagua', {}, { capacidade: '10000' });
  const depois = E('caixa-dagua', {}, { capacidade: '10000', base: 'sim' });
  assert.equal(depois.referencia.provavel, antes.referencia.provavel);
  assert.ok(depois.referencia.max <= antes.referencia.max, 'confirmar "sim" (que já era o padrão) subiu o máximo');
  assert.ok(depois.referencia.min >= antes.referencia.min);
  // a base entra na conta pelo padrão: o aviso e o selo do engenheiro já aparecem
  assert.ok(antes.avisos.some((a) => a.includes('Base de caixa')) && antes.revisarEngenheiro.includes('base: Sim'));
  assert.deepEqual(depois.revisarEngenheiro, antes.revisarEngenheiro);
  // sem a base, o aviso some
  assert.ok(!E('caixa-dagua', {}, { base: 'nao' }).avisos.some((a) => a.includes('Base de caixa')));
});

test('abas-8: serviço avulso: cada linha tem a fonte; serviço contado por unidade não aceita quantidade quebrada', () => {
  for (const g of dados.avulsos.grupos) {
    for (const s of g.servicos) {
      const r = e.estimarAvulso({ servico: s.id, uf: 'GO', q: 2, opcao: s.opcoes?.[0].id });
      for (const l of r.linhas) assert.match(l.fonte, /^SINAPI \d{4}-\d{2} GO/, `${s.id} ${l.cod}`);
      if (s.un === 'un') assert.throws(() => e.estimarAvulso({ servico: s.id, uf: 'GO', q: 0.5, opcao: s.opcoes?.[0].id }), /número inteiro/, s.id);
      else assert.ok(e.estimarAvulso({ servico: s.id, uf: 'GO', q: 2.5, opcao: s.opcoes?.[0].id }).referencia.provavel > 0, s.id);
    }
  }
});

test('abas-9: textos sem "1 licitações", sem "1 andares", sem ponto no lugar da vírgula; aviso das placas só nas placas', () => {
  for (const { id } of e.listarOpcoes()) {
    const op = opcaoDe(id);
    const casos = [E(id, id === 'reforma' ? { area: 40 } : ENTRADAS[id], {})];
    for (const p of e.formulario(id).perguntas) for (const o of p.opcoes) casos.push(E(id, id === 'reforma' ? { area: 40 } : ENTRADAS[id], { [p.id]: o.id }));
    for (const r of casos) {
      const textos = [...r.avisos, ...r.referencia.avisos, ...r.revisarEngenheiro, r.mercado.texto, ...r.fontes.map((f) => f.texto), ...r.linhas.map((l) => l.fonte), ...r.linhas.map((l) => l.nota || '')];
      for (const t of textos) {
        assert.ok(!/undefined|NaN|\bnull\b|\[object/.test(t), `${id}: ${t}`);
        assert.ok(!/\b1 licitações|\b1 andares|\b1 obras\b/.test(t), `${id}: ${t}`);
        assert.ok(!/(=|×|vezes) \d+\.\d/.test(t), `${id}: número com ponto: ${t}`);
      }
    }
    assert.ok(op.titulo);
  }
  assert.ok(E('terraplenagem', { area: 300, desnivel: 1 }, {}).linhas.some((l) => l.fonte.startsWith('medido em 1 licitação real')));
  assert.ok(E('piscina', { comprimento: 6, largura: 3 }, {}).avisos.includes('Usamos profundidade média = 1,4 m. Diga a medida certa para acertar a conta.'));
  assert.ok(E('pintura', { area: 60 }, { onde: 'externa' }).avisos.includes('Usamos número de andares = 1. Diga a medida certa para acertar a conta.'));
  const kwh = (r) => r.avisos.some((a) => a.includes('kWh por mês para cada kWp'));
  assert.ok(kwh(E('energia-solar', {}, { tipo: 'fotovoltaica' })) && kwh(E('energia-solar', {}, {})));
  assert.ok(!kwh(E('energia-solar', {}, { tipo: 'aquecedor' })));
});

test('abas-10: número de andares e de pessoas só inteiro; muitos banheiros em casa pequena avisa', () => {
  assert.throws(() => E('pintura', { area: 80, pavimentos: 2.6 }, { onde: 'externa' }), /pavimentos precisa ser número inteiro/);
  assert.throws(() => E('fossa', { pessoas: 2.5 }, {}), /pessoas precisa ser número inteiro/);
  assert.ok(E('pintura', { area: 80, pavimentos: 3 }, { onde: 'externa' }).referencia.provavel > E('pintura', { area: 80, pavimentos: 2 }, { onde: 'externa' }).referencia.provavel);
  const aviso = (area, banheiros) => E('casa', { area }, { banheiros }).avisos.find((a) => a.includes('banheiros em'));
  assert.match(aviso(20, '4'), /têm 1 banheiro\. Você marcou 4 banheiros em 20 m²: confira na planta se cabem\./);
  assert.equal(aviso(20, '1'), undefined);
  assert.equal(aviso(150, '3'), undefined);
});

test('pedidos dos grupos receitas e aço: avulso diz que a margem não foi medida; padrão sem obra conferida avisa junto do valor; galpão usa a sapata da carga para baixo', () => {
  const av = e.estimarAvulso({ servico: 'tomada', uf: 'GO', q: 1 });
  assert.equal(av.referencia.medida, false);
  assert.match(av.referencia.avisos[0], /^Regra de cautela, não medida/);
  for (const padrao of ['medio', 'alto']) {
    const r = E('casa', { area: 54 }, { padrao });
    assert.ok(r.referencia.avisos.some((a) => a.includes('Não conferimos nenhuma obra real')), padrao);
  }
  assert.deepEqual(E('casa', { area: 54 }, { padrao: 'popular' }).referencia.avisos, []);
  // galpão: concreto da sapata = sapata só pela carga para baixo (a que o fator medido usa), nunca a "com arrancamento"
  const g = E('galpao', { largura: 12, comprimento: 20, alturaPilar: 5 }, {});
  const motor = ['portico', 'trelica'].map((sistema) => dados.cobertura({ largura: 12, comprimento: 20, alturaPilar: 5, telha: 'aco_trapezoidal', sistema }))
    .sort((a, b) => a.totais.kg_aco_estrutura - b.totais.kg_aco_estrutura)[0];
  assert.equal(g.linhas.find((l) => l.cod === '96556').qtd, motor.fundacao.sapata_carga_vertical.concreto_m3);
  assert.equal(g.linhas.find((l) => l.cod === '104918').qtd, motor.fundacao.sapata_carga_vertical.aco_ca50_kg);
});

// ---------- 2ª rodada da conferência ----------

test('estimativa-3 (2ª rodada): medida que a tela escondeu não mexe em nada, e o termômetro não cai quando o campo some', () => {
  const pct = (op, ent, resp, uf = 'GO') => E(op, ent, resp, uf).precisao.pct;
  // o caso da conferência: solar na Bahia, consumo 9000 -> tipo de telhado -> aquecedor (o campo consumo some da tela)
  const passos = [[{ consumo: 9000 }, {}], [{ consumo: 9000 }, { onde: 'ceramico' }], [{ consumo: 9000 }, { onde: 'ceramico', tipo: 'aquecedor' }]];
  const p = passos.map(([ent, resp]) => pct('energia-solar', ent, resp, 'BA'));
  assert.ok(p[1] >= p[0] && p[2] >= p[1], `termômetro caiu: ${p.join(' -> ')}`); // era 25 -> 27 -> 25
  // com o consumo escondido ainda no pedido, ou sem ele: a mesma saída (era 77% "boa" contra 25% "inicial")
  assert.ok(!e.formulario('energia-solar', { tipo: 'aquecedor' }).entradas.some((x) => x.id === 'consumo'));
  for (const resp of [{ tipo: 'aquecedor' }, { onde: 'ceramico', tipo: 'aquecedor' }, { tipo: 'aquecedor', pessoas: '3a4' }]) {
    assert.deepEqual(E('energia-solar', { consumo: 9000 }, resp, 'BA'), E('energia-solar', {}, resp, 'BA'), JSON.stringify(resp));
  }
  // pintura por dentro: o campo "pavimentos" some (era 58% com ele e 62% sem)
  assert.deepEqual(E('pintura', { area: 80, pavimentos: 4 }, { teto: 'sim', onde: 'interna' }), E('pintura', { area: 80 }, { teto: 'sim', onde: 'interna' }));
  assert.deepEqual(E('muro', { comprimento: 30, altura: 4 }, { tipo: 'cerca' }).precisao, E('muro', { comprimento: 30 }, { tipo: 'cerca' }).precisao);

  // todas as opções com medida que depende de resposta: caminhos sorteados, as mesmas medidas mandadas o tempo todo
  const sorteio = sorteador(20261220);
  const comSo = dados.opcoes.opcoes.filter((op) => op.entradas.some((x) => x.so));
  assert.ok(comSo.length >= 3);
  for (const op of comSo) {
    for (let vez = 0; vez < 25; vez++) {
      const ent = {};
      for (const x of op.entradas) {
        if (!x.obrigatoria && sorteio() < 0.2) continue;
        const v = sorteio() < 0.3 ? x.max : x.min + (x.max - x.min) * sorteio() * sorteio();
        ent[x.id] = x.inteiro ? Math.round(v) : Math.round(v * 100) / 100;
      }
      const respostas = {};
      let antes = E(op.id, ent, respostas);
      for (let i = 0; i < 30; i++) {
        const form = e.formulario(op.id, respostas);
        const abertas = form.perguntas.filter((q) => respostas[q.id] == null);
        if (!abertas.length) break;
        const q = abertas[Math.floor(sorteio() * abertas.length)];
        const ops = q.opcoes.filter((o) => !o.areaMin || ent.area >= o.areaMin);
        respostas[q.id] = ops[Math.floor(sorteio() * ops.length)].id;
        const r = E(op.id, ent, respostas);
        const onde = `${op.id} ${JSON.stringify(ent)} ${JSON.stringify(respostas)}`;
        assert.ok(r.precisao.pct >= antes.precisao.pct, `termômetro caiu (${antes.precisao.pct} -> ${r.precisao.pct}): ${onde}`);
        assert.ok(todos(r).min >= todos(antes).min - 2 && todos(r).max <= todos(antes).max + 2, `faixa abriu: ${onde}`);
        // só com as medidas que a tela mostra para essas respostas: a mesma saída
        const naTela = new Set(e.formulario(op.id, respostas).entradas.map((x) => x.id));
        const soVisiveis = Object.fromEntries(Object.entries(ent).filter(([k]) => naTela.has(k)));
        const escondidaPorResposta = op.entradas.filter((x) => x.so && Object.entries(x.so).some(([k, ids]) => respostas[k] != null && !ids.includes(respostas[k]))).map((x) => x.id);
        const semEscondidas = Object.fromEntries(Object.entries(ent).filter(([k]) => !escondidaPorResposta.includes(k)));
        assert.deepEqual(E(op.id, semEscondidas, respostas), r, `mudou com medida escondida por resposta: ${onde}`);
        assert.equal(E(op.id, soVisiveis, respostas).precisao.pct >= 25, true);
        antes = r;
      }
      assert.equal(antes.precisao.partes.perguntas, 100);
    }
  }
});

test('abas-2 (2ª rodada): o rótulo não diz "boa" nem "afinada" quando a faixa mostrada é larga', () => {
  const lim = dados.opcoes.termometro.faixaLarga;
  assert.ok(lim.provisorio && lim.regra.includes('RELATORIO-ENGENHEIRO'));
  // os casos da conferência
  const cozinha = E('reforma', { area: 20 }, { tipo: 'cozinha', uso: 'coletivo', padrao: 'popular', encanamento: 'sim' });
  // item b da 2ª correção: o número e o rótulo saem da MESMA regra (era 100% com o rótulo "faixa larga")
  assert.equal(cozinha.precisao.partes.perguntas, 100);
  assert.ok(cozinha.precisao.pct < 60, `${cozinha.precisao.pct}%`);
  assert.equal(cozinha.precisao.pct, cozinha.precisao.partes.faixa);
  assert.equal(cozinha.precisao.rotulo, lim.rotuloTudoRespondido); // era "Estimativa afinada" com -75% / +294%
  assert.equal(cozinha.precisao.nivel, 'baixa');
  assert.equal(cozinha.precisao.faixaLarga, true);
  assert.equal(cozinha.precisao.explicaFaixa, lim.explica);
  assert.equal(cozinha.precisao.poucasObras, true); // 4 licitações de cozinha
  const banheiro = E('reforma', { area: 10 }, { tipo: 'banheiro', uso: 'coletivo' });
  assert.ok(banheiro.precisao.partes.perguntas >= 90 && banheiro.precisao.faltam.length > 0);
  assert.equal(banheiro.precisao.pct, banheiro.precisao.partes.faixa);
  assert.equal(banheiro.precisao.rotulo, rotuloDoPct(banheiro.precisao)); // era 93% "Estimativa afinada" com -39% / +130%
  assert.notEqual(banheiro.precisao.rotulo, 'Estimativa afinada');
  assert.equal(banheiro.precisao.explicaFaixa, lim.explicaComPergunta);
  // faixa estreita continua com o rótulo de sempre, sem o campo novo
  const casa = E('casa', { area: 55 }, { forro: 'pvc', telhado: 'ceramica', andares: 'terrea', padrao: 'popular', esgoto: 'rede', banheiros: '1' });
  assert.equal(casa.precisao.rotulo, 'Estimativa afinada');
  assert.ok(!('faixaLarga' in casa.precisao) && !('explicaFaixa' in casa.precisao));
  // pergunta obrigatória aberta: o rótulo já era "inicial" por causa dela, não pela faixa
  assert.ok(!('faixaLarga' in E('reforma', { area: 20 }, {}).precisao));

  // regra geral, em caminhos sorteados das 14 opções
  const sorteio = sorteador(20261221);
  const vistos = new Set();
  for (const op of dados.opcoes.opcoes) {
    for (const uf of ['GO', 'SP', 'AC']) {
      for (let vez = 0; vez < 6; vez++) {
        const ent = {};
        for (const x of op.entradas) {
          if (!x.obrigatoria && sorteio() < 0.3) continue;
          const v = x.min + (x.max - x.min) * sorteio() * sorteio();
          ent[x.id] = x.inteiro ? Math.round(v) : Math.round(v * 100) / 100;
        }
        const respostas = {};
        for (let i = 0; i < 30; i++) {
          const r = E(op.id, ent, respostas, uf);
          const { min, provavel, max } = r.referencia;
          // faixa larga, pela regra gravada (termometro.faixaLarga.regra): máximo ÷ mínimo acima de (1 + acima) ÷ (1 − abaixo),
          // contado em todos os cenários ainda possíveis. Usa a razão (e não cada lado) para o termômetro nunca cair.
          assert.ok(min > 0 && provavel >= min && max >= provavel, 'faixa fora de ordem');
          const larga = todos(r).max / todos(r).min > (1 + lim.acima) / (1 - lim.abaixo);
          const onde = `${op.id} ${uf} ${JSON.stringify(ent)} ${JSON.stringify(respostas)}: ${r.precisao.pct}% "${r.precisao.rotulo}" -${r.precisao.faixaPct.abaixo}% / +${r.precisao.faixaPct.acima}%`;
          vistos.add(r.precisao.rotulo);
          // faixa mostrada larga: o rótulo nunca passa de "inicial", e o número fica abaixo de 60 (a mesma regra)
          if (larga) { assert.equal(r.precisao.nivel, 'baixa', onde); assert.ok(r.precisao.pct < 60, onde); }
          assert.equal(r.precisao.rotulo, rotuloDoPct(r.precisao), onde);
          if (r.precisao.rotulo === 'Estimativa afinada') assert.ok(r.precisao.pct >= 90 && !r.precisao.poucasObras, onde);
          if (r.precisao.rotulo === lim.rotuloTudoRespondido) assert.ok(r.precisao.partes.perguntas === 100 && r.precisao.pct < 60 && r.precisao.faixaLarga, onde);
          assert.equal(!!r.precisao.faixaLarga, typeof r.precisao.explicaFaixa === 'string', onde);
          assert.doesNotMatch(String(r.precisao.explicaFaixa ?? ''), /undefined/);
          const abertas = e.formulario(op.id, respostas).perguntas.filter((q) => respostas[q.id] == null);
          if (!abertas.length) break;
          const q = abertas[Math.floor(sorteio() * abertas.length)];
          const ops = q.opcoes.filter((o) => !o.areaMin || ent.area >= o.areaMin);
          respostas[q.id] = ops[Math.floor(sorteio() * ops.length)].id;
        }
      }
    }
  }
  for (const rotulo of ['Estimativa inicial', 'Estimativa boa', 'Estimativa afinada', lim.rotuloTudoRespondido]) assert.ok(vistos.has(rotulo), `nenhum caminho deu "${rotulo}"`);
});

test('estimativa-17 (2ª rodada): frase com verbo ("trocar", "instalar") acha o serviço da coisa pedida', () => {
  const ids = (t) => e.buscarServicos(t).servicos.map((s) => s.id);
  assert.equal(ids('trocar torneira')[0], 'torneira'); // era só o disjuntor
  assert.equal(ids('instalar torneira')[0], 'torneira'); // era só o chuveiro
  assert.deepEqual(ids('trocar torneira'), ids('torneira'));
  assert.ok(!ids('trocar torneira').includes('disjuntor') && !ids('instalar torneira').includes('chuveiro'));
  const vidro = ids('trocar vidro da janela'); // era só o disjuntor
  assert.ok(vidro[0].startsWith('janela-') && !vidro.includes('disjuntor'));
  for (const id of ['vidro-6', 'vidro-8', 'vidro-10', 'janela-correr', 'janela-maximar']) assert.ok(vidro.includes(id), id);
  assert.equal(ids('instalar pia de cozinha')[0], 'pia'); // era torneira e chuveiro, sem a pia
  assert.ok(ids('instalar pia de cozinha').includes('torneira'));
  assert.equal(ids('trocar vaso')[0], 'vaso'); // o disjuntor vinha antes
  assert.deepEqual(ids('trocar vaso'), ['vaso']);
  assert.equal(ids('colocar porta').length, 6);
  assert.equal(ids('quero pôr um disjuntor novo')[0], 'disjuntor');
  assert.equal(ids('passar fio')[0], 'fio');
  // só o verbo: ainda acha o serviço que tem o verbo no título
  assert.deepEqual(ids('instalar'), ['chuveiro']);
  assert.deepEqual(ids('trocar'), ['disjuntor']);
  // nenhum serviço que bate com a palavra de coisa é cortado
  const semAcento = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (const coisa of ['torneira', 'porta', 'janela', 'vidro', 'pia', 'disjuntor', 'caixa', 'ponto']) {
    const comATitulo = dados.avulsos.grupos.flatMap((g) => g.servicos).filter((s) => semAcento(s.titulo).split(/[^a-z0-9]+/).includes(coisa)).map((s) => s.id);
    for (const verbo of ['trocar', 'instalar', 'colocar']) for (const id of comATitulo) assert.ok(ids(`${verbo} ${coisa}`).includes(id), `${verbo} ${coisa}: ${id}`);
  }
});

// ---------- 2ª correção (19/12/2026): sobras a, b, c, e ----------

test('item a: fator ou preço tirado de menos de 5 licitações avisa na tela e o rótulo não diz "afinada"', () => {
  const T = dados.opcoes.termometro.poucasObras;
  assert.equal(T.minimo, 5);
  // fossa de alvenaria: fator × 0,55 medido em 3 licitações
  const fossa = E('fossa', { pessoas: 5 }, { material: 'alvenaria', filtro: 'sim' });
  const n = opcaoDe('fossa').medido.alvenaria.n;
  assert.ok(n < T.minimo);
  const aviso = fossa.avisos.find((a) => a.includes('poucas: confira com quem vai fazer'));
  assert.match(aviso, new RegExp(`tirado de ${n} licitações, poucas: confira com quem vai fazer`));
  assert.ok(fossa.referencia.avisos.includes(aviso), 'o aviso anda junto do valor');
  assert.equal(fossa.precisao.faltam.length, 0);
  assert.equal(fossa.precisao.poucasObras, true);
  assert.ok(fossa.precisao.pct <= T.tetoPct, `${fossa.precisao.pct}%`);
  assert.notEqual(fossa.precisao.rotulo, 'Estimativa afinada');
  assert.equal(fossa.precisao.partes.poucasObras, T.tetoPct);
  // a fossa pré-moldada não usa o fator: sem aviso e sem a marca
  const pre = E('fossa', { pessoas: 5 }, { material: 'premoldado', filtro: 'sim' });
  assert.ok(!pre.precisao.poucasObras && !pre.avisos.some((a) => a.includes('poucas: confira')));
  // terraplenagem de lote pequeno: × 1,78 tirado de 4 licitações
  const fx = opcaoDe('terraplenagem').fatoresMedidos[0];
  assert.ok(fx.n < T.minimo && fx.poucasObras === true);
  const tudo = (op, resp) => ({ ...Object.fromEntries(e.formulario(op, resp).perguntas.filter((p) => p.padrao != null).map((p) => [p.id, p.padrao])), ...resp });
  const terra = E('terraplenagem', { area: 300, desnivel: 1 }, tudo('terraplenagem', { como: 'meio' }));
  assert.ok(terra.avisos.some((a) => new RegExp(`tirado de ${fx.n} licitações, poucas: confira com quem vai fazer`).test(a)), terra.avisos.join(' | '));
  assert.ok(terra.precisao.poucasObras && terra.precisao.rotulo !== 'Estimativa afinada');
  // regra geral: em todas as opções, toda linha com fator ou preço de menos de 5 licitações gera o aviso e segura o rótulo
  for (const { id } of e.listarOpcoes()) {
    for (const uf of ['GO', 'SP']) {
      const r = E(id, ENTRADAS[id], tudo(id, id === 'muro' ? { tipo: 'muro-tijolo' } : {}), uf);
      const poucas = r.linhas.some((l) => (l.fatorMedido && l.fatorMedido.n < T.minimo) || (String(l.cod).startsWith('R:') && dados.reais.itens[l.cod.slice(2)]?.n < T.minimo));
      if (poucas) {
        assert.ok(r.avisos.some((a) => a.includes('poucas: confira com quem vai fazer')), `${id}: sem aviso de poucas obras`);
        assert.ok(r.precisao.pct <= T.tetoPct && r.precisao.rotulo !== 'Estimativa afinada', `${id}: ${r.precisao.pct}% ${r.precisao.rotulo}`);
      }
    }
  }
});

test('item b: o rótulo do termômetro sai do mesmo número mostrado, e o número olha a largura real da faixa', () => {
  const T = dados.opcoes.termometro;
  const larga = (1 + T.faixaLarga.acima) / (1 - T.faixaLarga.abaixo), fina = (1 + T.faixaFina.acima) / (1 - T.faixaFina.abaixo);
  const tudo = (op, resp = {}) => ({ ...Object.fromEntries(e.formulario(op, resp).perguntas.filter((p) => p.padrao != null).map((p) => [p.id, p.padrao])), ...resp });
  for (const { id } of e.listarOpcoes()) {
    for (const resp of [{}, tudo(id, id === 'muro' ? { tipo: 'muro-tijolo' } : {})]) {
      let r;
      try { r = E(id, ENTRADAS[id], resp); } catch { continue; }
      const pr = r.precisao, w = todos(r).max / todos(r).min;
      assert.equal(pr.rotulo, rotuloDoPct(pr), id);
      assert.equal(pr.nivel, NIVEIS.find((x) => pr.pct >= x[0])[1], id);
      if (w <= fina + 1e-9) assert.equal(pr.partes.faixa, 100, id);
      if (w > larga) assert.ok(pr.pct < 60, `${id}: faixa de ${w.toFixed(2)} vezes com ${pr.pct}%`);
      if (pr.pct >= 90) assert.ok(w < larga && pr.faltam.length <= 1, id);
      assert.equal(!!pr.faixaLarga, pr.partes.faixa < pr.partes.perguntas, id);
    }
  }
  // os casos que contradiziam: 100% com rótulo de faixa larga
  for (const [op, ent, resp] of [['poco', {}, tudo('poco')], ['pintura', { area: 60 }, tudo('pintura', { onde: 'interna' })], ['caixa-dagua', {}, tudo('caixa-dagua', { capacidade: '10000' })]]) {
    const pr = E(op, ent, resp).precisao;
    assert.equal(pr.partes.perguntas, 100, op);
    assert.ok(pr.pct < 60 && pr.rotulo === T.faixaLarga.rotuloTudoRespondido, `${op}: ${pr.pct}% "${pr.rotulo}"`);
  }
});

test('item c: a primeira faixa não explode; o mínimo é maior que zero; o que as outras respostas dariam fica em seMudar', () => {
  // o caso da conferência: reforma de banheiro de 4 m² sem dizer se é casa ou prédio (o máximo saía +1.203%)
  const r = E('reforma', { area: 4 }, { tipo: 'banheiro' });
  assert.ok(r.referencia.min > 0);
  assert.ok(r.precisao.faixaPct.acima < 150, `+${r.precisao.faixaPct.acima}%`);
  // a faixa mostrada é a da resposta mais comum ("casa"); o conjunto todo, com prédio coletivo, está em seMudar e num aviso
  const casa = E('reforma', { area: 4 }, { tipo: 'banheiro', uso: 'casa' });
  assert.ok(r.referencia.max <= casa.referencia.max * 1.6 && r.referencia.min >= casa.referencia.min * 0.6);
  const sm = r.referencia.seMudar;
  assert.ok(sm.max > r.referencia.max && sm.min <= r.referencia.min && sm.perguntas.some((q) => q.id === 'uso'));
  assert.match(sm.texto, /A faixa mostrada vale para: "Casa[^"]*"\. Se a sua resposta for outra, o valor pode ir de R\$ [\d.]+,\d\d a R\$ [\d.]+,\d\d\./);
  assert.ok(r.avisos.includes(sm.texto) && r.referencia.avisos.includes(sm.texto));
  const coletivo = E('reforma', { area: 4 }, { tipo: 'banheiro', uso: 'coletivo' });
  assert.ok(coletivo.referencia.max <= sm.max + 1 && coletivo.referencia.min >= sm.min - 1, 'a resposta "coletivo" cai dentro de seMudar');
  assert.equal(casa.referencia.seMudar, undefined);
  // as margens não se somam: com bloco medido (prédio coletivo) vale a MAIOR entre a margem da opção e a do bloco
  const m = opcaoDe('reforma').medido.banheiro.incerteza, base = opcaoDe('reforma').incerteza;
  const tudoCol = E('reforma', { area: 10 }, { tipo: 'banheiro', uso: 'coletivo', padrao: 'popular', encanamento: 'sim' });
  assert.ok(tudoCol.precisao.faixaPct.acima <= Math.round(Math.max(m.acima, base.acima) * 100) + 12, JSON.stringify(tudoCol.precisao.faixaPct));
  assert.ok(tudoCol.precisao.faixaPct.acima >= Math.round(Math.max(m.acima, base.acima) * 100) - 1);
  // primeira tela das 14 abas em 4 estados: mínimo > 0, ordem certa, e a faixa é exatamente a da resposta suposta nas
  // perguntas obrigatórias (não junta os cenários das outras respostas; esses ficam em seMudar)
  for (const { id } of e.listarOpcoes()) for (const uf of ['GO', 'SP', 'MA', 'RS']) {
    const r0 = E(id, ENTRADAS[id], {}, uf), p = r0.referencia;
    assert.ok(p.min > 0 && p.min <= p.provavel && p.provavel <= p.max, `${id} ${uf}`);
    for (const v of [p.min, p.provavel, p.max]) assert.ok(Number.isFinite(v), `${id} ${uf}`);
    const form = e.formulario(id, {}).perguntas;
    const supostas = {};
    for (const o of r0.precisao.obrigatorias) supostas[o.id] = form.find((q) => q.id === o.id).opcoes.find((x) => x.texto === r0.precisao.faltam.find((f) => f.id === o.id).supostoComo).id;
    const r1 = E(id, ENTRADAS[id], supostas, uf);
    assert.equal(p.min, r1.referencia.min, `${id} ${uf}: mínimo da primeira tela`);
    assert.equal(p.max, r1.referencia.max, `${id} ${uf}: máximo da primeira tela`);
    assert.equal(!!p.seMudar, r0.precisao.obrigatorias.length > 0 && (todos(r0).max > p.max || todos(r0).min < p.min), `${id} ${uf}`);
  }
});

test('item e: "3.000" e "1.234" são três mil e mil duzentos e trinta e quatro (ponto de milhar), igual ao leitor de planilha', () => {
  const lista = JSON.parse(lerArquivo(new URL('./numeros-br.json', import.meta.url), 'utf8'));
  assert.ok(lista.casos.length >= 12);
  for (const [texto, valor] of lista.casos) assert.equal(lerNumero(texto), valor, texto);
  for (const texto of lista.naoSaoNumero) assert.equal(lerNumero(texto), null, texto);
  assert.equal(lerNumero('3.000'), 3000);
  assert.equal(lerNumero('1.234,5'), 1234.5);
  assert.equal(lerNumero('1.234.567'), 1234567);
  assert.equal(lerNumero('70,5'), 70.5);
  assert.equal(lerNumero('70.5'), 70.5); // ponto com 1 ou 2 casas continua sendo decimal
  assert.equal(lerNumero(70.5), 70.5);
  // na conta: terreno de "3.000" m² é o mesmo de 3000 (era lido como 3 m²)
  const a = E('terraplenagem', { area: '3.000', desnivel: 1 }, { como: 'meio' }), b = E('terraplenagem', { area: 3000, desnivel: 1 }, { como: 'meio' });
  assert.deepEqual(a.referencia, b.referencia);
  assert.deepEqual(E('muro', { comprimento: '1.234' }, { tipo: 'cerca' }).referencia, E('muro', { comprimento: 1234 }, { tipo: 'cerca' }).referencia);
  assert.deepEqual(E('casa', { area: '70,5' }, {}).referencia, E('casa', { area: 70.5 }, {}).referencia);
  assert.throws(() => E('casa', { area: 'abc' }, {}), /precisa ser número \(exemplo: 70, 70,5 ou 1\.200\)/);
});
