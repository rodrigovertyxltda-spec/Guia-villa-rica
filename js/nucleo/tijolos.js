// Tijolos do app: créditos de uso do app. Regras puras: sem tela, sem banco, sem rede.
// Todo número (custo, Tijolos do app grátis do mês, Tijolos do plano, limite por ciclo, plantas incluídas, tamanho e
// preço do que se compra) vem de dados/tijolos.json e chega aqui por parâmetro. Este arquivo não tem nenhum desses
// números.
//
// Formato de dados/tijolos.json (valores sugeridos; marcação: sugerido: true):
//   { sugerido: true, moeda: 'BRL', valorDoTijolo (centavos), gratisPorMes, boasVindasAntigas, mensagemBoasVindas,
//     acoes: { <id da ação>: { custo, custoAssinante, nome, descricao, soDepoisDaPrimeiraCompra?, emBreve? } },
//     pacotes: [{ id, tijolos, preco (centavos), rotulo, pagamento: ['pix'|'cartao'] }],      ← Tijolos do app avulsos
//     planos: [{ id: 'obra', nome, preco (centavos por mês), precoAnual (centavos), textoAnual,
//                tijolosPorMes (= Tijolos por ciclo), tijolosVencem (true: os do plano não acumulam), plantas3d
//                (incluídas por ciclo), logoNoRelatorio, incluso: [texto], limites: { <id da ação>: quantidade por
//                ciclo } }],                                                          ← os planos que estão à venda
//     planosAntigos: [{ id: 'inicial'|'maior', nome, tijolosPorMes, plantas3d, logoNoRelatorio, limites }],
//                                    ← planos que saíram da venda: quem já tem continua com ele até o fim do que pagou
//     regras: [texto], condicoes: [texto],
//     textosSemParte: [{ parte, texto, sem }] }  ← a versão de uma regra, condição ou texto de plano sem a parte
//                                                  desligada (veja textoComAsPartes e PARTE_DA_ACAO)
//   preco e precoAnual: centavos, ou null enquanto não há valor (a tela mostra "valor a definir").
//   limites: o uso justo do plano: quantas vezes por ciclo a ação sai pelo custo de assinante; vazio = o plano não
//   limita nada.
//   gratisPorMes: Tijolos do app que toda conta ganha a cada ciclo de 30 dias contado da criação da conta (quem tem
//   plano recebe os do plano no lugar deles). boasVindasAntigas: o que as contas criadas antes ganharam uma vez (só
//   para conferir backup).
//
// Tijolos do app do mês (decisão do dono, 06/12/2026): os grátis e os do plano que tem `tijolosVencem` NÃO acumulam.
// Cada crédito do mês é um lote com `vence` (o último dia do ciclo dele). O gasto usa primeiro os lotes do mês (o que
// vence antes primeiro) e depois os comprados (avulsos, boas-vindas de antes, planos antigos), que nunca vencem. No fim
// do ciclo, o que sobrou do lote vence: um movimento 'vencimento' no extrato ("Venceram 15 Tijolos do app do mês"),
// gravado na abertura do app e antes de gastar, um por lote (alvo 'vencimento/<alvo do crédito>'), nunca repetido.
// O saldo continua sendo a soma do extrato; "do mês" e "comprados" são só a divisão dele (lotesDoMes).
//
// Ciclo do plano: 30 dias desde o início da assinatura (`desde`). O mensal tem 1 ciclo; o anual, 12 (o último vai até
// o fim do plano). Limites, plantas incluídas e uso do plano contam por ciclo, não por mês do calendário.
// Os Tijolos do app do plano entram no começo de cada ciclo do pedido: o primeiro na liberação; no anual, os
// seguintes quando o app abre (ou antes de gastar) depois do começo do ciclo. Um crédito por ciclo, nunca repete:
// alvo 'plano/<id do pedido>/ciclo/<n>'. No plano que não acumula, só entra o ciclo de hoje (um ciclo que já acabou
// venceria na hora).
// Ciclo grátis: 30 dias contados do dia em que a conta foi criada; o crédito do ciclo de hoje entra quando a conta não
// tem plano valendo, uma vez por ciclo (alvo 'gratis/ciclo/<n>').
//
// Movimento do extrato (coleção "tijolos"):
//   { id, conta, obra|null, tipo: 'boas-vindas'|'compra'|'plano'|'gasto'|'ajuste'|'gratis'|'vencimento', acao|null,
//     quantidade (+/−), liberacao: 'senha'|null, pedido: { tipo: 'pacote'|'plano', item, preco, periodo?, inicio? }|null,
//     criadoEm }
//   e, quando houver: motivo (texto), quemNome (quem tocou), alvo (chave do que foi pago ou creditado), estornoDe (id do
//   gasto devolvido), plano ('obra'|'inicial'|'maior': o gasto foi feito dentro desse plano; é o que o limite conta),
//   ciclo (número do ciclo do plano: no gasto, o ciclo em que foi feito; no crédito do plano ou grátis, o ciclo dele),
//   cicloInicio (no gasto feito dentro do plano: o dia em que o ciclo dele começou; é por ele que o limite conta, e
//   não pela data do gasto, que muda de dia quando o fuso do aparelho muda; no crédito grátis, o começo do ciclo),
//   vence (no crédito do mês: o último dia em que ele vale) e venceuDe (no vencimento: o id do crédito que venceu).

import { ehDia, somarDias, diasEntre, formatarDiaCurto } from './datas.js';

export const ACOES_QUE_CUSTAM = Object.freeze([
  'estimativa', 'cotacao', 'cotacaoWhatsApp', 'fecharSemana', 'materialMes', 'planta3d', 'video', 'videoFotos', 'projeto', 'leituraIA',
]);

/** Nome de cada ação quando a tabela não traz `nome` (a tabela publicada traz: o nome da tela vem de lá). */
export const NOMES_ACOES = Object.freeze({
  estimativa: 'Orçamento de obra nova (estimativa)',
  cotacao: 'Cotação enviada pelo app',
  cotacaoWhatsApp: 'Cotação pelo seu WhatsApp',
  fecharSemana: 'Fechar a semana',
  materialMes: 'Material do mês',
  planta3d: 'Planta 3D',
  video: 'Vídeo por IA',
  videoFotos: 'Vídeo com as fotos da obra',
  projeto: 'Planta arquitetônica',
  leituraIA: 'Leitura por IA (nota ou lista por foto)',
});

/**
 * As duas formas de mandar uma cotação. Uma cotação paga UMA vez: o que decide a ação é o botão tocado primeiro
 * ("simular resposta" = cotação pelo app; "abrir no WhatsApp" = cotação pelo WhatsApp de quem toca). Depois disso,
 * a mesma cotação (o mesmo alvo) não paga de novo, por nenhum dos dois botões.
 */
export const ACOES_DA_COTACAO = Object.freeze(['cotacao', 'cotacaoWhatsApp']);

/** Botão da tela de compras → ação da tabela. */
export const ACAO_DO_BOTAO_DA_COTACAO = Object.freeze({ 'simular-resposta': 'cotacao', 'abrir-whatsapp': 'cotacaoWhatsApp' });

export const TIPOS_DE_MOVIMENTO = Object.freeze(['boas-vindas', 'compra', 'plano', 'gasto', 'ajuste', 'gratis', 'vencimento']);

/** Nome de cada tipo de movimento no extrato. Na tela, sempre "Tijolos do app" ("pacote" é só o pacote de conteúdo). */
export const NOMES_DOS_TIPOS = Object.freeze({
  'boas-vindas': 'Boas-vindas',
  compra: 'Tijolos do app avulsos',
  plano: 'Tijolos do app do plano',
  gasto: 'Uso do app',
  ajuste: 'Acerto',
  gratis: 'Tijolos do app do mês (grátis)',
  vencimento: 'Tijolos do app do mês que venceram',
});

/**
 * Planos que o app conhece: 'obra' é o que está à venda (Plano Obra); 'inicial' e 'maior' saíram da venda (Plano Básico
 * e Plano Construtor) e só continuam para quem já tinha, até o fim do que pagou ("plano antigo").
 */
export const PLANOS = Object.freeze(['nenhum', 'obra', 'inicial', 'maior']);
export const PERIODOS = Object.freeze(['mensal', 'anual']);

/** Quantos dias vale cada período de plano, a partir da liberação. */
export const DIAS_DO_PERIODO = Object.freeze({ mensal: 30, anual: 365 });

/** Quantos dias tem um ciclo do plano (o mesmo prazo do mensal). */
export const DIAS_DO_CICLO = DIAS_DO_PERIODO.mensal;

/** Quantos dias antes do fim do plano o cartão da tela inicial começa a avisar. */
export const DIAS_DE_AVISO_DO_FIM = 7;

/** Texto do extrato para o crédito liberado pela senha de liberação. */
export const TEXTO_LIBERADO_POR_SENHA = 'liberado por senha';

/** Tipos de pedido da loja: Tijolos do app avulsos (lista "pacotes" da tabela) ou plano. */
export const TIPOS_DE_PEDIDO = Object.freeze(['pacote', 'plano']);

/**
 * Meios de pagamento que a tabela pode citar no pacote (campo `pagamento`). O plano aceita todos. Nenhum está ligado
 * nesta versão: a tela mostra os do pedido como "em breve".
 */
export const MEIOS_DE_PAGAMENTO = Object.freeze(['pix', 'cartao']);

/** Como o pacote pode ser pago, como a tabela diz (só os meios conhecidos, na ordem de MEIOS_DE_PAGAMENTO). */
function pagamentoDoPacote(linha) {
  const lista = linha && Array.isArray(linha.pagamento) ? linha.pagamento : [];
  return MEIOS_DE_PAGAMENTO.filter((m) => lista.includes(m));
}

/** Botões da folha de trava (falta de Tijolos do app, limite do plano, primeira compra). */
const BOTOES_DA_TRAVA = Object.freeze([
  Object.freeze({ id: 'comprar', rotulo: 'Comprar Tijolos do app' }),
  Object.freeze({ id: 'planos', rotulo: 'Ver planos' }),
]);

/** Título da folha de trava do convidado: ele não vê "Faltam N" nem "acabaram" (é o saldo do titular). */
export const TITULO_DO_CONVIDADO = 'Aguardando o titular';

const FORMATO_DO_ALVO_DO_CICLO =/^plano\/([a-z\d]+)\/ciclo\/(\d+)$/;

