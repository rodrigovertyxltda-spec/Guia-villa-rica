// Medir pela foto (pedido do dono, 06/12/2026): a pessoa marca na foto uma referência de tamanho conhecido (régua ou
// trena, folha A4, cartão, porta, azulejo ou piso, outra coisa) e depois o que quer medir (distância com 2 pontos, área
// com vários pontos). Quem faz a conta é o app, aqui; a IA não mede nem escolhe.
//
// Dois jeitos de marcar a referência:
// - 'dois-pontos' (régua ou trena; e também um lado da folha, do cartão ou da peça): escala simples, centímetros por
//   pixel. Só vale para foto tirada de frente.
// - 'quatro-cantos' (folha, cartão, porta, azulejo): os 4 cantos dão duas contas, e cada medida fica com a de margem
//   menor (o campo `metodo` do resultado diz qual):
//   · 'perspectiva': homografia dos 4 cantos para o retângulo de verdade. Corrige a perspectiva e mede certo no plano
//     da referência, mesmo com a foto torta; mas com a referência pequena na foto, o erro do toque vira perspectiva
//     falsa e estraga a escala longe dela.
//   · 'de-frente': só escala e giro (mínimos quadrados dos 4 cantos no retângulo). Não inventa perspectiva; a margem
//     leva a inclinação que os 4 cantos não deixam descartar (veja MARGEM, item 3).
//
// Pontos sempre em pixels da foto medida (origem no canto de cima à esquerda, y para baixo). Cada ponto pode trazer
// `escala`: quantos pixels da tela valia 1 pixel da foto quando a pessoa marcou (o zoom). Distância em cm, área em
// cm²; a tela mostra cm inteiros ou metros com 2 casas (textoDaMedida).
//
// MARGEM (como chegamos nela; a medida é sempre "aproximada"):
// 1. O toque. Cada ponto cai com um erro de uns 0,6 pixel da tela (o arredondamento do toque e o dedo, mesmo com a
//    lupa) mais meio pixel da foto (a borda sai borrada): desvio = √((0,6 ÷ escala)² + 0,5²) pixels da foto. Sem zoom
//    numa tela de 360 px, a foto de 1600 px fica com escala 0,225 e o desvio passa de 2,6 px; aproximando 4 vezes, cai
//    para menos de 1 px. Sem a escala do ponto, o app supõe a foto inteira numa tela de 360 px. erroDoPonto é 2 desvios.
//    A conta é refeita 200 vezes com os pontos sorteados (sorteio com semente fixa: a mesma entrada dá sempre a mesma
//    margem), a da referência junto com a da medida, e a parte do toque é o maior desvio do valor, para cima ou para
//    baixo, que deixa de fora só 2,5% dos sorteios de cada lado. Assim a margem segue a conta de verdade, que não é reta:
//    com a referência pequena e a medida longe dela, um pixel a mais num canto muda muito mais a medida para um lado
//    do que para o outro.
// 2. A folga do tamanho da referência (dados/referencias-de-medida.json, campo folga, em cm): o quanto o tamanho de
//    verdade pode diferir do que foi dito (a porta muda de porta para porta; a folha A4 quase nada). Entra proporcional:
//    folga ÷ tamanho (na área, dos dois lados).
// 3. O modelo. Lente do celular e parede que não é bem plana: 1% no comprimento (2% na área). Com 2 pontos ainda supomos
//    que a foto "de frente" pode estar até 5° torta: o comprimento encurta (1 − cos 5° ≈ 0,4%) e a escala muda ao longo
//    da foto em tan 5° × d ÷ f, onde d é a distância em pixels entre o meio da referência e o meio da medida e f, a
//    distância focal em pixels (a lente do arquivo da foto, quando veio; senão, a lente principal do celular, uns
//    26 mm em 36 mm de filme: f ≈ 0,72 × lado maior). Na área, o dobro (a escala entra ao quadrado).
//    Com 4 cantos "de frente", a inclinação que não dá para descartar é a maior entre 5°, a que o achatamento dos 4
//    cantos mostra (95% dos sorteios do toque; os cantos vistos como se a câmera olhasse bem para eles) e a que a
//    perspectiva dos cantos garante. Para a parede (ou o chão) inclinada esse tanto em relação à linha de visão do meio
//    da referência, para 12 lados (e de frente para essa linha), os pontos vão para o plano pela câmera, a referência é
//    encaixada de novo no retângulo e a medida é refeita; o maior desvio entra na margem. Com a perspectiva, a
//    homografia já corrige: só a lente (1%).
// margem = parte do toque + valor × (folga relativa + modelo) (+ a inclinação, "de frente"). Na tela, a margem é
// arredondada para cima. Acima de 10% do valor, aviso "margem grande"; acima de 20%, o aviso diz para usar uma
// referência maior perto do que vai medir. Medida que vai mais de 5 vezes o tamanho da referência para longe dela
// tem aviso forte ("longe da referência").
//
// QUAL LADO É A LARGURA (4 cantos). Os 4 cantos dizem onde está a referência, mas não qual dos lados marcados é o maior
// de verdade. "O lado que sai mais comprido na foto é o maior" só vale de frente: com a foto inclinada, o lado que vai
// para longe encurta e engana. A lente muda a leitura: com a lente de 2× ou 3× quase não há perspectiva para ler, e a
// folha deitada a 55° sai igual à folha em pé de frente. Por isso:
// 1. A lente: a do arquivo da foto (Exif FocalLengthIn35mmFilm, lida pela tela antes de limpar a foto; só esse número
//    fica guardado), com folga de 20%; sem ela, qualquer lente de 0,4 a 2,5 × o lado maior (da 0,5× à 3× do celular).
// 2. Para cada lente da faixa, a câmera (centro ótico no meio da foto, K a matriz dela) leva o quadrado 1 × 1 nos 4
//    cantos (homografia H) e olha as duas primeiras colunas de K⁻¹·H. Numa câmera de verdade elas são os dois lados do
//    retângulo vistos da câmera, cada uma do tamanho do lado; então e = ln(|coluna 1| ÷ |coluna 2|) diz o quanto o lado
//    do canto 0 ao 1 é maior que o do canto 1 ao 2, já sem a perspectiva. As mesmas colunas dão a inclinação do plano
//    no lugar da referência (achatado pela metade = 60°; de frente dá 0°).
// 3. Só valem as lentes com que os dois lados lidos saem em ângulo reto (com a dúvida): com a lente errada, a
//    perspectiva da foto não fecha um retângulo. A dúvida de e: cada coordenada dos cantos mexida no erro do ponto dela
//    (soma quadrática). Se e fica do mesmo lado do zero em todas as lentes que valem, com a dúvida, vale a câmera e não
//    pergunta nada.
// 4. Se não fica, a foto não diz: o app PERGUNTA "a referência está deitada ou em pé?" antes de medir (`perguntar`;
//    a resposta entra em `posicao`). Deitada: o lado comprido vai de um lado ao outro da foto; em pé, de baixo para
//    cima. Referência com os lados iguais até 1% (a lente) não pergunta: girar não muda a medida além da margem.
// 5. Sem a lente do arquivo, a inclinação é lida com a lente da faixa que deixa a referência com o tamanho certo
//    (quando existe uma); senão, com a principal. "Foto muito torta": a inclinação lida, menos a dúvida dela, passa de
//    50°. "Girar a referência" (trocarLados) continua trocando o lado escolhido.
//
// Regra pura: sem DOM, sem banco, sem relógio, sem rede. Recebe tudo por parâmetro e não altera a entrada. Roda no Node
// e no navegador. Todo texto que sai daqui é texto (a tela escreve como texto, nunca como HTML).

/** Os dois jeitos de medir. */
export const JEITOS = Object.freeze(['dois-pontos', 'quatro-cantos']);

/** O que dá para medir. */
export const TIPOS_DE_MEDIDA = Object.freeze(['distancia', 'area']);

/** Como a referência pede o tamanho: fixo, padrão que a pessoa confirma, ou a pessoa diz. */
export const JEITOS_DE_INFORMAR = Object.freeze(['nao', 'confirma', 'informa']);

/** A posição da referência de 4 cantos, quando a pessoa diz. */
export const POSICOES = Object.freeze(['deitada', 'em-pe']);

/** As contas de uma medida: 2 pontos ('escala'); 4 cantos ('perspectiva' ou 'de-frente'). */
export const METODOS = Object.freeze(['escala', 'perspectiva', 'de-frente']);

/** A frase que acompanha toda medida pela foto. */
export const AVISO_APROXIMADA = 'Medida aproximada. Confira com a trena antes de comprar material.';

/** Pontos de uma área, no máximo. */
export const MAXIMO_DE_PONTOS = 40;

/** Medidas numa foto, no máximo. */
export const MAXIMO_DE_MEDIDAS = 30;

/** Tamanho máximo do nome de uma medida ("parede da sala"). */
export const TAMANHO_DO_NOME = 60;

/** Limites dos avisos e das recusas (veja o comentário do começo). */
export const LIMITES = Object.freeze({
  /** erro do ponto ÷ lado da referência acima disto: aviso "referência pequena" (lado < 25 erros; sem zoom, uns 136 px
   * em 1600). O erro do ponto é 2 desvios (erroDoPonto). */
  referenciaPequena: 0.04,
  /** erro do ponto ÷ lado da referência acima disto: recusa (lado < 5 erros; sem zoom, uns 27 px em 1600). */
  referenciaMinuscula: 0.2,
  /** margem ÷ valor acima disto: aviso "margem grande". */
  margemGrande: 0.1,
  /** margem ÷ valor acima disto: o aviso diz para usar uma referência maior perto do que vai medir. */
  margemMuitoGrande: 0.2,
  /** A medida vai mais longe da referência que isto × o lado maior dela: aviso forte. */
  alcanceGrande: 5,
  /** 2 pontos, área de 4 pontos: lados opostos mais tortos que isto (graus) parecem foto tirada de lado. */
  ladosOpostosGraus: 8,
  /** 4 cantos: inclinação lida pela câmera, menos a dúvida dela, acima disto (graus) é foto bem torta. */
  inclinacaoGrandeGraus: 50,
  /** 4 cantos: com a inclinação lida até isto (graus), a foto parece de frente: o ponto que a perspectiva põe além do
   * horizonte ainda pode ser medido "de frente" (com a margem dela). */
  inclinacaoDeFrenteGraus: 20,
  /** 4 cantos "de frente": a inclinação considerada não passa disto (graus). */
  inclinacaoMaximaGraus: 80,
  /** 4 cantos: canto mais fechado que isto (seno do ângulo) não forma o retângulo visto na foto. */
  senoMinimoDoCanto: Math.sin((10 * Math.PI) / 180),
  /** 4 cantos: ponto mais de 10 vezes mais longe da câmera que a referência (escala da homografia). */
  profundidadeMinima: 0.1,
  /** Dois pontos mais perto que isto (px) estão um em cima do outro. */
  distanciaMinimaPx: 2,
  /** Ponto mais perto que isto (px) de outro lado da área encosta nele. */
  encostaPx: 0.5,
  /** Área mais fina que isto (px) não é área. */
  espessuraMinimaPx: 1,
  /** Lado maior da foto aceito (px). */
  ladoMaximoDaImagem: 20000,
});

/** Constantes da margem e da lente (veja o comentário do começo). */
export const MODELO = Object.freeze({
  /** Desvio do toque, em pixels da tela (o arredondamento do toque e o dedo). */
  toqueNaTela: 0.6,
  /** Desvio da borda borrada, em pixels da foto. */
  borda: 0.5,
  /** Largura da tela suposta quando o ponto não diz a escala (a foto inteira cabe nela). */
  telaSuposta: 360,
  /** Escala aceita num ponto (pixels da tela por pixel da foto). */
  escalaMinima: 0.01,
  escalaMaxima: 50,
  /** Lente e parede não bem plana, no comprimento. */
  lente: 0.01,
  /** 2 pontos (e o mínimo dos 4 cantos "de frente"): quanto a foto "de frente" pode estar torta, em graus. */
  inclinacaoSupostaGraus: 5,
  /** Distância focal ÷ lado maior da foto (lente principal do celular), quando a foto não diz. */
  focalRelativa: 0.72,
  /** Sem a lente do arquivo, a lente de verdade pode ficar entre estas (÷ lado maior): da 0,5× à 3×. */
  focalMinima: 0.4,
  focalMaxima: 2.5,
  /** Em quantos passos a faixa de lentes é lida. */
  lentesDaFaixa: 12,
  /** Quanto os dois lados lidos pela câmera podem fugir do ângulo reto, além da dúvida (cosseno). */
  folgaDoReto: 0.02,
  /** Com a lente do arquivo: folga dela (recorte, arredondamento). */
  folgaDaLenteDoArquivo: 0.2,
  /** A diagonal do filme de 36 × 24 mm (a lente "equivalente a 35 mm" é medida por ela). */
  diagonal35mm: Math.hypot(36, 24),
  /** Lente equivalente a 35 mm aceita do arquivo (mm). */
  lente35mmMinima: 8,
  lente35mmMaxima: 400,
  /** Folga do tamanho quando a referência não diz (cm). */
  folgaPadrao: 0.5,
  /** Quantas vezes a conta é refeita com os pontos sorteados, e a semente do sorteio. */
  sorteios: 200,
  semente: 20261206,
  /** Fração dos sorteios deixada de fora em cada lado. */
  cauda: 0.025,
  /** 4 cantos "de frente": em quantos lados a inclinação é testada. */
  ladosDaInclinacao: 12,
});

