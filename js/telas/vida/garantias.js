// Garantias da casa (seção 5.10): arquivo, o que cobre e até quando. Ficam ligadas à obra e à casa.
// Sem regra legal: o app guarda o que a pessoa digitar, sem sugerir data nem cobertura.
// O contrato (seção 7.1) não tem coleção de garantias: cada garantia é um registro de `documentos` da obra com
// tipo "garantia" (situação "feito"), que sincroniza e entra no backup como os outros documentos. Nenhum passo da
// documentação (dados/documentacao.json) usa esse tipo, e a lista de passos só lê os tipos dos passos.
// Anexar garantia é ação que vale também com a obra no arquivo (js/nucleo/papeis.js, ACOES_NO_ARQUIVO).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import {
  html, botao, campo, folha, aviso, escolherArquivo, reduzirImagem, selo, data as dataNaTela,
} from '../../ui.js';

const DIA = /^\d{4}-\d{2}-\d{2}$/;

/** O tipo do registro de `documentos` que guarda uma garantia. */
export const TIPO_GARANTIA = 'garantia';
const eGarantia = (d) => Boolean(d && d.tipo === TIPO_GARANTIA);
const limpar = (texto, maximo) => String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, maximo);

/** Garantias de uma casa (de todas as obras dela), da mais nova para a mais antiga. */
export function garantiasDaCasa(casaId) {
  if (!dados.idValido(casaId)) return Promise.resolve([]);
  return dados.listar('documentos', { onde: (g) => eGarantia(g) && g.casa === casaId, ordem: '-criadoEm' });
}

/** Garantias de uma obra, da mais nova para a mais antiga. */
export function garantiasDaObra(obraId) {
  return dados.listar('documentos', { obra: obraId, onde: eGarantia, ordem: '-criadoEm' });
}

/**
 * Linhas das garantias. Com `podeAbrir(g)` verdadeiro, a linha ganha o endereço do arquivo (abre em outra aba).
 * @param {object[]} garantias
 * @param {{podeAbrir?: (g: object) => boolean, nomeDaObra?: (g: object) => string}} [o]
 */
export async function listaDeGarantias(garantias, o = {}) {
  if (!garantias.length) return html`<p class="mudo" data-sem-garantias>Nenhuma garantia anexada.</p>`;
  const linhas = await Promise.all(garantias.map(async (g) => {
    const abre = typeof o.podeAbrir === 'function' ? o.podeAbrir(g) : false;
    const endereco = abre && g.arquivo ? await dados.enderecoDoArquivo(g.arquivo).catch(() => null) : null;
    const sub = [g.ate && DIA.test(g.ate) ? `Até ${dataNaTela(g.ate)}` : 'Sem data informada', o.nomeDaObra ? o.nomeDaObra(g) : ''].filter(Boolean).join(' · ');
    const dentro = html`<span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${g.oQueCobre || 'Garantia'}</span><span class="lista-sub">${sub}</span>${g.simulado ? html`<span class="selos">${selo('simulado')}</span>` : ''}</span></span>`;
    return endereco && typeof endereco === 'string' && endereco.startsWith('blob:')
      ? html`<li data-garantia="${g.id}"><a class="lista-item lista-toque" href="${endereco}" target="_blank" rel="noopener" download="${g.arquivoNome || 'garantia'}">${dentro}</a></li>`
      : html`<li data-garantia="${g.id}"><div class="lista-item">${dentro}</div></li>`;
  }));
  return html`<ul class="lista" data-garantias>${linhas}</ul>`;
}

/**
 * Abre a folha "Anexar garantia". Grava em `documentos` { obra, tipo: "garantia", situacao: "feito", arquivo,
 * arquivoNome, oQueCobre, ate, lembrarEm: null, casa, compra, quemNome, quando }.
 * Antes de gravar, passa por podeFazer('anexarGarantia') na obra escolhida.
 * @param {{obras: {id: string, nome: string}[], casaId: string|null, aoGuardar?: () => void}} o
 *   obras: as obras em que a pessoa pode anexar (a primeira vem escolhida)
 * @returns {Promise<object|null>} a garantia gravada, ou null
 */
