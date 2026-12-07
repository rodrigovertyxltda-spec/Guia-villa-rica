// Fotos de canos e fios (tipo 'embutidos'): tiradas antes de reboco, contrapiso e forro, vão para a memória da casa
// (seções 5.7 e 5.10). A tela "Canos e fios" mostra as fotos da casa por local. A função fotosDeEmbutidosDaCasa é a
// que a memória da casa usa (Marco 3): ela só lê; quem chama decide quem pode ver.

import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import { porId, vale, normalizar } from '../../nucleo/modelo.js';
import { html, botao, vazio, nota } from '../../ui.js';
import { linhaComDuvida, linhaSoComDuvida } from '../duvida.js';
import { INSTALACOES, rota, veFotos, semAcesso, enderecosDasFotos, grade, quemEQuando } from './comum.js';

const compararTexto = (a, b) => normalizar(a).localeCompare(normalizar(b), 'pt-BR');

/**
 * Fotos de canos e fios (tipo 'embutidos') de todas as obras de uma casa, agrupadas pelo nome do local.
 * Obras da mesma casa repetem os locais da casa (mesmo nome, ids diferentes): o grupo é pelo nome.
 * Só lê; não confere quem está vendo (quem chama decide).
 * @param {string|null} casaId id em `casas`
 * @param {{obras?: object[]}} [o] obras a considerar (padrão: todas as obras desta casa guardadas no aparelho)
 * @returns {Promise<Array<{local: string, fotos: Array<{foto: object, obra: {id: string, nome: string},
 *   etapa: {id: string, nome: string}|null, local: string, instalacao: 'eletrica'|'hidraulica'|null,
 *   rotuloDaInstalacao: string, quando: string|null, quemNome: string}>}>>}
 *   grupos em ordem de nome do local; fotos do mais antigo para o mais novo
 */
export async function fotosDeEmbutidosDaCasa(casaId, o = {}) {
  let obras = Array.isArray(o.obras) ? o.obras.filter((x) => x && vale(x)) : null;
  if (!obras) obras = casaId ? await dados.listar('obras', { onde: (x) => x.casa === casaId }) : [];
  const grupos = new Map();
  for (const obra of obras) {
    if (!obra || !dados.idValido(obra.id)) continue;
    const [fotos, locais, etapas] = await Promise.all([
      dados.listar('fotos', { obra: obra.id, onde: (f) => f.tipo === 'embutidos' && typeof f.arquivo === 'string' }),
      dados.listar('locais', { obra: obra.id, removidos: true }),
      dados.listar('etapas', { obra: obra.id, removidos: true }),
    ]);
    if (!fotos.length) continue;
    const mapaDeLocais = porId(locais);
    const mapaDeEtapas = porId(etapas);
    for (const foto of fotos) {
      const etapa = mapaDeEtapas.get(foto.etapa) || null;
      const local = mapaDeLocais.get(foto.local) || (etapa ? mapaDeLocais.get(etapa.local) : null);
      const nomeDoLocal = local && local.nome ? local.nome : 'Sem local';
      const chave = normalizar(nomeDoLocal);
      if (!grupos.has(chave)) grupos.set(chave, { local: nomeDoLocal, fotos: [] });
      const instalacao = Object.hasOwn(INSTALACOES, foto.instalacao) ? foto.instalacao : null;
      grupos.get(chave).fotos.push({
        foto,
        obra: { id: obra.id, nome: obra.nome || 'Obra sem nome' },
        etapa: etapa ? { id: etapa.id, nome: etapa.nome || etapa.servico || 'Etapa' } : null,
        local: nomeDoLocal,
        instalacao,
        rotuloDaInstalacao: instalacao ? INSTALACOES[instalacao] : 'instalação',
        quando: foto.quando || null,
        quemNome: foto.quemNome || '',
      });
    }
  }
  return [...grupos.values()]
    .sort((a, b) => compararTexto(a.local, b.local))
    .map((g) => ({ ...g, fotos: g.fotos.sort((a, b) => String(a.quando || '').localeCompare(String(b.quando || ''))) }));
}

/**
 * Obras desta casa que a pessoa pode ver. Em "ver como", só a obra aberta (a pessoa simulada pode não estar nas
 * outras obras da casa).
 */
