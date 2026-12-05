// Partes comuns das telas do pacote de conteúdo: projetos (pranchas), guias, "Consultar a obra",
// quantitativos, cronograma previsto e a tela da casa.
// Todo texto que vem do pacote entra na tela como texto (html`` escapa); todo endereço de imagem passa por
// enderecoDaImagem (js/nucleo/conteudo.js).

import * as dados from '../../dados.js';
import { enderecoDaImagem, urlSegura } from '../../nucleo/conteudo.js';
import { numero, cru, esc } from '../../ui.js';

/** Rota de uma tela da obra: rotaDaObra('ab12', 'projetos') → 'obra-ab12-projetos'. */
export function rotaDaObra(obraId, ...partes) {
  return ['obra', obraId, ...partes.filter((p) => p !== undefined && p !== null && p !== '')].join('-');
}

/** "1 projeto" / "3 projetos". */
export function contagem(n, um, varios) {
  return `${numero(n, 0)} ${n === 1 ? um : varios}`;
}

/** Percentual com até 1 casa, no jeito brasileiro: 22.5 → "22,5%". */
export function pct(valor) {
  return typeof valor === 'number' && Number.isFinite(valor) ? `${numero(valor, 1)}%` : '—';
}

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** Mês curto para o eixo do gráfico: '2030-10' → 'out/30'. */
export function mesCurto(mes) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(mes || ''));
  if (!m || !MESES_CURTOS[Number(m[2]) - 1]) return '';
  return `${MESES_CURTOS[Number(m[2]) - 1]}/${m[1].slice(2)}`;
}

const comparar = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' }).compare;

/** Compara textos no jeito brasileiro, com números em ordem ("EX-2" antes de "EX-10"). */
export function compararTexto(a, b) {
  return comparar(String(a ?? ''), String(b ?? ''));
}

/** Projetos da obra, em ordem de disciplina e de código. */
export async function projetosDaObra(obraId) {
  const lista = await dados.listar('projetos', { obra: obraId });
  return lista.sort((a, b) => compararTexto(a.disciplinaNome || a.disciplina, b.disciplinaNome || b.disciplina) || compararTexto(a.codigo, b.codigo));
}

/** Projetos agrupados por disciplina: [{ nome, projetos }]. Sem nome de disciplina: "Outros projetos". */
export function porDisciplina(projetos) {
  const grupos = new Map();
  for (const p of projetos) {
    const nome = String(p.disciplinaNome || p.disciplina || '').trim() || 'Outros projetos';
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome).push(p);
  }
  return [...grupos.entries()].map(([nome, lista]) => ({ nome, projetos: lista }));
}

/** Páginas do projeto como lista de textos (o que não é texto fica de fora). */
export function paginasDo(projeto) {
  return Array.isArray(projeto && projeto.paginas) ? projeto.paginas.filter((p) => typeof p === 'string' && p) : [];
}

/**
 * Endereço para o `src` de uma página ou miniatura. Do pacote: 'conteudo/p/…' (por enderecoDaImagem).
 * De revisão (arquivo guardado no aparelho): endereço blob: do banco. Endereço que não é aceito: ''.
 * @returns {Promise<string>}
 */
export async function enderecoDaPagina(valor) {
  if (urlSegura(valor)) return enderecoDaImagem(valor);
  if (dados.idValido(valor)) {
    try {
      return (await dados.enderecoDoArquivo(valor)) || '';
    } catch {
      return '';
    }
  }
  return '';
}

/**
 * Códigos de projeto citados num texto livre ("EXB-01 e EXA-01"), na ordem do texto, sem repetir.
 * Só valem os códigos de `projetos`; não liga para maiúscula.
 */
export function codigosCitados(texto, projetos) {
  const escrito = String(texto ?? '').toUpperCase();
  if (!escrito) return [];
  const achados = [];
  for (const p of projetos) {
    const codigo = String(p.codigo || '').toUpperCase();
    if (!codigo) continue;
    let onde = escrito.indexOf(codigo);
    while (onde >= 0) {
      const antes = escrito[onde - 1];
      const depois = escrito[onde + codigo.length];
      if (!/[A-Z0-9]/.test(antes || '') && !/[A-Z0-9]/.test(depois || '')) {
        achados.push({ onde, projeto: p });
        break;
      }
      onde = escrito.indexOf(codigo, onde + 1);
    }
  }
  achados.sort((a, b) => a.onde - b.onde);
  const vistos = new Set();
  return achados.filter((a) => (vistos.has(a.projeto.codigo) ? false : vistos.add(a.projeto.codigo))).map((a) => a.projeto);
}

/** Fatos que valem para a obra (os sem obra valem para todas). */
export function fatosDaObra(fatos, obraId) {
  return fatos.filter((f) => !Array.isArray(f.obras) || f.obras.length === 0 || f.obras.includes(obraId));
}

