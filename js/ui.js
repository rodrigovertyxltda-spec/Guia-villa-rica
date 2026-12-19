// Kit de tela: escapar texto, formatos, componentes e os avisos próprios do app.
// Pensado para celular de 360 px e para quem lê pouco: botões grandes, textos curtos.
// Nada aqui usa alert, confirm ou prompt do navegador.
// As funções de texto e de formato não tocam na tela e podem ser usadas em qualquer lugar.

import * as tempo from './tempo.js';
import { paraCentavos } from './nucleo/dinheiro.js';
// Os desenhos dos ícones do espaço da Comunidade (família 'comunidade'): um módulo folha, sem importação, e sem roda
// com este arquivo (quem desenha com eles, js/telas/comunidade/icones.js, importa os dois).
import { DESENHOS_DA_COMUNIDADE } from './telas/comunidade/desenhos-dos-icones.js';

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

/**
 * Um aviso só por tela (revisão 3, achado 10): o selo pequeno "estimativa" e o "Saiba mais", que abre os detalhes
 * (o que é referência, o que precisa de projeto). conteudo: html dentro do bloco aberto.
 */
export function avisoDaEstimativa(conteudo, { rotulo = 'Saiba mais', seloTexto = 'estimativa' } = {}) {
  return html`<details class="saiba-mais" data-saiba-mais>
    <summary>${seloTexto ? html`<span class="selo selo-estimado" data-selo="estimado">${seloTexto}</span>` : ''}<span class="saiba-mais-rotulo">${rotulo}</span></summary>
    <div class="saiba-mais-corpo">${conteudo}</div>
  </details>`;
}

/** O selo da regra 9, sozinho (não no meio de uma frase com dois-pontos; revisão 3, achado 10). */
export function seloReferencia() {
  return html`<span class="selo selo-referencia" data-selo-referencia>referência: confirmar com profissional</span>`;
}

/** Etiqueta pequena e neutra, para situações que não são selo ("fechada", "urgente", "novo"). */
export function etiqueta(texto, tom = 'neutro') {
  const t = ['neutro', 'ok', 'alerta', 'perigo'].includes(tom) ? tom : 'neutro';
  return html`<span class="selo etiqueta etiqueta-${t}">${texto}</span>`;
}

// ───────────────────────── ícones ─────────────────────────
// Cara nova (decisão do dono, 06/12/2026): ícones "de obra", um símbolo diferente para cada grupo e cada função.
// Grade de 24, traço de 2, um objeto e no máximo um detalhe. Cada desenho tem camadas, desenhadas nesta ordem:
//   b  atrás (cor do detalhe)          f  miolo chapado (cor da família)     d  recorte de dentro
//   x  detalhe de fora (destaque)      s  contorno                           si linhas de dentro
//   sl linhas na cor do contorno       k  pontos e peças cheias na cor do contorno
//   fs, xs, ds = o mesmo desenho preenchido e contornado. rot = giro do desenho (toque de "feito à mão").
// As cores ficam no CSS (css/base.css, ".ic" e ".fam-<família>"): o contorno é a cor do texto (currentColor), então um
// ícone pequeno no meio de qualquer tela continua legível; o miolo e o detalhe vêm da família por variável CSS.
// Família: o grupo da primeira tela (obras, material, equipe, dinheiro, fotos, projetos, papeis, mais), 'tijolo',
// 'tipo' (tipos de obra da calculadora), 'util' (glifos de ação e de conteúdo e os ícones neutros do cabeçalho) ou
// 'comunidade' (os do espaço da Comunidade, desenhados em js/telas/comunidade/desenhos-dos-icones.js).
// Papel: 'grupo' (os 8 da grade), 'funcao' (um por função e lugar fixo), 'tipo' (tipo de obra) ou 'glifo'.

const s = (fam, papel, camadas) => Object.freeze({ fam, papel, ...camadas });

