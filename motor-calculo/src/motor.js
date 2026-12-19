// Motor de pré-dimensionamento de cobertura e galpão em aço.
// Entra: medidas e escolhas. Sai: lista de peças, kg, concreto, avisos e dados para o 3D.
// Não é projeto estrutural. Serve para orçamento e conversa; o engenheiro valida com ART.

import { CONST, PERFIS_W, PERFIS_UE, DENS } from './secoes.js';

const C = CONST;
const v = (x) => x.valor;
const G = 9.81 / 1000; // kg -> kN
const graus = (g) => (g * Math.PI) / 180;
const arred = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;
// arredonda para cima (a favor da segurança): lado de sapata nunca fica menor que o calculado
const paraCima = (x, n = 2) => Math.ceil(x * 10 ** n - 1e-9) / 10 ** n;
// número em texto do jeito brasileiro (vírgula), para os avisos que o usuário lê
const br = (x, n = 2) => String(arred(x, n)).replace('.', ',');
const NOME_SISTEMA = { portico: 'pórtico', trelica: 'treliça', arco: 'arco' };
// Tamanho de vão que o motor usa quando divide a largura em mais de um vão.
const MODULO_TRELICA_M = 30, MODULO_PORTICO_M = 20, PORTICO_VAO_LIVRE_MAX_M = 25;
// Pilar de concreto de partida (seção fixa; o engenheiro dimensiona).
const PILAR_CONC = { b_m: 0.3, h_m: 0.4 };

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
  const ehNumero = (x) => typeof x === 'number' && Number.isFinite(x);
  const num = (k, min, nome = k) => {
    if (!ehNumero(e[k]) || e[k] <= min) erros.push(`${nome} precisa ser número maior que ${min}`);
  };
  num('largura', 0); num('comprimento', 0); num('alturaPilar', 0);
  if (!ehNumero(e.V0) || e.V0 <= 0) {
    erros.push('V0 (velocidade do vento da cidade, em m/s) precisa ser um número maior que zero. Se ainda não souber o vento da cidade, não mande o campo V0: o motor usa o vento de partida e avisa');
  }
  num('tensaoSolo', 0, 'tensaoSolo (resistência do solo, em kPa)');
  const [espMin, espMax] = v(C.geometria.espacamento_porticos_faixa_m);
  if (!ehNumero(e.espacamentoPorticos) || e.espacamentoPorticos < espMin || e.espacamentoPorticos > espMax) erros.push(`espacamentoPorticos (distância entre pórticos, em m) precisa ser número entre ${espMin} e ${espMax}`);
  const incMax = v(C.geometria.inclinacao_max_graus);
  if (!ehNumero(e.inclinacao) || e.inclinacao < 0 || e.inclinacao > incMax) erros.push(`inclinacao (em graus) precisa ser número entre 0 e ${incMax}`);
  if (typeof e.pilarTravadoMeiaAltura !== 'boolean') erros.push('pilarTravadoMeiaAltura deve ser true ou false');
  if (e.vaos !== undefined && !(Number.isInteger(e.vaos) && e.vaos >= 1)) erros.push('vaos (quantidade de vãos na largura) precisa ser número inteiro a partir de 1');
  // teto de vãos: cada vão precisa ter pelo menos a medida mínima (dados/constantes.json, geometria.vao_min_por_modulo_m)
  const vaoMin = v(C.geometria.vao_min_por_modulo_m);
  if (Number.isInteger(e.vaos) && e.vaos > 1 && ehNumero(e.largura) && e.largura > 0 && e.largura / e.vaos < vaoMin) {
    const cabem = Math.max(1, Math.floor(e.largura / vaoMin + 1e-9));
    erros.push(`vaos (quantidade de vãos na largura) é demais para esta largura: em ${br(e.largura)} m ${cabem === 1 ? 'cabe só 1 vão' : `cabem no máximo ${cabem} vãos`} (cada vão precisa ter pelo menos ${br(vaoMin)} m)`);
  }
  if (e.vaos > 1 && e.sistema === 'arco') erros.push('arco é sempre de vão único: não use vaos maior que 1 com arco');
  if (e.sistema !== 'auto' && !SISTEMAS.includes(e.sistema)) erros.push(`sistema deve ser auto, ${SISTEMAS.join(', ')}`);
  if (!TELHAS.includes(e.telha)) erros.push(`telha deve ser ${TELHAS.join(', ')}`);
  if (!['metal', 'concreto'].includes(e.pilares)) erros.push('pilares deve ser metal ou concreto');
  if (erros.length) throw new Error(erros.join('; '));
}

