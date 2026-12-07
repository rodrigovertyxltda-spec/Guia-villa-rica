// Galeria das fotos da obra: por local e etapa, ou por data. E a foto aberta, grande, com zoom simples
// (dois dedos, roda do mouse, toque duplo ou os botões), com quem tirou e quando. Nenhum valor em reais.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { ultimaMedicaoConfirmada } from '../../nucleo/medicoes.js';
import { normalizar, rotulo } from '../../nucleo/modelo.js';
import { html, abas, botao, botaoIcone, cartao, linhaValor, nota, selo, etiqueta, vazio, data, dataHora, percentual } from '../../ui.js';
import { ligarVisor } from '../conteudo/visor.js';
import {
  rota, veFotos, semAcesso, lerBase, nomeDaEtapa, nomeDoLocal, textoDoTipo, quemEQuando, maisNovasPrimeiro,
  enderecosDasFotos, grade, lerDaObra, nomesDasPessoas, INSTALACOES,
} from './comum.js';

const MODOS = Object.freeze([
  { id: 'etapa', rotulo: 'Por local e etapa' },
  { id: 'data', rotulo: 'Por data' },
]);
const CHAVE_DO_MODO = 'fotos-galeria-modo';

function modoGuardado() {
  const m = dados.local.ler(CHAVE_DO_MODO);
  return MODOS.some((x) => x.id === m) ? m : 'etapa';
}

const compararTexto = (a, b) => normalizar(a).localeCompare(normalizar(b), 'pt-BR');

/** Fotos agrupadas por local (na ordem dos locais) e, dentro, por etapa (na ordem do cronograma). */
function porLocalEEtapa(fotos, base) {
  const ordemDaEtapa = new Map(base.etapas.map((e, i) => [e.id, i]));
  const ordemDoLocal = new Map(base.locais.map((l, i) => [l.id, i]));
  const grupos = new Map();
  for (const foto of fotos) {
    const etapa = base.mapaDeEtapas.get(foto.etapa);
    const localId = foto.local || (etapa && etapa.local) || '';
    if (!grupos.has(localId)) grupos.set(localId, { localId, nome: nomeDoLocal(foto, base), etapas: new Map() });
    const g = grupos.get(localId);
    if (!g.etapas.has(foto.etapa)) g.etapas.set(foto.etapa, { etapaId: foto.etapa, nome: etapa ? (etapa.nome || etapa.servico || 'Etapa') : 'Etapa removida', fotos: [] });
    g.etapas.get(foto.etapa).fotos.push(foto);
  }
  const ordem = (mapa, id) => (mapa.has(id) ? mapa.get(id) : Number.MAX_SAFE_INTEGER);
  return [...grupos.values()]
    .sort((a, b) => ordem(ordemDoLocal, a.localId) - ordem(ordemDoLocal, b.localId) || compararTexto(a.nome, b.nome))
    .map((g) => ({
      ...g,
      etapas: [...g.etapas.values()]
        .sort((a, b) => ordem(ordemDaEtapa, a.etapaId) - ordem(ordemDaEtapa, b.etapaId) || compararTexto(a.nome, b.nome))
        .map((e) => ({ ...e, fotos: maisNovasPrimeiro(e.fotos) })),
    }));
}

/** Fotos agrupadas pelo dia (no fuso do aparelho), do mais novo para o mais antigo. */
function porData(fotos) {
  const grupos = new Map();
  for (const foto of maisNovasPrimeiro(fotos)) {
    const dia = foto.quando ? tempo.diaLocal(foto.quando) : '';
    if (!grupos.has(dia)) grupos.set(dia, []);
    grupos.get(dia).push(foto);
  }
  return [...grupos.entries()].map(([dia, lista]) => ({ dia, fotos: lista }));
}

