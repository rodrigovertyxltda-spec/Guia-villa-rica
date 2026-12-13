// "Simular crédito para a obra" e "Autorizações".
// O crédito só aparece com a chave ligada (campo `credito: true` em dados/instalacao.json, lido por
// js/servicos/prumo.js, E o servidor dizendo que há parceiro ligado). Desligado, esta tela não mostra nada de crédito.
// Nada vai para um parceiro sem a pessoa ler o resumo do termo e tocar "Autorizo" ("Não, obrigado" tem o mesmo tamanho
// e não grava nada). As ofertas, taxas e parcelas são SÓ as que o parceiro mandou pelo servidor: o app nunca inventa
// número.
// "Autorizações" funciona mesmo com o crédito desligado: retirar tem de ser sempre possível. Sem conta ou com a sessão
// vencida, as duas telas pedem para entrar ("Entrar" e "Agora não"): nunca dizem "Nenhuma autorização" sem saber.
// Rotas: 'credito' e 'autorizacoes'.
// Demonstração (chave `prumoDemo`, sem servidor; prumo.emDemonstracao()): as duas telas levam o selo "demonstração" e
// a linha "Exemplo: nenhum crédito é pedido de verdade."; o parceiro é de exemplo e as ofertas são valores de exemplo
// fixos (dados/prumo-demo.json). "Continuar com o parceiro" para na tela "Na demonstração para aqui": nada é enviado,
// nenhum site abre e nenhum dado pessoal é pedido. As autorizações de exemplo ficam só no aparelho e podem ser apagadas.

import { html, cru, esc, botao, campo, folha, confirmar, aviso, vazio, cartao, nota, selo, secao, acaoPrincipal, dinheiro, lerDinheiro, numero, data } from '../ui.js';
import * as prumo from '../servicos/prumo.js';
import * as dados from '../dados.js';
import { obraAtualGuardada } from '../app.js';
import { resumoDaObra } from '../obras.js';
import { telaSemConta, acoesDeSemConta, telaCarregando, comFaixaDaDemonstracao } from './prumo.js';
import { linkDosTermos } from './termos.js';

export const TEXTOS = Object.freeze({
  titulo: 'Simular crédito para a obra',
  // No topo da tela o título vai curto: em 360 px o topo mostra até duas linhas e o nome inteiro seria cortado.
  tituloCurto: 'Simular crédito',
  quanto: 'Quanto você precisa?',
  usarOrcamento: 'Usar o valor do orçamento da obra',
  meses: 'Em quantos meses?',
  comQuem: 'Com quem?',
  verOfertas: 'Ver ofertas',
  parceiroDeTeste: 'Parceiro de teste: números de mentira',
  avisoDoParceiro: 'Simulação do parceiro. Quem aprova o crédito é ele.',
  semOferta: 'O parceiro não tem oferta para esse valor e esses meses. Tente outro valor ou outro número de meses.',
  recusada: 'O parceiro não fez oferta desta vez. Para saber o motivo, fale com ele.',
  parceiroFora: 'O parceiro não respondeu agora. Tente de novo mais tarde.',
  semInternet: 'Não deu para simular agora. Tente de novo mais tarde.',
  muitas: 'Você já simulou várias vezes hoje. Tente de novo amanhã.',
  comoRetirar: 'Em Autorizações, no grupo Dinheiro, quando quiser.',
  naoDisponivel: 'Esta parte do app não está disponível.',
  semContaCredito: 'Entre na conta para simular crédito para a obra.',
  semContaAutorizacoes: 'Entre na conta para ver e retirar as suas autorizações.',
  nenhuma: 'Nenhuma autorização.',
  retirada: 'Autorização retirada.',
  carregando: 'Carregando…',
  carregandoAutorizacoes: 'Buscando as autorizações…',
  soONumero: 'Escreva só o número, por exemplo 30.000.',
  ainda: 'Ainda não enviado.',
  // Demonstração (sem servidor).
  demonstracao: 'Exemplo: nenhum crédito é pedido de verdade.',
  valoresDeExemplo: 'valores de exemplo',
  ofertasDeExemplo: 'Valores de exemplo, sempre os mesmos, seja qual for o valor e os meses. Não são uma oferta.',
  fimDaDemonstracaoTitulo: 'Na demonstração para aqui',
  fimDaDemonstracao: 'Com o app ligado ao servidor, este botão levaria você ao site do parceiro. Na demonstração nada é enviado, nenhum site abre e nenhum crédito é pedido.',
  apagarDemonstracao: 'Apagar as autorizações de exemplo',
  demonstracaoApagada: 'Autorizações de exemplo apagadas.',
});

