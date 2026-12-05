// Pacote de conteúdo (conteudo/pacote.json): a carga das obras prontas na primeira entrada da conta.
// - O arquivo existe sempre, ao lado do app. No repositório ele é vazio; a publicação troca pelo pacote gerado.
// - Fica fora da lista do service worker: é buscado pela rede, sem cache.
// - Na primeira entrada com rede, as obras do pacote viram obras de verdade, em nome da conta que entrou:
//   sem selo de exemplo e sem gastar Tijolos. Tudo é gravado em UMA transação, junto com o registro de
//   controle (coleção "controle", id "pacote-<conta>"), que guarda o resumo (hash) do pacote carregado.
// - Entrar de novo não repete a carga: quem manda é o registro de controle.
// - Pacote vazio: nada acontece. Sem rede: tenta de novo quando a rede volta e na próxima abertura.
// - Atualização: ao abrir com rede, se o pacote publicado não é mais o que foi carregado (o resumo mudou),
//   o app oferece "Atualizar o conteúdo da obra". Atualizar só acrescenta o que é novo: nada do que já
//   existe muda ou some. Depois, o registro de controle guarda o resumo novo.
// As regras (conferência do arquivo e montagem dos registros) estão em js/nucleo/conteudo.js.

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import * as tempo from './tempo.js';
import { validarPacote, pacoteVazio, registrosDoPacote, resumoDoPacote } from './nucleo/conteudo.js';

/** Coleção do registro de controle da carga. É só deste aparelho: não entra na sincronização. */
export const COLECAO_DO_CONTROLE = 'controle';
/** Quanto a primeira tela espera pela carga, no máximo. Passou disso, a carga segue por trás. */
export const ESPERA_DA_ENTRADA_MS = 8000;
/** Quanto esperar, depois que o navegador avisa que a rede voltou, antes de pedir o pacote de novo. */
export const ESPERA_DEPOIS_DA_REDE_MS = 2000;

// Coleções gravadas pela carga, na ordem em que entram na transação.
const COLECOES_DA_CARGA = Object.freeze(['casas', 'obras', 'membros', 'locais', 'etapas', 'itens', 'revisoes', 'projetos', 'guias', 'fatos']);
// Marca local: da última vez que esta conta olhou, o pacote publicado estava vazio. Com ela a abertura não espera a rede.
const CHAVE_DO_VAZIO = 'pacote-vazio';
// Situações que não mudam nesta abertura do app. As outras ('sem-rede', 'erro') valem nova tentativa.
const DEFINITIVAS = new Set(['carregado', 'ja-carregado', 'vazio', 'invalido']);

/** Id do registro de controle da carga para uma conta. */
export function idDoControle(contaId) {
  return `pacote-${contaId}`;
}

/**
 * Registro de controle da carga do pacote para uma conta, ou null se o pacote ainda não foi carregado.
 * @returns {Promise<null|{id: string, conta: string, versao: number, nome: string, casa: string, resumo: string, carregadoEm: string}>}
 */
export async function controleDoPacote(contaId = sessao.contaAtivaId()) {
  if (!dados.idValido(contaId)) return null;
  const controle = await dados.ler(COLECAO_DO_CONTROLE, idDoControle(contaId));
  return controle && !controle.removido ? controle : null;
}

/**
 * Busca o pacote publicado ao lado do app e confere. Usa cache: 'no-cache': o navegador sempre pergunta ao
 * servidor, mas com a cópia que já tem (ETag / Last-Modified); sem mudança a resposta é 304, sem baixar o
 * arquivo inteiro de novo. O service worker deixa esse pedido passar direto (não guarda pacote.json).
 * @returns {Promise<{ok: true, pacote: object, vazio: boolean, resumo: string}
 *   | {ok: false, motivo: 'sem-rede'|'invalido', erros: string[]}>}
 *   'sem-rede': não deu para buscar agora. 'invalido': o arquivo veio, mas não é um pacote que o app entende.
 */
