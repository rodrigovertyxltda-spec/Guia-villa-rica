// Boas-vindas (docs/inicio-do-app.md, seções 2, 3, 5.1 e 7.5): a primeira abertura num aparelho novo, sem conta
// inicial na instalação. UMA tela com o nome do app, a frase do que ele é (dados/boas-vindas.json) e UMA pergunta,
// "O que você quer fazer?" (dados/perguntas-iniciais.json, `entrada`), com botões grandes. Tocou, foi:
// - sem conta ainda: a escolha fica guardada neste aparelho (chave local "goi-boas-vindas-escolha", com o tipo da
//   calculadora e a rota do destino que não é a tela inicial; "goi-boas-vindas" guarda só que o aparelho já viu), a
//   conta deste aparelho nasce sem nome (auth.entrarSemNome; docs/inicio-do-app.md, seção 10.1, junção do MVP, etapa
//   B: sem cadastro e sem pedir o nome) e o app aplica a escolha uma vez (aplicarEscolhaGuardada, chamada por
//   js/app.js): a pessoa cai no lugar certo, mesmo que o app feche no meio e abra de novo. O nome é pedido depois,
//   quando aparece para outra pessoa; a tela de entrar fica para quem saiu da conta e para o link de convite;
// - com conta (a conta inicial, ou aberta de propósito por Meu perfil): a escolha vale na hora.
// "Ver uma obra de exemplo" abre o Resumo da obra de exemplo. "Pular", no canto de cima, leva à tela inicial. Nada aqui é
// questionário: uma pergunta, um toque, e dá para pular.
//
// Quem decide SE as boas-vindas aparecem sozinhas é js/nucleo/perfil.js (precisaDasBoasVindas); js/app.js pergunta
// por rotaDaPrimeiraAbertura, depois do código de acesso, do aviso do iPhone e da conta inicial.
// Texto de dado entra como texto, nunca como HTML.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import * as tempo from '../tempo.js';
import * as obras from '../obras.js';
import * as auth from '../servicos/auth.js';
import * as N from '../nucleo/perfil.js';
import { TIPOS_COM_MODELO } from '../nucleo/estimador.js';
import { entradaDoCaminho } from '../nucleo/calculadora.js';
import { guardarObraAtual } from '../app.js';
import { NOME } from '../marca.js';
import { html, botao, selo, icone, logo, familiaDoIcone } from '../ui.js';
import { carregarPerguntas, ligado, interruptor, avisar, garantirEstilo, mudarPerfil } from './pergunta-rapida.js';

/**
 * As chaves locais (sem o prefixo; dados.local grava 'goi-boas-vindas' e 'goi-boas-vindas-escolha'):
 * - CHAVE_DA_MARCA, só { vista }: o aparelho já viu as boas-vindas. Fica depois de "Apagar os dados" e da importação
 *   de um backup (js/dados.js, CHAVES_QUE_FICAM): as boas-vindas não voltam sozinhas;
 * - CHAVE_DA_ESCOLHA: a escolha guardada até a conta existir e o andamento dela ({ escolha, detalhe, aplicando,
 *   aplicada, tentativas, tipo, rota }). É dado da pessoa: sai com "Apagar os dados" e com a importação.
 */
export const CHAVE_DA_MARCA = N.CHAVE_DA_MARCA;
export const CHAVE_DA_ESCOLHA = N.CHAVE_DA_ESCOLHA;
// O rascunho que a calculadora da tela inicial já lê (js/telas/inicio/calculadora.js): { conta, entrada }.
/**
 * Plano de dados curto (pesquisa com usuários, rodada 2): na primeira abertura o app guarda uma cópia para funcionar sem
 * internet (uns 10 MB, a soma do precache.json).
 */
export const TEXTO_DOS_DADOS = 'Na primeira vez, o app baixa uns 10 MB para funcionar sem internet. Se puder, use Wi-Fi.';

const CHAVE_DA_CALCULADORA = 'calculadora';
// A resposta "Só uma área" (dados/perguntas-iniciais.json): a calculadora abre no caminho dela.
const ESCOLHA_SO_UMA_AREA = 'uma-area';

