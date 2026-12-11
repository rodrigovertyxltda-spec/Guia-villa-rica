// Comunidade: minhas denúncias e decisões (`comunidade-denuncias`; desenho, seções 3.13 e 5.6). Duas abas: "Que eu
// fiz" (o que denunciei, com a situação: recebida, em análise ou resolvida, e a decisão em uma linha) e "Sobre o que é
// meu" (decisões sobre minhas publicações, comentários ou perfil: o que a equipe fez, o motivo e a data, com "Pedir
// revisão" uma vez, até 500 letras; a revisão é feita por outra pessoa da equipe). Quem denunciou nunca aparece.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import { ACOES } from '../../nucleo/comunidade-moderacao.js';
import { campoComVoz } from '../voz.js';
import { t, temTexto } from './textos.js';
import { abrirComGuarda, mostrarErro, fraseDoErro } from './casca.js';
import { FORMATO_DO_ID_NA_ROTA } from './cartao.js';
import { estadoVazio } from './conversas.js';

const { html } = ui;

const ABAS = Object.freeze(['feitas', 'sobre-mim']);
const SITUACOES = Object.freeze({ recebida: 'denuncias.recebida', 'em-analise': 'denuncias.emAnalise', resolvida: 'denuncias.resolvida' });
const TOM_DA_SITUACAO = Object.freeze({ recebida: 'neutro', 'em-analise': 'alerta', resolvida: 'ok' });

const idValido = (x) => typeof x === 'string' && FORMATO_DO_ID_NA_ROTA.test(x);

/** O motivo em palavras: código de recusa ou motivo de denúncia (ou ''). */
function motivoDe(codigo) {
  if (typeof codigo !== 'string' || !codigo) return '';
  if (temTexto(`recusa.${codigo}`)) return t(`recusa.${codigo}`);
  if (temTexto(`denunciar.motivo.${codigo}`)) return t(`denunciar.motivo.${codigo}`);
  return '';
}

/** O que foi denunciado ou decidido: "Publicação", "Comentário", "Perfil", "Conversa" ou "Mensagem". */
function nomeDoAlvo(alvo) {
  const tipo = alvo && typeof alvo.tipo === 'string' ? alvo.tipo : '';
  return temTexto(`denuncias.alvo.${tipo}`) ? t(`denuncias.alvo.${tipo}`) : '';
}

/** A decisão em uma linha: o que a equipe fez, o motivo e a data. */
function linhaDaDecisao(d) {
  if (!d || typeof d !== 'object' || !ACOES.includes(d.acao) || !temTexto(`decisao.${d.acao}`)) return '';
  const partes = [t(`decisao.${d.acao}`)];
  const motivo = motivoDe(d.motivo);
  const data = typeof d.em === 'string' && d.em ? ui.data(d.em) : '';
  return `${partes[0]}${motivo ? `: ${motivo}` : ''}${data ? ` · ${data}` : ''}`;
}

