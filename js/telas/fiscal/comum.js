// Partes comuns da área fiscal ("Notas e contador", material do mês, dossiê e estimativa de impostos).
// Quem vê o quê (seção 4):
// - titular e consultor: a parte fiscal inteira, com os valores;
// - contador: a parte fiscal (notas, folha e material do mês), com o CPF pela regra do material do mês. Na tela ele
//   vê as listas sem os valores em reais: os valores dele estão no PDF e no CSV do material (veja VALORES_NA_TELA);
// - quem tem só "ver o cartão da nota" liberado: só o cartão "peça a nota em nome de…";
// - o resto: "Esta parte não é da sua função".

import * as dados from '../../dados.js';
import { html, cru, botao, vazio, selo, etiqueta } from '../../ui.js';
import { vale, rotulo } from '../../nucleo/modelo.js';
import { cpfNoMaterialDoMes, OBRA_DE_EXEMPLO, CPF_NAO_INFORMADO } from '../../nucleo/fiscal.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { formatarDia, formatarMes } from '../../nucleo/datas.js';

/**
 * O contador vê valores em reais na tela? A tabela da seção 4 diz "só notas e folha do mês". Por enquanto a tela
 * não mostra valor ao contador (o teste que percorre as rotas confere que papel sem "ver preços" não vê R$); os
 * valores dele vão no PDF e no CSV. Para mostrar na tela também, a integração liga esta chave e isenta as rotas
 * fiscais do contador naquele teste.
 */
export const VALORES_NA_TELA = Object.freeze({ contador: false });

/** Rota da área: rotaFiscal('abc', 'material-do-mes') → 'obra-abc-material-do-mes'. */
export function rotaFiscal(obraId, parte = 'fiscal') {
  return `obra-${obraId}-${parte}`;
}

/** Vê a parte fiscal (titular, consultor e contador). */
export function veFiscal(ctx) {
  return ctx.pode('verFiscal');
}

/** Vê os valores em reais na parte fiscal: quem vê a parte fiscal e os preços (titular e consultor). */
export function veValores(ctx) {
  if (!veFiscal(ctx)) return false;
  if (ctx.pode('verPrecos')) return true;
  return ctx.papel === 'contador' && VALORES_NA_TELA.contador === true;
}

/** Como o CPF da equipe aparece para quem está na tela, no material do mês: 'inteiro' ou 'mascarado'. */
export function modoDoCpf(ctx) {
  return cpfNoMaterialDoMes(ctx.papel, (ctx.atuante && ctx.atuante.permissoes) || []);
}

/** Quem pode abrir a tela da compra (a mesma regra da tela da compra): é lá que se anexa a nota. */
export function abreACompra(ctx) {
  return ctx.pode('verPrecos') || ctx.pode('registrarCompra') || ctx.pode('confirmarChegada') || ctx.pode('anexarNota');
}

/**
 * Registros da obra que o material do mês usa. A equipe vem com quem foi removido: a pessoa paga e depois tirada da
 * equipe continua com o nome no material do mês e no dossiê (a remoção apaga só CPF e Pix). Compras, pagamentos e
 * vales removidos continuam fora.
 */
export async function lerRegistros(obraId) {
  const [compras, pagamentos, vales, equipe] = await Promise.all(
    ['compras', 'pagamentos', 'vales', 'equipe'].map((c) => dados.listar(c, { obra: obraId, removidos: c === 'equipe' })),
  );
  return { compras, pagamentos, vales, equipe };
}

/** Documentos de material já gerados da obra (coleção fiscal). */
export async function lerGerados(obraId) {
  return (await dados.listar('fiscal', { obra: obraId })).filter(vale);
}

/** Selos da obra no topo das telas fiscais: obra de exemplo e obra fechada. */
export function selosDaObra(obra) {
  return [
    obra && obra.exemplo === true ? selo('exemplo', OBRA_DE_EXEMPLO) : '',
    obra && obra.situacao === 'fechada' ? etiqueta('fechada') : '',
  ].filter(Boolean);
}

/** Etiqueta da situação fiscal de uma compra. */
export function etiquetaFiscal(situacao) {
  const s = ['com-nota', 'sem-nota', 'nota-outro-nome'].includes(situacao) ? situacao : 'sem-nota';
  return etiqueta(rotulo('situacaoFiscal', s), s === 'com-nota' ? 'ok' : 'alerta');
}

/** "material" ou "serviço". */
export function nomeDoTipo(tipo) {
  return rotulo('tipoDeCompra', tipo === 'servico' ? 'servico' : 'material');
}