const DESENHOS = Object.freeze({
  // Os 8 grupos da primeira tela.
  guindaste: s('obras', 'grupo', { // guindaste com a carga
    fs: '<path d="M6.4 8h3.4v13H6.4z"/><path d="M2.6 8h3.2v2.8H2.6z"/>',
    s: '<path d="M3.5 21.2h9.4M2.4 8h19.2M8.1 8V3M8.1 3L3.2 8M8.1 3l11.6 5M17.1 8v3.4"/>',
    xs: '<rect x="14.6" y="11.4" width="5" height="4.2" rx=".8"/>',
  }),
  carrinhoDeMao: s('material', 'grupo', { // carrinho de mão com areia
    xs: '<path d="M5 8.6c1-2.6 3.2-4 6-4s4.6 1.6 5.4 4z"/>',
    fs: '<path d="M2.8 8.6h14.6l-2.6 6.2H6z"/><circle cx="6.6" cy="18.4" r="2.5"/>',
    s: '<path d="M11.4 14.8l9.8-3.6M14.6 14.8l1.3 4.6M7.4 14.8l-.4 1.2"/>',
    si: '<path d="M4.6 8.6h11"/>',
  }),
  capacete: s('equipe', 'grupo', { // capacete com o rebite
    fs: '<path d="M4.6 15.4a7.4 7.4 0 0 1 14.8 0z"/><rect x="2.6" y="15.4" width="18.8" height="3.2" rx="1.2"/>',
    d: '<circle cx="12" cy="12.4" r="1.8"/>',
    si: '<path d="M12 8.4v1.6"/>',
  }),
  cofrinho: s('dinheiro', 'grupo', { // cofrinho com a moeda caindo
    fs: '<path d="M3.6 13.2a7.6 5.6 0 1 0 15.2 0a7.6 5.6 0 1 0-15.2 0z"/><rect x="18.2" y="11.4" width="2.8" height="3.6" rx="1"/><path d="M7.2 8.6l1-3.2 3 1.8z"/>',
    s: '<path d="M7.4 18.4v2.4M14.8 18.4v2.4"/>',
    si: '<path d="M10.2 10h3.6"/>',
    k: '<circle cx="15.6" cy="11.6" r="1"/>',
    xs: '<circle cx="11.9" cy="3.6" r="2"/>',
  }),
  fotoRevelada: s('fotos', 'grupo', { // foto revelada, inclinada, com a casinha
    rot: -7,
    fs: '<rect x="4.4" y="3" width="15.2" height="18" rx="1.4"/>',
    d: '<rect x="6.8" y="5.4" width="10.4" height="10" rx=".4"/>',
    k: '<path d="M8.6 15.4v-3.2l3.4-2.9 3.4 2.9v3.2z"/>',
  }),
  plantaEnrolada: s('projetos', 'grupo', { // planta baixa com o rolo de um lado
    fs: '<path d="M5 4.4h15.4a1 1 0 0 1 1 1v14.2a1 1 0 0 1-1 1H5z"/>',
    xs: '<rect x="2.6" y="2.6" width="4.8" height="17.8" rx="2.4"/>',
    s: '<circle cx="5" cy="5.2" r=".8"/>',
    si: '<path d="M10.4 8.4h7.4v8.2h-7.4zM14.2 8.4v3.8M10.4 12.6h1.8"/>',
  }),
  prancheta: s('papeis', 'grupo', { // prancheta com a folha
    fs: '<rect x="4.6" y="4.2" width="14.8" height="17.6" rx="2"/>',
    d: '<rect x="7" y="7.6" width="10" height="11.8" rx=".6"/>',
    xs: '<rect x="8.8" y="2.4" width="6.4" height="3.8" rx="1"/>',
    sl: '<path d="M9.2 11h5.6M9.2 14h5.6M9.2 17h3.2"/>',
  }),
  caixaDeFerramentas: s('mais', 'grupo', { // caixa de ferramentas
    fs: '<rect x="2.8" y="9.4" width="18.4" height="11" rx="1.6"/>',
    s: '<path d="M8.6 9.4V6.6a1 1 0 0 1 1-1h4.8a1 1 0 0 1 1 1v2.8"/>',
    si: '<path d="M2.8 13.6h7.2M14 13.6h7.2"/>',
    d: '<rect x="10.2" y="12" width="3.6" height="3.4" rx=".6"/>',
  }),

  // Obras.
  predios: s('obras', 'funcao', { // Minhas obras: dois prédios, o baixo com a laje amarela por cima
    fs: '<rect x="2.8" y="3.4" width="9.2" height="17.8" rx=".8"/><rect x="12" y="10.6" width="9.2" height="10.6" rx=".8"/>',
    d: '<rect x="5.2" y="6.4" width="1.8" height="2" rx=".3"/><rect x="7.8" y="6.4" width="1.8" height="2" rx=".3"/><rect x="5.2" y="10.6" width="1.8" height="2" rx=".3"/><rect x="7.8" y="10.6" width="1.8" height="2" rx=".3"/><rect x="5.2" y="14.8" width="1.8" height="2" rx=".3"/><rect x="7.8" y="14.8" width="1.8" height="2" rx=".3"/>',
    xs: '<rect x="11" y="7.6" width="11.2" height="3" rx=".8"/>',
    s: '<path d="M1.6 21.2h20.8"/>',
  }),
  pa: s('obras', 'funcao', { // Nova obra: pá fincada no chão
    fs: '<path d="M8 12.4h8v4.2c0 2.6-1.8 4.4-4 5.4-2.2-1-4-2.8-4-5.4z"/>',
    s: '<path d="M12 12.4V4.8M2.6 17.4h3.6M17.8 17.4h3.6"/>',
    xs: '<rect x="8.8" y="2.2" width="6.4" height="2.6" rx="1.3"/>',
  }),
  martelo: s('obras', 'funcao', { // Obras em que trabalho: martelo
    rot: 40,
    xs: '<rect x="10.4" y="9.4" width="3.2" height="12.4" rx="1.4"/>',
    fs: '<path d="M4.2 4.2h12.4l3.6 1.6v1.8l-3.6 1.6H4.2a1 1 0 0 1-1-1V5.2a1 1 0 0 1 1-1z"/>',
  }),
  lampada: s('obras', 'funcao', { // Obra de exemplo: a lâmpada de obra pendurada no fio
    s: '<path d="M12 1.2v4.2"/>',
    fs: '<circle cx="12" cy="15.6" r="6"/>',
    xs: '<rect x="9.2" y="5.4" width="5.6" height="5" rx=".8"/>',
    sl: '<path d="M9.2 7.9h5.6"/>',
    si: '<path d="M9.6 16.2c.8-1.4 1.6-1.4 2.4 0s1.6 1.4 2.4 0"/>',
  }),
  placaDeObra: s('obras', 'funcao', { // Resumo da obra: placa de obra nos dois postes
    fs: '<rect x="2.8" y="3.4" width="18.4" height="11.6" rx="1"/>',
    d: '<path d="M2.8 7V4.4a1 1 0 0 1 1-1h16.4a1 1 0 0 1 1 1V7z"/>',
    s: '<path d="M7 15v6.6M17 15v6.6"/>',
    si: '<path d="M6.2 10.2h7.4M6.2 12.4h11.6"/>',
  }),

  // Material.
  sacoDeCimento: s('material', 'funcao', { // Pedir material: saco de cimento
    fs: '<path d="M5.4 3.4c2.2.9 11 .9 13.2 0l-.9 4 .9 13.2c-2.2.9-11 .9-13.2 0l.9-13.2z"/>',
    si: '<path d="M6.4 7.4c2 .6 9.2.6 11.2 0"/>',
    d: '<rect x="8" y="10.4" width="8" height="6.2" rx=".8"/>',
  }),
  caminhao: s('material', 'funcao', { // Compras e cotações: caminhão do depósito
    fs: '<rect x="2.4" y="5.4" width="11.6" height="11" rx=".8"/><path d="M14 8.6h4.2l3.4 4.2v3.6H14z"/>',
    d: '<path d="M15.6 10.2h2l1.8 2.4h-3.8z"/>',
    k: '<circle cx="6.6" cy="17.8" r="2.3"/><circle cx="17.4" cy="17.8" r="2.3"/>',
  }),
  notaComClipe: s('material', 'funcao', { // Cotação do fornecedor: a folha da cotação com o clipe e as linhas de preço
    fs: '<rect x="4.4" y="3.6" width="13.4" height="17.8" rx="1"/>',
    si: '<path d="M7.2 9.4h5.2M7.2 12.6h7.4M7.2 15.8h4.2"/>',
    d: '<circle cx="15.2" cy="15.8" r="1.3"/>',
    s: '<path d="M19.4 2.2v8.4a2.2 2.2 0 0 1-4.4 0V5"/>',
  }),
  caderneta: s('material', 'funcao', { // Lista de material: caderneta de espiral
    fs: '<rect x="5" y="4.6" width="14.4" height="17" rx="1.6"/>',
    s: '<path d="M8.4 2.6v4M12.2 2.6v4M16 2.6v4"/>',
    si: '<path d="M8.2 11h8M8.2 14.4h8M8.2 17.8h5"/>',
  }),
  deposito: s('material', 'funcao', { // Lojas: depósito com toldo listrado
    fs: '<rect x="4" y="10.6" width="16" height="10.4"/>',
    s: '<path d="M4.4 6.4V3.4h15.2v3"/>',
    xs: '<path d="M2.8 6.4h18.4l-1 4.4H3.8z"/>',
    si: '<path d="M7.4 6.4l-.4 4.4M12 6.4v4.4M16.6 6.4l.4 4.4"/>',
    d: '<rect x="10" y="14.2" width="4" height="6.8"/>',
  }),
  trena: s('material', 'funcao', { // Quantitativos: trena com a fita amarela
    fs: '<rect x="2.6" y="6.4" width="12.6" height="12.6" rx="3.4"/>',
    si: '<circle cx="8.9" cy="12.7" r="2.6"/>',
    xs: '<rect x="15.2" y="14.6" width="6.4" height="4.4"/>',
    sl: '<path d="M17.6 14.6v1.6M19.8 14.6v1.6"/>',
    s: '<path d="M21.6 13.6v6.4"/>',
  }),
  plantaComRegua: s('material', 'funcao', { // Quantidades pela planta: a planta com a régua embaixo
    fs: '<rect x="3.4" y="2.6" width="17.2" height="12.2" rx="1"/>',
    si: '<path d="M11.4 2.6v6H3.4M15.2 14.8v-4.4h5.4"/>',
    xs: '<rect x="2.6" y="17.2" width="18.8" height="4.2" rx=".8"/>',
    sl: '<path d="M6.4 17.2v1.8M10.2 17.2v1.8M14 17.2v1.8M17.8 17.2v1.8"/>',
  }),

  // Loja do app (decisão do dono, 11/12/2026; só com a chave 'loja' da instalação ligada ou o link de teste).
  sacolaDeCompras: s('material', 'funcao', { // Comprar material: a sacola com as alças e a etiqueta de preço
    s: '<path d="M8.4 7.4V6a3.6 3.6 0 0 1 7.2 0v1.4"/>',
    fs: '<path d="M4.2 7.4h15.6l-1.2 13.2a1 1 0 0 1-1 .9H6.4a1 1 0 0 1-1-.9z"/>',
    xs: '<path d="M9.4 11.6h5.2l1.6 1.8-1.6 1.8H9.4z"/>',
    k: '<circle cx="10.8" cy="13.4" r=".8"/>',
  }),
  balcaoDaLoja: s('material', 'funcao', { // Sou loja: o balcão com a caixa registradora em cima
    fs: '<rect x="2.6" y="12.4" width="18.8" height="8.8" rx="1"/>',
    xs: '<path d="M11.4 5.2h8.2v7.2h-8.2z"/>',
    d: '<rect x="12.8" y="6.6" width="5.4" height="2.4" rx=".4"/>',
    si: '<path d="M2.6 15.6h18.8M7 15.6v5.6"/>',
    s: '<path d="M4.6 12.4V9.6h4.4v2.8"/>',
  }),
  caixaComEtiqueta: s('material', 'funcao', { // Meus pedidos na loja: a caixa fechada com a etiqueta do pedido
    fs: '<path d="M3 7.6L12 3.4l9 4.2v9.2L12 21l-9-4.2z"/>',
    si: '<path d="M3 7.6l9 4.2 9-4.2M12 11.8V21"/>',
    xs: '<rect x="14.2" y="12.2" width="4.6" height="3.4" rx=".6"/>',
  }),

  // Equipe.
  turma: s('equipe', 'funcao', { // Equipe: duas pessoas, a da frente de capacete
    fs: '<circle cx="17.2" cy="7.6" r="2.6"/><path d="M15 17.6c.3-3 1.2-4.6 2.2-4.6 1.8 0 3.2 1.6 3.6 4.6z"/><circle cx="9" cy="10.2" r="3.2"/><path d="M2.4 21.4c.5-4 3.1-6.2 6.6-6.2s6.1 2.2 6.6 6.2z"/>',
    xs: '<path d="M5.4 9.4a3.6 3.6 0 0 1 7.2 0z"/>',
    sl: '<path d="M4.6 9.4h8.8"/>',
  }),
  cracha: s('equipe', 'funcao', { // Presenças: crachá
    s: '<path d="M10.2 2.4l1.8 5 1.8-5"/>',
    fs: '<rect x="5" y="6" width="14" height="16" rx="2"/>',
    d: '<rect x="9.8" y="8" width="4.4" height="1.8" rx=".9"/>',
    si: '<circle cx="12" cy="13.4" r="2.2"/><path d="M8.6 19.4c.6-1.8 1.8-2.8 3.4-2.8s2.8 1 3.4 2.8"/>',
  }),
  pinoRelogio: s('equipe', 'funcao', { // Ponto: o pino do local da obra com o relógio dentro
    fs: '<path d="M12 21.8s-7.2-6.6-7.2-12a7.2 7.2 0 0 1 14.4 0c0 5.4-7.2 12-7.2 12z"/>',
    d: '<circle cx="12" cy="9.8" r="4.2"/>',
    si: '<path d="M12 7.6v2.4l1.8 1.2"/>',
  }),
  envelope: s('equipe', 'funcao', { // Pagamentos e folha: envelope de pagamento com a nota
    b: '<rect x="6" y="2.8" width="12" height="8" rx=".6"/>',
    s: '<path d="M6 6.4V2.8h12v3.6M10.6 4.6h2.8"/>',
    fs: '<rect x="2.8" y="6.4" width="18.4" height="13.4" rx="1.4"/>',
    si: '<path d="M3.6 7.4l8.4 6 8.4-6"/>',
  }),
  folhinha: s('equipe', 'funcao', { // Fechar a semana: folhinha com o visto
    fs: '<rect x="3.4" y="4.8" width="17.2" height="16" rx="2"/>',
    d: '<path d="M3.4 9.4V6.8a2 2 0 0 1 2-2h13.2a2 2 0 0 1 2 2v2.6z"/>',
    s: '<path d="M8 2.6v4M16 2.6v4"/>',
    si: '<path d="M8.6 14.8l2.4 2.4 4.4-4.6"/>',
  }),
  despertador: s('equipe', 'funcao', { // Dia do fechamento: despertador
    xs: '<path d="M3 7.6a3.2 3.2 0 0 1 4.6-4.4z"/><path d="M21 7.6a3.2 3.2 0 0 0-4.6-4.4z"/>',
    fs: '<circle cx="12" cy="13.2" r="7.6"/>',
    d: '<circle cx="12" cy="13.2" r="5.2"/>',
    s: '<path d="M7 19.4l-1.8 2.2M17 19.4l1.8 2.2"/>',
    sl: '<path d="M12 10v3.4l2.4 1.4"/>',
  }),
  ampulheta: s('equipe', 'funcao', { // Equipe e prazo: ampulheta com a areia descendo
    s: '<path d="M5 2.8h14M5 21.2h14"/>',
    fs: '<path d="M6.6 2.8h10.8c0 4.4-3 6.4-4.2 9.2 1.2 2.8 4.2 4.8 4.2 9.2H6.6c0-4.4 3-6.4 4.2-9.2-1.2-2.8-4.2-4.8-4.2-9.2z"/>',
    xs: '<path d="M8.6 5.6h6.8c-.6 1.8-2 2.8-3.4 4.4-1.4-1.6-2.8-2.6-3.4-4.4zM8.4 19.6c.4-2 1.8-3 3.6-3.6 1.8.6 3.2 1.6 3.6 3.6z"/>',
    sl: '<path d="M12 12v3.2"/>',
  }),
  // Rede de profissionais (Marco 6, fora do MVP: só com a chave 'rede' da instalação ligada).
  lupaPessoa: s('equipe', 'funcao', { // Achar profissional: lupa com a pessoa dentro
    fs: '<circle cx="10.2" cy="10.2" r="6.8"/>',
    xs: '<path d="M16.1 14.6l5 5a1.6 1.6 0 0 1-2.3 2.3l-5-5z"/>',
    si: '<circle cx="10.2" cy="8.8" r="1.8"/><path d="M7 13.8c.6-1.7 1.7-2.6 3.2-2.6s2.6.9 3.2 2.6"/>',
  }),
  videoConsulta: s('equipe', 'funcao', { // Minhas consultas: tela com a pessoa e a câmera ao lado
    fs: '<rect x="2.4" y="5.4" width="13.8" height="13.2" rx="2"/>',
    xs: '<path d="M16.2 10.4l5.4-3.2v9.6l-5.4-3.2z"/>',
    si: '<circle cx="9.3" cy="10.2" r="2"/><path d="M5.8 16.2c.6-1.6 1.8-2.4 3.5-2.4s2.9.8 3.5 2.4"/>',
  }),
  orcamentoPedido: s('equipe', 'funcao', { // Meus pedidos de orçamento: folha com a dobra e a seta de mandar
    fs: '<path d="M3.6 2.8h9.4l4 4v14.4H3.6z"/>',
    s: '<path d="M13 2.8v4h4"/>',
    si: '<path d="M6.4 10.2h7.4M6.4 13.2h4.6"/>',
    xs: '<path d="M12.6 17l9-3.6-3.2 8.6-2-3.4z"/>',
  }),
  cartaoDeVisita: s('equipe', 'funcao', { // Sou profissional: a pessoa de capacete com o selo de visto
    fs: '<circle cx="9.6" cy="9.8" r="3.4"/><path d="M2.6 21.4c.6-4.2 3.2-6.6 7-6.6s6.4 2.4 7 6.6z"/>',
    xs: '<path d="M5.8 9a3.8 3.8 0 0 1 7.6 0z"/><circle cx="18.2" cy="6.4" r="3.4"/>',
    si: '<path d="M16.6 6.4l1.1 1.1 2.1-2.2"/>',
  }),

  // Dinheiro.
  calculadora: s('dinheiro', 'funcao', { // Orçamento: calculadora
    fs: '<rect x="4.8" y="2.6" width="14.4" height="18.8" rx="2.4"/>',
    d: '<rect x="7.4" y="5.2" width="9.2" height="4" rx=".8"/>',
    si: '<path d="M8.6 13.2h.01M12 13.2h.01M15.4 13.2h.01M8.6 17h.01M12 17h.01M15.4 17h.01"/>',
  }),
  tabela: s('dinheiro', 'funcao', { // Planilha: tabela com a primeira coluna marcada
    fs: '<rect x="2.8" y="3.8" width="18.4" height="16.4" rx="1.4"/>',
    d: '<path d="M8.8 3.8v16.4H4.2a1.4 1.4 0 0 1-1.4-1.4V5.2a1.4 1.4 0 0 1 1.4-1.4z"/>',
    si: '<path d="M2.8 9.2h18.4M2.8 14.6h18.4M8.8 3.8v16.4M14.8 3.8v16.4"/>',
  }),
  curva: s('dinheiro', 'funcao', { // Cronograma previsto: a curva do previsto com o ponto
    f: '<path d="M5.6 20.6v-3c4.6 0 5.6-11 13-11v14z"/>',
    s: '<path d="M3.4 3.4v17.2h17.2M5.6 17.6c4.6 0 5.6-11 13-11"/>',
    xs: '<circle cx="18.6" cy="6.6" r="2"/>',
  }),
  notaFiscal: s('dinheiro', 'funcao', { // Notas e contador: nota com o picote
    fs: '<path d="M5.4 2.6h13.2v18.8l-2.2-1.5-2.2 1.5-2.2-1.5-2.2 1.5-2.2-1.5-2.2 1.5z"/>',
    si: '<path d="M8.4 7h7.2M8.4 10.4h7.2M8.4 13.8h4"/>',
  }),
  caixaDePapelao: s('dinheiro', 'funcao', { // Material do mês: caixa de papelão com a fita
    fs: '<rect x="3.4" y="8.6" width="17.2" height="12.4" rx=".8"/>',
    s: '<path d="M3.4 8.6l2.2-4.4h12.8l2.2 4.4"/>',
    d: '<rect x="10.2" y="8.6" width="3.6" height="5"/>',
  }),
  porcento: s('dinheiro', 'funcao', { // Estimativa de impostos: folha com o sinal de por cento
    fs: '<path d="M6.4 2.6h8.4l4.4 4.4v13a1.4 1.4 0 0 1-1.4 1.4H6.4A1.4 1.4 0 0 1 5 20V4a1.4 1.4 0 0 1 1.4-1.4z"/>',
    xs: '<path d="M14.8 2.6V7h4.4z"/>',
    d: '<circle cx="9.6" cy="11" r="1.7"/><circle cx="14.4" cy="17" r="1.7"/>',
    si: '<path d="M15 10.2l-6 7.6"/>',
  }),
  contador: s('dinheiro', 'funcao', { // Falar com um contador: pessoa de gravata
    fs: '<circle cx="12" cy="7.2" r="3.8"/><path d="M3.8 21.4c.6-4.6 3.8-7.4 8.2-7.4s7.6 2.8 8.2 7.4z"/>',
    xs: '<path d="M12 14.2l-1.8 1.8 1.8 4.8 1.8-4.8z"/>',
  }),
  cofreForte: s('dinheiro', 'funcao', { // Cofre: cofre-forte com o segredo
    fs: '<rect x="3" y="3.6" width="18" height="15.6" rx="2"/>',
    s: '<path d="M6.4 19.2v2.2M17.6 19.2v2.2"/>',
    d: '<circle cx="12" cy="11.4" r="3.6"/>',
    sl: '<path d="M12 11.4l1.8-1.8"/>',
  }),
  balaoPergunta: s('dinheiro', 'funcao', { // Detalhar a obra: balão com o ponto de pergunta, a ponta no meio
    fs: '<path d="M4.2 3.4h15.6a1.8 1.8 0 0 1 1.8 1.8v10a1.8 1.8 0 0 1-1.8 1.8h-5.2L12 20.8 9.4 17H4.2a1.8 1.8 0 0 1-1.8-1.8v-10a1.8 1.8 0 0 1 1.8-1.8z"/>',
    si: '<path d="M9.7 8.6a2.3 2.3 0 1 1 3.5 2c-.8.5-1.2 1-1.2 1.8M12 14.6h.01"/>',
  }),
  maoComMoeda: s('dinheiro', 'funcao', { // Simular crédito para a obra: mão aberta com a moeda em cima
    fs: '<path d="M2.6 14.6h3.2l3-1.6h4.8a1.5 1.5 0 0 1 0 3h4.2l3.2-2.4a1.5 1.5 0 0 1 2 2.2l-4.6 4.6H2.6z"/>',
    xs: '<circle cx="13.2" cy="6.6" r="4"/>',
    si: '<path d="M13.2 4.8v3.6M10.4 16h3.4"/>',
  }),
  termoAssinado: s('dinheiro', 'funcao', { // Autorizações: folha com o visto num selo redondo
    fs: '<path d="M5.4 2.6h8.8l4.2 4.2v5.4H11v9.2H5.4z"/>',
    xs: '<circle cx="16.4" cy="17" r="4.4"/>',
    si: '<path d="M14.4 17l1.4 1.5 2.7-2.9M8 7.2h4.6M8 10.2h5.6"/>',
  }),

  casaComMoeda: s('dinheiro', 'funcao', { // Financiamento da obra: casa com a moeda da parcela na frente
    fs: '<path d="M2.8 11.2L11 3.6l8.2 7.6v9.6H2.8z"/>',
    s: '<path d="M1.6 12.2L11 3.4l9.4 8.8"/>',
    xs: '<circle cx="16.4" cy="16.6" r="4.6"/>',
    si: '<path d="M16.4 14.4v4.4M15 15.6c.2-.6.8-.9 1.5-.9.8 0 1.4.4 1.4 1s-.6.8-1.4.9c-.8.1-1.5.4-1.5 1 0 .6.6 1 1.4 1 .7 0 1.3-.3 1.5-.9"/>',
  }),

  // Fotos.
  camera: s('fotos', 'funcao', { // Tirar foto: câmera
    fs: '<path d="M2.8 8.2a1.6 1.6 0 0 1 1.6-1.6h3l1.6-2.4h6l1.6 2.4h3a1.6 1.6 0 0 1 1.6 1.6v10a1.6 1.6 0 0 1-1.6 1.6H4.4a1.6 1.6 0 0 1-1.6-1.6z"/>',
    d: '<circle cx="12" cy="13" r="3.8"/>',
    sl: '<circle cx="12" cy="13" r="1.4"/>',
  }),
  filme: s('fotos', 'funcao', { // Fotos da obra: tira de filme
    fs: '<rect x="2.4" y="4.6" width="19.2" height="14.8" rx="1.4"/>',
    d: '<rect x="4.6" y="8.6" width="6.4" height="6.8" rx=".4"/><rect x="13" y="8.6" width="6.4" height="6.8" rx=".4"/>',
    k: '<rect x="4.4" y="5.8" width="1.6" height="1.4" rx=".3"/><rect x="8.2" y="5.8" width="1.6" height="1.4" rx=".3"/><rect x="12" y="5.8" width="1.6" height="1.4" rx=".3"/><rect x="15.8" y="5.8" width="1.6" height="1.4" rx=".3"/><rect x="4.4" y="16.8" width="1.6" height="1.4" rx=".3"/><rect x="8.2" y="16.8" width="1.6" height="1.4" rx=".3"/><rect x="12" y="16.8" width="1.6" height="1.4" rx=".3"/><rect x="15.8" y="16.8" width="1.6" height="1.4" rx=".3"/>',
  }),
  pilhaDeFotos: s('fotos', 'funcao', { // Todas as fotos: a pilha de fotos, a de cima com o sol
    s: '<path d="M6.6 5.4V3.6a1 1 0 0 1 1-1h12.8a1 1 0 0 1 1 1v12.8a1 1 0 0 1-1 1h-1.8"/>',
    fs: '<rect x="2.6" y="6.6" width="14.8" height="14.8" rx="1"/>',
    d: '<rect x="4.8" y="8.8" width="10.4" height="8.2" rx=".4"/>',
    xs: '<circle cx="12.4" cy="11.4" r="1.6"/>',
    sl: '<path d="M4.8 16.6l3.4-3.4 3.4 3.4"/>',
  }),
  esquadro: s('fotos', 'funcao', { // Medições para confirmar: esquadro com as marcas
    fs: '<path d="M3.2 2.6h4.6v13.6h13.6v4.6H4.4a1.2 1.2 0 0 1-1.2-1.2z"/>',
    xs: '<rect x="3.2" y="16.2" width="4.6" height="4.6" rx=".6"/>',
    si: '<path d="M7.8 6.2H5.6M7.8 9.4H5.6M7.8 12.6H5.6M11.2 16.2v2.2M14.4 16.2v2.2M17.6 16.2v2.2"/>',
  }),
  tomada: s('fotos', 'funcao', { // Canos e fios: tomada de três pinos
    fs: '<rect x="3" y="3" width="18" height="18" rx="4.4"/>',
    d: '<circle cx="12" cy="12" r="6.2"/>',
    k: '<circle cx="9.5" cy="10.8" r="1.25"/><circle cx="14.5" cy="10.8" r="1.25"/><circle cx="12" cy="15" r="1.25"/>',
  }),
  roloNaFoto: s('fotos', 'funcao', { // Cor da parede pela foto: a foto com metade pintada e o rolo de pintura embaixo
    fs: '<rect x="2.6" y="2.6" width="18.8" height="13.8" rx="1.6"/>',
    d: '<path d="M4.8 4.8h7.2v9.4H4.8z"/>',
    xs: '<rect x="9.4" y="16.8" width="12" height="4.6" rx="1.4"/>',
    s: '<path d="M9.4 19.1H6.6v-3.4"/>',
  }),
  portaoNaFoto: s('fotos', 'funcao', { // Portão na foto: a foto com o portão em perspectiva e dois cantos marcados
    fs: '<rect x="2.6" y="2.6" width="18.8" height="13.8" rx="1.6"/>',
    d: '<path d="M6.2 6.6l11.2-1.8v9.6H6.2z"/>',
    sl: '<path d="M9.9 6v8.4M13.6 5.4v9M6.2 10.4l11.2-.8"/>',
    xs: '<rect x="5.4" y="17.8" width="13.2" height="3.6" rx="1.2"/>',
    k: '<circle cx="6.2" cy="6.6" r="1.4"/><circle cx="17.4" cy="4.8" r="1.4"/>',
  }),
  fotoComMedida: s('fotos', 'funcao', { // Medir pela foto: a foto com os dois pontos marcados e a régua embaixo
    fs: '<rect x="2.6" y="2.6" width="18.8" height="13.8" rx="1.6"/>',
    d: '<rect x="4.8" y="4.8" width="14.4" height="9.4" rx=".4"/>',
    xs: '<rect x="2.6" y="18.4" width="18.8" height="3.4" rx=".8"/>',
    sl: '<path d="M8 11.6l8-4.4M6.8 18.4v1.6M10.4 18.4v1.6M14 18.4v1.6M17.6 18.4v1.6"/>',
    k: '<circle cx="8" cy="11.6" r="1.4"/><circle cx="16" cy="7.2" r="1.4"/>',
  }),
  nivelDeBolha: s('fotos', 'funcao', { // Nível do terreno: o nível de bolha em cima do chão em declive
    fs: '<rect x="2.6" y="4.6" width="18.8" height="7" rx="1.4"/>',
    d: '<rect x="8.2" y="6.4" width="7.6" height="3.4" rx="1.7"/>',
    xs: '<circle cx="12" cy="8.1" r="1.1"/>',
    s: '<path d="M2.4 21.2l19.2-5.4"/>',
    sl: '<path d="M6.4 19.4v-4.2M17.6 16.3v-1.6"/>',
  }),

  // Projetos.
  prancha: s('projetos', 'funcao', { // Projetos: folha de projeto com o carimbo no canto
    fs: '<rect x="2.4" y="4.2" width="19.2" height="15.6" rx="1"/>',
    d: '<rect x="14.2" y="14" width="7.4" height="5.8"/>',
    si: '<path d="M5.4 7.6h6.4v8.6H5.4zM8.6 7.6v3.4M5.4 12.6h2"/>',
    xs: '<rect x="15.8" y="15.6" width="4.2" height="1.4" rx=".4"/>',
  }),
  compasso: s('projetos', 'funcao', { // Planta (estudo e planta completa): compasso de desenho, aberto
    fs: '<path d="M10.2 6.4l2.4 1-6 13.8-.8-.3z"/><path d="M13.8 6.4l-2.4 1 6 13.8.8-.3z"/>',
    s: '<path d="M12 2.4V1.2M7.6 15.4q4.4 2.4 8.8 0"/>',
    xs: '<circle cx="12" cy="5" r="2.6"/>',
  }),
  fachadaComCorte: s('projetos', 'funcao', { // Desenhos do estudo: a fachada da casa com a linha do corte
    fs: '<path d="M3.4 10.4L12 3.6l8.6 6.8v10.4H3.4z"/>',
    d: '<rect x="6.4" y="13" width="3.6" height="7.8"/>',
    si: '<path d="M13.4 13h4v3.6h-4z"/>',
    sl: '<path d="M12 1.6v2M12 6.4v2.4M12 11.6v2.4M12 16.8v2.4M12 22v.6"/>',
  }),
  plantaComClipe: s('projetos', 'funcao', { // Levantamento pela planta: a folha da planta com o clipe do anexo
    fs: '<rect x="3" y="4.6" width="15.2" height="16.8" rx="1"/>',
    si: '<path d="M6 8.6h5.6v5.8H6zM11.6 11.4h3.8M8.8 14.4v4"/>',
    s: '<path d="M18.6 2.4v9.2a2.3 2.3 0 0 1-4.6 0V5.2"/>',
  }),
  cubo: s('projetos', 'funcao', { // Planta 3D e vídeo: cubo
    fs: '<path d="M12 2.6l8.6 4.8v9.4L12 21.6l-8.6-4.8V7.4z"/>',
    d: '<path d="M12 2.6l8.6 4.8L12 12.2 3.4 7.4z"/>',
    si: '<path d="M12 12.2v9.4M3.4 7.4L12 12.2l8.6-4.8"/>',
  }),
  carimbo: s('projetos', 'funcao', { // Revisões de projeto: carimbo
    fs: '<circle cx="12" cy="5" r="2.6"/><rect x="10.4" y="7.2" width="3.2" height="4.4"/><rect x="4.6" y="11.4" width="14.8" height="4.4" rx="1"/>',
    xs: '<rect x="3.6" y="18.4" width="16.8" height="2.8" rx="1.4"/>',
  }),
  pino: s('projetos', 'funcao', { // Locais: pino de lugar
    fs: '<path d="M12 21s-6.8-6.4-6.8-11.4a6.8 6.8 0 0 1 13.6 0C18.8 14.6 12 21 12 21z"/>',
    d: '<circle cx="12" cy="9.6" r="2.6"/>',
    s: '<path d="M7.6 21.6h8.8"/>',
  }),
  degraus: s('projetos', 'funcao', { // Etapas: degraus, o do meio é a etapa de agora
    fs: '<path d="M2.6 21.4V16h5.2v-5.2H13V5.6h8.4v15.8z"/>',
    d: '<rect x="7.8" y="10.8" width="5.2" height="10.6"/>',
  }),
  gantt: s('projetos', 'funcao', { // Cronograma: barras no tempo
    s: '<path d="M3.4 3.4v17.2h17.2"/>',
    fs: '<rect x="6.4" y="5" width="7.6" height="3.4" rx="1.2"/><rect x="13" y="15.2" width="7" height="3.4" rx="1.2"/>',
    xs: '<rect x="9.4" y="10.1" width="8.6" height="3.4" rx="1.2"/>',
  }),
  colher: s('projetos', 'funcao', { // Guias: colher de pedreiro
    fs: '<path d="M3 21.4l1.8-9.2 7.4 7.4z"/>',
    s: '<path d="M8.5 15.9l2.6-2.6"/>',
    xs: '<path d="M10.8 11.2L19.4 2.6a1.7 1.7 0 0 1 2.4 2.4L13.2 13.6a1.7 1.7 0 0 1-2.4-2.4z"/>',
  }),
  frenteDeCasa: s('projetos', 'funcao', { // Fachadas de casa: a frente com a mureta reta e a garagem do lado
    xs: '<rect x="2" y="4.6" width="12.8" height="2.4" rx=".6"/>',
    fs: '<rect x="2.8" y="7" width="11.2" height="14.2" rx=".4"/><rect x="14" y="10.8" width="7.2" height="10.4" rx=".4"/>',
    d: '<rect x="6.4" y="14.2" width="3.6" height="7"/>',
    si: '<path d="M15.8 13.6h3.6M15.8 16h3.6M15.8 18.4h3.6"/>',
  }),
  portao: s('projetos', 'funcao', { // Modelos de portão: o portão de grade entre os dois pilares
    fs: '<rect x="2.4" y="5" width="3.4" height="16.2" rx=".4"/><rect x="18.2" y="5" width="3.4" height="16.2" rx=".4"/>',
    s: '<path d="M5.8 8.6h12.4v12.6H5.8z"/>',
    sl: '<path d="M8.9 8.6v12.6M12 8.6v12.6M15.1 8.6v12.6M5.8 14.6h12.4"/>',
  }),
  arquitetura: s('projetos', 'funcao', { // Estilos de casa: a fachada com o frontão e as colunas
    xs: '<path d="M2.6 9L12 3.2 21.4 9z"/>',
    fs: '<rect x="4.4" y="11.4" width="3.2" height="9.8" rx=".4"/><rect x="10.4" y="11.4" width="3.2" height="9.8" rx=".4"/><rect x="16.4" y="11.4" width="3.2" height="9.8" rx=".4"/>',
    s: '<path d="M2.4 21.2h19.2"/>',
  }),

  // Papéis.
  pasta: s('papeis', 'funcao', { // Documentação: pasta com o papel saindo
    b: '<rect x="6.4" y="3" width="11.6" height="8" rx=".6"/>',
    s: '<path d="M6.4 6.6V3h11.6v3.6"/>',
    fs: '<path d="M2.6 7.4A1.4 1.4 0 0 1 4 6h4.6l1.8 2.2H20a1.4 1.4 0 0 1 1.4 1.4v10a1.4 1.4 0 0 1-1.4 1.4H4a1.4 1.4 0 0 1-1.4-1.4z"/>',
  }),
  gaveteiro: s('papeis', 'funcao', { // Arquivo da obra: gaveteiro
    fs: '<rect x="4.4" y="2.6" width="15.2" height="18.8" rx="1.4"/>',
    si: '<path d="M4.4 8.9h15.2M4.4 15.1h15.2M10.2 5.8h3.6M10.2 12h3.6M10.2 18.2h3.6"/>',
  }),
  bandeira: s('papeis', 'funcao', { // Fim da obra: bandeira na cumeeira
    fs: '<path d="M2.6 21.2l7.6-6.4 7.6 6.4z"/>',
    s: '<path d="M10.2 14.8V2.8"/>',
    xs: '<path d="M10.2 3.2h9.4l-2.4 3.2 2.4 3.2h-9.4z"/>',
  }),
  chaveDaCasa: s('papeis', 'funcao', { // Memória da casa: chave com a cabeça de casinha
    fs: '<path d="M2.6 11.2L7.4 7l4.8 4.2v6.6H2.6z"/>',
    s: '<path d="M12.2 13.6h9.2M18.6 13.6v3.4M15.8 13.6v2.4"/>',
    d: '<rect x="6.2" y="13.4" width="2.4" height="4.4" rx=".4"/>',
  }),
  camaArrumada: s('papeis', 'funcao', { // Enxoval da casa: cama arrumada com o travesseiro
    fs: '<rect x="2.8" y="12.2" width="18.4" height="5.2" rx="1"/>',
    s: '<path d="M2.8 5.4v15.4M21.2 17.4v3.4"/>',
    xs: '<rect x="5" y="8.6" width="5.6" height="3.6" rx="1.2"/>',
    si: '<path d="M12.6 12.2v5.2"/>',
  }),

  // Mais.
  convite: s('mais', 'funcao', { // Pessoas e convites: pessoa com o mais
    fs: '<circle cx="9.4" cy="7.8" r="3.6"/><path d="M2.8 20.6c.6-4 3.2-6.4 6.6-6.4s6 2.4 6.6 6.4z"/>',
    xs: '<circle cx="18.4" cy="8.6" r="3.6"/>',
    si: '<path d="M18.4 6.9v3.4M16.7 8.6h3.4"/>',
  }),
  lupa: s('mais', 'funcao', { // Consultar a obra: lupa
    fs: '<circle cx="10.2" cy="10.2" r="6.6"/>',
    xs: '<path d="M16.3 14.1l5.2 5.2a1.6 1.6 0 0 1-2.3 2.3l-5.2-5.2z"/>',
    si: '<path d="M7 9.4a3.4 3.4 0 0 1 2.4-2.4"/>',
  }),
  balao: s('mais', 'funcao', { // Mensagens: balão de conversa
    fs: '<path d="M4.2 4.6h15.6a1.8 1.8 0 0 1 1.8 1.8v9.2a1.8 1.8 0 0 1-1.8 1.8H10.4l-4.8 3.8v-3.8H4.2a1.8 1.8 0 0 1-1.8-1.8V6.4a1.8 1.8 0 0 1 1.8-1.8z"/>',
    d: '<circle cx="7.8" cy="11" r="1.3"/><circle cx="12" cy="11" r="1.3"/><circle cx="16.2" cy="11" r="1.3"/>',
  }),
  seuZe: s('mais', 'funcao', { // Seu Zé, o assistente de dúvidas: o rosto de bonequinho com capacete e bigode
    fs: '<path d="M5.4 10.4a6.6 6.6 0 0 1 13.2 0z"/><rect x="3.6" y="10.2" width="16.8" height="2.4" rx="1.1"/>',
    s: '<path d="M6.8 12.6v1.8a5.2 5.2 0 0 0 10.4 0v-1.8"/>',
    si: '<path d="M9 17c1.1-.9 2.3-.9 3 0 .7-.9 1.9-.9 3 0"/>',
    k: '<circle cx="9.7" cy="14.4" r=".9"/><circle cx="14.3" cy="14.4" r=".9"/>',
  }),
  duvida: s('mais', 'funcao', { // Tirar dúvida: o balão redondo com a interrogação (também o botão de dúvida dos campos)
    fs: '<path d="M12 2.8a8.6 8.6 0 0 1 0 17.2c-1.4 0-2.7-.3-3.9-.9L3.4 20.6l1.4-4.3A8.6 8.6 0 0 1 12 2.8z"/>',
    si: '<path d="M9.4 9.2a2.6 2.6 0 1 1 3.8 2.3c-.8.4-1.2 1-1.2 1.8v.6"/>',
    k: '<circle cx="12" cy="16.6" r="1.2"/>',
  }),
  balde: s('mais', 'funcao', { // Mais desta obra: balde de massa, com a alça
    fs: '<path d="M5 9.4h14l-1.5 10.4a1.6 1.6 0 0 1-1.6 1.4H8.1a1.6 1.6 0 0 1-1.6-1.4z"/>',
    xs: '<path d="M6 9.4c.4-1.8 1.8-2.8 3.2-2.4.8-1.3 3-1.6 4.2-.4 1.4-.7 3.6.2 4.6 2.8z"/>',
    s: '<path d="M4.2 11.6C2.6 6.2 6.4 2.8 12 2.8s9.4 3.4 7.8 8.8"/>',
    si: '<path d="M6.2 14.2h11.6"/>',
  }),
  tijolos: s('tijolo', 'funcao', { // Tijolos do app: tijolos empilhados, o de cima com os furos
    fs: '<rect x="2.4" y="14.2" width="9.4" height="6.2" rx=".8"/><rect x="12.2" y="14.2" width="9.4" height="6.2" rx=".8"/><rect x="7.3" y="7.4" width="9.4" height="6.2" rx=".8"/>',
    si: '<path d="M10 10.5h.01M12 10.5h.01M14 10.5h.01"/>',
  }),
  estante: s('mais', 'funcao', { // De onde vêm os números: estante com os livros, o da ponta inclinado
    s: '<path d="M2.4 21.2h19.2"/>',
    fs: '<rect x="3.8" y="4.4" width="4.4" height="16.8" rx=".6"/><rect x="9.6" y="7.6" width="4.4" height="13.6" rx=".6"/>',
    xs: '<path d="M15.2 9.4l3.4-1 3.2 11.8-3.4 1z"/>',
    si: '<path d="M3.8 8h4.4M9.6 11h4.4"/>',
  }),
  termosDeUso: s('mais', 'funcao', { // Termos de uso: folha com as linhas do texto e o "i" num selo redondo
    fs: '<path d="M4.6 2.6h9.6l4.2 4.2v5H12v9.6H4.6z"/>',
    xs: '<circle cx="16.8" cy="17" r="4.6"/>',
    si: '<path d="M7.4 7h5M7.4 10.2h6.4M7.4 13.4h3M16.8 16.2v3.2M16.8 14.4h.01"/>',
  }),
  privacidade: s('mais', 'funcao', { // Política de privacidade: a folha do texto com um cadeado no canto
    fs: '<path d="M4.6 2.6h9.6l4.2 4.2v5H12v9.6H4.6z"/>',
    xs: '<rect x="12.6" y="15" width="8.6" height="6.8" rx="1.2"/>',
    s: '<path d="M14.6 15v-1.4a2.3 2.3 0 0 1 4.6 0V15"/>',
    si: '<path d="M7.4 7h5M7.4 10.2h6.4M7.4 13.4h3M16.9 17.6v1.6"/>',
  }),
  // Configurações na família neutra (miolo amarelo), como o sino e a chave do cabeçalho: o azulejo roxo saiu.
  chaveDeBoca: s('util', 'funcao', { // Configurações: chave de boca
    rot: -45,
    fs: '<path d="M3.6 10.4H14.2A4.4 4.4 0 0 1 21.6 9.6L19 10.6V13.4L21.6 14.4A4.4 4.4 0 0 1 14.2 13.6H3.6A1.6 1.6 0 0 1 3.6 10.4Z"/>',
    si: '<path d="M5.6 12h.01"/>',
  }),
  fichaDaPessoa: s('mais', 'funcao', { // Meu perfil: ficha deitada com o retrato e as linhas do que o app sabe
    fs: '<rect x="2.4" y="4.6" width="19.2" height="14.8" rx="2"/>',
    d: '<rect x="4.8" y="7.2" width="6.8" height="9.6" rx="1"/>',
    si: '<circle cx="8.2" cy="10.6" r="1.7"/><path d="M5.8 16.2c.4-1.6 1.2-2.6 2.4-2.6s2 1 2.4 2.6"/>',
    xs: '<rect x="13.8" y="8.4" width="5.6" height="2.4" rx="1.2"/>',
    sl: '<path d="M13.8 13.4h5.6M13.8 16.2h3.4"/>',
  }),
  fioDePrumo: s('mais', 'funcao', { // Meu Prumo: o fio de prumo (a linha presa em cima e o peso em ponta)
    s: '<path d="M7.4 2.8h9.2M12 2.8v6.4"/>',
    fs: '<path d="M8.4 9.2h7.2l-.6 5.2L12 21.4l-3-7z"/>',
    si: '<path d="M8.9 12.4h6.2"/>',
  }),
  nuvemComSeta: s('mais', 'funcao', { // Guardar na nuvem: a nuvem e a seta que sobe para ela
    fs: '<path d="M6.9 16.4a4.3 4.3 0 0 1-.5-8.6 5.8 5.8 0 0 1 11.3 1.5 3.6 3.6 0 0 1-.5 7.1z"/>',
    sl: '<path d="M12 21.6v-8.4M9.2 15.8l2.8-2.8 2.8 2.8"/>',
  }),
  sino: s('util', 'funcao', { // Avisos: sino (neutro, no cabeçalho)
    s: '<path d="M12 2.6v2"/>',
    fs: '<path d="M5.6 16.6V11a6.4 6.4 0 0 1 12.8 0v5.6l1.6 2.2H4z"/>',
    xs: '<circle cx="12" cy="20.8" r="1.8"/>',
  }),

  // Tipos de obra da calculadora.
  tipoCasa: s('tipo', 'tipo', { // casa térrea com telhado
    fs: '<rect x="4.6" y="10.6" width="14.8" height="10.2"/>',
    xs: '<path d="M2.2 11.4L12 4.2l9.8 7.2z"/>',
    d: '<rect x="10.2" y="14.6" width="3.6" height="6.2"/>',
  }),
  tipoSobrado: s('tipo', 'tipo', { // dois andares
    fs: '<rect x="5.4" y="9" width="13.2" height="12"/>',
    xs: '<path d="M3.6 9.4L12 3l8.4 6.4z"/>',
    si: '<path d="M5.4 15h13.2"/>',
    d: '<rect x="10.4" y="17" width="3.2" height="4"/>',
  }),
  tipoPredio: s('tipo', 'tipo', { // prédio de vários andares, com as janelas e a porta de entrada
    fs: '<rect x="5.6" y="2.6" width="12.8" height="18.6" rx=".6"/>',
    d: '<rect x="7.8" y="5" width="2.6" height="2.2"/><rect x="13.6" y="5" width="2.6" height="2.2"/><rect x="7.8" y="9.2" width="2.6" height="2.2"/><rect x="13.6" y="9.2" width="2.6" height="2.2"/><rect x="7.8" y="13.4" width="2.6" height="2.2"/><rect x="13.6" y="13.4" width="2.6" height="2.2"/><rect x="10.6" y="17.4" width="2.8" height="3.8"/>',
    s: '<path d="M2.4 21.2h19.2"/>',
  }),
  tipoApartamento: s('tipo', 'tipo', { // a fachada do prédio com um apartamento em destaque (a janela com a sacada)
    fs: '<rect x="3.6" y="3.4" width="16.8" height="17.8" rx=".6"/>',
    d: '<rect x="6.2" y="6" width="3.2" height="2.6"/><rect x="14.6" y="6" width="3.2" height="2.6"/><rect x="6.2" y="16" width="3.2" height="2.6"/><rect x="14.6" y="16" width="3.2" height="2.6"/>',
    xs: '<rect x="9.2" y="10" width="5.6" height="4.2" rx=".4"/>',
    si: '<path d="M8.4 14.2h7.2"/>',
  }),
  tipoChale: s('tipo', 'tipo', { // chalé em "A": o telhado inclinado até o chão, a porta e a janela redonda do mezanino
    fs: '<path d="M12 2.4L21.6 21.2H2.4z"/>',
    d: '<path d="M9.8 21.2v-4.6a2.2 2.2 0 0 1 4.4 0v4.6z"/>',
    xs: '<circle cx="12" cy="9.6" r="1.7"/>',
    si: '<path d="M7.6 13.4h8.8"/>',
  }),
  tipoSerralheria: s('tipo', 'tipo', { // portão de grade de duas folhas, com as barras e a fechadura
    s: '<path d="M2.6 21.2V5.4h18.8v15.8M12 5.4v15.8"/>',
    si: '<path d="M6.2 5.4v15.8M8.8 5.4v15.8M15.2 5.4v15.8M17.8 5.4v15.8M2.6 9.4h18.8"/>',
    xs: '<rect x="10.6" y="12.6" width="2.8" height="3.2" rx=".4"/>',
  }),
  tipoEsquadria: s('tipo', 'tipo', { // janela de duas folhas com o vidro e o batente
    fs: '<rect x="3.4" y="3.4" width="17.2" height="17.2" rx=".6"/>',
    d: '<rect x="5.6" y="5.6" width="5.6" height="12.8"/><rect x="12.8" y="5.6" width="5.6" height="12.8"/>',
    si: '<path d="M7 8.6l2.4-2M14.2 8.6l2.4-2"/>',
  }),
  tipoVidro: s('tipo', 'tipo', { // painel de vidro com o reflexo e o perfil embaixo
    fs: '<rect x="4.4" y="2.8" width="15.2" height="16" rx=".6"/>',
    d: '<path d="M2.6 21.2h18.8"/>',
    si: '<path d="M8 9.4l3.4-3.4M8 13.6l6.8-6.8M12.6 15.2l3.4-3.4"/>',
  }),
  tipoReforma: s('tipo', 'tipo', { // rolo de pintura
    xs: '<rect x="2.8" y="3.4" width="14.4" height="5.6" rx="1.6"/>',
    s: '<path d="M17.2 6.2h2.6v5.4H12v3.2"/>',
    fs: '<rect x="10" y="14.4" width="4" height="7.2" rx="1.2"/>',
  }),
  tipoGourmet: s('tipo', 'tipo', { // churrasqueira de alvenaria com a chaminé
    xs: '<path d="M10 2.6h4v4.2h-4z"/>',
    s: '<path d="M5.4 11.2L8.6 6.8h6.8l3.2 4.4"/>',
    fs: '<rect x="3.4" y="11.2" width="17.2" height="9.8" rx=".6"/>',
    d: '<rect x="7" y="13.8" width="10" height="4.6" rx=".6"/>',
    si: '<path d="M7 16.1h10"/>',
  }),
  tipoMuro: s('tipo', 'tipo', { // muro de blocos com a capa
    fs: '<rect x="2.4" y="7.4" width="19.2" height="12.6" rx=".6"/>',
    xs: '<rect x="1.6" y="4.6" width="20.8" height="2.8" rx=".6"/>',
    si: '<path d="M2.4 11.6h19.2M2.4 15.8h19.2M8.8 7.4v4.2M15.2 7.4v4.2M5.6 11.6v4.2M12 11.6v4.2M18.4 11.6v4.2M8.8 15.8V20M15.2 15.8V20"/>',
  }),
  tipoPiscina: s('tipo', 'tipo', { // escada de piscina e a água (detalhe azul)
    s: '<path d="M8.2 16V6.4a2.2 2.2 0 0 0-4.4 0M16.2 16V6.4a2.2 2.2 0 0 0-4.4 0M8.2 9h8M8.2 12.6h8"/>',
    xs: '<path d="M2.2 17c1.7 0 1.7 1.4 3.3 1.4s1.7-1.4 3.3-1.4 1.7 1.4 3.3 1.4 1.6-1.4 3.2-1.4 1.7 1.4 3.3 1.4 1.6-1.4 3.2-1.4v4.6H2.2z"/>',
  }),
  tipoArea: s('tipo', 'tipo', { // só uma área: a casa que já existe (só o traço) e, ao lado, a área da obra cheia
    s: '<path d="M2.4 12.4L7.4 8.2l5 4.2M3.6 11.4v9h7.6v-9"/>',
    xs: '<rect x="13.8" y="12.8" width="7.8" height="7.6" rx=".6"/>',
  }),
  tipoEletricista: s('tipo', 'tipo', { // serviço de eletricista: a tomada com o raio em cima
    fs: '<rect x="4.2" y="9.4" width="15.6" height="12" rx="2"/>',
    d: '<circle cx="12" cy="15.4" r="3.2"/>',
    si: '<path d="M10.8 14.6v1.6M13.2 14.6v1.6"/>',
    xs: '<path d="M13.4 1.8L9.6 6.4h3l-1.6 3.4 4.4-5h-3z"/>',
  }),
  tipoEncanador: s('tipo', 'tipo', { // serviço de encanador: a torneira e a gota
    fs: '<path d="M2.8 7.4h9.6a5.6 5.6 0 0 1 5.6 5.6v1.6h-4.4V13a1.2 1.2 0 0 0-1.2-1.2H2.8z"/>',
    s: '<path d="M7.6 7.4V4.2M5 4.2h5.2"/>',
    xs: '<path d="M15.8 16.8c-1 1.4-1.6 2.4-1.6 3.2a1.6 1.6 0 0 0 3.2 0c0-.8-.6-1.8-1.6-3.2z"/>',
  }),
  tipoOutra: s('tipo', 'tipo', { // galpão
    fs: '<path d="M2.8 21V11.4C2.8 6.8 7 3.6 12 3.6s9.2 3.2 9.2 7.8V21z"/>',
    d: '<rect x="8.2" y="13.4" width="7.6" height="7.6"/>',
    sl: '<path d="M8.2 13.4l7.6 7.6M15.8 13.4l-7.6 7.6"/>',
  }),

  // Glifos (ações e conteúdo): traço na cor do texto; os que têm miolo ganham o amarelo neutro.
  inicio: s('util', 'glifo', { s: '<path d="M3.6 11L12 4l8.4 7M6 9.4v10.8h12V9.4"/>', si: '<path d="M10 20.2v-5h4v5"/>' }),
  voltar: s('util', 'glifo', { s: '<path d="M14.6 5l-7 7 7 7"/>' }),
  avancar: s('util', 'glifo', { s: '<path d="M9.4 5l7 7-7 7"/>' }),
  fechar: s('util', 'glifo', { s: '<path d="M6.4 6.4l11.2 11.2M17.6 6.4L6.4 17.6"/>' }),
  mais: s('util', 'glifo', { s: '<path d="M12 5v14M5 12h14"/>' }),
  menos: s('util', 'glifo', { s: '<path d="M5 12h14"/>' }),
  certo: s('util', 'glifo', { s: '<path d="M4.8 12.6l4.6 4.6 9.8-10"/>' }),
  trocar: s('util', 'glifo', { s: '<path d="M4 8.4h14.4M15 5l3.4 3.4L15 11.8M20 15.6H5.6M9 12.2l-3.4 3.4L9 19"/>' }),
  olho: s('util', 'glifo', { fs: '<path d="M2.4 12S6 5.6 12 5.6 21.6 12 21.6 12 18 18.4 12 18.4 2.4 12 2.4 12z"/>', d: '<circle cx="12" cy="12" r="3.4"/>', k: '<circle cx="12" cy="12" r="1.5"/>' }),
  alerta: s('util', 'glifo', { fs: '<path d="M12 3.2l9.6 16.8H2.4z"/>', si: '<path d="M12 9.4v4.8M12 17h.01"/>' }),
  info: s('util', 'glifo', { s: '<circle cx="12" cy="12" r="8.6"/>', si: '<path d="M12 11v5.4M12 7.8h.01"/>' }),
  copiar: s('util', 'glifo', { fs: '<rect x="9" y="9" width="11" height="11.4" rx="1.2"/>', s: '<path d="M5 15V4.6a1 1 0 0 1 1-1h9.6"/>' }),
  enviar: s('util', 'glifo', { fs: '<path d="M2.8 11.2L21 3.6l-6.6 17.2-3.2-6.8z"/>', si: '<path d="M11.2 14L21 3.6"/>' }),
  compartilhar: s('util', 'glifo', { s: '<path d="M12 14.6V3.6M8.2 7.2L12 3.6l3.8 3.6M5 11.4v8.8h14v-8.8"/>' }),
  baixar: s('util', 'glifo', { s: '<path d="M12 3.6v11M8 11l4 3.8 4-3.8M4.6 19.8h14.8"/>' }),
  lixeira: s('util', 'glifo', { fs: '<path d="M6.6 7.2l1 13.2h8.8l1-13.2z"/>', s: '<path d="M4.4 7.2h15.2M9.6 7.2V4.2h4.8v3"/>' }),
  lapis: s('util', 'glifo', { rot: -45, fs: '<rect x="3" y="10" width="13.2" height="4" rx=".6"/>', s: '<path d="M16.2 10l4.8 2-4.8 2"/>', k: '<path d="M19.4 11.3l1.6.7-1.6.7z"/>' }),
  relogio: s('util', 'glifo', { s: '<circle cx="12" cy="12" r="8.6"/>', si: '<path d="M12 7.4V12l3.2 2"/>' }),
  semSinal: s('util', 'glifo', { s: '<path d="M4 4l16 16M8.4 15.4a5 5 0 0 1 7.2 0M5 12a10 10 0 0 1 4.2-2.4M19 12a10 10 0 0 0-5.2-2.8"/>', k: '<circle cx="12" cy="19" r="1.1"/>' }),
  pessoa: s('util', 'glifo', { s: '<circle cx="12" cy="8" r="3.6"/><path d="M5 20.4c.7-3.8 3.2-6 7-6s6.3 2.2 7 6"/>' }),
  sol: s('util', 'glifo', { fs: '<circle cx="12" cy="12" r="4"/>', s: '<path d="M12 2.6v2.4M12 19v2.4M2.6 12H5M19 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7"/>' }),
  lua: s('util', 'glifo', { fs: '<path d="M19.6 14.6A8 8 0 0 1 9.4 4.4a8 8 0 1 0 10.2 10.2z"/>' }),
  sair: s('util', 'glifo', { s: '<path d="M13.6 3.6H5v16.8h8.6M10.4 12h10M17 8.6l3.4 3.4-3.4 3.4"/>' }),
  recarregar: s('util', 'glifo', { s: '<path d="M19 12a7 7 0 1 1-2.2-5.1M19.2 4.4V8h-3.6"/>' }),
  pontos: s('util', 'glifo', { k: '<circle cx="5.4" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18.6" cy="12" r="1.8"/>' }),
  clipe: s('util', 'glifo', { s: '<path d="M16.4 7.4l-7.2 7.2a1.8 1.8 0 0 0 2.6 2.6l7.4-7.4a3.7 3.7 0 0 0-5.2-5.2L6.6 12a5.6 5.6 0 0 0 7.9 7.9l5.3-5.3"/>' }),
  microfone: s('util', 'glifo', { fs: '<rect x="9" y="2.8" width="6" height="11.4" rx="3"/>', s: '<path d="M5.6 11.4a6.4 6.4 0 0 0 12.8 0M12 17.8v3.4"/>' }),
  cadeado: s('util', 'glifo', { fs: '<rect x="5.2" y="10.6" width="13.6" height="10" rx="1.6"/>', s: '<path d="M8.4 10.6V7.8a3.6 3.6 0 0 1 7.2 0v2.8"/>', si: '<path d="M12 14.4v2.4"/>' }),
  folha: s('util', 'glifo', { s: '<path d="M6 3.4h8l4.4 4.4v12.8H6zM14 3.4v4.4h4.4"/>', si: '<path d="M9 12.4h6M9 16h6"/>' }),
  data: s('util', 'glifo', { s: '<rect x="3.6" y="5" width="16.8" height="15.6" rx="2"/><path d="M8 2.8v4M16 2.8v4M3.6 10h16.8"/>', k: '<rect x="7.2" y="13.2" width="3.2" height="3.2" rx=".6"/>' }),
  moeda: s('util', 'glifo', { s: '<ellipse cx="12" cy="7" rx="7" ry="3"/><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>' }),
  lista: s('util', 'glifo', { s: '<path d="M9 6h11M9 12h11M9 18h11"/>', k: '<circle cx="4.6" cy="6" r="1.3"/><circle cx="4.6" cy="12" r="1.3"/><circle cx="4.6" cy="18" r="1.3"/>' }),
  grafico: s('util', 'glifo', { s: '<path d="M4 3.6v16.8h16.4M8.6 16.4v-4M13 16.4V8.4M17.4 16.4v-6"/>' }),
  celular: s('util', 'glifo', { s: '<rect x="6.4" y="2.6" width="11.2" height="18.8" rx="2.2"/>', si: '<path d="M10.6 18.2h2.8"/>' }),

  // Os do espaço da Comunidade (família 'comunidade'; nenhum repete um desenho daqui:
  // testes/unidade/comunidade-icones.test.js).
  ...DESENHOS_DA_COMUNIDADE,
});