// Quantos vãos (módulos) a largura vai ter. O sistema já chega escolhido:
// o "auto" é resolvido antes, em calcularCobertura, comparando os três.
function escolherSistema(e, avisos) {
  const L = e.largura;
  const vmax = v(C.geometria.vao_max_por_modulo_m);
  const sistema = e.sistema;
  let modulos = 1;
  if (e.vaos !== undefined) {
    modulos = e.vaos;
    if (modulos > 1) avisos.push(`Largura de ${br(L)} m dividida em ${modulos} vãos de ${br(L / modulos, 1)} m, com pilares no meio (pedido na entrada).`);
  } else if (sistema === 'portico' && L > PORTICO_VAO_LIVRE_MAX_M) {
    modulos = Math.ceil(L / MODULO_PORTICO_M);
    avisos.push(`Pórtico de alma cheia não é econômico acima de ~${PORTICO_VAO_LIVRE_MAX_M} m: dividido em ${modulos} vãos, com pilares no meio.`);
  } else if (sistema === 'trelica' && L > vmax) {
    modulos = Math.ceil(L / MODULO_TRELICA_M);
    avisos.push(`Treliça com ${br(L)} m: dividido em ${modulos} vãos com pilares no meio.`);
  }
  if (sistema === 'arco' && L > 60) {
    avisos.push(`Arco com ${br(L)} m de vão é obra especial: precisa de projeto específico desde o começo.`);
  } else if (sistema === 'arco' && L > vmax) {
    avisos.push(`Arco de vão único com ${br(L)} m: o motor não divide arco em vãos, e os arcos reais usados na conferência têm vão perto de 20 m. Trate o resultado só como ordem de grandeza.`);
  }
  return { sistema, modulos, vao: L / modulos };
}

function escolher(lista, passa) {
  return lista.find(passa) || null;
}

