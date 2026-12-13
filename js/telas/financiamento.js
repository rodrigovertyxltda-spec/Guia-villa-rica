// "Financiamento da obra" (pedido do dono, 12/12/2026: "uma calculadora de financiamento de obra, aplicando na tabela
// da banca. Caixa, Banco do Brasil e outros bancos. Recurso de apoio à construção. E recurso de financiamento próprio").
// Rota 'financiamento', no grupo Dinheiro e na barra ("financiamento", "financiar a obra", "tabela price", "SAC").
// O app NÃO tem taxa de banco e não põe banco nenhum em ordem com número nosso: a pessoa digita as propostas que
// recebeu (banco da lista, taxa ao ano que o banco informou, TR sim ou não, SAC ou PRICE; até 5) e o app compara pelo
// total pago e pela parcela. Antes de qualquer proposta, uma linha de exemplo sem banco ("Exemplo: 11% ao ano + TR").
// O Minha Casa, Minha Vida usa a taxa oficial da faixa que a pessoa escolhe (o app não pede renda), com a fonte e o
// mês; o desconto do governo é o valor que a pessoa escreve. TR, seguros e tarifa são estimativas editáveis.
// Nada é enviado nem guardado: o que a pessoa escreve fica só enquanto o app está aberto. As contas são todas de
// js/nucleo/financiamento.js; aqui é só tela.

import * as bases from '../bases.js';
import * as dados from '../dados.js';
import { obraAtualGuardada } from '../app.js';
import { resumoDaObra } from '../obras.js';
import {
  html, cru, botao, campo, cartao, secao, lista, nota, numeros, abas, explica, comoFunciona, selo, vazio, dinheiro, numero,
  lerDinheiro, lerNumero, lerFormulario, mes,
} from '../ui.js';
import { simular, compararPropostas, serieDaParcela, LIMITE_DE_MESES, LIMITE_DE_MESES_DE_OBRA } from '../nucleo/financiamento.js';
import { linkDosTermos } from './termos.js';

export const TEXTOS = Object.freeze({
  titulo: 'Financiamento da obra',
  explica: 'Veja quanto fica a parcela da obra (e do terreno), em SAC ou PRICE, e compare as propostas dos bancos.',
  aviso: 'Simulação. As taxas mudam; confirme no banco antes de decidir.',
  propostas: 'Compare as propostas que você recebeu',
  dica: 'Peça a simulação no banco e digite a taxa aqui.',
  semFinanciamento: 'O seu dinheiro já cobre o valor todo: não precisa financiar.',
  semValor: 'Escreva o valor da obra (ou do terreno).',
  semPrazo: 'Escreva em quantos anos quer pagar.',
  prazoLongo: `Obra e parcelas somam no máximo ${LIMITE_DE_MESES / 12} anos.`,
  obraLonga: `A obra pode ter no máximo ${LIMITE_DE_MESES_DE_OBRA} meses nesta conta.`,
});

const MCMV = 'mcmv';
const EXEMPLO = 'exemplo';

// O que a pessoa escreveu, por conta, enquanto o app está aberto (não vai para o banco de dados nem para o backup).
const escolhas = new Map();

function escolhaDaConta(contaId, ref) {
  const chave = contaId || '-';
  if (!escolhas.has(chave)) {
    escolhas.set(chave, {
      valorObra: null, valorTerreno: 0, entrada: 0, fgts: 0, subsidio: 0, faixa: '', regiao: 'outras',
      anos: ref.prazo.anosPadrao, mesesDeObra: ref.obra.mesesPadrao, sistema: 'sac', parcelaMaxima: null,
      propostas: [], ver: null, comTR: true, tr: ref.tr.percentualAoMes,
      mip: ref.encargos.mipPercentualAoMes, dfi: ref.encargos.dfiPercentualAoMes, tarifa: ref.encargos.taxaDeAdministracaoCentavos,
      calculado: false, doOrcamento: false,
    });
  }
  return escolhas.get(chave);
}

