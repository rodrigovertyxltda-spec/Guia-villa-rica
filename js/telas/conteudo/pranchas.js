// Projetos da obra: a lista por disciplina, com miniatura, e o projeto aberto com as pranchas (uma página por vez,
// com zoom). Também o botão "Baixar as pranchas desta obra", que guarda as páginas neste aparelho para abrir sem sinal.
// - Imagem só carrega quando precisa: as miniaturas usam loading="lazy" e o projeto aberto pede só a página da tela.
// - Todo endereço de imagem passa por enderecoDaImagem (js/nucleo/conteudo.js), via enderecoDaPagina.
// - "Baixar" pede cada página ao próprio app: o service worker guarda no cache "goi-conteudo" pelo endereço (o
//   mesmo caminho de quando a prancha é aberta). Baixar de novo não duplica nada: o que já está guardado volta do
//   cache e fica onde está. A marca "guardadas em…" fica nas chaves do app (dados.local, com o prefixo goi-).

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { enderecoDaImagem, urlSegura } from '../../nucleo/conteudo.js';
import {
  html, cru, botao, botaoIcone, cartao, secao, vazio, nota, icone, progresso, tamanho, data, numero,
} from '../../ui.js';
import {
  rotaDaObra, contagem, projetosDaObra, porDisciplina, paginasDo, enderecoDaPagina, imagensDaObra,
  atributoDaImagem, ligarImagensDoPacote, enderecoParaMostrar,
} from './comum.js';
import { ligarVisor } from './visor.js';
// Marco 5: no alto da lista, o cartão "Projeto da obra" (o projeto do profissional, das revisões) e o cartão
// "Planta do app" (o estudo e a planta completa feitos pelo app): Projetos é o lugar das duas plantas.
import { projetoDaObra } from '../../nucleo/revisoes.js';
import { cartaoDoProjetoDaObra } from '../revisoes/projeto.js';
import { infoDoProjeto, abrirOuBaixar } from '../revisoes/arquivo.js';
import { cartaoDaPlantaDoApp } from '../obra/planta.js';

// ───────────────────────── baixar as pranchas ─────────────────────────

const TRABALHOS_JUNTOS = 3;
const baixando = new Map(); // obraId → { total, feitas, bytes, falhas, ativo }
const ouvintes = new Set();

const chaveDaMarca = (obraId) => `pranchas-${obraId}`;

/** Marca da última vez que as pranchas desta obra foram baixadas: { guardadas, total, bytes, em } ou null. */
export function marcaDasPranchas(obraId) {
  const marca = dados.local.ler(chaveDaMarca(obraId));
  return marca && typeof marca === 'object' && Number.isFinite(marca.total) ? marca : null;
}

function avisar(obraId) {
  for (const fn of [...ouvintes]) {
    try {
      fn(obraId);
    } catch (erro) {
      console.error('Erro ao mostrar o andamento das pranchas:', erro);
    }
  }
}

/** Endereços (já montados) de todas as páginas e miniaturas do pacote e das imagens da obra, sem repetir. */
export function enderecosParaGuardar(projetos, obra = null) {
  const vistos = new Set();
  for (const p of projetos) {
    for (const valor of [...paginasDo(p), p.miniatura]) {
      if (!urlSegura(valor)) continue; // página de revisão já fica no banco do aparelho
      vistos.add(enderecoDaImagem(valor));
    }
  }
  for (const imagem of imagensDaObra(obra)) vistos.add(enderecoDaImagem(imagem.url));
  return [...vistos];
}

/**
 * Baixa as páginas e miniaturas pelo próprio app (o service worker guarda). Uma vez por obra de cada vez.
 * @returns {Promise<{situacao: 'feito'|'sem-rede'|'sem-guardador'|'nada'|'ja-baixando', guardadas?: number, total?: number, bytes?: number}>}
 */
