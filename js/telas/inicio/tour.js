// O passeio guiado da primeira abertura (pedido do parceiro, 12/12/2026): a tela escurece, uma parte da tela inicial
// fica acesa (recorte com contorno) e um cartão diz "Passo N de X", o título, uma frase curta, Voltar / Próximo e os
// pontinhos do andamento (um por passo contado; o "Pronto!" não conta); "Pular" no canto de cima do cartão (fora dele
// cobria o sino e a chave do cabeçalho). O último cartão é "Pronto!" com "Começar a usar".
// - Os passos são só do que está na tela inicial naquele momento (a barra da frase, "Começar minha obra", "Quanto
//   custa?", "Medir com a foto", as abas de baixo; na tela inicial inteira, "Sua obra agora", a calculadora e a grade).
// - Aparece uma vez, na tela inicial, depois das boas-vindas (que vêm antes da conta: com conta, elas já passaram) e
//   nunca por cima de uma folha aberta. A marca fica no aparelho (chave local "goi-tour-visto"). "Ver o tour de novo",
//   nas Configurações, mostra de novo.
// - Esc pula. O foco vai para o cartão e volta para a tela no fim; enquanto o passeio está aberto o resto do app fica
//   inerte (o passeio é uma caixa de diálogo: Tab anda só entre os botões dele).
// - Nos testes de tela, só aparece sozinho com o interruptor ligado (abrirApp com `tour: true`; js/perfil.js).

import * as dados from '../../dados.js';
import { html, botao, folhasNaTela } from '../../ui.js';
import { novidadeLigada } from '../../perfil.js';

const CHAVE = 'tour-visto';

/** Os passos possíveis, na ordem. `alvo`: o seletor; o primeiro que estiver à vista vale. */
const PASSOS = Object.freeze([
  { id: 'barra', alvo: '#barra .zap', titulo: 'Fale o que precisa', texto: 'Toque no microfone e diga. O lápis é para escrever.' },
  { id: 'comecar', alvo: '#tela [data-simples="comecar"]', titulo: 'Começar minha obra', texto: 'Escolha o tipo e o tamanho. O preço sai na hora.' },
  { id: 'obra', alvo: '#tela [data-painel-da-obra]', titulo: 'Sua obra', texto: 'O andamento e a etapa de agora. Toque para abrir a obra.' },
  { id: 'rapido', alvo: '#tela [data-ferramentas-rapidas]', titulo: 'Contas rápidas', texto: 'O preço e a planta na hora. "Ver detalhado" abre tudo.' },
  { id: 'atalhos', alvo: '#tela [data-atalhos]', titulo: 'Atalhos', texto: 'Obra, material, dinheiro e projetos. "Mais" mostra todas as funções.' },
  { id: 'calculadora', alvo: '#tela [data-inicio] > [data-calculadora]', titulo: 'Quanto custa?', texto: 'Ponha as medidas e veja o preço.' },
  { id: 'grade', alvo: '#tela [data-grade-dos-grupos]', titulo: 'Tudo do app', texto: 'Cada desenho abre um grupo de funções.' },
  { id: 'abas', alvo: '#abas:not([hidden])', titulo: 'Menu de baixo', texto: 'Início, obras, avisos e ajustes ficam sempre aqui.' },
]);
const MAXIMO_DE_PASSOS = 5;
const FIM = Object.freeze({ id: 'fim', alvo: null, titulo: 'Pronto!', texto: 'Agora é com você. Bom trabalho!' });

let pedido = false;
let aberto = null;

/** O passeio já foi visto (ou pulado) neste aparelho? */
export function tourVisto() {
  try {
    return dados.local.ler(CHAVE) === 'sim';
  } catch {
    return false;
  }
}

function marcarVisto() {
  try {
    dados.local.gravar(CHAVE, 'sim');
  } catch { /* aparelho sem armazenamento: o passeio pode voltar na próxima abertura */ }
}

/** "Ver o tour de novo" (Configurações): a próxima tela inicial mostra o passeio, mesmo já visto. */
export function pedirTour() {
  pedido = true;
}

/** O passeio está aberto agora? */
export function tourAberto() {
  return Boolean(aberto);
}

