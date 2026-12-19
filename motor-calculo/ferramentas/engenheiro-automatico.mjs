// ENGENHEIRO AUTOMÁTICO
// Confere as quantidades das receitas do motor contra as obras reais que estão no repositório
// e, quando a receita está fora do que as obras mostram, propõe (ou grava) a mediana das obras.
// Não usa internet e não usa número de memória: só os arquivos de dados/.
//
// Uso:  node ferramentas/engenheiro-automatico.mjs            (só confere e mostra)
//       node ferramentas/engenheiro-automatico.mjs --aplicar  (grava os ajustes, o relatório e mede as margens de novo)
//       node ferramentas/engenheiro-automatico.mjs --relatorio (só regrava docs/ENGENHEIRO-AUTOMATICO.md)
//
// Regras (as mesmas para todo serviço):
//  1. Junta, nas obras reais, a quantidade do mesmo serviço por unidade (por m² de casa, por metro de muro...).
//  2. Com 5 obras ou mais: se a receita está fora do miolo das obras (entre o 1º e o 3º quartil), propõe a mediana.
//  3. Com menos de 5 obras: não muda nada; marca "poucas obras para conferir".
//  4. Coeficiente de norma (vento, majoração...) não está no repositório: a ferramenta não inventa; só lista.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { criarEstimador } from '../src/estimar.js';
import { calcularCobertura } from '../src/motor.js';
import { CONST } from '../src/secoes.js';

export const MINIMO_OBRAS = 5;
export const FRASE_ART = 'pré-cálculo para estudo; projeto final com engenheiro responsável (ART)';
export const FONTE = 'obras reais PNCP';
const DATA = '2026-12-19';
const raiz = new URL('../', import.meta.url);
const caminho = (nome) => new URL(nome, raiz);
const lerTexto = (nome) => readFileSync(caminho(nome), 'utf8');
const ler = (nome) => JSON.parse(lerTexto(nome));
const arred = (x, n = 6) => Math.round(x * 10 ** n) / 10 ** n;
const br = (x, n = 3) => (x == null ? '—' : String(arred(x, n)).replace('.', ','));

// ---------- contas (sem arquivo: usadas também pelo teste) ----------

// mediana e quartis por interpolação em linha reta (a mesma conta da esteira, ingestao/analise.py)
export function quartis(valores) {
  const o = valores.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!o.length) return { n: 0, mediana: null, q1: null, q3: null, min: null, max: null };
  const q = (p) => { const i = (o.length - 1) * p, a = Math.floor(i), b = Math.ceil(i); return o[a] + (o[b] - o[a]) * (i - a); };
  return { n: o.length, mediana: arred(q(0.5)), q1: arred(q(0.25)), q3: arred(q(0.75)), min: o[0], max: o[o.length - 1] };
}

// Confere um valor da receita contra os valores das obras reais.
//  situacao: 'ok' (dentro do miolo), 'fora' (propõe a mediana), 'poucas' (menos de 5 obras: não muda), 'sem' (nenhuma obra)
export function conferirValor(valor, valoresReais, minimo = MINIMO_OBRAS) {
  const q = quartis(valoresReais);
  if (q.n === 0) return { situacao: 'sem', valor, ...q };
  if (q.n < minimo) {
    // poucas obras: não muda. Diz de que lado fica o custo maior, para a pessoa saber qual é o lado seguro.
    return { situacao: 'poucas', valor, ...q, ladoSeguro: valor >= q.mediana ? 'receita' : 'obras', frase: 'poucas obras para conferir' };
  }
  const folga = 1e-4 * Math.max(Math.abs(q.q1), Math.abs(q.q3), 1e-9); // arredondamento da receita não conta como "fora"
  if (valor < q.q1 - folga || valor > q.q3 + folga) return { situacao: 'fora', valor, proposto: q.mediana, ...q };
  return { situacao: 'ok', valor, ...q };
}

// Aço do galpão: se o motor dá menos kg/m² que o 1º quartil das obras reais da mesma faixa de vão,
// o fator de segurança é o MENOR que leva o motor até a mediana real. Senão, fator 1 (não mexe).
export function fatorSegurancaAco(pares, minimo = MINIMO_OBRAS) {
  const real = quartis(pares.map((p) => p.real));
  const motor = quartis(pares.map((p) => p.motor));
  if (real.n < minimo) return { situacao: 'poucas', fator: 1, real, motor, frase: 'poucas obras para conferir' };
  if (motor.mediana < real.q1) return { situacao: 'fora', fator: Math.ceil((real.mediana / motor.mediana) * 100 - 1e-9) / 100, real, motor };
  return { situacao: 'ok', fator: 1, real, motor };
}

// ---------- tipos de serviço (dados/classes-quantidade.json, a mesma lista da esteira) ----------

