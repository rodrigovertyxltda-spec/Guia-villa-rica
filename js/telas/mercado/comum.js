// Lojas e profissionais perto de você: o que as telas dos dois lados usam juntas. O lugar da pessoa ("Você está em"),
// o "Usar minha localização" (só com o toque da pessoa; fica neste aparelho e nunca é enviada), o WhatsApp (o exemplo só
// mostra o aviso: na loja de verdade abre o WhatsApp dela), o "Adicionar" nos contatos, os selos e a linha do tempo do
// pedido. Texto que vem de dado (nome, item, observação) entra como texto, nunca como HTML.

import * as ui from '../../ui.js';
import * as whatsapp from '../../whatsapp.js';
import * as servico from '../../servicos/mercado.js';
import * as regras from '../../nucleo/mercado.js';
import { ESTADOS } from '../comunidade/cidades.js';

const { html, botao, campo, folha, aviso, nota, etiqueta, selo, dataHora } = ui;

export const ROTA_DAS_LOJAS = 'loja';
export const ROTA_DOS_PROFISSIONAIS = 'profissionais';
export const ROTA_DO_INTERAGE = 'interage';
export const rotaDaLoja = (id) => `loja-ver-${id}`;
export const rotaDoCarrinho = (id) => `loja-carrinho-${id}`;
export const rotaDoPedido = (id) => `interage-pedido-${id}`;
export const rotaDoOrcamentoDoProfissional = (id) => `profissional-${id}-orcamento`;

export function seloExemplo() {
  return html`<span data-selo-exemplo>${selo('exemplo', 'exemplo')}</span>`;
}

export function seloSimulada() {
  return selo('simulado', 'resposta simulada');
}

/** As iniciais num quadrado (no lugar da logo quando a loja não tem). */
export function marcaDaLoja(loja) {
  if (loja && loja.logo) return html`<img class="mkt-logo" src="${loja.logo}" alt="" width="56" height="56">`;
  return html`<span class="mkt-logo mkt-logo-letras" aria-hidden="true">${ui.iniciais(loja && loja.nome)}</span>`;
}

// ───────────────────────── onde a pessoa está ─────────────────────────

/** "Você está em: Centro, Anápolis - GO" e o botão "Mudar". */
export function barraDoLugar(onde) {
  const texto = onde && regras.temLugar(onde)
    ? [onde.bairro, onde.cidade ? `${onde.cidade}${onde.uf ? ` - ${onde.uf}` : ''}` : ''].filter(Boolean).join(', ')
    : '';
  const soGps = !texto && onde && regras.temLugar(onde);
  return html`<div class="mkt-lugar" data-lugar="${texto || soGps ? 'sim' : 'nao'}">
    ${ui.icone('pino')}
    <p class="mkt-lugar-texto">${soGps ? html`<strong data-lugar-texto>Pela sua localização</strong><br><span class="mudo pequeno">A distância conta de onde você está.</span>` : texto ? html`<span class="mudo pequeno">Você está em</span><br><strong data-lugar-texto>${texto}</strong>${onde.fonte === 'gps' ? html` <span class="mudo pequeno">(pela localização)</span>` : ''}` : html`<strong>Diga onde você está</strong><br><span class="mudo pequeno">para ver o que fica perto</span>`}</p>
    ${botao({ rotulo: texto || soGps ? 'Mudar' : 'Escolher', acao: 'mudar-lugar', tipo: 'secundario' })}
  </div>`;
}

/** O lugar do perfil (estado e cidade), quando a pessoa ainda não escolheu aqui. */
export async function lugarInicial() {
  const guardado = servico.onde();
  if (guardado) return guardado;
  try {
    const { lugarDoPerfilAgora } = await import('../../perfil.js');
    const p = await lugarDoPerfilAgora();
    if (p && p.cidade) return { cidade: p.cidade, uf: p.uf || '', bairro: '', lat: null, lng: null, fonte: 'escrito' };
  } catch { /* sem perfil */ }
  return null;
}

