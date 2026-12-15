// O que a pessoa quer com o texto da barra de baixo (decisão do dono, 06/12/2026): criar uma obra, pedir material,
// perguntar algo da obra ou abrir uma função do app ("quero ver a planilha", "pagar o pessoal": "puxar tudo no chat").
// Regras do app, sem IA: a tela lê o texto com o leitor de pedido (js/telas/compras/texto.js), com o leitor da frase
// da obra (estimador.interpretar) e com a busca das funções e dos números da obra (js/nucleo/comandos.js, lerComando e
// perguntaDeNumero, sobre o índice js/comandos.js) e passa as leituras aqui.
// Puro: roda também no Node (testes de unidade).

import { RESUMO_DOS_TIPOS, TIPOS_SEM_MODELO } from './estimador.js';
import { PROFISSOES_DA_BARRA } from '../comandos.js';

/** Texto sem acento, em minúsculas e com um espaço só entre as palavras. */
export function textoSimples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Começo de pergunta ("quanto cimento vai na laje", "onde fica o registro").
const COMECO_DE_PERGUNTA = /^(quanto|quantos|quantas|qual|quais|como|onde|quando|por que|porque|pra que|para que|o que|oque|cade|sera que)\b/;
// Verbos de pedido de material.
const VERBO_DE_PEDIDO = /\b(preciso|precisa|precisamos|precisando|manda|mande|mandar|mandem|traz|traga|tragam|trazer|pede|pedir|peca|pedido|compra|comprar|compre|falta|faltando|faltou|acabou|acabando|entrega|entregar)\b/;
// Palavras de obra nova ("quero construir", "vou fazer uma casa", "reforma da cozinha").
// "serralheria" é obra também (a peça vem depois: portão, grade, guarda-corpo...).
const VERBO_DE_OBRA = /\b(construir|construcao|construindo|levantar|erguer|reformar|reforma|ampliar|ampliacao|obra nova|nova obra|quero fazer|vou fazer|fazer uma|fazer um|serralheria)\b/;

// ── Pergunta de custo de uma obra (conferência do Painel da obra, I-4; a junção A1 de 07/12/2026 já usava) ──
// A palavra de custo da pergunta ("custa", "fica", "valor"...; a primeira depois de "quanto", "qual"...).
const PALAVRA_DE_CUSTO = /\b(custa|custaria|custam|custo|custos|fica|ficaria|sai|sairia|preco|valor|orcamento|gasto|gastaria|gastar|gasta)\b/;
// Pergunta de custo ("quanto custa uma casa de 8 x 10", "quanto fica um muro de 30 metros").
const PERGUNTA_DE_CUSTO = new RegExp(`^(quanto|quantos|qual|quais)\\b.*${PALAVRA_DE_CUSTO.source}`);
// Medida ou padrão da obra na frase (o que a calculadora usa).
const MEDIDA_OU_PADRAO = /\d|\b(simples|economico|economica|popular|medio|media|alto|alta|luxo)\b/;
// Medida da obra ("8 x 10", "80 m²", "30 metros") ou padrão de acabamento dito com a palavra "padrão": vale mesmo
// quando o leitor de pedido achou item da lista ("padrão" também é o kit de entrada de energia; "quartos", a janela).
const MEDIDA_DA_OBRA = /\d\s*(?:x|por)\s*\d|\d\s*(?:m2|m²|m|metros?)\b|\bpadrao\s+(?:de\s+acabamento\s+)?(?:economico|simples|popular|baixo|medio|normal|alto|luxo|fino)\b|\b(?:baixo|medio|alto)\s+padrao\b/;
// "3d" e "2d" ("ver o 3d da casa", "planta 3d"): o número colado ao "d" não é medida (reconferência do I-6).
const EM_3D = /\b[23]\s?d\b/g;

// ── Pergunta de custo da obra mesma, não de uma parte dela (reconferência do I-4, 07/12/2026) ──
// "quanto custa o piso de uma casa de 80 m²" pede o preço do piso: a calculadora daria a faixa da casa inteira.
// O que pode ficar entre a palavra de custo e o tipo da obra sem mudar a pergunta: ligação, "construir", "mais ou
// menos", "hoje", padrão e medida ("quanto custa pra construir uma casa", "qual o valor de uma casa"). Qualquer outra
// palavra ali (piso, cimento, mão de obra, reboco, telhado, tijolo, fiação...) é uma parte da obra.
const LIGACAO_ATE_O_TIPO = new Set([
  'o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das', 'no', 'na', 'nos', 'nas', 'num', 'numa',
  'em', 'pra', 'pro', 'pras', 'pros', 'para', 'por', 'pelo', 'pela', 'com', 'e', 'que', 'eu', 'me', 'mim', 'gente',
  'voce', 'vc', 'mais', 'ou', 'menos', 'aproximadamente', 'media', 'medio', 'hoje', 'dia', 'atualmente', 'total', 'tudo',
  'toda', 'todo', 'inteira', 'inteiro', 'completa', 'completo', 'minha', 'meu', 'essa', 'esse', 'esta', 'este', 'nova', 'novo',
  'fazer', 'faz', 'construir', 'construcao', 'levantar', 'erguer', 'reformar', 'reforma', 'ampliar', 'ampliacao', 'obra',
  'vai', 'vou', 'iria', 'ia', 'seria', 'sera', 'custar', 'gastar', 'ficar', 'sair', 'padrao', 'simples', 'economico',
  'economica', 'popular', 'alto', 'alta', 'luxo', 'baixo', 'normal', 'fino', 'acabamento', 'x', 'm', 'm2', 'm²', 'metros',
  'quadrados', 'custa', 'custaria', 'custo', 'fica', 'ficaria', 'sai', 'sairia', 'preco', 'valor', 'orcamento', 'gasto',
  'gastaria', 'gasta', 'so', 'somente', 'apenas', 'mesmo',
  // serviço avulso de eletricista e de encanador (12/12/2026): "quanto custa trocar o chuveiro", "instalar 2 tomadas"
  'instalar', 'instalacao', 'trocar', 'troca', 'consertar', 'conserto', 'arrumar', 'colocar', 'ligar', 'servico',
]);
// Uma parte dita depois do tipo: "casa de 80 m² só a mão de obra", "muro de 30 metros só o reboco", "de mão de obra",
// "sem o material".
const SO_UMA_PARTE = /\b(?:so|somente|apenas)\s+(?:(?:o|a|os|as|um|uma|de|do|da|dos|das|com|no|na|pra|para|pelo|pela)\s+)*([a-z]+)/;
const SEM_A_PARTE = /\b(?:de|em|sem|so|somente|apenas)\s+(?:a\s+|o\s+)?mao de obra\b|\b(?:em|sem|so|somente|apenas)\s+(?:o\s+|os\s+)?materia(?:l|is)\b/;

