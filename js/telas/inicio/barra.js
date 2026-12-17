// Barra de baixo "igual à do WhatsApp" (decisão do dono, 06/12/2026): anexo à esquerda, o campo "Escreva ou fale o
// que precisa" no meio, câmera e microfone à direita. Com texto no campo, o microfone vira "Enviar".
// Fica só na tela inicial e no Resumo da obra (js/app.js desenha pela rota: `barraDeBaixo`).
//
// O texto enviado (escrito ou falado), nesta ordem:
// 1. descrição de obra nova: na tela inicial preenche a calculadora "Quanto custa a sua obra?" (sem gravar nada) e a
//    dúvida "terreno ou construção?" aparece dentro dela; no Resumo, "Entendi assim" como antes;
// 2. pedido de material: "Entendi assim" com o pedido organizado;
// 3. pedido de ABRIR ou FAZER uma função do app, ou pergunta de número da obra (decisão do dono, 06/12/2026: "quando
//    ele perguntar, a gente consegue puxar tudo no chat"): a RESPOSTA aparece num balão logo acima da barra, como numa
//    conversa ("Achei: Planilha da obra Casa da Rua 3" com "Abrir" e até 2 opções a mais; "Gasto do mês: R$ 18.420 de
//    R$ 25.000" com "Ver a planilha"). Um toque abre. O índice das funções é js/comandos.js; as regras sem IA,
//    js/nucleo/comandos.js; com a IA ligada, ia.entenderComando escolhe só da lista FECHADA do papel da pessoa;
// 4. outra pergunta: a Consulta da obra, como antes.
// - Quem abre o quê: as MESMAS regras das telas dos grupos (js/telas/grupo.js, destinoDaFuncao). Função que o papel
//   não abre: "Essa parte não está liberada para você nesta obra.", sem valor nenhum (critério 4).
// - "Exportar" ("manda a planilha em PDF") abre a tela e toca o MESMO botão de gerar o arquivo dela; o arquivo só sai
//   quando a pessoa toca "Enviar ou salvar o arquivo". Nada é gravado nem enviado sem toque.
// - O balão some com um toque fora dele, com o "Fechar" ou quando a pessoa escreve de novo; o leitor de tela ouve a
//   resposta (aria-live). Com o campo vazio, um toque nele mostra 3 exemplos curtos que o papel da pessoa abre.
// - Câmera e anexo: pergunta "O que é esta foto?" (ou "este arquivo") e leva para a tela certa.
// - "Obra: <nome>" com "Trocar" em toda pergunta: o pedido e a nota nunca vão sem o nome da obra à vista.
// - Só aparece o que o papel da pessoa na obra atual pode fazer (permissoes.contexto(obra).pode).
// O texto da pessoa (e o que a IA devolve) vai para a tela como texto, nunca como HTML. O texto que vai para a IA
// passa pelo filtro de CPF, telefone, e-mail e Pix.

import { anexarPlanta } from '../levantamento.js';
import * as permissoes from '../../permissoes.js';
import * as obras from '../../obras.js';
import * as bases from '../../bases.js';
import * as tempo from '../../tempo.js';
import * as ia from '../../servicos/ia.js';
import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import { ROTULOS } from '../../nucleo/modelo.js';
import { semChamadoDoSeuZe, entenderIntencao, atalhosDoTexto, falaDeVideo, perguntaDaMaoDeObra, pedeProfissional, pedeOQueOAppNaoFaz, TEXTO_DO_QUE_O_APP_NAO_FAZ, linhaQueEProfissao } from '../../nucleo/intencao.js';
import { lerLazerDaFrase, falaDaAreaDeLazer, limparEntrada } from '../../nucleo/calculadora.js';
import { emEstimativa, pedidoDaEstimativa, DEPOIS_DE_INICIAR } from '../../nucleo/fase.js';
import { lerServicoDaFrase, servicoDaPerguntaDeCusto } from '../../nucleo/servico-da-frase.js';
import { estiloPelaPalavra, rotaDoEstilo } from '../../nucleo/estilos.js';
import { servicosDoModoLivre } from '../../nucleo/estimador.js';
import { painelDaObra } from '../../nucleo/painel.js';
import { perguntaDeEquipe, nomeDaFuncao } from '../../nucleo/equipe-prazo.js';
import { pedirPelaBarra as pedirEquipeEPrazo } from '../equipe/prazo.js';
import { previstoDaObra } from '../../nucleo/conteudo.js';
import { obraUsaExemplo } from '../../nucleo/orcamento.js';
import {
  lerComando, perguntaDeNumero, respostaDoNumero, numeroDaChave, NUMEROS, NAO_LIBERADA, nomeComAObra,
} from '../../nucleo/comandos.js';
import { comandosLigados, comandoDaChave, EXEMPLOS_DA_BARRA } from '../../comandos.js';
import { parteLigada } from '../../instalacao.js';
// O espaço da Comunidade só entra na barra quando aparece para a pessoa (desenho da Comunidade, seção 2.7). Módulo
// folha: com a chave da instalação desligada, nada mais do espaço é carregado.
import { ligadaComOEspaco } from '../../servicos/comunidade/aparece.js';
import { html, cru, botao, lista, nota, folha, aviso, escolherArquivo, icone, ligar, selo, etiqueta, ICONES } from '../../ui.js';
import { botaoDoMicrofone, linhaDaVoz, botaoGrandeDoMicrofone, caminhoDaVoz, pararDeOuvir } from '../voz.js';
import { novidadeLigada, nasceComoEstimativa } from '../../perfil.js';
import { tremer } from '../../festa.js';
import { pensandoEm, marcaLidoPelaIA, linhaDasRegras, linhaDePrivacidade, TEXTO_TENTAR } from '../ia-selo.js';
import { lerPedidoEscrito, linhasDaIA } from '../compras/texto.js';
import { lerDaObra, textoDaLinha } from '../compras/comum.js';
import { entenderComIA, LEITURA } from '../compras/organizado.js';
import { prepararPedido, nomesDasPessoasDaObra, nomesDasPessoasDaConta } from '../compras/pedidos.js';
import { perguntarNaConsulta } from '../consulta.js';
import { numeroDeTela } from '../obra/medidas.js';
import { tipoDoArquivo } from '../revisoes/acoes.js';
import { prepararObraLivre } from '../obra/livre.js';
import { obraAtual, escolherObra } from './obra-atual.js';
import { contextoDaObra, iconesDaObra } from './icones.js';
import { guardarPendente } from './pendentes.js';
import { temObraDeVerdade, pedirAoInicio, guardarIntencaoDeAnexar } from './pedido.js';
import { EVENTO_DE_PREENCHER, abrirCalculadoraRecolhida, contaParaCliente, guardarEntrada } from './calculadora.js';
import { contextoDosGrupos, destinoDaFuncao, gruposVisiveis } from '../grupo.js';
import { rotaDoPapel } from '../../app.js';

/** Textos da barra (os mesmos nos testes). */
export const TEXTOS_DA_BARRA = Object.freeze({
  campo: 'Escreva ou fale o que precisa',
  entendi: 'Entendi assim',
  escolher: 'O que você quer fazer?',
  foto: 'O que é esta foto?',
  arquivo: 'O que é este arquivo?',
  pensando: 'Pensando...',
  semObra: 'Escolha a obra antes, ou crie uma.',
  // Quem não cria obra (só trabalha em obra de outra pessoa, ou está em "ver como"): sem "ou crie uma".
  semObraSemCriar: 'Escolha a obra antes.',
  semCriar: 'Criar obra não está liberado para você aqui.',
  // A função existe para o papel, mas a obra ainda não tem o que ela mostra.
  semPrevisto: 'Esta obra não tem cronograma previsto mês a mês.',
  subSemPrevisto: 'O previsto mês a mês vem com o projeto da obra.',
  // As funções que o texto talvez peça, na folha "O que você quer fazer?".
  talvez: 'Abrir esta parte do app',
  papel: 'O seu papel nesta obra não faz isso.',
  achei: 'Achei:',
  naoLiberada: NAO_LIBERADA,
  semNumero: 'Não deu para ver esse número agora.',
  fechar: 'Fechar a resposta',
  exemplos: 'Exemplos do que dá para pedir',
  fechada: 'Esta obra está fechada. Escolha outra obra.',
  fechadaSemOutra: 'Esta obra está fechada. Para isso, crie uma obra nova.',
  // Quem não cria obra ("ver como", quem só trabalha em obra de outra pessoa): sem "crie uma obra nova".
  fechadaSemCriar: 'Esta obra está fechada.',
  // Vídeo está fora do MVP (chave `planta3d`, que também guarda os vídeos): a frase com "vídeo" não vira material nem obra.
  semVideo: 'Vídeo não faz parte desta versão do app.',
  // A rede de profissionais (chave `rede`) e o crédito estão fora desta versão: "quero contratar um arquiteto" e "quero
  // um empréstimo" não viram pedido de material (achado da conferência da junção do MVP, etapa B).
  semRede: 'Achar e contratar profissional pelo app não faz parte desta versão.',
  subSemRede: 'Quem já trabalha com você fica na equipe da obra.',
  semCredito: TEXTO_DO_QUE_O_APP_NAO_FAZ,
  soFoto: 'Com o seu papel, aqui vai foto (do material ou da obra). PDF de nota, de projeto e de documento fica com quem cuida disso.',
  // A barra "fale primeiro" da tela inicial (pedido do dono, 12/12/2026).
  falar: 'Fale o que precisa',
  escrever: 'Escrever',
  anexar: 'Anexar foto ou arquivo',
  anexarTitulo: 'Anexar',
  // Estimativa primeiro: os verbos da tela Estimativa pedidos na barra (as mesmas palavras dos botões da tela).
  estimativa: 'Estimativa',
  iniciar: 'Iniciar a obra',
  subDeIniciar: 'O app pergunta o dia em que a obra começa.',
  mandar: 'Mandar a estimativa',
  mandarParaOCliente: 'Mandar para o cliente',
  subDeMandar: 'Abre o texto pronto para mandar.',
  apagar: 'Apagar esta estimativa',
  apagarOrcamento: 'Apagar este orçamento',
  subDeApagar: 'O app pergunta antes de apagar.',
  novaEstimativa: 'Nova estimativa',
  novoOrcamento: 'Novo orçamento',
  subDaNova: 'A calculadora abre limpa.',
  prazo: 'Prazo',
  subDoPrazo: 'Em quanto tempo a obra fica pronta.',
  custoPorEtapa: 'Custo por etapa',
  subDoCusto: 'Quanto custa cada parte da obra.',
  soOTitular: 'Só quem fez a estimativa inicia ou apaga.',
  perguntarAoSeuZe: 'Perguntar ao Seu Zé',
  subDoSeuZe: 'O assistente do app tira a dúvida',
});

const ID_DO_CAMPO = 'barra-texto';
const LINHAS_DO_CAMPO = 4;

// ───────────────────────── a barra ─────────────────────────

