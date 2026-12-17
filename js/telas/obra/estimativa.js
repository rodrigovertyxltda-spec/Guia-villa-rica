// A tela "Estimativa" (estimativa primeiro, pedido do dono, 12/2026): o que a obra mostra no endereço "obra-<id>"
// enquanto ainda é só estimativa (js/nucleo/fase.js, emEstimativa). De cima para baixo: o nome e as medidas, o
// orçamento (o mesmo cartão do Resumo), a planta e o 3D, o resto da estimativa (custo por etapa, prazo, lista e
// detalhar), mandar e, por último, a segunda etapa: "Iniciar a obra". Nada de avanço, gasto, etapas, compras ou equipe:
// isso é da obra iniciada. Quem monta o orçamento e as contas é js/telas/obra.js (renderResumo); aqui é só tela.
// Iniciar a obra não gasta Tijolos do app.

import * as obras from '../../obras.js';
import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as tempo from '../../tempo.js';
import { NOME } from '../../marca.js';
import {
  textoDaEstimativaParaMandar, prazoDaEstimativa, textoDeApagarAEstimativa, limitesDoInicio, conferirInicio,
} from '../../nucleo/fase.js';
import { AVISO_DA_PLANTA } from '../../nucleo/planta.js';
import { blocoDoTipo } from '../../nucleo/detalhes.js';
import { ARREDONDAR_A_FAIXA, limparEntrada } from '../../nucleo/calculadora.js';
import { obraUsaExemplo } from '../../nucleo/orcamento.js';
import {
  html, botao, cartao, lista, secao, campo, etiqueta, vazio, aviso, folha, confirmar,
} from '../../ui.js';
import { rotaDaObra } from './comum.js';
import { miniaturaDoEstudo } from './planta.js';
import { mandarResumo, guardarEntrada, contaParaCliente, plantaE3dDoTipo } from '../inicio/calculadora.js';
import { pedirAoInicio } from '../inicio/pedido.js';

/** Os textos da tela (um lugar só, para a tela e os testes dizerem a mesma coisa). */
export const TEXTOS_DA_TELA_ESTIMATIVA = Object.freeze({
  titulo: 'Estimativa',
  etapa1: 'Etapa 1 de 2 · Estimativa',
  etapa2: 'Etapa 2 de 2 · A obra',
  vaiConstruir: 'Vai construir? O app abre o passo a passo, as compras, a equipe e os lembretes.',
  iniciar: 'Iniciar a obra',
  mandar: 'Mandar a estimativa',
  mandarParaOCliente: 'Mandar para o cliente',
  novoOrcamento: 'Novo orçamento',
  oClienteFechou: 'O cliente fechou?',
  comOClienteFechado: 'Com a obra iniciada, o app abre o passo a passo, as compras, a equipe e os lembretes.',
  apagar: 'Apagar esta estimativa',
  apagarOrcamento: 'Apagar este orçamento',
  maisDaEstimativa: 'Mais da estimativa',
  folhaDeIniciar: 'O app passa a acompanhar a obra: passo a passo, compras, equipe e dinheiro. A estimativa continua guardada.',
  quandoComeca: 'Quando a obra começa?',
  daParaMudar: 'Dá para mudar depois, no Cronograma.',
  confirmeODia: 'Se é esse dia mesmo, toque no botão de novo.',
  precoMaisCerto: 'Piso, telhado e acabamento',
  precoMaisCertoSemCasa: 'Responda umas perguntas',
  agoraNao: 'Agora não',
  iniciada: 'Obra iniciada. O passo a passo está em Etapas.',
  apagada: 'Estimativa apagada.',
});

const T = TEXTOS_DA_TELA_ESTIMATIVA;
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const tipoDaObra = (obra) => String((obra && ((obra.parametros && obra.parametros.tipo) || obra.tipo)) || '');

/**
 * O cartão "Planta e 3D": a miniatura do estudo (a opção escolhida, ou a primeira), o aviso de estudo e os caminhos.
 * Tipo sem planta mas com 3D: só "Ver em 3D". Tipo sem nenhum dos dois: nada.
 */
