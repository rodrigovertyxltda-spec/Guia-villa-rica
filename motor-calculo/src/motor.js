// Motor de pré-dimensionamento de cobertura e galpão em aço.
// Entra: medidas e escolhas. Sai: lista de peças, kg, concreto, avisos e dados para o 3D.
// Não é projeto estrutural. Serve para orçamento e conversa; o engenheiro valida com ART.

import { CONST, PERFIS_W, PERFIS_UE, DENS } from './secoes.js';

const C = CONST;
const v = (x) => x.valor;
const G = 9.81 / 1000; // kg -> kN
const graus = (g) => (g * Math.PI) / 180;
const arred = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;

export const SISTEMAS = ['portico', 'trelica', 'arco'];
export const TELHAS = Object.keys(C.telhas);

function pesoTelha(tipo) {
  const t = C.telhas[tipo];
  if (!t) throw new Error(`telha desconhecida: ${tipo}`);
  if (t.peso_kg_m2) return t.peso_kg_m2;
  const chapa = (t.espessura_mm / 1000) * DENS * t.fator_desenvolvimento;
  return chapa * (t.chapas || 1) + (t.nucleo_kg_m2 || 0);
}

function validar(e) {
  const erros = [];
  const num = (k, min) => {
    if (typeof e[k] !== 'number' || !Number.isFinite(e[k]) || e[k] <= min) erros.push(`${k} precisa ser número maior que ${min}`);
  };
  num('largura', 0); num('comprimento', 0); num('alturaPilar', 0);
  if (e.sistema !== 'auto' && !SISTEMAS.includes(e.sistema)) erros.push(`sistema deve ser auto, ${SISTEMAS.join(', ')}`);
  if (!TELHAS.includes(e.telha)) erros.push(`telha deve ser ${TELHAS.join(', ')}`);
  if (!['metal', 'concreto'].includes(e.pilares)) erros.push('pilares deve ser metal ou concreto');
  if (erros.length) throw new Error(erros.join('; '));
}

// Escolhe o sistema e quantos vãos (módulos) a largura vai ter.
function escolherSistema(e, avisos) {
  const L = e.largura;
  const vmax = v(C.geometria.vao_max_por_modulo_m);
  let sistema = e.sistema;
  let modulos = 1;
  if (sistema === 'auto') {
    if (L <= 15) sistema = 'portico';
    else if (e.uso === 'quadra') sistema = 'arco';
    else if (L <= vmax) sistema = 'trelica';
    else {
      sistema = 'trelica';
      modulos = Math.ceil(L / 30);
      avisos.push(`Largura de ${L} m: dividido em ${modulos} vãos de ${arred(L / modulos, 1)} m com pilares no meio.`);
    }
  } else if (sistema === 'portico' && L > 25) {
    modulos = Math.ceil(L / 20);
    avisos.push(`Pórtico de alma cheia não é econômico acima de ~25 m: dividido em ${modulos} vãos.`);
  } else if (sistema === 'trelica' && L > vmax) {
    modulos = Math.ceil(L / 30);
    avisos.push(`Treliça com ${L} m: dividido em ${modulos} vãos com pilares no meio.`);
  } else if (sistema === 'arco' && L > 60) {
    avisos.push(`Arco com ${L} m de vão é obra especial: precisa de projeto específico desde o começo.`);
  }
  return { sistema, modulos, vao: L / modulos };
}

function escolher(lista, passa) {
  return lista.find(passa) || null;
}