export function classificador(classes) {
  const lista = classes.classes.map((c) => ({ ...c, re: new RegExp(c.tem), nao: c.naoTem ? new RegExp(c.naoTem) : null }));
  const unidade = (un) => String(un || '').toUpperCase().replace('²', '2').replace('³', '3').replace(/\./g, '').trim();
  return (desc, un) => {
    const d = String(desc || '').toUpperCase(), u = unidade(un);
    for (const c of lista) if (u === c.un && c.re.test(d) && !(c.nao && c.nao.test(d))) return c.id;
    return null;
  };
}

// ---------- 1. casa: receita (dados/casa-referencia.json) contra as licitações lidas pela esteira ----------

export function conferirCasa({ casa, esteira, classes, sinapi }) {
  const classe = classificador(classes);
  const area = casa.fonte.areaConstruidaM2;
  const porM2 = (l) => (l.regra === 'm2' ? l.qtd : l.qtd / area); // "por casa" e "por banheiro" (a casa de referência tem 1)
  const nomeClasse = Object.fromEntries(classes.classes.map((c) => [c.id, c.nome]));
  const linhas = casa.linhas.map((l, i) => ({ i, cod: l.cod, desc: (sinapi.composicoes[l.cod] || {}).desc || l.desc, un: l.un, porM2: porM2(l) }));
  for (const l of linhas) l.classe = classe(l.desc, l.un);

  // (a) por tipo de serviço
  const porClasse = [];
  const classesMexidas = new Set();
  for (const c of classes.classes) {
    const meus = linhas.filter((l) => l.classe === c.id);
    if (!meus.length) continue;
    const real = esteira.quantidades?.[c.id];
    const total = arred(meus.reduce((a, l) => a + l.porM2, 0));
    const r = conferirValor(total, real ? Object.values(real.porObra) : []);
    const jaConferida = meus.some((l) => casa.linhas[l.i].conferidoPor?.nivel === 'tipo de serviço');
    if (r.situacao === 'fora' || jaConferida) classesMexidas.add(c.id);
    porClasse.push({ id: c.id, nome: nomeClasse[c.id], un: c.un, linhas: meus.map((l) => l.i), obras: real ? Object.keys(real.porObra) : [], jaConferida, ...r });
  }
  // (b) por código de composição (só o que não foi acertado pelo tipo de serviço)
  const porCodigo = [];
  const cods = [...new Set(linhas.map((l) => l.cod))];
  for (const cod of cods) {
    const meus = linhas.filter((l) => l.cod === cod);
    const real = esteira.servicos?.[cod];
    const total = arred(meus.reduce((a, l) => a + l.porM2, 0));
    const r = conferirValor(total, real ? Object.values(real.porObra || {}) : []);
    const naClasseMexida = meus.some((l) => classesMexidas.has(l.classe));
    const jaConferida = meus.some((l) => casa.linhas[l.i].conferidoPor?.nivel === 'composição');
    porCodigo.push({ cod, desc: meus[0].desc, un: meus[0].un, linhas: meus.map((l) => l.i), obras: real ? Object.keys(real.porObra || {}) : [], naClasseMexida, jaConferida, ...r,
      ...(naClasseMexida && r.situacao === 'fora' ? { situacao: 'pelo-tipo', proposto: undefined } : {}) });
  }
  return { area, porClasse, porCodigo };
}

// grava na receita (em memória) o que a conferência propôs; devolve a lista do que mudou
export function aplicarCasa(casa, conf) {
  const mudou = [];
  const ajustar = (item, nivel, nome) => {
    const f = item.proposto / item.valor;
    for (const i of item.linhas) {
      const l = casa.linhas[i];
      const antes = l.conferidoPor?.qtdAntes ?? l.qtd;
      l.qtd = arred(l.qtd * f);
      l.conferidoPor = { fonte: FONTE, nivel, ...(nivel === 'tipo de serviço' ? { tipo: nome } : {}), n: item.n, mediana: item.mediana, q1: item.q1, q3: item.q3,
        obras: item.obras, data: DATA, unidade: 'soma por m² de casa', qtdAntes: antes,
        explica: `A soma deste ${nivel} na receita era ${br(item.valor, 4)} por m² de casa; nas ${item.n} licitações o miolo vai de ${br(item.q1, 4)} a ${br(item.q3, 4)}. Passou para a mediana (${br(item.mediana, 4)}).` };
      delete l.poucasObrasParaConferir;
    }
    mudou.push({ nivel, nome, antes: item.valor, depois: item.proposto, n: item.n, q1: item.q1, q3: item.q3 });
  };
  for (const c of conf.porClasse) if (c.situacao === 'fora') ajustar(c, 'tipo de serviço', c.nome);
  for (const c of conf.porCodigo) {
    if (c.situacao === 'fora') ajustar(c, 'composição', `${c.cod} ${c.desc.slice(0, 60)}`);
    if (c.situacao === 'poucas') for (const i of c.linhas) {
      if (!casa.linhas[i].conferidoPor) casa.linhas[i].poucasObrasParaConferir = { n: c.n, mediana: c.mediana, ladoDoCustoMaior: c.ladoSeguro, data: DATA, explica: 'poucas obras para conferir: a quantidade da receita não foi mexida' };
    }
  }
  return mudou;
}

