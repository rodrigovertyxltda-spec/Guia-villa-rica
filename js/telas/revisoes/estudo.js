// "Mandar o estudo para o profissional" (Marco 5): o titular que já abriu a planta arquitetônica entrega ao
// arquiteto ou engenheiro o PDF e o DXF do estudo da planta (o mesmo desenho da tela da planta), com o recado
// "Estudo do app para você começar o projeto." Sem a planta completa aberta, o botão leva à tela da planta, que
// mostra o custo. Nada é gravado aqui: só os arquivos saem (compartilhamento do sistema ou download).
// No iPhone o compartilhamento precisa do toque: primeiro "Preparar os arquivos", depois um toque em cada "Enviar".

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import { gastoJaFeito } from '../../nucleo/tijolos.js';
import { plantaSeAplica, AVISO_DA_PLANTA } from '../../nucleo/planta.js';
import { projetoDaObra } from '../../nucleo/revisoes.js';
import { vale } from '../../nucleo/modelo.js';
import { entregarArquivo } from '../../compartilhar.js';
import { html, botao, cartao, nota, data, dataHora } from '../../ui.js';
import {
  ACAO_DA_PLANTA, alvoDaPlanta, rotaDaPlanta, assinaturaDaEntrada, entradaParaPlanta, pdfDaPlanta, dxfDoAndar,
} from '../obra/planta.js';
import { textoMudo } from './comum.js';

/** O recado que vai junto com os arquivos. */
export const TEXTO_DO_ESTUDO = 'Estudo do app para você começar o projeto.';

/** Sem opção de planta escolhida. */
export const ESCOLHA_A_PLANTA = 'Escolha uma opção de planta primeiro.';

// Arquivos já montados, por obra e opção (valem enquanto o app está aberto): o toque em "Enviar" usa o pronto.
const prontos = new Map();

function tipoDaObra(obra) {
  return String((obra && (obra.tipo || (obra.parametros && obra.parametros.tipo))) || '');
}

/**
 * A opção de planta guardada na obra, conferida com as medidas de agora.
 * @param {object} obra
 * @param {{locais?: object[], modelo?: object|null}} [lido] o que a tela já leu (senão, lê aqui)
 * @returns {Promise<{situacao: 'sem-planta'|'sem-opcao'|'mudaram'|'ok', opcao: object|null, escolhidaEm: string|null,
 *   modelo: object|null, locais: object[]}>}
 */
export async function plantaDaObra(obra, lido = {}) {
  const tipo = tipoDaObra(obra);
  if (!obra || !plantaSeAplica(tipo).aplica) return { situacao: 'sem-planta', opcao: null, escolhidaEm: null, modelo: null, locais: [] };
  const [modelo, locais] = await Promise.all([
    lido.modelo !== undefined ? lido.modelo : bases.modelo(tipo).catch(() => null),
    lido.locais || dados.listar('locais', { obra: obra.id }),
  ]);
  const guardada = obra.planta && typeof obra.planta === 'object' ? obra.planta : null;
  const opcao = guardada && guardada.opcao && Array.isArray(guardada.opcao.pavimentos) && guardada.opcao.pavimentos.length ? guardada.opcao : null;
  if (!opcao) return { situacao: 'sem-opcao', opcao: null, escolhidaEm: null, modelo, locais };
  const agora = assinaturaDaEntrada(entradaParaPlanta(obra, modelo, locais.filter(vale)));
  const mudaram = Boolean(guardada.assinatura) && guardada.assinatura !== agora;
  return { situacao: mudaram ? 'mudaram' : 'ok', opcao, escolhidaEm: guardada.escolhidaEm || null, modelo, locais };
}

/** A planta completa já foi aberta nesta obra (a obra marca, ou o gasto com o alvo da obra está no extrato)? */
export async function plantaCompletaAberta(obra) {
  if (obra && obra.planta && obra.planta.arquitetonicaEm) return true;
  try {
    const movimentos = await permissoes.extrato(obra.titular);
    return Boolean(gastoJaFeito(movimentos, ACAO_DA_PLANTA, alvoDaPlanta(obra.id)));
  } catch {
    return false;
  }
}

