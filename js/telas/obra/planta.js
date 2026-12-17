// Planta da obra (Marco 5, área "planta-tela"): rota obra-<id>-planta.
//
// Decisões do dono (06/12/2026):
// - ESTUDO de graça: as 3 opções de distribuição (js/nucleo/planta.js, gerarPlantas), lado a lado em cartões pequenos
//   (em 360 px, uma por vez, com rolagem que encaixa). "Usar esta" guarda a escolha na obra (campo obra.planta).
//   As preferências (cozinha integrada, garagem na frente, suíte no fundo, espelhar) redesenham na hora. "Descrever
//   como você quer" (escrito ou falado): com a IA ligada, ia.entenderPlanta entende o pedido (só chaves conhecidas,
//   conferidas em js/nucleo/ia-validar.js) e as escolhas ficam marcadas "lido pela IA, confira"; sem IA, palavras
//   simples e a linha "Usei as regras do app.". A IA só ENTENDE: quem desenha é a regra do app.
// - PLANTA ARQUITETÔNICA: 30 Tijolos do app (ação 'projeto' da tabela), SEMPRE, cobrada UMA vez por obra pela porta
//   única (permissoes.fazerComCusto, alvo 'planta/<obra>'): trocar de opção, espelhar, mudar as medidas ou abrir de
//   novo não cobram. Liberada, todo papel que vê a obra vê o desenho completo (zoom, andares, quadro de áreas).
// - ARQUIVOS (só depois de liberada, só titular e consultor): PDF vetorial (A4 deitada, ou A3 quando precisa; escala
//   1:50, 1:75 ou 1:100, a maior que cabe, escrita no carimbo), DXF (um arquivo por andar, js/nucleo/dxf.js) e PNG
//   (o desenho no canvas, densidade 2×, fundo branco). Primeiro "Gerar", depois "Enviar ou salvar"
//   (js/compartilhar.js). Nome do arquivo: só "planta", a opção e a data.
// - O aviso do dono vai sempre junto (tela e arquivos): AVISO_DA_PLANTA.
// - Projeto do engenheiro: quando a obra tem revisão de projeto aprovada com o arquivo do profissional, o desenho
//   daqui aparece como "estudo do app (antes do projeto)".
// - Quem VÊ: todo papel que vê a obra. Quem escolhe, muda preferências, libera e gera arquivos: titular e consultor
//   (a porta confere: podeFazer e fazerComCusto).
// - Texto de fora (nome de cômodo, fala, resposta da IA) entra como texto: no SVG, escapado por planta-svg.js; no
//   PDF, como texto do jsPDF; no DXF, só ASCII (dxf.js). Nada de nome do app no desenho.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as bases from '../../bases.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as ia from '../../servicos/ia.js';
import { parteLigada } from '../../instalacao.js';
import { novidadeLigada } from '../../perfil.js';
import { temReceita } from '../../nucleo/obra-3d.js';
import { emEstimativa } from '../../nucleo/fase.js';
import { gastoJaFeito, acaoDaTabela, tijolosDoApp } from '../../nucleo/tijolos.js';
import { projetoDaObra } from '../../nucleo/revisoes.js';
import {
  AVISO_DA_PLANTA, plantaSeAplica, entradaDaObra, gerarPlantas, metros, textoDaArea, assinaturaDaOpcao,
} from '../../nucleo/planta.js';
import { svgDaPlanta, desenhoDaPorta, linhasDaEscada, pontosARever } from '../../nucleo/planta-svg.js';
import { FOGOS, fogosDaObra } from '../../nucleo/churrasqueira-fogao.js';
import { dxfDaPlanta } from '../../nucleo/dxf.js';
import { carregarJsPdf, faixaDoPdf } from '../../pdf.js';
import { ASSINATURA } from '../../marca.js';
import { entregarArquivo } from '../../compartilhar.js';
import {
  html, cru, botao, botaoIcone, cartao, nota, secao, vazio, abas, linhaValor, tijolosComIcone, etiqueta, campo, aviso,
  data as dataNaTela, dataHora as dataHoraNaTela,
} from '../../ui.js';
import { campoComVoz } from '../voz.js';
import { marcaLidoPelaIA, linhaDePrivacidade, pensandoEm } from '../ia-selo.js';
import { rotaDaObra, rotuloDeVoltarParaAObra } from './comum.js';
import { textoDoProjetoDaObra } from '../revisoes/projeto.js';
import { nomesDasPessoasDaObra } from '../compras/pedidos.js';
import { linkDosTermos } from '../termos.js';
import { blocoDosDesenhosNaPlanta } from './desenhos.js';

// ───────────────────────── constantes ─────────────────────────

/** A ação da tabela de Tijolos do app que libera a planta arquitetônica (dados/tijolos.json, "projeto"). */
export const ACAO_DA_PLANTA = 'projeto';

/**
 * A ação de papel de quem escolhe a opção, muda as preferências, guarda as medidas da planta, libera a planta completa
 * e gera os arquivos: 'cuidarPlanta' (js/nucleo/papeis.js: titular e consultor, como pede o dono).
 */
export const ACAO_DE_CUIDAR = 'cuidarPlanta';

/** Textos da tela (um lugar só). */
export const TEXTOS_DA_PLANTA = Object.freeze({
  semMedidas: 'Para desenhar a planta, informe as medidas da construção.',
  medidasMudaram: 'As medidas mudaram: veja as opções de novo.',
  medidasMudaramCompleta: 'As medidas mudaram: escolha a opção de novo para ver a planta completa.',
  regras: 'Usei as regras do app.',
  antesDoProjeto: 'estudo do app (antes do projeto)',
  escolha: 'Escolha uma das opções do estudo para ver a planta completa.',
  soQuemGere: 'Quem escolhe a opção e abre a planta completa é o titular ou o consultor.',
  umaVez: 'É cobrada uma vez nesta obra: trocar de opção, espelhar, mudar as medidas ou abrir de novo não cobra outra vez.',
  oQueTem: 'A planta completa tem paredes, portas com a abertura, janelas, cotas em metros, quadro de áreas e os arquivos em PDF, DXF e PNG.',
  aguardando: 'Aguardando o titular: a planta completa abre quando ele tiver os Tijolos do app.',
  nadaEntendido: 'Não achei no texto nada sobre a planta. Toque nas escolhas abaixo.',
  // Estimativa primeiro: o caminho da opção escolhida para o 3D (o botão [data-planta-ver-3d] do cartão da opção).
  verEm3d: 'Ver em 3D',
});

/** As preferências que viram botão (as chaves de gerarPlantas). */
export const PREFERENCIAS_DA_TELA = Object.freeze([
  Object.freeze({ chave: 'cozinhaIntegrada', rotulo: 'Cozinha integrada' }),
  Object.freeze({ chave: 'garagemNaFrente', rotulo: 'Garagem na frente' }),
  Object.freeze({ chave: 'suiteNoFundo', rotulo: 'Suíte no fundo' }),
  Object.freeze({ chave: 'espelhar', rotulo: 'Espelhar' }),
]);

const ROTULO_DA_ENTRADA = 'Entrada pelo lado';

/** O alvo do gasto: um por obra (a mesma chave nunca cobra duas vezes). */
export function alvoDaPlanta(obraId) {
  return `planta/${obraId}`;
}

/** A rota da tela. */
export function rotaDaPlanta(obraId) {
  return rotaDaObra(obraId, 'planta');
}

function tipoDaObra(obra) {
  return String((obra && (obra.tipo || (obra.parametros && obra.parametros.tipo))) || '');
}

/** A obra tem planta (o tipo tem cômodos para desenhar)? Usado pelo menu da obra. */
export function mostraPlanta(ctx) {
  return Boolean(ctx && ctx.obra) && plantaSeAplica(tipoDaObra(ctx.obra)).aplica === true;
}

// ───────────────────────── regras puras da tela (testadas no Node) ─────────────────────────

