// Meu perfil (rota "perfil"; docs/inicio-do-app.md, seção 8): o que o app já sabe da pessoa, com a origem numa linha
// pequena ("da obra Casa nova", "você respondeu"), e o que falta, discreto, cada item com o porquê. Ver e mudar.
// Sem barra de porcentagem, sem lembrete, sem aviso que volta (decisão sugerida 10.2): o cadastro se completa com o
// uso; esta tela só mostra e deixa mudar.
//
// - "Mudar" abre a mesma pergunta rápida (js/telas/pergunta-rapida.js) no lugar da linha; o nome, um campo de texto.
// - "Tirar" apaga e vale como recusa (N.tirar): nem pergunta, nem sugestão, nem dedução voltam por ele. O nome muda
//   (não some: a tela de entrar e os convites usam); o celular só muda pela conta.
// - Uma sugestão esperando aparece na linha do campo ("Usar MG?"), sem aviso à parte.
// Texto de dado entra como texto, nunca como HTML. Em "ver como" (só existe dentro de uma obra) esta tela não muda nada.
// Leitor de tela: "Mudar" e "Tirar" dizem de quê ("Mudar: Seu estado"); depois de mudar, tirar ou cancelar, a tela
// redesenha e o foco volta para a linha do campo (não cai no fim da página).
//
// Modo servidor (junção do MVP, etapa C; sem servidor nada disto aparece e nenhum pedido sai):
// - o que muda aqui vai também para a conta da nuvem (mudarPerfil manda os campos; o nome vai por
//   auth.mudarNomeDaConta), e o que a pessoa respondeu em outro aparelho já chega preenchido;
// - "Celular" em "O que falta" abre o pedido de entrar com o número (com "Agora não"), só enquanto a pessoa não entrou;
// - o cartão "Meu Prumo" (js/telas/prumo.js), só com o Prumo ligado no servidor; chega depois da tela, sem segurá-la.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import * as N from '../nucleo/perfil.js';
import * as auth from '../servicos/auth.js';
import { html, botao, campo, secao, focar, aviso } from '../ui.js';
import {
  garantirEstilo, carregarPerguntas, mudarPerfil, conferirUmaVez, mostrarPergunta, mostrarSugestao, contaParaAsRegras,
} from './pergunta-rapida.js';

/** O campo do perfil → a pergunta que o muda (a cidade vem junto do estado). */
const PERGUNTA_DO_CAMPO = Object.freeze({ objetivo: 'o-que-fazer', uf: 'estado', cidade: 'estado', atuacao: 'quem-e-voce', oficio: 'oficio' });

// O campo cuja linha recebe o foco quando a tela redesenhar (depois de Mudar, Tirar, Cancelar ou decidir a sugestão).
let focoDepois = null;

const limparNome = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, N.TAMANHO.nome);
const mesmoNome = (a, b) => limparNome(a).toLocaleLowerCase('pt-BR') === limparNome(b).toLocaleLowerCase('pt-BR');

/**
 * As linhas de "O que o app já sabe": as do perfil (N.oQueSabe) e, enquanto o perfil ainda não conferiu a conta, o
 * nome e a escolha da tela de entrar que a conta já tem (só para ver e mudar; não se tiram daqui).
 */
function linhasQueSabe(perfil, conta, perguntas, obras) {
  const linhas = N.oQueSabe(perfil, { obras, perguntas });
  const tem = new Set(linhas.map((l) => l.campo));
  const doCampo = (c) => perguntas.campos.find((x) => x.campo === c);
  const daConta = dados.local.ler('entrada-inicial') === 'feita' ? perguntas.origens.conta : perguntas.origens.entrar;
  const extras = [];
  const nome = limparNome(conta.nome);
  if (!tem.has('nome') && nome && doCampo('nome')) {
    extras.push({ campo: 'nome', rotulo: doCampo('nome').rotulo, valor: nome, texto: nome, origem: 'entrar', linha: daConta, podeMudar: true, podeTirar: false });
  }
  const atuacao = N.atuacaoDaConta(contaParaAsRegras(conta), { perguntas });
  if (!tem.has('atuacao') && atuacao && doCampo('atuacao')) {
    extras.push({ campo: 'atuacao', rotulo: doCampo('atuacao').rotulo, valor: atuacao, texto: perguntas.valores.atuacao[atuacao] || atuacao, origem: 'entrar', linha: perguntas.origens.entrar, podeMudar: true, podeTirar: false });
  }
  const ordem = N.CAMPOS_DO_PERFIL;
  return [...linhas, ...extras].sort((a, b) => ordem.indexOf(a.campo) - ordem.indexOf(b.campo));
}

