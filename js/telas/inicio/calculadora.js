// Calculadora "Quanto custa a sua obra?" no alto da tela inicial (decisão do dono, 06/12/2026).
// A conta fica em js/nucleo/calculadora.js (pura); aqui, o formulário, os toques e o que vem de fora: os modelos, as
// composições, a tabela de preços do mês e o padrão (o mesmo contexto de obras.criarObra).
// Calcular é de graça: nada é gravado nas obras e nenhum Tijolo do app sai. Só a última conta fica neste aparelho
// (chave local "goi-calculadora", da conta que entrou). "Criar a obra da casa" leva à mesma tela de conferência de
// hoje (nova-obra), já preenchida, e quem gasta é ela (a mesma porta 'estimativa').
// Casa e sobrado (decisão do dono, 06/12/2026): a casa primeiro e o terreno num link "Tenho as medidas do terreno",
// que abre o bloco (conferência do Painel da obra: o Calcular e a grade cabem acima da barra); com os dois, "Sobram
// uns N m² livres no terreno. Quer que eu sugira o que fazer?" (dados/lazer.json; a área de lazer é sob pedido: começa
// em "Não construir agora" e "Criar também a área de lazer" vem desmarcado), o resultado com a casa, a área de lazer e
// o total, e o desenho do terreno em escala (SVG com o texto como texto).
// A barra de baixo preenche a calculadora quando o texto descreve uma obra ou a área de lazer (evento
// 'goi-preencher-calculadora') e a conta já sai (com a dúvida "terreno ou construção?", depois da resposta).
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
  atalhosDeTipo, atalhoDoTipo, formaDoModelo, limparEntrada, areaNaHora, avisoDaArea, calcularFaixa, resumoParaMandar,
  entendidoDaCalculadora, fraseDaCalculadora, entradaDaLeitura, extrasDoModelo, lazerForaDaConta, PADROES_DA_CALCULADORA,
  terrenoDaEntrada, planoDoLazer, custoDoLazer, faixaDoTotal, desenhoDoTerreno, itensParaEscolher, linhaDoItem, nomeDaConstrucao,
  lerLazerDaFrase, conferirLazerDaIA, entradaDoLazerLido, falaSoDoLazer, tijolosDasDuasObras, lazerParaORascunho, resumoComLazer, falaDaAreaDeLazer,
  TEXTO_DO_CROQUI, TEXTO_SEM_LAZER,
} from '../../nucleo/calculadora.js';
import { formatarQuantidade } from '../../nucleo/dinheiro.js';
import { html, botao, nota, dinheiro, tijolosComIcone, selo, icone } from '../../ui.js';
import { blocoDoTipo } from '../../nucleo/detalhes.js';
import { mostrarParaCopiar } from '../../compartilhar.js';

const CHAVE = 'calculadora';
const TIPO_INICIAL = 'casa-terrea';
// O símbolo de cada atalho de tipo (js/ui.js, cara nova de 06/12/2026).
const ICONE_DO_TIPO = Object.freeze({
  casa: 'tipoCasa', sobrado: 'tipoSobrado', piscina: 'tipoPiscina', gourmet: 'tipoGourmet', reforma: 'tipoReforma', muro: 'tipoMuro', outra: 'tipoOutra',
});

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

/**
 * Guarda a entrada da calculadora desta conta (a conversa "Detalhar a obra" guarda aqui as respostas, em
 * entrada.detalhes: ficam só neste aparelho, na chave local "goi-calculadora", e nada vira obra).
 * @param {object} entrada limparEntrada
 */
export function guardarEntrada(entrada) {
  guardar(entrada);
}

function idDoCampo(campo) {
  return `calc-${campo.replace(/[^a-zA-Z]/g, '')}`;
}

function entradaDeNumero(campo, rotulo, valor, o = {}) {
  const id = idDoCampo(campo);
  // o.soLeitor: o nome fica só para o leitor de tela (a caixa mostra a dica; o bloco diz o que é).
  return html`<div class="calc-campo${o.classe ? ` ${o.classe}` : ''}">
    <label class="calc-rotulo${o.soLeitor ? ' so-leitor' : ''}" for="${id}">${rotulo}</label>
    <input class="entrada calc-numero" id="${id}" name="v-${campo}" type="text" inputmode="decimal" autocomplete="off" maxlength="12" value="${valor || ''}" data-calc-valor="${campo}"${o.dica ? html` placeholder="${o.dica}"` : ''}>
  </div>`;
}

function contador(def, rotulo, valor) {
  const atual = Number.isFinite(Number(valor)) && String(valor).trim() !== '' ? Math.round(Number(valor)) : Number(def.padrao) || Number(def.minimo) || 0;
  // A caixa de 48 px: − e + nas pontas e, no meio, o número com o nome embaixo.
  return html`<div class="calc-contador" data-calc-contador="${def.campo}">
    <span class="calc-contador-nome" id="${idDoCampo(def.campo)}-nome">${rotulo}</span>
    <button class="calc-passo" type="button" data-acao="calc-menos" data-campo="${def.campo}" aria-label="Menos ${rotulo.toLocaleLowerCase('pt-BR')}"${atual <= def.minimo ? html` disabled` : ''}>${icone('menos')}</button>
    <output class="calc-contador-valor" aria-labelledby="${idDoCampo(def.campo)}-nome" data-calc-conta="${def.campo}">${String(atual)}</output>
    <button class="calc-passo" type="button" data-acao="calc-mais" data-campo="${def.campo}" aria-label="Mais ${rotulo.toLocaleLowerCase('pt-BR')}"${atual >= def.maximo ? html` disabled` : ''}>${icone('mais')}</button>
  </div>`;
}

function textoDaArea(area, forma, modelo) {
  if (!area) return '';
  const m2 = `${formatarQuantidade(area, 2)} m²`;
  // A área de verdade (sem o corte da faixa) e, fora da faixa, até onde a conta vai.
  const fora = modelo ? avisoDaArea(area, modelo) : '';
  return `${forma && forma.andares ? `Área construída: ${m2}` : `= ${m2}`}${fora ? ` (${fora})` : ''}`;
}

function textoDoTerreno(entrada, modelo) {
  const t = terrenoDaEntrada(entrada, modelo);
  return t && !entrada.terrenoSoArea ? `= ${formatarQuantidade(t.area, 2)} m²` : '';
}

/** O terreno já tem alguma coisa escrita (o bloco abre sozinho: valores guardados, a frase da barra). */
function terrenoPreenchido(entrada, forma) {
  const v = entrada.valores;
  const campos = [forma.terreno.largura, forma.terreno.comprimento, forma.terrenoArea, 'terrenoFundo'].filter(Boolean);
  return Boolean(entrada.terrenoSoArea || entrada.fundoDiferente || campos.some((c) => String(v[c] ?? '').trim() !== ''));
}

/**
 * Casa e sobrado: a casa primeiro e, embaixo, o terreno (decisão do dono, 06/12/2026). O terreno começa fechado num
 * link "Tenho as medidas do terreno" (conferência do Painel da obra) e abre com o toque ou quando já tem medida.
 * Área gourmet, garagem, galpão e ampliação também têm o terreno e a construção: o bloco leva o nome do tipo (junção
 * A1, 07/12/2026: antes, a área gourmet aparecia como "Casa").
 */
