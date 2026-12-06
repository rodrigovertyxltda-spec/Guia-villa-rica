// Barra de baixo "igual à do WhatsApp" (decisão do dono, 06/12/2026): anexo à esquerda, o campo "Escreva ou fale o
// que precisa" no meio, câmera e microfone à direita. Com texto no campo, o microfone vira "Enviar".
// Fica só na tela inicial e no Resumo da obra (js/app.js desenha pela rota: `barraDeBaixo`).
//
// - Texto enviado: o app entende o que a pessoa quer (IA quando ligada; senão as regras: leitor da frase da obra,
//   leitor de pedido e a Consulta) e mostra "Entendi assim" com o botão certo. Nada é gravado antes de a pessoa
//   confirmar na tela de destino. O texto que vai para a IA passa pelo filtro de CPF, telefone, e-mail e Pix.
// - Câmera e anexo: pergunta "O que é esta foto?" (ou "este arquivo") e leva para a tela certa.
// - "Obra: <nome>" com "Trocar" em toda pergunta: o pedido e a nota nunca vão sem o nome da obra à vista.
// - Só aparece o que o papel da pessoa na obra atual pode fazer (permissoes.contexto(obra).pode).
// O texto da pessoa (e o que a IA devolve) vai para a tela como texto, nunca como HTML.

import * as permissoes from '../../permissoes.js';
import * as obras from '../../obras.js';
import * as bases from '../../bases.js';
import * as tempo from '../../tempo.js';
import * as ia from '../../servicos/ia.js';
import { ROTULOS } from '../../nucleo/modelo.js';
import { entenderIntencao, atalhosDoTexto } from '../../nucleo/intencao.js';
import { html, cru, botao, lista, nota, folha, aviso, escolherArquivo, icone, ligar } from '../../ui.js';
import { botaoDoMicrofone, linhaDaVoz } from '../voz.js';
import { lerPedidoEscrito, linhasDaIA } from '../compras/texto.js';
import { lerDaObra, textoDaLinha } from '../compras/comum.js';
import { entenderComIA, LEITURA } from '../compras/organizado.js';
import { prepararPedido, nomesDasPessoasDaObra, nomesDasPessoasDaConta } from '../compras/pedidos.js';
import { perguntarNaConsulta } from '../consulta.js';
import { numeroDeTela } from '../obra/medidas.js';
import { tipoDoArquivo } from '../revisoes/acoes.js';
import { obraAtual, escolherObra } from './obra-atual.js';
import { contextoDaObra, iconesDaObra } from './icones.js';
import { guardarPendente } from './pendentes.js';
import { pensandoEm, linhaDePrivacidade, TEXTO_TENTAR } from '../ia-selo.js';

/** Textos da barra (os mesmos nos testes). */
export const TEXTOS_DA_BARRA = Object.freeze({
  campo: 'Escreva ou fale o que precisa',
  entendi: 'Entendi assim',
  escolher: 'O que você quer fazer?',
  foto: 'O que é esta foto?',
  arquivo: 'O que é este arquivo?',
  pensando: 'Pensando...',
  semObra: 'Escolha a obra antes, ou crie uma.',
  papel: 'O seu papel nesta obra não faz isso.',
  fechada: 'Esta obra está fechada. Escolha outra obra.',
  fechadaSemOutra: 'Esta obra está fechada. Para isso, crie uma obra nova.',
  soFoto: 'Com o seu papel, aqui vai foto (do material ou da obra). PDF de nota, de projeto e de documento fica com quem cuida disso.',
});

// Desenho do clipe do anexo (escrito aqui, não vem de fora).
const ICONE_CLIPE = '<svg class="icone" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 11.5l-7.8 7.8a5 5 0 01-7.1-7.1l8.5-8.5a3.3 3.3 0 014.7 4.7l-8.5 8.5a1.7 1.7 0 01-2.4-2.4L15 6.9"/></svg>';

const ID_DO_CAMPO = 'barra-texto';
const LINHAS_DO_CAMPO = 4;

// ───────────────────────── a barra ─────────────────────────

