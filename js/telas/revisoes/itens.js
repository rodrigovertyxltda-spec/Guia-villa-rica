// Escolha dos itens da revisão: a lista da disciplina, com busca e desenhada de 40 em 40 (o pacote tem centenas
// de itens). Cada item abre uma folha com as mudanças: altera (quantidade ou produto), confirma ou retira.
// Só quem monta o rascunho, na disciplina dele, chega aqui. Nada muda no orçamento enquanto é rascunho.

import * as dados from '../../dados.js';
import { lerQuantidade, formatarQuantidade } from '../../nucleo/dinheiro.js';
import { vale, itemAtivo, normalizar, porId, rotulo } from '../../nucleo/modelo.js';
import {
  html, botao, campo, lista, nota, folha, aviso, etiqueta, vazio,
} from '../../ui.js';
import { seloDaOrigem, nomeDaEtapa, textoDeBusca } from '../obra/comum.js';
import { guardarMudanca, tirarMudanca } from './acoes.js';
import {
  lerDaObra, rotaDaRevisao, tituloDaRevisao, nomeDaDisciplina, disciplinaDoItem, disciplinasDoAtuante, ehAutor,
  medida, revisaoNaoEncontrada, semRevisoesParaOPapel, LINHAS_POR_VEZ, textoMudo,
} from './comum.js';
import { campoComVoz } from '../voz.js';

// Busca e quantas linhas mostrar, por revisão (vale enquanto o app está aberto).
const estados = new Map();
function estadoDe(revisaoId) {
  if (!estados.has(revisaoId)) estados.set(revisaoId, { busca: '', quantos: LINHAS_POR_VEZ });
  return estados.get(revisaoId);
}

/** Texto curto de uma mudança: "120 un", "confirmado", "retirado", "produto novo". */
export function textoCurtoDaMudanca(m) {
  if (!m) return '';
  const de = m.de || {};
  const para = m.para || {};
  if (m.tipo === 'confirma') return 'confirma';
  if (m.tipo === 'retira') return 'retira';
  if (m.tipo === 'inclui') return `inclui ${medida(para.quantidade, para.unidade)}`;
  const partes = [];
  if (Number(para.quantidade) !== Number(de.quantidade)) partes.push(`${formatarQuantidade(Number(de.quantidade) || 0)} → ${medida(para.quantidade, para.unidade ?? de.unidade)}`);
  if ((para.descricao ?? de.descricao) !== de.descricao || (para.codigo ?? de.codigo) !== de.codigo) partes.push('produto novo');
  else if ((para.unidade ?? de.unidade) !== de.unidade && !partes.length) partes.push(`unidade ${para.unidade}`);
  return `altera ${partes.join(' · ') || ''}`.trim();
}

/** A revisão pode ser mexida por quem está agindo? (rascunho, autor, disciplina dele, permissão) */
export function podeEditar(ctx, revisao, lido) {
  if (revisao.situacao !== 'rascunho' || !ctx.pode('publicarRevisao') || !ehAutor(revisao, ctx.atuante)) return false;
  return disciplinasDoAtuante(ctx.atuante, lido.itens, lido.revisoes, lido.membros || []).includes(revisao.disciplina);
}

/**
 * Folha das mudanças de um item no rascunho: altera (quantidade ou produto), confirma, retira, ou tira da revisão.
 * @param {object} ctx contexto da tela (para redesenhar)
 * @param {{obra: object, revisao: object, item: object, mudanca: object|null}} o
 */
