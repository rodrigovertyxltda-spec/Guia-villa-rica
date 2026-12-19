// Mede de novo, com a receita de HOJE, os fatores e as margens que saem das obras reais:
//  - reforma e ampliação: razão de cada obra (real ÷ conta do motor), conferência por tipo e o bloco "medido"
//    (fator de prédio coletivo e a margem dele) em dados/opcoes.json;
//  - galpão: fatores medidos da estrutura e da fundação, a conferência e a margem;
//  - casa fora de 48 a 60 m²: os números de "faixaMedida", que repetem a conferência das casas.
// Nenhum número novo: tudo é conta sobre o que já está gravado em dados/obras-reais-*.json.
// Uso: node ferramentas/medir-fatores.mjs [--gravar]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { criarEstimador } from '../src/estimar.js';
import { calcularCobertura } from '../src/motor.js';

const raiz = new URL('../dados/', import.meta.url);
const ler = (nome) => JSON.parse(readFileSync(new URL(nome, raiz), 'utf8'));
const gravar = (nome, obj, recuo, fim) => writeFileSync(new URL(nome, raiz), JSON.stringify(obj, null, recuo) + fim);
const mil = (x) => Math.round(x * 1000) / 1000;
const cima2 = (x) => Math.ceil(x * 100 - 1e-9) / 100;
const br = (x, n = 2) => String(Math.round(x * 10 ** n) / 10 ** n).replace('.', ',');
const quantil = (o, p) => { const i = (o.length - 1) * p, a = Math.floor(i), b = Math.ceil(i); return o[a] + (o[b] - o[a]) * (i - a); };
const mediana = (l) => quantil([...l].sort((a, b) => a - b), 0.5);
export const MARGEM_MINIMA = 0.15; // a mesma de antes (dados/opcoes.json, medido.*.como)
export const MINIMO_OBRAS = 5;

// fator = mediana com 2 casas; margem = distância da mediana até a menor e a maior obra, arredondada para cima, mínimo de 0,15.
// Com menos de 5 obras a regra da margem é a MESMA (cobre todas as obras vistas); o que muda é o aviso de "poucas obras"
// na tela e o teto do termômetro (dados/opcoes.json, termometro.poucasObras).
export function fatorEMargem(razoes) {
  const o = [...razoes].sort((a, b) => a - b);
  const fator = Math.round(mediana(o) * 100) / 100;
  return { fator, n: o.length, razoes: o,
    incerteza: { abaixo: Math.max(MARGEM_MINIMA, cima2(1 - o[0] / fator)), acima: Math.max(MARGEM_MINIMA, cima2(o[o.length - 1] / fator - 1)) },
    poucasObras: o.length < MINIMO_OBRAS };
}

// obra fora pela faixa de Tukey (só com 5 obras ou mais): a mesma regra da esteira
export function tukey(lista) {
  if (lista.length < MINIMO_OBRAS) return { fora: [], dentro: lista };
  const o = lista.map((x) => x.razao).sort((a, b) => a - b);
  const q1 = quantil(o, 0.25), q3 = quantil(o, 0.75), d = 1.5 * (q3 - q1);
  const motivo = (r) => (r > q3 + d ? `razão ${br(r)} acima de ${br(q3 + d)} (Q3 + 1,5×IQR)` : r < q1 - d ? `razão ${br(r)} abaixo de ${br(q1 - d)} (Q1 − 1,5×IQR)` : null);
  return { fora: lista.filter((x) => motivo(x.razao)).map((x) => ({ ...x, motivo: motivo(x.razao) })), dentro: lista.filter((x) => !motivo(x.razao)), aplicada: true };
}

const COMO = 'razão = valor real × fator do IBGE ÷ (custo direto do motor de hoje × (1 + BDI da obra)), com as respostas gravadas em cada obra (ferramentas/medir-fatores.mjs). fator = mediana com 2 casas; margem = distância da mediana até a menor e a maior obra, arredondada para cima, mínimo de 0,15. Com menos de 5 obras a margem é a mesma conta (cobre todas as obras vistas); a tela avisa que são poucas e o termômetro não passa de 89%.';

