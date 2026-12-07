// "Meus trabalhos": o profissional publica um trabalho feito (até 10 fotos, reduzidas; o que foi feito, com microfone;
// tipo de obra, estilo e padrão das listas do app; prazo e faixa, se quiser). Selos automáticos, tirados dos dados do
// app (nunca inventados): "Orçado com o …" (obra do app ligada, com orçamento), "Planta feita pelo app" (a obra ligada
// tem planta do app) e "Contratado pelo …" (veio de um pedido respondido ou de uma consulta concluída).
// Antes de publicar: a linha "Não mostre endereço…" e avisos de telefone, e-mail, CPF, endereço com número e placa.
// O trabalho fica neste aparelho e no backup (simulação: a vitrine para todo mundo chega com o servidor).
// O campo da obra ligada é `obraLigada` (não `obra`): o trabalho não é documento de obra e não entra no índice dela.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as basesDoApp from '../../bases.js';
import {
  html, botao, nota, secao, vazio, etiqueta, aviso, campo, confirmar, acaoPrincipal, escolherArquivo, reduzirImagem,
  lerFormulario, data,
} from '../../ui.js';
import { campoComVoz } from '../voz.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { temPlantaEscolhida } from '../../nucleo/planta-3d.js';
import {
  COLECOES, TEXTOS, TRABALHO, ESTILOS, PADROES_DO_TRABALHO, avisosDoTexto, selosDoTrabalho, lerTrabalho,
  enderecoDoPerfil, selosParaAImagem,
} from './regras.js';
import {
  cadastroDaConta, podeMexer, semCadastro, recusado, garantirEstilo, seloSimulacao, hoje, erroDe,
} from './comum.js';
import { pedidosDoCadastro } from './pedidos.js';
import { consultasDoCadastro } from './consultas.js';
import { fazerImagem, mandarImagem, instrucoesDoDownload } from './imagem.js';

// ───────────────────────── dados ─────────────────────────

/** Os trabalhos deste cadastro, do mais novo para o mais velho. */
export async function trabalhosDoCadastro(cadastroId) {
  if (!cadastroId) return [];
  return dados.listar(COLECOES.trabalhos, { onde: { profissional: cadastroId }, ordem: '-publicadoEm' });
}

/** As obras que a conta pode ligar a um trabalho: as dela e as em que trabalha. */
async function obrasParaLigar() {
  const { minhas, trabalho } = await sessao.obrasDaConta();
  const todas = [...minhas, ...trabalho.map((t) => t.obra)];
  const vistas = new Set();
  return todas.filter((o) => o && !o.removido && !vistas.has(o.id) && vistas.add(o.id));
}

/** A obra tem orçamento no app (lista de material com item)? */
async function temOrcamento(obra) {
  const itens = await dados.listar('itens', { obra: obra.id });
  return itens.some((i) => i && i.ativo !== false);
}

/**
 * A obra tem planta feita pelo app? O Marco 5 guarda a escolha da planta no documento da obra (obra.planta.opcao).
 */
function temPlanta(obra) {
  return temPlantaEscolhida(obra);
}

/**
 * De onde veio o trabalho ('pedido:<id>' ou 'consulta:<id>'), conferido nos dados: pedido respondido ou consulta
 * concluída, deste cadastro. Com origem de exemplo, o selo leva a marca "exemplo".
 * @returns {Promise<{tipo: string, id: string, conferida: boolean, exemplo: boolean}|null>}
 */
async function origemConferida(valor, cadastroId) {
  const m = /^(pedido|consulta):([a-z0-9][a-z0-9-]{0,79})$/.exec(String(valor || ''));
  if (!m) return null;
  const [, tipo, id] = m;
  if (tipo === 'pedido') {
    const p = await dados.ler(COLECOES.pedidos, id);
    const conferida = Boolean(p && !p.removido && p.profissional === cadastroId && p.situacao === 'respondido');
    return { tipo, id, conferida, exemplo: Boolean(p && p.exemplo) };
  }
  const c = await dados.ler(COLECOES.consultas, id);
  const conferida = Boolean(c && !c.removido && c.profissional === cadastroId && c.situacao === 'concluida');
  return { tipo, id, conferida, exemplo: Boolean(c && (c.exemplo || c.clienteDeExemplo)) };
}