/** As palavras do tipo que o leitor da frase achou (as mesmas de `interpretar`, sem acento). */
function palavrasDoTipo(tipo) {
  const resumo = RESUMO_DOS_TIPOS.find((r) => r.tipo === tipo);
  const palavras = resumo ? [...resumo.palavras] : [];
  for (const outro of TIPOS_SEM_MODELO) {
    for (const junto of outro.comPalavra || []) if (junto.tipo === tipo) palavras.push(...outro.palavras, ...junto.palavras);
  }
  // Serviço avulso (12/12/2026): o nome do ofício também marca o tipo ("quanto custa um encanador para trocar a torneira").
  const oficio = /^(eletricista|encanador)-/.exec(tipo);
  if (oficio) palavras.push(oficio[1]);
  return palavras.map((p) => textoSimples(p)).filter(Boolean);
}

/** Onde começa a primeira palavra do tipo no texto, a partir de `desde` (-1: não está). */
function inicioDoTipo(t, palavras, desde = 0) {
  let melhor = -1;
  for (const palavra of palavras) {
    const achar = new RegExp(`(?:^|[^a-z0-9])(${palavra.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=$|[^a-z0-9])`, 'g');
    achar.lastIndex = desde;
    const m = achar.exec(t);
    if (!m) continue;
    const inicio = m.index + m[0].length - m[1].length;
    if (melhor < 0 || inicio < melhor) melhor = inicio;
  }
  return melhor;
}

/**
 * A pergunta de custo é da obra mesma ("quanto custa pra construir uma casa de 80 m²") e não de uma parte dela
 * ("quanto custa o piso de uma casa de 80 m²", "quanto gasta de cimento numa casa", "casa de 80 m² só a mão de
 * obra"). Sem achar a palavra do tipo no texto, vale a leitura da frase (é da obra).
 */
function perguntaDaObraMesma(t, tipo) {
  if (SEM_A_PARTE.test(t)) return false;
  const palavras = palavrasDoTipo(tipo);
  const custo = PALAVRA_DE_CUSTO.exec(t);
  const depoisDoCusto = custo ? custo.index + custo[0].length : 0;
  let comecoDoTrecho = depoisDoCusto;
  let fimDoTrecho = inicioDoTipo(t, palavras, depoisDoCusto);
  if (fimDoTrecho < 0) {
    // "quanto a casa de 80 m² custa": o tipo vem antes da palavra de custo; o trecho é o que vem antes do tipo.
    fimDoTrecho = inicioDoTipo(t, palavras, 0);
    comecoDoTrecho = (COMECO_DE_PERGUNTA.exec(t) || [''])[0].length;
  }
  if (fimDoTrecho >= 0) {
    const trecho = t.slice(comecoDoTrecho, Math.max(comecoDoTrecho, fimDoTrecho)).split(/[^a-z0-9²]+/).filter(Boolean);
    if (trecho.some((p) => !LIGACAO_ATE_O_TIPO.has(p) && !/^\d+$/.test(p))) return false;
  }
  // "só o reboco", "só a mão de obra": depois do "só" vem uma parte, não o tipo.
  const so = SO_UMA_PARTE.exec(t);
  if (so && !palavras.some((p) => p.split(' ')[0] === so[1])) return false;
  return true;
}

/**
 * A partir de quanto a função pedida ganha da leitura do pedido (conferência do Painel da obra, 06/12/2026): o
 * sinônimo explica todas as palavras do texto ("ver em 3d", "registrar uma compra") e a nota chega a esta.
 */
export const NOTA_QUE_GANHA_DO_PEDIDO = 80;
/**
 * Quando o leitor de pedido achou um item da lista da obra ("registrar" virou "Registro"), a função só ganha com o
 * sinônimo de duas palavras ou mais (nota de 90 para cima): "tijolo", "guia" e "folha" sozinhos continuam pedido.
 */
export const NOTA_QUE_GANHA_DA_LISTA = 90;

// Medida de obra dita com o tipo ("casa de 80 m²", "2 quartos", "padrão médio", "galpão de 10 x 20"): a frase descreve
// a obra, mesmo que palavras dela casem com itens da lista da obra atual ("80 m²" de terra, "2" janelas).
// Quartos, banheiros, andares e padrão são sempre da obra. Área, par "A x B" e, no muro e na cerca, metros e fios só
// contam quando estão junto da palavra do tipo ("garagem de 30 m²", "30 metros de muro"): em "30 m² de piso para a
// garagem" a medida é do material (reconferência do Marco 4).
const NUMERO_CURTO = '(?:\\d+|um|uma|dois|duas|tres|quatro|cinco|seis)';
const CONTAGEM_DA_OBRA = new RegExp([
  `\\b${NUMERO_CURTO}\\s+(?:quartos?|dormitorios?|suites?|banheiros?|lavabos?|pavimentos?|andares)\\b`,
  '\\bpadrao\\s+(?:economico|simples|popular|medio|normal|alto|luxo)\\b',
].join('|'));
const AREA_OU_PAR = '\\d+(?:[.,]\\d+)?\\s*(?:m2|m²|metros? quadrados?)(?![\\w²³])|\\d+(?:[.,]\\d+)?\\s*(?:m\\s*)?(?:x|por)\\s*\\d+';
// Muro e cerca: o comprimento ("50 metros") e os fios ("4 fios") também são medida da obra. "2 m³" não é metro.
const TIPOS_DE_COMPRIMENTO = new Set(['muro', 'cerca']);
const COMPRIMENTO = '\\d+(?:[.,]\\d+)?\\s*(?:m|metros?)(?![\\w²³])|\\b\\d+\\s*fios?\\b';
// Entre a palavra do tipo e a medida: até 25 letras, sem trocar de pedaço da frase (vírgula, ponto).
const PERTO = '[^,.;!?]{0,25}?';

// Palavras de medida que vêm depois de "de" e não são material ("2 de altura", "10 m de frente").
const DIMENSOES = new Set(['altura', 'largura', 'comprimento', 'frente', 'fundo', 'fundos', 'profundidade', 'extensao', 'area', 'terreno',
  'lote', 'quintal', 'construcao', 'pe', 'diametro']);
// "10 sacos de cimento", "2 m³ de areia", "30 m² de piso": número (com a unidade, se houver) e "de <material>".
const MEDIDA_DO_MATERIAL = new RegExp(`(?:^|[\\s,;])${NUMERO_CURTO.replace('\\d+', '\\d+(?:[.,]\\d+)?')}\\s*(?:([a-z0-9²³]+)\\.?\\s+)?de\\s+([a-z]+)`, 'g');

const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Palavras de todos os tipos com modelo ("casa terrea", "garagem", "muro"...) e as primeiras palavras delas.
const PALAVRAS_DOS_TIPOS = new Map(RESUMO_DOS_TIPOS.map((r) => [r.tipo, (r.palavras || []).map(textoSimples).filter(Boolean)]));
const PRIMEIRAS_PALAVRAS = new Set([...PALAVRAS_DOS_TIPOS.values()].flat().map((p) => p.split(' ')[0]));

