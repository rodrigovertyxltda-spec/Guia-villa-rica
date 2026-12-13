// Política de privacidade (o documento que as lojas de aplicativo pedem ao lado dos termos de uso). Só dados e regras
// puras: o texto, a versão e as seções com a empresa da instalação. Sem DOM, sem rede e sem relógio. A tela fica em
// js/telas/privacidade.js. (js/nucleo/privacidade.js é outra coisa: a máscara de CPF e o cuidado com o cofre.)
//
// O texto diz só o que o código faz. Cada frase tem o arquivo que a sustenta na tabela de docs/privacidade.md: mudou o
// comportamento do app, mude a frase e a tabela juntas. O que depende do servidor (nuvem, Comunidade, Prumo, crédito,
// pagamento) está escrito como "quando estiver ligado": hoje o arquivo publicado não liga o servidor.
//
// Texto (regra 8 dos textos de tela, a mesma dos termos): frases curtas, uma ideia por parágrafo, para quem tem pouco
// estudo. Sem citar artigo, norma, "prazo" ou "obrigatório"; o nome da lei aparece uma vez só, por extenso, na seção
// dos direitos. Sem nome de empresa, de pessoa, de banco ou de loja; sem telefone, e-mail, endereço ou CNPJ. O contato
// é só "pelo suporte do app". O nome do app vem de js/marca.js. O espaço de conversa é "a comunidade do app": o nome
// dele (js/nucleo/comunidade-nome.js) não é importado aqui, porque só a casca do app importa o espaço
// (testes/unidade/comunidade-separacao.test.js).
// RASCUNHO: um advogado deve revisar o texto antes do lançamento (docs/privacidade.md). Isso não aparece na tela.
//
// Versão: VERSAO_DA_POLITICA é a data da versão (AAAA-MM-DD), mostrada no alto da tela. A política não pede aceite:
// ela informa. Mudou o texto, troque a data.

import { NOME } from '../marca.js';

/** A versão da política: a data em que o texto mudou (AAAA-MM-DD). */
export const VERSAO_DA_POLITICA = '2026-12-13';

/** A rota da tela da política. */
export const ROTA_DA_POLITICA = 'privacidade';

/** Os textos curtos de fora da tela (o link do cartão da tela inicial, o dos termos e o das Configurações). */
export const TEXTOS_DA_POLITICA = Object.freeze({
  titulo: 'Política de privacidade',
  abertura: 'Aqui está o que o app faz com os seus dados. São frases curtas.',
  link: 'Como o app cuida dos seus dados',
  ler: 'Ler a política de privacidade',
  config: 'Onde ficam os seus dados, o que vai para a IA e o que você pode pedir.',
});

/** A frase do nome da lei: a única vez que ela aparece na tela (pedido do dono: uma vez, por extenso, sem artigo). */
export const FRASE_DA_LEI = 'A Lei Geral de Proteção de Dados garante estes direitos a você:';

/** O último parágrafo de "Mudanças" sem a empresa preenchida (o contato sem valor nenhum). */
const PARAGRAFO_DO_SUPORTE = 'Dúvidas sobre os seus dados: fale pelo suporte do app.';

/**
 * As seções, na ordem da tela. Cada parágrafo é uma ideia.
 * @type {ReadonlyArray<{id: string, titulo: string, paragrafos: ReadonlyArray<string>}>}
 */