// Nomes de antes (os 39 de hoje e os provisórios das telas de grupo) continuam valendo: cada um abre o desenho novo
// que tomou o lugar dele (seção 7.6 da especificação). Assim nenhuma tela fica com ícone quebrado.
const APELIDOS = Object.freeze({
  casa: 'inicio', carrinho: 'sacoDeCimento', equipe: 'turma', grade: 'pontos', tijolo: 'tijolos', ajustes: 'chaveDeBoca',
  documento: 'folha', calendario: 'data', loja: 'deposito', mensagem: 'balao', obra: 'placaDeObra',
  pontosDaObra: 'balde', fotos: 'fotoRevelada', planta: 'plantaEnrolada', listaDeObras: 'predios', maleta: 'martelo',
  recibo: 'notaFiscal', cedula: 'envelope', agenda: 'despertador', planilha: 'tabela', imagem: 'filme',
  galeria: 'pilhaDeFotos', cano: 'tomada', livro: 'colher', caixaArquivo: 'gaveteiro', obras: 'guindaste',
});

const CAMADAS = ['b', 'f', 'd', 'x', 's', 'si', 'sl', 'k'];
const corpos = new Map();

function corpoDoDesenho(nome) {
  let corpo = corpos.get(nome);
  if (corpo !== undefined) return corpo;
  const i = DESENHOS[nome];
  const dentro = {
    b: i.b || '',
    f: (i.fs || '') + (i.f || ''),
    d: (i.d || '') + (i.ds || ''),
    x: (i.x || '') + (i.xs || ''),
    s: (i.fs || '') + (i.s || '') + (i.xs || '') + (i.ds || ''),
    si: i.si || '',
    sl: i.sl || '',
    k: i.k || '',
  };
  corpo = CAMADAS.map((c) => (dentro[c] ? `<g class="ic-${c}">${dentro[c]}</g>` : '')).join('');
  if (i.rot) corpo = `<g transform="rotate(${i.rot} 12 12)">${corpo}</g>`;
  corpos.set(nome, corpo);
  return corpo;
}

