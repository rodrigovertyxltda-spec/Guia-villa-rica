// Entrada no app. Por enquanto o app pede só o nome (dados/instalacao.json sem conta inicial).
// A entrada pelo número do celular continua aqui, como simulação: o código aparece na tela.
// Faz parte da casca do app. O serviço por trás é js/servicos/auth.js.
// MODO SERVIDOR (dados/instalacao.json com `servidor`; docs/servidor-api.md, seção 6): a primeira tela não pede nada
// (o nome, se a pessoa quiser) e o app funciona sem conta. A entrada pelo número e código, pela API, fica na folha
// pedirParaEntrar(motivo), aberta só quando precisa (guardar na nuvem, outro celular, convidar, comprar, ação paga),
// com "Agora não" que devolve a pessoa para onde estava. Sem servidor, esta tela fica exatamente como antes.

import { html, botao, campo, logo, selo, nota, focar, folha, aviso, celular as formatarCelular } from '../ui.js';
import * as auth from '../servicos/auth.js';
import { avisarEntrou } from '../perfil.js';
import * as tempo from '../tempo.js';
import { NOME, COMPLEMENTO } from '../marca.js';
import { mascararCpf, situacaoDoCpf, TEXTO_DO_CPF, TEXTO_DO_CPF_INVALIDO } from '../nucleo/cpf.js';

/**
 * MODO SERVIDOR: o campo do CPF no passo do código (os 50 Tijolos grátis do cadastro saem uma vez por CPF). Só a
 * frase do porquê e, ao tocar, como ele é guardado; a conta funciona sem o CPF, só sem os grátis do cadastro.
 * O CPF fica só na memória desta folha até entrar: não vai para o aparelho nem para o registro.
 */
export const TEXTO_DE_COMO_O_CPF_E_GUARDADO = 'O app não guarda o CPF. A nuvem guarda só um código feito a partir dele, que não dá para ler de volta, para saber se este CPF já ganhou os Tijolos grátis. Para ver ou apagar o que a nuvem guarda de você: Configurações, Nuvem, "Baixar meus dados" ou "Apagar minha conta da nuvem".';

function campoDoCpf(valor, erro) {
  const situacao = situacaoDoCpf(valor);
  const confere = situacao === 'valido' ? html`<p class="campo-dica" data-cpf-situacao="valido">CPF confere.</p>`
    : situacao === 'invalido' && !erro ? html`<p class="campo-erro" data-cpf-situacao="invalido">${TEXTO_DO_CPF_INVALIDO}</p>`
      : html`<p class="campo-dica" data-cpf-situacao="${situacao}" hidden></p>`;
  return html`<div class="pilha-p" data-cpf>
    ${campo({ rotulo: 'CPF', nome: 'cpf', tipo: 'text', modo: 'numeric', valor: mascararCpf(valor), maximo: 14, exemplo: '000.000.000-00', erro })}
    ${confere}
    <p class="mudo pequeno" data-cpf-porque>${TEXTO_DO_CPF}</p>
    <details class="mudo pequeno" data-cpf-privacidade><summary>Como o CPF é guardado</summary><p>${TEXTO_DE_COMO_O_CPF_E_GUARDADO}</p></details>
  </div>`;
}

/** Quando o código não chega (pesquisa com usuários, rodada 2): o que fazer, sem perder nada. */
export const TEXTO_CODIGO_NAO_CHEGOU = 'Não chegou? Confira o número com o DDD, espere um minuto e peça de novo. O que você fez no app continua aqui.';

const PERFIS = [
  { id: 'construir', rotulo: 'Vou construir', sub: 'Tenho uma obra para tocar', perfis: ['construir'] },
  { id: 'profissional', rotulo: 'Sou profissional', sub: 'Trabalho em obras de outras pessoas', perfis: ['profissional'] },
  { id: 'os-dois', rotulo: 'Os dois', sub: 'Tenho obra minha e trabalho em outras', perfis: ['construir', 'profissional'] },
];

const ERROS = {
  'numero-invalido': 'Digite o DDD e o número, só com números.',
  'codigo-errado': 'Código errado. Confira e tente de novo.',
  'codigo-vencido': 'O código venceu. Peça outro.',
  'numero-nao-confirmado': 'Confirme o número de novo.',
  'falta-nome': 'Digite o seu nome.',
  'falta-perfil': 'Escolha uma das opções.',
};

