// Leitor do projeto HIDRÁULICO e sanitário (PDF com texto, texto solto ou DXF). Lê, sem IA:
// - a lista de materiais: tubo de água fria (PVC soldável, pelo diâmetro em mm ou polegada), tubo de esgoto (pelo
//   diâmetro), água quente (PPR, CPVC, cobre), água de chuva, conexões (joelho, tê, luva, curva...), registros,
//   ralos, caixas sifonadas, caixa de gordura, de inspeção e caixa d'água (com os litros);
// - linhas de resumo ("Pontos de água: 18", "Caixa d'água 1.000 L");
// - no DXF, os blocos (ralo, caixa sifonada, registro, caixas, pontos) e o comprimento das linhas das camadas de
//   tubulação com o diâmetro no nome da camada ("AF-25", "ESG 100"); as etiquetas "CI-01", "CG" contadas uma vez;
// - parâmetros: aquecimento solar, fossa ou rede de esgoto, piscina.

import {
  NUM, normal, lerNumeroBr, linhasDaEntrada, itensDaLista, medicao, consolidar, contarBlocos, metrosPorCamada,
} from './projeto-ler.js';
import { CHAVES, chavesDoTipo, conferirFaixas } from './projeto-medicoes.js';
import { entidadesDoDxf } from './dxf-ler.js';

const nome = (chave) => CHAVES[chave].nome;
/** Polegada → mm (soldável de água fria). */
const AGUA_POL = Object.freeze({ '1/2': 20, '3/4': 25, '1': 32, '1.1/4': 40, '1.1/2': 50 });
const AGUA_MM = [20, 25, 32, 40, 50];
const ESGOTO_MM = [40, 50, 75, 100];