/** Há "N de <material>" no texto, sem ser tipo de obra nem medida ("2 de altura")? */
function temMedidaDoMaterial(t) {
  const doTipo = (palavra) => Boolean(palavra) && (PRIMEIRAS_PALAVRAS.has(palavra) || PRIMEIRAS_PALAVRAS.has(palavra.replace(/s$/, '')));
  for (const m of t.matchAll(MEDIDA_DO_MATERIAL)) {
    const [, unidade, palavra] = m;
    // "um muro de tijolo" e "30 metros de muro" descrevem a obra; "2 de altura" é medida
    if (!doTipo(unidade) && !doTipo(palavra) && !DIMENSOES.has(palavra)) return true;
  }
  return false;
}

/** A palavra do tipo só aparece como destino do material ("para a cerca", "pro muro")? */
function tipoSoComoDestino(t, tipo) {
  const palavras = PALAVRAS_DOS_TIPOS.get(tipo) || [];
  if (!palavras.length) return false;
  const doTipo = `\\b(?:${palavras.map(escapar).join('|')})s?\\b`;
  const todas = t.match(new RegExp(doTipo, 'g')) || [];
  const comoDestino = t.match(new RegExp(`\\b(?:para|pra|pro|pros|pras)\\s+(?:(?:o|a|os|as)\\s+)?${doTipo}`, 'g')) || [];
  return todas.length > 0 && comoDestino.length === todas.length;
}

/** O texto traz medida da obra do tipo lido? */
function temMedidaDaObra(t, tipo) {
  if (CONTAGEM_DA_OBRA.test(t)) return true;
  const palavras = PALAVRAS_DOS_TIPOS.get(tipo) || [];
  if (!palavras.length) return false;
  const doTipo = `\\b(?:${palavras.map(escapar).join('|')})s?\\b`;
  const medida = TIPOS_DE_COMPRIMENTO.has(tipo) ? `(?:${AREA_OU_PAR}|${COMPRIMENTO})` : `(?:${AREA_OU_PAR})`;
  // "garagem de 30 m²", "cerca de 50 metros com 4 fios"; ou "30 metros de muro", "80 m² de casa"
  return new RegExp(`${doTipo}${PERTO}${medida}|${medida}\\s+d[eoa]s?\\s+${doTipo}`).test(t);
}

// Pedido de profissional (Marco 6): o jeito de pedir, o artigo ou o número de pessoas (sem unidade) e a profissão, logo
// em seguida ("preciso de um eletricista", "quero contratar 2 pedreiros", "falar com um arquiteto"). Com unidade no meio
// ("2 dias de pedreiro", "3 diárias de servente"), é a mão de obra da lista da obra: continua pedido.
// "quero um engenheiro", "chamar um arquiteto" (reconferência da etapa B, achado 21: viravam "1 un de Engenheiro").
const JEITO_DE_PEDIR_PROFISSIONAL = '(?:(?:preciso|precisamos|precisando|precisa|precisava|necessito)\\s+d[eoa]s?|procuro|procurando|'
  + 'procurar|busco|buscando|buscar|achar|falar\\s+com|conversar\\s+com|contratar|contrato|contratando|indicacao\\s+d[eoa]s?|indica|'
  + 'indique|conhece|conhecem|quero|queria|quer|queremos|chamar|chama|chamo|arrumar|arranjar)';
const ANTES_DA_PROFISSAO = '(?:\\s+(?:um|uma|uns|umas|o|a|os|as|mais|outro|outra|outros|outras|bom|boa|bons|boas|\\d+|dois|duas|tres|'
  + 'quatro|cinco|seis|sete|oito|nove|dez)){0,3}';
// Cada profissão da barra com o plural na primeira palavra ("pedreiros", "pintores", "mestres de obras").
const PROFISSOES_EM_ORDEM = [...PROFISSOES_DA_BARRA].sort((a, b) => b.length - a.length);
const PROFISSAO_PEDIDA = new RegExp(`\\b${JEITO_DE_PEDIR_PROFISSIONAL}${ANTES_DA_PROFISSAO}\\s+(${PROFISSOES_EM_ORDEM
  .map((p) => p.split(' ').map((palavra, i) => (i === 0 ? `${escapar(palavra)}(?:e?s)?` : escapar(palavra))).join('\\s+')).join('|')})\\b`, 'g');
const PRIMEIRAS_DAS_PROFISSOES = new Set(PROFISSOES_DA_BARRA.map((p) => p.split(' ')[0]));
const palavrasDe = (texto) => textoSimples(texto).split(/[^a-z0-9]+/).filter(Boolean);

/** As primeiras palavras, no singular, das profissões pedidas no texto ("preciso de 2 pedreiros" → ['pedreiro']). */
function profissoesPedidas(t) {
  const saida = [];
  for (const m of t.matchAll(PROFISSAO_PEDIDA)) {
    const primeira = m[1].split(' ')[0];
    const singular = [primeira, primeira.replace(/es$/, ''), primeira.replace(/s$/, '')].find((p) => PRIMEIRAS_DAS_PROFISSOES.has(p));
    if (singular) saida.push(singular);
  }
  return saida;
}

/**
 * A linha que o leitor de pedido tirou é uma profissão, e não material? ("quero um engenheiro" → "1 un de Engenheiro",
 * fora do catálogo). Profissão não é material (reconferência da etapa B, achado 21): a linha que não é item da lista
 * da obra nem material do catálogo e começa pelo nome de uma profissão da barra (no singular ou no plural).
 * @param {{item?: string|null, material?: string|null, descricao?: string}} linha
 * @returns {boolean}
 */
export function linhaQueEProfissao(linha) {
  if (!linha || typeof linha !== 'object') return false;
  if ((typeof linha.item === 'string' && linha.item) || (typeof linha.material === 'string' && linha.material)) return false;
  const primeira = palavrasDe(linha.descricao)[0];
  if (!primeira) return false;
  return [primeira, primeira.replace(/es$/, ''), primeira.replace(/s$/, '')].some((p) => PRIMEIRAS_DAS_PROFISSOES.has(p));
}

/**
 * A linha que o leitor de pedido tirou é a profissão pedida, e não material? A mão de obra da lista da obra tem o nome
 * da profissão ("Pedreiro", "Serralheiro montador"); a linha com a palavra da profissão pedida também é ela ("preciso de
 * um pintor" e a lista só com "Rolo de pintor"): o texto pediu a pessoa.
 */
function linhaDaProfissao(linha, pedidas) {
  const palavras = palavrasDe(linha.descricao);
  if (!palavras.length) return false;
  if (pedidas.some((p) => palavras.includes(p))) return true;
  return !(typeof linha.material === 'string' && linha.material) && PRIMEIRAS_DAS_PROFISSOES.has(palavras[0]);
}

// Compra já feita ("comprei 10 sacos de cimento por 380 reais"): vai para "Comprei", não vira pedido.
const COMPRA_FEITA = /^(?:eu |ja |hoje |ontem )?(?:comprei|compramos)\b/;
const PAGOU = /\b(?:comprei|compramos|paguei|pagamos)\b/;