/** Parágrafos de um texto livre: separa nas linhas em branco; dentro do parágrafo, a quebra de linha fica. */
export function paragrafos(texto) {
  return String(texto ?? '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** Imagens da obra do pacote (resumo em imagens: 3D e fotos) que podem ir para a tela: só endereço aceito. */
export function imagensDaObra(obra) {
  return (obra && Array.isArray(obra.imagens) ? obra.imagens : [])
    .filter((imagem) => imagem && typeof imagem === 'object' && urlSegura(imagem.url))
    .map((imagem) => ({ url: imagem.url, legenda: typeof imagem.legenda === 'string' ? imagem.legenda.trim() : '' }));
}

/** Tópicos do resumo da obra do pacote (só os que são texto). */
export function topicosDaObra(obra) {
  return (obra && Array.isArray(obra.resumo) ? obra.resumo : []).filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim());
}

// ───────── imagem do pacote sem rede ─────────
// Sem rede, a imagem que nunca foi vista não vem e o navegador escreve um erro no console para cada uma. Antes de
// pôr o src, o app pergunta ao service worker (o único que abre os caches, pelo nome) quais já estão guardadas; as
// outras mostram o desenho no lugar, sem fazer o pedido. Sem service worker no comando, nada está guardado.

/** O navegador diz que está sem rede. */
export function semRede() {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** Quais destas imagens (endereços já montados, relativos ao app) estão guardadas neste aparelho. */
export async function guardadasNoAparelho(enderecos) {
  const lista = (Array.isArray(enderecos) ? enderecos : []).filter((e) => typeof e === 'string' && e);
  const guardadas = new Set();
  let ativo = null;
  try {
    ativo = lista.length && 'serviceWorker' in navigator ? navigator.serviceWorker.controller : null;
  } catch {
    ativo = null;
  }
  if (!ativo) return guardadas;
  const absolutos = lista.map((e) => new URL(e, document.baseURI).href);
  const resposta = await new Promise((resolver) => {
    const canal = new MessageChannel();
    const relogio = setTimeout(() => resolver([]), 3000);
    canal.port1.onmessage = (evento) => {
      clearTimeout(relogio);
      resolver(Array.isArray(evento.data) ? evento.data : []);
    };
    try {
      ativo.postMessage({ tipo: 'guardados', enderecos: absolutos }, [canal.port2]);
    } catch {
      clearTimeout(relogio);
      resolver([]);
    }
  });
  lista.forEach((e, i) => { if (resposta[i] === true) guardadas.add(e); });
  return guardadas;
}

/** A imagem (endereço já montado, relativo ao app) está guardada neste aparelho. */
export async function guardadaNoAparelho(endereco) {
  return (await guardadasNoAparelho([endereco])).has(endereco);
}

/** Endereço que pode ir para o src agora: com rede, ele mesmo; sem rede, só o que já está guardado (senão ''). */
export async function enderecoParaMostrar(endereco) {
  if (!endereco) return '';
  if (!semRede()) return endereco;
  return (await guardadaNoAparelho(endereco)) ? endereco : '';
}

/**
 * Atributo da imagem do pacote numa lista: com rede, o src (com loading="lazy" ela só vem quando aparece); sem
 * rede, `data-src-do-pacote`, que `ligarImagensDoPacote` troca pelo src só se a imagem já está guardada.
 */
export function atributoDaImagem(endereco) {
  return semRede() ? cru(` data-src-do-pacote="${esc(endereco)}"`) : cru(` src="${esc(endereco)}"`);
}

/** Depois de desenhar: põe o src das imagens guardadas; as outras ficam sem pedido e `semImagem(img)` cuida do lugar. */
export async function ligarImagensDoPacote(raiz, semImagem) {
  const imagens = [...raiz.querySelectorAll('img[data-src-do-pacote]')];
  if (!imagens.length) return;
  const enderecos = imagens.map((img) => img.dataset.srcDoPacote);
  // Com a rede de volta entre o desenho e a resposta, todas podem ir para o src.
  const guardadas = semRede() ? await guardadasNoAparelho(enderecos) : new Set(enderecos);
  imagens.forEach((img, i) => {
    if (!img.isConnected) return;
    img.removeAttribute('data-src-do-pacote');
    if (enderecos[i] && guardadas.has(enderecos[i])) img.src = enderecos[i];
    else semImagem(img);
  });
}

/** Começo de um texto, para a linha de baixo de uma lista. */
export function comeco(texto, tamanho = 110) {
  const limpo = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (limpo.length <= tamanho) return limpo;
  const corte = limpo.lastIndexOf(' ', tamanho);
  return `${limpo.slice(0, corte > tamanho * 0.6 ? corte : tamanho).trim()}…`;
}
