// Kit de tela: escapar texto, formatos, componentes e os avisos próprios do app.
// Pensado para celular de 360 px e para quem lê pouco: botões grandes, textos curtos.
// Nada aqui usa alert, confirm ou prompt do navegador.
// As funções de texto e de formato não tocam na tela e podem ser usadas em qualquer lugar.

import * as tempo from './tempo.js';
import { paraCentavos } from './nucleo/dinheiro.js';

// ───────────────────────── texto seguro ─────────────────────────

const TROCAS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

/** Escapa um texto para pôr dentro de HTML (conteúdo ou atributo entre aspas). null e undefined viram ''. */
export function esc(valor) {
  if (valor === null || valor === undefined) return '';
  return String(valor).replace(/[&<>"'`]/g, (c) => TROCAS[c]);
}

/** Pedaço de HTML que já está seguro. Só html`…` e cru() criam. */
export class Trecho {
  constructor(texto) {
    this.texto = texto;
    Object.freeze(this);
  }

  toString() {
    return this.texto;
  }
}

function seguro(valor) {
  if (valor instanceof Trecho) return valor.texto;
  if (Array.isArray(valor)) return valor.map(seguro).join('');
  if (valor === null || valor === undefined || valor === false || valor === true) return '';
  return esc(valor);
}

/**
 * Monta HTML escapando tudo que entra: html`<p>${nome}</p>`.
 * Valores comuns são escapados; outro html`…` entra como está; listas são juntadas; null, undefined e false somem.
 * @returns {Trecho}
 */
export function html(partes, ...valores) {
  let saida = partes[0];
  for (let i = 0; i < valores.length; i += 1) saida += seguro(valores[i]) + partes[i + 1];
  return new Trecho(saida);
}

/** Marca um HTML como seguro SEM escapar. Use só com texto escrito no código, nunca com texto de fora. */
export function cru(textoHtml) {
  return new Trecho(String(textoHtml));
}

// ───────────────────────── formatos ─────────────────────────

function agrupar(inteiroTexto) {
  return inteiroTexto.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Centavos inteiros para "R$ 1.234,56". Valor que não é número vira "—". */
export function dinheiro(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return '—';
  const valor = Math.round(centavos);
  const abs = Math.abs(valor);
  const texto = `R$ ${agrupar(String(Math.floor(abs / 100)))},${String(abs % 100).padStart(2, '0')}`;
  return valor < 0 ? `-${texto}` : texto;
}

/**
 * Texto digitado ("1.234,56", "R$ 150", "12,5") para centavos inteiros, pela mesma regra de nucleo/dinheiro.js
 * (paraCentavos). Devolve null se não der para ler: letra no meio, valor negativo ou grande demais nunca viram
 * outro número (achado da conferência do Marco 1: "1.000.5" e "12abc" eram lidos como outro valor).
 */
export function lerDinheiro(texto) {
  const centavos = paraCentavos(typeof texto === 'string' ? texto.trim() : texto);
  return centavos === null || centavos < 0 || !Number.isSafeInteger(centavos) ? null : centavos;
}

/** Pontos inteiros para "40%". */
export function percentual(pontos) {
  if (typeof pontos !== 'number' || !Number.isFinite(pontos)) return '—';
  return `${Math.round(pontos)}%`;
}

/** Número no jeito brasileiro: 1234.5 vira "1.234,5". No máximo `casas` casas, sem zeros sobrando. */
export function numero(valor, casas = 2) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '—';
  const fator = 10 ** casas;
  const arredondado = Math.round(Math.abs(valor) * fator) / fator;
  const [inteiro, fracao = ''] = arredondado.toFixed(casas).split('.');
  const resto = fracao.replace(/0+$/, '');
  const texto = agrupar(inteiro) + (resto ? `,${resto}` : '');
  return valor < 0 && arredondado !== 0 ? `-${texto}` : texto;
}

/** Texto digitado no jeito brasileiro ("1.234,5", "10", "0,5") para número. Devolve null se não der para ler. */
export function lerNumero(texto) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null;
  if (typeof texto !== 'string') return null;
  let limpo = texto.replace(/[^\d,.-]/g, '');
  if (!/\d/.test(limpo)) return null;
  const negativo = limpo.startsWith('-');
  limpo = limpo.replace(/-/g, '');
  if (limpo.includes(',')) {
    limpo = limpo.replace(/\./g, '').replace(',', '.').replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpo)) {
    limpo = limpo.replace(/\./g, '');
  }
  const valor = Number(limpo);
  if (!Number.isFinite(valor)) return null;
  return negativo ? -valor : valor;
}

/** Quantidade com unidade: quantidade(10, 'sc') → "10 sc". */
export function quantidade(valor, unidade) {
  return unidade ? `${numero(valor)} ${unidade}` : numero(valor);
}

function partesDoDia(valor) {
  if (typeof valor === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
    if (m) return { ano: m[1], mes: m[2], dia: m[3] };
  }
  const d = valor instanceof Date ? valor : new Date(valor);
  if (valor === null || valor === undefined || valor === '' || Number.isNaN(d.getTime())) return null;
  return {
    ano: String(d.getFullYear()),
    mes: String(d.getMonth() + 1).padStart(2, '0'),
    dia: String(d.getDate()).padStart(2, '0'),
    hora: String(d.getHours()).padStart(2, '0'),
    minuto: String(d.getMinutes()).padStart(2, '0'),
    objeto: d,
  };
}

/** Dia ("2026-03-09") ou instante ISO para "09/03/2026". Sem data: "—". */
export function data(valor) {
  const p = partesDoDia(valor);
  return p ? `${p.dia}/${p.mes}/${p.ano}` : '—';
}

/** Dia ou instante para "09/03". */
export function dataCurta(valor) {
  const p = partesDoDia(valor);
  return p ? `${p.dia}/${p.mes}` : '—';
}

