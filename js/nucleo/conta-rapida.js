// A conta rápida da tela inicial ("Calcular", js/telas/inicio/ferramentas.js) com todas as obras da calculadora inteira
// (pedido do dono, 12/12/2026: "Aqui tem que ter todas as obras: galpão, piscina, tudo"). A lista sai dos modelos e dos
// atalhos da calculadora (js/nucleo/calculadora.js, ATALHOS_DE_TIPO e atalhosDeTipo): modelo que não veio não aparece,
// modelo novo aparece sozinho. Cada tipo pede UMA medida, a principal do modelo (a área, o comprimento, a quantidade...);
// o resto fica no padrão do modelo, como a calculadora inteira faria. A conta é a mesma (calcularFaixa).

import { ATALHOS_DE_TIPO, atalhosDeTipo, formaDoModelo, limparEntrada, calcularFaixa } from './calculadora.js';

/** Os grupos do seletor, nesta ordem. Os atalhos de um tipo só e "Outra" ficam em Obras. */
export const GRUPO_DAS_OBRAS = 'Obras';
const GRUPO_DO_ATALHO = Object.freeze({ apartamento: 'Apartamento e reforma', reforma: 'Apartamento e reforma' });

// A ordem das obras dentro de "Obras" (as que não estão aqui vêm depois, pelo nome). Só ordena: não cria tipo.
const ORDEM_DAS_OBRAS = Object.freeze(['casa-terrea', 'sobrado', 'predio', 'chale', 'galpao', 'garagem', 'piscina', 'area-gourmet',
  'laje', 'muro', 'cerca', 'calcada', 'cobertura', 'ampliacao', 'curral', 'fossa']);

// O número que já vem na caixa quando a medida do modelo não tem padrão (com padrão, vale o do modelo). Tipo fora daqui
// e sem padrão: o mínimo que o modelo aceita.
const MEDIDA_INICIAL = Object.freeze({
  'casa-terrea': 70, sobrado: 140, predio: 800, chale: 40, galpao: 300, garagem: 30, piscina: 24, 'area-gourmet': 25,
  laje: 40, muro: 20, cerca: 100, calcada: 20, cobertura: 60, ampliacao: 20, curral: 400, fossa: 4,
  'apartamento-acabamento': 60, 'apartamento-reforma': 60, 'reforma-banheiro': 4, 'reforma-cozinha': 10,
  'serralheria-portao': 3, 'serralheria-grade': 1.2, 'serralheria-guarda-corpo': 6, 'serralheria-mezanino': 20,
  'serralheria-escada': 3, 'serralheria-alambrado': 30, 'serralheria-cobertura': 4,
  'esquadria-janela': 1.2, 'vidro-box': 1.2, 'vidro-espelho': 1, 'vidro-sacada': 4, 'vidro-sob-medida': 1,
  'eletricista-fiacao': 70, 'eletricista-instalacao': 70, 'eletricista-fita-led': 10,
  'encanador-esgoto': 15, 'encanador-tubulacao': 20,
});