// "A obra é pra quem?" (pedido do dono, 17/12/2026): a pergunta antes de "O que você quer fazer?", para o prestador
// de serviço que faz orçamento para os outros não cair no caminho de quem vai construir. Não é obrigatória: quem não
// responde segue como antes. A resposta vai para o perfil como a pergunta 'para-quem' (dados/perguntas-iniciais.json):
// "Pra um cliente" deixa "Mandar para o cliente" e "Novo orçamento" na calculadora, e a pergunta "Quem é você na
// obra?" aparece depois; "Pra mim" grava que a pessoa vai construir.
export const PARA_QUEM = Object.freeze({
  texto: 'A obra é pra quem?',
  opcoes: Object.freeze([
    Object.freeze({ id: 'minha-obra', rotulo: 'Pra mim', sub: 'Vou construir ou reformar', icone: 'tipoCasa' }),
    Object.freeze({ id: 'cliente', rotulo: 'Pra um cliente', sub: 'Faço orçamento pra cliente', icone: 'enviar' }),
  ]),
  textoDoCliente: 'O que você vai orçar?',
});

const ID = /^[a-z0-9-]{1,40}$/;
const idOuNada = (v) => (typeof v === 'string' && ID.test(v) ? v : null);
const objeto = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

// As telas por onde o app passa quando ninguém pediu outra: depois do "Começar" sem destino, a tela de entrar vai para
// a tela inicial. Só nelas o destino guardado da escolha toma o lugar; um convite ou um link direto vencem.
const TELAS_DE_SEMPRE = Object.freeze(['', 'inicio', 'entrar']);

// ───────────────────────── a marca do aparelho ─────────────────────────

/**
 * A marca das boas-vindas, as duas chaves juntas e limpas (N.limparMarca: { vista, escolha, detalhe, aplicando,
 * aplicada, tentativas }), mais o que o toque guardou para depois de a conta nascer:
 * - `tipo`: o tipo da calculadora da escolha (a tela inicial já abre nele, sem esperar nada);
 * - `rota`: o destino que não é a tela inicial (a obra nova, em "Organizar uma obra que já começou"; o Resumo da obra
 *   de exemplo, em "Ver uma obra de exemplo", depois de ela carregar), até a pessoa chegar nele. Guardado no aparelho, e
 *   não só na memória da aba: fechar o app na tela de entrar não perde o destino.
 * A marca de antes (uma chave só, com a escolha dentro) passa para as duas chaves na primeira leitura.
 * Sem nenhuma das duas: null.
 */
export function lerMarca() {
  const vista = objeto(dados.local.ler(CHAVE_DA_MARCA));
  let escolha = objeto(dados.local.ler(CHAVE_DA_ESCOLHA));
  if (vista && !escolha && (vista.escolha || vista.aplicada)) {
    escolha = { escolha: vista.escolha, detalhe: vista.detalhe, aplicada: vista.aplicada, tipo: vista.tipo, rota: vista.rota };
    dados.local.gravar(CHAVE_DA_ESCOLHA, escolha);
    dados.local.gravar(CHAVE_DA_MARCA, { vista: vista.vista || null });
  }
  if (!vista && !escolha) return null;
  const marca = N.limparMarca({ ...(escolha || {}), vista: vista ? vista.vista : null });
  return { ...marca, tipo: idOuNada(escolha && escolha.tipo), rota: idOuNada(escolha && escolha.rota) };
}

/**
 * O aparelho viu as boas-vindas: grava { vista } uma vez. Com o interruptor dos testes desligado (boasVindas: false,
 * seção 12.1) não grava: os testes de hoje continuam com o aparelho como era.
 */
function gravarVista(quando) {
  if (!ligado('boasVindas')) return;
  const atual = objeto(dados.local.ler(CHAVE_DA_MARCA));
  if (atual && atual.vista) return;
  dados.local.gravar(CHAVE_DA_MARCA, { vista: quando || tempo.agora() });
}

/** A escolha e o andamento dela (a chave que sai com "Apagar os dados"). */
function gravarEscolha(m) {
  dados.local.gravar(CHAVE_DA_ESCOLHA, {
    escolha: m.escolha || null,
    detalhe: m.detalhe || null,
    aplicando: m.aplicando || null,
    aplicada: m.aplicada || null,
    tentativas: Number.isInteger(m.tentativas) && m.tentativas > 0 ? m.tentativas : 0,
    tipo: m.tipo || null,
    rota: m.rota || null,
  });
}