/** Instante ISO para "09/03/2026 14:05". */
export function dataHora(valor) {
  const p = partesDoDia(new Date(valor));
  return p ? `${p.dia}/${p.mes}/${p.ano} ${p.hora}:${p.minuto}` : '—';
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Mês ("2026-03") para "março de 2026". */
export function mes(valor) {
  const m = /^(\d{4})-(\d{2})/.exec(String(valor || ''));
  if (!m || !MESES[Number(m[2]) - 1]) return '—';
  return `${MESES[Number(m[2]) - 1]} de ${m[1]}`;
}

/** Dia ("2026-03-06") para o nome do dia da semana ("sexta"). Aceita também o número (0 = domingo). */
export function diaDaSemana(valor) {
  if (typeof valor === 'number') return DIAS[valor] || '—';
  const p = partesDoDia(valor);
  if (!p) return '—';
  return DIAS[new Date(Number(p.ano), Number(p.mes) - 1, Number(p.dia)).getDay()];
}

/** O dia de hoje no relógio do aparelho, como "AAAA-MM-DD". */
export function hoje() {
  return tempo.diaLocal();
}

/** O instante de agora, em ISO completo. */
export function agora() {
  return tempo.agora();
}

/** Tamanho de arquivo: 1536000 vira "1,5 MB". */
export function tamanho(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${numero(bytes / 1024, 0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${numero(bytes / (1024 * 1024), 1)} MB`;
  return `${numero(bytes / (1024 * 1024 * 1024), 1)} GB`;
}

/** Só os dígitos de um texto. */
export function digitos(texto) {
  return String(texto ?? '').replace(/\D/g, '');
}

/** Celular para a tela: "00000000000" vira "(00) 00000-0000". */
export function celular(texto) {
  const d = digitos(texto).replace(/^55(?=\d{10,11}$)/, '');
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}

/** CPF mascarado para as telas em que ele não pode aparecer inteiro: "***.456.789-**". Vazio: "CPF não informado". */
export function cpfMascarado(cpf) {
  const d = digitos(cpf);
  if (!d) return 'CPF não informado';
  if (d.length !== 11) return '***.***.***-**';
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
}

// ───────────────────────── selos ─────────────────────────

/** Texto de cada selo. Use o mesmo texto em PDF, CSV e mensagem. */
export const TEXTO_SELO = Object.freeze({
  simulacao: 'simulação',
  exemplo: 'preço de exemplo',
  estimado: 'estimado',
  confirmado: 'confirmado',
  simulado: 'simulado neste aparelho',
  teste: 'versão de teste',
});

/**
 * Selo pequeno ao lado de um valor ou no topo de uma tela.
 * selo('simulacao') · selo('exemplo') · selo('estimado') · selo('confirmado', 'confirmado por Ana') · selo('simulado')
 * @param {'simulacao'|'exemplo'|'estimado'|'confirmado'|'simulado'|'teste'} tipo
 * @param {string} [texto] troca o texto padrão (por exemplo "valores de exemplo")
 */
export function selo(tipo, texto) {
  const t = Object.hasOwn(TEXTO_SELO, tipo) ? tipo : 'exemplo';
  return html`<span class="selo selo-${t}" data-selo="${t}">${texto || TEXTO_SELO[t]}</span>`;
}

/** Etiqueta pequena e neutra, para situações que não são selo ("fechada", "urgente", "novo"). */
export function etiqueta(texto, tom = 'neutro') {
  const t = ['neutro', 'ok', 'alerta', 'perigo'].includes(tom) ? tom : 'neutro';
  return html`<span class="selo etiqueta etiqueta-${t}">${texto}</span>`;
}

// ───────────────────────── ícones ─────────────────────────

const DESENHOS = {
  voltar: '<path d="M15 5l-7 7 7 7"/>',
  avancar: '<path d="M9 5l7 7-7 7"/>',
  fechar: '<path d="M6 6l12 12M18 6L6 18"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  menos: '<path d="M5 12h14"/>',
  certo: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  casa: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
  carrinho: '<path d="M3 4h2.5l2.2 10.5h9.6L19.5 7H7"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  camera: '<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.2"/>',
  equipe: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9.5" r="2.3"/><path d="M16.5 14.2c2.2.2 3.6 1.7 4 4.3"/>',
  grade: '<circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
  olho: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  tijolo: '<path d="M3 6h18v12H3z"/><path d="M3 12h18M9 6v6M15 12v6"/>',
  ajustes: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  alerta: '<path d="M12 4l9 16H3z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.8v.3"/>',
  copiar: '<path d="M9 9h10v11H9z"/><path d="M5 15V4h10"/>',
  enviar: '<path d="M4 12l16-7-6 16-3-6.5z"/>',
  compartilhar: '<path d="M12 15V4M8 7.5L12 4l4 3.5"/><path d="M5 12v8h14v-8"/>',
  baixar: '<path d="M12 4v11M8 11.5l4 3.5 4-3.5"/><path d="M5 19h14"/>',
  lixeira: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7"/>',
  lapis: '<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/>',
  documento: '<path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4M9 12h6M9 16h6"/>',
  calendario: '<path d="M4 6h16v14H4z"/><path d="M4 10h16M8 3.5v4M16 3.5v4"/>',
  relogio: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  loja: '<path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6z"/><path d="M10 20v-5h4v5"/>',
  moeda: '<circle cx="12" cy="12" r="8.5"/><path d="M14.5 9.2c-.5-.9-1.4-1.4-2.5-1.4-1.5 0-2.6.8-2.6 2 0 2.9 5.4 1.4 5.4 4.3 0 1.2-1.2 2.1-2.8 2.1-1.2 0-2.2-.5-2.8-1.5M12 6v1.8M12 16.2V18"/>',
  mensagem: '<path d="M4 5h16v11H9l-5 4z"/>',
  cadeado: '<path d="M6 11h12v9H6z"/><path d="M8.5 11V8a3.5 3.5 0 017 0v3"/>',
  semSinal: '<path d="M4 4l16 16"/><path d="M8.5 15.5a5 5 0 017 0M5 12a10 10 0 014-2.4M19 12a10 10 0 00-5-2.8"/><circle cx="12" cy="19" r=".8"/>',
  pessoa: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.7-3.8 3.2-6 7-6s6.3 2.2 7 6"/>',
  obra: '<path d="M3 20h18M5 20V9l7-5 7 5v11"/><path d="M9 20v-6h6v6M9 10h6"/>',
  lista: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r=".9"/><circle cx="4" cy="12" r=".9"/><circle cx="4" cy="18" r=".9"/>',
  grafico: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
  lua: '<path d="M19.5 14.5A8 8 0 019.5 4.5a8 8 0 1010 10z"/>',
  sair: '<path d="M10 4H5v16h5M14 8l4 4-4 4M9 12h9"/>',
  recarregar: '<path d="M19 12a7 7 0 11-2.2-5.1M19 4.5V8h-3.5"/>',
  pontos: '<circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/>',
};

/** Ícone de linha, em SVG, na cor do texto. nomes: ver DESENHOS neste arquivo. */
export function icone(nome, classe = '') {
  const desenho = Object.hasOwn(DESENHOS, nome) ? DESENHOS[nome] : DESENHOS.info;
  return cru(`<svg class="icone ${esc(classe)}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${desenho}</svg>`);
}

/** Nomes dos ícones que existem. */
export const ICONES = Object.freeze(Object.keys(DESENHOS));

/** Logo VLR em SVG. As letras usam a cor do texto; a barra usa o degradê da marca. */
export function logo(classe = '') {
  return cru(`<svg class="logo ${esc(classe)}" viewBox="518 473 359 169" role="img" aria-label="VLR"><defs><linearGradient id="vlr-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8B3DFF"/><stop offset="1" stop-color="#2F6BFF"/></linearGradient></defs><path fill="currentColor" d="M518 515H575L606 596L639 515H693L635 642H577Z"/><rect fill="url(#vlr-g)" x="699" y="473" width="49" height="169"/><path fill="currentColor" d="M760 515H811L817 548C826 524 840 511 862 511C868 511 873 512 877 513V555C870 554 860 552 852 552C830 552 819 565 819 592V642H768V560Z"/></svg>`);
}

// ───────────────────────── componentes (devolvem HTML seguro) ─────────────────────────

function atributosDeDados(dados) {
  if (!dados) return cru('');
  return cru(Object.entries(dados)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` data-${esc(String(k).replace(/[^a-zA-Z0-9-]/g, ''))}="${esc(v)}"`).join(''));
}

/**
 * Botão grande (alvo de 48 px).
 * @param {{rotulo: string, acao?: string, tipo?: 'primario'|'secundario'|'texto'|'perigo', icone?: string,
 *   dados?: object, largo?: boolean, desligado?: boolean, envia?: boolean, href?: string, nome?: string}} o
 *   acao: nome tratado por ligar(); dados: vira data-…; envia: botão de enviar formulário; href: vira link.
 */
export function botao(o) {
  const tipo = ['primario', 'secundario', 'texto', 'perigo'].includes(o.tipo) ? o.tipo : 'primario';
  const classes = `botao botao-${tipo}${o.largo ? ' botao-largo' : ''}`;
  const dentro = html`${o.icone ? icone(o.icone) : ''}<span>${o.rotulo}</span>`;
  if (o.href) {
    return html`<a class="${classes}" href="${o.href}"${o.acao ? cru(` data-acao="${esc(o.acao)}"`) : ''}${atributosDeDados(o.dados)}>${dentro}</a>`;
  }
  return html`<button class="${classes}" type="${o.envia ? 'submit' : 'button'}"${o.acao ? cru(` data-acao="${esc(o.acao)}"`) : ''}${o.nome ? cru(` name="${esc(o.nome)}"`) : ''}${atributosDeDados(o.dados)}${o.desligado ? cru(' disabled') : ''}>${dentro}</button>`;
}

/** Botão redondo só com ícone. rotulo é lido por leitor de tela. */
export function botaoIcone(o) {
  return html`<button class="botao-icone" type="button" aria-label="${o.rotulo}" title="${o.rotulo}"${o.acao ? cru(` data-acao="${esc(o.acao)}"`) : ''}${atributosDeDados(o.dados)}${o.desligado ? cru(' disabled') : ''}>${icone(o.icone)}</button>`;
}

/**
 * Cartão.
 * @param {{titulo?: string, sub?: string, selos?: Trecho|Trecho[], conteudo?: Trecho|string, rodape?: Trecho, destaque?: boolean}} o
 */
export function cartao(o) {
  return html`<section class="cartao${o.destaque ? ' cartao-destaque' : ''}">
    ${o.titulo || o.selos ? html`<header class="cartao-topo"><div class="cartao-titulos">${o.titulo ? html`<h3>${o.titulo}</h3>` : ''}${o.sub ? html`<p class="mudo">${o.sub}</p>` : ''}</div>${o.selos ? html`<div class="selos">${o.selos}</div>` : ''}</header>` : ''}
    ${o.conteudo ? html`<div class="cartao-corpo">${o.conteudo}</div>` : ''}
    ${o.rodape ? html`<footer class="cartao-rodape">${o.rodape}</footer>` : ''}
  </section>`;
}

/** O selo (ou a lista de selos) tem algo para mostrar? */
function temSelo(selos) {
  if (Array.isArray(selos)) return selos.some(temSelo);
  return selos !== undefined && selos !== null && selos !== false && selos !== '' && String(selos) !== '';
}

/**
 * Lista de linhas grandes. Linha com acao ou href vira botão ou link de tela inteira.
 * Cada linha: ícone à esquerda (sempre do mesmo tamanho), título e uma linha de detalhe (`sub`); à direita, o valor
 * (`lado`) e, embaixo dele, os selos (limpeza visual: os selos não abrem uma terceira linha de texto).
 * @param {{titulo: string, sub?: string, lado?: string|Trecho, selos?: Trecho|Trecho[], icone?: string,
 *   acao?: string, dados?: object, href?: string}[]} itens
 */
export function lista(itens) {
  const linhas = (itens || []).map((i) => {
    const comLado = i.lado !== undefined && i.lado !== null && i.lado !== '';
    const comSelo = temSelo(i.selos);
    const fim = comLado || comSelo
      ? html`<span class="lista-fim">${comSelo ? html`<span class="selos">${i.selos}</span>` : ''}${comLado ? html`<span class="lista-lado">${i.lado}</span>` : ''}</span>`
      : '';
    const dentro = html`${i.icone ? html`<span class="lista-icone">${icone(i.icone)}</span>` : ''}
      <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${i.titulo}</span>${i.sub ? html`<span class="lista-sub">${i.sub}</span>` : ''}</span>
      ${fim}</span>
      ${i.acao || i.href ? html`<span class="lista-seta">${icone('avancar')}</span>` : ''}`;
    if (i.href) return html`<li><a class="lista-item lista-toque" href="${i.href}"${atributosDeDados(i.dados)}>${dentro}</a></li>`;
    if (i.acao) return html`<li><button class="lista-item lista-toque" type="button" data-acao="${i.acao}"${atributosDeDados(i.dados)}>${dentro}</button></li>`;
    return html`<li><div class="lista-item"${atributosDeDados(i.dados)}>${dentro}</div></li>`;
  });
  return html`<ul class="lista">${linhas}</ul>`;
}

let contadorDeCampos = 0;

/**
 * Campo de formulário com rótulo.
 * @param {{rotulo: string, nome: string, tipo?: string, valor?: string|number, dica?: string, erro?: string,
 *   obrigatorio?: boolean, modo?: string, exemplo?: string, opcoes?: {valor: string, rotulo: string}[],
 *   linhas?: number, maximo?: number, completar?: string, marcado?: boolean}} o
 *   tipo: 'text' (padrão), 'tel', 'number', 'date', 'time', 'email', 'password', 'select', 'textarea', 'checkbox'
 *   modo: teclado do celular ('numeric', 'decimal', 'tel'); exemplo: texto de exemplo dentro do campo
 */
export function campo(o) {
  contadorDeCampos += 1;
  const id = `campo-${contadorDeCampos}`;
  const tipo = o.tipo || 'text';
  const valor = o.valor === undefined || o.valor === null ? '' : o.valor;
  const comuns = cru(` id="${id}" name="${esc(o.nome)}"${o.obrigatorio ? ' required' : ''}${o.dica || o.erro ? ` aria-describedby="${id}-dica"` : ''}${o.erro ? ' aria-invalid="true"' : ''}`);
  let entrada;
  if (tipo === 'checkbox') {
    return html`<label class="campo campo-marca" for="${id}"><input type="checkbox"${comuns}${o.marcado || o.valor === true ? cru(' checked') : ''}><span>${o.rotulo}</span></label>`;
  }
  if (tipo === 'select') {
    entrada = html`<select class="entrada"${comuns}>${(o.opcoes || []).map((op) => html`<option value="${op.valor}"${String(op.valor) === String(valor) ? cru(' selected') : ''}>${op.rotulo}</option>`)}</select>`;
  } else if (tipo === 'textarea') {
    entrada = html`<textarea class="entrada" rows="${o.linhas || 3}"${comuns}${o.maximo ? cru(` maxlength="${Number(o.maximo)}"`) : ''}${o.exemplo ? cru(` placeholder="${esc(o.exemplo)}"`) : ''}>${valor}</textarea>`;
  } else {
    entrada = html`<input class="entrada" type="${tipo}" value="${valor}"${comuns}${o.modo ? cru(` inputmode="${esc(o.modo)}"`) : ''}${o.maximo ? cru(` maxlength="${Number(o.maximo)}"`) : ''}${o.exemplo ? cru(` placeholder="${esc(o.exemplo)}"`) : ''} autocomplete="${o.completar || 'off'}">`;
  }
  return html`<div class="campo"><label class="campo-rotulo" for="${id}">${o.rotulo}</label>${entrada}${o.erro ? html`<p class="campo-erro" id="${id}-dica">${o.erro}</p>` : (o.dica ? html`<p class="campo-dica" id="${id}-dica">${o.dica}</p>` : '')}</div>`;
}

/**
 * Abas. Cada aba é um botão com data-acao (padrão "aba") e data-id.
 * @param {{itens: {id: string, rotulo: string, contagem?: number}[], ativa: string, acao?: string}} o
 */
export function abas(o) {
  return html`<div class="abas" role="tablist">${(o.itens || []).map((a) => html`<button class="aba" type="button" role="tab" aria-selected="${a.id === o.ativa ? 'true' : 'false'}" data-acao="${o.acao || 'aba'}" data-id="${a.id}">${a.rotulo}${typeof a.contagem === 'number' ? html` <span class="aba-contagem">${a.contagem}</span>` : ''}</button>`)}</div>`;
}

/**
 * Barra de progresso de 0 a 100.
 * A largura vem do CSS (.progresso-barra[data-valor="37"]): a página não aceita style="" escrito no HTML.
 * @param {{valor: number, rotulo?: string, detalhe?: string}} o
 */
export function progresso(o) {
  const v = Math.max(0, Math.min(100, Math.round(Number(o.valor) || 0)));
  return html`<div class="progresso"><div class="progresso-topo">${o.rotulo ? html`<span class="progresso-rotulo">${o.rotulo}</span>` : ''}<span class="progresso-valor">${o.detalhe || `${v}%`}</span></div><div class="progresso-trilho" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${v}"${o.rotulo ? cru(` aria-label="${esc(o.rotulo)}"`) : ''}><div class="progresso-barra" data-valor="${v}"></div></div></div>`;
}

/**
 * Estado vazio: quando a tela ainda não tem nada para mostrar.
 * @param {{icone?: string, titulo: string, texto?: string, acoes?: Trecho|Trecho[]}} o
 */
export function vazio(o) {
  return html`<div class="vazio"><div class="vazio-icone">${icone(o.icone || 'obra')}</div><h2>${o.titulo}</h2>${o.texto ? html`<p class="mudo">${o.texto}</p>` : ''}${o.acoes ? html`<div class="vazio-acoes">${o.acoes}</div>` : ''}</div>`;
}

/**
 * Recado fixo dentro da tela.
 * Com `entendi` (um id curto, só letras minúsculas, números e hífen), o recado ganha o botão "Entendi": quem já leu
 * esconde, e ele não volta para essa conta neste aparelho (chave local "goi-entendi-<conta>-<id>"). Use só em recado
 * que explica; o que a especificação manda mostrar sempre (selos, estrutura, contador, privacidade da IA, travas)
 * nunca leva `entendi`.
 * @param {{tipo?: 'info'|'alerta'|'perigo'|'ok', texto: string|Trecho, titulo?: string, entendi?: string}} o
 */
export function nota(o) {
  const tipo = ['info', 'alerta', 'perigo', 'ok'].includes(o.tipo) ? o.tipo : 'info';
  const desenho = { info: 'info', alerta: 'alerta', perigo: 'alerta', ok: 'certo' }[tipo];
  const id = typeof o.entendi === 'string' && /^[a-z0-9-]+$/.test(o.entendi) ? o.entendi : null;
  if (id && recadoJaLido(id)) return html``;
  return html`<div class="nota nota-${tipo}"${tipo === 'perigo' ? cru(' role="alert"') : ''}${id ? cru(` data-recado="${esc(id)}"`) : ''}>${icone(desenho)}<div>${o.titulo ? html`<strong>${o.titulo}</strong> ` : ''}${o.texto}</div>${id ? html`<button class="nota-entendi" type="button" data-entendi="${id}">Entendi</button>` : ''}</div>`;
}

// ───────────────────────── recados já lidos ("Entendi") ─────────────────────────

// Onde guardar os recados lidos: o app passa a guarda (js/dados.js, chaves "goi-*") e a conta que entrou.
let guardaDosRecados = null;

/**
 * Liga a memória do "Entendi" dos recados. O roteador chama a cada tela, com a conta que entrou.
 * @param {{ler: (chave: string) => any, gravar: (chave: string, valor: any) => void, conta: string|null}|null} guarda
 */
export function lembrarRecadosEm(guarda) {
  guardaDosRecados = guarda && typeof guarda.ler === 'function' && typeof guarda.gravar === 'function' ? guarda : null;
}

function chaveDoRecado(id) {
  const conta = String((guardaDosRecados && guardaDosRecados.conta) || '').replace(/[^a-z0-9]/gi, '');
  return conta ? `entendi-${conta}-${id}` : null;
}

/** A conta que está usando já tocou "Entendi" neste recado? */
export function recadoJaLido(id) {
  const chave = chaveDoRecado(id);
  if (!chave) return false;
  try {
    return guardaDosRecados.ler(chave) === true;
  } catch {
    return false;
  }
}

/** Marca o recado como lido para a conta que está usando (o "Entendi"). */
export function marcarRecadoLido(id) {
  const chave = chaveDoRecado(id);
  if (!chave) return;
  try {
    guardaDosRecados.gravar(chave, true);
  } catch { /* sem armazenamento: o recado volta na próxima vez */ }
}

// O "Entendi" vale em qualquer tela e em qualquer folha: um ouvinte só, na página.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('click', (evento) => {
    const botaoEntendi = evento.target instanceof Element ? evento.target.closest('[data-entendi]') : null;
    if (!botaoEntendi) return;
    const id = botaoEntendi.dataset.entendi;
    if (!/^[a-z0-9-]+$/.test(id || '')) return;
    marcarRecadoLido(id);
    const recado = botaoEntendi.closest('[data-recado]');
    if (recado) recado.remove();
  });
}

