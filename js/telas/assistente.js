// Assistente de dúvidas (pedido do dono, 06/12/2026): a pessoa toca no botão de dúvida ao lado de um campo ou de uma
// função e cai aqui, JÁ NO ASSUNTO daquele campo.
//
// Endereço: #assistente?sobre=<chave>&volta=<rota> (a chave é a do banco de respostas, dados/ajuda.json; volta é a
// tela de onde a pessoa veio). Também #assistente-<chave> e #assistente (sem assunto: a lista dos assuntos com
// busca). Sem "volta" no endereço, vale a última tela fora do assistente desta visita; sem nada, o início.
//
// Na tela, nesta ordem: o assunto; a resposta curta do app (funciona sem internet); "Ir para lá" quando a resposta
// aponta uma função que a pessoa abre agora (nunca o próprio assistente nem a tela de onde ela veio); as perguntas comuns (tocar mostra a resposta); o campo de escrever ou
// falar a dúvida (js/telas/voz.js); "Perguntar à IA" só com a IA ligada (dentro do Claude ou, depois da junção, pelo
// servidor), com a linha de privacidade; sem IA, a linha "A IA está desligada. Esta é a resposta do próprio app." e a
// busca no próprio app; a conversa desta visita (a resposta da IA já conferida, com a marca da IA e a nota do que a
// conferência tirou); "Voltar para onde eu estava".
//
// A IA EXPLICA, não sugere: preço, conta, recomendação e decisão são do app (js/servicos/assistente.js e
// js/nucleo/assistente-validar.js). Todo texto de dado e toda resposta da IA entram como TEXTO (html`` escapa).
// Nada é gravado no banco: a conversa e o que está escrito no campo ficam só na memória desta visita.

import { ASSISTENTE, ASSISTENTE_E_IA, ASSISTENTE_LEMA } from '../marca.js';
import * as ajuda from '../nucleo/ajuda.js';
import * as assistente from '../servicos/assistente.js';
import * as bases from '../bases.js';
import { rotaDoPapel } from '../app.js';
import { rotaNaFase } from '../nucleo/fase.js';
import { novidadeLigada } from '../perfil.js';
import { COMANDOS, comandoDaChave } from '../comandos.js';
import { html, botao, nota, icone, lista, aviso } from '../ui.js';
import { campoComVoz } from './voz.js';
import { linhaDePrivacidade, marcaLidoPelaIA, pensandoEm, avisoDaIA, garantirEstilo as garantirEstiloDaIA } from './ia-selo.js';
import { contextoDosGrupos, destinoDaFuncao, gruposVisiveis } from './grupo.js';
import { nomesDasPessoasDaConta } from './compras/pedidos.js';
import { entradaGuardada, abrirCalculadoraRecolhida } from './inicio/calculadora.js';
import { DESTINOS_SO_DO_APP } from '../nucleo/assistente-validar.js';

/** Textos da tela (um lugar só). */
export const TEXTOS = Object.freeze({
  titulo: ASSISTENTE,
  sobre: 'Dúvida sobre',
  doApp: 'Resposta do app',
  quemE: ASSISTENTE_E_IA,
  lema: ASSISTENTE_LEMA,
  orientacao: ajuda.ORIENTACAO_GERAL,
  fontes: 'De onde veio',
  lidaEm: 'lida em',
  peloResumoDaBusca: 'pelo resumo da busca',
  comuns: 'Perguntas comuns',
  irPara: 'Ir para lá',
  abre: 'Abre:',
  suaDuvida: 'Sua dúvida',
  exemploDaDuvida: 'Escreva ou fale do seu jeito',
  perguntarIA: `Perguntar ao ${ASSISTENTE}`,
  procurar: 'Procurar no app',
  semIA: assistente.TEXTOS_DO_ASSISTENTE.semIA,
  semInternet: assistente.TEXTOS_DO_ASSISTENTE.semInternet,
  valeOApp: 'Esta é a resposta do próprio app.',
  voceperguntou: 'Você perguntou',
  explicouIA: assistente.TEXTOS_DO_ASSISTENTE.explicadoPelaIA,
  naoServiu: assistente.TEXTOS_DO_ASSISTENTE.naoServiu,
  achouNoApp: 'Achei no app:',
  verAssuntos: 'Ver todos os assuntos',
  vejaTambem: 'Veja também',
  voltar: 'Voltar para onde eu estava',
  assuntos: 'Assuntos',
  buscar: 'Procure a sua dúvida',
  exemploDaBusca: 'Ex.: medir a parede, só a área de lazer',
  nadaNaBusca: 'Nada com essas palavras. Tente outras ou veja a lista.',
  semAssunto: 'Não achei esse assunto.',
  semBanco: 'Não deu para abrir as respostas do app agora. Feche e abra o app de novo.',
});

/**
 * Conferência de 07/12 (caso real): "Ir para lá" de quem quer só um pedaço caía na calculadora com Casa marcada e em
 * foco, a mesma tela que confundiu a pessoa. Destes assuntos, o foco vai para um botão da calculadora e um aviso de
 * uma linha, que some sozinho, diz o próximo passo. Junção do MVP, etapa B: com o caminho "Só uma área" ligado, o foco
 * vai para o botão dele (acao: o data-acao do botão; tipo: a chave de ATALHOS_DE_TIPO, js/nucleo/calculadora.js).
 */
