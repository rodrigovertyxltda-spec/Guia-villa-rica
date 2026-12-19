// Ponte entre o app (modelos dados/modelos/*.json e js/nucleo/obra-3d.js) e o motor.
// O motor não depende do app. Só este arquivo conhece os nomes de campo do app.

import { calcularCobertura } from './motor.js';
import { CONST } from './secoes.js';

// Campo "telha" do modelo serralheria-cobertura: 1 = policarbonato, 2 = telha metálica.
const TELHA_DO_MODELO = { 1: 'policarbonato_alveolar', 2: 'aco_trapezoidal' };

const LIM = CONST.limites_app;
const n = (x) => (typeof x === 'string' ? Number(x.trim().replace(',', '.')) : Number(x));
const br = (x) => String(typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 100) / 100 : x).replace('.', ',');

// Vento da cidade vindo do app: número ou texto com número ("35", "37,5").
// Sem valor (undefined) o motor usa o vento de partida e avisa. Vazio, nulo, zero ou texto que não é número dá erro claro no motor.
function ventoDoApp(V0) {
  if (V0 === undefined) return undefined;
  if (typeof V0 === 'string' && V0.trim() !== '') return n(V0);
  return V0;
}

const vazio = (x) => x === undefined || x === null || (typeof x === 'string' && x.trim() === '');

// Campo opcional: vazio ou ausente usa o padrão; preenchido com algo que não é número dá erro (não troca calado).
function opcional(valor, padrao, nome) {
  if (vazio(valor)) return padrao;
  const x = n(valor);
  if (!Number.isFinite(x)) throw new Error(`${nome}: informe um número (foi informado "${String(valor)}"). Deixe o campo vazio para usar ${br(padrao)} m`);
  return x;
}

// min: { largura, comprimento, altura } em metros. areaMin: quando o galpão veio só pela área.
function conferirMedidas(e, min, areaMin) {
  const erros = [];
  const medida = (valor, nome, minimo, max) => {
    if (!(typeof valor === 'number' && Number.isFinite(valor) && valor > 0)) erros.push(`${nome}: informe um número maior que zero`);
    else if (valor > max) erros.push(`${nome}: o máximo é ${br(max)} m (foi informado ${br(valor)} m)`);
    else if (minimo !== null && valor < minimo) erros.push(`${nome}: o mínimo é ${br(minimo)} m (foi informado ${br(valor)} m)`);
  };
  if (areaMin !== undefined && e.largura * e.comprimento < areaMin - 1e-9) erros.push(`Área: o mínimo é ${br(areaMin)} m² (foi informado ${br(Math.round(e.largura * e.comprimento * 100) / 100)} m²)`);
  medida(e.largura, 'Largura', areaMin !== undefined ? null : min.largura, LIM.largura_max_m.valor);
  medida(e.comprimento, 'Comprimento', areaMin !== undefined ? null : min.comprimento, LIM.comprimento_max_m.valor);
  medida(e.alturaPilar, 'Altura do pilar', min.altura, LIM.altura_pilar_max_m.valor);
  if (erros.length) throw new Error(erros.join('; '));
  return e;
}

const MIN_GALPAO = { largura: LIM.largura_min_m.valor, comprimento: LIM.comprimento_min_m.valor, altura: LIM.altura_pilar_min_m.valor };
const MIN_COBERTURA = { largura: LIM.cobertura_lado_min_m.valor, comprimento: LIM.cobertura_lado_min_m.valor, altura: LIM.altura_pilar_min_m.valor };

