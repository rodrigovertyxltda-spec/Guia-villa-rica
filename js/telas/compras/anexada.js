// Cotação anexada (pedido do dono, 13/12/2026: "atualização de preço e com anexo de cotações"): a pessoa anexa a cotação
// de um fornecedor (PDF com texto, foto ou o texto colado), confere as linhas lidas, liga cada uma a um material da
// obra e guarda. O preço dos itens passa a usar as cotações (js/nucleo/cotacao-anexada.js, precosPelasCotacoes), com o
// ajuste das cotações à parte e uma chave que desliga. Tudo no aparelho.
// Quem anexa: quem mexe nas quantidades, compra ou cota (titular, consultor, construtor). Quem não vê preço não vê
// nenhum valor (nem no HTML): o preço lido fica guardado e só aparece para quem vê preço.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as bases from '../../bases.js';
import {
  html, botao, campo, cartao, lista, nota, secao, etiqueta, aviso, confirmar, escolherArquivo, dinheiro, lerDinheiro,
  numero, data as dataNaTela, dataCurta, linhaValor, vazio,
} from '../../ui.js';
import { vale, itemAtivo } from '../../nucleo/modelo.js';
import { emEstimativa } from '../../nucleo/fase.js';
import { lerQuantidade, formatarValor } from '../../nucleo/dinheiro.js';
import {
  lerTextoDaCotacao, lerArquivoDaCotacao, materiaisDaObra, sugerirMaterial, unidadeBate, precosPelasCotacoes,
  historicoPorMaterial, textoDoAjuste, cotacaoParaGuardar, avisosDeEntrega, AJUSTE_MINIMO, AJUSTE_MAXIMO,
} from '../../nucleo/cotacao-anexada.js';
import { iaLeFotoDaCotacao, lerCotacaoComIA } from '../../servicos/ia-cotacao.js';
import { rota, exigir, semAcesso, abasDeCompras } from './comum.js';

/** Ações que deixam anexar cotação (basta uma). */
export const ACOES_DE_ANEXAR = Object.freeze(['ajustarQuantidade', 'registrarCompra', 'enviarCotacao']);
const ACEITA = 'application/pdf,image/jpeg,image/png,image/webp,image/gif,text/plain,.pdf,.txt';
const SEM_ACESSO = 'Quem anexa a cotação do fornecedor é quem compra ou cuida das quantidades na obra.';

/** A pessoa pode anexar cotação nesta obra (obra aberta)? */
export function podeAnexarCotacao(ctx) {
  // Na estimativa (js/nucleo/fase.js) a cotação do fornecedor ainda não entra: a tela de anexar é da obra iniciada, e
  // o botão cairia no recado "Isso é para depois de iniciar a obra".
  return Boolean(ctx && ctx.obra && ctx.obra.situacao !== 'fechada' && !emEstimativa(ctx.obra) && ACOES_DE_ANEXAR.some((a) => ctx.pode(a)));
}

/** Rota da tela (sem "#"). */
export function rotaDaCotacaoAnexada(obraId) {
  return `obra-${obraId}-anexar-cotacao`;
}

// ───────────────────────── o ajuste ligado ou desligado ─────────────────────────

const chaveDoAjuste = (obraId) => `ajuste-das-cotacoes-${String(obraId || '').replace(/[^a-z0-9]/gi, '')}`;

/** O ajuste das cotações está ligado nesta obra (neste aparelho)? Começa ligado. */
export function ajusteLigado(obraId) {
  return dados.local.ler(chaveDoAjuste(obraId), true) !== false;
}

/** Liga ou desliga o ajuste das cotações (reversível: as cotações ficam guardadas). */
export function ligarAjuste(obraId, ligado) {
  dados.local.gravar(chaveDoAjuste(obraId), ligado !== false);
}

/** As cotações anexadas da obra (sem as removidas), da mais nova para a mais velha. */
export async function cotacoesAnexadas(obraId) {
  const todas = await dados.listar('cotacoesAnexadas', { obra: obraId });
  return todas.filter(vale).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')) || String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
}

/**
 * O bloco "Com as suas cotações" para o orçamento da obra (só para quem vê preço): o total pela conta, o total com as
 * cotações, a linha "ajuste pelas suas cotações: +8%" e a chave que desliga. Sem cotação: só a entrada para anexar.
 */
