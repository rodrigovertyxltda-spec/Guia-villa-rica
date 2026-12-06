// Telas dos grupos da tela inicial (decisão do dono, 06/12/2026): 'grupo-<chave>' lista as funções do grupo
// (js/grupos.js), cada uma com o ícone, o nome e uma linha. Só aparece o que o papel da pessoa abre, pelas regras de
// hoje: a rota existe, é da parte do papel (rotaDoPapel), o `se` do menu deixa e, nas telas sem menu, a mesma ação que a
// tela confere (permissoes.js). Grupo vazio para o papel não aparece na grade. As rotas das funções não mudam.
// Aqui também: a conta de quem pode abrir cada função, usada pela grade (js/telas/inicio.js) e pela barra de baixo
// ("puxar tudo no chat", js/telas/inicio/barra.js).
// Os desenhos dos ícones novos são provisórios (a "cara nova" vem depois): ficam aqui, e os que já existem vêm de ui.js.

import * as permissoes from '../permissoes.js';
import * as sessao from '../sessao.js';
import * as obras from '../obras.js';
import { rotas as todasAsRotas, rotaDoPapel } from '../app.js';
import { GRUPOS, grupoDaChave } from '../grupos.js';
import { mostraCalculadora } from '../nucleo/painel.js';
import { html, cru, botao, icone, vazio, aviso, ICONES } from '../ui.js';
import { obraAtual } from './inicio/obra-atual.js';
import { contextoDaObra } from './inicio/icones.js';

// Desenhos provisórios dos ícones novos (24 × 24, traço), escritos aqui; nada vem de fora.
const DESENHOS = Object.freeze({
  pontosDaObra: '<circle cx="12" cy="12" r="9"/><circle cx="8" cy="12" r=".8"/><circle cx="12" cy="12" r=".8"/><circle cx="16" cy="12" r=".8"/>',
  carrinhoDeMao: '<path d="M3 6h3l3 9h9"/><path d="M9 15l-1.5 3"/><circle cx="7" cy="19.5" r="1.5"/><path d="M10 6h10l-2 6h-7"/>',
  capacete: '<path d="M4 16h16"/><path d="M5 16a7 7 0 0114 0"/><path d="M12 9V6"/><path d="M3 19h18"/>',
  cofrinho: '<path d="M5 11a7 5 0 0114 0v2a7 5 0 01-14 0z"/><path d="M10 7h4"/><path d="M8 17l-1 3M16 17l1 3"/><circle cx="15.5" cy="11" r=".6"/>',
  fotos: '<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13.5" r="3.5"/><path d="M8 7l1.5-3h5L16 7"/>',
  planta: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 12h8v8M11 4v5M15 12h6M15 12v3"/>',
  pasta: '<path d="M3 6a1 1 0 011-1h5l2 2h9a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1z"/>',
  listaDeObras: '<path d="M4 20V9l5-4 5 4v11"/><path d="M14 20h6V12l-3-2"/><path d="M8 20v-5h2v5"/>',
  maleta: '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>',
  lampada: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z"/>',
  recibo: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  trena: '<rect x="3" y="6" width="12" height="12" rx="3"/><circle cx="9" cy="12" r="2"/><path d="M15 15h6v3h-6"/>',
  cedula: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
  agenda: '<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M8 2v4M16 2v4M4 10h16"/><path d="M12 13v3l2 1"/>',
  planilha: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 9h16M4 15h16M10 3v18"/>',
  envelope: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  calculadora: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"/>',
  imagem: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  galeria: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="8" height="8" rx="1"/><rect x="3" y="13" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
  cano: '<path d="M3 8h9a4 4 0 014 4v9"/><path d="M3 13h7a1 1 0 011 1v7"/><path d="M3 6v9M14 21h7"/>',
  prancheta: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M8 10h8M8 14h8M8 18h5"/>',
  cubo: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  pino: '<path d="M12 21s-6-6.2-6-11a6 6 0 0112 0c0 4.8-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
  degraus: '<path d="M3 20h5v-5h5v-5h5V5h3"/>',
  gantt: '<path d="M4 4v16h16"/><path d="M7 8h6M10 12h7M8 16h5"/>',
  livro: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5M8 7h7"/>',
  carimbo: '<path d="M10 3h4v6l3 3v3H7v-3l3-3z"/><path d="M5 19h14"/>',
  caixaArquivo: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9M10 13h4"/>',
  bandeira: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
  convite: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0112 0"/><path d="M19 8v6M16 11h6"/>',
  lupa: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
});

