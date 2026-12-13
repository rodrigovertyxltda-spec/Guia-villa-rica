// As ferramentas rápidas da tela inicial (pedido do dono, 12/12/2026: "quem usa o básico fica na tela inicial e faz as
// coisas simples ali; quem quer mais entra nas telas detalhadas"). Um bloco só, entre o cartão da obra e os atalhos,
// com duas abas pequenas:
// - Calcular: o tipo e a medida; a faixa de custo sai na hora, numa linha, com os 2 ou 3 materiais que mais pesam, pela
//   mesma conta da calculadora (js/nucleo/calculadora.js, calcularFaixa). Todas as obras da calculadora inteira, em
//   grupos (pedido do dono, 12/12/2026: "Aqui tem que ter todas as obras: galpão, piscina, tudo"): a lista e a medida
//   de cada tipo saem dos modelos (js/nucleo/conta-rapida.js). "Ver detalhado" abre a calculadora inteira já no mesmo
//   tipo e com a medida (e, dali, o "Detalhar a obra").
// - Planta: quartos e banheiros (a área é a da conta de casa, ou 70 m²); um desenho pequeno dos cômodos, pela regra das plantas (js/nucleo/planta.js),
//   sem medida, sem nome e sem arquivo. É o mesmo estudo que a tela da planta mostra de graça; a planta completa
//   continua cobrando os Tijolos do app na tela dela ("Abrir a planta completa" só leva até lá). "Anexar planta" abre o
//   seletor do aparelho e leva ao levantamento pela planta (js/telas/levantamento.js).
// Nada aqui grava na obra nem gasta Tijolos do app. O que a pessoa escreve fica só nesta visita.

import * as bases from '../../bases.js';
import * as precos from '../../servicos/precos.js';
import * as tempo from '../../tempo.js';
import { gruposRapidos, tiposRapidos, entradaRapida, contaRapida, medidaServe } from '../../nucleo/conta-rapida.js';
import { gerarPlantas, entradaDaObra, plantaSeAplica } from '../../nucleo/planta.js';
import { formatarQuantidade } from '../../nucleo/dinheiro.js';
import { html, icone } from '../../ui.js';
import { referenciaDoPerfil, guardarEntrada } from './calculadora.js';
import { anexarPlanta } from '../levantamento.js';

/** O tipo que a conta rápida mostra primeiro (a casa). */
const TIPO_INICIAL = 'casa-terrea';

/** Os limites dos contadores da planta (os mesmos campos do modelo da casa). */
const QUARTOS = Object.freeze({ minimo: 1, maximo: 5 });
const BANHEIROS = Object.freeze({ minimo: 1, maximo: 4 });
const TIPO_DA_PLANTA = 'casa-terrea';

// O que a pessoa escolheu nesta visita (a tela inicial se redesenha sozinha: as escolhas ficam).
const estado = { aba: 'calcular', tipo: TIPO_INICIAL, medida: '', quartos: 2, banheiros: 1 };

/** Lê o número que a pessoa escreveu ("70", "12,5"); null quando não é número positivo. */
export function lerMedida(texto) {
  const limpo = String(texto ?? '').trim().replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(limpo)) return null;
  const n = Number(limpo);
  return n > 0 ? n : null;
}

/** "R$ 182 mil" (de 10 mil para cima) ou "R$ 9.800": a faixa numa linha curta. */
export function reaisCurtos(centavos) {
  const reais = Math.round(Number(centavos) / 100);
  if (!Number.isFinite(reais) || reais < 0) return '';
  if (reais >= 1000000) return `R$ ${formatarQuantidade(Math.round(reais / 10000) / 100)} mi`;
  if (reais >= 10000) return `R$ ${Math.round(reais / 1000)} mil`;
  return `R$ ${reais.toLocaleString('pt-BR')}`;
}

