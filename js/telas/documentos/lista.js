// Tela da documentação da obra (seção 5.2): os passos de dados/documentacao.json, com a situação de cada um,
// o documento anexado e o lembrete na data que a pessoa digitar.
// Anexar muda o passo para "feito"; a pessoa pode mudar a situação depois. Todo passo mostra "o que é",
// "quem emite" e os dois avisos. Nenhum texto daqui traz prazo, valor ou regra (regra 8).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import {
  html, cru, botao, cartao, nota, etiqueta, selo, progresso, campo, aviso, escolherArquivo, reduzirImagem,
  data as dataNaTela, confirmar, icone, familiaDoIcone, saibaMais,
} from '../../ui.js';
import {
  SITUACOES, NOMES_DAS_SITUACOES, TOM_DA_SITUACAO, passosDaObra, contagem, lembreteDeHoje, lembreteParado, mudancasDoLembrete,
  mudancasDoAnexo, diaValido, registroDoPasso, situacaoDe,
} from './regras.js';
import { ACAO_DOCUMENTOS, baseDaDocumentacao } from './comum.js';
import { verPendente, pegarPendente, avisoDoPendente } from '../inicio/pendentes.js';

/** O símbolo de cada passo (decorativo, ao lado do nome): a tela fica mais fácil de achar de olho. */
const ICONE_DO_PASSO = Object.freeze({
  cno: 'carimbo', alvara: 'termoAssinado', 'art-rrt': 'esquadro', 'ligacao-agua': 'balde', 'ligacao-luz': 'lampada',
  'habite-se': 'chaveDaCasa', 'certidao-inss': 'documento', averbacao: 'pasta',
});

function azulejoDoPasso(tipo) {
  const nome = ICONE_DO_PASSO[tipo] || 'prancheta';
  return html`<span class="cartao-icone azulejo g-${familiaDoIcone('prancheta')}">${icone(nome)}</span>`;
}

async function exigir(ctx) {
  const d = await permissoes.podeFazer(ACAO_DOCUMENTOS, { obra: ctx.obraId });
  if (!d.ok) aviso(d.texto || 'Você não pode mudar a documentação desta obra.', { tipo: 'erro' });
  return d.ok;
}

/**
 * Grava mudanças no registro do passo. O passo que ainda não tem registro ganha um agora
 * (contrato: documentos { id, obra, tipo, situacao, arquivo, lembrarEm }).
 */
async function mudarPasso(obraId, tipo, mudancas) {
  const docs = await dados.listar('documentos', { obra: obraId });
  const atual = registroDoPasso(docs, tipo);
  if (atual) return dados.alterar('documentos', atual.id, (doc) => ({ ...doc, ...(typeof mudancas === 'function' ? mudancas(doc) : mudancas) }));
  const novo = { obra: obraId, tipo, situacao: 'a-fazer', arquivo: null, lembrarEm: null };
  return dados.gravar('documentos', { ...novo, ...(typeof mudancas === 'function' ? mudancas(novo) : mudancas) });
}

async function linkDoArquivo(doc) {
  if (!doc || !doc.arquivo) return '';
  const [endereco, info] = await Promise.all([dados.enderecoDoArquivo(doc.arquivo), dados.infoArquivo(doc.arquivo)]);
  if (!endereco) return html`<p class="mudo pequeno">O documento foi anexado em outro aparelho.</p>`;
  const nome = (info && info.nome) || doc.arquivoNome || 'documento';
  return html`<a class="botao botao-secundario botao-largo" href="${endereco}" target="_blank" rel="noopener" download="${nome}" data-abrir-documento><span>Abrir o documento</span></a>
    <p class="mudo pequeno documentos-arquivo">${nome}</p>`;
}

function escolhaDaSituacao(tipo, situacao, id) {
  return html`<div class="campo">
    <label class="campo-rotulo" for="${id}">Situação</label>
    <select class="entrada" id="${id}" name="situacao" data-mudou="situacao" data-tipo="${tipo}">
      ${SITUACOES.map((s) => html`<option value="${s}"${s === situacao ? cru(' selected') : ''}>${NOMES_DAS_SITUACOES[s]}</option>`)}
    </select>
  </div>`;
}

