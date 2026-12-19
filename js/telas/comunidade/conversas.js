// Comunidade: a lista de conversas (`comunidade-conversas`; desenho, seção 3.11). Abas "Conversas" e "Pedidos" (com
// pontinho quando chega pedido). Cada linha: foto, apelido, a última linha (até 60 letras), "há quanto" e o pontinho
// de não lida. Menu de cada linha: silenciar, arquivar, bloquear e denunciar. As arquivadas ficam num botão embaixo da
// lista. Quem me bloqueou some daqui como se a conversa não existisse (o servidor já não manda).
// A tela guarda as conversas que viu (`guardarConversa`), para a conversa aberta saber o apelido e quem pediu sem
// perguntar de novo ao servidor (GET .../mensagens não traz isso).

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, marcarConversas, conversasNovasSabidas, pedirApelido, PRINCIPAL } from './casca.js';
import { avatarDe, haQuanto, seloDeExemplo, carregarFotos, FORMATO_DO_ID_NA_ROTA } from './cartao.js';
import { perguntarBloqueio } from './denunciar.js';

const { html } = ui;

// ───────────────────────── o que a lista já viu ─────────────────────────

const LISTAS = Object.freeze(['conversas', 'pedidos', 'arquivadas']);

// id da conversa → { conversa, lista } (lista: de qual aba veio: 'conversas', 'pedidos' ou 'arquivadas').
const vistas = new Map();

/** Conversa com a forma combinada (5.4): id de 16 letras e números. */
export function conversaValida(c) {
  return Boolean(c && typeof c === 'object' && typeof c.id === 'string' && FORMATO_DO_ID_NA_ROTA.test(c.id));
}

/** Guarda uma conversa vista (a lista e a conversa aberta usam). */
export function guardarConversa(conversa, lista) {
  if (!conversaValida(conversa)) return;
  const antes = vistas.get(conversa.id);
  vistas.delete(conversa.id);
  vistas.set(conversa.id, {
    conversa: { ...(antes ? antes.conversa : {}), ...conversa },
    lista: LISTAS.includes(lista) ? lista : (antes ? antes.lista : 'conversas'),
  });
  if (vistas.size > 300) vistas.delete(vistas.keys().next().value);
}

/** A conversa guardada: { conversa, lista } ou null. */
export function conversaGuardada(id) {
  return vistas.get(id) || null;
}

/** Esquece uma conversa (recusada, bloqueada, sumida). */
export function esquecerConversa(id) {
  vistas.delete(id);
}

const itensDe = (r) => (r && Array.isArray(r.itens) ? r.itens.filter(conversaValida) : []);

/**
 * Procura uma conversa: a guardada ou, sem ela, a primeira página das três listas. Devolve { conversa, lista } ou null.
 * @param {string} id
 * @param {{deNovo?: boolean}} [o] deNovo: pergunta ao servidor mesmo com a conversa guardada
 */
export async function acharConversa(id, { deNovo = false } = {}) {
  if (!deNovo && vistas.has(id)) return vistas.get(id);
  for (const lista of LISTAS) {
    let r;
    try {
      r = await porta.conversas(lista);
    } catch {
      continue;
    }
    for (const c of itensDe(r)) guardarConversa(c, lista);
    const achada = itensDe(r).find((c) => c.id === id);
    if (achada) return vistas.get(id);
  }
  return vistas.get(id) || null;
}

// ───────────────────────── orçamentos e contatos de obra ─────────────────────────

/**
 * O atalho para "Orçamentos pedidos" e "Meus contatos" (lojas e profissionais salvos, js/telas/interage.js; pedido do
 * dono, 19/12/2026: "sempre no Interage"). Fica no aparelho: não depende do servidor do espaço.
 */
function atalhoDosOrcamentos() {
  return html`<a class="esp-conv-atalho" href="#interage" data-atalho-orcamentos>${ui.icone('orcamentoPedido')}<span><strong>Orçamentos e contatos de obra</strong><br><span class="pequeno">Lojas e profissionais que você salvou e os pedidos</span></span>${ui.icone('avancar')}</a>`;
}

// ───────────────────────── pedaços comuns das telas da parte 6 ─────────────────────────

/**
 * O estado de tela vazia (ou de recado) do espaço: desenho do espaço num azulejo, título, texto e botões.
 * @param {{icone?: string, titulo: string, texto?: string, acoes?: any[], marca?: string, pequeno?: boolean}} o
 */