function fnv(texto) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texto.length; i += 1) {
    h ^= texto.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const positivo = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/**
 * A assinatura das medidas da obra (o que a planta usa): muda quando muda a construção, o terreno, os andares, o
 * pé-direito, as vagas ou um cômodo (tipo e área). O nome do cômodo não conta (trocar o nome não é mudar a medida).
 * @param {object} entrada entradaDaObra
 * @returns {string}
 */
export function assinaturaDaEntrada(entrada) {
  const e = entrada && typeof entrada === 'object' ? entrada : {};
  const c = e.construcao || {};
  const t = e.terreno || {};
  const partes = [e.tipo, c.largura, c.comprimento, c.area, t.largura, t.comprimento, t.area, e.andares, e.peDireito, e.vagas,
    (Array.isArray(e.comodos) ? e.comodos : []).map((x) => `${x.id}:${x.tipo}:${x.area}`).join('|')];
  return fnv(partes.map((v) => (v === null || v === undefined ? '' : String(v))).join('#'));
}

/** As medidas que a pessoa informou nesta tela (obra sem medidas da construção): {largura, comprimento} em cm. */
function medidasGuardadas(obra) {
  const m = obra && obra.planta && obra.planta.medidas;
  if (!m || !Number.isInteger(m.largura) || !Number.isInteger(m.comprimento)) return null;
  if (m.largura < 200 || m.comprimento < 200 || m.largura > 10000 || m.comprimento > 10000) return null;
  return { largura: m.largura, comprimento: m.comprimento };
}

/**
 * A entrada da planta (entradaDaObra) com o que a obra guarda: os cômodos dos locais quando algum tem área (senão,
 * os do modelo), e as medidas informadas nesta tela quando a obra não tem as da construção.
 * @param {object} obra
 * @param {object|null} modelo o modelo do tipo (bases.modelo)
 * @param {object[]} [locais]
 */
export function entradaParaPlanta(obra, modelo, locais) {
  const comArea = Array.isArray(locais) && locais.some((l) => l && !l.removido && l.tipo === 'comodo' && positivo(Number(l.area)));
  const lista = comArea ? locais : undefined;
  const m = medidasGuardadas(obra);
  if (!m) return entradaDaObra(obra, modelo || undefined, lista);
  const antes = entradaDaObra(obra, modelo || undefined, lista);
  const cons = (modelo && modelo.medidas && modelo.medidas.construcao) || { largura: 'construcaoLargura', comprimento: 'construcaoComprimento', area: 'area' };
  const p = { ...((obra && obra.parametros) || {}) };
  if (!(antes.construcao.largura && antes.construcao.comprimento)) {
    p[cons.largura] = m.largura / 100;
    p[cons.comprimento] = m.comprimento / 100;
  }
  let area = obra && obra.area;
  if (!antes.construcao.area) {
    area = Math.round(((m.largura * m.comprimento) / 10000) * Math.max(1, antes.andares || 1) * 100) / 100;
    p[cons.area || 'area'] = area;
  }
  return entradaDaObra({ ...obra, area, parametros: p }, modelo || undefined, lista);
}

/** A obra tem medida da construção para desenhar (área, ou largura e comprimento)? */
export function temMedidas(entrada) {
  const c = (entrada && entrada.construcao) || {};
  return Boolean(positivo(c.area) || (positivo(c.largura) && positivo(c.comprimento)));
}

/** Só as preferências que a tela usa: true nas de sim/não; 'lado' ou 'frente' na entrada. */
export function limparPreferencias(p) {
  const fonte = p && typeof p === 'object' ? p : {};
  const saida = {};
  for (const { chave } of PREFERENCIAS_DA_TELA) if (typeof fonte[chave] === 'boolean') saida[chave] = fonte[chave];
  if (fonte.entradaPelo === 'lado' || fonte.entradaPelo === 'frente') saida.entradaPelo = fonte.entradaPelo;
  return saida;
}

/** Liga ou desliga uma preferência (ligada = true; desligada = sem preferência). */
export function alternarPreferencia(p, chave) {
  const saida = limparPreferencias(p);
  if (chave === 'entradaPelo') {
    if (saida.entradaPelo === 'lado') delete saida.entradaPelo;
    else saida.entradaPelo = 'lado';
    return saida;
  }
  if (!PREFERENCIAS_DA_TELA.some((x) => x.chave === chave)) return saida;
  if (saida[chave] === true) delete saida[chave];
  else saida[chave] = true;
  return saida;
}

function semAcento(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * O pedido da planta pelas regras do app (sem IA): palavras simples. "cozinha americana" ou "integrada" →
 * cozinha integrada; "suíte" → suíte no fundo; "garagem" → garagem na frente; "espelhar" (espelhada, invertida,
 * ao contrário) → espelhar; "entrada pelo lado" (entrada lateral) → entrada pelo lado.
 * @param {string} texto
 * @returns {{preferencias: object, lidas: string[]}}
 */
export function preferenciasPorPalavras(texto) {
  const t = semAcento(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ');
  const preferencias = {};
  if (/\bcozinha (americana|integrada|aberta)\b|\bintegrad[ao]s?\b|\bamericana\b/.test(t)) preferencias.cozinhaIntegrada = true;
  if (/\bsuites?\b/.test(t)) preferencias.suiteNoFundo = true;
  if (/\bgarage(m|ns)\b/.test(t)) preferencias.garagemNaFrente = true;
  if (/\bespelh|\binvertid|\bao contrario\b/.test(t)) preferencias.espelhar = true;
  if (/\bentrada (pelo|pela|do|da) lado\b|\bentrada lateral\b|\bentrada de lado\b/.test(t)) preferencias.entradaPelo = 'lado';
  return { preferencias, lidas: Object.keys(preferencias) };
}

/**
 * O projeto do profissional que é o projeto da obra (a mesma regra de Projetos, das Revisões e do Resumo:
 * projetoDaObra, js/nucleo/revisoes.js): a revisão de projeto aprovada mais nova, com arquivo, de arquitetura ou
 * marcada pelo profissional como "projeto da obra"; null quando não tem. Com ele, o desenho daqui é o "estudo do app
 * (antes do projeto)".
 * @param {object[]} revisoes
 * @returns {ReturnType<typeof projetoDaObra>}
 */
export function projetoDoProfissional(revisoes) {
  return projetoDaObra((Array.isArray(revisoes) ? revisoes : []).filter((r) => r && !r.removido));
}

/** Os papéis do PDF (mm, folha deitada). */
export const PAPEIS_DO_PDF = Object.freeze({
  a4: Object.freeze({ nome: 'A4', largura: 297, altura: 210 }),
  a3: Object.freeze({ nome: 'A3', largura: 420, altura: 297 }),
});
/** As escalas, na ordem de preferência (a maior que cabe). As últimas só valem para obra grande demais. */
export const ESCALAS_DO_PDF = Object.freeze([50, 75, 100]);
const ESCALAS_GRANDES = Object.freeze([125, 150, 200, 250, 500]);

// Medidas da folha (mm).
const FOLHA = Object.freeze({ margem: 10, faixa: 8, coluna: 76, vao: 6, cotas: 18, frente: 16, rodape: 7 });

/** Quantos mm no papel tem uma medida da obra (cm) na escala 1:escala. 5 m (500 cm) a 1:50 = 100 mm. */
export function mmNoPapel(cm, escala) {
  return (Number(cm) * 10) / Number(escala);
}

/** O retângulo da folha onde vai o desenho (mm), para o papel. */
export function areaDoDesenho(papel) {
  const p = PAPEIS_DO_PDF[papel] || PAPEIS_DO_PDF.a4;
  const x = FOLHA.margem + FOLHA.cotas;
  const y = FOLHA.margem + FOLHA.faixa + FOLHA.cotas;
  const largura = p.largura - FOLHA.margem - FOLHA.coluna - FOLHA.vao - x;
  const altura = p.altura - FOLHA.margem - FOLHA.rodape - FOLHA.frente - y;
  return { x, y, largura, altura };
}

/**
 * O papel e a escala do PDF: A4 deitada primeiro, A3 só quando nenhuma escala padrão (1:50, 1:75, 1:100) cabe na A4;
 * em cada papel, a maior escala que cabe. Obra grande demais para 1:100 na A3 vai na escala seguinte que cabe.
 * @param {{largura: number, comprimento: number}[]} pavimentos medidas em cm
 * @returns {{papel: 'a4'|'a3', escala: number}}
 */
export function folhaDaPlanta(pavimentos) {
  const lista = Array.isArray(pavimentos) && pavimentos.length ? pavimentos : [{ largura: 1000, comprimento: 1000 }];
  const W = Math.max(...lista.map((p) => Number(p.largura) || 0));
  const L = Math.max(...lista.map((p) => Number(p.comprimento) || 0));
  const cabe = (papel, escala) => {
    const a = areaDoDesenho(papel);
    return mmNoPapel(W, escala) <= a.largura + 1e-9 && mmNoPapel(L, escala) <= a.altura + 1e-9;
  };
  for (const papel of ['a4', 'a3']) {
    for (const escala of ESCALAS_DO_PDF) if (cabe(papel, escala)) return { papel, escala };
  }
  for (const escala of ESCALAS_GRANDES) if (cabe('a3', escala)) return { papel: 'a3', escala };
  return { papel: 'a3', escala: ESCALAS_GRANDES[ESCALAS_GRANDES.length - 1] };
}

/** "1:75" */
export function textoDaEscala(escala) {
  return `1:${escala}`;
}

/**
 * O nome do arquivo: só "planta", a opção, o andar (quando a obra tem mais de um, no DXF e no PNG) e a data.
 * Nunca nome de pessoa nem da obra.
 * @param {{id: string}} opcao
 * @param {'pdf'|'dxf'|'png'} tipo
 * @param {{dia: string, andar?: string}} o dia 'AAAA-MM-DD'
 */
export function nomeDoArquivo(opcao, tipo, o = {}) {
  const id = String((opcao && opcao.id) || 'a').toLowerCase().replace(/[^a-z0-9]/g, '') || 'a';
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(String(o.dia || '')) ? o.dia : '';
  const andar = o.andar ? semAcento(o.andar).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : '';
  return ['planta', `opcao-${id}`, andar, dia].filter(Boolean).join('-') + `.${tipo}`;
}

/** Densidade do PNG (2×). */
export const DENSIDADE_DO_PNG = 2;

/**
 * O tamanho do PNG (pixels) para um SVG: a largura do viewBox (cm) vira a largura em pontos de tela, entre 800 e
 * 1600, e tudo vezes 2 (densidade 2×). A altura segue a proporção.
 * @param {string} svg
 * @returns {{largura: number, altura: number}}
 */
export function tamanhoDoPng(svg) {
  const m = /viewBox="([^"]+)"/.exec(String(svg || ''));
  const vb = m ? m[1].trim().split(/[\s,]+/).map(Number) : [];
  const w = vb.length === 4 && vb[2] > 0 ? vb[2] : 1000;
  const h = vb.length === 4 && vb[3] > 0 ? vb[3] : 1000;
  const base = Math.min(1600, Math.max(800, w));
  const largura = Math.round(base * DENSIDADE_DO_PNG);
  const altura = Math.min(12000, Math.round(((base * h) / w) * DENSIDADE_DO_PNG));
  return { largura, altura };
}

// ───────────────────────── PDF vetorial ─────────────────────────

// As fontes padrão do PDF só têm o alfabeto latino comum: troca o que não existe nelas e tira os sinais de controle.
function limparPdf(valor) {
  return String(valor ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
    .replace(/[–—−]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/×/g, 'x')
    .replace(/[^ -~¡-ÿ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function trechosCheios(parede, aberturas) {
  const h = parede.orientacao === 'h';
  const [a, b] = h ? [parede.x1, parede.x2] : [parede.y1, parede.y2];
  const furos = aberturas.map((o) => (h ? [o.x1, o.x2] : [o.y1, o.y2])).filter(([i, f]) => f > a && i < b).sort((p, q) => p[0] - q[0]);
  const saida = [];
  let cursor = a;
  for (const [i, f] of furos) {
    if (i > cursor) saida.push([cursor, i]);
    cursor = Math.max(cursor, f);
  }
  if (cursor < b) saida.push([cursor, b]);
  return saida.map(([i, f]) => (h ? { x1: i, y1: parede.y1, x2: f, y2: parede.y2 } : { x1: parede.x1, y1: i, x2: parede.x2, y2: f }));
}

function cadeia(pontos) {
  return [...new Set(pontos.map((v) => Math.round(v)))].sort((a, b) => a - b);
}

/**
 * Desenha a planta (todos os andares, um por página) num documento jsPDF, em linhas e textos (vetor).
 * Separado de pdfDaPlanta para o teste rodar no Node com o jsPDF de lib/.
 * @param {Function} JsPdf a classe jsPDF
 * @param {object} opcao a opção escolhida (gerarPlantas)
 * @param {{titulo?: string, data?: string, quando?: string, antesDoProjeto?: boolean, simulado?: boolean}} [o]
 *   data: 'DD/MM/AAAA' (carimbo); quando: 'DD/MM/AAAA HH:MM' (rodapé)
 * @returns {{doc: object, papel: string, escala: number, paginas: number}}
 */
export function desenharPdfDaPlanta(JsPdf, opcao, o = {}) {
  const pavs = (opcao && Array.isArray(opcao.pavimentos)) ? opcao.pavimentos : [];
  if (!pavs.length) throw new Error('planta sem andar para desenhar');
  const { papel, escala } = folhaDaPlanta(pavs);
  const P = PAPEIS_DO_PDF[papel];
  const doc = new JsPdf({ unit: 'mm', format: papel, orientation: 'landscape' });
  const k = 10 / escala; // mm por cm
  const area = areaDoDesenho(papel);
  const faixa = faixaDoPdf(false);
  const titulo = limparPdf(o.titulo || 'Planta baixa');

  const fonte = (tamanho, forte = false) => {
    doc.setFont('helvetica', forte ? 'bold' : 'normal');
    doc.setFontSize(tamanho);
  };
  const cinza = (n) => {
    doc.setTextColor(n, n, n);
    doc.setDrawColor(n, n, n);
    doc.setFillColor(n, n, n);
  };
  const textoQueCabe = (texto, larguraMm, tamanho, minimo, forte) => {
    let t = limparPdf(texto);
    let tam = tamanho;
    fonte(tam, forte);
    while (doc.getTextWidth(t) > larguraMm && tam > minimo) {
      tam -= 0.5;
      fonte(tam, forte);
    }
    while (t.length > 2 && doc.getTextWidth(t) > larguraMm) t = `${t.slice(0, -4)}...`;
    return { texto: t, tamanho: tam };
  };

  pavs.forEach((pav, indice) => {
    if (indice > 0) doc.addPage(papel, 'landscape');
    const W = pav.largura;
    const L = pav.comprimento;
    const x0 = area.x + Math.max(0, (area.largura - mmNoPapel(W, escala)) / 2);
    const y0 = area.y + Math.max(0, (area.altura - mmNoPapel(L, escala)) / 2);
    const X = (cm) => x0 + cm * k;
    const Y = (cm) => y0 + cm * k;
    const comodos = pav.comodos || [];
    const paredes = pav.paredes || [];
    const aberturas = [...(pav.portas || []), ...(pav.janelas || [])];
    doc.setLineDashPattern([], 0);

    // faixa da versão de teste, no alto
    doc.setFillColor(235, 235, 235);
    doc.rect(0, 0, P.largura, FOLHA.faixa, 'F');
    fonte(8, true);
    cinza(40);
    doc.text(faixa, P.largura / 2, FOLHA.faixa - 1.4, { align: 'center' }); // o alto das letras a mais de 4,5 mm da borda

    // divisa da sala e cozinha integradas, bancada e escada (linhas finas)
    cinza(90);
    doc.setLineWidth(0.15);
    for (const c of comodos) {
      if (c.integra && Array.isArray(c.partes) && c.partes[0] && c.partes[1]) {
        const [a, b] = c.partes;
        const vertical = a.y === b.y && a.comprimento === b.comprimento;
        const xx = vertical ? Math.max(a.x, b.x) : c.x;
        const yy = vertical ? c.y : Math.max(a.y, b.y);
        doc.setLineDashPattern([1.2, 0.9], 0);
        doc.line(X(xx), Y(yy), X(vertical ? xx : c.x + c.largura), Y(vertical ? c.y + c.comprimento : yy));
        doc.setLineDashPattern([], 0);
      }
      if (c.bancada) doc.rect(X(c.bancada.x), Y(c.bancada.y), c.bancada.largura * k, c.bancada.comprimento * k, 'S');
    }
    if (pav.escada) {
      for (const l of linhasDaEscada(pav.escada)) doc.line(X(l.x1), Y(l.y1), X(l.x2), Y(l.y2));
    }

    // paredes cheias (sem os vãos de portas e janelas)
    cinza(0);
    for (const parede of paredes) {
      const furos = aberturas.filter((a) => a.parede !== undefined && paredes[a.parede] === parede);
      for (const t of trechosCheios(parede, furos)) doc.rect(X(t.x1), Y(t.y1), (t.x2 - t.x1) * k, (t.y2 - t.y1) * k, 'F');
    }
    // contorno de fora da construção (a medida total, na escala do carimbo)
    doc.setLineWidth(0.35);
    doc.rect(X(0), Y(0), W * k, L * k, 'S');

    // janelas: caixa e duas linhas no meio da parede
    doc.setLineWidth(0.18);
    for (const j of pav.janelas || []) {
      doc.rect(X(j.x1), Y(j.y1), (j.x2 - j.x1) * k, (j.y2 - j.y1) * k, 'S');
      const h = j.orientacao === 'h';
      const esp = h ? j.y2 - j.y1 : j.x2 - j.x1;
      for (const parte of [1 / 3, 2 / 3]) {
        if (h) doc.line(X(j.x1), Y(j.y1 + esp * parte), X(j.x2), Y(j.y1 + esp * parte));
        else doc.line(X(j.x1 + esp * parte), Y(j.y1), X(j.x1 + esp * parte), Y(j.y2));
      }
    }

    // portas: a folha e o arco de abertura; portão tracejado; seta da entrada
    for (const d of pav.portas || []) {
      const g = desenhoDaPorta(d, comodos);
      if (g) {
        const [hx, hy] = g.dobradica;
        const [px, py] = g.ponta;
        const [fx, fy] = g.fechada;
        doc.setLineWidth(0.3);
        doc.line(X(hx), Y(hy), X(px), Y(py));
        doc.setLineWidth(0.13);
        const a0 = Math.atan2(py - hy, px - hx);
        let a1 = Math.atan2(fy - hy, fx - hx);
        while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
        while (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
        const passos = 12;
        let ax = px;
        let ay = py;
        for (let i = 1; i <= passos; i += 1) {
          const ang = a0 + ((a1 - a0) * i) / passos;
          const bx = hx + g.raio * Math.cos(ang);
          const by = hy + g.raio * Math.sin(ang);
          doc.line(X(ax), Y(ay), X(bx), Y(by));
          ax = bx;
          ay = by;
        }
      }
      if (d.tipo === 'portao') {
        const h = d.orientacao === 'h';
        const meio = h ? (d.y1 + d.y2) / 2 : (d.x1 + d.x2) / 2;
        doc.setLineWidth(0.18);
        doc.setLineDashPattern([2, 1], 0);
        if (h) doc.line(X(d.x1), Y(meio), X(d.x2), Y(meio));
        else doc.line(X(meio), Y(d.y1), X(meio), Y(d.y2));
        doc.setLineDashPattern([], 0);
      }
      const parede = paredes[d.parede];
      if (d.principal && parede && parede.externa) {
        const cx = (d.x1 + d.x2) / 2;
        const cy = (d.y1 + d.y2) / 2;
        const t = 1.6;
        if (parede.lado === 'frente') doc.triangle(X(cx), Y(L) + 1.2, X(cx) - t, Y(L) + 1.2 + 2 * t, X(cx) + t, Y(L) + 1.2 + 2 * t, 'F');
        else if (parede.lado === 'fundo') doc.triangle(X(cx), Y(0) - 1.2, X(cx) - t, Y(0) - 1.2 - 2 * t, X(cx) + t, Y(0) - 1.2 - 2 * t, 'F');
        else if (parede.lado === 'esquerda') doc.triangle(X(0) - 1.2, Y(cy), X(0) - 1.2 - 2 * t, Y(cy) - t, X(0) - 1.2 - 2 * t, Y(cy) + t, 'F');
        else doc.triangle(X(W) + 1.2, Y(cy), X(W) + 1.2 + 2 * t, Y(cy) - t, X(W) + 1.2 + 2 * t, Y(cy) + t, 'F');
      }
    }

    // nome, área e medidas de cada cômodo
    cinza(0);
    for (const c of comodos) {
      const cx = X(c.x + c.largura / 2);
      const cy = Y(c.y + c.comprimento / 2);
      const larguraMm = Math.max(4, c.largura * k - 1.5);
      const nome = textoQueCabe(c.nome, larguraMm, 8, 4.5, true);
      const linhas = [nome, textoQueCabe(textoDaArea(c.area), larguraMm, 7, 4, false)];
      if (c.tipo !== 'escada') linhas.push(textoQueCabe(`${metros(c.largura)} x ${metros(c.comprimento)}`, larguraMm, 6.5, 4, false));
      const passo = Math.max(...linhas.map((l) => l.tamanho)) * 0.42;
      let yy = cy - ((linhas.length - 1) * passo) / 2 + 1;
      linhas.forEach((l, i) => {
        fonte(l.tamanho, i === 0);
        cinza(i === 0 ? 0 : 60);
        doc.text(l.texto, cx, yy, { align: 'center' });
        yy += passo;
      });
    }

    // cotas: por cômodo (encostados no fundo e na esquerda) e o total
    cinza(70);
    doc.setLineWidth(0.12);
    fonte(6.5, false);
    const E = (paredes.find((p) => p.externa && p.lado === 'fundo') || {}).espessura ?? 15;
    const marca = (x, y) => doc.line(x - 0.8, y + 0.8, x + 0.8, y - 0.8);
    const cotaH = (xa, xb, y, rotulo) => {
      doc.line(xa, y, xb, y);
      marca(xa, y);
      marca(xb, y);
      doc.text(limparPdf(rotulo), (xa + xb) / 2, y - 1, { align: 'center' });
    };
    const cotaV = (ya, yb, x, rotulo) => {
      doc.line(x, ya, x, yb);
      marca(x, ya);
      marca(x, yb);
      doc.text(limparPdf(rotulo), x - 1, (ya + yb) / 2, { align: 'center', angle: 90 });
    };
    const deCima = comodos.filter((c) => c.y === E);
    const y1 = Y(0) - 7;
    const y2 = Y(0) - 13;
    for (const x of cadeia([0, W, ...deCima.flatMap((c) => [c.x, c.x + c.largura])])) doc.line(X(x), Y(0) - 1, X(x), y1 - 1);
    for (const c of deCima) cotaH(X(c.x), X(c.x + c.largura), y1, metros(c.largura));
    doc.line(X(0), Y(0) - 1, X(0), y2 - 1);
    doc.line(X(W), Y(0) - 1, X(W), y2 - 1);
    cotaH(X(0), X(W), y2, metros(W));
    const daEsquerda = comodos.filter((c) => c.x === E);
    const x1 = X(0) - 7;
    const x2 = X(0) - 13;
    for (const y of cadeia([0, L, ...daEsquerda.flatMap((c) => [c.y, c.y + c.comprimento])])) doc.line(X(0) - 1, Y(y), x1 - 1, Y(y));
    for (const c of daEsquerda) cotaV(Y(c.y), Y(c.y + c.comprimento), x1, metros(c.comprimento));
    doc.line(X(0) - 1, Y(0), x2 - 1, Y(0));
    doc.line(X(0) - 1, Y(L), x2 - 1, Y(L));
    cotaV(Y(0), Y(L), x2, metros(L));

    // FRENTE (a rua) e a escala gráfica de 5 m
    cinza(0);
    fonte(9, true);
    doc.text('FRENTE', X(W / 2), Y(L) + 9, { align: 'center' });
    const metrosDaBarra = 5;
    const barra = mmNoPapel(metrosDaBarra * 100, escala);
    const bx = area.x;
    const by = P.altura - FOLHA.margem - FOLHA.rodape - 2;
    doc.setLineWidth(0.2);
    for (let i = 0; i < metrosDaBarra; i += 1) {
      const passo = barra / metrosDaBarra;
      doc.rect(bx + i * passo, by - 1.6, passo, 1.6, i % 2 === 0 ? 'FD' : 'S');
    }
    fonte(6.5, false);
    doc.text('0', bx, by - 2.4, { align: 'center' });
    doc.text(`${metrosDaBarra} m`, bx + barra, by - 2.4, { align: 'center' });

    // coluna da direita: quadro de áreas, aviso e carimbo
    const cx0 = P.largura - FOLHA.margem - FOLHA.coluna;
    const cl = FOLHA.coluna;
    let yc = FOLHA.margem + FOLHA.faixa + 4;
    fonte(10, true);
    cinza(0);
    doc.text('Quadro de áreas', cx0, yc);
    yc += 2;
    doc.setLineWidth(0.2);
    doc.line(cx0, yc, cx0 + cl, yc);
    yc += 4.2;
    const doAndar = ((opcao.quadroDeAreas && opcao.quadroDeAreas.comodos) || []).filter((c) => !c.pavimento || c.pavimento === pav.nome);
    const linhaDoQuadro = (rotulo, valor, forte) => {
      const r = textoQueCabe(rotulo, cl - 22, 8, 5, forte);
      fonte(r.tamanho, forte);
      doc.text(r.texto, cx0, yc);
      fonte(8, forte);
      doc.text(limparPdf(valor), cx0 + cl, yc, { align: 'right' });
      yc += 4.2;
    };
    for (const c of doAndar) linhaDoQuadro(c.nome, textoDaArea(c.area), false);
    doc.line(cx0, yc - 2.6, cx0 + cl, yc - 2.6);
    yc += 1;
    const q = opcao.quadroDeAreas || {};
    if (q.areaUtil > 0) linhaDoQuadro('Área útil (todos os andares)', textoDaArea(q.areaUtil), true);
    if (q.areaConstruida > 0) linhaDoQuadro('Área construída', textoDaArea(q.areaConstruida), true);
    if (q.areaDoTerreno > 0) linhaDoQuadro('Área do terreno', textoDaArea(q.areaDoTerreno), true);

    // carimbo (embaixo, na coluna)
    const linhasDoCarimbo = [
      [titulo, 10, true],
      ...(o.antesDoProjeto ? [[TEXTOS_DA_PLANTA.antesDoProjeto, 8, false]] : []),
      [`Opção ${opcao.id}${opcao.nome ? `: ${opcao.nome}` : ''}`, 8, false],
      [`Andar: ${pav.nome}${pavs.length > 1 ? ` (${indice + 1} de ${pavs.length})` : ''}`, 8, false],
      [`Escala ${textoDaEscala(escala)} · folha ${P.nome}`, 8, true],
      ['Imprima em tamanho real (100%)', 8, false],
      ['Medidas em metros', 8, false],
      ...(o.data ? [[`Data: ${o.data}`, 8, false]] : []),
      [`Página ${indice + 1} de ${pavs.length}`, 8, false],
    ];
    const altura = linhasDoCarimbo.length * 4.4 + 4;
    const yCarimbo = P.altura - FOLHA.margem - FOLHA.rodape - altura;
    doc.setLineWidth(0.35);
    doc.rect(cx0, yCarimbo, cl, altura, 'S');
    let yl = yCarimbo + 5;
    for (const [t, tam, forte] of linhasDoCarimbo) {
      const r = textoQueCabe(t, cl - 4, tam, 5, forte);
      fonte(r.tamanho, forte);
      doc.text(r.texto, cx0 + 2, yl);
      yl += 4.4;
    }
    // aviso do dono, logo acima do carimbo
    fonte(8, true);
    const avisoLinhas = doc.splitTextToSize(limparPdf(AVISO_DA_PLANTA), cl - 4);
    const yAviso = yCarimbo - avisoLinhas.length * 3.8 - 4;
    doc.setLineWidth(0.25);
    doc.rect(cx0, yAviso - 1, cl, avisoLinhas.length * 3.8 + 3, 'S');
    avisoLinhas.forEach((l, i) => doc.text(l, cx0 + 2, yAviso + 2.6 + i * 3.8));

    // pontos a rever (os avisos da opção), entre o quadro de áreas e o aviso; o que não couber fica para a tela
    const pontos = pontosARever(opcao);
    if (pontos.length) {
      fonte(7, false);
      const linhas = pontos.flatMap((t) => doc.splitTextToSize(limparPdf(`- ${t}`), cl - 4));
      const cabem = Math.floor((yAviso - 3 - (yc + 6)) / 3.2);
      if (cabem >= 2) {
        const mostrar = linhas.length <= cabem ? linhas : [...linhas.slice(0, cabem - 1), 'Há mais pontos na tela da planta.'];
        fonte(8, true);
        cinza(0);
        doc.text('Pontos a rever', cx0, yc + 2);
        fonte(7, false);
        mostrar.forEach((l, i) => doc.text(l, cx0 + 2, yc + 6 + i * 3.2));
      }
    }

    // rodapé: quando foi gerado (o nome do app não vai no desenho)
    fonte(7, false);
    cinza(60);
    doc.text(`Gerado em ${limparPdf(o.quando || o.data || '')}${o.simulado ? ' · simulado neste aparelho' : ''}`, FOLHA.margem, P.altura - FOLHA.margem + 2);
    doc.text(`página ${indice + 1} de ${pavs.length}`, P.largura - FOLHA.margem, P.altura - FOLHA.margem + 2, { align: 'right' });
  });
  doc.setProperties({ title: titulo, subject: faixa, creator: ASSINATURA });
  // a mesma planta, no mesmo dia, gera o mesmo arquivo: a data vem de tempo.js e a identificação, da opção
  doc.setCreationDate(dataDoPdf(tempo.data()));
  doc.setFileId(idDoPdf(`${assinaturaDaOpcao(opcao)}|${titulo}|${o.quando || o.data || ''}|${o.antesDoProjeto ? 1 : 0}|${o.simulado ? 1 : 0}`));
  return { doc, papel, escala, paginas: pavs.length };
}

/** A data no formato do PDF ("D:AAAAMMDDHHMMSS-03'00'"), no fuso do aparelho. */
export function dataDoPdf(d) {
  const dois = (n) => String(Math.abs(n)).padStart(2, '0');
  const fuso = -d.getTimezoneOffset();
  return `D:${d.getFullYear()}${dois(d.getMonth() + 1)}${dois(d.getDate())}${dois(d.getHours())}${dois(d.getMinutes())}${dois(d.getSeconds())}`
    + `${fuso < 0 ? '-' : '+'}${dois(Math.trunc(fuso / 60))}'${dois(fuso % 60)}'`;
}

/** 32 letras hexadecimais derivadas do texto (FNV-1a em 4 partes), para a identificação do PDF. */
export function idDoPdf(texto) {
  let id = '';
  for (let parte = 0; parte < 4; parte += 1) {
    let h = 0x811c9dc5;
    const t = `${'#'.repeat(parte + 1)}${texto}`;
    for (let i = 0; i < t.length; i += 1) {
      h ^= t.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    id += h.toString(16).padStart(8, '0');
  }
  return id.toUpperCase();
}

/**
 * O PDF da planta (vetor), pronto para entregar.
 * @returns {Promise<{blob: Blob, nome: string, papel: string, escala: number, paginas: number}>}
 */
export async function pdfDaPlanta(opcao, o = {}) {
  const JsPdf = await carregarJsPdf();
  const r = desenharPdfDaPlanta(JsPdf, opcao, o);
  return { blob: r.doc.output('blob'), nome: nomeDoArquivo(opcao, 'pdf', { dia: o.dia }), papel: r.papel, escala: r.escala, paginas: r.paginas };
}

/** O DXF de um andar (texto ASCII com \r\n), pronto para entregar. */
export function dxfDoAndar(opcao, indice, o = {}) {
  const pav = opcao.pavimentos[indice] || opcao.pavimentos[0];
  const texto = dxfDaPlanta(opcao, { pavimento: indice, titulo: o.titulo || 'Planta baixa', data: o.data || '', aviso: AVISO_DA_PLANTA });
  const andar = opcao.pavimentos.length > 1 ? pav.nome : '';
  return { blob: new Blob([texto], { type: 'application/dxf' }), nome: nomeDoArquivo(opcao, 'dxf', { dia: o.dia, andar }), texto };
}

/** O PNG de um andar: o SVG da planta completa desenhado no canvas, densidade 2×, fundo branco. */
export async function pngDoAndar(opcao, indice, o = {}) {
  const pav = opcao.pavimentos[indice] || opcao.pavimentos[0];
  const svg = svgDaPlanta(opcao, {
    nivel: 'arquitetonica', pavimento: indice, titulo: o.titulo || 'Planta baixa', data: o.data || '', escalaTexto: 'sem escala (imagem)', aviso: AVISO_DA_PLANTA, tema: 'claro', fogos: o.fogos,
  });
  const { largura, altura } = tamanhoDoPng(svg);
  const endereco = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const imagem = new Image();
    imagem.decoding = 'async';
    imagem.src = endereco;
    await imagem.decode();
    const tela = document.createElement('canvas');
    tela.width = largura;
    tela.height = altura;
    const pincel = tela.getContext('2d');
    pincel.fillStyle = 'white';
    pincel.fillRect(0, 0, largura, altura);
    pincel.drawImage(imagem, 0, 0, largura, altura);
    const blob = await new Promise((resolver, rejeitar) => tela.toBlob((b) => (b ? resolver(b) : rejeitar(new Error('o PNG não saiu'))), 'image/png'));
    const andar = opcao.pavimentos.length > 1 ? pav.nome : '';
    return { blob, nome: nomeDoArquivo(opcao, 'png', { dia: o.dia, andar }), largura, altura };
  } finally {
    URL.revokeObjectURL(endereco);
  }
}

// ───────────────────────── estado da tela (por obra, nesta visita) ─────────────────────────

const ESTADOS = new Map();
const GERADAS = new Map(); // chave da entrada + preferências → resultado de gerarPlantas (as últimas)
const ZOOM_MAXIMO = 8;

function estadoDe(obra) {
  let e = ESTADOS.get(obra.id);
  if (!e) {
    e = { preferencias: limparPreferencias(obra.planta && obra.planta.preferencias), lidas: null, andar: 0, vistas: new Map(), prontos: {} };
    ESTADOS.set(obra.id, e);
  }
  return e;
}

/** gerarPlantas com memória (a tela redesenha muitas vezes com a mesma entrada). Regra pura: o mesmo dá o mesmo. */
function gerar(entrada, preferencias) {
  const chave = JSON.stringify([entrada, limparPreferencias(preferencias)]);
  if (GERADAS.has(chave)) return GERADAS.get(chave);
  const r = gerarPlantas(entrada, limparPreferencias(preferencias));
  GERADAS.set(chave, r);
  if (GERADAS.size > 12) GERADAS.delete(GERADAS.keys().next().value);
  return r;
}

function temaDaTela() {
  try {
    return document.documentElement.getAttribute('data-tema') === 'claro' ? 'claro' : 'escuro';
  } catch {
    return 'escuro';
  }
}

function movimentoReduzido() {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return true;
  }
}

/** A planta completa já foi liberada nesta obra (o gasto com o alvo da obra está no extrato, ou a obra marca)? */
export async function arquitetonicaLiberada(obra) {
  if (obra.planta && obra.planta.arquitetonicaEm) return true;
  try {
    const movimentos = await permissoes.extrato(obra.titular);
    return Boolean(gastoJaFeito(movimentos, ACAO_DA_PLANTA, alvoDaPlanta(obra.id)));
  } catch {
    return false;
  }
}

// ───────────────────────── peças da tela ─────────────────────────

function textoDoCusto(custo) {
  if (!custo) return '';
  if (custo.motivo === 'primeira-compra') return 'disponível depois da primeira compra';
  return custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo';
}

function chips(estado, podeMudar) {
  const p = estado.preferencias;
  const itens = PREFERENCIAS_DA_TELA.map((x) => ({ chave: x.chave, rotulo: x.rotulo, ligada: p[x.chave] === true }));
  if (p.entradaPelo === 'lado') itens.push({ chave: 'entradaPelo', rotulo: ROTULO_DA_ENTRADA, ligada: true });
  const lidas = estado.lidas && estado.lidas.origem === 'ia' ? new Set(estado.lidas.chaves) : new Set();
  return html`<div class="planta-chips" role="group" aria-label="Como você quer a planta" data-planta-chips>
    ${itens.map((c) => html`<button class="chip planta-chip" type="button" data-acao="planta-preferencia" data-preferencia="${c.chave}" aria-pressed="${c.ligada ? 'true' : 'false'}"${podeMudar ? '' : cru(' disabled')}>${c.ligada ? html`<span class="planta-chip-marca" aria-hidden="true">✓</span>` : ''}${c.rotulo}${lidas.has(c.chave) ? html` <span class="planta-chip-ia" data-lido-pela-ia-chip>IA</span>` : ''}</button>`)}
  </div>`;
}

function linhaDoLido(estado) {
  const l = estado.lidas;
  if (!l) return '';
  if (l.origem === 'ia') {
    return html`<div class="planta-lido" data-planta-lido="ia">${marcaLidoPelaIA()}${l.aviso ? html`<p class="mudo pequeno">${l.aviso}</p>` : ''}</div>`;
  }
  return html`<div class="planta-lido" data-planta-lido="regras">${l.aviso ? html`<p class="mudo pequeno">${l.aviso}</p>` : ''}${l.chaves.length ? '' : html`<p class="mudo pequeno">${TEXTOS_DA_PLANTA.nadaEntendido}</p>`}<p class="mudo pequeno" data-planta-regras>${TEXTOS_DA_PLANTA.regras}</p></div>`;
}

/** A linha "CH: churrasqueira · FL: fogão a lenha" embaixo do desenho (só quando a obra tem alguma das duas). */
function legendaDosFogosNaTela(fogos) {
  const lista = (fogos || []).filter((id) => Object.hasOwn(FOGOS, id));
  if (!lista.length) return '';
  return html`<p class="mudo pequeno" data-legenda-dos-fogos>${lista.map((id) => `${FOGOS[id].sigla}: ${FOGOS[id].nome.toLowerCase()}`).join(' · ')}</p>`;
}

function miniaturas(opcao, tema, fogos) {
  const pavs = opcao.pavimentos || [];
  return html`<div class="planta-miniaturas${pavs.length > 1 ? ' planta-miniaturas-andares' : ''}">${pavs.map((p, i) => html`<figure class="planta-miniatura" data-andar="${i}">
    ${cru(svgDaPlanta(opcao, { nivel: 'estudo', pavimento: i, tema, fogos }))}
    ${pavs.length > 1 ? html`<figcaption class="mudo pequeno">${p.nome}</figcaption>` : ''}
  </figure>`)}</div>`;
}

/**
 * A miniatura do estudo para a tela Estimativa (js/telas/obra/estimativa.js): o primeiro andar da opção escolhida (com
 * os nomes de agora, como na tela da planta) ou, sem escolha, da primeira opção do estudo. Regra pura e de graça: nada
 * é gravado nem gasto. Devolve null quando o tipo não tem planta, faltam as medidas ou o app não conseguiu desenhar
 * (a tela mostra o cartão sem a miniatura); nunca lança.
 * @param {object} obra
 * @param {object|null} modelo o modelo do tipo (bases.modelo)
 * @param {object[]} [locais]
 * @param {'claro'|'escuro'} [tema] o tema do desenho (sem ele, o da tela)
 * @returns {{opcao: object, escolhida: boolean, andares: number, desenho: import('../../ui.js').Trecho}|null}
 */
export function miniaturaDoEstudo(obra, modelo, locais, tema) {
  try {
    if (!obra || !plantaSeAplica(tipoDaObra(obra)).aplica) return null;
    const entrada = entradaParaPlanta(obra, modelo, locais);
    if (!temMedidas(entrada)) return null;
    const guardada = obra.planta && obra.planta.opcao && Array.isArray(obra.planta.opcao.pavimentos) ? obra.planta : null;
    const mudaram = Boolean(guardada && guardada.assinatura && guardada.assinatura !== assinaturaDaEntrada(entrada));
    let opcao = null;
    if (guardada && !mudaram) {
      const deNovo = gerar(entrada, guardada.preferencias).opcoes.find((x) => x.id === guardada.opcao.id);
      opcao = deNovo && assinaturaDaOpcao(deNovo) === guardada.opcao.assinatura ? deNovo : guardada.opcao;
    }
    const escolhida = Boolean(opcao);
    if (!opcao) opcao = gerar(entrada, obra.planta && obra.planta.preferencias).opcoes[0] || null;
    if (!opcao || !(opcao.pavimentos || []).length) return null;
    const fogos = fogosDaObra(tipoDaObra(obra), obra.parametros);
    const desenho = html`<figure class="planta-miniatura" data-miniatura-do-estudo="${opcao.id}">${cru(svgDaPlanta(opcao, {
      nivel: 'estudo', pavimento: 0, tema: tema === 'claro' || tema === 'escuro' ? tema : temaDaTela(), fogos,
    }))}</figure>`;
    return { opcao, escolhida, andares: opcao.pavimentos.length, desenho };
  } catch {
    return null;
  }
}

function cartaoDaOpcao(opcao, o) {
  const q = opcao.quadroDeAreas || {};
  const escolhida = o.escolhida === opcao.assinatura;
  return html`<article class="planta-opcao${escolhida ? ' planta-opcao-escolhida' : ''}" data-opcao="${opcao.id}" data-assinatura="${opcao.assinatura}" aria-label="${`Opção ${opcao.id}: ${opcao.nome}`}">
    <header class="planta-opcao-topo">
      <div><h3 class="planta-opcao-titulo">Opção ${opcao.id}</h3><p class="forte planta-opcao-nome" data-nome-da-opcao>${opcao.nome}</p></div>
      ${escolhida ? html`<span data-escolhida>${etiqueta('Escolhida', 'ok')}</span>` : ''}
    </header>
    ${miniaturas(opcao, o.tema, o.fogos)}
    ${legendaDosFogosNaTela(o.fogos)}
    <p class="pequeno" data-area-da-opcao>Área construída: <strong>${textoDaArea(q.areaConstruida)}</strong> · útil ${textoDaArea(q.areaUtil)}</p>
    ${(opcao.avisos || []).length ? html`<ul class="planta-avisos pequeno mudo" data-avisos-da-opcao>${opcao.avisos.map((a) => html`<li>${a}</li>`)}</ul>` : ''}
    ${o.podeEscolher && !escolhida ? botao({ rotulo: 'Usar esta', acao: 'planta-usar', tipo: 'secundario', icone: 'certo', largo: true, dados: { escolher: opcao.id } }) : ''}
    ${escolhida && o.ver3d ? botao({ rotulo: TEXTOS_DA_PLANTA.verEm3d, href: `#${rotaDaObra(o.obraId, 'planta-3d')}`, tipo: 'secundario', icone: 'cubo', largo: true, dados: { 'planta-ver-3d': opcao.id } }) : ''}
  </article>`;
}

function blocoDasOpcoes(gerado, o) {
  if (!gerado.opcoes.length) {
    return html`<div data-planta-sem-opcao>${nota({ tipo: 'alerta', texto: gerado.avisos.join(' ') || 'Com estas medidas o app não conseguiu desenhar a planta.' })}
      ${botao({ rotulo: 'Ver os cômodos da obra', href: `#${rotaDaObra(o.obraId, 'locais')}`, tipo: 'secundario', icone: 'avancar' })}</div>`;
  }
  const varias = gerado.opcoes.length > 1;
  return html`<div class="planta-opcoes-caixa">
    ${gerado.avisos.length ? html`<div data-avisos-do-estudo>${nota({ tipo: 'info', texto: gerado.avisos.join(' ') })}</div>` : ''}
    <div class="planta-opcoes" data-planta-opcoes data-rola-de-lado tabindex="0" aria-label="Opções de planta">${gerado.opcoes.map((op) => cartaoDaOpcao(op, o))}</div>
    ${varias ? html`<div class="planta-setas" data-planta-setas>
      ${botaoIcone({ rotulo: 'Opção anterior', icone: 'voltar', dados: { seta: '-1' } })}
      <span class="mudo pequeno" data-planta-contagem>${gerado.opcoes.length} opções</span>
      ${botaoIcone({ rotulo: 'Próxima opção', icone: 'avancar', dados: { seta: '1' } })}
    </div>` : ''}
  </div>`;
}

/**
 * As setas das opções só rolam a lista (não mudam nada, nem gastam): ficam fora das ações da tela (data-acao),
 * que são as que o papel e a obra fechada conferem. A caixa fica a mesma quando o estudo redesenha, e sai com a tela.
 */
function ligarSetas(caixa) {
  if (!caixa) return;
  caixa.addEventListener('click', (evento) => {
    const seta = evento.target instanceof Element ? evento.target.closest('[data-seta]') : null;
    const lista = caixa.querySelector('[data-planta-opcoes]');
    if (!seta || !lista) return;
    lista.scrollBy({ left: lista.clientWidth * (Number(seta.dataset.seta) || 1), behavior: movimentoReduzido() ? 'auto' : 'smooth' });
  });
}

function quadroDeAreas(opcao) {
  const q = opcao.quadroDeAreas || {};
  const pavs = opcao.pavimentos || [];
  const porAndar = pavs.map((p) => ({ nome: p.nome, comodos: (q.comodos || []).filter((c) => !c.pavimento || c.pavimento === p.nome) }));
  return html`<div class="planta-quadro" data-quadro-de-areas>
    ${porAndar.map((a) => html`${pavs.length > 1 ? html`<p class="rotulo">${a.nome}</p>` : ''}${a.comodos.map((c) => linhaValor(c.nome, textoDaArea(c.area)))}`)}
    <div class="planta-quadro-totais">
      ${q.areaUtil > 0 ? linhaValor('Área útil', textoDaArea(q.areaUtil)) : ''}
      ${q.areaConstruida > 0 ? linhaValor('Área construída', textoDaArea(q.areaConstruida)) : ''}
      ${q.areaDoTerreno > 0 ? linhaValor('Área do terreno', textoDaArea(q.areaDoTerreno)) : ''}
    </div>
  </div>`;
}

function linhaDoPronto(chave, pronto) {
  return html`<div data-arquivo-pronto="${chave}">${nota({ tipo: 'ok', texto: `Arquivo pronto: ${pronto.nome}` })}</div>`;
}

function botaoDeEnviar(chave) {
  return botao({ rotulo: 'Enviar ou salvar o arquivo', acao: 'planta-enviar', icone: 'compartilhar', largo: true, dados: { arquivo: chave } });
}

// O arquivo já montado nesta visita volta pronto quando a tela redesenha (dados novos de outra aba, por exemplo).
function blocoDeArquivo(chave, rotulo, icone, pronto) {
  return html`<div class="planta-arquivo" data-arquivo="${chave}">
    ${pronto ? botaoDeEnviar(chave) : botao({ rotulo, acao: 'planta-gerar', icone, tipo: 'secundario', largo: true, dados: { arquivo: chave } })}
    <div data-estado-do-arquivo role="status" aria-live="polite">${pronto ? linhaDoPronto(chave, pronto) : ''}</div>
  </div>`;
}

function blocoDosArquivos(opcao, prontoDe) {
  const pavs = opcao.pavimentos || [];
  const varios = pavs.length > 1;
  const bloco = (chave, rotulo, icone) => blocoDeArquivo(chave, rotulo, icone, prontoDe(chave));
  return html`<div class="pilha-p" data-planta-arquivos>
    <p class="mudo pequeno">Primeiro o app monta o arquivo; depois você envia ou salva. ${varios ? 'O DXF e o PNG saem um por andar.' : ''}</p>
    ${bloco('pdf', 'Gerar PDF (para imprimir)', 'documento')}
    ${pavs.map((p, i) => bloco(`dxf-${i}`, varios ? `Gerar DXF do ${p.nome.toLowerCase()} (para o computador)` : 'Gerar DXF (para o computador)', 'baixar'))}
    ${pavs.map((p, i) => bloco(`png-${i}`, varios ? `Gerar PNG do ${p.nome.toLowerCase()} (imagem)` : 'Gerar PNG (imagem)', 'camera'))}
  </div>`;
}

function visor(opcao, andar, o) {
  const pavs = opcao.pavimentos || [];
  const svg = svgDaPlanta(opcao, {
    nivel: 'arquitetonica', pavimento: andar, titulo: o.titulo, data: o.data, aviso: AVISO_DA_PLANTA, tema: o.tema, fogos: o.fogos,
  });
  return html`<div class="planta-completa" data-planta-completa>
    ${pavs.length > 1 ? html`<div data-planta-andares>${abas({ itens: pavs.map((p, i) => ({ id: String(i), rotulo: p.nome })), ativa: String(andar), acao: 'aba' })}</div>` : ''}
    <div class="planta-visor" data-planta-visor data-andar="${andar}" data-zoom="100">
      <div class="planta-visor-desenho" data-visor-desenho>${cru(svg)}</div>
    </div>
    <div class="planta-visor-botoes" data-visor-botoes>
      ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
      ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
      ${botao({ rotulo: 'Ajustar à tela', acao: 'ajustar', tipo: 'secundario' })}
    </div>
    ${legendaDosFogosNaTela(o.fogos)}
    <p class="mudo pequeno">Dois dedos aproximam; um dedo arrasta o desenho.</p>
  </div>`;
}

/**
 * O cartão "Planta do app" (tela Projetos e Resumo da obra). Vazio quando o tipo da obra não tem planta. Com o
 * projeto do profissional aprovado (projetoDaObra), o cartão diz que o desenho do app é o "estudo do app (antes do
 * projeto)".
 * @param {object} obra
 * @param {{revisoes?: object[]}} [o] as revisões da obra (para saber se já tem o projeto do profissional)
 * @returns {import('../../ui.js').Trecho}
 */
export function cartaoDaPlantaDoApp(obra, o = {}) {
  if (!obra || !obra.id || !plantaSeAplica(tipoDaObra(obra)).aplica) return html``;
  const escolhida = obra.planta && obra.planta.opcao;
  const antes = Boolean(projetoDoProfissional(o.revisoes));
  return html`<div data-cartao-planta-do-app${antes ? cru(' data-antes-do-projeto') : ''}>${cartao({
    titulo: 'Planta do app',
    sub: escolhida ? `Opção ${escolhida.id}: ${escolhida.nome}` : 'Estudo com 3 opções, de graça',
    selos: antes ? etiqueta(TEXTOS_DA_PLANTA.antesDoProjeto, 'alerta') : '',
    conteudo: html`<div class="pilha-p"><p class="mudo pequeno">${AVISO_DA_PLANTA}</p>
      ${botao({ rotulo: escolhida ? 'Abrir a planta' : 'Ver as opções de planta', href: `#${rotaDaPlanta(obra.id)}`, tipo: 'secundario', icone: 'avancar', largo: true, dados: { caminho: 'planta' } })}</div>`,
  })}</div>`;
}

// ───────────────────────── zoom do desenho (dedos e mouse) ─────────────────────────

export function ligarVisor(raiz, estado) {
  const caixa = raiz.querySelector('[data-planta-visor]');
  const desenho = caixa && caixa.querySelector('[data-visor-desenho]');
  const svg = desenho && desenho.querySelector('svg');
  if (!svg) return null;
  const vb = String(svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some((v) => !Number.isFinite(v)) || vb[2] <= 0 || vb[3] <= 0) return null;
  const base = { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
  const chave = `${caixa.dataset.andar}:${base.w}x${base.h}`;
  let vista = estado.vistas.get(chave) || { ...base };
  let animacao = 0;

  const limitar = (v) => {
    const w = Math.min(base.w, Math.max(base.w / ZOOM_MAXIMO, v.w));
    const h = w * (base.h / base.w);
    return {
      x: Math.min(base.x + base.w - w, Math.max(base.x, v.x)),
      y: Math.min(base.y + base.h - h, Math.max(base.y, v.y)),
      w,
      h,
    };
  };
  const aplicar = () => {
    const r = (n) => Math.round(n * 10) / 10;
    svg.setAttribute('viewBox', `${r(vista.x)} ${r(vista.y)} ${r(vista.w)} ${r(vista.h)}`);
    estado.vistas.set(chave, { ...vista });
    caixa.dataset.zoom = String(Math.round((base.w / vista.w) * 100));
  };
  const escalaNaTela = () => {
    const c = svg.getBoundingClientRect();
    const s = Math.min(c.width / vista.w, c.height / vista.h) || 1;
    return { c, s, ox: c.left + (c.width - vista.w * s) / 2, oy: c.top + (c.height - vista.h * s) / 2 };
  };
  const pontoDoDesenho = (clientX, clientY) => {
    const { s, ox, oy } = escalaNaTela();
    return { x: vista.x + (clientX - ox) / s, y: vista.y + (clientY - oy) / s };
  };
  const zoomEm = (fator, clientX, clientY, de = vista) => {
    const p = pontoDoDesenho(clientX, clientY);
    return limitar({ x: p.x - (p.x - de.x) / fator, y: p.y - (p.y - de.y) / fator, w: de.w / fator, h: de.h / fator });
  };
  const irPara = (alvo) => {
    cancelAnimationFrame(animacao);
    if (movimentoReduzido()) {
      vista = alvo;
      aplicar();
      return;
    }
    const de = { ...vista };
    const inicio = performance.now();
    const passo = (agora) => {
      const t = Math.min(1, (agora - inicio) / 180);
      const e = 1 - (1 - t) ** 3;
      vista = { x: de.x + (alvo.x - de.x) * e, y: de.y + (alvo.y - de.y) * e, w: de.w + (alvo.w - de.w) * e, h: de.h + (alvo.h - de.h) * e };
      aplicar();
      if (t < 1) animacao = requestAnimationFrame(passo);
    };
    animacao = requestAnimationFrame(passo);
  };

  // dedos e mouse (pointer events): um arrasta, dois aproximam ou afastam
  const toques = new Map();
  let pinca = null;
  const comecarPinca = () => {
    const [a, b] = [...toques.values()];
    pinca = { distancia: Math.hypot(a.x - b.x, a.y - b.y) || 1, vista: { ...vista }, meio: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
  };
  desenho.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    cancelAnimationFrame(animacao);
    try {
      desenho.setPointerCapture(e.pointerId);
    } catch { /* o ponteiro já saiu */ }
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.size === 2) comecarPinca();
    desenho.classList.add('planta-arrastando');
  });
  desenho.addEventListener('pointermove', (e) => {
    const antes = toques.get(e.pointerId);
    if (!antes) return;
    const agora = { x: e.clientX, y: e.clientY };
    toques.set(e.pointerId, agora);
    if (toques.size >= 2 && pinca) {
      const [a, b] = [...toques.values()];
      const fator = (Math.hypot(a.x - b.x, a.y - b.y) || 1) / pinca.distancia;
      const meio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const nova = zoomEm(fator, pinca.meio.x, pinca.meio.y, pinca.vista);
      const { s } = escalaNaTela();
      vista = limitar({ ...nova, x: nova.x - (meio.x - pinca.meio.x) / s, y: nova.y - (meio.y - pinca.meio.y) / s });
      aplicar();
      return;
    }
    if (toques.size === 1) {
      const { s } = escalaNaTela();
      vista = limitar({ ...vista, x: vista.x - (agora.x - antes.x) / s, y: vista.y - (agora.y - antes.y) / s });
      aplicar();
    }
  });
  const soltar = (e) => {
    toques.delete(e.pointerId);
    pinca = null;
    if (toques.size === 2) comecarPinca();
    if (!toques.size) desenho.classList.remove('planta-arrastando');
  };
  for (const nome of ['pointerup', 'pointercancel', 'lostpointercapture']) desenho.addEventListener(nome, soltar);
  // Roda do mouse com Ctrl (e a pinça do trackpad, que chega assim): aproxima no ponto do cursor.
  desenho.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    vista = zoomEm(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY);
    aplicar();
  }, { passive: false });

  aplicar();
  return {
    zoom(qual) {
      const c = svg.getBoundingClientRect();
      const meioX = c.left + c.width / 2;
      const meioY = c.top + c.height / 2;
      if (qual === 'ajustar') irPara({ ...base });
      else irPara(zoomEm(qual === 'mais' ? 1.5 : 1 / 1.5, meioX, meioY));
    },
    parar() {
      cancelAnimationFrame(animacao);
    },
  };
}

// ───────────────────────── a tela ─────────────────────────

function telaSemPlanta(ctx, obraId, texto) {
  ctx.mostrar(html`<div class="planta-tela" data-planta-sem-planta>${vazio({
    icone: 'compasso',
    titulo: 'Planta',
    texto,
    acoes: botao({ rotulo: rotuloDeVoltarParaAObra(ctx.obra), href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'voltar' }),
  })}</div>`);
}

function telaSemMedidas(ctx, obraId, podeMudar) {
  ctx.mostrar(html`<div class="planta-tela pilha" data-planta-sem-medidas>
    ${nota({ tipo: 'info', texto: AVISO_DA_PLANTA })}
    ${vazio({
      icone: 'compasso',
      titulo: 'Planta',
      texto: TEXTOS_DA_PLANTA.semMedidas,
      acoes: podeMudar
        ? botao({ rotulo: 'Informar as medidas', acao: 'planta-medidas', icone: 'lapis' })
        : botao({ rotulo: rotuloDeVoltarParaAObra(ctx.obra), href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'voltar' }),
    })}
    ${podeMudar ? html`<form class="cartao pilha-p planta-medidas" data-acao="planta-guardar-medidas" data-planta-form-medidas hidden>
      <p class="forte">Medidas da construção</p>
      ${campo({ rotulo: 'Largura (frente), em metros', nome: 'largura', modo: 'decimal', exemplo: '8,00', obrigatorio: true })}
      ${campo({ rotulo: 'Comprimento (fundo), em metros', nome: 'comprimento', modo: 'decimal', exemplo: '10,00', obrigatorio: true })}
      <p class="mudo pequeno">Só a planta usa estas medidas: a lista de material e o orçamento não mudam.</p>
      ${botao({ rotulo: 'Guardar as medidas', envia: true, icone: 'certo', largo: true })}
    </form>` : ''}
  </div>`);
}

/** Lê um número de metros escrito na tela ("8", "8,5", "8.50"). null quando não é número de 2 a 100 m. */
export function metrosDaTela(texto) {
  const t = String(texto ?? '').trim().replace(/\s*m$/i, '').replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 2 && n <= 100 ? n : null;
}

/**
 * A tela da planta: obra-<id>-planta.
 * @param {object} ctx contexto da tela (js/app.js)
 * @param {string} obraId
 */
export async function renderPlanta(ctx, obraId) {
  ctx.observar(['obras', 'locais', 'tijolos', 'revisoes', 'historico']);
  const obra = ctx.obra;
  if (!obra) return;
  const aplica = plantaSeAplica(tipoDaObra(obra));
  if (!aplica.aplica) {
    telaSemPlanta(ctx, obraId, aplica.motivo);
    return;
  }
  const gere = ctx.papel === 'titular' || ctx.papel === 'consultor';
  const podeMudar = gere && ctx.pode(ACAO_DE_CUIDAR);

  const [modelo, locais, revisoes, liberada, esperando, estadoDaIA, tabelaDeTijolos] = await Promise.all([
    bases.modelo(tipoDaObra(obra)).catch(() => null),
    dados.listar('locais', { obra: obraId }),
    dados.listar('revisoes', { obra: obraId }),
    arquitetonicaLiberada(obra),
    permissoes.aguardandoTitular(obraId).catch(() => []),
    ia.estado().catch(() => ({ ligada: false })),
    permissoes.tabelaDeTijolos().catch(() => null),
  ]);
  const entrada = entradaParaPlanta(obra, modelo, locais);
  const fogos = fogosDaObra(tipoDaObra(obra), obra.parametros);
  if (!temMedidas(entrada)) {
    telaSemMedidas(ctx, obraId, podeMudar);
    ligarAcoesDasMedidas(ctx, obraId);
    return;
  }

  const estado = estadoDe(obra);
  const tema = temaDaTela();
  const guardada = obra.planta && obra.planta.opcao && Array.isArray(obra.planta.opcao.pavimentos) ? obra.planta : null;
  const assinaturaAgora = assinaturaDaEntrada(entrada);
  const mudaram = Boolean(guardada && guardada.assinatura && guardada.assinatura !== assinaturaAgora);
  const projeto = projetoDoProfissional(revisoes);
  const titulo = projeto ? `Planta baixa: ${TEXTOS_DA_PLANTA.antesDoProjeto}` : 'Planta baixa';
  const hoje = dataNaTela(tempo.agora());
  const custo = ctx.permissao(ACAO_DA_PLANTA);
  // O número do botão: o custo de agora (a porta) ou, quando a porta ainda não cobra (antes da primeira compra), o
  // custo cheio da tabela dados/tijolos.json. Nunca um número escrito aqui (pedido 7 da m5 na junção do MVP, A2).
  const cheio = Math.max(0, Math.round(Number(acaoDaTabela(ACAO_DA_PLANTA, tabelaDeTijolos)?.custo) || 0));
  const doBotao = custo.custo > 0 ? custo.custo : cheio;
  const aguardando = esperando.some((h) => h.aguardandoTitular && h.aguardandoTitular.acao === ACAO_DA_PLANTA && h.alvo === alvoDaPlanta(obraId));

  // A opção escolhida, com os nomes de agora (a mesma regra e as mesmas preferências desenham igual).
  let escolhida = null;
  if (guardada && !mudaram) {
    const deNovo = gerar(entrada, guardada.preferencias).opcoes.find((x) => x.id === guardada.opcao.id);
    escolhida = deNovo && assinaturaDaOpcao(deNovo) === guardada.opcao.assinatura ? deNovo : guardada.opcao;
  }
  if (escolhida && estado.andar >= escolhida.pavimentos.length) estado.andar = 0;

  const opcoesDeAgora = () => gerar(entrada, estado.preferencias);
  // Estimativa primeiro (pedido do dono: "os caminhos têm que melhorar"): a opção escolhida leva direto ao 3D, sem
  // passar pela planta completa. Só com o 3D ligado nesta instalação e no tipo de obra que tem 3D.
  const ver3d = novidadeLigada('estimativaPrimeiro') && parteLigada('planta3d') && temReceita(tipoDaObra(obra));
  const oDasOpcoes = () => ({ obraId, tema, fogos, podeEscolher: podeMudar, escolhida: guardada && !mudaram ? guardada.opcao.assinatura : null, ver3d });

  const estudo = html`<div class="pilha-p" data-planta-estudo>
    ${mudaram ? html`<div data-medidas-mudaram>${nota({ tipo: 'alerta', texto: TEXTOS_DA_PLANTA.medidasMudaram })}</div>` : ''}
    ${podeMudar ? html`<div class="planta-preferencias pilha-p" data-planta-preferencias>
      <p class="rotulo">Como você quer</p>
      <div data-planta-chips-caixa>${chips(estado, podeMudar)}${linhaDoLido(estado)}</div>
      <form class="pilha-p" data-acao="planta-descrever" data-planta-descrever>
        ${campoComVoz({ tipo: 'textarea', nome: 'descricao', rotulo: 'Descrever como você quer', exemplo: 'Ex.: cozinha americana e a suíte no fundo', linhas: 2, maximo: 500 })}
        ${estadoDaIA.ligada ? linhaDePrivacidade() : ''}
        ${botao({ rotulo: 'Entender o pedido', envia: true, tipo: 'secundario', icone: 'certo', largo: true })}
        <div data-planta-ia-estado></div>
      </form>
    </div>` : (gere ? '' : html`<p class="mudo pequeno">${TEXTOS_DA_PLANTA.soQuemGere}</p>`)}
    <div data-planta-opcoes-caixa>${blocoDasOpcoes(opcoesDeAgora(), oDasOpcoes())}</div>
  </div>`;

  let completa;
  if (liberada && escolhida) {
    completa = html`<div class="pilha-p" data-planta-liberada>
      <p class="forte">Opção ${escolhida.id}: ${escolhida.nome}</p>
      ${visor(escolhida, estado.andar, { titulo, data: hoje, tema, fogos })}
      ${secao('Quadro de áreas', quadroDeAreas(escolhida))}
      ${gere ? secao('Arquivos', blocoDosArquivos(escolhida, (chave) => estado.prontos[`${escolhida.assinatura}|${chave}`])) : ''}
      ${secao('Desenhos do estudo', blocoDosDesenhosNaPlanta(obraId))}
      ${parteLigada('planta3d') ? botao({ rotulo: 'Ver a planta em 3D', href: `#${rotaDaObra(obraId, 'planta-3d')}`, tipo: 'secundario', icone: 'cubo', largo: true, dados: { caminho: 'planta-3d' } }) : ''}
    </div>`;
  } else {
    const fechada = obra.situacao === 'fechada';
    const podeLiberar = gere && !fechada && (custo.ok || custo.motivo === 'tijolos' || custo.motivo === 'primeira-compra');
    let corpo;
    if (mudaram) corpo = html`<p data-escolha-de-novo>${TEXTOS_DA_PLANTA.medidasMudaramCompleta}</p>`;
    else if (!escolhida) corpo = html`<p data-escolha-primeiro>${TEXTOS_DA_PLANTA.escolha}</p>`;
    else if (liberada) corpo = '';
    else {
      corpo = html`<div class="pilha-p" data-planta-trava>
        <p>${TEXTOS_DA_PLANTA.oQueTem}</p>
        <p class="mudo pequeno">${TEXTOS_DA_PLANTA.umaVez}</p>
        ${gere ? linhaValor('Custo', textoDoCusto(custo)) : ''}
        ${aguardando ? html`<div data-aguardando-titular>${nota({ tipo: 'alerta', texto: TEXTOS_DA_PLANTA.aguardando })}</div>` : ''}
        ${podeLiberar ? html`<button class="botao botao-primario botao-largo" type="button" data-acao="planta-liberar" data-principal>${doBotao > 0 ? tijolosComIcone(doBotao, `Ver a planta completa · ${tijolosDoApp(doBotao)}`) : 'Ver a planta completa'}</button>` : ''}
        ${gere ? '' : html`<p class="mudo pequeno">${TEXTOS_DA_PLANTA.soQuemGere}</p>`}
      </div>`;
    }
    completa = html`<div class="pilha-p" data-planta-completa-fechada>${corpo}</div>`;
  }

  ctx.mostrar(html`<div class="planta-tela pilha" data-planta-tela>
    <div data-aviso-da-planta>${nota({ tipo: 'info', texto: AVISO_DA_PLANTA })}</div>
    ${linkDosTermos()}
    ${projeto ? html`<div data-antes-do-projeto>${nota({ tipo: 'alerta', titulo: 'Esta obra já tem o projeto do profissional.', texto: `${textoDoProjetoDaObra(projeto)}. O projeto aprovado é o projeto da obra. Este desenho é o ${TEXTOS_DA_PLANTA.antesDoProjeto}.` })}
      ${botao({ rotulo: 'Ver o projeto da obra', href: `#${rotaDaObra(obraId, 'projetos')}`, tipo: 'secundario', icone: 'avancar' })}</div>` : ''}
    ${secao('Estudo · grátis', estudo, projeto ? etiqueta(TEXTOS_DA_PLANTA.antesDoProjeto, 'alerta') : '')}
    ${secao('Planta completa', completa)}
  </div>`);

  const visorLigado = liberada && escolhida ? ligarVisor(ctx.raiz, estado) : null;
  if (visorLigado) ctx.aoSair(() => visorLigado.parar());
  ligarSetas(ctx.raiz.querySelector('[data-planta-opcoes-caixa]'));

  const redesenharEstudo = () => {
    const caixaChips = ctx.raiz.querySelector('[data-planta-chips-caixa]');
    if (caixaChips) caixaChips.innerHTML = html`${chips(estado, podeMudar)}${linhaDoLido(estado)}`.toString();
    const caixa = ctx.raiz.querySelector('[data-planta-opcoes-caixa]');
    if (caixa) caixa.innerHTML = blocoDasOpcoes(opcoesDeAgora(), oDasOpcoes()).toString();
  };

  const fazerArquivo = async (chave) => {
    const [tipo, n] = chave.split('-');
    const andar = Number(n) || 0;
    const o = { titulo, data: hoje, dia: tempo.diaLocal(), quando: dataHoraNaTela(tempo.agora()), antesDoProjeto: Boolean(projeto), simulado: sessao.emVerComo(), fogos };
    if (tipo === 'pdf') return pdfDaPlanta(escolhida, { ...o, titulo: 'Planta baixa' }); // o carimbo do PDF já tem a linha do "antes do projeto"
    if (tipo === 'dxf') return dxfDoAndar(escolhida, andar, o);
    return pngDoAndar(escolhida, andar, o);
  };

  ctx.acoes({
    'planta-preferencia': (el) => {
      if (!podeMudar) return;
      estado.preferencias = alternarPreferencia(estado.preferencias, el.dataset.preferencia);
      if (estado.lidas && estado.lidas.chaves) estado.lidas = { ...estado.lidas, chaves: estado.lidas.chaves.filter((c) => c !== el.dataset.preferencia) };
      redesenharEstudo();
      const novo = ctx.raiz.querySelector(`[data-acao=planta-preferencia][data-preferencia="${el.dataset.preferencia}"]`);
      if (novo) novo.focus({ preventScroll: true });
    },
    'planta-descrever': async (form, evento, valores) => {
      if (!podeMudar) return;
      const texto = String((valores && valores.descricao) || '').trim();
      const lugar = form.querySelector('[data-planta-ia-estado]');
      if (!texto) {
        aviso('Escreva ou fale como você quer a planta.', { tipo: 'erro' });
        return;
      }
      if (lugar) lugar.replaceChildren();
      let lido = null;
      let avisoDaIA = '';
      const e = await ia.estado().catch(() => ({ ligada: false }));
      if (e.ligada) {
        const pessoas = await nomesDasPessoasDaObra(obraId);
        const r = await ia.entenderPlanta(texto, { ...pensandoEm(lugar), pessoas });
        if (r.cancelado) return;
        if (r.ok) lido = { origem: 'ia', preferencias: r.preferencias, chaves: r.lidas, aviso: r.aviso || '' };
        else avisoDaIA = r.aviso || '';
      }
      if (!lido) {
        const p = preferenciasPorPalavras(texto);
        lido = { origem: 'regras', preferencias: p.preferencias, chaves: p.lidas, aviso: avisoDaIA };
      }
      const novas = limparPreferencias({ ...estado.preferencias, ...lido.preferencias });
      // false da IA vale como "sem preferência" nos botões (o botão ligado é o "sim").
      for (const [chave, valor] of Object.entries(novas)) if (valor === false) delete novas[chave];
      estado.preferencias = novas;
      estado.lidas = { origem: lido.origem, chaves: lido.chaves.filter((c) => novas[c] !== undefined), aviso: lido.aviso };
      redesenharEstudo();
    },
    'planta-usar': async (el) => {
      const r = opcoesDeAgora().opcoes.find((x) => x.id === el.dataset.escolher);
      if (!r) return;
      const d = await permissoes.podeFazer(ACAO_DE_CUIDAR, { obra: obraId });
      if (!d.ok) {
        aviso(d.texto || 'O seu papel nesta obra não permite isso.', { tipo: 'erro' });
        return;
      }
      const preferencias = limparPreferencias(estado.preferencias);
      await dados.alterar('obras', obraId, (o) => ({
        ...o,
        planta: {
          ...(o.planta && typeof o.planta === 'object' ? o.planta : {}),
          opcao: r,
          preferencias,
          assinatura: assinaturaAgora,
          escolhidaEm: tempo.agora(),
        },
      }));
      await sessao.registrar(obraId, `escolheu a opção ${r.id} da planta (${r.nome})`, `obras/${obraId}`);
      estado.andar = 0;
      aviso(`Opção ${r.id} guardada na ${emEstimativa(obra) ? 'estimativa' : 'obra'}.`, { tipo: 'ok' });
    },
    'planta-liberar': async () => {
      if (!escolhida) return;
      const r = await permissoes.fazerComCusto(ACAO_DA_PLANTA, { obra: obraId, alvo: alvoDaPlanta(obraId), motivo: `Planta arquitetônica: ${obra.nome || 'obra'}` }, async () => {
        await dados.alterar('obras', obraId, (o) => ({
          ...o,
          planta: { ...(o.planta && typeof o.planta === 'object' ? o.planta : {}), arquitetonicaEm: (o.planta && o.planta.arquitetonicaEm) || tempo.agora() },
        }));
        await sessao.registrar(obraId, 'abriu a planta arquitetônica', `obras/${obraId}`);
      });
      if (r.ok && r.repetido) {
        await dados.alterar('obras', obraId, (o) => ({
          ...o,
          planta: { ...(o.planta && typeof o.planta === 'object' ? o.planta : {}), arquitetonicaEm: (o.planta && o.planta.arquitetonicaEm) || tempo.agora() },
        }));
      }
      if (r.ok) ctx.atualizar();
    },
    // Ver o desenho (trocar de andar, zoom) não muda nada: os nomes são os das outras telas de leitura
    // (abas, afastar, aproximar, ajustar), que valem também na obra fechada.
    aba: (el) => {
      const n = Number(el.dataset.id);
      if (!escolhida || !Number.isInteger(n) || n < 0 || n >= escolhida.pavimentos.length) return;
      estado.andar = n;
      ctx.atualizar();
    },
    afastar: () => { if (visorLigado) visorLigado.zoom('menos'); },
    aproximar: () => { if (visorLigado) visorLigado.zoom('mais'); },
    ajustar: () => { if (visorLigado) visorLigado.zoom('ajustar'); },
    'planta-gerar': async (el) => {
      if (!gere || !escolhida || !liberada) return;
      const chave = el.dataset.arquivo;
      const guardar = `${escolhida.assinatura}|${chave}`;
      // A tela pode redesenhar enquanto o arquivo é montado: acha o bloco de agora pela chave.
      const bloco = () => ctx.raiz.querySelector(`[data-arquivo="${chave}"]`);
      const estadoDoBloco = () => (bloco() ? bloco().querySelector('[data-estado-do-arquivo]') : null);
      el.disabled = true;
      if (estadoDoBloco()) estadoDoBloco().innerHTML = nota({ tipo: 'info', texto: 'Montando o arquivo…' }).toString();
      try {
        estado.prontos[guardar] = await fazerArquivo(chave);
      } catch (erro) {
        console.error('Erro ao montar o arquivo da planta:', erro);
        const gerar = bloco() && bloco().querySelector('[data-acao=planta-gerar]');
        if (gerar) gerar.disabled = false;
        if (estadoDoBloco()) estadoDoBloco().innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para montar o arquivo. Tente de novo.' }).toString();
        return;
      }
      const agora = bloco();
      if (!agora) return;
      agora.querySelector('[data-estado-do-arquivo]').innerHTML = linhaDoPronto(chave, estado.prontos[guardar]).toString();
      const gerar = agora.querySelector('[data-acao=planta-gerar]');
      if (gerar) gerar.outerHTML = botaoDeEnviar(chave).toString();
      const enviar = agora.querySelector('[data-acao=planta-enviar]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'planta-enviar': async (el) => {
      if (!escolhida) return;
      const chave = el.dataset.arquivo;
      const pronto = estado.prontos[`${escolhida.assinatura}|${chave}`];
      if (!pronto) return;
      const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: 'Planta baixa', avisar: false });
      const lugar = ctx.raiz.querySelector(`[data-arquivo="${chave}"] [data-estado-do-arquivo]`);
      if (!lugar) return;
      if (r.como === 'indisponivel') {
        lugar.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui.' })}</div>`.toString();
      } else if (r.como !== 'desistiu') {
        // Dentro do Claude o .dxf pode sair dentro de um .zip (js/compartilhar.js): a nota diz.
        const texto = r.zip ? r.texto : (r.como === 'baixado' ? 'Arquivo salvo.' : 'Arquivo enviado.');
        lugar.innerHTML = html`<div data-arquivo-entregue="${chave}"${r.zip ? cru(' data-em-zip') : ''}>${nota({ tipo: 'ok', texto })}</div>`.toString();
      }
    },
  });
}

function ligarAcoesDasMedidas(ctx, obraId) {
  ctx.acoes({
    'planta-medidas': () => {
      const form = ctx.raiz.querySelector('[data-planta-form-medidas]');
      if (!form) return;
      form.hidden = false;
      const primeiro = form.querySelector('input');
      if (primeiro) primeiro.focus();
    },
    'planta-guardar-medidas': async (form, evento, valores) => {
      const largura = metrosDaTela(valores.largura);
      const comprimento = metrosDaTela(valores.comprimento);
      if (largura === null || comprimento === null) {
        aviso('Escreva a largura e o comprimento em metros, de 2 a 100 (por exemplo 8,50).', { tipo: 'erro' });
        return;
      }
      const d = await permissoes.podeFazer(ACAO_DE_CUIDAR, { obra: obraId });
      if (!d.ok) {
        aviso(d.texto || 'O seu papel nesta obra não permite isso.', { tipo: 'erro' });
        return;
      }
      await dados.alterar('obras', obraId, (o) => ({
        ...o,
        planta: {
          ...(o.planta && typeof o.planta === 'object' ? o.planta : {}),
          medidas: { largura: Math.round(largura * 100), comprimento: Math.round(comprimento * 100) },
        },
      }));
      await sessao.registrar(obraId, `informou as medidas da construção para a planta (${metros(Math.round(largura * 100))} × ${metros(Math.round(comprimento * 100))} m)`, `obras/${obraId}`);
    },
  });
}

/**
 * As rotas desta área (registradas pela lista de rotas da obra, js/telas/obra.js). A planta é feita de verdade pelo
 * app (sem selo de simulação) e não mostra preço nem número de exemplo: sem a marca "preço de exemplo".
 */
export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-planta$/,
    titulo: 'Planta',
    simulado: false,
    exemplo: false,
    render: renderPlanta,
    menu: { rotulo: 'Planta', sub: 'Estudo grátis e a planta completa', icone: 'compasso', ordem: 39, se: mostraPlanta },
  },
];