export function calcularCobertura(entradaBruta) {
  // Campo que chega "undefined" (ex.: { V0: ventoDaCidade } sem a cidade na tabela) conta como não informado.
  const entrada = Object.fromEntries(Object.entries(entradaBruta || {}).filter(([, valor]) => valor !== undefined));
  const e = {
    sistema: 'auto', telha: 'aco_trapezoidal', pilares: 'metal', uso: 'galpao',
    alturaPilar: 6, espacamentoPorticos: v(C.geometria.espacamento_porticos_padrao_m),
    V0: v(C.cargas.vento_V0_padrao_m_s), tensaoSolo: v(C.fundacao.tensao_solo_kPa),
    inclinacao: v(C.geometria.inclinacao_padrao_graus),
    pilarTravadoMeiaAltura: true, // pilares das laterais travados a meia altura (false = sem travamento, pilar mais pesado)
    ...entrada,
  };
  validar(e);
  const vmax = v(C.geometria.vao_max_por_modulo_m);
  if (e.sistema === 'auto') {
    // Automático: calcula os três e fica com o mais leve que deu certo.
    // Arco de vão único maior que o vão máximo por módulo não entra na disputa (obra especial, fora da faixa conferida).
    const lista = compararSistemas(entrada);
    const arcoFora = e.largura > vmax;
    const serve = (x) => x.resultado && !(arcoFora && x.sistema === 'arco');
    const melhor = lista.find(serve);
    if (!melhor) throw new Error(lista.map((x) => `${NOME_SISTEMA[x.sistema]}: ${x.erro || 'vão grande demais para a escolha automática'}`).join('; '));
    const r = melhor.resultado;
    r.entrada = { ...r.entrada, sistema: 'auto' };
    r.avisos.push(`Sistema escolhido: ${NOME_SISTEMA[melhor.sistema]} (o mais leve entre os comparados). Opções: ${lista.filter(serve).map((x) => `${NOME_SISTEMA[x.sistema]} ${br(x.kg_por_m2)} kg/m²`).join(', ')}.`);
    if (arcoFora && lista.some((x) => x.sistema === 'arco' && x.resultado)) r.avisos.push(`Arco não entrou na comparação: com ${br(e.largura)} m seria um arco de vão único acima de ${vmax} m, que é obra especial.`);
    if (melhor.sistema === 'arco' && e.uso !== 'quadra') r.avisos.push('Arco em galpão: confira se a altura livre nas laterais atende o uso (empilhadeira, caminhão, prateleira).');
    return r;
  }
  const avisos = [
    'Pré-dimensionamento para orçamento. Antes de comprar ou montar, um engenheiro faz o projeto e assina a ART.',
  ];
  if (entrada.V0 === undefined) {
    avisos.push(`Vento de partida ${br(e.V0)} m/s, usado porque o vento da cidade não foi informado. Não é garantia de segurança: o vento da sua cidade pode ser maior ou menor. Com vento maior a estrutura precisa de mais aço. Peça ao engenheiro a velocidade do vento do local.`);
  } else {
    const [vMin, vMax] = C.cargas.vento_V0_faixa_conferida_m_s.valor;
    if (e.V0 < vMin || e.V0 > vMax) avisos.push(`Vento informado de ${br(e.V0)} m/s está fora da faixa em que este motor foi conferido (${vMin} a ${vMax} m/s). Confira se o número está certo e em metros por segundo.`);
  }
  avisos.push(`A força do vento foi calculada com um fator de terreno fixo (${br(v(C.cargas.fator_vento_terreno_S2))}), igual para qualquer altura. Em campo aberto e em obra alta o vento pega mais forte: o engenheiro ajusta esse fator.`);
  if (e.telha === 'policarbonato_alveolar') avisos.push('Policarbonato é um sistema próprio (terças mais próximas, perfil de fixação). Não misturar com telha de aço na mesma conta.');
  const { sistema, modulos, vao } = escolherSistema(e, avisos);
  const L = e.largura, CMP = e.comprimento, H = e.alturaPilar;

  // Pórticos ao longo do comprimento: sem limite de tamanho, repete o módulo.
  const nPorticos = Math.max(2, Math.ceil(CMP / e.espacamentoPorticos) + 1);
  const B = CMP / (nPorticos - 1);
  const juntaCada = v(C.geometria.junta_dilatacao_a_cada_m);
  if (CMP > juntaCada) avisos.push(`Comprimento de ${br(CMP)} m: prever junta de dilatação a cada ~${juntaCada} m (${Math.ceil(CMP / juntaCada) - 1} junta(s)).`);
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
  const FI = v(C.aco.fator_resistencia); // redução da resistência do aço (a mesma em todas as peças)
  const pesoConc = v(C.fundacao.peso_concreto_kN_m3);
  const esbMax = v(C.pilar.esbeltez_max);
  let gEstr = 0.15; // peso próprio de partida; o laço abaixo acerta
  let res;
  for (let volta = 0; volta < 4; volta++) {
    res = dimensionar();
    const novo = (res.kgSemPilares / areaProj) * G;
    if (Math.abs(novo - gEstr) < 0.002) break;
    gEstr = novo;
  }
  avisos.push(...res.avisos);
  compararComPilarNoMeio(res);
  return montarSaida(res);

  // Mostra quanto aço sairia com mais uma fila de pilares no meio. Vale para o vão livre perto do limite
  // e para a largura que o motor já dividiu em vãos (a quantidade de vãos muda em degraus com a largura).
  function compararComPilarNoMeio(r) {
    if (entrada.vaos !== undefined || sistema === 'arco') return;
    const corte = sistema === 'trelica' ? MODULO_TRELICA_M : MODULO_PORTICO_M;
    if (L <= corte) return;
    try {
      const alt = calcularCobertura({ ...entrada, sistema, vaos: modulos + 1 });
      const kgAtual = Math.round(r.kgTotal), kgMais = alt.totais.kg_aco_estrutura;
      if (kgMais >= kgAtual) return;
      const menos = Math.round((1 - kgMais / kgAtual) * 100);
      avisos.push(modulos === 1
        ? `Vão livre de ${br(L)} m (sem pilar no meio): ${kgAtual} kg de aço. Com uma fila de pilares no meio seriam ${kgMais} kg (${menos}% a menos). Se o uso permitir pilar no meio, vale pedir essa opção.`
        : `A conta dividiu a largura de ${br(L)} m em ${modulos} vãos de ${br(vao, 1)} m: ${kgAtual} kg de aço. Com mais uma fila de pilares (${modulos + 1} vãos de ${br(L / (modulos + 1), 1)} m) seriam ${kgMais} kg (${menos}% a menos). A quantidade de vãos muda o peso: se o uso permitir mais pilares no meio, vale pedir essa opção.`);
    } catch (erro) { /* a opção com mais pilares não fecha: fica a conta atual */ }
  }

  function dimensionar() {
    const avisos = []; // avisos desta volta da conta (só os da última volta vão para a saída)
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
    let terca = escolher(PERFIS_UE, (p) => p.Wx_cm3 * 1e3 * FI * fyD * 0.85 >= Md * 1e6 && p.Ix_cm4 * 1e4 >= Ireq);
    let tercaTipo = 'Ue';
    if (!terca) {
      terca = escolher(PERFIS_W, (p) => p.Wx_cm3 * 1e3 * FI * fyW >= Md * 1e6 && p.Ix_cm4 * 1e4 >= Ireq);
      tercaTipo = 'W';
      avisos.push(`Distância de ${br(B, 1)} m entre pórticos é grande para terça dobrada: usado perfil laminado. Vale estudar pórticos mais próximos.`);
    }
    if (!terca) throw new Error(`Nenhuma terça do catálogo aguenta essa carga com ${br(B, 1)} m entre pórticos. Diminua a distância entre pórticos (ou confira a inclinação e o vento informados).`);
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
      const viga = escolher(PERFIS_W, (p) => p.Wx_cm3 * 1e3 * FI * fyW >= M * 1e6 && p.Ix_cm4 * 1e4 >= Ir);
      if (!viga) throw new Error(`Vão de ${br(vao, 1)} m grande demais para pórtico de alma cheia do catálogo.`);
      add({ grupo: 'principal', nome: 'Viga do pórtico (duas águas)', perfil: viga.perfil, qtd: nVaos, comprimento_m: arred(compArco, 2), kg_m: viga.kg_m });
      principal = { viga: viga.perfil, M_kNm: arred(M, 1) };
    } else if (sistema === 'trelica') {
      const h = Math.max(v(C.geometria.altura_trelica_sobre_vao) * vao, 1.0);
      const M = (w * vao ** 2) / 8;
      const F = M / h; // kN no banzo
      const Ab = Math.max((F * 1e3) / (FI * fyD * 0.5), 400); // mm², mínimo 4 cm²
      const kgBanzo = (Ab / 1e6) * DENS;
      add({ grupo: 'principal', nome: 'Banzos da treliça (superior e inferior)', perfil: `área ${br(Ab / 100, 1)} cm² cada`, qtd: 2 * nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(kgBanzo, 2) });
      add({ grupo: 'principal', nome: 'Diagonais e montantes da treliça', perfil: 'tubo/cantoneira (detalhar)', qtd: nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(2 * kgBanzo * C_ALMA, 2) });
      principal = { altura_m: arred(h, 2), forca_banzo_kN: arred(F, 1) };
    } else {
      const f = flecha;
      const N = (w * vao ** 2) / (8 * f);
      const d = Math.max(vao / 40, 0.5);
      const Masim = (gQ * q * B * vao ** 2) / 64;
      const Nb = N / 2 + Masim / d;
      const Ab = Math.max((Nb * 1e3) / (FI * fyD * 0.5), 400);
      const kgBanzo = (Ab / 1e6) * DENS;
      add({ grupo: 'principal', nome: 'Banzos do arco treliçado', perfil: `área ${br(Ab / 100, 1)} cm² cada`, qtd: 2 * nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(kgBanzo, 2) });
      add({ grupo: 'principal', nome: 'Diagonais do arco treliçado', perfil: 'tubo/cantoneira (detalhar)', qtd: nVaos, comprimento_m: arred(compArco, 2), kg_m: arred(2 * kgBanzo * C_ALMA, 2) });
      // Tirante: barra de aço que liga os dois apoios do arco e segura o empuxo do peso + sobrecarga.
      // Força = empuxo; área = força / (resistência do aço comum com a redução usada no motor).
      const empuxoGrav = (pGrav * B * vao ** 2) / (8 * f); // kN, de cálculo
      const At = (empuxoGrav * 1e3) / (FI * fyD); // mm²
      const kgTirante = (At / 1e6) * DENS;
      add({ grupo: 'tirante', nome: 'Tirante do arco (barra que segura o empuxo)', perfil: `barra de aço, área ${br(At / 100, 1)} cm² (detalhar)`, qtd: nVaos, comprimento_m: arred(vao, 2), kg_m: arred(kgTirante, 2) });
      principal = {
        flecha_m: arred(f, 2), altura_arco_m: arred(d, 2),
        // Dois empuxos diferentes: o do tirante (peso + sobrecarga, é o que aparece no aviso) e o da carga
        // que manda no arco (a maior entre peso + sobrecarga e vento puxando para cima), usado nos banzos.
        empuxo_tirante_kN: arred(empuxoGrav, 1), empuxo_carga_que_manda_kN: arred(N, 1), empuxo_kN: arred(N, 1),
        empuxo_como_ler: 'empuxo_tirante_kN é o empurrão do peso + sobrecarga, que o tirante segura (é o número do aviso). empuxo_carga_que_manda_kN (igual a empuxo_kN, nome antigo) é o da carga que definiu os banzos do arco; com vento forte ele é o do vento puxando para cima e fica maior que o do tirante.',
        tirante_area_cm2: arred(At / 100, 1),
      };
      avisos.push(`Arco empurra os apoios para fora (empuxo de ${br(empuxoGrav, 0)} kN em cada arco). A conta já inclui um tirante de aço ligando os dois apoios para segurar isso. Sem o tirante, pilar e fundação teriam de ser feitos para esse empurrão, e o engenheiro precisa calcular.`);
    }

    // ---- Pilares
    // Dois grupos: os das laterais (levam o vento da parede) e os do meio (levam o dobro de carga vertical).
    // Conferências, só com estática e os dados do catálogo:
    //  - esbeltez nos dois eixos (eixo forte com base presa e topo solto; eixo fraco travado a meia
    //    altura nas laterais e sem travamento no meio);
    //  - carga vertical + momento juntos (soma simples), com a resistência à compressão pela fórmula de
    //    Rankine (1/N = 1/N_esmagamento + 1/N_Euler), que fica sempre abaixo das duas;
    //  - momento aumentado pelo efeito da carga vertical: M / (1 - N/N_Euler).
    // A curva de flambagem e a flambagem lateral da norma ficam para o engenheiro (ver RELATORIO-ENGENHEIRO).
    const nPilares = nPorticos * (modulos + 1);
    const nPilBorda = nPorticos * 2, nPilMeio = nPorticos * (modulos - 1);
    const wParede = qVento * v(C.cargas.coef_pressao_parede) * B;
    const MventoD = (gQ * wParede * H ** 2) / 8; // vento na parede (majorado uma vez)
    const MporticoD = sistema === 'portico' ? (w * vao ** 2) / 10 / 2 : 0; // já vem majorado (w = pd x B)
    const cargaTelhadoBorda = pGrav * B * (vao / 2); // kN de cálculo
    const kFlamb = v(C.pilar.k_eixo_forte);
    const casoPilar = {
      borda: { Nd: cargaTelhadoBorda, Md: MventoD + MporticoD, Ly: H * (e.pilarTravadoMeiaAltura ? v(C.pilar.travamento_eixo_fraco_lateral) : 1) },
      meio: { Nd: 2 * cargaTelhadoBorda, Md: 0, Ly: H },
    };
    const pilarPassa = (p, caso) => {
      const Lx = kFlamb * H * 1000, Ly = caso.Ly * 1000; // mm
      if (Lx / (p.rx_cm * 10) > esbMax || Ly / (p.ry_cm * 10) > esbMax) return false;
      const A = p.A_cm2 * 100, Ix = p.Ix_cm4 * 1e4, Iy = p.Iy_cm4 * 1e4;
      const Nd = caso.Nd + gP * p.kg_m * H * G; // kN, com o peso do próprio pilar
      const Ny = (A * fyW) / 1e3;
      const NeX = (Math.PI ** 2 * E * Ix) / Lx ** 2 / 1e3, NeY = (Math.PI ** 2 * E * Iy) / Ly ** 2 / 1e3;
      if (Nd >= NeX) return false;
      const Nrd = FI / (1 / Ny + 1 / Math.min(NeX, NeY));
      const Mrd = (FI * p.Wx_cm3 * 1e3 * fyW) / 1e6; // kN.m
      const Mamp = caso.Md / (1 - Nd / NeX);
      return Nd / Nrd + Mamp / Mrd <= 1;
    };
    const pilares = { borda: null, meio: null };
    if (e.pilares === 'metal') {
      for (const onde of nPilMeio ? ['borda', 'meio'] : ['borda']) {
        pilares[onde] = escolher(PERFIS_W, (p) => pilarPassa(p, casoPilar[onde]));
        if (!pilares[onde]) throw new Error(`Nenhum pilar de aço do catálogo atende ${br(H)} m de altura com essa carga${onde === 'meio' ? ' (pilares do meio)' : ''}. Diminua a altura, aproxime os pórticos ou peça ao engenheiro um pilar feito sob medida.`);
      }
      add({ grupo: 'pilares', nome: nPilMeio ? 'Pilar metálico das laterais' : 'Pilar metálico', perfil: pilares.borda.perfil, qtd: nPilBorda, comprimento_m: H, kg_m: pilares.borda.kg_m });
      if (nPilMeio) add({ grupo: 'pilares', nome: 'Pilar metálico do meio', perfil: pilares.meio.perfil, qtd: nPilMeio, comprimento_m: H, kg_m: pilares.meio.kg_m });
      avisos.push(e.pilarTravadoMeiaAltura
        ? 'Pilar de aço: conferido para o vento na parede, o peso do telhado e para não ficar fino demais nos dois sentidos. A conta supõe um travamento a meia altura nos pilares das laterais (viga de fechamento ou contraventamento entre pilares). Sem esse travamento o pilar precisa ser mais grosso. É perfil de partida: o engenheiro confere.'
        : 'Pilar de aço: conferido para o vento na parede, o peso do telhado e para não ficar fino demais nos dois sentidos, sem contar com travamento a meia altura. É perfil de partida: o engenheiro confere.');
    } else {
      // Pilar de concreto: seção fixa de partida. Só confere se não fica fino demais para a altura
      // (mesmo limite de esbeltez do pilar de aço, com base presa e topo solto).
      const raio = PILAR_CONC.b_m / Math.sqrt(12);
      const hMax = (esbMax * raio) / kFlamb;
      if (H > hMax) throw new Error(`Pilar de concreto de ${PILAR_CONC.b_m * 100}x${PILAR_CONC.h_m * 100} cm fica fino demais para ${br(H)} m de altura (o motor só usa essa seção até ${br(hMax, 1)} m). Use pilar metálico ou peça ao engenheiro a seção do pilar de concreto.`);
    }
    const pesoPilarKN = (onde) => (e.pilares === 'metal'
      ? (pilares[onde] ? pilares[onde].kg_m * H * G : 0)
      : PILAR_CONC.b_m * PILAR_CONC.h_m * H * pesoConc);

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
    // Duas contas, fica a maior:
    //  1) carga para baixo: área da sapata = carga / resistência do solo;
    //  2) vento puxando para cima: o peso do concreto da sapata, sozinho, tem de segurar o arrancamento
    //     (sem contar a terra por cima, estaca ou tirante: a favor da segurança nesta parte).
    const Rborda = (g + q) * B * (vao / 2) + pesoPilarKN('borda');
    const Rmeio = (g + q) * B * vao + pesoPilarKN('meio');
    const hS = v(C.fundacao.altura_sapata_m), ladoMin = v(C.fundacao.lado_min_sapata_m);
    const ladoPeso = (R) => Math.max(Math.sqrt(R / e.tensaoSolo), ladoMin);
    // arrancamento de cálculo: sucção majorada menos o peso (telhado e pilar) sem majorar
    const arrBorda = Math.max(0, pSuc * B * (vao / 2) - gF * pesoPilarKN('borda'));
    const arrMeio = nPilMeio ? Math.max(0, pSuc * B * vao - gF * pesoPilarKN('meio')) : 0;
    const ladoArr = (T) => Math.sqrt(T / (gF * pesoConc * hS));
    const nBorda = nPilBorda, nMeio = nPilMeio;
    // lado arredondado para o centímetro de cima: o peso da sapata nunca fica abaixo do arrancamento que ela segura
    const lados = { borda: paraCima(Math.max(ladoPeso(Rborda), ladoArr(arrBorda)), 2), meio: paraCima(Math.max(ladoPeso(Rmeio), ladoArr(arrMeio)), 2) };
    const ladosPeso = { borda: paraCima(ladoPeso(Rborda), 2), meio: paraCima(ladoPeso(Rmeio), 2) };
    const vol = (l) => (nBorda * l.borda ** 2 + nMeio * l.meio ** 2) * hS;
    const volSapatas = vol(lados), volSapatasPeso = vol(ladosPeso);
    const volPilarConc = e.pilares === 'concreto' ? nPilares * PILAR_CONC.b_m * PILAR_CONC.h_m * H : 0;
    const taxaAco = v(C.fundacao.aco_ca50_kg_por_m3);
    const mandaArrancamento = lados.borda > ladosPeso.borda || (nMeio > 0 && lados.meio > ladosPeso.meio);
    if (e.pilares === 'concreto') avisos.push(`Pilar de concreto: seção ${PILAR_CONC.b_m * 100}x${PILAR_CONC.h_m * 100} cm de partida, e o aço dele foi estimado pela mesma taxa da sapata (${taxaAco} kg por m³), que é provisória. O engenheiro dimensiona a seção e a armadura.`);
    avisos.push(`Fundação calculada com solo de ${br(e.tensaoSolo)} kPa. Sem sondagem esse número é chute: faça a sondagem.`);
    if (arrBorda > 0 || arrMeio > 0) {
      avisos.push(mandaArrancamento
        ? `O vento pode puxar a cobertura para cima (até ${br(Math.max(arrBorda, arrMeio), 0)} kN por pilar). Para segurar isso só com o peso do concreto, sem contar a terra por cima, a fundação precisa de ${br(volSapatas + volPilarConc, 1)} m³ de concreto; só pela carga para baixo seriam ${br(volSapatasPeso + volPilarConc, 1)} m³. O engenheiro pode trocar por estaca, bloco mais fundo ou contar a terra, e confere os chumbadores.`
        : `O vento pode puxar a cobertura para cima (até ${br(Math.max(arrBorda, arrMeio), 0)} kN por pilar). O peso da sapata já segura esse arrancamento; o engenheiro confere os chumbadores.`);
    }
    avisos.push('A base do pilar foi considerada presa na fundação. A sapata ainda precisa ser conferida pelo engenheiro para esse esforço de giro (não entra nesta conta).');

    return {
      g, pd, pecas, kgTotal, kgSemPilares: kgTotal - kgPil, principal, terca, nPilares, avisos,
      perfilPilar: { borda: pilares.borda ? pilares.borda.perfil : null, meio: pilares.meio ? pilares.meio.perfil : null },
      fundacao: {
        // Estes quatro números são da sapata SÓ pela carga para baixo (sem o vento). Ficam aqui, com o
        // mesmo nome de antes, porque o fator medido nas licitações de galpão (src/estimar.js) foi
        // calculado contra eles. Para orçar a fundação sem esse fator, use "com_arrancamento".
        sapatas: nBorda + nMeio, lado_borda_m: ladosPeso.borda, lado_meio_m: ladosPeso.meio, altura_m: hS,
        concreto_m3: arred(volSapatasPeso + volPilarConc, 2), aco_ca50_kg: Math.round((volSapatasPeso + volPilarConc) * taxaAco),
        como_ler: 'lado, concreto_m3 e aco_ca50_kg deste nível são da sapata só pela carga para baixo. A fundação que também segura o vento puxando para cima está em com_arrancamento: é esse o número para orçamento.',
        o_que_manda: mandaArrancamento ? 'arrancamento do vento' : 'carga para baixo',
        arrancamento_borda_kN: arred(arrBorda, 1), arrancamento_meio_kN: arred(nMeio ? arrMeio : 0, 1),
        // Sapata que segura as duas coisas: a carga para baixo e o vento puxando para cima (a maior das duas contas).
        com_arrancamento: {
          lado_borda_m: lados.borda, lado_meio_m: lados.meio, altura_m: hS,
          concreto_m3: arred(volSapatas + volPilarConc, 2), aco_ca50_kg: Math.round((volSapatas + volPilarConc) * taxaAco),
        },
        // Mesmo conteúdo do nível de cima, com nome que diz o que é.
        sapata_carga_vertical: {
          lado_borda_m: ladosPeso.borda, lado_meio_m: ladosPeso.meio,
          concreto_m3: arred(volSapatasPeso + volPilarConc, 2), aco_ca50_kg: Math.round((volSapatasPeso + volPilarConc) * taxaAco),
        },
      },
    };
  }

  function montarSaida(r) {
    const kgM2 = r.kgTotal / areaProj, kgM2Sem = r.kgSemPilares / areaProj;
    if (kgM2 > 30) avisos.push(`Estrutura pesada (${br(kgM2, 1)} kg/m²) para esse tamanho. Vale comparar com outro tipo de estrutura (pórtico, treliça ou arco).`);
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
        porticos: posicoes.map((x) => ({ x, tipo: sistema, modulos, vao: arred(vao, 3), alturaPilar: H, flecha: arred(flecha, 3), tirante: sistema === 'arco' })),
        pilares: posicoes.flatMap((x) => Array.from({ length: modulos + 1 }, (_, j) => ({
          x, y: arred(j * vao, 3), altura: H, material: e.pilares,
          perfil: e.pilares === 'metal' ? r.perfilPilar[j === 0 || j === modulos ? 'borda' : 'meio'] : `concreto ${PILAR_CONC.b_m * 100}x${PILAR_CONC.h_m * 100} cm`,
        }))),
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
