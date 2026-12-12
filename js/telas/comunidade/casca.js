// Comunidade: a casca do espaço (desenho, seções 2.3, 2.4 e 3.1). O cabeçalho próprio (símbolo e nome nas telas
// principais, "Voltar" e título nas de dentro; à direita os avisos do espaço e "Voltar ao app", em toda tela), a barra
// de baixo própria (5 botões iguais), os estados de toda tela (desligada, sem servidor, sem conta, sessão vencida, erro,
// saiu, suspenso, carregando, sem internet) e a guarda de cada rota (idade, região e perfil vão para a entrada).
// Nada daqui lê ou grava a obra: tudo passa pela porta (js/servicos/comunidade.js).

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { NOME_DO_ESPACO, PALAVRA_DO_ESPACO } from '../../nucleo/comunidade-nome.js';
import { passoDaEntrada, passoDaIdade, podeConfirmarIdade } from '../../nucleo/comunidade-entrada.js';
import { t, temTexto } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { baixarMeusDados, apagarMeuPerfil } from './config.js';

const { html, cru } = ui;

// ───────────────────────── o "Voltar" de dentro do espaço ─────────────────────────

// As rotas do espaço por onde a pessoa passou desde que entrou (o "Voltar" do cabeçalho volta uma tela dentro do
// espaço; sem tela antes, vai para o início do espaço). Começa de novo a cada entrada pelo botão da tela inicial.
const pilha = [];

/** Anota a rota do espaço que abriu (a guarda chama a cada tela). */
export function anotarRota(rota) {
  if (typeof rota !== 'string' || !rota.startsWith('comunidade')) return;
  if (pilha.length > 1 && pilha[pilha.length - 2] === rota) pilha.pop();
  else if (pilha[pilha.length - 1] !== rota) pilha.push(rota);
  if (pilha.length > 50) pilha.splice(0, pilha.length - 50);
}

/** Esquece as telas anteriores (entrada nova pelo botão da tela inicial). */
export function comecarPilha() {
  pilha.length = 0;
}

/** O "Voltar" de dentro do espaço: uma tela para trás; sem tela antes, o início do espaço. */
export function voltarNoEspaco() {
  if (pilha.length > 1) {
    history.back();
    return;
  }
  pilha.length = 0;
  location.hash = '#comunidade';
}

// ───────────────────────── cabeçalho ─────────────────────────

function botaoDosAvisos() {
  const novidade = porta.temNovidade();
  return html`<a class="botao-icone esp-cab-avisos" href="#comunidade-avisos" data-esp-avisos aria-label="${novidade ? t('cabecalho.avisosNovos') : t('cabecalho.avisos')}" title="${t('cabecalho.avisos')}">${iconeDoEspaco('apito')}<span class="esp-pontinho" data-esp-pontinho${novidade ? '' : cru(' hidden')}></span></a>`;
}

/** "Voltar ao app": em toda tela do espaço, no mesmo lugar, sempre com o texto (nunca só o ícone). */
export function botaoVoltarAObra(classe = 'esp-cab-obra') {
  return html`<a class="${classe}" href="#inicio" data-esp-obra>${ui.icone('placaDeObra')}<span>${t('cabecalho.obra')}</span></a>`;
}

/**
 * O `cabecalho` das rotas do espaço (o app desenha em #topo, como faz com a tela inicial).
 * @param {{principal?: boolean, titulo?: string, semAvisos?: boolean, voltarPara?: string, curto?: string}} [o] principal: Início,
 *   Procurar, Conversas e Perfil (símbolo e nome do espaço); senão "Voltar" e o título da tela (que a tela pode trocar
 *   com ctx.titulo). semAvisos: sem o botão dos avisos (a entrada, antes de existir perfil). voltarPara: a rota do
 *   "Voltar" do cabeçalho (a entrada volta para a obra; as outras voltam uma tela dentro do espaço). curto: o título
 *   que os olhos veem nas telas de dentro cujo título repete o nome do espaço ("Configurações"); o leitor de tela
 *   continua lendo o título inteiro
 */