/** Textos das recusas e dos avisos. */
export const TEXTOS = Object.freeze({
  'sem-referencia': 'Escolha a referência que aparece na foto.',
  'jeito-invalido': 'Esta referência não se marca desse jeito.',
  'sem-tamanho': 'Diga o tamanho da referência, em centímetros.',
  'tamanho-fora': 'Esse tamanho não parece certo. Confira com a trena.',
  'sem-imagem': 'Não deu para ler o tamanho da foto. Abra a foto de novo.',
  'sem-calibracao': 'Marque a referência antes de medir.',
  'tipo-invalido': 'Escolha se quer medir uma distância ou uma área.',
  'poucos-pontos': 'Faltam pontos para esta medida.',
  'muitos-pontos': 'Pontos demais. Apague alguns e tente de novo.',
  'ponto-invalido': 'Um dos pontos não deu para ler. Marque de novo.',
  'ponto-fora': 'Um ponto ficou fora da foto. Arraste o ponto para dentro da foto.',
  'pontos-iguais': 'Dois pontos ficaram um em cima do outro. Afaste os pontos.',
  'cantos-invalidos': 'Os 4 pontos não formam a referência. Marque de novo, um ponto em cada canto.',
  'referencia-minuscula': 'A referência ficou pequena demais na foto. Aproxime a foto com dois dedos e marque de novo, ou chegue mais perto e tire outra foto.',
  'cruzado': 'As linhas da área se cruzam. Marque os pontos em volta, um depois do outro, sem cruzar.',
  'sem-area': 'Os pontos ficaram em linha reta e não formam uma área.',
  'fora-do-plano': 'Este ponto passa do horizonte da foto: não está na parede ou no chão da referência.',
  'longe-demais': 'Este ponto está longe demais da referência para medir pela foto.',
  'posicao-pendente': 'Diga se a referência está deitada ou em pé antes de medir.',
  'referencia-pequena': 'A referência saiu pequena na foto, e a margem aumenta. Aproxime a foto para marcar, chegue mais perto ou use uma referência maior.',
  'posicao-duvidosa': 'Pela foto, o app não sabe se a referência está deitada ou em pé. Diga como ela está.',
  'muito-torta': 'A foto está bem torta. O app corrige, mas a margem aumenta. Se puder, tire mais de frente.',
  'foto-torta': 'Se o que você marcou é retangular, a foto parece tirada de lado. Com régua ou trena, a medida só vale de frente: tire de novo de frente ou use uma referência de 4 cantos.',
  'margem-grande': 'A margem ficou grande. Chegue mais perto ou use uma referência maior, como a porta.',
  'margem-muito-grande': 'A margem passou de 20%. Para medir longe da referência, use a porta ou a trena como referência, perto do que vai medir.',
  'longe-da-referencia': 'Esta medida vai longe da referência (mais de 5 vezes o tamanho dela). Use uma referência maior, perto do que vai medir, e confira com a trena.',
});

/** O aviso de margem acima de 20%, com o nome da referência ("Para medir longe da folha, …"). */
const LONGE_DA = Object.freeze({
  'folha-a4': 'Para medir longe da folha, use a porta ou a trena como referência.',
  cartao: 'Para medir longe do cartão, use a porta ou a trena como referência.',
  azulejo: 'Para medir longe da peça, use a porta ou a trena como referência.',
  porta: 'Para medir longe da porta, chegue mais perto ou estique a trena perto do que vai medir.',
  regua: 'Para medir longe da trena, estique a trena perto do que vai medir.',
});

const CHAVE = /^[a-z0-9-]{1,40}$/;

// ───────────────────────── pequenos ─────────────────────────