function visivel(el) {
  if (!el || !el.isConnected || el.closest('[hidden]')) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** Os passos que existem na tela agora (até 5) e o "Pronto!". */
function passosDaTela() {
  const achados = [];
  for (const p of PASSOS) {
    if (achados.length >= MAXIMO_DE_PASSOS) break;
    const el = document.querySelector(p.alvo);
    if (!visivel(el)) continue;
    // Com a estimativa primeiro, o botão grande muda de nome ("Fazer a estimativa", "Novo orçamento"): o passo usa
    // o nome que está escrito nele, para a pessoa achar o que o passeio aponta.
    const nomeDoBotao = p.id === 'comecar' && novidadeLigada('estimativaPrimeiro') ? String(el.textContent || '').trim() : '';
    achados.push(nomeDoBotao ? { ...p, titulo: nomeDoBotao } : p);
  }
  return [...achados, FIM];
}

/**
 * Chamado pela tela inicial depois de desenhar: abre o passeio quando é a hora (primeira vez neste aparelho, ou pedido
 * pelas Configurações). Espera a tela trocar e as folhas fecharem; não abre por cima de nada.
 * @param {{raiz: HTMLElement, conta?: object, verComo?: boolean}} ctx
 */
export function agendarTour(ctx) {
  if (aberto || !ctx || !ctx.conta || ctx.verComo) return;
  if (!pedido && (!novidadeLigada('tour') || tourVisto())) return;
  // Até uns 4 s, contados em tentativas (sem ler o relógio: a regra do relógio único, js/tempo.js).
  let tentativas = 0;
  const tentar = () => {
    if (aberto || !ctx.raiz) return;
    // A tela foi trocada antes (a pessoa saiu da tela inicial, ou ela se redesenhou: a nova agenda de novo).
    const tela = document.getElementById('tela');
    if (++tentativas > 27) return;
    if (!ctx.raiz.isConnected || !tela || tela.dataset.rota !== 'inicio' || folhasNaTela() || document.querySelector('dialog[open]')) {
      setTimeout(tentar, 150);
      return;
    }
    pedido = false;
    abrirTour();
  };
  setTimeout(tentar, 250);
}

/** Abre o passeio agora, sobre a tela que está à vista. */
export function abrirTour() {
  if (aberto) return;
  const passos = passosDaTela();
  let n = 0;
  const antes = document.activeElement;
  const app = document.getElementById('app');
  const raiz = document.createElement('div');
  raiz.className = 'tour';
  raiz.dataset.tour = '';
  raiz.setAttribute('role', 'dialog');
  raiz.setAttribute('aria-modal', 'true');
  raiz.setAttribute('aria-labelledby', 'tour-titulo');
  raiz.setAttribute('aria-describedby', 'tour-texto');
  raiz.innerHTML = html`<div class="tour-fundo" data-tour-fundo></div>
    <div class="tour-luz" data-tour-luz hidden></div>
    <section class="tour-cartao" data-tour-cartao>
      <button class="tour-pular" type="button" data-acao="tour-pular">Pular</button>
      <p class="tour-passo" data-tour-passo></p>
      <h2 class="tour-titulo" id="tour-titulo" tabindex="-1" data-tour-titulo></h2>
      <p class="tour-texto" id="tour-texto" data-tour-texto></p>
      <div class="tour-pontos" data-tour-pontos aria-hidden="true">${passos.slice(0, -1).map(() => html`<span class="tour-ponto"></span>`)}</div>
      <div class="tour-botoes" data-tour-botoes></div>
    </section>`.toString();
  document.body.append(raiz);
  if (app) app.inert = true;

  const luz = raiz.querySelector('[data-tour-luz]');
  const fundo = raiz.querySelector('[data-tour-fundo]');
  const cartao = raiz.querySelector('[data-tour-cartao]');

  const alvoDe = (p) => (p.alvo ? document.querySelector(p.alvo) : null);

  const posicionar = () => {
    const p = passos[n];
    const el = alvoDe(p);
    const alto = window.innerHeight;
    const largo = window.innerWidth;
    if (!visivel(el)) {
      luz.hidden = true;
      fundo.hidden = false;
      cartao.dataset.lugar = 'meio';
      cartao.style.top = '';
      cartao.style.bottom = '';
      return;
    }
    const r = el.getBoundingClientRect();
    const folga = 6;
    const topo = Math.max(4, r.top - folga);
    const baixo = Math.min(alto - 4, r.bottom + folga);
    luz.hidden = false;
    fundo.hidden = true;
    luz.style.top = `${topo}px`;
    luz.style.left = `${Math.max(4, r.left - folga)}px`;
    luz.style.width = `${Math.min(largo - 8, r.width + folga * 2)}px`;
    luz.style.height = `${Math.max(0, baixo - topo)}px`;
    // O cartão fica do lado com mais espaço: embaixo do recorte, ou em cima dele.
    if (topo > alto - baixo) {
      cartao.dataset.lugar = 'cima';
      cartao.style.top = '';
      cartao.style.bottom = `${Math.max(8, alto - topo + 12)}px`;
    } else {
      cartao.dataset.lugar = 'baixo';
      cartao.style.bottom = '';
      cartao.style.top = `${Math.min(alto - 200, baixo + 12)}px`;
    }
  };

  const mostrar = () => {
    const p = passos[n];
    const ultimo = n === passos.length - 1;
    raiz.dataset.tourAlvo = p.id;
    raiz.querySelector('[data-tour-passo]').textContent = ultimo ? '' : `Passo ${n + 1} de ${passos.length - 1}`;
    raiz.querySelector('[data-tour-passo]').hidden = ultimo;
    raiz.querySelector('[data-tour-titulo]').textContent = p.titulo;
    raiz.querySelector('[data-tour-texto]').textContent = p.texto;
    // Um pontinho por passo contado ("Passo N de X"); o "Pronto!" não conta e fica sem os pontinhos.
    raiz.querySelectorAll('.tour-ponto').forEach((ponto, i) => ponto.classList.toggle('tour-ponto-agora', i === n));
    raiz.querySelector('[data-tour-pontos]').hidden = ultimo;
    raiz.querySelector('[data-acao="tour-pular"]').hidden = ultimo;
    raiz.querySelector('[data-tour-botoes]').innerHTML = (ultimo
      ? html`${n > 0 ? botao({ rotulo: 'Voltar', acao: 'tour-voltar', tipo: 'secundario' }) : ''}${botao({ rotulo: 'Começar a usar', acao: 'tour-fim' })}`
      : html`${n > 0 ? botao({ rotulo: 'Voltar', acao: 'tour-voltar', tipo: 'secundario' }) : ''}${botao({ rotulo: 'Próximo', acao: 'tour-proximo', icone: 'avancar' })}`).toString();
    const el = alvoDe(p);
    // O que mora na tela rola até o meio; as barras de baixo já estão sempre à vista.
    if (el && visivel(el) && el.closest('#tela')) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    posicionar();
    const titulo = raiz.querySelector('[data-tour-titulo]');
    titulo.focus({ preventScroll: true });
  };

  const fechar = () => {
    if (!aberto) return;
    aberto = null;
    marcarVisto();
    window.removeEventListener('resize', posicionar);
    window.removeEventListener('scroll', posicionar, true);
    document.removeEventListener('keydown', teclado, true);
    window.removeEventListener('hashchange', fechar);
    raiz.remove();
    if (app) app.inert = false;
    const volta = antes instanceof HTMLElement && antes.isConnected && antes !== document.body ? antes : document.getElementById('tela');
    if (volta) volta.focus({ preventScroll: true });
  };

  const focaveis = () => [...raiz.querySelectorAll('button:not([hidden]), [tabindex="-1"]')].filter((b) => !b.closest('[hidden]'));

  function teclado(evento) {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      evento.stopPropagation();
      fechar();
      return;
    }
    if (evento.key !== 'Tab') return;
    // Tab anda só dentro do passeio (é uma caixa de diálogo; o resto do app está inerte).
    const lista = focaveis();
    if (!lista.length) return;
    const i = lista.indexOf(document.activeElement);
    const proximo = evento.shiftKey ? (i <= 0 ? lista.length - 1 : i - 1) : (i === -1 || i === lista.length - 1 ? 0 : i + 1);
    evento.preventDefault();
    lista[proximo].focus();
  }

  raiz.addEventListener('click', (evento) => {
    const alvo = evento.target instanceof Element ? evento.target.closest('[data-acao]') : null;
    if (!alvo) return;
    const acao = alvo.dataset.acao;
    if (acao === 'tour-pular' || acao === 'tour-fim') fechar();
    else if (acao === 'tour-proximo' && n < passos.length - 1) {
      n += 1;
      mostrar();
    } else if (acao === 'tour-voltar' && n > 0) {
      n -= 1;
      mostrar();
    }
  });
  window.addEventListener('resize', posicionar);
  window.addEventListener('scroll', posicionar, true);
  document.addEventListener('keydown', teclado, true);
  // Trocou de tela por fora (o botão voltar do aparelho): o passeio sai junto.
  window.addEventListener('hashchange', fechar);
  aberto = { fechar };
  mostrar();
}

/** Fecha o passeio aberto (sem efeito quando não há). */
export function fecharTour() {
  if (aberto) aberto.fechar();
}
