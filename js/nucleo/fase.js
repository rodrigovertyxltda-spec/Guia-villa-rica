// Fase da obra (pedido do dono, 12/2026): tudo começa pela ESTIMATIVA (preço, planta, 3D, custo por etapa, prazo e
// lista) e a obra só começa numa segunda etapa, no botão "Iniciar a obra". Puro: recebe o documento da obra e a rota
// por parâmetro; não lê o relógio nem o banco.
//
// O que fica no documento da obra (campos opcionais, sem migração):
// - fase: 'estimativa' ao nascer pela conferência (js/obras.js, quando o pedido traz fase: 'estimativa'); 'obra' depois
//   de iniciar;
// - iniciadaEm: o instante do toque em "Iniciar a obra" (js/obras.js, iniciarObra). É marca que nunca volta a vazio na
//   sincronização (dados.MARCAS_QUE_FICAM).
// Campo ausente quer dizer obra iniciada: as obras de antes, a de exemplo e a do pacote não mudam.

import { formatarReais, formatarQuantidade } from './dinheiro.js';
import { ehDia, diasEntre, formatarDia } from './datas.js';

/**
 * A obra ainda é só estimativa? Olha `iniciadaEm` antes de tudo: num conflito de sincronização o documento atrasado
 * pode trazer fase 'estimativa' de novo, e só a marca volta (dados.manterMarcas); com a marca, a obra está iniciada.
 * Obra fechada, de exemplo, do pacote ou removida nunca é estimativa.
 * @param {object|null|undefined} obra documento da obra
 * @returns {boolean}
 */
export function emEstimativa(obra) {
  return Boolean(obra) && typeof obra === 'object'
    && obra.fase === 'estimativa'
    && !obra.iniciadaEm
    && obra.situacao !== 'fechada'
    && obra.exemplo !== true
    && obra.pacote !== true
    && !obra.removido;
}

/**
 * As telas da obra que a estimativa abre, pelo fim do endereço (o que vem depois de "obra-<id>-"). Com "-*" no fim,
 * vale o nome seguido de uma parte só ("item-*" abre "obra-<id>-item-<id do item>"). A tela "obra-<id>" (a própria
 * Estimativa) abre sempre. Todo o resto (compras, equipe, fotos, etapas, cronograma, planilha, fim…) é da obra
 * iniciada.
 */
export const ROTAS_DA_ESTIMATIVA = Object.freeze([
  'planta', 'planta-3d', 'desenhos', 'desenhos-*', 'orcamento', 'lista', 'item-*', 'locais', 'equipe-prazo',
  'detalhar', 'detalhar-*', 'mais',
]);

const ROTA_DE_OBRA = /^obra-([a-z0-9]+)(?:-(.*))?$/;
const UMA_PARTE = /^[a-z0-9]+$/;

function sufixoLiberado(sufixo) {
  for (const regra of ROTAS_DA_ESTIMATIVA) {
    if (regra.endsWith('-*')) {
      const comeco = regra.slice(0, -1); // "item-"
      if (sufixo.startsWith(comeco) && UMA_PARTE.test(sufixo.slice(comeco.length))) return true;
    } else if (sufixo === regra) return true;
  }
  return false;
}

/**
 * A rota abre na fase em que a obra está? Fora da estimativa, sempre (nada muda para a obra iniciada). Na estimativa,
 * só "obra-<id>" e as telas de ROTAS_DA_ESTIMATIVA: qualquer outro endereço que comece por "obra-<id>-" fica fechado.
 * Rota que não é de obra (inicio, tijolos…) ou que é de outra obra não é limitada por esta.
 * @param {string} rota o endereço sem o "#" ("obra-ab12-compras"); com o "#" na frente também vale
 * @param {object|null|undefined} obra documento da obra
 * @returns {boolean}
 */