/** O total do orçamento da obra da pessoa (a atual, se for dela e não for a de exemplo), ou null. */
async function valorDoOrcamento(ctx) {
  try {
    const conta = ctx.conta;
    if (!conta || !conta.id) return null;
    const candidatas = [];
    const atual = obraAtualGuardada(conta.id);
    if (atual) candidatas.push(await dados.ler('obras', atual));
    candidatas.push(...await dados.listar('obras', { ordem: '-atualizadoEm' }));
    const obra = candidatas.find((o) => o && o.removido !== true && o.titular === conta.id && o.situacao !== 'fechada' && o.exemplo !== true);
    if (!obra) return null;
    const r = await resumoDaObra(obra);
    const total = r && r.orcamento ? r.orcamento.total : null;
    return Number.isSafeInteger(total) && total > 0 ? total : null;
  } catch {
    return null;
  }
}

const pct = (v, casas = 2) => `${numero(v, casas)}%`;
const centavosParaCampo = (c) => (Number.isSafeInteger(c) && c > 0 ? numero(c / 100, 2) : '');
const nomeDoMes = (m) => (m ? mes(m) : 'a confirmar');
const nomeDoSistema = (s) => (s === 'price' ? 'PRICE' : 'SAC');

function nomeDoBanco(ref, id) {
  const b = ref.bancos.find((x) => x.id === id);
  return b ? b.nome : 'Outro';
}

/** A linha do Minha Casa, Minha Vida (taxa oficial da faixa), ou null sem faixa. */
function linhaDoMcmv(ref, escolha) {
  const faixa = ref.mcmv.faixas.find((x) => x.id === escolha.faixa);
  if (!faixa) return null;
  return {
    id: MCMV, nome: `${ref.mcmv.nome} · ${faixa.nome}`, taxaAnual: faixa.taxaAnual[escolha.regiao] ?? faixa.taxaAnual.outras,
    tipoTaxa: ref.mcmv.tipoTaxa, comTR: escolha.comTR && ref.mcmv.comTR, sistema: escolha.sistema, mes: faixa.mes,
    situacao: faixa.situacao, faixa,
  };
}

/** As propostas digitadas que dá para comparar (com taxa), como linhas. */
function linhasDasPropostas(ref, escolha) {
  return escolha.propostas.map((p, k) => ({
    id: `p${k}`, k, nome: `Proposta ${nomeDoBanco(ref, p.banco) === 'Outro' ? 'de outro banco' : `do ${nomeDoBanco(ref, p.banco)}`}`,
    banco: p.banco, taxaAnual: p.taxa, tipoTaxa: 'efetiva', comTR: p.comTR, sistema: p.sistema, propria: true,
  })).filter((l) => l.taxaAnual !== null);
}

function linhaDoExemplo(ref, escolha) {
  const e = ref.exemplo;
  return { id: EXEMPLO, nome: e.texto, taxaAnual: e.taxaAnual, tipoTaxa: e.tipoTaxa, comTR: e.comTR && escolha.comTR, sistema: escolha.sistema, exemplo: true };
}

function entradaDaSimulacao(escolha, ref) {
  const faixa = ref.mcmv.faixas.find((x) => x.id === escolha.faixa) || null;
  const cotaDaFaixa = faixa && faixa.cotaMaxima ? faixa.cotaMaxima[escolha.sistema] : null;
  return {
    valorObra: escolha.valorObra || 0,
    valorTerreno: escolha.valorTerreno || 0,
    entrada: escolha.entrada || 0,
    fgts: escolha.fgts || 0,
    subsidio: faixa ? escolha.subsidio || 0 : 0,
    meses: Math.round(escolha.anos * 12),
    mesesDeObra: escolha.mesesDeObra,
    sistema: escolha.sistema,
    trAoMes: escolha.comTR ? escolha.tr : 0,
    mipAoMes: escolha.mip,
    dfiAoMes: escolha.dfi,
    tarifa: escolha.tarifa,
    parcelaMaxima: escolha.parcelaMaxima,
    cotaMaxima: cotaDaFaixa || ref.cotaMaximaPercentual,
  };
}

