// Galeria de estilos de casa (dados/estilos.json): inspiração explicada, sem efeito no orçamento.
// Rotas: 'estilos' (a galeria com o desenho e o nome de cada estilo e o filtro por região), 'estilos-<regiao>' (a
// galeria já numa região), 'estilo-<id>' (a ficha: essência, elementos, clima do Brasil, o que cabe em cada padrão,
// a reforma, as palavras do glossário e as fontes da biblioteca) e 'fachadas' (pedido do dono, 19/12/2026: as frentes
// de casa comum do Brasil, com desenho, o que caracteriza e os materiais; e os atalhos para os modelos de portão, o
// "Portão na foto" e a "Cor da parede pela foto" na fachada). Os desenhos das fachadas são img/fachadas/<id>.svg.
// A tela só explica: não escolhe estilo, não compara um com o outro e não dá preço. O banco é "exemplo, a revisar por
// arquiteto" (selo no topo); o que ainda vem de memória sai marcado "a revisar". Os avisos de estrutura do padrão (do
// banco revisado: telhado muito inclinado, varanda grande, laje em balanço, perto do mar…) saem na ficha, com o padrão
// em que valem; estilo que cita laje, concreto, aço ou fundação leva também o aviso geral do engenheiro.
// O desenho é um SVG do próprio app (img/estilos/<id>.svg), posto com <use>: as cores vêm das variáveis --fx-* ou,
// sem elas, do tema (light-dark), por isso valem nos dois temas sem CSS a mais. Todo texto do arquivo entra como
// texto, nunca como HTML.

import {
  AVISO_ESTRUTURA, ELEMENTOS, LINHA_FIXA, ROTA_DAS_FACHADAS, aRevisar, avisosDoEstilo, citaEstrutura, contarPorRegiao,
  desenhoDaFachada, desenhoDoEstilo, estiloDe, estilosDaRegiao, fachadaFalaDeEstrutura, falaDeEstrutura, lerEstilos,
  regiaoDe, rotaDaRegiao, rotaDoEstilo, termosDoEstilo,
} from '../nucleo/estilos.js';
import { COMO_CONFERIDA, TIPOS, fonteDe, lerFontes, rotaDasFontes } from '../nucleo/fontes.js';
import { PADROES } from '../nucleo/modelo.js';
import { nomeDoPadrao } from '../nucleo/calculadora.js';
import {
  html, cru, botao, cartao, secao, nota, etiqueta, explica, comoFunciona, icone, vazio, lista, abas,
} from '../ui.js';

const SELO_DA_TELA = 'exemplo';
const TODOS = 'todos';
const A_REVISAR = 'a revisar';

// Os arquivos são lidos uma vez por abertura do app (e de novo se a leitura falhar).
let leituraDosEstilos = null;
let leituraDasFontes = null;

function lerJson(caminho) {
  return fetch(new URL(caminho, import.meta.url)).then((resposta) => {
    if (!resposta.ok) throw new Error(`não deu para ler ${caminho}`);
    return resposta.json();
  });
}

function lerArquivo() {
  if (!leituraDosEstilos) {
    leituraDosEstilos = lerJson('../../dados/estilos.json').then(lerEstilos).catch((erro) => {
      leituraDosEstilos = null; // deixa tentar de novo
      throw erro;
    });
  }
  return leituraDosEstilos;
}

