// Enxoval da casa (pedido do dono, 12/12/2026: "enxoval sugerido" com a "quantidade de pessoal"): a tela
// 'obra-<id>-enxoval'. Pergunta quantas pessoas moram na casa (adultos e crianças; já vem preenchido com o que o app
// sabe), os quartos e banheiros (da obra) e o padrão, e mostra a lista por cômodo, com a quantidade, a conta de cada
// item, o preço de referência, de exemplo, e o total. A pessoa marca "Já tenho" ou "Comprei", tira, põe de volta,
// muda a quantidade e acrescenta item; manda a lista em texto ou baixa em PDF. Com a Loja do app ligada, cada item tem
// "Ver na Loja" (a busca da Loja já com o nome do item).
// Guardado neste aparelho, na coleção 'enxovais' (um documento por casa): entra no backup e não vai para o servidor.
// Só o titular da obra (o enxoval é da família, não da equipe). As contas ficam em js/nucleo/enxoval.js.

import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import { parteLigada } from '../../instalacao.js';
import { entregarArquivo, mostrarParaCopiar } from '../../compartilhar.js';
import { novoPdf } from '../../pdf.js';
import {
  html, botao, cartao, nota, campo, secao, selo, etiqueta, vazio, aviso, perguntar, folha, dinheiro, linhaValor, maisOpcoes,
  lerDinheiro,
} from '../../ui.js';
import {
  montarEnxoval, escolhasLimpas, oQueAObraSabe, textoDoEnxoval, resumoDaCasa, idDoExtra, AVISO_DO_PRECO,
  NOMES_DOS_PADROES, NOMES_DAS_FAIXAS, PADROES_DO_ENXOVAL, LIMITES, TAMANHO_DO_NOME, MAXIMO_DE_EXTRAS, MAXIMO_POR_ITEM,
} from '../../nucleo/enxoval.js';

export const COLECAO_DO_ENXOVAL = 'enxovais';

export function rotaDoEnxoval(obraId) {
  return `obra-${obraId}-enxoval`;
}

let base = null;

/** dados/enxoval.json, lido uma vez. */
export function baseDoEnxoval() {
  if (!base) {
    base = fetch(new URL('../../../dados/enxoval.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error('não deu para ler dados/enxoval.json');
        return r.json();
      })
      .catch((erro) => {
        base = null;
        throw erro;
      });
  }
  return base;
}

/** O id do documento do enxoval: a casa da obra (o enxoval é da casa). */
export function idDoEnxoval(obra) {
  return String((obra && (obra.casa || obra.id)) || '');
}

/** As escolhas guardadas, no formato do núcleo (null quando a pessoa ainda não respondeu). */
function escolhasDoDoc(doc) {
  if (!doc || doc.removido) return null;
  return escolhasLimpas({ ...doc, casa: doc.comodos });
}

function docDasEscolhas(obra, e) {
  return {
    id: idDoEnxoval(obra),
    obraDeOrigem: obra.id,
    pessoas: e.pessoas,
    comodos: e.casa,
    padrao: e.padrao,
    tirados: e.tirados,
    situacao: e.situacao,
    quantidades: e.quantidades,
    extras: e.extras,
  };
}

async function guardar(obra, e) {
  await dados.gravar(COLECAO_DO_ENXOVAL, docDasEscolhas(obra, escolhasLimpas(e)));
}

/** A Loja do app está ligada aqui? (a mesma conta do "Comprar esta lista"; nunca em "ver como") */
function lojaLigada() {
  return parteLigada('loja') && !sessao.emVerComo();
}

const ROTULO_DA_SITUACAO = Object.freeze({ tenho: 'já tenho', comprei: 'comprei' });