function ehObjeto(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function ehPonto(p) {
  return ehObjeto(p) && typeof p.x === 'number' && typeof p.y === 'number' && Number.isFinite(p.x) && Number.isFinite(p.y);
}

function recusa(motivo, extra = {}) {
  return { ok: false, motivo, texto: TEXTOS[motivo] || '', ...extra };
}

function aviso(tipo, texto) {
  return { tipo, texto: texto || TEXTOS[tipo] };
}

function distancia(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function media(pontos) {
  const n = pontos.length;
  return { x: pontos.reduce((s, p) => s + p.x, 0) / n, y: pontos.reduce((s, p) => s + p.y, 0) / n };
}

// Produto vetorial de (b − a) por (c − a): > 0 quando a → b → c gira no sentido do relógio na tela (y para baixo).
function giro(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function areaAssinada(pontos) {
  let soma = 0;
  for (let i = 0; i < pontos.length; i++) {
    const a = pontos[i];
    const b = pontos[(i + 1) % pontos.length];
    soma += a.x * b.y - b.x * a.y;
  }
  return soma / 2;
}

function perimetro(pontos) {
  let soma = 0;
  for (let i = 0; i < pontos.length; i++) soma += distancia(pontos[i], pontos[(i + 1) % pontos.length]);
  return soma;
}

function escalaValida(e) {
  return typeof e === 'number' && Number.isFinite(e) && e >= MODELO.escalaMinima && e <= MODELO.escalaMaxima;
}

// Cópia do ponto: x, y e, quando veio, a escala da tela em que foi marcado.
function copiaDoPonto(p) {
  return escalaValida(p.escala) ? { x: p.x, y: p.y, escala: p.escala } : { x: p.x, y: p.y };
}

function graus(radianos) {
  return (radianos * 180) / Math.PI;
}

// Ângulo entre duas retas (sem sentido), em graus, de 0 a 90.
function anguloEntreRetas(u, v) {
  const nu = Math.hypot(u.x, u.y);
  const nv = Math.hypot(v.x, v.y);
  if (!(nu > 0) || !(nv > 0)) return 0;
  const cos = Math.min(1, Math.abs(u.x * v.x + u.y * v.y) / (nu * nv));
  return graus(Math.acos(cos));
}

/**
 * Número no jeito do Brasil com casas fixas: 3.1 vira "3,10"; 1234.5 vira "1.234,50".
 * @param {number} valor
 * @param {number} [casas]
 * @returns {string} "—" quando não é número
 */
export function numeroNaTela(valor, casas = 2) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '—';
  const fixo = Math.abs(valor).toFixed(casas);
  const [inteiro, fracao] = fixo.split('.');
  const texto = inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fracao ? `,${fracao}` : '');
  return valor < 0 && Number(fixo) !== 0 ? `-${texto}` : texto;
}

// Número digitado: 29.7, "29,7", "1.000", "80 cm". null quando não dá para ler.
function lerNumero(bruto) {
  if (typeof bruto === 'number') return Number.isFinite(bruto) ? bruto : null;
  if (typeof bruto !== 'string') return null;
  let t = bruto.trim().toLowerCase().replace(/\s*cm$/, '').replace(/\s+/g, '');
  if (!t || t.length > 20) return null;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// ───────────────────────── referências (dados/referencias-de-medida.json) ─────────────────────────

/**
 * A referência pela chave ('regua', 'folha-a4', 'cartao', 'porta', 'azulejo', 'outra').
 * @param {object} dados o JSON de dados/referencias-de-medida.json
 * @param {string} chave
 * @returns {object|null}
 */
export function referenciaDaChave(dados, chave) {
  if (!ehObjeto(dados) || !Array.isArray(dados.referencias) || typeof chave !== 'string') return null;
  return dados.referencias.find((r) => ehObjeto(r) && r.chave === chave) || null;
}

function tamanhoValido(tamanho, jeito, minimo, maximo) {
  const dentro = (n) => typeof n === 'number' && Number.isFinite(n) && n >= minimo && n <= maximo;
  if (!ehObjeto(tamanho)) return false;
  return jeito === 'dois-pontos' ? dentro(tamanho.comprimento) : dentro(tamanho.largura) && dentro(tamanho.altura);
}

/**
 * Confere o arquivo de referências (para o teste e para quem for mudar o arquivo).
 * @param {unknown} dados
 * @returns {string[]} os problemas (vazio quando está certo)
 */
export function conferirReferencias(dados) {
  const problemas = [];
  if (!ehObjeto(dados)) return ['o arquivo não é um objeto'];
  if (typeof dados.aviso !== 'string' || !dados.aviso.trim()) problemas.push('falta o aviso');
  if (!Array.isArray(dados.comoFotografar) || !dados.comoFotografar.length) problemas.push('falta comoFotografar');
  else {
    for (const passo of dados.comoFotografar) {
      if (!ehObjeto(passo) || !CHAVE.test(passo.chave || '') || typeof passo.texto !== 'string' || !passo.texto.trim()) problemas.push('passo de comoFotografar sem chave ou texto');
    }
  }
  if (!ehObjeto(dados.jeitos) || JEITOS.some((j) => !ehObjeto(dados.jeitos[j]) || typeof dados.jeitos[j].texto !== 'string')) problemas.push('falta o texto de cada jeito');
  if (!Array.isArray(dados.referencias) || !dados.referencias.length) return [...problemas, 'sem referências'];
  const vistas = new Set();
  for (const r of dados.referencias) {
    const nome = ehObjeto(r) && typeof r.chave === 'string' ? r.chave : '?';
    if (!ehObjeto(r) || !CHAVE.test(r.chave || '')) { problemas.push(`${nome}: chave`); continue; }
    if (vistas.has(r.chave)) problemas.push(`${nome}: chave repetida`);
    vistas.add(r.chave);
    if (typeof r.nome !== 'string' || !r.nome.trim()) problemas.push(`${nome}: nome`);
    if (!Array.isArray(r.jeitos) || !r.jeitos.length || r.jeitos.some((j) => !JEITOS.includes(j))) problemas.push(`${nome}: jeitos`);
    if (!JEITOS_DE_INFORMAR.includes(r.informa)) problemas.push(`${nome}: informa`);
    if (typeof r.folga !== 'number' || !(r.folga >= 0)) problemas.push(`${nome}: folga`);
    for (const campo of ['comoUsar', 'marcar']) {
      if (typeof r[campo] !== 'string' || !r[campo].trim() || r[campo].length > 240) problemas.push(`${nome}: ${campo}`);
    }
    for (const campo of ['marcarDoisPontos', 'perguntaDoisPontos']) {
      if (r[campo] !== undefined && (typeof r[campo] !== 'string' || !r[campo].trim() || r[campo].length > 240)) problemas.push(`${nome}: ${campo}`);
    }
    const minimo = typeof r.minimo === 'number' ? r.minimo : 1;
    const maximo = typeof r.maximo === 'number' ? r.maximo : 1000;
    if (!(minimo > 0 && maximo > minimo)) problemas.push(`${nome}: mínimo e máximo`);
    const jeito = Array.isArray(r.jeitos) ? r.jeitos[0] : null;
    if (r.informa === 'nao' || r.informa === 'confirma') {
      // Um jeito só; ou 4 cantos e, com 2 pontas, um lado do mesmo retângulo (folha, cartão).
      const jeitosCertos = r.jeitos?.length === 1 || (r.jeitos?.length === 2 && jeito === 'quatro-cantos' && r.jeitos[1] === 'dois-pontos');
      if (!jeitosCertos || !tamanhoValido(r.tamanho, jeito, 0.1, 10000)) problemas.push(`${nome}: tamanho`);
    } else if (r.informa === 'informa') {
      if (r.tamanho !== null && r.tamanho !== undefined) problemas.push(`${nome}: tamanho deve ficar vazio (a pessoa informa)`);
      if (typeof r.pergunta !== 'string' || !r.pergunta.trim()) problemas.push(`${nome}: pergunta`);
    }
    if (r.informa === 'confirma' && (typeof r.pergunta !== 'string' || !r.pergunta.trim())) problemas.push(`${nome}: pergunta`);
    if (r.opcoes !== undefined) {
      if (!Array.isArray(r.opcoes) || r.opcoes.some((o) => !tamanhoValido(o, 'quatro-cantos', minimo, maximo))) problemas.push(`${nome}: opções`);
    }
  }
  return problemas;
}

/**
 * O tamanho de verdade da referência, conferido.
 * @param {object} referencia uma referência do arquivo
 * @param {unknown} [informado] o que a pessoa disse: número ou texto ("29,7") para 2 pontos, ou
 *   {comprimento} | {largura, altura} (números ou textos)
 * @param {string} [jeito] 'dois-pontos' ou 'quatro-cantos' (padrão: o primeiro da referência)
 * @returns {{ok: true, jeito: string, tamanho: {comprimento: number}|{largura: number, altura: number}, folga: number,
 *   confirmar: boolean} | {ok: false, motivo: string, texto: string}}
 */
export function tamanhoDaReferencia(referencia, informado, jeito) {
  if (!ehObjeto(referencia) || !Array.isArray(referencia.jeitos) || !referencia.jeitos.length) return recusa('sem-referencia');
  const escolhido = jeito === undefined || jeito === null ? referencia.jeitos[0] : jeito;
  if (!JEITOS.includes(escolhido) || !referencia.jeitos.includes(escolhido)) return recusa('jeito-invalido');
  const folga = typeof referencia.folga === 'number' && referencia.folga >= 0 ? referencia.folga : MODELO.folgaPadrao;
  const minimo = typeof referencia.minimo === 'number' && referencia.minimo > 0 ? referencia.minimo : 1;
  const maximo = typeof referencia.maximo === 'number' && referencia.maximo > minimo ? referencia.maximo : 1000;
  const fixo = referencia.informa === 'nao';
  const padrao = ehObjeto(referencia.tamanho) ? referencia.tamanho : null;

  let tamanho = null;
  if (fixo && escolhido === 'dois-pontos' && padrao && Number.isFinite(padrao.largura) && Number.isFinite(padrao.altura)) {
    // Um lado do retângulo de tamanho fixo (a folha, o cartão): o lado comprido, a não ser que a pessoa diga o outro.
    const lados = [Math.max(padrao.largura, padrao.altura), Math.min(padrao.largura, padrao.altura)];
    let comprimento = lados[0];
    if (ehObjeto(informado) && informado.lado === 'menor') comprimento = lados[1];
    else if (!(ehObjeto(informado) && informado.lado === 'maior')) {
      const lido = lerTamanho(informado, 'dois-pontos');
      if (lido === null) return recusa('tamanho-fora');
      if (lido !== 'vazio') {
        const lado = lados.find((l) => Math.abs(l - lido.comprimento) < 0.01);
        if (lado === undefined) return recusa('tamanho-fora');
        comprimento = lado;
      }
    }
    tamanho = { comprimento };
  } else if (fixo) {
    tamanho = padrao;
  } else {
    const lido = lerTamanho(informado, escolhido);
    if (lido === 'vazio') tamanho = referencia.informa === 'confirma' ? padrao : null;
    else if (lido === null) return recusa('tamanho-fora');
    else tamanho = lido;
  }
  if (!tamanho) return recusa('sem-tamanho');
  const limiteBaixo = fixo ? 0.1 : minimo;
  const limiteAlto = fixo ? 10000 : maximo;
  if (!tamanhoValido(tamanho, escolhido, limiteBaixo, limiteAlto)) return recusa('tamanho-fora');
  const limpo = escolhido === 'dois-pontos' ? { comprimento: tamanho.comprimento } : { largura: tamanho.largura, altura: tamanho.altura };
  return { ok: true, jeito: escolhido, tamanho: limpo, folga, confirmar: referencia.informa === 'confirma' };
}

// O que a pessoa disse do tamanho: 'vazio' (não disse), null (não deu para ler) ou o tamanho em números.
function lerTamanho(informado, jeito) {
  if (informado === undefined || informado === null || informado === '') return 'vazio';
  if (jeito === 'dois-pontos') {
    const bruto = ehObjeto(informado) ? informado.comprimento : informado;
    if (bruto === undefined || bruto === null || bruto === '') return 'vazio';
    const n = lerNumero(bruto);
    return n === null ? null : { comprimento: n };
  }
  if (!ehObjeto(informado)) return null;
  const vazio = (v) => v === undefined || v === null || v === '';
  if (vazio(informado.largura) && vazio(informado.altura)) return 'vazio';
  const largura = lerNumero(informado.largura);
  const altura = lerNumero(informado.altura);
  return largura === null || altura === null ? null : { largura, altura };
}

// ───────────────────────── homografia ─────────────────────────

// Resolve A·x = b (Gauss com pivô parcial). null quando o sistema não tem uma resposta só.
function resolver(A, b) {
  const n = b.length;
  const m = A.map((linha, i) => [...linha, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivo = col;
    for (let i = col + 1; i < n; i++) if (Math.abs(m[i][col]) > Math.abs(m[pivo][col])) pivo = i;
    if (!(Math.abs(m[pivo][col]) > 1e-10)) return null;
    [m[col], m[pivo]] = [m[pivo], m[col]];
    for (let i = col + 1; i < n; i++) {
      const f = m[i][col] / m[col][col];
      if (f === 0) continue;
      for (let j = col; j <= n; j++) m[i][j] -= f * m[col][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = m[i][n];
    for (let j = i + 1; j < n; j++) s -= m[i][j] * x[j];
    x[i] = s / m[i][i];
  }
  return x.every(Number.isFinite) ? x : null;
}

function multiplicar(A, B) {
  const C = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += A[i * 3 + k] * B[k * 3 + j];
      C[i * 3 + j] = s;
    }
  }
  return C;
}

// Leva o centro dos pontos para a origem e a distância média para √2 (deixa a conta estável com pixels grandes).
function normalizacao(pontos) {
  const c = media(pontos);
  const d = pontos.reduce((s, p) => s + distancia(p, c), 0) / pontos.length;
  if (!(d > 0)) return null;
  const s = Math.SQRT2 / d;
  return [s, 0, -s * c.x, 0, s, -s * c.y, 0, 0, 1];
}

/**
 * Inversa de uma homografia (matriz 3 × 3 em lista de 9, linha por linha).
 * @param {number[]} H
 * @returns {number[]|null} null quando não tem inversa
 */
export function inverterHomografia(H) {
  if (!Array.isArray(H) || H.length !== 9 || !H.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const [a, b, c, d, e, f, g, h, i] = H;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const escala = Math.max(...H.map(Math.abs));
  if (!(Math.abs(det) > 1e-14 * escala ** 3)) return null;
  const inv = [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
  return normalizarHomografia(inv);
}

function normalizarHomografia(H) {
  const fator = Math.abs(H[8]) > 1e-12 ? H[8] : Math.hypot(...H);
  const N = H.map((v) => v / fator);
  return N.every(Number.isFinite) ? N : null;
}

/**
 * Aplica a homografia a um ponto.
 * @param {number[]} H
 * @param {{x: number, y: number}} p
 * @returns {{x: number, y: number}|null} null quando o ponto vai para o infinito (está no horizonte)
 */
export function aplicarHomografia(H, p) {
  if (!Array.isArray(H) || H.length !== 9 || !ehPonto(p)) return null;
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (!(Math.abs(w) > 1e-12)) return null;
  const x = (H[0] * p.x + H[1] * p.y + H[2]) / w;
  const y = (H[3] * p.x + H[4] * p.y + H[5]) / w;
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

/**
 * A homografia que leva os 4 pontos `de` nos 4 pontos `para` (na mesma ordem). Conta direta de 4 pares (8 equações),
 * com os pontos normalizados antes.
 * @param {Array<{x: number, y: number}>} de
 * @param {Array<{x: number, y: number}>} para
 * @returns {number[]|null} matriz 3 × 3 em lista de 9 (com H[8] = 1 quando dá), ou null quando 3 pontos estão em linha
 */
export function homografia(de, para) {
  if (!Array.isArray(de) || !Array.isArray(para) || de.length !== 4 || para.length !== 4) return null;
  if (![...de, ...para].every(ehPonto)) return null;
  const Td = normalizacao(de);
  const Tp = normalizacao(para);
  if (!Td || !Tp) return null;
  const a = de.map((p) => aplicarHomografia(Td, p));
  const b = para.map((p) => aplicarHomografia(Tp, p));
  const A = [];
  const rhs = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = a[i];
    const { x: u, y: v } = b[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    rhs.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    rhs.push(v);
  }
  const h = resolver(A, rhs);
  if (!h) return null;
  // Três pontos em linha de um lado e não do outro: a conta sai, mas a matriz achata o plano (sem inversa). Com os
  // pontos normalizados, a matriz boa tem determinante perto de 1; a achatada, perto de zero.
  const [a0, a1, a2, a3, a4, a5, a6, a7] = h;
  const det = a0 * (a4 - a5 * a7) - a1 * (a3 - a5 * a6) + a2 * (a3 * a7 - a4 * a6);
  if (!(Math.abs(det) > 1e-8)) return null;
  const TpInv = inverterHomografia(Tp);
  if (!TpInv) return null;
  return normalizarHomografia(multiplicar(TpInv, multiplicar([...h, 1], Td)));
}

// ───────────────────────── pontos ─────────────────────────

/**
 * O tamanho da foto, conferido.
 * @param {unknown} imagem {largura, altura} em pixels
 * @returns {{largura: number, altura: number}|null}
 */
export function imagemValida(imagem) {
  if (!ehObjeto(imagem)) return null;
  const { largura, altura } = imagem;
  const bom = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= LIMITES.ladoMaximoDaImagem;
  return bom(largura) && bom(altura) ? { largura, altura } : null;
}

/**
 * O erro de um toque, em pixels da foto: 2 desvios, com desvio = √((0,6 ÷ escala)² + 0,5²) (veja o comentário do
 * começo). Sem a escala, a foto inteira numa tela de 360 px.
 * @param {{largura: number, altura: number}} imagem
 * @param {number} [escala] pixels da tela por pixel da foto quando o ponto foi marcado (o zoom)
 * @returns {number}
 */
export function erroDoPonto(imagem, escala) {
  const img = imagemValida(imagem);
  if (!img) return NaN;
  const e = escalaValida(escala) ? escala : MODELO.telaSuposta / Math.max(img.largura, img.altura);
  return 2 * Math.hypot(MODELO.toqueNaTela / e, MODELO.borda);
}

// O erro de cada ponto (o mesmo para todos quando a entrada diz `toque`).
function errosDosPontos(pontos, imagem, toque) {
  return pontos.map((p) => (toque > 0 ? toque : erroDoPonto(imagem, p.escala)));
}

// Os pontos marcados: quantos, números de verdade e dentro da foto. Devolve cópias.
function conferirPontos(pontos, imagem, minimo, maximo) {
  if (!Array.isArray(pontos) || pontos.length < minimo) return recusa('poucos-pontos', { faltam: minimo - (Array.isArray(pontos) ? pontos.length : 0) });
  if (pontos.length > maximo) return recusa('muitos-pontos');
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    if (!ehPonto(p)) return recusa('ponto-invalido', { ponto: i });
    if (p.x < 0 || p.y < 0 || p.x > imagem.largura || p.y > imagem.altura) return recusa('ponto-fora', { ponto: i });
  }
  return { ok: true, pontos: pontos.map(copiaDoPonto) };
}

/**
 * Põe os 4 cantos marcados em ordem, em volta, no sentido do relógio na tela, a começar pelo de cima à esquerda; e
 * confere que eles formam um quadrilátero convexo (o que um retângulo vira na foto, mesmo torta).
 * @param {Array<{x: number, y: number}>} pontos os 4 cantos, em qualquer ordem
 * @returns {{ok: true, cantos: Array<{x: number, y: number}>, ordem: number[]} | {ok: false, motivo: string, texto: string}}
 *   `ordem`: a posição, na lista marcada, de cada canto devolvido
 */
export function ordenarCantos(pontos) {
  if (!Array.isArray(pontos) || pontos.length !== 4) return recusa('poucos-pontos');
  if (!pontos.every(ehPonto)) return recusa('ponto-invalido', { ponto: pontos.findIndex((p) => !ehPonto(p)) });
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      if (distancia(pontos[i], pontos[j]) < LIMITES.distanciaMinimaPx) return recusa('pontos-iguais', { ponto: j });
    }
  }
  const c = media(pontos);
  const volta = pontos.map((p, i) => ({ p, i, a: Math.atan2(p.y - c.y, p.x - c.x) })).sort((u, v) => u.a - v.a || u.i - v.i);
  for (let k = 0; k < 4; k++) {
    const a = volta[k].p;
    const b = volta[(k + 1) % 4].p;
    const d = volta[(k + 2) % 4].p;
    const seno = giro(a, b, d) / (distancia(a, b) * distancia(b, d));
    if (!(seno >= LIMITES.senoMinimoDoCanto)) return recusa('cantos-invalidos');
  }
  let inicio = 0;
  for (let k = 1; k < 4; k++) {
    const s = volta[k].p.x + volta[k].p.y;
    const t = volta[inicio].p.x + volta[inicio].p.y;
    if (s < t || (s === t && volta[k].p.y < volta[inicio].p.y)) inicio = k;
  }
  const ordenados = [0, 1, 2, 3].map((k) => volta[(inicio + k) % 4]);
  return { ok: true, cantos: ordenados.map((v) => copiaDoPonto(v.p)), ordem: ordenados.map((v) => v.i) };
}

// Dois lados [a, b] e [c, d] se cruzam ou se encostam (com folga de meio pixel)?
function seEncostam(a, b, c, d) {
  const o1 = giro(a, b, c);
  const o2 = giro(a, b, d);
  const o3 = giro(c, d, a);
  const o4 = giro(c, d, b);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  const tol = LIMITES.encostaPx;
  return distanciaAoLado(c, a, b) <= tol || distanciaAoLado(d, a, b) <= tol || distanciaAoLado(a, c, d) <= tol || distanciaAoLado(b, c, d) <= tol;
}

function distanciaAoLado(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (!(l2 > 0)) return distancia(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/**
 * Confere que os pontos formam uma área simples (o contorno não se cruza nem encosta em si mesmo).
 * @param {Array<{x: number, y: number}>} pontos em pixels, na ordem em que foram marcados
 * @returns {{ok: true, area: number, perimetro: number} | {ok: false, motivo: string, texto: string, ponto?: number,
 *   lados?: number[]}} área em pixels²; `lados`: os dois lados que se cruzam (lado i vai do ponto i ao seguinte)
 */
export function conferirPoligono(pontos) {
  if (!Array.isArray(pontos) || pontos.length < 3) return recusa('poucos-pontos');
  if (pontos.length > MAXIMO_DE_PONTOS) return recusa('muitos-pontos');
  if (!pontos.every(ehPonto)) return recusa('ponto-invalido', { ponto: pontos.findIndex((p) => !ehPonto(p)) });
  const n = pontos.length;
  for (let i = 0; i < n; i++) {
    if (distancia(pontos[i], pontos[(i + 1) % n]) < LIMITES.distanciaMinimaPx) return recusa('pontos-iguais', { ponto: (i + 1) % n });
  }
  // Todos em linha: a reta pelo primeiro ponto e pelo mais longe dele.
  let longe = 1;
  for (let i = 2; i < n; i++) if (distancia(pontos[0], pontos[i]) > distancia(pontos[0], pontos[longe])) longe = i;
  if (pontos.every((p) => distanciaDaReta(p, pontos[0], pontos[longe]) < LIMITES.espessuraMinimaPx)) return recusa('sem-area');
  // Lado que volta por cima do anterior (ponta fina).
  for (let i = 0; i < n; i++) {
    const a = pontos[(i + n - 1) % n];
    const b = pontos[i];
    const c = pontos[(i + 1) % n];
    const u = { x: b.x - a.x, y: b.y - a.y };
    const v = { x: c.x - b.x, y: c.y - b.y };
    const seno = (u.x * v.y - u.y * v.x) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
    if (Math.abs(seno) < 1e-3 && u.x * v.x + u.y * v.y < 0) return recusa('cruzado', { lados: [(i + n - 1) % n, i] });
  }
  // Lados que não são vizinhos não podem se cruzar nem se encostar.
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (seEncostam(pontos[i], pontos[(i + 1) % n], pontos[j], pontos[(j + 1) % n])) return recusa('cruzado', { lados: [i, j] });
    }
  }
  const area = Math.abs(areaAssinada(pontos));
  const volta = perimetro(pontos);
  if (!((2 * area) / volta >= LIMITES.espessuraMinimaPx)) return recusa('sem-area');
  return { ok: true, area, perimetro: volta };
}

function distanciaDaReta(p, a, b) {
  const l = distancia(a, b);
  return l > 0 ? Math.abs(giro(a, b, p)) / l : distancia(p, a);
}

// ───────────────────────── a lente (do arquivo da foto) ─────────────────────────

/**
 * A lente da foto, lida do arquivo original antes de limpar (Exif FocalLengthIn35mmFilm, a lente "equivalente a
 * 35 mm"). Só esse número sai daqui: nada de lugar, aparelho ou data.
 * @param {Uint8Array} bytes o começo do arquivo JPEG (os primeiros 128 KB bastam)
 * @returns {number|null} milímetros, ou null quando o arquivo não diz (ou não é JPEG)
 */
export function lenteDoExif(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  for (let voltas = 0; voltas < 64 && i + 4 <= bytes.length; voltas++) {
    if (bytes[i] !== 0xff) return null;
    const marcador = bytes[i + 1];
    if (marcador === 0xd9 || marcador === 0xda) return null; // fim do arquivo ou começo da imagem
    if (marcador === 0xff) {
      i += 1;
      continue;
    }
    const tamanho = (bytes[i + 2] << 8) | bytes[i + 3];
    if (tamanho < 2) return null;
    const fim = Math.min(bytes.length, i + 2 + tamanho);
    const exif = marcador === 0xe1 && i + 10 <= fim && [0x45, 0x78, 0x69, 0x66, 0, 0].every((v, k) => bytes[i + 4 + k] === v);
    if (exif) {
      const lente = lenteDoTiff(bytes, i + 10, fim);
      return lente;
    }
    i += 2 + tamanho;
  }
  return null;
}

function lenteDoTiff(b, inicio, fim) {
  if (inicio + 8 > fim) return null;
  const doIntel = b[inicio] === 0x49 && b[inicio + 1] === 0x49;
  const daMotorola = b[inicio] === 0x4d && b[inicio + 1] === 0x4d;
  if (!doIntel && !daMotorola) return null;
  const u16 = (o) => (o + 2 > fim ? -1 : doIntel ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o) => (o + 4 > fim ? -1 : doIntel ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)) + b[o + 3] * 0x1000000 : b[o] * 0x1000000 + ((b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]));
  if (u16(inicio + 2) !== 42) return null;
  // A entrada de uma marca numa lista (IFD): 2 bytes da marca, 2 do tipo, 4 da contagem e 4 do valor.
  const procurar = (lista, marca) => {
    const n = u16(lista);
    if (n < 0 || n > 500) return -1;
    for (let k = 0; k < n; k++) {
      const e = lista + 2 + 12 * k;
      if (e + 12 > fim) return -1;
      if (u16(e) === marca) return e;
    }
    return -1;
  };
  const deslocamento = u32(inicio + 4);
  if (deslocamento < 8) return null;
  const ponteiro = procurar(inicio + deslocamento, 0x8769);
  if (ponteiro < 0) return null;
  const listaExif = u32(ponteiro + 8);
  if (listaExif < 8) return null;
  const entrada = procurar(inicio + listaExif, 0xa405);
  if (entrada < 0 || u16(entrada + 2) !== 3) return null;
  const mm = u16(entrada + 8);
  return mm >= MODELO.lente35mmMinima && mm <= MODELO.lente35mmMaxima ? mm : null;
}

/**
 * A lente para a conta: a do arquivo (com folga de 20%) ou, sem ela, a principal do celular e a faixa da 0,5× à 3×.
 * @param {{largura: number, altura: number}} imagem
 * @param {unknown} lente35mm o que lenteDoExif devolveu
 * @returns {{base: number, minima: number, maxima: number, doArquivo: boolean}} distâncias focais em pixels da foto
 */
export function lenteDaFoto(imagem, lente35mm) {
  const img = imagemValida(imagem);
  if (!img) return null;
  const L = Math.max(img.largura, img.altura);
  if (typeof lente35mm === 'number' && Number.isFinite(lente35mm) && lente35mm >= MODELO.lente35mmMinima && lente35mm <= MODELO.lente35mmMaxima) {
    const base = (lente35mm * Math.hypot(img.largura, img.altura)) / MODELO.diagonal35mm;
    const folga = 1 + MODELO.folgaDaLenteDoArquivo;
    return { base, minima: base / folga, maxima: base * folga, doArquivo: true };
  }
  return { base: MODELO.focalRelativa * L, minima: MODELO.focalMinima * L, maxima: MODELO.focalMaxima * L, doArquivo: false };
}

// ───────────────────────── a câmera (4 cantos: qual lado é a largura) ─────────────────────────

const QUADRADO = Object.freeze([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }].map(Object.freeze));

