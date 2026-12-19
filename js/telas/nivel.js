// Nível do terreno (pedido do dono, 19/12/2026): medir o desnível do lote para a estimativa de terraplenagem.
// Rota 'nivel', no grupo Fotos (junto do "Medir pela foto") e na barra ("medir desnível", "nível do terreno",
// "terraplenagem"). Abre com ou sem obra.
//
// Três caminhos: "Já sei o desnível" (digita), "Medir com o celular" (o sensor de inclinação, js/nucleo/nivel.js) e
// "Medir com mangueira de nível" (passo a passo e a conta da trena). Depois pede o lote (frente × fundo), como quer
// deixar ("Nivelar no meio" ou "Na altura da rua") e mostra o volume aproximado de corte e aterro.
// Toda conta é de js/nucleo/nivel.js; aqui é só tela e o sensor. Sem preço nesta tela: o preço vem do motor de
// estimativa (o integrador lê o resultado guardado, veja CHAVE_DO_RESULTADO).
//
// O sensor: DeviceOrientationEvent (beta = inclinação do eixo comprido do celular). No iPhone, o navegador só libera
// depois de DeviceOrientationEvent.requestPermission(), chamado no toque da pessoa (o botão "Começar"). No Android
// (Chrome) só funciona em página segura (https), o que o link publicado é. Sem sensor ou sem permissão, a tela diz e
// oferece digitar ou a mangueira. Cada medida junta as leituras de ~1,5 s (um setTimeout: a tela não lê o relógio).

import * as dados from '../dados.js';
import {
  html, cru, botao, campo, secao, lista, nota, numeros, explica, comoFunciona, numero, lerNumero, lerFormulario,
  acaoPrincipal,
} from '../ui.js';
import * as N from '../nucleo/nivel.js';

/**
 * Onde fica o resultado (dados.local, chave "goi-nivel-do-terreno"). O valor é o objeto de N.montarResultado:
 * { area, desnivel, como, cortaM3, aterroM3, metodo, frente, fundo, fundoFica, pedra, avisos, versao }.
 */
export const CHAVE_DO_RESULTADO = 'nivel-do-terreno';

/** O erro do aparelho medido na calibração (graus), por aparelho: { erro }. */
export const CHAVE_DA_CALIBRACAO = 'nivel-calibracao';

/** Rota da tela. */
export const ROTA_DO_NIVEL = 'nivel';

/** O resultado guardado neste aparelho (conferido), ou null. Para o integrador (motor de estimativa). */
export function nivelGuardado() {
  return N.resultadoGuardado(dados.local.ler(CHAVE_DO_RESULTADO, null));
}

export const TEXTOS = Object.freeze({
  titulo: 'Nível do terreno',
  explica: 'Descubra quanto o lote cai de um lado para o outro e quanta terra sai ou entra para deixar plano.',
  semSensor: 'Este celular não deixou ler a inclinação. Digite o desnível ou use a mangueira de nível.',
  negado: 'O app não recebeu licença para usar o sensor de movimento. Libere nos ajustes do navegador e abra de novo. Ou digite o desnível, ou use a mangueira.',
  semHttps: 'O sensor só funciona pelo link seguro do app (que começa com https). Digite o desnível ou use a mangueira.',
  tremendo: 'Tremeu. Segure parado e toque em "Medir" de novo.',
  poucaLeitura: 'O sensor não respondeu. Toque em "Medir" de novo.',
  muitoInclinado: 'Inclinado demais. Deite o celular em cima da tábua e meça de novo.',
  sentidos: 'Uma medida ficou com o celular virado ao contrário. Apague e meça com a parte de cima virada para o ponto baixo.',
  aproximado: 'Conta aproximada, para lote que cai por igual. Não entra a terra que estufa ao cavar nem muro de arrimo.',
});

const NOME_DO_METODO = Object.freeze({ digitado: 'Você digitou', celular: 'Medido com o celular', mangueira: 'Medido com a mangueira' });

// ───────────────────────── o estado da tela (enquanto o app está aberto) ─────────────────────────

const estados = new Map();

function novoEstado() {
  const guardado = nivelGuardado();
  return {
    passo: guardado ? 'resultado' : 'inicio',
    metodo: guardado ? guardado.metodo : null,
    desnivel: guardado ? guardado.desnivel : null,
    // celular
    medidas: [],
    comprimento: null,
    conta: null, // o resultado de N.desnivelDoCelular
    recado: null, // { tipo, texto } do último toque em "Medir"
    calibrando: null, // null | 'ida' | 'volta'
    ida: null,
    // mangueira
    alto: null,
    baixo: null,
    // lote
    frente: guardado ? guardado.frente : null,
    fundo: guardado ? guardado.fundo : null,
    como: guardado ? guardado.como : 'meio',
    fundoFica: guardado ? guardado.fundoFica : null,
    pedra: guardado ? guardado.pedra : false,
    erro: null, // { campo, texto }
    resultado: guardado,
  };
}

function estadoDa(ctx) {
  const chave = (ctx.conta && ctx.conta.id) || '-';
  if (!estados.has(chave)) estados.set(chave, novoEstado());
  return estados.get(chave);
}

