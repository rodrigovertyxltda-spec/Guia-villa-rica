// Pergunta rápida da hora certa e sugestão de um toque (docs/inicio-do-app.md, seções 5.2, 5.3 e 6), e o jeito de
// guardar o perfil neste aparelho (seção 7: o campo `perfil` do documento da conta, como a configuração da conta).
//
// Usar primeiro, perguntar depois (decisão do dono, 06/12/2026): nada aqui pergunta sozinho. Quem decide SE e QUAL
// pergunta cabe num momento são as regras de js/nucleo/perfil.js (perguntaDaVez), que olham o perfil inteiro; esta
// peça só desenha a pergunta (ou a sugestão) dentro da tela de quem chama, sem folha por cima e sem esconder o
// resultado, guarda a resposta e some.
//
// Como uma tela usa (as telas de outras frentes chamam assim; os pedidos tela por tela estão no relatório):
//   const caixa = ctx.raiz.querySelector('[data-pergunta-da-vez]');      // um <div> vazio onde a pergunta entra
//   const r = await perguntarNaHora(caixa, 'primeiro-preco', { tem: { precoPorEstado: true }, apareceu, aoResponder: (x) => … });
//   apareceu = r ? [r.id] : [];   // o que já apareceu NESTA visita: redesenhar a mesma tela mostra de novo o mesmo cartão
//   await avisar({ tipo: 'calculou', tipoDaObra: 'casa-terrea' });          // o cadastro que se completa com o uso
//   await ufDoPerfilAgora()                                                 // o estado do perfil (preço, obra nova)
// No máximo uma vez (decisão do dono: "sem lembrete insistente, sem aviso que volta"): o cartão que a pessoa VIU fica
// gravado no perfil (N.mostrou); se ela só passar por ele, sem tocar em nada, ele não volta numa visita nova (outra
// tela, fechar e abrir o app). Fica, discreto, em "O que falta" de Meu perfil. Visto quer dizer o texto inteiro dentro
// da janela, fora do cabeçalho e da barra de baixo, ou um toque nele (contarQuandoVisto): o cartão desenhado abaixo
// da dobra e nunca visto não conta, e pode aparecer na visita seguinte.
//
// Regras desta peça:
// - texto de dado entra como texto (html`` escapa), nunca como HTML;
// - em "ver como" nada aparece e nada é gravado (quem age é outra pessoa); com o interruptor dos testes
//   (window.GOI_INICIO_DO_APP = { perfil: false }, seção 12.1) as perguntas, as sugestões e o aprender pelo uso param;
// - a IA não preenche nem sugere nada do perfil, e nada do perfil vai para a IA: esta peça não fala com a IA;
// - só cores das variáveis de css/base.css (css/inicio-do-app.css), alvos de 48 px, 360 e 390 px, sem internet.
//
// O desenho (seção 11) chama de js/perfil.js a peça do aparelho que lê e grava `contas.perfil`. Ela mora aqui
// (carregarPerguntas, lerPerfil, mudarPerfil, avisar, conferirUmaVez, ufDoPerfilAgora, qualPergunta, ligado, anunciar); a
// junção fez js/perfil.js só reexportar estas funções: as telas de outras frentes importam de lá.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import * as tempo from '../tempo.js';
import * as N from '../nucleo/perfil.js';
import * as auth from '../servicos/auth.js';
import { html, cru, botao, campo, focar, aviso } from '../ui.js';

// ───────────────────────── estilo ─────────────────────────

const ESTILO = new URL('../../css/inicio-do-app.css', import.meta.url).href;

/** Garante o css/inicio-do-app.css na página (uma vez). Enquanto o index.html não tiver o link, esta função põe. */
export function garantirEstilo() {
  if (typeof document === 'undefined' || !document.head) return;
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === ESTILO)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ESTILO;
  link.setAttribute('data-inicio-do-app-estilo', '');
  document.head.append(link);
}

// ───────────────────────── o interruptor dos testes (seção 12.1) ─────────────────────────

// Lido uma vez, ao carregar. Só o valor false desliga uma parte; sem o global (o app de verdade) tudo fica ligado.
const INTERRUPTOR = (() => {
  try {
    const g = globalThis.GOI_INICIO_DO_APP;
    if (!g || typeof g !== 'object') return undefined;
    return Object.freeze({ boasVindas: g.boasVindas, perfil: g.perfil, inicioSimples: g.inicioSimples, tour: g.tour, vozPrimeiro: g.vozPrimeiro, dica: g.dica, termos: g.termos, estimativaPrimeiro: g.estimativaPrimeiro });
  } catch {
    return undefined;
  }
})();

/**
 * A parte do início do app está ligada? 'boasVindas' (as boas-vindas aparecem sozinhas na primeira abertura) ou
 * 'perfil' (perguntas da hora certa, sugestões e o perfil que se completa com o uso).
 * @param {'boasVindas'|'perfil'} parte
 */
export function ligado(parte) {
  return !(INTERRUPTOR && INTERRUPTOR[parte] === false);
}

/**
 * As novidades da primeira tela (pedido do parceiro, 12/12/2026): 'inicioSimples' (a primeira tela simples de quem
 * ainda não tem obra) e 'tour' (o passeio guiado da primeira abertura). Sem o global (o app de verdade), ligadas. Com o
 * global dos testes, só ligam com o valor true: os testes de antes (e os que montam o próprio global sem estas
 * chaves) continuam vendo a tela inicial de antes, sem o passeio por cima.
 * 'dica' (a "Dica do dia" da tela inicial com obra), 'vozPrimeiro' (a barra da tela inicial com o microfone grande na frente do campo),
 * 'termos' (o cartão "Antes de usar" dos termos de uso, no alto da tela inicial: js/telas/termos.js).
 * 'estimativaPrimeiro' (pedido do dono, 12/2026): tudo começa pela estimativa (preço, planta, 3D, custo por etapa,
 * prazo e lista) e a obra só começa no botão "Iniciar a obra" (js/nucleo/fase.js). Desligada, nenhum texto, seletor ou
 * destino de antes muda.
 * @param {'inicioSimples'|'tour'|'vozPrimeiro'|'dica'|'termos'|'estimativaPrimeiro'} parte
 */
export function novidadeLigada(parte) {
  return !INTERRUPTOR || INTERRUPTOR[parte] === true;
}

/** O interruptor como veio da página (para precisaDasBoasVindas e perguntaDaVez), ou undefined. */
export function interruptor() {
  return INTERRUPTOR;
}

// ───────────────────────── os dados das perguntas ─────────────────────────

let perguntasGuardadas = null;

/**
 * dados/perguntas-iniciais.json conferido (N.lerPerguntas), lido uma vez; vem do precache sem internet.
 * Arquivo quebrado ou que não veio: null, e nenhuma pergunta aparece (o app segue como hoje). Nunca falha.
 * @returns {Promise<object|null>}
 */