/** O nome do desenho que o ícone usa: o próprio, o novo de um nome de antes, ou null quando não existe. */
export function nomeDoIcone(nome) {
  if (typeof nome !== 'string') return null;
  if (Object.hasOwn(DESENHOS, nome)) return nome;
  if (Object.hasOwn(APELIDOS, nome)) return APELIDOS[nome];
  return null;
}

/** A família de cor do ícone (o grupo da primeira tela, 'tijolo', 'tipo', 'util' ou 'comunidade'). */
export function familiaDoIcone(nome) {
  const chave = nomeDoIcone(nome);
  return chave ? DESENHOS[chave].fam : 'util';
}

/** O papel do desenho: 'grupo', 'funcao', 'tipo' ou 'glifo' (null quando o nome não existe). */
export function papelDoIcone(nome) {
  const chave = nomeDoIcone(nome);
  return chave ? DESENHOS[chave].papel : null;
}

/**
 * Ícone em SVG, em camadas (decorativo: aria-hidden). nomes: ver DESENHOS e APELIDOS neste arquivo.
 * Nome que não existe cai no glifo "info", sem aviso; o atributo data-ic-falta marca o nome pedido (os testes olham).
 */
export function icone(nome, classe = '') {
  const chave = nomeDoIcone(nome);
  const usado = chave || 'info';
  const falta = chave ? '' : ` data-ic-falta="${esc(nome)}"`;
  return cru(`<svg class="icone ic fam-${DESENHOS[usado].fam}${classe ? ` ${esc(classe)}` : ''}" data-ic="${usado}"${falta} viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">${corpoDoDesenho(usado)}</svg>`);
}