function htmlDaLinha(l) {
  return html`<li class="mp-campo" data-campo="${l.campo}">
    <div class="mp-cabeca">
      <div class="mp-texto">
        <span class="mp-rotulo">${l.rotulo}</span>
        <span class="mp-valor" data-valor>${l.texto}</span>
        ${l.linha ? html`<span class="mp-origem" data-origem>${l.linha}</span>` : ''}
      </div>
      <div class="mp-acoes">
        ${l.podeMudar ? html`<button class="botao botao-texto" type="button" data-acao="mp-mudar" data-campo="${l.campo}" aria-label="Mudar: ${l.rotulo}"><span>Mudar</span></button>` : ''}
        ${l.podeTirar ? html`<button class="botao botao-texto" type="button" data-acao="mp-tirar" data-campo="${l.campo}" aria-label="Tirar: ${l.rotulo}"><span>Tirar</span></button>` : ''}
      </div>
    </div>
    <div class="mp-editor" data-editor="${l.campo}" hidden></div>
  </li>`;
}

function htmlDaFalta(item) {
  if (item.sugestao) {
    return html`<div class="mp-falta-linha" data-falta="${item.campo}">
      <span class="mp-rotulo">${item.rotulo}</span>
      <div data-sugestao-de="${item.campo}"></div>
      <div class="mp-editor" data-editor="${item.campo}" hidden></div>
    </div>`;
  }
  const abre = item.campo === 'nome' || Boolean(PERGUNTA_DO_CAMPO[item.campo]);
  // O celular é da conta: no modo servidor, a linha abre o pedido de entrar com o número (com "Agora não").
  const entra = item.campo === 'celular';
  return html`<div class="mp-falta-linha" data-falta="${item.campo}">
    ${abre || entra
    ? html`<button class="mp-falta-item" type="button" data-acao="${entra ? 'mp-entrar' : 'mp-mudar'}" data-campo="${item.campo}"><span>${item.rotulo}</span><small>${item.porQue}</small></button>`
    : html`<div class="mp-falta-item"><span>${item.rotulo}</span><small>${item.porQue}</small></div>`}
    <div class="mp-editor" data-editor="${item.campo}" hidden></div>
  </div>`;
}

