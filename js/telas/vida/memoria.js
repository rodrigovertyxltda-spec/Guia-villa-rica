// Memória da casa (seção 5.10): projetos finais (os do pacote também), fotos de canos e fios, notas e garantias de
// todas as obras da casa. Entra na tela da casa (js/telas/casa.js).
// Cada obra mostra só o que o papel da pessoa nela deixa ver: valor de nota só para quem vê preços naquela obra.
// Em "ver como", só a obra simulada entra (a pessoa simulada pode não estar nas outras obras da casa).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import { pode as podeNoPapel } from '../../nucleo/papeis.js';
import { html, cru, lista, secao, botao, nota, dinheiro, dataCurta, data as dataNaTela, etiqueta } from '../../ui.js';
import { fotosDeEmbutidosDaCasa } from '../fotos/embutidos.js';
import { enderecosDasFotos, miniatura } from '../fotos/comum.js';
import { garantiasDaCasa, listaDeGarantias, abrirFolhaDeGarantia } from './garantias.js';
import { tipoDoArquivo } from '../revisoes/acoes.js';
import { rotaDaRevisao, nomeDaDisciplina } from '../revisoes/comum.js';
import { nomeDaRevisao } from '../../nucleo/revisoes.js';
import { rotaDoEnxoval } from './enxoval.js';
import { emEstimativa } from '../../nucleo/fase.js';

const COMPRA_SEM_NOTA = ['sem-nota', 'nota-outro-nome'];
const PROJETOS_ABERTOS = 12;

function papelPode(c, acao) {
  return Boolean(c && c.atuante && podeNoPapel(c.atuante.papel, c.atuante.permissoes, acao));
}

/** Projetos finais de uma obra: as pranchas do pacote e, das revisões, só a mais nova de cada disciplina. */
function projetosFinais(projetos) {
  const maisNova = new Map();
  for (const p of projetos) {
    if (p.origem !== 'revisao') continue;
    const chave = p.disciplina || p.disciplinaNome || '';
    const atual = maisNova.get(chave);
    if (!atual || String(p.codigo || '') > String(atual.codigo || '')) maisNova.set(chave, p);
  }
  return projetos.filter((p) => p.origem !== 'revisao' || maisNova.get(p.disciplina || p.disciplinaNome || '') === p);
}

/**
 * Revisões aprovadas com o projeto em PDF ou DWG, no formato de um projeto "de revisão". A aprovação só grava em
 * `projetos` o arquivo em imagem (o visor com zoom é de imagem); estas entram na memória com "Abrir ou baixar", na
 * tela do arquivo da revisão. O contador não vê revisões.
 */
async function revisoesEmArquivo(obra, c) {
  if (!c || !c.atuante || c.atuante.papel === 'contador') return [];
  const aprovadas = await dados.listar('revisoes', { obra: obra.id, onde: (r) => r.situacao === 'aprovada' && Boolean(r.arquivo) });
  const saida = [];
  for (const r of aprovadas) {
    const info = await dados.infoArquivo(r.arquivo);
    const tipo = info ? tipoDoArquivo({ type: info.tipo, name: info.nome }) : null;
    if (tipo !== 'pdf' && tipo !== 'dwg') continue;
    saida.push({
      id: r.id,
      obra: obra.id,
      codigo: nomeDaRevisao(r),
      titulo: info.nome || `Projeto de ${nomeDaDisciplina(r.disciplina)}`,
      disciplina: r.disciplina,
      disciplinaNome: nomeDaDisciplina(r.disciplina),
      origem: 'revisao',
      formato: tipo,
      rota: rotaDaRevisao(obra.id, r.id, 'arquivo'),
    });
  }
  return saida;
}

/**
 * As obras da casa que entram na memória, com o contexto de permissão de cada uma.
 * @returns {Promise<{obra: object, c: object}[]>}
 */
async function obrasDaMemoria(casaId, obrasVistas) {
  const v = sessao.verComo();
  const obras = v ? obrasVistas.filter((o) => o.id === v.obra) : obrasVistas;
  const contextos = await Promise.all(obras.map((o) => permissoes.contexto(o.id)));
  return obras.map((obra, i) => ({ obra, c: contextos[i] })).filter((x) => x.c && x.c.atuante);
}

/**
 * Seção "Memória da casa" para a tela da casa. Liga sozinha o botão "Anexar garantia".
 * @param {object} ctx contexto da tela da casa
 * @param {object} casa documento da casa
 * @param {object[]} obrasVistas obras desta casa em que a pessoa está
 * @returns {Promise<import('../../ui.js').Trecho>}
 */
