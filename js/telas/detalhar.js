// "Detalhar a obra": a conversa "Quer detalhar mais a sua obra?" (decisão do dono, 06/12/2026).
// Uma pergunta por vez, em balões: o app pergunta (com o ícone do app), a pessoa responde tocando num cartão de opção.
// Cada opção diz o que é numa linha e, para quem vê preço, quanto muda o total ("+R$ 12.900,00"). "O que é isso?" abre
// o texto do banco (a favor, contra, onde é comum). "Pular", "Voltar" e "Já está bom" ficam sempre à mão.
//
// Regra do dono: "o banco de dados e a minha métrica de pensamento fazem as contas e a logística; a IA tem que ser
// explicativa, não sugestiva". As perguntas, as opções e os textos são do banco (dados/detalhes.json); a conta é do
// motor (js/nucleo/detalhes.js: perguntasDaObra, efeitoDeCadaOpcao, estimarComEscolhas). Esta tela não faz conta.
// A IA (só dentro do Claude, por js/servicos/ia.js) só explica a dúvida da pessoa com os textos do banco; quando acha
// que a pessoa DESCREVEU uma opção ("quero a que tem isolante no meio"), a tela pergunta "Você quis dizer: …?" e nada é
// escolhido sem o toque. Dúvida que pergunta ou compara ("qual é a melhor?") nunca traz o "Você quis dizer". A dúvida é
// texto: não gasta Tijolos do app, na calculadora e na obra (a tabela de Tijolos: "Frase e pedido escrito ou falado não
// gastam").
//
// Dois jeitos de abrir:
// - 'detalhar' (e 'detalhar-<assunto>'): da calculadora da tela inicial, sem obra. As respostas ficam neste aparelho,
//   na entrada da calculadora (chave local "goi-calculadora", em entrada.detalhes); nada vira obra até a pessoa tocar
//   "Criar a obra com essas escolhas" (a conferência de sempre, que gasta pela porta 'estimativa').
// - 'obra-<id>-detalhar' (e 'obra-<id>-detalhar-<assunto>'): na obra. "Aplicar no orçamento" estima de novo pela porta
//   'estimativa' (obras.aplicarEscolhasNaObra), só se nada mexeu na obra depois da estimativa; senão a tela avisa o que
//   achou e oferece guardar as escolhas sem mudar o orçamento (obras.guardarEscolhasNaObra).
// O <assunto> (telhado, altura, paredes, piso, terreno, esquadrias, azulejo, pintura) abre direto na pergunta dele (a barra: "telha térmica"); um
// assunto que o banco não tem abre a conversa do começo.
// Quem não vê preço faz a conversa sem nenhum R$ (nem no HTML) e não aplica. Texto de fora (a dúvida, o que a IA
// devolveu) entra como texto, nunca como HTML.

import * as bases from '../bases.js';
import * as precos from '../servicos/precos.js';
import * as tempo from '../tempo.js';
import * as obras from '../obras.js';
import * as sessao from '../sessao.js';
import * as permissoes from '../permissoes.js';
import * as ia from '../servicos/ia.js';
import * as dados from '../dados.js';
import { NOME } from '../marca.js';
import {
  blocoDoTipo, perguntasDaObra, efeitoDeCadaOpcao, estimarComEscolhas, orcamentoComEscolhas, linhasDasEscolhas, extrasDoTipo,
  linhaDeConfirmar, linhasDeConfirmar, mudancasEmOrdem, diferencaNaTela, PULOU, VERSAO_DOS_DETALHES,
} from '../nucleo/detalhes.js';
import {
  calcularFaixa, nomeDoPadrao, resumoParaMandar, fraseDaCalculadora, entendidoDaCalculadora, planoDoLazer, custoDoLazer, lazerParaORascunho,
  AREA_DE_LAZER_DO_CAMINHO,
} from '../nucleo/calculadora.js';
import { orcamentoDaArea } from '../nucleo/imovel-e-area.js';
import { duvidaPedeEscolha, explicacaoParaMostrar } from '../nucleo/ia-validar.js';
import { TEXTOS_DO_ORCAMENTO } from '../nucleo/orcamento-referencia.js';
import { ufValida } from '../nucleo/precos-oficiais.js';
import { html, botao, botaoIcone, nota, dinheiro, etiqueta, icone, vazio, tijolosComIcone, confirmar, aviso, acaoPrincipal } from '../ui.js';
import { contextoDosGrupos } from './grupo.js';
import { entradaGuardada, guardarEntrada, mandarResumo, referenciaDoPerfil, htmlDaOrigemCurta } from './inicio/calculadora.js';
import { nomesDasPessoasDaObra, nomesDasPessoasDaConta } from './compras/pedidos.js';
import { campoComVoz } from './voz.js';
import { linhaDePrivacidade, marcaLidoPelaIA, linhaDasRegras, pensandoEm } from './ia-selo.js';

/** Os assuntos que a barra abre direto, e o fim do id da pergunta de cada um no banco (na ordem de busca). */
export const ASSUNTOS = Object.freeze({
  telhado: Object.freeze(['telhado', 'cobertura']),
  altura: Object.freeze(['pe-direito', 'altura']),
  paredes: Object.freeze(['paredes', 'fechamento', 'parede']),
  piso: Object.freeze(['piso']),
  terreno: Object.freeze(['terreno', 'chao', 'solo']),
  // os acabamentos do 3D ("Levar para o orçamento", js/nucleo/acabamentos-3d.js)
  esquadrias: Object.freeze(['esquadrias']),
  azulejo: Object.freeze(['azulejo']),
  pintura: Object.freeze(['pintura']),
});

/** A linha do fim do resumo (as perguntas e os preços são de exemplo). Sem a palavra "banco": lembra o do dinheiro. */
export const LINHA_DO_BANCO = 'Perguntas e preços de exemplo, a revisar por engenheiro. A conversa melhora o orçamento, mas não substitui projeto.';

const QUEM_APLICA = 'Quem aplica no orçamento é o titular da obra.';
// Obra com a referência do estado no total (docs/precos-oficiais.md, "Como ligar no orçamento"): os dois totais são
// os do Resumo; o valor de cada opção é o preço de loja da escolha.
const TEXTO_DA_REFERENCIA = `O orçamento usa a referência do seu estado onde há. O valor de cada opção é pelo preço de loja. ${TEXTOS_DO_ORCAMENTO.escolhaComPreco}`;
const ICONE_DO_APP = 'icons/logo.svg';

/** O id da pergunta do assunto entre as perguntas que aparecem agora (ou null). */
export function perguntaDoAssunto(perguntas, assunto) {
  for (const fim of (typeof assunto === 'string' && Object.hasOwn(ASSUNTOS, assunto) ? ASSUNTOS[assunto] : [])) {
    const achada = (perguntas || []).find((p) => typeof p.id === 'string' && p.id.endsWith(`-${fim}`));
    if (achada) return achada.id;
  }
  return null;
}

// ───────────────────────── textos ─────────────────────────

/** A diferença como a tela mostra: redonda (diferencaNaTela), com o sinal. A conta segue em centavos. */
function sinal(centavos) {
  const r = diferencaNaTela(centavos);
  if (r === 0) return 'muda menos de R$ 10';
  return r > 0 ? `+${dinheiro(r)}` : `−${dinheiro(Math.abs(r))}`;
}

/** Quanto o máximo da faixa sobe (redondo), ou 0. */
const maximoQueSobe = (e) => (e && e.maximoSobe > 0 ? diferencaNaTela(e.maximoSobe) : 0);

function primeiraMinuscula(texto) {
  const t = String(texto || '');
  return /^\p{Lu}\p{Ll}/u.test(t) ? t.charAt(0).toLocaleLowerCase('pt-BR') + t.slice(1) : t;
}

/** A primeira frase do "o que é" (a linha curta do cartão). */
function primeiraFrase(texto) {
  const t = String(texto || '').trim();
  const fim = t.search(/[.!?](\s|$)/);
  return fim >= 0 ? t.slice(0, fim + 1) : t;
}

