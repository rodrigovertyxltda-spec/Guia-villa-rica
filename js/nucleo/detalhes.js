// Motor da conversa "Detalhar a obra" (pedido e regra do dono, 06/12/2026): "o banco de dados e a minha métrica de
// pensamento fazem as contas e a logística; a IA tem que ser explicativa, não sugestiva".
//
// Tudo aqui é regra pura (sem DOM, sem IndexedDB, sem IA): as perguntas, as opções, os textos de "o que é isso?", os
// avisos de confronto, o que é mais comum em cada padrão e TODO efeito no preço vêm do BANCO DE PERGUNTAS
// (dados/detalhes.json, exemplo, a revisar por engenheiro). A mesma obra com as mesmas respostas dá sempre o mesmo
// preço, com IA ou sem IA. A IA, quando o app roda dentro do Claude, só explica o que o banco já diz e entende a resposta
// livre da pessoa para UMA opção da lista fechada (opcaoDaPergunta), que a pessoa confirma com um toque.
//
// Ordem dos efeitos de uma resposta (a mesma do banco, comoAplicar.ordem): ajustes do tipo; campo; depois trocar,
// tirar, incluir; depois medida (regra, somar, fator), numa CÓPIA do modelo; depois estimar; depois o preço nos itens
// (item.fatorDaEscolha, que orcamento.precoDoItem aplica); depois a faixa na apresentação.
//
// Uso típico:
//   const lista = perguntasDaObra(tipo, parametros, respostas, padrao, { detalhes, modelo });
//   const est = estimarComEscolhas({ ...parametros, detalhes: { versao: 1, respostas } }, { composicoes, modelo, detalhes, novoId, hoje, contexto });
//   const orcamento = orcamentoComEscolhas(est, contexto);       // total, minimo, maximo (com a faixa por serviço)
//   const efeito = efeitoDeCadaOpcao(tipo, parametros, respostas, padrao, { detalhes, modelo, composicoes, contexto });
//   const daObra = escolhasDaObra(obra, { modelo, detalhes });    // obra já criada: faixas, avisos e linhas da tela
//   orcamento.orcamentoDaObra(itens, contexto, { etapas, faixas: daObra?.faixas });

import { completar, estimar, calcular, detalhesGuardaveis, VERSAO_DOS_DETALHES } from './estimador.js';
import { orcamentoDaObra, valorDoItem } from './orcamento.js';
import { itemAtivo, PADROES, normalizar } from './modelo.js';

export { VERSAO_DOS_DETALHES, detalhesGuardaveis };

/** Resposta de quem pulou a pergunta: vale a opção base (ou a de "baseQuando"), sem desfazer campo que a obra já tem. */
export const PULOU = 'pulou';

const lista = (v) => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [v]);
const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const temValor = (v) => v !== undefined && v !== null && v !== '';

/**
 * O bloco de um tipo de obra no banco (dados/detalhes.json), ou null.
 * @param {object} detalhes conteúdo de dados/detalhes.json
 * @param {string} tipo
 * @returns {{nome: string, perguntas: object[], camposAConfirmar?: object[], ligados?: object[], foraDoPreco?: object[],
 *   ajustes?: object[]}|null}
 */
export function blocoDoTipo(detalhes, tipo) {
  const tipos = ehObjeto(detalhes) && ehObjeto(detalhes.tipos) ? detalhes.tipos : null;
  if (!tipos || typeof tipo !== 'string' || !Object.hasOwn(tipos, tipo)) return null;
  const bloco = tipos[tipo];
  return ehObjeto(bloco) && Array.isArray(bloco.perguntas) ? bloco : null;
}

/**
 * A opção de uma pergunta do banco (pergunta do tipo ou pergunta "ligada"), ou null quando a pergunta ou a opção não
 * existem. É a porta da IA: a resposta livre da pessoa só vale se a IA apontar uma opção que está aqui.
 * @returns {object|null}
 */
export function opcaoDaPergunta(detalhes, tipo, perguntaId, opcaoId) {
  const bloco = blocoDoTipo(detalhes, tipo);
  if (!bloco || typeof perguntaId !== 'string' || typeof opcaoId !== 'string') return null;
  const pergunta = [...bloco.perguntas, ...(Array.isArray(bloco.ligados) ? bloco.ligados : [])].find((p) => p && p.id === perguntaId);
  return pergunta && Array.isArray(pergunta.opcoes) ? pergunta.opcoes.find((o) => o && o.id === opcaoId) || null : null;
}

/**
 * As respostas que valem para o tipo: só pergunta que existe no banco (do tipo ou "ligada") com opção que existe nela,
 * ou 'pulou'. Resposta com id inventado é ignorada. Na ordem do banco.
 * @param {object|null} bloco blocoDoTipo
 * @param {unknown} respostas { idDaPergunta: idDaOpcao | 'pulou' }
 * @returns {Record<string, string>}
 */
export function limparRespostas(bloco, respostas) {
  const saida = {};
  if (!bloco || !ehObjeto(respostas)) return saida;
  for (const p of [...bloco.perguntas, ...(Array.isArray(bloco.ligados) ? bloco.ligados : [])]) {
    if (!p || !Object.hasOwn(respostas, p.id)) continue;
    const valor = respostas[p.id];
    if (valor === PULOU || (typeof valor === 'string' && (p.opcoes || []).some((o) => o.id === valor))) saida[p.id] = valor;
  }
  return saida;
}

/**
 * A frase do banco que manda confirmar com o profissional ("Confirme com o engenheiro ou o arquiteto."), quando a
 * pergunta é de estrutura, terreno, altura, elétrica ou gás (o banco já termina esses textos assim). '' nas outras.
 * A tela põe essa linha depois da explicação da IA (regra 11; achado da conferência das regras, 06/12/2026).
 * @param {{porque?: string, ajuda?: string, nota?: string, aviso?: string, estrutural?: boolean, opcoes?: object[]}} p
 * @returns {string}
 */
export function linhaDeConfirmar(p) {
  for (const t of [p.porque, p.ajuda, p.nota, p.aviso, ...(p.opcoes || []).map((o) => o.oQueE)]) {
    const achada = typeof t === 'string' ? t.match(/(?:Confirme|Confira) com o[^.]*\./u) : null;
    if (achada) return achada[0];
  }
  return p.estrutural || (p.opcoes || []).some((o) => o.estrutural) ? CONFIRME_ESTRUTURA : '';
}

/** As frases do banco que mandam confirmar com o profissional: estrutura, terreno, altura, vão e gás; elétrica. */
export const CONFIRME_ESTRUTURA = 'Confirme com o engenheiro ou o arquiteto.';
export const CONFIRME_ELETRICA = 'Confirme com o eletricista ou o engenheiro.';

