// Comunidade: os 8 tipos de publicação, os limites de forma e a conferência de um rascunho (desenho, seções 3.4, 3.5,
// 4.2, 4.3 e 7.6). Igual no app (o "Revisar" só acende com o mínimo pronto) e no servidor (422 campo-invalido).
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda no Node e no navegador.

import { UFS, CODIGO_DO_ESTADO, FORMATO_DO_MUNICIPIO, ehObjeto, ehTexto, ehId, lista, aparar, tamanho, congelar } from './comunidade-comum.js';
import { avisos } from './comunidade-filtro.js';

/** Limites de letras e de fotos (7.6). Tamanho de foto em bytes e em pixels do lado maior. */
export const TAMANHOS = congelar({
  apelido: { minimo: 3, maximo: 30, numeros: 7 },
  oQueFaz: 300,
  legenda: 140,
  meme: 80,
  comentario: 500,
  mensagem: 2000,
  denuncia: 500,
  revisao: 500,
  contato: 1000,
  oficios: 3,
  servicos: 12,
  cidadesAtendidas: 10,
  marcados: 10,
  fotoGrande: { bytes: 3145728, lado: 2048, ladoDoApp: 1600 },
  fotoMini: { bytes: 307200, lado: 480, ladoDoApp: 400 },
});

/** Os textos soltos (fora da publicação) e o tamanho de cada um em TAMANHOS. */
export const CAMPOS_DE_TEXTO = Object.freeze(['oQueFaz', 'legenda', 'meme', 'comentario', 'mensagem', 'denuncia', 'revisao', 'contato']);

/**
 * O texto como ele se guarda: sem espaço nas pontas nem no fim das linhas, espaços seguidos juntados num só e no
 * máximo uma linha em branco seguida. Nunca fica maior que o texto que veio, então o que passou no tamanho cabe.
 */
