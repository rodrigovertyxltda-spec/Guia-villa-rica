// Pessoas da obra: regras puras das telas (ordem da lista, chaves de permissão, conferência do convite).
// Sem tela, sem banco e sem rede: os testes de unidade importam este arquivo direto no Node.
// A tabela "quem pode o quê" continua em js/nucleo/papeis.js; aqui só se lê o que ela diz.

import {
  ACOES, LIMITES, MATRIZ, NOMES_ACOES, PAPEIS, liberaveis, limparPermissoes, nomeDoPapel, papeisQuePodeConvidar, pode,
} from '../../nucleo/papeis.js';
import { DISCIPLINAS, DISCIPLINA_SUGERIDA_DO_PAPEL, PAPEIS_DE_PROJETO, rotulo } from '../../nucleo/modelo.js';
import { limparOutraProfissao, paraComparar } from '../../nucleo/profissoes.js';
import { temJeitoDeCelular } from '../../whatsapp.js';

/** Ordem da lista: o titular primeiro, depois os papéis na ordem da tabela da seção 4. */
export const ORDEM_DOS_PAPEIS = Object.freeze([...PAPEIS]);

/** Papéis que têm disciplinas (o titular escolhe no convite). */
export const PAPEIS_COM_DISCIPLINA = PAPEIS_DE_PROJETO;

/** Papéis que podem ficar ligados a uma pessoa da equipe (quem recebe pagamento). */
export const PAPEIS_DA_EQUIPE = Object.freeze(['executor', 'construtor']);

/** O que cada papel faz, em uma linha (para o formulário do convite). */
export const DESCRICAO_DO_PAPEL = Object.freeze({
  consultor: 'Gere a obra pelo titular.',
  engenheiro: 'Anexa projetos da sua parte e publica revisões.',
  arquiteto: 'Anexa projetos da sua parte e publica revisões.',
  paisagista: 'Anexa projetos da sua parte e publica revisões.',
  agronomo: 'Anexa projetos da sua parte e publica revisões.',
  construtor: 'Cuida do cronograma, da equipe, dos pedidos e das fotos; prepara o fechamento.',
  executor: 'Vê a etapa da sua parte, pede material, manda fotos e marca o dia trabalhado.',
  contador: 'Vê só a parte fiscal e os fechamentos do mês.',
});

const MAXIMO_DO_NOME = 80;

/** O membro ainda participa da obra (não foi removido nem teve o acesso cortado)? */
export function participa(membro) {
  return Boolean(membro) && membro.removido !== true && membro.situacao !== 'removido';
}

/** Situação para a tela: convidado, ativo ou removido. */
export function situacaoDe(membro) {
  if (!membro) return 'removido';
  if (membro.removido === true || membro.situacao === 'removido') return 'removido';
  return membro.situacao === 'convidado' ? 'convidado' : 'ativo';
}