// Os assuntos da regra 11 num texto (modelo.normalizar: sem acento, em minúscula). "vão" sozinho é também verbo ("as
// telhas vão em cima"): só conta como vão de estrutura com uma palavra junto ("o vão", "vão livre", "vão de 10 m", "vãos").
const FALA_DE_ESTRUTURA = new RegExp(`(?<![a-z0-9])(?:${[
  'estrutur[a-z]*', 'tesouras?', 'vigas?', 'vigotas?', 'pilar(?:es)?', 'colunas?', 'lajes?', 'fundac(?:ao|oes)', 'sapatas?',
  'baldrames?', 'radier', 'estacas?', 'alicerces?', 'arrimo', 'aterros?', 'terrenos?', 'solo', 'madeiramento', 'caibros?',
  'madeira (?:do|no) telhado', 'tercas?(?!-feira)', 'pe[- ]direito', 'alturas?', 'desnivel', 'declive', 'vaos',
  'vao (?:livre|maior|menor|grande|de \\d)', '(?:o|um|do|no|ao|esse|este|cada|maior|menor|grande|pequeno) vao', 'cargas?',
  'peso', 'pesad[ao]s?', 'ferragem', 'armadura', 'gas', 'botijao', 'glp',
].join('|')})(?![a-z])`);
const FALA_DE_ELETRICA = new RegExp(`(?<![a-z0-9])(?:${[
  'eletric[a-z]*', 'fiacao', 'fios?', 'disjuntor(?:es)?', 'circuitos?', 'tomadas?', 'quadro (?:de (?:luz|energia|forca|distribuicao)|eletrico)',
  'aterramento', 'trifasic[a-z]*', 'bifasic[a-z]*', 'monofasic[a-z]*', 'voltagem', 'volts?', '(?:127|220|380) ?v', 'padrao de entrada',
].join('|')})(?![a-z])`);

/**
 * As linhas que mandam confirmar com o profissional, para pôr depois de uma explicação (a da IA) na pergunta `p`
 * (regra 11): a da própria pergunta (linhaDeConfirmar) e a de cada assunto que a explicação tocou, mesmo em pergunta
 * que não é de estrutura (achado da reconferência das regras, 07/12/2026: na cobertura, "a estrutura de madeira do
 * telhado pode ser mais fina" aparecia sem a linha). Estrutura, terreno, altura, vão e gás: "Confirme com o engenheiro
 * ou o arquiteto."; elétrica: "Confirme com o eletricista ou o engenheiro." (as frases do banco). Sem repetir e sem a
 * que a explicação já diz.
 * @param {{porque?: string, ajuda?: string, nota?: string, aviso?: string, estrutural?: boolean, opcoes?: object[]}} p
 * @param {string} explicacao o texto que vai aparecer
 * @returns {string[]}
 */
export function linhasDeConfirmar(p, explicacao) {
  const texto = normalizar(explicacao);
  const linhas = [linhaDeConfirmar(p || {})];
  if (FALA_DE_ESTRUTURA.test(texto)) linhas.push(CONFIRME_ESTRUTURA);
  if (FALA_DE_ELETRICA.test(texto)) linhas.push(CONFIRME_ELETRICA);
  const jaDiz = (linha) => texto.includes(normalizar(linha).replace(/[.]$/, ''));
  return [...new Set(linhas.filter(Boolean))].filter((l) => !jaDiz(l));
}

/**
 * As duas listas de respostas dizem o mesmo para a conta? Pular é o mesmo que não responder (a pergunta vale pela
 * base ou pelo campo, do mesmo jeito), e id inventado não conta. É o que impede "Aplicar no orçamento" de cobrar
 * Tijolos do app sem mudar nada (achado da conferência das contas, 06/12/2026).
 * @param {object} detalhes o banco
 * @param {string} tipo
 * @param {unknown} a respostas
 * @param {unknown} b respostas
 */
export function mesmasRespostas(detalhes, tipo, a, b) {
  const bloco = blocoDoTipo(detalhes, tipo);
  const valendo = (r) => JSON.stringify(Object.entries(limparRespostas(bloco, r)).filter(([, v]) => v !== PULOU)
    .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));
  return valendo(a) === valendo(b);
}

