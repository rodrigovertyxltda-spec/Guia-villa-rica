// Lista de material da obra e o detalhe de cada item.
// A lista pode ter centenas de itens (obra do pacote): ela é desenhada por partes. Sem filtro, cada etapa é um
// grupo fechado que só ganha as linhas quando a pessoa abre; com filtro ou busca, aparecem as primeiras linhas
// e o botão "Mostrar mais". Nunca há milhares de linhas na tela de uma vez.

import * as dados from '../../dados.js';
import { valorDoItem, precoDoItem, orcamentoDaObra, custoReal, obraUsaExemplo, multiplicadorDaEscolha } from '../../nucleo/orcamento.js';
import { quantidadeComprada, nomeDaRevisao } from '../../nucleo/revisoes.js';
import { AVISO_ESTRUTURAL } from '../../nucleo/estimador.js';
import { resumoDoDetalhe } from '../../nucleo/conteudo.js';
import { paraCentavos, lerQuantidade, formatarQuantidade, formatarValor } from '../../nucleo/dinheiro.js';
import { itemAtivo, normalizar, rotulo, SELO_REFERENCIA } from '../../nucleo/modelo.js';
import {
  html, cru, botao, cartao, lista, campo, nota, linhaValor, selo, etiqueta, secao, aviso, perguntar,
  dinheiro, quantidade as qtd, data, mes, acaoPrincipal,
  seloReferencia,
} from '../../ui.js';
import {
  lerDaObra, nomeDaEtapa, seloDePreco, selosDoItem, seloDaOrigem, rotaDaObra, rotaDoItem, textoDeBusca,
  filtrosDaListaDe, definirFiltrosDaLista, temFiltro, nadaAchado, naoEncontrado, rotuloDoTipoDeLocal,
} from './comum.js';
import { ajustarQuantidade, informarPreco } from './acoes.js';
import { parteLigada } from '../../instalacao.js';
import { cartaoDosDadosTecnicos } from './dados-tecnicos.js';
import { figuraDoMaterial } from '../../figura-do-material.js';
import { emEstimativa } from '../../nucleo/fase.js';

/** Linhas desenhadas de cada vez (no grupo da etapa e no resultado de busca). */
export const LINHAS_POR_VEZ = 40;

const ORIGENS = [
  { valor: '', rotulo: 'Estimados e confirmados' },
  { valor: 'estimado', rotulo: 'Só estimados' },
  { valor: 'confirmado', rotulo: 'Só confirmados' },
];

// Grupos abertos e quantas linhas cada um mostra, por obra (vale enquanto o app está aberto).
const abertosPorObra = new Map();
function abertos(obraId) {
  if (!abertosPorObra.has(obraId)) abertosPorObra.set(obraId, new Map());
  return abertosPorObra.get(obraId);
}

function linhaDoItem(item, ctxLinha) {
  const { obraId, vePrecos, contexto, mapaDeEtapas, mapaDeLocais, comEtapa } = ctxLinha;
  const partes = [qtd(Number(item.quantidade) || 0, item.unidade), rotulo('categoria', item.categoria)];
  if (comEtapa) partes.push(nomeDaEtapa(mapaDeEtapas.get(item.etapa), mapaDeLocais));
  let lado = '';
  const selos = selosDoItem(item);
  if (vePrecos) {
    const { valor, origem } = valorDoItem(item, contexto);
    if (valor === null) selos.push(etiqueta('sem preço de referência'));
    else lado = dinheiro(valor);
    if (origem === 'informado') selos.push(etiqueta('preço informado'));
  }
  const destino = rotaDoItem(obraId, item.id);
  return { figura: figuraDoMaterial(item), titulo: item.descricao || item.codigo || 'Item sem nome', sub: partes.filter(Boolean).join(' · '), lado, selos, href: destino ? `#${destino}` : undefined, dados: { item: item.id } };
}

/**
 * Pedir material sai da lista e do item (área de compras): só para quem pode pedir, com a obra aberta.
 * Na estimativa não aparece: pedir e comprar são da obra que já começou.
 */