function inteiro(valor) {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function ehNumero(valor) {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0;
}

function ehPlano(plano) {
  return plano === 'obra' || plano === 'inicial' || plano === 'maior';
}

/** "1 Tijolo do app" ou "N Tijolos do app". */
export function tijolosDoApp(n) {
  const q = Math.round(Number(n) || 0);
  return q === 1 ? '1 Tijolo do app' : `${q} Tijolos do app`;
}

/** Linha da ação na tabela (custo, nome, descrição, marcas), ou null. */
export function acaoDaTabela(acao, tabela) {
  const acoes = tabela && tabela.acoes && typeof tabela.acoes === 'object' ? tabela.acoes : null;
  return acoes && ACOES_QUE_CUSTAM.includes(acao) && Object.hasOwn(acoes, acao) && acoes[acao] ? acoes[acao] : null;
}

/** Nome da ação para a tela: o da tabela, quando ela traz; senão o nome padrão. */
export function nomeDaAcao(acao, tabela) {
  const linha = acaoDaTabela(acao, tabela);
  if (linha && typeof linha.nome === 'string' && linha.nome.trim()) return linha.nome.trim();
  return Object.hasOwn(NOMES_ACOES, acao) ? NOMES_ACOES[acao] : String(acao || '');
}

/** A ação só fica disponível depois da primeira compra (de Tijolos do app avulsos ou de plano)? */
export function soDepoisDaPrimeiraCompra(acao, tabela) {
  const linha = acaoDaTabela(acao, tabela);
  return Boolean(linha && linha.soDepoisDaPrimeiraCompra === true);
}

/** A tabela marca a ação como "em breve" (`emBreve: true`)? Só muda o que a tela mostra. */
export function emBreve(acao, tabela) {
  const linha = acaoDaTabela(acao, tabela);
  return Boolean(linha && linha.emBreve === true);
}

/**
 * As ações que já têm botão no app nesta versão (lista única: a tela de Tijolos do app marca "em breve" todas as
 * outras, mesmo que a tabela não marque). Quando a etapa que constrói uma função entrar, a ação entra aqui e a marca
 * "em breve" sai sozinha da loja, dos limites e do uso do plano.
 */
export const ACOES_COM_BOTAO = Object.freeze(['estimativa', 'cotacao', 'cotacaoWhatsApp', 'fecharSemana', 'materialMes', 'planta3d', 'video', 'leituraIA', 'projeto']);

/** A tela mostra a ação como "em breve"? A tabela marca, ou o app ainda não tem o botão dela (ACOES_COM_BOTAO). */
export function emBreveNaTela(acao, tabela) {
  return emBreve(acao, tabela) || !ACOES_COM_BOTAO.includes(acao);
}

/**
 * A parte da instalação (js/instalacao.js, chave em dados/instalacao.json) de que a ação depende. A chave planta3d liga
 * a Planta 3D e os vídeos (fora do MVP, junção A2 de 07/12/2026): desligada, a loja não mostra essas ações. Ação fora
 * daqui não depende de parte nenhuma.
 */
export const PARTE_DA_ACAO = Object.freeze({ planta3d: 'planta3d', video: 'planta3d', videoFotos: 'planta3d' });

/** A parte de que a ação depende, ou null (veja PARTE_DA_ACAO). */
export function parteDaAcao(acao) {
  return Object.hasOwn(PARTE_DA_ACAO, acao) ? PARTE_DA_ACAO[acao] : null;
}

/**
 * Um texto da tabela (regra, condição ou o que entra num plano) como a loja mostra. Com uma parte desligada, o texto que
 * fala dela troca pela versão sem ela, que a própria tabela traz (`textosSemParte`: [{ parte, texto, sem }]); o texto
 * sem troca fica como está. Puro: quem chama diz se a parte está ligada.
 * @param {string} texto
 * @param {object} tabela a tabela de Tijolos do app
 * @param {(parte: string) => boolean} ligada
 * @returns {string}
 */
export function textoComAsPartes(texto, tabela, ligada) {
  const trocas = tabela && Array.isArray(tabela.textosSemParte) ? tabela.textosSemParte : [];
  const troca = trocas.find((t) => t && t.texto === texto && typeof t.sem === 'string' && typeof t.parte === 'string');
  return troca && typeof ligada === 'function' && !ligada(troca.parte) ? troca.sem : texto;
}

function linhaDoPlano(plano, tabela, campo) {
  const lista = tabela && Array.isArray(tabela[campo]) ? tabela[campo] : [];
  return lista.find((p) => p && p.id === plano && ehPlano(plano)) || null;
}

/**
 * Linha do plano na tabela, ou null (plano 'nenhum', desconhecido ou tabela sem a lista). Procura nos planos à venda
 * e, depois, nos planos antigos (`planosAntigos`): quem ainda tem um plano antigo continua com os números dele.
 */
export function planoDaTabela(plano, tabela) {
  return linhaDoPlano(plano, tabela, 'planos') || linhaDoPlano(plano, tabela, 'planosAntigos');
}

/** Linha do plano só se ele está à venda (lista `planos`), ou null. Pedido novo só de plano à venda. */
export function planoAVenda(plano, tabela) {
  return linhaDoPlano(plano, tabela, 'planos');
}

/** O plano saiu da venda e só continua para quem já tinha ("plano antigo")? */
export function planoAntigo(plano, tabela) {
  return !planoAVenda(plano, tabela) && Boolean(linhaDoPlano(plano, tabela, 'planosAntigos'));
}

/**
 * Os Tijolos do app deste plano não acumulam (`tijolosVencem: true`): o que sobra do ciclo vence no fim dele, como os
 * grátis do mês. Os planos antigos acumulam (os Tijolos deles contam como comprados).
 */
export function tijolosVencem(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  return Boolean(linha && linha.tijolosVencem === true);
}

/** Tijolos do app grátis que toda conta ganha a cada ciclo de 30 dias (quem tem plano ganha os do plano no lugar). */
export function tijolosGratisPorMes(tabela) {
  return inteiro(tabela && tabela.gratisPorMes);
}

/** Linha dos Tijolos do app avulsos na tabela (lista "pacotes"), ou null. */
export function pacoteDaTabela(id, tabela) {
  const lista = tabela && Array.isArray(tabela.pacotes) ? tabela.pacotes : [];
  return lista.find((p) => p && p.id === id) || null;
}

/**
 * Plano que está valendo hoje. Plano vencido (ate < hoje), desconhecido ou ausente vale como 'nenhum'.
 * Antes do início (hoje < desde: o relógio do aparelho voltou para antes da liberação) o plano ainda não existia:
 * também vale como 'nenhum' (sem isso, o dia de antes caía no ciclo 1 e escapava da conta do limite).
 * Assinatura sem "ate" (formato antigo ou sem prazo) vale enquanto existir.
 * @param {{plano?: string, desde?: string|null, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local 'AAAA-MM-DD'
 * @returns {'nenhum'|'obra'|'inicial'|'maior'}
 */
export function planoVigente(assinatura, hoje) {
  const plano = assinatura && assinatura.plano;
  if (!ehPlano(plano)) return 'nenhum';
  if (ehDia(assinatura.ate) && ehDia(hoje) && assinatura.ate < hoje) return 'nenhum';
  if (ehDia(assinatura.desde) && ehDia(hoje) && hoje < assinatura.desde) return 'nenhum';
  return plano;
}

/**
 * Último dia de validade de um plano liberado em "desde": o mensal vale 30 dias, o anual 365.
 * @param {string} desde dia local da liberação
 * @param {'mensal'|'anual'} periodo
 * @returns {string|null}
 */
export function fimDoPlano(desde, periodo) {
  if (!ehDia(desde) || !Object.hasOwn(DIAS_DO_PERIODO, periodo)) return null;
  return somarDias(desde, DIAS_DO_PERIODO[periodo]);
}

/** A conta tem assinatura valendo hoje? */
export function ehAssinante(conta, hoje) {
  return planoVigente(conta && conta.assinatura, hoje) !== 'nenhum';
}

/** Quantos ciclos tem um pedido de plano do período: 1 no mensal, 12 no anual. */
export function ciclosDoPeriodo(periodo) {
  return Object.hasOwn(DIAS_DO_PERIODO, periodo) ? Math.max(1, Math.floor(DIAS_DO_PERIODO[periodo] / DIAS_DO_CICLO)) : 0;
}

/**
 * Os trechos da assinatura, do mais velho para o mais novo: um por pedido de plano liberado (cada um com os seus
 * ciclos de 30 dias, contados do `pedido.inicio` gravado no crédito do ciclo 1, que é a mesma base do crédito dos
 * ciclos). O trecho vai até o dia antes do começo do pedido seguinte; o último, até o fim do plano.
 * Sem os créditos (extrato que não veio, assinatura gravada à mão), um trecho só: de `desde` até `ate`.
 * @returns {{inicio: string, fim: string|null, total: number|null}[]}
 */
function trechosDaAssinatura(assinatura, movimentos, ate) {
  const desde = assinatura.desde;
  const doMovimento = Array.isArray(movimentos) ? pedidosDaAssinatura(assinatura, movimentos).reverse() : [];
  const pedidos = doMovimento
    .map((m) => ({ inicio: m.pedido.inicio, total: ciclosDoPeriodo(m.pedido.periodo) || null }))
    .filter((p) => !ate || p.inicio <= ate)
    .sort((a, b) => a.inicio.localeCompare(b.inicio));
  // Sem pedido no extrato, ou com um buraco antes do primeiro: os dias desde o início contam do jeito antigo.
  if (!pedidos.length || pedidos[0].inicio > desde) {
    const fimDoBuraco = pedidos.length ? somarDias(pedidos[0].inicio, -1) : ate;
    const total = fimDoBuraco ? Math.max(1, Math.floor(diasEntre(desde, fimDoBuraco) / DIAS_DO_CICLO)) : null;
    pedidos.unshift({ inicio: desde, total });
  }
  return pedidos.map((p, i) => ({ ...p, fim: i + 1 < pedidos.length ? somarDias(pedidos[i + 1].inicio, -1) : ate }));
}

/**
 * Em que ciclo do plano estamos hoje.
 * Cada pedido de plano (cada liberação) tem os seus ciclos de 30 dias, contados do dia em que ele começa: o dia 0 até
 * o 29 é o ciclo 1, o dia 30 começa o ciclo 2, e assim por diante; o último ciclo do pedido vai até o fim dele (no
 * anual, o ciclo 12 vai do dia 330 ao dia 365; no mensal, o ciclo 1 vai até o dia 30). Renovar antes do fim põe um
 * pedido novo depois do atual: ele começa no dia seguinte ao fim do atual, com os seus próprios ciclos ("Ciclo 1 de 12"
 * de novo), no mesmo passo dos Tijolos do app do plano (creditosPendentesDoPlano usa a mesma base).
 * Com o extrato, o ciclo nunca volta para trás: se já há gasto deste plano gravado num ciclo mais novo (o relógio do
 * aparelho voltou), vale esse ciclo, e o relógio que volta não reabre o limite de um ciclo que já passou.
 * Antes do início do plano e depois do fim: null (o plano não vale; veja planoVigente).
 * @param {{plano?: string, desde?: string, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local
 * @param {object[]|null} [movimentos] extrato da conta (os créditos do ciclo 1 de cada pedido e os gastos do plano);
 *   sem ele, os ciclos contam de `assinatura.desde`, como um pedido só
 * @returns {{plano: 'obra'|'inicial'|'maior', numero: number, total: number|null, inicio: string, fim: string|null,
 *   renovaEm: string|null, ultimo: boolean, valeAte: string|null}|null} null sem plano valendo hoje.
 *   renovaEm: o dia em que o ciclo seguinte começa (o limite renova e entram os Tijolos do app do ciclo); null no
 *   último ciclo do plano, que não tem seguinte: nada renova sozinho, o plano acaba. valeAte: o último dia do plano.
 *   ultimo: é o último ciclo do plano (não há outro ciclo nem pedido depois dele). total: quantos ciclos tem o pedido
 *   deste ciclo (null sem prazo gravado).
 */
export function cicloDoPlano(assinatura, hoje, movimentos = null) {
  const plano = planoVigente(assinatura, hoje);
  if (plano === 'nenhum' || !ehDia(hoje) || !ehDia(assinatura.desde)) return null;
  const desde = assinatura.desde;
  const ate = ehDia(assinatura.ate) && assinatura.ate >= desde ? assinatura.ate : null;
  // O maior ciclo em que este plano já gastou (relógio que volta não volta o ciclo do limite).
  let dia = hoje;
  for (const m of Array.isArray(movimentos) ? movimentos : []) {
    if (!m || m.removido || m.tipo !== 'gasto' || m.plano !== plano || !ehDia(m.cicloInicio)) continue;
    if (m.cicloInicio > dia && m.cicloInicio >= desde && (!ate || m.cicloInicio <= ate)) dia = m.cicloInicio;
  }
  const trechos = trechosDaAssinatura(assinatura, movimentos, ate);
  let i = trechos.length - 1;
  while (i > 0 && trechos[i].inicio > dia) i -= 1;
  const t = trechos[i];
  let numero = Math.floor(Math.max(0, diasEntre(t.inicio, dia)) / DIAS_DO_CICLO) + 1;
  if (t.total !== null && numero > t.total) numero = t.total;
  const inicio = somarDias(t.inicio, (numero - 1) * DIAS_DO_CICLO);
  const ultimoDoTrecho = t.total !== null && numero === t.total;
  let fim = ultimoDoTrecho && t.fim ? t.fim : somarDias(inicio, DIAS_DO_CICLO - 1);
  if (t.fim && fim > t.fim) fim = t.fim;
  const ultimo = Boolean(ate) && (fim === ate || (ultimoDoTrecho && i === trechos.length - 1));
  return {
    plano, numero, total: t.total, inicio, fim, renovaEm: ultimo ? null : somarDias(fim, 1), ultimo, valeAte: ate,
  };
}

/** Limite por ciclo que o plano dá para a ação, ou null se o plano não limita essa ação. */
export function limiteDoPlano(acao, plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  const limites = linha && linha.limites && typeof linha.limites === 'object' ? linha.limites : null;
  return limites && Object.hasOwn(limites, acao) && ehNumero(limites[acao]) ? Math.round(limites[acao]) : null;
}

// Quantas vezes a ação já saiu dentro do plano neste ciclo. `usoNoCiclo` é o nome de agora; `usoNoMes` e
// `plantas3dNoMes` são os nomes antigos e valem igual: também contam por ciclo (quem chama passa a conta do ciclo).
function usados(acao, quem) {
  for (const chave of ['usoNoCiclo', 'usoNoMes']) {
    const uso = quem && quem[chave] && typeof quem[chave] === 'object' && Object.hasOwn(quem[chave], acao) ? quem[chave][acao] : undefined;
    if (uso !== undefined) return inteiro(uso);
  }
  if (acao !== 'planta3d' || !quem) return 0;
  return inteiro(quem.plantas3dNoCiclo !== undefined ? quem.plantas3dNoCiclo : quem.plantas3dNoMes);
}

/**
 * O assinante já chegou ao limite do plano para esta ação neste ciclo? (Quem não assina não tem limite: paga sempre.)
 * @returns {boolean}
 */
export function noLimiteDoPlano(acao, quem, tabela) {
  const plano = quem && quem.plano;
  if (!ehPlano(plano)) return false;
  const limite = limiteDoPlano(acao, plano, tabela);
  return limite !== null && usados(acao, quem) >= limite;
}

/** Quantas plantas 3D o plano inclui por ciclo, sem gastar Tijolos do app. Plano sem esse número (ou 'nenhum'): zero. */
export function plantasDoPlano(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  return inteiro(linha && linha.plantas3d);
}

/**
 * Esta planta 3D ainda é uma das incluídas no plano neste ciclo?
 * @param {string} acao
 * @param {{plano?: string, usoNoCiclo?: Record<string, number>, plantas3dNoCiclo?: number}} quem
 * @returns {boolean}
 */
export function inclusaNoPlano(acao, quem, tabela) {
  if (acao !== 'planta3d') return false;
  return usados(acao, quem) < plantasDoPlano(quem && quem.plano, tabela);
}

/**
 * O plano conta os usos desta ação no ciclo (porque tem limite para ela, ou porque inclui algumas)?
 * Quando conta, até o uso sem custo vai para o extrato: é por ele que o app sabe quantos já saíram no ciclo.
 * @returns {boolean}
 */
export function contaUsoNoPlano(acao, plano, tabela) {
  if (!ehPlano(plano)) return false;
  return limiteDoPlano(acao, plano, tabela) !== null || (acao === 'planta3d' && plantasDoPlano(plano, tabela) > 0);
}

/**
 * Quantos Tijolos do app a ação custa.
 * - Quem não assina paga `custo`.
 * - Quem assina ('inicial' ou 'maior', já conferido com planoVigente) paga `custoAssinante`, até o limite por ciclo
 *   que o plano dá para a ação; do limite em diante, paga o `custo` de quem não assina.
 * - Planta 3D: as que o plano inclui por ciclo (`plantas3d`) não gastam nada; depois delas, vale a regra de cima.
 * Ação que custa e não tem número na tabela dá ERRO: tabela com defeito não pode virar "tudo de graça".
 * @param {string} acao id da ação (ACOES_QUE_CUSTAM). Qualquer outra ação custa zero.
 * @param {{plano?: string, usoNoCiclo?: Record<string, number>, plantas3dNoCiclo?: number}} quem
 *        plano: o que vale hoje na conta do titular; usoNoCiclo: quantas vezes cada ação já saiu dentro do plano
 *        neste ciclo; plantas3dNoCiclo: o mesmo, só para a planta 3D (vale se usoNoCiclo não trouxer).
 *        Os nomes antigos usoNoMes e plantas3dNoMes valem igual (e também são a conta do ciclo).
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @returns {number}
 */
export function custo(acao, quem, tabela) {
  if (!ACOES_QUE_CUSTAM.includes(acao)) return 0;
  const linha = tabela && tabela.acoes && Object.hasOwn(tabela.acoes, acao) ? tabela.acoes[acao] : null;
  if (!linha || !ehNumero(linha.custo)) throw new Error(`tabela de Tijolos sem o custo da ação "${acao}"`);
  const plano = quem && quem.plano;
  if (!ehPlano(plano) || noLimiteDoPlano(acao, quem, tabela)) return Math.round(linha.custo);
  if (!ehNumero(linha.custoAssinante)) throw new Error(`tabela de Tijolos sem o custo de assinante da ação "${acao}"`);
  if (inclusaNoPlano(acao, quem, tabela)) return 0;
  return Math.round(linha.custoAssinante);
}

/**
 * O assinante paga esta ação porque o que o plano dava no ciclo acabou: passou do limite da ação, ou já usou as
 * plantas 3D incluídas. Plano que não limita nem inclui a ação nunca cai aqui.
 * @returns {boolean}
 */
export function acabouOQueOPlanoDa(acao, quem, tabela) {
  if (noLimiteDoPlano(acao, quem, tabela)) return true;
  const plano = quem && quem.plano;
  return acao === 'planta3d' && plantasDoPlano(plano, tabela) > 0 && !inclusaNoPlano(acao, quem, tabela);
}

/**
 * Diz se o saldo cobre a ação. Ação sem custo passa sempre, com qualquer saldo.
 * @returns {{ok: boolean, custo: number, falta: number, limite: boolean}}
 *   limite: true quando o assinante paga porque chegou ao limite do plano no ciclo (ou já usou as plantas 3D incluídas).
 */
export function podeGastar(saldoAtual, acao, quem, tabela) {
  const valor = custo(acao, quem, tabela);
  const tem = Math.max(0, Math.round(Number(saldoAtual) || 0));
  const falta = Math.max(0, valor - tem);
  return { ok: valor === 0 || falta === 0, custo: valor, falta, limite: valor > 0 && acabouOQueOPlanoDa(acao, quem, tabela) };
}

/**
 * A ação gasta metade do saldo ou mais? Então a porta pergunta antes ("Vai usar N dos seus S Tijolos do app").
 * Ação sem custo nunca pergunta.
 * @param {number} custoDaAcao
 * @param {number} saldoAtual
 * @returns {boolean}
 */
export function pedeConfirmacao(custoDaAcao, saldoAtual) {
  const c = Math.round(Number(custoDaAcao) || 0);
  const s = Math.round(Number(saldoAtual) || 0);
  // c ≥ metade de s, sem escrever número: c ≥ s − c.
  return c > 0 && c >= s - c;
}

/**
 * Pergunta da confirmação de gasto grande ("Vai usar N dos seus S Tijolos do app").
 * O convidado não vê nada do saldo do titular: a pergunta dele diz só quanto a ação usa e de quem (a porta pergunta
 * ao convidado em TODA ação que custa, para que nem o aparecer da pergunta conte algo do saldo).
 * @param {{custo: number, saldo: number, convidado?: boolean}} o
 * @returns {{titulo: string, texto: string, sim: string, nao: string}}
 */
export function confirmacaoDeGasto(o) {
  const c = Math.round(Number(o && o.custo) || 0);
  const s = Math.round(Number(o && o.saldo) || 0);
  if (o && o.convidado) {
    return { titulo: `Esta ação usa ${tijolosDoApp(c)} do titular da obra`, texto: 'Quem paga é o titular da obra. Quer continuar?', sim: 'Usar', nao: 'Agora não' };
  }
  return { titulo: `Vai usar ${c} dos seus ${tijolosDoApp(s)}`, texto: 'É metade do seu saldo ou mais. Quer continuar?', sim: 'Usar', nao: 'Agora não' };
}

/**
 * Pergunta de quando o assinante passou do limite do plano no ciclo e o saldo cobre a ação: a ação passa a custar
 * Tijolos do app, e a pessoa decide antes ("Você chegou ao limite do plano. Renova em 24/01. Esta ação vai usar N dos
 * seus S Tijolos do app."). No último ciclo do plano, no lugar do "Renova em", "O plano vale até DD/MM e não renova
 * sozinho." O convidado não vê o saldo do titular.
 * @param {{custo: number, saldo: number, convidado?: boolean, ciclo?: object|null}} o ciclo: o que cicloDoPlano devolveu
 * @returns {{titulo: string, texto: string, sim: string, nao: string}}
 */
export function confirmacaoDoLimite(o) {
  const c = Math.round(Number(o && o.custo) || 0);
  const s = Math.round(Number(o && o.saldo) || 0);
  const convidado = !!(o && o.convidado);
  const fim = textoDoFimDoCiclo(o && o.ciclo, { convidado });
  const uso = convidado ? `Esta ação usa ${tijolosDoApp(c)} do titular da obra. Quer continuar?` : `Esta ação vai usar ${c} dos seus ${tijolosDoApp(s)}.`;
  return {
    titulo: convidado ? 'O plano do titular chegou ao limite' : 'Você chegou ao limite do plano',
    texto: [fim, uso].filter(Boolean).join(' '),
    sim: 'Usar',
    nao: 'Agora não',
  };
}

/**
 * Soma os movimentos do extrato de uma conta. É sempre a soma, sem corte: o saldo não fica negativo porque o gasto
 * só é gravado quando o saldo cobre (permissoes.gastar confere e grava na mesma transação). Se mesmo assim a soma
 * der menos que zero (extrato mexido, defeito), o número aparece como é e sai um erro no console: esconder
 * a diferença faria a próxima compra "sumir" com parte dos Tijolos.
 */
export function saldo(movimentos) {
  let total = 0;
  for (const m of movimentos || []) {
    if (m && !m.removido) total += Math.round(Number(m.quantidade) || 0);
  }
  if (total < 0) console.error(`Tijolos: a soma do extrato deu ${total}. O saldo nunca deveria ficar negativo.`);
  return total;
}

// ───────────────────────── Tijolos do app do mês: lotes que vencem ─────────────────────────

function quantidadeDe(m) {
  return Math.round(Number(m && m.quantidade) || 0);
}

/** O crédito é um lote do mês (tem `vence`): os grátis do mês e os do plano que não acumula. */
function ehLoteDoMes(m) {
  return (m.tipo === 'gratis' || m.tipo === 'plano') && ehDia(m.vence) && quantidadeDe(m) > 0;
}

// Ordem dos movimentos gravados no mesmo instante (relógio parado, ou gravados juntos): primeiro os créditos, depois
// os vencimentos, depois o que sai e por fim as devoluções.
const ORDEM_NO_MESMO_INSTANTE = Object.freeze(['credito', 'vencimento', 'saida', 'devolucao']);

function vezNoInstante(m) {
  if (m.tipo === 'vencimento') return ORDEM_NO_MESMO_INSTANTE.indexOf('vencimento');
  if (quantidadeDe(m) < 0) return ORDEM_NO_MESMO_INSTANTE.indexOf('saida');
  if (m.estornoDe) return ORDEM_NO_MESMO_INSTANTE.indexOf('devolucao');
  return ORDEM_NO_MESMO_INSTANTE.indexOf('credito');
}

function emOrdemDeVencimento(a, b) {
  return a.vence.localeCompare(b.vence) || String(a.criadoEm).localeCompare(String(b.criadoEm)) || a.id.localeCompare(b.id);
}

/**
 * Refaz o extrato em ordem e diz quanto sobra de cada lote de Tijolos do app do mês (os grátis e os do plano que não
 * acumula). Regras:
 * - cada gasto (e acerto para menos) usa primeiro os lotes do mês que ainda valiam no dia dele (o que vence antes
 *   primeiro) e depois os comprados;
 * - o vencimento ('vencimento', com `venceuDe`) zera o lote;
 * - a devolução de um gasto (`estornoDe`) volta para os lotes de onde ele saiu, se eles ainda valem no dia da
 *   devolução; o resto fica com os comprados;
 * - todo o resto que entra (avulsos, boas-vindas de antes, planos antigos, acertos) é comprado: não vence.
 * Relógio parado ou fora de ordem: no mesmo instante, créditos antes de vencimentos, vencimentos antes do que sai e
 * devoluções por último; vencimento que aparece antes do crédito dele (ou devolução antes do gasto) espera por ele.
 * @param {object[]} movimentos extrato da conta (qualquer ordem)
 * @param {(instante: string) => string} [diaDe] dia local de um instante (js/tempo.js: diaLocal). Sem ele, o gasto
 *   usa qualquer lote que ainda não venceu no extrato.
 * @returns {{lotes: {id: string, alvo: string|null, tipo: 'gratis'|'plano', quantidade: number, resto: number,
 *   vence: string, venceu: boolean, plano: string|null, ciclo: number|null, criadoEm: string}[],
 *   usoDoGasto: Map<string, {lote: string|null, quantidade: number}[]>}}
 *   venceu: o vencimento já está no extrato; usoDoGasto: de onde saiu cada gasto (lote null: dos comprados).
 */
export function lotesDoMes(movimentos, diaDe = null) {
  const vivos = (movimentos || []).filter((m) => m && !m.removido);
  const ordem = [...vivos].sort((a, b) => String(a.criadoEm || '').localeCompare(String(b.criadoEm || ''))
    || vezNoInstante(a) - vezNoInstante(b) || String(a.id || '').localeCompare(String(b.id || '')));
  const diaDoMovimento = (m) => (typeof diaDe === 'function' ? diaDe(m.criadoEm) : null);
  const lotes = new Map();
  const vencidosAntes = new Set();
  const usoDoGasto = new Map();
  const devolucoesEsperando = new Map();
  const devolver = (gastoId, valor, dia) => {
    let falta = valor;
    for (const parte of usoDoGasto.get(gastoId) || []) {
      if (falta <= 0) break;
      const lote = parte.lote ? lotes.get(parte.lote) : null;
      if (!lote || lote.venceu || (ehDia(dia) && lote.vence < dia)) continue;
      const volta = Math.min(falta, parte.quantidade);
      lote.resto += volta;
      falta -= volta;
    }
  };
  for (const m of ordem) {
    const q = quantidadeDe(m);
    if (ehLoteDoMes(m)) {
      const venceu = vencidosAntes.has(m.id);
      lotes.set(m.id, {
        id: m.id,
        alvo: m.alvo || null,
        tipo: m.tipo,
        quantidade: q,
        resto: venceu ? 0 : q,
        vence: m.vence,
        venceu,
        plano: m.tipo === 'plano' && m.pedido ? m.pedido.item || null : null,
        ciclo: Number.isInteger(m.ciclo) ? m.ciclo : null,
        criadoEm: m.criadoEm,
      });
    } else if (m.tipo === 'vencimento') {
      const lote = lotes.get(m.venceuDe);
      if (lote) {
        lote.resto = 0;
        lote.venceu = true;
      } else if (m.venceuDe) {
        vencidosAntes.add(m.venceuDe);
      }
    } else if (q < 0) {
      const dia = diaDoMovimento(m);
      const abertos = [...lotes.values()].filter((l) => !l.venceu && l.resto > 0 && (!ehDia(dia) || l.vence >= dia)).sort(emOrdemDeVencimento);
      let falta = -q;
      const partes = [];
      for (const lote of abertos) {
        if (falta <= 0) break;
        const sai = Math.min(falta, lote.resto);
        lote.resto -= sai;
        falta -= sai;
        partes.push({ lote: lote.id, quantidade: sai });
      }
      if (falta > 0) partes.push({ lote: null, quantidade: falta });
      usoDoGasto.set(m.id, partes);
      for (const espera of devolucoesEsperando.get(m.id) || []) devolver(m.id, espera.valor, espera.dia);
      devolucoesEsperando.delete(m.id);
    } else if (q > 0 && m.estornoDe) {
      const dia = diaDoMovimento(m);
      if (usoDoGasto.has(m.estornoDe)) devolver(m.estornoDe, q, dia);
      else devolucoesEsperando.set(m.estornoDe, [...(devolucoesEsperando.get(m.estornoDe) || []), { valor: q, dia }]);
    }
  }
  return { lotes: [...lotes.values()], usoDoGasto };
}

/**
 * O saldo dividido em "do mês" e "comprados". O total continua sendo a soma do extrato.
 * - doMes: o que sobra dos lotes do mês que valem hoje (vence ≥ hoje);
 * - aVencer: o que sobra dos lotes cujo fim já passou, mas o vencimento ainda não foi gravado (renovacaoDoMes grava);
 *   esses Tijolos do app já não podem ser usados;
 * - usavel: o que dá para usar hoje (total − aVencer);
 * - comprados: o resto (avulsos, boas-vindas de antes, planos antigos): nunca vencem.
 * @param {object[]} movimentos extrato da conta
 * @param {string} hoje dia local
 * @param {(instante: string) => string} [diaDe] veja lotesDoMes
 * @returns {{total: number, usavel: number, doMes: number, comprados: number, aVencer: number,
 *   lotes: {id: string, tipo: string, resto: number, vence: string, plano: string|null}[]}} lotes: os que valem hoje,
 *   do que vence antes para o que vence depois
 */
export function separarSaldo(movimentos, hoje, diaDe = null) {
  let total = 0;
  for (const m of movimentos || []) {
    if (m && !m.removido) total += quantidadeDe(m);
  }
  const abertos = lotesDoMes(movimentos, diaDe).lotes.filter((l) => !l.venceu && l.resto > 0);
  const valendo = abertos.filter((l) => !ehDia(hoje) || l.vence >= hoje).sort(emOrdemDeVencimento);
  const aVencer = abertos.filter((l) => ehDia(hoje) && l.vence < hoje).reduce((soma, l) => soma + l.resto, 0);
  const usavel = total - aVencer;
  const doMes = Math.max(0, Math.min(valendo.reduce((soma, l) => soma + l.resto, 0), usavel));
  return {
    total,
    usavel,
    doMes,
    comprados: Math.max(0, usavel - doMes),
    aVencer,
    lotes: valendo.map((l) => ({ id: l.id, tipo: l.tipo, resto: l.resto, vence: l.vence, plano: l.plano })),
  };
}

/** Chave do vencimento de um lote: 'vencimento/<chave do crédito>' (um vencimento por lote, nunca repete). */
export function alvoDoVencimento(lote) {
  return `vencimento/${(lote && (lote.alvo || lote.id)) || ''}`;
}

/** Id do movimento de vencimento de um lote (sai do id do crédito: duas abas gravam o MESMO movimento). */
export function idDoVencimento(loteId) {
  return `venc${loteId}`;
}

/** "Venceram 15 Tijolos do app do mês" (o texto do vencimento no extrato). */
export function textoDoVencimento(n) {
  const q = Math.abs(Math.round(Number(n) || 0));
  return q === 1 ? 'Venceu 1 Tijolo do app do mês' : `Venceram ${q} Tijolos do app do mês`;
}

/**
 * Os lotes do mês cujo fim já passou e que ainda têm o que vencer: um vencimento por lote, com o que sobrou dele.
 * Lote que acabou zerado não gera vencimento (nada vence).
 * @returns {{tipo: 'vencimento', id: string, alvo: string, venceuDe: string, quantidade: number, vence: string}[]}
 *   quantidade: negativa (o que sai do saldo)
 */
export function vencimentosPendentes(movimentos, hoje, diaDe = null) {
  if (!ehDia(hoje)) return [];
  return lotesDoMes(movimentos, diaDe).lotes
    .filter((l) => !l.venceu && l.resto > 0 && l.vence < hoje)
    .sort(emOrdemDeVencimento)
    .map((l) => ({ tipo: 'vencimento', id: idDoVencimento(l.id), alvo: alvoDoVencimento(l), venceuDe: l.id, quantidade: -l.resto, vence: l.vence }));
}

/**
 * Quanto volta quando um gasto é devolvido hoje: o que saiu dos comprados e dos lotes do mês que ainda valem hoje. O
 * que saiu de um lote que já venceu (ou cujo fim já passou) não volta: os Tijolos do app do mês não acumulam.
 * Gasto que não está no extrato: volta tudo.
 * @param {object[]} movimentos extrato da conta
 * @param {object} gasto o movimento do gasto
 * @param {string} hoje dia local
 * @param {(instante: string) => string} [diaDe]
 * @returns {number}
 */
export function quantoDevolver(movimentos, gasto, hoje, diaDe = null) {
  const valor = Math.abs(quantidadeDe(gasto));
  const { lotes, usoDoGasto } = lotesDoMes(movimentos, diaDe);
  const partes = gasto && usoDoGasto.get(gasto.id);
  if (!partes) return valor;
  const porId = new Map(lotes.map((l) => [l.id, l]));
  let volta = 0;
  for (const parte of partes) {
    const lote = parte.lote ? porId.get(parte.lote) : null;
    if (!parte.lote || (lote && !lote.venceu && (!ehDia(hoje) || lote.vence >= hoje))) volta += parte.quantidade;
  }
  return Math.min(valor, volta);
}

/**
 * Ciclo grátis de hoje: 30 dias contados do dia em que a conta foi criada (o dia 0 até o 29 é o ciclo 1, o dia 30
 * começa o ciclo 2…). Sem o dia da conta (ou com ele depois de hoje: relógio voltado), conta de hoje.
 * @param {string|null} diaDaConta dia local em que a conta foi criada
 * @param {string} hoje dia local
 * @returns {{numero: number, inicio: string, fim: string, renovaEm: string}|null}
 */
export function cicloGratis(diaDaConta, hoje) {
  if (!ehDia(hoje)) return null;
  const base = ehDia(diaDaConta) && diaDaConta <= hoje ? diaDaConta : hoje;
  const numero = Math.floor(diasEntre(base, hoje) / DIAS_DO_CICLO) + 1;
  const inicio = somarDias(base, (numero - 1) * DIAS_DO_CICLO);
  const fim = somarDias(inicio, DIAS_DO_CICLO - 1);
  return { numero, inicio, fim, renovaEm: somarDias(fim, 1) };
}

/** Chave do crédito grátis de um ciclo: 'gratis/ciclo/<n>' (um por ciclo, nunca repete). */
export function alvoDoGratis(ciclo) {
  return `gratis/ciclo/${ciclo}`;
}

/** Id do movimento do crédito grátis de um ciclo (sai da conta e do ciclo: duas abas gravam o MESMO movimento). */
export function idDoGratis(contaId, ciclo) {
  return `gratis${contaId}c${ciclo}`;
}

/** Texto do extrato para o crédito grátis do mês. */
export const TEXTO_DO_GRATIS = 'Tijolos do app do mês (grátis)';

/**
 * O crédito grátis do ciclo de hoje, se ele ainda não entrou: só para quem não tem plano valendo hoje (quem tem plano
 * recebe os Tijolos do app do plano no lugar, não os dois). Vale até o fim do ciclo grátis (`vence`).
 * @returns {{tipo: 'gratis', alvo: string, ciclo: number, inicio: string, vence: string, quantidade: number}|null}
 */
export function creditoGratisPendente(assinatura, movimentos, hoje, tabela, diaDaConta) {
  const quantidade = tijolosGratisPorMes(tabela);
  if (!quantidade || !ehDia(hoje) || planoVigente(assinatura, hoje) !== 'nenhum') return null;
  const ciclo = cicloGratis(diaDaConta, hoje);
  const alvo = alvoDoGratis(ciclo.numero);
  if ((movimentos || []).some((m) => m && !m.removido && m.tipo === 'gratis' && m.alvo === alvo)) return null;
  return { tipo: 'gratis', alvo, ciclo: ciclo.numero, inicio: ciclo.inicio, vence: ciclo.fim, quantidade };
}

/**
 * O dia em que a conta foi criada, para contar o ciclo grátis: o `criadoEm` da conta; sem ele, o começo do primeiro
 * ciclo grátis gravado; sem ele, o dia do movimento mais antigo; sem nada, null (conta de hoje).
 * @param {object|null} conta documento da conta
 * @param {object[]} movimentos extrato da conta
 * @param {(instante: string) => string} diaDe
 * @returns {string|null}
 */
export function diaDaContaDe(conta, movimentos, diaDe) {
  const deInstante = (instante) => (instante && typeof diaDe === 'function' ? diaDe(instante) : null);
  const daConta = deInstante(conta && conta.criadoEm);
  if (ehDia(daConta)) return daConta;
  const vivos = (movimentos || []).filter((m) => m && !m.removido);
  const gratis = vivos.filter((m) => m.tipo === 'gratis' && ehDia(m.cicloInicio)).map((m) => m.cicloInicio).sort();
  if (gratis.length) return gratis[0];
  const dias = vivos.map((m) => deInstante(m.criadoEm)).filter(ehDia).sort();
  return dias.length ? dias[0] : null;
}

/**
 * O que falta gravar no extrato hoje para os Tijolos do app do mês ficarem certos, na ordem de gravar:
 * 1. os vencimentos dos lotes cujo fim já passou (vencimentosPendentes);
 * 2. os créditos dos ciclos do plano que já começaram e faltam (creditosPendentesDoPlano; no plano que não acumula,
 *    só o ciclo de hoje);
 * 3. o crédito grátis do ciclo de hoje, para quem não tem plano valendo (creditoGratisPendente).
 * Cada item tem a sua chave (`alvo`) e um id fixo: gravar duas vezes (duas abas, abrir duas vezes) não repete nada.
 * @param {{assinatura?: object|null, movimentos?: object[], hoje: string, tabela: object, diaDaConta?: string|null,
 *   diaDe?: (instante: string) => string, comConta?: boolean}} o comConta: false quando a conta não está neste
 *   aparelho: só os vencimentos (sem a conta, não dá para saber o plano nem o dia em que ela foi criada)
 * @returns {object[]} itens com `tipo` ('vencimento'|'plano'|'gratis'), `alvo` e `quantidade`
 */
export function renovacaoDoMes(o) {
  const {
    assinatura = null, movimentos = [], hoje, tabela, diaDaConta = null, diaDe = null, comConta = true,
  } = o || {};
  if (!ehDia(hoje)) return [];
  const lista = vencimentosPendentes(movimentos, hoje, diaDe);
  if (!comConta) return lista;
  for (const p of creditosPendentesDoPlano(assinatura, movimentos, hoje, tabela)) lista.push({ ...p, tipo: 'plano' });
  const gratis = creditoGratisPendente(assinatura, movimentos, hoje, tabela, diaDaConta);
  if (gratis) lista.push(gratis);
  return lista;
}

/** Assinatura curta do que renovacaoDoMes devolveu (chave e quantidade de cada item), para conferir na transação. */
export function chaveDaRenovacao(lista) {
  return (lista || []).map((p) => `${p.tipo}:${p.alvo}:${p.quantidade}`).join('|');
}

/**
 * Os movimentos do extrato que gravam o que renovacaoDoMes devolveu. Não grava nada.
 * @param {object[]} lista o que renovacaoDoMes devolveu
 * @param {string} contaId
 * @param {string} criadoEm instante da gravação (js/tempo.js: agora)
 * @param {object} tabela
 * @returns {object[]}
 */
export function movimentosDaRenovacao(lista, contaId, criadoEm, tabela) {
  return (lista || []).map((p) => {
    if (p.tipo === 'vencimento') {
      return movimento({
        id: p.id, conta: contaId, tipo: 'vencimento', quantidade: p.quantidade, motivo: textoDoVencimento(p.quantidade), alvo: p.alvo, venceuDe: p.venceuDe, criadoEm,
      });
    }
    if (p.tipo === 'gratis') {
      return movimento({
        id: idDoGratis(contaId, p.ciclo), conta: contaId, tipo: 'gratis', quantidade: p.quantidade, motivo: TEXTO_DO_GRATIS, alvo: p.alvo, ciclo: p.ciclo, cicloInicio: p.inicio, vence: p.vence, criadoEm,
      });
    }
    const nome = (planoDaTabela(p.plano, tabela) || {}).nome || p.plano;
    return movimento({
      id: p.id,
      conta: contaId,
      tipo: 'plano',
      quantidade: p.quantidade,
      // O valor do plano foi pago na liberação (ciclo 1): os ciclos seguintes não repetem o preço.
      pedido: { tipo: 'plano', item: p.plano, preco: null, periodo: p.periodo },
      motivo: motivoDoCreditoDoPlano(nome, p.ciclo, p.total),
      alvo: p.alvo,
      ciclo: p.ciclo,
      vence: p.vence,
      criadoEm,
    });
  });
}

/** "Do mês: 35 · renovam em 05/01, não acumulam"; com dois lotes, "Do mês: 135 · 35 até 04/01 e 100 até 05/02, não acumulam". */
export function textoDoSaldoDoMes(separado, renovaEm = null) {
  const n = inteiro(separado && separado.doMes);
  const lotes = (separado && Array.isArray(separado.lotes) ? separado.lotes : []).filter((l) => inteiro(l.resto) > 0);
  if (lotes.length > 1) {
    const partes = lotes.map((l) => `${inteiro(l.resto)} até ${formatarDiaCurto(l.vence)}`);
    return `Do mês: ${n} · ${partes.slice(0, -1).join(', ')} e ${partes[partes.length - 1]}, não acumulam`;
  }
  const dia = lotes.length ? somarDias(lotes[0].vence, 1) : renovaEm;
  return ehDia(dia) ? `Do mês: ${n} · renovam em ${formatarDiaCurto(dia)}, não acumulam` : `Do mês: ${n} · não acumulam`;
}

/** "Comprados: 100 · não vencem". */
export function textoDoSaldoComprado(separado) {
  return `Comprados: ${inteiro(separado && separado.comprados)} · não vencem`;
}

/**
 * O gasto entra na conta deste ciclo? Pelo ciclo GRAVADO no gasto (`cicloInicio`, o dia em que o ciclo começou):
 * trocar o fuso do aparelho ou voltar o relógio não muda de ciclo um gasto já feito. Gasto gravado antes desse campo
 * existir: pelo dia local do `criadoEm`; no ciclo 1, também o que foi marcado com o ciclo 1 e ficou com data de antes
 * do início (relógio voltado para antes da liberação).
 */
function gastoDoCiclo(m, ciclo, diaDe) {
  if (ehDia(m.cicloInicio)) return m.cicloInicio === ciclo.inicio;
  if (typeof diaDe !== 'function') return false;
  const dia = diaDe(m.criadoEm);
  if (!ehDia(dia)) return false;
  if (dia >= ciclo.inicio && dia <= ciclo.fim) return true;
  return dia < ciclo.inicio && ciclo.numero === 1 && m.ciclo === 1;
}

/**
 * Quantas vezes cada ação saiu DENTRO do plano neste ciclo (para o limite e para as plantas incluídas): conta os
 * gastos marcados com o plano (campo `plano`, gravado por permissoes.gastar quando a conta assina) do ciclo (o
 * `cicloInicio` gravado no gasto; veja gastoDoCiclo), e desconta os que foram devolvidos. O que a pessoa fez antes de
 * assinar (sem a marca) não come o limite, nem no mesmo dia. Com `ciclo.plano`, conta só os gastos desse plano (depois
 * de trocar de plano, o que foi feito no plano anterior não come o limite do novo).
 * @param {object[]} movimentos extrato da conta
 * @param {{inicio: string, fim: string, plano?: string, numero?: number}|null} ciclo o que cicloDoPlano devolveu
 * @param {(instante: string) => string} [diaDe] devolve o dia local de um instante (js/tempo.js: diaLocal); só para os
 *   gastos gravados sem `cicloInicio`
 * @returns {Record<string, number>}
 */
export function usoNoCiclo(movimentos, ciclo, diaDe) {
  const uso = {};
  if (!ciclo || !ehDia(ciclo.inicio) || !ehDia(ciclo.fim)) return uso;
  const todos = (movimentos || []).filter((m) => m && !m.removido);
  const contados = new Set();
  for (const m of todos) {
    if (m.tipo !== 'gasto' || !m.acao || !ehPlano(m.plano)) continue;
    if (ehPlano(ciclo.plano) && m.plano !== ciclo.plano) continue;
    if (!gastoDoCiclo(m, ciclo, diaDe)) continue;
    uso[m.acao] = (uso[m.acao] || 0) + 1;
    contados.add(m.id);
  }
  // A devolução desconta o gasto que entrou na conta do ciclo, venha ela no dia que vier.
  for (const m of todos) {
    if (m.tipo !== 'ajuste' || !m.estornoDe || !contados.has(m.estornoDe) || !m.acao) continue;
    uso[m.acao] = (uso[m.acao] || 0) - 1;
  }
  for (const acao of Object.keys(uso)) uso[acao] = Math.max(0, uso[acao]);
  return uso;
}

/** As ações que dividem a mesma chave de pagamento: as duas formas de mandar a cotação; as outras, só elas. */
function acoesDaMesmaChave(acao) {
  return ACOES_DA_COTACAO.includes(acao) ? ACOES_DA_COTACAO : [acao];
}

/**
 * O gasto com esta chave ("alvo") já foi feito e não foi devolvido? Devolve o movimento, ou null.
 * É o que impede cobrar duas vezes a mesma coisa (dois toques, duas abas, tentar de novo). A cotação paga uma vez
 * só, pelo botão que for tocado primeiro: com a mesma chave, "cotacao" e "cotacaoWhatsApp" valem como a mesma.
 * @param {object[]} movimentos extrato da conta
 * @param {string} acao
 * @param {string} alvo chave do que está sendo pago, por exemplo 'cotacoes/<id>'
 */
export function gastoJaFeito(movimentos, acao, alvo) {
  if (!alvo) return null;
  const grupo = acoesDaMesmaChave(acao);
  const devolvidos = new Set((movimentos || []).filter((m) => m && !m.removido && m.tipo === 'ajuste' && m.estornoDe).map((m) => m.estornoDe));
  return (movimentos || []).find((m) => m && !m.removido && m.tipo === 'gasto' && grupo.includes(m.acao) && m.alvo === alvo && !devolvidos.has(m.id)) || null;
}

function pedidoDoMovimento(p) {
  const pedido = { tipo: p.tipo, item: p.item, preco: p.preco ?? null };
  if (PERIODOS.includes(p.periodo)) pedido.periodo = p.periodo;
  if (ehDia(p.inicio)) pedido.inicio = p.inicio;
  return pedido;
}

/**
 * Monta um movimento do extrato. Não grava nada: devolve o documento da coleção "tijolos".
 * @param {{id: string, conta: string, tipo: string, quantidade: number, criadoEm: string, obra?: string|null, acao?: string|null,
 *   liberacao?: 'senha'|null, pedido?: {tipo: 'pacote'|'plano', item: string, preco: number|null, periodo?: string, inicio?: string}|null,
 *   motivo?: string, quemNome?: string, alvo?: string, estornoDe?: string, plano?: 'obra'|'inicial'|'maior', ciclo?: number,
 *   cicloInicio?: string, vence?: string, venceuDe?: string}} m
 */
export function movimento(m) {
  if (!TIPOS_DE_MOVIMENTO.includes(m.tipo)) throw new Error(`tipo de movimento desconhecido: ${m.tipo}`);
  const pronto = {
    id: m.id,
    conta: m.conta,
    obra: m.obra || null,
    tipo: m.tipo,
    acao: m.acao || null,
    quantidade: Math.round(Number(m.quantidade) || 0),
    liberacao: m.liberacao === 'senha' ? 'senha' : null,
    pedido: m.pedido ? pedidoDoMovimento(m.pedido) : null,
    criadoEm: m.criadoEm,
  };
  if (m.motivo) pronto.motivo = String(m.motivo);
  if (m.quemNome) pronto.quemNome = String(m.quemNome);
  if (m.alvo) pronto.alvo = String(m.alvo);
  if (m.estornoDe) pronto.estornoDe = String(m.estornoDe);
  // Gasto feito dentro de um plano: o plano que valia (é por ele que o limite do ciclo conta só o que é do plano).
  if (ehPlano(m.plano)) pronto.plano = m.plano;
  if (Number.isInteger(m.ciclo) && m.ciclo > 0) pronto.ciclo = m.ciclo;
  // No gasto feito dentro do plano: o dia em que o ciclo dele começou (é por ele que o limite conta o ciclo).
  if (ehDia(m.cicloInicio)) pronto.cicloInicio = m.cicloInicio;
  // No crédito do mês (grátis ou do plano que não acumula): o último dia em que ele vale.
  if (ehDia(m.vence)) pronto.vence = m.vence;
  // No vencimento: o crédito que venceu.
  if (m.venceuDe) pronto.venceuDe = String(m.venceuDe);
  return pronto;
}

/** Texto de um movimento para o extrato: o motivo escrito, ou o nome da ação, ou o nome do tipo. */
export function textoDoMovimento(m, tabela = null) {
  if (!m) return '';
  return m.motivo || (m.tipo === 'gasto' && m.acao && ACOES_QUE_CUSTAM.includes(m.acao) && nomeDaAcao(m.acao, tabela)) || NOMES_DOS_TIPOS[m.tipo] || '';
}

/**
 * A frase de quando os Tijolos do app não cobrem a ação: "acabaram" com saldo zero, "não bastam" com saldo acima de zero.
 * @param {{saldo?: number, convidado?: boolean}} quem saldo da conta que paga; convidado: quem está na tela não é o titular
 * @returns {string}
 */
export function textoDeFalta(quem) {
  const temAlgum = Math.round(Number(quem && quem.saldo) || 0) > 0;
  if (quem && quem.convidado) return temAlgum ? 'Os Tijolos do app do titular da obra não bastam para esta ação.' : 'Os Tijolos do app do titular da obra acabaram.';
  return temAlgum ? 'Os seus Tijolos do app não bastam para esta ação.' : 'Os seus Tijolos do app acabaram.';
}

/** "Renova em 24/01." (vazio sem o dia). */
export function textoDaRenovacao(renovaEm) {
  return ehDia(renovaEm) ? `Renova em ${formatarDiaCurto(renovaEm)}.` : '';
}

/**
 * "Os Tijolos do app do mês renovam em 05/01." (vazio sem o dia): na folha de falta, para quem ganha os grátis do mês
 * ou tem o plano que não acumula saber quando entram os próximos.
 */
export function textoDaRenovacaoDoMes(dia) {
  return ehDia(dia) ? `Os Tijolos do app do mês renovam em ${formatarDiaCurto(dia)}.` : '';
}

/**
 * O que acontece no fim do ciclo, para a folha e a pergunta do limite: "Renova em 24/01." quando existe um ciclo
 * seguinte (o limite renova e entram os Tijolos do app do plano); no último ciclo do plano, que não tem seguinte,
 * "O plano vale até 09/04 e não renova sozinho." (para continuar, a pessoa renova: libera um plano de novo).
 * @param {{renovaEm?: string|null, ultimo?: boolean, valeAte?: string|null, fim?: string|null}|null} ciclo o que
 *   cicloDoPlano devolveu
 * @param {{convidado?: boolean}} [quem] convidado: o plano é do titular ("O plano do titular vale até 09/04.")
 * @returns {string} vazio sem ciclo
 */
export function textoDoFimDoCiclo(ciclo, quem = {}) {
  if (!ciclo) return '';
  if (!ciclo.ultimo && ehDia(ciclo.renovaEm)) return textoDaRenovacao(ciclo.renovaEm);
  const ate = ehDia(ciclo.valeAte) ? ciclo.valeAte : (ehDia(ciclo.fim) ? ciclo.fim : null);
  if (!ate) return '';
  return quem && quem.convidado
    ? `O plano do titular vale até ${formatarDiaCurto(ate)}.`
    : `O plano vale até ${formatarDiaCurto(ate)} e não renova sozinho.`;
}

/**
 * O que a folha de trava mostra quando a ação com custo não pode acontecer. É a mesma folha para todas as ações.
 * Saldo zero: "acabaram". Saldo que existe mas não cobre: "não bastam" (a trava vale também com saldo acima de zero).
 * No limite do plano: "Você chegou ao limite do plano. Renova em DD/MM." (no último ciclo do plano, "O plano vale até
 * DD/MM e não renova sozinho.").
 * O convidado não compra nem assina (os Tijolos do app são da conta do titular) e não vê nada do saldo do titular:
 * a folha dele se chama "Aguardando o titular", sem "Faltam N" e sem "acabaram", e não tem botões.
 * Fora do limite, para quem paga: "Os Tijolos do app do mês renovam em DD/MM." quando vem `renovaDoMes`.
 * @param {{falta: number, limite?: boolean, convidado?: boolean, saldo?: number, renovaEm?: string|null,
 *   ciclo?: object|null, renovaDoMes?: string|null}} trava o que podeGastar devolveu, mais quem está na tela, o saldo
 *   (sem o saldo, vale como zero), o ciclo do plano (cicloDoPlano; sem ele, vale `renovaEm`: o dia em que o ciclo
 *   renova) e o dia em que entram os próximos Tijolos do app do mês (permissoes: `renovaEm` do contexto)
 * @returns {{titulo: string, texto: string, botoes: Array<{id: 'comprar'|'planos', rotulo: string}>, aguardando: boolean}}
 */
export function folhaDeTrava(trava) {
  const falta = inteiro(trava && trava.falta);
  const limite = !!(trava && trava.limite);
  const convidado = !!(trava && trava.convidado);
  const quantos = falta === 1 ? 'Falta 1 Tijolo do app' : `Faltam ${falta} Tijolos do app`;
  const ciclo = trava && trava.ciclo ? trava.ciclo : { renovaEm: trava && trava.renovaEm };
  const fimDoCiclo = textoDoFimDoCiclo(ciclo, { convidado });
  const partes = [];
  let titulo;
  if (convidado) {
    titulo = TITULO_DO_CONVIDADO;
    if (limite) partes.push('O plano do titular chegou ao limite.', fimDoCiclo);
    partes.push('Esta ação usa Tijolos do app do titular da obra e ficou guardada como "aguardando o titular".');
  } else if (limite) {
    titulo = 'Você chegou ao limite do plano';
    partes.push(fimDoCiclo);
    const custa = ciclo.ultimo || !ehDia(ciclo.renovaEm) ? 'Esta ação custa Tijolos do app.' : 'Até lá, esta ação custa Tijolos do app.';
    partes.push(`${custa} ${quantos}.`);
  } else {
    titulo = quantos;
    // Sem plano (ou no plano que não acumula): quando entram os próximos Tijolos do app do mês.
    partes.push(textoDeFalta({ saldo: trava && trava.saldo }), textoDaRenovacaoDoMes(trava && trava.renovaDoMes));
  }
  partes.push('O que já está registrado continua aberto para ver.');
  return {
    titulo,
    texto: partes.filter(Boolean).join(' '),
    botoes: convidado ? [] : BOTOES_DA_TRAVA.map((b) => ({ ...b })),
    aguardando: convidado,
  };
}

/** Título da folha das ações que só ficam disponíveis depois da primeira compra. */
export const TITULO_DA_PRIMEIRA_COMPRA = 'Disponível depois da primeira compra';

/**
 * A folha das ações marcadas "só depois da primeira compra" (cotação pelo app, vídeo por IA, planta arquitetônica),
 * para quem nunca comprou Tijolos do app avulsos nem plano. Mesmo formato da folha de trava.
 * @param {{convidado?: boolean}} [quem]
 * @returns {{titulo: string, texto: string, botoes: Array<{id: 'comprar'|'planos', rotulo: string}>, aguardando: boolean}}
 */
export function folhaDaPrimeiraCompra(quem = {}) {
  const convidado = !!(quem && quem.convidado);
  const texto = convidado
    ? 'Esta ação fica disponível depois que o titular da obra comprar Tijolos do app ou um plano. Aguardando o titular. O que já está registrado continua aberto para ver.'
    : 'Esta ação fica disponível depois da sua primeira compra de Tijolos do app ou de um plano. O que já está registrado continua aberto para ver.';
  return { titulo: TITULO_DA_PRIMEIRA_COMPRA, texto, botoes: convidado ? [] : BOTOES_DA_TRAVA.map((b) => ({ ...b })), aguardando: convidado };
}

/** Segunda linha do movimento de boas-vindas (as contas criadas antes dos Tijolos do app grátis por mês). */
export const TEXTO_DAS_BOAS_VINDAS_ANTIGAS = 'Boas-vindas de antes: contam como comprados e não vencem.';

/**
 * Segunda linha do movimento no extrato: "liberado por senha" quando o crédito veio da senha de liberação; no crédito
 * do mês (grátis ou do plano que não acumula), "valem até DD/MM, não acumulam"; no movimento de boas-vindas (das
 * contas de antes), que eles contam como comprados.
 */
export function detalheDoMovimento(m, tabela = null) {
  if (!m) return '';
  const partes = [];
  if (m.liberacao === 'senha') partes.push(TEXTO_LIBERADO_POR_SENHA);
  if (ehLoteDoMes(m)) partes.push(`valem até ${formatarDiaCurto(m.vence)}, não acumulam`);
  if (m.tipo === 'boas-vindas') partes.push(TEXTO_DAS_BOAS_VINDAS_ANTIGAS);
  return partes.join(' · ');
}

/**
 * Tijolos do app de boas-vindas que as contas criadas antes ganharam uma vez (hoje toda conta ganha os grátis do mês).
 * Só para conferir backup. Tabela antiga, com `boasVindas`, vale igual.
 */
export function boasVindasAntigas(tabela) {
  return inteiro(tabela && (tabela.boasVindasAntigas ?? tabela.boasVindas));
}

/** A mensagem de boas-vindas da tabela (o que os Tijolos do app grátis do mês dão para fazer), ou ''. */
export function mensagemDeBoasVindas(tabela) {
  return tabela && typeof tabela.mensagemBoasVindas === 'string' ? tabela.mensagemBoasVindas.trim() : '';
}

/** Tijolos do app que o plano dá a cada ciclo. Plano desconhecido ou "nenhum": zero. */
export function tijolosDoPlano(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  return inteiro(linha && linha.tijolosPorMes);
}

/**
 * Quantos Tijolos do app um crédito de pedido põe na conta: os do pacote avulso, ou os do plano (por ciclo).
 * Pedido de item que não está na tabela não credita nada.
 * @param {{tipo: 'pacote'|'plano', item: string}} pedido
 * @param {object} tabela
 * @returns {number}
 */
export function creditoDoPedido(pedido, tabela) {
  if (!pedido) return 0;
  if (pedido.tipo === 'pacote') return inteiro(pacoteDaTabela(pedido.item, tabela)?.tijolos);
  if (pedido.tipo === 'plano') return tijolosDoPlano(pedido.item, tabela);
  return 0;
}

/**
 * Preço do item de um pedido, em centavos, como está na tabela (null quando a tabela não traz o valor).
 * @param {{tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'}} pedido
 */
export function precoDoPedido(pedido, tabela) {
  if (!pedido) return null;
  if (pedido.tipo === 'pacote') return pacoteDaTabela(pedido.item, tabela)?.preco ?? null;
  if (pedido.tipo === 'plano') {
    const linha = planoDaTabela(pedido.item, tabela);
    return (pedido.periodo === 'anual' ? linha?.precoAnual : linha?.preco) ?? null;
  }
  return null;
}

/**
 * O pedido é de um item que a tabela não tem (mais)? Por exemplo, Tijolos do app avulsos que saíram da tabela.
 * Só vale para pedido com tipo e item escritos; pedido sem forma de pedido não é "fora da tabela", é desconhecido.
 * @returns {boolean}
 */
export function itemForaDaTabela(pedido, tabela) {
  if (!pedido || typeof pedido !== 'object' || !TIPOS_DE_PEDIDO.includes(pedido.tipo)) return false;
  if (typeof pedido.item !== 'string' || !pedido.item) return false;
  return pedido.tipo === 'pacote' ? !pacoteDaTabela(pedido.item, tabela) : !planoAVenda(pedido.item, tabela);
}

/**
 * Pedido da loja de Tijolos do app, montado só com o que a tabela diz: o que é, quantos Tijolos do app entram e o
 * valor sugerido. Não grava nada. Item que a tabela não tem, tipo desconhecido ou período que não existe: null.
 * @param {{tipo: 'pacote'|'plano', item: string, periodo?: 'mensal'|'anual'}} escolha plano sem período vale 'mensal'
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @returns {{tipo: 'pacote'|'plano', item: string, periodo: 'mensal'|'anual'|null, rotulo: string, tijolos: number,
 *   preco: number|null, dias: number|null, ciclos: number|null, incluso: string[], pagamento: string[], sugerido: true}|null}
 *   preco: centavos (do mês ou do ano, conforme o período); tijolos: no plano, os de cada ciclo;
 *   pagamento: como o pedido pode ser pago quando o pagamento de verdade for ligado (o pacote, como a tabela diz; o
 *   plano, todos os MEIOS_DE_PAGAMENTO);
 *   dias: quantos dias o plano vale a partir da liberação; ciclos: quantos ciclos de Tijolos do app o pedido dá
 *   (os dois null no pedido de Tijolos do app avulsos).
 */
export function montarPedido(escolha, tabela) {
  if (!escolha || !TIPOS_DE_PEDIDO.includes(escolha.tipo)) return null;
  if (escolha.tipo === 'pacote') {
    const linha = pacoteDaTabela(escolha.item, tabela);
    if (!linha || !inteiro(linha.tijolos)) return null;
    const pedido = { tipo: 'pacote', item: linha.id, periodo: null };
    return {
      ...pedido,
      rotulo: String(linha.rotulo || NOMES_DOS_TIPOS.compra),
      tijolos: creditoDoPedido(pedido, tabela),
      preco: precoDoPedido(pedido, tabela),
      dias: null,
      ciclos: null,
      incluso: [],
      pagamento: pagamentoDoPacote(linha),
      sugerido: true,
    };
  }
  // Só plano à venda: plano antigo continua para quem tem, mas não se assina nem se renova.
  const linha = planoAVenda(escolha.item, tabela);
  const periodo = escolha.periodo === undefined || escolha.periodo === null ? PERIODOS[0] : escolha.periodo;
  if (!linha || !PERIODOS.includes(periodo)) return null;
  const pedido = { tipo: 'plano', item: linha.id, periodo };
  return {
    ...pedido,
    rotulo: String(linha.nome || linha.id),
    tijolos: creditoDoPedido(pedido, tabela),
    preco: precoDoPedido(pedido, tabela),
    dias: DIAS_DO_PERIODO[periodo],
    ciclos: ciclosDoPeriodo(periodo),
    incluso: Array.isArray(linha.incluso) ? linha.incluso.map(String) : [],
    pagamento: [...MEIOS_DE_PAGAMENTO],
    sugerido: true,
  };
}

/**
 * Assinatura que a conta passa a ter quando um pedido de plano é liberado: vale a partir do dia da liberação,
 * 30 dias no mensal e 365 no anual.
 * Renovar o MESMO plano enquanto ele ainda vale não perde os dias que faltavam: o prazo novo começa a contar do
 * fim do atual (o início, `desde`, continua o mesmo: é o mesmo plano, sem interrupção, e os ciclos seguem contando).
 * Outro plano, ou o mesmo já vencido: começa no dia da liberação e substitui o que havia (a tela avisa antes; veja
 * trocaDePlano). Os ciclos recomeçam do dia da liberação.
 * @param {{tipo: string, item: string, periodo?: string|null}} pedido
 * @param {string} hoje dia local da liberação
 * @param {{plano?: string, periodo?: string|null, desde?: string|null, ate?: string|null}|null} [atual] contas.assinatura de hoje
 * @returns {{plano: 'obra'|'inicial'|'maior', periodo: 'mensal'|'anual', desde: string, ate: string}|null} null se o pedido não é de plano
 */
export function assinaturaDoPedido(pedido, hoje, atual = null) {
  if (!pedido || pedido.tipo !== 'plano' || !ehPlano(pedido.item)) return null;
  const periodo = PERIODOS.includes(pedido.periodo) ? pedido.periodo : PERIODOS[0];
  const renova = planoVigente(atual, hoje) === pedido.item && ehDia(atual.ate) && ehDia(hoje) && atual.ate >= hoje;
  if (renova) {
    const ate = fimDoPlano(atual.ate, periodo);
    const desde = ehDia(atual.desde) && atual.desde <= hoje ? atual.desde : hoje;
    return ate ? { plano: pedido.item, periodo, desde, ate } : null;
  }
  const ate = fimDoPlano(hoje, periodo);
  return ate ? { plano: pedido.item, periodo, desde: hoje, ate } : null;
}

/**
 * O dia em que começam os ciclos de um pedido de plano (é o `pedido.inicio` gravado no crédito do ciclo 1): o dia da
 * liberação; na renovação do mesmo plano enquanto ele vale, o dia seguinte ao fim do plano atual (os ciclos do pedido
 * novo vêm depois dos do atual, não junto). O ciclo 1 entra sempre na liberação, como antes.
 * @returns {string|null}
 */
export function inicioDoPedido(pedido, hoje, atual = null) {
  if (!pedido || pedido.tipo !== 'plano' || !ehPlano(pedido.item) || !ehDia(hoje)) return null;
  const renova = planoVigente(atual, hoje) === pedido.item && ehDia(atual.ate) && atual.ate >= hoje;
  return renova ? somarDias(atual.ate, 1) : hoje;
}

/**
 * Liberar este pedido troca um plano que ainda vale por OUTRO? A tela mostra o aviso antes de a pessoa pagar.
 * @param {{tipo: string, item: string}} pedido
 * @param {object|null} atual contas.assinatura
 * @param {string} hoje dia local
 * @param {object} tabela conteúdo de dados/tijolos.json (para o nome do plano atual)
 * @returns {{plano: string, nome: string, ate: string|null}|null} o plano que sai, ou null se não troca nada
 */
export function trocaDePlano(pedido, atual, hoje, tabela) {
  if (!pedido || pedido.tipo !== 'plano') return null;
  const vigente = planoVigente(atual, hoje);
  if (vigente === 'nenhum' || vigente === pedido.item) return null;
  const linha = planoDaTabela(vigente, tabela);
  return { plano: vigente, nome: String((linha && linha.nome) || vigente), ate: ehDia(atual.ate) ? atual.ate : null };
}

/**
 * A conta já fez a primeira compra? Existe no extrato um crédito de Tijolos do app avulsos ('compra') ou de plano
 * ('plano'), não removido. É o que destrava as ações marcadas "só depois da primeira compra".
 * @param {object[]} movimentos extrato da conta
 * @returns {boolean}
 */
export function jaComprou(movimentos) {
  return (movimentos || []).some((m) => m && !m.removido && (m.tipo === 'compra' || m.tipo === 'plano') && Math.round(Number(m.quantidade) || 0) > 0);
}

/** Id do movimento de crédito de um pedido: um pedido, um crédito por ciclo. Só letras e números, como os ids do app. */
export function idDoCredito(pedidoId, ciclo = 1) {
  return Number.isInteger(ciclo) && ciclo > 1 ? `lib${pedidoId}c${ciclo}` : `lib${pedidoId}`;
}

/** Chave do crédito de um ciclo de um pedido de plano: 'plano/<id do pedido>/ciclo/<n>'. */
export function alvoDoCiclo(pedidoId, ciclo) {
  return `plano/${pedidoId}/ciclo/${ciclo}`;
}

/** Lê a chave de crédito de ciclo: { pedido, ciclo }, ou null. */
export function lerAlvoDoCiclo(alvo) {
  const m = FORMATO_DO_ALVO_DO_CICLO.exec(String(alvo || ''));
  if (!m) return null;
  const [, pedido, numero] = m;
  const ciclo = Number(numero);
  return Number.isInteger(ciclo) && ciclo > 0 ? { pedido, ciclo } : null;
}

/**
 * Os pedidos de plano que fazem parte da assinatura de hoje, do mais novo para o mais velho: os créditos do ciclo 1
 * (um por liberação) do mesmo plano, liberados desde o início da assinatura. Para no primeiro de outro plano (a
 * troca de plano encerra os ciclos do plano que saiu) e no primeiro de antes do início (plano que venceu).
 */
function pedidosDaAssinatura(assinatura, movimentos) {
  const primeiros = (movimentos || [])
    .filter((m) => m && !m.removido && m.tipo === 'plano' && m.pedido && m.pedido.tipo === 'plano' && lerAlvoDoCiclo(m.alvo)?.ciclo === 1)
    // Do mais novo para o mais velho. No mesmo instante (relógio parado), o do plano de hoje vale como o mais novo:
    // a assinatura é sempre a da última liberação.
    .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm))
      || Number(b.pedido.item === assinatura.plano) - Number(a.pedido.item === assinatura.plano));
  const pedidos = [];
  for (const m of primeiros) {
    if (m.pedido.item !== assinatura.plano || !ehDia(m.pedido.inicio) || m.pedido.inicio < assinatura.desde) break;
    pedidos.push(m);
  }
  return pedidos;
}

