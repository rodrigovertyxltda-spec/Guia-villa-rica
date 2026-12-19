// Os documentos e os exemplos dizem o mesmo que o código e os dados.
// Cada teste leva o número do achado da conferência de 19/12/2026 (docs/CORRECOES-2026-12-19.md).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { estimador } from '../src/estimar-node.js';

const raiz = new URL('../', import.meta.url);
const texto = (caminho) => readFileSync(new URL(caminho, raiz), 'utf8');
const json = (caminho) => JSON.parse(texto(caminho));
const LUIZ = '../docs/ATUALIZACAO-dezembro-2026-para-o-Luiz.md';
const temLuiz = existsSync(new URL(LUIZ, raiz));
const linhaDe = (doc, pedaco) => {
  const l = doc.split('\n').find((x) => x.includes(pedaco));
  assert.ok(l, `linha com "${pedaco}" não achada`);
  return l;
};

// conta os testes de verdade, para o documento não ficar com número velho
function contagemDeTestes() {
  const porArquivo = {};
  for (const nome of readdirSync(new URL('teste/', raiz)).filter((n) => n.endsWith('.test.js'))) {
    porArquivo[nome] = (texto(`teste/${nome}`).match(/^test\(/gm) || []).length;
  }
  const node = Object.values(porArquivo).reduce((a, b) => a + b, 0);
  const python = (texto('teste/ingestao_test.py').match(/^\s+def test_/gm) || []).length;
  return { porArquivo, node, python };
}

test('docs-1: o documento do Luiz não manda ver no link o que o app ainda não mostra, e diz que o motor não está ligado', { skip: !temLuiz }, () => {
  const doc = texto(LUIZ);
  // o app usa o motor? procura nos arquivos do site
  const site = new URL('../', raiz);
  const arquivosDoSite = ['index.html', 'sw.js', 'precache.json'].filter((n) => existsSync(new URL(n, site)));
  const appUsaMotor = arquivosDoSite.some((n) => readFileSync(new URL(n, site), 'utf8').includes('motor-calculo'));
  if (!appUsaMotor) {
    assert.match(doc, /ainda \*\*não está ligado\*\* ao app|ainda não está ligado ao app/, 'o documento precisa dizer que o motor ainda não está ligado ao app');
    const roteiro = doc.slice(doc.indexOf('Roteiro rápido de teste no link'), doc.indexOf('## 12.'));
    assert.ok(roteiro.length > 50, 'roteiro de teste no link não achado');
    assert.doesNotMatch(roteiro, /ver os dois valores|fazer uma estimativa de Casa nova e ver/i, 'o roteiro no link não pode mandar ver o termômetro: a tela ainda não existe');
    assert.match(roteiro, /ainda não estão no link/, 'o roteiro precisa dizer que os dois valores e o termômetro ainda não estão no link');
    assert.match(doc, /cd motor-calculo && npm test/, 'o teste do motor que funciona hoje é o npm test');
  }
});

test('docs-2: poço, caixa d\'água e solar não são chamados de "SINAPI do estado" (a saída diz que é preço medido e o documento manda trocar o rótulo)', () => {
  for (const [opcao, entradas, respostas] of [['poco', { profundidade: 100 }, {}], ['caixa-dagua', {}, {}], ['energia-solar', { consumo: 500 }, { tipo: 'fotovoltaica' }]]) {
    const go = estimador.estimar({ opcao, uf: 'GO', entradas, respostas });
    const sp = estimador.estimar({ opcao, uf: 'SP', entradas, respostas });
    assert.equal(go.referencia.provavel, sp.referencia.provavel, `${opcao}: preço nacional, igual em GO e SP`);
    assert.equal(go.composicao.precoMedido, true, `${opcao}: a saída diz que é preço medido`);
    assert.ok(!go.fontes.some((f) => /SINAPI/.test(f.texto)), `${opcao}: fonte SINAPI numa conta sem linha do SINAPI`);
  }
  const doc = texto('docs/ESTIMATIVA.md');
  assert.match(doc, /composicao\.precoMedido/);
  assert.match(linhaDe(doc, '| `referencia.{min,provavel,max}`'), /não é SINAPI nem muda por estado/);
  assert.match(doc, /Preço medido em licitações \(igual no país inteiro\)/, 'a proposta de tela precisa dar o rótulo certo');
  if (temLuiz) {
    const luiz = texto(LUIZ);
    assert.doesNotMatch(luiz, /o de referência oficial \(SINAPI 11\/2026, por estado\) e a/, 'o resumo do Luiz dizia que toda aba é SINAPI do estado');
    assert.match(luiz, /não muda por estado|igual no país inteiro/);
  }
  // energia solar sem a resposta "placas ou aquecedor": se a saída marca preço medido mas a faixa muda por estado,
  // os documentos têm de dizer que o rótulo "igual no país inteiro" só vale depois de escolher placas
  const semTipo = (uf) => estimador.estimar({ opcao: 'energia-solar', uf, entradas: { consumo: 300 } });
  const [g, s] = [semTipo('GO'), semTipo('SP')];
  const faixaMuda = g.referencia.min !== s.referencia.min || g.referencia.max !== s.referencia.max;
  if (g.composicao.precoMedido === true && faixaMuda) {
    assert.equal(g.referencia.provavelSuposto, true, 'a tela reconhece o caso pelo provavelSuposto');
    const frase = /Na energia solar esse rótulo só vale depois de a pessoa escolher placas/;
    assert.match(doc, frase, 'ESTIMATIVA.md: o rótulo "igual no país inteiro" só vale com placas escolhidas');
    assert.match(linhaDe(doc, '| `composicao.precoMedido`'), /provavelSuposto/, 'a linha do campo precoMedido precisa avisar do caso da energia solar');
    assert.match(linhaDe(doc, '| `referencia.{min,provavel,max}`'), /muda por estado\*\*; só o valor do meio é igual/);
    assert.match(linhaDe(texto('docs/CORRECOES-2026-12-19.md'), '| `docs-2`'), /só vale depois de a pessoa escolher placas/);
    if (temLuiz) assert.match(texto(LUIZ), frase, 'documento do Luiz: mesma ressalva');
  }
});

test('docs-3: o exemplo para navegador não promete o que não roda (galpão depende de arquivo que usa node:fs) e usa caminho relativo', () => {
  const doc = texto('docs/ESTIMATIVA.md');
  assert.doesNotMatch(doc, /fetch\(`\/motor-calculo/, 'caminho absoluto não funciona no site publicado numa subpasta');
  assert.match(doc, /import\.meta\.url/);
  // o que o documento afirma sobre o código, conferido aqui: se o código mudar, o documento precisa mudar junto
  assert.doesNotMatch(texto('src/estimar.js'), /from 'node:/, 'docs/ESTIMATIVA.md diz que src/estimar.js roda no navegador como está');
  const cadeiaUsaFs = /from 'node:fs'/.test(texto('src/motor.js')) || /from 'node:fs'/.test(texto('src/secoes.js'));
  if (cadeiaUsaFs) {
    assert.match(doc, /no navegador o `import` de `src\/motor\.js` falha/, 'enquanto secoes.js usar node:fs, o documento tem de avisar');
    assert.doesNotMatch(doc, /^import \{ calcularCobertura \} from '\.\/motor-calculo\/src\/motor\.js';/m, 'o exemplo de navegador não pode importar motor.js como se funcionasse');
  } else {
    assert.doesNotMatch(doc, /no navegador o `import` de `src\/motor\.js` falha/, 'secoes.js não usa mais node:fs: tire o aviso do documento');
  }
});

test('docs-5: package.json fala do número certo de opções', () => {
  const pacote = json('package.json');
  assert.ok(pacote.description.includes(`${estimador.listarOpcoes().length} opções`), pacote.description);
  assert.doesNotMatch(pacote.name, /cobertura/, 'o pacote não é mais só a cobertura');
});

test('docs-6 e docs-7: os três exemplos da estimativa são a saída do motor de hoje, inteira', () => {
  const exemplos = {
    'estimativa-casa-go-55m2': () => estimador.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 55 }, respostas: {} }),
    'formulario-casa': () => estimador.formulario('casa', {}),
    'avulso-tomada-go': () => estimador.estimarAvulso({ servico: 'tomada', uf: 'GO', q: 4 }),
  };
  for (const [nome, f] of Object.entries(exemplos)) {
    assert.deepEqual(json(`exemplos/${nome}.json`), JSON.parse(JSON.stringify(f())), `exemplos/${nome}.json não bate com o motor: gere de novo`);
  }
  const casa = json('exemplos/estimativa-casa-go-55m2.json');
  assert.equal(casa.linhas.length, json('dados/casa-referencia.json').linhas.length, 'o exemplo da casa traz todas as linhas');
  const telhado = json('exemplos/formulario-casa.json').perguntas.find((p) => p.id === 'telhado');
  assert.ok(telhado.opcoes.some((o) => o.id === 'aco'), 'falta a telha de aço no exemplo do formulário');
  // o documento cita a tabela do termômetro deste mesmo exemplo
  const doc = texto('docs/ESTIMATIVA.md');
  assert.ok(linhaDe(doc, '| só a área |').includes(`| ${casa.precisao.pct}% | -${casa.precisao.faixaPct.abaixo}% / +${casa.precisao.faixaPct.acima}% |`), 'linha "só a área" da tabela do termômetro');
  const tudo = estimador.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 55 }, respostas: { forro: 'pvc', telhado: 'ceramica', andares: 'terrea', padrao: 'popular', esgoto: 'rede', banheiros: '1' } });
  assert.equal(tudo.precisao.pct, 100);
  assert.ok(linhaDe(doc, '| + 1 banheiro |').includes(`| 100% | -${tudo.precisao.faixaPct.abaixo}% / +${tudo.precisao.faixaPct.acima}% |`), 'última linha da tabela do termômetro');
});

test('docs-9: as contagens do catálogo e do relatório do engenheiro são as dos arquivos', () => {
  const cat = texto('dados/CATALOGO.md');
  const rel = texto('docs/RELATORIO-ENGENHEIRO.md');
  const obras = (n) => json(`dados/obras-reais-${n}.json`);

  const terra = obras('terraplenagem');
  const lTerra = linhaDe(cat, '| `obras-reais-terraplenagem.json`');
  assert.ok(lTerra.includes(`${terra.obras.length} licitações de terraplenagem com razão (${terra.conferencia.n} na conta`), lTerra);
  assert.ok(lTerra.includes(`${terra.somenteNosPrecos.length} só nos preços`), 'terraplenagem: só nos preços');
  assert.ok(lTerra.includes(`${terra.foraDaConta.length} fora com motivo`));

  for (const [n, palavra] of [['reforma', 'reforma'], ['ampliacao', 'ampliação']]) {
    const d = obras(n);
    const naConta = Object.values(d.conferencia).reduce((a, c) => a + c.n, 0);
    const foraFaixa = Object.values(d.conferencia).reduce((a, c) => a + Object.keys(c.fora || {}).length, 0);
    const comRazao = d.obras.filter((o) => o.razao != null).length;
    assert.equal(naConta + foraFaixa, comRazao, `${n}: na conta + fora pela faixa = com razão`);
    assert.equal(d.contagem.naConta, naConta);
    const l = linhaDe(cat, `| \`obras-reais-${n}.json\``);
    assert.ok(l.includes(`${d.obras.length} licitações de ${palavra}: ${comRazao} com razão (${naConta} na conta e ${foraFaixa} fora pela faixa`), l);
    assert.ok(linhaDe(rel, n === 'reforma' ? '17. **Reforma**' : '18. **Ampliação**').includes(`${comRazao} licitações reais com razão: ${naConta} na conta e ${foraFaixa} fora pela faixa`), `relatório, item de ${palavra}`);
    assert.doesNotMatch(cat, new RegExp(`${palavra} \\(${comRazao} na conta`), 'número antigo: contava como "na conta" quem saiu pela faixa');
  }

  const fossa = obras('fossa');
  const lFossa = linhaDe(cat, '| `obras-reais-fossa.json`');
  assert.ok(lFossa.includes(`${fossa.contagem.comRazao} com razão: ${fossa.conferencia.n} na conta e ${fossa.conferencia.nFora} fora pela faixa`), lFossa);
  assert.ok(lFossa.includes(`${fossa.contagem.naoLidas} baixadas e ainda não conferidas`));
  assert.ok(linhaDe(rel, '8b. **Fossa**').includes(`${fossa.contagem.comRazao} licitações reais com razão: ${fossa.conferencia.n} na conta e ${fossa.conferencia.nFora} fora pela faixa`), 'relatório, item da fossa');
  assert.doesNotMatch(rel, /Fossa\*\* \(conferida em 6 licitações reais/);

  const piscina = obras('piscina');
  const lPiscina = linhaDe(cat, '| `obras-reais-piscina.json`');
  assert.ok(lPiscina.includes(`${piscina.contagem.obras} licitações de piscina (${piscina.contagem.naConta} na conta, ${piscina.contagem.foraComMotivoDaObra} fora com motivo da obra, ${piscina.contagem.naoLidas} baixadas e ainda não lidas`), lPiscina);

  // os outros arquivos de obras: total e quantas na conta
  for (const [n, inicio] of [['galpao', 'licitações de galpão'], ['telhado', 'licitações de troca/reforma de telhado'], ['muro', 'licitações de muro'], ['calcada', 'licitações de calçada']]) {
    const d = obras(n);
    const l = linhaDe(cat, `| \`obras-reais-${n}.json\``);
    assert.ok(l.includes(`${d.obras.length} ${inicio} (${d.conferencia.n} na conta`), l);
  }
  for (const n of ['poco', 'solar', 'reservatorio', 'pintura']) {
    const d = obras(n);
    const l = linhaDe(cat, `| \`obras-reais-${n}.json\``);
    assert.ok(l.includes(`| ${d.obras.length} `), `${n}: total de obras`);
    assert.ok(l.includes(`${d.foraDaConta.length} fora com motivo`), `${n}: fora com motivo`);
  }
  const casas = obras('casas');
  const lCasas = linhaDe(cat, '| `obras-reais-casas.json`');
  assert.ok(lCasas.includes(`${casas.obras.length} licitações de casa popular`) && lCasas.includes(`${casas.conferencia.n} obras na conta`), lCasas);

  // SINAPI e esteira
  const sinapi = json('dados/sinapi-2026-11.json');
  const nComp = Object.keys(sinapi.composicoes).length;
  for (const [nome, doc] of [['CATALOGO.md', cat], ['ESTIMATIVA.md', texto('docs/ESTIMATIVA.md')]]) {
    assert.match(doc, new RegExp(`${nComp} composições`), `${nome}: número de composições do SINAPI`);
    assert.doesNotMatch(doc, /287 composições/, `${nome}: número antigo de composições`);
    assert.ok(doc.includes(sinapi.conferido.precosComparados.toLocaleString('pt-BR')), `${nome}: preços comparados com a planilha oficial`);
  }
  assert.equal(sinapi.conferido.diferentes, 0);
  assert.ok(linhaDe(cat, '| `esteira-casa.json`').includes(`${Object.keys(json('dados/esteira-casa.json').servicos).length} serviços`));
});

test('docs-10 e docs-12: no documento do Luiz, a frase de exemplo do mercado é a que o motor gera e a terraplenagem pede área e desnível', { skip: !temLuiz }, () => {
  const doc = texto(LUIZ);
  const r = estimador.estimar({ opcao: 'terraplenagem', uf: 'GO', entradas: { area: 300, desnivel: 1 }, respostas: { como: 'meio' } });
  assert.ok(doc.includes(`"${r.mercado.texto}"`), `a frase de exemplo tem de ser a do motor: ${r.mercado.texto}`);
  assert.doesNotMatch(doc, /entre 54% e 98% do estimado/);
  assert.doesNotMatch(doc, /recebe os volumes/, 'o motor não tem entrada de volume');
  assert.deepEqual(estimador.formulario('terraplenagem', {}).entradas.map((e) => e.id), ['area', 'desnivel']);
  assert.match(linhaDe(doc, '- **Terraplenagem:**'), /área/);
  assert.match(linhaDe(doc, '- **Terraplenagem:**'), /desnível/);
});

test('docs-11: a tabela de campos do ESTIMATIVA.md explica todos os campos da saída, e os nomes dos grupos do avulso são os de verdade', () => {
  const doc = texto('docs/ESTIMATIVA.md');
  const tabela = doc.slice(doc.indexOf('## 3. O que `estimar` devolve'), doc.indexOf('## 4.'));
  const vistos = { topo: new Set(), referencia: new Set(), mercado: new Set(), composicao: new Set(), precisao: new Set(), linha: new Set() };
  const comArea = new Set();
  for (const o of estimador.listarOpcoes()) {
    const f = estimador.formulario(o.id, {});
    const entradas = Object.fromEntries(f.entradas.filter((e) => e.obrigatoria).map((e) => [e.id, Math.max(e.min, Math.min(e.max, 100))]));
    const r = estimador.estimar({ opcao: o.id, uf: 'GO', entradas, respostas: {} });
    for (const k of Object.keys(r)) vistos.topo.add(k);
    for (const parte of ['referencia', 'mercado', 'composicao', 'precisao']) for (const k of Object.keys(r[parte])) vistos[parte].add(k);
    for (const l of r.linhas) for (const k of Object.keys(l)) vistos.linha.add(k);
    if (r.porM2) comArea.add(o.titulo);
  }
  for (const k of vistos.topo) assert.ok(tabela.includes(`\`${k}`), `campo ${k} sem explicação`);
  for (const parte of ['referencia', 'mercado', 'composicao', 'precisao']) {
    for (const k of vistos[parte]) {
      assert.ok(new RegExp(`\`${parte}\\.(\\{[^}]*\\b${k}\\b[^}]*\\}|${k}\\b)`).test(tabela), `campo ${parte}.${k} sem explicação`);
    }
  }
  const lLinhas = linhaDe(tabela, '| `linhas` |');
  for (const k of vistos.linha) assert.ok(lLinhas.includes(`\`${k}\``), `campo ${k} das linhas sem explicação`);
  // porM2: as opções que o documento lista são as que devolvem o campo
  const lM2 = linhaDe(tabela, '| `porM2` |').toLowerCase();
  const nomes = { 'Casa nova': 'casa', 'Ampliação': 'ampliação', Reforma: 'reforma', Telhado: 'telhado', 'Calçada e piso': 'calçada', Terraplenagem: 'terraplenagem', Pintura: 'pintura' };
  assert.deepEqual([...comArea].sort(), Object.keys(nomes).sort(), 'opções que devolvem porM2');
  for (const n of Object.values(nomes)) assert.ok(lM2.includes(n), `porM2: falta ${n}`);
  // mercado: número nas 14 opções; o documento não pode dizer que alguma vem só com texto
  for (const o of estimador.listarOpcoes()) assert.ok(vistos.mercado.has('provavel'));
  assert.doesNotMatch(doc, /Nas outras opções vem só `texto`/);
  // grupos do serviço avulso
  for (const g of estimador.maisPedidos()) assert.ok(doc.includes(g.titulo), `grupo "${g.titulo}" do serviço avulso`);
  assert.match(doc, /Guarda-corpo e corrimão/);
});

test('docs-14: os documentos só citam ferramenta que existe, não apontam pasta temporária e dizem o que não dá para regerar', () => {
  const docs = ['README.md', 'docs/ESTIMATIVA.md', 'docs/RELATORIO-ENGENHEIRO.md', 'docs/CORRECOES-2026-12-19.md', 'dados/CATALOGO.md'];
  for (const d of docs) {
    const t = texto(d);
    assert.doesNotMatch(t, /\/tmp\/|scratchpad/, `${d}: caminho de pasta temporária`);
    assert.doesNotMatch(t, /undefined/, `${d}: "undefined" no texto`);
    for (const m of t.matchAll(/`?((?:ferramentas|ingestao|src|teste|exemplos|dados|docs)\/[A-Za-z0-9_.\-]+\.(?:json|mjs|py|js|md))\b`?/g)) {
      if (/AAAA|obras-reais-\*/.test(m[1])) continue;
      assert.ok(existsSync(new URL(m[1], raiz)), `${d} cita ${m[1]}, que não existe`);
    }
  }
  const cat = texto('dados/CATALOGO.md');
  assert.match(cat, /\*\*não estão no pacote\*\*/, 'o catálogo precisa dizer que os scripts dos outros obras-reais não estão no pacote');
  assert.doesNotMatch(cat, /^Para atualizar: `docs\/ESTEIRA\.md`\.$/m, 'frase antiga: dava a entender que tudo se atualiza pela esteira');
  assert.match(texto('docs/ESTIMATIVA.md'), /ingestao\/sinapi_indice\.py/, 'passo 1 da atualização do SINAPI tem ferramenta');
  // a pendência (programas que montaram as outras obras reais não estão no pacote) entra na lista do que falta fazer
  const corr = texto('docs/CORRECOES-2026-12-19.md');
  const falta = corr.slice(corr.indexOf('## O que ainda falta fazer'), corr.indexOf('## Os 96 achados'));
  const itens = falta.split('\n').filter((l) => /^\d+\. /.test(l));
  assert.ok(itens.some((l) => /programas que montam/.test(l) && /obras-reais-\*\.json/.test(l) && /precos-reais\.json/.test(l)),
    'CORRECOES: "O que ainda falta fazer" precisa citar os programas das obras reais e do precos-reais.json');
  if (/\| `docs-14` \|.*com pendência \|$/m.test(corr)) assert.ok(itens.length >= 8, 'docs-14 tem pendência: ela precisa estar na lista');
  // a esteira não aponta mais pasta temporária
  assert.doesNotMatch(texto('ingestao/esteira.py'), /\/tmp\//);
});

test('contagem de testes escrita nos documentos é a de verdade', () => {
  const c = contagemDeTestes();
  const readme = texto('README.md');
  assert.ok(readme.includes(`**${c.node} testes em Node e ${c.python} em Python**`), `README: hoje são ${c.node} em Node e ${c.python} em Python`);
  for (const [nome, n] of Object.entries(c.porArquivo)) {
    assert.ok(linhaDe(readme, `| \`teste/${nome}\``).includes(`| ${n} |`), `README: ${nome} tem ${n} testes`);
  }
  assert.ok(linhaDe(readme, '| `teste/ingestao_test.py`').includes(`| ${c.python} |`));
  assert.doesNotMatch(readme, /e 19 do motor de cobertura/);
  const corr = texto('docs/CORRECOES-2026-12-19.md');
  assert.ok(corr.includes(`${c.node} testes em Node e ${c.python} em Python`), 'CORRECOES: contagem de testes');
  if (temLuiz) {
    const m = texto(LUIZ).match(/(\d+) testes em Node e (\d+) em Python/);
    assert.ok(m, 'documento do Luiz: contagem de testes');
    assert.equal(`${m[1]}/${m[2]}`, `${c.node}/${c.python}`, `documento do Luiz diz ${m[0]}; hoje são ${c.node} e ${c.python}`);
    assert.doesNotMatch(texto(LUIZ), /Hoje: 53 passam/);
  }
});

test('docs/CORRECOES-2026-12-19.md lista os 96 achados, um por linha, cada um com situação', () => {
  const corr = texto('docs/CORRECOES-2026-12-19.md');
  const linhas = corr.split('\n').filter((l) => /^\| `[a-z-]+-\d+` \|/.test(l));
  const ids = linhas.map((l) => l.match(/^\| `([a-z-]+-\d+)`/)[1]);
  assert.equal(ids.length, 96, `achados na tabela: ${ids.length}`);
  assert.equal(new Set(ids).size, 96, 'achado repetido na tabela');
  const porFrente = {};
  for (const id of ids) { const f = id.replace(/-\d+$/, ''); porFrente[f] = (porFrente[f] || 0) + 1; }
  assert.deepEqual(porFrente, { estimativa: 19, abas: 11, sinapi: 12, 'obras-reais': 12, aco: 9, esteira: 19, docs: 14 });
  const situacoes = ['Corrigido', 'Corrigido, com pendência', 'Só documentado'];
  for (const l of linhas) {
    const celulas = l.split('|').map((x) => x.trim());
    assert.ok(situacoes.includes(celulas[celulas.length - 2]), `situação desconhecida: ${l.slice(0, 80)}`);
    assert.ok(celulas[2].length > 5 && celulas[3].length > 20, `linha incompleta: ${l.slice(0, 80)}`);
  }
  // o relatório do engenheiro tem a seção de pendências
  assert.match(texto('docs/RELATORIO-ENGENHEIRO.md'), /^## Pendências para o engenheiro \(dezembro\/2026\)$/m);
});