function medirReformaOuAmpliacao(nome, est, opcoes) {
  const b = ler(`obras-reais-${nome}.json`);
  const op = opcoes.opcoes.find((o) => o.id === nome);
  const mudou = [];
  const direto = (o) => est.estimar({ opcao: nome, uf: o.uf, entradas: { area: o.medida.valor }, respostas: o.respostasMotor }).linhas.reduce((a, l) => a + l.valor, 0) / 100;
  for (const o of b.obras) {
    if (o.razao == null) continue;
    const r = mil(((o.valorDoServico || o.valorEstimado) * o.fatorIbge) / (direto(o) * (1 + o.bdiPct / 100)));
    if (r !== o.razao) { mudou.push(`${nome} ${o.tipo} ${o.municipio}: razão ${o.razao} -> ${r}`); o.razao = r; }
    // motivo automático (faixa de Tukey) é medido de novo; motivo escrito à mão fica
    if (/^razão /.test(o.foraDaConferencia || '')) delete o.foraDaConferencia;
  }
  const tipos = [...new Set(b.obras.filter((o) => o.razao != null).map((o) => o.tipo))];
  const conferencia = {};
  let naConta = 0, foraTukey = 0;
  for (const tipo of tipos) {
    const lista = b.obras.filter((o) => o.tipo === tipo && o.razao != null && !o.foraDaConferencia);
    const t = tukey(lista);
    for (const x of t.fora) b.obras.find((o) => o === lista.find((l) => l.id === x.id && l.razao === x.razao)).foraDaConferencia = x.motivo;
    const rz = t.dentro.map((o) => o.razao).sort((a, b2) => a - b2);
    conferencia[tipo] = { n: rz.length, ...(t.aplicada ? { nFora: t.fora.length } : {}), mediana: Math.round(mediana(rz) * 10000) / 10000,
      ...(t.aplicada ? { q1: Math.round(quantil(rz, 0.25) * 10000) / 10000, q3: Math.round(quantil(rz, 0.75) * 10000) / 10000 } : {}), min: rz[0], max: rz[rz.length - 1],
      fora: Object.fromEntries(t.fora.map((x) => [`${x.municipio} ${x.uf} ${x.medida.valor} m²`, x.motivo])) };
    naConta += rz.length; foraTukey += t.fora.length;
    const m = op.medido[tipo];
    if (m) {
      const f = fatorEMargem(rz);
      if (m.fator !== f.fator || m.incerteza.abaixo !== f.incerteza.abaixo || m.incerteza.acima !== f.incerteza.acima) mudou.push(`${nome} ${tipo}: fator ${m.fator} (-${m.incerteza.abaixo} +${m.incerteza.acima}) -> ${f.fator} (-${f.incerteza.abaixo} +${f.incerteza.acima})`);
      m.fator = f.fator; m.n = f.n; m.incerteza = f.incerteza; m.razoes = f.razoes; m.como = COMO;
      m.explica = m.explica.replace(/ em \d+ /, ` em ${f.n} `).replace(/\(mediana [^)]*\)/, `(mediana ${br(f.fator)}; de ${br(rz[0], 3)} a ${br(rz[rz.length - 1], 3)}; levadas a 11/2026 pelo IBGE)`)
        .replace(/ Poucas obras \(menos de 5\):.*$/, '') + (f.poucasObras ? ' Poucas obras (menos de 5): confira com quem vai fazer.' : '');
      if (f.poucasObras) m.poucasObras = true; else delete m.poucasObras;
    }
  }
  for (const o of b.obras) if (o.razao != null) o.razaoComFatorColetivo = mil(o.razao / (op.medido[o.tipo]?.fator ?? 1));
  b.conferencia = conferencia;
  Object.assign(b.contagem, { comRazao: b.obras.filter((o) => o.razao != null).length, naConta, foraPelaFaixaDeTukey: foraTukey });
  b.razoesMedidasEm = { data: '2026-12-19', como: 'todas as razões foram recalculadas com a receita de hoje por ferramentas/medir-fatores.mjs (valor real × fator do IBGE ÷ (custo direto do motor × (1 + BDI da obra)))' };
  const col = op.perguntas.find((p) => p.id === 'uso').opcoes.find((x) => x.id === 'coletivo');
  col.aviso = col.aviso.replace('por isso a faixa fica bem mais larga', 'por isso o termômetro não passa de 89% e vale conferir com quem vai fazer');
  return { arquivo: `obras-reais-${nome}.json`, b, mudou };
}

