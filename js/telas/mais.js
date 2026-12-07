// "Mais": a quinta aba da obra. Lista as áreas que não têm aba própria.
// Faz parte da casca do app. Para uma área aparecer aqui, a rota dela declara `menu`
// (veja "Como criar uma tela" no README). Não é preciso editar este arquivo.
// Papel com parte própria (o contador, js/app.js PARTE_DO_PAPEL) só vê aqui as entradas da parte dele.
// Com a obra fechada, a entrada pode trocar de nome (`menu.noArquivo: { rotulo, sub }`) ou sumir (`se`).

import { rotas as todasAsRotas, rotaDoPapel } from '../app.js';
import { html, lista, secao, cartao } from '../ui.js';
import { fluxoExportar } from '../config.js';
import { blocoDaIA, acoesDoOutroLink } from './link-ia.js';
import { parteLigada } from '../instalacao.js';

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

  // A loja de Tijolos do app só aparece para quem paga: o titular. O convidado (de verdade ou no "ver como") nunca paga.
  const pagaTijolos = Boolean(ctx.atuante && ctx.atuante.titular === true);
  // A rede de profissionais (Marco 6) é da pessoa, não da obra: com conta e fora do "ver como". Fora do MVP: só com a
  // chave 'rede' da instalação ligada (js/instalacao.js).
  const naRede = parteLigada('rede') && Boolean(ctx.conta) && !ctx.verComo;
  const daIA = await blocoDaIA();
  ctx.mostrar(html`
    ${itens.length ? secao('Desta obra', lista(itens)) : ''}
    ${secao('Do app', lista([
      { titulo: 'Minhas obras', icone: 'predios', href: '#obras' },
      pagaTijolos ? { titulo: 'Tijolos do app', sub: 'Créditos de uso do app', icone: 'tijolos', href: '#tijolos' } : null,
      naRede ? { titulo: 'Achar profissional', sub: 'Pedreiro, eletricista, arquiteto e mais', icone: 'lupaPessoa', href: '#profissionais' } : null,
      naRede ? { titulo: 'Sou profissional', sub: 'Cadastro, consultas, recebimentos e trabalhos', icone: 'cartaoDeVisita', href: '#profissional' } : null,
      { titulo: 'Configurações', sub: 'Tema, backup e uso sem internet', icone: 'chaveDeBoca', href: '#config' },
    ].filter(Boolean)))}
    ${secao('IA', cartao({ conteudo: daIA }))}`);
  ctx.acoes(acoesDoOutroLink({ exportar: fluxoExportar }));
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-mais$/, titulo: 'Mais', simulado: false, exemplo: false, render },
];
