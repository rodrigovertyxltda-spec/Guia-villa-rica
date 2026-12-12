// O perfil do profissional, pelo lado do cliente (Marco 6): profissões, formação, "registro informado, não
// conferido", onde atende, como cobra, preço da consulta, portfólio, trabalhos (Fase 1 da Rede), avaliações e a
// referência de preço da região (só quando a regra devolve). Ações: pedir orçamento, consulta online agora (só se ele
// está online), marcar consulta e chamar para a obra (o convite pelo caminho de pessoas, com o papel da profissão; o
// cadastro de exemplo não tem telefone: o convite fica simulado, sem WhatsApp).
// Também o trabalho aberto grande, com "Pedir orçamento" (o trabalho citado) e "Fazer uma igual" (a calculadora da
// primeira tela preenchida com o tipo, o padrão e as medidas; nada é gravado e nenhum Tijolo do app sai).
// O HTML nunca tem telefone, e-mail, CPF, CNPJ, endereço nem chave Pix: a tela lê só o perfil público.

import * as bases from '../../bases.js';
import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as rede from '../../servicos/rede.js';
import * as tempo from '../../tempo.js';
import { NOME } from '../../marca.js';
import { novoConvite } from '../../servicos/auth.js';
import {
  textoDaCobranca, textoDoRegistro, nomeDoEstado, NIVEIS_DE_FORMACAO, tirarContatoDoTexto, nomeDaEmpresaDe, textoDaEquipe,
} from '../../nucleo/profissionais.js';
import { nomeDoPadrao, PADROES_DA_CALCULADORA } from '../../nucleo/calculadora.js';
import { nomeDoPapel } from '../../nucleo/papeis.js';
import { html, botao, nota, selo, vazio, aviso, folha, secao, confirmar, acaoPrincipal, dataCurta } from '../../ui.js';
import { obraAtual, escolherObra } from '../inicio/obra-atual.js';
import { EVENTO_DE_PREENCHER } from '../inicio/calculadora.js';
import { PAPEIS_COM_DISCIPLINA, disciplinaSugerida, papeisParaConvidar, participa, soAPropriaEquipe } from '../pessoas/regras.js';
import { registroDoHistorico, rotaDaPessoa, rotaDoConvite } from '../pessoas/comum.js';
import { pedirConsulta, pedidoDepoisDaCompra } from './consultas.js';
import {
  COLECOES, ROTA_DA_BUSCA, garantirEstilo, lerBase, lerCadastro, cadastrosDoAparelho, publico, nomesDasProfissoes,
  papelDoCadastro, textoDaConsulta, tijolosDoPerfil, textoDaNota, seloDoCadastro, etiquetaOnline, selosDoJeito,
  rotaDoPerfil, rotaDoOrcamento, rotaDoMarcar, rotaDoTrabalho, reaisCurtos, linhaDeSimulacao,
} from './comum.js';

const PADROES = PADROES_DA_CALCULADORA.map((p) => p.valor);

// ───────────────────────── trabalhos (Fase 1 da Rede; gravados pela área do profissional) ─────────────────────────

/** Os únicos selos que um trabalho mostra: tirados dos dados do app (a área do profissional decide quando valem). */
export const SELOS_DO_TRABALHO = Object.freeze({
  orcado: `Orçado com o ${NOME}`,
  planta: 'Planta feita pelo app',
  contratado: `Contratado pelo ${NOME}`,
});

function texto(valor, maximo = 400) {
  return typeof valor === 'string' ? valor.trim().slice(0, maximo) : '';
}

const IDS_DOS_SELOS = Object.freeze(Object.keys(SELOS_DO_TRABALHO));

/**
 * Os selos que o trabalho traz, na ordem fixa. Só valem os ids conhecidos ('orcado', 'planta', 'contratado'),
 * gravados pela área do profissional em `selos` (ids) e `selosTexto` ({id, texto, exemplo}), em texto exato ou em
 * {id}. Texto livre nunca vira selo ("Contratado pelo app", "Não orçado": nada). O selo que veio de pedido ou consulta
 * de EXEMPLO (exemplo: true no selo, ou origem.exemplo para o "Contratado") leva a marca de exemplo, como no lado do
 * profissional (js/telas/profissional/trabalhos.js, selosDaEscolha).
 * @returns {{id: 'orcado'|'planta'|'contratado', exemplo: boolean}[]}
 */