function linhaDoItem(l, comLoja) {
  const preco = l.subtotal === null ? 'sem preço' : dinheiro(l.subtotal);
  const cada = l.precoUnitario === null ? '' : `${dinheiro(l.precoUnitario)} cada`;
  const faixa = l.faixa ? `faixa de exemplo ${dinheiro(l.faixa.economico)} a ${dinheiro(l.faixa.alto)}` : '';
  return html`<li class="enx-item" data-item="${l.id}" data-situacao="${l.situacao}"${l.opcional ? html` data-opcional` : ''}>
    <div class="enx-item-topo">
      <button class="enx-qtd" type="button" data-acao="mudar-quantidade" data-id="${l.id}" aria-label="Mudar a quantidade de ${l.nome}: ${l.quantidade}">${l.quantidade}×</button>
      <span class="enx-nome">${l.nome}${l.opcional ? html` ${etiqueta('opcional')}` : ''}${l.situacao !== 'falta' ? html` ${etiqueta(ROTULO_DA_SITUACAO[l.situacao], 'ok')}` : ''}</span>
      <span class="enx-preco dinheiro" data-subtotal>${preco}</span>
    </div>
    <p class="enx-regra mudo pequeno">${l.regra}${cada ? html` · <span class="enx-junto">${cada}</span>` : ''}${faixa ? html` · <span class="enx-junto">${faixa}</span>` : ''}${l.detalhe ? html`<br>${l.detalhe}` : ''}</p>
    <div class="enx-acoes">
      <button class="enx-marca" type="button" data-acao="marcar" data-id="${l.id}" data-como="tenho" aria-pressed="${l.situacao === 'tenho' ? 'true' : 'false'}">Já tenho</button>
      <button class="enx-marca" type="button" data-acao="marcar" data-id="${l.id}" data-como="comprei" aria-pressed="${l.situacao === 'comprei' ? 'true' : 'false'}">Comprei</button>
      <button class="enx-marca enx-tirar" type="button" data-acao="tirar" data-id="${l.id}">Tirar</button>
      ${comLoja ? html`<button class="enx-marca enx-loja" type="button" data-acao="ver-na-loja" data-nome="${l.nome}">Ver na Loja</button>` : ''}
    </div>
  </li>`;
}

function blocoDaSecao(s, comLoja) {
  const soma = s.itens.filter((l) => !l.opcional && typeof l.subtotal === 'number').reduce((t, l) => t + l.subtotal, 0);
  return html`<div class="enx-secao" data-secao="${s.chave}">
    ${secao(s.nome, html`<ul class="enx-itens">${s.itens.map((l) => linhaDoItem(l, comLoja))}</ul>`, html`<span class="mudo pequeno dinheiro" data-soma-da-secao>${dinheiro(soma)}</span>`)}
  </div>`;
}

function formularioDaCasa(e, sabe, primeira) {
  const opcoes = PADROES_DO_ENXOVAL.map((p) => ({ valor: p, rotulo: `${NOMES_DOS_PADROES[p]} (faixa ${NOMES_DAS_FAIXAS[p]})` }));
  const veioDaObra = [sabe.quartos || sabe.banheiros ? 'quartos e banheiros da obra' : '', sabe.pessoas ? 'pessoas da frase da obra' : ''].filter(Boolean);
  const corpo = html`<form class="pilha-p enx-form" data-acao="guardar-casa" novalidate>
    <div class="enx-campos">
      ${campo({ rotulo: 'Adultos', nome: 'adultos', tipo: 'number', modo: 'numeric', valor: e.pessoas.adultos })}
      ${campo({ rotulo: 'Crianças', nome: 'criancas', tipo: 'number', modo: 'numeric', valor: e.pessoas.criancas })}
      ${campo({ rotulo: 'Quartos', nome: 'quartos', tipo: 'number', modo: 'numeric', valor: e.casa.quartos })}
      ${campo({ rotulo: 'Banheiros', nome: 'banheiros', tipo: 'number', modo: 'numeric', valor: e.casa.banheiros })}
    </div>
    ${campo({ rotulo: 'Padrão', nome: 'padrao', tipo: 'select', valor: e.padrao, opcoes })}
    ${veioDaObra.length && primeira ? html`<p class="mudo pequeno" data-preenchido>Já preenchido com ${veioDaObra.join(' e ')}. Confira.</p>` : ''}
    ${botao({ rotulo: primeira ? 'Ver o enxoval sugerido' : 'Atualizar o enxoval', envia: true, largo: true, icone: 'certo' })}
  </form>`;
  if (primeira) return cartao({ titulo: 'Quantas pessoas vão morar na casa?', sub: 'A lista sai pelas pessoas e pelos cômodos.', icone: 'camaArrumada', conteudo: corpo });
  return html`<details class="recolhe enx-mudar" data-mudar-casa><summary><span class="forte">Mudar as pessoas, a casa ou o padrão</span></summary><div class="recolhe-corpo">${corpo}</div></details>`;
}