export const FOCO_NA_CALCULADORA = Object.freeze({
  'so-area-de-lazer': Object.freeze({ acao: 'calc-so-uma-area', dica: 'Toque em Só uma área e diga qual área é.' }),
  'calc-so-uma-area': Object.freeze({ acao: 'calc-so-uma-area', dica: 'Toque em Só uma área e diga qual área é.' }),
});
const DURACAO_DA_DICA_MS = 6000;

const ESTILO = new URL('../../css/assistente.css', import.meta.url).href;
const CHAVE = /^[a-z0-9][a-z0-9-]{0,59}$/;
const ROTA = /^[a-z0-9][a-z0-9-]{0,119}$/;
const ESPERA_DA_BUSCA_MS = 200;
const ACHADOS_MAXIMOS = 5;

/** Garante o css/assistente.css na página (uma vez). Enquanto o index.html não tiver o link, esta função põe. */
export function garantirEstilo() {
  garantirEstiloDaIA();
  if (typeof document === 'undefined' || !document.head) return;
  if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === ESTILO)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ESTILO;
  link.setAttribute('data-assistente-estilo', '');
  document.head.append(link);
}

// ───────────────────────── o banco de respostas (dados/ajuda.json, js/nucleo/ajuda.js) ─────────────────────────

const ARQUIVO_DO_BANCO = new URL('../../dados/ajuda.json', import.meta.url).href;
let bancoGuardado = null; // a leitura de dados/ajuda.json, uma vez por visita (o service worker guarda para sem internet)

/**
 * O banco sem os assuntos de uma novidade desligada (campo `novidade` do assunto: hoje, "estimativaPrimeiro"). Com a
 * novidade desligada o Seu Zé não fala de tela que este app não tem.
 */
function soOQueEsteAppTem(json) {
  if (!json || typeof json !== 'object' || !Array.isArray(json.assuntos)) return json;
  return { ...json, assuntos: json.assuntos.filter((a) => !a || typeof a.novidade !== 'string' || novidadeLigada(a.novidade)) };
}

/** O banco de respostas já conferido (prepararBanco). Se não deu para ler, tenta de novo na próxima vez. */
function lerBanco() {
  if (!bancoGuardado) {
    bancoGuardado = fetch(ARQUIVO_DO_BANCO)
      .then((resposta) => {
        if (!resposta.ok) throw new Error('não deu para ler dados/ajuda.json');
        return resposta.json();
      })
      .then((json) => ajuda.prepararBanco(soOQueEsteAppTem(json)))
      .catch((erro) => {
        bancoGuardado = null;
        throw erro;
      });
  }
  return bancoGuardado;
}

/** O assunto pronto para a tela (o texto de depoisDaJuncao já escolhido por ajudaDe), ou null. */
function assuntoDaChave(chave, banco) {
  try {
    return ajuda.ajudaDe(chave, banco) || null;
  } catch {
    return null;
  }
}

/**
 * O símbolo de cada assunto (tela mais visual, 12/12/2026): decorativo, ao lado do título. Assunto novo do banco sem
 * símbolo aqui fica com o "i" de sempre.
 */
const ICONE_DO_ASSUNTO = Object.freeze({
  'so-area-de-lazer': 'tipoGourmet', 'calc-tipo': 'tipoCasa', 'calc-medidas': 'trena', 'calc-terreno': 'tipoArea',
  'calc-padrao': 'arquitetura', 'calc-comodos': 'camaArrumada', 'calc-lazer': 'tipoPiscina', 'calc-so-uma-area': 'plantaComRegua',
  'calc-casa-existente': 'chaveDaCasa', 'frase-da-obra': 'balao', 'calc-resultado': 'calculadora', 'orcamento-previo': 'orcamentoPedido',
  'so-o-profissional': 'capacete', 'preco-origem': 'moeda', 'medir-foto': 'fotoComMedida', 'medir-trena': 'trena',
  'medir-parede': 'esquadro', 'medir-piso': 'plantaComRegua', 'medir-lazer': 'tipoPiscina', 'medir-terreno': 'tipoArea',
  tijolos: 'tijolos', compras: 'sacoDeCimento', 'material-do-mes': 'caixaDePapelao', equipe: 'turma', fotos: 'camera',
  fechamento: 'folhinha', assistente: 'balaoPergunta',
  // orientação geral e iniciante (pedido do dono, 19/12/2026)
  'documentos-da-obra': 'pasta', 'alvara-e-habite-se': 'carimbo', 'cno-e-inss-da-obra': 'notaComClipe', 'iss-e-nota-fiscal': 'notaFiscal',
  'entulho-e-cacamba': 'carrinhoDeMao', 'licenca-ambiental-e-arvore': 'folha', 'engenheiro-e-arquiteto': 'capacete',
  'tecnico-e-oficios': 'caixaDeFerramentas', 'medidas-basicas': 'trena', 'largura-comprimento-altura': 'plantaComRegua',
  'ferramentas-basicas': 'martelo',
});

function iconeDoAssunto(chave) {
  return Object.hasOwn(ICONE_DO_ASSUNTO, chave) ? ICONE_DO_ASSUNTO[chave] : 'info';
}

/** Todos os assuntos, na ordem do banco: [{chave, titulo}]. */
function todosOsAssuntos(banco) {
  try {
    return ajuda.assuntos(banco) || [];
  } catch {
    return [];
  }
}