/**
 * Os ciclos de plano que já começaram e ainda não receberam os Tijolos do app. Cada pedido de plano tem os seus
 * ciclos (1 no mensal, 12 no anual), de 30 em 30 dias desde a liberação dele; o ciclo 1 entra na liberação.
 * Só entram os pedidos da assinatura de hoje (troca de plano encerra os ciclos do plano que saiu), e só enquanto o
 * plano vale hoje: depois do fim do plano nada entra (abrir o anual só no dia 400 não credita ciclo nenhum). Dentro
 * do prazo, o ciclo que já começou entra mesmo que o app só abra depois (abrir no dia 61 credita os ciclos 2 e 3).
 * Ciclo que já tem crédito (a mesma chave) não entra de novo: duas abas, abrir duas vezes ou o relógio voltar não
 * repetem nada.
 * @param {{plano?: string, desde?: string, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {object[]} movimentos extrato da conta
 * @param {string} hoje dia local
 * @param {object} tabela conteúdo de dados/tijolos.json (quantos Tijolos do app o plano dá por ciclo)
 * @returns {{id: string, alvo: string, pedido: string, ciclo: number, total: number, inicio: string, plano: string,
 *   periodo: string, quantidade: number, preco: number|null}[]} do ciclo mais antigo para o mais novo
 */