export function carregarPerguntas() {
  if (!perguntasGuardadas) {
    perguntasGuardadas = fetch(new URL('../../dados/perguntas-iniciais.json', import.meta.url))
      .then((r) => (r.ok ? r.json() : null))
      .then((bruto) => {
        const pronto = bruto ? N.lerPerguntas(bruto) : null;
        if (bruto && !pronto) console.warn('dados/perguntas-iniciais.json não passou na conferência:', N.validarPerguntas(bruto));
        return pronto;
      })
      .catch(() => null)
      .then((pronto) => {
        if (!pronto) perguntasGuardadas = null; // tenta de novo na próxima vez
        return pronto;
      });
  }
  return perguntasGuardadas;
}

// ───────────────────────── o perfil guardado (contas.perfil) ─────────────────────────

const ehInformado = (registro) => Boolean(registro) && (N.ORIGENS_INFORMADAS.includes(registro.origem) || registro.confirmado === true);

/**
 * A conta como as regras do perfil a leem. Sem servidor, a conta com celular respondeu "O que você vai fazer no app?"
 * na tela de entrar, e `contas.perfis` vale como resposta. No modo servidor o número entra só com o código, sem essa
 * pergunta: a lista `perfis` é a que a conta ganhou sozinha, e as regras recebem a conta sem o celular (o app ainda
 * pode perguntar quem é a pessoa, e Meu perfil não mostra uma escolha que ela não fez).
 * @param {object|null} conta
 */
export function contaParaAsRegras(conta) {
  if (!conta || typeof conta !== 'object' || !conta.celular || !auth.modoServidor()) return conta;
  return { ...conta, celular: '' };
}

/**
 * O perfil da conta que entrou (ou o perfil vazio, sem conta). Conta sem o campo vale como perfil vazio.
 * @param {object} [conta] o documento da conta, se quem chama já leu
 */
export async function lerPerfil(conta) {
  const doc = conta === undefined ? await sessao.contaAtiva() : conta;
  const perguntas = await carregarPerguntas();
  return N.limparPerfil(doc && doc.perfil, { perguntas });
}

/**
 * Muda o perfil da conta que entrou numa transação só (dados.alterar): `mudar(perfil, conta)` devolve o perfil novo,
 * ou null para não gravar nada. Quando a atuação informada muda (por resposta, Meu perfil ou sugestão aceita, não
 * pela tela de entrar), acerta `contas.perfis` na mesma transação (seção 5.2, N.perfisDaConta). Em "ver como" e sem
 * conta, não grava. Devolve o perfil como ficou (ou null quando nada foi gravado).
 * No modo servidor com a conta da nuvem, o que mudou nos campos do perfil vai também para a nuvem (mandarParaANuvem,
 * sem esperar); `daNuvem: true` é o caminho de volta (o que a nuvem devolveu), que não manda de novo.
 * @param {(perfil: object, conta: object) => object|null} mudar
 * @param {{nome?: string, daNuvem?: boolean}} [o] nome: troca também contas.nome (o nome que o resto do app usa)
 */
export async function mudarPerfil(mudar, o = {}) {
  const id = sessao.contaAtivaId();
  if (!id || sessao.emVerComo()) return null;
  const perguntas = await carregarPerguntas();
  let mudou = false;
  let paraANuvem = null;
  const conta = await dados.alterar('contas', id, (doc) => {
    if (!doc || doc.removido) return null;
    const antes = N.limparPerfil(doc.perfil, { perguntas });
    const depois = mudar(structuredClone(antes), doc);
    if (!depois) return null;
    const limpo = N.limparPerfil(depois, { perguntas });
    const novo = { ...doc, perfil: limpo };
    if (typeof o.nome === 'string') {
      const nome = o.nome.replace(/\s+/g, ' ').trim().slice(0, N.TAMANHO.nome);
      if (nome && nome !== doc.nome) {
        novo.nome = nome;
        // A data em que o nome foi escrito (auth.momentoDoNome): na nuvem, entre dois aparelhos, vale o mais novo.
        novo.nomeEm = tempo.agora();
      }
    }
    paraANuvem = o.daNuvem === true ? null : N.paraANuvem(limpo, { antes, agora: tempo.agora(), perguntas });
    const a0 = ehInformado(antes.campos.atuacao) ? antes.campos.atuacao : null;
    const a1 = ehInformado(limpo.campos.atuacao) ? limpo.campos.atuacao : null;
    if (perguntas && a1 && a1.origem !== 'entrar' && (!a0 || a0.valor !== a1.valor || a0.origem === 'entrar')) {
      const padrao = N.listaDaContaEhPadrao(contaParaAsRegras(doc), antes, { perguntas });
      const perfis = N.perfisDaConta(doc.perfis, a1.valor, { padrao, perguntas });
      if (Array.isArray(perfis) && perfis.length) novo.perfis = perfis;
    }
    if (JSON.stringify(novo) === JSON.stringify(doc)) return null;
    mudou = true;
    return novo;
  });
  if (mudou && conta && paraANuvem && Object.keys(paraANuvem).length) mandarParaANuvem(paraANuvem);
  return mudou && conta ? N.limparPerfil(conta.perfil, { perguntas }) : null;
}

// ───────────────────────── o perfil na nuvem (modo servidor; docs/servidor-api.md, seções 2.3, 6.5 e 10) ─────────────────────────
// Sem servidor, ou sem a conta da nuvem, nada daqui faz pedido nenhum: o perfil fica só neste aparelho, como antes.
// Com a conta da nuvem: o que Meu perfil, as boas-vindas, a pergunta rápida e o uso gravam no perfil vai campo a campo
// por auth.enviarPerfil (só os 6 campos de N.CAMPOS_NA_NUVEM, com a origem e a data), e o que a nuvem devolve (o que a
// pessoa respondeu em outro aparelho) entra aqui: o app não pergunta de novo o que já sabe.

/** O nome da conta do aparelho no formato da nuvem (com a data em que foi escrito), ou {} sem nome. */
function nomeParaANuvem(conta) {
  const nome = conta && typeof conta.nome === 'string' ? conta.nome.replace(/\s+/g, ' ').trim().slice(0, N.TAMANHO.nome) : '';
  return nome ? { nome: { valor: nome, origem: 'resposta', em: auth.momentoDoNome(conta) } } : {};
}

/** O que a nuvem devolveu entra no perfil deste aparelho (N.receberDaNuvem), sem mandar de novo. */
async function receberDaNuvem(daNuvem) {
  if (!daNuvem || typeof daNuvem !== 'object') return null;
  const perguntas = await carregarPerguntas();
  return mudarPerfil((perfil) => N.receberDaNuvem(perfil, daNuvem, { perguntas }), { daNuvem: true });
}

// Um envio por vez, na ordem em que as mudanças aconteceram.
let filaDaNuvem = Promise.resolve();

/**
 * Manda campos do perfil para a nuvem, sem segurar a tela. O nome da conta vai junto (com a data dele), para a nuvem
 * já ter o daqui antes de devolver o que vale. Sem internet, fica para a abertura seguinte (sincronizarComANuvem).
 * @param {Record<string, {valor: string, origem: string, em: string}>} campos no formato da nuvem (N.paraANuvem)
 */