function htmlDaBarra() {
  return html`<form class="zap" data-acao="barra-enviar" data-voz-grupo novalidate>
    <p class="zap-estado" data-barra-estado role="status" aria-live="polite" hidden></p>
    <p class="voz-estado zap-estado" data-voz-estado role="status" aria-live="polite" hidden></p>
    <div class="zap-pensando" data-barra-pensando></div>
    <div class="zap-linhas" data-barra-linhas>${linhaDaVoz()}<span data-barra-privacidade></span></div>
    <div class="zap-linha">
      <button class="zap-botao" type="button" data-acao="barra-anexo" aria-label="Anexar arquivo" title="Anexar arquivo">${cru(ICONE_CLIPE)}</button>
      <div class="zap-campo">
        <label class="so-leitor" for="${ID_DO_CAMPO}">${TEXTOS_DA_BARRA.campo}</label>
        <textarea class="zap-texto" id="${ID_DO_CAMPO}" name="mensagem" rows="1" maxlength="500" autocomplete="off" enterkeyhint="send" placeholder="${TEXTOS_DA_BARRA.campo}"></textarea>
      </div>
      <button class="zap-botao" type="button" data-acao="barra-camera" aria-label="Tirar foto" title="Tirar foto">${icone('camera')}</button>
      <span class="zap-voz">${botaoDoMicrofone(ID_DO_CAMPO)}</span>
      <button class="zap-botao zap-enviar" type="submit" aria-label="Enviar" title="Enviar">${icone('enviar')}</button>
    </div>
  </form>`;
}

/** Altura da barra e o teclado aberto: a tela de cima ganha espaço embaixo para o último item não ficar escondido. */
function acompanharAltura(barra) {
  // Na raiz da página: a tela (espaço embaixo) e os avisos rápidos (ficam acima da barra) usam a medida.
  const raiz = document.documentElement;
  const medir = () => {
    if (!barra.isConnected || barra.hidden) return;
    raiz.style.setProperty('--altura-da-barra-zap', `${Math.ceil(barra.getBoundingClientRect().height)}px`);
  };
  let observador = null;
  if (typeof ResizeObserver === 'function') {
    observador = new ResizeObserver(medir);
    observador.observe(barra);
  }
  medir();
  // Teclado aberto: com visualViewport, a barra sobe junto (fica logo acima do teclado).
  const vv = window.visualViewport;
  const aoMudarJanela = () => {
    const teclado = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    raiz.style.setProperty('--teclado', `${teclado}px`);
  };
  if (vv) {
    vv.addEventListener('resize', aoMudarJanela);
    vv.addEventListener('scroll', aoMudarJanela);
  }
  barra.addEventListener('barra-saiu', () => {
    if (observador) observador.disconnect();
    if (vv) {
      vv.removeEventListener('resize', aoMudarJanela);
      vv.removeEventListener('scroll', aoMudarJanela);
    }
    raiz.style.removeProperty('--teclado');
    raiz.style.removeProperty('--altura-da-barra-zap');
  }, { once: true });
}

function ajustarCampo(form) {
  const campo = form.querySelector('textarea');
  if (!campo) return;
  form.toggleAttribute('data-com-texto', campo.value.trim() !== '');
  // Vazio: a altura de uma linha (o texto de exemplo, mais comprido em 360 px, não faz o campo crescer).
  if (!campo.value) {
    campo.style.removeProperty('height');
    return;
  }
  // O campo cresce até 4 linhas (como no WhatsApp); passando disso, rola.
  campo.style.height = 'auto';
  const linha = parseFloat(getComputedStyle(campo).lineHeight) || 22;
  const maximo = linha * LINHAS_DO_CAMPO + 16;
  campo.style.height = `${Math.min(campo.scrollHeight, maximo)}px`;
}

function mostrarEstado(barra, texto) {
  const el = barra.querySelector('[data-barra-estado]');
  if (!el) return;
  el.textContent = texto || '';
  el.hidden = !texto;
}

/**
 * Desenha a barra no elemento (o #barra da casca) e liga os toques. Chamada por js/app.js na tela inicial e no Resumo.
 * @param {HTMLElement} barra
 * @param {{rota: string, obraId: string|null, ir: (rota: string) => void}} info
 */