/**
 * O que a opção faz no preço, em texto (só para quem vê preço). Nunca inventa número: sem preço de referência e com a
 * conta negativa, só o texto.
 * @param {{diferenca: number, mostrarValor: boolean, preco: string, peca?: string, jaNoPadrao: boolean}} e
 * @param {{naConta?: boolean}} [o] naConta: é a opção que já está na conta agora
 */
function textoDoPreco(e, o = {}) {
  if (!e) return '';
  if (e.preco === 'sem-referencia') {
    // O que falta vem primeiro: o número de depois é só o resto da conta, nunca o preço da opção.
    const falta = `sem preço de referência${e.peca ? ` para ${e.peca}` : ''}`;
    return e.mostrarValor && diferencaNaTela(e.diferenca) > 0 ? `${falta}; o resto soma ${sinal(e.diferenca)}` : falta;
  }
  const partes = [];
  if (e.jaNoPadrao) partes.push('já no preço do padrão');
  // O total não muda, mas a faixa sobe (chão fraco, "Não sei"): a tela diz quanto o máximo pode subir.
  else if (e.diferenca === 0 && maximoQueSobe(e) > 0) partes.push(`o preço máximo pode subir ${dinheiro(maximoQueSobe(e))}`);
  else if (e.diferenca === 0) partes.push(o.naConta ? 'já está na conta' : 'não muda o preço');
  else partes.push(sinal(e.diferenca));
  if (e.preco === 'aproximado') partes.push('preço aproximado');
  return partes.join(' · ');
}

function textoDaUltima(m) {
  if (!m) return '';
  const nome = primeiraMinuscula(m.rotulo);
  if (m.preco === 'sem-referencia') return `"${m.rotulo}": ${textoDoPreco(m)}`;
  if (m.jaNoPadrao) return `"${m.rotulo}" já está no preço do padrão`;
  if (m.diferenca === 0) return maximoQueSobe(m) > 0 ? `"${m.rotulo}": ${textoDoPreco(m)}` : `"${m.rotulo}" não muda o preço`;
  if (diferencaNaTela(m.diferenca) === 0) return `"${m.rotulo}" muda o preço em menos de R$ 10`;
  return `${sinal(m.diferenca)} com ${nome}`;
}

// ───────────────────────── conta (pelo motor) ─────────────────────────

const comRespostas = (respostas) => (Object.keys(respostas).length ? { versao: VERSAO_DOS_DETALHES, respostas: { ...respostas } } : undefined);

function perguntasAgora(c) {
  return perguntasDaObra(c.tipo, c.parametros, c.respostas, c.padrao, { detalhes: c.banco, modelo: c.modelo });
}

/** Tira as respostas das perguntas que não aparecem mais (a pessoa voltou e mudou a altura, por exemplo). */
function podar(c, perguntas) {
  const vistas = new Set(perguntas.map((p) => p.id));
  for (const id of Object.keys(c.respostas)) if (!vistas.has(id)) delete c.respostas[id];
  c.historico = c.historico.filter((id) => vistas.has(id) && Object.hasOwn(c.respostas, id));
  for (const id of Object.keys(c.mudancas)) if (!vistas.has(id)) delete c.mudancas[id];
}

function daVez(c, perguntas) {
  if (c.fim) return null;
  if (c.atual) {
    const escolhida = perguntas.find((p) => p.id === c.atual);
    if (escolhida) return escolhida;
  }
  return perguntas.find((p) => p.resposta === null) || null;
}

/** A estimativa com as respostas de agora: faixa, total e as escolhas (avisos, pendentes). */
function contaAgora(c) {
  return contaCom(c, c.respostas);
}

/** A estimativa com um conjunto de respostas (vazio: a conta de antes da conversa). */
function contaCom(c, respostas) {
  if (c.modo === 'calculadora') {
    const r = calcularFaixa({ ...c.entrada, detalhes: comRespostas(respostas) }, {
      modelo: c.modelo, composicoes: c.composicoes, contexto: c.contexto, referencias: c.referencias, detalhes: c.banco,
      hoje: tempo.diaLocal(), agora: tempo.agora(), referencia: c.referencia,
    });
    return r.ok ? { faixa: r.faixa, total: r.total, escolhas: r.escolhas, resultado: r } : null;
  }
  let n = 0;
  const est = estimarComEscolhas({ ...c.parametros, detalhes: comRespostas(respostas) }, {
    composicoes: c.composicoes, modelo: c.modelo, detalhes: c.banco, novoId: () => `conversa${(n += 1)}`, hoje: tempo.diaLocal(),
    agora: tempo.agora(), obra: c.obraId, contexto: c.contexto,
  });
  const o = orcamentoComEscolhas(est, c.contexto);
  return { faixa: { minimo: o.minimo, maximo: o.maximo }, total: o.total, escolhas: est.escolhas };
}

/** Quanto cada opção da pergunta muda o total agora (só para quem vê preço). */
function efeitosDa(c, pergunta, respostas = c.respostas) {
  if (!c.verValores) return null;
  try {
    return efeitoDeCadaOpcao(c.tipo, c.parametros, respostas, c.padrao, { ...basesDaConta(c), pergunta: pergunta.id });
  } catch (erro) {
    console.warn('Não deu para calcular o efeito das opções:', erro);
    return null;
  }
}

/** As bases da conta (as mesmas do cartão), com a memória das contas já feitas nesta conversa. */
function basesDaConta(c) {
  return { detalhes: c.banco, modelo: c.modelo, composicoes: c.composicoes, contexto: c.contexto, hoje: tempo.diaLocal(), memoria: c.memoria };
}

/**
 * O que cada resposta mudou, na ordem em que a pessoa respondeu (mudancasEmOrdem): o balão da resposta, o resumo e o
 * topo mostram o mesmo número que o cartão mostrou na hora da escolha, também depois de recarregar.
 */
function refazerMudancas(c, perguntas) {
  c.mudancas = {};
  if (!c.verValores) return;
  const naConversa = new Set(c.historico);
  const ordem = [...c.historico, ...perguntas.filter((p) => p.resposta !== null && !naConversa.has(p.id)).map((p) => p.id)];
  let porPergunta = {};
  try {
    porPergunta = mudancasEmOrdem(c.tipo, c.parametros, c.respostas, ordem, c.padrao, basesDaConta(c));
  } catch (erro) {
    console.warn('Não deu para calcular o que cada resposta mudou:', erro);
    return;
  }
  const mapa = new Map(perguntas.map((p) => [p.id, p]));
  for (const [id, m] of Object.entries(porPergunta)) {
    const o = mapa.get(id) ? mapa.get(id).opcoes.find((x) => x.id === m.id) : null;
    if (o) c.mudancas[id] = { ...m, rotulo: o.rotulo };
  }
}

// ───────────────────────── pedaços da tela ─────────────────────────

function bolhaDoApp(conteudo, o = {}) {
  return html`<div class="detalhar-linha detalhar-linha-app"${o.marca ? html` data-${o.marca}` : ''}>
    <img class="detalhar-avatar" src="${ICONE_DO_APP}" alt="" width="32" height="32">
    <div class="detalhar-bolha detalhar-bolha-app">${conteudo}</div>
  </div>`;
}

function bolhaDaPessoa(conteudo, o = {}) {
  return html`<div class="detalhar-linha detalhar-linha-pessoa"${o.id ? html` data-resposta-de="${o.id}"` : ''}>
    <div class="detalhar-bolha detalhar-bolha-pessoa">${conteudo}</div>
  </div>`;
}

function bolhaDeAviso(texto) {
  return html`<div class="detalhar-linha detalhar-linha-app" data-detalhar-aviso>
    <img class="detalhar-avatar" src="${ICONE_DO_APP}" alt="" width="32" height="32">
    <div class="detalhar-bolha detalhar-bolha-aviso" role="note">${icone('alerta')}<p>${texto}</p></div>
  </div>`;
}

