// Lojas da obra: a lista (do titular, indicadas e credenciadas salvas), o cadastro e a indicação de loja,
// a escolha das credenciadas ("sempre", "perguntar" ou "nunca", raio de 15 ou 30 km), a contagem de cotações
// ganhas por indicação e o "Buscar fornecedor" (credenciadas de exemplo da rede, sem telefone).

import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import * as rede from '../../servicos/rede.js';
import {
  html, botao, campo, cartao, lista, nota, secao, etiqueta, selo, aviso, confirmar, numero, dinheiro, celular,
} from '../../ui.js';
import { vale } from '../../nucleo/modelo.js';
import { numeroDoLink } from '../../whatsapp.js';
import { origemDaOferta, placarDeIndicacoes, RAIO_PADRAO_KM, RAIO_AMPLIADO_KM } from '../../nucleo/pedidos.js';
import {
  rota, lerDaObra, quemAge, exigir, gereAObra, podeCotar, limpo, naoAchado, semAcesso, abasDeCompras, semFornecedoresDoCofre,
} from './comum.js';
import { botaoDuvida } from '../duvida.js';

/** Categorias de loja (as mesmas da rede e da tabela de preços). */
export const CATEGORIAS = Object.freeze([
  'material básico', 'ferragens', 'hidráulica', 'elétrica', 'acabamento', 'tintas', 'madeira e telhado',
  'estrutura metálica', 'locação e entulho', 'agropecuária',
]);

// A loja da rede de exemplo não traz preço: o que é de exemplo é o cadastro (seção 6.2).
const CADASTRO_DE_EXEMPLO = 'cadastro de exemplo';
const ESCOLHA_CREDENCIADAS = Object.freeze([
  { valor: 'perguntar', rotulo: 'Perguntar na hora de enviar' },
  { valor: 'sempre', rotulo: 'Sempre incluir' },
  { valor: 'nunca', rotulo: 'Nunca incluir' },
]);

/** Lojas salvas na obra ou na casa (sem as credenciadas da rede que ninguém salvou). */
async function lojasSalvas(obra) {
  if (!obra) return [];
  const salvas = (await dados.listar('fornecedores', {
    onde: (f) => !f.obra || f.obra === obra.id || (obra.casa && f.casa === obra.casa),
  })).filter((f) => vale(f) && f.origem !== 'credenciado');
  return semFornecedoresDoCofre(salvas, obra.id);
}

function avaliacaoEmTexto(loja) {
  const a = Number(loja && loja.avaliacao);
  return Number.isFinite(a) && a > 0 ? `nota ${numero(a, 1)}` : '';
}

function subDaLoja(loja) {
  return [
    origemDaOferta(loja),
    (loja.categorias || []).join(', '),
    loja.whatsapp ? celular(loja.whatsapp) : 'sem WhatsApp',
    avaliacaoEmTexto(loja),
  ].filter(Boolean).join(' · ');
}

function camposDaLoja(loja = {}) {
  const marcadas = new Set(loja.categorias || []);
  return html`
    ${campo({ nome: 'nome', rotulo: 'Nome da loja', valor: loja.nome || '', maximo: 80, obrigatorio: true })}
    ${campo({ tipo: 'tel', nome: 'whatsapp', rotulo: 'WhatsApp da loja (com DDD)', modo: 'tel', valor: loja.whatsapp || '', exemplo: '(00) 00000-0000', dica: 'Sem o número, a cotação para esta loja vai só pelo app.' })}
    <fieldset class="compras-categorias">
      <legend>Vende o quê?</legend>
      ${CATEGORIAS.map((c, i) => campo({ tipo: 'checkbox', nome: `cat-${i}`, rotulo: c, marcado: marcadas.has(c) }))}
    </fieldset>`;
}

function lerCamposDaLoja(v) {
  const nome = limpo(v.nome, 80);
  const bruto = limpo(v.whatsapp, 30);
  const categorias = CATEGORIAS.filter((c, i) => v[`cat-${i}`] === true);
  if (!nome) return { erro: 'Escreva o nome da loja.' };
  if (bruto && !numeroDoLink(bruto)) return { erro: 'Digite o WhatsApp com DDD, ou deixe vazio.' };
  if (!categorias.length) return { erro: 'Marque pelo menos uma categoria.' };
  return { nome, whatsapp: bruto ? bruto.replace(/[^\d()+\s-]/g, '') : '', categorias };
}