/** Os assuntos que a frase da pessoa pede (os mais certos primeiro): [{chave, titulo}]. */
function procurarAssuntos(texto, banco) {
  try {
    const r = ajuda.procurar(texto, banco);
    return (Array.isArray(r) ? r : []).filter((a) => a && typeof a.chave === 'string' && typeof a.titulo === 'string');
  } catch {
    return [];
  }
}

/** As perguntas comuns do assunto. */
function perguntasDo(assunto) {
  return (Array.isArray(assunto.perguntas) ? assunto.perguntas : [])
    .filter((p) => p && typeof p.pergunta === 'string' && typeof p.resposta === 'string');
}

// ───────────────────────── endereço e volta ─────────────────────────

let ultimaFora = ''; // a última tela fora do assistente desta visita (de assunto em assunto, ela não muda)
const contextoLevado = { sobre: '', valores: null }; // o que a tela de origem mandou junto (prepararDuvida)

function rotaDoUrl(url) {
  const i = String(url || '').indexOf('#');
  return i < 0 ? '' : String(url).slice(i + 1).split('?')[0];
}

if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', (evento) => {
    const antes = rotaDoUrl(evento.oldURL);
    if (antes && ROTA.test(antes) && !antes.startsWith('assistente')) ultimaFora = antes;
  });
}

/**
 * Lê o assunto e a volta do endereço ("assistente?sobre=area&volta=inicio" ou "assistente-area"). O que não tem cara
 * de chave ou de rota fica vazio.
 * @param {string} hash o location.hash (com ou sem "#")
 * @param {string} [doCaminho] a chave que veio no caminho ("assistente-<chave>")
 * @returns {{sobre: string, volta: string}}
 */