export function desenharBarra(barra, info) {
  barra.innerHTML = htmlDaBarra().toString();
  const form = barra.querySelector('form');
  const campo = form.querySelector('textarea');
  const ir = (rota) => {
    campo.value = '';
    ajustarCampo(form);
    info.ir(rota);
  };
  campo.addEventListener('input', () => ajustarCampo(form));
  campo.addEventListener('keydown', (evento) => {
    // Enter envia (Shift+Enter quebra a linha).
    if (evento.key === 'Enter' && !evento.shiftKey && !evento.isComposing) {
      evento.preventDefault();
      if (campo.value.trim()) form.requestSubmit();
    }
  });
  acompanharAltura(barra);
  // Com a IA ligada, a linha de privacidade: o que se manda pela barra vai para o Claude.
  iaLigadaAgora().then((ligada) => {
    const lugar = barra.querySelector('[data-barra-privacidade]');
    if (ligada && lugar && lugar.isConnected) lugar.innerHTML = linhaDePrivacidade().toString();
  });
  // Saindo da tela, a pergunta à IA que ainda não voltou para (a trava "uma por vez" do js/servicos/ia.js solta).
  const saida = new AbortController();
  barra.addEventListener('barra-saiu', () => saida.abort(), { once: true });
  let ocupada = false;
  const vez = async (fn) => {
    if (ocupada) return;
    ocupada = true;
    try {
      await fn();
    } finally {
      ocupada = false;
      mostrarEstado(barra, '');
    }
  };
  ligar(barra, {
    'barra-enviar': (el, evento, valores) => vez(async () => {
      const texto = String(valores.mensagem || '').trim();
      if (!texto) {
        campo.focus();
        return;
      }
      await entenderTexto(texto, { barra, ir, sinal: saida.signal });
    }),
    'barra-camera': () => {
      // A câmera abre direto do toque (sem esperar nada antes).
      const escolha = escolherArquivo({ aceita: 'image/*', camera: true });
      vez(async () => {
        const arquivo = await escolha;
        if (arquivo) await perguntarArquivo(arquivo, { camera: true, ir });
      });
    },
    'barra-anexo': () => {
      const escolha = escolherArquivo({ aceita: 'image/*,application/pdf,.pdf' });
      vez(async () => {
        const arquivo = await escolha;
        if (arquivo) await perguntarArquivo(arquivo, { camera: false, ir });
      });
    },
  });
}

// ───────────────────────── a obra da pergunta ─────────────────────────

/** A obra atual com as permissões de quem age nela: { atual, todas, perm, ctx } (ctx null sem obra atual). */
async function obraDaPergunta() {
  const { atual, todas } = await obraAtual();
  const perm = atual ? await permissoes.contexto(atual.obra.id) : null;
  const ctx = perm && perm.obra && perm.atuante ? contextoDaObra(perm) : null;
  return { atual, todas, perm, ctx };
}

/** Há outra obra aberta para onde trocar (a folha "Trocar" só lista as abertas). */
function temOutraAberta(ctx, todas) {
  return todas.some((t) => t.obra.situacao !== 'fechada' && (!ctx || t.obra.id !== ctx.obraId));
}

function linhaDaObra(ctx, todas) {
  if (!ctx) {
    return html`<div class="obra-do-destino" data-obra-da-pergunta="">${nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.semObra })}</div>`;
  }
  return html`<div class="obra-do-destino" data-obra-da-pergunta="${ctx.obraId}">
    <p class="obra-do-destino-nome"><span class="mudo">Obra:</span> <strong>${ctx.obra.nome || 'Obra sem nome'}</strong></p>
    ${temOutraAberta(ctx, todas) ? botao({ rotulo: 'Trocar', acao: 'trocar', tipo: 'texto' }) : ''}
  </div>`;
}

/**
 * Por que a pessoa não pode fazer isto nesta obra: obra fechada (com "Trocar" na linha da obra, ou "Criar obra" sem
 * outra aberta) ou o papel dela.
 */
function semPermissao(ctx, todas) {
  if (ctx && ctx.obra.situacao === 'fechada') {
    if (temOutraAberta(ctx, todas)) return nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.fechada });
    return html`${nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.fechadaSemOutra })}<div class="folha-acoes">${botao({ rotulo: 'Criar obra', acao: 'criar-obra', icone: 'mais', largo: true })}</div>`;
  }
  return nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.papel });
}

function botoesSemObra(todas) {
  return html`<div class="folha-acoes">
    ${todas.length ? botao({ rotulo: 'Escolher a obra', acao: 'trocar', icone: 'obra', largo: true }) : ''}
    ${botao({ rotulo: 'Criar obra', acao: 'criar-obra', icone: 'mais', tipo: todas.length ? 'secundario' : 'primario', largo: true })}
  </div>`;
}

