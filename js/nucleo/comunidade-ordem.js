// Comunidade: a ordem das listas do espaço (desenho, seções 3.15, 4.5 e 4.6). Uma conta só, pública de propósito:
// a tela "Como a ordem é escolhida" lê o mesmo arquivo (dados/comunidade-ordem.json) que esta conta usa.
// Nunca entra na conta: dinheiro, Tijolos, Prumo, obra, número de amigos do autor, número de "Mandou bem", selo
// conferido, tempo de uso. Mesma entrada, mesma saída.
// Puro: sem tela, sem banco, sem rede, sem relógio (quem chama manda `agora` e `dia`). Roda no Node e no navegador.

import { ehObjeto, ehInteiro, ehNumero, lista, aparar, tamanho, msDe, diasDesde, resumo32, mesmasChaves } from './comunidade-comum.js';
import { IDS_DOS_TIPOS, temAntesEDepois } from './comunidade-tipos.js';
import { podeAparecer } from './comunidade-perfil.js';

/** A lista fechada de critérios e desempates. Fora dela, o arquivo é recusado. */
export const CRITERIOS = Object.freeze(['mesmaCidade', 'mesmoEstado', 'mesmoOficio', 'servicoFeitoRecente', 'antesEDepois', 'maisNova', 'rodizioDoDia', 'id']);

/** As cinco partes da nota, na ordem do arquivo. */
export const PARTES_DA_NOTA = Object.freeze(['amizade', 'perto', 'interesse', 'qualidade', 'novidade']);

/** Os códigos de "De onde veio isto" (a tela tem uma frase fixa para cada um). */
export const CODIGOS_DO_PORQUE = Object.freeze(['amigo', 'cidade', 'estado', 'antesEDepois', 'guardaram', 'comentaram', 'novo']);

/** Os filtros do alto do início. */
export const FILTROS = Object.freeze(['tudo', 'servicos-feitos', 'dicas-e-tendencias', 'dia-a-dia', 'so-humor']);

/**
 * Cada frase de "Como a ordem é escolhida" (textos-tela.md, seção 19) e a seção do arquivo de onde ela sai.
 * `ordem.naoPesa` vale porque as chaves de `pesos` e os critérios são uma lista fechada (validarOrdem).
 */
export const FRASES_DA_ORDEM = Object.freeze({
  'ordem.pesa': Object.freeze(['pesos']),
  'ordem.tipos': Object.freeze(['tipos']),
  'ordem.humor': Object.freeze(['humor']),
  'ordem.jaVista': Object.freeze(['jaVista']),
  'ordem.procurar': Object.freeze(['procurar']),
  'ordem.naoPesa': Object.freeze(['pesos', 'procurar', 'quemJaEsta', 'sugestoes']),
  'ordem.voceManda': Object.freeze(['filtros', 'verMenos', 'porque']),
  'ordem.versao': Object.freeze(['versao']),
  'ordem.peso.amizade': Object.freeze(['pesos.amizade']),
  'ordem.peso.perto': Object.freeze(['pesos.perto']),
  'ordem.peso.interesse': Object.freeze(['pesos.interesse']),
  'ordem.peso.qualidade': Object.freeze(['pesos.qualidade']),
  'ordem.peso.novidade': Object.freeze(['pesos.novidade']),
});

const CHAVES = ['versao', 'pesos', 'perto', 'qualidade', 'interesse', 'novidade', 'jaVista', 'variedade', 'tipos', 'humor', 'verMenos', 'porque', 'procurar', 'quemJaEsta', 'sugestoes', 'filtros'];
const MS_POR_DIA = 86400000;
const CONTA_NOVA_DIAS = 7;
const TEXTO_DO_QUE_FOI_FEITO = 20;

// ───────────────────────── validação ─────────────────────────

/**
 * Confere o arquivo da ordem (4.5). Qualquer regra quebrada recusa o arquivo inteiro: chave fora do lugar (curtidas,
 * amigos, selo, pagamento, Tijolos...), pesos que não somam 100, humor demais, critério fora da lista fechada.
 * @returns {{ ok: boolean, erros: string[] }}
 */
