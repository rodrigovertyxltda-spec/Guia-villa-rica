// A Loja do app, o lado da loja ("Sou loja"): cadastro curto, estoque (um por um, colando a lista, edição rápida e
// "acabou"), pedidos recebidos (confirmar, mudar a quantidade, recusar, separar, saiu para entrega ou pronto para
// retirar, entregue) e o extrato de repasses (venda, comissão, a receber), tudo em DEMONSTRAÇÃO.
// O endereço da entrega só aparece no pedido desta loja.

import * as servico from '../../servicos/loja.js';
import * as regras from '../../nucleo/loja.js';
import { UFS } from '../../nucleo/modelo.js';
import { html, botao, vazio, secao, lista, campo, aviso, confirmar, numero, cartao, nota, escolherArquivo, reduzirImagem, icone } from '../../ui.js';
import {
  ROTAS, base, preco, recadoDaDemonstracao, etiquetaDaSituacao, linhaDoTempo, itensDoPedido, contasDoPedido, rotaDoRecebido,
  formularioDoAjuste, quantidadesDoAjuste, valorInteiro, TEXTO_DO_MOTIVO,
} from './comum.js';
import { cabecaDoPainel, lojaDoPainelSeLigado, linhaDoPedidoNoPainel, acaoDoPasso, entradaDoLojista } from './painel.js';

// O filtro do estoque (busca e categoria) fica entre um desenho e outro da tela.
let filtroDoEstoque = { texto: '', grupo: '' };

function contaDe(ctx) {
  return ctx.conta ? ctx.conta.id : null;
}

// Quem está na tela: no modo painel do lojista (#painel-loja), a loja piloto (dona de mentira, só neste aparelho);
// fora dele, a conta e a loja que ela cadastrou.
async function quem(ctx) {
  const doPainel = await lojaDoPainelSeLigado();
  if (doPainel) return { conta: servico.DONO_DO_PAINEL, minha: doPainel, painel: true };
  const conta = contaDe(ctx);
  return { conta, minha: conta ? servico.minhaLoja(conta) : null, painel: false };
}

function semConta() {
  return vazio({ icone: 'balcaoDaLoja', titulo: 'Entre na sua conta para cadastrar a loja', acoes: botao({ rotulo: 'Entrar', href: '#entrar' }) });
}

function semLoja() {
  return vazio({ icone: 'balcaoDaLoja', titulo: 'Cadastre a loja primeiro', texto: 'Leva um minuto: nome, cidade e o que vende.', acoes: botao({ rotulo: 'Cadastrar minha loja', href: `#${ROTAS.cadastro}` }) });
}