/** A biblioteca de fontes, para mostrar o título de cada fonte do estilo. Sem ela, a ficha só leva para a lista. */
function lerBiblioteca() {
  if (!leituraDasFontes) {
    leituraDasFontes = lerJson('../../dados/fontes.json').then(lerFontes).catch(() => {
      leituraDasFontes = null;
      return null;
    });
  }
  return leituraDasFontes;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * O desenho do estilo. Pequeno (na galeria) é enfeite: o nome está ao lado. Grande (na ficha) é figura com rótulo.
 * O endereço vem do id já conferido (nunca de texto do arquivo).
 */
function desenho(estilo, grande = false) {
  const arquivo = desenhoDoEstilo(estilo.id);
  if (!arquivo) return '';
  if (grande) {
    return html`<svg viewBox="0 0 320 190" width="100%" role="img" aria-label="${`Desenho da fachada no estilo ${estilo.nome}`}" data-desenho="${estilo.id}"><use href="${arquivo}#fachada"></use></svg>`;
  }
  return html`<svg viewBox="0 0 320 190" width="112" height="67" aria-hidden="true" focusable="false" data-desenho="${estilo.id}"><use href="${arquivo}#fachada"></use></svg>`;
}

/** Uma linha da galeria: o desenho, o nome e a região, e leva à ficha. */
function linhaDoEstilo(estilo, banco) {
  const regiao = regiaoDe(estilo.regiao, banco);
  return html`<li><a class="lista-item lista-toque" href="#${rotaDoEstilo(estilo.id)}" data-estilo="${estilo.id}">
    ${desenho(estilo)}
    <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">${estilo.nome}</span><span class="lista-sub">${regiao ? regiao.nome : ''}</span></span></span>
    <span class="lista-seta">${icone('avancar')}</span>
  </a></li>`;
}

function linhaDaContagem(banco, regiao) {
  const quantos = estilosDaRegiao(banco, regiao).length;
  const r = regiaoDe(regiao, banco);
  return r ? `${r.nome}: ${plural(quantos, 'estilo', 'estilos')}.` : `${plural(quantos, 'estilo', 'estilos')}.`;
}

function listaDaGaleria(banco, regiao) {
  return html`${estilosDaRegiao(banco, regiao).map((s) => linhaDoEstilo(s, banco))}`;
}

/** As palavras de arquitetura (o glossário), num bloco que abre com um toque. */
function blocoDoGlossario(verbetes, { titulo, dados }) {
  if (!verbetes.length) return '';
  const temEstrutura = verbetes.some((g) => falaDeEstrutura({ essencia: `${g.termo} ${g.oQueE}` }));
  return html`<details class="recolhe" ${cru(dados)}>
    <summary><span>${titulo} <span class="mudo pequeno">(${verbetes.length})</span></span></summary>
    <div class="recolhe-corpo pilha-p">
      ${lista(verbetes.map((g) => ({ titulo: g.termo, sub: g.oQueE, dados: { termo: g.termo } })))}
      ${temEstrutura ? nota({ tipo: 'alerta', texto: AVISO_ESTRUTURA }) : ''}
    </div>
  </details>`;
}

const COMO_FUNCIONA = [
  'Cada estilo tem um desenho do próprio app e a explicação do telhado, da fachada, das janelas e portas, do piso, da varanda, do jardim e das cores.',
  'A ficha mostra também como o estilo se ajeita ao clima do Brasil, o que cabe no padrão simples, no médio e no alto e o que dá para trazer numa reforma.',
  'O app não escolhe o estilo por você nem compara um com o outro: a escolha é sua, com o arquiteto.',
  'O banco de estilos é exemplo, a revisar por arquiteto. O que ainda vem de memória aparece marcado "a revisar".',
  'O desenho mostra uma versão do estilo, não o projeto da sua casa. O efeito no orçamento entra quando você detalhar a obra.',
];

function telaDeErro(ctx) {
  ctx.mostrar(vazio({
    icone: 'casa',
    titulo: 'Não deu para abrir os estilos de casa',
    texto: 'Confira a internet e tente de novo.',
    acoes: botao({ rotulo: 'Tentar de novo', acao: 'tentar-estilos', tipo: 'secundario', icone: 'recarregar' }),
  }));
  ctx.acoes({ 'tentar-estilos': () => ctx.atualizar() });
}

// ───────────────────────── galeria ─────────────────────────

async function renderGaleria(ctx, pedida = '') {
  let banco;
  try {
    banco = await lerArquivo();
  } catch {
    telaDeErro(ctx);
    return;
  }
  const regiao = regiaoDe(pedida, banco) ? pedida : '';
  const contagem = contarPorRegiao(banco);
  const itens = [
    { id: TODOS, rotulo: 'Todos', contagem: banco.estilos.length },
    ...banco.regioes.map((r) => ({ id: r.id, rotulo: r.nome, contagem: contagem[r.id] })),
  ];

  ctx.mostrar(html`<div class="pilha" data-estilos>
    ${explica('Estilos de casa do Brasil e do mundo, com desenho e explicação em palavras simples.')}
    <div data-linha-fixa>${nota({ tipo: 'info', texto: LINHA_FIXA })}</div>
    ${secao('Fachadas e portões', html`<div data-atalhos-da-frente>${lista(atalhosDaFrente(banco.fachadas.length))}</div>`)}
    ${pedida && !regiao ? html`<div data-regiao-desconhecida>${nota({ tipo: 'info', texto: 'Não achamos essa região. Aqui estão todos os estilos.' })}</div>` : ''}
    <div class="pilha-p">
      <div data-filtro-regiao>${abas({ itens, ativa: regiao || TODOS, acao: 'filtrar-regiao' })}</div>
      <p class="mudo pequeno" data-contagem-dos-estilos role="status" aria-live="polite">${linhaDaContagem(banco, regiao)}</p>
      <ul class="lista" data-galeria>${listaDaGaleria(banco, regiao)}</ul>
    </div>
    ${blocoDoGlossario(banco.glossario, { titulo: 'Palavras de arquitetura', dados: 'data-glossario' })}
    ${comoFunciona(html`<ul class="como-funciona-lista">${COMO_FUNCIONA.map((t) => html`<li>${t}</li>`)}</ul>`)}
  </div>`);

  const galeria = ctx.raiz.querySelector('[data-galeria]');
  const linha = ctx.raiz.querySelector('[data-contagem-dos-estilos]');
  ctx.acoes({
    'filtrar-regiao': (el) => {
      const escolhida = regiaoDe(el.dataset.id, banco) ? el.dataset.id : '';
      for (const aba of ctx.raiz.querySelectorAll('[data-filtro-regiao] [role="tab"]')) {
        aba.setAttribute('aria-selected', aba.dataset.id === (escolhida || TODOS) ? 'true' : 'false');
      }
      galeria.innerHTML = listaDaGaleria(banco, escolhida).toString();
      linha.textContent = linhaDaContagem(banco, escolhida);
    },
  });
}

// ───────────────────────── fachadas de casa comum ─────────────────────────

/** Os atalhos da frente da casa: as fachadas, os portões, o portão na foto e a cor da fachada. */
function atalhosDaFrente(quantasFachadas, { comFachadas = true } = {}) {
  return [
    comFachadas && quantasFachadas ? { titulo: 'Fachadas de casa comum', sub: `${plural(quantasFachadas, 'modelo', 'modelos')} com desenho e materiais`, icone: 'frenteDeCasa', href: `#${ROTA_DAS_FACHADAS}`, dados: { atalho: 'fachadas' } } : null,
    { titulo: 'Modelos de portão', sub: 'Tipos, onde serve e cuidados', icone: 'portao', href: '#portoes', dados: { atalho: 'portoes' } },
    { titulo: 'Portão na foto', sub: 'Marque o vão na foto da sua casa e veja o portão', icone: 'portaoNaFoto', href: '#portao-na-foto', dados: { atalho: 'portao-na-foto' } },
    { titulo: 'Cor da fachada pela foto', sub: 'Abra a foto da frente da casa e toque na fachada', icone: 'roloNaFoto', href: '#cor-parede', dados: { atalho: 'cor-parede' } },
  ].filter(Boolean);
}

/** O desenho da fachada: figura com rótulo (o que o desenho mostra). O endereço vem do id já conferido. */
function desenhoDeFachada(f) {
  const arquivo = desenhoDaFachada(f.id);
  if (!arquivo) return '';
  return html`<svg class="fach-desenho" viewBox="0 0 320 190" width="100%" role="img" aria-label="${`Desenho: ${f.desenho.mostra}`}" data-desenho-da-fachada="${f.id}"><use href="${arquivo}#fachada"></use></svg>`;
}

function cartaoDaFachada(f) {
  return html`<article class="fach-cartao" id="${`fachada-${f.id}`}" data-fachada="${f.id}" aria-labelledby="${`fach-nome-${f.id}`}">
    <div class="fach-figura">${desenhoDeFachada(f)}</div>
    <div class="fach-texto">
      <h2 class="fach-nome" id="${`fach-nome-${f.id}`}">${f.nome}</h2>
      <p class="fach-oquee">${f.oQueE}</p>
      <h3 class="fach-subtitulo">Materiais comuns</h3>
      <ul class="fach-materiais" data-materiais>${f.materiais.map((m) => html`<li>${m}</li>`)}</ul>
      ${f.dica ? html`<p class="fach-dica mudo" data-dica>${f.dica}</p>` : ''}
      ${fachadaFalaDeEstrutura(f) ? html`<div data-aviso-estrutura>${nota({ tipo: 'alerta', texto: AVISO_ESTRUTURA })}</div>` : ''}
    </div>
  </article>`;
}

const COMO_FUNCIONA_DAS_FACHADAS = [
  'Cada fachada tem um desenho do próprio app, feito para mostrar o jeito da frente, não o projeto da sua casa.',
  'Os materiais são os mais comuns em cada jeito de frente. Dá para trocar quase todos: converse com quem vai fazer.',
  'Para ver na sua casa, use "Portão na foto" e "Cor da fachada pela foto": a foto fica só no seu aparelho.',
];

async function renderFachadas(ctx) {
  let banco;
  try {
    banco = await lerArquivo();
  } catch {
    telaDeErro(ctx);
    return;
  }
  ctx.mostrar(html`<div class="pilha fach" data-fachadas>
    ${explica('Jeitos comuns de frente de casa no Brasil, com desenho e os materiais de cada um.')}
    <div data-linha-fixa>${nota({ tipo: 'info', texto: LINHA_FIXA })}</div>
    ${secao('Ver na sua casa', html`<div data-atalhos-da-frente>${lista(atalhosDaFrente(0, { comFachadas: false }))}</div>`)}
    ${banco.fachadas.length
    ? html`<div class="fach-lista" data-lista-de-fachadas>${banco.fachadas.map(cartaoDaFachada)}</div>`
    : nota({ tipo: 'info', texto: 'As fachadas não abriram. Confira a internet e tente de novo.' })}
    ${comoFunciona(html`<ul class="como-funciona-lista">${COMO_FUNCIONA_DAS_FACHADAS.map((t) => html`<li>${t}</li>`)}</ul>`)}
    <div class="acoes-lado">
      ${botao({ rotulo: 'Ver os estilos de casa', href: '#estilos', tipo: 'secundario', icone: 'arquitetura' })}
    </div>
  </div>`);
}

// ───────────────────────── ficha ─────────────────────────

const marcaARevisar = (estilo, parte) => (aRevisar(estilo, parte) ? etiqueta(A_REVISAR, 'alerta') : '');

/** Um parágrafo da ficha, com a marca "a revisar" quando a parte ainda vem de memória. */
function paragrafo(estilo, parte, texto, dado) {
  return html`<div class="pilha-p" ${cru(dado)}${aRevisar(estilo, parte) ? cru(' data-a-revisar') : ''}>
    ${aRevisar(estilo, parte) ? html`<div class="selos">${marcaARevisar(estilo, parte)}</div>` : ''}
    <p>${texto}</p>
  </div>`;
}

/** "No padrão alto:", "Nos padrões médio e alto:" ou nada (o aviso vale nos três padrões). */
function rotuloDosPadroes(padroes) {
  if (padroes.length >= PADROES.length) return '';
  const nomes = padroes.map((p) => nomeDoPadrao(p).toLowerCase());
  return nomes.length === 1 ? `No padrão ${nomes[0]}:` : `Nos padrões ${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}:`;
}

/**
 * O aviso do engenheiro da ficha: os avisos de estrutura do padrão (com o padrão em que valem, quando não são os três)
 * e, se algum texto do estilo cita laje, concreto, aço, viga ou fundação, o aviso geral. Tudo como texto.
 */
function avisoDeEstrutura(estilo) {
  if (!falaDeEstrutura(estilo)) return '';
  const avisos = avisosDoEstilo(estilo);
  return html`<div class="pilha-p" data-aviso-estrutura>
    ${avisos.map((a) => html`<div data-aviso-do-padrao="${a.padroes.join(' ')}">${nota({ tipo: 'alerta', titulo: rotuloDosPadroes(a.padroes), texto: a.texto })}</div>`)}
    ${citaEstrutura(estilo) ? html`<div data-aviso-geral>${nota({ tipo: 'alerta', texto: AVISO_ESTRUTURA })}</div>` : ''}
  </div>`;
}

function notaDaConferencia(estilo) {
  const partes = estilo.conferencia.aRevisar.length;
  const texto = partes
    ? 'Partes deste estilo ainda vêm de memória e estão marcadas "a revisar": exemplo, a revisar por arquiteto.'
    : 'Estilo conferido nas fontes da biblioteca. Mesmo assim, é exemplo, a revisar por arquiteto.';
  return html`<div data-conferencia="${partes ? 'a-revisar' : 'conferido'}">${nota({ tipo: partes ? 'alerta' : 'info', texto })}</div>`;
}

function secaoDasFontes(estilo, biblioteca) {
  const fontes = biblioteca ? estilo.fontes.map((id) => fonteDe(id, biblioteca)).filter(Boolean) : [];
  const todas = botao({ rotulo: 'Ver as fontes dos estilos', href: `#${rotaDasFontes('estilos')}`, tipo: 'texto', icone: 'documento' });
  if (!fontes.length) return secao('De onde vem', html`<div class="pilha-p" data-fontes-do-estilo>${todas}</div>`);
  return secao('De onde vem', html`<div class="pilha-p" data-fontes-do-estilo>
    ${lista(fontes.map((f) => {
    const conferencia = COMO_CONFERIDA[f.comoConferida];
    return {
      titulo: f.titulo,
      sub: TIPOS[f.tipo] || '',
      selos: conferencia ? etiqueta(conferencia.rotulo, conferencia.tom) : '',
      href: `#${rotaDasFontes(f.id)}`,
      dados: { fonte: f.id },
    };
  }))}
    ${todas}
  </div>`);
}

async function renderFicha(ctx, id) {
  let banco;
  try {
    banco = await lerArquivo();
  } catch {
    telaDeErro(ctx);
    return;
  }
  const estilo = estiloDe(id, banco);
  if (!estilo) {
    ctx.mostrar(html`<div data-estilo-desconhecido>${vazio({
      icone: 'casa',
      titulo: 'Não achamos esse estilo',
      texto: 'Veja todos os estilos de casa.',
      acoes: botao({ rotulo: 'Ver os estilos', href: '#estilos', tipo: 'secundario', icone: 'lista' }),
    })}</div>`);
    return;
  }
  const biblioteca = await lerBiblioteca();
  ctx.titulo(estilo.nome);
  const regiao = regiaoDe(estilo.regiao, banco);
  const termos = termosDoEstilo(estilo, banco.glossario);

  ctx.mostrar(html`<div class="pilha" data-ficha="${estilo.id}">
    ${cartao({
    conteudo: html`<div class="pilha-p">${desenho(estilo, true)}<p class="mudo pequeno" data-desenho-mostra>O desenho mostra ${estilo.desenho.mostra}.</p></div>`,
  })}
    <div class="pilha-p">
      <p class="mudo pequeno" data-origem${aRevisar(estilo, 'origem') ? cru(' data-a-revisar') : ''}>${regiao ? regiao.nome : ''} · ${estilo.origem}${aRevisar(estilo, 'origem') ? html` ${marcaARevisar(estilo, 'origem')}` : ''}</p>
      ${paragrafo(estilo, 'essencia', estilo.essencia, 'data-essencia')}
    </div>
    <div data-linha-fixa>${nota({ tipo: 'info', texto: LINHA_FIXA })}</div>
    ${notaDaConferencia(estilo)}
    ${secao('Como é', html`<div class="pilha-p" data-elementos>
      ${lista(ELEMENTOS.map((el) => ({
    titulo: el.nome,
    sub: estilo.elementos[el.id],
    selos: marcaARevisar(estilo, `elementos.${el.id}`) || undefined,
    dados: { elemento: el.id, 'a-revisar': aRevisar(estilo, `elementos.${el.id}`) ? 'sim' : undefined },
  })))}
      ${avisoDeEstrutura(estilo)}
    </div>`)}
    ${secao('No clima do Brasil', paragrafo(estilo, 'clima', estilo.clima, 'data-clima'))}
    ${secao('Em cada padrão', html`<div class="pilha-p" data-padroes${aRevisar(estilo, 'padroes') ? cru(' data-a-revisar') : ''}>
      ${aRevisar(estilo, 'padroes') ? html`<div class="selos">${marcaARevisar(estilo, 'padroes')}</div>` : ''}
      ${lista(PADROES.map((p) => ({ titulo: nomeDoPadrao(p), sub: estilo.padroes[p], dados: { padrao: p } })))}
    </div>`)}
    ${secao('Na reforma', paragrafo(estilo, 'naReforma', estilo.naReforma, 'data-reforma'))}
    ${blocoDoGlossario(termos, { titulo: 'O que é isso?', dados: 'data-termos' })}
    ${secaoDasFontes(estilo, biblioteca)}
    ${comoFunciona(html`<ul class="como-funciona-lista">${COMO_FUNCIONA.map((t) => html`<li>${t}</li>`)}</ul>`)}
    <div class="acoes-lado" data-outros-estilos>
      ${botao({ rotulo: 'Ver todos os estilos', href: '#estilos', tipo: 'secundario', icone: 'lista' })}
      ${regiao ? botao({ rotulo: `Estilos: ${regiao.nome}`, href: `#${rotaDaRegiao(regiao.id)}`, tipo: 'secundario', icone: 'casa' }) : ''}
    </div>
  </div>`);
}

export const rotas = [
  { padrao: /^estilos$/, titulo: 'Estilos de casa', simulado: false, exemplo: SELO_DA_TELA, render: (ctx) => renderGaleria(ctx, '') },
  { padrao: /^estilos-([a-z]+)$/, titulo: 'Estilos de casa', simulado: false, exemplo: SELO_DA_TELA, render: (ctx, regiao) => renderGaleria(ctx, regiao) },
  { padrao: /^estilo-([a-z0-9]+(?:-[a-z0-9]+)*)$/, titulo: 'Estilo de casa', simulado: false, exemplo: SELO_DA_TELA, render: renderFicha },
  { padrao: /^fachadas$/, titulo: 'Fachadas de casa', simulado: false, exemplo: SELO_DA_TELA, render: renderFachadas },
];