async function obrasParaMostrar(ctx) {
  const obra = ctx.obra;
  if (!obra.casa || ctx.verComo) return [obra];
  const { minhas, trabalho } = await sessao.obrasDaConta();
  const vistas = new Map([[obra.id, obra]]);
  for (const o of [...minhas, ...trabalho.map((t) => t.obra)]) {
    if (o && o.casa === obra.casa && !vistas.has(o.id)) vistas.set(o.id, o);
  }
  return [...vistas.values()];
}

export async function renderEmbutidos(ctx) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  ctx.observar(['fotos', 'etapas', 'locais']);
  const obras = await obrasParaMostrar(ctx);
  const grupos = await fotosDeEmbutidosDaCasa(ctx.obra.casa || null, { obras });
  const variasObras = obras.length > 1;
  const enderecos = await enderecosDasFotos(grupos.flatMap((g) => g.fotos.map((f) => f.foto)));
  const linkDaCasa = ctx.obra.casa ? botao({ rotulo: 'Ver a casa', href: `#casa-${ctx.obra.casa}`, tipo: 'texto', icone: 'chaveDaCasa' }) : '';
  if (!grupos.length) {
    return html`${linhaSoComDuvida('fotos', { rotulo: 'as fotos de canos e fios' })}${vazio({
      icone: 'tomada',
      titulo: 'Nenhuma foto de canos e fios',
      texto: 'As fotos da elétrica e da hidráulica embutidas ficam aqui, na memória da casa.',
      acoes: ctx.pode('mandarFoto') ? botao({ rotulo: 'Fotografar canos e fios', href: `#${rota(ctx.obraId, 'fotografar-embutidos')}`, icone: 'camera' }) : botao({ rotulo: 'Voltar para Fotos', href: `#${rota(ctx.obraId, 'fotos')}`, tipo: 'secundario', icone: 'filme' }),
    })}`;
  }
  // Fotos de outra obra da casa abrem na obra delas: a miniatura só leva para a foto quando ela é desta obra.
  const daObra = (f) => f.obra.id === ctx.obraId;
  return html`<div class="pilha" data-embutidos>
    ${linhaComDuvida(nota({ tipo: 'info', texto: 'Memória da casa: onde passam os canos e os fios, por local. Guarde para reformas e consertos.' }), 'fotos', { rotulo: 'as fotos de canos e fios' })}
    ${grupos.map((g) => html`<section class="secao" data-local-da-casa="${g.local}">
      <header class="secao-topo"><h2 data-nome-do-local>${g.local}</h2><span class="mudo pequeno">${g.fotos.length === 1 ? '1 foto' : `${g.fotos.length} fotos`}</span></header>
      ${gradeComDestino(g, enderecos, ctx, variasObras, daObra)}
    </section>`)}
    ${ctx.pode('mandarFoto') ? botao({ rotulo: 'Fotografar canos e fios', href: `#${rota(ctx.obraId, 'fotografar-embutidos')}`, icone: 'camera', largo: true }) : ''}
    ${linkDaCasa}
  </div>`;
}

function gradeComDestino(g, enderecos, ctx, variasObras, daObra) {
  // Miniatura de foto de outra obra da casa: sem link (a foto abre na tela da obra dela).
  const desta = g.fotos.filter(daObra);
  const outras = g.fotos.filter((f) => !daObra(f));
  const legenda = (item) => `${item.rotuloDaInstalacao} · ${item.etapa ? item.etapa.nome : 'etapa removida'}`;
  const sub = (item) => [variasObras ? item.obra.nome : '', quemEQuando(item.foto)].filter(Boolean).join(' · ');
  const porFoto = new Map(g.fotos.map((f) => [f.foto, f]));
  return html`${desta.length ? grade(desta.map((f) => f.foto), enderecos, { obraId: ctx.obraId, legenda: (foto) => legenda(porFoto.get(foto)), sub: (foto) => sub(porFoto.get(foto)) }) : ''}
    ${outras.length ? html`<ul class="fotos-grade">${outras.map((item) => {
    const endereco = enderecos.get(item.foto.arquivo);
    return html`<li><div class="fotos-mini" data-foto="${item.foto.id}">
      <span class="fotos-mini-quadro">${endereco ? html`<img class="fotos-mini-img" src="${endereco}" alt="${legenda(item)}" width="160" height="120" loading="lazy" decoding="async">` : html`<span class="fotos-mini-falta">Foto não está neste aparelho</span>`}</span>
      <span class="fotos-mini-texto"><span class="fotos-mini-legenda">${legenda(item)}</span><span class="fotos-mini-sub">${sub(item)}</span></span>
    </div></li>`;
  })}</ul>` : ''}`;
}