export const SECOES_DA_POLITICA = Object.freeze([
  secao('resumo', 'Em poucas palavras', [
    `Esta política explica quais dados o ${NOME} usa, onde eles ficam e o que você pode pedir.`,
    'Hoje o app funciona sem servidor. O que você faz fica neste aparelho, fora o que você manda para a IA.',
    'O app não usa propaganda nem rastreador de outras empresas.',
    'O app só busca arquivos do próprio endereço dele. Até as letras da tela vêm de lá.',
  ]),
  secao('aparelho', 'O que fica no seu celular', [
    'As obras, as compras, as fotos, as notas, os documentos e a equipe ficam guardados dentro do app, neste aparelho.',
    'Ficam também o seu nome, as suas escolhas no app e o aceite dos termos.',
    'CPF, chave Pix, presenças e pagamentos da equipe ficam só neste aparelho. Eles nunca vão para a nuvem.',
    'Quem pega o seu celular destravado pode abrir o app. Use a trava de tela do celular.',
    'No link com IA, às vezes o navegador não deixa guardar. Aí aparece "Modo de visualização" e nada fica guardado.',
  ]),
  secao('backup', 'Backup e apagar', [
    'Em Configurações, "Exportar backup" faz um arquivo com os dados e as fotos.',
    'O arquivo fica com você. O app não manda o backup para lugar nenhum.',
    'O backup leva também CPF e chave Pix da equipe. Guarde o arquivo em lugar seguro.',
    'Em Configurações, "Apagar os dados" apaga o que o app guardou neste aparelho.',
    'Ficam só o tema, a data do último backup e algumas marcas de segurança do aparelho.',
    'Sem backup, o que foi apagado não volta.',
  ]),
  secao('ia', 'A IA', [
    'No link com IA, o app pode usar IA para entender o que você escreve, fala ou fotografa.',
    'A IA só trabalha quando você manda algo. Ela nunca roda sozinha.',
    'O pedido vai pela sua própria conta no serviço onde o link com IA está aberto.',
    'Antes de o texto ir para a IA, o app tira CPF, CNPJ, telefone, e-mail e chave Pix. Tira também senha, valores em dinheiro e os nomes da equipe.',
    'Nas dúvidas do assistente, o app tira também endereço e nomes de pessoas.',
    'A foto vai sem o nome do arquivo e sem a localização. Tudo o que aparece na foto vai junto.',
    'No link sem IA, a IA fica desligada. O app usa só as próprias regras.',
  ]),
  secao('microfone', 'Microfone', [
    'O microfone só liga quando você toca em "Falar".',
    'Na primeira vez, o celular pergunta se o app pode usar o microfone.',
    'O app não grava som. Só o texto falado entra no campo.',
    'No link com IA, quem transforma a fala em texto é a IA. No outro link, é o navegador do celular.',
    'O navegador pode usar a internet para transformar a fala em texto.',
  ]),
  secao('camera', 'Câmera e fotos', [
    'A câmera só abre quando você toca para tirar uma foto.',
    'As fotos ficam guardadas dentro do app, neste aparelho.',
    'Na consulta online, o botão "Vídeo" pede a câmera e o microfone.',
    'Nesta versão, o vídeo mostra só a sua imagem. Nada é gravado nem enviado.',
  ]),
  secao('localizacao', 'Localização', [
    'O app usa a localização só no Ponto: para marcar o local da obra e quando você toca "Cheguei" ou "Saí".',
    'Antes, ele pergunta. Você pode bater o ponto sem localização.',
    'O app não acompanha você. Onde você estava não fica guardado.',
    'Fica só se você estava na obra, a distância de 10 em 10 metros e a hora.',
    'O local da obra fica guardado na própria obra.',
  ]),
  secao('servidor', 'Quando o servidor do app estiver ligado', [
    'Hoje o servidor do app está desligado. Esta parte vale quando ele for ligado.',
    'Para guardar na nuvem, você entra com o número do celular e um código. O app não usa senha.',
    'O código chega por mensagem. Para isso, o seu número vai para a empresa que manda a mensagem.',
    'Na nuvem vão as obras e as fotos delas. Quem está na obra vê só o que o papel dele deixa.',
    'Equipe, presenças, vales, pagamentos, CPF, chave Pix e senha não vão para a nuvem. O cofre vai trancado, e o servidor não abre.',
    'O perfil na nuvem tem só nome, estado, cidade, objetivo, papel na obra e ofício.',
    'Com a nuvem, a IA passa pelo servidor e o app pergunta antes. A foto vai sem a localização e não fica guardada.',
  ]),
  secao('cpf', 'CPF e segurança da conta', [
    'Com o servidor, o CPF só é pedido para dar os Tijolos do app grátis uma vez por pessoa.',
    'O servidor guarda só um código feito a partir do CPF. O número do CPF não fica guardado.',
    'Se a conta for apagada, fica só esse código, sem nada que leve a você. Assim os grátis não saem de novo.',
    'O servidor usa o endereço de internet do aparelho para barrar abuso.',
    'Quando esse recurso estiver ligado, quem parou de usar pode receber uma oferta de Tijolos do app, no app ou por mensagem.',
  ]),
  secao('comunidade', 'Comunidade, rede de profissionais e Loja', [
    'Hoje a comunidade do app, a rede de profissionais e a Loja são demonstração. Nada sai do aparelho.',
    'Quando a comunidade estiver ligada, o seu perfil mostra apelido, foto, ofícios, o que você faz e a cidade.',
    'O que você publica, comenta e manda nas conversas vai para o servidor.',
    'O seu telefone, a sua idade e a sua conta nunca aparecem para os outros.',
    'Antes de publicar, a IA olha a foto e avisa se aparece placa, documento, endereço ou rosto de criança. Quem decide é você.',
    'Quem você denuncia nunca sabe quem denunciou.',
    'Em "Meus dados", dentro da comunidade, você baixa ou apaga o que é seu.',
  ]),
  secao('credito', 'Prumo, crédito e pagamento', [
    'Hoje o Prumo e o crédito são demonstração. Os números são de exemplo e nada sai do aparelho.',
    'Quando estiverem ligados, o servidor calcula o Prumo uma vez por semana, pelo uso do app.',
    'Um parceiro de crédito só recebe dados com a sua autorização: o Prumo, um resumo do uso e o valor pedido.',
    'O parceiro nunca recebe nome, telefone, CPF, a obra, o lugar, as fotos ou a equipe.',
    'Você pode retirar a autorização, pedir a revisão do Prumo ou pedir para o Prumo parar.',
    'O pagamento ainda não está ligado. Quando estiver, o número do cartão fica só com a empresa de pagamento.',
  ]),
  secao('tempo', 'Por quanto tempo', [
    'No aparelho, os dados ficam até você apagar.',
    'Na nuvem, os dados ficam enquanto a conta existir.',
    'Quando você apaga a conta da nuvem, as cópias de segurança do servidor somem em até 35 dias.',
    'Ficam, sem a sua conta, as cobranças e o código do CPF.',
    'O Prumo e a comunidade também apagam sozinhos o que ficou velho.',
  ]),
  secao('direitos', 'Os seus direitos', [
    FRASE_DA_LEI,
    'Saber quais dados o app tem. A tela "Meu perfil" mostra o que o app sabe de você.',
    'Corrigir. Mude o dado na própria tela, quando quiser.',
    'Apagar. Use "Apagar os dados" e, com a nuvem, "Apagar minha conta da nuvem".',
    'Levar os dados com você. Use "Exportar backup" e, com a nuvem, "Baixar meus dados".',
    'Voltar atrás. Retire a autorização que deu ou desligue microfone, câmera e localização nas configurações do celular.',
    'Para outro pedido, fale pelo suporte do app.',
  ]),
  secao('criancas', 'Crianças e adolescentes', [
    'O app é feito para quem cuida de obra. Ele não pede a sua idade.',
    'A comunidade do app é só para quem tem 18 anos ou mais. A idade é conferida antes de entrar.',
  ]),
  secao('mudancas', 'Mudanças nesta política', [
    'Esta política pode mudar.',
    'A data da versão fica no alto desta tela.',
    PARAGRAFO_DO_SUPORTE,
  ]),
]);

