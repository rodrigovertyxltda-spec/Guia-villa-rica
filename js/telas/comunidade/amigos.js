// Comunidade: Amigos (`comunidade-amigos`; desenho, seção 3.9). Três partes: "Pedidos para você" (Aceitar · Recusar),
// "Amigos" (lista com busca; menu: Conversar, Desfazer amizade, Bloquear) e "Pedidos que enviei" (Cancelar pedido).
// Embaixo, as sugestões em duas linhas, "Da sua cidade" e "Do seu ofício", com "Adicionar" e "Agora não". Recusar e
// desfazer são silenciosos. Nunca "amigos em comum", nunca contatos do celular, nunca número de amigos: a lista é só
// minha ("Só você vê seus amigos.").

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, fraseDoErro, podeAgir, pedirApelido, mostrarErro, PRINCIPAL } from './casca.js';
import { cartaoDePerfil, carregarOficios, carregarFotos, conversarCom } from './cartao.js';
import { perguntarBloqueio } from './denunciar.js';
import { semAcento } from './cidades.js';

const { html } = ui;

const LISTAS = Object.freeze(['recebidos', 'amigos', 'enviados']);

const perfilValido = (p) => p && typeof p === 'object' && typeof p.id === 'string' && p.id;
// Quem está só olhando nunca é sugerido, nem eu mesmo (o servidor já tira; aqui é a segunda trava).
const sugerivel = (p, eu) => perfilValido(p) && p.soOlhar !== true && p.id !== eu;

/** Os perfis de uma resposta de `amizades` ({ itens: [{ perfil, desde }] }). */
function perfisDe(r) {
  return (Array.isArray(r && r.itens) ? r.itens : []).map((x) => (x && x.perfil) || null).filter(perfilValido);
}

