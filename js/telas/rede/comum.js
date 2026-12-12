// Rede de profissionais, o lado do cliente (Marco 6): o que as telas da área usam juntas (rotas, leitura dos cadastros,
// configuração, textos de preço, selos e o estilo da área).
// Os cadastros de exemplo vêm de js/servicos/rede.js (sem telefone, e-mail, CPF, CNPJ, endereço nem chave Pix); os do
// próprio aparelho, da coleção 'profissionais' (feitos pela área do profissional). A tela mostra sempre o perfil
// público (perfilPublico): nada de contato chega ao HTML.
// Texto que vem de fora (nome, profissão escrita, formação, cidade, observação da cobrança, legenda) entra como texto.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as rede from '../../servicos/rede.js';
import * as tempo from '../../tempo.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import {
  perfilPublico, tijolosDaConsulta, nomesDasProfissoesDoCadastro, outraProfissaoDe, jeitosDaRede, jeitosDoCadastro,
  tirarContatoDoTexto, LIMITES,
} from '../../nucleo/profissionais.js';
import { agoraDe, ehMomento, horaDoMomento, diaDoMomento, textoDoHorario } from '../../nucleo/consultas.js';
import { html, selo, etiqueta } from '../../ui.js';

// ───────────────────────── rotas da área ─────────────────────────

/** A busca de profissionais. */
export const ROTA_DA_BUSCA = 'profissionais';
/** "Meus pedidos de orçamento". */
export const ROTA_DOS_PEDIDOS = 'pedidos-de-orcamento';
/** "Minhas consultas". */
export const ROTA_DAS_CONSULTAS = 'minhas-consultas';
/** O extrato de Tijolos do app (js/telas/tijolos.js). */
export const ROTA_DO_EXTRATO = 'tijolos';

/**
 * O perfil do profissional. A especificação pedia 'profissional-<id>'; como a área do profissional tem rotas fixas
 * com o mesmo começo ('profissional-cadastro', 'profissional-consultas'…), e o padrão da rota não pode ter
 * "lookahead" (teste base-abre), o perfil fica em 'profissional-<id>-perfil'.
 */
export function rotaDoPerfil(id) {
  return `profissional-${id}-perfil`;
}

/** Pedir orçamento (com o trabalho citado, quando vem de um trabalho do perfil). */
export function rotaDoOrcamento(id, trabalhoId = null) {
  return trabalhoId ? `profissional-${id}-orcamento-${trabalhoId}` : `profissional-${id}-orcamento`;
}

/** Marcar consulta: os horários livres da agenda. */
export function rotaDoMarcar(id) {
  return `profissional-${id}-marcar`;
}

/** Um trabalho do perfil, grande. */
export function rotaDoTrabalho(id, trabalhoId) {
  return `profissional-${id}-trabalho-${trabalhoId}`;
}

/** A sala da consulta (js/telas/consulta-online.js). */
export function rotaDaSala(consultaId) {
  return `consulta-online-${consultaId}`;
}

// ───────────────────────── coleções ─────────────────────────

/**
 * As coleções que a área lê e grava. Todas ficam no aparelho e no backup e NÃO vão na sincronização (a integração põe
 * as novas em COLECOES_DE_PESSOAS, js/dados.js).
 */
export const COLECOES = Object.freeze({
  consultas: 'consultas',
  recebimentos: 'recebimentos',
  pedidos: 'pedidosDeOrcamento',
  mensagens: 'consultaMensagens',
  avaliacoes: 'avaliacoes',
  // da área do profissional (só leitura aqui)
  cadastros: 'profissionais',
  trabalhos: 'trabalhos',
});

// ───────────────────────── estilo ─────────────────────────

const ESTILO = new URL('../../../css/rede.css', import.meta.url).href;

/**
 * Põe css/rede.css na página, uma vez (até a integração pôr o <link> no index.html e no precache).
 */
export function garantirEstilo() {
  if (typeof document === 'undefined' || !document.head) return;
  const ja = [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === ESTILO);
  if (ja) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ESTILO;
  link.setAttribute('data-rede-estilo', '');
  document.head.append(link);
}