function diametro(t) {
  const mm = t.match(/(?:Ø|DN|DE|DIAM\.?)?\s*(\d{2,3})\s*MM\b/) || t.match(/(?:Ø|DN|\bDE)\s*(\d{2,3})\b/);
  if (mm) return { mm: Number(mm[1]) };
  const pol = t.match(/(1[ .]1\/[24]|1\/2|3\/4|\b1)\s*(?:"|''|POL)/);
  if (pol) return { pol: pol[1].replace(' ', '.') };
  return null;
}

/**
 * A chave de um item da lista de materiais do hidráulico. null quando o item não entra na lista do app.
 * @returns {{chave: string, fator?: number, aviso?: string, litros?: number}|null}
 */
export function chaveDoItemHidraulico(descricao, unidade) {
  const t = normal(descricao);
  if (unidade === 'm' || unidade === 'barra') {
    if (!/\bTUBOS?\b|\bCANOS?\b|TUBULACAO/.test(t)) return null;
    const fator = unidade === 'barra' ? 6 : 1;
    const aviso = unidade === 'barra' ? 'contado em barras de 6 m' : undefined;
    if (/PPR|CPVC|COBRE|AGUA QUENTE|\bAQ\b|PEX/.test(t)) return { chave: 'agua-quente', fator, aviso };
    if (/PLUVIAL|AGUAS? (DE )?CHUVA|\bAP\b/.test(t)) return { chave: 'tubo-pluvial', fator, aviso };
    const d = diametro(t);
    if (/ESGOTO|SERIE (NORMAL|R|REFORCADA)|\bESG\b|SANITARIO|VENTILACAO/.test(t)) {
      const mm = d && d.mm && ESGOTO_MM.includes(d.mm) ? d.mm : null;
      return { chave: mm ? `tubo-esgoto-${mm}` : 'tubo-esgoto', fator, aviso };
    }
    if (/SOLDAVEL|AGUA FRIA|\bAF\b|MARROM|\bAGUA\b/.test(t)) {
      const mm = d ? (d.mm && AGUA_MM.includes(d.mm) ? d.mm : AGUA_POL[d.pol] || null) : null;
      return { chave: mm ? `tubo-agua-${mm}` : 'tubo-agua', fator, aviso };
    }
    // Tubo sem dizer: pelo diâmetro (75 e 100 só existem no esgoto; 20, 25 e 32 só na água).
    if (d && d.mm && [75, 100].includes(d.mm)) return { chave: `tubo-esgoto-${d.mm}`, fator, aviso };
    if (d && d.mm && [20, 25, 32].includes(d.mm)) return { chave: `tubo-agua-${d.mm}`, fator, aviso };
    return null;
  }
  if (unidade === 'L') return null;
  if (unidade !== 'un') return null;
  if (/CAIXA\s+(D.?\s?AGUA|DAGUA)|RESERVATORIO|CAIXA DE AGUA/.test(t)) {
    const l = t.match(new RegExp(`(${NUM})\\s*(L|LT|LTS|LITROS)\\b`));
    const litros = l ? lerNumeroBr(l[1]) : null;
    return { chave: 'caixa-dagua', litros: litros >= 100 && litros <= 20000 ? litros : null };
  }
  if (/CAIXA\s+(DE\s+)?GORDURA|\bCG\b/.test(t)) return { chave: 'caixa-gordura' };
  if (/CAIXA\s+(DE\s+)?INSPE|\bCI\b/.test(t)) return { chave: 'caixa-inspecao' };
  if (/CAIXA\s+SIFONADA|\bCX\.?\s*SIF/.test(t)) return { chave: 'caixas-sifonadas' };
  if (/\bRALOS?\b/.test(t)) return { chave: /SIFONAD/.test(t) && /CAIXA/.test(t) ? 'caixas-sifonadas' : 'ralos' };
  if (/REGISTRO/.test(t)) return { chave: 'registros' };
  if (/PONTOS?\s+DE\s+AGUA/.test(t)) return { chave: 'pontos-agua' };
  if (/PONTOS?\s+DE\s+ESGOTO/.test(t)) return { chave: 'pontos-esgoto' };
  if (/\b(JOELHOS?|TES?|TE|LUVAS?|CURVAS?|BUCHAS?|ADAPTADOR|REDUCAO|CAP|TAMPAO|NIPLES?|UNIAO|JUNCAO|COTOVELO|PLUG|BUJAO)\b/.test(t) && !/PPR|CPVC|COBRE/.test(t)) return { chave: 'conexoes' };
  return null;
}

const RESUMOS = [
  ['pontos-agua', /PONTOS?\s+DE\s+(AGUA|CONSUMO)/],
  ['pontos-esgoto', /PONTOS?\s+DE\s+ESGOTO/],
  ['ralos', /\bRALOS\b/],
  ['registros', /\bREGISTROS\b/],
];

function linhasDeResumo(lista, saida) {
  for (const l of lista) {
    if (l.length > 70) continue;
    const t = normal(l);
    for (const [chave, re] of RESUMOS) {
      const m = t.match(re);
      if (!m) continue;
      const depois = t.slice(m.index + m[0].length).match(new RegExp(`^\\s*(?:TOTAL)?\\s*[=:]\\s*(${NUM})\\s*(?:UN|PCS?|PONTOS?)?\\.?$`));
      const antes = t.match(new RegExp(`^(?:TOTAL\\s+(?:DE\\s+)?)?(${NUM})\\s+${m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
      const v = lerNumeroBr((depois || antes || [])[1]);
      if (v > 0 && Number.isInteger(v)) saida.push(medicao(chave, nome(chave), v, 'un', 'texto', 'alta', l));
    }
    // Caixa d'água escrita no desenho: "CAIXA D'ÁGUA 1.000 L", "RESERVATÓRIO 2x 500 L".
    const cx = t.match(new RegExp(`(?:CAIXA\\s+D.?\\s?AGUA|RESERVATORIO)[^0-9]*(?:(\\d)\\s*[X×]\\s*)?(${NUM})\\s*(?:L|LT|LTS|LITROS)\\b`));
    if (cx) {
      const litros = lerNumeroBr(cx[2]);
      const n = cx[1] ? Number(cx[1]) : 1;
      if (litros >= 100 && litros <= 20000) {
        saida.push(medicao('caixa-dagua-litros', nome('caixa-dagua-litros'), litros * n, 'L', 'texto', 'alta', l));
        saida.push(medicao('caixa-dagua', nome('caixa-dagua'), n, 'un', 'texto', 'media', l));
      }
    }
  }
}

const BLOCOS = [
  { chave: 'caixas-sifonadas', nome: /CAIXA ?SIF|CX ?SIF|^CS\b/, camada: /SIFON/ },
  { chave: 'ralos', nome: /RALO|^RS\b|^RL\b|FLOOR ?DRAIN/, camada: /RALO/ },
  { chave: 'registros', nome: /REGISTRO|^REG\b|^RG\b|VALVE|VALVULA/, camada: /REGISTRO/ },
  { chave: 'caixa-gordura', nome: /GORDURA|^CG\b/, camada: /GORDURA/ },
  { chave: 'caixa-inspecao', nome: /INSPE|^CI\b/, camada: /INSPE/ },
  { chave: 'caixa-dagua', nome: /CAIXA ?D ?AGUA|RESERVAT|^CX ?AGUA/, camada: /RESERVAT/ },
  { chave: 'pontos-esgoto', nome: /PONTO ?(DE )?ESG|^PE\b/, camada: /PONTO.*ESG/ },
  { chave: 'pontos-agua', nome: /PONTO ?(DE )?AGUA|^PA\b|TORNEIRA|^AF ?PONTO/, camada: /PONTO.*AGUA/ },
];

function desenho(ent, saida, avisos, naoLido) {
  const blocos = contarBlocos(ent, BLOCOS);
  for (const [chave, v] of blocos) saida.push(medicao(chave, nome(chave), v.quantidade, 'un', 'desenho', 'media', `blocos ${[...v.nomes].join(', ')}`));
  // Etiquetas de caixa: "CI-01", "CI 02", "CG" (cada número uma vez).
  const etiquetas = { 'caixa-inspecao': new Set(), 'caixa-gordura': new Set() };
  for (const t of (ent.textos || []).slice(0, 20000)) {
    const n = normal(t.texto);
    const ci = n.match(/^C\.?I\.?\s*-?\s*(\d{1,2})$/);
    const cg = n.match(/^C\.?G\.?\s*-?\s*(\d{0,2})$/);
    if (ci) etiquetas['caixa-inspecao'].add(ci[1]);
    if (cg) etiquetas['caixa-gordura'].add(cg[1] || `${Math.round(t.x)}:${Math.round(t.y)}`);
  }
  for (const [chave, s] of Object.entries(etiquetas)) if (s.size && !blocos.has(chave)) saida.push(medicao(chave, nome(chave), s.size, 'un', 'desenho', 'media', `etiquetas ${chave === 'caixa-inspecao' ? 'CI' : 'CG'}`));
  const ehTubo = (c) => /AGUA|\bAF\b|ESGOTO|\bESG\b|\bEP\b|HIDR|TUBUL|PLUVIAL|\bAP\b|\bAQ\b|QUENTE|VENTIL/.test(normal(c).replace(/[_-]+/g, ' '));
  const porChave = new Map();
  for (const [camada, m] of metrosPorCamada(ent, ehTubo)) {
    const t = normal(camada).replace(/[_-]+/g, ' ');
    const d = Number((t.match(/\b(20|25|32|40|50|75|100)\b/) || [])[1]) || null;
    let chave = null;
    if (/QUENTE|\bAQ\b|PPR|CPVC/.test(t)) chave = 'agua-quente';
    else if (/PLUVIAL|\bAP\b/.test(t)) chave = 'tubo-pluvial';
    else if (/ESGOTO|\bESG\b|\bEP\b|VENTIL|SANIT/.test(t)) chave = d && ESGOTO_MM.includes(d) ? `tubo-esgoto-${d}` : 'tubo-esgoto';
    else if (/AGUA|\bAF\b|FRIA/.test(t)) chave = d && AGUA_MM.includes(d) ? `tubo-agua-${d}` : 'tubo-agua';
    if (!chave) continue;
    porChave.set(chave, (porChave.get(chave) || 0) + m);
  }
  for (const [chave, m] of porChave) saida.push(medicao(chave, nome(chave), m, 'm', 'desenho', 'media', 'linhas da camada de tubulação'));
  if (porChave.size) avisos.push('Tubos medidos pelas linhas da planta, sem as subidas e descidas nas paredes.');
  if (!blocos.size && !porChave.size && !etiquetas['caixa-inspecao'].size && !etiquetas['caixa-gordura'].size) naoLido.push('O desenho do DXF não tem blocos nem camadas com nome de ralo, registro, caixa ou tubo.');
}

function parametrosDoHidraulico(lista) {
  const t = normal(lista.join(' \n '));
  const saida = [];
  if (/AQUECEDOR\s+SOLAR|AQUECIMENTO\s+SOLAR|COLETOR(ES)?\s+SOLAR|PLACAS?\s+SOLAR(ES)?\s+(DE|PARA)\s+(AGUA|AQUEC)|BOILER/.test(t)) saida.push({ chave: 'conforto', valor: 'solar', origem: 'texto', confianca: 'alta', trecho: 'aquecimento solar' });
  if (/FOSSA|SUMIDOURO|FILTRO\s+ANAEROBIO/.test(t)) saida.push({ chave: 'esgoto', valor: 'fossa', origem: 'texto', confianca: 'alta', trecho: 'fossa' });
  else if (/REDE\s+(PUBLICA|COLETORA)(\s+DE\s+ESGOTO)?|LIGACAO\s+(NA|A)\s+REDE/.test(t)) saida.push({ chave: 'esgoto', valor: 'rede', origem: 'texto', confianca: 'media', trecho: 'rede pública' });
  if (/\bPISCINA\b/.test(t)) saida.push({ chave: 'piscina', valor: true, origem: 'texto', confianca: 'media', trecho: 'piscina' });
  return saida;
}

/**
 * Lê o projeto hidráulico e sanitário.
 * @param {{texto?: string|string[], dxf?: string, entidades?: object}} entrada
 * @returns {{ok: boolean, tipo: 'hidraulico', medicoes: object[], parametros: object[], avisos: string[], naoLido: string[]}}
 */
export function lerHidraulico(entrada = {}) {
  const avisos = [];
  const naoLido = [];
  const ent = entrada.entidades || (typeof entrada.dxf === 'string' ? entidadesDoDxf(entrada.dxf) : null);
  if (ent && ent.ok === false) naoLido.push(ent.texto);
  if (ent && ent.ok && ent.unidadeAdivinhada) avisos.push(`O DXF não diz a unidade: o app leu como ${ent.unidade}.`);
  const lista = linhasDaEntrada({ texto: entrada.texto, entidades: ent && ent.ok ? ent : null });
  if (!lista.length && !(ent && ent.ok)) {
    return { ok: false, tipo: 'hidraulico', medicoes: [], parametros: [], avisos, naoLido: naoLido.length ? naoLido : ['O arquivo não tem texto para ler (pode ser imagem escaneada). Mande a foto da folha para a leitura com IA.'] };
  }
  const brutas = [];
  const daLista = new Map();
  const semLigacao = [];
  let litros = 0;
  let litrosTrecho = '';
  for (const item of itensDaLista(lista)) {
    const c = chaveDoItemHidraulico(item.descricao, item.unidade);
    if (!c) { semLigacao.push(item.descricao); continue; }
    const q = item.quantidade * (c.fator || 1);
    const atual = daLista.get(c.chave) || { q: 0, trecho: item.trecho, avisos: new Set() };
    atual.q += q;
    if (c.aviso) atual.avisos.add(c.aviso);
    daLista.set(c.chave, atual);
    if (c.litros) { litros += c.litros * item.quantidade; litrosTrecho = litrosTrecho || item.trecho; }
  }
  for (const [chave, v] of daLista) {
    brutas.push(medicao(chave, nome(chave), v.q, CHAVES[chave].unidade, 'tabela', v.avisos.size ? 'media' : 'alta', v.trecho));
    for (const a of v.avisos) avisos.push(`${nome(chave)}: ${a}.`);
  }
  if (litros > 0) brutas.push(medicao('caixa-dagua-litros', nome('caixa-dagua-litros'), litros, 'L', 'tabela', 'alta', litrosTrecho));
  linhasDeResumo(lista, brutas);
  if (ent && ent.ok) desenho(ent, brutas, avisos, naoLido);
  if (!brutas.length) naoLido.push('O app não achou lista de materiais nem contagem escrita neste projeto.');
  else if (semLigacao.length) naoLido.push(`${semLigacao.length === 1 ? 'Um item da lista' : `${semLigacao.length} itens da lista`} sem lugar no app (ex.: ${semLigacao.slice(0, 3).join('; ')}).`);
  if (!brutas.some((m) => m.chave.startsWith('pontos-'))) naoLido.push('Os pontos de água e de esgoto não estão escritos nem desenhados como bloco.');
  const juntas = consolidar(brutas, avisos, chavesDoTipo('hidraulico'));
  const conferido = conferirFaixas(juntas);
  avisos.push(...conferido.avisos);
  const parametros = parametrosDoHidraulico(lista);
  return {
    ok: conferido.medicoes.length > 0 || parametros.length > 0,
    tipo: 'hidraulico',
    medicoes: conferido.medicoes,
    parametros,
    avisos: [...new Set(avisos)].map((a) => a.replace(/\s+/g, ' ')),
    naoLido: [...new Set([...naoLido, ...conferido.naoLido])],
  };
}