function mandarParaANuvem(campos) {
  if (!auth.entrouNoServidor()) return;
  filaDaNuvem = filaDaNuvem.then(async () => {
    if (!auth.entrouNoServidor()) return;
    const r = await auth.enviarPerfil({ ...nomeParaANuvem(await sessao.contaAtiva()), ...campos });
    if (r && r.ok) await receberDaNuvem(r.perfil);
  }).catch((erro) => console.warn('O perfil não foi para a nuvem agora:', erro && erro.message ? erro.message : erro));
}

/**
 * O perfil deste aparelho e o da conta da nuvem, juntos (modo servidor, com a conta): manda tudo o que o aparelho sabe
 * (os 6 campos, com a origem e a data) e recebe o que vale. Chamado ao entrar com o número (auth) e uma vez por
 * abertura do app (js/app.js). Sem servidor ou sem a conta da nuvem: não faz pedido nenhum.
 * @returns {Promise<{ok: boolean, perfil?: object}>}
 */
export function sincronizarComANuvem() {
  if (!auth.entrouNoServidor() || sessao.emVerComo()) return Promise.resolve({ ok: false });
  const vez = filaDaNuvem.then(async () => {
    if (!auth.entrouNoServidor()) return { ok: false };
    const conta = await sessao.contaAtiva();
    if (!conta) return { ok: false };
    const perguntas = await carregarPerguntas();
    const campos = { ...nomeParaANuvem(conta), ...N.paraANuvem(conta.perfil, { agora: tempo.agora(), perguntas }) };
    const r = await auth.enviarPerfil(Object.keys(campos).length ? campos : null);
    if (!r || !r.ok) return { ok: false };
    await receberDaNuvem(r.perfil);
    return { ok: true, perfil: r.perfil };
  });
  filaDaNuvem = vez.catch(() => {});
  return vez;
}

/**
 * O cadastro que se completa com o uso: as telas avisam o que a pessoa fez (seção 11, os acontecimentos) e as regras
 * (N.completarPeloUso) preenchem o perfil. Não faz nada em "ver como", sem conta ou com o perfil desligado.
 * Nunca segura a tela: erro vira aviso no console.
 * @param {object} acontecimento { tipo: 'obra-criada' | 'calculou' | 'entrou' | 'entrou-na-equipe' | 'nome-mudou' | 'conta' | 'conferir' | 'boas-vindas', … }
 * @param {{sempre?: boolean}} [o] sempre: grava mesmo com o interruptor do perfil desligado (Meu perfil, as boas-vindas)
 * @returns {Promise<object|null>} a sugestão nova que nasceu, pronta para mostrarSugestao (ou null)
 */
export async function avisar(acontecimento, o = {}) {
  if ((!ligado('perfil') && o.sempre !== true) || !acontecimento || typeof acontecimento !== 'object') return null;
  try {
    const perguntas = await carregarPerguntas();
    let sugestao = null;
    const agora = tempo.agora();
    const verComo = sessao.emVerComo();
    await mudarPerfil((perfil) => {
      const r = N.completarPeloUso(perfil, acontecimento, { agora, perguntas, verComo });
      sugestao = r && r.sugestao ? r.sugestao : null;
      return r && r.mudou ? r.perfil : null;
    }, acontecimento.tipo === 'nome-mudou' && typeof acontecimento.nome === 'string' ? { nome: acontecimento.nome } : {});
    return sugestao;
  } catch (erro) {
    console.warn('O perfil não foi atualizado agora:', erro);
    return null;
  }
}

// A conferência que está rodando nesta aba (js/app.js chama a cada abertura sem esperar; Meu perfil e a tela inicial
// esperam a mesma, em vez de começar outra).
let conferindo = null;

/**
 * A conferência de quem já usa o app (seção 3.4): o nome, a escolha da tela de entrar pelo celular, o que a pessoa
 * criou e o papel nas obras de outras pessoas, na primeira vez; depois, a cada abertura, só enquanto o perfil ainda
 * não tem o objetivo ou o estado (N.conferenciaPendente): a obra que a pessoa criou depois, por qualquer tela, ensina
 * na abertura seguinte. js/app.js chama quando a conta abre; Meu perfil e a tela inicial esperam a mesma antes de
 * mostrar. Devolve a sugestão nova que nasceu (ou null).
 * @returns {Promise<object|null>}
 */
export function conferirUmaVez() {
  if (!conferindo) {
    conferindo = conferirAgora().finally(() => { conferindo = null; });
  }
  return conferindo;
}

async function conferirAgora() {
  if (!ligado('perfil') || sessao.emVerComo()) return null;
  const conta = await sessao.contaAtiva();
  if (!conta) return null;
  const perguntas = await carregarPerguntas();
  if (!perguntas || !N.conferenciaPendente(conta.perfil, { perguntas })) return null;
  const [obras, membros] = await Promise.all([
    dados.listar('obras'),
    dados.listar('membros', { onde: (m) => m.conta === conta.id }),
  ]);
  return avisar({
    tipo: 'conferir',
    como: dados.local.ler('entrada-inicial') === 'feita' ? 'conta-inicial' : undefined,
    conta: { id: conta.id, nome: conta.nome || '', celular: contaParaAsRegras(conta).celular || '', perfis: Array.isArray(conta.perfis) ? [...conta.perfis] : [] },
    obras: obras.map((x) => ({
      id: x.id, nome: x.nome || '', tipo: x.tipo || null, uf: x.uf || null, cidade: x.cidade || null, titular: x.titular || null,
      exemplo: x.exemplo === true, pacote: x.pacote === true, removido: x.removido === true, criadoEm: x.criadoEm || null,
    })),
    membros: membros.map((m) => ({ obra: m.obra, conta: m.conta, papel: m.papel, situacao: m.situacao || null, removido: m.removido === true, criadoEm: m.criadoEm || null })),
  });
}

/** O estado (sigla) do perfil da conta que entrou, ou null: para o preço de referência e para a obra nova. */
export async function ufDoPerfilAgora() {
  if (!sessao.contaAtivaId()) return null;
  return N.ufDoPerfil(await lerPerfil());
}

/**
 * A pessoa viu a pergunta ou a sugestão: guarda no perfil (N.mostrou), numa transação só, para ela não voltar sozinha
 * numa visita nova. Em "ver como", sem conta ou com o perfil desligado, nada. Nunca segura a tela.
 * @param {string} id
 * @param {{seAindaNao?: boolean}} [o] seAindaNao: o redesenho da mesma visita (só conta se nunca contou)
 */
async function guardarQueApareceu(id, { seAindaNao = false } = {}) {
  if (!ligado('perfil') || typeof id !== 'string') return;
  try {
    const perguntas = await carregarPerguntas();
    if (!perguntas) return;
    const agora = tempo.agora();
    await mudarPerfil((p) => N.mostrou(p, id, { agora, perguntas, seAindaNao }));
  } catch (erro) {
    console.warn('Não deu para guardar que a pergunta apareceu:', erro);
  }
}

// ───────────────────────── visto de fato ─────────────────────────
// No máximo uma vez vale para o que a pessoa VIU (achado do fiscal): o cartão desenhado abaixo da dobra, ou atrás da
// barra de baixo, e nunca visto, não conta; a mesma pergunta pode aparecer na visita seguinte. Conta quando o texto do
// cartão (o título) entra inteiro na parte da janela que não fica atrás do cabeçalho do alto (#topo) nem da barra de
// baixo (#barra), ou quando a pessoa toca no cartão ou leva o foco para dentro dele.

