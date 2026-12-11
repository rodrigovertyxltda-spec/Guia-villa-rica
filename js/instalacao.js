// Instalação: o que muda de um endereço publicado para outro, sem mexer no código.
// Vem de dados/instalacao.json, lido uma vez por partida:
// - acessoPorCodigo: false → o app abre direto; true → a tela do código de acesso aparece antes de tudo.
// - contaInicial: { nome } → na primeira entrada o app cria a conta com esse nome, sem formulário;
//   null → o app pede só o nome.
// - liberacao: null → a tela de pagamento diz "pagamento ainda não disponível";
//   { sal, iteracoes, resultado } → resultado de PBKDF2-SHA256 da senha de liberação (nunca a senha).
// - linkComIA: "https://claude.ai/..." → o endereço do app dentro do Claude (o link com IA). O orquestrador põe na
//   publicação; ausente, nada sobre o link com IA aparece.
// - linkDoApp: "https://..." → o endereço do app fora do Claude (o link do GitHub), para o "Abrir o app sem IA".
// - planta3d: true → a Planta 3D e o vídeo aparecem (grupo Projetos, barra, rota e menu da obra); ausente ou false →
//   somem do app (fora do MVP: decisão do dono; conferência da junção A1, 07/12/2026).
// - rede: true → a rede de profissionais (Marco 6) aparece: achar profissional, consultas online, pedidos de orçamento e
//   "Sou profissional" (grupo Equipe, Mais, barra, rotas, "Para hoje", convite, Tijolos); ausente ou false → somem do
//   app (fora do MVP: decisão do dono; junção do MVP, etapa B, 07/12/2026).
// - comunidade: true → o espaço da Comunidade existe nesta instalação (o botão, a barra e as rotas comunidade-*, que
//   ainda dependem do servidor e da chave da pessoa: js/servicos/comunidade.js, visivel); ausente ou false → nada dele
//   aparece e nenhuma rota comunidade-* existe (decisão do dono, 07/12/2026: entra desligado).
// - mostrarExemplos: true → sem servidor, o espaço mostra a demonstração com exemplos marcados; com servidor é ignorada.
// - Teste do espaço só num aparelho (pedido do dono, 07/12/2026): quem abre o app pelo link de teste (o endereço do app
//   com "#" e LINK_DE_TESTE_DO_ESPACO) liga `comunidade` e `mostrarExemplos` SÓ NESTE APARELHO: a demonstração, em que
//   nada sai do aparelho. A marca fica na chave local CHAVE_DO_TESTE_DO_ESPACO (fora do banco do app) e vale até
//   "Desligar o teste" nas Configurações. O arquivo publicado continua com as duas chaves em false, e o link de teste
//   não é rota nem aparece em tela nenhuma.
// - loja: true → a Loja do app aparece (comprar material com Tijolos do app ou Pix, "Sou loja"), em DEMONSTRAÇÃO nesta
//   versão sem servidor; ausente ou false → some do app (decisão do dono, 11/12/2026). O link de teste "#teste-loja" liga
//   a loja só no aparelho que abrir (js/app.js grava a marca local e chama ligarPorTeste; este arquivo não lê o
//   armazenamento do navegador).
// Só entra endereço que começa com https:// (o resto vale como ausente).
// Arquivo ausente ou quebrado vale como o padrão: sem código, sem conta inicial, sem liberação, sem links, sem 3D e sem a rede.

/** Menor número de iterações aceito para a senha de liberação. */
export const MINIMO_DE_ITERACOES_DA_LIBERACAO = 600000;

const HEX = /^(?:[0-9a-f]{2})+$/;

/** O padrão do repositório: abre sem código, pede só o nome e não libera pagamento. */
export const INSTALACAO_PADRAO = Object.freeze({ acessoPorCodigo: false, contaInicial: null, liberacao: null, linkComIA: null, linkDoApp: null, planta3d: false, rede: false, comunidade: false, mostrarExemplos: false, loja: false });

/** As partes do app com chave na instalação (fora do MVP: desligadas no padrão). */
export const PARTES_COM_CHAVE = Object.freeze(['planta3d', 'rede', 'comunidade', 'loja']);

/** O endereço começa com o esquema seguro e um servidor logo depois. */
const COMECO_SEGURO = /^https:\/\/[^/]/;