function podePedir(ctx) {
  return ctx.pode('pedirMaterial') && ctx.obra.situacao !== 'fechada' && !emEstimativa(ctx.obra);
}

/** Prancha que desenha o item: o código do detalhe da peça (ref) e os códigos de prancha citados na observação. */
function pranchasDoItem(item, projetos) {
  const porCodigo = new Map();
  for (const p of projetos) if (!p.removido && p.codigo && !porCodigo.has(p.codigo)) porCodigo.set(p.codigo, p);
  const codigos = [];
  if (item.detalhe && typeof item.detalhe.ref === 'string' && item.detalhe.ref) codigos.push(item.detalhe.ref);
  const texto = String(item.observacao || '');
  for (const codigo of porCodigo.keys()) if (texto.includes(codigo)) codigos.push(codigo);
  return [...new Set(codigos)].map((c) => porCodigo.get(c)).filter((p) => p && ID_DE_ROTA.test(String(p.id || '')));
}

const ID_DE_ROTA = /^[a-z0-9]+$/;

function maisLinhas(resta, chave) {
  if (resta <= 0) return '';
  return html`<div class="obra-mais-linhas">${botao({ rotulo: `Mostrar mais ${Math.min(resta, LINHAS_POR_VEZ)} (faltam ${resta})`, acao: 'mais-linhas', tipo: 'secundario', largo: true, dados: { grupo: chave } })}</div>`;
}

function corpoDoGrupo(chave, itens, ctxLinha) {
  const quantos = abertos(ctxLinha.obraId).get(chave) || LINHAS_POR_VEZ;
  const etapa = ctxLinha.mapaDeEtapas.get(chave);
  return html`
    ${etapa && etapa.estrutural ? nota({ tipo: 'alerta', titulo: 'Estrutura:', texto: `${AVISO_ESTRUTURAL}. Aqui o app dá só quantidade global.` }) : ''}
    ${lista(itens.slice(0, quantos).map((i) => linhaDoItem(i, ctxLinha)))}
    ${maisLinhas(itens.length - quantos, chave)}`;
}

/** Ordena os itens pela ordem das etapas (e, dentro da etapa, pela ordem em que foram gravados). */
function ordenarPorEtapa(itens, etapas) {
  const posicao = new Map(etapas.map((e, i) => [e.id, i]));
  return itens.slice().sort((a, b) => (posicao.get(a.etapa) ?? 1e9) - (posicao.get(b.etapa) ?? 1e9));
}