/** Os desenhos que existem (um símbolo por nome; o mostruário #kit mostra todos). */
export const DESENHOS_DE_ICONES = Object.freeze(Object.keys(DESENHOS));

/** Os nomes de antes que continuam valendo, com o desenho novo de cada um. */
export const APELIDOS_DE_ICONES = APELIDOS;

/** Todos os nomes que icone() entende: os desenhos e os nomes de antes (nenhum nome sumiu). */
export const ICONES = Object.freeze([...DESENHOS_DE_ICONES, ...Object.keys(APELIDOS)]);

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
 *   dados?: object, largo?: boolean, desligado?: boolean, envia?: boolean, href?: string, nome?: string,
 *   nomeAcessivel?: string}} o
 *   acao: nome tratado por ligar(); dados: vira data-…; envia: botão de enviar formulário; href: vira link.
 */
export function botao(o) {
  const tipo = ['primario', 'secundario', 'texto', 'perigo'].includes(o.tipo) ? o.tipo : 'primario';
  const classes = `botao botao-${tipo}${o.largo ? ' botao-largo' : ''}`;
  // A seta de "seguir" ('avancar') vem depois do texto ("Próximo ›"), como se lê; os outros ícones, antes.
  const depois = o.icone === 'avancar';
  const dentro = depois
    ? html`<span>${o.rotulo}</span>${icone(o.icone, 'botao-seta-depois')}`
    : html`${o.icone ? icone(o.icone) : ''}<span>${o.rotulo}</span>`;
  // nomeAcessivel: o nome lido pelo leitor de tela quando o rótulo curto (1 ou 2 palavras) não basta sozinho, por
  // exemplo "Anexar" num cartão de passo ("Anexar o documento: Alvará"). Começa pelo rótulo que aparece.
  const nome = o.nomeAcessivel ? cru(` aria-label="${esc(o.nomeAcessivel)}"`) : '';
  if (o.href) {
    return html`<a class="${classes}" href="${o.href}"${o.acao ? cru(` data-acao="${esc(o.acao)}"`) : ''}${nome}${atributosDeDados(o.dados)}>${dentro}</a>`;
  }
  return html`<button class="${classes}" type="${o.envia ? 'submit' : 'button'}"${o.acao ? cru(` data-acao="${esc(o.acao)}"`) : ''}${o.nome ? cru(` name="${esc(o.nome)}"`) : ''}${nome}${atributosDeDados(o.dados)}${o.desligado ? cru(' disabled') : ''}>${dentro}</button>`;
}