function pedirLocalizacao() {
  return new Promise((resolver) => {
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
    if (!geo) {
      resolver(null);
      return;
    }
    geo.getCurrentPosition(
      (p) => resolver({ lat: Math.round(p.coords.latitude * 10000) / 10000, lng: Math.round(p.coords.longitude * 10000) / 10000 }),
      () => resolver(null),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    );
  });
}

/**
 * A folha "Onde você está?": cidade, estado e bairro (com os bairros conhecidos para tocar), ou "Usar minha
 * localização". Devolve o lugar guardado, ou null se a pessoa desistiu.
 */
export async function mudarLugar(atual) {
  const a = atual || {};
  const conhecidos = await servico.bairrosDaCidade(a.cidade || 'Anápolis').catch(() => []);
  const f = folha({
    titulo: 'Onde você está?',
    conteudo: html`<form class="pilha" data-acao="guardar-lugar" novalidate>
      ${botao({ rotulo: 'Usar minha localização', acao: 'usar-gps', icone: 'pino', tipo: 'secundario', largo: true })}
      <p class="mudo pequeno">A localização fica só neste aparelho. O app não manda para ninguém.</p>
      <p class="mkt-ou mudo pequeno">ou escreva</p>
      ${campo({ rotulo: 'Cidade', nome: 'cidade', valor: a.cidade || '', exemplo: 'Anápolis' })}
      ${campo({ rotulo: 'Estado', nome: 'uf', tipo: 'select', valor: a.uf || 'GO', opcoes: ESTADOS.map(([uf, nome]) => ({ valor: uf, rotulo: nome })) })}
      ${campo({ rotulo: 'Bairro', nome: 'bairro', valor: a.bairro || '', exemplo: 'Centro', dica: 'Só o bairro. O endereço completo você passa direto no WhatsApp.' })}
      ${conhecidos.length ? html`<div class="mkt-chips" role="group" aria-label="Bairros">${conhecidos.map((b) => html`<button class="chip mkt-chip" type="button" data-acao="bairro-pronto" data-bairro="${b}">${b}</button>`)}</div>` : ''}
      <div class="folha-acoes">${botao({ rotulo: 'Guardar', envia: true, largo: true })}</div>
    </form>`,
    acoes: {
      'usar-gps': async () => {
        const p = await pedirLocalizacao();
        if (!p) {
          aviso('Não deu para pegar a localização. Escreva a cidade e o bairro.', { tipo: 'erro' });
          return;
        }
        const form = f.raiz.querySelector('form');
        const cidade = form.elements.cidade.value || a.cidade || '';
        // O bairro escrito antes pode não ser onde a pessoa está agora: vale o bairro conhecido mais perto (até 2,5 km).
        // Longe de todos, fica só a cidade, e se nem a cidade fica perto, nada escrito: só a distância.
        let bairro = '';
        let perto = Infinity;
        for (const nome of conhecidos) {
          const ponto = await servico.pontoDoBairro(cidade || 'Anápolis', nome).catch(() => null);
          const km = ponto ? regras.distancia(p, ponto).km : null;
          if (km !== null && km < perto) {
            perto = km;
            if (km <= 2.5) bairro = nome;
          }
        }
        const naCidade = !conhecidos.length || perto <= 15;
        f.fechar(servico.guardarOnde({ ...p, cidade: naCidade ? cidade : '', uf: naCidade ? form.elements.uf.value : '', bairro, fonte: 'gps' }));
      },
      'bairro-pronto': (el) => {
        const form = f.raiz.querySelector('form');
        form.elements.bairro.value = el.dataset.bairro;
        if (!form.elements.cidade.value) form.elements.cidade.value = a.cidade || 'Anápolis';
      },
      'guardar-lugar': async (_form, _e, v) => {
        if (!v.cidade) {
          aviso('Escreva a cidade.', { tipo: 'erro' });
          return;
        }
        // Bairro conhecido: o meio aproximado dele, para a distância funcionar sem a localização do celular.
        const ponto = v.bairro ? await servico.pontoDoBairro(v.cidade, v.bairro).catch(() => null) : null;
        const mesmoGps = a.fonte === 'gps' && regras.simples(a.cidade) === regras.simples(v.cidade) && regras.simples(a.bairro) === regras.simples(v.bairro);
        const lugar = mesmoGps ? { ...a, ...v } : { ...v, lat: ponto ? ponto.lat : null, lng: ponto ? ponto.lng : null, fonte: ponto ? 'bairro' : 'escrito' };
        f.fechar(servico.guardarOnde(lugar));
      },
    },
  });
  return f.fechada;
}

