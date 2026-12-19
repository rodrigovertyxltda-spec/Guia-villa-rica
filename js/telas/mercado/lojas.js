// Lojas perto de você, o lado do cliente (pedido do dono, 19/12/2026: "igual iFood"). A lista com distância, entrega,
// aberta agora e prazo; os filtros por categoria e a ordem; a página da loja com os itens SEM PREÇO; o carrinho por
// loja (quantidade, observação, entregar no bairro ou retirar) e o "Pedir orçamento no WhatsApp", que monta a mensagem
// pronta (só bairro e cidade) e guarda o pedido no Interage. "Comprar esta lista" enche o carrinho de uma loja.
// Nada de preço, Tijolos ou Pix aqui: o preço só vem na resposta da loja, e o pagamento é direto com ela.

import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import * as servico from '../../servicos/mercado.js';
import * as regras from '../../nucleo/mercado.js';
import { emEstimativa, DEPOIS_DE_INICIAR } from '../../nucleo/fase.js';
import { html, botao, vazio, nota, secao, campo, aviso, perguntar, acaoPrincipal, icone, numero, cru } from '../../ui.js';
import {
  ROTA_DAS_LOJAS, ROTA_DO_INTERAGE, rotaDaLoja, rotaDoCarrinho, rotaDoPedido, seloExemplo, marcaDaLoja, barraDoLugar,
  lugarInicial, mudarLugar, abrirWhatsApp, linkDoWhatsApp, botaoAdicionar,
} from './comum.js';

// Os filtros ficam enquanto o app está aberto (entrar numa loja e voltar mantém).
const filtro = { categoria: '', ordem: 'perto', busca: '' };