/** Lista em ordem: titular primeiro, depois papel (ordem da tabela) e nome. Não muda a lista recebida. */
export function ordenarMembros(membros) {
  const posicao = (papel) => {
    const i = ORDEM_DOS_PAPEIS.indexOf(papel);
    return i < 0 ? ORDEM_DOS_PAPEIS.length : i;
  };
  return [...(membros || [])].sort((a, b) => (posicao(a.papel) - posicao(b.papel))
    || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'));
}

/** Disciplinas da pessoa em texto ("estrutura, elétrica"). Vazio para quem não é projetista. */
export function textoDasDisciplinas(membro) {
  if (!membro || !PAPEIS_COM_DISCIPLINA.includes(membro.papel)) return '';
  const lista = Array.isArray(membro.disciplinas) ? membro.disciplinas : [];
  return lista.map((d) => rotulo('disciplina', d)).filter(Boolean).join(', ');
}

/** A profissão guardada na pessoa no convite ("Pedreiro"), limpa; vazio quando não tem. */
export function funcaoDoMembro(membro) {
  return limparOutraProfissao(membro && membro.funcao);
}

/**
 * Linha de baixo do nome na lista: "engenheiro · estrutura, elétrica"; com a profissão escolhida no convite, ela vem
 * antes do papel ("Pedreiro · executor"). A profissão com o mesmo nome do papel aparece uma vez só.
 */
export function papelEDisciplinas(membro) {
  const papel = nomeDoPapel(membro && membro.papel).toLowerCase();
  const funcao = funcaoDoMembro(membro);
  const disciplinas = textoDasDisciplinas(membro);
  const mesmo = funcao && paraComparar(funcao) === paraComparar(papel);
  return [funcao, mesmo ? '' : papel, disciplinas].filter(Boolean).join(' · ');
}

/** Ações que o papel sempre pode (célula "sim" da tabela), com o limite em palavras quando a tabela traz um. */
export function acoesDoPapel(papel) {
  const linha = MATRIZ[papel];
  if (!linha) return [];
  return ACOES.filter((acao) => linha[acao] === 'sim').map((acao) => ({ acao, nome: NOMES_ACOES[acao] || acao, limite: (LIMITES[papel] || {})[acao] || null }));
}

/**
 * As chaves "liberar" da pessoa, como a tela mostra.
 * - ligada: o titular ligou esta ação (está em membros.permissoes);
 * - vale: a pessoa pode (pode() da tabela, com o que vem junto);
 * - vemJuntoCom: a ação ligada que traz esta junto ("Enviar cotação" traz "Ver loja" e "Ver preços"), quando ela
 *   vale sem estar ligada.
 * @param {string} papel
 * @param {string[]} permissoes membros.permissoes
 * @returns {{acao: string, nome: string, ligada: boolean, vale: boolean, vemJuntoCom: string|null, limite: string|null}[]}
 */
export function chavesDePermissao(papel, permissoes) {
  const guardadas = limparPermissoes(papel, permissoes);
  return liberaveis(papel).map((acao) => {
    const ligada = guardadas.includes(acao);
    const vale = pode(papel, guardadas, acao);
    let vemJuntoCom = null;
    if (vale && !ligada) vemJuntoCom = guardadas.find((outra) => outra !== acao && pode(papel, [outra], acao)) || null;
    return { acao, nome: NOMES_ACOES[acao] || acao, ligada, vale, vemJuntoCom, limite: (LIMITES[papel] || {})[acao] || null };
  });
}

/**
 * Liga ou desliga uma chave e devolve a lista nova de permissões (só com o que o papel aceita).
 * Desligar uma ação que veio junto com outra não muda nada: ela continua valendo pela outra.
 */
export function trocarPermissao(papel, permissoes, acao, ligar) {
  const atual = new Set(limparPermissoes(papel, permissoes));
  if (ligar) atual.add(acao);
  else atual.delete(acao);
  return limparPermissoes(papel, [...atual]);
}

/** O que a pessoa pode, por inteiro (o que o papel dá e o que o titular ligou, com o que vem junto). */
export function oQuePode(papel, permissoes) {
  return ACOES.filter((acao) => pode(papel, permissoes, acao)).map((acao) => ({ acao, nome: NOMES_ACOES[acao] || acao }));
}

/** Só dígitos. */
function digitos(texto) {
  return String(texto ?? '').replace(/\D/g, '');
}

/**
 * Celular para guardar: DDD + número, só dígitos (10 ou 11). '' se não serve.
 * Recusa letras, "+" de outro país (só +55) e o formato de CPF (000.000.000-00).
 */
export function celularParaGuardar(texto) {
  if (!temJeitoDeCelular(texto)) return '';
  const d = digitos(texto).replace(/^55(?=\d{10,11}$)/, '').replace(/^0(?=\d{11}$)/, '');
  return d.length === 10 || d.length === 11 ? d : '';
}

/** Papéis que quem tem este papel pode convidar, se a permissão "convidar" vale para ele. */
export function papeisParaConvidar(papelDeQuem, podeConvidar) {
  return podeConvidar ? papeisQuePodeConvidar(papelDeQuem) : [];
}

/** Quem tem este papel só convida a própria equipe (pessoa já cadastrada na equipe da obra)? */
export function soAPropriaEquipe(papelDeQuem) {
  return (LIMITES[papelDeQuem] || {}).convidar === 'so-propria-equipe';
}

/** Disciplina marcada de saída para o papel ("estrutura" para engenheiro). */
export function disciplinaSugerida(papel) {
  return DISCIPLINA_SUGERIDA_DO_PAPEL[papel] || null;
}

/**
 * Confere o convite antes de gravar. A mesma conferência vale para a tela e para quem chamar direto.
 * @param {{nome?: string, celular?: string, papel?: string, disciplinas?: string[], equipe?: string}} valores
 * @param {{papelDeQuem: string|null, podeConvidar: boolean, disciplinasDaObra?: string[],
 *   equipeLivre?: {id: string}[]}} o
 *   equipeLivre: pessoas da equipe da obra que ainda não estão ligadas a ninguém da obra.
 * @returns {{ok: true, convite: {nome: string, celular: string, papel: string, disciplinas: string[], equipe: string|null}}
 *   | {ok: false, erros: Record<string, string>}}
 */
export function conferirConvite(valores, o) {
  const v = valores || {};
  const erros = {};
  const permitidos = papeisParaConvidar(o.papelDeQuem, o.podeConvidar === true);
  if (!permitidos.length) return { ok: false, erros: { geral: 'O seu papel nesta obra não permite convidar pessoas.' } };
  const nome = String(v.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, MAXIMO_DO_NOME);
  if (!nome) erros.nome = 'Escreva o nome da pessoa.';
  const celular = celularParaGuardar(v.celular);
  if (!celular) erros.celular = 'Digite o celular com DDD, como (00) 00000-0000.';
  const papel = String(v.papel ?? '');
  if (!permitidos.includes(papel)) {
    erros.papel = soAPropriaEquipe(o.papelDeQuem) ? 'Você convida só pessoas da sua equipe, como executor.' : 'Escolha o papel da pessoa.';
  }
  let disciplinas = [];
  if (PAPEIS_COM_DISCIPLINA.includes(papel)) {
    const validas = Array.isArray(o.disciplinasDaObra) && o.disciplinasDaObra.length ? o.disciplinasDaObra : DISCIPLINAS;
    disciplinas = [...new Set((Array.isArray(v.disciplinas) ? v.disciplinas : []).map((d) => String(d ?? '').trim()))].filter((d) => validas.includes(d));
    if (!disciplinas.length) erros.disciplinas = 'Escolha pelo menos uma disciplina.';
  }
  let equipe = String(v.equipe ?? '').trim() || null;
  const livres = Array.isArray(o.equipeLivre) ? o.equipeLivre : [];
  if (equipe && (!PAPEIS_DA_EQUIPE.includes(papel) || !livres.some((p) => p && p.id === equipe))) {
    erros.equipe = 'Escolha uma pessoa da equipe desta obra que ainda não está no app.';
    equipe = null;
  }
  if (soAPropriaEquipe(o.papelDeQuem) && !equipe && !erros.equipe) erros.equipe = 'Escolha a pessoa da sua equipe. Quem não está na equipe precisa ser cadastrado antes.';
  if (Object.keys(erros).length) return { ok: false, erros };
  return { ok: true, convite: { nome, celular, papel, disciplinas, equipe } };
}

/**
 * Dados que não podem sair na mensagem do convite (vão para whatsapp.montarLink como "sensíveis"):
 * endereço da casa, documento da nota e CPF e Pix da equipe da obra.
 * @param {{casa?: object|null, obra?: object|null, equipe?: object[]}} o
 * @returns {string[]}
 */
export function sensiveisDaObra(o) {
  const lista = [];
  const juntar = (valor) => {
    const t = String(valor ?? '').trim();
    if (t) lista.push(t);
  };
  if (o.casa) {
    juntar(o.casa.endereco);
    juntar(o.casa.notaEm && o.casa.notaEm.documento);
  }
  if (o.obra) juntar(o.obra.notaEm && o.obra.notaEm.documento);
  for (const p of o.equipe || []) {
    juntar(p && p.cpf);
    juntar(p && p.pix);
  }
  return [...new Set(lista)];
}