/** 'sou-loja': o resumo da loja (ou o convite para cadastrar). */
export async function renderSouLoja(ctx) {
  const conta = contaDe(ctx);
  if (!conta) return semConta();
  const { config, valor } = await base();
  const minha = servico.minhaLoja(conta);
  if (!minha) {
    return html`<div class="pilha loja" data-sou-loja="">
      ${recadoDaDemonstracao(config)}
      ${vazio({ icone: 'balcaoDaLoja', titulo: 'Venda material e eletrodoméstico pelo app', texto: 'Cadastre a loja, ponha o estoque e receba os pedidos da sua cidade. O cliente paga com Tijolos ou Pix e a loja recebe o repasse.', acoes: botao({ rotulo: 'Cadastrar minha loja', href: `#${ROTAS.cadastro}`, dados: { 'cadastrar-loja': '' } }) })}
      ${entradaDoLojista()}
    </div>`;
  }
  const pedidos = servico.pedidosDaLoja(minha.id);
  const novos = pedidos.filter((p) => p.situacao === 'novo').length;
  const r = await servico.repasses(minha.id);
  return html`<div class="pilha loja" data-sou-loja="${minha.id}">
    ${recadoDaDemonstracao(config)}
    ${cartao({ icone: 'balcaoDaLoja', titulo: minha.nome, sub: `${minha.cidade} - ${minha.uf} · ${minha.categorias.map(regras.nomeDaCategoria).join(', ')}` })}
    ${lista([
      { titulo: 'Estoque', sub: `${(minha.itens || []).length} produto(s)`, icone: 'caderneta', href: `#${ROTAS.estoque}`, dados: { 'ir-estoque': '' } },
      { titulo: 'Pedidos recebidos', sub: novos ? `${novos} novo(s) esperando` : `${pedidos.length} pedido(s)`, icone: 'caixaComEtiqueta', href: `#${ROTAS.recebidos}` },
      { titulo: 'Repasses', sub: `A receber: ${regras.textoDoPreco(r.liberado + r.aguardando, valor)}`, icone: 'cofrinho', href: `#${ROTAS.repasses}` },
      { titulo: 'Cadastro da loja', sub: 'Entrega, frete, pedido mínimo e prazo', icone: 'lapis', href: `#${ROTAS.cadastro}` },
    ])}
  </div>`;
}

/** 'sou-loja-cadastro' */
export async function renderCadastro(ctx) {
  const conta = contaDe(ctx);
  if (!conta) return semConta();
  const { config } = await base();
  const atual = servico.minhaLoja(conta);
  const v = atual || { nome: '', cidade: '', uf: '', categorias: [], entrega: { propria: true, raioKm: config.raioDeEntregaPadraoKm, bairros: [] }, retirada: true, frete: 0, pedidoMinimo: 0, prazoDias: 1 };
  const reais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  ctx.mostrar(html`<div class="pilha loja" data-cadastro-da-loja>
    ${recadoDaDemonstracao(config)}
    <form class="pilha" data-acao="salvar-loja" novalidate>
      ${campo({ nome: 'nome', rotulo: 'Nome da loja', valor: v.nome, maximo: 80 })}
      <div class="lado">
        ${campo({ nome: 'cidade', rotulo: 'Cidade', valor: v.cidade, maximo: 80 })}
        ${campo({ nome: 'uf', rotulo: 'Estado', tipo: 'select', valor: v.uf, opcoes: [{ valor: '', rotulo: 'Escolha' }, ...UFS.map((u) => ({ valor: u, rotulo: u }))] })}
      </div>
      <fieldset class="pilha-p">
        <legend class="campo-rotulo">O que vende</legend>
        ${regras.CATEGORIAS.map((c) => campo({ tipo: 'checkbox', nome: `cat-${c.id}`, rotulo: c.nome, marcado: v.categorias.includes(c.id) }))}
      </fieldset>
      ${campo({ nome: 'entregaPropria', rotulo: 'A loja entrega?', tipo: 'select', valor: v.entrega.propria ? 'sim' : 'nao', opcoes: [{ valor: 'sim', rotulo: 'Sim, entrega própria' }, { valor: 'nao', rotulo: 'Não, só retirada' }] })}
      ${campo({ nome: 'raioKm', rotulo: 'Entrega até quantos km', tipo: 'number', modo: 'decimal', valor: v.entrega.raioKm ?? '', dica: `Sugestão: ${config.raioDeEntregaPadraoKm} km.` })}
      ${campo({ nome: 'bairros', rotulo: 'Ou só nestes bairros (separe com vírgula)', valor: (v.entrega.bairros || []).join(', ') })}
      ${campo({ nome: 'frete', rotulo: 'Frete (R$)', modo: 'decimal', valor: reais(v.frete) })}
      ${campo({ nome: 'pedidoMinimo', rotulo: 'Pedido mínimo (R$)', modo: 'decimal', valor: reais(v.pedidoMinimo) })}
      ${campo({ nome: 'prazoDias', rotulo: 'Prazo de entrega (dias)', tipo: 'number', modo: 'numeric', valor: String(v.prazoDias) })}
      ${campo({ tipo: 'checkbox', nome: 'retirada', rotulo: 'Dá para retirar na loja', marcado: v.retirada !== false })}
      <p class="campo-erro" data-erro-da-loja role="alert" hidden></p>
      ${botao({ rotulo: atual ? 'Salvar' : 'Cadastrar a loja', envia: true, icone: 'certo', largo: true })}
    </form>
  </div>`);
  ctx.acoes({
    'salvar-loja': async (_f, _e, valores) => {
      const r = await servico.salvarLoja(conta, {
        ...valores,
        categorias: regras.CATEGORIAS.filter((c) => valores[`cat-${c.id}`]).map((c) => c.id),
        retirada: valores.retirada === true,
      });
      if (!r.ok) {
        const erro = ctx.raiz.querySelector('[data-erro-da-loja]');
        erro.textContent = Object.values(r.erros).join(' ');
        erro.hidden = false;
        return;
      }
      aviso(atual ? 'Cadastro salvo.' : 'Loja cadastrada. Agora ponha o estoque.', { tipo: 'ok' });
      ctx.ir(atual ? ROTAS.souLoja : ROTAS.estoque);
    },
  });
  return undefined;
}

/** 'sou-loja-estoque' */
export async function renderEstoque(ctx) {
  const { conta, minha, painel } = await quem(ctx);
  if (!conta) return semConta();
  const { config, valor } = await base();
  if (!minha) return semLoja();
  let foto = null;
  const itens = minha.itens || [];
  const reais = (c) => (c / 100).toFixed(2).replace('.', ',');
  // Os grupos do filtro: as seções da loja (loja piloto) ou as categorias do app.
  const secoes = Array.isArray(minha.secoes) && minha.secoes.length ? minha.secoes : null;
  const grupoDe = (i) => (secoes ? i.secao : i.categoria) || '';
  const grupos = (secoes || regras.CATEGORIAS).filter((g) => itens.some((i) => grupoDe(i) === g.id));
  const nomeDoGrupo = (i) => ((secoes || []).find((g) => g.id === i.secao) || {}).nome || regras.nomeDaCategoria(i.categoria);
  ctx.mostrar(html`<div class="pilha loja" data-estoque="${itens.length}">
    ${painel ? cabecaDoPainel(minha, 'estoque') : ''}
    ${recadoDaDemonstracao(config)}
    ${itens.length > 1 ? html`<div class="loja-filtro-do-estoque" data-filtro-do-estoque>
      ${campo({ nome: 'busca-estoque', rotulo: 'Procurar no estoque', valor: filtroDoEstoque.texto, exemplo: 'cimento, tinta, fio…' })}
      ${campo({ nome: 'grupo-estoque', rotulo: 'Categoria', tipo: 'select', valor: filtroDoEstoque.grupo, opcoes: [{ valor: '', rotulo: 'Todas' }, ...grupos.map((g) => ({ valor: g.id, rotulo: g.nome }))] })}
      <p class="mudo pequeno" data-contagem-do-estoque aria-live="polite"></p>
    </div>` : ''}
    ${botao({ rotulo: 'Colar uma lista de produtos', href: `#${ROTAS.importar}`, tipo: 'secundario', icone: 'copiar', largo: true, dados: { 'colar-lista': '' } })}
    <details class="recolhe">
      <summary>Pôr um produto</summary>
      <form class="pilha recolhe-corpo" data-acao="por-item" novalidate>
        ${campo({ nome: 'nome', rotulo: 'Produto', maximo: 120 })}
        <div class="lado">
          ${campo({ nome: 'unidade', rotulo: 'Unidade', exemplo: 'saco, un, m' })}
          ${campo({ nome: 'preco', rotulo: 'Preço (R$)', modo: 'decimal' })}
        </div>
        ${campo({ nome: 'quantidade', rotulo: 'Quantidade em estoque', tipo: 'number', modo: 'decimal' })}
        ${campo({ nome: 'categoria', rotulo: 'Categoria', tipo: 'select', valor: '', opcoes: [{ valor: '', rotulo: 'Pelo nome' }, ...regras.CATEGORIAS.map((c) => ({ valor: c.id, rotulo: c.nome }))] })}
        ${campo({ nome: 'garantia', rotulo: 'Garantia (se tiver)', maximo: 200, exemplo: 'Ex.: 1 ano' })}
        ${botao({ rotulo: 'Pôr foto (se quiser)', acao: 'foto', tipo: 'texto', icone: 'camera' })}
        <p class="campo-erro" data-erro-do-item role="alert" hidden></p>
        ${botao({ rotulo: 'Pôr no estoque', envia: true, tipo: 'secundario', largo: true })}
      </form>
    </details>
    ${itens.length ? html`<ul class="loja-estoque">${itens.map((i) => html`<li class="loja-item-do-estoque${i.desligado ? ' loja-item-desligado' : ''}" data-item-do-estoque="${i.id}" data-busca="${regras.normalizarTexto(i.nome)}" data-grupo="${grupoDe(i)}">
      <p><strong>${i.nome}</strong> <span class="mudo pequeno">${i.unidade} · ${nomeDoGrupo(i)} · ${preco(i.preco, valor)}</span>${i.acabou ? html` <span data-acabou>${' '}acabou</span>` : ''}${i.desligado ? html` <span class="loja-fora" data-fora-da-vitrine>fora da vitrine</span>` : ''}${!i.acabou && regras.estoqueBaixo(i) ? html` <span class="loja-baixo" data-estoque-baixo-item>estoque baixo</span>` : ''}</p>
      <p class="mudo pequeno loja-estoque-tem">Tem ${numero(i.quantidade || 0)} ${i.unidade}</p>
      <div class="loja-estoque-acoes">
        ${botao({ rotulo: i.acabou ? 'Voltou ao estoque' : 'Acabou', acao: 'acabou', tipo: 'secundario', dados: { item: i.id, acabou: i.acabou ? 'nao' : 'sim' } })}
        ${botao({ rotulo: i.desligado ? 'Pôr na vitrine' : 'Tirar da vitrine', acao: 'vitrine', tipo: 'secundario', dados: { item: i.id, ligar: i.desligado ? 'sim' : 'nao' } })}
      </div>
      <details class="recolhe loja-estoque-mudar">
        <summary>Mudar preço e estoque</summary>
        <div class="pilha-p recolhe-corpo">
          <form class="lado loja-edicao-rapida" data-acao="mudar-item" data-item="${i.id}" novalidate>
            ${campo({ nome: 'preco', rotulo: 'Preço (R$)', modo: 'decimal', valor: reais(i.preco) })}
            ${campo({ nome: 'quantidade', rotulo: 'Estoque', tipo: 'number', modo: 'decimal', valor: String(i.quantidade) })}
            ${botao({ rotulo: 'Salvar', envia: true, tipo: 'secundario' })}
          </form>
          ${botao({ rotulo: 'Apagar produto', acao: 'tirar', tipo: 'perigo', icone: 'lixeira', largo: true, dados: { item: i.id } })}
        </div>
      </details>
    </li>`)}</ul>` : nota({ tipo: 'info', texto: 'Nenhum produto ainda. Cole a lista ou ponha um por um.' })}
  </div>`);
  // Busca e categoria: escondem as linhas na hora, sem desenhar de novo (e ficam para o próximo desenho).
  const filtrar = () => {
    const busca = ctx.raiz.querySelector('input[name="busca-estoque"]');
    const grupo = ctx.raiz.querySelector('select[name="grupo-estoque"]');
    if (!busca || !grupo) return;
    filtroDoEstoque = { texto: busca.value, grupo: grupo.value };
    const palavras = regras.normalizarTexto(busca.value).split(' ').filter(Boolean);
    let vistos = 0;
    for (const li of ctx.raiz.querySelectorAll('[data-item-do-estoque]')) {
      const mostra = (!grupo.value || li.dataset.grupo === grupo.value) && palavras.every((p) => li.dataset.busca.includes(p));
      li.hidden = !mostra;
      if (mostra) vistos += 1;
    }
    const contagem = ctx.raiz.querySelector('[data-contagem-do-estoque]');
    if (contagem) contagem.textContent = vistos === itens.length ? `${itens.length} produto(s)` : `${vistos} de ${itens.length} produto(s)`;
  };
  const busca = ctx.raiz.querySelector('input[name="busca-estoque"]');
  if (busca) {
    busca.addEventListener('input', filtrar);
    ctx.raiz.querySelector('select[name="grupo-estoque"]').addEventListener('change', filtrar);
    filtrar();
  }
  ctx.acoes({
    vitrine: (el) => {
      servico.ligarItem(conta, el.dataset.item, el.dataset.ligar === 'sim');
      aviso(el.dataset.ligar === 'sim' ? 'O produto voltou para a vitrine.' : 'Tirado da vitrine: o cliente não vê, o estoque guarda.', { tipo: 'ok' });
      ctx.atualizar();
    },
    foto: async () => {
      const arquivo = await escolherArquivo({ aceita: 'image/*' });
      if (!arquivo) return;
      const pequena = await reduzirImagem(arquivo, { maximo: 240, qualidade: 0.7 });
      foto = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(null); r.readAsDataURL(pequena); });
      aviso(foto ? 'Foto escolhida.' : 'Não deu para ler a foto.', { tipo: foto ? 'ok' : 'erro' });
    },
    'por-item': (_f, _e, v) => {
      const r = regras.validarItem({ ...v, categoria: v.categoria || undefined, foto });
      if (!r.ok) {
        const erro = ctx.raiz.querySelector('[data-erro-do-item]');
        erro.textContent = r.erros.join(' ');
        erro.hidden = false;
        return;
      }
      servico.porNoEstoque(conta, [r.item]);
      aviso('Produto no estoque.', { tipo: 'ok' });
      ctx.atualizar();
    },
    'mudar-item': (form, _e, v) => {
      const r = servico.mudarItem(conta, form.dataset.item, { preco: v.preco, quantidade: v.quantidade, acabou: Number(String(v.quantidade).replace(',', '.')) === 0 });
      aviso(r.ok ? 'Salvo.' : r.erro, { tipo: r.ok ? 'ok' : 'erro' });
      if (r.ok) ctx.atualizar();
    },
    acabou: (el) => {
      const item = itens.find((i) => i.id === el.dataset.item);
      const voltou = el.dataset.acabou === 'nao';
      servico.mudarItem(conta, el.dataset.item, { acabou: !voltou, quantidade: voltou && item && !(item.quantidade > 0) ? 1 : item.quantidade });
      ctx.atualizar();
    },
    tirar: async (el) => {
      if (!(await confirmar({ titulo: 'Apagar este produto?', texto: 'Ele sai do estoque e da vitrine. Para só esconder, use "Tirar da vitrine".', sim: 'Apagar', nao: 'Voltar', perigo: true }))) return;
      servico.tirarItem(conta, el.dataset.item);
      ctx.atualizar();
    },
  });
  return undefined;
}

/** 'sou-loja-importar': colar a lista do estoque. */
export async function renderImportar(ctx) {
  const { conta, minha, painel } = await quem(ctx);
  if (!conta) return semConta();
  const { config, valor } = await base();
  if (!minha) return semLoja();
  let lidos = null;
  ctx.mostrar(html`<div class="pilha loja" data-importar-estoque>
    ${painel ? cabecaDoPainel(minha, 'estoque') : ''}
    ${recadoDaDemonstracao(config)}
    <p class="mudo">Uma linha por produto: <strong>nome; unidade; preço; quantidade</strong>. Dá para pôr a categoria no fim.</p>
    <p class="mudo pequeno">Ex.: cimento 50kg; saco; 38,90; 120</p>
    <form class="pilha" data-acao="ler-lista" novalidate>
      ${campo({ nome: 'texto', rotulo: 'A lista', tipo: 'textarea', linhas: 8, maximo: 100000 })}
      ${botao({ rotulo: 'Ler a lista', envia: true, tipo: 'secundario', largo: true })}
    </form>
    <div data-parte="previa"></div>
  </div>`);
  const previa = () => ctx.raiz.querySelector('[data-parte="previa"]');
  ctx.acoes({
    'ler-lista': (_f, _e, v) => {
      lidos = regras.importarEstoque(v.texto);
      previa().innerHTML = html`<div class="pilha" data-lidos="${lidos.itens.length}" data-erros="${lidos.erros.length}">
        ${lidos.itens.length ? secao(`${lidos.itens.length} produto(s) lidos`, lista(lidos.itens.map((i) => ({ titulo: i.nome, sub: `${i.unidade} · ${regras.nomeDaCategoria(i.categoria)} · estoque ${numero(i.quantidade)}`, lado: regras.textoDoPreco(i.preco, valor) })))) : ''}
        ${lidos.erros.length ? secao('Não deu para ler', lista(lidos.erros.map((e) => ({ titulo: `Linha ${e.linha}: ${e.texto}`, sub: e.motivo })))) : ''}
        ${lidos.itens.length ? botao({ rotulo: 'Pôr no estoque', acao: 'confirmar-lista', icone: 'certo', largo: true }) : ''}
      </div>`.toString();
    },
    'confirmar-lista': () => {
      if (!lidos || !lidos.itens.length) return;
      servico.porNoEstoque(conta, lidos.itens);
      aviso(`${lidos.itens.length} produto(s) no estoque.`, { tipo: 'ok' });
      ctx.ir(ROTAS.estoque);
    },
  });
  return undefined;
}

/** 'sou-loja-pedidos': os pedidos recebidos. */
export async function renderRecebidos(ctx) {
  const { conta, minha, painel } = await quem(ctx);
  if (!conta) return semConta();
  const { config, valor } = await base();
  if (!minha) return semLoja();
  const pedidos = servico.pedidosDaLoja(minha.id);
  if (painel) {
    // No painel: os pedidos com a situação e o botão do próximo passo, os que esperam a loja primeiro.
    const ordem = { novo: 0, ajustado: 0, confirmado: 1, separando: 2, saiu: 3, pronto: 3, entregue: 4 };
    const emOrdem = [...pedidos].sort((a, b) => (ordem[a.situacao] ?? 9) - (ordem[b.situacao] ?? 9));
    ctx.mostrar(html`<div class="pilha loja painel" data-pedidos-recebidos="${pedidos.length}">
      ${cabecaDoPainel(minha, 'pedidos')}
      ${recadoDaDemonstracao(config)}
      ${pedidos.length ? html`<ul class="painel-pedidos">${emOrdem.map((p) => linhaDoPedidoNoPainel(p, valor))}</ul>` : html`<p class="mudo">Nenhum pedido ainda.</p>`}
    </div>`);
    ctx.acoes({ passo: acaoDoPasso(ctx) });
    return undefined;
  }
  return html`<div class="pilha loja" data-pedidos-recebidos="${pedidos.length}">
    ${recadoDaDemonstracao(config)}
    ${pedidos.length ? lista(pedidos.map((p) => ({
      titulo: `${p.itens.length} produto(s) · ${p.entrega.tipo === 'entrega' ? 'entrega' : 'retirada'}`,
      sub: regras.NOMES_DAS_SITUACOES[p.situacao],
      lado: regras.textoDoPreco(regras.totalDoPedido(p), valor),
      icone: 'caixaComEtiqueta',
      href: `#${rotaDoRecebido(p.id)}`,
      dados: { recebido: p.id },
    }))) : vazio({ icone: 'caixaComEtiqueta', titulo: 'Nenhum pedido ainda', texto: 'Os pedidos dos clientes da sua cidade aparecem aqui.', acoes: botao({ rotulo: 'Ver o estoque', href: `#${ROTAS.estoque}`, tipo: 'secundario' }) })}
  </div>`;
}

/** 'sou-loja-pedido-<id>': um pedido recebido, com as ações da loja. */
export async function renderRecebido(ctx, id) {
  const { conta, minha, painel } = await quem(ctx);
  if (!conta) return semConta();
  const { config, valor } = await base();
  const pedido = servico.pedido(id);
  if (!minha || !pedido || pedido.loja !== minha.id) return vazio({ icone: 'caixaComEtiqueta', titulo: 'Pedido não encontrado', acoes: botao({ rotulo: 'Pedidos recebidos', href: `#${ROTAS.recebidos}` }) });
  const acoes = regras.acoesPossiveis(pedido, 'loja');
  const repasse = regras.repasseDoPedido(pedido, config);
  ctx.mostrar(html`<div class="pilha loja" data-pedido-recebido="${pedido.id}">
    ${painel ? cabecaDoPainel(minha, 'pedidos') : ''}
    ${recadoDaDemonstracao(config)}
    <p>${etiquetaDaSituacao(pedido)}</p>
    ${pedido.problema && pedido.problema.situacao === 'aberto' ? nota({ tipo: 'alerta', titulo: 'O cliente avisou um problema.', texto: `${pedido.problema.texto}${pedido.problema.fotos && pedido.problema.fotos.length ? ` (com ${pedido.problema.fotos.length} foto${pedido.problema.fotos.length === 1 ? '' : 's'})` : ''}` }) : ''}
    ${secao('Itens', itensDoPedido(pedido, valor))}
    ${contasDoPedido(pedido, valor)}
    <p class="mudo pequeno" data-endereco-da-entrega>${pedido.entrega.tipo === 'entrega' ? html`Entregar em: ${pedido.entrega.endereco}` : 'O cliente retira na loja.'}</p>
    <p class="mudo pequeno" data-repasse="${repasse.aReceber}">Repasse: ${regras.textoDoPreco(repasse.aReceber, valor)} (venda ${regras.textoDoPreco(repasse.venda, valor)} menos comissão ${regras.textoDoPreco(repasse.comissao, valor)}) · ${regras.NOMES_DO_REPASSE[repasse.situacao]}.</p>
    ${secao('Andamento', linhaDoTempo(pedido))}
    <div class="pilha-p" data-acoes-da-loja>
      ${acoes.filter((a) => a !== 'ajustar').map((a, i) => botao({ rotulo: regras.NOMES_DAS_ACOES[a], acao: 'loja-faz', dados: { faz: a }, tipo: a === 'recusar' ? 'perigo' : (i === 0 ? 'primario' : 'secundario'), largo: true }))}
      ${acoes.includes('ajustar') ? formularioDoAjuste(pedido) : ''}
    </div>
  </div>`);
  const agir = async (acao, extra = {}) => {
    const r = await servico.agir(pedido.id, acao, { quem: 'loja', ...extra });
    if (!r.ok) {
      aviso(TEXTO_DO_MOTIVO[r.motivo] || 'Não deu certo. Tente de novo.', { tipo: 'erro' });
      return;
    }
    aviso(acao === 'ajustar' ? 'Quantidade nova mandada ao cliente.' : 'Feito.', { tipo: 'ok' });
    ctx.atualizar();
  };
  ctx.acoes({
    'loja-faz': async (el) => {
      if (el.dataset.faz === 'recusar' && !(await confirmar({ titulo: 'Recusar o pedido?', texto: 'Tudo o que o cliente pagou volta para ele.', sim: 'Recusar', nao: 'Voltar', perigo: true }))) return;
      await agir(el.dataset.faz);
    },
    ajustar: (_f, _e, v) => agir('ajustar', { quantidades: quantidadesDoAjuste(pedido, v) }),
  });
  return undefined;
}

/** 'sou-loja-repasses' */
export async function renderRepasses(ctx) {
  const { conta, minha, painel } = await quem(ctx);
  if (!conta) return semConta();
  const { config, valor } = await base();
  if (!minha) return semLoja();
  const r = await servico.repasses(minha.id);
  return html`<div class="pilha loja" data-repasses>
    ${painel ? cabecaDoPainel(minha, 'repasses') : ''}
    ${recadoDaDemonstracao(config)}
    <p class="mudo pequeno">${config.textos && config.textos.dinheiro}</p>
    <div class="pilha-p loja-contas">
      <p class="lado entre"><span class="mudo">Vendas</span><span data-vendas="${r.vendas}">${valorInteiro(r.vendas, valor)}</span></p>
      <p class="lado entre"><span class="mudo">Comissão (${numero(config.comissaoPercentual)}%)</span><span data-comissao="${r.comissao}">${valorInteiro(r.comissao, valor)}</span></p>
      <p class="lado entre"><strong>Liberado</strong><strong data-liberado="${r.liberado}">${valorInteiro(r.liberado, valor)}</strong></p>
      <p class="lado entre"><span class="mudo">Esperando o "Recebi"</span><span data-aguardando="${r.aguardando}">${valorInteiro(r.aguardando, valor)}</span></p>
    </div>
    ${r.linhas.length ? html`<ul class="loja-extrato" data-extrato-da-loja>${r.linhas.map((l) => html`<li><a class="loja-extrato-linha" href="#${rotaDoRecebido(l.pedido.id)}" data-linha-do-extrato="${l.pedido.id}">
      <span class="loja-extrato-conta loja-extrato-total"><strong>A receber</strong><strong data-a-receber="${l.aReceber}">${valorInteiro(l.aReceber, valor)}</strong></span>
      <span class="loja-extrato-conta"><span class="mudo">Venda</span><span>${valorInteiro(l.venda, valor)}</span></span>
      <span class="loja-extrato-conta"><span class="mudo">Comissão</span><span>${valorInteiro(l.comissao, valor)}</span></span>
      <span class="loja-extrato-pe"><span class="mudo pequeno" data-repasse-situacao="${l.situacao}">${regras.NOMES_DO_REPASSE[l.situacao]}</span>${icone('avancar')}</span>
    </a></li>`)}</ul>` : html`<p class="mudo">Nenhuma venda ainda.</p>`}
  </div>`;
}