/** Quanto tempo quem desenha espera a primeira olhada (aba escondida não segura a tela). */
const ESPERA_DA_PRIMEIRA_OLHADA = 1000;

/** A altura do que fica por cima da página: o cabeçalho que gruda no alto e a barra fixa embaixo (0 se não há). */
function alturaPorCima(id) {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLElement) || el.hidden) return 0;
  const posicao = getComputedStyle(el).position;
  if (posicao !== 'fixed' && posicao !== 'sticky') return 0;
  return Math.max(0, el.getBoundingClientRect().height);
}

/** O título está inteiro à vista, fora do cabeçalho e da barra de baixo? */
function tituloAVista(titulo) {
  if (!titulo.isConnected) return false;
  const r = titulo.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return false;
  const alto = window.innerHeight || document.documentElement.clientHeight || 0;
  const largo = window.innerWidth || document.documentElement.clientWidth || 0;
  return r.top >= alturaPorCima('topo') - 1 && r.bottom <= alto - alturaEmbaixo(alto) + 1 && r.left >= -1 && r.right <= largo + 1;
}

/** Quanto do pé da janela fica coberto: da borda de cima da barra (ou das abas, se estão mais no alto) até o fim. */
function alturaEmbaixo(alto) {
  let topo = alto;
  for (const id of ['barra', 'abas']) {
    if (!alturaPorCima(id)) continue;
    topo = Math.min(topo, document.getElementById(id).getBoundingClientRect().top);
  }
  return Math.max(0, alto - topo);
}

/** Para de olhar o cartão da caixa (outro cartão entrou, a caixa foi limpa). */
function pararDeOlhar(alvo) {
  if (alvo && typeof alvo.__prParar === 'function') alvo.__prParar();
}

/**
 * Olha o cartão até a pessoa vê-lo de fato (IntersectionObserver no título; perto da vista, confere a cada rolagem se ele
 * saiu de trás da barra de baixo) ou tocar nele; aí chama `aoVer`, uma vez, e para. Para também quando o cartão sai da
 * página ou a caixa recebe outro cartão.
 * @returns {Promise<void>} depois da primeira olhada (no máximo ESPERA_DA_PRIMEIRA_OLHADA): com o cartão já à vista,
 *   depois de `aoVer` terminar
 */
function contarQuandoVisto(alvo, cartao, aoVer) {
  pararDeOlhar(alvo);
  let primeira = () => {};
  const esperar = new Promise((resolver) => {
    primeira = resolver;
    setTimeout(resolver, ESPERA_DA_PRIMEIRA_OLHADA);
  });
  const titulo = cartao.querySelector('.pr-texto') || cartao;
  let feito = false;
  let vigia = null;
  let rolando = false;
  let marcado = 0;
  const conferir = () => {
    marcado = 0;
    if (!cartao.isConnected) parar();
    else if (tituloAVista(titulo)) ver();
  };
  const aoRolar = () => {
    if (!marcado) marcado = requestAnimationFrame(conferir);
  };
  const olharRolagem = (sim) => {
    if (sim === rolando) return;
    rolando = sim;
    const fazer = sim ? 'addEventListener' : 'removeEventListener';
    window[fazer]('scroll', aoRolar, { capture: true, passive: true });
    window[fazer]('resize', aoRolar, { passive: true });
  };
  // Tocou no cartão: viu. Tocou numa resposta, em "Agora não", em Usar ou em Não: a resposta fica gravada, que vale mais
  // (nada a contar). O foco só conta quando veio do teclado (no toque, ele chega antes do clique, e gravar no meio do
  // toque podia redesenhar a tela debaixo do dedo).
  const tocou = (evento) => {
    const el = evento.target instanceof Element ? evento.target : null;
    if (el && el.closest('[data-acao^="pr-"], [data-acao^="sg-"]')) parar();
    else ver();
  };
  const focou = (evento) => {
    const el = evento.target instanceof Element ? evento.target : null;
    let doTeclado = false;
    try {
      doTeclado = Boolean(el && el.matches(':focus-visible'));
    } catch {
      doTeclado = false;
    }
    if (doTeclado) ver();
  };
  function parar(depois = null) {
    if (vigia) vigia.disconnect();
    vigia = null;
    olharRolagem(false);
    if (marcado) cancelAnimationFrame(marcado);
    marcado = 0;
    cartao.removeEventListener('click', tocou, true);
    cartao.removeEventListener('focusin', focou, true);
    if (alvo.__prParar === pararAqui) alvo.__prParar = null;
    primeira(depois);
  }
  function pararAqui() {
    parar();
  }
  function ver() {
    if (feito) return;
    feito = true;
    parar(Promise.resolve().then(aoVer).catch(() => {}));
  }
  alvo.__prParar = pararAqui;
  cartao.addEventListener('click', tocou, true);
  cartao.addEventListener('focusin', focou, true);
  if (cartao.contains(document.activeElement)) {
    ver();
  } else if (typeof IntersectionObserver !== 'function') {
    ver(); // navegador sem o vigia: conta ao desenhar, como antes
  } else {
    vigia = new IntersectionObserver((entradas) => {
      if (!cartao.isConnected) {
        parar();
        return;
      }
      const perto = entradas.some((e) => e.isIntersecting);
      olharRolagem(perto && !feito);
      if (perto && tituloAVista(titulo)) ver();
      else primeira(null);
    }, { threshold: [0, 1] });
    vigia.observe(titulo);
  }
  return esperar;
}

/** As obras do aparelho como as regras leem (o nome da obra na linha "Da obra Casa nova."). */
async function obrasParaOsNomes() {
  try {
    return (await dados.listar('obras')).map((o) => ({ id: o.id, nome: o.nome || '' }));
  } catch {
    return [];
  }
}

/**
 * A pergunta (ou a sugestão) que cabe agora neste momento, ou null (N.perguntaDaVez). Olha o perfil inteiro: nunca
 * pergunta o que já sabe, venha de onde vier, nem o que já apareceu numa visita de antes. Em "ver como", sem conta
 * ou com o perfil desligado: null.
 * @param {string} momento 'primeiro-preco' | 'depois-do-resultado' | 'algo-de-profissional' | 'calculadora-sem-medida' | 'tela-inicial'
 * @param {{tem?: {precoPorEstado?: boolean, rotaMedir?: boolean}, apareceu?: string[]|boolean}} [o]
 *   apareceu: os ids já mostrados nesta visita da tela (o redesenho mostra o mesmo cartão de novo); true: nada
 */
export async function qualPergunta(momento, o = {}) {
  if (!ligado('perfil') || sessao.emVerComo() || !sessao.contaAtivaId()) return null;
  const [perguntas, conta, obras] = await Promise.all([carregarPerguntas(), sessao.contaAtiva(), obrasParaOsNomes()]);
  if (!perguntas || !conta) return null;
  return N.perguntaDaVez(conta.perfil, momento, {
    perguntas, tem: { ...(o.tem || {}) }, verComo: sessao.emVerComo(), apareceu: o.apareceu || [], obras, conta: contaParaAsRegras(conta), interruptor: interruptor(),
  }) || null;
}