/** Texto estável de um valor (chaves em ordem), para comparar sem depender da ordem em que o objeto foi montado. */
function estavel(v) {
  if (Array.isArray(v)) return `[${v.map(estavel).join(',')}]`;
  if (ehObjeto(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${estavel(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
}

/**
 * A lista da obra e a de uma estimativa nova são a mesma para o orçamento? Compara sem os ids (cada estimativa ganha
 * ids novos) e sem a ordem: cada local pelo nome, tipo e área; cada etapa pelo serviço, local, medida, unidade,
 * disciplina e duração; cada item pelo local, pela etapa e por tudo o que pesa no preço (código, descrição, unidade,
 * quantidade, categoria, origem, quem confirmou, preço informado, ativo e o fator da escolha). Os removidos não contam.
 * Com o mesmo total e a mesma faixa, é o que diz que "Aplicar no orçamento" não mudaria nada: responder as opções que já
 * estão na conta muda as respostas, mas não o orçamento, e aí nada é cobrado (achado da reconferência das contas,
 * 07/12/2026).
 * @param {{locais?: object[], etapas?: object[], itens?: object[]}} a a lista da obra (os documentos gravados)
 * @param {{locais?: object[], etapas?: object[], itens?: object[]}} b a estimativa nova
 * @returns {boolean}
 */
export function mesmaLista(a, b) {
  const assinatura = (lista) => {
    const vale = (d) => ehObjeto(d) && d.removido !== true;
    const locais = new Map((lista?.locais || []).filter(vale).map((l) => [l.id, { nome: l.nome ?? null, tipo: l.tipo ?? null }]));
    const local = (id) => locais.get(id) ?? null;
    const etapas = new Map((lista?.etapas || []).filter(vale).map((e) => [e.id, {
      servico: e.servico ?? null, local: local(e.local), medida: e.medida ?? null, unidade: e.unidade ?? null,
      disciplina: e.disciplina ?? null, duracaoDias: e.duracaoDias ?? null,
    }]));
    return {
      locais: (lista?.locais || []).filter(vale).map((l) => estavel({ nome: l.nome ?? null, tipo: l.tipo ?? null, area: l.area ?? null })).sort(),
      etapas: [...etapas.values()].map(estavel).sort(),
      itens: (lista?.itens || []).filter(vale).map((i) => estavel({
        local: local(i.local), etapa: etapas.get(i.etapa) ?? null, disciplina: i.disciplina ?? null, codigo: i.codigo ?? null,
        descricao: i.descricao ?? null, unidade: i.unidade ?? null, quantidade: i.quantidade ?? null, categoria: i.categoria ?? null,
        origem: i.origem ?? null, confirmadoPor: i.confirmadoPor ?? null, precoInformado: i.precoInformado ?? null,
        ativo: i.ativo !== false, fatorDaEscolha: i.fatorDaEscolha ?? null,
      })).sort(),
    };
  };
  return estavel(assinatura(a)) === estavel(assinatura(b));
}

/**
 * As variáveis do modelo (campos e derivados), como o estimador calcula, para ler as regras "se" e "avisoSe".
 * @param {object} modelo
 * @param {Record<string, unknown>} parametros
 * @returns {Record<string, number>}
 */
export function variaveis(modelo, parametros) {
  const { parametros: completos } = completar(parametros, modelo);
  const v = { nivel: Math.max(1, PADROES.indexOf(completos.padrao) + 1) };
  for (const [k, x] of Object.entries(completos)) if (typeof x === 'number' || typeof x === 'boolean') v[k] = Number(x);
  for (const [k, regra] of Object.entries(modelo.derivados || {})) v[k] = calcular(regra, v);
  return v;
}

/**
 * A pergunta (ou a opção) aparece? `se` depende de outra resposta ({pergunta, opcoes}: pergunta pulada conta como a
 * opção que vale para ela) ou de uma regra do modelo ({regra}).
 */
export function aparece(se, valendo, vars) {
  if (!se) return true;
  if (se.pergunta) return lista(se.opcoes).includes(valendo[se.pergunta]);
  if (se.regra !== undefined) return Boolean(calcular(se.regra, vars));
  return true;
}

function aplicarCampos(parametros, efeitos) {
  const novos = { ...parametros };
  for (const e of efeitos) if (e.tipo === 'campo') novos[e.campo] = e.valor;
  return novos;
}

// A opção cujos campos batem com os valores que a obra já tem (a base primeiro), ou null.
function opcaoQueBate(p, valendo, vars, atuais) {
  const bate = (o) => {
    const campos = (o.efeitos || []).filter((e) => e.tipo === 'campo');
    return campos.length > 0 && aparece(o.se, valendo, vars)
      && campos.every((e) => temValor(atuais[e.campo]) && Number(e.valor) === Number(vars[e.campo]));
  };
  const base = p.opcoes.find((o) => o.base);
  if (base && bate(base)) return base;
  return p.opcoes.find((o) => !o.base && bate(o)) || null;
}

/**
 * Anda pelas perguntas na ordem do banco e junta os efeitos das respostas. Os "ajustes" do tipo valem sempre.
 * Pergunta escondida não muda nada. Pergunta pulada (ou com opção escondida) vale a opção base, ou a de "baseQuando"
 * cuja condição bate, sem desfazer campo que a obra já tem (da calculadora, da frase ou da conferência).
 * "avisoSe" da opção escolhida entra como aviso quando a regra dá verdadeiro.
 * @returns {{efeitos: object[], valendo: Record<string, string>, passos: object[]}}
 */
function percorrer(perguntas, respostas, modelo, parametros, ajustes = []) {
  const efeitos = (ajustes || []).map((e) => ({ ...e, ajuste: true }));
  const valendo = {};
  const passos = [];
  for (const p of perguntas) {
    const antes = aplicarCampos(parametros, efeitos);
    const vars = variaveis(modelo, antes);
    if (!aparece(p.se, valendo, vars)) {
      passos.push({ pergunta: p, aparece: false });
      continue;
    }
    const resposta = respostas[p.id];
    let escolhida = resposta && resposta !== PULOU ? p.opcoes.find((o) => o.id === resposta) : null;
    if (escolhida && !aparece(escolhida.se, valendo, vars)) escolhida = null;
    const pulada = !escolhida;
    // A pergunta pulada vale pela opção que bate com o campo que a obra já tem (não pela base nem por "baseQuando").
    let peloCampo = false;
    if (pulada) {
      const outra = (p.baseQuando || []).find((b) => aparece(b.se, valendo, vars));
      escolhida = p.opcoes.find((o) => (outra ? o.id === outra.opcao : o.base));
      // pergunta de campo pulada, com a obra já tendo um valor (da calculadora, da frase ou da conferência): vale a
      // opção que bate com esse valor (galpão de 8 m pela calculadora vale "8 m": as perguntas que dependem da altura
      // aparecem)
      const bate = outra ? null : opcaoQueBate(p, valendo, vars, antes);
      if (bate) {
        escolhida = bate;
        peloCampo = bate.base !== true;
      }
    }
    if (!escolhida) {
      passos.push({ pergunta: p, aparece: true, parametros: antes, vars, escolhida: null, pulada: true });
      continue;
    }
    valendo[p.id] = escolhida.id;
    for (const e of escolhida.efeitos || []) {
      // pergunta pulada não desfaz campo que a obra já tem: mesma obra, mesmo preço
      if (pulada && e.tipo === 'campo' && temValor(parametros[e.campo])) continue;
      // Pulada que vale pelo campo (muro de 3 m digitado na calculadora): só o campo conta, sem a faixa, o aviso ou o
      // preço da opção. Assim o mesmo muro tem uma faixa só, com ou sem outras respostas (achado da conferência das
      // contas, 06/12/2026): sem resposta nenhuma o banco nem roda. Quem toca a opção leva tudo dela.
      if (peloCampo && e.tipo !== 'campo') continue;
      efeitos.push({ ...e, pergunta: p.id, opcao: escolhida.id });
    }
    const depois = variaveis(modelo, aplicarCampos(parametros, efeitos));
    for (const a of peloCampo ? [] : escolhida.avisoSe || []) {
      if (calcular(a.regra, depois)) efeitos.push({ tipo: 'aviso', texto: a.texto, pergunta: p.id, opcao: escolhida.id });
    }
    passos.push({ pergunta: p, aparece: true, parametros: antes, vars, escolhida, pulada, respondida: !pulada });
  }
  return { efeitos, valendo, passos };
}

/**
 * Os efeitos das respostas, na ordem das perguntas (o mesmo que o protótipo do banco, aplicar.mjs).
 * @param {object[]} perguntas as perguntas do tipo no banco
 * @param {Record<string, string>} respostas já limpas (limparRespostas)
 * @param {object} modelo
 * @param {Record<string, unknown>} parametros
 * @param {object[]} [ajustes] "ajustes" do tipo (valem sempre)
 * @returns {{efeitos: object[], valendo: Record<string, string>}}
 */
export function efeitosDasEscolhas(perguntas, respostas, modelo, parametros, ajustes = []) {
  const { efeitos, valendo } = percorrer(perguntas, respostas || {}, modelo, parametros || {}, ajustes);
  return { efeitos, valendo };
}

/** Divide as etapas que batem com o serviço; só a parte dentro de `onde` muda. `mudar` devolve null para tirar. */
function mexer(etapas, bate, onde, mudar) {
  const saida = [];
  for (const etapa of etapas) {
    if (!bate(etapa)) { saida.push(etapa); continue; }
    const lugares = lista(etapa.onde);
    const dentro = onde ? lugares.filter((l) => onde.includes(l)) : lugares;
    const fora = onde ? lugares.filter((l) => !onde.includes(l)) : [];
    if (!dentro.length) { saida.push(etapa); continue; }
    if (fora.length) saida.push({ ...etapa, onde: fora });
    const nova = mudar({ ...etapa, onde: dentro });
    if (nova) saida.push(nova);
  }
  return saida;
}

/**
 * Aplica os efeitos numa CÓPIA do modelo e dos parâmetros (a entrada não muda): campo; trocar, tirar, incluir; medida
 * (regra, somar, fator). Efeito sobre serviço ou local que não existe na obra não faz nada.
 * @returns {{modelo: object, parametros: object, precos: object[], faixas: object[], pendentes: object[], avisos: string[]}}
 */
export function aplicarEfeitos(modelo, parametros, efeitos) {
  const copia = structuredClone(modelo);
  let etapas = (copia.etapas || []).map((e) => ({ ...e, origem: e.servico }));
  const doServico = (s) => (e) => e.servico === s || e.origem === s;
  const de = (t) => efeitos.filter((e) => e.tipo === t);
  const onde = (e) => (e.onde ? lista(e.onde) : null);

  for (const e of de('trocar')) etapas = mexer(etapas, (x) => x.servico === e.de, onde(e), (x) => ({ ...x, servico: e.para }));
  for (const e of de('tirar')) etapas = mexer(etapas, doServico(e.servico), onde(e), () => null);
  for (const e of de('incluir')) etapas.push({ servico: e.servico, origem: e.servico, ordem: e.ordem, onde: lista(e.onde), medida: e.medida });
  const medidas = de('medida');
  for (const e of medidas.filter((m) => m.regra !== undefined)) etapas = mexer(etapas, doServico(e.servico), onde(e), (x) => ({ ...x, medida: e.regra }));
  for (const e of medidas.filter((m) => m.somar !== undefined)) etapas = mexer(etapas, doServico(e.servico), onde(e), (x) => ({ ...x, medida: `(${x.medida}) + (${e.somar})` }));
  for (const e of medidas.filter((m) => m.fator !== undefined && Number(m.fator) > 0)) {
    etapas = mexer(etapas, doServico(e.servico), onde(e), (x) => ({ ...x, medida: `(${x.medida}) * ${Number(e.fator)}` }));
  }

  copia.etapas = etapas.map(({ origem, ...resto }) => resto);
  const pendentes = new Map();
  for (const e of de('pendente')) {
    const ja = pendentes.get(e.falta);
    if (!ja || (e.semPreco && !ja.semPreco)) pendentes.set(e.falta, { falta: e.falta, semPreco: Boolean(e.semPreco), ...(e.peca ? { peca: e.peca } : {}), pergunta: e.pergunta, opcao: e.opcao });
  }
  return {
    modelo: copia,
    parametros: aplicarCampos(parametros, efeitos),
    // fator de preço só com número positivo: nunca valor negativo nem zero
    precos: de('preco').filter((e) => typeof e.fator === 'number' && Number.isFinite(e.fator) && e.fator > 0),
    faixas: de('faixa').filter((e) => typeof e.maximo === 'number' && Number.isFinite(e.maximo) && e.maximo > 0),
    pendentes: [...pendentes.values()],
    avisos: [...new Set(de('aviso').map((e) => e.texto))],
  };
}

/**
 * O fator de preço das escolhas para um item: { acrescimo, troca } (o produto dos fatores de cada modo), ou null
 * quando nenhuma escolha mexe no preço dele. Quem aplica com o multiplicador do padrão é orcamento.multiplicadorDaEscolha.
 * @param {object[]} precos os efeitos "preco" das respostas
 * @param {{servico: string, categoria: string, local?: string}} alvo local: a chave da regra de local do modelo
 * @returns {{acrescimo: number, troca: number}|null}
 */
export function fatorDasEscolhas(precos, { servico, categoria, local }) {
  let acrescimo = 1;
  let troca = 1;
  for (const p of precos || []) {
    if (!lista(p.servicos).includes(servico)) continue;
    if (p.categoria !== 'tudo' && p.categoria !== categoria) continue;
    if (p.onde && !lista(p.onde).includes(local)) continue;
    if (!(typeof p.fator === 'number' && Number.isFinite(p.fator) && p.fator > 0)) continue;
    if (p.modo === 'acrescimo') acrescimo *= p.fator; else troca *= p.fator;
  }
  if (acrescimo === 1 && troca === 1) return null;
  return { acrescimo: Number(acrescimo.toFixed(6)), troca: Number(troca.toFixed(6)) };
}

/**
 * Aplica as respostas numa CÓPIA do modelo e dos parâmetros, antes de estimar (mecanismo "aplicar-escolhas" do banco).
 * Pergunta pulada não desfaz campo que veio da calculadora ou da conferência. Não mexe no original.
 * @param {object} modelo dados/modelos/<tipo>.json
 * @param {Record<string, unknown>} parametros da obra (da calculadora, da frase ou da conferência)
 * @param {Record<string, string>} respostas { idDaPergunta: idDaOpcao | 'pulou' } (id inventado é ignorado)
 * @param {string} [padrao] 'economico' | 'medio' | 'alto' (sem ele, o dos parâmetros)
 * @param {object} detalhes conteúdo de dados/detalhes.json
 * @returns {{modelo: object, parametros: object, ajustes: object[], avisos: string[], pendentes: object[],
 *   precos: object[], faixas: object[], valendo: Record<string, string>, respostas: Record<string, string>}}
 *   ajustes: o que as respostas mudaram (campo, troca, medida, preço, faixa), cada um com a pergunta e a opção;
 *   parametros.detalhes: as respostas que valem ({versao, respostas}), para a obra guardar.
 */
export function aplicarEscolhas(modelo, parametros, respostas, padrao, detalhes) {
  const entrada = { ...(ehObjeto(parametros) ? parametros : {}) };
  delete entrada.detalhes;
  if (PADROES.includes(padrao)) entrada.padrao = padrao;
  const bloco = blocoDoTipo(detalhes, modelo?.tipo);
  const limpas = limparRespostas(bloco, respostas);
  if (!bloco) {
    return { modelo: structuredClone(modelo), parametros: entrada, ajustes: [], avisos: [], pendentes: [], precos: [], faixas: [], valendo: {}, respostas: {} };
  }
  const { efeitos, valendo } = percorrer(bloco.perguntas, limpas, modelo, entrada, bloco.ajustes || []);
  const feito = aplicarEfeitos(modelo, entrada, efeitos);
  const saida = { ...feito.parametros };
  if (Object.keys(limpas).length) saida.detalhes = { versao: VERSAO_DOS_DETALHES, respostas: limpas };
  return {
    modelo: feito.modelo,
    parametros: saida,
    ajustes: efeitos.filter((e) => !['aviso', 'pendente'].includes(e.tipo)).map((e) => ({ ...e })),
    avisos: feito.avisos,
    pendentes: feito.pendentes,
    precos: feito.precos,
    faixas: feito.faixas,
    valendo,
    respostas: limpas,
  };
}

/**
 * Os campos da obra que as RESPOSTAS mudam (pergunta respondida, não pulada): o pé-direito "Alto: 3,20 m", a altura
 * "3,0 m" do muro, a fundura da piscina, o portão do muro... A conferência ("Criar obra") mostra esses valores nos
 * campos, marcados como "Da sua resposta no Detalhar a obra", em vez do valor da calculadora ou do valor inicial do app
 * (achado da conferência de uso e das contas, 06/12/2026). Pura.
 * @returns {Record<string, {valor: number|boolean, pergunta: string, opcao: string, rotulo: string}>}
 */
export function camposDasRespostas(modelo, parametros, respostas, padrao, detalhes) {
  const saida = {};
  if (!ehObjeto(modelo)) return saida;
  const ap = aplicarEscolhas(modelo, parametros, respostas, padrao, detalhes);
  for (const e of ap.ajustes) {
    if (e.tipo !== 'campo' || !e.pergunta || !ap.respostas[e.pergunta] || ap.respostas[e.pergunta] === PULOU) continue;
    saida[e.campo] = {
      valor: e.valor, pergunta: e.pergunta, opcao: e.opcao, rotulo: copiaDeTexto(opcaoDaPergunta(detalhes, modelo.tipo, e.pergunta, e.opcao)?.rotulo),
    };
  }
  return saida;
}

/**
 * O número que a pessoa deixou no campo da conferência vence a resposta da conversa: a resposta cujo campo não bate
 * com o que foi digitado sai das escolhas (a pergunta passa a valer pelo campo, como pulada). Assim a obra nunca
 * nasce com um número diferente do que a pessoa viu e confirmou (achado da conferência, 06/12/2026). Pura.
 * @param {object} modelo
 * @param {Record<string, unknown>} parametros já conferidos (estimador.completar)
 * @param {Record<string, string>} respostas
 * @param {string} padrao
 * @param {object} detalhes o banco
 * @param {string[]} digitados os campos que a pessoa mandou (os que estavam na conferência)
 * @returns {{respostas: Record<string, string>, tiradas: Array<{pergunta: string, opcao: string, campo: string,
 *   rotulo: string, valor: number|boolean, digitado: unknown}>}}
 */
export function campoDigitadoVence(modelo, parametros, respostas, padrao, detalhes, digitados = []) {
  const bloco = ehObjeto(modelo) ? blocoDoTipo(detalhes, modelo.tipo) : null;
  let atuais = limparRespostas(bloco, respostas);
  const tiradas = [];
  const vistos = new Set(Array.isArray(digitados) ? digitados : []);
  for (let volta = 0; volta < 5; volta += 1) {
    const campos = camposDasRespostas(modelo, parametros, atuais, padrao, detalhes);
    const contra = Object.entries(campos).filter(([campo, c]) => vistos.has(campo) && temValor(parametros?.[campo])
      && Number(parametros[campo]) !== Number(c.valor));
    if (!contra.length) break;
    const proximas = { ...atuais };
    for (const [campo, c] of contra) {
      if (!Object.hasOwn(proximas, c.pergunta)) continue;
      delete proximas[c.pergunta];
      tiradas.push({ pergunta: c.pergunta, opcao: c.opcao, campo, rotulo: c.rotulo, valor: c.valor, digitado: parametros[campo] });
    }
    atuais = limparRespostas(bloco, proximas);
  }
  return { respostas: atuais, tiradas };
}

function modeloDasBases(parametros, bases) {
  const tipo = parametros?.tipo;
  if (ehObjeto(bases?.modelo) && (!tipo || bases.modelo.tipo === tipo)) return bases.modelo;
  const modelos = Array.isArray(bases?.modelos) ? bases.modelos : Object.values(ehObjeto(bases?.modelos) ? bases.modelos : {});
  return modelos.find((m) => m && m.tipo === tipo) ?? null;
}

/**
 * Estima a obra com as respostas guardadas em `parametros.detalhes` (mecanismo "guardar-escolhas"): é por aqui que
 * passa todo caminho que estima ou estima de novo (criar a obra, prévia do custo, calculadora). Sem respostas (ou sem o
 * banco), é exatamente estimador.estimar: a obra sem o campo dá o mesmo preço de antes.
 * Os itens ganham `fatorDaEscolha` quando uma resposta mexe no preço deles; `parametros.detalhes` volta só com as
 * respostas que valem. `escolhas` traz o que a tela mostra: ajustes, avisos, pendentes e a faixa por serviço.
 * @param {Record<string, unknown>} parametros com `detalhes: {versao, respostas}` (opcional)
 * @param {import('./estimador.js').Bases & {detalhes?: object}} bases detalhes: conteúdo de dados/detalhes.json
 * @returns {import('./estimador.js').Estimativa & {escolhas: null|{ajustes: object[], avisos: string[],
 *   pendentes: object[], faixas: object[], valendo: Record<string, string>, respostas: Record<string, string>}}}
 */
export function estimarComEscolhas(parametros, bases) {
  const guardados = detalhesGuardaveis(parametros?.detalhes);
  const modelo = modeloDasBases(parametros, bases);
  const bloco = modelo ? blocoDoTipo(bases?.detalhes, modelo.tipo) : null;
  if (!guardados || !bloco) return { ...estimar(parametros, bases), escolhas: null };
  const ap = aplicarEscolhas(modelo, { ...parametros, tipo: modelo.tipo }, guardados.respostas, parametros.padrao, bases.detalhes);
  const precos = ap.precos;
  const estimativa = estimar(ap.parametros, {
    ...bases,
    modelo: ap.modelo,
    modelos: undefined,
    ...(precos.length ? { fatorDaEscolha: (alvo) => fatorDasEscolhas(precos, alvo) } : {}),
  });
  return {
    ...estimativa,
    escolhas: {
      ajustes: ap.ajustes, avisos: ap.avisos, pendentes: ap.pendentes, faixas: ap.faixas, valendo: ap.valendo, respostas: ap.respostas,
    },
  };
}

/**
 * O orçamento da estimativa (orcamento.orcamentoDaObra) com a faixa por serviço das escolhas (mecanismo
 * "faixa-por-servico"): os serviços que o banco manda (chão fraco, declive, vão grande...) alargam só o topo da faixa;
 * o total e o mínimo não mudam. Sem escolha de faixa, é o orçamento de sempre.
 * @param {{itens: object[], etapas: object[], escolhas?: object|null}} estimativa
 * @param {import('./orcamento.js').ContextoDePreco} contexto
 * @returns {ReturnType<typeof orcamentoDaObra> & {porServico: Record<string, number>}}
 */
export function orcamentoComEscolhas(estimativa, contexto) {
  const itens = estimativa?.itens || [];
  const etapas = estimativa?.etapas || [];
  // a mesma conta da obra criada (Resumo, Orçamento e planilha): orcamento.orcamentoDaObra com a faixa por serviço
  const orcamento = orcamentoDaObra(itens, contexto, { etapas, faixas: estimativa?.escolhas?.faixas || [] });
  const servicoDaEtapa = new Map(etapas.map((e) => [e.id, e.servico]));
  const porServico = {};
  for (const item of itens) {
    if (!itemAtivo(item)) continue;
    const { valor } = valorDoItem(item, contexto);
    if (valor === null) continue;
    const servico = servicoDaEtapa.get(item.etapa) ?? '';
    porServico[servico] = (porServico[servico] ?? 0) + valor;
  }
  return { ...orcamento, porServico };
}

/**
 * As escolhas do "Detalhar a obra" guardadas numa obra JÁ CRIADA (`obra.parametros.detalhes`), aplicadas de novo pela
 * mesma regra (aplicarEscolhas, com o banco): a faixa por serviço, os avisos e o que ficou com preço aproximado ou sem
 * preço de referência. É o que o Resumo, o Orçamento e a planilha da obra usam para mostrar a mesma faixa e os mesmos
 * avisos da calculadora e da conversa (mesma obra, mesmas respostas, mesmo preço e mesma faixa).
 * Não muda nada na obra e não estima de novo: os itens gravados continuam valendo (revisões incluídas).
 * @param {{tipo?: string, padrao?: string, parametros?: {tipo?: string, padrao?: string, detalhes?: unknown}}} obra
 * @param {{modelo: object, detalhes: object}} fontes o modelo do tipo da obra e o banco dados/detalhes.json
 * @returns {null|{respostas: Record<string, string>, valendo: Record<string, string>, ajustes: object[],
 *   faixas: object[], avisos: string[], pendentes: object[],
 *   linhas: Array<{tipo: 'aviso'|'sem-preco'|'aproximado', texto: string}>, aviso: string}}
 *   null: obra sem escolhas, sem o banco, ou com modelo de outro tipo. aviso: o selo do banco ("exemplo, a revisar por
 *   engenheiro"), para a linha discreta da tela.
 */
export function escolhasDaObra(obra, fontes = {}) {
  const { modelo, detalhes } = fontes || {};
  const parametros = ehObjeto(obra?.parametros) ? obra.parametros : null;
  const guardados = detalhesGuardaveis(parametros?.detalhes);
  if (!guardados || !ehObjeto(modelo) || !blocoDoTipo(detalhes, modelo.tipo)) return null;
  const tipo = parametros.tipo ?? obra.tipo;
  if (tipo !== undefined && tipo !== modelo.tipo) return null;
  const padrao = PADROES.includes(parametros.padrao) ? parametros.padrao : obra.padrao;
  const ap = aplicarEscolhas(modelo, { ...parametros, tipo: modelo.tipo }, guardados.respostas, padrao, detalhes);
  const escolhas = {
    respostas: ap.respostas, valendo: ap.valendo, ajustes: ap.ajustes, faixas: ap.faixas, avisos: ap.avisos, pendentes: ap.pendentes,
  };
  return { ...escolhas, linhas: linhasDasEscolhas(escolhas, detalhes, modelo.tipo), aviso: copiaDeTexto(detalhes.aviso) };
}

/**
 * As linhas que a tela mostra das escolhas (só para quem vê preço: a tela decide pelas permissões), na ordem: os
 * avisos do banco; "Sem preço de referência para <peça>: fica fora do total."; "<opção>: preço aproximado.". Quando o
 * "o que é isso?" da opção manda confirmar (estrutura, terreno, elétrica), a linha termina com a mesma frase
 * ("Confirme com o engenheiro ou o arquiteto."). Textos do banco, para entrar na tela como texto (nunca como HTML).
 * Sem repetir linha.
 * @param {{avisos?: string[], pendentes?: object[]}|null} escolhas
 * @param {object} detalhes o banco
 * @param {string} tipo
 * @returns {Array<{tipo: 'aviso'|'sem-preco'|'aproximado', texto: string}>}
 */
export function linhasDasEscolhas(escolhas, detalhes, tipo) {
  const linhas = [];
  const vistos = new Set();
  const por = (t, texto) => {
    if (typeof texto !== 'string' || !texto.trim() || vistos.has(texto)) return;
    vistos.add(texto);
    linhas.push({ tipo: t, texto });
  };
  for (const texto of escolhas?.avisos || []) por('aviso', texto);
  const pendentes = Array.isArray(escolhas?.pendentes) ? escolhas.pendentes : [];
  const opcaoDe = (p) => opcaoDaPergunta(detalhes, tipo, p.pergunta, p.opcao);
  // estrutura, terreno, elétrica: a linha termina como o "o que é isso?" da opção no banco ("Confirme com o ...")
  const confirme = (p) => {
    const frase = (copiaDeTexto(opcaoDe(p)?.oQueE).match(/Confirme com [^.]*\./g) || []).pop();
    return frase ? ` ${frase}` : '';
  };
  for (const p of pendentes.filter((x) => x && x.semPreco)) {
    const peca = copiaDeTexto(p.peca) || copiaDeTexto(opcaoDe(p)?.rotulo);
    if (peca) por('sem-preco', `Sem preço de referência para ${peca}: fica fora do total.${confirme(p)}`);
  }
  for (const p of pendentes.filter((x) => x && !x.semPreco)) {
    const rotulo = copiaDeTexto(opcaoDe(p)?.rotulo);
    if (rotulo) por('aproximado', `${rotulo}: preço aproximado.${confirme(p)}`);
  }
  return linhas;
}

/** Como fica o preço de uma opção, pelo banco: com referência, aproximado ou sem preço de referência (e a peça). */
function precoDaOpcao(opcao) {
  const pendentes = (opcao.efeitos || []).filter((e) => e.tipo === 'pendente');
  const semPreco = pendentes.filter((e) => e.semPreco);
  // As peças juntam com vírgula: cada uma já pode ter "e" dentro ("o cano de cobre e o dreno do ar, as placas e o
  // reservatório"), e "… e … e …" fica estranho.
  if (semPreco.length) return { preco: 'sem-referencia', peca: [...new Set(semPreco.map((e) => e.peca).filter(Boolean))].join(', ') };
  if (pendentes.length) return { preco: 'aproximado' };
  return { preco: 'referencia' };
}

const copiaDeTexto = (t) => (typeof t === 'string' ? t : '');
const copiaDeLista = (l) => (Array.isArray(l) ? l.filter((t) => typeof t === 'string') : []);

/**
 * As perguntas do tipo, na ordem do banco (a ordem de impacto), com as condições já resolvidas (mecanismo "condicoes"):
 * só as que aparecem com as respostas de agora; em cada uma, só as opções que aparecem.
 * Cada pergunta traz: os textos do banco; `avisos` ("avisoSe" da pergunta que batem agora); `aviso` (o fixo);
 * `base` (a opção que a calculadora já supõe); `vale` (a opção que vale agora: a resposta, ou a base, ou a de
 * "baseQuando"); `resposta` (o que a pessoa respondeu, ou 'pulou', ou null); `maisComum` (a indicação do banco do que é
 * mais comum no padrão); `indicada` ({opcao, por}: a resposta de outra pergunta já indica esta opção, pelo "sugere").
 * Cada opção traz os textos do banco, `comumNoPadrao`, `maisComum`, `avisos` (o "avisoSe" que aparece se a pessoa
 * escolher) e `preco` ('referencia' | 'aproximado' | 'sem-referencia', com a `peca` que fica fora do total).
 * Nada muda até a pessoa confirmar. A IA não escolhe pela pessoa: só explica estes textos.
 * @param {string} tipo
 * @param {Record<string, unknown>} parametros da obra
 * @param {Record<string, string>} respostas
 * @param {string} [padrao]
 * @param {{detalhes: object, modelo: object}} fontes
 * @returns {object[]}
 */
export function perguntasDaObra(tipo, parametros, respostas, padrao, fontes = {}) {
  const { detalhes, modelo } = fontes || {};
  const bloco = blocoDoTipo(detalhes, tipo);
  if (!bloco || !ehObjeto(modelo) || modelo.tipo !== tipo) return [];
  const entrada = { ...(ehObjeto(parametros) ? parametros : {}), tipo };
  delete entrada.detalhes;
  const pd = PADROES.includes(padrao) ? padrao : (PADROES.includes(entrada.padrao) ? entrada.padrao : 'medio');
  entrada.padrao = pd;
  const limpas = limparRespostas(bloco, respostas);
  const { valendo, passos } = percorrer(bloco.perguntas, limpas, modelo, entrada, bloco.ajustes || []);

  // "sugere": a opção respondida indica a opção de outra pergunta (nada muda até a pessoa confirmar)
  const indicadas = {};
  for (const passo of passos) {
    if (!passo.respondida || !ehObjeto(passo.escolhida?.sugere)) continue;
    for (const [q, o] of Object.entries(passo.escolhida.sugere)) if (!indicadas[q]) indicadas[q] = { opcao: o, por: passo.pergunta.id };
  }

  const saida = [];
  for (const passo of passos) {
    if (!passo.aparece) continue;
    const p = passo.pergunta;
    const opcoesVisiveis = p.opcoes.filter((o) => aparece(o.se, valendo, passo.vars));
    const maisComum = p.padrao?.[pd] ?? null;
    const indicada = indicadas[p.id] && opcoesVisiveis.some((o) => o.id === indicadas[p.id].opcao) ? { ...indicadas[p.id] } : null;
    saida.push({
      id: p.id,
      texto: copiaDeTexto(p.texto),
      porque: copiaDeTexto(p.porque),
      ...(p.ajuda ? { ajuda: copiaDeTexto(p.ajuda) } : {}),
      ...(p.nota ? { nota: copiaDeTexto(p.nota) } : {}),
      ...(p.aviso ? { aviso: copiaDeTexto(p.aviso) } : {}),
      estrutural: p.estrutural === true,
      avisos: (p.avisoSe || []).filter((a) => calcular(a.regra, passo.vars)).map((a) => copiaDeTexto(a.texto)),
      base: (p.opcoes.find((o) => o.base) || {}).id ?? null,
      vale: valendo[p.id] ?? null,
      resposta: Object.hasOwn(limpas, p.id) ? limpas[p.id] : null,
      maisComum: opcoesVisiveis.some((o) => o.id === maisComum) ? maisComum : null,
      indicada,
      opcoes: opcoesVisiveis.map((o) => {
        const comCampos = aplicarCampos(passo.parametros, (o.efeitos || []).filter((e) => e.tipo === 'campo'));
        const varsDaOpcao = (o.avisoSe || []).length ? variaveis(modelo, comCampos) : null;
        return {
          id: o.id,
          rotulo: copiaDeTexto(o.rotulo),
          oQueE: copiaDeTexto(o.oQueE),
          pros: copiaDeLista(o.pros),
          contras: copiaDeLista(o.contras),
          comum: copiaDeTexto(o.comum?.texto),
          comumNoPadrao: lista(o.comum?.padroes).includes(pd),
          maisComum: o.id === maisComum,
          base: o.base === true,
          estrutural: o.estrutural === true || p.estrutural === true,
          avisos: varsDaOpcao ? (o.avisoSe || []).filter((a) => calcular(a.regra, varsDaOpcao)).map((a) => copiaDeTexto(a.texto)) : [],
          avisosFixos: (o.efeitos || []).filter((e) => e.tipo === 'aviso').map((e) => copiaDeTexto(e.texto)),
          origens: [...new Set((o.efeitos || []).filter((e) => e.origem).map((e) => copiaDeTexto(e.origem)))],
          ...precoDaOpcao(o),
        };
      }),
    });
  }
  return saida;
}

/**
 * O que vale para o tipo além das perguntas: nome, campos a confirmar (suítes, vagas, varanda), perguntas "ligadas"
 * (esgoto abre a fossa; muro abre o muro), o que fica fora do preço (calhas do galpão) e o aviso do banco.
 * @returns {{nome: string, aviso: string, exemplo: boolean, camposAConfirmar: object[], ligados: object[],
 *   foraDoPreco: object[]}|null}
 */
export function extrasDoTipo(detalhes, tipo) {
  const bloco = blocoDoTipo(detalhes, tipo);
  if (!bloco) return null;
  return {
    nome: copiaDeTexto(bloco.nome),
    aviso: copiaDeTexto(detalhes.aviso),
    exemplo: detalhes.exemplo === true,
    camposAConfirmar: structuredClone(bloco.camposAConfirmar || []),
    ligados: structuredClone(bloco.ligados || []),
    foraDoPreco: structuredClone(bloco.foraDoPreco || []),
  };
}

/**
 * Para a pergunta da vez, quanto cada opção muda o total da obra (centavos), pelo estimador e pela tabela de preços do
 * app, com as mesmas composições: a conta é do app, nunca da IA. A tela mostra "+R$ 12.900" ao lado de cada opção
 * (só para quem pode ver preço: permissoes/papeis decidem).
 * - pergunta da vez: `bases.pergunta` (se aparece agora) ou a primeira que aparece e ainda não tem resposta;
 * - `diferenca`: o total com a opção menos o total de agora (a opção que vale agora dá 0);
 * - `mostrarValor` false quando a opção deixa uma peça sem preço de referência e a conta dá negativa (a tela não mostra
 *   valor nenhum como preço da opção, só "sem preço de referência para" a peça);
 * - `jaNoPadrao`: troca de acabamento que o padrão já paga (a diferença dá zero): "o padrão alto já conta um
 *   acabamento assim".
 * - `maximoSobe`: quanto o máximo da faixa sobe com a opção (centavos, 0 se não sobe): opção que só alarga a faixa
 *   (chão fraco, "Não sei") não muda o total, mas a tela diz "o preço máximo pode subir R$ X".
 * `bases.memoria` (Map, opcional) guarda as contas já feitas.
 * @param {string} tipo
 * @param {Record<string, unknown>} parametros
 * @param {Record<string, string>} respostas
 * @param {string} padrao
 * @param {{detalhes: object, modelo: object, composicoes: object, contexto: object, pergunta?: string, hoje?: string}} bases
 * @returns {null|{pergunta: string, total: number, faixa: {minimo: number, maximo: number}, opcoes: Array<{id: string,
 *   total: number, diferenca: number, faixa: {minimo: number, maximo: number}, maximoSobe: number, preco: string,
 *   peca?: string, mostrarValor: boolean, jaNoPadrao: boolean}>}}
 */
export function efeitoDeCadaOpcao(tipo, parametros, respostas, padrao, bases = {}) {
  const { detalhes, modelo, composicoes } = bases || {};
  const perguntas = perguntasDaObra(tipo, parametros, respostas, padrao, { detalhes, modelo });
  if (!perguntas.length || !composicoes) return null;
  const limpas = limparRespostas(blocoDoTipo(detalhes, tipo), respostas);
  const daVez = perguntas.find((p) => p.id === bases.pergunta) || perguntas.find((p) => p.resposta === null);
  if (!daVez) return null;
  const orcar = orcador(tipo, parametros, padrao, bases);
  const agora = orcar(limpas);
  const opcoesDoBanco = new Map((blocoDoTipo(detalhes, tipo).perguntas.find((p) => p.id === daVez.id)?.opcoes || []).map((o) => [o.id, o]));
  return {
    pergunta: daVez.id,
    total: agora.total,
    faixa: { minimo: agora.minimo, maximo: agora.maximo },
    opcoes: daVez.opcoes.map((o) => {
      const r = o.id === daVez.vale && limpas[daVez.id] !== undefined && limpas[daVez.id] !== PULOU ? agora : orcar({ ...limpas, [daVez.id]: o.id });
      const diferenca = r.total - agora.total;
      const doBanco = opcoesDoBanco.get(o.id) || {};
      const trocaQueSobe = (doBanco.efeitos || []).some((e) => e.tipo === 'preco' && e.modo !== 'acrescimo' && e.fator > 1);
      return {
        id: o.id,
        total: r.total,
        diferenca,
        faixa: { minimo: r.minimo, maximo: r.maximo },
        maximoSobe: Math.max(0, r.maximo - agora.maximo),
        preco: o.preco,
        ...(o.peca ? { peca: o.peca } : {}),
        mostrarValor: !(o.preco === 'sem-referencia' && diferenca < 0),
        jaNoPadrao: trocaQueSobe && diferenca === 0,
      };
    }),
  };
}

/**
 * A conta de um conjunto de respostas (total e faixa), pelo estimador e pela tabela de preços, com as mesmas bases do
 * efeitoDeCadaOpcao. `bases.memoria` (um Map) guarda as contas já feitas: a tela pede as mesmas várias vezes.
 */
function orcador(tipo, parametros, padrao, bases) {
  const { detalhes, modelo, composicoes, contexto } = bases || {};
  const pd = PADROES.includes(padrao) ? padrao : (PADROES.includes(parametros?.padrao) ? parametros.padrao : 'medio');
  const base = { ...(ehObjeto(parametros) ? parametros : {}), tipo, padrao: pd };
  const memoria = bases && bases.memoria instanceof Map ? bases.memoria : null;
  return (rs) => {
    const chave = memoria ? JSON.stringify(Object.keys(rs).sort().map((k) => [k, rs[k]])) : '';
    if (memoria && memoria.has(chave)) return memoria.get(chave);
    let n = 0;
    const est = estimarComEscolhas(
      { ...base, ...(Object.keys(rs).length ? { detalhes: { versao: VERSAO_DOS_DETALHES, respostas: rs } } : { detalhes: undefined }) },
      { composicoes, modelo, detalhes, novoId: () => `d${(n += 1)}`, hoje: bases.hoje ?? null },
    );
    const o = orcamentoComEscolhas(est, contexto);
    const conta = { total: o.total, minimo: o.minimo, maximo: o.maximo };
    if (memoria) memoria.set(chave, conta);
    return conta;
  };
}

/**
 * O que cada resposta mudou, na ordem em que a pessoa respondeu (`ordem`, ids de pergunta): para cada uma, o total com
 * as respostas de antes mais ela, menos o total só com as de antes. É a mesma conta do cartão na hora da escolha, então
 * o resumo e o balão mostram o número que a pessoa viu; e as diferenças somam a mudança inteira do total. Pergunta
 * pulada não muda nada e fica de fora. A conta é do app, nunca da IA.
 * @param {string} tipo
 * @param {Record<string, unknown>} parametros
 * @param {Record<string, string>} respostas
 * @param {string[]} ordem
 * @param {string} padrao
 * @param {{detalhes: object, modelo: object, composicoes: object, contexto: object, hoje?: string, memoria?: Map}} bases
 * @returns {Record<string, {id: string, total: number, diferenca: number, faixa: {minimo: number, maximo: number},
 *   maximoSobe: number, preco: string, peca?: string, mostrarValor: boolean, jaNoPadrao: boolean}>}
 */
export function mudancasEmOrdem(tipo, parametros, respostas, ordem, padrao, bases = {}) {
  const { detalhes, modelo, composicoes } = bases || {};
  const bloco = blocoDoTipo(detalhes, tipo);
  if (!bloco || !composicoes || !ehObjeto(respostas)) return {};
  const limpas = limparRespostas(bloco, respostas);
  const orcar = orcador(tipo, parametros, padrao, bases);
  const saida = {};
  let antes = {};
  let contaAntes = orcar(antes);
  for (const id of Array.isArray(ordem) ? ordem : []) {
    if (typeof id !== 'string' || !Object.hasOwn(limpas, id) || Object.hasOwn(antes, id)) continue;
    const depois = limparRespostas(bloco, { ...antes, [id]: limpas[id] });
    if (limpas[id] === PULOU || !Object.hasOwn(depois, id)) {
      antes = depois;
      continue;
    }
    const contaDepois = orcar(depois);
    const daPergunta = perguntasDaObra(tipo, parametros, antes, padrao, { detalhes, modelo }).find((p) => p.id === id);
    const opcao = daPergunta ? daPergunta.opcoes.find((o) => o.id === limpas[id]) : null;
    if (opcao) {
      const diferenca = contaDepois.total - contaAntes.total;
      const doBanco = opcaoDaPergunta(detalhes, tipo, id, opcao.id) || {};
      const trocaQueSobe = (doBanco.efeitos || []).some((e) => e.tipo === 'preco' && e.modo !== 'acrescimo' && e.fator > 1);
      saida[id] = {
        id: opcao.id,
        total: contaDepois.total,
        diferenca,
        faixa: { minimo: contaDepois.minimo, maximo: contaDepois.maximo },
        maximoSobe: Math.max(0, contaDepois.maximo - contaAntes.maximo),
        preco: opcao.preco,
        ...(opcao.peca ? { peca: opcao.peca } : {}),
        mostrarValor: !(opcao.preco === 'sem-referencia' && diferenca < 0),
        jaNoPadrao: trocaQueSobe && diferenca === 0,
      };
    }
    antes = depois;
    contaAntes = contaDepois;
  }
  return saida;
}

/**
 * A diferença de preço de uma opção como a tela mostra: redonda, porque a faixa é redonda em R$ 100 e os centavos
 * dariam uma certeza que a conta não tem. Até R$ 1.000, de R$ 10 em R$ 10; acima, de R$ 100 em R$ 100. A conta
 * continua em centavos inteiros; só o texto arredonda. Diferença pequena demais para R$ 10 volta 0 (a tela diz "muda
 * menos de R$ 10").
 * @param {number} centavos
 * @returns {number} centavos inteiros
 */
export function diferencaNaTela(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos) || centavos === 0) return 0;
  const passo = Math.abs(centavos) < 100000 ? 1000 : 10000;
  const r = Math.sign(centavos) * Math.round(Math.abs(centavos) / passo) * passo;
  return r === 0 ? 0 : r;
}
