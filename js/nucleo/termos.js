// Termos de uso (pedido do dono, 13/12/2026: "Temos que criar o termo de uso onde falamos pro usuário sobre os números
// e projeções"). Só dados e regras puras: o texto, a versão e a conta de "aceitou esta versão?". Sem DOM, sem rede e
// sem relógio (quem chama passa o instante). A tela, o cartão da tela inicial e o link pequeno ficam em
// js/telas/termos.js.
//
// Texto (regra 8 dos textos de tela): frases curtas, uma ideia por parágrafo, para quem tem pouco estudo. Sem citar
// lei, norma, número de norma, "prazo" ou "obrigatório"; sem nome de empresa, de pessoa, de banco ou de loja; sem
// telefone, e-mail, endereço ou CNPJ. O contato é só "pelo suporte do app". O nome do app vem de js/marca.js.
// Um advogado deve revisar o texto antes do lançamento (docs/termos.md).
//
// Versão: VERSAO_DOS_TERMOS é a data da versão (AAAA-MM-DD). Mudou o texto de um jeito que a pessoa precisa ler de
// novo, troque a data: o cartão "Antes de usar" volta na tela inicial de quem aceitou a versão de antes.

import { NOME } from '../marca.js';

/** A versão dos termos: a data em que o texto mudou (AAAA-MM-DD). Trocar a data pede o aceite de novo. */
export const VERSAO_DOS_TERMOS = '2026-12-13';

/** A rota da tela dos termos. */
export const ROTA_DOS_TERMOS = 'termos';

/** Os textos curtos de fora da tela (o cartão da tela inicial, o link e a linha do aceite). */
export const TEXTOS_DOS_TERMOS = Object.freeze({
  titulo: 'Termos de uso',
  cartao: 'Antes de usar: os números do app são estimativas para estudo.',
  ler: 'Ler os termos',
  aceitar: 'Entendi e aceito',
  aceitou: 'Pronto. Você aceitou os termos.',
  link: 'Estimativa para estudo · ver termos',
  abertura: 'Leia com calma. São frases curtas.',
});

/** O último parágrafo do item 11 sem a empresa preenchida (o contato sem valor nenhum). */
const PARAGRAFO_DO_SUPORTE = 'Dúvidas sobre estes termos: fale pelo suporte do app.';

/**
 * As seções, na ordem da tela. Cada parágrafo é uma ideia.
 * @type {ReadonlyArray<{id: string, titulo: string, paragrafos: ReadonlyArray<string>}>}
 */
