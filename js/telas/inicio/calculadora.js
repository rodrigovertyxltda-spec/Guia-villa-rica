// Calculadora "Quanto custa a sua obra?" no alto da tela inicial (decisão do dono, 06/12/2026).
// A conta fica em js/nucleo/calculadora.js (pura); aqui, o formulário, os toques e o que vem de fora: os modelos, as
// composições, a tabela de preços do mês e o padrão (o mesmo contexto de obras.criarObra).
// Calcular é de graça: nada é gravado nas obras e nenhum Tijolo do app sai. Só a última conta fica neste aparelho
// (chave local "goi-calculadora", da conta que entrou). "Criar a obra com o orçamento completo" leva à mesma tela de
// conferência de hoje (nova-obra), já preenchida, e quem gasta é ela (a mesma porta 'estimativa').
// A barra de baixo preenche a calculadora quando o texto descreve uma obra (evento 'goi-preencher-calculadora') e a
// conta já sai (com a dúvida "terreno ou construção?", depois da resposta).
// Texto de fora (a frase da barra, o que a IA leu) entra como texto, nunca como HTML.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as precos from '../../servicos/precos.js';
import * as tempo from '../../tempo.js';
import * as obras from '../../obras.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import { NOME } from '../../marca.js';
import {
  atalhosDeTipo, atalhoDoTipo, formaDoModelo, limparEntrada, areaNaHora, calcularFaixa, resumoParaMandar,
  entendidoDaCalculadora, fraseDaCalculadora, entradaDaLeitura, extrasDoModelo, PADROES_DA_CALCULADORA,
} from '../../nucleo/calculadora.js';
import { formatarQuantidade } from '../../nucleo/dinheiro.js';
import { html, botao, nota, dinheiro, tijolosComIcone } from '../../ui.js';
import { mostrarParaCopiar } from '../../compartilhar.js';

const CHAVE = 'calculadora';
const TIPO_INICIAL = 'casa-terrea';

/** O nome do evento que a barra de baixo manda para a calculadora. */
export const EVENTO_DE_PREENCHER = 'goi-preencher-calculadora';

/** A última conta desta conta neste aparelho (ou a calculadora vazia). */
export function entradaGuardada(modelos) {
  const guardado = dados.local.ler(CHAVE);
  const entrada = guardado && guardado.conta === sessao.contaAtivaId() ? limparEntrada(guardado.entrada) : limparEntrada({});
  if (!modelos.some((m) => m.tipo === entrada.tipo)) entrada.tipo = modelos.some((m) => m.tipo === TIPO_INICIAL) ? TIPO_INICIAL : (modelos[0] ? modelos[0].tipo : '');
  return entrada;
}

function guardar(entrada) {
  dados.local.gravar(CHAVE, { conta: sessao.contaAtivaId(), entrada: limparEntrada(entrada) });
}

function idDoCampo(campo) {
  return `calc-${campo.replace(/[^a-zA-Z]/g, '')}`;
}

function entradaDeNumero(campo, rotulo, valor, o = {}) {
  const id = idDoCampo(campo);
  return html`<div class="calc-campo${o.classe ? ` ${o.classe}` : ''}">
    <label class="calc-rotulo" for="${id}">${rotulo}</label>
    <input class="entrada calc-numero" id="${id}" name="v-${campo}" type="text" inputmode="decimal" autocomplete="off" maxlength="12" value="${valor || ''}" data-calc-valor="${campo}"${o.dica ? html` placeholder="${o.dica}"` : ''}>
  </div>`;
}

function contador(def, rotulo, valor) {
  const atual = Number.isFinite(Number(valor)) && String(valor).trim() !== '' ? Math.round(Number(valor)) : Number(def.padrao) || Number(def.minimo) || 0;
  return html`<div class="calc-contador" data-calc-contador="${def.campo}">
    <span class="calc-contador-nome" id="${idDoCampo(def.campo)}-nome">${rotulo}</span>
    <button class="calc-passo" type="button" data-acao="calc-menos" data-campo="${def.campo}" aria-label="Menos ${rotulo.toLocaleLowerCase('pt-BR')}"${atual <= def.minimo ? html` disabled` : ''}>−</button>
    <output class="calc-contador-valor" aria-labelledby="${idDoCampo(def.campo)}-nome" data-calc-conta="${def.campo}">${String(atual)}</output>
    <button class="calc-passo" type="button" data-acao="calc-mais" data-campo="${def.campo}" aria-label="Mais ${rotulo.toLocaleLowerCase('pt-BR')}"${atual >= def.maximo ? html` disabled` : ''}>+</button>
  </div>`;
}