export function folhaDoItem(ctx, o) {
  const { obra, revisao, item, mudanca } = o;
  const para = mudanca && mudanca.tipo === 'altera' ? (mudanca.para || {}) : {};
  const quantidade = para.quantidade ?? item.quantidade;
  const unidade = item.unidade || '';
  const terminar = (f, r, texto) => {
    if (!r.ok) {
      aviso(r.texto, { tipo: 'erro' });
      return;
    }
    f.fechar(true);
    aviso(texto, { tipo: 'ok' });
    ctx.atualizar();
  };
  const f = folha({
    titulo: item.descricao || item.codigo || 'Item',
    conteudo: html`<div class="pilha" data-folha-do-item="${item.id}">
      <p class="folha-texto">Hoje: <strong>${medida(item.quantidade, unidade)}</strong> · ${item.origem === 'confirmado' ? `confirmado por ${item.confirmadoPor || 'profissional'}` : 'estimado'}</p>
      ${mudanca ? html`<p class="folha-texto" data-mudanca-atual>Nesta revisão: <strong>${textoCurtoDaMudanca(mudanca)}</strong></p>` : ''}
      <form data-acao="alterar" class="pilha" novalidate>
        ${campo({ rotulo: `Quantidade nova${unidade ? ` (${unidade})` : ''}`, nome: 'quantidade', valor: formatarQuantidade(Number(quantidade) || 0).replace(/\./g, ''), modo: 'decimal', exemplo: '12,5' })}
        <details class="recolhe revisoes-produto">
          <summary>Trocar o produto</summary>
          <div class="recolhe-corpo">
            ${campoComVoz({ rotulo: 'Nome do item', nome: 'descricao', valor: para.descricao ?? item.descricao ?? '', maximo: 200 })}
            ${campo({ rotulo: 'Código (se tiver)', nome: 'codigo', valor: para.codigo ?? item.codigo ?? '', maximo: 40 })}
            ${campo({ rotulo: 'Unidade', nome: 'unidade', valor: para.unidade ?? item.unidade ?? '', maximo: 20 })}
          </div>
        </details>
        ${botao({ rotulo: 'Salvar a mudança', envia: true, largo: true, icone: 'lapis' })}
      </form>
      <div class="folha-acoes">
        ${botao({ rotulo: 'Confirmar como está', acao: 'confirmar', tipo: 'secundario', largo: true, icone: 'certo' })}
        ${botao({ rotulo: 'Retirar da lista', acao: 'retirar', tipo: 'perigo', largo: true })}
        ${mudanca ? botao({ rotulo: 'Tirar da revisão', acao: 'tirar', tipo: 'texto', largo: true }) : ''}
      </div>
      ${textoMudo('Nada muda no orçamento enquanto a revisão é rascunho.')}
    </div>`,
    acoes: {
      alterar: async (form, evento, valores) => {
        const q = lerQuantidade(valores.quantidade);
        if (q === null || q < 0) {
          aviso('Escreva a quantidade só com números. Exemplo: 12,5', { tipo: 'erro' });
          return;
        }
        const r = await guardarMudanca({
          obra, revisaoId: revisao.id, tipo: 'altera', itemId: item.id,
          para: { quantidade: q, descricao: valores.descricao, codigo: valores.codigo, unidade: valores.unidade },
        });
        terminar(f, r, 'Mudança guardada no rascunho.');
      },
      confirmar: async () => {
        const r = await guardarMudanca({ obra, revisaoId: revisao.id, tipo: 'confirma', itemId: item.id });
        terminar(f, r, 'Quantidade confirmada no rascunho.');
      },
      retirar: async () => {
        const r = await guardarMudanca({ obra, revisaoId: revisao.id, tipo: 'retira', itemId: item.id });
        terminar(f, r, 'O item sai da lista se a revisão for aprovada.');
      },
      tirar: async () => {
        const r = await tirarMudanca({ obra, revisaoId: revisao.id, itemId: item.id });
        terminar(f, r, 'Mudança tirada da revisão.');
      },
    },
  });
  return f;
}

