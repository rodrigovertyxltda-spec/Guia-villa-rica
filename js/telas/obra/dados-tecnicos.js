// Cartão "Sobre o material" no detalhe do item da obra: os dados técnicos do catálogo (dados/materiais.json,
// campo dadosTecnicos) dos materiais ligados ao insumo do item. Consumo por m², peças por m², consumo por demão e
// medida, cada um com a fonte e o rendimento de uma embalagem quando dá para tirar da embalagem.
// É só explicação: nenhuma conta da obra lê estes números, e a lista e o orçamento não mudam.
// Dado de estrutura (e todo o aço) não mostra número: explica e manda conferir com o engenheiro.

import { materiaisComDadosTecnicos, fraseDoDadoTecnico, CONFIRME_COM_O_ENGENHEIRO } from '../../nucleo/materiais.js';
import { AVISO_ESTRUTURAL } from '../../nucleo/estimador.js';
import { rotaDasFontes } from '../../nucleo/fontes.js';
import { html, cartao, nota, selo, botao } from '../../ui.js';

/** Rota da biblioteca de fontes inteira (quando o cartão não sabe a fonte). */
export const ROTA_DAS_FONTES = 'fontes';

/**
 * A rota do link do cartão: a biblioteca já aberta nas fontes deste material (uma ou algumas, pela chave neutra de
 * js/nucleo/fontes.js), não a lista inteira; sem fonte conhecida, a lista inteira.
 * @param {string[]} fontes os ids das fontes do material
 * @returns {string}
 */
export function rotaDasFontesDoMaterial(fontes) {
  const ids = (fontes || []).filter((id) => typeof id === 'string' && id);
  return ids.length ? rotaDasFontes(ids) : ROTA_DAS_FONTES;
}

/** Frase do rodapé do cartão: o dado é para entender, não entra na conta. */
export const SO_EXPLICACAO = 'Dado de referência para entender o material. Confira também a embalagem do produto que comprar. A lista e as contas da obra não mudam com ele.';

/**
 * Junta os materiais que dizem a mesma coisa (as telhas cerâmicas, as bitolas de aço) num bloco só.
 * Regra pura, sem tela: devolve os blocos na ordem do catálogo.
 * @param {{material: object, dados: object[]}[]} ligados de materiaisComDadosTecnicos
 * @returns {{nomes: string[], estrutural: boolean, frases: object[]}[]}
 */
export function blocosDosDadosTecnicos(ligados) {
  const blocos = new Map();
  for (const { material, dados } of ligados || []) {
    const frases = [];
    const vistas = new Set();
    for (const d of dados) {
      const f = fraseDoDadoTecnico(d, material);
      if (!f) continue;
      const chave = JSON.stringify(f);
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      frases.push(f);
    }
    if (!frases.length) continue;
    const chave = JSON.stringify(frases);
    const bloco = blocos.get(chave);
    if (bloco) bloco.nomes.push(material.nome);
    else blocos.set(chave, { nomes: [material.nome], estrutural: frases.some((f) => f.estrutural), frases });
  }
  return [...blocos.values()];
}

const fraseNaTela = (f) => (f.estrutural
  ? html`<p data-dado-tecnico="estrutura">${f.texto}</p>`
  : html`<div class="pilha-p" data-dado-tecnico>
      <p>${f.texto}</p>
      ${f.rende ? html`<p class="forte" data-rende>${f.rende}</p>` : ''}
      <p class="mudo pequeno" data-fonte="${f.fonteId}">Fonte: ${f.fonte}.</p>
    </div>`);

/**
 * O cartão "Sobre o material" do item, ou nada quando nenhum material do catálogo ligado ao insumo tem dado técnico.
 * @param {{codigo?: string}} item item da obra (o código é o insumo das composições)
 * @param {{jaAvisouEstrutura?: boolean, catalogo?: object}} [o] jaAvisouEstrutura: a tela já mostrou o aviso de
 *   estrutura da etapa (aqui fica só o "Confirme com o engenheiro.")
 */
export async function cartaoDosDadosTecnicos(item, { jaAvisouEstrutura = false, catalogo } = {}) {
  if (!item || typeof item.codigo !== 'string' || !item.codigo) return '';
  // bases.js só quando precisa ler o catálogo (a regra do cartão roda também no Node, com o catálogo passado)
  const lido = catalogo || await (await import('../../bases.js')).materiaisOuNada();
  if (!lido) return '';
  const blocos = blocosDosDadosTecnicos(materiaisComDadosTecnicos(item.codigo, lido));
  if (!blocos.length) return '';
  const comNomes = blocos.length > 1;
  const estrutura = blocos.some((b) => b.estrutural);
  const fontes = [...new Set(blocos.flatMap((b) => b.frases.map((f) => f.fonteId)))];
  return cartao({
    titulo: 'Sobre o material',
    sub: 'Dados técnicos de referência, com a fonte',
    selos: selo('exemplo', 'exemplo'),
    conteudo: html`<div class="pilha" data-dados-tecnicos>
      ${blocos.map((b) => html`<div class="pilha-p" data-bloco-tecnico>
        ${comNomes ? html`<p class="forte" data-material-tecnico>${b.nomes.join('; ')}</p>` : ''}
        ${b.frases.map(fraseNaTela)}
      </div>`)}
      ${estrutura ? nota({
        tipo: 'alerta',
        titulo: jaAvisouEstrutura ? '' : 'Estrutura:',
        texto: jaAvisouEstrutura ? CONFIRME_COM_O_ENGENHEIRO : `${AVISO_ESTRUTURAL}. ${CONFIRME_COM_O_ENGENHEIRO}`,
      }) : ''}
      <p class="mudo pequeno">${SO_EXPLICACAO}</p>
    </div>`,
    rodape: botao({
      // só estrutura não mostra número: o link leva às fontes do mesmo jeito
      rotulo: blocos.every((b) => b.estrutural) ? 'Ver as fontes deste material' : 'De onde vêm estes números', href: `#${rotaDasFontesDoMaterial(fontes)}`, tipo: 'texto', icone: 'info', dados: { fontes: fontes.join(' ') },
    }),
  });
}
