// As duas listas que as telas do espaço leem: dados/comunidade-listas.json (serviços por ofício, assuntos, momentos da
// obra, moldes, motivos, palavras reservadas do apelido e a ordem dos ofícios mais comuns) e dados/profissoes.json
// (os ofícios). Cada uma é pedida uma vez só e fica lembrada para todas as telas. Sem internet (e sem a cópia do
// aparelho), a resposta é null e a próxima chamada tenta de novo.

let listas = null;
let pedidoDasListas = null;
let oficios = null;
let pedidoDosOficios = null;

async function lerJson(pedido) {
  const r = await pedido;
  if (!r.ok) throw new Error(`lista: ${r.status}`);
  return r.json();
}

/** As listas do espaço (o objeto do arquivo); sem internet e sem cópia, null. */
export function carregarListas() {
  if (listas) return Promise.resolve(listas);
  if (!pedidoDasListas) {
    pedidoDasListas = lerJson(fetch(new URL('../../../dados/comunidade-listas.json', import.meta.url)))
      .then((j) => {
        listas = j && typeof j === 'object' ? j : null;
        if (!listas) pedidoDasListas = null;
        return listas;
      })
      .catch(() => {
        pedidoDasListas = null;
        return null;
      });
  }
  return pedidoDasListas;
}

/** Os ofícios (`[{ id, nome, palavras }]`); sem internet e sem cópia, null. */
export function carregarOficios() {
  if (oficios) return Promise.resolve(oficios);
  if (!pedidoDosOficios) {
    pedidoDosOficios = lerJson(fetch(new URL('../../../dados/profissoes.json', import.meta.url)))
      .then((j) => {
        oficios = j && Array.isArray(j.profissoes) ? j.profissoes.filter((x) => x && typeof x.id === 'string' && typeof x.nome === 'string') : null;
        if (!oficios) pedidoDosOficios = null;
        return oficios;
      })
      .catch(() => {
        pedidoDosOficios = null;
        return null;
      });
  }
  return pedidoDosOficios;
}

/** As listas já lidas (ou null). */
export function listasLidas() {
  return listas;
}

/** Os ofícios já lidos (ou lista vazia). */
export function oficiosLidos() {
  return oficios || [];
}

/**
 * Os ofícios na ordem de abrir a lista: primeiro os mais comuns da obra, na ordem do arquivo de listas
 * (`oficiosComuns`), depois o resto na ordem de dados/profissoes.json. Ids da ordem que não existem ficam de fora.
 * @param {Array<{id: string}>} todos
 * @param {string[]|null|undefined} comuns
 * @returns {{comuns: Array<{id: string}>, resto: Array<{id: string}>}}
 */
export function oficiosComunsPrimeiro(todos, comuns) {
  const lista = Array.isArray(todos) ? todos : [];
  const ordem = Array.isArray(comuns) ? comuns.filter((id) => typeof id === 'string') : [];
  const porId = new Map(lista.map((x) => [x.id, x]));
  const primeiros = [];
  for (const id of ordem) {
    const x = porId.get(id);
    if (x && !primeiros.includes(x)) primeiros.push(x);
  }
  return { comuns: primeiros, resto: lista.filter((x) => !primeiros.includes(x)) };
}
