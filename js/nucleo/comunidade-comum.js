// Comunidade (o espaço à parte): miudezas que as regras puras do espaço dividem entre si.
// Puro: sem tela, sem banco, sem rede e sem relógio (quem chama manda `agora` e `hoje`). Roda no Node e no navegador.
// Só os arquivos js/nucleo/comunidade-*.js importam daqui (desenho da Comunidade, seção 2.10, item 1).

/** As 27 unidades da federação. */
export const UFS = Object.freeze([
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]);

/** Os dois primeiros algarismos do código de município de cada estado (lista oficial de municípios). */
export const CODIGO_DO_ESTADO = Object.freeze({
  RO: '11', AC: '12', AM: '13', RR: '14', PA: '15', AP: '16', TO: '17', MA: '21', PI: '22', CE: '23', RN: '24', PB: '25',
  PE: '26', AL: '27', SE: '28', BA: '29', MG: '31', ES: '32', RJ: '33', SP: '35', PR: '41', SC: '42', RS: '43', MS: '50',
  MT: '51', GO: '52', DF: '53',
});

/** Id de documento do servidor (e de rascunho do aparelho): 16 letras e números. */
export const FORMATO_DO_ID = /^[A-Za-z0-9]{16}$/;

/** Código de município: 7 algarismos, em texto. */
export const FORMATO_DO_MUNICIPIO = /^\d{7}$/;

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_POR_DIA = 86400000;

export const ehObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const lista = (v) => (Array.isArray(v) ? v : []);
export const ehTexto = (v) => typeof v === 'string';
export const ehId = (v) => typeof v === 'string' && FORMATO_DO_ID.test(v);
export const ehInteiro = (v, minimo = -Infinity, maximo = Infinity) => Number.isInteger(v) && v >= minimo && v <= maximo;
export const ehNumero = (v, minimo = -Infinity, maximo = Infinity) => typeof v === 'number' && Number.isFinite(v) && v >= minimo && v <= maximo;

/** Minúsculas e sem acento. */
export function simples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

/** Texto aparado, com os espaços seguidos juntados num só. */
export function aparar(texto) {
  return typeof texto === 'string' ? texto.replace(/\s+/g, ' ').trim() : '';
}

/** Quantas letras (pontos de código) tem o texto: "ação" tem 4. */
export function tamanho(texto) {
  return [...String(texto ?? '')].length;
}

/** 'AAAA-MM-DD' de verdade (o dia existe no calendário)? */
export function ehDia(texto) {
  const m = typeof texto === 'string' ? DIA.exec(texto) : null;
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** Milissegundos de um instante ISO (ou de um dia 'AAAA-MM-DD', à meia-noite UTC); null se não dá para ler. */
export function msDe(instante) {
  if (instante instanceof Date) return Number.isFinite(instante.getTime()) ? instante.getTime() : null;
  if (typeof instante === 'number') return Number.isFinite(instante) ? instante : null;
  if (typeof instante !== 'string' || !instante) return null;
  if (ehDia(instante)) {
    const [a, m, d] = instante.split('-').map(Number);
    return Date.UTC(a, m - 1, d);
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(instante)) return null;
  const ms = Date.parse(instante);
  return Number.isFinite(ms) ? ms : null;
}

/** Dias (com fração) de `de` até `ate`; null se um dos dois não dá para ler. */
export function diasDesde(de, ate) {
  const a = msDe(de);
  const b = msDe(ate);
  return a === null || b === null ? null : (b - a) / MS_POR_DIA;
}

/** O instante ISO `horas` depois de `instante` (null se não dá para ler). */
export function somarHoras(instante, horas) {
  const ms = msDe(instante);
  return ms === null ? null : new Date(ms + horas * 3600000).toISOString();
}

/**
 * Resumo curto e estável de um texto (FNV-1a de 32 bits): o mesmo texto dá sempre o mesmo número, no Node e no
 * navegador. Não é segredo nem segurança: serve para sorteio que todo mundo pode refazer (o rodízio do dia).
 */
export function resumo32(texto) {
  let h = 0x811c9dc5;
  for (const ch of String(texto ?? '')) {
    const cp = ch.codePointAt(0);
    h ^= cp & 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
    if (cp > 0xff) {
      h ^= (cp >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h >>> 0;
}

/** Cópia funda e congelada (só dados de JSON). */
export function congelar(valor) {
  if (Array.isArray(valor)) return Object.freeze(valor.map(congelar));
  if (ehObjeto(valor)) {
    const saida = {};
    for (const [k, v] of Object.entries(valor)) saida[k] = congelar(v);
    return Object.freeze(saida);
  }
  return valor;
}

/** As chaves do objeto são exatamente estas (nem a mais, nem a menos)? */
export function mesmasChaves(objeto, chaves) {
  if (!ehObjeto(objeto)) return false;
  const tem = Object.keys(objeto).sort();
  const quer = [...chaves].sort();
  return tem.length === quer.length && tem.every((c, i) => c === quer[i]);
}
