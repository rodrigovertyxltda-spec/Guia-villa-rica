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
import { validarPacote, pacoteVazio, registrosDoPacote, resumoDoPacote, novidadesDoPacote, completarVazios } from './nucleo/conteudo.js';

// A regra da atualização é pura e mora no núcleo; continua exportada daqui para quem já importava deste módulo.
export { novidadesDoPacote };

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

/**
 * Lê o pacote publicado e calcula o que é novo para a conta, sem gravar nada. É a leitura comum da prévia
 * (previaDaAtualizacao) e da atualização (atualizarConteudo): as duas veem as mesmas novidades.
 * @returns {Promise<{situacao: 'novidades'|'em-dia'|'sem-pacote'|'sem-rede'|'invalido', controle?: object,
 *   lido?: object, registros?: object, novos?: object, casa?: object|null, obras?: object[], agora?: string}>}
 */
async function novidadesAgora(contaId) {
  const controle = await controleDoPacote(contaId);
  if (!controle) return { situacao: 'sem-pacote' };
  if (semRedeAgora()) return { situacao: 'sem-rede' };
  const lido = await pacotePublicado();
  if (!lido.ok) {
    if (lido.motivo === 'invalido') console.error(`O pacote de conteúdo publicado tem problema e não foi usado: ${lido.erros.slice(0, 3).join(' | ')}`);
    return { situacao: lido.motivo };
  }
  if (lido.vazio || lido.resumo === controle.resumo) return { situacao: 'em-dia', controle, lido };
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
  const casa = controle.casa && dados.idValido(controle.casa) ? await dados.ler('casas', controle.casa) : null;
  const novos = novidadesDoPacote(registros, existentes, casa ? casa.id : null);
  return { situacao: 'novidades', controle, lido, registros, novos, casa, obras, agora };
}

/**
 * O que a atualização acrescentaria agora para a conta ativa, sem gravar nada (a tela "Conteúdo novo" mostra antes
 * de a pessoa confirmar).
 * @returns {Promise<{situacao: 'novidades'|'em-dia'|'sem-pacote'|'sem-rede'|'invalido'|'erro',
 *   novos?: Record<string, object[]>, obras?: object[]}>}
 *   `novos`: os registros novos por coleção (novidadesDoPacote); `obras`: as obras do pacote que a conta já tem.
 *   'novidades' pode vir com listas vazias (pacote mudou só no que não entra): quem mostra conta o que importa.
 */
export async function previaDaAtualizacao() {
  try {
    const r = await novidadesAgora(sessao.contaAtivaId());
    if (r.situacao !== 'novidades') return { situacao: r.situacao };
    return { situacao: 'novidades', novos: r.novos, obras: r.obras.filter((o) => !o.removido) };
  } catch (erro) {
    console.error('Não foi possível ler o conteúdo novo da obra:', erro);
    return { situacao: 'erro' };
  }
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
    const r = await novidadesAgora(contaId);
    if (r.situacao === 'em-dia') {
      marcarNovidade(null);
      return { situacao: 'atualizado', novos: 0, porColecao: {} };
    }
    if (r.situacao !== 'novidades') return { situacao: r.situacao };
    const { controle, lido, registros, novos, casa, agora } = r;

    const pares = [];
    const porColecao = {};
    for (const colecao of COLECOES_DA_CARGA) {
      for (const doc of novos[colecao] || []) pares.push({ colecao, doc });
      if ((novos[colecao] || []).length) porColecao[colecao] = novos[colecao].length;
    }
    // O que falta nos registros que já existem (páginas, miniatura, imagens e resumo): preenche só o que ainda está
    // vazio na hora de gravar, lido na mesma transação.
    const completar = novos.completar || { obras: [], projetos: [] };
    for (const { id, campos } of completar.obras) pares.push({ colecao: 'obras', doc: { id }, mudar: (atual) => completarVazios(atual, campos) });
    for (const { id, campos } of completar.projetos) pares.push({ colecao: 'projetos', doc: { id }, mudar: (atual) => completarVazios(atual, campos) });
    const marca = {
      ...controle,
      versao: registros.controle.versao,
      nome: registros.controle.nome,
      resumo: lido.resumo,
      casa: casa ? casa.id : registros.controle.casa,
      atualizadoPeloPacoteEm: agora,
    };
    if (completar.obras.length) porColecao.obrasCompletadas = completar.obras.length;
    if (completar.projetos.length) porColecao.projetosCompletados = completar.projetos.length;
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
