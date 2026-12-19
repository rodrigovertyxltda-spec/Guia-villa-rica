// Comunidade: a entrada do espaço (desenho, seção 3.2, e 2.6 para o link do convite). Três rotas:
// - `comunidade-entrar`: idade (sempre antes de tudo), cidade, região fechada (convite ou espera), "Só olhar";
// - `comunidade-eu-montar`: montar o perfil completo, uma pergunta por tela (diretrizes, apelido, foto, ofício, o que
//   faz, "Ofereço serviço", revisar e enviar para análise);
// - `comunidade-convite-<codigo>`: não é tela; guarda o código no aparelho e volta para `#inicio`.
// A idade vem antes da cidade: quem confirma "Tenho menos de 18" nunca vê a escolha da cidade, e nenhuma cidade sai
// do aparelho antes dos 18+ (o `GET /estado` com cidade só acontece no passo da cidade). Nada daqui lê ou grava a obra:
// tudo passa pela porta (js/servicos/comunidade.js). A sugestão do cadastro do app é a única leitura de fora, por
// import() do js/perfil.js (só `lerPerfil`); a regra do que pode ser sugerido é de js/nucleo/comunidade-perfil.js.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { passoDaIdade, podeConfirmarIdade } from '../../nucleo/comunidade-entrada.js';
import { validarApelido, sugestaoDoCadastro, OFICIO_OUTRO } from '../../nucleo/comunidade-perfil.js';
import { checarTexto } from '../../nucleo/comunidade-checagem.js';
import { campoComVoz } from '../voz.js';
import { buscarProfissoes, MINIMO_DA_BUSCA } from '../../nucleo/profissoes.js';
import { aoMudar, contaAtivaId } from '../../sessao.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { escolhaDeCidade, ligarEscolhaDeCidade } from './cidades.js';
import { diretrizesCurtas, acoesDasDiretrizes, abrirTermos } from './diretrizes.js';
import { abrirEditor } from './editor-foto.js';
import {
  anotarRota, carregando, faixas, mostrarEstado, mostrarErro, fraseDoErro, destinoDepoisDeMontar, voltarNoEspaco, PRINCIPAL,
  pedidoDeConfirmarIdade,
} from './casca.js';
import { baixarMeusDados, apagarMeuPerfil } from './config.js';
import { fraseDaRecusa, motivoDaRecusa } from './publicar.js';
import { mostrarTrechos } from './cartao.js';
import { carregarListas, carregarOficios, oficiosComunsPrimeiro } from './listas.js';

const { html, cru } = ui;

const FORMATO_DO_CODIGO = /^[a-hjkmnp-z2-9]{8}$/;
const MAXIMO_DE_OFICIOS = 3;
const MAXIMO_DO_QUE_FAZ = 300;

// ───────────────────────── o que fica na memória enquanto o app está aberto ─────────────────────────

// A cidade escolhida no passo da região (só existe depois dos 18+; nada disso é gravado no aparelho).
const memoria = { cidade: null, esperando: false, trocandoCidade: false, idadeMenos: false, confirmandoIdade: false, convite: false };

// O rascunho do perfil enquanto a pessoa monta (some ao enviar ou ao trocar de conta: fica só na memória).
let rascunho = null;

function rascunhoNovo() {
  return { apelido: '', foto: null, fotoBlob: null, oficios: [], oQueFaz: '', ofereceServico: false, emUso: null, motivoDoApelido: null };
}

/** Esquece o que a entrada guardou na memória (troca de conta, apagar os dados do aparelho). */
export function esquecerEntrada() {
  Object.assign(memoria, { cidade: null, esperando: false, trocandoCidade: false, idadeMenos: false, confirmandoIdade: false, convite: false });
  rascunho = null;
}

// Troca de conta neste aparelho: a cidade e o rascunho eram da outra pessoa.
let contaDaMemoria = contaAtivaId();
aoMudar(() => {
  const agora = contaAtivaId();
  if (agora === contaDaMemoria) return;
  contaDaMemoria = agora;
  esquecerEntrada();
});

// ───────────────────────── confirmação de idade por meio confiável ─────────────────────────

// O cliente do serviço de confirmação de idade ("ligar aqui", seção 7.1). Sem ele, a tela diz que ainda não dá para
// confirmar neste aparelho. Quem liga é a junção: `usarProvedorDeIdade(async () => ({ fonte: 'provedor', prova }))`.
let provedorDeIdade = null;

/**
 * Liga o cliente do serviço de confirmação de idade.
 * @param {null | (() => Promise<{fonte: 'provedor'|'loja', prova: string} | null>)} fn devolve o sinal, ou null se a
 *   pessoa desistiu
 */
export function usarProvedorDeIdade(fn) {
  provedorDeIdade = typeof fn === 'function' ? fn : null;
}

// ───────────────────────── listas lidas sob demanda ─────────────────────────

// As duas listas vêm do módulo único do espaço (listas.js), lidas uma vez para todas as telas. Sem internet: null (e
// tenta de novo na próxima vez).

/** A lista de ofícios no formato do arquivo (`{ profissoes: [{ id, nome, palavras }] }`); sem internet, null. */
async function carregarProfissoes() {
  const lista = await carregarOficios();
  return lista ? { profissoes: lista } : null;
}

/**
 * A sugestão de um toque a partir do "Meu perfil" do app (3.2 passos 3 e 5): só o que a pessoa respondeu, nunca o que
 * veio da obra. Sem o js/perfil.js (ou sem conta), não há sugestão.
 * @returns {Promise<{cidade: {nome: string, uf: string}|null, oficios: string[]}>}
 */
async function sugestaoDoApp() {
  const nada = { cidade: null, oficios: [] };
  try {
    const moduloDoPerfil = await import('../../perfil.js').catch(() => null);
    if (!moduloDoPerfil || typeof moduloDoPerfil.lerPerfil !== 'function') return nada;
    const perfilDoApp = await moduloDoPerfil.lerPerfil();
    const profissoes = await carregarProfissoes();
    return sugestaoDoCadastro(perfilDoApp, { profissoes });
  } catch {
    return nada;
  }
}

// ───────────────────────── pedaços comuns das telas ─────────────────────────

/** "Passo N de M", só para o leitor de tela. */
function leitorDoPasso(n, total) {
  return html`<p class="so-leitor" data-esp-leitor-passo>${t('leitor.passo', { n, total })}</p>`;
}

/** "Voltar" e "Continuar", fixos embaixo. No primeiro passo, só "Continuar": sair é o "Voltar ao app" do alto. */
function botoesDoPasso({ voltar, seguir, rotuloSeguir, podeSeguir = true, iconeSeguir }) {
  return html`<div class="esp-passo-acoes" data-esp-passo-acoes>
    ${voltar && voltar !== 'entrada-sair' ? ui.botao({ rotulo: t('comum.voltar'), acao: voltar, tipo: 'secundario' }) : ''}
    ${seguir ? ui.botao({ rotulo: rotuloSeguir || t('comum.continuar'), acao: seguir, icone: iconeSeguir, desligado: !podeSeguir, dados: { ...PRINCIPAL, 'esp-seguir': '' } }) : ''}
  </div>`;
}

/** Leva o foco ao título do passo (o leitor de tela lê a pergunta nova). */
function focarTitulo(ctx) {
  const titulo = ctx.raiz && ctx.raiz.querySelector('[data-esp-titulo-do-passo]');
  if (titulo && typeof titulo.focus === 'function') {
    try {
      titulo.focus({ preventScroll: false });
    } catch {
      // sem foco: segue
    }
  }
}

