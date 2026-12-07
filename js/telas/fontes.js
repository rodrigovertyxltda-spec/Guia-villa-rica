// "De onde vêm os números": a biblioteca de fontes do app (dados/fontes.json), em linguagem simples.
// Primeiro explica de onde vem cada tipo de número (preço de exemplo, consumo de material, faixa de custo por m²,
// estilos de casa...); depois lista as fontes por assunto, com busca por palavra e filtro de assunto e de lugar.
// Cada fonte mostra um título, o tipo, o lugar e se foi conferida; a citação completa aparece ao tocar em "Ver a
// citação completa" (na rota de uma fonte, ou de algumas, ela já vem aberta). Nenhum nome de fabricante, loja ou marca
// aparece: a fonte de empresa (`nomeFora`) traz só a descrição genérica e a linha "O nome da empresa não aparece no
// app." (o nome e o endereço completos ficam em docs/fontes-com-marca.md, fora do site).
// A tela só explica: não escolhe, não sugere e não dá preço. Todo texto do arquivo entra como texto, nunca HTML.
// Rotas: 'fontes' (a lista inteira) e 'fontes-<chave>' (já num assunto, em 'mundo', numa fonte só ou em algumas, pela
// chave neutra, sem nome; veja rotaDasFontes em js/nucleo/fontes.js). Chave desconhecida abre a lista inteira, com um
// recado.

import {
  ASSUNTOS, AVISO_ESTRUTURA, COMO_CONFERIDA, COMO_ENTRA, NOME_FORA, TIPOS, TIPOS_DE_NUMERO,
  alvoDaRota, contarFontes, enderecoSeguro, filtrarFontes, fonteDeEmpresa, lerFontes, nomeDoOnde, opcoesDeOnde,
  porAssunto,
} from '../nucleo/fontes.js';
import {
  html, cru, botao, cartao, campo, secao, nota, selo, etiqueta, explica, comoFunciona, icone, vazio, data,
} from '../ui.js';

const ESPERA_AO_DIGITAR_MS = 250;
const SELO_DA_TELA = 'exemplo';

