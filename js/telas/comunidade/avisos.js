// Comunidade: os avisos do espaço (`comunidade-avisos`; desenho, seção 3.12). Do mais novo para o mais velho,
// agrupados em "Hoje", "Esta semana" e "Antes" (dias do calendário do aparelho, js/tempo.js). Avisos é o único lugar
// em que a equipe fala com a pessoa. Abrir a tela marca tudo como visto (POST avisos/lidos) e apaga o pontinho do
// cabeçalho. Marcação numa publicação tem "Aceitar" e "Recusar" ali mesmo. "Mandou bem" não vira aviso, e aviso de tipo
// que a tela não conhece não aparece (nada de propaganda, "volte" ou novidade de outros).

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import * as tempo from '../../tempo.js';
import { t, temTexto } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, mostrarErro, fraseDoErro, marcarAvisos } from './casca.js';
import { avatarDe, haQuanto, carregarFotos, FORMATO_DO_ID_NA_ROTA } from './cartao.js';
import { estadoVazio, pontinhoNaoLida } from './conversas.js';

const { html } = ui;

const idValido = (x) => typeof x === 'string' && FORMATO_DO_ID_NA_ROTA.test(x);

/** O desenho de cada família de aviso (quando não vem de uma pessoa). */
function iconeDoAviso(tipo) {
  const familia = String(tipo).split('.')[0];
  const espaco = { perfil: 'retratoDeCapacete', publicacao: 'celularFotografando', conversa: 'doisBaloes', mensagem: 'doisBaloes', denuncia: 'apito', decisao: 'apito', regiao: 'mapaDaCidade' };
  if (espaco[familia]) return iconeDoEspaco(espaco[familia]);
  const doApp = { comentario: 'balao', amizade: 'pessoa', marcacao: 'pessoa', conta: 'alerta' };
  return ui.icone(doApp[familia] || 'sino');
}

/** O motivo de uma recusa ou remoção, em palavras (ou ''). */
function motivoDe(a) {
  const m = typeof a.motivo === 'string' ? a.motivo : '';
  if (m && temTexto(`recusa.${m}`)) return t(`recusa.${m}`);
  if (m && temTexto(`denunciar.motivo.${m}`)) return t(`denunciar.motivo.${m}`).toLocaleLowerCase('pt-BR');
  return '';
}

/** Chaves de aviso.* que são rótulos de botão, não tipos de aviso. */
const ROTULOS = new Set(['marcacao.aceitar', 'marcacao.recusar']);

/**
 * A frase de um aviso, ou '' quando a tela não conhece o tipo (o aviso não aparece).
 * @param {object} a Aviso
 */
export function fraseDoAviso(a) {
  if (!a || typeof a.tipo !== 'string' || ROTULOS.has(a.tipo) || !temTexto(`aviso.${a.tipo}`)) return '';
  const apelido = a.de && typeof a.de.apelido === 'string' && a.de.apelido ? a.de.apelido : t('avisos.alguem');
  const motivo = motivoDe(a);
  switch (a.tipo) {
    case 'comentario.novo':
      return Number.isInteger(a.quantos) && a.quantos > 1 ? t('aviso.comentario.novos', { n: a.quantos }) : t('aviso.comentario.novo', { apelido });
    case 'perfil.recusado':
      return motivo ? t('aviso.perfil.recusado', { motivo }) : t('avisos.perfilRecusado');
    case 'publicacao.recusada':
      return motivo ? t('aviso.publicacao.recusada', { motivo }) : t('avisos.publicacaoRecusada');
    case 'publicacao.removida':
      return motivo ? t('aviso.publicacao.removida', { motivo }) : t('avisos.publicacaoRemovida');
    case 'conta.suspensa':
      return typeof a.ate === 'string' && a.ate ? t('aviso.conta.suspensa', { data: ui.data(a.ate) }) : t('erro.suspenso');
    case 'regiao.abriu':
      return a.cidade && typeof a.cidade.nome === 'string' && a.cidade.nome ? t('aviso.regiao.abriu', { cidade: a.cidade.nome }) : t('avisos.regiaoAbriu');
    default:
      return t(`aviso.${a.tipo}`, { apelido });
  }
}