/**
 * "Como funciona?": a explicação maior de uma tela, num bloco que abre com um toque (fechado por padrão).
 * @param {Trecho|string} conteudo
 * @param {{titulo?: string, aberto?: boolean}} [o]
 */
export function comoFunciona(conteudo, o = {}) {
  return html`<details class="como-funciona" data-como-funciona${o.aberto ? cru(' open') : ''}><summary>${icone('info')}<span>${o.titulo || 'Como funciona?'}</span></summary><div class="como-funciona-corpo">${conteudo}</div></details>`;
}

/** Uma linha de explicação embaixo do título da tela (no máximo uma; o resto vai para "Como funciona?"). */
export function explica(texto) {
  return html`<p class="explica">${texto}</p>`;
}

/**
 * O botão principal da tela, grande e sempre no mesmo lugar: embaixo, acima da barra (gruda no fim da tela enquanto
 * ela rola). Uma tela tem um só; os outros botões são secundários ou de texto.
 * @param {Trecho|Trecho[]} conteudo o botão (e, se precisar, uma linha curta embaixo dele)
 */
export function acaoPrincipal(conteudo) {
  return html`<div class="acao-principal" data-acao-principal>${conteudo}</div>`;
}

/**
 * "Mais opções" (⋯): as ações raras da tela, num menu que abre com um toque. Os botões de dentro são os de sempre
 * (data-acao ou href), ligados pela própria tela.
 * @param {Trecho|Trecho[]} conteudo
 * @param {{rotulo?: string}} [o]
 */
