// Comunidade: o arquivo da abertura (desenho, seção 4.4). Fases por região, convites, idade, "começando" e gatilhos
// que só sugerem. A abertura de verdade fica no servidor; o app traz só dados/comunidade-abertura-demo.json.
// Puro: sem tela, sem banco, sem rede, sem relógio (quem chama manda `agora` e `hoje`). Roda no Node e no navegador.

import { UFS, CODIGO_DO_ESTADO, FORMATO_DO_MUNICIPIO, ehObjeto, ehTexto, ehDia, ehInteiro, lista, simples, diasDesde, mesmasChaves } from './comunidade-comum.js';

export const FASES = Object.freeze(['fechada', 'convite', 'aberta']);
export const METODOS_DE_IDADE = Object.freeze(['confiavel', 'declaracao']);
export const FONTES_DE_IDADE = Object.freeze(['provedor', 'loja']);
export const PARTES = Object.freeze(['publicar', 'comentarios', 'conversas', 'amigos', 'procurar', 'seloConferido', 'iaNasFotos', 'video', 'story', 'audio']);
/** Partes desenhadas e fora desta construção (3.18): ficam sempre desligadas. */
export const PARTES_FORA = Object.freeze(['video', 'story', 'audio']);

/** O alfabeto do código de convite: minúsculas e números sem 0, o, 1, i e l (não se confundem ao ditar). */
export const ALFABETO_DO_CONVITE = 'abcdefghjkmnpqrstuvwxyz23456789';
export const TAMANHO_DO_CONVITE = 8;

const CHAVES = ['versao', 'ligada', 'soComConvite', 'fases', 'regioes', 'vizinhanca', 'convites', 'espera', 'idade', 'comecando', 'gatilhosParaSugerir', 'partes'];

/**
 * Confere o arquivo da abertura inteiro (o arquivo é recusado se algo estiver fora do lugar).
 * `metodo: 'declaracao'` só passa com `demonstracao: true` (no servidor, COMUNIDADE_DEMONSTRACAO=sim).
 * @returns {{ ok: boolean, erros: string[] }}
 */
