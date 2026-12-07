// Ações das revisões de projeto: montar o rascunho, anexar o projeto, guardar e tirar mudanças, publicar,
// aprovar, recusar e descartar. Cada uma confere a permissão pela porta única (permissoes.podeFazer) antes de
// gravar, mesmo que a tela já tenha escondido o botão: o botão escondido não é a trava.
// Enquanto a revisão é rascunho ou está publicada, nada muda nos itens nem no orçamento.
// Aprovar grava a revisão e os itens em UMA transação, e só se nenhuma outra revisão foi aprovada no meio.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import * as tempo from '../../tempo.js';
import {
  novaRevisao, comMudanca, mudancaAltera, mudancaInclui, mudancaRetira, mudancaConfirma,
  publicarRevisao, aprovarRevisao, recusarRevisao, proximoNumero, nomeDaRevisao, produtoTrocado,
  viraProjetoDaObra, ehDeArquitetura,
} from '../../nucleo/revisoes.js';
import { vale, itemAtivo } from '../../nucleo/modelo.js';
import { tamanho } from '../../ui.js';
import {
  LIMITE_DO_ARQUIVO, autorDe, ehAutor, disciplinasDoAtuante, disciplinaDoItem, tituloDaRevisao, nomeDaDisciplina,
  marcaDaLista, marcaDasAprovadas,
} from './comum.js';

/** Maior quantidade aceita numa mudança (evita número digitado por engano). */
const QUANTIDADE_MAXIMA = 10_000_000;
const TEXTO_MAXIMO = 200;
const UNIDADE_MAXIMA = 20;
const MOTIVO_MAXIMO = 500;
const VOLTAS = 3;

/** Tipo do arquivo de projeto pelo tipo e pelo nome: 'imagem', 'pdf', 'dwg', 'dxf' ou null (não aceito). */
export function tipoDoArquivo(arquivo) {
  const tipo = String(arquivo?.type || '').toLowerCase();
  const nome = String(arquivo?.name || arquivo?.nome || '').toLowerCase();
  if (/\.dxf$/.test(nome) || /dxf/.test(tipo)) return 'dxf';
  if (/\.dwg$/.test(nome) || /dwg|acad|autocad/.test(tipo)) return 'dwg';
  if (tipo === 'application/pdf' || (/\.pdf$/.test(nome) && (!tipo || tipo === 'application/octet-stream'))) return 'pdf';
  if (tipo.startsWith('image/')) return 'imagem';
  return null;
}

/** Recusa de um arquivo antes de gravar: tipo errado, vazio ou acima de 20 MB. null quando pode gravar. */
export function recusaDoArquivo(arquivo) {
  if (!(arquivo instanceof Blob)) return 'Escolha um arquivo.';
  if (!tipoDoArquivo(arquivo)) return 'Anexe o projeto em PDF, DWG, DXF ou imagem.';
  if (arquivo.size <= 0) return 'Este arquivo está vazio. Escolha outro.';
  if (arquivo.size > LIMITE_DO_ARQUIVO) {
    // Arredondado, o tamanho pode empatar com o limite ("tem 20 MB e passa de 20 MB"): aí o tamanho não aparece.
    const texto = tamanho(arquivo.size);
    const comTamanho = texto !== tamanho(LIMITE_DO_ARQUIVO) ? ` tem ${texto} e` : '';
    return `Este arquivo${comTamanho} passa do limite de 20 MB. Reduza ou divida o arquivo e anexe de novo.`;
  }
  return null;
}

async function lerQuem(obra) {
  return sessao.atuante(obra);
}

/**
 * Confere tudo o que mexer num rascunho pede: a porta, a revisão (rascunho desta obra), o autor e a disciplina.
 * @returns {Promise<{ok: true, revisao: object, quem: object, itens: object[], revisoes: object[]} | {ok: false, texto: string}>}
 */