export function maisOpcoes(conteudo, o = {}) {
  return html`<details class="mais-opcoes" data-mais-opcoes><summary aria-label="${o.rotulo || 'Mais opções'}">${icone('pontos')}<span>${o.rotulo || 'Mais opções'}</span></summary><div class="mais-opcoes-corpo">${conteudo}</div></details>`;
}

/** Título de seção com conteúdo embaixo. lado: Trecho opcional à direita do título (um botão de texto, por exemplo). */
export function secao(titulo, conteudo, lado) {
  return html`<section class="secao"><header class="secao-topo"><h2>${titulo}</h2>${lado || ''}</header>${conteudo}</section>`;
}

/** Linha "rótulo: valor" para resumos. */
/**
 * Quantidade de Tijolos do app com o ícone do tijolo na frente: "N Tijolos do app" (com separador de milhar) ou
 * "1 Tijolo do app". Com `texto`, mostra esse texto no lugar (por exemplo "+100" no extrato, "sem custo").
 * Toda quantidade de Tijolos do app na tela usa esta função: o ícone vai junto em todo lugar.
 * @param {number} n
 * @param {string|Trecho} [texto]
 */
export function tijolosComIcone(n, texto) {
  const q = Math.round(Number(n) || 0);
  const escrito = texto !== undefined && texto !== null ? texto : (q === 1 ? '1 Tijolo do app' : `${numero(q, 0)} Tijolos do app`);
  return html`<span class="tijolos-com-icone">${icone('tijolo')}<span>${escrito}</span></span>`;
}