// ---------- 2. muro e calçada: quantidade por metro (ou m²) do motor contra cada obra ----------

const CATEGORIA_PARA_CLASSE = { aco: 'aco', concreto: 'concreto', forma: 'forma', alvBlocoConcreto: 'alvenaria', alvCeramica: 'alvenaria', escavacao: 'escavacao', reaterro: 'aterro',
  chapisco: 'chapisco', reboco: 'reboco', pintura: 'pintura' };

export function conferirPorObra({ opcao, obras, estimador, classes, medidaDe }) {
  const classe = classificador(classes);
  const nome = Object.fromEntries(classes.classes.map((c) => [c.id, c.nome]));
  const razoes = {};
  for (const o of obras.obras) {
    if (o.fora || o.foraDaConferencia || !o.motorNovo || !o.quantidadesPorUnidade) continue; // obra fora da conferência (com motivo escrito) não entra
    let r;
    try { r = estimador.estimar({ opcao, uf: o.uf, entradas: o.motorNovo.entradas, respostas: o.motorNovo.respostas }); } catch { continue; }
    const medida = medidaDe(o);
    const motor = {};
    for (const l of r.linhas) { const c = classe(l.desc, l.un); if (c) motor[c] = (motor[c] || 0) + l.qtd / medida; }
    const real = {};
    for (const [cat, v] of Object.entries(o.quantidadesPorUnidade)) { const c = CATEGORIA_PARA_CLASSE[cat]; if (c) real[c] = (real[c] || 0) + v; }
    for (const c of Object.keys(real)) if (motor[c] > 0 && real[c] > 0) (razoes[c] ||= []).push({ id: o.id, municipio: o.municipio, real: arred(real[c], 4), motor: arred(motor[c], 4), razao: arred(real[c] / motor[c], 3) });
  }
  return Object.entries(razoes).map(([c, lista]) => ({ id: c, nome: nome[c], obras: lista, ...conferirValor(1, lista.map((x) => x.razao)) }));
}

// ---------- 3. aço do galpão: kg/m² do motor contra os galpões reais, por faixa de vão ----------

export function conferirAcoGalpao({ galpoes, estimador, sinapi, opcoes }) {
  const kgTesoura = sinapi.acoKgPorTesoura['92620'];
  const op = opcoes.opcoes.find((o) => o.id === 'galpao');
  const fatorAtual = op.acoConferido?.fator ?? 1;
  const pares = [];
  for (const o of galpoes.obras) {
    if (!o.aco?.kgRealPorM2 || !o.medida?.largura_m) continue;
    const m = o.medida;
    let r;
    try { r = estimador.estimar({ opcao: 'galpao', uf: o.uf, entradas: { largura: m.largura_m, comprimento: m.comprimento_m, ...(m.alturaPilar_m ? { alturaPilar: m.alturaPilar_m } : {}) }, respostas: o.respostasMotor }); } catch { continue; }
    const l = r.linhas.find((x) => x.cod === '92620');
    const kg = (l.qtd * kgTesoura) / fatorAtual; // kg do pré-dimensionamento, sem o fator de segurança que já estiver gravado
    pares.push({ id: o.id, municipio: o.municipio, vao: m.largura_m, real: o.aco.kgRealPorM2, motor: arred(kg / (m.largura_m * m.comprimento_m), 2) });
  }
  const vaos = pares.map((p) => p.vao);
  const faixas = [
    { nome: 'vão até 15 m', de: 0, ate: 15 },
    { nome: 'vão acima de 15 m', de: 15, ate: Infinity },
    { nome: `todos os vãos com obra real (${br(Math.min(...vaos), 1)} a ${br(Math.max(...vaos), 1)} m)`, de: 0, ate: Infinity, todos: true },
  ].map((f) => { const meus = pares.filter((p) => (f.todos ? true : p.vao > f.de && p.vao <= f.ate)); return { ...f, obras: meus, ...fatorSegurancaAco(meus) }; });
  for (const f of faixas) { f.vaoMin = f.obras.length ? Math.min(...f.obras.map((p) => p.vao)) : null; f.vaoMax = f.obras.length ? Math.max(...f.obras.map((p) => p.vao)) : null; }
  // vale a faixa mais estreita que tenha 5 obras ou mais; se nenhuma tiver, vale o conjunto todo (se tiver 5)
  const decide = faixas.filter((f) => !f.todos && f.situacao !== 'poucas');
  const usada = decide.length ? decide : faixas.filter((f) => f.todos);
  // vão conferido: o das obras das faixas que decidem (fora dele não há 5 obras reais)
  return { vaoMin: Math.min(...usada.map((f) => f.vaoMin)), vaoMax: Math.max(...usada.map((f) => f.vaoMax)), pares, faixas, usada, fator: Math.max(...usada.map((f) => f.fator)) };
}

// ---------- 4. coeficientes de norma: não inventa, só confere o lado e lista ----------