function medirGalpao(est, opcoes, sinapi) {
  const b = ler('obras-reais-galpao.json');
  const op = opcoes.opcoes.find((o) => o.id === 'galpao');
  const mudou = [];
  const kgTesoura = sinapi.acoKgPorTesoura['92620'];
  const seg = Math.max(1, op.acoConferido?.fator ?? 1);
  const rodar = (o) => { const m = o.medida; return est.estimar({ opcao: 'galpao', uf: o.uf, entradas: { largura: m.largura_m, comprimento: m.comprimento_m, ...(m.alturaPilar_m ? { alturaPilar: m.alturaPilar_m } : {}) }, respostas: o.respostasMotor }); };
  const soma = (r, cods) => r.linhas.filter((l) => cods.includes(l.cod)).reduce((a, l) => a + l.valor, 0) / 100;
  const FUND = ['96556', '104918', '96521'];
  const naConta = b.obras.filter((o) => o.valorDoServicoPartes && !o.fora);
  const E = [], F = [], precoKg = [];
  for (const o of naConta) {
    const r = rodar(o), k = 1 + o.bdiPct / 100, p = o.valorDoServicoPartes;
    // conta do motor SEM os fatores medidos (são eles que estão sendo medidos)
    const estr = (soma(r, ['92620']) / op.medido.estrutura.fator) * k, fund = (soma(r, FUND) / op.medido.fundacao.fator) * k;
    if (p.estrutura) E.push((p.estrutura * o.fatorIbge) / estr);
    if (p.fundacao) F.push((p.fundacao * o.fatorIbge) / fund);
    // peso do aço do motor de hoje (sem o fator de segurança do engenheiro automático), gravado para a conferência do kg
    const kg = Math.round((r.linhas.find((l) => l.cod === '92620').qtd * kgTesoura) / seg), area = o.medida.largura_m * o.medida.comprimento_m;
    if (o.aco) {
      if (o.aco.kgMotor !== kg) mudou.push(`galpão ${o.municipio}: kg do motor ${o.aco.kgMotor} -> ${kg}`);
      const m = o.medida;
      let c = null;
      for (const sistema of op.sistemas || ['portico', 'trelica']) {
        try { const x = calcularCobertura({ largura: m.largura_m, comprimento: m.comprimento_m, alturaPilar: m.alturaPilar_m ?? 5, telha: o.respostasMotor.telha, sistema }); if (!c || x.totais.kg_aco_estrutura < c.totais.kg_aco_estrutura) c = x; } catch { /* não fecha */ }
      }
      const grupos = {};
      for (const pc of c.pecas) grupos[pc.grupo] = (grupos[pc.grupo] || 0) + pc.kg;
      Object.assign(o.aco, { kgMotor: kg, kgMotorPorM2: Math.round((kg / area) * 100) / 100, sistemaMotor: c.sistema.tipo,
        kgMotorPorGrupo: Object.fromEntries(Object.entries(grupos).map(([g, v]) => [g, Math.round(v)])), razaoKg: o.aco.kgReal ? mil(o.aco.kgReal / kg) : null });
      if (o.aco.razaoKg && p.estrutura) precoKg.push((p.estrutura * o.fatorIbge) / estr / o.aco.razaoKg);
    }
  }
  const novo = { estrutura: Math.round(mediana(E) * 100) / 100, fundacao: Math.round(mediana(F) * 100) / 100 };
  for (const [k, lista] of [['estrutura', E], ['fundacao', F]]) {
    if (op.medido[k].fator !== novo[k]) mudou.push(`galpão ${k}: fator ${op.medido[k].fator} -> ${novo[k]}`);
    Object.assign(b.medido[k], { fator: novo[k], n: lista.length, min: mil(Math.min(...lista)), max: mil(Math.max(...lista)) });
    Object.assign(op.medido[k], { fator: novo[k], n: lista.length });
  }
  const txt = op.medido.estrutura.explica.replace(/mediana [\d.,]+ em \d+ obras/, `mediana ${br(mediana(precoKg))} em ${precoKg.length} obras`);
  op.medido.estrutura.explica = txt; b.medido.estrutura.explica = txt;
  for (const k of ['estrutura', 'fundacao']) op.medido[k].como = 'mediana de (parte real × fator do IBGE ÷ parte do motor de hoje com o BDI da obra), medida por ferramentas/medir-fatores.mjs em dados/obras-reais-galpao.json';
  // conferência do total, já com os fatores novos (precisa de um estimador com eles)
  const est2 = criarEstimador({ ...est.dadosUsados, opcoes });
  const conf = naConta.map((o) => { const r = est2.estimar({ opcao: 'galpao', uf: o.uf, entradas: { largura: o.medida.largura_m, comprimento: o.medida.comprimento_m, ...(o.medida.alturaPilar_m ? { alturaPilar: o.medida.alturaPilar_m } : {}) }, respostas: o.respostasMotor });
    return { municipio: o.municipio, razao: mil((o.valorDoServico * o.fatorIbge) / ((r.linhas.reduce((a, l) => a + l.valor, 0) / 100) * (1 + o.bdiPct / 100))) }; });
  const rz = conf.map((c) => c.razao).sort((a, b2) => a - b2);
  b.conferencia = { ...b.conferencia, obras: conf, n: rz.length, mediana: Math.round(mediana(rz) * 10000) / 10000, q1: Math.round(quantil(rz, 0.25) * 10000) / 10000, q3: Math.round(quantil(rz, 0.75) * 10000) / 10000, min: rz[0], max: rz[rz.length - 1] };
  const inc = { abaixo: cima2(1 - rz[0]), acima: cima2(rz[rz.length - 1] - 1) };
  if (op.incerteza.abaixo !== inc.abaixo || op.incerteza.acima !== inc.acima) mudou.push(`galpão: margem -${op.incerteza.abaixo} +${op.incerteza.acima} -> -${inc.abaixo} +${inc.acima}`);
  Object.assign(op.incerteza, inc);
  op.incerteza.explica = op.incerteza.explica.replace(/Conferido em \d+ licitações/, `Conferido em ${rz.length} licitações`)
    .replace(/o real ficou entre [\d,]+ e [\d,]+ vezes a conta do motor \(mediana [\d,]+\)/, `o real ficou entre ${br(rz[0])} e ${br(rz[rz.length - 1])} vezes a conta do motor (mediana ${br(mediana(rz))})`);
  return { arquivo: 'obras-reais-galpao.json', b, mudou };
}