/**
 * A escolha da tela de entrar que as boas-vindas já disseram (pedido da junção para js/telas/entrar.js): quem escolheu
 * uma obra ("Uma casa nova", uma área, uma reforma, "Organizar uma obra que já começou") vem com "Vou construir"
 * marcado, sem precisar dizer de novo. "Só conhecer" e "Pular" não dizem nada. Só enquanto a escolha espera a conta.
 * @returns {'construir'|null} a chave de atuacaoPelaEntrada.escolhas
 */
export function escolhaSugeridaParaEntrar() {
  const m = lerMarca();
  return m && m.escolha && !m.aplicada && N.OBJETIVOS.includes(m.escolha) ? 'construir' : null;
}

// ───────────────────────── a primeira abertura (js/app.js) ─────────────────────────

/**
 * O que precisaDasBoasVindas precisa saber deste aparelho agora: conta, obra, a marca e o interruptor dos testes.
 * @param {object} instalacao o que lerInstalacao() devolveu
 * @param {string} rota a rota aberta ('' ou 'inicio' quando abriu sem endereço)
 */
export async function situacaoDaPrimeiraAbertura(instalacao, rota) {
  const [contas, obrasNoAparelho] = await Promise.all([dados.contar('contas'), dados.contar('obras')]);
  return {
    instalacao,
    rota: typeof rota === 'string' ? rota : '',
    temConta: Boolean(sessao.contaAtivaId()) || contas > 0,
    temObra: obrasNoAparelho > 0,
    marca: lerMarca(),
    interruptor: interruptor(),
  };
}

/**
 * Passo 4 da primeira abertura (seção 2): 'boas-vindas' quando este aparelho precisa delas agora; senão null.
 * js/app.js chama sem conta ativa, depois do código de acesso, do aviso do iPhone e da conta inicial.
 */
export async function rotaDaPrimeiraAbertura(instalacao, rota) {
  if (sessao.contaAtivaId()) return null;
  try {
    return N.precisaDasBoasVindas(await situacaoDaPrimeiraAbertura(instalacao, rota)) ? 'boas-vindas' : null;
  } catch (erro) {
    console.warn('Não deu para decidir as boas-vindas; segue a abertura de sempre:', erro);
    return null;
  }
}

/**
 * Põe o tipo na calculadora da tela inicial, pelo rascunho que ela já lê (muda só o tipo, como o toque no tipo).
 * "Só uma área" (junção do MVP, etapa B): a calculadora abre no caminho dela (a casa que já existe fica fora da conta;
 * a área de lazer começa em "Sugerir pelo padrão"), como o toque em "Só uma área".
 */
function tipoNaCalculadora(contaId, tipo, escolha = null) {
  if (!contaId || !tipo) return;
  const guardado = dados.local.ler(CHAVE_DA_CALCULADORA);
  const anterior = guardado && typeof guardado === 'object' && guardado.conta === contaId && guardado.entrada && typeof guardado.entrada === 'object'
    ? guardado.entrada
    : {};
  const { soUmaArea, casaExiste, imovelSoArea, ...semOCaminho } = anterior;
  const entrada = escolha === ESCOLHA_SO_UMA_AREA ? entradaDoCaminho(semOCaminho, tipo) : { ...semOCaminho, tipo };
  dados.local.gravar(CHAVE_DA_CALCULADORA, { conta: contaId, entrada });
}

/**
 * A obra de exemplo da conta (carrega se ainda não tem). Não gasta Tijolos do app. Só vira a obra atual com
 * `atual: true`: quem já tem obra própria (Ver as boas-vindas, em Meu perfil) continua com a obra atual dele.
 */
async function obraDeExemploDaConta(conta, { atual = false } = {}) {
  const minhas = await dados.listar('obras', { onde: (o) => o.titular === conta.id && o.exemplo === true && o.situacao !== 'fechada' });
  const obra = minhas[0] || (await obras.carregarObraDeExemplo(conta));
  if (atual && obra && obra.id) guardarObraAtual(conta.id, obra.id);
  return obra;
}

/**
 * Para onde a escolha leva (js/nucleo/perfil.js, destinoDaEntrada), com os modelos e as obras de agora.
 * temObras: a conta tem alguma obra (as do pacote contam); temObrasProprias: tem obra que não é a de exemplo nem a do
 * pacote (criada por ela, ou em que trabalha).
 * @returns {Promise<{rota: string, calculadora: {tipo: string}|null, acao: string|null, abrirAObra: boolean}>}
 */