export function validarOrdem(json) {
  const erros = [];
  const erro = (t) => erros.push(t);
  if (!ehObjeto(json)) return { ok: false, erros: ['o arquivo não é um objeto'] };
  if (!mesmasChaves(json, CHAVES)) erro(`chaves: esperava ${CHAVES.join(', ')}`);
  if (!ehInteiro(json.versao, 1)) erro('versao');

  const numeros = (obj, nome, chaves, min = 0, max = 100) => {
    if (!mesmasChaves(obj, chaves)) {
      erro(`${nome}: chaves (só ${chaves.join(', ')})`);
      return false;
    }
    for (const k of chaves) if (!ehNumero(obj[k], min, max)) erro(`${nome}.${k}`);
    return true;
  };

  if (numeros(json.pesos, 'pesos', PARTES_DA_NOTA)) {
    const soma = PARTES_DA_NOTA.reduce((s, k) => s + (Number(json.pesos[k]) || 0), 0);
    if (Math.abs(soma - 100) > 1e-9) erro(`pesos: a soma é ${soma}, tem de ser 100`);
  }
  numeros(json.perto, 'perto', ['mesmaCidade', 'mesmoEstado', 'outraRegiaoAberta', 'semCidade']);
  if (numeros(json.qualidade, 'qualidade', ['antesEDepois', 'textoDoQueFoiFeito', 'oficioMarcado', 'amigosMarcados', 'assunto'])) {
    const soma = Object.values(json.qualidade).reduce((s, v) => s + (Number(v) || 0), 0);
    if (soma > 100) erro('qualidade: a soma passa de 100');
  }

  const i = json.interesse;
  if (!mesmasChaves(i, ['guardar', 'comentar', 'janelaDias', 'umaVezPorConta', 'teto'])) erro('interesse: chaves');
  else {
    if (!ehNumero(i.guardar, 0, 100) || !ehNumero(i.comentar, 0, 100) || i.guardar < i.comentar) erro('interesse: guardar tem de pesar pelo menos o que comentar pesa');
    if (!ehInteiro(i.janelaDias, 1, 365)) erro('interesse.janelaDias');
    if (i.umaVezPorConta !== true) erro('interesse.umaVezPorConta: tem de ser true');
    if (!ehNumero(i.teto, 1, 100000)) erro('interesse.teto');
  }
  const n = json.novidade;
  if (!mesmasChaves(n, ['meiaVidaDias', 'maisVelhaDias']) || !ehNumero(n.meiaVidaDias, 0.1, 365) || !ehInteiro(n.maisVelhaDias, 1, 3650)) erro('novidade');
  if (!mesmasChaves(json.jaVista, ['sairDepoisDe']) || !ehInteiro(json.jaVista.sairDepoisDe, 1, 5)) erro('jaVista.sairDepoisDe: de 1 a 5');
  const v = json.variedade;
  if (!mesmasChaves(v, ['seguidasDoMesmoPerfil', 'seguidasDoMesmoTipo']) || !ehInteiro(v.seguidasDoMesmoPerfil, 1, 20) || !ehInteiro(v.seguidasDoMesmoTipo, 1, 20)) erro('variedade');

  if (numeros(json.tipos, 'tipos', IDS_DOS_TIPOS)) {
    for (const t of ['meme', 'causo', 'dia-a-dia']) if (json.tipos[t] > json.tipos.trabalho) erro(`tipos.${t}: acima de tipos.trabalho`);
  }
  const h = json.humor;
  if (!mesmasChaves(h, ['tipos', 'noMaximo', 'aCada'])) erro('humor: chaves');
  else {
    if (!Array.isArray(h.tipos) || !h.tipos.length || !h.tipos.every((t) => IDS_DOS_TIPOS.includes(t))) erro('humor.tipos');
    if (!ehInteiro(h.noMaximo, 0, 1)) erro('humor.noMaximo: no máximo 1');
    if (!ehInteiro(h.aCada, 3, 100)) erro('humor.aCada: pelo menos 3');
  }
  const vm = json.verMenos;
  if (!mesmasChaves(vm, ['autorDias', 'tipoDias', 'fator']) || !ehInteiro(vm.autorDias, 1, 365) || !ehInteiro(vm.tipoDias, 1, 365) || !ehNumero(vm.fator, 0, 0.99)) erro('verMenos');
  if (!mesmasChaves(json.porque, ['minimoDeContas']) || !ehInteiro(json.porque.minimoDeContas, 3, 1000)) erro('porque.minimoDeContas: pelo menos 3');

  const criterios = (lst, nome) => {
    if (!Array.isArray(lst) || !lst.every((c) => CRITERIOS.includes(c)) || new Set(lst).size !== lst.length) erro(`${nome}: só a lista fechada (${CRITERIOS.join(', ')})`);
  };
  const desempate = (lst, nome) => {
    criterios(lst, nome);
    if (!Array.isArray(lst) || lst[lst.length - 1] !== 'id') erro(`${nome}: o último desempate é o id`);
  };
  const p = json.procurar;
  if (!mesmasChaves(p, ['pessoas', 'servicosFeitos'])) erro('procurar: chaves');
  else {
    if (!mesmasChaves(p.pessoas, ['criterios', 'servicoFeitoRecenteDias', 'desempate'])) erro('procurar.pessoas: chaves');
    else {
      criterios(p.pessoas.criterios, 'procurar.pessoas.criterios');
      if (!ehInteiro(p.pessoas.servicoFeitoRecenteDias, 1, 365)) erro('procurar.pessoas.servicoFeitoRecenteDias');
      desempate(p.pessoas.desempate, 'procurar.pessoas.desempate');
    }
    if (!mesmasChaves(p.servicosFeitos, ['criterios', 'desempate'])) erro('procurar.servicosFeitos: chaves');
    else {
      criterios(p.servicosFeitos.criterios, 'procurar.servicosFeitos.criterios');
      desempate(p.servicosFeitos.desempate, 'procurar.servicosFeitos.desempate');
    }
  }
  const q = json.quemJaEsta;
  if (!mesmasChaves(q, ['quantos', 'criterios', 'desempate']) || !ehInteiro(q.quantos, 1, 50)) erro('quemJaEsta');
  else {
    criterios(q.criterios, 'quemJaEsta.criterios');
    desempate(q.desempate, 'quemJaEsta.desempate');
  }
  const s = json.sugestoes;
  if (!mesmasChaves(s, ['quantos', 'daCidade', 'doOficio', 'desempate', 'agoraNaoDias']) || !ehInteiro(s.quantos, 1, 50) || !ehInteiro(s.agoraNaoDias, 1, 365)) erro('sugestoes');
  else {
    if (!mesmasChaves(s.daCidade, ['criterios'])) erro('sugestoes.daCidade');
    else criterios(s.daCidade.criterios, 'sugestoes.daCidade.criterios');
    if (!mesmasChaves(s.doOficio, ['criterios'])) erro('sugestoes.doOficio');
    else criterios(s.doOficio.criterios, 'sugestoes.doOficio.criterios');
    desempate(s.desempate, 'sugestoes.desempate');
  }
  const f = json.filtros;
  if (!mesmasChaves(f, FILTROS)) erro('filtros: chaves');
  else {
    if (f.tudo !== null) erro('filtros.tudo: null');
    for (const k of FILTROS.slice(1)) {
      if (!Array.isArray(f[k]) || !f[k].length || !f[k].every((t) => IDS_DOS_TIPOS.includes(t))) erro(`filtros.${k}`);
    }
  }
  return { ok: erros.length === 0, erros };
}