function simularLinha(entrada, l) {
  return simular({ ...entrada, taxaAnual: l.taxaAnual, tipoTaxa: l.tipoTaxa, sistema: l.sistema, trAoMes: l.comTR === false ? 0 : entrada.trAoMes });
}

// ───────────────────────── partes da tela ─────────────────────────

function campoDaProposta(ref, p, k) {
  const bancos = ref.bancos.map((b) => ({ valor: b.id, rotulo: b.nome }));
  return html`<li class="fin-proposta" data-proposta="${k}">
    <div class="fin-proposta-topo"><strong>Proposta ${k + 1}</strong>${botao({ rotulo: 'Tirar', acao: 'tirar-proposta', tipo: 'texto', icone: 'lixeira', dados: { k }, nomeAcessivel: `Tirar a proposta ${k + 1}` })}</div>
    ${campo({ rotulo: 'Banco', nome: `p${k}-banco`, tipo: 'select', opcoes: bancos, valor: p.banco })}
    ${campo({ rotulo: 'Taxa ao ano que o banco informou (%)', nome: `p${k}-taxa`, modo: 'decimal', valor: p.taxa === null ? '' : numero(p.taxa, 2), exemplo: 'ex.: 11,5' })}
    ${campo({ rotulo: 'Sistema', nome: `p${k}-sistema`, tipo: 'select', valor: p.sistema, opcoes: [{ valor: 'sac', rotulo: 'SAC (parcela cai)' }, { valor: 'price', rotulo: 'PRICE (parcela igual)' }] })}
    ${campo({ rotulo: 'Com TR', nome: `p${k}-tr`, tipo: 'checkbox', marcado: p.comTR })}
  </li>`;
}

