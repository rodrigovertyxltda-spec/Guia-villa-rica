// Confere os arquivos de dados (obras reais, casa de referência, SINAPI) contra eles mesmos.
// Cada teste nasceu de um achado da conferência de 19/12/2026 (id do achado no nome do teste).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dados } from '../src/estimar-node.js';
import { criarEstimador } from '../src/estimar.js';

const ler = (nome) => JSON.parse(readFileSync(new URL(`../dados/${nome}`, import.meta.url), 'utf8'));
const texto = (caminho) => readFileSync(new URL(`../${caminho}`, import.meta.url), 'utf8');
const mediana = (l) => { const o = [...l].sort((a, b) => a - b); const m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
const SUPOSTO = 'suposto: 3 meses antes da publicação';
const menos3 = (pub) => { let y = +pub.slice(0, 4); let m = +pub.slice(5, 7) - 3; if (m < 1) { y -= 1; m += 12; } return `${y}-${String(m).padStart(2, '0')}`; };
const meses = (de, ate) => (+ate.slice(0, 4) - +de.slice(0, 4)) * 12 + (+ate.slice(5, 7) - +de.slice(5, 7));
const arquivosDeObras = readdirSync(new URL('../dados/', import.meta.url)).filter((f) => /^obras-reais-.*\.json$/.test(f));
const obras = Object.fromEntries(arquivosDeObras.map((f) => [f.replace(/^obras-reais-|\.json$/g, ''), ler(f)]));
const sinapi = ler('sinapi-2026-11.json');
const casa = ler('casa-referencia.json');
const ibge = ler('ibge-custo-m2.json');

// ---------- SINAPI e casa de referência ----------

test('sinapi-9: o arquivo do SINAPI tem só as composições que o motor usa, e todas elas', () => {
  // mesma coleta de ferramentas/montar_sinapi_subset.py
  const usados = new Set(texto('ferramentas/montar_sinapi_subset.py').match(/GALPAO = \[([^\]]+)\]/)[1].match(/\d+/g));
  for (const l of casa.linhas) if (l.origem.startsWith('sinapi')) usados.add(l.cod);
  const num = (v) => typeof v === 'string' && /^\d+$/.test(v);
  const andar = (o) => {
    if (Array.isArray(o)) { for (const v of o) { if (num(v) && v.length >= 5) usados.add(v); else andar(v); } return; }
    if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) {
        if ((k === 'cod' || k === 'para') && num(v)) usados.add(v);
        else if ((k === 'de' || k === 'cods') && Array.isArray(v)) v.filter(num).forEach((x) => usados.add(x));
        else andar(v);
      }
    }
  };
  andar(ler('opcoes.json')); andar(ler('servicos-avulsos.json'));
  const noArquivo = new Set(Object.keys(sinapi.composicoes));
  assert.deepEqual([...usados].filter((c) => !noArquivo.has(c)), [], 'código usado pelo motor que falta no arquivo do SINAPI');
  assert.deepEqual([...noArquivo].filter((c) => !usados.has(c)), [], 'composição no arquivo que nenhuma receita usa (rode ferramentas/montar_sinapi_subset.py)');
});

test('abas-11: os preços do SINAPI foram comparados com a planilha oficial e nenhum difere', () => {
  const c = sinapi.conferido;
  assert.ok(c, 'falta o campo conferido (rode montar_sinapi_subset.py com a planilha oficial)');
  assert.equal(c.diferentes, 0);
  assert.equal(c.composicoes, Object.keys(sinapi.composicoes).length);
  assert.equal(c.precosComparados, c.composicoes * sinapi.ufs.length);
  for (const e of c.maisLongeDaMediana) assert.equal(sinapi.composicoes[e.cod].c[sinapi.ufs.indexOf(e.uf)], e.centavos);
});

test('sinapi-11: a casa de referência escreve a unidade igual ao SINAPI (m², m³, un), sem maiúsculas', () => {
  for (const l of casa.linhas) {
    assert.ok(['m²', 'm³', 'm', 'un', 'kg', 'mes'].includes(l.un), `${l.cod} unidade ${l.un}`);
    if (sinapi.composicoes[l.cod]) assert.equal(l.un, sinapi.composicoes[l.cod].un, l.cod);
  }
  const r = criarEstimador(dados).estimar({ opcao: 'casa', uf: 'MG', entradas: { area: 100 } });
  for (const l of r.linhas) assert.ok(!/^(M2|M3|UN|KG|M|MES)$/.test(l.un), `${l.cod} sai com unidade ${l.un}`);
});