function ehObjeto(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

/** "12,5" para a caixa (sem zeros à toa). */
function textoDoNumero(n) {
  return String(Math.round(Number(n) * 100) / 100).replace('.', ',');
}

/**
 * A medida que a conta rápida pede para o modelo: a área (m²) nos tipos com largura × comprimento (com "Sei só a
 * área"), senão o primeiro campo obrigatório que a calculadora mostra. null quando o modelo não tem campo para isso.
 * @returns {null|{campo: string, rotulo: string, unidade: string, soArea: boolean, inteiro: boolean, inicial: string,
 *   pedeMais: string[], minimo: number|null, maximo: number|null}}
 *   pedeMais: os outros campos obrigatórios sem padrão (a conta rápida não sabe preencher: "Ver detalhado")
 */
export function medidaDoModelo(modelo) {
  const forma = formaDoModelo(modelo);
  if (!forma) return null;
  const defs = new Map(modelo.campos.filter(ehObjeto).map((c) => [c.campo, c]));
  let def = null;
  let soArea = false;
  if (forma.lados && defs.has(forma.lados.area)) {
    def = defs.get(forma.lados.area);
    soArea = true;
  } else {
    def = forma.campos.find((c) => c.obrigatorio === true) || forma.campos[0] || null;
  }
  if (!def) return null;
  const inteiro = def.tipo === 'inteiro';
  const unidade = soArea ? 'm²' : (typeof def.unidade === 'string' && def.unidade ? def.unidade : 'un');
  let inicial = typeof def.padrao === 'number' && def.padrao > 0 ? def.padrao : MEDIDA_INICIAL[modelo.tipo];
  if (!(typeof inicial === 'number' && inicial > 0)) inicial = typeof def.minimo === 'number' && def.minimo > 0 ? def.minimo : 1;
  if (typeof def.minimo === 'number' && inicial < def.minimo) inicial = def.minimo;
  if (typeof def.maximo === 'number' && inicial > def.maximo) inicial = def.maximo;
  const pedeMais = forma.campos
    .filter((c) => c.campo !== def.campo && c.obrigatorio === true && !(typeof c.padrao === 'number'))
    .map((c) => String(c.rotulo || c.campo));
  return {
    campo: def.campo, rotulo: String(def.rotulo || def.campo), unidade, soArea, inteiro,
    inicial: textoDoNumero(inteiro ? Math.round(inicial) : inicial), pedeMais,
    minimo: typeof def.minimo === 'number' ? def.minimo : null, maximo: typeof def.maximo === 'number' ? def.maximo : null,
  };
}

/**
 * Os tipos da conta rápida, nos grupos do seletor: Obras, Apartamento e reforma, Serralheria, Janela e porta, Vidro,
 * Eletricista e Encanador (o nome de cada grupo é o do atalho da calculadora). O nome de cada tipo é o que a
 * calculadora inteira mostra: o do atalho quando ele abre um tipo só (Casa, Piscina), senão o nome do modelo.
 * @param {object[]} modelos
 * @returns {Array<{grupo: string, tipos: Array<{tipo: string, rotulo: string, grupo: string, campo: string,
 *   rotuloDaMedida: string, unidade: string, soArea: boolean, inteiro: boolean, inicial: string, pedeMais: string[],
 *   minimo: number|null, maximo: number|null}>}>}
 */
export function gruposRapidos(modelos) {
  const lista = Array.isArray(modelos) ? modelos.filter((m) => ehObjeto(m) && typeof m.tipo === 'string') : [];
  const porTipo = new Map(lista.map((m) => [m.tipo, m]));
  const tambem = new Set(ATALHOS_DE_TIPO.flatMap((a) => (Array.isArray(a.tambem) ? a.tambem : [])));
  const doAtalho = new Map(ATALHOS_DE_TIPO.map((a) => [a.chave, a]));
  const grupos = new Map([[GRUPO_DAS_OBRAS, []]]);
  for (const atalho of atalhosDeTipo(lista)) {
    const def = doAtalho.get(atalho.chave) || {};
    for (const t of atalho.tipos) {
      const modelo = porTipo.get(t.tipo);
      const medida = medidaDoModelo(modelo);
      if (!medida) continue;
      // Um tipo só no atalho (Casa, Piscina, Muro), "Outra" e os de `tambem` (a fossa): Obras. Os de prefixo: o grupo do
      // atalho (o apartamento e a reforma juntos).
      const grupo = def.tipo || !def.prefixo || tambem.has(t.tipo) ? GRUPO_DAS_OBRAS : (GRUPO_DO_ATALHO[atalho.chave] || atalho.rotulo);
      const rotulo = def.tipo ? atalho.rotulo : t.nome;
      if (!grupos.has(grupo)) grupos.set(grupo, []);
      grupos.get(grupo).push({
        tipo: t.tipo, rotulo, grupo, campo: medida.campo, rotuloDaMedida: medida.rotulo, unidade: medida.unidade,
        soArea: medida.soArea, inteiro: medida.inteiro, inicial: medida.inicial, pedeMais: medida.pedeMais,
        minimo: medida.minimo, maximo: medida.maximo,
      });
    }
  }
  const posicao = (tipo) => {
    const i = ORDEM_DAS_OBRAS.indexOf(tipo);
    return i < 0 ? ORDEM_DAS_OBRAS.length : i;
  };
  grupos.get(GRUPO_DAS_OBRAS).sort((a, b) => posicao(a.tipo) - posicao(b.tipo) || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
  return [...grupos].filter(([, tipos]) => tipos.length).map(([grupo, tipos]) => ({ grupo, tipos }));
}

/** A medida serve para o tipo (dentro do que o modelo aceita)? Para guardar a medida quando a pessoa troca o tipo. */
export function medidaServe(t, medida) {
  const n = Number(medida);
  if (!t || !(n > 0)) return false;
  if (t.inteiro && !Number.isInteger(n)) return false;
  if (typeof t.minimo === 'number' && n < t.minimo) return false;
  if (typeof t.maximo === 'number' && n > t.maximo) return false;
  return true;
}

/** Todos os tipos da conta rápida, em fila (na ordem do seletor). */
export function tiposRapidos(modelos) {
  return gruposRapidos(modelos).flatMap((g) => g.tipos);
}

/**
 * A entrada da calculadora para o tipo e a medida da conta rápida (limparEntrada): a mesma que "Ver detalhado" guarda.
 * @param {{tipo: string, campo: string, soArea: boolean}} t um item de tiposRapidos
 * @param {string|number} medida
 */
export function entradaRapida(t, medida) {
  return limparEntrada({ tipo: t.tipo, padrao: 'medio', soArea: t.soArea === true, valores: { [t.campo]: String(medida ?? '') } });
}

/**
 * A conta rápida: calcularFaixa com a entrada rápida. O tipo que pede mais de uma medida sem padrão (a largura e o
 * comprimento da cobertura metálica) não sai daqui: { ok: false, motivo: 'pede-mais', texto } com o que falta.
 * @param {object} t um item de tiposRapidos
 * @param {string|number} medida
 * @param {object} bases as de calcularFaixa (modelo, composicoes, contexto...)
 */
export function contaRapida(t, medida, bases) {
  if (t && Array.isArray(t.pedeMais) && t.pedeMais.length) {
    const falta = t.pedeMais.map((r) => r.toLocaleLowerCase('pt-BR')).join(' e ');
    return { ok: false, motivo: 'pede-mais', texto: `Pede também ${falta}: toque em "Ver detalhado".`, campos: [] };
  }
  return calcularFaixa(entradaRapida(t, medida), bases);
}