export async function renderItensDaRevisao(ctx, obraId, revisaoId) {
  if (ctx.papel === 'contador') {
    ctx.mostrar(semRevisoesParaOPapel(obraId));
    return;
  }
  ctx.observar(['itens', 'revisoes', 'membros']);
  const { obra } = ctx;
  const revisao = await dados.ler('revisoes', revisaoId);
  if (!revisao || !vale(revisao) || revisao.obra !== obraId) {
    ctx.mostrar(revisaoNaoEncontrada(obraId));
    return;
  }
  const lido = await lerDaObra(obra, { membros: true, etapas: true });
  const voltar = botao({ rotulo: 'Voltar para a revisão', href: `#${rotaDaRevisao(obraId, revisao.id)}`, tipo: 'texto', icone: 'voltar' });
  if (!podeEditar(ctx, revisao, lido)) {
    ctx.mostrar(vazio({
      icone: 'cadeado',
      titulo: 'Só quem monta o rascunho escolhe os itens',
      texto: revisao.situacao === 'rascunho' ? 'O profissional da disciplina monta a revisão.' : 'Esta revisão já foi publicada e não muda mais.',
      acoes: voltar,
    }));
    return;
  }
  const estado = estadoDe(revisao.id);
  const mapaDeEtapas = porId(lido.etapas || []);
  const mapaDeLocais = porId(lido.locais || []);
  const daDisciplina = lido.itens.filter((i) => itemAtivo(i) && disciplinaDoItem(i) === revisao.disciplina);
  const procura = normalizar(estado.busca);
  const achados = procura ? daDisciplina.filter((i) => textoDeBusca(i).includes(procura)) : daDisciplina;
  const mudancas = new Map((revisao.mudancas || []).filter((m) => m.item && m.tipo !== 'inclui').map((m) => [m.item, m]));
  const mostrados = achados.slice(0, estado.quantos);
  const linhas = mostrados.map((item) => {
    const m = mudancas.get(item.id);
    return {
      titulo: item.descricao || item.codigo || 'Item sem nome',
      sub: [medida(item.quantidade, item.unidade), rotulo('categoria', item.categoria), item.etapa ? nomeDaEtapa(mapaDeEtapas.get(item.etapa), mapaDeLocais) : ''].filter(Boolean).join(' · '),
      selos: [seloDaOrigem(item), m ? etiqueta(textoCurtoDaMudanca(m), 'alerta') : ''],
      acao: 'item',
      dados: { item: item.id, mudanca: m ? m.tipo : '' },
    };
  });
  const faltam = achados.length - mostrados.length;

  ctx.mostrar(html`<div class="pilha revisoes" data-itens-da-revisao="${revisao.id}">
    <header class="revisoes-topo">
      <h2>Itens de ${nomeDaDisciplina(revisao.disciplina)}</h2>
      <p class="mudo">${tituloDaRevisao(revisao)} · rascunho · ${mudancas.size} ${mudancas.size === 1 ? 'item com mudança' : 'itens com mudança'}</p>
    </header>
    ${textoMudo('Toque no item para mudar a quantidade ou o produto, confirmar como está ou retirar da lista.')}
    <form data-acao="buscar" class="revisoes-busca" role="search" novalidate>
      ${campo({ rotulo: 'Buscar item', nome: 'busca', tipo: 'search', valor: estado.busca, exemplo: 'cimento, viga, tomada' })}
      ${botao({ rotulo: 'Buscar', envia: true, tipo: 'secundario' })}
    </form>
    <div data-resultado data-busca="${estado.busca}" data-total="${achados.length}">
      ${daDisciplina.length === 0
    ? nota({ tipo: 'info', texto: 'Nenhum item desta disciplina na lista. Volte e use "Incluir item novo".' })
    : (linhas.length ? lista(linhas) : html`<p class="mudo" data-nada-achado>Nenhum item com esta busca.</p>`)}
    </div>
    ${faltam > 0 ? botao({ rotulo: `Mostrar mais (${faltam} ${faltam === 1 ? 'item' : 'itens'})`, acao: 'mais', tipo: 'secundario', largo: true }) : ''}
    ${voltar}
  </div>`);

  ctx.acoes({
    buscar: (form, evento, valores) => {
      estado.busca = String(valores.busca || '').slice(0, 80);
      estado.quantos = LINHAS_POR_VEZ;
      ctx.atualizar();
    },
    mais: () => {
      estado.quantos += LINHAS_POR_VEZ;
      ctx.atualizar();
    },
    item: (el) => {
      const item = daDisciplina.find((i) => i.id === el.dataset.item);
      if (!item) return;
      folhaDoItem(ctx, { obra, revisao, item, mudanca: mudancas.get(item.id) || null });
    },
  });
}
