// Planilha final da obra (seção 5.10): orçado × realizado, separado em material e mão de obra.
// Usa as mesmas contas da planilha da obra (js/nucleo/orcamento.js); só aparece para quem vê preços.

import { orcamentoDaObra, custoReal, SEM_PRECO_DE_REFERENCIA } from '../../nucleo/orcamento.js';
import { SELO_PRECO_DE_EXEMPLO } from '../../nucleo/modelo.js';
import { html, cartao, linhaValor, selo, botao, dinheiro, nota } from '../../ui.js';
import { lerDaObra } from '../obra/comum.js';

/**
 * Orçado e realizado de material, de mão de obra e da obra inteira, em centavos.
 * Material realizado: compras de material. Mão de obra realizada: pagamentos e vales da equipe e as compras de
 * serviço (empreitada contratada como compra).
 * @param {object} obra
 * @returns {Promise<{material: {orcado: number, realizado: number}, maoDeObra: {orcado: number, realizado: number},
 *   total: {orcado: number, realizado: number}, exemplo: boolean, semReferencia: boolean, semPreco: number}>}
 */
export async function planilhaFinal(obra) {
  const lido = await lerDaObra(obra, { pessoas: true });
  const orc = orcamentoDaObra(lido.itens, lido.contexto);
  const real = custoReal({
    obra, locais: lido.locais, etapas: lido.etapas, itens: lido.itens, compras: lido.compras, pagamentos: lido.pagamentos, combinados: lido.combinados, vales: lido.vales,
  });
  const material = { orcado: orc.material, realizado: real.compras.material };
  const maoDeObra = { orcado: orc.maoDeObra, realizado: real.maoDeObra.total + real.compras.servico };
  return {
    material,
    maoDeObra,
    total: { orcado: orc.total, realizado: real.total },
    exemplo: orc.exemplo === true,
    semReferencia: obra.pacote === true && orc.total === 0 && orc.semPreco > 0,
    semPreco: orc.semPreco || 0,
  };
}

function bloco(titulo, parte, pf, chave) {
  const orcado = pf.semReferencia ? SEM_PRECO_DE_REFERENCIA : dinheiro(parte.orcado);
  const saldo = parte.orcado - parte.realizado;
  return html`<div class="vida-parte" data-parte="${chave}">
    <h3 class="vida-parte-titulo">${titulo}</h3>
    ${linhaValor('Orçado', html`<span class="dinheiro" data-orcado>${orcado}</span>`, pf.exemplo ? selo('exemplo') : '')}
    ${linhaValor('Realizado', html`<span class="dinheiro" data-realizado>${dinheiro(parte.realizado)}</span>`)}
    ${pf.semReferencia ? '' : linhaValor(saldo >= 0 ? 'Ficou abaixo do orçado' : 'Passou do orçado', html`<span class="dinheiro">${dinheiro(Math.abs(saldo))}</span>`)}
  </div>`;
}

/**
 * O cartão da planilha final. Quem não vê preços não recebe nada (nem o HTML com valores).
 * @param {object} ctx contexto da tela (ctx.pode)
 * @param {object} obra
 */
export async function cartaoDaPlanilhaFinal(ctx, obra) {
  if (!ctx.pode('verPrecos')) return '';
  const pf = await planilhaFinal(obra);
  return cartao({
    titulo: 'Planilha final: orçado × realizado',
    sub: 'Material e mão de obra',
    selos: pf.exemplo ? selo('exemplo') : '',
    conteudo: html`<div class="pilha-p vida-planilha" data-planilha-final>
      ${bloco('Material', pf.material, pf, 'material')}
      ${bloco('Mão de obra', pf.maoDeObra, pf, 'mao-de-obra')}
      ${bloco('Obra inteira', pf.total, pf, 'total')}
      ${pf.exemplo ? html`<p class="mudo pequeno">Valores orçados com ${SELO_PRECO_DE_EXEMPLO}.</p>` : ''}
      ${pf.semPreco > 0 ? nota({ tipo: 'info', texto: `${pf.semPreco} ${pf.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ficam fora do orçado.` }) : ''}
    </div>`,
    rodape: botao({ rotulo: 'Ver a planilha por etapa', href: `#obra-${obra.id}-planilha`, tipo: 'texto', icone: 'grafico' }),
  });
}