// ───────────────────────── WhatsApp ─────────────────────────

/**
 * Abre o WhatsApp da loja ou do profissional com a mensagem pronta. Exemplo (sem número): só o aviso, com a mensagem
 * para a pessoa ver. Devolve true se abriu ou mostrou.
 */
export async function abrirWhatsApp(alvo, texto) {
  if (!alvo || alvo.exemplo || !alvo.whatsapp) {
    const f = folha({
      titulo: 'Isto é um exemplo',
      selos: seloExemplo(),
      conteudo: html`<div class="pilha" data-aviso-de-exemplo>
        <p>Na loja ou no profissional de verdade, este botão abre o WhatsApp dele com a mensagem abaixo.</p>
        <pre class="mkt-mensagem" data-mensagem-pronta>${texto}</pre>
        <p class="mudo pequeno">O pedido ficou guardado no Interage, para você acompanhar. Este exemplo responde sozinho em alguns segundos (resposta simulada).</p>
        ${botao({ rotulo: 'Entendi', acao: 'ok', largo: true })}
      </div>`,
      acoes: { ok: () => f.fechar(true) },
    });
    await f.fechada;
    return true;
  }
  const r = whatsapp.montarLink({ numero: alvo.whatsapp, texto });
  if (!r.ok) {
    aviso(whatsapp.TEXTO_DO_MOTIVO[r.motivo] || 'Não deu para abrir o WhatsApp.', { tipo: 'erro' });
    return false;
  }
  whatsapp.abrir(r.link);
  return true;
}

/** O link do WhatsApp (para os testes e para mostrar), ou ''. */
export function linkDoWhatsApp(alvo, texto) {
  if (!alvo || alvo.exemplo || !alvo.whatsapp) return '';
  const r = whatsapp.montarLink({ numero: alvo.whatsapp, texto });
  return r.ok ? r.link : '';
}

// ───────────────────────── contatos ─────────────────────────

/** O botão "Adicionar" (ou "Nos contatos"). */
export function botaoAdicionar(salvo) {
  return salvo
    ? html`<button class="botao botao-texto" type="button" data-acao="adicionar" data-salvo="sim" aria-pressed="true">${ui.icone('certo')}<span>Nos seus contatos</span></button>`
    : html`<button class="botao botao-secundario" type="button" data-acao="adicionar" data-salvo="nao" aria-pressed="false">${ui.icone('mais')}<span>Adicionar aos contatos</span></button>`;
}

// ───────────────────────── o pedido ─────────────────────────

export function etiquetaDaSituacao(pedido) {
  const s = regras.SITUACOES_DO_PEDIDO[pedido.situacao] || { nome: pedido.situacao, tom: 'neutro' };
  return html`<span data-situacao="${pedido.situacao}">${etiqueta(s.nome, s.tom)}</span>`;
}

