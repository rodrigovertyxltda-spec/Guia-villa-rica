// Telas dos grupos da tela inicial (decisão do dono, 06/12/2026): 'grupo-<chave>' lista as funções do grupo
// (js/grupos.js), cada uma com o ícone, o nome e uma linha. Só aparece o que o papel da pessoa abre, pelas regras de
// hoje: a rota existe, é da parte do papel (rotaDoPapel), o `se` do menu deixa e, nas telas sem menu, a mesma ação que a
// tela confere (permissoes.js). Grupo vazio para o papel não aparece na grade. As rotas das funções não mudam.
// Aqui também: a conta de quem pode abrir cada função, usada pela grade (js/telas/inicio.js) e pela barra de baixo
// ("puxar tudo no chat", js/telas/inicio/barra.js).
// Os ícones (um símbolo por grupo e por função, na cor do grupo) vêm de js/ui.js (cara nova, 06/12/2026).
// Cara nova: a cabeça com o azulejo do grupo, as funções em azulejos na cor do grupo e a caixa "Não achou?", com dois
// exemplos que põem a frase no campo da barra de baixo (a mesma da tela inicial, que acha e abre qualquer função).

import * as permissoes from '../permissoes.js';
import * as sessao from '../sessao.js';
import * as obras from '../obras.js';
import { rotas as todasAsRotas, rotaDoPapel } from '../app.js';
import { GRUPOS, grupoDaChave, acharFuncao, EXEMPLOS_DOS_GRUPOS } from '../grupos.js';
import { ligarPartes } from '../comandos.js';
import { lerInstalacao } from '../instalacao.js';
import { prumoNoApp, autorizacoesNaConta, emDemonstracao as prumoEmDemonstracao } from '../servicos/prumo.js';
import * as auth from '../servicos/auth.js';
import { mostraCalculadora } from '../nucleo/painel.js';
import { parteLigada } from '../instalacao.js';
import { emEstimativa, rotaNaFase } from '../nucleo/fase.js';
import { novidadeLigada, nasceComoEstimativaJaSabida } from '../perfil.js';

/** O nome da função "Nova obra" no fluxo da estimativa primeiro (o mesmo título da tela que ela abre). */
export const NOVA_ESTIMATIVA = Object.freeze({ nome: 'Nova estimativa', sub: 'Escreva a obra numa frase e veja o preço' });
import { html, botao, icone, vazio, aviso, ICONES, familiaDoIcone } from '../ui.js';
import { obraAtual } from './inicio/obra-atual.js';
import { contextoDaObra } from './inicio/icones.js';
import { desenharBarra } from './inicio/barra.js';

// O campo da barra de baixo (js/telas/inicio/barra.js).
const CAMPO_DA_BARRA = 'barra-texto';

/** Os nomes dos ícones que esta tela desenha (os de js/ui.js; os desenhos provisórios daqui saíram na cara nova). */
export const ICONES_DOS_GRUPOS = ICONES;