/** `comunidade-amigos` */
export async function telaAmigos(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  if (estado.perfil && estado.perfil.soOlhar === true) {
    g.mostrar(html`<section class="esp-tela esp-amigos pilha" data-esp-tela="amigos" data-esp-amigos="so-olhar">
      <div class="esp-estado" data-esp-estado="precisa-apelido">
        <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
        <h2 class="esp-estado-titulo">${t('estado.precisaPerfil', { isso: t('estado.isso.amizade') })}</h2>
        <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('estado.criarApelido'), acao: 'amigos-criar-apelido', largo: true, dados: PRINCIPAL })}</div>
      </div>
    </section>`);
    ctx.acoes({ 'amigos-criar-apelido': () => pedirApelido('amizade') });
    return;
  }
  await carregarOficios();
  const meuId = estado.perfil ? estado.perfil.id : null;
  const demo = porta.emDemonstracao();

  const listas = { recebidos: [], amigos: [], enviados: [] };
  const cursores = { recebidos: null, amigos: null, enviados: null };
  let sugestoes = { daCidade: [], doOficio: [] };
  let erroDasSugestoes = null;
  let erroDaLista = null;
  const lerLista = async (lista, mais = false) => {
    const r = await porta.amizades(lista, mais ? cursores[lista] : undefined);
    const novos = perfisDe(r).filter((p) => !listas[lista].some((x) => x.id === p.id));
    listas[lista] = mais ? listas[lista].concat(novos) : perfisDe(r);
    cursores[lista] = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
  };
  await Promise.all([
    ...LISTAS.map((l) => lerLista(l).catch((erro) => { erroDaLista = erroDaLista || erro; })),
    porta.sugestoes().then((r) => {
      sugestoes = {
        daCidade: (Array.isArray(r && r.daCidade) ? r.daCidade : []).filter((p) => sugerivel(p, meuId)),
        doOficio: (Array.isArray(r && r.doOficio) ? r.doOficio : []).filter((p) => sugerivel(p, meuId)),
      };
    }, (erro) => { erroDasSugestoes = erro; }),
  ]);
  if (erroDaLista && !LISTAS.some((l) => listas[l].length)) {
    mostrarErro(ctx, erroDaLista);
    return;
  }
  // Quem já é amigo ou tem pedido não aparece como sugestão.
  const jaTem = () => new Set(LISTAS.flatMap((l) => listas[l].map((p) => p.id)));
  let busca = '';

  const maisDe = (lista) => (cursores[lista] ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'amigos-mais', tipo: 'secundario', largo: true, dados: { lista } }) : '');

  const secaoDosRecebidos = () => (listas.recebidos.length ? html`<section class="pilha" aria-labelledby="esp-amigos-pedidos" data-esp-recebidos>
    <h2 id="esp-amigos-pedidos" class="esp-sub">${t('amigos.pedidos')}</h2>
    <ul class="esp-pessoas" role="list">${listas.recebidos.map((p) => html`<li>${cartaoDePerfil(p, {
      acoes: html`${ui.botao({ rotulo: t('amigos.aceitar'), acao: 'amigos-aceitar', icone: 'certo', tipo: 'secundario', dados: { perfil: p.id } })}
        ${ui.botao({ rotulo: t('amigos.recusar'), acao: 'amigos-recusar', tipo: 'texto', dados: { perfil: p.id } })}`,
    })}</li>`)}</ul>
    ${maisDe('recebidos')}
  </section>` : '');

  const amigosAchados = () => {
    const s = semAcento(busca);
    return s ? listas.amigos.filter((p) => semAcento(p.apelido || '').includes(s)) : listas.amigos;
  };
  const listaDosAmigos = () => {
    const achados = amigosAchados();
    if (!achados.length) return html`<p class="mudo" data-esp-amigos-nenhum>${t('amigos.nenhumAchado')}</p>`;
    return html`<ul class="esp-pessoas" role="list" data-esp-lista-amigos>${achados.map((p) => html`<li>${cartaoDePerfil(p, {
      acoes: ui.botaoIcone({ rotulo: t('pub.mais'), icone: 'pontos', acao: 'amigos-menu', dados: { perfil: p.id } }),
    })}</li>`)}</ul>${maisDe('amigos')}`;
  };
  const secaoDosAmigos = () => (listas.amigos.length ? html`<section class="pilha" aria-labelledby="esp-amigos-lista" data-esp-amigos-lista>
    <h2 id="esp-amigos-lista" class="esp-sub">${t('amigos.lista')}</h2>
    ${ui.campo({ rotulo: t('amigos.buscar'), nome: 'busca-amigo', valor: busca, completar: 'off' })}
    <div data-esp-amigos-achados>${listaDosAmigos()}</div>
  </section>` : '');

  const secaoDosEnviados = () => (listas.enviados.length ? html`<section class="pilha" aria-labelledby="esp-amigos-enviados" data-esp-enviados>
    <h2 id="esp-amigos-enviados" class="esp-sub">${t('amigos.enviados')}</h2>
    <ul class="esp-pessoas" role="list">${listas.enviados.map((p) => html`<li>${cartaoDePerfil(p, {
      linha: t('perfil.pedidoEnviado'),
      // Na demonstração, um perfil de exemplo nunca responde sozinho: "Simular aceite" faz o papel dele.
      acoes: html`${demo && p.exemplo === true ? ui.botao({ rotulo: t('demo.simularAceite'), acao: 'amigos-simular-aceite', icone: 'certo', tipo: 'secundario', dados: { perfil: p.id } }) : ''}
        ${ui.botao({ rotulo: t('amigos.cancelar'), acao: 'amigos-cancelar', tipo: 'texto', dados: { perfil: p.id } })}`,
    })}</li>`)}</ul>
    ${maisDe('enviados')}
  </section>` : '');

  const linhaDeSugestoes = (titulo, itens, qual) => {
    const ja = jaTem();
    const livres = itens.filter((p) => !ja.has(p.id));
    if (!livres.length) return '';
    return html`<h3 class="esp-sub esp-sub-pequeno">${titulo}</h3>
      <ul class="esp-pessoas" role="list" data-esp-sugestoes="${qual}">${livres.map((p) => html`<li>${cartaoDePerfil(p, {
        acoes: html`${ui.botao({ rotulo: t('amigos.adicionar'), acao: 'amigos-adicionar', icone: 'mais', tipo: 'secundario', dados: { perfil: p.id } })}
          ${ui.botao({ rotulo: t('comum.agoraNao'), acao: 'amigos-agora-nao', tipo: 'texto', dados: { perfil: p.id } })}`,
      })}</li>`)}</ul>`;
  };
  const secaoDasSugestoes = () => {
    const daCidade = linhaDeSugestoes(t('amigos.daCidade'), sugestoes.daCidade, 'cidade');
    const doOficio = linhaDeSugestoes(t('amigos.doOficio'), sugestoes.doOficio, 'oficio');
    let corpo;
    if (erroDasSugestoes) corpo = html`<p class="mudo" data-esp-sugestoes-erro>${fraseDoErro(erroDasSugestoes)}</p>`;
    else if (!String(daCidade) && !String(doOficio)) corpo = html`<p class="mudo" data-esp-sugestoes-vazio>${t('amigos.sugestoesVazio')}</p>`;
    else corpo = html`${daCidade}${doOficio}`;
    return html`<section class="pilha" id="esp-amigos-sugestoes" tabindex="-1" aria-labelledby="esp-amigos-sugestoes-titulo" data-esp-sugestoes-secao>
      <h2 id="esp-amigos-sugestoes-titulo" class="esp-sub">${t('amigos.sugestoes')}</h2>
      ${corpo}
    </section>`;
  };

  const desenhar = () => {
    const nada = !LISTAS.some((l) => listas[l].length);
    g.mostrar(html`<section class="esp-tela esp-amigos pilha" data-esp-tela="amigos">
      <p class="mudo pequeno" data-esp-so-voce>${ui.icone('cadeado')}<span>${t('amigos.soVoce')}</span></p>
      ${nada ? html`<div data-esp-amigos-vazio>${ui.vazio({
        icone: 'turma',
        titulo: t('amigos.vazio'),
        pequeno: true,
        acoes: [
          ui.botao({ rotulo: t('amigos.verSugestoes'), acao: 'amigos-ver-sugestoes', tipo: 'secundario' }),
          ui.botao({ rotulo: t('inicio.chamarAlguem'), acao: 'amigos-chamar', icone: 'compartilhar', tipo: 'texto' }),
        ],
      })}</div>` : ''}
      ${secaoDosRecebidos()}
      ${secaoDosAmigos()}
      ${secaoDosEnviados()}
      ${secaoDasSugestoes()}
    </section>`);
    carregarFotos(ctx.raiz);
    const campo = ctx.raiz.querySelector('input[name="busca-amigo"]');
    if (campo) {
      campo.addEventListener('input', () => {
        busca = campo.value;
        const lugar = ctx.raiz.querySelector('[data-esp-amigos-achados]');
        if (!lugar) return;
        lugar.innerHTML = String(listaDosAmigos());
        carregarFotos(lugar);
      });
    }
  };
  desenhar();

  const acharEm = (id, ...onde) => {
    for (const l of onde) {
      const p = (Array.isArray(l) ? l : []).find((x) => x.id === id);
      if (p) return p;
    }
    return null;
  };
  const tirarDe = (lista, id) => {
    listas[lista] = listas[lista].filter((x) => x.id !== id);
  };
  const focarNaSecao = (seletor) => {
    const el = ctx.raiz.querySelector(seletor);
    if (el) {
      const titulo = el.querySelector('h2') || el;
      titulo.tabIndex = -1;
      ui.focar(titulo);
    }
  };

  ctx.acoes({
    'amigos-mais': async (el) => {
      const lista = LISTAS.includes(el.dataset.lista) ? el.dataset.lista : 'amigos';
      try {
        await lerLista(lista, true);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      desenhar();
    },
    'amigos-aceitar': async (el) => {
      const p = acharEm(el.dataset.perfil, listas.recebidos);
      if (!p || !podeAgir(estado, 'amizade')) return;
      try {
        await porta.aceitarAmizade(p.id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      tirarDe('recebidos', p.id);
      listas.amigos = [p, ...listas.amigos.filter((x) => x.id !== p.id)];
      desenhar();
      ui.aviso(t('amigos.aceito'), { tipo: 'ok' });
      focarNaSecao('[data-esp-amigos-lista]');
    },
    'amigos-recusar': async (el) => {
      const p = acharEm(el.dataset.perfil, listas.recebidos);
      if (!p) return;
      try {
        await porta.recusarAmizade(p.id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      tirarDe('recebidos', p.id);
      desenhar();
    },
    'amigos-simular-aceite': async (el) => {
      const p = acharEm(el.dataset.perfil, listas.enviados);
      if (!p || !demo) return;
      try {
        await porta.simularAprovacao(p.id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      tirarDe('enviados', p.id);
      listas.amigos = [p, ...listas.amigos.filter((x) => x.id !== p.id)];
      desenhar();
      ui.aviso(t('amigos.aceito'), { tipo: 'ok' });
      focarNaSecao('[data-esp-amigos-lista]');
    },
    'amigos-cancelar': async (el) => {
      const p = acharEm(el.dataset.perfil, listas.enviados);
      if (!p) return;
      try {
        await porta.desfazerAmizade(p.id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      tirarDe('enviados', p.id);
      desenhar();
    },
    'amigos-menu': async (el) => {
      const p = acharEm(el.dataset.perfil, listas.amigos);
      if (!p) return;
      const escolha = await ui.escolher({
        titulo: p.apelido || t('pub.mais'),
        opcoes: [
          { valor: 'conversar', rotulo: t('perfil.conversar'), icone: 'enviar' },
          { valor: 'desfazer', rotulo: t('amigos.desfazer'), icone: 'menos' },
          { valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' },
        ],
      });
      if (escolha === 'conversar') {
        if (podeAgir(estado, 'conversar')) await conversarCom(p);
        return;
      }
      if (escolha === 'desfazer') {
        const sim = await ui.confirmar({ titulo: t('amigos.desfazer'), texto: t('amigos.desfazerCerteza', { apelido: p.apelido || '' }), sim: t('amigos.desfazer'), nao: t('comum.cancelar'), perigo: true });
        if (!sim) return;
        try {
          await porta.desfazerAmizade(p.id);
        } catch (erro) {
          ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
          return;
        }
        tirarDe('amigos', p.id);
        desenhar();
        return;
      }
      if (escolha === 'bloquear' && await perguntarBloqueio(p)) {
        tirarDe('amigos', p.id);
        desenhar();
      }
    },
    'amigos-adicionar': async (el) => {
      const p = acharEm(el.dataset.perfil, sugestoes.daCidade, sugestoes.doOficio);
      if (!p || !podeAgir(estado, 'amizade')) return;
      let r;
      try {
        r = await porta.pedirAmizade(p.id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      if (r && r.situacao === 'amigos') {
        listas.amigos = [p, ...listas.amigos];
        ui.aviso(t('amigos.aceito'), { tipo: 'ok' });
      } else {
        listas.enviados = [p, ...listas.enviados];
      }
      desenhar();
    },
    'amigos-agora-nao': async (el) => {
      const id = el.dataset.perfil;
      try {
        await porta.agoraNao(id);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      sugestoes = { daCidade: sugestoes.daCidade.filter((x) => x.id !== id), doOficio: sugestoes.doOficio.filter((x) => x.id !== id) };
      desenhar();
    },
    'amigos-ver-sugestoes': () => {
      const secao = ctx.raiz.querySelector('#esp-amigos-sugestoes');
      if (!secao) return;
      secao.scrollIntoView({ block: 'start' });
      ui.focar(secao, { preventScroll: true });
    },
    'amigos-chamar': () => {
      if (podeAgir(estado, 'convidar')) ctx.ir('comunidade-convites');
    },
  });
}