function cartaoDaPlantaE3d(obra, tem, mini, o = {}) {
  if (!tem.planta && !tem.tresD) return '';
  const titulo = tem.planta && tem.tresD ? 'Planta e 3D' : (tem.planta ? 'Planta' : 'Obra em 3D');
  const escolhida = mini && mini.escolhida ? `Opção ${mini.opcao.id}: ${mini.opcao.nome}` : '';
  const sub = !tem.planta ? 'A obra montada em 3D, para girar e olhar' : (escolhida || 'O app desenha 3 opções de planta');
  const completa = Boolean(obra.planta && obra.planta.arquitetonicaEm);
  const corpo = cartao({
    titulo,
    icone: tem.planta ? 'compasso' : 'cubo',
    sub,
    conteudo: html`<div class="pilha-p">
      ${mini ? html`<a class="estimativa-miniatura" href="#${rotaDaObra(obra.id, 'planta')}" aria-label="Ver a planta" data-estimativa-miniatura>${mini.desenho}</a>` : ''}
      <p class="mudo pequeno" data-aviso-da-planta>${tem.planta ? AVISO_DA_PLANTA : 'Estudo feito pelo app a partir das medidas. Não é projeto.'}</p>
      <div class="estimativa-par">
        ${tem.planta ? botao({ rotulo: 'Ver a planta', href: `#${rotaDaObra(obra.id, 'planta')}`, tipo: 'secundario', icone: 'compasso', largo: true, dados: { caminho: 'planta' } }) : ''}
        ${tem.tresD ? botao({ rotulo: 'Ver em 3D', href: `#${rotaDaObra(obra.id, 'planta-3d')}`, tipo: 'secundario', icone: 'cubo', largo: true, dados: { caminho: 'planta-3d' } }) : ''}
      </div>
      ${tem.planta && completa ? botao({ rotulo: 'Fachadas e cortes', href: `#${rotaDaObra(obra.id, 'desenhos')}`, tipo: 'texto', icone: 'fachadaComCorte', largo: true, dados: { caminho: 'desenhos' } }) : ''}
    </div>`,
  });
  // No Resumo da obra iniciada o cartão é o mesmo, com a miniatura menor (css/obra.css, planta-e-3d-compacta).
  return o.noResumo
    ? html`<div class="planta-e-3d-compacta" data-planta-e-3d-do-resumo="${tem.planta ? 'planta' : 'planta-3d'}">${corpo}</div>`
    : html`<div data-estimativa-planta-e-3d="${tem.planta ? 'planta' : 'planta-3d'}">${corpo}</div>`;
}

/**
 * O cartão "Planta e 3D" do Resumo da obra que já começou (conferência, rodada 1): a planta e o 3D continuam a um
 * toque depois de "Iniciar a obra", logo abaixo do cartão das etapas. Vazio no tipo de obra sem planta e sem 3D.
 * @param {object} obra
 * @param {object[]} locais os locais da obra (obras.resumoDaObra)
 */
export async function plantaE3dNoResumo(obra, locais) {
  const tipo = tipoDaObra(obra);
  const tem = plantaE3dDoTipo({ tipo });
  if (!tem.planta && !tem.tresD) return '';
  const modelo = tem.planta ? await bases.modelo(tipo).catch(() => null) : null;
  const mini = tem.planta ? miniaturaDoEstudo(obra, modelo, locais) : null;
  return cartaoDaPlantaE3d(obra, tem, mini, { noResumo: true });
}

/**
 * A folha "Iniciar a obra": a data em que a obra começa (hoje) e o botão. Devolve o dia escolhido, ou null.
 * O dia é conferido antes de a folha fechar (js/nucleo/fase.js, conferirInicio): sem dia ou fora dos limites, a folha
 * diz o que falta e continua aberta; longe de hoje (um ano digitado errado), pergunta e só fecha no segundo toque.
 * A mesma folha serve ao "Mudar a data de início" do Cronograma (o.titulo, o.texto, o.valor, o.rotulo, o.icone).
 * @param {{titulo?: string, texto?: string, valor?: string, rotulo?: string, icone?: string, dica?: string}} [o]
 * @returns {Promise<string|null>}
 */
export function perguntarOInicio(o = {}) {
  const hoje = tempo.diaLocal();
  const limites = limitesDoInicio(hoje) || {};
  let perguntado = ''; // o dia sobre o qual a folha já perguntou
  const f = folha({
    titulo: o.titulo || T.iniciar,
    conteudo: html`<form class="pilha" data-acao="iniciar" data-folha-de-iniciar novalidate>
      <p class="folha-texto">${o.texto || T.folhaDeIniciar}</p>
      ${campo({ rotulo: T.quandoComeca, nome: 'inicio', tipo: 'date', valor: o.valor || hoje, min: limites.minimo, max: limites.maximo, dica: o.dica === undefined ? T.daParaMudar : o.dica })}
      <p class="campo-erro" data-recado-do-inicio role="alert" hidden></p>
      <div class="folha-acoes">
        ${botao({ rotulo: o.rotulo || T.iniciar, envia: true, icone: o.icone || 'pa', largo: true })}
        ${botao({ rotulo: T.agoraNao, acao: 'agora-nao', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      iniciar: (form, evento, valores) => {
        const dia = String((valores && valores.inicio) || '');
        const recado = form.querySelector('[data-recado-do-inicio]');
        const dizer = (texto, tipo) => {
          recado.textContent = texto;
          recado.dataset.recadoDoInicio = tipo;
          recado.hidden = false;
        };
        const conferido = conferirInicio(dia, hoje);
        if (!conferido.ok) {
          perguntado = '';
          dizer(conferido.texto, conferido.motivo);
          return;
        }
        if (conferido.pergunta && perguntado !== dia) {
          perguntado = dia;
          dizer(`${conferido.pergunta} ${T.confirmeODia}`, 'pergunta');
          return;
        }
        f.fechar(dia);
      },
      'agora-nao': () => f.fechar(null),
    },
  });
  return f.fechada;
}

/**
 * Desenha a tela Estimativa. Chamada por renderResumo (js/telas/obra.js) quando a obra está em estimativa, com as
 * peças que o Resumo já montou.
 * @param {object} ctx o contexto da tela (js/app.js)
 * @param {{r: object, orcamento: any, saibaMaisNoAlto: any, equipeEPrazo: object|null, vePrecos: boolean,
 *   semItens: boolean, parametros: string}} p
 *   r: obras.resumoDaObra; orcamento: o cartão "Orçamento da obra" do Resumo, sem mudança; saibaMaisNoAlto: o "Saiba
 *   mais" de quem não vê preço; equipeEPrazo: o resumo do prazo (ou null); parametros: a linha das medidas
 */
export async function renderEstimativa(ctx, p) {
  const { obra } = ctx;
  const { r } = p;
  ctx.titulo(T.titulo);
  const tipo = tipoDaObra(obra);
  const tem = plantaE3dDoTipo({ tipo });
  const [paraCliente, modelo, banco] = await Promise.all([
    contaParaCliente(),
    bases.modelo(tipo).catch(() => null),
    bases.detalhesOuNada().catch(() => null),
  ]);
  const mini = tem.planta ? miniaturaDoEstudo(obra, modelo, r.locais) : null;
  const titular = ctx.papel === 'titular';
  const podeDetalhar = ['ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'].some((a) => ctx.pode(a)) && Boolean(banco && blocoDoTipo(banco, tipo));

  const mais = lista([
    p.vePrecos ? { titulo: 'Custo por etapa', sub: 'Quanto custa cada parte da obra', icone: 'calculadora', href: `#${rotaDaObra(obra.id, 'orcamento')}`, dados: { tela: 'orcamento' } } : null,
    p.equipeEPrazo && prazoDaEstimativa(p.equipeEPrazo.meses) ? { titulo: 'Prazo', sub: prazoDaEstimativa(p.equipeEPrazo.meses), icone: 'ampulheta', href: `#${rotaDaObra(obra.id, 'equipe-prazo')}`, dados: { tela: 'equipe-prazo' } } : null,
    { titulo: 'Lista de material', sub: plural(r.itens, 'item', 'itens'), icone: 'caderneta', href: `#${rotaDaObra(obra.id, 'lista')}`, dados: { tela: 'lista' } },
    // Muro, calçada e reforma de banheiro não têm piso nem telhado: a linha diz só que são perguntas.
    podeDetalhar ? { titulo: 'Deixar o preço mais certo', sub: tem.planta ? T.precoMaisCerto : T.precoMaisCertoSemCasa, icone: 'balaoPergunta', href: `#${rotaDaObra(obra.id, 'detalhar')}`, dados: { tela: 'detalhar' } } : null,
  ].filter(Boolean));

  // O que manda: para o cliente (prestador), é a ação principal da tela e fica logo depois do preço.
  const botaoDeMandar = p.vePrecos && !p.semItens
    ? botao({
      rotulo: paraCliente ? T.mandarParaOCliente : T.mandar, acao: 'estimativa-mandar', icone: 'enviar', largo: true,
      ...(paraCliente ? { dados: { principal: '' } } : { tipo: 'secundario' }),
    })
    : '';

  // A segunda etapa. Só o titular inicia a obra (obras.iniciarObra).
  const iniciar = !titular ? '' : (paraCliente
    ? html`<section class="cartao estimativa-proxima estimativa-proxima-discreta" data-etapa-da-obra>
        <p class="estimativa-etapa">${T.etapa2}</p>
        <p><strong>${T.oClienteFechou}</strong> ${T.comOClienteFechado}</p>
        ${botao({ rotulo: T.iniciar, acao: 'estimativa-iniciar', tipo: 'secundario', icone: 'pa', largo: true })}
      </section>`
    : html`<section class="cartao estimativa-proxima" data-etapa-da-obra>
        <p class="estimativa-etapa">${T.etapa2}</p>
        <p>${T.vaiConstruir}</p>
        ${botao({ rotulo: T.iniciar, acao: 'estimativa-iniciar', icone: 'pa', largo: true, dados: { principal: '' } })}
      </section>`);

  ctx.mostrar(html`
    <header class="resumo-topo estimativa-topo" data-estimativa="${obra.id}">
      <h2 data-nome-da-obra>${obra.nome || 'Estimativa sem nome'}</h2>
      ${p.parametros ? html`<p class="mudo" data-parametros-da-obra>${p.parametros}</p>` : ''}
      <p class="estimativa-etapa" data-etapa-da-estimativa><span data-etiqueta-da-estimativa>${etiqueta('estimativa')}</span><span>${T.etapa1}</span></p>
      ${p.saibaMaisNoAlto}
    </header>
    ${p.semItens ? vazio({ icone: 'caderneta', titulo: 'Esta estimativa ainda não tem lista', texto: 'A lista de material aparece aqui.', acoes: botao({ rotulo: 'Abrir a lista de material', href: `#${rotaDaObra(obra.id, 'lista')}`, tipo: 'secundario', icone: 'caderneta' }) }) : p.orcamento}
    ${paraCliente ? botaoDeMandar : ''}
    ${cartaoDaPlantaE3d(obra, tem, mini)}
    <div data-mais-da-estimativa>${secao(T.maisDaEstimativa, mais, undefined, 'calculadora')}</div>
    <div data-lugar-da-pergunta-do-preco></div>
    ${paraCliente
    ? (titular ? botao({ rotulo: T.novoOrcamento, acao: 'estimativa-nova', tipo: 'secundario', icone: 'mais', largo: true }) : '')
    : botaoDeMandar}
    ${iniciar}
    ${titular ? html`<div class="estimativa-apagar">${botao({ rotulo: paraCliente ? T.apagarOrcamento : T.apagar, acao: 'estimativa-apagar', tipo: 'texto', icone: 'lixeira', largo: true })}</div>` : ''}`);

  ctx.acoes({
    'estimativa-iniciar': async () => {
      const inicio = await perguntarOInicio();
      if (!inicio) return;
      const feito = await obras.iniciarObra(obra.id, { inicio });
      if (!feito.ok) {
        aviso(feito.texto || 'Não deu para iniciar a obra.', { tipo: 'erro' });
        // Já iniciada por outro caminho (outra aba): a tela se redesenha e mostra o Resumo.
        if (feito.motivo === 'ja-iniciada') ctx.atualizar();
        return;
      }
      aviso(T.iniciada, { tipo: 'ok' });
      // O mesmo endereço passa a mostrar o Resumo de hoje (o roteador lê a obra de novo). A tela é outra: começa do
      // alto, e não no meio, onde ficava o botão.
      await ctx.atualizar();
      window.scrollTo(0, 0);
    },
    'estimativa-mandar': () => {
      const o = r.orcamento || {};
      const semNenhumPreco = o.total === 0 && o.semPreco > 0;
      return mandarResumo(textoDaEstimativaParaMandar({
        nome: obra.nome,
        tipo: modelo ? modelo.nome : '',
        area: typeof obra.area === 'number' ? obra.area : null,
        minimo: semNenhumPreco ? null : o.minimo,
        maximo: semNenhumPreco ? null : o.maximo,
        meses: p.equipeEPrazo ? p.equipeEPrazo.meses : null,
        // Toda estimativa que sai do app diz "para estudo" (e "preço de exemplo", como o selo da tela); a faixa sai
        // redonda, igual à que a calculadora manda para a mesma obra.
        exemplo: obraUsaExemplo(obra),
        arredondar: ARREDONDAR_A_FAIXA,
        app: NOME,
      }), { titulo: paraCliente ? T.mandarParaOCliente : T.mandar });
    },
    // O orçamento do próximo cliente começa do zero: a calculadora limpa, na tela inicial.
    'estimativa-nova': () => {
      guardarEntrada(limparEntrada({}));
      pedirAoInicio('quanto-custa');
      ctx.ir('inicio');
    },
    'estimativa-apagar': async () => {
      const pode = await obras.podeExcluirObra(obra.id);
      if (!pode.ok) {
        aviso(pode.texto, { tipo: 'erro' });
        return;
      }
      // A obra lida de novo: o 3D pode ter sido aberto (e pago) depois de esta tela ser desenhada.
      const agora = (await dados.ler('obras', obra.id).catch(() => null)) || obra;
      const antes = textoDeApagarAEstimativa(agora, { paraCliente });
      const ok = await confirmar({
        titulo: antes.titulo,
        texto: antes.texto,
        sim: 'Apagar',
        nao: 'Voltar',
        perigo: true,
      });
      if (!ok) return;
      const feito = await obras.excluirObra(obra.id);
      if (!feito.ok) {
        aviso(feito.texto || 'Não deu para apagar.', { tipo: 'erro' });
        return;
      }
      aviso(T.apagada, { tipo: 'ok' });
      ctx.ir('inicio');
    },
  });
}

