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
// Só entra endereço que começa com https:// (o resto vale como ausente).
// Arquivo ausente ou quebrado vale como o padrão: sem código, sem conta inicial, sem liberação, sem links, sem 3D e sem a rede.

/** Menor número de iterações aceito para a senha de liberação. */
export const MINIMO_DE_ITERACOES_DA_LIBERACAO = 600000;

const HEX = /^(?:[0-9a-f]{2})+$/;

/** O padrão do repositório: abre sem código, pede só o nome e não libera pagamento. */
export const INSTALACAO_PADRAO = Object.freeze({ acessoPorCodigo: false, contaInicial: null, liberacao: null, linkComIA: null, linkDoApp: null, planta3d: false, rede: false });

/** As partes do app com chave na instalação (fora do MVP: desligadas no padrão). */
export const PARTES_COM_CHAVE = Object.freeze(['planta3d', 'rede']);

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
 *   linkComIA: string|null, linkDoApp: string|null, planta3d: boolean, rede: boolean}}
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
  });
}

let pronta = null;
let lida = null;

/**
 * A parte do app está ligada nesta instalação? Parte sem chave: sempre. Antes de ler o arquivo (ou sem ele), vale o
 * padrão (desligada). O app lê a instalação antes de abrir qualquer tela (js/app.js, navegar).
 * @param {string} parte uma de PARTES_COM_CHAVE
 * @param {object} [instalacao] a instalação normalizada (o padrão: a lida agora)
 */
export function parteLigada(parte, instalacao = lida || INSTALACAO_PADRAO) {
  if (!PARTES_COM_CHAVE.includes(parte)) return true;
  return Boolean(instalacao && instalacao[parte] === true);
}

/**
 * Lê dados/instalacao.json. Uma leitura por partida: as chamadas seguintes recebem o mesmo resultado.
 * @returns {Promise<{acessoPorCodigo: boolean, contaInicial: {nome: string}|null, liberacao: object|null}>}
 */
export function lerInstalacao() {
  if (!pronta) {
    pronta = (async () => {
      try {
        const resposta = await fetch(new URL('../dados/instalacao.json', import.meta.url));
        lida = resposta.ok ? normalizarInstalacao(await resposta.json()) : INSTALACAO_PADRAO;
      } catch {
        lida = INSTALACAO_PADRAO;
      }
      return lida;
    })();
  }
  return pronta;
}