// A função "Quanto custa a sua obra" do índice (js/comandos.js): a frase de obra vai direto para a calculadora.
const FUNCAO_DA_CALCULADORA = 'calculadora';
// Funções cujo sinônimo já é o próprio tipo da obra ("casa americana", "casa colonial" de Estilos de casa): abrem só
// quando o sinônimo explica a frase inteira (cobertura 1), não pela regra da "planta da casa" (junção A2, 07/12/2026).
const FUNCOES_DO_PROPRIO_TIPO = new Set(['estilos']);

// ── Achados da conferência da junção A2 (07/12/2026) ──
// "vídeo" na frase ("chamar um engenheiro por vídeo", "fazer um vídeo da obra"): vídeo está fora do MVP (chave
// `planta3d`, que também guarda os vídeos). A barra responde que a função não faz parte desta versão, em vez de ler
// "vídeo" como "vidro" ou como obra nova.
const VIDEO = /\bvideos?\b/;

/**
 * O texto fala de vídeo? (sem acento: "vídeo", "video", "vídeos")
 * @param {string} texto
 * @returns {boolean}
 */
export function falaDeVideo(texto) {
  return VIDEO.test(textoSimples(texto));
}

// ── Achados da conferência da junção do MVP, etapa B ──
// A rede de profissionais e o crédito estão fora desta versão (chave `rede` desligada; crédito só com autorização e
// desligado). "quero contratar um arquiteto", "pedir orçamento a um profissional" e "quero um empréstimo" viravam
// "Pedido de material 1 un de Arquiteto/Profissional/Empréstimo". A barra responde que isso não faz parte desta versão.
const CONTRATAR = /\b(?:contratar|contrato|contratando|contratacao)\b/;
const PROFISSIONAL = /\bprofissiona(?:l|is)\b/;
const ORCAMENTO_DE_PROFISSIONAL = /\b(?:orcamentos?|cotacao|cotacoes|proposta)\s+(?:a|ao|aos|de|do|dos|com|para|pra|pro)\s+(?:(?:um|uma|uns|umas|o|a|os|as|algum|alguns)\s+)?(?:profissiona(?:l|is)|empreiteir[oa]s?|construtora|construtor(?:es)?)\b/;
// Empréstimo, financiamento e crédito para a obra ("quero um empréstimo", "financiar a reforma", "preciso de crédito").
// "cartão de crédito" (jeito de pagar) e "comprar crédito" (Tijolos do app) não contam.
const EMPRESTIMO = /\b(?:emprestimos?|financiamentos?|financiar|financiada|financiado|financeira)\b/;
const CREDITO_PARA_A_OBRA = /\b(?:(?:pedir|pegar|tomar|conseguir|quero|queria|preciso\s+de|precisava\s+de|linha\s+de|liberar|libera)\s+(?:um\s+|o\s+|mais\s+)?credito|credito\s+(?:para|pra|pro|na|no)\s+(?:a\s+|o\s+|minha\s+|meu\s+)?(?:obra|reforma|construcao|construir|casa|material))\b/;
// "simular crédito", "quanto de crédito eu consigo?", "crédito imobiliário" (reconferência da etapa B, achado 21: iam
// para os Tijolos do app). "quanto crédito eu tenho" e "meu crédito de Tijolos" (o saldo do app) não contam.
const CREDITO_DE_BANCO = /\b(?:simul(?:ar|o|a|acao|acoes|ando)\s+(?:(?:de|um|uma|o|a|meu|minha)\s+)?(?:credito|emprestimo|financiamento|parcela)s?|credito\s+(?:(?:que\s+)?(?:eu\s+)?(?:consigo|conseguiria|consegue|conseguimos|posso\s+(?:pegar|tirar|ter|conseguir)|pego|libera|liberam|aprova|aprovam|aprovado|pre\s?aprovado)|imobiliario|habitacional|consignado|pessoal|bancario|do\s+banco|no\s+banco|na\s+caixa))\b/;

/**
 * A frase pede para achar ou contratar um profissional? ("quero contratar um arquiteto", "preciso de um eletricista",
 * "pedir orçamento a um profissional")
 * @param {string} texto
 * @returns {boolean}
 */
export function pedeProfissional(texto) {
  const t = textoSimples(texto);
  if (!t) return false;
  if (ORCAMENTO_DE_PROFISSIONAL.test(t)) return true;
  if (profissoesPedidas(t).length) return true;
  return CONTRATAR.test(t) && (PROFISSIONAL.test(t) || /\balguem\b/.test(t));
}

/**
 * A frase pede empréstimo, financiamento ou crédito para a obra? ("quero um empréstimo", "dá para financiar a reforma?")
 * @param {string} texto
 * @returns {boolean}
 */
export function pedeCredito(texto) {
  const t = textoSimples(texto);
  if (!t) return false;
  return EMPRESTIMO.test(t) || CREDITO_PARA_A_OBRA.test(t) || CREDITO_DE_BANCO.test(t);
}

// "mão de obra" dita na pergunta ("quanto cobrar de mão de obra num banheiro de 4 m²", "qual o valor da mão de obra
// pra uma casa de 80 m²"). A pergunta de custo pode usar "cobrar" ("quanto cobrar", "quanto cobro").
const MAO_DE_OBRA = /\b(?:(?:so|somente|apenas)\s+)?(?:(?:de|da|a|em|pela|na)\s+)?mao de obra\b/g;
const PERGUNTA_DE_COBRAR = /^(quanto|quantos|qual|quais)\b.*\b(cobrar|cobro|cobra|cobram|cobraria)\b/;

/**
 * A pergunta é do custo da MÃO DE OBRA de uma obra com o tipo e a medida ("quanto cobrar de mão de obra num banheiro
 * de 4 m²", "quanto custa a mão de obra de um muro de 30 metros"): a calculadora responde com a parte da mão de obra
 * (achado da conferência da junção A2: antes a pergunta ia para "Escolha a obra antes", sem número). Fora isso, a mesma
 * regra da pergunta de custo da obra mesma: "quanto custa o piso de uma casa de 80 m²" continua pergunta.
 * @param {string} texto
 * @param {string|null} tipoDaObra o tipo que o leitor da frase achou (interpretar)
 * @returns {boolean}
 */
export function perguntaDaMaoDeObra(texto, tipoDaObra) {
  const t = textoSimples(texto);
  if (!t || typeof tipoDaObra !== 'string' || !tipoDaObra) return false;
  if (!/\bmao de obra\b/.test(t)) return false;
  if (!PERGUNTA_DE_CUSTO.test(t) && !PERGUNTA_DE_COBRAR.test(t)) return false;
  // Sem a "mão de obra" (e com "cobrar" lido como palavra de custo), a frase tem que ser a pergunta da obra mesma.
  const semAParte = t.replace(MAO_DE_OBRA, ' ').replace(/\b(cobrar|cobro|cobra|cobram|cobraria)\b/g, 'custa').replace(/\s+/g, ' ').trim();
  if (!MEDIDA_DA_OBRA.test(semAParte.replace(EM_3D, ' '))) return false;
  return perguntaDaObraMesma(semAParte, tipoDaObra);
}