export const SECOES_DOS_TERMOS = Object.freeze([
  secao('o-que-e', 'O que o app é', [
    `O ${NOME} é uma ferramenta para estudar, organizar e acompanhar a sua obra.`,
    'Ele ajuda nas contas e na organização.',
    'Ele não substitui um profissional.',
  ]),
  secao('estimativas', 'Os números são estimativas', [
    'Os preços saem de uma conta do app e de preços de referência de cada estado.',
    'Por isso o app mostra uma faixa: um valor mais baixo e um valor mais alto.',
    'O custo de verdade muda com a cidade, a data, a loja e a mão de obra.',
    'Muda também com o material que você escolhe e com as quantidades.',
    'A estimativa não é um orçamento fechado.',
    'Antes de comprar ou de fechar negócio, peça sempre cotações de verdade.',
  ]),
  secao('cotacoes', 'Cotações que você anexa', [
    'O que você digita ou anexa é seu. São os seus dados.',
    'A leitura pela foto ou pela IA pode errar. Confira cada linha.',
    'O ajuste pelas suas cotações é uma aproximação. Ele não vira preço fechado.',
  ]),
  secao('cronograma', 'Cronograma e previsões', [
    'As datas do cronograma e a previsão ajustada são projeções.',
    'Elas saem do plano da obra e do ritmo que você registrou.',
    'Chuva, entrega de material, equipe e dinheiro podem mudar essas datas.',
  ]),
  secao('estrutura', 'Estrutura, plantas e 3D', [
    'O app pode sugerir a estrutura: sapatas, pilares, vigas, laje, perfis metálicos e o aço em kg.',
    'Essa sugestão, as plantas, o 3D e os desenhos são um estudo. É um anteprojeto, não é o projeto da obra.',
    'A obra precisa de um projeto feito e assinado por engenheiro ou arquiteto.',
    'Esse profissional confere tudo e pode mudar o que o app mostrou.',
    'Nunca construa só com o estudo do app.',
  ]),
  secao('ia', 'Leitura de projetos e IA', [
    'O app lê arquivos de projeto e pode usar IA para ajudar.',
    'A leitura e as respostas da IA podem ter erro. Confira antes de usar.',
  ]),
  secao('financiamento', 'Financiamento, crédito e Prumo', [
    'Essas telas fazem simulações. Os números podem ser de exemplo.',
    'Simulação não é oferta de crédito.',
    'Quem decide se aprova, a taxa e as condições é o banco ou o parceiro.',
    'Nessas telas o app não pede senha nem dados da sua conta no banco.',
  ]),
  secao('tijolos', 'Tijolos do app', [
    'Tijolos do app são créditos para usar funções do próprio app.',
    'Eles só valem dentro do app. Não pagam loja nem equipe e não passam de uma pessoa para outra.',
    'Alguns Tijolos do app vencem: os grátis e os do plano têm validade. Os comprados não vencem.',
    'Quanto cada ação gasta, os valores e as validades estão na tela Tijolos do app.',
  ]),
  secao('dados', 'Seus dados', [
    'Sem a nuvem, os seus dados ficam só neste aparelho.',
    'Se você entrar na nuvem com o seu número, as obras vão também para a nuvem.',
    'A cópia de segurança (backup) é com você. Faça em Configurações e guarde o arquivo em lugar seguro.',
    'Sem cópia e sem a nuvem, o que se perde no aparelho não volta.',
    'O app não usa propaganda nem rastreador de outras empresas.',
    'Antes de um texto ir para a IA, o app tira CPF, CNPJ, telefone, e-mail e chave Pix. Nada do seu perfil vai para a IA.',
    'O microfone não grava som.',
  ]),
  secao('responsabilidade', 'Responsabilidade', [
    'As decisões sobre a obra e sobre o dinheiro são suas.',
    'O app ajuda, mas não garante o custo final, as datas nem que a estrutura é segura.',
    'Quem responde pelo projeto e pela execução é o profissional da obra.',
  ]),
  secao('mudancas', 'Mudanças nestes termos', [
    'Estes termos podem mudar.',
    'O app mostra a data da versão no alto desta tela.',
    'Quando a versão mudar, o app pede o seu aceite de novo.',
    PARAGRAFO_DO_SUPORTE,
  ]),
]);

function secao(id, titulo, paragrafos) {
  return Object.freeze({ id, titulo, paragrafos: Object.freeze([...paragrafos]) });
}

// ───────────────────────── quem oferece o app (dados/instalacao.json, empresa) ─────────────────────────
// A empresa vem conferida por js/instalacao.js (lerEmpresa): { razaoSocial, cnpj, suporte }, textos que podem vir
// vazios. Vazia, as seções são as de sempre (SECOES_DOS_TERMOS). Preenchida, o "fale pelo suporte do app" aponta para o
// suporte e entra a seção "Quem oferece o app". Nada disso muda a versão: só VERSAO_DOS_TERMOS pede o aceite de novo.