/**
 * Endereço seguro para pôr num botão: só https, sem usuário e senha, sem espaço nem aspas, até 300 letras.
 * @param {unknown} bruto
 * @param {string} [servidor] o endereço tem de ser deste servidor, sem porta (ex.: 'claude.ai')
 * @returns {string|null}
 */
export function linkSeguro(bruto, servidor) {
  if (typeof bruto !== 'string') return null;
  const t = bruto.trim();
  if (!t || t.length > 300 || !COMECO_SEGURO.test(t) || /[\s"'<>`\\]/.test(t)) return null;
  try {
    const u = new URL(t);
    if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) return null;
    if (servidor && (u.hostname !== servidor || u.port)) return null;
  } catch {
    return null;
  }
  return t;
}

function lerContaInicial(bruto) {
  const nome = typeof bruto === 'string' ? bruto : (bruto && typeof bruto === 'object' && typeof bruto.nome === 'string' ? bruto.nome : '');
  const limpo = nome.trim().slice(0, 80);
  return limpo ? Object.freeze({ nome: limpo }) : null;
}

function lerLiberacao(bruto) {
  if (!bruto || typeof bruto !== 'object') return null;
  const sal = typeof bruto.sal === 'string' ? bruto.sal.toLowerCase() : '';
  const resultado = typeof bruto.resultado === 'string' ? bruto.resultado.toLowerCase() : '';
  const iteracoes = Number(bruto.iteracoes);
  if (!HEX.test(sal) || !HEX.test(resultado) || !Number.isInteger(iteracoes) || iteracoes < MINIMO_DE_ITERACOES_DA_LIBERACAO) return null;
  return Object.freeze({ sal, iteracoes, resultado });
}

/**
 * Confere o que veio do arquivo e devolve só o que o app entende. Nunca falha.
 * @param {any} bruto conteúdo de dados/instalacao.json (ou qualquer outra coisa)
 * @returns {{acessoPorCodigo: boolean, contaInicial: {nome: string}|null, liberacao: {sal: string, iteracoes: number, resultado: string}|null,
 *   linkComIA: string|null, linkDoApp: string|null, planta3d: boolean, rede: boolean, loja: boolean}}
 */
export function normalizarInstalacao(bruto) {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return INSTALACAO_PADRAO;
  return Object.freeze({
    acessoPorCodigo: bruto.acessoPorCodigo === true,
    contaInicial: lerContaInicial(bruto.contaInicial),
    liberacao: lerLiberacao(bruto.liberacao),
    linkComIA: linkSeguro(bruto.linkComIA, 'claude.ai'),
    linkDoApp: linkSeguro(bruto.linkDoApp),
    planta3d: bruto.planta3d === true,
    rede: bruto.rede === true,
    comunidade: bruto.comunidade === true,
    mostrarExemplos: bruto.mostrarExemplos === true,
    loja: bruto.loja === true,
  });
}

// ───────────────────────── teste do espaço só neste aparelho ─────────────────────────

/** A chave local que marca o teste do espaço neste aparelho (não fica no banco do app nem entra no backup). */
export const CHAVE_DO_TESTE_DO_ESPACO = 'goi-comunidade-teste';

/** O que vem depois do "#" no link de teste. Não é rota: o app guarda a marca e abre a tela inicial. */
export const LINK_DE_TESTE_DO_ESPACO = 'teste-comunidade';

// A chave local passa por js/dados.js, como toda chave do app (só ele mexe no armazenamento do navegador). Este
// arquivo não importa nada: quem entrega as chaves locais é js/app.js, ao abrir (usarGuardaDoTeste). Sem elas, ou em
// navegador que não guarda nada (modo reservado, por exemplo), o teste vale até a página fechar.
let guardaDoTeste = null;
let testeNaMemoria = false;

/**
 * Entrega as chaves locais do app para a marca do teste.
 * @param {{ler: Function, gravar: Function, apagar: Function}|null} guarda o `local` de js/dados.js
 */
export function usarGuardaDoTeste(guarda) {
  guardaDoTeste = guarda || null;
}

/** O teste do espaço está ligado neste aparelho? */
export function testeDoEspacoLigado() {
  if (testeNaMemoria) return true;
  return Boolean(guardaDoTeste) && guardaDoTeste.ler(CHAVE_DO_TESTE_DO_ESPACO) === 1;
}

/** Guarda a marca do teste neste aparelho (quem chama: o link de teste e as Configurações, para ela não se perder). */
export function ligarTesteDoEspaco() {
  if (!guardaDoTeste || !guardaDoTeste.gravar(CHAVE_DO_TESTE_DO_ESPACO, 1)) testeNaMemoria = true;
}

/**
 * O endereço de agora é o link de teste? Então liga o teste neste aparelho e tira o link do endereço (fica o da tela
 * inicial). Quem lê a instalação chama antes de ler; com o app já aberto, quem chama é a troca de endereço (js/app.js).
 * @returns {boolean} true quando o endereço era o link de teste
 */
export function conferirLinkDeTeste() {
  if (typeof location === 'undefined') return false;
  const pedido = String(location.hash || '').replace(/^#/, '').split('?')[0];
  if (pedido !== LINK_DE_TESTE_DO_ESPACO) return false;
  ligarTesteDoEspaco();
  try {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  } catch {
    // sem histórico: o endereço fica como está
  }
  return true;
}

/** Desliga o teste do espaço neste aparelho. A instalação já lida só muda quando o app abre de novo. */
export function desligarTesteDoEspaco() {
  testeNaMemoria = false;
  if (guardaDoTeste) guardaDoTeste.apagar(CHAVE_DO_TESTE_DO_ESPACO);
}

/**
 * A instalação com o teste deste aparelho por cima: ligado, o espaço existe e mostra a demonstração (as outras chaves
 * ficam como vieram do arquivo). Desligado, devolve a mesma instalação.
 * @param {object} instalacao a instalação normalizada
 * @param {boolean} [ligado] o padrão: o que está guardado neste aparelho
 */
export function comOTesteDoEspaco(instalacao, ligado = testeDoEspacoLigado()) {
  if (!ligado) return instalacao;
  return Object.freeze({ ...instalacao, comunidade: true, mostrarExemplos: true });
}

let pronta = null;
let lida = null;

// Partes ligadas só neste aparelho pelo link de teste (a loja: "#teste-loja"). Quem liga é js/app.js, pela marca local.
const ligadasPorTeste = new Set();

/**
 * Liga (ou desliga) uma parte só neste aparelho, pelo link de teste. Só vale para a loja.
 * @param {string} parte
 * @param {boolean} ligada
 */
export function ligarPorTeste(parte, ligada) {
  if (parte !== 'loja') return;
  if (ligada) ligadasPorTeste.add(parte);
  else ligadasPorTeste.delete(parte);
}

/** A parte está ligada pelo link de teste neste aparelho? */
export function ligadaPorTeste(parte) {
  return ligadasPorTeste.has(parte);
}

/**
 * A parte do app está ligada nesta instalação? Parte sem chave: sempre. Antes de ler o arquivo (ou sem ele), vale o
 * padrão (desligada). O app lê a instalação antes de abrir qualquer tela (js/app.js, navegar).
 * @param {string} parte uma de PARTES_COM_CHAVE
 * @param {object} [instalacao] a instalação normalizada (o padrão: a lida agora)
 */
export function parteLigada(parte, instalacao = lida || INSTALACAO_PADRAO) {
  if (!PARTES_COM_CHAVE.includes(parte)) return true;
  if (ligadasPorTeste.has(parte)) return true;
  return Boolean(instalacao && instalacao[parte] === true);
}

/**
 * Lê dados/instalacao.json. Uma leitura por partida: as chamadas seguintes recebem o mesmo resultado.
 * @returns {Promise<{acessoPorCodigo: boolean, contaInicial: {nome: string}|null, liberacao: object|null}>}
 */
export function lerInstalacao() {
  if (!pronta) {
    // O link de teste do espaço vale antes da primeira leitura: quem abre por ele já vê a tela inicial com o teste.
    conferirLinkDeTeste();
    pronta = (async () => {
      let doArquivo;
      try {
        const resposta = await fetch(new URL('../dados/instalacao.json', import.meta.url));
        doArquivo = resposta.ok ? normalizarInstalacao(await resposta.json()) : INSTALACAO_PADRAO;
      } catch {
        doArquivo = INSTALACAO_PADRAO;
      }
      lida = comOTesteDoEspaco(doArquivo);
      return lida;
    })();
  }
  return pronta;
}