export function creditosPendentesDoPlano(assinatura, movimentos, hoje, tabela) {
  if (!assinatura || !ehPlano(assinatura.plano) || !ehDia(assinatura.desde) || !ehDia(hoje)) return [];
  // Os Tijolos do app do plano entram só enquanto o plano vale: abrir o app depois do fim (ou com o relógio antes
  // do início) não credita nada. Os ciclos que ninguém abriu enquanto o plano valia não entram depois.
  if (planoVigente(assinatura, hoje) === 'nenhum') return [];
  const quantidade = tijolosDoPlano(assinatura.plano, tabela);
  if (!quantidade) return [];
  const feitos = new Set((movimentos || []).filter((m) => m && !m.removido && m.tipo === 'plano' && m.alvo).map((m) => m.alvo));
  const vencem = tijolosVencem(assinatura.plano, tabela);
  const pedidos = pedidosDaAssinatura(assinatura, movimentos).reverse().sort((a, b) => a.pedido.inicio.localeCompare(b.pedido.inicio));
  const pendentes = [];
  pedidos.forEach((m, i) => {
    const { pedido } = lerAlvoDoCiclo(m.alvo);
    const periodo = m.pedido.periodo;
    const total = ciclosDoPeriodo(periodo);
    // O pedido vai até o dia antes do pedido seguinte; o último, até o fim do plano.
    const fimDoPedido = i + 1 < pedidos.length ? somarDias(pedidos[i + 1].pedido.inicio, -1) : (ehDia(assinatura.ate) ? assinatura.ate : null);
    for (let ciclo = 1; ciclo <= total; ciclo += 1) {
      const alvo = alvoDoCiclo(pedido, ciclo);
      if (feitos.has(alvo)) continue;
      const inicio = somarDias(m.pedido.inicio, (ciclo - 1) * DIAS_DO_CICLO);
      if (inicio > hoje || (ehDia(assinatura.ate) && inicio > assinatura.ate)) break;
      // Plano que não acumula: os Tijolos do app do ciclo valem até o fim dele. Ciclo que já acabou não entra (venceria
      // na hora): só entra o ciclo de hoje.
      const vence = vencem ? fimDoCicloDoPedido(m.pedido.inicio, ciclo, total, fimDoPedido) : null;
      if (vencem && (!vence || vence < hoje)) continue;
      pendentes.push({
        id: idDoCredito(pedido, ciclo), alvo, pedido, ciclo, total, inicio, plano: assinatura.plano, periodo, quantidade, preco: m.pedido.preco ?? null, vence,
      });
    }
  });
  return pendentes.sort((a, b) => a.inicio.localeCompare(b.inicio) || a.ciclo - b.ciclo);
}