export function listarCoeficientes() {
  const base = { largura: 20, comprimento: 40, alturaPilar: 6, sistema: 'trelica' };
  // dois galpões de exemplo (um comum e um grande, com sapata acima do tamanho mínimo), somados
  const exemplos = [base, { largura: 40, comprimento: 100, alturaPilar: 9, sistema: 'trelica' }];
  const peso = () => exemplos.map((x) => calcularCobertura(x)).reduce((a, r) => ({ kg: a.kg + r.totais.kg_aco_estrutura, conc: a.conc + r.fundacao.concreto_m3 + r.fundacao.com_arrancamento.concreto_m3 }), { kg: 0, conc: 0 });
  const ref = peso();
  const avisos = calcularCobertura(base).avisos.join(' ');
  const lista = [];
  for (const [grupo, itens] of Object.entries(CONST)) {
    if (grupo === 'limites_app' || typeof itens !== 'object') continue;
    for (const [nome, c] of Object.entries(itens)) {
      if (!c || c.conferir !== true || typeof c.valor !== 'number') continue;
      const original = c.valor;
      let efeito = 'não dá para medir';
      try {
        c.valor = original * 1.1; const mais = peso();
        c.valor = original * 0.9; const menos = peso();
        const d = (a, b) => (a.kg - b.kg) / ref.kg + (a.conc - b.conc) / ref.conc;
        const s = d(mais, menos);
        efeito = Math.abs(s) < 1e-9 ? 'não muda os galpões de exemplo (mexer 10% não troca nenhuma peça)' : s > 0 ? 'número maior = obra mais pesada (mais cara)' : 'número menor = obra mais pesada (mais cara)';
      } catch { efeito = 'o motor recusa o número mexido'; } finally { c.valor = original; }
      // o que dá para conferir sem a norma: o sentido da majoração e se a tela avisa
      const confere = [];
      if (/^gamma_(permanente|variavel)$/.test(nome)) confere.push(original >= 1 ? 'aumenta a carga (lado seguro)' : 'ATENÇÃO: diminui a carga');
      if (nome === 'gamma_permanente_favoravel') confere.push(original <= 1 ? 'não aumenta o peso que ajuda (lado seguro)' : 'ATENÇÃO: aumenta o peso que ajuda');
      if (nome === 'fator_resistencia') confere.push(original <= 1 ? 'reduz a resistência do aço (lado seguro)' : 'ATENÇÃO: aumenta a resistência');
      if (nome === 'vento_V0_padrao_m_s') confere.push(/Vento de partida/.test(avisos) ? 'a tela avisa que é valor de partida' : 'ATENÇÃO: a tela não avisa');
      if (nome === 'fator_vento_terreno_S2') confere.push(/fator de terreno fixo/.test(avisos) ? 'a tela avisa que é fixo' : 'ATENÇÃO: a tela não avisa');
      lista.push({ grupo, nome, valor: original, origem: c.origem, efeito, confere: confere.join('; ') || 'sem conferência possível no repositório', frase: FRASE_ART });
    }
  }
  return { exemplo: base, exemplos, lista };
}

// ---------- junta tudo ----------

export function carregar() {
  const d = {
    opcoes: ler('dados/opcoes.json'), avulsos: ler('dados/servicos-avulsos.json'), sinapi: ler('dados/sinapi-2026-11.json'), casa: ler('dados/casa-referencia.json'),
    obras: ler('dados/obras-reais-casas.json'), reais: ler('dados/precos-reais.json'), cobertura: calcularCobertura,
  };
  return { ...d, esteira: ler('dados/esteira-casa.json'), classes: ler('dados/classes-quantidade.json'), muro: ler('dados/obras-reais-muro.json'), calcada: ler('dados/obras-reais-calcada.json'),
    galpoes: ler('dados/obras-reais-galpao.json') };
}

// O que não dá para conferir com os dados de hoje (dito com o motivo, para ninguém achar que foi conferido)
export const FORA_DO_ALCANCE = [
  ['Ampliação e reforma', 'as licitações são de prédio público (escola, posto) e a receita é de casa: as quantidades não são do mesmo tipo de obra. O que existe é o fator medido de "prédio coletivo" (dados/opcoes.json, medido).'],
  ['Terraplenagem', 'o volume de terra das obras depende do desnível de cada terreno, que as planilhas não dizem; o desnível "equivalente" sairia do próprio volume (conta em círculo).'],
  ['Pintura (aba)', 'só 3 obras dizem a área pintada e a área construída juntas: poucas obras para conferir.'],
  ['Piscina, fossa, poço, caixa d\'água, energia solar e telhado', 'as obras gravadas trazem preço, não quantidade por unidade. Estão conferidas só pelo preço total (margem medida de cada aba).'],
  ['Calçada', 'a quantidade é 1 m² de piso por m² de calçada (geometria); as espessuras variam com o tipo e há menos de 5 obras por tipo com a mesma camada.'],
  ['Sobrado, padrão médio e alto', 'não há obra real desses tipos no repositório.'],
];