export function abrirFolhaDeGarantia(o) {
  const obras = (o.obras || []).filter((x) => x && dados.idValido(x.id));
  if (!obras.length) {
    aviso('Você não pode anexar garantia nas obras desta casa.', { tipo: 'erro' });
    return Promise.resolve(null);
  }
  let escolhido = null;
  const f = folha({
    titulo: 'Anexar garantia',
    conteudo: html`<form class="pilha" data-acao="guardar-garantia" data-form-garantia novalidate>
      ${obras.length > 1 ? campo({ rotulo: 'De qual obra', nome: 'obra', tipo: 'select', valor: obras[0].id, opcoes: obras.map((x) => ({ valor: x.id, rotulo: x.nome || 'Obra' })) }) : html`<input type="hidden" name="obra" value="${obras[0].id}">`}
      <div class="pilha-p">
        ${botao({ rotulo: 'Foto ou PDF da garantia', acao: 'escolher-garantia', tipo: 'secundario', icone: 'documento', largo: true })}
        <p class="mudo pequeno" data-garantia-escolhida>Aceita foto e PDF.</p>
      </div>
      ${campo({ rotulo: 'O que cobre', nome: 'oQueCobre', maximo: 120, exemplo: 'Ex.: aquecedor da área de serviço' })}
      ${campo({ rotulo: 'Até quando (se souber)', nome: 'ate', tipo: 'date' })}
      <p class="campo-erro" data-erro hidden>Escolha o arquivo e diga o que a garantia cobre.</p>
      <div class="folha-acoes">
        ${botao({ rotulo: 'Guardar a garantia', envia: true, largo: true, icone: 'certo' })}
        ${botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      'escolher-garantia': async () => {
        const arquivo = await escolherArquivo({ aceita: 'image/*,application/pdf' });
        if (!arquivo) return;
        escolhido = arquivo;
        const onde = f.raiz.querySelector('[data-garantia-escolhida]');
        if (onde) onde.textContent = `Arquivo: ${arquivo.name || 'escolhido'}`;
      },
      'guardar-garantia': async (form, evento, v) => {
        const erro = form.querySelector('[data-erro]');
        const oQueCobre = limpar(v.oQueCobre, 120);
        const obra = obras.find((x) => x.id === v.obra) || null;
        if (!escolhido || !oQueCobre || !obra) {
          erro.hidden = false;
          return;
        }
        erro.hidden = true;
        const d = await permissoes.podeFazer('anexarGarantia', { obra: obra.id });
        if (!d.ok) {
          aviso(d.texto || 'Você não pode anexar garantia nesta obra.', { tipo: 'erro' });
          return;
        }
        const pronto = /^image\//.test(escolhido.type || '') ? await reduzirImagem(escolhido) : escolhido;
        const arquivo = await dados.gravarArquivo(pronto, { nome: escolhido.name || 'garantia' });
        const doc = await dados.gravar('documentos', {
          obra: obra.id,
          tipo: TIPO_GARANTIA,
          situacao: 'feito',
          lembrarEm: null,
          casa: o.casaId || null,
          arquivo,
          arquivoNome: limpar(escolhido.name || 'garantia', 120),
          oQueCobre,
          ate: DIA.test(v.ate || '') ? v.ate : null,
          compra: null,
          quemNome: (await sessao.atuante(obra.id))?.nome || '',
          quando: tempo.agora(),
        });
        await sessao.registrar(obra.id, 'anexou garantia', `documentos/${doc.id}`);
        aviso('Garantia guardada.', { tipo: 'ok' });
        f.fechar(doc);
        if (typeof o.aoGuardar === 'function') o.aoGuardar(doc);
      },
    },
  });
  return f.fechada;
}

/** Linha de lista com o botão "Anexar garantia" (para quem pode). */
export function botaoDeGarantia() {
  return botao({ rotulo: 'Anexar garantia', acao: 'anexar-garantia', tipo: 'secundario', icone: 'mais', largo: true });
}

