// O serviço de pedreiro dito na barra, sem tipo de obra ("orçamento de reboco de 50 m²", "contrapiso de 30 m²",
// "trocar o piso da sala de 4 por 5"): o serviço sai da lista FECHADA dos serviços do modo livre
// (dados/composicoes.json, servicosDoModoLivre) pelas palavras do dia a dia; a medida, do número com a unidade do
// serviço, ou de "4 por 5" (a área). Sem a medida, medida null: a tela pede só ela (conferência da junção A1, 07/12/2026).
// Só regras: nada de IA, nada de preço.

// Mais específico primeiro: "reboco de fora" antes de "reboco", "contrapiso" antes de "piso", "parede" por último.
const PALAVRAS_DO_SERVICO = Object.freeze([
  [/ (reboco|rebocar|reboca|emboco|chapisco) .*(externo|de fora|por fora|fachada|muro)/, 'reboco-externo'],
  [/ (reboco|rebocar|reboca|emboco|chapisco|chapiscar) /, 'reboco-interno'],
  [/ contra ?piso /, 'contrapiso'],
  [/ (piso )?(intertravado|bloquete|paver) /, 'piso-intertravado'],
  [/ (piso cimentado|cimentado|cimentar o (chao|piso)) /, 'piso-cimentado'],
  [/ piso de concreto /, 'piso-concreto'],
  [/ piso (externo|de fora|antiderrapante) /, 'piso-externo'],
  [/ (piso|porcelanato|ceramica|lajota|assentar piso) /, 'piso-ceramico'],
  [/ (azulejo|azulejar|revestimento de parede|revestir a parede) /, 'revestimento-parede'],
  [/ (pintura|pintar|pinta) .*(externa|de fora|por fora|fachada|muro)/, 'pintura-externa'],
  [/ (pintura|pintar|pinta) /, 'pintura-interna'],
  [/ forro /, 'forro'],
  [/ (impermeabilizar|impermeabilizacao) /, 'impermeabilizacao'],
  [/ calcada /, 'calcada'],
  [/ grama /, 'plantio-grama'],
  [/ (parede|paredes|alvenaria) /, 'alvenaria'],
]);

// "trocar", "fazer", "orçamento"...: a frase fala do serviço (não do material).
const VERBO_DE_SERVICO = / (trocar|troca|fazer|faz|refazer|assentar|colocar|rebocar|pintar|levantar|subir|erguer|orcamento|orcar|servico|mao de obra|quanto custa|quanto fica|quanto sai) /;
// Pedido de material: fica com o pedido ("preciso de piso", "manda reboco pronto").
const VERBO_DE_PEDIDO = / (preciso|precisa|precisamos|manda|mande|mandar|traz|traga|trazer|pede|pedir|compra|comprar|compre|falta|faltando|faltou|acabou|entrega|entregar) /;

const LOCAIS = Object.freeze({
  sala: 'Sala', quarto: 'Quarto', cozinha: 'Cozinha', banheiro: 'Banheiro', varanda: 'Varanda', garagem: 'Garagem',
  corredor: 'Corredor', lavanderia: 'Lavanderia', escritorio: 'Escritório', lavabo: 'Lavabo', suite: 'Suíte', quintal: 'Quintal',
  fachada: 'Fachada', muro: 'Muro', area: 'Área',
});
const LOCAL = / (da|do|na|no|pra|para a|para o) (sala|quarto|cozinha|banheiro|varanda|garagem|corredor|lavanderia|escritorio|lavabo|suite|quintal|fachada|muro|area) /;

const NUMERO = '(\\d+(?:\\.\\d+)?)';
const AREA = new RegExp(` ${NUMERO} ?(m2|metros? quadrados?) `);
const LADOS = new RegExp(` ${NUMERO} ?(?:m |metros? )?(?:x|por) ?${NUMERO} ?(?:m |metros? )?`);
const COMPRIMENTO = new RegExp(` ${NUMERO} ?(m|metros?|metros? lineares?) `);