function formulario(ref, escolha) {
  const faixas = [{ valor: '', rotulo: 'Não vou usar' }, ...ref.mcmv.faixas.map((x) => ({ valor: x.id, rotulo: `${x.nome}: renda ${x.renda}` }))];
  const comFaixa = Boolean(escolha.faixa);
  const faixa = ref.mcmv.faixas.find((x) => x.id === escolha.faixa);
  const cabeMais = escolha.propostas.length < ref.propostasMaximo;
  return html`<form class="pilha financiamento-form" data-acao="simular" data-form-financiamento novalidate>
    ${secao('A obra', html`<div class="financiamento-campos">
      ${campo({ rotulo: 'Valor da obra (R$)', nome: 'valorObra', modo: 'decimal', valor: centavosParaCampo(escolha.valorObra), exemplo: '250.000', dica: escolha.doOrcamento ? 'Veio do orçamento da obra. Pode trocar.' : '' })}
      ${campo({ rotulo: 'Valor do terreno (R$), se for comprar', nome: 'valorTerreno', modo: 'decimal', valor: centavosParaCampo(escolha.valorTerreno), exemplo: '0' })}
      ${campo({ rotulo: 'Meses de obra', nome: 'mesesDeObra', tipo: 'number', modo: 'numeric', valor: escolha.mesesDeObra, dica: `Durante a obra você paga só os juros. O comum é até ${ref.obra.mesesMaximo} meses.` })}
    </div>`, undefined, 'placaDeObra')}
    ${secao('Seu dinheiro', html`<div class="financiamento-campos">
      ${campo({ rotulo: 'Entrada em dinheiro (R$)', nome: 'entrada', modo: 'decimal', valor: centavosParaCampo(escolha.entrada), exemplo: '0' })}
      ${campo({ rotulo: 'FGTS (R$)', nome: 'fgts', modo: 'decimal', valor: centavosParaCampo(escolha.fgts), exemplo: '0' })}
    </div>`, undefined, 'cofrinho')}
    ${secao('Apoio do governo', html`<div class="financiamento-campos">
      ${campo({ rotulo: ref.mcmv.nome, nome: 'faixa', tipo: 'select', opcoes: faixas, valor: escolha.faixa, dica: ref.mcmv.explica })}
      ${comFaixa ? campo({ rotulo: 'Região', nome: 'regiao', tipo: 'select', valor: escolha.regiao, opcoes: [{ valor: 'norteNordeste', rotulo: 'Norte ou Nordeste' }, { valor: 'outras', rotulo: 'Sul, Sudeste ou Centro-Oeste' }] }) : ''}
      ${comFaixa && faixa && faixa.subsidio ? campo({ rotulo: 'Desconto do governo (R$)', nome: 'subsidio', modo: 'decimal', valor: centavosParaCampo(escolha.subsidio), exemplo: '0', dica: ref.mcmv.subsidioExplica }) : ''}
    </div>`, undefined, 'porcento')}
    ${secao('O financiamento', html`<div class="financiamento-campos">
      ${campo({ rotulo: 'Em quantos anos', nome: 'anos', tipo: 'number', modo: 'numeric', valor: escolha.anos, dica: `Somando a obra, no máximo ${LIMITE_DE_MESES / 12} anos.` })}
      ${campo({ rotulo: 'Quanto você consegue pagar por mês (R$)', nome: 'parcelaMaxima', modo: 'decimal', valor: centavosParaCampo(escolha.parcelaMaxima), exemplo: 'opcional' })}
      <details class="recolhe" data-taxas-e-encargos><summary>TR, seguros e tarifa (estimativas)</summary><div class="recolhe-corpo financiamento-campos">
        ${campo({ rotulo: 'Somar a TR (correção do saldo)', nome: 'comTR', tipo: 'checkbox', marcado: escolha.comTR })}
        ${campo({ rotulo: 'TR ao mês (%)', nome: 'tr', modo: 'decimal', valor: numero(escolha.tr, 4), dica: `Estimativa: referência de ${nomeDoMes(ref.tr.mes)}, ${ref.tr.situacao}.` })}
        ${campo({ rotulo: 'Seguro de vida ao mês (% do saldo)', nome: 'mip', modo: 'decimal', valor: numero(escolha.mip, 4), dica: `Estimativa. ${ref.encargos.mipExplica}` })}
        ${campo({ rotulo: 'Seguro do imóvel ao mês (% do valor)', nome: 'dfi', modo: 'decimal', valor: numero(escolha.dfi, 4), dica: 'Estimativa.' })}
        ${campo({ rotulo: 'Tarifa mensal (R$)', nome: 'tarifa', modo: 'decimal', valor: numero(escolha.tarifa / 100, 2), dica: 'Estimativa.' })}
      </div></details>
    </div>`, undefined, 'chaveDaCasa')}
    <div data-propostas="${escolha.propostas.length}">${secao(TEXTOS.propostas, html`
      <p class="mudo pequeno">${TEXTOS.dica} Até ${ref.propostasMaximo} propostas.</p>
      ${escolha.propostas.length ? html`<ol class="fin-propostas">${escolha.propostas.map((p, k) => campoDaProposta(ref, p, k))}</ol>` : ''}
      ${cabeMais ? botao({ rotulo: 'Adicionar proposta', acao: 'mais-proposta', tipo: 'secundario', icone: 'mais', largo: true }) : ''}`, undefined, 'tabela')}</div>
    ${botao({ rotulo: 'Simular', envia: true, icone: 'calculadora', largo: true })}
  </form>`;
}

function textoDoErro(erros) {
  return {
    'sem-valor': TEXTOS.semValor, 'sem-prazo': TEXTOS.semPrazo, 'prazo-longo': TEXTOS.prazoLongo,
    'obra-longa': TEXTOS.obraLonga, 'sem-financiamento': TEXTOS.semFinanciamento,
  }[erros[0]] || TEXTOS.semValor;
}

function seloDaLinha(l) {
  if (l.exemplo) return selo('exemplo', 'exemplo');
  if (l.propria) return selo('estimado', 'taxa que você digitou');
  return /a confirmar/.test(String(l.situacao)) ? selo('estimado', `${nomeDoMes(l.mes)}, a confirmar`) : selo('confirmado', `oficial, ${nomeDoMes(l.mes)}`);
}

function textoDaTaxa(l) {
  return `${pct(l.taxaAnual)} ao ano${l.tipoTaxa === 'nominal' ? ' (nominal)' : ''}${l.comTR === false ? '' : ' + TR'}`;
}