export async function baixarPranchas(obraId, enderecos) {
  if (!enderecos.length) return { situacao: 'nada' };
  const atual = baixando.get(obraId);
  if (atual && atual.ativo) return { situacao: 'ja-baixando' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { situacao: 'sem-rede' };
  // Quem guarda é o service worker. Sem ele controlando a página, baixar não deixaria nada para depois.
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return { situacao: 'sem-guardador' };

  const estado = { total: enderecos.length, feitas: 0, bytes: 0, falhas: 0, ativo: true };
  baixando.set(obraId, estado);
  avisar(obraId);
  let proximo = 0;
  const trabalhar = async () => {
    while (proximo < enderecos.length) {
      const endereco = enderecos[proximo];
      proximo += 1;
      try {
        const resposta = await fetch(endereco);
        if (!resposta.ok) throw new Error(`resposta ${resposta.status}`);
        estado.bytes += (await resposta.blob()).size;
      } catch {
        estado.falhas += 1;
      }
      estado.feitas += 1;
      avisar(obraId);
    }
  };
  await Promise.all(Array.from({ length: Math.min(TRABALHOS_JUNTOS, enderecos.length) }, trabalhar));
  estado.ativo = false;
  const guardadas = estado.total - estado.falhas;
  if (guardadas > 0) dados.local.gravar(chaveDaMarca(obraId), { guardadas, total: estado.total, bytes: estado.bytes, em: tempo.agora() });
  avisar(obraId);
  return { situacao: 'feito', guardadas, total: estado.total, bytes: estado.bytes };
}

function quadroDeBaixar(obraId, enderecos, comImagensDaObra = false) {
  const estado = baixando.get(obraId);
  const marca = marcaDasPranchas(obraId);
  const total = enderecos.length;
  let situacao;
  if (estado && estado.ativo) {
    const valor = estado.total ? (estado.feitas / estado.total) * 100 : 0;
    situacao = progresso({ valor, rotulo: 'Baixando as pranchas', detalhe: `${numero(estado.feitas, 0)} de ${numero(estado.total, 0)} · ${tamanho(estado.bytes)}` });
  } else if (estado && !estado.ativo && estado.falhas > 0) {
    situacao = nota({
      tipo: 'alerta',
      texto: `Ficaram guardadas ${numero(estado.total - estado.falhas, 0)} de ${numero(estado.total, 0)} imagens (${tamanho(estado.bytes)}). ${estado.falhas === 1 ? '1 não veio' : `${numero(estado.falhas, 0)} não vieram`}: confira a internet e toque de novo. O que já está guardado não baixa outra vez.`,
    });
  } else if (marca) {
    situacao = nota({
      tipo: 'ok',
      texto: `Guardadas neste aparelho em ${data(marca.em)}: ${numero(marca.guardadas, 0)} ${marca.guardadas === 1 ? 'imagem' : 'imagens'}, ${tamanho(marca.bytes)}. Abrem sem sinal.`,
    });
  } else {
    situacao = html`<p class="mudo">As pranchas que você abre ficam guardadas sozinhas. Para ter todas sem sinal, baixe de uma vez (${contagem(total, 'imagem', 'imagens')}, com as miniaturas${comImagensDaObra ? ' e as imagens da obra' : ''}).</p>`;
  }
  const ativo = Boolean(estado && estado.ativo);
  return html`<div class="pilha-p" data-baixar-pranchas data-situacao="${ativo ? 'baixando' : (marca ? 'guardadas' : 'nada')}">
    ${situacao}
    ${botao({ rotulo: marca ? 'Baixar de novo as pranchas desta obra' : 'Baixar as pranchas desta obra', acao: 'baixar-pranchas', tipo: 'secundario', icone: 'baixar', largo: true, desligado: ativo })}
  </div>`;
}

// ───────────────────────── lista de projetos ─────────────────────────

function linhaDoProjeto(obraId, p) {
  const paginas = paginasDo(p);
  const miniatura = urlSegura(p.miniatura) ? enderecoDaImagem(p.miniatura) : '';
  return html`<li><a class="projeto-linha" href="#${rotaDaObra(obraId, 'projeto', p.id)}" data-projeto="${p.id}">
    <span class="projeto-miniatura${miniatura ? '' : ' sem-miniatura'}">
      ${miniatura ? html`<img${atributoDaImagem(miniatura)} alt="" width="64" height="64" loading="lazy" decoding="async" data-miniatura>` : ''}
      <span class="projeto-miniatura-icone">${icone('documento')}</span>
    </span>
    <span class="projeto-textos">
      <span class="projeto-codigo">${p.codigo || 'Sem código'}</span>
      <span class="projeto-titulo">${p.titulo || 'Projeto sem título'}</span>
      <span class="projeto-sub">${paginas.length ? contagem(paginas.length, 'página', 'páginas') : 'sem página'}${p.origem === 'revisao' ? ' · de revisão' : ''}</span>
    </span>
    <span class="lista-seta">${icone('avancar')}</span>
  </a></li>`;
}

/**
 * O projeto da obra (revisão aprovada com arquivo): o cartão e o toque de "Abrir ou baixar"; e, logo abaixo, o cartão
 * "Planta do app" (vazio quando o tipo da obra não tem planta).
 */
async function projetoDaObraNaLista(ctx, obraId) {
  if (ctx.papel === 'contador') return { cartao: '', ligar: () => {} };
  const obra = ctx.obra && ctx.obra.id === obraId ? ctx.obra : await dados.ler('obras', obraId);
  const revisoes = (await dados.listar('revisoes', { obra: obraId })).filter((r) => r && !r.removido);
  const p = projetoDaObra(revisoes);
  const info = p ? await infoDoProjeto(p.arquivo) : null;
  return {
    cartao: html`${cartaoDoProjetoDaObra({ obra, revisoes, info })}${cartaoDaPlantaDoApp(obra, { revisoes })}`,
    ligar: () => ctx.acoes({
      'abrir-projeto-da-obra': async () => {
        const r = p ? revisoes.find((x) => x.id === p.revisao) : null;
        if (r) await abrirOuBaixar(r);
      },
    }),
  };
}

export async function renderProjetos(ctx, obraId) {
  ctx.observar(['projetos', 'revisoes', 'obras']);
  const [projetos, doProjeto] = await Promise.all([projetosDaObra(obraId), projetoDaObraNaLista(ctx, obraId)]);
  if (!projetos.length) {
    ctx.mostrar(html`<div class="pilha">${doProjeto.cartao}${vazio({
      icone: 'prancha',
      titulo: 'Esta obra ainda não tem projetos',
      texto: 'As pranchas do projeto aparecem aqui quando a obra tem projeto. Os arquivos que você anexar ficam em Documentos.',
      acoes: botao({ rotulo: 'Abrir a Documentação', href: `#${rotaDaObra(obraId, 'documentos')}`, tipo: 'secundario', icone: 'pasta' }),
    })}</div>`);
    doProjeto.ligar();
    return;
  }
  const grupos = porDisciplina(projetos);
  const obra = ctx.obra && ctx.obra.id === obraId ? ctx.obra : await dados.ler('obras', obraId);
  const enderecos = enderecosParaGuardar(projetos, obra);
  const comImagensDaObra = imagensDaObra(obra).length > 0;
  const totalDePaginas = projetos.reduce((soma, p) => soma + paginasDo(p).length, 0);

  ctx.mostrar(html`<div class="pilha conteudo-projetos" data-projetos>
    ${doProjeto.cartao}
    <p class="mudo" data-contagem-de-projetos>${contagem(projetos.length, 'projeto', 'projetos')} · ${contagem(totalDePaginas, 'página', 'páginas')} · ${contagem(grupos.length, 'disciplina', 'disciplinas')}</p>
    ${enderecos.length ? cartao({ titulo: 'Usar sem sinal', conteudo: html`<div data-quadro-baixar>${quadroDeBaixar(obraId, enderecos, comImagensDaObra)}</div>` }) : ''}
    ${grupos.map((g) => html`<div data-disciplina="${g.nome}">${secao(g.nome, html`<ul class="projetos-lista">${g.projetos.map((p) => linhaDoProjeto(obraId, p))}</ul>`, html`<span class="mudo pequeno">${contagem(g.projetos.length, 'projeto', 'projetos')}</span>`)}</div>`)}
  </div>`);

  // Miniatura que não veio (sem internet e nunca vista, ou arquivo que falta no site): fica o desenho no lugar.
  const esconder = (el) => {
    el.hidden = true;
    if (el.parentElement) el.parentElement.classList.add('sem-miniatura');
  };
  const semMiniatura = (evento) => {
    const el = evento.target;
    if (!(el instanceof HTMLImageElement) || !el.matches('img[data-miniatura]')) return;
    esconder(el);
  };
  ctx.raiz.addEventListener('error', semMiniatura, true);
  // Sem rede: só as miniaturas já guardadas recebem o src (as outras ficam no desenho, sem pedido nem erro).
  ligarImagensDoPacote(ctx.raiz, esconder);

  // Andamento do "baixar": troca só o quadro, sem redesenhar a tela (a rolagem e as miniaturas ficam).
  const redesenhar = (qual) => {
    if (qual !== obraId) return;
    const lugar = ctx.raiz.querySelector('[data-quadro-baixar]');
    if (lugar) lugar.innerHTML = quadroDeBaixar(obraId, enderecos, comImagensDaObra).toString();
  };
  ouvintes.add(redesenhar);
  ctx.aoSair(() => {
    ouvintes.delete(redesenhar);
    ctx.raiz.removeEventListener('error', semMiniatura, true);
  });

  doProjeto.ligar();
  ctx.acoes({
    'baixar-pranchas': async () => {
      const r = await baixarPranchas(obraId, enderecos);
      const lugar = ctx.raiz.querySelector('[data-quadro-baixar]');
      if (!lugar) return;
      if (r.situacao === 'sem-rede') {
        lugar.innerHTML = html`${nota({ tipo: 'alerta', texto: 'Sem internet agora. Toque de novo quando a rede voltar.' })}${quadroDeBaixar(obraId, enderecos, comImagensDaObra)}`.toString();
      } else if (r.situacao === 'sem-guardador') {
        lugar.innerHTML = html`${nota({ tipo: 'alerta', texto: 'Para guardar as pranchas, o app precisa terminar de se instalar neste aparelho. Feche o app e abra de novo com internet.' })}${quadroDeBaixar(obraId, enderecos, comImagensDaObra)}`.toString();
      }
    },
  });
}

// ───────────────────────── projeto aberto ─────────────────────────

const paginaAberta = new Map(); // projetoId → índice da página (fica enquanto o app está aberto)

export async function renderProjeto(ctx, obraId, projetoId) {
  const projeto = dados.idValido(projetoId) ? await dados.ler('projetos', projetoId) : null;
  if (!projeto || projeto.removido || projeto.obra !== obraId) {
    ctx.mostrar(vazio({
      icone: 'prancha',
      titulo: 'Projeto não encontrado',
      texto: 'Ele pode ter saído desta obra.',
      acoes: botao({ rotulo: 'Ver os projetos da obra', href: `#${rotaDaObra(obraId, 'projetos')}`, tipo: 'secundario' }),
    }));
    return;
  }
  // O código cabe no cabeçalho; código comprido fica só no título da tela.
  if (projeto.codigo && String(projeto.codigo).length <= 12) ctx.titulo(projeto.codigo);
  const paginas = paginasDo(projeto);
  const total = paginas.length;
  let indice = Math.min(Math.max(0, paginaAberta.get(projeto.id) || 0), Math.max(0, total - 1));

  const nomeDaPagina = (i) => `Página ${i + 1} de ${total} de ${projeto.codigo || 'projeto'}`;
  const seletor = total > 3 ? html`<label class="so-leitor" for="escolher-pagina">Ir para a página</label>
    <select class="entrada visor-escolha" id="escolher-pagina" name="pagina" data-mudou="escolher-pagina">${paginas.map((_, i) => html`<option value="${i}"${i === indice ? cru(' selected') : ''}>Página ${i + 1}</option>`)}</select>` : '';

  ctx.mostrar(html`<div class="pilha conteudo-projeto" data-projeto-aberto="${projeto.id}">
    <header class="projeto-topo">
      <h2>${projeto.titulo || projeto.codigo || 'Projeto'}</h2>
      <p class="mudo">${[projeto.codigo, projeto.disciplinaNome || projeto.disciplina].filter(Boolean).join(' · ')}</p>
    </header>
    ${total === 0 ? nota({ tipo: 'info', texto: 'Este projeto não tem página para mostrar.' }) : html`
    <div class="visor-paginas" data-paginas>
      ${botaoIcone({ rotulo: 'Página anterior', icone: 'voltar', acao: 'pagina-anterior' })}
      <span class="visor-pagina" data-pagina-texto aria-live="polite">Página ${indice + 1} de ${total}</span>
      ${botaoIcone({ rotulo: 'Próxima página', icone: 'avancar', acao: 'pagina-seguinte' })}
    </div>
    <div class="visor" data-visor data-escala="1.00" tabindex="0" role="group" aria-label="Prancha. Use dois dedos ou os botões para aproximar e um dedo para arrastar.">
      <img class="visor-imagem" alt="" data-pagina-img draggable="false">
      <p class="visor-espera mudo" data-esperando>Abrindo a página…</p>
      <div class="visor-falta" data-falta hidden>${nota({ tipo: 'alerta', titulo: 'Não deu para abrir esta página.', texto: 'Sem internet, só abrem as pranchas que já foram vistas ou baixadas neste aparelho.' })}</div>
    </div>
    <div class="visor-controles" role="group" aria-label="Zoom">
      ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
      <span class="visor-escala" data-escala-texto aria-live="polite">100%</span>
      ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
      ${botao({ rotulo: 'Ajustar', acao: 'ajustar', tipo: 'texto' })}
    </div>
    ${seletor ? html`<div class="visor-ir">${seletor}</div>` : ''}
    <p class="mudo pequeno">Dois dedos ou a roda do mouse aproximam; toque duas vezes para aproximar ou voltar a ver a página inteira.</p>`}
    ${botao({ rotulo: 'Ver os projetos da obra', href: `#${rotaDaObra(obraId, 'projetos')}`, tipo: 'texto', icone: 'voltar' })}
  </div>`);
  if (total === 0) return;

  const caixa = ctx.raiz.querySelector('[data-visor]');
  const imagem = caixa.querySelector('[data-pagina-img]');
  const esperando = caixa.querySelector('[data-esperando]');
  const falta = caixa.querySelector('[data-falta]');
  const textoDaEscala = ctx.raiz.querySelector('[data-escala-texto]');
  const textoDaPagina = ctx.raiz.querySelector('[data-pagina-texto]');
  const botaoAnterior = ctx.raiz.querySelector('[data-acao=pagina-anterior]');
  const botaoSeguinte = ctx.raiz.querySelector('[data-acao=pagina-seguinte]');
  const escolha = ctx.raiz.querySelector('[data-mudou=escolher-pagina]');

  const visor = ligarVisor(caixa, imagem, {
    aoMudar: ({ relativa }) => { textoDaEscala.textContent = `${Math.round(relativa * 100)}%`; },
  });
  const aoCarregar = () => {
    esperando.hidden = true;
    falta.hidden = true;
    imagem.hidden = false;
    caixa.dataset.carregada = 'sim';
  };
  const aoFalhar = () => {
    esperando.hidden = true;
    falta.hidden = false;
    imagem.hidden = true;
    caixa.dataset.carregada = 'falhou';
  };
  imagem.addEventListener('load', aoCarregar);
  imagem.addEventListener('error', aoFalhar);
  ctx.aoSair(() => {
    visor.desligar();
    imagem.removeEventListener('load', aoCarregar);
    imagem.removeEventListener('error', aoFalhar);
  });

  let vez = 0;
  async function mostrarPagina(i) {
    indice = Math.min(Math.max(0, i), total - 1);
    paginaAberta.set(projeto.id, indice);
    const minhaVez = ++vez;
    ctx.raiz.querySelector('[data-projeto-aberto]').dataset.pagina = String(indice + 1);
    textoDaPagina.textContent = `Página ${indice + 1} de ${total}`;
    botaoAnterior.disabled = indice === 0;
    botaoSeguinte.disabled = indice >= total - 1;
    if (escolha) escolha.value = String(indice);
    visor.esquecer();
    textoDaEscala.textContent = '100%';
    caixa.dataset.carregada = 'nao';
    esperando.hidden = false;
    falta.hidden = true;
    imagem.hidden = true;
    // Sem rede, a página do pacote que não está guardada nem é pedida: o aviso aparece sem erro no console.
    const endereco = await enderecoParaMostrar(await enderecoDaPagina(paginas[indice]));
    if (minhaVez !== vez) return;
    imagem.alt = nomeDaPagina(indice);
    if (!endereco) {
      imagem.removeAttribute('src');
      aoFalhar();
      return;
    }
    imagem.src = endereco;
  }
  await mostrarPagina(indice);

  ctx.acoes({
    aproximar: () => visor.aproximar(),
    afastar: () => visor.afastar(),
    ajustar: () => visor.ajustar(),
    'pagina-anterior': () => { if (indice > 0) mostrarPagina(indice - 1); },
    'pagina-seguinte': () => { if (indice < total - 1) mostrarPagina(indice + 1); },
    'escolher-pagina': (el) => mostrarPagina(Number(el.value) || 0),
  });
}

// ───────────────────────── imagens da obra (resumo em imagens do pacote) ─────────────────────────

/**
 * Uma imagem da obra do pacote (3D ou foto) no visor, com zoom, e as setas para a anterior e a seguinte.
 * O número na rota começa em 1 (obra-<id>-imagem-1).
 */
export async function renderImagemDaObra(ctx, obraId, numeroTexto) {
  const obra = ctx.obra && ctx.obra.id === obraId ? ctx.obra : await dados.ler('obras', obraId);
  const imagens = imagensDaObra(obra);
  const total = imagens.length;
  const pedida = /^\d{1,4}$/.test(String(numeroTexto)) ? Number(numeroTexto) : 0;
  if (!obra || obra.removido || pedida < 1 || pedida > total) {
    ctx.mostrar(vazio({
      icone: 'cubo',
      titulo: 'Imagem não encontrada',
      texto: 'Ela pode ter saído do conteúdo da obra.',
      acoes: botao({ rotulo: 'Voltar ao resumo da obra', href: `#${rotaDaObra(obraId)}`, tipo: 'secundario' }),
    }));
    return;
  }
  let indice = pedida - 1;
  const legendaDe = (i) => imagens[i].legenda || `Imagem ${i + 1} da obra`;

  ctx.mostrar(html`<div class="pilha conteudo-projeto" data-imagem-da-obra="${pedida}">
    <header class="projeto-topo">
      <h2>${obra.nome || 'Obra'}</h2>
      <p class="mudo" data-legenda>${legendaDe(indice)}</p>
    </header>
    <div class="visor-paginas" data-paginas>
      ${botaoIcone({ rotulo: 'Imagem anterior', icone: 'voltar', acao: 'imagem-anterior' })}
      <span class="visor-pagina" data-pagina-texto aria-live="polite">Imagem ${indice + 1} de ${total}</span>
      ${botaoIcone({ rotulo: 'Próxima imagem', icone: 'avancar', acao: 'imagem-seguinte' })}
    </div>
    <div class="visor" data-visor data-escala="1.00" tabindex="0" role="group" aria-label="Imagem da obra. Use dois dedos ou os botões para aproximar e um dedo para arrastar.">
      <img class="visor-imagem" alt="" data-pagina-img draggable="false">
      <p class="visor-espera mudo" data-esperando>Abrindo a imagem…</p>
      <div class="visor-falta" data-falta hidden>${nota({ tipo: 'alerta', titulo: 'Não deu para abrir esta imagem.', texto: 'Sem internet, só abrem as imagens que já foram vistas ou baixadas neste aparelho.' })}</div>
    </div>
    <div class="visor-controles" role="group" aria-label="Zoom">
      ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
      <span class="visor-escala" data-escala-texto aria-live="polite">100%</span>
      ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
      ${botao({ rotulo: 'Ajustar', acao: 'ajustar', tipo: 'texto' })}
    </div>
    ${botao({ rotulo: 'Voltar ao resumo da obra', href: `#${rotaDaObra(obraId)}`, tipo: 'texto', icone: 'voltar' })}
  </div>`);

  const caixa = ctx.raiz.querySelector('[data-visor]');
  const imagem = caixa.querySelector('[data-pagina-img]');
  const esperando = caixa.querySelector('[data-esperando]');
  const falta = caixa.querySelector('[data-falta]');
  const textoDaEscala = ctx.raiz.querySelector('[data-escala-texto]');
  const textoDaPagina = ctx.raiz.querySelector('[data-pagina-texto]');
  const legenda = ctx.raiz.querySelector('[data-legenda]');
  const botaoAnterior = ctx.raiz.querySelector('[data-acao=imagem-anterior]');
  const botaoSeguinte = ctx.raiz.querySelector('[data-acao=imagem-seguinte]');
  const visor = ligarVisor(caixa, imagem, {
    aoMudar: ({ relativa }) => { textoDaEscala.textContent = `${Math.round(relativa * 100)}%`; },
  });
  const aoCarregar = () => {
    esperando.hidden = true;
    falta.hidden = true;
    imagem.hidden = false;
    caixa.dataset.carregada = 'sim';
  };
  const aoFalhar = () => {
    esperando.hidden = true;
    falta.hidden = false;
    imagem.hidden = true;
    caixa.dataset.carregada = 'falhou';
  };
  imagem.addEventListener('load', aoCarregar);
  imagem.addEventListener('error', aoFalhar);
  ctx.aoSair(() => {
    visor.desligar();
    imagem.removeEventListener('load', aoCarregar);
    imagem.removeEventListener('error', aoFalhar);
  });

  let vez = 0;
  async function mostrar(i) {
    indice = Math.min(Math.max(0, i), total - 1);
    const minhaVez = ++vez;
    ctx.raiz.querySelector('[data-imagem-da-obra]').dataset.imagemDaObra = String(indice + 1);
    textoDaPagina.textContent = `Imagem ${indice + 1} de ${total}`;
    legenda.textContent = legendaDe(indice);
    botaoAnterior.disabled = indice === 0;
    botaoSeguinte.disabled = indice >= total - 1;
    visor.esquecer();
    textoDaEscala.textContent = '100%';
    caixa.dataset.carregada = 'nao';
    esperando.hidden = false;
    falta.hidden = true;
    imagem.hidden = true;
    const endereco = await enderecoParaMostrar(enderecoDaImagem(imagens[indice].url));
    if (minhaVez !== vez) return;
    imagem.alt = legendaDe(indice);
    if (!endereco) {
      imagem.removeAttribute('src');
      aoFalhar();
      return;
    }
    imagem.src = endereco;
  }
  await mostrar(indice);

  ctx.acoes({
    aproximar: () => visor.aproximar(),
    afastar: () => visor.afastar(),
    ajustar: () => visor.ajustar(),
    'imagem-anterior': () => { if (indice > 0) mostrar(indice - 1); },
    'imagem-seguinte': () => { if (indice < total - 1) mostrar(indice + 1); },
  });
}
