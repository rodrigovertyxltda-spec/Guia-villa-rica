// O lado do profissional: o que as telas da área usam juntas (bases, cadastro da conta, porta local, rascunho, estilo).
// Os dados desta área ficam no aparelho e no backup (coleções em regras.js, COLECOES). A sincronização ainda não os
// exclui sozinha: está pedido à integração (dados.js, COLECOES_DE_PESSOAS).

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as rede from '../../servicos/rede.js';
import { tabelaDeTijolos } from '../../permissoes.js';
import { agoraDe } from '../../nucleo/consultas.js';
import { html, selo, nota, botao } from '../../ui.js';
import { COLECOES, TEXTOS } from './regras.js';

const ESTILO = new URL('../../../css/profissional.css', import.meta.url).href;

/**
 * Garante o css/profissional.css na página (uma vez). Enquanto o index.html não tiver o link (pedido à integração),
 * esta função põe.
 */
export function garantirEstilo() {
  if (typeof document === 'undefined' || !document.head) return;
  const ja = [...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === ESTILO);
  if (ja) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = ESTILO;
  link.setAttribute('data-profissional-estilo', '');
  document.head.append(link);
}

/**
 * O que as telas precisam ler uma vez: a configuração da rede, a lista de profissões e o valor do Tijolo do app.
 * @returns {Promise<{rede: object, profissoes: object, lista: object[], valorDoTijolo: number}>}
 */
export async function bases() {
  const [configuracao, profissoes, tabela] = await Promise.all([rede.configuracao(), rede.listaDeProfissoes(), tabelaDeTijolos()]);
  return { rede: configuracao, profissoes, lista: profissoes.profissoes || [], valorDoTijolo: tabela.valorDoTijolo };
}

/** O momento de agora pelo relógio do app ('AAAA-MM-DDTHH:MM'). */
export function agoraMomento() {
  return agoraDe(tempo);
}

/**
 * O cadastro de profissional da conta (um por conta), ou null.
 * @param {string|null} contaId
 */
export async function cadastroDaConta(contaId) {
  if (!contaId) return null;
  const lista = await dados.listar(COLECOES.cadastro, { onde: { conta: contaId } });
  return lista[0] || null;
}

/**
 * A porta desta área: só quem entrou com a conta mexe no próprio cadastro, nas consultas, nos recebimentos e nos
 * trabalhos. O "ver como" (de uma obra) não vale aqui. A porta do app (permissoes.podeFazer) ainda não tem estas
 * ações fora da obra: está pedido à integração.
 * @param {object} ctx
 * @returns {{ok: boolean, texto: string}}
 */
export function podeMexer(ctx) {
  if (!ctx || !ctx.conta || !ctx.conta.id) return { ok: false, texto: 'Entre no app para usar esta parte.' };
  if (ctx.verComo) return { ok: false, texto: 'No "ver como" não dá para mexer no cadastro de profissional.' };
  return { ok: true, texto: '' };
}

// ───────────────────────── rascunho do cadastro ─────────────────────────

function chaveDoRascunho(contaId) {
  return `profissional-rascunho-${String(contaId || '').replace(/[^a-z0-9]/g, '')}`;
}

/** O rascunho do cadastro desta conta neste aparelho ({ cadastro, passo }), ou null. */
export function lerRascunho(contaId) {
  const r = dados.local.ler(chaveDoRascunho(contaId));
  return r && typeof r === 'object' && r.cadastro && typeof r.cadastro === 'object' ? r : null;
}

/** Guarda o rascunho (a cada "Continuar" e "Voltar"). */
export function gravarRascunho(contaId, rascunho) {
  dados.local.gravar(chaveDoRascunho(contaId), rascunho);
}

/** Esquece o rascunho (depois de gravar o cadastro). */
export function apagarRascunho(contaId) {
  dados.local.gravar(chaveDoRascunho(contaId), null);
}

// ───────────────────────── peças ─────────────────────────

/** O selo de simulação com o texto da área ("simulação: … chega com o servidor"). */
export function seloSimulacao(texto) {
  // O texto é longo para um selo: o invólucro deixa quebrar a linha em 360 px (o .selo do base.css não quebra).
  return html`<span class="prof-selo-longo">${selo('simulacao', texto)}</span>`;
}

/** A linha única sobre como declarar o que recebe. */
export function linhaDoContador() {
  return html`<p class="mudo pequeno prof-contador" data-contador>${TEXTOS.contador}</p>`;
}

/** O que a tela mostra quando a pessoa ainda não tem cadastro. */
export function semCadastro() {
  return html`<div class="pilha" data-sem-cadastro>
    ${nota({ tipo: 'info', texto: 'Esta parte é para quem já tem o cadastro de profissional.' })}
    ${botao({ rotulo: 'Fazer meu cadastro', href: '#profissional-cadastro' })}
  </div>`;
}

/** O que a tela mostra quando a porta local recusa. */
export function recusado(texto) {
  return html`<div data-recusado>${nota({ tipo: 'alerta', texto })}</div>`;
}

/** Hoje, pelo relógio do app. */
export function hoje() {
  return tempo.diaLocal();
}

/** Primeiro erro de um campo (ou ''). */
export function erroDe(erros, campo) {
  const e = (erros || []).find((x) => x.campo === campo || x.campo.startsWith(`${campo}.`));
  return e ? e.texto : '';
}