/** Abre a folha "Trocar de obra" e, com a obra escolhida, roda `depois` (que monta a pergunta de novo). */
async function trocarEDepois(todas, atualId, depois, ir) {
  const id = await escolherObra({ todas: todas.filter((t) => t.obra.situacao !== 'fechada'), atualId });
  if (id === 'nova-obra') {
    ir('nova-obra');
    return;
  }
  if (id) await depois();
}

// ───────────────────────── o texto ─────────────────────────

function resumoDaObraNova(leitura) {
  const partes = [];
  const entendido = (leitura.lido && leitura.lido.entendido) || {};
  for (const def of leitura.campos || []) {
    const v = entendido[def.campo];
    if (v === undefined || v === null || v === '') continue;
    if (typeof v === 'number') partes.push(`${def.rotulo}: ${numeroDeTela(v)}${def.unidade ? ` ${def.unidade}` : ''}`);
    else if (def.campo === 'padrao') partes.push(`Padrão ${ROTULOS.padrao?.[v] || v}`);
  }
  const nome = leitura.modelo ? leitura.modelo.nome : (leitura.lido && leitura.lido.citado ? `Sem modelo pronto: ${leitura.lido.citado}` : 'Tipo de obra a escolher');
  return { nome, partes };
}

async function iaLigadaAgora() {
  try {
    return (await ia.estado()).ligada === true;
  } catch {
    return false;
  }
}

/** Alguma linha é material conhecido: item da lista da obra ou material do catálogo que o leitor não pediu para conferir. */
function temMaterialConhecido(linhas) {
  return Array.isArray(linhas) && linhas.some((l) => l && ((typeof l.item === 'string' && l.item) || (typeof l.material === 'string' && l.material && !l.confira)));
}

/**
 * Entende o texto e abre "Entendi assim". Exportada para os testes.
 * @param {string} texto
 * @param {{barra?: HTMLElement, ir: (rota: string) => void}} o
 */
export async function entenderTexto(texto, o) {
  const { atual, todas, ctx } = await obraDaPergunta();
  const itens = ctx ? (await lerDaObra(ctx.obraId, ['itens'])).itens : [];
  const hoje = tempo.diaLocal();
  const catalogo = await bases.materiaisOuNada();
  const [leituraDaObra, pedido] = await Promise.all([obras.lerFrase(texto), Promise.resolve(lerPedidoEscrito(texto, itens, hoje, catalogo))]);
  let tipo = entenderIntencao(texto, { linhasDoPedido: pedido.linhas, tipoDaObra: leituraDaObra.lido.tipo, citado: leituraDaObra.lido.citado });
  const podePedir = Boolean(ctx && ctx.pode('pedirMaterial'));
  const resultado = { tipo, texto, leituraDaObra, entendidoDaIA: null, linhas: pedido.linhas, paraQuando: pedido.paraQuando, urgente: pedido.urgente, leitura: LEITURA.regras, aviso: '' };

  // Com a IA ligada: a frase da obra e o pedido vão para a IA (já sem CPF, telefone, e-mail, Pix e nome de pessoa).
  // "Pensando..." na barra e, depois de 3 s, o "Parar" (parar acaba sem aviso: as regras leem).
  if (await iaLigadaAgora()) {
    if (o.barra) mostrarEstado(o.barra, TEXTOS_DA_BARRA.pensando);
    const lugar = o.barra ? () => o.barra.querySelector('[data-barra-pensando]') : null;
    const vez = lugar ? pensandoEm(lugar) : null;
    const ganchos = {
      ...(o.sinal ? { sinal: o.sinal } : {}),
      ...(vez ? {
        aoComecar: (p) => {
          mostrarEstado(o.barra, '');
          vez.aoComecar(p);
        },
        aoTerminar: vez.aoTerminar,
      } : {}),
    };
    if (tipo === 'obra') {
      const [modelos, composicoes, pessoas] = await Promise.all([bases.modelos(), bases.composicoes(), nomesDasPessoasDaConta()]);
      const r = await ia.entenderFrase(texto, modelos, { composicoes, pessoas, ...ganchos });
      if (r && r.ok && r.entendido) {
        resultado.entendidoDaIA = r.entendido;
        resultado.leituraDaObra = await obras.lerEntendido(r.entendido);
        resultado.leitura = LEITURA.ia;
      } else if (r && r.aviso) {
        resultado.aviso = r.aviso;
        resultado.tentarDepois = Boolean(r.tentarDepois);
      }
    } else if ((tipo === 'pedido' || tipo === null) && podePedir) {
      const pessoas = await nomesDasPessoasDaObra(ctx.obraId);
      if (o.barra) mostrarEstado(o.barra, '');
      const r = await entenderComIA(texto, itens, pessoas, { catalogo, ...(lugar ? { lugar } : {}), ...(o.sinal ? { sinal: o.sinal } : {}) });
      if (r.ok) {
        resultado.linhas = linhasDaIA(r.linhas, itens, catalogo).map((l) => ({ ...l, iaSimulada: r.simulado }));
        if (!resultado.paraQuando && r.dia) resultado.paraQuando = r.dia;
        if (r.urgente) resultado.urgente = true;
        resultado.leitura = LEITURA.ia;
        tipo = 'pedido';
        resultado.tipo = tipo;
      } else if (tipo === 'pedido' && r.aviso) {
        resultado.aviso = r.aviso;
        resultado.tentarDepois = Boolean(r.tentarDepois);
      }
    }
    if (o.barra) mostrarEstado(o.barra, '');
  }
  // Sem saber o que é: atalhos para as telas da obra de que o texto fala ("fechar a semana", "pagar o pedreiro"),
  // só as que o papel da pessoa abre.
  if (!resultado.tipo && ctx) {
    const ids = atalhosDoTexto(texto);
    resultado.atalhos = ids.length ? (await iconesDaObra(ctx)).filter((i) => ids.includes(i.id)) : [];
  }
  // Saiu da tela enquanto a IA pensava: não abre nada por cima da outra tela.
  if (o.sinal && o.sinal.aborted) return;
  abrirEntendi(resultado, { atual, todas, ctx, o });
}