function cartaoDoTotal(m) {
  const t = m.totais;
  return cartao({
    titulo: 'Total estimado',
    sub: `${resumoDaCasa(m)} · padrão ${NOMES_DOS_PADROES[m.padrao].toLowerCase()}`,
    selos: selo('exemplo'),
    conteudo: html`<div class="pilha-p" data-total-do-enxoval>
      ${linhaValor('Total estimado', html`<span class="dinheiro" data-total="estimado">${dinheiro(t.estimado)}</span>`)}
      ${linhaValor('Falta comprar', html`<span class="dinheiro" data-total="falta">${dinheiro(t.falta)}</span>`)}
      ${t.comprado ? linhaValor('Já comprado', html`<span class="dinheiro" data-total="comprado">${dinheiro(t.comprado)}</span>`) : ''}
      ${t.opcionais ? linhaValor('Opcionais, fora do total', html`<span class="dinheiro" data-total="opcionais">${dinheiro(t.opcionais)}</span>`) : ''}
      <p class="mudo pequeno" data-por-padrao>No econômico, <span class="enx-junto">${dinheiro(t.porPadrao.economico)}</span>; no médio, <span class="enx-junto">${dinheiro(t.porPadrao.medio)}</span>; no alto, <span class="enx-junto">${dinheiro(t.porPadrao.alto)}</span>.</p>
      <p class="mudo pequeno" data-contagem>${m.contagem.itens} ${m.contagem.itens === 1 ? 'item' : 'itens'} · ${m.contagem.tenho} já ${m.contagem.tenho === 1 ? 'tem' : 'têm'} · ${m.contagem.comprei} ${m.contagem.comprei === 1 ? 'comprado' : 'comprados'}.</p>
    </div>`,
  });
}

function listaDosTirados(m) {
  if (!m.tirados.length) return '';
  return maisOpcoes(html`<div class="pilha-p" data-tirados="${m.tirados.length}">
    <p class="forte">Itens que você tirou</p>
    <ul class="enx-itens">${m.tirados.map((l) => html`<li class="enx-item enx-tirado" data-tirado="${l.id}">
      <div class="enx-item-topo"><span class="enx-nome">${l.nome}</span>${botao({ rotulo: 'Pôr de volta', acao: 'por-de-volta', tipo: 'texto', dados: { id: l.id } })}</div>
    </li>`)}</ul>
  </div>`, { rotulo: `Tirados (${m.tirados.length})` });
}

/** Manda o texto: o compartilhar do aparelho quando tem; senão (ou se falhar), o texto para copiar. */
async function mandarTexto(texto) {
  const nav = globalThis.navigator;
  let pode = false;
  try {
    pode = Boolean(nav) && typeof nav.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare({ text: texto }));
  } catch {
    pode = false;
  }
  if (pode) {
    try {
      await nav.share({ title: 'Enxoval da casa', text: texto });
      return;
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return;
    }
  }
  mostrarParaCopiar({ titulo: 'Mandar a lista', explica: 'Copie a lista e mande pelo WhatsApp ou cole onde quiser.', texto });
}

/** O PDF da lista: por cômodo, com a quantidade, o preço de exemplo e a marca de "já tenho"/"comprei". */
export async function pdfDoEnxoval(m, obra) {
  const pdf = await novoPdf({ titulo: 'Enxoval da casa', exemplo: true, obra: obra && obra.nome ? obra.nome : '', subtitulo: resumoDaCasa(m), simulado: sessao.emVerComo() });
  pdf.selo('preço de exemplo');
  pdf.texto(`${resumoDaCasa(m)} · padrão ${NOMES_DOS_PADROES[m.padrao].toLowerCase()}`, { forte: true });
  pdf.texto(AVISO_DO_PRECO, { mudo: true, tamanho: 9 });
  for (const s of m.secoes) {
    pdf.titulo(s.nome);
    pdf.tabela(
      [{ titulo: 'Item', largura: 5 }, { titulo: 'Qtd.', largura: 1, alinhar: 'direita' }, { titulo: 'Situação', largura: 2 }, { titulo: 'Valor (exemplo)', largura: 2, alinhar: 'direita' }],
      s.itens.map((l) => [`${l.nome}${l.opcional ? ' (opcional)' : ''}`, String(l.quantidade), l.situacao === 'falta' ? 'falta' : ROTULO_DA_SITUACAO[l.situacao], l.subtotal === null ? 'sem preço' : dinheiro(l.subtotal)]),
    );
  }
  pdf.titulo('Total');
  pdf.linha('Total estimado', dinheiro(m.totais.estimado));
  pdf.linha('Falta comprar', dinheiro(m.totais.falta));
  if (m.totais.comprado) pdf.linha('Já comprado', dinheiro(m.totais.comprado));
  if (m.totais.opcionais) pdf.linha('Opcionais, fora do total', dinheiro(m.totais.opcionais));
  return pdf.finalizar();
}