test('sinapi-7: bancada da cozinha e tanque são um por casa, em casa pequena ou grande', () => {
  for (const cod of ['86934', '86925']) {
    const l = casa.linhas.filter((x) => x.cod === cod);
    assert.equal(l.length, 1, cod);
    assert.equal(l[0].regra, 'casa', cod);
    assert.equal(l[0].qtd, 1, cod);
  }
  const est = criarEstimador(dados);
  for (const area of [40, 200]) {
    const r = est.estimar({ opcao: 'casa', uf: 'MG', entradas: { area } });
    for (const cod of ['86934', '86925']) {
      const q = r.linhas.filter((l) => l.cod === cod).reduce((s, l) => s + l.qtd, 0);
      assert.ok(Number.isInteger(q) && q >= 1, `${cod} em casa de ${area} m²: ${q}`);
    }
  }
});

test('sinapi-8: laje pré-moldada fica na estrutura e rasgo para eletroduto na elétrica', () => {
  for (const l of casa.linhas) {
    if (l.desc.startsWith('LAJE ')) assert.equal(l.etapa, 'estrutura', `${l.cod} ${l.desc.slice(0, 40)}`);
    if (l.desc.includes('RASGO') && l.desc.includes('PARA ELETRODUTOS')) assert.equal(l.etapa, 'eletrica', l.cod);
  }
  assert.equal(casa.linhas.find((l) => l.cod === '101963').etapa, 'estrutura');
});

test('esteira-18: o leitor antigo lê ponto de milhar igual ao leitor da esteira (1.234 = 1234)', () => {
  const pasta = fileURLToPath(new URL('../ferramentas/', import.meta.url));
  const prog = [
    'import sys, json', `sys.path.insert(0, ${JSON.stringify(pasta)})`, 'import leitor_planilha as LP',
    "print(json.dumps({'a': LP.n('1.234'), 'b': LP.n('12.345'), 'c': LP.n('1.234.567'), 'd': LP.n('12.5'), 'e': LP.n('1.234,56'), 'f': LP.n('0,75'),",
    " 'g': LP.PAD.search('M2  1.234.567  10,00').group(2), 'h': LP.PAD.search('M2  1.2345  10,00').group(2), 'i': LP.PAD.search('M2  1.234,50  10,00').group(2)}))",
  ].join('\n');
  const r = spawnSync('python3', ['-I', '-B', '-c', prog], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { a: 1234, b: 12345, c: 1234567, d: 12.5, e: 1234.56, f: 0.75, g: '1.234.567', h: '1.2345', i: '1.234,50' });
});

// ---------- obras reais ----------

test('obras-reais-2: na casa, quem está marcado fora da conferência não entra na margem', () => {
  const c = obras.casas.conferencia;
  const marcadas = new Set(obras.casas.obras.filter((o) => o.foraDaConferencia).map((o) => o.id));
  const dentro = c.obras.filter((o) => !o.fora);
  for (const o of dentro) assert.ok(!marcadas.has(o.id), `${o.municipio} está marcada fora da conferência e entrou na margem`);
  assert.equal(dentro.length, c.n);
  // a margem é medida contra o valor que a TELA mostra (razaoTela: BDI igual para todos), não contra o BDI de cada planilha
  assert.equal(c.incluiBdi, true);
  const med = mediana(dentro.map((o) => o.razaoTela));
  assert.ok(Math.abs(med - c.medianaRazao) < 0.0011);
  assert.ok(Math.abs(1 - Math.min(...dentro.map((o) => o.razaoTela)) / med - c.abaixo) < 0.0011);
  assert.ok(Math.abs(Math.max(...dentro.map((o) => o.razaoTela)) / med - 1 - c.acima) < 0.0011);
  // arredondada a favor da faixa mais larga: nenhuma obra da conta fica fora por arredondamento
  for (const o of dentro) assert.ok(o.razaoTela >= c.medianaRazao * (1 - c.abaixo) - 1e-9 && o.razaoTela <= c.medianaRazao * (1 + c.acima) + 1e-9, o.municipio);
  // o motivo velho (R$ 184 mil por casa) só pode aparecer como história, em "nota"
  for (const o of obras.casas.obras) assert.ok(!/184 mil/.test(o.foraDaConferencia || ''), o.municipio);
});