export function selosDoTrabalho(t) {
  if (!t || typeof t !== 'object') return [];
  const achados = new Map(); // id → exemplo
  const brutos = [
    ...(Array.isArray(t.selos) ? t.selos : []),
    ...(Array.isArray(t.selosTexto) ? t.selosTexto : []),
    t.selo,
  ];
  for (const s of brutos) {
    const id = s && typeof s === 'object' ? s.id : s;
    if (typeof id !== 'string' || !IDS_DOS_SELOS.includes(id)) continue;
    const deExemplo = Boolean(s && typeof s === 'object' && s.exemplo === true);
    achados.set(id, achados.get(id) === true || deExemplo);
  }
  const origemDeExemplo = Boolean(t.origem && typeof t.origem === 'object' && t.origem.exemplo === true);
  if (achados.has('contratado') && origemDeExemplo) achados.set('contratado', true);
  return IDS_DOS_SELOS.filter((id) => achados.has(id)).map((id) => ({ id, exemplo: achados.get(id) === true }));
}

function fotosDe(lista) {
  return (Array.isArray(lista) ? lista : []).map((f) => {
    if (typeof f === 'string') return { arquivo: f, legenda: '' };
    if (f && typeof f === 'object') return { arquivo: f.arquivo || f.foto || f.id || '', legenda: texto(tirarContatoDoTexto(f.legenda ?? ''), 200) };
    return null;
  }).filter((f) => f && dados.idValido(f.arquivo));
}

/** Só os números das medidas (nada de texto, nada de preço, valor, custo ou total). */
function medidasDe(objeto) {
  const saida = {};
  if (!objeto || typeof objeto !== 'object') return saida;
  for (const [campo, valor] of Object.entries(objeto).slice(0, 40)) {
    if (/^[a-zA-Z]{1,40}$/.test(campo) && !/preco|valor|custo|total/i.test(campo)
      && typeof valor === 'number' && Number.isFinite(valor) && valor > 0) saida[campo] = valor;
  }
  return saida;
}

/** O id da obra ligada ao trabalho: `obraLigada` (o que a área do profissional grava) ou `obra` (id ou {id}). */
function obraDoTrabalho(t) {
  return [t.obraLigada, t.obra]
    .map((o) => (o && typeof o === 'object' ? o.id : o))
    .find((o) => dados.idValido(o)) || null;
}

/** O que o papel quer dizer, numa frase, para quem chama o profissional para a obra ("executor" não é palavra do dia a dia). */
export function explicacaoDoPapel(papel) {
  if (papel === 'executor') return 'Executor é quem faz o serviço na obra: marca a própria presença e vê só o próprio pagamento. ';
  return '';
}

/**
 * Um trabalho no formato que esta tela usa. O formato é o que js/telas/profissional/trabalhos.js grava ({titulo,
 * texto, fotos: [id], tipo, estilo, padrao, obraLigada, origem, selos: [id], selosTexto}); `medidas`/`parametros` e
 * `obra` também são lidos, para quando o trabalho trouxer as medidas junto (pedido à integração).
 */
export function trabalhoParaTela(t) {
  // O cliente vê o trabalho sem contato: telefone, e-mail, CPF e CNPJ viram "[contato tirado]" (conferência do Marco 6).
  const limpo = (valor, maximo) => texto(typeof valor === 'string' ? tirarContatoDoTexto(valor) : valor, maximo);
  return {
    id: t.id,
    titulo: limpo(t.titulo, 120) || limpo(t.oQueFoiFeito, 120) || limpo(t.descricao, 120) || limpo(t.texto, 120) || 'Trabalho',
    descricao: limpo(t.oQueFoiFeito) || limpo(t.descricao) || limpo(t.texto),
    fotos: fotosDe(t.fotos),
    tipo: texto(t.tipo, 40),
    estilo: texto(t.estilo, 60),
    padrao: PADROES.includes(t.padrao) ? t.padrao : '',
    medidas: medidasDe(t.medidas || t.parametros),
    obra: obraDoTrabalho(t),
    selos: selosDoTrabalho(t),
  };
}