// Pergunta de custo do serviço ("quanto custa 40 m² de piso", "quanto fica", "quanto sai pra assentar", "quanto
// cobrar", "qual o valor"): com o serviço da lista e a medida, vai para "Por serviços" como o serviço dito sem pergunta
// (achado da conferência da junção A2, 07/12/2026: antes caía em "Escolha a obra antes", sem número).
const PERGUNTA_DE_CUSTO = /^ (quanto|quantos|quantas|qual|quais) (.* )?(custa|custaria|custam|custo|fica|ficaria|sai|sairia|cobrar|cobro|cobra|cobram|preco|valor|orcamento|gasta|gasto|gastaria) /;

/**
 * A frase pergunta o custo de um serviço da lista com a medida? ("quanto custa 40 m² de piso", "quanto sai pra
 * assentar 40 m² de piso"). Só com a medida: "quanto custa o piso" pode ser o preço do material e fica pergunta.
 * @param {string} texto
 * @param {Array<{codigo: string, nome: string, unidade: string}>} servicos servicosDoModoLivre(composicoes)
 * @returns {ReturnType<typeof lerServicoDaFrase>} o serviço lido, ou null
 */
export function servicoDaPerguntaDeCusto(texto, servicos) {
  if (typeof texto !== 'string' || !PERGUNTA_DE_CUSTO.test(plano(texto))) return null;
  const servico = lerServicoDaFrase(texto, servicos);
  return servico && servico.medida > 0 ? servico : null;
}

/** Minúsculas, sem acento, "12,5" como 12.5, "m²" como m2 e espaço nas pontas. */
function plano(texto) {
  const t = String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/²/g, '2').replace(/³/g, '3').replace(/(\d),(\d)/g, '$1.$2')
    .replace(/(\d)\s*x\s*(\d)/g, '$1 x $2')
    .replace(/[^a-z0-9.]+/g, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
  return ` ${t} `;
}

const arredondar = (n) => Math.round(n * 100) / 100;

function medidaDaFrase(t, unidade) {
  if (unidade === 'm²') {
    const a = AREA.exec(t);
    if (a) return Number(a[1]);
    const l = LADOS.exec(t);
    if (l) return arredondar(Number(l[1]) * Number(l[2]));
    return null;
  }
  if (unidade === 'm') {
    const c = COMPRIMENTO.exec(t);
    return c ? Number(c[1]) : null;
  }
  return null;
}

/**
 * O serviço de pedreiro dito na frase, pela lista fechada do modo livre.
 * @param {string} texto
 * @param {Array<{codigo: string, nome: string, unidade: string}>} servicos servicosDoModoLivre(composicoes)
 * @returns {{codigo: string, nome: string, unidade: string, medida: number|null, local: string, comVerbo: boolean}|null}
 *   null quando a frase não fala de um serviço da lista, fala de pedir material ("preciso de piso"), ou não tem
 *   nem a medida nem um verbo de serviço ("reboco" sozinho)
 */
export function lerServicoDaFrase(texto, servicos) {
  if (typeof texto !== 'string' || !texto.trim() || !Array.isArray(servicos)) return null;
  const t = plano(texto);
  if (VERBO_DE_PEDIDO.test(t)) return null;
  const achado = PALAVRAS_DO_SERVICO.find(([re]) => re.test(t));
  if (!achado) return null;
  const servico = servicos.find((s) => s && s.codigo === achado[1]);
  if (!servico) return null;
  const medida = medidaDaFrase(t, servico.unidade);
  const comVerbo = VERBO_DE_SERVICO.test(t);
  if (!(medida > 0) && !comVerbo) return null;
  const l = LOCAL.exec(t);
  return {
    codigo: servico.codigo,
    nome: String(servico.nome || servico.codigo),
    unidade: String(servico.unidade || ''),
    medida: medida > 0 ? medida : null,
    local: l ? LOCAIS[l[2]] || '' : '',
    comVerbo,
  };
}