// Empréstimo, financiamento e crédito para a obra (achado 12 da junção C0): o app ainda não faz. A barra responde isso
// antes do leitor de pedido ("preciso de um empréstimo de 10 mil" não vira pedido de material). "Cartão de crédito" é
// forma de pagar ("paguei no cartão de crédito"), não pedido de dinheiro. Com a chave do crédito ligada, a função entra
// no índice (js/comandos.js) e a barra abre a função.
const PEDE_DINHEIRO = /\b(?:emprestimos?|financiamentos?|financiar|consorcios?)\b|\bdinheiro emprestado\b/;
const FALA_DE_CREDITO = /\bcreditos?\b/;
const CARTAO_DE_CREDITO = /\bcartao\s+(?:de\s+)?credito\b/g;
// Outras formas de pagar com "crédito" (reconferência 2 do achado 12): "no crédito", "a crédito" ("à crédito" fica
// "a credito" no texto simples), "no crediário", "crédito parcelado". "Quero 20 sacos de cimento no crédito" continua
// pedido de material. "Acesso a crédito" é pedir dinheiro, não forma de pagar.
const CREDITO_COMO_FORMA_DE_PAGAR = /\bno\s+credito\b|(?<!\bacesso\s)\ba\s+credito\b|\b(?:no\s+)?crediario\b|\bcredito\s+parcelado\b/g;
// Formas que são sempre crédito de banco ("linha de crédito", "crédito imobiliário", "crédito habitacional").
const CREDITO_DE_BANCO_SEMPRE = /\blinhas?\s+de\s+creditos?\b|\bcreditos?\s+(?:imobiliarios?|habitaciona(?:l|is))\b/;
// Os créditos do app (Tijolos): "comprar créditos", "meus créditos", "créditos do app", "quanto tenho de crédito",
// "quantos créditos gasta a planta da casa".
const CREDITO_DO_APP = new RegExp([
  '\\b(?:comprar|compro|compra|comprei|meus|minhas?|recarregar|recarga de|saldo de|pacote de|ganhar|ganhei|usar|uso|gastar|gasta|gastei|quantos)\\s+(?:os\\s+|uns\\s+|mais\\s+|\\d+\\s+)?creditos?\\b',
  '\\bmais\\s+creditos\\b',
  '\\bcreditos?\\s+(?:do|no|deste|desse)\\s+app\\b',
  '\\bcreditos?\\s+(?:gasta|gastam|custa|custam|cobra|cobram|sai|saem)\\b',
  '\\btenho\\s+(?:de\\s+)?creditos?\\b',
].join('|'));
// Palavra de obra junto de "crédito" ("crédito para construir", "quero crédito para a obra", "crédito para reformar").
const PALAVRA_DE_OBRA = /\b(?:construir|construcao|construcoes|construindo|reformar|reformas?|reformando|obras?|casas?|ampliar|ampliacao|terreno|laje)\b/;

/**
 * O que a barra responde quando o texto pede empréstimo, financiamento ou crédito para a obra com a chave do crédito
 * desligada. Uma frase só no app (junção do MVP, etapa C): a da etapa B ("não fazem parte desta versão"), com a
 * leitura mais cuidadosa da junção C0 (pedeOQueOAppNaoFaz).
 */
export const TEXTO_DO_QUE_O_APP_NAO_FAZ = 'Empréstimo e crédito não fazem parte desta versão do app. Para ver as parcelas de um financiamento, abra "Financiamento da obra", no grupo Dinheiro.';

/**
 * O texto pede empréstimo, financiamento ou crédito para a obra (o app ainda não faz)?
 * Compra ou pagamento já feito ("comprei 10 sacos de cimento no crédito", "paguei a parcela do financiamento") é
 * gasto para anotar, nunca pedido de dinheiro: a barra segue como sempre (Comprei, "O que você quer fazer?").
 * "Crédito" também quer dizer os Tijolos do app ("comprar créditos", "meus créditos", "créditos do app": o índice
 * abre Tijolos), e "cartão de crédito", "no crédito", "a crédito", "no crediário" e "crédito parcelado" são forma de
 * pagar ("quero 20 sacos de cimento no crédito" é pedido de material). Conta como crédito para a obra:
 * - "linha de crédito", "crédito imobiliário", "crédito habitacional";
 * - "crédito" com uma palavra de obra ("crédito para construir", "quero crédito para a obra", "crédito para
 *   reformar"), fora das formas dos Tijolos;
 * - "crédito" numa frase que viraria pedido de material ("preciso de crédito para comprar o cimento");
 * - as formas de pedeCredito (etapa B): "quero um empréstimo", "preciso de crédito", "financiar a reforma".
 * @param {string} texto
 * @param {{funcao?: {chave?: string}|null, linhas?: number}} [leituras] funcao: a função que a barra achou no índice;
 *   linhas: quantas linhas o leitor de pedido achou
 * @returns {boolean}
 */
export function pedeOQueOAppNaoFaz(texto, leituras = {}) {
  const l = leituras && typeof leituras === 'object' ? leituras : {};
  // A chave do crédito ligada: a função está no índice e a barra abre ela.
  if (l.funcao && typeof l.funcao === 'object' && l.funcao.chave === 'credito') return false;
  // O simulador de financiamento (pedido do dono, 12/12/2026) está sempre no índice: "quero financiamento para a obra",
  // "financiamento da Caixa", "tabela price" abrem o simulador. Empréstimo e crédito seguem fora desta versão.
  if (l.funcao && typeof l.funcao === 'object' && l.funcao.chave === 'financiamento') return false;
  const simples = textoSimples(texto);
  // Compra ou pagamento já feito: é gasto para anotar (os mesmos testes de entenderIntencao).
  if (COMPRA_FEITA.test(simples) || PAGOU.test(simples)) return false;
  const t = simples.replace(CARTAO_DE_CREDITO, ' ');
  if (PEDE_DINHEIRO.test(t)) return true;
  if (CREDITO_DE_BANCO_SEMPRE.test(t)) return true;
  // Sem as formas de pagar, a frase ainda fala de crédito?
  const semFormaDePagar = t.replace(CREDITO_COMO_FORMA_DE_PAGAR, ' ');
  // As formas da etapa B (pedeCredito): "preciso de crédito", "pegar crédito", "casa financiada"... Lidas sem a forma
  // de pagar ("preciso de 10 sacos de cimento no crédito para a obra" continua pedido de material) e fora dos créditos
  // do app ("quero crédito do app" abre os Tijolos do app).
  if (!CREDITO_DO_APP.test(semFormaDePagar) && pedeCredito(semFormaDePagar)) return true;
  if (!FALA_DE_CREDITO.test(semFormaDePagar)) return false;
  if ((Number(l.linhas) || 0) > 0) return true;
  return !CREDITO_DO_APP.test(semFormaDePagar) && PALAVRA_DE_OBRA.test(semFormaDePagar);
}