export function analisar(d = carregar()) {
  const estimador = criarEstimador(d);
  return {
    data: DATA,
    casa: conferirCasa(d),
    muro: conferirPorObra({ opcao: 'muro', obras: d.muro, estimador, classes: d.classes, medidaDe: (o) => o.motorNovo.entradas.comprimento }),
    calcada: conferirPorObra({ opcao: 'calcada', obras: d.calcada, estimador, classes: d.classes, medidaDe: (o) => o.motorNovo.entradas.area }),
    aco: conferirAcoGalpao({ galpoes: d.galpoes, estimador, sinapi: d.sinapi, opcoes: d.opcoes }),
    norma: listarCoeficientes(),
    foraDoAlcance: FORA_DO_ALCANCE,
  };
}

// ---------- gravação ----------

const gravarJson = (nome, obj, recuo, fim) => writeFileSync(caminho(nome), JSON.stringify(obj, null, recuo) + fim);

function aplicar(d) {
  const mudancas = [];
  // casa: repete até a receita ficar parada (acertar um tipo de serviço pode mexer na conta por composição)
  for (let volta = 0; volta < 5; volta++) {
    const m = aplicarCasa(d.casa, conferirCasa(d));
    mudancas.push(...m);
    if (!m.length) break;
  }
  gravarJson('dados/casa-referencia.json', d.casa, 1, '');
  // aço do galpão: registra a conferência (e o fator, se o motor estiver abaixo das obras)
  const estimador = criarEstimador(d);
  const aco = conferirAcoGalpao({ galpoes: d.galpoes, estimador, sinapi: d.sinapi, opcoes: d.opcoes });
  const op = d.opcoes.opcoes.find((o) => o.id === 'galpao');
  const antes = op.acoConferido?.fator ?? 1;
  const f = aco.usada[0];
  op.acoConferido = { fator: aco.fator, vaoDe: aco.vaoMin, vaoAte: aco.vaoMax,
    conferidoPor: { fonte: FONTE, arquivo: 'dados/obras-reais-galpao.json', n: f.real.n, mediana: f.real.mediana, q1: f.real.q1, q3: f.real.q3, motorMediana: f.motor.mediana, obras: f.obras.map((p) => p.id), data: DATA },
    explica: aco.fator > 1
      ? `Nas ${f.real.n} licitações de galpão com o peso do aço na planilha, o motor dava menos kg por m² (mediana ${br(f.motor.mediana, 2)}) que o 1º quartil das obras (${br(f.real.q1, 2)}). O kg do motor é multiplicado por ${br(aco.fator, 2)}, o menor fator que chega à mediana das obras (${br(f.real.mediana, 2)} kg/m²). Vale para vão de ${br(aco.vaoMin, 1)} a ${br(aco.vaoMax, 1)} m.`
      : `Conferido em ${f.real.n} licitações de galpão com o peso do aço na planilha (vão de ${br(aco.vaoMin, 1)} a ${br(aco.vaoMax, 1)} m): o motor dá ${br(f.motor.mediana, 2)} kg por m² (mediana), acima do 1º quartil das obras (${br(f.real.q1, 2)}; mediana real ${br(f.real.mediana, 2)}). Não precisa de fator de segurança a mais. Fora dessa faixa de vão há menos de 5 obras reais: não conferido.`,
    frase: FRASE_ART };
  if (aco.fator !== antes) mudancas.push({ nivel: 'aço do galpão', nome: 'fator de segurança do kg', antes, depois: aco.fator, n: f.real.n, q1: f.real.q1, q3: f.real.q3 });
  gravarJson('dados/opcoes.json', d.opcoes, 2, '\n');
  return mudancas;
}

// ---------- relatório em português simples ----------

const ROTULO = { ok: 'dentro do que as obras mostram', fora: 'FORA: propõe a mediana das obras', poucas: 'poucas obras para conferir (não muda)', sem: 'nenhuma obra real com este serviço', 'pelo-tipo': 'acertado junto com o tipo de serviço' };

