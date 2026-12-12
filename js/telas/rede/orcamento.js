// Pedir orçamento a um profissional da rede e "Meus pedidos de orçamento" (Marco 6, lado do cliente).
// Formulário curto: o que precisa (com microfone); a obra atual com "Obra: <nome>" e "Trocar"; o que vai junto
// (medidas e tipo da obra) SÓ se a pessoa marcar; fotos opcionais. Nenhum preço da obra vai junto. Pedir é grátis
// (o custo vem de dados/rede.json, pedidoDeOrcamento.custo). A resposta do profissional de exemplo chega por "simular
// resposta" (selo de simulação), com valor e prazo.
//
// Pedido (coleção 'pedidosDeOrcamento', no aparelho e no backup; NÃO vai na sincronização):
//   { id, profissional (id do cadastro), profissionalNome, cliente (id da conta), clienteNome, texto, obra: id|null,
//     obraNome, medidas: {area?, <campo>: número}|null, tipo: {tipo, nome, padrao}|null, fotos: [id do arquivo],
//     trabalho: {id, titulo}|null, situacao: 'novo'|'respondido', resposta: {texto, valorMin, valorMax, forma,
//     prazoDias, quando, simulado: true}|null, enviadoEm (instante), recebidoEm ('AAAA-MM-DD'), simulado: true }
//   Os campos do lado do profissional (js/telas/profissional/regras.js, pedidosDeExemplo e lerResposta) são os mesmos:
//   profissional, cliente, clienteNome, texto, recebidoEm, situacao 'novo' e resposta {texto, valorMin, valorMax, prazoDias}.
//   resposta.forma (id de dados/rede.json, formasDeCobrar) só vem na resposta de exemplo: o valor é o preço do cadastro
//   por aquela forma (por diária, por m²…) e aparece com a unidade. Sem forma (resposta escrita pelo profissional), o
//   valor é do serviço.

import * as bases from '../../bases.js';
import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import { nomeDoPadrao } from '../../nucleo/calculadora.js';
import { textoDaCobranca } from '../../nucleo/profissionais.js';
import { html, botao, nota, selo, vazio, aviso, secao, campo, escolherArquivo, reduzirImagem, dataCurta } from '../../ui.js';
import { campoComVoz } from '../voz.js';
import { obraAtual, escolherObra } from '../inicio/obra-atual.js';
import { trabalhosDe } from './perfil.js';
import {
  COLECOES, ROTA_DA_BUSCA, ROTA_DOS_PEDIDOS, garantirEstilo, lerBase, lerCadastro, publico, rotaDoPerfil, reaisCurtos,
  linhaDeSimulacao, nomeDaProfissao,
} from './comum.js';
import { diasEntre, ehDia } from '../../nucleo/datas.js';

/** Sem resposta há tantos dias, o pedido oferece pedir a outro profissional (pesquisa com usuários, rodada 2). */
export const DIAS_SEM_RESPOSTA = 3;

const MAXIMO_DO_TEXTO = 1000;
const MAXIMO_DE_FOTOS = 5;
const PRAZO_DE_EXEMPLO_DIAS = 7;

/** Só os números das medidas da obra (nada de valor, nada de texto). */
export function medidasDaObra(obra) {
  const medidas = {};
  if (obra && Number.isFinite(obra.area) && obra.area > 0) medidas.area = obra.area;
  const p = obra && obra.parametros && typeof obra.parametros === 'object' ? obra.parametros : {};
  for (const [campoDaObra, valor] of Object.entries(p).slice(0, 40)) {
    if (/^[a-zA-Z]{1,40}$/.test(campoDaObra) && typeof valor === 'number' && Number.isFinite(valor) && valor > 0 && !/preco|valor|custo|total/i.test(campoDaObra)) {
      medidas[campoDaObra] = valor;
    }
  }
  return Object.keys(medidas).length ? medidas : null;
}

function textoDasMedidas(medidas) {
  if (!medidas) return '';
  const partes = [];
  if (Number.isFinite(medidas.area)) partes.push(`${String(medidas.area).replace('.', ',')} m²`);
  const outras = Object.keys(medidas).filter((k) => k !== 'area').length;
  if (outras) partes.push(outras === 1 ? '1 medida' : `${outras} medidas`);
  return partes.join(' e ');
}

