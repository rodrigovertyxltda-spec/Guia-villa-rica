// Testes das receitas (dados/opcoes.json, dados/precos-reais.json, dados/servicos-avulsos.json).
// Cada teste leva o nome do achado da conferência de 19/12/2026 que ele trava.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { estimador as e, dados } from '../src/estimar-node.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}`, import.meta.url), 'utf8'));
const est = (opcao, uf, entradas, respostas = {}) => e.estimar({ opcao, uf, entradas, respostas });
const q = (r, cod) => r.linhas.filter((l) => l.cod === cod).reduce((a, l) => a + l.qtd, 0);
const perto = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const mediana = (l) => { const o = [...l].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const cima = (x) => Math.ceil(x * 100 - 1e-9) / 100;
const opcao = (id) => dados.opcoes.opcoes.find((o) => o.id === id);
const resposta = (o, p, r) => opcao(o).perguntas.find((x) => x.id === p).opcoes.find((x) => x.id === r);
const porM2 = (cod) => dados.casa.linhas.filter((l) => l.cod === cod && l.regra === 'm2').reduce((a, l) => a + l.qtd, 0);
const ENTRADAS = {
  casa: { area: 60 }, ampliacao: { area: 15 }, reforma: { area: 8 }, telhado: { area: 70 },
  galpao: { largura: 12, comprimento: 24 }, muro: { comprimento: 25 }, piscina: { comprimento: 6, largura: 3 },
  calcada: { area: 30 }, fossa: { pessoas: 5 }, terraplenagem: { area: 300, desnivel: 1 }, pintura: { area: 60 }, poco: {}, 'caixa-dagua': {}, 'energia-solar': {},
};

test('sinapi-1: sobrado com laje leva uma área de laje (meia de cobertura + meia entre andares), não uma e meia', () => {
  const c = (r) => est('casa', 'MG', { area: 100 }, r);
  const daCasa = q(c({}), '101963'); // laje pequena que a casa de referência já tem
  assert.ok(perto(q(c({ telhado: 'laje' }), '101963') - daCasa, 100));
  assert.ok(perto(q(c({ andares: 'sobrado' }), '101963') - daCasa, 50));
  assert.ok(perto(q(c({ telhado: 'laje', andares: 'sobrado' }), '101963') - daCasa, 100));
  // teto rebocado e pintado: sobrado com laje tem teto nos dois andares, igual à térrea com laje
  for (const cod of ['87882', '90408', '88484', '104640']) {
    assert.ok(perto(q(c({ telhado: 'laje', andares: 'sobrado' }), cod), q(c({ telhado: 'laje' }), cod)), cod);
    assert.ok(q(c({ andares: 'sobrado' }), cod) > q(c({}), cod), `${cod}: teto embaixo da laje entre andares`);
  }
  // o sobrado dobra só pilar e viga (fôrma, armação e concreto), nunca laje
  const dobra = resposta('casa', 'andares', 'sobrado').efeitos.filter((x) => x.tipo === 'multiplicar' && x.fator === 2);
  assert.equal(dobra.length, 1);
  assert.ok(!dobra[0].etapas && dobra[0].cods.length > 0 && !dobra[0].cods.some((k) => ['101963', '101964'].includes(k)));
  for (const cod of dobra[0].cods) assert.ok(perto(q(c({ andares: 'sobrado' }), cod), 2 * q(c({}), cod), 0.01), cod);
  assert.ok(c({ andares: 'sobrado' }).referencia.provavel > c({}).referencia.provavel);
});

test('sinapi-2: fiação da reforma completa usa as quantidades por m² inteiras da casa de referência', () => {
  const area = 53.86;
  const r = est('reforma', 'MG', { area }, { tipo: 'completa', eletricaJunto: 'sim' });
  const ele = r.linhas.filter((l) => l.etapa === 'eletrica');
  assert.ok(ele.length >= 12);
  for (const l of ele) assert.ok(perto(l.qtd / area, porM2(l.cod), 0.001), `${l.cod}: ${l.qtd / area} x ${porM2(l.cod)}`);
  for (const cod of ['91926', '91924', '91928', '91834', '91854', '91845', '92000', '91996', '91953']) assert.ok(q(r, cod) > 0, cod);
  assert.ok(q(r, '91926') / area > 4.5 && q(r, '92000') >= 9.9); // 258,8 m de cabo 2,5 mm² e 10 tomadas baixas na casa de 53,86 m²
  assert.ok(resposta('reforma', 'eletricaJunto', 'sim').nota.includes('casa de referência'));
});

test('sinapi-3: terraplenagem no meio: rampa por igual corta e aterra área x desnível / 8; degrau, / 4', () => {
  // prova da geometria: rampa de 0 a H num lote de área A, nivelado na meia altura
  const A = 4000, H = 2, N = 200000;
  let corte = 0;
  for (let i = 0; i < N; i++) corte += Math.max(0, H * ((i + 0.5) / N) - H / 2) * (A / N);
  assert.ok(perto(corte, (A * H) / 8, 0.01));
  const x = (r) => est('terraplenagem', 'GO', { area: A, desnivel: H }, { como: 'meio', ...r });
  assert.equal(q(x({ caimento: 'rampa' }), '101114'), (A * H) / 8);
  assert.equal(q(x({ caimento: 'rampa' }), '96385'), (A * H) / 8);
  assert.equal(q(x({ caimento: 'rampa', solo: 'pedra' }), '101119'), (A * H) / 8);
  assert.equal(q(x({ caimento: 'degrau' }), '101114'), (A * H) / 4);
  assert.equal(q(x({}), '101114'), (A * H) / 4); // sem resposta: o caso mais caro, com a rampa dentro da faixa
  assert.ok(x({}).precisao.faltam.some((f) => f.id === 'caimento'));
  assert.ok(x({ caimento: 'rampa' }).referencia.provavel < x({ caimento: 'degrau' }).referencia.provavel);
  // a pergunta só aparece em "plano no meio"
  assert.ok(e.formulario('terraplenagem', { como: 'meio' }).perguntas.some((p) => p.id === 'caimento'));
  assert.ok(!e.formulario('terraplenagem', { como: 'baixar' }).perguntas.some((p) => p.id === 'caimento'));
});

test('sinapi-4: forro de laje cobre a casa inteira (área ÷ andares), não só 66,65%', () => {
  const c = (r, area = 100) => est('casa', 'MG', { area }, r);
  assert.ok(perto(q(c({ forro: 'laje' }), '101964'), 100));
  assert.ok(perto(q(c({ forro: 'laje', andares: 'sobrado' }), '101964'), 50));
  assert.equal(q(c({ forro: 'laje' }), '96111'), 0);
  // teto rebocado continua na área que teria forro
  assert.ok(perto(q(c({ forro: 'laje' }), '104640') - q(c({ forro: 'sem' }), '104640'), 66.65));
  // laje de cobertura já é o teto: não soma a laje de forro
  assert.equal(q(c({ forro: 'laje', telhado: 'laje' }), '101964'), 0);
  assert.ok(perto(q(est('ampliacao', 'MG', { area: 20 }, { tipo: 'comodo', forro: 'laje' }), '101964'), 20));
});

test('sinapi-5 e estimativa-8: a base da caixa d\'água passa pelas 2 obras que o texto cita', () => {
  const it = dados.reais.itens;
  const casos = it['caixa-base-fixo'].casos;
  assert.equal(casos.length, 2);
  const banco = JSON.stringify(ler('obras-reais-reservatorio.json'));
  for (const c of casos) {
    assert.ok(banco.includes(c.pncp), c.municipio);
    const br = c.baseReais.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
    assert.ok(banco.includes(br) || banco.includes(String(c.baseReais)), `${c.municipio}: ${br} não está no arquivo de obras`);
    assert.ok(it['caixa-base-fixo'].como.includes(br), br);
    // a conta da tabela e a estimativa caem em cima da obra
    assert.ok(perto((it['caixa-base-fixo'].valor + (c.litros / 1000) * it['caixa-base-mil-litros'].valor) / 100, c.baseReais, 0.25), c.municipio); // o preço por mil litros é guardado em centavos inteiros
    const x = (b) => est('caixa-dagua', 'GO', {}, { capacidade: String(c.litros), tipo: 'taca', base: b }).referencia.provavel;
    assert.ok(perto((x('sim') - x('nao')) / 100, c.baseReais, 1), c.municipio);
  }
  assert.ok(!it['caixa-base-fixo'].como.includes('8.000'));
  const sim = resposta('caixa-dagua', 'base', 'sim');
  assert.ok(sim.aviso.includes('menor que 20 mil litros') && sim.revisarEngenheiro);
  // margem extra da base: sai das 2 obras (ver "explica"), não de número solto
  const porL = casos.map((c) => c.baseReais / c.litros).sort((a, b) => a - b);
  const caps = [5000, 10000, 15000, 20000, 30000, 50000];
  const base = (l) => it['caixa-base-fixo'].valor + (l / 1000) * it['caixa-base-mil-litros'].valor;
  const parte = Math.max(...caps.map((l) => base(l) / (base(l) + it[`caixa-${l}`].valor)));
  assert.equal(sim.incertezaExtra.abaixo, cima((1 - porL[0] / porL[1]) * parte));
  assert.equal(sim.incertezaExtra.acima, cima((base(20000) - base(5000)) / (it['caixa-5000'].valor + base(5000))));
});

test('sinapi-6: ampliação de banheiro sem bancada de cozinha e sem azulejo em dobro; cozinha também', () => {
  const a = (r, area) => est('ampliacao', 'MG', { area }, r);
  const parede = 4 * Math.sqrt(6) * 2.6 - 1.7;
  for (const padrao of ['popular', 'medio', 'alto']) {
    const ban = a({ tipo: 'banheiro', padrao }, 6);
    for (const cod of ['86934', '93441', '86925', '87267', '87265']) assert.equal(q(ban, cod), 0, `${padrao} ${cod}`);
    assert.ok(perto(q(ban, '87273'), parede), `${padrao}: azulejo só da parede inteira`);
    const coz = a({ tipo: 'cozinha', padrao }, 12);
    assert.equal(q(coz, '87267') + q(coz, '87265'), 0, padrao);
    assert.ok(perto(q(coz, '87273'), 18), padrao);
    assert.equal(q(coz, '93441'), 1);
  }
});

test('sinapi-10: o preço do aterro pode ser refeito: cada caso tem link, valor sem e com BDI, e a obra está no banco', () => {
  const it = dados.reais.itens;
  const tp = ler('obras-reais-terraplenagem.json');
  const links = new Set([...tp.obras, ...(tp.somenteNosPrecos || []), ...(tp.foraDaConta || [])].map((o) => o.pncp));
  for (const [k, n] of [['aterro-terra-comprada', 4], ['aterro-jazida', 3]]) {
    const casos = it[k].casos;
    assert.equal(casos.length, n);
    assert.equal(it[k].n, n);
    for (const c of casos) {
      assert.match(c.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\/\d{14}\/\d{4}\/\d+$/);
      assert.ok(links.has(c.pncp), `${c.municipio} fora de obras-reais-terraplenagem.json`);
      assert.ok(perto(c.semBdiPorM3 * (1 + c.bdiPct / 100), c.comBdiPorM3, 0.01), c.municipio);
      assert.ok(it[k].como.includes(c.comBdiPorM3.toFixed(2).replace('.', ',')), c.municipio);
    }
    assert.equal(it[k].valor, Math.round(mediana(casos.map((c) => c.comBdiPorM3)) * 100));
  }
});

test('sinapi-12: chuveiro avisa que o disjuntor é do eletricista; porta da reforma segue o padrão', () => {
  const ch = e.estimarAvulso({ servico: 'chuveiro', uf: 'GO', q: 1 });
  assert.ok(ch.avisos.some((a) => a.includes('disjuntor') && a.includes('eletricista')));
  assert.deepEqual(ch.revisarEngenheiro, ['Instalar chuveiro elétrico (com circuito)']);
  const porta = (padrao) => est('reforma', 'MG', { area: 53.86 }, { tipo: 'completa', esquadriasJunto: 'sim', padrao });
  const kits = { popular: '91314', medio: '90843', alto: '90845' };
  for (const [padrao, cod] of Object.entries(kits)) {
    const r = porta(padrao);
    for (const k of Object.values(kits)) assert.ok(perto(q(r, k), k === cod ? 3 : 0, 0.01), `${padrao} ${k}`);
  }
  assert.ok(porta('popular').referencia.provavel < porta('medio').referencia.provavel);
});

test('estimativa-19: margem do avulso diz que não é medida; textos do banco em dia', () => {
  const inc = dados.avulsos.incerteza;
  assert.equal(inc.medida, false);
  assert.equal(inc.n, 0);
  assert.match(inc.explica, /não medida/);
  assert.match(dados.opcoes.explica, /14 opções/);
  assert.equal(dados.opcoes.opcoes.length, 14);
  // todo efeito usado nas receitas está explicado
  const usados = new Set();
  for (const o of dados.opcoes.opcoes) for (const p of o.perguntas) for (const x of p.opcoes || []) for (const ef of x.efeitos) usados.add(ef.tipo);
  for (const t of usados) assert.ok(dados.opcoes.efeitos[t], `efeito ${t} sem explicação`);
  for (const t of ['medido', 'fossa', 'fossaFiltro']) assert.ok(usados.has(t) && dados.opcoes.efeitos[t]);
});

test('abas-3: toda aba traz a faixa de mercado em número ou diz por escrito quantas licitações há; nunca vazio', () => {
  let comNumero = 0;
  for (const { id } of e.listarOpcoes()) {
    const m = est(id, 'GO', ENTRADAS[id]).mercado;
    assert.ok(m.texto && m.texto.length > 20, `${id}: texto de mercado vazio`);
    assert.ok(!/[{}]|undefined|NaN/.test(m.texto), `${id}: ${m.texto}`);
    if (m.provavel != null) {
      comNumero++;
      assert.ok(m.min > 0 && m.min <= m.provavel && m.provavel <= m.max, id);
      assert.match(m.texto, /\d+ licitações/, id);
    } else {
      assert.match(m.texto, /^Ainda sem faixa de mercado medida para .+: só \d+ licitações/, id);
    }
  }
  assert.ok(comNumero >= 11, `só ${comNumero} abas com mercado em número`);
  for (const id of ['ampliacao', 'reforma', 'galpao', 'muro', 'calcada']) assert.ok(est(id, 'GO', ENTRADAS[id]).mercado.provavel > 0, id);
  const av = e.estimarAvulso({ servico: 'tomada', uf: 'GO', q: 1 }).mercado.texto;
  assert.match(av, /^Ainda sem faixa de mercado medida/);
  // aba sem número: menos licitações que o mínimo, e a contagem do texto é a do banco
  for (const [k, m] of Object.entries(dados.opcoes.mercados)) {
    if (!k.startsWith('sem-medida-')) continue;
    assert.ok(m.casos.length < m.minimoParaMedir, k);
    assert.ok(m.texto.includes(`só ${m.casos.length} licitações`), k);
  }
});

// razão de cada licitação, refeita a partir do arquivo de obras
function refazerCasos(chave, m) {
  const b = ler(m.fonte.replace('dados/', ''));
  if (chave === 'licitacoes-reservatorio') {
    return [...b.obras, ...b.foraDaConta].map((o) => ({ o, us: (o.unidades || []).filter((u) => u.hom && u.valor) })).filter((x) => x.us.length)
      .map(({ o, us }) => ({ pncp: o.pncp, razao: Math.round(mediana(us.map((u) => u.hom / u.valor)) * 1000) / 1000 }));
  }
  if (chave === 'licitacoes-casas') {
    const conf = Object.fromEntries(b.conferencia.obras.map((o) => [o.id, o]));
    // contra o valor que a tela mostra (razaoTela): é com ele que a pessoa compara
    return b.mercado.obras.filter((x) => conf[x.id] && !conf[x.id].fora && conf[x.id].razaoTela != null)
      .map((x) => ({ pncp: b.obras.find((o) => o.id === x.id).pncp, razao: x.razao * conf[x.id].razaoTela }));
  }
  const filtro = m.regra.startsWith('todas') ? () => true : m.regra.includes('sem motivo em "fora"') ? (o) => !o.fora : (o) => o.razao != null;
  return b.obras.filter((o) => o.valorEstimado && o.valorHomologado && filtro(o)).map((o) => ({ pncp: o.pncp, razao: Math.round((o.valorHomologado / o.valorEstimado) * 1000) / 1000 }));
}

test('obras-reais-1, 8 e 12: toda faixa de mercado sai de casos gravados, um por licitação, que batem com o arquivo de obras', () => {
  let n = 0;
  for (const [chave, m] of Object.entries(dados.opcoes.mercados)) {
    if (!m.casos) continue;
    n++;
    assert.ok(m.fonte && m.regra, chave);
    const refeitos = refazerCasos(chave, m);
    assert.equal(m.casos.length, refeitos.length, `${chave}: número de casos`);
    assert.equal(new Set(m.casos.map((c) => c.pncp)).size, m.casos.length, `${chave}: uma razão por licitação`);
    for (const c of m.casos) {
      assert.match(c.pncp, /^https:\/\/pncp\.gov\.br\/app\/editais\//, chave);
      const r = refeitos.find((x) => x.pncp === c.pncp);
      assert.ok(r, `${chave}: ${c.municipio} não sai do arquivo de obras`);
      // na casa a razão depende da conferência com o motor, que pode ser regravada: folga de 2 pontos
      assert.ok(perto(c.razao, r.razao, 0.0011), `${chave} ${c.municipio}: ${c.razao} x ${r.razao}`);
    }
    if (!m.fatores) continue;
    const rs = m.casos.map((c) => c.razao);
    assert.equal(m.fatores.n, rs.length, chave);
    assert.equal(m.fatores.min, Math.min(...rs), chave);
    assert.equal(m.fatores.max, Math.max(...rs), chave);
    assert.ok(perto(m.fatores.mediana, mediana(rs), 0.0006), chave);
    assert.ok(m.fatores.n >= 5 || m.texto.includes('poucos casos'), `${chave}: poucos casos sem aviso`);
  }
  assert.ok(n >= 13);
  // obras-reais-1: o piso antigo (0,645 na pintura, 0,545 na terraplenagem) não tinha licitação por trás
  assert.ok(dados.opcoes.mercados['licitacoes-pintura'].fatores.min >= 0.75);
  assert.ok(dados.opcoes.mercados['licitacoes-terraplenagem'].fatores.min >= 0.6);
  // obras-reais-8: uma razão por licitação (Tomé-Açu conta uma vez)
  const res = dados.opcoes.mercados['licitacoes-reservatorio'];
  assert.equal(res.casos.filter((c) => c.municipio === 'Tomé-Açu').length, 1);
  assert.ok(res.fatores.n < 20);
  // obras-reais-12: na casa o número é preço fechado ÷ conta do motor, e o texto diz isso
  const casa = est('casa', 'GO', { area: 55 });
  const fc = dados.opcoes.mercados['licitacoes-casas'].fatores;
  assert.ok(fc.mediana < dados.obras.mercado.mediana, 'a casa ainda usa homologado ÷ estimado da prefeitura como se fosse ÷ referência');
  assert.ok(perto(casa.mercado.provavel / casa.referencia.provavel, fc.mediana, 0.001));
  assert.match(casa.mercado.texto, /desta referência oficial/);
  for (const [chave, m] of Object.entries(dados.opcoes.mercados)) {
    if (m.fatores && chave !== 'licitacoes-casas') assert.match(m.texto, /do valor estimado pela prefeitura/, chave);
  }
});

test('abas-5: padrão médio e alto avisam na tela que o valor provável não foi medido; toda margem extra diz de onde vem', () => {
  const g = (r) => est('casa', 'GO', { area: 54 }, r);
  for (const padrao of ['medio', 'alto']) {
    const r = g({ padrao });
    assert.ok(r.avisos.some((a) => a.includes('Não conferimos nenhuma obra real') && a.includes('parte de cima da faixa')), padrao);
    assert.ok(r.revisarEngenheiro.length > 0, padrao);
  }
  assert.ok(g({ andares: 'sobrado' }).avisos.some((a) => a.includes('Não conferimos nenhum sobrado real')));
  assert.ok(!g({ padrao: 'popular' }).avisos.some((a) => a.includes('Não conferimos')));
  // a faixa do alto abre mais para cima que a do popular
  const larg = (r) => (r.referencia.max - r.referencia.provavel) / r.referencia.provavel;
  assert.ok(larg(g({ padrao: 'alto' })) > larg(g({ padrao: 'medio' })) && larg(g({ padrao: 'medio' })) > larg(g({ padrao: 'popular' })));
  for (const o of dados.opcoes.opcoes) {
    for (const p of o.perguntas) for (const x of p.opcoes || []) if (x.incertezaExtra) assert.ok(x.incertezaExtra.explica, `${o.id} ${p.id} ${x.id}: margem extra sem explicação`);
    for (const a of o.alertas || []) if (a.incerteza) assert.ok(a.incerteza.explica, `${o.id} alerta ${a.entrada}`);
  }
});

test('obras-reais-3: fator tirado de menos de 5 obras diz isso, avisa na tela, segura o termômetro e a margem cobre todas as obras', () => {
  const motor = (op, o) => est(op, o.uf, { area: o.medida.valor }, o.respostasMotor).linhas.reduce((a, l) => a + l.valor, 0) / 100;
  for (const op of ['reforma', 'ampliacao']) {
    const b = ler(`obras-reais-${op}.json`);
    const poucas = [];
    for (const [tipo, m] of Object.entries(opcao(op).medido)) {
      if (tipo === 'fonte') continue;
      assert.equal(m.razoes.length, m.n, `${op} ${tipo}`);
      assert.ok(perto(m.fator, mediana(m.razoes), 0.0051), `${op} ${tipo}`);
      const min = Math.min(...m.razoes), max = Math.max(...m.razoes);
      if (m.n < 5) {
        poucas.push(tipo);
        assert.equal(m.poucasObras, true, `${op} ${tipo}`);
        assert.match(m.explica, /Poucas obras/, `${op} ${tipo}`);
      } else {
        assert.ok(!m.poucasObras, `${op} ${tipo}`);
      }
      // item c da 2ª correção: com poucas ou muitas obras a margem é a mesma conta, da mediana até a menor e a maior obra
      // (cobre todas as obras vistas, sem multiplicar a distância inteira para os dois lados: o máximo não explode)
      assert.ok(m.incerteza.abaixo >= cima(1 - min / m.fator) - 1e-9 && m.incerteza.acima >= cima(max / m.fator - 1) - 1e-9, `${op} ${tipo}`);
      assert.ok(m.incerteza.abaixo <= Math.max(0.15, cima(1 - min / m.fator)) + 1e-9 && m.incerteza.acima <= Math.max(0.15, cima(max / m.fator - 1)) + 1e-9, `${op} ${tipo}: margem maior que a conta`);
      assert.ok(m.incerteza.abaixo < 1, `${op} ${tipo}: o mínimo tem de ficar acima de zero`);
      // e a razão de cada obra gravada no arquivo é a da receita de hoje (item 2 do CORRECOES: regravadas)
      assert.deepEqual(m.razoes, b.obras.filter((x) => x.tipo === tipo && x.razao != null && !x.fora && !x.foraDaConferencia).map((x) => x.razao).sort((x, y) => x - y), `${op} ${tipo}`);
      // com o motor de hoje, cada obra da conta cai dentro de fator x (1 ± margem)
      for (const o of b.obras.filter((x) => x.tipo === tipo && x.razao != null && !x.fora && !x.foraDaConferencia)) {
        const razao = ((o.valorDoServico || o.valorEstimado) * o.fatorIbge) / (motor(op, o) * (1 + o.bdiPct / 100));
        assert.ok(perto(razao, o.razao, 0.0011), `${op} ${tipo} ${o.municipio}: razão gravada ${o.razao}, com a receita de hoje ${razao.toFixed(3)} (rode npm run medir -- --gravar)`);
        assert.ok(razao >= m.fator * (1 - m.incerteza.abaixo) - 0.01 && razao <= m.fator * (1 + m.incerteza.acima) + 0.01, `${op} ${tipo} ${o.municipio}: ${razao.toFixed(3)} fora de ${m.fator} -${m.incerteza.abaixo} +${m.incerteza.acima}`);
      }
    }
    assert.ok(poucas.length >= 2, op);
    const col = opcao(op).perguntas.find((p) => p.id === 'uso').opcoes.find((x) => x.id === 'coletivo');
    assert.match(col.aviso, /poucas licitações \(menos de 5\)/);
    assert.equal((col.aviso.match(/\(\d obras\)/g) || []).length, poucas.length, `${op}: o aviso cita cada tipo com poucas obras`);
  }
  // na tela: cozinha coletiva (4 obras de 3,4 a 13,2 vezes) avisa que são poucas, o termômetro não passa de 89 e o rótulo
  // nunca diz "afinada"; banheiro coletivo (11 obras) não leva a marca
  const r = (tipo) => est('reforma', 'GO', { area: 20 }, { tipo, uso: 'coletivo', padrao: 'popular', encanamento: 'sim' });
  const coz = r('cozinha');
  assert.ok(coz.avisos.some((a) => a.includes('poucas licitações')));
  assert.ok(coz.avisos.some((a) => /tirado de 4 licitações, poucas: confira com quem vai fazer/.test(a)), coz.avisos.join(' | '));
  assert.equal(coz.precisao.poucasObras, true);
  assert.ok(coz.precisao.pct <= 89 && coz.precisao.rotulo !== 'Estimativa afinada');
  assert.ok(!r('banheiro').precisao.poucasObras);
  assert.ok(coz.referencia.min > 0);
  // a faixa de cozinha cobre a obra mais barata e a mais cara, e não passa disso (era -75% / +293%)
  const mc = opcao('reforma').medido.cozinha;
  assert.ok(coz.precisao.faixaPct.acima <= Math.round(mc.incerteza.acima * 100) + 1 && coz.precisao.faixaPct.abaixo <= Math.round(mc.incerteza.abaixo * 100) + 1, JSON.stringify(coz.precisao.faixaPct));
  assert.equal(opcao('fossa').medido.alvenaria.poucasObras, true);
  // casa fora de 48 a 60 m²: os números da margem saem da conferência gravada, nenhum de memória
  const fm = opcao('casa').faixaMedida, conf = dados.obras.conferencia;
  const gui = conf.obras.find((o) => o.municipio === 'Guiratinga');
  assert.ok(perto(fm.menor.acima, cima(gui.razaoTela / conf.medianaRazao - 1), 0.0001));
  for (const v of [[fm.menor.abaixo, conf.abaixo], [fm.maior.abaixo, conf.abaixo], [fm.maior.acima, conf.acima]]) assert.equal(v[0], v[1], `${v[0]} x ${v[1]}`);
  assert.equal(fm.maior.n, 0);
  assert.ok(est('casa', 'GO', { area: 80 }).avisos.some((a) => a.includes('não temos obra real medida acima')));
  assert.ok(est('casa', 'GO', { area: 40 }).avisos.some((a) => a.includes('Guiratinga')));
});

test('textos das receitas: sem "undefined", sem chave sobrando e sem nome de obra que não é real', () => {
  for (const nome of ['opcoes.json', 'precos-reais.json', 'servicos-avulsos.json']) {
    const t = readFileSync(new URL(`../dados/${nome}`, import.meta.url), 'utf8');
    assert.ok(!/undefined|\bNaN\b|Villa Rica/.test(t), nome);
  }
  for (const { id } of e.listarOpcoes()) {
    const op = opcao(id);
    // todas as respostas de todas as perguntas, uma de cada vez
    for (const p of e.formulario(id).perguntas) {
      for (const o of p.opcoes) {
        let r;
        try { r = est(id, 'GO', id === 'reforma' ? { area: 40 } : ENTRADAS[id], { [p.id]: o.id }); } catch (erro) { assert.ok(!/undefined/.test(erro.message), erro.message); continue; }
        for (const t of [...r.avisos, r.mercado.texto, ...r.revisarEngenheiro, ...r.linhas.map((l) => l.fonte)]) assert.ok(t && !/undefined|NaN|\{\w+\}/.test(t), `${id} ${p.id}=${o.id}: ${t}`);
      }
    }
    assert.ok(dados.opcoes.mercados[op.mercado], id);
  }
});