function htmlDaBarra({ vozPrimeiro = false } = {}) {
  return html`<form class="zap" data-acao="barra-enviar" data-voz-grupo${vozPrimeiro ? cru(' data-voz-primeiro') : ''} novalidate>
    <div class="zap-balao" data-barra-balao hidden></div>
    <div class="zap-exemplos" data-barra-exemplos role="group" aria-label="${TEXTOS_DA_BARRA.exemplos}" hidden></div>
    <p class="so-leitor" data-barra-anuncio role="status" aria-live="polite"></p>
    <p class="zap-estado" data-barra-estado role="status" aria-live="polite" hidden></p>
    <p class="voz-estado zap-estado" data-voz-estado role="status" aria-live="polite" hidden></p>
    <div class="zap-pensando" data-barra-pensando></div>
    <div class="zap-linhas" data-barra-linhas>${linhaDaVoz()}<span data-barra-privacidade></span></div>
    <div class="zap-linha">
      <button class="zap-botao" type="button" data-acao="barra-anexo" aria-label="Anexar arquivo" title="Anexar arquivo">${icone('clipe')}</button>
      <div class="zap-campo">
        <label class="so-leitor" for="${ID_DO_CAMPO}">${TEXTOS_DA_BARRA.campo}</label>
        <textarea class="zap-texto" id="${ID_DO_CAMPO}" name="mensagem" rows="1" maxlength="500" autocomplete="off" enterkeyhint="send" placeholder="${TEXTOS_DA_BARRA.campo}"></textarea>
      </div>
      <button class="zap-botao" type="button" data-acao="barra-camera" aria-label="Tirar foto" title="Tirar foto">${icone('camera')}</button>
      <span class="zap-voz">${botaoDoMicrofone(ID_DO_CAMPO)}</span>
      <button class="zap-botao zap-enviar" type="submit" aria-label="Enviar" title="Enviar">${icone('enviar')}</button>
    </div>
    ${vozPrimeiro ? html`<div class="zap-fale" data-barra-fale>
      <button class="zap-botao zap-anexar" type="button" data-acao="barra-anexar" aria-label="${TEXTOS_DA_BARRA.anexar}" title="${TEXTOS_DA_BARRA.anexar}">${icone('clipe')}</button>
      ${botaoGrandeDoMicrofone(ID_DO_CAMPO, TEXTOS_DA_BARRA.falar)}
      <button class="zap-botao zap-teclado" type="button" data-acao="barra-teclado" aria-label="${TEXTOS_DA_BARRA.escrever}" title="${TEXTOS_DA_BARRA.escrever}" aria-expanded="false" aria-controls="${ID_DO_CAMPO}">${icone('lapis')}</button>
    </div>
    <div class="zap-dicas" data-barra-dicas role="group" aria-label="${TEXTOS_DA_BARRA.exemplos}" hidden></div>` : ''}
  </form>`;
}

/** Altura da barra e o teclado aberto: a tela de cima ganha espaço embaixo para o último item não ficar escondido. */
function acompanharAltura(barra) {
  // Na raiz da página: a tela (espaço embaixo) e os avisos rápidos (ficam acima da barra) usam a medida.
  const raiz = document.documentElement;
  // Com as abas de baixo (js/abas.js) à vista, a barra fica em cima delas: a medida é das duas juntas (elas somem com
  // o teclado do celular aberto, e a medida volta a ser só a da barra).
  const abas = document.getElementById('abas');
  const medir = () => {
    if (!barra.isConnected || barra.hidden) return;
    const deBaixo = abas && !abas.hidden && !raiz.classList.contains('com-teclado') ? abas.getBoundingClientRect().height : 0;
    raiz.style.setProperty('--altura-da-barra-zap', `${Math.ceil(barra.getBoundingClientRect().height + deBaixo)}px`);
  };
  let observador = null;
  if (typeof ResizeObserver === 'function') {
    observador = new ResizeObserver(medir);
    observador.observe(barra);
    if (abas) observador.observe(abas);
  }
  medir();
  // Teclado aberto: com visualViewport, a barra sobe junto (fica logo acima do teclado).
  const vv = window.visualViewport;
  const aoMudarJanela = () => {
    const teclado = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    raiz.style.setProperty('--teclado', `${teclado}px`);
    // Teclado do celular aberto: as abas de baixo saem e a barra desce para logo acima do teclado. Só pelo teclado de
    // verdade (não pelo foco no campo): mudar o lugar da barra entre apertar e soltar o dedo perderia o toque em "Enviar".
    raiz.classList.toggle('com-teclado', teclado > 80);
    requestAnimationFrame(medir);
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
    raiz.classList.remove('com-teclado');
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
  // A barra "fale primeiro" (pedido do dono, 12/12/2026): na tela inicial, o microfone grande no lugar do campo; o lápis
  // abre o campo de sempre. Nos testes de antes, só com o interruptor (abrirApp com vozPrimeiro: true).
  // No Resumo da obra, a mesma barra "fale primeiro" (revisão 3, achado 6: o mesmo jeito dentro e fora da obra).
  const vozPrimeiro = Boolean(info && (info.rota === 'inicio' || /^obra-[a-z0-9]+$/.test(String(info.rota || '')))) && novidadeLigada('vozPrimeiro');
  barra.innerHTML = htmlDaBarra({ vozPrimeiro }).toString();
  const form = barra.querySelector('form');
  const campo = form.querySelector('textarea');
  const abrirTeclado = (focar = true) => {
    if (!form.hasAttribute('data-voz-primeiro') || form.hasAttribute('data-teclado-aberto')) return;
    form.setAttribute('data-teclado-aberto', '');
    const lapis = form.querySelector('[data-acao="barra-teclado"]');
    if (lapis) lapis.setAttribute('aria-expanded', 'true');
    ajustarCampo(form);
    if (focar) campo.focus();
  };
  if (vozPrimeiro) {
    // O texto que a voz escreveu (ou o que a pessoa colou) aparece no campo, com o Enviar.
    campo.addEventListener('input', () => {
      if (campo.value.trim()) abrirTeclado(false);
    });
    // Aparelho que não ouve (sem reconhecimento de fala, ou sem internet para transcrever): o microfone grande abre o
    // campo antes, e a voz.js põe o foco nele com a linha de sempre ("Use o microfone do teclado").
    form.addEventListener('click', (evento) => {
      const grande = evento.target instanceof Element ? evento.target.closest('.voz-botao-grande') : null;
      if (!grande) return;
      if (grande.getAttribute('aria-pressed') !== 'true') tremer();
      const semRede = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (caminhoDaVoz() === 'teclado' || semRede) {
        abrirTeclado(false);
      }
    });
    mostrarDicas(barra, info.rota);
    esconderDicasAoRolar(barra, form);
  }
  const ir = (rota) => {
    campo.value = '';
    ajustarCampo(form);
    esconderRespostas(barra);
    info.ir(rota);
  };
  const limpar = () => {
    campo.value = '';
    ajustarCampo(form);
  };
  campo.addEventListener('input', () => {
    ajustarCampo(form);
    // Escreveu de novo: o balão e os exemplos somem.
    esconderRespostas(barra);
  });
  campo.addEventListener('keydown', (evento) => {
    // Enter envia (Shift+Enter quebra a linha); Esc fecha o balão.
    if (evento.key === 'Enter' && !evento.shiftKey && !evento.isComposing) {
      evento.preventDefault();
      if (campo.value.trim()) form.requestSubmit();
    } else if (evento.key === 'Escape') {
      esconderRespostas(barra);
    }
  });
  // Campo vazio e tocado: 3 exemplos curtos (só do que o papel da pessoa abre).
  campo.addEventListener('click', () => {
    if (!campo.value.trim()) mostrarExemplos(barra);
  });
  // Toque fora da barra: o balão e os exemplos somem (a barra pode ter sido trocada: o ouvinte sai junto).
  const fora = (evento) => {
    if (!form.isConnected) {
      document.removeEventListener('pointerdown', fora, true);
      return;
    }
    if (evento.target instanceof Node && barra.contains(evento.target)) return;
    esconderRespostas(barra);
  };
  document.addEventListener('pointerdown', fora, true);
  barra.addEventListener('barra-saiu', () => document.removeEventListener('pointerdown', fora, true), { once: true });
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
  const o = { barra, ir, limpar, irDireto: info.ir, sinal: saida.signal };
  ligar(barra, {
    'barra-enviar': (el, evento, valores) => vez(async () => {
      const texto = String(valores.mensagem || '').trim();
      if (!texto) {
        campo.focus();
        return;
      }
      await entenderTexto(texto, o);
    }),
    'barra-exemplo': (el) => vez(async () => {
      const ex = EXEMPLOS_DA_BARRA.find((e) => e.texto === el.dataset.exemplo);
      if (!ex) return;
      esconderRespostas(barra);
      await entenderTexto(ex.texto, o);
    }),
    'balao-abrir': (el) => {
      const opcoes = opcoesDoBalao.get(barra) || [];
      const opcao = opcoes[Number(el.dataset.opcao)];
      if (!opcao) return undefined;
      esconderRespostas(barra);
      return seguirOpcao(opcao, o);
    },
    'balao-fechar': () => {
      esconderRespostas(barra);
      campo.focus();
    },
    'barra-camera': () => {
      // A câmera abre direto do toque (sem esperar nada antes).
      const escolha = escolherArquivo({ aceita: 'image/*', camera: true });
      vez(async () => {
        const arquivo = await escolha;
        if (arquivo) await perguntarArquivo(arquivo, { camera: true, ir });
      });
    },
    'barra-dica-inicio': (el) => {
      const pedido = el.dataset.pedido;
      if (pedido === 'medir') {
        ir('medir');
        return;
      }
      pedirAoInicio(pedido);
      if (info.rota !== 'inicio') ir('inicio');
    },
    'barra-teclado': () => {
      // O lápis: a voz que estava ouvindo para, e a linha "Ouvindo…" sai (revisão 3, achado 16).
      pararDeOuvir({ semAviso: true });
      const estado = barra.querySelector('[data-voz-estado]');
      if (estado) {
        estado.textContent = '';
        estado.hidden = true;
      }
      abrirTeclado(true);
    },
    'barra-anexar': () => abrirAnexar({ ir }),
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

function linhaDaObra(ctx, todas, criaObra = true) {
  if (!ctx) {
    return html`<div class="obra-do-destino" data-obra-da-pergunta="">${nota({ tipo: 'alerta', texto: criaObra ? TEXTOS_DA_BARRA.semObra : TEXTOS_DA_BARRA.semObraSemCriar })}</div>`;
  }
  return html`<div class="obra-do-destino" data-obra-da-pergunta="${ctx.obraId}">
    <p class="obra-do-destino-nome"><span class="mudo">Obra:</span> <strong>${ctx.obra.nome || 'Obra sem nome'}</strong></p>
    ${temOutraAberta(ctx, todas) ? botao({ rotulo: 'Trocar', acao: 'trocar', tipo: 'texto' }) : ''}
  </div>`;
}

/**
 * Por que a pessoa não pode fazer isto nesta obra: obra fechada (com "Trocar" na linha da obra, ou "Criar obra" sem
 * outra aberta, só para quem cria obra: c.criaObra, como a grade) ou o papel dela.
 */
function semPermissao(ctx, todas, criaObra = true) {
  if (ctx && ctx.obra.situacao === 'fechada') {
    if (temOutraAberta(ctx, todas)) return nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.fechada });
    if (!criaObra) return nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.fechadaSemCriar });
    return html`${nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.fechadaSemOutra })}<div class="folha-acoes">${botao({ rotulo: 'Criar obra', acao: 'criar-obra', icone: 'mais', largo: true })}</div>`;
  }
  return nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.papel });
}