// ───────────────────────── a nota de uma publicação ─────────────────────────

const conjunto = (v) => new Set(v instanceof Set ? v : lista(v));
const cidadeDe = (x) => (ehObjeto(x) ? x.cidadeCodigo ?? (ehObjeto(x.cidade) ? x.cidade.codigo : null) ?? null : null);
const ufDe = (x) => (ehObjeto(x) ? x.uf ?? (ehObjeto(x.cidade) ? x.cidade.uf : null) ?? null : null);
const arredondar = (n) => Math.round(n * 1e6) / 1e6;

/** As contas diferentes que guardaram e comentaram, dentro da janela (sem o autor e sem conta de menos de 7 dias). */
function contasDoInteresse(pub, regras, agora) {
  const janela = regras.interesse.janelaDias;
  const guardaram = new Set();
  const comentaram = new Set();
  for (const s of lista(pub.interacoes)) {
    if (!ehObjeto(s) || !s.quem || s.quem === pub.autor) continue;
    const idade = diasDesde(s.em, agora);
    if (idade === null || idade < 0 || idade > janela) continue;
    const idadeDaConta = diasDesde(s.contaDesde, agora);
    if (idadeDaConta === null || idadeDaConta < CONTA_NOVA_DIAS) continue;
    if (s.tipo === 'guardar') guardaram.add(s.quem);
    else if (s.tipo === 'comentar') comentaram.add(s.quem);
  }
  return { guardaram, comentaram };
}