export function estadoVazio({ icone = 'doisBaloes', titulo, texto = '', acoes = [], marca = 'vazio', pequeno = false }) {
  return html`<div class="esp-estado${pequeno ? ' esp-estado-pequeno' : ''}" data-esp-vazio="${marca}">
    <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco(icone)}</span>
    ${pequeno ? html`<h3 class="esp-estado-titulo">${titulo}</h3>` : html`<h2 class="esp-estado-titulo">${titulo}</h2>`}
    ${texto ? html`<p class="mudo">${texto}</p>` : ''}
    ${acoes.length ? html`<div class="esp-estado-acoes pilha">${acoes}</div>` : ''}
  </div>`;
}

/** O pontinho de "não lida" ao lado do texto (o leitor de tela diz "não lida"). */
export function pontinhoNaoLida() {
  return html`<span class="esp-ponto-linha" data-esp-nao-lida><span class="so-leitor">${t('leitor.naoLida')}</span></span>`;
}

// ───────────────────────── a tela ─────────────────────────

// A aba aberta da última vez (volta nela ao voltar de uma conversa).
let abaGuardada = 'conversas';

/**
 * A linha da última mensagem (até 60 letras; "Você:" antes da minha). "Mensagem apagada" só quando o servidor diz que
 * foi apagada (`ultima.apagada`); foto e publicação sem texto viram "Foto" e "Publicação". Sem texto e sem tipo
 * conhecido, a linha fica vazia (nunca chuta "apagada").
 */
export function textoDaUltima(ultima) {
  if (!ultima || typeof ultima !== 'object') return '';
  if (ultima.apagada === true) return t('conversa.apagada');
  let curto = '';
  if (typeof ultima.texto === 'string' && ultima.texto.trim()) curto = [...ultima.texto].slice(0, 60).join('');
  else if (ultima.tipo === 'foto') curto = t('conversas.ultimaFoto');
  else if (ultima.tipo === 'cartao') curto = t('conversas.ultimaPublicacao');
  if (!curto) return '';
  return ultima.de === 'eu' ? html`<span class="esp-conv-voce">${t('conversas.voce')}</span> ${curto}` : curto;
}

/**
 * O que acende o pontinho de Conversas na barra, pelas listas: mensagem não lida numa conversa que avisa (silenciada
 * não conta) e pedido que chegou.
 */
export function novasDasListas(conversas, pedidos) {
  return {
    mensagem: (conversas || []).some((c) => c.silenciada !== true && Number.isInteger(c.naoLidas) && c.naoLidas > 0),
    pedido: (pedidos || []).length > 0,
  };
}

/** Uma linha da lista. */
function linhaDaConversa(c, aba) {
  const com = c.com && typeof c.com === 'object' ? c.com : null;
  const apelido = com && com.apelido ? com.apelido : '';
  const ultima = c.ultima && typeof c.ultima === 'object' ? c.ultima : null;
  const naoLidas = Number.isInteger(c.naoLidas) && c.naoLidas > 0 ? c.naoLidas : 0;
  const pedidoParaMim = aba === 'pedidos';
  const meuPedido = aba !== 'pedidos' && c.situacao === 'pedido';
  let linha = '';
  if (pedidoParaMim) linha = t('conversas.pedidoLinha', { apelido });
  else if (meuPedido) linha = t('conversa.esperando', { apelido });
  const ultimaLinha = textoDaUltima(ultima);
  const nova = naoLidas > 0 || pedidoParaMim;
  return html`<li class="esp-conv-linha${nova ? ' esp-conv-nova' : ''}" data-esp-conversa="${c.id}" data-esp-situacao="${c.situacao || ''}">
    <a class="esp-conv-abre" href="#comunidade-conversa-${c.id}">
      ${avatarDe(com || { apelido })}
      <span class="esp-conv-texto">
        <span class="esp-conv-topo">
          <span class="esp-conv-apelido">${apelido || t('bloqueados.saiu')}</span>${seloDeExemplo(c.exemplo === true ? c : com)}
          ${c.silenciada === true ? html`<span class="esp-conv-mudo" title="${t('conversas.silenciadaRotulo')}">${ui.icone('sino')}<span class="so-leitor">${t('conversas.silenciadaRotulo')}</span></span>` : ''}
          <span class="esp-conv-quando mudo pequeno">${ultima ? haQuanto(ultima.em) : ''}</span>
        </span>
        ${linha ? html`<span class="esp-conv-pedido">${linha}</span>` : ''}
        ${ultimaLinha ? html`<span class="esp-conv-ultima mudo">${ultimaLinha}</span>` : ''}
      </span>
      ${nova ? pontinhoNaoLida() : ''}
    </a>
    ${ui.botaoIcone({ rotulo: t('conversas.opcoes', { apelido }), icone: 'pontos', acao: 'conv-menu', dados: { conversa: c.id } })}
  </li>`;
}