export function relatorio(a, d, mudancas = null) {
  const L = [];
  const p = (...x) => L.push(...x);
  const casaLinhas = d.casa.linhas;
  const feitos = casaLinhas.filter((l) => l.conferidoPor);
  p('# Engenheiro automático', '',
    `Gerado por \`npm run engenheiro\` (ferramentas/engenheiro-automatico.mjs) em ${a.data}. Não edite à mão: rode a ferramenta de novo.`, '',
    '## O que é', '',
    'É uma conferência que o computador faz no lugar de uma primeira revisão de engenheiro: pega cada quantidade que o motor usa (m² de parede por m² de casa, kg de aço por metro de muro, kg de aço por m² de galpão) e compara com as licitações reais que estão gravadas no repositório. Não usa internet e não usa número de memória.', '',
    '## A regra', '',
    `1. Para cada serviço, junta a quantidade das obras reais por unidade e tira a mediana e os quartis.`,
    `2. Com ${MINIMO_OBRAS} obras ou mais: se a receita está fora do miolo das obras (entre o 1º e o 3º quartil), a ferramenta propõe a mediana. Com \`--aplicar\` ela grava a mediana na receita, com o campo \`conferidoPor\` (fonte, quantas obras, mediana, quartis, lista das obras, data e a quantidade de antes).`,
    `3. Com menos de ${MINIMO_OBRAS} obras: não muda nada. Marca "poucas obras para conferir" e diz de que lado fica o custo maior.`,
    '4. Coeficiente de norma (vento, majoração de carga, resistência): a norma não está no repositório. A ferramenta não inventa número; só mostra para que lado cada um pesa e lista para o engenheiro.',
    '5. Depois de gravar, ela mede de novo as margens que dependem da receita (ferramentas/conferir-casas.mjs e ferramentas/medir-fatores.mjs).', '',
    '## Aviso importante sobre as casas', '',
    `As licitações de casa são quase todas do **mesmo projeto federal de ${br(a.casa.area, 2)} m²**. Então esta conferência pega erro de orçamento (uma planilha que contou diferente das outras), não erro de projeto. Onde todas as obras têm o mesmo número, o miolo é um ponto só: a receita ou bate nele ou é trazida para ele.`, '');

  p('## 1. Casa: por tipo de serviço', '', 'Quantidade somada por m² de casa. "Receita" é o que o motor usa hoje.', '',
    '| Tipo de serviço | Receita | Obras | 1º quartil | Mediana | 3º quartil | Resultado |', '|---|---|---|---|---|---|---|');
  for (const c of a.casa.porClasse) p(`| ${c.nome} | ${br(c.valor, 4)} | ${c.n} | ${br(c.q1, 4)} | ${br(c.mediana, 4)} | ${br(c.q3, 4)} | ${c.jaConferida && c.situacao === 'ok' ? 'acertado pela ferramenta (ver abaixo)' : ROTULO[c.situacao]} |`);
  const cod = a.casa.porCodigo;
  const conta = (s) => cod.filter((c) => c.situacao === s).length;
  p('', '## 2. Casa: por composição (código SINAPI)', '',
    `São ${cod.length} composições na receita: ${conta('ok')} dentro do que as obras mostram, ${conta('fora')} fora, ${conta('pelo-tipo')} acertadas junto com o tipo de serviço, ${conta('poucas')} com poucas obras e ${conta('sem')} sem obra real.`, '');
  const tabela = (lista, titulo) => {
    if (!lista.length) return;
    p(`**${titulo}**`, '', '| Código | Serviço | Receita por m² | Obras | Mediana das obras | Lado do custo maior |', '|---|---|---|---|---|---|');
    for (const c of lista) p(`| ${c.cod} | ${String(c.desc).slice(0, 70)} | ${br(c.valor, 4)} | ${c.n} | ${br(c.mediana, 4)} | ${c.situacao === 'poucas' ? (c.ladoSeguro === 'receita' ? 'receita (seguro)' : 'obras (confira)') : '—'} |`);
    p('');
  };
  tabela(cod.filter((c) => c.situacao === 'fora'), 'Fora do miolo das obras (a ferramenta propõe a mediana)');
  tabela(cod.filter((c) => c.situacao === 'poucas'), 'Poucas obras para conferir (não muda)');
  tabela(cod.filter((c) => c.situacao === 'sem'), 'Sem obra real (não conferido)');

  p('## 3. O que a ferramenta já mudou na receita da casa', '');
  if (!feitos.length) p('Nada foi mudado até agora.', '');
  else {
    p('| Código | Serviço | Quantidade antes | Quantidade agora | Como | Obras |', '|---|---|---|---|---|---|');
    for (const l of feitos) p(`| ${l.cod} | ${String(l.desc).slice(0, 60)} | ${br(l.conferidoPor.qtdAntes, 6)} | ${br(l.qtd, 6)} | ${l.conferidoPor.nivel}${l.conferidoPor.tipo ? ': ' + l.conferidoPor.tipo : ''} | ${l.conferidoPor.n} |`);
    p('');
  }
  if (mudancas) {
    p('**Nesta rodada:**', '');
    if (!mudancas.length) p('- nada mudou (a receita já estava conferida).');
    for (const m of mudancas) p(`- ${m.nivel} — ${m.nome}: de ${br(m.antes, 4)} para ${br(m.depois, 4)} (${m.n} obras; miolo de ${br(m.q1, 4)} a ${br(m.q3, 4)}).`);
    p('');
  }

  for (const [chave, titulo, un] of [['muro', '4. Muro', 'metro de muro'], ['calcada', '5. Calçada', 'm² de calçada']]) {
    p(`## ${titulo}: quantidade do motor contra cada obra`, '',
      `Para cada licitação, o motor foi rodado com as mesmas medidas e respostas da obra. A tabela mostra a razão **obra ÷ motor** da quantidade por ${un}. Razão 1 = igual. A receita está "dentro" quando o 1 cai no miolo das razões.`, '');
    if (!a[chave].length) { p('Nenhum tipo de serviço com quantidade dos dois lados.', ''); continue; }
    p('| Tipo de serviço | Obras | 1º quartil | Mediana | 3º quartil | Resultado |', '|---|---|---|---|---|---|');
    for (const c of a[chave]) p(`| ${c.nome} | ${c.n} | ${br(c.q1, 2)} | ${br(c.mediana, 2)} | ${br(c.q3, 2)} | ${c.situacao === 'fora' ? `FORA: as obras usam ${br(c.mediana, 2)} vez a quantidade do motor. NÃO foi mudado sozinho (ver abaixo)` : ROTULO[c.situacao]} |`);
    p('');
    p(`A gravação automática só existe para a casa e para o aço do galpão. No ${chave === 'muro' ? 'muro' : 'piso'} a ferramenta só mostra: as obras misturam tipos (bloco de concreto, tijolo, com e sem estaca) e algumas planilhas repetem a mesma armação em mais de uma linha. Se um tipo de serviço sair "FORA", fica para o engenheiro decidir com o número acima. O preço total da aba já é conferido pela margem medida.`, '');
  }

  p('## 6. Aço do galpão (kg por m²)', '',
    'kg de aço por m² que o motor calcula para as medidas de cada galpão real, contra o kg por m² que está na planilha da obra.', '',
    '| Obra | Vão (m) | Obra real (kg/m²) | Motor (kg/m²) |', '|---|---|---|---|');
  for (const o of a.aco.pares) p(`| ${o.municipio} | ${br(o.vao, 1)} | ${br(o.real, 2)} | ${br(o.motor, 2)} |`);
  p('', '| Faixa de vão | Obras | 1º quartil real | Mediana real | Mediana do motor | Resultado |', '|---|---|---|---|---|---|');
  for (const f of a.aco.faixas) p(`| ${f.nome} | ${f.real.n} | ${br(f.real.q1, 2)} | ${br(f.real.mediana, 2)} | ${br(f.motor.mediana, 2)} | ${f.situacao === 'poucas' ? 'poucas obras para conferir' : f.situacao === 'fora' ? `motor abaixo do 1º quartil: fator ${br(f.fator, 2)}` : 'motor não está abaixo das obras: sem fator'} |`);
  p('', `Fator de segurança do kg em vigor: **${br(a.aco.fator, 2)}** (1 = não precisou). Só dá para conferir vão de ${br(a.aco.vaoMin, 1)} a ${br(a.aco.vaoMax, 1)} m (faixa com 5 obras ou mais). Fora disso há menos de 5 obras reais: não conferido. O valor em reais do galpão já leva os fatores medidos de estrutura e de fundação (dados/opcoes.json, galpão, medido).`, '');

  p('## 7. Coeficientes de norma (a ferramenta não mexe)', '',
    `A norma de vento e a de estrutura de aço não estão no repositório. Estes números são de partida. **${FRASE_ART[0].toUpperCase() + FRASE_ART.slice(1)}.**`, '',
    `"Para que lado pesa" foi medido mexendo 10% em cada número em dois galpões de exemplo (${a.norma.exemplos.map((x) => `${x.largura} × ${x.comprimento} m, pilar de ${x.alturaPilar} m`).join('; e ')}; treliça), olhando o peso do aço e o concreto das sapatas.`, '',
    '| Número | Valor | Para que lado pesa | O que deu para conferir | Para o engenheiro |', '|---|---|---|---|---|');
  for (const c of a.norma.lista) p(`| ${c.grupo}.${c.nome} | ${br(c.valor, 4)} | ${c.efeito} | ${c.confere} | ${FRASE_ART} |`);
  p('', '## 8. O que não dá para conferir com os dados de hoje', '');
  for (const [nome, motivo] of a.foraDoAlcance) p(`- **${nome}:** ${motivo}`);
  p('');
  return L.join('\n');
}