export function linhaValor(rotulo, valor, selos) {
  return html`<div class="linha-valor"><span class="mudo">${rotulo}</span><span class="linha-valor-lado">${selos ? html`<span class="selos">${selos}</span>` : ''}<strong>${valor}</strong></span></div>`;
}

// ───────────────────────── ligações de eventos ─────────────────────────

/** Lê os campos de um formulário: { nome: valor }. Caixa de marcar vira true ou false. */
export function lerFormulario(form) {
  const valores = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled || el.tagName === 'BUTTON') continue;
    if (el.type === 'checkbox') valores[el.name] = el.checked;
    else if (el.type === 'radio') {
      if (el.checked) valores[el.name] = el.value;
      else if (!Object.hasOwn(valores, el.name)) valores[el.name] = '';
    } else if (el.type !== 'file') valores[el.name] = typeof el.value === 'string' ? el.value.trim() : el.value;
  }
  return valores;
}

// Um conjunto de ouvintes por raiz. Cada chamada de ligar() na mesma raiz só troca o mapa de ações.
const mapasLigados = new WeakMap();
// Elementos com uma ação assíncrona ainda em curso: outro toque neles espera a primeira terminar.
const ocupados = new WeakSet();

/**
 * Liga os toques de uma área da tela.
 * - toque em qualquer elemento com data-acao="nome" chama acoes.nome(elemento, evento)
 * - enviar um <form data-acao="nome"> chama acoes.nome(form, evento, valores)
 * - mudar um campo com data-mudou="nome" chama acoes.nome(campo, evento)
 * Chamar de novo na mesma raiz NÃO soma ouvintes: as ações novas entram no mesmo mapa e as de mesmo nome
 * são trocadas. Por isso uma tela pode redesenhar um trecho e chamar ligar() outra vez sem repetir toques.
 * Toque duplo: enquanto a ação (assíncrona) de um botão ou formulário não termina, outro toque no mesmo
 * elemento é ignorado, e o elemento fica com aria-busy="true".
 * Erros das ações aparecem como aviso na tela e no console.
 */
export function ligar(raiz, acoes) {
  const jaLigado = mapasLigados.get(raiz);
  if (jaLigado) {
    Object.assign(jaLigado, acoes || {});
    return;
  }
  const mapa = { ...(acoes || {}) };
  mapasLigados.set(raiz, mapa);

  const chamar = (nome, dono, ...args) => {
    const fn = Object.hasOwn(mapa, nome) ? mapa[nome] : null;
    if (typeof fn !== 'function') return;
    if (dono && ocupados.has(dono)) return;
    let saida;
    try {
      saida = fn(...args);
    } catch (erro) {
      saida = Promise.reject(erro);
    }
    if (!saida || typeof saida.then !== 'function') return;
    if (dono) {
      ocupados.add(dono);
      dono.setAttribute('aria-busy', 'true');
    }
    Promise.resolve(saida)
      .catch((erro) => {
        console.error(`Erro na ação "${nome}":`, erro);
        aviso('Não deu certo. Tente de novo.', { tipo: 'erro' });
      })
      .finally(() => {
        if (!dono) return;
        ocupados.delete(dono);
        dono.removeAttribute('aria-busy');
      });
  };
  raiz.addEventListener('click', (evento) => {
    const el = evento.target instanceof Element ? evento.target.closest('[data-acao]') : null;
    if (!el || !raiz.contains(el) || el.tagName === 'FORM' || el.disabled) return;
    if (el.tagName === 'A' && !Object.hasOwn(mapa, el.dataset.acao)) return;
    if (el.tagName === 'A') evento.preventDefault();
    chamar(el.dataset.acao, el, el, evento);
  });
  raiz.addEventListener('submit', (evento) => {
    const form = evento.target;
    if (!(form instanceof HTMLFormElement) || !form.dataset.acao) return;
    evento.preventDefault();
    if (ocupados.has(form)) return;
    // Formulário enviado deixa de contar como "texto ainda não guardado" (veja temRascunho), até a pessoa digitar de novo.
    form.dataset.enviado = 'sim';
    chamar(form.dataset.acao, form, form, evento, lerFormulario(form));
  });
  raiz.addEventListener('input', (evento) => {
    const form = evento.target instanceof Element ? evento.target.closest('form[data-enviado]') : null;
    if (form) delete form.dataset.enviado;
  });
  raiz.addEventListener('change', (evento) => {
    const el = evento.target instanceof Element ? evento.target.closest('[data-mudou]') : null;
    // Mudança de campo não tem trava: cada valor novo conta.
    if (el && raiz.contains(el)) chamar(el.dataset.mudou, null, el, evento);
  });
}

const SEM_RASCUNHO = new Set(['hidden', 'file', 'button', 'submit', 'reset', 'image']);

function campoMudou(el) {
  if (el.tagName === 'SELECT') {
    const padrao = [...el.options].findIndex((o) => o.defaultSelected);
    return el.selectedIndex !== (padrao < 0 ? 0 : padrao);
  }
  if (el.type === 'checkbox' || el.type === 'radio') return el.checked !== el.defaultChecked;
  return el.value !== el.defaultValue;
}

/**
 * true quando a pessoa digitou algo dentro de `raiz` que ainda não foi enviado nem guardado:
 * campo com valor diferente do que foi desenhado. Não contam: campo de formulário já enviado,
 * campo com data-mudou (a mudança dele já é a ação) e campo desligado.
 * O roteador usa isto para não redesenhar a tela por cima do que a pessoa está escrevendo.
 */
