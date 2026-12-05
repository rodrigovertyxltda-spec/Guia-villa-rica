// "Mais": a quinta aba da obra. Lista as áreas que não têm aba própria.
// Faz parte da casca do app. Para uma área aparecer aqui, a rota dela declara `menu`
// (veja "Como criar uma tela" no README). Não é preciso editar este arquivo.

import { rotas as todasAsRotas } from '../app.js';
import { html, lista, secao } from '../ui.js';

const OBRA_SIMPLES = /^\^obra-\(\[a-z0-9\]\+\)-([a-z0-9-]+)\$$/;

function destino(def, obra) {
  if (def.menu && typeof def.menu.rota === 'function') return def.menu.rota(obra);
  const m = OBRA_SIMPLES.exec(def.padrao.source);
  return m ? `obra-${obra.id}-${m[1]}` : null;
}

async function render(ctx) {
  const itens = [];
  for (const def of await todasAsRotas()) {
    if (!def.menu || typeof def.menu.rotulo !== 'string') continue;
    let mostra = true;
    try {
      if (typeof def.menu.se === 'function') mostra = def.menu.se(ctx) === true;
    } catch (erro) {
      console.error(`Erro no menu da rota "${def.titulo}":`, erro);
      mostra = false;
    }
    const rota = mostra ? destino(def, ctx.obra) : null;
    if (!rota || !/^[a-z0-9-]+$/.test(rota)) continue;
    itens.push({ ordem: typeof def.menu.ordem === 'number' ? def.menu.ordem : 100, titulo: def.menu.rotulo, sub: def.menu.sub, icone: def.menu.icone || 'avancar', href: `#${rota}` });
  }
  itens.sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, 'pt-BR'));

  // A loja de Tijolos do app só aparece para quem paga: o titular. O convidado (de verdade ou no "ver como") nunca paga.
  const pagaTijolos = Boolean(ctx.atuante && ctx.atuante.titular === true);
  ctx.mostrar(html`
    ${itens.length ? secao('Desta obra', lista(itens)) : ''}
    ${secao('Do app', lista([
      { titulo: 'Minhas obras', icone: 'obra', href: '#inicio' },
      pagaTijolos ? { titulo: 'Tijolos do app', sub: 'Créditos de uso do app', icone: 'tijolo', href: '#tijolos' } : null,
      { titulo: 'Configurações', sub: 'Tema, backup e uso sem internet', icone: 'ajustes', href: '#config' },
    ].filter(Boolean)))}`);
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-mais$/, titulo: 'Mais', simulado: false, exemplo: false, render },
];