/** Para onde o toque no aviso leva (ou ''). */
function destinoDoAviso(a) {
  const alvo = a.alvo && typeof a.alvo === 'object' ? a.alvo : {};
  const familia = a.tipo.split('.')[0];
  if (familia === 'denuncia' || familia === 'decisao') return '#comunidade-denuncias';
  if (a.tipo === 'conta.exportacao-pronta') return '#comunidade-config';
  if (familia === 'regiao') return '#comunidade';
  if (familia === 'perfil') return '#comunidade-eu';
  if (a.tipo === 'amizade.pedida') return '#comunidade-amigos';
  if (a.tipo === 'amizade.aceita' && a.de && idValido(a.de.id)) return `#comunidade-perfil-${a.de.id}`;
  if ((familia === 'conversa' || familia === 'mensagem') && alvo.tipo === 'conversa' && idValido(alvo.id)) return `#comunidade-conversa-${alvo.id}`;
  if (familia === 'conversa' || familia === 'mensagem') return '#comunidade-conversas';
  if (alvo.tipo === 'publicacao' && idValido(alvo.id)) return `#comunidade-publicacao-${alvo.id}`;
  if (idValido(a.publicacao)) return `#comunidade-publicacao-${a.publicacao}`;
  return '';
}

const DIA_MS = 86400000;

/** 'hoje', 'semana' (até 6 dias antes) ou 'antes', pelos dias do calendário do aparelho. */
function grupoDe(criadoEm, hoje) {
  if (typeof criadoEm !== 'string' || !criadoEm) return 'antes';
  const dia = tempo.diaLocal(criadoEm);
  const [a1, m1, d1] = hoje.split('-').map(Number);
  const [a2, m2, d2] = dia.split('-').map(Number);
  const dias = Math.round((Date.UTC(a1, m1 - 1, d1) - Date.UTC(a2, m2 - 1, d2)) / DIA_MS);
  if (dias <= 0) return 'hoje';
  if (dias < 7) return 'semana';
  return 'antes';
}

