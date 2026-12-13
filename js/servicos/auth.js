// Serviço Auth: entrada no app.
// Dois modos (docs/servidor-api.md, seção 6.2), decididos pelo campo `servidor` de dados/instalacao.json:
// - SEM SERVIDOR (o padrão; o link publicado hoje): tudo como antes.
//   - Só com o nome (entrarSoComNome): é como o app abre, sem número e sem código.
//   - Pelo número do celular: SIMULAÇÃO. O código não é enviado por SMS nem por WhatsApp; ele aparece na tela.
// - MODO SERVIDOR: o app abre e funciona sem conta (comecarSemConta). A pessoa entra com o número e o código só quando
//   precisa (guardar na nuvem, outro celular, convidar, comprar, ação paga): pedirCodigoDoServidor e
//   confirmarCodigoDoServidor, pela API (/v1/entrar/...). Ao entrar, o que está no aparelho sobe para a conta sem
//   perder e sem duplicar (seção 6.5).
//   Regras: o token vai só no cabeçalho Authorization (nunca no endereço, nunca no registro); fica só neste aparelho
//   (goi-servidor-sessao, fora do backup); o app nunca manda senha nenhuma (liberação, cofre); nenhuma chamada sai para
//   outro endereço que não seja o do servidor configurado.
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import { darBoasVindas } from '../permissoes.js';
import * as tempo from '../tempo.js';
import { NOME } from '../marca.js';
import { PAPEIS, nomeDoPapel } from '../nucleo/papeis.js';
import { rotulo } from '../nucleo/modelo.js';
import { lerInstalacao } from '../instalacao.js';
import { normalizarCpf, TEXTO_DO_CPF_INVALIDO, TEXTO_DO_BONUS_JA_USADO } from '../nucleo/cpf.js';
// O pedido de rede fica em js/servicos/sync.js (o único lugar que fala com o servidor); os dois arquivos se importam,
// e nenhum usa o outro ao carregar, só dentro das funções.
import { pedirAoServidorDaNuvem, lerServidorDaInstalacao, obraNaNuvem } from './sync.js';

export const simulado = true;

const PERFIS = ['construir', 'profissional'];
const VALIDADE_MS = 10 * 60 * 1000;
const pedidos = new Map();
const confirmados = new Set();

function soDigitos(texto) {
  return String(texto ?? '').replace(/\D/g, '');
}