function textoDaArea(area, forma) {
  if (!area) return '';
  const m2 = `${formatarQuantidade(area, 2)} m²`;
  return forma && forma.andares ? `Área construída: ${m2}` : `= ${m2}`;
}

/** O miolo da calculadora (tipo, medidas, quartos, padrão, terreno): redesenhado quando o tipo muda. */
function miolo(entrada, modelos) {
  const modelo = modelos.find((m) => m.tipo === entrada.tipo) || null;
  const forma = formaDoModelo(modelo);
  const atalhos = atalhosDeTipo(modelos);
  const atalho = modelo ? atalhoDoTipo(modelo.tipo, modelos) : null;
  const v = entrada.valores;
  const escolhaDoTipo = atalho && atalho.tipos.length > 1 ? html`<div class="calc-campo" data-calc-subtipo-caixa>
      <label class="calc-rotulo" for="calc-subtipo">${atalho.chave === 'reforma' ? 'Reforma de quê?' : 'Qual obra?'}</label>
      <select class="entrada" id="calc-subtipo" name="calc-subtipo" data-calc-subtipo>
        ${atalho.tipos.map((t) => html`<option value="${t.tipo}"${t.tipo === entrada.tipo ? html` selected` : ''}>${t.nome}</option>`)}
      </select>
    </div>` : '';
  let medidas = '';
  if (forma && forma.lados) {
    const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
    medidas = entrada.soArea
      ? html`${entradaDeNumero(forma.lados.area, `${defs.get(forma.lados.area)?.rotulo || 'Área'} (m²)`, v[forma.lados.area])}`
      : html`<div class="calc-lados">
          ${entradaDeNumero(forma.lados.largura, 'Largura (m)', v[forma.lados.largura], { classe: 'calc-lado' })}
          <span class="calc-vezes" aria-hidden="true">×</span>
          ${entradaDeNumero(forma.lados.comprimento, 'Comprimento (m)', v[forma.lados.comprimento], { classe: 'calc-lado' })}
        </div>
        <p class="calc-area" data-calc-area aria-live="polite">${textoDaArea(areaNaHora(entrada, modelo), forma)}</p>`;
    medidas = html`${medidas}<button class="calc-link" type="button" data-acao="calc-so-area" aria-pressed="${entrada.soArea ? 'true' : 'false'}">${entrada.soArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>`;
  }
  const campos = forma ? forma.campos.map((def) => entradaDeNumero(def.campo, `${def.rotulo}${def.unidade ? ` (${def.unidade})` : ''}`, v[def.campo])) : [];
  const contadores = forma ? [
    forma.quartos ? contador(forma.quartos, 'Quartos', v.quartos) : '',
    forma.banheiros ? contador(forma.banheiros, 'Banheiros', v.banheiros) : '',
    forma.andares ? contador(forma.andares, 'Andares', v[forma.andares.campo]) : '',
  ].filter(Boolean) : [];
  const terreno = forma && forma.terreno ? html`<div class="calc-terreno">
      <label class="campo campo-marca calc-marca"><input type="checkbox" name="calc-com-terreno" data-calc-com-terreno${entrada.comTerreno ? html` checked` : ''}><span>Tenho a medida do terreno</span></label>
      ${entrada.comTerreno ? html`<div class="calc-lados" data-calc-terreno>
        ${entradaDeNumero(forma.terreno.largura, 'Terreno: largura (m)', v[forma.terreno.largura], { classe: 'calc-lado' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero(forma.terreno.comprimento, 'Terreno: comprimento (m)', v[forma.terreno.comprimento], { classe: 'calc-lado' })}
      </div>` : ''}
    </div>` : '';
  const extras = extrasDoModelo(entrada, modelo);
  const curto = (rotulo) => rotulo.replace(/\s*\(.*$/, '').toLocaleLowerCase('pt-BR');
  const linhaDosExtras = extras.length ? html`<p class="calc-extras" data-calc-extras>Da sua frase também: ${extras.map((x) => (typeof x.valor === 'boolean' ? `${curto(x.rotulo)}${x.valor ? '' : ' (não)'}` : `${curto(x.rotulo)} ${formatarQuantidade(x.valor)}`)).join('; ')}.</p>` : '';
  return html`<div class="calc-tipos" role="group" aria-label="Tipo de obra" data-calc-tipos>
      ${atalhos.map((a) => html`<button class="calc-chip" type="button" data-acao="calc-tipo" data-chave="${a.chave}" aria-pressed="${atalho && atalho.chave === a.chave ? 'true' : 'false'}">${a.rotulo}</button>`)}
    </div>
    ${escolhaDoTipo}
    <div class="calc-medidas" role="group" aria-label="Medidas">${medidas}${campos}</div>
    ${contadores.length ? html`<div class="calc-contadores">${contadores}</div>` : ''}
    <div class="calc-padroes" role="group" aria-label="Padrão de acabamento">
      <span class="calc-rotulo">Padrão</span>
      ${PADROES_DA_CALCULADORA.map((p) => html`<button class="calc-chip calc-padrao" type="button" data-acao="calc-padrao" data-valor="${p.valor}" aria-pressed="${entrada.padrao === p.valor ? 'true' : 'false'}">${p.rotulo}</button>`)}
    </div>
    ${terreno}
    ${linhaDosExtras}`;
}

/**
 * A calculadora inteira (no alto da tela inicial, na cor da marca).
 * @param {object} entrada limparEntrada
 * @param {object[]} modelos
 */
export function htmlDaCalculadora(entrada, modelos) {
  return html`<section class="calc" data-calculadora aria-labelledby="calc-titulo">
    <h2 class="calc-titulo" id="calc-titulo">Quanto custa a sua obra?</h2>
    <form class="calc-form" data-calc-form data-acao="calc-enviar" novalidate>
      <div data-calc-miolo>${miolo(entrada, modelos)}</div>
      <div data-calc-duvida></div>
      <div class="calc-acoes" data-acao-principal>${botao({ rotulo: 'Calcular', acao: 'calc-calcular', icone: 'certo', largo: true, dados: { principal: '' } })}</div>
    </form>
    <div class="calc-resultado" data-calc-resultado aria-live="polite"></div>
  </section>`;
}

/** O texto da área usada no resultado. */
function linhaDaArea(r) {
  if (r.area) return `Área usada: ${formatarQuantidade(r.area, 2)} m²`;
  return r.detalhes && r.detalhes.length ? `Medidas usadas: ${r.detalhes.join(', ')}` : '';
}

function textoDoCusto(det) {
  if (det.usoDoPlano) return html`<span>incluído no plano</span>`;
  if (det.custo > 0) return tijolosComIcone(det.custo);
  return html`<span>sem custo</span>`;
}

function htmlDoResultado(r, det) {
  if (!r.ok) return html`<div data-calc-erro="${r.motivo}">${nota({ tipo: 'alerta', texto: r.texto })}</div>`;
  const avisos = [...(r.avisos || []).map((a) => a.texto), ...(r.avisoDoCusto ? [r.avisoDoCusto.texto] : [])];
  return html`<div class="calc-saida" data-calc-saida>
    <p class="calc-faixa" data-calc-faixa>Fica entre <strong data-calc-minimo="${r.faixa.minimo}">${dinheiro(r.faixa.minimo)}</strong> e <strong data-calc-maximo="${r.faixa.maximo}">${dinheiro(r.faixa.maximo)}</strong></p>
    ${r.porM2 ? html`<p class="calc-por-m2" data-calc-por-m2>uns ${dinheiro(r.porM2)} por m²</p>` : ''}
    <p class="calc-area-usada" data-calc-area-usada>${linhaDaArea(r)}</p>
    ${avisos.length ? html`<div class="calc-avisos" data-calc-avisos>${avisos.map((t) => html`<p class="calc-aviso">${t}</p>`)}</div>` : ''}
    <p class="calc-linha" data-calc-linha>${r.linha}</p>
    <p class="calc-custo" data-calc-custo>Criar a obra com o orçamento completo: ${textoDoCusto(det)}</p>
    ${det.ok ? '' : html`<p class="calc-custo-falta" data-calc-sem-saldo>${det.texto}</p>`}
    <div class="calc-botoes">
      ${botao({ rotulo: 'Criar a obra com o orçamento completo', acao: 'calc-criar', icone: 'obra', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Mandar no WhatsApp', acao: 'calc-whatsapp', icone: 'compartilhar', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Limpar', acao: 'calc-limpar', icone: 'lixeira', tipo: 'texto', largo: true })}
    </div>
  </div>`;
}

/** Lê o formulário para a entrada (o que a pessoa digitou fica como texto; a conta lê depois). */
function lerDaTela(raiz, entrada) {
  const nova = { ...entrada, valores: { ...entrada.valores } };
  for (const el of raiz.querySelectorAll('[data-calc-valor]')) nova.valores[el.dataset.calcValor] = el.value;
  for (const el of raiz.querySelectorAll('[data-calc-conta]')) nova.valores[el.dataset.calcConta] = el.textContent.trim();
  const marca = raiz.querySelector('[data-calc-com-terreno]');
  if (marca) nova.comTerreno = marca.checked;
  return limparEntrada(nova);
}

/**
 * Manda o resumo: o compartilhar do aparelho quando tem (a pessoa escolhe o WhatsApp); senão, ou quando ele falha, o
 * texto para copiar (js/compartilhar.js). O link do WhatsApp com número fica só em js/whatsapp.js: aqui não há número.
 */
async function mandarResumo(texto) {
  const nav = globalThis.navigator;
  let podeCompartilhar = false;
  try {
    podeCompartilhar = Boolean(nav) && typeof nav.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare({ text: texto }));
  } catch {
    podeCompartilhar = false;
  }
  if (podeCompartilhar) {
    try {
      await nav.share({ text: texto });
      return 'compartilhado';
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return 'cancelado';
      mostrarParaCopiar({ titulo: 'Mandar no WhatsApp', explica: 'Não deu para abrir o compartilhamento. Copie o texto e mande pelo WhatsApp.', texto });
      return 'copiar';
    }
  }
  mostrarParaCopiar({ titulo: 'Mandar no WhatsApp', explica: 'Este aparelho não abre o compartilhamento por aqui. Copie o texto e mande pelo WhatsApp.', texto });
  return 'copiar';
}

/**
 * Liga a calculadora: os toques, a área na hora, a conta, "Criar a obra", WhatsApp, "Limpar" e o preenchimento pela
 * barra de baixo.
 * @param {object} ctx contexto da tela inicial
 * @param {{modelos: object[], entrada: object}} o
 */
export function ligarCalculadora(ctx, { modelos, entrada: inicial }) {
  const secao = ctx.raiz.querySelector('[data-calculadora]');
  if (!secao) return;
  let entrada = inicial;
  let resultado = null;
  let duvida = null; // { texto, opcoes, reler }
  // A frase que veio da barra (e o que a IA leu dela): enquanto a pessoa não muda nada na calculadora, "Criar a obra"
  // leva a frase para a conferência, como antes ("Você escreveu", "Lido da sua frase").
  let daFrase = null; // { frase, entendido, respostas, entrada }
  const modeloAgora = () => modelos.find((m) => m.tipo === entrada.tipo) || null;
  const saida = () => secao.querySelector('[data-calc-resultado]');
  const limparSaida = () => {
    resultado = null;
    saida().replaceChildren();
  };
  const desenharMiolo = () => {
    secao.querySelector('[data-calc-miolo]').innerHTML = miolo(entrada, modelos).toString();
  };
  const desenharDuvida = () => {
    const caixa = secao.querySelector('[data-calc-duvida]');
    caixa.innerHTML = duvida ? html`<div class="calc-duvida" data-duvida-da-calculadora>
      <p class="forte" data-pergunta-da-duvida>${duvida.texto}</p>
      <p class="calc-linha">O terreno não entra na área construída.</p>
      <div class="calc-botoes">${duvida.opcoes.map((op) => botao({ rotulo: op.rotulo, acao: 'calc-duvida', tipo: 'secundario', largo: true, dados: { valor: op.valor } }))}</div>
    </div>`.toString() : '';
  };
  const mudou = () => {
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    const area = secao.querySelector('[data-calc-area]');
    if (area) area.textContent = textoDaArea(areaNaHora(entrada, modeloAgora()), formaDoModelo(modeloAgora()));
    if (resultado) limparSaida();
  };
  secao.addEventListener('input', (evento) => {
    if (evento.target instanceof HTMLInputElement) mudou();
  });
  secao.addEventListener('change', (evento) => {
    const el = evento.target;
    if (el instanceof HTMLSelectElement && el.hasAttribute('data-calc-subtipo')) {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), tipo: el.value, soArea: false, extras: undefined });
      guardar(entrada);
      desenharMiolo();
      limparSaida();
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-com-terreno')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      desenharMiolo();
      const foco = el.checked ? secao.querySelector('[data-calc-terreno] input') : secao.querySelector('[data-calc-com-terreno]');
      if (foco) foco.focus();
      if (resultado) limparSaida();
    }
  });

  /** A conta (de graça: nada gravado nas obras, nenhum Tijolo do app sai). */
  async function calcular() {
    const botaoDeCalcular = secao.querySelector('[data-acao=calc-calcular]');
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    const modelo = modeloAgora();
    if (botaoDeCalcular) botaoDeCalcular.disabled = true;
    try {
      const [composicoes, referencias, mes, tabela, foraDaObra] = await Promise.all([
        bases.composicoes(), bases.referencias().catch(() => null), precos.mesAtual(), precos.tabelaInteira(), permissoes.contexto(null),
      ]);
      const contexto = await bases.contextoDaObra({ padrao: entrada.padrao, tabelaPrecos: { regiao: tabela.regiao, mes } });
      resultado = calcularFaixa(entrada, { modelo, composicoes, contexto, referencias, hoje: tempo.diaLocal(), agora: tempo.agora() });
      if (!secao.isConnected) return;
      saida().innerHTML = htmlDoResultado(resultado, foraDaObra.detalhe('estimativa')).toString();
      if (!resultado.ok) {
        const campo = (resultado.campos || [])[0];
        const alvo = campo ? secao.querySelector(`[data-calc-valor="${campo}"]`) : null;
        if (alvo) alvo.focus();
        return;
      }
      saida().scrollIntoView({ block: 'nearest' });
    } finally {
      if (botaoDeCalcular) botaoDeCalcular.disabled = false;
    }
  }

  const passo = (el, quanto) => {
    const campo = el.dataset.campo;
    const def = (modeloAgora()?.campos || []).find((c) => c.campo === campo);
    const caixa = secao.querySelector(`[data-calc-conta="${campo}"]`);
    if (!def || !caixa) return;
    const atual = Number(caixa.textContent) || 0;
    const novo = Math.min(def.maximo, Math.max(def.minimo, atual + quanto));
    caixa.textContent = String(novo);
    const pai = caixa.closest('[data-calc-contador]');
    pai.querySelector('[data-acao=calc-menos]').disabled = novo <= def.minimo;
    pai.querySelector('[data-acao=calc-mais]').disabled = novo >= def.maximo;
    mudou();
  };

  ctx.acoes({
    // Enter num campo: o mesmo que tocar em "Calcular".
    'calc-enviar': (form) => {
      const calcular = form.querySelector('[data-acao=calc-calcular]');
      if (calcular && !calcular.disabled) calcular.click();
    },
    'calc-tipo': (el) => {
      const atalho = atalhosDeTipo(modelos).find((a) => a.chave === el.dataset.chave);
      if (!atalho) return;
      const tipo = atalho.tipos.some((t) => t.tipo === entrada.tipo) ? entrada.tipo : atalho.tipos[0].tipo;
      const lida = lerDaTela(secao, entrada);
      entrada = limparEntrada({ ...lida, tipo, soArea: false, extras: tipo === lida.tipo ? lida.extras : undefined });
      duvida = null;
      guardar(entrada);
      desenharMiolo();
      desenharDuvida();
      limparSaida();
      const ligado = secao.querySelector(`[data-acao=calc-tipo][data-chave="${atalho.chave}"]`);
      if (ligado) ligado.focus();
    },
    'calc-so-area': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), soArea: !entrada.soArea });
      guardar(entrada);
      desenharMiolo();
      limparSaida();
      const foco = secao.querySelector('[data-calc-valor]');
      if (foco) foco.focus();
    },
    'calc-menos': (el) => passo(el, -1),
    'calc-mais': (el) => passo(el, 1),
    'calc-padrao': (el) => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), padrao: el.dataset.valor });
      for (const b of secao.querySelectorAll('[data-acao=calc-padrao]')) b.setAttribute('aria-pressed', b.dataset.valor === entrada.padrao ? 'true' : 'false');
      guardar(entrada);
      if (resultado) limparSaida();
    },
    'calc-duvida': async (el) => {
      if (!duvida || typeof duvida.reler !== 'function') return;
      const valor = el.dataset.valor;
      if (valor !== 'terreno' && valor !== 'construcao') return;
      const leitura = await duvida.reler({ terrenoOuConstrucao: valor });
      const frase = daFrase ? { ...daFrase, respostas: { ...daFrase.respostas, terrenoOuConstrucao: valor } } : null;
      preencher(leitura, duvida.reler, frase);
    },
    'calc-calcular': () => calcular(),
    'calc-criar': () => {
      const modelo = modeloAgora();
      if (!modelo || !resultado || !resultado.ok) return;
      entrada = lerDaTela(secao, entrada);
      const mesmaDaFrase = daFrase && JSON.stringify(limparEntrada(entrada)) === JSON.stringify(daFrase.entrada);
      if (mesmaDaFrase) {
        // A frase da barra, sem mudança na calculadora: a conferência lê a frase (ou o que a IA leu dela), como antes.
        obras.guardarRascunho({ frase: daFrase.frase, respostas: daFrase.respostas, ...(daFrase.entendido ? { origem: 'ia', entendido: daFrase.entendido } : {}) });
      } else {
        obras.guardarRascunho({ frase: fraseDaCalculadora(entrada, modelo), origem: 'calculadora', entendido: entendidoDaCalculadora(entrada, modelo) });
      }
      ctx.ir('nova-obra');
    },
    'calc-whatsapp': async () => {
      if (!resultado || !resultado.ok) return;
      await mandarResumo(resumoParaMandar(resultado, NOME));
    },
    'calc-limpar': () => {
      entrada = limparEntrada({ tipo: entrada.tipo });
      duvida = null;
      daFrase = null;
      guardar(entrada);
      desenharMiolo();
      desenharDuvida();
      limparSaida();
    },
  });

  /**
   * Preenche com a leitura da barra e já faz a conta (de graça); com a dúvida "terreno ou construção?", a conta espera a
   * resposta. Devolve false quando a leitura não tem tipo com modelo (a barra pergunta).
   */
  function preencher(leitura, reler, frase = null) {
    const nova = entradaDaLeitura(leitura, entrada);
    if (!nova || !modelos.some((m) => m.tipo === nova.tipo)) return false;
    entrada = nova;
    const d = (leitura.duvidas || [])[0];
    duvida = d && Array.isArray(d.opcoes) ? { texto: String(d.texto || ''), opcoes: d.opcoes.map((o) => ({ valor: o.valor, rotulo: o.rotulo })), reler } : null;
    desenharMiolo();
    desenharDuvida();
    limparSaida();
    // O que está na tela agora (com os valores iniciais dos contadores) é "a frase como veio".
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    daFrase = frase && typeof frase.frase === 'string' && frase.frase.trim()
      ? { frase: frase.frase, entendido: frase.entendido || null, respostas: frase.respostas || {}, entrada: limparEntrada(entrada) }
      : null;
    secao.scrollIntoView({ block: 'start' });
    if (!duvida) calcular();
    return true;
  }

  secao.addEventListener(EVENTO_DE_PREENCHER, (evento) => {
    const d = evento.detail || {};
    const frase = typeof d.frase === 'string' ? { frase: d.frase, entendido: d.entendido || null, respostas: {} } : null;
    if (preencher(d.leitura, d.reler, frase)) evento.preventDefault();
  });
}