/** O nome curto de um material ("Cimento CP-II, saco de 50 kg" → "Cimento CP-II"). */
export function nomeCurto(descricao) {
  const texto = String(descricao || '').split(/\s*[,(;–]|\s-\s/)[0].trim();
  return texto.length > 22 ? `${texto.slice(0, 21).trim()}…` : texto;
}

/** O tipo escolhido nesta visita (ou a casa, ou o primeiro). */
function tipoDaVez(tipos) {
  return tipos.find((x) => x.tipo === estado.tipo) || tipos.find((x) => x.tipo === TIPO_INICIAL) || tipos[0] || null;
}

/** O nome da medida para o leitor de tela: "Área construída, em m²". */
function nomeDaMedida(t) {
  return t ? `${t.rotuloDaMedida}, em ${t.unidade === 'un' ? 'unidades' : t.unidade}` : 'Medida';
}

/** A dica com a caixa vazia. */
function dicaVazia(t) {
  return t && !t.soArea ? `${t.rotuloDaMedida}: ponha o número e veja o preço na hora.` : 'Ponha a medida e veja o preço na hora.';
}

/**
 * O bloco (as duas abas). comPlanta: a aba da planta aparece (a pessoa pode abrir a planta, ou ainda não tem obra).
 * modelos: os modelos de obra (a lista de tipos sai deles).
 */
export function htmlDasFerramentas({ comPlanta = true, modelos = [] } = {}) {
  if (!comPlanta) estado.aba = 'calcular';
  const grupos = gruposRapidos(modelos);
  const t = tipoDaVez(grupos.flatMap((g) => g.tipos));
  if (t) estado.tipo = t.tipo;
  const naPlanta = estado.aba === 'planta';
  const aba = (id, rotulo) => html`<button class="rapido-aba" type="button" role="tab" id="rapido-aba-${id}" aria-controls="rapido-${id}" aria-selected="${estado.aba === id ? 'true' : 'false'}" tabindex="${estado.aba === id ? '0' : '-1'}" data-acao="rapido-aba" data-aba="${id}">${rotulo}</button>`;
  const contador = (campo, rotulo, valor, limites) => html`<span class="rapido-contador" data-rapido-contador="${campo}">
      <button class="rapido-mais-menos" type="button" data-acao="rapido-contar" data-campo="${campo}" data-passo="-1" aria-label="Menos ${rotulo.toLowerCase()}"${valor <= limites.minimo ? html` disabled` : ''}>−</button>
      <span class="rapido-conta" aria-live="polite"><strong data-rapido-valor="${campo}">${String(valor)}</strong> <span data-rapido-nome="${campo}">${nomeDoContador(campo, valor)}</span></span>
      <button class="rapido-mais-menos" type="button" data-acao="rapido-contar" data-campo="${campo}" data-passo="1" aria-label="Mais ${rotulo.toLowerCase()}"${valor >= limites.maximo ? html` disabled` : ''}>+</button>
    </span>`;
  const links = html`<span class="rapido-links">
      <button class="rapido-link" type="button" data-acao="rapido-detalhado" data-rapido-link="calcular"${naPlanta ? html` hidden` : ''}>Ver detalhado ${icone('avancar')}</button>
      ${comPlanta ? html`<button class="rapido-link" type="button" data-acao="rapido-planta-completa" data-rapido-link="planta"${naPlanta ? '' : html` hidden`}>Planta completa ${icone('avancar')}</button>` : ''}
    </span>`;
  return html`<section class="rapido" data-ferramentas-rapidas aria-label="Contas rápidas">
    <div class="rapido-topo">
      ${comPlanta ? html`<div class="rapido-abas" role="tablist" aria-label="Calcular ou planta">${aba('calcular', 'Calcular')}${aba('planta', 'Planta')}</div>` : html`<h2 class="rapido-titulo">Quanto custa?</h2>`}
      ${links}
    </div>
    <div class="rapido-painel" id="rapido-calcular"${comPlanta ? html` role="tabpanel" aria-labelledby="rapido-aba-calcular"` : ''} data-rapido-calcular${naPlanta ? html` hidden` : ''}>
      <div class="rapido-linha">
        <label class="so-leitor" for="rapido-tipo">Tipo de obra</label>
        <select class="entrada rapido-tipo" id="rapido-tipo" data-rapido-tipo>
          ${grupos.map((g) => html`<optgroup label="${g.grupo}">${g.tipos.map((x) => html`<option value="${x.tipo}"${t && x.tipo === t.tipo ? html` selected` : ''}>${x.rotulo}</option>`)}</optgroup>`)}
        </select>
        <span class="rapido-medida">
          <label class="so-leitor" for="rapido-medida" data-rapido-rotulo>${nomeDaMedida(t)}</label>
          <input class="entrada rapido-numero" id="rapido-medida" type="text" inputmode="decimal" autocomplete="off" maxlength="7" placeholder="${t ? t.inicial : ''}" value="${estado.medida}" title="${t ? t.rotuloDaMedida : ''}" data-rapido-medida>
          <span class="rapido-unidade" data-rapido-unidade aria-hidden="true">${t ? t.unidade : ''}</span>
        </span>
      </div>
      <p class="rapido-resultado" data-rapido-resultado aria-live="polite"><span class="rapido-dica">${dicaVazia(t)}</span></p>
    </div>
    ${comPlanta ? html`<div class="rapido-painel rapido-planta" id="rapido-planta" role="tabpanel" aria-labelledby="rapido-aba-planta" data-rapido-planta${naPlanta ? '' : html` hidden`}>
      <div class="rapido-contadores">
        ${contador('quartos', 'quartos', estado.quartos, QUARTOS)}
        ${contador('banheiros', 'banheiros', estado.banheiros, BANHEIROS)}
      </div>
      <span class="rapido-planta-lado">
        <span class="rapido-croqui-caixa"><span class="rapido-croqui" data-rapido-croqui role="img" aria-label="Desenho pequeno dos cômodos"></span><span class="rapido-croqui-area" data-rapido-area-da-planta>${formatarQuantidade(areaDaPlanta())} m²</span></span>
        <button class="rapido-anexar" type="button" data-acao="rapido-anexar-planta">${icone('clipe')}<span>Anexar planta</span></button>
      </span>
    </div>` : ''}
  </section>`;
}

/** "1 quarto", "2 quartos". */
function nomeDoContador(campo, n) {
  if (campo === 'banheiros') return n === 1 ? 'banheiro' : 'banheiros';
  return n === 1 ? 'quarto' : 'quartos';
}

/** A área do desenho: a medida da conta quando ela é de casa; senão, 70 m². */
function areaDaPlanta() {
  return (estado.tipo === TIPO_INICIAL && lerMedida(estado.medida)) || 70;
}

/**
 * O desenho pequeno da planta: só os retângulos dos cômodos do térreo, na cor da zona, sem medida e sem nome (o
 * estudo da tela da planta, sem nada que sirva de projeto). '' quando a regra não desenha com estas medidas.
 */
export function croquiDaPlanta(opcao) {
  const pav = opcao && Array.isArray(opcao.pavimentos) ? opcao.pavimentos[0] : null;
  if (!pav || !(pav.largura > 0) || !(pav.comprimento > 0)) return '';
  const W = pav.largura;
  const L = pav.comprimento;
  const borda = Math.max(W, L) / 40;
  const zona = (c) => (['social', 'intima', 'servico'].includes(c.zona) ? c.zona : 'outra');
  const ret = (pav.comodos || []).filter((c) => c.largura > 0 && c.comprimento > 0)
    .map((c) => `<rect class="croqui-rapido-${zona(c)}" x="${Math.round(c.x)}" y="${Math.round(c.y)}" width="${Math.round(c.largura)}" height="${Math.round(c.comprimento)}"/>`).join('');
  return `<svg viewBox="${-borda} ${-borda} ${W + 2 * borda} ${L + 2 * borda}" width="88" height="88" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false"><rect class="croqui-rapido-casa" x="0" y="0" width="${W}" height="${L}" stroke-width="${borda}"/>${ret}</svg>`;
}

/**
 * Liga o bloco: as abas, a conta na hora (com um pequeno atraso enquanto a pessoa digita), os contadores e o desenho.
 * @param {object} ctx o ctx da tela inicial
 * @param {{modelos: object[], abrirDetalhado: () => void, abrirPlanta: () => void}} o
 *   abrirDetalhado: a tela inicial abre a calculadora inteira (a entrada já guardada); abrirPlanta: a planta da obra
 *   atual (ou o começo da obra, sem obra)
 */
export function ligarFerramentas(ctx, { modelos, abrirDetalhado, abrirPlanta }) {
  const raiz = ctx.raiz.querySelector('[data-ferramentas-rapidas]');
  if (!raiz) return {};
  const modeloDe = (tipo) => (Array.isArray(modelos) ? modelos.find((m) => m && m.tipo === tipo) : null) || null;
  const tipos = tiposRapidos(modelos);
  let vez = 0;
  let espera = null;
  const resultado = raiz.querySelector('[data-rapido-resultado]');
  const mostrar = (conteudo) => {
    if (resultado && resultado.isConnected) resultado.innerHTML = conteudo.toString();
  };
  async function contar() {
    const minhaVez = ++vez;
    const t = tipoDaVez(tipos);
    const medida = lerMedida(estado.medida);
    if (!estado.medida.trim() || !t) {
      mostrar(html`<span class="rapido-dica">${dicaVazia(t)}</span>`);
      return;
    }
    if (!medida) {
      mostrar(html`<span class="rapido-dica">Use só algarismos, como 70 ou 12,5.</span>`);
      return;
    }
    const modelo = modeloDe(t.tipo);
    if (!modelo) {
      mostrar(html`<span class="rapido-dica">Este tipo de obra não veio agora. Tente "Ver detalhado".</span>`);
      return;
    }
    try {
      const [composicoes, referencias, mesDaTabela, tabela, banco, refs] = await Promise.all([
        bases.composicoes(), bases.referencias().catch(() => null), precos.mesAtual(), precos.tabelaInteira(), bases.detalhesOuNada(), referenciaDoPerfil(),
      ]);
      const contexto = await bases.contextoDaObra({ padrao: 'medio', tabelaPrecos: { regiao: tabela.regiao, mes: mesDaTabela } });
      if (minhaVez !== vez) return;
      const r = contaRapida(t, estado.medida, {
        modelo, composicoes, contexto, referencias, detalhes: banco, hoje: tempo.diaLocal(), agora: tempo.agora(), referencia: refs,
      });
      if (minhaVez !== vez) return;
      if (!r.ok) {
        mostrar(html`<span class="rapido-dica">${r.texto}</span>`);
        return;
      }
      const materiais = (r.principais || []).slice(0, 3).map((m) => nomeCurto(m.descricao)).filter(Boolean);
      const origem = r.referencia && r.referencia.uf ? `referência ${r.referencia.uf}` : '';
      // Fora da área (o comprimento do muro, a largura do portão, os chuveiros): a linha de baixo diz qual medida foi.
      const qual = t.soArea ? '' : `${t.rotuloDaMedida}: ${formatarQuantidade(medida)}${t.unidade === 'un' ? '' : ` ${t.unidade}`}`;
      const embaixo = [qual, materiais.length ? `Mais pesam: ${materiais.join(' · ')}` : ''].filter(Boolean).join(' · ');
      mostrar(html`<span class="rapido-faixa" data-rapido-faixa="${r.faixa.minimo}-${r.faixa.maximo}"><strong>${reaisCurtos(r.faixa.minimo)} a ${reaisCurtos(r.faixa.maximo)}</strong> <span class="selo selo-estimado" data-selo="estimado">estimativa</span>${origem ? html` <span class="rapido-origem">${origem}</span>` : ''}</span>
        <span class="rapido-materiais" data-rapido-materiais>${embaixo}</span>`);
    } catch (erro) {
      console.warn('A conta rápida não saiu agora:', erro && erro.message ? erro.message : erro);
      if (minhaVez === vez) mostrar(html`<span class="rapido-dica">A conta não saiu agora. Tente "Ver detalhado".</span>`);
    }
  }
  const contarDepois = (ms = 250) => {
    clearTimeout(espera);
    espera = setTimeout(contar, ms);
  };

  let vezDaPlanta = 0;
  let esperaDaPlanta = null;
  const desenhar = () => {
    const caixa = raiz.querySelector('[data-rapido-croqui]');
    if (!caixa) return;
    const minhaVez = ++vezDaPlanta;
    const area = Math.max(30, Math.min(400, areaDaPlanta()));
    const legenda = raiz.querySelector('[data-rapido-area-da-planta]');
    if (legenda) legenda.textContent = `${formatarQuantidade(area)} m²`;
    const modelo = modeloDe(TIPO_DA_PLANTA);
    if (!modelo || !plantaSeAplica(TIPO_DA_PLANTA)) {
      caixa.innerHTML = '';
      return;
    }
    try {
      const entrada = entradaDaObra({ tipo: TIPO_DA_PLANTA, area, parametros: { area, quartos: estado.quartos, banheiros: estado.banheiros } }, modelo);
      const r = gerarPlantas(entrada);
      if (minhaVez !== vezDaPlanta || !caixa.isConnected) return;
      const svg = r.opcoes.length ? croquiDaPlanta(r.opcoes[0]) : '';
      caixa.innerHTML = svg || '<span class="rapido-croqui-vazio">Não cabe</span>';
      caixa.setAttribute('aria-label', svg
        ? `Desenho pequeno dos cômodos: ${estado.quartos} ${estado.quartos === 1 ? 'quarto' : 'quartos'}, ${estado.banheiros} ${estado.banheiros === 1 ? 'banheiro' : 'banheiros'}, ${formatarQuantidade(area)} m²`
        : (r.avisos[0] || 'Com estas medidas o app não desenha a planta.'));
      caixa.dataset.rapidoComodos = String(svg ? r.opcoes[0].pavimentos[0].comodos.length : 0);
    } catch {
      caixa.innerHTML = '';
    }
  };
  const desenharDepois = (ms = 180) => {
    clearTimeout(esperaDaPlanta);
    esperaDaPlanta = setTimeout(desenhar, ms);
  };

  raiz.addEventListener('input', (evento) => {
    const el = evento.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLSelectElement)) return;
    if (el.hasAttribute('data-rapido-medida')) {
      estado.medida = el.value.slice(0, 7);
      contarDepois();
      if (estado.tipo === TIPO_INICIAL) desenharDepois(400);
    }
  });
  raiz.addEventListener('change', (evento) => {
    const el = evento.target;
    if (!(el instanceof HTMLSelectElement) || !el.hasAttribute('data-rapido-tipo')) return;
    const antes = tipoDaVez(tipos);
    const t = tipos.find((x) => x.tipo === el.value) || tipoDaVez(tipos);
    if (!t) return;
    estado.tipo = t.tipo;
    const unidade = raiz.querySelector('[data-rapido-unidade]');
    if (unidade) unidade.textContent = t.unidade;
    const rotulo = raiz.querySelector('[data-rapido-rotulo]');
    if (rotulo) rotulo.textContent = nomeDaMedida(t);
    const campo = raiz.querySelector('[data-rapido-medida]');
    // A medida fica quando é da mesma espécie e cabe no tipo novo (120 m² da casa no sobrado); senão, vem o número
    // inicial do tipo novo (3 m no portão, 1 chuveiro) e o preço sai na hora.
    const mesma = antes && antes.campo === t.campo && antes.unidade === t.unidade && medidaServe(t, lerMedida(estado.medida));
    if (!mesma) estado.medida = t.inicial;
    if (campo) {
      campo.placeholder = t.inicial;
      campo.title = t.rotuloDaMedida;
      campo.value = estado.medida;
    }
    contarDepois(0);
  });
  if (estado.medida) contar();
  if (estado.aba === 'planta') desenhar();

  return {
    'rapido-aba': (el) => {
      const qual = el.dataset.aba === 'planta' ? 'planta' : 'calcular';
      estado.aba = qual;
      for (const b of raiz.querySelectorAll('[data-acao=rapido-aba]')) {
        const sim = b.dataset.aba === qual;
        b.setAttribute('aria-selected', sim ? 'true' : 'false');
        b.tabIndex = sim ? 0 : -1;
      }
      const calc = raiz.querySelector('[data-rapido-calcular]');
      const planta = raiz.querySelector('[data-rapido-planta]');
      if (calc) calc.hidden = qual !== 'calcular';
      if (planta) planta.hidden = qual !== 'planta';
      for (const l of raiz.querySelectorAll('[data-rapido-link]')) l.hidden = l.dataset.rapidoLink !== qual;
      if (qual === 'planta') desenhar();
    },
    'rapido-contar': (el) => {
      const campo = el.dataset.campo === 'banheiros' ? 'banheiros' : 'quartos';
      const limites = campo === 'banheiros' ? BANHEIROS : QUARTOS;
      estado[campo] = Math.max(limites.minimo, Math.min(limites.maximo, estado[campo] + (Number(el.dataset.passo) > 0 ? 1 : -1)));
      const caixa = el.closest('[data-rapido-contador]');
      if (caixa) {
        caixa.querySelector('[data-rapido-valor]').textContent = String(estado[campo]);
        caixa.querySelector('[data-rapido-nome]').textContent = nomeDoContador(campo, estado[campo]);
        const [menos, mais] = caixa.querySelectorAll('[data-acao=rapido-contar]');
        menos.disabled = estado[campo] <= limites.minimo;
        mais.disabled = estado[campo] >= limites.maximo;
        if (el.disabled) (el === menos ? mais : menos).focus();
      }
      desenharDepois(60);
    },
    'rapido-detalhado': () => {
      const t = tipoDaVez(tipos);
      if (t) {
        const medida = lerMedida(estado.medida);
        guardarEntrada(entradaRapida(t, medida ? formatarQuantidade(medida) : ''));
      }
      abrirDetalhado();
    },
    'rapido-planta-completa': () => abrirPlanta(),
    // Levantamento pela planta: o seletor do aparelho abre direto do toque; com o arquivo, a tela 'levantamento' lê.
    'rapido-anexar-planta': () => anexarPlanta((rota) => ctx.ir(rota)),
  };
}

/** Só para os testes: volta as escolhas ao começo. */
export function esquecerFerramentas() {
  Object.assign(estado, { aba: 'calcular', tipo: TIPO_INICIAL, medida: '', quartos: 2, banheiros: 1 });
}
