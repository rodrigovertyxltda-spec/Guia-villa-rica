// Ponto (registro de presença com a localização do celular): "Cheguei" e "Saí" de quem trabalha na obra.
// Regras puras: sem tela, sem banco, sem rede, sem relógio (quem chama passa o instante e a hora local).
//
// Como funciona (pedido do dono, 12/12/2026, "ponto fácil com localização ativada"):
// - a obra guarda um ponto só, o "Local da obra" ({lat, lng, raio}), marcado uma vez por quem toca a obra;
// - na hora de bater o ponto o app pede a posição UMA vez, calcula a distância até o local da obra e guarda só o
//   resultado: dentro | fora | sem-local, a precisão do GPS em metros e a distância arredondada de 10 em 10 m.
//   As coordenadas de quem bateu o ponto NUNCA são guardadas (registroDoPonto não recebe a posição);
// - sem permissão, sem GPS ou sem o local da obra, o ponto fica marcado do mesmo jeito, com "sem localização";
// - o dia com entrada conta como presença ("Dia inteiro"). Com entrada e saída e menos de HORAS_PARA_DIA_INTEIRO
//   horas, o app só SUGERE "Meio dia": quem toca a obra decide. Nada desconta sozinho.
// Não é relógio de ponto oficial: é um registro simples para quem toca a obra conferir.

/** Raio padrão do local da obra, em metros, e os limites que a tela aceita. */
export const RAIO_PADRAO = 150;
export const RAIO_MINIMO = 50;
export const RAIO_MAXIMO = 500;
/** Precisão do GPS pior do que isto (em metros) não confere nada: o ponto fica "sem localização". */
export const PRECISAO_MAXIMA = 1000;
/** Folga máxima que a precisão do GPS dá ao raio (em metros): o sinal fraco não joga a pessoa "fora". */
export const FOLGA_MAXIMA = 100;
/**
 * Horas entre a entrada e a saída que contam como dia inteiro. O meio dia da folha é metade da diária (fração 0,5) e
 * o dia de obra tem por volta de 8 horas; 6 horas é o meio do caminho entre o meio dia (4 h) e o dia inteiro (8 h).
 */
export const HORAS_PARA_DIA_INTEIRO = 6;

export const TIPOS_DE_PONTO = Object.freeze(['entrada', 'saida']);
export const SITUACOES_DO_PONTO = Object.freeze(['dentro', 'fora', 'sem-local']);

/** Por que o ponto ficou sem localização (a tela mostra a linha de ajuda de cada um). */
export const MOTIVOS_SEM_LOCAL = Object.freeze(['sem-local-da-obra', 'negado', 'sem-gps', 'impreciso', 'recusou']);

const RAIO_DA_TERRA = 6371008.8; // metros (raio médio)