/** As abas Conversas · Pedidos (Pedidos com pontinho quando tem pedido). */
function abasDaLista(aba, temPedido) {
  const itens = [['conversas', t('conversas.abaConversas')], ['pedidos', t('conversas.abaPedidos')]];
  return html`<div class="abas esp-conv-abas" role="tablist">${itens.map(([id, rotulo]) => html`<button class="aba" type="button" role="tab" aria-selected="${aba === id ? 'true' : 'false'}" data-acao="conv-aba" data-id="${id}">${rotulo}${id === 'pedidos' && temPedido ? html`<span class="esp-ponto-aba" data-esp-pedidos-ponto aria-hidden="true"></span><span class="so-leitor">, ${t('leitor.pedidoNovo')}</span>` : ''}</button>`)}</div>`;
}

/** A tela `comunidade-conversas`. */
export async function telaConversas(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  // Quem só olha ainda não conversa: no lugar de um erro, o convite para criar o apelido (como em Amigos e Convites).
  if (g.estado && g.estado.perfil && g.estado.perfil.soOlhar === true) {
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="conversas" data-esp-conversas="so-olhar">
      <div class="esp-estado" data-esp-estado="precisa-apelido">
        <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
        <h2 class="esp-estado-titulo">${t('estado.precisaPerfil', { isso: t('estado.isso.conversar') })}</h2>
        <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('estado.criarApelido'), acao: 'criar-apelido-conversas', largo: true, dados: PRINCIPAL })}</div>
      </div>
    </section>`);
    ctx.acoes({ 'criar-apelido-conversas': () => pedirApelido('conversar') });
    return;
  }
  let aba = LISTAS.includes(abaGuardada) ? abaGuardada : 'conversas';
  const listas = { conversas: null, pedidos: null, arquivadas: null };
  const cursores = { conversas: null, pedidos: null, arquivadas: null };

  async function carregar(qual) {
    const r = await porta.conversas(qual);
    listas[qual] = itensDe(r);
    cursores[qual] = r && typeof r.cursor === 'string' ? r.cursor : null;
    for (const c of listas[qual]) guardarConversa(c, qual);
  }

  // Sem internet, só a lista de conversas tem cópia no aparelho: os pedidos ficam vazios até a internet voltar.
  let semPedidos = false;
  const [conversasLidas] = await Promise.allSettled([carregar('conversas'), carregar('pedidos').catch(() => {
    listas.pedidos = [];
    semPedidos = true;
  })]);
  if (conversasLidas.status === 'rejected') {
    mostrarErro(ctx, conversasLidas.reason);
    return;
  }
  if (aba === 'arquivadas') {
    try {
      await carregar('arquivadas');
    } catch {
      aba = 'conversas';
    }
  }

  // Sem a lista de pedidos (sem internet), o pedido fica como a guarda soube pelo /estado.
  const temNova = () => {
    const n = novasDasListas(listas.conversas, listas.pedidos);
    if (semPedidos) n.pedido = conversasNovasSabidas().pedido;
    return n;
  };

  function conteudoDaAba() {
    const itens = listas[aba] || [];
    if (!itens.length) {
      if (aba === 'pedidos') return estadoVazio({ titulo: t('conversas.pedidosVazio'), marca: 'pedidos', pequeno: true });
      if (aba === 'arquivadas') return estadoVazio({ titulo: t('conversas.arquivadasVazio'), marca: 'arquivadas', pequeno: true });
      return estadoVazio({
        titulo: t('conversas.vazio'),
        texto: t('conversas.vazioLinha'),
        marca: 'conversas',
        acoes: [ui.botao({ rotulo: t('barra.procurar'), href: '#comunidade-procurar', icone: 'lupa', largo: true, dados: PRINCIPAL })],
      });
    }
    return html`<ul class="esp-conv-lista" role="list" data-esp-conversas-lista="${aba}">${itens.map((c) => linhaDaConversa(c, aba))}</ul>
      ${cursores[aba] ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'conv-mais', tipo: 'secundario', largo: true }) : ''}`;
  }

  function desenhar() {
    const temPedido = (listas.pedidos || []).length > 0;
    const topo = aba === 'arquivadas'
      ? html`<div class="esp-conv-arquivo-topo">
          <h2 class="esp-sub" data-esp-arquivadas-titulo tabindex="-1">${t('conversas.arquivadas')}</h2>
          ${ui.botao({ rotulo: t('conversas.abaConversas'), acao: 'conv-aba', icone: 'voltar', tipo: 'texto', dados: { id: 'conversas' } })}
        </div>`
      : abasDaLista(aba, temPedido);
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="conversas" data-esp-aba="${aba}">
      ${topo}
      ${aba === 'conversas' ? atalhoDosOrcamentos() : ''}
      <div class="pilha" data-esp-conversas-lugar>${conteudoDaAba()}</div>
      ${aba === 'conversas' ? ui.botao({ rotulo: t('conversas.arquivadas'), acao: 'conv-aba', icone: 'caixaArquivo', tipo: 'texto', largo: true, dados: { id: 'arquivadas' } }) : ''}
    </section>`);
    carregarFotos(ctx.raiz);
    marcarConversas(temNova());
  }

  function redesenharLista() {
    const lugar = ctx.raiz.querySelector('[data-esp-conversas-lugar]');
    if (!lugar) {
      desenhar();
      return;
    }
    lugar.innerHTML = String(conteudoDaAba());
    carregarFotos(lugar);
    // O pontinho da aba Pedidos acompanha a lista.
    const ponto = ctx.raiz.querySelector('[data-esp-pedidos-ponto]');
    if (ponto && !(listas.pedidos || []).length) desenhar();
    marcarConversas(temNova());
  }

  const acharNaTela = (id) => {
    for (const qual of LISTAS) {
      const c = (listas[qual] || []).find((x) => x.id === id);
      if (c) return { c, qual };
    }
    return null;
  };
  const tirar = (filtro) => {
    for (const qual of LISTAS) if (listas[qual]) listas[qual] = listas[qual].filter((x) => !filtro(x));
  };

  desenhar();
  ctx.acoes({
    'conv-aba': async (el) => {
      const nova = el.dataset.id;
      if (!LISTAS.includes(nova) || nova === aba) return;
      const antes = aba;
      aba = nova;
      if (!listas[aba]) {
        try {
          await carregar(aba);
        } catch (erro) {
          ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
          aba = antes;
          return;
        }
      }
      abaGuardada = aba;
      desenhar();
      const foco = ctx.raiz.querySelector('[data-acao="conv-aba"][aria-selected="true"]') || ctx.raiz.querySelector('[data-esp-arquivadas-titulo]');
      if (foco) ui.focar(foco);
    },
    'conv-mais': async () => {
      try {
        const r = await porta.conversas(aba, cursores[aba]);
        const novas = itensDe(r).filter((c) => !(listas[aba] || []).some((x) => x.id === c.id));
        for (const c of novas) guardarConversa(c, aba);
        listas[aba] = [...(listas[aba] || []), ...novas];
        cursores[aba] = r && typeof r.cursor === 'string' ? r.cursor : null;
        redesenharLista();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'conv-menu': async (el) => {
      const achada = acharNaTela(el.dataset.conversa);
      if (!achada) return;
      const { c, qual } = achada;
      const com = c.com && typeof c.com.id === 'string' ? c.com : null;
      const opcoes = [];
      if (qual !== 'pedidos') {
        opcoes.push({ valor: 'silenciar', rotulo: c.silenciada === true ? t('conversas.tirarSilencio') : t('conversas.silenciar'), icone: 'sino' });
        opcoes.push({ valor: 'arquivar', rotulo: c.arquivada === true ? t('conversas.desarquivar') : t('conversas.arquivar'), icone: 'caixaArquivo' });
      }
      if (com) opcoes.push({ valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' });
      opcoes.push({ valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' });
      const escolha = await ui.escolher({ titulo: (com && com.apelido) || t('conversas.titulo'), opcoes });
      if (!escolha) return;
      if (escolha === 'denunciar') {
        ctx.ir(`comunidade-denunciar-conversa-${c.id}`);
        return;
      }
      if (escolha === 'bloquear') {
        if (!(await perguntarBloqueio(com))) return;
        // Bloqueado: as conversas com a pessoa saem da lista (o servidor também não manda mais).
        const daPessoa = (x) => Boolean(x.com && x.com.id === com.id);
        for (const qualLista of LISTAS) for (const x of (listas[qualLista] || []).filter(daPessoa)) esquecerConversa(x.id);
        tirar(daPessoa);
        redesenharLista();
        return;
      }
      try {
        if (escolha === 'silenciar') {
          const silenciada = c.silenciada !== true;
          await porta.preferenciasDaConversa(c.id, { silenciada });
          c.silenciada = silenciada;
          guardarConversa(c, qual);
          ui.aviso(silenciada ? t('conversas.silenciadaFeito') : t('conversas.semSilencio'), { tipo: 'ok' });
        } else if (escolha === 'arquivar') {
          const arquivada = c.arquivada !== true;
          await porta.preferenciasDaConversa(c.id, { arquivada });
          c.arquivada = arquivada;
          tirar((x) => x.id === c.id);
          // Sai desta lista e entra na outra, se ela já foi carregada.
          const destino = arquivada ? 'arquivadas' : 'conversas';
          if (listas[destino]) listas[destino] = [c, ...listas[destino]];
          guardarConversa(c, destino);
          ui.aviso(arquivada ? t('conversas.arquivadaFeito') : t('conversas.desarquivadaFeito'), { tipo: 'ok' });
        }
        redesenharLista();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
  });
}