/** A tela `comunidade-avisos`. */
export async function telaAvisos(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  let crus = [];
  let cursor = null;
  const respondidas = new Map();
  try {
    const r = await porta.avisos();
    crus = r && Array.isArray(r.itens) ? r.itens.filter((a) => a && typeof a === 'object') : [];
    cursor = r && typeof r.cursor === 'string' ? r.cursor : null;
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }
  const valido = (a) => a && typeof a === 'object' && idValido(a.id) && fraseDoAviso(a) !== '';
  let itens = crus.filter(valido);

  // Abrir marca tudo como visto, até o mais novo que veio (mesmo o de tipo que a tela não mostra: senão ele
  // acenderia o pontinho de novo a cada volta), e apaga o pontinho.
  const maisNovo = crus.find((a) => idValido(a.id));
  if (maisNovo && crus.some((a) => a.lido !== true)) porta.avisosLidos(maisNovo.id).catch(() => {});
  marcarAvisos(false);

  function avisoHtml(a) {
    const frase = fraseDoAviso(a);
    const destino = destinoDoAviso(a);
    const novo = a.lido !== true;
    const desenho = a.de && typeof a.de === 'object' && typeof a.de.id === 'string'
      ? avatarDe(a.de)
      : html`<span class="esp-aviso-icone azulejo g-comunidade" aria-hidden="true">${iconeDoAviso(a.tipo)}</span>`;
    const miolo = html`${desenho}<span class="esp-aviso-texto"><span class="esp-aviso-frase">${frase}</span>${typeof a.texto === 'string' && a.texto && a.tipo === 'conta.aviso' ? html`<span class="esp-aviso-recado">${a.texto}</span>` : ''}<span class="esp-aviso-quando mudo pequeno">${haQuanto(a.criadoEm)}</span></span>${novo ? pontinhoNaoLida() : ''}`;
    const marcacao = a.tipo === 'marcacao.pedida' && a.alvo && a.alvo.tipo === 'publicacao' && idValido(a.alvo.id);
    let resposta = '';
    if (marcacao) {
      const feita = respondidas.get(a.id);
      resposta = feita
        ? html`<p class="esp-aviso-respondida mudo pequeno" role="status">${feita === 'sim' ? t('avisos.marcacaoAceita') : t('avisos.marcacaoRecusada')}</p>`
        : html`<div class="esp-aviso-botoes">
            ${ui.botao({ rotulo: t('aviso.marcacao.aceitar'), acao: 'aviso-marcacao', icone: 'certo', tipo: 'secundario', dados: { aviso: a.id, sim: 'sim' } })}
            ${ui.botao({ rotulo: t('aviso.marcacao.recusar'), acao: 'aviso-marcacao', icone: 'fechar', tipo: 'texto', dados: { aviso: a.id, sim: 'nao' } })}
          </div>`;
    }
    return html`<li class="esp-aviso${novo ? ' esp-aviso-novo' : ''}" data-esp-aviso="${a.id}" data-esp-aviso-tipo="${a.tipo}">
      ${destino ? html`<a class="esp-aviso-abre" href="${destino}">${miolo}</a>` : html`<div class="esp-aviso-abre">${miolo}</div>`}
      ${resposta}
    </li>`;
  }

  function listaHtml() {
    if (!itens.length) {
      return estadoVazio({ icone: 'apito', titulo: t('avisos.vazio'), marca: 'avisos' });
    }
    const hoje = tempo.diaLocal();
    const grupos = { hoje: [], semana: [], antes: [] };
    for (const a of itens) grupos[grupoDe(a.criadoEm, hoje)].push(a);
    const titulos = { hoje: t('avisos.hoje'), semana: t('avisos.semana'), antes: t('avisos.antes') };
    return html`${Object.entries(grupos).filter(([, lista]) => lista.length).map(([qual, lista]) => html`<section class="esp-avisos-grupo pilha" data-esp-avisos-grupo="${qual}" aria-labelledby="esp-avisos-${qual}">
      <h2 class="esp-sub" id="esp-avisos-${qual}">${titulos[qual]}</h2>
      <ul class="esp-avisos" role="list">${lista.map(avisoHtml)}</ul>
    </section>`)}
    ${cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'avisos-mais', tipo: 'secundario', largo: true }) : ''}`;
  }

  function desenhar() {
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="avisos">
      <p class="esp-avisos-linha mudo">${ui.icone('info')}<span>${t('avisos.linha')}</span></p>
      <div class="pilha" data-esp-avisos-lugar>${listaHtml()}</div>
    </section>`);
    carregarFotos(ctx.raiz);
  }

  desenhar();
  ctx.acoes({
    'avisos-mais': async () => {
      try {
        const r = await porta.avisos(cursor);
        const novos = (r && Array.isArray(r.itens) ? r.itens : []).filter(valido).filter((a) => !itens.some((x) => x.id === a.id));
        itens = [...itens, ...novos];
        cursor = r && typeof r.cursor === 'string' ? r.cursor : null;
        const lugar = ctx.raiz.querySelector('[data-esp-avisos-lugar]');
        if (lugar) {
          lugar.innerHTML = String(listaHtml());
          carregarFotos(lugar);
        }
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'aviso-marcacao': async (el) => {
      const a = itens.find((x) => x.id === el.dataset.aviso);
      if (!a) return;
      const aceitar = el.dataset.sim === 'sim';
      try {
        await porta.responderMarcacao(a.alvo.id, aceitar);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      respondidas.set(a.id, aceitar ? 'sim' : 'nao');
      const li = ctx.raiz.querySelector(`[data-esp-aviso="${a.id}"]`);
      if (li) {
        li.outerHTML = String(avisoHtml(a));
        carregarFotos(ctx.raiz.querySelector(`[data-esp-aviso="${a.id}"]`));
      }
    },
  });
}
