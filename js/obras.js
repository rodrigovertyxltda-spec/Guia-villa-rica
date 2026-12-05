// Obras: ler a frase, criar a obra pela estimativa, carregar a obra de demonstração e montar o resumo.
// Junta as regras (js/nucleo) com a camada de dados, os Tijolos e as bases de dados/.
// As telas chamam estas funções; nenhuma conta de obra fica escrita na tela.

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import * as permissoes from './permissoes.js';
import * as bases from './bases.js';
import * as precos from './servicos/precos.js';
import * as tempo from './tempo.js';
import { interpretar, completar, estimar, montarLivre, camposDoModelo, registrosDoExemplo } from './nucleo/estimador.js';
import { orcamentoDaObra, orcadoPorEtapa, obraUsaExemplo } from './nucleo/orcamento.js';
import { avancoDaObra, fimPrevistoDaObra } from './nucleo/cronograma.js';
import { DIA_DE_FECHAMENTO_PADRAO } from './nucleo/datas.js';
import { UFS, PADROES } from './nucleo/modelo.js';
import { formatarQuantidade } from './nucleo/dinheiro.js';

const CHAVE_DO_RASCUNHO = 'rascunho-da-obra';
const TAMANHO_DA_FRASE = 300;

/** Serviços de uma obra montada à mão (modo livre), no máximo. */
export const MAXIMO_DE_SERVICOS = 40;

// ───────────────────────── rascunho (a frase que a pessoa digitou) ─────────────────────────

/**
 * Guarda a frase (e, se a pessoa trocou, o tipo) até a obra ser criada. Fica só neste aparelho,
 * ligada à conta que escreveu: quem entrar depois com outra conta não vê a frase.
 */
export function guardarRascunho(rascunho) {
  const frase = String(rascunho?.frase ?? '').trim().slice(0, TAMANHO_DA_FRASE);
  if (!frase) {
    dados.local.apagar(CHAVE_DO_RASCUNHO);
    return null;
  }
  const guardado = { frase, tipo: typeof rascunho.tipo === 'string' && rascunho.tipo ? rascunho.tipo : null, conta: sessao.contaAtivaId() };
  dados.local.gravar(CHAVE_DO_RASCUNHO, guardado);
  return { frase: guardado.frase, tipo: guardado.tipo };
}

/** @returns {{frase: string, tipo: string|null}|null} */
export function rascunho() {
  const guardado = dados.local.ler(CHAVE_DO_RASCUNHO);
  if (!guardado || typeof guardado.frase !== 'string' || !guardado.frase.trim()) return null;
  if ((guardado.conta ?? null) !== sessao.contaAtivaId()) return null;
  return { frase: guardado.frase.slice(0, TAMANHO_DA_FRASE), tipo: typeof guardado.tipo === 'string' ? guardado.tipo : null };
}

export function esquecerRascunho() {
  dados.local.apagar(CHAVE_DO_RASCUNHO);
}

// ───────────────────────── leitura da frase ─────────────────────────

/**
 * Lê a frase pelas regras e devolve o que a tela de confirmação precisa.
 * @param {string} frase
 * @param {string|null} [tipoEscolhido] quando a pessoa trocou o tipo na tela de confirmação
 * @returns {Promise<{lido: object, tipo: string|null, modelo: object|null, modelos: object[], campos: object[],
 *   parametros: object, presumido: string[], faltou: string[], ajustado: string[]}>}
 *   ajustado: campos que a frase disse fora da faixa do modelo (a tela mostra a faixa no lugar de "Lido da sua frase.").
 */
export async function lerFrase(frase, tipoEscolhido = null) {
  const [modelos, composicoes] = await Promise.all([bases.modelos(), bases.composicoes()]);
  const lido = interpretar(frase, modelos, composicoes);
  const tipo = modelos.some((m) => m.tipo === tipoEscolhido) ? tipoEscolhido : lido.tipo;
  const modelo = modelos.find((m) => m.tipo === tipo) ?? null;
  if (!modelo) return { lido, tipo: null, modelo: null, modelos, campos: [], parametros: {}, presumido: [], faltou: ['tipo'], ajustado: [] };
  // Com o tipo trocado à mão, valem só as medidas que a frase disse; o resto é o valor inicial do modelo novo.
  const completo = completar({ ...lido.entendido, tipo }, modelo);
  return {
    lido, tipo, modelo, modelos, campos: camposDoModelo(modelo),
    parametros: completo.parametros, presumido: completo.presumido, faltou: completo.faltou, ajustado: completo.ajustado,
  };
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
  const notaEm = { nome: conta.nome || '', documento: '' };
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