async function rascunhoDoAutor(obra, revisaoId) {
  const pode = await permissoes.podeFazer('publicarRevisao', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode montar revisão de projeto nesta obra.' };
  const [revisao, itens, revisoes, membros, quem] = await Promise.all([
    dados.ler('revisoes', revisaoId),
    dados.listar('itens', { obra: obra.id }),
    dados.listar('revisoes', { obra: obra.id }),
    dados.listar('membros', { obra: obra.id }),
    lerQuem(obra),
  ]);
  if (!revisao || !vale(revisao) || revisao.obra !== obra.id) return { ok: false, texto: 'Esta revisão não existe mais.' };
  if (revisao.situacao !== 'rascunho') return { ok: false, texto: 'Esta revisão já foi publicada e não muda mais.' };
  if (!ehAutor(revisao, quem)) return { ok: false, texto: 'Só quem montou o rascunho mexe nele.' };
  const minhas = disciplinasDoAtuante(quem, itens.filter(vale), revisoes.filter(vale), membros.filter(vale));
  if (!minhas.includes(revisao.disciplina)) return { ok: false, texto: 'Esta disciplina não é sua nesta obra.' };
  return { ok: true, revisao, quem, itens: itens.filter(vale), revisoes: revisoes.filter(vale) };
}

/**
 * Abre o rascunho da próxima revisão (R01, R02…) de uma disciplina do profissional. Se ele já tem um rascunho
 * nessa disciplina, devolve o mesmo (não gasta número).
 * @returns {Promise<{ok: true, revisao: object, existia: boolean} | {ok: false, texto: string}>}
 */
export async function montarRascunho({ obra, disciplina }) {
  const pode = await permissoes.podeFazer('publicarRevisao', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode montar revisão de projeto nesta obra.' };
  for (let volta = 0; volta < VOLTAS; volta += 1) {
    const [itens, todas, membros, quem] = await Promise.all([
      dados.listar('itens', { obra: obra.id }),
      dados.listar('revisoes', { obra: obra.id }),
      dados.listar('membros', { obra: obra.id }),
      lerQuem(obra),
    ]);
    const revisoes = todas.filter(vale);
    const minhas = disciplinasDoAtuante(quem, itens.filter(vale), revisoes, membros.filter(vale));
    if (!minhas.includes(disciplina)) return { ok: false, texto: 'Esta disciplina não é sua nesta obra.' };
    const existente = revisoes.find((r) => r.situacao === 'rascunho' && r.disciplina === disciplina && ehAutor(r, quem));
    if (existente) return { ok: true, revisao: existente, existia: true };
    const nova = novaRevisao({
      obra: obra.id,
      disciplina,
      autor: autorDe(quem),
      autorNome: quem?.nome || 'Sem nome',
      revisoes,
      novoId: dados.novoId,
      agora: tempo.agora(),
    });
    // O número sai do que está no banco na MESMA transação: duas abas não abrem duas R01.
    const r = await dados.gravarSeConferir(
      { colecao: 'revisoes', onde: { obra: obra.id } },
      (docs) => proximoNumero(docs.filter(vale), disciplina) === nova.numero,
      [{ colecao: 'revisoes', doc: nova }],
    );
    if (r.gravou) return { ok: true, revisao: r.docs[0], existia: false };
  }
  return { ok: false, texto: 'A lista de revisões mudou agora. Tente de novo.' };
}

/**
 * Anexa (ou troca) o arquivo do projeto no rascunho: PDF, DWG, DXF ou imagem, até 20 MB. Acima disso, recusa com aviso
 * antes de gravar qualquer coisa.
 * @returns {Promise<{ok: true, revisao: object} | {ok: false, texto: string}>}
 */
export async function anexarArquivo({ obra, revisaoId, arquivo }) {
  const recusa = recusaDoArquivo(arquivo);
  if (recusa) return { ok: false, texto: recusa };
  const conferido = await rascunhoDoAutor(obra, revisaoId);
  if (!conferido.ok) return conferido;
  const anterior = conferido.revisao.arquivo || null;
  const id = await dados.gravarArquivo(arquivo, { nome: String(arquivo.name || 'projeto') });
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => (
    vale(atual) && atual.situacao === 'rascunho' ? { ...atual, arquivo: id } : null
  ));
  if (!novo) {
    await dados.apagarArquivo(id);
    return { ok: false, texto: 'Esta revisão já foi publicada e não muda mais.' };
  }
  if (anterior && anterior !== id) await dados.apagarArquivo(anterior);
  return { ok: true, revisao: novo };
}

function lerTexto(valor, maximo) {
  return String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

function quantidadeValida(q) {
  return typeof q === 'number' && Number.isFinite(q) && q >= 0 && q <= QUANTIDADE_MAXIMA;
}

/**
 * Guarda uma mudança no rascunho. A mudança é montada aqui, com o item como está agora no banco.
 * @param {{obra: object, revisaoId: string, tipo: 'altera'|'inclui'|'retira'|'confirma', itemId?: string,
 *   para?: {quantidade?: number, codigo?: string, descricao?: string, unidade?: string, categoria?: string},
 *   etapa?: string|null}} pedido
 * @returns {Promise<{ok: true, revisao: object} | {ok: false, texto: string}>}
 */
export async function guardarMudanca(pedido) {
  const { obra, revisaoId, tipo } = pedido;
  const conferido = await rascunhoDoAutor(obra, revisaoId);
  if (!conferido.ok) return conferido;
  const { revisao } = conferido;
  let mudanca;
  if (tipo === 'inclui') {
    const para = pedido.para || {};
    const descricao = lerTexto(para.descricao, TEXTO_MAXIMO);
    const unidade = lerTexto(para.unidade, UNIDADE_MAXIMA);
    const quantidade = Number(para.quantidade);
    if (!descricao) return { ok: false, texto: 'Escreva o nome do item.' };
    if (!unidade) return { ok: false, texto: 'Escreva a unidade. Exemplo: un, m², sc' };
    if (!quantidadeValida(quantidade) || quantidade === 0) return { ok: false, texto: 'Escreva a quantidade só com números. Exemplo: 12,5' };
    let etapa = null;
    let local = null;
    if (pedido.etapa) {
      const e = await dados.ler('etapas', pedido.etapa);
      if (!e || !vale(e) || e.obra !== obra.id) return { ok: false, texto: 'Esta etapa não está mais na obra.' };
      etapa = e.id;
      local = e.local || null;
    }
    mudanca = mudancaInclui({
      etapa, local, codigo: lerTexto(para.codigo, 40), descricao, unidade, quantidade,
      categoria: para.categoria === 'mao-de-obra' ? 'mao-de-obra' : 'material',
    });
  } else {
    const item = conferido.itens.find((i) => i.id === pedido.itemId);
    if (!item || item.obra !== obra.id || !itemAtivo(item)) return { ok: false, texto: 'Este item não está mais na lista.' };
    if (disciplinaDoItem(item) !== revisao.disciplina) return { ok: false, texto: 'Este item é de outra disciplina.' };
    if (tipo === 'retira') mudanca = mudancaRetira(item);
    else if (tipo === 'confirma') mudanca = mudancaConfirma(item);
    else if (tipo === 'altera') {
      const para = pedido.para || {};
      const novo = {};
      if (para.quantidade !== undefined) {
        const q = Number(para.quantidade);
        if (!quantidadeValida(q)) return { ok: false, texto: 'Escreva a quantidade só com números. Exemplo: 12,5' };
        if (q !== Number(item.quantidade)) novo.quantidade = q;
      }
      for (const [campo, maximo] of [['descricao', TEXTO_MAXIMO], ['codigo', 40], ['unidade', UNIDADE_MAXIMA]]) {
        if (para[campo] === undefined) continue;
        const texto = lerTexto(para[campo], maximo);
        if (campo !== 'codigo' && !texto) return { ok: false, texto: campo === 'descricao' ? 'Escreva o nome do item.' : 'Escreva a unidade. Exemplo: un, m², sc' };
        if (texto !== String(item[campo] ?? '')) novo[campo] = texto;
      }
      if (!Object.keys(novo).length) return { ok: false, texto: 'Nada mudou. Se a quantidade está certa, toque em "Confirmar como está".' };
      mudanca = mudancaAltera(item, novo);
    } else {
      return { ok: false, texto: 'Mudança desconhecida.' };
    }
  }
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => (
    vale(atual) && atual.situacao === 'rascunho' ? comMudanca(atual, mudanca) : null
  ));
  if (!novo) return { ok: false, texto: 'Esta revisão já foi publicada e não muda mais.' };
  return { ok: true, revisao: novo };
}

/**
 * Tira uma mudança do rascunho. Mudança de item sai pelo item; item novo ("inclui") sai pela posição, conferida
 * pelo nome (a lista pode ter mudado entre a tela e o toque).
 * @returns {Promise<{ok: true, revisao: object} | {ok: false, texto: string}>}
 */
export async function tirarMudanca({ obra, revisaoId, itemId = null, posicao = -1, descricao = '' }) {
  const conferido = await rascunhoDoAutor(obra, revisaoId);
  if (!conferido.ok) return conferido;
  let tirou = false;
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => {
    if (!vale(atual) || atual.situacao !== 'rascunho') return null;
    const lista = [...(atual.mudancas || [])];
    let i = -1;
    if (itemId) i = lista.findIndex((m) => m.item === itemId && m.tipo !== 'inclui');
    else {
      const igual = (m) => m && m.tipo === 'inclui' && String(m.para?.descricao ?? '') === String(descricao);
      i = igual(lista[posicao]) ? posicao : lista.findIndex(igual);
    }
    if (i < 0) return null;
    lista.splice(i, 1);
    tirou = true;
    return { ...atual, mudancas: lista };
  });
  if (!novo || !tirou) return { ok: false, texto: 'Esta mudança já não está na revisão.' };
  return { ok: true, revisao: novo };
}