/** O que a publicação tem de "bem mostrado" (qualidade), item por item. */
function itensDaQualidade(pub) {
  const extra = ehObjeto(pub.extra) ? pub.extra : {};
  return {
    antesEDepois: pub.tipo === 'trabalho' && temAntesEDepois(pub.fotos),
    textoDoQueFoiFeito: tamanho(aparar(pub.texto ?? '')) >= TEXTO_DO_QUE_FOI_FEITO,
    oficioMarcado: lista(extra.servicos).length > 0 || lista(extra.oficios).length > 0,
    amigosMarcados: lista(pub.marcados).some((m) => ehObjeto(m) && (m.situacao === 'aceito' || m.situacao === 'aceita')),
    assunto: typeof extra.assunto === 'string' && extra.assunto !== '',
  };
}

/** De onde a publicação é, para mim: mesma cidade, mesmo estado, sem cidade, outra região aberta, ou longe. */
function ondeEsta(pub, quem) {
  const cidade = cidadeDe(pub);
  const uf = ufDe(pub);
  if (cidade && cidade === cidadeDe(quem)) return 'mesmaCidade';
  if (uf && uf === ufDe(quem)) return 'mesmoEstado';
  if (!cidade && !uf) return 'semCidade';
  if (pub.outraRegiaoAberta === true) return 'outraRegiaoAberta';
  const abertas = lista(quem?.regioesAbertas);
  if (abertas.some((r) => ehObjeto(r) && r.uf === uf && (!r.cidadeCodigo || r.cidadeCodigo === cidade))) return 'outraRegiaoAberta';
  return 'longe';
}

/** "Ver menos" daquele autor ou tipo vale agora? */
function pediuVerMenos(pub, quem, regras, agora) {
  for (const s of lista(quem?.verMenos)) {
    if (!ehObjeto(s)) continue;
    const dias = diasDesde(s.em, agora);
    if (dias === null || dias < 0) continue;
    if (s.tipo === 'ver-menos-autor' && s.autor === pub.autor && dias <= regras.verMenos.autorDias) return true;
    if (s.tipo === 'ver-menos-tipo' && s.tipoDaPublicacao === pub.tipo && dias <= regras.verMenos.tipoDias) return true;
  }
  return false;
}

/**
 * A nota de uma publicação para uma pessoa, com as partes (cada uma de 0 a 1) e o que explica o "De onde veio isto".
 * @returns {{ id: string, nota: number, partes: object, detalhe: object }}
 */