/** O desenho da parcela mês a mês: barras simples, a obra numa cor e as parcelas em outra. */
function desenhoDaParcela(r) {
  const serie = serieDaParcela(r, 60);
  if (!serie.length) return '';
  const L = 320;
  const A = 110;
  const maior = Math.max(...serie.map((p) => p.valor), 1);
  const largura = L / serie.length;
  const barras = serie.map((p, k) => {
    const h = Math.max(1, Math.round((p.valor / maior) * (A - 6)));
    return `<rect class="${p.obra ? 'fin-barra-obra' : 'fin-barra'}" x="${(k * largura + 0.5).toFixed(2)}" y="${A - h}" width="${Math.max(1, largura - 1).toFixed(2)}" height="${h}"></rect>`;
  }).join('');
  const total = (r.fase ? r.fase.meses.length : 0) + r.amortizacao.parcelas.length;
  const rotulo = `Parcela ao longo de ${total} meses: ${r.fase ? `na obra até ${dinheiro(r.parcelaNaObra)}, ` : ''}depois de ${dinheiro(r.primeira)} a ${dinheiro(r.ultima)}.`;
  return html`<figure class="fin-desenho" data-desenho-parcela>
    <svg viewBox="0 0 ${L} ${A}" role="img" aria-label="${rotulo}" preserveAspectRatio="none">${cru(barras)}<line class="fin-eixo" x1="0" y1="${A}" x2="${L}" y2="${A}"></line></svg>
    <figcaption class="mudo pequeno">${r.fase ? html`<span class="fin-legenda fin-legenda-obra"></span> obra · ` : ''}<span class="fin-legenda"></span> parcelas · mês 1 a ${total}</figcaption>
  </figure>`;
}

function cartaoDoResultado(l, r) {
  const cabe = r.cabe === null ? '' : (r.cabe
    ? html`<div data-cabe="sim">${nota({ tipo: 'ok', texto: `A maior parcela (${dinheiro(r.maiorParcela)}) cabe no que você consegue pagar.` })}</div>`
    : html`<div data-cabe="nao">${nota({ tipo: 'alerta', titulo: 'Passa do que você consegue pagar.', texto: `A maior parcela é ${dinheiro(r.maiorParcela)}. Com ${dinheiro(r.parcelaMaxima)} por mês, dá para financiar cerca de ${dinheiro(r.financiavelPelaParcela)} com esta taxa.` })}</div>`);
  return html`<div data-resultado data-linha="${l.id}" data-sistema="${r.sistema}" data-total="${r.totalPago}" data-primeira="${r.primeira}">${cartao({
    destaque: true,
    titulo: l.nome,
    sub: `${textoDaTaxa(l)} · ${nomeDoSistema(r.sistema)}`,
    selos: seloDaLinha(l),
    icone: 'chaveDaCasa',
    conteudo: html`
      ${l.exemplo ? html`<p class="mudo pequeno" data-so-exemplo>Taxa de exemplo, de nenhum banco. ${TEXTOS.dica}</p>` : ''}
      ${numeros([
    { rotulo: 'Valor financiado', valor: dinheiro(r.financiado), dados: { valor: 'financiado' } },
    r.fase ? { rotulo: 'Parcela na obra (juros de obra)', valor: dinheiro(r.parcelaNaObra), dados: { valor: 'na-obra' } } : null,
    { rotulo: 'Primeira parcela', valor: dinheiro(r.primeira), dados: { valor: 'primeira' } },
    { rotulo: 'Última parcela', valor: dinheiro(r.ultima), dados: { valor: 'ultima' } },
    { rotulo: 'Total pago', valor: dinheiro(r.totalPago), dados: { valor: 'total' } },
    { rotulo: 'Total de juros', valor: dinheiro(r.totalJuros), dados: { valor: 'juros' } },
  ], { classe: 'financiamento-numeros' })}
      <p class="mudo pequeno">Seguros e tarifa no período: ${dinheiro(r.totalEncargos)} (estimativa). Seu dinheiro: ${dinheiro(r.recursosProprios)}${r.subsidio ? `; desconto do governo: ${dinheiro(r.subsidio)}` : ''}.</p>
      ${linkDosTermos()}
      ${desenhoDaParcela(r)}
      ${cabe}
      ${r.acimaDaCota ? html`<div data-acima-da-cota>${nota({ tipo: 'alerta', texto: `O banco costuma financiar até ${r.cotaMaxima}% do valor do imóvel. Talvez precise de mais entrada.` })}</div>` : ''}
      ${l.faixa && r.valorDoImovel > l.faixa.tetoDoImovelCentavos ? html`<div data-acima-do-teto>${nota({ tipo: 'alerta', texto: `Na ${l.faixa.nome} o imóvel vai ${l.faixa.tetoExplica}. Este passa disso.` })}</div>` : ''}`,
  })}</div>`;
}