export function validarAbertura(json, { demonstracao = false } = {}) {
  const erros = [];
  const erro = (t) => erros.push(t);
  if (!ehObjeto(json)) return { ok: false, erros: ['o arquivo não é um objeto'] };
  if (!mesmasChaves(json, CHAVES)) erro(`chaves: esperava ${CHAVES.join(', ')}`);
  if (!ehInteiro(json.versao, 1)) erro('versao');
  for (const k of ['ligada', 'soComConvite']) if (typeof json[k] !== 'boolean') erro(k);
  if (JSON.stringify(json.fases) !== JSON.stringify(FASES)) erro('fases');

  if (!Array.isArray(json.regioes)) erro('regioes');
  else {
    const vistas = new Set();
    json.regioes.forEach((r, i) => {
      const onde = `regioes[${i}]`;
      if (!mesmasChaves(r, ['uf', 'cidade', 'fase', 'desde'])) return erro(`${onde}: chaves`);
      if (!UFS.includes(r.uf)) erro(`${onde}: uf`);
      if (r.cidade !== null) {
        if (!mesmasChaves(r.cidade, ['codigo', 'nome']) || !ehTexto(r.cidade.nome) || !r.cidade.nome.trim()) erro(`${onde}: cidade`);
        else if (typeof r.cidade.codigo !== 'string' || !FORMATO_DO_MUNICIPIO.test(r.cidade.codigo) || !r.cidade.codigo.startsWith(CODIGO_DO_ESTADO[r.uf] ?? '--')) {
          erro(`${onde}: o código da cidade não é do estado`);
        }
      }
      if (!FASES.includes(r.fase)) erro(`${onde}: fase`);
      if (!ehDia(r.desde)) erro(`${onde}: desde`);
      const chave = `${r.uf}/${r.cidade?.codigo ?? '*'}`;
      if (vistas.has(chave)) erro(`${onde}: região repetida`);
      vistas.add(chave);
    });
  }

  const v = json.vizinhanca;
  if (!mesmasChaves(v, ['mostrarMesmoEstado', 'mostrarOutrasRegioesAbertas']) || !Object.values(v).every((x) => typeof x === 'boolean')) erro('vizinhanca');

  const c = json.convites;
  if (!mesmasChaves(c, ['porPessoa', 'maisACada30Dias', 'maximoSemUso', 'validadeDias', 'quemChegaPrecisaSerDaRegiao', 'travarQuandoRecusados'])) erro('convites: chaves');
  else {
    if (!ehInteiro(c.porPessoa, 0, 100)) erro('convites.porPessoa');
    if (!ehInteiro(c.maisACada30Dias, 0, 100)) erro('convites.maisACada30Dias');
    if (!ehInteiro(c.maximoSemUso, 0, 100) || c.maximoSemUso < c.porPessoa) erro('convites.maximoSemUso');
    if (!ehInteiro(c.validadeDias, 1, 90)) erro('convites.validadeDias');
    if (typeof c.quemChegaPrecisaSerDaRegiao !== 'boolean') erro('convites.quemChegaPrecisaSerDaRegiao');
    if (!ehInteiro(c.travarQuandoRecusados, 1, 100)) erro('convites.travarQuandoRecusados');
  }

  if (!mesmasChaves(json.espera, ['apagarDepoisDeDias']) || !ehInteiro(json.espera.apagarDepoisDeDias, 1, 3650)) erro('espera');

  const idade = json.idade;
  if (!mesmasChaves(idade, ['metodo', 'fontesAceitas'])) erro('idade: chaves');
  else {
    if (!METODOS_DE_IDADE.includes(idade.metodo)) erro('idade.metodo');
    else if (idade.metodo === 'declaracao' && demonstracao !== true) erro('idade.metodo: declaração só na demonstração');
    const fontes = idade.fontesAceitas;
    if (!Array.isArray(fontes) || !fontes.every((f) => FONTES_DE_IDADE.includes(f)) || new Set(fontes).size !== fontes.length) erro('idade.fontesAceitas');
    else if (idade.metodo === 'confiavel' && !fontes.length) erro('idade.fontesAceitas: sem fonte confiável');
  }

  const ate = json.comecando?.ate;
  if (!mesmasChaves(json.comecando, ['ate']) || !mesmasChaves(ate, ['publicacoesNaRegiao', 'perfisQueOferecemServico'])
    || !ehInteiro(ate.publicacoesNaRegiao, 0) || !ehInteiro(ate.perfisQueOferecemServico, 0)) erro('comecando');

  const g = json.gatilhosParaSugerir;
  if (!mesmasChaves(g, ['perfisNaEspera', 'perfisAprovadosNaRegiao', 'filaMaisVelhaHoras']) || !Object.values(g).every((x) => ehInteiro(x, 0))) erro('gatilhosParaSugerir');

  const p = json.partes;
  if (!mesmasChaves(p, PARTES) || !Object.values(p).every((x) => typeof x === 'boolean')) erro('partes');
  else for (const fora of PARTES_FORA) if (p[fora] !== false) erro(`partes.${fora}: fora desta construção`);

  return { ok: erros.length === 0, erros };
}

const mesmaCidade = (regiao, cidade) => {
  if (!regiao.cidade) return false;
  if (typeof cidade.codigo === 'string' && cidade.codigo) return regiao.cidade.codigo === cidade.codigo;
  return regiao.uf === cidade.uf && simples(regiao.cidade.nome).trim() === simples(cidade.nome).trim();
};

/**
 * A fase de uma cidade: a região da cidade vale mais que a do estado inteiro; sem região, `fechada`. Espaço desligado:
 * `fechada`. Com `soComConvite`, `aberta` vira `convite`. Com `hoje`, região que ainda não começou (`desde` depois de
 * hoje) não vale.
 * @param {object} abertura
 * @param {{ codigo?: string, nome?: string, uf: string } | null} cidade
 * @param {string} [hoje] 'AAAA-MM-DD' (de js/tempo.js)
 */
export function faseDaCidade(abertura, cidade, hoje = null) {
  if (!ehObjeto(abertura) || abertura.ligada !== true || !ehObjeto(cidade) || !UFS.includes(cidade.uf)) return 'fechada';
  const valendo = lista(abertura.regioes).filter((r) => ehObjeto(r) && r.uf === cidade.uf && (!hoje || !ehDia(r.desde) || r.desde <= hoje));
  const regiao = valendo.find((r) => mesmaCidade(r, cidade)) ?? valendo.find((r) => r.cidade === null);
  const fase = regiao && FASES.includes(regiao.fase) ? regiao.fase : 'fechada';
  return fase === 'aberta' && abertura.soComConvite === true ? 'convite' : fase;
}

