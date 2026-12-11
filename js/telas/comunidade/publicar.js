// Comunidade: publicar (desenho, seção 3.4). Três telas:
// - `comunidade-publicar`: "O que você quer publicar?", os 8 cartões (Meu serviço só para quem marcou "Ofereço
//   serviço"), os rascunhos deste aparelho ("Continuar de onde parei", com apagar) e o teto de itens em análise;
// - `comunidade-publicar-<tipo>`: montar a publicação. Tudo nasce do celular: câmera, galeria, texto ou voz. Nada vem
//   da obra (não há "pegar da obra", nem lista de fotos do app). Cada foto entra redesenhada no canvas (sem os dados
//   escondidos, como local e modelo do celular). O rascunho se grava sozinho no aparelho a cada mudança e o id dele
//   fica na entrada do histórico (recarregar a página volta ao mesmo rascunho). "Revisar" só acende com o mínimo do tipo;
// - `comunidade-editar-<id>`: mudar uma publicação minha (texto, cidade e quem vê; a mudança volta à análise).
//
// Texto de dado entra sempre como texto. Nenhuma cor aqui: css/comunidade-publicar.css, pelas variáveis.

import * as ui from '../../ui.js';
import * as tempo from '../../tempo.js';
import * as porta from '../../servicos/comunidade.js';
import { TIPOS, IDS_DOS_TIPOS, TAMANHOS, MOMENTOS, papeisPadrao, validarPublicacao, ehCidade, temAntesEDepois } from '../../nucleo/comunidade-tipos.js';
import { avisos as avisosDoFiltro } from '../../nucleo/comunidade-filtro.js';
import { campoComVoz } from '../voz.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import {
  abrirComGuarda, podeAgir, fraseDoErro, mostrarErro, irMontarOPerfil, pedirAbaDoEu, tirarAbaDoEuPedida, PRINCIPAL,
} from './casca.js';
import { escolhaDeCidade, ligarEscolhaDeCidade } from './cidades.js';
import { redesenhar } from './editor-foto.js';
import { MOLDES, desenhoDoMolde, memeEmHtml, ehMolde } from './moldes.js';
import { carregarListas, carregarOficios as carregarOficiosDoEspaco } from './listas.js';

const { html } = ui;

/** O ícone de cada tipo (desenho, seção 3.4). */
export const ICONE_DO_TIPO = Object.freeze({
  servico: 'aventalDeFerramentas',
  trabalho: 'antesEDepois',
  obra: 'paredeSubindo',
  dica: 'caderninhoComLapis',
  tendencia: 'amostraDeCores',
  'dia-a-dia': 'marmita',
  causo: 'radinhoDeObra',
  meme: 'betoneiraRindo',
});

/**
 * Quantas publicações em análise de uma vez, pelo desenho (seções 5.5 e 7.6): 1 antes de o perfil ser aprovado e 3
 * depois. Só para avisar antes; quem decide é o servidor (`409 muitas-em-analise`).
 */
const EM_ANALISE_DE_UMA_VEZ = Object.freeze({ perfilEmAnalise: 1, aprovado: 3 });

/** Rascunho guardado há mais que isto ganha a linha "Rascunho de mais de 30 dias". */
const RASCUNHO_VELHO_MS = 30 * 24 * 60 * 60 * 1000;

/** O rótulo do texto principal de cada tipo (o meme não tem texto principal). */
const ROTULO_DO_TEXTO = Object.freeze({
  servico: 'servico.oQueFaco',
  trabalho: 'trabalho.oQueFoiFeito',
  obra: 'obra.conte',
  dica: 'dica.texto',
  tendencia: 'tendencia.texto',
  'dia-a-dia': 'diaADia.texto',
  causo: 'causo.texto',
});

/** A linha de ajuda embaixo do texto de cada tipo. */
const DICA_DO_TEXTO = Object.freeze({
  servico: 'publicar.semValor',
  trabalho: 'publicar.semValor',
  dica: 'dica.risco',
  tendencia: 'tendencia.semMarca',
  causo: 'causo.semNome',
});

// ───────────────────────── listas e perfil ─────────────────────────

// `dados/comunidade-listas.json` (serviços por ofício, assuntos, momentos, moldes) vem do módulo único do espaço
// (listas.js), lido uma vez para todas as telas; null quando não deu para ler.
export { carregarListas };

/** Os nomes dos ofícios (`dados/profissoes.json`, pelo mesmo módulo): Map id → nome. Vazio quando não deu para ler. */
async function carregarOficios() {
  const lista = await carregarOficiosDoEspaco();
  return new Map((lista || []).map((p) => [p.id, String(p.nome || p.id)]));
}

/** O meu perfil completo (ofícios, cidade, "Ofereço serviço"); sem ele, o que o estado traz. */
export async function lerMeuPerfil(estado) {
  try {
    const r = await porta.meuPerfil();
    if (r && r.perfil && typeof r.perfil === 'object') return r.perfil;
  } catch {
    // sem o perfil completo: vale o do estado
  }
  return estado && estado.perfil ? estado.perfil : null;
}

/** A cidade `{ codigo?, nome, uf }` do perfil, se for boa. */
function cidadeDoPerfil(perfil) {
  const c = perfil && perfil.cidade;
  if (!c || typeof c !== 'object') return null;
  const cidade = { nome: c.nome, uf: c.uf, ...(c.codigo ? { codigo: c.codigo } : {}) };
  return ehCidade(cidade) ? cidade : null;
}

/** "Cidade/UF" para a tela. */
export function nomeDaCidade(c) {
  return c && c.nome && c.uf ? `${c.nome}/${c.uf}` : '';
}

/** Os serviços da lista para alguns ofícios: [{ id, nome }], sem repetir. */
function servicosDosOficios(listas, oficios) {
  const porOficio = listas && listas.servicosPorOficio && typeof listas.servicosPorOficio === 'object' ? listas.servicosPorOficio : {};
  const vistos = new Set();
  const saida = [];
  for (const o of Array.isArray(oficios) ? oficios : []) {
    for (const s of Array.isArray(porOficio[o]) ? porOficio[o] : []) {
      if (!s || typeof s.id !== 'string' || vistos.has(s.id)) continue;
      vistos.add(s.id);
      saida.push({ id: s.id, nome: String(s.nome || s.id) });
    }
  }
  return saida;
}

/** O nome de um serviço da lista. */
export function nomeDoServico(listas, id) {
  const porOficio = listas && listas.servicosPorOficio && typeof listas.servicosPorOficio === 'object' ? listas.servicosPorOficio : {};
  for (const itens of Object.values(porOficio)) {
    const s = Array.isArray(itens) ? itens.find((x) => x && x.id === id) : null;
    if (s) return String(s.nome || id);
  }
  return String(id || '').replace(/-/g, ' ');
}

/** O nome de um assunto da lista. */
export function nomeDoAssunto(listas, id) {
  const a = listas && Array.isArray(listas.assuntos) ? listas.assuntos.find((x) => x && x.id === id) : null;
  return a ? String(a.nome || id) : String(id || '').replace(/-/g, ' ');
}

/**
 * Os ofícios dos meus "Meu serviço" já publicados (até 5 páginas da lista "Publicadas"). Vazio quando não deu para ler.
 * @returns {Promise<Set<string>>}
 */
async function oficiosDosMeusServicos() {
  const saida = new Set();
  let cursor;
  try {
    for (let pagina = 0; pagina < 5; pagina += 1) {
      const r = await porta.minhasPublicacoes('publicada', cursor);
      for (const p of r && Array.isArray(r.itens) ? r.itens : []) {
        if (!p || p.tipo !== 'servico' || !p.extra || !Array.isArray(p.extra.oficios)) continue;
        for (const o of p.extra.oficios) if (typeof o === 'string') saida.add(o);
      }
      cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : undefined;
      if (!cursor) break;
    }
  } catch {
    // sem a lista: a linha "O novo entra no lugar" só não aparece
  }
  return saida;
}

// ───────────────────────── a frase do que falta ─────────────────────────

/**
 * A frase curta de um erro de forma (validarPublicacao): o que falta para "Revisar" ou "Publicar" acender.
 * @param {{campo: string, motivo: string}} erro
 */