const SUPORTE_E_ENDERECO = /^https:\/\/[^\s<>"']+$/i;

/** O suporte é um endereço https:// (vira link na tela) ou um texto? */
export function suporteEhEndereco(suporte) {
  return typeof suporte === 'string' && SUPORTE_E_ENDERECO.test(suporte.trim());
}

function camposDaEmpresa(empresa) {
  const e = empresa && typeof empresa === 'object' ? empresa : {};
  const t = (v) => (typeof v === 'string' ? v.trim() : '');
  return { razaoSocial: t(e.razaoSocial), cnpj: t(e.cnpj), suporte: t(e.suporte) };
}

/**
 * As seções da tela, com a empresa da instalação. Sem empresa (ou com os três campos vazios): SECOES_DOS_TERMOS como
 * está. Cada seção pode trazer `link: { rotulo, href }` (o suporte em endereço https://), que a tela mostra embaixo.
 * @param {{razaoSocial?: string, cnpj?: string, suporte?: string}|null} [empresa]
 */
export function secoesDosTermos(empresa) {
  const { razaoSocial, cnpj, suporte } = camposDaEmpresa(empresa);
  if (!razaoSocial && !cnpj && !suporte) return SECOES_DOS_TERMOS;
  const link = suporteEhEndereco(suporte) ? Object.freeze({ rotulo: suporte, href: suporte }) : null;
  const falarComOSuporte = link
    ? 'Dúvidas sobre estes termos: fale pelo suporte do app, no endereço abaixo.'
    : `Dúvidas sobre estes termos: fale pelo suporte do app: ${suporte}.`;
  const secoes = SECOES_DOS_TERMOS.map((s) => {
    if (s.id !== 'mudancas' || !suporte) return s;
    const paragrafos = s.paragrafos.map((p) => (p === PARAGRAFO_DO_SUPORTE ? falarComOSuporte : p));
    return Object.freeze({ ...s, paragrafos: Object.freeze(paragrafos), ...(link ? { link } : {}) });
  });
  const quem = [
    razaoSocial ? `O app é oferecido por ${razaoSocial}.` : '',
    cnpj ? `CNPJ: ${cnpj}.` : '',
    suporte ? (link ? 'Suporte do app: no endereço abaixo.' : `Suporte do app: ${suporte}.`) : '',
  ].filter(Boolean);
  secoes.push(Object.freeze({ id: 'empresa', titulo: 'Quem oferece o app', paragrafos: Object.freeze(quem), ...(link ? { link } : {}) }));
  return Object.freeze(secoes);
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A data da versão para a tela: '13/12/2026'. Versão fora do formato: ''. */
export function dataDaVersao(versao = VERSAO_DOS_TERMOS) {
  const m = DIA.exec(String(versao ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/**
 * O aceite guardado, conferido: `{ versao, em }` com a versão no formato AAAA-MM-DD e o instante em texto; qualquer
 * outra coisa vale null (nunca aceito).
 * @param {unknown} registro
 * @returns {{versao: string, em: string}|null}
 */
export function lerAceite(registro) {
  if (!registro || typeof registro !== 'object' || Array.isArray(registro)) return null;
  const { versao, em } = registro;
  if (typeof versao !== 'string' || !DIA.test(versao)) return null;
  if (typeof em !== 'string' || !em.trim()) return null;
  return { versao, em };
}

/**
 * Esta pessoa aceitou a versão de agora? Vale qualquer um dos registros (o da conta e o deste aparelho).
 * @param {...unknown} registros os aceites guardados (null, undefined ou lixo valem "não")
 * @returns {boolean}
 */
export function aceitouAVersao(...registros) {
  return registros.some((r) => {
    const a = lerAceite(r);
    return Boolean(a) && a.versao === VERSAO_DOS_TERMOS;
  });
}

/**
 * O registro do aceite de agora, para guardar: `{ versao, em }`.
 * @param {string} agora o instante (de js/tempo.js)
 * @returns {{versao: string, em: string}}
 */
export function novoAceite(agora) {
  const em = typeof agora === 'string' && agora.trim() ? agora : '';
  if (!em) throw new TypeError('novoAceite: falta o instante');
  return { versao: VERSAO_DOS_TERMOS, em };
}

/**
 * O texto inteiro, em linhas (para conferir nos testes e para copiar): título, versão, seções e parágrafos.
 * @param {{razaoSocial?: string, cnpj?: string, suporte?: string}|null} [empresa] a de dados/instalacao.json
 */
export function textoDosTermos(empresa) {
  const linhas = [TEXTOS_DOS_TERMOS.titulo, `Versão de ${dataDaVersao()}`, TEXTOS_DOS_TERMOS.abertura];
  for (const s of secoesDosTermos(empresa)) linhas.push('', s.titulo, ...s.paragrafos, ...(s.link ? [s.link.href] : []));
  return linhas.join('\n');
}