export async function renderLista(ctx, obraId) {
  ctx.observar(['itens', 'etapas', 'locais', 'obras']);
  const { obra } = ctx;
  const lido = await lerDaObra(obra);
  const { locais, etapas, mapaDeEtapas, mapaDeLocais, contexto } = lido;
  const vePrecos = ctx.pode('verPrecos');
  // Na lista ficam os itens que valem (os retirados por revisão saem dela; o histórico fica nas revisões).
  const itens = ordenarPorEtapa(lido.ativos, etapas);
  const busca = new Map(itens.map((i) => [i.id, textoDeBusca(i)]));
  const confirmados = itens.filter((i) => i.origem === 'confirmado').length;

  const ctxLinha = { obraId, vePrecos, contexto, mapaDeEtapas, mapaDeLocais, comEtapa: false };

  // Um filtro que aponta para local ou etapa que não existe mais é esquecido.
  let f = filtrosDaListaDe(obraId);
  if ((f.local && !mapaDeLocais.has(f.local)) || (f.etapa && !mapaDeEtapas.has(f.etapa))) {
    f = definirFiltrosDaLista(obraId, { local: mapaDeLocais.has(f.local) ? f.local : '', etapa: mapaDeEtapas.has(f.etapa) ? f.etapa : '' });
  }

  const etapasDoLocal = () => etapas.filter((e) => !f.local || e.local === f.local);

  function filtrados() {
    const palavras = normalizar(f.busca).split(' ').filter(Boolean);
    return itens.filter((i) => {
      if (f.origem && i.origem !== f.origem) return false;
      if (f.etapa && i.etapa !== f.etapa) return false;
      if (f.local) {
        const daEtapa = mapaDeEtapas.get(i.etapa);
        const local = i.local || (daEtapa ? daEtapa.local : null);
        if (local !== f.local) return false;
      }
      if (palavras.length) {
        const texto = busca.get(i.id);
        if (!palavras.every((p) => texto.includes(p))) return false;
      }
      return true;
    });
  }

  function totalDaSelecao(lista) {
    if (!vePrecos) return '';
    const o = orcamentoDaObra(lista, contexto);
    const semNada = o.total === 0 && o.semPreco > 0;
    return html`<div class="obra-total-da-selecao" data-total-da-selecao>
      ${linhaValor(temFiltro(f) ? 'Valor dos itens filtrados' : 'Valor da lista', semNada ? 'sem preço de referência' : dinheiro(o.total), seloDePreco(obra))}
      ${o.semPreco > 0 ? html`<p class="mudo pequeno" data-itens-sem-preco>${o.semPreco} ${o.semPreco === 1 ? 'item sem preço de referência ficou' : 'itens sem preço de referência ficaram'} fora do total.</p>` : ''}
    </div>`;
  }

  function resultado() {
    if (!itens.length) return nadaAchado('Esta obra ainda não tem itens na lista.');
    if (!temFiltro(f)) {
      // Sem filtro: um grupo por etapa, fechado. As linhas só entram quando a pessoa abre o grupo.
      const porEtapa = new Map();
      for (const item of itens) {
        const chave = mapaDeEtapas.has(item.etapa) ? item.etapa : 'sem-etapa';
        if (!porEtapa.has(chave)) porEtapa.set(chave, []);
        porEtapa.get(chave).push(item);
      }
      const grupos = [...porEtapa.entries()].map(([chave, doGrupo]) => {
        const aberto = abertos(obraId).has(chave);
        const etapa = mapaDeEtapas.get(chave);
        const estimados = doGrupo.filter((i) => i.origem !== 'confirmado').length;
        return html`<details class="recolhe obra-grupo" data-grupo="${chave}"${aberto ? cru(' open') : ''}>
          <summary data-acao="abrir-grupo" data-grupo="${chave}">
            <span class="obra-grupo-titulo"><span class="forte">${etapa ? nomeDaEtapa(etapa, mapaDeLocais) : 'Sem etapa'}</span>
            <span class="mudo pequeno">${doGrupo.length} ${doGrupo.length === 1 ? 'item' : 'itens'}${estimados && estimados < doGrupo.length ? ` · ${estimados} estimados` : ''}</span></span>
          </summary>
          <div class="recolhe-corpo" data-corpo>${aberto ? corpoDoGrupo(chave, doGrupo, ctxLinha) : ''}</div>
        </details>`;
      });
      return html`${totalDaSelecao(itens)}<div class="pilha-p" data-grupos="${porEtapa.size}">${grupos}</div>`;
    }
    const achados = filtrados();
    if (!achados.length) return html`${nadaAchado()}${botao({ rotulo: 'Limpar filtros', acao: 'limpar', tipo: 'secundario', largo: true })}`;
    const quantos = abertos(obraId).get('busca') || LINHAS_POR_VEZ;
    return html`
      <p class="mudo" data-quantos-achados="${achados.length}">${achados.length} ${achados.length === 1 ? 'item' : 'itens'}</p>
      ${totalDaSelecao(achados)}
      ${lista(achados.slice(0, quantos).map((i) => linhaDoItem(i, { ...ctxLinha, comEtapa: !f.etapa })))}
      ${maisLinhas(achados.length - quantos, 'busca')}`;
  }

  const opcoesDeLocal = [{ valor: '', rotulo: 'Todos os locais' }, ...locais.map((l) => ({ valor: l.id, rotulo: l.nome || 'Local sem nome' }))];
  const opcoesDeEtapa = () => [{ valor: '', rotulo: 'Todas as etapas' }, ...etapasDoLocal().map((e) => ({ valor: e.id, rotulo: f.local ? (e.nome || 'Etapa') : nomeDaEtapa(e, mapaDeLocais) }))];
  const select = (nome, rotuloDoCampo, opcoes, valor) => html`<div class="campo">
    <label class="campo-rotulo" for="filtro-${nome}">${rotuloDoCampo}</label>
    <select class="entrada" id="filtro-${nome}" name="${nome}" data-mudou="filtro">${opcoes.map((o) => html`<option value="${o.valor}"${o.valor === valor ? cru(' selected') : ''}>${o.rotulo}</option>`)}</select>
  </div>`;

  const filtros = () => html`<div class="obra-filtros" data-filtros>
    <div class="campo obra-busca">
      <label class="campo-rotulo" for="filtro-busca">Buscar na lista</label>
      <input class="entrada" id="filtro-busca" type="search" name="busca" value="${f.busca}" maxlength="60" autocomplete="off" placeholder="cimento, tijolo, porta…" data-mudou="buscar">
    </div>
    <div class="obra-filtros-grade">
      ${select('local', 'Local', opcoesDeLocal, f.local)}
      ${select('etapa', 'Etapa', opcoesDeEtapa(), f.etapa)}
      ${select('origem', 'Origem', ORIGENS, f.origem)}
    </div>
    ${temFiltro(f) ? botao({ rotulo: 'Limpar filtros', acao: 'limpar', tipo: 'texto', icone: 'fechar' }) : ''}
  </div>`;

  ctx.mostrar(html`
    <header class="obra-topo-da-tela">
      <p class="mudo" data-contagem-da-lista>${itens.length} ${itens.length === 1 ? 'item' : 'itens'} · ${itens.length - confirmados} estimados · ${confirmados} confirmados</p>
      ${obra.pacote === true ? '' : html`<p class="mudo pequeno">Quantidades estimadas. ${seloReferencia()}</p>`}
    </header>
    ${parteLigada('loja') && !emEstimativa(obra) ? botao({ rotulo: 'Comprar esta lista', href: `#loja-lista-${obraId}-lista`, icone: 'sacolaDeCompras', tipo: 'texto', dados: { 'comprar-esta-lista': 'lista' } }) : ''}
    <div data-area-dos-filtros>${filtros()}</div>
    <div class="pilha" data-resultado aria-live="polite" data-local="${f.local}" data-etapa="${f.etapa}" data-origem="${f.origem}" data-busca="${f.busca}">${resultado()}</div>
    ${podePedir(ctx) ? acaoPrincipal(botao({ rotulo: 'Pedir material', href: `#${rotaDaObra(obraId, 'pedir')}`, icone: 'carrinho', largo: true, dados: { 'pedir-material': 'lista' } })) : ''}`);

  const raiz = ctx.raiz;
  const redesenhar = ({ comFiltros = false } = {}) => {
    const area = raiz.querySelector('[data-resultado]');
    if (area) {
      area.innerHTML = resultado().toString();
      // O filtro que o resultado mostra (para quem lê a tela por leitor e para os testes saberem que redesenhou).
      Object.assign(area.dataset, { local: f.local, etapa: f.etapa, origem: f.origem, busca: f.busca });
    }
    if (comFiltros) {
      const caixa = raiz.querySelector('[data-area-dos-filtros]');
      if (caixa) caixa.innerHTML = filtros().toString();
    }
  };

  // Busca enquanto digita (com uma pequena espera), sem redesenhar o campo: o teclado não fecha.
  let espera = null;
  const caixaDeBusca = raiz.querySelector('input[name=busca]');
  // O campo é lido pelo evento: quando os filtros são redesenhados, o campo é outro.
  const aoDigitar = (evento) => {
    const campo = evento.target;
    clearTimeout(espera);
    espera = setTimeout(() => {
      if (!campo.isConnected) return;
      const valor = String(campo.value || '').slice(0, 60);
      if (valor === f.busca) return;
      const tinha = temFiltro(f);
      f = definirFiltrosDaLista(obraId, { busca: valor });
      abertos(obraId).delete('busca');
      redesenhar({ comFiltros: false });
      // O botão "Limpar filtros" aparece ou some sem trocar o campo de busca.
      if (tinha !== temFiltro(f)) trocarBotaoLimpar();
    }, 180);
  };
  function trocarBotaoLimpar() {
    const area = raiz.querySelector('[data-filtros]');
    if (!area) return;
    const atual = area.querySelector('[data-acao=limpar]');
    if (temFiltro(f) && !atual) area.insertAdjacentHTML('beforeend', botao({ rotulo: 'Limpar filtros', acao: 'limpar', tipo: 'texto', icone: 'fechar' }).toString());
    if (!temFiltro(f) && atual) atual.remove();
  }
  if (caixaDeBusca) caixaDeBusca.addEventListener('input', aoDigitar);
  ctx.aoSair(() => clearTimeout(espera));

  ctx.acoes({
    filtro: (el) => {
      const mudanca = { [el.name]: el.value };
      // Trocar o local apaga a etapa escolhida, se ela é de outro local.
      if (el.name === 'local' && f.etapa && el.value && mapaDeEtapas.get(f.etapa)?.local !== el.value) mudanca.etapa = '';
      f = definirFiltrosDaLista(obraId, mudanca);
      abertos(obraId).delete('busca');
      redesenhar({ comFiltros: true });
      const caixa = raiz.querySelector('input[name=busca]');
      if (caixa) caixa.addEventListener('input', aoDigitar);
      const mesmo = raiz.querySelector(`select[name=${el.name}]`);
      if (mesmo) mesmo.focus({ preventScroll: true });
    },
    buscar: (el) => {
      clearTimeout(espera);
      f = definirFiltrosDaLista(obraId, { busca: String(el.value || '').slice(0, 60) });
      abertos(obraId).delete('busca');
      redesenhar();
      trocarBotaoLimpar();
    },
    limpar: () => {
      f = definirFiltrosDaLista(obraId, {}, { limpar: true });
      abertos(obraId).delete('busca');
      redesenhar({ comFiltros: true });
      const caixa = raiz.querySelector('input[name=busca]');
      if (caixa) caixa.addEventListener('input', aoDigitar);
    },
    'abrir-grupo': (el) => {
      const chave = el.dataset.grupo;
      const grupo = el.closest('details');
      if (!grupo) return;
      // O clique chega antes de o grupo abrir ou fechar: "open" ainda é o estado de antes.
      if (grupo.open) {
        abertos(obraId).delete(chave);
        return;
      }
      abertos(obraId).set(chave, LINHAS_POR_VEZ);
      const doGrupo = itens.filter((i) => (mapaDeEtapas.has(i.etapa) ? i.etapa : 'sem-etapa') === chave);
      const corpo = grupo.querySelector('[data-corpo]');
      if (corpo) corpo.innerHTML = corpoDoGrupo(chave, doGrupo, ctxLinha).toString();
    },
    'mais-linhas': (el) => {
      const chave = el.dataset.grupo;
      const atual = abertos(obraId).get(chave) || LINHAS_POR_VEZ;
      abertos(obraId).set(chave, atual + LINHAS_POR_VEZ);
      if (chave === 'busca') {
        redesenhar();
        return;
      }
      const grupo = raiz.querySelector(`details[data-grupo="${CSS.escape(chave)}"]`);
      const corpo = grupo && grupo.querySelector('[data-corpo]');
      const doGrupo = itens.filter((i) => (mapaDeEtapas.has(i.etapa) ? i.etapa : 'sem-etapa') === chave);
      if (corpo) corpo.innerHTML = corpoDoGrupo(chave, doGrupo, ctxLinha).toString();
    },
  });
}

// ───────────────────────── detalhe do item ─────────────────────────

function camadasDePreco(item, obra, contexto, real) {
  const daTabela = contexto?.tabela?.[item.codigo];
  const { preco, origem } = precoDoItem(item, contexto);
  const { valor } = valorDoItem(item, contexto);
  const exemplo = obraUsaExemplo(obra) ? selo('exemplo') : '';
  const semTabela = !contexto?.mes;
  const fator = contexto?.multiplicadores?.[item.categoria || 'material'] ?? 1;
  const padrao = rotulo('padrao', obra.padrao);
  // A escolha da conversa "Detalhar a obra" que mexe no preço deste item (piso melhor, peça a mais): a mesma conta de
  // precoDoItem, numa linha entre o padrão e o preço do item (junção do MVP, etapa A2, pedido 2 da frente Detalhar).
  const daEscolha = item.fatorDaEscolha ? multiplicadorDaEscolha(item.fatorDaEscolha, fator) : 1;

  let mercado;
  if (origem === 'tabela') {
    mercado = html`
      ${linhaValor(`Tabela de ${mes(contexto.mes)}`, `${dinheiro(Math.round(Number(daTabela.preco)))} / ${item.unidade || 'un'}`, exemplo)}
      ${fator !== 1 ? linhaValor(`Padrão ${padrao}`, `× ${formatarQuantidade(fator, 2)}`) : ''}
      ${daEscolha !== 1 ? html`<div data-fator-da-escolha>${linhaValor('Escolha do "Detalhar a obra"', `× ${formatarQuantidade(daEscolha, 2)}`)}</div>` : ''}
      ${linhaValor('Preço do item', `${dinheiro(preco)} / ${item.unidade || 'un'}`, exemplo)}`;
  } else {
    mercado = html`
      <p class="forte" data-sem-preco-de-referencia>sem preço de referência</p>
      <p class="mudo pequeno">${semTabela ? 'Esta obra não tem tabela de preços: vale o preço que alguém da obra informar, como foi digitado.' : 'O código deste item não está na tabela de preços.'}</p>
      ${origem === 'informado' ? linhaValor('Preço informado', `${dinheiro(preco)} / ${item.unidade || 'un'}`) : ''}`;
  }

  const orcamento = valor === null
    ? html`<p class="mudo" data-fora-do-total>Fora do total: falta o preço.</p>`
    : html`${linhaValor(`${formatarQuantidade(Number(item.quantidade) || 0)} ${item.unidade || ''} × ${dinheiro(preco)}`, dinheiro(valor), origem === 'tabela' ? exemplo : etiqueta('informado'))}`;

  const pago = real.porItem[item.id] ?? 0;
  const comprado = real.quantidadePorItem[item.id] ?? 0;
  const custo = html`
    ${linhaValor('Comprado até agora', pago > 0 ? dinheiro(pago) : 'nada registrado')}
    ${comprado > 0 ? linhaValor('Quantidade comprada', qtd(comprado, item.unidade)) : ''}
    <p class="mudo pequeno">Compra registrada não muda o orçamento: aparece ao lado, na planilha.</p>`;

  return html`<div class="obra-camadas" data-camadas-de-preco>
    <section class="obra-camada" data-camada="mercado"><p class="rotulo">1. Preço de mercado</p>${mercado}</section>
    <section class="obra-camada" data-camada="orcamento"><p class="rotulo">2. Orçamento do item</p>${orcamento}</section>
    <section class="obra-camada" data-camada="custo-real"><p class="rotulo">3. Custo real</p>${custo}</section>
  </div>`;
}

function revisoesDoItem(item, revisoes) {
  return revisoes
    .filter((r) => r.situacao === 'aprovada' && (r.mudancas || []).some((m) => m.item === item.id))
    .sort((a, b) => String(a.decididaEm || a.criadoEm || '').localeCompare(String(b.decididaEm || b.criadoEm || '')))
    .map((r) => {
      const m = r.mudancas.find((x) => x.item === item.id);
      let oQue = rotulo('tipoDeMudanca', m.tipo);
      if (r.tipo === 'estimativa') oQue = 'entrou na estimativa do app';
      else if (m.tipo === 'altera' && m.de && m.para && m.de.quantidade !== m.para.quantidade) {
        oQue = `quantidade de ${formatarQuantidade(Number(m.de.quantidade) || 0)} para ${formatarQuantidade(Number(m.para.quantidade) || 0)}`;
      }
      return { titulo: `${nomeDaRevisao(r)} · ${oQue}`, sub: [r.autorNome, data(r.decididaEm || r.criadoEm)].filter(Boolean).join(' · '), selos: r.simulado ? selo('simulado') : '' };
    });
}

export async function renderItem(ctx, obraId, itemId) {
  ctx.observar(['itens', 'revisoes', 'compras', 'obras']);
  const { obra } = ctx;
  const item = await dados.ler('itens', itemId);
  if (!item || item.removido || item.obra !== obraId) {
    ctx.mostrar(naoEncontrado(obraId));
    return;
  }
  const lido = await lerDaObra(obra, { revisoes: true, compras: true });
  const { contexto, mapaDeEtapas, mapaDeLocais, revisoes, compras } = lido;
  const vePrecos = ctx.pode('verPrecos');
  const etapa = mapaDeEtapas.get(item.etapa);
  const local = mapaDeLocais.get(item.local) || (etapa ? mapaDeLocais.get(etapa.local) : null);
  const ativo = itemAtivo(item);
  const estimado = item.origem !== 'confirmado';
  const podeAjustar = ativo && estimado && ctx.pode('ajustarQuantidade');
  const origemDoPreco = precoDoItem(item, contexto).origem;
  const podeInformar = vePrecos && ativo && origemDoPreco !== 'tabela' && ctx.pode('informarPreco');
  const comprado = quantidadeComprada(compras)[item.id] ?? 0;
  const detalhe = resumoDoDetalhe(item.detalhe);
  const historico = revisoesDoItem(item, revisoes || []);
  const projetos = obra.pacote === true ? await dados.listar('projetos', { obra: obraId }) : [];
  const pranchas = pranchasDoItem(item, projetos);
  const pedir = ativo && podePedir(ctx);

  const precos = !vePrecos ? '' : cartao({
    titulo: 'Preço em três camadas',
    selos: seloDePreco(obra),
    conteudo: html`${camadasDePreco(item, obra, contexto, custoReal({ compras, itens: lido.itens }))}
      ${podeInformar ? html`<div class="acoes">${botao({ rotulo: origemDoPreco === 'informado' ? 'Trocar o preço informado' : 'Informar preço', acao: 'informar-preco', icone: 'moeda', largo: true })}</div>` : ''}`,
  });

  const quantidadeCartao = cartao({
    titulo: 'Quantidade',
    selos: seloDaOrigem(item),
    conteudo: html`
      <p class="numero-grande" data-quantidade-do-item>${qtd(Number(item.quantidade) || 0, item.unidade)}</p>
      ${linhaValor('Origem', item.origem === 'confirmado' ? `confirmado por ${item.confirmadoPor || 'profissional'}` : 'estimado')}
      ${comprado > 0 ? linhaValor('Já comprado', qtd(comprado, item.unidade)) : ''}
      ${!ativo ? nota({ tipo: 'alerta', texto: 'Este item foi retirado da lista por uma revisão.' }) : ''}
      ${estimado && ativo && obra.pacote !== true ? html`<p class="mudo pequeno">${SELO_REFERENCIA}.</p>` : ''}
      ${!estimado ? nota({ tipo: 'info', texto: 'Item confirmado só muda por nova revisão de profissional.' }) : ''}
      ${podeAjustar ? html`<div class="acoes">${botao({ rotulo: 'Ajustar quantidade', acao: 'ajustar', icone: 'lapis', tipo: 'secundario', largo: true })}</div>
        <p class="mudo pequeno">O ajuste vale na hora, fica nas revisões como "ajuste" e o item continua "estimado".</p>` : ''}`,
  });

  const onde = cartao({
    titulo: 'Onde entra',
    conteudo: html`
      ${linhaValor('Local', local ? `${local.nome}${local.tipo ? ` (${rotuloDoTipoDeLocal(local.tipo)})` : ''}` : 'toda a obra')}
      ${linhaValor('Etapa', etapa ? (etapa.nome || 'Etapa') : 'sem etapa')}
      ${linhaValor('Categoria', rotulo('categoria', item.categoria) || 'material')}
      ${item.disciplina ? linhaValor('Disciplina', rotulo('disciplina', item.disciplina)) : ''}
      ${item.codigo ? linhaValor('Código', item.codigo) : ''}
      ${item.grupo ? linhaValor('Grupo', item.grupo) : ''}
      ${item.observacao ? html`<p class="obra-observacao" data-observacao><span class="mudo">Observação: </span>${item.observacao}</p>` : ''}
      ${detalhe ? html`<p class="obra-observacao" data-detalhe-do-item><span class="mudo">Desenho da peça: </span>${detalhe}</p>` : ''}
      ${etapa && etapa.estrutural ? nota({ tipo: 'alerta', titulo: 'Estrutura:', texto: `${AVISO_ESTRUTURAL}.` }) : ''}
      ${pranchas.length || projetos.some((p) => !p.removido) ? html`<div class="acoes" data-projeto-do-item>
        ${pranchas.length
          ? pranchas.map((p) => botao({ rotulo: `Ver no projeto ${p.codigo}`, href: `#${rotaDaObra(obraId, `projeto-${p.id}`)}`, icone: 'documento', tipo: 'texto', dados: { projeto: p.id } }))
          : botao({ rotulo: 'Ver os projetos da obra', href: `#${rotaDaObra(obraId, 'projetos')}`, icone: 'documento', tipo: 'texto' })}
      </div>` : ''}`,
  });

  // dados técnicos do catálogo: só explicação, nenhuma conta muda
  const sobre = await cartaoDosDadosTecnicos(item, { jaAvisouEstrutura: Boolean(etapa && etapa.estrutural) });

  ctx.mostrar(html`
    <header class="obra-topo-da-tela">
      ${figuraDoMaterial(item, { grande: true })}
      <h2 class="obra-nome-do-item" data-nome-do-item>${item.descricao || item.codigo || 'Item sem nome'}</h2>
      <div class="selos">${selosDoItem(item)}</div>
    </header>
    ${quantidadeCartao}
    ${precos}
    ${onde}
    ${sobre}
    ${historico.length ? secao('Revisões deste item', lista(historico)) : ''}
    ${botao({ rotulo: 'Voltar para a lista', href: `#${rotaDaObra(obraId, 'lista')}`, tipo: 'texto', icone: 'voltar' })}
    ${pedir ? acaoPrincipal(botao({ rotulo: 'Pedir este item', href: `#${rotaDaObra(obraId, `pedir-${item.id}`)}`, icone: 'carrinho', largo: true, dados: { pedir: item.id } })) : ''}`);

  ctx.acoes({
    ajustar: async () => {
      const resposta = await perguntar({
        titulo: 'Ajustar quantidade',
        texto: `${item.descricao || 'Item'}: hoje ${qtd(Number(item.quantidade) || 0, item.unidade)}. O ajuste vale na hora e o item continua "estimado".`,
        rotulo: `Quantidade nova${item.unidade ? ` (${item.unidade})` : ''}`,
        valor: formatarQuantidade(Number(item.quantidade) || 0).replace(/\./g, ''),
        modo: 'decimal',
        sim: 'Salvar o ajuste',
      });
      if (resposta === null) return;
      const nova = lerQuantidade(resposta);
      if (nova === null) {
        aviso('Escreva a quantidade só com números. Exemplo: 12,5', { tipo: 'erro' });
        return;
      }
      const r = await ajustarQuantidade({ obra, itemId, quantidade: nova });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso('Quantidade ajustada. O item continua "estimado".', { tipo: 'ok' });
      ctx.atualizar();
    },
    'informar-preco': async () => {
      const atual = typeof item.precoInformado === 'number' ? formatarValor(item.precoInformado) : '';
      const resposta = await perguntar({
        titulo: 'Informar preço',
        texto: `${item.descricao || 'Item'}. O preço vale como você digitar e o orçamento passa a contar ${formatarQuantidade(Number(item.quantidade) || 0)} ${item.unidade || ''} × esse preço.`,
        rotulo: `Preço por ${item.unidade || 'unidade'} (R$)`,
        valor: atual,
        modo: 'decimal',
        exemplo: '35,90',
        sim: 'Salvar o preço',
      });
      if (resposta === null) return;
      const centavos = paraCentavos(resposta);
      if (centavos === null || centavos <= 0) {
        aviso('Informe um preço maior que zero. Exemplo: 35,90', { tipo: 'erro' });
        return;
      }
      const r = await informarPreco({ obra, itemId, centavos });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      aviso('Preço informado. O orçamento já conta com ele.', { tipo: 'ok' });
      ctx.atualizar();
    },
  });
}
