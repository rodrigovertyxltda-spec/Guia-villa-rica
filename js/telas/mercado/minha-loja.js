// "Sou loja" (pedido do dono, 19/12/2026): o cadastro da loja (nome, categorias, cidade, bairro, localização opcional,
// WhatsApp da loja, horário de cada dia, entrega por raio, bairros ou cidade toda, prazo, retira e taxa em texto), os
// itens SEM PREÇO (com os itens comuns de obra para pôr com um toque) e os pedidos de orçamento que chegaram, com a
// resposta da loja (preço de cada item, taxa, prazo, formas de pagamento e validade) e as etapas da loja ("Saiu para
// entrega" / "Pronto para retirar"). O pagamento é combinado direto com o cliente, fora do app.
// Sem servidor, o pedido só chega aqui quando o cliente pediu NESTE aparelho (para testar); com o servidor, chega de
// qualquer aparelho (docs/loja-servidor.md). Vários vendedores: o WhatsApp da loja é um número só (o WhatsApp Business
// aberto nos aparelhos dos vendedores); a divisão entre vendedores fica com o servidor.

import * as servico from '../../servicos/mercado.js';
import * as regras from '../../nucleo/mercado.js';
import * as whatsapp from '../../whatsapp.js';
import {
  html, botao, vazio, nota, secao, campo, aviso, lista, acaoPrincipal, icone, cru, lerDinheiro, escolherArquivo, reduzirImagem, confirmar,
} from '../../ui.js';
import { ESTADOS } from '../comunidade/cidades.js';
import { rotaDaLoja, etiquetaDaSituacao, linhaDoTempo, respostaDaLojaHtml, recadoDoPagamento, seloExemplo } from './comum.js';

export const ROTA_SOU_LOJA = 'sou-loja';
export const ROTA_CADASTRO = 'sou-loja-cadastro';
export const ROTA_ITENS = 'sou-loja-estoque';
export const rotaDaResposta = (id) => `sou-loja-orcamento-${id}`;

const NOMES_DOS_DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const PRAZOS = ['hoje', '1 dia', '1 a 2 dias', '2 a 3 dias', 'até 5 dias', 'a combinar'];