export async function pacotePublicado() {
  let resposta;
  try {
    resposta = await fetch(new URL('../conteudo/pacote.json', import.meta.url), { cache: 'no-cache' });
  } catch {
    return { ok: false, motivo: 'sem-rede', erros: [] };
  }
  if (!resposta.ok) return { ok: false, motivo: 'sem-rede', erros: [`resposta ${resposta.status}`] };
  let pacote;
  try {
    pacote = await resposta.json();
  } catch {
    return { ok: false, motivo: 'invalido', erros: ['o arquivo não é um JSON'] };
  }
  const conferencia = validarPacote(pacote);
  if (!conferencia.ok) return { ok: false, motivo: 'invalido', erros: conferencia.erros };
  return { ok: true, pacote, vazio: pacoteVazio(pacote), resumo: resumoDoPacote(pacote) };
}

// ───────────────────────── carga na entrada ─────────────────────────

const ultimas = new Map(); // conta → resultado da última tentativa nesta abertura do app
const esperas = new Map(); // conta → { terminou, promessa }: a espera da primeira tela (veja esperaDaEntrada)
let emCurso = null; // { conta, promessa }
let ouvindoARede = false;

/** Gera ids sem repetição dentro da mesma carga (são milhares de documentos no mesmo instante). */
function geradorDeIds() {
  const usados = new Set();
  return () => {
    let id = dados.novoId();
    while (usados.has(id)) id = dados.novoId();
    usados.add(id);
    return id;
  };
}

/** O navegador tem certeza de que está sem rede (quando ele diz que tem rede, pode não ter: aí o pedido é feito). */
function semRedeAgora() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

async function tentar(contaId) {
  const conta = await dados.ler('contas', contaId);
  if (!conta || conta.removido) return { situacao: 'sem-conta' };
  const controle = await controleDoPacote(contaId);
  if (controle) {
    conferirNovidade(contaId, controle); // por trás: a tela não espera
    return { situacao: 'ja-carregado' };
  }
  // Sem rede a carga não acontece (ela é feita com o arquivo publicado). Nem pede: o pedido só deixaria
  // um erro no console. Quando a rede volta, o ouvinte de "online" tenta de novo.
  if (semRedeAgora()) return { situacao: 'sem-rede', erros: [] };

  const lido = await pacotePublicado();
  if (!lido.ok) {
    if (lido.motivo === 'invalido') {
      console.error(`O pacote de conteúdo publicado tem problema e não foi carregado: ${lido.erros.slice(0, 3).join(' | ')}`);
    }
    return { situacao: lido.motivo, erros: lido.erros };
  }
  if (lido.vazio) {
    dados.local.gravar(CHAVE_DO_VAZIO, contaId);
    return { situacao: 'vazio' };
  }

  const registros = registrosDoPacote(lido.pacote, {
    conta: contaId,
    contaNome: conta.nome || '',
    novoId: geradorDeIds(),
    agora: tempo.agora(),
  });
  const pares = [];
  for (const colecao of COLECOES_DA_CARGA) for (const doc of registros[colecao] || []) pares.push({ colecao, doc });
  const gravado = await dados.gravarUmaVez({ colecao: COLECAO_DO_CONTROLE, doc: registros.controle }, pares);
  dados.local.apagar(CHAVE_DO_VAZIO);
  if (!gravado.gravou) return { situacao: 'ja-carregado' };
  return { situacao: 'carregado', obras: registros.obras.length, registros: gravado.quantos, resumo: registros.controle.resumo };
}

function ouvirARede() {
  if (ouvindoARede || typeof window === 'undefined') return;
  ouvindoARede = true;
  // Sem rede na primeira entrada: quando ela volta, tenta de novo (e de novo na próxima abertura).
  // O aviso de "voltou a rede" costuma chegar um pouco antes de a rede funcionar de verdade: espera um instante.
  let relogio = null;
  window.addEventListener('online', () => {
    clearTimeout(relogio);
    relogio = setTimeout(() => {
      const conta = sessao.contaAtivaId();
      const ultima = conta ? ultimas.get(conta) : null;
      if (ultima && !DEFINITIVAS.has(ultima.situacao)) carregarNaEntrada();
      else if (ultima && ultima.situacao === 'ja-carregado' && !conferidas.has(conta)) {
        controleDoPacote(conta).then((controle) => { if (controle) conferirNovidade(conta, controle); });
      }
    }, ESPERA_DEPOIS_DA_REDE_MS);
  });
}