function blocosDaCasa(entrada, modelo, forma, o = {}) {
  const v = entrada.valores;
  const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
  // Cara nova (06/12/2026): o nome do bloco e "Sei só a área" na mesma linha; as caixas com a dica dentro
  // ("frente (m)"); a área e "O fundo é diferente" embaixo, na mesma linha. Tudo para o "Calcular" caber sem rolar.
  const terreno = entrada.terrenoSoArea
    ? html`${entradaDeNumero(forma.terrenoArea, 'Área do terreno (m²)', v[forma.terrenoArea])}`
    : html`<div class="calc-lados">
        ${entradaDeNumero(forma.terreno.largura, 'Frente (m)', v[forma.terreno.largura], { classe: 'calc-lado', soLeitor: true, dica: 'frente' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero(forma.terreno.comprimento, 'Comprimento (m)', v[forma.terreno.comprimento], { classe: 'calc-lado', soLeitor: true, dica: 'comprimento' })}
      </div>
      ${entrada.fundoDiferente ? entradaDeNumero('terrenoFundo', 'Fundo (m)', v.terrenoFundo, { classe: 'calc-fundo' }) : ''}
      <div class="calc-area-linha">
        <p class="calc-area" data-calc-area-terreno aria-live="polite">${textoDoTerreno(entrada, modelo)}</p>
        <button class="calc-link" type="button" data-acao="calc-fundo" aria-pressed="${entrada.fundoDiferente ? 'true' : 'false'}">${entrada.fundoDiferente ? 'O fundo é igual à frente' : 'O fundo é diferente da frente'}</button>
      </div>`;
  const soArea = html`<button class="calc-link" type="button" data-acao="calc-terreno-so-area" aria-pressed="${entrada.terrenoSoArea ? 'true' : 'false'}">${entrada.terrenoSoArea ? 'Tenho a frente e o comprimento' : 'Sei só a área do terreno'}</button>`;
  const casa = entrada.soArea
    ? html`${entradaDeNumero(forma.lados.area, `${defs.get(forma.lados.area)?.rotulo || 'Área'} (m²)`, v[forma.lados.area])}`
    : html`<div class="calc-lados">
        ${entradaDeNumero(forma.lados.largura, 'Largura (m)', v[forma.lados.largura], { classe: 'calc-lado', soLeitor: true, dica: 'largura' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero(forma.lados.comprimento, 'Comprimento (m)', v[forma.lados.comprimento], { classe: 'calc-lado', soLeitor: true, dica: 'comprimento' })}
      </div>
      <p class="calc-area" data-calc-area aria-live="polite">${textoDaArea(areaNaHora(entrada, modelo), forma, modelo)}</p>`;
  const blocoDaCasa = html`<div class="calc-bloco" role="group" aria-labelledby="calc-bloco-casa" data-calc-bloco="casa">
      <div class="calc-bloco-topo">
        <p class="calc-bloco-nome" id="calc-bloco-casa">${forma.moradia && forma.andares ? 'Casa (o térreo, no chão)' : nomeDaConstrucao(modelo).nome}</p>
        ${entrada.soArea ? '' : html`<span class="calc-bloco-un">em metros</span>`}
        <button class="calc-link" type="button" data-acao="calc-so-area" aria-pressed="${entrada.soArea ? 'true' : 'false'}">${entrada.soArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>
      </div>
      ${casa}
    </div>`;
  if (!o.terrenoAberto && !terrenoPreenchido(entrada, forma)) {
    return html`${blocoDaCasa}
      <button class="calc-link calc-abrir-terreno" type="button" data-acao="calc-terreno-abrir" aria-expanded="false" data-calc-terreno-fechado>${icone('mais')}<span>Tenho as medidas do terreno</span></button>`;
  }
  return html`${blocoDaCasa}
    <div class="calc-bloco" role="group" aria-labelledby="calc-bloco-terreno" data-calc-bloco="terreno">
      <div class="calc-bloco-topo">
        <p class="calc-bloco-nome" id="calc-bloco-terreno">Terreno</p>
        ${entrada.terrenoSoArea ? '' : html`<span class="calc-bloco-un">em metros</span>`}
        ${soArea}
      </div>
      ${terreno}
    </div>`;
}

/**
 * O miolo da calculadora (tipo, medidas, quartos, padrão, terreno): redesenhado quando o tipo muda.
 * @param {{terrenoAberto?: boolean}} [o] terrenoAberto: a pessoa tocou em "Tenho as medidas do terreno" (só na tela)
 */
