// Rede de profissionais (Marco 6): o cadastro do profissional, o preço da consulta em Tijolos do app, a leitura do
// jeito de cobrar escrito pela pessoa, a referência anônima de preço e a busca.
// Regras puras: a lista de profissões (dados/profissoes.json) e a configuração da rede (dados/rede.json) chegam por
// parâmetro. Nada aqui usa tela, banco, relógio nem rede, e nenhum número de faixa, preço ou mínimo mora aqui.
//
// Cadastro do profissional (coleção 'profissionais', fica no aparelho e no backup; não vai na sincronização):
//   { id, conta, nome, profissoes: [id de dados/profissoes.json], outraProfissao (o ofício escrito pela pessoa, quando
//     não está na lista; pode faltar), especialidade, formacao: { nivel, curso },
//     registro: { conselho, numero, uf } | null (informado, não conferido), uf, cidades: [texto],
//     jeitos: [id de comoTrabalha.jeitos de dados/rede.json] (como trabalha; um ou mais), equipe: id de
//     comoTrabalha.equipe ou '' (só com o jeito que tem empresa), pessoa: 'fisica'|'juridica', temEmpresa, nomeDaEmpresa (cadastro gravado antes de
//     `jeitos` existir continua valendo: os jeitos saem de pessoa e temEmpresa, veja jeitosDoCadastro),
//     cobrancas: [{ forma, valorMin, valorMax (centavos; um dos dois pode faltar: "a partir de", "até") |
//                   percentual, percentualMax (pontos inteiros, forma 'percentual') | aCombinar: true, observacao }],
//     precoDaConsulta (centavos, em reais, por consulta; null: não dá consulta), aceiteReferencia (desmarcado por
//     padrão), online, agenda: [{ diaDaSemana 0 (domingo) a 6, inicio 'HH:MM', fim 'HH:MM' }] }

import { arredondar, formatarReais } from './dinheiro.js';
import { normalizar, UFS } from './modelo.js';

/** Níveis de formação (o texto é o valor gravado). */
export const NIVEIS_DE_FORMACAO = Object.freeze(['sem formação', 'curso livre', 'técnico', 'tecnólogo', 'superior', 'pós-graduação']);

/** Conselhos de quem tem registro. */
export const CONSELHOS = Object.freeze(['CREA', 'CAU', 'CFT', 'CRT']);

/** Como a pessoa trabalha. */
export const PESSOAS = Object.freeze(['fisica', 'juridica']);

/** Tamanhos máximos dos textos e das listas do cadastro. */
export const LIMITES = Object.freeze({
  nome: 80, outraProfissao: 60, especialidade: 80, curso: 80, empresa: 80, cidade: 60, cidades: 20, observacao: 200, profissoes: 8, cobrancas: 12, agenda: 28, registro: 20, texto: 1000,
});

/** Ao lado do registro, sempre: o app não confere registro de conselho. */
export const TEXTO_DO_REGISTRO = 'registro informado, não conferido';

/** A linha de quando o texto foi lido pelas regras do app (sem IA). */
export const LINHA_DAS_REGRAS = 'Usei as regras do app.';

/** A linha de quando a IA leu o texto: a pessoa confere antes de gravar. */
export const LINHA_DA_IA = 'lido pela IA, confira';

/** Campos que o perfil que o cliente vê nunca mostra. */
export const CAMPOS_PRIVADOS = Object.freeze([
  'whatsapp', 'telefone', 'celular', 'fone', 'email', 'cpf', 'cnpj', 'documento', 'endereco', 'chavePix', 'tipoDaChavePix', 'pix', 'conta',
]);

const HORARIO = /^([01]\d|2[0-3]):[0-5]\d$/;

// ───────────────────────── ajudantes ─────────────────────────

function texto(valor) {
  return typeof valor === 'string' ? valor.trim() : '';
}

function listaDeProfissoes(profissoes) {
  if (Array.isArray(profissoes)) return profissoes;
  return profissoes && Array.isArray(profissoes.profissoes) ? profissoes.profissoes : [];
}

function formasDaRede(rede) {
  return rede && Array.isArray(rede.formasDeCobrar) ? rede.formasDeCobrar : [];
}

function formaDaRede(rede, id) {
  return formasDaRede(rede).find((f) => f.id === id) || null;
}

function ehCentavos(valor) {
  return Number.isSafeInteger(valor) && valor >= 0;
}

/** Minutos desde a meia-noite de 'HH:MM' (null quando não é um horário). */
export function minutosDoHorario(hhmm) {
  if (typeof hhmm !== 'string' || !HORARIO.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** O texto tem telefone, e-mail ou documento? O perfil não mostra contato, então esses campos não aceitam. */
export function temContato(valor) {
  const t = String(valor ?? '');
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)) return true;
  if (/\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(t)) return true; // CPF
  if (/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/.test(t)) return true; // CNPJ
  return /(?:\(?\d{2}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}\b/.test(t.replace(/r\$\s*[\d.,]+/gi, ' ')); // telefone
}

/** O que fica no lugar do contato tirado de um texto que o cliente vê. */
export const CONTATO_TIRADO = '[contato tirado]';

/**
 * O texto com telefone, e-mail, CPF e CNPJ trocados por "[contato tirado]", para a vitrine que o cliente vê (a regra:
 * o perfil nunca mostra contato). Valor em dinheiro ("R$ 12.000", "1.500,00") fica. Quem escreveu continua vendo o
 * texto inteiro na própria área.
 */
export function tirarContatoDoTexto(valor) {
  const original = String(valor ?? '');
  let resto = original;
  const trechos = [];
  const marcar = (re, guardar) => {
    resto = resto.replace(re, (achado, ...resto2) => {
      const inicio = resto2.find((a) => typeof a === 'number');
      if (guardar) trechos.push([inicio, inicio + achado.length]);
      return ' '.repeat(achado.length);
    });
  };
  marcar(/[^\s@]+@[^\s@]+\.[^\s@]+/g, true);
  marcar(/(?<!\d)\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}(?!\d)/g, true);
  marcar(/(?<!\d)\d{3}\.?\d{3}\.?\d{3}\s?-?\s?\d{2}(?!\d)/g, true);
  marcar(/r\$\s*[\d.,]+|(?<!\d)\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?(?!\d)/gi, false);
  marcar(/(?<![\d,.])(?:\+?55\s?)?(?:\(?\d{2}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}(?!\d)/g, true);
  if (!trechos.length) return original;
  trechos.sort((a, b) => a[0] - b[0]);
  let saida = '';
  let pos = 0;
  for (const [inicio, fim] of trechos) {
    saida += original.slice(pos, inicio) + CONTATO_TIRADO;
    pos = fim;
  }
  return saida + original.slice(pos);
}

/**
 * O número do registro parece telefone ou documento? Registro de conselho é curto (CREA de 6 a 10 algarismos, CAU com
 * letra e dígito): 11 algarismos ou mais, CPF, CNPJ, e-mail ou telefone com traço no meio ("00000-0000") não passam.
 */
export function pareceContatoNoRegistro(numero) {
  const t = String(numero ?? '');
  if (t.replace(/\D/g, '').length >= 11) return true;
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)) return true;
  if (/\d{3}\.\d{3}\.\d{3}/.test(t) || /\d{2}\.\d{3}\.\d{3}\/\d{4}/.test(t)) return true;
  return /\d{4,5}[.-]\d{4}\b/.test(t);
}

/** Normaliza para comparar: sem acento, minúsculas, pontuação vira espaço. */
function paraBusca(valor) {
  return normalizar(valor).replace(/[^a-z0-9²%]+/g, ' ').trim();
}

/** Um jeito simples de juntar singular e plural ("pedreiros" acha "pedreiro", "pintores" acha "pintor"). */
function raiz(palavra) {
  if (palavra.length > 4 && palavra.endsWith('res')) return palavra.slice(0, -2);
  if (palavra.length > 4 && palavra.endsWith('oes')) return `${palavra.slice(0, -3)}ao`;
  if (palavra.length > 3 && palavra.endsWith('s') && !palavra.endsWith('ss')) return palavra.slice(0, -1);
  return palavra;
}

function palavrasDe(valor) {
  return paraBusca(valor).split(' ').filter(Boolean).map(raiz);
}

// ───────────────────────── preço da consulta ─────────────────────────

/**
 * Tijolos do app de uma consulta: o preço em reais dividido pelo valor do Tijolo do app, arredondado para cima.
 * @param {number} precoEmCentavos o preço que o profissional definiu (centavos)
 * @param {number|{valorDoTijolo: number}} valorDoTijolo centavos de um Tijolo do app (dados/tijolos.json), ou a tabela
 * @returns {number|null} null quando o preço ou o valor do Tijolo do app não servem
 */
export function tijolosDaConsulta(precoEmCentavos, valorDoTijolo) {
  const valor = typeof valorDoTijolo === 'object' && valorDoTijolo ? valorDoTijolo.valorDoTijolo : valorDoTijolo;
  if (!ehCentavos(precoEmCentavos) || precoEmCentavos <= 0) return null;
  if (!Number.isSafeInteger(valor) || valor <= 0) return null;
  return Math.ceil(precoEmCentavos / valor);
}

// ───────────────────────── cadastro ─────────────────────────

/** Um cadastro novo, com os padrões: aceite da referência desmarcado, fora do ar, sem agenda. */
export function cadastroVazio() {
  return {
    nome: '',
    profissoes: [],
    especialidade: '',
    formacao: { nivel: '', curso: '' },
    registro: null,
    uf: '',
    cidades: [],
    pessoa: 'fisica',
    temEmpresa: false,
    nomeDaEmpresa: '',
    cobrancas: [],
    precoDaConsulta: null,
    aceiteReferencia: false,
    online: false,
    agenda: [],
  };
}

/** Os conselhos das profissões escolhidas (sem repetir). */
export function conselhosDasProfissoes(ids, profissoes) {
  const lista = listaDeProfissoes(profissoes);
  const conselhos = (Array.isArray(ids) ? ids : []).map((id) => (lista.find((p) => p.id === id) || {}).conselho).filter(Boolean);
  return [...new Set(conselhos)];
}

// ───────────────────────── outra profissão e jeitos de trabalhar ─────────────────────────

/** O ofício escrito pela pessoa ("Outra profissão"), sem espaço sobrando; vazio quando não tem. */
export function outraProfissaoDe(cadastro) {
  return cadastro && typeof cadastro.outraProfissao === 'string' ? cadastro.outraProfissao.replace(/\s+/g, ' ').trim() : '';
}

/**
 * Os nomes das profissões do cadastro, para mostrar: as da lista (pelo nome) e, no fim, a escrita pela pessoa (com a
 * primeira letra maiúscula). Id que não está na lista fica de fora.
 * @param {object} cadastro
 * @param {object|object[]} profissoes
 * @returns {string[]}
 */