/** Nome de cada tipo de envio e de cada resultado na lista "Autorizações". */
const NOMES_DOS_ENVIOS = Object.freeze({ simulacao: 'Simulação', continuar: 'Continuar com o parceiro' });
const NOMES_DOS_RESULTADOS = Object.freeze({
  'com-ofertas': 'com ofertas',
  'sem-oferta': 'sem oferta',
  recusada: 'sem oferta desta vez',
  'parceiro-fora': 'o parceiro não respondeu',
  enviando: 'enviando',
  ok: 'recebido',
  falhou: 'não chegou',
});

/**
 * O valor escrito ou falado, em centavos: "30000", "30.000", "R$ 30.000,00", "30 mil", "1,5 milhão", "5 milhões".
 * Texto que não vira número: null.
 */
export function lerValorDoCredito(texto) {
  const limpo = String(texto ?? '').toLowerCase().replace(/r\$/g, '').replace(/\s+/g, ' ').trim();
  const m = /^(\d+(?:[.,]\d+)*)\s*(mil|milh[aã]o|milh[oõ]es)$/.exec(limpo);
  if (!m) return lerDinheiro(texto);
  let n = m[1];
  if (n.includes(',')) n = n.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(n)) n = n.replace(/\./g, '');
  const reais = Number(n) * (m[2] === 'mil' ? 1000 : 1000000);
  const centavos = Math.round(reais * 100);
  return Number.isSafeInteger(centavos) && centavos >= 0 ? centavos : null;
}

function textoDaFalha(motivo) {
  if (motivo === 'limite') return TEXTOS.muitas;
  if (motivo === 'parceiro-fora') return TEXTOS.parceiroFora;
  return TEXTOS.semInternet;
}

/** Pontos-base para "1,89%". */
function taxa(bp) {
  return `${numero(bp / 100, 2)}%`;
}

function abrirFora(endereco) {
  const seguro = prumo.enderecoSeguro(endereco);
  if (seguro) globalThis.open(seguro, '_blank', 'noopener,noreferrer');
}

// ───────────────────────── o valor do orçamento da obra (calculado no aparelho) ─────────────────────────

/**
 * O total do orçamento da obra da pessoa: a obra atual, se for dela (titular), ativa e não for a de exemplo; senão a
 * primeira obra dela assim. Sem obra ou sem valor: null (o botão não aparece).
 */
async function valorDoOrcamentoDaObra(ctx) {
  try {
    const conta = ctx.conta;
    if (!conta || !conta.id) return null;
    const candidatas = [];
    const atual = obraAtualGuardada(conta.id);
    if (atual) candidatas.push(await dados.ler('obras', atual));
    candidatas.push(...await dados.listar('obras', { ordem: '-atualizadoEm' }));
    const obra = candidatas.find((o) => o && o.removido !== true && o.titular === conta.id && o.situacao !== 'fechada' && o.exemplo !== true);
    if (!obra) return null;
    const r = await resumoDaObra(obra);
    const total = r && r.orcamento ? r.orcamento.total : null;
    return Number.isSafeInteger(total) && total > 0 ? total : null;
  } catch {
    return null;
  }
}

// ───────────────────────── tela "Simular crédito para a obra" ─────────────────────────

function linkDasAutorizacoes(tem) {
  return tem ? botao({ rotulo: 'Autorizações', href: '#autorizacoes', tipo: 'texto', largo: true }) : '';
}

/** Sem conta ou com a sessão vencida: a linha, "Entrar" e "Agora não" (as ações de acoesDeSemConta). */
function semConta(linha) {
  return html`<div data-credito-estado="sem-conta">${telaSemConta(true, linha)}</div>`;
}

/** Esta parte não existe aqui (sem servidor, ou o crédito desligado): nada de crédito na tela. */
function naoDisponivel(ctx, tem) {
  ctx.titulo('Não disponível');
  ctx.mostrar(html`<div data-credito-estado="desligado">
    ${vazio({ icone: 'info', titulo: TEXTOS.naoDisponivel, acoes: botao({ rotulo: 'Voltar', acao: 'voltar-tela', tipo: 'secundario' }) })}
    ${linkDasAutorizacoes(tem)}
  </div>`);
}

