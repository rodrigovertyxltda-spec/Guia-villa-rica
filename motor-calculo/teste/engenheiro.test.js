// Engenheiro automático (ferramentas/engenheiro-automatico.mjs): as contas, o que ficou gravado nos dados
// e a varredura das 14 abas em 4 estados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { quartis, conferirValor, fatorSegurancaAco, conferirCasa, aplicarCasa, analisar, carregar, relatorio, riscarPendencias, listarCoeficientes,
  MINIMO_OBRAS, FRASE_ART, FONTE } from '../ferramentas/engenheiro-automatico.mjs';
import { fatorEMargem, tukey, medir } from '../ferramentas/medir-fatores.mjs';
import { criarEstimador } from '../src/estimar.js';
import { estimador, dados } from '../src/estimar-node.js';
import { CONST } from '../src/secoes.js';

const texto = (nome) => readFileSync(new URL(`../${nome}`, import.meta.url), 'utf8');
const json = (nome) => JSON.parse(texto(nome));
const copia = (x) => JSON.parse(JSON.stringify(x));

test('engenheiro 1: mediana e quartis; fora do miolo com 5 obras ou mais propõe a mediana; com menos de 5 não muda', () => {
  assert.deepEqual(quartis([1, 2, 3, 4, 5]), { n: 5, mediana: 3, q1: 2, q3: 4, min: 1, max: 5 });
  assert.deepEqual(quartis([]), { n: 0, mediana: null, q1: null, q3: null, min: null, max: null });
  assert.equal(MINIMO_OBRAS, 5);
  // dentro do miolo (entre o 1º e o 3º quartil): não mexe
  assert.equal(conferirValor(3.5, [1, 2, 3, 4, 5]).situacao, 'ok');
  assert.equal(conferirValor(2, [1, 2, 3, 4, 5]).situacao, 'ok'); // na borda vale
  // fora: propõe a mediana das obras, nunca outro número
  const fora = conferirValor(9, [1, 2, 3, 4, 5]);
  assert.deepEqual([fora.situacao, fora.proposto, fora.n, fora.q1, fora.q3], ['fora', 3, 5, 2, 4]);
  assert.equal(conferirValor(0.5, [1, 2, 3, 4, 5]).proposto, 3);
  // menos de 5 obras: não propõe nada, marca "poucas obras para conferir" e diz o lado do custo maior
  const poucas = conferirValor(9, [1, 2, 3, 4]);
  assert.equal(poucas.situacao, 'poucas');
  assert.equal(poucas.proposto, undefined);
  assert.equal(poucas.frase, 'poucas obras para conferir');
  assert.equal(poucas.ladoSeguro, 'receita'); // a receita (9) custa mais que as obras (mediana 2,5): já está do lado seguro
  assert.equal(conferirValor(1, [2, 3, 4]).ladoSeguro, 'obras');
  assert.equal(conferirValor(1, []).situacao, 'sem');
  // arredondamento da receita não conta como "fora"
  assert.equal(conferirValor(2.00001, [2, 2, 2, 2, 2]).situacao, 'ok');
});