/**
 * Os trabalhos publicados do profissional: coleção 'trabalhos' (campo profissional = id do cadastro) e, se houver,
 * cadastro.trabalhos. Rascunho não aparece.
 */
export async function trabalhosDe(cadastro) {
  let docs = [];
  try {
    docs = await dados.listar(COLECOES.trabalhos);
  } catch (erro) {
    console.error('Não deu para ler os trabalhos:', erro);
  }
  const daColecao = docs.filter((t) => t && (t.profissional === cadastro.id || t.cadastro === cadastro.id));
  const doCadastro = Array.isArray(cadastro.trabalhos) ? cadastro.trabalhos : [];
  const vistos = new Set();
  return [...daColecao, ...doCadastro]
    .filter((t) => t && !t.removido && dados.idValido(t.id) && t.situacao !== 'rascunho' && t.publicado !== false)
    .filter((t) => (vistos.has(t.id) ? false : vistos.add(t.id)))
    .map(trabalhoParaTela);
}

async function nomesDosTipos() {
  try {
    return new Map((await bases.modelos()).map((m) => [m.tipo, m.nome]));
  } catch {
    return new Map();
  }
}

function linhaDoTrabalho(t, tipos) {
  return [tipos.get(t.tipo) || t.tipo, t.estilo, t.padrao ? `padrão ${nomeDoPadrao(t.padrao).toLowerCase()}` : ''].filter(Boolean).join(' · ');
}

/** Cada selo do trabalho; o que veio de pedido ou consulta de exemplo leva o selo "exemplo" junto. */
function selosHtml(t) {
  return t.selos.map((s) => html`<span class="rede-selo-trabalho" data-selo-trabalho="${s.id}"${s.exemplo ? html` data-selo-de-exemplo` : ''}>${selo('confirmado', SELOS_DO_TRABALHO[s.id])}${s.exemplo ? html` ${selo('exemplo', 'exemplo')}` : ''}</span>`);
}

// ───────────────────────── fotos (miniaturas que abrem grandes) ─────────────────────────

function miniatura(foto, o = {}) {
  return html`<button class="rede-miniatura" type="button" data-acao="${o.acao || 'ver-foto'}" data-arquivo="${foto.arquivo}" data-legenda="${foto.legenda || ''}"${o.dados ? html` data-trabalho="${o.dados}"` : ''}>
    <img alt="${foto.legenda || o.alt || 'Foto do trabalho'}" data-arquivo-img="${foto.arquivo}">
  </button>`;
}

async function porImagens(raiz) {
  for (const img of raiz.querySelectorAll('img[data-arquivo-img]:not([src])')) {
    const endereco = await dados.enderecoDoArquivo(img.dataset.arquivoImg);
    if (endereco) img.src = endereco;
  }
}

async function abrirFoto(arquivo, legenda) {
  const endereco = await dados.enderecoDoArquivo(arquivo);
  if (!endereco) {
    aviso('Foto não encontrada neste aparelho.', { tipo: 'erro' });
    return;
  }
  const f = folha({
    titulo: legenda || 'Foto',
    conteudo: html`<div class="pilha-p"><img class="rede-foto-grande" alt="${legenda || 'Foto'}" data-foto-grande></div>`,
  });
  const img = f.raiz.querySelector('[data-foto-grande]');
  if (img) img.src = endereco;
}

// ───────────────────────── referência de preço da região ─────────────────────────

async function referencias(perfil, config, proprios) {
  let uf = '';
  try {
    const { atual } = await obraAtual();
    uf = atual && atual.obra && atual.obra.uf ? atual.obra.uf : '';
  } catch { /* sem obra: o estado do profissional */ }
  if (!uf) uf = perfil.uf || '';
  const formas = [...new Set((Array.isArray(perfil.cobrancas) ? perfil.cobrancas : []).map((c) => c && c.forma).filter(Boolean))];
  const linhas = [];
  for (const forma of formas) {
    const daRede = (config.formasDeCobrar || []).find((f) => f.id === forma);
    if (!daRede) continue;
    for (const profissao of Array.isArray(perfil.profissoes) ? perfil.profissoes : []) {
      const ref = await rede.referencia({ profissao, forma, uf }, proprios);
      if (!ref) continue;
      const faixa = daRede.valor === 'percentual'
        ? `de ${ref.minimo}% a ${ref.maximo}% da obra`
        : `de ${reaisCurtos(ref.minimo)} a ${reaisCurtos(ref.maximo)} ${daRede.nome}`;
      linhas.push(`Na sua região: ${faixa} (${ref.texto})`);
      break;
    }
  }
  return linhas;
}