function oQueE(o) {
  return html`<details class="detalhar-oque" data-o-que-e="${o.id}">
    <summary>${icone('info')}<span>O que é isso?</span></summary>
    <div class="detalhar-oque-corpo">
      ${o.oQueE ? html`<p>${o.oQueE}</p>` : ''}
      ${o.pros.length ? html`<p class="detalhar-oque-titulo">A favor</p><ul>${o.pros.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
      ${o.contras.length ? html`<p class="detalhar-oque-titulo">Contra</p><ul>${o.contras.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
      ${o.comum ? html`<p class="detalhar-oque-titulo">Onde é comum</p><p>${o.comum}</p>` : ''}
      ${[...o.avisosFixos, ...o.avisos].map((t) => html`<p class="detalhar-oque-aviso">${t}</p>`)}
    </div>
  </details>`;
}

function cartaoDaOpcao(c, p, o, efeito) {
  const preco = c.verValores && efeito ? textoDoPreco(efeito, { naConta: o.id === p.vale }) : '';
  const tags = [];
  // Depois do "Voltar": a opção que a pessoa tinha escolhido fica marcada; só muda com um toque.
  const antes = c.antes && c.antes.pergunta === p.id && c.antes.opcao === o.id;
  if (antes) tags.push(etiqueta('Sua resposta antes de voltar'));
  if (o.maisComum) tags.push(etiqueta(`Mais comum no padrão ${nomeDoPadrao(c.padrao).toLocaleLowerCase('pt-BR')}`, 'ok'));
  if (p.indicada && p.indicada.opcao === o.id) tags.push(etiqueta('Combina com o que você já respondeu'));
  // Pergunta inteira de estrutura: uma linha só no balão (perguntaDaVez). Aqui, só a opção que mexe na estrutura.
  if (o.estrutural && !p.estrutural) tags.push(etiqueta('Mexe na estrutura', 'alerta'));
  return html`<li class="detalhar-opcao" data-opcao="${o.id}"${antes ? html` data-sua-resposta` : ''}>
    <button class="detalhar-escolher" type="button" data-acao="escolher" data-opcao="${o.id}">
      <span class="detalhar-opcao-topo">
        <span class="detalhar-opcao-nome">${o.rotulo}</span>
        ${preco ? html`<span class="detalhar-opcao-preco" data-preco-da-opcao>${preco}</span>` : ''}
      </span>
      ${o.oQueE ? html`<span class="detalhar-opcao-linha">${primeiraFrase(o.oQueE)}</span>` : ''}
      ${tags.length ? html`<span class="detalhar-opcao-tags">${tags}</span>` : ''}
    </button>
    ${oQueE(o)}
  </li>`;
}

/** O que a pessoa respondeu, com a mudança de preço (só para quem vê preço) e os avisos da opção escolhida. */
function respostaNaConversa(c, p) {
  const escolhida = p.resposta;
  if (escolhida === PULOU) {
    return bolhaDaPessoa(html`<p>Pulei esta.</p>`, { id: p.id });
  }
  const o = p.opcoes.find((x) => x.id === escolhida);
  if (!o) return '';
  const m = c.mudancas[p.id];
  const preco = c.verValores && m ? textoDoPreco(m) : '';
  const avisos = [...o.avisosFixos, ...o.avisos];
  return html`${bolhaDaPessoa(html`<p class="detalhar-resposta">${o.rotulo}</p>${preco ? html`<p class="detalhar-resposta-preco" data-mudanca>${preco}</p>` : ''}`, { id: p.id })}
    ${avisos.map((t) => bolhaDeAviso(t))}`;
}

function cabecalho(c, perguntas, vez, conta) {
  const total = perguntas.length;
  const posicao = vez ? perguntas.findIndex((p) => p.id === vez.id) + 1 : 0;
  const respondidas = perguntas.filter((p) => p.resposta !== null && p.resposta !== PULOU).length;
  const contador = vez ? `${posicao} de ${total}` : `${respondidas} de ${total} respondidas`;
  const ultima = c.verValores && c.ultima && c.respostas[c.ultima.pergunta] === c.ultima.id ? c.ultima : null;
  return html`<div class="detalhar-topo" data-detalhar-topo>
    <div class="detalhar-topo-linha">
      ${c.verValores && conta
    ? html`<p class="detalhar-faixa" data-detalhar-faixa>Fica entre <strong data-faixa-minimo="${conta.faixa.minimo}">${dinheiro(conta.faixa.minimo)}</strong> e <strong data-faixa-maximo="${conta.faixa.maximo}">${dinheiro(conta.faixa.maximo)}</strong></p>`
    : html`<p class="detalhar-faixa">Perguntas sobre a obra</p>`}
      <p class="detalhar-contador" data-detalhar-contador>${contador}</p>
    </div>
    ${ultima ? html`<p class="detalhar-ultima" data-detalhar-ultima>${textoDaUltima(ultima)}</p>` : ''}
  </div>`;
}

// "Voltar" só com a seta (o nome fica para o leitor de tela) e "Pular" e "Já está bom" numa linha cada: a barra fixa
// fica baixa e as opções aparecem em 360 × 640 (achado da conferência da junção A2, 07/12/2026).
function controles(c) {
  return html`<div class="detalhar-controles" data-detalhar-controles>
    ${botaoIcone({ rotulo: 'Voltar', acao: 'voltar-pergunta', icone: 'voltar' })}
    ${botao({ rotulo: 'Pular', acao: 'pular', icone: 'avancar', tipo: 'secundario' })}
    ${botao({ rotulo: 'Já está bom', acao: 'ja-esta-bom', icone: 'certo', tipo: 'secundario' })}
  </div>`;
}

/** A dúvida da vez: o que a pessoa perguntou, a explicação (ou o texto do banco) e o "Você quis dizer". */
function conversaDaDuvida(c, p) {
  const d = c.duvida;
  if (!d || d.pergunta !== p.id) return '';
  const r = d.resposta;
  const pessoa = bolhaDaPessoa(html`<p>${d.texto}</p>`);
  if (explicacaoParaMostrar(r, c.verValores)) {
    // Só quando a pessoa descreveu o que quer: pergunta ou comparação nunca vira "Você quis dizer" (a IA não escolhe).
    const opcao = r.opcao && !d.respondida && !duvidaPedeEscolha(d.texto) ? p.opcoes.find((o) => o.id === r.opcao) : null;
    // Estrutura, terreno, altura, vão, elétrica e gás: a linha fixa do banco vem depois da explicação, diga a IA ou não
    // (regra 11). Vale a da pergunta e também a do assunto que a explicação tocou, em qualquer pergunta (a cobertura).
    const confirmes = linhasDeConfirmar(p, r.explicacao);
    return html`${pessoa}
      ${bolhaDoApp(html`<p data-explicacao-da-ia>${r.explicacao}</p>${marcaLidoPelaIA()}`, { marca: 'resposta-da-ia' })}
      ${confirmes.length ? bolhaDoApp(html`${confirmes.map((linha) => html`<p data-confirme>${linha}</p>`)}`, { marca: 'confirme-do-banco' }) : ''}
      ${opcao ? bolhaDoApp(html`<p data-quis-dizer>Você quis dizer: <strong>${opcao.rotulo}</strong>?</p>
        <div class="detalhar-quis-dizer">
          ${botao({ rotulo: 'Sim', acao: 'quis-dizer-sim', tipo: 'secundario', dados: { opcao: opcao.id } })}
          ${botao({ rotulo: 'Não', acao: 'quis-dizer-nao', tipo: 'texto' })}
        </div>`) : ''}`;
  }
  // Sem IA, com erro, ou resposta que não passou na conferência: o texto do banco, com a linha das regras.
  return html`${pessoa}
    ${bolhaDoApp(html`<div data-texto-do-banco>
      ${p.porque ? html`<p>${p.porque}</p>` : ''}
      <ul class="detalhar-banco">${p.opcoes.map((o) => html`<li><strong>${o.rotulo}:</strong> ${o.oQueE}</li>`)}</ul>
    </div>${linhaDasRegras(r && r.aviso ? r.aviso : '')}`, { marca: 'resposta-do-banco' })}`;
}

function formularioDaDuvida(c, p) {
  if (!c.iaLigada) return '';
  return html`<details class="detalhar-duvida" data-detalhar-duvida>
    <summary>${icone('balaoPergunta')}<span>Tenho uma dúvida</span></summary>
    <form class="detalhar-duvida-form" data-acao="duvida-perguntar" data-pergunta="${p.id}" novalidate>
      ${campoComVoz({ rotulo: 'Sua dúvida sobre esta pergunta', nome: 'duvida', tipo: 'textarea', linhas: 2, maximo: 300, exemplo: 'Ex.: o que muda no calor?' })}
      ${botao({ rotulo: 'Perguntar', envia: true, icone: 'enviar', tipo: 'secundario' })}
      ${linhaDePrivacidade()}
      <div data-duvida-pensando></div>
    </form>
  </details>`;
}

function perguntaDaVez(c, p) {
  const efeito = efeitosDa(c, p);
  const porOpcao = new Map(efeito && efeito.pergunta === p.id ? efeito.opcoes.map((o) => [o.id, o]) : []);
  return html`<section class="detalhar-vez" data-pergunta-da-vez="${p.id}" aria-labelledby="pergunta-${p.id}">
    ${bolhaDoApp(html`<h2 class="detalhar-pergunta" id="pergunta-${p.id}" tabindex="-1">${p.texto}</h2>
      ${p.porque ? html`<p class="detalhar-porque">${p.porque}</p>` : ''}
      ${p.ajuda ? html`<p class="detalhar-ajuda">${p.ajuda}</p>` : ''}
      ${p.nota ? html`<p class="detalhar-ajuda">${p.nota}</p>` : ''}
      ${p.estrutural ? html`<p class="detalhar-estrutura" data-estrutura>${etiqueta('Estrutura', 'alerta')} <span>Esta resposta mexe na estrutura da obra. ${linhaDeConfirmar(p) || 'Confirme com o engenheiro ou o arquiteto.'}</span></p>` : ''}`, { marca: 'balao-da-pergunta' })}
    ${p.aviso ? bolhaDeAviso(p.aviso) : ''}
    ${p.avisos.map((t) => bolhaDeAviso(t))}
    ${conversaDaDuvida(c, p)}
    <ul class="detalhar-opcoes" aria-label="Opções">${p.opcoes.map((o) => cartaoDaOpcao(c, p, o, porOpcao.get(o.id)))}</ul>
    ${controles(c)}
    ${formularioDaDuvida(c, p)}
  </section>`;
}

function textoDoCusto(det) {
  if (det.usoDoPlano) return html`<span>incluído no plano</span>`;
  if (det.custo > 0) return tijolosComIcone(det.custo);
  return html`<span>sem custo</span>`;
}

function linhasDoResumo(c, conta) {
  const linhas = conta && conta.escolhas ? linhasDasEscolhas(conta.escolhas, c.banco, c.tipo) : [];
  const vistas = linhas.filter((l) => c.verValores || l.tipo === 'aviso');
  if (!vistas.length) return '';
  return html`<ul class="detalhar-linhas" data-detalhar-linhas>${vistas.map((l) => html`<li data-linha="${l.tipo}">
    ${l.tipo === 'aviso' ? icone('alerta') : icone('info')}<span>${l.texto}</span>
  </li>`)}</ul>`;
}

/** Resposta que não muda nada no preço (nem o total, nem a faixa, com preço de referência). */
const semMudancaNoPreco = (m) => Boolean(m) && m.preco === 'referencia' && !m.jaNoPadrao && m.diferenca === 0 && maximoQueSobe(m) === 0;

function escolhasDoResumo(c, perguntas) {
  const respondidas = perguntas.filter((p) => p.resposta && p.resposta !== PULOU);
  const puladas = perguntas.filter((p) => p.resposta === PULOU);
  const itens = [];
  const iguais = [];
  for (const p of respondidas) {
    const o = p.opcoes.find((x) => x.id === p.resposta);
    if (!o) continue;
    const m = c.verValores ? c.mudancas[p.id] : null;
    // As que não mudam o preço vão juntas numa linha: o resumo mostra o que mudou.
    if (semMudancaNoPreco(m)) {
      iguais.push(o.rotulo);
      continue;
    }
    const preco = m ? textoDoPreco(m) : '';
    itens.push(html`<li class="detalhar-escolha" data-escolha="${p.id}">
      <span class="detalhar-escolha-pergunta">${p.texto}</span>
      <span class="detalhar-escolha-linha"><strong>${o.rotulo}</strong>${preco ? html`<span class="detalhar-escolha-preco" data-mudanca>${preco}</span>` : ''}</span>
    </li>`);
  }
  if (iguais.length) {
    itens.push(html`<li class="detalhar-escolha" data-escolhas-sem-mudanca>
      <span class="detalhar-escolha-pergunta">Não mudam o preço</span>
      <span class="detalhar-escolha-linha">${iguais.join(' · ')}</span>
    </li>`);
  }
  return html`${respondidas.length ? html`<ul class="detalhar-escolhas" data-detalhar-escolhas>${itens}</ul>` : html`<p class="mudo" data-sem-escolhas>Você ainda não escolheu nada: a conta segue a de antes.</p>`}
    ${puladas.length ? html`<p class="mudo pequeno" data-puladas>Puladas: ${puladas.map((p) => p.texto).join(' · ')}</p>` : ''}`;
}

function resumoDaCalculadora(c, conta) {
  const det = c.custoDaEstimativa;
  const comEscolhas = Object.keys(c.respostas).some((id) => c.respostas[id] !== PULOU);
  return html`<div class="detalhar-saida" data-detalhar-saida="calculadora">
    <p class="detalhar-custo" data-detalhar-custo>Criar a obra com o orçamento completo: ${textoDoCusto(det)}</p>
    ${det.ok ? '' : html`<p class="detalhar-custo-falta" data-sem-saldo>${det.texto}</p>`}
    ${botao({ rotulo: 'Voltar para a calculadora', acao: 'voltar-calculadora', icone: 'moeda', tipo: 'secundario', largo: true })}
    ${conta ? botao({ rotulo: 'Mandar no WhatsApp', acao: 'whatsapp', icone: 'compartilhar', tipo: 'secundario', largo: true }) : ''}
    ${acaoPrincipal(botao({ rotulo: comEscolhas ? 'Criar a obra com essas escolhas' : 'Criar a obra', acao: 'criar-obra', icone: 'obra', largo: true, dados: { principal: '' } }))}
  </div>`;
}

function resumoDaObra(c) {
  if (c.ctx.verComo) {
    return html`<div class="detalhar-saida" data-detalhar-saida="obra">${nota({ tipo: 'info', texto: 'No "ver como" nada é gravado. Saia do "ver como" para aplicar ou guardar as escolhas.' })}</div>`;
  }
  const temEscolha = Object.keys(c.respostas).length > 0;
  const guardar = c.podeGuardar && temEscolha
    ? botao({ rotulo: 'Guardar as escolhas sem mudar o orçamento', acao: 'guardar', icone: 'certo', tipo: 'secundario', largo: true })
    : '';
  if (!c.podeAplicar) {
    return html`<div class="detalhar-saida" data-detalhar-saida="obra">
      <p class="mudo" data-quem-aplica>${QUEM_APLICA}</p>
      ${guardar}
    </div>`;
  }
  if (!temEscolha) {
    return html`<div class="detalhar-saida" data-detalhar-saida="obra"><p class="mudo">Responda pelo menos uma pergunta para mudar o orçamento.</p></div>`;
  }
  const previa = c.previa;
  if (!previa) return html`<div class="detalhar-saida" data-detalhar-saida="obra"><p class="mudo">Conferindo a obra…</p></div>`;
  if (!previa.ok) return html`<div class="detalhar-saida" data-detalhar-saida="obra">${nota({ tipo: 'alerta', texto: previa.texto })}${guardar}</div>`;
  // As mesmas respostas que já montaram o orçamento: nada a aplicar e nada a cobrar.
  if (previa.semMudanca && previa.mesmasEscolhas) {
    return html`<div class="detalhar-saida" data-detalhar-saida="obra" data-sem-mudanca>${nota({ tipo: 'info', texto: obras.JA_NO_ORCAMENTO })}
      <p class="mudo pequeno">Mude uma resposta para ver o orçamento com a nova escolha.</p></div>`;
  }
  // Respostas outras, mas o orçamento ficaria igual (as opções que "já estão na conta"): sem "Aplicar" (nada a
  // cobrar); só guardar as escolhas, que não gasta Tijolos do app.
  if (previa.semMudanca) {
    return html`<div class="detalhar-saida" data-detalhar-saida="obra" data-sem-mudanca="conta">${nota({ tipo: 'info', texto: obras.NAO_MUDA_O_ORCAMENTO })}
      <p class="mudo pequeno">Guarde as escolhas para a conversa abrir com elas da próxima vez. Guardar não gasta Tijolos do app.</p>
      ${c.podeGuardar ? acaoPrincipal(botao({ rotulo: 'Guardar as escolhas', acao: 'guardar', icone: 'certo', largo: true, dados: { principal: '' } })) : ''}
    </div>`;
  }
  const antesDepois = html`<div class="detalhar-antes-depois" data-antes-depois>
    <div><p class="mudo">Orçamento hoje</p><p class="forte" data-total-antes="${previa.antes.total}">${dinheiro(previa.antes.total)}</p></div>
    <div><p class="mudo">Com as escolhas</p><p class="forte" data-total-depois="${previa.depois.total}">${dinheiro(previa.depois.total)}</p></div>
  </div>
  ${previa.referenciaNoTotal ? html`<p class="mudo pequeno" data-detalhar-referencia>${TEXTO_DA_REFERENCIA}</p>` : ''}`;
  if (previa.mexido.mexido) {
    return html`<div class="detalhar-saida" data-detalhar-saida="obra">
      ${antesDepois}
      <div data-obra-mexida>${nota({
    tipo: 'alerta',
    titulo: 'O orçamento desta obra já mudou depois da estimativa.',
    texto: html`O app achou: ${previa.mexido.linhas.map((l) => l.texto).join(', ')}. Aplicar trocaria a lista e esse trabalho sumiria, então o app não troca o orçamento. Guarde as escolhas e mude o que precisar por revisão.`,
  })}</div>
      ${acaoPrincipal(botao({ rotulo: 'Guardar as escolhas sem mudar o orçamento', acao: 'guardar', icone: 'certo', largo: true, dados: { principal: '' } }))}
    </div>`;
  }
  const det = c.ctx.permissao('estimativa');
  return html`<div class="detalhar-saida" data-detalhar-saida="obra">
    ${antesDepois}
    <p class="mudo pequeno">Aplicar monta de novo a lista de material e as etapas com as escolhas. A lista de antes fica guardada no histórico, sem apagar.</p>
    <p class="detalhar-custo" data-detalhar-custo>Aplicar no orçamento: ${textoDoCusto(det)}</p>
    ${det.ok ? '' : html`<p class="detalhar-custo-falta" data-sem-saldo>${det.texto}</p>`}
    ${guardar}
    ${acaoPrincipal(botao({ rotulo: 'Aplicar no orçamento', acao: 'aplicar', icone: 'certo', largo: true, dados: { principal: '' } }))}
  </div>`;
}

function resumo(c, perguntas, conta) {
  const faltam = perguntas.some((p) => p.resposta === null);
  const antes = c.verValores && conta && c.faixaAntes
    && (c.faixaAntes.minimo !== conta.faixa.minimo || c.faixaAntes.maximo !== conta.faixa.maximo) ? c.faixaAntes : null;
  return html`<section class="detalhar-resumo" data-detalhar-resumo aria-labelledby="detalhar-resumo-titulo">
    ${bolhaDoApp(html`<h2 class="detalhar-pergunta" id="detalhar-resumo-titulo" tabindex="-1">Pronto. Veja como ficou.</h2>`, { marca: 'balao-do-resumo' })}
    ${escolhasDoResumo(c, perguntas)}
    ${linhasDoResumo(c, conta)}
    ${antes ? html`<p class="detalhar-faixa-antes" data-faixa-antes>Antes das respostas: de <strong>${dinheiro(antes.minimo)}</strong> a <strong>${dinheiro(antes.maximo)}</strong></p>` : ''}
    ${c.verValores && conta ? html`<p class="detalhar-faixa-nova" data-faixa-nova>Fica entre <strong>${dinheiro(conta.faixa.minimo)}</strong> e <strong>${dinheiro(conta.faixa.maximo)}</strong></p>` : ''}
    <p class="mudo pequeno" data-linha-do-banco>${LINHA_DO_BANCO}</p>
    <div class="detalhar-controles" data-detalhar-controles>
      ${botao({ rotulo: 'Voltar', acao: 'voltar-pergunta', icone: 'voltar', tipo: 'texto' })}
      ${faltam ? botao({ rotulo: 'Responder as que faltam', acao: 'continuar', icone: 'avancar', tipo: 'secundario' }) : ''}
    </div>
    ${c.modo === 'calculadora' ? resumoDaCalculadora(c, conta) : resumoDaObra(c)}
  </section>`;
}

// ───────────────────────── a tela ─────────────────────────

/**
 * De onde vem o preço da faixa do topo (achado da conferência da etapa B: a faixa não dizia a origem nem o mês). Pela
 * calculadora, as frases da calculadora (com o estado: a tabela pública, o estado e o mês; o resto, preço de loja de
 * exemplo). Na obra, a conversa conta pelo preço de loja de exemplo. Numa linha corrida, junto da nota das perguntas,
 * com a abertura curta: em 360 × 640 a primeira opção continua acima da barra (achado 10 da junção A2).
 */
function origemDaFaixa(c, conta) {
  const mes = c.contexto && typeof c.contexto.mes === 'string' ? c.contexto.mes : null;
  if (c.modo === 'calculadora' && conta && conta.resultado) return htmlDaOrigemCurta(conta.resultado, mes);
  return htmlDaOrigemCurta({ referencia: null }, mes);
}

function desenhar(c) {
  const ctx = c.ctx;
  let perguntas = perguntasAgora(c);
  podar(c, perguntas);
  perguntas = perguntasAgora(c);
  refazerMudancas(c, perguntas);
  const vez = daVez(c, perguntas);
  if (!vez) c.fim = true;
  // A conta roda sempre (os avisos do banco valem para todos); os valores só aparecem para quem vê preço.
  const conta = contaAgora(c);
  c.contaAgora = conta;
  const mapa = new Map(perguntas.map((p) => [p.id, p]));
  const conversa = c.historico.map((id) => mapa.get(id)).filter((p) => p && p.resposta !== null && (!vez || p.id !== vez.id));
  const extras = extrasDoTipo(c.banco, c.tipo);

  ctx.mostrar(html`<div class="detalhar" data-detalhar="${c.modo}" data-tipo="${c.tipo}">
    ${cabecalho(c, perguntas, vez, conta)}
    <div class="detalhar-conversa" data-detalhar-conversa>
      ${bolhaDoApp(html`<p class="detalhar-abertura">Responda o que souber: o preço fica mais certo.</p>
        <p class="mudo pequeno detalhar-notas">Perguntas ${extras && extras.aviso ? `de ${extras.aviso}` : 'de exemplo'}.${c.verValores ? html` <span class="detalhar-origem" data-detalhar-origem>${origemDaFaixa(c, conta)}</span>` : ''}${c.verValores && c.precoDeLoja ? html` <span data-detalhar-preco-de-loja>${c.modo === 'calculadora' ? 'O valor de cada opção é pelo preço de loja.' : 'Os valores desta conversa são pelo preço de loja.'}</span>` : ''}</p>`, { marca: 'abertura' })}
      ${conversa.map((p) => html`<div class="detalhar-passo" data-passo="${p.id}">
        ${bolhaDoApp(html`<p class="detalhar-pergunta-feita">${p.texto}</p>`)}
        ${respostaNaConversa(c, p)}
      </div>`)}
      ${vez ? perguntaDaVez(c, vez) : resumo(c, perguntas, conta)}
    </div>
  </div>`);
  medirTopo(c);
  // A pergunta da vez (ou o resumo) aparece embaixo do cabeçalho, com o foco no texto dela.
  const alvo = ctx.raiz.querySelector('.detalhar-vez, .detalhar-resumo');
  const titulo = alvo ? alvo.querySelector('.detalhar-pergunta') : null;
  if (alvo && c.desenhado) {
    alvo.scrollIntoView({ block: 'start' });
    if (titulo) titulo.focus({ preventScroll: true });
  }
  c.desenhado = true;
  if (!vez && c.modo === 'obra' && c.podeAplicar && !ctx.verComo && Object.keys(c.respostas).length) conferirPrevia(c);
}

/** A altura do cabeçalho do app, para o cabeçalho da conversa grudar logo embaixo dele. */
function medirTopo(c) {
  if (c.medindo) return;
  const topo = document.getElementById('topo');
  const raiz = document.documentElement;
  if (!topo) return;
  const medir = () => raiz.style.setProperty('--detalhar-topo', `${Math.ceil(topo.getBoundingClientRect().height)}px`);
  medir();
  let observador = null;
  if (typeof ResizeObserver === 'function') {
    observador = new ResizeObserver(medir);
    observador.observe(topo);
  }
  c.medindo = true;
  c.ctx.aoSair(() => {
    if (observador) observador.disconnect();
    raiz.style.removeProperty('--detalhar-topo');
  });
}

/** O antes e depois da obra (sem gravar), uma vez por conjunto de respostas. */
async function conferirPrevia(c) {
  const chave = JSON.stringify(c.respostas);
  if (c.previaChave === chave) return;
  c.previaChave = chave;
  c.previa = null;
  let previa;
  try {
    previa = await obras.previaDaAplicacao(c.obraId, comRespostas(c.respostas));
  } catch (erro) {
    console.warn('Não deu para conferir a obra:', erro);
    previa = { ok: false, texto: 'Não deu para conferir a obra agora. Tente de novo.' };
  }
  if (c.previaChave !== chave || c.saiu) return;
  c.previa = previa;
  desenhar(c);
}

function escolher(c, perguntaId, opcaoId) {
  const perguntas = perguntasAgora(c);
  const p = perguntas.find((x) => x.id === perguntaId);
  const o = p ? p.opcoes.find((x) => x.id === opcaoId) : null;
  if (!p || !o) return;
  let mudanca = null;
  if (c.verValores) {
    const ef = efeitosDa(c, p);
    const daOpcao = ef && ef.pergunta === p.id ? ef.opcoes.find((x) => x.id === o.id) : null;
    if (daOpcao) mudanca = { ...daOpcao, rotulo: o.rotulo };
  }
  c.respostas[p.id] = o.id;
  c.historico = [...c.historico.filter((id) => id !== p.id), p.id];
  // O topo diz o que este toque mudou (o número do cartão); o balão e o resumo vêm de refazerMudancas.
  c.ultima = mudanca ? { ...mudanca, pergunta: p.id } : null;
  c.antes = null;
  c.atual = null;
  c.duvida = null;
  depoisDeResponder(c);
}

function depoisDeResponder(c) {
  podar(c, perguntasAgora(c));
  if (c.modo === 'calculadora') {
    c.entrada = { ...c.entrada, detalhes: comRespostas(c.respostas) };
    guardarEntrada(c.entrada);
  } else {
    guardarRascunho(c);
  }
  desenhar(c);
}

// ───────────────────────── rascunho da obra (neste aparelho) ─────────────────────────
// Na obra, as respostas ficam neste aparelho a cada toque (chave local "goi-detalhar-obra-<id>", da conta), para
// recarregar ou sair e voltar sem perder a conversa. Só "Aplicar" e "Guardar as escolhas" gravam na obra; os dois
// apagam o rascunho. O rascunho vale só sobre as mesmas escolhas guardadas na obra de quando ele foi feito.

const chaveDoRascunho = (obraId) => `detalhar-obra-${obraId}`;

function guardarRascunho(c) {
  if (c.modo !== 'obra' || c.ctx.verComo || !c.obraId) return;
  const conta = sessao.contaAtivaId();
  if (!conta) return;
  if (JSON.stringify(c.respostas) === c.guardadasNaObra) {
    dados.local.apagar(chaveDoRascunho(c.obraId));
    return;
  }
  dados.local.gravar(chaveDoRascunho(c.obraId), { conta, sobre: c.guardadasNaObra, respostas: { ...c.respostas }, ordem: [...c.historico] });
}

function apagarRascunho(obraId) {
  dados.local.apagar(chaveDoRascunho(obraId));
}

/** O rascunho desta conta para esta obra (ou null): respostas e a ordem em que foram dadas, só texto. */
function rascunhoDaObra(obraId, guardadasNaObra) {
  const r = dados.local.ler(chaveDoRascunho(obraId));
  if (!r || typeof r !== 'object' || r.conta !== sessao.contaAtivaId() || r.sobre !== guardadasNaObra) return null;
  const respostas = {};
  for (const [id, valor] of Object.entries(r.respostas && typeof r.respostas === 'object' ? r.respostas : {})) {
    if (typeof valor === 'string' && id !== '__proto__') respostas[id] = valor;
  }
  const ordem = Array.isArray(r.ordem) ? r.ordem.filter((id) => typeof id === 'string' && Object.hasOwn(respostas, id)) : [];
  return { respostas, ordem };
}

async function perguntarDuvida(c, form, valores) {
  const perguntas = perguntasAgora(c);
  const p = perguntas.find((x) => x.id === form.dataset.pergunta);
  if (!p) return;
  const texto = String(valores.duvida || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!texto) {
    aviso(ia.TEXTOS_DA_IA.semDuvida, { tipo: 'erro' });
    return;
  }
  const lugar = form.querySelector('[data-duvida-pensando]');
  const ganchos = { ...pensandoEm(lugar), sinal: c.parar.signal };
  const opcoes = p.opcoes.map((o) => ({ id: o.id, rotulo: o.rotulo, oQueE: o.oQueE, pros: o.pros, contras: o.contras, comum: o.comum }));
  const sobre = { tipo: c.modelo.nome || c.tipo, padrao: c.padrao, pessoas: c.pessoas, obras: c.obras, ...ganchos };
  // Na calculadora e na obra, como a frase da barra: texto não gasta Tijolos do app (a tabela de hoje cobra a leitura
  // por IA de nota ou lista por foto, não de texto). Cobrar a dúvida é pergunta para o dono (docs/PROGRESSO.md).
  const resposta = await ia.explicarOpcao({ id: p.id, texto: p.texto, porque: p.porque, ajuda: p.ajuda }, opcoes, texto, sobre);
  if (c.saiu || !resposta || resposta.cancelado) return;
  c.duvida = { pergunta: p.id, texto, resposta, respondida: false };
  c.atual = p.id;
  desenhar(c);
}

function ligar(c) {
  const ctx = c.ctx;
  const vezAgora = () => daVez(c, perguntasAgora(c));
  ctx.acoes({
    escolher: (el) => {
      const vez = vezAgora();
      if (vez) escolher(c, vez.id, el.dataset.opcao);
    },
    pular: () => {
      const vez = vezAgora();
      if (!vez) return;
      c.respostas[vez.id] = PULOU;
      c.historico = [...c.historico.filter((id) => id !== vez.id), vez.id];
      c.antes = null;
      c.atual = null;
      c.duvida = null;
      depoisDeResponder(c);
    },
    'voltar-pergunta': () => {
      if (c.fim) {
        // Do resumo: volta para a pergunta onde a pessoa estava (com todas respondidas, desfaz a última, como na conversa).
        c.fim = false;
        if (vezAgora()) {
          desenhar(c);
          return;
        }
      }
      const ultima = c.historico[c.historico.length - 1];
      if (!ultima) {
        ctx.voltar();
        return;
      }
      c.historico = c.historico.slice(0, -1);
      c.antes = c.respostas[ultima] && c.respostas[ultima] !== PULOU ? { pergunta: ultima, opcao: c.respostas[ultima] } : null;
      delete c.respostas[ultima];
      if (c.ultima && c.ultima.pergunta === ultima) c.ultima = null;
      c.atual = ultima;
      c.duvida = null;
      c.fim = false;
      depoisDeResponder(c);
    },
    'ja-esta-bom': () => {
      c.fim = true;
      c.atual = null;
      c.duvida = null;
      desenhar(c);
    },
    continuar: () => {
      c.fim = false;
      c.atual = null;
      desenhar(c);
    },
    'duvida-perguntar': (form, evento, valores) => perguntarDuvida(c, form, valores),
    'quis-dizer-sim': (el) => {
      const vez = vezAgora();
      if (vez && c.duvida && c.duvida.resposta && c.duvida.resposta.opcao === el.dataset.opcao) escolher(c, vez.id, el.dataset.opcao);
    },
    'quis-dizer-nao': () => {
      if (c.duvida) c.duvida.respondida = true;
      desenhar(c);
    },
    'voltar-calculadora': () => ctx.ir('inicio'),
    whatsapp: async () => {
      const conta = contaAgora(c);
      if (!conta || !conta.resultado) return;
      const perguntas = perguntasAgora(c);
      const escolhidas = perguntas.filter((p) => p.resposta && p.resposta !== PULOU)
        .map((p) => (p.opcoes.find((o) => o.id === p.resposta) || {}).rotulo).filter(Boolean);
      const texto = [
        resumoParaMandar(conta.resultado, NOME),
        ...(escolhidas.length ? [`Escolhas: ${escolhidas.join('; ')}.`] : []),
        LINHA_DO_BANCO,
      ].join('\n');
      await mandarResumo(texto);
    },
    'criar-obra': async () => {
      const entrada = { ...c.entrada, detalhes: comRespostas(c.respostas) };
      guardarEntrada(entrada);
      const lazer = await lazerDaCalculadora(c, entrada).catch(() => null);
      obras.guardarRascunho({
        frase: fraseDaCalculadora(entrada, c.modelo),
        origem: 'calculadora',
        entendido: entendidoDaCalculadora(entrada, c.modelo),
        detalhes: comRespostas(c.respostas),
        ...(lazer ? { lazer } : {}),
      });
      ctx.ir('nova-obra');
    },
    aplicar: async () => {
      const previa = c.previa;
      if (!previa || !previa.ok || previa.semMudanca || previa.mexido.mexido) return;
      const det = ctx.permissao('estimativa');
      const sim = await confirmar({
        titulo: 'Aplicar as escolhas no orçamento?',
        texto: html`<span data-confirmar-aplicar>${previa.antes.total === previa.depois.total
          ? html`O total continua <strong>${dinheiro(previa.antes.total)}</strong>; muda a faixa ou a lista de material.`
          : html`O orçamento passa de <strong>${dinheiro(previa.antes.total)}</strong> para <strong>${dinheiro(previa.depois.total)}</strong>.`} A lista de material e as etapas são montadas de novo com as escolhas. Custo: ${textoDoCusto(det)}</span>`,
        sim: 'Aplicar',
        nao: 'Agora não',
      });
      if (!sim) return;
      // O custo já apareceu nesta pergunta: a porta só pergunta de novo quando passa do limite do plano ou para o
      // convidado (os Tijolos do app são do titular).
      const r = await obras.aplicarEscolhasNaObra(c.obraId, comRespostas(c.respostas), {
        confirmar: (pergunta) => (pergunta.limite || pergunta.saldo === null
          ? confirmar({ titulo: pergunta.titulo, texto: pergunta.texto, sim: pergunta.sim, nao: pergunta.nao })
          : true),
      });
      if (r.ok) {
        apagarRascunho(c.obraId);
        aviso('Escolhas aplicadas no orçamento.', { tipo: 'ok' });
        ctx.ir(`obra-${c.obraId}-orcamento`);
        return;
      }
      if (r.motivo === 'mexida' || r.motivo === 'sem-mudanca') {
        c.previaChave = '';
        conferirPrevia(c);
      }
      if (!r.avisado) aviso(r.texto, { tipo: r.motivo === 'sem-mudanca' ? 'info' : 'erro' });
    },
    guardar: async () => {
      const r = await obras.guardarEscolhasNaObra(c.obraId, comRespostas(c.respostas));
      aviso(r.texto, { tipo: r.ok ? 'ok' : 'erro' });
      if (r.ok) {
        apagarRascunho(c.obraId);
        ctx.ir(`obra-${c.obraId}-orcamento`);
      }
    },
  });
}

/** Os nomes das obras da conta (e o da obra aberta): saem inteiros da dúvida antes de ir para a IA. */
async function nomesDasObras(obraAberta = null) {
  const nomes = obraAberta && typeof obraAberta.nome === 'string' ? [obraAberta.nome] : [];
  try {
    const { minhas, trabalho } = await sessao.obrasDaConta();
    for (const o of [...minhas, ...trabalho.map((t) => t.obra)]) if (o && typeof o.nome === 'string') nomes.push(o.nome);
  } catch {
    // sem a lista, vai só o nome da obra aberta
  }
  return nomes;
}

/** O nome de quem usa o app também sai da dúvida antes de ir para a IA (além da equipe e de quem foi chamado). */
function nomeDaConta(ctx) {
  const nome = ctx.conta && typeof ctx.conta.nome === 'string' ? ctx.conta.nome.trim() : '';
  return nome ? [nome] : [];
}

function semConversa(ctx, titulo, texto, acoes) {
  ctx.mostrar(vazio({ icone: 'balaoPergunta', titulo, texto, acoes }));
}

/** O começo comum: as perguntas do tipo, o estado da IA e o assunto pedido pela barra. */
async function comecar(c, assunto) {
  const estado = await ia.estado().catch(() => null);
  c.iaLigada = Boolean(estado && estado.ligada) && !c.ctx.verComo;
  c.parar = new AbortController();
  c.ctx.aoSair(() => {
    c.saiu = true;
    c.parar.abort();
  });
  c.memoria = new Map();
  // As respostas que já existem entram na conversa na ordem do banco (a do rascunho da obra, quando há).
  const perguntas = perguntasAgora(c);
  const respondidas = perguntas.filter((p) => p.resposta !== null).map((p) => p.id);
  const daOrdem = (c.ordem || []).filter((id) => respondidas.includes(id));
  c.historico = [...daOrdem, ...respondidas.filter((id) => !daOrdem.includes(id))];
  // A faixa de antes da conversa (o resumo mostra "Antes das respostas") e o que cada resposta já dada mudou.
  if (c.verValores) {
    const antes = contaCom(c, {});
    c.faixaAntes = antes ? antes.faixa : null;
    refazerMudancas(c, perguntas);
    const ultima = [...c.historico].reverse().find((id) => c.mudancas[id]);
    c.ultima = ultima ? { ...c.mudancas[ultima], pergunta: ultima } : null;
  }
  c.atual = assunto ? perguntaDoAssunto(perguntas, assunto) : null;
  if (c.atual) {
    // A barra pediu um assunto já respondido: a pergunta volta para a pessoa ver e trocar.
    c.historico = c.historico.filter((id) => id !== c.atual);
  }
  ligar(c);
  desenhar(c);
}

// A área de lazer que a calculadora juntou (o resto do terreno) vai para a conferência como no "Criar obra" da
// calculadora: as respostas daqui mexem só na casa; os itens do lazer e o "Criar também a área de lazer" seguem como
// estavam na calculadora. Sem terreno, sem itens ou sem os dados do lazer: null.
async function lazerDaCalculadora(c, entrada) {
  const [lazer, modelos] = await Promise.all([bases.lazerOuNada(), bases.modelos().catch(() => [])]);
  if (!lazer || !c.modelo) return null;
  const plano = planoDoLazer(entrada, c.modelo, lazer);
  if (!plano.ok || plano.modo === 'nao' || !plano.itens.length) return null;
  // Com o estado do perfil, o preço de referência do estado (a mesma conta da calculadora e da obra criada).
  const custo = custoDoLazer(plano, { modelos, lazer, composicoes: c.composicoes, contexto: c.contexto, hoje: tempo.diaLocal(), agora: tempo.agora(), referencia: c.referencia || null });
  return lazerParaORascunho(custo, { ...plano, criar: Boolean(entrada.lazer && entrada.lazer.criar === true) });
}

async function renderDaCalculadora(ctx, assunto) {
  const grupos = await contextoDosGrupos();
  if (!grupos.criaObra) {
    semConversa(ctx, 'O "Detalhar a obra" começa pela calculadora.', 'Abra a calculadora "Quanto custa a sua obra?" na tela inicial.', botao({ rotulo: 'Ir para o início', href: '#inicio', tipo: 'secundario' }));
    return;
  }
  const modelos = await bases.modelos();
  const entrada = entradaGuardada(modelos);
  const modelo = modelos.find((m) => m.tipo === entrada.tipo) || null;
  // Com o estado do perfil, o preço de referência do estado: a mesma conta da calculadora (o mesmo número nas duas).
  const [banco, composicoes, referencias, mes, tabela, foraDaObra, pessoas, nomesDeObras, referencia] = await Promise.all([
    bases.detalhesOuNada(), bases.composicoes(), bases.referencias().catch(() => null), precos.mesAtual(), precos.tabelaInteira(),
    permissoes.contexto(null), nomesDasPessoasDaConta().catch(() => []), nomesDasObras(), referenciaDoPerfil(),
  ]);
  if (!banco) {
    semConversa(ctx, 'Não deu para abrir as perguntas.', 'Confira a internet e tente de novo.', botao({ rotulo: 'Voltar para a calculadora', href: '#inicio', tipo: 'secundario' }));
    return;
  }
  // "Só uma área" com a área de lazer: a conta é só dos itens da área de lazer, que não têm perguntas (achado da
  // conferência da etapa B: antes a conversa abria com a casa de 80 m² do modelo).
  const daAreaDeLazer = entrada.soUmaArea === true && entrada.tipo === AREA_DE_LAZER_DO_CAMINHO;
  if (!modelo || daAreaDeLazer || !blocoDoTipo(banco, modelo.tipo)) {
    semConversa(ctx, 'Este tipo de obra ainda não tem perguntas.', 'A calculadora continua valendo do jeito que está.', botao({ rotulo: 'Voltar para a calculadora', href: '#inicio', tipo: 'secundario' }));
    return;
  }
  const contexto = await bases.contextoDaObra({ padrao: entrada.padrao, tabelaPrecos: { regiao: tabela.regiao, mes } });
  // No caminho "Só uma área" (garagem, muro, reforma...), a mesma conta só da área da calculadora (orcamentoDaArea):
  // o que já existe fica fora.
  const daConta = { modelo, composicoes, contexto, referencias, detalhes: banco, hoje: tempo.diaLocal(), agora: tempo.agora(), referencia };
  const r = entrada.soUmaArea === true
    ? orcamentoDaArea({ ...entrada, detalhes: undefined }, daConta)
    : calcularFaixa({ ...entrada, detalhes: undefined }, daConta);
  if (!r.ok) {
    semConversa(ctx, 'Faça a conta na calculadora primeiro.', 'Preencha as medidas e toque em "Calcular". Depois volte aqui.', botao({ rotulo: 'Ir para a calculadora', href: '#inicio', tipo: 'secundario' }));
    return;
  }
  const parametros = { ...r.parametros };
  delete parametros.detalhes;
  const c = {
    ctx, modo: 'calculadora', obraId: null, tipo: modelo.tipo, modelo, banco, composicoes, contexto, referencias, entrada,
    padrao: parametros.padrao || entrada.padrao, parametros, respostas: { ...((entrada.detalhes && entrada.detalhes.respostas) || {}) },
    historico: [], mudancas: {}, ultima: null, atual: null, fim: false, duvida: null,
    verValores: true, podeAplicar: false, podeGuardar: false, pessoas: [...nomeDaConta(ctx), ...pessoas], obras: nomesDeObras,
    custoDaEstimativa: foraDaObra.detalhe('estimativa'),
    referencia,
    // Com a referência do estado no total, o preço que cada opção muda é o de loja (como na obra com estado).
    precoDeLoja: Boolean(r.referencia && r.referencia.noTotal && r.referencia.etapas > 0),
  };
  await comecar(c, assunto);
}

async function renderDaObra(ctx, obraId, assunto) {
  const obra = ctx.obra;
  const pode = ['verPrecos', 'ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'].some((a) => ctx.pode(a));
  if (!pode) {
    semConversa(ctx, 'Esta parte não está liberada para você nesta obra.', 'Quem mexe no orçamento é o titular da obra.', botao({ rotulo: 'Voltar à obra', href: `#obra-${obraId}`, tipo: 'secundario' }));
    return;
  }
  if (obra.situacao === 'fechada') {
    semConversa(ctx, 'A obra está fechada.', 'Obra fechada fica só para leitura.', botao({ rotulo: 'Voltar à obra', href: `#obra-${obraId}`, tipo: 'secundario' }));
    return;
  }
  const tipo = (obra.parametros && obra.parametros.tipo) || obra.tipo;
  const [modelo, banco] = await Promise.all([bases.modelo(tipo).catch(() => null), bases.detalhesOuNada()]);
  if (!banco || !modelo || !blocoDoTipo(banco, modelo.tipo)) {
    semConversa(ctx, banco ? 'Este tipo de obra ainda não tem perguntas.' : 'Não deu para abrir as perguntas.', banco ? 'O orçamento continua valendo do jeito que está.' : 'Confira a internet e tente de novo.', botao({ rotulo: 'Voltar à obra', href: `#obra-${obraId}`, tipo: 'secundario' }));
    return;
  }
  const verValores = ctx.pode('verPrecos');
  const [composicoes, contexto, pessoas, nomesDeObras] = await Promise.all([
    bases.composicoes(), bases.contextoDaObra(obra), nomesDasPessoasDaObra(obraId).catch(() => []), nomesDasObras(obra),
  ]);
  const parametros = obras.parametrosSemEscolhas(obra);
  const guardadas = obras.escolhasDaConversa(obra);
  const respostasDaObra = { ...((guardadas && guardadas.respostas) || {}) };
  const guardadasNaObra = JSON.stringify(respostasDaObra);
  // Recarregou ou saiu e voltou: a conversa continua do rascunho deste aparelho (nunca no "ver como").
  const rascunho = ctx.verComo ? null : rascunhoDaObra(obraId, guardadasNaObra);
  const c = {
    ctx, modo: 'obra', obraId, tipo: modelo.tipo, modelo, banco, composicoes, contexto, referencias: null, entrada: null,
    padrao: parametros.padrao || obra.padrao || 'medio', parametros, respostas: rascunho ? rascunho.respostas : respostasDaObra,
    ordem: rascunho ? rascunho.ordem : [], guardadasNaObra,
    historico: [], mudancas: {}, ultima: null, atual: null, fim: false, duvida: null,
    verValores,
    podeAplicar: verValores && ctx.pode('aprovarRevisao') && !ctx.verComo,
    podeGuardar: !ctx.verComo,
    pessoas: [...nomeDaConta(ctx), ...pessoas],
    obras: nomesDeObras,
    previa: null,
    previaChave: '',
    // Obra com estado: o orçamento pode usar a referência do estado (docs/precos-oficiais.md); a conversa mostra o
    // preço de loja das escolhas, e o "Orçamento hoje" e "Com as escolhas", o do Resumo.
    precoDeLoja: ufValida(obra.uf),
  };
  await comecar(c, assunto);
}

export const rotas = [
  { padrao: /^detalhar$/, titulo: 'Detalhar a obra', simulado: false, exemplo: true, render: (ctx) => renderDaCalculadora(ctx, null) },
  {
    padrao: /^detalhar-([a-z]+)$/, titulo: 'Detalhar a obra', simulado: false, exemplo: true,
    render: (ctx, assunto) => renderDaCalculadora(ctx, assunto),
  },
  { padrao: /^obra-([a-z0-9]+)-detalhar$/, titulo: 'Detalhar a obra', simulado: false, exemplo: 'obra', render: (ctx, obraId) => renderDaObra(ctx, obraId, null) },
  {
    padrao: /^obra-([a-z0-9]+)-detalhar-([a-z]+)$/, titulo: 'Detalhar a obra', simulado: false, exemplo: 'obra',
    render: (ctx, obraId, assunto) => renderDaObra(ctx, obraId, assunto),
  },
];
