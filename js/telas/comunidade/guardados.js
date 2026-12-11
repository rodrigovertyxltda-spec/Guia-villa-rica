// Comunidade: Guardados (`comunidade-guardados`; desenho, seção 3.10). Abas "Publicações" · "Perfis". Guardar é
// privado: ninguém é avisado e não há número. Tirar dos guardados é pelo próprio botão do cartão (publicação) ou pela
// linha (perfil).

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { t } from './textos.js';
import { abrirComGuarda, fraseDoErro, mostrarErro } from './casca.js';
import { cartaoDePublicacao, cartaoDePerfil, ligarCartoes, cartoesNovos, carregarOficios, carregarListas } from './cartao.js';

const { html } = ui;

const ABAS = Object.freeze(['publicacoes', 'perfis']);
// A aba escolhida fica enquanto o app está aberto.
let abaAtual = 'publicacoes';

const valido = (x) => x && typeof x === 'object' && typeof x.id === 'string' && x.id;

/** `comunidade-guardados` */
export async function telaGuardados(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  const eu = estado.perfil ? estado.perfil.id : null;
  if (!ABAS.includes(abaAtual)) abaAtual = 'publicacoes';
  await Promise.all([carregarOficios(), carregarListas()]);

  const porId = new Map();
  let itens = [];
  let cursor = null;
  const ler = async (mais = false) => {
    const r = await porta.guardados(abaAtual, mais ? cursor : undefined);
    const novos = (Array.isArray(r && r.itens) ? r.itens : []).filter(valido).filter((x) => !porId.has(x.id));
    for (const x of novos) porId.set(x.id, x);
    itens = mais ? itens.concat(novos) : novos;
    cursor = r && typeof r.cursor === 'string' && r.cursor ? r.cursor : null;
  };
  try {
    await ler();
  } catch (erro) {
    mostrarErro(ctx, erro);
    return;
  }

  const lista = () => {
    if (!itens.length) {
      return html`<div data-esp-guardados-vazio>${ui.vazio({
        icone: 'bandeira',
        titulo: t('guardados.vazio'),
        pequeno: true,
        acoes: ui.botao({ rotulo: t('estado.irAoInicio'), href: '#comunidade', tipo: 'secundario' }),
      })}</div>`;
    }
    const mais = cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'guardados-mais', tipo: 'secundario', largo: true }) : '';
    if (abaAtual === 'perfis') {
      return html`<ul class="esp-pessoas" role="list" data-esp-guardados="perfis">${itens.map((p) => html`<li>${cartaoDePerfil(p, {
        acoes: ui.botao({ rotulo: t('perfil.guardado'), acao: 'guardados-tirar-perfil', icone: 'bandeira', tipo: 'texto', dados: { perfil: p.id } }),
      })}</li>`)}</ul>${mais}`;
    }
    return html`<ul class="esp-lista-pub" role="list" data-esp-guardados="publicacoes">${itens.map((p) => html`<li class="esp-item">${cartaoDePublicacao(p, { eu })}</li>`)}</ul>${mais}`;
  };

  g.mostrar(html`<section class="esp-tela esp-guardados pilha" data-esp-tela="guardados" data-esp-aba="${abaAtual}">
    <p class="mudo pequeno" data-esp-so-voce>${ui.icone('cadeado')}<span>${t('guardados.soVoce')}</span></p>
    ${ui.abas({ itens: [{ id: 'publicacoes', rotulo: t('guardados.publicacoes') }, { id: 'perfis', rotulo: t('guardados.perfis') }], ativa: abaAtual, acao: 'guardados-aba' })}
    <div class="pilha" data-esp-guardados-lugar>${lista()}</div>
  </section>`);
  cartoesNovos(ctx.raiz);

  const redesenhar = () => {
    const lugar = ctx.raiz.querySelector('[data-esp-guardados-lugar]');
    if (!lugar) return;
    lugar.innerHTML = String(lista());
    cartoesNovos(lugar);
  };

  ligarCartoes(ctx, {
    estado,
    achar: (id) => porId.get(id) || null,
    aoSumir: (id) => {
      itens = itens.filter((x) => x.id !== id);
      redesenhar();
    },
  });
  ctx.acoes({
    'guardados-aba': (el) => {
      const aba = ABAS.includes(el.dataset.id) ? el.dataset.id : 'publicacoes';
      if (aba === abaAtual) return;
      abaAtual = aba;
      ctx.atualizar();
    },
    'guardados-mais': async () => {
      try {
        await ler(true);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      redesenhar();
    },
    'guardados-tirar-perfil': async (el) => {
      const id = el.dataset.perfil;
      try {
        await porta.guardarPerfil(id, false);
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        return;
      }
      itens = itens.filter((x) => x.id !== id);
      porId.delete(id);
      redesenhar();
    },
  });
}