// O que a câmera de distância focal f (pixels; centro no meio da foto) lê dos 4 cantos em ordem, a partir de
// H = homografia do quadrado 1 × 1 nos cantos: e = ln(lado do canto 0 ao 1 ÷ lado do canto 1 ao 2), de verdade (sem a
// perspectiva); reto = cosseno do ângulo entre os dois lados vistos da câmera (num retângulo de verdade, 0); e a
// inclinação do plano (graus) vista no lugar da referência. null quando a conta não fecha. Veja o comentário do começo.
function leituraDaCamera(H, imagem, f) {
  if (!H || !(f > 0)) return null;
  const cx = imagem.largura / 2;
  const cy = imagem.altura / 2;
  // Coluna j de K⁻¹·H.
  const coluna = (j) => [(H[j] - cx * H[6 + j]) / f, (H[3 + j] - cy * H[6 + j]) / f, H[6 + j]];
  const c1 = coluna(0);
  const c2 = coluna(1);
  const c3 = coluna(2);
  const n1 = Math.hypot(...c1);
  const n2 = Math.hypot(...c2);
  if (!(n1 > 0) || !(n2 > 0)) return null;
  const e = Math.log(n1 / n2);
  const reto = (c1[0] * c2[0] + c1[1] * c2[1] + c1[2] * c2[2]) / (n1 * n2);
  // A inclinação do plano vista no lugar da referência: o ângulo entre a normal do plano (c1 × c2) e a linha de visão
  // do meio da referência (X = K⁻¹·H·(½, ½, 1)). De frente para a câmera dá 0°, em qualquer lugar da foto.
  const normal = [c1[1] * c2[2] - c1[2] * c2[1], c1[2] * c2[0] - c1[0] * c2[2], c1[0] * c2[1] - c1[1] * c2[0]];
  const nn = Math.hypot(...normal);
  const X = [0, 1, 2].map((i) => c1[i] / 2 + c2[i] / 2 + c3[i]);
  const nx = Math.hypot(...X);
  if (!(nn > 0) || !(nx > 0)) return null;
  const inclinacao = graus(Math.acos(Math.min(1, Math.abs(normal[0] * X[0] + normal[1] * X[1] + normal[2] * X[2]) / (nn * nx))));
  return Number.isFinite(e) && Number.isFinite(inclinacao) && Number.isFinite(reto) ? { e, reto, inclinacao } : null;
}

// As homografias dos cantos mexidos (cada coordenada, para mais e para menos, no erro do ponto dela), para a dúvida.
function cantosMexidos(cantos, erros) {
  const lista = [];
  for (let i = 0; i < 4; i++) {
    for (const eixo of ['x', 'y']) {
      lista.push([homografia(QUADRADO, mexido(cantos, i, eixo, erros[i])), homografia(QUADRADO, mexido(cantos, i, eixo, -erros[i]))]);
    }
  }
  return lista;
}

// A dúvida da leitura (e, reto e inclinação) com a lente f: soma quadrática das metades das diferenças.
function duvidaDaLeitura(mexidos, imagem, f) {
  const soma = { e: 0, reto: 0, inclinacao: 0 };
  for (const [Hmais, Hmenos] of mexidos) {
    const mais = leituraDaCamera(Hmais, imagem, f);
    const menos = leituraDaCamera(Hmenos, imagem, f);
    if (!mais || !menos) return { e: Infinity, reto: Infinity, inclinacao: Infinity };
    for (const k of ['e', 'reto', 'inclinacao']) soma[k] += ((mais[k] - menos[k]) / 2) ** 2;
  }
  return { e: Math.sqrt(soma.e), reto: Math.sqrt(soma.reto), inclinacao: Math.sqrt(soma.inclinacao) };
}

// Qual par de lados opostos fica mais deitado na foto: 0 (do canto 0 ao 1 e do 3 ao 2) ou 1 (do 1 ao 2 e do 0 ao 3).
function parDeitado(cantos) {
  const a = { x: cantos[1].x - cantos[0].x + cantos[2].x - cantos[3].x, y: cantos[1].y - cantos[0].y + cantos[2].y - cantos[3].y };
  const b = { x: cantos[2].x - cantos[1].x + cantos[3].x - cantos[0].x, y: cantos[2].y - cantos[1].y + cantos[3].y - cantos[0].y };
  const deitadoA = Math.abs(a.x) / (Math.hypot(a.x, a.y) || 1);
  const deitadoB = Math.abs(b.x) / (Math.hypot(b.x, b.y) || 1);
  return deitadoA >= deitadoB ? 0 : 1;
}