async function destino(escolha, detalhe, { conta = null } = {}) {
  const perguntas = await carregarPerguntas();
  const modelos = [...TIPOS_COM_MODELO];
  let temObras = false;
  let temObrasProprias = false;
  if (conta) {
    const { minhas, trabalho } = await sessao.obrasDaConta();
    temObras = minhas.length + trabalho.length > 0;
    temObrasProprias = trabalho.length > 0 || minhas.some((o) => o.exemplo !== true && o.pacote !== true && o.removido !== true);
  }
  const d = N.destinoDaEntrada(escolha, detalhe, { modelos, temObras, temObrasProprias, perguntas }) || {};
  return {
    rota: typeof d.rota === 'string' && /^[a-z0-9-]+$/.test(d.rota) ? d.rota : 'inicio',
    calculadora: d.calculadora || null,
    acao: d.acao || null,
    abrirAObra: d.abrirAObra === true,
  };
}

/** A rota do destino depois de fazer o que a escolha pede (a obra de exemplo carregada: o Resumo dela). */
async function fazerOQueLeva(conta, d) {
  if (d.acao !== 'obra-de-exemplo' || !conta) return d.rota;
  const obra = await obraDeExemploDaConta(conta, { atual: d.abrirAObra });
  return d.abrirAObra && obra && obra.id ? `obra-${obra.id}` : d.rota;
}

/**
 * Aplica a escolha agora, com a conta que entrou: a calculadora no tipo, a obra de exemplo (só conhecer: o Resumo
 * dela; quem já tem obra própria vai para a lista das obras e a obra atual não muda), a resposta no perfil (objetivo,
 * como resposta). Devolve a rota do destino.
 * @param {object} conta o documento da conta
 * @param {{escolha: string, detalhe?: string|null}} e
 */
export async function aplicarEscolha(conta, { escolha, detalhe = null }) {
  const perguntas = await carregarPerguntas();
  const d = await destino(escolha, detalhe, { conta });
  if (d.calculadora && d.calculadora.tipo) tipoNaCalculadora(conta.id, d.calculadora.tipo, escolha);
  await avisar({ tipo: 'boas-vindas', escolha, detalhe }, { sempre: true });
  const rota = await fazerOQueLeva(conta, d);
  // Já valeu: nenhuma escolha de antes fica esperando a conta.
  gravarEscolha({ ...N.novaMarca(escolha, detalhe, { agora: tempo.agora(), perguntas }), aplicada: tempo.agora() });
  return rota;
}

// A aplicação que está rodando nesta aba: a navegação seguinte (o redesenho, a conta que muda) espera por ela em vez
// de começar outra.
let aplicandoNestaAba = null;

/**
 * Passo 6 da primeira abertura (seção 2): com a conta já criada, aplica UMA vez a escolha guardada antes de a conta
 * existir (a tela de entrar ficou no meio, e o app pode ter sido fechado nela). js/app.js chama a cada abertura de
 * tela com conta, com a rota que vai abrir; sem escolha guardada, não faz nada.
 *
 * A escolha só fica "aplicada" depois do trabalho feito (a obra de exemplo carregada). Antes de qualquer espera ela
 * fica "aplicando" (N.podeAplicar): outra aba não começa a mesma escolha, e nesta aba a navegação seguinte espera a
 * mesma aplicação. Se o app fechar no meio, a abertura seguinte termina o que faltou (cada passo pode ser feito de
 * novo sem repetir nada: a obra de exemplo que já existe não é carregada outra vez). Falhou TENTATIVAS_DA_APLICACAO
 * vezes: desiste, e o app segue como em "Pular". O tipo da calculadora é gravado antes de esperar: a tela inicial que
 * desenha logo em seguida já abre no tipo.
 *
 * Devolve a rota do destino guardado que não é a tela inicial (a obra nova; o Resumo da obra de exemplo), para
 * js/app.js ir para ela no lugar da tela de sempre (substituir); null quando não há para onde ir. O destino vale uma
 * vez só: chegou nele (a rota que abre é ele), ou o app foi de propósito para outra tela (um convite, um link direto),
 * ele sai da marca e não volta. Enquanto o app só passa pelas telas de sempre (a tela de entrar, a tela inicial), ele
 * continua valendo: uma navegação passada para trás no meio do caminho não perde o destino.
 * @param {string} [rotaAtual] a rota que vai abrir; sem ela, o destino é devolvido uma vez e já sai da marca
 * @returns {Promise<string|null>}
 */