/**
 * Carrega o pacote de conteúdo para a conta que entrou, se ainda não foi carregado.
 * Pode ser chamada quantas vezes for: uma tentativa por vez, e o que já foi resolvido nesta abertura não se repete.
 * Nunca falha: o problema vem na situação.
 * @returns {Promise<{situacao: 'carregado'|'ja-carregado'|'vazio'|'sem-rede'|'invalido'|'erro'|'sem-conta',
 *   obras?: number, registros?: number, resumo?: string, erros?: string[]}>}
 */
export function carregarNaEntrada() {
  const conta = sessao.contaAtivaId();
  if (!conta) return Promise.resolve({ situacao: 'sem-conta' });
  if (emCurso && emCurso.conta === conta) return emCurso.promessa;
  const ultima = ultimas.get(conta);
  if (ultima && DEFINITIVAS.has(ultima.situacao)) return Promise.resolve(ultima);
  ouvirARede();
  const promessa = tentar(conta)
    .catch((erro) => {
      console.error('Não foi possível carregar o pacote de conteúdo:', erro);
      return { situacao: 'erro' };
    })
    .then((resultado) => {
      if (resultado.situacao !== 'sem-conta') ultimas.set(conta, resultado);
      if (emCurso && emCurso.promessa === promessa) emCurso = null;
      // A carga acabou (com obras ou sem): quem mostra "Carregando o conteúdo da obra…" redesenha.
      avisarOuvintes();
      return resultado;
    });
  emCurso = { conta, promessa };
  return promessa;
}

/**
 * Para a partida do app: começa a carga e diz se a primeira tela deve esperar por ela.
 * Espera só quando a conta ainda não tem o pacote e não se sabe que ele está vazio (a primeira entrada).
 * @returns {null|Promise<void>} null quando não há o que esperar; senão, uma promessa que resolve quando
 *   a carga termina ou quando passa o tempo máximo (a carga segue por trás e a tela se atualiza sozinha).
 */
export function esperaDaEntrada() {
  const conta = sessao.contaAtivaId();
  if (!conta) return null;
  // Já houve tentativa nesta abertura: a tela não espera de novo, e trocar de tela não repete o pedido.
  // Nova tentativa só quando a rede volta (ouvinte de "online") ou na próxima abertura do app.
  if (ultimas.has(conta)) return null;
  const carga = carregarNaEntrada();
  if (dados.local.ler(CHAVE_DO_VAZIO) === conta) return null; // da última vez estava vazio: confere por trás
  // Uma espera só por conta: quem chega enquanto ela corre espera junto; depois que ela termina (a carga
  // acabou ou o tempo máximo passou), ninguém mais espera, mesmo que a carga ainda esteja em curso.
  let espera = esperas.get(conta);
  if (!espera) {
    espera = { terminou: false, promessa: null };
    espera.promessa = new Promise((resolver) => {
      const fim = () => {
        espera.terminou = true;
        resolver();
      };
      const relogio = setTimeout(fim, ESPERA_DA_ENTRADA_MS);
      carga.then(() => {
        clearTimeout(relogio);
        fim();
      });
    });
    esperas.set(conta, espera);
  }
  return espera.terminou ? null : espera.promessa;
}

/**
 * Situação do pacote para a conta ativa nesta abertura.
 * @returns {{carregando: boolean, situacao: string|null, atualizacao: null|{resumo: string}}}
 *   situacao: null antes da primeira tentativa. atualizacao: preenchido quando o pacote publicado mudou
 *   depois da carga (a tela inicial oferece "Atualizar o conteúdo da obra").
 */
export function estado() {
  const conta = sessao.contaAtivaId();
  const ultima = conta ? ultimas.get(conta) : null;
  return {
    carregando: Boolean(emCurso && emCurso.conta === conta),
    situacao: ultima ? ultima.situacao : null,
    atualizacao: novidade && novidade.conta === conta ? { resumo: novidade.resumo } : null,
  };
}

// ───────────────────────── atualização do pacote ─────────────────────────

