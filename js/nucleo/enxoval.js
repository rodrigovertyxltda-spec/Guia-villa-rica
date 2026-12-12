// Enxoval da casa nova (pedido do dono, 12/12/2026: "enxoval sugerido" com a "quantidade de pessoal"): a lista do que
// costuma faltar na mudança, por cômodo, com a quantidade contada pelos cômodos da obra (quartos e banheiros) e pelas
// pessoas que moram na casa (adultos e crianças), e o preço de referência, de exemplo, de cada item no padrão escolhido.
// A base fica em dados/enxoval.json; aqui só as contas, puras (rodam também no Node): sem tela, sem banco, sem rede.
//
// Regras de quantidade (dados/enxoval.json, campo `conta` de cada item), todas explicáveis numa frase:
//   casa          n por casa                                    ("1 por casa")
//   comodo        n por cômodo: quarto e banheiro pela obra; sala, cozinha e área de serviço contam 1
//   comodos       a soma, cômodo por cômodo                     ("1 por quarto, 1 por banheiro, 2 na sala…")
//   pessoa        n por adulto e n por criança, com um mínimo   ("3 por pessoa")
//   camaCasal     1 cama de casal para os dois primeiros adultos (ou para quem mora sozinho); × n
//   camaSolteiro  1 cama de solteiro para cada outra pessoa; × n
// Preço: centavos inteiros, de uma unidade, no padrão escolhido (economico = faixa baixa, medio = média, alto = alta).
// Sempre de referência, de exemplo: a tela e o texto dizem isso junto do valor.

export const PADROES_DO_ENXOVAL = Object.freeze(['economico', 'medio', 'alto']);
export const NOMES_DOS_PADROES = Object.freeze({ economico: 'Econômico', medio: 'Médio', alto: 'Alto' });
export const NOMES_DAS_FAIXAS = Object.freeze({ economico: 'baixa', medio: 'média', alto: 'alta' });
export const SITUACOES = Object.freeze(['falta', 'tenho', 'comprei']);
export const AVISO_DO_PRECO = 'Preços de referência, de exemplo. Confira na loja antes de comprar.';

export const LIMITES = Object.freeze({
  adultos: Object.freeze({ minimo: 1, maximo: 12, padrao: 2 }),
  criancas: Object.freeze({ minimo: 0, maximo: 12, padrao: 0 }),
  quartos: Object.freeze({ minimo: 1, maximo: 8, padrao: 2 }),
  banheiros: Object.freeze({ minimo: 1, maximo: 6, padrao: 1 }),
});
export const MAXIMO_DE_EXTRAS = 60;
export const TAMANHO_DO_NOME = 60;
export const MAXIMO_POR_ITEM = 99;

const COMODOS_FIXOS = Object.freeze({ sala: 1, cozinha: 1, servico: 1 });
const NOME_DO_COMODO = Object.freeze({
  quarto: ['quarto', 'quartos'], banheiro: ['banheiro', 'banheiros'], sala: ['na sala', 'na sala'],
  cozinha: ['na cozinha', 'na cozinha'], servico: ['na área de serviço', 'na área de serviço'],
});

function inteiro(valor, { minimo, maximo, padrao }) {
  const n = typeof valor === 'string' ? Number(valor.replace(',', '.')) : Number(valor);
  if (valor === null || valor === undefined || valor === '' || !Number.isFinite(n)) return padrao;
  return Math.min(maximo, Math.max(minimo, Math.round(n)));
}

/** Adultos e crianças, dentro dos limites (adultos: 1 a 12; crianças: 0 a 12). */
export function normalizarPessoas(p = {}) {
  return { adultos: inteiro(p && p.adultos, LIMITES.adultos), criancas: inteiro(p && p.criancas, LIMITES.criancas) };
}

/** Quartos e banheiros, dentro dos limites (quartos: 1 a 8; banheiros: 1 a 6). */
export function normalizarCasa(c = {}) {
  return { quartos: inteiro(c && c.quartos, LIMITES.quartos), banheiros: inteiro(c && c.banheiros, LIMITES.banheiros) };
}