test('obras-reais-4 e 5: todo mês-base diz de onde veio; suposto é 3 meses antes do edital; o fator é o do IBGE', () => {
  const M = ibge.meses; const ult = M.indexOf('2026-11');
  for (const [nome, d] of Object.entries(obras)) {
    for (const o of d.obras) {
      if (!o.mesBase) continue;
      const quem = `${nome} ${o.municipio}/${o.uf}`;
      assert.ok(['planilha', SUPOSTO].includes(o.mesBaseComo), `${quem}: mesBaseComo = ${o.mesBaseComo}`);
      if (o.mesBaseComo === SUPOSTO) assert.equal(o.mesBase, menos3(o.publicadoEm), quem);
      if (/^\d{4}-\d{2}$/.test(o.mesSinapi || '')) assert.equal(o.mesSinapi, o.mesBase, quem);
      // o erro antigo punha o mês 2 anos antes do edital (vinha do "AF_09/2024" do nome da composição)
      const gap = meses(o.mesBase, o.publicadoEm.slice(0, 7));
      assert.ok(gap >= -1 && gap <= 14, `${quem}: mês-base ${o.mesBase} a ${gap} meses do edital (${o.publicadoEm})`);
      if (o.fatorIbge != null) {
        const f = Math.round((ibge.serie[o.uf][ult][0] / ibge.serie[o.uf][M.indexOf(o.mesBase)][0]) * 10000) / 10000;
        assert.ok(Math.abs(f - Number(o.fatorIbge)) < 0.00011, `${quem}: fator ${o.fatorIbge}, IBGE dá ${f}`);
      }
    }
  }
  // nos arquivos que não tinham a marca, quem diz "planilha" mostra o trecho lido
  for (const nome of ['reforma', 'ampliacao', 'telhado', 'pintura', 'terraplenagem']) {
    for (const o of obras[nome].obras) if (o.mesBaseComo === 'planilha') assert.ok(o.mesBaseTrecho?.trecho, `${nome} ${o.municipio}: sem o trecho da planilha`);
  }
  for (const nome of ['reforma', 'ampliacao', 'telhado']) {
    const n = obras[nome].obras.filter((o) => o.mesBaseComo === SUPOSTO).length;
    assert.equal(obras[nome].contagem.mesBaseSuposto, n, nome);
  }
  // telhado: BDI de 23% suposto fica escrito na obra
  for (const o of obras.telhado.obras) if (o.razao != null && o.bdiPct == null) assert.match(o.bdiComo || '', /^suposto/, o.municipio);
});

test('obras-reais-4 e 10: reforma e ampliação, a conferência gravada sai das razões das obras', () => {
  for (const nome of ['reforma', 'ampliacao']) {
    const d = obras[nome]; let naConta = 0;
    for (const [tipo, c] of Object.entries(d.conferencia)) {
      const comRazao = d.obras.filter((o) => o.tipo === tipo && o.razao != null);
      const dentro = comRazao.filter((o) => !o.foraDaConferencia);
      assert.equal(dentro.length, c.n, `${nome} ${tipo}`);
      assert.equal(comRazao.length - dentro.length, Object.keys(c.fora).length, `${nome} ${tipo}`);
      assert.ok(Math.abs(mediana(dentro.map((o) => o.razao)) - c.mediana) < 0.0006, `${nome} ${tipo}: mediana`);
      assert.equal(Math.min(...dentro.map((o) => o.razao)), c.min, `${nome} ${tipo}`);
      assert.equal(Math.max(...dentro.map((o) => o.razao)), c.max, `${nome} ${tipo}`);
      naConta += c.n;
    }
    for (const o of d.obras) if (o.respostasMotor?.tipo) assert.equal(o.tipo, o.respostasMotor.tipo, `${nome} ${o.municipio}: tipo da obra diferente do tipo usado na conta`);
    assert.equal(d.contagem.naConta, naConta, nome);
    assert.equal(d.contagem.comRazao, d.obras.filter((o) => o.razao != null).length, nome);
    assert.equal(d.contagem.comRazao - d.contagem.naConta, d.contagem.foraPelaFaixaDeTukey, nome);
    assert.equal(d.contagem.obras, d.obras.length, nome);
  }
});

