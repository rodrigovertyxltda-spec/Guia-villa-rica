// Comunidade: "Meus convites" (desenho, seções 3.1, 3.2 e 5.5). Quantos convites a pessoa ainda pode criar, os
// criados (com "Vale até" ou "Usado"), "Criar convite" e, em cada um, "Mandar o convite" (a mensagem com o código e o
// link vai pelo compartilhar do celular; sem ele, copia) e "Copiar o código". Convites travados: só a frase e o
// caminho para falar com a equipe. Perfil "Só olhar" vê "Para chamar alguém, crie seu apelido."; perfil em análise,
// "Seu perfil ainda está em análise."

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, mostrarErro, mostrarEstado, fraseDoErro, pedirApelido, PRINCIPAL } from './casca.js';

const { html } = ui;

/** A mensagem do convite: a frase com o código e, embaixo, o link que abre o app no convite. */
export function mensagemDoConvite(codigo, link) {
  const frase = t('convites.mensagem', { codigo });
  let endereco = '';
  try {
    endereco = new URL(typeof link === 'string' && link ? link : `#comunidade-convite-${codigo}`, location.href).href;
  } catch {
    endereco = '';
  }
  return endereco ? `${frase}\n${endereco}` : frase;
}

async function mandar(codigo, link) {
  const texto = mensagemDoConvite(codigo, link);
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text: texto });
      return;
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return;
    }
  }
  if (await ui.copiar(texto)) ui.aviso(t('convites.copiado'), { tipo: 'ok' });
  else ui.aviso(t('estado.erro'), { tipo: 'erro' });
}

async function copiarCodigo(codigo) {
  if (await ui.copiar(codigo)) ui.aviso(t('convites.copiado'), { tipo: 'ok' });
  else ui.aviso(t('estado.erro'), { tipo: 'erro' });
}

function itemDoConvite(c) {
  const vale = c.usado ? t('convites.usado') : t('convites.vale', { data: ui.data(c.validoAte) });
  return html`<li class="esp-convite" data-esp-convite="${c.codigo}">
    <p class="esp-convite-codigo"><span class="esp-codigo">${c.codigo}</span>${c.usado ? ui.selo('confirmado', vale) : html`<span class="mudo pequeno">${vale}</span>`}</p>
    ${c.usado ? '' : html`<div class="esp-convite-acoes">
      ${ui.botao({ rotulo: t('convites.mandar'), acao: 'mandar-convite', icone: 'compartilhar', tipo: 'secundario', dados: { codigo: c.codigo } })}
      ${ui.botao({ rotulo: t('convites.copiar'), acao: 'copiar-codigo', icone: 'copiar', tipo: 'texto', dados: { codigo: c.codigo } })}
    </div>`}
  </li>`;
}

/** A tela `comunidade-convites`. */
export async function telaConvites(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const p = g.estado.perfil;
  if (p.soOlhar === true) {
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="convites" data-esp-convites="so-olhar">
      <div class="esp-estado" data-esp-estado="precisa-apelido">
        <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco('capacetesConversando')}</span>
        <h2 class="esp-estado-titulo">${t('estado.precisaPerfil', { isso: t('estado.isso.convidar') })}</h2>
        <div class="esp-estado-acoes pilha">${ui.botao({ rotulo: t('estado.criarApelido'), acao: 'criar-apelido-convite', largo: true, dados: PRINCIPAL })}</div>
      </div>
    </section>`);
    ctx.acoes({ 'criar-apelido-convite': () => pedirApelido('convidar') });
    return;
  }
  if (p.situacao !== 'aprovado') {
    mostrarEstado(ctx, 'em-analise');
    return;
  }
  let r;
  try {
    r = await porta.convites();
  } catch (erro) {
    if (erro && erro.codigo === 'convites-travados') r = { travados: true, disponiveis: 0, itens: [] };
    else {
      mostrarErro(ctx, erro);
      return;
    }
  }
  const itens = Array.isArray(r && r.itens) ? r.itens.filter((c) => c && typeof c.codigo === 'string') : [];
  const disponiveis = Number.isInteger(r && r.disponiveis) && r.disponiveis > 0 ? r.disponiveis : 0;
  const travados = Boolean(r && r.travados);
  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="convites" data-esp-convites="${travados ? 'travados' : 'lista'}">
    <p>${t('convites.linha')}</p>
    ${travados
      ? html`${ui.nota({ tipo: 'alerta', texto: t('convites.travados') })}
        ${ui.botao({ rotulo: t('config.equipe'), href: '#comunidade-config', icone: 'chaveDeBoca', tipo: 'secundario', largo: true })}`
      : html`<p class="esp-convites-quantos" data-esp-disponiveis="${disponiveis}">${disponiveis ? t('convites.disponiveis', { n: disponiveis }) : t('convites.semConvite')}</p>
        ${ui.botao({ rotulo: t('convites.criar'), acao: 'criar-convite', icone: 'mais', largo: true, desligado: !disponiveis, dados: PRINCIPAL })}`}
    ${itens.length ? html`<ul class="esp-convites" role="list">${itens.map((c) => itemDoConvite(c))}</ul>` : ''}
  </section>`);
  ctx.acoes({
    'criar-convite': async () => {
      try {
        const novo = await porta.criarConvite();
        ctx.atualizar();
        if (novo && typeof novo.codigo === 'string') await mandar(novo.codigo, novo.link);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        if (erro && erro.codigo === 'convites-travados') ctx.atualizar();
      }
    },
    'mandar-convite': async (el) => {
      const c = itens.find((x) => x.codigo === el.dataset.codigo);
      if (c) await mandar(c.codigo, c.link);
    },
    'copiar-codigo': async (el) => copiarCodigo(el.dataset.codigo),
  });
}