export function normalizarPadrao(padrao) {
  return PADROES_DO_ENXOVAL.includes(padrao) ? padrao : 'medio';
}

/**
 * O que a obra já sabe da casa: quartos e banheiros (parâmetros da obra) e, se a frase disse, quantas pessoas moram.
 * `sabe` diz o que veio da obra (o resto é o padrão, para a pessoa conferir).
 * @param {object|null} obra
 * @returns {{casa: {quartos: number, banheiros: number}, pessoas: {adultos: number, criancas: number}|null,
 *   padrao: string, sabe: {quartos: boolean, banheiros: boolean, pessoas: boolean}}}
 */
export function oQueAObraSabe(obra) {
  const p = obra && obra.parametros && typeof obra.parametros === 'object' ? obra.parametros : {};
  const numero = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  const quartos = numero(p.quartos);
  const banheiros = numero(p.banheiros);
  const moradores = numero(p.pessoas) ?? numero(p.moradores);
  let pessoas = null;
  if (moradores) {
    // A obra só sabe quantas pessoas: as duas primeiras contam como adultos, o resto como crianças (a tela pede para conferir).
    const adultos = Math.min(2, Math.round(moradores));
    pessoas = normalizarPessoas({ adultos, criancas: Math.round(moradores) - adultos });
  }
  return {
    casa: normalizarCasa({ quartos, banheiros }),
    pessoas,
    padrao: normalizarPadrao(obra && (obra.padrao || p.padrao)),
    sabe: { quartos: quartos !== null, banheiros: banheiros !== null, pessoas: pessoas !== null },
  };
}

/** Quantos cômodos de cada tipo a casa tem. */
export function comodosDaCasa(casa) {
  const c = normalizarCasa(casa);
  return { quarto: c.quartos, banheiro: c.banheiros, ...COMODOS_FIXOS };
}