export function cabecalhoDoEspaco({ principal = false, titulo = '', semAvisos = false, voltarPara = '', curto = '', semVoltar = false } = {}) {
  return () => {
    const tituloDeDentro = curto && curto !== titulo
      ? html`<span aria-hidden="true">${curto}</span><span class="so-leitor">${titulo}</span>`
      : titulo;
    const esquerda = principal
      ? html`<span class="esp-cab-simbolo azulejo g-comunidade">${iconeDoEspaco('capacetesConversando')}</span>
        <h1 class="esp-cab-titulo esp-cab-nome"><span class="esp-nome-longo">${NOME_DO_ESPACO}</span><span class="esp-nome-curto" aria-hidden="true">${PALAVRA_DO_ESPACO}</span></h1>`
      // semVoltar: a entrada (o "Voltar ao app" ao lado já leva de volta; um controle só, revisão 3, achado 22).
      : html`${semVoltar ? '' : ui.botaoIcone({ rotulo: t('comum.voltar'), icone: 'voltar', acao: 'comunidade-voltar' })}
        <h1 class="topo-titulo esp-cab-titulo">${tituloDeDentro}</h1>`;
    return {
      html: html`<div class="esp-cab${principal ? ' esp-cab-principal' : ''}${!principal && semVoltar ? ' esp-cab-sem-voltar' : ''}" data-espaco-cab>
        <div class="esp-cab-linha">
          <div class="esp-cab-esquerda">${esquerda}</div>
          <div class="esp-cab-lado">${semAvisos ? '' : botaoDosAvisos()}${botaoVoltarAObra()}</div>
        </div>
      </div>`,
      acoes: {
        'comunidade-voltar': () => {
          if (voltarPara) location.hash = `#${voltarPara}`;
          else voltarNoEspaco();
        },
      },
    };
  };
}

/** Acende ou apaga o pontinho dos avisos no cabeçalho (o leitor de tela diz "tem avisos novos"). */
export function marcarAvisos(novos) {
  const el = document.querySelector('#topo [data-esp-avisos]');
  if (!el) return;
  const ponto = el.querySelector('[data-esp-pontinho]');
  if (ponto) ponto.hidden = !novos;
  el.setAttribute('aria-label', novos ? t('cabecalho.avisosNovos') : t('cabecalho.avisos'));
}

/** Esconde o botão dos avisos (estados em que o espaço não abre: desligada, sem servidor, sem conta). */
function esconderAvisos() {
  const el = document.querySelector('#topo [data-esp-avisos]');
  if (el) el.hidden = true;
}

// ───────────────────────── barra de baixo ─────────────────────────

/** Os 5 botões da barra, na ordem (Publicar por último, sem destaque). */
export const BOTOES_DA_BARRA = Object.freeze([
  Object.freeze({ id: 'inicio', rota: 'comunidade', icone: 'capacetesConversando', texto: 'barra.inicio' }),
  Object.freeze({ id: 'procurar', rota: 'comunidade-procurar', icone: 'mapaDaCidade', texto: 'barra.procurar' }),
  Object.freeze({ id: 'conversas', rota: 'comunidade-conversas', icone: 'doisBaloes', texto: 'barra.conversas' }),
  Object.freeze({ id: 'perfil', rota: 'comunidade-eu', icone: 'retratoDeCapacete', texto: 'barra.perfil' }),
  Object.freeze({ id: 'publicar', rota: 'comunidade-publicar', icone: 'celularFotografando', texto: 'barra.publicar' }),
]);

// O que acende o pontinho de Conversas (2.4: "quando há mensagem ou pedido novo"), o último que se soube: vem do
// /estado (`conversasNovas`, lido pela guarda em toda tela) e da lista de conversas, que sabe na hora.
let conversasNovas = { mensagem: false, pedido: false };

/** `{ mensagem, pedido }` de um valor qualquer (true sozinho vale como mensagem). */
function novasDe(v) {
  if (v && typeof v === 'object') return { mensagem: v.mensagem === true, pedido: v.pedido === true };
  return { mensagem: v === true, pedido: false };
}

/** O que o leitor de tela diz depois de "Conversas": o que acendeu o pontinho ('' sem novidade). */
function leitorDasConversas(n) {
  if (n.mensagem && n.pedido) return t('leitor.mensagemEPedido');
  if (n.mensagem) return t('leitor.mensagemNova');
  if (n.pedido) return t('leitor.pedidoNovo');
  return '';
}

/**
 * O `barraDeBaixo` das rotas com barra (o app chama uma vez por tela). O pontinho de Conversas já sai aceso ou apagado
 * pelo último que se soube; a guarda da tela confere de novo pelo /estado.
 * @param {'inicio'|'procurar'|'conversas'|'perfil'|'publicar'|null} ativa o botão da tela (null: nenhum)
 */