/** A tela `comunidade-denuncias`. */
export async function telaMinhasDenuncias(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  let aba = 'feitas';
  const listas = { feitas: null, 'sobre-mim': null };
  const cursores = { feitas: null, 'sobre-mim': null };
  const revisoesPedidas = new Set();

  async function carregar(qual) {
    const r = await porta.minhasDenuncias(qual);
    listas[qual] = (r && Array.isArray(r.itens) ? r.itens : []).filter((x) => x && typeof x === 'object' && idValido(x.id));
    cursores[qual] = r && typeof r.cursor === 'string' ? r.cursor : null;
  }

  try {
    await carregar('feitas');
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }

  function itemHtml(d) {
    const alvo = nomeDoAlvo(d.alvo);
    const motivo = motivoDe(d.motivo);
    const decisao = linhaDaDecisao(d.decisao);
    if (aba === 'feitas') {
      const situacao = Object.hasOwn(SITUACOES, d.situacao) ? d.situacao : 'recebida';
      return html`<li class="esp-den" data-esp-denuncia="${d.id}" data-esp-situacao="${situacao}">
        <div class="esp-den-topo">
          <span class="esp-den-motivo">${motivo || alvo}</span>
          ${ui.etiqueta(t(SITUACOES[situacao]), TOM_DA_SITUACAO[situacao])}
        </div>
        ${alvo || d.criadoEm ? html`<p class="mudo pequeno">${[alvo, typeof d.criadoEm === 'string' && d.criadoEm ? ui.data(d.criadoEm) : ''].filter(Boolean).join(' · ')}</p>` : ''}
        ${decisao ? html`<p class="esp-den-decisao" data-esp-decisao>${decisao}</p>` : ''}
      </li>`;
    }
    const decisaoId = d.decisao && idValido(d.decisao.id) ? d.decisao.id : d.id;
    const pedida = revisoesPedidas.has(decisaoId) || (d.decisao && d.decisao.revisao === 'em-analise');
    const pode = !pedida && d.decisao && d.decisao.podePedirRevisao === true;
    return html`<li class="esp-den" data-esp-denuncia="${d.id}">
      <div class="esp-den-topo"><span class="esp-den-motivo">${alvo || t('denuncias.sobreMim')}</span></div>
      ${decisao ? html`<p class="esp-den-decisao" data-esp-decisao>${decisao}</p>` : (motivo ? html`<p class="esp-den-decisao">${motivo}</p>` : '')}
      ${pode ? ui.botao({ rotulo: t('denuncias.pedirRevisao'), acao: 'den-revisao', icone: 'recarregar', tipo: 'secundario', largo: true, dados: { decisao: decisaoId } }) : ''}
      ${pedida ? html`<p class="mudo pequeno" data-esp-revisao-pedida>${ui.icone('relogio')} ${t('denuncias.revisaoPedida')}</p>` : ''}
    </li>`;
  }

  function conteudoDaAba() {
    const itens = listas[aba] || [];
    if (!itens.length) return estadoVazio({ icone: 'apito', titulo: t('denuncias.vazio'), marca: `denuncias-${aba}`, pequeno: true });
    return html`<ul class="esp-dens" role="list" data-esp-denuncias="${aba}">${itens.map(itemHtml)}</ul>
      ${cursores[aba] ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'den-mais', tipo: 'secundario', largo: true }) : ''}`;
  }

  function desenhar() {
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="denuncias" data-esp-aba="${aba}">
      ${ui.abas({ itens: [{ id: 'feitas', rotulo: t('denuncias.feitas') }, { id: 'sobre-mim', rotulo: t('denuncias.sobreMim') }], ativa: aba, acao: 'den-aba' })}
      <div class="pilha" data-esp-denuncias-lugar>${conteudoDaAba()}</div>
    </section>`);
  }

  desenhar();
  ctx.acoes({
    'den-aba': async (el) => {
      const nova = el.dataset.id;
      if (!ABAS.includes(nova) || nova === aba) return;
      if (!listas[nova]) {
        try {
          await carregar(nova);
        } catch (erro) {
          ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
          return;
        }
      }
      aba = nova;
      desenhar();
      const ativa = ctx.raiz.querySelector('[data-acao="den-aba"][aria-selected="true"]');
      if (ativa) ui.focar(ativa);
    },
    'den-mais': async () => {
      try {
        const r = await porta.minhasDenuncias(aba, cursores[aba]);
        const novos = (r && Array.isArray(r.itens) ? r.itens : []).filter((x) => x && idValido(x.id) && !(listas[aba] || []).some((y) => y.id === x.id));
        listas[aba] = [...(listas[aba] || []), ...novos];
        cursores[aba] = r && typeof r.cursor === 'string' ? r.cursor : null;
        const lugar = ctx.raiz.querySelector('[data-esp-denuncias-lugar]');
        if (lugar) lugar.innerHTML = String(conteudoDaAba());
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'den-revisao': async (el) => {
      const decisaoId = el.dataset.decisao;
      if (!idValido(decisaoId)) return;
      const enviou = await pedirRevisao(decisaoId);
      if (!enviou) return;
      revisoesPedidas.add(decisaoId);
      const lugar = ctx.raiz.querySelector('[data-esp-denuncias-lugar]');
      if (lugar) lugar.innerHTML = String(conteudoDaAba());
    },
  });
}

/** A folha "Pedir revisão": a linha do que acontece e o texto (até 500). Devolve true quando foi. */
function pedirRevisao(decisaoId) {
  const f = ui.folha({
    titulo: t('denuncias.pedirRevisao'),
    conteudo: html`<form class="pilha" data-acao="revisao-mandar" novalidate data-esp-revisao>
      <p class="folha-texto">${t('denuncias.revisaoLinha')}</p>
      ${campoComVoz({ rotulo: t('denuncias.revisaoTexto'), nome: 'texto', tipo: 'textarea', linhas: 4, maximo: TAMANHOS.revisao })}
      <p class="campo-erro" data-esp-revisao-erro role="alert" hidden></p>
      <div class="folha-acoes">
        ${ui.botao({ rotulo: t('denuncias.pedirRevisao'), envia: true, largo: true, icone: 'enviar' })}
        ${ui.botao({ rotulo: t('comum.cancelar'), acao: 'revisao-nao', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      'revisao-nao': () => f.fechar(false),
      'revisao-mandar': async (form, evento, valores) => {
        const erro = form.querySelector('[data-esp-revisao-erro]');
        const dizer = (frase) => {
          erro.textContent = frase || '';
          erro.hidden = !frase;
        };
        const texto = String((valores && valores.texto) || '').trim();
        if (!texto) {
          dizer(t('denuncias.revisaoVazia'));
          form.elements.texto.focus();
          return;
        }
        if ([...texto].length > TAMANHOS.revisao) {
          dizer(t('erro.campo-invalido'));
          return;
        }
        try {
          await porta.pedirRevisao(decisaoId, texto);
        } catch (falha) {
          dizer(fraseDoErro(falha));
          return;
        }
        ui.aviso(t('denuncias.revisaoEnviada'), { tipo: 'ok' });
        f.fechar(true);
      },
    },
  });
  return f.fechada.then((v) => v === true);
}