/** A pergunta seguinte que estava na caixa ainda cabe (N.seguinteCabe)? Em "ver como", sem conta ou desligado: não. */
async function seguinteAindaCabe(id) {
  if (!ligado('perfil') || sessao.emVerComo() || !sessao.contaAtivaId()) return false;
  try {
    const [perguntas, conta] = await Promise.all([carregarPerguntas(), sessao.contaAtiva()]);
    return Boolean(perguntas && conta) && N.seguinteCabe(conta.perfil, id, { perguntas, conta: contaParaAsRegras(conta) });
  } catch {
    return false;
  }
}

// ───────────────────────── a pergunta pronta para desenhar ─────────────────────────

const cumpre = (condicoes, tem) => (Array.isArray(condicoes) ? condicoes : []).every((c) => Object.hasOwn(N.CONDICOES, c) && tem && tem[N.CONDICOES[c]] === true);
const trocarNome = (modelo, valores) => String(modelo).replace(/\{(\w+)\}/g, (tudo, chave) => (Object.hasOwn(valores, chave) ? String(valores[chave]) : tudo));

/**
 * A pergunta do JSON pelo id, no mesmo formato de N.perguntaDaVez (para Meu perfil abrir a pergunta de um campo).
 * A pergunta da entrada ('o-que-fazer') vem só com as respostas que gravam o objetivo, com o nome de Meu perfil.
 * @param {object} perguntas o JSON conferido
 * @param {string} id
 * @param {{tem?: object, semOpcoes?: string[], noPerfil?: boolean}} [o] noPerfil: o texto de Meu perfil, quando a
 *   pergunta tem um (o estado: "Em que estado você está?", e não o da obra)
 */
export function perguntaPronta(perguntas, id, { tem = {}, semOpcoes = [], noPerfil = false } = {}) {
  if (!perguntas) return null;
  const e = perguntas.entrada;
  if (e && e.id === id) {
    const opcoes = e.opcoes
      .filter((op) => op.grava && typeof op.grava.objetivo === 'string')
      .map((op) => ({ id: op.id, rotulo: perguntas.valores.objetivo[op.grava.objetivo] || op.rotulo }));
    return { tipo: 'pergunta', id, campo: e.campo, texto: e.texto, porQue: e.porQue, forma: 'botoes', momento: e.momento, discreta: false, opcoes, agoraNao: perguntas.rotuloAgoraNao, extra: null, entrada: true };
  }
  const q = perguntas.perguntas.find((p) => p.id === id);
  if (!q) return null;
  let todas;
  if (q.opcoes === 'estados') todas = perguntas.estados.map((s) => ({ id: s.sigla, rotulo: trocarNome(q.rotuloDaOpcao || '{nome}', { nome: s.nome, sigla: s.sigla }) }));
  else if (q.opcoes === 'oficios') todas = perguntas.oficios.map((f) => ({ id: f.id, rotulo: f.rotulo }));
  else todas = q.opcoes;
  const opcoes = todas
    .filter((op) => !semOpcoes.includes(op.id) && cumpre(op.soSe, tem))
    .map((op) => (op.sub ? { id: op.id, rotulo: op.rotulo, sub: op.sub } : { id: op.id, rotulo: op.rotulo }));
  return {
    tipo: 'pergunta',
    id: q.id,
    campo: q.campo ?? null,
    texto: noPerfil && typeof q.textoNoPerfil === 'string' ? q.textoNoPerfil : q.texto,
    porQue: q.porQue,
    forma: q.forma,
    momento: q.momento,
    discreta: q.discreta === true,
    opcoes,
    agoraNao: q.agoraNao === false ? null : perguntas.rotuloAgoraNao,
    extra: q.extra && typeof q.extra === 'object' ? { campo: q.extra.campo, rotulo: q.extra.rotulo, maximo: q.extra.maximo, opcional: q.extra.opcional !== false } : null,
  };
}

// ───────────────────────── o componente ─────────────────────────

let contador = 0;

function htmlDaPergunta(q, o) {
  contador += 1;
  const idTitulo = `pr-${contador}`;
  const atual = o.atual === undefined || o.atual === null ? null : String(o.atual);
  const extra = q.extra && q.extra.campo === 'cidade'
    ? campo({ rotulo: q.extra.rotulo, nome: 'cidade', tipo: 'text', maximo: Number(q.extra.maximo) || N.TAMANHO.cidade, completar: 'address-level2', valor: o.cidade || '' })
    : '';
  const marcada = (op) => (atual !== null && op.id === atual ? 'true' : null);
  const corpo = q.forma === 'lista'
    ? html`<ul class="pr-lista" aria-labelledby="${idTitulo}">${q.opcoes.map((op) => html`<li><button class="pr-item" type="button" data-acao="pr-responder" data-opcao="${op.id}"${marcada(op) ? html` aria-current="true"` : ''}>${op.rotulo}</button></li>`)}</ul>`
    : html`<div class="pr-botoes" role="group" aria-labelledby="${idTitulo}">${q.opcoes.map((op) => html`<button class="botao botao-secundario" type="button" data-acao="pr-responder" data-opcao="${op.id}"${marcada(op) ? html` aria-current="true"` : ''}><span>${op.rotulo}${op.sub ? html`<small>${op.sub}</small>` : ''}</span></button>`)}</div>`;
  const agoraNao = q.agoraNao && o.agoraNao !== false ? q.agoraNao : null;
  return html`<section class="pr${q.discreta ? ' pr-discreta' : ''}" data-pergunta-rapida="${q.id}" aria-labelledby="${idTitulo}">
    <h3 class="pr-texto" id="${idTitulo}" tabindex="-1">${q.texto}</h3>
    ${q.porQue ? html`<p class="pr-porque">${q.porQue}</p>` : ''}
    ${extra}
    ${corpo}
    ${q.campo === 'oficio' ? html`<div class="pr-oficio-lista pilha-p" data-pr-oficio-lista>
      <button class="botao botao-secundario botao-largo" type="button" data-acao="pr-oficio-abrir"><span>Não está aqui? Procurar na lista toda</span></button>
      <div data-pr-oficio-seletor hidden></div>
      <p class="campo-erro" data-pr-oficio-erro role="alert" hidden></p>
      <button class="botao botao-primario botao-largo" type="button" data-acao="pr-oficio-usar" hidden><span>Usar esta profissão</span></button>
    </div>` : ''}
    ${agoraNao ? html`<button class="botao botao-texto pr-agora-nao" type="button" data-acao="pr-agora-nao"><span>${agoraNao}</span></button>` : ''}
    ${o.cancelar ? html`<button class="botao botao-texto pr-agora-nao" type="button" data-acao="pr-cancelar"><span>${o.cancelar}</span></button>` : ''}
  </section>`;
}

function limparAlvo(alvo) {
  pararDeOlhar(alvo);
  alvo.replaceChildren();
  alvo.hidden = true;
}

