// Peças comuns da área "fotos e medição": quem vê e quem manda foto, leitura da obra, gravação da foto
// (reduzida para no máximo 1600 px no lado maior) e a miniatura. As regras ficam em js/nucleo/cronograma.js
// e js/nucleo/medicoes.js; aqui é só tela.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import { pode as podeNoPapel } from '../../nucleo/papeis.js';
import { ordenarEtapas, rotuloDaEtapa } from '../../nucleo/cronograma.js';
import { porId, vale, rotulo } from '../../nucleo/modelo.js';
import { html, aviso, vazio, botao, reduzirImagem, dataHora, percentual } from '../../ui.js';

/** Lado maior da foto guardada, em pixels (seção 6.1). */
export const LADO_MAXIMO = 1600;

/** Qualidade do JPEG guardado (boa para ler a obra, leve para o aparelho). */
export const QUALIDADE = 0.85;

/** Nome de tela das instalações embutidas fotografadas antes de reboco, contrapiso e forro. */
export const INSTALACOES = Object.freeze({ eletrica: 'elétrica', hidraulica: 'hidráulica' });

const ID_DE_ROTA = /^[a-z0-9]+$/;

/** Endereço (sem "#") de uma tela da obra: rota('ab12', 'galeria') → 'obra-ab12-galeria'. */
export function rota(obraId, sufixo = '') {
  return sufixo ? `obra-${obraId}-${sufixo}` : `obra-${obraId}`;
}

/** Endereço da foto aberta, ou null quando o id não cabe num endereço (registro vindo de fora). */
export function rotaDaFoto(obraId, fotoId) {
  return ID_DE_ROTA.test(String(fotoId || '')) ? rota(obraId, `foto-${fotoId}`) : null;
}

/**
 * Quem vê as fotos da obra: quem manda foto ou confirma medição pelo papel (o contador não vê).
 * Não depende da obra estar aberta: a obra fechada continua mostrando as fotos, só para leitura.
 */
export function veFotos(ctx) {
  const a = ctx && ctx.atuante;
  if (!a) return false;
  return podeNoPapel(a.papel, a.permissoes, 'mandarFoto') || podeNoPapel(a.papel, a.permissoes, 'confirmarMedicao');
}

/** Tela de quem não vê as fotos desta obra. */
export function semAcesso(obraId) {
  return vazio({
    icone: 'cadeado',
    titulo: 'Fotos só para quem acompanha a obra',
    texto: 'Seu papel nesta obra não inclui as fotos.',
    acoes: botao({ rotulo: 'Voltar para a obra', href: `#${rota(obraId)}`, tipo: 'secundario' }),
  });
}

/**
 * A porta antes de gravar: confere de novo, na hora do toque, se a pessoa pode (papel, permissões, obra fechada).
 * Mostra o motivo quando não pode.
 */
export async function exigir(ctx, acao) {
  const d = await permissoes.podeFazer(acao, { obra: ctx.obraId });
  if (!d.ok) aviso(d.texto || 'Você não pode fazer isso nesta obra.', { tipo: 'erro' });
  return d.ok;
}

/** Quem está agindo: id do membro (ou da conta, para o titular sem cadastro em membros) e nome. */
export function quemAge(ctx) {
  const a = ctx.atuante || {};
  return {
    id: (a.membro && a.membro.id) || (ctx.conta && ctx.conta.id) || null,
    nome: a.nome || (ctx.conta && ctx.conta.nome) || '',
  };
}

/** Registro do histórico ("quem fez o quê e quando"), para gravar na mesma transação. */
export function registroDoHistorico(ctx, acao, alvo = '') {
  const quem = quemAge(ctx);
  return {
    colecao: 'historico',
    doc: {
      obra: ctx.obraId,
      quem: quem.id,
      quemNome: quem.nome,
      papel: ctx.papel || null,
      acao: String(acao),
      alvo: String(alvo || ''),
      quando: tempo.agora(),
    },
  };
}

/**
 * Lê o que as telas de fotos usam, de uma vez.
 * Etapas e locais removidos também vêm no mapa (a foto antiga continua com nome); a lista `etapas` só traz as que valem.
 * @param {string} obraId
 */