// ───────────────────────── leitura ─────────────────────────

/**
 * O que quase toda tela da área precisa: a configuração da rede (dados/rede.json), a tabela de Tijolos do app
 * (valorDoTijolo) e a lista de profissões.
 * @returns {Promise<{config: object, tabela: object, profissoes: object[], valorDoTijolo: number}>}
 */
export async function lerBase() {
  const [config, tabela, lista] = await Promise.all([rede.configuracao(), permissoes.tabelaDeTijolos(), rede.listaDeProfissoes()]);
  return {
    config,
    tabela,
    profissoes: Array.isArray(lista && lista.profissoes) ? lista.profissoes : [],
    valorDoTijolo: tabela && tabela.valorDoTijolo,
  };
}

/** Os cadastros feitos neste aparelho (a área do profissional), sem os removidos. */
export async function cadastrosDoAparelho() {
  try {
    return (await dados.listar(COLECOES.cadastros)).filter((c) => c && !c.removido && dados.idValido(c.id));
  } catch (erro) {
    console.error('Não deu para ler os cadastros deste aparelho:', erro);
    return [];
  }
}

/**
 * O cadastro inteiro de um profissional (o do aparelho primeiro, depois o de exemplo), ou null. Fica com a conta do
 * profissional (para a consulta saber quem é o outro lado); a tela mostra só perfilPublico(cadastro).
 * @param {string} id
 */
export async function lerCadastro(id) {
  if (!dados.idValido(id)) return null;
  const meus = await cadastrosDoAparelho();
  const meu = meus.find((c) => c.id === id);
  if (meu) return meu;
  const exemplos = await rede.profissionais();
  return exemplos.find((c) => c.id === id) || null;
}

/** O perfil que o cliente vê (sem contato nem conta). */
export function publico(cadastro) {
  return perfilPublico(cadastro);
}

/** Nome da profissão pelo id (o próprio id quando não está na lista). */
export function nomeDaProfissao(id, profissoes) {
  const p = (profissoes || []).find((x) => x.id === id);
  return p ? p.nome : String(id || '');
}

/** "Pedreiro, Azulejista" a partir dos ids, e no fim a profissão escrita pela pessoa ("Outra profissão"). */
export function nomesDasProfissoes(perfil, profissoes) {
  const daLista = (Array.isArray(perfil.profissoes) ? perfil.profissoes : []).map((id) => nomeDaProfissao(id, profissoes)).filter(Boolean);
  // A profissão escrita vem da pessoa: curta e sem contato também na vitrine (a regra do cadastro já não deixa gravar).
  const escrita = tirarContatoDoTexto(outraProfissaoDe(perfil).slice(0, LIMITES.outraProfissao));
  const outra = escrita ? nomesDasProfissoesDoCadastro({ outraProfissao: escrita }, []) : [];
  return [...daLista, ...outra].join(', ');
}

/** O papel na obra para o convite: o do cadastro, ou o da primeira profissão que tiver papel. */
export function papelDoCadastro(perfil, profissoes) {
  if (perfil && typeof perfil.papel === 'string' && perfil.papel) return perfil.papel;
  for (const id of (perfil && Array.isArray(perfil.profissoes) ? perfil.profissoes : [])) {
    const p = (profissoes || []).find((x) => x.id === id);
    if (p && p.papel) return p.papel;
  }
  return 'executor';
}

/** "Cidade A, Cidade B · MG" (vazio sem lugar). */
export function lugarDe(perfil) {
  const cidades = Array.isArray(perfil.cidades) ? perfil.cidades.filter((c) => typeof c === 'string' && c.trim()) : [];
  return [cidades.join(', '), typeof perfil.uf === 'string' ? perfil.uf : ''].filter(Boolean).join(' · ');
}

// ───────────────────────── dinheiro e Tijolos ─────────────────────────

/** "R$ 150" (sem os centavos quando são zero) ou "R$ 150,50". */
export function reaisCurtos(centavos) {
  const texto = formatarReais(centavos);
  return texto.replace(/,00$/, '');
}