/**
 * Tira o cartão da caixa sem decidir nada (a sugestão continua esperando): para a tela que leva o cartão para outro
 * lugar (a sugestão do estado que sai de baixo dos grupos e vai para junto do resultado da calculadora).
 * @param {HTMLElement} alvo
 */
export function esvaziarCaixa(alvo) {
  if (alvo) limparAlvo(alvo);
}

// ───────────────────────── leitor de tela ─────────────────────────

let anunciador = null;

/**
 * Diz ao leitor de tela, sem tirar o foco de onde a pessoa está, que uma pergunta ou sugestão apareceu (uma região
 * role=status, escondida da vista). A pergunta que aparece sozinha embaixo de um resultado não pega o foco: a pessoa
 * está lendo o resultado; o título dela é anunciado.
 * @param {string} texto
 */
export function anunciar(texto) {
  if (typeof document === 'undefined' || !document.body || typeof texto !== 'string' || !texto) return;
  if (!anunciador || !anunciador.isConnected) {
    anunciador = document.createElement('div');
    anunciador.className = 'so-leitor';
    anunciador.setAttribute('role', 'status');
    anunciador.setAttribute('aria-live', 'polite');
    anunciador.setAttribute('data-pr-anuncio', '');
    document.body.append(anunciador);
  }
  // Esvazia e põe de novo na volta seguinte: o mesmo texto duas vezes também é lido.
  anunciador.textContent = '';
  setTimeout(() => { if (anunciador) anunciador.textContent = texto; }, 60);
}

/**
 * Fechou o cartão com o foco dentro dele: o foco vai para um lugar que fica (não cai no fim da página).
 * `voltarFoco`: o elemento (ou uma função que o devolve); sem ele, o vizinho de cima da caixa (o resultado da
 * calculadora, o título da tela). null: quem chama cuida (Meu perfil, que redesenha a linha).
 */
function devolverFoco(alvo, tinhaFoco, voltarFoco) {
  if (!tinhaFoco || voltarFoco === null) return;
  let el = typeof voltarFoco === 'function' ? voltarFoco() : voltarFoco;
  if (!(el instanceof Element) || !el.isConnected) el = alvo.previousElementSibling || alvo.parentElement;
  if (!(el instanceof HTMLElement) || !el.isConnected) return;
  if (!el.matches('a[href], button, input, select, textarea, [tabindex]')) el.setAttribute('tabindex', '-1');
  focar(el);
}

const focoDentro = (alvo) => typeof document !== 'undefined' && alvo.contains(document.activeElement);

function ligarNoAlvo(alvo, acoes) {
  // Um ouvinte por caixa: a pergunta seguinte (no mesmo cartão) troca só as ações. Os cliques daqui não sobem para
  // as ações da tela de quem chama.
  if (!alvo.__prAcoes) {
    alvo.addEventListener('click', (evento) => {
      const el = evento.target instanceof Element ? evento.target.closest('[data-acao^="pr-"], [data-acao^="sg-"]') : null;
      if (!el || !alvo.contains(el) || el.disabled) return;
      const fn = alvo.__prAcoes && alvo.__prAcoes[el.dataset.acao];
      if (typeof fn !== 'function') return;
      evento.stopPropagation();
      if (alvo.getAttribute('aria-busy') === 'true') return;
      alvo.setAttribute('aria-busy', 'true');
      Promise.resolve()
        .then(() => fn(el, evento))
        .catch((erro) => {
          console.error('Erro na pergunta rápida:', erro);
          aviso('Não deu certo. Tente de novo.', { tipo: 'erro' });
        })
        .finally(() => alvo.removeAttribute('aria-busy'));
    });
  }
  alvo.__prAcoes = acoes;
}

/**
 * Desenha UMA pergunta curta dentro de `alvo` (um elemento vazio da tela de quem chama). Respondeu: grava no perfil
 * (N.responder), faz o que a resposta leva (a pergunta seguinte aparece no mesmo lugar) e some. "Agora não": grava que
 * a pessoa pulou (N.pular; não é perguntada de novo e fica em Meu perfil) e some.
 * @param {HTMLElement} alvo
 * @param {string|object} qual o id da pergunta ('estado', 'para-quem', 'quem-e-voce', 'oficio', 'medidas',
 *   'o-que-fazer') ou a pergunta que N.perguntaDaVez (ou N.responder, em `seguinte`) devolveu
 * @param {{tem?: object, semOpcoes?: string[], focar?: boolean, agoraNao?: boolean, cancelar?: string, atual?: string,
 *   cidade?: string, contar?: boolean, seAindaNao?: boolean, ir?: (rota: string) => void,
 *   aoResponder?: (r: {pergunta: string, opcao: string|null, pulou: boolean, leva: object|null, perfil: object|null,
 *     seguinte: object|null}) => void,
 *   aoTerminar?: () => void}} [o]
 *   agoraNao: false esconde "Agora não"; cancelar: rótulo de um botão que só fecha (Meu perfil); atual: a opção que
 *   o perfil já tem (marcada); cidade: o valor do campo da cidade; contar: guarda no perfil que a pergunta apareceu
 *   quando a pessoa a vê de fato (não volta numa visita nova; perguntarNaHora liga sozinho); seAindaNao: com contar,
 *   o redesenho da mesma visita (só conta se nunca contou); noPerfil: o texto de Meu
 *   perfil (perguntaPronta); voltarFoco: para onde o foco vai quando o cartão fecha com o foco dentro (o elemento, ou
 *   uma função; sem ele, o vizinho de cima da caixa; null: quem chama cuida); aoResponder recebe em `seguinte` a
 *   pergunta que vem em seguida no mesmo cartão (ou null): a tela que se redesenha guarda e passa em `emCurso` a
 *   perguntarNaHora, para o cartão não sumir no meio da resposta
 * @returns {Promise<boolean>} true se a pergunta foi desenhada (com contar, depois da primeira olhada: se o cartão já
 *   estava à vista, já ficou gravado)
 */
