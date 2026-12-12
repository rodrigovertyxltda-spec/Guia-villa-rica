// A lista grande de profissões (dados/profissoes.json): a busca enquanto a pessoa escreve, os grupos, a profissão
// escrita pela pessoa ("Outra: escrever a minha") e as profissões do convite da obra, cada uma ligada a um papel.
// Regras puras: a lista chega por parâmetro. Nada aqui usa tela, banco, relógio nem rede.
//
// Profissão não é papel. O papel (js/nucleo/papeis.js) diz o que a pessoa vê e faz na obra; a profissão é só o
// nome do trabalho dela ("Pedreiro"), escolhido numa lista grande. As profissões de fora da obra têm "obra": false
// (veja dados/profissoes.json): a obra não tira papel delas.

/** A busca começa com 2 letras. */
export const MINIMO_DA_BUSCA = 2;

/** A profissão escrita pela pessoa: até 60 letras. */
export const TAMANHO_DA_OUTRA = 60;

/** Quantas profissões a busca mostra de cada vez. */
export const MAXIMO_DA_BUSCA = 30;

/**
 * As profissões do convite da obra, à vista num toque, e o papel de cada uma (o papel é o de sempre: quem pode
 * convidar e o que cada papel vê não mudam). `id`: a profissão de dados/profissoes.json; `rotulo`: o nome curto que
 * fica na pessoa ("Pedreiro").
 */
export const ESSENCIAIS_DO_CONVITE = Object.freeze([
  Object.freeze({ id: 'engenheiro-civil', rotulo: 'Engenheiro', papel: 'engenheiro' }),
  Object.freeze({ id: 'arquiteto', rotulo: 'Arquiteto', papel: 'arquiteto' }),
  Object.freeze({ id: 'engenheiro-agronomo', rotulo: 'Agrônomo', papel: 'agronomo' }),
  Object.freeze({ id: 'paisagista', rotulo: 'Paisagista', papel: 'paisagista' }),
  Object.freeze({ id: 'mestre-de-obras', rotulo: 'Mestre de obras', papel: 'construtor' }),
  Object.freeze({ id: 'pedreiro', rotulo: 'Pedreiro', papel: 'executor' }),
  Object.freeze({ id: 'ajudante', rotulo: 'Servente', papel: 'executor' }),
  Object.freeze({ id: 'eletricista', rotulo: 'Eletricista', papel: 'executor' }),
  Object.freeze({ id: 'encanador', rotulo: 'Encanador', papel: 'executor' }),
  Object.freeze({ id: 'pintor', rotulo: 'Pintor', papel: 'executor' }),
  Object.freeze({ id: 'carpinteiro', rotulo: 'Carpinteiro', papel: 'executor' }),
  Object.freeze({ id: 'armador', rotulo: 'Armador', papel: 'executor' }),
  Object.freeze({ id: 'gesseiro', rotulo: 'Gesseiro', papel: 'executor' }),
  Object.freeze({ id: 'azulejista', rotulo: 'Azulejista', papel: 'executor' }),
  Object.freeze({ id: 'serralheiro', rotulo: 'Serralheiro', papel: 'executor' }),
  Object.freeze({ id: 'marceneiro', rotulo: 'Marceneiro', papel: 'executor' }),
  Object.freeze({ id: 'contador', rotulo: 'Contador', papel: 'contador' }),
]);

const ID = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** A lista de profissões, do arquivo inteiro ou da lista. */
export function listaDoCatalogo(profissoes) {
  const lista = Array.isArray(profissoes) ? profissoes : (profissoes && Array.isArray(profissoes.profissoes) ? profissoes.profissoes : []);
  return lista.filter((p) => p && typeof p.id === 'string' && typeof p.nome === 'string');
}

/** A profissão é da obra (construção, projeto, consultoria técnica)? As de outros serviços têm "obra": false. */
export function daObra(p) {
  return Boolean(p) && p.obra !== false;
}

/** Sem acento, minúsculas, só letras e números separados por um espaço. */
export function paraComparar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/** O nome sem o que vem entre parênteses ("Encanador (bombeiro hidráulico)" vira "Encanador"). */
export function nomeCurto(p) {
  const nome = String((p && p.nome) || '');
  return nome.replace(/\s*\([^)]*\)\s*$/, '').trim() || nome;
}

/**
 * Os grupos na ordem do arquivo (os da obra primeiro), cada um com as suas profissões. Grupo sem profissão não
 * aparece; profissão de grupo que o arquivo não lista vai para o fim, no grupo dela.
 * @param {object|object[]} profissoes
 * @returns {{nome: string, daObra: boolean, profissoes: object[]}[]}
 */
export function gruposDoCatalogo(profissoes) {
  const lista = listaDoCatalogo(profissoes);
  const doArquivo = profissoes && !Array.isArray(profissoes) && Array.isArray(profissoes.grupos) ? profissoes.grupos.filter((g) => typeof g === 'string') : [];
  const nomes = [...new Set([...doArquivo, ...lista.map((p) => String(p.grupo || 'Outras'))])];
  return nomes
    .map((nome) => {
      const delas = lista.filter((p) => String(p.grupo || 'Outras') === nome);
      return { nome, daObra: delas.some(daObra), profissoes: delas };
    })
    .filter((g) => g.profissoes.length);
}