// Na lista de pendências do relatório do engenheiro (só na seção "Pendências para o engenheiro"), risca o que a
// ferramenta passou a conferir e mantém um resumo no começo da seção.
export function riscarPendencias(textoTodo, a) {
  const marca = '## Pendências para o engenheiro';
  const corte = textoTodo.indexOf(marca);
  if (corte < 0) return textoTodo;
  let texto = textoTodo.slice(corte);
  const nota = (n, frase) => {
    const re = new RegExp(`^(${n}\\. )(?:~~)?(\\*\\*[^*]+\\*\\*)(?:~~)?(?: \\*\\*Conferido pelo engenheiro automático.*?ENGENHEIRO-AUTOMATICO\\.md\\.)?(.*)$`, 'm');
    texto = texto.replace(re, (_, num, titulo, resto) => `${num}~~${titulo}~~ **Conferido pelo engenheiro automático (${a.data}):** ${frase} Ver docs/ENGENHEIRO-AUTOMATICO.md.${resto}`);
  };
  const cod = a.casa.porCodigo;
  const conta = (s) => cod.filter((c) => c.situacao === s).length;
  nota(18, `as quantidades por m² da casa de referência foram comparadas com as licitações do mesmo projeto, composição por composição (${conta('ok') + conta('pelo-tipo')} de ${cod.length} dentro do que as obras mostram ou acertadas; ${conta('poucas')} com poucas obras; ${conta('sem')} sem obra real). Continua aberto o que cresce com a área.`);
  nota(31, 'as razões de reforma e de ampliação foram todas recalculadas no motor de hoje (ferramentas/medir-fatores.mjs), não só reescaladas; a ferramenta mede de novo a cada rodada.');
  const f = a.aco.usada[0];
  const resumo = [
    '<!-- engenheiro-automatico:inicio -->',
    `**O que o engenheiro automático conferiu (${a.data}; \`npm run engenheiro\`, detalhes em docs/ENGENHEIRO-AUTOMATICO.md):**`,
    '',
    `- Casa: ${a.casa.porClasse.length} tipos de serviço e ${cod.length} composições comparados com as licitações reais. ${conta('fora') + a.casa.porClasse.filter((c) => c.situacao === 'fora').length} fora do miolo das obras hoje; ${conta('poucas')} com poucas obras para conferir; ${conta('sem')} sem obra real.`,
    `- Aço do galpão: motor ${br(f.motor.mediana, 2)} kg/m² (mediana) contra ${br(f.real.q1, 2)} (1º quartil) e ${br(f.real.mediana, 2)} (mediana) em ${f.real.n} galpões reais de ${br(a.aco.vaoMin, 1)} a ${br(a.aco.vaoMax, 1)} m de vão. Fator de segurança do kg: ${br(a.aco.fator, 2)}.`,
    `- Muro: ${a.muro.filter((c) => c.situacao === 'ok').length} tipos de serviço dentro do que as obras mostram, ${a.muro.filter((c) => c.situacao === 'fora').length} fora, ${a.muro.filter((c) => c.situacao === 'poucas').length} com poucas obras.`,
    `- Coeficientes de norma: ${a.norma.lista.length} números listados, nenhum mexido (${FRASE_ART}). Os itens 1 a 13 abaixo continuam abertos.`,
    '<!-- engenheiro-automatico:fim -->',
  ].join('\n');
  if (texto.includes('<!-- engenheiro-automatico:inicio -->')) texto = texto.replace(/<!-- engenheiro-automatico:inicio -->[\s\S]*?<!-- engenheiro-automatico:fim -->/, resumo);
  else texto = texto.replace(/^(## Pendências para o engenheiro[^\n]*\n)/, `$1\n${resumo}\n`);
  return textoTodo.slice(0, corte) + texto;
}

// ---------- linha de comando ----------

function principal(args) {
  const d = carregar();
  let mudancas = null;
  if (args.includes('--aplicar')) {
    mudancas = aplicar(d);
    // mede de novo o que depende da receita
    const node = process.execPath;
    for (const f of ['conferir-casas.mjs', 'medir-fatores.mjs']) execFileSync(node, [fileURLToPath(caminho(`ferramentas/${f}`)), '--gravar'], { stdio: 'inherit' });
  }
  const d2 = carregar();
  const a = analisar(d2);
  if (args.includes('--aplicar') || args.includes('--relatorio')) {
    writeFileSync(caminho('docs/ENGENHEIRO-AUTOMATICO.md'), relatorio(a, d2)); // sem a lista "nesta rodada": o arquivo é sempre o mesmo para os mesmos dados
    const rel = 'docs/RELATORIO-ENGENHEIRO.md';
    writeFileSync(caminho(rel), riscarPendencias(lerTexto(rel), a));
  }
  const fora = [...a.casa.porClasse, ...a.casa.porCodigo].filter((c) => c.situacao === 'fora');
  console.log(`Casa: ${a.casa.porClasse.length} tipos de serviço e ${a.casa.porCodigo.length} composições conferidos; ${fora.length} fora do miolo das obras.`);
  for (const c of fora) console.log(`  FORA  ${c.nome || c.cod + ' ' + String(c.desc).slice(0, 50)}: receita ${br(c.valor, 4)}, obras ${br(c.q1, 4)} a ${br(c.q3, 4)} (mediana ${br(c.mediana, 4)}, ${c.n} obras)`);
  for (const k of ['muro', 'calcada']) for (const c of a[k]) console.log(`${k}: ${c.nome}: obra ÷ motor mediana ${br(c.mediana, 2)} (${br(c.q1, 2)} a ${br(c.q3, 2)}, ${c.n} obras) -> ${ROTULO[c.situacao]}`);
  for (const f of a.aco.faixas) console.log(`Aço do galpão, ${f.nome}: real ${br(f.real.q1, 2)} / ${br(f.real.mediana, 2)} (1º quartil / mediana, ${f.real.n} obras), motor ${br(f.motor.mediana, 2)} -> fator ${br(f.fator, 2)}${f.situacao === 'poucas' ? ' (poucas obras)' : ''}`);
  console.log(`Coeficientes de norma listados para revisão: ${a.norma.lista.length} (${FRASE_ART}).`);
  if (mudancas) console.log(mudancas.length ? `Gravado: ${mudancas.length} ajuste(s).` : 'Nada a gravar: a receita já estava conferida.');
  else if (fora.length) console.log('Para gravar os ajustes: npm run engenheiro -- --aplicar');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) principal(process.argv.slice(2));