/** As propostas (e o Minha Casa, Minha Vida, se tiver faixa), do menor para o maior total pago; sem proposta, o exemplo. */
function secaoDaComparacao(comparados, exemplo, mostrada) {
  if (!comparados.length) {
    return html`<div data-comparacao="0">${secao(TEXTOS.propostas, html`
      ${lista([{ titulo: exemplo.l.nome, sub: `${nomeDoSistema(exemplo.r.sistema)} · 1ª parcela ${dinheiro(exemplo.r.primeira)}`, lado: dinheiro(exemplo.r.totalPago), selos: selo('exemplo', 'exemplo'), dados: { linha: EXEMPLO } }])}
      <p class="mudo pequeno" data-dica-propostas>${TEXTOS.dica}</p>`, undefined, 'tabela')}</div>`;
  }
  const itens = comparados.map(({ proposta: l, r, menorTotal, menorParcela }, k) => ({
    titulo: `${k + 1}º ${l.nome}`,
    sub: `${textoDaTaxa(l)} · ${nomeDoSistema(r.sistema)} · 1ª parcela ${dinheiro(r.primeira)}${r.fase ? ` · na obra ${dinheiro(r.parcelaNaObra)}` : ''}`,
    lado: dinheiro(r.totalPago),
    selos: [menorTotal && comparados.length > 1 ? selo('confirmado', 'menor total') : '', menorParcela && comparados.length > 1 ? selo('confirmado', 'menor parcela') : '', l.id === MCMV ? seloDaLinha(l) : ''],
    acao: 'ver-linha',
    dados: { linha: l.id, total: r.totalPago, primeira: r.primeira, mostrada: l.id === mostrada ? 'sim' : 'nao' },
  }));
  return html`<div data-comparacao="${comparados.length}">${secao(TEXTOS.propostas, html`
    <p class="mudo pequeno">Do menor para o maior total pago, com as taxas que você digitou. Toque para ver uma.</p>
    ${lista(itens)}`, undefined, 'tabela')}</div>`;
}

function comoFuncionaDaTela(ref) {
  const fontes = Object.values(ref.fontes);
  return comoFunciona(html`<ul class="como-funciona-lista">
    <li><strong>SAC</strong>: a parte que abate a dívida é sempre igual; a parcela começa maior e cai todo mês. Paga menos juros no total.</li>
    <li><strong>PRICE</strong>: a parcela começa menor e fica quase igual (com a TR, sobe um pouco). Paga mais juros no total.</li>
    <li>${ref.obra.explica} A conta libera o terreno no primeiro mês e a obra em partes iguais, uma por mês.</li>
    <li>Valor financiado = obra + terreno − entrada − FGTS − desconto do governo.</li>
    <li>Total pago = tudo o que você paga ao banco depois da entrada: juros de obra, parcelas, seguros e tarifa. Não entram as tarifas de contrato e de avaliação.</li>
    <li>O app não tem a taxa de cada banco: compare as propostas que você recebeu. Seguros, TR e tarifa são estimativas: o banco calcula pela sua idade e pelo imóvel.</li>
    <li>Nada do que você escreve aqui é enviado ou guardado.</li>
  </ul>
  <p class="mudo pequeno"><strong>De onde vêm os números do governo</strong></p>
  <ul class="como-funciona-lista" data-fontes>${fontes.map((x) => html`<li>${x.nome}${x.mes ? ` (${nomeDoMes(x.mes)})` : ''}${x.situacao ? html`: <em>${x.situacao}</em>` : ''}.</li>`)}</ul>`);
}