/** O texto do termo, como texto (nunca HTML), em parágrafos. */
function paragrafos(texto) {
  return String(texto || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => html`<p>${p}</p>`);
}

function abrirTermoCompleto(t) {
  folha({
    titulo: 'Termo de autorização',
    conteudo: html`<div class="credito-termo-texto" data-termo-completo>${paragrafos(t.texto)}</div>`,
  });
}

async function renderCredito(ctxDaRota) {
  const ctx = comFaixaDaDemonstracao(ctxDaRota, TEXTOS.demonstracao);
  const demo = prumo.emDemonstracao();
  ctx.acoes({ ...acoesDeSemConta(ctx), tentar: () => ctx.atualizar(), 'voltar-tela': () => ctx.voltar() });
  ctx.mostrar(telaCarregando(TEXTOS.carregando));
  const estado = await prumo.estadoDoCredito();
  if (!estado.ligado) {
    if (estado.semConta) {
      ctx.mostrar(semConta(TEXTOS.semContaCredito));
      return;
    }
    const tem = await prumo.temAutorizacoes();
    if (estado.motivo === 'sem-internet') {
      ctx.mostrar(html`<div class="pilha" data-credito-estado="erro">
        <p>${TEXTOS.semInternet}</p>
        ${botao({ rotulo: 'Tentar de novo', acao: 'tentar', tipo: 'secundario', largo: true })}
        ${linkDasAutorizacoes(tem)}
      </div>`);
    } else {
      naoDisponivel(ctx, tem);
    }
    return;
  }

  const [orcamento, temAutorizacoes] = await Promise.all([valorDoOrcamentoDaObra(ctx), prumo.temAutorizacoes()]);
  const s = {
    passo: 'simular',
    valorTexto: '',
    valor: null,
    prazo: estado.prazosMeses.includes(12) ? 12 : estado.prazosMeses[0],
    parceiro: estado.parceiros[0].id,
    erro: '',
    chave: null,
    termo: null,
    termoMudou: false,
    simulacao: null,
    falha: null,
    temAutorizacoes,
  };
  const parceiroAtual = () => estado.parceiros.find((p) => p.id === s.parceiro) || estado.parceiros[0];
  const nomeDoParceiro = () => (s.termo && s.termo.parceiro.nome) || (s.simulacao && s.simulacao.parceiro.nome) || parceiroAtual().nome;

  function formulario() {
    const algumDeTeste = estado.parceiros.some((p) => p.simulado);
    return html`<form class="pilha credito-form" data-acao="ver-ofertas" data-credito-estado="simular" novalidate>
      ${algumDeTeste ? html`<div class="selos">${selo('simulacao', TEXTOS.parceiroDeTeste)}</div>` : ''}
      <div class="pilha-p">
        ${campo({ rotulo: TEXTOS.quanto, nome: 'valor', modo: 'decimal', valor: s.valorTexto, exemplo: 'R$', completar: 'off', erro: s.erro })}
        ${orcamento ? botao({ rotulo: TEXTOS.usarOrcamento, acao: 'usar-orcamento', tipo: 'texto' }) : ''}
      </div>
      ${campo({ rotulo: TEXTOS.meses, nome: 'prazo', tipo: 'select', valor: String(s.prazo), opcoes: estado.prazosMeses.map((m) => ({ valor: String(m), rotulo: `${m} meses` })) })}
      ${estado.parceiros.length > 1
    ? campo({ rotulo: TEXTOS.comQuem, nome: 'parceiro', tipo: 'select', valor: s.parceiro, opcoes: estado.parceiros.map((p) => ({ valor: p.id, rotulo: p.nome })) })
    : ''}
      ${acaoPrincipal(botao({ rotulo: TEXTOS.verOfertas, envia: true, largo: true }))}
      ${linkDasAutorizacoes(s.temAutorizacoes)}
    </form>`;
  }

  function telaDoTermo() {
    const t = s.termo;
    const nome = t.parceiro.nome;
    return html`<div class="pilha credito-termo" data-credito-estado="termo">
      <h2 tabindex="-1" data-foco-do-passo>Autorizar o envio para ${nome}</h2>
      ${s.termoMudou ? nota({ tipo: 'alerta', texto: `${nome} mudou o termo. Leia e autorize de novo para simular.` }) : ''}
      <section class="credito-bloco"><h3>Vai:</h3><ul class="credito-itens" data-vai>${t.vai.map((v) => html`<li>${v}</li>`)}</ul></section>
      <section class="credito-bloco"><h3>Não vai:</h3><ul class="credito-itens" data-nao-vai>${t.naoVai.map((v) => html`<li>${v}</li>`)}</ul></section>
      <section class="credito-bloco"><h3>Para quê</h3><p>Só para ${nome} simular crédito para a sua obra.</p></section>
      ${t.validadeDias ? html`<section class="credito-bloco"><h3>Por quanto tempo</h3><p>Vale ${t.validadeDias} ${t.validadeDias === 1 ? 'dia' : 'dias'}, ou até você retirar.</p></section>` : ''}
      <section class="credito-bloco"><h3>Como retirar</h3><p>${TEXTOS.comoRetirar}</p></section>
      ${botao({ rotulo: 'Ler o termo completo', acao: 'ler-termo', tipo: 'texto', largo: true })}
      <div class="credito-escolha">
        ${botao({ rotulo: 'Autorizo', acao: 'autorizo', tipo: 'secundario' })}
        ${botao({ rotulo: 'Não, obrigado', acao: 'nao-obrigado', tipo: 'secundario' })}
      </div>
    </div>`;
  }

  function oferta(o, simulacao) {
    return cartao({
      titulo: html`<span class="credito-valor">${dinheiro(o.valor)}</span> em ${o.prazoMeses} vezes de <span class="credito-valor">${dinheiro(o.parcela)}</span>`,
      selos: demo ? selo('exemplo', TEXTOS.valoresDeExemplo) : (simulacao.simulado ? selo('simulacao', TEXTOS.parceiroDeTeste) : undefined),
      conteudo: html`<p>Taxa de ${taxa(o.taxaMesBp)} ao mês</p>
        ${o.cetAnoBp !== null ? html`<p>Custo total de ${taxa(o.cetAnoBp)} ao ano</p>` : ''}
        ${o.validaAte ? html`<p class="mudo">Vale até ${data(o.validaAte)}</p>` : ''}`,
      rodape: botao({ rotulo: 'Continuar com o parceiro', acao: 'continuar', tipo: 'secundario', largo: true, dados: { oferta: o.id } }),
    });
  }

  function telaDoResultado() {
    const voltar = botao({ rotulo: 'Voltar', acao: 'voltar-ao-valor', tipo: 'texto', largo: true });
    // A sessão venceu no meio: nada foi gravado nem enviado; a pessoa entra de novo.
    if (s.falha === 'sem-conta') return semConta(TEXTOS.semContaCredito);
    if (s.falha) {
      return html`<div class="pilha" data-credito-estado="falha" data-motivo="${s.falha}"><p tabindex="-1" data-foco-do-passo>${textoDaFalha(s.falha)}</p>${voltar}</div>`;
    }
    const sim = s.simulacao;
    const nome = sim.parceiro.nome;
    if (sim.situacao === 'com-ofertas') {
      return html`<div class="pilha" data-credito-estado="com-ofertas">
        <h2 tabindex="-1" data-foco-do-passo>Ofertas de ${nome}</h2>
        ${nota({ tipo: 'info', texto: demo ? TEXTOS.ofertasDeExemplo : TEXTOS.avisoDoParceiro })}
        ${linkDosTermos()}
        ${sim.ofertas.map((o) => oferta(o, sim))}
        ${voltar}
      </div>`;
    }
    if (sim.situacao === 'sem-oferta') return html`<div class="pilha" data-credito-estado="sem-oferta"><p tabindex="-1" data-foco-do-passo>${TEXTOS.semOferta}</p>${voltar}</div>`;
    if (sim.situacao === 'recusada') {
      return html`<div class="pilha" data-credito-estado="recusada">
        <p tabindex="-1" data-foco-do-passo>${TEXTOS.recusada}</p>
        ${sim.contato ? botao({ rotulo: `Falar com ${nome}`, acao: 'falar', tipo: 'secundario', largo: true }) : ''}
        ${voltar}
      </div>`;
    }
    return html`<div class="pilha" data-credito-estado="parceiro-fora"><p tabindex="-1" data-foco-do-passo>${TEXTOS.parceiroFora}</p>${voltar}</div>`;
  }

  /** Demonstração: o fim do caminho, no lugar do site do parceiro. Nada é enviado e nada é pedido. */
  function telaDoFimDaDemonstracao() {
    return html`<div class="pilha" data-credito-estado="fim-da-demonstracao">
      <h2 tabindex="-1" data-foco-do-passo>${TEXTOS.fimDaDemonstracaoTitulo}</h2>
      <p>${TEXTOS.fimDaDemonstracao}</p>
      ${botao({ rotulo: 'Voltar às ofertas', acao: 'voltar-as-ofertas', tipo: 'secundario', largo: true })}
      ${linkDasAutorizacoes(s.temAutorizacoes)}
    </div>`;
  }

  // O passo que está na tela: quando muda para o termo ou para o resultado, o foco vai ao título (ou à primeira linha)
  // do passo novo, e o leitor de tela lê onde ele começa.
  let desenhado = null;
  function desenhar() {
    const antes = desenhado;
    desenhado = s.passo;
    if (s.passo === 'termo' && s.termo) ctx.mostrar(telaDoTermo());
    else if (s.passo === 'carregando') ctx.mostrar(html`<p class="credito-carregando" role="status" data-credito-estado="carregando">Perguntando a ${nomeDoParceiro()}…</p>`);
    else if (s.passo === 'resultado') ctx.mostrar(telaDoResultado());
    else if (s.passo === 'fim-da-demonstracao') ctx.mostrar(telaDoFimDaDemonstracao());
    else ctx.mostrar(formulario());
    if (antes !== null && antes !== s.passo && ['termo', 'resultado', 'fim-da-demonstracao'].includes(s.passo)) {
      const alvo = ctx.raiz.querySelector('[data-foco-do-passo]');
      if (alvo) alvo.focus();
    }
  }

  async function mostrarTermo(mudou) {
    const t = await prumo.termo(s.parceiro);
    if (!t.ok) {
      s.falha = t.motivo;
      s.passo = 'resultado';
      return;
    }
    s.termo = t.termo;
    s.termoMudou = mudou;
    s.passo = 'termo';
  }

  async function verOfertas() {
    s.falha = null;
    s.simulacao = null;
    s.passo = 'carregando';
    desenhar();
    const r = await prumo.simular({ parceiro: s.parceiro, valor: s.valor, prazoMeses: s.prazo, chave: s.chave });
    s.chave = r.chave || s.chave;
    if (r.ok) {
      s.simulacao = r.simulacao;
      s.passo = 'resultado';
    } else if (r.motivo === 'precisa-autorizar' || r.motivo === 'termo-mudou') {
      await mostrarTermo(r.motivo === 'termo-mudou');
    } else if (r.motivo === 'campo-invalido') {
      s.erro = `Escolha um valor entre ${dinheiro(estado.valorMinimo)} e ${dinheiro(estado.valorMaximo)}.`;
      s.passo = 'simular';
    } else {
      s.falha = r.motivo;
      s.passo = 'resultado';
    }
    desenhar();
  }

  ctx.acoes({
    'usar-orcamento': () => {
      const entrada = ctx.raiz.querySelector('input[name=valor]');
      if (!entrada || !orcamento) return;
      entrada.value = dinheiro(orcamento);
      entrada.dispatchEvent(new Event('input', { bubbles: true }));
      entrada.focus();
    },
    'ver-ofertas': async (form, evento, valores) => {
      s.valorTexto = valores.valor || '';
      const valor = lerValorDoCredito(valores.valor || '');
      const prazo = Number(valores.prazo);
      if (valores.parceiro && estado.parceiros.some((p) => p.id === valores.parceiro)) s.parceiro = valores.parceiro;
      if (estado.prazosMeses.includes(prazo)) s.prazo = prazo;
      if (valor === null || valor < estado.valorMinimo || valor > estado.valorMaximo) {
        // Texto que não vira número: o formato; número fora dos limites: a faixa.
        s.erro = valor === null ? TEXTOS.soONumero : `Escolha um valor entre ${dinheiro(estado.valorMinimo)} e ${dinheiro(estado.valorMaximo)}.`;
        desenhar();
        const entrada = ctx.raiz.querySelector('input[name=valor]');
        if (entrada) entrada.focus();
        return;
      }
      s.erro = '';
      s.valor = valor;
      s.chave = prumo.novaChave(); // um pedido novo; repetir depois de autorizar usa a mesma chave
      await verOfertas();
    },
    'ler-termo': () => { if (s.termo) abrirTermoCompleto(s.termo); },
    autorizo: async () => {
      if (!s.termo) return;
      const r = await prumo.autorizar(s.termo.parceiro.id, s.termo.versao);
      if (r.ok) {
        s.temAutorizacoes = true;
        s.termo = null;
        s.termoMudou = false;
        await verOfertas();
        return;
      }
      if (r.motivo === 'termo-mudou') {
        await mostrarTermo(true);
        desenhar();
        return;
      }
      s.falha = r.motivo;
      s.passo = 'resultado';
      desenhar();
    },
    'nao-obrigado': () => {
      // Nada é gravado nem enviado: volta ao valor e aos meses.
      s.termo = null;
      s.termoMudou = false;
      s.passo = 'simular';
      desenhar();
    },
    'voltar-ao-valor': () => {
      s.passo = 'simular';
      s.falha = null;
      desenhar();
    },
    falar: () => { if (s.simulacao && s.simulacao.contato) abrirFora(s.simulacao.contato); },
    'voltar-as-ofertas': () => {
      s.passo = s.simulacao ? 'resultado' : 'simular';
      desenhar();
    },
    continuar: async (el) => {
      const sim = s.simulacao;
      if (!sim) return;
      if (demo) {
        // A demonstração para aqui: nada vai para parceiro nenhum e nenhum site abre.
        s.passo = 'fim-da-demonstracao';
        desenhar();
        return;
      }
      const nome = sim.parceiro.nome;
      const sim2 = await confirmar({ titulo: 'Continuar com o parceiro', texto: `Você vai para o site de ${nome}. Lá ele pede os seus dados.`, sim: 'Continuar com o parceiro', nao: 'Voltar' });
      if (!sim2) return;
      const r = await prumo.continuar(sim, el.dataset.oferta);
      if (r.ok) {
        abrirFora(r.endereco);
        return;
      }
      if (r.motivo === 'precisa-autorizar' || r.motivo === 'termo-mudou') {
        await mostrarTermo(r.motivo === 'termo-mudou');
        desenhar();
        return;
      }
      if (r.motivo === 'sem-conta') {
        s.falha = 'sem-conta';
        s.passo = 'resultado';
        desenhar();
        return;
      }
      aviso(textoDaFalha(r.motivo), { tipo: 'erro' });
    },
  });
  desenhar();
}