/**
 * Último dia de um ciclo de um pedido de plano: 30 dias desde o começo do ciclo; o último ciclo do pedido vai até o fim
 * do pedido (no mensal, o ciclo 1 vai até o dia 30; no anual, o ciclo 12 vai até o dia 365).
 * @param {string} inicio o dia em que os ciclos do pedido começam (`pedido.inicio`)
 * @param {number} ciclo número do ciclo
 * @param {number} total quantos ciclos o pedido tem
 * @param {string|null} [fimDoPedido] último dia do pedido (o fim do plano, ou o dia antes do pedido seguinte)
 * @returns {string|null}
 */
export function fimDoCicloDoPedido(inicio, ciclo, total, fimDoPedido = null) {
  if (!ehDia(inicio) || !Number.isInteger(ciclo) || ciclo < 1) return null;
  const proprio = somarDias(inicio, ciclo * DIAS_DO_CICLO - 1);
  if (!ehDia(fimDoPedido)) return proprio;
  return ciclo >= total || proprio > fimDoPedido ? fimDoPedido : proprio;
}

/** Texto do extrato para o crédito de um ciclo do plano: "Tijolos do app do plano: <nome> · ciclo 2 de 12". */
export function motivoDoCreditoDoPlano(nome, ciclo, total) {
  const base = `${NOMES_DOS_TIPOS.plano}: ${nome}`;
  return total > 1 ? `${base} · ciclo ${ciclo} de ${total}` : base;
}