export function nomesDasProfissoesDoCadastro(cadastro, profissoes) {
  const lista = listaDeProfissoes(profissoes);
  const nomes = (cadastro && Array.isArray(cadastro.profissoes) ? cadastro.profissoes : [])
    .map((id) => (lista.find((p) => p.id === id) || {}).nome).filter(Boolean);
  const outra = outraProfissaoDe(cadastro);
  if (outra) nomes.push(outra.charAt(0).toLocaleUpperCase('pt-BR') + outra.slice(1));
  return nomes;
}

/**
 * Os ids das profissões do cadastro para a busca: os escolhidos na lista e os que a profissão escrita cita ("Soldador
 * naval" acha o soldador da lista).
 */
function idsParaBusca(cadastro, lista) {
  const ids = Array.isArray(cadastro.profissoes) ? cadastro.profissoes : [];
  const outra = outraProfissaoDe(cadastro);
  return outra ? [...new Set([...ids, ...profissoesDoTexto(outra, lista).ids])] : ids;
}

/** Os jeitos de trabalhar de dados/rede.json (comoTrabalha.jeitos: id, nome, pessoa, empresa). */
export function jeitosDaRede(rede) {
  const lista = rede && rede.comoTrabalha && Array.isArray(rede.comoTrabalha.jeitos) ? rede.comoTrabalha.jeitos : [];
  return lista.filter((j) => j && typeof j.id === 'string' && typeof j.nome === 'string');
}

/** Os tamanhos de equipe de dados/rede.json (comoTrabalha.equipe: id, nome). */
export function tamanhosDeEquipeDaRede(rede) {
  const lista = rede && rede.comoTrabalha && Array.isArray(rede.comoTrabalha.equipe) ? rede.comoTrabalha.equipe : [];
  return lista.filter((t) => t && typeof t.id === 'string' && typeof t.nome === 'string');
}

/** Os ids dos jeitos que têm empresa (pedem o nome da empresa). Sem a configuração, 'empresa'. */
function jeitosComEmpresa(rede) {
  const daRede = jeitosDaRede(rede);
  return daRede.length ? daRede.filter((j) => j.empresa === true).map((j) => j.id) : ['empresa'];
}

/**
 * Os jeitos de trabalhar do cadastro (ids), na ordem de dados/rede.json quando ela vem. Cadastro gravado antes de
 * existir `jeitos` é lido pelo que já tinha: com empresa (ou pessoa jurídica), 'empresa'; pessoa física sem empresa,
 * 'autonomo'.
 * @param {object} cadastro
 * @param {object} [rede] dados/rede.json
 * @returns {string[]}
 */
export function jeitosDoCadastro(cadastro, rede) {
  const c = cadastro && typeof cadastro === 'object' ? cadastro : {};
  if (Array.isArray(c.jeitos)) {
    const daRede = jeitosDaRede(rede);
    if (daRede.length) return daRede.map((j) => j.id).filter((id) => c.jeitos.includes(id));
    return [...new Set(c.jeitos.filter((id) => typeof id === 'string' && id))];
  }
  if (c.temEmpresa === true || c.pessoa === 'juridica') return ['empresa'];
  if (c.pessoa === 'fisica') return ['autonomo'];
  return [];
}

/** Os selos dos jeitos de trabalhar, pelos nomes de dados/rede.json ("Autônomo", "Empresa"...). */
export function selosDosJeitos(cadastro, rede) {
  const daRede = jeitosDaRede(rede);
  return jeitosDoCadastro(cadastro, rede).map((id) => (daRede.find((j) => j.id === id) || {}).nome).filter(Boolean);
}

/** O cadastro trabalha como empresa? (jeito com empresa marcado; no cadastro de antes, temEmpresa) */
function temEmpresaNoCadastro(c, rede) {
  if (Array.isArray(c.jeitos)) return jeitosDoCadastro(c, rede).some((id) => jeitosComEmpresa(rede).includes(id));
  return c.temEmpresa === true;
}

/** O tamanho da equipe ("2 a 5 pessoas"); vazio sem equipe ou sem empresa. */
export function textoDaEquipe(cadastro, rede) {
  const c = cadastro && typeof cadastro === 'object' ? cadastro : {};
  if (!temEmpresaNoCadastro(c, rede)) return '';
  const t = tamanhosDeEquipeDaRede(rede).find((x) => x.id === c.equipe);
  return t ? t.nome : '';
}

/** O nome da empresa, quando trabalha como empresa (vazio no resto). */
export function nomeDaEmpresaDe(cadastro, rede) {
  const c = cadastro && typeof cadastro === 'object' ? cadastro : {};
  return temEmpresaNoCadastro(c, rede) ? texto(c.nomeDaEmpresa) : '';
}

/**
 * Grava os jeitos no cadastro e deixa os campos de antes (pessoa, temEmpresa) de acordo com eles, para quem ainda lê
 * só esses: pessoa vem de dados/rede.json (jurídica ganha de física); temEmpresa, do jeito com empresa. Sem empresa,
 * o nome da empresa e a equipe saem. Muda e devolve o mesmo objeto.
 * @param {object} cadastro
 * @param {string[]} jeitos ids marcados
 * @param {object} rede dados/rede.json
 * @param {{nomeDaEmpresa?: string, equipe?: string}} [empresa]
 */
export function aplicarJeitos(cadastro, jeitos, rede, empresa = {}) {
  const daRede = jeitosDaRede(rede);
  const marcados = daRede.filter((j) => Array.isArray(jeitos) && jeitos.includes(j.id));
  cadastro.jeitos = marcados.map((j) => j.id);
  const comEmpresa = marcados.some((j) => j.empresa === true);
  cadastro.temEmpresa = comEmpresa;
  cadastro.pessoa = marcados.some((j) => j.pessoa === 'juridica') ? 'juridica' : 'fisica';
  cadastro.nomeDaEmpresa = comEmpresa ? String(empresa.nomeDaEmpresa ?? cadastro.nomeDaEmpresa ?? '') : '';
  cadastro.equipe = comEmpresa ? String(empresa.equipe ?? cadastro.equipe ?? '') : '';
  return cadastro;
}

function validarCobranca(c, i, rede, erros) {
  const campo = `cobrancas.${i}`;
  if (!c || typeof c !== 'object') {
    erros.push({ campo, texto: 'Esta forma de cobrar está vazia.' });
    return;
  }
  const forma = formaDaRede(rede, c.forma);
  if (!forma) {
    erros.push({ campo: `${campo}.forma`, texto: 'Escolha a forma de cobrar.' });
    return;
  }
  if (texto(c.observacao).length > LIMITES.observacao) erros.push({ campo: `${campo}.observacao`, texto: `A observação pode ter até ${LIMITES.observacao} letras.` });
  if (temContato(c.observacao)) erros.push({ campo: `${campo}.observacao`, texto: 'O perfil não mostra contato: tire telefone, e-mail e documento daqui.' });
  if (forma.valor === 'percentual') {
    const ok = (p) => Number.isInteger(p) && p >= forma.minimo && p <= forma.maximo;
    if (!ok(c.percentual)) erros.push({ campo: `${campo}.percentual`, texto: `O percentual vai de ${forma.minimo}% a ${forma.maximo}%, em número inteiro.` });
    else if (c.percentualMax !== undefined && c.percentualMax !== null && (!ok(c.percentualMax) || c.percentualMax < c.percentual)) {
      erros.push({ campo: `${campo}.percentualMax`, texto: 'O percentual maior precisa ser igual ou maior que o menor.' });
    }
    return;
  }
  if (c.aCombinar === true) {
    if ((c.valorMin ?? null) !== null || (c.valorMax ?? null) !== null) erros.push({ campo: `${campo}.valorMin`, texto: 'Com "a combinar", deixe os valores em branco.' });
    return;
  }
  const faixa = `${formatarReais(forma.minimo)} a ${formatarReais(forma.maximo)}`;
  const temMin = c.valorMin !== undefined && c.valorMin !== null;
  const temMax = c.valorMax !== undefined && c.valorMax !== null;
  if (!temMin && !temMax) {
    erros.push({ campo: `${campo}.valorMin`, texto: `Escreva o valor ${forma.nome} ou marque "a combinar".` });
    return;
  }
  const naFaixa = (v) => Number.isSafeInteger(v) && v >= forma.minimo && v <= forma.maximo;
  if (temMin && !naFaixa(c.valorMin)) erros.push({ campo: `${campo}.valorMin`, texto: `O valor ${forma.nome} vai de ${faixa}.` });
  if (temMax && !naFaixa(c.valorMax)) erros.push({ campo: `${campo}.valorMax`, texto: `O valor ${forma.nome} vai de ${faixa}.` });
  if (temMin && temMax && naFaixa(c.valorMin) && naFaixa(c.valorMax) && c.valorMin > c.valorMax) {
    erros.push({ campo: `${campo}.valorMax`, texto: 'O valor maior precisa ser igual ou maior que o menor.' });
  }
}

function validarAgenda(agenda, rede, erros) {
  if (agenda === undefined || agenda === null) return;
  if (!Array.isArray(agenda)) {
    erros.push({ campo: 'agenda', texto: 'A agenda está num formato que o app não conhece.' });
    return;
  }
  if (agenda.length > LIMITES.agenda) erros.push({ campo: 'agenda', texto: `A agenda pode ter até ${LIMITES.agenda} horários.` });
  const duracao = rede && rede.consulta ? rede.consulta.duracaoMin : null;
  const bons = [];
  agenda.forEach((h, i) => {
    const campo = `agenda.${i}`;
    if (!h || !Number.isInteger(h.diaDaSemana) || h.diaDaSemana < 0 || h.diaDaSemana > 6) {
      erros.push({ campo, texto: 'Escolha o dia da semana.' });
      return;
    }
    const ini = minutosDoHorario(h.inicio);
    const fim = minutosDoHorario(h.fim);
    if (ini === null || fim === null) {
      erros.push({ campo, texto: 'Escreva o horário como 09:00.' });
      return;
    }
    if (fim <= ini) {
      erros.push({ campo, texto: 'O fim precisa ser depois do começo.' });
      return;
    }
    if (Number.isInteger(duracao) && fim - ini < duracao) {
      erros.push({ campo, texto: `O horário precisa ter pelo menos ${duracao} minutos (uma consulta).` });
      return;
    }
    const encosta = bons.find((b) => b.dia === h.diaDaSemana && ini < b.fim && b.ini < fim);
    if (encosta) {
      erros.push({ campo, texto: 'Este horário passa por cima de outro no mesmo dia.' });
      return;
    }
    bons.push({ dia: h.diaDaSemana, ini, fim });
  });
}