/** Os selos para a escolha de obra e de origem (sem gravar). */
async function selosDaEscolha(obraId, origemValor, cadastroId, obras) {
  const obra = obraId ? obras.find((o) => o.id === obraId) || null : null;
  const origem = await origemConferida(origemValor, cadastroId);
  const selos = selosDoTrabalho({
    obra,
    temOrcamento: obra ? await temOrcamento(obra) : false,
    temPlanta: obra ? temPlanta(obra) : false,
    origem,
  });
  return selos.map((s) => ({ ...s, exemplo: s.id === 'contratado' && Boolean(origem && origem.exemplo) }));
}

function etiquetasDosSelos(selos) {
  return selos.map((s) => html`<span class="prof-selo-trabalho" data-selo-trabalho="${s.id}">${etiqueta(s.texto, 'ok')}${s.exemplo ? html` ${etiqueta('exemplo')}` : ''}</span>`);
}

// ───────────────────────── rascunho ─────────────────────────

function chaveDoRascunho(contaId) {
  return `profissional-trabalho-${String(contaId || '').replace(/[^a-z0-9]/g, '')}`;
}

function lerRascunhoDoTrabalho(contaId) {
  const r = dados.local.ler(chaveDoRascunho(contaId));
  return r && typeof r === 'object' && Array.isArray(r.fotos) ? r : null;
}

function gravarRascunhoDoTrabalho(contaId, r) {
  dados.local.gravar(chaveDoRascunho(contaId), r);
}

// ───────────────────────── lista ─────────────────────────

export async function renderTrabalhos(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  ctx.observar([COLECOES.trabalhos]);
  const trabalhos = await trabalhosDoCadastro(cadastro.id);
  const capas = [];
  for (const t of trabalhos) capas.push(t.fotos && t.fotos[0] ? await dados.enderecoDoArquivo(t.fotos[0]) : null);
  return html`<div class="pilha prof-trabalhos" data-prof-trabalhos>
    ${seloSimulacao(TEXTOS.vitrineSimulada)}
    ${trabalhos.length ? html`<ul class="prof-trabalhos-lista" data-lista-trabalhos>${trabalhos.map((t, i) => html`<li>
      <a class="cartao prof-trabalho-item" href="#profissional-trabalho-${t.id}" data-trabalho="${t.id}">
        ${capas[i] ? html`<img src="${capas[i]}" alt="" loading="lazy">` : ''}
        <span class="prof-trabalho-item-texto">
          <strong data-trabalho-titulo>${t.titulo}</strong>
          <span class="mudo pequeno">${t.fotos.length} ${t.fotos.length === 1 ? 'foto' : 'fotos'} · publicado em ${data(t.publicadoEm)}</span>
          ${(t.selos || []).length ? html`<span class="selos">${etiquetasDosSelos(t.selosTexto || [])}</span>` : ''}
        </span>
      </a>
    </li>`)}</ul>` : vazio({ icone: 'camera', titulo: 'Nenhum trabalho publicado', texto: 'Mostre o que você já fez: fotos e o que foi feito.' })}
    ${acaoPrincipal(botao({ rotulo: 'Publicar um trabalho', href: '#profissional-publicar', icone: 'mais' }))}
    ${botao({ rotulo: 'Voltar para a minha página', href: '#profissional', tipo: 'texto', icone: 'voltar' })}
  </div>`;
}

// ───────────────────────── publicar ─────────────────────────

function pecaDasFotos(fotos, urls, erro) {
  return html`<p class="mudo pequeno" data-contagem-fotos>${fotos.length} de ${TRABALHO.fotos} fotos</p>
    ${erro ? html`<p class="campo-erro" data-erro-fotos>${erro}</p>` : ''}
    ${fotos.length < TRABALHO.fotos ? html`<div class="lado">
      ${botao({ rotulo: 'Tirar foto', acao: 'trabalho-camera', tipo: 'secundario', icone: 'camera' })}
      ${botao({ rotulo: 'Escolher fotos', acao: 'trabalho-galeria', tipo: 'secundario', icone: 'mais' })}
    </div>` : ''}
    ${fotos.length ? html`<ul class="prof-fotos">${fotos.map((id, i) => html`<li class="prof-foto" data-foto="${i}">
      ${urls[i] ? html`<img src="${urls[i]}" alt="Foto ${i + 1} do trabalho" loading="lazy">` : html`<p class="mudo pequeno">Foto não encontrada neste aparelho.</p>`}
      ${botao({ rotulo: 'Tirar esta foto', acao: 'trabalho-tirar-foto', tipo: 'texto', icone: 'lixeira', dados: { i } })}
    </li>`)}</ul>` : ''}`;
}