/** 'sou-loja': a loja, os itens e os pedidos que chegaram. */
export async function renderSouLoja(ctx) {
  const loja = servico.minhaLoja();
  if (!loja) {
    return html`<div class="pilha mkt" data-sou-loja="sem-cadastro">
      ${vazio({ icone: 'balcaoDaLoja', titulo: 'Ponha a sua loja no app', texto: 'Quem está perto vê a sua loja, monta o pedido e manda direto no WhatsApp da loja. Sem preço no app: você responde com o orçamento.', acoes: acaoPrincipal(botao({ rotulo: 'Cadastrar a loja', href: `#${ROTA_CADASTRO}`, icone: 'avancar' })) })}
      ${nota({ tipo: 'info', texto: 'Use o WhatsApp da loja (por exemplo o WhatsApp Business aberto no celular de cada vendedor): todos veem o pedido e quem estiver livre responde.' })}
    </div>`;
  }
  const pedidos = await servico.pedidosRecebidos('loja', loja.id);
  ctx.observar([servico.COLECAO_PEDIDOS]);
  const abertos = pedidos.filter(regras.emAberto);
  return html`<div class="pilha mkt" data-sou-loja="${loja.id}">
    <section class="mkt-cabeca">
      <span class="mkt-logo mkt-logo-letras" aria-hidden="true">${loja.nome.slice(0, 2).toUpperCase()}</span>
      <div class="mkt-cabeca-texto"><h2>${loja.nome}</h2><p class="mudo pequeno">${[loja.bairro, `${loja.cidade} - ${loja.uf}`].filter(Boolean).join(', ')}</p>
      <p class="pequeno">WhatsApp: ${loja.whatsapp ? `+${loja.whatsapp.slice(0, 2)} ${loja.whatsapp.slice(2, 4)} ${loja.whatsapp.slice(4)}` : '—'}</p></div>
    </section>
    ${secao(`Pedidos de orçamento${abertos.length ? ` (${abertos.length} em aberto)` : ''}`, pedidos.length ? lista(pedidos.map((p) => ({
      titulo: `${(p.linhas || []).length} ${(p.linhas || []).length === 1 ? 'item' : 'itens'} · ${p.entrega === 'retirar' ? 'vai retirar' : `entrega ${p.onde && p.onde.bairro ? `no ${p.onde.bairro}` : ''}`}`,
      sub: (regras.SITUACOES_DO_PEDIDO[p.situacao] || {}).espera || '',
      selos: etiquetaDaSituacao(p),
      icone: 'caixaComEtiqueta',
      href: `#${rotaDaResposta(p.id)}`,
      dados: { 'pedido-recebido': p.id },
    }))) : html`<p class="mudo pequeno" data-sem-pedidos>Nenhum pedido ainda. Eles chegam no WhatsApp da loja e aparecem aqui.</p>`)}
    ${secao('A loja', html`<div class="pilha-p">
      <p class="pequeno">${(loja.categorias || []).map(regras.nomeDaCategoria).join(' · ')}</p>
      <p class="pequeno">Entrega: ${regras.textoDaArea(loja)} · ${loja.prazo} · ${regras.textoDaTaxa(loja)}${loja.retira ? ' · retira na loja' : ''}</p>
      ${regras.linhasDoHorario(loja.horario).map((l) => html`<p class="mudo pequeno">${l}</p>`)}
      ${botao({ rotulo: 'Editar cadastro', href: `#${ROTA_CADASTRO}`, tipo: 'secundario', icone: 'lapis' })}
      ${botao({ rotulo: `Itens da loja (${(loja.itens || []).length})`, href: `#${ROTA_ITENS}`, tipo: 'secundario', icone: 'caixaDePapelao' })}
      ${botao({ rotulo: 'Ver como o cliente vê', href: `#${rotaDaLoja(loja.id)}`, tipo: 'texto', icone: 'olho' })}
    </div>`)}
    ${nota({ tipo: 'info', texto: 'Sem o servidor, só os pedidos feitos neste aparelho aparecem aqui (para testar). O WhatsApp da loja recebe todos.' })}
  </div>`;
}

function marcado(v) {
  return v ? cru(' checked') : '';
}

/** 'sou-loja-cadastro'. */
export async function renderCadastro(ctx) {
  const l = servico.minhaLoja() || { categorias: [], horario: [null, ['07:00', '18:00'], ['07:00', '18:00'], ['07:00', '18:00'], ['07:00', '18:00'], ['07:00', '18:00'], ['07:00', '12:00']], retira: true, entrega: { raioKm: 10, bairros: [], cidadeToda: false }, prazo: '1 dia', taxa: 'a combinar', uf: 'GO' };
  const e = l.entrega || null;
  let erros = {};
  const desenhar = (valores) => {
    const v = valores || {};
    ctx.mostrar(html`<form class="pilha mkt" data-acao="salvar" novalidate data-cadastro-loja>
      ${campo({ rotulo: 'Nome da loja', nome: 'nome', valor: v.nome ?? l.nome ?? '', erro: erros.nome })}
      <fieldset class="mkt-marcas"><legend>O que a loja vende</legend>
        ${regras.CATEGORIAS_DE_LOJA.map((c) => html`<label class="campo campo-marca"><input type="checkbox" name="cat_${c.id}"${marcado((v.categorias || l.categorias || []).includes(c.id))}><span>${c.nome} <span class="mudo pequeno">(${c.sub})</span></span></label>`)}
        ${erros.categorias ? html`<p class="campo-erro">${erros.categorias}</p>` : ''}
      </fieldset>
      ${campo({ rotulo: 'WhatsApp da loja', nome: 'whatsapp', tipo: 'tel', modo: 'tel', valor: v.whatsapp ?? (l.whatsapp ? l.whatsapp.slice(2) : ''), exemplo: '(62) 90000-0000', erro: erros.whatsapp, dica: 'O pedido do cliente cai aqui. Dica: o WhatsApp Business da loja, aberto no celular dos vendedores.' })}
      ${campo({ rotulo: 'Cidade', nome: 'cidade', valor: v.cidade ?? l.cidade ?? '', erro: erros.cidade })}
      ${campo({ rotulo: 'Estado', nome: 'uf', tipo: 'select', valor: v.uf ?? l.uf ?? 'GO', opcoes: ESTADOS.map(([uf, nome]) => ({ valor: uf, rotulo: nome })) })}
      ${campo({ rotulo: 'Bairro', nome: 'bairro', valor: v.bairro ?? l.bairro ?? '' })}
      <input type="hidden" name="lat" value="${String(v.lat ?? l.lat ?? '')}"><input type="hidden" name="lng" value="${String(v.lng ?? l.lng ?? '')}">
      <p class="lado pequeno"><span data-loja-gps>${(v.lat ?? l.lat) ? 'Localização da loja guardada.' : 'Sem a localização, a distância usa a cidade.'}</span>${botao({ rotulo: 'Usar a localização da loja', acao: 'gps', tipo: 'texto', icone: 'pino' })}</p>
      <fieldset class="mkt-horario-dias"><legend>Horário</legend>
        ${[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const h = (l.horario || [])[d];
          return html`<div class="mkt-dia"><label class="campo campo-marca"><input type="checkbox" name="aberto_${d}"${marcado(Boolean(h))}><span>${NOMES_DOS_DIAS[d]}</span></label>
          <label><span class="so-leitor">${NOMES_DOS_DIAS[d]}: abre</span><input class="entrada" type="time" name="de_${d}" value="${h ? h[0] : '07:00'}"></label>
          <label><span class="so-leitor">${NOMES_DOS_DIAS[d]}: fecha</span><input class="entrada" type="time" name="ate_${d}" value="${h ? h[1] : '18:00'}"></label></div>`;
        })}
      </fieldset>
      <fieldset class="pilha-p"><legend>Entrega</legend>
        <label class="campo campo-marca"><input type="checkbox" name="entrega"${marcado(Boolean(e))}><span>A loja entrega</span></label>
        ${campo({ rotulo: 'Raio de entrega (km)', nome: 'raioKm', tipo: 'number', modo: 'decimal', valor: e && e.raioKm ? String(e.raioKm) : '', erro: erros.raioKm, dica: 'Até quantos km da loja. Deixe vazio se for por bairro.' })}
        <label class="campo campo-marca"><input type="checkbox" name="cidadeToda"${marcado(e && e.cidadeToda)}><span>Entrega na cidade toda</span></label>
        ${campo({ rotulo: 'Ou só nestes bairros', nome: 'bairros', tipo: 'textarea', linhas: 2, valor: e ? (e.bairros || []).join(', ') : '', exemplo: 'Centro, Jundiaí, Setor Sul' })}
        ${campo({ rotulo: 'Prazo de entrega', nome: 'prazo', tipo: 'select', valor: l.prazo || '1 dia', opcoes: PRAZOS.map((p) => ({ valor: p, rotulo: p })) })}
        ${campo({ rotulo: 'Taxa de entrega', nome: 'taxa', valor: l.taxa || 'a combinar', exemplo: 'a combinar, ou grátis acima de...', dica: 'Escreva do seu jeito. Não precisa pôr valor.' })}
      </fieldset>
      <label class="campo campo-marca"><input type="checkbox" name="retira"${marcado(l.retira !== false)}><span>O cliente pode retirar na loja</span></label>
      ${acaoPrincipal(botao({ rotulo: 'Salvar a loja', envia: true, largo: true }))}
    </form>`);
  };
  ctx.acoes({
    gps: async (el) => {
      const form = el.closest('form');
      const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
      if (!geo) {
        aviso('Este aparelho não dá a localização.', { tipo: 'erro' });
        return;
      }
      await new Promise((resolver) => geo.getCurrentPosition((p) => {
        form.elements.lat.value = String(Math.round(p.coords.latitude * 10000) / 10000);
        form.elements.lng.value = String(Math.round(p.coords.longitude * 10000) / 10000);
        form.querySelector('[data-loja-gps]').textContent = 'Localização da loja guardada.';
        resolver();
      }, () => {
        aviso('Não deu para pegar a localização. Use a cidade e o bairro.', { tipo: 'erro' });
        resolver();
      }, { timeout: 15000 }));
    },
    salvar: (_f, _e, v) => {
      const bruto = {
        ...v,
        categorias: regras.CATEGORIAS_DE_LOJA.filter((c) => v[`cat_${c.id}`]).map((c) => c.id),
        horario: [0, 1, 2, 3, 4, 5, 6].map((d) => (v[`aberto_${d}`] ? [v[`de_${d}`], v[`ate_${d}`]] : null)),
        entrega: v.entrega === true, cidadeToda: v.cidadeToda === true, retira: v.retira === true,
      };
      const r = regras.validarCadastroDaLoja(bruto, whatsapp.numeroDoLink);
      if (!r.ok) {
        erros = r.erros;
        desenhar({ ...v, categorias: bruto.categorias });
        aviso('Confira o que está marcado em vermelho.', { tipo: 'erro' });
        return;
      }
      const tinha = servico.minhaLoja();
      servico.salvarMinhaLoja(r.loja);
      aviso('Loja salva.', { tipo: 'ok' });
      ctx.ir(tinha && (tinha.itens || []).length ? ROTA_SOU_LOJA : ROTA_ITENS);
    },
  });
  desenhar(null);
  return undefined;
}

async function fotoEmTexto(arquivo) {
  const pequena = await reduzirImagem(arquivo, { maximo: 240, qualidade: 0.7 });
  return new Promise((resolver) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(String(leitor.result || ''));
    leitor.onerror = () => resolver('');
    leitor.readAsDataURL(pequena);
  });
}

/** 'sou-loja-estoque': os itens da loja, sem preço. */
export async function renderItens(ctx) {
  const loja = servico.minhaLoja();
  if (!loja) return vazio({ icone: 'balcaoDaLoja', titulo: 'Cadastre a loja primeiro', acoes: botao({ rotulo: 'Cadastrar a loja', href: `#${ROTA_CADASTRO}` }) });
  const itens = loja.itens || [];
  const tem = new Set(itens.map((i) => regras.simples(i.nome)));
  const comuns = regras.ITENS_COMUNS.filter((i) => !tem.has(regras.simples(i.nome)));
  let foto = null;
  ctx.acoes({
    comum: (el) => {
      const i = regras.ITENS_COMUNS[Number(el.dataset.i)];
      if (i) servico.porItensNaMinhaLoja([i]);
      ctx.atualizar();
    },
    'todos-comuns': () => {
      const n = servico.porItensNaMinhaLoja(comuns);
      aviso(`${n} itens postos.`, { tipo: 'ok' });
      ctx.atualizar();
    },
    tirar: async (el) => {
      servico.tirarItemDaMinhaLoja(el.dataset.item);
      ctx.atualizar();
    },
    foto: async (el) => {
      const a = await escolherArquivo({ aceita: 'image/*' });
      if (!a) return;
      foto = await fotoEmTexto(a);
      el.querySelector('span').textContent = foto ? 'Foto escolhida' : 'Pôr foto (opcional)';
    },
    novo: (form, _e, v) => {
      const r = regras.validarItemDaLoja({ ...v, foto });
      if (!r.ok) {
        aviso(r.erro, { tipo: 'erro' });
        return;
      }
      servico.porItensNaMinhaLoja([r.item]);
      foto = null;
      form.reset();
      ctx.atualizar();
    },
  });
  return html`<div class="pilha mkt" data-itens-da-loja="${itens.length}">
    <p class="mudo">Só o nome e a unidade, sem preço. O cliente monta o pedido e você responde com o orçamento no WhatsApp.</p>
    <form class="pilha-p cartao mkt-novo-item" data-acao="novo" novalidate>
      ${campo({ rotulo: 'Item', nome: 'nome', exemplo: 'Ex.: Cimento CP II 50 kg' })}
      <div class="grade-2">
        ${campo({ rotulo: 'Unidade', nome: 'unidade', exemplo: 'saco, m³, un' })}
        ${campo({ rotulo: 'Tipo', nome: 'categoria', tipo: 'select', valor: '', opcoes: [{ valor: '', rotulo: 'O app escolhe' }, ...regras.CATEGORIAS_DE_LOJA.map((c) => ({ valor: c.id, rotulo: c.nome }))] })}
      </div>
      ${campo({ rotulo: 'Observação (opcional)', nome: 'obs', exemplo: 'Ex.: marca X ou Y' })}
      <div class="lado">${botao({ rotulo: 'Pôr foto (opcional)', acao: 'foto', tipo: 'texto', icone: 'camera' })}${botao({ rotulo: 'Pôr na lista', envia: true, icone: 'mais' })}</div>
    </form>
    ${comuns.length ? secao('Itens comuns de obra', html`<div class="pilha-p"><p class="mudo pequeno">Toque para pôr na lista.</p><div class="mkt-chips">${comuns.map((i) => html`<button class="chip mkt-chip" type="button" data-acao="comum" data-i="${String(regras.ITENS_COMUNS.indexOf(i))}">${icone('mais')}${i.nome}</button>`)}</div>
      ${botao({ rotulo: 'Pôr todos', acao: 'todos-comuns', tipo: 'texto' })}</div>`) : ''}
    ${secao(`Na lista (${itens.length})`, itens.length ? html`<ul class="mkt-itens">${itens.map((i) => html`<li class="mkt-item">
      ${i.foto ? html`<img class="mkt-item-foto" src="${i.foto}" alt="" width="48" height="48">` : ''}
      <span class="mkt-item-texto"><strong>${i.nome}</strong><span class="mudo pequeno">${i.unidade} · ${regras.nomeDaCategoria(i.categoria)}${i.obs ? ` · ${i.obs}` : ''}</span></span>
      <button class="botao-icone" type="button" data-acao="tirar" data-item="${i.id}" aria-label="Tirar ${i.nome}">${icone('lixeira')}</button>
    </li>`)}</ul>` : html`<p class="mudo pequeno">Nenhum item ainda.</p>`)}
    ${botao({ rotulo: 'Pronto', href: `#${ROTA_SOU_LOJA}`, largo: true })}
  </div>`;
}

/** 'sou-loja-orcamento-<id>': o pedido que chegou, a resposta da loja e as etapas da loja. */
export async function renderResposta(ctx, id) {
  const loja = servico.minhaLoja();
  const p = await servico.pedido(id);
  if (!loja || !p || p.tipo !== 'loja' || p.ref !== loja.id) return vazio({ icone: 'caixaComEtiqueta', titulo: 'Pedido não encontrado', acoes: botao({ rotulo: 'Voltar para a loja', href: `#${ROTA_SOU_LOJA}` }) });
  ctx.observar([servico.COLECAO_PEDIDOS]);
  const pode = regras.acoesPossiveis(p, 'vendedor');
  const agir = async (acao, extra = {}) => {
    const r = await servico.agir(p.id, acao, { quem: 'vendedor', ...extra });
    if (r.erro) {
      aviso('O pedido mudou. Veja de novo.', { tipo: 'erro' });
      ctx.atualizar();
      return;
    }
    aviso('Pronto.', { tipo: 'ok' });
    ctx.atualizar();
  };
  ctx.acoes({
    responder: (_f, _e, v) => {
      const r = regras.validarRespostaDaLoja(p, {
        precos: (p.linhas || []).map((_, i) => (String(v[`p${i}`] || '').trim() ? lerDinheiro(v[`p${i}`]) ?? -1 : null)),
        taxa: String(v.taxa || '').trim() ? lerDinheiro(v.taxa) ?? -1 : 0,
        prazo: v.prazo, validade: v.validade, obs: v.obs,
        formas: regras.FORMAS_DE_PAGAR.filter((f, i) => v[`f${i}`]),
      });
      if (!r.ok) {
        aviso(Object.values(r.erros)[0], { tipo: 'erro' });
        return;
      }
      return agir('responder', { resposta: r.resposta });
    },
    vendedor: async (el) => {
      const acao = el.dataset.faz;
      if (acao === 'nao-atende' && !(await confirmar({ titulo: 'Não vai atender este pedido?', texto: 'O cliente vê que a loja não vai atender.', sim: 'Não vou atender', perigo: true }))) return;
      await agir(acao);
    },
  });
  return html`<div class="pilha mkt" data-resposta-da-loja="${p.id}" data-situacao-do-pedido="${p.situacao}">
    <p class="lado">${etiquetaDaSituacao(p)}${p.exemplo ? seloExemplo() : ''}</p>
    ${secao('O que o cliente pediu', html`<div class="pilha-p">
      <ul class="mkt-lista-obra">${(p.linhas || []).map((l) => html`<li>${regras.quantidadeTexto(l.quantidade)} ${regras.unidadeNoPlural(l.unidade, l.quantidade)} · ${l.nome}</li>`)}</ul>
      <p class="pequeno">${p.entrega === 'retirar' ? 'Vai retirar na loja.' : `Entrega: ${[p.onde && p.onde.bairro, p.onde && p.onde.cidade].filter(Boolean).join(', ') || 'combinar'}.`}</p>
      ${p.obs ? html`<p class="pequeno">Observação: ${p.obs}</p>` : ''}
      ${p.ajustePedido ? html`<p class="pequeno"><strong>Pediu ajuste:</strong> ${p.ajustePedido}</p>` : ''}
    </div>`)}
    ${pode.includes('responder') ? html`<form class="pilha cartao" data-acao="responder" novalidate data-form-resposta>
      <h3>Mandar o orçamento</h3>
      ${(p.linhas || []).map((l, i) => campo({ rotulo: `${l.nome} (${regras.quantidadeTexto(l.quantidade)} ${regras.unidadeNoPlural(l.unidade, l.quantidade)}): preço de 1 ${l.unidade}`, nome: `p${i}`, modo: 'decimal', exemplo: 'R$ 0,00 (vazio se não tem)' }))}
      ${p.entrega === 'retirar' ? '' : campo({ rotulo: 'Taxa de entrega (R$)', nome: 'taxa', modo: 'decimal', exemplo: 'vazio = grátis' })}
      ${campo({ rotulo: 'Prazo', nome: 'prazo', valor: loja.prazo || '' })}
      <fieldset class="mkt-marcas"><legend>Formas de pagamento que a loja aceita</legend>${regras.FORMAS_DE_PAGAR.map((f, i) => html`<label class="campo campo-marca"><input type="checkbox" name="f${i}"${marcado(i < 2)}><span>${f}</span></label>`)}</fieldset>
      ${campo({ rotulo: 'O orçamento vale por', nome: 'validade', valor: '7 dias' })}
      ${campo({ rotulo: 'Recado (opcional)', nome: 'obs', tipo: 'textarea', linhas: 2 })}
      ${botao({ rotulo: 'Mandar o orçamento', envia: true, largo: true })}
    </form>` : ''}
    ${p.resposta ? secao('O orçamento que a loja mandou', respostaDaLojaHtml(p)) : ''}
    ${p.pagamento ? html`<p class="pequeno" data-pagamento-combinado>Pagamento: <strong>${p.pagamento.forma}</strong>${p.pagamento.pago ? ' · o cliente disse que já pagou' : ''}</p>` : ''}
    ${pode.filter((a) => a !== 'responder').length ? html`<div class="pilha-p">${pode.filter((a) => a !== 'responder').map((a) => botao({ rotulo: regras.ACOES_DO_PEDIDO[a].nome, acao: 'vendedor', dados: { faz: a }, tipo: a === 'nao-atende' ? 'texto' : 'primario', largo: true }))}</div>` : ''}
    ${recadoDoPagamento('loja')}
    ${secao('Linha do tempo', linhaDoTempo(p))}
  </div>`;
}