function tituloDoPasso(texto) {
  return html`<h2 class="esp-passo-titulo" tabindex="-1" data-esp-titulo-do-passo>${texto}</h2>`;
}

function ligarSeguir(ctx, ligado) {
  const b = ctx.raiz && ctx.raiz.querySelector('[data-esp-seguir]');
  if (b) b.disabled = !ligado;
}

const avisoDoErro = (erro) => ui.aviso(fraseDoErro(erro), { tipo: 'erro' });

/** Erro de uma ação da entrada: idade, região ou perfil que mudaram em outro aparelho desenham a entrada de novo. */
function falhouNaAcao(ctx, erro) {
  const c = erro && erro.codigo;
  if (c === 'idade' || c === 'regiao-fechada' || c === 'sem-perfil' || c === 'perfil-incompleto') {
    avisoDoErro(erro);
    ctx.atualizar();
    return;
  }
  if (c === 'comunidade-desligada' || c === 'sem-conta' || c === 'sem-servidor' || ['sessao-vencida', 'sem-token', 'token-invalido', 'sessao-revogada'].includes(c)) {
    mostrarErro(ctx, erro);
    return;
  }
  avisoDoErro(erro);
}

/** Erro ao ler o estado na entrada: os mesmos estados da casca, sem mandar de volta para a própria entrada. */
function falhouAoAbrir(ctx, erro) {
  const c = erro && erro.codigo;
  if (c === 'idade' || c === 'regiao-fechada' || c === 'sem-perfil') {
    if (erro && erro.dados && erro.dados.saiu === true) mostrarEstado(ctx, 'saiu');
    else mostrarEstado(ctx, 'erro', { erro });
    return;
  }
  mostrarErro(ctx, erro);
}

/** O espaço pode abrir aqui? (chave geral e "Mostrar" deste aparelho, como na guarda da casca) */
function podeAbrir(ctx, e) {
  const temPerfil = Boolean(e && e.perfil);
  if (!e || e.ligada === false) {
    mostrarEstado(ctx, 'desligada', { meusDados: temPerfil || porta.temPerfilNesteAparelho() });
    return false;
  }
  if (!porta.visivel() && porta.visivel({ ignorarMostrar: true })) {
    mostrarEstado(ctx, 'desligada', { mostrarDeNovo: true, meusDados: temPerfil });
    return false;
  }
  return true;
}

/** A cidade como vai ao servidor: `{ codigo?, nome, uf }`. */
function cidadeParaMandar(c) {
  if (!c || typeof c.nome !== 'string' || typeof c.uf !== 'string') return null;
  return { ...(typeof c.codigo === 'string' && c.codigo ? { codigo: c.codigo } : {}), nome: c.nome, uf: c.uf };
}

const mesmaCidade = (a, b) => Boolean(a && b) && a.uf === b.uf && String(a.nome).toLowerCase() === String(b.nome).toLowerCase();

// ───────────────────────── comunidade-entrar ─────────────────────────

/** A tela `comunidade-entrar`. */
export async function telaEntrar(ctx) {
  anotarRota(ctx.rota);
  ctx.mostrar(carregando());
  let e;
  try {
    e = await porta.estado();
  } catch (erro) {
    falhouAoAbrir(ctx, erro);
    return;
  }
  if (!podeAbrir(ctx, e)) return;
  const topo = faixas(e);
  const mostrar = (conteudo) => {
    ctx.mostrar(html`${topo}${conteudo}`);
    focarTitulo(ctx);
  };

  // 1. A idade, antes de tudo, também para quem já tem perfil (a equipe pode ter mudado a idade depois, 5.10): a casca
  // manda para cá quem tem a idade por declarar ou confirmar, e daqui só se volta ao espaço com a idade pronta.
  if (pedidoDeConfirmarIdade()) memoria.confirmandoIdade = true;
  const idade = passoDaIdade(e);
  if (idade === 'declarar') {
    if (memoria.idadeMenos) passoIdadeMenos(ctx, mostrar);
    else passoIdade(ctx, mostrar);
    return;
  }
  if (idade === 'menor') {
    if (memoria.confirmandoIdade && podeConfirmarIdade(e)) passoConfirmarIdade(ctx, mostrar, { errei: true });
    else passoMenor(ctx, mostrar, e);
    return;
  }
  if (idade === 'confirmar') {
    passoConfirmarIdade(ctx, mostrar, { errei: false });
    return;
  }
  memoria.idadeMenos = false;
  memoria.confirmandoIdade = false;

  // Quem já tem perfil (e a idade pronta) não passa pela entrada de novo.
  if (e.perfil) {
    if (e.perfil.situacao === 'saiu') {
      mostrarEstado(ctx, 'saiu');
      return;
    }
    location.replace(e.perfil.situacao === 'recusado' ? '#comunidade-eu-montar' : '#comunidade');
    return;
  }

  // Perfil apagado há pouco: espera antes de criar outro.
  if (typeof e.podeCriarPerfilEm === 'string' && e.podeCriarPerfilEm) {
    passoEspera30(ctx, mostrar, e.podeCriarPerfilEm);
    return;
  }

  // 2. A cidade (só agora, com 18+).
  const daEspera = e.regiao && e.regiao.cidade && typeof e.regiao.cidade.nome === 'string' ? e.regiao.cidade : null;
  if (!memoria.cidade && daEspera && !memoria.trocandoCidade) {
    memoria.cidade = { nome: daEspera.nome, uf: daEspera.uf, ...(daEspera.codigo ? { codigo: daEspera.codigo } : {}) };
    memoria.esperando = true;
  }
  if (!memoria.cidade) {
    passoCidade(ctx, mostrar);
    return;
  }

  // 3. A região da cidade escolhida (a consulta não grava nada).
  let r;
  try {
    r = await porta.estado({ uf: memoria.cidade.uf, cidade: memoria.cidade.nome });
  } catch (erro) {
    falhouAoAbrir(ctx, erro);
    return;
  }
  const fase = r && r.regiao ? r.regiao.fase : 'fechada';
  if (daEspera && mesmaCidade(daEspera, memoria.cidade)) memoria.esperando = true;
  if (fase === 'aberta' || r.convite === true || e.convite === true) {
    passoSoOlhar(ctx, mostrar, e);
    return;
  }
  passoFechada(ctx, mostrar);
}