export async function renderDocumentos(ctx) {
  ctx.observar(['documentos', 'obras']);
  const obra = ctx.obra;
  const [base, docs] = await Promise.all([baseDaDocumentacao(), dados.listar('documentos', { obra: ctx.obraId })]);
  const fechada = obra.situacao === 'fechada';
  const cuida = !fechada && ctx.pode(ACAO_DOCUMENTOS);
  const veArquivo = ctx.pode('verFiscal') || ctx.pode(ACAO_DOCUMENTOS);
  const hoje = tempo.diaLocal();
  const passos = passosDaObra(base, docs);
  const { feitos, total } = contagem(passos);
  const avisos = base.avisos || [];
  const arquivos = await Promise.all(passos.map((p) => (veArquivo ? linkDoArquivo(p.doc) : '')));

  const cartaoDoPasso = (p, i) => {
    const { passo, doc, situacao } = p;
    const lembrete = lembreteDeHoje(doc, hoje);
    const temData = doc && diaValido(doc.lembrarEm);
    // O lembrete vale para a situação em que foi marcado: se a situação mudou, ele parou, e a tela diz isso.
    const parado = temData && lembreteParado(doc);
    const textoDoLembrete = temData
      ? (parado ? `O lembrete de ${dataNaTela(doc.lembrarEm)} parou porque a situação do passo mudou. Escolha o dia de novo para voltar a lembrar.` : `Lembrete marcado para ${dataNaTela(doc.lembrarEm)}.`)
      : '';
    return html`<section class="cartao documentos-passo" data-passo="${passo.tipo}" data-situacao="${situacao}">
      <header class="cartao-topo cartao-topo-icone">${azulejoDoPasso(passo.tipo)}<div class="cartao-titulos"><h3>${passo.nome}</h3></div>
        <div class="selos">${etiqueta(NOMES_DAS_SITUACOES[situacao], TOM_DA_SITUACAO[situacao])}${doc && doc.simulado ? selo('simulado') : ''}</div></header>
      <div class="cartao-corpo pilha-p">
        ${saibaMais(html`<div class="pilha-p" data-textos-do-passo>
          <p><span class="rotulo">O que é</span> ${passo.oQueE}</p>
          <p><span class="rotulo">Quem emite</span> ${passo.quemEmite}</p>
          <ul class="documentos-avisos mudo pequeno">${avisos.map((a) => html`<li>${a.charAt(0).toUpperCase() + a.slice(1)}.</li>`)}</ul>
        </div>`, 'O que é e quem emite')}
        ${lembrete ? html`<div data-lembrete-na-lista="${passo.tipo}">${nota({ tipo: 'alerta', titulo: 'Lembrete:', texto: `${passo.nome}. Data escolhida: ${dataNaTela(doc.lembrarEm)}.` })}
          ${cuida ? botao({ rotulo: 'Visto', acao: 'visto', tipo: 'secundario', icone: 'certo', largo: true, dados: { tipo: passo.tipo } }) : ''}</div>` : ''}
        ${arquivos[i]}
        ${cuida ? html`
          <div class="documentos-linha">
            ${escolhaDaSituacao(passo.tipo, situacao, `situacao-${passo.tipo}`)}
            ${botao({ rotulo: doc && doc.arquivo ? 'Trocar' : 'Anexar', acao: 'anexar', tipo: 'secundario', icone: 'clipe', nomeAcessivel: `${doc && doc.arquivo ? 'Trocar o documento' : 'Anexar o documento'}: ${passo.nome}`, dados: { tipo: passo.tipo } })}
          </div>
          <form class="documentos-linha" data-acao="lembrete" data-form-lembrete="${passo.tipo}"${parado ? html` data-lembrete-parado="${passo.tipo}"` : ''} novalidate>
            <input type="hidden" name="tipo" value="${passo.tipo}">
            ${campo({ rotulo: 'Lembrar em', nome: 'dia', tipo: 'date', valor: temData ? doc.lembrarEm : '', dica: temData ? textoDoLembrete : '' })}
            <div class="documentos-botoes">
              ${botao({ rotulo: 'Lembrar', envia: true, tipo: 'secundario', icone: 'calendario', nomeAcessivel: `Lembrar em: ${passo.nome}` })}
              ${temData ? botao({ rotulo: 'Tirar o lembrete', acao: 'tirar-lembrete', tipo: 'texto', dados: { tipo: passo.tipo } }) : ''}
            </div>
          </form>` : (temData ? html`<p class="mudo pequeno"${parado ? html` data-lembrete-parado="${passo.tipo}"` : ''}>${textoDoLembrete}</p>` : '')}
      </div>
    </section>`;
  };

  ctx.acoes({
    situacao: async (el) => {
      const tipo = el.dataset.tipo;
      const nova = el.value;
      if (!SITUACOES.includes(nova) || !passos.some((p) => p.passo.tipo === tipo)) return;
      if (!(await exigir(ctx))) {
        ctx.atualizar();
        return;
      }
      await mudarPasso(ctx.obraId, tipo, { situacao: nova });
      await sessao.registrar(ctx.obraId, `mudou a documentação: ${nomeDoPasso(passos, tipo)} (${NOMES_DAS_SITUACOES[nova].toLowerCase()})`, 'documentos');
      aviso('Situação guardada.', { tipo: 'ok' });
    },
    anexar: async (el) => {
      const tipo = el.dataset.tipo;
      if (!passos.some((p) => p.passo.tipo === tipo)) return;
      if (!(await exigir(ctx))) return;
      // O arquivo que veio da barra de baixo da tela inicial entra no passo tocado (sem abrir a escolha de novo).
      const daBarra = pegarPendente('documento', ctx.obraId);
      const arquivo = daBarra ? daBarra.arquivo : await escolherArquivo({ aceita: 'image/*,application/pdf' });
      if (!arquivo) return;
      const pronto = /^image\//.test(arquivo.type || '') ? await reduzirImagem(arquivo) : arquivo;
      const id = await dados.gravarArquivo(pronto, { nome: arquivo.name || 'documento' });
      await mudarPasso(ctx.obraId, tipo, mudancasDoAnexo(id, arquivo.name || 'documento'));
      await sessao.registrar(ctx.obraId, `anexou o documento: ${nomeDoPasso(passos, tipo)}`, 'documentos');
      aviso('Documento anexado. O passo ficou "feito".', { tipo: 'ok' });
    },
    lembrete: async (form, evento, v) => {
      const tipo = v.tipo;
      if (!passos.some((p) => p.passo.tipo === tipo)) return;
      if (!diaValido(v.dia)) {
        aviso('Escolha o dia do lembrete.', { tipo: 'erro' });
        return;
      }
      if (!(await exigir(ctx))) return;
      await mudarPasso(ctx.obraId, tipo, (doc) => mudancasDoLembrete(doc, v.dia));
      await sessao.registrar(ctx.obraId, `marcou lembrete: ${nomeDoPasso(passos, tipo)}`, 'documentos');
      aviso(`Lembrete marcado para ${dataNaTela(v.dia)}.`, { tipo: 'ok' });
    },
    'tirar-lembrete': async (el) => {
      const tipo = el.dataset.tipo;
      if (!passos.some((p) => p.passo.tipo === tipo)) return;
      if (!(await confirmar({ titulo: 'Tirar o lembrete?', texto: 'O app deixa de lembrar deste passo.', sim: 'Tirar' }))) return;
      if (!(await exigir(ctx))) return;
      await mudarPasso(ctx.obraId, tipo, { lembrarEm: null, lembreteVisto: null, situacaoNoLembrete: null });
      aviso('Lembrete tirado.', { tipo: 'ok' });
    },
    visto: async (el) => {
      const tipo = el.dataset.tipo;
      if (!(await exigir(ctx))) return;
      await mudarPasso(ctx.obraId, tipo, (doc) => ({ lembreteVisto: doc.lembrarEm || null }));
      aviso('Lembrete marcado como visto.', { tipo: 'ok' });
    },
  });

  const daBarra = cuida && !fechada ? verPendente('documento', ctx.obraId) : null;
  ctx.mostrar(html`<div class="pilha documentos" data-documentos="${ctx.obraId}">
    ${daBarra ? avisoDoPendente(daBarra, 'Toque em "Anexar" no passo certo: o arquivo entra nele.') : ''}
    ${fechada ? nota({ tipo: 'info', titulo: 'Obra no arquivo.', texto: 'A documentação fica só para consulta.' }) : ''}
    ${cuida && !fechada ? html`<p class="explica" data-explica-documentos>Situação, documento e lembrete de cada passo.</p>` : ''}
    ${progresso({ valor: total ? (feitos / total) * 100 : 0, rotulo: 'Passos feitos', detalhe: `${feitos} de ${total}` })}
    ${!cuida && !fechada ? html`<p class="mudo pequeno" data-so-leitura>Quem muda a situação, anexa e marca lembrete é o titular ou o consultor da obra.</p>` : ''}
    <div class="pilha" data-passos>${passos.map(cartaoDoPasso)}</div>
  </div>`);
}

function nomeDoPasso(passos, tipo) {
  const p = passos.find((x) => x.passo.tipo === tipo);
  return p ? p.passo.nome : tipo;
}

/** Para os testes e para a integração: a situação de cada passo da obra, sem tela. */
export async function situacoesDaObra(obraId) {
  const [base, docs] = await Promise.all([baseDaDocumentacao(), dados.listar('documentos', { obra: obraId })]);
  return Object.fromEntries(passosDaObra(base, docs).map((p) => [p.passo.tipo, situacaoDe(p.doc)]));
}