/** 'profissional-<id>-orcamento' e 'profissional-<id>-orcamento-<trabalho>' */
export async function renderPedirOrcamento(ctx, id, trabalhoId = null) {
  garantirEstilo();
  const [base, cadastro] = await Promise.all([lerBase(), lerCadastro(id)]);
  if (!cadastro) {
    return vazio({ icone: 'pessoa', titulo: 'Profissional não encontrado', texto: 'O cadastro pode ter saído da rede.', acoes: botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}` }) });
  }
  const perfil = publico(cadastro);
  const trabalho = trabalhoId ? (await trabalhosDe(cadastro)).find((t) => t.id === trabalhoId) || null : null;
  const custo = base.config.pedidoDeOrcamento && Number.isInteger(base.config.pedidoDeOrcamento.custo) ? base.config.pedidoDeOrcamento.custo : 0;
  let { atual, todas } = await obraAtual();
  let abertas = todas.filter((t) => t.obra.situacao !== 'fechada');
  let obra = atual && atual.obra.situacao !== 'fechada' ? atual.obra : (abertas[0] ? abertas[0].obra : null);
  const tipos = new Map((await bases.modelos().catch(() => [])).map((m) => [m.tipo, m.nome]));
  const fotos = []; // { blob, endereco }
  ctx.aoSair(() => {
    for (const f of fotos) URL.revokeObjectURL(f.endereco);
  });

  const linhaDaObra = () => (obra
    ? html`<div class="obra-do-destino lado entre" data-obra-do-pedido="${obra.id}">
        <p class="obra-do-destino-nome"><span class="mudo">Obra:</span> <strong>${obra.nome || 'Obra sem nome'}</strong></p>
        ${abertas.length > 1 ? botao({ rotulo: 'Trocar', acao: 'trocar-obra', tipo: 'texto' }) : ''}
      </div>`
    : html`<p class="mudo" data-obra-do-pedido="">Sem obra no app: o pedido vai só com o texto e as fotos.</p>`);

  const juntoHtml = () => {
    if (!obra) return '';
    const medidas = medidasDaObra(obra);
    return html`<fieldset class="pilha-p rede-junto">
      <legend class="campo-rotulo">Mandar junto (se quiser)</legend>
      ${medidas ? campo({ tipo: 'checkbox', nome: 'medidas', rotulo: `As medidas da obra (${textoDasMedidas(medidas)})` }) : ''}
      ${obra.tipo ? campo({ tipo: 'checkbox', nome: 'tipo', rotulo: `O tipo da obra (${tipos.get(obra.tipo) || obra.tipo}, padrão ${nomeDoPadrao(obra.padrao).toLowerCase()})` }) : ''}
      <p class="campo-dica">Nada de preço da obra vai junto.</p>
    </fieldset>`;
  };

  const fotosHtml = () => html`<div class="rede-miniaturas" data-fotos-do-pedido="${fotos.length}">
    ${fotos.map((f, i) => html`<button class="rede-miniatura" type="button" data-acao="tirar-foto" data-indice="${i}" aria-label="Tirar a foto ${i + 1}"><img alt="Foto ${i + 1} do pedido" data-foto-do-pedido="${i}"></button>`)}
  </div>`;

  ctx.mostrar(html`<div class="pilha rede" data-pedir-orcamento="${perfil.id}">
    <p>Para <strong>${perfil.nome || 'o profissional'}</strong></p>
    ${perfil.exemplo ? linhaDeSimulacao('Cadastro de exemplo: o pedido fica neste aparelho e a resposta é simulada.') : ''}
    ${trabalho ? nota({ tipo: 'info', texto: `Sobre o trabalho "${trabalho.titulo}": quero uma igual.` }) : ''}
    <form class="pilha" data-acao="mandar-pedido" novalidate>
      ${campoComVoz({ tipo: 'textarea', nome: 'texto', rotulo: 'O que você precisa?', linhas: 4, maximo: MAXIMO_DO_TEXTO, valor: trabalho ? `Quero um trabalho igual a "${trabalho.titulo}".` : '' })}
      <p class="campo-erro" data-erro-do-texto role="alert" hidden>Escreva o que você precisa.</p>
      <div data-parte="obra">${linhaDaObra()}</div>
      <div data-parte="junto">${juntoHtml()}</div>
      <div class="pilha-p">
        <p class="campo-rotulo">Fotos (se quiser, até ${MAXIMO_DE_FOTOS})</p>
        <div data-parte="fotos">${fotosHtml()}</div>
        ${botao({ rotulo: 'Pôr foto', acao: 'por-foto', icone: 'camera', tipo: 'secundario' })}
      </div>
      <p class="mudo pequeno" data-custo-do-pedido="${custo}">${custo ? `Pedir custa ${custo} Tijolos do app.` : 'Pedir orçamento é grátis.'}</p>
      ${botao({ rotulo: 'Mandar pedido', envia: true, icone: 'enviar', largo: true })}
    </form>
    ${botao({ rotulo: 'Voltar para o perfil', href: `#${rotaDoPerfil(perfil.id)}`, tipo: 'texto', largo: true })}
  </div>`);

  const pegar = (s) => ctx.raiz.querySelector(s);
  const desenharFotos = () => {
    const caixa = pegar('[data-parte="fotos"]');
    if (!caixa) return;
    caixa.innerHTML = fotosHtml().toString();
    for (const img of caixa.querySelectorAll('img[data-foto-do-pedido]')) img.src = fotos[Number(img.dataset.fotoDoPedido)].endereco;
  };

  ctx.acoes({
    'trocar-obra': async () => {
      const escolhida = await escolherObra({ todas: abertas, atualId: obra ? obra.id : null, novaObra: false });
      if (!escolhida || escolhida === 'nova-obra') return;
      ({ atual, todas } = await obraAtual());
      abertas = todas.filter((t) => t.obra.situacao !== 'fechada');
      obra = (abertas.find((t) => t.obra.id === escolhida) || {}).obra || obra;
      const parteObra = pegar('[data-parte="obra"]');
      if (parteObra) parteObra.innerHTML = linhaDaObra().toString();
      const parteJunto = pegar('[data-parte="junto"]');
      if (parteJunto) parteJunto.innerHTML = juntoHtml().toString();
    },
    'por-foto': async () => {
      if (fotos.length >= MAXIMO_DE_FOTOS) {
        aviso(`Até ${MAXIMO_DE_FOTOS} fotos por pedido.`, { tipo: 'erro' });
        return;
      }
      const escolhidas = await escolherArquivo({ aceita: 'image/*', varios: true });
      if (!escolhidas) return;
      for (const arquivo of [].concat(escolhidas).slice(0, MAXIMO_DE_FOTOS - fotos.length)) {
        const blob = await reduzirImagem(arquivo);
        fotos.push({ blob, endereco: URL.createObjectURL(blob) });
      }
      desenharFotos();
    },
    'tirar-foto': (el) => {
      const i = Number(el.dataset.indice);
      const [saiu] = fotos.splice(i, 1);
      if (saiu) URL.revokeObjectURL(saiu.endereco);
      desenharFotos();
    },
    'mandar-pedido': async (form, _evento, valores) => {
      const texto = String(valores.texto || '').trim().slice(0, MAXIMO_DO_TEXTO);
      const erro = form.querySelector('[data-erro-do-texto]');
      if (!texto) {
        if (erro) erro.hidden = false;
        if (form.elements.texto) form.elements.texto.focus();
        return;
      }
      if (erro) erro.hidden = true;
      const conta = await sessao.contaAtiva();
      if (!conta) {
        aviso('Entre no app para pedir orçamento.', { tipo: 'erro' });
        return;
      }
      const idsDasFotos = [];
      for (const f of fotos) idsDasFotos.push(await dados.gravarArquivo(f.blob, { nome: 'foto do pedido de orçamento' }));
      const pedido = {
        id: dados.novoId(),
        profissional: cadastro.id,
        profissionalNome: String(perfil.nome || ''),
        // A profissão de quem recebeu: sem resposta em 3 dias, "Pedir a outro profissional" já busca por ela.
        profissao: Array.isArray(perfil.profissoes) && perfil.profissoes[0] ? nomeDaProfissao(perfil.profissoes[0], base.profissoes) : '',
        cliente: conta.id,
        clienteNome: String(conta.nome || '').slice(0, 80),
        texto,
        obra: obra ? obra.id : null,
        obraNome: obra ? String(obra.nome || '') : '',
        medidas: obra && valores.medidas === true ? medidasDaObra(obra) : null,
        tipo: obra && valores.tipo === true && obra.tipo ? { tipo: obra.tipo, nome: tipos.get(obra.tipo) || obra.tipo, padrao: obra.padrao || null } : null,
        fotos: idsDasFotos,
        trabalho: trabalho ? { id: trabalho.id, titulo: trabalho.titulo } : null,
        situacao: 'novo',
        resposta: null,
        enviadoEm: tempo.agora(),
        recebidoEm: tempo.diaLocal(),
        simulado: true,
      };
      await dados.gravar(COLECOES.pedidos, pedido);
      aviso('Pedido mandado. A resposta aparece em "Meus pedidos de orçamento".', { tipo: 'ok' });
      ctx.ir(ROTA_DOS_PEDIDOS);
    },
  });
  return undefined;
}

// ───────────────────────── Meus pedidos de orçamento ─────────────────────────

/**
 * Formas de cobrar em que o valor é do serviço inteiro (o resto é por unidade: diária, m², ponto, visita…).
 * Decisão tomada na construção; o dono pode mudar.
 */
export const FORMAS_DO_SERVICO_INTEIRO = Object.freeze(['empreitada', 'projeto']);

/**
 * A resposta de exemplo: o valor sai da cobrança que o próprio cadastro informou (nunca da IA, nunca da obra), COM a
 * forma de cobrar (resposta.forma): "R$ 180,00 a R$ 220,00 por diária" é o preço da diária, não o do serviço. A
 * cobrança pelo serviço inteiro (empreitada ou projeto) vem antes, se o cadastro tiver; sem valor, "a combinar".
 */
export function respostaDeExemplo(cadastro, agoraInstante) {
  const cobs = (Array.isArray(cadastro && cadastro.cobrancas) ? cadastro.cobrancas : [])
    .filter((c) => c && typeof c.forma === 'string' && c.aCombinar !== true && Number.isSafeInteger(c.valorMin ?? c.valorMax));
  const c = cobs.find((x) => FORMAS_DO_SERVICO_INTEIRO.includes(x.forma)) || cobs[0] || null;
  const valorMin = c ? (c.valorMin ?? c.valorMax) : null;
  const valorMax = c ? (c.valorMax ?? c.valorMin) : null;
  const doServico = Boolean(c && FORMAS_DO_SERVICO_INTEIRO.includes(c.forma));
  return {
    valorMin,
    valorMax,
    forma: c ? c.forma : null,
    prazoDias: PRAZO_DE_EXEMPLO_DIAS,
    texto: !c ? 'Resposta de exemplo: o valor fica para combinar na visita.'
      : (doServico ? 'Resposta de exemplo, com o preço que o cadastro informa.'
        : 'Resposta de exemplo, com o preço que o cadastro informa. O total depende do tamanho do serviço.'),
    quando: agoraInstante,
    simulado: true,
  };
}

/**
 * O valor da resposta. Com `forma` (a resposta de exemplo), o preço vai com a unidade, pelo mesmo texto do perfil
 * ("R$ 180,00 a R$ 220,00 por diária (preço do cadastro)"); forma que a rede não conhece fica "a combinar" (nunca um
 * número sem unidade). Sem `forma` (a resposta escrita pelo profissional), o valor é do serviço.
 */
export function textoDoValor(r, config) {
  if (!r || !Number.isSafeInteger(r.valorMin)) return 'a combinar';
  const max = Number.isSafeInteger(r.valorMax) ? r.valorMax : r.valorMin;
  if (r.forma !== undefined && r.forma !== null) {
    const textoDaForma = textoDaCobranca({ forma: r.forma, valorMin: r.valorMin, valorMax: max }, config);
    return textoDaForma ? `${textoDaForma} (preço do cadastro)` : 'a combinar';
  }
  if (max !== r.valorMin) return `${reaisCurtos(r.valorMin)} a ${reaisCurtos(max)}`;
  return reaisCurtos(r.valorMin);
}

/** Quantos dias o pedido espera resposta (null quando já respondeu ou sem a data). */
export function diasEsperando(p, hoje) {
  if (!p || p.resposta || !ehDia(p.recebidoEm) || !ehDia(hoje)) return null;
  return diasEntre(p.recebidoEm, hoje);
}

function cartaoDoPedido(p, config, hoje) {
  const esperando = diasEsperando(p, hoje);
  const junto = [p.medidas ? 'medidas' : '', p.tipo ? 'tipo da obra' : '', p.fotos && p.fotos.length ? (p.fotos.length === 1 ? '1 foto' : `${p.fotos.length} fotos`) : ''].filter(Boolean);
  const r = p.resposta;
  return html`<li class="cartao rede-pedido" data-pedido="${p.id}" data-situacao="${p.situacao}">
    <div class="rede-cartao-topo"><span class="rede-cartao-nome">${p.profissionalNome || 'Profissional'}</span><span class="mudo pequeno">${dataCurta(p.enviadoEm)}</span></div>
    <p class="rede-pedido-texto">${p.texto}</p>
    ${p.obraNome ? html`<p class="mudo pequeno">Obra: ${p.obraNome}${junto.length ? ` · foi junto: ${junto.join(', ')}` : ''}</p>` : (junto.length ? html`<p class="mudo pequeno">Foi junto: ${junto.join(', ')}</p>` : '')}
    ${p.trabalho ? html`<p class="mudo pequeno">Sobre o trabalho "${p.trabalho.titulo}"</p>` : ''}
    ${r
      ? html`<div class="pilha-p rede-resposta" data-resposta>
          <div class="lado"><strong>Resposta</strong>${r.simulado ? selo('simulacao') : ''}</div>
          <p>Valor: <strong data-valor-da-resposta>${textoDoValor(r, config)}</strong> · Prazo: <strong data-prazo-da-resposta>${r.prazoDias === 1 ? '1 dia' : `${r.prazoDias} dias`}</strong></p>
          ${r.texto ? html`<p class="mudo pequeno">${r.texto}</p>` : ''}
        </div>`
      : html`<div class="lado entre"><span class="mudo">Esperando a resposta.</span><span class="lado">${botao({ rotulo: 'Simular resposta', acao: 'simular-resposta', tipo: 'texto', dados: { pedido: p.id } })}${selo('simulacao')}</span></div>
        ${esperando !== null && esperando >= DIAS_SEM_RESPOSTA ? html`<div class="pilha-p" data-sem-resposta="${esperando}">
          ${nota({ tipo: 'info', texto: `Faz ${esperando} dias sem resposta. Quer pedir a outro profissional?` })}
          ${botao({ rotulo: p.profissao ? `Procurar outro ${p.profissao.toLowerCase()}` : 'Procurar outro profissional', acao: 'pedir-a-outro', tipo: 'secundario', icone: 'lupaPessoa', largo: true, dados: { profissao: p.profissao || '' } })}
        </div>` : ''}`}
  </li>`;
}

/** 'pedidos-de-orcamento' */
export async function renderMeusPedidos(ctx) {
  garantirEstilo();
  ctx.observar([COLECOES.pedidos]);
  const conta = ctx.conta || (await sessao.contaAtiva());
  if (!conta) return vazio({ icone: 'pessoa', titulo: 'Entre no app para ver os seus pedidos.' });
  const [pedidos, base] = await Promise.all([
    dados.listar(COLECOES.pedidos, { onde: { cliente: conta.id } }),
    lerBase(),
  ]);
  pedidos.sort((a, b) => String(b.enviadoEm).localeCompare(String(a.enviadoEm)));
  const hoje = tempo.diaLocal();
  const cartao = (p) => cartaoDoPedido(p, base.config, hoje);
  if (!pedidos.length) {
    ctx.mostrar(html`<div class="pilha rede">${vazio({
      icone: 'documento',
      titulo: 'Você ainda não pediu orçamento.',
      acoes: botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}`, icone: 'pessoa' }),
    })}</div>`);
    return undefined;
  }
  const esperando = pedidos.filter((p) => !p.resposta);
  const respondidos = pedidos.filter((p) => p.resposta);
  ctx.mostrar(html`<div class="pilha rede" data-meus-pedidos>
    ${linhaDeSimulacao('Sem servidor, a resposta do profissional de exemplo é simulada neste aparelho.')}
    ${esperando.length ? secao('Esperando resposta', html`<ul class="rede-pedidos">${esperando.map(cartao)}</ul>`) : ''}
    ${respondidos.length ? secao('Respondidos', html`<ul class="rede-pedidos">${respondidos.map(cartao)}</ul>`) : ''}
    ${botao({ rotulo: 'Procurar profissionais', href: `#${ROTA_DA_BUSCA}`, icone: 'pessoa', tipo: 'secundario', largo: true })}
  </div>`);
  ctx.acoes({
    'pedir-a-outro': async (el) => {
      const busca = await import('./busca.js');
      busca.buscarPor(el.dataset.profissao || '');
      ctx.ir(ROTA_DA_BUSCA);
    },
    'simular-resposta': async (el) => {
      const id = el.dataset.pedido;
      const pedido = pedidos.find((p) => p.id === id);
      if (!pedido) return;
      const cadastro = await lerCadastro(pedido.profissional);
      const resposta = respostaDeExemplo(cadastro, tempo.agora());
      // Uma resposta por pedido: a conferência e a gravação na mesma transação (toque duplo, outra aba).
      const g = await dados.gravarSeConferir(
        { colecao: COLECOES.pedidos, onde: { id } },
        (docs) => docs.length === 1 && !docs[0].resposta,
        [{ colecao: COLECOES.pedidos, doc: { ...pedido, situacao: 'respondido', resposta } }],
      );
      if (g.gravou) aviso('Resposta simulada recebida.', { tipo: 'ok' });
    },
  });
  return undefined;
}
