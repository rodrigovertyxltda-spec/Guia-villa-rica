// Serviço Auth: entrada no app.
// - Só com o nome (entrarSoComNome): é como o app abre nesta entrega, sem número e sem código.
// - Pelo número do celular: NESTA ENTREGA É SIMULAÇÃO. O código não é enviado por SMS nem por WhatsApp; ele aparece na tela.
// Ponto de troca para o real: manter as mesmas funções e trocar o que está dentro delas.
// A interface está descrita em docs/interfaces.md.

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import { darBoasVindas } from '../permissoes.js';
import * as tempo from '../tempo.js';
import { NOME } from '../marca.js';
import { PAPEIS, nomeDoPapel } from '../nucleo/papeis.js';
import { rotulo } from '../nucleo/modelo.js';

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
  const proxima = filaDeEntrada.then(async () => {
    const limpo = String(nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!limpo) return { ok: false, conta: null, nova: false, motivo: 'falta-nome' };
    const doNome = (c) => !c.removido && !c.celular && mesmoNome(c.nome, limpo);
    const acharConta = () => dados.primeiro('contas', { onde: doNome, ordem: 'criadoEm' });
    let existente = await acharConta();
    let conta = existente;
    if (!conta) {
      const nova = {
        nome: limpo,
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

/** Sai da conta neste aparelho. Os dados continuam guardados. */
export function sair() {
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

/** Frase que a tela do convite mostra ao abrir o link. */
export const TEXTO_DA_DEMONSTRACAO = 'Convite de demonstração: a obra compartilhada chega com o login real.';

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
    'É uma versão de teste do app: o convite mostra como ele funciona, e a obra compartilhada chega com o login real.',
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