export function rotaNaFase(rota, obra) {
  if (!emEstimativa(obra)) return true;
  const partes = ROTA_DE_OBRA.exec(String(rota ?? '').replace(/^#/, ''));
  if (!partes) return true;
  const [, id, sufixo] = partes;
  if (typeof obra.id === 'string' && obra.id && id !== obra.id) return true;
  return sufixo === undefined ? true : sufixoLiberado(sufixo);
}

/** A linha de estudo que vai em todo texto de estimativa que sai do app (toda estimativa é para estudo). */
export const LINHA_DE_ESTUDO = 'Estimativa para estudo: o preço de verdade muda com a região e as escolhas.';

/** A mesma linha quando a conta usa preço de exemplo (a tela mostra o selo "preço de exemplo"; o texto também diz). */
export const LINHA_DE_ESTUDO_COM_EXEMPLO = 'Estimativa para estudo, com preço de exemplo: o preço de verdade muda com a região e as escolhas.';

const DIZ_ESTUDO = /para estudo/i;

/**
 * A linha de estudo do texto para mandar: com "preço de exemplo" quando a conta usa preço de exemplo.
 * @param {{exemplo?: boolean}} [o]
 * @returns {string}
 */
export function linhaDeEstudo(o = {}) {
  return o && o.exemplo === true ? LINHA_DE_ESTUDO_COM_EXEMPLO : LINHA_DE_ESTUDO;
}

/**
 * Garante "para estudo" num texto de estimativa pronto para mandar (o da calculadora, o do "Detalhar a obra"). O texto
 * que já diz "para estudo" volta igual. Senão, a linha de antes (a de referência da calculadora) dá lugar à linha de
 * estudo; sem ela, a linha de estudo entra antes da assinatura ("Calculado no …"), ou no fim.
 * @param {string} texto o texto pronto, uma frase por linha
 * @param {{linhaDeAntes?: string, exemplo?: boolean}} [o]
 * @returns {string}
 */
export function comLinhaDeEstudo(texto, o = {}) {
  const t = String(texto ?? '');
  if (!t.trim() || DIZ_ESTUDO.test(t)) return t;
  const linha = linhaDeEstudo(o);
  const linhas = t.split('\n');
  const deAntes = typeof o?.linhaDeAntes === 'string' && o.linhaDeAntes ? linhas.indexOf(o.linhaDeAntes) : -1;
  if (deAntes >= 0) linhas[deAntes] = linha;
  else {
    const assinatura = linhas.findIndex((l) => /^Calculado no /.test(l));
    linhas.splice(assinatura >= 0 ? assinatura : linhas.length, 0, linha);
  }
  return linhas.join('\n');
}

/**
 * A faixa arredondada para fora, como a da calculadora: o mínimo desce e o máximo sobe até o passo (R$ 100, em
 * centavos). A estimativa montada e a conta da calculadora mandam a mesma faixa, sem centavos.
 * @param {number} minimo centavos
 * @param {number} maximo centavos
 * @param {number} passo centavos (calculadora.ARREDONDAR_A_FAIXA); sem passo que valha, a faixa volta como veio
 * @returns {{minimo: number, maximo: number}}
 */
export function faixaRedonda(minimo, maximo, passo) {
  if (!(typeof passo === 'number' && Number.isFinite(passo) && passo >= 1)) return { minimo, maximo };
  return { minimo: Math.max(0, Math.floor(minimo / passo) * passo), maximo: Math.ceil(maximo / passo) * passo };
}

const limpo = (texto) => String(texto ?? '').replace(/\s+/g, ' ').trim();
const semAcento = (texto) => limpo(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
const centavos = (valor) => (typeof valor === 'number' && Number.isFinite(valor) && valor >= 0 ? Math.round(valor) : null);

/**
 * O prazo da estimativa em palavras de leigo: "cerca de 6 meses" (o mês inteiro mais perto, no mínimo 1; nada de
 * "5,6 meses"). O mesmo texto vai na tela Estimativa e no texto para mandar. Sem prazo que valha, ''.
 * @param {number|null|undefined} meses o prazo calculado, em meses (pode vir quebrado)
 * @returns {string}
 */
export function prazoDaEstimativa(meses) {
  if (typeof meses !== 'number' || !Number.isFinite(meses) || meses <= 0) return '';
  const inteiros = Math.max(1, Math.round(meses));
  return `cerca de ${inteiros} ${inteiros === 1 ? 'mês' : 'meses'}`;
}

/**
 * O texto da estimativa para mandar (WhatsApp ou outro app): o nome com o tipo e o tamanho, a faixa de preço, o prazo,
 * a linha de estudo e o nome do app. Só isso: sem nome de pessoa, sem endereço, sem telefone. O que não veio (ou não
 * vale) não vira linha. Quem chama entrega o texto como texto, nunca como HTML.
 * O texto sempre diz "para estudo": a linha de quem chama só entra quando já diz; senão vale linhaDeEstudo.
 * @param {{nome?: string, tipo?: string, area?: number|null, minimo?: number|null, maximo?: number|null,
 *   meses?: number|null, linha?: string, exemplo?: boolean, arredondar?: number, app?: string}} d
 *   nome: o nome da estimativa; tipo: o nome do tipo de obra ("Casa térrea"); area: m²; minimo e maximo: a faixa, em
 *   centavos; meses: o prazo, em meses; linha: outra linha de estudo (tem de dizer "para estudo"); exemplo: a conta
 *   usa preço de exemplo; arredondar: o passo da faixa, em centavos (calculadora.ARREDONDAR_A_FAIXA); app: js/marca.js
 * @returns {string}
 */
export function textoDaEstimativaParaMandar(d = {}) {
  const nome = limpo(d?.nome);
  const tipo = limpo(d?.tipo);
  const area = typeof d?.area === 'number' && Number.isFinite(d.area) && d.area > 0 ? `${formatarQuantidade(d.area, 1)} m²` : '';
  // O nome que já diz o tipo ("Casa térrea") não repete o tipo; o que já traz a medida não repete a medida.
  const titulo = [nome];
  if (tipo && !semAcento(nome).includes(semAcento(tipo))) titulo.push(tipo);
  if (area && !semAcento(nome).includes(semAcento(area))) titulo.push(area);
  const cabecalho = titulo.filter(Boolean).join(' · ');
  const linhas = [cabecalho ? `Estimativa: ${cabecalho}.` : 'Estimativa da obra.'];

  const minimo = centavos(d?.minimo);
  const maximo = centavos(d?.maximo);
  if (minimo !== null && maximo !== null && minimo !== maximo) {
    const redonda = faixaRedonda(Math.min(minimo, maximo), Math.max(minimo, maximo), d?.arredondar);
    linhas.push(`Fica entre ${formatarReais(redonda.minimo)} e ${formatarReais(redonda.maximo)}.`);
  } else if (minimo !== null || maximo !== null) {
    linhas.push(`Fica em cerca de ${formatarReais(minimo ?? maximo)}.`);
  }

  const prazo = prazoDaEstimativa(d?.meses);
  if (prazo) linhas.push(`Prazo: ${prazo}.`);

  const linha = limpo(d?.linha);
  linhas.push(DIZ_ESTUDO.test(linha) ? linha : linhaDeEstudo({ exemplo: d?.exemplo === true }));
  const app = limpo(d?.app);
  if (app) linhas.push(`Calculado no ${app}.`);
  return linhas.join('\n');
}

/**
 * O que a pessoa lê antes de apagar a estimativa. Com o 3D ou a planta completa já abertos nesta estimativa (pagos uma
 * vez, com Tijolos do app), o texto diz o que vai junto e que os Tijolos do app usados não voltam: "é só fazer outra"
 * não vale para o que foi pago (achado da conferência).
 * @param {object|null|undefined} obra documento da obra (nome, planta3dEm, planta.arquitetonicaEm)
 * @param {{paraCliente?: boolean}} [o] paraCliente: quem faz orçamento para um cliente lê "orçamento"
 * @returns {{titulo: string, texto: string, pagos: string[]}} pagos: 'planta-3d' e/ou 'planta-completa'
 */
export function textoDeApagarAEstimativa(obra, o = {}) {
  const paraCliente = o?.paraCliente === true;
  const coisa = paraCliente ? 'orçamento' : 'estimativa';
  const nome = limpo(obra?.nome) || (paraCliente ? 'Orçamento' : 'Estimativa');
  const pagos = [];
  if (obra && obra.planta3dEm) pagos.push('planta-3d');
  if (obra && obra.planta && typeof obra.planta === 'object' && obra.planta.arquitetonicaEm) pagos.push('planta-completa');
  const partes = [`"${nome}" sai da sua lista e não abre mais.`];
  if (pagos.length) {
    const nomes = { 'planta-3d': 'O 3D', 'planta-completa': 'A planta completa' };
    const oQueVai = pagos.length === 2
      ? `O 3D e a planta completa ${paraCliente ? 'deste orçamento' : 'desta estimativa'} vão junto.`
      : `${nomes[pagos[0]]} ${paraCliente ? 'deste orçamento' : 'desta estimativa'} vai junto.`;
    partes.push(oQueVai, 'Os Tijolos do app que você usou não voltam.');
  } else {
    partes.push(`Para ver o preço de novo, é só fazer ${paraCliente ? 'outro orçamento' : 'outra estimativa'}.`);
  }
  return { titulo: paraCliente ? 'Apagar este orçamento?' : `Apagar esta ${coisa}?`, texto: partes.join(' '), pagos };
}

/**
 * O pedido escrito ou falado na barra é um dos verbos da tela Estimativa? As mesmas palavras dos botões da tela:
 * "iniciar a obra" (e "começar a obra"), "mandar a estimativa" (e "mandar para o cliente", "mandar o orçamento"),
 * "apagar a estimativa" e "novo orçamento" (e "fazer outra estimativa"). Puro: só lê o texto.
 * "nova obra", "outra obra" e "começar uma obra" não são "iniciar": pedem uma obra a mais. "qual o prazo" é o prazo
 * da estimativa (a tela "Prazo"); "cronograma" não (é da obra iniciada).
 * Acabamentos (12/2026): a pergunta de quem nunca construiu também vale. "como inicio a obra?", "como começo a obra"
 * e o verbo sozinho ("quero iniciar", "começar") são "iniciar"; "quando termina a obra" é o prazo; "custo por etapa"
 * e "quanto custa cada etapa" são o custo por etapa da estimativa ('custo'). "início" sozinho continua a tela inicial.
 * @param {string} texto
 * @returns {'iniciar'|'mandar'|'apagar'|'nova'|'prazo'|'custo'|null}
 */
export function pedidoDaEstimativa(texto) {
  const t = semAcento(texto).replace(/\s+/g, ' ').trim();
  if (!t || t.length > 80) return null;
  // A frase sem a pontuação do fim ("como inicio a obra?"), para as regras que olham a frase inteira.
  const frase = t.replace(/[\s?!.,;:]+$/, '');
  const coisa = '(?:estimativa|orcamento)';
  if (new RegExp(`\\b(?:nov[oa]|outr[oa]|mais um|mais uma)\\s+${coisa}\\b`).test(t)) return 'nova';
  if (new RegExp(`\\b(?:apagar?|excluir?|deletar?|remover?|jogar? fora)\\b.*\\b${coisa}\\b`).test(t)) return 'apagar';
  if (new RegExp(`\\b(?:mandar?|enviar?|envie|mande|compartilhar?|passar?)\\b.*\\b(?:${coisa}|cliente)\\b`).test(t)
    && !/\b(?:planta|3d|lista|planilha|foto|nota|pdf|recibo|pedido|cotacao)\b/.test(t)) return 'mandar';
  const umaAMais = /\b(?:uma|outra|nova|mais uma)\s+obra\b/.test(t);
  // Quem pergunta ou avisa: "quero", "vou", "posso", "como", "como faço para".
  const querer = '(?:(?:eu\\s+)?quero\\s+|vou\\s+|vamos\\s+|(?:ja\\s+)?posso\\s+|como\\s+(?:eu\\s+)?(?:faco\\s+(?:para|pra)\\s+)?)?';
  const agora = '(?:\\s+(?:agora|ja|logo|hoje))?';
  if (!umaAMais && (
    /\b(?:iniciar?|inicie|inicio|comecar?|comece|comeco|comecei|iniciei|tocar)\s+(?:logo\s+|ja\s+)?(?:a\s+minha|a\s+nossa|a|essa|esta|minha|nossa)\s+obra\b/.test(t)
    || /^(?:quero\s+|vou\s+|vamos\s+)?(?:iniciar|comecar)\s+obra$/.test(t)
    // O verbo sozinho: "iniciar", "quero iniciar", "como começar", "posso começar agora".
    || new RegExp(`^${querer}(?:iniciar|comecar)${agora}$`).test(frase)
    // "como inicio", "como começo": só com o "como" na frente ("início" sozinho é a tela inicial).
    || new RegExp(`^como\\s+(?:eu\\s+)?(?:inicio|comeco)${agora}$`).test(frase)
    || /\b(?:a|minha)\s+obra\s+(?:ja\s+)?(?:comecou|vai comecar|comeca)\b/.test(t)
    || /\bo cliente fechou\b/.test(t)
  )) return 'iniciar';
  // "custo por etapa", "quanto custa cada etapa", "preço de cada parte da obra": o botão "Custo por etapa" da tela.
  if (/\b(?:custos?|precos?|valor(?:es)?|quanto\s+(?:custa|fica|sai|e|vai custar))\b.*\b(?:etapas?|cada parte|partes? da obra)\b/.test(t)
    && !/\b(?:lancar|lancamento|pagar|pagamento|paguei|gastei|gasto|medicao|cronograma)\b/.test(t)) return 'custo';
  const semPrazo = /\b(?:cronograma|entrega|pagar|pagamento|boleto|garantia|validade|pedido)\b/.test(t);
  if (/\b(?:prazo|quanto tempo|quantos meses)\b/.test(t) && !semPrazo) return 'prazo';
  // "quando termina a obra", "quando a obra fica pronta", "a obra acaba quando": a frase inteira fala do fim da obra
  // ("quando acaba o cimento" não é isto).
  const aObra = '(?:(?:a|essa|esta|minha|nossa)\\s+(?:obra|casa|construcao|reforma))';
  const termina = '(?:vai\\s+)?(?:termina|terminar|acaba|acabar|fica\\s+pronta|ficar\\s+pronta)';
  if (!semPrazo && (
    new RegExp(`\\bquando\\s+(?:e\\s+que\\s+)?(?:${aObra}\\s+)?${termina}(?:\\s+${aObra})?$`).test(frase)
    || new RegExp(`\\b${aObra}\\s+${termina}\\s+quando$`).test(frase)
  )) return 'prazo';
  return null;
}

/**
 * O recado da barra para o pedido de coisa de obra iniciada feito numa estimativa (o mesmo do portão das rotas).
 * Um lugar só para a barra e para os testes.
 */
export const DEPOIS_DE_INICIAR = Object.freeze({
  titulo: 'Isso é para depois de iniciar a obra',
  texto: 'Compras, equipe, fotos e pagamentos aparecem quando a obra começa.',
  voltar: 'Voltar para a estimativa',
  verAEstimativa: 'Ver a estimativa',
});

/** O dia de início escolhido em "Iniciar a obra": até 1 ano para trás e 5 anos para a frente; longe de hoje, pergunta. */
export const INICIO_ANOS_ANTES = 1;
export const INICIO_ANOS_DEPOIS = 5;
export const INICIO_DIAS_PARA_PERGUNTAR = 60;

function somarAnos(dia, anos) {
  const [ano, mes, d] = dia.split('-').map(Number);
  // 29/02 num ano sem ele: 28/02.
  const ultimo = new Date(Date.UTC(ano + anos, mes, 0)).getUTCDate();
  const p = (n, casas = 2) => String(n).padStart(casas, '0');
  return `${p(ano + anos, 4)}-${p(mes)}-${p(Math.min(d, ultimo))}`;
}

/**
 * Os limites do dia em que a obra começa, a partir de hoje (para o campo de data e para obras.iniciarObra).
 * @param {string} hoje 'AAAA-MM-DD'
 * @returns {{minimo: string, maximo: string}|null} null quando `hoje` não é um dia
 */
export function limitesDoInicio(hoje) {
  if (!ehDia(hoje)) return null;
  return { minimo: somarAnos(hoje, -INICIO_ANOS_ANTES), maximo: somarAnos(hoje, INICIO_ANOS_DEPOIS) };
}

/**
 * Confere o dia de início escolhido. Puro: hoje chega por parâmetro.
 * - sem dia (ou dia que não existe): não vale, com o texto para a tela;
 * - fora dos limites (um ano digitado errado, "2020"): não vale, com os limites no texto;
 * - a mais de INICIO_DIAS_PARA_PERGUNTAR dias de hoje: vale, com a pergunta para a pessoa confirmar antes de gravar.
 * @param {string} dia 'AAAA-MM-DD'
 * @param {string} hoje 'AAAA-MM-DD'
 * @returns {{ok: true, dia: string, pergunta: string}|{ok: false, motivo: 'sem-dia'|'fora', texto: string}}
 */
export function conferirInicio(dia, hoje) {
  if (!ehDia(dia)) return { ok: false, motivo: 'sem-dia', texto: 'Escolha o dia em que a obra começa.' };
  const limites = limitesDoInicio(hoje);
  if (!limites) return { ok: true, dia, pergunta: '' };
  if (dia < limites.minimo || dia > limites.maximo) {
    return { ok: false, motivo: 'fora', texto: `Escolha um dia entre ${formatarDia(limites.minimo)} e ${formatarDia(limites.maximo)}.` };
  }
  const dias = diasEntre(hoje, dia);
  let pergunta = '';
  if (dias < -INICIO_DIAS_PARA_PERGUNTAR) pergunta = `A obra começou em ${formatarDia(dia)}?`;
  else if (dias > INICIO_DIAS_PARA_PERGUNTAR) pergunta = `A obra começa só em ${formatarDia(dia)}?`;
  return { ok: true, dia, pergunta };
}
