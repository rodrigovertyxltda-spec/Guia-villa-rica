// "Mais": a quinta aba da obra. Lista as áreas que não têm aba própria.
// Faz parte da casca do app. Para uma área aparecer aqui, a rota dela declara `menu`
// (veja "Como criar uma tela" no README). Não é preciso editar este arquivo.
// Papel com parte própria (o contador, js/app.js PARTE_DO_PAPEL) só vê aqui as entradas da parte dele.
// Com a obra fechada, a entrada pode trocar de nome (`menu.noArquivo: { rotulo, sub }`) ou sumir (`se`).

import { rotas as todasAsRotas, rotaDoPapel } from '../app.js';
import { emEstimativa, rotaNaFase } from '../nucleo/fase.js';
import { html, lista, secao, cartao } from '../ui.js';
import { fluxoExportar } from '../config.js';
import { blocoDaIA, acoesDoOutroLink } from './link-ia.js';

const OBRA_SIMPLES = /^\^obra-\(\[a-z0-9\]\+\)-([a-z0-9-]+)\$$/;

function destino(def, obra) {
  if (def.menu && typeof def.menu.rota === 'function') return def.menu.rota(obra);
  const m = OBRA_SIMPLES.exec(def.padrao.source);
  return m ? `obra-${obra.id}-${m[1]}` : null;
}

async function render(ctx) {
  const itens = [];
  const estimativa = emEstimativa(ctx.obra);
  for (const def of await todasAsRotas()) {
    if (!def.menu || typeof def.menu.rotulo !== 'string') continue;
    if (!rotaDoPapel(def, ctx.papel)) continue;
    let mostra = true;
    try {
      if (typeof def.menu.se === 'function') mostra = def.menu.se(ctx) === true;
    } catch (erro) {
      console.error(`Erro no menu da rota "${def.titulo}":`, erro);
      mostra = false;
    }
    const rota = mostra ? destino(def, ctx.obra) : null;
    if (!rota || !/^[a-z0-9-]+$/.test(rota)) continue;
    // Estimativa primeiro (js/nucleo/fase.js): na estimativa, só as telas da estimativa; o que é de fora da obra (a
    // Memória da casa) também espera o "Iniciar a obra".
    if (!rotaNaFase(rota, ctx.obra) || (estimativa && !rota.startsWith(`obra-${ctx.obra.id}-`))) continue;
    const noArquivo = ctx.obra && ctx.obra.situacao === 'fechada' && def.menu.noArquivo && typeof def.menu.noArquivo.rotulo === 'string' ? def.menu.noArquivo : null;
    itens.push({
      ordem: typeof def.menu.ordem === 'number' ? def.menu.ordem : 100,
      titulo: noArquivo ? noArquivo.rotulo : def.menu.rotulo,
      sub: noArquivo ? noArquivo.sub : def.menu.sub,
      icone: def.menu.icone || 'avancar',
      href: `#${rota}`,
    });
  }
  itens.sort((a, b) => a.ordem - b.ordem || a.titulo.localeCompare(b.titulo, 'pt-BR'));

  // "Do app" (Minhas obras, Tijolos, profissionais, Configurações) saiu na rodada 2: cada um tem a porta dele na tela
  // inicial (grupos e cabeçalho), um caminho só por função.
  const daIA = await blocoDaIA();
  ctx.mostrar(html`
    ${itens.length ? secao(estimativa ? 'Desta estimativa' : 'Desta obra', lista(itens)) : ''}
    ${secao('IA', cartao({ conteudo: daIA }))}`);
  ctx.acoes(acoesDoOutroLink({ exportar: fluxoExportar }));
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-mais$/, titulo: 'Mais', simulado: false, exemplo: false, render },
];