// A lente, entre minima e maxima, com que a câmera lê e = alvo (o tamanho certo da referência). null quando nenhuma.
function lenteQueDa(H, imagem, alvo, minima, maxima) {
  const passos = 16;
  const lente = (k) => minima * (maxima / minima) ** (k / passos);
  let antes = null;
  for (let k = 0; k <= passos; k++) {
    const f = lente(k);
    const r = leituraDaCamera(H, imagem, f);
    if (!r) {
      antes = null;
      continue;
    }
    const agora = { f, d: r.e - alvo };
    if (antes && Math.sign(antes.d) !== Math.sign(agora.d)) {
      let [de, ate] = [antes, agora];
      for (let i = 0; i < 40; i++) {
        const f2 = Math.sqrt(de.f * ate.f);
        const r2 = leituraDaCamera(H, imagem, f2);
        if (!r2) break;
        const meio = { f: f2, d: r2.e - alvo };
        if (Math.sign(meio.d) === Math.sign(de.d)) de = meio;
        else ate = meio;
      }
      return Math.sqrt(de.f * ate.f);
    }
    antes = agora;
  }
  return null;
}

/**
 * Qual lado dos 4 cantos fica com o tamanho maior de verdade (veja o comentário do começo).
 * @param {Array<{x: number, y: number}>} cantos em ordem (ordenarCantos)
 * @param {{largura: number, altura: number}} imagem
 * @param {number[]} erros erro de cada canto, em pixels
 * @param {number} maior o lado maior da referência (cm)
 * @param {number} menor o lado menor (cm)
 * @param {{base: number, minima: number, maxima: number, doArquivo: boolean}} lente lenteDaFoto
 * @param {string|null} posicao o que a pessoa disse ('deitada' ou 'em-pe'), ou null
 * @returns {{aEhMaior: boolean, pela: 'camera'|'foto'|'pessoa', perguntar: boolean, inclinacao: number|null,
 *   inclinacaoCerta: number, torta: boolean, focal: number}}
 *   aEhMaior: o lado do canto 0 ao 1 é o maior; pela: quem decidiu; perguntar: a foto não diz e a pessoa não disse;
 *   inclinacao: graus lidos (null se não deu); inclinacaoCerta: a inclinação lida menos 2 dúvidas (nunca menos de 0);
 *   torta: a inclinação lida, menos a dúvida dela, passa do limite; focal: a lente usada na leitura (pixels)
 */
function escolherLados(cantos, imagem, erros, maior, menor, lente, posicao) {
  const l = [0, 1, 2, 3].map((k) => distancia(cantos[k], cantos[(k + 1) % 4]));
  const naFoto = Math.log((l[0] + l[2]) / (l[1] + l[3]));
  const pelaFoto = naFoto >= 0;
  const diferenca = Math.log(maior / menor);
  const importa = diferenca > Math.log(1 + MODELO.lente);
  const deitadoA = parDeitado(cantos) === 0;
  const H = homografia(QUADRADO, cantos);
  const mexidos = cantosMexidos(cantos, erros);
  const base = leituraDaCamera(H, imagem, lente.base);
  const duvidaBase = duvidaDaLeitura(mexidos, imagem, lente.base);
  // e em toda a faixa de lentes; só valem as lentes com que os dois lados saem em ângulo reto (com a dúvida): com a
  // lente errada, a perspectiva da foto não fecha um retângulo.
  const faixa = [lente.base];
  for (let k = 0; k <= MODELO.lentesDaFaixa; k++) faixa.push(lente.minima * (lente.maxima / lente.minima) ** (k / MODELO.lentesDaFaixa));
  const lidas = [];
  for (const f of faixa) {
    const r = f === lente.base ? base : leituraDaCamera(H, imagem, f);
    const d = f === lente.base ? duvidaBase : duvidaDaLeitura(mexidos, imagem, f);
    if (r && Number.isFinite(d.e)) lidas.push({ f, e: r.e, de: d.e, cabe: Math.abs(r.reto) <= 2 * d.reto + MODELO.folgaDoReto });
  }
  const validas = lidas.some((x) => x.cabe) ? lidas.filter((x) => x.cabe) : lidas;
  const positiva = validas.length > 0 && validas.every((x) => x.e - x.de > 0);
  const negativa = validas.length > 0 && validas.every((x) => x.e + x.de < 0);
  let aEhMaior;
  let pela;
  let perguntar = false;
  if (posicao === 'deitada' || posicao === 'em-pe') {
    aEhMaior = posicao === 'deitada' ? deitadoA : !deitadoA;
    pela = 'pessoa';
  } else if (positiva || negativa) {
    aEhMaior = positiva;
    pela = 'camera';
  } else {
    // A foto não diz: um palpite para desenhar (a câmera principal, se ela lê com clareza; senão, o lado mais comprido
    // na foto) e a pergunta.
    const clara = base && Math.abs(base.e) > duvidaBase.e;
    aEhMaior = clara ? base.e >= 0 : pelaFoto;
    pela = clara ? 'camera' : 'foto';
    perguntar = importa;
  }
  // A inclinação: com a lente do arquivo, ou com a lente da faixa que deixa a referência do tamanho certo.
  let focal = lente.base;
  if (!lente.doArquivo && importa && !perguntar) {
    const fs = validas.map((x) => x.f);
    const achada = lenteQueDa(H, imagem, aEhMaior ? diferenca : -diferenca, Math.min(...fs), Math.max(...fs));
    if (achada) focal = achada;
  }
  const leitura = focal === lente.base ? base : leituraDaCamera(H, imagem, focal);
  const duvida = focal === lente.base ? duvidaBase : duvidaDaLeitura(mexidos, imagem, focal);
  const inclinacao = leitura ? leitura.inclinacao : null;
  const torta = inclinacao !== null && inclinacao - duvida.inclinacao > LIMITES.inclinacaoGrandeGraus;
  const inclinacaoCerta = inclinacao !== null && Number.isFinite(duvida.inclinacao) ? Math.max(0, inclinacao - 2 * duvida.inclinacao) : 0;
  return { aEhMaior, pela, perguntar, inclinacao, inclinacaoCerta, torta, focal, deitadoA };
}

// ───────────────────────── calibração (a referência) ─────────────────────────

// Os cantos do retângulo de verdade (cm), na ordem dos cantos marcados.
function retanguloDe(dims) {
  return [{ x: 0, y: 0 }, { x: dims.a, y: 0 }, { x: dims.a, y: dims.b }, { x: 0, y: dims.b }];
}

// "De frente": só escala e giro, por mínimos quadrados dos 4 cantos da foto nos cantos do retângulo. null quando não dá.
function semelhanca(pontos, dims) {
  const destino = retanguloDe(dims);
  const mp = media(pontos);
  const mq = media(destino);
  let soma = 0;
  let a = 0;
  let b = 0;
  for (let k = 0; k < 4; k++) {
    const px = pontos[k].x - mp.x;
    const py = pontos[k].y - mp.y;
    const qx = destino[k].x - mq.x;
    const qy = destino[k].y - mq.y;
    soma += px * px + py * py;
    a += px * qx + py * qy;
    b += px * qy - py * qx;
  }
  if (!(soma > 0)) return null;
  a /= soma;
  b /= soma;
  if (!(Math.hypot(a, b) > 0)) return null;
  return {
    centro: mp,
    levar: (p) => ({ x: a * (p.x - mp.x) - b * (p.y - mp.y) + mq.x, y: b * (p.x - mp.x) + a * (p.y - mp.y) + mq.y, profundidade: 1 }),
  };
}

// Os pontos como a câmera os veria girada para olhar bem para o meio deles (lente f, centro no meio da foto): tira o
// esticão de quem fica longe do meio da foto, que não é inclinação do plano.
function vistosDeFrente(pontos, imagem, f) {
  const cx = imagem.largura / 2;
  const cy = imagem.altura / 2;
  const raio = (p) => [(p.x - cx) / f, (p.y - cy) / f, 1];
  const m = media(pontos);
  const r0 = raio(m);
  const n0 = Math.hypot(...r0);
  const w = r0.map((x) => x / n0);
  const lado = Math.hypot(w[0], w[2]) || 1;
  const e1 = [w[2] / lado, 0, -w[0] / lado];
  const e2 = [w[1] * e1[2] - w[2] * e1[1], w[2] * e1[0] - w[0] * e1[2], w[0] * e1[1] - w[1] * e1[0]];
  return pontos.map((p) => {
    const r = raio(p);
    const d = r[0] * w[0] + r[1] * w[1] + r[2] * w[2];
    return { x: (r[0] * e1[0] + r[1] * e1[1] + r[2] * e1[2]) / d, y: (r[0] * e2[0] + r[1] * e2[1] + r[2] * e2[2]) / d };
  });
}

// O achatamento dos 4 cantos (graus): a conta afim (mínimos quadrados) do retângulo nos cantos vistos de frente
// (vistosDeFrente); a razão entre os dois esticões dela é o cosseno da inclinação que a foto mostra. De frente dá 0°.
function inclinacaoDoAchatamento(cantos, dims, imagem, f) {
  const pontos = imagem && f > 0 ? vistosDeFrente(cantos, imagem, f) : cantos;
  const mp = media(pontos);
  const qx = [-dims.a / 2, dims.a / 2, dims.a / 2, -dims.a / 2];
  const qy = [-dims.b / 2, -dims.b / 2, dims.b / 2, dims.b / 2];
  let m11 = 0;
  let m21 = 0;
  let m12 = 0;
  let m22 = 0;
  for (let k = 0; k < 4; k++) {
    const px = pontos[k].x - mp.x;
    const py = pontos[k].y - mp.y;
    m11 += (px * qx[k]) / (dims.a * dims.a);
    m21 += (py * qx[k]) / (dims.a * dims.a);
    m12 += (px * qy[k]) / (dims.b * dims.b);
    m22 += (py * qy[k]) / (dims.b * dims.b);
  }
  const aa = m11 * m11 + m21 * m21;
  const bb = m12 * m12 + m22 * m22;
  const ab = m11 * m12 + m21 * m22;
  const metade = (aa + bb) / 2;
  const raiz = Math.sqrt(Math.max(0, metade * metade - (aa * bb - ab * ab)));
  const maior = Math.sqrt(metade + raiz);
  const menor = Math.sqrt(Math.max(0, metade - raiz));
  return maior > 0 ? graus(Math.acos(Math.min(1, menor / maior))) : 90;
}

// O mapa da foto para o plano (cm), montado dos pontos da referência. null quando não dá.
// dims: {comprimento} (2 pontos) ou {a, b} (4 cantos: a = lado do canto 0 ao 1, b = lado do canto 1 ao 2).
// metodo (4 cantos): 'perspectiva' (homografia) ou 'de-frente' (escala e giro).
function mapaDe(jeito, pontos, dims, metodo = 'perspectiva') {
  if (jeito === 'dois-pontos') {
    const L = distancia(pontos[0], pontos[1]);
    if (!(L > 0)) return null;
    const s = dims.comprimento / L;
    return { escala: s, levar: (p) => ({ x: p.x * s, y: p.y * s, profundidade: 1 }) };
  }
  if (metodo === 'de-frente') return semelhanca(pontos, dims);
  const destino = retanguloDe(dims);
  const H = homografia(pontos, destino);
  if (!H) return null;
  const pesos = pontos.map((p) => H[6] * p.x + H[7] * p.y + H[8]);
  const sinal = Math.sign(pesos[0]);
  if (!sinal || pesos.some((w) => Math.sign(w) !== sinal)) return null;
  const pesoMedio = pesos.reduce((s, w) => s + Math.abs(w), 0) / 4;
  return {
    homografia: H,
    levar: (p) => {
      const w = H[6] * p.x + H[7] * p.y + H[8];
      if (Math.sign(w) !== sinal || !(Math.abs(w) > 1e-12)) return null;
      return { x: (H[0] * p.x + H[1] * p.y + H[2]) / w, y: (H[3] * p.x + H[4] * p.y + H[5]) / w, profundidade: Math.abs(w) / pesoMedio };
    },
  };
}