/** O que a tela mostra no lugar do preço em reais quando a tabela não traz o valor (preço null). */
export const TEXTO_VALOR_A_DEFINIR = 'valor a definir';

/**
 * Quanto custa cada ação, para a tabela da loja: uma linha por ação que custa, na ordem de ACOES_QUE_CUSTAM,
 * com os números, o nome, a descrição e as marcas ("em breve", "só depois da primeira compra") de
 * dados/tijolos.json. Número que falta ou está quebrado vem null (a tela mostra "a definir"); a cobrança de verdade
 * continua passando por custo(), que dá erro nesse caso.
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @returns {{acao: string, nome: string, descricao: string, custo: number|null, custoAssinante: number|null,
 *   emBreve: boolean, soDepoisDaPrimeiraCompra: boolean, incluidas: {plano: string, nome: string, vezes: number}[]}[]}
 *   emBreve: o que a tela mostra (a tabela marca, ou o app ainda não tem o botão: emBreveNaTela);
 *   incluidas: os planos que dão a ação sem custo por ciclo (planta 3D de um plano que inclua plantas; só os planos à venda).
 */
export function tabelaDeCustos(tabela) {
  const acoes = tabela && tabela.acoes && typeof tabela.acoes === 'object' ? tabela.acoes : {};
  return ACOES_QUE_CUSTAM.filter((acao) => Object.hasOwn(acoes, acao)).map((acao) => {
    const linha = acoes[acao] || {};
    return {
      acao,
      nome: nomeDaAcao(acao, tabela),
      descricao: typeof linha.descricao === 'string' ? linha.descricao : '',
      custo: ehNumero(linha.custo) ? Math.round(linha.custo) : null,
      custoAssinante: ehNumero(linha.custoAssinante) ? Math.round(linha.custoAssinante) : null,
      emBreve: emBreveNaTela(acao, tabela),
      soDepoisDaPrimeiraCompra: linha.soDepoisDaPrimeiraCompra === true,
      incluidas: incluidasNosPlanos(acao, tabela),
    };
  });
}