// ───────────────────────── chamar para a obra ─────────────────────────

/**
 * O convite pelo caminho de pessoas e convites (o mesmo de "Ou escolha um profissional da rede", em
 * js/telas/pessoas/convidar.js): um membro "convidado" ligado ao cadastro (campo rede), com o papel da profissão.
 * O cadastro de exemplo não tem telefone: o convite não sai pelo WhatsApp, e a resposta é simulada na tela do convite.
 */
async function chamarParaAObra(ctx, cadastro, base) {
  const perfil = publico(cadastro);
  const papel = papelDoCadastro(perfil, base.profissoes);
  const { atual, todas } = await obraAtual();
  const abertas = todas.filter((t) => t.obra.situacao !== 'fechada');
  if (!abertas.length) {
    aviso('Crie uma obra primeiro: o convite é para uma obra.', { tipo: 'erro' });
    return;
  }
  let obraId = atual && atual.obra.situacao !== 'fechada' ? atual.obra.id : abertas[0].obra.id;
  if (abertas.length > 1) {
    const escolhida = await escolherObra({ titulo: 'Chamar para qual obra?', todas: abertas, atualId: obraId, novaObra: false });
    if (!escolhida || escolhida === 'nova-obra') return;
    obraId = escolhida;
  }
  const perm = await permissoes.contexto(obraId);
  const porta = perm.detalhe('convidar');
  if (!porta.ok || !papeisParaConvidar(perm.papel, true).includes(papel) || soAPropriaEquipe(perm.papel)) {
    aviso(porta.texto && !porta.ok ? porta.texto : 'O seu papel nesta obra não permite chamar este profissional.', { tipo: 'erro' });
    return;
  }
  const membros = await dados.listar('membros', { obra: obraId });
  const jaChamado = membros.find((m) => participa(m) && m.rede === cadastro.id);
  if (jaChamado) {
    aviso('Este profissional já foi chamado para esta obra.', { tipo: 'info' });
    ctx.ir(rotaDaPessoa(obraId, jaChamado.id));
    return;
  }
  const nomeDaObra = (perm.obra && perm.obra.nome) || 'a obra';
  const textoDoConvite = perfil.exemplo
    ? 'O cadastro de exemplo não tem telefone: o convite não sai pelo WhatsApp e a resposta é simulada.'
    : 'O convite fica pronto na tela de pessoas da obra.';
  const ok = await confirmar({
    titulo: 'Chamar para a obra?',
    texto: `${perfil.nome || 'O profissional'} entra em "${nomeDaObra}" como ${nomeDoPapel(papel).toLowerCase()}. ${explicacaoDoPapel(papel)}${textoDoConvite}`,
    sim: 'Chamar',
  });
  if (!ok) return;
  const agora = await permissoes.contexto(obraId);
  if (!agora.detalhe('convidar').ok) {
    aviso(agora.detalhe('convidar').texto || 'Você não pode convidar pessoas nesta obra.', { tipo: 'erro' });
    return;
  }
  const ctxDaObra = { obraId, atuante: agora.atuante, conta: agora.conta, papel: agora.papel };
  const quem = ctxDaObra.atuante || {};
  const sugerida = disciplinaSugerida(papel);
  const membro = {
    id: dados.novoId(),
    obra: obraId,
    conta: null,
    nome: String(perfil.nome || 'Profissional da rede').slice(0, 80),
    celular: '',
    papel,
    disciplinas: PAPEIS_COM_DISCIPLINA.includes(papel) && sugerida ? [sugerida] : [],
    permissoes: [],
    situacao: 'convidado',
    convite: novoConvite(),
    equipe: null,
    rede: cadastro.id,
    convidadoPor: (quem.membro && quem.membro.id) || (agora.conta && agora.conta.id) || null,
    convidadoPorNome: quem.nome || (agora.conta && agora.conta.nome) || '',
    convidadoEm: tempo.agora(),
  };
  // Um convite por profissional e obra: a conferência e a gravação na mesma transação (toque duplo, outra aba).
  const g = await dados.gravarSeConferir(
    { colecao: 'membros', onde: (m) => m.obra === obraId },
    (docs) => !docs.some((m) => participa(m) && m.rede === cadastro.id),
    [
      { colecao: 'membros', doc: membro },
      registroDoHistorico(ctxDaObra, `chamou ${membro.nome}, da rede, como ${nomeDoPapel(papel).toLowerCase()}`, `membros/${membro.id}`),
    ],
  );
  if (!g.gravou) {
    aviso('Este profissional já foi chamado para esta obra.', { tipo: 'info' });
    return;
  }
  aviso(perfil.exemplo ? 'Convite criado. A resposta deste profissional é simulada.' : 'Convite criado.', { tipo: 'ok' });
  ctx.ir(rotaDoConvite(obraId, membro.id));
}

