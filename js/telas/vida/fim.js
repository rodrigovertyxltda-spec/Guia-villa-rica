// Fim da obra (seção 5.10): fechar (só o titular, com a lista do que está pendente; avisa e não impede), excluir a
// obra sem compra nem pagamento, e o arquivo da obra fechada, só para leitura, com as poucas ações que valem nele:
// anexar a nota que faltava, registrar a confirmação de recebimento que faltava, anexar garantia e gerar de novo o
// material do mês. O titular reabre a obra, e a reabertura fica no histórico.

import * as obras from '../../obras.js';
import * as dados from '../../dados.js';
import {
  html, botao, cartao, lista, nota, secao, aviso, confirmar, etiqueta, selo, vazio, data as dataNaTela, dataHora,
  maisOpcoes, acaoPrincipal,
} from '../../ui.js';
import { cartaoDaPlanilhaFinal } from './planilha.js';
import { abrirFolhaDeGarantia, garantiasDaObra, listaDeGarantias } from './garantias.js';
import { gerarDossieDaObra, blocoDeArquivos, enviarArquivo } from '../fiscal/material.js';
import { modoDoCpf } from '../fiscal/comum.js';
import { rotaDoEnxoval } from './enxoval.js';

const MOSTRAR_POR_GRUPO = 5;

export function rotaDoFim(obraId) {
  return `obra-${obraId}-fim`;
}

export function rotaDoArquivo(obraId) {
  return `obra-${obraId}-arquivo`;
}