function passoIdade(ctx, mostrar) {
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="idade">
    ${leitorDoPasso(1, 3)}
    <span class="esp-passo-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
    ${tituloDoPasso(t('entrar.idadeTitulo'))}
    <div data-esp-idade-caixa>${ui.campo({ tipo: 'checkbox', nome: 'tenho18', rotulo: t('entrar.idadeCaixa') })}</div>
    ${ui.botao({ rotulo: t('entrar.idadeMenos'), acao: 'idade-menos', tipo: 'texto', largo: true })}
    ${botoesDoPasso({ voltar: 'entrada-sair', seguir: 'idade-continuar', podeSeguir: false })}
  </section>`);
  const caixa = ctx.raiz.querySelector('input[name="tenho18"]');
  if (caixa) caixa.addEventListener('change', () => ligarSeguir(ctx, caixa.checked));
  ctx.acoes({
    'entrada-sair': () => {
      location.hash = '#inicio';
    },
    'idade-continuar': async () => {
      if (!caixa || !caixa.checked) return;
      try {
        await porta.declararIdade(true);
        ctx.atualizar();
      } catch (erro) {
        falhouNaAcao(ctx, erro);
      }
    },
    'idade-menos': () => {
      memoria.idadeMenos = true;
      passoIdadeMenos(ctx, mostrar);
    },
  });
}

/** O segundo toque do "Tenho menos de 18": mostra o efeito antes de gravar. */
function passoIdadeMenos(ctx, mostrar) {
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="idade-menos">
    ${leitorDoPasso(1, 3)}
    ${tituloDoPasso(t('entrar.idadeTitulo'))}
    <p data-esp-idade-efeito>${t('entrar.idadeMenosEfeito')}</p>
    <div class="esp-passo-acoes" data-esp-passo-acoes>
      ${ui.botao({ rotulo: t('comum.voltar'), acao: 'idade-menos-voltar', tipo: 'secundario' })}
      ${ui.botao({ rotulo: t('entrar.idadeMenosConfirmar'), acao: 'idade-menos-confirmar', tipo: 'perigo' })}
    </div>
  </section>`);
  ctx.acoes({
    'idade-menos-voltar': () => {
      memoria.idadeMenos = false;
      passoIdade(ctx, mostrar);
    },
    'idade-menos-confirmar': async () => {
      try {
        await porta.declararIdade(false);
        memoria.idadeMenos = false;
        memoria.cidade = null;
        ctx.atualizar();
      } catch (erro) {
        memoria.idadeMenos = false;
        falhouNaAcao(ctx, erro);
      }
    },
  });
}

/** Idade recusada: o espaço fica fechado; "Errei" só quando a marca veio do toque da própria pessoa. */
function passoMenor(ctx, mostrar, e) {
  const errei = podeConfirmarIdade(e);
  const comPerfil = Boolean(e && e.perfil);
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="menor">
    <div class="esp-estado" data-esp-estado="menor">
      <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
      ${tituloDoPasso(t('entrar.idadeFechado'))}
      <div class="esp-estado-acoes pilha">
        ${ui.botao({ rotulo: t('cabecalho.obra'), href: '#inicio', icone: 'placaDeObra', largo: true, dados: PRINCIPAL })}
        ${errei ? ui.botao({ rotulo: t('entrar.idadeErrei'), acao: 'idade-errei', tipo: 'texto', largo: true }) : ''}
        ${comPerfil ? html`${ui.botao({ rotulo: t('config.baixar'), acao: 'menor-baixar', icone: 'baixar', tipo: 'secundario', largo: true })}
          ${ui.botao({ rotulo: t('config.apagar'), acao: 'menor-apagar', icone: 'lixeira', tipo: 'texto', largo: true })}` : ''}
      </div>
    </div>
  </section>`);
  ctx.acoes({
    'idade-errei': () => {
      memoria.confirmandoIdade = true;
      passoConfirmarIdade(ctx, mostrar, { errei: true });
    },
    // Com perfil feito antes da marca de "menor": "Meus dados" continua valendo (3.14).
    'menor-baixar': () => baixarMeusDados(),
    'menor-apagar': () => apagarMeuPerfil(ctx),
  });
}

/** Confirmar a idade pelo meio confiável (nunca por um texto escrito para a equipe). */
function passoConfirmarIdade(ctx, mostrar, { errei }) {
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="confirmar-idade">
    ${leitorDoPasso(1, 3)}
    ${tituloDoPasso(t('entrar.idadeConfirmar'))}
    <p class="mudo">${t('entrar.idadeConfirmarLinha')}</p>
    <div data-esp-idade-sem-sinal hidden>${ui.nota({ tipo: 'alerta', texto: t('entrar.idadeSemSinal') })}</div>
    ${ui.botao({ rotulo: t('entrar.idadeConfirmarBotao'), acao: 'idade-provedor', icone: 'cadeado', largo: true, dados: PRINCIPAL })}
    ${ui.botao({ rotulo: t('cabecalho.obra'), href: '#inicio', icone: 'placaDeObra', tipo: errei ? 'secundario' : 'texto', largo: true })}
  </section>`);
  ctx.acoes({
    'idade-provedor': async () => {
      const semSinal = ctx.raiz.querySelector('[data-esp-idade-sem-sinal]');
      if (!provedorDeIdade) {
        if (semSinal) semSinal.hidden = false;
        return;
      }
      let sinal = null;
      try {
        sinal = await provedorDeIdade();
      } catch {
        sinal = null;
      }
      if (!sinal) {
        if (semSinal) semSinal.hidden = false;
        return;
      }
      try {
        await porta.confirmarIdade(sinal);
        memoria.confirmandoIdade = false;
        ctx.atualizar();
      } catch (erro) {
        falhouNaAcao(ctx, erro);
      }
    },
  });
}

function passoEspera30(ctx, mostrar, data) {
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="espera-30">
    <div class="esp-estado" data-esp-estado="espera-depois-de-apagar">
      <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
      ${tituloDoPasso(t('entrar.espera30', { data: ui.data(data) }))}
      <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('cabecalho.obra'), href: '#inicio', icone: 'placaDeObra', largo: true, dados: PRINCIPAL })}</div>
    </div>
  </section>`);
}

/** "Em que cidade você está?": estado em lista, cidade em lista do estado, e a sugestão do cadastro do app. */
function passoCidade(ctx, mostrar) {
  memoria.trocandoCidade = false;
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="cidade">
    ${leitorDoPasso(2, 3)}
    ${tituloDoPasso(t('entrar.regiaoPergunta'))}
    <div class="esp-sugestao" data-esp-sugestao="cidade" role="group" hidden></div>
    ${escolhaDeCidade({})}
    ${botoesDoPasso({ voltar: 'entrada-sair', seguir: 'cidade-continuar', podeSeguir: false })}
  </section>`);
  const escolha = ligarEscolhaDeCidade(ctx.raiz, { aoMudar: (c) => ligarSeguir(ctx, Boolean(c)) });
  const blocoSugestao = ctx.raiz.querySelector('[data-esp-sugestao="cidade"]');
  let sugerida = null;
  sugestaoDoApp().then((s) => {
    if (!s.cidade || !blocoSugestao || !blocoSugestao.isConnected || escolha.cidade()) return;
    sugerida = s.cidade;
    blocoSugestao.innerHTML = html`<p>${t('entrar.sugestao', { cidade: s.cidade.nome, uf: s.cidade.uf })}</p>
      <div class="lado">
        ${ui.botao({ rotulo: t('entrar.sugestaoUsar'), acao: 'sugestao-cidade-usar', tipo: 'secundario' })}
        ${ui.botao({ rotulo: t('entrar.sugestaoNao'), acao: 'sugestao-cidade-nao', tipo: 'texto' })}
      </div>`.toString();
    blocoSugestao.hidden = false;
  });
  ctx.acoes({
    'entrada-sair': () => {
      location.hash = '#inicio';
    },
    'sugestao-cidade-usar': async () => {
      if (blocoSugestao) blocoSugestao.hidden = true;
      if (!sugerida) return;
      const ok = await escolha.escolher(sugerida);
      if (!ok) ui.aviso(t('entrar.cidadeVazia'), { tipo: 'info' });
    },
    'sugestao-cidade-nao': () => {
      sugerida = null;
      if (blocoSugestao) blocoSugestao.hidden = true;
    },
    'cidade-continuar': () => {
      const c = escolha.cidade();
      if (!c) return;
      memoria.cidade = { codigo: c.codigo, nome: c.nome, uf: c.uf };
      memoria.esperando = false;
      ctx.atualizar();
    },
  });
}