function pecaDosAvisos(avisos) {
  if (!avisos.length) return '';
  return html`<div class="nota nota-alerta" role="status">
    <p><strong>Confira antes de publicar:</strong></p>
    <ul>${avisos.map((a) => html`<li data-aviso-do-texto="${a.tipo}">${a.texto}</li>`)}</ul>
  </div>`;
}

export async function renderTrabalhoNovo(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  const conta = ctx.conta;
  const [modelos, obras, pedidos, consultas] = await Promise.all([
    basesDoApp.modelos(),
    obrasParaLigar(),
    pedidosDoCadastro(cadastro.id),
    consultasDoCadastro(cadastro.id),
  ]);
  const tipos = modelos.filter(Boolean).map((m) => ({ valor: m.tipo, rotulo: m.nome }));
  const origens = [
    ...pedidos.filter((p) => p.situacao === 'respondido').map((p) => ({ valor: `pedido:${p.id}`, rotulo: `Pedido de orçamento de ${p.clienteNome || 'cliente'} (${data(p.recebidoEm)})` })),
    ...consultas.filter((c) => c.situacao === 'concluida').map((c) => ({ valor: `consulta:${c.id}`, rotulo: `Consulta com ${c.clienteNome || 'cliente'} (${data(c.inicio)})` })),
  ];
  const r = lerRascunhoDoTrabalho(conta.id) || { fotos: [], campos: {} };
  let erros = [];

  const guardar = () => gravarRascunhoDoTrabalho(conta.id, r);
  const urlsDasFotos = async () => Promise.all(r.fotos.map((id) => dados.enderecoDoArquivo(id)));

  async function desenhar() {
    const v = r.campos || {};
    const urls = await urlsDasFotos();
    const selos = await selosDaEscolha(v.obraLigada, v.origem, cadastro.id, obras);
    ctx.mostrar(html`<div class="pilha prof-trabalho-novo" data-trabalho-novo>
      ${seloSimulacao(TEXTOS.vitrineSimulada)}
      <p class="explica" data-antes-de-publicar>${TEXTOS.antesDePublicar}</p>
      <form class="pilha" data-acao="publicar" data-form-trabalho novalidate>
        ${secao('Fotos', html`<div class="pilha-p" data-fotos-lugar>${pecaDasFotos(r.fotos, urls, erroDe(erros, 'fotos'))}</div>`)}
        ${campo({ rotulo: 'Título', nome: 'titulo', valor: v.titulo, maximo: TRABALHO.titulo, exemplo: 'Ex.: reboco e pintura de uma casa térrea', erro: erroDe(erros, 'titulo') })}
        ${campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'O que foi feito', valor: v.texto, linhas: 4, maximo: TRABALHO.texto, exemplo: 'Ex.: reboco interno, massa corrida e pintura em 3 cômodos' })}
        ${erroDe(erros, 'texto') ? html`<p class="campo-erro" data-erro-campo="texto">${erroDe(erros, 'texto')}</p>` : ''}
        <div data-avisos aria-live="polite">${pecaDosAvisos(avisosDoTexto(`${v.titulo || ''}\n${v.texto || ''}`))}</div>
        ${campo({ tipo: 'select', rotulo: 'Tipo de obra', nome: 'tipo', valor: v.tipo || '', opcoes: [{ valor: '', rotulo: 'Escolha' }, ...tipos], erro: erroDe(erros, 'tipo') })}
        <div class="grade-2">
          ${campo({ tipo: 'select', rotulo: 'Estilo (se quiser)', nome: 'estilo', valor: v.estilo || '', opcoes: [{ valor: '', rotulo: 'Sem estilo' }, ...ESTILOS.map((e) => ({ valor: e, rotulo: e }))], erro: erroDe(erros, 'estilo') })}
          ${campo({ tipo: 'select', rotulo: 'Padrão (se quiser)', nome: 'padrao', valor: v.padrao || '', opcoes: [{ valor: '', rotulo: 'Sem padrão' }, ...PADROES_DO_TRABALHO], erro: erroDe(erros, 'padrao') })}
        </div>
        ${campo({ rotulo: 'Prazo em dias (se quiser)', nome: 'prazo', valor: v.prazo, modo: 'numeric', maximo: 4, erro: erroDe(erros, 'prazo') })}
        <div class="grade-2">
          ${campo({ rotulo: 'Custo em reais (de)', nome: 'custoMin', valor: v.custoMin, modo: 'decimal', maximo: 16, erro: erroDe(erros, 'custoMin') })}
          ${campo({ rotulo: 'até (se quiser)', nome: 'custoMax', valor: v.custoMax, modo: 'decimal', maximo: 16, erro: erroDe(erros, 'custoMax') })}
        </div>
        ${secao('Selos', html`<div class="pilha-p">
          <p class="mudo pequeno">Os selos saem dos dados do app. Ligue o trabalho a uma obra do app ou diga de onde ele veio.</p>
          ${campo({ tipo: 'select', rotulo: 'Obra do app (se quiser)', nome: 'obraLigada', valor: v.obraLigada || '', opcoes: [{ valor: '', rotulo: 'Nenhuma' }, ...obras.map((o) => ({ valor: o.id, rotulo: o.nome || 'Obra sem nome' }))] })}
          ${campo({ tipo: 'select', rotulo: 'Veio do app? (se quiser)', nome: 'origem', valor: v.origem || '', opcoes: [{ valor: '', rotulo: 'Não' }, ...origens] })}
          <div class="selos" data-selos-previa>${selos.length ? etiquetasDosSelos(selos) : html`<span class="mudo pequeno" data-sem-selos>Sem selo.</span>`}</div>
        </div>`)}
        ${acaoPrincipal(botao({ rotulo: 'Publicar', envia: true, icone: 'certo' }))}
      </form>
      ${botao({ rotulo: 'Descartar e voltar', acao: 'descartar', tipo: 'texto', icone: 'lixeira' })}
    </div>`);
  }

  function lerTela() {
    const form = ctx.raiz.querySelector('[data-form-trabalho]');
    if (form) r.campos = lerFormulario(form);
    guardar();
  }

  async function redesenharFotos() {
    const lugar = ctx.raiz.querySelector('[data-fotos-lugar]');
    if (!lugar) return;
    lugar.innerHTML = pecaDasFotos(r.fotos, await urlsDasFotos(), '').toString();
  }

  async function redesenharSelos() {
    const lugar = ctx.raiz.querySelector('[data-selos-previa]');
    if (!lugar) return;
    const selos = await selosDaEscolha(r.campos.obraLigada, r.campos.origem, cadastro.id, obras);
    lugar.innerHTML = (selos.length ? html`${etiquetasDosSelos(selos)}` : html`<span class="mudo pequeno" data-sem-selos>Sem selo.</span>`).toString();
  }

  // Os avisos do texto mudam enquanto a pessoa escreve; os selos, quando ela escolhe a obra ou a origem.
  const aoDigitar = (evento) => {
    const el = evento.target;
    if (!el || !['titulo', 'texto'].includes(el.name)) return;
    const form = el.closest('form');
    const v = lerFormulario(form);
    const lugar = ctx.raiz.querySelector('[data-avisos]');
    if (lugar) lugar.innerHTML = pecaDosAvisos(avisosDoTexto(`${v.titulo || ''}\n${v.texto || ''}`)).toString();
  };
  const aoMudar = (evento) => {
    const el = evento.target;
    if (!el || !['obraLigada', 'origem'].includes(el.name)) return;
    lerTela();
    redesenharSelos().catch((erro) => console.error(erro));
  };
  ctx.raiz.addEventListener('input', aoDigitar);
  ctx.raiz.addEventListener('change', aoMudar);
  ctx.aoSair(() => {
    ctx.raiz.removeEventListener('input', aoDigitar);
    ctx.raiz.removeEventListener('change', aoMudar);
    lerTelaSeAinda();
  });
  let publicado = false;
  function lerTelaSeAinda() {
    if (!publicado) {
      try {
        lerTela();
      } catch { /* a tela já saiu */ }
    }
  }

  async function porFotos(o) {
    lerTela();
    const escolha = await escolherArquivo({ aceita: 'image/*', camera: o.camera === true, varios: o.varios === true });
    const arquivos = (Array.isArray(escolha) ? escolha : [escolha]).filter(Boolean);
    if (!arquivos.length) return;
    const cabem = TRABALHO.fotos - r.fotos.length;
    if (arquivos.length > cabem) aviso(`Cabem só mais ${cabem} foto${cabem === 1 ? '' : 's'}.`, { tipo: 'info' });
    for (const arquivo of arquivos.slice(0, Math.max(0, cabem))) {
      if (!/^image\//.test(arquivo.type || '')) continue;
      const reduzida = await reduzirImagem(arquivo);
      r.fotos.push(await dados.gravarArquivo(reduzida, { nome: 'trabalho' }));
    }
    guardar();
    await redesenharFotos();
  }

  ctx.acoes({
    'trabalho-camera': () => porFotos({ camera: true }),
    'trabalho-galeria': () => porFotos({ varios: true }),
    'trabalho-tirar-foto': async (el) => {
      lerTela();
      const i = Number(el.dataset.i);
      const [id] = r.fotos.splice(i, 1);
      guardar();
      if (id) await dados.apagarArquivo(id);
      await redesenharFotos();
    },
    descartar: async () => {
      const sim = await confirmar({ titulo: 'Descartar este trabalho?', texto: 'O que foi escrito e as fotos saem deste aparelho.', sim: 'Descartar', perigo: true });
      if (!sim) return;
      for (const id of r.fotos) await dados.apagarArquivo(id);
      publicado = true;
      gravarRascunhoDoTrabalho(conta.id, null);
      ctx.ir('profissional-trabalhos');
    },
    publicar: async (form, evento, valores) => {
      r.campos = valores;
      guardar();
      const lido = lerTrabalho({ ...valores, fotos: r.fotos }, { tipos: tipos.map((t) => t.valor) });
      if (!lido.ok) {
        erros = lido.erros;
        await desenhar();
        const alvo = ctx.raiz.querySelector('[aria-invalid="true"], .campo-erro');
        if (alvo && typeof alvo.scrollIntoView === 'function') alvo.scrollIntoView({ block: 'center' });
        return;
      }
      const avisos = avisosDoTexto(`${lido.trabalho.titulo}\n${lido.trabalho.texto}`);
      if (avisos.length) {
        const seguir = await confirmar({
          titulo: 'Confira antes de publicar',
          texto: `${avisos.map((a) => a.texto).join(' ')} ${TEXTOS.antesDePublicar}`,
          sim: 'Publicar assim mesmo',
          nao: 'Corrigir o texto',
        });
        if (!seguir) return;
      }
      const porta2 = podeMexer(ctx);
      if (!porta2.ok) {
        aviso(porta2.texto, { tipo: 'erro' });
        return;
      }
      const obra = valores.obraLigada ? obras.find((o) => o.id === valores.obraLigada) || null : null;
      const origem = await origemConferida(valores.origem, cadastro.id);
      const selos = await selosDaEscolha(obra ? obra.id : '', valores.origem, cadastro.id, obras);
      const doc = {
        id: dados.novoId(),
        ...lido.trabalho,
        profissional: cadastro.id,
        conta: conta.id,
        obraLigada: obra ? obra.id : null,
        origem: origem && origem.conferida ? { tipo: origem.tipo, id: origem.id, exemplo: origem.exemplo } : null,
        selos: selos.map((s) => s.id),
        selosTexto: selos.map((s) => ({ id: s.id, texto: s.texto, exemplo: s.exemplo })),
        publicadoEm: tempo.agora(),
        simulado: true,
      };
      await dados.gravar(COLECOES.trabalhos, doc);
      publicado = true;
      gravarRascunhoDoTrabalho(conta.id, null);
      aviso('Trabalho publicado neste aparelho.', { tipo: 'ok' });
      ctx.ir(`profissional-trabalho-${doc.id}`);
    },
  });

  await desenhar();
  return undefined;
}

// ───────────────────────── um trabalho ─────────────────────────

export async function renderTrabalho(ctx, trabalhoId) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  const t = dados.idValido(trabalhoId) ? await dados.ler(COLECOES.trabalhos, trabalhoId) : null;
  if (!t || t.removido || t.profissional !== cadastro.id) {
    return vazio({ icone: 'camera', titulo: 'Trabalho não encontrado', texto: 'Ele pode ter sido apagado deste aparelho.', acoes: botao({ rotulo: 'Meus trabalhos', href: '#profissional-trabalhos' }) });
  }
  ctx.titulo(t.titulo);
  const [modelos] = await Promise.all([basesDoApp.modelos()]);
  const tipo = modelos.find((m) => m && m.tipo === t.tipo);
  const padrao = PADROES_DO_TRABALHO.find((p) => p.valor === t.padrao);
  const urls = [];
  for (const id of t.fotos || []) urls.push(await dados.enderecoDoArquivo(id));
  let previa = null;
  ctx.aoSair(() => {
    if (previa) URL.revokeObjectURL(previa);
  });

  ctx.acoes({
    imagem: async (el) => {
      const formato = el.dataset.formato === 'feed' ? 'feed' : 'status';
      const feita = await fazerImagem({
        formato,
        titulo: t.titulo,
        // Fora do app só vai selo de verdade: o de exemplo fica só na tela (com a marca "exemplo").
        selos: selosParaAImagem(t),
        nome: cadastro.nome,
        endereco: enderecoDoPerfil(typeof location !== 'undefined' ? location.href : '', cadastro.id),
        foto: urls.find(Boolean) || null,
      });
      const lugar = ctx.raiz.querySelector('[data-resultado-imagem]');
      if (previa) URL.revokeObjectURL(previa);
      previa = URL.createObjectURL(feita.blob);
      const como = await mandarImagem(feita.blob, formato, hoje());
      if (!lugar) return;
      lugar.innerHTML = html`<div class="pilha-p" data-imagem-feita="${formato}" data-largura="${feita.largura}" data-altura="${feita.altura}" data-como="${como}">
        ${como === 'baixado' ? nota({ tipo: 'info', texto: instrucoesDoDownload(formato) }) : ''}
        ${como === 'compartilhado' ? html`<p class="mudo pequeno">Imagem mandada para o compartilhar do aparelho.</p>` : ''}
        <img class="prof-previa-imagem prof-previa-${formato}" src="${previa}" alt="Imagem do trabalho para ${formato === 'feed' ? 'o feed' : 'o status'}">
      </div>`.toString();
    },
    apagar: async () => {
      const sim = await confirmar({ titulo: 'Apagar este trabalho?', texto: 'O trabalho e as fotos saem deste aparelho.', sim: 'Apagar', perigo: true });
      if (!sim) return;
      await dados.remover(COLECOES.trabalhos, t.id);
      for (const id of t.fotos || []) await dados.apagarArquivo(id);
      aviso('Trabalho apagado.', { tipo: 'ok' });
      ctx.ir('profissional-trabalhos');
    },
  });

  const faixa = t.faixa ? (t.faixa.min === t.faixa.max ? formatarReais(t.faixa.min) : `de ${formatarReais(t.faixa.min)} a ${formatarReais(t.faixa.max)}`) : '';
  return html`<div class="pilha prof-trabalho" data-trabalho-aberto="${t.id}">
    ${seloSimulacao(TEXTOS.vitrineSimulada)}
    ${urls.some(Boolean) ? html`<ul class="prof-galeria" data-galeria>${urls.map((u, i) => (u ? html`<li><img src="${u}" alt="Foto ${i + 1} do trabalho" loading="lazy"></li>` : ''))}</ul>` : ''}
    <section class="cartao">
      <header class="cartao-topo"><div class="cartao-titulos"><h3 data-trabalho-titulo>${t.titulo}</h3><p class="mudo">Publicado em ${data(t.publicadoEm)}</p></div></header>
      <div class="cartao-corpo pilha-p">
        ${(t.selosTexto || []).length ? html`<div class="selos" data-selos-do-trabalho>${etiquetasDosSelos(t.selosTexto)}</div>` : ''}
        <p data-trabalho-texto>${t.texto}</p>
        <p class="pequeno mudo" data-trabalho-ficha>${[tipo ? tipo.nome : '', t.estilo, padrao ? `padrão ${padrao.rotulo.toLowerCase()}` : ''].filter(Boolean).join(' · ')}</p>
        ${t.prazoDias ? html`<p class="pequeno" data-trabalho-prazo>Prazo: ${t.prazoDias} ${t.prazoDias === 1 ? 'dia' : 'dias'}</p>` : ''}
        ${faixa ? html`<p class="pequeno" data-trabalho-faixa>Custo: ${faixa}</p>` : ''}
      </div>
    </section>
    ${acaoPrincipal(botao({ rotulo: 'Mandar para o status', acao: 'imagem', icone: 'compartilhar', dados: { formato: 'status' } }))}
    ${botao({ rotulo: 'Imagem para o feed', acao: 'imagem', tipo: 'secundario', icone: 'compartilhar', dados: { formato: 'feed' } })}
    <div data-resultado-imagem aria-live="polite"></div>
    ${botao({ rotulo: 'Apagar este trabalho', acao: 'apagar', tipo: 'texto', icone: 'lixeira' })}
    ${botao({ rotulo: 'Meus trabalhos', href: '#profissional-trabalhos', tipo: 'texto', icone: 'voltar' })}
  </div>`;
}