/** A tela de obra nova na casa; com a obra de origem (do arquivo), a obra nova herda dela. */
export function rotaDaNovaObraNaCasa(casaId, obraId = null) {
  return obraId ? `casa-${casaId}-nova-obra-de-${obraId}` : `casa-${casaId}-nova-obra`;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Frases curtas de cada grupo de pendências ("1 compra sem nota"). */
export function frasesDasPendencias(p) {
  return [
    p.notas.length ? plural(p.notas.length, 'compra sem nota', 'compras sem nota') : '',
    p.recibos.length ? plural(p.recibos.length, 'pagamento sem recibo', 'pagamentos sem recibo') : '',
    p.pagamentos.length ? plural(p.pagamentos.length, 'pagamento a pagar', 'pagamentos a pagar') : '',
    p.pedidos.length ? plural(p.pedidos.length, 'pedido em aberto', 'pedidos em aberto') : '',
    p.revisoes.length ? plural(p.revisoes.length, 'revisão sem decisão', 'revisões sem decisão') : '',
  ].filter(Boolean);
}

function diaDe(doc, ...campos) {
  for (const c of campos) if (doc && doc[c]) return dataNaTela(doc[c]);
  return '—';
}

/** Lista das pendências, com o caminho para resolver cada uma. Sem valores (quem vê esta lista é o titular). */
function listaDasPendencias(obraId, p, ctx) {
  const grupos = [
    { chave: 'notas', titulo: 'Notas que faltam', itens: p.notas.map((c) => ({ titulo: `Compra de ${diaDe(c, 'data', 'criadoEm')}`, sub: [c.tipo === 'servico' ? 'serviço' : 'material', ctx.pode('verLoja') ? c.lojaNome : ''].filter(Boolean).join(' · '), href: `#obra-${obraId}-compra-${c.id}`, icone: 'documento' })) },
    { chave: 'recibos', titulo: 'Recibos que faltam', itens: p.recibos.map((x) => ({ titulo: `Pagamento de ${diaDe(x, 'pagoEm', 'criadoEm')}`, sub: 'pago, sem a confirmação de recebimento', href: `#obra-${obraId}-equipe-pagamento-${x.id}`, icone: 'pessoa' })) },
    { chave: 'pagamentos', titulo: 'Pagamentos a pagar', itens: p.pagamentos.map((x) => ({ titulo: `Pagamento de ${diaDe(x, 'criadoEm')}`, sub: 'a pagar', href: `#obra-${obraId}-equipe-pagamento-${x.id}`, icone: 'moeda' })) },
    { chave: 'pedidos', titulo: 'Pedidos em aberto', itens: p.pedidos.map((x) => ({ titulo: `Pedido de ${diaDe(x, 'criadoEm')}`, sub: `${plural((x.itens || []).length, 'item', 'itens')} · ${x.situacao === 'cotando' ? 'em cotação' : 'pedido'}`, href: `#obra-${obraId}-pedido-${x.id}`, icone: 'carrinho' })) },
    { chave: 'revisoes', titulo: 'Revisões sem decisão', itens: p.revisoes.map((r) => ({ titulo: `Revisão ${Number.isInteger(r.numero) ? `R${String(r.numero).padStart(2, '0')}` : 'de ajuste'}`, sub: [r.disciplina || '', r.situacao === 'rascunho' ? 'em rascunho' : 'esperando aprovação'].filter(Boolean).join(' · '), href: `#obra-${obraId}-revisao-${r.id}`, icone: 'lapis' })) },
  ].filter((g) => g.itens.length);
  if (!grupos.length) return html`<div data-pendencias="0">${nota({ tipo: 'ok', texto: 'Nada pendente: notas, recibos, pagamentos, pedidos e revisões em dia.' })}</div>`;
  return html`<div class="pilha" data-pendencias="${p.total}">
    ${nota({ tipo: 'alerta', titulo: 'Pendências:', texto: `${frasesDasPendencias(p).join(', ')}. Dá para fechar assim mesmo; o que faltar pode ser resolvido depois, no arquivo, quando for nota, recibo ou garantia.` })}
    ${grupos.map((g) => html`<div data-grupo-pendente="${g.chave}"><h3 class="vida-grupo">${g.titulo} ${etiqueta(String(g.itens.length), 'alerta')}</h3>${lista(g.itens.slice(0, MOSTRAR_POR_GRUPO))}${g.itens.length > MOSTRAR_POR_GRUPO ? html`<p class="mudo pequeno">e mais ${g.itens.length - MOSTRAR_POR_GRUPO}.</p>` : ''}</div>`)}
  </div>`;
}

async function linhasDoHistorico(obraId) {
  const linhas = await obras.historicoDoFim(obraId);
  if (!linhas.length) return '';
  return secao('Histórico do fim da obra', html`<div data-historico-do-fim>${lista(linhas.map((h) => ({
    titulo: `${h.acao.charAt(0).toUpperCase()}${h.acao.slice(1)}`,
    sub: [h.quemNome || 'Alguém da obra', dataHora(h.quando)].join(' · '),
    selos: h.simulado ? selo('simulado') : '',
    icone: /^reabriu/.test(h.acao) ? 'recarregar' : 'cadeado',
  })))}</div>`);
}

function souTitular(ctx) {
  return Boolean(ctx.atuante && ctx.atuante.titular === true && ctx.pode('fecharObra'));
}

// ───────────────────────── para o contador: material do mês e dossiê ─────────────────────────

// O dossiê pronto fica na memória da tela, marcado com a obra, o jeito do CPF e se é simulação (como em
// "Notas e contador"): outra pessoa no "ver como" não envia o arquivo que outra gerou.
let dossiePronto = null;

function chaveDoDossie(ctx) {
  return [ctx.obraId, modoDoCpf(ctx), ctx.verComo ? 'simulado' : 'real'].join('/');
}

function dossieDaTela(ctx) {
  return dossiePronto && dossiePronto.chave === chaveDoDossie(ctx) ? dossiePronto : null;
}

/**
 * Material do mês e dossiê da obra (seção 5.9: "no fim da obra, os meses juntos formam o dossiê da obra para o
 * contador"), no fim da obra e no arquivo. Só para quem vê a parte fiscal e gera o material (titular, consultor e
 * contador). O dossiê sai em PDF e CSV pela parte fiscal (gerarDossieDaObra), com a mesma cobrança de lá.
 */
function secaoDoContador(ctx, obra, { comMaterial = true } = {}) {
  if (!ctx.pode('verFiscal') || !ctx.pode('gerarMaterialMes')) return '';
  const pronto = dossieDaTela(ctx);
  return html`<div data-para-o-contador="${obra.id}">${secao('Para o contador', html`<div class="pilha-p">
    ${lista([
    // No arquivo, o material do mês já tem o botão "Gerar de novo o material do mês" logo acima.
    comMaterial ? { titulo: 'Material do mês', sub: 'Notas, folha e pendências de um mês, em PDF e CSV', icone: 'caixaDePapelao', href: `#obra-${obra.id}-material-do-mes`, dados: { caminho: 'material-do-mes' } } : null,
    { titulo: 'Notas e contador', sub: 'Em nome de quem saem as notas e as compras do mês', icone: 'notaFiscal', href: `#obra-${obra.id}-fiscal`, dados: { caminho: 'fiscal' } },
  ].filter(Boolean))}
    <div class="pilha-p" data-dossie-no-fim>
      <p class="mudo">Dossiê da obra: os meses da obra juntos, em PDF e CSV. Os meses já gerados não gastam de novo.</p>
      ${blocoDeArquivos({ qual: 'dossie', pronto, rotulo: pronto ? 'Gerar o dossiê de novo' : 'Gerar o dossiê da obra' })}
    </div>
  </div>`)}</div>`;
}

function acoesDoContador(ctx) {
  return {
    'gerar-dossie': async (el) => {
      const bloco = el.closest('[data-bloco-de-arquivos]');
      const estado = bloco ? bloco.querySelector('[data-estado-dos-arquivos]') : null;
      if (estado) estado.innerHTML = nota({ tipo: 'info', texto: 'Montando o dossiê…' }).toString();
      let r;
      try {
        r = await gerarDossieDaObra(ctx.obraId);
      } catch (erro) {
        console.error('Erro ao gerar o dossiê:', erro);
        if (estado) estado.innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para gerar o dossiê. Tente de novo.' }).toString();
        return;
      }
      if (!r) {
        if (estado) estado.innerHTML = '';
        return;
      }
      dossiePronto = { chave: chaveDoDossie(ctx), arquivos: r.arquivos };
      if (!bloco || !bloco.isConnected) {
        ctx.atualizar();
        return;
      }
      bloco.outerHTML = blocoDeArquivos({ qual: 'dossie', pronto: dossiePronto, rotulo: 'Gerar o dossiê de novo' }).toString();
      const enviar = ctx.raiz.querySelector('[data-arquivos-prontos=dossie] [data-acao=enviar-arquivo]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'enviar-arquivo': (el) => enviarArquivo(el, dossieDaTela(ctx), 'Dossiê da obra'),
  };
}

// ───────────────────────── fechar e excluir ─────────────────────────

/** Para o titular, perto da mudança: o enxoval sugerido da casa nova (js/telas/vida/enxoval.js). */
function cartaoDoEnxoval(obra) {
  return cartao({
    titulo: 'Enxoval da casa',
    sub: 'O que comprar para a casa nova, pelas pessoas e pelos cômodos, com preço de exemplo.',
    icone: 'camaArrumada',
    rodape: botao({ rotulo: 'Ver o enxoval sugerido', href: `#${rotaDoEnxoval(obra.id)}`, tipo: 'secundario', icone: 'camaArrumada', dados: { 'enxoval-da-casa': obra.id } }),
  });
}

export async function renderFim(ctx) {
  ctx.observar(['obras', 'compras', 'pagamentos', 'pedidos', 'revisoes', 'historico', 'vales']);
  const obra = ctx.obra;
  if (obra.situacao === 'fechada') return renderArquivo(ctx);
  const titular = souTitular(ctx);
  const planilha = await cartaoDaPlanilhaFinal(ctx, obra);
  if (!titular) {
    ctx.acoes(acoesDoContador(ctx));
    ctx.mostrar(html`<div class="pilha vida" data-fim="${obra.id}">
      ${nota({ tipo: 'info', texto: 'Só o titular fecha, reabre e exclui a obra.' })}
      ${planilha}
      ${secaoDoContador(ctx, obra)}
    </div>`);
    return;
  }
  const [pendencias, exclusao, historico] = await Promise.all([obras.lerPendenciasDoFim(obra.id), obras.podeExcluirObra(obra.id), linhasDoHistorico(obra.id)]);

  ctx.acoes({
    ...acoesDoContador(ctx),
    'fechar-obra': async () => {
      const agora = await obras.lerPendenciasDoFim(obra.id);
      const frases = frasesDasPendencias(agora);
      const ok = await confirmar({
        titulo: 'Fechar a obra?',
        texto: frases.length
          ? html`<span data-aviso-de-pendencias>Ainda falta: ${frases.join(', ')}.</span> A obra vai para o arquivo, só para leitura. No arquivo dá para anexar a nota que faltava, registrar a confirmação de recebimento, anexar garantia e gerar de novo o material do mês. Você pode reabrir depois.`
          : 'A obra vai para o arquivo, só para leitura. Você pode reabrir depois.',
        sim: frases.length ? 'Fechar mesmo assim' : 'Fechar a obra',
      });
      if (!ok) return;
      const r = await obras.fecharObra(obra.id);
      if (!r.ok) {
        aviso(r.texto || 'Não deu para fechar a obra.', { tipo: 'erro' });
        return;
      }
      aviso('Obra fechada. Ela está no arquivo.', { tipo: 'ok' });
      ctx.ir(rotaDoArquivo(obra.id));
    },
    'excluir-obra': async () => {
      const pode = await obras.podeExcluirObra(obra.id);
      if (!pode.ok) {
        aviso(pode.texto, { tipo: 'erro' });
        return;
      }
      const ok = await confirmar({
        titulo: 'Excluir a obra?',
        texto: `"${obra.nome || 'Obra'}" sai da sua lista e da lista de quem participa dela. Ela não tem compra nem pagamento. `
          + 'As fotos, os pedidos, a lista de material, os projetos e os documentos dela continuam guardados neste aparelho '
          + '(e no backup), mas nenhuma tela abre a obra excluída.',
        sim: 'Excluir a obra',
        perigo: true,
      });
      if (!ok) return;
      const r = await obras.excluirObra(obra.id);
      if (!r.ok) {
        aviso(r.texto || 'Não deu para excluir a obra.', { tipo: 'erro' });
        return;
      }
      aviso('Obra excluída.', { tipo: 'ok' });
      ctx.ir('inicio');
    },
  });

  ctx.mostrar(html`<div class="pilha vida" data-fim="${obra.id}">
    <p class="explica">Quando a obra terminar, feche: ela vai para o arquivo, só para leitura, com a memória da casa.</p>
    ${planilha}
    ${secao('O que está pendente', listaDasPendencias(obra.id, pendencias, ctx))}
    ${cartaoDoEnxoval(obra)}
    ${secaoDoContador(ctx, obra)}
    ${historico}
    ${maisOpcoes(html`<div class="pilha-p" data-excluir="${exclusao.ok ? 'pode' : 'nao-pode'}">
      <p class="forte">Excluir a obra</p>
      ${exclusao.ok
    ? html`<p class="mudo">A obra não tem compra nem pagamento. Excluir tira a obra da lista de todos.</p>${botao({ rotulo: 'Excluir a obra', acao: 'excluir-obra', tipo: 'perigo', icone: 'lixeira', largo: true })}`
    : html`<p class="mudo" data-motivo-de-nao-excluir>${exclusao.texto}</p>`}
    </div>`)}
  </div>
  ${acaoPrincipal(botao({ rotulo: 'Fechar a obra', acao: 'fechar-obra', icone: 'bandeira', largo: true }))}`);
}

// ───────────────────────── arquivo ─────────────────────────

export async function renderArquivo(ctx) {
  ctx.observar(['obras', 'compras', 'pagamentos', 'documentos', 'historico']);
  const obra = ctx.obra;
  if (obra.situacao !== 'fechada') {
    ctx.mostrar(vazio({
      icone: 'gaveteiro',
      titulo: 'Esta obra está aberta',
      texto: 'O arquivo guarda as obras fechadas.',
      acoes: souTitular(ctx) ? botao({ rotulo: 'Ir para o fim da obra', href: `#${rotaDoFim(obra.id)}`, tipo: 'secundario' }) : botao({ rotulo: 'Voltar para a obra', href: `#obra-${obra.id}`, tipo: 'secundario' }),
    }));
    return;
  }
  ctx.titulo('Arquivo da obra');
  const titular = souTitular(ctx);
  const [planilha, pendencias, garantias, historico] = await Promise.all([
    cartaoDaPlanilhaFinal(ctx, obra),
    obras.lerPendenciasDoFim(obra.id),
    garantiasDaObra(obra.id),
    linhasDoHistorico(obra.id),
  ]);
  const minhaEquipe = ctx.atuante && ctx.atuante.membro ? ctx.atuante.membro.equipe : null;
  const recibos = ctx.pode('verFolha') ? pendencias.recibos : pendencias.recibos.filter((x) => minhaEquipe && x.pessoa === minhaEquipe);
  const podeGarantia = ctx.pode('anexarGarantia');
  const veArquivoDaGarantia = podeGarantia || ctx.pode('verPrecos') || ctx.pode('verFiscal');
  const acoesNoArquivo = [
    ctx.pode('anexarNota') && pendencias.notas.length ? html`<div data-no-arquivo="anexar-nota">${secao('Anexar a nota que faltava', lista(pendencias.notas.map((c) => ({ titulo: `Compra de ${diaDe(c, 'data', 'criadoEm')}`, sub: [c.tipo === 'servico' ? 'serviço' : 'material', ctx.pode('verLoja') ? c.lojaNome : ''].filter(Boolean).join(' · '), href: `#obra-${obra.id}-compra-${c.id}`, icone: 'documento' }))))}</div>` : '',
    ctx.pode('confirmarRecebimento') && recibos.length ? html`<div data-no-arquivo="confirmar-recebimento">${secao('Registrar a confirmação de recebimento', lista(recibos.map((x) => ({ titulo: `Pagamento de ${diaDe(x, 'pagoEm', 'criadoEm')}`, sub: 'pago, sem a confirmação', href: `#obra-${obra.id}-equipe-pagamento-${x.id}`, icone: 'pessoa' }))))}</div>` : '',
    ctx.pode('gerarMaterialMes') ? html`<div data-no-arquivo="material-do-mes">${botao({ rotulo: 'Gerar de novo o material do mês', href: `#obra-${obra.id}-material-do-mes`, tipo: 'secundario', icone: 'documento', largo: true })}</div>` : '',
  ].filter(Boolean);
  const paraOContador = secaoDoContador(ctx, obra, { comMaterial: false });

  ctx.acoes({
    ...acoesDoContador(ctx),
    'anexar-garantia': () => abrirFolhaDeGarantia({ obras: [{ id: obra.id, nome: obra.nome }], casaId: obra.casa || null, aoGuardar: () => ctx.atualizar() }),
    'reabrir-obra': async () => {
      const ok = await confirmar({
        titulo: 'Reabrir a obra?',
        texto: 'A obra volta para a lista de obras ativas e todas as ações voltam a valer. A reabertura fica no histórico.',
        sim: 'Reabrir a obra',
      });
      if (!ok) return;
      const r = await obras.reabrirObra(obra.id);
      if (!r.ok) {
        aviso(r.texto || 'Não deu para reabrir a obra.', { tipo: 'erro' });
        return;
      }
      aviso('Obra reaberta.', { tipo: 'ok' });
      ctx.ir(`obra-${obra.id}`);
    },
  });

  const quando = obra.fechadaEm ? ` em ${dataNaTela(obra.fechadaEm)}` : '';
  const quem = obra.fechadaPor ? ` por ${obra.fechadaPor}` : '';
  ctx.mostrar(html`<div class="pilha vida vida-arquivo" data-arquivo="${obra.id}">
    ${nota({ tipo: 'info', titulo: `Obra fechada${quando}${quem}.`, texto: 'Ela fica no arquivo, só para leitura.' })}
    ${planilha}
    ${acoesNoArquivo.length ? html`<div class="pilha" data-acoes-do-arquivo>${acoesNoArquivo}</div>` : ''}
    ${paraOContador}
    ${secao('Garantias', html`<div class="pilha-p">${await listaDeGarantias(garantias, { podeAbrir: () => veArquivoDaGarantia })}${podeGarantia ? botao({ rotulo: 'Anexar garantia', acao: 'anexar-garantia', tipo: 'secundario', icone: 'mais', largo: true }) : ''}</div>`)}
    ${obra.casa ? cartao({
    titulo: 'Memória da casa',
    sub: 'Projetos finais, fotos de canos e fios, notas e garantias de todas as obras da casa.',
    rodape: html`<div class="vida-botoes">
        ${botao({ rotulo: 'Abrir a memória da casa', href: `#casa-${obra.casa}`, tipo: 'secundario', icone: 'chaveDaCasa' })}
        ${titular ? botao({ rotulo: 'Nova obra nesta casa', href: `#${rotaDaNovaObraNaCasa(obra.casa, obra.id)}`, tipo: 'texto', icone: 'mais' }) : ''}
        ${titular ? botao({ rotulo: 'Enxoval da casa', href: `#${rotaDoEnxoval(obra.id)}`, tipo: 'texto', icone: 'camaArrumada', dados: { 'enxoval-da-casa': obra.id } }) : ''}
      </div>`,
  }) : ''}
    ${titular ? html`<div data-reabrir>${botao({ rotulo: 'Reabrir a obra', acao: 'reabrir-obra', tipo: 'secundario', icone: 'recarregar', largo: true })}</div>` : ''}
    ${historico}
  </div>`);
}

/** Para a integração: a obra está no arquivo? (situação "fechada" e não removida) */
export async function obraNoArquivo(obraId) {
  const obra = await dados.ler('obras', obraId);
  return Boolean(obra && !obra.removido && obra.situacao === 'fechada');
}