/**
 * Os planos que incluem a ação sem custo, por ciclo (hoje só a planta 3D: `plantas3d` de cada plano), para a tabela de
 * custos dizer "no plano, 2 por ciclo sem custo". Só os planos à venda.
 * @returns {{plano: string, nome: string, vezes: number}[]}
 */
export function incluidasNosPlanos(acao, tabela) {
  if (acao !== 'planta3d') return [];
  const lista = tabela && Array.isArray(tabela.planos) ? tabela.planos : [];
  return lista
    .filter((p) => p && ehPlano(p.id) && plantasDoPlano(p.id, tabela) > 0)
    .map((p) => ({ plano: p.id, nome: String(p.nome || p.id), vezes: plantasDoPlano(p.id, tabela) }));
}

/**
 * Limites por ciclo do plano, para a tela: quantas vezes cada ação sai pelo custo de assinante a cada ciclo.
 * Acima disso, a ação custa como para quem não assina. Plano sem limites (ou 'nenhum'): lista vazia.
 * emBreve: a ação ainda não tem botão no app (ou a tabela marca "em breve"): a tela diz "(em breve)" ao lado.
 * @returns {{acao: string, nome: string, vezes: number, emBreve: boolean}[]}
 */
export function limitesDoPlanoNaTela(plano, tabela) {
  const linha = planoDaTabela(plano, tabela);
  const limites = linha && linha.limites && typeof linha.limites === 'object' ? linha.limites : {};
  // Só as ações da tabela: chave que não é ação (erro de digitação na tabela) não vira linha na tela.
  const deFora = Object.keys(limites).filter((acao) => !ACOES_QUE_CUSTAM.includes(acao));
  if (deFora.length) console.warn(`Tijolos: limites do plano "${plano}" com chave que não é ação: ${deFora.join(', ')}. Ficam de fora.`);
  return ACOES_QUE_CUSTAM
    .filter((acao) => Object.hasOwn(limites, acao) && ehNumero(limites[acao]))
    .map((acao) => ({ acao, nome: nomeDaAcao(acao, tabela), vezes: Math.round(limites[acao]), emBreve: emBreveNaTela(acao, tabela) }));
}