export async function mostrarPergunta(alvo, qual, o = {}) {
  if (!alvo || sessao.emVerComo()) return false;
  garantirEstilo();
  const perguntas = await carregarPerguntas();
  if (!perguntas) return false;
  const q = typeof qual === 'string' ? perguntaPronta(perguntas, qual, { tem: o.tem, semOpcoes: o.semOpcoes, noPerfil: o.noPerfil === true }) : qual;
  if (!q || q.tipo !== 'pergunta' || !Array.isArray(q.opcoes) || !q.opcoes.length) return false;
  const daEntrada = q.id === perguntas.entrada.id;
  pararDeOlhar(alvo);
  alvo.hidden = false;
  alvo.innerHTML = htmlDaPergunta(q, o).toString();
  if (o.focar) focar(alvo.querySelector('.pr-texto'));

  const terminar = () => {
    const tinhaFoco = focoDentro(alvo);
    limparAlvo(alvo);
    devolverFoco(alvo, tinhaFoco, o.voltarFoco);
    if (typeof o.aoTerminar === 'function') o.aoTerminar();
  };
  // O ofício: a lista grande (dados/profissoes.json, qualquer serviço) e "Outra: escrever a minha", lidas só quando a
  // pessoa pede ("Não está aqui? Procurar na lista toda").
  let lerOficio = () => '';
  async function abrirListaDoOficio() {
    const caixa = alvo.querySelector('[data-pr-oficio-seletor]');
    const abrir = alvo.querySelector('[data-acao="pr-oficio-abrir"]');
    if (!caixa || caixa.dataset.pronta) return;
    caixa.hidden = false;
    caixa.innerHTML = html`<p class="mudo pequeno">Abrindo a lista...</p>`.toString();
    let lista = null;
    let E = null;
    let P = null;
    try {
      const [rede, e, p] = await Promise.all([import('../servicos/rede.js'), import('./escolher-profissao.js'), import('../nucleo/profissoes.js')]);
      lista = await rede.listaDeProfissoes();
      E = e;
      P = p;
    } catch {
      if (caixa.isConnected) caixa.innerHTML = html`<p class="mudo pequeno">A lista toda não abriu agora. Escolha acima ou tente de novo.</p>`.toString();
      return;
    }
    if (!caixa.isConnected) return;
    caixa.dataset.pronta = 'sim';
    if (abrir) abrir.hidden = true;
    const atual = o.atual === undefined || o.atual === null ? '' : String(o.atual);
    const rapidas = new Set(q.opcoes.map((op) => op.id));
    const ehId = /^[a-z0-9-]{1,40}$/.test(atual);
    caixa.innerHTML = E.seletorDeProfissao(lista, {
      nome: 'oficio-lista',
      rotulo: 'Procure a sua profissão',
      escolhida: ehId && !rapidas.has(atual) ? atual : null,
      outra: atual && !ehId ? atual : '',
    }).toString();
    const usar = alvo.querySelector('[data-acao="pr-oficio-usar"]');
    let escolha = { profissao: null, outra: '' };
    const marcada = caixa.querySelector('input[type="radio"]:checked');
    if (marcada) escolha = marcada.value === E.VALOR_DA_OUTRA ? { profissao: null, outra: atual } : { profissao: marcada.value, outra: '' };
    if (usar) usar.hidden = !marcada;
    lerOficio = () => escolha.profissao || P.limparOutraProfissao(escolha.outra);
    E.ligarSeletor(caixa, lista, {
      aoMudar: (e) => {
        escolha = e;
        if (usar) usar.hidden = !(e.profissao || e.outra.trim());
      },
    });
    const busca = caixa.querySelector('[data-escprof-busca]');
    if (busca) focar(busca);
  }

  // O ofício guardado que não está entre os de um toque (da lista grande ou escrito): a lista já abre com ele.
  if (q.campo === 'oficio' && o.atual && !q.opcoes.some((op) => op.id === String(o.atual))) abrirListaDoOficio();

  async function responderCom(opcao) {
    const entrada = alvo.querySelector('input[name=cidade]');
    const extra = entrada ? { cidade: entrada.value } : undefined;
    const agora = tempo.agora();
    let r = null;
    const perfil = await mudarPerfil((p) => {
      r = N.responder(p, q.id, opcao, { agora, perguntas, extra, tem: o.tem || {} });
      return r.perfil;
    });
    const leva = r && r.leva ? r.leva : null;
    const seguinte = r && r.seguinte ? r.seguinte : null;
    if (typeof o.aoResponder === 'function') o.aoResponder({ pergunta: q.id, opcao, pulou: false, leva, perfil, seguinte });
    // A pergunta seguinte da mesma resposta (o ofício depois de "Profissional"; "Quem é você?" depois de "Para um
    // cliente"), no mesmo lugar, se o perfil ainda não sabe (N.responder já conferiu).
    if (r && r.seguinte) {
      const mostrou = await mostrarPergunta(alvo, r.seguinte, { ...o, atual: null, semOpcoes: undefined, focar: true, contar: false });
      if (mostrou) return;
    }
    terminar();
    if (!daEntrada && leva && typeof leva.rota === 'string' && /^[a-z0-9-]+$/.test(leva.rota)) {
      const ir = typeof o.ir === 'function' ? o.ir : (rota) => { location.hash = `#${rota}`; };
      ir(leva.rota);
    }
  }

  ligarNoAlvo(alvo, {
    'pr-responder': (el) => responderCom(el.dataset.opcao),
    'pr-oficio-abrir': () => abrirListaDoOficio(),
    'pr-oficio-usar': async () => {
      const valor = lerOficio();
      const erro = alvo.querySelector('[data-pr-oficio-erro]');
      if (!valor || valor.length < 2) {
        if (erro) {
          erro.textContent = 'Escolha uma profissão da lista ou escreva a sua (2 letras ou mais).';
          erro.hidden = false;
        }
        return;
      }
      await responderCom(valor);
    },
    'pr-agora-nao': async () => {
      const agora = tempo.agora();
      const perfil = await mudarPerfil((p) => N.pular(p, q.id, { agora, perguntas }));
      if (typeof o.aoResponder === 'function') o.aoResponder({ pergunta: q.id, opcao: null, pulou: true, leva: null, perfil, seguinte: null });
      terminar();
    },
    'pr-cancelar': () => terminar(),
  });
  // Já ligada (um toque logo em seguida vale): fica gravado que apareceu quando a pessoa vê o cartão de fato.
  const cartao = alvo.querySelector('[data-pergunta-rapida]');
  if (o.contar === true && cartao) await contarQuandoVisto(alvo, cartao, () => guardarQueApareceu(q.id, { seAindaNao: o.seAindaNao === true }));
  return true;
}

/**
 * Desenha a sugestão de um toque ("Usar MG como seu estado?", com a linha "Da obra Casa nova.") dentro de `alvo`.
 * Usar: o valor entra no perfil, confirmado (N.decidirSugestao); Não: não volta, nem de outra obra.
 * @param {HTMLElement} alvo
 * @param {{tipo: 'sugestao', id: string, texto: string, linha?: string, opcoes: {id: 'usar'|'nao', rotulo: string}[]}} sugestao
 *   a que N.perguntaDaVez, N.completarPeloUso (avisar) ou N.oQueFalta devolveu
 * @param {{focar?: boolean, compacta?: boolean, contar?: boolean, seAindaNao?: boolean, voltarFoco?: Element|Function|null,
 *   noResultado?: boolean, aoDecidir?: (r: {sugestao: string, usou: boolean, perfil: object|null}) => void}} [o]
 *   noResultado: junto do resultado da calculadora, com o texto curto do JSON (textoNoResultado: "É em MG?");
 *   compacta: sem a moldura (na linha de Meu perfil); contar: guarda no perfil que a sugestão apareceu quando a pessoa
 *   a vê de fato (no máximo uma vez; perguntarNaHora liga sozinho; quem mostra na hora a sugestão que avisar devolveu
 *   passa contar: true; Meu perfil, onde ela fica para quando a pessoa quiser, não conta); seAindaNao: o redesenho da
 *   mesma visita (só conta se nunca contou)
 * @returns {Promise<boolean>}
 */