/**
 * Marca a referência: confere o tamanho e os pontos e monta a conta da foto para o plano.
 * @param {{
 *   referencia: object,                 uma referência de dados/referencias-de-medida.json
 *   tamanho?: unknown,                  o que a pessoa disse (veja tamanhoDaReferencia); fixo na folha A4 e no cartão
 *   jeito?: string,                     'dois-pontos' ou 'quatro-cantos' (folha, cartão, azulejo e "outra" aceitam os dois)
 *   pontos: Array<{x: number, y: number, escala?: number}>, 2 pontas ou 4 cantos (em qualquer ordem), em pixels da
 *                                       foto; escala: pixels da tela por pixel da foto quando foi marcado
 *   imagem: {largura: number, altura: number},
 *   posicao?: 'deitada'|'em-pe',        4 cantos: o que a pessoa disse quando o app perguntou
 *   trocarLados?: boolean,              "girar a referência": troca qual lado é a largura e qual é a altura
 *   lente35mm?: number,                 a lente do arquivo da foto (lenteDoExif)
 *   toque?: number,                     erro do ponto em pixels, igual para todos (padrão: erroDoPonto de cada um)
 * }} entrada
 * @returns {object} `{ ok: false, motivo, texto, ponto? }` ou a calibração:
 *   `{ ok: true, jeito, referencia (chave), tamanho, folga, imagem, toque (erro médio), erros (de cada ponto, na ordem
 *      de pontos), trocarLados, posicao ('deitada'|'em-pe'|null: como ficou), perguntar (4 cantos: falta a pessoa dizer
 *      se está deitada ou em pé), lente35mm|null, focal (pixels), marcados (como vieram), pontos (os cantos em ordem;
 *      as 2 pontas como vieram), dims, lados (cm de cada lado, 4 cantos), inclinacao (graus, a inclinação do plano lida
 *      pela câmera; null com 2 pontos), inclinacaoCerta, escala (cm por px, 2 pontos) | homografia (4 cantos: foto →
 *      cm), ladoDaReferenciaPx, avisos: [{tipo, texto}] }`
 */
export function calibrar(entrada) {
  const e = ehObjeto(entrada) ? entrada : {};
  const imagem = imagemValida(e.imagem);
  if (!imagem) return recusa('sem-imagem');
  if (!ehObjeto(e.referencia)) return recusa('sem-referencia');
  const t = tamanhoDaReferencia(e.referencia, e.tamanho, e.jeito);
  if (!t.ok) return t;
  const n = t.jeito === 'dois-pontos' ? 2 : 4;
  const conferidos = conferirPontos(e.pontos, imagem, n, n);
  if (!conferidos.ok) return conferidos;
  const marcados = conferidos.pontos;
  const toqueDado = typeof e.toque === 'number' && Number.isFinite(e.toque) && e.toque > 0 ? e.toque : 0;
  const trocarLados = e.trocarLados === true;
  const posicaoDita = POSICOES.includes(e.posicao) ? e.posicao : null;
  const lente35mm = typeof e.lente35mm === 'number' && Number.isFinite(e.lente35mm) && e.lente35mm >= MODELO.lente35mmMinima && e.lente35mm <= MODELO.lente35mmMaxima ? e.lente35mm : null;
  const lente = lenteDaFoto(imagem, lente35mm);
  const avisos = [];

  let pontos;
  let erros;
  let dims;
  let lados = null;
  let inclinacao = null;
  let inclinacaoCerta = 0;
  let perguntar = false;
  let posicao = null;
  let focal = lente.base;
  let ladoDaReferenciaPx;
  if (t.jeito === 'dois-pontos') {
    pontos = marcados;
    erros = errosDosPontos(pontos, imagem, toqueDado);
    ladoDaReferenciaPx = distancia(pontos[0], pontos[1]);
    if (ladoDaReferenciaPx < LIMITES.distanciaMinimaPx) return recusa('pontos-iguais', { ponto: 1 });
    dims = { comprimento: t.tamanho.comprimento };
  } else {
    const ordem = ordenarCantos(marcados);
    if (!ordem.ok) return ordem;
    pontos = ordem.cantos.map((p, k) => copiaDoPonto({ ...p, escala: marcados[ordem.ordem[k]].escala }));
    erros = errosDosPontos(pontos, imagem, toqueDado);
    ladoDaReferenciaPx = Math.min(...[0, 1, 2, 3].map((k) => distancia(pontos[k], pontos[(k + 1) % 4])));
    // Qual lado é a largura e qual é a altura: pela câmera em toda a faixa de lentes, ou pela pessoa (veja o
    // comentário do começo). "Girar" (trocarLados) inverte. A inclinação lida decide o aviso de foto muito torta.
    const maior = Math.max(t.tamanho.largura, t.tamanho.altura);
    const menor = Math.min(t.tamanho.largura, t.tamanho.altura);
    const escolha = escolherLados(pontos, imagem, erros, maior, menor, lente, posicaoDita);
    const aEhMaior = escolha.aEhMaior !== trocarLados;
    dims = { a: aEhMaior ? maior : menor, b: aEhMaior ? menor : maior };
    lados = [dims.a, dims.b, dims.a, dims.b];
    inclinacao = escolha.inclinacao;
    inclinacaoCerta = escolha.inclinacaoCerta;
    focal = escolha.focal;
    perguntar = escolha.perguntar;
    if (maior !== menor) posicao = (escolha.deitadoA ? dims.a > dims.b : dims.b > dims.a) ? 'deitada' : 'em-pe';
    if (perguntar) avisos.push(aviso('posicao-duvidosa'));
    if (escolha.torta) avisos.push(aviso('muito-torta'));
  }

  const toque = erros.reduce((s, x) => s + x, 0) / erros.length;
  const relativo = toque / ladoDaReferenciaPx;
  if (relativo > LIMITES.referenciaMinuscula) return recusa('referencia-minuscula');
  if (relativo > LIMITES.referenciaPequena) avisos.unshift(aviso('referencia-pequena'));

  const mapa = mapaDe(t.jeito, pontos, dims);
  if (!mapa) return recusa('cantos-invalidos');
  const calibracao = {
    ok: true, jeito: t.jeito, referencia: typeof e.referencia.chave === 'string' ? e.referencia.chave : '',
    tamanho: { ...t.tamanho }, folga: t.folga, imagem, toque, erros, trocarLados, posicao, perguntar, lente35mm, focal,
    marcados, pontos: pontos.map(copiaDoPonto), dims, lados, inclinacao, inclinacaoCerta, ladoDaReferenciaPx, avisos,
  };
  if (t.jeito === 'dois-pontos') {
    calibracao.escala = mapa.escala;
  } else {
    // Conferência: cada canto tem que cair no canto do retângulo de verdade.
    const destino = retanguloDe(dims);
    const tolerancia = 1e-6 * Math.max(dims.a, dims.b);
    const confere = pontos.every((p, k) => {
      const q = mapa.levar(p);
      return q && distancia(q, destino[k]) <= tolerancia;
    });
    if (!confere) return recusa('cantos-invalidos');
    calibracao.homografia = mapa.homografia;
  }
  return calibracao;
}

// ───────────────────────── medir ─────────────────────────

function valorNoPlano(mapa, tipo, pontos) {
  const noPlano = [];
  for (const p of pontos) {
    const q = mapa.levar(p);
    if (!q) return NaN;
    noPlano.push(q);
  }
  return tipo === 'distancia' ? distancia(noPlano[0], noPlano[1]) : Math.abs(areaAssinada(noPlano));
}

function mexido(pontos, i, eixo, passo) {
  return pontos.map((p, k) => (k === i ? { ...p, [eixo]: p[eixo] + passo } : p));
}

// Sorteio com semente (a mesma entrada dá sempre a mesma margem) e a curva normal (Box-Muller).
function sorteador(semente) {
  let a = semente >>> 0;
  const uniforme = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(uniforme() + 1e-12)) * Math.cos(2 * Math.PI * uniforme());
}

// A lente da calibração (pixels), ou a principal do celular.
function focalDa(cal) {
  return cal.focal > 0 ? cal.focal : MODELO.focalRelativa * Math.max(cal.imagem.largura, cal.imagem.altura);
}

// Os sorteios da referência (uma vez por calibração): os pontos mexidos e as contas montadas com eles.
const SORTEIOS = new WeakMap();
function sorteiosDa(cal) {
  const guardado = SORTEIOS.get(cal);
  if (guardado) return guardado;
  const normal = sorteador(MODELO.semente);
  const erros = errosDaCalibracao(cal);
  const lista = [];
  const achatamentos = [];
  for (let k = 0; k < MODELO.sorteios; k++) {
    const pts = cal.pontos.map((p, i) => ({ x: p.x + (normal() * erros[i]) / 2, y: p.y + (normal() * erros[i]) / 2 }));
    if (cal.jeito === 'dois-pontos') {
      lista.push({ escala: mapaDe('dois-pontos', pts, cal.dims) });
    } else {
      lista.push({ perspectiva: mapaDe('quatro-cantos', pts, cal.dims, 'perspectiva'), 'de-frente': mapaDe('quatro-cantos', pts, cal.dims, 'de-frente') });
      achatamentos.push(inclinacaoDoAchatamento(pts, cal.dims, cal.imagem, focalDa(cal)));
    }
  }
  let achatamento = 0;
  if (achatamentos.length) {
    achatamentos.sort((u, v) => u - v);
    achatamento = achatamentos[Math.min(achatamentos.length - 1, Math.floor((1 - 2 * MODELO.cauda) * achatamentos.length))];
  }
  const resultado = { lista, achatamento };
  SORTEIOS.set(cal, resultado);
  return resultado;
}

// O erro de cada ponto da referência (a calibração pode ter vindo de fora sem a lista).
function errosDaCalibracao(cal) {
  if (Array.isArray(cal.erros) && cal.erros.length === cal.pontos.length && cal.erros.every((x) => typeof x === 'number' && x > 0 && Number.isFinite(x))) return cal.erros;
  return cal.pontos.map((p) => (escalaValida(p.escala) ? erroDoPonto(cal.imagem, p.escala) : cal.toque));
}

// A parte do toque, pelos sorteios: o maior desvio do valor (para cima ou para baixo) que deixa de fora só a cauda de
// cada lado. Infinity quando a conta não fecha em mais sorteios que a cauda.
function parteDoToque(cal, metodo, tipo, pontos, valor) {
  const { lista } = sorteiosDa(cal);
  const normal = sorteador(MODELO.semente + 7);
  const erros = pontos.map((p) => (escalaValida(p.escala) ? erroDoPonto(cal.imagem, p.escala) : cal.toque));
  const valores = [];
  let falhas = 0;
  for (const sorteio of lista) {
    const pts = pontos.map((p, j) => ({ x: p.x + (normal() * erros[j]) / 2, y: p.y + (normal() * erros[j]) / 2 }));
    const mapa = sorteio[metodo];
    const v = mapa ? valorNoPlano(mapa, tipo, pts) : NaN;
    if (Number.isFinite(v)) valores.push(v);
    else falhas += 1;
  }
  const cauda = Math.floor(MODELO.cauda * lista.length);
  if (falhas > cauda || !valores.length) return Infinity;
  valores.sort((u, v) => u - v);
  const corte = Math.max(0, cauda - falhas);
  const baixo = valores[Math.min(valores.length - 1, corte)];
  const alto = valores[Math.max(0, valores.length - 1 - corte)];
  return Math.max(alto - valor, valor - baixo, 0);
}

// 4 cantos "de frente": a inclinação que não dá para descartar (graus).
function inclinacaoPossivel(cal) {
  const { achatamento } = sorteiosDa(cal);
  const certa = typeof cal.inclinacaoCerta === 'number' && Number.isFinite(cal.inclinacaoCerta) ? cal.inclinacaoCerta : 0;
  return Math.min(LIMITES.inclinacaoMaximaGraus, Math.max(MODELO.inclinacaoSupostaGraus, achatamento, certa));
}