/** O valor de um Tijolo do app no contexto (número ou o conteúdo de dados/tijolos.json), ou null. */
function valorDoTijoloDe(contexto) {
  const v = contexto && (typeof contexto.valorDoTijolo === 'object' && contexto.valorDoTijolo ? contexto.valorDoTijolo.valorDoTijolo : contexto.valorDoTijolo);
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

/**
 * Confere o cadastro do profissional, campo por campo.
 * @param {object} cadastro veja o formato no começo do arquivo
 * @param {{profissoes: object|object[], rede: object, valorDoTijolo?: number|object}} contexto o conteúdo de
 *   dados/profissoes.json (ou a lista) e o de dados/rede.json; com valorDoTijolo, o preço da consulta precisa fechar
 *   em Tijolos do app (múltiplo do valor de um Tijolo do app)
 * @returns {{ok: boolean, erros: {campo: string, texto: string}[]}} campo: o nome do campo ('nome', 'profissoes',
 *   'cobrancas.0.valorMin', 'agenda.2'...); texto: a frase para mostrar perto dele
 */
export function validarCadastro(cadastro, contexto = {}) {
  const lista = listaDeProfissoes(contexto.profissoes);
  const rede = contexto.rede;
  if (!lista.length || !formasDaRede(rede).length || !rede.consulta) throw new TypeError('validarCadastro precisa da lista de profissões e da configuração da rede');
  const erros = [];
  const c = cadastro && typeof cadastro === 'object' ? cadastro : {};

  const nome = texto(c.nome);
  if (nome.length < 2) erros.push({ campo: 'nome', texto: 'Escreva o seu nome ou o nome com que trabalha.' });
  else if (nome.length > LIMITES.nome) erros.push({ campo: 'nome', texto: `O nome pode ter até ${LIMITES.nome} letras.` });
  else if (temContato(nome)) erros.push({ campo: 'nome', texto: 'O perfil não mostra contato: tire telefone, e-mail e documento do nome.' });

  const ids = Array.isArray(c.profissoes) ? c.profissoes : [];
  const outra = outraProfissaoDe(c);
  if (c.outraProfissao !== undefined && c.outraProfissao !== null && typeof c.outraProfissao !== 'string') {
    erros.push({ campo: 'outraProfissao', texto: 'Escreva o nome da sua profissão.' });
  } else if (outra) {
    if (outra.length < 3) erros.push({ campo: 'outraProfissao', texto: 'Escreva o nome da sua profissão (3 letras ou mais).' });
    else if (outra.length > LIMITES.outraProfissao) erros.push({ campo: 'outraProfissao', texto: `O nome da profissão pode ter até ${LIMITES.outraProfissao} letras.` });
    else if (temContato(outra) || /\d{4}/.test(outra)) erros.push({ campo: 'outraProfissao', texto: 'O perfil não mostra contato: tire telefone, e-mail e documento daqui.' });
    else if (!/\p{L}{2}/u.test(outra)) erros.push({ campo: 'outraProfissao', texto: 'Escreva o nome da sua profissão com letras.' });
  }
  const quantas = ids.length + (outra ? 1 : 0);
  if (!quantas) erros.push({ campo: 'profissoes', texto: 'Escolha pelo menos uma profissão ou escreva a sua.' });
  else if (quantas > LIMITES.profissoes) erros.push({ campo: 'profissoes', texto: `Escolha até ${LIMITES.profissoes} profissões.` });
  else if (ids.some((id) => !lista.some((p) => p.id === id))) erros.push({ campo: 'profissoes', texto: 'Escolha a profissão na lista.' });
  else if (new Set(ids).size !== ids.length) erros.push({ campo: 'profissoes', texto: 'A mesma profissão foi escolhida duas vezes.' });

  if (c.especialidade !== undefined && c.especialidade !== null) {
    if (texto(c.especialidade).length > LIMITES.especialidade) erros.push({ campo: 'especialidade', texto: `O que você faz pode ter até ${LIMITES.especialidade} letras.` });
    else if (temContato(c.especialidade)) erros.push({ campo: 'especialidade', texto: 'O perfil não mostra contato: tire telefone, e-mail e documento daqui.' });
  }

  const formacao = c.formacao && typeof c.formacao === 'object' ? c.formacao : {};
  if (!NIVEIS_DE_FORMACAO.includes(formacao.nivel)) erros.push({ campo: 'formacao.nivel', texto: 'Escolha o nível de formação.' });
  if (texto(formacao.curso).length > LIMITES.curso) erros.push({ campo: 'formacao.curso', texto: `O curso pode ter até ${LIMITES.curso} letras.` });
  else if (temContato(formacao.curso)) erros.push({ campo: 'formacao.curso', texto: 'O perfil não mostra contato: tire telefone, e-mail e documento daqui.' });

  if (c.registro !== undefined && c.registro !== null) {
    const permitidos = conselhosDasProfissoes(ids, lista);
    const r = typeof c.registro === 'object' ? c.registro : {};
    if (!permitidos.length) {
      erros.push({ campo: 'registro', texto: 'As profissões escolhidas não têm conselho: deixe o registro em branco.' });
    } else {
      if (!permitidos.includes(r.conselho)) erros.push({ campo: 'registro.conselho', texto: `Escolha o conselho: ${permitidos.join(' ou ')}.` });
      const numero = texto(r.numero);
      if (!numero || numero.length > LIMITES.registro || !/^[A-Za-z0-9./-]+$/.test(numero) || !/\d/.test(numero)) {
        erros.push({ campo: 'registro.numero', texto: 'Escreva o número do registro (letras, números, ponto, barra e traço).' });
      } else if (pareceContatoNoRegistro(numero)) {
        erros.push({ campo: 'registro.numero', texto: 'Isto parece telefone ou documento. Escreva só o número do registro no conselho.' });
      }
      if (!UFS.includes(r.uf)) erros.push({ campo: 'registro.uf', texto: 'Escolha o estado do registro.' });
    }
  }

  if (!UFS.includes(c.uf)) erros.push({ campo: 'uf', texto: 'Escolha o estado onde você trabalha.' });
  const cidades = Array.isArray(c.cidades) ? c.cidades.map(texto) : [];
  if (!cidades.length || cidades.some((x) => !x)) erros.push({ campo: 'cidades', texto: 'Escreva pelo menos uma cidade que você atende.' });
  else if (cidades.length > LIMITES.cidades) erros.push({ campo: 'cidades', texto: `Escreva até ${LIMITES.cidades} cidades.` });
  else if (cidades.some((x) => x.length > LIMITES.cidade)) erros.push({ campo: 'cidades', texto: `O nome da cidade pode ter até ${LIMITES.cidade} letras.` });
  else if (new Set(cidades.map(normalizar)).size !== cidades.length) erros.push({ campo: 'cidades', texto: 'A mesma cidade foi escrita duas vezes.' });
  else if (cidades.some((x) => temContato(x) || /\d{4}/.test(x))) erros.push({ campo: 'cidades', texto: 'O perfil não mostra contato: tire telefone, e-mail e documento das cidades.' });

  const conferirEmpresa = () => {
    const empresa = texto(c.nomeDaEmpresa);
    if (!empresa) erros.push({ campo: 'nomeDaEmpresa', texto: 'Escreva o nome da empresa.' });
    else if (empresa.length > LIMITES.empresa) erros.push({ campo: 'nomeDaEmpresa', texto: `O nome da empresa pode ter até ${LIMITES.empresa} letras.` });
    else if (temContato(empresa)) erros.push({ campo: 'nomeDaEmpresa', texto: 'O perfil não mostra contato: tire telefone, e-mail e documento daqui.' });
  };
  if (c.jeitos !== undefined && c.jeitos !== null) {
    // O jeito de agora: "Como você trabalha?" (um ou mais). pessoa e temEmpresa saem dos jeitos (aplicarJeitos).
    const jeitos = Array.isArray(c.jeitos) ? c.jeitos : null;
    const conhecidos = jeitosDaRede(rede).map((j) => j.id);
    if (!jeitos || !jeitos.length) erros.push({ campo: 'jeitos', texto: 'Marque como você trabalha.' });
    else if (jeitos.some((j) => !conhecidos.includes(j))) erros.push({ campo: 'jeitos', texto: 'Marque como você trabalha na lista.' });
    else if (new Set(jeitos).size !== jeitos.length) erros.push({ campo: 'jeitos', texto: 'O mesmo jeito foi marcado duas vezes.' });
    if (jeitos && jeitos.some((j) => jeitosComEmpresa(rede).includes(j))) {
      conferirEmpresa();
      const equipe = c.equipe ?? '';
      if (equipe !== '' && !tamanhosDeEquipeDaRede(rede).some((t) => t.id === equipe)) erros.push({ campo: 'equipe', texto: 'Escolha o tamanho da equipe na lista.' });
    }
  } else {
    // Cadastro gravado antes dos jeitos: conferido como antes.
    if (!PESSOAS.includes(c.pessoa)) erros.push({ campo: 'pessoa', texto: 'Escolha se trabalha como pessoa física ou jurídica.' });
    if (typeof c.temEmpresa !== 'boolean') erros.push({ campo: 'temEmpresa', texto: 'Diga se tem empresa.' });
    else if (c.temEmpresa) conferirEmpresa();
    else if (c.pessoa === 'juridica') {
      erros.push({ campo: 'temEmpresa', texto: 'Pessoa jurídica tem empresa: marque "tenho empresa" e escreva o nome.' });
    }
  }

  const cobrancas = Array.isArray(c.cobrancas) ? c.cobrancas : [];
  if (!cobrancas.length) erros.push({ campo: 'cobrancas', texto: 'Diga pelo menos um jeito de cobrar.' });
  else if (cobrancas.length > LIMITES.cobrancas) erros.push({ campo: 'cobrancas', texto: `Escreva até ${LIMITES.cobrancas} jeitos de cobrar.` });
  else cobrancas.forEach((cob, i) => validarCobranca(cob, i, rede, erros));

  const consulta = rede.consulta;
  const agenda = Array.isArray(c.agenda) ? c.agenda : [];
  const daConsulta = c.online === true || agenda.length > 0;
  if (c.precoDaConsulta === undefined || c.precoDaConsulta === null) {
    if (daConsulta) erros.push({ campo: 'precoDaConsulta', texto: 'Para dar consulta (online agora ou com agenda), escreva o preço da consulta.' });
  } else if (!Number.isSafeInteger(c.precoDaConsulta) || c.precoDaConsulta < consulta.precoMinimo || c.precoDaConsulta > consulta.precoMaximo) {
    erros.push({ campo: 'precoDaConsulta', texto: `O preço da consulta vai de ${formatarReais(consulta.precoMinimo)} a ${formatarReais(consulta.precoMaximo)}.` });
  } else if (valorDoTijoloDe(contexto) && c.precoDaConsulta % valorDoTijoloDe(contexto) !== 0) {
    // A consulta é paga em Tijolos do app: um preço que não fecha em Tijolos cobraria centavos que não vão para ninguém.
    const passo = valorDoTijoloDe(contexto);
    erros.push({ campo: 'precoDaConsulta', texto: `O preço da consulta vai de ${formatarReais(passo)} em ${formatarReais(passo)} (o valor de um Tijolo do app). Ex.: ${formatarReais(Math.ceil(consulta.precoMinimo / passo) * passo)}.` });
  }

  if (c.aceiteReferencia !== undefined && typeof c.aceiteReferencia !== 'boolean') erros.push({ campo: 'aceiteReferencia', texto: 'Marque ou desmarque o aceite.' });
  if (c.online !== undefined && typeof c.online !== 'boolean') erros.push({ campo: 'online', texto: 'Diga se está online agora.' });
  validarAgenda(c.agenda, rede, erros);

  return { ok: erros.length === 0, erros };
}

/** "CREA-MG 000000 · registro informado, não conferido" (vazio sem registro). */
export function textoDoRegistro(registro) {
  if (!registro || !CONSELHOS.includes(registro.conselho) || !texto(registro.numero)) return '';
  const uf = UFS.includes(registro.uf) ? `-${registro.uf}` : '';
  return `${registro.conselho}${uf} ${texto(registro.numero)} · ${TEXTO_DO_REGISTRO}`;
}

/**
 * O perfil que o cliente vê: o cadastro sem telefone, e-mail, CPF, CNPJ, endereço e chave Pix (e sem a conta).
 * @param {object} cadastro
 * @returns {object} cópia
 */
export function perfilPublico(cadastro) {
  const perfil = structuredClone(cadastro || {});
  for (const campo of CAMPOS_PRIVADOS) delete perfil[campo];
  if (perfil.registro) perfil.registro = { conselho: perfil.registro.conselho, numero: perfil.registro.numero, uf: perfil.registro.uf, conferido: false };
  return perfil;
}

/** "R$ 250,00 por diária", "R$ 3.000,00 ou mais por projeto", "10% da obra", "por empreitada: a combinar". */
export function textoDaCobranca(cobranca, rede) {
  const forma = cobranca ? formaDaRede(rede, cobranca.forma) : null;
  if (!forma) return '';
  if (forma.valor === 'percentual') {
    const p = cobranca.percentual;
    const max = cobranca.percentualMax;
    return Number.isInteger(max) && max !== p ? `${p}% a ${max}% da obra` : `${p}% da obra`;
  }
  if (cobranca.aCombinar === true) return `${forma.nome}: a combinar`;
  const min = cobranca.valorMin ?? null;
  const max = cobranca.valorMax ?? null;
  if (min !== null && max !== null) return min === max ? `${formatarReais(min)} ${forma.nome}` : `${formatarReais(min)} a ${formatarReais(max)} ${forma.nome}`;
  if (min !== null) return `${formatarReais(min)} ou mais ${forma.nome}`;
  if (max !== null) return `até ${formatarReais(max)} ${forma.nome}`;
  return '';
}

// ───────────────────────── leitura do jeito de cobrar (sem IA) ─────────────────────────

// Palavras que dizem a forma de cobrar. A ordem importa: a primeira que pega um trecho fica com ele.
const FORMAS_NO_TEXTO = [
  ['cubico', /\bm³|\bm3\b|\bmetros? cubicos?\b/g],
  ['m2', /m²|\bm2\b|\bmetros? quadrados?\b|\bmq\b/g],
  ['metro', /\bmetros? linear(?:es)?\b|\bmetros? corridos?\b|\bml\b/g],
  ['metro?', /\bmetros?\b/g],
  ['diaria', /\bdiarias?\b|\bpor dia\b|\bo dia\b|\bao dia\b|\ba dia\b/g],
  ['hora', /\bpor hora\b|\ba hora\b|\bhora\b/g],
  ['ponto', /\bpontos?\b/g],
  ['projeto', /\bprojetos?\b/g],
  ['empreitada', /\bempreitadas?\b|\bempreita\b|\bpreco fechado\b|\bobra fechada\b|\bservico fechado\b|\bpor servico\b/g],
  ['visita', /\bvisitas?\b|\bvistorias?\b/g],
  ['mensal', /\bpor mes\b|\bao mes\b|\bo mes\b|\bmensal\b|\bmensais\b|\bmensalidade\b/g],
  ['unidade', /\bpor pecas?\b|\bpecas?\b|\bunidades?\b|\baparelhos?\b|\bcada um\b|\bcada uma\b/g],
];

// "metro" sozinho: o que vem junto diz se é metro quadrado (reboco, piso) ou metro linear (calha, cerca).
const DE_AREA = /\b(reboco|emboco|piso|parede|pintura|contrapiso|forro|telhado|telha|porcelanato|ceramica|azulejo|revestimento|alvenaria|laje|chapisco|textura|gesso|drywall|grama|demolicao|limpeza|impermeabilizacao|manta|massa|fachada|area|construida|construcao)\b/;
const DE_LINHA = /\b(calha|calhas|rufo|rufos|cerca|alambrado|poco|estaca|estacas|sondagem|rodape|bancada|cano|canos|tubo|tubulacao|fio|fios|eletroduto|meio fio|guia|soleira|peitoril|friso|corrimao|guarda corpo|vala)\b/;

// Número que é quantidade, e não preço: "100 m²", "3 dias", "2 andares".
const DEPOIS_QUANTIDADE = /^\s*(?:m²|m2\b|m³|m3\b|metros\b|km\b|cm\b|mm\b|dias\b|meses\b|anos\b|minutos\b|min\b|horas\b|h\b|pontos\b|pecas\b|vezes\b|x\b|andares\b|pavimentos\b|quartos\b|banheiros\b|comodos\b|°|:)/;
const VALOR = /(r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)(\s*(?:mil\b|k\b))?(\s*(?:reais|real|conto|contos|pila)\b)?/g;
const A_COMBINAR = /\b(depende|a combinar|combinar|sob consulta|a ver|orcamento na hora|conforme o servico)\b/;
const APARTIR = /(?:a partir de|apartir de|acima de|minimo de|no minimo|minimo|desde|mais de)\s*(?:r\$\s*)?$/;
const ATE = /(?:ate|no maximo|maximo de|maximo)\s*(?:r\$\s*)?$/;
const ENTRE_VALORES = /^\s*(?:a|ate|-|–|e|ao|\/)\s*(?:r\$\s*)?$/;
// Entre o valor e a forma que vem logo depois dele: só espaço e artigo ("200 a diária", "45 o metro", "80 por ponto").
const VALOR_E_FORMA = /^\s*(?:(?:a|o|ao|por|pela|pelo|cada|de|da|do|na|no)\s+)*$/;
// Entre a forma e o valor logo depois dela ("diária 200", "diária: R$ 200").
const FORMA_E_VALOR = /^\s*(?:[:=-]\s*)?$/;
const SO_E = /^\s*e\s*(?:r\$\s*)?$/;

/** Texto sem acento e em minúsculas, com o MESMO tamanho do original (as posições batem). */
function semAcentoMesmoTamanho(original) {
  return [...original].map((ch) => {
    const t = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return t.length === 1 ? t : ch.toLowerCase().slice(0, 1) || ' ';
  }).join('');
}

function valorEmCentavos(numero, mil) {
  const [inteiro, decimal = ''] = numero.replace(/\./g, '').split(',');
  const centavos = Number(inteiro) * 100 + Number((decimal + '00').slice(0, 2));
  return mil ? centavos * 1000 : centavos;
}

/** Os trechos do texto: separa por linha, ponto e vírgula, ponto final, vírgula, " e " e " ou " (fora de número). */
function trechosDe(norm) {
  const corte = /\n|;|•|\.\s+|,\s+|\s+e\s+(?!(?:r\$\s*)?\d)|\s+ou\s+(?!(?:r\$\s*)?\d)/g;
  const trechos = [];
  let inicio = 0;
  for (const m of norm.matchAll(corte)) {
    trechos.push({ inicio, fim: m.index });
    inicio = m.index + m[0].length;
  }
  trechos.push({ inicio, fim: norm.length });
  return trechos.filter((t) => norm.slice(t.inicio, t.fim).trim());
}

function analisarTrecho(norm, t) {
  const pedaco = norm.slice(t.inicio, t.fim);
  const formas = [];
  const ocupado = new Array(pedaco.length).fill(false);
  for (const [forma, re] of FORMAS_NO_TEXTO) {
    for (const m of pedaco.matchAll(new RegExp(re.source, 'g'))) {
      const de = m.index;
      const ate = m.index + m[0].length;
      if (ocupado.slice(de, ate).some(Boolean)) continue;
      for (let i = de; i < ate; i += 1) ocupado[i] = true;
      formas.push({ forma, inicio: t.inicio + de, fim: t.inicio + ate });
    }
  }
  const valores = [];
  const percentuais = [];
  const quantidades = [];
  for (const m of pedaco.matchAll(VALOR)) {
    const de = t.inicio + m.index;
    const ate = de + m[0].length;
    const depois = norm.slice(ate, ate + 24);
    const comReal = Boolean(m[1]) || Boolean(m[4]);
    // "10%" e o primeiro número de "8 a 10%".
    if (/^\s*(?:%|por ?cento\b)/.test(depois) || (!comReal && /^\s*(?:a|ate|-|–|e)\s*\d+(?:,\d+)?\s*(?:%|por ?cento\b)/.test(depois))) {
      percentuais.push({ texto: m[2], inicio: de, fim: ate });
      continue;
    }
    if (ocupado[m.index]) continue;
    const unidade = !comReal && !m[3] ? DEPOIS_QUANTIDADE.exec(depois) : null;
    if (unidade) {
      // Quantidade ("100 m²"): nem o número é preço, nem a unidade dele é a forma de cobrar.
      quantidades.push({ inicio: de, fim: ate + unidade[0].length });
      continue;
    }
    valores.push({ centavos: valorEmCentavos(m[2], Boolean(m[3])), mil: Boolean(m[3]), inicio: de, fim: ate });
  }
  const daQuantidade = (f) => quantidades.some((q) => f.inicio >= q.inicio && f.inicio < q.fim);
  return { formas: formas.filter((f) => !daQuantidade(f)), valores, percentuais, aCombinar: A_COMBINAR.test(pedaco), pedaco };
}

/**
 * Junta valores que formam faixa ("de 150 a 200", "3 a 5 mil", "entre 200 e 300") e marca "a partir de" e "até".
 * "diária 200 e 300 a visita" não é faixa: o primeiro valor já tem a forma logo antes dele.
 */
function gruposDeValores(norm, inicioDoTrecho, valores, formas = []) {
  const grupos = [];
  let anteriorFim = inicioDoTrecho;
  const temFormaLogoAntes = (v) => formas.some((f) => f.fim <= v.inicio && FORMA_E_VALOR.test(norm.slice(f.fim, v.inicio)));
  for (let i = 0; i < valores.length; i += 1) {
    const v = valores[i];
    const prox = valores[i + 1];
    const antes = norm.slice(anteriorFim, v.inicio);
    const entre = prox ? norm.slice(v.fim, prox.inicio) : '';
    if (prox && ENTRE_VALORES.test(entre) && !(SO_E.test(entre) && temFormaLogoAntes(v))) {
      // "de 3 a 5 mil": o "mil" do segundo vale para o primeiro.
      const min = prox.mil && !v.mil ? v.centavos * 1000 : v.centavos;
      grupos.push({ valorMin: Math.min(min, prox.centavos), valorMax: Math.max(min, prox.centavos), inicio: v.inicio, fim: prox.fim });
      anteriorFim = prox.fim;
      i += 1;
      continue;
    }
    if (APARTIR.test(antes)) grupos.push({ valorMin: v.centavos, valorMax: null, inicio: v.inicio, fim: v.fim });
    else if (ATE.test(antes)) grupos.push({ valorMin: null, valorMax: v.centavos, inicio: v.inicio, fim: v.fim });
    else grupos.push({ valorMin: v.centavos, valorMax: v.centavos, inicio: v.inicio, fim: v.fim });
    anteriorFim = v.fim;
  }
  return grupos;
}

function observacaoDe(forma, original, norm, t, aCombinar) {
  const pedaco = norm.slice(t.inicio, t.fim);
  if (aCombinar) {
    const m = A_COMBINAR.exec(pedaco);
    return m ? original.slice(t.inicio + m.index, t.fim).trim().slice(0, LIMITES.observacao) : '';
  }
  if (forma === 'ponto') {
    if (/eletric/.test(pedaco)) return 'ponto elétrico';
    if (/hidraul|agua|esgoto|encanamento/.test(pedaco)) return 'ponto hidráulico';
    if (/\brede\b|internet|logic/.test(pedaco)) return 'ponto de rede';
    return '';
  }
  if (forma === 'visita') return /tecnic/.test(pedaco) ? 'visita técnica' : '';
  if (forma === 'm2' || forma === 'metro') {
    const m = /(?:m²|m2|metros?(?: quadrados?| linear(?:es)?| corridos?)?|mq|ml)\s+(?:de|do|da)\s+([a-z]+(?: [a-z]+)*?)(?=\s*$|\s*,|\s*r\$|\s*\d|\s+(?:por|a|o|e|ou|na|no|com)\b)/.exec(pedaco);
    return m ? original.slice(t.inicio + m.index + m[0].indexOf(m[1]), t.inicio + m.index + m[0].indexOf(m[1]) + m[1].length).trim() : '';
  }
  return '';
}

function nomeDaForma(rede, id) {
  const f = formaDaRede(rede, id);
  return f ? f.nome : id;
}

/**
 * Lê, por regras simples, como o profissional cobra a partir do texto que ele escreveu (ou falou). Não inventa preço:
 * só pega o que está escrito. A pessoa confere os campos antes de gravar (a tela mostra LINHA_DAS_REGRAS).
 * Exemplos: "cobro 250 a diária" → diária R$ 250; "R$ 45 o metro de reboco" → por m² R$ 45 (reboco);
 * "projeto a partir de 3 mil" → projeto R$ 3.000 ou mais; "10% da obra" → 10% da obra; "ponto elétrico 80 reais" →
 * por ponto R$ 80; "visita técnica 300" → visita R$ 300; "empreitada, depende do serviço" → empreitada a combinar.
 * Telefone, e-mail e documento escritos no texto são tirados antes da leitura.
 * @param {string} texto
 * @param {{rede: object}} contexto o conteúdo de dados/rede.json (formas e faixas)
 * @returns {{cobrancas: object[], faltou: {trecho: string, forma?: string, texto: string}[],
 *   duvidas: {trecho: string, texto: string}[]}} cobrancas: no formato do cadastro; faltou: o que precisa de mais
 *   informação (forma sem valor); duvidas: o que a pessoa precisa conferir (valor sem forma, metro quadrado ou linear,
 *   valor fora da faixa)
 */
export function lerCobrancaDoTexto(texto, contexto = {}) {
  const rede = contexto.rede;
  if (!formasDaRede(rede).length) throw new TypeError('lerCobrancaDoTexto precisa da configuração da rede');
  const cobrancas = [];
  const faltou = [];
  const duvidas = [];
  let original = typeof texto === 'string' ? texto : '';
  if (original.length > LIMITES.texto) {
    original = original.slice(0, LIMITES.texto);
    duvidas.push({ trecho: '', texto: `Li só as primeiras ${LIMITES.texto} letras do texto.` });
  }
  const limpo = tirarContato(original);
  if (limpo.tirou) duvidas.push({ trecho: '', texto: 'Tirei do texto telefone, e-mail ou documento: o perfil não mostra contato.' });
  original = limpo.texto;
  const norm = semAcentoMesmoTamanho(original);

  // Trechos analisados; um trecho só com "depende do serviço" (ou só com valor) junta com o vizinho que tem a forma.
  const analisados = trechosDe(norm).map((t) => ({ t, ...analisarTrecho(norm, t) }));
  const juntos = [];
  const juntar = (anterior, a) => {
    anterior.formas.push(...a.formas);
    anterior.valores.push(...a.valores);
    anterior.aCombinar = anterior.aCombinar || a.aCombinar;
    anterior.t = { inicio: anterior.t.inicio, fim: a.t.fim };
    anterior.pedaco = norm.slice(anterior.t.inicio, anterior.t.fim);
  };
  for (const a of analisados) {
    const anterior = juntos[juntos.length - 1];
    const temForma = a.formas.length > 0;
    const temValor = a.valores.length > 0 || a.percentuais.length > 0;
    const antForma = Boolean(anterior) && anterior.formas.length > 0;
    const antValor = Boolean(anterior) && (anterior.valores.length > 0 || anterior.percentuais.length > 0);
    if (anterior && !temForma && !a.percentuais.length && (a.aCombinar || a.valores.length) && antForma && !antValor) {
      // "empreitada, depende do serviço" e "diária, 250": a forma veio antes.
      juntar(anterior, a);
    } else if (anterior && temForma && !temValor && !a.aCombinar && !antForma && anterior.valores.length && !anterior.percentuais.length) {
      // "250, a diária": o valor veio antes da forma.
      juntar(anterior, a);
    } else if (anterior && !temForma && !temValor && !a.aCombinar) {
      // "projeto elétrico e hidráulico": o trecho sem forma e sem valor fica com o anterior.
      juntar(anterior, a);
    } else {
      juntos.push({ ...a, valores: [...a.valores], formas: [...a.formas] });
    }
  }

  for (const a of juntos) {
    const trecho = original.slice(a.t.inicio, a.t.fim).trim();
    const grupos = gruposDeValores(norm, a.t.inicio, a.valores, a.formas);
    let formas = a.formas;
    const cubico = formas.find((f) => f.forma === 'cubico');
    if (cubico) {
      duvidas.push({ trecho, texto: 'Cobrar por metro cúbico (m³) não está nas formas do app. Escolha outra forma.' });
      formas = formas.filter((f) => f.forma !== 'cubico');
      if (!formas.length) continue;
    }
    // "metro" sozinho: área (m²) ou linha (metro linear)?
    formas = formas.map((f) => {
      if (f.forma !== 'metro?') return f;
      if (DE_LINHA.test(a.pedaco) && !DE_AREA.test(a.pedaco)) return { ...f, forma: 'metro' };
      if (!DE_AREA.test(a.pedaco)) duvidas.push({ trecho, texto: 'Por metro: é metro quadrado (m²) ou metro linear? Ficou por m². Confira.' });
      return { ...f, forma: 'm2' };
    });

    // Percentual: "10% da obra".
    if (a.percentuais.length) {
      const pontos = a.percentuais.map((p) => Number(p.texto.replace(',', '.')));
      const inteiros = pontos.map((p) => arredondar(p));
      if (pontos.some((p, i) => p !== inteiros[i])) duvidas.push({ trecho, texto: 'O percentual fica em número inteiro. Confira.' });
      const cob = { forma: 'percentual', percentual: Math.min(...inteiros), observacao: '' };
      if (inteiros.length > 1 && Math.max(...inteiros) !== cob.percentual) cob.percentualMax = Math.max(...inteiros);
      const outra = formas.find((f) => f.forma !== 'percentual');
      if (outra && !grupos.length) cob.observacao = nomeDaForma(rede, outra.forma).replace(/^por /, '');
      conferirFaixa(cob, rede, trecho, duvidas);
      cobrancas.push(cob);
      if (!grupos.length) continue;
      formas = formas.filter((f) => f !== outra);
    }

    if (!formas.length) {
      for (const g of grupos) {
        const v = g.valorMin ?? g.valorMax;
        duvidas.push({ trecho, texto: `Achei ${formatarReais(v)}, mas não achei a forma de cobrar (por dia, por m², por projeto...).` });
      }
      if (!grupos.length && a.aCombinar) duvidas.push({ trecho, texto: 'Achei "a combinar", mas não achei a forma de cobrar.' });
      continue;
    }

    // "200 a diária e 300 a visita": o valor seguido da forma (só com "a", "o", "por"... no meio) é dessa forma.
    // O resto vai para a forma mais perto dele no trecho.
    const daForma = new Map(formas.map((f) => [f, []]));
    for (const g of grupos) {
      const colada = formas.find((f) => f.inicio >= g.fim && VALOR_E_FORMA.test(norm.slice(g.fim, f.inicio)));
      if (colada) {
        daForma.get(colada).push(g);
        continue;
      }
      const meio = (g.inicio + g.fim) / 2;
      let melhor = null;
      for (const f of formas) {
        const d = Math.abs((f.inicio + f.fim) / 2 - meio);
        if (!melhor || d < melhor.d || (d === melhor.d && f.inicio < melhor.f.inicio)) melhor = { f, d };
      }
      daForma.get(melhor.f).push(g);
    }
    for (const f of formas) {
      const seus = daForma.get(f);
      const observacao = observacaoDe(f.forma, original, norm, a.t, a.aCombinar && !seus.length);
      if (!seus.length) {
        if (a.aCombinar) cobrancas.push({ forma: f.forma, valorMin: null, valorMax: null, aCombinar: true, observacao });
        else faltou.push({ trecho, forma: f.forma, texto: `Falta o valor ${nomeDaForma(rede, f.forma)}.` });
        continue;
      }
      const mins = seus.map((g) => g.valorMin).filter((v) => v !== null);
      const maxs = seus.map((g) => g.valorMax).filter((v) => v !== null);
      const cob = {
        forma: f.forma,
        valorMin: mins.length ? Math.min(...mins) : null,
        valorMax: maxs.length ? Math.max(...maxs) : null,
        observacao,
      };
      conferirFaixa(cob, rede, trecho, duvidas);
      cobrancas.push(cob);
    }
  }

  if (!cobrancas.length && !faltou.length && !duvidas.some((d) => d.trecho)) {
    faltou.push({ trecho: '', texto: 'Não achei nenhum jeito de cobrar no texto. Escreva, por exemplo: "cobro 250 a diária".' });
  }
  return { cobrancas: semRepetir(cobrancas), faltou, duvidas };
}

function conferirFaixa(cob, rede, trecho, duvidas) {
  const forma = formaDaRede(rede, cob.forma);
  if (!forma) return;
  if (forma.valor === 'percentual') {
    for (const p of [cob.percentual, cob.percentualMax].filter((x) => x !== undefined)) {
      if (p < forma.minimo || p > forma.maximo) duvidas.push({ trecho, texto: `${p}% ficou fora da faixa do app (${forma.minimo}% a ${forma.maximo}%). Confira.` });
    }
    return;
  }
  for (const v of [cob.valorMin, cob.valorMax].filter((x) => x !== null && x !== undefined)) {
    if (v < forma.minimo || v > forma.maximo) {
      duvidas.push({ trecho, texto: `${formatarReais(v)} ${forma.nome} ficou fora da faixa do app (${formatarReais(forma.minimo)} a ${formatarReais(forma.maximo)}). Confira.` });
      return;
    }
  }
}

function semRepetir(cobrancas) {
  const vistas = new Set();
  return cobrancas.filter((c) => {
    const chave = JSON.stringify(c);
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  });
}

// ───────────────────────── antes de mandar para a IA ─────────────────────────

// Número de registro de conselho: "CREA-MG 000000/D", "CAU A000000-0", "CAU: A00000-0", "CAU nº A0000000",
// "meu registro é A000000-0", "registro profissional 000000". Entre o conselho (ou "registro") e o número podem vir o
// estado e palavras curtas (é, nº, número, do, de...); o número pode ter letra na frente e sufixo ("/D").
// Um caractere ou uma palavra por vez (sem "+" dentro do "*": a busca não fica presa em texto comprido).
const LIGA_REGISTRO = String.raw`(?:[\s:#=/.–-]|(?:n[ºo°]?|n[úu]mero|num|nro|[ée]|eh|o|do|da|de|na|sob|profissional|conselho|${UFS.join('|')})(?!\p{L}))*`;
const NUMERO_DE_REGISTRO = String.raw`((?:\p{L}{1,2}[\s.-]?)?\d(?:[\d./-]*\d)?(?:[/-]?\p{L}{1,2})?)(?![\p{L}\d]|[./-][\p{L}\d])`;
const DINHEIRO_DEPOIS = String.raw`(?!\s*(?:%|reais|real|mil|contos?|pila|k)(?![\p{L}\d]))`;

const CONTATOS = [
  /[^\s@]+@[^\s@]+\.[^\s@]+/g, // e-mail
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, // chave Pix aleatória
  /\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g, // CNPJ
  /\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, // CPF
  /(?:\+?55\s?)?(?:\(?\d{2}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}\b/g, // telefone
  // Registro com o nome do conselho: qualquer número.
  new RegExp(String.raw`(?<![\p{L}\d])(?:crea|cau|cft|crt)(?![\p{L}\d])${LIGA_REGISTRO}${NUMERO_DE_REGISTRO}${DINHEIRO_DEPOIS}`, 'giu'),
  // "registro" sozinho também é a peça do encanador ("registro de gaveta 80 reais"): só número com letra na frente
  // ou com 4 algarismos ou mais, e nunca seguido de reais, mil ou %.
  {
    re: new RegExp(String.raw`(?<![\p{L}\d])registro(?![\p{L}\d])${LIGA_REGISTRO}${NUMERO_DE_REGISTRO}${DINHEIRO_DEPOIS}`, 'giu'),
    aceita: (m, numero) => /^\p{L}/u.test(numero) || (numero.match(/\d/g) || []).length >= 4,
  },
  // Chave Pix escrita depois de "pix" ("pix: ...", "meu pix é ..."); e-mail, CPF, telefone e chave aleatória já saíram.
  {
    re: /(?<![\p{L}\d])pix(?![\p{L}\d])(?:[\s:=–-]|(?:é|eh)(?!\p{L}))*([^\s:=–-]\S*)/giu,
    aceita: (m, chave) => !/^(?:r\$)?\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?[,.;]?$/i.test(chave),
  },
];

function tirarContato(original) {
  let saida = original;
  let tirou = false;
  for (const item of CONTATOS) {
    const re = item instanceof RegExp ? item : item.re;
    saida = saida.replace(new RegExp(re.source, re.flags), (m, ...grupos) => {
      // Valor em dinheiro com milhar ("R$ 1.200.000") não é telefone.
      if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(m.trim())) return m;
      if (!(item instanceof RegExp) && !item.aceita(m, typeof grupos[0] === 'string' ? grupos[0] : '')) return m;
      tirou = true;
      return ' '.repeat(m.length);
    });
  }
  return { texto: saida, tirou };
}

/** "A000000-0" vira uma expressão que acha o número com ou sem ponto, traço, barra e espaço no meio. */
function expressaoDoNumero(numero) {
  const partes = [...String(numero ?? '')].filter((ch) => /[\p{L}\d]/u.test(ch)).map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (partes.filter((ch) => /\d/.test(ch)).length < 3) return null;
  return new RegExp(`(?<![\\p{L}\\d])${partes.join('[\\s./-]?')}(?![\\p{L}\\d])`, 'giu');
}

/**
 * O texto do profissional pronto para a IA: sem CPF, CNPJ, telefone, e-mail, chave Pix, número de registro (com ou
 * sem o nome do conselho: "CAU A000000-0", "meu registro é A000000-0") e nomes de pessoa que a tela conhece (o nome
 * do próprio cadastro). Os valores em dinheiro ficam (são o que a IA precisa ler).
 * @param {string} texto
 * @param {{nomes?: string[], registro?: string|{numero: string}|Array<string|{numero: string}>}} [opcoes]
 *   nomes: nomes de pessoa para tirar (cada nome inteiro e cada palavra dele com 3 letras ou mais); registro: o
 *   registro do próprio cadastro (o objeto { conselho, numero, uf } ou só o número), tirado do texto onde aparecer,
 *   com ou sem ponto, traço e barra
 * @returns {string}
 */
export function textoParaIA(texto, opcoes = {}) {
  let saida = tirarContato(typeof texto === 'string' ? texto.slice(0, LIMITES.texto) : '').texto;
  const registros = (Array.isArray(opcoes.registro) ? opcoes.registro : [opcoes.registro])
    .map((r) => (r && typeof r === 'object' ? r.numero : r))
    .map(expressaoDoNumero)
    .filter(Boolean);
  for (const re of registros) saida = saida.replace(re, ' ');
  const nomes = (Array.isArray(opcoes.nomes) ? opcoes.nomes : []).map((n) => String(n || '').trim()).filter(Boolean);
  const palavras = new Set();
  for (const nome of nomes) {
    palavras.add(nome);
    for (const p of nome.split(/\s+/)) if (p.length >= 3) palavras.add(p);
  }
  for (const p of [...palavras].sort((a, b) => b.length - a.length)) {
    const escapado = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    saida = saida.replace(new RegExp(`(^|[^\\p{L}])${escapado}(?=$|[^\\p{L}])`, 'giu'), '$1[nome]');
  }
  return saida.replace(/\s+/g, ' ').trim();
}

/**
 * Confere, campo por campo, as formas de cobrar que a IA devolveu. Só passa o que está no formato do cadastro e
 * dentro da faixa de dados/rede.json; o resto sai (e é contado). A pessoa confere antes de gravar (LINHA_DA_IA).
 * @param {unknown} lista o que a IA devolveu
 * @param {{rede: object}} contexto
 * @returns {{cobrancas: object[], descartadas: number}}
 */
export function validarCobrancasDaIA(lista, contexto = {}) {
  const rede = contexto.rede;
  const entrada = Array.isArray(lista) ? lista.slice(0, LIMITES.cobrancas) : [];
  const cobrancas = [];
  for (const bruta of entrada) {
    if (!bruta || typeof bruta !== 'object') continue;
    const forma = formaDaRede(rede, bruta.forma);
    if (!forma) continue;
    const observacao = texto(bruta.observacao).slice(0, LIMITES.observacao);
    let cob;
    if (forma.valor === 'percentual') {
      cob = { forma: forma.id, percentual: bruta.percentual, observacao };
      if (bruta.percentualMax !== undefined && bruta.percentualMax !== null) cob.percentualMax = bruta.percentualMax;
    } else if (bruta.aCombinar === true) {
      cob = { forma: forma.id, valorMin: null, valorMax: null, aCombinar: true, observacao };
    } else {
      cob = { forma: forma.id, valorMin: bruta.valorMin ?? null, valorMax: bruta.valorMax ?? null, observacao };
    }
    const erros = [];
    validarCobranca(cob, 0, rede, erros);
    if (!erros.length) cobrancas.push(cob);
  }
  return { cobrancas, descartadas: (Array.isArray(lista) ? lista.length : 0) - cobrancas.length };
}

// ───────────────────────── referência anônima de preço ─────────────────────────

/** Arredonda a N algarismos significativos (R$ 147 vira R$ 150 com 2): para não identificar ninguém. */
export function arredondarParaReferencia(valor, algarismos = 2) {
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  const inteiro = arredondar(valor);
  const casas = String(inteiro).length - algarismos;
  if (casas <= 0) return inteiro;
  const passo = 10 ** casas;
  return arredondar(inteiro / passo) * passo;
}

/**
 * Arredonda em degraus de meio algarismo: com 2 algarismos, R$ 18 a R$ 99 andam de R$ 5 em R$ 5 e R$ 100 a R$ 999 de
 * R$ 50 em R$ 50. `sentido`: 'baixo' (a ponta de baixo da faixa), 'cima' (a de cima) ou 'perto' (a mediana). Para
 * fora nas pontas: a faixa fica mais larga, nunca mais estreita que a conta.
 */
export function arredondarNoDegrau(valor, algarismos = 2, sentido = 'perto') {
  if (!Number.isFinite(valor) || valor <= 0) return 0;
  const inteiro = arredondar(valor);
  const casas = String(inteiro).length - algarismos;
  const degrau = casas < 0 ? 1 : 5 * 10 ** casas;
  const conta = sentido === 'baixo' ? Math.floor : sentido === 'cima' ? Math.ceil : arredondar;
  return Math.max(conta(inteiro / degrau) * degrau, sentido === 'baixo' ? Math.min(inteiro, degrau) : degrau);
}

/**
 * Referência anônima de preço por profissão, forma de cobrar e estado: faixa e mediana, só de quem aceitou no
 * cadastro (aceiteReferencia) e só com pelo menos `referencia.minimoDeCadastros` pessoas na mesma combinação
 * (dados/rede.json). Cada pessoa conta uma vez (pelo id); "a combinar" não entra.
 * Para ninguém ser descoberto pela faixa (quem conhece os preços dos outros 4 acharia o do quinto): as pontas deixam
 * de fora o menor e o maior preço (a de baixo é o segundo menor, a de cima o segundo maior, então cada ponta tem
 * pelo menos 2 pessoas nela ou além dela) e saem arredondadas para fora em degraus de meio algarismo
 * (`referencia.algarismosSignificativos`; veja arredondarNoDegrau). Em centavos; na forma 'percentual', em pontos.
 * @param {object[]} cadastros
 * @param {{profissao: string, forma: string, uf?: string}} filtro sem uf, o Brasil todo
 * @param {{rede: object}} contexto
 * @returns {{n: number, minimo: number, mediana: number, maximo: number}|null}
 */
export function referenciaDePrecos(cadastros, filtro = {}, contexto = {}) {
  const rede = contexto.rede || {};
  const ref = rede.referencia || {};
  const minimo = Number.isInteger(ref.minimoDeCadastros) && ref.minimoDeCadastros > 0 ? ref.minimoDeCadastros : null;
  const algarismos = Number.isInteger(ref.algarismosSignificativos) && ref.algarismosSignificativos > 0 ? ref.algarismosSignificativos : null;
  if (!minimo || !algarismos || !filtro.profissao || !filtro.forma) return null;
  const percentual = (formaDaRede(rede, filtro.forma) || {}).valor === 'percentual';
  const faixas = [];
  const vistos = new Set();
  for (const c of Array.isArray(cadastros) ? cadastros : []) {
    if (!c || c.removido || c.aceiteReferencia !== true) continue;
    const quem = c.id ?? c.conta;
    if (quem != null && vistos.has(quem)) continue;
    if (!Array.isArray(c.profissoes) || !c.profissoes.includes(filtro.profissao)) continue;
    if (filtro.uf && c.uf !== filtro.uf) continue;
    const delas = (Array.isArray(c.cobrancas) ? c.cobrancas : []).filter((cob) => cob && cob.forma === filtro.forma && cob.aCombinar !== true);
    const pares = delas.map((cob) => {
      const lo = percentual ? cob.percentual : (cob.valorMin ?? cob.valorMax);
      const hi = percentual ? (cob.percentualMax ?? cob.percentual) : (cob.valorMax ?? cob.valorMin);
      return Number.isFinite(lo) && Number.isFinite(hi) && lo > 0 && hi >= lo ? [lo, hi] : null;
    }).filter(Boolean);
    if (!pares.length) continue;
    if (quem != null) vistos.add(quem);
    faixas.push([Math.min(...pares.map((p) => p[0])), Math.max(...pares.map((p) => p[1]))]);
  }
  if (faixas.length < Math.max(minimo, 3)) return null;
  const meios = faixas.map(([lo, hi]) => (lo + hi) / 2).sort((a, b) => a - b);
  const meio = Math.floor(meios.length / 2);
  const mediana = meios.length % 2 ? meios[meio] : (meios[meio - 1] + meios[meio]) / 2;
  const baixos = faixas.map((f) => f[0]).sort((a, b) => a - b);
  const altos = faixas.map((f) => f[1]).sort((a, b) => b - a);
  const minimoDaFaixa = arredondarNoDegrau(baixos[1], algarismos, 'baixo');
  const maximoDaFaixa = arredondarNoDegrau(altos[1], algarismos, 'cima');
  const medianaDaFaixa = Math.min(Math.max(arredondarNoDegrau(mediana, algarismos, 'perto'), minimoDaFaixa), maximoDaFaixa);
  return { n: faixas.length, minimo: minimoDaFaixa, mediana: medianaDaFaixa, maximo: maximoDaFaixa };
}

// ───────────────────────── busca ─────────────────────────

// Palavras que não ajudam a achar ninguém ("tô", "tá" e "se" escritos sem acento e em minúsculas também).
const VAZIAS = new Set(['de', 'da', 'do', 'das', 'dos', 'a', 'o', 'as', 'os', 'e', 'em', 'no', 'na', 'nos', 'nas', 'para', 'pra', 'pro', 'com', 'um', 'uma', 'que', 'quero', 'preciso', 'procuro', 'precisando', 'bom', 'boa', 'barato', 'barata', 'perto', 'aqui', 'meu', 'minha', 'servico', 'obra', 'casa', 'por', 'favor', 'tem', 'algum', 'alguem', 'profissional', 'ou', 'to', 'ta', 'se']);

// O jeito de pedir na barra ("quero falar com", "preciso contratar"), já sem acento e no singular: não é profissão.
const DO_PEDIDO = new Set(['falar', 'contratar', 'chamar', 'achar', 'encontrar', 'buscar', 'procurar', 'indicacao', 'indica', 'conhece', 'conhecer', 'alguem', 'gente', 'pessoa', 'ajuda', 'ajudar', 'orcamento', 'pedir', 'fazer', 'servico', 'trabalho', 'urgente', 'hoje', 'amanha', 'agora', 'onde', 'como', 'qual', 'quem', 'voce', 'voces', 'tambem', 'muito', 'mais', 'esta', 'estou', 'sabe', 'precisa', 'precisava', 'queria', 'gostaria', 'consegue', 'arrumar', 'consertar', 'trocar', 'instalar', 'colocar', 'botar', 'chamo', 'nome', 'mim', 'nossa', 'nosso', 'minha', 'meu', 'sua', 'seu', 'isso', 'esse', 'essa', 'aqui', 'ali', 'la']);

/**
 * Os estados pelo nome, para a busca entender "pedreiro em Goiás" e "arquiteto em Minas" (a sigla vem de UFS, em
 * js/nucleo/modelo.js). apelidos: outros jeitos comuns de falar o estado.
 */
export const ESTADOS = Object.freeze([
  { uf: 'AC', nome: 'Acre' }, { uf: 'AL', nome: 'Alagoas' }, { uf: 'AM', nome: 'Amazonas' }, { uf: 'AP', nome: 'Amapá' },
  { uf: 'BA', nome: 'Bahia' }, { uf: 'CE', nome: 'Ceará' }, { uf: 'DF', nome: 'Distrito Federal' },
  { uf: 'ES', nome: 'Espírito Santo' }, { uf: 'GO', nome: 'Goiás' }, { uf: 'MA', nome: 'Maranhão' },
  { uf: 'MG', nome: 'Minas Gerais', apelidos: ['Minas'] }, { uf: 'MS', nome: 'Mato Grosso do Sul' },
  { uf: 'MT', nome: 'Mato Grosso' }, { uf: 'PA', nome: 'Pará' }, { uf: 'PB', nome: 'Paraíba' },
  { uf: 'PE', nome: 'Pernambuco' }, { uf: 'PI', nome: 'Piauí' }, { uf: 'PR', nome: 'Paraná' },
  { uf: 'RJ', nome: 'Rio de Janeiro' }, { uf: 'RN', nome: 'Rio Grande do Norte' }, { uf: 'RO', nome: 'Rondônia' },
  { uf: 'RR', nome: 'Roraima' }, { uf: 'RS', nome: 'Rio Grande do Sul' }, { uf: 'SC', nome: 'Santa Catarina' },
  { uf: 'SE', nome: 'Sergipe' }, { uf: 'SP', nome: 'São Paulo' }, { uf: 'TO', nome: 'Tocantins' },
].map((e) => Object.freeze({ ...e, apelidos: Object.freeze(e.apelidos || []) })));

/** "Goiás" para 'GO' (vazio quando não é estado). */
export function nomeDoEstado(uf) {
  const e = ESTADOS.find((x) => x.uf === uf);
  return e ? e.nome : '';
}

// Sem acento, estes nomes e siglas são palavras comuns ("para", "se", "tô", "pé", "má", "pá", "ap"): só valem como estado
// escritos com acento ("Pará") ou em maiúsculas ("SE"), ou logo depois de "em", "no", "na", "do" ou "da".
const ESTADOS_DUVIDOSOS = new Set(['para', 'se', 'to', 'pe', 'ma', 'pa', 'ap']);
const ANTES_DE_LUGAR = new Set(['em', 'no', 'na', 'do', 'da']);

/** As palavras do texto, cada uma com o jeito escrito (com acento e maiúsculas) e o jeito de comparar. */
function tokensDe(valor) {
  const tokens = [];
  for (const escrito of String(valor ?? '').split(/[^\p{L}\p{N}²%]+/u)) {
    for (const n of paraBusca(escrito).split(' ')) if (n) tokens.push({ escrito, n });
  }
  return tokens;
}

/** Acha os estados no texto (nome, apelido ou sigla), na ordem do texto; marca as palavras usadas. */
function estadosDosTokens(tokens, usada, textoTodo) {
  const caixaAlta = textoTodo === textoTodo.toUpperCase();
  const frases = [];
  for (const e of ESTADOS) {
    for (const nome of [e.nome, ...e.apelidos]) frases.push({ uf: e.uf, ps: paraBusca(nome).split(' ') });
    frases.push({ uf: e.uf, ps: [e.uf.toLowerCase()], sigla: true });
  }
  frases.sort((a, b) => b.ps.length - a.ps.length);
  const achados = [];
  for (const f of frases) {
    for (let i = 0; i + f.ps.length <= tokens.length; i += 1) {
      if (!f.ps.every((p, j) => !usada[i + j] && tokens[i + j].n === p)) continue;
      if (f.ps.length === 1 && ESTADOS_DUVIDOSOS.has(f.ps[0])) {
        const escrito = tokens[i].escrito;
        const marcado = f.sigla ? (!caixaAlta && escrito === f.uf) : normalizar(escrito) !== escrito.toLowerCase();
        const lugar = i > 0 && ANTES_DE_LUGAR.has(tokens[i - 1].n);
        if (!marcado && !lugar) continue;
      }
      for (let j = 0; j < f.ps.length; j += 1) usada[i + j] = true;
      achados.push({ uf: f.uf, i });
    }
  }
  // Na ordem em que aparecem no texto, sem repetir.
  return [...new Set(achados.sort((a, b) => a.i - b.i).map((a) => a.uf))];
}

/**
 * As profissões e os estados que o texto cita: profissões pelo nome e pelas palavras de busca de dados/profissoes.json,
 * sem acento e com plural simples (a frase mais longa ganha: "engenheiro eletricista" acha o engenheiro eletricista,
 * não o eletricista); estados pelo nome, apelido ou sigla ("Goiás", "minas", "MG", "São Paulo").
 * @param {string} texto
 * @param {object|object[]} profissoes
 * @returns {{ids: string[], resto: string[], ufs: string[]}} resto: as palavras do texto que não fazem parte de
 *   profissão nem de estado; ufs: as siglas dos estados achados (a tela mostra o chip do estado)
 */
export function profissoesDoTexto(texto, profissoes) {
  const { ids, resto, ufs } = lidoDaFrase(texto, profissoes);
  return { ids, resto, ufs };
}

/**
 * O mesmo que profissoesDoTexto e, junto, as palavras que sobraram como escritas (sem acento, minúsculas, sem o
 * singular simples): é o que a busca pela barra usa quando a frase não cita profissão da lista ("restaurador de
 * vitrais"; veja textoDaBuscaPelaBarra).
 * @returns {{ids: string[], resto: string[], ufs: string[], restoEscrito: string[]}}
 */
export function lidoDaFrase(texto, profissoes) {
  const tokens = tokensDe(texto);
  const usada = new Array(tokens.length).fill(false);
  const ufs = estadosDosTokens(tokens, usada, String(texto ?? ''));
  const palavras = tokens.map((t) => raiz(t.n));
  const frases = [];
  for (const p of listaDeProfissoes(profissoes)) {
    for (const f of [p.nome, p.id.replace(/-/g, ' '), ...(Array.isArray(p.palavras) ? p.palavras : [])]) {
      const ps = palavrasDe(f);
      if (ps.length) frases.push({ id: p.id, ps });
    }
  }
  frases.sort((a, b) => b.ps.length - a.ps.length);
  const ids = [];
  for (const { id, ps } of frases) {
    for (let i = 0; i + ps.length <= palavras.length; i += 1) {
      if (ps.every((p, j) => !usada[i + j] && palavras[i + j] === p)) {
        for (let j = 0; j < ps.length; j += 1) usada[i + j] = true;
        if (!ids.includes(id)) ids.push(id);
      }
    }
  }
  const sobra = (p, i) => !usada[i] && !VAZIAS.has(p) && p.length > 1;
  return { ids, resto: palavras.filter(sobra), ufs, restoEscrito: tokens.map((t) => t.n).filter((_, i) => sobra(palavras[i], i)) };
}

/**
 * O nome curto da profissão para o campo da busca: o nome da lista sem o que vem entre parênteses ("Encanador
 * (bombeiro hidráulico)" vira "Encanador"). Lido de novo por profissoesDoTexto, acha a mesma profissão.
 * @param {string} id
 * @param {object|object[]} profissoes
 */
export function nomeCurtoDaProfissao(id, profissoes) {
  const lista = listaDeProfissoes(profissoes);
  const p = lista.find((x) => x.id === id);
  if (!p) return '';
  // O primeiro jeito que a busca lê de volta como esta profissão, sem sobrar palavra: o nome sem parênteses, o nome
  // inteiro ou a chave ("Vistoria de imóvel" deixaria "imovel" sobrando; "vistoria imovel" não deixa).
  const jeitos = [String(p.nome).replace(/\s*\(.*\)\s*$/, '').trim(), String(p.nome), p.id.replace(/-/g, ' ')];
  return jeitos.find((t) => {
    const r = profissoesDoTexto(t, lista);
    return r.ids.length === 1 && r.ids[0] === p.id && !r.resto.length && !r.ufs.length;
  }) || jeitos[0];
}

/**
 * O texto que a busca da rede recebe de uma frase da barra de baixo ("preciso de um eletricista em Goiás", "quero
 * falar com um arquiteto"): só as profissões e os estados que a frase cita, sem o resto ("preciso", "falar com"), que
 * a busca exigiria no cadastro. Sem IA, as profissões vêm das palavras da lista (profissoesDoTexto); com a IA, das
 * chaves que ela escolheu da lista fechada (já conferidas).
 * @param {{ids: string[], ufs: string[], resto?: string[], restoEscrito?: string[]}} lido sem profissão da lista, as
 *   palavras que sobraram (restoEscrito ou resto) entram no lugar dela, sem o jeito de pedir
 * @param {object|object[]} profissoes
 * @returns {string} por exemplo "Eletricista em Goiás"; vazio quando a frase não cita profissão nem estado
 */
export function textoDaBuscaPelaBarra(lido, profissoes) {
  const ids = Array.isArray(lido && lido.ids) ? lido.ids : [];
  const ufs = Array.isArray(lido && lido.ufs) ? lido.ufs : [];
  let nomes = [...new Set(ids.map((id) => nomeCurtoDaProfissao(id, profissoes)).filter(Boolean))].slice(0, 3);
  // Sem profissão da lista, ficam as palavras que sobraram (uma profissão escrita no cadastro, como "restaurador de
  // vitrais"), sem o jeito de pedir ("falar com", "contratar").
  const resto = Array.isArray(lido && lido.restoEscrito) ? lido.restoEscrito : (Array.isArray(lido && lido.resto) ? lido.resto : []);
  if (!nomes.length) nomes = [...new Set(resto.filter((p) => typeof p === 'string' && p.length > 2 && !DO_PEDIDO.has(p) && !DO_PEDIDO.has(raiz(p))))].slice(0, 3);
  const estados = [...new Set(ufs.map(nomeDoEstado).filter(Boolean))].slice(0, 2);
  const lugar = estados.length ? `em ${estados.join(' ou ')}` : '';
  return [nomes.join(' '), lugar].filter(Boolean).join(' ').slice(0, 120);
}

function textoDoCadastro(c, lista) {
  const daProfissao = (Array.isArray(c.profissoes) ? c.profissoes : []).flatMap((id) => {
    const p = lista.find((x) => x.id === id);
    return p ? [p.nome, ...(p.palavras || [])] : [];
  });
  const cobrancas = (Array.isArray(c.cobrancas) ? c.cobrancas : []).map((x) => (x && x.observacao) || '');
  const partes = [c.nome, c.especialidade, outraProfissaoDe(c), ...(c.cidades || []), c.uf, c.nomeDaEmpresa, ...daProfissao, ...cobrancas];
  return new Set(palavrasDe(partes.filter((x) => typeof x === 'string' && x).join(' ')));
}

/**
 * Busca na rede. Sem acento e com sinônimo ("bombeiro" acha encanador, "mestre" acha mestre de obras). O estado
 * escrito no texto ("cerqueiro em Goiás", "pedreiro em minas", "MG") vira filtro de estado (veja profissoesDoTexto,
 * que devolve as siglas achadas para a tela mostrar o chip); junto com `filtro.uf`, valem os dois.
 * Ordem estável: online primeiro, depois a avaliação (maior primeiro; sem avaliação no fim), depois o nome.
 * @param {object[]} cadastros
 * A profissão escrita pela pessoa ("Outra profissão") entra na busca como as palavras do cadastro (sem acento, tanto
 * faz maiúscula); se ela cita uma profissão da lista ("Soldador naval"), conta também como essa profissão.
 * @param {{texto?: string, profissao?: string, uf?: string, cidade?: string, online?: boolean, forma?: string,
 *   precoMax?: number, jeito?: string}} filtro precoMax (centavos): com `forma`, o menor valor dessa forma de cobrar
 *   (na forma 'percentual', em pontos); sem `forma`, o preço da consulta; jeito: id de comoTrabalha.jeitos
 *   (dados/rede.json; o cadastro de antes conta pelo que tinha, veja jeitosDoCadastro)
 * @param {{profissoes: object|object[]}} contexto
 * @returns {object[]} os cadastros que passam, na ordem (os mesmos objetos)
 */
export function buscarProfissionais(cadastros, filtro = {}, contexto = {}) {
  const lista = listaDeProfissoes(contexto.profissoes);
  const doTexto = texto(filtro.texto) ? profissoesDoTexto(filtro.texto, lista) : null;
  const cidade = texto(filtro.cidade) ? normalizar(filtro.cidade) : '';
  const achados = (Array.isArray(cadastros) ? cadastros : []).filter((c) => {
    if (!c || c.removido) return false;
    const profs = idsParaBusca(c, lista);
    if (filtro.profissao && !profs.includes(filtro.profissao)) return false;
    if (filtro.jeito && !jeitosDoCadastro(c).includes(filtro.jeito)) return false;
    if (filtro.uf && c.uf !== filtro.uf) return false;
    if (cidade && !(Array.isArray(c.cidades) && c.cidades.some((x) => normalizar(x) === cidade))) return false;
    if (filtro.online === true && !(c.online === true && Number.isSafeInteger(c.precoDaConsulta))) return false;
    const cobs = (Array.isArray(c.cobrancas) ? c.cobrancas : []).filter(Boolean);
    if (filtro.forma && !cobs.some((x) => x.forma === filtro.forma)) return false;
    if (Number.isFinite(filtro.precoMax)) {
      if (filtro.forma) {
        const menores = cobs.filter((x) => x.forma === filtro.forma && x.aCombinar !== true)
          .map((x) => (x.forma === 'percentual' ? x.percentual : (x.valorMin ?? x.valorMax)))
          .filter(Number.isFinite);
        if (!menores.some((v) => v <= filtro.precoMax)) return false;
      } else if (!(Number.isSafeInteger(c.precoDaConsulta) && c.precoDaConsulta <= filtro.precoMax)) {
        return false;
      }
    }
    if (doTexto) {
      const palavras = textoDoCadastro(c, lista);
      if (doTexto.ids.length && !doTexto.ids.some((id) => profs.includes(id))) return false;
      if (doTexto.ufs.length && !doTexto.ufs.includes(c.uf)) return false;
      if (!doTexto.resto.every((p) => palavras.has(p))) return false;
    }
    return true;
  });
  return achados.sort(ordemDaBusca);
}

/** Online primeiro, depois a avaliação (maior primeiro; sem avaliação no fim), depois o nome, depois o id. */
export function ordemDaBusca(a, b) {
  const online = Number(b.online === true) - Number(a.online === true);
  if (online) return online;
  const na = Number.isFinite(a.avaliacao) ? a.avaliacao : -1;
  const nb = Number.isFinite(b.avaliacao) ? b.avaliacao : -1;
  if (nb !== na) return nb - na;
  return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }) || String(a.id || '').localeCompare(String(b.id || ''));
}