/** Os nomes dos ícones que esta tela desenha (os novos e os de ui.js). */
export const ICONES_DOS_GRUPOS = Object.freeze([...Object.keys(DESENHOS), ...ICONES]);

/** O desenho do ícone: o novo daqui ou o de ui.js. */
export function iconeDoGrupo(nome) {
  if (Object.hasOwn(DESENHOS, nome)) {
    return cru(`<svg class="icone" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${DESENHOS[nome]}</svg>`);
  }
  return icone(nome);
}

function rodar(fn, ctx, nome) {
  try {
    return fn(ctx) === true;
  } catch (erro) {
    console.error(`Erro ao conferir a função "${nome}":`, erro);
    return false;
  }
}

/**
 * O que a grade, as telas dos grupos e a barra precisam saber de quem está usando o app: as obras, a obra atual com
 * as permissões de quem age nela, e as rotas registradas.
 * @returns {Promise<{atual: object|null, todas: object[], minhas: object[], trabalho: object[], daObra: object|null,
 *   foraDaObra: object, defs: object[], criaObra: boolean}>}
 */
export async function contextoDosGrupos() {
  const [{ atual, todas, minhas, trabalho }, defs, foraDaObra] = await Promise.all([obraAtual(), todasAsRotas(), permissoes.contexto(null)]);
  const perm = atual ? await permissoes.contexto(atual.obra.id) : null;
  const daObra = perm && perm.obra && perm.atuante ? contextoDaObra(perm) : null;
  return {
    atual, todas, minhas, trabalho, daObra, foraDaObra, defs,
    // Em "ver como" a tela mostra o que a pessoa daquele papel vê: sem criar obra (nem calculadora).
    criaObra: !sessao.emVerComo() && mostraCalculadora({ minhas: minhas.length, trabalho: trabalho.length }),
  };
}

/**
 * A função que a pessoa pode abrir agora, com o destino ({href} ou {acao}); null quando não pode.
 * @param {import('../grupos.js').Funcao} fn
 * @param {Awaited<ReturnType<typeof contextoDosGrupos>>} c
 */
export function destinoDaFuncao(fn, c) {
  if (fn.rota) {
    if (fn.criaObra && !c.criaObra) return null;
    if (fn.trabalha && !c.trabalho.length) return null;
    if (fn.pagaTijolos && !c.foraDaObra.pagaTijolos) return null;
    return c.defs.some((d) => d.padrao.test(fn.rota)) ? { href: `#${fn.rota}`, rota: fn.rota } : null;
  }
  if (fn.acao === 'exemplo') {
    if (!c.criaObra || c.minhas.some((o) => o.exemplo)) return null;
    return { acao: 'exemplo' };
  }
  const ctx = c.daObra;
  if (!ctx || !ctx.obra) return null;
  const obraId = ctx.obra.id;
  if (fn.aberta && ctx.obra.situacao === 'fechada') return null;
  if (fn.titular && !(ctx.atuante && ctx.atuante.titular === true)) return null;
  let def;
  let rota;
  if (fn.casa) {
    def = c.defs.find((d) => d.menu && typeof d.menu.rota === 'function' && /^\^casa-/.test(d.padrao.source));
    if (!def) return null;
    try {
      rota = def.menu.rota(ctx.obra);
    } catch {
      rota = null;
    }
  } else {
    rota = `obra-${obraId}-${fn.sufixo}`;
    def = c.defs.find((d) => d.padrao.test(rota));
  }
  if (!def || !rota || !/^[a-z0-9-]+$/.test(rota) || !rotaDoPapel(def, ctx.papel)) return null;
  if (def.menu && typeof def.menu.se === 'function') {
    if (!rodar(def.menu.se, ctx, fn.id)) return null;
  } else if (fn.pode && !fn.pode.some((a) => ctx.pode(a))) return null;
  // No arquivo, a entrada do menu pode ter outro nome (o "Fechar a semana" vira "Semanas fechadas").
  const noArquivo = ctx.obra.situacao === 'fechada' && def.menu && def.menu.noArquivo && typeof def.menu.noArquivo.rotulo === 'string' ? def.menu.noArquivo.rotulo : null;
  return { href: `#${rota}`, rota, ...(noArquivo ? { nome: noArquivo } : {}) };
}