/** Tipos que a barra entende. null: não deu para saber (a tela pergunta "O que você quer fazer?"). */
export const INTENCOES = Object.freeze(['obra', 'pedido', 'pergunta', 'compra', 'abrir']);

// Atalhos para telas da obra quando o texto fala delas ("fechar a semana", "pagar o pedreiro").
const ATALHOS = Object.freeze([
  { id: 'fechamento', regra: /\b(?:fechar|fecha|fechei|fechamento)\b.*\bsemana\b|\bsemana\b.*\b(?:fechar|fechamento)\b/ },
  { id: 'equipe', regra: /\b(?:pagar|paguei|pagamento|diarias?|pedreiro|servente|ajudante|presencas?|equipe)\b/ },
]);

/**
 * As telas da obra de que o texto fala, na ordem: 'fechamento' (fechar a semana) e 'equipe' (pagar, diária, presença).
 * @param {string} texto
 * @returns {string[]}
 */
export function atalhosDoTexto(texto) {
  const t = textoSimples(texto);
  return t ? ATALHOS.filter((a) => a.regra.test(t)).map((a) => a.id) : [];
}

// Tirar dúvida (o assistente de dúvidas, pedido do dono de 06/12/2026; achado do fiscal de 07/12): "tenho uma dúvida"
// virava pedido de "1 un de Dúvida" e "quero fazer só a área aqui de casa" enchia a calculadora com Casa. Quando a
// função achada é a do assistente (as chaves de js/comandos.js abaixo) e o texto tem palavra de dúvida ou pede só uma
// área (da casa que já existe), abre o assistente, na frente do pedido e da obra nova. Continuam com as regras de
// antes: a medida da obra junto do tipo ("casa de 80 m²") e o pedido ou a compra com quantidade ("preciso de 10 sacos
// de cimento"). "Só a casa, sem área de lazer" não é "só a área" e continua indo para a calculadora.
// As quatro dúvidas do roteiro (conferência de 07/12/2026), cada uma já no assunto do banco (js/comandos.js, EXTRAS):
// a entrada do índice já pede a pergunta inteira ("como meço a parede", "o que é padrão médio").
const DUVIDAS_DO_ROTEIRO = Object.freeze(['duvida-medir-parede', 'duvida-padrao', 'duvida-preco', 'duvida-tijolos']);
export const FUNCOES_DE_DUVIDA = Object.freeze(['assistente', 'duvida-so-uma-area', ...DUVIDAS_DO_ROTEIRO]);
const PALAVRA_DE_DUVIDA = /\b(?:duvidas?|nao entendi|nao entendo|nao sei (?:como|mexer|usar|onde|fazer|por|colocar)|nao (?:achei|acho|encontro|encontrei) (?:como|onde)|me ajud[ae]|ajuda|socorro|assistente)\b/;
const SO_UMA_AREA = /\bso (?:a |o |uma |um )?(?:area|medida|parte|pedaco|lazer)\b|\b(?:aqui|la|ca) (?:de|em|da|na) casa\b/;
// Conferência de 07/12/2026: "a área de lazer da minha casa", "da casa dele", "minha casa já tá pronta" e "a casa já
// existe" com lazer, piscina ou gourmet também são da casa que já existe (a casa de pé não entra na conta). "Casa de
// 80 m² com área de lazer" e "construir minha casa com piscina" continuam na calculadora (a medida da obra junto do
// tipo, abaixo; e "minha casa" sem "da"/"na").
const DA_CASA_QUE_EXISTE = /\b(?:(?:da|na|pra|para) (?:minha|nossa) casa|(?:da|na) casa (?:dele|dela|deles|delas)|casa (?:ja )?(?:ta|esta|tah) pronta|casa (?:ja )?(?:existe|esta de pe|ta de pe)|ja tenho (?:a )?casa|casa que ja (?:existe|tenho))\b/;
const PEDACO_DE_LAZER = /\b(?:lazer|piscinas?|gourmet|churrasqueiras?|churrasco|quintal|deck|ducha)\b/;

// Junção do MVP (07/12/2026): "só a área" e a casa que já existe, sem palavra de dúvida mas com a medida do TERRENO
// ("no terreno de 6 por 8"), vão para a calculadora, que já separa o terreno e põe a área de lazer no resto dele
// (achado 2 da junção A2, feito na mvp antes do assistente).
// Junção do MVP, etapa B (07/12/2026): a calculadora tem o caminho "Só uma área" (a casa que já existe fica fora da
// conta). "Quero fazer a área aqui de casa", "só a área de lazer", "a casa já existe, quero fazer a piscina" vão para
// ela, com ou sem medida. Continuam no assistente: a palavra de dúvida ("tenho uma dúvida", "não sei como") e a
// pergunta de como fazer ("como coloco só a medida da área?").
const MEDIDA_DO_TERRENO = new RegExp(`\\bterrenos?\\b${PERTO}(?:${AREA_OU_PAR})|(?:${AREA_OU_PAR})\\s+d[eo]\\s+terrenos?\\b`);

/** O texto pede só uma área da casa que já existe ("só a área", "aqui de casa", "a casa já existe" com lazer)? */
function falaDaCasaQueExiste(t) {
  return SO_UMA_AREA.test(t) || (DA_CASA_QUE_EXISTE.test(t) && PEDACO_DE_LAZER.test(t));
}

/** O texto pede o assistente de dúvidas (e não traz medida da obra nem pedido com quantidade)? */
function pedeODuvida(t, funcao, linhas, tipo) {
  if (!funcao || !FUNCOES_DE_DUVIDA.includes(funcao.chave)) return false;
  const doRoteiro = DUVIDAS_DO_ROTEIRO.includes(funcao.chave);
  const comPalavraDeDuvida = PALAVRA_DE_DUVIDA.test(t);
  if (!comPalavraDeDuvida && !falaDaCasaQueExiste(t) && !doRoteiro) return false;
  if (tipo && temMedidaDaObra(t, tipo)) return false;
  if (!comPalavraDeDuvida && !doRoteiro && MEDIDA_DO_TERRENO.test(t)) return false;
  // Só uma área sem dúvida e sem pergunta: a calculadora ("Só uma área"), em pedeSoUmaArea.
  if (!comPalavraDeDuvida && !doRoteiro && !(/\?$/.test(t) || COMECO_DE_PERGUNTA.test(t))) return false;
  return !(linhas.length && temMedidaDoMaterial(t) && (VERBO_DE_PEDIDO.test(t) || PAGOU.test(t) || COMPRA_FEITA.test(t)));
}

/**
 * O texto pede só uma área da casa que já existe, sem palavra de dúvida e sem ser pergunta de como fazer: a obra (a
 * calculadora abre no caminho "Só uma área"). O pedido e a compra com quantidade continuam com as regras de antes.
 */