// casa fora de 48 a 60 m²: os quatro números repetem a conferência das casas (medida contra o valor da tela)
function medirFaixaDaCasa(opcoes) {
  const conf = ler('obras-reais-casas.json').conferencia;
  const fm = opcoes.opcoes.find((o) => o.id === 'casa').faixaMedida;
  const gui = conf.obras.find((o) => o.municipio === 'Guiratinga');
  const acimaMenor = cima2((gui.razaoTela ?? gui.razao) / conf.medianaRazao - 1);
  const antes = JSON.stringify([fm.menor.abaixo, fm.menor.acima, fm.maior.abaixo, fm.maior.acima]);
  Object.assign(fm.menor, { abaixo: conf.abaixo, acima: acimaMenor,
    explica: `Guiratinga (MT), casa real de 42,71 m², ficou ${br(acimaMenor * 100, 0)}% acima da mediana das casas de 53,86 m² (razão ${br(gui.razaoTela ?? gui.razao, 3)} contra ${br(conf.medianaRazao, 3)}, as duas contra o valor que a tela mostra): casa pequena custa mais por m². É uma obra só. Para baixo, repete a margem medida nas casas de 53,86 m² (${br(conf.abaixo * 100, 1)}%).` });
  Object.assign(fm.maior, { abaixo: conf.abaixo, acima: conf.acima,
    explica: `não temos obra real medida acima de 53,86 m². Como regra de cautela (não medida), a margem das casas de 53,86 m² (${br(conf.abaixo * 100, 1)}% para baixo e ${br(conf.acima * 100, 1)}% para cima) entra mais uma vez. Confira com o engenheiro.` });
  fm.como = 'menor.acima = razão de Guiratinga ÷ mediana da conferência − 1, arredondado para cima (as duas razões contra o valor que a tela mostra: campo razaoTela); os outros três números repetem a margem da conferência (dados/obras-reais-casas.json, conferencia.abaixo e conferencia.acima). Regravado por ferramentas/medir-fatores.mjs.';
  const depois = JSON.stringify([fm.menor.abaixo, fm.menor.acima, fm.maior.abaixo, fm.maior.acima]);
  // faixa de mercado da casa: preço fechado ÷ valor que a TELA mostra, obra por obra
  const casas = ler('obras-reais-casas.json');
  const merc = opcoes.mercados['licitacoes-casas'];
  const porId = Object.fromEntries(conf.obras.map((o) => [o.id, o]));
  merc.casos = casas.mercado.obras.filter((x) => porId[x.id] && !porId[x.id].fora && porId[x.id].razaoTela != null).map((x) => {
    const o = casas.obras.find((y) => y.id === x.id);
    return { pncp: o.pncp, municipio: x.municipio, uf: x.uf, homologadoSobreEstimado: x.razao, estimadoSobreMotor: porId[x.id].razaoTela, razao: mil(x.razao * porId[x.id].razaoTela) };
  });
  const rs = merc.casos.map((c) => c.razao);
  merc.fatores = { min: Math.min(...rs), mediana: mil(mediana(rs)), max: Math.max(...rs), n: rs.length };
  merc.regra = 'preço fechado ÷ valor que este motor mostra na tela, obra por obra = (homologado ÷ estimado pela prefeitura, em mercado.obras) × (estimado levado a 11/2026 ÷ valor da tela, em conferencia.obras, campo razaoTela). Só obras que estão nas duas listas e dentro da conferência.';
  return antes === depois ? [] : [`casa fora de 48 a 60 m²: margens ${antes} -> ${depois}`];
}

