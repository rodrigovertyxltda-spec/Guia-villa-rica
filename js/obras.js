// Obras: ler a frase, criar a obra pela estimativa, carregar a obra de demonstração e montar o resumo.
// Junta as regras (js/nucleo) com a camada de dados, os Tijolos e as bases de dados/.
// As telas chamam estas funções; nenhuma conta de obra fica escrita na tela.

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import * as permissoes from './permissoes.js';
import * as bases from './bases.js';
import * as precos from './servicos/precos.js';
import * as tempo from './tempo.js';
import {
  interpretar, completar, montarLivre, camposDoModelo, registrosDoExemplo, avisosDasMedidas, TIPOS_COM_MODELO,
} from './nucleo/estimador.js';
import { orcamentoDaObra, orcadoPorEtapa, obraUsaExemplo } from './nucleo/orcamento.js';
import { orcamentoComReferencia } from './nucleo/orcamento-referencia.js';
import { avancoDaObra, fimPrevistoDaObra, datasDasEtapas } from './nucleo/cronograma.js';
import { DIA_DE_FECHAMENTO_PADRAO, ehDia } from './nucleo/datas.js';
import { emEstimativa, conferirInicio } from './nucleo/fase.js';
import { UFS, PADROES } from './nucleo/modelo.js';
import { formatarQuantidade, lerQuantidade } from './nucleo/dinheiro.js';
import { imovelGuardavel } from './nucleo/imovel-e-area.js';
import { normalizarDesenho3d } from './nucleo/acabamentos-3d.js';
import { avisoDoCusto } from './nucleo/referencias.js';
import {
  estimarComEscolhas, orcamentoComEscolhas, detalhesGuardaveis, escolhasDaObra, camposDasRespostas, campoDigitadoVence, mesmasRespostas,
  mesmaLista,
} from './nucleo/detalhes.js';

const CHAVE_DO_RASCUNHO = 'rascunho-da-obra';
const TAMANHO_DA_FRASE = 300;

/** Serviços de uma obra montada à mão (modo livre), no máximo. */
export const MAXIMO_DE_SERVICOS = 40;

/**
 * Serviços da obra da área de lazer criada pela calculadora (decisão do dono, 06/12/2026), no máximo: cada item
 * (piscina, área de churrasqueira, jardim...) traz as etapas do modelo dele, então passa das 40 da obra montada à mão.
 */
export const MAXIMO_DE_SERVICOS_DO_LAZER = 150;

// ───────────────────────── rascunho (a frase que a pessoa digitou) ─────────────────────────

/** Tamanho máximo do "entendido" da IA guardado no rascunho (em caracteres de JSON). */
const TAMANHO_DO_ENTENDIDO = 4000;

// Só as respostas que a tela de confirmação conhece: hoje, "15 x 25 é o terreno ou a construção?".
function respostasValidas(respostas) {
  const valor = respostas?.terrenoOuConstrucao;
  return ['terreno', 'construcao'].includes(valor) ? { terrenoOuConstrucao: valor } : {};
}

/**
 * A área de lazer que a calculadora mandou para a conferência: os itens (nome e tamanho, para mostrar), as linhas que
 * criam a obra (serviço, medida, local), a faixa, o padrão e se a pessoa quer criar. Só o que passa na conferência.
 */
function lazerGuardavel(lazer) {
  if (!lazer || typeof lazer !== 'object' || Array.isArray(lazer)) return null;
  const texto = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const itens = (Array.isArray(lazer.itens) ? lazer.itens : []).slice(0, 16)
    .filter((i) => i && typeof i === 'object' && texto(i.nome, 80))
    .map((i) => ({ chave: texto(i.chave, 40), nome: texto(i.nome, 80), tamanho: texto(i.tamanho, 60) }));
  const linhas = (Array.isArray(lazer.linhas) ? lazer.linhas : []).slice(0, MAXIMO_DE_SERVICOS_DO_LAZER)
    .filter((l) => l && typeof l.servico === 'string' && /^[a-z0-9-]{1,60}$/.test(l.servico)
      && typeof l.medida === 'number' && Number.isFinite(l.medida) && l.medida > 0 && l.medida <= 1e6)
    .map((l) => ({ servico: l.servico, medida: l.medida, local: texto(l.local, 60) }));
  const centavos = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  const minimo = centavos(lazer.faixa?.minimo);
  const maximo = centavos(lazer.faixa?.maximo);
  if (!itens.length || !linhas.length || minimo === null || maximo === null) return null;
  // De onde vem a faixa (achado da conferência da etapa B): com a referência do estado no total, a tela diz isso.
  const uf = typeof lazer.referencia?.uf === 'string' && /^[A-Z]{2}$/.test(lazer.referencia.uf) ? lazer.referencia.uf : null;
  return {
    itens, linhas, faixa: { minimo, maximo }, padrao: PADROES.includes(lazer.padrao) ? lazer.padrao : 'medio', criar: lazer.criar !== false,
    ...(uf && lazer.referencia.noTotal === true ? { referencia: { uf, noTotal: true } } : {}),
  };
}