export async function aplicarEscolhaGuardada(rotaAtual) {
  const contaId = sessao.contaAtivaId();
  if (!contaId || sessao.emVerComo()) return null;
  if (aplicandoNestaAba) await aplicandoNestaAba;
  const marca = lerMarca();
  if (!marca || !marca.escolha) return null;
  if (N.podeAplicar(marca, { agora: tempo.agora() })) {
    aplicandoNestaAba = aplicarAgora(marca, contaId).finally(() => { aplicandoNestaAba = null; });
    await aplicandoNestaAba;
  }
  return destinoGuardado(rotaAtual);
}

async function aplicarAgora(marca, contaId) {
  gravarEscolha({ ...marca, aplicando: tempo.agora() });
  if (marca.tipo) tipoNaCalculadora(contaId, marca.tipo, marca.escolha);
  try {
    const conta = await sessao.contaAtiva();
    await avisar({ tipo: 'boas-vindas', escolha: marca.escolha, detalhe: marca.detalhe }, { sempre: true });
    const d = await destino(marca.escolha, marca.detalhe, { conta });
    let rota = marca.rota;
    if (d.acao) {
      const feita = await fazerOQueLeva(conta, d);
      rota = feita !== 'inicio' ? feita : null;
    }
    gravarEscolha({ ...(lerMarca() || marca), rota, aplicada: tempo.agora() });
  } catch (erro) {
    console.warn('A escolha das boas-vindas não foi aplicada inteira; a próxima abertura termina:', erro);
    const agora = lerMarca() || marca;
    const tentativas = (agora.tentativas || 0) + 1;
    gravarEscolha({ ...agora, tentativas, aplicada: tentativas >= N.TENTATIVAS_DA_APLICACAO ? tempo.agora() : null });
  }
}