/** A linha do tempo: as etapas feitas (com hora) e as que faltam (apagadas). */
export function linhaDoTempo(pedido) {
  const feitas = pedido.linha || [];
  const caminho = pedido.tipo === 'loja' ? (pedido.entrega === 'retirar' ? regras.CAMINHO.lojaRetira : regras.CAMINHO.loja) : regras.CAMINHO.profissional;
  const ja = new Set(feitas.map((l) => l.situacao));
  const final = regras.FINAIS.includes(pedido.situacao);
  const faltam = final ? [] : caminho.slice(caminho.indexOf(pedido.situacao) + 1).filter((s) => !ja.has(s) || s === 'enviado');
  return html`<ol class="mkt-tempo" data-linha-do-tempo>
    ${feitas.map((l) => html`<li class="mkt-tempo-feito"><strong>${l.texto}</strong> <span class="mudo pequeno">${dataHora(l.em)}${l.quem === 'vendedor' ? ` · ${pedido.tipo === 'loja' ? 'loja' : 'profissional'}` : ''}</span></li>`)}
    ${faltam.map((s) => html`<li class="mkt-tempo-falta"><span class="mudo">${regras.SITUACOES_DO_PEDIDO[s].nome}</span></li>`)}
  </ol>`;
}

/** O recado fixo: o pagamento é direto com a loja ou o profissional. */
export function recadoDoPagamento(tipo) {
  return nota({ tipo: 'info', texto: `O pagamento é combinado direto com ${tipo === 'loja' ? 'a loja' : 'o profissional'}, fora do app. O app só guarda cada etapa para você acompanhar.` });
}

/** O resumo da resposta da loja (preço por item, taxa, total, prazo, formas, validade). */
export function respostaDaLojaHtml(pedido) {
  const r = pedido.resposta;
  if (!r) return '';
  return html`<div class="pilha-p mkt-resposta" data-resposta="loja">
    <ul class="mkt-itens-resposta">${r.itens.map((l) => html`<li class="lado entre"><span>${regras.quantidadeTexto(l.quantidade)} ${regras.unidadeNoPlural(l.unidade, l.quantidade)} · ${l.nome}</span><span>${l.preco === null ? 'não tem' : ui.dinheiro(l.total)}</span></li>`)}</ul>
    ${pedido.entrega === 'retirar' ? '' : html`<p class="lado entre"><span class="mudo">Taxa de entrega</span><span>${r.taxa ? ui.dinheiro(r.taxa) : 'grátis'}</span></p>`}
    <p class="lado entre"><strong>Total</strong><strong data-total="${r.total}">${ui.dinheiro(r.total)}</strong></p>
    <p class="pequeno">Prazo: <strong>${r.prazo}</strong> · Vale por ${r.validade}</p>
    <p class="pequeno">Recebe em: ${r.formas.join(', ')}</p>
    ${r.obs ? html`<p class="mudo pequeno">${r.obs}</p>` : ''}
    ${r.simulada ? html`<p>${seloSimulada()} ${seloExemplo()}</p>` : ''}
  </div>`;
}

/** O resumo da resposta do profissional (valor, o que inclui, data de começar, formas e sinal). */
export function respostaDoProfissionalHtml(pedido, hoje) {
  const r = pedido.resposta;
  if (!r) return '';
  return html`<div class="pilha-p mkt-resposta" data-resposta="profissional">
    <p class="lado entre"><strong>Valor</strong><strong data-valor="${r.valor}">${regras.textoDoValorDoProfissional(r, ui.dinheiro)}</strong></p>
    ${r.inclui ? html`<p class="pequeno">Inclui: ${r.inclui}</p>` : ''}
    <p class="pequeno">Pode começar: <strong data-inicio="${r.inicio}">${regras.textoDoDia(r.inicio, hoje)}</strong></p>
    <p class="pequeno">Recebe em: ${r.formas.join(', ')}${r.sinal ? ` · Sinal: ${r.sinal}` : ''}</p>
    ${r.obs ? html`<p class="mudo pequeno">${r.obs}</p>` : ''}
    ${r.simulada ? html`<p>${seloSimulada()} ${seloExemplo()}</p>` : ''}
  </div>`;
}
