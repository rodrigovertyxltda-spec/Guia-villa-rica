// Lembretes curtos da tela inicial (pesquisa com usuários, rodada 2). Cada um é uma linha ou um cartão pequeno, com
// dados que o app já tem, e some quando não vale mais:
// - a cópia da obra: mais de 14 dias sem backup neste aparelho (e sem a conta da nuvem) — "perder o trabalho feito";
// - o pedido da Loja do app que mudou de situação desde a última vez que a pessoa o abriu — "cancelado sem aviso";
// - os Tijolos do app do mês que acabam em até 3 dias — "crédito que vence sem avisar";
// - "Pronto para usar sem internet", uma vez, quando a cópia do app ficou guardada no aparelho.
// Nada aqui grava sozinho, só quando a pessoa toca ("Agora não", "Entendi") ou abre o pedido.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as auth from '../../servicos/auth.js';
import { diasEntre, ehDia, formatarDiaCurto } from '../../nucleo/datas.js';
import { html, botao, nota, icone } from '../../ui.js';

/** Dias sem cópia que fazem o cartão aparecer. */
export const DIAS_SEM_COPIA = 14;
/** Depois de "Agora não", o cartão volta em tantos dias. */
const DIAS_DE_FOLGA_DA_COPIA = 7;
/** Os Tijolos do mês que acabam em até tantos dias ganham a linha. */
export const DIAS_PARA_VENCER = 3;

const CHAVE_DA_COPIA = 'lembrete-copia';
const CHAVE_DOS_PEDIDOS = 'loja-situacoes-vistas';
const CHAVE_SEM_INTERNET = 'sem-internet-avisado';

const diaDe = (instante) => {
  if (typeof instante !== 'string' || !instante) return null;
  if (ehDia(instante)) return instante;
  try {
    return tempo.diaLocal(instante);
  } catch {
    return null;
  }
};

/**
 * Quantos dias faz sem uma cópia da obra, ou null quando o cartão não vale: sem obra própria de verdade (a de exemplo
 * não conta), com a conta da nuvem guardando as obras, ou com o "Agora não" ainda valendo.
 * @param {{minhas: object[]}} c contexto dos grupos (js/telas/grupo.js)
 * @param {string|null} ultimoBackup instante do último backup entregue neste aparelho
 * @param {string} hoje dia local de hoje
 */
export function diasSemCopia(c, ultimoBackup, hoje) {
  const proprias = (c && Array.isArray(c.minhas) ? c.minhas : []).filter((o) => o && !o.exemplo && !o.pacote);
  if (!proprias.length) return null;
  if (auth.modoServidor() && auth.sessaoDoServidor()) return null;
  const desde = diaDe(ultimoBackup) || proprias.map((o) => diaDe(o.criadoEm)).filter(Boolean).sort()[0];
  if (!desde) return null;
  const dias = diasEntre(desde, hoje);
  if (!(dias >= DIAS_SEM_COPIA)) return null;
  const folga = dados.local.ler(CHAVE_DA_COPIA);
  if (ehDia(folga) && diasEntre(folga, hoje) < DIAS_DE_FOLGA_DA_COPIA) return null;
  return dias;
}

/** O cartão "Faz N dias sem uma cópia da sua obra." (vazio quando não vale). */
export function cartaoDaCopia(dias) {
  if (dias === null) return '';
  return html`<section class="cartao pilha-p inicio-lembrete" data-lembrete-copia="${dias}">
    <p class="inicio-lembrete-titulo">${icone('baixar')}<strong>Faz ${dias} dias sem uma cópia da sua obra.</strong></p>
    <p class="mudo">Se o celular quebrar ou o navegador limpar, a cópia traz tudo de volta. Leva um minuto.</p>
    <div class="acoes">
      ${botao({ rotulo: 'Guardar uma cópia', acao: 'lembrete-copia-guardar', tipo: 'secundario', icone: 'baixar' })}
      ${botao({ rotulo: 'Agora não', acao: 'lembrete-copia-depois', tipo: 'texto' })}
    </div>
  </section>`;
}

/** "Agora não": o cartão some por uns dias. */
export function adiarCopia() {
  dados.local.gravar(CHAVE_DA_COPIA, tempo.diaLocal());
}

// ───────────────────────── pedidos da Loja do app ─────────────────────────