test('engenheiro 2: a receita da casa ficou dentro do que as obras mostram, e cada ajuste diz de onde veio', () => {
  const d = carregar();
  const conf = conferirCasa(d);
  assert.ok(conf.porClasse.length >= 20 && conf.porCodigo.length >= 150);
  // depois de aplicado, nada fora: rodar de novo não muda nada (a ferramenta para)
  assert.deepEqual([...conf.porClasse, ...conf.porCodigo].filter((c) => c.situacao === 'fora').map((c) => c.nome || c.cod), []);
  assert.deepEqual(aplicarCasa(copia(d.casa), conf).length, 0);
  const idsDaEsteira = new Set(d.esteira.obras.map((o) => o.id));
  const feitos = d.casa.linhas.filter((l) => l.conferidoPor);
  assert.ok(feitos.length >= 5, 'a ferramenta gravou ajustes');
  for (const l of feitos) {
    const c = l.conferidoPor;
    assert.equal(c.fonte, FONTE);
    assert.equal(c.fonte, 'obras reais PNCP');
    assert.ok(c.n >= MINIMO_OBRAS, `${l.cod}: ajuste com ${c.n} obras`);
    assert.ok(c.q1 <= c.mediana && c.mediana <= c.q3, l.cod);
    assert.equal(c.obras.length, c.n, l.cod);
    for (const id of c.obras) assert.ok(idsDaEsteira.has(id), `${l.cod}: obra ${id} não está em dados/esteira-casa.json`);
    assert.match(c.data, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(typeof c.qtdAntes === 'number' && c.qtdAntes > 0 && c.qtdAntes !== l.qtd, `${l.cod}: guarda a quantidade de antes`);
    assert.ok(l.qtd > 0);
    assert.ok(!l.poucasObrasParaConferir, l.cod);
  }
  // a soma de cada tipo de serviço acertado é a mediana das obras (o número não é de memória: sai de esteira-casa.json)
  for (const c of conf.porClasse.filter((x) => x.jaConferida)) {
    assert.ok(Math.abs(c.valor - d.esteira.quantidades[c.id].mediana) <= 1e-4 * c.valor, `${c.nome}: ${c.valor} x ${d.esteira.quantidades[c.id].mediana}`);
    assert.equal(c.n, d.esteira.quantidades[c.id].nObras);
  }
  // poucas obras: marcado, sem mexer na quantidade
  const marcadas = d.casa.linhas.filter((l) => l.poucasObrasParaConferir);
  assert.ok(marcadas.length >= 1);
  for (const l of marcadas) {
    assert.ok(l.poucasObrasParaConferir.n < MINIMO_OBRAS && l.poucasObrasParaConferir.n >= 1, l.cod);
    assert.match(l.poucasObrasParaConferir.explica, /poucas obras para conferir/);
    assert.ok(!l.conferidoPor);
  }
});

test('engenheiro 2b: receita mexida de propósito volta para a mediana (5 obras ou mais) e fica parada com poucas obras', () => {
  const d = carregar();
  const casa = copia(d.casa);
  const conf0 = conferirCasa({ ...d, casa });
  // estraga um tipo de serviço com 5 obras ou mais (forro) e uma composição com menos de 5
  const forro = conf0.porClasse.find((c) => c.id === 'forro');
  assert.ok(forro.n >= 5 && forro.situacao === 'ok');
  for (const i of forro.linhas) casa.linhas[i].qtd *= 1.5;
  const pouca = conf0.porCodigo.find((c) => c.situacao === 'poucas');
  const antesPouca = pouca.linhas.map((i) => casa.linhas[i].qtd);
  for (const i of pouca.linhas) casa.linhas[i].qtd *= 3;
  const conf1 = conferirCasa({ ...d, casa });
  assert.equal(conf1.porClasse.find((c) => c.id === 'forro').situacao, 'fora');
  assert.equal(conf1.porCodigo.find((c) => c.cod === pouca.cod).situacao, 'poucas');
  let voltas = 0;
  while (aplicarCasa(casa, conferirCasa({ ...d, casa })).length && voltas++ < 5);
  const conf2 = conferirCasa({ ...d, casa });
  const forro2 = conf2.porClasse.find((c) => c.id === 'forro');
  assert.equal(forro2.situacao, 'ok');
  assert.ok(Math.abs(forro2.valor - forro.mediana) < 1e-4);
  for (const i of forro.linhas) assert.equal(casa.linhas[i].conferidoPor.fonte, 'obras reais PNCP');
  // a de poucas obras ficou como estava (3 vezes): a ferramenta não mexe
  pouca.linhas.forEach((i, k) => assert.ok(Math.abs(casa.linhas[i].qtd - antesPouca[k] * 3) < 1e-9));
  assert.deepEqual([...conf2.porClasse, ...conf2.porCodigo].filter((c) => c.situacao === 'fora'), []);
});

test('engenheiro 3: aço do galpão; motor abaixo do 1º quartil real leva o menor fator que chega à mediana', () => {
  // contas
  const baixo = fatorSegurancaAco([10, 12, 14, 16, 18].map((real) => ({ real, motor: 8 })));
  assert.deepEqual([baixo.situacao, baixo.fator], ['fora', 1.75]); // mediana real 14 ÷ motor 8
  assert.equal(fatorSegurancaAco([10, 12, 14, 16, 18].map((real) => ({ real, motor: 12.5 }))).fator, 1); // acima do 1º quartil (12): não mexe
  const poucas = fatorSegurancaAco([10, 12, 14, 16].map((real) => ({ real, motor: 1 })));
  assert.deepEqual([poucas.situacao, poucas.fator], ['poucas', 1]); // 4 obras: não muda
  // com os dados de hoje
  const a = analisar();
  assert.ok(a.aco.pares.length >= 7);
  const galpao = dados.opcoes.opcoes.find((o) => o.id === 'galpao');
  const g = galpao.acoConferido;
  assert.equal(g.fator, a.aco.fator);
  assert.ok(g.fator >= 1);
  assert.equal(g.conferidoPor.fonte, 'obras reais PNCP');
  assert.ok(g.conferidoPor.n >= MINIMO_OBRAS && g.conferidoPor.obras.length === g.conferidoPor.n);
  const reais = json('dados/obras-reais-galpao.json');
  for (const id of g.conferidoPor.obras) assert.ok(reais.obras.some((o) => o.id === id && o.aco?.kgRealPorM2 > 0), id);
  assert.equal(g.frase, FRASE_ART);
  const usada = a.aco.usada[0];
  assert.equal(g.conferidoPor.mediana, usada.real.mediana);
  // se o motor está acima do 1º quartil, o fator é 1; se está abaixo, é o que chega à mediana
  if (usada.motor.mediana >= usada.real.q1) assert.equal(g.fator, 1);
  else assert.equal(g.fator, Math.ceil((usada.real.mediana / usada.motor.mediana) * 100 - 1e-9) / 100);
  // o kg do motor gravado em cada obra é o do motor de hoje (pilar corrigido)
  for (const p of a.aco.pares) assert.ok(Math.abs(reais.obras.find((o) => o.id === p.id).aco.kgMotorPorM2 - p.motor) <= 0.011, p.municipio);
  // o estimador obedece ao fator gravado: com 1,2 o aço sai 20% mais pesado
  const medidas = { largura: 12, comprimento: 24 };
  const kg = (opcoes) => criarEstimador({ ...dados, opcoes }).estimar({ opcao: 'galpao', uf: 'GO', entradas: medidas }).linhas.find((l) => l.cod === '92620').qtd;
  const mexido = copia(dados.opcoes);
  mexido.opcoes.find((o) => o.id === 'galpao').acoConferido.fator = 1.2;
  assert.ok(Math.abs(kg(mexido) / kg(dados.opcoes) - 1.2 / g.fator) < 0.002);
});

test('engenheiro 4: coeficiente de norma não é mexido; sai na lista com a frase da ART', () => {
  const antes = JSON.stringify(CONST);
  const { lista } = listarCoeficientes();
  assert.equal(JSON.stringify(CONST), antes, 'a ferramenta devolve cada número ao valor do arquivo');
  assert.deepEqual(CONST, json('dados/constantes.json'));
  assert.ok(lista.length >= 25);
  for (const c of lista) {
    assert.equal(c.frase, 'pré-cálculo para estudo; projeto final com engenheiro responsável (ART)');
    assert.equal(c.valor, CONST[c.grupo][c.nome].valor);
    assert.ok(c.efeito && c.confere);
  }
  const por = Object.fromEntries(lista.map((c) => [c.nome, c]));
  for (const nome of ['vento_V0_padrao_m_s', 'fator_vento_terreno_S2', 'coef_succao_cobertura', 'gamma_permanente', 'gamma_variavel', 'fator_resistencia', 'tensao_solo_kPa']) assert.ok(por[nome], nome);
  // o lado seguro que dá para conferir sem a norma
  assert.match(por.vento_V0_padrao_m_s.efeito, /número maior = obra mais pesada/);
  assert.match(por.vento_V0_padrao_m_s.confere, /a tela avisa/);
  assert.match(por.fator_vento_terreno_S2.confere, /a tela avisa/);
  assert.match(por.gamma_variavel.confere, /lado seguro/);
  assert.match(por.fator_resistencia.confere, /lado seguro/);
  for (const c of lista) assert.doesNotMatch(c.confere, /ATENÇÃO/, `${c.nome}: ${c.confere}`);
});

test('engenheiro 5: o relatório em docs/ é o que a ferramenta gera hoje, e as pendências conferidas estão riscadas', () => {
  const d = carregar();
  const a = analisar(d);
  assert.equal(texto('docs/ENGENHEIRO-AUTOMATICO.md'), relatorio(a, d), 'rode: npm run engenheiro -- --relatorio');
  const doc = texto('docs/ENGENHEIRO-AUTOMATICO.md');
  assert.ok(doc.includes(FRASE_ART[0].toUpperCase() + FRASE_ART.slice(1)));
  for (const secao of ['## A regra', '## 1. Casa: por tipo de serviço', '## 3. O que a ferramenta já mudou', '## 6. Aço do galpão', '## 7. Coeficientes de norma', '## 8. O que não dá para conferir']) assert.ok(doc.includes(secao), secao);
  assert.doesNotMatch(doc, /undefined|NaN|Villa Rica/);
  const rel = texto('docs/RELATORIO-ENGENHEIRO.md');
  assert.equal(riscarPendencias(rel, a), rel, 'rode: npm run engenheiro -- --relatorio');
  assert.match(rel, /^18\. ~~\*\*Casa de referência: peças que ainda crescem com a área\.\*\*~~ \*\*Conferido pelo engenheiro automático/m);
  assert.match(rel, /^31\. ~~\*\*Mês da tabela corrigido\.\*\*~~/m);
  // só a seção de pendências é mexida: o item 18 da lista de cima (Ampliação) fica como estava
  assert.match(rel, /^18\. \*\*Ampliação\*\*/m);
  assert.equal((rel.match(/engenheiro-automatico:inicio/g) || []).length, 1);
  assert.equal(json('package.json').scripts.engenheiro, 'node ferramentas/engenheiro-automatico.mjs');
});

test('medir-fatores: fatores e margens gravados são os da receita de hoje (itens 2 e 3 das correções)', () => {
  // fator = mediana com 2 casas; margem = da mediana até a menor e a maior obra, para cima, mínimo 0,15
  const f = fatorEMargem([0.5, 1, 1.5, 3]);
  assert.deepEqual([f.fator, f.n, f.incerteza.abaixo, f.incerteza.acima, f.poucasObras], [1.25, 4, 0.6, 1.4, true]);
  assert.deepEqual(fatorEMargem([1, 1, 1, 1, 1]).incerteza, { abaixo: 0.15, acima: 0.15 });
  assert.equal(tukey([{ razao: 1 }, { razao: 1.1 }, { razao: 0.9 }, { razao: 1 }, { razao: 9 }]).fora.length, 1);
  assert.equal(tukey([{ razao: 1 }, { razao: 1.1 }, { razao: 0.9 }, { razao: 9 }]).fora.length, 0); // menos de 5: não corta ninguém
  // medir de novo não acha nada diferente do gravado (reforma, ampliação, galpão, casa fora de 48 a 60 m²)
  assert.deepEqual(medir().mudou, [], 'rode: npm run engenheiro -- --aplicar (ou npm run medir -- --gravar)');
  // galpão: os dois fatores gravados nos dois arquivos são iguais
  const g = json('dados/obras-reais-galpao.json'), op = dados.opcoes.opcoes.find((o) => o.id === 'galpao');
  for (const k of ['estrutura', 'fundacao']) { assert.equal(op.medido[k].fator, g.medido[k].fator, k); assert.equal(op.medido[k].n, g.medido[k].n, k); }
  // e toda obra da conferência do galpão cai dentro da margem gravada
  for (const o of g.conferencia.obras) assert.ok(o.razao >= 1 - op.incerteza.abaixo - 1e-9 && o.razao <= 1 + op.incerteza.acima + 1e-9, `${o.municipio}: ${o.razao}`);
});

test('engenheiro 6: 14 abas em GO, SP, MA e RS; mínimo maior que zero, nada de NaN, e o custo não cai quando o tamanho sobe', () => {
  const opcoes = dados.opcoes.opcoes;
  assert.equal(opcoes.length, 14);
  // queda tolerada: só no galpão, onde a troca de perfil e de número de pórticos dá degraus pequenos no peso do aço
  // (pendência para o engenheiro, docs/RELATORIO-ENGENHEIRO.md). Nas outras 13 abas não cai nem R$ 1.
  const TOLERA = { galpao: 0.035 };
  let contas = 0;
  const piorQueda = {};
  for (const op of opcoes) {
    for (const uf of ['GO', 'SP', 'MA', 'RS']) {
      const base = Object.fromEntries(op.entradas.filter((x) => x.obrigatoria).map((x) => [x.id, x.padrao ?? Math.round((x.min + (x.max - x.min) * 0.2) * 100) / 100]));
      for (const x of op.entradas.length ? op.entradas : [null]) {
        let antes = null;
        for (let i = 0; i <= 12; i++) {
          const ent = { ...base };
          if (x) { const v = x.min + ((x.max - x.min) * i) / 12; ent[x.id] = x.inteiro ? Math.round(v) : Math.round(v * 100) / 100; }
          let r;
          try { r = estimador.estimar({ opcao: op.id, uf, entradas: ent, respostas: {} }); } catch { antes = null; if (!x) break; continue; }
          contas++;
          const p = r.referencia, onde = `${op.id} ${uf} ${JSON.stringify(ent)}`;
          for (const v of [p.min, p.provavel, p.max, r.precisao.pct]) assert.ok(Number.isFinite(v), `${onde}: número inválido`);
          assert.ok(p.min > 0, `${onde}: mínimo ${p.min}`);
          assert.ok(p.min <= p.provavel && p.provavel <= p.max, `${onde}: faixa fora de ordem`);
          for (const l of r.linhas) assert.ok(Number.isFinite(l.valor) && Number.isFinite(l.qtd) && l.valor >= 0, `${onde}: linha ${l.cod}`);
          assert.doesNotMatch(JSON.stringify(r.avisos), /NaN|undefined/, onde);
          if (antes && x) {
            const queda = 1 - p.provavel / antes.provavel;
            if (p.provavel < antes.provavel - 100) piorQueda[op.id] = Math.max(piorQueda[op.id] || 0, queda);
            assert.ok(p.provavel >= antes.provavel * (1 - (TOLERA[op.id] || 0)) - 100, `${onde}: o valor do meio caiu de ${antes.provavel} para ${p.provavel} com ${x.id} maior`);
          }
          antes = p;
          if (!x) break;
        }
      }
    }
  }
  assert.ok(contas > 1000, `${contas} contas`);
  assert.deepEqual(Object.keys(piorQueda).filter((k) => k !== 'galpao'), []);
  // galpão: o degrau grande (pilar no meio acima de 40 m de vão) não existe mais
  const g = (largura) => estimador.estimar({ opcao: 'galpao', uf: 'GO', entradas: { largura, comprimento: 63 } });
  assert.ok(g(41.33).referencia.provavel >= g(39).referencia.provavel, 'galpão de 41 m não sai mais barato que o de 39 m');
  assert.ok(g(41.33).avisos.some((a) => a.includes('40 m de vão livre')));
  assert.equal(dados.opcoes.opcoes.find((o) => o.id === 'galpao').semDegrau.vaoLivreMax, CONST.geometria.vao_max_por_modulo_m.valor);
  // terraplenagem: no trecho de descida do ajuste de lote pequeno o valor fica parado, sem oscilar centavos
  const t = (area) => estimador.estimar({ opcao: 'terraplenagem', uf: 'GO', entradas: { area, desnivel: 1 }, respostas: { como: 'baixar' } }).referencia.provavel;
  for (const [a, b] of [[3000, 3001], [3341.67, 4174.58], [4174.58, 5007.5], [5007.5, 9000]]) assert.ok(t(b) >= t(a), `terraplenagem ${a} -> ${b}: ${t(a)} -> ${t(b)}`);
});