/** As funções do grupo que a pessoa pode abrir, na ordem do grupo. */
export function funcoesDoGrupo(grupo, c) {
  const saida = [];
  for (const fn of grupo.funcoes) {
    const destino = destinoDaFuncao(fn, c);
    if (destino) saida.push({ ...fn, ...destino, grupo: grupo.chave });
  }
  return saida;
}

/** Os grupos com ao menos uma função que a pessoa pode abrir (grupo vazio não aparece). */
export function gruposVisiveis(c) {
  return GRUPOS.map((g) => ({ chave: g.chave, nome: g.nome, icone: g.icone, sub: g.sub, funcoes: funcoesDoGrupo(g, c) })).filter((g) => g.funcoes.length);
}

/** A grade dos grupos (duas linhas de 4), cada um abre 'grupo-<chave>'. */
export function gradeDosGrupos(grupos) {
  return html`<nav class="grade-de-icones grade-dos-grupos" aria-label="Funções do app" data-grade-de-icones="${grupos.length}" data-grade-dos-grupos>
    ${grupos.map((g) => html`<a class="icone-da-grade" href="#grupo-${g.chave}" data-icone="grupo-${g.chave}" data-grupo="${g.chave}" aria-label="${g.nome}"><span class="icone-da-grade-desenho">${iconeDoGrupo(g.icone)}</span><span class="icone-da-grade-nome">${g.nome}</span></a>`)}
  </nav>`;
}

/** Linha de uma função na tela do grupo. */
function linhaDaFuncao(fn) {
  const dentro = html`<span class="grupo-funcao-icone">${iconeDoGrupo(fn.icone)}</span>
    <span class="grupo-funcao-texto"><span class="grupo-funcao-nome">${fn.nome}</span><span class="grupo-funcao-sub">${fn.sub}</span></span>
    <span class="grupo-funcao-seta">${icone('avancar')}</span>`;
  if (fn.href) return html`<li><a class="grupo-funcao" href="${fn.href}" data-funcao="${fn.id}" data-icone-nome="${fn.icone}">${dentro}</a></li>`;
  return html`<li><button class="grupo-funcao" type="button" data-acao="${fn.acao}" data-funcao="${fn.id}" data-icone-nome="${fn.icone}">${dentro}</button></li>`;
}

async function renderGrupo(ctx, chave) {
  ctx.observar(['obras', 'membros']);
  const grupo = grupoDaChave(chave);
  const voltar = botao({ rotulo: 'Voltar ao início', href: '#inicio', icone: 'voltar', tipo: 'secundario', largo: true });
  if (!grupo) {
    ctx.mostrar(vazio({ icone: 'info', titulo: 'Grupo não encontrado', texto: 'Volte ao início e escolha de novo.', acoes: voltar }));
    return;
  }
  ctx.titulo(grupo.nome);
  const c = await contextoDosGrupos();
  const funcoes = funcoesDoGrupo(grupo, c);
  const precisaDeObra = grupo.funcoes.some((fn) => fn.sufixo || fn.casa);
  const daObra = c.daObra && c.daObra.obra;
  ctx.mostrar(html`<div class="pilha grupo" data-grupo-tela="${grupo.chave}">
    ${precisaDeObra && daObra ? html`<p class="grupo-obra mudo" data-grupo-obra="${daObra.id}">Obra atual: <strong>${daObra.nome || 'Obra sem nome'}</strong></p>` : ''}
    ${funcoes.length
    ? html`<ul class="grupo-lista" data-funcoes="${funcoes.length}">${funcoes.map(linhaDaFuncao)}</ul>`
    : vazio({ icone: 'info', titulo: 'Nada aqui para você', texto: precisaDeObra && !daObra ? 'Escolha ou crie uma obra antes.' : 'Estas funções ficam com outras pessoas da obra.' })}
    <div class="acoes">${voltar}</div>
  </div>`);
  ctx.acoes({
    exemplo: async (el) => {
      el.disabled = true;
      try {
        const obra = await obras.carregarObraDeExemplo(ctx.conta);
        aviso('Obra de exemplo carregada.', { tipo: 'ok' });
        ctx.ir(`obra-${obra.id}`);
      } catch (erro) {
        el.disabled = false;
        throw erro;
      }
    },
  });
}

export const rotas = [
  { padrao: /^grupo-([a-z]+)$/, titulo: 'Funções', simulado: false, exemplo: false, render: renderGrupo },
];