export function barraDoEspaco(ativa) {
  return (barra) => {
    const n = conversasNovas;
    const acesa = n.mensagem || n.pedido;
    barra.className = 'barra barra-comunidade';
    barra.setAttribute('aria-label', t('barra.nome'));
    barra.innerHTML = html`<div class="esp-barra">${BOTOES_DA_BARRA.map((b) => html`<a class="esp-barra-item" href="#${b.rota}" data-esp-barra="${b.id}"${b.id === ativa ? cru(' aria-current="page"') : ''}>
      <span class="esp-barra-icone">${iconeDoEspaco(b.icone)}${b.id === 'conversas' ? html`<span class="esp-pontinho" data-esp-conversas${acesa ? '' : cru(' hidden')}></span>` : ''}</span>
      <span class="esp-barra-rotulo">${t(b.texto)}</span>${b.id === 'conversas' ? html`<span class="so-leitor" data-esp-conversas-leitor${acesa ? '' : cru(' hidden')}>, ${leitorDasConversas(n)}</span>` : ''}
    </a>`)}</div>`.toString();
  };
}

/** O que se sabe agora sobre o pontinho de Conversas: `{ mensagem, pedido }` (cópia). */
export function conversasNovasSabidas() {
  return { ...conversasNovas };
}

/**
 * Acende ou apaga o pontinho de Conversas na barra e guarda o que se soube (as próximas telas já desenham a barra
 * assim). O leitor de tela diz o que acendeu: mensagem, pedido ou os dois.
 * @param {{mensagem?: boolean, pedido?: boolean}|boolean} novas
 */
export function marcarConversas(novas) {
  const n = novasDe(novas);
  conversasNovas = n;
  const acesa = n.mensagem || n.pedido;
  const ponto = document.querySelector('#barra [data-esp-conversas]');
  const leitor = document.querySelector('#barra [data-esp-conversas-leitor]');
  if (ponto) ponto.hidden = !acesa;
  if (leitor) {
    leitor.textContent = acesa ? `, ${leitorDasConversas(n)}` : ', ';
    leitor.hidden = !acesa;
  }
}

// ───────────────────────── frases dos erros ─────────────────────────

/** A frase curta de um erro da porta (pelo código; seção "Erros" dos textos). */
export function fraseDoErro(erro) {
  const c = erro && typeof erro.codigo === 'string' ? erro.codigo : '';
  const d = (erro && erro.dados) || {};
  if (c === 'sessao-vencida' || c === 'sem-token' || c === 'token-invalido' || c === 'sessao-revogada') return t('estado.sessao');
  if (c === 'sem-servidor') return t('estado.semServidor');
  if (c === 'espera-depois-de-apagar' && typeof d.podeEm === 'string') return t('entrar.espera30', { data: ui.data(d.podeEm) });
  if (c === 'suspenso' && typeof d.ate === 'string') return t('estado.suspenso', { data: ui.data(d.ate) });
  if (c === 'fora-do-ar' || c === 'recusou') return t('estado.erro');
  if (c && temTexto(`erro.${c}`)) return t(`erro.${c}`);
  return t('estado.erro');
}

// ───────────────────────── estados de toda tela ─────────────────────────

/** "Carregando": cartões cinza, sem animação forte; o leitor de tela diz "Carregando". */
export function carregando() {
  return html`<div class="esp-esqueleto" role="status" aria-busy="true" data-esp-estado="carregando">
    <span class="so-leitor">${t('estado.carregando')}</span>
    <div class="esp-esqueleto-cartao" aria-hidden="true"></div><div class="esp-esqueleto-cartao" aria-hidden="true"></div>
  </div>`;
}

function blocoDeEstado({ estado, titulo, texto, acoes = [], icone = 'capacetesConversando', extra = '' }) {
  return html`<div class="esp-estado" data-esp-estado="${estado}">
    <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco(icone)}</span>
    <h2 class="esp-estado-titulo">${titulo}</h2>
    ${texto ? html`<p class="mudo">${texto}</p>` : ''}
    ${extra}
    ${acoes.length ? html`<div class="esp-estado-acoes pilha">${acoes}</div>` : ''}
  </div>`;
}

/** O botão principal da tela continua cheio mesmo com a barra de baixo (o app rebaixa os outros). */
export const PRINCIPAL = Object.freeze({ principal: '' });