export function blocoDoOrcamento(ctx, { itens, contexto, cotacoes }) {
  const anexar = podeAnexarCotacao(ctx)
    ? botao({ rotulo: 'Anexar cotação do fornecedor', href: `#${rotaDaCotacaoAnexada(ctx.obraId)}`, icone: 'notaComClipe', tipo: 'secundario', largo: true, dados: { 'entrada-cotacao-anexada': 'orcamento' } })
    : '';
  const comPreco = cotacoes.filter((c) => (c.linhas || []).some((l) => l.codigo));
  if (!comPreco.length) return html`<div data-cotacoes-no-orcamento="0">${anexar}</div>`;
  const ligado = ajusteLigado(ctx.obraId);
  const r = precosPelasCotacoes(itens, contexto, cotacoes, { ligado });
  const fator = ligado ? r.fatorGeral : precosPelasCotacoes(itens, contexto, cotacoes).fatorGeral;
  const conteudo = html`
    ${linhaValor('Pela conta do app', html`<span class="dinheiro" data-total-da-conta>${dinheiro(r.totalDaConta)}</span>`)}
    ${linhaValor('Com as suas cotações', html`<span class="dinheiro forte" data-total-com-cotacoes>${dinheiro(r.total)}</span>`)}
    ${fator !== null ? html`<p class="cotacao-ajuste" data-ajuste-das-cotacoes="${ligado ? 'ligado' : 'desligado'}">${ligado ? `ajuste pelas suas cotações: ${textoDoAjuste(fator)}` : `ajuste pelas suas cotações desligado (seria ${textoDoAjuste(fator)})`}</p>` : ''}
    <p class="mudo pequeno">${r.cotados === 1 ? '1 material cotado' : `${r.cotados} materiais cotados`}. O que não foi cotado sobe ou desce pelo mesmo ajuste (de ${Math.round((AJUSTE_MINIMO - 1) * 100)}% a +${Math.round((AJUSTE_MAXIMO - 1) * 100)}%).</p>`;
  return html`<div data-cotacoes-no-orcamento="${comPreco.length}">${cartao({
    titulo: 'Com as suas cotações',
    icone: 'notaComClipe',
    sub: ligado ? 'O preço real no lugar da conta' : 'Desligado: vale a conta do app',
    conteudo,
    rodape: html`<div class="pilha-p">
      ${botao({ rotulo: ligado ? 'Desligar o ajuste' : 'Ligar o ajuste', acao: 'trocar-ajuste-das-cotacoes', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Ver as cotações', href: `#${rotaDaCotacaoAnexada(ctx.obraId)}`, tipo: 'texto', icone: 'notaComClipe', largo: true })}
    </div>`,
  })}</div>`;
}

// ───────────────────────── o rascunho (a cotação lida, antes de guardar) ─────────────────────────

/** obraId → { origem, arquivo (Blob|null), nomeDoArquivo, fornecedor, entregaDias, linhas, aviso } */
const rascunhos = new Map();

/** Só para os testes: esquece o rascunho. */
export function esquecerRascunho(obraId) {
  if (obraId) rascunhos.delete(obraId);
  else rascunhos.clear();
}

function linhasComSugestao(linhas, materiais) {
  return linhas.map((l) => {
    const s = sugerirMaterial(l, materiais);
    return { descricao: l.descricao, quantidade: l.quantidade, unidade: l.unidade || '', preco: l.preco, codigo: s ? s.codigo : '', sugerido: Boolean(s), comprei: false };
  });
}

async function materiaisDa(obraId) {
  return materiaisDaObra(await dados.listar('itens', { obra: obraId }));
}

// ───────────────────────── a tela ─────────────────────────

function textoDaUnidade(u) {
  return u || 'unidade';
}

function formularioDeConferir(ctx, r, materiais, verPrecos) {
  const opcoes = [{ valor: '', rotulo: 'Não ligar a nenhum item' }, ...materiais.map((m) => ({ valor: m.codigo, rotulo: `${m.descricao} (${numero(m.quantidade)} ${m.unidade || ''})`.replace(/\s+\)/, ')') }))];
  const porCodigo = new Map(materiais.map((m) => [m.codigo, m]));
  const linhas = r.linhas.map((l, i) => {
    const m = l.codigo ? porCodigo.get(l.codigo) : null;
    const outraUnidade = m && !unidadeBate(l, m);
    return html`<fieldset class="cotacao-linha pilha-p" data-linha-lida="${i}" data-material="${l.codigo || ''}">
      <legend>Linha ${i + 1}${l.sugerido ? html` ${etiqueta('sugerido', 'neutro')}` : ''}</legend>
      ${campo({ nome: `d-${i}`, rotulo: 'Item', valor: l.descricao, maximo: 80 })}
      <div class="grade-2">
        ${campo({ nome: `q-${i}`, rotulo: 'Quantidade', modo: 'decimal', valor: l.quantidade === null ? '' : numero(l.quantidade, 3) })}
        ${campo({ nome: `u-${i}`, rotulo: 'Unidade', valor: l.unidade, maximo: 12 })}
      </div>
      ${verPrecos ? campo({ nome: `p-${i}`, rotulo: `Preço por ${textoDaUnidade(l.unidade)} (R$)`, modo: 'decimal', valor: l.preco ? formatarValor(l.preco) : '', exemplo: '0,00' }) : ''}
      ${campo({ tipo: 'select', nome: `m-${i}`, rotulo: 'É qual item da obra?', valor: l.codigo, opcoes })}
      ${outraUnidade ? html`<p class="campo-dica" data-outra-unidade>Na obra este item é em ${m.unidade}. Confira o preço.</p>` : ''}
      ${campo({ tipo: 'checkbox', nome: `c-${i}`, rotulo: 'Comprei por este preço', marcado: l.comprei })}
    </fieldset>`;
  });
  return html`<form data-acao="guardar-cotacao-anexada" class="pilha" novalidate data-conferir-cotacao="${r.linhas.length}">
    ${campo({ nome: 'fornecedor', rotulo: 'Nome do fornecedor', valor: r.fornecedor || '', exemplo: 'Fornecedor A', maximo: 80, dica: 'Só o nome. Telefone e endereço não ficam guardados.' })}
    <div class="grade-2">
      ${campo({ tipo: 'date', nome: 'data', rotulo: 'Data da cotação', valor: r.data || tempo.diaLocal() })}
      ${campo({ nome: 'entrega', rotulo: 'Entrega em (dias)', modo: 'numeric', valor: r.entregaDias === null || r.entregaDias === undefined ? '' : String(r.entregaDias), exemplo: '10' })}
    </div>
    ${linhas}
    <p class="campo-erro" data-erro hidden></p>
    ${botao({ rotulo: 'Guardar a cotação', envia: true, largo: true, icone: 'certo' })}
  </form>`;
}

function blocoDeAnexar(ctx, r) {
  return html`<div class="pilha" data-anexar-cotacao>
    ${botao({ rotulo: 'Anexar PDF ou foto', acao: 'anexar-arquivo-da-cotacao', icone: 'clipe', largo: true })}
    <form data-acao="ler-texto-da-cotacao" class="pilha-p" novalidate>
      ${campo({ tipo: 'textarea', nome: 'texto', rotulo: r && r.linhas && r.linhas.length ? 'Escrever mais linhas' : 'Ou cole o texto da cotação', linhas: 5, maximo: 8000, exemplo: ctx.pode('verPrecos') ? '10 sc cimento CP-II 50kg R$ 34,90' : '10 sc cimento CP-II 50kg', dica: 'Uma linha por item: quantidade, unidade, nome e preço.' })}
      ${botao({ rotulo: 'Ler o texto', envia: true, tipo: 'secundario', largo: true })}
    </form>
  </div>`;
}

function linhaDaCotacaoGuardada(ctx, c) {
  const ligadas = (c.linhas || []).filter((l) => l.codigo).length;
  const partes = [dataNaTela(c.data), (c.linhas || []).length === 1 ? '1 item' : `${(c.linhas || []).length} itens`];
  if (ligadas) partes.push(`${ligadas} na obra`);
  if (c.entregaDias !== null && c.entregaDias !== undefined) partes.push(`entrega em ${c.entregaDias} ${c.entregaDias === 1 ? 'dia' : 'dias'}`);
  if (c.lida === false && !(c.linhas || []).length) partes.push('foto guardada, sem leitura');
  return {
    titulo: c.fornecedor || 'Fornecedor',
    sub: partes.join(' · '),
    icone: 'notaComClipe',
    selos: podeAnexarCotacao(ctx) ? html`<button class="botao botao-texto" type="button" data-acao="apagar-cotacao-anexada" data-id="${c.id}">Apagar</button>` : '',
    dados: { 'cotacao-anexada': c.id },
  };
}

function blocoDosPrecos(ctx, itens, contexto, cotacoes) {
  const verLoja = ctx.pode('verLoja');
  const ligado = ajusteLigado(ctx.obraId);
  const r = precosPelasCotacoes(itens, contexto, cotacoes, { ligado });
  const fator = ligado ? r.fatorGeral : precosPelasCotacoes(itens, contexto, cotacoes).fatorGeral;
  const historico = historicoPorMaterial(cotacoes);
  if (!historico.size) return '';
  const materiais = materiaisDaObra(itens);
  const linhas = materiais.filter((m) => historico.has(m.codigo)).map((m) => {
    const h = historico.get(m.codigo);
    const item = itens.find((i) => itemAtivo(i) && i.codigo === m.codigo);
    const p = item ? r.porItem.get(item.id) : null;
    const daConta = p ? p.daConta : null;
    const menor = h.historico.find((x) => x.preco === h.menor);
    return html`<li class="cotacao-material" data-preco-cotado="${m.codigo}">
      <div class="linha-valor"><span>${m.descricao}</span><strong class="dinheiro" data-preco-usado>${dinheiro(h.comprei ?? h.menor)}</strong></div>
      ${ligado && p && !['cotacao', 'comprei'].includes(p.origem) ? html`<p class="campo-dica" data-outra-unidade>Cotado em outra unidade (na obra: ${m.unidade}). Fica fora da conta.</p>` : ''}
      <p class="mudo pequeno">${h.comprei !== null ? 'comprei por este preço' : `menor preço${menor ? `: ${verLoja ? menor.fornecedor : 'fornecedor'}, ${dataCurta(menor.data)}` : ''}`}${daConta !== null ? ` · pela conta: ${dinheiro(daConta)}` : ''}</p>
      ${h.historico.length > 1 ? html`<details class="recolhe"><summary>Histórico (${h.historico.length})</summary><ul class="recolhe-corpo pilha-p">${h.historico.map((x) => html`<li class="linha-valor pequeno"><span>${dataCurta(x.data)} · ${verLoja ? x.fornecedor : 'fornecedor'}${x.comprei ? ' · comprei' : ''}</span><span class="dinheiro">${dinheiro(x.preco)}</span></li>`)}</ul></details>` : ''}
    </li>`;
  });
  return html`<div data-precos-das-cotacoes>${secao('Preços das suas cotações', html`
    ${fator !== null ? html`<p class="cotacao-ajuste" data-ajuste-das-cotacoes="${ligado ? 'ligado' : 'desligado'}">${ligado ? `ajuste pelas suas cotações: ${textoDoAjuste(fator)}` : `ajuste pelas suas cotações desligado (seria ${textoDoAjuste(fator)})`}</p>` : ''}
    ${ligado && Object.entries(r.fatores).filter(([, f]) => !f.deTodos).length > 1 ? html`<ul class="pilha-p pequeno mudo" data-ajuste-por-grupo>${Object.entries(r.fatores).filter(([, f]) => !f.deTodos).map(([g, f]) => html`<li>${g}: ${textoDoAjuste(f.fator)}</li>`)}</ul>` : ''}
    <ul class="pilha-p cotacao-materiais">${linhas}</ul>
    ${linhaValor('Orçamento pela conta do app', html`<span class="dinheiro" data-total-da-conta>${dinheiro(r.totalDaConta)}</span>`)}
    ${linhaValor('Com as suas cotações', html`<span class="dinheiro forte" data-total-com-cotacoes>${dinheiro(r.total)}</span>`)}
    ${botao({ rotulo: ligado ? 'Desligar o ajuste' : 'Ligar o ajuste', acao: 'trocar-ajuste-das-cotacoes', tipo: 'secundario', largo: true })}
    <p class="mudo pequeno">Desligado, o orçamento volta à conta do app. As cotações continuam guardadas.</p>`)}</div>`;
}

async function renderCotacaoAnexada(ctx) {
  ctx.observar(['cotacoesAnexadas', 'itens', 'etapas']);
  const verPrecos = ctx.pode('verPrecos');
  const anexa = podeAnexarCotacao(ctx);
  if (!anexa && !verPrecos) return semAcesso(ctx, SEM_ACESSO);
  ctx.titulo('Cotação do fornecedor');
  const [itens, etapas, cotacoes, contexto] = await Promise.all([
    dados.listar('itens', { obra: ctx.obraId }),
    dados.listar('etapas', { obra: ctx.obraId }),
    cotacoesAnexadas(ctx.obraId),
    bases.contextoDaObra(ctx.obra).catch(() => null),
  ]);
  const materiais = materiaisDaObra(itens);
  const r = rascunhos.get(ctx.obraId) || null;

  const atualizarRascunho = (novo) => {
    rascunhos.set(ctx.obraId, novo);
    ctx.atualizar();
  };
  const comLinhas = (base, lidas, extra = {}) => ({
    origem: 'texto', arquivo: null, nomeDoArquivo: '', fornecedor: '', entregaDias: null, data: tempo.diaLocal(), aviso: '', ...base,
    linhas: [...((base && base.linhas) || []), ...linhasComSugestao(lidas, materiais)],
    ...extra,
  });

  ctx.acoes({
    'ler-texto-da-cotacao': (form, _e, valores) => {
      const lido = lerTextoDaCotacao(String(valores.texto || ''));
      if (!lido.linhas.length) {
        aviso('O app não achou itens com preço neste texto. Escreva um item por linha, com o preço.', { tipo: 'erro' });
        return;
      }
      const base = rascunhos.get(ctx.obraId);
      atualizarRascunho(comLinhas(base, lido.linhas, {
        entregaDias: lido.entregaDias ?? (base ? base.entregaDias : null),
        aviso: lido.ignoradas ? `${lido.ignoradas === 1 ? '1 linha ficou' : `${lido.ignoradas} linhas ficaram`} de fora (total, frete, contato ou sem preço).` : '',
      }));
    },
    'anexar-arquivo-da-cotacao': async () => {
      const arquivo = await escolherArquivo({ aceita: ACEITA });
      if (!arquivo) return;
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      const lido = await lerArquivoDaCotacao({ bytes, nome: arquivo.name, mime: arquivo.type });
      const base = { ...(rascunhos.get(ctx.obraId) || {}), origem: lido.origem, arquivo, nomeDoArquivo: String(arquivo.name || '').slice(0, 80) };
      if (lido.precisaIA) {
        if (!(await iaLeFotoDaCotacao())) {
          atualizarRascunho(comLinhas(base, [], { aviso: 'Foto guardada com a cotação. Sem a IA, o app não lê esta foto: escreva os itens abaixo, se quiser.', lida: false }));
          return;
        }
        const ia = await lerCotacaoComIA(arquivo, { obra: ctx.obraId });
        if (ia.cancelado) return;
        if (!ia.ok) {
          atualizarRascunho(comLinhas(base, [], { aviso: `Foto guardada com a cotação. ${ia.aviso} Escreva os itens abaixo, se quiser.`, lida: false }));
          return;
        }
        atualizarRascunho(comLinhas(base, ia.linhas, { fornecedor: ia.fornecedor || base.fornecedor || '', entregaDias: ia.entregaDias, aviso: 'Lido pela IA. Confira cada linha.', lida: true }));
        return;
      }
      if (!lido.ok) {
        aviso(lido.aviso || 'O app não achou itens com preço neste arquivo.', { tipo: 'erro' });
        return;
      }
      atualizarRascunho(comLinhas(base, lido.linhas, { entregaDias: lido.entregaDias, aviso: '', lida: true }));
    },
    'descartar-cotacao-lida': () => {
      rascunhos.delete(ctx.obraId);
      ctx.atualizar();
    },
    'guardar-cotacao-anexada': async (form, _e, valores) => {
      const atual = rascunhos.get(ctx.obraId);
      if (!atual) return;
      const erro = form.querySelector('[data-erro]');
      const recusar = (texto) => { erro.textContent = texto; erro.hidden = false; };
      const linhas = [];
      for (let i = 0; i < atual.linhas.length; i += 1) {
        const l = atual.linhas[i];
        let preco = l.preco;
        if (verPrecos) {
          const t = String(valores[`p-${i}`] || '').trim();
          preco = t ? lerDinheiro(t) : null;
          if (t && preco === null) {
            recusar(`Não deu para ler o preço da linha ${i + 1}. Escreva só o valor, como 34,90.`);
            return;
          }
        }
        const q = String(valores[`q-${i}`] || '').trim();
        linhas.push({
          descricao: String(valores[`d-${i}`] || l.descricao),
          quantidade: q ? lerQuantidade(q) : null,
          unidade: String(valores[`u-${i}`] || ''),
          preco,
          codigo: valores[`m-${i}`] || null,
          comprei: valores[`c-${i}`] === true,
        });
      }
      const entrega = String(valores.entrega || '').trim();
      const doc = cotacaoParaGuardar({
        fornecedor: valores.fornecedor,
        data: valores.data,
        entregaDias: entrega ? Number(entrega) : null,
        origem: atual.origem,
        lida: atual.lida !== false,
        linhas,
      });
      if (!doc.linhas.length && !atual.arquivo) {
        recusar('Escreva o preço de pelo menos um item.');
        return;
      }
      erro.hidden = true;
      const acao = ACOES_DE_ANEXAR.find((a) => ctx.pode(a));
      if (!acao || !(await exigir(ctx, acao))) return;
      if (atual.arquivo) doc.arquivo = await dados.gravarArquivo(atual.arquivo, { nome: atual.nomeDoArquivo || 'cotacao' });
      const gravado = await dados.gravar('cotacoesAnexadas', { obra: ctx.obraId, ...doc });
      await sessao.registrar(ctx.obraId, 'anexou a cotação de um fornecedor', `cotacoesAnexadas/${gravado.id}`);
      rascunhos.delete(ctx.obraId);
      aviso('Cotação guardada.', { tipo: 'ok' });
      ctx.atualizar();
    },
    'apagar-cotacao-anexada': async (el) => {
      const id = el.dataset.id;
      const doc = id ? await dados.ler('cotacoesAnexadas', id) : null;
      if (!doc || !vale(doc) || doc.obra !== ctx.obraId) return;
      const sim = await confirmar({ titulo: 'Apagar esta cotação?', texto: 'Os preços dela saem do orçamento.', sim: 'Apagar', perigo: true });
      if (!sim) return;
      const acao = ACOES_DE_ANEXAR.find((a) => ctx.pode(a));
      if (!acao || !(await exigir(ctx, acao))) return;
      await dados.remover('cotacoesAnexadas', id);
      await sessao.registrar(ctx.obraId, 'apagou a cotação de um fornecedor', `cotacoesAnexadas/${id}`);
      aviso('Cotação apagada.', { tipo: 'ok' });
    },
    'trocar-ajuste-das-cotacoes': () => {
      ligarAjuste(ctx.obraId, !ajusteLigado(ctx.obraId));
      ctx.atualizar();
    },
  });

  const avisos = avisosDeEntrega(etapas, itens, cotacoes);
  const nomeDaEtapa = new Map(etapas.map((e) => [e.id, e.nome || e.servico || 'Etapa']));
  return html`<div class="pilha compras cotacao-anexada" data-cotacao-anexada>
    ${abasDeCompras(ctx, '')}
    ${anexa ? (r ? html`<div class="pilha" data-cotacao-lida="${r.linhas.length}">
      ${secao('Confira a cotação', html`
        ${r.aviso ? html`<div data-aviso-da-leitura>${nota({ tipo: r.lida === false ? 'alerta' : 'info', texto: r.aviso })}</div>` : ''}
        ${r.linhas.length ? html`<p class="mudo">Confira cada linha e diga qual item da obra ela é. O app sugeriu pelo nome.</p>` : ''}
        ${formularioDeConferir(ctx, r, materiais, verPrecos)}
        ${blocoDeAnexar(ctx, r)}
        ${botao({ rotulo: 'Descartar esta leitura', acao: 'descartar-cotacao-lida', tipo: 'texto', largo: true })}`, undefined, 'notaComClipe')}
    </div>` : secao('Anexar cotação', html`<p class="mudo">Mande o PDF, a foto ou cole o texto da cotação. O app lê os itens e os preços.</p>${blocoDeAnexar(ctx, r)}`, undefined, 'notaComClipe')) : ''}
    ${avisos.length ? html`<div data-avisos-de-entrega="${avisos.length}">${secao('Entrega × cronograma', html`${avisos.map((a) => nota({ tipo: 'alerta', texto: `${nomeDaEtapa.get(a.etapa)} começa em ${dataCurta(a.inicio)}, mas ${a.material} chega em ${dataCurta(a.entrega)}.` }))}<p class="mudo pequeno">Só um aviso: as datas do cronograma não mudam.</p>`)}</div>` : ''}
    ${verPrecos && contexto ? blocoDosPrecos(ctx, itens, contexto, cotacoes) : ''}
    ${secao('Cotações guardadas', cotacoes.length
    ? html`<div data-cotacoes-anexadas="${cotacoes.length}">${lista(cotacoes.map((c) => linhaDaCotacaoGuardada(ctx, c)))}</div>`
    : vazio({ icone: 'notaComClipe', titulo: 'Nenhuma cotação anexada', texto: 'Cada cotação guardada deixa o preço da obra mais perto do real.', pequeno: true, acoes: botao({ rotulo: 'Voltar para Compras', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario', icone: 'caminhao' }) }))}
  </div>`;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-anexar-cotacao$/, titulo: 'Cotação do fornecedor', simulado: false, exemplo: false, render: renderCotacaoAnexada },
];
