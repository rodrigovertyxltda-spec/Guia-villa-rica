// "Equipe e prazo" da obra: quanta gente de cada função a obra pede, em quanto tempo termina com a equipe que a pessoa
// tem ("Tenho esta equipe") e quanta gente precisa para terminar num prazo ("Quero terminar em"), com o mês a mês de
// quem entra e quem sai. As contas são todas de js/nucleo/equipe-prazo.js; aqui é só tela.
// Dinheiro só aparece com a diária que a própria pessoa informou na folha da obra, e só para quem vê a folha e os preços.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import { parteLigada } from '../../instalacao.js';
import {
  html, botao, campo, cartao, secao, lista, nota, linhaValor, abas, vazio, explica, comoFunciona, dinheiro, numero, mes,
} from '../../ui.js';
import {
  trabalhoDaObra, prazoComEquipe, equipeParaPrazo, equipeTipica, equipeDaFolha, custoPelasDiarias, nomeDaFuncao,
  FUNCOES, DIAS_UTEIS_POR_MES, LIMITE_DE_PESSOAS, LIMITE_DE_MESES, DIAS_MINIMOS_POR_PESSOA,
} from '../../nucleo/equipe-prazo.js';
import { emEstimativa, prazoDaEstimativa } from '../../nucleo/fase.js';
import { lerEquipe, rotaDaEquipe } from './comum.js';

/** Rota da tela "Equipe e prazo" de uma obra. */
export function rotaDaEquipeEPrazo(obraId) {
  return `obra-${obraId}-equipe-prazo`;
}

// O que a pessoa escolheu, por obra, enquanto o app está aberto: o modo, a equipe, o prazo e os dias do mês.
const escolhas = new Map();
// A pergunta que veio da barra de baixo ("em quanto tempo termino com 2 pedreiros"), lida na próxima vez que a tela abre.
let daBarra = null;

/**
 * Deixa a pergunta da barra para a tela ler quando abrir (js/nucleo/equipe-prazo.js, perguntaDeEquipe).
 * @param {{modo: 'prazo'|'equipe', equipe?: Record<string, number>, funcao?: string|null, meses?: number|null}|null} pergunta
 */
export function pedirPelaBarra(pergunta) {
  daBarra = pergunta && (pergunta.modo === 'prazo' || pergunta.modo === 'equipe') ? pergunta : null;
}

const meses = (n) => `${numero(n, n % 1 ? 1 : 0)} ${n === 1 ? 'mês' : 'meses'}`;
const dias = (n) => `${numero(n, 0)} ${n === 1 ? 'dia' : 'dias'}`;
const diasDeServico = (n) => `${numero(n, n % 1 ? 1 : 0)} ${n === 1 ? 'dia' : 'dias'} de serviço`;
const listaDePessoas = (pessoas) => Object.entries(pessoas).map(([f, n]) => nomeDaFuncao(f, n)).join(', ');

// Enquanto a obra é só estimativa, ela não tem dia de começar (quem diz é "Iniciar a obra"): o mês a mês sai como
// "Mês 1, Mês 2", sem o mês do calendário, que ficaria velho com a estimativa guardada.
const inicioDaConta = (obra) => (emEstimativa(obra) ? undefined : obra.inicioPrevisto);

/**
 * O resumo curto da obra com a equipe típica, para o cartão do Resumo: { meses, picoTotal } ou null (obra sem etapa
 * com composição). Não grava nada.
 */
export async function resumoDaEquipeEPrazo(obra, etapas) {
  const composicoes = await bases.composicoes().catch(() => null);
  if (!composicoes) return null;
  const trabalho = trabalhoDaObra(etapas, composicoes);
  if (!trabalho.etapas.length) return null;
  const r = prazoComEquipe(trabalho, {}, { inicio: inicioDaConta(obra) });
  return r.ok ? { meses: r.meses, totalDias: r.totalDias, picoTotal: r.picoTotal, funcoes: r.funcoes } : null;
}

/**
 * O cartão "Equipe e prazo" do Resumo da obra (só quando há conta para mostrar).
 * @param {string} obraId
 * @param {object|null} resumo o de resumoDaEquipeEPrazo
 * @param {{mesesInteiros?: boolean}} [o] mesesInteiros (estimativa primeiro): o prazo sai como na tela Estimativa,
 *   em meses inteiros ("cerca de 6 meses"); a obra que acabou de ser iniciada não troca de número
 */