/** Lê o formulário inteiro para a escolha (também ao adicionar ou tirar proposta, sem perder o que foi digitado). */
function lerTudo(ref, escolha, v) {
  const din = (t) => lerDinheiro(String(t ?? '').replace(/^\s*$/, '0'));
  escolha.valorObra = din(v.valorObra) ?? 0;
  escolha.valorTerreno = din(v.valorTerreno) ?? 0;
  escolha.entrada = din(v.entrada) ?? 0;
  escolha.fgts = din(v.fgts) ?? 0;
  escolha.subsidio = v.subsidio === undefined ? escolha.subsidio : din(v.subsidio) ?? 0;
  const faixaAntes = escolha.faixa;
  escolha.faixa = ref.mcmv.faixas.some((x) => x.id === v.faixa) ? v.faixa : '';
  if (escolha.faixa !== faixaAntes) escolha.ver = null;
  if (v.regiao === 'norteNordeste' || v.regiao === 'outras') escolha.regiao = v.regiao;
  const anos = lerNumero(v.anos);
  escolha.anos = anos && anos > 0 ? Math.min(anos, LIMITE_DE_MESES / 12) : escolha.anos;
  const obra = lerNumero(v.mesesDeObra);
  escolha.mesesDeObra = obra !== null && obra >= 0 ? Math.min(Math.round(obra), LIMITE_DE_MESES_DE_OBRA) : escolha.mesesDeObra;
  const pm = String(v.parcelaMaxima ?? '').trim() ? lerDinheiro(v.parcelaMaxima) : null;
  escolha.parcelaMaxima = pm && pm > 0 ? pm : null;
  escolha.comTR = v.comTR === true;
  const pctOu = (t, atual, max) => {
    const n = lerNumero(t);
    return n !== null && n >= 0 && n <= max ? n : atual;
  };
  escolha.tr = pctOu(v.tr, escolha.tr, 5);
  escolha.mip = pctOu(v.mip, escolha.mip, 1);
  escolha.dfi = pctOu(v.dfi, escolha.dfi, 1);
  const tarifa = din(v.tarifa);
  escolha.tarifa = tarifa !== null && tarifa <= 100_000 ? tarifa : escolha.tarifa;
  escolha.propostas = escolha.propostas.map((p, k) => {
    const banco = ref.bancos.some((b) => b.id === v[`p${k}-banco`]) ? v[`p${k}-banco`] : p.banco;
    const t = String(v[`p${k}-taxa`] ?? '').trim() ? lerNumero(v[`p${k}-taxa`]) : null;
    return {
      banco,
      taxa: t !== null && t >= 0 && t <= 50 ? t : null,
      sistema: v[`p${k}-sistema`] === 'price' ? 'price' : 'sac',
      comTR: v[`p${k}-tr`] === undefined ? p.comTR : v[`p${k}-tr`] === true,
    };
  });
}

// ───────────────────────── a tela ─────────────────────────