test('obras-reais-6: toda obra tem id, link do edital que bate com o id e arquivo identificado', () => {
  for (const [nome, d] of Object.entries(obras)) {
    if (nome === 'pncp') continue; // lista de kg de aço: cada linha já tem link e a linha da planilha
    for (const o of d.obras) {
      assert.match(o.id || '', /^\d{14}-1-\d{6}_\d{4}$/, `${nome} ${o.municipio}: id`);
      const [, cnpj, seq, ano] = o.id.match(/^(\d{14})-1-(\d{6})_(\d{4})$/);
      assert.equal(o.pncp, `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${+seq}`, `${nome} ${o.municipio}: link`);
      assert.ok(o.municipio && o.uf && /^\d{4}-\d{2}-\d{2}$/.test(o.publicadoEm || ''), `${nome} ${o.id}: sem município, estado ou data`);
      const a = o.arquivo;
      if (a) for (const k of ['titulo', 'url']) assert.notEqual(a[k], '?', `${nome} ${o.municipio}: arquivo.${k} = "?"`);
      if (o.razao != null && ['reforma', 'ampliacao'].includes(nome)) assert.ok(a?.url || a?.titulo, `${nome} ${o.municipio}: obra na conta sem arquivo`);
    }
  }
  const lidas = new Set(ler('esteira-casa.json').obras.filter((o) => o.planilha?.arquivo).map((o) => o.id));
  for (const o of obras.casas.obras) if (lidas.has(o.id)) assert.match(o.arquivo?.url || '', /^https:\/\/www\.pncp\.gov\.br\//, `casa ${o.municipio}: sem o anexo lido`);
  for (const b of obras.casas.bdi.obras) assert.match(b.publicadoEm || '', /^\d{4}-\d{2}-\d{2}$/, `BDI de ${b.municipio}: sem data`);
});

test('obras-reais-7: telhado, a razão gravada sai dos próprios campos gravados', () => {
  for (const o of obras.telhado.obras) {
    if (o.razao == null) continue;
    const rz = (o.valorDoServico * o.fatorIbge) / o.motorComBdi;
    assert.ok(Math.abs(rz - o.razao) < 0.002, `${o.municipio} (${o.respostasMotor.telhado}): razão ${o.razao}, pelos campos ${rz.toFixed(3)}`);
    assert.ok(Math.abs((o.motorDireto / 100) * (1 + o.bdiUsadoNaConta / 100) - o.motorComBdi) < 0.02, o.municipio);
    assert.ok(Math.abs(o.linhas.reduce((s, l) => s + l.valor, 0) - o.motorDireto) <= o.linhas.length, `${o.municipio}: soma das linhas`); // centavos de arredondamento
    if (o.respostasMotor.estrutura === 'aproveita') assert.ok(!o.linhas.some((l) => l.cod === '92558'), `${o.municipio}: só troca as telhas, mas a lista gravada cobra madeira`);
  }
});

test('obras-reais-9: obra que ninguém leu aparece como não lida, e a contagem separa as três situações', () => {
  for (const nome of ['piscina', 'fossa']) {
    const d = obras[nome];
    for (const o of d.obras) assert.ok(!/falta de tempo|^baixada, não analisada|^consulta da compra/.test(o.fora || ''), `${nome} ${o.municipio}: "${o.fora}" não é motivo da obra`);
    const naoLidas = d.obras.filter((o) => o.lida === false);
    for (const o of naoLidas) { assert.equal(o.razao, null, o.municipio); assert.match(o.fora, /^não (lida|conferida)/); assert.ok(o.motivoAntigo); }
    assert.equal(d.contagem.naoLidas, naoLidas.length, nome);
    assert.equal(d.contagem.naConta, d.conferencia.n, nome);
    const c = d.contagem;
    assert.equal(c.naConta + (c.foraPelaFaixaDeTukey || 0) + c.foraComMotivoDaObra + c.naoLidas, d.obras.length, nome);
  }
});

test('obras-reais-11: possíveis repetições ficam marcadas a confirmar, sem mudar a conta', () => {
  const pv = obras.casas.obras.filter((o) => o.municipio === 'Presidente Venceslau');
  assert.equal(pv.length, 2);
  for (const o of pv) assert.match(o.aConfirmar || '', /699\/2025.*27\/2026/);
  const kg = obras.pncp.obras.find((o) => o.municipio === 'Tejuçuoca'); const g = obras.galpao.obras.find((o) => o.municipio === 'Tejuçuoca');
  assert.match(kg.observacao, /obras-reais-galpao\.json/); assert.match(g.notas || '', /obras-reais-pncp\.json/);
  const cu = obras.pncp.obras.find((o) => o.municipio === 'Curuçá');
  assert.equal(cu.aConfirmar, true); assert.ok(!/provavelmente/.test(cu.observacao));
});

test('obras-reais-1 (2ª rodada): o resumo de preço fechado de pintura, terraplenagem e reservatório sai das obras do próprio arquivo e é o do mercado', () => {
  const r3 = (x) => Math.round(x * 1000) / 1000;
  const mercados = dados.opcoes.mercados;
  const confere = (nome, chave, casos) => {
    const h = obras[nome].homologadoSobreEstimado;
    assert.ok(!Array.isArray(h) && typeof h.regra === 'string', `${nome}: o resumo diz a regra`);
    assert.deepEqual(h.casos.map((c) => [c.pncp, c.razao]), casos, `${nome}: casos do resumo x obras do arquivo`);
    const rs = casos.map((c) => c[1]);
    assert.deepEqual({ min: h.min, mediana: h.mediana, max: h.max, n: h.n }, { min: Math.min(...rs), mediana: r3(mediana(rs)), max: Math.max(...rs), n: rs.length }, nome);
    const f = mercados[chave].fatores;
    assert.deepEqual({ min: h.min, mediana: h.mediana, max: h.max, n: h.n }, { min: f.min, mediana: f.mediana, max: f.max, n: f.n }, `${nome}: arquivo de obras x mercado do motor`);
    assert.deepEqual(h.casos.map((c) => c.pncp).sort(), mercados[chave].casos.map((c) => c.pncp).sort(), nome);
  };
  for (const [nome, chave, n] of [['pintura', 'licitacoes-pintura', 3], ['terraplenagem', 'licitacoes-terraplenagem', 10]]) {
    const casos = obras[nome].obras.filter((o) => o.valorEstimado && o.valorHomologado).map((o) => [o.pncp, r3(o.valorHomologado / o.valorEstimado)]);
    assert.equal(casos.length, n, nome); // o resumo antigo dizia 4 (pintura) e 12 (terraplenagem)
    confere(nome, chave, casos);
  }
  const res = obras.reservatorio;
  const porLicitacao = [...res.obras, ...res.foraDaConta].map((o) => [o.pncp, (o.unidades || []).filter((u) => u.hom && u.valor).map((u) => u.hom / u.valor)])
    .filter(([, rs]) => rs.length).map(([pncp, rs]) => [pncp, r3(mediana(rs))]);
  assert.equal(porLicitacao.length, 14); // o resumo antigo listava 20 valores, um por unidade
  confere('reservatorio', 'licitacoes-reservatorio', porLicitacao);
});

test('sinapi-10 (2ª rodada): o custo do aterro por m³ está gravado na obra de terraplenagem que o preço cita', () => {
  const itens = dados.reais.itens;
  const tp = obras.terraplenagem.obras;
  let n = 0;
  for (const [item, tipo] of [['aterro-terra-comprada', 'terra comprada'], ['aterro-jazida', 'jazida perto']]) {
    assert.equal(itens[item].obras, 'dados/obras-reais-terraplenagem.json');
    for (const c of itens[item].casos) {
      const o = tp.find((x) => x.pncp === c.pncp);
      assert.ok(o && o.aterroPorM3, `${c.municipio}: falta aterroPorM3 na obra`);
      assert.deepEqual([o.aterroPorM3.tipo, o.aterroPorM3.semBdi, o.aterroPorM3.comBdi, o.aterroPorM3.bdiPct], [tipo, c.semBdiPorM3, c.comBdiPorM3, c.bdiPct], c.municipio);
      assert.ok(o.medida.aterro_m3 > 0, c.municipio);
      n += 1;
    }
    const daObra = tp.filter((o) => o.aterroPorM3?.tipo === tipo).map((o) => o.aterroPorM3.comBdi);
    assert.equal(itens[item].valor, Math.round(mediana(daObra) * 100), `${item}: o preço sai das obras`);
  }
  assert.equal(tp.filter((o) => o.aterroPorM3).length, n);
});