let novidade = null; // { conta, resumo }: o pacote publicado mudou depois da carga desta conta
const conferidas = new Set(); // contas que já conferiram o pacote publicado nesta abertura
const ouvintes = new Set();

/**
 * Avisa quando a oferta de atualização aparece ou some, e quando a carga da entrada termina (estado().carregando
 * passa a false). Devolve a função que desliga o aviso.
 * @param {() => void} fn
 * @returns {() => void}
 */
export function aoMudar(fn) {
  ouvintes.add(fn);
  return () => { ouvintes.delete(fn); };
}

function avisarOuvintes() {
  for (const fn of [...ouvintes]) {
    try {
      fn();
    } catch (erro) {
      console.error('Erro ao avisar sobre o pacote de conteúdo:', erro);
    }
  }
}

function marcarNovidade(valor) {
  const antes = novidade ? `${novidade.conta}/${novidade.resumo}` : '';
  const depois = valor ? `${valor.conta}/${valor.resumo}` : '';
  novidade = valor;
  if (antes !== depois) avisarOuvintes();
}

// Com a carga já feita: olha, pela rede, se o pacote publicado ainda é o mesmo. Sem rede, fica para depois.
async function conferirNovidade(contaId, controle) {
  if (semRedeAgora()) return; // a conferência é só com rede; quando ela voltar, o ouvinte de "online" chama de novo
  try {
    const lido = await pacotePublicado();
    if (!lido.ok) return;
    conferidas.add(contaId);
    if (sessao.contaAtivaId() !== contaId) return;
    marcarNovidade(!lido.vazio && lido.resumo !== controle.resumo ? { conta: contaId, resumo: lido.resumo } : null);
  } catch (erro) {
    console.error('Não foi possível conferir o pacote de conteúdo:', erro);
  }
}

function nomeSimples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * O que um pacote novo acrescenta ao que a conta já tem. Só acrescenta: nada do que existe muda ou some.
 * Chave de cada tipo: obra = codigo; item = obra + codigo; projeto = obra + codigo; guia = obra + titulo;
 * fato = texto. Local e etapa que faltarem para um item novo são criados (o local é achado pelo nome;
 * a etapa, pelo nome dentro do local). Obra que a pessoa apagou não volta, nem recebe nada.
 * Função pura: não lê nem grava nada.
 * @param {ReturnType<typeof registrosDoPacote>} registros os registros do pacote novo, com ids novos
 * @param {{obras?: object[], locais?: object[], etapas?: object[], itens?: object[], revisoes?: object[],
 *   projetos?: object[], guias?: object[], fatos?: object[]}} existentes o que a conta já tem (com os removidos)
 * @param {string|null} casaId casa do pacote que já existe: as obras novas entram nela
 * @returns {{casas: object[], obras: object[], membros: object[], locais: object[], etapas: object[], itens: object[],
 *   revisoes: object[], projetos: object[], guias: object[], fatos: object[]}}
 */