/** A frase da barra de baixo ("comprar cimento") vira a busca da lista. */
export function buscarPelaBarra(frase) {
  const t = regras.simples(frase)
    .replace(/\b(quero|preciso|vou|de|comprar|compra|pedir|um|uma|uns|umas|o|a|os|as|na|no|loja|lojas|perto|material|pelo|pela|app)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  filtro.busca = /\blista\b/.test(t) ? '' : t.slice(0, 60);
}

function agoraLocal() {
  return tempo.horaLocal();
}

/** O cartão da loja na lista. */
function cartaoDaLoja(x) {
  const { loja, dist, entrega, horario } = x;
  const cats = (loja.categorias || []).map(regras.nomeDaCategoria).filter(Boolean).join(' · ');
  const tomEntrega = entrega.entrega === true ? 'ok' : entrega.entrega === false ? 'fora' : 'talvez';
  return html`<li><a class="mkt-loja" href="#${rotaDaLoja(loja.id)}" data-loja="${loja.id}">
    ${marcaDaLoja(loja)}
    <span class="mkt-loja-texto">
      <span class="mkt-loja-nome"><strong>${loja.nome}</strong>${loja.exemplo ? seloExemplo() : ''}</span>
      <span class="mudo pequeno">${cats}</span>
      <span class="pequeno">${dist.texto ? html`<span data-distancia="${dist.km ?? ''}">${dist.texto}</span> · ` : ''}${horario.texto ? html`<span class="mkt-horario" data-aberta="${String(horario.aberta)}">${horario.texto}</span>` : ''}</span>
      <span class="pequeno"><span class="mkt-entrega mkt-entrega-${tomEntrega}" data-entrega="${tomEntrega}">${entrega.texto}</span>${loja.retira && loja.entrega ? ' · Retira na loja' : ''}</span>
      ${loja.entrega ? html`<span class="mudo pequeno">Entrega: ${loja.prazo} · ${regras.textoDaTaxa(loja).replace('Taxa de entrega: ', 'taxa ')}</span>` : ''}
    </span>
    ${icone('avancar')}
  </a></li>`;
}

function chipsDeCategoria() {
  return html`<div class="mkt-chips" role="group" aria-label="Tipo de material">
    <button class="chip mkt-chip" type="button" data-acao="categoria" data-id="" aria-pressed="${filtro.categoria ? 'false' : 'true'}">Todas</button>
    ${regras.CATEGORIAS_DE_LOJA.map((c) => html`<button class="chip mkt-chip" type="button" data-acao="categoria" data-id="${c.id}" aria-pressed="${filtro.categoria === c.id ? 'true' : 'false'}">${c.nome}</button>`)}
  </div>`;
}

function chipsDeOrdem() {
  return html`<div class="mkt-chips" role="group" aria-label="Ordenar">
    ${regras.ORDENS_DE_LOJA.map((o) => html`<button class="chip mkt-chip mkt-chip-ordem" type="button" data-acao="ordem" data-id="${o.id}" aria-pressed="${filtro.ordem === o.id ? 'true' : 'false'}">${o.nome}</button>`)}
  </div>`;
}

function itensQueBatem(loja, busca) {
  if (!busca) return true;
  const b = regras.simples(busca);
  return regras.simples(loja.nome).includes(b) || (loja.itens || []).some((i) => regras.simples(i.nome).includes(b));
}

/** 'loja': Lojas perto de você. */
export async function renderLojas(ctx) {
  const [todas, onde] = await Promise.all([servico.lojas(), lugarInicial()]);
  const carrinhos = servico.carrinhos();
  const naLista = regras.lojasEmOrdem(todas, { onde, categoria: filtro.categoria, ordem: filtro.ordem, agora: agoraLocal() })
    .filter((x) => itensQueBatem(x.loja, filtro.busca));
  ctx.acoes({
    'mudar-lugar': async () => {
      if (await mudarLugar(onde)) ctx.atualizar();
    },
    categoria: (el) => {
      filtro.categoria = el.dataset.id || '';
      ctx.atualizar();
    },
    ordem: (el) => {
      filtro.ordem = el.dataset.id || 'perto';
      ctx.atualizar();
    },
    'limpar-busca': () => {
      filtro.busca = '';
      ctx.atualizar();
    },
    buscar: (_f, _e, v) => {
      filtro.busca = String(v.busca || '').slice(0, 60);
      ctx.atualizar();
    },
  });
  return html`<div class="pilha mkt" data-lojas-perto>
    ${barraDoLugar(onde)}
    <form class="mkt-busca" data-acao="buscar" role="search">
      ${campo({ rotulo: 'Procurar loja ou item', nome: 'busca', valor: filtro.busca, exemplo: 'cimento, fio, tinta...' })}
      ${botao({ rotulo: 'Procurar', envia: true, tipo: 'secundario', icone: 'lupa' })}
    </form>
    ${filtro.busca ? html`<p class="lado"><span class="mudo pequeno">Lojas com "${filtro.busca}"</span>${botao({ rotulo: 'Limpar', acao: 'limpar-busca', tipo: 'texto' })}</p>` : ''}
    ${chipsDeCategoria()}
    ${chipsDeOrdem()}
    ${carrinhos.length ? html`<a class="mkt-faixa" href="#loja-carrinho" data-meus-carrinhos="${carrinhos.length}">${icone('sacolaDeCompras')}<span><strong>${carrinhos.length === 1 ? 'Você tem 1 carrinho' : `Você tem ${carrinhos.length} carrinhos`}</strong><br><span class="pequeno">Toque para pedir o orçamento</span></span>${icone('avancar')}</a>` : ''}
    ${naLista.length
      ? html`<ul class="mkt-lojas" data-quantas-lojas="${naLista.length}">${naLista.map(cartaoDaLoja)}</ul>`
      : vazio({ icone: 'deposito', titulo: 'Nenhuma loja com esse filtro', texto: 'Tire o filtro ou procure outra coisa.', pequeno: true, acoes: botao({ rotulo: 'Ver todas', acao: 'categoria', dados: { id: '' }, tipo: 'secundario' }) })}
    <p class="mudo pequeno">Os itens não têm preço aqui: você monta o pedido, manda para a loja no WhatsApp e ela responde com o preço e o prazo. Acompanhe no ${html`<a href="#${ROTA_DO_INTERAGE}">Interage</a>`}.</p>
    ${botao({ rotulo: 'Sou loja: cadastrar a minha', href: '#sou-loja', tipo: 'texto', icone: 'balcaoDaLoja' })}
  </div>`;
}

// ───────────────────────── a página da loja ─────────────────────────

function passo(lojaId, item, q) {
  if (q > 0) {
    return html`<span class="mkt-passo" data-no-carrinho="${q}">
      <button class="botao-icone" type="button" data-acao="menos" data-item="${item.id}" aria-label="Tirar um: ${item.nome}">${icone('menos')}</button>
      <span class="mkt-passo-q" aria-live="polite">${numero(q)}</span>
      <button class="botao-icone" type="button" data-acao="mais" data-item="${item.id}" aria-label="Pôr mais um: ${item.nome}">${icone('mais')}</button>
    </span>`;
  }
  return html`<button class="botao botao-secundario mkt-por" type="button" data-acao="mais" data-item="${item.id}" aria-label="Pôr no carrinho: ${item.nome}">${icone('mais')}<span>Pôr</span></button>`;
}

/** 'loja-ver-<id>': a loja, os itens sem preço e o "Pôr". */
export async function renderVerLoja(ctx, id) {
  const [loja, onde] = await Promise.all([servico.loja(id), lugarInicial()]);
  if (!loja) return vazio({ icone: 'deposito', titulo: 'Loja não encontrada', acoes: botao({ rotulo: 'Ver as lojas perto', href: `#${ROTA_DAS_LOJAS}` }) });
  ctx.titulo(loja.nome);
  const salvo = await servico.contatoSalvo('loja', loja.id);
  const c = servico.carrinho(loja.id);
  const q = (itemId) => (c.linhas.find((l) => l.item === itemId) || {}).quantidade || 0;
  const dist = regras.distancia(onde, loja);
  const entrega = regras.entregaNoLocal(loja, onde);
  const horario = regras.situacaoDoHorario(loja.horario, agoraLocal());
  const porCategoria = regras.CATEGORIAS_DE_LOJA.map((cat) => ({ cat, itens: (loja.itens || []).filter((i) => i.categoria === cat.id) })).filter((g) => g.itens.length);
  const linhas = c.linhas.length;
  const mexer = (itemId, delta) => {
    const item = (loja.itens || []).find((i) => i.id === itemId);
    if (!item) return;
    servico.porNoCarrinho(loja.id, { item: item.id, nome: item.nome, unidade: item.unidade }, Math.max(0, q(item.id) + delta));
    ctx.atualizar();
  };
  ctx.acoes({
    mais: (el) => mexer(el.dataset.item, 1),
    menos: (el) => mexer(el.dataset.item, -1),
    adicionar: async () => {
      if (salvo) {
        ctx.ir(ROTA_DO_INTERAGE);
        return;
      }
      await servico.salvarContato('loja', loja, { sub: (loja.categorias || []).map(regras.nomeDaCategoria).join(', ') });
      aviso('Loja nos seus contatos, no Interage.', { tipo: 'ok' });
      ctx.atualizar();
    },
    'outro-item': async () => {
      const nome = await perguntar({ titulo: 'O que mais você quer?', rotulo: 'Item', exemplo: 'Ex.: 2 sacos de argamassa AC-III', sim: 'Pôr no carrinho' });
      if (!nome) return;
      servico.porNoCarrinho(loja.id, { nome: nome.slice(0, 120), unidade: 'un' }, 1);
      ctx.atualizar();
    },
  });
  return html`<div class="pilha mkt" data-loja-pagina="${loja.id}">
    <section class="mkt-cabeca">
      ${marcaDaLoja(loja)}
      <div class="mkt-cabeca-texto">
        <h2>${loja.nome}</h2>
        <p class="mudo pequeno">${[loja.bairro, loja.cidade ? `${loja.cidade}${loja.uf ? ` - ${loja.uf}` : ''}` : ''].filter(Boolean).join(', ')}${dist.texto ? ` · ${dist.texto}` : ''}</p>
        ${loja.exemplo ? html`<p>${seloExemplo()}</p>` : ''}
      </div>
    </section>
    <ul class="mkt-fatos">
      ${horario.texto ? html`<li data-aberta="${String(horario.aberta)}">${icone('relogio')}<span>${horario.texto}</span></li>` : ''}
      <li data-entrega-da-loja>${icone('caminhao')}<span>${entrega.texto}${loja.entrega ? html`<br><span class="mudo pequeno">Prazo: ${loja.prazo} · ${regras.textoDaTaxa(loja)}</span>` : ''}</span></li>
      ${loja.retira ? html`<li>${icone('deposito')}<span>Retira na loja</span></li>` : ''}
    </ul>
    <details class="recolhe"><summary>Horário e área de entrega</summary><div class="pilha-p recolhe-corpo">
      ${regras.linhasDoHorario(loja.horario).map((l) => html`<p class="pequeno">${l}</p>`)}
      <p class="pequeno">Entrega: ${regras.textoDaArea(loja)}</p>
    </div></details>
    <div class="lado">${botaoAdicionar(salvo)}</div>
    ${loja.exemplo ? nota({ tipo: 'info', texto: 'Loja de exemplo, para testar. Na loja de verdade, o pedido vai para o WhatsApp dela.' }) : ''}
    ${porCategoria.length ? porCategoria.map((g) => secao(g.cat.nome, html`<ul class="mkt-itens">${g.itens.map((i) => html`<li class="mkt-item" data-item="${i.id}">
      ${i.foto ? html`<img class="mkt-item-foto" src="${i.foto}" alt="" width="48" height="48">` : ''}
      <span class="mkt-item-texto"><strong>${i.nome}</strong><span class="mudo pequeno">por ${i.unidade}${i.obs ? ` · ${i.obs}` : ''}</span></span>
      ${passo(loja.id, i, q(i.id))}
    </li>`)}</ul>`)) : vazio({ icone: 'caixaDePapelao', titulo: 'A loja ainda não pôs itens', texto: 'Peça o que precisa escrevendo.', pequeno: true, acoes: botao({ rotulo: 'Escrever o que preciso', acao: 'outro-item', tipo: 'secundario' }) })}
    ${porCategoria.length ? botao({ rotulo: 'Pedir algo que não está na lista', acao: 'outro-item', tipo: 'texto', icone: 'lapis' }) : ''}
    ${linhas ? acaoPrincipal(botao({ rotulo: `Ver carrinho (${linhas} ${linhas === 1 ? 'item' : 'itens'})`, href: `#${rotaDoCarrinho(loja.id)}`, icone: 'sacolaDeCompras', largo: true, dados: { 'ver-carrinho': String(linhas) } })) : ''}
  </div>`;
}

// ───────────────────────── carrinhos ─────────────────────────

/** 'loja-carrinho': os carrinhos de cada loja. */
export async function renderCarrinhos(ctx) {
  const lista = servico.carrinhos();
  if (lista.length === 1) {
    ctx.irNoLugar ? ctx.irNoLugar(rotaDoCarrinho(lista[0].lojaId)) : ctx.ir(rotaDoCarrinho(lista[0].lojaId));
    return undefined;
  }
  const lojas = await servico.lojas();
  if (!lista.length) return vazio({ icone: 'sacolaDeCompras', titulo: 'Nenhum carrinho', texto: 'Escolha uma loja e ponha os itens.', acoes: botao({ rotulo: 'Ver as lojas perto', href: `#${ROTA_DAS_LOJAS}` }) });
  return html`<div class="pilha mkt">
    <ul class="mkt-lojas">${lista.map(({ lojaId, carrinho }) => {
    const loja = lojas.find((l) => l.id === lojaId) || { id: lojaId, nome: 'Loja' };
    return html`<li><a class="mkt-loja" href="#${rotaDoCarrinho(lojaId)}">${marcaDaLoja(loja)}<span class="mkt-loja-texto"><strong>${loja.nome}</strong><span class="mudo pequeno">${carrinho.linhas.length} ${carrinho.linhas.length === 1 ? 'item' : 'itens'}</span></span>${icone('avancar')}</a></li>`;
  })}</ul>
  </div>`;
}

/** 'loja-carrinho-<loja>': o carrinho de uma loja e o "Pedir orçamento no WhatsApp". */
export async function renderCarrinho(ctx, lojaId) {
  const [loja, onde] = await Promise.all([servico.loja(lojaId), lugarInicial()]);
  if (!loja) return vazio({ icone: 'sacolaDeCompras', titulo: 'Loja não encontrada', acoes: botao({ rotulo: 'Ver as lojas perto', href: `#${ROTA_DAS_LOJAS}` }) });
  ctx.titulo(`Carrinho: ${loja.nome}`);
  const c = servico.carrinho(loja.id);
  if (!c.linhas.length) {
    return vazio({ icone: 'sacolaDeCompras', titulo: 'O carrinho está vazio', texto: 'Ponha os itens na página da loja.', acoes: botao({ rotulo: 'Voltar para a loja', href: `#${rotaDaLoja(loja.id)}` }) });
  }
  const entregaLocal = regras.entregaNoLocal(loja, onde);
  const podeEntregar = Boolean(loja.entrega);
  const tipo = !podeEntregar ? 'retirar' : (!loja.retira ? 'entregar' : c.entrega);
  const lugar = onde ? { bairro: onde.bairro, cidade: onde.cidade, uf: onde.uf } : {};
  const mensagem = regras.mensagemParaLoja({ linhas: c.linhas, obs: c.obs, entrega: tipo, onde: lugar });
  const link = linkDoWhatsApp(loja, mensagem);
  const chave = (l) => l.item || regras.simples(l.nome);
  ctx.acoes({
    qtd: (el) => {
      const l = c.linhas.find((x) => chave(x) === el.dataset.chave);
      if (!l) return;
      servico.porNoCarrinho(loja.id, l, Number(String(el.value).replace(',', '.')) || 0);
      ctx.atualizar();
    },
    tirar: (el) => {
      const l = c.linhas.find((x) => chave(x) === el.dataset.chave);
      if (l) servico.porNoCarrinho(loja.id, l, 0);
      ctx.atualizar();
    },
    obs: (el) => {
      servico.mudarCarrinho(loja.id, { obs: el.value });
      ctx.atualizar();
    },
    entrega: (el) => {
      servico.mudarCarrinho(loja.id, { entrega: el.value });
      ctx.atualizar();
    },
    'mudar-lugar': async () => {
      if (await mudarLugar(onde)) ctx.atualizar();
    },
    pedir: async () => {
      if (tipo === 'entregar' && !(onde && onde.cidade)) {
        aviso('Diga o bairro e a cidade da entrega (ou escolha "Vou retirar").', { tipo: 'erro' });
        return;
      }
      const pedido = await servico.criarPedido(ctx.conta ? ctx.conta.id : null, loja, 'loja', {
        linhas: c.linhas, obs: c.obs, entrega: tipo, onde: lugar, mensagem, obra: c.obra || null,
        sub: (loja.categorias || []).map(regras.nomeDaCategoria).join(', '),
      });
      await abrirWhatsApp(loja, mensagem);
      servico.esvaziarCarrinho(loja.id);
      ctx.ir(rotaDoPedido(pedido.id));
    },
  });
  return html`<div class="pilha mkt" data-carrinho="${loja.id}">
    <p class="lado">${marcaDaLoja(loja)}<span><strong>${loja.nome}</strong>${loja.exemplo ? html` ${seloExemplo()}` : ''}<br><span class="mudo pequeno">${regras.distancia(onde, loja).texto}</span></span></p>
    <ul class="mkt-itens" data-linhas="${c.linhas.length}">${c.linhas.map((l) => html`<li class="mkt-item">
      <span class="mkt-item-texto"><strong>${l.nome}</strong><span class="mudo pequeno">em ${l.unidade}</span></span>
      <label class="mkt-qtd"><span class="so-leitor">Quantidade de ${l.nome}</span><input class="entrada" type="number" inputmode="decimal" min="0" step="any" value="${String(l.quantidade)}" data-mudou="qtd" data-chave="${chave(l)}"></label>
      <button class="botao-icone" type="button" data-acao="tirar" data-chave="${chave(l)}" aria-label="Tirar ${l.nome}">${icone('lixeira')}</button>
    </li>`)}</ul>
    ${botao({ rotulo: 'Pôr mais itens', href: `#${rotaDaLoja(loja.id)}`, tipo: 'texto', icone: 'mais' })}
    <div class="campo"><label class="campo-rotulo" for="mkt-obs">Observação para a loja</label><textarea class="entrada" id="mkt-obs" rows="2" maxlength="300" data-mudou="obs" placeholder="Ex.: pode ser de outra marca; preciso até sexta">${c.obs}</textarea></div>
    <fieldset class="mkt-entrega-escolha" data-tipo="${tipo}">
      <legend>Como você quer receber?</legend>
      ${podeEntregar ? html`<label class="campo campo-marca"><input type="radio" name="entrega" value="entregar" data-mudou="entrega"${tipo === 'entregar' ? cru(' checked') : ''}><span>Entregar${onde && onde.cidade ? ` no ${onde.bairro ? `bairro ${onde.bairro}, ` : ''}${onde.cidade}` : ''}<br><span class="mudo pequeno">${entregaLocal.texto} · ${regras.textoDaTaxa(loja)}</span></span></label>` : html`<p class="mudo pequeno">Esta loja não entrega: só retirada.</p>`}
      ${loja.retira ? html`<label class="campo campo-marca"><input type="radio" name="entrega" value="retirar" data-mudou="entrega"${tipo === 'retirar' ? cru(' checked') : ''}><span>Vou retirar na loja</span></label>` : ''}
    </fieldset>
    ${tipo === 'entregar' ? html`<p class="lado pequeno"><span class="mudo">Na mensagem vai só o bairro e a cidade. O endereço completo você passa no WhatsApp.</span>${botao({ rotulo: 'Mudar bairro', acao: 'mudar-lugar', tipo: 'texto' })}</p>` : ''}
    <details class="recolhe" data-previa><summary>Ver a mensagem que vai para a loja</summary><pre class="mkt-mensagem recolhe-corpo" data-mensagem-pronta>${mensagem}</pre></details>
    ${acaoPrincipal(html`<button class="botao botao-primario botao-largo" type="button" data-acao="pedir" data-whatsapp-link="${link}">${icone('balao')}<span>Pedir orçamento no WhatsApp</span></button>
      <p class="mudo pequeno">A loja responde com o preço e o prazo. O pagamento é direto com a loja.</p>`)}
  </div>`;
}

// ───────────────────────── "Comprar esta lista" ─────────────────────────

const FONTES = Object.freeze({ orcamento: 'Orçamento da obra', lista: 'Lista de material', mes: 'Material do mês', compras: 'Pedidos de material em aberto' });

/** 'loja-lista-<obra>-<fonte>': escolher a loja e encher o carrinho dela com a lista da obra (sem preço). */
export async function renderLista(ctx, obraId, fonte) {
  if (!Object.hasOwn(FONTES, fonte)) return vazio({ icone: 'caderneta', titulo: 'Lista não encontrada', acoes: botao({ rotulo: 'Ver as lojas perto', href: `#${ROTA_DAS_LOJAS}` }) });
  const perm = await permissoes.contexto(obraId).catch(() => null);
  if (!perm || !perm.obra || !perm.atuante) return vazio({ icone: 'caderneta', titulo: 'Obra não encontrada', texto: 'Abra a obra e tente de novo.' });
  const obra = perm.obra;
  if (emEstimativa(obra)) {
    return vazio({ icone: 'placaDeObra', titulo: DEPOIS_DE_INICIAR.titulo, texto: DEPOIS_DE_INICIAR.texto, acoes: botao({ rotulo: DEPOIS_DE_INICIAR.voltar, href: `#obra-${obra.id}`, icone: 'placaDeObra' }) });
  }
  const { linhasDaFonte } = await import('../loja/cliente.js');
  const [linhas, todas, onde] = await Promise.all([linhasDaFonte(obraId, fonte), servico.lojas(), lugarInicial()]);
  ctx.titulo(`Pedir: ${FONTES[fonte]}`);
  if (!linhas.length) return vazio({ icone: 'caderneta', titulo: 'Nada para pedir nesta lista', texto: 'Quando a obra tiver material na lista, ele aparece aqui.', acoes: botao({ rotulo: 'Ver as lojas perto', href: `#${ROTA_DAS_LOJAS}`, tipo: 'secundario' }) });
  const emOrdem = regras.lojasEmOrdem(todas, { onde, agora: agoraLocal() });
  ctx.acoes({
    escolher: (el) => {
      const loja = todas.find((l) => l.id === el.dataset.loja);
      if (!loja) return;
      servico.encherCarrinho(loja.id, linhas.map((l) => ({ nome: l.descricao, unidade: l.unidade, quantidade: l.quantidade })), obraId);
      ctx.ir(rotaDoCarrinho(loja.id));
    },
    'mudar-lugar': async () => {
      if (await mudarLugar(onde)) ctx.atualizar();
    },
  });
  return html`<div class="pilha mkt" data-comprar-lista="${fonte}">
    <p>Da obra <strong>${obra.nome || 'sem nome'}</strong>: ${linhas.length} ${linhas.length === 1 ? 'material' : 'materiais'}. Escolha a loja: a lista vai inteira para o carrinho dela, sem preço, e você pede o orçamento no WhatsApp.</p>
    <details class="recolhe"><summary>Ver a lista</summary><ul class="recolhe-corpo mkt-lista-obra">${linhas.map((l) => html`<li class="pequeno">${regras.quantidadeTexto(l.quantidade)} ${regras.unidadeNoPlural(l.unidade, l.quantidade)} · ${l.descricao}</li>`)}</ul></details>
    ${barraDoLugar(onde)}
    <ul class="mkt-lojas">${emOrdem.map((x) => html`<li class="mkt-loja mkt-loja-escolha">
      ${marcaDaLoja(x.loja)}
      <span class="mkt-loja-texto"><span class="mkt-loja-nome"><strong>${x.loja.nome}</strong>${x.loja.exemplo ? seloExemplo() : ''}</span>
      <span class="pequeno">${x.dist.texto ? `${x.dist.texto} · ` : ''}${x.entrega.texto}</span>
      ${botao({ rotulo: 'Pedir a lista nesta loja', acao: 'escolher', dados: { loja: x.loja.id }, tipo: 'secundario' })}</span>
    </li>`)}</ul>
  </div>`;
}