/**
 * O que o cartão precisa: só para o titular e em obra com planta.
 * @returns {Promise<null | {situacao: string, opcao: object|null, liberada: boolean, antesDoProjeto: boolean}>}
 */
export async function estadoDoEstudo(ctx, obra, revisoes) {
  if (!obra || ctx.papel !== 'titular') return null;
  const planta = await plantaDaObra(obra);
  if (planta.situacao === 'sem-planta') return null;
  const liberada = planta.situacao === 'ok' ? await plantaCompletaAberta(obra) : false;
  return { situacao: planta.situacao, opcao: planta.opcao, liberada, antesDoProjeto: Boolean(projetoDaObra(revisoes || [])) };
}

/** Os arquivos do estudo: o PDF (todos os andares) e um DXF por andar. */
function arquivosDaOpcao(opcao) {
  const lista = [{ chave: 'pdf', rotulo: 'Enviar o PDF' }];
  opcao.pavimentos.forEach((p, i) => {
    lista.push({ chave: `dxf-${i}`, rotulo: opcao.pavimentos.length > 1 ? `Enviar o DXF (${p.nome})` : 'Enviar o DXF' });
  });
  return lista;
}

function chaveDoPronto(obra, opcao, chave) {
  return `${obra.id}|${opcao.assinatura || opcao.id}|${chave}`;
}

/**
 * O cartão "Mandar o estudo para o profissional" (vazio quando não vale para quem vê).
 * @param {{obra: object, estado: object|null}} o
 */
export function cartaoDoEstudo({ obra, estado }) {
  if (!estado) return '';
  const rota = `#${rotaDaPlanta(obra.id)}`;
  let conteudo;
  if (estado.situacao === 'sem-opcao') {
    conteudo = html`<div data-estudo="sem-opcao">${nota({ tipo: 'info', texto: ESCOLHA_A_PLANTA })}</div>
      <div class="acoes">${botao({ rotulo: 'Abrir a planta', href: rota, icone: 'compasso', tipo: 'secundario', largo: true })}</div>`;
  } else if (estado.situacao === 'mudaram') {
    conteudo = html`<div data-estudo="mudaram">${nota({ tipo: 'alerta', texto: 'As medidas da obra mudaram depois da escolha. Escolha a opção de novo na planta.' })}</div>
      <div class="acoes">${botao({ rotulo: 'Abrir a planta', href: rota, icone: 'compasso', tipo: 'secundario', largo: true })}</div>`;
  } else if (!estado.liberada) {
    conteudo = html`<div data-estudo="sem-liberar">${textoMudo('O PDF e o DXF do estudo saem da planta completa. Na tela da planta você vê o custo para abrir.')}</div>
      <div class="acoes">${botao({ rotulo: 'Ver a planta completa', href: rota, icone: 'compasso', largo: true, dados: { estudo: 'liberar' } })}</div>`;
  } else {
    const arquivos = arquivosDaOpcao(estado.opcao);
    const preparados = arquivos.every((a) => prontos.has(chaveDoPronto(obra, estado.opcao, a.chave)));
    conteudo = html`<div class="pilha-p" data-estudo="liberada">
      ${textoMudo(`Vai com o recado: “${TEXTO_DO_ESTUDO}”`)}
      ${nota({ tipo: 'alerta', texto: AVISO_DA_PLANTA })}
      <div class="acoes revisoes-acoes" data-estudo-arquivos>
        ${preparados
    ? arquivos.map((a, i) => botao({ rotulo: a.rotulo, acao: 'estudo-enviar', icone: 'enviar', tipo: i ? 'secundario' : 'primario', largo: true, dados: { arquivo: a.chave } }))
    : botao({ rotulo: 'Preparar os arquivos', acao: 'estudo-preparar', icone: 'documento', largo: true })}
      </div>
      <div data-estudo-estado aria-live="polite"></div>
    </div>`;
  }
  return html`<div data-mandar-estudo>${cartao({
    titulo: 'Mandar o estudo para o profissional',
    sub: `Opção ${estado.opcao ? estado.opcao.id : '—'}${estado.antesDoProjeto ? ' · estudo do app (antes do projeto)' : ''}`,
    conteudo,
  })}</div>`;
}