// ───────────────────────── o perfil ─────────────────────────

function naoAchado() {
  return vazio({
    icone: 'pessoa',
    titulo: 'Profissional não encontrado',
    texto: 'O cadastro pode ter saído da rede.',
    acoes: botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}` }),
  });
}

function formacaoDe(perfil) {
  const f = perfil.formacao && typeof perfil.formacao === 'object' ? perfil.formacao : null;
  if (!f) return '';
  const nivel = NIVEIS_DE_FORMACAO.includes(f.nivel) ? f.nivel : '';
  return [texto(f.curso, 120), nivel].filter(Boolean).join(' · ');
}

function textoDoLugar(perfil) {
  const cidades = Array.isArray(perfil.cidades) ? perfil.cidades.filter((c) => typeof c === 'string' && c.trim()) : [];
  const estado = nomeDoEstado(perfil.uf) || perfil.uf || '';
  return [cidades.join(', '), estado].filter(Boolean).join(' · ');
}

async function avaliacoesDe(id) {
  return (await dados.listar(COLECOES.avaliacoes, { onde: { profissional: id } }))
    .sort((a, b) => String(b.quando).localeCompare(String(a.quando)));
}

function estrelasDe(n) {
  const k = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return html`<span class="rede-estrelas" aria-label="${k} de 5 estrelas">${[1, 2, 3, 4, 5].map((i) => html`<span aria-hidden="true">${i <= k ? '★' : '☆'}</span>`)}</span>`;
}

/** 'profissional-<id>-perfil' */
export async function renderPerfil(ctx, id) {
  garantirEstilo();
  ctx.observar([COLECOES.avaliacoes, COLECOES.trabalhos, COLECOES.cadastros]);
  const [base, cadastro, proprios] = await Promise.all([lerBase(), lerCadastro(id), cadastrosDoAparelho()]);
  if (!cadastro) return naoAchado();
  const perfil = publico(cadastro);
  ctx.titulo(perfil.nome || 'Profissional');
  const [trabalhos, avaliacoes, refs, tipos] = await Promise.all([
    trabalhosDe(cadastro), avaliacoesDe(cadastro.id), referencias(perfil, base.config, proprios), nomesDosTipos(),
  ]);
  const formacao = formacaoDe(perfil);
  const equipe = textoDaEquipe(perfil, base.config);
  const nomeDaEmpresa = tirarContatoDoTexto(texto(nomeDaEmpresaDe(perfil, base.config), 80));
  const empresa = [nomeDaEmpresa, equipe ? `equipe: ${equipe.toLocaleLowerCase('pt-BR')}` : ''].filter(Boolean).join(' · ');
  const registro = textoDoRegistro(perfil.registro);
  const lugar = textoDoLugar(perfil);
  const cobrancas = (Array.isArray(perfil.cobrancas) ? perfil.cobrancas : []).filter(Boolean);
  const consulta = textoDaConsulta(perfil, base);
  const daConsulta = tijolosDoPerfil(perfil, base);
  const temAgenda = Array.isArray(cadastro.agenda) && cadastro.agenda.length > 0;
  const portfolio = fotosDe(perfil.portfolio);
  const notaMedia = Number.isFinite(perfil.avaliacao) ? perfil.avaliacao
    : (avaliacoes.length ? avaliacoes.reduce((s, a) => s + (Number(a.nota) || 0), 0) / avaliacoes.length : null);
  const quantas = Number.isInteger(perfil.avaliacoes) ? perfil.avaliacoes + avaliacoes.length : avaliacoes.length;

  ctx.mostrar(html`<div class="pilha rede" data-perfil="${perfil.id}">
    <section class="cartao rede-perfil-topo">
      <div class="rede-cartao-topo"><h2 class="rede-cartao-nome">${perfil.nome || 'Profissional'}</h2><span class="selos">${etiquetaOnline(perfil)}${seloDoCadastro(perfil)}</span></div>
      <p data-profissoes-do-perfil>${nomesDasProfissoes(perfil, base.profissoes)}</p>
      ${selosDoJeito(perfil, base.config) ? html`<p class="selos rede-jeitos" data-jeitos-do-perfil>${selosDoJeito(perfil, base.config)}</p>` : ''}
      ${empresa ? html`<p class="mudo" data-empresa-do-perfil>${empresa}</p>` : ''}
      ${perfil.especialidade ? html`<p class="mudo">${perfil.especialidade}</p>` : ''}
      ${textoDaNota(notaMedia) ? html`<p class="rede-nota"><span aria-hidden="true">★</span> ${textoDaNota(notaMedia)} <span class="mudo">· ${quantas === 1 ? '1 avaliação' : `${quantas} avaliações`}</span></p>` : html`<p class="mudo">Sem avaliação ainda.</p>`}
      ${perfil.exemplo ? linhaDeSimulacao('Cadastro de exemplo, sem telefone: as respostas dele são simuladas.') : ''}
    </section>

    ${acaoPrincipal(html`<div class="acoes">
      ${botao({ rotulo: 'Pedir orçamento', href: `#${rotaDoOrcamento(perfil.id)}`, icone: 'documento', largo: true })}
      ${perfil.online === true && daConsulta ? botao({ rotulo: 'Consulta online agora', acao: 'consulta-agora', icone: 'mensagem', tipo: 'secundario', largo: true }) : ''}
      ${daConsulta && temAgenda ? botao({ rotulo: 'Marcar consulta', href: `#${rotaDoMarcar(perfil.id)}`, icone: 'calendario', tipo: 'secundario', largo: true }) : ''}
      ${botao({ rotulo: 'Chamar para a obra', acao: 'chamar-para-obra', icone: 'equipe', tipo: 'secundario', largo: true })}
    </div>`)}

    ${consulta ? secao('Consulta online', html`<p data-preco-da-consulta>${consulta}</p>`) : ''}

    ${formacao || registro ? secao('Formação', html`<div class="pilha-p">
      ${formacao ? html`<p>${formacao}</p>` : ''}
      ${registro ? html`<p class="mudo" data-registro>${registro}</p>` : ''}
    </div>`) : ''}

    ${lugar ? secao('Onde atende', html`<p>${lugar}</p>`) : ''}

    ${cobrancas.length ? secao('Como cobra', html`<div class="pilha-p">
      <ul class="rede-cobrancas">${cobrancas.map((c) => html`<li><strong>${textoDaCobranca(c, base.config)}</strong>${c.observacao ? html`<span class="mudo"> · ${texto(c.observacao, 200)}</span>` : ''}</li>`)}</ul>
      ${refs.map((r) => html`<p class="mudo pequeno" data-referencia>${r}</p>`)}
    </div>`) : ''}

    ${portfolio.length ? secao('Portfólio', html`<div class="rede-miniaturas">${portfolio.map((f) => miniatura(f, { alt: 'Foto do portfólio' }))}</div>`) : ''}

    ${trabalhos.length ? secao('Trabalhos', html`<ul class="rede-trabalhos">${trabalhos.map((t) => html`<li><a class="rede-trabalho" href="#${rotaDoTrabalho(perfil.id, t.id)}" data-trabalho="${t.id}">
      ${t.fotos[0] ? html`<img class="rede-trabalho-foto" alt="${t.titulo}" data-arquivo-img="${t.fotos[0].arquivo}">` : html`<span class="rede-trabalho-foto rede-trabalho-sem-foto" aria-hidden="true"></span>`}
      <span class="rede-trabalho-texto"><span class="rede-trabalho-titulo">${t.titulo}</span><span class="mudo pequeno">${linhaDoTrabalho(t, tipos)}</span>${t.selos.length ? html`<span class="selos">${selosHtml(t)}</span>` : ''}</span>
    </a></li>`)}</ul>`) : ''}

    ${secao('Avaliações', avaliacoes.length
      ? html`<ul class="rede-avaliacoes">${avaliacoes.map((a) => html`<li class="pilha-p" data-avaliacao="${a.id}">${estrelasDe(a.nota)} <span class="mudo pequeno">${dataCurta(a.quando)}</span>${a.comentario ? html`<p>${a.comentario}</p>` : ''}</li>`)}</ul>`
      : html`<p class="mudo">${textoDaNota(notaMedia) ? 'Os comentários aparecem aqui depois das consultas pelo app.' : 'Ninguém avaliou ainda.'}</p>`)}

    ${botao({ rotulo: 'Voltar para a busca', href: `#${ROTA_DA_BUSCA}`, tipo: 'texto', largo: true })}
  </div>`);
  porImagens(ctx.raiz).catch((erro) => console.error('Não deu para mostrar as fotos:', erro));

  ctx.acoes({
    'consulta-agora': async () => {
      const atual = await lerCadastro(id);
      if (!atual) return;
      await pedirConsulta(ctx, atual, { tipo: 'agora' });
    },
    'chamar-para-obra': async () => {
      const atual = await lerCadastro(id);
      if (atual) await chamarParaAObra(ctx, atual, base);
    },
    'ver-foto': async (el) => abrirFoto(el.dataset.arquivo, el.dataset.legenda),
  });
  // Voltou da compra do que faltava para a consulta: a folha abre de novo.
  const pendente = pedidoDepoisDaCompra(rotaDoPerfil(id), id);
  if (pendente) {
    queueMicrotask(async () => {
      const atual = await lerCadastro(id);
      if (atual) await pedirConsulta(ctx, atual, pendente);
    });
  }
  return undefined;
}

// ───────────────────────── o trabalho grande e "Fazer uma igual" ─────────────────────────

/** Espera a primeira tela desenhar de novo (contado em tentativas, sem ler o relógio). */
function depoisDaPrimeiraTela(vezAntes, passo) {
  let tentativas = 0;
  const esperar = () => {
    const tela = document.getElementById('tela');
    if (++tentativas > 170 || location.hash.replace(/^#/, '') !== 'inicio') {
      passo(null);
      return;
    }
    if (!tela || tela.dataset.rota !== 'inicio' || tela.dataset.vez === vezAntes) {
      setTimeout(esperar, 60);
      return;
    }
    passo(tela);
  };
  setTimeout(esperar, 0);
}

/**
 * "Fazer uma igual": abre a calculadora da primeira tela preenchida com o tipo, o padrão e as medidas do trabalho
 * (o mesmo evento que a barra de baixo usa). A calculadora faz a conta de graça; nada é gravado nas obras.
 * @returns {Promise<boolean>}
 */
export async function fazerUmaIgual(ctx, trabalho) {
  let { tipo, padrao } = trabalho;
  let medidas = { ...trabalho.medidas };
  if ((!tipo || !Object.keys(medidas).length) && trabalho.obra) {
    // Trabalho ligado a uma obra deste aparelho: o tipo, o padrão e as medidas vêm dela (só números; nenhum valor).
    const obra = await dados.ler('obras', trabalho.obra).catch(() => null);
    if (obra && !obra.removido) {
      tipo = tipo || obra.tipo;
      padrao = padrao || (PADROES.includes(obra.padrao) ? obra.padrao : '');
      if (!Object.keys(medidas).length) {
        medidas = medidasDe(obra.parametros);
        if (!medidas.area && Number.isFinite(obra.area) && obra.area > 0) medidas.area = obra.area;
      }
    }
  }
  const modelos = await bases.modelos().catch(() => []);
  const modelo = modelos.find((m) => m.tipo === tipo) || null;
  if (!modelo) {
    aviso('Este tipo de obra ainda não está na calculadora.', { tipo: 'erro' });
    return false;
  }
  const entendido = { ...medidas };
  if (PADROES.includes(padrao)) entendido.padrao = padrao;
  const leitura = { tipo, modelo, lido: { entendido }, duvidas: [] };
  const tela = document.getElementById('tela');
  const vezAntes = tela ? tela.dataset.vez : null;
  return new Promise((resolver) => {
    depoisDaPrimeiraTela(vezAntes, (t) => {
      const calculadora = t ? t.querySelector('[data-calculadora]') : null;
      if (!calculadora) {
        aviso('A calculadora não está na primeira tela desta conta.', { tipo: 'erro' });
        resolver(false);
        return;
      }
      const evento = new CustomEvent(EVENTO_DE_PREENCHER, { cancelable: true, detail: { leitura, reler: null, frase: null } });
      const recebeu = !calculadora.dispatchEvent(evento);
      if (!recebeu) aviso('Não deu para preencher a calculadora com este trabalho.', { tipo: 'erro' });
      resolver(recebeu);
    });
    ctx.ir('inicio');
  });
}

/** 'profissional-<id>-trabalho-<tid>' */
export async function renderTrabalho(ctx, id, trabalhoId) {
  garantirEstilo();
  const cadastro = await lerCadastro(id);
  if (!cadastro) return naoAchado();
  const trabalho = (await trabalhosDe(cadastro)).find((t) => t.id === trabalhoId) || null;
  if (!trabalho) {
    return vazio({ icone: 'obra', titulo: 'Trabalho não encontrado', texto: 'Ele pode ter saído do perfil.', acoes: botao({ rotulo: 'Ver o perfil', href: `#${rotaDoPerfil(id)}` }) });
  }
  const perfil = publico(cadastro);
  const tipos = await nomesDosTipos();
  ctx.titulo(trabalho.titulo);
  ctx.mostrar(html`<div class="pilha rede" data-trabalho-grande="${trabalho.id}">
    ${trabalho.fotos.length ? html`<div class="rede-fotos-do-trabalho">${trabalho.fotos.map((f) => html`<figure class="rede-figura"><img class="rede-foto-grande" alt="${f.legenda || trabalho.titulo}" data-arquivo-img="${f.arquivo}">${f.legenda ? html`<figcaption class="mudo pequeno">${f.legenda}</figcaption>` : ''}</figure>`)}</div>` : ''}
    <div class="pilha-p">
      <h2>${trabalho.titulo}</h2>
      ${trabalho.selos.length ? html`<div class="selos">${selosHtml(trabalho)}</div>` : ''}
      ${linhaDoTrabalho(trabalho, tipos) ? html`<p class="mudo">${linhaDoTrabalho(trabalho, tipos)}</p>` : ''}
      ${trabalho.descricao && trabalho.descricao !== trabalho.titulo ? html`<p>${trabalho.descricao}</p>` : ''}
      <p class="mudo pequeno">De ${perfil.nome || 'um profissional da rede'}${perfil.exemplo ? ' (cadastro de exemplo)' : ''}.</p>
    </div>
    ${acaoPrincipal(html`<div class="acoes">
      ${botao({ rotulo: 'Fazer uma igual', acao: 'fazer-igual', icone: 'grafico', largo: true })}
      ${botao({ rotulo: 'Pedir orçamento', href: `#${rotaDoOrcamento(id, trabalho.id)}`, icone: 'documento', tipo: 'secundario', largo: true })}
    </div>`)}
    ${nota({ tipo: 'info', texto: '"Fazer uma igual" abre a calculadora já preenchida. A conta é de graça e nada é gravado.' })}
    ${botao({ rotulo: 'Voltar para o perfil', href: `#${rotaDoPerfil(id)}`, tipo: 'texto', largo: true })}
  </div>`);
  porImagens(ctx.raiz).catch((erro) => console.error('Não deu para mostrar as fotos:', erro));
  ctx.acoes({
    'fazer-igual': async () => {
      await fazerUmaIgual(ctx, trabalho);
    },
  });
  return undefined;
}