/** O destino guardado, enquanto vale (aplicarEscolhaGuardada); quando deixa de valer, sai da marca. */
function destinoGuardado(rotaAtual) {
  // Lida de novo: outra aba (ou a navegação de antes) pode ter chegado ao destino enquanto esta esperava.
  const marca = lerMarca();
  if (!marca || !marca.aplicada || !marca.rota || marca.rota === 'inicio') return null;
  const atual = typeof rotaAtual === 'string' ? rotaAtual.replace(/^#/, '') : null;
  if (atual !== null && atual !== marca.rota && TELAS_DE_SEMPRE.includes(atual)) return marca.rota;
  gravarEscolha({ ...marca, rota: null });
  return atual === null ? marca.rota : null;
}

// ───────────────────────── a tela ─────────────────────────

// Esta aba já gravou a escolha (para a regra das duas abas: a primeira escolha gravada vale).
let escolheuNestaAba = false;

/** Grava a resposta de "A obra é pra quem?" no perfil da conta que entrou. Falhou: segue sem ela. */
async function gravarParaQuem(paraQuem) {
  if (!PARA_QUEM.opcoes.some((o) => o.id === paraQuem)) return;
  try {
    const perguntas = await carregarPerguntas();
    if (!perguntas) return;
    await mudarPerfil((p) => N.responder(p, 'para-quem', paraQuem, { agora: tempo.agora(), perguntas }).perfil);
  } catch (erro) {
    console.warn('A resposta de pra quem é a obra não foi gravada:', erro);
  }
}

function opcaoParaQuem(op) {
  return html`<button class="opcao bv-opcao bv-para-quem-opcao" type="button" data-acao="bv-para-quem" data-para-quem="${op.id}" aria-pressed="false">
    ${azulejo(op.icone)}<span class="opcao-texto"><span>${op.rotulo}</span><small>${op.sub}</small></span></button>`;
}

let textosGuardados = null;

/** dados/boas-vindas.json (as frases; o nome do app vem de js/marca.js). */
function carregarTextos() {
  if (!textosGuardados) {
    textosGuardados = fetch(new URL('../../dados/boas-vindas.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((j) => {
        if (!j) textosGuardados = null;
        return j || {};
      });
  }
  return textosGuardados;
}

function azulejo(nome) {
  return html`<span class="azulejo g-${familiaDoIcone(nome)}">${icone(nome)}</span>`;
}

function opcaoSimples(op, marcada) {
  return html`<li><button class="opcao bv-opcao" type="button" data-acao="bv-escolher" data-escolha="${op.id}" aria-pressed="${marcada ? 'true' : 'false'}">
    ${op.icone ? azulejo(op.icone) : ''}<span class="opcao-texto"><span>${op.rotulo}</span></span></button></li>`;
}

/**
 * "Só uma área" e "Uma reforma": o título e as escolhas na mesma tela (um toque por caminho). O título também é um
 * botão quando o grupo tem destino próprio (N.perguntaDaEntrada, tituloLeva): leva à calculadora no lugar mais geral
 * ("Reforma de quê?", ou "Outra" para outra área).
 */
function opcaoComEscolhas(op, marcada) {
  const idTitulo = `bv-grupo-${op.id}`;
  const titulo = html`${op.icone ? azulejo(op.icone) : ''}<span class="bv-grupo-nome" id="${idTitulo}">${op.rotulo}</span>`;
  return html`<li><div class="bv-grupo" role="group" aria-labelledby="${idTitulo}" data-grupo="${op.id}">
    ${op.tituloLeva
    ? html`<button class="bv-grupo-topo bv-grupo-botao" type="button" data-acao="bv-escolher" data-escolha="${op.id}" aria-pressed="${marcada && !marcada.detalhe ? 'true' : 'false'}">${titulo}<span class="bv-grupo-seta">${icone('avancar')}</span></button>`
    : html`<div class="bv-grupo-topo">${titulo}</div>`}
    <div class="bv-escolhas">${op.escolhas.map((e) => html`<button class="bv-escolha" type="button" data-acao="bv-escolher" data-escolha="${op.id}" data-detalhe="${e.id}" aria-label="${op.rotulo}: ${e.rotulo}" aria-pressed="${marcada && marcada.detalhe === e.id ? 'true' : 'false'}">${e.rotulo}</button>`)}</div>
  </div></li>`;
}

async function render(ctx) {
  garantirEstilo();
  const [perguntas, textos] = await Promise.all([carregarPerguntas(), carregarTextos()]);
  // A pergunta pronta (N.perguntaDaEntrada): área e reforma com os botões na mesma tela; botão cujo tipo não existe em
  // dados/modelos não aparece. JSON quebrado: nenhuma pergunta, só o botão de seguir (o app de hoje).
  const entrada = perguntas ? N.perguntaDaEntrada(perguntas, { modelos: [...TIPOS_COM_MODELO] }) : null;
  const marca = lerMarca();
  const pendente = marca && marca.escolha && !marca.aplicada ? marca : null;
  const itens = entrada
    ? entrada.opcoes.map((op) => (op.escolhas.length
      ? opcaoComEscolhas(op, pendente && pendente.escolha === op.id ? pendente : null)
      : opcaoSimples(op, Boolean(pendente && pendente.escolha === op.id))))
    : [];
  const frase = typeof textos.frase === 'string' ? textos.frase : '';
  const linha = typeof textos.linha === 'string' ? textos.linha : '';

  // O alto é curto e o "Pular" fica no canto de cima: na tela pequena (360 × 640) ele está à vista sem rolar.
  const pular = entrada
    ? html`<button class="botao botao-texto bv-pular" type="button" data-acao="bv-pular"><span>${entrada.pular.rotulo}</span></button>`
    : '';
  ctx.mostrar(html`<div class="porta bv" data-boas-vindas>
    <div class="bv-topo">
      <div class="bv-marca">${logo()}<h1>${NOME}</h1><div class="selos">${selo('teste')}</div></div>
      ${pular}
    </div>
    ${frase || linha ? html`<div class="bv-textos">
      ${frase ? html`<p class="bv-frase" data-frase>${frase}</p>` : ''}
      ${linha ? html`<p class="bv-linha">${linha}</p>` : ''}
    </div>` : ''}
    ${entrada
    ? html`<section class="bv-pergunta bv-para-quem" aria-labelledby="bv-para-quem" data-bv-para-quem>
      <h2 id="bv-para-quem">${PARA_QUEM.texto}</h2>
      <div class="bv-para-quem-opcoes">${PARA_QUEM.opcoes.map(opcaoParaQuem)}</div>
    </section>
    <section class="bv-pergunta" aria-labelledby="bv-pergunta">
      <h2 id="bv-pergunta" data-bv-titulo>${entrada.texto}</h2>
      <ul class="bv-opcoes">${itens}</ul>
    </section>`
    : html`<section class="bv-pergunta">${botao({ rotulo: 'Começar', acao: 'bv-pular', tipo: 'primario', largo: true })}</section>`}
    <p class="mudo pequeno bv-dados" data-aviso-dos-dados>${TEXTO_DOS_DADOS}</p>
  </div>`);

  let paraQuem = null;
  const escolher = async (escolha, detalhe) => {
    const agora = tempo.agora();
    if (!ctx.conta) {
      // Sem conta ainda: a escolha fica guardada e é aplicada uma vez, assim que a conta existir. O tipo da
      // calculadora e o destino que não é a tela inicial (a obra nova) vão na marca, no aparelho: fechar o app no meio
      // e abrir de novo não perde nada. A conta nasce aqui, sem nome e sem formulário (auth.entrarSemNome; seção
      // 10.1, junção do MVP, etapa B); o caminho daqui é o de sempre (a tela inicial) e aplicarEscolhaGuardada, na
      // abertura dela, leva ao destino.
      // Duas abas abertas juntas (seção 3.7): vale a primeira escolha gravada; as duas entram na mesma conta.
      const guardada = lerMarca();
      const daOutraAba = Boolean(guardada && guardada.escolha && !guardada.aplicada && !escolheuNestaAba);
      if (!daOutraAba) {
        const d = await destino(escolha, detalhe);
        const nova = N.novaMarca(escolha, detalhe, { agora, perguntas });
        gravarVista(agora);
        gravarEscolha({
          ...nova,
          tipo: d.calculadora && d.calculadora.tipo ? d.calculadora.tipo : null,
          rota: d.rota !== 'inicio' ? d.rota : null,
        });
        escolheuNestaAba = true;
      }
      try {
        await auth.entrarSemNome();
      } catch (erro) {
        // Sem a conta agora (o banco recusou): segue como antes, pela tela de entrar, e a escolha continua guardada.
        console.warn('Não deu para criar a conta deste aparelho agora:', erro);
      }
      if (paraQuem) await gravarParaQuem(paraQuem);
      ctx.ir('inicio');
      return;
    }
    // Com conta (a conta inicial, ou aberta de propósito por Meu perfil): vale na hora.
    gravarVista(agora);
    if (paraQuem) await gravarParaQuem(paraQuem);
    const rota = await aplicarEscolha(ctx.conta, { escolha, detalhe });
    ctx.ir(rota);
  };

  ctx.acoes({
    'bv-para-quem': (el) => {
      paraQuem = el.dataset.paraQuem || null;
      for (const b of ctx.raiz.querySelectorAll('[data-acao=bv-para-quem]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      const titulo = ctx.raiz.querySelector('[data-bv-titulo]');
      if (titulo && entrada) titulo.textContent = paraQuem === 'cliente' ? PARA_QUEM.textoDoCliente : entrada.texto;
      const lista = ctx.raiz.querySelector('#bv-pergunta');
      if (lista && typeof lista.scrollIntoView === 'function') lista.scrollIntoView({ block: 'start', behavior: 'smooth' });
    },
    'bv-escolher': (el) => {
      for (const b of ctx.raiz.querySelectorAll('[data-acao=bv-escolher]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
      return escolher(el.dataset.escolha, el.dataset.detalhe || null);
    },
    'bv-pular': () => escolher(N.PULAR, null),
  });
}

export const rotas = [
  {
    padrao: /^boas-vindas$/,
    titulo: 'Boas-vindas',
    simulado: false,
    exemplo: false,
    publica: true,
    // Sem cabeçalho só enquanto não há conta (como a tela de entrar); com conta, o cabeçalho de sempre, com o título.
    // Uma função: js/app.js precisa chamá-la a cada abertura (pedido da junção; hoje ele só olha se o valor existe).
    semCabecalho: ({ conta } = {}) => !conta,
    render,
  },
];