/** Mês por extenso com a primeira letra maiúscula, para começo de linha ou opção: "Março de 2027". */
export function mesPorExtenso(mes) {
  const t = formatarMes(mes);
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

/** Mês por extenso no meio da frase, em minúscula: "Material do mês de março de 2027" (conferência da junção A1). */
export function mesNaFrase(mes) {
  return formatarMes(mes);
}

/**
 * Escolha do mês (lista de meses). Ao trocar, chama a ação `acao` de ctx.acoes com o campo.
 * @param {string[]} meses 'AAAA-MM', na ordem em que aparecem
 * @param {string} atual
 * @param {string} acao
 */
export function escolhaDoMes(meses, atual, acao) {
  const id = `fiscal-${acao}`;
  return html`<div class="campo fiscal-escolha-mes">
    <label class="campo-rotulo" for="${id}">Mês</label>
    <select class="entrada" id="${id}" name="mes" data-mudou="${acao}">${meses.map((m) => html`<option value="${m}"${m === atual ? cru(' selected') : ''}>${mesPorExtenso(m)}</option>`)}</select>
  </div>`;
}

const NOME_DA_PENDENCIA = Object.freeze({
  'sem-nota': 'Compra sem nota',
  'nota-outro-nome': 'Nota em outro nome',
  'sem-recibo': 'Pagamento sem recibo',
  'nota-incompleta': 'Nota sem número ou sem CNPJ da loja',
  'valor-da-nota-diferente': 'Valor da nota diferente do valor da compra',
  'cpf-nao-informado': CPF_NAO_INFORMADO,
});

/**
 * Texto de uma pendência ou de um aviso do material, para a tela. Quem vê valores lê o texto do material (com o
 * valor); quem não vê, um texto montado sem valor em reais.
 * @param {{tipo: string, texto: string, alvo: string}} item
 * @param {ReturnType<typeof import('../../nucleo/fiscal.js').materialDoMes>} material
 * @param {boolean} comValor
 * @returns {string}
 */
export function textoDoItem(item, material, comValor) {
  if (comValor) return item.texto;
  const nome = NOME_DA_PENDENCIA[item.tipo] || item.tipo;
  if (item.tipo === 'sem-recibo') {
    const linha = material.folha.find((f) => f.pagamento === item.alvo);
    return [nome, linha && linha.nome, linha && formatarDia(linha.pagoEm)].filter(Boolean).join(' · ');
  }
  if (item.tipo === 'cpf-nao-informado') {
    const linha = [...material.folha, ...material.vales].find((f) => f.pessoa === item.alvo);
    return [nome, linha && linha.nome].filter(Boolean).join(' · ');
  }
  const registro = [...material.notasDeMaterial, ...material.notasDeServico, ...material.comprasSemNota].find((r) => r.compra === item.alvo);
  return [nome, registro && (registro.lojaNome || 'loja não informada'), registro && formatarDia(registro.data)].filter(Boolean).join(' · ');
}

/** Valor em reais, ou nada para quem não vê valores. */
export function valorSeVe(comValor, centavos) {
  return comValor ? formatarReais(centavos) : '';
}

/**
 * Tela de "esta parte não é da sua função", com o caminho de volta.
 * @param {object} ctx
 * @param {string} texto
 */
export function semFuncao(ctx, texto) {
  return vazio({
    icone: 'notaFiscal',
    titulo: 'Esta parte não é da sua função',
    texto,
    acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${ctx.obraId}`, tipo: 'secundario' }),
  });
}

/**
 * Para as outras áreas usarem com o contador: a parte que ele abriu não é da função dele, e o botão leva para a parte
 * fiscal, que é a dele.
 * @param {object} ctx contexto da tela
 * @param {{id: string}|null} [obra] a obra (padrão: a da tela)
 */
export function naoEDaSuaFuncao(ctx, obra) {
  const id = (obra && obra.id) || (ctx && ctx.obraId) || '';
  return html`<div data-nao-e-da-sua-funcao>${vazio({
    icone: 'notaFiscal',
    titulo: 'Esta parte não é da sua função',
    texto: ctx && ctx.papel === 'contador'
      ? 'Como contador, você vê as notas, a folha do mês e o material do mês da obra.'
      : 'Esta parte fica com outras pessoas da obra.',
    acoes: id ? botao({ rotulo: 'Abrir Notas e contador', href: `#${rotaFiscal(id)}`, tipo: 'secundario', icone: 'notaFiscal' }) : '',
  })}</div>`;
}