function erroDoAparelho() {
  const c = dados.local.ler(CHAVE_DA_CALIBRACAO, null);
  return c && typeof c.erro === 'number' && Number.isFinite(c.erro) ? c.erro : null;
}

// ───────────────────────── o sensor ─────────────────────────
// Um ouvinte só para a página. `situacao`: 'desconhecida' (ainda não pediu), 'esperando' (pediu, sem leitura ainda),
// 'ok', 'sem' (sem sensor), 'negado' (a pessoa não deixou) ou 'sem-https'.

const sensor = {
  situacao: 'desconhecida',
  ouvindo: false,
  ultimo: null,
  recentes: [],
  juntando: null,
  aoMudar: null,
  quadro: 0,
};

function ouvinte(evento) {
  const a = N.anguloDoEvento(evento);
  if (a === null) return;
  sensor.ultimo = a;
  sensor.recentes.push(a);
  if (sensor.recentes.length > 24) sensor.recentes.shift();
  if (sensor.juntando) sensor.juntando.push(a);
  if (sensor.situacao === 'esperando') sensor.situacao = 'ok';
  if (sensor.aoMudar && !sensor.quadro && typeof requestAnimationFrame === 'function') {
    sensor.quadro = requestAnimationFrame(() => {
      sensor.quadro = 0;
      if (sensor.aoMudar) sensor.aoMudar();
    });
  }
}

function ouvir() {
  if (sensor.ouvindo || typeof window === 'undefined') return;
  window.addEventListener('deviceorientation', ouvinte);
  sensor.ouvindo = true;
}