const botaoObra = () => ui.botao({ rotulo: t('cabecalho.obra'), href: '#inicio', icone: 'placaDeObra', tipo: 'secundario', largo: true });

/**
 * Mostra um dos estados de toda tela (3.1) e liga os botões dele.
 * @param {object} ctx o contexto da tela (js/app.js)
 * @param {'desligada'|'sem-servidor'|'sem-conta'|'sessao'|'erro'|'saiu'|'suspenso'|'conta-tirada'|'menor'|'em-analise'} tipo
 * @param {{erro?: object, mostrarDeNovo?: boolean, meusDados?: boolean, ate?: string, errei?: boolean}} [o] errei: no
 *   estado "menor", o botão "Errei: confirmar minha idade" (leva à entrada, no passo de confirmar)
 */
export function mostrarEstado(ctx, tipo, o = {}) {
  const acoesDaTela = {};
  let bloco;
  if (tipo === 'desligada' || tipo === 'sem-servidor' || tipo === 'sem-conta' || tipo === 'conta-tirada' || tipo === 'menor') esconderAvisos();
  if (tipo === 'desligada') {
    const acoes = [];
    if (o.mostrarDeNovo) {
      acoes.push(ui.botao({ rotulo: t('estado.mostrarDeNovo'), acao: 'esp-mostrar-de-novo', largo: true, dados: PRINCIPAL }));
      acoesDaTela['esp-mostrar-de-novo'] = async () => {
        try {
          await porta.mostrar(true);
          ui.aviso(t('config.mudou'), { tipo: 'ok' });
          ctx.atualizar();
        } catch (erro) {
          ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        }
      };
    }
    if (o.meusDados) {
      acoes.push(ui.botao({ rotulo: t('config.baixar'), acao: 'esp-baixar', icone: 'baixar', tipo: 'secundario', largo: true }));
      acoes.push(ui.botao({ rotulo: t('config.apagar'), acao: 'esp-apagar', icone: 'lixeira', tipo: 'texto', largo: true }));
      acoesDaTela['esp-baixar'] = () => baixarMeusDados();
      acoesDaTela['esp-apagar'] = () => apagarMeuPerfil(ctx);
    }
    acoes.push(botaoObra());
    bloco = blocoDeEstado({ estado: 'desligada', titulo: t('estado.desligada'), acoes });
  } else if (tipo === 'sem-servidor') {
    bloco = blocoDeEstado({ estado: 'sem-servidor', titulo: t('estado.semServidor'), acoes: [botaoObra()] });
  } else if (tipo === 'sem-conta') {
    bloco = blocoDeEstado({
      estado: 'sem-conta',
      titulo: t('estado.semContaTitulo'),
      extra: html`<ul class="esp-linhas" role="list">
          <li>${iconeDoEspaco('antesEDepois')}<span>${t('estado.semContaLinha1')}</span></li>
          <li>${iconeDoEspaco('mapaDaCidade')}<span>${t('estado.semContaLinha2')}</span></li>
          <li>${iconeDoEspaco('doisBaloes')}<span>${t('estado.semContaLinha3')}</span></li>
        </ul>
        <p class="mudo esp-numero">${ui.icone('cadeado')}<span>${t('estado.semContaNumero')}</span></p>`,
      acoes: [
        ui.botao({ rotulo: t('estado.semContaEntrar'), href: '#entrar', icone: 'celular', largo: true, dados: PRINCIPAL }),
        ui.botao({ rotulo: t('comum.agoraNao'), href: '#inicio', tipo: 'texto', largo: true }),
      ],
    });
  } else if (tipo === 'sessao') {
    bloco = blocoDeEstado({
      estado: 'sessao',
      titulo: t('estado.sessao'),
      acoes: [ui.botao({ rotulo: t('estado.semContaEntrar'), href: '#entrar', icone: 'celular', largo: true, dados: PRINCIPAL })],
    });
  } else if (tipo === 'saiu') {
    acoesDaTela['esp-voltar-ao-espaco'] = async () => {
      try {
        await porta.voltar();
        ui.aviso(t('config.voltou'), { tipo: 'ok' });
        ctx.atualizar();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    };
    bloco = blocoDeEstado({
      estado: 'saiu',
      titulo: t('estado.saiu'),
      acoes: [
        ui.botao({ rotulo: t('estado.saiuVoltar'), acao: 'esp-voltar-ao-espaco', largo: true, dados: PRINCIPAL }),
        ui.botao({ rotulo: t('eu.config'), href: '#comunidade-config', icone: 'chaveDeBoca', tipo: 'secundario', largo: true }),
        botaoObra(),
      ],
    });
  } else if (tipo === 'suspenso') {
    bloco = blocoDeEstado({
      estado: 'suspenso',
      titulo: t('estado.suspenso', { data: ui.data(o.ate) }),
      texto: t('estado.suspensoLinha'),
      acoes: [
        ui.botao({ rotulo: t('eu.config'), href: '#comunidade-config', icone: 'chaveDeBoca', tipo: 'secundario', largo: true }),
        ui.botao({ rotulo: t('estado.suspensoRevisao'), href: '#comunidade-denuncias', tipo: 'texto', largo: true }),
      ],
    });
  } else if (tipo === 'conta-tirada') {
    bloco = blocoDeEstado({ estado: 'conta-tirada', titulo: t('estado.contaTirada'), acoes: [botaoObra()] });
  } else if (tipo === 'menor') {
    // Com perfil já feito (a equipe ou o provedor marcou "menor" depois): o estado fica aqui, sem ir à entrada; "Meus
    // dados" continua valendo (3.14) e "Errei" só quando a marca veio do toque da própria pessoa.
    const acoes = [botaoObra()];
    if (o.errei) {
      acoes.push(ui.botao({ rotulo: t('entrar.idadeErrei'), acao: 'esp-idade-errei', tipo: 'texto', largo: true }));
      acoesDaTela['esp-idade-errei'] = () => {
        confirmarIdadeAoEntrar = true;
        location.hash = '#comunidade-entrar';
      };
    }
    if (o.meusDados) {
      acoes.push(ui.botao({ rotulo: t('config.baixar'), acao: 'esp-baixar', icone: 'baixar', tipo: 'secundario', largo: true }));
      acoes.push(ui.botao({ rotulo: t('config.apagar'), acao: 'esp-apagar', icone: 'lixeira', tipo: 'texto', largo: true }));
      acoesDaTela['esp-baixar'] = () => baixarMeusDados();
      acoesDaTela['esp-apagar'] = () => apagarMeuPerfil(ctx);
    }
    bloco = blocoDeEstado({ estado: 'menor', titulo: t('entrar.idadeFechado'), acoes });
  } else if (tipo === 'em-analise') {
    bloco = blocoDeEstado({ estado: 'em-analise', titulo: t('estado.emAnalise'), acoes: [ui.botao({ rotulo: t('estado.irAoInicio'), href: '#comunidade', largo: true, dados: PRINCIPAL })] });
  } else {
    acoesDaTela['esp-tentar-de-novo'] = () => ctx.atualizar();
    const frase = fraseDoErro(o.erro);
    bloco = blocoDeEstado({
      estado: 'erro',
      titulo: t('estado.erro'),
      texto: frase !== t('estado.erro') ? frase : '',
      icone: 'alerta',
      acoes: [ui.botao({ rotulo: t('comum.tentarDeNovo'), acao: 'esp-tentar-de-novo', icone: 'recarregar', largo: true, dados: PRINCIPAL })],
    });
  }
  // Na demonstração, a faixa com o selo de exemplo fica também nos estados: toda tela do espaço diz que é exemplo.
  ctx.mostrar(html`${faixas(null)}${bloco}`);
  ctx.acoes(acoesDaTela);
}

/** O que fazer com um erro da porta numa tela do espaço: estado comum, ida para a entrada ou "Erro". */
export function mostrarErro(ctx, erro) {
  const c = erro && erro.codigo;
  const d = (erro && erro.dados) || {};
  if (c === 'comunidade-desligada') return mostrarEstado(ctx, 'desligada', { meusDados: porta.temPerfilNesteAparelho() });
  if (c === 'sem-servidor') return mostrarEstado(ctx, 'sem-servidor');
  if (c === 'sem-conta') return mostrarEstado(ctx, 'sem-conta');
  if (['sessao-vencida', 'sem-token', 'token-invalido', 'sessao-revogada'].includes(c)) return mostrarEstado(ctx, 'sessao');
  if (c === 'sem-perfil' && d.saiu === true) return mostrarEstado(ctx, 'saiu');
  if (c === 'idade' || c === 'regiao-fechada' || c === 'sem-perfil') return irParaAEntrada();
  if (c === 'perfil-em-analise') return mostrarEstado(ctx, 'em-analise');
  if (c === 'suspenso') return typeof d.ate === 'string' ? mostrarEstado(ctx, 'suspenso', { ate: d.ate }) : mostrarEstado(ctx, 'conta-tirada');
  return mostrarEstado(ctx, 'erro', { erro });
}

function irParaAEntrada() {
  location.replace('#comunidade-entrar');
}

// "Errei: confirmar minha idade" tocado no estado "menor" da casca: a entrada abre direto no passo de confirmar.
let confirmarIdadeAoEntrar = false;

/** A entrada deve abrir no passo de confirmar a idade? (e esquece o pedido) */
export function pedidoDeConfirmarIdade() {
  const v = confirmarIdadeAoEntrar;
  confirmarIdadeAoEntrar = false;
  return v;
}

// ───────────────────────── faixas do alto ─────────────────────────

/** As faixas do alto da tela: demonstração (fixa no alto), sem internet e conta parada. */
export function faixas(estado) {
  const e = estado && typeof estado === 'object' ? estado : {};
  const demo = porta.emDemonstracao() || e.demonstracao === true;
  return html`${demo ? html`<div class="esp-faixa esp-faixa-demo" role="note" data-esp-demo>${ui.selo('exemplo', t('comum.exemplo'))}<span>${t('demo.faixa')}</span></div>` : ''}
    ${e.semInternet === true ? html`<div class="esp-faixa esp-faixa-rede" role="status" data-esp-sem-internet>${ui.icone('semSinal')}<span>${t('estado.semInternet')}</span></div>` : ''}
    ${typeof e.suspensoAte === 'string' && e.suspensoAte ? html`<div class="esp-faixa esp-faixa-parada" role="status" data-esp-suspenso>${ui.icone('alerta')}<span>${t('estado.suspenso', { data: ui.data(e.suspensoAte) })}</span></div>` : ''}`;
}

// ───────────────────────── a guarda de cada rota ─────────────────────────

/**
 * Abre uma tela do espaço: mostra "Carregando", lê o estado (GET /estado) e decide. Devolve null quando a guarda já
 * mostrou um estado ou levou para a entrada; senão `{ estado, mostrar }`, com `mostrar(conteudo)` que põe as faixas do
 * alto (demonstração, sem internet, conta parada) antes do conteúdo.
 * @param {object} ctx
 * @param {{precisa?: 'conta'|'perfil', aceitaSaiu?: boolean, meusDados?: boolean}} [o]
 *   precisa 'conta': só o espaço ligado e alguém entrou (diretrizes, ordem); 'perfil' (padrão): idade, região e um
 *   perfil (o "Só olhar" vale). aceitaSaiu: abre também com o perfil escondido por "Sair" (Configurações).
 */
export async function abrirComGuarda(ctx, { precisa = 'perfil', aceitaSaiu = false } = {}) {
  anotarRota(ctx.rota);
  ctx.mostrar(carregando());
  let e;
  try {
    e = await porta.estado();
  } catch (erro) {
    mostrarErro(ctx, erro);
    return null;
  }
  const temPerfil = Boolean(e && e.perfil);
  if (!e || e.ligada === false) {
    mostrarEstado(ctx, 'desligada', { meusDados: temPerfil || porta.temPerfilNesteAparelho() });
    return null;
  }
  // "Mostrar" desligado neste aparelho e a rota aberta pelo endereço.
  if (!porta.visivel() && porta.visivel({ ignorarMostrar: true })) {
    mostrarEstado(ctx, 'desligada', { mostrarDeNovo: true, meusDados: temPerfil });
    return null;
  }
  marcarAvisos(e.novidade === true || porta.temNovidade());
  // O pontinho de Conversas na barra, em toda tela que tem a barra (sem o campo no /estado, fica o que a lista soube).
  if (e.conversasNovas && typeof e.conversasNovas === 'object') marcarConversas(e.conversasNovas);
  else if (!temPerfil) marcarConversas(false);
  if (precisa !== 'conta') {
    // A idade antes de tudo. Com perfil e "menor" (a equipe ou o provedor marcou depois, 5.10), o estado fica aqui:
    // a entrada manda quem tem perfil de volta para o início do espaço, e as duas não podem ficar se mandando.
    if (passoDaIdade(e) === 'menor') {
      if (temPerfil) mostrarEstado(ctx, 'menor', { errei: podeConfirmarIdade(e), meusDados: true });
      else irParaAEntrada();
      return null;
    }
    if (temPerfil && e.perfil.situacao === 'saiu' && !aceitaSaiu) {
      mostrarEstado(ctx, 'saiu');
      return null;
    }
    const passo = passoDaEntrada({
      conta: true,
      idade: e.idade,
      idadeConfirmada: e.idadeConfirmada,
      metodoDaIdade: e.metodoDaIdade,
      cidade: e.regiao && e.regiao.cidade ? e.regiao.cidade : null,
      regiao: e.regiao,
      convite: e.convite,
      perfil: e.perfil,
    });
    // Sem perfil, ou idade ainda por declarar ou confirmar (18+ sem o sinal confiável, mesmo com perfil): a entrada,
    // que olha a idade antes do perfil e abre no passo certo.
    if (!temPerfil || passo === 'idade') {
      irParaAEntrada();
      return null;
    }
  }
  const topo = faixas(e);
  return {
    estado: e,
    mostrar: (conteudo) => ctx.mostrar(html`${topo}${conteudo}`),
  };
}

// ───────────────────────── "Para isso, crie seu apelido" ─────────────────────────

// Para onde voltar depois de montar o perfil (a tela de onde a pessoa veio).
let voltarDepoisDeMontar = null;

/** A rota para onde ir depois de montar o perfil (e esquece). */
export function destinoDepoisDeMontar() {
  const d = voltarDepoisDeMontar;
  voltarDepoisDeMontar = null;
  return d || 'comunidade-eu';
}

/**
 * Antes de publicar, comentar, dar "Mandou bem", pedir amizade, conversar ou convidar (3.1): perfil "Só olhar" vê
 * "Para {isso}, crie seu apelido."; perfil em análise vê "Seu perfil ainda está em análise." (publicar passa: uma só).
 * @param {object} estado o estado da guarda (`perfil`)
 * @param {'publicar'|'comentar'|'mandouBem'|'amizade'|'conversar'|'convidar'} isso
 * @returns {boolean} true quando pode seguir
 */
export function podeAgir(estado, isso) {
  const p = estado && estado.perfil;
  if (!p) return false;
  if (p.soOlhar === true) {
    pedirApelido(isso);
    return false;
  }
  if (p.situacao === 'em-analise' && isso !== 'publicar') {
    ui.aviso(t('estado.emAnalise'), { tipo: 'info' });
    return false;
  }
  return true;
}

/** Vai montar o perfil ("Criar meu apelido") e guarda a tela de agora para voltar depois. */
export function irMontarOPerfil() {
  voltarDepoisDeMontar = location.hash.replace(/^#/, '') || 'comunidade';
  location.hash = '#comunidade-eu-montar';
}

// A aba com que "Meu perfil" abre da próxima vez (depois de publicar: "Em análise", desenho 3.5 item 4).
let abaDoEuPedida = null;

/** Pede a aba de "Meu perfil" para a próxima vez que ele abrir. */
export function pedirAbaDoEu(aba) {
  abaDoEuPedida = typeof aba === 'string' ? aba : null;
}

/** A aba pedida para "Meu perfil" (e esquece), ou null. */
export function tirarAbaDoEuPedida() {
  const a = abaDoEuPedida;
  abaDoEuPedida = null;
  return a;
}

/** A folha "Para {isso}, crie seu apelido." com "Criar meu apelido" e "Agora não" (ações soltas: Mandou bem, comentar...). */
export function pedirApelido(isso) {
  const chave = `estado.isso.${isso}`;
  const f = ui.folha({
    titulo: t('estado.precisaPerfil', { isso: temTexto(chave) ? t(chave) : t('estado.isso.publicar') }),
    conteudo: html`<div class="folha-acoes" data-esp-precisa-apelido="${isso}">
      ${ui.botao({ rotulo: t('estado.criarApelido'), acao: 'criar-apelido', largo: true })}
      ${ui.botao({ rotulo: t('comum.agoraNao'), acao: 'agora-nao', tipo: 'secundario', largo: true })}
    </div>`,
    acoes: {
      'criar-apelido': () => {
        f.fechar(true);
        irMontarOPerfil();
      },
      'agora-nao': () => f.fechar(false),
    },
  });
  return f.fechada;
}