function secao(id, titulo, paragrafos) {
  return Object.freeze({ id, titulo, paragrafos: Object.freeze([...paragrafos]) });
}

// ───────────────────────── quem cuida dos dados (dados/instalacao.json, empresa) ─────────────────────────
// A mesma `empresa` dos termos de uso, conferida por js/instalacao.js (lerEmpresa): { razaoSocial, cnpj, suporte }.
// Vazia (o arquivo publicado, até o lançamento): SECOES_DA_POLITICA como está, com a linha neutra "fale pelo suporte do
// app". Preenchida: entra a seção "Quem cuida dos seus dados" e o contato aponta para o suporte.

const SUPORTE_E_ENDERECO = /^https:\/\/[^\s<>"']+$/i;

function camposDaEmpresa(empresa) {
  const e = empresa && typeof empresa === 'object' ? empresa : {};
  const t = (v) => (typeof v === 'string' ? v.trim() : '');
  return { razaoSocial: t(e.razaoSocial), cnpj: t(e.cnpj), suporte: t(e.suporte) };
}

/**
 * As seções da tela, com a empresa da instalação. Sem empresa (ou com os três campos vazios): SECOES_DA_POLITICA como
 * está. Cada seção pode trazer `link: { rotulo, href }` (o suporte em endereço https://), que a tela mostra embaixo.
 * @param {{razaoSocial?: string, cnpj?: string, suporte?: string}|null} [empresa]
 */
export function secoesDaPolitica(empresa) {
  const { razaoSocial, cnpj, suporte } = camposDaEmpresa(empresa);
  if (!razaoSocial && !cnpj && !suporte) return SECOES_DA_POLITICA;
  const link = SUPORTE_E_ENDERECO.test(suporte) ? Object.freeze({ rotulo: suporte, href: suporte }) : null;
  const falarComOSuporte = link
    ? 'Dúvidas sobre os seus dados: fale pelo suporte do app, no endereço abaixo.'
    : `Dúvidas sobre os seus dados: fale pelo suporte do app: ${suporte}.`;
  const secoes = SECOES_DA_POLITICA.map((s) => {
    if (s.id !== 'mudancas' || !suporte) return s;
    const paragrafos = s.paragrafos.map((p) => (p === PARAGRAFO_DO_SUPORTE ? falarComOSuporte : p));
    return Object.freeze({ ...s, paragrafos: Object.freeze(paragrafos), ...(link ? { link } : {}) });
  });
  const quem = [
    razaoSocial ? `Quem cuida dos seus dados é ${razaoSocial}.` : 'Quem cuida dos seus dados é a empresa que oferece o app.',
    cnpj ? `CNPJ: ${cnpj}.` : '',
    suporte ? (link ? 'Suporte do app: no endereço abaixo.' : `Suporte do app: ${suporte}.`) : '',
  ].filter(Boolean);
  secoes.push(Object.freeze({ id: 'empresa', titulo: 'Quem cuida dos seus dados', paragrafos: Object.freeze(quem), ...(link ? { link } : {}) }));
  return Object.freeze(secoes);
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A data da versão para a tela: '13/12/2026'. Versão fora do formato: ''. */
export function dataDaPolitica(versao = VERSAO_DA_POLITICA) {
  const m = DIA.exec(String(versao ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/**
 * O texto inteiro, em linhas (para conferir nos testes, para copiar e para publicar no endereço público): título,
 * versão, seções e parágrafos.
 * @param {{razaoSocial?: string, cnpj?: string, suporte?: string}|null} [empresa] a de dados/instalacao.json
 */
export function textoDaPolitica(empresa) {
  const linhas = [TEXTOS_DA_POLITICA.titulo, `Versão de ${dataDaPolitica()}`, TEXTOS_DA_POLITICA.abertura];
  for (const s of secoesDaPolitica(empresa)) linhas.push('', s.titulo, ...s.paragrafos, ...(s.link ? [s.link.href] : []));
  return linhas.join('\n');
}