export function entradaDoModelo(tipoModelo, completosBruto, extra = {}) {
  // Sem os campos preenchidos (nulo ou ausente) conta como formulário vazio: cai no erro "informe a largura".
  const completos = completosBruto && typeof completosBruto === 'object' ? completosBruto : {};
  const resto = { ...(extra && typeof extra === 'object' ? extra : {}) };
  if ('V0' in resto) resto.V0 = ventoDoApp(resto.V0);
  if (tipoModelo === 'galpao') {
    let largura = n(completos.largura), comprimento = n(completos.comprimento);
    let areaMin;
    if (!(largura > 0 && comprimento > 0) && n(completos.area) > 0) {
      // mesma regra do app: galpão comum é 2,5 vezes mais comprido que largo
      largura = Math.sqrt(n(completos.area) / 2.5);
      comprimento = 2.5 * largura;
      areaMin = MIN_GALPAO.largura * MIN_GALPAO.comprimento;
    }
    return conferirMedidas({ largura, comprimento, alturaPilar: opcional(completos.peDireito, 5, 'Altura do pilar'), uso: 'galpao', ...resto }, MIN_GALPAO, areaMin);
  }
  if (tipoModelo === 'serralheria-cobertura') {
    // Telha: vazio usa telha de aço; preenchido tem de ser 1 (policarbonato) ou 2 (telha de aço).
    const telha = vazio(completos.telha) ? 'aco_trapezoidal' : TELHA_DO_MODELO[n(completos.telha)];
    if (!telha) throw new Error(`Telha: escolha 1 (policarbonato) ou 2 (telha de aço). Foi informado "${String(completos.telha)}"`);
    // O modelo do app ainda não tem campo de altura: enquanto não tiver, a cobertura sai com 2,8 m.
    return conferirMedidas({
      largura: n(completos.largura), comprimento: n(completos.comprimento), telha,
      alturaPilar: opcional(completos.altura, 2.8, 'Altura do pilar'), uso: 'cobertura', ...resto,
    }, MIN_COBERTURA);
  }
  if (tipoModelo === 'quadra') {
    // O app ainda não tem modelo de quadra: esta ponte já está pronta para quando ele existir.
    return conferirMedidas({ largura: n(completos.largura), comprimento: n(completos.comprimento), alturaPilar: opcional(completos.altura, 7, 'Altura do pilar'), uso: 'quadra', ...resto }, MIN_GALPAO);
  }
  throw new Error(`Este tipo de obra ainda não tem cálculo de estrutura: ${tipoModelo}`);
}

// Converte o desenho do motor (metros, x = comprimento) para o jeito do obra-3d.js
// (centímetros, x = largura, y = comprimento).
export function paraObra3d(resultado) {
  const cm = (m) => Math.round(m * 100);
  const d = resultado.desenho3d;
  return {
    largura: cm(resultado.entrada.largura),
    comprimento: cm(resultado.entrada.comprimento),
    pilares: d.pilares.map((p) => ({ x: cm(p.y), y: cm(p.x), altura: cm(p.altura), material: p.material, perfil: p.perfil })),
    porticos: d.porticos.map((p) => ({ y: cm(p.x), tipo: p.tipo, modulos: p.modulos, vao: cm(p.vao), alturaPilar: cm(p.alturaPilar), flecha: cm(p.flecha), tirante: p.tirante })),
    tercas: { linhas: d.tercas.linhas, perfil: d.tercas.perfil },
    telha: d.telha,
  };
}

// Os números que vão para o orçamento, já com a fundação que segura o vento puxando para cima.
export function paraOrcamento(resultado) {
  const f = resultado.fundacao;
  return {
    aco_estrutura_kg: resultado.totais.kg_aco_estrutura,
    telha_m2: resultado.totais.area_telha_m2,
    fundacao_concreto_m3: f.com_arrancamento.concreto_m3,
    fundacao_aco_ca50_kg: f.com_arrancamento.aco_ca50_kg,
    fundacao_o_que_manda: f.o_que_manda,
  };
}

export function calcularParaOApp(tipoModelo, completos, extra) {
  const r = calcularCobertura(entradaDoModelo(tipoModelo, completos, extra));
  return { resultado: r, desenho: paraObra3d(r), orcamento: paraOrcamento(r) };
}