/**
 * Liga os toques do cartão. Chame depois do ctx.mostrar, na mesma tela.
 * @param {object} ctx
 * @param {object} obra
 * @param {object|null} estado
 */
export function ligarEstudo(ctx, obra, estado) {
  if (!estado || estado.situacao !== 'ok' || !estado.liberada) return;
  const opcao = estado.opcao;
  const lugar = () => ctx.raiz.querySelector('[data-mandar-estudo] [data-estudo-estado]');
  ctx.acoes({
    'estudo-preparar': async (el) => {
      el.disabled = true;
      if (lugar()) lugar().innerHTML = nota({ tipo: 'info', texto: 'Montando os arquivos…' }).toString();
      const agora = tempo.agora();
      const o = {
        titulo: 'Planta baixa', data: data(agora), dia: tempo.diaLocal(), quando: dataHora(agora),
        antesDoProjeto: estado.antesDoProjeto, simulado: sessao.emVerComo(),
      };
      try {
        const pdf = await pdfDaPlanta(opcao, o);
        prontos.set(chaveDoPronto(obra, opcao, 'pdf'), { blob: pdf.blob, nome: pdf.nome });
        opcao.pavimentos.forEach((p, i) => {
          const dxf = dxfDoAndar(opcao, i, o);
          prontos.set(chaveDoPronto(obra, opcao, `dxf-${i}`), { blob: dxf.blob, nome: dxf.nome });
        });
      } catch (erro) {
        console.error('Erro ao montar o estudo:', erro);
        el.disabled = false;
        if (lugar()) lugar().innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para montar os arquivos. Tente de novo.' }).toString();
        return;
      }
      const caixa = ctx.raiz.querySelector('[data-mandar-estudo] [data-estudo-arquivos]');
      if (caixa) {
        caixa.innerHTML = html`${arquivosDaOpcao(opcao).map((a, i) => botao({ rotulo: a.rotulo, acao: 'estudo-enviar', icone: 'enviar', tipo: i ? 'secundario' : 'primario', largo: true, dados: { arquivo: a.chave } }))}`.toString();
        const primeiro = caixa.querySelector('[data-acao=estudo-enviar]');
        if (primeiro) primeiro.focus({ preventScroll: true });
      }
      if (lugar()) lugar().innerHTML = nota({ tipo: 'ok', texto: 'Arquivos prontos. Toque em cada um para enviar.' }).toString();
    },
    'estudo-enviar': async (el) => {
      const pronto = prontos.get(chaveDoPronto(obra, opcao, el.dataset.arquivo));
      if (!pronto) return;
      const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: 'Estudo da planta', texto: TEXTO_DO_ESTUDO, avisar: false });
      if (!lugar()) return;
      if (r.como === 'indisponivel') {
        lugar().innerHTML = nota({ tipo: 'perigo', titulo: 'O arquivo não saiu.', texto: r.texto || 'Este aparelho não deixou enviar o arquivo.' }).toString();
      } else if (r.como !== 'desistiu') {
        lugar().innerHTML = html`<div data-estudo-entregue="${el.dataset.arquivo}">${nota({ tipo: 'ok', texto: r.zip ? `${r.texto} Mande o .zip para o profissional.` : (r.como === 'baixado' ? 'Arquivo salvo no aparelho: mande para o profissional.' : 'Arquivo enviado.') })}</div>`.toString();
      }
    },
  });
}
