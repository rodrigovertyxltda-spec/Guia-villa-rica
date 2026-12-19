import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimador as e, dados } from '../src/estimar-node.js';
import { avaliar } from '../src/estimar.js';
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
      assert.ok(r.fontes.length >= 2);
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
    assert.equal(r.precisao.pct, 100, id);
    assert.equal(r.precisao.proxima, null, id);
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
        assert.match(l.fonte, /licitações reais/);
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
    assert.ok(l.razao >= agora.medianaRazao * (1 - agora.abaixo) - 0.001 && l.razao <= agora.medianaRazao * (1 + agora.acima) + 0.001, l.municipio);
  }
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

test('respostas não dadas não geram alerta para o engenheiro', () => {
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
  assert.ok(a.linhas.find((l) => l.cod === '98082').fonte.includes('× 0.55'));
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
  assert.ok(col.linhas[0].fonte.includes(`× ${f}`));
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
  assert.equal(q(meio, '101114'), 75); // área x desnível / 4, como no Nível do terreno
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
  assert.ok(meio.linhas.find((l) => l.cod === '101114').fonte.includes('× 1.78'));
  assert.ok(meio.avisos.some((a) => a.includes('Lote pequeno')));
  const grande = x({ como: 'meio' }, { area: 5000, desnivel: 1 });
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