// 4 cantos "de frente": quanto a medida muda se a parede (ou o chão) estiver inclinada `teta` graus em relação à linha
// de visão do meio da referência, para 12 lados (e de frente para essa linha). Para cada plano possível, os pontos da
// foto vão para o plano pela câmera (centro no meio da foto, lente cal.focal), a referência é encaixada no retângulo
// de verdade (escala e giro) e a medida é refeita; fica o maior desvio. Infinity quando algum ponto sai do plano.
function parteDaInclinacao(cal, tipo, pontos, valor, teta) {
  const f = focalDa(cal);
  const cx = cal.imagem.largura / 2;
  const cy = cal.imagem.altura / 2;
  const raio = (p) => [(p.x - cx) / f, (p.y - cy) / f, 1];
  const escalar = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unitario = (a) => {
    const n = Math.hypot(...a);
    return a.map((x) => x / n);
  };
  const raioDoMeio = raio(media(cal.pontos));
  const w = unitario(raioDoMeio);
  const e1 = unitario(Math.abs(w[0]) < 0.9 ? cruz(w, [1, 0, 0]) : cruz(w, [0, 1, 0]));
  const e2 = cruz(w, e1);
  const g = (teta * Math.PI) / 180;
  const normais = [w];
  for (let k = 0; k < MODELO.ladosDaInclinacao; k++) {
    const angulo = (2 * Math.PI * k) / MODELO.ladosDaInclinacao;
    normais.push([0, 1, 2].map((i) => Math.cos(g) * w[i] + Math.sin(g) * (Math.cos(angulo) * e1[i] + Math.sin(angulo) * e2[i])));
  }
  let maior = 0;
  for (const n of normais) {
    const noMeio = escalar(n, raioDoMeio);
    const a1 = unitario(Math.abs(n[1]) < 0.9 ? cruz([0, 1, 0], n) : cruz([1, 0, 0], n));
    const a2 = cruz(n, a1);
    const noPlano = (p) => {
      const r = raio(p);
      const d = escalar(n, r);
      // A profundidade do ponto em relação ao meio da referência: atrás da câmera ou longe demais, sai do plano.
      if (!(d / noMeio > LIMITES.profundidadeMinima)) return null;
      const X = r.map((x) => (x * noMeio) / d);
      return { x: escalar(X, a1), y: escalar(X, a2) };
    };
    const referencia = cal.pontos.map(noPlano);
    const medida = pontos.map(noPlano);
    if (referencia.includes(null) || medida.includes(null)) return Infinity;
    const encaixe = semelhanca(referencia, cal.dims);
    if (!encaixe) return Infinity;
    const v = valorNoPlano(encaixe, tipo, medida);
    if (!Number.isFinite(v)) return Infinity;
    maior = Math.max(maior, Math.abs(v - valor));
  }
  return maior;
}

// Partes proporcionais (fração do valor): folga do tamanho da referência e modelo (lente; com 2 pontos, a inclinação).
function partesProporcionais(cal, tipo, pontos) {
  const fator = tipo === 'area' ? 2 : 1;
  if (cal.jeito === 'dois-pontos') {
    const f = cal.focal > 0 ? cal.focal : MODELO.focalRelativa * Math.max(cal.imagem.largura, cal.imagem.altura);
    const theta = (MODELO.inclinacaoSupostaGraus * Math.PI) / 180;
    const d = distancia(media(cal.pontos), media(pontos));
    const modelo = MODELO.lente + (1 - Math.cos(theta)) + (Math.tan(theta) * d) / f;
    return { folga: (fator * cal.folga) / cal.dims.comprimento, modelo: fator * modelo };
  }
  const folga = tipo === 'area' ? cal.folga / cal.dims.a + cal.folga / cal.dims.b : cal.folga / Math.min(cal.dims.a, cal.dims.b);
  return { folga, modelo: fator * MODELO.lente };
}

// A calibração tem o que a conta usa (pode ter vindo de fora: não confia).
function calibracaoValida(cal) {
  if (!ehObjeto(cal) || cal.ok !== true || !JEITOS.includes(cal.jeito) || !imagemValida(cal.imagem)) return false;
  const positivo = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (!positivo(cal.toque) || typeof cal.folga !== 'number' || !(cal.folga >= 0) || !ehObjeto(cal.dims)) return false;
  const n = cal.jeito === 'dois-pontos' ? 2 : 4;
  if (!Array.isArray(cal.pontos) || cal.pontos.length !== n || !cal.pontos.every(ehPonto)) return false;
  return cal.jeito === 'dois-pontos' ? positivo(cal.dims.comprimento) : positivo(cal.dims.a) && positivo(cal.dims.b);
}

// 2 pontos, área de 4 pontos: o maior ângulo entre lados opostos (graus).
function ladosOpostosTortos(p) {
  const v = (a, b) => ({ x: b.x - a.x, y: b.y - a.y });
  return Math.max(anguloEntreRetas(v(p[0], p[1]), v(p[3], p[2])), anguloEntreRetas(v(p[1], p[2]), v(p[0], p[3])));
}

// Uma conta (método) para a medida: o valor, os pontos no plano e a margem. { recusa } quando o ponto não fica no plano.
function medirCom(cal, metodo, tipo, pontos) {
  const mapa = mapaDe(cal.jeito, cal.pontos, cal.dims, metodo);
  if (!mapa) return { recusa: { motivo: 'sem-calibracao' } };
  const noPlano = [];
  for (let i = 0; i < pontos.length; i++) {
    const q = mapa.levar(pontos[i]);
    if (!q) return { recusa: { motivo: 'fora-do-plano', ponto: i } };
    if (q.profundidade < LIMITES.profundidadeMinima) return { recusa: { motivo: 'longe-demais', ponto: i } };
    noPlano.push({ x: q.x, y: q.y });
  }
  const valor = tipo === 'distancia' ? distancia(noPlano[0], noPlano[1]) : Math.abs(areaAssinada(noPlano));
  if (!(valor > 0) || !Number.isFinite(valor)) return { recusa: { motivo: tipo === 'distancia' ? 'pontos-iguais' : 'sem-area' } };
  const proporcional = partesProporcionais(cal, tipo, pontos);
  let modelo = valor * proporcional.modelo;
  if (metodo === 'de-frente') modelo += parteDaInclinacao(cal, tipo, pontos, valor, inclinacaoPossivel(cal));
  const toque = parteDoToque(cal, metodo === 'escala' ? 'escala' : metodo, tipo, pontos, valor);
  const partes = { toque, folga: valor * proporcional.folga, modelo };
  return { metodo, valor, noPlano, partes, margem: partes.toque + partes.folga + partes.modelo };
}

// O quanto a medida vai longe da referência: a maior distância (cm, no plano) de um ponto dela ao meio da referência,
// dividida pelo lado maior da referência.
function alcanceDa(cal, noPlano) {
  const lado = cal.jeito === 'dois-pontos' ? cal.dims.comprimento : Math.max(cal.dims.a, cal.dims.b);
  const meio = cal.jeito === 'dois-pontos'
    ? { x: ((cal.pontos[0].x + cal.pontos[1].x) / 2) * cal.escala, y: ((cal.pontos[0].y + cal.pontos[1].y) / 2) * cal.escala }
    : { x: cal.dims.a / 2, y: cal.dims.b / 2 };
  if (!Number.isFinite(meio.x) || !(lado > 0)) return 0;
  return Math.max(...noPlano.map((q) => distancia(q, meio))) / lado;
}

/**
 * Mede uma distância (2 pontos) ou uma área (3 ou mais pontos, em volta) com a referência marcada.
 * @param {object} cal o que calibrar devolveu
 * @param {{tipo: 'distancia'|'area', pontos: Array<{x: number, y: number, escala?: number}>}} medida
 * @returns {object} `{ ok: false, motivo, texto, ponto?, lados? }` ou
 *   `{ ok: true, tipo, valor (cm ou cm²), margem (mesma unidade), minimo, maximo, relativa (margem ÷ valor),
 *      partes: {toque, folga, modelo} (mesma unidade), metodo ('escala'|'perspectiva'|'de-frente'), alcance (vezes o
 *      lado maior da referência), perimetro (cm, só na área), pontos (px), noPlano (cm), avisos: [{tipo, texto}],
 *      texto: textoDaMedida(...) }`
 */
export function medir(cal, medida) {
  if (!calibracaoValida(cal)) return recusa('sem-calibracao');
  const m = ehObjeto(medida) ? medida : {};
  if (!TIPOS_DE_MEDIDA.includes(m.tipo)) return recusa('tipo-invalido');
  if (cal.perguntar === true) return recusa('posicao-pendente');
  const tipo = m.tipo;
  const conferidos = tipo === 'distancia' ? conferirPontos(m.pontos, cal.imagem, 2, 2) : conferirPontos(m.pontos, cal.imagem, 3, MAXIMO_DE_PONTOS);
  if (!conferidos.ok) return conferidos;
  const pontos = conferidos.pontos;
  if (tipo === 'distancia') {
    if (distancia(pontos[0], pontos[1]) < LIMITES.distanciaMinimaPx) return recusa('pontos-iguais', { ponto: 1 });
  } else {
    const poligono = conferirPoligono(pontos);
    if (!poligono.ok) return poligono;
  }
  // 2 pontos: a escala. 4 cantos: a perspectiva e "de frente"; fica a de margem menor.
  const contas = (cal.jeito === 'dois-pontos' ? ['escala'] : ['perspectiva', 'de-frente']).map((metodo) => medirCom(cal, metodo, tipo, pontos));
  const boas = contas.filter((c) => !c.recusa);
  if (!boas.length) {
    const r = contas[0].recusa;
    return recusa(r.motivo, r.ponto === undefined ? {} : { ponto: r.ponto });
  }
  const finitas = boas.filter((c) => Number.isFinite(c.margem));
  // A perspectiva diz que o ponto não fica no plano (além do horizonte, longe demais): recusa, a não ser que a foto
  // pareça de frente (inclinação lida pequena) e "de frente" dê margem; aí o horizonte pode ser só o erro do toque.
  const recusada = contas.find((c) => c.recusa);
  const pareceDeFrente = typeof cal.inclinacao === 'number' && cal.inclinacao <= LIMITES.inclinacaoDeFrenteGraus;
  if (recusada && (!finitas.length || !pareceDeFrente)) return recusa(recusada.recusa.motivo, recusada.recusa.ponto === undefined ? {} : { ponto: recusada.recusa.ponto });
  let escolhida;
  if (finitas.length) escolhida = finitas.reduce((melhor, c) => (c.margem < melhor.margem ? c : melhor));
  else {
    // Nenhuma conta dá margem: fica a perspectiva, com margem do tamanho do valor (veja o aviso).
    const perspectiva = boas.find((c) => c.metodo !== 'de-frente') || boas[0];
    escolhida = { ...perspectiva, partes: { ...perspectiva.partes, toque: perspectiva.valor, modelo: Number.isFinite(perspectiva.partes.modelo) ? perspectiva.partes.modelo : 0 } };
    escolhida.margem = escolhida.partes.toque + escolhida.partes.folga + escolhida.partes.modelo;
  }
  const { valor, noPlano, partes, margem, metodo } = escolhida;
  const relativa = margem / valor;
  const alcance = alcanceDa(cal, noPlano);

  const avisos = [];
  if (alcance > LIMITES.alcanceGrande) avisos.push(aviso('longe-da-referencia'));
  if (cal.jeito === 'dois-pontos' && tipo === 'area' && pontos.length === 4 && ladosOpostosTortos(pontos) > LIMITES.ladosOpostosGraus) avisos.push(aviso('foto-torta'));
  if (relativa > LIMITES.margemMuitoGrande) avisos.push(aviso('margem-muito-grande', LONGE_DA[cal.referencia]));
  else if (relativa > LIMITES.margemGrande) avisos.push(aviso('margem-grande'));

  const resultado = {
    ok: true, tipo, valor, margem, minimo: Math.max(0, valor - margem), maximo: valor + margem, relativa,
    partes, metodo, alcance, pontos, noPlano, avisos,
  };
  if (tipo === 'area') resultado.perimetro = perimetro(noPlano);
  resultado.texto = textoDaMedida(resultado);
  return resultado;
}

/** Atalho: distância entre 2 pontos. */
export function medirDistancia(cal, pontos) {
  return medir(cal, { tipo: 'distancia', pontos });
}

/** Atalho: área de um contorno (3 ou mais pontos, em volta). */
export function medirArea(cal, pontos) {
  return medir(cal, { tipo: 'area', pontos });
}

/**
 * Um ponto da foto no plano da referência (cm), para desenhar a medida vista de frente.
 * @returns {{x: number, y: number}|null} null fora do plano
 */
export function paraOPlano(cal, ponto) {
  if (!calibracaoValida(cal) || !ehPonto(ponto)) return null;
  const mapa = mapaDe(cal.jeito, cal.pontos, cal.dims);
  const q = mapa ? mapa.levar(ponto) : null;
  return q ? { x: q.x, y: q.y } : null;
}

// ───────────────────────── para a tela ─────────────────────────

/**
 * Comprimento para a tela: menos de 1 m em centímetros inteiros ("85 cm"); daí para cima em metros com 2 casas ("3,12 m").
 * @param {number} cm
 * @returns {string} "—" quando não é número
 */
export function textoDoComprimento(cm) {
  if (typeof cm !== 'number' || !Number.isFinite(cm) || cm < 0) return '—';
  const inteiro = Math.round(cm);
  return inteiro < 100 ? `${inteiro} cm` : `${numeroNaTela(inteiro / 100, 2)} m`;
}