function folhaDoExtra(secoes) {
  const opcoes = [...secoes.map((s) => ({ valor: s.chave, rotulo: s.nome })), { valor: 'outros', rotulo: 'Outros itens' }];
  return new Promise((resolver) => {
    const f = folha({
      titulo: 'Acrescentar item',
      conteudo: html`<form class="pilha" data-acao="acrescentar" novalidate>
        ${campo({ rotulo: 'O que é', nome: 'nome', maximo: TAMANHO_DO_NOME, exemplo: 'ventilador de teto' })}
        ${campo({ rotulo: 'Onde', nome: 'secao', tipo: 'select', valor: 'outros', opcoes })}
        ${campo({ rotulo: 'Quantidade', nome: 'quantidade', tipo: 'number', modo: 'numeric', valor: 1 })}
        ${campo({ rotulo: 'Preço de uma unidade (opcional)', nome: 'preco', modo: 'decimal', exemplo: '150,00' })}
        <p class="campo-erro" data-erro hidden>Escreva o que é.</p>
        <div class="folha-acoes">
          ${botao({ rotulo: 'Acrescentar', envia: true, largo: true, icone: 'mais' })}
          ${botao({ rotulo: 'Voltar', acao: 'desistir', tipo: 'secundario', largo: true })}
        </div>
      </form>`,
      acoes: {
        acrescentar: (form, _e, v) => {
          const nome = String(v.nome || '').trim();
          if (!nome) {
            form.querySelector('[data-erro]').hidden = false;
            return;
          }
          const preco = v.preco ? lerDinheiro(v.preco) : null;
          f.fechar({ nome, secao: v.secao, quantidade: Number(v.quantidade) || 1, preco: Number.isInteger(preco) ? preco : null });
        },
        desistir: () => f.fechar(null),
      },
    });
    f.fechada.then((r) => resolver(r || null));
  });
}

