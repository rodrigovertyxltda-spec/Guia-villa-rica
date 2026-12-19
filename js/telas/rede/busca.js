// 'profissionais': a busca da rede pelo lado do cliente (Marco 6). Texto com microfone ("pedreiro", "bombeiro",
// "arquiteto em Goiás"; sem acento e com sinônimo, pela regra buscarProfissionais; a profissão escrita pela pessoa no
// cadastro também é achada), filtros em chips (profissão, estado e cidade, "online agora", forma de cobrar, jeito de
// trabalhar) e a lista de cartões (nome, profissões, selos do jeito de trabalhar, cidade, nota, "online agora",
// "consulta: R$ X · N Tijolos"), com o selo nos cadastros de exemplo. Busca não gasta Tijolos do app.

import * as rede from '../../servicos/rede.js';
import * as ia from '../../servicos/ia.js';
import {
  ESTADOS, nomeDoEstado, profissoesDoTexto, lidoDaFrase, textoDaBuscaPelaBarra, LINHA_DAS_REGRAS, LINHA_DA_IA, jeitosDaRede,
} from '../../nucleo/profissionais.js';
import { html, botao, vazio, escolher, secao } from '../../ui.js';
import { campoComVoz } from '../voz.js';
// A busca nova (Profissionais perto de você) é a que abre em 'profissionais': o texto vai para ela também.
import * as perto from '../mercado/profissionais.js';
import {
  ROTA_DOS_PEDIDOS, ROTA_DAS_CONSULTAS, garantirEstilo, lerBase, cadastrosDoAparelho, rotaDoPerfil, nomesDasProfissoes,
  nomeDaProfissao, lugarDe, textoCurtoDaConsulta, textoDaNota, seloDoCadastro, etiquetaOnline, linhaDeSimulacao,
  selosDoJeito,
} from './comum.js';

const ESPERA_AO_DIGITAR_MS = 250;
const QUALQUER = '__qualquer';

// O filtro fica enquanto o app está aberto (abrir um perfil e voltar mantém a busca).
const filtro = { texto: '', profissao: '', uf: '', cidade: '', online: false, forma: '', jeito: '' };

// A frase que veio da barra de baixo da primeira tela ("preciso de um eletricista"), lida ao abrir a busca; e a linha
// que diz quem leu ("Usei as regras do app." ou "lido pela IA, confira").
let daBarra = '';
let linhaDaLeitura = '';

/** Limpa a busca (texto e chips). */
export function limparBusca() {
  Object.assign(filtro, { texto: '', profissao: '', uf: '', cidade: '', online: false, forma: '', jeito: '' });
  daBarra = '';
  linhaDaLeitura = '';
}

/**
 * Deixa a frase da barra de baixo para a busca ler quando abrir: sem IA, pelas palavras da lista de profissões
 * (profissoesDoTexto); com a IA ligada, ela lê depois e a busca se refaz (ia.entenderBuscaDaRede, só chaves da lista).
 * No campo fica só o que a busca usa: "Eletricista em Goiás", não "preciso de um eletricista em Goiás".
 * @param {string} texto
 */