/**
 * Área para a tela: em m² com 2 casas ("12,35 m²"); abaixo de 0,01 m², em cm² inteiros ("50 cm²").
 * @param {number} cm2
 * @returns {string}
 */
export function textoDaArea(cm2) {
  if (typeof cm2 !== 'number' || !Number.isFinite(cm2) || cm2 < 0) return '—';
  const inteiro = Math.round(cm2);
  return inteiro < 100 ? `${inteiro} cm²` : `${numeroNaTela(Math.round(cm2 / 100) / 100, 2)} m²`;
}

/**
 * Os textos de uma medida, todos na mesma unidade do valor; a margem arredondada para cima.
 * @param {object} r resultado ok de medir
 * @returns {null|{valor: string, margem: string, faixa: string, linha: string, aviso: string}}
 */
export function textoDaMedida(r) {
  if (!ehObjeto(r) || r.ok !== true || !TIPOS_DE_MEDIDA.includes(r.tipo)) return null;
  if (typeof r.valor !== 'number' || !Number.isFinite(r.valor) || r.valor < 0 || typeof r.margem !== 'number' || !(r.margem >= 0)) return null;
  const margem = Number.isFinite(r.margem) ? r.margem : r.valor;
  let partes;
  if (r.tipo === 'distancia') {
    const v = Math.round(r.valor);
    const m = Math.max(1, Math.ceil(margem - 1e-9));
    if (v < 100) partes = { valor: `${v} cm`, margem: `± ${m} cm`, faixa: `entre ${Math.max(0, v - m)} e ${v + m} cm` };
    else {
      const f = (n) => numeroNaTela(n / 100, 2);
      partes = { valor: `${f(v)} m`, margem: `± ${f(m)} m`, faixa: `entre ${f(Math.max(0, v - m))} e ${f(v + m)} m` };
    }
  } else if (Math.round(r.valor) < 100) {
    const v = Math.round(r.valor);
    const m = Math.max(1, Math.ceil(margem - 1e-9));
    partes = { valor: `${v} cm²`, margem: `± ${m} cm²`, faixa: `entre ${Math.max(0, v - m)} e ${v + m} cm²` };
  } else {
    const v = Math.round(r.valor / 100);
    const m = Math.max(1, Math.ceil(margem / 100 - 1e-9));
    const f = (n) => numeroNaTela(n / 100, 2);
    partes = { valor: `${f(v)} m²`, margem: `± ${f(m)} m²`, faixa: `entre ${f(Math.max(0, v - m))} e ${f(v + m)} m²` };
  }
  return { ...partes, linha: `${partes.valor} (${partes.faixa})`, aviso: AVISO_APROXIMADA };
}

/**
 * O número que vai para a calculadora ("Usar na calculadora"): comprimento em metros ou área em m², com 2 casas.
 * `texto` é o que entra no campo da calculadora (o mesmo jeito de quem digita: "3,12").
 * @param {object} r resultado ok de medir
 * @returns {null|{medida: 'comprimento'|'area', unidade: 'm'|'m²', valor: number, texto: string, margem: number,
 *   aproximada: true}}
 */
export function paraACalculadora(r) {
  if (!ehObjeto(r) || r.ok !== true || typeof r.valor !== 'number' || !Number.isFinite(r.valor) || !(r.margem >= 0)) return null;
  const margem = Number.isFinite(r.margem) ? r.margem : r.valor;
  if (r.tipo === 'distancia') {
    const cm = Math.round(r.valor);
    if (cm < 1) return null;
    return { medida: 'comprimento', unidade: 'm', valor: cm / 100, texto: numeroNaTela(cm / 100, 2), margem: Math.max(1, Math.ceil(margem - 1e-9)) / 100, aproximada: true };
  }
  if (r.tipo === 'area') {
    const centesimos = Math.round(r.valor / 100);
    if (centesimos < 1) return null;
    return { medida: 'area', unidade: 'm²', valor: centesimos / 100, texto: numeroNaTela(centesimos / 100, 2), margem: Math.max(1, Math.ceil(margem / 100 - 1e-9)) / 100, aproximada: true };
  }
  return null;
}

// Quebras de linha, caracteres de controle e marcas invisíveis (inclusive as que viram o sentido do texto).
const INVISIVEIS = new RegExp(`[${[[0x0, 0x1f], [0x7f, 0x9f], [0x200b, 0x200f], [0x2028, 0x202e], [0x2060, 0x2069], [0xfeff, 0xfeff]]
  .map(([de, ate]) => `\\u{${de.toString(16)}}-\\u{${ate.toString(16)}}`).join('')}]`, 'gu');

/**
 * O nome de uma medida ("parede da sala"), limpo: sem quebra de linha nem caractere de controle, até 60 letras.
 * Vazio vira "Medida 1" (distância) ou "Área 1". É texto: a tela escreve como texto.
 * @param {unknown} bruto
 * @param {{tipo?: string, posicao?: number}} [o]
 * @returns {string}
 */
export function nomeDaMedida(bruto, o = {}) {
  let texto = '';
  if (typeof bruto === 'string') {
    texto = Array.from(bruto.replace(INVISIVEIS, ' ').replace(/\s+/g, ' ').trim())
      .slice(0, TAMANHO_DO_NOME).join('').trim();
  }
  if (texto) return texto;
  const posicao = Number.isInteger(o.posicao) && o.posicao > 0 ? o.posicao : 1;
  return `${o.tipo === 'area' ? 'Área' : 'Medida'} ${posicao}`;
}

/**
 * Onde escrever o rótulo da medida na foto: o meio da linha (distância) ou um ponto dentro da área, perto do centro.
 * @param {string} tipo
 * @param {Array<{x: number, y: number}>} pontos
 * @returns {{x: number, y: number}|null}
 */
export function pontoDoRotulo(tipo, pontos) {
  if (!Array.isArray(pontos) || !pontos.length || !pontos.every(ehPonto)) return null;
  if (tipo === 'distancia' || pontos.length < 3) return media(pontos.slice(0, 2));
  const a = areaAssinada(pontos);
  let cy = media(pontos).y;
  if (Math.abs(a) > 1e-9) {
    let s = 0;
    for (let i = 0; i < pontos.length; i++) {
      const p = pontos[i];
      const q = pontos[(i + 1) % pontos.length];
      s += (p.y + q.y) * (p.x * q.y - q.x * p.y);
    }
    cy = s / (6 * a);
  }
  // Na linha da altura do centro, o pedaço de dentro mais largo; o rótulo vai no meio dele.
  const cortes = [];
  for (let i = 0; i < pontos.length; i++) {
    const p = pontos[i];
    const q = pontos[(i + 1) % pontos.length];
    if ((p.y <= cy && q.y > cy) || (q.y <= cy && p.y > cy)) cortes.push(p.x + ((cy - p.y) / (q.y - p.y)) * (q.x - p.x));
  }
  cortes.sort((u, v) => u - v);
  let melhor = null;
  for (let i = 0; i + 1 < cortes.length; i += 2) {
    if (!melhor || cortes[i + 1] - cortes[i] > melhor[1] - melhor[0]) melhor = [cortes[i], cortes[i + 1]];
  }
  return melhor ? { x: (melhor[0] + melhor[1]) / 2, y: cy } : media(pontos);
}

/**
 * O texto para mandar junto da foto com as medidas desenhadas: só as medidas e o aviso, sem nome de pessoa nem de obra.
 * @param {Array<{nome?: string, resultado: object}>} itens
 * @param {string} nomeDoApp js/marca.js
 * @returns {string} '' quando não há medida
 */
export function textoParaMandar(itens, nomeDoApp) {
  const linhas = [];
  for (const item of (Array.isArray(itens) ? itens : []).slice(0, MAXIMO_DE_MEDIDAS)) {
    const t = ehObjeto(item) ? textoDaMedida(item.resultado) : null;
    if (!t) continue;
    linhas.push(`- ${nomeDaMedida(item.nome, { tipo: item.resultado.tipo, posicao: linhas.length + 1 })}: ${t.linha}`);
  }
  if (!linhas.length) return '';
  const nome = typeof nomeDoApp === 'string' ? nomeDoApp.trim() : '';
  return ['Medidas pela foto (aproximadas):', ...linhas, AVISO_APROXIMADA, ...(nome ? [`Medido no ${nome}.`] : [])].join('\n');
}

// ───────────────────────── guardar e refazer ─────────────────────────

function pontoGuardado(p) {
  const ponto = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
  if (escalaValida(p.escala)) ponto.escala = Math.round(p.escala * 1000) / 1000;
  return escalaValida(ponto.escala) ? ponto : { x: ponto.x, y: ponto.y };
}

/**
 * O que se guarda junto da foto: a referência, os pontos e as medidas (com o valor e a margem já arredondados, só para
 * mostrar a lista sem refazer a conta). A foto original não muda: as medidas ficam à parte e são desenhadas por cima.
 * Medida que não dá para medir fica de fora.
 * @param {object} cal o que calibrar devolveu
 * @param {Array<{nome?: string, tipo: string, pontos: Array<{x: number, y: number}>}>} medidas
 * @returns {null|{versao: 1, referencia: string, jeito: string, tamanho: object, trocarLados: boolean,
 *   posicao: 'deitada'|'em-pe'|null, lente35mm: number|null, imagem: {largura: number, altura: number},
 *   pontos: Array<{x: number, y: number, escala?: number}>,
 *   medidas: Array<{nome: string, tipo: string, pontos: Array<{x: number, y: number, escala?: number}>, valor: number,
 *   margem: number}>}}
 *   valor e margem em cm (distância) ou cm² (área), inteiros; posicao: como a referência de 4 cantos ficou (já com o
 *   "girar"), para abrir igual; escala de cada ponto: o zoom com que foi marcado (a margem depende dele)
 */
export function registroDaMedicao(cal, medidas) {
  if (!ehObjeto(cal) || cal.ok !== true) return null;
  const lista = [];
  for (const m of (Array.isArray(medidas) ? medidas : []).slice(0, MAXIMO_DE_MEDIDAS)) {
    const r = medir(cal, m);
    if (!r.ok) continue;
    lista.push({
      nome: nomeDaMedida(m.nome, { tipo: r.tipo, posicao: lista.length + 1 }), tipo: r.tipo, pontos: r.pontos.map(pontoGuardado),
      valor: Math.round(r.valor), margem: Math.ceil(r.margem - 1e-9),
    });
  }
  const posicao = POSICOES.includes(cal.posicao) ? cal.posicao : null;
  return {
    versao: 1, referencia: cal.referencia, jeito: cal.jeito, tamanho: { ...cal.tamanho },
    // Com a posição guardada (já com o "girar"), a referência abre igual: o girar fica desligado.
    trocarLados: posicao ? false : cal.trocarLados === true, posicao,
    lente35mm: typeof cal.lente35mm === 'number' ? cal.lente35mm : null,
    imagem: { ...cal.imagem }, pontos: cal.marcados.map(pontoGuardado), medidas: lista,
  };
}

/**
 * Refaz a conta de um registro guardado (ou vindo de fora): nada do registro é aceito sem conferir, e o valor guardado
 * não é usado (a conta é refeita pelos pontos).
 * @param {unknown} registro o que registroDaMedicao devolveu
 * @param {object} dados o JSON de dados/referencias-de-medida.json
 * @returns {{ok: false, motivo: string, texto: string} | {ok: true, calibracao: object,
 *   medidas: Array<{nome: string, tipo: string, pontos: object[], resultado: object}>,
 *   recusadas: Array<{posicao: number, motivo: string}>}}
 */
export function refazerMedicao(registro, dados) {
  if (!ehObjeto(registro)) return recusa('sem-calibracao');
  const referencia = referenciaDaChave(dados, registro.referencia);
  if (!referencia) return recusa('sem-referencia');
  const cal = calibrar({
    referencia, jeito: registro.jeito, tamanho: registro.tamanho, pontos: registro.pontos, imagem: registro.imagem,
    trocarLados: registro.trocarLados === true, posicao: POSICOES.includes(registro.posicao) ? registro.posicao : undefined,
    lente35mm: registro.lente35mm,
  });
  if (!cal.ok) return cal;
  const medidas = [];
  const recusadas = [];
  (Array.isArray(registro.medidas) ? registro.medidas : []).slice(0, MAXIMO_DE_MEDIDAS).forEach((m, posicao) => {
    const r = medir(cal, m);
    if (!r.ok) {
      recusadas.push({ posicao, motivo: r.motivo });
      return;
    }
    medidas.push({ nome: nomeDaMedida(ehObjeto(m) ? m.nome : '', { tipo: r.tipo, posicao: medidas.length + 1 }), tipo: r.tipo, pontos: r.pontos, resultado: r });
  });
  return { ok: true, calibracao: cal, medidas, recusadas };
}