function situacoesVistas() {
  const v = dados.local.ler(CHAVE_DOS_PEDIDOS);
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

/** A pessoa abriu o pedido: a situação de agora fica vista (a linha da tela inicial some até mudar de novo). */
export function marcarPedidoVisto(pedido) {
  if (!pedido || !pedido.id) return;
  const vistas = situacoesVistas();
  if (vistas[pedido.id] === pedido.situacao) return;
  dados.local.gravar(CHAVE_DOS_PEDIDOS, { ...vistas, [pedido.id]: pedido.situacao });
}

/**
 * Os pedidos que mudaram desde a última vez que a pessoa abriu (o pedido nasce visto como "Esperando a loja"). O
 * "Recebido" é dela mesma: não entra.
 * @param {object[]} pedidos da conta (servicos/loja.js, pedidosDoCliente)
 */
export function pedidosQueMudaram(pedidos) {
  const vistas = situacoesVistas();
  return (Array.isArray(pedidos) ? pedidos : [])
    .filter((p) => p && p.id && p.situacao !== 'recebido' && (vistas[p.id] || 'novo') !== p.situacao)
    .slice(0, 3);
}

/** As linhas "Pedido na loja X: Saiu para entrega" (vazio sem mudança). */
export function linhasDosPedidos(mudaram, nomes) {
  if (!mudaram.length) return '';
  return html`<ul class="inicio-lembretes-lista" data-pedidos-que-mudaram="${mudaram.length}">${mudaram.map((p) => html`<li>
    <a class="inicio-lembrete-linha" href="#loja-pedido-${p.id}" data-pedido-mudou="${p.id}">${icone('caixaComEtiqueta')}<span>Pedido na ${p.lojaNome || 'loja'}: <strong>${nomes[p.situacao] || p.situacao}</strong></span>${icone('avancar')}</a>
  </li>`)}</ul>`;
}

// ───────────────────────── Tijolos do app do mês ─────────────────────────

/**
 * Os Tijolos do app do mês que acabam em até 3 dias: { quantos, dias, vence } do lote que vence primeiro, ou null.
 * @param {{resto: number, vence: string}[]} lotes os lotes do mês que valem hoje (permissoes.saldoSeparadoDe)
 */
export function tijolosVencendo(lotes, hoje) {
  const perto = (Array.isArray(lotes) ? lotes : [])
    .filter((l) => l && l.resto > 0 && ehDia(l.vence))
    .map((l) => ({ quantos: l.resto, vence: l.vence, dias: diasEntre(hoje, l.vence) }))
    .filter((l) => l.dias >= 0 && l.dias <= DIAS_PARA_VENCER)
    .sort((a, b) => a.dias - b.dias);
  if (!perto.length) return null;
  const vence = perto[0].vence;
  return { quantos: perto.filter((l) => l.vence === vence).reduce((t, l) => t + l.quantos, 0), dias: perto[0].dias, vence };
}

/** "15 Tijolos do app do mês acabam em 3 dias (até 12/12). Use antes." (vazio sem lote perto de vencer). */
export function linhaDosTijolosVencendo(v) {
  if (!v) return '';
  const quando = v.dias === 0 ? 'hoje' : (v.dias === 1 ? 'amanhã' : `em ${v.dias} dias`);
  return html`<a class="inicio-lembrete-linha" href="#tijolos" data-tijolos-vencendo="${v.quantos}">${icone('tijolos')}<span>${v.quantos} ${v.quantos === 1 ? 'Tijolo do app do mês acaba' : 'Tijolos do app do mês acabam'} ${quando} (até ${formatarDiaCurto(v.vence)}).</span>${icone('avancar')}</a>`;
}

// ───────────────────────── sem internet ─────────────────────────

/** A linha "Pronto para usar sem internet" ainda não foi vista neste aparelho? */
export function falaDoSemInternet() {
  return dados.local.ler(CHAVE_SEM_INTERNET) !== 'sim';
}

/** "Entendi": a linha não volta. */
export function semInternetVisto() {
  dados.local.gravar(CHAVE_SEM_INTERNET, 'sim');
}

/** A linha, com "Entendi". */
export function linhaSemInternet() {
  return html`<div class="inicio-lembrete-sem-internet" data-pronto-sem-internet>
    ${nota({ tipo: 'ok', texto: 'Pronto para usar sem internet: o app ficou guardado neste celular.' })}
    ${botao({ rotulo: 'Entendi', acao: 'sem-internet-visto', tipo: 'texto' })}
  </div>`;
}