// ───────────────────────── lista de lojas ─────────────────────────

async function renderLojas(ctx) {
  ctx.observar(['fornecedores', 'compras', 'obras']);
  if (!ctx.pode('verLoja')) {
    if (ctx.pode('indicarLoja')) {
      return html`<div class="pilha compras">${nota({ tipo: 'info', texto: 'Conhece uma loja boa? Indique: ela entra marcada como indicada por você.' })}${botao({ rotulo: 'Indicar loja', href: `#${rota(ctx, 'nova', 'loja')}`, icone: 'loja', largo: true })}</div>`;
    }
    return semAcesso(ctx, 'O nome e o contato das lojas são de quem cota e compra.');
  }
  const [lojas, { compras }] = await Promise.all([lojasSalvas(ctx.obra), lerDaObra(ctx.obraId, ['compras'])]);
  const gestor = gereAObra(ctx);
  // Mudar a escolha das credenciadas passa pela mesma porta da cotação: com a obra fechada (arquivo), o formulário some.
  // Só o papel e a obra (podeCotar): a trava da primeira compra é da cotação pelo app, não da lista de lojas, que a
  // cotação pelo WhatsApp também usa.
  const mudaCredenciadas = gestor && podeCotar(ctx);
  const placar = placarDeIndicacoes({ fornecedores: lojas, compras });
  const escolha = ['sempre', 'perguntar', 'nunca'].includes(ctx.obra && ctx.obra.lojasCredenciadas) ? ctx.obra.lojasCredenciadas : 'perguntar';
  const raio = Number(ctx.obra && ctx.obra.raioKm) === RAIO_AMPLIADO_KM ? RAIO_AMPLIADO_KM : RAIO_PADRAO_KM;

  ctx.acoes({
    credenciadas: async (form, evento, v) => {
      if (!mudaCredenciadas || !(await exigir(ctx, 'enviarCotacao'))) return;
      const nova = ['sempre', 'perguntar', 'nunca'].includes(v.escolha) ? v.escolha : 'perguntar';
      const km = Number(v.raio) === RAIO_AMPLIADO_KM ? RAIO_AMPLIADO_KM : RAIO_PADRAO_KM;
      await dados.alterar('obras', ctx.obraId, { lojasCredenciadas: nova, raioKm: km });
      await sessao.registrar(ctx.obraId, `lojas credenciadas: ${nova}, ${km} km`, `obras/${ctx.obraId}`);
      aviso('Escolha guardada.', { tipo: 'ok' });
    },
  });

  const linhas = lojas
    .sort((a, b) => String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
    .map((l) => ({
      titulo: l.nome || 'Loja',
      sub: subDaLoja(l),
      selos: [l.origem === 'indicado' ? etiqueta('indicada', 'neutro') : '', l.exemplo ? selo('exemplo', CADASTRO_DE_EXEMPLO) : ''],
      href: gestor ? `#${rota(ctx, 'loja', l.id)}` : undefined,
      icone: 'loja',
    }));

  return html`<div class="pilha compras" data-lojas>
    ${abasDeCompras(ctx, 'lojas')}
    <div class="acoes-lado">
      ${ctx.pode('indicarLoja') ? botao({ rotulo: gestor ? 'Cadastrar loja' : 'Indicar loja', href: `#${rota(ctx, 'nova', 'loja')}`, icone: 'mais' }) : ''}
      ${botao({ rotulo: 'Buscar fornecedor', href: `#${rota(ctx, 'buscar', 'loja')}`, icone: 'loja', tipo: 'secundario' })}
      ${botaoDuvida('preco-origem', { rotulo: 'de onde vem o preço' })}
    </div>
    ${linhas.length ? lista(linhas) : nota({ tipo: 'alerta', texto: 'A obra ainda não tem loja. Cadastre as lojas onde você compra, ou busque uma credenciada perto da obra.' })}
    ${placar.length ? secao('Indicações', html`<div data-placar>${lista(placar.map((p) => ({
    titulo: p.nome || 'Pessoa da obra',
    sub: `${p.lojas === 1 ? '1 loja indicada' : `${p.lojas} lojas indicadas`} · ${p.cotacoesGanhas === 1 ? '1 cotação ganha' : `${p.cotacoesGanhas} cotações ganhas`}`,
    icone: 'pessoa',
  })))}</div>`) : ''}
    ${mudaCredenciadas ? secao('Lojas credenciadas', html`<form data-acao="credenciadas" class="pilha-p" data-credenciadas novalidate>
      <p class="mudo pequeno">Lojas da rede perto da obra. Nesta versão são de exemplo, sem telefone: só dá para simular a resposta.</p>
      ${campo({ tipo: 'select', nome: 'escolha', rotulo: 'Incluir nas cotações', valor: escolha, opcoes: ESCOLHA_CREDENCIADAS })}
      ${campo({ tipo: 'select', nome: 'raio', rotulo: 'Até que distância da obra', valor: String(raio), opcoes: [{ valor: String(RAIO_PADRAO_KM), rotulo: `${RAIO_PADRAO_KM} km` }, { valor: String(RAIO_AMPLIADO_KM), rotulo: `${RAIO_AMPLIADO_KM} km` }] })}
      ${botao({ rotulo: 'Guardar', envia: true, tipo: 'secundario', largo: true })}
    </form>`) : ''}
  </div>`;
}

// ───────────────────────── cadastrar ou indicar loja ─────────────────────────

async function renderNovaLoja(ctx) {
  if (!ctx.pode('indicarLoja')) return semAcesso(ctx, 'Indicar loja é de quem trabalha na obra.');
  const gestor = gereAObra(ctx);
  ctx.titulo(gestor ? 'Cadastrar loja' : 'Indicar loja');
  ctx.acoes({
    'gravar-loja': async (form, evento, v) => {
      const erro = form.querySelector('[data-erro]');
      const lido = lerCamposDaLoja(v);
      if (lido.erro) {
        erro.textContent = lido.erro;
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'indicarLoja'))) return;
      const quem = quemAge(ctx);
      const loja = {
        id: dados.novoId(),
        obra: ctx.obraId,
        casa: (ctx.obra && ctx.obra.casa) || null,
        nome: lido.nome,
        whatsapp: lido.whatsapp,
        categorias: lido.categorias,
        origem: gestor ? 'titular' : 'indicado',
        indicadoPor: gestor ? null : quem.id,
        indicadoPorNome: gestor ? '' : quem.nome,
        distanciaKm: null,
        avaliacao: null,
        pedidoMinimo: null,
        exemplo: false,
      };
      await dados.gravar('fornecedores', loja);
      await sessao.registrar(ctx.obraId, gestor ? 'cadastrou loja' : 'indicou loja', `fornecedores/${loja.id}`);
      aviso(gestor ? 'Loja cadastrada.' : 'Loja indicada. Ela entra nas próximas cotações da obra.', { tipo: 'ok' });
      ctx.ir(ctx.pode('verLoja') ? rota(ctx, 'lojas') : rota(ctx, 'compras'));
    },
  });
  return html`<div class="pilha compras">
    ${gestor ? '' : nota({ tipo: 'info', texto: 'A loja entra marcada como indicada por você, e conta para você quando ganhar uma cotação.' })}
    <form data-acao="gravar-loja" class="pilha" novalidate>
      ${camposDaLoja()}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: gestor ? 'Cadastrar a loja' : 'Indicar a loja', envia: true, largo: true, icone: 'certo' })}
    </form>
  </div>`;
}

// ───────────────────────── uma loja ─────────────────────────

async function renderLoja(ctx, _obra, lojaId) {
  if (!ctx.pode('verLoja') || !gereAObra(ctx)) return semAcesso(ctx, 'Quem muda as lojas é quem gere a obra.');
  const loja = await dados.ler('fornecedores', lojaId);
  const daObra = loja && vale(loja) && (loja.obra === ctx.obraId || (!loja.obra) || (ctx.obra && ctx.obra.casa && loja.casa === ctx.obra.casa));
  if (!daObra || loja.origem === 'credenciado') return naoAchado(ctx, 'Loja não encontrada');
  // Loja que veio do cofre: para quem não abre o cofre, é como se não existisse (mesma regra da lista).
  if (!(await semFornecedoresDoCofre([loja], ctx.obraId)).length) return naoAchado(ctx, 'Loja não encontrada');
  ctx.acoes({
    'mudar-loja': async (form, evento, v) => {
      const erro = form.querySelector('[data-erro]');
      const lido = lerCamposDaLoja(v);
      const avaliacao = v.avaliacao ? Number(String(v.avaliacao).replace(',', '.')) : null;
      if (lido.erro || (avaliacao !== null && !(avaliacao >= 1 && avaliacao <= 5))) {
        erro.textContent = lido.erro || 'A nota vai de 1 a 5.';
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      await dados.alterar('fornecedores', loja.id, { nome: lido.nome, whatsapp: lido.whatsapp, categorias: lido.categorias, avaliacao });
      await sessao.registrar(ctx.obraId, 'mudou a loja', `fornecedores/${loja.id}`);
      aviso('Loja guardada.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'lojas'));
    },
    'tirar-loja-da-lista': async () => {
      if (!(await confirmar({ titulo: 'Tirar a loja da lista?', texto: 'Ela não recebe mais cotações. As compras feitas nela continuam.', sim: 'Tirar da lista', nao: 'Voltar', perigo: true }))) return;
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      await dados.remover('fornecedores', loja.id);
      await sessao.registrar(ctx.obraId, 'tirou a loja da lista', `fornecedores/${loja.id}`);
      aviso('Loja tirada da lista.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'lojas'));
    },
  });
  const cartaoDaLoja = cartao({ titulo: loja.nome || 'Loja', sub: subDaLoja(loja), selos: loja.exemplo ? selo('exemplo', CADASTRO_DE_EXEMPLO) : '' });
  // Mudar a loja passa pela porta da cotação (o papel; sem Tijolos do app também vale): com a obra fechada
  // (arquivo), a tela mostra só o cartão.
  if (!podeCotar(ctx)) {
    return html`<div class="pilha compras" data-loja="${loja.id}" data-so-leitura>
      ${cartaoDaLoja}
      ${ctx.obra && ctx.obra.situacao === 'fechada' ? nota({ tipo: 'info', texto: 'Esta obra está fechada. No arquivo só dá para ver e completar o que faltou.' }) : ''}
    </div>`;
  }
  return html`<div class="pilha compras" data-loja="${loja.id}">
    ${cartaoDaLoja}
    <form data-acao="mudar-loja" class="pilha" novalidate>
      ${camposDaLoja(loja)}
      ${campo({ nome: 'avaliacao', rotulo: 'Sua nota para a loja (1 a 5)', modo: 'decimal', valor: Number(loja.avaliacao) > 0 ? numero(Number(loja.avaliacao), 1) : '', maximo: 3 })}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: 'Guardar', envia: true, largo: true })}
    </form>
    ${botao({ rotulo: 'Tirar da lista', acao: 'tirar-loja-da-lista', tipo: 'perigo', icone: 'lixeira', largo: true })}
  </div>`;
}

// ───────────────────────── buscar fornecedor (rede, simulação) ─────────────────────────

const buscas = new Map();

async function renderBuscarLoja(ctx) {
  ctx.observar(['fornecedores']);
  if (!ctx.pode('verLoja')) return semAcesso(ctx, 'Buscar fornecedor é de quem cota e compra.');
  const b = buscas.get(ctx.obraId) || { categoria: '', raio: Number(ctx.obra && ctx.obra.raioKm) === RAIO_AMPLIADO_KM ? RAIO_AMPLIADO_KM : RAIO_PADRAO_KM };
  const [daRede, salvas] = await Promise.all([
    rede.lojas({ categoria: b.categoria || undefined, raioKm: b.raio }).catch(() => []),
    lojasSalvas(ctx.obra),
  ]);
  const jaSalvas = new Set(salvas.map((f) => f.credenciadaDe).filter(Boolean));
  // Salvar na lista passa pela porta da cotação: com a obra fechada (arquivo), o botão some. Antes da primeira compra
  // ele fica (podeCotar: só o papel e a obra).
  const gestor = gereAObra(ctx) && podeCotar(ctx);

  ctx.acoes({
    'filtrar-rede': (el) => {
      const form = el.closest('form');
      buscas.set(ctx.obraId, { categoria: form.elements.categoria.value, raio: Number(form.elements.raio.value) === RAIO_AMPLIADO_KM ? RAIO_AMPLIADO_KM : RAIO_PADRAO_KM });
      return ctx.atualizar();
    },
    'salvar-na-lista': async (el) => {
      const id = el.dataset.id;
      const credenciada = daRede.find((l) => l.id === id);
      if (!credenciada || jaSalvas.has(id)) return;
      if (!gestor || !(await exigir(ctx, 'enviarCotacao'))) return;
      const loja = {
        id: dados.novoId(),
        obra: ctx.obraId,
        casa: (ctx.obra && ctx.obra.casa) || null,
        nome: credenciada.nome,
        whatsapp: '',
        categorias: [...(credenciada.categorias || [])],
        origem: 'titular',
        indicadoPor: null,
        indicadoPorNome: '',
        distanciaKm: credenciada.distanciaKm ?? null,
        avaliacao: credenciada.avaliacao ?? null,
        prazoDias: credenciada.prazoDias ?? null,
        pedidoMinimo: credenciada.pedidoMinimo ?? null,
        credenciadaDe: credenciada.id,
        exemplo: true,
      };
      await dados.gravar('fornecedores', loja);
      await sessao.registrar(ctx.obraId, 'salvou loja credenciada na lista', `fornecedores/${loja.id}`);
      aviso('Loja salva na sua lista.', { tipo: 'ok' });
    },
  });

  const linhas = daRede.map((l) => html`<li class="compras-rede" data-credenciada="${l.id}">
    <p class="forte">${l.nome || 'Loja'} ${selo('exemplo', CADASTRO_DE_EXEMPLO)}</p>
    <p class="mudo pequeno">${(l.categorias || []).join(', ')}</p>
    <p class="pequeno">${[`${numero(Number(l.distanciaKm) || 0, 1)} km`, avaliacaoEmTexto(l), Number(l.prazoDias) > 0 ? `entrega em ${l.prazoDias} ${Number(l.prazoDias) === 1 ? 'dia' : 'dias'}` : '', Number(l.pedidoMinimo) > 0 && ctx.pode('verPrecos') ? `pedido mínimo ${dinheiro(l.pedidoMinimo)}` : ''].filter(Boolean).join(' · ')}</p>
    ${jaSalvas.has(l.id) ? etiqueta('na sua lista', 'ok') : (gestor ? botao({ rotulo: 'Salvar na minha lista', acao: 'salvar-na-lista', dados: { id: l.id }, tipo: 'secundario', icone: 'mais' }) : '')}
  </li>`);

  return html`<div class="pilha compras" data-buscar-loja>
    ${nota({ tipo: 'info', texto: 'Lojas credenciadas de exemplo, sem telefone. Para elas não existe botão de WhatsApp, só "simular resposta".' })}
    <form class="grade-2" novalidate>
      <div data-mudou="filtrar-rede">${campo({ tipo: 'select', nome: 'categoria', rotulo: 'Categoria', valor: b.categoria, opcoes: [{ valor: '', rotulo: 'Todas' }, ...CATEGORIAS.map((c) => ({ valor: c, rotulo: c }))] })}</div>
      <div data-mudou="filtrar-rede">${campo({ tipo: 'select', nome: 'raio', rotulo: 'Distância', valor: String(b.raio), opcoes: [{ valor: String(RAIO_PADRAO_KM), rotulo: `até ${RAIO_PADRAO_KM} km` }, { valor: String(RAIO_AMPLIADO_KM), rotulo: `até ${RAIO_AMPLIADO_KM} km` }] })}</div>
    </form>
    ${linhas.length ? html`<ul class="compras-lista-rede">${linhas}</ul>` : html`<p class="mudo">Nenhuma loja credenciada com esse filtro.</p>`}
    ${ctx.pode('indicarLoja') ? botao({ rotulo: gestor ? 'Cadastrar uma loja minha' : 'Indicar uma loja', href: `#${rota(ctx, 'nova', 'loja')}`, tipo: 'secundario', largo: true }) : ''}
  </div>`;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-lojas$/, titulo: 'Lojas da obra', simulado: false, exemplo: false, render: renderLojas },
  { padrao: /^obra-([a-z0-9]+)-nova-loja$/, titulo: 'Indicar loja', simulado: false, exemplo: false, render: renderNovaLoja },
  { padrao: /^obra-([a-z0-9]+)-loja-([a-z0-9]+)$/, titulo: 'Loja', simulado: false, exemplo: false, render: renderLoja },
  { padrao: /^obra-([a-z0-9]+)-buscar-loja$/, titulo: 'Buscar fornecedor', simulado: true, exemplo: false, render: renderBuscarLoja },
];
