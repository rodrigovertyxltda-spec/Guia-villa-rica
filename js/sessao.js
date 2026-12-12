// Sessão: quem está usando o app neste aparelho.
// - conta ativa (a pessoa que entrou pelo número do celular)
// - "ver como": simulação de outra pessoa da mesma obra, neste aparelho. Enquanto estiver ligado,
//   toda gravação sai com simulado: true.
// A API está descrita no README, em "Sessão e papéis".

import * as dados from './dados.js';
import { nomeDoPapel } from './nucleo/papeis.js';
import * as tempo from './tempo.js';

const CHAVE = 'sessao';
const FORMAS = { diaria: 'diarista', empreitada: 'empreiteiro', m2: 'por m²', fixo: 'fixo' };

let estadoAtual = null;
const ouvintes = new Set();

function normalizar(bruto) {
  const e = bruto && typeof bruto === 'object' ? bruto : {};
  const conta = dados.idValido(e.conta) ? e.conta : null;
  const v = e.verComo && typeof e.verComo === 'object' ? e.verComo : null;
  const verComoOk = conta && v && dados.idValido(v.obra) && dados.idValido(v.membro);
  return { conta, verComo: verComoOk ? { obra: v.obra, membro: v.membro } : null };
}

function estado() {
  if (!estadoAtual) estadoAtual = normalizar(dados.local.ler(CHAVE));
  return estadoAtual;
}

function guardar(novo) {
  estadoAtual = normalizar(novo);
  if (estadoAtual.conta) dados.local.gravar(CHAVE, estadoAtual);
  else dados.local.apagar(CHAVE);
  for (const fn of [...ouvintes]) {
    try {
      fn(estadoAtual);
    } catch (erro) {
      console.error('Erro em quem ouve a sessão:', erro);
    }
  }
}

// Toda gravação feita em "ver como" leva simulado: true.
dados.definirSimulado(() => estado().verComo !== null);

// Importar backup ou apagar os dados troca tudo: relê a sessão guardada.
dados.aoMudar((aviso) => {
  if (aviso.colecoes.has('tudo')) {
    estadoAtual = null;
    guardar(dados.local.ler(CHAVE));
  }
});

/** Avisa quando a conta ativa ou o "ver como" mudam. Devolve a função que cancela. */
export function aoMudar(fn) {
  ouvintes.add(fn);
  return () => ouvintes.delete(fn);
}

// ───────────────────────── conta ativa ─────────────────────────

/** Id da conta que entrou neste aparelho, ou null. */
export function contaAtivaId() {
  return estado().conta;
}

/** Documento da conta ativa, ou null se ninguém entrou (ou se a conta foi removida). */
export async function contaAtiva() {
  const id = estado().conta;
  if (!id) return null;
  const conta = await dados.ler('contas', id);
  return conta && !conta.removido ? conta : null;
}

/** Passa a usar esta conta neste aparelho. Desliga o "ver como". */
export function entrar(contaId) {
  if (!dados.idValido(contaId)) throw new TypeError('conta inválida');
  guardar({ conta: contaId, verComo: null });
}

/** Sai da conta neste aparelho. Os dados continuam guardados. */
export function sair() {
  guardar({ conta: null, verComo: null });
}

// ───────────────────────── ver como ─────────────────────────

/** { obra, membro } quando o "ver como" está ligado; null quando a pessoa age como ela mesma. */
export function verComo() {
  const v = estado().verComo;
  return v ? { ...v } : null;
}

/** true enquanto o "ver como" está ligado (em qualquer obra). */
export function emVerComo() {
  return estado().verComo !== null;
}

/**
 * Passa a agir como outra pessoa da obra, neste aparelho. É simulação.
 * Só o titular da obra usa o "ver como": para quem entrou por convite, trocar de pessoa seria agir como
 * alguém com mais permissão (o titular, por exemplo) e ver o que o papel dele não deixa.
 * @returns {Promise<boolean>} false se a pessoa não é da obra ou se a conta ativa não é a titular dela
 */
export async function verComoPessoa(obraId, membroId) {
  const [membro, obra, conta] = await Promise.all([dados.ler('membros', membroId), dados.ler('obras', obraId), contaAtiva()]);
  if (!obra || obra.removido || !membroValido(membro) || membro.obra !== obraId) return false;
  if (!(await podeVerComo(obra, conta))) return false;
  guardar({ conta: estado().conta, verComo: { obra: obraId, membro: membroId } });
  return true;
}

/**
 * A conta ativa pode usar o "ver como" nesta obra? Só quando ela é a titular (o cadastro dela na obra tem o papel
 * de titular, ou a obra foi criada por ela).
 * @param {object|string} obraOuId
 * @param {object} [contaDada] a conta ativa, se quem chama já leu
 */
export async function podeVerComo(obraOuId, contaDada) {
  const obra = typeof obraOuId === 'string' ? await dados.ler('obras', obraOuId) : obraOuId;
  if (!obra || obra.removido) return false;
  const conta = contaDada === undefined ? await contaAtiva() : contaDada;
  const eu = await membroDaConta(obra, conta);
  return Boolean(eu && eu.papel === 'titular');
}

/** Volta a agir como a própria pessoa. */
export function sairDoVerComo() {
  if (estado().verComo) guardar({ conta: estado().conta, verComo: null });
}

// ───────────────────────── quem está agindo em uma obra ─────────────────────────

function membroValido(m) {
  return m && !m.removido && m.situacao !== 'removido';
}