export async function renderGaleria(ctx) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  ctx.observar(['fotos', 'etapas', 'locais']);
  const base = await lerBase(ctx.obraId);
  const modo = modoGuardado();
  const fotos = base.fotos;
  const enderecos = await enderecosDasFotos(fotos);
  ctx.acoes({
    modo: (el) => {
      if (!MODOS.some((m) => m.id === el.dataset.id)) return;
      dados.local.gravar(CHAVE_DO_MODO, el.dataset.id);
      ctx.atualizar();
    },
  });

  const botaoTirar = ctx.pode('mandarFoto') ? botao({ rotulo: 'Tirar foto', href: `#${rota(ctx.obraId, 'fotografar')}`, icone: 'camera', largo: true }) : '';
  if (!fotos.length) {
    return vazio({
      icone: 'pilhaDeFotos',
      titulo: 'Nenhuma foto ainda',
      texto: 'As fotos tiradas em "Fotos da obra" aparecem aqui, por local e etapa.',
      acoes: botaoTirar || botao({ rotulo: 'Voltar para Fotos', href: `#${rota(ctx.obraId, 'fotos')}`, tipo: 'secundario', icone: 'filme' }),
    });
  }

  let corpo;
  if (modo === 'data') {
    corpo = porData(fotos).map((g) => html`<section class="secao" data-dia="${g.dia}">
      <header class="secao-topo"><h2>${g.dia ? data(g.dia) : 'Sem data'}</h2><span class="mudo pequeno">${g.fotos.length === 1 ? '1 foto' : `${g.fotos.length} fotos`}</span></header>
      ${grade(g.fotos, enderecos, { obraId: ctx.obraId, legenda: (f) => nomeDaEtapa(f.etapa, base), sub: (f) => textoDoTipo(f) })}
    </section>`);
  } else {
    corpo = porLocalEEtapa(fotos, base).map((g) => html`<section class="secao" data-local="${g.localId}">
      <header class="secao-topo"><h2 data-nome-do-local>${g.nome}</h2></header>
      ${g.etapas.map((e) => html`<div class="pilha-p fotos-grupo" data-etapa="${e.etapaId}">
        <h3 class="fotos-grupo-titulo" data-nome-da-etapa>${e.nome}</h3>
        ${grade(e.fotos, enderecos, { obraId: ctx.obraId, legenda: (f) => textoDoTipo(f), sub: (f) => quemEQuando(f) })}
      </div>`)}
    </section>`);
  }

  return html`<div class="pilha" data-galeria data-modo="${modo}">
    ${abas({ itens: MODOS.map((m) => ({ id: m.id, rotulo: m.rotulo })), ativa: modo, acao: 'modo' })}
    <p class="mudo pequeno" data-total-de-fotos="${fotos.length}">${fotos.length === 1 ? '1 foto' : `${fotos.length} fotos`} nesta obra. Toque numa foto para ver grande.</p>
    ${corpo}
    ${botaoTirar}
  </div>`;
}