function pedeSoUmaArea(t, linhas) {
  if (!falaDaCasaQueExiste(t) || PALAVRA_DE_DUVIDA.test(t) || /\?$/.test(t) || COMECO_DE_PERGUNTA.test(t)) return false;
  return !(linhas.length && temMedidaDoMaterial(t) && (VERBO_DE_PEDIDO.test(t) || PAGOU.test(t) || COMPRA_FEITA.test(t)));
}

/**
 * Diz o que a pessoa quer com o texto, pelas regras do app.
 * - abrir: o texto pede uma função do app ou um número da obra e não é pedido (nenhuma linha) nem obra nova (nenhum
 *   tipo); ou o sinônimo da função explica a frase inteira (`funcao.cobertura` 1), sem verbo de obra nem medida da
 *   obra, mesmo que o leitor da frase ache um tipo ("Estilos de casa", "casa americana"); também quando o sinônimo da
 *   função explica o texto inteiro com nota de NOTA_QUE_GANHA_DO_PEDIDO para cima (NOTA_QUE_GANHA_DA_LISTA quando a
 *   linha do pedido é item da lista da obra) ("ver em 3d"), e quando o texto tem a função e o tipo da obra mas não tem
 *   medida, padrão nem palavra de obra nova ("planta da casa", "ver o 3d da casa": o "3d" não é medida); ou pede o
 *   assistente de dúvidas com palavra de dúvida ou "só a área" (FUNCOES_DE_DUVIDA), mesmo com linha de pedido ou tipo
 *   de obra, desde que sem medida da obra e sem pedido com quantidade ("só a área" com a medida do terreno, sem
 *   palavra de dúvida, vai para a calculadora); ou pede a busca da rede de profissionais (funcao.rede, só com a chave
 *   'rede' ligada) sem linha de material e sem obra nova (a linha que é a profissão pedida sem unidade, como a mão de
 *   obra "Pedreiro" da lista da obra, não conta como material);
 * - pergunta: termina com "?" ou começa com palavra de pergunta;
 * - compra: começa com "comprei" (compra já feita), ou tem "comprei"/"paguei" e o leitor de pedido achou linha;
 * - pedido: tem verbo de pedido e o leitor de pedido achou linha; ou a quantidade vem antes de "de <material>", sem
 *   medida da obra junto da palavra do tipo, e todas as linhas são da lista da obra ("30 m² de piso para a garagem")
 *   ou o tipo só aparece como destino do material ("50 metros de arame para a cerca"); ou o leitor achou linha da
 *   lista da obra;
 * - obra: o leitor da frase achou um tipo de obra e as linhas do pedido, se houver, não são da lista da obra; ou o
 *   tipo veio com medida de obra junto da palavra do tipo ("casa térrea de 80 m², 2 quartos", "cerca de 50 metros com
 *   4 fios", "30 metros de muro"), mesmo que a obra atual tenha itens com esses nomes; ou há palavra de obra nova
 *   ("construir", "reformar") sem item da lista da obra (mesmo sem modelo pronto);
 * - null: nenhum dos três.
 * @param {string} texto o que a pessoa escreveu ou falou
 * - obra também quando o texto fala da área de lazer do resto do terreno ("quero um jardim e uma ducha"; a lista
 *   fechada de dados/lazer.json, lida por calculadora.lerLazerDaFrase) e não pede item da lista da obra (decisão do
 *   dono, 06/12/2026): a calculadora da tela inicial recebe;
 * - obra (antes da pergunta): pergunta de custo com o tipo da obra e a medida ou o padrão ("quanto custa uma casa de
 *   8 x 10 padrão médio"), quando é da obra mesma e não de uma parte dela ("quanto custa o piso de uma casa de 80 m²"
 *   e "casa de 80 m² só a mão de obra" ficam pergunta); sem obra (semObra), também sem a medida;
 * @param {{linhasDoPedido?: Array<{item?: string|null}>, tipoDaObra?: string|null, citado?: string,
 *   funcao?: object|null, lazer?: boolean, semObra?: boolean}} [leituras]
 *   linhasDoPedido: linhas de lerPedidoEscrito; tipoDaObra e citado: da leitura da frase (interpretar); funcao: a
 *   função ou o número da obra que o texto pede (js/nucleo/comandos.js; a tela passa a primeira, ou null; com `nota`,
 *   `cobertura` (0 a 1) e `chave` de lerComando); semObra: a pessoa não tem obra aberta (a pergunta de custo sem
 *   medida vai para a calculadora)
 * @returns {'obra'|'pedido'|'pergunta'|'compra'|'abrir'|null}
 */
/**
 * Tira o chamado do começo ("Seu Zé, quanto custa um muro?" → "quanto custa um muro?"; pedido do dono, 15/12/2026:
 * o assistente se chama Seu Zé, e a pessoa fala com ele pela barra ou pela voz). Só o chamado sozinho ("Seu Zé")
 * fica como está: a barra abre o assistente por ele.
 * @param {string} texto
 * @returns {string}
 */
export function semChamadoDoSeuZe(texto) {
  const t = String(texto ?? '');
  const resto = t.replace(/^\s*(?:(?:ô|oi|ei|ê|opa|fala)[\s,!]+)?seu\s+z[eéê](?![a-zà-ü])[\s,.:;!?-]*/i, '');
  return resto.trim() ? resto : t;
}