function miolo(entrada, modelos, o = {}) {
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
  if (forma && forma.casa) {
    medidas = blocosDaCasa(entrada, modelo, forma, o);
  } else if (forma && forma.lados) {
    const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
    medidas = entrada.soArea
      ? html`${entradaDeNumero(forma.lados.area, `${defs.get(forma.lados.area)?.rotulo || 'Área'} (m²)`, v[forma.lados.area])}`
      : html`<div class="calc-lados">
          ${entradaDeNumero(forma.lados.largura, 'Largura (m)', v[forma.lados.largura], { classe: 'calc-lado' })}
          <span class="calc-vezes" aria-hidden="true">×</span>
          ${entradaDeNumero(forma.lados.comprimento, 'Comprimento (m)', v[forma.lados.comprimento], { classe: 'calc-lado' })}
        </div>
        <p class="calc-area" data-calc-area aria-live="polite">${textoDaArea(areaNaHora(entrada, modelo), forma, modelo)}</p>`;
    medidas = html`${medidas}<button class="calc-link" type="button" data-acao="calc-so-area" aria-pressed="${entrada.soArea ? 'true' : 'false'}">${entrada.soArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>`;
  }
  const campos = forma ? forma.campos.map((def) => entradaDeNumero(def.campo, `${def.rotulo}${def.unidade ? ` (${def.unidade})` : ''}`, v[def.campo])) : [];
  const contadores = forma ? [
    forma.quartos ? contador(forma.quartos, 'Quartos', v.quartos) : '',
    forma.banheiros ? contador(forma.banheiros, 'Banheiros', v.banheiros) : '',
    forma.andares ? contador(forma.andares, 'Andares', v[forma.andares.campo]) : '',
  ].filter(Boolean) : [];
  // Tipos avulsos com o bloco do terreno (o muro): como antes, "Tenho a medida do terreno".
  const terreno = forma && forma.terreno && !forma.casa ? html`<div class="calc-terreno">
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
  // A moldura mostra a sombra na borda da fila quando há mais tipos para o lado (achado da conferência da junção A2,
  // 07/12/2026: em 390 e 360 px, "Área gourmet", "Reforma", "Muro" e "Outra" ficavam fora da tela sem aviso).
  return html`<div class="calc-tipos-moldura" data-calc-tipos-moldura><div class="calc-tipos" role="group" aria-label="Tipo de obra" data-calc-tipos>
      ${atalhos.map((a) => html`<button class="calc-chip calc-tipo" type="button" data-acao="calc-tipo" data-chave="${a.chave}" aria-pressed="${atalho && atalho.chave === a.chave ? 'true' : 'false'}">${icone(ICONE_DO_TIPO[a.chave] || 'tipoOutra')}<span>${a.rotulo}</span></button>`)}
    </div></div>
    ${escolhaDoTipo}
    <div class="calc-medidas${forma && forma.casa ? ' calc-medidas-casa' : ''}" role="group" aria-label="Medidas">${medidas}${campos}</div>
    ${contadores.length ? html`<div class="calc-contadores">${contadores}</div>` : ''}
    <div class="calc-padroes" role="group" aria-label="Padrão de acabamento">
      <span class="calc-rotulo">Padrão</span>
      ${PADROES_DA_CALCULADORA.map((p) => html`<button class="calc-chip calc-padrao" type="button" data-acao="calc-padrao" data-valor="${p.valor}" aria-pressed="${entrada.padrao === p.valor ? 'true' : 'false'}">${p.rotulo}</button>`)}
    </div>
    ${terreno}
    ${linhaDosExtras}`;
}

const MODOS = Object.freeze([
  Object.freeze({ modo: 'nao', rotulo: 'Não construir agora' }),
  Object.freeze({ modo: 'sugerir', rotulo: 'Sugerir pelo padrão' }),
  Object.freeze({ modo: 'escolher', rotulo: 'Escolher eu mesmo' }),
]);

function nomesEmFrase(nomes) {
  const lista = nomes.map((n) => n.toLocaleLowerCase('pt-BR'));
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
}

/** "Sobram uns N m² livres no terreno. O que fazer com esse espaço?" (só com o terreno e a casa). */
function htmlDoResto(plano, entrada, lazer) {
  if (!plano) return '';
  if (!plano.ok) {
    if (plano.motivo === 'sem-espaco') return html`<p class="calc-lazer-nota" data-calc-sem-espaco>A casa ocupa o terreno todo: não sobra espaço livre.</p>`;
    const pedidos = entrada.lazer && Array.isArray(entrada.lazer.escolhidos) ? entrada.lazer.escolhidos : [];
    if ((plano.motivo === 'sem-terreno' || plano.motivo === 'sem-casa') && pedidos.length) {
      const nomes = itensParaEscolher(lazer).filter((i) => pedidos.includes(i.chave)).map((i) => i.nome);
      return html`<p class="calc-lazer-nota" data-calc-lazer-falta>Para a área de lazer (${nomesEmFrase(nomes)}), diga a medida do terreno e da casa.</p>`;
    }
    // A área de lazer pedida sem os itens ("quanto custa a área de lazer"): o mesmo aviso, sem a lista.
    if ((plano.motivo === 'sem-terreno' || plano.motivo === 'sem-casa') && entrada.lazer && entrada.lazer.modo === 'sugerir') {
      return html`<p class="calc-lazer-nota" data-calc-lazer-falta>Para a área de lazer, diga a medida do terreno e da casa.</p>`;
    }
    return '';
  }
  const escolher = plano.modo === 'escolher'
    ? html`<div class="calc-escolher" role="group" aria-label="O que fazer no resto do terreno" data-calc-escolher>
        ${itensParaEscolher(lazer).map((i) => html`<label class="calc-marca calc-item-marca"><input type="checkbox" data-calc-lazer-item="${i.chave}"${plano.escolhidos.includes(i.chave) ? html` checked` : ''}><span>${i.nome}</span></label>`)}
      </div>`
    : '';
  const sugestao = plano.modo === 'sugerir' && plano.itens.length
    ? html`<p class="calc-lazer-nota" data-calc-sugestao>Pelo padrão ${PADROES_DA_CALCULADORA.find((p) => p.valor === plano.padrao)?.rotulo.toLocaleLowerCase('pt-BR') || ''}: ${nomesEmFrase(plano.itens.map((i) => i.nome))}.</p>`
    : '';
  return html`<div class="calc-lazer" data-calc-lazer-caixa>
    <p class="calc-lazer-titulo" data-calc-livre="${String(Math.floor(plano.livre))}">Sobram uns ${formatarQuantidade(Math.floor(plano.livre), 0)} m² livres no terreno. Quer que eu sugira o que fazer?</p>
    <div class="calc-modos" role="group" aria-label="O resto do terreno">
      ${MODOS.map((m) => html`<button class="calc-modo" type="button" data-acao="calc-lazer-modo" data-modo="${m.modo}" aria-pressed="${plano.modo === m.modo ? 'true' : 'false'}"${m.modo === 'sugerir' && plano.sugeridos.length ? html` data-cabe` : ''}>${m.rotulo}</button>`)}
    </div>
    ${sugestao}
    ${escolher}
  </div>`;
}

/**
 * A calculadora inteira (no alto da tela inicial: o cartão com a fita da trena em cima).
 * @param {object} entrada limparEntrada
 * @param {object[]} modelos
 * @param {object|null} [lazer] dados/lazer.json (sem ele, a calculadora segue só com a casa)
 */
export function htmlDaCalculadora(entrada, modelos, lazer = null) {
  const modelo = modelos.find((m) => m.tipo === entrada.tipo) || null;
  const plano = lazer ? planoDoLazer(entrada, modelo, lazer) : null;
  return html`<section class="calc" data-calculadora aria-labelledby="calc-titulo">
    <span class="calc-trena" aria-hidden="true"></span>
    <h2 class="calc-titulo" id="calc-titulo">Quanto custa a sua obra?</h2>
    <p class="calc-sub">Ponha as medidas e veja na hora.</p>
    <form class="calc-form" data-calc-form data-acao="calc-enviar" novalidate>
      <div data-calc-miolo>${miolo(entrada, modelos)}</div>
      <div data-calc-lazer>${htmlDoResto(plano, entrada, lazer)}</div>
      <div data-calc-duvida></div>
      <div class="calc-acoes" data-acao-principal>${botao({ rotulo: 'Calcular', acao: 'calc-calcular', icone: 'certo', largo: true, envia: true, dados: { principal: '' } })}</div>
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

function textoDeTijolos(n, det) {
  if (n > 0) return tijolosComIcone(n);
  return html`<span>${det && det.usoDoPlano ? 'incluído no plano' : 'sem custo'}</span>`;
}

/** O desenho do terreno visto de cima, em escala (SVG: o texto entra como texto). */
function htmlDoCroqui(plano) {
  const d = desenhoDoTerreno(plano, { largura: 320, alturaMaxima: 420 });
  if (!d) return '';
  const pontos = d.lote.map(([x, y]) => `${x},${y}`).join(' ');
  const rotulo = (r, texto, numero) => (r.rotulo && r.rotulo.dentro
    ? html`<text class="croqui-texto" x="${String(r.x + r.w / 2)}" y="${String(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central">${texto}</text>`
    : html`<text class="croqui-texto croqui-numero" x="${String(r.x + r.w / 2)}" y="${String(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central">${String(numero)}</text>`);
  const legenda = plano.itens.map((i) => {
    const desenhado = d.itens.find((x) => x.chave === i.chave);
    const numero = desenhado && !desenhado.rotulo.dentro ? `${desenhado.numero}. ` : '';
    return html`<li data-croqui-item="${i.chave}"><span class="croqui-cor croqui-${i.cor || 'calcada'}" aria-hidden="true"></span><span>${numero}${linhaDoItem(i)}</span></li>`;
  });
  return html`<figure class="calc-croqui" data-calc-croqui>
    <svg class="croqui" viewBox="0 0 ${String(d.largura)} ${String(d.altura)}" role="img" aria-labelledby="croqui-titulo" data-escala="${String(d.escala)}" data-frente="${String(plano.terreno.frente)}" data-comprimento="${String(plano.terreno.comprimento)}">
      <title id="croqui-titulo">Desenho do terreno visto de cima: a frente embaixo, a casa na frente e a área de lazer no fundo.</title>
      <polygon class="croqui-lote${d.muro ? ' croqui-muro' : ''}" points="${pontos}" data-croqui-lote></polygon>
      ${d.contorno.map((r) => html`<rect class="croqui-${r.cor || 'calcada'}" x="${String(r.x)}" y="${String(r.y)}" width="${String(r.w)}" height="${String(r.h)}"></rect>`)}
      ${d.calcadaDaFrente ? html`<rect class="croqui-${d.calcadaDaFrente.cor || 'calcada'}" x="${String(d.calcadaDaFrente.x)}" y="${String(d.calcadaDaFrente.y)}" width="${String(d.calcadaDaFrente.w)}" height="${String(d.calcadaDaFrente.h)}" data-croqui-calcada-frente></rect>` : ''}
      <rect class="croqui-casa" x="${String(d.casa.x)}" y="${String(d.casa.y)}" width="${String(d.casa.w)}" height="${String(d.casa.h)}" data-croqui-casa data-metros-largura="${String(d.casa.metros.largura)}" data-metros-comprimento="${String(d.casa.metros.comprimento)}"></rect>
      ${rotulo(d.casa, 'Casa', '')}
      ${d.itens.map((i) => html`${i.piso ? html`<rect class="croqui-piso" x="${String(i.piso.x)}" y="${String(i.piso.y)}" width="${String(i.piso.w)}" height="${String(i.piso.h)}"></rect>` : ''}<rect class="croqui-${i.cor || 'calcada'}" x="${String(i.x)}" y="${String(i.y)}" width="${String(i.w)}" height="${String(i.h)}" data-croqui-desenho="${i.chave}" data-metros-largura="${String(i.metros.largura)}" data-metros-comprimento="${String(i.metros.comprimento)}"></rect>${rotulo(i, i.nome, i.numero)}`)}
      <text class="croqui-texto croqui-rua" x="${String(d.rua.x)}" y="${String(d.rua.y)}">${d.rua.texto}</text>
      <line class="croqui-regua" x1="${String(d.regua.x)}" y1="${String(d.regua.y)}" x2="${String(d.regua.x + d.regua.w)}" y2="${String(d.regua.y)}"></line>
      <text class="croqui-texto croqui-rua" x="${String(d.regua.x + d.regua.w / 2)}" y="${String(d.regua.y - 5)}" text-anchor="middle" data-croqui-regua="${String(d.regua.metros)}">${`${d.regua.metros} m`}</text>
    </svg>
    ${legenda.length ? html`<ul class="croqui-legenda" data-croqui-legenda>${legenda}</ul>` : ''}
    <figcaption class="croqui-linha" data-croqui-linha>${TEXTO_DO_CROQUI}</figcaption>
    ${d.suposto ? html`<p class="croqui-linha" data-croqui-suposto>Com só a área, o desenho supõe o formato. ${plano.terreno.suposto ? `Terreno de uns ${formatarQuantidade(plano.terreno.frente, 1)} × ${formatarQuantidade(plano.terreno.comprimento, 1)} m.` : ''}</p>` : ''}
  </figure>`;
}

/** A área de lazer no resultado: a faixa, os itens com o tamanho e o X de cada um, e o total. */
function htmlDoLazerNoResultado(plano, custo, r) {
  if (!plano || !plano.ok) return '';
  if (plano.modo === 'nao' || !plano.itens.length) {
    let antes = '';
    if (plano.modo !== 'nao') antes = plano.tirados.length || plano.modo === 'escolher' ? 'Nenhum item na área de lazer. ' : 'Nenhum item da área de lazer coube. ';
    return html`<p class="calc-linha" data-calc-sem-lazer>${antes}${TEXTO_SEM_LAZER}</p>`;
  }
  if (!custo || !custo.ok) return html`<div data-calc-lazer-erro>${nota({ tipo: 'alerta', texto: custo ? custo.texto : 'Não deu para calcular a área de lazer agora.' })}</div>`;
  const total = faixaDoTotal(r, custo);
  const naoCouberam = plano.naoCouberam.filter((x) => !plano.tirados.includes(x.chave));
  return html`<div class="calc-lazer-resultado" data-calc-lazer-resultado>
    <p class="calc-parte" data-calc-lazer-faixa>Área de lazer: entre <strong data-calc-lazer-minimo="${custo.faixa.minimo}">${dinheiro(custo.faixa.minimo)}</strong> e <strong data-calc-lazer-maximo="${custo.faixa.maximo}">${dinheiro(custo.faixa.maximo)}</strong></p>
    <ul class="calc-itens" data-calc-itens>
      ${custo.itens.map((i) => html`<li class="calc-item" data-calc-item="${i.chave}">
        <span class="calc-item-texto"><span class="forte">${i.nome} ${i.tamanhoTexto}</span>${i.complemento ? html`<span class="calc-item-mais">${i.complemento}</span>` : ''}</span>
        <button class="calc-tirar" type="button" data-acao="calc-tirar" data-chave="${i.chave}" aria-label="Tirar ${i.nome.toLocaleLowerCase('pt-BR')}" title="Tirar">${icone('fechar')}</button>
      </li>`)}
    </ul>
    ${naoCouberam.length ? html`<p class="calc-linha" data-calc-nao-coube>Não coube no espaço livre: ${nomesEmFrase(naoCouberam.map((x) => x.nome))}.${plano.textoDaFolga ? ` ${plano.textoDaFolga}` : ''}</p>` : ''}
    ${total ? html`<p class="calc-total" data-calc-total>Total: entre <strong data-calc-total-minimo="${total.faixa.minimo}">${dinheiro(total.faixa.minimo)}</strong> e <strong data-calc-total-maximo="${total.faixa.maximo}">${dinheiro(total.faixa.maximo)}</strong></p>` : ''}
  </div>`;
}

/** Quantos Tijolos do app o botão diz ("(20 Tijolos)"); nada quando o plano inclui ou não custa. */
function tijolosDoBotao(n) {
  return n > 0 ? ` (${formatarQuantidade(n, 0)} ${n === 1 ? 'Tijolo' : 'Tijolos'})` : '';
}

/**
 * @param {object} extra plano, custo e duas (a área de lazer); criar: o rótulo do botão de criar, com o nome da
 *   construção ("Criar a obra da casa", "Criar a obra da área gourmet"; nomeDaConstrucao); de: o nome no meio da
 *   frase ("da casa", "da área gourmet"), para "Essas medidas são da casa?"; comPerguntas: o tipo tem perguntas no
 *   banco do "Detalhar a obra" (o botão "Detalhar minha obra" aparece)
 */
function htmlDoResultado(r, det, extra = {}) {
  if (!r.ok) {
    // Só o terreno preenchido: "Essas medidas são da casa?" (um toque passa as medidas para a casa; na área gourmet,
    // na garagem... o nome do tipo, como em nomeDaConstrucao).
    const de = extra.de || 'da casa';
    // A frase falou da área de lazer ("área de lazer de 6 por 8 com piscina"): a medida é do terreno ou da área, não
    // da casa; a pergunta não aparece (achado da conferência da junção A2, 07/12/2026).
    const daCasa = r.soTerreno && !extra.falouDeLazer ? html`<div class="calc-duvida" data-calc-so-terreno>
        <p class="forte">Essas medidas são ${de}?</p>
        <div class="calc-botoes">${botao({ rotulo: `Sim, são ${de}`, acao: 'calc-terreno-para-casa', tipo: 'secundario', largo: true })}</div>
      </div>` : '';
    return html`<div data-calc-erro="${r.motivo}">${nota({ tipo: 'alerta', texto: r.texto })}${daCasa}</div>`;
  }
  const { plano, custo, duas } = extra;
  extra = { ...extra, criar: extra.criar || 'Criar a obra e ver o orçamento' };
  const comTerreno = Boolean(plano && plano.ok);
  const comLazer = Boolean(comTerreno && custo && custo.ok && plano.modo !== 'nao' && plano.itens.length);
  const respondidas = r.escolhas ? Object.keys(r.escolhas.respostas || {}).length : 0;
  const avisos = [...(r.avisos || []).map((a) => a.texto), ...(r.avisoDoCusto ? [r.avisoDoCusto.texto] : [])];
  const criarLazer = comLazer && plano.criar === true;
  const linhaDoCusto = comLazer && duas
    ? html`<p class="calc-custo" data-calc-custo>Criar a obra da casa: ${textoDeTijolos(duas.casa, det)}${criarLazer ? html`. A área de lazer, outra obra na mesma casa: ${duas.lazer > 0 ? html`mais ${tijolosComIcone(duas.lazer)}` : textoDeTijolos(0, det)}` : ''}</p>`
    : html`<p class="calc-custo" data-calc-custo>${extra.criar}: ${textoDoCusto(det)}</p>`;
  const semSaldo = !det.ok ? det.texto : (criarLazer && duas && !duas.cobre ? 'Os Tijolos do app não bastam para as duas obras. Desmarque a área de lazer para criar só a casa.' : '');
  // O botão diz o que cria e quanto custa (conferência do Painel da obra): "Criar a obra da casa (20 Tijolos)" ou
  // "Criar casa e lazer (40 Tijolos)".
  const custoDeUma = det.usoDoPlano ? 0 : Math.max(0, Math.round(Number(det.custo) || 0));
  const rotuloDeCriar = criarLazer && duas
    ? `Criar casa e lazer${tijolosDoBotao(duas.total)}`
    : `${extra.criar}${tijolosDoBotao(custoDeUma)}`;
  // A pergunta foi da mão de obra ("quanto cobrar de mão de obra num banheiro de 4 m²"): a resposta em destaque é a
  // faixa da mão de obra; a obra toda, com o material, fica embaixo (reconferência do I-4: a faixa da obra inteira não
  // responde a pergunta de uma parte; achado da conferência da junção A2, 07/12/2026: nada de beco sem saída).
  const soMaoDeObra = Boolean(extra.maoDeObra && r.maoDeObra && !comTerreno);
  const faixaToda = soMaoDeObra
    ? html`<p class="calc-faixa" data-calc-faixa data-calc-mao-de-obra><span class="calc-fica">Mão de obra: entre </span><strong class="v" data-calc-mao-minimo="${r.maoDeObra.minimo}">${dinheiro(r.maoDeObra.minimo)}</strong> e <strong class="v" data-calc-mao-maximo="${r.maoDeObra.maximo}">${dinheiro(r.maoDeObra.maximo)}</strong></p>
      <p class="calc-parte" data-calc-com-material>Com o material: entre <strong data-calc-minimo="${r.faixa.minimo}">${dinheiro(r.faixa.minimo)}</strong> e <strong data-calc-maximo="${r.faixa.maximo}">${dinheiro(r.faixa.maximo)}</strong></p>`
    : html`<p class="calc-faixa" data-calc-faixa><span class="calc-fica">${comTerreno ? 'Casa: entre ' : 'Fica entre '}</span><strong class="v" data-calc-minimo="${r.faixa.minimo}">${dinheiro(r.faixa.minimo)}</strong> e <strong class="v" data-calc-maximo="${r.faixa.maximo}">${dinheiro(r.faixa.maximo)}</strong></p>
      ${r.porM2 ? html`<p class="calc-por-m2" data-calc-por-m2>uns ${dinheiro(r.porM2)} por m²</p>` : ''}`;
  return html`<div class="calc-saida" data-calc-saida>
    ${faixaToda}
    <p class="calc-area-usada" data-calc-area-usada>${linhaDaArea(r)}</p>
    ${htmlDoLazerNoResultado(plano, custo, r)}
    ${comTerreno ? htmlDoCroqui(plano) : ''}
    ${avisos.length ? html`<div class="calc-avisos" data-calc-avisos>${avisos.map((t) => html`<p class="calc-aviso">${t}</p>`)}</div>` : ''}
    <p class="calc-linha" data-calc-linha>${r.linha} ${selo('exemplo', 'preço de exemplo')}</p>
    ${respondidas ? html`<p class="calc-linha" data-calc-com-escolhas>Com as suas respostas do "Detalhar a obra".</p>` : ''}
    ${extra.comPerguntas ? html`<div class="calc-detalhar" data-calc-detalhar>
      <p class="calc-linha">Quer o preço mais certo? Responda umas perguntas sobre a sua obra.</p>
      ${botao({ rotulo: 'Detalhar minha obra', href: '#detalhar', icone: 'balaoPergunta', tipo: 'secundario', largo: true })}
    </div>` : ''}
    ${linhaDoCusto}
    ${semSaldo ? html`<p class="calc-custo-falta" data-calc-sem-saldo>${semSaldo}</p>` : ''}
    ${comLazer ? html`<label class="campo campo-marca calc-criar-lazer"><input type="checkbox" data-calc-criar-lazer${criarLazer ? html` checked` : ''}><span>Criar também a área de lazer como outra obra na mesma casa</span></label>` : ''}
    <div class="calc-botoes">
      ${botao({ rotulo: rotuloDeCriar, acao: 'calc-criar', icone: 'pa', largo: true })}
      ${botao({ rotulo: 'Mandar no WhatsApp', acao: 'calc-whatsapp', icone: 'enviar', tipo: 'secundario', largo: true })}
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
  const itens = [...raiz.querySelectorAll('[data-calc-lazer-item]')];
  if (itens.length) nova.lazer = { ...(entrada.lazer || {}), escolhidos: itens.filter((el) => el.checked).map((el) => el.dataset.calcLazerItem) };
  const criar = raiz.querySelector('[data-calc-criar-lazer]');
  if (criar) nova.lazer = { ...(nova.lazer || {}), criar: criar.checked };
  return limparEntrada(nova);
}

/**
 * Manda o resumo: o compartilhar do aparelho quando tem (a pessoa escolhe o WhatsApp); senão, ou quando ele falha, o
 * texto para copiar (js/compartilhar.js). O link do WhatsApp com número fica só em js/whatsapp.js: aqui não há número.
 */
export async function mandarResumo(texto) {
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
 * Liga a calculadora: os toques, a área na hora, o resto do terreno, a conta, "Criar a obra", WhatsApp, "Limpar" e o
 * preenchimento pela barra de baixo.
 * @param {object} ctx contexto da tela inicial
 * @param {{modelos: object[], entrada: object, lazer?: object|null}} o
 */
export function ligarCalculadora(ctx, { modelos, entrada: inicial, lazer = null }) {
  const secao = ctx.raiz.querySelector('[data-calculadora]');
  if (!secao) return;
  let entrada = inicial;
  let terrenoAberto = false; // a pessoa tocou em "Tenho as medidas do terreno" (só nesta tela; não fica guardado)
  let resultado = null;
  let doLazer = null; // { plano, custo } da última conta
  let duvida = null; // { texto, opcoes, reler }
  // A frase que veio da barra (e o que a IA leu dela): enquanto a pessoa não muda nada na calculadora, "Criar a obra"
  // leva a frase para a conferência, como antes ("Você escreveu", "Lido da sua frase").
  let daFrase = null; // { frase, entendido, respostas, entrada }
  const modeloAgora = () => modelos.find((m) => m.tipo === entrada.tipo) || null;
  const saida = () => secao.querySelector('[data-calc-resultado]');
  const limparSaida = () => {
    resultado = null;
    doLazer = null;
    saida().replaceChildren();
  };
  // A fila dos tipos corre de lado: o tipo escolhido fica à vista depois de redesenhar (sem mexer na rolagem da tela).
  // A sombra de cada borda da fila: só quando há tipo escondido daquele lado.
  const marcarBordas = () => {
    const fila = secao.querySelector('[data-calc-tipos]');
    const moldura = fila && fila.parentElement;
    if (!fila || !moldura || !moldura.hasAttribute('data-calc-tipos-moldura')) return;
    const resto = fila.scrollWidth - fila.clientWidth - fila.scrollLeft;
    moldura.toggleAttribute('data-mais-esquerda', fila.scrollLeft > 1);
    moldura.toggleAttribute('data-mais-direita', resto > 1);
  };
  const mostrarOTipo = () => {
    const fila = secao.querySelector('[data-calc-tipos]');
    const escolhido = fila && fila.querySelector('[aria-pressed="true"]');
    if (fila && escolhido) {
      const fim = escolhido.offsetLeft + escolhido.offsetWidth;
      if (escolhido.offsetLeft < fila.scrollLeft || fim > fila.scrollLeft + fila.clientWidth) fila.scrollLeft = Math.max(0, escolhido.offsetLeft - 16);
    }
    marcarBordas();
  };
  // A rolagem da fila não sobe (captura); a largura da janela muda a conta também.
  secao.addEventListener('scroll', (evento) => {
    if (evento.target instanceof Element && evento.target.hasAttribute('data-calc-tipos')) marcarBordas();
  }, { capture: true, passive: true });
  globalThis.addEventListener('resize', marcarBordas, { passive: true });
  ctx.aoSair(() => globalThis.removeEventListener('resize', marcarBordas));
  // A letra chega depois da tela: as pílulas mudam de largura.
  if (globalThis.document && document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (secao.isConnected) marcarBordas(); }).catch(() => {});
  const desenharMiolo = () => {
    secao.querySelector('[data-calc-miolo]').innerHTML = miolo(entrada, modelos, { terrenoAberto }).toString();
    mostrarOTipo();
  };
  // O resto do terreno: aparece quando o terreno e a casa estão preenchidos (o cartão cresce aos poucos).
  let restoDesenhado = '';
  const desenharResto = (forcar = false) => {
    const caixa = secao.querySelector('[data-calc-lazer]');
    if (!caixa) return;
    const plano = lazer ? planoDoLazer(entrada, modeloAgora(), lazer) : null;
    const novo = htmlDoResto(plano, entrada, lazer).toString();
    if (!forcar && novo === restoDesenhado) return;
    restoDesenhado = novo;
    caixa.innerHTML = novo;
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
    if (area) area.textContent = textoDaArea(areaNaHora(entrada, modeloAgora()), formaDoModelo(modeloAgora()), modeloAgora());
    const doTerreno = secao.querySelector('[data-calc-area-terreno]');
    if (doTerreno) doTerreno.textContent = textoDoTerreno(entrada, modeloAgora());
    desenharResto();
    if (resultado) limparSaida();
  };
  /** Redesenha o miolo e o resto do terreno, e devolve o foco ao botão que a pessoa tocou. */
  const redesenhar = (seletorDoFoco) => {
    guardar(entrada);
    desenharMiolo();
    desenharResto(true);
    limparSaida();
    const foco = seletorDoFoco ? secao.querySelector(seletorDoFoco) : null;
    if (foco) foco.focus();
  };
  desenharResto(true);
  mostrarOTipo();
  secao.addEventListener('input', (evento) => {
    if (evento.target instanceof HTMLInputElement && evento.target.hasAttribute('data-calc-valor')) mudou();
  });
  secao.addEventListener('change', (evento) => {
    const el = evento.target;
    if (el instanceof HTMLSelectElement && el.hasAttribute('data-calc-subtipo')) {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), tipo: el.value, soArea: false, extras: undefined, detalhes: undefined });
      redesenhar('[data-calc-subtipo]');
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-com-terreno')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      desenharMiolo();
      const foco = el.checked ? secao.querySelector('[data-calc-terreno] input') : secao.querySelector('[data-calc-com-terreno]');
      if (foco) foco.focus();
      if (resultado) limparSaida();
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-lazer-item')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      // Com o resultado na tela, a conta se refaz sozinha (achado da conferência da junção A2, 07/12/2026).
      if (resultado) calcular(null, { rolar: false });
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-criar-lazer')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      // Só o texto do custo muda (uma obra ou duas): a conta é a mesma.
      if (resultado && resultado.ok) mostrarResultado(ultimaPermissao, true);
    }
  });

  let ultimaPermissao = null; // permissoes.contexto(null) da última conta
  let comPerguntas = false; // o tipo da última conta tem perguntas no banco do "Detalhar a obra"
  // A conta se refaz sozinha a cada toque no lazer: dois toques seguidos fazem duas contas, e só a última aparece.
  let vezDaConta = 0;
  function mostrarResultado(foraDaObra, manterFoco = false) {
    const plano = doLazer ? { ...doLazer.plano, criar: Boolean(entrada.lazer && entrada.lazer.criar === true) } : null;
    const duas = foraDaObra ? tijolosDasDuasObras(foraDaObra) : null;
    const { criar, de } = nomeDaConstrucao(modeloAgora());
    const lido = daFrase && daFrase.lazerLido;
    const falouDeLazer = Boolean(lido && ((Array.isArray(lido.itens) && lido.itens.length) || lido.geral === true));
    saida().innerHTML = htmlDoResultado(resultado, foraDaObra.detalhe('estimativa'), { plano, custo: doLazer && doLazer.custo, duas, criar, de, comPerguntas, maoDeObra: entrada.maoDeObra === true, falouDeLazer }).toString();
    if (manterFoco) {
      const marca = secao.querySelector('[data-calc-criar-lazer]');
      if (marca) marca.focus();
    }
  }

  /**
   * A conta (de graça: nada gravado nas obras, nenhum Tijolo do app sai).
   * @param {string|null} focoDepois o seletor que recebe o foco depois da conta
   * @param {{rolar?: boolean}} [o] rolar: false quando a conta se refaz sozinha (a tela não pula para o resultado)
   */
  async function calcular(focoDepois = null, { rolar = true } = {}) {
    const botaoDeCalcular = secao.querySelector('[data-acao=calc-calcular]');
    const pedido = secao.querySelector('[data-calc-falta-casa]');
    if (pedido) pedido.remove();
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    const modelo = modeloAgora();
    const vez = ++vezDaConta;
    if (botaoDeCalcular) botaoDeCalcular.disabled = true;
    try {
      const [composicoes, referencias, mes, tabela, foraDaObra, banco] = await Promise.all([
        bases.composicoes(), bases.referencias().catch(() => null), precos.mesAtual(), precos.tabelaInteira(), permissoes.contexto(null),
        bases.detalhesOuNada(),
      ]);
      const contexto = await bases.contextoDaObra({ padrao: entrada.padrao, tabelaPrecos: { regiao: tabela.regiao, mes } });
      if (vez !== vezDaConta) return;
      const hoje = tempo.diaLocal();
      const agora = tempo.agora();
      // As respostas do "Detalhar a obra" (entrada.detalhes) entram na conta pelo banco de perguntas.
      resultado = calcularFaixa(entrada, { modelo, composicoes, contexto, referencias, detalhes: banco, hoje, agora });
      comPerguntas = Boolean(modelo && blocoDoTipo(banco, modelo.tipo));
      doLazer = null;
      if (resultado.ok && lazer) {
        const plano = planoDoLazer(entrada, modelo, lazer);
        if (plano.ok) {
          const custo = plano.modo !== 'nao' && plano.itens.length
            ? custoDoLazer(plano, { modelos, lazer, composicoes, contexto, hoje, agora })
            : null;
          doLazer = { plano, custo };
        }
      }
      ultimaPermissao = foraDaObra;
      if (!secao.isConnected) return;
      mostrarResultado(foraDaObra);
      if (!resultado.ok) {
        const campo = (resultado.campos || [])[0];
        const alvo = campo ? secao.querySelector(`[data-calc-valor="${campo}"]`) : null;
        if (alvo) alvo.focus();
        return;
      }
      if (focoDepois) {
        const alvo = secao.querySelector(focoDepois);
        if (alvo) alvo.focus();
      }
      if (rolar) saida().scrollIntoView({ block: 'nearest' });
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
      // Outro tipo, outra conta: a pergunta da mão de obra era do tipo de antes.
      entrada = limparEntrada({ ...lida, tipo, soArea: false, extras: tipo === lida.tipo ? lida.extras : undefined, detalhes: tipo === lida.tipo ? lida.detalhes : undefined, maoDeObra: tipo === lida.tipo && lida.maoDeObra === true });
      duvida = null;
      desenharDuvida();
      redesenhar(`[data-acao=calc-tipo][data-chave="${atalho.chave}"]`);
    },
    'calc-so-area': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), soArea: !entrada.soArea });
      redesenhar('[data-acao=calc-so-area]');
    },
    'calc-fundo': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), fundoDiferente: !entrada.fundoDiferente });
      redesenhar(entrada.fundoDiferente ? '[data-calc-valor="terrenoFundo"]' : '[data-acao=calc-fundo]');
    },
    // "Tenho as medidas do terreno": abre o bloco do terreno e põe o cursor na frente.
    'calc-terreno-abrir': () => {
      terrenoAberto = true;
      entrada = lerDaTela(secao, entrada);
      redesenhar('[data-calc-bloco=terreno] input');
    },
    // "Essas medidas são da casa?" → "Sim": as medidas do terreno passam para a casa, e a conta sai.
    'calc-terreno-para-casa': () => {
      const forma = formaDoModelo(modeloAgora());
      if (!forma || !forma.casa) return;
      const lida = lerDaTela(secao, entrada);
      const valores = { ...lida.valores, [forma.lados.largura]: lida.valores[forma.terreno.largura], [forma.lados.comprimento]: lida.valores[forma.terreno.comprimento] };
      delete valores[forma.terreno.largura];
      delete valores[forma.terreno.comprimento];
      terrenoAberto = false;
      entrada = limparEntrada({ ...lida, soArea: false, valores });
      redesenhar(null);
      calcular('[data-calc-faixa]');
    },
    'calc-terreno-so-area': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), terrenoSoArea: !entrada.terrenoSoArea });
      redesenhar('[data-acao=calc-terreno-so-area]');
    },
    'calc-menos': (el) => passo(el, -1),
    'calc-mais': (el) => passo(el, 1),
    'calc-padrao': (el) => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), padrao: el.dataset.valor });
      for (const b of secao.querySelectorAll('[data-acao=calc-padrao]')) b.setAttribute('aria-pressed', b.dataset.valor === entrada.padrao ? 'true' : 'false');
      guardar(entrada);
      desenharResto();
      if (resultado) limparSaida();
    },
    // "Não construir agora", "Sugerir pelo padrão" ou "Escolher eu mesmo" (este já vem com a sugestão marcada).
    'calc-lazer-modo': (el) => {
      const modo = el.dataset.modo;
      const lida = lerDaTela(secao, entrada);
      const plano = lazer ? planoDoLazer(lida, modeloAgora(), lazer) : null;
      if (!plano || !plano.ok) return;
      const antes = lida.lazer || {};
      const novo = { ...antes, modo };
      if (modo === 'escolher' && !Array.isArray(antes.escolhidos)) novo.escolhidos = plano.sugeridos;
      entrada = limparEntrada({ ...lida, lazer: novo });
      guardar(entrada);
      desenharResto(true);
      const seletor = `[data-acao=calc-lazer-modo][data-modo="${modo}"]`;
      const foco = secao.querySelector(seletor);
      if (foco) foco.focus();
      // "Sugerir pelo padrão" e "Escolher eu mesmo" com o resultado na tela: a conta se refaz sozinha, sem apagar o
      // resultado (achado da conferência da junção A2, 07/12/2026).
      if (resultado) return calcular(seletor, { rolar: false });
      return undefined;
    },
    // O X de um item no resultado: sai da conta (na sugestão, os outros ficam do mesmo tamanho) e o total refaz.
    'calc-tirar': (el) => {
      const chave = el.dataset.chave;
      if (!doLazer || !doLazer.plano) return;
      const lida = lerDaTela(secao, entrada);
      const antes = lida.lazer || {};
      const novo = doLazer.plano.modo === 'escolher'
        ? { ...antes, modo: 'escolher', escolhidos: (antes.escolhidos || doLazer.plano.escolhidos).filter((c) => c !== chave) }
        : { ...antes, modo: doLazer.plano.modo, tirados: [...new Set([...(antes.tirados || []), chave])] };
      entrada = limparEntrada({ ...lida, lazer: novo });
      guardar(entrada);
      desenharResto(true);
      calcular('[data-calc-lazer-faixa], [data-calc-sem-lazer]');
    },
    'calc-duvida': async (el) => {
      if (!duvida || typeof duvida.reler !== 'function') return;
      const valor = el.dataset.valor;
      if (valor !== 'terreno' && valor !== 'construcao') return;
      const leitura = await duvida.reler({ terrenoOuConstrucao: valor });
      const frase = daFrase ? { ...daFrase, respostas: { ...daFrase.respostas, terrenoOuConstrucao: valor } } : null;
      preencher(leitura, duvida.reler, frase, daFrase ? daFrase.lazerLido : null, entrada.maoDeObra === true);
    },
    'calc-calcular': () => calcular(),
    'calc-criar': () => {
      const modelo = modeloAgora();
      if (!modelo || !resultado || !resultado.ok) return;
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      const plano = doLazer && doLazer.plano ? { ...doLazer.plano, criar: Boolean(entrada.lazer && entrada.lazer.criar === true) } : null;
      const doLazerNoRascunho = plano && doLazer.custo ? lazerParaORascunho(doLazer.custo, plano) : null;
      const comLazer = doLazerNoRascunho ? { lazer: doLazerNoRascunho } : {};
      // A frase da barra sem mudança nas medidas da casa: a conferência lê a frase (ou o que a IA leu dela), como antes.
      const semLazer = (e) => JSON.stringify({ ...limparEntrada(e), lazer: undefined });
      const mesmaDaFrase = daFrase && semLazer(entrada) === semLazer(daFrase.entrada);
      if (mesmaDaFrase) {
        obras.guardarRascunho({ frase: daFrase.frase, respostas: daFrase.respostas, ...(daFrase.entendido ? { origem: 'ia', entendido: daFrase.entendido } : {}), ...comLazer });
      } else {
        obras.guardarRascunho({ frase: fraseDaCalculadora(entrada, modelo), origem: 'calculadora', entendido: entendidoDaCalculadora(entrada, modelo), detalhes: entrada.detalhes, ...comLazer });
      }
      ctx.ir('nova-obra');
    },
    'calc-whatsapp': async () => {
      if (!resultado || !resultado.ok) return;
      const custo = doLazer && doLazer.plano && doLazer.plano.modo !== 'nao' ? doLazer.custo : null;
      await mandarResumo(custo && custo.ok ? resumoComLazer(resultado, custo, NOME) : resumoParaMandar(resultado, NOME));
    },
    'calc-limpar': () => {
      entrada = limparEntrada({ tipo: entrada.tipo });
      terrenoAberto = false;
      duvida = null;
      daFrase = null;
      desenharDuvida();
      redesenhar(null);
    },
  });

  /** O que a frase disse do resto do terreno: as regras do app e, quando veio, o que a IA leu (conferido). */
  function lazerDaFrase(frase, entendido) {
    if (!lazer || typeof frase !== 'string') return null;
    const lido = lerLazerDaFrase(frase, lazer);
    const daIA = entendido ? conferirLazerDaIA(entendido.lazer, frase, lazer) : null;
    if (daIA) {
      lido.itens = [...new Set([...lido.itens, ...daIA.itens])];
      lido.nada = lido.nada || (daIA.nada && !lido.itens.length);
    }
    // "quanto custa a área de lazer": sem os itens, a sugestão do padrão (junção A1, 07/12/2026).
    if (!lido.itens.length && !lido.nada && falaDaAreaDeLazer(frase)) lido.geral = true;
    return lido;
  }

  /**
   * Preenche com a leitura da barra e já faz a conta (de graça); com a dúvida "terreno ou construção?", a conta espera a
   * resposta. Sem tipo de obra, mas com a área de lazer ("quero um jardim e uma ducha"), marca os itens em "Escolher eu
   * mesmo" na casa de agora. Devolve false quando a leitura não serve (a barra pergunta).
   */
  function preencher(leitura, reler, frase = null, lazerLido = null, maoDeObra = false) {
    let nova = leitura && leitura.modelo ? entradaDaLeitura(leitura, entrada, lazerLido) : null;
    // "quanto cobrar de mão de obra num banheiro de 4 m²": o resultado mostra a parte da mão de obra.
    if (nova && maoDeObra) nova = limparEntrada({ ...nova, maoDeObra: true });
    // "Só a casa, sem área de lazer" (sem medida): a casa fica como está e só o resto do terreno muda.
    if (falaSoDoLazer(nova, entrada, lazerLido)) nova = null;
    const soLazer = !nova;
    if (soLazer) nova = entradaDoLazerLido(entrada, lazerLido, modelos);
    if (!nova || !modelos.some((m) => m.tipo === nova.tipo)) return false;
    entrada = nova;
    const d = soLazer ? null : (leitura.duvidas || [])[0];
    duvida = d && Array.isArray(d.opcoes) ? { texto: String(d.texto || ''), opcoes: d.opcoes.map((o) => ({ valor: o.valor, rotulo: o.rotulo })), reler } : null;
    desenharMiolo();
    desenharDuvida();
    desenharResto(true);
    limparSaida();
    // O que está na tela agora (com os valores iniciais dos contadores) é "a frase como veio".
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    daFrase = !soLazer && frase && typeof frase.frase === 'string' && frase.frase.trim()
      ? { frase: frase.frase, entendido: frase.entendido || null, respostas: frase.respostas || {}, entrada: limparEntrada(entrada), lazerLido }
      : null;
    secao.scrollIntoView({ block: 'start' });
    if (soLazer) {
      const plano = planoDoLazer(entrada, modeloAgora(), lazer);
      if (!plano.ok) {
        const falta = secao.querySelector('[data-calc-bloco] input');
        if (falta) falta.focus();
        return true;
      }
    }
    // Só o terreno (por exemplo, depois de "É o terreno"): em vez do erro, pede a medida da casa, com o cursor nela
    // (na área gourmet, na garagem... o nome do tipo, como em nomeDaConstrucao).
    const forma = formaDoModelo(modeloAgora());
    if (!duvida && forma && forma.casa && !areaNaHora(entrada, modeloAgora())) {
      secao.querySelector('[data-calc-duvida]').innerHTML = html`<p class="calc-linha forte" data-calc-falta-casa>Agora a medida ${nomeDaConstrucao(modeloAgora()).de}: largura e comprimento.</p>`.toString();
      const campo = secao.querySelector(`[data-calc-valor="${entrada.soArea ? forma.lados.area : forma.lados.largura}"]`);
      if (campo) campo.focus();
      return true;
    }
    // O que a frase pediu e não cabe neste tipo ("... com piscina e churrasqueira" na conta da piscina): a tela diz.
    const fora = soLazer || duvida ? [] : lazerForaDaConta(modeloAgora(), lazerLido, lazer);
    if (fora.length) {
      secao.querySelector('[data-calc-duvida]').innerHTML = html`<p class="calc-linha" data-calc-fora-da-conta>Fica fora desta conta: ${nomesEmFrase(fora)}.</p>`.toString();
    }
    if (!duvida) calcular();
    return true;
  }

  // De volta da conversa "Detalhar a obra" (com respostas): a faixa nova já aparece, sem tocar em "Calcular".
  if (entrada && entrada.detalhes) calcular();

  secao.addEventListener(EVENTO_DE_PREENCHER, (evento) => {
    const d = evento.detail || {};
    const frase = typeof d.frase === 'string' ? { frase: d.frase, entendido: d.entendido || null, respostas: {} } : null;
    const lazerLido = lazerDaFrase(d.frase, d.entendido);
    if (preencher(d.leitura, d.reler, frase, lazerLido, d.maoDeObra === true)) evento.preventDefault();
  });
}