async function renderFinanciamento(ctx) {
  const ref = await bases.financiamento().catch(() => null);
  if (!ref) {
    ctx.mostrar(vazio({ icone: 'chaveDaCasa', titulo: 'Não deu para abrir o simulador', texto: 'Tente de novo daqui a pouco.' }));
    return;
  }
  const escolha = escolhaDaConta(ctx.conta && ctx.conta.id, ref);
  if (escolha.valorObra === null) {
    const doOrcamento = await valorDoOrcamento(ctx);
    escolha.valorObra = doOrcamento || 0;
    escolha.doOrcamento = Boolean(doOrcamento);
  }
  const entrada = entradaDaSimulacao(escolha, ref);

  let resultado = '';
  if (escolha.calculado) {
    const mcmv = linhaDoMcmv(ref, escolha);
    const linhas = [...(mcmv ? [mcmv] : []), ...linhasDasPropostas(ref, escolha)];
    const comparados = compararPropostas(entrada, linhas);
    const exemplo = { l: linhaDoExemplo(ref, escolha) };
    exemplo.r = simularLinha(entrada, exemplo.l);
    // A linha do cartão grande: a que a pessoa tocou, senão a de menor total, senão o exemplo.
    const tocada = comparados.find((x) => x.proposta.id === escolha.ver);
    const mostrada = tocada ? { l: tocada.proposta, r: tocada.r } : (comparados[0] ? { l: comparados[0].proposta, r: comparados[0].r } : exemplo);
    if (!mostrada.r.ok) {
      resultado = html`<div data-resultado-erro="${mostrada.r.erros[0]}">${nota({ tipo: mostrada.r.erros[0] === 'sem-financiamento' ? 'ok' : 'alerta', texto: textoDoErro(mostrada.r.erros) })}</div>`;
    } else {
      resultado = html`
        ${abas({ itens: [{ id: 'sac', rotulo: 'SAC' }, { id: 'price', rotulo: 'PRICE' }], ativa: mostrada.r.sistema, acao: 'sistema' })}
        ${cartaoDoResultado(mostrada.l, mostrada.r)}
        ${secaoDaComparacao(comparados, exemplo, mostrada.l.id)}`;
    }
    escolha.mostrada = mostrada.l.id;
  }

  ctx.mostrar(html`<div class="pilha financiamento" data-financiamento data-sistema="${escolha.sistema}">
    ${explica(TEXTOS.explica)}
    <div data-aviso-simulacao>${nota({ tipo: 'info', texto: TEXTOS.aviso })}</div>
    ${formulario(ref, escolha)}
    <div class="pilha" data-resultados>${resultado}</div>
    ${comoFuncionaDaTela(ref)}
  </div>`);
  if (escolha.rolar) {
    const alvo = ctx.raiz.querySelector(escolha.rolar);
    escolha.rolar = null;
    if (alvo && typeof alvo.scrollIntoView === 'function') alvo.scrollIntoView({ block: 'start' });
  }

  const formDe = (el) => ctx.raiz.querySelector('[data-form-financiamento]') || el.closest('form');
  ctx.acoes({
    simular: (form, evento, v) => {
      lerTudo(ref, escolha, v);
      escolha.doOrcamento = false;
      escolha.calculado = true;
      escolha.rolar = '[data-resultados]';
      ctx.atualizar();
    },
    'mais-proposta': (el) => {
      lerTudo(ref, escolha, lerFormulario(formDe(el)));
      if (escolha.propostas.length >= ref.propostasMaximo) return;
      escolha.propostas.push({ banco: ref.bancos[0].id, taxa: null, sistema: escolha.sistema, comTR: true });
      escolha.rolar = `[data-proposta="${escolha.propostas.length - 1}"]`;
      ctx.atualizar();
    },
    'tirar-proposta': (el) => {
      lerTudo(ref, escolha, lerFormulario(formDe(el)));
      const k = Number(el.dataset.k);
      escolha.propostas.splice(k, 1);
      escolha.ver = null;
      ctx.atualizar();
    },
    // SAC/PRICE: muda o sistema da linha do cartão grande (a proposta tocada, ou o padrão do exemplo e do governo).
    sistema: (el) => {
      const novo = el.dataset.id === 'price' ? 'price' : 'sac';
      const p = /^p\d+$/.test(String(escolha.mostrada)) ? escolha.propostas[Number(escolha.mostrada.slice(1))] : null;
      if (p) {
        if (p.sistema === novo) return;
        p.sistema = novo;
        escolha.ver = escolha.mostrada;
      } else {
        if (escolha.sistema === novo) return;
        escolha.sistema = novo;
      }
      ctx.atualizar();
    },
    'ver-linha': (el) => {
      escolha.ver = el.dataset.linha;
      escolha.rolar = '[data-resultados]';
      ctx.atualizar();
    },
  });
}

export const rotas = [
  { padrao: /^financiamento$/, titulo: TEXTOS.titulo, simulado: true, exemplo: false, render: renderFinanciamento },
];