export function fraseDaFalta(erro) {
  const campo = erro && erro.campo;
  const motivo = erro && erro.motivo;
  if (campo === 'texto') {
    if (motivo === 'longo') return t('publicar.erro.longo');
    if (motivo === 'foto-ou-texto') return t('publicar.erro.fotoOuTexto');
    return t('publicar.erro.curto');
  }
  if (campo === 'fotos' || /^fotos\.\d+$/.test(campo || '')) {
    if (motivo === 'foto-ou-molde') return t('publicar.erro.fotoOuMolde');
    if (motivo === 'poucas') return t('publicar.erro.poucasFotos');
    if (motivo === 'nao-conferida') return t('publicar.erro.naoConferida');
    if (motivo === 'demais') return t('publicar.maxFotos');
  }
  if (campo === 'extra.lugar') return t('publicar.falta', { isso: t('lugar.pergunta') });
  if (campo === 'extra.pessoasNaFoto') return t('publicar.falta', { isso: t('pessoas.pergunta') });
  if (campo === 'cidade') return t('publicar.falta', { isso: t('publicar.cidade') });
  if (campo === 'extra.oficios') return motivo === 'fora-do-perfil' ? t('publicar.erro.foraDoPerfil') : t('publicar.falta', { isso: t('entrar.oficio') });
  if (campo === 'extra.textoDeCima' || campo === 'extra.textoDeBaixo') return motivo === 'longo' ? t('publicar.erro.longo') : t('publicar.erro.memeTexto');
  if (campo === 'perfil') {
    if (motivo === 'precisa-oferecer') return t('publicar.precisaOferecer');
    if (motivo === 'perfil-em-analise') return t('estado.emAnalise');
    if (motivo === 'perfil-incompleto') return t('estado.precisaPerfil', { isso: t('estado.isso.publicar') });
  }
  return t('erro.campo-invalido');
}

/** As frases do que falta, sem repetir. */
export function frasesDasFaltas(erros) {
  return [...new Set((Array.isArray(erros) ? erros : []).map(fraseDaFalta))];
}

// ───────────────────────── recados entre telas ─────────────────────────

let rascunhoParaAbrir = null;
let avisoNaEscolha = null;

/** O perfil deve abrir na aba "Em análise"? (e esquece o pedido). O recado mora na casca (perfil.js o lê de lá). */
export function pedidoDaAbaEmAnalise() {
  return tirarAbaDoEuPedida() === 'em-analise';
}

/** Leva ao meu perfil, na aba "Em análise" (desenho 3.5, item 4). */
export function irParaEmAnalise() {
  pedirAbaDoEu('em-analise');
  location.hash = '#comunidade-eu';
}

/** Abre um rascunho guardado na tela de montar. */
export function abrirRascunho(id, tipo) {
  rascunhoParaAbrir = id;
  location.hash = `#comunidade-publicar-${tipo}`;
}

/** Guarda o id do rascunho na entrada do histórico (recarregar a página volta ao mesmo rascunho). */
function lembrarNaHistoria(id) {
  try {
    const antes = history.state && typeof history.state === 'object' ? history.state : {};
    history.replaceState({ ...antes, espRascunho: id }, '', location.href);
  } catch {
    // sem histórico: o rascunho continua em "Continuar de onde parei"
  }
}

function rascunhoDaHistoria() {
  try {
    const s = history.state;
    return s && typeof s.espRascunho === 'string' ? s.espRascunho : null;
  } catch {
    return null;
  }
}

// ───────────────────────── `comunidade-publicar` ─────────────────────────

function cartaoDoTipo(tipo) {
  return html`<li><a class="esp-tipo" href="#comunidade-publicar-${tipo}" data-acao="escolher-tipo" data-tipo="${tipo}">
    <span class="esp-tipo-icone azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco(ICONE_DO_TIPO[tipo])}</span>
    <span class="esp-tipo-nome">${t(`tipo.${tipo}`)}</span>
    <span class="esp-tipo-linha">${t(`tipo.${tipo}.linha`)}</span>
  </a></li>`;
}

function linhaDoRascunho(r) {
  const tipo = IDS_DOS_TIPOS.includes(r.tipo) ? r.tipo : null;
  if (!tipo) return '';
  const resumo = resumoDoTexto(r.campos && r.campos.texto);
  const quando = Date.parse(r.atualizadoEm);
  const velho = Number.isFinite(quando) && tempo.milissegundos() - quando > RASCUNHO_VELHO_MS;
  return html`<li class="esp-rascunho" data-esp-rascunho="${r.id}">
    <button type="button" class="esp-rascunho-abrir" data-acao="continuar-rascunho" data-id="${r.id}" data-tipo="${tipo}">
      <span class="esp-rascunho-icone" aria-hidden="true">${iconeDoEspaco(ICONE_DO_TIPO[tipo])}</span>
      <span class="esp-rascunho-textos">
        <span class="esp-rascunho-nome">${t(`tipo.${tipo}`)}</span>
        ${resumo ? html`<span class="esp-rascunho-resumo">${resumo}</span>` : ''}
        <span class="mudo">${tempo.haQuanto(r.atualizadoEm)}</span>
        ${velho ? html`<span class="esp-rascunho-velho" data-esp-rascunho-velho>${t('publicar.rascunhoVelho')}</span>` : ''}
      </span>
    </button>
    ${ui.botaoIcone({ rotulo: `${t('comum.apagar')}: ${t(`tipo.${tipo}`)}`, icone: 'lixeira', acao: 'apagar-rascunho', dados: { id: r.id } })}
  </li>`;
}

/** O começo do texto de uma publicação ou de um rascunho (até 60 letras), para a pessoa reconhecer qual é. */
function resumoDoTexto(texto) {
  const s = typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ') : '';
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
}

/**
 * O teto de itens em análise, com a lista do que já foi mandado: o tipo e o começo do texto. A `Publicacao` não traz a
 * data de envio (contrato 5.4: `publicadaEm` só existe depois de aprovada), então a linha não diz "há quanto tempo".
 */
function blocoDoTeto(emAnalise) {
  return html`<section class="esp-teto" data-esp-teto aria-labelledby="esp-teto-titulo">
    <p class="esp-teto-titulo" id="esp-teto-titulo">${ui.icone('alerta')}<span>${t('publicar.muitasEmAnalise')}</span></p>
    <ul class="esp-teto-lista" role="list">
      ${emAnalise.map((p) => {
        const resumo = resumoDoTexto(p.tipo === 'meme' && p.extra ? p.extra.textoDeCima || p.extra.textoDeBaixo : p.texto);
        return html`<li data-esp-teto-item><span class="esp-teto-tipo">${IDS_DOS_TIPOS.includes(p.tipo) ? t(`tipo.${p.tipo}`) : ''}</span>${resumo ? html` <span class="mudo" data-esp-teto-resumo>${resumo}</span>` : ''}</li>`;
      })}
    </ul>
    ${ui.botao({ rotulo: t('eu.abaEmAnalise'), acao: 'ver-em-analise', tipo: 'secundario', largo: true })}
  </section>`;
}