/** "Ainda não abriu na sua cidade": convite (o código do link já vem no campo) ou lista de espera. */
function passoFechada(ctx, mostrar) {
  const cidade = memoria.cidade;
  const guardado = porta.conviteGuardado();
  const abrirConvite = Boolean(guardado) || memoria.convite;
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="regiao-fechada">
    ${leitorDoPasso(2, 3)}
    <span class="esp-passo-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('mapaDaCidade')}</span>
    ${tituloDoPasso(t('entrar.regiaoTitulo'))}
    <p class="mudo">${t('entrar.regiaoLinha')}</p>
    <p class="esp-cidade-atual" data-esp-cidade-atual><span>${cidade.nome}/${cidade.uf}</span>
      ${ui.botao({ rotulo: t('comum.mudar'), acao: 'trocar-cidade', tipo: 'texto' })}</p>
    ${memoria.esperando ? html`<div class="pilha" data-esp-esperando>
      ${ui.nota({ tipo: 'ok', texto: t('entrar.esperarFeito', { cidade: cidade.nome }) })}
      ${ui.botao({ rotulo: t('entrar.esperarSair'), acao: 'nao-esperar', tipo: 'texto', largo: true })}
    </div>` : ''}
    <form class="pilha esp-convite-form" data-acao="usar-convite" data-esp-convite-form${abrirConvite ? '' : cru(' hidden')} novalidate>
      ${ui.campo({ rotulo: t('entrar.codigo'), nome: 'codigo', valor: guardado || '', dica: guardado ? t('entrar.codigoPreenchido') : '', maximo: 12, completar: 'off' })}
      <p class="campo-erro" data-esp-convite-erro role="status" aria-live="polite" hidden></p>
      ${ui.botao({ rotulo: t('entrar.usarCodigo'), envia: true, largo: true, dados: PRINCIPAL })}
    </form>
    ${abrirConvite ? '' : ui.botao({ rotulo: t('entrar.tenhoConvite'), acao: 'tenho-convite', tipo: 'secundario', largo: true })}
    ${memoria.esperando ? '' : ui.botao({ rotulo: t('entrar.esperar'), acao: 'esperar', icone: 'apito', tipo: 'secundario', largo: true })}
    ${ui.botao({ rotulo: t('cabecalho.obra'), href: '#inicio', icone: 'placaDeObra', tipo: 'texto', largo: true })}
  </section>`);
  const campo = ctx.raiz.querySelector('input[name="codigo"]');
  if (campo) {
    campo.setAttribute('autocapitalize', 'none');
    campo.setAttribute('spellcheck', 'false');
    campo.addEventListener('input', () => {
      const baixo = campo.value.toLowerCase();
      if (baixo !== campo.value) campo.value = baixo;
    });
  }
  const mostrarErroDoConvite = (texto) => {
    const p = ctx.raiz.querySelector('[data-esp-convite-erro]');
    if (!p) return;
    p.textContent = texto;
    p.hidden = !texto;
    if (campo) campo.setAttribute('aria-invalid', texto ? 'true' : 'false');
  };
  ctx.acoes({
    'trocar-cidade': () => {
      memoria.cidade = null;
      memoria.esperando = false;
      memoria.trocandoCidade = true;
      passoCidade(ctx, mostrar);
    },
    'tenho-convite': () => {
      memoria.convite = true;
      const form = ctx.raiz.querySelector('[data-esp-convite-form]');
      if (form) form.hidden = false;
      const b = ctx.raiz.querySelector('[data-acao="tenho-convite"]');
      if (b) b.hidden = true;
      if (campo) campo.focus();
    },
    'usar-convite': async (_form, _evento, dados) => {
      const codigo = String((dados && dados.codigo) || '').trim().toLowerCase();
      if (!FORMATO_DO_CODIGO.test(codigo)) {
        mostrarErroDoConvite(t('entrar.conviteInvalido'));
        return;
      }
      mostrarErroDoConvite('');
      try {
        await porta.usarConvite(codigo);
        memoria.convite = false;
        ctx.atualizar();
      } catch (erro) {
        if (erro && erro.codigo === 'convite-invalido') mostrarErroDoConvite(t('entrar.conviteInvalido'));
        else falhouNaAcao(ctx, erro);
      }
    },
    esperar: async () => {
      try {
        await porta.esperar(cidadeParaMandar(cidade));
        memoria.esperando = true;
        passoFechada(ctx, mostrar);
      } catch (erro) {
        falhouNaAcao(ctx, erro);
      }
    },
    'nao-esperar': async () => {
      try {
        await porta.naoEsperar();
        memoria.esperando = false;
        ui.aviso(t('entrar.esperarSaiu'), { tipo: 'ok' });
        passoFechada(ctx, mostrar);
      } catch (erro) {
        falhouNaAcao(ctx, erro);
      }
    },
  });
}

/** "Pronto. Já dá para olhar.": cria o perfil escondido (só cidade e estado) e aceita os termos. */
function passoSoOlhar(ctx, mostrar, e) {
  mostrar(html`<section class="esp-tela esp-passo pilha" data-esp-tela="entrar" data-esp-passo="so-olhar">
    ${leitorDoPasso(3, 3)}
    <span class="esp-passo-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
    ${tituloDoPasso(t('entrar.soOlharTitulo'))}
    <p>${t('entrar.soOlharTermos')}</p>
    ${ui.botao({ rotulo: t('entrar.lerTermos'), acao: 'ler-termos', tipo: 'texto', largo: true })}
    ${ui.botao({ rotulo: t('entrar.montarAgora'), acao: 'montar-agora', tipo: 'secundario', largo: true })}
    ${botoesDoPasso({ voltar: 'so-olhar-voltar', seguir: 'comecar-a-olhar', rotuloSeguir: t('entrar.comecarAOlhar') })}
  </section>`);
  const criar = async () => {
    const versoes = e.versoes || {};
    const aceites = e.aceites || {};
    if (Number.isInteger(versoes.termos) && aceites.termos !== versoes.termos) await porta.aceitar({ termos: versoes.termos });
    await porta.soOlhar(cidadeParaMandar(memoria.cidade));
    memoria.cidade = null;
    memoria.esperando = false;
  };
  ctx.acoes({
    'ler-termos': () => abrirTermos(),
    'so-olhar-voltar': () => {
      memoria.cidade = null;
      memoria.esperando = false;
      memoria.trocandoCidade = true;
      passoCidade(ctx, mostrar);
    },
    'comecar-a-olhar': async () => {
      try {
        await criar();
        location.replace('#comunidade');
      } catch (erro) {
        falhouNaAcao(ctx, erro);
      }
    },
    'montar-agora': async () => {
      try {
        await criar();
        location.hash = '#comunidade-eu-montar';
      } catch (erro) {
        falhouNaAcao(ctx, erro);
      }
    },
  });
}

// ───────────────────────── comunidade-eu-montar ─────────────────────────

const PASSOS_DE_MONTAR = Object.freeze(['diretrizes', 'apelido', 'foto', 'oficio', 'oQueFaz', 'ofereco', 'revisar']);
/** Os passos que ficam para depois (Editar perfil) ao montar o perfil pela primeira vez. */
const PASSOS_PARA_DEPOIS = Object.freeze(['oQueFaz', 'ofereco']);

const MOTIVOS_DO_APELIDO = Object.freeze({
  tamanho: 'entrar.apelidoTamanho',
  caracteres: 'entrar.apelidoCaracteres',
  numeros: 'entrar.apelidoNumeros',
  contato: 'entrar.apelidoContato',
  reservado: 'entrar.apelidoReservado',
});

/** O nome de um ofício para a tela. */
function nomeDoOficio(id, profissoes) {
  if (id === OFICIO_OUTRO) return t('entrar.semOficio');
  const p = profissoes && Array.isArray(profissoes.profissoes) ? profissoes.profissoes.find((x) => x.id === id) : null;
  return p ? p.nome : id;
}

/** A tela `comunidade-eu-montar`. */
export async function telaMontar(ctx) {
  anotarRota(ctx.rota);
  ctx.mostrar(carregando());
  let e;
  try {
    e = await porta.estado();
  } catch (erro) {
    falhouAoAbrir(ctx, erro);
    return;
  }
  if (!podeAbrir(ctx, e)) return;
  const p = e.perfil;
  if (!p || passoDaIdade(e) !== 'pronto') {
    location.replace('#comunidade-entrar');
    return;
  }
  if (p.situacao === 'saiu') {
    mostrarEstado(ctx, 'saiu');
    return;
  }
  let modo;
  if (p.soOlhar === true) modo = 'montar';
  else if (p.situacao === 'recusado') modo = 'mudar';
  else {
    location.replace('#comunidade-eu');
    return;
  }

  let meu;
  let listas;
  let profissoes;
  try {
    [meu, listas, profissoes] = await Promise.all([porta.meuPerfil(), carregarListas(), carregarProfissoes()]);
  } catch (erro) {
    falhouAoAbrir(ctx, erro);
    return;
  }
  const perfil = (meu && meu.perfil) || {};
  const reservadas = listas && Array.isArray(listas.palavrasReservadas) ? listas.palavrasReservadas : [];
  if (!rascunho) {
    rascunho = rascunhoNovo();
    if (modo === 'mudar') {
      Object.assign(rascunho, {
        apelido: typeof perfil.apelido === 'string' ? perfil.apelido : '',
        foto: typeof perfil.foto === 'string' ? perfil.foto : null,
        oficios: Array.isArray(perfil.oficios) ? perfil.oficios.slice(0, MAXIMO_DE_OFICIOS) : [],
        oQueFaz: typeof perfil.oQueFaz === 'string' ? perfil.oQueFaz : '',
        ofereceServico: perfil.ofereceServico === true,
      });
    }
  }
  const r = rascunho;
  const versoes = e.versoes || {};
  const aceites = e.aceites || {};
  const precisaDiretrizes = !(Number.isInteger(versoes.diretrizes) && aceites.diretrizes === versoes.diretrizes);
  // Interage leve (19/12/2026): montar o perfil ficou curto (diretrizes, apelido, foto, ofício e pronto). "O que você
  // faz" e "Ofereço serviço" ficam para "Editar perfil"; só voltam aqui quando a pessoa conserta um perfil recusado.
  const passos = PASSOS_DE_MONTAR.filter((nome) => (nome !== 'diretrizes' || precisaDiretrizes)
    && (modo === 'mudar' || !PASSOS_PARA_DEPOIS.includes(nome)));
  const topo = faixas(e);
  let i = 0;
  let urlDaPrevia = null;
  const soltarPrevia = () => {
    if (urlDaPrevia) URL.revokeObjectURL(urlDaPrevia);
    urlDaPrevia = null;
  };
  ctx.aoSair(soltarPrevia);

  const mostrar = (nome, corpo, botoes) => {
    ctx.mostrar(html`${topo}<section class="esp-tela esp-passo pilha" data-esp-tela="montar" data-esp-passo="${nome}">
      ${leitorDoPasso(i + 1, passos.length)}
      ${corpo}
      ${botoes}
    </section>`);
    focarTitulo(ctx);
  };
  const ir = (nome) => {
    const n = passos.indexOf(nome);
    if (n >= 0) i = n;
    desenhar();
  };
  const seguir = () => {
    i = Math.min(passos.length - 1, i + 1);
    desenhar();
  };
  const voltar = () => {
    if (i === 0) {
      voltarNoEspaco();
      return;
    }
    i -= 1;
    desenhar();
  };

  async function previaDaFoto() {
    soltarPrevia();
    if (r.fotoBlob) {
      urlDaPrevia = URL.createObjectURL(r.fotoBlob);
      return urlDaPrevia;
    }
    if (r.foto) {
      try {
        return await porta.urlDaFoto(r.foto, 'mini');
      } catch {
        return null;
      }
    }
    return null;
  }

  function avatarDaInicial(texto) {
    const letra = (String(texto || '').trim()[0] || '').toUpperCase();
    return html`<span class="esp-avatar esp-avatar-grande" aria-hidden="true">${iconeDoEspaco('retratoDeCapacete')}${letra ? html`<span class="esp-avatar-letra">${letra}</span>` : ''}</span>`;
  }

  // ───── cada passo ─────

  function passoDiretrizes() {
    mostrar('diretrizes', html`${tituloDoPasso(t('entrar.diretrizesTitulo'))}${diretrizesCurtas({ deLado: true })}`,
      botoesDoPasso({ voltar: 'montar-voltar', seguir: 'diretrizes-aceitar', rotuloSeguir: t('entrar.diretrizesFim') }));
    ctx.acoes({
      ...acoesDasDiretrizes(),
      'diretrizes-aceitar': async () => {
        const o = { diretrizes: versoes.diretrizes };
        if (Number.isInteger(versoes.termos) && aceites.termos !== versoes.termos) o.termos = versoes.termos;
        try {
          await porta.aceitar(o);
          aceites.diretrizes = versoes.diretrizes;
          if (o.termos) aceites.termos = o.termos;
          seguir();
        } catch (erro) {
          falhouNaAcao(ctx, erro);
        }
      },
    });
  }

  function passoApelido() {
    const sugestoes = Array.isArray(r.emUso) ? r.emUso.filter((s) => typeof s === 'string').slice(0, 3) : [];
    mostrar('apelido', html`${tituloDoPasso(t('entrar.perfilTitulo'))}
      <p class="mudo">${t('entrar.perfilLinha')}</p>
      ${ui.campo({ rotulo: t('entrar.apelido'), nome: 'apelido', valor: r.apelido, dica: t('entrar.apelidoAjuda'), maximo: 40, completar: 'nickname' })}
      <p class="campo-erro" data-esp-apelido-erro role="status" aria-live="polite" hidden></p>
      ${sugestoes.length ? html`<div class="pilha" data-esp-apelido-sugestoes>
        <p>${t('entrar.apelidoEmUso')}</p>
        <ul class="esp-chips" role="list">${sugestoes.map((s) => html`<li>${ui.botao({ rotulo: s, acao: 'usar-apelido', tipo: 'secundario', dados: { apelido: s } })}</li>`)}</ul>
      </div>` : ''}`,
    botoesDoPasso({ voltar: 'montar-voltar', seguir: 'apelido-seguir', podeSeguir: false }));
    const campo = ctx.raiz.querySelector('input[name="apelido"]');
    const erro = ctx.raiz.querySelector('[data-esp-apelido-erro]');
    const conferir = (mostrarMotivo) => {
      const valor = campo ? campo.value : '';
      const v = validarApelido(valor, { reservadas });
      let motivo = v.ok ? null : v.motivo;
      let frase = motivo ? t(MOTIVOS_DO_APELIDO[motivo] || 'entrar.apelidoCaracteres') : '';
      // A conferência automática (a mesma da publicação): passou aqui, o perfil vale na hora.
      const achado = motivo ? null : checarTexto(valor, { onde: 'apelido' })[0];
      if (achado) {
        motivo = achado.motivo;
        frase = fraseDaRecusa(motivo);
      }
      if (!motivo && r.motivoDoApelido && r.apelido === valor) {
        motivo = r.motivoDoApelido;
        frase = r.fraseDoApelido || t(MOTIVOS_DO_APELIDO[motivo] || 'entrar.apelidoCaracteres');
      }
      const texto = motivo && valor.trim() && mostrarMotivo ? frase : '';
      if (erro) {
        erro.textContent = texto;
        erro.hidden = !texto;
      }
      if (campo) campo.setAttribute('aria-invalid', motivo && valor.trim() ? 'true' : 'false');
      ligarSeguir(ctx, !motivo);
      return !motivo;
    };
    if (campo) {
      campo.addEventListener('input', () => {
        r.motivoDoApelido = null;
        r.fraseDoApelido = null;
        conferir(campo.value.trim().length >= 3);
      });
      campo.addEventListener('blur', () => conferir(true));
    }
    conferir(Boolean(r.apelido) || Boolean(r.motivoDoApelido));
    ctx.acoes({
      'usar-apelido': (el) => {
        if (!campo) return;
        campo.value = el.dataset.apelido || '';
        r.motivoDoApelido = null;
        conferir(true);
      },
      'apelido-seguir': () => {
        if (!campo || !conferir(true)) return;
        r.apelido = campo.value.trim();
        r.emUso = null;
        seguir();
      },
    });
  }

  async function passoFoto() {
    const previa = await previaDaFoto();
    if (passos[i] !== 'foto') return;
    mostrar('foto', html`${tituloDoPasso(t('entrar.foto'))}
      <div class="esp-foto-previa" data-esp-foto-previa="${previa ? 'foto' : 'inicial'}">
        ${previa ? html`<img class="esp-foto-redonda" src="${previa}" alt="${t('entrar.foto')}">` : avatarDaInicial(r.apelido)}
      </div>
      <p class="mudo" data-esp-foto-enviando role="status" hidden>${t('estado.carregando')}</p>
      <div class="pilha">
        ${ui.botao({ rotulo: t('entrar.fotoTirar'), acao: 'foto-tirar', icone: 'camera', tipo: 'secundario', largo: true })}
        ${ui.botao({ rotulo: t('entrar.fotoEscolher'), acao: 'foto-escolher', icone: 'baixar', tipo: 'secundario', largo: true })}
        ${ui.botao({ rotulo: t('entrar.fotoSem'), acao: 'foto-sem', tipo: 'texto', largo: true })}
      </div>`,
    botoesDoPasso({ voltar: 'montar-voltar', seguir: 'foto-seguir' }));
    const pegar = async (camera) => {
      const arquivo = await ui.escolherArquivo({ aceita: 'image/*', camera });
      if (!arquivo) return;
      let pronta = null;
      try {
        pronta = await abrirEditor(arquivo, { uso: 'perfil', redondo: true });
      } catch {
        pronta = null;
      }
      if (!pronta || !(pronta.grande instanceof Blob) || !(pronta.mini instanceof Blob)) return;
      const enviando = ctx.raiz.querySelector('[data-esp-foto-enviando]');
      if (enviando) enviando.hidden = false;
      try {
        const id = await porta.enviarFoto({ uso: 'perfil', grande: pronta.grande, mini: pronta.mini, largura: pronta.largura, altura: pronta.altura });
        r.foto = id;
        r.fotoBlob = pronta.mini;
        passoFoto();
      } catch (erro) {
        if (enviando) enviando.hidden = true;
        falhouNaAcao(ctx, erro);
      }
    };
    ctx.acoes({
      'foto-tirar': () => pegar(true),
      'foto-escolher': () => pegar(false),
      'foto-sem': () => {
        r.foto = null;
        r.fotoBlob = null;
        soltarPrevia();
        seguir();
      },
      'foto-seguir': () => seguir(),
    });
  }

  function passoOficio() {
    const lidas = profissoes && Array.isArray(profissoes.profissoes) ? profissoes.profissoes.filter((x) => x && typeof x.id === 'string' && typeof x.nome === 'string') : [];
    // A lista abre com os ofícios mais comuns da obra (a ordem vem do arquivo de listas); o resto fica em "Ver todos".
    // Sem a ordem (lista não lida), abre com os 12 primeiros, como antes.
    const { comuns, resto } = oficiosComunsPrimeiro(lidas, listas && listas.oficiosComuns);
    const todas = [...comuns, ...resto];
    let verTodos = false;
    mostrar('oficio', html`${tituloDoPasso(t('entrar.oficio'))}
      <p class="mudo">${t('entrar.oficioAjuda')}</p>
      <div class="esp-sugestao" data-esp-sugestao="oficio" role="group" hidden></div>
      ${todas.length ? ui.campo({ rotulo: t('entrar.oficioBuscar'), nome: 'busca-oficio', completar: 'off' }) : html`<p class="mudo">${t('erro.sem-rede')}</p>`}
      <ul class="esp-chips esp-oficios" role="list" data-esp-oficios></ul>
      <div data-esp-oficios-ver-todos hidden>${ui.botao({ rotulo: t('entrar.oficioVerTodos'), acao: 'oficios-ver-todos', tipo: 'texto' })}</div>
      <ul class="esp-chips" role="list"><li><button class="esp-chip" type="button" data-acao="trocar-oficio" data-id="${OFICIO_OUTRO}" data-esp-oficio="${OFICIO_OUTRO}" aria-pressed="${r.oficios.includes(OFICIO_OUTRO) ? 'true' : 'false'}">${t('entrar.semOficio')}</button></li></ul>
      <p class="campo-erro" data-esp-oficio-erro role="status" aria-live="polite" hidden></p>`,
    botoesDoPasso({ voltar: 'montar-voltar', seguir: 'oficio-seguir', podeSeguir: r.oficios.length > 0 }));
    const lista = ctx.raiz.querySelector('[data-esp-oficios]');
    const busca = ctx.raiz.querySelector('input[name="busca-oficio"]');
    const erro = ctx.raiz.querySelector('[data-esp-oficio-erro]');
    const outro = ctx.raiz.querySelector(`[data-esp-oficio="${OFICIO_OUTRO}"]`);
    const caixaVerTodos = ctx.raiz.querySelector('[data-esp-oficios-ver-todos]');
    const semAcento = (s) => String(s || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().trim();
    const desenharLista = () => {
      if (!lista) return;
      // A busca da lista grande (js/nucleo/profissoes.js): 2 letras, pelo começo do nome e dos outros jeitos de dizer,
      // sem acento. Com menos, abre com os mais comuns (e "Ver todos").
      const escrito = busca ? busca.value : '';
      const termo = semAcento(escrito).length >= MINIMO_DA_BUSCA ? semAcento(escrito) : '';
      const escolhidas = todas.filter((x) => r.oficios.includes(x.id));
      const achadas = termo
        ? buscarProfissoes(escrito, todas, { maximo: 40 }).filter((x) => !r.oficios.includes(x.id))
        : todas.filter((x) => !r.oficios.includes(x.id));
      let mostradas;
      if (termo) mostradas = achadas.slice(0, 30);
      else if (verTodos) mostradas = achadas;
      else if (comuns.length) mostradas = achadas.filter((x) => comuns.includes(x));
      else mostradas = achadas.slice(0, 12);
      if (caixaVerTodos) caixaVerTodos.hidden = Boolean(termo) || verTodos || mostradas.length >= achadas.length;
      lista.innerHTML = [...escolhidas, ...mostradas]
        .map((x) => html`<li><button class="esp-chip" type="button" data-acao="trocar-oficio" data-id="${x.id}" data-esp-oficio="${x.id}" aria-pressed="${r.oficios.includes(x.id) ? 'true' : 'false'}">${x.nome}</button></li>`.toString())
        .join('');
      if (outro) outro.setAttribute('aria-pressed', r.oficios.includes(OFICIO_OUTRO) ? 'true' : 'false');
      ligarSeguir(ctx, r.oficios.length > 0);
    };
    const dizer = (texto) => {
      if (!erro) return;
      erro.textContent = texto;
      erro.hidden = !texto;
    };
    if (busca) busca.addEventListener('input', desenharLista);
    desenharLista();
    const blocoSugestao = ctx.raiz.querySelector('[data-esp-sugestao="oficio"]');
    let sugeridos = [];
    if (!r.oficios.length) {
      sugestaoDoApp().then((s) => {
        const validos = s.oficios.filter((id) => todas.some((x) => x.id === id));
        if (!validos.length || !blocoSugestao || !blocoSugestao.isConnected || r.oficios.length) return;
        sugeridos = validos;
        blocoSugestao.innerHTML = html`<p>${t('entrar.oficioSugestao', { oficio: validos.map((id) => nomeDoOficio(id, profissoes)).join(', ') })}</p>
          <div class="lado">
            ${ui.botao({ rotulo: t('entrar.sugestaoUsar'), acao: 'sugestao-oficio-usar', tipo: 'secundario' })}
            ${ui.botao({ rotulo: t('entrar.sugestaoNao'), acao: 'sugestao-oficio-nao', tipo: 'texto' })}
          </div>`.toString();
        blocoSugestao.hidden = false;
      });
    }
    ctx.acoes({
      'trocar-oficio': (el) => {
        const id = el.dataset.id;
        dizer('');
        if (r.oficios.includes(id)) r.oficios = r.oficios.filter((x) => x !== id);
        else if (id === OFICIO_OUTRO) r.oficios = [OFICIO_OUTRO];
        else {
          const sem = r.oficios.filter((x) => x !== OFICIO_OUTRO);
          if (sem.length >= MAXIMO_DE_OFICIOS) {
            dizer(t('entrar.oficioAjuda'));
            return;
          }
          r.oficios = [...sem, id];
        }
        if (r.oficios.includes(OFICIO_OUTRO)) r.ofereceServico = false;
        desenharLista();
        // O botão tocado foi desenhado de novo: o foco volta para ele (no lugar novo).
        const mesmo = ctx.raiz.querySelector(`[data-esp-oficio="${id}"]`);
        if (mesmo) mesmo.focus();
      },
      'oficios-ver-todos': () => {
        const antes = lista ? lista.querySelectorAll('[data-acao="trocar-oficio"]').length : 0;
        verTodos = true;
        desenharLista();
        // O foco vai para o primeiro ofício que apareceu agora.
        const novo = lista ? lista.querySelectorAll('[data-acao="trocar-oficio"]')[antes] : null;
        if (novo) novo.focus();
      },
      'sugestao-oficio-usar': () => {
        if (blocoSugestao) blocoSugestao.hidden = true;
        r.oficios = sugeridos.slice(0, MAXIMO_DE_OFICIOS);
        desenharLista();
      },
      'sugestao-oficio-nao': () => {
        sugeridos = [];
        if (blocoSugestao) blocoSugestao.hidden = true;
      },
      'oficio-seguir': () => {
        if (!r.oficios.length) {
          dizer(t('entrar.oficioFalta'));
          return;
        }
        seguir();
      },
    });
  }

  function passoOQueFaz() {
    mostrar('oQueFaz', html`${tituloDoPasso(t('entrar.oQueFaz'))}
      <p class="mudo">${t('entrar.oQueFazAjuda')}</p>
      ${campoComVoz({ rotulo: t('entrar.oQueFaz'), nome: 'oQueFaz', tipo: 'textarea', linhas: 4, maximo: MAXIMO_DO_QUE_FAZ, valor: r.oQueFaz })}
      <p class="campo-erro" data-esp-oquefaz-erro role="status" aria-live="polite" hidden></p>
      <ul class="esp-trechos" role="list" data-esp-trechos="oquefaz" hidden></ul>`,
    botoesDoPasso({ voltar: 'montar-voltar', seguir: 'oquefaz-seguir' }));
    const campo = ctx.raiz.querySelector('textarea[name="oQueFaz"]');
    const erro = ctx.raiz.querySelector('[data-esp-oquefaz-erro]');
    const trechos = ctx.raiz.querySelector('[data-esp-trechos="oquefaz"]');
    // A conferência automática (a mesma da publicação), enquanto escreve: uma frase do que tirar e o trecho marcado.
    // O que o servidor recusou volta para cá com a frase dele, até a pessoa mexer no texto.
    const conferir = () => {
      const valor = campo ? campo.value : '';
      let marcas = checarTexto(valor, { onde: 'perfil' });
      let texto = marcas.length ? fraseDaRecusa(marcas[0].motivo) : '';
      const recusa = r.recusaDoQueFaz;
      if (!texto && recusa && recusa.valor === valor) {
        texto = recusa.frase;
        marcas = recusa.marcas;
      }
      const motivo = Boolean(texto);
      if (erro) {
        erro.textContent = texto;
        erro.hidden = !texto;
      }
      mostrarTrechos(trechos, marcas.filter((m) => m && m.trecho));
      if (campo) campo.setAttribute('aria-invalid', motivo ? 'true' : 'false');
      ligarSeguir(ctx, !motivo);
      return !motivo;
    };
    if (campo) {
      campo.addEventListener('input', () => {
        if (r.recusaDoQueFaz && r.recusaDoQueFaz.valor !== campo.value) r.recusaDoQueFaz = null;
        conferir();
      });
    }
    conferir();
    ctx.acoes({
      'oquefaz-seguir': () => {
        if (!conferir()) return;
        r.oQueFaz = campo ? campo.value.trim().slice(0, MAXIMO_DO_QUE_FAZ) : '';
        seguir();
      },
    });
  }

  function passoOfereco() {
    const soOutro = r.oficios.length === 1 && r.oficios[0] === OFICIO_OUTRO;
    if (soOutro) r.ofereceServico = false;
    mostrar('ofereco', html`${tituloDoPasso(t('entrar.ofereco'))}
      <p class="mudo">${t('entrar.oferecoLinha')}</p>
      <fieldset class="esp-escolha" data-esp-ofereco>
        <legend class="so-leitor">${t('entrar.ofereco')}</legend>
        <label class="campo campo-marca esp-radio"><input type="radio" name="ofereco" value="sim"${r.ofereceServico ? cru(' checked') : ''}${soOutro ? cru(' disabled') : ''}><span>${t('comum.sim')}</span></label>
        <label class="campo campo-marca esp-radio"><input type="radio" name="ofereco" value="nao"${r.ofereceServico ? '' : cru(' checked')}><span>${t('comum.nao')}</span></label>
      </fieldset>
      ${soOutro ? html`<p class="mudo" data-esp-ofereco-sem-oficio>${t('entrar.oferecoSemOficio')}</p>` : ''}`,
    botoesDoPasso({ voltar: 'montar-voltar', seguir: 'ofereco-seguir' }));
    ctx.acoes({
      'ofereco-seguir': () => {
        const marcado = ctx.raiz.querySelector('input[name="ofereco"]:checked');
        r.ofereceServico = !soOutro && Boolean(marcado) && marcado.value === 'sim';
        seguir();
      },
    });
  }

  async function passoRevisar() {
    const previa = await previaDaFoto();
    if (passos[i] !== 'revisar') return;
    const cidade = perfil.cidade && perfil.cidade.nome ? `${perfil.cidade.nome}/${perfil.cidade.uf}` : '';
    const oficios = r.oficios.map((id) => nomeDoOficio(id, profissoes)).join(', ');
    mostrar('revisar', html`${tituloDoPasso(t('entrar.revisarTitulo'))}
      <article class="cartao esp-perfil-previa" data-esp-perfil-previa aria-labelledby="esp-previa-apelido">
        <div class="esp-perfil-previa-topo">
          ${previa ? html`<img class="esp-foto-redonda" src="${previa}" alt="${t('entrar.foto')}">` : avatarDaInicial(r.apelido)}
          <div>
            <h3 id="esp-previa-apelido" data-esp-previa-apelido>${r.apelido}</h3>
            ${oficios ? html`<p class="mudo" data-esp-previa-oficios>${oficios}</p>` : ''}
            ${cidade ? html`<p class="mudo" data-esp-previa-cidade>${cidade}</p>` : ''}
          </div>
        </div>
        ${r.oQueFaz ? html`<p data-esp-previa-oquefaz>${r.oQueFaz}</p>` : ''}
        ${r.ofereceServico ? html`<p>${ui.selo('confirmado', t('entrar.ofereco'))}</p>` : ''}
      </article>
      <p class="mudo esp-numero">${ui.icone('cadeado')}<span>${t('entrar.revisarNumero')}</span></p>`,
    botoesDoPasso({ voltar: 'montar-voltar', seguir: 'enviar-perfil', rotuloSeguir: t('entrar.enviar') }));
    ctx.acoes({
      'enviar-perfil': async () => {
        const d = { apelido: r.apelido, foto: r.foto || null, oficios: r.oficios.slice(), oQueFaz: r.oQueFaz || '', ofereceServico: r.ofereceServico === true };
        try {
          if (modo === 'mudar') await porta.mudarPerfil(d);
          else await porta.montarPerfil(d);
        } catch (erro) {
          voltouComErro(erro);
          return;
        }
        rascunho = null;
        soltarPrevia();
        passoPronto();
      },
    });
  }

  /** O servidor recusou o perfil: volta ao passo do campo, com a frase dele. */
  function voltouComErro(erro) {
    const c = erro && erro.codigo;
    const d = (erro && erro.dados) || {};
    if (c === 'apelido-em-uso') {
      r.emUso = Array.isArray(d.sugestoes) ? d.sugestoes : [];
      ir('apelido');
      return;
    }
    if (c === 'apelido-reservado') {
      r.motivoDoApelido = 'reservado';
      ir('apelido');
      return;
    }
    if (c === 'imagem-invalida') {
      r.foto = null;
      r.fotoBlob = null;
      avisoDoErro(erro);
      ir('foto');
      return;
    }
    const motivo = motivoDaRecusa(erro);
    if (motivo && motivo !== 'foto' && motivo !== 'longo') {
      // A conferência automática do servidor recusou: volta ao campo, com uma frase só e o trecho marcado; o que a
      // pessoa escreveu fica.
      const lista = Array.isArray(d.campos) ? d.campos.filter((x) => x && typeof x === 'object') : [];
      const frase = motivo === 'geral' ? t('checagem.perfil') : fraseDaRecusa(motivo);
      if (lista.some((x) => x.campo === 'apelido')) {
        r.motivoDoApelido = motivo;
        r.fraseDoApelido = frase;
        ir('apelido');
        return;
      }
      const valor = r.oQueFaz || '';
      const marcas = lista.filter((x) => (!x.campo || x.campo === 'oQueFaz') && typeof x.trecho === 'string' && valor.includes(x.trecho))
        .map((x) => ({ trecho: x.trecho, motivo: x.motivo === 'contato' ? 'contato' : (x.motivo || motivo) }));
      r.recusaDoQueFaz = { valor, frase, marcas };
      ir('oQueFaz');
      return;
    }
    if (c === 'campo-invalido' || c === 'texto-recusado') {
      const campos = Array.isArray(d.campos) ? d.campos.map((x) => x && x.campo) : [];
      avisoDoErro(erro);
      if (campos.includes('apelido')) ir('apelido');
      else if (campos.includes('oficios') || campos.includes('ofereceServico')) ir('oficio');
      else if (campos.includes('oQueFaz')) ir('oQueFaz');
      return;
    }
    falhouNaAcao(ctx, erro);
  }

  function passoPronto() {
    ctx.mostrar(html`${topo}<section class="esp-tela esp-passo pilha" data-esp-tela="montar" data-esp-passo="pronto">
      <div class="esp-estado" data-esp-estado="perfil-pronto">
        <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('retratoDeCapacete')}</span>
        ${tituloDoPasso(t('entrar.prontoTitulo'))}
        <p>${t('entrar.prontoLinha')}</p>
        <p class="mudo">${t('entrar.prontoComentar')}</p>
        <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('comum.continuar'), acao: 'montar-pronto', largo: true, dados: PRINCIPAL })}</div>
      </div>
    </section>`);
    focarTitulo(ctx);
    ctx.acoes({
      'montar-pronto': () => location.replace(`#${destinoDepoisDeMontar()}`),
    });
  }

  function desenhar() {
    const nome = passos[i];
    if (nome === 'diretrizes') passoDiretrizes();
    else if (nome === 'apelido') passoApelido();
    else if (nome === 'foto') passoFoto();
    else if (nome === 'oficio') passoOficio();
    else if (nome === 'oQueFaz') passoOQueFaz();
    else if (nome === 'ofereco') passoOfereco();
    else passoRevisar();
  }

  ctx.acoes({ 'montar-voltar': () => voltar() });
  desenhar();
}

// ───────────────────────── comunidade-convite-<codigo> ─────────────────────────

/**
 * A rota do link de convite: não é tela. Guarda o código no aparelho (a porta decide se o espaço está visível) e troca
 * o endereço para `#inicio`, sem mostrar nada do espaço.
 */
export function telaConvite(ctx, codigo) {
  try {
    porta.guardarConviteDoLink(String(codigo || ''));
  } catch {
    // código ruim ou aparelho sem guarda: o link só não vale
  }
  location.replace('#inicio');
  return html`<div data-esp-convite-guardado aria-hidden="true"></div>`;
}