export function temRascunho(raiz) {
  if (!raiz) return false;
  for (const el of raiz.querySelectorAll('input, textarea, select')) {
    if (el.disabled || SEM_RASCUNHO.has(el.type) || el.closest('[data-mudou]') || el.closest('form[data-enviado]')) continue;
    if (campoMudou(el)) return true;
  }
  return false;
}

// ───────────────────────── folha que sobe de baixo ─────────────────────────

const folhasAbertas = [];

function camadaDeCima() {
  return folhasAbertas.length ? folhasAbertas[folhasAbertas.length - 1].caixa : document.body;
}

/** Quantas folhas estão abertas agora. */
/**
 * Pode pôr o foco num campo sem a pessoa ter tocado? Dentro do Claude (ou de outra moldura), antes do primeiro toque,
 * não: o visualizador barra o foco sem toque e acusa erro no console (focus-without-user-activation). Fora dele, ou
 * depois do primeiro toque, pode.
 * @returns {boolean}
 */
export function podeFocarSozinho() {
  try {
    const ativacao = typeof navigator !== 'undefined' ? navigator.userActivation : undefined;
    if (!ativacao || ativacao.hasBeenActive) return true;
    const emMoldura = window.self !== window.top;
    const comClaude = Boolean(window.claude && typeof window.claude.use === 'function');
    return !(emMoldura || comClaude);
  } catch {
    return false;
  }
}

/**
 * Põe o foco no elemento quando pode (podeFocarSozinho). Devolve se pôs.
 * @param {Element|null|undefined} el
 * @param {FocusOptions} [opcoes]
 */
export function focar(el, opcoes = { preventScroll: true }) {
  if (!el || typeof el.focus !== 'function' || !podeFocarSozinho()) return false;
  el.focus(opcoes);
  return true;
}

export function folhasNaTela() {
  return folhasAbertas.length;
}

/** Fecha todas as folhas abertas (o roteador chama ao trocar de tela). */
export function fecharFolhas() {
  for (const f of [...folhasAbertas].reverse()) f.fechar(null);
}

/**
 * Abre uma folha que sobe de baixo, por cima da tela.
 * @param {{titulo: string, conteudo: Trecho|string|Node, acoes?: object, aoFechar?: (valor: any) => void, selos?: Trecho}} o
 *   conteudo: html`…` (ou um elemento); acoes: mesmo formato de ligar(), já ligado dentro da folha.
 * @returns {{raiz: HTMLElement, fechar: (valor?: any) => void, fechada: Promise<any>}}
 *   raiz: o corpo da folha; fechar(valor): fecha e entrega o valor em `fechada`.
 */
export function folha(o) {
  const caixa = document.createElement('dialog');
  caixa.className = 'folha';
  const idTitulo = `folha-${tempo.milissegundos().toString(36)}-${folhasAbertas.length}`;
  caixa.setAttribute('aria-labelledby', idTitulo);
  caixa.innerHTML = html`<div class="folha-painel">
    <header class="folha-topo"><div class="folha-titulos"><h2 id="${idTitulo}">${o.titulo}</h2>${o.selos ? html`<div class="selos">${o.selos}</div>` : ''}</div>${botaoIcone({ rotulo: 'Fechar', icone: 'fechar', acao: 'fechar-folha' })}</header>
    <div class="folha-corpo"></div>
  </div>`.toString();
  const corpo = caixa.querySelector('.folha-corpo');
  if (o.conteudo instanceof Node) corpo.append(o.conteudo);
  else corpo.innerHTML = seguroOuTexto(o.conteudo);

  let resolver;
  const fechada = new Promise((r) => { resolver = r; });
  const antes = document.activeElement;
  let aberta = true;

  const controle = {
    raiz: corpo,
    caixa,
    fechada,
    fechar(valor = null) {
      if (!aberta) return;
      aberta = false;
      const i = folhasAbertas.indexOf(controle);
      if (i >= 0) folhasAbertas.splice(i, 1);
      // Os avisos que estavam por cima desta folha continuam na tela: vão para a camada que sobra.
      recolocarAvisos();
      try {
        if (typeof caixa.close === 'function' && caixa.open) caixa.close();
      } catch { /* já fechada */ }
      // Quem cuida de algo dentro da folha (o microfone de js/telas/voz.js) fica sabendo antes de ela sair da página.
      document.dispatchEvent(new CustomEvent('folha-fechando', { detail: { caixa } }));
      caixa.remove();
      if (!folhasAbertas.length) document.documentElement.classList.remove('com-folha');
      if (antes && document.contains(antes)) focar(antes);
      if (typeof o.aoFechar === 'function') o.aoFechar(valor);
      resolver(valor);
    },
  };

  caixa.addEventListener('cancel', (evento) => {
    evento.preventDefault();
    controle.fechar(null);
  });
  caixa.addEventListener('click', (evento) => {
    if (evento.target === caixa) controle.fechar(null);
  });
  ligar(caixa, { 'fechar-folha': () => controle.fechar(null), ...(o.acoes || {}) });

  document.body.append(caixa);
  folhasAbertas.push(controle);
  document.documentElement.classList.add('com-folha');
  if (typeof caixa.showModal === 'function') {
    try {
      caixa.showModal();
    } catch {
      caixa.setAttribute('open', '');
    }
  } else {
    caixa.setAttribute('open', '');
  }
  // Aviso que já estava na tela (o de versão nova, por exemplo) sobe junto, para continuar visível e tocável.
  if (caixaDeAvisos && caixaDeAvisos.childElementCount) recolocarAvisos();
  const primeiro = corpo.querySelector('[autofocus], input:not([type=hidden]), select, textarea') || corpo.querySelector('button, a[href]');
  focar(primeiro);
  return controle;
}

function seguroOuTexto(conteudo) {
  if (conteudo instanceof Trecho) return conteudo.texto;
  return esc(conteudo);
}

/**
 * Pergunta de sim ou não, no lugar do confirm() do navegador.
 * @param {{titulo: string, texto?: string|Trecho, sim?: string, nao?: string, perigo?: boolean}} o
 * @returns {Promise<boolean>}
 */
export function confirmar(o) {
  const f = folha({
    titulo: o.titulo,
    conteudo: html`${o.texto ? html`<p class="folha-texto">${o.texto}</p>` : ''}
      <div class="folha-acoes">
        ${botao({ rotulo: o.sim || 'Confirmar', acao: 'sim', tipo: o.perigo ? 'perigo' : 'primario', largo: true })}
        ${botao({ rotulo: o.nao || 'Voltar', acao: 'nao', tipo: 'secundario', largo: true })}
      </div>`,
    acoes: { sim: () => f.fechar(true), nao: () => f.fechar(false) },
  });
  return f.fechada.then((v) => v === true);
}

/**
 * Pede um texto, no lugar do prompt() do navegador.
 * @param {{titulo: string, texto?: string, rotulo: string, valor?: string, tipo?: string, modo?: string, exemplo?: string,
 *   dica?: string, sim?: string, nao?: string, obrigatorio?: boolean, linhas?: number}} o
 * @returns {Promise<string|null>} o texto digitado, ou null se a pessoa desistiu
 */