// A nota de cada profissão para um texto (menor = melhor; null = não serve). Cada palavra do texto precisa começar
// uma palavra do nome ou dos outros jeitos de dizer; o nome que começa com o texto vem primeiro.
function notaDe(p, q, termos) {
  const nome = paraComparar(p.nome);
  const palavras = (Array.isArray(p.palavras) ? p.palavras : []).map(paraComparar).filter(Boolean);
  const comecaPalavra = (t, alvo) => alvo === t || alvo.startsWith(t) || alvo.includes(` ${t}`);
  if (nome.startsWith(q)) return 0;
  if (comecaPalavra(q, nome)) return 1;
  if (palavras.some((x) => x.startsWith(q))) return 2;
  if (palavras.some((x) => comecaPalavra(q, x))) return 3;
  const tudo = [nome, ...palavras, paraComparar(p.id)].join(' ');
  if (termos.length > 1 && termos.every((t) => comecaPalavra(t, tudo))) return 4;
  if (q.length >= 4 && (nome.includes(q) || palavras.some((x) => x.includes(q)))) return 5;
  return null;
}

/**
 * Busca enquanto a pessoa escreve: pelo nome e pelos outros jeitos de dizer, sem acento e sem diferença de maiúscula.
 * Com menos de MINIMO_DA_BUSCA letras, nada (a tela mostra os grupos).
 * @param {string} texto
 * @param {object|object[]} profissoes
 * @param {{maximo?: number}} [o]
 * @returns {object[]} as profissões, na ordem
 */
export function buscarProfissoes(texto, profissoes, { maximo = MAXIMO_DA_BUSCA } = {}) {
  const q = paraComparar(texto);
  if (q.replace(/ /g, '').length < MINIMO_DA_BUSCA) return [];
  const termos = q.split(' ').filter(Boolean);
  const achadas = [];
  listaDoCatalogo(profissoes).forEach((p, i) => {
    const nota = notaDe(p, q, termos);
    if (nota !== null) achadas.push({ p, nota, i, obra: daObra(p) ? 0 : 1 });
  });
  // Nome (0 e 1) antes dos outros jeitos de dizer (2 e 3) e esses antes do resto; dentro de cada faixa, as da obra
  // primeiro ("bombeiro" acha o encanador antes do bombeiro civil).
  const faixa = (n) => Math.floor(n / 2);
  achadas.sort((a, b) => faixa(a.nota) - faixa(b.nota) || a.obra - b.obra || a.nota - b.nota || a.i - b.i);
  return achadas.slice(0, Math.max(0, maximo)).map((a) => a.p);
}

/**
 * A profissão escrita pela pessoa, pronta para guardar: sem caractere de controle nem invisível, sem os sinais que
 * parecem código (< > { } ` \), espaços juntados e até TAMANHO_DA_OUTRA letras. Vazio quando não sobra nada.
 * Guardada e mostrada sempre como texto (nunca como HTML).
 * @param {unknown} texto
 * @returns {string}
 */
export function limparOutraProfissao(texto) {
  if (typeof texto !== 'string') return '';
  const limpo = texto
    .replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, ' ')
    .replace(/[<>{}`\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(limpo).slice(0, TAMANHO_DA_OUTRA).join('').trim();
}

/**
 * O papel na obra de uma profissão: o das profissões do convite, ou o da lista (null nas de fora da obra que não têm
 * papel; quem convida escolhe o papel).
 * @param {string} id
 * @param {object|object[]} profissoes
 * @returns {string|null}
 */
export function papelDaProfissao(id, profissoes) {
  const essencial = ESSENCIAIS_DO_CONVITE.find((e) => e.id === id);
  if (essencial) return essencial.papel;
  const p = listaDoCatalogo(profissoes).find((x) => x.id === id);
  return p && typeof p.papel === 'string' && p.papel ? p.papel : null;
}

/**
 * O nome que fica na pessoa da obra (`funcao`) para uma profissão escolhida: o rótulo curto das do convite, o nome
 * curto da lista ou o que a pessoa escreveu (limpo).
 * @param {{profissao?: string, funcao?: string}} escolha profissao: id da lista; funcao: o texto escrito
 * @param {object|object[]} profissoes
 * @returns {{profissao: string|null, funcao: string}} funcao vazia quando não escolheu nada
 */
export function profissaoEscolhida(escolha, profissoes) {
  const e = escolha && typeof escolha === 'object' ? escolha : {};
  const id = typeof e.profissao === 'string' && ID.test(e.profissao) ? e.profissao : null;
  if (id) {
    const essencial = ESSENCIAIS_DO_CONVITE.find((x) => x.id === id);
    if (essencial) return { profissao: id, funcao: essencial.rotulo };
    const p = listaDoCatalogo(profissoes).find((x) => x.id === id);
    if (p) return { profissao: id, funcao: limparOutraProfissao(nomeCurto(p)) };
  }
  return { profissao: null, funcao: limparOutraProfissao(e.funcao) };
}