export function entenderIntencao(texto, leituras = {}) {
  const t = textoSimples(texto);
  if (!t) return null;
  const linhas = Array.isArray(leituras.linhasDoPedido) ? leituras.linhasDoPedido.filter(Boolean) : [];
  const tipo = typeof leituras.tipoDaObra === 'string' && leituras.tipoDaObra ? leituras.tipoDaObra : null;
  const citado = typeof leituras.citado === 'string' && leituras.citado.trim() ? leituras.citado : '';
  const funcao = leituras.funcao && typeof leituras.funcao === 'object' ? leituras.funcao : null;
  const lazer = leituras.lazer === true;
  const semObra = leituras.semObra === true;
  const daLista = linhas.some((l) => typeof l.item === 'string' && l.item);
  const constroi = VERBO_DE_OBRA.test(t);
  // Para medir, sem o "3d" ("ver o 3d da casa" não traz medida).
  const semO3d = t.replace(EM_3D, ' ');
  // "tenho uma dúvida", "quero fazer só a área aqui de casa": o assistente de dúvidas ganha do pedido e da obra nova.
  if (pedeODuvida(t, funcao, linhas, tipo)) return 'abrir';
  // "quero fazer a área aqui de casa", "só a área de lazer": a calculadora, no caminho "Só uma área".
  if (pedeSoUmaArea(t, linhas)) return 'obra';
  // "quero ver a planilha", "quanto gastei esse mês?": a função ganha da pergunta, mas não do pedido nem da obra nova.
  if (funcao && !linhas.length && !tipo && !lazer) return 'abrir';
  // "preciso de um eletricista", "quero falar com um arquiteto" (Marco 6): a busca da rede de profissionais ganha do
  // pedido quando nenhuma linha é material (da lista da obra ou do catálogo: profissão não é material) e o texto não
  // descreve obra nova. Com a obra aberta, a lista tem a mão de obra com o nome da profissão ("1 dia de Pedreiro"):
  // quando o texto pede a profissão sem unidade ("preciso de um pedreiro", "preciso de 2 pedreiros"), essa linha é a
  // pessoa pedida, não material. "2 dias de pedreiro" e "3 diárias de servente" continuam pedido.
  const pedidas = funcao && funcao.rede === true ? profissoesPedidas(t) : [];
  const algumMaterial = linhas.some((l) => ((typeof l.item === 'string' && l.item) || (typeof l.material === 'string' && l.material))
    && !(pedidas.length && linhaDaProfissao(l, pedidas)));
  if (funcao && funcao.rede === true && !algumMaterial && !VERBO_DE_OBRA.test(t) && !(tipo && temMedidaDaObra(t, tipo))) return 'abrir';
  // "ver em 3d", "registrar uma compra": o sinônimo da função explica o texto inteiro, com nota alta; a linha que o
  // leitor de pedido tirou dessas mesmas palavras ("3 un de Ver", "1 un de Registro") não é o que a pessoa pediu.
  const explicaTudo = funcao && !tipo && !lazer && Number(funcao.cobertura) === 1;
  if (explicaTudo && Number(funcao.nota) >= (daLista ? NOTA_QUE_GANHA_DA_LISTA : NOTA_QUE_GANHA_DO_PEDIDO)) return 'abrir';
  // "Estilos de casa", "casa americana", "quero ver estilos de casa": o sinônimo da função explica todas as palavras
  // que contam da frase (cobertura 1, js/nucleo/comandos.js), então o "casa" é do nome da função, não obra nova. Com
  // verbo de obra ("quero fazer uma casa americana") ou medida da obra ("casa americana de 2 quartos"), é obra.
  // A calculadora fica de fora: "calcular casa" já vai para ela como obra, com o tipo marcado. A frase da área de
  // lazer (jardim, ducha...) continua indo para a calculadora, como na regra de cima.
  if (funcao && !linhas.length && !lazer && funcao.cobertura >= 1 && funcao.chave !== FUNCAO_DA_CALCULADORA
    && !constroi && !temMedidaDaObra(t, tipo)) return 'abrir';
  // "quanto custa uma casa de 2 quartos 8 x 10 padrão médio": pergunta de custo com o tipo e a medida (ou o padrão)
  // vai para a calculadora, que dá a faixa de custo. Só quando a pergunta é da obra mesma: "quanto custa o piso de
  // uma casa de 80 m²" e "casa de 80 m² só a mão de obra" ficam pergunta (a faixa da obra inteira não responde).
  // Sem obra nenhuma (junção A1, 07/12/2026), também sem a medida ("quanto custa pra fazer uma churrasqueira", "quanto
  // fica uma reforma de banheiro", "quanto custa a área de lazer"): a calculadora abre no tipo e pede a medida, em vez
  // de "Escolha a obra antes". Vem antes da regra da "planta da casa" (abaixo), para a pergunta de custo sem obra
  // não abrir outra função.
  if (PERGUNTA_DE_CUSTO.test(t) && (tipo || (lazer && semObra))) {
    const comMedida = MEDIDA_DA_OBRA.test(semO3d) || (!daLista && MEDIDA_OU_PADRAO.test(semO3d));
    // Sem obra, sem medida: só quando nenhuma linha é material certo ("quanto custa 10 sacos de cimento" é do material);
    // o leitor do pedido lê "uma casa" e "churrasqueira" (tijolo refratário, a conferir) como linhas fora da lista.
    const materialCerto = linhas.some((l) => (typeof l.item === 'string' && l.item) || (typeof l.material === 'string' && l.material && !l.confira));
    const semObraSemMaterial = semObra && !materialCerto;
    if (tipo && (comMedida || semObraSemMaterial) && perguntaDaObraMesma(t, tipo)) return 'obra';
    if (!tipo && lazer && semObraSemMaterial) return 'obra';
  }
  // "planta da casa", "fotos da casa", "orçamento do sobrado": a função e o tipo da obra, sem medida, sem padrão e sem
  // palavra de obra nova. É a função (a calculadora fica para quem dá a medida). A função "calculadora" não entra:
  // "quanto custa uma casa padrão alto" preenche a calculadora.
  // O "3" de "3d" não conta como medida ("ver o 3d da casa", "planta 3d da casa": a Planta 3D).
  // Estilos de casa fica de fora: em "casa americana com piscina" o "casa" do sinônimo é o tipo da obra (é obra).
  if (funcao && tipo && !lazer && !daLista && !constroi && !MEDIDA_OU_PADRAO.test(semO3d) && funcao.chave !== FUNCAO_DA_CALCULADORA
    && !FUNCOES_DO_PROPRIO_TIPO.has(funcao.chave)) return 'abrir';
  if (/\?$/.test(t) || COMECO_DE_PERGUNTA.test(t)) return 'pergunta';
  if (COMPRA_FEITA.test(t)) return 'compra';
  const pede = VERBO_DE_PEDIDO.test(t);
  const medida = Boolean(tipo) && temMedidaDaObra(t, tipo);
  // "Paguei" no meio da frase é compra feita, menos quando a frase descreve uma obra nova ("quero construir uma casa
  // de 80 m² ... paguei o sinal"): aí continua "obra".
  if (PAGOU.test(t) && linhas.length && !(tipo && (constroi || medida))) return 'compra';
  if (pede && linhas.length) return 'pedido';
  // "30 m² de piso para a garagem", "2 m³ de areia para o muro": a quantidade vem antes de "de <material>" e todas as
  // linhas são da lista da obra. É pedido, mesmo citando um tipo de obra (reconferência do Marco 4). Com a medida
  // junto da palavra do tipo ("laje de 50 m² de concreto", "muro de 30 metros de tijolo"), continua sendo a obra.
  const tudoDaLista = linhas.length > 0 && linhas.every((l) => typeof l.item === 'string' && l.item);
  if (!constroi && !medida && tudoDaLista && temMedidaDoMaterial(t)) return 'pedido';
  // "50 metros de arame para a cerca": o tipo só aparece como destino do material e não há medida da obra.
  if (!constroi && !medida && linhas.length && tipo && temMedidaDoMaterial(t) && tipoSoComoDestino(t, tipo)) return 'pedido';
  if (tipo && (constroi || !daLista || medida)) return 'obra';
  // "Quero um jardim e uma ducha": a área de lazer do resto do terreno (sem item da lista da obra).
  if (lazer && !daLista) return 'obra';
  // "Quero construir um canil": palavra de obra nova sem item da lista (com ou sem modelo pronto).
  if (constroi && (citado || !daLista)) return 'obra';
  if (linhas.length) return 'pedido';
  return null;
}