export function novidadesDoPacote(registros, existentes, casaId) {
  const tem = (nome) => (Array.isArray(existentes && existentes[nome]) ? existentes[nome] : []);
  const saida = { casas: [], obras: [], membros: [], locais: [], etapas: [], itens: [], revisoes: [], projetos: [], guias: [], fatos: [] };

  // Obras: a chave é o código. A obra que já existe fica como está; a nova entra inteira.
  const obraDoCodigo = new Map();
  for (const obra of tem('obras')) if (obra.pacote === true && !obraDoCodigo.has(obra.codigo)) obraDoCodigo.set(obra.codigo, obra);
  const destino = new Map(); // id da obra no pacote novo → id da obra que já existe
  const novas = new Set(); // ids das obras que entram agora
  const apagadas = new Set(); // ids (no pacote novo) das obras que a pessoa apagou
  for (const obra of registros.obras) {
    const ja = obraDoCodigo.get(obra.codigo);
    if (!ja) {
      novas.add(obra.id);
      saida.obras.push(casaId ? { ...obra, casa: casaId } : obra);
    } else if (ja.removido === true) apagadas.add(obra.id);
    else destino.set(obra.id, ja.id);
  }
  // Sem a casa do pacote (não deveria acontecer), a casa nova entra junto com as obras novas.
  if (!casaId && saida.obras.length) saida.casas.push(...registros.casas);

  for (const nome of ['membros', 'locais', 'etapas', 'itens', 'revisoes', 'projetos', 'guias']) {
    saida[nome].push(...registros[nome].filter((doc) => novas.has(doc.obra)));
  }

  // Obras que já existem: só o que tem chave nova.
  const localDoNome = new Map(); // "obra|nome" → id do local
  for (const local of tem('locais')) {
    const chave = `${local.obra}|${nomeSimples(local.nome)}`;
    if (local.removido !== true && !localDoNome.has(chave)) localDoNome.set(chave, local.id);
  }
  const etapaDoNome = new Map(); // "local|nome" → id da etapa
  for (const etapa of tem('etapas')) {
    const chave = `${etapa.local}|${nomeSimples(etapa.nome)}`;
    if (etapa.removido !== true && !etapaDoNome.has(chave)) etapaDoNome.set(chave, etapa.id);
  }
  const itens = new Set(tem('itens').map((item) => `${item.obra}|${item.codigo}`));
  const projetos = new Set(tem('projetos').map((projeto) => `${projeto.obra}|${projeto.codigo}`));
  const guias = new Set(tem('guias').map((guia) => `${guia.obra}|${guia.titulo}`));
  const revisoes = new Set(tem('revisoes').map((revisao) => `${revisao.obra}|${revisao.disciplina}`));
  const localNovo = new Map(registros.locais.map((local) => [local.id, local]));
  const etapaNova = new Map(registros.etapas.map((etapa) => [etapa.id, etapa]));
  const revisaoNova = new Map(registros.revisoes.map((revisao) => [`${revisao.obra}|${revisao.disciplina}`, revisao]));

  for (const item of registros.itens) {
    const obra = destino.get(item.obra);
    if (!obra || itens.has(`${obra}|${item.codigo}`)) continue;
    itens.add(`${obra}|${item.codigo}`);
    // O local do item: o que já existe com o mesmo nome, ou um novo.
    const doLocal = localNovo.get(item.local);
    const chaveDoLocal = `${obra}|${nomeSimples(doLocal ? doLocal.nome : '')}`;
    let local = localDoNome.get(chaveDoLocal);
    if (!local && doLocal) {
      local = doLocal.id;
      localDoNome.set(chaveDoLocal, local);
      saida.locais.push({ ...doLocal, obra });
    }
    // A etapa do item: a que já existe com o mesmo nome dentro do local, ou uma nova.
    const daEtapa = etapaNova.get(item.etapa);
    const chaveDaEtapa = `${local}|${nomeSimples(daEtapa ? daEtapa.nome : '')}`;
    let etapa = etapaDoNome.get(chaveDaEtapa);
    if (!etapa && daEtapa) {
      etapa = daEtapa.id;
      etapaDoNome.set(chaveDaEtapa, etapa);
      saida.etapas.push({ ...daEtapa, obra, local });
      // Frente de serviço que a obra ainda não tinha: entra a R00 dela.
      const daRevisao = revisaoNova.get(`${item.obra}|${daEtapa.disciplina}`);
      if (daRevisao && !revisoes.has(`${obra}|${daEtapa.disciplina}`)) {
        revisoes.add(`${obra}|${daEtapa.disciplina}`);
        saida.revisoes.push({ ...daRevisao, obra });
      }
    }
    saida.itens.push({ ...item, obra, local: local || null, etapa: etapa || null });
  }
  for (const projeto of registros.projetos) {
    const obra = destino.get(projeto.obra);
    if (!obra || projetos.has(`${obra}|${projeto.codigo}`)) continue;
    projetos.add(`${obra}|${projeto.codigo}`);
    saida.projetos.push({ ...projeto, obra });
  }
  for (const guia of registros.guias) {
    const obra = destino.get(guia.obra);
    if (!obra || guias.has(`${obra}|${guia.titulo}`)) continue;
    guias.add(`${obra}|${guia.titulo}`);
    saida.guias.push({ ...guia, obra });
  }

  // Fatos: a chave é o texto. As obras citadas passam a apontar para as obras que já existem.
  const fatos = new Set(tem('fatos').map((fato) => fato.texto));
  for (const fato of registros.fatos) {
    if (fatos.has(fato.texto)) continue;
    fatos.add(fato.texto);
    const citadas = (fato.obras || []).filter((id) => !apagadas.has(id)).map((id) => destino.get(id) || id);
    // Fato só de obra apagada não entra (lista vazia quer dizer "todas as obras", o que não é o caso).
    if ((fato.obras || []).length && !citadas.length) continue;
    saida.fatos.push({ ...fato, obras: [...new Set(citadas)] });
  }
  return saida;
}