/** Botão redondo só com ícone. rotulo é lido por leitor de tela. */
export function botaoIcone(o) {
  return html`<button class="botao-icone" type="button" aria-label="${o.rotulo}" title="${o.rotulo}"${o.acao ? cru(` data-acao="${esc(o.acao)}"`) : ''}${atributosDeDados(o.dados)}${o.desligado ? cru(' disabled') : ''}>${icone(o.icone)}</button>`;
}

/**
 * Cartão.
 * icone: o símbolo da função do cartão, num azulejo de 38 px na cor do grupo, à esquerda do título (cara nova).
 * imagem: uma imagem (a logo de uma loja, por exemplo) no lugar do azulejo, do mesmo tamanho; o ícone fica de reserva.
 * @param {{titulo?: string, sub?: string, selos?: Trecho|Trecho[], conteudo?: Trecho|string, rodape?: Trecho, destaque?: boolean, icone?: string, imagem?: string}} o
 */
export function cartao(o) {
  let azulejo = '';
  if (o.imagem) azulejo = html`<img class="cartao-icone cartao-imagem" src="${o.imagem}" alt="" width="38" height="38">`;
  else if (o.icone) azulejo = html`<span class="cartao-icone azulejo g-${familiaDoIcone(o.icone)}">${icone(o.icone)}</span>`;
  return html`<section class="cartao${o.destaque ? ' cartao-destaque' : ''}">
    ${o.titulo || o.selos ? html`<header class="cartao-topo${azulejo ? ' cartao-topo-icone' : ''}">${azulejo}<div class="cartao-titulos">${o.titulo ? html`<h3>${o.titulo}</h3>` : ''}${o.sub ? html`<p class="mudo">${o.sub}</p>` : ''}</div>${o.selos ? html`<div class="selos">${o.selos}</div>` : ''}</header>` : ''}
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
 * Pessoa: `avatar` (o nome) troca o ícone pelas iniciais num círculo da cor do grupo (`avatarGrupo`, padrão 'equipe'):
 * um toque de gente nas listas de pessoas, sem repetir o mesmo desenho em cada linha.
 * @param {{titulo: string, sub?: string, lado?: string|Trecho, selos?: Trecho|Trecho[], icone?: string,
 *   avatar?: string, avatarGrupo?: string, acao?: string, dados?: object, href?: string, semSeta?: boolean}[]} itens
 *   semSeta: a linha que toca mas não segue direto (pede outra coisa antes): sem a seta da direita.
 */
export function lista(itens) {
  const linhas = (itens || []).map((i) => {
    const comLado = i.lado !== undefined && i.lado !== null && i.lado !== '';
    const comSelo = temSelo(i.selos);
    const fim = comLado || comSelo
      ? html`<span class="lista-fim">${comSelo ? html`<span class="selos">${i.selos}</span>` : ''}${comLado ? html`<span class="lista-lado">${i.lado}</span>` : ''}</span>`
      : '';
    let comeco = '';
    if (typeof i.avatar === 'string') comeco = avatar(i.avatar, i.avatarGrupo);
    else if (i.imagem) comeco = html`<img class="lista-icone lista-imagem" src="${i.imagem}" alt="" width="44" height="44">`;
    else if (i.icone) comeco = html`<span class="lista-icone azulejo g-${familiaDoIcone(i.icone)}">${icone(i.icone)}</span>`;
    else if (i.figura) comeco = i.figura; // figura do material (js/figura-do-material.js)
    const dentro = html`${comeco}
      <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${i.titulo}</span>${i.sub ? html`<span class="lista-sub">${i.sub}</span>` : ''}</span>
      ${fim}</span>
      ${(i.acao || i.href) && !i.semSeta ? html`<span class="lista-seta">${icone('avancar')}</span>` : ''}`;
    if (i.href) return html`<li><a class="lista-item lista-toque" href="${i.href}"${atributosDeDados(i.dados)}>${dentro}</a></li>`;
    if (i.acao) return html`<li><button class="lista-item lista-toque" type="button" data-acao="${i.acao}"${atributosDeDados(i.dados)}>${dentro}</button></li>`;
    return html`<li><div class="lista-item"${atributosDeDados(i.dados)}>${dentro}</div></li>`;
  });
  return html`<ul class="lista">${linhas}</ul>`;
}

const GRUPOS_DE_COR = new Set(['obras', 'material', 'equipe', 'dinheiro', 'fotos', 'projetos', 'papeis', 'mais', 'comunidade']);

/** As iniciais de um nome ("Ana Exemplo" → "AE"; "Ana" → "A"; sem nome → "?"). */
export function iniciais(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter((p) => /[\p{L}\p{N}]/u.test(p));
  if (!partes.length) return '?';
  const letra = (p) => [...p.replace(/^[^\p{L}\p{N}]+/u, '')][0] || '';
  const ini = partes.length > 1 ? letra(partes[0]) + letra(partes[partes.length - 1]) : letra(partes[0]);
  return ini.toLocaleUpperCase('pt-BR') || '?';
}

/**
 * Círculo com as iniciais da pessoa, na cor do grupo (decorativo: o nome está ao lado, em texto).
 * @param {string} nome
 * @param {string} [grupo] grupo da cor (padrão 'equipe')
 */
export function avatar(nome, grupo = 'equipe') {
  const g = GRUPOS_DE_COR.has(grupo) ? grupo : 'equipe';
  return html`<span class="lista-icone avatar g-${g}" aria-hidden="true">${iniciais(nome)}</span>`;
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
    // o.min e o.max: os limites do campo de data ou de número (o navegador já não oferece o que está fora).
    entrada = html`<input class="entrada" type="${tipo}" value="${valor}"${comuns}${o.min ? cru(` min="${esc(o.min)}"`) : ''}${o.max ? cru(` max="${esc(o.max)}"`) : ''}${o.modo ? cru(` inputmode="${esc(o.modo)}"`) : ''}${o.maximo ? cru(` maxlength="${Number(o.maximo)}"`) : ''}${o.exemplo ? cru(` placeholder="${esc(o.exemplo)}"`) : ''} autocomplete="${o.completar || 'off'}">`;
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

// ───────────────────────── desenho do estado vazio ─────────────────────────
// Cara nova no app inteiro (decisão do dono, 06/12/2026): o estado vazio ganha uma cena pequena de canteiro, no mesmo
// traço dos ícones: o chão, os tijolos e o cone na frente, o prédio, a grua e o sol ao fundo, e no meio o símbolo da
// função da tela, grande, no círculo da cor do grupo. Uma cena só (menos de 1 KB) e o símbolo de cada função: cada
// tela vazia fica com a cara dela. Decorativo (aria-hidden). As cores vêm do CSS (css/base.css, ".vazio-desenho").
const CENA_DO_VAZIO = '<g class="il-fundo"><path d="M8 66V30h22v36M8 41h22M8 52h22M19 30v36M100 66V18M88 18h30M100 18l-7 7M114 18v9"/></g>'
  + '<circle class="il-sol" cx="22" cy="14" r="7"/><circle class="il-az" cx="64" cy="38" r="27"/>'
  + '<path class="il-chao" d="M4 66h120"/>'
  + '<g class="il-tijolo"><rect x="13" y="58" width="13" height="8" rx="1.5"/><rect x="27" y="58" width="13" height="8" rx="1.5"/><rect x="20" y="50" width="13" height="8" rx="1.5"/></g>'
  + '<path class="il-cone" d="M101 66l5.5-17h3l5.5 17z"/><path class="il-faixa" d="M103.6 58.6h8.8"/>';

/**
 * A cena do estado vazio com o símbolo da função (decorativa, aria-hidden).
 * @param {string} nome símbolo de js/ui.js (o da função da tela)
 */
export function ilustracao(nome) {
  const chave = nomeDoIcone(nome) || 'placaDeObra';
  return cru(`<svg class="vazio-desenho ic fam-${DESENHOS[chave].fam}" data-ic="${chave}" viewBox="0 0 128 80" width="128" height="80" aria-hidden="true" focusable="false">${CENA_DO_VAZIO}<g class="il-simbolo" transform="translate(40 15) scale(2)">${corpoDoDesenho(chave)}</g></svg>`);
}

/**
 * Estado vazio: quando a tela (ou a lista) ainda não tem nada para mostrar. Sempre com um desenho de obra, uma frase de
 * gente e um botão de ação; sem `acoes`, o botão é "Voltar para o início". `semAcao` só para "carregando".
 * `pequeno`: dentro de uma seção da tela (desenho menor, título h3). `dados`: vira data-… no bloco.
 * @param {{icone?: string, titulo: string, texto?: string, acoes?: Trecho|Trecho[], pequeno?: boolean,
 *   semAcao?: boolean, dados?: object}} o
 */
export function vazio(o) {
  const temAcao = Array.isArray(o.acoes) ? o.acoes.some((a) => a && String(a) !== '') : Boolean(o.acoes && String(o.acoes) !== '');
  const acoes = temAcao ? o.acoes : (o.semAcao ? '' : botao({ rotulo: 'Voltar para o início', href: '#inicio', tipo: 'secundario' }));
  const titulo = o.pequeno ? html`<h3>${o.titulo}</h3>` : html`<h2>${o.titulo}</h2>`;
  return html`<div class="vazio${o.pequeno ? ' vazio-pequeno' : ''}${o.semAcao ? ' vazio-carregando' : ''}"${atributosDeDados(o.dados)}>${ilustracao(o.icone || 'placaDeObra')}${titulo}${o.texto ? html`<p class="mudo">${o.texto}</p>` : ''}${acoes ? html`<div class="vazio-acoes">${acoes}</div>` : ''}</div>`;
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

/**
 * Título de seção com conteúdo embaixo. lado: Trecho opcional à direita do título (um botão de texto, por exemplo).
 * icone: o símbolo da função de que a seção fala, pequeno, na cor do grupo, antes do título (cara nova).
 */
export function secao(titulo, conteudo, lado, simbolo) {
  return html`<section class="secao"><header class="secao-topo"><h2${simbolo ? cru(' class="secao-titulo"') : ''}>${simbolo ? icone(simbolo, 'secao-icone') : ''}${titulo}</h2>${lado || ''}</header>${conteudo}</section>`;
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
  return html`<span class="tijolos-com-icone">${icone('tijolos')}<span>${escrito}</span></span>`;
}

export function linhaValor(rotulo, valor, selos) {
  return html`<div class="linha-valor"><span class="mudo">${rotulo}</span><span class="linha-valor-lado">${selos ? html`<span class="selos">${selos}</span>` : ''}<strong>${valor}</strong></span></div>`;
}

/**
 * Números em cartões pequenos (tela mais visual, pedido de quem testou, 12/12/2026): no lugar de uma fila de linhas
 * "rótulo ... valor", uma grade de 2 colunas com o ícone, o número grande e o rótulo curto embaixo. O ícone é
 * decorativo (aria-hidden); o rótulo e o número ficam em texto. `dados` vira data-… no cartão; `selos` vai embaixo.
 * `progresso` (0 a 100): uma barrinha embaixo (decorativa: o rótulo já diz o número, como "3 prontas").
 * @param {{rotulo: string, valor: string|number|Trecho, icone?: string, selos?: Trecho|Trecho[], dados?: object,
 *   progresso?: number}[]} itens
 * @param {{classe?: string}} [o]
 */
export function numeros(itens, o = {}) {
  const barra = (v) => {
    const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    return html`<span class="numero-barra" aria-hidden="true"><span class="progresso-barra" data-valor="${n}"></span></span>`;
  };
  const cartoes = (itens || []).filter(Boolean).map((i) => html`<li class="numero-cartao"${atributosDeDados(i.dados)}>${i.icone ? html`<span class="numero-icone azulejo g-${familiaDoIcone(i.icone)}">${icone(i.icone)}</span>` : ''}<strong class="numero-valor">${i.valor}</strong><span class="numero-rotulo">${i.rotulo}</span>${typeof i.progresso === 'number' ? barra(i.progresso) : ''}${temSelo(i.selos) ? html`<span class="selos">${i.selos}</span>` : ''}</li>`);
  return html`<ul class="numeros${o.classe ? ` ${o.classe}` : ''}">${cartoes}</ul>`;
}

/**
 * "Saiba mais": a explicação longa de um item (um passo, um cartão), fechada por padrão. É o "Como funciona?" do app
 * com outro rótulo, para o texto grande não ocupar a tela.
 * @param {Trecho|string} conteudo
 * @param {string} [titulo]
 */
export function saibaMais(conteudo, titulo = 'Saiba mais') {
  return comoFunciona(conteudo, { titulo });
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
// Quanto falta para a coisa que levou à loja (hoje, a consulta online: "Faltam N: comprar"), para a loja já abrir com
// a compra que cobre. Tem a mesma vida da rota acima: sai junto quando a pessoa sai da loja ou volta para onde estava.
let faltaAntesDaCompra = null;

/** Rota (sem "#") de onde a pessoa saiu pela folha de trava para a loja, ou null. */
export function rotaDaTrava() {
  return rotaAntesDaTrava;
}

/**
 * Guarda a rota para o comprovante da loja oferecer "Voltar para onde eu estava", quando a compra sai de uma folha
 * que não é a de trava (a folha da consulta: "Faltam N: comprar"). A mesma regra: sair da loja para outra tela esquece.
 * Com `falta`, a loja (#tijolos-comprar) abre dizendo "Para esta consulta faltam N Tijolos do app" e com a compra
 * que cobre já escolhida (veja faltaDaCompra).
 * @param {string} rota sem "#"
 * @param {{falta?: number, para?: 'consulta'}} [o] falta: Tijolos do app que faltam (inteiro acima de zero);
 *   para: o que a pessoa vai pagar (muda a frase do alto da loja)
 */
export function voltarDepoisDaCompra(rota, o = {}) {
  rotaAntesDaTrava = typeof rota === 'string' && /^[a-z0-9-]+$/.test(rota) && !rotaDaLoja(rota) ? rota : null;
  const falta = o && Number.isInteger(o.falta) && o.falta > 0 ? o.falta : 0;
  faltaAntesDaCompra = rotaAntesDaTrava && falta ? { falta, para: o.para === 'consulta' ? 'consulta' : null } : null;
}

/**
 * O que falta para a coisa que levou à loja, enquanto a pessoa está na loja e ainda não comprou: { falta, para }, ou
 * null. A loja usa para escolher a compra que cobre (regras.compraQueCobre).
 * @returns {{falta: number, para: 'consulta'|null}|null}
 */
export function faltaDaCompra() {
  return faltaAntesDaCompra ? { ...faltaAntesDaCompra } : null;
}

/** Esquece o que faltava (a compra foi liberada): a rota para voltar continua guardada. */
export function esquecerFaltaDaCompra() {
  faltaAntesDaCompra = null;
}

/** Esquece a rota guardada pela folha de trava (depois de voltar para ela, ou ao sair da loja). */
export function esquecerRotaDaTrava() {
  rotaAntesDaTrava = null;
  faltaAntesDaCompra = null;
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
      <p class="folha-texto tijolos-texto-com-icone">${icone('tijolos')}<span>${trava.texto}</span></p>
      ${trava.aguardando ? html`<p>${etiqueta('aguardando o titular', 'alerta')}</p>` : ''}
      <div class="folha-acoes">
        ${botoes}
        ${botao({ rotulo: botoes.length ? 'Agora não' : 'Entendi', acao: 'fechar-folha', tipo: botoes.length ? 'texto' : 'secundario', largo: true })}
      </div>
    </div>`,
  });
  aberta.caixa.addEventListener('click', (evento) => {
    if (evento.target instanceof Element && evento.target.closest('a[data-trava]')) {
      rotaAntesDaTrava = deOnde;
      faltaAntesDaCompra = null;
    }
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
      <p class="folha-texto tijolos-texto-com-icone">${icone('tijolos')}<span>${o.texto || ''}</span></p>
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

/** Quanto tempo o aviso simples fica na tela (ms). */
export const DURACAO_DO_AVISO = 3000;
/** Aviso de erro ou com botão: um pouco mais, para dar tempo de tocar. */
export const DURACAO_COM_ACAO = 6000;
/** Na troca de tela, ficam só os avisos que nasceram agora (a ação que levou à tela nova). */
const AVISO_DA_TELA_NOVA_MS = 1200;

/**
 * Troca de tela: tira os avisos da tela anterior (o "Foi para o carrinho." não fica por cima do endereço da tela
 * seguinte). O aviso que a própria ação mostrou logo antes de trocar ("Obra criada") continua.
 */
export function limparAvisosDaTelaAnterior(agora = performance.now()) {
  if (!caixaDeAvisos) return;
  for (const el of [...caixaDeAvisos.children]) {
    const nasceu = Number(el.dataset.nasceuEm) || 0;
    if (agora - nasceu > AVISO_DA_TELA_NOVA_MS) el.remove();
  }
}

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
  el.dataset.nasceuEm = String(performance.now());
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
  // Revisão de uso (rodada 2, item 7): o aviso some sozinho em 3 s; com erro ou com botão ("Ver carrinho"), em 6 s.
  const duracao = typeof o.duracao === 'number' ? o.duracao : (tipo === 'erro' || o.acao ? DURACAO_COM_ACAO : DURACAO_DO_AVISO);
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