function entendidoGuardavel(entendido) {
  if (!entendido || typeof entendido !== 'object' || Array.isArray(entendido)) return null;
  try {
    const texto = JSON.stringify(entendido);
    return texto.length <= TAMANHO_DO_ENTENDIDO ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

/**
 * Guarda a frase (e, se a pessoa trocou, o tipo) até a obra ser criada. Fica só neste aparelho,
 * ligada à conta que escreveu: quem entrar depois com outra conta não vê a frase.
 * respostas: o que a pessoa já respondeu na tela de confirmação ({ terrenoOuConstrucao: 'terreno'|'construcao' }).
 * entendido: o que a IA leu da frase (ver lerEntendido); a tela passa por lerEntendido antes de mostrar. Sem ele, a
 * tela lê a frase pelas regras do app.
 * origem 'calculadora' (decisão do dono, 06/12/2026): o entendido veio da calculadora da tela inicial (mesmo formato do
 * da IA, montado pelo app); a tela de conferência mostra "Da calculadora".
 */
export function guardarRascunho(rascunho) {
  const frase = String(rascunho?.frase ?? '').trim().slice(0, TAMANHO_DA_FRASE);
  if (!frase) {
    dados.local.apagar(CHAVE_DO_RASCUNHO);
    return null;
  }
  const guardado = { frase, tipo: typeof rascunho.tipo === 'string' && rascunho.tipo ? rascunho.tipo : null, conta: sessao.contaAtivaId() };
  const respostas = respostasValidas(rascunho.respostas);
  if (Object.keys(respostas).length) guardado.respostas = respostas;
  const entendido = entendidoGuardavel(rascunho.entendido);
  // O que já existe (calculadora, js/nucleo/imovel-e-area.js): vai junto, conferido.
  const imovel = imovelGuardavel(rascunho.imovel);
  if (imovel) guardado.imovel = imovel;
  if (entendido) {
    guardado.entendido = entendido;
    guardado.origem = rascunho.origem === 'calculadora' ? 'calculadora' : 'ia';
  }
  const lazer = lazerGuardavel(rascunho.lazer);
  if (lazer) guardado.lazer = lazer;
  // As escolhas do "Detalhar a obra" que vieram da calculadora ({ versao, respostas }): a obra nasce com elas.
  const detalhes = detalhesGuardaveis(rascunho.detalhes);
  if (detalhes) guardado.detalhes = detalhes;
  dados.local.gravar(CHAVE_DO_RASCUNHO, guardado);
  return lerGuardado(guardado);
}

function lerGuardado(guardado) {
  const lido = { frase: guardado.frase.slice(0, TAMANHO_DA_FRASE), tipo: typeof guardado.tipo === 'string' ? guardado.tipo : null };
  const respostas = respostasValidas(guardado.respostas);
  const imovel = imovelGuardavel(guardado.imovel);
  if (imovel) lido.imovel = imovel;
  if (Object.keys(respostas).length) lido.respostas = respostas;
  const entendido = ORIGENS_DO_ENTENDIDO.includes(guardado.origem) ? entendidoGuardavel(guardado.entendido) : null;
  if (entendido) {
    lido.entendido = entendido;
    lido.origem = guardado.origem;
  }
  const lazer = lazerGuardavel(guardado.lazer);
  if (lazer) lido.lazer = lazer;
  const detalhes = detalhesGuardaveis(guardado.detalhes);
  if (detalhes) lido.detalhes = detalhes;
  return lido;
}

/** De onde pode vir o "entendido" guardado no rascunho. */
const ORIGENS_DO_ENTENDIDO = Object.freeze(['ia', 'calculadora']);

/**
 * @returns {{frase: string, tipo: string|null, respostas?: object, entendido?: object, origem?: 'ia'|'calculadora',
 *   detalhes?: {versao: number, respostas: Record<string, string>}}|null} detalhes: as escolhas do "Detalhar a obra"
 */
export function rascunho() {
  const guardado = dados.local.ler(CHAVE_DO_RASCUNHO);
  if (!guardado || typeof guardado.frase !== 'string' || !guardado.frase.trim()) return null;
  if ((guardado.conta ?? null) !== sessao.contaAtivaId()) return null;
  return lerGuardado(guardado);
}

export function esquecerRascunho() {
  dados.local.apagar(CHAVE_DO_RASCUNHO);
}

// ───────────────────────── leitura da frase ─────────────────────────

/**
 * Lê a frase pelas regras e devolve o que a tela de confirmação precisa.
 * @param {string} frase
 * @param {string|null} [tipoEscolhido] quando a pessoa trocou o tipo na tela de confirmação
 * @param {{terrenoOuConstrucao?: 'terreno'|'construcao'}} [respostas] o que a pessoa respondeu na confirmação
 * @returns {Promise<Leitura>}
 */
export async function lerFrase(frase, tipoEscolhido = null, respostas = {}) {
  const [modelos, composicoes] = await Promise.all([bases.modelos(), bases.composicoes()]);
  const opcoes = { respostas: respostasValidas(respostas) };
  let lido = interpretar(frase, modelos, composicoes, opcoes);
  const tipo = modelos.some((m) => m.tipo === tipoEscolhido) ? tipoEscolhido : lido.tipo;
  if (tipo && tipo !== lido.tipo) {
    // Com o tipo trocado à mão, valem só as medidas que a frase disse, lidas como desse tipo (o terreno continua
    // terreno); o resto é o valor inicial do modelo novo.
    const doTipo = interpretar(frase, modelos, composicoes, { ...opcoes, tipo });
    lido = {
      ...lido, entendido: doTipo.entendido, perguntas: doTipo.perguntas, duvidas: doTipo.duvidas, medidasPresumidas: doTipo.medidasPresumidas,
      doTerreno: doTipo.doTerreno,
    };
  }
  return leituraDoTipo(lido, tipo, modelos);
}

/**
 * @typedef {object} Leitura o que a tela de confirmação mostra (lerFrase e lerEntendido devolvem o mesmo formato)
 * @property {object} lido a leitura (interpretar), com `origem: 'ia'` quando veio da IA
 * @property {string|null} tipo
 * @property {object|null} modelo
 * @property {object[]} modelos
 * @property {object[]} campos campos do modelo e o padrão de acabamento
 * @property {object} parametros já completos (completar)
 * @property {string[]} presumido campos com o valor inicial do modelo
 * @property {string[]} faltou medidas sem as quais não dá para criar
 * @property {string[]} ajustado campos que vieram fora da faixa do modelo (a tela mostra a faixa)
 * @property {object[]} duvidas "15 x 25 é o terreno ou a construção?" (a tela mostra dois botões)
 * @property {Record<string, string>} medidasPresumidas { terreno: 'maior', construcao: 'menor', comprimento: 'perimetro' }
 * @property {object[]} avisos avisos das medidas (estimador.avisosDasMedidas), calculados com os parâmetros completos
 */
function leituraDoTipo(lido, tipo, modelos) {
  const modelo = modelos.find((m) => m.tipo === tipo) ?? null;
  const duvidas = lido.duvidas || [];
  const medidasPresumidas = lido.medidasPresumidas || {};
  if (!modelo) {
    return { lido, tipo: null, modelo: null, modelos, campos: [], parametros: {}, presumido: [], faltou: ['tipo'], ajustado: [], duvidas: [], medidasPresumidas: {}, avisos: [] };
  }
  const completo = completar({ ...lido.entendido, tipo }, modelo);
  return {
    lido, tipo, modelo, modelos, campos: camposDoModelo(modelo),
    parametros: completo.parametros, presumido: completo.presumido, faltou: completo.faltou, ajustado: completo.ajustado,
    duvidas, medidasPresumidas, avisos: avisosDasMedidas(completo.parametros, modelo),
  };
}

// ───────────────────────── o que a IA entendeu ─────────────────────────

/** Unidades aceitas no "entendido" da IA, já no jeito do app. */
const UNIDADES_DO_ENTENDIDO = { m: 'm', metro: 'm', metros: 'm', m2: 'm²', 'm²': 'm²', 'metro quadrado': 'm²', 'metros quadrados': 'm²' };

// Um número do "entendido": número, texto com número ("12,5") ou { valor, unidade } com a unidade do campo.
function numeroDoEntendido(bruto, unidade) {
  let valor = bruto;
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) {
    const dita = UNIDADES_DO_ENTENDIDO[String(valor.unidade ?? '').trim().toLowerCase()];
    if (valor.unidade !== undefined && (!dita || (unidade && dita !== unidade))) return null;
    valor = valor.valor;
  }
  if (typeof valor === 'string') valor = lerQuantidade(valor.trim());
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? valor : null;
}

/**
 * Passa o que a IA entendeu da frase pela MESMA validação e pela MESMA tela de confirmação da leitura por regras.
 * A IA só entende; as contas continuam nas regras do app. Nada é gravado aqui: a obra só nasce quando a pessoa toca
 * em "Criar obra" (criarObra confere tudo de novo).
 *
 * Formato do `entendido` (tudo opcional; o que não for reconhecido é descartado e volta em `descartados`):
 *   {
 *     tipo: um dos TIPOS_COM_MODELO do estimador ('casa-terrea', 'sobrado', 'predio', 'chale', 'galpao', ...),
 *     terreno:   { largura, comprimento, area },           // metros e m²; o terreno NUNCA vira área construída
 *     construcao: { largura, comprimento, area, andares }, // área = área construída (sobrado: somando os andares)
 *     semMarca:  { largura, comprimento },                 // "15 x 25" sem dizer de quem é: vira a pergunta
 *     presumido: { terreno: true, construcao: true },      // a IA deduziu (ex.: o maior é o terreno): a tela pede para conferir
 *     quartos, banheiros, pavimentos, peDireito, altura, comprimento, fios, reguas, porteiras, ... // campos do modelo
 *     padrao: 'economico' | 'medio' | 'alto',
 *     material: 'eucalipto'
 *   }
 * Cada número pode vir como número, como texto ("12,5") ou como { valor, unidade } (unidade 'm' ou 'm²', a do campo).
 * Número fora da faixa do modelo aparece na tela com a faixa ("A IA leu 2.000 m², mas o app aceita de 15 a 1.000 m²").
 * @param {object} entendido o JSON que a IA devolveu (não confiável)
 * @param {string|null} [tipoEscolhido] o tipo que a pessoa escolheu na tela (vale mais que o da IA)
 * @param {{terrenoOuConstrucao?: 'terreno'|'construcao'}} [respostas]
 * @returns {Promise<Leitura & {descartados: string[]}>} lido.origem = 'ia'
 */
export async function lerEntendido(entendido, tipoEscolhido = null, respostas = {}) {
  const modelos = await bases.modelos();
  const bruto = entendido && typeof entendido === 'object' && !Array.isArray(entendido) ? entendido : {};
  const tipoDaIa = TIPOS_COM_MODELO.includes(bruto.tipo) ? bruto.tipo : null;
  const tipo = modelos.some((m) => m.tipo === tipoEscolhido) ? tipoEscolhido : tipoDaIa;
  const modelo = modelos.find((m) => m.tipo === tipo) ?? null;
  const descartados = [];
  const limpo = {};
  const duvidas = [];
  const medidasPresumidas = {};
  // lazer: o que a frase disse do resto do terreno (a calculadora lê; não é campo do modelo).
  const conhecidas = new Set(['tipo', 'terreno', 'construcao', 'semMarca', 'presumido', 'padrao', 'material', 'lazer']);

  if (modelo) {
    const campos = new Map(modelo.campos.map((c) => [c.campo, c]));
    const porNoCampo = (nome, valorBruto, origem) => {
      const def = campos.get(nome);
      if (!def) {
        descartados.push(origem);
        return;
      }
      if (def.tipo === 'sim-nao') {
        if (typeof valorBruto === 'boolean') limpo[nome] = valorBruto;
        else descartados.push(origem);
        return;
      }
      const valor = numeroDoEntendido(valorBruto, def.unidade);
      if (valor === null) descartados.push(origem);
      else limpo[nome] = def.tipo === 'inteiro' ? Math.round(valor) : valor;
    };
    for (const [chave, valor] of Object.entries(bruto)) {
      if (conhecidas.has(chave)) continue;
      conhecidas.add(chave);
      porNoCampo(chave, valor, chave);
    }
    const medidas = modelo.medidas || {};
    const bloco = (nome, dados) => {
      if (dados === undefined || dados === null) return;
      if (typeof dados !== 'object' || Array.isArray(dados) || !medidas[nome]) {
        descartados.push(nome);
        return;
      }
      for (const [parte, valor] of Object.entries(dados)) {
        const campo = parte === 'andares' ? medidas[nome].andares : (['largura', 'comprimento', 'area'].includes(parte) ? medidas[nome][parte] : null);
        if (campo) porNoCampo(campo, valor, `${nome}.${parte}`);
        else descartados.push(`${nome}.${parte}`);
      }
    };
    bloco('terreno', bruto.terreno);
    bloco('construcao', bruto.construcao);
    // par sem dono: a resposta da pessoa decide; sem ela, vira a mesma pergunta da leitura por regras
    if (bruto.semMarca && typeof bruto.semMarca === 'object') {
      const largura = numeroDoEntendido(bruto.semMarca.largura, 'm');
      const comprimento = numeroDoEntendido(bruto.semMarca.comprimento, 'm');
      const resposta = respostasValidas(respostas).terrenoOuConstrucao
        ?? (medidas.parSozinho === 'construcao' ? 'construcao' : null);
      if (largura > 0 && comprimento > 0 && medidas.terreno && medidas.construcao) {
        if (resposta) bloco(resposta, { largura, comprimento });
        else {
          const texto = `${formatarQuantidade(largura)} x ${formatarQuantidade(comprimento)} é o terreno ou a construção?`;
          duvidas.push({
            campo: 'terrenoOuConstrucao', largura, comprimento, area: Number((largura * comprimento).toFixed(2)), texto,
            opcoes: [{ valor: 'terreno', rotulo: 'É o terreno' }, { valor: 'construcao', rotulo: 'É a construção' }],
          });
        }
      } else descartados.push('semMarca');
    }
    if (bruto.presumido && typeof bruto.presumido === 'object') {
      if (bruto.presumido.terreno === true && medidas.terreno) medidasPresumidas.terreno = 'maior';
      if (bruto.presumido.construcao === true && medidas.construcao) medidasPresumidas.construcao = 'menor';
    }
    // muro e cerca em volta do terreno: sem o comprimento dito, o perímetro do terreno é o comprimento sugerido (a
    // mesma conta das regras; a tela pede para conferir)
    if (medidas.perimetro && medidas.terreno && limpo[medidas.perimetro] === undefined
      && limpo[medidas.terreno.largura] > 0 && limpo[medidas.terreno.comprimento] > 0) {
      limpo[medidas.perimetro] = Number((2 * (limpo[medidas.terreno.largura] + limpo[medidas.terreno.comprimento])).toFixed(2));
      medidasPresumidas[medidas.perimetro] = 'perimetro';
    }
    // construção dada por largura e comprimento: a área sai das regras (completar), nunca do terreno
  } else {
    for (const chave of Object.keys(bruto)) if (!conhecidas.has(chave)) descartados.push(chave);
  }
  if (PADROES.includes(bruto.padrao)) limpo.padrao = bruto.padrao;
  else if (bruto.padrao !== undefined) descartados.push('padrao');
  if (bruto.material === 'eucalipto') limpo.material = 'eucalipto';
  else if (bruto.material !== undefined) descartados.push('material');

  const perguntas = duvidas.map((d) => ({ campo: d.campo, texto: d.texto, tipo: 'opcao', opcoes: d.opcoes.map((o) => ({ ...o })) }));
  const lido = {
    frase: '', tipo, nomeDoTipo: modelo?.nome ?? '', modoLivre: false, citado: null, servicosSugeridos: [],
    entendido: limpo, parametros: {}, presumido: [], faltou: [], naoEntendido: [], perguntas, duvidas, medidasPresumidas,
    nomeSugerido: '', origem: 'ia',
  };
  const leitura = leituraDoTipo(lido, tipo, modelos);
  if (leitura.modelo) {
    const faltam = leitura.faltou.filter((campo) => !(duvidas.length && campo === leitura.modelo.medidas?.construcao?.area));
    const textos = new Map((leitura.modelo.perguntas || []).map((p) => [p.campo, p.texto]));
    for (const campo of faltam) if (textos.has(campo) && lido.perguntas.length < 2) lido.perguntas.push({ campo, texto: textos.get(campo), tipo: 'numero' });
    lido.parametros = leitura.parametros;
    lido.presumido = leitura.presumido;
    lido.faltou = leitura.faltou;
  }
  return { ...leitura, descartados: [...new Set(descartados)] };
}

/**
 * A faixa que o modelo aceita num campo de número, em texto: "o app aceita de 15 a 1.000 m² neste modelo".
 * @param {{minimo?: number, maximo?: number, unidade?: string}} def
 * @returns {string} '' quando o campo não tem faixa
 */
export function faixaDoCampo(def) {
  const unidade = def?.unidade ? ` ${def.unidade}` : '';
  const temMinimo = typeof def?.minimo === 'number';
  const temMaximo = typeof def?.maximo === 'number';
  if (temMinimo && temMaximo) return `o app aceita de ${formatarQuantidade(def.minimo)} a ${formatarQuantidade(def.maximo)}${unidade} neste modelo`;
  if (temMaximo) return `o app aceita até ${formatarQuantidade(def.maximo)}${unidade} neste modelo`;
  if (temMinimo) return `o app aceita a partir de ${formatarQuantidade(def.minimo)}${unidade} neste modelo`;
  return '';
}

// ───────────────────────── criar a obra ─────────────────────────

const TAMANHO_DO_NOME_DA_NOTA = 120;
const TAMANHO_DO_DOCUMENTO_DA_NOTA = 30;

function limpar(texto, maximo) {
  return String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

const SEM_O_BANCO = 'Não deu para ler as perguntas do "Detalhar a obra". Confira a internet e tente de novo.';

/**
 * Os parâmetros do pedido com as escolhas do "Detalhar a obra": parametros.detalhes, ou pedido.detalhes quando a
 * tela manda as escolhas à parte. completar() guarda só o formato { versao, respostas }.
 * @param {{parametros?: object, detalhes?: unknown}} pedido
 * @returns {object}
 */
function parametrosDoPedido(pedido) {
  const parametros = pedido?.parametros && typeof pedido.parametros === 'object' ? pedido.parametros : {};
  if (parametros.detalhes !== undefined || pedido?.detalhes === undefined) return parametros;
  return { ...parametros, detalhes: pedido.detalhes };
}

/**
 * A estimativa com as escolhas guardadas em parametros.detalhes (a mesma conta da calculadora e da conversa:
 * js/nucleo/detalhes.js). Obra sem escolhas: a estimativa de sempre. Com escolhas e sem o banco de perguntas: null,
 * para a obra não nascer com um preço diferente do que a pessoa viu.
 * @param {object} parametros já conferidos (completar)
 * @param {object} outras bases do estimador (composicoes, modelo, novoId, hoje, agora, obra, contexto)
 * @returns {Promise<object|null>}
 */
async function estimarComAsEscolhas(parametros, outras) {
  const comEscolhas = detalhesGuardaveis(parametros?.detalhes) !== null;
  const banco = comEscolhas ? await bases.detalhesOuNada() : null;
  if (comEscolhas && !banco) return null;
  return estimarComEscolhas(parametros, { ...outras, detalhes: banco });
}

const temValor = (v) => v !== undefined && v !== null && v !== '';

/**
 * O número que a pessoa deixou na conferência vence a resposta do "Detalhar a obra" (detalhes.campoDigitadoVence):
 * a resposta cujo campo não bate com o que veio da tela sai das escolhas, e a obra nasce com o número que a pessoa
 * viu e confirmou (achado da conferência, 06/12/2026). Sem escolhas ou sem o banco, nada muda.
 * @param {Record<string, unknown>} entrada os parâmetros como vieram da tela (antes de completar)
 * @param {Record<string, unknown>} parametros já conferidos (completar)
 * @param {object} modelo
 * @returns {Promise<{parametros: Record<string, unknown>, tiradas: object[]}>}
 */
async function campoDaConferenciaVence(entrada, parametros, modelo) {
  const guardados = detalhesGuardaveis(parametros?.detalhes);
  if (!guardados) return { parametros, tiradas: [] };
  const banco = await bases.detalhesOuNada();
  if (!banco) return { parametros, tiradas: [] };
  const digitados = Object.keys(entrada || {}).filter((c) => c !== 'detalhes' && c !== 'tipo' && temValor(entrada[c]));
  const r = campoDigitadoVence(modelo, parametros, guardados.respostas, parametros.padrao, banco, digitados);
  if (!r.tiradas.length) return { parametros, tiradas: [] };
  const novos = { ...parametros };
  if (Object.keys(r.respostas).length) novos.detalhes = { versao: guardados.versao, respostas: r.respostas };
  else delete novos.detalhes;
  return { parametros: novos, tiradas: r.tiradas };
}

/**
 * Os campos que as respostas do "Detalhar a obra" mudam (pé-direito, altura do muro, fundura da piscina...), para a
 * conferência mostrar o número da resposta e marcar "Da sua resposta" (detalhes.camposDasRespostas). Só os campos do
 * modelo. Vazio sem escolhas ou sem o banco.
 * @param {object} modelo
 * @param {Record<string, unknown>} parametros os da conferência
 * @param {{versao: number, respostas: Record<string, string>}} detalhes
 * @returns {Promise<Record<string, {valor: number|boolean, pergunta: string, opcao: string, rotulo: string}>>}
 */
export async function camposDasEscolhas(modelo, parametros, detalhes) {
  const guardados = detalhesGuardaveis(detalhes);
  if (!guardados || !modelo) return {};
  const banco = await bases.detalhesOuNada();
  if (!banco) return {};
  const campos = camposDasRespostas(modelo, { ...parametros, tipo: modelo.tipo }, guardados.respostas, parametros?.padrao, banco);
  const doModelo = new Set((modelo.campos || []).map((c) => c.campo));
  return Object.fromEntries(Object.entries(campos).filter(([campo]) => doModelo.has(campo)));
}

/**
 * Cria a obra pela estimativa: gasta os Tijolos da ação "estimativa" e grava, em uma transação só,
 * a casa, a obra, o titular, os locais, as etapas, os itens e a R00 de cada disciplina.
 * Se a gravação falhar, os Tijolos voltam para a conta.
 * @param {{conta: object, frase?: string, nome?: string, cidade?: string, uf?: string, parametros: object, detalhes?: object, arquivo?: string, fase?: 'estimativa'}} pedido arquivo: o id da planta anexada (fica na R00)
 *   fase: 'estimativa' faz a obra nascer só como estimativa (js/nucleo/fase.js); ela começa em iniciarObra. Vale também
 *   em criarObraLivre, criarObraNaCasa e criarObraLivreNaCasa. Sem o campo, a obra nasce iniciada, como sempre.
 *   parametros: { tipo, …medidas, padrao, detalhes? } como saíram da tela de confirmação. detalhes: as escolhas do
 *   "Detalhar a obra" ({ versao, respostas }), em parametros.detalhes ou à parte em pedido.detalhes; ficam guardadas na
 *   obra e entram no preço pela mesma conta da calculadora (js/nucleo/detalhes.js).
 * @returns {Promise<{ok: true, obra: object, estimativa: object, gasto: object}
 *   | {ok: false, motivo: 'sem-conta'|'sem-modelo'|'nao-lido'|'faltou'|'fora-da-faixa'|'sem-banco'|'tijolos'|string, texto: string,
 *     faltou?: string[], campos?: string[], folha?: object|null, avisado?: boolean}>}
 *   Número ilegível ou fora da faixa do modelo recusa antes de gastar Tijolos (campos: os que a pessoa precisa corrigir).
 *   avisado: a folha de trava (sem Tijolos) ou o aviso da recusa já apareceu na tela (permissoes.fazerComCusto).
 */
export async function criarObra(pedido) {
  const conta = pedido?.conta;
  if (!conta || !dados.idValido(conta.id)) return { ok: false, motivo: 'sem-conta', texto: 'Entre na sua conta para criar a obra.' };
  const modelo = await bases.modelo(pedido.parametros?.tipo);
  if (!modelo) return { ok: false, motivo: 'sem-modelo', texto: 'Escolha o tipo de obra.' };
  const entrada = parametrosDoPedido(pedido);
  const conferido = completar(entrada, modelo);
  const definicao = (campo) => modelo.campos.find((c) => c.campo === campo);
  // Número que não deu para ler ou fora da faixa do modelo não vira outro número escondido: a obra não nasce e a
  // pessoa vê o que corrigir (achado da conferência do Marco 1).
  if (conferido.naoLido.length) {
    const nomes = conferido.naoLido.map((campo) => definicao(campo)?.rotulo || campo);
    return { ok: false, motivo: 'nao-lido', texto: `Não deu para ler o número em: ${nomes.join(', ')}. Use só algarismos, como 1.200 ou 82,5.`, campos: conferido.naoLido };
  }
  if (conferido.faltou.length) {
    const nomes = conferido.faltou.map((campo) => definicao(campo)?.rotulo || campo);
    return { ok: false, motivo: 'faltou', texto: `Falta informar: ${nomes.join(', ')}.`, faltou: conferido.faltou };
  }
  if (conferido.ajustado.length) {
    const partes = conferido.ajustado.map((campo) => {
      const def = definicao(campo) || { rotulo: campo };
      const faixa = faixaDoCampo(def);
      return faixa ? `${def.rotulo}: ${faixa}` : def.rotulo;
    });
    return { ok: false, motivo: 'fora-da-faixa', texto: `${partes.join('. ')}. Confira e mande de novo.`, campos: conferido.ajustado };
  }

  const frase = limpar(pedido.frase, TAMANHO_DA_FRASE);
  const mes = await precos.mesAtual();
  const obraId = dados.novoId();
  const tabelaPrecos = { regiao: (await precos.tabelaInteira()).regiao, mes };
  const contexto = await bases.contextoDaObra({ padrao: conferido.parametros.padrao, tabelaPrecos });
  // O número da conferência vence a resposta da conversa: a obra nasce com o que a pessoa viu e confirmou.
  const { parametros: conciliados, tiradas } = await campoDaConferenciaVence(entrada, conferido.parametros, modelo);
  const estimativa = await estimarComAsEscolhas(conciliados, {
    composicoes: await bases.composicoes(),
    modelo,
    novoId: dados.novoId,
    hoje: tempo.diaLocal(),
    agora: tempo.agora(),
    obra: obraId,
    contexto,
  });
  if (!estimativa) return { ok: false, motivo: 'sem-banco', texto: SEM_O_BANCO };
  // A planta anexada no levantamento (js/telas/levantamento.js: a casa da planta pela conta da calculadora) fica
  // guardada como o arquivo da R00, como em criarObraLivre.
  if (pedido.arquivo && dados.idValido(pedido.arquivo) && estimativa.revisoes && estimativa.revisoes.length) {
    estimativa.revisoes[0] = { ...estimativa.revisoes[0], arquivo: pedido.arquivo };
  }

  const feito = await gravarObraNova({
    obraId,
    conta,
    estimativa,
    pedido,
    frase,
    tabelaPrecos,
    tipo: estimativa.tipo,
    area: estimativa.area,
    padrao: estimativa.parametros.padrao,
    historico: 'criou a obra pela estimativa do app',
  });
  return feito.ok && tiradas.length ? { ...feito, escolhasTiradas: tiradas } : feito;
}

/**
 * Prévia do custo, para a tela de conferência (antes de criar, sem gravar nada e sem gastar): monta a estimativa
 * com os parâmetros da tela, soma pela tabela de preços e compara com a referência de custo por m² do tipo e do padrão
 * (dados/referencias.json). Referência, nunca regra: o aviso não trava nada.
 * Com as escolhas do "Detalhar a obra" (detalhes), a conta é a mesma de criarObra: o aviso aparece antes de gastar,
 * não só na obra criada (achado da conferência das contas, 06/12/2026).
 * @param {Record<string, unknown>} parametros { tipo, …medidas, padrao } como estão na tela
 * @param {{versao: number, respostas: Record<string, string>}|null} [detalhes] as escolhas que vão com a obra
 * @returns {Promise<{total: number, aviso: object|null, campo: string|null}|null>} null quando ainda falta medida ou não
 *   deu para montar. campo: o campo da base do custo (área, pessoas, comprimento), para o atalho "Mudar …".
 */
export async function previaDoCusto(parametros, detalhes = null) {
  try {
    const modelo = await bases.modelo(parametros?.tipo);
    if (!modelo) return null;
    const entrada = parametrosDoPedido({ parametros, ...(detalhes ? { detalhes } : {}) });
    const conferido = completar(entrada, modelo);
    if (conferido.naoLido.length || conferido.faltou.length || conferido.ajustado.length) return null;
    const mes = await precos.mesAtual();
    const tabelaPrecos = { regiao: (await precos.tabelaInteira()).regiao, mes };
    const contexto = await bases.contextoDaObra({ padrao: conferido.parametros.padrao, tabelaPrecos });
    const { parametros: conciliados } = await campoDaConferenciaVence(entrada, conferido.parametros, modelo);
    let n = 0;
    const estimativa = await estimarComAsEscolhas(conciliados, {
      composicoes: await bases.composicoes(), modelo, novoId: () => `previa${(n += 1)}`, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: 'previa', contexto,
    });
    if (!estimativa) return null;
    const total = orcamentoComEscolhas(estimativa, contexto).total;
    const referencias = await bases.referencias().catch(() => null);
    // Com as escolhas do "Detalhar a obra" (o muro de 3 m, o portão): as medidas que a estimativa usou.
    const usados = estimativa.parametros || conferido.parametros;
    const aviso = referencias ? avisoDoCusto({ tipo: estimativa.tipo, padrao: usados.padrao, total, parametros: usados }, referencias) : null;
    // O campo que a pessoa muda para corrigir: o primeiro nome da base do tipo ("area", "pessoas", "comprimento * altura").
    const base = String(referencias?.custoPorM2?.tipos?.[estimativa.tipo]?.base || '');
    const campo = (base.match(/[A-Za-z]+/) || [null])[0];
    return { total, aviso, campo: campo && modelo.campos.some((c) => c.campo === campo) ? campo : null };
  } catch {
    return null;
  }
}

/**
 * Cria a obra pelo modo livre (tipo sem modelo pronto, seção 5.1): os serviços escolhidos, com a medida e o local
 * de cada um. Mesmo caminho de criarObra (mesma porta das ações com custo e mesma transação), com montarLivre no
 * lugar do modelo.
 * @param {{conta: object, frase?: string, nome?: string, cidade?: string, uf?: string, padrao?: string,
 *   linhas: Array<{servico: string, medida: number, local?: string}>}} pedido
 * @returns {Promise<{ok: true, obra: object, estimativa: object, gasto: object}
 *   | {ok: false, motivo: string, texto: string, folha?: object|null, avisado?: boolean}>}
 */
export async function criarObraLivre(pedido) {
  const conta = pedido?.conta;
  if (!conta || !dados.idValido(conta.id)) return { ok: false, motivo: 'sem-conta', texto: 'Entre na sua conta para criar a obra.' };
  const composicoes = await bases.composicoes();
  const servicos = composicoes?.servicos || {};
  const linhas = (pedido.linhas || [])
    .filter((l) => l && Object.hasOwn(servicos, l.servico) && typeof l.medida === 'number' && Number.isFinite(l.medida) && l.medida > 0 && l.medida <= 1e6)
    .slice(0, pedido.lazer === true ? MAXIMO_DE_SERVICOS_DO_LAZER : MAXIMO_DE_SERVICOS)
    .map((l) => ({ servico: l.servico, medida: l.medida, local: limpar(l.local, 60) }));
  if (!linhas.length) return { ok: false, motivo: 'faltou', texto: 'Escolha pelo menos um serviço e informe a medida dele.' };

  const padrao = PADROES.includes(pedido.padrao) ? pedido.padrao : 'medio';
  const frase = limpar(pedido.frase, TAMANHO_DA_FRASE);
  const mes = await precos.mesAtual();
  const obraId = dados.novoId();
  const tabelaPrecos = { regiao: (await precos.tabelaInteira()).regiao, mes };
  const contexto = await bases.contextoDaObra({ padrao, tabelaPrecos });
  const estimativa = montarLivre(linhas, {
    composicoes,
    novoId: dados.novoId,
    hoje: tempo.diaLocal(),
    agora: tempo.agora(),
    obra: obraId,
    contexto,
    parametros: { padrao },
  });
  if (!estimativa.itens.length) return { ok: false, motivo: 'faltou', texto: 'Esses serviços não geraram nenhum item. Confira as medidas.' };
  // A planta anexada no levantamento (js/telas/levantamento.js) fica guardada como o arquivo da R00, o mesmo lugar
  // do arquivo de projeto das revisões (Revisões de projeto → R00 → "Abrir ou baixar").
  if (pedido.arquivo && dados.idValido(pedido.arquivo) && estimativa.revisoes.length) {
    estimativa.revisoes[0] = { ...estimativa.revisoes[0], arquivo: pedido.arquivo };
  }
  return gravarObraNova({
    obraId,
    conta,
    estimativa,
    pedido,
    frase,
    tabelaPrecos,
    tipo: 'livre',
    area: null,
    padrao,
    historico: pedido.historico === 'levantamento' ? 'criou a obra pelo levantamento da planta' : 'criou a obra montada por serviços',
  });
}

/**
 * O passo comum de criarObra e criarObraLivre: monta a casa, a obra e o membro titular a partir da estimativa e
 * grava tudo junto com o gasto da estimativa, em UMA transação (permissoes.fazerComCusto com `junto`). Sem Tijolos
 * do app a obra não nasce e a folha de trava abre na tela.
 */
async function gravarObraNova({ obraId, conta, estimativa, pedido, frase, tabelaPrecos, tipo, area, padrao, historico }) {
  const uf = UFS.includes(pedido.uf) ? pedido.uf : '';
  // Em nome de quem saem as notas (seção 5.9): só o que veio no pedido. A tela de criar não pergunta mais; vazio, o
  // Comprei pergunta na primeira compra e Notas tem "Informar os dados da nota" (conferência da junção A1, 07/12/2026).
  const notaEm = {
    nome: limpar(pedido.notaEm?.nome, TAMANHO_DO_NOME_DA_NOTA),
    documento: limpar(pedido.notaEm?.documento, TAMANHO_DO_DOCUMENTO_DA_NOTA),
  };
  const casa = {
    id: dados.novoId(),
    endereco: '',
    cidade: limpar(pedido.cidade, 80),
    uf,
    locais: estimativa.locais.map((l) => ({ nome: l.nome, tipo: l.tipo })),
    notaEm: { ...notaEm },
  };
  const obra = {
    id: obraId,
    casa: casa.id,
    nome: limpar(pedido.nome, 80) || estimativa.nome,
    tipo,
    cidade: casa.cidade,
    uf,
    posicao: null,
    area,
    padrao,
    situacao: 'ativa',
    titular: conta.id,
    notaEm: { ...notaEm },
    inicioPrevisto: estimativa.inicioPrevisto,
    tabelaPrecos,
    diaFechamento: DIA_DE_FECHAMENTO_PADRAO,
    horaFechamento: '16:00',
    raioKm: 15,
    lojasCredenciadas: 'perguntar',
    // O que já existe (calculadora, js/nucleo/imovel-e-area.js): só referência, fora do orçamento.
    parametros: { ...estimativa.parametros, frase, ...(imovelGuardavel(pedido.imovel) ? { imovel: imovelGuardavel(pedido.imovel) } : {}) },
    exemplo: false,
    // Estimativa primeiro (js/nucleo/fase.js): só quando quem chama pede; sem o campo, a obra nasce iniciada.
    ...(pedido.fase === 'estimativa' ? { fase: 'estimativa' } : {}),
  };

  // Criar a própria obra é ato da conta, não de quem ela estava "vendo como" em outra obra:
  // sai do "ver como" para a obra nova não nascer marcada como simulada.
  sessao.sairDoVerComo();

  // A porta única das ações com custo: sem Tijolos a obra não nasce e a folha de trava abre na tela.
  // O gasto e os documentos da obra entram na MESMA transação: a página fechar (ou recarregar) no meio não deixa
  // Tijolos gastos sem a obra, nem obra sem o gasto.
  const gasto = await permissoes.fazerComCusto('estimativa', { motivo: `Estimativa: ${obra.nome}`, alvo: `obras/${obra.id}` }, null, {
    junto: [
      { colecao: 'casas', doc: casa },
      { colecao: 'obras', doc: obra },
      { colecao: 'membros', doc: sessao.membroTitular(obra, conta) },
      ...estimativa.locais.map((doc) => ({ colecao: 'locais', doc })),
      ...estimativa.etapas.map((doc) => ({ colecao: 'etapas', doc })),
      ...estimativa.itens.map((doc) => ({ colecao: 'itens', doc })),
      ...estimativa.revisoes.map((doc) => ({ colecao: 'revisoes', doc })),
    ],
    obraDoGasto: obra.id,
  });
  if (!gasto.ok) {
    return { ok: false, motivo: gasto.motivo || 'tijolos', texto: gasto.texto || 'Não deu para criar a obra agora.', folha: gasto.folha || null, avisado: gasto.avisado === true };
  }
  await sessao.registrar(obra.id, historico, `obras/${obra.id}`);
  return { ok: true, obra, estimativa, gasto };
}

// ───────────────────────── obra de demonstração ─────────────────────────

/**
 * Carrega a obra de demonstração (dados/obra-exemplo.json): a estimativa inteira, pessoas para o
 * "ver como", equipe e alguns registros. Não gasta Tijolos. Tudo sai marcado como exemplo.
 * @param {object} conta quem vai ser o titular
 * @returns {Promise<object>} o documento da obra
 */
export async function carregarObraDeExemplo(conta) {
  const [exemplo, composicoes, modelos, mes] = await Promise.all([bases.obraDeExemplo(), bases.composicoes(), bases.modelos(), precos.mesAtual()]);
  const contexto = await bases.contextoDaObra({ padrao: exemplo.parametros?.padrao, tabelaPrecos: { regiao: 'exemplo', mes } });
  const registros = registrosDoExemplo(exemplo, {
    composicoes,
    modelos,
    novoId: dados.novoId,
    idAleatorio: () => dados.idAleatorio(16),
    hoje: tempo.diaLocal(),
    agora: tempo.agora(),
    conta,
    mes,
    contexto,
  });
  const pares = [];
  for (const [colecao, docs] of Object.entries(registros)) for (const doc of docs) pares.push({ colecao, doc });
  sessao.sairDoVerComo(); // a obra de exemplo é da conta: não nasce como "simulado neste aparelho"
  await dados.gravarVarios(pares);
  return registros.obras[0];
}

// ───────────────────────── resumo ─────────────────────────

/**
 * As escolhas do "Detalhar a obra" guardadas na obra (obra.parametros.detalhes), aplicadas de novo pela regra do banco
 * (detalhes.escolhasDaObra): a faixa por serviço, os avisos e as linhas de "preço aproximado" e "sem preço de
 * referência". null para obra sem escolhas, sem modelo, ou quando o banco não deu para ler (aí a faixa é a de sempre).
 * Quem mostra é a tela, só para quem pode ver preços.
 * @param {object} obra documento da obra
 * @returns {Promise<ReturnType<typeof escolhasDaObra>>}
 */
export async function escolhasGuardadas(obra) {
  if (!detalhesGuardaveis(obra?.parametros?.detalhes)) return null;
  const tipo = obra.parametros.tipo ?? obra.tipo;
  const [modelo, banco] = await Promise.all([bases.modelo(tipo).catch(() => null), bases.detalhesOuNada()]);
  if (!modelo || !banco) return null;
  return escolhasDaObra(obra, { modelo, detalhes: banco });
}

/**
 * Números do resumo da obra: orçamento, faixa, quanto está confirmado, avanço e contagens.
 * A faixa usa as escolhas do "Detalhar a obra" guardadas na obra (`escolhas`): a mesma da calculadora e da conversa.
 * O orçamento é o mesmo da aba Orçamento (js/telas/obra/orcamento.js): orcamentoComReferencia com as mesmas
 * entradas (docs/precos-oficiais.md, "Como ligar no orçamento"); `referencia` traz os dois preços.
 * @param {object} obra documento da obra
 * @returns {Promise<{orcamento: object, referencia: object, atualizandoReferencia: Promise<object>|null, exemplo: boolean,
 *   mes: string|null, contexto: object, locais: object[], etapas: object[],
 *   listaDeItens: object[], itens: number, materiais: number, maoDeObra: number, estimados: number, revisoes: object[], avanco: number,
 *   inicioPrevisto: string|null, fimPrevisto: string|null, temEstrutural: boolean, escolhas: object|null}>}
 */
export async function resumoDaObra(obra) {
  const [locais, etapas, itens, revisoes, contexto, escolhas, refs] = await Promise.all([
    dados.listar('locais', { obra: obra.id, ordem: 'ordem' }),
    dados.listar('etapas', { obra: obra.id, ordem: 'ordem' }),
    dados.listar('itens', { obra: obra.id }),
    dados.listar('revisoes', { obra: obra.id }),
    bases.contextoDaObra(obra),
    escolhasGuardadas(obra),
    precos.referenciasDaUF(obra.uf),
  ]);
  const ativos = itens.filter((i) => i.ativo !== false);
  const referencia = orcamentoComReferencia(itens, contexto, etapas, obra.uf, {
    tabelas: refs.tabelas, dePara: refs.dePara, padrao: obra.padrao, faixas: escolhas?.faixas,
  });
  const orcamento = referencia.orcamento;
  return {
    orcamento,
    referencia,
    atualizandoReferencia: refs.atualizando,
    escolhas,
    exemplo: obraUsaExemplo(obra),
    mes: contexto.mes,
    contexto,
    locais,
    etapas,
    // A lista inteira (com os retirados): o cartão "Estimado × confirmado" do Resumo faz a conta com ela.
    listaDeItens: itens,
    itens: ativos.length,
    materiais: ativos.filter((i) => i.categoria === 'material').length,
    maoDeObra: ativos.filter((i) => i.categoria === 'mao-de-obra').length,
    estimados: ativos.filter((i) => i.origem === 'estimado').length,
    revisoes,
    avanco: avancoDaObra(etapas, orcadoPorEtapa(itens, contexto)),
    inicioPrevisto: obra.inicioPrevisto ?? null,
    fimPrevisto: fimPrevistoDaObra(etapas),
    temEstrutural: etapas.some((e) => e.estrutural === true),
  };
}

// ───────────────────────── "Detalhar a obra" numa obra já criada ─────────────────────────
// Decisão (tela "Detalhar a obra", 06/12/2026): "Aplicar no orçamento" estima a obra de novo com as escolhas, pela
// mesma conta de criar a obra (estimarComEscolhas) e pela mesma porta de custo ('estimativa'). Só troca a lista da obra
// quando nada mexeu nela depois da estimativa: sem revisão nem ajuste, sem preço informado, sem item confirmado, sem
// compra, pedido, cotação, pagamento, medição, foto ou combinado, e com as etapas sem andamento. Assim nada que alguém
// fez some calado. Obra que já andou: a tela avisa o que achou e oferece só guardar as escolhas
// (obras.detalhesGuardados), sem mexer no orçamento; o orçamento dessa obra muda por revisão, como sempre.

/** Registros que, quando a obra tem, mostram que ela já andou depois da estimativa: [coleção, um, vários]. */
const REGISTROS_QUE_MEXEM = Object.freeze([
  ['compras', 'compra registrada', 'compras registradas'],
  ['pedidos', 'pedido de material', 'pedidos de material'],
  ['cotacoes', 'cotação', 'cotações'],
  ['pagamentos', 'pagamento', 'pagamentos'],
  ['medicoes', 'medição', 'medições'],
  ['fotos', 'foto', 'fotos'],
  ['combinados', 'combinado com a equipe', 'combinados com a equipe'],
]);

/**
 * O que já mexeu na obra depois da estimativa (função pura: recebe os documentos da obra já lidos). Cada linha diz o
 * que foi achado, para o aviso da tela. Vazio: a lista da obra ainda é a da estimativa e pode ser trocada.
 * @param {{revisoes?: object[], itens?: object[], etapas?: object[], compras?: object[], pedidos?: object[],
 *   cotacoes?: object[], pagamentos?: object[], medicoes?: object[], fotos?: object[], combinados?: object[]}} lido
 * @returns {{mexido: boolean, linhas: Array<{chave: string, quantos: number, texto: string}>}}
 */
export function oQueJaMexeu(lido = {}) {
  const linhas = [];
  const por = (chave, quantos, um, varios) => {
    if (quantos > 0) linhas.push({ chave, quantos, texto: `${quantos} ${quantos === 1 ? um : varios}` });
  };
  const revisoes = (lido.revisoes || []).filter(valido).filter((r) => r.tipo !== 'estimativa');
  por('revisoes', revisoes.length, 'revisão ou ajuste do orçamento', 'revisões ou ajustes do orçamento');
  const itens = (lido.itens || []).filter(valido);
  por('precos', itens.filter((i) => typeof i.precoInformado === 'number').length, 'preço informado à mão', 'preços informados à mão');
  por('confirmados', itens.filter((i) => i.origem === 'confirmado').length, 'item confirmado pelo projeto', 'itens confirmados pelo projeto');
  por('retirados', itens.filter((i) => i.ativo === false).length, 'item retirado da lista', 'itens retirados da lista');
  const etapas = (lido.etapas || []).filter(valido).filter((e) => (Number(e.percentual) || 0) > 0 || (e.situacao && e.situacao !== 'nao-iniciada'));
  por('etapas', etapas.length, 'etapa com andamento', 'etapas com andamento');
  for (const [colecao, um, varios] of REGISTROS_QUE_MEXEM) por(colecao, (lido[colecao] || []).filter(valido).length, um, varios);
  return { mexido: linhas.length > 0, linhas };
}

/** O que a tela e aplicarEscolhasNaObra dizem quando as escolhas já são as do orçamento. */
export const JA_NO_ORCAMENTO = 'Estas escolhas já estão no orçamento.';

/**
 * O que a tela e aplicarEscolhasNaObra dizem quando as respostas são outras, mas o orçamento ficaria igual (as opções
 * que "já estão na conta"): o mesmo total, a mesma faixa e a mesma lista de material.
 */
export const NAO_MUDA_O_ORCAMENTO = 'Estas escolhas não mudam o orçamento: o total, a faixa e a lista de material ficam iguais.';

/** Uma marca curta das respostas (para a chave do gasto: a mesma aplicação não é paga duas vezes). */
function marcaDasRespostas(respostas) {
  const texto = JSON.stringify(Object.keys(respostas).sort().map((k) => [k, respostas[k]]));
  let h = 5381;
  for (let i = 0; i < texto.length; i += 1) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Lê a obra inteira que a aplicação precisa (a obra, a casa e o que pode ter mexido). */
async function lerParaAplicar(obraId) {
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return null;
  const daObra = (colecao) => dados.listar(colecao, { obra: obraId });
  const colecoes = ['locais', 'etapas', 'itens', 'revisoes', ...REGISTROS_QUE_MEXEM.map(([c]) => c)];
  const listas = await Promise.all(colecoes.map(daObra));
  const lido = Object.fromEntries(colecoes.map((c, i) => [c, listas[i]]));
  const casa = obra.casa ? await dados.ler('casas', obra.casa) : null;
  return { obra, casa, lido };
}

/** Os parâmetros da obra sem a frase e sem as escolhas (a base da conversa e da nova estimativa). */
export function parametrosSemEscolhas(obra) {
  const p = obra && obra.parametros && typeof obra.parametros === 'object' ? { ...obra.parametros } : {};
  delete p.frase;
  delete p.detalhes;
  if (!p.tipo && obra && obra.tipo) p.tipo = obra.tipo;
  if (!p.padrao && obra && obra.padrao) p.padrao = obra.padrao;
  return p;
}

/**
 * As escolhas que a conversa abre numa obra: as guardadas sem aplicar (detalhesGuardados) ou as que estão no orçamento
 * (parametros.detalhes). null sem escolha.
 */
export function escolhasDaConversa(obra) {
  return detalhesGuardaveis(obra?.detalhesGuardados) || detalhesGuardaveis(obra?.parametros?.detalhes);
}

/** A nova estimativa da obra com as escolhas (sem gravar). null sem modelo, sem banco ou com medida que não fecha. */
async function estimarDeNovo(obra, detalhes, novoId) {
  const tipo = obra.parametros?.tipo ?? obra.tipo;
  const modelo = await bases.modelo(tipo).catch(() => null);
  if (!modelo) return null;
  const conferido = completar({ ...parametrosSemEscolhas(obra), detalhes }, modelo);
  if (conferido.naoLido.length || conferido.faltou.length || conferido.ajustado.length) return null;
  const contexto = await bases.contextoDaObra(obra);
  const estimativa = await estimarComAsEscolhas(conferido.parametros, {
    composicoes: await bases.composicoes(), modelo, novoId, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: obra.id, contexto,
    inicioPrevisto: obra.inicioPrevisto ?? undefined,
  });
  return estimativa ? { estimativa, contexto } : null;
}

/**
 * Antes de aplicar: o orçamento de agora e o que fica com as escolhas (centavos), e o que já mexeu na obra. Não grava
 * nada e não gasta nada. A tela mostra os dois totais e, com a obra mexida, o aviso (e não oferece trocar a lista).
 * @param {string} obraId
 * @param {{versao: number, respostas: Record<string, string>}} detalhes
 * @returns {Promise<{ok: true, antes: {total: number, minimo: number, maximo: number},
 *   depois: {total: number, minimo: number, maximo: number}, mexido: ReturnType<typeof oQueJaMexeu>, semMudanca: boolean,
 *   mesmasEscolhas: boolean, referenciaNoTotal: boolean} | {ok: false, motivo: string, texto: string}>} antes e depois:
 *   o orçamento como o Resumo mostra (com a referência do estado da obra, onde há); semMudanca: aplicar não mudaria nada no
 *   orçamento (a tela não oferece "Aplicar": nada a cobrar), porque as respostas são as mesmas (mesmasEscolhas) ou
 *   porque o total, a faixa e a lista de material ficam iguais (mesmasEscolhas false: a tela oferece só guardar)
 */
export async function previaDaAplicacao(obraId, detalhes) {
  const guardados = detalhesGuardaveis(detalhes);
  if (!guardados) return { ok: false, motivo: 'sem-escolhas', texto: 'Responda pelo menos uma pergunta.' };
  const lidos = await lerParaAplicar(obraId);
  if (!lidos) return { ok: false, motivo: 'sem-obra', texto: 'Obra não encontrada.' };
  const { obra, lido } = lidos;
  let n = 0;
  const novo = await estimarDeNovo(obra, guardados, () => `aplicar${(n += 1)}`);
  if (!novo) return { ok: false, motivo: 'sem-banco', texto: SEM_O_BANCO };
  const conta = await antesEDepois(obra, lido, novo);
  const mesmasEscolhas = await jaEstaoNoOrcamento(obra, guardados);
  return {
    ok: true,
    antes: conta.antes,
    depois: conta.depois,
    mexido: oQueJaMexeu(lido),
    semMudanca: mesmasEscolhas || conta.igual,
    mesmasEscolhas,
    referenciaNoTotal: conta.referenciaNoTotal,
  };
}

/**
 * O orçamento de agora (a lista gravada, com a faixa das escolhas que estão no orçamento) e o da estimativa nova, e se
 * aplicar mudaria alguma coisa: `igual` quando o total, o mínimo, o máximo e a lista de material (locais, etapas e
 * itens, sem olhar os ids: detalhes.mesmaLista) ficam os mesmos.
 */
async function antesEDepois(obra, lido, novo) {
  const atuais = await escolhasGuardadas(obra);
  // As mesmas contas do Resumo e da aba Orçamento: com o estado da obra, a referência pública onde há
  // (docs/precos-oficiais.md, "Como ligar no orçamento"); "antes" é o que o Resumo mostra hoje e "depois", o que ele
  // mostra depois de aplicar.
  const agora = await orcamentoDaTela(obra, lido.itens, lido.etapas, novo.contexto, atuais?.faixas);
  const depois = await orcamentoDaTela(obra, novo.estimativa.itens, novo.estimativa.etapas, novo.contexto, novo.estimativa.escolhas?.faixas);
  const antes = { total: agora.orcamento.total, minimo: agora.orcamento.minimo, maximo: agora.orcamento.maximo };
  const comEscolhas = { total: depois.orcamento.total, minimo: depois.orcamento.minimo, maximo: depois.orcamento.maximo };
  const igual = antes.total === comEscolhas.total && antes.minimo === comEscolhas.minimo && antes.maximo === comEscolhas.maximo
    && mesmaLista({ locais: lido.locais, etapas: lido.etapas, itens: lido.itens }, novo.estimativa);
  return { antes, depois: comEscolhas, igual, referenciaNoTotal: agora.referenciaNoTotal || depois.referenciaNoTotal };
}

/**
 * O orçamento como o Resumo e a aba Orçamento mostram, de uma lista qualquer da obra (a gravada ou uma estimativa nova):
 * orcamentoComReferencia com o estado e o padrão da obra e a faixa das escolhas.
 */
async function orcamentoDaTela(obra, itens, etapas, contexto, faixas) {
  const refs = await precos.referenciasDaUF(obra.uf);
  return orcamentoComReferencia(itens, contexto, etapas, obra.uf, { tabelas: refs.tabelas, dePara: refs.dePara, padrao: obra.padrao, faixas });
}

/**
 * As escolhas já são as do orçamento da obra (as mesmas respostas de obra.parametros.detalhes; pular é o mesmo que não
 * responder)? Aí não há o que aplicar e nada é cobrado (achado da conferência das contas, 06/12/2026). Respostas
 * diferentes ainda podem dar o mesmo orçamento: quem decide aplicar olha também antesEDepois.
 */
async function jaEstaoNoOrcamento(obra, guardados) {
  const banco = await bases.detalhesOuNada();
  if (!banco) return false;
  const tipo = obra.parametros?.tipo ?? obra.tipo;
  return mesmasRespostas(banco, tipo, guardados.respostas, obra.parametros?.detalhes?.respostas || {});
}

/** Quem pode aplicar ou guardar: a pessoa de verdade (fora do "ver como"), na obra aberta, com o papel da ação. */
async function portaDasEscolhas(obraId, aplicar) {
  if (sessao.emVerComo()) return { ok: false, motivo: 'ver-como', texto: 'No "ver como" nada é gravado.' };
  const perm = await permissoes.contexto(obraId);
  if (!perm.obra || perm.obra.removido) return { ok: false, motivo: 'sem-obra', texto: 'Obra não encontrada.' };
  if (perm.obra.situacao === 'fechada') return { ok: false, motivo: 'obra-fechada', texto: 'A obra está fechada: só leitura.' };
  const pode = aplicar
    ? perm.pode('verPrecos') && perm.pode('aprovarRevisao')
    : ['verPrecos', 'ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'].some((a) => perm.pode(a));
  if (!pode) return { ok: false, motivo: 'papel', texto: aplicar ? 'Quem aplica no orçamento é o titular da obra.' : 'Esta parte não está liberada para você nesta obra.' };
  return { ok: true, perm };
}

/**
 * Aplica as escolhas no orçamento da obra: estima de novo com elas e troca a lista (locais, etapas, itens e a R00 de
 * cada disciplina), tudo na MESMA transação do gasto da estimativa (permissoes.fazerComCusto 'estimativa', a porta de
 * sempre; sem Tijolos do app nada muda). Os documentos de antes não são apagados: ficam com removido: true.
 * Só com a obra sem nada mexido (oQueJaMexeu): com algo mexido, não muda nada e devolve motivo 'mexida' com as linhas.
 * @param {string} obraId
 * @param {{versao: number, respostas: Record<string, string>}} detalhes
 * @param {{confirmar?: Function, custoAceito?: number, mostrar?: boolean}} [opcoes] como em fazerComCusto
 * @returns {Promise<{ok: true, total: number, gasto: object} | {ok: false, motivo: string, texto: string,
 *   linhas?: object[], avisado?: boolean}>}
 */
export async function aplicarEscolhasNaObra(obraId, detalhes, opcoes = {}) {
  const guardados = detalhesGuardaveis(detalhes);
  if (!guardados) return { ok: false, motivo: 'sem-escolhas', texto: 'Responda pelo menos uma pergunta.' };
  const porta = await portaDasEscolhas(obraId, true);
  if (!porta.ok) return porta;
  const lidos = await lerParaAplicar(obraId);
  if (!lidos) return { ok: false, motivo: 'sem-obra', texto: 'Obra não encontrada.' };
  const { obra, casa, lido } = lidos;
  // As mesmas escolhas que já estão no orçamento: nada muda, nada é cobrado.
  if (await jaEstaoNoOrcamento(obra, guardados)) return { ok: false, motivo: 'sem-mudanca', texto: JA_NO_ORCAMENTO };
  const novo = await estimarDeNovo(obra, guardados, dados.novoId);
  // Respostas outras, mas o mesmo orçamento (as opções que "já estão na conta"): também nada muda e nada é cobrado
  // (achado da reconferência das contas, 07/12/2026). A mesma conta da prévia (antesEDepois).
  if (novo && (await antesEDepois(obra, lido, novo)).igual) return { ok: false, motivo: 'sem-mudanca', texto: NAO_MUDA_O_ORCAMENTO };
  const mexido = oQueJaMexeu(lido);
  if (mexido.mexido) {
    return { ok: false, motivo: 'mexida', texto: 'A obra já mudou depois da estimativa. O orçamento não foi trocado.', linhas: mexido.linhas };
  }
  if (!novo) return { ok: false, motivo: 'sem-banco', texto: SEM_O_BANCO };
  const { estimativa } = novo;
  const agora = tempo.agora();
  const sai = (colecao) => (lido[colecao] || []).filter(valido).map((doc) => ({ colecao, doc: { ...doc, removido: true, removidoEm: agora } }));
  const obraNova = {
    ...obra,
    area: estimativa.area ?? obra.area ?? null,
    inicioPrevisto: estimativa.inicioPrevisto ?? obra.inicioPrevisto ?? null,
    parametros: { ...estimativa.parametros, frase: obra.parametros?.frase ?? '' },
  };
  delete obraNova.detalhesGuardados;
  const r00 = (lido.revisoes || []).filter(valido).map((r) => r.id).sort().join('.');
  const gasto = await permissoes.fazerComCusto('estimativa', {
    obra: obraId,
    motivo: `Estimativa com as escolhas: ${obra.nome}`,
    alvo: `obras/${obraId}/detalhar/${marcaDasRespostas(estimativa.escolhas?.respostas || guardados.respostas)}-${marcaDasRespostas({ r00 })}`,
  }, null, {
    ...opcoes,
    junto: [
      ...sai('itens'), ...sai('etapas'), ...sai('locais'), ...sai('revisoes'),
      ...estimativa.locais.map((doc) => ({ colecao: 'locais', doc })),
      ...estimativa.etapas.map((doc) => ({ colecao: 'etapas', doc })),
      ...estimativa.itens.map((doc) => ({ colecao: 'itens', doc })),
      ...estimativa.revisoes.map((doc) => ({ colecao: 'revisoes', doc })),
      { colecao: 'obras', doc: obraNova },
      ...(casa && !casa.removido ? [{ colecao: 'casas', doc: { ...casa, locais: estimativa.locais.map((l) => ({ nome: l.nome, tipo: l.tipo })) } }] : []),
    ],
    obraDoGasto: obraId,
  });
  if (!gasto.ok) return { ok: false, motivo: gasto.motivo || 'tijolos', texto: gasto.texto || 'Não deu para aplicar agora.', avisado: gasto.avisado === true };
  if (gasto.repetido) return { ok: false, motivo: 'repetido', texto: 'Estas escolhas já foram aplicadas.' };
  await sessao.registrar(obraId, 'aplicou as escolhas do "Detalhar a obra" no orçamento', `obras/${obraId}`);
  return { ok: true, total: (await orcamentoDaTela(obraNova, estimativa.itens, estimativa.etapas, novo.contexto, estimativa.escolhas?.faixas)).orcamento.total, gasto };
}

/**
 * Guarda as escolhas na obra sem mexer no orçamento (obras.detalhesGuardados = { versao, respostas, guardadoEm }): a
 * conversa abre com elas da próxima vez, e quem aplica vê o que foi respondido. Não gasta nada.
 * @param {string} obraId
 * @param {{versao: number, respostas: Record<string, string>}} detalhes
 * @returns {Promise<{ok: boolean, motivo?: string, texto: string}>}
 */
export async function guardarEscolhasNaObra(obraId, detalhes) {
  const guardados = detalhesGuardaveis(detalhes);
  if (!guardados) return { ok: false, motivo: 'sem-escolhas', texto: 'Responda pelo menos uma pergunta.' };
  const porta = await portaDasEscolhas(obraId, false);
  if (!porta.ok) return porta;
  await dados.alterar('obras', obraId, { detalhesGuardados: { ...guardados, guardadoEm: tempo.agora() } });
  await sessao.registrar(obraId, 'guardou as escolhas do "Detalhar a obra", sem mudar o orçamento', `obras/${obraId}`);
  return { ok: true, texto: 'Escolhas guardadas. O orçamento não mudou.' };
}

/**
 * Guarda na obra o estilo e os acabamentos do desenho 3D (obras.desenho3d = { versao, estilo, acabamentos, moveis,
 * guardadoEm }). Só desenho: o orçamento não muda (quem leva uma escolha para o orçamento é o "Detalhar a obra").
 * Quem pode guardar: quem mexe nas escolhas da obra (a mesma porta do "Guardar as escolhas"). Sem nada escolhido,
 * o campo volta a null. Sem histórico (é só a aparência do desenho, como a vista escolhida).
 * @returns {Promise<{ok: boolean, motivo?: string, texto?: string}>}
 */
export async function guardarDesenho3d(obraId, desenho) {
  const porta = await portaDasEscolhas(obraId, false);
  if (!porta.ok) return porta;
  const d = normalizarDesenho3d(desenho);
  const antes = porta.perm.obra.desenho3d || null;
  const igual = JSON.stringify(antes ? { ...antes, guardadoEm: undefined } : null) === JSON.stringify(d ? { ...d, guardadoEm: undefined } : null);
  if (igual) return { ok: true, texto: '' };
  await dados.alterar('obras', obraId, { desenho3d: d ? { ...d, guardadoEm: tempo.agora() } : null });
  return { ok: true, texto: '' };
}

// ───────────────────────── fim da obra e vida da casa (seção 5.10) ─────────────────────────
// Funções acrescentadas no Marco 3. As telas ficam em js/telas/vida/ e em js/telas/casa.js.

/** Situação fiscal da compra que ainda pede nota (compra sem a situação gravada conta como "sem nota"). */
const COMPRA_SEM_NOTA = Object.freeze(['sem-nota', 'nota-outro-nome']);
/** Pedido que ainda espera alguém: pedido feito ou em cotação (nucleo/pedidos.js). */
const PEDIDO_EM_ABERTO = Object.freeze(['pedido', 'cotando']);

const valido = (doc) => Boolean(doc) && doc.removido !== true;

/**
 * O que está pendente ao fechar a obra (seção 5.10): notas, recibos, pagamentos, pedidos e revisões.
 * A lista avisa e não impede. Função pura: recebe os documentos da obra já lidos.
 * @param {{compras?: object[], pagamentos?: object[], pedidos?: object[], revisoes?: object[]}} lido
 * @returns {{notas: object[], recibos: object[], pagamentos: object[], pedidos: object[], revisoes: object[], total: number}}
 *   notas: compras sem nota ou com nota em outro nome; recibos: pagamentos pagos sem a confirmação de recebimento;
 *   pagamentos: pagamentos ainda "a pagar"; pedidos: pedidos feitos ou em cotação; revisões: publicadas esperando
 *   aprovação e rascunhos.
 */
export function pendenciasDoFim(lido = {}) {
  const notas = (lido.compras || []).filter(valido).filter((c) => !c.situacaoFiscal || COMPRA_SEM_NOTA.includes(c.situacaoFiscal));
  const recibos = (lido.pagamentos || []).filter(valido).filter((p) => p.situacao === 'pago' && p.recebimentoConfirmado !== true);
  const pagamentos = (lido.pagamentos || []).filter(valido).filter((p) => p.situacao === 'a-pagar');
  const pedidos = (lido.pedidos || []).filter(valido).filter((p) => PEDIDO_EM_ABERTO.includes(p.situacao));
  const revisoes = (lido.revisoes || []).filter(valido).filter((r) => r.situacao === 'publicada' || r.situacao === 'rascunho');
  return { notas, recibos, pagamentos, pedidos, revisoes, total: notas.length + recibos.length + pagamentos.length + pedidos.length + revisoes.length };
}

/** Lê a obra e devolve as pendências do fim (pendenciasDoFim). */
export async function lerPendenciasDoFim(obraId) {
  const [compras, pagamentos, pedidos, revisoes] = await Promise.all([
    dados.listar('compras', { obra: obraId }),
    dados.listar('pagamentos', { obra: obraId }),
    dados.listar('pedidos', { obra: obraId }),
    dados.listar('revisoes', { obra: obraId }),
  ]);
  return pendenciasDoFim({ compras, pagamentos, pedidos, revisoes });
}

/**
 * Porta de fechar, reabrir e excluir (e de iniciar a obra): podeFazer('fecharObra') (papel, obra e arquivo) e, na
 * hora, quem age é o titular.
 * @param {string} obraId
 * @param {string|null} [soOTitular] texto próprio para quem não é o titular ("Só o titular inicia a obra."): com ele,
 *   a recusa pelo papel sai com este texto; sem ele, tudo como sempre
 * @returns {Promise<{ok: boolean, texto: string, motivo?: string, quem?: object}>}
 */
async function portaDoTitular(obraId, soOTitular = null) {
  const padrao = soOTitular || 'Só o titular fecha, reabre e exclui a obra.';
  const d = await permissoes.podeFazer('fecharObra', { obra: obraId });
  if (!d.ok) return { ok: false, motivo: d.motivo, texto: (soOTitular && d.motivo === 'papel' ? soOTitular : d.texto) || padrao };
  const quem = await sessao.atuante(obraId);
  if (!quem || quem.titular !== true) return { ok: false, motivo: 'papel', texto: padrao };
  return { ok: true, texto: '', quem };
}

/**
 * Inicia a obra que nasceu como estimativa (a segunda etapa do "estimativa primeiro", js/nucleo/fase.js). Só o titular.
 * Não gasta Tijolos do app. Em UMA transação, e só se a obra ainda for estimativa na hora de gravar (duas abas não
 * iniciam duas vezes):
 * - a obra fica com fase 'obra', iniciadaEm (o instante de agora) e inicioPrevisto (o dia escolhido);
 * - as etapas ganham as datas contadas desse dia (cronograma.datasDasEtapas); só as que mudam de data são gravadas.
 * O orçamento, a lista, a planta e o resto da estimativa continuam como estão. Fica no histórico: "iniciou a obra".
 * @param {string} obraId
 * @param {{inicio?: string}} [opcoes] inicio: o dia em que a obra começa ('AAAA-MM-DD'); sem ele, ou com um dia que
 *   não vale, hoje
 * @returns {Promise<{ok: true, texto: '', obra: object, inicio: string}
 *   | {ok: false, motivo?: 'papel'|'nao-achou'|'fechada'|'ja-iniciada'|string, texto: string}>}
 *   'ja-iniciada': a obra não é (ou não é mais) estimativa; nada muda.
 */
export async function iniciarObra(obraId, opcoes = {}) {
  const porta = await portaDoTitular(obraId, 'Só o titular inicia a obra.');
  if (!porta.ok) return porta;
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return { ok: false, motivo: 'nao-achou', texto: 'Obra não encontrada.' };
  // A estimativa que foi para o arquivo é só leitura: reaberta, volta a ser estimativa e pode ser iniciada.
  if (obra.situacao === 'fechada') return { ok: false, motivo: 'fechada', texto: 'Esta obra está fechada. Reabra a obra antes de iniciar.' };
  const JA_INICIADA = { ok: false, motivo: 'ja-iniciada', texto: 'Esta obra já foi iniciada.' };
  if (!emEstimativa(obra)) return JA_INICIADA;
  const hoje = tempo.diaLocal();
  const inicio = ehDia(opcoes?.inicio) ? opcoes.inicio : hoje;
  // O dia fora dos limites (um ano digitado errado) não inicia a obra: a tela mostra o texto e a pessoa corrige.
  const conferido = conferirInicio(inicio, hoje);
  if (!conferido.ok) return { ok: false, motivo: 'data', texto: conferido.texto };
  const agora = tempo.agora();
  const etapas = await dados.listar('etapas', { obra: obraId });
  const porIdDeAntes = new Map(etapas.map((e) => [e.id, e]));
  const comDataNova = datasDasEtapas(etapas, inicio).filter((e) => {
    const antes = porIdDeAntes.get(e.id);
    return antes.inicioPrevisto !== e.inicioPrevisto || antes.fimPrevisto !== e.fimPrevisto;
  });
  // `mudar`: cada documento sai do que está no banco na hora (não do que foi lido antes), só com os campos daqui.
  const feito = await dados.gravarSeConferir(
    { colecao: 'obras', onde: (o) => o.id === obraId },
    (lidas) => lidas.length === 1 && emEstimativa(lidas[0]),
    [
      { colecao: 'obras', doc: { id: obraId }, mudar: (atual) => ({ ...atual, fase: 'obra', iniciadaEm: agora, inicioPrevisto: inicio }) },
      ...comDataNova.map((e) => ({
        colecao: 'etapas',
        doc: { id: e.id },
        mudar: (atual) => (atual.removido ? null : { ...atual, inicioPrevisto: e.inicioPrevisto, fimPrevisto: e.fimPrevisto }),
      })),
    ],
  );
  if (!feito.gravou) return JA_INICIADA;
  await sessao.registrar(obraId, 'iniciou a obra', `obras/${obraId}`);
  return { ok: true, texto: '', obra: feito.docs[0], inicio };
}

/**
 * Muda o dia de início da obra que nasceu estimativa e já foi iniciada (só o titular; obra aberta). Para quem escolheu
 * o dia errado em "Iniciar a obra": as datas previstas das etapas são refeitas a partir do dia novo (as mesmas contas
 * de iniciarObra). O andamento, as fotos e os gastos não mudam. Não gasta Tijolos do app.
 * @param {string} obraId
 * @param {string} inicio 'AAAA-MM-DD'
 * @returns {Promise<{ok: true, texto: '', obra: object, inicio: string}|{ok: false, motivo?: string, texto: string}>}
 */
export async function mudarInicioDaObra(obraId, inicio) {
  const porta = await portaDoTitular(obraId, 'Só o titular muda a data de início.');
  if (!porta.ok) return porta;
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return { ok: false, motivo: 'nao-achou', texto: 'Obra não encontrada.' };
  if (obra.situacao === 'fechada') return { ok: false, motivo: 'fechada', texto: 'Esta obra está fechada.' };
  if (!obra.iniciadaEm) return { ok: false, motivo: 'nao-iniciada', texto: 'Esta obra ainda não foi iniciada.' };
  const conferido = conferirInicio(inicio, tempo.diaLocal());
  if (!conferido.ok) return { ok: false, motivo: 'data', texto: conferido.texto };
  const etapas = await dados.listar('etapas', { obra: obraId });
  const porIdDeAntes = new Map(etapas.map((e) => [e.id, e]));
  const comDataNova = datasDasEtapas(etapas, inicio).filter((e) => {
    const antes = porIdDeAntes.get(e.id);
    return antes.inicioPrevisto !== e.inicioPrevisto || antes.fimPrevisto !== e.fimPrevisto;
  });
  const feito = await dados.gravarSeConferir(
    { colecao: 'obras', onde: (o) => o.id === obraId },
    (lidas) => lidas.length === 1 && Boolean(lidas[0].iniciadaEm) && lidas[0].situacao !== 'fechada',
    [
      { colecao: 'obras', doc: { id: obraId }, mudar: (atual) => ({ ...atual, inicioPrevisto: inicio }) },
      ...comDataNova.map((e) => ({
        colecao: 'etapas',
        doc: { id: e.id },
        mudar: (atual) => (atual.removido ? null : { ...atual, inicioPrevisto: e.inicioPrevisto, fimPrevisto: e.fimPrevisto }),
      })),
    ],
  );
  if (!feito.gravou) return { ok: false, motivo: 'mudou', texto: 'A obra mudou. Abra de novo e tente outra vez.' };
  await sessao.registrar(obraId, 'mudou a data de início', `obras/${obraId}`);
  return { ok: true, texto: '', obra: feito.docs[0], inicio };
}

/**
 * Fecha a obra (só o titular). A obra vai para o arquivo, só para leitura (permissoes: ACOES_NO_ARQUIVO).
 * As pendências não impedem: quem chama mostra a lista e pede confirmação antes.
 * Grava situacao 'fechada', fechadaEm e fechadaPor, e o histórico "fechou a obra".
 * @returns {Promise<{ok: boolean, texto: string, obra?: object, pendencias?: object}>}
 */
export async function fecharObra(obraId) {
  const porta = await portaDoTitular(obraId);
  if (!porta.ok) return porta;
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return { ok: false, texto: 'Obra não encontrada.' };
  if (obra.situacao === 'fechada') return { ok: false, texto: 'A obra já está fechada.' };
  const pendencias = await lerPendenciasDoFim(obraId);
  const novo = await dados.alterar('obras', obraId, { situacao: 'fechada', fechadaEm: tempo.agora(), fechadaPor: porta.quem.nome || '' });
  await sessao.registrar(obraId, pendencias.total ? `fechou a obra com ${pendencias.total} pendência${pendencias.total === 1 ? '' : 's'}` : 'fechou a obra', `obras/${obraId}`);
  return { ok: true, texto: '', obra: novo, pendencias };
}

/**
 * Reabre a obra fechada (só o titular). A reabertura fica no histórico (quem e quando): "reabriu a obra".
 * @returns {Promise<{ok: boolean, texto: string, obra?: object}>}
 */
export async function reabrirObra(obraId) {
  const porta = await portaDoTitular(obraId);
  if (!porta.ok) return porta;
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return { ok: false, texto: 'Obra não encontrada.' };
  if (obra.situacao !== 'fechada') return { ok: false, texto: 'A obra já está aberta.' };
  const novo = await dados.alterar('obras', obraId, { situacao: 'ativa', reabertaEm: tempo.agora(), reabertaPor: porta.quem.nome || '' });
  await sessao.registrar(obraId, 'reabriu a obra', `obras/${obraId}`);
  return { ok: true, texto: '', obra: novo };
}

/** Fechou e reabriu: as linhas do histórico da obra, da mais nova para a mais antiga. */
export async function historicoDoFim(obraId) {
  const linhas = await dados.listar('historico', { obra: obraId, ordem: '-quando' });
  return linhas.filter((h) => h.alvo === `obras/${obraId}` && /^(fechou|reabriu) a obra/.test(h.acao || ''));
}

/**
 * A obra pode ser excluída? Só sem compra e sem pagamento (seção 5.10). Vale (adiantamento) conta como pagamento.
 * @returns {Promise<{ok: boolean, texto: string, compras: number, pagamentos: number}>}
 */
export async function podeExcluirObra(obraId) {
  const [compras, pagamentos, vales] = await Promise.all([
    dados.contar('compras', { obra: obraId }),
    dados.contar('pagamentos', { obra: obraId }),
    dados.contar('vales', { obra: obraId }),
  ]);
  const pagos = pagamentos + vales;
  if (compras || pagos) {
    // Cada coisa com o seu nome: "1 compra, 2 pagamentos e 1 vale" (o vale não é contado como pagamento).
    const contagem = (n, um, varios) => (n ? `${n} ${n === 1 ? um : varios}` : '');
    const partes = [contagem(compras, 'compra', 'compras'), contagem(pagamentos, 'pagamento', 'pagamentos'), contagem(vales, 'vale', 'vales')].filter(Boolean);
    const lista = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}` : partes[0];
    return { ok: false, texto: `A obra tem ${lista}. Obra com compra, pagamento ou vale não pode ser excluída: feche a obra para guardar no arquivo.`, compras, pagamentos: pagos };
  }
  return { ok: true, texto: '', compras: 0, pagamentos: 0 };
}

/**
 * Exclui a obra sem compra nem pagamento (só o titular, com confirmação na tela). Pela regra de remoção (seção 7.1)
 * nada é apagado: em UMA transação, a obra fica com removido: true e sem os dados de nota; as pessoas da obra
 * (membros, equipe, combinados e presenças) ficam removidas e com os campos pessoais vazios; a casa fica removida
 * (sem endereço e sem dados de nota) quando não sobra nenhuma outra obra nela. Fotos, pedidos, itens, locais,
 * etapas, revisões, documentos, mensagens e histórico continuam guardados como estão, ligados à obra removida:
 * nenhuma tela abre obra removida, e eles saem no backup.
 * @returns {Promise<{ok: boolean, texto: string}>}
 */
export async function excluirObra(obraId) {
  const porta = await portaDoTitular(obraId);
  if (!porta.ok) return porta;
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return { ok: false, texto: 'Obra não encontrada.' };
  const pode = await podeExcluirObra(obraId);
  if (!pode.ok) return pode;
  // O histórico é gravado antes: depois de removida, a obra não tem mais "quem está agindo".
  await sessao.registrar(obraId, 'excluiu a obra', `obras/${obraId}`);
  const agora = tempo.agora();
  const tirar = (doc, campos = []) => {
    const novo = { ...doc, removido: true, removidoEm: agora };
    for (const campo of campos) {
      if (!Object.hasOwn(novo, campo)) continue;
      const v = novo[campo];
      novo[campo] = typeof v === 'string' ? '' : (Array.isArray(v) ? [] : null);
    }
    return novo;
  };
  const [membros, equipe, combinados, presencas, pontos, outras, casa] = await Promise.all([
    dados.listar('membros', { obra: obraId }),
    dados.listar('equipe', { obra: obraId }),
    dados.listar('combinados', { obra: obraId }),
    dados.listar('presencas', { obra: obraId }),
    dados.listar('pontos', { obra: obraId }),
    obra.casa ? dados.listar('obras', { onde: (o) => o.casa === obra.casa && o.id !== obraId }) : [],
    obra.casa ? dados.ler('casas', obra.casa) : null,
  ]);
  const pares = [
    { colecao: 'obras', doc: tirar(obra, ['notaEm', 'localDoPonto']) },
    ...membros.map((doc) => ({ colecao: 'membros', doc: tirar(doc, dados.CAMPOS_PESSOAIS.membros) })),
    ...equipe.map((doc) => ({ colecao: 'equipe', doc: tirar(doc, dados.CAMPOS_PESSOAIS.equipe) })),
    ...combinados.map((doc) => ({ colecao: 'combinados', doc: tirar(doc) })),
    ...presencas.map((doc) => ({ colecao: 'presencas', doc: tirar(doc) })),
    ...pontos.map((doc) => ({ colecao: 'pontos', doc: tirar(doc) })),
  ];
  if (casa && !casa.removido && !outras.length) pares.push({ colecao: 'casas', doc: tirar(casa, ['endereco', 'notaEm']) });
  await dados.gravarVarios(pares);
  return { ok: true, texto: '' };
}

// ───────────────────────── nova obra na mesma casa ─────────────────────────

const temNota = (n) => Boolean(n && typeof n === 'object' && ((n.nome || '').trim() || (n.documento || '').trim()));

/** Ordem das obras da casa para achar a "anterior": a criada por último; empate (pacote), a fechada ou mudada por último. */
function maisRecentePrimeiro(a, b) {
  const chave = (o) => [String(o.criadoEm || ''), String(o.fechadaEm || ''), String(o.atualizadoEm || '')];
  const [x, y] = [chave(a), chave(b)];
  for (let i = 0; i < x.length; i += 1) if (x[i] !== y[i]) return x[i] < y[i] ? 1 : -1;
  return 0;
}

/**
 * A casa em que a conta pode abrir obra nova: a conta precisa ser titular de alguma obra dela.
 * @param {string} casaId
 * @param {object} conta
 * @param {string|null} [origemId] a obra de onde a pessoa partiu (o link do arquivo leva o id dela). Vale só se for
 *   da casa e da conta; sem ela, a anterior é a obra criada por último (empate: a fechada ou mudada por último).
 * @returns {Promise<{ok: true, casa: object, obras: object[], anterior: object|null, locais: {nome: string, tipo: string}[],
 *   notaEm: {nome: string, documento: string}} | {ok: false, texto: string}>}
 *   obras: as obras da casa de que a conta é titular (da mais nova para a mais antiga); anterior: a de origem ou a mais
 *   nova delas; locais e notaEm: o que a obra nova vai herdar (o mesmo que a tela mostra).
 */
export async function casaParaNovaObra(casaId, conta, origemId = null) {
  if (!conta || !dados.idValido(conta.id)) return { ok: false, texto: 'Entre na sua conta para criar a obra.' };
  const casa = await dados.ler('casas', casaId);
  if (!casa || casa.removido) return { ok: false, texto: 'Casa não encontrada.' };
  const obras = (await dados.listar('obras', { onde: (o) => o.casa === casaId && o.titular === conta.id })).sort(maisRecentePrimeiro);
  if (!obras.length) return { ok: false, texto: 'Só quem é titular de uma obra desta casa abre obra nova nela.' };
  const anterior = (origemId && obras.find((o) => o.id === origemId)) || obras[0];
  return { ok: true, casa, obras, anterior, locais: await locaisDaCasa(casa, anterior), notaEm: notaDaCasa(casa, anterior, conta, obras) };
}

/**
 * Os locais que a obra nova herda: os da casa; se a casa não tem nenhum (a casa do pacote nasce sem), os da obra
 * anterior, sem repetir nome.
 */
async function locaisDaCasa(casa, anterior) {
  const daCasa = Array.isArray(casa.locais) ? casa.locais.filter((l) => l && l.nome) : [];
  if (daCasa.length || !anterior) return daCasa.map((l) => ({ nome: String(l.nome), tipo: l.tipo || 'parte' }));
  const vistos = new Set();
  const daObra = [];
  for (const l of await dados.listar('locais', { obra: anterior.id, ordem: 'ordem' })) {
    const chave = nomeDeLocal(l.nome);
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    daObra.push({ nome: String(l.nome).slice(0, 60), tipo: l.tipo || 'parte' });
  }
  return daObra;
}

/**
 * Os dados de nota que a obra nova herda: os da casa; sem eles, os da obra anterior; sem eles, os da obra da casa
 * mudada por último que tem nota; sem nenhum, o nome da conta.
 */
function notaDaCasa(casa, anterior, conta, obras = []) {
  const copia = (n) => ({ nome: String(n.nome || ''), documento: String(n.documento || '') });
  if (temNota(casa.notaEm)) return copia(casa.notaEm);
  if (anterior && temNota(anterior.notaEm)) return copia(anterior.notaEm);
  const comNota = obras.filter((o) => temNota(o.notaEm))
    .sort((a, b) => String(b.atualizadoEm || b.criadoEm || '').localeCompare(String(a.atualizadoEm || a.criadoEm || '')));
  if (comNota.length) return copia(comNota[0].notaEm);
  return { nome: conta.nome || '', documento: '' };
}

const nomeDeLocal = (texto) => String(texto || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * O passo comum de criarObraNaCasa e criarObraLivreNaCasa: o mesmo de criarObra (mesma porta de custo, mesma
 * transação), com a casa que já existe no lugar de uma casa nova. A obra nova nasce com a cidade, a UF e os dados de
 * nota da casa e com os locais da casa (os que a estimativa não trouxe entram também); a casa ganha os locais novos
 * da estimativa. obraAnterior guarda a obra de onde a pessoa partiu (atalho para a memória da casa).
 */
async function gravarObraNaCasa({ obraId, conta, alvo, estimativa, pedido, frase, tabelaPrecos, tipo, area, padrao, historico }) {
  const { casa, anterior } = alvo;
  const notaEm = alvo.notaEm || notaDaCasa(casa, anterior, conta, alvo.obras);
  const daCasa = alvo.locais || (Array.isArray(casa.locais) ? casa.locais.filter((l) => l && l.nome) : []);
  const jaNaEstimativa = new Set(estimativa.locais.map((l) => nomeDeLocal(l.nome)));
  let ordem = estimativa.locais.reduce((m, l) => Math.max(m, Number(l.ordem) || 0), 0);
  const locaisDaCasa = daCasa
    .filter((l) => !jaNaEstimativa.has(nomeDeLocal(l.nome)))
    .map((l) => {
      ordem += 1;
      return { id: dados.novoId(), obra: obraId, nome: String(l.nome).slice(0, 60), tipo: l.tipo || 'parte', ordem };
    });
  const naCasa = new Set(daCasa.map((l) => nomeDeLocal(l.nome)));
  const casaNova = {
    ...casa,
    locais: [...daCasa.map((l) => ({ nome: l.nome, tipo: l.tipo })), ...estimativa.locais.filter((l) => !naCasa.has(nomeDeLocal(l.nome))).map((l) => ({ nome: l.nome, tipo: l.tipo }))],
  };
  const obra = {
    id: obraId,
    casa: casa.id,
    nome: limpar(pedido.nome, 80) || estimativa.nome,
    tipo,
    cidade: casa.cidade || '',
    uf: UFS.includes(casa.uf) || (anterior && anterior.uf === casa.uf) ? String(casa.uf || '') : '',
    posicao: anterior && anterior.posicao ? anterior.posicao : null,
    area,
    padrao,
    situacao: 'ativa',
    titular: conta.id,
    notaEm,
    inicioPrevisto: estimativa.inicioPrevisto,
    tabelaPrecos,
    diaFechamento: anterior && Number.isInteger(anterior.diaFechamento) ? anterior.diaFechamento : DIA_DE_FECHAMENTO_PADRAO,
    horaFechamento: anterior && typeof anterior.horaFechamento === 'string' ? anterior.horaFechamento : '16:00',
    raioKm: 15,
    lojasCredenciadas: 'perguntar',
    parametros: { ...estimativa.parametros, frase },
    exemplo: false,
    obraAnterior: anterior ? anterior.id : null,
    ...(pedido.fase === 'estimativa' ? { fase: 'estimativa' } : {}),
  };

  sessao.sairDoVerComo();
  const gasto = await permissoes.fazerComCusto('estimativa', { motivo: `Estimativa: ${obra.nome}`, alvo: `obras/${obra.id}` }, null, {
    junto: [
      { colecao: 'casas', doc: casaNova },
      { colecao: 'obras', doc: obra },
      { colecao: 'membros', doc: sessao.membroTitular(obra, conta) },
      ...estimativa.locais.map((doc) => ({ colecao: 'locais', doc })),
      ...locaisDaCasa.map((doc) => ({ colecao: 'locais', doc })),
      ...estimativa.etapas.map((doc) => ({ colecao: 'etapas', doc })),
      ...estimativa.itens.map((doc) => ({ colecao: 'itens', doc })),
      ...estimativa.revisoes.map((doc) => ({ colecao: 'revisoes', doc })),
    ],
    obraDoGasto: obra.id,
  });
  if (!gasto.ok) {
    return { ok: false, motivo: gasto.motivo || 'tijolos', texto: gasto.texto || 'Não deu para criar a obra agora.', folha: gasto.folha || null, avisado: gasto.avisado === true };
  }
  await sessao.registrar(obra.id, historico, `obras/${obra.id}`);
  return { ok: true, obra, estimativa, gasto, casa: casaNova };
}

/**
 * Cria obra nova (obra, reforma ou adaptação) na casa que já existe, pela frase: as mesmas conferências e a mesma
 * porta de custo de criarObra (Tijolos do app da ação "estimativa"; sem saldo a obra não nasce e a folha de trava abre).
 * @param {{conta: object, casa: string, frase?: string, nome?: string, parametros: object}} pedido
 *   cidade e UF vêm da casa; o que vier no pedido é ignorado.
 * @returns {Promise<{ok: true, obra: object, estimativa: object, gasto: object, casa: object}
 *   | {ok: false, motivo?: string, texto: string, campos?: string[], faltou?: string[], folha?: object|null, avisado?: boolean}>}
 */
export async function criarObraNaCasa(pedido) {
  const conta = pedido?.conta;
  const alvo = await casaParaNovaObra(pedido?.casa, conta, pedido?.origem || null);
  if (!alvo.ok) return { ok: false, motivo: 'casa', texto: alvo.texto };
  const modelo = await bases.modelo(pedido.parametros?.tipo);
  if (!modelo) return { ok: false, motivo: 'sem-modelo', texto: 'Escolha o tipo de obra.' };
  const entrada = parametrosDoPedido(pedido);
  const conferido = completar(entrada, modelo);
  const definicao = (campo) => modelo.campos.find((c) => c.campo === campo);
  if (conferido.naoLido.length) {
    const nomes = conferido.naoLido.map((campo) => definicao(campo)?.rotulo || campo);
    return { ok: false, motivo: 'nao-lido', texto: `Não deu para ler o número em: ${nomes.join(', ')}. Use só algarismos, como 1.200 ou 82,5.`, campos: conferido.naoLido };
  }
  if (conferido.faltou.length) {
    const nomes = conferido.faltou.map((campo) => definicao(campo)?.rotulo || campo);
    return { ok: false, motivo: 'faltou', texto: `Falta informar: ${nomes.join(', ')}.`, faltou: conferido.faltou };
  }
  if (conferido.ajustado.length) {
    const partes = conferido.ajustado.map((campo) => {
      const def = definicao(campo) || { rotulo: campo };
      const faixa = faixaDoCampo(def);
      return faixa ? `${def.rotulo}: ${faixa}` : def.rotulo;
    });
    return { ok: false, motivo: 'fora-da-faixa', texto: `${partes.join('. ')}. Confira e mande de novo.`, campos: conferido.ajustado };
  }
  const frase = limpar(pedido.frase, TAMANHO_DA_FRASE);
  const mes = await precos.mesAtual();
  const obraId = dados.novoId();
  const tabelaPrecos = { regiao: (await precos.tabelaInteira()).regiao, mes };
  const contexto = await bases.contextoDaObra({ padrao: conferido.parametros.padrao, tabelaPrecos });
  const { parametros: conciliados, tiradas } = await campoDaConferenciaVence(entrada, conferido.parametros, modelo);
  const estimativa = await estimarComAsEscolhas(conciliados, {
    composicoes: await bases.composicoes(), modelo, novoId: dados.novoId, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: obraId, contexto,
  });
  if (!estimativa) return { ok: false, motivo: 'sem-banco', texto: SEM_O_BANCO };
  const feito = await gravarObraNaCasa({
    obraId, conta, alvo, estimativa, pedido, frase, tabelaPrecos, tipo: estimativa.tipo, area: estimativa.area, padrao: estimativa.parametros.padrao,
    historico: 'criou a obra na mesma casa, pela estimativa do app',
  });
  return feito.ok && tiradas.length ? { ...feito, escolhasTiradas: tiradas } : feito;
}

/**
 * Cria obra nova na casa que já existe, pelo modo livre (serviços e medidas): o mesmo caminho de criarObraLivre.
 * @param {{conta: object, casa: string, frase?: string, nome?: string, padrao?: string, lazer?: boolean,
 *   linhas: Array<{servico: string, medida: number, local?: string}>}} pedido
 *   lazer: true para a área de lazer da calculadora (até MAXIMO_DE_SERVICOS_DO_LAZER linhas, uma por serviço de cada item).
 */
export async function criarObraLivreNaCasa(pedido) {
  const conta = pedido?.conta;
  const alvo = await casaParaNovaObra(pedido?.casa, conta, pedido?.origem || null);
  if (!alvo.ok) return { ok: false, motivo: 'casa', texto: alvo.texto };
  const composicoes = await bases.composicoes();
  const servicos = composicoes?.servicos || {};
  const linhas = (pedido.linhas || [])
    .filter((l) => l && Object.hasOwn(servicos, l.servico) && typeof l.medida === 'number' && Number.isFinite(l.medida) && l.medida > 0 && l.medida <= 1e6)
    .slice(0, pedido.lazer === true ? MAXIMO_DE_SERVICOS_DO_LAZER : MAXIMO_DE_SERVICOS)
    .map((l) => ({ servico: l.servico, medida: l.medida, local: limpar(l.local, 60) }));
  if (!linhas.length) return { ok: false, motivo: 'faltou', texto: 'Escolha pelo menos um serviço e informe a medida dele.' };
  const padrao = PADROES.includes(pedido.padrao) ? pedido.padrao : 'medio';
  const frase = limpar(pedido.frase, TAMANHO_DA_FRASE);
  const mes = await precos.mesAtual();
  const obraId = dados.novoId();
  const tabelaPrecos = { regiao: (await precos.tabelaInteira()).regiao, mes };
  const contexto = await bases.contextoDaObra({ padrao, tabelaPrecos });
  const estimativa = montarLivre(linhas, {
    composicoes, novoId: dados.novoId, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: obraId, contexto, parametros: { padrao },
  });
  if (!estimativa.itens.length) return { ok: false, motivo: 'faltou', texto: 'Esses serviços não geraram nenhum item. Confira as medidas.' };
  return gravarObraNaCasa({
    obraId, conta, alvo, estimativa, pedido, frase, tabelaPrecos, tipo: 'livre', area: null, padrao,
    historico: 'criou a obra na mesma casa, montada por serviços',
  });
}