// O arquivo é lido uma vez por abertura do app (e de novo se a leitura falhar).
let leitura = null;
function lerArquivo() {
  if (!leitura) {
    leitura = fetch(new URL('../../dados/fontes.json', import.meta.url))
      .then((resposta) => {
        if (!resposta.ok) throw new Error('não deu para ler dados/fontes.json');
        return resposta.json();
      })
      .then((arquivo) => lerFontes(arquivo))
      .catch((erro) => {
        leitura = null; // deixa tentar de novo
        throw erro;
      });
  }
  return leitura;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Leva o elemento para o alto da tela, logo abaixo do cabeçalho fixo (a fonte pedida pela rota fica à vista). */
function rolarAte(el) {
  if (!el || typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
  const topo = document.getElementById('topo');
  const altura = topo ? topo.getBoundingClientRect().height : 0;
  window.scrollTo(0, Math.max(0, Math.round(el.getBoundingClientRect().top + window.scrollY - altura - 8)));
}

/** Um cartão de "De onde vem cada número". */
function cartaoDoTipo(t) {
  const filtro = t.filtro || {};
  let marca = '';
  if (t.exemplo) marca = t.id === 'preco' ? selo('exemplo') : selo('exemplo', 'exemplo');
  return html`<div data-tipo-de-numero="${t.id}">${cartao({
    titulo: t.titulo,
    selos: marca || undefined,
    conteudo: html`<p>${t.texto}</p>`,
    rodape: botao({
      rotulo: 'Ver as fontes', acao: 'ver-fontes', tipo: 'texto', icone: 'avancar',
      dados: { assunto: filtro.assunto || '', onde: filtro.onde || '' },
    }),
  })}</div>`;
}

/** A citação completa (fechada, ou aberta na rota da fonte). Fonte de empresa: só a descrição e a linha do nome fora. */
function citacaoDaFonte(f, aberta) {
  const conferencia = COMO_CONFERIDA[f.comoConferida];
  const endereco = enderecoSeguro(f.endereco);
  return html`<details class="como-funciona" data-citacao="${f.id}"${aberta ? cru(' open') : ''}>
    <summary>${icone('documento')}<span>Ver a citação completa</span></summary>
    <div class="como-funciona-corpo">
      <p data-citacao-tela>${f.citacaoTela}</p>
      <p data-citacao-completa>${f.citacaoCompleta || f.citacaoTela}</p>
      ${fonteDeEmpresa(f) ? html`<p class="mudo pequeno" data-nome-fora>${NOME_FORA}</p>` : ''}
      <p>${conferencia.explica}</p>
      <p>Consultada em ${data(f.data)}.</p>
      ${endereco ? html`<a class="botao botao-texto" href="${endereco}" target="_blank" rel="noopener noreferrer" data-endereco-da-fonte>${icone('avancar')}<span>Abrir o endereço da fonte</span></a>` : ''}
    </div>
  </details>`;
}

/** O cartão de uma fonte: título, tipo e lugar, a conferência e a citação. */
function cartaoDaFonte(f, aberta) {
  const conferencia = COMO_CONFERIDA[f.comoConferida];
  return html`<div data-fonte="${f.id}" data-conferida="${conferencia.conferida ? 'sim' : 'nao'}"${f.estrutural ? cru(' data-estrutural') : ''}>${cartao({
    titulo: f.titulo,
    sub: `${TIPOS[f.tipo]} · ${nomeDoOnde(f)}`,
    selos: etiqueta(conferencia.rotulo, conferencia.tom),
    conteudo: html`<div class="pilha-p">
      ${f.estrutural ? nota({ tipo: 'alerta', texto: AVISO_ESTRUTURA }) : ''}
      ${citacaoDaFonte(f, aberta)}
    </div>`,
  })}</div>`;
}

/** A linha de contagem da lista. */
function linhaDaContagem(achadas, total) {
  const c = contarFontes(achadas);
  const quantas = achadas.length === total ? plural(total, 'fonte', 'fontes') : `${achadas.length} de ${plural(total, 'fonte', 'fontes')}`;
  return `${quantas}: ${plural(c.conferidas, 'conferida', 'conferidas')} e ${c.aConferir} a conferir.`;
}

/** A lista filtrada, em blocos por assunto (abertos quando há filtro). */
function desenharLista(fontes, filtro) {
  const achadas = filtrarFontes(fontes, filtro);
  if (!achadas.length) {
    return html`<div data-nada-achado>${nota({ tipo: 'info', titulo: 'Nada encontrado.', texto: 'Tente uma palavra só, outro assunto ou "Todos os lugares".' })}</div>`;
  }
  const comFiltro = Boolean(filtro.assunto || filtro.onde || String(filtro.texto || '').trim());
  return html`${porAssunto(achadas).map((g) => html`<details class="recolhe" data-assunto="${g.assunto}"${comFiltro ? cru(' open') : ''}>
    <summary><span>${g.nome} <span class="mudo pequeno">(${g.fontes.length})</span></span></summary>
    <div class="recolhe-corpo">${g.fontes.map((f) => cartaoDaFonte(f, false))}</div>
  </details>`)}`;
}

async function renderFontes(ctx, chave = '') {
  let fontes;
  try {
    fontes = await lerArquivo();
  } catch {
    ctx.mostrar(vazio({
      icone: 'documento',
      titulo: 'Não deu para abrir a biblioteca de fontes',
      texto: 'Confira a internet e tente de novo.',
      acoes: botao({ rotulo: 'Tentar de novo', acao: 'tentar-fontes', tipo: 'secundario', icone: 'recarregar' }),
    }));
    ctx.acoes({ 'tentar-fontes': () => ctx.atualizar() });
    return;
  }

  const alvo = alvoDaRota(chave, fontes);
  const filtro = { assunto: (alvo && alvo.assunto) || '', onde: (alvo && alvo.onde) || '', texto: '' };
  // Fonte (ou fontes) pedida pela rota: a lista abre só com ela, com a citação aberta (nenhuma traz nome de empresa).
  const escolhidas = alvo ? (alvo.fontes || (alvo.fonte ? [alvo.fonte] : [])) : [];
  if (escolhidas.length) {
    const assuntos = [...new Set(escolhidas.map((f) => f.assunto))];
    filtro.assunto = assuntos.length === 1 ? assuntos[0] : '';
  }
  const total = fontes.length;
  const inicial = escolhidas.length ? escolhidas : filtrarFontes(fontes, filtro);

  const opcoesDeAssunto = [{ valor: '', rotulo: 'Todos os assuntos' }, ...ASSUNTOS.map((a) => ({ valor: a.id, rotulo: a.nome }))];
  const opcoesDoLugar = opcoesDeOnde(fontes).map((o) => ({ valor: o.valor, rotulo: o.rotulo }));

  ctx.mostrar(html`<div class="pilha" data-fontes>
    ${explica('De onde vem cada número do app e as fontes que o banco de dados usa, do Brasil e do mundo.')}
    ${chave && !alvo ? html`<div data-chave-desconhecida>${nota({ tipo: 'info', texto: 'Não achamos esse assunto. Aqui estão todas as fontes.' })}</div>` : ''}
    ${secao('De onde vem cada número', html`<div class="pilha" data-tipos-de-numero>${TIPOS_DE_NUMERO.map(cartaoDoTipo)}</div>`)}
    ${secao('As fontes', html`<div class="pilha" data-biblioteca>
      <form class="pilha-p" data-acao="filtrar-fontes" data-mudou="filtrar-fontes" role="search" novalidate data-filtro-das-fontes>
        ${campo({ rotulo: 'Buscar por palavra', nome: 'texto', tipo: 'search', maximo: 120, exemplo: 'Ex.: telha, clima, Japão' })}
        ${campo({ rotulo: 'Assunto', nome: 'assunto', tipo: 'select', opcoes: opcoesDeAssunto, valor: filtro.assunto })}
        ${campo({ rotulo: 'Lugar', nome: 'onde', tipo: 'select', opcoes: opcoesDoLugar, valor: filtro.onde })}
      </form>
      <p class="mudo pequeno" data-contagem-das-fontes role="status" aria-live="polite">${linhaDaContagem(inicial, total)}</p>
      <div class="pilha-p" data-lista-das-fontes>${escolhidas.length
    ? html`<div class="pilha-p" data-fontes-escolhidas>${inicial.map((f) => cartaoDaFonte(f, true))}${botao({ rotulo: 'Ver todas as fontes', acao: 'todas-as-fontes', tipo: 'texto', icone: 'lista' })}</div>`
    : desenharLista(fontes, filtro)}</div>
    </div>`)}
    ${comoFunciona(html`<ul class="como-funciona-lista">${COMO_ENTRA.map((t) => html`<li>${t}</li>`)}</ul>`, { titulo: 'Como a fonte entra no banco' })}
  </div>`);

  const form = ctx.raiz.querySelector('[data-filtro-das-fontes]');
  const lugar = ctx.raiz.querySelector('[data-lista-das-fontes]');
  // A fonte (ou as fontes) que a rota pediu fica à vista, sem a pessoa procurar na página.
  if (escolhidas.length) rolarAte(ctx.raiz.querySelector('[data-fontes-escolhidas]'));
  const contagem = ctx.raiz.querySelector('[data-contagem-das-fontes]');
  const entrada = form.elements.namedItem('texto');
  const escolhaDeAssunto = form.elements.namedItem('assunto');
  const escolhaDeLugar = form.elements.namedItem('onde');

  const redesenhar = () => {
    const agora = { texto: entrada.value, assunto: escolhaDeAssunto.value, onde: escolhaDeLugar.value };
    lugar.innerHTML = desenharLista(fontes, agora).toString();
    contagem.textContent = linhaDaContagem(filtrarFontes(fontes, agora), total);
    // O campo foi "usado": não conta como texto por guardar.
    entrada.defaultValue = entrada.value;
  };
  let relogio = null;
  const aoDigitar = () => {
    clearTimeout(relogio);
    relogio = setTimeout(redesenhar, ESPERA_AO_DIGITAR_MS);
  };
  entrada.addEventListener('input', aoDigitar);
  ctx.aoSair(() => {
    clearTimeout(relogio);
    entrada.removeEventListener('input', aoDigitar);
  });

  const filtrarAgora = () => {
    clearTimeout(relogio);
    redesenhar();
  };
  ctx.acoes({
    'filtrar-fontes': filtrarAgora,
    'todas-as-fontes': () => {
      escolhaDeAssunto.value = '';
      escolhaDeLugar.value = '';
      entrada.value = '';
      filtrarAgora();
    },
    'ver-fontes': (el) => {
      const assunto = el.dataset.assunto || '';
      const onde = el.dataset.onde || '';
      escolhaDeAssunto.value = ASSUNTOS.some((a) => a.id === assunto) ? assunto : '';
      escolhaDeLugar.value = [...escolhaDeLugar.options].some((o) => o.value === onde) ? onde : '';
      entrada.value = '';
      filtrarAgora();
      const alvoDaLista = ctx.raiz.querySelector('[data-biblioteca]');
      if (alvoDaLista && typeof alvoDaLista.scrollIntoView === 'function') alvoDaLista.scrollIntoView({ block: 'start' });
    },
  });
}

export const rotas = [
  { padrao: /^fontes$/, titulo: 'De onde vêm os números', simulado: false, exemplo: SELO_DA_TELA, render: (ctx) => renderFontes(ctx, '') },
  { padrao: /^fontes-([a-z0-9]+)$/, titulo: 'De onde vêm os números', simulado: false, exemplo: SELO_DA_TELA, render: renderFontes },
];