async function render(ctx) {
  garantirEstilo();
  if (ctx.verComo) {
    ctx.mostrar(html`<p class="mudo">Meu perfil é de quem entrou neste aparelho.</p>`);
    return;
  }
  await conferirUmaVez();
  await auth.prepararServidor().catch(() => '');
  const naNuvem = auth.modoServidor() && auth.entrouNoServidor();
  const [perguntas, conta, obras] = await Promise.all([
    carregarPerguntas(),
    ctx.conta ? dados.ler('contas', ctx.conta.id) : null,
    dados.listar('obras').then((l) => l.map((o) => ({ id: o.id, nome: o.nome || '' }))).catch(() => []),
  ]);
  const rodape = html`<footer class="mp-rodape">
    <p class="mudo pequeno" data-onde-fica>${naNuvem ? 'Fica neste aparelho e na sua conta da nuvem.' : 'Fica só neste aparelho e no backup.'}</p>
    ${botao({ rotulo: 'Ver as boas-vindas', href: '#boas-vindas', tipo: 'texto', dados: { 'ver-boas-vindas': 'sim' } })}
  </footer>`;
  if (!perguntas || !conta) {
    ctx.mostrar(html`<div class="pilha" data-meu-perfil><p class="mudo">Não deu para abrir o perfil agora.</p>${rodape}</div>`);
    return;
  }
  const perfil = N.limparPerfil(conta.perfil, { perguntas });
  const sabe = linhasQueSabe(perfil, conta, perguntas, obras);
  // O ofício da lista grande (dados/profissoes.json) aparece pelo nome; o escrito pela pessoa, como ela escreveu.
  const doOficio = sabe.find((l) => l.campo === 'oficio' && typeof l.valor === 'string' && !perguntas.oficios.some((x) => x.id === l.valor));
  if (doOficio) {
    const lista = await import('../servicos/rede.js').then((rede) => rede.listaDeProfissoes()).catch(() => null);
    const p = lista && Array.isArray(lista.profissoes) ? lista.profissoes.find((x) => x.id === doOficio.valor) : null;
    if (p) doOficio.texto = p.nome;
  }
  // O celular só falta para quem ainda não entrou com o número (modo servidor); quem já entrou não vê o pedido.
  const falta = N.oQueFalta(perfil, perguntas, { modoServidor: auth.modoServidor() && !naNuvem, obras, conta: contaParaAsRegras(conta) })
    .filter((item) => !sabe.some((l) => l.campo === item.campo));

  ctx.mostrar(html`<div class="pilha" data-meu-perfil>
    <div data-prumo-lugar hidden></div>
    ${secao('O que o app já sabe', sabe.length
    ? html`<ul class="mp-campos" data-sabe>${sabe.map(htmlDaLinha)}</ul>`
    : html`<p class="mudo" data-sabe-vazio>Ainda nada. O app aprende com o que você faz nele.</p>`)}
    ${falta.length ? html`<section class="secao mp-secao-falta" data-falta-lista aria-labelledby="mp-falta-titulo">
      <header class="secao-topo"><h2 id="mp-falta-titulo">O que falta</h2></header>
      <div class="mp-falta">${falta.map(htmlDaFalta)}</div>
    </section>` : ''}
    ${rodape}
  </div>`);

  // O cartão "Meu Prumo": só no modo servidor com o Prumo ligado lá (sem isso, nenhum pedido sai). Não segura a tela.
  porOCartaoDoPrumo(ctx.raiz);

  // As sugestões esperando, na linha do campo, também as que a pessoa já viu e deixou de lado em outra tela: aqui é o
  // lugar delas, para quando a pessoa quiser. Mostrar aqui não conta como vez (contar: false).
  for (const item of falta) {
    if (!item.sugestao) continue;
    const caixa = ctx.raiz.querySelector(`[data-sugestao-de="${item.campo}"]`);
    if (caixa) {
      await mostrarSugestao(caixa, item.sugestao, {
        compacta: true, contar: false, voltarFoco: null, aoDecidir: () => { focoDepois = item.campo; ctx.atualizar(); },
      });
    }
  }

  // O foco volta para a linha do campo que acabou de mudar (a tela nova já está no lugar na volta seguinte).
  if (focoDepois) {
    const c = focoDepois;
    focoDepois = null;
    setTimeout(() => {
      const raiz = ctx.raiz;
      const alvo = raiz.querySelector(`li[data-campo="${c}"] [data-acao=mp-mudar]`)
        || raiz.querySelector(`[data-falta="${c}"] [data-acao=mp-mudar]`)
        || raiz.querySelector(`[data-falta="${c}"] .pr-texto`)
        || raiz.querySelector('[data-sabe] [data-acao=mp-mudar]');
      if (alvo && alvo.isConnected) focar(alvo);
    }, 0);
  }

  const fecharEditores = () => {
    for (const ed of ctx.raiz.querySelectorAll('.mp-editor')) {
      ed.replaceChildren();
      ed.hidden = true;
    }
  };

  const abrirNome = (editor) => {
    editor.hidden = false;
    editor.innerHTML = html`<form class="mp-formulario" data-acao="mp-nome" novalidate>
      ${campo({ rotulo: 'Seu nome', nome: 'nome', tipo: 'text', valor: limparNome(conta.nome), completar: 'name', maximo: N.TAMANHO.nome, dica: conta.celular ? '' : 'Para entrar de novo neste aparelho, use o nome novo.' })}
      <div class="acoes-lado">
        ${botao({ rotulo: 'Guardar', tipo: 'primario', envia: true })}
        ${botao({ rotulo: 'Cancelar', acao: 'mp-cancelar', tipo: 'texto' })}
      </div>
    </form>`.toString();
    focar(editor.querySelector('input[name=nome]'));
  };

  const atualDoCampo = (c) => {
    if (c === 'cidade') return perfil.campos.uf ? perfil.campos.uf.valor : null;
    const linha = sabe.find((l) => l.campo === c);
    return linha ? linha.valor : null;
  };

  ctx.acoes({
    'mp-mudar': async (el) => {
      const c = el.dataset.campo;
      fecharEditores();
      const editor = ctx.raiz.querySelector(`.mp-editor[data-editor="${c}"]`);
      if (!editor) return;
      if (c === 'nome') {
        abrirNome(editor);
        return;
      }
      const id = PERGUNTA_DO_CAMPO[c];
      if (!id) return;
      await mostrarPergunta(editor, id, {
        agoraNao: false,
        cancelar: 'Cancelar',
        focar: true,
        noPerfil: true,
        atual: atualDoCampo(c),
        cidade: perfil.campos.cidade ? perfil.campos.cidade.valor : '',
        voltarFoco: null,
        aoTerminar: () => { focoDepois = c; ctx.atualizar(); },
      });
    },
    'mp-tirar': async (el) => {
      const c = el.dataset.campo;
      const agora = tempo.agora();
      await mudarPerfil((p) => N.tirar(p, c, { agora, perguntas }));
      focoDepois = c;
      ctx.atualizar();
    },
    'mp-cancelar': () => {
      fecharEditores();
      focar(ctx.raiz.querySelector('li[data-campo="nome"] [data-acao=mp-mudar]'));
    },
    'mp-nome': async (form, evento, valores) => {
      const nome = limparNome(valores.nome);
      const erro = form.querySelector('.campo-erro');
      if (erro) erro.remove();
      const mostrarErro = (texto) => {
        const p = document.createElement('p');
        p.className = 'campo-erro';
        p.textContent = texto;
        form.querySelector('.campo').append(p);
        form.querySelector('input[name=nome]').setAttribute('aria-invalid', 'true');
      };
      if (!nome) {
        mostrarErro('Escreva o seu nome.');
        return;
      }
      if (!conta.celular) {
        // A tela de entrar acha a conta só pelo nome: dois nomes iguais neste aparelho não dá.
        const outra = await dados.primeiro('contas', { onde: (c) => c.id !== conta.id && !c.removido && !c.celular && mesmoNome(c.nome, nome) });
        if (outra) {
          mostrarErro('Já tem outra conta com esse nome neste aparelho.');
          return;
        }
      }
      const agora = tempo.agora();
      await mudarPerfil((p) => N.completarPeloUso(p, { tipo: 'nome-mudou', nome }, { agora, perguntas }).perfil, { nome });
      // O nome da conta, com a data (e, com a conta da nuvem, o nome novo vai para o perfil de lá).
      await auth.mudarNomeDaConta(nome);
      aviso('Nome guardado.', { tipo: 'ok' });
      focoDepois = 'nome';
      ctx.atualizar();
    },
    'mp-entrar': async () => {
      const { pedirParaEntrar } = await import('./entrar.js');
      const entrou = await pedirParaEntrar('guardar');
      if (entrou) {
        focoDepois = 'celular';
        ctx.atualizar();
      }
    },
  });
}

/**
 * Põe o cartão "Meu Prumo" no alto da tela quando o servidor responder (o último visto, sem internet). Sem servidor,
 * sem a política publicada, com o Prumo desligado no servidor ou sem a conta da nuvem: nada aparece e nada é pedido.
 */
async function porOCartaoDoPrumo(raiz) {
  try {
    if (!auth.modoServidor() || !auth.entrouNoServidor()) return;
    const servico = await import('../servicos/prumo.js');
    if (!(await servico.prumoNoApp())) return;
    const [{ cartaoDoPrumo }, prumo] = await Promise.all([import('./prumo.js'), servico.meuPrumo()]);
    const lugar = raiz && raiz.isConnected ? raiz.querySelector('[data-prumo-lugar]') : null;
    const cartao = cartaoDoPrumo(prumo).toString().trim();
    if (!lugar || !cartao) return;
    lugar.innerHTML = cartao;
    lugar.hidden = false;
  } catch (erro) {
    console.warn('O cartão do Prumo não apareceu agora:', erro && erro.message ? erro.message : erro);
  }
}

export const rotas = [
  { padrao: /^perfil$/, titulo: 'Meu perfil', simulado: false, exemplo: false, render },
];