// ───────────────────────── tela "Autorizações" ─────────────────────────

function enviados(n) {
  if (n === 0) return TEXTOS.ainda;
  return n === 1 ? 'Enviado 1 vez' : `Enviado ${n} vezes`;
}

/** Uma linha por envio: o dia, o que foi ("Simulação") e o resultado. */
function linhaDoEnvio(e) {
  const partes = [e.em ? data(e.em) : '', NOMES_DOS_ENVIOS[e.tipo] || '', NOMES_DOS_RESULTADOS[e.resultado] || ''].filter(Boolean);
  return html`<li data-envio="${e.tipo}">${partes.join(' · ')}</li>`;
}

function envios(a) {
  return html`<p class="mudo">${enviados(a.envios.length)}</p>
    ${a.envios.length ? html`<ul class="credito-itens credito-envios" data-envios aria-label="Envios para ${a.parceiro.nome}">${a.envios.map(linhaDoEnvio)}</ul>` : ''}`;
}

function cartaoValida(a) {
  return cartao({
    titulo: a.parceiro.nome,
    conteudo: html`<div class="pilha-p credito-autorizacao" data-autorizacao="${a.id}">
      ${a.aceitaEm ? html`<p>Autorizada em ${data(a.aceitaEm)}</p>` : ''}
      ${a.validaAte ? html`<p>Vale até ${data(a.validaAte)}</p>` : ''}
      ${envios(a)}
      ${a.vai.length ? html`<div><h3 class="credito-rotulo">Vai:</h3><ul class="credito-itens">${a.vai.map((v) => html`<li>${v}</li>`)}</ul></div>` : ''}
    </div>`,
    rodape: cru(`<button class="botao botao-secundario botao-largo" type="button" data-acao="retirar" data-id="${esc(a.id)}" aria-label="${esc(`Retirar autorização de ${a.parceiro.nome}`)}"><span>Retirar autorização</span></button>`),
  });
}