export function medir() {
  const dados = { opcoes: ler('opcoes.json'), avulsos: ler('servicos-avulsos.json'), sinapi: ler('sinapi-2026-11.json'), casa: ler('casa-referencia.json'),
    obras: ler('obras-reais-casas.json'), reais: ler('precos-reais.json'), cobertura: calcularCobertura };
  const est = criarEstimador(dados);
  est.dadosUsados = dados;
  const saidas = [medirReformaOuAmpliacao('reforma', est, dados.opcoes), medirReformaOuAmpliacao('ampliacao', est, dados.opcoes), medirGalpao(est, dados.opcoes, dados.sinapi)];
  const mudou = [...saidas.flatMap((s) => s.mudou), ...medirFaixaDaCasa(dados.opcoes)];
  return { opcoes: dados.opcoes, saidas, mudou };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = medir();
  for (const m of r.mudou) console.log('  ' + m);
  console.log(r.mudou.length ? `${r.mudou.length} número(s) diferente(s) do gravado.` : 'Tudo igual ao gravado.');
  if (process.argv.includes('--gravar')) {
    for (const s of r.saidas) gravar(s.arquivo, s.b, 1, '\n');
    gravar('opcoes.json', r.opcoes, 2, '\n');
    console.log('Gravado em dados/.');
  } else if (r.mudou.length) console.log('Para gravar: node ferramentas/medir-fatores.mjs --gravar');
}
