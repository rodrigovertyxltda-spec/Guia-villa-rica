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
  interpretar, completar, estimar, montarLivre, camposDoModelo, registrosDoExemplo, avisosDasMedidas, TIPOS_COM_MODELO,
} from './nucleo/estimador.js';
import { orcamentoDaObra, orcadoPorEtapa, obraUsaExemplo } from './nucleo/orcamento.js';
import { avancoDaObra, fimPrevistoDaObra } from './nucleo/cronograma.js';
import { DIA_DE_FECHAMENTO_PADRAO } from './nucleo/datas.js';
import { UFS, PADROES } from './nucleo/modelo.js';
import { formatarQuantidade, lerQuantidade } from './nucleo/dinheiro.js';
import { avisoDoCusto } from './nucleo/referencias.js';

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
  return { itens, linhas, faixa: { minimo, maximo }, padrao: PADROES.includes(lazer.padrao) ? lazer.padrao : 'medio', criar: lazer.criar !== false };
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
  if (entendido) {
    guardado.entendido = entendido;
    guardado.origem = rascunho.origem === 'calculadora' ? 'calculadora' : 'ia';
  }
  const lazer = lazerGuardavel(rascunho.lazer);
  if (lazer) guardado.lazer = lazer;
  dados.local.gravar(CHAVE_DO_RASCUNHO, guardado);
  return lerGuardado(guardado);
}

function lerGuardado(guardado) {
  const lido = { frase: guardado.frase.slice(0, TAMANHO_DA_FRASE), tipo: typeof guardado.tipo === 'string' ? guardado.tipo : null };
  const respostas = respostasValidas(guardado.respostas);
  if (Object.keys(respostas).length) lido.respostas = respostas;
  const entendido = ORIGENS_DO_ENTENDIDO.includes(guardado.origem) ? entendidoGuardavel(guardado.entendido) : null;
  if (entendido) {
    lido.entendido = entendido;
    lido.origem = guardado.origem;
  }
  const lazer = lazerGuardavel(guardado.lazer);
  if (lazer) lido.lazer = lazer;
  return lido;
}

/** De onde pode vir o "entendido" guardado no rascunho. */
const ORIGENS_DO_ENTENDIDO = Object.freeze(['ia', 'calculadora']);

/** @returns {{frase: string, tipo: string|null, respostas?: object, entendido?: object, origem?: 'ia'|'calculadora'}|null} */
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
 *     tipo: 'casa-terrea' | 'sobrado' | 'galpao' | 'muro' | 'cerca' | 'curral' | 'cobertura' | 'reforma-banheiro',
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

/**
 * Cria a obra pela estimativa: gasta os Tijolos da ação "estimativa" e grava, em uma transação só,
 * a casa, a obra, o titular, os locais, as etapas, os itens e a R00 de cada disciplina.
 * Se a gravação falhar, os Tijolos voltam para a conta.
 * @param {{conta: object, frase?: string, nome?: string, cidade?: string, uf?: string, parametros: object}} pedido
 *   parametros: { tipo, …medidas, padrao } como saíram da tela de confirmação.
 * @returns {Promise<{ok: true, obra: object, estimativa: object, gasto: object}
 *   | {ok: false, motivo: 'sem-conta'|'sem-modelo'|'nao-lido'|'faltou'|'fora-da-faixa'|'tijolos'|string, texto: string,
 *     faltou?: string[], campos?: string[], folha?: object|null, avisado?: boolean}>}
 *   Número ilegível ou fora da faixa do modelo recusa antes de gastar Tijolos (campos: os que a pessoa precisa corrigir).
 *   avisado: a folha de trava (sem Tijolos) ou o aviso da recusa já apareceu na tela (permissoes.fazerComCusto).
 */