export function buscarPelaBarra(texto) {
  perto.buscarPelaBarra(texto);
  limparBusca();
  daBarra = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Deixa um texto pronto para a busca (a barra de baixo da primeira tela pode usar). Só texto. */
export function buscarPor(texto) {
  perto.buscarPor(texto);
  limparBusca();
  filtro.texto = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
}

function filtroParaBuscar() {
  const f = {};
  if (filtro.texto) f.texto = filtro.texto;
  if (filtro.profissao) f.profissao = filtro.profissao;
  if (filtro.uf) f.uf = filtro.uf;
  if (filtro.cidade) f.cidade = filtro.cidade;
  if (filtro.online) f.online = true;
  if (filtro.forma) f.forma = filtro.forma;
  if (filtro.jeito) f.jeito = filtro.jeito;
  return f;
}

function chip(o) {
  const ligado = Boolean(o.ligado);
  return html`<button class="chip rede-chip" type="button" data-acao="${o.acao}" aria-pressed="${ligado ? 'true' : 'false'}">${o.rotulo}</button>`;
}

function chipsHtml(base, ufsDoTexto) {
  const forma = (base.config.formasDeCobrar || []).find((x) => x.id === filtro.forma);
  const jeito = jeitosDaRede(base.config).find((x) => x.id === filtro.jeito);
  let lugar = 'Estado e cidade';
  if (filtro.uf) lugar = filtro.cidade ? `${filtro.cidade} · ${filtro.uf}` : nomeDoEstado(filtro.uf);
  else if (ufsDoTexto.length) lugar = `${ufsDoTexto.map(nomeDoEstado).join(', ')} (da busca)`;
  return html`<div class="rede-chips" role="group" aria-label="Filtros">
    ${chip({ acao: 'chip-profissao', rotulo: filtro.profissao ? nomeDaProfissao(filtro.profissao, base.profissoes) : 'Profissão', ligado: filtro.profissao })}
    ${chip({ acao: 'chip-lugar', rotulo: lugar, ligado: filtro.uf || ufsDoTexto.length })}
    ${chip({ acao: 'chip-online', rotulo: 'Online agora', ligado: filtro.online })}
    ${chip({ acao: 'chip-forma', rotulo: forma ? `Cobra ${forma.nome}` : 'Forma de cobrar', ligado: forma })}
    ${chip({ acao: 'chip-jeito', rotulo: jeito ? jeito.nome : 'Jeito de trabalhar', ligado: jeito })}
  </div>`;
}

function cartaoHtml(p, base) {
  const nota = textoDaNota(p.avaliacao);
  const consulta = textoCurtoDaConsulta(p, base);
  return html`<li><a class="rede-cartao" href="#${rotaDoPerfil(p.id)}" data-profissional="${p.id}">
    <span class="rede-cartao-topo"><span class="rede-cartao-nome">${p.nome || 'Profissional'}</span><span class="selos">${etiquetaOnline(p)}${seloDoCadastro(p)}</span></span>
    <span class="rede-cartao-linha">${nomesDasProfissoes(p, base.profissoes)}</span>
    ${selosDoJeito(p, base.config) ? html`<span class="selos rede-jeitos" data-jeitos>${selosDoJeito(p, base.config)}</span>` : ''}
    ${lugarDe(p) ? html`<span class="rede-cartao-linha mudo">${lugarDe(p)}</span>` : ''}
    <span class="rede-cartao-pe">
      ${nota ? html`<span class="rede-nota"><span aria-hidden="true">★</span> ${nota}${Number.isInteger(p.avaliacoes) ? html` <span class="mudo">(${p.avaliacoes})</span>` : ''}</span>` : html`<span class="mudo">sem avaliação</span>`}
      ${consulta ? html`<span class="rede-cartao-consulta" data-preco-da-consulta>${consulta}</span>` : ''}
    </span>
  </a></li>`;
}

function resultadosHtml(achados, base) {
  if (!achados.length) {
    return vazio({
      icone: 'pessoa',
      titulo: 'Ninguém com essa busca. Tire um filtro ou escreva de outro jeito.',
      acoes: botao({ rotulo: 'Limpar a busca', acao: 'limpar-busca', tipo: 'secundario' }),
    });
  }
  const temExemplo = achados.some((p) => p.exemplo);
  return html`<p class="mudo" data-quantos="${achados.length}">${achados.length === 1 ? '1 profissional' : `${achados.length} profissionais`}</p>
    ${temExemplo ? linhaDeSimulacao('A rede desta versão de teste tem cadastros de exemplo, sem telefone: as respostas são simuladas.') : ''}
    <ul class="rede-cartoes">${achados.map((p) => cartaoHtml(p, base))}</ul>`;
}

/** 'profissionais' */
export async function renderBusca(ctx) {
  garantirEstilo();
  const [base, proprios] = await Promise.all([lerBase(), cadastrosDoAparelho()]);
  const buscar = () => rede.buscar(filtroParaBuscar(), proprios);
  const ufsDoTexto = () => (filtro.texto ? profissoesDoTexto(filtro.texto, base.profissoes).ufs : []);
  // A frase da barra: as regras leem na hora; com a IA ligada, ela lê em seguida (abaixo).
  const frase = daBarra;
  daBarra = '';
  if (frase) {
    filtro.texto = textoDaBuscaPelaBarra(lidoDaFrase(frase, base.profissoes), base.profissoes);
    linhaDaLeitura = LINHA_DAS_REGRAS;
  }
  const achados = await buscar();

  ctx.mostrar(html`<div class="pilha rede" data-busca-da-rede>
    <form class="pilha-p" data-acao="buscar" novalidate role="search">
      ${campoComVoz({ nome: 'texto', rotulo: 'Quem você procura?', valor: filtro.texto, exemplo: 'pedreiro, bombeiro, arquiteto em Goiás', maximo: 120 })}
      <p class="pequeno mudo" data-leitura-da-busca${linhaDaLeitura ? '' : ' hidden'}>${linhaDaLeitura}</p>
    </form>
    <div data-rede-chips>${chipsHtml(base, ufsDoTexto())}</div>
    <div class="pilha-p" data-rede-resultados aria-live="polite">${resultadosHtml(achados, base)}</div>
    ${secao('As suas', html`<div class="acoes">
      ${botao({ rotulo: 'Minhas consultas', href: `#${ROTA_DAS_CONSULTAS}`, icone: 'mensagem', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Meus pedidos de orçamento', href: `#${ROTA_DOS_PEDIDOS}`, icone: 'documento', tipo: 'secundario', largo: true })}
    </div>`)}
  </div>`);

  const raiz = ctx.raiz;
  let vez = 0;
  const redesenhar = async () => {
    const minha = ++vez;
    const novos = await buscar();
    if (minha !== vez) return;
    const caixa = raiz.querySelector('[data-rede-resultados]');
    if (caixa) caixa.innerHTML = resultadosHtml(novos, base).toString();
    const chips = raiz.querySelector('[data-rede-chips]');
    if (chips) chips.innerHTML = chipsHtml(base, ufsDoTexto()).toString();
  };
  // Busca enquanto digita (ou enquanto o microfone escreve no campo): o campo continua com o foco.
  const entrada = raiz.querySelector('input[name="texto"]');
  const mostrarLeitura = (texto) => {
    linhaDaLeitura = texto;
    const linha = raiz.querySelector('[data-leitura-da-busca]');
    if (!linha) return;
    linha.textContent = texto;
    linha.hidden = !texto;
  };
  let espera = null;
  // Com a IA ligada, a frase da barra vai para ela (só as chaves da lista voltam, conferidas). Se a pessoa já mexeu
  // no campo, ou se a IA não serviu, fica o que as regras leram.
  const sinal = new AbortController();
  ctx.aoSair(() => sinal.abort());
  if (frase) {
    ia.estado().then(async (e) => {
      if (!e.ligada) return;
      // O nome da pessoa sai do texto também em minúscula (o da conta e os dos cadastros do aparelho).
      const nomes = [ctx.conta && ctx.conta.nome, ...proprios.map((p) => p && p.nome)].filter((n) => typeof n === 'string' && n.trim());
      const r = await ia.entenderBuscaDaRede(frase, { profissoes: base.profissoes, nomes, sinal: sinal.signal });
      const lido = lidoDaFrase(frase, base.profissoes);
      const lidoAntes = textoDaBuscaPelaBarra(lido, base.profissoes);
      if (!r.ok || sinal.signal.aborted || !entrada || entrada.value !== lidoAntes) return;
      // O estado escrito por extenso que as regras leram fica quando a IA não devolve nenhum.
      // Sem profissão da lista na resposta (uma profissão escrita, como "restaurador de vitrais"), ficam as palavras que
      // as regras leram.
      filtro.texto = textoDaBuscaPelaBarra({ ids: r.ids, ufs: r.ufs.length ? r.ufs : lido.ufs, restoEscrito: lido.restoEscrito }, base.profissoes);
      entrada.value = filtro.texto;
      mostrarLeitura(LINHA_DA_IA);
      await redesenhar();
    }).catch((erro) => console.error('Não deu para a IA ler a busca:', erro));
  }
  if (entrada) {
    entrada.addEventListener('input', () => {
      mostrarLeitura('');
      clearTimeout(espera);
      espera = setTimeout(() => {
        filtro.texto = entrada.value.replace(/\s+/g, ' ').trim().slice(0, 120);
        redesenhar().catch((erro) => console.error('Não deu para buscar agora:', erro));
      }, ESPERA_AO_DIGITAR_MS);
    });
  }
  ctx.aoSair(() => clearTimeout(espera));

  const escolherDaLista = async (titulo, opcoes) => escolher({ titulo, opcoes: [{ valor: QUALQUER, rotulo: 'Qualquer' }, ...opcoes] });

  ctx.acoes({
    buscar: async (form) => {
      clearTimeout(espera);
      filtro.texto = String(form.elements.texto ? form.elements.texto.value : '').replace(/\s+/g, ' ').trim().slice(0, 120);
      await redesenhar();
    },
    'chip-profissao': async () => {
      // A lista grande tem profissões de qualquer serviço: a escolha mostra as da obra e as que algum cadastro tem.
      const comCadastro = new Set((await rede.cadastrosDaRede(proprios)).flatMap((c) => (Array.isArray(c.profissoes) ? c.profissoes : [])));
      const opcoes = base.profissoes.filter((p) => p.obra !== false || comCadastro.has(p.id) || p.id === filtro.profissao)
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        .map((p) => ({ valor: p.id, rotulo: p.nome, sub: p.grupo }));
      const v = await escolherDaLista('Profissão', opcoes);
      if (v === null) return;
      filtro.profissao = v === QUALQUER ? '' : v;
      await redesenhar();
    },
    'chip-lugar': async () => {
      const todos = await rede.cadastrosDaRede(proprios);
      const comCadastro = new Set(todos.map((p) => p.uf).filter(Boolean));
      const uf = await escolherDaLista('Estado', ESTADOS.filter((e) => comCadastro.has(e.uf)).map((e) => ({ valor: e.uf, rotulo: e.nome, sub: e.uf })));
      if (uf === null) return;
      if (uf === QUALQUER) {
        filtro.uf = '';
        filtro.cidade = '';
        await redesenhar();
        return;
      }
      const cidades = [...new Set(todos.filter((p) => p.uf === uf).flatMap((p) => (Array.isArray(p.cidades) ? p.cidades : [])).filter((c) => typeof c === 'string' && c.trim()))]
        .sort((a, b) => a.localeCompare(b, 'pt-BR'));
      let cidade = '';
      if (cidades.length > 1) {
        const v = await escolher({ titulo: 'Cidade', opcoes: [{ valor: QUALQUER, rotulo: `Todas de ${nomeDoEstado(uf)}` }, ...cidades.map((c) => ({ valor: c, rotulo: c }))] });
        if (v === null) return;
        cidade = v === QUALQUER ? '' : v;
      }
      filtro.uf = uf;
      filtro.cidade = cidade;
      await redesenhar();
    },
    'chip-online': async () => {
      filtro.online = !filtro.online;
      await redesenhar();
    },
    'chip-forma': async () => {
      const v = await escolherDaLista('Forma de cobrar', (base.config.formasDeCobrar || []).map((x) => ({ valor: x.id, rotulo: x.nome, sub: x.unidade })));
      if (v === null) return;
      filtro.forma = v === QUALQUER ? '' : v;
      await redesenhar();
    },
    'chip-jeito': async () => {
      const v = await escolherDaLista('Jeito de trabalhar', jeitosDaRede(base.config).map((x) => ({ valor: x.id, rotulo: x.nome })));
      if (v === null) return;
      filtro.jeito = v === QUALQUER ? '' : v;
      await redesenhar();
    },
    'limpar-busca': async () => {
      limparBusca();
      mostrarLeitura('');
      if (entrada) entrada.value = '';
      await redesenhar();
    },
  });
  return undefined;
}