/** A região está "começando"? Enquanto não chegou aos dois números de `comecando.ate` (basta um abaixo). */
export function comecando(abertura, numeros) {
  const ate = abertura?.comecando?.ate;
  if (!ehObjeto(ate) || !ehObjeto(numeros)) return false;
  const pub = Number(numeros.publicacoesNaRegiao) || 0;
  const perfis = Number(numeros.perfisQueOferecemServico) || 0;
  return pub < ate.publicacoesNaRegiao || perfis < ate.perfisQueOferecemServico;
}

/**
 * Quantos convites a pessoa ainda pode criar: ganha `porPessoa` e mais `maisACada30Dias` a cada 30 dias desde
 * `desde` (aprovação); nunca fica com mais de `maximoSemUso` parados sem uso.
 * @param {object} abertura
 * @param {number | { criados: number, semUso?: number }} usados quantos já criou (e, destes, quantos ainda sem uso)
 * @param {string} desde instante da aprovação
 * @param {string} agora instante de agora (de js/tempo.js)
 */
export function convitesDisponiveis(abertura, usados, desde, agora) {
  const c = abertura?.convites;
  if (!ehObjeto(c)) return 0;
  const criados = Math.max(0, Number(ehObjeto(usados) ? usados.criados : usados) || 0);
  const semUso = Math.max(0, Number(ehObjeto(usados) ? usados.semUso : 0) || 0);
  const dias = Math.max(0, diasDesde(desde, agora) ?? 0);
  const ganhos = c.porPessoa + c.maisACada30Dias * Math.floor(dias / 30);
  return Math.max(0, Math.min(ganhos - criados, c.maximoSemUso - semUso));
}

/** Os convites da pessoa param quando `travarQuandoRecusados` convidados dela foram recusados ou banidos. */
export function convitesTravados(abertura, recusados) {
  const limite = abertura?.convites?.travarQuandoRecusados;
  return ehInteiro(limite, 1) && (Number(recusados) || 0) >= limite;
}

/**
 * Os gatilhos que só sugerem no painel ("Pronto para abrir: 52 na espera, fila em dia"). Nada abre sozinho.
 * @param {{ perfisNaEspera: number, perfisAprovadosNaRegiao: number, filaMaisVelhaHoras: number }} numeros
 * @returns {{ espera: boolean, aprovados: boolean, filaEmDia: boolean, todos: boolean }}
 */
export function gatilhosAtingidos(abertura, numeros) {
  const g = abertura?.gatilhosParaSugerir;
  if (!ehObjeto(g) || !ehObjeto(numeros)) return { espera: false, aprovados: false, filaEmDia: false, todos: false };
  const espera = (Number(numeros.perfisNaEspera) || 0) >= g.perfisNaEspera;
  const aprovados = (Number(numeros.perfisAprovadosNaRegiao) || 0) >= g.perfisAprovadosNaRegiao;
  const horas = Number(numeros.filaMaisVelhaHoras);
  const filaEmDia = Number.isFinite(horas) && horas <= g.filaMaisVelhaHoras;
  return { espera, aprovados, filaEmDia, todos: espera && aprovados && filaEmDia };
}

/**
 * O código de convite como a pessoa digitou, já em minúsculas e sem espaço e traço, ou null se não tem o formato
 * (8 letras e números do alfabeto sem 0, o, 1, i e l).
 */
export function formatoDoCodigo(codigo) {
  if (typeof codigo !== 'string') return null;
  const limpo = codigo.toLowerCase().replace(/[\s-]+/g, '');
  if (limpo.length !== TAMANHO_DO_CONVITE) return null;
  return [...limpo].every((ch) => ALFABETO_DO_CONVITE.includes(ch)) ? limpo : null;
}

/**
 * Um código de convite a partir de bytes sorteados por quem chama (crypto). Bytes que puxariam o sorteio para um
 * lado são pulados; sem bytes suficientes, null.
 * @param {Uint8Array | number[]} bytes
 */
export function codigoDosBytes(bytes) {
  const n = ALFABETO_DO_CONVITE.length;
  const teto = Math.floor(256 / n) * n;
  let codigo = '';
  for (const b of bytes ?? []) {
    if (!ehInteiro(b, 0, 255) || b >= teto) continue;
    codigo += ALFABETO_DO_CONVITE[b % n];
    if (codigo.length === TAMANHO_DO_CONVITE) return codigo;
  }
  return null;
}