async function membroDaConta(obra, conta) {
  if (!conta) return null;
  const membros = await dados.listar('membros', { obra: obra.id, onde: (m) => m.conta === conta.id && membroValido(m) });
  if (membros.length) return membros.find((m) => m.papel === 'titular') || membros[0];
  if (obra.titular === conta.id) {
    // Obra sem o cadastro do titular em "membros": o titular continua sendo o titular.
    return { id: null, obra: obra.id, conta: conta.id, nome: conta.nome || '', celular: '', papel: 'titular', permissoes: [], situacao: 'ativo', convite: null, equipe: null };
  }
  return null;
}

/**
 * Quem está agindo nesta obra agora.
 * Em "ver como" (nesta obra), é a pessoa escolhida; senão, é o cadastro da conta ativa na obra.
 * @returns {Promise<null | {membro: object, papel: string, permissoes: string[], nome: string, simulado: boolean, titular: boolean, eu: object|null}>}
 *   null quando a conta ativa não participa da obra. `eu` é o cadastro real da conta ativa na obra.
 */
export async function atuante(obraOuId) {
  const obra = typeof obraOuId === 'string' ? await dados.ler('obras', obraOuId) : obraOuId;
  if (!obra || obra.removido) return null;
  const eu = await membroDaConta(obra, await contaAtiva());
  if (!eu) return null;
  let membro = eu;
  let simulado = false;
  const v = estado().verComo;
  if (v && v.obra === obra.id) {
    const outro = await dados.ler('membros', v.membro);
    if (membroValido(outro) && outro.obra === obra.id) {
      membro = outro;
      simulado = true;
    } else {
      // A pessoa simulada saiu da obra (acesso cortado em outra aba, por exemplo): o "ver como" acaba aqui,
      // para que o que o titular fizer daqui em diante não saia marcado como simulação.
      sairDoVerComo();
    }
  }
  return {
    membro,
    papel: membro.papel,
    permissoes: Array.isArray(membro.permissoes) ? [...membro.permissoes] : [],
    nome: membro.nome || '',
    simulado,
    titular: membro.papel === 'titular',
    eu,
  };
}

/**
 * Pessoas da obra para o "ver como": cada uma com o texto pronto ("João · executor · diarista").
 * @returns {Promise<{membro: object, rotulo: string, papelNome: string, forma: string, atual: boolean, eu: boolean}[]>}
 */
export async function pessoasDaObra(obraId) {
  const [membros, combinados, conta] = await Promise.all([
    dados.listar('membros', { obra: obraId, onde: membroValido }),
    dados.listar('combinados', { obra: obraId }),
    contaAtiva(),
  ]);
  const v = estado().verComo;
  const ordem = ['titular', 'consultor', 'engenheiro', 'arquiteto', 'paisagista', 'agronomo', 'construtor', 'executor', 'contador'];
  return membros
    .map((membro) => {
      const combinado = membro.equipe ? combinados.find((c) => c.pessoa === membro.equipe && c.ativo !== false) : null;
      const forma = combinado ? (FORMAS[combinado.forma] || '') : '';
      const papelNome = nomeDoPapel(membro.papel).toLowerCase();
      const eu = Boolean(conta && membro.conta === conta.id);
      return {
        membro,
        papelNome,
        forma,
        rotulo: [membro.nome || 'Sem nome', papelNome, forma].filter(Boolean).join(' · '),
        atual: v && v.obra === obraId ? v.membro === membro.id : eu,
        eu,
      };
    })
    .sort((a, b) => (ordem.indexOf(a.membro.papel) - ordem.indexOf(b.membro.papel)) || a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

/**
 * Obras da conta ativa: as que ela criou e as em que trabalha.
 * @returns {Promise<{minhas: object[], trabalho: {obra: object, papel: string}[]}>}
 */
export async function obrasDaConta() {
  const conta = await contaAtiva();
  if (!conta) return { minhas: [], trabalho: [] };
  const [obras, membros] = await Promise.all([
    dados.listar('obras', { ordem: '-criadoEm' }),
    dados.listar('membros', { onde: (m) => m.conta === conta.id && membroValido(m) }),
  ]);
  const minhas = obras.filter((o) => o.titular === conta.id);
  const trabalho = [];
  for (const m of membros) {
    if (m.papel === 'titular') continue;
    const obra = obras.find((o) => o.id === m.obra);
    if (obra && obra.titular !== conta.id && !trabalho.some((t) => t.obra.id === obra.id)) trabalho.push({ obra, papel: m.papel });
  }
  return { minhas, trabalho };
}

/**
 * Cadastro do titular em "membros". Quem cria uma obra grava este documento junto com ela.
 * @param {object} obra documento da obra (com id e titular)
 * @param {object} conta documento da conta do titular
 */
export function membroTitular(obra, conta) {
  return {
    id: dados.novoId(),
    obra: obra.id,
    conta: conta.id,
    nome: conta.nome || '',
    celular: conta.celular || '',
    papel: 'titular',
    disciplinas: [],
    permissoes: [],
    situacao: 'ativo',
    convite: null,
    equipe: null,
  };
}

/**
 * Registra no histórico da obra quem fez o quê. Em "ver como", sai com simulado: true.
 * @param {string} obraId
 * @param {string} acao texto curto, em português ("pediu material", "aprovou a revisão R01")
 * @param {string} [alvo] 'colecao/id' do que foi mexido
 */
export async function registrar(obraId, acao, alvo = '') {
  const quem = await atuante(obraId);
  return dados.gravar('historico', {
    obra: obraId,
    quem: quem && quem.membro.id ? quem.membro.id : null,
    quemNome: quem ? quem.nome : '',
    papel: quem ? quem.papel : null,
    acao: String(acao),
    alvo: String(alvo || ''),
    quando: tempo.agora(),
  });
}