export function perguntar(o) {
  const f = folha({
    titulo: o.titulo,
    conteudo: html`<form data-acao="responder" class="pilha" novalidate>
      ${o.texto ? html`<p class="folha-texto">${o.texto}</p>` : ''}
      ${campo({ rotulo: o.rotulo, nome: 'resposta', tipo: o.linhas ? 'textarea' : (o.tipo || 'text'), linhas: o.linhas, valor: o.valor, modo: o.modo, exemplo: o.exemplo, dica: o.dica })}
      <p class="campo-erro" data-erro hidden>Preencha este campo.</p>
      <div class="folha-acoes">
        ${botao({ rotulo: o.sim || 'Salvar', envia: true, largo: true })}
        ${botao({ rotulo: o.nao || 'Voltar', acao: 'desistir', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      responder: (form, evento, valores) => {
        if (o.obrigatorio !== false && !valores.resposta) {
          form.querySelector('[data-erro]').hidden = false;
          form.elements.resposta.focus();
          return;
        }
        f.fechar(valores.resposta);
      },
      desistir: () => f.fechar(null),
    },
  });
  return f.fechada;
}

/**
 * Mostra opções para escolher uma.
 * @param {{titulo: string, texto?: string, opcoes: {valor: string, rotulo: string, sub?: string, icone?: string, selos?: Trecho}[]}} o
 * @returns {Promise<string|null>} o valor escolhido, ou null
 */
export function escolher(o) {
  const f = folha({
    titulo: o.titulo,
    conteudo: html`${o.texto ? html`<p class="folha-texto">${o.texto}</p>` : ''}${lista((o.opcoes || []).map((op) => ({ titulo: op.rotulo, sub: op.sub, icone: op.icone, selos: op.selos, acao: 'escolha', dados: { valor: op.valor } })))}`,
    acoes: { escolha: (el) => f.fechar(el.dataset.valor) },
  });
  return f.fechada;
}

// ───────────────────────── folha de trava (Tijolos) ─────────────────────────

// Onde a pessoa estava quando tocou "Comprar Tijolos do app" ou "Ver planos" na folha de trava: o comprovante da loja
// oferece voltar para lá. Só a compra que veio da folha guarda a rota. "Agora não", Esc ou voltar fecham a folha sem
// guardar nada, e sair da loja para outra tela esquece a rota guardada.
let rotaAntesDaTrava = null;

/** Rota (sem "#") de onde a pessoa saiu pela folha de trava para a loja, ou null. */
export function rotaDaTrava() {
  return rotaAntesDaTrava;
}

/** Esquece a rota guardada pela folha de trava (depois de voltar para ela, ou ao sair da loja). */
export function esquecerRotaDaTrava() {
  rotaAntesDaTrava = null;
}

/** A rota é da loja de Tijolos do app (#tijolos, #tijolos-comprar, …)? */
function rotaDaLoja(rota) {
  return /^tijolos(?:-|$)/.test(rota);
}

// Saiu da loja para qualquer outra tela (pelo menu, pelo voltar do navegador, por um link): a compra que viesse
// depois já não é a da folha.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('hashchange', () => {
    if (!rotaDaLoja(location.hash.replace(/^#/, ''))) esquecerRotaDaTrava();
  });
}

const DESTINO_DA_TRAVA = Object.freeze({ comprar: '#tijolos-comprar', planos: '#tijolos-planos' });

/**
 * A folha de trava única das ações que custam Tijolos do app. Quem abre é permissoes.fazerComCusto: as telas não chamam.
 * Mostra "Faltam N Tijolos do app", "Você chegou ao limite do plano" (com "Renova em DD/MM") ou "Disponível depois da
 * primeira compra", com "Comprar Tijolos do app" e "Ver planos", que levam para a loja. O convidado vê "aguardando o
 * titular", sem botão de compra.
 * @param {{titulo: string, texto: string, botoes: {id: 'comprar'|'planos', rotulo: string}[], aguardando: boolean}} trava
 *   o campo `folha` que podeFazer/gastar devolvem na recusa por Tijolos (js/nucleo/tijolos.js, folhaDeTrava)
 * @returns {{raiz: HTMLElement, fechar: Function, fechada: Promise<any>}|null}
 */
export function abrirFolhaDeTrava(trava) {
  if (typeof document === 'undefined' || !trava) return null;
  const agora = location.hash.replace(/^#/, '');
  // A rota só é guardada quando a pessoa toca um botão da folha que leva para a loja (a[data-trava]).
  const deOnde = rotaDaLoja(agora) ? null : (/^[a-z0-9-]+$/.test(agora) ? agora : 'inicio');
  const botoes = (trava.botoes || [])
    .filter((b) => Object.hasOwn(DESTINO_DA_TRAVA, b.id))
    .map((b, i) => botao({ rotulo: b.rotulo, href: DESTINO_DA_TRAVA[b.id], tipo: i === 0 ? 'primario' : 'secundario', largo: true, dados: { trava: b.id } }));
  const aberta = folha({
    titulo: trava.titulo,
    conteudo: html`<div class="pilha" data-folha-de-trava="${trava.aguardando ? 'aguardando' : 'comprar'}">
      <p class="folha-texto tijolos-texto-com-icone">${icone('tijolo')}<span>${trava.texto}</span></p>
      ${trava.aguardando ? html`<p>${etiqueta('aguardando o titular', 'alerta')}</p>` : ''}
      <div class="folha-acoes">
        ${botoes}
        ${botao({ rotulo: botoes.length ? 'Agora não' : 'Entendi', acao: 'fechar-folha', tipo: botoes.length ? 'texto' : 'secundario', largo: true })}
      </div>
    </div>`,
  });
  aberta.caixa.addEventListener('click', (evento) => {
    if (evento.target instanceof Element && evento.target.closest('a[data-trava]')) rotaAntesDaTrava = deOnde;
  });
  return aberta;
}

/**
 * Pergunta antes de um gasto grande de Tijolos do app (metade do saldo ou mais). Quem abre é permissoes.fazerComCusto:
 * as telas não chamam. "Usar" segue com a ação; "Agora não" (ou fechar a folha) não grava nada.
 * @param {{titulo: string, texto?: string, sim?: string, nao?: string}} o o que regras.confirmacaoDeGasto devolve
 *   (título "Vai usar N dos seus S Tijolos do app")
 * @returns {Promise<boolean>} true só com "Usar"
 */
export function confirmarGasto(o) {
  if (typeof document === 'undefined' || !o) return Promise.resolve(false);
  const f = folha({
    titulo: o.titulo,
    conteudo: html`<div class="pilha" data-confirmar-gasto>
      <p class="folha-texto tijolos-texto-com-icone">${icone('tijolo')}<span>${o.texto || ''}</span></p>
      <div class="folha-acoes">
        ${botao({ rotulo: o.sim || 'Usar', acao: 'usar-tijolos', tipo: 'primario', largo: true })}
        ${botao({ rotulo: o.nao || 'Agora não', acao: 'nao-usar', tipo: 'secundario', largo: true })}
      </div>
    </div>`,
    acoes: { 'usar-tijolos': () => f.fechar(true), 'nao-usar': () => f.fechar(false) },
  });
  return f.fechada.then((v) => v === true);
}

// ───────────────────────── aviso rápido ─────────────────────────

let caixaDeAvisos = null;

// A caixa de avisos mora na camada de cima: dentro da folha aberta (uma folha modal deixa o resto da página
// sem toque) ou, sem folha, no corpo da página. Dentro de folha ela fica no alto da tela, para não cobrir
// os campos e os botões da folha, que ficam embaixo.
function recolocarAvisos() {
  if (!caixaDeAvisos) return;
  const destino = camadaDeCima();
  if (caixaDeAvisos.parentNode !== destino) destino.append(caixaDeAvisos);
  caixaDeAvisos.classList.toggle('avisos-no-alto', destino !== document.body);
}

/**
 * Aviso rápido que some sozinho, no lugar do alert() do navegador.
 * @param {string} texto
 * @param {{tipo?: 'ok'|'erro'|'info', acao?: {rotulo: string, fn: () => void}, duracao?: number}} [o]
 *   duracao em milissegundos; 0 deixa o aviso até a pessoa fechar.
 * @returns {{fechar: () => void}}
 */
export function aviso(texto, o = {}) {
  if (typeof document === 'undefined') return { fechar() {} };
  if (!caixaDeAvisos) {
    caixaDeAvisos = document.createElement('div');
    caixaDeAvisos.className = 'avisos';
    caixaDeAvisos.setAttribute('aria-live', 'polite');
  }
  recolocarAvisos();

  const tipo = ['ok', 'erro', 'info'].includes(o.tipo) ? o.tipo : 'info';
  const el = document.createElement('div');
  el.className = `aviso aviso-${tipo}`;
  el.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  el.innerHTML = html`${icone({ ok: 'certo', erro: 'alerta', info: 'info' }[tipo])}<span class="aviso-texto">${texto}</span>${o.acao ? html`<button class="aviso-acao" type="button" data-acao="agir">${o.acao.rotulo}</button>` : ''}<button class="aviso-fechar" type="button" data-acao="fechar" aria-label="Fechar aviso">${icone('fechar')}</button>`.toString();
  let relogio = null;
  const fechar = () => {
    clearTimeout(relogio);
    el.remove();
  };
  el.addEventListener('click', (evento) => {
    const alvo = evento.target instanceof Element ? evento.target.closest('[data-acao]') : null;
    if (!alvo) return;
    evento.stopPropagation();
    if (alvo.dataset.acao === 'agir' && o.acao && typeof o.acao.fn === 'function') {
      try {
        o.acao.fn();
      } catch (erro) {
        console.error('Erro na ação do aviso:', erro);
      }
    }
    fechar();
  });
  caixaDeAvisos.append(el);
  while (caixaDeAvisos.children.length > 3) caixaDeAvisos.firstElementChild.remove();
  const duracao = typeof o.duracao === 'number' ? o.duracao : (tipo === 'erro' || o.acao ? 8000 : 4000);
  if (duracao > 0) relogio = setTimeout(fechar, duracao);
  return { fechar };
}

// ───────────────────────── copiar, arquivos e câmera ─────────────────────────

/** Copia um texto. Devolve true se copiou. Quem chama mostra o aviso. */
export async function copiar(texto) {
  const valor = String(texto ?? '');
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(valor);
      return true;
    }
  } catch { /* tenta o jeito antigo */ }
  try {
    const area = document.createElement('textarea');
    area.value = valor;
    area.setAttribute('readonly', '');
    area.className = 'so-leitor';
    camadaDeCima().append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok === true;
  } catch {
    return false;
  }
}

/**
 * Abre a câmera ou a escolha de arquivo do aparelho. Precisa ser chamada dentro de um toque.
 * @param {{aceita?: string, camera?: boolean, varios?: boolean}} [o]
 *   aceita: tipos aceitos ('image/*', '.zip', 'application/pdf,image/*'); camera: pede a câmera de trás.
 * @returns {Promise<File|File[]|null>} o arquivo (ou a lista, com varios), ou null se a pessoa desistiu
 */
export function escolherArquivo(o = {}) {
  return new Promise((resolver) => {
    const entrada = document.createElement('input');
    entrada.type = 'file';
    entrada.className = 'so-leitor';
    entrada.setAttribute('aria-hidden', 'true');
    entrada.tabIndex = -1;
    if (o.aceita) entrada.accept = o.aceita;
    if (o.camera) entrada.setAttribute('capture', 'environment');
    if (o.varios) entrada.multiple = true;
    const terminar = (valor) => {
      entrada.remove();
      resolver(valor);
    };
    entrada.addEventListener('change', () => {
      const arquivos = [...(entrada.files || [])];
      if (!arquivos.length) terminar(null);
      else terminar(o.varios ? arquivos : arquivos[0]);
    });
    entrada.addEventListener('cancel', () => terminar(null));
    camadaDeCima().append(entrada);
    try {
      entrada.click();
    } catch {
      terminar(null);
    }
  });
}

/**
 * Reduz uma foto para caber em `maximo` pixels no lado maior e devolve em JPEG.
 * Se o aparelho não conseguir abrir a imagem, devolve o arquivo como veio.
 * @param {Blob} arquivo
 * @param {{maximo?: number, qualidade?: number}} [o] padrão: 1600 px e qualidade 0,85
 * @returns {Promise<Blob>}
 */
export async function reduzirImagem(arquivo, o = {}) {
  const maximo = o.maximo || 1600;
  const qualidade = o.qualidade || 0.85;
  if (!(arquivo instanceof Blob) || !/^image\//.test(arquivo.type || '')) return arquivo;
  let fonte = null;
  let endereco = null;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        fonte = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
      } catch {
        fonte = null;
      }
    }
    if (!fonte) {
      endereco = URL.createObjectURL(arquivo);
      fonte = await new Promise((resolver, rejeitar) => {
        const img = new Image();
        img.onload = () => resolver(img);
        img.onerror = () => rejeitar(new Error('imagem ilegível'));
        img.src = endereco;
      });
    }
    const largura = fonte.width || fonte.naturalWidth;
    const altura = fonte.height || fonte.naturalHeight;
    if (!largura || !altura) return arquivo;
    const escala = Math.min(1, maximo / Math.max(largura, altura));
    if (escala === 1 && arquivo.type === 'image/jpeg') return arquivo;
    const tela = document.createElement('canvas');
    tela.width = Math.max(1, Math.round(largura * escala));
    tela.height = Math.max(1, Math.round(altura * escala));
    const contexto = tela.getContext('2d');
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, tela.width, tela.height);
    contexto.drawImage(fonte, 0, 0, tela.width, tela.height);
    const saida = await new Promise((resolver) => tela.toBlob(resolver, 'image/jpeg', qualidade));
    return saida || arquivo;
  } catch {
    return arquivo;
  } finally {
    if (endereco) URL.revokeObjectURL(endereco);
    if (fonte && typeof fonte.close === 'function') fonte.close();
  }
}

// ───────────────────────── tela provisória ─────────────────────────

/** Conteúdo padrão de uma área que ainda não foi construída. */
export function emConstrucao(nome) {
  return vazio({ icone: 'obra', titulo: 'Em construção', texto: `A área "${nome}" chega em uma próxima etapa.` });
}