/**
 * Publica o rascunho: o titular passa a ver e decidir. Grava o impacto calculado agora. Não mexe em item nenhum.
 * @returns {Promise<{ok: true, revisao: object} | {ok: false, texto: string}>}
 */
export async function publicar({ obra, revisaoId }) {
  const conferido = await rascunhoDoAutor(obra, revisaoId);
  if (!conferido.ok) return conferido;
  if (!(conferido.revisao.mudancas || []).length) return { ok: false, texto: 'Inclua ao menos uma mudança antes de publicar.' };
  const contexto = await bases.contextoDaObra(obra);
  const agora = tempo.agora();
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => {
    if (!vale(atual) || atual.situacao !== 'rascunho' || !(atual.mudancas || []).length) return null;
    return publicarRevisao(atual, conferido.itens, contexto, { agora });
  });
  if (!novo) return { ok: false, texto: 'Esta revisão já foi publicada.' };
  await sessao.registrar(obra.id, `publicou a revisão ${tituloDaRevisao(novo)}`, `revisoes/${revisaoId}`);
  return { ok: true, revisao: novo };
}

/** Campos que a aprovação muda num item que já existe (o resto do item fica como está no banco). */
// precoInformado entra só quando a revisão troca o produto: o produto novo não herda o preço do antigo.
// origemNaR00: a origem de partida, guardada na primeira revisão que mexe no item (a tela da R00 mostra).
const CAMPOS_DA_APROVACAO = Object.freeze(['quantidade', 'codigo', 'descricao', 'unidade', 'origem', 'confirmadoPor', 'ativo', 'origemNaR00']);