function numeroFinito(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

/** Latitude e longitude válidas? */
export function coordenadaValida(p) {
  return Boolean(p) && numeroFinito(p.lat) && numeroFinito(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180;
}

/**
 * Distância entre dois pontos da Terra, em metros (fórmula de haversine).
 * @param {{lat: number, lng: number}} a
 * @param {{lat: number, lng: number}} b
 * @returns {number}
 */
export function distanciaEmMetros(a, b) {
  if (!coordenadaValida(a) || !coordenadaValida(b)) throw new Error('coordenada inválida');
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_DA_TERRA * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Metros arredondados de 10 em 10 (a distância guardada no ponto). */
export function arredondarDez(metros) {
  if (!numeroFinito(metros) || metros < 0) return null;
  return Math.round(metros / 10) * 10;
}

/** Raio dentro dos limites (inteiro, de RAIO_MINIMO a RAIO_MAXIMO); sem número, o padrão. */
export function raioValido(raio) {
  const n = Number(raio);
  if (raio === null || raio === undefined || raio === '' || !Number.isFinite(n)) return RAIO_PADRAO;
  return Math.min(RAIO_MAXIMO, Math.max(RAIO_MINIMO, Math.round(n)));
}

/** O local da obra guardado (obra.localDoPonto) é usável? */
export function localDaObraValido(local) {
  return coordenadaValida(local);
}

/**
 * O "Local da obra" a guardar na obra, da posição de quem tocou "Estou na obra agora".
 * @param {{lat: number, lng: number, precisao?: number}} posicao
 * @param {{raio?: number, agora?: string, marcadoPor?: string|null}} [o]
 */
export function montarLocalDaObra(posicao, o = {}) {
  if (!coordenadaValida(posicao)) throw new Error('posição inválida');
  return {
    lat: Math.round(posicao.lat * 1e6) / 1e6,
    lng: Math.round(posicao.lng * 1e6) / 1e6,
    raio: raioValido(o.raio),
    precisao: numeroFinito(posicao.precisao) && posicao.precisao >= 0 ? Math.round(posicao.precisao) : null,
    marcadoEm: o.agora ?? null,
    marcadoPor: o.marcadoPor ?? null,
  };
}

/**
 * Confere a posição contra o local da obra. Devolve só o resultado (nada de coordenada).
 * Dentro: a distância cabe no raio mais a folga da precisão (até FOLGA_MAXIMA): o sinal fraco não penaliza.
 * @param {{local?: object|null, posicao?: {lat: number, lng: number, precisao?: number}|null, motivo?: string|null}} o
 *   motivo: por que não há posição ('negado', 'sem-gps', 'recusou'), quando posicao é null
 * @returns {{situacao: 'dentro'|'fora'|'sem-local', distancia: number|null, precisao: number|null, motivo: string|null}}
 */
export function conferirPonto({ local = null, posicao = null, motivo = null } = {}) {
  const precisao = posicao && numeroFinito(posicao.precisao) && posicao.precisao >= 0 ? Math.round(posicao.precisao) : null;
  const sem = (m) => ({ situacao: 'sem-local', distancia: null, precisao, motivo: m });
  if (!localDaObraValido(local)) return sem('sem-local-da-obra');
  if (!coordenadaValida(posicao)) return sem(MOTIVOS_SEM_LOCAL.includes(motivo) ? motivo : 'sem-gps');
  if (precisao !== null && precisao > PRECISAO_MAXIMA) return sem('impreciso');
  const metros = distanciaEmMetros(local, posicao);
  const folga = Math.min(precisao ?? 0, FOLGA_MAXIMA);
  const situacao = metros <= raioValido(local.raio) + folga ? 'dentro' : 'fora';
  return { situacao, distancia: arredondarDez(metros), precisao, motivo: null };
}

/** "07:12" de { hora, minuto }. */
export function textoDaHora(h) {
  if (!h || !Number.isInteger(h.hora) || !Number.isInteger(h.minuto)) return '';
  return `${String(h.hora).padStart(2, '0')}:${String(h.minuto).padStart(2, '0')}`;
}

/**
 * O registro do ponto a gravar (coleção 'pontos'). Recebe o resultado de conferirPonto, nunca a posição.
 * @param {{obra: string, pessoa: string, dia: string, tipo: 'entrada'|'saida', quando: string, hora: string,
 *   resultado: {situacao: string, distancia: number|null, precisao: number|null, motivo: string|null},
 *   registradoPor?: string|null, paraOutro?: boolean}} d
 */
export function registroDoPonto(d) {
  if (!TIPOS_DE_PONTO.includes(d.tipo)) throw new Error('tipo de ponto inválido');
  const r = d.resultado || {};
  const situacao = SITUACOES_DO_PONTO.includes(r.situacao) ? r.situacao : 'sem-local';
  return {
    obra: d.obra,
    pessoa: d.pessoa,
    dia: d.dia,
    tipo: d.tipo,
    quando: d.quando,
    hora: /^\d{2}:\d{2}$/.test(String(d.hora || '')) ? d.hora : '',
    situacao,
    distancia: situacao === 'sem-local' ? null : arredondarDez(r.distancia),
    precisao: numeroFinito(r.precisao) ? Math.round(r.precisao) : null,
    motivo: situacao === 'sem-local' ? (MOTIVOS_SEM_LOCAL.includes(r.motivo) ? r.motivo : 'sem-gps') : null,
    registradoPor: d.registradoPor ?? null,
    // Quem toca a obra bateu o ponto por outra pessoa: a localização é a do celular de quem bateu.
    paraOutro: d.paraOutro === true,
  };
}

/** Pontos válidos de uma pessoa em um dia, na ordem da hora. */
export function pontosDoDia(pontos, pessoa, dia) {
  return (pontos || [])
    .filter((p) => p && p.removido !== true && p.pessoa === pessoa && p.dia === dia && TIPOS_DE_PONTO.includes(p.tipo))
    .sort((a, b) => String(a.quando || '').localeCompare(String(b.quando || '')));
}

/**
 * O resumo do dia de uma pessoa: a primeira entrada, a última saída, os minutos entre as entradas e as saídas (pares
 * entrada → saída), o próximo toque ("entrada" ou "saida") e a fração que o ponto sugere para a presença.
 * fracaoSugerida: null sem entrada; 1 com entrada (ainda sem saída, ou com HORAS_PARA_DIA_INTEIRO horas ou mais);
 * 0.5 com saída e menos horas que isso. É só sugestão: quem toca a obra decide.
 * @returns {{pontos: object[], entrada: object|null, saida: object|null, minutos: number, proximo: 'entrada'|'saida',
 *   fracaoSugerida: 1|0.5|null, aberto: boolean}}
 */
export function resumoDoDia(pontos, pessoa, dia) {
  const doDia = pontosDoDia(pontos, pessoa, dia);
  let minutos = 0;
  let aberta = null;
  for (const p of doDia) {
    if (p.tipo === 'entrada') {
      if (!aberta) aberta = p;
    } else if (aberta) {
      const ms = new Date(p.quando).getTime() - new Date(aberta.quando).getTime();
      if (Number.isFinite(ms) && ms > 0) minutos += Math.floor(ms / 60000);
      aberta = null;
    }
  }
  const entrada = doDia.find((p) => p.tipo === 'entrada') || null;
  const saidas = doDia.filter((p) => p.tipo === 'saida' && entrada && String(p.quando) >= String(entrada.quando));
  const saida = saidas.length ? saidas[saidas.length - 1] : null;
  const ultimo = doDia[doDia.length - 1];
  const proximo = ultimo && ultimo.tipo === 'entrada' ? 'saida' : 'entrada';
  let fracaoSugerida = null;
  if (entrada) fracaoSugerida = proximo === 'saida' || minutos >= HORAS_PARA_DIA_INTEIRO * 60 ? 1 : 0.5;
  return { pontos: doDia, entrada, saida, minutos, proximo, fracaoSugerida, aberto: proximo === 'saida' };
}

/** "4h05" de minutos. */
export function textoDasHoras(minutos) {
  const m = Math.max(0, Math.floor(Number(minutos) || 0));
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`;
}

/** Texto do selo de um ponto: "na obra 07:12", "fora do local 07:12 (a 800 m)", "sem localização 07:12". */
export function textoDoSelo(ponto) {
  if (!ponto) return '';
  const hora = ponto.hora ? ` ${ponto.hora}` : '';
  if (ponto.situacao === 'dentro') return `na obra${hora}`;
  if (ponto.situacao === 'fora') return `fora do local${hora}${numeroFinito(ponto.distancia) ? ` (a ${textoDaDistancia(ponto.distancia)})` : ''}`;
  return `sem localização${hora}`;
}

/** "80 m", "1,2 km". */
export function textoDaDistancia(metros) {
  if (!numeroFinito(metros)) return '';
  if (metros < 1000) return `${Math.round(metros)} m`;
  return `${(Math.round(metros / 100) / 10).toLocaleString('pt-BR')} km`;
}

/**
 * Tom do selo (as cores das etiquetas do app): na obra 'ok', fora do local 'alerta', sem localização 'neutro'.
 * "Fora" é só um aviso: não é falta nem desconto.
 */
export function tomDoSelo(ponto) {
  if (!ponto) return 'neutro';
  if (ponto.situacao === 'dentro') return 'ok';
  if (ponto.situacao === 'fora') return 'alerta';
  return 'neutro';
}

/** A linha curta de ajuda quando o ponto ficou sem localização (por motivo). */
export function ajudaSemLocal(motivo) {
  switch (motivo) {
    case 'sem-local-da-obra': return 'A obra ainda não tem o local marcado. Quem toca a obra marca uma vez, em "Estou na obra agora".';
    case 'negado': return 'O celular não deixou o app usar a localização. Para ligar: toque no cadeado ao lado do endereço e permita a localização.';
    case 'impreciso': return 'O sinal do GPS estava fraco. Tente perto de uma janela ou do lado de fora.';
    case 'recusou': return 'Você escolheu bater o ponto sem a localização.';
    default: return 'Não deu para pegar a localização. Ligue a localização (GPS) do celular e tente de novo na próxima vez.';
  }
}