function irParaObraNova(resultado, ir) {
  obras.guardarRascunho(resultado.entendidoDaIA
    ? { frase: resultado.texto, origem: 'ia', entendido: resultado.entendidoDaIA }
    : { frase: resultado.texto });
  ir('nova-obra');
}

function abrirEntendi(resultado, { atual, todas, ctx, o }) {
  const { tipo, texto } = resultado;
  const ir = o.ir;
  const podePedir = Boolean(ctx && ctx.pode('pedirMaterial'));
  // A Consulta é de quem abre a obra inteira (o contador vê só a parte dele).
  const podePerguntar = Boolean(ctx && ctx.papel !== 'contador');
  const comIA = resultado.leitura === LEITURA.ia;
  // Falha passageira da IA ("tente de novo depois"): o botão "Tentar de novo" pergunta outra vez, com o mesmo texto.
  const tentar = !comIA && resultado.aviso && resultado.tentarDepois
    ? html`<div class="folha-acoes" data-entendi-tentar>${botao({ rotulo: TEXTO_TENTAR, acao: 'tentar-ia', tipo: 'secundario', largo: true })}</div>`
    : '';
  const linhaDaLeitura = html`<p class="mudo pequeno" data-entendi-leitura>${comIA ? 'Lido pela IA, confira.' : `${resultado.aviso ? `${resultado.aviso} ` : ''}${LEITURA.regras}`}</p>${tentar}`;
  let corpo;
  if (tipo === 'obra') {
    const { nome, partes } = resumoDaObraNova(resultado.leituraDaObra);
    // O texto também deu material conhecido (da lista da obra ou do catálogo, não só a frase inteira como linha solta):
    // "É um pedido" leva as linhas para o pedido.
    const ehPedido = podePedir && temMaterialConhecido(resultado.linhas);
    corpo = html`<div class="pilha-p" data-entendi="obra">
      <p class="rotulo">Obra nova</p>
      <p class="forte" data-entendi-resumo>${nome}</p>
      ${partes.length ? html`<ul class="entendi-lista">${partes.map((p) => html`<li>${p}</li>`)}</ul>` : ''}
      ${linhaDaLeitura}
      <div class="folha-acoes">${botao({ rotulo: 'Conferir e criar a obra', acao: 'ir-obra', icone: 'avancar', largo: true })}</div>
      ${ehPedido ? html`<div class="folha-acoes" data-entendi-e-pedido>${botao({ rotulo: 'É um pedido', acao: 'e-pedido', icone: 'carrinho', tipo: 'secundario', largo: true })}</div>` : ''}
    </div>`;
  } else if (tipo === 'pedido') {
    corpo = html`<div class="pilha-p" data-entendi="pedido">
      ${linhaDaObra(ctx, todas)}
      <p class="rotulo">Pedido de material</p>
      <ul class="entendi-lista" data-entendi-linhas>${resultado.linhas.map((l) => html`<li>${textoDaLinha(l)}${l.foraDaLista ? html` <span class="mudo pequeno">(fora da lista)</span>` : ''}</li>`)}</ul>
      ${resultado.urgente ? html`<p class="forte">Urgente: para hoje</p>` : ''}
      ${linhaDaLeitura}
      ${!ctx ? botoesSemObra(todas) : (podePedir
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Conferir o pedido', acao: 'ir-pedido', icone: 'avancar', largo: true })}</div>`
    : semPermissao(ctx, todas))}
      ${ctx && resultado.leituraDaObra?.lido?.tipo
    ? html`<div class="folha-acoes" data-entendi-e-obra>${botao({ rotulo: 'É uma obra nova', acao: 'escolha-obra', icone: 'obra', tipo: 'secundario', largo: true })}</div>`
    : ''}
    </div>`;
  } else if (tipo === 'compra') {
    // Compra já feita: vai para "Comprei" (registrar com a nota), não vira pedido.
    const podeComprar = Boolean(ctx && ctx.pode('registrarCompra'));
    corpo = html`<div class="pilha-p" data-entendi="compra">
      ${linhaDaObra(ctx, todas)}
      <p class="rotulo">Compra feita</p>
      <p class="forte" data-entendi-compra>${texto}</p>
      ${!ctx ? botoesSemObra(todas) : (podeComprar
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Registrar em "Comprei"', acao: 'ir-comprei', icone: 'avancar', largo: true })}</div>`
    : semPermissao(ctx, todas))}
    </div>`;
  } else if (tipo === 'pergunta') {
    corpo = html`<div class="pilha-p" data-entendi="pergunta">
      ${linhaDaObra(ctx, todas)}
      <p class="rotulo">Pergunta</p>
      <p class="forte" data-entendi-pergunta>${texto}</p>
      ${!ctx ? botoesSemObra(todas) : (podePerguntar
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Procurar na obra', acao: 'ir-consulta', icone: 'avancar', largo: true })}</div>`
    : semPermissao(ctx, todas))}
    </div>`;
  } else {
    corpo = html`<div class="pilha-p" data-entendi="escolher">
      ${linhaDaObra(ctx, todas)}
      <p class="forte">${TEXTOS_DA_BARRA.escolher}</p>
      <p class="mudo" data-entendi-texto>${texto}</p>
      ${lista([
    podePedir ? { titulo: 'Pedir material', sub: 'Vira um pedido para conferir', icone: 'carrinho', acao: 'escolha-pedir' } : null,
    { titulo: 'Criar obra', sub: 'O texto vira a frase da obra', icone: 'obra', acao: 'escolha-obra' },
    podePerguntar ? { titulo: 'Perguntar', sub: 'Procura na obra: projeto, guias e lista', icone: 'info', acao: 'escolha-perguntar' } : null,
    ...(resultado.atalhos || []).map((a) => ({ titulo: a.rotulo, sub: 'Abre a tela da obra', icone: a.icone, acao: 'ir-atalho', dados: { rota: a.rota } })),
  ].filter(Boolean))}
    </div>`;
  }
  const f = folha({
    titulo: tipo ? TEXTOS_DA_BARRA.entendi : TEXTOS_DA_BARRA.escolher,
    conteudo: html`<div class="pilha entendi" data-entendi-assim="${tipo || 'escolher'}">${corpo}
      ${botao({ rotulo: 'Voltar', acao: 'fechar-entendi', tipo: 'secundario', largo: true })}</div>`,
    acoes: {
      'fechar-entendi': () => f.fechar(null),
      'tentar-ia': async () => {
        if (!tentar) return;
        f.fechar(null);
        await entenderTexto(texto, o);
      },
      trocar: async () => {
        f.fechar(null);
        await trocarEDepois(todas, atual ? atual.obra.id : null, () => entenderTexto(texto, o), ir);
      },
      'criar-obra': () => {
        f.fechar(null);
        irParaObraNova({ ...resultado, entendidoDaIA: null }, ir);
      },
      'ir-obra': () => {
        f.fechar(null);
        irParaObraNova(resultado, ir);
      },
      'ir-pedido': async () => {
        if (!ctx || !podePedir) return;
        f.fechar(null);
        await prepararPedido(ctx.obraId, { linhas: resultado.linhas, paraQuando: resultado.paraQuando, urgente: resultado.urgente, leitura: resultado.leitura });
        ir(`obra-${ctx.obraId}-pedir`);
      },
      // Lido como obra nova, mas a pessoa diz que é pedido: as linhas que as regras leram vão para o pedido (a IA, se
      // estava ligada, leu a frase como obra; as linhas são das regras).
      'e-pedido': async () => {
        if (!ctx || !podePedir || !temMaterialConhecido(resultado.linhas)) return;
        f.fechar(null);
        await prepararPedido(ctx.obraId, { linhas: resultado.linhas, paraQuando: resultado.paraQuando, urgente: resultado.urgente, leitura: LEITURA.regras });
        ir(`obra-${ctx.obraId}-pedir`);
      },
      'ir-comprei': () => {
        if (!ctx || !ctx.pode('registrarCompra')) return;
        f.fechar(null);
        ir(`obra-${ctx.obraId}-comprei`);
      },
      'ir-atalho': (el) => {
        const rota = el.dataset.rota;
        if (!(resultado.atalhos || []).some((a) => a.rota === rota)) return;
        f.fechar(null);
        ir(rota);
      },
      'ir-consulta': () => {
        if (!ctx) return;
        f.fechar(null);
        perguntarNaConsulta(ctx.obraId, texto);
        ir(`obra-${ctx.obraId}-consulta`);
      },
      'escolha-pedir': async () => {
        if (!ctx || !podePedir) return;
        f.fechar(null);
        // Sem linha entendida, o texto vai para o campo do pedido (a pessoa ajusta e toca "Entender").
        await prepararPedido(ctx.obraId, resultado.linhas.length ? { linhas: resultado.linhas, leitura: resultado.leitura } : { texto });
        ir(`obra-${ctx.obraId}-pedir`);
      },
      'escolha-obra': () => {
        f.fechar(null);
        irParaObraNova({ ...resultado, entendidoDaIA: null }, ir);
      },
      'escolha-perguntar': () => {
        if (!ctx) return;
        f.fechar(null);
        perguntarNaConsulta(ctx.obraId, texto);
        ir(`obra-${ctx.obraId}-consulta`);
      },
    },
  });
  return f;
}

// ───────────────────────── foto e anexo ─────────────────────────

function opcoesDoArquivo(ctx, arquivo, { camera }) {
  const imagem = /^image\//.test(arquivo.type || '');
  const pdf = tipoDoArquivo(arquivo) === 'pdf';
  if (!ctx) return [];
  return [
    ctx.pode('registrarCompra') && (imagem || pdf) ? { valor: 'nota', titulo: 'Nota de compra', sub: 'Vai para "Comprei" com a nota junto', icone: 'documento' } : null,
    ctx.pode('pedirMaterial') && imagem ? { valor: 'lista', titulo: 'Lista de material', sub: 'Vira um pedido por foto', icone: 'lista' } : null,
    ctx.pode('mandarFoto') && imagem ? { valor: 'foto', titulo: 'Foto da obra', sub: 'Foto de andamento de uma etapa', icone: 'camera' } : null,
    !camera && ctx.pode('publicarRevisao') && (pdf || imagem) ? { valor: 'projeto', titulo: 'Projeto', sub: 'Anexar a uma revisão de projeto', icone: 'lapis' } : null,
    !camera && ctx.pode('cuidarDocumentos') && (pdf || imagem) ? { valor: 'documento', titulo: 'Documento da obra', sub: 'Anexar a um passo da documentação', icone: 'cadeado' } : null,
  ].filter(Boolean);
}

/**
 * Pergunta o que é a foto (ou o arquivo) e leva para a tela certa. Exportada para os testes.
 * @param {File|Blob} arquivo
 * @param {{camera: boolean, ir: (rota: string) => void}} o
 */
export async function perguntarArquivo(arquivo, o) {
  const { atual, todas, ctx } = await obraDaPergunta();
  const imagem = /^image\//.test(arquivo.type || '');
  const pdf = tipoDoArquivo(arquivo) === 'pdf';
  if (!imagem && !pdf) {
    aviso('Escolha uma foto ou um PDF.', { tipo: 'erro' });
    return null;
  }
  const opcoes = opcoesDoArquivo(ctx, arquivo, o);
  const endereco = imagem ? URL.createObjectURL(arquivo) : null;
  const nome = String(arquivo.name || (imagem ? 'foto' : 'arquivo.pdf')).slice(0, 120);
  let semOpcao = '';
  // PDF para quem só manda foto (o executor, o construtor): explica e deixa escolher uma foto, em vez de uma folha sem saída.
  const soFoto = Boolean(ctx && !opcoes.length && pdf && ctx.obra.situacao !== 'fechada'
    && opcoesDoArquivo(ctx, { type: 'image/jpeg' }, { camera: false }).length > 0);
  if (!ctx) semOpcao = botoesSemObra(todas);
  else if (soFoto) {
    semOpcao = html`${nota({ tipo: 'info', texto: TEXTOS_DA_BARRA.soFoto })}<div class="folha-acoes">${botao({ rotulo: 'Escolher uma foto', acao: 'escolher-foto', icone: 'camera', largo: true })}</div>`;
  } else if (!opcoes.length) semOpcao = semPermissao(ctx, todas);
  const f = folha({
    titulo: imagem && o.camera ? TEXTOS_DA_BARRA.foto : TEXTOS_DA_BARRA.arquivo,
    aoFechar: () => {
      if (endereco) URL.revokeObjectURL(endereco);
    },
    conteudo: html`<div class="pilha" data-pergunta-do-arquivo="${o.camera ? 'camera' : 'anexo'}">
      ${linhaDaObra(ctx, todas)}
      <div class="arquivo-da-barra">${endereco ? html`<img class="arquivo-da-barra-foto" src="${endereco}" alt="Foto escolhida" width="72" height="72">` : icone('documento')}<span class="mudo pequeno" data-nome-do-arquivo>${nome}</span></div>
      ${opcoes.length ? lista(opcoes.map((op) => ({ titulo: op.titulo, sub: op.sub, icone: op.icone, acao: 'tipo-do-arquivo', dados: { tipo: op.valor } }))) : semOpcao}
      ${botao({ rotulo: 'Voltar', acao: 'fechar-arquivo', tipo: 'secundario', largo: true })}
    </div>`,
    acoes: {
      'fechar-arquivo': () => f.fechar(null),
      trocar: async () => {
        f.fechar(null);
        await trocarEDepois(todas, atual ? atual.obra.id : null, () => perguntarArquivo(arquivo, o), o.ir);
      },
      'criar-obra': () => {
        f.fechar(null);
        o.ir('nova-obra');
      },
      'escolher-foto': () => {
        if (!soFoto) return;
        // O seletor abre direto do toque; a folha fecha e a foto escolhida volta para a pergunta "O que é este arquivo?".
        const escolha = escolherArquivo({ aceita: 'image/*' });
        f.fechar(null);
        return escolha.then((foto) => (foto ? perguntarArquivo(foto, { ...o, camera: false }) : null));
      },
      'tipo-do-arquivo': (el) => {
        const tipo = el.dataset.tipo;
        if (!ctx || !opcoes.some((op) => op.valor === tipo)) return;
        f.fechar(tipo);
        return levarArquivo(tipo, arquivo, ctx.obraId, o.ir);
      },
    },
  });
  return f;
}

async function levarArquivo(tipo, arquivo, obraId, ir) {
  if (tipo === 'nota') {
    guardarPendente('nota', obraId, arquivo);
    ir(`obra-${obraId}-comprei`);
  } else if (tipo === 'lista') {
    await prepararPedido(obraId, { fotos: [arquivo] });
    ir(`obra-${obraId}-pedir`);
  } else if (tipo === 'foto') {
    guardarPendente('foto-da-obra', obraId, arquivo);
    ir(`obra-${obraId}-fotografar`);
  } else if (tipo === 'projeto') {
    guardarPendente('projeto', obraId, arquivo);
    ir(`obra-${obraId}-revisoes`);
  } else if (tipo === 'documento') {
    guardarPendente('documento', obraId, arquivo);
    ir(`obra-${obraId}-documentos`);
  }
}