/** O desenho do ícone do grupo ou da função (js/ui.js). */
export function iconeDoGrupo(nome) {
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
 * Também liga no índice da barra (js/comandos.js, ligarPartes) só as partes que existem agora: o Prumo (modo servidor),
 * o crédito (Prumo e `credito: true` em dados/instalacao.json), as autorizações (Prumo e a conta já deu alguma) e
 * "Guardar na nuvem" (modo servidor, sem a conta da nuvem).
 * @returns {Promise<{atual: object|null, todas: object[], minhas: object[], trabalho: object[], daObra: object|null,
 *   foraDaObra: object, defs: object[], criaObra: boolean, prumo: boolean, credito: boolean, autorizacoes: boolean}>}
 */
export async function contextoDosGrupos() {
  const [{ atual, todas, minhas, trabalho }, defs, foraDaObra, partes] = await Promise.all([obraAtual(), todasAsRotas(), permissoes.contexto(null), partesLigadas()]);
  const perm = atual ? await permissoes.contexto(atual.obra.id) : null;
  const daObra = perm && perm.obra && perm.atuante ? contextoDaObra(perm) : null;
  const emVerComo = sessao.emVerComo();
  ligarPartes(partes);
  return {
    atual, todas, minhas, trabalho, daObra, defs,
    // Em "ver como" a pessoa daquele papel não vê saldo nem loja (o cabeçalho esconde o saldo, js/permissoes.js): a
    // barra não responde "meu saldo" e as funções de Tijolos do app somem (achado da conferência do Painel da obra).
    foraDaObra: emVerComo ? { ...foraDaObra, pagaTijolos: false } : foraDaObra,
    // Em "ver como" a tela mostra o que a pessoa daquele papel vê: sem criar obra (nem calculadora).
    criaObra: !emVerComo && mostraCalculadora({ minhas: minhas.length, trabalho: trabalho.length }),
    ...partes,
  };
}

async function sim(fn) {
  try {
    return (await fn()) === true;
  } catch {
    return false;
  }
}

/**
 * As partes que só existem ligadas. Sem servidor: nenhuma. O crédito só com a chave da instalação (padrão desligado).
 * Em "ver como" nenhuma: são da conta de quem usa o app, não do papel.
 */
async function partesLigadas() {
  if (sessao.emVerComo()) return { prumo: false, credito: false, autorizacoes: false, nuvem: false };
  // "Guardar na nuvem": só no modo servidor e enquanto este aparelho não entrou na conta da nuvem. Sem servidor,
  // prepararServidor não faz pedido nenhum e a função não existe (nem no grupo Mais, nem na barra).
  const nuvem = await sim(async () => {
    await auth.prepararServidor();
    return auth.mostrarGuardarNaNuvem();
  });
  if (!(await sim(prumoNoApp))) return { prumo: false, credito: false, autorizacoes: false, nuvem };
  // Na demonstração do Prumo (chave `prumoDemo`, sem servidor), o crédito de exemplo também aparece.
  const credito = prumoEmDemonstracao() || (await sim(async () => (await lerInstalacao()).credito));
  // Autorizações: com o crédito ligado, ou desligado quando a conta já deu alguma (retirar fica sempre possível). O
  // aparelho pode não saber (aparelho novo, depois de sair da conta ou de "Apagar os dados"): o cliente pergunta ao
  // servidor uma vez por abertura (sem esperar), e a resposta vale para o grupo e a barra dali em diante.
  const autorizacoes = credito || (await sim(autorizacoesNaConta));
  return { prumo: true, credito, autorizacoes, nuvem };
}

/**
 * A função que a pessoa pode abrir agora, com o destino ({href} ou {acao}); null quando não pode.
 * @param {import('../grupos.js').Funcao} fn
 * @param {Awaited<ReturnType<typeof contextoDosGrupos>>} c
 */
export function destinoDaFuncao(fn, c) {
  // Parte desligada na instalação (a Planta 3D fora do MVP): não aparece em grupo nenhum.
  if (fn.parte && !parteLigada(fn.parte)) return null;
  if (fn.rota) {
    // A rede de profissionais é da pessoa: só com conta e fora do "ver como" (no "ver como" a tela mostra a obra).
    if (fn.rede && (sessao.emVerComo() || !(c.foraDaObra && c.foraDaObra.conta))) return null;
    if (fn.criaObra && !c.criaObra) return null;
    // Só sem obra aberta (a conversa "Detalhar a obra" da calculadora; com obra, vale a da obra).
    if (fn.semObra && c.daObra && c.daObra.obra) return null;
    if (fn.trabalha && !c.trabalho.length) return null;
    if (fn.pagaTijolos && !c.foraDaObra.pagaTijolos) return null;
    if (fn.prumo && c.prumo !== true) return null;
    if (fn.credito && c.credito !== true) return null;
    if (fn.autorizacoes && c.autorizacoes !== true) return null;
    if (fn.nuvem && c.nuvem !== true) return null;
    if (!c.defs.some((d) => d.padrao.test(fn.rota))) return null;
    // Estimativa primeiro: o que nasce em "nova-obra" é uma estimativa; a função leva o nome da tela que abre (menos
    // para quem disse que a obra já começou: essa continua "Nova obra").
    if (fn.id === 'nova-obra' && novidadeLigada('estimativaPrimeiro') && nasceComoEstimativaJaSabida() !== false) {
      return { href: `#${fn.rota}`, rota: fn.rota, ...NOVA_ESTIMATIVA };
    }
    return { href: `#${fn.rota}`, rota: fn.rota };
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
  // Estimativa primeiro (js/nucleo/fase.js): a Memória da casa (garantias, notas, fotos) é da obra iniciada.
  if (fn.casa && emEstimativa(ctx.obra)) return null;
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
  // Na estimativa só abre o que é de estimativa (planta, 3D, custo por etapa, prazo, lista): compras, equipe, fotos e
  // o resto da obra em andamento ficam para depois do "Iniciar a obra".
  if (!rotaNaFase(rota, ctx.obra)) return null;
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

/** A grade dos grupos (duas linhas de 4), cada um abre 'grupo-<chave>': o azulejo na cor do grupo e o nome. */
export function gradeDosGrupos(grupos) {
  return html`<nav class="grade-de-icones grade-dos-grupos" aria-label="Funções do app" data-grade-de-icones="${grupos.length}" data-grade-dos-grupos>
    ${grupos.map((g) => html`<a class="icone-da-grade" href="#grupo-${g.chave}" data-icone="grupo-${g.chave}" data-grupo="${g.chave}" aria-label="${g.nome}"><span class="icone-da-grade-desenho azulejo g-${familiaDoIcone(g.icone)}">${iconeDoGrupo(g.icone)}</span><span class="icone-da-grade-nome">${g.nome}</span></a>`)}
  </nav>`;
}

/**
 * Os exemplos do "Não achou?" que valem para quem está usando: só os que levam a uma função que a pessoa abre agora.
 * @param {string} chave do grupo
 * @param {Set<string>} abertas ids das funções do grupo que a pessoa abre
 */
export function exemplosQueValem(chave, abertas) {
  return (EXEMPLOS_DOS_GRUPOS[chave] || []).filter((frase) => {
    const achado = acharFuncao(frase);
    return Boolean(achado && achado.tipo === 'funcao' && achado.grupo === chave && abertas.has(achado.id));
  });
}

/** A caixa "Não achou?": escreva ou fale lá embaixo; os exemplos põem a frase no campo da barra. */
function caixaNaoAchou(exemplos) {
  return html`<aside class="nao-achou" data-nao-achou aria-label="Não achou?">
    ${icone('microfone', 'nao-achou-icone')}
    <div class="nao-achou-texto">
      <p><strong>Não achou?</strong> Fale ou escreva lá embaixo.</p>
      ${exemplos.length ? html`<div class="nao-achou-exemplos">${exemplos.map((frase) => html`<button class="nao-achou-exemplo" type="button" data-acao="nao-achou" data-frase="${frase}">${frase}</button>`)}</div>` : ''}
    </div>
  </aside>`;
}

/** Linha de uma função na tela do grupo. */
function linhaDaFuncao(fn) {
  const dentro = html`<span class="azulejo grupo-funcao-icone g-${familiaDoIcone(fn.icone)}">${iconeDoGrupo(fn.icone)}</span>
    <span class="grupo-funcao-texto"><span class="grupo-funcao-nome">${fn.nome}</span><span class="grupo-funcao-sub">${fn.sub}</span></span>
    <span class="grupo-funcao-seta">${icone('avancar')}</span>`;
  if (fn.href) return html`<li><a class="grupo-funcao" href="${fn.href}" data-funcao="${fn.id}" data-icone-nome="${fn.icone}">${dentro}</a></li>`;
  return html`<li><button class="grupo-funcao" type="button" data-acao="${fn.acao}" data-funcao="${fn.id}" data-icone-nome="${fn.icone}">${dentro}</button></li>`;
}

/**
 * A lista do grupo: as funções do dia a dia primeiro (principal) e o resto fechado em "Mais opções deste grupo"
 * (pesquisa com usuários, rodada 2). Sem nenhuma principal à vista para o papel, ou com até 4 no total, vai tudo junto.
 */
function listaDoGrupo(funcoes) {
  const principais = funcoes.filter((fn) => fn.principal);
  const outras = funcoes.filter((fn) => !fn.principal);
  if (!principais.length || !outras.length || funcoes.length <= 4) {
    return html`<ul class="grupo-lista" data-funcoes="${funcoes.length}">${funcoes.map(linhaDaFuncao)}</ul>`;
  }
  return html`<ul class="grupo-lista" data-funcoes="${principais.length}">${principais.map(linhaDaFuncao)}</ul>
    <details class="recolhe grupo-mais-opcoes" data-mais-opcoes="${outras.length}">
      <summary>Mais opções deste grupo (${outras.length})</summary>
      <div class="recolhe-corpo"><ul class="grupo-lista">${outras.map(linhaDaFuncao)}</ul></div>
    </details>`;
}

async function renderGrupo(ctx, chave) {
  ctx.observar(['obras', 'membros']);
  const grupo = grupoDaChave(chave);
  const voltar = botao({ rotulo: 'Voltar ao início', href: '#inicio', icone: 'voltar', tipo: 'secundario', largo: true });
  if (!grupo) {
    ctx.mostrar(vazio({ icone: 'placaDeObra', titulo: 'Grupo não encontrado', texto: 'Volte ao início e escolha de novo.', acoes: voltar }));
    return;
  }
  ctx.titulo(grupo.nome);
  const c = await contextoDosGrupos();
  // Um caminho só por função (rodada 2): a que tem a porta dentro de outra tela (soBarra) sai da lista; a barra acha.
  const todas = funcoesDoGrupo(grupo, c);
  const comConta = Boolean(c.foraDaObra && c.foraDaObra.conta);
  const funcoes = todas.filter((fn) => !fn.soBarra || (fn.soBarraComConta && !comConta));
  const precisaDeObra = grupo.funcoes.some((fn) => fn.sufixo || fn.casa);
  const daObra = c.daObra && c.daObra.obra;
  const exemplos = exemplosQueValem(grupo.chave, new Set(todas.map((fn) => fn.id)));
  ctx.mostrar(html`<div class="pilha grupo" data-grupo-tela="${grupo.chave}">
    <div class="grupo-cab">
      <span class="azulejo grupo-cab-azulejo g-${familiaDoIcone(grupo.icone)}">${iconeDoGrupo(grupo.icone)}</span>
      <div class="grupo-cab-texto">
        <h2 class="grupo-cab-nome">${grupo.nome}</h2>
        ${precisaDeObra && daObra
    ? html`<p class="grupo-obra" data-grupo-obra="${daObra.id}">Obra atual: <strong>${daObra.nome || 'Obra sem nome'}</strong></p>`
    : html`<p class="grupo-cab-sub">${grupo.sub}</p>`}
      </div>
    </div>
    ${funcoes.length
    ? listaDoGrupo(funcoes)
    : vazio({ icone: grupo.icone, titulo: 'Nada aqui para você', texto: precisaDeObra && !daObra ? 'Escolha ou crie uma obra antes.' : 'Estas funções ficam com outras pessoas da obra.', acoes: botao({ rotulo: 'Ver minhas obras', href: '#obras', tipo: 'secundario', icone: 'predios' }) })}
    ${caixaNaoAchou(exemplos)}
    <div class="acoes">${voltar}</div>
  </div>`);
  ctx.acoes({
    // Põe a frase no campo da barra de baixo e dá o foco (não envia: a pessoa confere e manda).
    'nao-achou': (el) => {
      const campo = document.getElementById(CAMPO_DA_BARRA);
      if (!(campo instanceof HTMLTextAreaElement) && !(campo instanceof HTMLInputElement)) return;
      campo.value = String(el.dataset.frase || '');
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      campo.focus();
    },
    exemplo: (el) => carregarExemplo(ctx, el),
  });
  // "Autorizações" aparece quando a conta tem alguma, mesmo com o crédito desligado. O aparelho pode ainda não saber (a
  // pergunta ao servidor sai uma vez por abertura, sem esperar): quando o servidor responder que tem, a tela se
  // redesenha, se a pessoa ainda estiver nela.
  if (c.prumo && !c.autorizacoes && grupo.funcoes.some((fn) => fn.autorizacoes)) {
    let saiu = false;
    ctx.aoSair(() => { saiu = true; });
    // Redesenha uma vez só: o desenho novo lê a mesma memória e já mostra "Autorizações".
    autorizacoesNaConta({ esperar: 15000 }).then((tem) => { if (tem && !saiu) ctx.atualizar(); }, () => {});
  }
}

/** "Obra de exemplo" (a função do grupo Obras): carrega e abre o Resumo dela. */
async function carregarExemplo(ctx, el) {
  el.disabled = true;
  try {
    const obra = await obras.carregarObraDeExemplo(ctx.conta);
    aviso('Obra de exemplo carregada.', { tipo: 'ok' });
    ctx.ir(`obra-${obra.id}`);
  } catch (erro) {
    el.disabled = false;
    throw erro;
  }
}

/**
 * "Todas as funções" (o atalho "Mais" da tela inicial; pedido do dono, 12/12/2026: a tela inicial com 5 atalhos e o
 * resto a um toque): a grade dos grupos no alto e, embaixo, cada grupo com todas as funções que a pessoa abre agora.
 * Assim toda função fica a dois toques da tela inicial (Mais e a função). As que têm a porta dentro de outra tela
 * (soBarra) ficam fora, como na tela do grupo.
 */
async function renderFuncoes(ctx) {
  ctx.observar(['obras', 'membros']);
  const c = await contextoDosGrupos();
  const comConta = Boolean(c.foraDaObra && c.foraDaObra.conta);
  const grupos = gruposVisiveis(c).map((g) => ({ ...g, funcoes: g.funcoes.filter((fn) => !fn.soBarra || (fn.soBarraComConta && !comConta)) })).filter((g) => g.funcoes.length);
  const daObra = c.daObra && c.daObra.obra;
  ctx.mostrar(html`<div class="pilha grupo funcoes-todas" data-todas-as-funcoes>
    ${daObra ? html`<p class="grupo-obra" data-grupo-obra="${daObra.id}">Obra atual: <strong>${daObra.nome || 'Obra sem nome'}</strong></p>` : ''}
    ${gradeDosGrupos(grupos)}
    ${grupos.map((g) => html`<section class="funcoes-grupo" data-funcoes-do-grupo="${g.chave}" aria-labelledby="funcoes-${g.chave}">
      <h2 class="funcoes-grupo-nome" id="funcoes-${g.chave}">${g.nome}</h2>
      <ul class="grupo-lista" data-funcoes="${g.funcoes.length}">${g.funcoes.map(linhaDaFuncao)}</ul>
    </section>`)}
  </div>`);
  ctx.acoes({ exemplo: (el) => carregarExemplo(ctx, el) });
}

export const rotas = [
  { padrao: /^funcoes$/, titulo: 'Todas as funções', simulado: false, exemplo: false, render: renderFuncoes, barraDeBaixo: (barra, info) => desenharBarra(barra, info) },
  // A barra de baixo da tela inicial também aqui: o "Não achou?" escreve nela.
  { padrao: /^grupo-([a-z]+)$/, titulo: 'Funções', simulado: false, exemplo: false, render: renderGrupo, barraDeBaixo: (barra, info) => desenharBarra(barra, info) },
];