/**
 * Aprova uma revisão publicada: os itens citados viram "confirmado" (com o nome do autor) e o orçamento muda
 * na hora. A revisão e os itens entram em UMA transação, só se a revisão ainda estiver publicada e nenhuma outra
 * revisão (nem ajuste à mão) tiver sido aprovada depois da leitura.
 * Se a lista mudou desde o que a tela mostrou (`marca`), nada é gravado e a tela recalcula o impacto.
 * @param {{obra: object, revisaoId: string, marca?: string}} pedido
 * @returns {Promise<{ok: true, revisao: object, impacto: number} | {ok: false, texto: string, recalcular?: boolean}>}
 */
export async function aprovar({ obra, revisaoId, marca = null }) {
  const pode = await permissoes.podeFazer('aprovarRevisao', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode aprovar revisões nesta obra.' };
  const [revisao, todosItens, todas, contexto] = await Promise.all([
    dados.ler('revisoes', revisaoId),
    dados.listar('itens', { obra: obra.id }),
    dados.listar('revisoes', { obra: obra.id }),
    bases.contextoDaObra(obra),
  ]);
  if (!revisao || !vale(revisao) || revisao.obra !== obra.id) return { ok: false, texto: 'Esta revisão não existe mais.' };
  if (revisao.situacao !== 'publicada') return { ok: false, texto: 'Esta revisão já foi decidida.', recalcular: true };
  const itens = todosItens.filter(vale);
  const revisoes = todas.filter(vale);
  if (marca && marcaDaLista(itens, revisoes, contexto) !== marca) {
    return { ok: false, recalcular: true, texto: 'A lista mudou enquanto você olhava. O impacto foi recalculado: confira e toque em "Aprovar" de novo.' };
  }
  const agora = tempo.agora();
  const feito = aprovarRevisao(revisao, itens, contexto, { agora, novoId: dados.novoId });
  const antes = new Map(itens.map((i) => [i.id, i]));
  const citados = new Set();
  const trocados = new Set();
  feito.revisao.mudancas.forEach((m, posicao) => {
    if (m.item && !feito.ignoradas.includes(posicao)) citados.add(m.item);
    if (m.item && m.tipo === 'altera' && !feito.ignoradas.includes(posicao) && produtoTrocado(m)) trocados.add(m.item);
  });
  const pares = [{ colecao: 'revisoes', doc: feito.revisao }];
  for (const item of feito.itens) {
    if (!citados.has(item.id)) continue;
    if (antes.has(item.id)) {
      const campos = Object.fromEntries(CAMPOS_DA_APROVACAO.map((c) => [c, item[c]]));
      if (trocados.has(item.id)) campos.precoInformado = null;
      // O item novo sai do que está no banco AGORA: só os campos da revisão mudam (preço informado e o resto ficam).
      pares.push({ colecao: 'itens', doc: { id: item.id }, mudar: (atual) => (vale(atual) ? { ...atual, ...campos } : null) });
    } else {
      pares.push({ colecao: 'itens', doc: item });
    }
  }
  // Projeto em imagem passa a aparecer também em "Projetos", com o visor de zoom ("de revisão").
  if (revisao.arquivo) {
    const info = await dados.infoArquivo(revisao.arquivo);
    if (info && tipoDoArquivo({ type: info.tipo, name: info.nome }) === 'imagem') {
      pares.push({
        colecao: 'projetos',
        doc: {
          id: dados.novoId(),
          obra: obra.id,
          codigo: nomeDaRevisao(revisao),
          titulo: info.nome || `Projeto de ${nomeDaDisciplina(revisao.disciplina)}`,
          disciplina: revisao.disciplina,
          disciplinaNome: nomeDaDisciplina(revisao.disciplina),
          paginas: [revisao.arquivo],
          miniatura: null,
          origem: 'revisao',
        },
      });
    }
  }
  const aprovadasLidas = marcaDasAprovadas(revisoes);
  const r = await dados.gravarSeConferir(
    { colecao: 'revisoes', onde: { obra: obra.id } },
    (docs) => {
      const atual = docs.find((d) => d.id === revisaoId);
      if (!atual || !vale(atual) || atual.situacao !== 'publicada') return false;
      return marcaDasAprovadas(docs) === aprovadasLidas;
    },
    pares,
  );
  if (!r.gravou) {
    return { ok: false, recalcular: true, texto: 'Outra revisão foi aprovada agora. O impacto foi recalculado: confira e toque em "Aprovar" de novo.' };
  }
  await sessao.registrar(obra.id, `aprovou a revisão ${tituloDaRevisao(revisao)}`, `revisoes/${revisaoId}`);
  if (viraProjetoDaObra(revisao)) {
    await sessao.registrar(obra.id, `a revisão ${tituloDaRevisao(revisao)} virou o projeto da obra`, `revisoes/${revisaoId}`);
  }
  return { ok: true, revisao: r.docs[0], impacto: feito.revisao.impacto };
}

/**
 * Recusa uma revisão publicada, com o motivo. Nenhum item muda; a revisão fica no histórico.
 * @returns {Promise<{ok: true, revisao: object} | {ok: false, texto: string}>}
 */
export async function recusar({ obra, revisaoId, motivo }) {
  const pode = await permissoes.podeFazer('aprovarRevisao', { obra: obra.id });
  if (!pode.ok) return { ok: false, texto: pode.texto || 'Você não pode recusar revisões nesta obra.' };
  const texto = String(motivo ?? '').trim().slice(0, MOTIVO_MAXIMO);
  if (!texto) return { ok: false, texto: 'Diga o motivo da recusa.' };
  const agora = tempo.agora();
  let decidida = false;
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => {
    if (!vale(atual) || atual.obra !== obra.id) return null;
    if (atual.situacao !== 'publicada') { decidida = true; return null; }
    return recusarRevisao(atual, texto, { agora });
  });
  if (!novo) return { ok: false, texto: decidida ? 'Esta revisão já foi decidida.' : 'Esta revisão não existe mais.' };
  await sessao.registrar(obra.id, `recusou a revisão ${tituloDaRevisao(novo)}`, `revisoes/${revisaoId}`);
  return { ok: true, revisao: novo };
}