export function lerEndereco(hash, doCaminho = '') {
  const texto = String(hash ?? '').replace(/^#/, '');
  const i = texto.indexOf('?');
  let params;
  try {
    params = new URLSearchParams(i >= 0 ? texto.slice(i + 1) : '');
  } catch {
    params = new URLSearchParams('');
  }
  const sobre = params.get('sobre') || doCaminho || '';
  const volta = params.get('volta') || '';
  return {
    sobre: CHAVE.test(sobre) ? sobre : '',
    volta: ROTA.test(volta) && !volta.startsWith('assistente') ? volta : '',
  };
}

/**
 * O endereço do assistente (sem o "#"): "assistente?sobre=<chave>&volta=<rota>". Chave ou rota estranha fica de fora.
 * @param {string} [sobre]
 * @param {string} [volta]
 */
export function enderecoDoAssistente(sobre = '', volta = '') {
  const partes = [];
  if (CHAVE.test(String(sobre))) partes.push(`sobre=${sobre}`);
  if (ROTA.test(String(volta)) && !String(volta).startsWith('assistente')) partes.push(`volta=${volta}`);
  return partes.length ? `assistente?${partes.join('&')}` : 'assistente';
}

/**
 * A tela de origem pode mandar junto o mínimo do que a pessoa está preenchendo (o tipo de obra, a medida), antes de
 * abrir o assistente. Fica só na memória; vai para a IA só pelo filtro do assunto (contextoParaIA).
 * @param {{sobre: string, valores?: object}} o
 */
export function prepararDuvida(o = {}) {
  contextoLevado.sobre = CHAVE.test(String(o.sobre || '')) ? o.sobre : '';
  contextoLevado.valores = o.valores && typeof o.valores === 'object' ? { ...o.valores } : null;
}

// A pergunta que veio da barra de baixo sem assunto achado (prepararBusca): a lista de assuntos abre com ela na busca.
let buscaLevada = '';

/**
 * A pergunta da barra de baixo, sem obra (achado da conferência da etapa B: "como meço a área?" parava em "Escolha a
 * obra antes"): o assunto que ela pede, para a barra abrir o assistente nele. Sem assunto, null (a barra decide).
 * @param {string} texto a frase da pessoa (só a busca local nos assuntos do app; nada sai do aparelho)
 * @returns {Promise<string|null>} a chave do assunto
 */
export async function assuntoDaPergunta(texto) {
  try {
    const achados = procurarAssuntos(String(texto ?? '').slice(0, ajuda.DUVIDA_MAXIMA), await lerBanco());
    return achados.length ? achados[0].chave : null;
  } catch {
    return null;
  }
}

/**
 * A lista de assuntos abre uma vez com esta busca já feita (a pergunta da barra que nenhum assunto pegou sozinha).
 * Só na memória.
 * @param {string} texto
 */
export function prepararBusca(texto) {
  buscaLevada = String(texto ?? '').trim().slice(0, 120);
}

/**
 * A tela para onde "Voltar para onde eu estava" leva: a volta do endereço; sem ela, a última tela fora do assistente
 * desta visita (a de onde a pessoa veio agora, mesmo que antes tenha vindo de outra por um link com volta); sem
 * nenhuma, o início.
 */
function destinoDaVolta(volta, c) {
  const existe = (rota) => Boolean(rota) && c.defs.some((d) => d.padrao.test(rota)) && !rota.startsWith('assistente');
  for (const rota of [volta, ultimaFora]) if (existe(rota)) return rota;
  return 'inicio';
}

// ───────────────────────── "Ir para lá" ─────────────────────────

/**
 * Para onde o "Ir para lá" leva AGORA: a chave de uma função do índice (js/comandos.js), pela mesma regra das telas
 * dos grupos (só o que o papel da pessoa abre), ou um destino do banco de respostas que já chegou ("medir": "Medir
 * pela foto", quando a junção liga). null quando a pessoa não abre ou a tela ainda não existe neste app.
 * @returns {{rota: string, nome: string, calculadora?: boolean}|null}
 */
function destinoDoIrPara(chave, c, banco) {
  const destino = destinoSemOAssistente(chave, c, banco);
  // O assistente não é lugar para onde a resposta leva (conferência de 07/12: "Abre: Como fazer só a área de lazer").
  return destino && !String(destino.rota).startsWith('assistente') ? destino : null;
}

function destinoSemOAssistente(chave, c, banco) {
  if (typeof chave !== 'string' || !chave) return null;
  const comando = comandoDaChave(chave);
  if (comando) {
    if (String(comando.rota || '').startsWith('assistente')) return null;
    const nome = comando.nome;
    if (comando.tipo === 'grupo') return gruposVisiveis(c).some((g) => `grupo-${g.chave}` === comando.chave) ? { rota: comando.rota, nome } : null;
    if (comando.especial === 'trocar') return c.defs.some((d) => d.padrao.test('obras')) ? { rota: 'obras', nome: 'Minhas obras' } : null;
    if (comando.especial === 'resumo') return c.daObra && c.daObra.obra ? { rota: `obra-${c.daObra.obra.id}`, nome } : null;
    if (comando.especial === 'calculadora') return c.criaObra ? { rota: 'inicio', nome, calculadora: true } : null;
    let d = destinoDaFuncao({ ...comando, id: comando.chave }, c);
    let quem = comando;
    if (!d && comando.alternativa) {
      quem = comandoDaChave(comando.alternativa);
      d = quem ? destinoDaFuncao({ ...quem, id: quem.chave }, c) : null;
    }
    if (!d) return null;
    if (d.acao === 'exemplo') return { rota: `grupo-${quem.grupo}`, nome: quem.nome };
    return d.rota ? { rota: d.rota, nome: d.nome || quem.nome } : null;
  }
  let destino = null;
  try {
    destino = banco ? ajuda.destinoDe(chave, banco) : null;
  } catch {
    destino = null;
  }
  if (!destino || typeof destino.endereco !== 'string') return null;
  let rota = destino.endereco;
  if (rota.includes('{obra}')) {
    if (!c.daObra || !c.daObra.obra) return null;
    rota = rota.replace('{obra}', c.daObra.obra.id);
  }
  if (!ROTA.test(rota) || rota.startsWith('assistente')) return null;
  const def = c.defs.find((d) => d.padrao.test(rota));
  if (!def) return null;
  // Estimativa primeiro (js/nucleo/fase.js): na estimativa, a resposta não leva às telas da obra em andamento.
  if (/^obra-/.test(rota) && !(c.daObra && rota.startsWith(`obra-${c.daObra.obra.id}`) && rotaDoPapel(def, c.daObra.papel) && rotaNaFase(rota, c.daObra.obra))) return null;
  return { rota, nome: destino.nome || def.titulo || '' };
}

/**
 * A lista fechada que vai para a IA (o "Ir para lá" que ela pode dizer): as funções do índice que a pessoa abre agora
 * e os destinos do banco que já chegaram. Fiscal, 07/12: compra (Tijolos, planos), dados do aparelho (Configurações,
 * onde fica "Apagar os dados"), fechar a obra e falar com profissional não vão (DESTINOS_SO_DO_APP): só o app mostra.
 */
function funcoesQueAbre(c, banco) {
  const saida = [];
  for (const comando of COMANDOS) {
    // O próprio assistente ("Tirar dúvida" e as dúvidas da barra, rota assistente-…) não é lugar para onde a resposta
    // leva.
    if (comando.tipo === 'grupo' || String(comando.rota || '').startsWith('assistente')) continue;
    if (DESTINOS_SO_DO_APP.includes(comando.chave)) continue;
    // O espaço da Comunidade é à parte (foraDosGrupos): a resposta da IA não leva até ele nem recebe o nome dele.
    if (comando.foraDosGrupos) continue;
    if (destinoDoIrPara(comando.chave, c, banco)) saida.push({ chave: comando.chave, nome: comando.nome });
  }
  for (const [chave, d] of Object.entries((banco && banco.destinos) || {})) {
    if (DESTINOS_SO_DO_APP.includes(chave)) continue;
    if (!saida.some((f) => f.chave === chave) && destinoDoIrPara(chave, c, banco)) saida.push({ chave, nome: d.nome });
  }
  return saida;
}

/**
 * O botão "Ir para lá". Some quando leva à mesma tela do "Voltar para onde eu estava" (conferência de 07/12: de
 * Tijolos, "Abre: Tijolos do app"). A calculadora fica: ela rola até o tipo de obra e põe o foco nele, o que o Voltar
 * não faz.
 */
function botaoIrPara(destino, volta = '') {
  if (!destino) return '';
  if (destino.rota === volta && !destino.calculadora) return '';
  return html`<div class="assist-ir" data-ir-para="${destino.rota}">
    ${botao({ rotulo: TEXTOS.irPara, acao: 'assist-ir', icone: 'avancar', largo: true, dados: { rota: destino.rota, ...(destino.calculadora ? { calculadora: 'sim' } : {}) } })}
    ${destino.nome ? html`<p class="assist-destino">${TEXTOS.abre} ${destino.nome}</p>` : ''}
  </div>`;
}

/**
 * Depois de abrir a tela inicial, leva a pessoa até a calculadora (rola e põe o foco no tipo marcado). Vindo de um
 * assunto de FOCO_NA_CALCULADORA, o foco vai para o botão dele (Só uma área) e aparece a dica de uma linha, que some
 * sozinha.
 * @param {string} [sobre] a chave do assunto de onde a pessoa tocou "Ir para lá"
 */
function focarCalculadoraQuandoAbrir(sobre = '') {
  if (typeof document === 'undefined') return;
  const tela = document.getElementById('tela');
  if (!tela) return;
  const foco = Object.hasOwn(FOCO_NA_CALCULADORA, sobre) ? FOCO_NA_CALCULADORA[sobre] : null;
  let feito = false;
  const tentar = () => {
    if (feito || tela.dataset.rota !== 'inicio') return;
    const calc = tela.querySelector('[data-calculadora]');
    const tipos = calc && calc.querySelectorAll('[data-acao="calc-tipo"]');
    if (!tipos || !tipos.length) return;
    feito = true;
    observador.disconnect();
    // Com obra aberta, a calculadora fica recolhida (as contas rápidas no lugar dela): abre antes.
    abrirCalculadoraRecolhida(tela);
    calc.scrollIntoView({ block: 'start' });
    const doAssunto = !foco ? null : foco.acao ? calc.querySelector(`[data-acao="${foco.acao}"]`) : calc.querySelector(`[data-acao="calc-tipo"][data-chave="${foco.tipo}"]`);
    const alvo = doAssunto || calc.querySelector('[data-acao="calc-tipo"][aria-pressed="true"]') || tipos[0];
    alvo.focus({ preventScroll: true });
    if (foco) aviso(foco.dica, { tipo: 'info', duracao: DURACAO_DA_DICA_MS });
  };
  // A tela inicial desenha a calculadora depois de trocar a rota: olha a rota e o que entra na tela.
  const observador = new MutationObserver(tentar);
  observador.observe(tela, { attributes: true, attributeFilter: ['data-rota'], childList: true, subtree: true });
  setTimeout(() => observador.disconnect(), 8000);
}

// ───────────────────────── pedaços da tela ─────────────────────────

/** Quem responde: o Seu Zé, com a linha que diz que ele é a IA do app (não é uma pessoa). */
function apresentacao() {
  return html`<div class="assist-quem" data-quem-responde><img class="assist-quem-foto" src="img/assistente/seu-ze.svg" width="64" height="64" alt="" decoding="async"><p><strong>${ASSISTENTE}</strong><span>${TEXTOS.quemE}</span><span class="assist-lema" data-lema>${TEXTOS.lema}</span></p></div>`;
}

function cabeca(assunto) {
  return html`<header class="assist-cab">
    <span class="assist-cab-icone" aria-hidden="true">${icone('info')}</span>
    <div class="assist-cab-texto">
      <p class="assist-cab-sobre">${TEXTOS.sobre}</p>
      <h2 class="assist-titulo" data-assunto="${assunto.chave}">${assunto.titulo}</h2>
    </div>
  </header>`;
}

/** dd/mm/aaaa de uma data aaaa-mm-dd (a data em que a fonte foi lida). */
function dataDaFonte(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/**
 * Assunto de orientação geral (documentos, impostos, meio ambiente, profissionais): a linha "Orientação geral" e, num
 * "De onde veio" fechado, as fontes oficiais com a data em que foram lidas. O endereço entra como texto, sem link.
 */
function blocoDaOrientacao(assunto) {
  const fontes = Array.isArray(assunto.fontes) ? assunto.fontes : [];
  if (!assunto.orientacao && !fontes.length) return '';
  return html`${assunto.orientacao ? html`<p class="assist-linha" data-orientacao>${TEXTOS.orientacao}</p>` : ''}
    ${fontes.length ? html`<details class="assist-fontes" data-fontes><summary>${TEXTOS.fontes}</summary><ul>
      ${fontes.map((f) => html`<li data-fonte>${f.titulo}, ${TEXTOS.lidaEm} ${dataDaFonte(f.lidoEm)}${f.como === 'busca' ? html` (${TEXTOS.peloResumoDaBusca})` : ''}<br><span class="assist-fonte-endereco">${f.endereco}</span></li>`)}
    </ul></details>` : ''}`;
}

function blocoDoApp(assunto, c, banco, volta) {
  return html`<section class="cartao assist-app" data-resposta-do-app aria-labelledby="assist-app-titulo">
    <h3 class="assist-resposta-topo" id="assist-app-titulo">${TEXTOS.doApp}</h3>
    <p class="assist-texto" data-texto-do-app>${assunto.resposta}</p>
    ${blocoDaOrientacao(assunto)}
    ${botaoIrPara(destinoDoIrPara(assunto.irPara, c, banco), volta)}
  </section>`;
}

function blocoDasComuns(assunto, c, banco, volta) {
  const perguntas = perguntasDo(assunto);
  if (!perguntas.length) return '';
  return html`<section class="pilha-p" data-perguntas-comuns aria-labelledby="assist-comuns-titulo">
    <h3 class="assist-resposta-topo" id="assist-comuns-titulo">${TEXTOS.comuns}</h3>
    <ul class="assist-comuns">
      ${perguntas.map((p, i) => html`<li><details class="assist-comum" data-comum="${String(i)}">
        <summary>${p.pergunta}</summary>
        <div class="assist-comum-resposta"><p class="assist-texto" data-comum-resposta>${p.resposta}</p>${botaoIrPara(destinoDoIrPara(p.irPara, c, banco), volta)}</div>
      </details></li>`)}
    </ul>
  </section>`;
}

function blocoDaPergunta(assunto, estado) {
  const comIA = estado.ligada && !estado.semInternet;
  let linha = '';
  if (estado.ligada && estado.semInternet) linha = html`<p class="assist-linha" data-sem-internet>${TEXTOS.semInternet}</p>`;
  else if (!estado.ligada) linha = html`<p class="assist-linha" data-sem-ia>${TEXTOS.semIA}</p>`;
  return html`<section class="pilha-p assist-pergunta" data-sua-duvida aria-label="${TEXTOS.suaDuvida}">
    <form class="pilha-p" data-acao="assist-perguntar" data-modo="${comIA ? 'ia' : 'app'}" novalidate>
      ${campoComVoz({ tipo: 'textarea', nome: 'duvida', rotulo: TEXTOS.suaDuvida, exemplo: TEXTOS.exemploDaDuvida, maximo: assistente.DUVIDA_MAXIMA, linhas: 3, valor: assistente.rascunhoDe(assunto.chave) })}
      ${comIA
    ? html`${botao({ rotulo: TEXTOS.perguntarIA, envia: true, icone: 'enviar', largo: true, dados: { 'perguntar-ia': '' } })}${linhaDePrivacidade()}`
    : html`${linha}${botao({ rotulo: TEXTOS.procurar, envia: true, icone: 'lupa', tipo: 'secundario', largo: true, dados: { 'procurar-no-app': '' } })}`}
    </form>
    <div class="assist-pensando" data-assist-pensando></div>
    <div class="assist-achados" data-assist-achados aria-live="polite"></div>
  </section>`;
}

/** Uma troca da conversa: a pergunta (texto) e o que apareceu (texto conferido). */
function htmlDaTroca(troca, c, banco, volta) {
  const r = troca.resposta;
  let corpo;
  if (r.origem === 'ia') {
    corpo = html`<div class="assist-resposta" data-resposta-ia>
      <p class="assist-resposta-topo">${TEXTOS.explicouIA} ${marcaLidoPelaIA()}</p>
      <p class="assist-texto" data-texto-ia>${r.texto}</p>
      ${r.aviso ? html`<div data-tirados="${(r.tirados || []).join(' ')}">${nota({ tipo: 'alerta', texto: r.aviso })}</div>` : ''}
      ${botaoIrPara(destinoDoIrPara(r.irPara, c, banco), volta)}
    </div>`;
  } else {
    corpo = html`<div class="assist-resposta" data-resposta-app-no-lugar>
      <p class="assist-resposta-topo">${TEXTOS.doApp}</p>
      ${nota({ tipo: 'alerta', texto: r.aviso || TEXTOS.naoServiu })}
      <p class="assist-texto" data-texto-do-app-no-lugar>${r.texto}</p>
    </div>`;
  }
  return html`<article class="assist-troca" data-troca>
    <p class="assist-feita" data-pergunta-feita><span class="so-leitor">${TEXTOS.voceperguntou}: </span>${troca.pergunta}</p>
    ${corpo}
  </article>`;
}

function htmlDaConversa(chave, c, banco, volta) {
  return html`${assistente.conversaDe(chave).map((t) => htmlDaTroca(t, c, banco, volta))}`;
}

/** Os assuntos que a busca achou (links para cada um, com a mesma volta). */
function htmlDosAchados(achados, volta) {
  if (!achados.length) return html`<p class="assist-linha" data-nada-achado>${TEXTOS.nadaNaBusca}</p>`;
  return html`<div class="pilha-p" data-achados="${String(achados.length)}">
    <p class="assist-linha">${TEXTOS.achouNoApp}</p>
    ${lista(achados.slice(0, ACHADOS_MAXIMOS).map((a) => ({ titulo: a.titulo, icone: iconeDoAssunto(a.chave), href: `#${enderecoDoAssistente(a.chave, volta)}`, dados: { 'assunto-achado': a.chave } })))}
  </div>`;
}

/** "Veja também": os assuntos ligados a este (com a mesma volta). */
function blocoDosRelacionados(assunto, volta) {
  const relacionados = (Array.isArray(assunto.relacionados) ? assunto.relacionados : []).filter((r) => r && typeof r.chave === 'string' && typeof r.titulo === 'string');
  if (!relacionados.length) return '';
  return html`<section class="pilha-p" data-relacionados aria-labelledby="assist-relacionados-titulo">
    <h3 class="assist-resposta-topo" id="assist-relacionados-titulo">${TEXTOS.vejaTambem}</h3>
    ${lista(relacionados.map((r) => ({ titulo: r.titulo, icone: iconeDoAssunto(r.chave), href: `#${enderecoDoAssistente(r.chave, volta)}`, dados: { relacionado: r.chave } })))}
  </section>`;
}

function botaoVoltar(rota) {
  return botao({ rotulo: TEXTOS.voltar, acao: 'assist-voltar', icone: 'voltar', tipo: 'secundario', largo: true, dados: { rota } });
}

// ───────────────────────── o contexto mínimo para a IA ─────────────────────────

/**
 * O que a pessoa está preenchendo na tela de onde veio e os tipos de obra (para o nome do tipo). Vai para a IA SÓ o
 * que contextoParaIA de js/nucleo/ajuda.js deixa (lista fechada de campos, por assunto).
 * @returns {Promise<{valores: object, modelos: Array<{tipo: string, nome: string}>}>}
 */
async function valoresDaOrigem(sobre, volta) {
  let modelos = [];
  try {
    modelos = (await bases.modelos()).filter((m) => m && typeof m.tipo === 'string').map((m) => ({ tipo: m.tipo, nome: String(m.nome ?? '') }));
  } catch {
    modelos = [];
  }
  if (contextoLevado.sobre === sobre && contextoLevado.valores) return { valores: { ...contextoLevado.valores }, modelos };
  // Na calculadora da tela inicial: a entrada que já está nela (tipo, padrão, medidas, área de lazer).
  if (volta === 'inicio' && modelos.length) {
    try {
      return { valores: entradaGuardada(modelos) || {}, modelos };
    } catch {
      return { valores: {}, modelos };
    }
  }
  return { valores: {}, modelos };
}

async function pessoasParaTirar(ctx) {
  const nomes = await nomesDasPessoasDaConta().catch(() => []);
  if (ctx.conta && typeof ctx.conta.nome === 'string' && ctx.conta.nome.trim()) nomes.push(ctx.conta.nome);
  return nomes;
}

// ───────────────────────── a tela sem assunto: a lista com busca ─────────────────────────

function renderLista(ctx, { volta, aviso = '', banco = null }) {
  const assuntos = banco ? todosOsAssuntos(banco) : [];
  const linhas = (lista_) => lista(lista_.map((a) => ({ titulo: a.titulo, icone: iconeDoAssunto(a.chave), href: `#${enderecoDoAssistente(a.chave, volta)}`, dados: { assunto: a.chave } })));
  ctx.mostrar(html`<div class="pilha assist" data-assistente="lista">
    ${apresentacao()}
    ${aviso ? nota({ tipo: 'info', texto: aviso }) : ''}
    <form class="assist-busca" data-acao="assist-buscar" role="search" novalidate>
      ${campoComVoz({ nome: 'busca', rotulo: TEXTOS.buscar, exemplo: TEXTOS.exemploDaBusca, maximo: 120 })}
    </form>
    <section class="pilha-p assist-assuntos" aria-labelledby="assist-assuntos-titulo">
      <h2 class="assist-resposta-topo" id="assist-assuntos-titulo">${TEXTOS.assuntos}</h2>
      <div data-lista-de-assuntos="${String(assuntos.length)}" aria-live="polite">${assuntos.length ? linhas(assuntos) : nota({ tipo: 'alerta', texto: TEXTOS.semBanco })}</div>
    </section>
    <div class="acoes">${botaoVoltar(volta)}</div>
  </div>`);
  let relogio = null;
  const filtrar = (texto) => {
    const alvo = ctx.raiz.querySelector('[data-lista-de-assuntos]');
    if (!alvo) return;
    const t = String(texto || '').trim();
    const achados = t ? procurarAssuntos(t, banco) : assuntos;
    alvo.dataset.listaDeAssuntos = String(achados.length);
    alvo.innerHTML = (achados.length ? linhas(achados) : html`<p class="assist-linha" data-nada-achado>${TEXTOS.nadaNaBusca}</p>`).toString();
  };
  const campo = ctx.raiz.querySelector('form[data-acao="assist-buscar"] input[name="busca"]');
  // A pergunta que veio da barra de baixo (prepararBusca): já na busca, uma vez.
  if (campo && buscaLevada) {
    campo.value = buscaLevada;
    filtrar(buscaLevada);
  }
  buscaLevada = '';
  if (campo) {
    campo.addEventListener('input', () => {
      if (relogio) clearTimeout(relogio);
      relogio = setTimeout(() => filtrar(campo.value), ESPERA_DA_BUSCA_MS);
    });
    ctx.aoSair(() => { if (relogio) clearTimeout(relogio); });
  }
  ctx.acoes({
    'assist-buscar': (form, evento, valores) => filtrar(valores && valores.busca),
    'assist-voltar': (el) => ctx.ir(el.dataset.rota || 'inicio'),
  });
}

// ───────────────────────── a tela do assunto ─────────────────────────

async function render(ctx, doCaminho) {
  garantirEstilo();
  const { sobre, volta: daVolta } = lerEndereco(typeof location !== 'undefined' ? location.hash : '', doCaminho || '');
  const c = await contextoDosGrupos();
  const volta = destinoDaVolta(daVolta, c);

  let banco = null;
  try {
    banco = await lerBanco();
  } catch {
    banco = null;
  }
  if (!sobre || !banco) {
    renderLista(ctx, { volta, banco });
    return;
  }
  const assunto = assuntoDaChave(sobre, banco);
  if (!assunto) {
    renderLista(ctx, { volta, banco, aviso: TEXTOS.semAssunto });
    return;
  }

  const estado = await assistente.disponivel();
  const chave = assunto.chave;
  ctx.mostrar(html`<div class="pilha assist" data-assistente="assunto" data-sobre="${chave}">
    ${apresentacao()}
    ${cabeca(assunto)}
    ${blocoDoApp(assunto, c, banco, volta)}
    ${blocoDasComuns(assunto, c, banco, volta)}
    <section class="assist-conversa" data-conversa aria-live="polite">${htmlDaConversa(chave, c, banco, volta)}</section>
    ${blocoDaPergunta(assunto, estado)}
    ${blocoDosRelacionados(assunto, volta)}
    <p class="assist-linha"><a class="assist-ver-assuntos" href="#${enderecoDoAssistente('', volta)}" data-ver-assuntos>${TEXTOS.verAssuntos}</a></p>
    <div class="acoes">${botaoVoltar(volta)}</div>
  </div>`);

  const raiz = ctx.raiz;
  const campo = raiz.querySelector('form[data-acao="assist-perguntar"] textarea[name="duvida"]');
  if (campo) campo.addEventListener('input', () => assistente.guardarRascunho(chave, campo.value));

  // Sair da tela para a pergunta em curso (o "Parar" também).
  const controle = new AbortController();
  ctx.aoSair(() => controle.abort());

  const conversa = () => raiz.querySelector('[data-conversa]');
  const achados = () => raiz.querySelector('[data-assist-achados]');
  const mostrarNaConversa = (troca) => {
    const alvo = conversa();
    if (!alvo) return;
    alvo.insertAdjacentHTML('beforeend', htmlDaTroca(troca, c, banco, volta).toString());
    const ultima = alvo.lastElementChild;
    if (ultima) ultima.scrollIntoView({ block: 'nearest' });
  };
  // Procura a dúvida nos assuntos do app; "antes" é a linha que fica em cima (sem IA agora, por exemplo).
  const procurarNoApp = (texto, antes = '') => {
    const lugar = achados();
    if (!lugar) return;
    const lista_ = procurarAssuntos(texto, banco).filter((a) => a.chave !== chave);
    lugar.innerHTML = html`${antes}${htmlDosAchados(lista_, volta)}`.toString();
  };
  let ultimaPergunta = '';

  const perguntar = async (texto) => {
    const lugar = achados();
    if (lugar) lugar.innerHTML = '';
    const agora = await assistente.disponivel();
    if (!agora.ligada || agora.semInternet) {
      procurarNoApp(texto, html`<p class="assist-linha" data-sem-ia-agora>${agora.semInternet ? TEXTOS.semInternet : TEXTOS.semIA}</p>`);
      return;
    }
    const [pessoas, { valores, modelos }] = await Promise.all([pessoasParaTirar(ctx), valoresDaOrigem(chave, volta)]);
    const r = await assistente.perguntar(assunto, texto, { banco, pessoas, valores, modelos, funcoes: funcoesQueAbre(c, banco) }, {
      ...pensandoEm(() => raiz.querySelector('[data-assist-pensando]')),
      sinal: controle.signal,
    });
    if (controle.signal.aborted || !raiz.isConnected) return;
    if (!r.ok) {
      if (r.cancelado) return;
      const l = achados();
      if (l) {
        l.innerHTML = html`${avisoDaIA(r, { acaoTentar: 'assist-tentar' })}<p class="assist-linha" data-vale-o-app>${TEXTOS.valeOApp}</p>`.toString();
      }
      return;
    }
    const resposta = r.doApp
      ? { origem: 'app', texto: r.texto || assunto.resposta, aviso: r.aviso || TEXTOS.naoServiu, tirados: r.tirados || [] }
      : { origem: 'ia', texto: r.texto, aviso: r.aviso || '', tirados: r.tirados || [], irPara: r.irPara || null };
    assistente.lembrarTroca(chave, texto, resposta);
    assistente.guardarRascunho(chave, '');
    if (campo) {
      campo.value = '';
      campo.defaultValue = '';
    }
    mostrarNaConversa({ pergunta: texto, resposta });
  };

  ctx.acoes({
    'assist-perguntar': async (form, evento, valores) => {
      const texto = String((valores && valores.duvida) || '').trim().slice(0, assistente.DUVIDA_MAXIMA);
      if (!texto) {
        const lugar = achados();
        if (lugar) lugar.innerHTML = html`<p class="assist-linha" data-sem-texto>${assistente.TEXTOS_DO_ASSISTENTE.semDuvida}</p>`.toString();
        if (campo) campo.focus();
        return;
      }
      ultimaPergunta = texto;
      if (form.dataset.modo !== 'ia') {
        procurarNoApp(texto);
        return;
      }
      await perguntar(texto);
    },
    'assist-tentar': async () => {
      if (ultimaPergunta) await perguntar(ultimaPergunta);
    },
    'assist-ir': (el) => {
      const rota = el.dataset.rota;
      if (!rota || !ROTA.test(rota)) return;
      if (el.dataset.calculadora === 'sim') focarCalculadoraQuandoAbrir(chave);
      ctx.ir(rota);
    },
    'assist-voltar': (el) => ctx.ir(el.dataset.rota || 'inicio'),
  });
}

export const rotas = [
  { padrao: /^assistente$/, titulo: TEXTOS.titulo, simulado: false, exemplo: false, render },
  // "#assistente-<assunto>" vale o mesmo que "?sobre=<assunto>" (o formato e o tamanho da chave, lerEndereco confere).
  // Os padrões ficam simples (só minúsculas, números, hífen e grupos), como pede a regra das rotas.
  { padrao: /^assistente-([a-z0-9-]+)$/, titulo: TEXTOS.titulo, simulado: false, exemplo: false, render },
];