/**
 * "3 de 5 usadas · renova em 24/01". No último ciclo do plano (nada renova sozinho: o plano acaba), "3 de 5 usadas ·
 * plano vale até 09/04". Acima do limite (o que foi pago à parte), mostra o limite cheio.
 */
export function textoDoUsoNoCiclo(usadas, vezes, ciclo) {
  const limite = Math.max(0, Math.round(Number(vezes) || 0));
  const feitas = Math.min(limite, Math.max(0, Math.round(Number(usadas) || 0)));
  let fim = '';
  if (ciclo && !ciclo.ultimo && ehDia(ciclo.renovaEm)) fim = ` · renova em ${formatarDiaCurto(ciclo.renovaEm)}`;
  else if (ciclo && (ciclo.ultimo || !ehDia(ciclo.renovaEm))) {
    const ate = ehDia(ciclo.valeAte) ? ciclo.valeAte : (ehDia(ciclo.fim) ? ciclo.fim : null);
    if (ate) fim = ` · plano vale até ${formatarDiaCurto(ate)}`;
  }
  return `${feitas} de ${limite} usadas${fim}`;
}

/**
 * O que o plano de hoje já usou no ciclo, para a tela de quem assina: uma linha por ação com limite e, no plano que
 * inclui plantas 3D, uma linha das plantas incluídas.
 * @param {string} plano o plano que vale hoje
 * @param {object} tabela
 * @param {Record<string, number>} uso o que usoNoCiclo devolveu
 * @param {object|null} ciclo o que cicloDoPlano devolveu
 * @returns {{acao: string, nome: string, vezes: number, emBreve: boolean, usadas: number, texto: string, incluida: boolean}[]}
 */
export function usoDoPlanoNaTela(plano, tabela, uso, ciclo) {
  const linhas = limitesDoPlanoNaTela(plano, tabela).map((l) => {
    const usadas = inteiro(uso && uso[l.acao]);
    return { ...l, usadas, texto: textoDoUsoNoCiclo(usadas, l.vezes, ciclo), incluida: false };
  });
  const plantas = plantasDoPlano(plano, tabela);
  if (plantas > 0 && !linhas.some((l) => l.acao === 'planta3d')) {
    const usadas = inteiro(uso && uso.planta3d);
    linhas.push({
      acao: 'planta3d', nome: nomeDaAcao('planta3d', tabela), vezes: plantas, emBreve: emBreveNaTela('planta3d', tabela), usadas, texto: textoDoUsoNoCiclo(usadas, plantas, ciclo), incluida: true,
    });
  }
  return linhas;
}

/**
 * Situação do plano da conta para a tela de Tijolos do app: o que vale hoje, até quando e quantos dias faltam.
 * Plano que venceu volta como 'nenhum', com `venceuEm` (o último dia em que valeu): os dados nunca ficam presos,
 * só as ações voltam a custar.
 * @param {{plano?: string, periodo?: string|null, desde?: string|null, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local
 * @param {object} tabela conteúdo de dados/tijolos.json (para o nome do plano)
 * @returns {{plano: 'nenhum'|'obra'|'inicial'|'maior', nome: string, periodo: 'mensal'|'anual'|null, desde: string|null,
 *   ate: string|null, dias: number|null, venceuEm: string|null, antigo: boolean}}
 *   antigo: o plano saiu da venda (só continua até o fim do que foi pago).
 *   dias: quantos dias faltam para o fim (0 = acaba hoje); null sem plano ou sem prazo.
 */
export function situacaoDoPlano(assinatura, hoje, tabela) {
  const plano = planoVigente(assinatura, hoje);
  if (plano === 'nenhum') {
    // "valeu até" só para o plano que já acabou (o relógio antes do início do plano não é plano vencido).
    const tinha = assinatura && ehPlano(assinatura.plano) && ehDia(assinatura.ate) && ehDia(hoje) && assinatura.ate < hoje ? assinatura.ate : null;
    return { plano, nome: 'Sem plano', periodo: null, desde: null, ate: null, dias: null, venceuEm: tinha, antigo: false };
  }
  const linha = planoDaTabela(plano, tabela);
  const ate = ehDia(assinatura.ate) ? assinatura.ate : null;
  return {
    plano,
    nome: String((linha && linha.nome) || plano),
    periodo: PERIODOS.includes(assinatura.periodo) ? assinatura.periodo : null,
    desde: ehDia(assinatura.desde) ? assinatura.desde : null,
    ate,
    dias: ate && ehDia(hoje) ? diasEntre(hoje, ate) : null,
    venceuEm: null,
    // Plano que saiu da venda ("plano antigo"): vale até o fim do que foi pago e não se renova.
    antigo: planoAntigo(plano, tabela),
  };
}

/**
 * O plano está perto do fim? Devolve quantos dias faltam quando faltam 7 ou menos (0 = acaba hoje); senão null.
 * Plano vencido, sem prazo gravado ou "nenhum": null. É o que decide o cartão de aviso da tela inicial.
 * @param {{plano?: string, ate?: string|null}|null|undefined} assinatura contas.assinatura
 * @param {string} hoje dia local
 * @returns {{plano: 'obra'|'inicial'|'maior', ate: string, dias: number}|null}
 */
export function planoPertoDoFim(assinatura, hoje) {
  const plano = planoVigente(assinatura, hoje);
  if (plano === 'nenhum' || !ehDia(assinatura.ate) || !ehDia(hoje)) return null;
  const dias = diasEntre(hoje, assinatura.ate);
  return dias >= 0 && dias <= DIAS_DE_AVISO_DO_FIM ? { plano, ate: assinatura.ate, dias } : null;
}

/**
 * Conferência barata de um backup (não é proteção de verdade: quem mexe no arquivo também pode mexer nisto).
 * Aponta o que não bate com a tabela do app: Tijolos do app de boas-vindas (das contas de antes) diferentes da tabela
 * ou repetidos na mesma conta, grátis do mês diferentes da tabela, Tijolos do app de um pedido (avulsos ou de um
 * ciclo do plano) diferentes do que a tabela dá para ele, o mesmo crédito (a mesma chave) duas vezes, vencimento que
 * põe Tijolos do app, e plano com prazo longe demais (mais de dois anos depois de hoje) ou que a tabela não tem.
 * Uma tabela que mudou de valores depois do backup também aparece aqui: por isso a tela só avisa, não recusa.
 * @param {{colecao: string, doc: object}[]} pares documentos do backup
 * @param {object} tabela conteúdo de dados/tijolos.json
 * @param {string} hoje dia local
 * @returns {{tijolos: object[], contas: object[], total: number}} os movimentos e as contas que não batem
 */
export function conferirTijolosDoBackup(pares, tabela, hoje) {
  const lista = Array.isArray(pares) ? pares : [];
  const tijolos = [];
  const contas = [];
  const boasVindasPorConta = new Map();
  const esperadoDasBoasVindas = boasVindasAntigas(tabela);
  const esperadoDoGratis = tijolosGratisPorMes(tabela);
  // O mesmo crédito (a mesma chave) duas vezes na mesma conta não bate: cada ciclo entra uma vez só.
  const chavesPorConta = new Set();
  const repetido = (m) => {
    if (!m.alvo) return false;
    const chave = `${m.conta}|${m.tipo}|${m.alvo}`;
    if (chavesPorConta.has(chave)) return true;
    chavesPorConta.add(chave);
    return false;
  };
  for (const par of lista) {
    if (!par || par.colecao !== 'tijolos' || !par.doc || par.doc.removido) continue;
    const m = par.doc;
    const quantidade = Math.round(Number(m.quantidade) || 0);
    if (m.tipo === 'boas-vindas') {
      const vezes = (boasVindasPorConta.get(m.conta) || 0) + 1;
      boasVindasPorConta.set(m.conta, vezes);
      if (quantidade !== esperadoDasBoasVindas || vezes > 1) tijolos.push(m);
    } else if (m.tipo === 'gratis') {
      if (quantidade !== esperadoDoGratis || repetido(m)) tijolos.push(m);
    } else if (m.tipo === 'vencimento') {
      // O vencimento só tira (ou não tira nada).
      if (quantidade > 0 || repetido(m)) tijolos.push(m);
    } else if ((m.tipo === 'compra' || m.tipo === 'plano') && m.pedido) {
      if (quantidade !== creditoDoPedido(m.pedido, tabela) || repetido(m)) tijolos.push(m);
    }
  }
  // Dois anos à frente: um plano anual renovado antes do fim chega perto disso; mais longe que isso não bate.
  const limite = ehDia(hoje) ? somarDias(hoje, DIAS_DO_PERIODO.anual + DIAS_DO_PERIODO.anual) : null;
  for (const par of lista) {
    if (!par || par.colecao !== 'contas' || !par.doc || par.doc.removido) continue;
    const a = par.doc.assinatura;
    if (!a || !ehPlano(a.plano)) continue;
    if (!planoDaTabela(a.plano, tabela) || (ehDia(a.ate) && limite && a.ate > limite)) contas.push(par.doc);
  }
  return { tijolos, contas, total: tijolos.length + contas.length };
}