/** Retirada ou vencida: quando foi e o que foi enviado enquanto valia. */
function cartaoDeAntes(a) {
  const quando = a.situacao === 'retirada'
    ? (a.retiradaEm ? `Retirada em ${data(a.retiradaEm)}` : 'Retirada')
    : (a.validaAte ? `Venceu em ${data(a.validaAte)}` : 'Vencida');
  return cartao({
    titulo: a.parceiro.nome,
    conteudo: html`<div class="pilha-p credito-autorizacao" data-autorizacao="${a.id}">
      <p>${quando}</p>
      ${a.aceitaEm ? html`<p>Autorizada em ${data(a.aceitaEm)}</p>` : ''}
      ${envios(a)}
    </div>`,
  });
}

async function renderAutorizacoes(ctxDaRota) {
  const ctx = comFaixaDaDemonstracao(ctxDaRota, TEXTOS.demonstracao);
  const demo = prumo.emDemonstracao();
  ctx.mostrar(telaCarregando(TEXTOS.carregandoAutorizacoes));
  const r = await prumo.autorizacoes();
  ctx.acoes({
    'apagar-demonstracao': async () => {
      const sim = await confirmar({ titulo: 'Apagar?', texto: 'As autorizações de exemplo saem deste aparelho.', sim: 'Apagar', nao: 'Voltar' });
      if (!sim) return;
      const { apagarDemonstracao } = await import('../servicos/prumo-demonstracao.js');
      apagarDemonstracao(dados.local);
      await prumo.esquecerPrumo();
      aviso(TEXTOS.demonstracaoApagada, { tipo: 'ok' });
      ctx.atualizar();
    },
    ...acoesDeSemConta(ctx),
    tentar: () => ctx.atualizar(),
    'voltar-tela': () => ctx.voltar(),
    retirar: async (el) => {
      const sim = await confirmar({ titulo: 'Retirar?', texto: 'O parceiro deixa de receber os seus dados.', sim: 'Retirar', nao: 'Voltar' });
      if (!sim) return;
      const feito = await prumo.retirar(el.dataset.id);
      if (feito.ok) {
        aviso(TEXTOS.retirada, { tipo: 'ok' });
        ctx.atualizar();
      } else if (feito.motivo === 'sem-conta') {
        // A sessão venceu: a tela pede para entrar (e, depois de entrar, a autorização continua lá para retirar).
        ctx.atualizar();
      } else {
        aviso('Não deu para retirar agora. Tente de novo mais tarde.', { tipo: 'erro' });
      }
    },
  });
  // Sem servidor, o app não tem como saber das autorizações: nunca diz "Nenhuma autorização" por isso.
  if (r.semServidor) {
    naoDisponivel(ctx, false);
    return;
  }
  // Sem conta ou com a sessão vencida: pede para entrar (a autorização que existir continua valendo no servidor).
  if (r.semConta) {
    ctx.mostrar(semConta(TEXTOS.semContaAutorizacoes));
    return;
  }
  if (r.erro) {
    ctx.mostrar(html`<div class="pilha" data-credito-estado="erro">
      <p>Não deu para ver as autorizações agora. Tente de novo mais tarde.</p>
      ${botao({ rotulo: 'Tentar de novo', acao: 'tentar', tipo: 'secundario', largo: true })}
    </div>`);
    return;
  }
  const todas = Array.isArray(r.autorizacoes) ? r.autorizacoes : [];
  const validas = todas.filter((a) => a.situacao === 'valida');
  const outras = todas.filter((a) => a.situacao !== 'valida');
  if (!todas.length) {
    ctx.mostrar(vazio({ icone: 'folha', titulo: TEXTOS.nenhuma }));
    return;
  }
  ctx.mostrar(html`<div class="pilha" data-autorizacoes>
    ${validas.length ? html`<div class="pilha" data-validas>${validas.map(cartaoValida)}</div>` : html`<p class="mudo">${TEXTOS.nenhuma}</p>`}
    ${outras.length ? secao('Retiradas e vencidas', html`<div class="pilha" data-outras>${outras.map(cartaoDeAntes)}</div>`) : ''}
    ${demo ? botao({ rotulo: TEXTOS.apagarDemonstracao, acao: 'apagar-demonstracao', tipo: 'texto', largo: true }) : ''}
  </div>`);
}

export const rotas = [
  { padrao: /^credito$/, titulo: TEXTOS.tituloCurto, simulado: false, exemplo: false, render: renderCredito },
  { padrao: /^autorizacoes$/, titulo: 'Autorizações', simulado: false, exemplo: false, render: renderAutorizacoes },
];