function topo(texto, simulacao = true) {
  return html`<div class="porta-marca">
    ${logo()}
    <h1>${NOME}</h1>
    <p class="porta-complemento">${COMPLEMENTO}</p>
    <div class="selos">${selo('teste')}${simulacao ? selo('simulacao') : ''}</div>
    <p class="mudo">${texto}</p>
  </div>`;
}

async function render(ctx) {
  if (ctx.conta) {
    ctx.ir(ctx.depoisDeEntrar());
    return;
  }
  await auth.prepararServidor();
  if (auth.modoServidor()) {
    renderSemConta(ctx);
    return;
  }
  const estado = { passo: 'nome', numero: '', codigo: '', erro: '', perfil: '', nome: '' };

  function desenhar() {
    if (estado.passo === 'nome') {
      ctx.mostrar(html`<div class="porta">
        ${topo('Para começar, diga como você se chama.')}
        <form class="pilha" data-acao="comecar" novalidate>
          ${campo({ rotulo: 'Seu nome', nome: 'nome', tipo: 'text', valor: estado.nome, completar: 'name', maximo: 80, erro: estado.erro })}
          ${botao({ rotulo: 'Começar', envia: true, largo: true })}
        </form>
        ${botao({ rotulo: 'Entrar com o número do celular', acao: 'pelo-numero', tipo: 'texto', largo: true })}
        ${botao({ rotulo: 'Já tenho um backup deste app', href: '#config', tipo: 'texto', largo: true })}
      </div>`);
    } else if (estado.passo === 'numero') {
      ctx.mostrar(html`<div class="porta">
        ${topo('Entre com o número do seu celular.')}
        <form class="pilha" data-acao="pedir" novalidate>
          ${campo({ rotulo: 'Celular com DDD', nome: 'celular', tipo: 'tel', modo: 'tel', valor: estado.numero, completar: 'tel-national', maximo: 20, erro: estado.erro })}
          ${botao({ rotulo: 'Receber código', envia: true, largo: true })}
        </form>
        ${nota({ tipo: 'info', texto: 'Nesta versão de teste nenhuma mensagem é enviada: o código aparece na tela.' })}
        ${botao({ rotulo: 'Entrar só com o nome', acao: 'so-o-nome', tipo: 'texto', largo: true })}
      </div>`);
    } else if (estado.passo === 'codigo') {
      ctx.mostrar(html`<div class="porta">
        ${topo(`Código para o número ${formatarCelular(estado.numero)}`)}
        <div class="pilha-p">
          <p class="rotulo centro">Seu código ${selo('simulacao')}</p>
          <p class="codigo-grande" data-codigo>${estado.codigo}</p>
        </div>
        <form class="pilha" data-acao="confirmar" novalidate>
          ${campo({ rotulo: 'Digite o código', nome: 'codigo', tipo: 'text', modo: 'numeric', completar: 'one-time-code', maximo: 6, erro: estado.erro })}
          ${botao({ rotulo: 'Confirmar', envia: true, largo: true })}
          ${botao({ rotulo: 'Trocar o número', acao: 'trocar', tipo: 'texto', largo: true })}
        </form>
      </div>`);
    } else {
      ctx.mostrar(html`<div class="porta">
        ${topo('Falta pouco. Conte quem é você.')}
        <form class="pilha" data-acao="criar" novalidate>
          ${campo({ rotulo: 'Seu nome', nome: 'nome', tipo: 'text', completar: 'name', maximo: 80 })}
          <div class="pilha-p">
            <p class="campo-rotulo" id="rotulo-perfil">O que você vai fazer no app?</p>
            <div class="opcoes" role="group" aria-labelledby="rotulo-perfil">
              ${PERFIS.map((p) => html`<button class="opcao" type="button" data-acao="perfil" data-id="${p.id}" aria-pressed="${estado.perfil === p.id ? 'true' : 'false'}"><span class="opcao-texto"><span>${p.rotulo}</span><small>${p.sub}</small></span></button>`)}
            </div>
          </div>
          ${estado.erro ? html`<p class="campo-erro" role="alert">${estado.erro}</p>` : ''}
          ${botao({ rotulo: 'Começar', envia: true, largo: true })}
        </form>
      </div>`);
    }
    const primeiro = ctx.raiz.querySelector('input');
    focar(primeiro);
  }

  ctx.acoes({
    comecar: async (form, evento, valores) => {
      const r = await auth.entrarSoComNome(valores.nome);
      if (!r.ok) {
        estado.nome = valores.nome;
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
        desenhar();
        return;
      }
      // O cadastro se completa com o uso (junção do MVP, etapa B): o nome digitado aqui vai para o perfil.
      avisarEntrou(r.conta, 'nome');
      ctx.ir(ctx.depoisDeEntrar());
    },
    'pelo-numero': () => {
      estado.passo = 'numero';
      estado.erro = '';
      desenhar();
    },
    'so-o-nome': () => {
      estado.passo = 'nome';
      estado.erro = '';
      desenhar();
    },
    pedir: async (form, evento, valores) => {
      const r = await auth.pedirCodigo(valores.celular);
      if (!r.ok) {
        estado.numero = valores.celular;
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
      } else {
        estado.numero = auth.limparCelular(valores.celular);
        estado.codigo = r.codigo || '';
        estado.erro = '';
        estado.passo = 'codigo';
      }
      desenhar();
    },
    trocar: () => {
      estado.passo = 'numero';
      estado.erro = '';
      desenhar();
    },
    confirmar: async (form, evento, valores) => {
      const r = await auth.confirmarCodigo(estado.numero, valores.codigo);
      if (!r.ok) {
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
        if (r.motivo === 'codigo-vencido') estado.passo = 'numero';
        desenhar();
        return;
      }
      if (r.conta) {
        avisarEntrou(r.conta, 'celular');
        ctx.ir(ctx.depoisDeEntrar());
        return;
      }
      estado.erro = '';
      estado.passo = 'perfil';
      desenhar();
    },
    perfil: (el) => {
      estado.perfil = el.dataset.id;
      for (const b of ctx.raiz.querySelectorAll('[data-acao=perfil]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
    },
    criar: async (form, evento, valores) => {
      const escolha = PERFIS.find((p) => p.id === estado.perfil);
      const r = await auth.criarConta({ celular: estado.numero, nome: valores.nome, perfis: escolha ? escolha.perfis : [] });
      if (!r.ok) {
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
        const nome = valores.nome;
        desenhar();
        const entradaNome = ctx.raiz.querySelector('input[name=nome]');
        if (entradaNome) entradaNome.value = nome;
        return;
      }
      avisarEntrou(r.conta, 'celular');
      ctx.ir(ctx.depoisDeEntrar());
    },
  });

  desenhar();
}

// ═════════════════════════ MODO SERVIDOR ═════════════════════════

/** Primeira tela no modo servidor: sem conta e sem pergunta (o nome, se a pessoa quiser). */
function renderSemConta(ctx) {
  const estado = { nome: '' };

  function desenhar() {
    ctx.mostrar(html`<div class="porta" data-modo-servidor>
      ${topo('Para começar, se quiser, diga como você se chama.', false)}
      <form class="pilha" data-acao="comecar" novalidate>
        ${campo({ rotulo: 'Seu nome (se quiser)', nome: 'nome', tipo: 'text', valor: estado.nome, completar: 'name', maximo: 80 })}
        ${botao({ rotulo: 'Começar', envia: true, largo: true })}
      </form>
      ${botao({ rotulo: 'Já uso em outro celular', acao: 'outro-celular', tipo: 'texto', largo: true })}
      ${botao({ rotulo: 'Já tenho um backup deste app', href: '#config', tipo: 'texto', largo: true })}
    </div>`);
  }

  ctx.acoes({
    comecar: async (form, evento, valores) => {
      estado.nome = valores.nome || '';
      const r = await auth.comecarSemConta(valores.nome);
      if (!r.ok) {
        desenhar();
        aviso('Não deu certo. Tente de novo.', { tipo: 'erro' });
        return;
      }
      ctx.ir(ctx.depoisDeEntrar());
    },
    'outro-celular': async () => {
      // Entrar na conta da nuvem também entra no app: a tela muda sozinha para onde a pessoa ia.
      await pedirParaEntrar('outro-aparelho');
    },
  });

  desenhar();
}

const recusadosNaVisita = new Set();
let folhaDeEntrar = null;

/**
 * Aviso de quando a pessoa acabou de entrar na conta da nuvem. Conta as obras que sobem (r.obras), nunca os registros
 * da fila (uma obra só pode ter centenas deles).
 * @param {{obras?: number, outroNumero?: boolean}} r resposta de auth.confirmarCodigoDoServidor
 * @param {string} motivo
 */
export function textoDeQuemEntrou(r, motivo) {
  // Este aparelho tinha a conta de outro número: as obras dela ficam aqui, sem subir para a conta de quem entrou.
  if (r.outroNumero) return 'Pronto! Você entrou com o seu número. As obras do outro número continuam neste aparelho e não vão para a sua conta.';
  if (motivo === 'convite') return 'Pronto! Você entrou. Abrindo o convite.';
  const obras = Number.isInteger(r.obras) && r.obras > 0 ? r.obras : 0;
  if (obras === 1) return 'Pronto! A sua obra está indo para a nuvem.';
  if (obras > 1) return `Pronto! As suas ${obras} obras estão indo para a nuvem.`;
  return 'Pronto! Você entrou.';
}

/**
 * MODO SERVIDOR: o recado da tela do convite (js/telas/pessoas/convite.js) nos estados que só existem com servidor
 * ('entrar', 'aceito', 'sem-rede', 'desconhecido'; auth.RECADOS_DO_CONVITE_NA_NUVEM). Em 'entrar', vem junto o botão
 * "Entrar com o número" (data-acao="entrar-no-convite"), que a tela liga a entrarParaAbrirConvite(ctx).
 * @param {string} estado o `estado` de auth.situacaoDoConvite
 * @returns {import('../ui.js').Trecho|''} '' quando o estado não é da nuvem
 */
export function recadoDoConviteNaNuvem(estado) {
  const recado = auth.RECADOS_DO_CONVITE_NA_NUVEM[estado];
  if (!recado) return '';
  return html`<div class="pilha-p" data-convite-nuvem="${estado}">
    ${nota({ tipo: recado.tipo, texto: recado.texto })}
    ${estado === 'entrar' ? botao({ rotulo: 'Entrar com o número', acao: 'entrar-no-convite', largo: true }) : ''}
  </div>`;
}

/**
 * MODO SERVIDOR: "Entrar com o número" na tela do convite. Abre a folha de entrar com a frase do convite; entrou, a
 * tela do convite desenha de novo (o convite é aceito no servidor e a obra chega pela nuvem).
 * @param {{atualizar?: Function}} [ctx] contexto da tela
 * @returns {Promise<boolean>} true quando entrou
 */
export async function entrarParaAbrirConvite(ctx) {
  const entrou = await pedirParaEntrar('convite');
  if (entrou && ctx && typeof ctx.atualizar === 'function') ctx.atualizar();
  return entrou;
}

function relogioDoReenvio(segundos) {
  const s = Math.max(0, Math.ceil(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * MODO SERVIDOR: pede para entrar com o número, numa folha por cima da tela (docs/servidor-api.md, 6.3 e 6.4).
 * Passos: o motivo com "Entrar com o número" / "Agora não"; o número ("Mandar código pelo WhatsApp" / "Mandar por
 * SMS"); o código ("Reenviar código (0:45)" / "Trocar número"). No fim, o aviso "Pronto! As suas obras estão indo para
 * a nuvem." com a contagem da fila. "Agora não" (ou fechar a folha) devolve a pessoa para onde estava; com
 * `automatico`, o mesmo motivo não pergunta de novo nesta visita.
 * Servidor de demonstração (o código volta na resposta): o código aparece na folha, com o selo "simulação".
 * @param {'guardar'|'outro-aparelho'|'convidar'|'comprar'|'acao-paga'|'convite'} motivo
 * @param {{automatico?: boolean, direto?: boolean}} [o] direto: começa no número (sem a frase do motivo)
 * @returns {Promise<boolean>} true quando a pessoa está na conta da nuvem (ou o app não tem servidor: nada a pedir);
 *   false com "Agora não", folha fechada ou erro
 */
export async function pedirParaEntrar(motivo, o = {}) {
  await auth.prepararServidor();
  if (!auth.modoServidor() || auth.entrouNoServidor()) return true;
  if (typeof document === 'undefined') return false;
  const frase = auth.MOTIVOS_PARA_ENTRAR[motivo] || auth.MOTIVOS_PARA_ENTRAR.guardar;
  if (o.automatico && recusadosNaVisita.has(motivo)) return false;
  // Uma folha de entrar por vez: um segundo pedido espera a resposta da que está aberta.
  if (folhaDeEntrar) return folhaDeEntrar;
  folhaDeEntrar = abrirFolhaDeEntrar(motivo, frase, o).finally(() => { folhaDeEntrar = null; });
  return folhaDeEntrar;
}

function abrirFolhaDeEntrar(motivo, frase, o) {
  return new Promise((resolver) => {
    const estado = {
      passo: o.direto ? 'numero' : 'motivo',
      numero: '',
      telefone: '',
      canal: 'whatsapp',
      erro: '',
      codigoSimulado: null,
      demonstracao: false,
      reenviarAte: 0,
      confirmando: false,
      terminou: false,
      cpf: '',
      erroDoCpf: '',
    };
    let relogio = null;

    const terminar = (entrou) => {
      if (estado.terminou) return;
      estado.terminou = true;
      if (relogio) clearInterval(relogio);
      relogio = null;
      if (!entrou) recusadosNaVisita.add(motivo);
      resolver(entrou);
    };

    const f = folha({
      titulo: 'Entrar',
      conteudo: html`<div class="pilha" data-entrar-na-nuvem></div>`,
      aoFechar: (valor) => {
        // A tela pode trocar sozinha no meio da confirmação (a conta entrou): quem decide é a confirmação.
        if (estado.confirmando) return;
        terminar(valor === true);
      },
      acoes: {
        'entrar-com-numero': () => {
          estado.passo = 'numero';
          estado.erro = '';
          desenhar();
        },
        'agora-nao': () => f.fechar(false),
        'pedir-codigo': async (form, evento, valores) => {
          await pedirCodigo(valores.celular, 'whatsapp');
        },
        'pedir-sms': async () => {
          const entrada = f.raiz.querySelector('input[name=celular]');
          await pedirCodigo(entrada ? entrada.value : estado.numero, 'sms');
        },
        'confirmar-codigo': async (form, evento, valores) => {
          estado.cpf = String(valores.cpf ?? '').slice(0, 14);
          const situacao = situacaoDoCpf(estado.cpf);
          if (situacao === 'invalido' || situacao === 'incompleto') {
            estado.erroDoCpf = TEXTO_DO_CPF_INVALIDO;
            desenhar();
            return;
          }
          estado.erroDoCpf = '';
          await confirmar(valores.codigo);
        },
        reenviar: async () => {
          if (estado.reenviarAte > tempo.milissegundos()) return;
          await pedirCodigo(estado.numero, estado.canal);
        },
        'trocar-numero': () => {
          estado.passo = 'numero';
          estado.erro = '';
          estado.codigoSimulado = null;
          desenhar();
        },
      },
    });

    function textoDoReenvio() {
      const falta = (estado.reenviarAte - tempo.milissegundos()) / 1000;
      return falta > 0 ? `Reenviar código (${relogioDoReenvio(falta)})` : 'Reenviar código';
    }

    function atualizarReenvio() {
      const b = f.raiz.querySelector('[data-acao=reenviar]');
      if (!b) return;
      const falta = estado.reenviarAte - tempo.milissegundos();
      const span = b.querySelector('span');
      if (span) span.textContent = textoDoReenvio();
      b.disabled = falta > 0;
      if (falta <= 0 && relogio) {
        clearInterval(relogio);
        relogio = null;
      }
    }

    function desenhar() {
      const corpo = f.raiz.querySelector('[data-entrar-na-nuvem]');
      if (!corpo) return;
      if (relogio) clearInterval(relogio);
      relogio = null;
      const demonstracao = estado.demonstracao
        ? nota({ tipo: 'info', texto: html`${selo('simulacao')} Servidor de demonstração: nenhuma mensagem é enviada e o código aparece aqui.` })
        : '';
      let miolo;
      if (estado.passo === 'motivo') {
        miolo = html`<p data-motivo="${motivo}">${frase}</p>
          <div class="acoes">
            ${botao({ rotulo: 'Entrar com o número', acao: 'entrar-com-numero', largo: true })}
            ${botao({ rotulo: 'Agora não', acao: 'agora-nao', tipo: 'secundario', largo: true })}
          </div>`;
      } else if (estado.passo === 'numero') {
        miolo = html`${demonstracao}
          <form class="pilha" data-acao="pedir-codigo" novalidate>
            ${campo({ rotulo: 'Seu número de celular, com DDD', nome: 'celular', tipo: 'tel', modo: 'tel', valor: estado.numero, completar: 'tel-national', maximo: 20, erro: estado.erro })}
            ${botao({ rotulo: 'Mandar código pelo WhatsApp', envia: true, largo: true })}
            ${botao({ rotulo: 'Mandar por SMS', acao: 'pedir-sms', tipo: 'secundario', largo: true })}
          </form>
          ${botao({ rotulo: 'Agora não', acao: 'agora-nao', tipo: 'texto', largo: true })}`;
      } else {
        miolo = html`<p class="mudo">Digite o código que chegou no seu celular ${formatarCelular(estado.telefone)}.</p>
          ${estado.codigoSimulado ? html`<div class="pilha-p">
            <p class="rotulo centro">Seu código ${selo('simulacao')}</p>
            <p class="codigo-grande" data-codigo>${estado.codigoSimulado}</p>
          </div>` : ''}
          <form class="pilha" data-acao="confirmar-codigo" novalidate>
            ${campoDoCpf(estado.cpf, estado.erroDoCpf)}
            ${campo({ rotulo: 'Código', nome: 'codigo', tipo: 'text', modo: 'numeric', completar: 'one-time-code', maximo: 6, erro: estado.erro })}
            ${botao({ rotulo: 'Entrar', envia: true, largo: true })}
          </form>
          <p class="mudo pequeno" data-codigo-nao-chegou>${TEXTO_CODIGO_NAO_CHEGOU}</p>
          <div class="acoes">
            ${botao({ rotulo: textoDoReenvio(), acao: 'reenviar', tipo: 'secundario', largo: true, desligado: estado.reenviarAte > tempo.milissegundos() })}
            ${botao({ rotulo: 'Trocar número', acao: 'trocar-numero', tipo: 'texto', largo: true })}
          </div>`;
        if (estado.reenviarAte > tempo.milissegundos()) relogio = setInterval(atualizarReenvio, 1000);
      }
      corpo.innerHTML = html`${miolo}`.toString();
      const entrada = corpo.querySelector(estado.erroDoCpf ? 'input[name=cpf]' : (estado.passo === 'codigo' ? 'input[name=codigo]' : 'input'));
      focar(entrada || corpo.querySelector('button'));
    }

    async function pedirCodigo(celular, canal) {
      estado.numero = String(celular ?? '').slice(0, 20);
      const r = await auth.pedirCodigoDoServidor(celular, canal);
      if (estado.terminou) return;
      if (!r.ok) {
        estado.erro = r.texto;
        // Erro pedido do código de novo (no passo do código): volta para o número, com o texto.
        estado.passo = 'numero';
        desenhar();
        return;
      }
      estado.telefone = r.telefone;
      estado.canal = r.canal;
      estado.codigoSimulado = r.codigoSimulado;
      estado.demonstracao = estado.demonstracao || Boolean(r.codigoSimulado);
      estado.reenviarAte = tempo.milissegundos() + r.reenviarEmSegundos * 1000;
      estado.erro = '';
      estado.passo = 'codigo';
      desenhar();
    }

    async function confirmar(codigo) {
      estado.confirmando = true;
      let r;
      try {
        r = await auth.confirmarCodigoDoServidor(estado.telefone, codigo, estado.cpf);
      } finally {
        estado.confirmando = false;
      }
      if (!r.ok) {
        if (estado.terminou) return;
        if (!document.contains(f.caixa)) {
          terminar(false);
          return;
        }
        estado.erro = r.texto;
        if (r.motivo === 'codigo-vencido' || r.motivo === 'tentativas') estado.passo = 'numero';
        desenhar();
        return;
      }
      f.fechar(true);
      terminar(true);
      estado.cpf = '';
      aviso(textoDeQuemEntrou(r, motivo), { tipo: 'ok' });
      // O que a nuvem disse do CPF (por exemplo: já deu os grátis em outra conta), num aviso à parte, sem o número.
      if (r.cpf && r.cpf.texto) aviso(r.cpf.texto, { tipo: r.cpf.bonus === 'recebe' ? 'ok' : 'info' });
    }

    // Entrada do código: com os 6 números, já confere. CPF: máscara e conferência enquanto digita.
    f.raiz.addEventListener('input', (evento) => {
      const el = evento.target;
      if (el instanceof HTMLInputElement && el.name === 'cpf') {
        const mascarado = mascararCpf(el.value);
        if (mascarado !== el.value) el.value = mascarado;
        estado.cpf = mascarado;
        const linha = f.raiz.querySelector('[data-cpf-situacao]');
        const situacao = situacaoDoCpf(mascarado);
        if (linha) {
          linha.dataset.cpfSituacao = situacao;
          linha.hidden = situacao === 'vazio' || situacao === 'incompleto';
          linha.className = situacao === 'invalido' ? 'campo-erro' : 'campo-dica';
          linha.textContent = situacao === 'invalido' ? TEXTO_DO_CPF_INVALIDO : (situacao === 'valido' ? 'CPF confere.' : '');
        }
        if (situacao === 'valido' || situacao === 'vazio') {
          el.removeAttribute('aria-invalid');
          const dica = el.parentElement && el.parentElement.querySelector('.campo-erro');
          if (dica && estado.erroDoCpf) dica.remove();
          estado.erroDoCpf = '';
        }
        return;
      }
      if (!(el instanceof HTMLInputElement) || el.name !== 'codigo') return;
      const digitos = el.value.replace(/\D/g, '');
      if (digitos !== el.value) el.value = digitos.slice(0, 6);
      if (digitos.length === 6 && el.form && typeof el.form.requestSubmit === 'function') el.form.requestSubmit();
    });

    desenhar();
    auth.statusDoServidor().then((status) => {
      if (!status || !status.simulacao || status.simulacao.envioDeCodigo !== true || estado.terminou || estado.demonstracao) return;
      estado.demonstracao = true;
      if (estado.passo === 'numero') {
        const entrada = f.raiz.querySelector('input[name=celular]');
        if (entrada) estado.numero = entrada.value;
        desenhar();
      }
    }).catch(() => {});
  });
}

// ───────── MODO SERVIDOR: entrar na conta da nuvem e voltar (o "Entrar" do Prumo e do crédito) ─────────
// A rota 'entrar-na-nuvem' (js/servicos/prumo-na-nuvem.js a entrega como rotaDeEntrar) abre a folha do número e, com
// a pessoa dentro ou com "Agora não", volta para a tela de onde veio (#prumo, #credito, #autorizacoes). A tela de
// 'entrar' não serve para isso: com a conta do aparelho, ela segue sozinha para o início. Sem servidor, só diz que o
// app guarda as obras neste aparelho.

let entradaNaNuvem = null;

function voltarDaNuvem(ctx) {
  if (typeof location !== 'undefined' && location.hash === '#entrar-na-nuvem') ctx.voltar();
}

function entrarEVoltar(ctx) {
  if (entradaNaNuvem) return entradaNaNuvem;
  entradaNaNuvem = (async () => {
    try {
      await pedirParaEntrar('guardar', { direto: true });
    } finally {
      entradaNaNuvem = null;
    }
    voltarDaNuvem(ctx);
  })();
  return entradaNaNuvem;
}

async function renderEntrarNaNuvem(ctx) {
  await auth.prepararServidor();
  if (!auth.modoServidor()) {
    ctx.mostrar(html`<div class="pilha" data-entrar-na-nuvem-tela="sem-servidor">
      <p>${auth.TEXTOS_DE_ENTRAR['sem-servidor']}</p>
      ${botao({ rotulo: 'Voltar', acao: 'voltar-de-entrar', tipo: 'secundario', largo: true })}
    </div>`);
    ctx.acoes({ 'voltar-de-entrar': () => ctx.voltar() });
    return;
  }
  ctx.mostrar(html`<div class="pilha" data-entrar-na-nuvem-tela="entrar">
    <p>${auth.MOTIVOS_PARA_ENTRAR.guardar}</p>
  </div>`);
  // A tela desenha de novo no meio da entrada (a conta do aparelho vira a da nuvem): quem volta é a primeira espera.
  if (entradaNaNuvem) return;
  if (auth.entrouNoServidor()) {
    voltarDaNuvem(ctx);
    return;
  }
  entrarEVoltar(ctx);
}

export const rotas = [
  { padrao: /^entrar$/, titulo: 'Entrar', simulado: true, exemplo: false, publica: true, semCabecalho: true, render },
  { padrao: /^entrar-na-nuvem$/, titulo: 'Entrar', simulado: false, exemplo: false, render: renderEntrarNaNuvem },
];