export async function mostrarSugestao(alvo, sugestao, o = {}) {
  if (!alvo || !sugestao || sugestao.tipo !== 'sugestao' || !sugestao.texto || sessao.emVerComo()) return false;
  garantirEstilo();
  const perguntas = await carregarPerguntas();
  if (!perguntas) return false;
  const rotulo = (id, padrao) => ((sugestao.opcoes || []).find((op) => op.id === id) || { rotulo: padrao }).rotulo;
  // Junto do resultado da calculadora, a pergunta curta do JSON ("É em MG?"): o resultado logo acima já diz o resto.
  const def = o.noResultado === true ? (perguntas.sugestoes || []).find((s) => s && s.id === sugestao.id) : null;
  const curto = def && typeof def.textoNoResultado === 'string' && typeof sugestao.valor === 'string'
    ? def.textoNoResultado.replace(/\{uf\}/g, sugestao.valor) : '';
  const texto = curto || sugestao.texto;
  contador += 1;
  const idTitulo = `sg-${contador}`;
  pararDeOlhar(alvo);
  alvo.hidden = false;
  alvo.innerHTML = html`<section class="pr pr-discreta${o.compacta ? ' pr-compacta' : ''}" data-sugestao="${sugestao.id}"${curto ? cru(' data-no-resultado') : ''} aria-labelledby="${idTitulo}">
    <h3 class="pr-texto" id="${idTitulo}" tabindex="-1">${texto}</h3>
    ${sugestao.linha ? html`<p class="sg-linha">${sugestao.linha}</p>` : ''}
    <div class="pr-lado">
      ${botao({ rotulo: rotulo('usar', 'Sim'), acao: 'sg-usar', tipo: 'secundario' })}
      ${botao({ rotulo: rotulo('nao', 'Não'), acao: 'sg-nao', tipo: 'secundario' })}
    </div>
  </section>`.toString();
  if (o.focar) focar(alvo.querySelector('.pr-texto'));
  const decidir = async (usar) => {
    const agora = tempo.agora();
    const perfil = await mudarPerfil((p) => N.decidirSugestao(p, sugestao.id, usar, { agora, perguntas }));
    const tinhaFoco = focoDentro(alvo);
    limparAlvo(alvo);
    devolverFoco(alvo, tinhaFoco, o.voltarFoco);
    if (typeof o.aoDecidir === 'function') o.aoDecidir({ sugestao: sugestao.id, usou: usar, perfil });
  };
  ligarNoAlvo(alvo, {
    'sg-usar': () => decidir(true),
    'sg-nao': () => decidir(false),
  });
  const cartao = alvo.querySelector('[data-sugestao]');
  if (o.contar === true && cartao) await contarQuandoVisto(alvo, cartao, () => guardarQueApareceu(sugestao.id, { seAindaNao: o.seAindaNao === true }));
  return true;
}

/**
 * O que as outras telas chamam: decide (N.perguntaDaVez) e desenha em `alvo` a pergunta ou a sugestão que cabe neste
 * momento. Nada cabe: a caixa fica vazia e escondida.
 * No máximo uma vez: quando a pessoa vê o cartão de fato (o texto inteiro dentro da janela, fora do cabeçalho e da
 * barra de baixo, ou um toque nele), fica gravado no perfil que ele apareceu (N.mostrou, numa transação só). Se ela
 * não tocar em nada e voltar à tela depois (outra visita, ou fechar e abrir o app), ele não aparece de novo; fica em
 * "O que falta" de Meu perfil. Desenhado abaixo da dobra e nunca visto: não conta, e pode aparecer na visita seguinte.
 * Redesenhar a mesma tela com `apareceu: [id]` mostra o mesmo cartão de novo, sem contar outra vez (só conta se ainda
 * não tinha contado: o cartão que só agora entrou na vista).
 * Leitor de tela: o cartão que aparece sozinho não pega o foco (a pessoa está lendo o resultado); o título dele é
 * anunciado (anunciar, role=status). Com focar: true, o foco vai para o título. Fechou com o foco dentro: o foco
 * volta para `voltarFoco` (ou para o vizinho de cima da caixa).
 * @param {HTMLElement} alvo a caixa, já na página (fora dela, nada aparece)
 * @param {string} momento
 * @param {{tem?: object, apareceu?: string[]|boolean, emCurso?: object|null, ir?: Function, aoResponder?: Function,
 *   aoDecidir?: Function, aoTerminar?: Function}} [o] emCurso: a pergunta seguinte que estava nesta caixa quando a
 *   tela foi redesenhada (o `seguinte` que aoResponder recebeu); ela volta no lugar enquanto ainda cabe
 * @returns {Promise<null|{tipo: 'pergunta'|'sugestao', id: string}>} o que apareceu (quem chama guarda o id em
 *   `apareceu` para os redesenhos da mesma visita)
 */
export async function perguntarNaHora(alvo, momento, o = {}) {
  if (!alvo) return null;
  // A pergunta seguinte que estava na caixa (o ofício depois de "Profissional da construção"), quando a tela foi
  // redesenhada no meio da resposta: volta no mesmo lugar enquanto ainda cabe (a seguinte não conta como vista). O foco
  // estava nela (ela aparece com o foco no título); se ele se perdeu no redesenho, volta para o título.
  const emCurso = o.emCurso && typeof o.emCurso === 'object' && o.emCurso.tipo === 'pergunta' && typeof o.emCurso.id === 'string' ? o.emCurso : null;
  if (emCurso && await seguinteAindaCabe(emCurso.id)) {
    if (!alvo.isConnected) {
      limparAlvo(alvo);
      return null;
    }
    const semFoco = !document.activeElement || document.activeElement === document.body;
    if (await mostrarPergunta(alvo, emCurso, { ...o, contar: false, focar: o.focar === true || semFoco })) return { tipo: 'pergunta', id: emCurso.id };
  }
  let vez = null;
  try {
    vez = await qualPergunta(momento, o);
  } catch (erro) {
    console.warn('Não deu para ver a pergunta da vez:', erro);
    vez = null;
  }
  // A pessoa já saiu da tela enquanto as regras liam o perfil: nada aparece (nem conta como vista).
  if (!vez || !alvo.isConnected) {
    limparAlvo(alvo);
    return null;
  }
  const nestaVisita = Array.isArray(o.apareceu) && o.apareceu.includes(vez.id);
  // Conta quando a pessoa vê o cartão de fato; no redesenho da mesma visita, só se ainda não tinha contado (o cartão que
  // ficou fora da vista e só agora entrou nela).
  const opcoes = { ...o, contar: true, seAindaNao: nestaVisita };
  const mostrou = vez.tipo === 'sugestao' ? await mostrarSugestao(alvo, vez, opcoes) : await mostrarPergunta(alvo, vez, opcoes);
  if (!mostrou) return null;
  // Apareceu sozinha: o título vai para o leitor de tela (o foco fica onde a pessoa está, salvo focar: true). No
  // redesenho da mesma visita não é anunciada de novo.
  if (!o.focar && !nestaVisita) anunciar(vez.texto);
  return { tipo: vez.tipo === 'sugestao' ? 'sugestao' : 'pergunta', id: vez.id };
}