/**
 * Aplica a atualização do pacote para a conta ativa: busca o pacote publicado e grava só o que é novo,
 * junto com o resumo novo no registro de controle, em UMA transação. Não gasta Tijolos.
 * @returns {Promise<{situacao: 'atualizado'|'sem-pacote'|'sem-rede'|'invalido'|'erro', novos?: number,
 *   porColecao?: Record<string, number>}>}
 */
export async function atualizarConteudo() {
  const contaId = sessao.contaAtivaId();
  try {
    const controle = await controleDoPacote(contaId);
    if (!controle) return { situacao: 'sem-pacote' };
    if (semRedeAgora()) return { situacao: 'sem-rede' };
    const lido = await pacotePublicado();
    if (!lido.ok) {
      if (lido.motivo === 'invalido') console.error(`O pacote de conteúdo publicado tem problema e não foi usado: ${lido.erros.slice(0, 3).join(' | ')}`);
      return { situacao: lido.motivo };
    }
    if (lido.vazio || lido.resumo === controle.resumo) {
      marcarNovidade(null);
      return { situacao: 'atualizado', novos: 0, porColecao: {} };
    }
    const conta = await dados.ler('contas', contaId);
    const agora = tempo.agora();
    const registros = registrosDoPacote(lido.pacote, { conta: contaId, contaNome: (conta && conta.nome) || '', novoId: geradorDeIds(), agora });
    const obras = await dados.listar('obras', { removidos: true, onde: (o) => o.pacote === true && o.titular === contaId });
    const obrasDoPacote = new Set(obras.map((o) => o.id));
    const dasObras = (doc) => obrasDoPacote.has(doc.obra);
    const existentes = { obras };
    for (const nome of ['locais', 'etapas', 'itens', 'revisoes', 'projetos', 'guias']) {
      existentes[nome] = await dados.listar(nome, { removidos: true, onde: dasObras });
    }
    existentes.fatos = await dados.listar('fatos', { removidos: true });
    const casa = controle.casa ? await dados.ler('casas', controle.casa) : null;
    const novos = novidadesDoPacote(registros, existentes, casa ? casa.id : null);

    const pares = [];
    const porColecao = {};
    for (const colecao of COLECOES_DA_CARGA) {
      for (const doc of novos[colecao] || []) pares.push({ colecao, doc });
      if ((novos[colecao] || []).length) porColecao[colecao] = novos[colecao].length;
    }
    const marca = {
      ...controle,
      versao: registros.controle.versao,
      nome: registros.controle.nome,
      resumo: lido.resumo,
      casa: casa ? casa.id : registros.controle.casa,
      atualizadoPeloPacoteEm: agora,
    };
    const gravado = await dados.gravarComMarca({ colecao: COLECAO_DO_CONTROLE, doc: marca }, pares,
      (atual) => Boolean(atual) && atual.removido !== true && atual.resumo === controle.resumo);
    marcarNovidade(null);
    return { situacao: 'atualizado', novos: gravado.gravou ? gravado.quantos : 0, porColecao: gravado.gravou ? porColecao : {} };
  } catch (erro) {
    console.error('Não foi possível atualizar o conteúdo da obra:', erro);
    return { situacao: 'erro' };
  }
}

// Importar backup ou apagar os dados troca tudo: o que foi resolvido antes deixa de valer.
dados.aoMudar((aviso) => {
  if (!aviso.colecoes.has('tudo')) return;
  ultimas.clear();
  esperas.clear();
  conferidas.clear();
  marcarNovidade(null);
});