export function notaDe(pub, quem, regras, agora) {
  const amigos = conjunto(quem?.amigos);
  const amizade = amigos.has(pub.autor) ? 1 : 0;
  const onde = ondeEsta(pub, quem);
  const perto = onde === 'longe' ? 0 : (regras.perto[onde] ?? 0) / 100;
  const contas = contasDoInteresse(pub, regras, agora);
  const porConta = new Map();
  for (const c of contas.comentaram) porConta.set(c, regras.interesse.comentar);
  for (const c of contas.guardaram) porConta.set(c, Math.max(porConta.get(c) ?? 0, regras.interesse.guardar));
  const somaDoInteresse = [...porConta.values()].reduce((s, x) => s + x, 0);
  const interesse = Math.min(somaDoInteresse, regras.interesse.teto) / regras.interesse.teto;
  const itens = itensDaQualidade(pub);
  const qualidade = Math.min(1, Object.entries(itens).reduce((s, [k, tem]) => s + (tem ? regras.qualidade[k] : 0), 0) / 100);
  const idade = Math.max(0, diasDesde(pub.publicadaEm, agora) ?? 0);
  const novidade = 0.5 ** (idade / regras.novidade.meiaVidaDias);
  const partes = { amizade, perto, interesse, qualidade, novidade };
  let nota = PARTES_DA_NOTA.reduce((s, k) => s + regras.pesos[k] * partes[k], 0);
  nota *= (regras.tipos[pub.tipo] ?? 0) / 100;
  const verMenos = pediuVerMenos(pub, quem, regras, agora);
  if (verMenos) nota *= regras.verMenos.fator;
  return {
    id: pub.id,
    nota: arredondar(nota),
    partes,
    detalhe: { onde, antesEDepois: itens.antesEDepois, guardaram: contas.guardaram.size, comentaram: contas.comentaram.size, verMenos, idadeDias: idade },
  };
}

/**
 * "De onde veio isto": as 2 partes que mais somaram, em códigos de frase fixa. Nenhum fala de ofício nem de número.
 * "guardaram" e "comentaram" só com pelo menos `porque.minimoDeContas` contas diferentes.
 * @param {{ partes: object, detalhe: object }} item  o que `notaDe` devolve
 * @returns {string[]} até 2 de CODIGOS_DO_PORQUE
 */
export function porque(item, regras) {
  if (!ehObjeto(item) || !ehObjeto(item.partes) || !ehObjeto(item.detalhe)) return [];
  const d = item.detalhe;
  const minimo = regras.porque.minimoDeContas;
  const frase = {
    amizade: () => 'amigo',
    perto: () => (d.onde === 'mesmaCidade' ? 'cidade' : d.onde === 'mesmoEstado' ? 'estado' : null),
    interesse: () => (d.guardaram >= minimo ? 'guardaram' : d.comentaram >= minimo ? 'comentaram' : null),
    qualidade: () => (d.antesEDepois ? 'antesEDepois' : null),
    novidade: () => 'novo',
  };
  const somas = PARTES_DA_NOTA.map((k, i) => ({ k, i, soma: regras.pesos[k] * (item.partes[k] || 0) }))
    .filter((x) => x.soma > 0)
    .sort((a, b) => b.soma - a.soma || a.i - b.i);
  const saida = [];
  for (const { k } of somas) {
    const codigo = frase[k]();
    if (codigo && !saida.includes(codigo)) saida.push(codigo);
    if (saida.length === 2) break;
  }
  return saida;
}

/** O sorteio do dia: muda uma vez por dia e é igual para todos. `dia` = 'AAAA-MM-DD' de js/tempo.js. */
export function rodizioDoDia(id, dia) {
  return resumo32(`${dia}|${id}`);
}

const ehHumor = (tipo, regras) => lista(regras.humor.tipos).includes(tipo);