export async function memoriaDaCasa(ctx, casa, obrasVistas) {
  ctx.observar(['projetos', 'fotos', 'compras', 'documentos', 'revisoes']);
  const entram = await obrasDaMemoria(casa.id, obrasVistas);
  const nomeDaObra = new Map(entram.map((x) => [x.obra.id, x.obra.nome || 'Obra']));

  // Projetos finais
  const projetosPorObra = await Promise.all(entram.map(async (x) => [
    ...await dados.listar('projetos', { obra: x.obra.id }),
    ...await revisoesEmArquivo(x.obra, x.c),
  ]));
  const projetos = entram.flatMap((x, i) => projetosFinais(projetosPorObra[i]).map((p) => ({ p, obra: x.obra })));

  // Fotos de canos e fios: só das obras em que o papel inclui as fotos (vale também com a obra no arquivo)
  const comFotos = entram.filter((x) => papelPode(x.c, 'mandarFoto') || papelPode(x.c, 'confirmarMedicao')).map((x) => x.obra);
  const grupos = comFotos.length ? await fotosDeEmbutidosDaCasa(casa.id, { obras: comFotos }) : [];
  const enderecos = await enderecosDasFotos(grupos.flatMap((g) => g.fotos.map((f) => f.foto)));

  // Notas: de quem vê preços, registra compra, anexa nota ou vê a parte fiscal naquela obra
  const comNotas = entram.filter((x) => ['verPrecos', 'registrarCompra', 'anexarNota', 'verFiscal'].some((a) => papelPode(x.c, a)));
  const comprasPorObra = await Promise.all(comNotas.map((x) => dados.listar('compras', { obra: x.obra.id, ordem: '-data' })));
  const notas = [];
  let semNota = 0;
  comNotas.forEach((x, i) => {
    const precos = papelPode(x.c, 'verPrecos');
    const loja = papelPode(x.c, 'verLoja');
    for (const compra of comprasPorObra[i]) {
      if (compra.nota && compra.nota.arquivo) notas.push({ compra, obra: x.obra, precos, loja });
      if (!compra.situacaoFiscal || COMPRA_SEM_NOTA.includes(compra.situacaoFiscal)) semNota += 1;
    }
  });

  // Garantias: das obras que entram; o arquivo abre para quem anexa garantia, vê preços ou vê a parte fiscal
  const idsQueEntram = new Set(entram.map((x) => x.obra.id));
  const garantias = (await garantiasDaCasa(casa.id)).filter((g) => idsQueEntram.has(g.obra));
  const abre = new Map(entram.map((x) => [x.obra.id, ['anexarGarantia', 'verPrecos', 'verFiscal'].some((a) => papelPode(x.c, a))]));
  const paraGarantia = entram.filter((x) => x.c.pode('anexarGarantia')).map((x) => ({ id: x.obra.id, nome: x.obra.nome || 'Obra' }));

  // Obra nova na mesma casa: só para o titular (de verdade, fora do "ver como")
  const contaId = ctx.conta ? ctx.conta.id : null;
  const podeNova = !sessao.emVerComo() && obrasVistas.some((o) => o.titular === contaId);
  // O enxoval da casa nova: só para o titular (fora do "ver como"), pela obra dele mais nova nesta casa.
  // Estimativa primeiro: a obra que ainda é só estimativa não oferece o enxoval (a casa nem começou a ser feita).
  const obraDoEnxoval = sessao.emVerComo() ? null : [...obrasVistas].reverse().find((o) => o.titular === contaId && !emEstimativa(o)) || null;

  ctx.acoes({
    'anexar-garantia-casa': () => abrirFolhaDeGarantia({ obras: paraGarantia, casaId: casa.id, aoGuardar: () => ctx.atualizar() }),
  });

  const linhaDeProjeto = ({ p, obra }) => ({
    titulo: [p.codigo, p.titulo].filter(Boolean).join(' · ') || 'Projeto',
    sub: [p.disciplinaNome || p.disciplina || '', p.origem === 'revisao' ? 'de revisão' : 'do projeto',
      p.formato ? `${p.formato.toUpperCase()}: abrir ou baixar` : ''].filter(Boolean).join(' · '),
    href: p.rota ? `#${p.rota}` : `#obra-${obra.id}-projeto-${p.id}`,
    icone: 'documento',
    dados: p.formato ? { 'projeto-em-arquivo': p.formato } : undefined,
  });
  // Com projetos de mais de uma obra, um grupo recolhível por obra (a casa do pacote pode ter muitas obras e o mesmo
  // código em mais de uma). Lista curta abre aberta.
  const porObra = new Map();
  for (const x of projetos) {
    if (!porObra.has(x.obra.id)) porObra.set(x.obra.id, { obra: x.obra, itens: [] });
    porObra.get(x.obra.id).itens.push(x);
  }
  const blocoDeProjetos = porObra.size > 1
    ? html`<div class="pilha-p" data-projetos-por-obra="${porObra.size}">${[...porObra.values()].map((g) => html`<details class="recolhe" data-projetos-da-obra="${g.obra.id}"${projetos.length <= PROJETOS_ABERTOS ? cru(' open') : ''}>
        <summary><span class="forte">${g.obra.nome || 'Obra'}</span><span class="mudo pequeno">${g.itens.length === 1 ? '1 projeto' : `${g.itens.length} projetos`}</span></summary>
        <div class="recolhe-corpo">${lista(g.itens.map(linhaDeProjeto))}</div>
      </details>`)}</div>`
    : lista(projetos.map(linhaDeProjeto));
  const blocoDeFotos = grupos.length
    ? html`<div class="pilha" data-embutidos-da-casa>${grupos.map((g) => html`<div class="pilha-p" data-local-embutido="${g.local}">
        <h3 class="vida-grupo">${g.local}</h3>
        <ul class="fotos-grade">${g.fotos.map((f) => miniatura(f.foto, enderecos, { obraId: f.obra.id, legenda: `Canos e fios: ${f.rotuloDaInstalacao}`, sub: [entram.length > 1 ? f.obra.nome : '', f.quando ? dataCurta(f.quando) : ''].filter(Boolean).join(' · ') }))}</ul>
      </div>`)}</div>`
    : html`<p class="mudo" data-sem-embutidos>Nenhuma foto de canos e fios ainda. Tire na etapa de instalações, antes de fechar a parede.</p>`;
  const linhasDeNota = notas.map(({ compra, obra, precos, loja }) => ({
    titulo: `Nota ${compra.nota.numero || ''}`.trim(),
    sub: [dataNaTela(compra.nota.data || compra.data), loja ? compra.lojaNome : '', entram.length > 1 ? obra.nome : ''].filter(Boolean).join(' · '),
    lado: precos && Number.isFinite(compra.nota.valor) ? dinheiro(compra.nota.valor) : '',
    selos: compra.situacaoFiscal === 'nota-outro-nome' ? etiqueta('outro nome', 'alerta') : '',
    href: `#obra-${obra.id}-compra-${compra.id}`,
    icone: 'documento',
  }));

  return html`<div class="pilha vida-memoria" data-memoria-da-casa="${casa.id}">
    <h2 class="vida-memoria-titulo">Memória da casa</h2>
    <p class="mudo">O que fica da casa depois das obras: projetos finais, fotos de canos e fios, notas e garantias.</p>
    ${podeNova ? html`<div data-nova-obra-na-casa-botao>${botao({ rotulo: 'Nova obra nesta casa', href: `#casa-${casa.id}-nova-obra`, tipo: 'secundario', icone: 'mais', largo: true })}
      <p class="mudo pequeno">Reforma, ampliação ou adaptação: nasce com o endereço, os locais e os dados de nota da casa.</p></div>` : ''}
    ${obraDoEnxoval ? html`<div data-enxoval-da-casa-botao>${botao({ rotulo: 'Enxoval da casa', href: `#${rotaDoEnxoval(obraDoEnxoval.id)}`, tipo: 'secundario', icone: 'camaArrumada', largo: true })}
      <p class="mudo pequeno">O que comprar para a casa nova, pelas pessoas que vão morar nela.</p></div>` : ''}
    <div data-memoria="projetos">${secao('Projetos finais', projetos.length ? blocoDeProjetos : html`<p class="mudo">Nenhum projeto guardado.</p>`)}</div>
    <div data-memoria="embutidos">${secao('Fotos de canos e fios', blocoDeFotos)}</div>
    ${comNotas.length ? html`<div data-memoria="notas">${secao('Notas', html`${notas.length ? lista(linhasDeNota) : html`<p class="mudo">Nenhuma nota anexada.</p>`}${semNota ? html`<p class="mudo pequeno" data-compras-sem-nota>${semNota === 1 ? '1 compra ainda sem nota.' : `${semNota} compras ainda sem nota.`}</p>` : ''}`)}</div>` : ''}
    <div data-memoria="garantias">${secao('Garantias', html`<div class="pilha-p">${await listaDeGarantias(garantias, { podeAbrir: (g) => abre.get(g.obra) === true, nomeDaObra: entram.length > 1 ? (g) => nomeDaObra.get(g.obra) || '' : null })}
      ${paraGarantia.length ? botao({ rotulo: 'Anexar garantia', acao: 'anexar-garantia-casa', tipo: 'secundario', icone: 'mais', largo: true }) : ''}</div>`)}</div>
    ${nota({ tipo: 'info', texto: 'Garantia: guarde o arquivo, o que cobre e até quando. O app só guarda o que você informar.' })}
  </div>`;
}