/**
 * Descarta o rascunho (fica marcado como removido; o número volta a ficar livre). O arquivo anexado sai do aparelho.
 * @returns {Promise<{ok: true} | {ok: false, texto: string}>}
 */
export async function descartarRascunho({ obra, revisaoId }) {
  const conferido = await rascunhoDoAutor(obra, revisaoId);
  if (!conferido.ok) return conferido;
  const agora = tempo.agora();
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => (
    vale(atual) && atual.situacao === 'rascunho' ? { ...atual, removido: true, removidoEm: agora } : null
  ));
  if (!novo) return { ok: false, texto: 'Esta revisão já foi publicada.' };
  if (conferido.revisao.arquivo) await dados.apagarArquivo(conferido.revisao.arquivo);
  return { ok: true };
}

/**
 * Marca (ou desmarca) o rascunho como "projeto da obra": aprovado com arquivo, ele passa a ser o projeto da obra
 * mesmo fora da disciplina de arquitetura (a de arquitetura já vira sozinha). Só o autor, no rascunho.
 * @returns {Promise<{ok: true, revisao: object} | {ok: false, texto: string}>}
 */
export async function marcarProjetoDaObra({ obra, revisaoId, marcado }) {
  const conferido = await rascunhoDoAutor(obra, revisaoId);
  if (!conferido.ok) return conferido;
  if (ehDeArquitetura(conferido.revisao.disciplina)) return { ok: true, revisao: conferido.revisao };
  const valor = marcado === true;
  const novo = await dados.alterar('revisoes', revisaoId, (atual) => {
    if (!vale(atual) || atual.situacao !== 'rascunho') return null;
    const copia = { ...atual };
    if (valor) copia.projetoDaObra = true;
    else delete copia.projetoDaObra;
    return copia;
  });
  if (!novo) return { ok: false, texto: 'Esta revisão já foi publicada e não muda mais.' };
  return { ok: true, revisao: novo };
}