function pararDeOuvir() {
  if (sensor.ouvindo) window.removeEventListener('deviceorientation', ouvinte);
  sensor.ouvindo = false;
  sensor.aoMudar = null;
  sensor.juntando = null;
  sensor.recentes = [];
  if (sensor.quadro && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(sensor.quadro);
  sensor.quadro = 0;
}

/**
 * Pede o sensor. Chamar DENTRO do toque (o iPhone só mostra o pedido de licença com um toque da pessoa): a primeira
 * linha chama requestPermission antes de qualquer espera.
 */
function pedirSensor() {
  if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') return Promise.resolve('sem');
  if (window.isSecureContext === false) return Promise.resolve('sem-https');
  const D = window.DeviceOrientationEvent;
  const pedido = typeof D.requestPermission === 'function'
    // Só 'denied' é "não deixou"; outra resposta ('prompt', sem resposta) segue e espera a leitura: sem leitura, 'sem'.
    ? Promise.resolve().then(() => D.requestPermission()).then((r) => (r === 'denied' ? 'negado' : 'ok'), () => 'negado')
    : Promise.resolve('ok');
  return pedido;
}

/** Espera a primeira leitura (até `ms`). true se chegou. */
function esperarLeitura(ms = 2000) {
  return new Promise((resolver) => {
    if (sensor.ultimo !== null) {
      resolver(true);
      return;
    }
    let passou = 0;
    const passo = 100;
    const volta = () => {
      if (sensor.ultimo !== null) resolver(true);
      else if ((passou += passo) >= ms) resolver(false);
      else setTimeout(volta, passo);
    };
    setTimeout(volta, passo);
  });
}

/** Junta as leituras de ~1,5 s e devolve o resumo (N.resumoDasLeituras). */
function juntarLeituras() {
  sensor.juntando = [];
  return new Promise((resolver) => {
    setTimeout(() => {
      const leituras = sensor.juntando || [];
      sensor.juntando = null;
      resolver(N.resumoDasLeituras(leituras));
    }, N.TEMPO_DA_MEDIDA_MS);
  });
}

function recadoDaLeitura(r) {
  if (r.erro === 'muito-inclinado') return TEXTOS.muitoInclinado;
  if (r.erro === 'sem-leitura' || r.erro === 'pouca-leitura') return TEXTOS.poucaLeitura;
  if (r.tremendo) return TEXTOS.tremendo;
  return '';
}

// ───────────────────────── desenhos ─────────────────────────

/** O lote em declive com a tábua e o celular em cima (decorativo). */
function desenhoDoCelular() {
  // O chão vai de (0, 40) a (320, 92); a tábua e o celular seguem a mesma linha.
  return cru(`<svg class="nivel-desenho" viewBox="0 0 320 120" aria-hidden="true" focusable="false">
    <path class="nivel-terra" d="M0 40 L320 92 L320 120 L0 120 Z"/>
    <path class="nivel-chao" d="M0 40 L320 92"/>
    <path class="nivel-tabua" d="M70 51.4 L250 80.6 L250 74.6 L70 45.4 Z"/>
    <path class="nivel-celular" d="M135 55.9 L185 64.1 L185 59.1 L135 50.9 Z"/>
    <text class="nivel-rotulo" x="6" y="30">ponto alto</text>
    <text class="nivel-rotulo" x="314" y="112" text-anchor="end">ponto baixo</text>
  </svg>`);
}

/** A mangueira de um ponto ao outro, com a água no mesmo nível e as duas medidas da trena (decorativo). */
function desenhoDaMangueira() {
  return cru(`<svg class="nivel-desenho" viewBox="0 0 320 150" aria-hidden="true" focusable="false">
    <path class="nivel-terra" d="M0 70 L320 120 L320 150 L0 150 Z"/>
    <path class="nivel-chao" d="M0 70 L320 120"/>
    <rect class="nivel-estaca" x="36" y="20" width="6" height="56"/>
    <rect class="nivel-estaca" x="278" y="20" width="6" height="96"/>
    <path class="nivel-mangueira" d="M46 30 V72 Q46 80 56 80 L264 113 Q274 114 274 104 V30"/>
    <path class="nivel-agua" d="M30 44 H290"/>
    <path class="nivel-medida" d="M24 46 V74 M296 46 V117"/>
    <text class="nivel-rotulo" x="20" y="64" text-anchor="end">A</text>
    <text class="nivel-rotulo" x="302" y="86">B</text>
    <text class="nivel-rotulo" x="160" y="38" text-anchor="middle">água no mesmo nível</text>
  </svg>`);
}

/** A bolha do nível: anda com a inclinação (até 10° para cada lado). */
function bolha() {
  return html`<div class="nivel-tubo" aria-hidden="true"><span class="nivel-marca"></span><span class="nivel-bolha" data-nivel-bolha></span></div>`;
}

/** Metros com 2 casas, no jeito brasileiro ("1,00"). */
function metros(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(2).replace('.', ',') : '—';
}

function textoDoAngulo(a) {
  return a === null || a === undefined ? '—' : `${numero(Math.abs(a), 1)}°`;
}

// ───────────────────────── as partes da tela ─────────────────────────

function telaInicio(e) {
  const guardado = e.resultado;
  return html`
    ${explica(TEXTOS.explica)}
    ${secao('Como você quer saber o desnível?', lista([
      { titulo: 'Já sei o desnível', sub: 'Digite em metros', icone: 'lapis', acao: 'escolher', dados: { metodo: 'digitado' } },
      { titulo: 'Medir com o celular', sub: 'O celular deitado numa tábua reta', icone: 'celular', acao: 'escolher', dados: { metodo: 'celular' } },
      { titulo: 'Medir com mangueira de nível', sub: 'Mangueira com água e uma trena', icone: 'trena', acao: 'escolher', dados: { metodo: 'mangueira' } },
    ]))}
    ${guardado ? botao({ rotulo: 'Ver a última conta', acao: 'ver-resultado', tipo: 'texto', icone: 'avancar' }) : ''}
    ${comoFunciona(html`<p>Desnível é quanto o ponto mais alto do lote fica acima do ponto mais baixo.</p>
      <p>Com o desnível e o tamanho do lote, o app dá uma ideia de quanta terra corta e quanta aterra.</p>
      <p>É uma conta aproximada. Para fechar o serviço, peça a medida de um profissional.</p>`)}`;
}

function telaDigitar(e) {
  return html`<form class="pilha nivel-form" data-acao="digitado" novalidate>
    ${explica('Digite quanto o ponto mais alto fica acima do ponto mais baixo do lote.')}
    ${campo({ rotulo: 'Desnível (m)', nome: 'desnivel', modo: 'decimal', valor: e.desnivel === null ? '' : numero(e.desnivel, 2), exemplo: 'ex.: 1,20', dica: 'Em metros, de 0 a 10. Ex.: 1,20 é um metro e vinte.', erro: e.erro && e.erro.campo === 'desnivel' ? e.erro.texto : '' })}
    ${acaoPrincipal(botao({ rotulo: 'Seguir', envia: true, icone: 'avancar', largo: true }))}
    ${botao({ rotulo: 'Voltar', acao: 'voltar-inicio', tipo: 'texto', icone: 'voltar' })}
  </form>`;
}

function telaSemSensor(texto) {
  return html`<div class="pilha" data-nivel-sem-sensor>
    ${nota({ tipo: 'alerta', texto })}
    ${botao({ rotulo: 'Digitar o desnível', acao: 'escolher', dados: { metodo: 'digitado' }, largo: true, icone: 'lapis' })}
    ${botao({ rotulo: 'Usar a mangueira de nível', acao: 'escolher', dados: { metodo: 'mangueira' }, tipo: 'secundario', largo: true, icone: 'trena' })}
    ${botao({ rotulo: 'Tentar o sensor de novo', acao: 'tentar-sensor', tipo: 'texto', icone: 'recarregar' })}
  </div>`;
}

function passosDoCelular() {
  return html`<ol class="passos nivel-passos">
    <li>Ponha uma tábua reta (ou a régua de pedreiro) no chão, apontando do ponto mais alto para o mais baixo do lote.</li>
    <li>Deite o celular em cima, no sentido do comprimento, com a parte de cima virada para o ponto baixo.</li>
    <li>Espere firmar e toque em "Medir".</li>
    <li>Faça ${N.MEDIDAS_DO_CELULAR} medidas em pontos diferentes do caminho.</li>
  </ol>`;
}

function listaDasMedidas(e) {
  if (!e.medidas.length) return '';
  return html`<ul class="lista nivel-medidas" data-nivel-medidas>${e.medidas.map((m, i) => html`<li><div class="lista-item">
    <span class="lista-meio"><span class="lista-texto"><span class="lista-titulo">Medida ${i + 1}: ${textoDoAngulo(N.corrigir(m, erroDoAparelho()))}</span></span></span>
    ${botao({ rotulo: 'Apagar', acao: 'apagar-medida', tipo: 'texto', icone: 'lixeira', dados: { i }, nomeAcessivel: `Apagar a medida ${i + 1}` })}
  </div></li>`)}</ul>`;
}

function blocoDaCalibracao(e) {
  const erro = erroDoAparelho();
  let corpo;
  if (e.calibrando === 'ida') {
    corpo = html`<p><strong>1 de 2.</strong> Deite o celular na tábua, num ponto só. Espere firmar e toque em "Medir ida".</p>
      ${botao({ rotulo: 'Medir ida', acao: 'calibrar-ida', largo: true, tipo: 'secundario', dados: { 'nivel-medir': 'sim' } })}`;
  } else if (e.calibrando === 'volta') {
    corpo = html`<p><strong>2 de 2.</strong> Agora vire o celular ao contrário (meia volta), no mesmo lugar da tábua. Espere firmar e toque em "Medir virado".</p>
      ${botao({ rotulo: 'Medir virado', acao: 'calibrar-volta', largo: true, tipo: 'secundario', dados: { 'nivel-medir': 'sim' } })}`;
  } else {
    corpo = html`<p>Deixa a medida mais certa. Você mede no mesmo lugar duas vezes: uma normal e outra com o celular virado ao contrário. O app desconta o erro do aparelho.</p>
      ${erro !== null ? html`<p data-nivel-calibrado>Calibrado: o app desconta ${numero(Math.abs(erro), 1)}° deste celular.</p>` : ''}
      <div class="acoes-lado">
        ${botao({ rotulo: erro !== null ? 'Calibrar de novo' : 'Calibrar', acao: 'calibrar', tipo: 'secundario' })}
        ${erro !== null ? botao({ rotulo: 'Tirar a calibração', acao: 'tirar-calibracao', tipo: 'texto' }) : ''}
      </div>`;
  }
  return html`<details class="como-funciona nivel-calibrar" data-nivel-calibrar${e.calibrando ? cru(' open') : ''}><summary><span>Calibrar o celular</span></summary><div class="como-funciona-corpo">${corpo}</div></details>`;
}

function telaCelular(e) {
  const s = sensor.situacao;
  if (s === 'sem') return telaSemSensor(TEXTOS.semSensor);
  if (s === 'negado') return telaSemSensor(TEXTOS.negado);
  if (s === 'sem-https') return telaSemSensor(TEXTOS.semHttps);
  const voltar = botao({ rotulo: 'Voltar', acao: 'voltar-inicio', tipo: 'texto', icone: 'voltar' });
  if (s !== 'ok') {
    return html`<div class="pilha">
      ${desenhoDoCelular()}
      ${passosDoCelular()}
      ${nota({ tipo: 'info', texto: 'No iPhone, o celular pergunta se o app pode usar o movimento. Toque em "Permitir".' })}
      ${acaoPrincipal(botao({ rotulo: s === 'esperando' ? 'Ligando o sensor...' : 'Começar', acao: 'ligar-sensor', icone: 'celular', largo: true, desligado: s === 'esperando' }))}
      ${voltar}
    </div>`;
  }
  const faltam = N.MEDIDAS_DO_CELULAR - e.medidas.length;
  const recado = e.recado ? html`<div data-nivel-recado>${nota({ tipo: e.recado.tipo, texto: e.recado.texto })}</div>` : '';
  let fim = '';
  if (faltam <= 0) {
    const c = e.conta;
    fim = html`<form class="pilha nivel-form" data-acao="calcular-celular" novalidate>
      ${campo({ rotulo: 'Comprimento do lote nesse sentido (m)', nome: 'comprimento', modo: 'decimal', valor: e.comprimento === null ? '' : numero(e.comprimento, 2), exemplo: 'ex.: 25', dica: 'Do ponto alto até o ponto baixo, em metros.', erro: e.erro && e.erro.campo === 'comprimento' ? e.erro.texto : '' })}
      ${c && c.ok ? '' : acaoPrincipal(botao({ rotulo: 'Calcular o desnível', envia: true, icone: 'calculadora', largo: true }))}
      ${c && !c.ok && e.erro && e.erro.campo === 'celular' ? nota({ tipo: 'alerta', texto: e.erro.texto }) : ''}
    </form>
    ${c && c.ok ? html`<div class="cartao cartao-destaque nivel-desnivel" data-nivel-desnivel>
      <p class="nivel-grande">Desnível aproximado: <strong>${metros(c.desnivel)} m</strong></p>
      <p class="mudo pequeno">Pode errar uns ${c.margemCm} cm em ${numero(e.comprimento, 0)} m.${c.calibrado ? '' : ' Calibre o celular para errar menos.'}</p>
      <p class="mudo pequeno">Inclinação média: ${textoDoAngulo(c.angulo)}</p>
    </div>
    ${acaoPrincipal(botao({ rotulo: 'Seguir', acao: 'seguir-celular', icone: 'avancar', largo: true }))}
    ${botao({ rotulo: 'Mudar o comprimento', acao: 'mudar-comprimento', tipo: 'texto', icone: 'lapis' })}` : ''}`;
  }
  return html`<div class="pilha">
    <div class="cartao nivel-agora" data-nivel-ao-vivo>
      <p class="nivel-agora-linha">Inclinação agora: <strong data-nivel-agora>${textoDoAngulo(sensor.ultimo)}</strong></p>
      ${bolha()}
      <p class="nivel-firme" data-nivel-firme aria-live="polite">Firme</p>
    </div>
    ${faltam > 0 ? html`
      <p class="nivel-contagem" data-nivel-contagem>Medida ${e.medidas.length + 1} de ${N.MEDIDAS_DO_CELULAR}${e.medidas.length ? ': mude a tábua para outro ponto do caminho.' : ''}</p>
      ${recado}
      ${acaoPrincipal(botao({ rotulo: 'Medir', acao: 'medir', icone: 'certo', largo: true, dados: { 'nivel-medir': 'sim' } }))}` : recado}
    ${listaDasMedidas(e)}
    ${fim}
    ${blocoDaCalibracao(e)}
    ${comoFunciona(html`${desenhoDoCelular()}${passosDoCelular()}<p>O app tira a média das ${N.MEDIDAS_DO_CELULAR} medidas e faz a conta com o comprimento do lote.</p>`, { titulo: 'Como medir' })}
    ${voltar}
  </div>`;
}

function telaMangueira(e) {
  return html`<form class="pilha nivel-form" data-acao="mangueira" novalidate>
    ${desenhoDaMangueira()}
    <ol class="passos nivel-passos">
      <li>Use uma mangueira transparente. Encha de água até não ter nenhuma bolha.</li>
      <li>Crave uma estaca no ponto mais alto e outra no ponto mais baixo do lote.</li>
      <li>Segure uma ponta da mangueira na estaca do ponto alto. Espere a água parar e marque na estaca a altura da água.</li>
      <li>Leve a outra ponta até a estaca do ponto baixo. Espere a água parar e marque a altura da água.</li>
      <li>Com a trena, meça do chão até cada marca, em centímetros.</li>
    </ol>
    ${nota({ tipo: 'info', texto: 'A mangueira não alcança? Meça por partes e some os pedaços.' })}
    ${campo({ rotulo: 'A: ponto alto, do chão até a água (cm)', nome: 'alto', modo: 'decimal', valor: e.alto === null ? '' : numero(e.alto, 1), exemplo: 'ex.: 30', erro: e.erro && e.erro.campo === 'alto' ? e.erro.texto : '' })}
    ${campo({ rotulo: 'B: ponto baixo, do chão até a água (cm)', nome: 'baixo', modo: 'decimal', valor: e.baixo === null ? '' : numero(e.baixo, 1), exemplo: 'ex.: 150', erro: e.erro && e.erro.campo === 'baixo' ? e.erro.texto : '' })}
    <p class="mudo pequeno">O desnível é B menos A.</p>
    ${e.erro && e.erro.campo === 'mangueira' ? nota({ tipo: 'alerta', texto: e.erro.texto }) : ''}
    ${acaoPrincipal(botao({ rotulo: 'Seguir', envia: true, icone: 'avancar', largo: true }))}
    ${botao({ rotulo: 'Voltar', acao: 'voltar-inicio', tipo: 'texto', icone: 'voltar' })}
  </form>`;
}

function opcao(acao, valor, rotulo, marcado) {
  return html`<button class="nivel-opcao" type="button" data-acao="${acao}" data-valor="${valor}" aria-pressed="${marcado ? 'true' : 'false'}">${rotulo}</button>`;
}

function telaLote(e) {
  const erro = (c) => (e.erro && e.erro.campo === c ? e.erro.texto : '');
  return html`<form class="pilha nivel-form" data-acao="lote" data-nivel-lote novalidate>
    <div class="cartao nivel-resumo-desnivel"><p>Desnível: <strong>${metros(e.desnivel)} m</strong> · ${NOME_DO_METODO[e.metodo] || ''}</p></div>
    ${secao('O lote', html`<div class="nivel-campos">
      ${campo({ rotulo: 'Frente (m)', nome: 'frente', modo: 'decimal', valor: e.frente === null ? '' : numero(e.frente, 2), exemplo: 'ex.: 10', erro: erro('frente') })}
      ${campo({ rotulo: 'Fundo (m)', nome: 'fundo', modo: 'decimal', valor: e.fundo === null ? '' : numero(e.fundo, 2), exemplo: 'ex.: 25', dica: 'Da frente até o fundo do lote.', erro: erro('fundo') })}
    </div>`)}
    ${secao('Como quer deixar o lote?', html`<div class="nivel-opcoes" role="group" aria-label="Como quer deixar o lote">
      ${opcao('como', 'meio', 'Nivelar no meio', e.como === 'meio')}
      ${opcao('como', 'rua', 'Na altura da rua', e.como === 'rua')}
    </div>
    <p class="mudo pequeno">${e.como === 'rua' ? 'O lote todo fica na altura da rua.' : 'Corta a parte alta e usa a terra para aterrar a parte baixa.'}</p>
    ${e.como === 'rua' ? html`<p class="nivel-pergunta">O fundo fica acima ou abaixo da rua?</p>
      <div class="nivel-opcoes" role="group" aria-label="O fundo fica acima ou abaixo da rua">
        ${opcao('fundo-fica', 'acima', 'Acima da rua', e.fundoFica === 'acima')}
        ${opcao('fundo-fica', 'abaixo', 'Abaixo da rua', e.fundoFica === 'abaixo')}
      </div>
      ${erro('fundo-fica') ? html`<p class="campo-erro">${erro('fundo-fica')}</p>` : ''}` : ''}`)}
    ${campo({ rotulo: 'Tem pedra (rocha) no terreno', nome: 'pedra', tipo: 'checkbox', marcado: e.pedra })}
    ${acaoPrincipal(botao({ rotulo: 'Ver a terra que corta e aterra', envia: true, icone: 'calculadora', largo: true }))}
    ${botao({ rotulo: 'Medir o desnível de novo', acao: 'voltar-inicio', tipo: 'texto', icone: 'voltar' })}
  </form>`;
}

const m3 = (v) => `${numero(v, v < 10 ? 1 : 0)} m³`;

function telaResultado(e) {
  const r = e.resultado;
  if (!r) return telaInicio(e);
  let frase;
  if (r.como === 'meio') frase = 'Nivelar no meio: corta a parte alta e aterra a parte baixa com a mesma terra.';
  else if (r.fundoFica === 'acima') frase = 'Na altura da rua: o fundo está acima da rua, então a terra sai (corte).';
  else frase = 'Na altura da rua: o fundo está abaixo da rua, então precisa trazer terra (aterro).';
  return html`<div class="pilha" data-nivel-resultado>
    ${numeros([
      { rotulo: 'Área do lote', valor: `${numero(r.area, 0)} m²`, icone: 'trena' },
      { rotulo: 'Desnível', valor: `${metros(r.desnivel)} m`, icone: 'nivelDeBolha' },
      { rotulo: 'Corte (terra que sai)', valor: m3(r.cortaM3), icone: 'pa', dados: { 'nivel-corte': r.cortaM3 } },
      { rotulo: 'Aterro (terra que entra)', valor: m3(r.aterroM3), icone: 'caminhao', dados: { 'nivel-aterro': r.aterroM3 } },
    ], { classe: 'nivel-numeros' })}
    <p>${frase}</p>
    <p class="mudo pequeno">${NOME_DO_METODO[r.metodo]}. Lote de ${numero(r.frente, 2)} m × ${numero(r.fundo, 2)} m.</p>
    ${r.avisos.map((a) => html`<div data-nivel-aviso="${a}">${nota({ tipo: 'alerta', texto: N.AVISOS[a] })}</div>`)}
    ${nota({ tipo: 'info', texto: TEXTOS.aproximado })}
    ${acaoPrincipal(botao({ rotulo: 'Medir de novo', acao: 'medir-de-novo', icone: 'recarregar', largo: true }))}
    ${botao({ rotulo: 'Mudar o lote', acao: 'mudar-lote', tipo: 'secundario', icone: 'lapis', largo: true })}
  </div>`;
}

// ───────────────────────── a tela ─────────────────────────

function textoDoErroDoLote(erro) {
  return {
    frente: `Escreva a frente do lote em metros (de ${N.LIMITES.ladoMinimo} a ${N.LIMITES.ladoMaximo}).`,
    fundo: `Escreva o fundo do lote em metros (de ${N.LIMITES.ladoMinimo} a ${N.LIMITES.ladoMaximo}).`,
    'fundo-fica': 'Escolha se o fundo fica acima ou abaixo da rua.',
  }[erro] || 'Confira os números.';
}

function lerLote(e, v) {
  if (!v) return;
  const f = lerNumero(v.frente);
  const u = lerNumero(v.fundo);
  e.frente = f === null ? null : f;
  e.fundo = u === null ? null : u;
  e.pedra = v.pedra === true;
}

/** O ângulo da tela (com o erro do aparelho descontado) para a bolha e o "agora". */
function anguloDaTela() {
  return sensor.ultimo === null ? null : N.corrigir(sensor.ultimo, erroDoAparelho());
}

function ligarAoVivo(raiz) {
  const agora = raiz.querySelector('[data-nivel-agora]');
  const bolhaEl = raiz.querySelector('[data-nivel-bolha]');
  const firme = raiz.querySelector('[data-nivel-firme]');
  if (!agora) {
    sensor.aoMudar = null;
    return;
  }
  sensor.aoMudar = () => {
    const a = anguloDaTela();
    agora.textContent = textoDoAngulo(a);
    if (bolhaEl && a !== null) {
      // A bolha sobe para o lado alto: anda para o lado contrário da queda, até 10° para cada lado.
      const lado = Math.max(-1, Math.min(1, -a / 10));
      bolhaEl.style.setProperty('--nivel-lado', lado.toFixed(3));
    }
    if (firme && sensor.recentes.length >= N.LEITURAS_MINIMAS) {
      const tremendo = N.resumoDasLeituras(sensor.recentes.slice(-12)).tremendo;
      const texto = tremendo ? 'Segure parado' : 'Firme';
      if (firme.textContent !== texto) firme.textContent = texto;
      firme.dataset.tremendo = tremendo ? 'sim' : 'nao';
    }
  };
  sensor.aoMudar();
}

async function renderNivel(ctx) {
  const e = estadoDa(ctx);
  let corpo;
  if (e.passo === 'digitar') corpo = telaDigitar(e);
  else if (e.passo === 'celular') corpo = telaCelular(e);
  else if (e.passo === 'mangueira') corpo = telaMangueira(e);
  else if (e.passo === 'lote') corpo = telaLote(e);
  else if (e.passo === 'resultado') corpo = telaResultado(e);
  else corpo = telaInicio(e);

  ctx.mostrar(html`<div class="pilha nivel" data-nivel data-passo="${e.passo}" data-sensor="${sensor.situacao}">${corpo}</div>`);

  if (e.passo === 'celular' && sensor.situacao === 'ok') {
    ouvir();
    ligarAoVivo(ctx.raiz);
  }
  ctx.aoSair(() => pararDeOuvir());

  const ir = (passo) => {
    e.passo = passo;
    e.erro = null;
    ctx.atualizar();
  };

  /** Uma medida do sensor (o botão fica ocupado enquanto junta). */
  const medirUmaVez = async (el) => {
    if (sensor.situacao !== 'ok') return null;
    ouvir();
    const rotulo = el ? el.querySelector('span') : null;
    if (rotulo) rotulo.textContent = 'Medindo... segure parado';
    const r = await juntarLeituras();
    return r;
  };

  ctx.acoes({
    escolher: (el) => {
      const m = el.dataset.metodo;
      if (!N.METODOS.includes(m)) return;
      e.metodo = m;
      e.recado = null;
      ir(m === 'digitado' ? 'digitar' : m);
    },
    'voltar-inicio': () => ir('inicio'),
    'ver-resultado': () => ir('resultado'),
    digitado: (form, evento, v) => {
      const d = N.desnivelValido(lerNumero(v.desnivel));
      if (d === null) {
        e.erro = { campo: 'desnivel', texto: `Escreva o desnível em metros, de 0 a ${N.LIMITES.desnivelMaximo}.` };
        ctx.atualizar();
        return;
      }
      e.metodo = 'digitado';
      e.desnivel = d;
      ir('lote');
    },
    mangueira: (form, evento, v) => {
      const alto = lerNumero(v.alto);
      const baixo = lerNumero(v.baixo);
      e.alto = alto;
      e.baixo = baixo;
      const vale = (n) => n !== null && n >= 0 && n <= N.LIMITES.mangueiraMaxima;
      if (!vale(alto)) e.erro = { campo: 'alto', texto: 'Escreva a medida A em centímetros.' };
      else if (!vale(baixo)) e.erro = { campo: 'baixo', texto: 'Escreva a medida B em centímetros.' };
      else {
        const r = N.desnivelDaMangueira(alto, baixo);
        if (r.ok) {
          e.metodo = 'mangueira';
          e.desnivel = r.desnivel;
          ir('lote');
          return;
        }
        e.erro = {
          campo: 'mangueira',
          texto: r.erro === 'invertido'
            ? 'B ficou menor que A. Confira se A é o ponto alto e B o ponto baixo.'
            : `Deu mais de ${N.LIMITES.desnivelMaximo} m de desnível. Confira as medidas, ou procure um profissional.`,
        };
      }
      ctx.atualizar();
    },
    // O iPhone só pergunta com o toque: pedirSensor chama requestPermission na hora, antes de qualquer espera.
    'ligar-sensor': async () => {
      const pedido = pedirSensor();
      sensor.situacao = 'esperando';
      const s = await pedido;
      if (s !== 'ok') {
        sensor.situacao = s;
        ctx.atualizar();
        return;
      }
      ouvir();
      const chegou = await esperarLeitura(2500);
      sensor.situacao = chegou ? 'ok' : 'sem';
      if (!chegou) pararDeOuvir();
      ctx.atualizar();
    },
    'tentar-sensor': () => {
      sensor.situacao = 'desconhecida';
      ctx.atualizar();
    },
    medir: async (el) => {
      const r = await medirUmaVez(el);
      if (!r) return;
      if (r.ok) {
        e.medidas.push(r.angulo);
        e.recado = e.medidas.length < N.MEDIDAS_DO_CELULAR
          ? { tipo: 'ok', texto: `Medida ${e.medidas.length} guardada: ${textoDoAngulo(N.corrigir(r.angulo, erroDoAparelho()))}.` }
          : null;
      } else {
        e.recado = { tipo: 'alerta', texto: recadoDaLeitura(r) || TEXTOS.poucaLeitura };
      }
      e.conta = null;
      ctx.atualizar();
    },
    'apagar-medida': (el) => {
      const i = Number(el.dataset.i);
      if (Number.isInteger(i) && i >= 0 && i < e.medidas.length) e.medidas.splice(i, 1);
      e.conta = null;
      e.recado = null;
      e.erro = null;
      ctx.atualizar();
    },
    'calcular-celular': (form, evento, v) => {
      const comprimento = lerNumero(v.comprimento);
      e.comprimento = comprimento;
      if (N.ladoValido(comprimento) === null) {
        e.conta = null;
        e.erro = { campo: 'comprimento', texto: `Escreva o comprimento em metros (de ${N.LIMITES.ladoMinimo} a ${N.LIMITES.ladoMaximo}).` };
        ctx.atualizar();
        return;
      }
      // As medidas ficam como o sensor leu; o erro do aparelho (calibração) é descontado aqui, pelo núcleo.
      const c = N.desnivelDoCelular({ medidas: e.medidas, comprimento, erroDoAparelho: erroDoAparelho() });
      e.conta = c;
      e.erro = c.ok ? null : {
        campo: 'celular',
        texto: c.erro === 'sentidos' ? TEXTOS.sentidos
          : c.erro === 'desnivel-alto' ? `Deu mais de ${N.LIMITES.desnivelMaximo} m. Confira o comprimento, ou procure um profissional.`
            : 'Não deu para fazer a conta. Apague as medidas e meça de novo.',
      };
      ctx.atualizar();
    },
    'mudar-comprimento': () => {
      e.conta = null;
      ctx.atualizar();
    },
    'seguir-celular': () => {
      if (!e.conta || !e.conta.ok) return;
      e.metodo = 'celular';
      e.desnivel = Math.round(e.conta.desnivel * 100) / 100;
      ir('lote');
    },
    calibrar: () => {
      e.calibrando = 'ida';
      e.ida = null;
      e.recado = null;
      ctx.atualizar();
    },
    'calibrar-ida': async (el) => {
      const r = await medirUmaVez(el);
      if (!r) return;
      if (r.ok) {
        e.ida = r.angulo;
        e.calibrando = 'volta';
        e.recado = null;
      } else e.recado = { tipo: 'alerta', texto: recadoDaLeitura(r) || TEXTOS.poucaLeitura };
      ctx.atualizar();
    },
    'calibrar-volta': async (el) => {
      const r = await medirUmaVez(el);
      if (!r) return;
      if (!r.ok) {
        e.recado = { tipo: 'alerta', texto: recadoDaLeitura(r) || TEXTOS.poucaLeitura };
        ctx.atualizar();
        return;
      }
      const c = N.calibrar(e.ida, r.angulo);
      e.calibrando = null;
      e.ida = null;
      if (c.ok) {
        dados.local.gravar(CHAVE_DA_CALIBRACAO, { erro: Math.round(c.erro * 100) / 100 });
        // As medidas feitas antes valem com o erro novo: refaça.
        e.medidas = [];
        e.conta = null;
        e.recado = { tipo: 'ok', texto: 'Celular calibrado. Agora faça as medidas.' };
      } else {
        e.recado = { tipo: 'alerta', texto: 'As duas medidas ficaram muito diferentes. Calibre de novo, sem mexer a tábua.' };
      }
      ctx.atualizar();
    },
    'tirar-calibracao': () => {
      dados.local.apagar(CHAVE_DA_CALIBRACAO);
      e.medidas = [];
      e.conta = null;
      e.recado = null;
      ctx.atualizar();
    },
    como: (el) => {
      const form = el.closest('form');
      if (form) lerLote(e, lerFormulario(form));
      e.como = el.dataset.valor === 'rua' ? 'rua' : 'meio';
      if (e.erro && e.erro.campo === 'fundo-fica') e.erro = null;
      ctx.atualizar();
    },
    'fundo-fica': (el) => {
      const form = el.closest('form');
      if (form) lerLote(e, lerFormulario(form));
      e.fundoFica = el.dataset.valor === 'abaixo' ? 'abaixo' : 'acima';
      if (e.erro && e.erro.campo === 'fundo-fica') e.erro = null;
      ctx.atualizar();
    },
    lote: (form, evento, v) => {
      lerLote(e, v);
      const r = N.montarResultado({
        frente: e.frente, fundo: e.fundo, desnivel: e.desnivel, como: e.como, fundoFica: e.fundoFica, metodo: e.metodo, pedra: e.pedra,
      });
      if (!r.ok) {
        if (r.erro === 'desnivel' || r.erro === 'metodo') {
          ir('inicio');
          return;
        }
        e.erro = { campo: r.erro, texto: textoDoErroDoLote(r.erro) };
        ctx.atualizar();
        return;
      }
      e.resultado = r.resultado;
      dados.local.gravar(CHAVE_DO_RESULTADO, r.resultado);
      ir('resultado');
    },
    'medir-de-novo': () => {
      e.medidas = [];
      e.conta = null;
      e.recado = null;
      e.alto = null;
      e.baixo = null;
      ir('inicio');
    },
    'mudar-lote': () => ir('lote'),
  });
}

export const rotas = [
  { padrao: /^nivel$/, titulo: TEXTOS.titulo, simulado: false, exemplo: false, render: renderNivel },
];