export async function renderFoto(ctx, obraId, fotoId) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  const foto = await lerDaObra('fotos', fotoId, ctx.obraId);
  if (!foto || foto.removido) {
    return vazio({
      icone: 'pilhaDeFotos',
      titulo: 'Foto não encontrada',
      texto: 'Ela pode ter sido apagada deste aparelho.',
      acoes: botao({ rotulo: 'Ver as fotos', href: `#${rota(ctx.obraId, 'galeria')}`, tipo: 'secundario' }),
    });
  }
  const base = await lerBase(ctx.obraId);
  const nome = nomeDaEtapa(foto.etapa, base);
  const local = nomeDoLocal(foto, base);
  const etapa = base.mapaDeEtapas.get(foto.etapa);
  ctx.titulo(rotulo('tipoDeFoto', foto.tipo) ? `Foto de ${rotulo('tipoDeFoto', foto.tipo)}` : 'Foto');
  const enderecos = await enderecosDasFotos([foto]);
  const endereco = enderecos.get(foto.arquivo) || null;

  const medicao = base.medicoes.find((m) => m.foto === foto.id) || null;
  const nomes = medicao && medicao.confirmadaPor ? await nomesDasPessoas(ctx) : new Map();
  let situacaoDaMedicao = '';
  if (medicao) {
    situacaoDaMedicao = medicao.confirmadaPor
      ? linhaValor('Medição', percentual(medicao.percentual), etiqueta(nomes.has(medicao.confirmadaPor) ? `medição confirmada por ${nomes.get(medicao.confirmadaPor)}` : 'medição confirmada', 'ok'))
      : linhaValor('Medição', percentual(medicao.percentual), etiqueta('aguardando confirmação', 'alerta'));
  }
  const ultima = etapa ? ultimaMedicaoConfirmada(etapa.id, base.medicoes) : null;

  const detalhes = [
    linhaValor('Local', local),
    linhaValor('Etapa', etapa ? (etapa.nome || etapa.servico || 'Etapa') : 'Etapa removida'),
    linhaValor('Tipo', textoDoTipo(foto)),
    foto.tipo === 'andamento' && typeof foto.percentualSugerido === 'number' ? linhaValor('Sugestão do app', percentual(foto.percentualSugerido)) : '',
    linhaValor('Quem tirou', foto.quemNome || 'Sem nome', foto.simulado ? selo('simulado') : ''),
    linhaValor('Quando', foto.quando ? dataHora(foto.quando) : '—'),
    situacaoDaMedicao,
    ultima && (!medicao || ultima.id !== medicao.id) ? linhaValor('Última medição confirmada da etapa', percentual(ultima.percentual)) : '',
  ];

  ctx.mostrar(html`<div class="pilha" data-foto-aberta="${foto.id}" data-tipo="${foto.tipo}">
    <header class="pilha-p">
      <h2 class="fotos-alvo" data-rotulo-da-etapa>${nome}</h2>
      ${foto.tipo === 'embutidos' && Object.hasOwn(INSTALACOES, foto.instalacao) ? html`<p class="mudo">Canos e fios: ${INSTALACOES[foto.instalacao]}. Vai para a memória da casa.</p>` : ''}
    </header>
    ${endereco ? html`<div class="fotos-visor" data-visor tabindex="0" aria-label="Foto ampliável. Use dois dedos, a roda do mouse ou os botões para aproximar.">
        <img class="fotos-visor-imagem" src="${endereco}" alt="${`Foto de ${nome}`}" data-foto-img decoding="async">
      </div>
      <div class="fotos-visor-controles lado">
        ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
        <span class="fotos-visor-escala" data-escala-texto aria-live="polite">100%</span>
        ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
        ${botao({ rotulo: 'Ver inteira', acao: 'ajustar', tipo: 'texto' })}
      </div>
      <p class="mudo pequeno">Dois dedos ou a roda do mouse aproximam; toque duas vezes para aproximar ou voltar à foto inteira.</p>`
    : nota({ tipo: 'alerta', texto: 'O arquivo desta foto não está neste aparelho.' })}
    ${cartao({ conteudo: html`${detalhes}` })}
    ${endereco ? botao({ rotulo: 'Medir', href: `#medir-${foto.id}`, tipo: 'secundario', icone: 'fotoComMedida', largo: true, dados: { 'medir-foto': foto.id } }) : ''}
    ${botao({ rotulo: 'Ver todas as fotos', href: `#${rota(ctx.obraId, 'galeria')}`, tipo: 'secundario', icone: 'voltar', largo: true })}
  </div>`);

  if (!endereco) return null;
  const caixa = ctx.raiz.querySelector('[data-visor]');
  const imagem = caixa.querySelector('[data-foto-img]');
  const escala = ctx.raiz.querySelector('[data-escala-texto]');
  const visor = ligarVisor(caixa, imagem, {
    aoMudar: ({ relativa }) => { escala.textContent = `${Math.round(relativa * 100)}%`; },
  });
  const aoCarregar = () => { caixa.dataset.carregada = 'sim'; };
  imagem.addEventListener('load', aoCarregar);
  if (imagem.complete && imagem.naturalWidth) aoCarregar();
  ctx.aoSair(() => {
    visor.desligar();
    imagem.removeEventListener('load', aoCarregar);
  });
  ctx.acoes({
    aproximar: () => visor.aproximar(),
    afastar: () => visor.afastar(),
    ajustar: () => visor.ajustar(),
  });
  return null;
}

/** As fotos mais novas da obra (para a tela inicial de fotos). */
export function recentes(fotos, quantas = 6) {
  return maisNovasPrimeiro(fotos).slice(0, quantas);
}

