// O projeto da obra (Marco 5): a revisão aprovada mais nova, com arquivo, da disciplina de arquitetura (ou marcada
// pelo profissional como "projeto da obra"). Aparece em Projetos, nas Revisões e no Resumo da obra como
// "Projeto de <nome> · R02 · aprovado em 10/12". Imagem abre na tela, com zoom; PDF, DWG e DXF têm "Abrir ou baixar".
// Com ele, o desenho da tela da planta passa a ser o "estudo do app (antes do projeto)".

import { projetoDaObra } from '../../nucleo/revisoes.js';
import { html, botao, cartao, dataCurta, etiqueta } from '../../ui.js';
import { rotaDaRevisao, textoMudo } from './comum.js';
import { NOME_DO_TIPO } from './arquivo.js';

/**
 * "Projeto de Arquiteta Exemplo · R02 · aprovado em 10/12".
 * @param {{autor: string, rotulo: string, aprovadaEm: string|null}} p projetoDaObra
 */
export function textoDoProjetoDaObra(p) {
  if (!p) return '';
  return `Projeto de ${p.autor || 'Sem nome'} · ${p.rotulo} · aprovado em ${dataCurta(p.aprovadaEm)}`;
}

/**
 * Cartão do projeto da obra; vazio quando a obra ainda não tem (ou, com `dica`, um texto curto do que vai aparecer).
 * Com `info` (o arquivo lido pela tela), os botões já dizem o que acontece: "Ver na tela" (imagem, com zoom) ou
 * "Abrir ou baixar" (PDF, DWG e DXF). Sem `info`, um link só, para a tela do arquivo, que faz o mesmo.
 * @param {{obra: object, revisoes: object[], info?: {qual: string|null, nome?: string}|null, comLink?: boolean,
 *   dica?: boolean}} o
 */
export function cartaoDoProjetoDaObra(o) {
  const { obra, revisoes, info = null, comLink = true, dica = false } = o || {};
  if (!obra) return '';
  const p = projetoDaObra(revisoes || []);
  if (!p) {
    return dica ? html`<div data-projeto-da-obra="nenhum">${cartao({
      titulo: 'Projeto da obra',
      conteudo: textoMudo('Quando o arquiteto ou o engenheiro tiver uma revisão aprovada com o arquivo do projeto, ela vira o projeto da obra aqui.'),
    })}</div>` : '';
  }
  const rota = rotaDaRevisao(obra.id, p.revisao, 'arquivo');
  let acoes = '';
  if (comLink && rota) {
    if (info && info.qual === 'imagem') {
      acoes = botao({ rotulo: 'Ver na tela', href: `#${rota}`, icone: 'olho', largo: true, dados: { ver: 'projeto-da-obra' } });
    } else if (info && info.qual) {
      acoes = botao({ rotulo: 'Abrir ou baixar', acao: 'abrir-projeto-da-obra', icone: 'baixar', largo: true });
    } else {
      acoes = botao({ rotulo: 'Abrir o projeto', href: `#${rota}`, icone: 'documento', tipo: 'secundario', largo: true, dados: { ver: 'projeto-da-obra' } });
    }
  }
  const tipo = info && info.qual ? NOME_DO_TIPO[info.qual] : '';
  return html`<div data-projeto-da-obra="${p.revisao}">${cartao({
    titulo: 'Projeto da obra',
    selos: etiqueta('do profissional', 'ok'),
    conteudo: html`<p class="forte" data-texto-do-projeto>${textoDoProjetoDaObra(p)}</p>
      ${info && info.nome ? html`<p class="mudo pequeno revisoes-arquivo-nome">${info.nome}${tipo ? ` · ${tipo}` : ''}</p>` : ''}
      ${acoes ? html`<div class="acoes">${acoes}</div>` : ''}
      ${textoMudo('O desenho da tela da planta passa a ser o estudo do app (antes do projeto).')}`,
  })}</div>`;
}
