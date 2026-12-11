// Comunidade: escolher o estado e a cidade (desenho, seção 3.2 passo 3, e "Mudar perfil"). O estado vem de uma lista
// fixa; a cidade, da lista oficial de municípios do estado (dados/municipios/<UF>.json), lida só quando a pessoa escolhe
// o estado (fora do precache) e guardada na memória enquanto o app está aberto. A busca não liga para acento nem para
// letra maiúscula. Nada daqui grava nada: quem usa a cidade escolhida é a tela (entrada ou perfil).

import * as ui from '../../ui.js';
import { t } from './textos.js';

const { html, cru } = ui;

/** Os 27 estados, na ordem do nome (sigla e nome). */
export const ESTADOS = Object.freeze([
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'], ['CE', 'Ceará'],
  ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'], ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'],
  ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'], ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'],
  ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'], ['SP', 'São Paulo'],
  ['SE', 'Sergipe'], ['TO', 'Tocantins'],
].map((e) => Object.freeze(e)));

const SIGLAS = new Set(ESTADOS.map(([uf]) => uf));
const MAXIMO_NA_LISTA = 40;

/** Minúsculas e sem acento (para a busca). */
export function semAcento(texto) {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const listas = new Map();

/**
 * A lista de cidades do estado: `[{ codigo, nome }]`. Lê uma vez por estado; sem internet, falha (e tenta de novo na
 * próxima vez).
 * @param {string} uf
 * @returns {Promise<{codigo: string, nome: string}[]>}
 */
export function carregarCidades(uf) {
  if (!SIGLAS.has(uf)) return Promise.resolve([]);
  if (!listas.has(uf)) {
    const pedido = fetch(new URL(`../../../dados/municipios/${uf}.json`, import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error(`lista de cidades: ${r.status}`);
        return r.json();
      })
      .then((json) => (Array.isArray(json) ? json : [])
        .filter((c) => c && typeof c.codigo === 'string' && /^\d{7}$/.test(c.codigo) && typeof c.nome === 'string' && c.nome.trim())
        .map((c) => Object.freeze({ codigo: c.codigo, nome: c.nome.trim() })))
      .catch((erro) => {
        listas.delete(uf);
        throw erro;
      });
    listas.set(uf, pedido);
  }
  return listas.get(uf);
}

/**
 * As cidades que batem com a busca: primeiro as que começam com o que foi escrito, depois as que têm no meio.
 * @param {{codigo: string, nome: string}[]} cidades
 * @param {string} termo
 * @param {number} [maximo]
 */
export function buscarCidades(cidades, termo, maximo = MAXIMO_NA_LISTA) {
  const s = semAcento(termo);
  if (!s) return cidades.slice(0, maximo);
  const comeco = [];
  const meio = [];
  for (const c of cidades) {
    const n = semAcento(c.nome);
    if (n.startsWith(s)) comeco.push(c);
    else if (n.includes(s)) meio.push(c);
    if (comeco.length >= maximo) break;
  }
  return [...comeco, ...meio].slice(0, maximo);
}

/** A cidade da lista com esse nome (sem ligar para acento), ou null. */
export function acharPeloNome(cidades, nome) {
  const s = semAcento(nome);
  return cidades.find((c) => semAcento(c.nome) === s) || null;
}

/**
 * O HTML da escolha (estado, busca e lista). Ligue com `ligarEscolhaDeCidade`.
 * @param {{ uf?: string }} [inicial]
 */
export function escolhaDeCidade(inicial = {}) {
  const uf = SIGLAS.has(inicial.uf) ? inicial.uf : '';
  return html`<div class="esp-cidade" data-esp-cidade>
    ${ui.campo({ rotulo: t('entrar.estado'), nome: 'uf', tipo: 'select', valor: uf, opcoes: [{ valor: '', rotulo: t('entrar.escolhaEstado') }, ...ESTADOS.map(([sigla, nome]) => ({ valor: sigla, rotulo: nome }))] })}
    <div class="esp-cidade-busca" data-esp-cidade-busca${uf ? '' : cru(' hidden')}>
      ${ui.campo({ rotulo: t('entrar.cidade'), nome: 'busca-cidade', exemplo: t('entrar.buscarCidade'), completar: 'off' })}
      <p class="esp-cidade-escolhida" data-esp-cidade-escolhida role="status" aria-live="polite" hidden></p>
      <ul class="esp-cidades" role="list" data-esp-cidades></ul>
      <p class="mudo" data-esp-cidade-vazia hidden>${t('entrar.cidadeVazia')}</p>
      <p class="mudo" data-esp-cidade-erro hidden>${t('erro.sem-rede')}</p>
    </div>
  </div>`;
}

/**
 * Liga a escolha que já está na página.
 * @param {Element} raiz onde está o HTML de `escolhaDeCidade`
 * @param {{ inicial?: {codigo?: string, nome?: string, uf?: string}|null, aoMudar?: (cidade: {codigo: string, nome: string, uf: string}|null) => void }} [o]
 * @returns {{ cidade: () => ({codigo: string, nome: string, uf: string}|null), escolher: (c: {nome: string, uf: string, codigo?: string}) => Promise<boolean> }}
 */
export function ligarEscolhaDeCidade(raiz, { inicial = null, aoMudar = () => {} } = {}) {
  const caixa = raiz.querySelector('[data-esp-cidade]');
  const select = caixa.querySelector('select[name="uf"]');
  const blocoBusca = caixa.querySelector('[data-esp-cidade-busca]');
  const busca = caixa.querySelector('input[name="busca-cidade"]');
  const lista = caixa.querySelector('[data-esp-cidades]');
  const vazia = caixa.querySelector('[data-esp-cidade-vazia]');
  const erro = caixa.querySelector('[data-esp-cidade-erro]');
  const escolhida = caixa.querySelector('[data-esp-cidade-escolhida]');
  let cidades = [];
  let atual = null;
  let vez = 0;

  function desenharLista() {
    const achadas = buscarCidades(cidades, busca.value);
    lista.innerHTML = achadas.map((c) => html`<li><button class="esp-cidade-item" type="button" data-esp-cidade-codigo="${c.codigo}" aria-pressed="${atual && atual.codigo === c.codigo ? 'true' : 'false'}">${c.nome}</button></li>`.toString()).join('');
    vazia.hidden = achadas.length > 0 || !cidades.length;
  }

  function mostrarEscolhida() {
    escolhida.hidden = !atual;
    escolhida.textContent = atual ? `${t('entrar.cidade')}: ${atual.nome}/${atual.uf}` : '';
  }

  async function abrirEstado(uf) {
    const minha = ++vez;
    cidades = [];
    lista.replaceChildren();
    vazia.hidden = true;
    erro.hidden = true;
    blocoBusca.hidden = !uf;
    if (!uf) return false;
    try {
      const l = await carregarCidades(uf);
      if (minha !== vez) return false;
      cidades = l;
      desenharLista();
      return true;
    } catch {
      if (minha !== vez) return false;
      erro.hidden = false;
      return false;
    }
  }

  function mudar(c) {
    atual = c;
    mostrarEscolhida();
    desenharLista();
    aoMudar(atual);
  }

  select.addEventListener('change', () => {
    busca.value = '';
    if (atual) mudar(null);
    abrirEstado(select.value);
  });
  busca.addEventListener('input', () => desenharLista());
  lista.addEventListener('click', (evento) => {
    const b = evento.target instanceof Element ? evento.target.closest('[data-esp-cidade-codigo]') : null;
    if (!b || !lista.contains(b)) return;
    const c = cidades.find((x) => x.codigo === b.dataset.espCidadeCodigo);
    if (!c) return;
    busca.value = c.nome;
    mudar({ codigo: c.codigo, nome: c.nome, uf: select.value });
  });

  async function escolher(c) {
    if (!c || !SIGLAS.has(c.uf)) return false;
    select.value = c.uf;
    const ok = await abrirEstado(c.uf);
    if (!ok) return false;
    const achada = (c.codigo && cidades.find((x) => x.codigo === c.codigo)) || acharPeloNome(cidades, c.nome);
    if (!achada) return false;
    busca.value = achada.nome;
    mudar({ codigo: achada.codigo, nome: achada.nome, uf: c.uf });
    return true;
  }

  if (inicial && inicial.uf) escolher(inicial).catch(() => {});
  else if (select.value) abrirEstado(select.value);

  return { cidade: () => atual, escolher };
}