export function calcularCobertura(entrada) {
  const e = {
    sistema: 'auto', telha: 'aco_trapezoidal', pilares: 'metal', uso: 'galpao',
    alturaPilar: 6, espacamentoPorticos: v(C.geometria.espacamento_porticos_padrao_m),
    V0: v(C.cargas.vento_V0_padrao_m_s), tensaoSolo: v(C.fundacao.tensao_solo_kPa),
    inclinacao: v(C.geometria.inclinacao_padrao_graus),
    ...entrada,
  };
  validar(e);
  if (e.sistema === 'auto') {
    // Automático: calcula os três e fica com o mais leve que deu certo.
    const lista = compararSistemas(entrada);
    const melhor = lista.find((x) => x.resultado);
    if (!melhor) throw new Error(lista.map((x) => `${x.sistema}: ${x.erro}`).join('; '));
    const r = melhor.resultado;
    r.entrada = { ...r.entrada, sistema: 'auto' };
    r.avisos.push(`Sistema escolhido: ${melhor.sistema} (o mais leve dos três). Opções: ${lista.filter((x) => x.kg).map((x) => `${x.sistema} ${x.kg_por_m2} kg/m²`).join(', ')}.`);
    if (melhor.sistema === 'arco' && e.uso !== 'quadra') r.avisos.push('Arco em galpão: confira se a altura livre nas laterais atende o uso (empilhadeira, caminhão, prateleira).');
    return r;
  }
  const avisos = [
    'Pré-dimensionamento para orçamento. Antes de comprar ou montar, um engenheiro faz o projeto e assina a ART.',
  ];
  if (entrada.V0 === undefined) avisos.push(`Vento de partida ${e.V0} m/s (a favor da segurança). Trocar pela velocidade do vento da cidade: no Norte/Nordeste costuma ser menor e a estrutura fica mais leve.`);
  if (e.telha === 'policarbonato_alveolar') avisos.push('Policarbonato é um sistema próprio (terças mais próximas, perfil de fixação). Não misturar com telha de aço na mesma conta.');
  const { sistema, modulos, vao } = escolherSistema(e, avisos);
  const L = e.largura, CMP = e.comprimento, H = e.alturaPilar;

  // Pórticos ao longo do comprimento: sem limite de tamanho, repete o módulo.
  const nPorticos = Math.max(2, Math.ceil(CMP / e.espacamentoPorticos) + 1);
  const B = CMP / (nPorticos - 1);
  const juntaCada = v(C.geometria.junta_dilatacao_a_cada_m);
  if (CMP > juntaCada) avisos.push(`Comprimento de ${CMP} m: prever junta de dilatação a cada ~${juntaCada} m (${Math.ceil(CMP / juntaCada) - 1} junta(s)).`);
  if (L * CMP > 20000) avisos.push('Área acima de 20.000 m²: estrutura de grande porte, exige projeto completo antes de qualquer compra.');

  // Geometria da cobertura
  const th = graus(e.inclinacao);
  const flecha = sistema === 'arco' ? v(C.geometria.flecha_arco_sobre_vao) * vao : (vao / 2) * Math.tan(th);
  const compArco = sistema === 'arco' ? vao * (1 + (8 / 3) * (flecha / vao) ** 2) : vao / Math.cos(th);
  const areaProj = L * CMP;
  const areaTelha = compArco * modulos * CMP;

  // Cargas (kN/m² de projeção)
  const telha = C.telhas[e.telha];
  const gTelha = pesoTelha(e.telha) * G * (areaTelha / areaProj);
  const q = v(C.cargas.sobrecarga_cobertura_kN_m2);
  const Vk = e.V0 * v(C.cargas.fator_vento_terreno_S2);
  const qVento = (0.613 * Vk ** 2) / 1000; // kN/m²
  const wSuccao = qVento * v(C.cargas.coef_succao_cobertura);
  const gP = v(C.cargas.gamma_permanente), gQ = v(C.cargas.gamma_variavel), gF = v(C.cargas.gamma_permanente_favoravel);

  const fyW = v(C.aco.fy_perfil_W_MPa), fyD = v(C.aco.fy_perfil_dobrado_MPa), E = v(C.aco.E_MPa);
  let gEstr = 0.15; // peso próprio de partida; o laço abaixo acerta
  let res;
  for (let volta = 0; volta < 4; volta++) {
    res = dimensionar();
    const novo = (res.kgSemPilares / areaProj) * G;
    if (Math.abs(novo - gEstr) < 0.002) break;
    gEstr = novo;
  }
  return montarSaida(res);

  function dimensionar() {
    const g = gTelha + gEstr;
    const pGrav = gP * g + gQ * q;
    const pSuc = gQ * wSuccao - gF * g; // sucção (vento) menos o peso
    const pd = Math.max(pGrav, pSuc);
    const pServ = Math.max(g + q, wSuccao - g);
    const pecas = [];
    const add = (p) => { p.kg = arred(p.qtd * p.comprimento_m * p.kg_m, 1); pecas.push(p); };

    // ---- Terças
    const s = telha.vao_max_entre_tercas_m;
    const linhasPorAgua = sistema === 'arco'
      ? Math.ceil(compArco / s) + 1
      : Math.ceil(compArco / 2 / s) + 1;
    const nLinhasTerca = (sistema === 'arco' ? linhasPorAgua : 2 * linhasPorAgua - 1) * modulos;
    const sReal = compArco / (sistema === 'arco' ? linhasPorAgua - 1 : 2 * (linhasPorAgua - 1));
    const wd = pd * sReal; // kN/m
    const Md = (wd * B ** 2) / 8; // kN.m
    const Bmm = B * 1000;
    const Ireq = (5 * (pServ * sReal) * Bmm ** 3 * v(C.flechas.terca)) / (384 * E); // mm⁴ (kN/m = N/mm)
    let terca = escolher(PERFIS_UE, (p) => p.Wx_cm3 * 1e3 * 0.9 * fyD * 0.85 >= Md * 1e6 && p.Ix_cm4 * 1e4 >= Ireq);
    let tercaTipo = 'Ue';
    if (!terca) {
      terca = escolher(PERFIS_W, (p) => p.Wx_cm3 * 1e3 * 0.9 * fyW >= Md * 1e6 && p.Ix_cm4 * 1e4 >= Ireq);
      tercaTipo = 'W';
      avisos.push(`Distância de ${arred(B, 1)} m entre pórticos é grande para terça dobrada: usado perfil laminado. Vale estudar pórticos mais próximos.`);
    }
    if (!terca) throw new Error('Nenhuma terça do catálogo atende: diminua a distância entre pórticos.');
    add({ grupo: 'tercas', nome: `Terça (${tercaTipo})`, perfil: terca.perfil, qtd: nLinhasTerca, comprimento_m: CMP, kg_m: terca.kg_m });

    // ---- Estrutura principal (por pórtico)
    const w = pd * B; // kN/m no vão
    const wS = pServ * B;
    const nVaos = nPorticos * modulos;
    let principal = {};
    if (sistema === 'portico') {
      const M = (w * vao ** 2) / 10;
      const Lmm = vao * 1000;
      const Ir = (0.6 * 5 * wS * Lmm ** 3 * v(C.flechas.viga_portico)) / (384 * E);
      const viga = escolher(PERFIS_W, (p) => p.Wx_cm3 * 1e3 * 0.9 * fyW >= M * 1e6 && p.Ix_cm4 * 1e4 >= Ir);
      if (!viga) throw new Error(`Vão de ${arred(vao, 1)} m grande demais para pórtico de alma cheia do catálogo.`);
      add({ grupo: 'principal', nome: 'Viga do pórtico (duas águas)', perfil: viga.perfil, qtd: nVaos, comprimento_m: arred(compArco, 2), kg_m: viga.kg_m });
      principal = { viga: viga.perfil, M_kNm: arred(M, 1) };
    } else if (sistema === 'trelica') {
      const h = Math.max(v(C.geometria.altura_trelica_sobre_vao) * vao, 1.0);
      const M = (w * vao ** 2) / 8;
      const F = M / h; // kN no banzo
      const Ab = Math.max((F * 1e3) / (0.9 * fyD * 0.5), 400); // mm², mínimo 4 cm²
      const kgBanzo = (Ab / 1e6) * DENS;
      add({ grupo: 'principal', nome: 'Banzos da treliça (superior e inferior)', perfil: `área ${arred(Ab / 100, 1)} cm² cada`, qtd: 2 * nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(kgBanzo, 2) });
      add({ grupo: 'principal', nome: 'Diagonais e montantes da treliça', perfil: 'tubo/cantoneira (detalhar)', qtd: nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(2 * kgBanzo * C_ALMA, 2) });
      principal = { altura_m: arred(h, 2), forca_banzo_kN: arred(F, 1) };
    } else {
      const f = flecha;
      const N = (w * vao ** 2) / (8 * f);
      const d = Math.max(vao / 40, 0.5);
      const Masim = (gQ * q * B * vao ** 2) / 64;
      const Nb = N / 2 + Masim / d;
      const Ab = Math.max((Nb * 1e3) / (0.9 * fyD * 0.5), 400);
      const kgBanzo = (Ab / 1e6) * DENS;
      add({ grupo: 'principal', nome: 'Banzos do arco treliçado', perfil: `área ${arred(Ab / 100, 1)} cm² cada`, qtd: 2 * nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(kgBanzo, 2) });
      add({ grupo: 'principal', nome: 'Diagonais do arco treliçado', perfil: 'tubo/cantoneira (detalhar)', qtd: nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(2 * kgBanzo * C_ALMA, 2) });
      principal = { flecha_m: arred(f, 2), altura_arco_m: arred(d, 2), empuxo_kN: arred((w * vao ** 2) / (8 * f), 1) };
      avisos.push('Arco empurra os apoios para fora (empuxo): precisa de tirante ou pilar e fundação feitos para isso.');
    }

    // ---- Pilares
    const nPilares = nPorticos * (modulos + 1);
    const wParede = qVento * 0.8 * B;
    const Mcol = (wParede * H ** 2) / 8 + (sistema === 'portico' ? (w * vao ** 2) / 10 / 2 : 0);
    const rReq = (2 * H * 1000) / 200 / 10; // cm (esbeltez 200, base engastada)
    let pilar = null;
    if (e.pilares === 'metal') {
      pilar = escolher(PERFIS_W, (p) => p.Wx_cm3 * 1e3 * 0.9 * fyW >= gQ * Mcol * 1e6 && p.rx_cm >= rReq);
      if (!pilar) throw new Error('Nenhum pilar do catálogo atende essa altura.');
      add({ grupo: 'pilares', nome: 'Pilar metálico', perfil: pilar.perfil, qtd: nPilares, comprimento_m: H, kg_m: pilar.kg_m });
    }

    // ---- Contraventamento e ligações
    const kgContrav = v(C.acrescimos.contraventamento_kg_m2) * areaProj;
    pecas.push({ grupo: 'contraventamento', nome: 'Contraventamento e correntes', perfil: 'barra redonda/cantoneira (detalhar)', qtd: 1, comprimento_m: 0, kg_m: 0, kg: arred(kgContrav, 1) });
    const soma = (f) => pecas.filter(f).reduce((a, p) => a + p.kg, 0);
    const kgPecas = soma(() => true);
    const kgLig = v(C.acrescimos.ligacoes_chapas) * kgPecas;
    pecas.push({ grupo: 'ligacoes', nome: 'Chapas, parafusos e solda', perfil: '+10% das peças', qtd: 1, comprimento_m: 0, kg_m: 0, kg: arred(kgLig, 1) });
    const kgTotal = kgPecas + kgLig;
    const kgPil = soma((p) => p.grupo === 'pilares') * (1 + v(C.acrescimos.ligacoes_chapas));

    // ---- Fundação (sapata isolada por pilar)
    const Rborda = (g + q) * B * (vao / 2) + (pilar ? (pilar.kg_m * H * G) : 0.3 * 0.4 * H * 25);
    const Rmeio = 2 * Rborda;
    const sapata = (R) => Math.max(Math.sqrt(R / e.tensaoSolo), v(C.fundacao.lado_min_sapata_m));
    const lados = { borda: arred(sapata(Rborda), 2), meio: arred(sapata(Rmeio), 2) };
    const nBorda = nPorticos * 2, nMeio = nPorticos * (modulos - 1);
    const hS = v(C.fundacao.altura_sapata_m);
    const volSapatas = (nBorda * lados.borda ** 2 + nMeio * lados.meio ** 2) * hS;
    const volPilarConc = e.pilares === 'concreto' ? nPilares * 0.3 * 0.4 * H : 0;
    if (e.pilares === 'concreto') avisos.push('Pilar de concreto: seção 30x40 cm de partida. O engenheiro dimensiona armadura e seção.');
    avisos.push(`Fundação calculada com solo de ${e.tensaoSolo} kPa. Sem sondagem esse número é chute: faça a sondagem.`);
    if (pSuc > 0) avisos.push('O vento pode puxar a cobertura para cima: sapata e chumbadores precisam segurar esse arrancamento (o engenheiro confere).');

    return {
      g, pd, pecas, kgTotal, kgSemPilares: kgTotal - kgPil, principal, terca, nPilares,
      fundacao: { sapatas: nBorda + nMeio, lado_borda_m: lados.borda, lado_meio_m: lados.meio, altura_m: hS, concreto_m3: arred(volSapatas + volPilarConc, 2), aco_ca50_kg: Math.round((volSapatas + volPilarConc) * v(C.fundacao.aco_ca50_kg_por_m3)) },
    };
  }

  function montarSaida(r) {
    const kgM2 = r.kgTotal / areaProj, kgM2Sem = r.kgSemPilares / areaProj;
    if (kgM2 > 30) avisos.push(`Estrutura pesada (${arred(kgM2, 1)} kg/m²) para esse tamanho. Compare com outro sistema (compararSistemas).`);
    const posicoes = Array.from({ length: nPorticos }, (_, i) => arred(i * B, 3));
    return {
      entrada: e,
      sistema: { tipo: sistema, modulos, vao_m: arred(vao, 2), porticos: nPorticos, distancia_porticos_m: arred(B, 3), pilares: r.nPilares, ...r.principal },
      cargas_kN_m2: { telha: arred(gTelha, 3), estrutura: arred(gEstr, 3), sobrecarga: q, succao_vento: arred(wSuccao, 3), calculo: arred(r.pd, 3) },
      pecas: r.pecas,
      totais: {
        area_projecao_m2: arred(areaProj, 1), area_telha_m2: arred(areaTelha, 1), telha: e.telha,
        kg_aco_estrutura: Math.round(r.kgTotal), kg_por_m2: arred(kgM2, 2), kg_por_m2_sem_pilares: arred(kgM2Sem, 2),
        terca: r.terca.perfil, terca_linhas: r.pecas[0].qtd,
      },
      fundacao: r.fundacao,
      avisos: [...new Set(avisos)],
      desenho3d: {
        unidade: 'm', eixoX: 'comprimento', eixoY: 'largura', eixoZ: 'altura',
        porticos: posicoes.map((x) => ({ x, tipo: sistema, modulos, vao: arred(vao, 3), alturaPilar: H, flecha: arred(flecha, 3) })),
        pilares: posicoes.flatMap((x) => Array.from({ length: modulos + 1 }, (_, j) => ({ x, y: arred(j * vao, 3), altura: H, material: e.pilares }))),
        tercas: { linhas: r.pecas[0].qtd, comprimento: CMP, perfil: r.terca.perfil },
        telha: { tipo: e.telha, area: arred(areaTelha, 1) },
      },
    };
  }
}

// Roda os três sistemas e devolve do mais leve para o mais pesado.
export function compararSistemas(entrada) {
  return SISTEMAS.map((sistema) => {
    try {
      const r = calcularCobertura({ ...entrada, sistema });
      return { sistema, kg: r.totais.kg_aco_estrutura, kg_por_m2: r.totais.kg_por_m2, resultado: r };
    } catch (erro) {
      return { sistema, erro: erro.message };
    }
  }).sort((a, b) => (a.kg ?? Infinity) - (b.kg ?? Infinity));
}

// Peso das diagonais/montantes em relação aos dois banzos. Valor calibrado com as obras do PNCP
// (ver teste/calibracao.test.js e RELATORIO-ENGENHEIRO.md).
export const C_ALMA = 0.6;