/** DDD + número, só dígitos (10 ou 11). Devolve '' se o número não serve. */
export function limparCelular(celular) {
  const d = soDigitos(celular).replace(/^55(?=\d{10,11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : '';
}

/**
 * Pede o código de entrada para um número.
 * @returns {Promise<{ok: boolean, simulado: true, codigo?: string, motivo?: 'numero-invalido'}>}
 *   Na simulação o código volta em `codigo`, para a tela mostrar. No serviço real ele não volta.
 */
export async function pedirCodigo(celular) {
  const numero = limparCelular(celular);
  if (!numero) return { ok: false, simulado: true, motivo: 'numero-invalido' };
  const sorteio = new Uint32Array(1);
  crypto.getRandomValues(sorteio);
  const codigo = String(sorteio[0] % 1000000).padStart(6, '0');
  pedidos.set(numero, { codigo, ate: tempo.milissegundos() + VALIDADE_MS });
  return { ok: true, simulado: true, codigo };
}

/**
 * Confere o código digitado.
 * @returns {Promise<{ok: boolean, simulado: true, conta: object|null, motivo?: 'codigo-errado'|'codigo-vencido'|'numero-invalido'}>}
 *   conta: a conta que já existe com esse número neste aparelho, ou null se a pessoa é nova.
 */
export async function confirmarCodigo(celular, codigo) {
  const numero = limparCelular(celular);
  if (!numero) return { ok: false, simulado: true, conta: null, motivo: 'numero-invalido' };
  const pedido = pedidos.get(numero);
  if (!pedido || pedido.ate < tempo.milissegundos()) return { ok: false, simulado: true, conta: null, motivo: 'codigo-vencido' };
  if (soDigitos(codigo) !== pedido.codigo) return { ok: false, simulado: true, conta: null, motivo: 'codigo-errado' };
  pedidos.delete(numero);
  confirmados.add(numero);
  const conta = await dados.primeiro('contas', { onde: { celular: numero } });
  if (conta) sessao.entrar(conta.id);
  return { ok: true, simulado: true, conta };
}

/**
 * Cria a conta de quem acabou de confirmar o número e já entra com ela.
 * @param {{celular: string, nome: string, perfis: ('construir'|'profissional')[]}} o
 * @returns {Promise<{ok: boolean, conta: object|null, motivo?: 'numero-nao-confirmado'|'falta-nome'|'falta-perfil'}>}
 */
export async function criarConta(o) {
  const numero = limparCelular(o.celular);
  if (!numero || !confirmados.has(numero)) return { ok: false, conta: null, motivo: 'numero-nao-confirmado' };
  const nome = String(o.nome ?? '').trim().slice(0, 80);
  if (!nome) return { ok: false, conta: null, motivo: 'falta-nome' };
  const perfis = PERFIS.filter((p) => Array.isArray(o.perfis) && o.perfis.includes(p));
  if (!perfis.length) return { ok: false, conta: null, motivo: 'falta-perfil' };
  const existente = await dados.primeiro('contas', { onde: { celular: numero } });
  const conta = existente || await dados.gravar('contas', {
    nome,
    nomeEm: tempo.agora(),
    celular: numero,
    perfis,
    assinatura: { plano: 'nenhum', periodo: null, desde: null, ate: null },
  });
  confirmados.delete(numero);
  await darBoasVindas(conta.id);
  sessao.entrar(conta.id);
  return { ok: true, conta };
}

function mesmoNome(a, b) {
  const limpar = (t) => String(t ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  return limpar(a) === limpar(b);
}

let filaDeEntrada = Promise.resolve();

/**
 * Entrada só com o nome, sem número e sem código (é como o app abre enquanto o login real não existe).
 * Se neste aparelho já existe uma conta sem número com esse mesmo nome, entra nela; senão cria a conta,
 * dá os Tijolos do app grátis do mês (50, que não acumulam; decisão do dono, 06/12/2026) e entra. Não nascem duas
 * contas com o mesmo nome, nem em duas abas abertas juntas: a conferência "já existe?" e a gravação da conta acontecem
 * na mesma transação do banco, e os grátis do mês também (permissoes.darBoasVindas, que hoje dá os grátis do ciclo).
 * Chamadas na mesma aba entram em fila.
 * @param {string} nome
 * @returns {Promise<{ok: boolean, conta: object|null, nova: boolean, motivo?: 'falta-nome'}>}
 */
export function entrarSoComNome(nome) {
  return entrarNoAparelho(nome, false);
}

/**
 * MODO SERVIDOR: começa a usar o app sem conta e sem pergunta. O nome é opcional ("se quiser"). Com nome, é o mesmo que
 * entrarSoComNome; sem nome, entra na conta sem nome e sem número deste aparelho (ou cria uma). Os dados ficam no
 * aparelho até a pessoa entrar com o número.
 * @param {string} [nome]
 * @returns {Promise<{ok: boolean, conta: object|null, nova: boolean}>}
 */
export function comecarSemConta(nome = '') {
  return entrarNoAparelho(nome, true);
}

function entrarNoAparelho(nome, semNomeVale) {
  const proxima = filaDeEntrada.then(async () => {
    const limpo = String(nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!limpo && !semNomeVale) return { ok: false, conta: null, nova: false, motivo: 'falta-nome' };
    const doNome = (c) => !c.removido && !c.celular && mesmoNome(c.nome, limpo);
    const acharConta = () => dados.primeiro('contas', { onde: doNome, ordem: 'criadoEm' });
    let existente = await acharConta();
    let conta = existente;
    if (!conta) {
      const nova = {
        nome: limpo,
        // Quando o nome foi escrito (o perfil da nuvem junta pelo mais novo; o atualizadoEm da conta muda por outras
        // coisas, como o número ao entrar).
        nomeEm: limpo ? tempo.agora() : null,
        celular: '',
        perfis: ['construir'],
        assinatura: { plano: 'nenhum', periodo: null, desde: null, ate: null },
      };
      const r = await dados.gravarSeConferir({ colecao: 'contas' }, (contas) => !contas.some(doNome), [{ colecao: 'contas', doc: nova }]);
      if (r.gravou) {
        conta = r.docs[0];
      } else {
        // Outra aba criou a conta com esse nome agora há pouco: entra nela.
        existente = await acharConta();
        conta = existente;
      }
    }
    if (!conta) throw new Error('Não deu para criar a conta agora.');
    await darBoasVindas(conta.id);
    sessao.entrar(conta.id);
    return { ok: true, conta, nova: !existente };
  });
  filaDeEntrada = proxima.catch(() => {});
  return proxima;
}

/**
 * Entrada sem nome (docs/inicio-do-app.md, seção 10.1; junção do MVP, etapa B): a escolha das boas-vindas cria a conta
 * deste aparelho sem pedir nada e leva direto ao destino. O nome é pedido depois, quando aparece para outra pessoa
 * (Meu perfil o mostra em "O que falta"). Se já existe neste aparelho uma conta sem nome e sem número, entra nela: não
 * nascem duas, nem com duas abas juntas (a mesma conferência na transação de entrarSoComNome, na mesma fila).
 * @returns {Promise<{ok: boolean, conta: object|null, nova: boolean}>}
 */
export function entrarSemNome() {
  const proxima = filaDeEntrada.then(async () => {
    const semNome = (c) => !c.removido && !c.celular && !String(c.nome ?? '').trim();
    const acharConta = () => dados.primeiro('contas', { onde: semNome, ordem: 'criadoEm' });
    let existente = await acharConta();
    let conta = existente;
    if (!conta) {
      const nova = {
        nome: '',
        nomeEm: null, // o nome ainda não foi escrito (o perfil da nuvem junta pelo mais novo)
        celular: '',
        perfis: ['construir'],
        assinatura: { plano: 'nenhum', periodo: null, desde: null, ate: null },
      };
      const r = await dados.gravarSeConferir({ colecao: 'contas' }, (contas) => !contas.some(semNome), [{ colecao: 'contas', doc: nova }]);
      if (r.gravou) {
        conta = r.docs[0];
      } else {
        existente = await acharConta();
        conta = existente;
      }
    }
    if (!conta) throw new Error('Não deu para criar a conta agora.');
    await darBoasVindas(conta.id);
    sessao.entrar(conta.id);
    return { ok: true, conta, nova: !existente };
  });
  filaDeEntrada = proxima.catch(() => {});
  return proxima;
}

/** Sai da conta neste aparelho. Os dados continuam guardados. No modo servidor, sai também da nuvem. */
export function sair() {
  if (entrouNoServidor()) sairDoServidor().catch(() => {});
  sessao.sair();
}

// ───────────────────────── convite ─────────────────────────
// NESTA ENTREGA É SIMULAÇÃO. A mensagem do convite é de verdade (sai pelo link wa.me, para o número digitado), mas
// quem abre o link vê "Convite de demonstração: a obra compartilhada chega com o login real.".
// O link do convite é o endereço do app, um identificador aleatório e o papel. Nada mais: sem nome, sem número,
// sem obra e sem código de acesso. O identificador é o mesmo guardado em membros.convite.
// Ponto de troca para o real: as mesmas funções, com o convite conferido no servidor e a obra chegando pelo Sync.

/** Papéis que podem chegar por convite (o titular cria a obra; não é convidado). */
export const PAPEIS_DO_CONVITE = Object.freeze(PAPEIS.filter((p) => p !== 'titular'));

/** Tamanho do identificador aleatório do convite. */
export const TAMANHO_DO_CONVITE = 16;

/** Frase que a tela do convite mostra ao abrir o link (só sem servidor: no modo servidor o convite é de verdade). */
export const TEXTO_DA_DEMONSTRACAO = 'Convite de demonstração: a obra compartilhada chega com o login real.';

/**
 * O convite deste app é de demonstração? true sem servidor (o link não dá acesso à obra); false no modo servidor (o
 * convite é conferido no servidor e a obra chega pela nuvem). A tela do convite mostra o selo "simulação" e o
 * TEXTO_DA_DEMONSTRACAO só quando é true. Leia depois de prepararServidor().
 */
export function conviteDeDemonstracao() {
  return !modoServidor();
}

/**
 * MODO SERVIDOR: recado da tela do convite para os estados que só existem com servidor (situacaoDoConvite). Os outros
 * estados (incompleto, nao-confere, cancelado, obra-sua, ja-participa) usam os recados da própria tela.
 * `entrar` pede o botão "Entrar com o número", que chama js/telas/entrar.js pedirParaEntrar('convite').
 */
export const RECADOS_DO_CONVITE_NA_NUVEM = Object.freeze({
  entrar: Object.freeze({ tipo: 'info', texto: 'Para abrir a obra deste convite, entre com o número que recebeu o convite.' }),
  aceito: Object.freeze({ tipo: 'ok', texto: 'Convite aceito. A obra está chegando neste aparelho: abra o início daqui a pouco.' }),
  'sem-rede': Object.freeze({ tipo: 'alerta', texto: 'Sem internet agora. Abra este link de novo quando tiver internet.' }),
  desconhecido: Object.freeze({ tipo: 'alerta', texto: 'Este convite não foi achado para o seu número. Confira se entrou com o número que recebeu o convite, ou peça um novo a quem convidou você.' }),
});

const ID_DO_CONVITE = new RegExp(`^[a-z0-9]{${TAMANHO_DO_CONVITE}}$`);
const ROTA_DO_CONVITE = /(?:^|#)convite-([a-z0-9]+)-([a-z]+)$/;

/** Identificador novo de convite: 16 letras e dígitos sorteados (crypto.getRandomValues), sem dado de ninguém. */
export function novoConvite() {
  return dados.idAleatorio(TAMANHO_DO_CONVITE);
}

/** O texto é um identificador de convite feito pelo app (16 letras minúsculas e dígitos)? */
export function conviteValido(convite) {
  return typeof convite === 'string' && ID_DO_CONVITE.test(convite);
}

/**
 * Endereço do app, sem a tela (#…) e sem parâmetros: "https://exemplo/app/".
 * @param {string} [endereco] endereço de onde o app está aberto (padrão: o da página)
 */
export function enderecoDoApp(endereco = globalThis.location && globalThis.location.href) {
  const u = new URL('./', String(endereco || ''));
  return `${u.origin}${u.pathname}`;
}

/**
 * Link do convite: endereço do app + "#convite-" + identificador aleatório + "-" + papel.
 * @param {string} convite identificador feito por novoConvite()
 * @param {string} papel um dos PAPEIS_DO_CONVITE
 * @param {string} [base] endereço do app (padrão: enderecoDoApp())
 * @returns {string}
 */
export function linkDoConvite(convite, papel, base = enderecoDoApp()) {
  if (!conviteValido(convite)) throw new TypeError('convite inválido');
  if (!PAPEIS_DO_CONVITE.includes(papel)) throw new TypeError('papel inválido para convite');
  return `${enderecoDoApp(base)}#convite-${convite}-${papel}`;
}

/**
 * Lê um link (ou a rota) de convite.
 * @param {string} texto "convite-<id>-<papel>" ou o link inteiro
 * @returns {{convite: string, papel: string} | null} null se não é convite ou o papel não existe
 */
export function lerConvite(texto) {
  const m = ROTA_DO_CONVITE.exec(String(texto ?? '').trim());
  if (!m || !PAPEIS_DO_CONVITE.includes(m[2])) return null;
  return { convite: m[1], papel: m[2] };
}

function limparTexto(texto, maximo = 80) {
  return String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

/**
 * Texto da mensagem do convite (vai pelo WhatsApp). Só nome, quem convida, nome da obra, cidade/UF, papel e o link.
 * Nunca leva CPF, Pix, endereço, número de celular nem código de acesso: quem monta o link wa.me ainda confere
 * (whatsapp.montarLink com os dados sensíveis da obra).
 * @param {{nome?: string, quemConvida?: string, obraNome?: string, cidade?: string, uf?: string, papel: string,
 *   disciplinas?: string[], link: string}} o
 * @returns {string}
 */
export function textoDoConvite(o) {
  const primeiroNome = limparTexto(o.nome).split(' ')[0] || '';
  const quem = limparTexto(o.quemConvida) || 'O titular da obra';
  const obra = limparTexto(o.obraNome);
  const lugar = [limparTexto(o.cidade, 60), limparTexto(o.uf, 2)].filter(Boolean).join('/');
  const disciplinas = (Array.isArray(o.disciplinas) ? o.disciplinas : []).map((d) => limparTexto(rotulo('disciplina', d), 40)).filter(Boolean);
  const papel = nomeDoPapel(o.papel).toLowerCase();
  const como = disciplinas.length ? `${papel} (${disciplinas.join(', ')})` : papel;
  const paraObra = obra ? `a obra "${obra}"${lugar ? ` (${lugar})` : ''}` : `uma obra${lugar ? ` em ${lugar}` : ''}`;
  return [
    `${primeiroNome ? `Olá, ${primeiroNome}!` : 'Olá!'} ${quem} convidou você para ${paraObra} no ${NOME}, como ${como}.`,
    `Abra o convite: ${o.link}`,
    // Modo servidor: o convite é de verdade e abre para o número que o recebeu.
    modoServidor()
      ? 'Para abrir a obra, entre no app com o número deste celular.'
      : 'É uma versão de teste do app: o convite mostra como ele funciona, e a obra compartilhada chega com o login real.',
  ].join('\n\n');
}

/**
 * O que um link de convite encontra neste aparelho. Nesta entrega o convite NÃO dá acesso à obra: quem abre o link
 * vê o convite de demonstração; a obra compartilhada chega com o login real (Sync), no aparelho de quem foi convidado.
 * @param {string} convite identificador do link
 * @param {string} papel papel do link
 * @returns {Promise<{estado: 'incompleto'|'desconhecido'|'nao-confere'|'cancelado'|'obra-sua'|'ja-participa'|'demonstracao',
 *   membro: object|null, obra: object|null}>}
 *   incompleto: papel ou identificador fora do formato; desconhecido: nenhuma obra deste aparelho tem esse convite;
 *   nao-confere: o papel do link não é o do convite; cancelado: o convite foi cancelado ou o acesso foi cortado;
 *   obra-sua: a conta que está no aparelho é a titular da obra; ja-participa: a conta já participa da obra;
 *   demonstracao: o convite existe, mas a conta deste aparelho não participa da obra.
 *   membro e obra só vêm em obra-sua e ja-participa (quem não participa da obra não vê dado dela).
 */
export async function situacaoDoConvite(convite, papel) {
  const nada = (estado) => ({ estado, membro: null, obra: null });
  if (!/^[a-z0-9]+$/.test(String(convite || '')) || !PAPEIS_DO_CONVITE.includes(papel)) return nada('incompleto');
  const membro = conviteValido(convite) ? await dados.primeiro('membros', { onde: (m) => m.convite === convite, removidos: true }) : null;
  const obra = membro && dados.idValido(membro.obra) ? await dados.ler('obras', membro.obra) : null;
  // Modo servidor: o convite de verdade está no servidor (o número de quem abre é conferido lá).
  if ((!membro || !obra || obra.removido) && conviteValido(convite)) {
    await prepararServidor();
    if (modoServidor()) return situacaoDoConviteNoServidor(convite, papel);
  }
  if (!membro || !obra || obra.removido) return nada('desconhecido');
  if (membro.papel !== papel) return nada('nao-confere');
  if (membro.removido || membro.situacao === 'removido') return nada('cancelado');
  const conta = await sessao.contaAtiva();
  if (!conta) return nada('demonstracao');
  if (obra.titular === conta.id) return { estado: 'obra-sua', membro, obra };
  const participa = await dados.primeiro('membros', { obra: obra.id, onde: (m) => m.conta === conta.id && m.situacao !== 'removido' });
  if (participa) return { estado: 'ja-participa', membro, obra };
  return nada('demonstracao');
}

// ═════════════════════════ MODO SERVIDOR (docs/servidor-api.md, seção 6) ═════════════════════════
// Endereço: só quem publica o app escolhe (dados/instalacao.json, campo `servidor`); a pessoa não troca pela tela.
// Vazio ou ausente: sem servidor, e o app fica exatamente como antes.

const CHAVE_DA_CONTA_APAGADA = 'servidor-conta-apagada'; // goi-servidor-conta-apagada: { endereco, em } (sem conta, sem número)

/** O que a tela diz quando a conta da nuvem foi apagada (por este ou por outro aparelho). Não chama para entrar de novo. */
export const TEXTO_DA_CONTA_APAGADA = 'Esta conta foi apagada da nuvem. O que está neste aparelho continua aqui.';

const CHAVE_DA_SESSAO = 'servidor-sessao'; // goi-servidor-sessao: { endereco, conta, token, renovar, acessoAte, renovarAte, telefoneFinal, entrouEm }
const CHAVE_DO_DISPOSITIVO = 'servidor-dispositivo'; // goi-servidor-dispositivo: 16 letras e dígitos sorteados
const FILA_DA_RENOVACAO = 'goi-servidor-renovar';
const TEMPO_DA_CHAMADA = 20000;
const FORMATO_DO_TOKEN = /^[A-Za-z0-9_-]{16,200}$/;
const FORMATO_DO_DISPOSITIVO = /^[a-z0-9]{16}$/;
const APARELHOS = ['android', 'ios', 'computador', 'outro'];

/** Momentos em que o app pede para entrar (seção 6.3) e a frase de cada um. */
export const MOTIVOS_PARA_ENTRAR = Object.freeze({
  guardar: 'Para guardar as suas obras na nuvem, entre com o seu número.',
  'outro-aparelho': 'Para abrir as suas obras em outro celular, entre com o seu número.',
  convidar: 'Para convidar alguém para esta obra, entre com o seu número. Quem você convidar também entra com o número dele.',
  comprar: 'Para comprar, entre com o seu número. Assim os Tijolos ficam na sua conta, mesmo se trocar de celular.',
  'acao-paga': 'Esta ação usa Tijolos. Para usar, entre com o seu número.',
  convite: 'Para abrir a obra deste convite, entre com o número que recebeu o convite.',
});

/** Textos dos erros da entrada pelo número (seção 6.4). {tempo} vira "3 minutos". */
export const TEXTOS_DE_ENTRAR = Object.freeze({
  'telefone-invalido': 'Confira o número: DDD e o número do celular.',
  'codigo-errado': 'Código errado. Confira e tente de novo.',
  'codigo-vencido': 'Este código venceu. Peça um novo.',
  limite: 'Muitas tentativas. Tente de novo em {tempo}.',
  tentativas: 'Muitas tentativas. Peça um novo código.',
  'sem-rede': 'Sem internet agora. As suas obras continuam no aparelho.',
  'fora-do-ar': 'A nuvem não respondeu agora. As suas obras continuam no aparelho. Tente de novo daqui a pouco.',
  'envio-pausado': 'O envio de códigos está parado agora. Tente de novo em {tempo}.',
  'envio-falhou': 'Não deu para mandar o código agora. Tente de novo ou peça por SMS.',
  'sem-servidor': 'Este app guarda as obras só neste aparelho.',
  'cpf-invalido': TEXTO_DO_CPF_INVALIDO,
  outro: 'Não deu certo. Tente de novo.',
});

/** Erro de uma chamada ao servidor: `motivo` é o código do servidor (ou sem-rede, fora-do-ar, sessao-vencida…). */
export class ErroDoServidor extends Error {
  constructor(motivo, o = {}) {
    super(motivo);
    this.motivo = motivo;
    this.status = o.status || 0;
    this.extra = o.extra || null;
  }
}

/**
 * Confere o endereço do servidor. Aceita só `https://servidor[:porta]` sem caminho, usuário, consulta nem marca; e
 * `http://127.0.0.1:<porta>` ou `http://localhost:<porta>`, que só servem para testes na própria máquina.
 * @param {unknown} texto
 * @returns {string} a origem ("https://api.exemplo.invalid") ou '' (sem servidor)
 */
export function normalizarServidor(texto) {
  if (typeof texto !== 'string') return '';
  const bruto = texto.trim();
  if (!bruto || bruto.length > 200 || /[\s"'<>`\\?#@]/.test(bruto)) return '';
  let u;
  try {
    u = new URL(bruto);
  } catch {
    return '';
  }
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/') return '';
  if (u.protocol === 'https:' && u.hostname) return u.origin;
  if (u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost') && u.port) return u.origin;
  return '';
}

let enderecoDefinido = null; // null: ainda não lido
let leituraDoEndereco = null;
const ouvintesDoServidor = new Set();

function avisarServidor() {
  for (const fn of [...ouvintesDoServidor]) {
    try {
      fn();
    } catch (erro) {
      console.error('Erro em quem ouve a conta da nuvem:', erro);
    }
  }
}

/** Avisa quando a conta da nuvem muda (entrou, saiu, a sessão venceu). Devolve a função que cancela. */
export function aoMudarServidor(fn) {
  ouvintesDoServidor.add(fn);
  return () => ouvintesDoServidor.delete(fn);
}

/**
 * Define o endereço do servidor (testes; a partida do app usa prepararServidor). Texto que não serve vale como vazio.
 * @returns {string} o endereço que ficou
 */
export function definirEnderecoDoServidor(texto) {
  enderecoDefinido = normalizarServidor(texto);
  leituraDoEndereco = Promise.resolve(enderecoDefinido);
  avisarServidor();
  return enderecoDefinido;
}

/**
 * Lê o endereço do servidor de dados/instalacao.json (uma vez por partida). Arquivo ausente, quebrado ou sem o campo:
 * sem servidor. Nunca falha.
 * @returns {Promise<string>}
 */
export function prepararServidor() {
  if (enderecoDefinido !== null) return Promise.resolve(enderecoDefinido);
  if (!leituraDoEndereco) {
    leituraDoEndereco = (async () => {
      let lido = '';
      try {
        const instalacao = await lerInstalacao();
        if (instalacao && typeof instalacao.servidor === 'string') lido = instalacao.servidor;
        else lido = await lerServidorDaInstalacao(); // js/instalacao.js ainda não guarda o campo
      } catch {
        lido = '';
      }
      // Um teste pode ter definido o endereço enquanto o arquivo era lido: vale o que foi definido.
      if (enderecoDefinido === null) {
        enderecoDefinido = normalizarServidor(lido);
        if (enderecoDefinido) avisarServidor();
      }
      return enderecoDefinido;
    })();
  }
  return leituraDoEndereco;
}

/** Endereço do servidor já lido ('' sem servidor ou antes de prepararServidor terminar). */
export function enderecoDoServidor() {
  return enderecoDefinido || '';
}

/** true no modo servidor (endereço configurado na instalação). */
export function modoServidor() {
  return Boolean(enderecoDefinido);
}

// ───────────────────────── sessão (só neste aparelho; fora do backup) ─────────────────────────

function tokenValido(t) {
  return typeof t === 'string' && FORMATO_DO_TOKEN.test(t);
}

function sessaoGuardada() {
  const endereco = enderecoDoServidor();
  if (!endereco) return null;
  const s = dados.local.ler(CHAVE_DA_SESSAO);
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  if (s.endereco !== endereco || !dados.idValido(s.conta) || !tokenValido(s.token) || !tokenValido(s.renovar)) return null;
  return s;
}

function guardarSessao(s) {
  dados.local.gravar(CHAVE_DA_SESSAO, s);
  dados.local.apagar(CHAVE_DA_CONTA_APAGADA);
  avisarServidor();
}

/** A conta desta sessão foi apagada na nuvem: guarda só o endereço e a hora, para a tela dizer o que houve. */
function marcarContaApagada() {
  dados.local.gravar(CHAVE_DA_CONTA_APAGADA, { endereco: enderecoDoServidor(), em: tempo.agora() });
  esquecerPrumoDaConta();
}

// O Prumo (js/servicos/prumo.js) guarda neste aparelho o último Prumo visto e se a conta da nuvem tem autorizações:
// saem junto com a conta (sair ou conta apagada). Nunca falha.
function esquecerPrumoDaConta() {
  return import('./prumo.js').then((p) => p.esquecerPrumo()).catch(() => {});
}

/**
 * true quando a conta da nuvem deste aparelho foi apagada (aqui ou em outro aparelho: o servidor responde 401
 * conta-apagada) e ninguém entrou de novo depois. Vale só para o servidor configurado agora.
 */
export function contaApagadaNaNuvem() {
  const m = dados.local.ler(CHAVE_DA_CONTA_APAGADA);
  const endereco = enderecoDoServidor();
  return Boolean(endereco && m && typeof m === 'object' && !Array.isArray(m) && m.endereco === endereco);
}

function esquecerSessaoLocal() {
  const tinha = dados.local.ler(CHAVE_DA_SESSAO) !== null;
  dados.local.apagar(CHAVE_DA_SESSAO);
  if (tinha) avisarServidor();
}

/**
 * A conta da nuvem neste aparelho, sem os tokens (os tokens nunca saem deste arquivo).
 * @returns {{conta: string, telefoneFinal: string, entrouEm: string|null}|null}
 */
export function sessaoDoServidor() {
  const s = sessaoGuardada();
  if (!s) return null;
  return { conta: s.conta, telefoneFinal: typeof s.telefoneFinal === 'string' ? s.telefoneFinal : '', entrouEm: typeof s.entrouEm === 'string' ? s.entrouEm : null };
}

/** true quando este aparelho entrou na conta da nuvem (modo servidor). */
export function entrouNoServidor() {
  return Boolean(sessaoGuardada());
}

/** A linha de baixo da tela inicial, que diz onde ficam as obras (linhaDeOndeFicamAsObras). */
export const TEXTOS_DE_ONDE_FICAM_AS_OBRAS = Object.freeze({
  semServidor: 'Versão de teste: os dados ficam só neste aparelho.',
  semConta: 'As obras estão só neste aparelho.',
});

/**
 * Onde ficam as obras, para a linha de baixo da tela inicial: sem servidor, tudo fica só neste aparelho (versão de
 * teste); no modo servidor sem a conta da nuvem, as obras estão só aqui; com a conta, nenhuma linha (elas vão para a
 * nuvem, e Configurações mostra quando foi a última vez). Chame depois de prepararServidor().
 * @returns {string} '' quando não há linha
 */
export function linhaDeOndeFicamAsObras() {
  if (!modoServidor()) return TEXTOS_DE_ONDE_FICAM_AS_OBRAS.semServidor;
  return entrouNoServidor() ? '' : TEXTOS_DE_ONDE_FICAM_AS_OBRAS.semConta;
}

// ───────────────────────── "Guardar na nuvem": a função do Mais e o cartão do início (seção 6.3) ─────────────────────────

const CHAVE_DO_CARTAO_DA_NUVEM = 'servidor-cartao-da-nuvem'; // goi-servidor-cartao-da-nuvem: { visto } (data e hora)

/** O cartão discreto do início aparece no máximo uma vez a cada 7 dias. */
export const INTERVALO_DO_CARTAO_DA_NUVEM_MS = 7 * 24 * 60 * 60 * 1000;

/** O texto do cartão discreto do início (modo servidor, sem conta, com obra). */
export const CARTAO_DA_NUVEM = Object.freeze({
  texto: 'As suas obras estão só neste aparelho. Para guardar na nuvem, entre com o seu número.',
  sim: 'Guardar na nuvem',
  nao: 'Agora não',
});

/**
 * A função "Guardar na nuvem" (grupo Mais) aparece? Só no modo servidor, sem conta na nuvem e com a conta não apagada
 * (conta apagada: a tela diz isso, sem chamar para entrar de novo).
 */
export function mostrarGuardarNaNuvem() {
  return modoServidor() && !entrouNoServidor() && !contaApagadaNaNuvem();
}

let cartaoDispensadoNaVisita = false;

/**
 * Regra pura do cartão discreto do início.
 * @param {{modoServidor: boolean, entrou: boolean, contaApagada: boolean, temObra: boolean, vistoEm: number|null,
 *   agora: number, dispensadoNaVisita: boolean}} o vistoEm: quando apareceu da última vez (ms) ou null
 * @returns {boolean}
 */
export function cartaoDaNuvemAparece(o) {
  if (!o || !o.modoServidor || o.entrou || o.contaApagada || !o.temObra || o.dispensadoNaVisita) return false;
  return !Number.isFinite(o.vistoEm) || o.agora - o.vistoEm >= INTERVALO_DO_CARTAO_DA_NUVEM_MS;
}

/**
 * O cartão discreto do início aparece agora? (modo servidor, sem conta, com uma obra da conta deste aparelho, uma vez
 * a cada 7 dias; "Agora não" não pergunta de novo na visita). Quem mostra chama marcarCartaoDaNuvemVisto().
 * @returns {Promise<boolean>}
 */
export async function cartaoDaNuvemNoInicio() {
  if (!mostrarGuardarNaNuvem() || cartaoDispensadoNaVisita) return false;
  const conta = sessao.contaAtivaId();
  const obras = await dados.listar('obras');
  const temObra = obras.some((o) => o && o.exemplo !== true && o.simulado !== true && (!conta || o.titular === conta));
  const m = dados.local.ler(CHAVE_DO_CARTAO_DA_NUVEM);
  const vistoEm = m && typeof m.visto === 'string' ? Date.parse(m.visto) : null;
  return cartaoDaNuvemAparece({
    modoServidor: true, entrou: false, contaApagada: false, temObra, vistoEm: Number.isFinite(vistoEm) ? vistoEm : null, agora: tempo.milissegundos(), dispensadoNaVisita: false,
  });
}

/** O cartão apareceu na tela: conta a semana a partir de agora. */
export function marcarCartaoDaNuvemVisto() {
  dados.local.gravar(CHAVE_DO_CARTAO_DA_NUVEM, { visto: tempo.agora() });
}

/** "Agora não" no cartão: não aparece de novo nesta visita (e a semana conta de agora). */
export function dispensarCartaoDaNuvem() {
  cartaoDispensadoNaVisita = true;
  marcarCartaoDaNuvemVisto();
}

/** Id deste aparelho para o servidor (16 letras e dígitos sorteados; nada da pessoa). */
export function dispositivoDoServidor() {
  const atual = dados.local.ler(CHAVE_DO_DISPOSITIVO);
  if (typeof atual === 'string' && FORMATO_DO_DISPOSITIVO.test(atual)) return atual;
  const novo = dados.idAleatorio(16);
  dados.local.gravar(CHAVE_DO_DISPOSITIVO, novo);
  return novo;
}

function tipoDeAparelho() {
  const agente = typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string' ? navigator.userAgent : '';
  if (/Android/i.test(agente)) return 'android';
  if (/iPhone|iPad|iPod/i.test(agente)) return 'ios';
  if (/Windows|Macintosh|Linux|CrOS/i.test(agente)) return 'computador';
  return 'outro';
}

// ───────────────────────── chamadas ao servidor ─────────────────────────

function semRede() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function ehBytes(corpo) {
  return (typeof Blob !== 'undefined' && corpo instanceof Blob) || corpo instanceof ArrayBuffer || ArrayBuffer.isView(corpo);
}

async function buscar(url, init, tempoMaximo, sinalDeFora) {
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), tempoMaximo);
  const cortar = () => controle.abort();
  if (sinalDeFora) {
    if (sinalDeFora.aborted) controle.abort();
    else sinalDeFora.addEventListener('abort', cortar, { once: true });
  }
  try {
    return await pedirAoServidorDaNuvem(url, { ...init, signal: controle.signal });
  } catch {
    if (sinalDeFora && sinalDeFora.aborted) throw new ErroDoServidor('cortada');
    throw new ErroDoServidor(semRede() ? 'sem-rede' : 'fora-do-ar');
  } finally {
    clearTimeout(relogio);
    if (sinalDeFora) sinalDeFora.removeEventListener('abort', cortar);
  }
}

async function lerJson(resposta) {
  try {
    const texto = await resposta.text();
    return texto ? JSON.parse(texto) : null;
  } catch {
    return null;
  }
}

/**
 * Troca o token de acesso vencido pelo de renovação (uma aba por vez em todo o aparelho). Se outra aba já trocou,
 * usa o novo. Renovação recusada (vencida ou reusada): a sessão some deste aparelho e a pessoa entra de novo.
 * @returns {Promise<object|null>} a sessão nova, ou null se acabou
 */
function renovarSessao(tokenQueFalhou) {
  return dados.emOrdemNoAparelho(FILA_DA_RENOVACAO, async () => {
    const s = sessaoGuardada();
    if (!s) return null;
    if (s.token !== tokenQueFalhou) return s;
    const resposta = await buscar(`${s.endereco}/v1/entrar/renovar`, {
      method: 'POST',
      headers: { Accept: 'application/json', Authorization: `Bearer ${s.renovar}` },
      body: null,
    }, TEMPO_DA_CHAMADA);
    const j = await lerJson(resposta);
    if (resposta.status === 401) {
      // 'conta-apagada': a conta foi apagada em outro aparelho; a tela diz isso, sem chamar para entrar de novo.
      if (j && j.erro === 'conta-apagada') marcarContaApagada();
      esquecerSessaoLocal();
      return null;
    }
    if (!resposta.ok) throw new ErroDoServidor((j && j.erro) || 'recusou', { status: resposta.status, extra: j });
    if (!j || !tokenValido(j.token) || !tokenValido(j.renovar)) throw new ErroDoServidor('resposta-estranha', { status: resposta.status });
    const nova = { ...s, token: j.token, renovar: j.renovar, acessoAte: j.acessoAte || null, renovarAte: j.renovarAte || null };
    dados.local.gravar(CHAVE_DA_SESSAO, nova);
    return nova;
  });
}

/**
 * Chama o servidor configurado. O token vai só no cabeçalho Authorization; token vencido é renovado uma vez e a
 * chamada se repete. Lança ErroDoServidor sem servidor, sem rede, fora do ar ou com a sessão vencida; as outras
 * respostas voltam como estão (ok, status, json).
 * @param {string} caminho começa com /v1/
 * @param {{metodo?: string, corpo?: any, tipo?: string, semToken?: boolean, tempoMaximo?: number, sinal?: AbortSignal,
 *   bytes?: boolean}} [o] corpo: objeto (vira JSON) ou bytes (Blob/ArrayBuffer, vão exatamente como estão);
 *   bytes: true devolve o corpo da resposta em `blob`
 * @returns {Promise<{ok: boolean, status: number, json: any, blob?: Blob}>}
 */
export async function chamarServidor(caminho, o = {}) {
  const endereco = enderecoDoServidor();
  if (!endereco) throw new ErroDoServidor('sem-servidor');
  if (typeof caminho !== 'string' || !caminho.startsWith('/v1/')) throw new TypeError('caminho do servidor inválido');
  if (semRede()) throw new ErroDoServidor('sem-rede');
  let s = o.semToken ? null : sessaoGuardada();
  if (!o.semToken && !s) throw new ErroDoServidor('sessao-vencida', { status: 401 });
  const montar = (sessaoAtual) => {
    const cabecalhos = { Accept: 'application/json' };
    if (sessaoAtual) cabecalhos.Authorization = `Bearer ${sessaoAtual.token}`;
    let body = null;
    if (o.corpo !== undefined && o.corpo !== null) {
      if (ehBytes(o.corpo)) {
        body = o.corpo;
        cabecalhos['Content-Type'] = o.tipo || (o.corpo.type) || 'application/octet-stream';
      } else {
        body = JSON.stringify(o.corpo);
        cabecalhos['Content-Type'] = 'application/json';
      }
    }
    return { method: o.metodo || 'GET', headers: cabecalhos, body };
  };
  const tempoMaximo = o.tempoMaximo || TEMPO_DA_CHAMADA;
  let resposta = await buscar(endereco + caminho, montar(s), tempoMaximo, o.sinal);
  if (resposta.status === 401 && s) {
    const j = await lerJson(resposta);
    const codigo = j && j.erro;
    if (codigo === 'sessao-revogada') {
      esquecerSessaoLocal();
      throw new ErroDoServidor('sessao-vencida', { status: 401 });
    }
    if (codigo === 'conta-apagada') {
      marcarContaApagada();
      esquecerSessaoLocal();
      throw new ErroDoServidor('conta-apagada', { status: 401 });
    }
    s = await renovarSessao(s.token);
    if (!s) throw new ErroDoServidor(contaApagadaNaNuvem() ? 'conta-apagada' : 'sessao-vencida', { status: 401 });
    resposta = await buscar(endereco + caminho, montar(s), tempoMaximo, o.sinal);
    if (resposta.status === 401) {
      const j2 = await lerJson(resposta);
      if (j2 && j2.erro === 'conta-apagada') marcarContaApagada();
      esquecerSessaoLocal();
      throw new ErroDoServidor(contaApagadaNaNuvem() ? 'conta-apagada' : 'sessao-vencida', { status: 401 });
    }
  }
  if (o.bytes && resposta.ok) return { ok: true, status: resposta.status, json: null, blob: await resposta.blob() };
  return { ok: resposta.ok, status: resposta.status, json: await lerJson(resposta) };
}

/**
 * Situação do servidor (GET /v1/status), lida uma vez por visita para cada endereço (guardada só quando respondeu).
 * Sem servidor ou sem resposta: null.
 */
let statusLido = null; // { endereco, promessa }
export async function statusDoServidor() {
  if (!modoServidor()) return null;
  const endereco = enderecoDoServidor();
  if (!statusLido || statusLido.endereco !== endereco) {
    const lido = { endereco, promessa: null };
    lido.promessa = chamarServidor('/v1/status', { semToken: true })
      .then((r) => (r.ok && r.json && r.json.ok === true ? r.json : null))
      .catch(() => null)
      .then((j) => {
        if (!j && statusLido === lido) statusLido = null;
        return j;
      });
    statusLido = lido;
  }
  return statusLido.promessa;
}

// ───────────────────────── entrar pelo número ─────────────────────────

/** Texto simples para um erro da entrada. */
export function textoDoErroDeEntrar(motivo, esperarSegundos = 0) {
  const base = TEXTOS_DE_ENTRAR[motivo] || TEXTOS_DE_ENTRAR.outro;
  if (!base.includes('{tempo}')) return base;
  const minutos = Math.max(1, Math.ceil((Number(esperarSegundos) || 60) / 60));
  return base.replace('{tempo}', minutos === 1 ? '1 minuto' : `${minutos} minutos`);
}

function erroDeEntrar(motivo, extra = {}) {
  const m = TEXTOS_DE_ENTRAR[motivo] ? motivo : (motivo === 'campo-invalido' ? 'outro' : (motivo || 'outro'));
  return { ok: false, motivo: m, texto: textoDoErroDeEntrar(m, extra.esperar), ...(extra.restam !== undefined ? { restam: extra.restam } : {}), ...(extra.esperar ? { esperar: extra.esperar } : {}) };
}

/**
 * Número como o servidor recebe: DDD + 9 + 8 dígitos (11 dígitos), sem o 55 do país. '' se não serve.
 * @param {string} celular
 */
export function telefoneParaOServidor(celular) {
  let d = soDigitos(celular);
  if (d.length === 13 && d.startsWith('55')) d = d.slice(2);
  return d.length === 11 && d[2] === '9' ? d : '';
}

/**
 * Pede o código de entrada ao servidor, por WhatsApp ou SMS.
 * @param {string} celular
 * @param {'whatsapp'|'sms'} [canal]
 * @returns {Promise<{ok: true, telefone: string, canal: string, reenviarEmSegundos: number, codigoSimulado: string|null}
 *   | {ok: false, motivo: string, texto: string, esperar?: number}>}
 *   codigoSimulado: só num servidor de demonstração (o código volta para aparecer na tela, com o selo "simulação").
 */
export async function pedirCodigoDoServidor(celular, canal = 'whatsapp') {
  await prepararServidor();
  if (!modoServidor()) return erroDeEntrar('sem-servidor');
  const telefone = telefoneParaOServidor(celular);
  if (!telefone) return erroDeEntrar('telefone-invalido');
  const meio = canal === 'sms' ? 'sms' : 'whatsapp';
  let r;
  try {
    r = await chamarServidor('/v1/entrar/codigo', { metodo: 'POST', corpo: { telefone, canal: meio }, semToken: true });
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return erroDeEntrar(erro.motivo);
    throw erro;
  }
  const j = r.json || {};
  if (!r.ok || j.ok !== true) return erroDeEntrar(j.erro, j);
  const reenviar = Date.parse(j.reenviarEm);
  const espera = Number.isFinite(reenviar) ? Math.round((reenviar - tempo.milissegundos()) / 1000) : 60;
  return {
    ok: true,
    telefone,
    canal: j.canal === 'sms' ? 'sms' : 'whatsapp',
    reenviarEmSegundos: Math.min(15 * 60, Math.max(0, espera)),
    codigoSimulado: typeof j.codigoSimulado === 'string' && /^\d{6}$/.test(j.codigoSimulado) ? j.codigoSimulado : null,
  };
}

/**
 * Confere o código e entra na conta da nuvem. Em seguida (seção 6.5): junta a conta do aparelho com a da nuvem
 * (troca o id local se o número já tinha conta), manda o perfil e põe tudo o que sincroniza na fila (as obras em que a
 * pessoa é titular sobem para a conta, sem perder e sem duplicar). A senha nenhuma vai junto: o servidor não pede.
 * @param {string} telefone o que pedirCodigoDoServidor devolveu
 * @param {string} codigo os 6 dígitos
 * @param {string} [cpf] o CPF digitado (só para os Tijolos do app grátis do cadastro, uma vez por CPF). Vai para o
 *   servidor e não fica no aparelho; vazio: não vai. O servidor guarda só um código que não dá para ler de volta.
 * Se a conta deste aparelho já tinha entrado com OUTRO número, ela não vai junto e não muda: quem entra fica na própria
 * conta (outroNumero: true), e as obras da outra conta continuam no aparelho, sem subir para esta.
 * fila: quantos registros entraram na fila da nuvem; obras: quantas obras deste aparelho sobem (sync.quantasObrasSobem).
 * cpf (quando foi um CPF): bonus 'recebe' | 'ja-tinha' | 'ja-usado' | null (não deu para guardar agora) e o texto.
 * @returns {Promise<{ok: true, conta: {id: string, nova: boolean}, trocou: boolean, outroNumero: boolean, fila: number, obras: number,
 *   cpf: {bonus: string|null, texto: string}|null}
 *   | {ok: false, motivo: string, texto: string, restam?: number, esperar?: number}>}
 */
export async function confirmarCodigoDoServidor(telefone, codigo, cpf = '') {
  await prepararServidor();
  if (!modoServidor()) return erroDeEntrar('sem-servidor');
  const tel = telefoneParaOServidor(telefone);
  if (!tel) return erroDeEntrar('telefone-invalido');
  const digitos = soDigitos(codigo);
  if (digitos.length !== 6) return erroDeEntrar('codigo-errado');
  const cpfDigitado = String(cpf ?? '').trim();
  const cpfNormal = cpfDigitado ? normalizarCpf(cpfDigitado) : null;
  if (cpfDigitado && !cpfNormal) return erroDeEntrar('cpf-invalido');
  // A conta deste aparelho só vai junto (e só vira a da nuvem) se for da mesma pessoa: sem número, ou com este número.
  // Conta que já entrou com OUTRO número (alguém saiu da nuvem e outra pessoa entra neste aparelho) fica como está, com
  // as obras dela; quem entra começa na própria conta.
  const contaLocal = await sessao.contaAtiva();
  const outroNumero = contaDeOutroNumero(contaLocal, tel);
  const contaDoAparelho = contaLocal && !outroNumero ? contaLocal.id : null;
  const corpo = { telefone: tel, codigo: digitos, dispositivo: dispositivoDoServidor(), aparelho: APARELHOS.includes(tipoDeAparelho()) ? tipoDeAparelho() : 'outro' };
  if (contaDoAparelho && contaDoAparelho.length >= 8) corpo.contaDoAparelho = contaDoAparelho;
  if (cpfNormal) corpo.cpf = cpfNormal;
  let r;
  try {
    r = await chamarServidor('/v1/entrar/confirmar', { metodo: 'POST', corpo, semToken: true });
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return erroDeEntrar(erro.motivo);
    throw erro;
  }
  const j = r.json || {};
  if (!r.ok) return erroDeEntrar(j.erro, j);
  if (!tokenValido(j.token) || !tokenValido(j.renovar) || !j.conta || !dados.idValido(j.conta.id)) return erroDeEntrar('outro');
  guardarSessao({
    endereco: enderecoDoServidor(),
    conta: j.conta.id,
    token: j.token,
    renovar: j.renovar,
    acessoAte: typeof j.acessoAte === 'string' ? j.acessoAte : null,
    renovarAte: typeof j.renovarAte === 'string' ? j.renovarAte : null,
    telefoneFinal: tel.slice(-4),
    entrouEm: tempo.agora(),
  });
  const { trocou } = await juntarContaDoAparelho(j.conta.id, tel, { outroNumero });
  await juntarPerfilComANuvem().catch((erro) => console.warn('O perfil não foi para a nuvem agora:', erro && erro.message ? erro.message : erro));
  let fila = 0;
  let obras = 0;
  try {
    const sync = await import('./sync.js');
    fila = await sync.depoisDeEntrar();
    obras = await sync.quantasObrasSobem();
  } catch (erro) {
    console.warn('A fila da nuvem não começou agora:', erro && erro.message ? erro.message : erro);
  }
  // Prumo: pergunta logo se a conta tem autorizações, sem esperar ("Autorizações" aparece no grupo Dinheiro e na barra
  // num aparelho novo, depois de "Apagar os dados" ou de sair e entrar, mesmo com o crédito desligado). Sem o Prumo no
  // app (sem a política), a entrada nem existe: nada é perguntado.
  import('./prumo.js').then(async (p) => { if (await p.prumoNoApp()) await p.temAutorizacoes(); }).catch(() => {});
  return { ok: true, conta: { id: j.conta.id, nova: j.conta.nova === true }, trocou, outroNumero, fila, obras, cpf: cpfNormal ? respostaDoCpf(j.cpf) : null };
}

/** O que o servidor disse do CPF informado ao entrar, só com o que o app mostra (o CPF nunca volta). */
function respostaDoCpf(c) {
  const bonus = c && ['recebe', 'ja-tinha', 'ja-usado'].includes(c.bonus) ? c.bonus : null;
  if (bonus === 'ja-usado') return { bonus, texto: TEXTO_DO_BONUS_JA_USADO };
  if (bonus === 'recebe') return { bonus, texto: 'Os Tijolos grátis do cadastro já estão na sua conta.' };
  if (bonus === 'ja-tinha') return { bonus, texto: '' };
  if (c && c.erro === 'cpf-ja-informado') return { bonus: null, texto: 'Esta conta já tem outro CPF guardado. Nada mudou.' };
  return { bonus: null, texto: c ? 'O CPF não foi guardado agora. Você pode informar depois, em Tijolos do app.' : '' };
}

/**
 * Ao entrar: o perfil deste aparelho (o nome e o que a pessoa já respondeu nas boas-vindas, no Meu perfil e nas
 * perguntas rápidas) sobe para a conta da nuvem, e o que a conta já sabia (respondido em outro aparelho) desce para
 * cá: o app não pergunta de novo. A regra de juntar é do servidor; o jeito de ler e gravar o perfil no aparelho é de
 * js/perfil.js (carregado só aqui, para este arquivo não depender das telas).
 */
async function juntarPerfilComANuvem() {
  let perfil = null;
  try {
    perfil = await import('../perfil.js');
  } catch {
    perfil = null;
  }
  if (perfil && typeof perfil.sincronizarComANuvem === 'function') return perfil.sincronizarComANuvem();
  return enviarPerfil();
}

/**
 * A conta deste aparelho já entrou na nuvem com outro número? (celular guardado e diferente do que está entrando)
 * @param {object|null} conta
 * @param {string} telefone o número que está entrando
 */
export function contaDeOutroNumero(conta, telefone) {
  const dela = limparCelular(conta && conta.celular);
  return Boolean(dela) && dela !== limparCelular(telefone);
}

/**
 * Sai da conta da nuvem neste aparelho. As obras, a conta do aparelho e tudo o que está guardado aqui ficam; só a
 * sessão, o cursor e a fila da nuvem (e o que o Prumo guardou da conta) são esquecidos. O servidor é avisado (a sessão
 * dele acaba), se houver internet.
 */
export async function sairDoServidor() {
  const s = sessaoGuardada();
  esquecerSessaoLocal();
  try {
    const sync = await import('./sync.js');
    sync.esquecerNuvem();
  } catch { /* sem a sincronização carregada, nada a esquecer */ }
  await esquecerPrumoDaConta();
  if (!s || semRede()) return;
  try {
    await buscar(`${s.endereco}/v1/entrar/sair`, { method: 'POST', headers: { Accept: 'application/json', Authorization: `Bearer ${s.token}` }, body: null }, TEMPO_DA_CHAMADA);
  } catch { /* sem resposta: a sessão do servidor vence sozinha */ }
}

// ───────────────────────── conta do aparelho x conta da nuvem ─────────────────────────

const ID_COMPRIDO = 12;

/**
 * Troca um id por outro dentro de um valor (texto, lista ou objeto, chaves incluídas), sem mudar o original.
 * Id comprido (12+ letras, como os do app) troca também dentro de textos maiores ("gratis<id>c1", "contas/<id>");
 * id curto troca só o texto igual. PEDIDO PARA A INTEGRAÇÃO: mover para js/nucleo/ (seção 6.5, trocarContaLocal).
 * @returns {*} o valor novo
 */
export function trocarIdNoValor(valor, velho, novo) {
  if (typeof valor === 'string') {
    if (valor === velho) return novo;
    return velho.length >= ID_COMPRIDO && valor.includes(velho) ? valor.split(velho).join(novo) : valor;
  }
  if (Array.isArray(valor)) return valor.map((v) => trocarIdNoValor(v, velho, novo));
  if (valor && typeof valor === 'object') {
    const saida = {};
    for (const [k, v] of Object.entries(valor)) saida[trocarIdNoValor(k, velho, novo)] = trocarIdNoValor(v, velho, novo);
    return saida;
  }
  return valor;
}

function contemId(valor, velho) {
  if (typeof valor === 'string') return valor === velho || (velho.length >= ID_COMPRIDO && valor.includes(velho));
  if (Array.isArray(valor)) return valor.some((v) => contemId(v, velho));
  if (valor && typeof valor === 'object') return Object.entries(valor).some(([k, v]) => contemId(k, velho) || contemId(v, velho));
  return false;
}

/**
 * O número já tinha conta na nuvem com outro id: troca o id da conta deste aparelho pelo da nuvem em todo documento
 * que aponta para ela (obras.titular, membros.conta, tijolos.conta, …) e nas chaves locais, em uma transação só.
 * Documento cujo id leva o id da conta (os grátis do mês, a marca do pacote) nasce com o id novo e o velho é removido.
 * @returns {Promise<number>} quantos documentos mudaram
 */
export async function trocarContaLocal(velho, novo) {
  if (!dados.idValido(velho) || !dados.idValido(novo) || velho === novo) return 0;
  const pares = [];
  for (const { colecao, doc } of await dados.tudo()) {
    if (!doc || !contemId(doc, velho)) continue;
    const limpo = {};
    for (const [k, v] of Object.entries(doc)) if (!k.startsWith('_')) limpo[k] = v;
    const trocado = trocarIdNoValor(limpo, velho, novo);
    if (trocado.id !== doc.id) {
      // O id muda: o documento nasce com o id novo (se ainda não existe) e o velho fica removido.
      if (!(await dados.ler(colecao, trocado.id))) pares.push({ colecao, doc: trocado });
      if (!doc.removido) pares.push({ colecao, doc: { ...limpo, removido: true } });
    } else {
      pares.push({ colecao, doc: trocado });
    }
  }
  if (pares.length) await dados.gravarVarios(pares);
  for (const chave of dados.local.chaves()) {
    if (!chave.includes(velho) || chave === `goi-${CHAVE_DA_SESSAO}`) continue;
    const valor = dados.local.ler(chave);
    dados.local.gravar(chave.split(velho).join(novo), trocarIdNoValor(valor, velho, novo));
    dados.local.apagar(chave);
  }
  return pares.length;
}

async function juntarContaDoAparelho(idDaNuvem, telefone, o = {}) {
  const local = sessao.contaAtivaId();
  let trocou = false;
  // Conta de outro número: não troca nada dela (as obras dela continuam com ela, neste aparelho).
  if (local && local !== idDaNuvem && !o.outroNumero) {
    await trocarContaLocal(local, idDaNuvem);
    trocou = true;
  }
  let conta = await dados.ler('contas', idDaNuvem);
  if (!conta || conta.removido) {
    conta = await dados.gravar('contas', {
      id: idDaNuvem,
      nome: '',
      celular: telefone,
      perfis: ['construir'],
      assinatura: { plano: 'nenhum', periodo: null, desde: null, ate: null },
    });
    await darBoasVindas(idDaNuvem);
  } else if (conta.celular !== telefone) {
    await dados.alterar('contas', idDaNuvem, { celular: telefone });
  }
  sessao.entrar(idDaNuvem);
  return { trocou };
}

// ───────────────────────── perfil (campo a campo; seção 2.3) ─────────────────────────

/** Os únicos campos do perfil que vão para a nuvem. Nunca CPF, endereço, e-mail nem data de nascimento. */
export const CAMPOS_DO_PERFIL = Object.freeze(['nome', 'estado', 'cidade', 'objetivo', 'papelNaObra', 'oficio']);

function dataValida(texto) {
  return typeof texto === 'string' && Number.isFinite(Date.parse(texto));
}

/**
 * Quando o nome da conta foi escrito: `nomeEm` (gravado ao criar a conta e ao mudar o nome por mudarNomeDaConta ou
 * pela nuvem); em conta antiga, sem `nomeEm`, o `criadoEm` (o nome nasceu com ela). Nunca o `atualizadoEm`, que muda
 * por outras coisas (o número ao entrar, a troca do id).
 * @param {object} conta
 * @returns {string} data ISO
 */
export function momentoDoNome(conta) {
  if (conta && dataValida(conta.nomeEm)) return conta.nomeEm;
  if (conta && dataValida(conta.criadoEm)) return conta.criadoEm;
  return tempo.agora();
}

/**
 * Manda campos do perfil para a nuvem; a regra de juntar fica no servidor (o mais novo ganha, resposta ganha de
 * dedução, vazio não apaga o preenchido). Sem campos, manda o nome da conta deste aparelho (resposta da pessoa), com
 * a data em que o nome foi escrito (momentoDoNome). O nome que ficou na nuvem (o que ganhou) volta para a conta do
 * aparelho, com a data dele.
 * @param {Record<string, {valor: any, origem: 'resposta'|'deducao', em: string}>} [campos]
 * @returns {Promise<{ok: boolean, perfil?: object}>}
 */
export async function enviarPerfil(campos = null) {
  if (!entrouNoServidor()) return { ok: false };
  const conta = await sessao.contaAtiva();
  let saida = {};
  if (campos && typeof campos === 'object') {
    for (const campo of CAMPOS_DO_PERFIL) {
      const v = campos[campo];
      if (v && typeof v === 'object' && ['resposta', 'deducao'].includes(v.origem) && typeof v.em === 'string') saida[campo] = { valor: v.valor, origem: v.origem, em: v.em };
    }
  } else if (conta && typeof conta.nome === 'string' && conta.nome.trim()) {
    saida = { nome: { valor: conta.nome.trim().slice(0, 80), origem: 'resposta', em: momentoDoNome(conta) } };
  }
  let r;
  if (Object.keys(saida).length) r = await chamarServidor('/v1/perfil', { metodo: 'POST', corpo: { campos: saida } });
  else r = await chamarServidor('/v1/perfil');
  if (!r.ok || !r.json || typeof r.json.perfil !== 'object') return { ok: false };
  const perfil = r.json.perfil || {};
  const daNuvem = perfil.nome && typeof perfil.nome === 'object' ? perfil.nome : null;
  const nome = daNuvem && typeof daNuvem.valor === 'string' ? daNuvem.valor.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (conta && nome && nome !== String(conta.nome || '').trim()) {
    // O servidor já juntou pelo mais novo: o nome dele é o que vale, com a data dele.
    await dados.alterar('contas', conta.id, { nome, nomeEm: dataValida(daNuvem.em) ? daNuvem.em : tempo.agora() });
  }
  return { ok: true, perfil };
}

/**
 * Muda o nome da conta deste aparelho, com a data (nomeEm). Na nuvem, manda o nome novo para o perfil. Telas que
 * mudam o nome usam esta função (não gravam `nome` direto).
 * @param {string} nome
 * @returns {Promise<{ok: boolean, motivo?: 'sem-conta'|'falta-nome', nuvem?: boolean}>}
 */
export async function mudarNomeDaConta(nome) {
  const conta = await sessao.contaAtiva();
  if (!conta) return { ok: false, motivo: 'sem-conta' };
  const limpo = String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!limpo) return { ok: false, motivo: 'falta-nome' };
  await dados.alterar('contas', conta.id, { nome: limpo, nomeEm: tempo.agora() });
  let nuvem = false;
  if (entrouNoServidor()) {
    try {
      nuvem = (await enviarPerfil()).ok;
    } catch {
      nuvem = false; // sem internet: vai na próxima entrada (enviarPerfil manda o nome com a data dele)
    }
  }
  return { ok: true, nuvem };
}

// ───────────────────────── convite de verdade (modo servidor) ─────────────────────────

/**
 * O convite desta obra vai pela nuvem? Modo servidor e obra de verdade (a obra de exemplo e a simulada nunca sobem:
 * o convite delas segue de demonstração).
 * @param {object|null} obra
 * @returns {boolean}
 */
export function conviteVaiPelaNuvem(obra) {
  return modoServidor() && Boolean(obra) && obra.exemplo !== true && obra.simulado !== true;
}

/** Textos simples das recusas de criarConviteNoServidor e cancelarConviteNoServidor (telas de convidar e enviar). */
export const TEXTOS_DO_CONVITE_NA_NUVEM = Object.freeze({
  'sem-conta': 'Para convidar alguém para esta obra, entre com o seu número.',
  'telefone-invalido': 'Digite o celular com DDD, como (00) 00000-0000.',
  'campo-invalido': 'Confira o papel e as disciplinas escolhidos.',
  'ja-participa': 'Este número já participa da obra.',
  papel: 'O seu papel nesta obra não permite convidar este papel.',
  'obra-fechada': 'A obra está fechada. Para convidar, reabra a obra.',
  'convites-demais': 'Há muitos convites esperando resposta. Espere alguém aceitar ou cancele um convite.',
  'nao-encontrado': 'Esta obra ainda não está na nuvem. Confira em Configurações › Nuvem e tente de novo.',
  'fora-da-obra': 'Você não participa mais desta obra.',
  'obra-apagada': 'Esta obra foi apagada pelo titular.',
  'sem-rede': 'Sem internet agora. O convite pela nuvem precisa de internet.',
  'fora-do-ar': 'A nuvem não respondeu agora. Tente de novo daqui a pouco.',
  'sessao-vencida': 'Entre de novo com o seu número para convidar.',
  'conta-apagada': TEXTO_DA_CONTA_APAGADA,
  limite: 'Muitos convites seguidos. Tente de novo mais tarde.',
  outro: 'Não deu para criar o convite agora. Tente de novo.',
});

/** O texto da recusa de um convite pela nuvem (TEXTOS_DO_CONVITE_NA_NUVEM; 'outro' para motivo desconhecido). */
export function textoDoConviteNaNuvem(motivo) {
  return TEXTOS_DO_CONVITE_NA_NUVEM[motivo] || TEXTOS_DO_CONVITE_NA_NUVEM.outro;
}

/**
 * Convida alguém para a obra pelo servidor (o número é conferido lá: o link só abre para quem tem esse número).
 * Sem internet ou sem resposta, devolve o motivo (não lança).
 * @param {string} obraId
 * @param {{telefone: string, papel: string, permissoes?: string[], disciplinas?: string[]}} o
 * @returns {Promise<{ok: true, convite: string, papel: string, link: string} | {ok: false, motivo: string}>}
 */
export async function criarConviteNoServidor(obraId, o = {}) {
  if (!entrouNoServidor()) return { ok: false, motivo: 'sem-conta' };
  if (!dados.idValido(obraId) || !PAPEIS_DO_CONVITE.includes(o.papel)) return { ok: false, motivo: 'campo-invalido' };
  const telefone = telefoneParaOServidor(o.telefone);
  if (!telefone) return { ok: false, motivo: 'telefone-invalido' };
  const corpo = { telefone, papel: o.papel };
  if (Array.isArray(o.permissoes)) corpo.permissoes = o.permissoes;
  if (Array.isArray(o.disciplinas)) corpo.disciplinas = o.disciplinas;
  let r;
  try {
    r = await chamarServidor(`/v1/obras/${obraId}/convites`, { metodo: 'POST', corpo });
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return { ok: false, motivo: erro.motivo };
    throw erro;
  }
  if (r.status === 404) return { ok: false, motivo: 'nao-encontrado' };
  if (!r.ok || !r.json || !r.json.convite || !conviteValido(r.json.convite.id) || !PAPEIS_DO_CONVITE.includes(r.json.convite.papel)) return { ok: false, motivo: (r.json && r.json.erro) || 'recusou' };
  const { id, papel } = r.json.convite;
  let link;
  try {
    link = linkDoConvite(id, papel, o.base || undefined);
  } catch {
    // Fora de uma página (sem endereço do app): só a parte do convite.
    link = `#convite-${id}-${papel}`;
  }
  return { ok: true, convite: id, papel, link };
}

/**
 * Cancela no servidor um convite que ainda espera resposta (DELETE /v1/obras/:obra/convites/:convite): o link deixa de
 * abrir a obra. Convite que o servidor não tem mais (aceito, trocado ou já cancelado) conta como cancelado.
 * @param {string} obraId
 * @param {string} convite
 * @returns {Promise<{ok: true} | {ok: false, motivo: string, texto: string}>}
 */
export async function cancelarConviteNoServidor(obraId, convite) {
  const recusa = (motivo) => ({ ok: false, motivo, texto: textoDoConviteNaNuvem(motivo) });
  if (!entrouNoServidor()) return recusa('sem-conta');
  if (!dados.idValido(obraId) || !conviteValido(convite)) return recusa('campo-invalido');
  let r;
  try {
    r = await chamarServidor(`/v1/obras/${obraId}/convites/${convite}`, { metodo: 'DELETE' });
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return recusa(erro.motivo);
    throw erro;
  }
  if (r.ok || r.status === 404) return { ok: true };
  return recusa((r.json && r.json.erro) || 'outro');
}

async function situacaoDoConviteNoServidor(convite, papel) {
  const nada = (estado) => ({ estado, membro: null, obra: null });
  if (!entrouNoServidor()) return nada('entrar');
  let r;
  try {
    r = await chamarServidor(`/v1/convites/${convite}`);
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return nada(erro.motivo === 'sessao-vencida' || erro.motivo === 'conta-apagada' ? 'entrar' : 'sem-rede');
    throw erro;
  }
  if (r.status === 410) return nada('cancelado');
  if (!r.ok || !r.json || !r.json.obra || !dados.idValido(r.json.obra.id)) return nada('desconhecido');
  if (r.json.papel !== papel) return nada('nao-confere');
  const obraId = r.json.obra.id;
  if (r.json.situacao !== 'aceito') {
    const a = await chamarServidor(`/v1/convites/${convite}/aceitar`, { metodo: 'POST', corpo: {} }).catch(() => null);
    if (!a || (!a.ok && a.status !== 409)) return nada(a && a.status === 410 ? 'cancelado' : 'desconhecido');
  }
  // A obra chega pela sincronização (só o que o papel deixa ler) e o papel vem do espelho dos membros.
  try {
    const sync = await import('./sync.js');
    await sync.sincronizar();
  } catch (erro) {
    console.warn('A obra do convite não chegou agora:', erro && erro.message ? erro.message : erro);
  }
  const conta = sessao.contaAtivaId();
  const obra = await dados.ler('obras', obraId);
  const membro = conta ? await dados.primeiro('membros', { obra: obraId, onde: (m) => m.conta === conta && m.situacao !== 'removido' }) : null;
  if (obra && !obra.removido && membro) return { estado: 'ja-participa', membro, obra };
  return { estado: 'aceito', membro: null, obra: null };
}

// ───────────────────────── gente da obra na nuvem (seção 2.4, regra do papel conferido no servidor) ─────────────────────────
// Na nuvem, quem decide quem participa da obra é o servidor. Cortar o acesso ou mudar o papel de quem está na nuvem
// passa PRIMEIRO pelo servidor; só com a resposta certa a tela grava no aparelho (histórico incluído). Se a tela gravar
// só aqui, a volta seguinte da sincronização espelha de novo o que vale no servidor (sync.js, marca do espelho).

/** Textos simples das respostas de tirarDaObraNoServidor e mudarPapelNoServidor. */
export const TEXTOS_DOS_MEMBROS = Object.freeze({
  papel: 'Só o titular da obra muda quem participa dela.',
  titular: 'O titular da obra não sai dela e não muda de papel.',
  'nao-encontrado': 'Esta pessoa já não participa da obra na nuvem.',
  'fora-da-obra': 'Você não participa mais desta obra.',
  'obra-apagada': 'Esta obra foi apagada pelo titular.',
  'sem-rede': 'Sem internet agora. Para mudar o acesso de quem está na nuvem, tente de novo com internet.',
  'fora-do-ar': 'A nuvem não respondeu agora. Nada mudou. Tente de novo daqui a pouco.',
  'sessao-vencida': 'Entre de novo com o seu número para mudar o acesso desta pessoa.',
  'conta-apagada': TEXTO_DA_CONTA_APAGADA,
  'sem-conta': 'Entre com o seu número para mudar o acesso de quem está na nuvem.',
  'campo-invalido': 'Confira o papel e as permissões escolhidos.',
  outro: 'Não deu certo. Nada mudou. Tente de novo.',
});

function erroDosMembros(motivo) {
  const m = TEXTOS_DOS_MEMBROS[motivo] ? motivo : 'outro';
  return { ok: false, motivo: m, texto: TEXTOS_DOS_MEMBROS[m] };
}

/**
 * Este membro está na nuvem? (a conta entrou e o membro veio do servidor, ou tem conta numa obra que sincroniza)
 * Quando true, cortar o acesso ou mudar o papel usa tirarDaObraNoServidor / mudarPapelNoServidor antes de gravar aqui.
 * @param {object} membro documento de `membros`
 * @returns {boolean}
 */
export function membroPelaNuvem(membro) {
  if (!membro || !entrouNoServidor() || !dados.idValido(membro.obra) || !dados.idValido(membro.conta)) return false;
  return membro.doServidor === true || obraNaNuvem(membro.obra);
}

async function chamarDosMembros(caminho, o) {
  if (!entrouNoServidor()) return { erro: erroDosMembros('sem-conta') };
  try {
    return { r: await chamarServidor(caminho, o) };
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return { erro: erroDosMembros(erro.motivo) };
    throw erro;
  }
}

/**
 * Tira a pessoa da obra no servidor (DELETE /v1/obras/:obra/membros/:conta; só o titular tira alguém). Depois do
 * `ok`, a pessoa não lê mais nada da obra na nuvem (403 fora-da-obra para ela).
 * @param {string} obraId
 * @param {string} contaId a conta da pessoa (membro.conta)
 * @returns {Promise<{ok: true} | {ok: false, motivo: string, texto: string}>}
 *   motivo 'nao-encontrado': a pessoa já não estava na obra na nuvem (a tela pode gravar o corte aqui)
 */
export async function tirarDaObraNoServidor(obraId, contaId) {
  if (!dados.idValido(obraId) || !dados.idValido(contaId)) return erroDosMembros('campo-invalido');
  const { r, erro } = await chamarDosMembros(`/v1/obras/${obraId}/membros/${contaId}`, { metodo: 'DELETE' });
  if (erro) return erro;
  if (r.ok) return { ok: true };
  return erroDosMembros(r.status === 404 ? 'nao-encontrado' : (r.json && r.json.erro) || 'outro');
}

/**
 * Muda o papel, as permissões ou as disciplinas de quem está na obra, no servidor (PUT; só o titular). O servidor
 * limpa as permissões pelo papel; a resposta traz o que ficou valendo.
 * @param {string} obraId
 * @param {string} contaId
 * @param {{papel?: string, permissoes?: string[], disciplinas?: string[]}} mudar
 * @returns {Promise<{ok: true, membro: {conta: string, papel: string, permissoes: string[], disciplinas: string[]}}
 *   | {ok: false, motivo: string, texto: string}>}
 */
export async function mudarPapelNoServidor(obraId, contaId, mudar = {}) {
  if (!dados.idValido(obraId) || !dados.idValido(contaId)) return erroDosMembros('campo-invalido');
  const corpo = {};
  if (mudar.papel !== undefined) {
    if (!PAPEIS_DO_CONVITE.includes(mudar.papel)) return erroDosMembros(mudar.papel === 'titular' ? 'titular' : 'campo-invalido');
    corpo.papel = mudar.papel;
  }
  if (mudar.permissoes !== undefined) {
    if (!Array.isArray(mudar.permissoes)) return erroDosMembros('campo-invalido');
    corpo.permissoes = mudar.permissoes.filter((x) => typeof x === 'string');
  }
  if (mudar.disciplinas !== undefined) {
    if (!Array.isArray(mudar.disciplinas)) return erroDosMembros('campo-invalido');
    corpo.disciplinas = mudar.disciplinas.filter((x) => typeof x === 'string');
  }
  const { r, erro } = await chamarDosMembros(`/v1/obras/${obraId}/membros/${contaId}`, { metodo: 'PUT', corpo });
  if (erro) return erro;
  if (r.ok && r.json && r.json.membro && typeof r.json.membro.papel === 'string') {
    const m = r.json.membro;
    const lista = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
    return { ok: true, membro: { conta: contaId, papel: m.papel, permissoes: lista(m.permissoes), disciplinas: lista(m.disciplinas) } };
  }
  return erroDosMembros(r.status === 404 ? 'nao-encontrado' : (r.json && r.json.erro) || 'outro');
}

// ───────────────────────── os seus dados na nuvem: baixar e apagar a conta (seção 2.3) ─────────────────────────

/** Textos simples de baixarMeusDados, pedirCodigoParaApagarConta e apagarContaDaNuvem. {tempo} vira "3 minutos". */
export const TEXTOS_DA_CONTA_NA_NUVEM = Object.freeze({
  limite: 'Você já pediu há pouco. Tente de novo em {tempo}.',
  indisponivel: 'Muita gente baixando agora. Tente de novo daqui a pouco.',
  'corpo-grande': 'São arquivos demais para baixar de uma vez. Baixe só os dados.',
  'sem-conta': 'Entre com o seu número para ver os seus dados na nuvem.',
  'sessao-vencida': 'Entre de novo com o seu número para continuar.',
  'conta-apagada': TEXTO_DA_CONTA_APAGADA,
  'sem-rede': TEXTOS_DE_ENTRAR['sem-rede'],
  'fora-do-ar': TEXTOS_DE_ENTRAR['fora-do-ar'],
  'tempo-esgotado': 'A nuvem demorou para responder. Tente de novo daqui a pouco.',
  'codigo-errado': TEXTOS_DE_ENTRAR['codigo-errado'],
  'codigo-vencido': TEXTOS_DE_ENTRAR['codigo-vencido'],
  tentativas: TEXTOS_DE_ENTRAR.tentativas,
  'envio-pausado': TEXTOS_DE_ENTRAR['envio-pausado'],
  'envio-falhou': TEXTOS_DE_ENTRAR['envio-falhou'],
  outro: TEXTOS_DE_ENTRAR.outro,
});

/** "3 minutos", "2 horas", "1 dia" (para esperas longas, como a do arquivo com fotos, uma vez por dia). */
function textoDaEspera(segundos) {
  const s = Math.max(1, Number(segundos) || 60);
  const minutos = Math.ceil(s / 60);
  if (minutos < 120) return minutos === 1 ? '1 minuto' : `${minutos} minutos`;
  const horas = Math.ceil(minutos / 60);
  if (horas < 48) return `${horas} horas`;
  const dias = Math.ceil(horas / 24);
  return dias === 1 ? '1 dia' : `${dias} dias`;
}

function erroDaConta(motivo, extra = {}) {
  const m = TEXTOS_DA_CONTA_NA_NUVEM[motivo] ? motivo : 'outro';
  const base = TEXTOS_DA_CONTA_NA_NUVEM[m];
  const texto = base.includes('{tempo}') ? base.replace('{tempo}', textoDaEspera(extra.esperar)) : base;
  return {
    ok: false, motivo: m, texto,
    ...(Number.isInteger(extra.restam) ? { restam: extra.restam } : {}),
    ...(Number.isInteger(extra.esperar) ? { esperar: extra.esperar } : {}),
  };
}

async function chamarDaConta(caminho, o) {
  if (!entrouNoServidor()) return { erro: erroDaConta('sem-conta') };
  try {
    return { r: await chamarServidor(caminho, o) };
  } catch (erro) {
    if (erro instanceof ErroDoServidor) return { erro: erroDaConta(erro.motivo) };
    throw erro;
  }
}

/**
 * Baixa o que a nuvem guarda da conta: só os dados (meus-dados.json, uma vez por hora) ou os dados e os arquivos das
 * obras (meus-dados.zip, uma vez por dia). O arquivo vem como está; quem chama entrega para a pessoa
 * (compartilhar.entregarArquivo).
 * @param {{zip?: boolean}} [o]
 * @returns {Promise<{ok: true, blob: Blob, nome: string} | {ok: false, motivo: string, texto: string, esperar?: number}>}
 */
export async function baixarMeusDados(o = {}) {
  const zip = o.zip === true;
  const { r, erro } = await chamarDaConta(zip ? '/v1/conta/exportar/zip' : '/v1/conta/exportar', {
    bytes: true,
    tempoMaximo: zip ? 10 * 60 * 1000 : TEMPO_DA_CHAMADA,
  });
  if (erro) return erro;
  if (!r.ok || !r.blob) return erroDaConta((r.json && r.json.erro) || 'outro', r.json || {});
  const tipo = zip ? 'application/zip' : 'application/json';
  const blob = r.blob.type === tipo ? r.blob : new Blob([r.blob], { type: tipo });
  return { ok: true, blob, nome: zip ? 'meus-dados.zip' : 'meus-dados.json' };
}

/**
 * Primeiro passo para apagar a conta da nuvem: o servidor manda um código para o número da conta (nunca para outro).
 * O código de entrar não apaga a conta; este código só apaga.
 * @param {'whatsapp'|'sms'} [canal]
 * @returns {Promise<{ok: true, canal: string, reenviarEmSegundos: number, codigoSimulado: string|null}
 *   | {ok: false, motivo: string, texto: string, esperar?: number}>}
 */
export async function pedirCodigoParaApagarConta(canal = 'whatsapp') {
  const meio = canal === 'sms' ? 'sms' : 'whatsapp';
  const { r, erro } = await chamarDaConta('/v1/conta/apagar/codigo', { metodo: 'POST', corpo: { canal: meio } });
  if (erro) return erro;
  const j = r.json || {};
  if (!r.ok || j.ok !== true) return erroDaConta(j.erro, j);
  const reenviar = Date.parse(j.reenviarEm);
  const espera = Number.isFinite(reenviar) ? Math.round((reenviar - tempo.milissegundos()) / 1000) : 60;
  return {
    ok: true,
    canal: j.canal === 'sms' ? 'sms' : 'whatsapp',
    reenviarEmSegundos: Math.min(15 * 60, Math.max(0, espera)),
    codigoSimulado: typeof j.codigoSimulado === 'string' && /^\d{6}$/.test(j.codigoSimulado) ? j.codigoSimulado : null,
  };
}

/**
 * Apaga a conta da nuvem de vez, com o código de apagar. Na nuvem: a conta, o perfil, as sessões, os Tijolos e as
 * obras em que a pessoa é titular; nas obras de outros, o que ela registrou fica sem o nome dela. Neste aparelho: a
 * sessão e a lista da nuvem são esquecidas; as obras e tudo o que está guardado aqui ficam.
 * @param {string} codigo os 6 dígitos
 * @returns {Promise<{ok: true, ficou: string[]} | {ok: false, motivo: string, texto: string, restam?: number}>}
 */
export async function apagarContaDaNuvem(codigo) {
  const digitos = soDigitos(codigo);
  if (digitos.length !== 6) return erroDaConta('codigo-errado');
  const { r, erro } = await chamarDaConta('/v1/conta/apagar', { metodo: 'POST', corpo: { codigo: digitos } });
  if (erro) return erro;
  const j = r.json || {};
  if (!r.ok || j.apagada !== true) return erroDaConta(j.erro, j);
  // A conta da nuvem acabou: a sessão daqui não vale mais (o servidor já derrubou todas).
  marcarContaApagada();
  esquecerSessaoLocal();
  try {
    const sync = await import('./sync.js');
    sync.esquecerNuvem();
  } catch { /* sem a sincronização carregada, nada a esquecer */ }
  return { ok: true, ficou: Array.isArray(j.ficou) ? j.ficou.filter((x) => typeof x === 'string') : [] };
}