export function cartaoDaEquipeEPrazo(obraId, resumo, o = {}) {
  if (!resumo) return '';
  const pico = resumo.funcoes.filter((f) => f.pico > 0).slice(0, 3).map((f) => nomeDaFuncao(f.funcao, f.pico));
  const prazo = (o && o.mesesInteiros === true && prazoDaEstimativa(resumo.meses)) || `cerca de ${meses(resumo.meses)}`;
  return html`<div data-cartao-equipe-prazo>${cartao({
    titulo: 'Equipe e prazo',
    icone: 'ampulheta',
    sub: 'Quanta gente a obra pede e em quanto tempo termina',
    conteudo: html`
      ${linhaValor('Com a equipe típica', prazo)}
      ${linhaValor('Mais gente ao mesmo tempo', `${resumo.picoTotal} ${resumo.picoTotal === 1 ? 'pessoa' : 'pessoas'}`)}
      ${pico.length ? html`<p class="mudo pequeno">${pico.join(', ')}…</p>` : ''}`,
    rodape: botao({ rotulo: 'Calcular equipe e prazo', href: `#${rotaDaEquipeEPrazo(obraId)}`, icone: 'ampulheta', tipo: 'secundario', largo: true, dados: { caminho: 'equipe-prazo' } }),
  })}</div>`;
}

function escolhaDaObra(obraId) {
  if (!escolhas.has(obraId)) escolhas.set(obraId, { modo: 'prazo', equipe: null, meses: null, diasUteis: DIAS_UTEIS_POR_MES });
  return escolhas.get(obraId);
}

function aplicarPerguntaDaBarra(escolha) {
  if (!daBarra) return;
  const p = daBarra;
  daBarra = null;
  if (p.modo === 'prazo') {
    escolha.modo = 'prazo';
    escolha.equipe = { ...(escolha.equipe || {}), ...(p.equipe || {}) };
    escolha.daBarra = 'prazo';
  } else {
    escolha.modo = 'equipe';
    if (Number(p.meses) > 0) escolha.meses = Number(p.meses);
    escolha.daBarra = p.funcao ? `equipe:${p.funcao}` : 'equipe';
  }
}

// ───────────────────────── partes da tela ─────────────────────────

function formularioDoPrazo(trabalho, equipe, origem, escolha) {
  return html`<form class="pilha" data-acao="calcular" data-form-prazo novalidate>
    <p class="mudo pequeno">${origem}</p>
    <div class="equipe-prazo-campos">
      ${trabalho.funcoes.map((f) => campo({
    rotulo: (FUNCOES[f] ? FUNCOES[f].plural : f),
    nome: `f-${f}`,
    tipo: 'number',
    modo: 'numeric',
    valor: equipe[f] ?? '',
    dica: `${diasDeServico(trabalho.total[f])}`,
  }))}
    </div>
    ${campo({ rotulo: 'Dias de trabalho no mês', nome: 'diasUteis', tipo: 'number', modo: 'numeric', valor: escolha.diasUteis, dica: 'Sem contar domingos e folgas. O comum é 22.' })}
    ${botao({ rotulo: 'Calcular o prazo', envia: true, icone: 'ampulheta', largo: true })}
  </form>`;
}

function formularioDaEquipe(sugestao, escolha, naEstimativa = false) {
  // Na estimativa o prazo sai em meses inteiros, como na tela Estimativa e no texto mandado ("cerca de 6 meses").
  const tipico = naEstimativa ? (prazoDaEstimativa(sugestao) || `cerca de ${meses(sugestao)}`) : `cerca de ${meses(sugestao)}`;
  const sugerido = naEstimativa ? Math.max(1, Math.round(sugestao)) : sugestao;
  return html`<form class="pilha" data-acao="calcular" data-form-equipe novalidate>
    ${campo({ rotulo: 'Quero terminar em quantos meses', nome: 'meses', tipo: 'number', modo: 'decimal', valor: escolha.meses ?? sugerido, dica: `Com a equipe típica, a obra leva ${tipico}.` })}
    ${campo({ rotulo: 'Dias de trabalho no mês', nome: 'diasUteis', tipo: 'number', modo: 'numeric', valor: escolha.diasUteis, dica: 'Sem contar domingos e folgas. O comum é 22.' })}
    ${botao({ rotulo: 'Calcular a equipe', envia: true, icone: 'ampulheta', largo: true })}
  </form>`;
}

function cartaoDoResultado(r, escolha, naEstimativa = false) {
  // Na estimativa: o mesmo número inteiro de meses da tela Estimativa e do texto mandado (nada de "5,6 meses").
  const emMeses = (n) => (naEstimativa ? (prazoDaEstimativa(n).replace(/^cerca de /, '') || meses(n)) : meses(n));
  if (!r.ok && r.motivo === 'falta-gente') {
    return html`<div data-resultado="falta-gente">${nota({
      tipo: 'alerta',
      titulo: 'Assim a obra não termina.',
      texto: `Falta alguém para: ${r.faltam.map((f) => nomeDaFuncao(f).toLocaleLowerCase('pt-BR')).join(', ')}. Ponha pelo menos 1 de cada.`,
    })}</div>`;
  }
  if (r.modo === 'prazo') {
    return html`<div data-resultado="prazo" data-dias="${r.totalDias}" data-meses="${r.meses}">${cartao({
      destaque: true,
      titulo: 'A obra termina em',
      conteudo: html`
        <p class="numero-grande" data-prazo>cerca de ${emMeses(r.meses)}</p>
        <p class="mudo">${dias(r.totalDias)} de trabalho, contando ${r.diasUteisPorMes} por mês.</p>
        ${r.presumidas.length ? html`<p class="mudo pequeno" data-presumidas>Para ${r.presumidas.map((f) => nomeDaFuncao(f).toLocaleLowerCase('pt-BR')).join(', ')}, a conta usou a equipe típica de cada etapa.</p>` : ''}
        ${r.sobram.length ? html`<div data-sobram>${nota({ tipo: 'info', texto: `Gente a mais não encurta a obra: ${r.sobram.map((f) => nomeDaFuncao(f, 2).toLocaleLowerCase('pt-BR')).join(', ')} além do que a obra pede ficam sem serviço. Cada pessoa precisa de pelo menos ${DIAS_MINIMOS_POR_PESSOA} dias de serviço na etapa.` })}</div>` : ''}`,
    })}</div>`;
  }
  const curto = !r.ok && r.motivo === 'prazo-curto';
  return html`<div data-resultado="${curto ? 'prazo-curto' : 'equipe'}" data-dias="${r.totalDias}" data-meses="${r.meses}">${cartao({
    destaque: true,
    titulo: curto ? `Em ${meses(r.mesesPedidos)} não dá` : `Para terminar em ${meses(r.mesesPedidos)}`,
    conteudo: html`
      ${curto ? html`<p data-prazo-minimo>O mais rápido é cerca de <strong>${emMeses(r.minimoMeses)}</strong>: gente a mais não adianta, porque cada pessoa precisa de pelo menos ${DIAS_MINIMOS_POR_PESSOA} dias de serviço na etapa e uma etapa só começa quando a anterior acaba.</p>` : ''}
      <p class="mudo">${curto ? 'Com o máximo de gente que adianta' : 'Precisa de, no máximo ao mesmo tempo'}:</p>
      <ul class="equipe-prazo-pico" data-pico>${r.funcoes.filter((f) => f.pico > 0).map((f) => html`<li data-funcao="${f.funcao}" data-pessoas="${f.pico}"><strong>${f.pico}</strong> ${(f.pico === 1 ? FUNCOES[f.funcao]?.nome : FUNCOES[f.funcao]?.plural || f.funcao).toLocaleLowerCase('pt-BR')}</li>`)}</ul>
      <p class="mudo pequeno">Fica pronta em ${dias(r.totalDias)} de trabalho (${naEstimativa ? 'cerca de ' : ''}${emMeses(r.meses)}), contando ${r.diasUteisPorMes} por mês.</p>`,
  })}</div>`;
}

function linkDaRede(f) {
  if (!parteLigada('rede')) return '';
  return botao({ rotulo: `Achar ${(FUNCOES[f]?.nome || f).toLocaleLowerCase('pt-BR')} na rede`, acao: 'achar-na-rede', tipo: 'texto', icone: 'lupa', dados: { funcao: f } });
}

function secaoDasFuncoes(r) {
  const linhas = r.funcoes.filter((f) => f.pico > 0).map((f) => html`<li class="equipe-prazo-funcao" data-funcao="${f.funcao}" data-entra="${f.entra}" data-sai="${f.sai}">
    <div class="equipe-prazo-funcao-topo">
      <strong>${nomeDaFuncao(f.funcao, f.pico)}</strong>
      <span class="mudo">${f.entra === f.sai ? `no mês ${f.entra}` : `do mês ${f.entra} ao mês ${f.sai}`}</span>
    </div>
    <p class="mudo pequeno">${diasDeServico(f.homemDia)} na obra toda</p>
    ${linkDaRede(f.funcao)}
  </li>`);
  return html`<div data-quem-entra>${secao('Quem entra e quando sai', html`<ul class="equipe-prazo-funcoes">${linhas}</ul>`, undefined, 'turma')}</div>`;
}

function secaoDosMeses(r) {
  const itens = r.cronograma.map((m) => ({
    titulo: `Mês ${m.numero}${m.mes ? ` · ${mes(m.mes)}` : ''}`,
    sub: `${m.etapas.join(', ')} · ${listaDePessoas(m.pessoas)}`,
    lado: `${m.total} ${m.total === 1 ? 'pessoa' : 'pessoas'}`,
    dados: { mes: m.numero },
  }));
  return html`<div data-mes-a-mes="${r.cronograma.length}">${secao('Mês a mês', lista(itens), undefined, 'gantt')}</div>`;
}

function secaoDasEtapas(r) {
  const itens = r.etapas.map((e) => ({
    titulo: e.nome,
    sub: `${listaDePessoas(e.pessoas)} · ${e.servicos.map((s) => s.nome).join(', ')}`,
    lado: dias(e.dias),
    dados: { etapa: e.id },
  }));
  return html`<details class="recolhe" data-etapas-da-equipe><summary>Etapa por etapa</summary><div class="recolhe-corpo">${lista(itens)}</div></details>`;
}

function cartaoDoCusto(r, diarias) {
  const custo = custoPelasDiarias(r.funcoes, diarias);
  if (!custo.porFuncao.length) return '';
  return html`<div data-custo-pelas-diarias>${cartao({
    titulo: 'Pelas diárias da sua folha',
    sub: 'Dias de serviço × a diária que você informou',
    conteudo: html`
      ${custo.porFuncao.map((c) => linhaValor(`${FUNCOES[c.funcao]?.plural || c.funcao}: ${diasDeServico(c.homemDia)}`, dinheiro(c.valor)))}
      ${linhaValor('Total', dinheiro(custo.total))}
      ${custo.semDiaria.length ? html`<p class="mudo pequeno">Sem diária na folha: ${custo.semDiaria.map((f) => nomeDaFuncao(f).toLocaleLowerCase('pt-BR')).join(', ')}.</p>` : ''}`,
  })}</div>`;
}

// ───────────────────────── a tela ─────────────────────────

async function renderEquipeEPrazo(ctx, obraId) {
  ctx.observar(['etapas', 'equipe', 'combinados', 'obras']);
  const { obra } = ctx;
  const [etapas, composicoes] = await Promise.all([dados.listar('etapas', { obra: obraId }), bases.composicoes()]);
  const trabalho = trabalhoDaObra(etapas, composicoes);
  if (!trabalho.etapas.length) {
    ctx.mostrar(vazio({
      icone: 'ampulheta',
      titulo: trabalho.concluidas ? 'O que a conta usa já está pronto' : 'Ainda não dá para calcular a equipe',
      texto: trabalho.concluidas ? 'As etapas com serviço do app estão concluídas.' : 'A conta usa as etapas da obra com o serviço e a medida. Esta obra ainda não tem.',
      acoes: botao({ rotulo: emEstimativa(obra) ? 'Voltar para a estimativa' : 'Voltar para a obra', href: `#obra-${obraId}`, tipo: 'secundario', icone: 'placaDeObra' }),
    }));
    return;
  }
  const comEquipe = ctx.pode('verFolha') || ctx.pode('cadastrarEquipe');
  const daFolha = comEquipe ? await lerEquipe(obraId).then((b) => equipeDaFolha(b.ativos, b.combinados)).catch(() => null) : null;
  const temFolha = Boolean(daFolha && Object.keys(daFolha.quantos).length);
  const tipica = equipeTipica(trabalho);
  const escolha = escolhaDaObra(obraId);
  aplicarPerguntaDaBarra(escolha);

  // A equipe do formulário: o que a pessoa já digitou, senão a da folha (nas funções que ela tem), senão a típica.
  const equipe = {};
  for (const f of trabalho.funcoes) {
    if (escolha.equipe && escolha.equipe[f] !== undefined) equipe[f] = escolha.equipe[f];
    else if (temFolha && daFolha.quantos[f]) equipe[f] = daFolha.quantos[f];
    else equipe[f] = tipica[f] || 1;
  }
  let origem = 'Comece pela equipe típica da obra e troque pelo que você tem.';
  if (escolha.equipe) origem = 'A equipe que você informou. Troque e calcule de novo.';
  else if (temFolha) origem = 'Veio da equipe cadastrada na obra (o resto, da equipe típica). Troque e calcule de novo.';
  const o = { diasUteisPorMes: escolha.diasUteis, inicio: inicioDaConta(obra) };
  // Na estimativa não há equipe cadastrada nem cronograma (são da obra iniciada): os dois caminhos só aparecem depois.
  const naEstimativa = emEstimativa(obra);
  const sugestao = prazoComEquipe(trabalho, tipica, o);
  const mesesSugeridos = sugestao.ok ? sugestao.meses : 1;
  const r = escolha.modo === 'equipe'
    ? equipeParaPrazo(trabalho, escolha.meses ?? mesesSugeridos, o)
    : prazoComEquipe(trabalho, equipe, o);
  const diarias = daFolha && ctx.pode('verFolha') && ctx.pode('verPrecos') ? daFolha.diarias : null;
  const temResultado = r.ok || r.motivo === 'prazo-curto';
  const asAbas = abas({ itens: [{ id: 'prazo', rotulo: 'Tenho esta equipe' }, { id: 'equipe', rotulo: 'Quero terminar em' }], ativa: escolha.modo, acao: 'modo' });
  const oFormulario = escolha.modo === 'equipe' ? formularioDaEquipe(mesesSugeridos, escolha, naEstimativa) : formularioDoPrazo(trabalho, equipe, origem, escolha);
  // Na estimativa a tela é o "Prazo": a resposta (em quanto tempo a obra termina) vem primeiro, e a conta da equipe
  // fica recolhida em "Mudar a equipe ou o prazo". Aberta quando a pessoa já mexeu nela, ou quando falta gente.
  if (naEstimativa) ctx.titulo(TEXTOS_DO_PRAZO_DA_ESTIMATIVA.titulo);
  const jaMexeu = Boolean(escolha.equipe) || escolha.meses !== null || escolha.modo !== 'prazo' || Boolean(escolha.daBarra) || escolha.diasUteis !== DIAS_UTEIS_POR_MES;

  ctx.mostrar(html`<div class="pilha equipe-prazo" data-equipe-prazo data-modo="${escolha.modo}">
    ${naEstimativa ? '' : explica('Quanta gente de cada função a obra pede e em quanto tempo ela termina.')}
    ${escolha.daBarra ? html`<p class="mudo pequeno" data-da-barra>Da sua pergunta na barra.</p>` : ''}
    ${naEstimativa
    ? html`${cartaoDoResultado(r, escolha, true)}
      <details class="recolhe" data-mudar-a-equipe${jaMexeu || !temResultado ? html` open` : ''}><summary>${TEXTOS_DO_PRAZO_DA_ESTIMATIVA.mudar}</summary><div class="recolhe-corpo pilha">
        ${asAbas}
        ${oFormulario}
      </div></details>`
    : html`${asAbas}
    ${oFormulario}
    ${cartaoDoResultado(r, escolha)}`}
    ${temResultado ? html`${secaoDasFuncoes(r)}${secaoDosMeses(r)}${secaoDasEtapas(r)}` : ''}
    ${temResultado && diarias ? cartaoDoCusto(r, diarias) : ''}
    ${trabalho.semConta.length ? html`<p class="mudo pequeno" data-sem-conta>Fora da conta (sem serviço do app): ${trabalho.semConta.slice(0, 6).join(', ')}${trabalho.semConta.length > 6 ? '…' : ''}.</p>` : ''}
    ${trabalho.concluidas ? html`<p class="mudo pequeno" data-concluidas>As etapas concluídas ficaram de fora; as em andamento entram pelo que falta.</p>` : ''}
    ${naEstimativa
    ? html`<div class="acoes" data-volta-para-a-estimativa>${botao({ rotulo: 'Voltar para a estimativa', href: `#obra-${obraId}`, icone: 'calculadora', tipo: 'secundario', largo: true })}</div>`
    : html`<div class="acoes">
      ${comEquipe ? botao({ rotulo: temFolha ? 'Abrir a equipe da obra' : 'Cadastrar a equipe da obra', href: `#${rotaDaEquipe(obraId)}`, icone: 'turma', tipo: 'secundario', largo: true, dados: { caminho: 'equipe' } }) : ''}
      ${botao({ rotulo: 'Ver o cronograma', href: `#obra-${obraId}-cronograma`, icone: 'gantt', tipo: 'texto', largo: true })}
    </div>`}
    ${nota({ tipo: 'info', texto: 'Conta de referência, com o rendimento comum de cada serviço. Confira com quem vai tocar a obra: chuva, entrega de material e o jeito de cada equipe mudam o prazo.' })}
    ${comoFunciona(html`<ul class="como-funciona-lista">
      <li>A conta usa as etapas da obra (serviço e medida) e quantos dias de serviço cada função leva por unidade.</li>
      <li>A obra anda em etapas: a fundação vem antes das paredes, o reboco antes do piso. Dentro da etapa, as funções trabalham juntas.</li>
      <li>Gente a mais não encurta sem fim: cada pessoa precisa de pelo menos ${DIAS_MINIMOS_POR_PESSOA} dias de serviço na etapa.</li>
      <li>O mês tem ${escolha.diasUteis} dias de trabalho; você pode mudar.</li>
      ${naEstimativa ? '' : html`<li>Valor em reais só aparece com a diária que você informou na folha da obra.</li>`}
    </ul>`)}
  </div>`);

  ctx.acoes({
    modo: (el) => {
      const novo = el.dataset.id === 'equipe' ? 'equipe' : 'prazo';
      if (novo === escolha.modo) return;
      escolha.modo = novo;
      escolha.daBarra = null;
      ctx.atualizar();
    },
    calcular: (form, evento, valores) => {
      const diasUteis = Math.round(Number(String(valores.diasUteis ?? '').replace(',', '.')));
      escolha.diasUteis = diasUteis >= 1 && diasUteis <= 31 ? diasUteis : DIAS_UTEIS_POR_MES;
      escolha.daBarra = null;
      if (form.matches('[data-form-equipe]')) {
        const m = Number(String(valores.meses ?? '').replace(',', '.'));
        escolha.meses = m > 0 ? Math.min(m, LIMITE_DE_MESES) : null;
      } else {
        const nova = {};
        for (const f of trabalho.funcoes) {
          const v = String(valores[`f-${f}`] ?? '').trim();
          if (v === '') continue;
          const n = Math.round(Number(v.replace(',', '.')));
          if (Number.isFinite(n)) nova[f] = Math.max(0, Math.min(LIMITE_DE_PESSOAS, n));
        }
        escolha.equipe = nova;
      }
      ctx.atualizar();
    },
    'achar-na-rede': async (el) => {
      const f = el.dataset.funcao;
      const busca = await import('../rede/busca.js');
      busca.buscarPor(FUNCOES[f] ? FUNCOES[f].busca : '');
      ctx.ir('profissionais');
    },
  });
}

/** Os textos da tela quando a obra ainda é estimativa (a tela se chama como o item que a abre: "Prazo"). */
export const TEXTOS_DO_PRAZO_DA_ESTIMATIVA = Object.freeze({ titulo: 'Prazo', mudar: 'Mudar a equipe ou o prazo' });

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-equipe-prazo$/, titulo: 'Equipe e prazo', simulado: false, exemplo: false, render: renderEquipeEPrazo,
    menu: { rotulo: 'Equipe e prazo', sub: 'Quanta gente e em quanto tempo', icone: 'ampulheta', ordem: 5.5 },
  },
];