export async function criarObra(pedido) {
  const conta = pedido?.conta;
  if (!conta || !dados.idValido(conta.id)) return { ok: false, motivo: 'sem-conta', texto: 'Entre na sua conta para criar a obra.' };
  const modelo = await bases.modelo(pedido.parametros?.tipo);
  if (!modelo) return { ok: false, motivo: 'sem-modelo', texto: 'Escolha o tipo de obra.' };
  const conferido = completar(pedido.parametros, modelo);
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
  const estimativa = estimar(conferido.parametros, {
    composicoes: await bases.composicoes(),
    modelo,
    novoId: dados.novoId,
    hoje: tempo.diaLocal(),
    agora: tempo.agora(),
    obra: obraId,
    contexto,
  });

  return gravarObraNova({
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
}

/**
 * Prévia do custo, para a tela de conferência (antes de criar, sem gravar nada e sem gastar): monta a estimativa
 * com os parâmetros da tela, soma pela tabela de preços e compara com a referência de custo por m² do tipo e do padrão
 * (dados/referencias.json). Referência, nunca regra: o aviso não trava nada.
 * @param {Record<string, unknown>} parametros { tipo, …medidas, padrao } como estão na tela
 * @returns {Promise<{total: number, aviso: object|null, campo: string|null}|null>} null quando ainda falta medida ou não
 *   deu para montar. campo: o campo da base do custo (área, pessoas, comprimento), para o atalho "Mudar …".
 */
export async function previaDoCusto(parametros) {
  try {
    const modelo = await bases.modelo(parametros?.tipo);
    if (!modelo) return null;
    const conferido = completar(parametros, modelo);
    if (conferido.naoLido.length || conferido.faltou.length || conferido.ajustado.length) return null;
    const mes = await precos.mesAtual();
    const tabelaPrecos = { regiao: (await precos.tabelaInteira()).regiao, mes };
    const contexto = await bases.contextoDaObra({ padrao: conferido.parametros.padrao, tabelaPrecos });
    let n = 0;
    const estimativa = estimar(conferido.parametros, {
      composicoes: await bases.composicoes(), modelo, novoId: () => `previa${(n += 1)}`, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: 'previa', contexto,
    });
    const total = orcamentoDaObra(estimativa.itens, contexto).total;
    const referencias = await bases.referencias().catch(() => null);
    const aviso = referencias ? avisoDoCusto({ tipo: estimativa.tipo, padrao: conferido.parametros.padrao, total, parametros: conferido.parametros }, referencias) : null;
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
    .slice(0, MAXIMO_DE_SERVICOS)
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
    historico: 'criou a obra montada por serviços',
  });
}

/**
 * O passo comum de criarObra e criarObraLivre: monta a casa, a obra e o membro titular a partir da estimativa e
 * grava tudo junto com o gasto da estimativa, em UMA transação (permissoes.fazerComCusto com `junto`). Sem Tijolos
 * do app a obra não nasce e a folha de trava abre na tela.
 */
async function gravarObraNova({ obraId, conta, estimativa, pedido, frase, tabelaPrecos, tipo, area, padrao, historico }) {
  const uf = UFS.includes(pedido.uf) ? pedido.uf : '';
  // Em nome de quem saem as notas (seção 5.9): o que a pessoa informou na confirmação; sem nome, o da conta.
  const notaEm = {
    nome: limpar(pedido.notaEm?.nome, TAMANHO_DO_NOME_DA_NOTA) || conta.nome || '',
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
    parametros: { ...estimativa.parametros, frase },
    exemplo: false,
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
 * Números do resumo da obra: orçamento, faixa, quanto está confirmado, avanço e contagens.
 * @param {object} obra documento da obra
 * @returns {Promise<{orcamento: object, exemplo: boolean, mes: string|null, contexto: object, locais: object[], etapas: object[],
 *   listaDeItens: object[], itens: number, materiais: number, maoDeObra: number, estimados: number, revisoes: object[], avanco: number,
 *   inicioPrevisto: string|null, fimPrevisto: string|null, temEstrutural: boolean}>}
 */
export async function resumoDaObra(obra) {
  const [locais, etapas, itens, revisoes, contexto] = await Promise.all([
    dados.listar('locais', { obra: obra.id, ordem: 'ordem' }),
    dados.listar('etapas', { obra: obra.id, ordem: 'ordem' }),
    dados.listar('itens', { obra: obra.id }),
    dados.listar('revisoes', { obra: obra.id }),
    bases.contextoDaObra(obra),
  ]);
  const ativos = itens.filter((i) => i.ativo !== false);
  const orcamento = orcamentoDaObra(itens, contexto);
  return {
    orcamento,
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
 * Porta de fechar, reabrir e excluir: podeFazer('fecharObra') (papel, obra e arquivo) e, na hora, quem age é o titular.
 * @returns {Promise<{ok: boolean, texto: string, motivo?: string, quem?: object}>}
 */
async function portaDoTitular(obraId) {
  const d = await permissoes.podeFazer('fecharObra', { obra: obraId });
  if (!d.ok) return { ok: false, motivo: d.motivo, texto: d.texto || 'Só o titular fecha, reabre e exclui a obra.' };
  const quem = await sessao.atuante(obraId);
  if (!quem || quem.titular !== true) return { ok: false, motivo: 'papel', texto: 'Só o titular fecha, reabre e exclui a obra.' };
  return { ok: true, texto: '', quem };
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
  const [membros, equipe, combinados, presencas, outras, casa] = await Promise.all([
    dados.listar('membros', { obra: obraId }),
    dados.listar('equipe', { obra: obraId }),
    dados.listar('combinados', { obra: obraId }),
    dados.listar('presencas', { obra: obraId }),
    obra.casa ? dados.listar('obras', { onde: (o) => o.casa === obra.casa && o.id !== obraId }) : [],
    obra.casa ? dados.ler('casas', obra.casa) : null,
  ]);
  const pares = [
    { colecao: 'obras', doc: tirar(obra, ['notaEm']) },
    ...membros.map((doc) => ({ colecao: 'membros', doc: tirar(doc, dados.CAMPOS_PESSOAIS.membros) })),
    ...equipe.map((doc) => ({ colecao: 'equipe', doc: tirar(doc, dados.CAMPOS_PESSOAIS.equipe) })),
    ...combinados.map((doc) => ({ colecao: 'combinados', doc: tirar(doc) })),
    ...presencas.map((doc) => ({ colecao: 'presencas', doc: tirar(doc) })),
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
  const conferido = completar(pedido.parametros, modelo);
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
  const estimativa = estimar(conferido.parametros, {
    composicoes: await bases.composicoes(), modelo, novoId: dados.novoId, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: obraId, contexto,
  });
  return gravarObraNaCasa({
    obraId, conta, alvo, estimativa, pedido, frase, tabelaPrecos, tipo: estimativa.tipo, area: estimativa.area, padrao: estimativa.parametros.padrao,
    historico: 'criou a obra na mesma casa, pela estimativa do app',
  });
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