/** "Escolher a obra" e, para quem cria obra (c.criaObra, a mesma regra da grade), "Criar obra". */
function botoesSemObra(todas, criaObra = true) {
  if (!todas.length && !criaObra) return '';
  return html`<div class="folha-acoes">
    ${todas.length ? botao({ rotulo: 'Escolher a obra', acao: 'trocar', icone: 'trocar', largo: true }) : ''}
    ${criaObra ? botao({ rotulo: 'Criar obra', acao: 'criar-obra', icone: 'pa', tipo: todas.length ? 'secundario' : 'primario', largo: true }) : ''}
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

/**
 * As linhas do pedido sem as que são profissão ("quero um engenheiro" → "1 un de Engenheiro", fora da lista e do
 * catálogo): com a rede de profissionais desligada, profissão nunca vira material (reconferência da etapa B, achado 21).
 * A mão de obra da lista da obra ("Pedreiro", com item) fica.
 */
function semLinhasDeProfissao(linhas) {
  if (!Array.isArray(linhas) || parteLigada('rede')) return linhas;
  return linhas.filter((l) => !linhaQueEProfissao(l));
}

/** Alguma linha é material conhecido: item da lista da obra ou material do catálogo que o leitor não pediu para conferir. */
function temMaterialConhecido(linhas) {
  return Array.isArray(linhas) && linhas.some((l) => l && ((typeof l.item === 'string' && l.item) || (typeof l.material === 'string' && l.material && !l.confira)));
}

/**
 * Entende o texto e responde: calculadora, "Entendi assim" ou o balão acima da barra. Exportada para os testes.
 * @param {string} texto
 * @param {{barra?: HTMLElement, ir: (rota: string) => void, limpar?: () => void}} o
 */
export async function entenderTexto(texto, o) {
  texto = semChamadoDoSeuZe(texto);
  if (o.barra) esconderRespostas(o.barra);
  // "chamar um engenheiro por vídeo", "fazer um vídeo da obra": com a chave dos vídeos desligada, a resposta curta (em
  // vez de "1 m² de vidro" ou "Obra nova"). Achado da conferência da junção A2, 07/12/2026.
  if (falaDeVideo(texto) && !parteLigada('planta3d') && o.barra) {
    mostrarBalao(o.barra, { tipo: 'fora-desta-versao', texto: TEXTOS_DA_BARRA.semVideo, sub: '', selos: [], opcoes: [], chave: '' });
    return;
  }
  const c = await contextoDosGrupos();
  const { atual, todas } = c;
  const ctx = c.daObra;
  // "quantos pedreiros preciso", "em quanto tempo termino com 2 pedreiros" (pedido do dono, 12/12/2026): a tela
  // "Equipe e prazo" da obra, já com a pergunta (a equipe dita ou o prazo). Vem antes do pedido de profissional da rede.
  const deEquipe = o.barra ? perguntaDeEquipe(texto) : null;
  if (deEquipe) {
    const resposta = await respostaDeFuncoes([{ chave: 'equipe-prazo', acao: 'abrir' }], c);
    if (resposta) {
      if (resposta.tipo === 'funcao') {
        pedirEquipeEPrazo(deEquipe);
        const equipe = Object.entries(deEquipe.equipe || {}).map(([f, n]) => nomeDaFuncao(f, n)).join(', ');
        resposta.sub = deEquipe.modo === 'prazo'
          ? `Em quanto tempo a obra termina${equipe ? ` com ${equipe}` : ''}.`
          : `Quanta gente a obra pede${deEquipe.meses ? ` para terminar em ${deEquipe.meses} ${deEquipe.meses === 1 ? 'mês' : 'meses'}` : ''}.`;
      }
      mostrarBalao(o.barra, resposta);
      return;
    }
  }
  // Estimativa primeiro (conferência, 12/2026): os verbos da tela Estimativa, com as mesmas palavras dos botões
  // ("iniciar a obra", "mandar para o cliente", "apagar a estimativa", "novo orçamento") e o "prazo" da estimativa. Vem
  // antes da leitura de obra, de pedido e do índice: sem isto, "iniciar a obra" virava "Nova obra".
  if (o.barra && novidadeLigada('estimativaPrimeiro')) {
    const daEstimativa = await respostaDaEstimativa(texto, c);
    if (daEstimativa) {
      mostrarBalao(o.barra, daEstimativa);
      return;
    }
  }
  const itens = ctx ? (await lerDaObra(ctx.obraId, ['itens'])).itens : [];
  const hoje = tempo.diaLocal();
  const [catalogo, lazer] = await Promise.all([bases.materiaisOuNada(), bases.lazerOuNada()]);
  const [leituraDaObra, pedido] = await Promise.all([obras.lerFrase(texto), Promise.resolve(lerPedidoEscrito(texto, itens, hoje, catalogo))]);
  // Crédito e rede de profissionais fora desta versão: a resposta curta no balão, sem pedido de material com
  // "Empréstimo", "Arquiteto" ou "Profissional". A mão de obra que já está na lista da obra ("preciso de um pedreiro",
  // com "Pedreiro" na lista) continua pedido. O crédito responde mais abaixo, depois de ler o índice (com a chave do
  // crédito ligada, a função abre).
  // Com os vídeos ligados, "chamar um engenheiro por vídeo" é da parte dos vídeos: a barra segue (sem a resposta da rede).
  const daParteDosVideos = falaDeVideo(texto) && parteLigada('planta3d');
  // "preciso de um eletricista", "quero um encanador": com a rede desligada, a calculadora faz a conta do serviço avulso
  // (o tipo da leitura começa com "eletricista-" ou "encanador-"; pedido do dono, 12/12/2026), em vez de "fora desta versão".
  const servicoAvulso = /^(eletricista|encanador)-/.test(String(leituraDaObra.lido.tipo || ''));
  const pedeRede = Boolean(o.barra && !daParteDosVideos && !parteLigada('rede') && !servicoAvulso && pedeProfissional(texto) && !pedido.linhas.some((l) => typeof l.item === 'string' && l.item));
  // O resto do terreno (área de lazer, decisão do dono, 06/12/2026): só a lista fechada de dados/lazer.json.
  const doLazer = lazer ? lerLazerDaFrase(texto, lazer) : { itens: [], negados: [], nada: false };
  // "quanto custa a área de lazer": a área de lazer sem os itens também conta (junção A1, 07/12/2026).
  const falaDeLazer = doLazer.itens.length > 0 || doLazer.nada || Boolean(lazer && falaDaAreaDeLazer(texto));
  // A função do app ou o número da obra que o texto pede (regras do app, js/nucleo/comandos.js).
  const obrasDaPessoa = obrasParaComando(c);
  const comando = lerComando(texto, comandosLigados(ligadaComOEspaco(parteLigada)), obrasDaPessoa);
  const numero = perguntaDeNumero(texto);
  const funcao = numero || comando.funcoes[0] || null;
  // Empréstimo, financiamento, crédito para a obra: com a chave do crédito desligada, fora desta versão (etapa B, com
  // a leitura da junção C0: compra ou pagamento já feito "no crédito" é gasto para anotar; "cartão de crédito" e os
  // créditos do app não contam; com a chave ligada, a função do índice abre). A resposta vem antes do pedido e da IA:
  // o texto não vira pedido de material nem vai para a IA. O balão não leva a chave da função (a função não abre).
  if (pedeOQueOAppNaoFaz(texto, { funcao, linhas: pedido.linhas.length })) {
    if (o.barra) mostrarBalao(o.barra, { tipo: 'fora-desta-versao', texto: TEXTOS_DA_BARRA.semCredito, sub: '', selos: [], opcoes: [], chave: '' });
    return;
  }
  if (pedeRede) {
    mostrarBalao(o.barra, await respostaSemRede(c));
    return;
  }
  // Profissão não é material (reconferência da etapa B, achado 21): "1 un de Engenheiro" sai do pedido; só com ela, a
  // mesma resposta de fora desta versão.
  const comProfissao = pedido.linhas.length;
  pedido.linhas = semLinhasDeProfissao(pedido.linhas);
  if (o.barra && !daParteDosVideos && !servicoAvulso && comProfissao && !pedido.linhas.length) {
    mostrarBalao(o.barra, await respostaSemRede(c));
    return;
  }
  // Sem obra (semObra), a pergunta de custo de uma obra vai para a calculadora mesmo sem a medida (junção A1).
  let tipo = entenderIntencao(texto, { linhasDoPedido: pedido.linhas, tipoDaObra: leituraDaObra.lido.tipo, citado: leituraDaObra.lido.citado, funcao, lazer: falaDeLazer, semObra: !atual });
  // O texto cita uma obra da pessoa pelo nome ("a planilha da Casa da Rua 3", "quanto gastei na Casa da Rua 3?") e
  // pede uma função ou um número dela: o "casa" do nome não é obra nova.
  if (comando.obra && funcao && !pedido.linhas.length && (tipo === 'obra' || tipo === 'pergunta')) tipo = 'abrir';
  const podePedir = Boolean(ctx && ctx.pode('pedirMaterial'));
  // Serviço de pedreiro com a medida, sem tipo de obra ("contrapiso de 30 m²", "trocar o piso da sala de 4 por 5"):
  // a tela "Por serviços" com o serviço e a medida marcados (conferência da junção A1, 07/12/2026). Material certo da
  // lista ou do catálogo sem verbo de serviço ("30 m² de piso") continua pedido.
  // A pergunta de custo do serviço com a medida ("quanto custa 40 m² de piso", "quanto sai pra assentar 40 m² de
  // piso") vai pelo mesmo caminho, com obra ou sem obra (achado da conferência da junção A2: antes, "Escolha a obra
  // antes" ou "Procurar na obra", sem número). "Por serviços" mostra a faixa de graça.
  if ((tipo === 'pedido' || tipo === null || tipo === 'pergunta') && !leituraDaObra.lido.tipo && !sessao.emVerComo()) {
    const servicos = servicosDoModoLivre(await bases.composicoes());
    const servico = tipo === 'pergunta' ? servicoDaPerguntaDeCusto(texto, servicos) : lerServicoDaFrase(texto, servicos);
    if (servico && (servico.comVerbo || !temMaterialConhecido(pedido.linhas))) {
      prepararObraLivre(sessao.contaAtivaId(), servico);
      obras.guardarRascunho({ frase: texto });
      if (typeof o.limpar === 'function') o.limpar();
      if (servico.medida === null) depoisDeAbrir('nova-obra-livre', (tela) => destacar(tela.querySelector('input[name="medida-0"]')));
      o.ir('nova-obra-livre');
      return;
    }
  }
  // A pergunta do custo da mão de obra de uma obra com a medida ("quanto cobrar de mão de obra num banheiro de 4 m²"):
  // na tela inicial, a calculadora responde com a parte da mão de obra (achado da conferência da junção A2). Fora dela
  // (no Resumo), continua pergunta da obra.
  let maoDeObra = false;
  if (tipo === 'pergunta' && document.querySelector('#tela [data-calculadora]') && perguntaDaMaoDeObra(texto, leituraDaObra.lido.tipo)) {
    tipo = 'obra';
    maoDeObra = true;
  }
  const resultado = { tipo, texto, leituraDaObra, entendidoDaIA: null, linhas: pedido.linhas, paraQuando: pedido.paraQuando, urgente: pedido.urgente, leitura: LEITURA.regras, aviso: '', falaDeLazer, maoDeObra };
  const iaLigada = await iaLigadaAgora();

  // Abrir uma função ou pergunta de número (e a pergunta ou o texto que as regras não entenderam): com a IA ligada,
  // ela escolhe da lista FECHADA do papel; resposta fora da lista, recusa ou erro: as regras do app.
  let avisoDaIA = '';
  if (iaLigada && o.barra && (tipo === 'abrir' || tipo === 'pergunta' || tipo === null)) {
    const r = await perguntarComandoAIA(texto, c, obrasDaPessoa, o.barra);
    if (r && r.ok && !r.nenhum) {
      const resposta = r.numero
        ? await respostaDeNumero(r.numero, c, r.obra)
        : comOEstilo(await respostaDeFuncoes([{ chave: r.chave, acao: r.acao, formato: r.formato, obra: r.obra }], c), texto);
      if (resposta) {
        mostrarBalao(o.barra, resposta, { pelaIA: true });
        return;
      }
    } else if (r && !r.ok && !r.cancelado && r.aviso) {
      avisoDaIA = r.aviso;
    }
  }
  if (tipo === 'abrir' && o.barra) {
    const resposta = numero
      ? await respostaDeNumero(numero.chave, c, comando.obra)
      : comOEstilo(await respostaDeFuncoes(comando.funcoes, c), texto);
    if (resposta) {
      mostrarBalao(o.barra, resposta, { aviso: avisoDaIA });
      return;
    }
  }
  if (tipo === 'abrir') {
    tipo = null;
    resultado.tipo = null;
  }

  // Com a IA ligada: a frase da obra e o pedido vão para a IA (já sem CPF, telefone, e-mail, Pix e nome de pessoa).
  // "Pensando..." na barra e, depois de 3 s, o "Parar" (parar acaba sem aviso: as regras leem).
  if (iaLigada) {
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
      const r = await ia.entenderFrase(texto, modelos, { composicoes, pessoas, lazer, ...ganchos });
      if (r && r.ok && r.entendido) {
        resultado.entendidoDaIA = r.entendido;
        resultado.leituraDaObra = await obras.lerEntendido(r.entendido);
        resultado.leitura = LEITURA.ia;
      } else if (r && r.aviso) {
        resultado.aviso = r.aviso;
        resultado.tentarDepois = Boolean(r.tentarDepois);
      }
    } else if ((tipo === 'pedido' || tipo === null) && podePedir) {
      const pessoas = await nomesDasPessoasDasObras(c);
      if (o.barra) mostrarEstado(o.barra, '');
      const r = await entenderComIA(texto, itens, pessoas, { catalogo, ...(lugar ? { lugar } : {}), ...(o.sinal ? { sinal: o.sinal } : {}) });
      const daIA = r.ok ? linhasDaIA(r.linhas, itens, catalogo) : [];
      const daIASemProfissao = semLinhasDeProfissao(daIA);
      if (r.ok && daIA.length && !daIASemProfissao.length && o.barra && !daParteDosVideos && !(o.sinal && o.sinal.aborted)) {
        mostrarEstado(o.barra, '');
        mostrarBalao(o.barra, await respostaSemRede(c));
        return;
      }
      if (r.ok) {
        resultado.linhas = daIASemProfissao.map((l) => ({ ...l, iaSimulada: r.simulado }));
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
  // Saiu da tela enquanto a IA pensava: não abre nada por cima da outra tela.
  if (o.sinal && o.sinal.aborted) return;
  // Pergunta sem obra aberta ("como meço a área?", "a casa que já existe entra na conta?"): o assistente de dúvidas
  // responde antes de pedir obra (usar primeiro, cadastrar depois; achado da conferência da etapa B). Com o assunto que
  // a frase pede, abre nele; sem assunto e sem obra nenhuma na conta, abre a lista de assuntos com a busca já feita.
  // "Escolha a obra antes" fica para o que grava numa obra.
  if (tipo === 'pergunta' && !ctx && await abrirOAssistente(texto, todas, o)) return;
  // Estimativa primeiro: a obra ainda não começou. Pedido de material e compra feita são da obra iniciada (o recado do
  // portão, sem oferecer o registro que depois é barrado); a pergunta vai para o assistente de dúvidas (a Consulta da
  // obra também é da obra iniciada).
  const naEstimativa = Boolean(ctx && ctx.obra && emEstimativa(ctx.obra));
  if (naEstimativa && o.barra && (resultado.tipo === 'pedido' || resultado.tipo === 'compra')) {
    mostrarBalao(o.barra, respostaDepoisDeIniciar(c));
    return;
  }
  if (naEstimativa && tipo === 'pergunta' && await abrirOAssistente(texto, [], o)) return;
  // Na tela inicial, a obra nova vai para a calculadora (nada é gravado); sem calculadora, "Entendi assim".
  if (tipo === 'obra' && preencherCalculadora(resultado, o)) return;
  // Sem saber o que é: atalhos para as telas da obra de que o texto fala ("fechar a semana", "pagar o pedreiro"),
  // só as que o papel da pessoa abre.
  if (!resultado.tipo && ctx) {
    const ids = atalhosDoTexto(texto);
    resultado.atalhos = ids.length ? (await iconesDaObra(ctx)).filter((i) => ids.includes(i.id)) : [];
  }
  // "O que você quer fazer?": as funções que o texto talvez peça (nota abaixo da segura) e que o papel abre; a que já
  // está nos atalhos da obra (a mesma tela) não se repete.
  const rotasDosAtalhos = new Set((resultado.atalhos || []).map((a) => a.rota));
  const funcoes = tipo === null ? (await funcoesCandidatas(comando.candidatas, c)).filter((fn) => !fn.rota || !rotasDosAtalhos.has(fn.rota)) : [];
  abrirEntendi(resultado, { atual, todas, ctx, o, criaObra: c.criaObra === true, funcoes });
}

/**
 * "quero contratar um arquiteto" com a rede de profissionais desligada: não faz parte desta versão; o botão leva à
 * equipe da obra quando o papel abre essa tela.
 */
async function respostaSemRede(c) {
  const r = await resolverFuncao({ chave: 'equipe', acao: 'abrir' }, c).catch(() => null);
  const opcoes = r && r.estado === 'ok' && r.rota ? [{ rotulo: r.nome, rota: r.rota, especial: null, passo: r.passo || null }] : [];
  return { tipo: 'fora-desta-versao', texto: TEXTOS_DA_BARRA.semRede, sub: opcoes.length ? TEXTOS_DA_BARRA.subSemRede : '', selos: [], opcoes, chave: 'rede' };
}

/**
 * A pergunta sem obra vai para o assistente de dúvidas (js/telas/assistente.js): no assunto que ela pede ou, sem
 * nenhuma obra na conta, na lista de assuntos com a busca feita. false quando fica para a folha de sempre.
 */
async function abrirOAssistente(texto, todas, o) {
  let m = null;
  try {
    m = await import('../assistente.js');
  } catch {
    return false;
  }
  const chave = await m.assuntoDaPergunta(texto);
  const semObraNenhuma = !(Array.isArray(todas) && todas.length);
  if (!chave && !semObraNenhuma) return false;
  if (!chave) m.prepararBusca(texto);
  // "assistente-<chave>" (a rota do app não leva "?"): a volta é a tela de onde a pessoa veio.
  o.ir(chave ? `assistente-${chave}` : 'assistente');
  return true;
}

/**
 * As até 3 funções candidatas da leitura (lerComando.candidatas) que o papel abre agora, com o destino (as MESMAS
 * regras do balão). Achado I-8 da conferência do Painel da obra: a folha de dúvida oferece a função.
 * @returns {Promise<Array<{nome: string, icone: string, rota: string|null, especial: string|null, passo: object|null}>>}
 */
async function funcoesCandidatas(candidatas, c) {
  const saida = [];
  const vistas = new Set();
  for (const item of Array.isArray(candidatas) ? candidatas.slice(0, 3) : []) {
    const r = await resolverFuncao({ chave: item.chave, acao: 'abrir', obra: item.obra || null }, c);
    if (!r || r.estado !== 'ok' || !(r.rota || r.especial)) continue;
    const chave = r.rota || r.especial;
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    const comando = comandoDaChave(r.chave);
    const nome = comando && comando.tipo === 'grupo' ? `Grupo ${r.nome}` : nomeComAObra(r.nome, r.obra);
    saida.push({ nome, icone: comando && ICONES.includes(comando.icone) ? comando.icone : 'avancar', rota: r.rota || null, especial: r.especial || null, passo: r.passo || null });
  }
  return saida;
}

// ───────────────────────── funções do app pela barra ─────────────────────────

/** O que cada botão do balão faz (por barra): {rota, passo} | {especial}. */
const opcoesDoBalao = new WeakMap();

/** Rótulo do botão que abre a tela de um número ("Ver a planilha"). */
const VER = Object.freeze({
  planilha: 'Ver a planilha',
  orcamento: 'Ver o orçamento',
  previsto: 'Ver o previsto',
  cronograma: 'Ver o cronograma',
  etapas: 'Ver as etapas',
  presencas: 'Ver as presenças',
  equipe: 'Ver a equipe',
  compras: 'Ver os pedidos',
  tijolos: 'Ver Tijolos do app',
});

/** As obras da pessoa para achar a obra citada pelo nome. */
/**
 * Os nomes das pessoas de TODAS as obras da pessoa (equipe e membros), para o filtro do texto que vai para a IA
 * (achado da conferência do Painel da obra): a lista de obras mandada à IA tem todas as obras, então o nome de alguém
 * da equipe de outra obra da mesma conta também sai do texto. Sem obra nenhuma, lista vazia.
 * @returns {Promise<string[]>}
 */
async function nomesDasPessoasDasObras(c) {
  const ids = [...new Set((c.todas || []).map((t) => t && t.obra && t.obra.id).filter((id) => typeof id === 'string' && id))];
  if (c.daObra && c.daObra.obraId && !ids.includes(c.daObra.obraId)) ids.push(c.daObra.obraId);
  const listas = await Promise.all(ids.map((id) => nomesDasPessoasDaObra(id).catch(() => [])));
  return [...new Set(listas.flat())];
}

function obrasParaComando(c) {
  return (c.todas || [])
    .filter((t) => t && t.obra && typeof t.obra.id === 'string')
    .map((t) => ({ id: t.obra.id, nome: String(t.obra.nome || '') }))
    .filter((x) => x.nome.trim());
}

/** O contexto dos grupos com outra obra no lugar da atual (a obra citada no texto). */
async function contextoComAObra(c, obraId) {
  if (!obraId || (c.daObra && c.daObra.obra && c.daObra.obra.id === obraId)) return c;
  const perm = await permissoes.contexto(obraId);
  const daObra = perm && perm.obra && perm.atuante ? contextoDaObra(perm) : null;
  const t = (c.todas || []).find((x) => x.obra.id === obraId) || null;
  return { ...c, daObra, atual: t || c.atual };
}

/**
 * Para onde a entrada do índice leva a pessoa agora, pela MESMA regra das telas dos grupos (destinoDaFuncao e
 * gruposVisiveis). null quando o papel não abre.
 * @returns {{rota?: string, nome?: string, especial?: 'trocar'|'calculadora'}|null}
 */
function destinoDoComando(comando, c) {
  if (!comando) return null;
  if (comando.tipo === 'grupo') return gruposVisiveis(c).some((g) => `grupo-${g.chave}` === comando.chave) ? { rota: comando.rota } : null;
  if (comando.especial === 'trocar') return (c.todas || []).some((t) => t.obra.situacao !== 'fechada') ? { especial: 'trocar' } : null;
  if (comando.especial === 'resumo') return c.daObra && c.daObra.obra ? { rota: `obra-${c.daObra.obra.id}` } : null;
  const d = destinoDaFuncao({ ...comando, id: comando.chave }, c);
  if (!d && comando.acao === 'exemplo') {
    // A obra de exemplo já carregada: o Resumo dela.
    const exemplo = (c.minhas || []).find((o) => o && o.exemplo);
    return exemplo && !sessao.emVerComo() ? { rota: `obra-${exemplo.id}`, nome: exemplo.nome || comando.nome } : null;
  }
  if (!d) return null;
  // A obra de exemplo carrega pelo botão da tela do grupo (a pessoa toca lá).
  if (d.acao === 'exemplo') return { rota: `grupo-${comando.grupo}` };
  if (comando.especial === 'calculadora') return { especial: 'calculadora', rota: 'inicio' };
  return d.rota ? { rota: d.rota, ...(d.nome ? { nome: d.nome } : {}) } : null;
}

/** A entrada pela chave, com a alternativa quando o papel não abre a primeira (o cronograma vira as etapas). */
function destinoComAlternativa(chave, c) {
  const comando = comandoDaChave(chave);
  const d = destinoDoComando(comando, c);
  if (d) return { comando, destino: d };
  const alt = comando && comando.alternativa ? comandoDaChave(comando.alternativa) : null;
  const dAlt = destinoDoComando(alt, c);
  return dAlt ? { comando: alt, destino: dAlt } : null;
}

/** O número da obra é do papel da pessoa? As mesmas regras do cartão "Sua obra agora" (js/telas/inicio.js). */
function numeroLiberado(chave, c) {
  if (chave === 'saldo') return Boolean(c.foraDaObra && c.foraDaObra.pagaTijolos);
  const d = c.daObra;
  if (!d || !d.obra) return false;
  const tem = (id) => Boolean(destinoDoComando(comandoDaChave(id), c));
  if (chave === 'gasto' || chave === 'previsto') return d.pode('verPrecos') && tem('planilha');
  if (chave === 'andamento') return tem('cronograma') || tem('etapas');
  if (chave === 'presenca') return tem('presencas') || tem('equipe');
  if (chave === 'pedidos') return tem('compras');
  return false;
}

function selosDaObra(obra, comValores) {
  if (!obra) return [];
  if (obra.exemplo) return [selo('exemplo', 'obra de exemplo')];
  return comValores && obraUsaExemplo(obra) ? [selo('exemplo')] : [];
}

/** Sem obra atual: escolher ou criar (nada mais). "Criar obra" só para quem cria obra (c.criaObra, como a grade). */
function respostaSemObra(c) {
  const opcoes = [];
  if ((c.todas || []).some((t) => t.obra.situacao !== 'fechada')) opcoes.push({ rotulo: 'Escolher a obra', especial: 'trocar' });
  if (c.criaObra) opcoes.push({ rotulo: 'Criar obra', rota: 'nova-obra' });
  return { tipo: 'sem-obra', texto: c.criaObra ? TEXTOS_DA_BARRA.semObra : TEXTOS_DA_BARRA.semObraSemCriar, sub: '', selos: [], opcoes, chave: '' };
}

/**
 * "ver o previsto" numa obra sem o previsto mês a mês (achado M-9 da conferência do Painel da obra): a tela do previsto
 * é do papel (rotaDoPapel), só a obra não tem as curvas do projeto. Não é "não está liberada".
 */
function obraSemPrevisto(comando, c) {
  if (!comando || comando.chave !== 'previsto') return false;
  const ctx = c.daObra;
  if (!ctx || !ctx.obra || previstoDaObra(ctx.obra).length) return false;
  const rota = `obra-${ctx.obra.id}-previsto`;
  const def = (c.defs || []).find((d) => d.padrao.test(rota));
  return Boolean(def && rotaDoPapel(def, ctx.papel));
}

/** O mesmo contexto, com a obra atual como se já estivesse iniciada (para saber se a função é do papel da pessoa). */
function comAObraIniciada(c) {
  const d = c.daObra;
  if (!d || !d.obra) return c;
  return { ...c, daObra: { ...d, obra: { ...d.obra, fase: 'obra' } } };
}

/**
 * Estimativa primeiro: o pedido é coisa de obra iniciada e a obra atual ainda é só estimativa. O mesmo recado do portão
 * das rotas (js/app.js), com as duas saídas: ver a estimativa e, para o titular, o segundo passo ("Iniciar a obra", que
 * abre a folha da data; nada é gravado sem o toque nela).
 */
function respostaDepoisDeIniciar(c, chave = '') {
  const d = c && c.daObra;
  const obra = d && d.obra ? d.obra : null;
  const rota = obra ? `obra-${obra.id}` : null;
  const opcoes = [];
  if (rota) opcoes.push({ rotulo: DEPOIS_DE_INICIAR.verAEstimativa, rota, especial: null, passo: null });
  if (rota && d.papel === 'titular' && !sessao.emVerComo()) opcoes.push({ rotulo: TEXTOS_DA_BARRA.iniciar, rota, especial: null, passo: { gerar: 'estimativa-iniciar' } });
  return { tipo: 'depois-de-iniciar', chave, texto: DEPOIS_DE_INICIAR.titulo, sub: DEPOIS_DE_INICIAR.texto, obraNome: obra ? String(obra.nome || '') : '', selos: [], opcoes };
}

/**
 * Os verbos da tela Estimativa pedidos na barra (js/nucleo/fase.js, pedidoDaEstimativa). A resposta é um balão com o
 * botão que abre a tela Estimativa e toca o MESMO botão dela (a folha "Iniciar a obra", o texto de mandar, a pergunta
 * de apagar): nada é gravado, mandado nem apagado sem o toque da pessoa na tela. "novo orçamento" abre a calculadora
 * limpa. null quando o texto não é um desses pedidos, ou quando a obra atual não é estimativa.
 */
async function respostaDaEstimativa(texto, c) {
  const pedido = pedidoDaEstimativa(texto);
  if (!pedido) return null;
  const paraCliente = await contaParaCliente();
  if (pedido === 'nova') {
    if (c.criaObra !== true || sessao.emVerComo()) return null;
    return {
      tipo: 'estimativa',
      chave: 'estimativa-nova',
      texto: `${TEXTOS_DA_BARRA.achei} ${paraCliente ? TEXTOS_DA_BARRA.novoOrcamento : TEXTOS_DA_BARRA.novaEstimativa}`,
      sub: TEXTOS_DA_BARRA.subDaNova,
      selos: [],
      opcoes: [{ rotulo: 'Abrir a calculadora', rota: 'inicio', especial: 'calculadora-limpa', passo: null }],
    };
  }
  const d = c.daObra;
  const obra = d && d.obra ? d.obra : null;
  if (!obra || !emEstimativa(obra)) return null;
  const rota = `obra-${obra.id}`;
  const obraNome = String(obra.nome || '');
  const titular = d.papel === 'titular' && !sessao.emVerComo();
  const resposta = (chave, nome, sub, opcoes) => ({ tipo: 'estimativa', chave, texto: `${TEXTOS_DA_BARRA.achei} ${nome}`, sub, obraNome, selos: [], opcoes });
  const ver = { rotulo: DEPOIS_DE_INICIAR.verAEstimativa, rota, especial: null, passo: null };
  if (pedido === 'prazo') {
    const r = await resolverFuncao({ chave: 'equipe-prazo', acao: 'abrir' }, c);
    if (!r || r.estado !== 'ok' || !r.rota) return null;
    return resposta('estimativa-prazo', TEXTOS_DA_BARRA.prazo, TEXTOS_DA_BARRA.subDoPrazo, [{ rotulo: 'Abrir', rota: r.rota, especial: null, passo: null }]);
  }
  // "custo por etapa", "quanto custa cada etapa": o botão "Custo por etapa" da tela Estimativa (a tela do orçamento da
  // estimativa). Sem isto, a palavra "etapa" levava ao recado "depois de iniciar a obra" (as Etapas são da obra iniciada).
  if (pedido === 'custo') {
    const r = await resolverFuncao({ chave: 'orcamento', acao: 'abrir' }, c);
    if (!r || r.estado !== 'ok' || !r.rota) return null;
    return resposta('estimativa-custo', TEXTOS_DA_BARRA.custoPorEtapa, TEXTOS_DA_BARRA.subDoCusto, [{ rotulo: 'Abrir', rota: r.rota, especial: null, passo: null }]);
  }
  if (pedido === 'mandar') {
    const nome = paraCliente ? TEXTOS_DA_BARRA.mandarParaOCliente : TEXTOS_DA_BARRA.mandar;
    return resposta('estimativa-mandar', nome, TEXTOS_DA_BARRA.subDeMandar, [{ rotulo: 'Abrir', rota, especial: null, passo: { gerar: 'estimativa-mandar' } }]);
  }
  // Iniciar e apagar são do titular (os botões só aparecem para ele): os outros veem a estimativa.
  if (!titular) return resposta(`estimativa-${pedido}`, TEXTOS_DA_BARRA.estimativa, TEXTOS_DA_BARRA.soOTitular, [ver]);
  if (pedido === 'iniciar') {
    return resposta('estimativa-iniciar', TEXTOS_DA_BARRA.iniciar, TEXTOS_DA_BARRA.subDeIniciar, [{ rotulo: TEXTOS_DA_BARRA.iniciar, rota, especial: null, passo: { gerar: 'estimativa-iniciar' } }]);
  }
  const nome = paraCliente ? TEXTOS_DA_BARRA.apagarOrcamento : TEXTOS_DA_BARRA.apagar;
  return resposta('estimativa-apagar', nome, TEXTOS_DA_BARRA.subDeApagar, [{ rotulo: 'Abrir', rota, especial: null, passo: { gerar: 'estimativa-apagar' } }]);
}

function respostaNaoLiberada(chave) {
  return { tipo: 'nao-liberada', texto: NAO_LIBERADA, sub: '', selos: [], opcoes: [], chave };
}

/**
 * Uma função achada (pelas regras ou pela IA) com o destino de agora: o que o botão faz e o rótulo dele.
 *   'sem-dados': a função é do papel, mas a obra não tem o que ela mostra (o previsto mês a mês); `opcao` leva ao
 *   cronograma.
 *   'depois-de-iniciar': a obra ainda é só estimativa e a função é da obra iniciada (js/nucleo/fase.js).
 * @returns {Promise<{estado: 'ok'|'nao-liberada'|'sem-obra'|'sem-dados'|'depois-de-iniciar', chave: string, nome: string, rotulo?: string,
 *   rota?: string, especial?: string, passo?: object|null, obra?: object|null}|null>}
 */
async function resolverFuncao(item, c) {
  const comando = comandoDaChave(item && item.chave);
  if (!comando) return null;
  const usaObra = comando.precisaDeObra === true;
  const cc = usaObra ? await contextoComAObra(c, item.obra && item.obra.id) : c;
  const obra = cc.daObra && cc.daObra.obra ? cc.daObra.obra : null;
  if (usaObra && !obra) return { estado: cc.atual ? 'nao-liberada' : 'sem-obra', chave: comando.chave, nome: comando.nome };
  const acoes = comando.acoes || {};
  let saida = null;
  if (item.acao === 'exportar' && acoes.exportar) {
    const ex = acoes.exportar;
    const base = ex.para ? comandoDaChave(ex.para) : comando;
    const d = destinoDoComando(base, cc);
    if (d && d.rota) {
      const formato = ex.formatos.includes(item.formato) ? item.formato : ex.formatos[0];
      saida = {
        rota: d.rota,
        rotulo: formato === 'csv' && ex.rotuloCsv ? ex.rotuloCsv : ex.rotulo,
        passo: { gerar: (ex.gerar && ex.gerar[formato]) || null, foco: (ex.foco && ex.foco[formato]) || null },
      };
    }
  } else if (item.acao === 'nova' && acoes.nova) {
    const nv = acoes.nova;
    const d = destinoDaFuncao({ id: `${comando.chave}-nova`, sufixo: nv.sufixo, pode: nv.pode ? [...nv.pode] : undefined }, cc);
    if (d && d.rota) saida = { rota: d.rota, rotulo: nv.rotulo };
  }
  let chave = comando.chave;
  let nome = comando.nome;
  if (!saida) {
    const achado = destinoComAlternativa(comando.chave, cc);
    if (!achado && obraSemPrevisto(comando, cc)) {
      // O cronograma (ou as etapas, para quem não abre o cronograma), como na tela vazia do previsto.
      const cronograma = destinoComAlternativa('cronograma', cc);
      const opcao = cronograma && cronograma.destino.rota ? { rotulo: VER[cronograma.comando.chave] || `Abrir ${cronograma.comando.nome}`, rota: cronograma.destino.rota } : null;
      return { estado: 'sem-dados', chave: comando.chave, nome: comando.nome, obra, opcao };
    }
    // Estimativa primeiro: a função é do papel, mas é da obra iniciada (o mesmo recado do portão das rotas).
    if (!achado && usaObra && emEstimativa(obra) && destinoComAlternativa(comando.chave, comAObraIniciada(cc))) {
      return { estado: 'depois-de-iniciar', chave: comando.chave, nome: comando.nome, obra };
    }
    if (!achado) return { estado: 'nao-liberada', chave: comando.chave, nome: comando.nome };
    chave = achado.comando.chave;
    nome = achado.destino.nome || achado.comando.nome;
    const d = achado.destino;
    let rotulo = 'Abrir';
    if (d.especial === 'trocar') rotulo = 'Trocar de obra';
    else if (d.especial === 'calculadora') rotulo = 'Abrir a calculadora';
    saida = { rota: d.rota || null, especial: d.especial || null, rotulo };
  }
  return { estado: 'ok', chave, nome, obra: usaObra ? obra : null, passo: null, ...saida };
}

/**
 * A resposta para as funções achadas: "Achei: <nome>" com o botão da primeira e até 2 opções a mais. A primeira
 * que o papel não abre: "Essa parte não está liberada para você nesta obra." (sem valor nenhum).
 */
async function respostaDeFuncoes(itens, c) {
  const lista = (Array.isArray(itens) ? itens : []).filter((i) => i && i.chave).slice(0, 3);
  if (!lista.length) return null;
  const resolvidas = [];
  for (const item of lista) {
    const r = await resolverFuncao(item, c);
    if (r) resolvidas.push(r);
  }
  const primeira = resolvidas[0];
  if (!primeira) return null;
  const vistas = new Set();
  const outras = resolvidas.slice(1).filter((r) => r.estado === 'ok' && !(r.rota && r.rota === primeira.rota)).filter((r) => {
    const chave = r.rota || r.especial || r.chave;
    if (vistas.has(chave)) return false;
    vistas.add(chave);
    return true;
  }).slice(0, 2);
  const botaoDe = (r, rotulo) => ({ rotulo, rota: r.rota || null, especial: r.especial || null, passo: r.passo || null });
  const extras = outras.map((r) => botaoDe(r, comandoDaChave(r.chave) && comandoDaChave(r.chave).tipo === 'grupo' ? `Grupo ${r.nome}` : r.nome));
  if (primeira.estado === 'sem-obra') return respostaSemObra(c);
  if (primeira.estado === 'depois-de-iniciar') return respostaDepoisDeIniciar(await contextoComAObra(c, primeira.obra && primeira.obra.id), primeira.chave);
  if (primeira.estado === 'nao-liberada') return { ...respostaNaoLiberada(primeira.chave), opcoes: extras };
  if (primeira.estado === 'sem-dados') {
    return {
      tipo: 'sem-dados',
      chave: primeira.chave,
      texto: TEXTOS_DA_BARRA.semPrevisto,
      sub: TEXTOS_DA_BARRA.subSemPrevisto,
      obraNome: primeira.obra ? String(primeira.obra.nome || '') : '',
      selos: [],
      opcoes: [primeira.opcao, ...extras].filter(Boolean),
    };
  }
  return {
    tipo: 'funcao',
    chave: primeira.chave,
    texto: `${TEXTOS_DA_BARRA.achei} ${nomeComAObra(primeira.nome, primeira.obra)}`,
    sub: '',
    selos: selosDaObra(primeira.obra, false),
    opcoes: [botaoDe(primeira, primeira.rotulo || 'Abrir'), ...extras],
  };
}

/**
 * "casa estilo japonês": o balão de "Estilos de casa" abre a ficha do estilo nomeado, com "Todos os estilos" ao lado
 * (conferência da junção A1, 07/12/2026). Sem estilo nomeado ("estilo moderno"), a galeria, como antes.
 */
function comOEstilo(resposta, texto) {
  if (!resposta || resposta.tipo !== 'funcao' || resposta.chave !== 'estilos') return resposta;
  const estilo = estiloPelaPalavra(texto);
  const [primeira, ...resto] = resposta.opcoes || [];
  if (!estilo || !primeira || primeira.rota !== 'estilos') return resposta;
  return {
    ...resposta,
    texto: `${TEXTOS_DA_BARRA.achei} ${estilo.nome} (Estilos de casa)`,
    opcoes: [
      { ...primeira, rotulo: 'Abrir', rota: rotaDoEstilo(estilo.id) },
      { rotulo: 'Todos os estilos', rota: 'estilos', especial: null, passo: null },
      ...resto.filter((o) => o.rota !== 'estilos'),
    ].slice(0, 3),
  };
}

/** Os dados do cartão "Sua obra agora" para responder a pergunta de número (mesmas regras de js/telas/inicio.js). */
async function painelParaNumero(c) {
  const ctxDaObra = c.daObra;
  const obra = ctxDaObra.obra;
  if (obra.situacao === 'fechada') return painelDaObra({ obra, hoje: tempo.diaLocal() });
  const tem = (id) => Boolean(destinoDoComando(comandoDaChave(id), c));
  const podeVerValores = ctxDaObra.pode('verPrecos') && tem('planilha');
  const comFolha = podeVerValores && ctxDaObra.pode('verFolha');
  const andamento = tem('cronograma') || tem('etapas');
  const equipe = tem('presencas') || tem('equipe');
  const pedidos = tem('compras');
  const precisaDoOrcado = andamento || podeVerValores;
  const daObra = (colecao) => dados.listar(colecao, { obra: obra.id });
  const [compras, pagamentos, vales, etapas, locais, itens, contexto, pessoas, presencas, abertos] = await Promise.all([
    podeVerValores ? daObra('compras') : [],
    comFolha ? daObra('pagamentos') : [],
    comFolha ? daObra('vales') : [],
    precisaDoOrcado ? daObra('etapas') : [],
    andamento ? daObra('locais') : [],
    precisaDoOrcado ? daObra('itens') : [],
    precisaDoOrcado ? bases.contextoDaObra(obra).catch(() => null) : null,
    equipe ? daObra('equipe') : [],
    equipe ? daObra('presencas') : [],
    pedidos ? daObra('pedidos') : [],
  ]);
  return painelDaObra({
    obra, hoje: tempo.diaLocal(), compras, pagamentos, vales, etapas, locais, itens, contexto, equipe: pessoas, presencas, pedidos: abertos,
    podeVerValores, comMaoDeObra: comFolha,
  });
}

/**
 * A resposta da pergunta de número ("Gasto do mês: R$ 18.420,00 de R$ 25.000,00"), com os botões das telas de onde
 * o número vem. Só para quem vê aquele número (as mesmas regras do cartão da tela inicial); senão, "não liberada".
 */
async function respostaDeNumero(chave, c, obraCitada = null) {
  const def = numeroDaChave(chave);
  if (!def) return null;
  const daObra = chave !== 'saldo';
  const cc = daObra ? await contextoComAObra(c, obraCitada && obraCitada.id) : c;
  if (daObra && !(cc.daObra && cc.daObra.obra)) return cc.atual ? respostaNaoLiberada(`numero:${chave}`) : respostaSemObra(c);
  // Estimativa primeiro: gasto, andamento, presença e pedidos são da obra iniciada.
  if (daObra && emEstimativa(cc.daObra.obra) && !numeroLiberado(chave, cc)) return respostaDepoisDeIniciar(cc, `numero:${chave}`);
  if (!numeroLiberado(chave, cc)) return respostaNaoLiberada(`numero:${chave}`);
  const obra = daObra ? cc.daObra.obra : null;
  const r = daObra
    ? respostaDoNumero(chave, { painel: await painelParaNumero(cc) })
    : respostaDoNumero(chave, { saldo: cc.foraDaObra ? cc.foraDaObra.saldo : null });
  const opcoes = [];
  const vistas = new Set();
  for (const id of def.abre) {
    const achado = destinoComAlternativa(id, cc);
    if (!achado || !achado.destino.rota || vistas.has(achado.destino.rota)) continue;
    vistas.add(achado.destino.rota);
    opcoes.push({ rotulo: VER[achado.comando.chave] || `Abrir ${achado.comando.nome}`, rota: achado.destino.rota });
  }
  if (!r) return { tipo: 'numero', chave: `numero:${chave}`, texto: TEXTOS_DA_BARRA.semNumero, sub: '', obraNome: obra ? obra.nome : '', selos: selosDaObra(obra, false), opcoes };
  return {
    tipo: 'numero',
    chave: `numero:${chave}`,
    texto: r.texto,
    sub: r.sub,
    obraNome: obra ? String(obra.nome || '') : '',
    selos: selosDaObra(obra, r.valores),
    opcoes,
  };
}

/** A lista FECHADA que vai para a IA: só as funções (e ações) que o papel da pessoa abre agora, e os números. */
function listaParaIA(c) {
  const funcoes = [];
  for (const comando of comandosLigados(ligadaComOEspaco(parteLigada))) {
    if (comando.chave === 'inicio') continue;
    const d = destinoDoComando(comando, c);
    const acoes = [];
    const ex = comando.acoes && comando.acoes.exportar;
    if (ex && destinoDoComando(ex.para ? comandoDaChave(ex.para) : comando, c)) acoes.push('exportar');
    const nv = comando.acoes && comando.acoes.nova;
    if (nv && destinoDaFuncao({ id: `${comando.chave}-nova`, sufixo: nv.sufixo, pode: nv.pode ? [...nv.pode] : undefined }, c)) acoes.push('nova');
    if (!d && !acoes.length) continue;
    funcoes.push({ chave: comando.chave, nome: comando.tipo === 'grupo' ? `Grupo ${comando.nome}` : comando.nome, acoes, formatos: ex ? [...ex.formatos] : ['pdf'] });
  }
  const numeros = NUMEROS.filter((n) => numeroLiberado(n.chave, c)).map((n) => ({ chave: n.chave, nome: n.nome }));
  return { funcoes, numeros };
}

/** Pergunta à IA qual função o texto pede, com o "Pensando..." (e o "Parar") no lugar do balão. */
async function perguntarComandoAIA(texto, c, obrasDaPessoa, barra) {
  const { funcoes, numeros } = listaParaIA(c);
  if (!funcoes.length && !numeros.length) return null;
  const balao = barra.querySelector('[data-barra-balao]');
  // O balão aparece só quando a pergunta sai de fato (com o "Pensando..." e, depois de 3 s, o "Parar").
  const vez = balao ? pensandoEm(balao) : null;
  const ganchos = vez ? {
    aoComecar: (p) => {
      balao.replaceChildren();
      balao.hidden = false;
      vez.aoComecar(p);
    },
    aoTerminar: () => {
      vez.aoTerminar();
      if (!balao.querySelector('[data-resposta]')) balao.hidden = true;
    },
  } : {};
  try {
    const pessoas = await nomesDasPessoasDasObras(c).catch(() => []);
    return await ia.entenderComando(texto, { funcoes, numeros, obras: obrasDaPessoa, pessoas, ...ganchos });
  } catch {
    return null;
  }
}

function anunciar(barra, texto) {
  const el = barra.querySelector('[data-barra-anuncio]');
  if (!el) return;
  el.textContent = '';
  // Um tempo para o leitor de tela perceber a troca (mesmo texto de novo também é lido).
  setTimeout(() => {
    if (el.isConnected) el.textContent = texto;
  }, 60);
}

/** Mostra a resposta no balão acima da barra (texto como texto; os botões guardados para o toque). */
function mostrarBalao(barra, r, { pelaIA = false, aviso: avisoDaIA = '' } = {}) {
  const balao = barra.querySelector('[data-barra-balao]');
  if (!balao) return;
  const exemplos = barra.querySelector('[data-barra-exemplos]');
  if (exemplos) exemplos.hidden = true;
  let leitura = '';
  if (pelaIA) leitura = html`<p class="zap-balao-leitura">${marcaLidoPelaIA()}</p>`;
  else if (avisoDaIA) leitura = linhaDasRegras(avisoDaIA);
  balao.innerHTML = html`<div class="zap-balao-dentro" data-resposta="${r.tipo}" data-resposta-chave="${r.chave || ''}">
    <div class="zap-balao-topo">
      <div class="zap-balao-textos">
        <p class="zap-balao-texto" data-balao-texto>${r.texto}</p>
        ${r.sub ? html`<p class="zap-balao-sub" data-balao-sub>${r.sub}</p>` : ''}
        ${r.obraNome ? html`<p class="zap-balao-sub" data-balao-obra>Obra: ${r.obraNome}</p>` : ''}
        ${r.selos && r.selos.length ? html`<div class="selos">${r.selos}</div>` : ''}
        ${leitura}
      </div>
      <button class="botao-icone zap-balao-fechar" type="button" data-acao="balao-fechar" aria-label="${TEXTOS_DA_BARRA.fechar}" title="${TEXTOS_DA_BARRA.fechar}">${icone('fechar')}</button>
    </div>
    ${r.opcoes.length ? html`<div class="zap-balao-acoes">${r.opcoes.map((op, i) => botao({ rotulo: op.rotulo, acao: 'balao-abrir', tipo: i === 0 ? 'primario' : 'secundario', dados: { opcao: String(i) } }))}</div>` : ''}
  </div>`.toString();
  balao.hidden = false;
  opcoesDoBalao.set(barra, r.opcoes);
  anunciar(barra, [r.texto, r.sub, r.obraNome ? `Obra: ${r.obraNome}` : ''].filter(Boolean).join('. '));
}

/** Some o balão e os exemplos. */
function esconderRespostas(barra) {
  if (!barra) return;
  const balao = barra.querySelector('[data-barra-balao]');
  if (balao && !balao.hidden && !balao.querySelector('[data-ia-pensando]')) {
    balao.hidden = true;
    balao.replaceChildren();
  }
  const exemplos = barra.querySelector('[data-barra-exemplos]');
  if (exemplos && !exemplos.hidden) {
    exemplos.hidden = true;
    exemplos.replaceChildren();
  }
  opcoesDoBalao.delete(barra);
}

/** Os 3 primeiros exemplos que o papel da pessoa abre agora, como botões acima da barra. */
/** As dicas curtas embaixo do microfone grande (as mesmas frases dos exemplos, só as que a pessoa abre; até 2). */
async function mostrarDicas(barra, rota = '') {
  const caixa = barra.querySelector('[data-barra-dicas]');
  if (!caixa) return;
  try {
    const c = await contextoDosGrupos();
    if (!caixa.isConnected) return;
    // A tela inicial simples (sem obra de verdade; a de exemplo não conta): as dicas são as dela, que não pedem obra
    // (revisão 3, achado 8: as dicas combinam com a tela).
    if (rota === 'inicio' && c.criaObra && !temObraDeVerdade(c) && novidadeLigada('inicioSimples')) {
      // Com a estimativa primeiro, a dica de começar leva o nome do botão grande da tela ("Fazer a estimativa";
      // para quem faz conta para cliente, "Novo orçamento").
      const comEstimativa = novidadeLigada('estimativaPrimeiro') && await nasceComoEstimativa().catch(() => false);
      const paraCliente = comEstimativa && await contaParaCliente().catch(() => false);
      if (!caixa.isConnected) return;
      const textoDaDica = (d) => (d.pedido === 'comecar' && comEstimativa ? (paraCliente ? 'Novo orçamento' : 'Fazer a estimativa') : d.texto);
      caixa.innerHTML = DICAS_SEM_OBRA.map((d) => html`<button class="chip zap-exemplo" type="button" data-acao="barra-dica-inicio" data-pedido="${d.pedido}">${textoDaDica(d)}</button>`.toString()).join('');
      caixa.hidden = false;
      return;
    }
    // A tela inicial com obra (a tela única, pedido do dono, 12/12/2026): sem a linha das dicas. O microfone já diz
    // "Fale o que precisa", e a tela tem que caber sem rolar.
    if (rota === 'inicio') return;
    const liberado = (precisa) => (precisa.startsWith('numero:') ? numeroLiberado(precisa.slice(7), c) : Boolean(destinoComAlternativa(precisa, c)));
    const escolhidos = EXEMPLOS_DA_BARRA.filter((ex) => liberado(ex.precisa)).slice(0, 2);
    if (!escolhidos.length) return;
    caixa.innerHTML = escolhidos.map((ex) => html`<button class="chip zap-exemplo" type="button" data-acao="barra-exemplo" data-exemplo="${ex.texto}">${ex.texto}</button>`.toString()).join('');
    caixa.hidden = false;
  } catch {
    /* sem as dicas agora */
  }
}

/** As dicas da tela inicial simples (sem obra): o que ela mostra, sem pedir obra. */
const DICAS_SEM_OBRA = Object.freeze([
  Object.freeze({ texto: 'Quanto custa?', pedido: 'quanto-custa' }),
  Object.freeze({ texto: 'Medir com a foto', pedido: 'medir' }),
  Object.freeze({ texto: 'Começar minha obra', pedido: 'comecar' }),
]);

/**
 * Esconde a linha das dicas quando a tela rola para baixo e mostra de novo quando ela sobe ou volta ao alto, em
 * qualquer altura de tela (revisão 3, achado 24: a parte de baixo ocupava quase 190 px em 360 × 740). A barra desce
 * pela altura da linha (transform, sem mexer no lugar de nada: nenhum pulo de layout) e a linha some por trás das abas;
 * quem pediu menos movimento vê a troca sem animação (css/inicio.css).
 */
function esconderDicasAoRolar(barra, form) {
  let antes = window.scrollY;
  const aoRolar = () => {
    if (!form.isConnected) return;
    const y = window.scrollY;
    if (y <= 8) {
      form.removeAttribute('data-dicas-escondidas');
      antes = y;
      return;
    }
    if (Math.abs(y - antes) < 12) return;
    const descendo = y > antes;
    if (descendo && !form.hasAttribute('data-dicas-escondidas')) {
      const dicas = form.querySelector('[data-barra-dicas]');
      const altura = dicas && !dicas.hidden ? dicas.getBoundingClientRect().height + 8 : 0;
      barra.style.setProperty('--dicas-altura', `${Math.ceil(altura)}px`);
    }
    form.toggleAttribute('data-dicas-escondidas', descendo);
    antes = y;
  };
  window.addEventListener('scroll', aoRolar, { passive: true });
  barra.addEventListener('barra-saiu', () => window.removeEventListener('scroll', aoRolar), { once: true });
}

/** As opções da folha "Anexar": só os caminhos que já existem (a foto da obra, medir, o levantamento, a nota e o projeto). */
const OPCOES_DE_ANEXAR = Object.freeze([
  { valor: 'foto', titulo: 'Foto da obra', sub: 'Do andamento de uma etapa', icone: 'camera', aceita: 'image/*', obra: true },
  { valor: 'medir', titulo: 'Medir pela foto', sub: 'Meça a parede ou o cômodo', icone: 'fotoComMedida', aceita: null, obra: false },
  { valor: 'levantamento', titulo: 'Levantamento pela planta', sub: 'Mede paredes, piso e material pela planta', icone: 'plantaComClipe', aceita: null, obra: false },
  { valor: 'nota', titulo: 'Nota ou recibo', sub: 'Vai para "Comprei" com a nota junto', icone: 'documento', aceita: 'image/*,application/pdf,.pdf', obra: true },
  { valor: 'projeto', titulo: 'Planta ou projeto', sub: 'Junto de uma revisão de projeto', icone: 'lapis', aceita: 'image/*,application/pdf,.pdf', obra: true },
]);

/**
 * A folha "Anexar" do clipe da barra "fale primeiro". Cada opção leva ao caminho que já existe, com o arquivo escolhido
 * (câmera ou galeria, pelo seletor do aparelho). Sem obra, as opções que pedem obra levam a "Começar minha obra".
 * Exportada para os testes.
 * @param {{ir: (rota: string) => void}} o
 */
export async function abrirAnexar(o) {
  const { atual, todas, ctx } = await obraDaPergunta();
  const semObra = !ctx;
  // Quem não pode a opção na obra (pelo papel) vai para a pergunta de sempre ("O que é este arquivo?"), que explica.
  const pode = (valor) => {
    if (!ctx) return false;
    const imagem = { type: 'image/jpeg', name: 'foto.jpg' };
    return opcoesDoArquivo(ctx, imagem, { camera: false }).some((op) => op.valor === valor)
      || opcoesDoArquivo(ctx, { type: 'application/pdf', name: 'a.pdf' }, { camera: false }).some((op) => op.valor === valor);
  };
  const f = folha({
    titulo: TEXTOS_DA_BARRA.anexarTitulo,
    conteudo: html`<div class="pilha" data-anexar>
      ${ctx ? linhaDaObra(ctx, todas) : ''}
      ${lista(OPCOES_DE_ANEXAR.map((op) => {
        // Sem obra: a opção que pede obra não tem a seta (não abre direto); o selo diz por quê. O toque leva a
        // "Começar minha obra" e, com a obra criada, o Resumo oferece continuar o anexo.
        const pedeObra = op.obra && semObra;
        return {
          titulo: op.titulo,
          sub: op.sub,
          icone: op.icone,
          acao: 'anexar-escolha',
          dados: { anexar: op.valor },
          semSeta: pedeObra,
          selos: pedeObra ? etiqueta('precisa de obra') : '',
        };
      }))}
    </div>`,
    acoes: {
      trocar: async () => {
        f.fechar(null);
        await trocarEDepois(todas, atual ? atual.obra.id : null, () => abrirAnexar(o), o.ir);
      },
      'anexar-escolha': (el) => {
        const op = OPCOES_DE_ANEXAR.find((x) => x.valor === el.dataset.anexar);
        if (!op) return undefined;
        if (op.valor === 'medir') {
          f.fechar(null);
          o.ir('medir');
          return undefined;
        }
        if (op.valor === 'levantamento') {
          // O seletor abre direto do toque; com o arquivo, a tela do levantamento lê a planta.
          const escolha = anexarPlanta(o.ir);
          f.fechar(null);
          return escolha;
        }
        if (semObra) {
          f.fechar(null);
          // "Começar minha obra" (o caminho de criar na tela inicial); depois de criar, o Resumo oferece o anexo.
          guardarIntencaoDeAnexar(op.valor);
          pedirAoInicio('comecar');
          if (!['', '#', '#inicio'].includes(location.hash || '')) o.ir('inicio');
          return undefined;
        }
        // O seletor abre direto do toque (sem esperar nada antes).
        const escolha = escolherArquivo({ aceita: op.aceita });
        f.fechar(op.valor);
        return escolha.then((arquivo) => {
          if (!arquivo) return null;
          if (!pode(op.valor)) return perguntarArquivo(arquivo, { camera: false, ir: o.ir });
          return levarArquivo(op.valor, arquivo, ctx.obraId, o.ir);
        });
      },
    },
  });
  return f;
}

async function mostrarExemplos(barra) {
  const caixa = barra.querySelector('[data-barra-exemplos]');
  const balao = barra.querySelector('[data-barra-balao]');
  const campo = barra.querySelector('textarea');
  if (!caixa || !campo || (balao && !balao.hidden)) return;
  const c = await contextoDosGrupos();
  if (campo.value.trim() || !caixa.isConnected || (balao && !balao.hidden)) return;
  const liberado = (precisa) => (precisa.startsWith('numero:') ? numeroLiberado(precisa.slice(7), c) : Boolean(destinoComAlternativa(precisa, c)));
  const escolhidos = EXEMPLOS_DA_BARRA.filter((ex) => liberado(ex.precisa)).slice(0, 3);
  if (!escolhidos.length) return;
  caixa.innerHTML = escolhidos.map((ex) => html`<button class="chip zap-exemplo" type="button" data-acao="barra-exemplo" data-exemplo="${ex.texto}">${ex.texto}</button>`.toString()).join('');
  caixa.hidden = false;
}

/**
 * Depois de abrir a tela, o passo a mais da ação: tocar o botão de GERAR o arquivo (o mesmo da tela; não gasta nem
 * manda nada) e deixar em destaque o "Enviar ou salvar", que só a pessoa toca; ou pôr o foco na calculadora.
 */
function depoisDeAbrir(rota, passo) {
  const tela = document.getElementById('tela');
  const antes = tela ? tela.dataset.vez : null;
  let vezes = 0; // até uns 10 s (contados em tentativas, sem ler o relógio)
  const esperar = () => {
    const t = document.getElementById('tela');
    if (!t || ++vezes > 170 || location.hash.replace(/^#/, '') !== rota) return;
    if (t.dataset.rota !== rota || t.dataset.vez === antes) {
      setTimeout(esperar, 60);
      return;
    }
    passo(t);
  };
  setTimeout(esperar, 0);
}

function destacar(el) {
  if (!el) return;
  try {
    el.scrollIntoView({ block: 'center' });
  } catch { /* navegador antigo */ }
  el.focus({ preventScroll: true });
}

/** Espera o botão aparecer na tela (até 8 s) e põe o foco nele. */
function focarQuandoAparecer(tela, acao) {
  let vezes = 0; // até uns 8 s (contados em tentativas, sem ler o relógio)
  const procurar = () => {
    if (!tela.isConnected || ++vezes > 100) return;
    const el = tela.querySelector(`[data-acao="${acao}"]`);
    if (el) destacar(el);
    else setTimeout(procurar, 80);
  };
  procurar();
}

function focarCalculadora() {
  const calc = document.querySelector('#tela [data-calculadora]');
  if (!calc) return false;
  // Com obra aberta, a calculadora fica recolhida (as contas rápidas no lugar dela): abre antes de pôr o foco.
  abrirCalculadoraRecolhida();
  destacar(calc.querySelector('input:not([type=hidden]):not([disabled]), select, button'));
  return true;
}

/** O toque num botão do balão. */
async function seguirOpcao(opcao, o) {
  if (opcao.especial === 'trocar') {
    const { atual, todas } = await obraAtual();
    const id = await escolherObra({ todas: todas.filter((t) => t.obra.situacao !== 'fechada'), atualId: atual ? atual.obra.id : null });
    if (id === 'nova-obra') o.ir('nova-obra');
    else if (id) o.ir(location.hash.replace(/^#/, '') === 'inicio' ? 'inicio' : `obra-${id}`);
    return;
  }
  // "novo orçamento" (estimativa primeiro): a calculadora limpa, na tela inicial, como o botão da tela Estimativa.
  if (opcao.especial === 'calculadora-limpa') {
    guardarEntrada(limparEntrada({}));
    pedirAoInicio('quanto-custa');
    depoisDeAbrir('inicio', () => focarCalculadora());
    o.ir('inicio');
    return;
  }
  if (opcao.especial === 'calculadora') {
    if (location.hash.replace(/^#/, '') === 'inicio' && focarCalculadora()) return;
    depoisDeAbrir('inicio', () => focarCalculadora());
    o.ir('inicio');
    return;
  }
  if (!opcao.rota) return;
  const passo = opcao.passo;
  if (passo && (passo.gerar || passo.foco)) {
    depoisDeAbrir(opcao.rota, (tela) => {
      const gerar = passo.gerar ? tela.querySelector(`[data-acao="${passo.gerar}"]`) : null;
      if (gerar && !gerar.disabled) {
        destacar(gerar);
        gerar.click();
      }
      if (passo.foco) focarQuandoAparecer(tela, passo.foco);
    });
  }
  o.ir(opcao.rota);
}

/**
 * Manda a leitura da obra para a calculadora da tela inicial, quando ela está na tela e a leitura tem tipo com modelo.
 * @returns {boolean} true quando a calculadora recebeu
 */
function preencherCalculadora(resultado, o) {
  const calculadora = document.querySelector('#tela [data-calculadora]');
  // Sem tipo de obra, a calculadora ainda recebe a área de lazer ("quero um jardim e uma ducha").
  if (!calculadora || !resultado.leituraDaObra || (!resultado.leituraDaObra.modelo && !resultado.falaDeLazer)) return false;
  const reler = resultado.entendidoDaIA
    ? (respostas) => obras.lerEntendido(resultado.entendidoDaIA, null, respostas)
    : (respostas) => obras.lerFrase(resultado.texto, null, respostas);
  const evento = new CustomEvent(EVENTO_DE_PREENCHER, {
    cancelable: true,
    detail: { leitura: resultado.leituraDaObra, reler, frase: resultado.texto, entendido: resultado.entendidoDaIA || null, maoDeObra: resultado.maoDeObra === true },
  });
  const recebeu = !calculadora.dispatchEvent(evento);
  if (recebeu && typeof o.limpar === 'function') o.limpar();
  return recebeu;
}

function irParaObraNova(resultado, ir) {
  obras.guardarRascunho(resultado.entendidoDaIA
    ? { frase: resultado.texto, origem: 'ia', entendido: resultado.entendidoDaIA }
    : { frase: resultado.texto });
  ir('nova-obra');
}

/**
 * A nota da linha do pedido que não é da lista da obra: do catálogo do app, "não está na lista da obra" (só com obra);
 * fora do catálogo, "não está no catálogo do app" (conferência da junção A1: antes era só "fora da lista").
 */
function notaDaLinha(l, ctx) {
  if (!l || !l.foraDaLista) return '';
  if (l.material) return ctx ? html` <span class="mudo pequeno" data-linha-fora>(não está na lista da obra)</span>` : '';
  return html` <span class="mudo pequeno" data-linha-fora>(não está no catálogo do app)</span>`;
}

function abrirEntendi(resultado, { atual, todas, ctx, o, criaObra = true, funcoes = [] }) {
  const { tipo, texto } = resultado;
  const ir = o.ir;
  // Estimativa primeiro: pedido de material e a Consulta da obra são da obra iniciada. Na estimativa, a folha não
  // oferece o pedido e a pergunta vai para o assistente de dúvidas.
  const naEstimativa = Boolean(ctx && ctx.obra && emEstimativa(ctx.obra));
  const podePedir = Boolean(ctx && !naEstimativa && ctx.pode('pedirMaterial'));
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
      ${criaObra
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Conferir e criar a obra', acao: 'ir-obra', icone: 'avancar', largo: true })}</div>`
    : nota({ tipo: 'alerta', texto: TEXTOS_DA_BARRA.semCriar })}
      ${ehPedido ? html`<div class="folha-acoes" data-entendi-e-pedido>${botao({ rotulo: 'É um pedido', acao: 'e-pedido', icone: 'carrinho', tipo: 'secundario', largo: true })}</div>` : ''}
    </div>`;
  } else if (tipo === 'pedido') {
    corpo = html`<div class="pilha-p" data-entendi="pedido">
      ${linhaDaObra(ctx, todas, criaObra)}
      <p class="rotulo">Pedido de material</p>
      <ul class="entendi-lista" data-entendi-linhas>${resultado.linhas.map((l) => html`<li>${textoDaLinha(l)}${notaDaLinha(l, ctx)}</li>`)}</ul>
      ${resultado.urgente ? html`<p class="forte">Urgente: para hoje</p>` : ''}
      ${linhaDaLeitura}
      ${!ctx ? botoesSemObra(todas, criaObra) : (podePedir
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Conferir o pedido', acao: 'ir-pedido', icone: 'avancar', largo: true })}</div>`
    : semPermissao(ctx, todas, criaObra))}
      ${ctx && resultado.leituraDaObra?.lido?.tipo
    ? html`<div class="folha-acoes" data-entendi-e-obra>${botao({ rotulo: 'É uma obra nova', acao: 'escolha-obra', icone: 'obra', tipo: 'secundario', largo: true })}</div>`
    : ''}
    </div>`;
  } else if (tipo === 'compra') {
    // Compra já feita: vai para "Comprei" (registrar com a nota), não vira pedido.
    const podeComprar = Boolean(ctx && ctx.pode('registrarCompra'));
    corpo = html`<div class="pilha-p" data-entendi="compra">
      ${linhaDaObra(ctx, todas, criaObra)}
      <p class="rotulo">Compra feita</p>
      <p class="forte" data-entendi-compra>${texto}</p>
      ${!ctx ? botoesSemObra(todas, criaObra) : (podeComprar
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Registrar em "Comprei"', acao: 'ir-comprei', icone: 'avancar', largo: true })}</div>`
    : semPermissao(ctx, todas, criaObra))}
    </div>`;
  } else if (tipo === 'pergunta') {
    corpo = html`<div class="pilha-p" data-entendi="pergunta">
      ${linhaDaObra(ctx, todas, criaObra)}
      <p class="rotulo">Pergunta</p>
      <p class="forte" data-entendi-pergunta>${texto}</p>
      ${!ctx ? botoesSemObra(todas, criaObra) : (podePerguntar
    ? html`<div class="folha-acoes">${botao({ rotulo: 'Procurar na obra', acao: 'ir-consulta', icone: 'avancar', largo: true })}</div>`
    : semPermissao(ctx, todas, criaObra))}
    </div>`;
  } else {
    corpo = html`<div class="pilha-p" data-entendi="escolher">
      ${linhaDaObra(ctx, todas, criaObra)}
      <p class="forte">${TEXTOS_DA_BARRA.escolher}</p>
      <p class="mudo" data-entendi-texto>${texto}</p>
      ${lista([
    // As funções que o texto talvez peça ("garantia do piso": Memória da casa), antes das três escolhas de sempre.
    ...funcoes.map((fn, i) => ({ titulo: fn.nome, sub: TEXTOS_DA_BARRA.talvez, icone: fn.icone, acao: 'escolha-funcao', dados: { funcao: String(i) } })),
    podePedir ? { titulo: 'Pedir material', sub: 'Vira um pedido para conferir', icone: 'carrinho', acao: 'escolha-pedir' } : null,
    criaObra ? { titulo: 'Criar obra', sub: 'O texto vira a frase da obra', icone: 'pa', acao: 'escolha-obra' } : null,
    podePerguntar ? (naEstimativa
      ? { titulo: TEXTOS_DA_BARRA.perguntarAoSeuZe, sub: TEXTOS_DA_BARRA.subDoSeuZe, icone: 'seuZe', acao: 'escolha-perguntar' }
      : { titulo: 'Perguntar', sub: 'Procura na obra: projeto, guias e lista', icone: 'info', acao: 'escolha-perguntar' }) : null,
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
        if (!criaObra) return;
        f.fechar(null);
        irParaObraNova({ ...resultado, entendidoDaIA: null }, ir);
      },
      'ir-obra': () => {
        if (!criaObra) return;
        f.fechar(null);
        irParaObraNova(resultado, ir);
      },
      'escolha-funcao': (el) => {
        const fn = funcoes[Number(el.dataset.funcao)];
        if (!fn) return;
        f.fechar(null);
        seguirOpcao({ rota: fn.rota, especial: fn.especial, passo: fn.passo }, o);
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
      'ir-consulta': async () => {
        if (!ctx) return;
        f.fechar(null);
        if (naEstimativa && await abrirOAssistente(texto, [], o)) return;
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
        if (!criaObra) return;
        f.fechar(null);
        irParaObraNova({ ...resultado, entendidoDaIA: null }, ir);
      },
      'escolha-perguntar': async () => {
        if (!ctx) return;
        f.fechar(null);
        if (naEstimativa && await abrirOAssistente(texto, [], o)) return;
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

/**
 * Continua o anexo que a pessoa pediu antes de ter obra (a folha "Anexar"): abre o seletor e leva o arquivo pelo
 * caminho de sempre, na obra nova. Chamado pelo Resumo da obra ("Anexar agora").
 */
export function continuarAnexo(valor, obraId, ir) {
  const op = OPCOES_DE_ANEXAR.find((x) => x.valor === valor && x.obra);
  if (!op || !obraId) return Promise.resolve(null);
  const escolha = escolherArquivo({ aceita: op.aceita });
  return escolha.then((arquivo) => (arquivo ? levarArquivo(op.valor, arquivo, obraId, ir) : null));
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
