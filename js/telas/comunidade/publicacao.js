// Comunidade: a publicação aberta (`comunidade-publicacao-<id>`; desenho, seções 3.6 e 3.10). O cartão inteiro (todas
// as fotos, que abrem inteiras com "Aproximar", e os marcados aceitos) e, embaixo, os comentários: mais antigos
// primeiro, 20 por vez, com "Responder" (uma camada só) e o menu (denunciar; apagar o meu; esconder, se a publicação é
// minha). O campo de comentar fica fixo embaixo, com microfone e o mesmo filtro de contato e ofensa; o comentário novo
// passa pela conferência automática e vai ao ar na hora ("Comentário publicado."). Quem não é o autor tem "Conversar
// com {apelido}", "Ver perfil" e "Denunciar"; o autor tem "Quem mandou bem" (com o número, só ele vê), "Mudar", "Fechar comentários" e
// "Apagar". Publicação que saiu do ar (ou de quem bloqueou): "Esta publicação saiu do ar.", sem dizer por quê.

import * as ui from '../../ui.js';
import * as tempo from '../../tempo.js';
import * as porta from '../../servicos/comunidade.js';
import { TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import { campoComVoz } from '../voz.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, podeAgir, PRINCIPAL } from './casca.js';
import {
  cartaoDePublicacao, ligarCartoes, carregarOficios, carregarListas, avatarDe, haQuanto, seloDeExemplo,
  conversarCom, apagarPublicacao, filtroDoTexto, marcasDoServidor, mostrarTrechos, ehMinha, carregarFotos,
} from './cartao.js';

const { html, cru } = ui;

/** Respostas rápidas (Interage leve): um toque comenta só o emoji. */
const EMOJIS = Object.freeze(['👏', '🔥', '💪', '👷', '✅', '😂']);

/** A publicação que não aparece mais (apagada, tirada do ar, de quem bloqueou ou foi bloqueado). */
const SAIU_DO_AR = new Set(['removida', 'apagada']);

function telaQueSaiu(g) {
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="publicacao" data-esp-publicacao="saiu">
    <div class="esp-estado" data-esp-estado="saiu-do-ar">
      <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
      <h2 class="esp-estado-titulo">${t('pub.saiu')}</h2>
      <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('estado.irAoInicio'), href: '#comunidade', largo: true, dados: PRINCIPAL })}</div>
    </div>
  </section>`);
}

const comentarioValido = (c) => c && typeof c === 'object' && typeof c.texto === 'string';

/** Um comentário (e, embaixo dele, as respostas). */
function comentarioHtml(c, o) {
  const { eu, fechados, respostas = [], resposta = false } = o;
  const autor = c.autor && typeof c.autor.id === 'string' ? c.autor : null;
  const meu = c.meu === true || Boolean(autor && eu && autor.id === eu);
  const nome = autor && autor.apelido ? autor.apelido : t('pub.voce');
  const quem = autor && !meu
    ? html`<a class="esp-coment-autor" href="#comunidade-perfil-${autor.id}">${avatarDe(autor)}<span class="esp-coment-apelido">${nome}</span></a>`
    : html`<span class="esp-coment-autor">${avatarDe(autor || { apelido: nome })}<span class="esp-coment-apelido">${meu ? t('pub.voce') : nome}</span></span>`;
  const temId = typeof c.id === 'string' && c.id;
  return html`<li class="esp-coment${resposta ? ' esp-coment-resposta' : ''}" data-esp-coment="${temId ? c.id : ''}"${meu ? ui.cru(' data-esp-meu') : ''}>
    <div class="esp-coment-topo">
      ${quem}
      <span class="esp-coment-quando mudo pequeno">${haQuanto(c.criadoEm)}</span>
      ${c.emAnalise ? ui.etiqueta(t('comum.emAnalise'), 'alerta') : ''}${seloDeExemplo(c)}
    </div>
    <p class="esp-coment-texto">${c.texto}</p>
    ${temId ? html`<div class="esp-coment-acoes">
      ${!resposta && !fechados ? html`<button class="esp-coment-responder" type="button" data-acao="coment-responder" data-coment="${c.id}">${t('pub.responder')}</button>` : ''}
      ${ui.botaoIcone({ rotulo: t('pub.mais'), icone: 'pontos', acao: 'coment-menu', dados: { coment: c.id } })}
    </div>` : ''}
    ${respostas.length ? html`<ul class="esp-respostas" role="list">${respostas.map((x) => comentarioHtml(x, { ...o, respostas: [], resposta: true }))}</ul>` : ''}
  </li>`;
}

/** Os comentários em árvore de uma camada: a resposta vai embaixo do comentário que ela responde. */
function arvoreDeComentarios(itens, o) {
  const ids = new Set(itens.filter((c) => typeof c.id === 'string' && c.id).map((c) => c.id));
  const filhos = new Map();
  const topo = [];
  for (const c of itens) {
    if (c.respostaA && ids.has(c.respostaA)) {
      if (!filhos.has(c.respostaA)) filhos.set(c.respostaA, []);
      filhos.get(c.respostaA).push(c);
    } else topo.push(c);
  }
  return topo.map((c) => comentarioHtml(c, { ...o, respostas: (c.id && filhos.get(c.id)) || [] }));
}

/** `comunidade-publicacao-<id>` */
export async function telaPublicacao(ctx, id) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const eu = estado.perfil ? estado.perfil.id : null;
  await Promise.all([carregarOficios(), carregarListas()]);
  let p;
  try {
    p = await porta.publicacao(id);
  } catch (erro) {
    if (erro && (erro.codigo === 'nao-encontrado' || erro.status === 404)) {
      telaQueSaiu(g);
      return;
    }
    mostrarErro(ctx, erro);
    return;
  }
  if (!p || typeof p.id !== 'string' || SAIU_DO_AR.has(p.situacao)) {
    telaQueSaiu(g);
    return;
  }
  const minha = ehMinha(p, eu);
  const situacao = minha && typeof p.situacao === 'string' ? p.situacao : 'publicada';
  const publicada = situacao === 'publicada';
  const autor = p.autor && typeof p.autor.id === 'string' ? p.autor : null;

  // Os comentários (só de publicação no ar) e, de quem não é o autor, se dá para conversar.
  let respostaDosComentarios = null;
  let erroDosComentarios = null;
  let podeConversar = true;
  await Promise.all([
    publicada ? porta.comentarios(p.id).then((r) => { respostaDosComentarios = r; }, (erro) => { erroDosComentarios = erro; }) : null,
    !minha && autor ? porta.perfil(autor.id).then((r) => {
      if (r && r.relacao && r.relacao.podeConversar === false) podeConversar = false;
    }, () => {}) : null,
  ]);
  const comentarios = (Array.isArray(respostaDosComentarios && respostaDosComentarios.itens) ? respostaDosComentarios.itens : []).filter(comentarioValido);
  let cursor = respostaDosComentarios && typeof respostaDosComentarios.cursor === 'string' && respostaDosComentarios.cursor ? respostaDosComentarios.cursor : null;
  let fechados = respostaDosComentarios ? respostaDosComentarios.fechados === true : p.comentariosFechados === true;
  let respostaA = null;

  const ferramentasDoAutor = () => {
    if (!minha) return '';
    // Leve: as ferramentas do dono ficam recolhidas numa linha só (abertas quando a publicação foi recusada).
    return html`<details class="leve-dono"${situacao === 'recusada' ? cru(' open') : ''}><summary>${t('leve.opcoesDaPub')}</summary><section class="esp-pub-ferramentas pilha" data-esp-ferramentas aria-label="${t('pub.mais')}">
      ${situacao === 'recusada' ? html`
        ${ui.botao({ rotulo: t('eu.mudarEMandar'), href: `#comunidade-editar-${p.id}`, icone: 'lapis', largo: true, dados: PRINCIPAL })}
        ${ui.botao({ rotulo: t('eu.pedirRevisao'), href: '#comunidade-denuncias', tipo: 'secundario', largo: true })}` : html`
        ${ui.botao({ rotulo: t('pub.mudar'), href: `#comunidade-editar-${p.id}`, icone: 'lapis', tipo: 'secundario', largo: true })}
        <p class="mudo pequeno">${t('pub.mudarLinha')}</p>`}
      ${publicada ? ui.botao({ rotulo: fechados ? t('pub.abrirComentarios') : t('pub.fecharComentarios'), acao: 'pub-fechar-comentarios', icone: 'cadeado', tipo: 'secundario', largo: true }) : ''}
      ${ui.botao({ rotulo: t('pub.apagar'), acao: 'pub-apagar', icone: 'lixeira', tipo: 'perigo', largo: true })}
    </section></details>`;
  };

  const acoesDeQuemVe = () => {
    if (minha || !autor) return '';
    return html`<div class="esp-pub-de-quem-ve pilha" data-esp-de-quem-ve>
      ${podeConversar ? ui.botao({ rotulo: t('pub.conversar', { apelido: autor.apelido || '' }), acao: 'pub-conversar', icone: 'enviar', tipo: 'secundario', largo: true }) : ''}
      ${ui.botao({ rotulo: t('pub.verPerfil'), href: `#comunidade-perfil-${autor.id}`, icone: 'pessoa', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: t('pub.denunciar'), href: `#comunidade-denunciar-publicacao-${p.id}`, icone: 'alerta', tipo: 'texto', largo: true })}
    </div>`;
  };

  const listaDeComentarios = () => html`${comentarios.length
      ? html`<ul class="esp-comentarios" role="list" data-esp-comentarios>${arvoreDeComentarios(comentarios, { eu, fechados })}</ul>`
      : html`<p class="mudo" data-esp-sem-comentarios>${t('pub.semComentarios')}</p>`}
    ${cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'coment-mais', tipo: 'secundario', largo: true }) : ''}`;

  const campoDeComentar = () => {
    if (fechados) return html`<p class="esp-comentar-fechado mudo" data-esp-comentarios-fechados>${ui.icone('cadeado')}<span>${t('pub.comentariosFechados')}</span></p>`;
    return html`<form class="esp-comentar pilha" data-acao="comentar" novalidate data-esp-comentar>
      <p class="esp-respondendo" data-esp-respondendo hidden><span data-esp-respondendo-a></span>
        <button class="esp-respondendo-cancelar" type="button" data-acao="coment-cancelar-resposta">${t('comum.cancelar')}</button></p>
      <div class="leve-emojis" role="group" aria-label="${t('leve.respostaRapida')}">${EMOJIS.map((e) => html`<button class="leve-emoji" type="button" data-acao="coment-rapido" data-texto="${e}" aria-label="${t('leve.respostaRapida')}: ${e}">${e}</button>`)}</div>
      <div class="esp-comentar-linha">
        ${campoComVoz({ rotulo: t('pub.escrever'), nome: 'texto', tipo: 'textarea', linhas: 2, maximo: TAMANHOS.comentario })}
        <button class="botao-icone esp-comentar-enviar" type="submit" aria-label="${t('pub.comentar')}" title="${t('pub.comentar')}" data-esp-comentar-enviar>${ui.icone('enviar')}</button>
      </div>
      <p class="campo-erro" data-esp-comentar-erro role="alert" hidden></p>
      <ul class="esp-trechos" role="list" data-esp-trechos="comentario" hidden></ul>
    </form>`;
  };

  const blocoDosComentarios = () => {
    if (!publicada) return '';
    if (erroDosComentarios) {
      return html`<section class="esp-comentarios-bloco pilha" aria-labelledby="esp-coment-titulo" data-esp-comentarios-bloco>
        <h2 id="esp-coment-titulo" class="esp-sub">${t('pub.comentarios')}</h2>
        <p class="mudo" data-esp-comentarios-erro>${fraseDoErro(erroDosComentarios)}</p>
      </section>`;
    }
    return html`<section class="esp-comentarios-bloco pilha" aria-labelledby="esp-coment-titulo" data-esp-comentarios-bloco>
      <h2 id="esp-coment-titulo" class="esp-sub">${t('pub.comentarios')}</h2>
      <div class="pilha" data-esp-comentarios-lugar>${listaDeComentarios()}</div>
      <div class="esp-comentar-lugar" data-esp-comentar-lugar>${campoDeComentar()}</div>
    </section>`;
  };

  g.mostrar(html`<section class="esp-tela esp-publicacao pilha" data-esp-tela="publicacao" data-esp-publicacao="${p.id}">
    ${cartaoDePublicacao(p, { eu, aberta: true, quemMandouBem: true, titulo: 'h2' })}
    ${ferramentasDoAutor()}
    ${acoesDeQuemVe()}
    ${blocoDosComentarios()}
  </section>`);

  const redesenharComentarios = () => {
    const lugar = ctx.raiz.querySelector('[data-esp-comentarios-lugar]');
    if (lugar) {
      lugar.innerHTML = String(listaDeComentarios());
      carregarFotos(lugar);
    }
  };
  const textarea = () => ctx.raiz.querySelector('[data-esp-comentar] textarea[name="texto"]');
  const mostrarResposta = () => {
    const linha = ctx.raiz.querySelector('[data-esp-respondendo]');
    if (!linha) return;
    linha.hidden = !respostaA;
    const a = linha.querySelector('[data-esp-respondendo-a]');
    if (a) a.textContent = respostaA ? t('pub.respondendo', { apelido: respostaA.apelido }) : '';
  };
  const focarNoCampo = () => {
    const campo = textarea();
    if (campo) {
      campo.scrollIntoView({ block: 'center' });
      ui.focar(campo, { preventScroll: true });
    }
  };
  const tirarComentario = (cid) => {
    const i = comentarios.findIndex((c) => c.id === cid);
    if (i >= 0) comentarios.splice(i, 1);
    // As respostas de um comentário que saiu sobem para o primeiro nível (não somem da tela de quem as vê).
    redesenharComentarios();
  };

  ligarCartoes(ctx, {
    estado,
    achar: (pid) => (pid === p.id ? p : null),
    aoSumir: () => ctx.ir('comunidade-eu'),
    // Bloqueou o autor pelo menu: a publicação dele some daqui (como no perfil, volta ao início).
    aoBloquear: () => ctx.ir('comunidade'),
    aoComentar: focarNoCampo,
  });
  // Enter manda o comentário (Shift + Enter pula linha).
  const campoDoComentario = textarea();
  if (campoDoComentario) {
    campoDoComentario.setAttribute('enterkeyhint', 'send');
    campoDoComentario.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        const form = campoDoComentario.closest('form');
        if (form) form.requestSubmit();
      }
    });
  }
  ctx.acoes({
    'coment-rapido': (el) => {
      const campo = textarea();
      const form = campo && campo.closest('form');
      if (!campo || !form) return;
      campo.value = el.dataset.texto || '';
      form.requestSubmit();
    },
    'pub-conversar': () => {
      if (!podeAgir(estado, 'conversar')) return null;
      return conversarCom(autor, { publicacao: p.id });
    },
    'pub-apagar': async () => {
      await apagarPublicacao(p, { aoSumir: () => ctx.ir('comunidade-eu') });
    },
    'pub-fechar-comentarios': async () => {
      try {
        await porta.mudarPublicacao(p.id, { comentariosFechados: !fechados });
        fechados = !fechados;
        p.comentariosFechados = fechados;
        ui.aviso(t('config.mudou'), { tipo: 'ok' });
        ctx.atualizar();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'coment-mais': async () => {
      if (!cursor) return;
      try {
        const r = await porta.comentarios(p.id, cursor);
        const ja = new Set(comentarios.map((c) => c.id).filter(Boolean));
        for (const c of (Array.isArray(r && r.itens) ? r.itens : []).filter(comentarioValido)) {
          if (!c.id || !ja.has(c.id)) comentarios.push(c);
        }
        cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
        redesenharComentarios();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'coment-responder': (el) => {
      const c = comentarios.find((x) => x.id === el.dataset.coment);
      if (!c) return;
      respostaA = { id: c.id, apelido: c.autor && c.autor.apelido ? c.autor.apelido : t('pub.voce') };
      mostrarResposta();
      focarNoCampo();
    },
    'coment-cancelar-resposta': () => {
      respostaA = null;
      mostrarResposta();
      focarNoCampo();
    },
    'coment-menu': async (el) => {
      const c = comentarios.find((x) => x.id === el.dataset.coment);
      if (!c) return;
      const meu = c.meu === true || Boolean(c.autor && eu && c.autor.id === eu);
      const opcoes = [];
      if (meu) opcoes.push({ valor: 'apagar', rotulo: t('pub.apagarComentario'), icone: 'lixeira' });
      if (!meu && minha) opcoes.push({ valor: 'esconder', rotulo: t('pub.esconder'), icone: 'menos' });
      if (!meu) opcoes.push({ valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' });
      const escolha = await ui.escolher({ titulo: t('pub.mais'), opcoes });
      if (escolha === 'denunciar') {
        ctx.ir(`comunidade-denunciar-comentario-${c.id}`);
        return;
      }
      if (escolha === 'apagar') {
        const sim = await ui.confirmar({ titulo: t('pub.apagarComentario'), texto: t('pub.apagarComentarioCerteza'), sim: t('comum.apagar'), nao: t('comum.cancelar'), perigo: true });
        if (!sim) return;
      }
      if (escolha !== 'apagar' && escolha !== 'esconder') return;
      try {
        await porta.apagarComentario(c.id);
        tirarComentario(c.id);
        ui.aviso(escolha === 'apagar' ? t('pub.comentarioApagado') : t('pub.comentarioEscondido'), { tipo: 'ok' });
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    comentar: async (form, evento, valores) => {
      const texto = String((valores && valores.texto) || '').trim();
      const erroEl = form.querySelector('[data-esp-comentar-erro]');
      const trechos = form.querySelector('[data-esp-trechos]');
      // A frase do erro e, embaixo, o trecho marcado com o motivo (a pessoa vê o que trocar; nada é apagado sozinho).
      const dizer = (frase, marcas = []) => {
        erroEl.textContent = frase;
        erroEl.hidden = !frase;
        mostrarTrechos(trechos, frase ? marcas : []);
      };
      if (!texto) {
        focarNoCampo();
        return;
      }
      if (!podeAgir(estado, 'comentar')) return;
      const filtro = filtroDoTexto(texto, 'comentario');
      if (filtro) {
        dizer(t(`erro.${filtro.codigo}`), filtro.marcas);
        return;
      }
      dizer('');
      try {
        const r = await porta.comentar(p.id, texto, respostaA ? respostaA.id : null);
        const veio = r && r.comentario && typeof r.comentario === 'object' ? r.comentario : {};
        comentarios.push({
          ...veio,
          id: typeof veio.id === 'string' ? veio.id : null,
          texto: typeof veio.texto === 'string' ? veio.texto : texto,
          respostaA: veio.respostaA !== undefined ? veio.respostaA : (respostaA ? respostaA.id : null),
          criadoEm: typeof veio.criadoEm === 'string' ? veio.criadoEm : tempo.agora(),
          emAnalise: veio.emAnalise === true,
          meu: true,
        });
        const campo = textarea();
        if (campo) campo.value = '';
        respostaA = null;
        mostrarResposta();
        redesenharComentarios();
        // O comentário já aparece na lista: aviso só quando ele ainda espera a internet.
        if (r && r.naFila) ui.aviso(t('estado.vaiQuandoVoltar'), { tipo: 'info' });
        const ultimo = ctx.raiz.querySelector('[data-esp-comentarios-lugar] .esp-coment:last-of-type');
        if (ultimo) ultimo.scrollIntoView({ block: 'nearest' });
      } catch (erro) {
        if (erro && erro.codigo === 'comentarios-fechados') {
          fechados = true;
          const lugar = ctx.raiz.querySelector('[data-esp-comentar-lugar]');
          if (lugar) lugar.innerHTML = String(campoDeComentar());
          redesenharComentarios();
          return;
        }
        // 422 texto-com-*: o servidor confere de novo (as palavras barradas só ele tem) e manda o trecho para marcar.
        dizer(fraseDoErro(erro), marcasDoServidor(erro, texto, 'texto'));
      }
    },
  });
}