/** `comunidade-publicar`: o que publicar, os rascunhos e o teto de itens em análise. */
export async function telaPublicar(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const e = g.estado;
  const perfil = await lerMeuPerfil(e);
  const soOlhar = Boolean((perfil && perfil.soOlhar) || (e.perfil && e.perfil.soOlhar));
  let guardados = [];
  try {
    guardados = await porta.rascunhos();
  } catch {
    guardados = [];
  }
  let emAnalise = [];
  if (!soOlhar) {
    try {
      const r = await porta.minhasPublicacoes('em-analise');
      emAnalise = r && Array.isArray(r.itens) ? r.itens : [];
    } catch {
      emAnalise = [];
    }
  }
  const recado = avisoNaEscolha;
  avisoNaEscolha = null;
  const aprovado = perfil && perfil.situacao === 'aprovado';
  const teto = aprovado ? EM_ANALISE_DE_UMA_VEZ.aprovado : EM_ANALISE_DE_UMA_VEZ.perfilEmAnalise;
  const noTeto = !soOlhar && emAnalise.length >= teto;
  const tipos = IDS_DOS_TIPOS.filter((id) => id !== 'servico' || (perfil && perfil.ofereceServico === true));
  const rascunhos = guardados.filter((r) => IDS_DOS_TIPOS.includes(r.tipo));

  g.mostrar(html`<div class="esp-tela esp-publicar" data-esp-publicar>
    ${recado ? ui.nota({ tipo: 'alerta', texto: t(recado) }) : ''}
    ${soOlhar ? html`<div class="esp-precisa" data-esp-precisa-perfil>
      <p>${t('estado.precisaPerfil', { isso: t('estado.isso.publicar') })}</p>
      ${ui.botao({ rotulo: t('estado.criarApelido'), acao: 'criar-apelido', largo: true, dados: PRINCIPAL })}
    </div>` : ''}
    ${noTeto ? blocoDoTeto(emAnalise) : ''}
    ${!noTeto && !soOlhar && perfil && perfil.situacao === 'em-analise' ? html`<p class="esp-linha-nota" data-esp-uma-em-analise>${ui.icone('info')}<span>${t('publicar.umaEmAnalise')}</span></p>` : ''}
    ${rascunhos.length ? html`<section class="esp-rascunhos" aria-labelledby="esp-rascunhos-titulo">
      <h2 class="esp-subtitulo" id="esp-rascunhos-titulo">${t('publicar.continuar')}</h2>
      <ul class="esp-rascunhos-lista" role="list">${rascunhos.map(linhaDoRascunho)}</ul>
      <p class="mudo">${t('publicar.rascunhoGuardado')}</p>
    </section>` : ''}
    <h2 class="esp-subtitulo">${t('publicar.titulo')}</h2>
    <ul class="esp-tipos" role="list" data-esp-tipos>${tipos.map(cartaoDoTipo)}</ul>
  </div>`);

  ctx.acoes({
    // A frase já está na tela: o botão vai direto montar o perfil (sem a folha que repete a mesma pergunta).
    'criar-apelido': () => irMontarOPerfil(),
    'ver-em-analise': () => irParaEmAnalise(),
    'escolher-tipo': (el) => {
      if (!podeAgir({ perfil: { ...(e.perfil || {}), ...(perfil || {}) } }, 'publicar')) return;
      location.hash = `#comunidade-publicar-${el.dataset.tipo}`;
    },
    'continuar-rascunho': (el) => {
      if (!podeAgir({ perfil: { ...(e.perfil || {}), ...(perfil || {}) } }, 'publicar')) return;
      rascunhoParaAbrir = el.dataset.id;
      location.hash = `#comunidade-publicar-${el.dataset.tipo}`;
    },
    'apagar-rascunho': async (el) => {
      const sim = await ui.confirmar({ titulo: t('publicar.apagarRascunho'), sim: t('comum.apagar'), nao: t('comum.cancelar'), perigo: true });
      if (!sim) return;
      try {
        await porta.apagarRascunho(el.dataset.id);
        ui.aviso(t('publicar.rascunhoApagado'), { tipo: 'ok' });
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
      ctx.atualizar();
    },
  });
}

// ───────────────────────── `comunidade-publicar-<tipo>` ─────────────────────────

/** Só os campos do tipo em `extra`, sem os vazios. */
function extraDoTipo(tipo, extra) {
  const saida = {};
  for (const k of TIPOS[tipo].extra) {
    const v = extra ? extra[k] : undefined;
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
    saida[k] = Array.isArray(v) ? [...v] : v;
  }
  return saida;
}

function rascunhoNovo(tipo, perfil) {
  const extra = {};
  if (tipo === 'servico') {
    const oficios = Array.isArray(perfil && perfil.oficios) ? perfil.oficios.filter((o) => typeof o === 'string' && o !== 'outro').slice(0, TAMANHOS.oficios) : [];
    extra.oficios = oficios;
    const c = cidadeDoPerfil(perfil);
    extra.cidadesAtendidas = c ? [c] : [];
  }
  return {
    id: null,
    tipo,
    campos: { texto: '', extra, cidade: cidadeDoPerfil(perfil), visibilidade: 'todos' },
    fotos: [],
    marcados: [],
    passo: 'montar',
  };
}

/** O rascunho lido do aparelho (porta.rascunho) na forma de trabalho das telas, com o endereço blob: de cada foto. */
export function rascunhoDoAparelho(x) {
  const campos = x.campos && typeof x.campos === 'object' ? x.campos : {};
  return {
    id: x.id,
    tipo: x.tipo,
    campos: {
      ...campos,
      texto: typeof campos.texto === 'string' ? campos.texto : '',
      extra: campos.extra && typeof campos.extra === 'object' ? { ...campos.extra } : {},
      cidade: campos.cidade === undefined ? null : campos.cidade,
      visibilidade: campos.visibilidade === 'amigos' ? 'amigos' : 'todos',
    },
    fotos: (Array.isArray(x.fotos) ? x.fotos : []).filter((f) => f && (f.grande || f.mini)).map((f) => ({
      imagem: f.imagem,
      grande: f.grande || f.mini,
      mini: f.mini || f.grande,
      largura: f.largura,
      altura: f.altura,
      papel: f.papel || null,
      conferida: f.conferida === true,
      alt: f.alt || '',
      url: URL.createObjectURL(f.mini || f.grande),
    })),
    marcados: Array.isArray(x.marcados) ? x.marcados.filter((m) => typeof m === 'string') : [],
    passo: x.passo || 'montar',
  };
}

/** O rascunho no formato de guardar (porta.guardarRascunho). */
export function paraGuardar(r) {
  const tipo = TIPOS[r.tipo];
  return {
    ...(r.id ? { id: r.id } : {}),
    tipo: r.tipo,
    campos: {
      ...(r.campos.papeisAMao ? { papeisAMao: true } : {}),
      texto: r.campos.texto || '',
      extra: extraDoTipo(r.tipo, r.campos.extra),
      cidade: r.campos.cidade || null,
      visibilidade: r.campos.visibilidade === 'amigos' ? 'amigos' : 'todos',
    },
    fotos: r.fotos.map((f) => ({
      ...(f.imagem ? { imagem: f.imagem } : {}),
      grande: f.grande,
      mini: f.mini,
      largura: f.largura,
      altura: f.altura,
      papel: tipo && tipo.papeis ? f.papel || null : null,
      conferida: f.conferida === true,
      alt: f.alt || '',
    })),
    marcados: tipo && tipo.marcaAmigos ? [...r.marcados] : [],
    passo: r.passo || 'montar',
  };
}

/** O mesmo rascunho no formato da conferência (validarPublicacao, trechosMarcados), sem os bytes. */
export function paraConferir(r) {
  const g = paraGuardar(r);
  return { ...g, fotos: g.fotos.map(({ grande, mini, ...f }) => ({ ...f, imagem: f.imagem || 'nova' })) };
}

/** `comunidade-publicar-<tipo>`: montar a publicação. */
export async function telaMontar(ctx, tipoDaRota) {
  const tipo = tipoDaRota || (ctx.grupos && ctx.grupos[0]);
  if (!TIPOS[tipo]) {
    location.replace('#comunidade-publicar');
    return;
  }
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const e = g.estado;
  const [perfil, listas, oficios] = await Promise.all([lerMeuPerfil(e), carregarListas(), carregarOficios()]);
  if (!perfil || perfil.soOlhar || (e.perfil && e.perfil.soOlhar)) {
    // "Só olhar": a escolha mostra "Para publicar, crie seu apelido."
    location.replace('#comunidade-publicar');
    return;
  }
  if (TIPOS[tipo].precisaOferecerServico && perfil.ofereceServico !== true) {
    avisoNaEscolha = 'publicar.precisaOferecer';
    location.replace('#comunidade-publicar');
    return;
  }

  // O rascunho: o pedido por "Continuar de onde parei", o da entrada do histórico (recarregou) ou um novo.
  const pedido = rascunhoParaAbrir;
  rascunhoParaAbrir = null;
  const id = pedido || rascunhoDaHistoria();
  let r = null;
  if (id) {
    try {
      const x = await porta.rascunho(id);
      if (x && x.tipo === tipo) r = rascunhoDoAparelho(x);
    } catch {
      r = null;
    }
  }
  if (r) lembrarNaHistoria(r.id);
  else r = rascunhoNovo(tipo, perfil);

  const def = TIPOS[tipo];
  const nomes = new Map(); // id do amigo → apelido (para os marcados)
  let ultimaCidade = r.campos.cidade || cidadeDoPerfil(perfil);
  let modoDoMeme = tipo === 'meme' ? (r.campos.extra.molde ? 'molde' : (r.fotos.length ? 'foto' : null)) : null;
  let trazendoFotos = false;
  let oficiosComServico = new Set(); // ofícios que já têm um "Meu serviço" publicado (lido depois de desenhar)

  // Endereços blob: das fotos, soltos quando a tela sai.
  const soltar = (f) => {
    if (f && f.url) URL.revokeObjectURL(f.url);
  };
  ctx.aoSair(() => {
    for (const f of r.fotos) soltar(f);
  });

  // ── gravar sozinho (uma gravação por vez; o texto espera a pessoa parar de digitar) ──
  let fila = Promise.resolve();
  let relogio = null;
  const gravarAgora = async () => {
    const fotos = [...r.fotos];
    try {
      const salvo = await porta.guardarRascunho(paraGuardar(r));
      if (!r.id && salvo && salvo.id) {
        r.id = salvo.id;
        if (ctx.raiz.isConnected) lembrarNaHistoria(r.id);
      }
      (salvo && Array.isArray(salvo.fotos) ? salvo.fotos : []).forEach((f, i) => {
        if (fotos[i] && f && f.imagem) fotos[i].imagem = f.imagem;
      });
    } catch (erro) {
      ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    }
  };
  const gravar = () => {
    clearTimeout(relogio);
    relogio = null;
    fila = fila.then(gravarAgora, gravarAgora);
    return fila;
  };
  const gravarDepois = () => {
    clearTimeout(relogio);
    relogio = setTimeout(() => { gravar(); }, 350);
  };
  ctx.aoSair(() => {
    if (relogio) gravar();
  });

  // ── o que falta ──
  const conferir = () => validarPublicacao(paraConferir(r), perfil, { listas });

  function atualizarRevisar() {
    const parte = ctx.raiz.querySelector('[data-esp-parte="revisar"]');
    if (!parte) return;
    const c = conferir();
    const botao = parte.querySelector('[data-acao="revisar"]');
    if (botao) botao.disabled = !c.ok || trazendoFotos;
    const falta = parte.querySelector('[data-esp-falta]');
    if (falta) {
      const frases = c.ok ? [] : frasesDasFaltas(c.erros).slice(0, 2);
      falta.textContent = frases.join(' ');
      falta.hidden = !frases.length;
    }
  }

  // ── as partes da tela ──
  function papeisCertos() {
    if (!def.papeis) {
      for (const f of r.fotos) f.papel = null;
      return;
    }
    if (!r.campos.papeisAMao) {
      papeisPadrao(r.fotos).forEach((p, i) => { r.fotos[i].papel = p; });
      return;
    }
    for (const f of r.fotos) if (!f.papel) f.papel = 'durante';
  }

  function blocoDasFotos() {
    if (tipo === 'meme' && modoDoMeme !== 'foto') return '';
    const maximo = def.fotos.maximo;
    const cheio = r.fotos.length >= maximo;
    const total = r.fotos.length;
    const antes = def.papeis ? r.fotos.find((f) => f.papel === 'antes') : null;
    const depois = def.papeis ? [...r.fotos].reverse().find((f) => f.papel === 'depois') : null;
    return html`${tipo === 'servico' ? html`<h3 class="esp-passo-titulo">${t('servico.fotos')}</h3>` : ''}
      ${tipo === 'meme' ? html`<p class="esp-linha-nota">${ui.icone('info')}<span>${t('meme.soSua')}</span></p>` : ''}
      ${total ? html`<ul class="esp-fotos" role="list" data-esp-fotos="${total}">
        ${r.fotos.map((f, i) => html`<li class="esp-foto" data-esp-foto="${i}">
          <img src="${f.url}" alt="${t('revisar.foto', { n: i + 1, total })}" width="${f.largura || 400}" height="${f.altura || 400}">
          ${def.papeis ? html`<button type="button" class="esp-foto-papel" data-acao="foto-papel" data-indice="${i}" data-papel="${f.papel || ''}" aria-label="${t('revisar.foto', { n: i + 1, total })}. ${t('trabalho.papel')}: ${f.papel ? t(`trabalho.${f.papel}`) : ''}">${f.papel ? t(`trabalho.${f.papel}`) : ''}</button>` : ''}
          ${ui.botaoIcone({ rotulo: `${t('publicar.removerFoto')}: ${t('revisar.foto', { n: i + 1, total })}`, icone: 'lixeira', acao: 'foto-tirar', dados: { indice: i } })}
        </li>`)}
      </ul>` : ''}
      ${def.papeis && total > 1 ? html`<p class="mudo esp-montar-linha">${t('trabalho.ordem')}</p>` : ''}
      ${antes && depois && temAntesEDepois(r.fotos) ? html`<div class="esp-antes-depois" role="img" aria-label="${t('leitor.antesEDepois')}" data-esp-antes-depois>
        <figure><img src="${antes.url}" alt=""><figcaption aria-hidden="true">${t('trabalho.antes')}</figcaption></figure>
        <figure><img src="${depois.url}" alt=""><figcaption aria-hidden="true">${t('trabalho.depois')}</figcaption></figure>
      </div>` : ''}
      <p class="mudo" data-esp-trazendo role="status" ${trazendoFotos ? '' : ui.cru('hidden')}>${t('estado.carregando')}</p>
      ${cheio ? html`<p class="esp-linha-nota" data-esp-fotos-cheio>${ui.icone('info')}<span>${t('publicar.maxFotos')}</span></p>` : html`<div class="esp-montar-pegar">
        ${ui.botao({ rotulo: t('publicar.tirarFoto'), acao: 'foto-camera', icone: 'camera', tipo: 'secundario' })}
        ${ui.botao({ rotulo: t('publicar.galeria'), acao: 'foto-galeria', icone: 'galeria', tipo: 'secundario' })}
      </div>`}`;
  }

  function opcao(nome, valor, rotulo, marcado, linha = '') {
    return html`<label class="esp-opcao">
      <input type="radio" name="${nome}" value="${valor}" data-mudou="mudou-${nome}"${marcado ? ui.cru(' checked') : ''}>
      <span class="esp-opcao-textos"><span>${rotulo}</span>${linha ? html`<span class="mudo">${linha}</span>` : ''}</span>
    </label>`;
  }

  function blocoDasPerguntas() {
    const comFoto = r.fotos.length > 0;
    const partes = [];
    if (def.pedeLugar && comFoto) {
      const lugar = r.campos.extra.lugar;
      partes.push(html`<fieldset class="esp-escolha esp-pergunta" data-esp-lugar>
        <legend>${t('lugar.pergunta')}</legend>
        ${opcao('lugar', 'meu', t('lugar.meu'), lugar === 'meu')}
        ${opcao('lugar', 'cliente-deixou', t('lugar.cliente-deixou'), lugar === 'cliente-deixou')}
        ${opcao('lugar', 'nao-da-para-saber', t('lugar.nao-da-para-saber'), lugar === 'nao-da-para-saber', t('lugar.naoDaLinha'))}
      </fieldset>`);
    }
    if (def.pedePessoas && comFoto) {
      const pessoas = r.campos.extra.pessoasNaFoto;
      partes.push(html`<fieldset class="esp-escolha esp-pergunta" data-esp-pessoas>
        <legend>${t('pessoas.pergunta')}</legend>
        ${opcao('pessoas', 'nao', t('pessoas.nao'), pessoas === 'nao')}
        ${opcao('pessoas', 'deixou', t('pessoas.deixou'), pessoas === 'deixou')}
        ${opcao('pessoas', 'sem-reconhecer', t('pessoas.semReconhecer'), pessoas === 'sem-reconhecer')}
        <p class="esp-linha-nota">${ui.icone('alerta')}<span>${t('pessoas.menor')}</span></p>
      </fieldset>`);
    }
    return html`${partes}`;
  }

  function chip(grupo, valor, rotulo, ligado) {
    return html`<button type="button" class="esp-chip" data-acao="chip" data-grupo="${grupo}" data-valor="${valor}" aria-pressed="${ligado ? 'true' : 'false'}">${rotulo}</button>`;
  }

  function blocoDosServicos() {
    const oficiosEscolhidos = Array.isArray(r.campos.extra.oficios) ? r.campos.extra.oficios : [];
    const lista = servicosDosOficios(listas, tipo === 'servico' ? oficiosEscolhidos : (perfil.oficios || []));
    if (!lista.length) return '';
    const escolhidos = Array.isArray(r.campos.extra.servicos) ? r.campos.extra.servicos : [];
    const titulo = tipo === 'servico' ? t('servico.servicos') : t('trabalho.tipoDeServico');
    return html`<fieldset class="esp-escolha esp-chips-grupo" data-esp-servicos>
      <legend>${titulo}</legend>
      <div class="esp-chips">${lista.map((s) => chip('servicos', s.id, s.nome, escolhidos.includes(s.id)))}</div>
    </fieldset>`;
  }

  function blocoDasCidadesAtendidas() {
    const cidades = Array.isArray(r.campos.extra.cidadesAtendidas) ? r.campos.extra.cidadesAtendidas : [];
    return html`<fieldset class="esp-escolha" data-esp-cidades-atendidas>
      <legend>${t('servico.cidades')}</legend>
      ${cidades.length ? html`<ul class="esp-marcados" role="list">${cidades.map((c, i) => html`<li class="esp-marcado">
        <span>${nomeDaCidade(c)}</span>
        ${ui.botaoIcone({ rotulo: `${t('comum.apagar')}: ${nomeDaCidade(c)}`, icone: 'fechar', acao: 'cidade-atendida-tirar', dados: { indice: i } })}
      </li>`)}</ul>` : ''}
      ${cidades.length < TAMANHOS.cidadesAtendidas ? ui.botao({ rotulo: t('servico.adicionarCidade'), acao: 'cidade-atendida-mais', icone: 'mais', tipo: 'texto' }) : ''}
    </fieldset>`;
  }

  /** "Meu serviço": no máximo 1 ativo por ofício (3.4). Se um ofício escolhido já tem um publicado, a linha avisa. */
  function blocoUmPorOficio() {
    if (tipo !== 'servico') return '';
    const escolhidos = Array.isArray(r.campos.extra.oficios) ? r.campos.extra.oficios : [];
    if (!escolhidos.some((o) => oficiosComServico.has(o))) return '';
    return html`<p class="esp-linha-nota" data-esp-um-por-oficio>${ui.icone('info')}<span>${t('servico.umPorOficio')}</span></p>`;
  }

  function blocoDasEscolhas() {
    const partes = [];
    if (tipo === 'servico') {
      const doPerfil = Array.isArray(perfil.oficios) ? perfil.oficios.filter((o) => typeof o === 'string' && o !== 'outro') : [];
      const escolhidos = Array.isArray(r.campos.extra.oficios) ? r.campos.extra.oficios : [];
      partes.push(html`<fieldset class="esp-escolha esp-chips-grupo" data-esp-oficios>
        <legend>${t('entrar.oficio')}</legend>
        <div class="esp-chips">${doPerfil.map((o) => chip('oficios', o, oficios.get(o) || o.replace(/-/g, ' '), escolhidos.includes(o)))}</div>
      </fieldset>`);
      partes.push(html`<div data-esp-parte="um-por-oficio" aria-live="polite">${blocoUmPorOficio()}</div>`);
      partes.push(html`<div data-esp-parte="servicos">${blocoDosServicos()}</div>`);
      partes.push(html`<div data-esp-parte="cidades-atendidas">${blocoDasCidadesAtendidas()}</div>`);
    }
    if (tipo === 'trabalho') partes.push(blocoDosServicos());
    if (tipo === 'obra') {
      const momento = r.campos.extra.momento;
      const lista = listas && Array.isArray(listas.momentosDaObra) ? listas.momentosDaObra.map((m) => (m && typeof m === 'object' ? m.id : m)) : MOMENTOS;
      partes.push(html`<fieldset class="esp-escolha esp-chips-grupo" data-esp-momento>
        <legend>${t('obra.momento')}</legend>
        <div class="esp-chips">${lista.filter((m) => MOMENTOS.includes(m)).map((m) => chip('momento', m, t(`obra.momento.${m}`), momento === m))}</div>
      </fieldset>`);
    }
    if ((tipo === 'dica' || tipo === 'tendencia') && listas && Array.isArray(listas.assuntos)) {
      const assunto = r.campos.extra.assunto;
      partes.push(html`<fieldset class="esp-escolha esp-chips-grupo" data-esp-assunto>
        <legend>${t('publicar.assunto')}</legend>
        <div class="esp-chips">${listas.assuntos.filter((a) => a && typeof a.id === 'string').map((a) => chip('assunto', a.id, String(a.nome || a.id), assunto === a.id))}</div>
      </fieldset>`);
    }
    return html`${partes}`;
  }

  function blocoDoMeme() {
    if (tipo !== 'meme') return '';
    const molde = r.campos.extra.molde;
    const foto = r.fotos[0];
    const temImagem = (modoDoMeme === 'molde' && ehMolde(molde)) || (modoDoMeme === 'foto' && foto);
    return html`<div class="esp-meme-modos" role="group" aria-label="${t('tipo.meme')}">
        <button type="button" class="esp-chip esp-meme-modo" data-acao="meme-modo" data-modo="foto" aria-pressed="${modoDoMeme === 'foto' ? 'true' : 'false'}">${ui.icone('camera')}<span>${t('meme.foto')}</span></button>
        <button type="button" class="esp-chip esp-meme-modo" data-acao="meme-modo" data-modo="molde" aria-pressed="${modoDoMeme === 'molde' ? 'true' : 'false'}">${iconeDoEspaco('betoneiraRindo')}<span>${t('meme.molde')}</span></button>
      </div>
      ${modoDoMeme === 'molde' ? html`<ul class="esp-moldes" role="list" data-esp-moldes>
        ${MOLDES.map((m) => html`<li><button type="button" class="esp-molde-botao" data-acao="meme-molde" data-molde="${m.id}" aria-pressed="${molde === m.id ? 'true' : 'false'}">
          ${desenhoDoMolde(m.id)}<span>${t(m.nome)}</span>
        </button></li>`)}
      </ul>` : ''}
      ${temImagem ? html`<div class="esp-meme-previa" data-esp-meme-previa>${previaDoMeme()}</div>` : ''}`;
  }

  function previaDoMeme() {
    const foto = r.fotos[0];
    return memeEmHtml({
      molde: modoDoMeme === 'molde' ? r.campos.extra.molde : null,
      foto: modoDoMeme === 'foto' && foto ? foto.url : null,
      alt: t('meme.foto'),
      cima: r.campos.extra.textoDeCima || '',
      baixo: r.campos.extra.textoDeBaixo || '',
    });
  }

  function blocoDaCidade() {
    const c = r.campos.cidade;
    return html`<div class="esp-montar-cidade">
      <p class="esp-montar-cidade-nome"><span class="mudo">${t('publicar.cidade')}</span> <strong data-esp-cidade-publicacao>${c ? nomeDaCidade(c) : t('comum.semCidade')}</strong></p>
      ${c || !def.podeSemCidade ? ui.botao({ rotulo: t('comum.mudar'), acao: 'cidade-mudar', tipo: 'texto' }) : ''}
      ${def.podeSemCidade ? html`<label class="campo campo-marca esp-sem-cidade"><input type="checkbox" name="sem-cidade" data-mudou="sem-cidade"${c ? '' : ui.cru(' checked')}><span>${t('publicar.semCidade')}</span></label>` : ''}
    </div>`;
  }

  function blocoDosMarcados() {
    if (!def.marcaAmigos) return '';
    return html`<div class="esp-montar-marcar">
      ${ui.botao({ rotulo: t('publicar.marcar'), acao: 'marcar-abrir', icone: 'pessoa', tipo: 'secundario' })}
      <p class="mudo">${t('publicar.marcarLinha')}</p>
      ${r.marcados.length ? html`<ul class="esp-marcados" role="list" data-esp-marcados="${r.marcados.length}">${r.marcados.map((idDoAmigo) => html`<li class="esp-marcado">
        <span>${nomes.get(idDoAmigo) || ''}</span>
        ${ui.botaoIcone({ rotulo: `${t('comum.apagar')}: ${nomes.get(idDoAmigo) || ''}`, icone: 'fechar', acao: 'marcado-tirar', dados: { id: idDoAmigo } })}
      </li>`)}</ul>` : ''}
    </div>`;
  }

  function blocoDoQuemVe() {
    const v = r.campos.visibilidade;
    return html`<fieldset class="esp-escolha esp-pergunta" data-esp-quem-ve>
      <legend>${t('publicar.quemVe')}</legend>
      ${opcao('quem-ve', 'todos', t('publicar.quemVeTodos'), v !== 'amigos')}
      ${opcao('quem-ve', 'amigos', t('publicar.quemVeAmigos'), v === 'amigos')}
    </fieldset>`;
  }

  function blocoDoTexto() {
    if (tipo === 'meme') {
      return html`<div class="esp-montar-textos">
        ${ui.campo({ rotulo: t('meme.cima'), nome: 'textoDeCima', valor: r.campos.extra.textoDeCima || '', maximo: TAMANHOS.meme })}
        ${ui.campo({ rotulo: t('meme.baixo'), nome: 'textoDeBaixo', valor: r.campos.extra.textoDeBaixo || '', maximo: TAMANHOS.meme })}
      </div>`;
    }
    return campoComVoz({
      tipo: 'textarea',
      nome: 'texto',
      rotulo: t(ROTULO_DO_TEXTO[tipo]),
      valor: r.campos.texto,
      maximo: def.texto.maximo,
      linhas: 5,
      dica: DICA_DO_TEXTO[tipo] ? t(DICA_DO_TEXTO[tipo]) : '',
    });
  }

  const PARTES = {
    fotos: blocoDasFotos,
    perguntas: blocoDasPerguntas,
    escolhas: blocoDasEscolhas,
    servicos: blocoDosServicos,
    'cidades-atendidas': blocoDasCidadesAtendidas,
    'um-por-oficio': blocoUmPorOficio,
    meme: blocoDoMeme,
    cidade: blocoDaCidade,
    marcados: blocoDosMarcados,
  };

  /** Desenha de novo algumas partes, com o foco voltando ao mesmo botão (se ele continua lá). */
  function desenharDeNovo(...quais) {
    const ativo = document.activeElement;
    const chaveDoFoco = ativo && ctx.raiz.contains(ativo) && ativo.dataset && ativo.dataset.acao
      ? `[data-acao="${CSS.escape(ativo.dataset.acao)}"]${['grupo', 'valor', 'indice', 'modo', 'molde', 'id'].map((k) => (ativo.dataset[k] !== undefined ? `[data-${k}="${CSS.escape(ativo.dataset[k])}"]` : '')).join('')}`
      : null;
    for (const nome of quais) {
      const el = ctx.raiz.querySelector(`[data-esp-parte="${nome}"]`);
      if (el && PARTES[nome]) el.innerHTML = PARTES[nome]().toString();
    }
    if (chaveDoFoco && !ctx.raiz.contains(ativo)) {
      const novo = ctx.raiz.querySelector(chaveDoFoco);
      if (novo) ui.focar(novo);
    }
    atualizarRevisar();
  }

  g.mostrar(html`<div class="esp-tela esp-montar" data-esp-montar="${tipo}">
    <header class="esp-montar-topo">
      <span class="esp-tipo-icone azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco(ICONE_DO_TIPO[tipo])}</span>
      <div><h2 class="esp-passo-titulo">${t(`tipo.${tipo}`)}</h2><p class="mudo">${t(`tipo.${tipo}.linha`)}</p></div>
    </header>
    ${perfil.situacao === 'em-analise' ? html`<p class="esp-linha-nota">${ui.icone('info')}<span>${t('publicar.umaEmAnalise')}</span></p>` : ''}
    ${tipo === 'meme' ? html`<section class="esp-montar-parte" data-esp-parte="meme">${blocoDoMeme()}</section>` : ''}
    <section class="esp-montar-parte" data-esp-parte="fotos">${blocoDasFotos()}</section>
    <section class="esp-montar-parte" data-esp-parte="perguntas">${blocoDasPerguntas()}</section>
    <section class="esp-montar-parte">${blocoDoTexto()}</section>
    <section class="esp-montar-parte" data-esp-parte="escolhas">${blocoDasEscolhas()}</section>
    <section class="esp-montar-parte" data-esp-parte="cidade">${blocoDaCidade()}</section>
    ${def.marcaAmigos ? html`<section class="esp-montar-parte" data-esp-parte="marcados">${blocoDosMarcados()}</section>` : ''}
    <section class="esp-montar-parte">${blocoDoQuemVe()}</section>
    <p class="mudo esp-montar-guardado">${ui.icone('cadeado')}<span>${t('publicar.rascunhoGuardado')}</span></p>
    <div class="esp-passo-acoes esp-montar-acoes" data-esp-parte="revisar">
      <p class="esp-falta" data-esp-falta role="status" aria-live="polite" hidden></p>
      ${ui.botao({ rotulo: t('publicar.revisar'), acao: 'revisar', largo: true, desligado: true, dados: PRINCIPAL })}
    </div>
  </div>`);
  atualizarRevisar();

  // "Meu serviço": os ofícios que já têm um publicado (a lista "Publicadas" do meu perfil). Sem a lista, a linha só não
  // aparece; quem decide a troca é o servidor, depois da aprovação.
  if (tipo === 'servico') {
    oficiosDosMeusServicos().then((achados) => {
      oficiosComServico = achados;
      if (achados.size && ctx.raiz.isConnected) desenharDeNovo('um-por-oficio');
    });
  }

  // ── o texto (digitado ou falado: o microfone escreve no campo e avisa com "input") ──
  ctx.raiz.addEventListener('input', (evento) => {
    const el = evento.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    if (el.name === 'texto') r.campos.texto = el.value;
    else if (el.name === 'textoDeCima' || el.name === 'textoDeBaixo') {
      r.campos.extra[el.name] = el.value;
      const previa = ctx.raiz.querySelector('[data-esp-meme-previa]');
      if (previa) previa.innerHTML = previaDoMeme().toString();
    } else return;
    atualizarRevisar();
    gravarDepois();
  });

  // ── fotos ──
  async function pegarFotos(camera) {
    const cabem = def.fotos.maximo - r.fotos.length;
    if (cabem <= 0) {
      ui.aviso(t('publicar.maxFotos'), { tipo: 'info' });
      return;
    }
    const escolha = await ui.escolherArquivo({ aceita: 'image/*', camera, varios: !camera && cabem > 1 });
    const arquivos = [].concat(escolha || []).filter(Boolean);
    if (!arquivos.length) return;
    if (arquivos.length > cabem) ui.aviso(t('publicar.maxFotos'), { tipo: 'info' });
    trazendoFotos = true;
    const aviso = ctx.raiz.querySelector('[data-esp-trazendo]');
    if (aviso) aviso.hidden = false;
    atualizarRevisar();
    let ruins = 0;
    for (const arquivo of arquivos.slice(0, cabem)) {
      try {
        // A foto entra redesenhada no canvas: sai sem os dados escondidos (local, modelo do celular).
        const pronta = await redesenhar(arquivo);
        r.fotos.push({ grande: pronta.grande, mini: pronta.mini, largura: pronta.largura, altura: pronta.altura, papel: null, conferida: false, alt: '', url: URL.createObjectURL(pronta.mini) });
      } catch {
        ruins += 1;
      }
    }
    trazendoFotos = false;
    if (ruins) ui.aviso(t('publicar.fotoRuim'), { tipo: 'erro' });
    if (tipo === 'meme' && r.fotos.length) delete r.campos.extra.molde;
    papeisCertos();
    desenharDeNovo('fotos', 'perguntas', ...(tipo === 'meme' ? ['meme'] : []));
    await gravar();
  }

  // ── a folha da cidade (da publicação ou das que atendo) ──
  function escolherCidadeNaFolha(inicial) {
    let escolhida = null;
    return new Promise((resolver) => {
      const f = ui.folha({
        titulo: t('publicar.cidade'),
        conteudo: html`<div class="pilha" data-esp-folha-cidade>
          ${escolhaDeCidade({ uf: inicial && inicial.uf })}
          ${ui.botao({ rotulo: t('comum.pronto'), acao: 'cidade-pronta', largo: true })}
        </div>`,
        acoes: { 'cidade-pronta': () => f.fechar(escolhida) },
        aoFechar: (valor) => resolver(valor || null),
      });
      ligarEscolhaDeCidade(f.raiz, { inicial, aoMudar: (c) => { escolhida = c; } });
    });
  }

  // ── a folha de marcar amigos ──
  async function abrirMarcar() {
    let amigos = [];
    let falha = null;
    try {
      const resposta = await porta.amizades('amigos');
      amigos = (resposta && Array.isArray(resposta.itens) ? resposta.itens : []).map((a) => a && a.perfil).filter((p) => p && typeof p.id === 'string');
    } catch (erro) {
      falha = erro;
    }
    for (const a of amigos) nomes.set(a.id, String(a.apelido || ''));
    const marcados = new Set(r.marcados);
    const f = ui.folha({
      titulo: t('publicar.marcar'),
      conteudo: html`<div class="pilha" data-esp-folha-marcar>
        <p class="mudo">${t('publicar.marcarLinha')}</p>
        ${falha ? html`<p>${fraseDoErro(falha)}</p>` : ''}
        ${!falha && !amigos.length ? html`<p>${t('amigos.vazio')}</p>` : ''}
        ${amigos.length ? html`<ul class="esp-marcar-lista" role="list">${amigos.map((a) => html`<li>
          <label class="campo campo-marca"><input type="checkbox" name="marcar" value="${a.id}" data-mudou="marcar-um"${marcados.has(a.id) ? ui.cru(' checked') : ''}><span>${a.apelido}</span></label>
        </li>`)}</ul>` : ''}
        ${ui.botao({ rotulo: t('comum.pronto'), acao: 'marcar-pronto', largo: true })}
      </div>`,
      acoes: {
        'marcar-um': (el) => {
          if (el.checked && marcados.size >= TAMANHOS.marcados) {
            el.checked = false;
            return;
          }
          if (el.checked) marcados.add(el.value);
          else marcados.delete(el.value);
        },
        'marcar-pronto': () => f.fechar(true),
      },
    });
    const ok = await f.fechada;
    if (!ok) return;
    r.marcados = [...marcados].filter((x) => amigos.some((a) => a.id === x) || nomes.has(x));
    desenharDeNovo('marcados');
    await gravar();
  }

  // Os apelidos dos já marcados (rascunho que voltou).
  if (r.marcados.length) {
    porta.amizades('amigos').then((resposta) => {
      for (const it of (resposta && Array.isArray(resposta.itens) ? resposta.itens : [])) {
        if (it && it.perfil && typeof it.perfil.id === 'string') nomes.set(it.perfil.id, String(it.perfil.apelido || ''));
      }
      if (ctx.raiz.isConnected) desenharDeNovo('marcados');
    }).catch(() => {});
  }

  ctx.acoes({
    'foto-camera': () => pegarFotos(true),
    'foto-galeria': () => pegarFotos(false),
    'foto-tirar': async (el) => {
      const i = Number(el.dataset.indice);
      const [saiu] = r.fotos.splice(i, 1);
      soltar(saiu);
      papeisCertos();
      desenharDeNovo('fotos', 'perguntas', ...(tipo === 'meme' ? ['meme'] : []));
      const proximo = ctx.raiz.querySelector('[data-acao="foto-tirar"], [data-acao="foto-galeria"]');
      if (proximo) ui.focar(proximo);
      await gravar();
    },
    'foto-papel': async (el) => {
      const f = r.fotos[Number(el.dataset.indice)];
      if (!f) return;
      const ordem = ['antes', 'durante', 'depois'];
      f.papel = ordem[(ordem.indexOf(f.papel) + 1) % ordem.length];
      r.campos.papeisAMao = true;
      desenharDeNovo('fotos');
      await gravar();
    },
    'mudou-lugar': (el) => {
      r.campos.extra.lugar = el.value;
      atualizarRevisar();
      gravar();
    },
    'mudou-pessoas': (el) => {
      r.campos.extra.pessoasNaFoto = el.value;
      atualizarRevisar();
      gravar();
    },
    'mudou-quem-ve': (el) => {
      r.campos.visibilidade = el.value === 'amigos' ? 'amigos' : 'todos';
      gravar();
    },
    chip: async (el) => {
      const grupo = el.dataset.grupo;
      const valor = el.dataset.valor;
      const extra = r.campos.extra;
      if (grupo === 'oficios' || (grupo === 'servicos' && tipo === 'servico')) {
        const lista = Array.isArray(extra[grupo]) ? [...extra[grupo]] : [];
        const i = lista.indexOf(valor);
        const maximo = grupo === 'oficios' ? TAMANHOS.oficios : TAMANHOS.servicos;
        if (i >= 0) lista.splice(i, 1);
        else if (lista.length < maximo) lista.push(valor);
        extra[grupo] = lista;
        if (grupo === 'oficios') {
          const validos = new Set(servicosDosOficios(listas, lista).map((s) => s.id));
          extra.servicos = (Array.isArray(extra.servicos) ? extra.servicos : []).filter((s) => validos.has(s));
          for (const b of ctx.raiz.querySelectorAll('[data-acao="chip"][data-grupo="oficios"]')) b.setAttribute('aria-pressed', lista.includes(b.dataset.valor) ? 'true' : 'false');
          desenharDeNovo('servicos', 'um-por-oficio');
        } else {
          for (const b of ctx.raiz.querySelectorAll(`[data-acao="chip"][data-grupo="${grupo}"]`)) b.setAttribute('aria-pressed', lista.includes(b.dataset.valor) ? 'true' : 'false');
          atualizarRevisar();
        }
      } else {
        // Um só: tocar de novo tira a escolha.
        const chave = grupo === 'servicos' ? 'servicos' : grupo;
        const atual = grupo === 'servicos' ? (Array.isArray(extra.servicos) ? extra.servicos[0] : null) : extra[chave];
        const novo = atual === valor ? null : valor;
        if (grupo === 'servicos') extra.servicos = novo ? [novo] : [];
        else extra[chave] = novo;
        for (const b of ctx.raiz.querySelectorAll(`[data-acao="chip"][data-grupo="${grupo}"]`)) b.setAttribute('aria-pressed', b.dataset.valor === novo ? 'true' : 'false');
        atualizarRevisar();
      }
      await gravar();
    },
    'cidade-mudar': async () => {
      const c = await escolherCidadeNaFolha(r.campos.cidade || ultimaCidade);
      if (!c) return;
      r.campos.cidade = { nome: c.nome, uf: c.uf, ...(c.codigo ? { codigo: c.codigo } : {}) };
      ultimaCidade = r.campos.cidade;
      desenharDeNovo('cidade');
      await gravar();
    },
    'sem-cidade': async (el) => {
      if (el.checked) {
        if (r.campos.cidade) ultimaCidade = r.campos.cidade;
        r.campos.cidade = null;
      } else r.campos.cidade = ultimaCidade || cidadeDoPerfil(perfil);
      desenharDeNovo('cidade');
      await gravar();
    },
    'cidade-atendida-mais': async () => {
      const c = await escolherCidadeNaFolha(cidadeDoPerfil(perfil));
      if (!c) return;
      const lista = Array.isArray(r.campos.extra.cidadesAtendidas) ? r.campos.extra.cidadesAtendidas : [];
      const igual = (x) => x.uf === c.uf && x.nome === c.nome;
      if (!lista.some(igual) && lista.length < TAMANHOS.cidadesAtendidas) lista.push({ nome: c.nome, uf: c.uf, ...(c.codigo ? { codigo: c.codigo } : {}) });
      r.campos.extra.cidadesAtendidas = lista;
      desenharDeNovo('cidades-atendidas');
      await gravar();
    },
    'cidade-atendida-tirar': async (el) => {
      const lista = Array.isArray(r.campos.extra.cidadesAtendidas) ? r.campos.extra.cidadesAtendidas : [];
      lista.splice(Number(el.dataset.indice), 1);
      r.campos.extra.cidadesAtendidas = lista;
      desenharDeNovo('cidades-atendidas');
      await gravar();
    },
    'marcar-abrir': () => abrirMarcar(),
    'marcado-tirar': async (el) => {
      r.marcados = r.marcados.filter((x) => x !== el.dataset.id);
      desenharDeNovo('marcados');
      await gravar();
    },
    'meme-modo': async (el) => {
      modoDoMeme = el.dataset.modo === 'molde' ? 'molde' : 'foto';
      desenharDeNovo('meme', 'fotos', 'perguntas');
    },
    'meme-molde': async (el) => {
      if (!ehMolde(el.dataset.molde)) return;
      r.campos.extra.molde = el.dataset.molde;
      for (const f of r.fotos) soltar(f);
      r.fotos = [];
      delete r.campos.extra.pessoasNaFoto;
      desenharDeNovo('meme', 'fotos', 'perguntas');
      await gravar();
    },
    revisar: async () => {
      if (!conferir().ok || trazendoFotos) return;
      await gravar();
      if (!r.id) return;
      location.hash = `#comunidade-revisar-${r.id}`;
    },
  });
}

// ───────────────────────── `comunidade-editar-<id>` ─────────────────────────

/** `comunidade-editar-<id>`: mudar uma publicação minha (o texto, a cidade e quem vê). A mudança volta à análise. */
export async function telaEditarPublicacao(ctx, idDaRota) {
  const id = idDaRota || (ctx.grupos && ctx.grupos[0]);
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const perfil = await lerMeuPerfil(g.estado);
  let p;
  try {
    // `GET /publicacoes/:id` devolve a `Publicacao` direto (contrato 5.4). Se vier embrulhada em `{ publicacao }`
    // (como a resposta do PATCH), também serve.
    const r = await porta.publicacao(id);
    p = r && typeof r === 'object' && !r.id && r.publicacao && typeof r.publicacao === 'object' ? r.publicacao : r;
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  const autor = p && (typeof p.autor === 'string' ? p.autor : p.autor && p.autor.id);
  if (!p || !TIPOS[p.tipo] || !perfil || autor !== perfil.id) {
    g.mostrar(html`<div class="esp-estado" data-esp-estado="nao-encontrado">
      <h2 class="esp-estado-titulo">${t('erro.nao-encontrado')}</h2>
      ${ui.botao({ rotulo: t('estado.irAoInicio'), href: '#comunidade', tipo: 'secundario', largo: true })}
    </div>`);
    return;
  }
  const def = TIPOS[p.tipo];
  const texto = p.versaoNova && typeof p.versaoNova.texto === 'string' ? p.versaoNova.texto : (typeof p.texto === 'string' ? p.texto : '');
  const extra = { ...(p.extra && typeof p.extra === 'object' ? p.extra : {}) };
  let cidade = p.cidade && ehCidade(p.cidade) ? { nome: p.cidade.nome, uf: p.cidade.uf, ...(p.cidade.codigo ? { codigo: p.cidade.codigo } : {}) } : null;
  let visibilidade = p.visibilidade === 'amigos' ? 'amigos' : 'todos';
  let marcas = [];

  const textoAtual = () => {
    const el = ctx.raiz.querySelector('[name="texto"]');
    return el ? el.value : texto;
  };
  const meme = () => ({
    textoDeCima: (ctx.raiz.querySelector('[name="textoDeCima"]') || {}).value || '',
    textoDeBaixo: (ctx.raiz.querySelector('[name="textoDeBaixo"]') || {}).value || '',
  });

  function desenhar() {
    g.mostrar(html`<form class="esp-tela esp-editar" data-acao="salvar-publicacao" data-esp-editar="${p.id}" novalidate>
      <header class="esp-montar-topo">
        <span class="esp-tipo-icone azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco(ICONE_DO_TIPO[p.tipo])}</span>
        <div><h2 class="esp-passo-titulo">${t(`tipo.${p.tipo}`)}</h2><p class="mudo">${t('editar.analise')}</p></div>
      </header>
      ${p.tipo === 'meme' ? html`${ui.campo({ rotulo: t('meme.cima'), nome: 'textoDeCima', valor: extra.textoDeCima || '', maximo: TAMANHOS.meme })}
        ${ui.campo({ rotulo: t('meme.baixo'), nome: 'textoDeBaixo', valor: extra.textoDeBaixo || '', maximo: TAMANHOS.meme })}`
        : campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: t(ROTULO_DO_TEXTO[p.tipo]), valor: textoAtual(), maximo: def.texto.maximo, linhas: 6, dica: DICA_DO_TEXTO[p.tipo] ? t(DICA_DO_TEXTO[p.tipo]) : '' })}
      <div data-esp-marcas aria-live="polite">${marcas.length ? html`<ul class="esp-motivos" role="list">${[...new Set(marcas.map((m) => m.motivo))].map((m) => html`<li>${t(`texto.motivo.${m === 'palavra' ? 'ofensa' : m}`)}</li>`)}</ul>` : ''}</div>
      <div class="esp-montar-cidade">
        <p class="esp-montar-cidade-nome"><span class="mudo">${t('publicar.cidade')}</span> <strong data-esp-cidade-publicacao>${cidade ? nomeDaCidade(cidade) : t('comum.semCidade')}</strong></p>
        ${ui.botao({ rotulo: t('comum.mudar'), acao: 'editar-cidade', tipo: 'texto' })}
        ${def.podeSemCidade && cidade ? ui.botao({ rotulo: t('publicar.semCidade'), acao: 'editar-sem-cidade', tipo: 'texto' }) : ''}
      </div>
      <fieldset class="esp-escolha esp-pergunta">
        <legend>${t('publicar.quemVe')}</legend>
        <label class="esp-opcao"><input type="radio" name="quem-ve" value="todos" data-mudou="editar-quem-ve"${visibilidade === 'todos' ? ui.cru(' checked') : ''}><span class="esp-opcao-textos"><span>${t('publicar.quemVeTodos')}</span></span></label>
        <label class="esp-opcao"><input type="radio" name="quem-ve" value="amigos" data-mudou="editar-quem-ve"${visibilidade === 'amigos' ? ui.cru(' checked') : ''}><span class="esp-opcao-textos"><span>${t('publicar.quemVeAmigos')}</span></span></label>
      </fieldset>
      <div class="esp-passo-acoes">
        ${ui.botao({ rotulo: t('comum.salvarMudanca'), envia: true, largo: true, dados: PRINCIPAL })}
      </div>
    </form>`);
  }
  desenhar();

  ctx.acoes({
    'editar-quem-ve': (el) => { visibilidade = el.value === 'amigos' ? 'amigos' : 'todos'; },
    'editar-cidade': async () => {
      let escolhida = null;
      const guardado = { texto: textoAtual(), ...meme() };
      const f = ui.folha({
        titulo: t('publicar.cidade'),
        conteudo: html`<div class="pilha">${escolhaDeCidade({ uf: cidade && cidade.uf })}${ui.botao({ rotulo: t('comum.pronto'), acao: 'cidade-pronta', largo: true })}</div>`,
        acoes: { 'cidade-pronta': () => f.fechar(escolhida) },
      });
      ligarEscolhaDeCidade(f.raiz, { inicial: cidade, aoMudar: (c) => { escolhida = c; } });
      const c = await f.fechada;
      if (!c) return;
      cidade = { nome: c.nome, uf: c.uf, ...(c.codigo ? { codigo: c.codigo } : {}) };
      Object.assign(extra, { textoDeCima: guardado.textoDeCima, textoDeBaixo: guardado.textoDeBaixo });
      desenhar();
      const campo = ctx.raiz.querySelector('[name="texto"]');
      if (campo) campo.value = guardado.texto;
    },
    'editar-sem-cidade': () => {
      const guardado = { texto: textoAtual(), ...meme() };
      cidade = null;
      Object.assign(extra, { textoDeCima: guardado.textoDeCima, textoDeBaixo: guardado.textoDeBaixo });
      desenhar();
      const campo = ctx.raiz.querySelector('[name="texto"]');
      if (campo) campo.value = guardado.texto;
    },
    'salvar-publicacao': async () => {
      const novo = p.tipo === 'meme' ? '' : textoAtual();
      const novoExtra = p.tipo === 'meme' ? { ...extraDoTipo(p.tipo, extra), ...meme() } : extraDoTipo(p.tipo, extra);
      // O filtro de forma do aparelho, antes de mandar (o servidor confere de novo).
      marcas = p.tipo === 'meme'
        ? [...avisosDoFiltro(novoExtra.textoDeCima, { onde: 'meme' }), ...avisosDoFiltro(novoExtra.textoDeBaixo, { onde: 'meme' })]
        : avisosDoFiltro(novo, { onde: 'publicacao' });
      const forma = validarPublicacao({
        tipo: p.tipo, texto: novo, extra: novoExtra, fotos: (p.fotos || []).map((f) => ({ papel: f.papel ?? null })), cidade, marcados: [], visibilidade,
      }, perfil);
      // Fotos, marcados e quem publica não mudam aqui: só o que esta tela muda conta.
      const faltas = forma.ok ? [] : frasesDasFaltas(forma.erros.filter((x) => !['marcados', 'perfil'].includes(x.campo) && !x.campo.startsWith('fotos') && x.campo !== 'extra.lugar' && x.campo !== 'extra.pessoasNaFoto'));
      const caixa = ctx.raiz.querySelector('[data-esp-marcas]');
      if (marcas.length || faltas.length) {
        if (caixa) caixa.innerHTML = html`<ul class="esp-motivos" role="list">${[...new Set(marcas.map((m) => t(`texto.motivo.${m.motivo}`))), ...faltas].map((m) => html`<li>${m}</li>`)}</ul>`.toString();
        return;
      }
      try {
        await porta.mudarPublicacao(p.id, { ...(p.tipo === 'meme' ? {} : { texto: novo }), extra: novoExtra, cidade, visibilidade });
        ui.aviso(t('config.mudou'), { tipo: 'ok' });
        location.hash = `#comunidade-publicacao-${id}`;
      } catch (erro) {
        const campos = erro && erro.dados && Array.isArray(erro.dados.campos) ? erro.dados.campos : [];
        if (campos.length && caixa) {
          caixa.innerHTML = html`<ul class="esp-motivos" role="list">${[...new Set(campos.map((c) => t(`texto.motivo.${c.motivo === 'palavra' ? 'ofensa' : c.motivo}`) || fraseDoErro(erro)))].map((m) => html`<li>${m}</li>`)}</ul>`.toString();
          return;
        }
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
  });
}