export async function renderEnxoval(ctx) {
  ctx.observar([COLECAO_DO_ENXOVAL]);
  const obra = ctx.obra;
  if (!(ctx.atuante && ctx.atuante.titular === true) || sessao.emVerComo()) {
    ctx.mostrar(vazio({ icone: 'camaArrumada', titulo: 'O enxoval é do titular da obra', texto: 'Quem é dono da casa monta o enxoval neste aparelho.', acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${obra.id}`, tipo: 'secundario' }) }));
    return;
  }
  let dadosDaBase;
  try {
    dadosDaBase = await baseDoEnxoval();
  } catch {
    ctx.mostrar(vazio({ icone: 'camaArrumada', titulo: 'Não deu para abrir a lista agora', texto: 'Confira a internet e tente de novo.', acoes: botao({ rotulo: 'Tentar de novo', acao: 'tentar', tipo: 'secundario' }) }));
    ctx.acoes({ tentar: () => ctx.atualizar() });
    return;
  }
  const id = idDoEnxoval(obra);
  const doc = id ? await dados.ler(COLECAO_DO_ENXOVAL, id) : null;
  const guardadas = escolhasDoDoc(doc);
  const sabe = oQueAObraSabe(obra);
  const escolhas = guardadas || escolhasLimpas({ pessoas: sabe.pessoas || undefined, casa: sabe.casa, padrao: sabe.padrao });
  const primeira = !guardadas;
  const comLoja = lojaLigada();
  const m = montarEnxoval(dadosDaBase, escolhas);
  const atual = async () => escolhasDoDoc(await dados.ler(COLECAO_DO_ENXOVAL, id)) || escolhas;

  ctx.acoes({
    'guardar-casa': async (_form, _e, v) => {
      const antes = await atual();
      await guardar(obra, {
        ...antes,
        pessoas: { adultos: v.adultos, criancas: v.criancas },
        casa: { quartos: v.quartos, banheiros: v.banheiros },
        padrao: v.padrao,
      });
      aviso(primeira ? 'Pronto: o enxoval sugerido está aqui embaixo.' : 'Enxoval atualizado.', { tipo: 'ok' });
    },
    marcar: async (el) => {
      const e = await atual();
      const item = el.dataset.id;
      const como = el.dataset.como;
      const situacao = { ...e.situacao };
      if (situacao[item] === como) delete situacao[item];
      else situacao[item] = como;
      await guardar(obra, { ...e, situacao });
    },
    tirar: async (el) => {
      const e = await atual();
      await guardar(obra, { ...e, tirados: [...e.tirados, el.dataset.id] });
      aviso('Item tirado da lista. Ele fica em "Tirados", no fim da tela.', { tipo: 'ok' });
    },
    'por-de-volta': async (el) => {
      const e = await atual();
      await guardar(obra, { ...e, tirados: e.tirados.filter((x) => x !== el.dataset.id) });
    },
    'mudar-quantidade': async (el) => {
      const item = el.dataset.id;
      const linha = m.secoes.flatMap((s) => s.itens).find((l) => l.id === item);
      if (!linha) return;
      const resposta = await perguntar({ titulo: linha.nome, rotulo: 'Quantidade', tipo: 'number', modo: 'numeric', valor: String(linha.quantidade), dica: `A sugestão é ${linha.sugerida}. De 1 a ${MAXIMO_POR_ITEM}.`, sim: 'Guardar' });
      if (resposta === null) return;
      const q = Math.round(Number(String(resposta).replace(',', '.')));
      if (!Number.isInteger(q) || q < 1 || q > MAXIMO_POR_ITEM) {
        aviso(`Use um número de 1 a ${MAXIMO_POR_ITEM}.`, { tipo: 'erro' });
        return;
      }
      const e = await atual();
      if (linha.extra) {
        await guardar(obra, { ...e, extras: e.extras.map((x) => (x.id === item ? { ...x, quantidade: q } : x)) });
        return;
      }
      const quantidades = { ...e.quantidades };
      if (q === linha.sugerida) delete quantidades[item];
      else quantidades[item] = q;
      await guardar(obra, { ...e, quantidades });
    },
    acrescentar: async () => {
      const e = await atual();
      if (e.extras.length >= MAXIMO_DE_EXTRAS) {
        aviso(`A lista aceita até ${MAXIMO_DE_EXTRAS} itens acrescentados.`, { tipo: 'erro' });
        return;
      }
      const novo = await folhaDoExtra(dadosDaBase.secoes || []);
      if (!novo) return;
      await guardar(obra, { ...e, extras: [...e.extras, { id: idDoExtra(), ...novo }] });
      aviso('Item acrescentado.', { tipo: 'ok' });
    },
    'ver-na-loja': async (el) => {
      if (!lojaLigada()) return;
      const { buscarPelaBarra } = await import('../loja.js');
      buscarPelaBarra(String(el.dataset.nome || ''));
      ctx.ir('loja');
    },
    'mandar-texto': () => mandarTexto(textoDoEnxoval(m)),
    'baixar-pdf': async () => {
      const arquivo = await pdfDoEnxoval(m, obra);
      await entregarArquivo({ blob: arquivo.blob, nome: 'enxoval-da-casa.pdf', titulo: 'Enxoval da casa', texto: 'Enxoval da casa (preços de exemplo)' });
    },
  });

  if (primeira) {
    ctx.mostrar(html`<div class="pilha vida enxoval" data-enxoval="${id}" data-enxoval-primeira>
      <p class="explica">Uma lista do que costuma faltar na casa nova: banheiro, cozinha, quartos, sala, área de serviço, luz, eletrodomésticos e cama, mesa e banho. Cada item diz como a quantidade foi contada.</p>
      ${formularioDaCasa(escolhas, sabe.sabe, true)}
      ${nota({ tipo: 'info', texto: `${AVISO_DO_PRECO} A lista fica só neste aparelho (e no backup).` })}
    </div>`);
    return;
  }

  ctx.mostrar(html`<div class="pilha vida enxoval" data-enxoval="${id}">
    ${cartaoDoTotal(m)}
    ${nota({ tipo: 'info', texto: AVISO_DO_PRECO })}
    ${formularioDaCasa(escolhas, sabe.sabe, false)}
    <div class="vida-botoes enx-mandar" data-mandar-enxoval>
      ${botao({ rotulo: 'Mandar a lista', acao: 'mandar-texto', tipo: 'secundario', icone: 'compartilhar' })}
      ${botao({ rotulo: 'Baixar em PDF', acao: 'baixar-pdf', tipo: 'secundario', icone: 'baixar' })}
    </div>
    ${m.secoes.map((s) => blocoDaSecao(s, comLoja))}
    ${botao({ rotulo: 'Acrescentar item', acao: 'acrescentar', tipo: 'secundario', icone: 'mais', largo: true })}
    ${listaDosTirados(m)}
    <p class="mudo pequeno">A lista fica só neste aparelho (e no backup). Não vai para o servidor.</p>
  </div>`);
}