export async function lerBase(obraId) {
  const [locais, etapas, fotos, medicoes] = await Promise.all([
    dados.listar('locais', { obra: obraId, ordem: 'ordem', removidos: true }),
    dados.listar('etapas', { obra: obraId, ordem: 'ordem', removidos: true }),
    dados.listar('fotos', { obra: obraId }),
    dados.listar('medicoes', { obra: obraId }),
  ]);
  const locaisQueValem = locais.filter(vale);
  const etapasQueValem = ordenarEtapas(etapas.filter(vale), locaisQueValem);
  return {
    locais: locaisQueValem,
    etapas: etapasQueValem,
    fotos: fotos.filter((f) => f && typeof f.arquivo === 'string'),
    medicoes,
    mapaDeLocais: porId(locais),
    mapaDeEtapas: porId(etapas),
  };
}

/**
 * Etapas em que a pessoa pode mandar foto. O executor com combinado por etapa (empreitada, por m²) fotografa só as
 * etapas do combinado dele; sem combinado por etapa (diária, por exemplo), fotografa todas.
 * @returns {Promise<Set<string>|null>} null quando vale qualquer etapa
 */
export async function etapasPermitidas(ctx) {
  const a = ctx.atuante;
  if (!a || a.papel !== 'executor' || !a.membro || !a.membro.equipe) return null;
  const combinados = await dados.listar('combinados', {
    obra: ctx.obraId,
    onde: (c) => c.pessoa === a.membro.equipe && c.ativo !== false,
  });
  const ids = new Set(combinados.flatMap((c) => (Array.isArray(c.etapas) ? c.etapas : [])).filter((id) => typeof id === 'string'));
  return ids.size ? ids : null;
}

/** "Quarto 1 · Chapisco e reboco" (ou "Etapa removida"). */
export function nomeDaEtapa(etapaId, base) {
  const etapa = base.mapaDeEtapas.get(etapaId);
  return etapa ? rotuloDaEtapa(etapa, base.mapaDeLocais) : 'Etapa removida';
}

/** Nome do local da foto (pelo local gravado na foto ou pelo da etapa). */
export function nomeDoLocal(foto, base) {
  const etapa = base.mapaDeEtapas.get(foto.etapa);
  const local = base.mapaDeLocais.get(foto.local) || (etapa ? base.mapaDeLocais.get(etapa.local) : null);
  return local && local.nome ? local.nome : 'Sem local';
}

/** Texto curto do tipo da foto: "andamento · 60%", "conclusão · 100%", "início", "embutidos · elétrica". */
export function textoDoTipo(foto) {
  const tipo = rotulo('tipoDeFoto', foto.tipo);
  if (foto.tipo === 'embutidos') return foto.instalacao && Object.hasOwn(INSTALACOES, foto.instalacao) ? `${tipo} · ${INSTALACOES[foto.instalacao]}` : tipo;
  if (foto.tipo === 'conclusao') return `${tipo} · 100%`;
  if (foto.tipo === 'andamento' && typeof foto.percentualInformado === 'number') return `${tipo} · ${percentual(foto.percentualInformado)}`;
  return tipo;
}

/** "Ana · 05/12/2026 14:30" */
export function quemEQuando(foto) {
  return [foto.quemNome || 'Sem nome', foto.quando ? dataHora(foto.quando) : ''].filter(Boolean).join(' · ');
}

/** Fotos da mais nova para a mais antiga. */
export function maisNovasPrimeiro(fotos) {
  return [...(fotos || [])].sort((a, b) => String(b.quando || b.criadoEm || '').localeCompare(String(a.quando || a.criadoEm || '')));
}

/**
 * Endereços (blob:) das fotos, para pôr no <img>. O app solta os endereços sozinho ao trocar de tela.
 * Só entra endereço criado pelo próprio app (começa com "blob:").
 * @param {object[]} fotos
 * @returns {Promise<Map<string, string>>} id do arquivo → endereço
 */
export async function enderecosDasFotos(fotos) {
  const ids = [...new Set((fotos || []).map((f) => f.arquivo).filter((id) => dados.idValido(id)))];
  const enderecos = await Promise.all(ids.map((id) => dados.enderecoDoArquivo(id).catch(() => null)));
  const mapa = new Map();
  ids.forEach((id, i) => {
    const e = enderecos[i];
    if (typeof e === 'string' && e.startsWith('blob:')) mapa.set(id, e);
  });
  return mapa;
}