export function textoParaGuardar(texto) {
  if (typeof texto !== 'string') return '';
  return texto
    .replace(/\r\n?/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Confere o tamanho de um texto solto (comentário, mensagem, denúncia, pedido de revisão, contato, "o que faz",
 * legenda, texto do meme) pelo limite de TAMANHOS. O máximo é medido no texto como veio (espaços e quebras de linha
 * contam: 60 mil quebras não viram nada), e o mínimo no texto sem os espaços. Não olha o filtro de texto (`avisos`).
 * @param {unknown} texto
 * @param {string} campo um de CAMPOS_DE_TEXTO
 * @param {{ podeVazio?: boolean }} [o] `podeVazio`: texto vazio passa (denúncia sem detalhe, mensagem só com foto)
 * @returns {{ ok: boolean, motivo: null | 'invalido' | 'vazio' | 'longo', letras: number, maximo: number }}
 */
export function validarTexto(texto, campo, { podeVazio = false } = {}) {
  const maximo = CAMPOS_DE_TEXTO.includes(campo) ? TAMANHOS[campo] : 0;
  const resposta = (motivo, letras = 0) => ({ ok: motivo === null, motivo, letras, maximo });
  if (!maximo) return resposta('invalido');
  if (texto === undefined || texto === null) return resposta(podeVazio ? null : 'vazio');
  if (typeof texto !== 'string') return resposta('invalido');
  const letras = tamanho(texto);
  if (letras > maximo) return resposta('longo', letras);
  if (!aparar(texto) && !podeVazio) return resposta('vazio', letras);
  return resposta(null, letras);
}

/** De quem é o lugar das fotos (3.4), em `extra.lugar`. */
export const LUGARES = Object.freeze(['meu', 'cliente-deixou', 'nao-da-para-saber']);

/** Aparece outra pessoa nas fotos? (Dia a dia e Meme com foto), em `extra.pessoasNaFoto`. */
export const PESSOAS_NA_FOTO = Object.freeze(['nao', 'deixou', 'sem-reconhecer']);

/** Em que parte da obra (Obra), em `extra.momento`. */
export const MOMENTOS = Object.freeze(['comeco', 'estrutura', 'laje', 'telhado', 'acabamento', 'pronta']);

/** Os 6 moldes desenhados do meme, em `extra.molde`. */
export const MOLDES = Object.freeze(['betoneira', 'colher', 'capacete', 'laje', 'carrinho', 'tijolo']);

/** Papel de cada foto do Serviço feito. */
export const PAPEIS = Object.freeze(['antes', 'durante', 'depois']);

export const VISIBILIDADES = Object.freeze(['todos', 'amigos']);

/**
 * Os 8 tipos. `texto`: mínimo e máximo de letras do texto principal; `fotos`: mínimo e máximo; `papeis`: foto com
 * Antes, Durante e Depois; `humor`: entra na conta "humor 1 a cada 5"; `marcaAmigos`: pode marcar amigos;
 * `pedeLugar`: com foto, pergunta de quem é o lugar; `pedePessoas`: com foto, pergunta se aparece outra pessoa;
 * `podeSemCidade`: pode "Não mostrar a cidade"; `extra`: os campos próprios aceitos em `extra`.
 */
export const TIPOS = congelar({
  servico: {
    id: 'servico', texto: { minimo: 10, maximo: 500 }, fotos: { minimo: 0, maximo: 6 }, papeis: false, humor: false,
    marcaAmigos: false, pedeLugar: true, pedePessoas: false, podeSemCidade: false, precisaOferecerServico: true,
    extra: ['oficios', 'servicos', 'cidadesAtendidas', 'lugar'],
  },
  trabalho: {
    id: 'trabalho', texto: { minimo: 0, maximo: 1000 }, fotos: { minimo: 1, maximo: 10 }, papeis: true, humor: false,
    marcaAmigos: true, pedeLugar: true, pedePessoas: false, podeSemCidade: false, precisaOferecerServico: false,
    extra: ['servicos', 'lugar'],
  },
  obra: {
    id: 'obra', texto: { minimo: 0, maximo: 1000 }, fotos: { minimo: 1, maximo: 10 }, papeis: false, humor: false,
    marcaAmigos: true, pedeLugar: true, pedePessoas: false, podeSemCidade: false, precisaOferecerServico: false,
    extra: ['momento', 'lugar'],
  },
  dica: {
    id: 'dica', texto: { minimo: 10, maximo: 1000 }, fotos: { minimo: 0, maximo: 6 }, papeis: false, humor: false,
    marcaAmigos: true, pedeLugar: true, pedePessoas: false, podeSemCidade: true, precisaOferecerServico: false,
    extra: ['assunto', 'lugar'],
  },
  tendencia: {
    id: 'tendencia', texto: { minimo: 10, maximo: 1000 }, fotos: { minimo: 0, maximo: 6 }, papeis: false, humor: false,
    marcaAmigos: false, pedeLugar: true, pedePessoas: false, podeSemCidade: true, precisaOferecerServico: false,
    extra: ['assunto', 'lugar'],
  },
  'dia-a-dia': {
    id: 'dia-a-dia', texto: { minimo: 0, maximo: 1000 }, fotos: { minimo: 0, maximo: 10 }, papeis: false, humor: false,
    marcaAmigos: true, pedeLugar: false, pedePessoas: true, podeSemCidade: false, precisaOferecerServico: false,
    fotoOuTexto: true, extra: ['pessoasNaFoto'],
  },
  causo: {
    id: 'causo', texto: { minimo: 10, maximo: 1500 }, fotos: { minimo: 0, maximo: 4 }, papeis: false, humor: true,
    marcaAmigos: false, pedeLugar: false, pedePessoas: false, podeSemCidade: true, precisaOferecerServico: false,
    extra: [],
  },
  meme: {
    id: 'meme', texto: { minimo: 0, maximo: 0 }, fotos: { minimo: 0, maximo: 1 }, papeis: false, humor: true,
    marcaAmigos: false, pedeLugar: false, pedePessoas: true, podeSemCidade: true, precisaOferecerServico: false,
    fotoOuMolde: true, extra: ['molde', 'textoDeCima', 'textoDeBaixo', 'pessoasNaFoto'],
  },
});

/** Os ids dos tipos, na ordem dos cartões de "O que você quer publicar?". */
export const IDS_DOS_TIPOS = Object.freeze(Object.keys(TIPOS));

/** Quantas fotos cabem: por tipo, no perfil e numa mensagem (7.6). */
export const FOTOS_POR_TIPO = congelar({
  ...Object.fromEntries(IDS_DOS_TIPOS.map((t) => [t, TIPOS[t].fotos.maximo])),
  perfil: 1,
  mensagem: 1,
});

/** Os tipos de humor (causo e meme). */
export const TIPOS_DE_HUMOR = Object.freeze(IDS_DOS_TIPOS.filter((t) => TIPOS[t].humor));

/**
 * O papel de cada foto do Serviço feito pela ordem: a primeira Antes, a última Depois, as do meio Durante. Uma foto
 * só fica como Depois.
 */
export function papeisPadrao(fotos) {
  const n = Array.isArray(fotos) ? fotos.length : Number.isInteger(fotos) ? fotos : 0;
  if (n <= 0) return [];
  if (n === 1) return ['depois'];
  return Array.from({ length: n }, (_, i) => (i === 0 ? 'antes' : i === n - 1 ? 'depois' : 'durante'));
}

/** As fotos têm Antes e Depois (as duas)? */
export function temAntesEDepois(fotos) {
  const papeis = lista(fotos).map((f) => (ehObjeto(f) ? f.papel : f));
  return papeis.includes('antes') && papeis.includes('depois');
}

// ───────────────────────── a forma única de uma publicação ─────────────────────────

/**
 * Junta as duas formas (o rascunho do aparelho, com `campos`, e o corpo da API) numa só:
 * `{ tipo, texto, extra, fotos, cidade, marcados, visibilidade, conferiFotos }`.
 */
export function formaDaPublicacao(rascunho) {
  const r = ehObjeto(rascunho) ? rascunho : {};
  const campos = ehObjeto(r.campos) ? r.campos : null;
  const fonte = campos ?? r;
  const extra = { ...(ehObjeto(fonte.extra) ? fonte.extra : {}) };
  if (campos) {
    // No rascunho, os campos do tipo podem vir soltos em `campos` (além de `campos.extra`).
    for (const tipo of IDS_DOS_TIPOS) {
      for (const k of TIPOS[tipo].extra) if (k in campos && !(k in extra)) extra[k] = campos[k];
    }
  }
  const fotos = lista(r.fotos).map((f) => (ehObjeto(f) ? f : {}));
  return {
    tipo: r.tipo,
    texto: typeof fonte.texto === 'string' ? fonte.texto : '',
    extra,
    fotos,
    cidade: 'cidade' in fonte ? fonte.cidade : r.cidade,
    marcados: lista(r.marcados ?? fonte.marcados),
    visibilidade: fonte.visibilidade ?? r.visibilidade ?? 'todos',
    conferiFotos: campos ? fotos.length > 0 && fotos.every((f) => f.conferida === true) : r.conferiFotos === true,
  };
}

/** Os ids de todos os serviços da lista (`servicosPorOficio`), ou os de alguns ofícios. */
export function idsDosServicos(listas, oficios = null) {
  const porOficio = ehObjeto(listas) && ehObjeto(listas.servicosPorOficio) ? listas.servicosPorOficio : {};
  const quais = oficios ? lista(oficios) : Object.keys(porOficio);
  return new Set(quais.flatMap((o) => lista(porOficio[o]).map((s) => (ehObjeto(s) ? s.id : s))));
}

/** Cidade `{ codigo?, nome, uf }` bem formada (código, se tem, com 7 algarismos e do mesmo estado). */
export function ehCidade(cidade) {
  if (!ehObjeto(cidade) || !UFS.includes(cidade.uf) || !ehTexto(cidade.nome) || !aparar(cidade.nome)) return false;
  if (tamanho(cidade.nome) > 60) return false;
  if (cidade.codigo === undefined || cidade.codigo === null) return true;
  return typeof cidade.codigo === 'string' && FORMATO_DO_MUNICIPIO.test(cidade.codigo) && cidade.codigo.startsWith(CODIGO_DO_ESTADO[cidade.uf]);
}

/**
 * Confere um rascunho (ou o corpo de `POST /publicacoes`) contra as regras de forma do tipo e o perfil de quem publica.
 * Não olha o filtro de texto (isso é `trechosMarcados`) nem limites do dia (servidor).
 * @param {object} rascunho  rascunho do aparelho (`{ tipo, campos, fotos, marcados }`) ou corpo da API
 * @param {object} perfil    o meu perfil (`soOlhar`, `situacao`, `ofereceServico`, `oficios`)
 * @param {{ listas?: object, paraPublicar?: boolean }} [o] `listas` = comunidade-listas.json (confere serviços,
 *   assuntos e momentos); `paraPublicar` exige também as fotos conferidas ("Nada disso aparece")
 * @returns {{ ok: boolean, erros: { campo: string, motivo: string }[] }}
 */
export function validarPublicacao(rascunho, perfil, { listas = null, paraPublicar = false } = {}) {
  const erros = [];
  const erro = (campo, motivo) => erros.push({ campo, motivo });
  const p = formaDaPublicacao(rascunho);
  const tipo = TIPOS[p.tipo];
  if (!tipo) {
    erro('tipo', 'tipo-invalido');
    return { ok: false, erros };
  }

  // Quem publica.
  if (!ehObjeto(perfil) || perfil.situacao === 'saiu') erro('perfil', 'sem-perfil');
  else if (perfil.soOlhar) erro('perfil', 'perfil-incompleto');
  else if (perfil.situacao === 'suspenso') erro('perfil', 'suspenso');
  else if (tipo.precisaOferecerServico && !perfil.ofereceServico) erro('perfil', 'precisa-oferecer');
  else if (tipo.precisaOferecerServico && perfil.situacao !== 'aprovado') erro('perfil', 'perfil-em-analise');

  // Campos de fora do tipo.
  for (const k of Object.keys(p.extra)) {
    if (!tipo.extra.includes(k) && p.extra[k] !== undefined && p.extra[k] !== null && p.extra[k] !== '') erro(`extra.${k}`, 'campo-de-outro-tipo');
  }

  // Texto. O máximo é medido no texto como veio (é o que se guarda: espaços e quebras de linha contam); o mínimo e o
  // "vazio", no texto sem os espaços.
  const letras = tamanho(aparar(p.texto));
  if (tipo.texto.maximo === 0 ? letras > 0 : tamanho(p.texto) > tipo.texto.maximo) erro('texto', tipo.texto.maximo === 0 ? 'campo-de-outro-tipo' : 'longo');
  const semFoto = p.fotos.length === 0;
  if (tipo.fotoOuTexto) {
    if (semFoto && letras === 0) erro('texto', 'foto-ou-texto');
  } else if (letras < tipo.texto.minimo) erro('texto', letras === 0 ? 'vazio' : 'curto');

  // Fotos.
  if (p.fotos.length < tipo.fotos.minimo && !tipo.fotoOuMolde) erro('fotos', 'poucas');
  if (p.fotos.length > tipo.fotos.maximo) erro('fotos', 'demais');
  p.fotos.forEach((f, i) => {
    if (f.papel !== undefined && f.papel !== null) {
      if (!tipo.papeis) erro(`fotos.${i}.papel`, 'campo-de-outro-tipo');
      else if (!PAPEIS.includes(f.papel)) erro(`fotos.${i}.papel`, 'invalido');
    }
    const alt = f.alt ?? f.legenda;
    if (alt !== undefined && alt !== null && (!ehTexto(alt) || tamanho(alt) > TAMANHOS.legenda)) erro(`fotos.${i}.alt`, 'longo');
    if (paraPublicar && 'imagem' in f && f.conferida !== true) erro(`fotos.${i}`, 'nao-conferida');
  });
  if (paraPublicar && p.fotos.length && !p.fotos.some((f) => 'imagem' in f) && !p.conferiFotos) erro('fotos', 'nao-conferida');

  // Lugar das fotos (5 tipos, sempre que têm foto) e pessoas na foto.
  if (tipo.pedeLugar && !semFoto) {
    if (p.extra.lugar === undefined || p.extra.lugar === null || p.extra.lugar === '') erro('extra.lugar', 'falta');
    else if (!LUGARES.includes(p.extra.lugar)) erro('extra.lugar', 'invalido');
  } else if (tipo.pedeLugar && p.extra.lugar != null && !LUGARES.includes(p.extra.lugar)) erro('extra.lugar', 'invalido');
  if (tipo.pedePessoas && !semFoto) {
    if (p.extra.pessoasNaFoto == null || p.extra.pessoasNaFoto === '') erro('extra.pessoasNaFoto', 'falta');
    else if (!PESSOAS_NA_FOTO.includes(p.extra.pessoasNaFoto)) erro('extra.pessoasNaFoto', 'invalido');
  } else if (tipo.pedePessoas && p.extra.pessoasNaFoto != null && !PESSOAS_NA_FOTO.includes(p.extra.pessoasNaFoto)) erro('extra.pessoasNaFoto', 'invalido');

  // Cidade.
  if (p.cidade === null || p.cidade === undefined) {
    if (!tipo.podeSemCidade) erro('cidade', 'falta');
  } else if (!ehCidade(p.cidade)) erro('cidade', 'invalido');

  // Marcados.
  if (p.marcados.length) {
    if (!tipo.marcaAmigos) erro('marcados', 'campo-de-outro-tipo');
    else if (p.marcados.length > TAMANHOS.marcados) erro('marcados', 'demais');
    else if (!p.marcados.every((m) => ehId(ehObjeto(m) ? m.perfil ?? m.id : m))) erro('marcados', 'invalido');
  }
  if (!VISIBILIDADES.includes(p.visibilidade)) erro('visibilidade', 'invalido');

  // Campos próprios de cada tipo.
  const servicosValidos = listas ? idsDosServicos(listas) : null;
  if (p.tipo === 'servico') {
    const oficios = lista(p.extra.oficios);
    if (!oficios.length) erro('extra.oficios', 'falta');
    else if (oficios.length > TAMANHOS.oficios || new Set(oficios).size !== oficios.length) erro('extra.oficios', 'demais');
    else if (ehObjeto(perfil) && !oficios.every((o) => lista(perfil.oficios).includes(o))) erro('extra.oficios', 'fora-do-perfil');
    const servicos = lista(p.extra.servicos);
    if (servicos.length > TAMANHOS.servicos) erro('extra.servicos', 'demais');
    else if (listas && !servicos.every((s) => idsDosServicos(listas, oficios).has(s))) erro('extra.servicos', 'invalido');
    const cidades = lista(p.extra.cidadesAtendidas);
    if (cidades.length > TAMANHOS.cidadesAtendidas) erro('extra.cidadesAtendidas', 'demais');
    else if (!cidades.every(ehCidade)) erro('extra.cidadesAtendidas', 'invalido');
  }
  if (p.tipo === 'trabalho' && p.extra.servicos != null) {
    const servicos = lista(p.extra.servicos);
    if (!Array.isArray(p.extra.servicos) || servicos.length > 1) erro('extra.servicos', 'demais');
    else if (servicosValidos && !servicos.every((s) => servicosValidos.has(s))) erro('extra.servicos', 'invalido');
  }
  if (p.tipo === 'obra' && p.extra.momento != null) {
    const momentos = listas ? lista(listas.momentosDaObra).map((m) => (ehObjeto(m) ? m.id : m)) : MOMENTOS;
    if (!momentos.includes(p.extra.momento)) erro('extra.momento', 'invalido');
  }
  if ((p.tipo === 'dica' || p.tipo === 'tendencia') && p.extra.assunto != null && listas) {
    if (!lista(listas.assuntos).some((a) => (ehObjeto(a) ? a.id : a) === p.extra.assunto)) erro('extra.assunto', 'invalido');
  }
  if (p.tipo === 'meme') {
    const temMolde = p.extra.molde != null && p.extra.molde !== '';
    if (temMolde && !MOLDES.includes(p.extra.molde)) erro('extra.molde', 'invalido');
    if (temMolde && !semFoto) erro('fotos', 'foto-ou-molde');
    if (!temMolde && semFoto) erro('fotos', 'foto-ou-molde');
    const cima = p.extra.textoDeCima ?? '';
    const baixo = p.extra.textoDeBaixo ?? '';
    for (const [campo, texto] of [['extra.textoDeCima', cima], ['extra.textoDeBaixo', baixo]]) {
      if (!ehTexto(texto)) erro(campo, 'invalido');
      else if (tamanho(texto) > TAMANHOS.meme) erro(campo, 'longo');
    }
    if (!aparar(cima) && !aparar(baixo)) erro('extra.textoDeCima', 'vazio');
  }
  return { ok: erros.length === 0, erros };
}

/**
 * Os trechos que o filtro de forma marca em cada texto da publicação (texto, textos do meme, legendas), no formato
 * da resposta 422: `[{ campo, trecho, inicio, fim, motivo }]`.
 */
export function trechosMarcados(rascunho) {
  const p = formaDaPublicacao(rascunho);
  const saida = [];
  const olhar = (campo, texto, onde) => {
    for (const a of avisos(texto, { onde })) saida.push({ campo, ...a });
  };
  olhar('texto', p.texto, 'publicacao');
  if (p.tipo === 'meme') {
    olhar('extra.textoDeCima', p.extra.textoDeCima, 'meme');
    olhar('extra.textoDeBaixo', p.extra.textoDeBaixo, 'meme');
  }
  p.fotos.forEach((f, i) => olhar(`fotos.${i}.alt`, f.alt ?? f.legenda, 'legenda'));
  return saida;
}

/**
 * Confere `dados/comunidade-listas.json` (4.7). `profissoes` = dados/profissoes.json (os ofícios de serviços).
 * @returns {{ ok: boolean, erros: string[] }}
 */
export function validarListas(json, { profissoes = null } = {}) {
  const erros = [];
  if (!ehObjeto(json)) return { ok: false, erros: ['o arquivo não é um objeto'] };
  if (!Number.isInteger(json.versao) || json.versao < 1) erros.push('versao');
  const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const comNome = (itens, nome) => {
    if (!Array.isArray(itens) || !itens.length) {
      erros.push(`${nome}: lista vazia`);
      return [];
    }
    const ids = [];
    for (const it of itens) {
      if (!ehObjeto(it) || !ID.test(it.id ?? '') || !ehTexto(it.nome) || !aparar(it.nome) || tamanho(it.nome) > 60) erros.push(`${nome}: item mal formado ${JSON.stringify(it)}`);
      else ids.push(it.id);
    }
    if (new Set(ids).size !== ids.length) erros.push(`${nome}: id repetido`);
    return ids;
  };
  const idsDasProfissoes = profissoes ? new Set(lista(profissoes.profissoes).map((p) => p.id)) : null;
  if (!ehObjeto(json.servicosPorOficio)) erros.push('servicosPorOficio');
  else {
    const todos = [];
    for (const [oficio, servicos] of Object.entries(json.servicosPorOficio)) {
      if (idsDasProfissoes && !idsDasProfissoes.has(oficio)) erros.push(`servicosPorOficio: ofício fora de profissoes.json: ${oficio}`);
      todos.push(...comNome(servicos, `servicosPorOficio.${oficio}`));
    }
    if (new Set(todos).size !== todos.length) erros.push('servicosPorOficio: o mesmo id de serviço em dois ofícios');
  }
  const assuntos = comNome(json.assuntos, 'assuntos');
  if (!assuntos.includes('outro')) erros.push('assuntos: falta "outro"');
  const momentos = lista(json.momentosDaObra);
  if (JSON.stringify(momentos) !== JSON.stringify(MOMENTOS)) erros.push('momentosDaObra: diferente de MOMENTOS');
  const moldes = lista(json.moldes).map((m) => (ehObjeto(m) ? m.id : m));
  if (JSON.stringify(moldes) !== JSON.stringify(MOLDES)) erros.push('moldes: diferente de MOLDES');
  if (!Array.isArray(json.motivosDeDenuncia) || !json.motivosDeDenuncia.length) erros.push('motivosDeDenuncia');
  else {
    for (const m of json.motivosDeDenuncia) {
      if (!ehObjeto(m) || !ID.test(m.id ?? '') || !ehTexto(m.texto) || typeof m.grave !== 'boolean' || typeof m.escondePerfil !== 'boolean'
        || !Array.isArray(m.alvos) || !m.alvos.length || !m.alvos.every((a) => ['publicacao', 'comentario', 'perfil', 'conversa', 'mensagem'].includes(a))) {
        erros.push(`motivosDeDenuncia: item mal formado ${JSON.stringify(m)}`);
      }
    }
  }
  if (!Array.isArray(json.recusas) || !json.recusas.length) erros.push('recusas');
  else for (const r of json.recusas) if (!ehObjeto(r) || !ID.test(r.id ?? '') || !ehTexto(r.texto)) erros.push(`recusas: item mal formado ${JSON.stringify(r)}`);
  if (!Array.isArray(json.palavrasReservadas) || !json.palavrasReservadas.every((p) => ehTexto(p) && p.trim())) erros.push('palavrasReservadas');
  return { ok: erros.length === 0, erros };
}