/** "1.500" (com o ponto de milhar). */
export function numeroDeTijolos(n) {
  return Math.round(Number(n) || 0).toLocaleString('pt-BR');
}

/** Os Tijolos do app da consulta deste perfil, ou null quando ele não dá consulta. */
export function tijolosDoPerfil(perfil, base) {
  const regras = base.config && base.config.consulta;
  if (!regras || !Number.isSafeInteger(perfil.precoDaConsulta)) return null;
  if (perfil.precoDaConsulta < regras.precoMinimo || perfil.precoDaConsulta > regras.precoMaximo) return null;
  return tijolosDaConsulta(perfil.precoDaConsulta, base.valorDoTijolo);
}

/** "R$ 150 · 1.500 Tijolos do app por 30 min" (vazio quando ele não dá consulta). */
export function textoDaConsulta(perfil, base) {
  const n = tijolosDoPerfil(perfil, base);
  if (!n) return '';
  return `${reaisCurtos(perfil.precoDaConsulta)} · ${numeroDeTijolos(n)} Tijolos do app por ${base.config.consulta.duracaoMin} min`;
}

/** "consulta: R$ 150 · 1.500 Tijolos" (o cartão da busca). */
export function textoCurtoDaConsulta(perfil, base) {
  const n = tijolosDoPerfil(perfil, base);
  if (!n) return '';
  return `consulta: ${reaisCurtos(perfil.precoDaConsulta)} · ${numeroDeTijolos(n)} Tijolos`;
}

/** "4,7" para a nota (vazio sem nota). */
export function textoDaNota(nota) {
  return Number.isFinite(nota) && nota > 0 ? nota.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '';
}

// ───────────────────────── selos ─────────────────────────

/** O selo do cadastro de exemplo (vazio no cadastro de verdade). */
export function seloDoCadastro(perfil) {
  return perfil && perfil.exemplo ? selo('exemplo', 'cadastro de exemplo') : '';
}

/**
 * Os selos de como ele trabalha ("Autônomo", "Empresa"...; os nomes vêm de dados/rede.json, comoTrabalha); vazio sem
 * nenhum.
 * @param {object} perfil
 * @param {object} config dados/rede.json
 */
export function selosDoJeito(perfil, config) {
  const daRede = jeitosDaRede(config);
  const jeitos = jeitosDoCadastro(perfil, config).map((id) => daRede.find((j) => j.id === id)).filter(Boolean);
  return jeitos.length ? html`${jeitos.map((j) => html`<span class="selo etiqueta etiqueta-neutro rede-jeito" data-jeito="${j.id}">${j.nome}</span>`)}` : '';
}

/** A etiqueta "online agora" (vazia quando ele não está online). */
export function etiquetaOnline(perfil) {
  return perfil && perfil.online === true ? etiqueta('online agora', 'ok') : '';
}

// ───────────────────────── relógio ─────────────────────────

/** O momento de agora ('AAAA-MM-DDTHH:MM'), pelo relógio do app. */
export function agora() {
  return agoraDe(tempo);
}

/** "hoje às 14:00", "amanhã às 9:00" ou "quinta, 10/12 às 14:00". */
export function quando(momento, agoraAgora = agora()) {
  if (!ehMomento(momento)) return '';
  const dia = diaDoMomento(momento);
  const hoje = diaDoMomento(agoraAgora);
  if (dia === hoje) return `hoje às ${horaDoMomento(momento)}`;
  return textoDoHorario(momento);
}

/** "14:05" de um instante ISO (relógio do app). */
export function horaDoInstante(instante) {
  const h = tempo.horaLocal(instante);
  return `${String(h.hora).padStart(2, '0')}:${String(h.minuto).padStart(2, '0')}`;
}

/** Linha "Nesta versão de teste…" das telas simuladas. */
export function linhaDeSimulacao(texto) {
  return html`<p class="mudo pequeno rede-linha-simulacao">${selo('simulacao')} <span>${texto}</span></p>`;
}