/** Camas: 1 de casal para os dois primeiros adultos (ou para quem mora sozinho); 1 de solteiro para cada outra pessoa. */
export function camas(pessoas) {
  const p = normalizarPessoas(pessoas);
  return { casal: p.adultos >= 1 ? 1 : 0, solteiro: Math.max(0, p.adultos - 2) + p.criancas };
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const vezes = (n) => (n === 1 ? '' : ` × ${n}`);

/**
 * A quantidade de um item da base e a frase que explica a conta.
 * @param {{conta: object}} item
 * @param {{quartos: number, banheiros: number}} casa
 * @param {{adultos: number, criancas: number}} pessoas
 * @returns {{quantidade: number, regra: string}}
 */
export function quantidadeDoItem(item, casa, pessoas) {
  const conta = item && item.conta && typeof item.conta === 'object' ? item.conta : { tipo: 'casa', n: 1 };
  const n = Number.isFinite(conta.n) && conta.n > 0 ? conta.n : 1;
  const comodos = comodosDaCasa(casa);
  const p = normalizarPessoas(pessoas);
  const limitar = (q) => Math.min(MAXIMO_POR_ITEM, Math.max(0, Math.round(q)));
  switch (conta.tipo) {
    case 'comodo': {
      const qual = Object.hasOwn(comodos, conta.comodo) ? conta.comodo : 'sala';
      const [um, varios] = NOME_DO_COMODO[qual];
      if (qual === 'quarto' || qual === 'banheiro') {
        return { quantidade: limitar(n * comodos[qual]), regra: `${n} por ${um} (${plural(comodos[qual], um, varios)})` };
      }
      return { quantidade: limitar(n), regra: `${n} ${um}` };
    }
    case 'comodos': {
      const por = conta.por && typeof conta.por === 'object' ? conta.por : {};
      let total = 0;
      const partes = [];
      for (const [qual, cada] of Object.entries(por)) {
        if (!Object.hasOwn(comodos, qual) || !(Number(cada) > 0)) continue;
        total += Number(cada) * comodos[qual];
        const [um] = NOME_DO_COMODO[qual];
        partes.push(qual === 'quarto' || qual === 'banheiro' ? `${cada} por ${um}` : `${cada} ${um}`);
      }
      return { quantidade: limitar(total), regra: partes.join(', ') };
    }
    case 'pessoa': {
      const a = Number(conta.adulto) || 0;
      const c = Number(conta.crianca) || 0;
      const minimo = Number(conta.minimo) || 0;
      const bruto = Math.ceil(a * p.adultos + c * p.criancas);
      const total = Math.max(minimo, bruto);
      const porPessoa = a === c ? `${a} por pessoa` : `${a} por adulto e ${c} por criança`;
      const quem = [plural(p.adultos, 'adulto', 'adultos'), p.criancas ? plural(p.criancas, 'criança', 'crianças') : ''].filter(Boolean).join(' e ');
      return { quantidade: limitar(total), regra: `${porPessoa} (${quem})${minimo > bruto ? `, no mínimo ${minimo}` : ''}` };
    }
    case 'camaCasal': {
      const k = camas(p).casal;
      return { quantidade: limitar(n * k), regra: n === 1 ? '1 cama de casal para os dois primeiros adultos' : `${n} por cama de casal` };
    }
    case 'camaSolteiro': {
      const k = camas(p).solteiro;
      const quem = k ? `${plural(k, 'cama', 'camas')}` : 'nenhuma cama';
      return { quantidade: limitar(n * k), regra: n === 1 ? `1 para cada pessoa além do casal (${quem})` : `${n} por cama de solteiro (${quem})` };
    }
    case 'casa':
    default:
      return { quantidade: limitar(n), regra: `${n} por casa` };
  }
}

/** Centavos de um preço da base, em reais inteiros ou com centavos. */
function centavos(reais) {
  const n = Number(reais);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : 0;
}

/** A faixa de referência de um item, em centavos por unidade: baixa (econômico), média (médio) e alta (alto). */
export function faixaDoItem(item) {
  const p = item && item.preco && typeof item.preco === 'object' ? item.preco : {};
  return { economico: centavos(p.economico), medio: centavos(p.medio), alto: centavos(p.alto) };
}

function textoLimpo(valor, tamanho = TAMANHO_DO_NOME) {
  return String(valor ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, tamanho);
}

const FORMATO_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * As escolhas guardadas da pessoa, conferidas (o que veio de fora, do banco ou do backup, nunca é confiado):
 *   pessoas, casa, padrao, tirados (ids), situacao ({id: 'tenho'|'comprei'}), quantidades ({id: n}, a pessoa mudou),
 *   extras ([{id, nome, secao, quantidade, preco (centavos de uma unidade, ou null)}]).
 */
export function escolhasLimpas(e = {}, secoesValidas = null) {
  const o = e && typeof e === 'object' ? e : {};
  const tirados = [...new Set((Array.isArray(o.tirados) ? o.tirados : []).filter((id) => typeof id === 'string' && FORMATO_ID.test(id)))].slice(0, 200);
  const situacao = {};
  if (o.situacao && typeof o.situacao === 'object') {
    for (const [id, s] of Object.entries(o.situacao)) if (FORMATO_ID.test(id) && (s === 'tenho' || s === 'comprei')) situacao[id] = s;
  }
  const quantidades = {};
  if (o.quantidades && typeof o.quantidades === 'object') {
    for (const [id, q] of Object.entries(o.quantidades)) {
      const n = Number(q);
      if (FORMATO_ID.test(id) && Number.isInteger(n) && n >= 1 && n <= MAXIMO_POR_ITEM) quantidades[id] = n;
    }
  }
  const extras = [];
  for (const x of Array.isArray(o.extras) ? o.extras : []) {
    if (!x || typeof x !== 'object' || !FORMATO_ID.test(String(x.id || ''))) continue;
    const nome = textoLimpo(x.nome);
    if (!nome) continue;
    const secao = typeof x.secao === 'string' && (!secoesValidas || secoesValidas.includes(x.secao)) ? x.secao : 'outros';
    const q = Number(x.quantidade);
    const preco = x.preco === null || x.preco === undefined || x.preco === '' ? NaN : Number(x.preco);
    extras.push({
      id: x.id, nome, secao,
      quantidade: Number.isInteger(q) && q >= 1 && q <= MAXIMO_POR_ITEM ? q : 1,
      preco: Number.isInteger(preco) && preco >= 0 && preco <= 100000000 ? preco : null,
    });
    if (extras.length >= MAXIMO_DE_EXTRAS) break;
  }
  return {
    pessoas: normalizarPessoas(o.pessoas),
    casa: normalizarCasa(o.casa),
    padrao: normalizarPadrao(o.padrao),
    tirados, situacao, quantidades, extras,
  };
}

/**
 * O enxoval montado: as seções na ordem da base, cada item com a quantidade (e a frase da conta), a faixa de referência
 * e o subtotal no padrão escolhido; os itens tirados ficam fora das seções (em `tirados`, para pôr de volta).
 * Totais (centavos):
 *   estimado   o que não é opcional (tenho, comprei e o que falta)
 *   falta      o que não é opcional e ainda falta (nem "já tenho" nem "comprei")
 *   comprado   o que foi marcado "comprei" (opcional também)
 *   opcionais  os opcionais que ainda faltam (fora do estimado)
 *   porPadrao  o estimado em cada padrão (para comparar)
 * @param {{secoes: object[], itens: object[]}} base dados/enxoval.json
 * @param {object} escolhas as de escolhasLimpas
 */
export function montarEnxoval(base, escolhas) {
  const secoesDaBase = Array.isArray(base && base.secoes) ? base.secoes : [];
  const e = escolhasLimpas(escolhas, [...secoesDaBase.map((s) => s.chave), 'outros']);
  const tirados = new Set(e.tirados);
  const secoes = [...secoesDaBase.map((s) => ({ chave: s.chave, nome: s.nome, itens: [] })), { chave: 'outros', nome: 'Outros itens', itens: [] }];
  const daSecao = new Map(secoes.map((s) => [s.chave, s]));
  const fora = [];
  const totais = { estimado: 0, falta: 0, comprado: 0, opcionais: 0, semPreco: 0, porPadrao: { economico: 0, medio: 0, alto: 0 } };
  const contar = (linha, faixa) => {
    if (linha.quantidade <= 0) return;
    if (linha.precoUnitario === null) totais.semPreco += 1;
    const sub = linha.subtotal || 0;
    if (linha.situacao === 'comprei') totais.comprado += sub;
    if (linha.opcional) {
      if (linha.situacao === 'falta') totais.opcionais += sub;
      return;
    }
    totais.estimado += sub;
    if (linha.situacao === 'falta') totais.falta += sub;
    for (const pd of PADROES_DO_ENXOVAL) totais.porPadrao[pd] += (faixa ? faixa[pd] : (linha.precoUnitario || 0)) * linha.quantidade;
  };

  for (const item of Array.isArray(base && base.itens) ? base.itens : []) {
    if (!item || !FORMATO_ID.test(String(item.id || '')) || !daSecao.has(item.secao)) continue;
    const conta = quantidadeDoItem(item, e.casa, e.pessoas);
    const faixa = faixaDoItem(item);
    const mudou = Object.hasOwn(e.quantidades, item.id);
    const quantidade = mudou ? e.quantidades[item.id] : conta.quantidade;
    const linha = {
      id: item.id,
      nome: item.nome,
      secao: item.secao,
      unidade: item.unidade || 'un',
      detalhe: item.detalhe || '',
      opcional: item.opcional === true,
      extra: false,
      quantidade,
      sugerida: conta.quantidade,
      regra: mudou ? `você mudou (a sugestão era ${conta.quantidade})` : conta.regra,
      faixa,
      precoUnitario: faixa[e.padrao],
      subtotal: faixa[e.padrao] * quantidade,
      situacao: e.situacao[item.id] || 'falta',
    };
    if (tirados.has(item.id)) {
      fora.push(linha);
      continue;
    }
    if (quantidade <= 0) continue; // ninguém para a cama de solteiro: o item não entra
    daSecao.get(item.secao).itens.push(linha);
    contar(linha, faixa);
  }
  for (const x of e.extras) {
    const linha = {
      id: x.id, nome: x.nome, secao: x.secao, unidade: 'un', detalhe: '', opcional: false, extra: true,
      quantidade: x.quantidade, sugerida: x.quantidade, regra: 'você acrescentou', faixa: null,
      precoUnitario: x.preco, subtotal: x.preco === null ? null : x.preco * x.quantidade,
      situacao: e.situacao[x.id] || 'falta',
    };
    if (tirados.has(x.id)) continue;
    daSecao.get(daSecao.has(x.secao) ? x.secao : 'outros').itens.push(linha);
    contar(linha, null);
  }
  const visiveis = secoes.filter((s) => s.itens.length);
  const itens = visiveis.flatMap((s) => s.itens);
  return {
    padrao: e.padrao,
    pessoas: e.pessoas,
    casa: e.casa,
    secoes: visiveis,
    tirados: fora,
    totais,
    contagem: {
      itens: itens.length,
      falta: itens.filter((l) => l.situacao === 'falta').length,
      tenho: itens.filter((l) => l.situacao === 'tenho').length,
      comprei: itens.filter((l) => l.situacao === 'comprei').length,
    },
  };
}

/** Reais de centavos, como no app ("R$ 1.234,56"). */
export function reais(c) {
  if (typeof c !== 'number' || !Number.isFinite(c)) return '—';
  const v = Math.round(Math.abs(c));
  const inteiros = String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${c < 0 ? '-' : ''}R$ ${inteiros},${String(v % 100).padStart(2, '0')}`;
}

/** A frase das pessoas e da casa ("2 adultos e 2 crianças · 3 quartos e 2 banheiros"). */
export function resumoDaCasa(m) {
  const p = m.pessoas;
  const quem = [plural(p.adultos, 'adulto', 'adultos'), p.criancas ? plural(p.criancas, 'criança', 'crianças') : ''].filter(Boolean).join(' e ');
  return `${quem} · ${plural(m.casa.quartos, 'quarto', 'quartos')} e ${plural(m.casa.banheiros, 'banheiro', 'banheiros')}`;
}

const MARCA_DA_SITUACAO = Object.freeze({ falta: '[ ]', tenho: '[já tenho]', comprei: '[comprei]' });

/**
 * A lista em texto, para mandar (WhatsApp, e-mail) ou copiar: por cômodo, com a quantidade, o preço de exemplo e a
 * marca de "já tenho"/"comprei". Sem nome de pessoa, sem endereço: só a casa em números.
 * @param {ReturnType<typeof montarEnxoval>} m
 * @param {{titulo?: string}} [o]
 */
export function textoDoEnxoval(m, o = {}) {
  const linhas = [
    o.titulo || 'Enxoval da casa nova',
    `${resumoDaCasa(m)} · padrão ${NOMES_DOS_PADROES[m.padrao].toLowerCase()}`,
    '',
  ];
  for (const s of m.secoes) {
    linhas.push(`*${s.nome}*`);
    for (const l of s.itens) {
      const preco = l.subtotal === null ? 'sem preço' : `${reais(l.subtotal)} (exemplo)`;
      linhas.push(`${MARCA_DA_SITUACAO[l.situacao]} ${l.quantidade} × ${l.nome}${l.opcional ? ' (opcional)' : ''}: ${preco}`);
    }
    linhas.push('');
  }
  linhas.push(`Total estimado: ${reais(m.totais.estimado)}`);
  linhas.push(`Falta comprar: ${reais(m.totais.falta)}`);
  if (m.totais.opcionais) linhas.push(`Opcionais, fora do total: ${reais(m.totais.opcionais)}`);
  linhas.push(AVISO_DO_PRECO);
  return linhas.join('\n');
}

/** Um id curto para um item acrescentado ("x-" e letras e números). */
export function idDoExtra(aleatorio = Math.random) {
  let s = '';
  for (let i = 0; i < 10; i += 1) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(aleatorio() * 36) % 36];
  return `x-${s}`;
}