/**
 * Miniatura que abre a foto. Sem o arquivo neste aparelho, mostra um quadro com o aviso.
 * @param {object} foto
 * @param {Map<string, string>} enderecos
 * @param {{obraId: string, legenda?: string, sub?: string}} o
 */
export function miniatura(foto, enderecos, o) {
  const endereco = enderecos.get(foto.arquivo);
  const destino = rotaDaFoto(o.obraId, foto.id);
  const imagem = endereco
    ? html`<img class="fotos-mini-img" src="${endereco}" alt="${o.legenda || 'Foto da obra'}" width="160" height="120" loading="lazy" decoding="async">`
    : html`<span class="fotos-mini-falta">Foto não está neste aparelho</span>`;
  const dentro = html`<span class="fotos-mini-quadro">${imagem}</span>
    <span class="fotos-mini-texto">${o.legenda ? html`<span class="fotos-mini-legenda">${o.legenda}</span>` : ''}${o.sub ? html`<span class="fotos-mini-sub">${o.sub}</span>` : ''}</span>`;
  return destino
    ? html`<li><a class="fotos-mini" href="#${destino}" data-foto="${foto.id}">${dentro}</a></li>`
    : html`<li><div class="fotos-mini" data-foto="${foto.id}">${dentro}</div></li>`;
}

/** Grade de miniaturas. */
export function grade(fotos, enderecos, o) {
  return html`<ul class="fotos-grade">${fotos.map((f) => miniatura(f, enderecos, { obraId: o.obraId, legenda: o.legenda(f), sub: o.sub ? o.sub(f) : '' }))}</ul>`;
}

/**
 * Guarda a foto tirada no aparelho: reduz para no máximo 1600 px no lado maior (JPEG) e grava o arquivo.
 * @param {File|Blob} arquivo
 * @returns {Promise<string|null>} id do arquivo guardado, ou null se não for foto (ou se o aparelho não abrir)
 */
export async function guardarFoto(arquivo) {
  if (!(arquivo instanceof Blob) || !/^image\//.test(arquivo.type || '')) return null;
  const pronta = await reduzirImagem(arquivo, { maximo: LADO_MAXIMO, qualidade: QUALIDADE });
  // A redução devolve o próprio arquivo quando não consegue abrir a imagem: aí confere se ela abre. Arquivo que o
  // aparelho não abre (foto corrompida, ou que não é foto) não é guardado.
  if (pronta === arquivo && !(await abreComoImagem(arquivo))) return null;
  return dados.gravarArquivo(pronta, { nome: 'foto da obra.jpg' });
}

/** O aparelho consegue abrir este arquivo como imagem? */
async function abreComoImagem(arquivo) {
  if (typeof createImageBitmap !== 'function') return true;
  try {
    const imagem = await createImageBitmap(arquivo);
    if (imagem && typeof imagem.close === 'function') imagem.close();
    return true;
  } catch {
    return false;
  }
}

/** Recado de quando a foto escolhida não pode ser guardada. */
export const FOTO_QUE_NAO_ABRE = 'Não deu para abrir esta foto. Tire de novo.';

/**
 * Nomes das pessoas da obra (membros, mesmo os removidos, e a conta do titular), para "confirmado por Ana".
 * @returns {Promise<Map<string, string>>} id → nome
 */
export async function nomesDasPessoas(ctx) {
  const membros = await dados.listar('membros', { obra: ctx.obraId, removidos: true });
  const mapa = new Map();
  for (const m of membros) if (m && m.id) mapa.set(m.id, m.nome || 'Sem nome');
  if (ctx.conta && ctx.conta.id && !mapa.has(ctx.conta.id)) mapa.set(ctx.conta.id, ctx.conta.nome || 'Titular');
  return mapa;
}

/** Lê um documento da obra; null se não existe ou é de outra obra. */
export async function lerDaObra(colecao, id, obraId) {
  if (!dados.idValido(id)) return null;
  const doc = await dados.ler(colecao, id);
  return doc && doc.obra === obraId ? doc : null;
}