/**
 * A ordem do início (4.6): tira o que não pode aparecer, dá nota, desempata (mais nova, depois id) e espalha (nunca
 * mais que `seguidasDoMesmoPerfil` do mesmo autor nem `seguidasDoMesmoTipo` do mesmo tipo em sequência; humor no
 * máximo `noMaximo` a cada `aCada`; o humor que não cabe fica para depois).
 * @param {object[]} candidatas publicações (`id`, `autor`, `tipo`, `publicadaEm`, `cidadeCodigo`, `uf`, `fotos`,
 *   `texto`, `extra`, `marcados`, `visibilidade`, `etiqueta`, `situacao`, `interacoes: [{ quem, tipo, em, contaDesde }]`)
 * @param {object} quem eu (`id`, `cidadeCodigo`, `uf`, `amigos`, `bloqueios`, `vistas: { id: vezes }`, `verMenos`,
 *   `regioesAbertas`, `filtro`)
 * @param {object} regras o arquivo da ordem (já validado)
 * @param {string} agora instante ISO (de js/tempo.js)
 * @returns {{ id: string, nota: number, porque: string[] }[]}
 */
export function ordenar(candidatas, quem, regras, agora) {
  const eu = ehObjeto(quem) ? quem : {};
  const amigos = conjunto(eu.amigos);
  const bloqueios = conjunto(eu.bloqueios);
  const vistas = ehObjeto(eu.vistas) ? eu.vistas : {};
  const filtro = typeof eu.filtro === 'string' && eu.filtro !== 'tudo' && Array.isArray(regras.filtros[eu.filtro]) ? regras.filtros[eu.filtro] : null;
  const agoraMs = msDe(agora);
  const vistos = new Set();
  const notas = [];
  for (const pub of lista(candidatas)) {
    if (!ehObjeto(pub) || typeof pub.id !== 'string' || vistos.has(pub.id)) continue;
    vistos.add(pub.id);
    if (pub.situacao !== undefined && pub.situacao !== 'publicada') continue;
    if (pub.autor === eu.id || bloqueios.has(pub.autor)) continue;
    if (pub.etiqueta === 'nao-copie') continue;
    if (pub.visibilidade === 'amigos' && !amigos.has(pub.autor)) continue;
    if ((Number(vistas[pub.id]) || 0) >= regras.jaVista.sairDepoisDe) continue;
    if (!IDS_DOS_TIPOS.includes(pub.tipo) || (filtro && !filtro.includes(pub.tipo))) continue;
    const ms = msDe(pub.publicadaEm);
    if (ms === null || agoraMs === null || (agoraMs - ms) / MS_POR_DIA > regras.novidade.maisVelhaDias) continue;
    const n = notaDe(pub, eu, regras, agora);
    notas.push({ ...n, autor: pub.autor, tipo: pub.tipo, ms, porque: porque(n, regras) });
  }
  notas.sort((a, b) => b.nota - a.nota || b.ms - a.ms || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return espalhar(notas, regras, eu.filtro === 'so-humor').map(({ id, nota, porque: p }) => ({ id, nota, porque: p }));
}

/** Variedade: escolhe, em ordem, o primeiro que cabe; humor que não cabe sai desta lista. */
function espalhar(itens, regras, soHumor) {
  const { seguidasDoMesmoPerfil, seguidasDoMesmoTipo } = regras.variedade;
  const { noMaximo, aCada } = regras.humor;
  const resto = [...itens];
  const saida = [];
  const seguidas = (campo, valor) => {
    let k = 0;
    for (let i = saida.length - 1; i >= 0 && saida[i][campo] === valor; i -= 1) k += 1;
    return k;
  };
  const humorCabe = (item) => {
    if (soHumor || !ehHumor(item.tipo, regras)) return true;
    const janela = saida.slice(-(aCada - 1));
    return janela.filter((x) => ehHumor(x.tipo, regras)).length + 1 <= noMaximo;
  };
  while (resto.length) {
    let i = resto.findIndex((x) => humorCabe(x) && seguidas('autor', x.autor) < seguidasDoMesmoPerfil && seguidas('tipo', x.tipo) < seguidasDoMesmoTipo);
    if (i < 0) i = resto.findIndex((x) => humorCabe(x));
    if (i < 0) break;
    saida.push(resto.splice(i, 1)[0]);
  }
  return saida;
}

// ───────────────────────── listas de pessoas e de serviços feitos ─────────────────────────

/** Tem ou não tem, para cada critério. */
function temCriterio(criterio, x, quem, { dia, recenteDias }) {
  switch (criterio) {
    case 'mesmaCidade': return Boolean(cidadeDe(x)) && cidadeDe(x) === cidadeDe(quem);
    case 'mesmoEstado': return Boolean(ufDe(x)) && ufDe(x) === ufDe(quem);
    case 'mesmoOficio': {
      const meus = new Set(lista(quem?.oficios).filter((o) => o !== 'outro'));
      return lista(x.oficios).some((o) => meus.has(o));
    }
    case 'servicoFeitoRecente': {
      const dias = diasDesde(x.servicoFeitoEm, dia);
      return dias !== null && dias <= recenteDias;
    }
    case 'antesEDepois': return x.tipo === 'trabalho' && temAntesEDepois(x.fotos);
    default: return false;
  }
}

/** Ordena por "tem ou não tem" em cada critério, na ordem da lista; o desempate fecha. */
function ordenarPorCriterios(itens, quem, criterios, desempate, { dia = null, recenteDias = 90 } = {}) {
  const chaves = itens.map((x) => ({
    x,
    tem: lista(criterios).map((c) => (c === 'maisNova' ? msDe(x.publicadaEm) ?? 0 : temCriterio(c, x, quem, { dia, recenteDias }) ? 1 : 0)),
    rodizio: rodizioDoDia(x.id, dia),
    ms: msDe(x.publicadaEm) ?? 0,
  }));
  chaves.sort((a, b) => {
    for (let i = 0; i < a.tem.length; i += 1) if (a.tem[i] !== b.tem[i]) return b.tem[i] - a.tem[i];
    for (const d of lista(desempate)) {
      if (d === 'rodizioDoDia' && a.rodizio !== b.rodizio) return a.rodizio - b.rodizio;
      if (d === 'maisNova' && a.ms !== b.ms) return b.ms - a.ms;
      if (d === 'id' && a.x.id !== b.x.id) return a.x.id < b.x.id ? -1 : 1;
    }
    return 0;
  });
  return chaves.map((c) => c.x);
}

const foraDeMim = (perfis, quem) => {
  const bloqueios = conjunto(quem?.bloqueios);
  const vistos = new Set();
  return lista(perfis).filter((p) => {
    if (!ehObjeto(p) || typeof p.id !== 'string' || vistos.has(p.id) || p.id === quem?.id || bloqueios.has(p.id)) return false;
    vistos.add(p.id);
    return true;
  });
};

/** Procurar, aba Ofício (`procurar.pessoas`): só quem oferece serviço e deixa aparecer; nunca "Só olhar" nem perfil de teste. */
export function ordenarPessoas(perfis, quem, secao, dia) {
  const lista_ = foraDeMim(perfis, quem).filter((p) => podeAparecer(p, 'procurar'));
  return ordenarPorCriterios(lista_, quem, secao.criterios, secao.desempate, { dia, recenteDias: secao.servicoFeitoRecenteDias ?? 90 });
}

/** Procurar, aba Cidade (`procurar.servicosFeitos`): serviços feitos publicados, sem os "Não copie isso". */
export function ordenarServicosFeitos(publicacoes, quem, secao) {
  const bloqueios = conjunto(quem?.bloqueios);
  const itens = lista(publicacoes).filter((p) => ehObjeto(p) && typeof p.id === 'string' && (p.situacao === undefined || p.situacao === 'publicada')
    && p.etiqueta !== 'nao-copie' && !bloqueios.has(p.autor));
  return ordenarPorCriterios(itens, quem, secao.criterios, secao.desempate);
}

/**
 * "Quem já está aqui" (só na região começando): os primeiros `quantos`, só quem oferece serviço e deixa aparecer em
 * Procurar (3.3); nunca "Só olhar" nem perfil de teste (`podeAparecer`).
 */
export function ordenarQuemJaEsta(perfis, quem, secao, dia, { recenteDias = 90 } = {}) {
  const lista_ = foraDeMim(perfis, quem).filter((p) => podeAparecer(p, 'quemJaEsta'));
  return ordenarPorCriterios(lista_, quem, secao.criterios, secao.desempate, { dia, recenteDias }).slice(0, secao.quantos);
}

/**
 * Sugestões de amizade (`sugestoes`): "Da sua cidade" (primeiro o mesmo ofício) e "Do seu ofício" (primeiro a mesma
 * cidade, depois o mesmo estado), até `quantos` no total. Fora: eu, amigos, pedidos, bloqueios, quem não deixa ser
 * sugerido, "Só olhar" e quem eu tirei com "Agora não" há menos de `agoraNaoDias`.
 * @returns {{ daCidade: object[], doOficio: object[] }}
 */
export function ordenarSugestoes(perfis, quem, secao, dia) {
  const fora = new Set([...conjunto(quem?.amigos), ...conjunto(quem?.pedidos)]);
  for (const a of lista(quem?.agoraNao)) {
    const dias = ehObjeto(a) ? diasDesde(a.em, dia) : null;
    if (dias !== null && dias < secao.agoraNaoDias) fora.add(a.perfil);
  }
  const podem = foraDeMim(perfis, quem).filter((p) => !fora.has(p.id) && podeAparecer(p, 'sugestoes'));
  const daCidade = ordenarPorCriterios(podem.filter((p) => temCriterio('mesmaCidade', p, quem, {})), quem, secao.daCidade.criterios, secao.desempate, { dia });
  const doOficio = ordenarPorCriterios(podem.filter((p) => !temCriterio('mesmaCidade', p, quem, {}) && temCriterio('mesmoOficio', p, quem, {})),
    quem, secao.doOficio.criterios, secao.desempate, { dia });
  const metade = Math.ceil(secao.quantos / 2);
  const nCidade = Math.min(daCidade.length, Math.max(metade, secao.quantos - doOficio.length));
  const nOficio = Math.min(doOficio.length, secao.quantos - nCidade);
  return { daCidade: daCidade.slice(0, nCidade), doOficio: doOficio.slice(0, nOficio) };
}

// ───────────────────────── a tela "Como a ordem é escolhida" ─────────────────────────

/** Os números que as frases da tela usam ({n}), lidos do arquivo. */
export function numerosDaTela(regras) {
  return {
    versao: regras.versao,
    humorACada: regras.humor.aCada,
    humorNoMaximo: regras.humor.noMaximo,
    jaVista: regras.jaVista.sairDepoisDe,
  };
}

/** As barrinhas dos pesos (proporcionais, sem porcentagem): `[{ chave, peso, tamanho }]`, `tamanho` de 0 a 1. */
export function barrasDosPesos(regras) {
  const maior = Math.max(...PARTES_DA_NOTA.map((k) => regras.pesos[k]), 1);
  return PARTES_DA_NOTA.map((k) => ({ chave: k, peso: regras.pesos[k], tamanho: arredondar(regras.pesos[k] / maior) }));
}

/**
 * As frases da tela que o arquivo desmente (para a tela nunca dizer uma coisa e a conta fazer outra). Vazio = todas
 * valem. A frase do humor muda quando `noMaximo` é 0 (`ordem.humorNenhum`).
 */
export function frasesQueNaoValem(regras) {
  const erradas = [];
  const t = regras.tipos;
  const humor = lista(regras.humor.tipos);
  const maisLeves = Math.max(t['dia-a-dia'], ...humor.map((h) => t[h]));
  if (!(Math.min(t.trabalho, t.dica) > maisLeves)) erradas.push('ordem.tipos');
  if (regras.humor.noMaximo !== 1) erradas.push('ordem.humor');
  const pessoas = regras.procurar.pessoas.criterios;
  if (!(pessoas[0] === 'mesmaCidade' && pessoas.includes('servicoFeitoRecente'))) erradas.push('ordem.procurar');
  if (PARTES_DA_NOTA.some((k) => !(regras.pesos[k] > 0))) erradas.push('ordem.pesa');
  return erradas;
}
