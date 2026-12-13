// Cotações: a lista, a cotação (lojas, mensagens prontas, envio com o custo de cada botão, aviso de 2 horas,
// propostas e o resumo com o menor preço) e o registro da proposta de uma loja, à mão ou simulado.

import { figuraDoMaterial } from '../../figura-do-material.js';
import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as bases from '../../bases.js';
import * as permissoes from '../../permissoes.js';
import * as whatsapp from '../../whatsapp.js';
import * as mensageria from '../../servicos/mensageria.js';
import {
  html, botao, campo, cartao, lista, nota, secao, etiqueta, selo, aviso, copiar, dinheiro, lerDinheiro, celular, vazio,
  dataHora, data as dataNaTela, numero, tijolosComIcone, linhaValor,
} from '../../ui.js';
import { vale, porId } from '../../nucleo/modelo.js';
import { lerQuantidade, formatarReais } from '../../nucleo/dinheiro.js';
import { horasEntre } from '../../nucleo/datas.js';
import {
  resumoDaCotacao, cotacaoSemResposta, origemDaOferta, aceitaProposta, cotacaoAposResposta, proximoNumeroDeCotacao,
  HORAS_SEM_RESPOSTA,
} from '../../nucleo/pedidos.js';
import { precoDoItem } from '../../nucleo/orcamento.js';
import {
  rota, lerDaObra, lerDaMesmaObra, exigir, podeCotar, lojasConhecidas, lojasPorId, lojasDaCasa, credenciadasNoRaio, etiquetaDaCotacao,
  resumoDasLinhas, textoDaLinha, naoAchado, semAcesso, abasDeCompras, limpo,
} from './comum.js';
import {
  textoDaCotacao, dadosQueNaoSaem, linkParaLoja, numeroInicialDaCotacao, lojaTemWhatsApp, simulavel, abrirNoWhatsApp, simularResposta, guardarMensagemDeSaida,
  devolverCotacoesSemResposta, fotosDaCotacao, mandarComAsFotos, LOJAS_PELO_APP, HORAS_PARA_DEVOLVER,
} from './envio.js';
import { fotosParaTela, miniaturas, acaoVerFoto, mandarComFotos, salvarAsFotos } from './fotos-do-pedido.js';
import { campoComVoz } from '../voz.js';
import { podeAnexarCotacao } from './anexada.js';
import { ladoComDuvida } from '../duvida.js';

const SEM_ACESSO = 'Quem envia a cotação e vê as propostas é quem compra na obra.';

/**
 * O custo de cada botão de envio, para mostrar antes do toque: "pelo seu WhatsApp: 5 Tijolos do app",
 * "pelo app: 30 Tijolos do app"; com plano, "incluído no plano" e o uso no ciclo ("1 de 5 usadas · renova em 24/01").
 * Os números vêm da tabela (dados/tijolos.json) e da porta (permissoes): esta tela não tem número próprio.
 */
export async function custosDoEnvio(ctx) {
  const tabela = await permissoes.tabelaDeTijolos().catch(() => null);
  const linha = (acao, rotulo) => {
    const d = ctx.permissao(acao);
    const cheio = Math.max(0, Math.round(Number(tabela && tabela.acoes && tabela.acoes[acao] && tabela.acoes[acao].custo) || 0));
    const uso = d.usoDoPlano && d.usoDoPlano.texto ? d.usoDoPlano.texto : '';
    if (d.ok && d.custo === 0 && cheio > 0) return { acao, n: 0, texto: `${rotulo}: incluído no plano`, uso };
    const n = d.custo || cheio;
    const quantos = n === 1 ? '1 Tijolo do app' : `${numero(n, 0)} Tijolos do app`;
    if (d.motivo === 'primeira-compra') return { acao, n, texto: `${rotulo}: ${quantos}, depois da primeira compra`, uso: '' };
    return { acao, n, texto: `${rotulo}: ${quantos}`, uso: d.limite ? uso : '' };
  };
  return [linha('cotacaoWhatsApp', 'pelo seu WhatsApp'), linha('cotacao', 'pelo app')];
}

export function blocoDeCustos(custos) {
  return html`<div class="compras-custos pilha-p" data-custos>
    ${custos.map((c) => html`<p class="compras-custo" data-custo="${c.acao}">${tijolosComIcone(c.n, c.texto)}${c.uso ? html` <span class="mudo pequeno" data-uso>${c.uso}</span>` : ''}</p>`)}
    <p class="mudo pequeno">O primeiro toque em "Abrir no WhatsApp" ou em "Simular resposta" envia a cotação e debita uma vez só, pelo botão tocado. Pelo app, vai para até ${LOJAS_PELO_APP} lojas e, sem resposta em ${HORAS_PARA_DEVOLVER} horas, os Tijolos do app voltam (até 2 vezes por ciclo).</p>
  </div>`;
}

// ───────────────────────── lista das cotações ─────────────────────────

async function renderCotacoes(ctx) {
  ctx.observar(['cotacoes', 'propostas']);
  if (!podeCotar(ctx)) return semAcesso(ctx, SEM_ACESSO);
  await devolverCotacoesSemResposta(ctx.obraId);
  const [d, lojas] = await Promise.all([lerDaObra(ctx.obraId, ['cotacoes', 'propostas']), lojasConhecidas(ctx.obra)]);
  const instante = tempo.agora();
  const cotacoes = d.cotacoes.filter(vale).sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0));
  const linhas = cotacoes.map((c) => {
    const resumo = resumoDaCotacao(c, d.propostas, lojas);
    const selos = [etiquetaDaCotacao(c.situacao)];
    if (cotacaoSemResposta(c, d.propostas, instante)) selos.push(etiqueta('sem resposta', 'alerta'));
    if (c.situacao === 'pronta' && !(c.lojas || []).length) selos.push(etiqueta('sem loja', 'alerta'));
    const partes = [resumoDasLinhas(c.itens)];
    if (resumo.respostas) partes.push(resumo.respostas === 1 ? '1 proposta' : `${resumo.respostas} propostas`);
    return {
      titulo: `Cotação nº ${c.numero}`,
      sub: partes.join(' · '),
      selos,
      // Valor de proposta simulada leva o selo "simulação" em todo lugar onde aparece (spec 6.2, critério 18).
      lado: resumo.menor && ctx.pode('verPrecos') ? html`<span class="dinheiro">${dinheiro(resumo.menor.total)}</span>${resumo.menor.simulado ? html` ${selo('simulacao')}` : ''}` : '',
      href: `#${rota(ctx, 'cotacao', c.id)}`,
    };
  });
  return html`<div class="pilha compras" data-cotacoes>
    ${abasDeCompras(ctx, 'cotacoes')}
    <div class="acoes-lado">${botao({ rotulo: 'Mensagens', href: `#${rota(ctx, 'mensagens')}`, icone: 'mensagem', tipo: 'secundario' })}${podeAnexarCotacao(ctx) ? botao({ rotulo: 'Cotação do fornecedor', href: `#${rota(ctx, 'anexar', 'cotacao')}`, icone: 'notaComClipe', tipo: 'secundario', dados: { 'entrada-cotacao-anexada': 'cotacoes' } }) : ''}</div>
    ${linhas.length ? lista(linhas) : vazio({ icone: 'caminhao', titulo: 'Nenhuma cotação ainda', texto: 'Ela nasce do pedido de material: peça, e o app monta a cotação para as lojas.', pequeno: true, acoes: ctx.pode('pedirMaterial') ? botao({ rotulo: 'Pedir material', href: `#${rota(ctx, 'pedir')}`, tipo: 'secundario', icone: 'sacoDeCimento' }) : botao({ rotulo: 'Voltar para Compras', href: `#${rota(ctx, 'compras')}`, tipo: 'secundario', icone: 'caminhao' }) })}
  </div>`;
}

// ───────────────────────── a cotação ─────────────────────────

function cartaoDaOferta(ctx, oferta, menor, cotacao, proposta) {
  const ehMenor = menor && menor.proposta === oferta.proposta;
  const selos = [];
  if (ehMenor) selos.push(etiqueta('menor preço', 'ok'));
  if (oferta.parcial) selos.push(etiqueta('parcial', 'alerta'));
  if (oferta.simulado) selos.push(selo('simulacao'));
  const linhas = cotacao.itens || [];
  return html`<div data-oferta="${oferta.proposta}" data-menor="${ehMenor ? 'sim' : 'nao'}">${cartao({
    titulo: oferta.lojaNome || 'Loja',
    sub: oferta.origem,
    selos,
    destaque: ehMenor,
    conteudo: html`${linhaValor('Total', html`<span class="dinheiro" data-total>${dinheiro(oferta.total)}</span>`)}
      ${linhaValor('Frete', dinheiro(oferta.frete))}
      ${linhaValor('Prazo', oferta.prazoDias === null ? 'não informado' : (oferta.prazoDias === 1 ? '1 dia' : `${numero(oferta.prazoDias, 0)} dias`))}
      <ul class="compras-linhas">${oferta.itens.map((i) => html`<li class="compras-linha">${figuraDoMaterial(linhas[i.indice])}<span class="cresce">${textoDaLinha(linhas[i.indice])}</span><span class="dinheiro">${dinheiro(i.preco)} cada</span></li>`)}</ul>
      ${proposta && proposta.respostaColada ? html`<details class="compras-mensagem-loja" data-resposta-colada><summary>Resposta da loja</summary><p class="compras-mensagem">${proposta.respostaColada}</p></details>` : ''}`,
    rodape: ctx.pode('registrarCompra') && !['cancelada'].includes(cotacao.situacao)
      ? botao({ rotulo: 'Comprei', href: `#${rota(ctx, 'comprei', oferta.proposta)}`, icone: 'caminhao', largo: true, tipo: ehMenor ? 'primario' : 'secundario' })
      : '',
  })}</div>`;
}

function estadoDaLoja(loja, mensagens, propostas) {
  if (propostas.some((p) => p.loja === loja.id)) return etiqueta('respondeu', 'ok');
  const saida = mensagens.find((m) => m.sentido === 'saida' && m.para === loja.nome);
  if (saida && saida.situacao !== 'a-enviar') return etiqueta('mensagem enviada', 'neutro');
  return etiqueta('a enviar', 'alerta');
}

async function renderCotacao(ctx, _obra, cotacaoId) {
  ctx.observar(['cotacoes', 'propostas', 'compras', 'pedidos', 'mensagens', 'fornecedores']);
  if (!podeCotar(ctx)) return semAcesso(ctx, SEM_ACESSO);
  await devolverCotacoesSemResposta(ctx.obraId);
  const cotacao = await lerDaMesmaObra('cotacoes', cotacaoId, ctx.obraId);
  if (!cotacao) return naoAchado(ctx, 'Cotação não encontrada');
  ctx.titulo(`Cotação nº ${cotacao.numero}`);
  const [d, lojas, aguardando, mensagens, custos] = await Promise.all([
    lerDaObra(ctx.obraId, ['pedidos', 'propostas', 'compras']),
    lojasConhecidas(ctx.obra),
    permissoes.aguardandoTitular(ctx.obraId).catch(() => []),
    mensageria.listar(ctx.obraId, { cotacao: cotacao.id }),
    custosDoEnvio(ctx),
  ]);
  const porLoja = lojasPorId(lojas);
  const pedidos = d.pedidos.filter((p) => vale(p) && (cotacao.pedidos || []).includes(p.id));
  const propostas = d.propostas.filter((p) => vale(p) && p.cotacao === cotacao.id);
  const compras = d.compras.filter((c) => vale(c) && c.cotacao === cotacao.id);
  // Fotos dos pedidos: com o aparelho que manda arquivo junto, "Mandar com as fotos"; sem, a mensagem avisa a loja
  // que tem foto e o app oferece salvar as fotos.
  const comFoto = await fotosDaCotacao(cotacao, d.pedidos);
  const naTela = comFoto.ids.length ? await fotosParaTela(comFoto.ids) : { fotos: [], faltam: 0 };
  const texto = await textoDaCotacao(cotacao, ctx.obra, d.pedidos, undefined, { avisoDeFoto: comFoto.avisoDeFoto });
  const instante = tempo.agora();
  const aberta = ['pronta', 'enviada', 'respondida'].includes(cotacao.situacao);
  const enviada = cotacao.situacao === 'enviada' || cotacao.situacao === 'respondida';
  const daCotacao = (cotacao.lojas || []).map((id) => porLoja.get(id) || { id, nome: 'Loja que saiu da lista', origem: 'titular' });
  // Links prontos: depois do envio, o toque abre o WhatsApp na hora (sem esperar o banco), como o navegador pede.
  const links = new Map();
  // Loja com WhatsApp cujo link o app recusou montar (a mensagem levaria CPF, Pix ou documento; número que não serve):
  // a tela explica por que o botão não está lá.
  const recusados = new Map();
  const sensiveis = await dadosQueNaoSaem(ctx.obra);
  for (const loja of daCotacao) {
    if (!lojaTemWhatsApp(loja)) continue;
    const r = await linkParaLoja(loja, texto, ctx.obra, sensiveis);
    if (r.ok) links.set(loja.id, r.link);
    else recusados.set(loja.id, r.motivo);
  }
  const resumo = resumoDaCotacao(cotacao, propostas, lojas);
  const semResposta = cotacaoSemResposta(cotacao, propostas, instante);
  const esperando = cotacao.situacao === 'pronta' && aguardando.some((h) => h.alvo === `cotacoes/${cotacao.id}`);
  const podeAcrescentar = cotacao.situacao === 'pronta' || (enviada && (cotacao.enviadaPor !== 'app' || (cotacao.lojas || []).length < LOJAS_PELO_APP));
  const foraDaCotacao = lojas.filter((l) => vale(l) && !(cotacao.lojas || []).includes(l.id));
  // Lojas credenciadas em "perguntar": a pergunta aparece na hora de enviar (cotação pronta), uma vez por cotação.
  let credenciadasPerto = [];
  if (cotacao.situacao === 'pronta' && ctx.obra.lojasCredenciadas === 'perguntar' && !cotacao.credenciadas) {
    const contextoDePreco = await bases.contextoDaObra(ctx.obra).catch(() => null);
    credenciadasPerto = credenciadasNoRaio(cotacao.itens, lojas, ctx.obra, contextoDePreco).filter((l) => !(cotacao.lojas || []).includes(l.id));
  }

  const atualDoBanco = async () => {
    const c = await dados.ler('cotacoes', cotacao.id);
    return c && vale(c) ? c : null;
  };

  ctx.acoes({
    'abrir-whatsapp': (el) => {
      const lojaId = el.dataset.loja;
      const link = links.get(lojaId);
      // Já enviada: abre na hora (o débito já foi feito) e só depois anota a mensagem.
      if (cotacao.situacao !== 'pronta' && link) {
        whatsapp.abrir(link);
        return guardarMensagemDeSaida(cotacao, porLoja.get(lojaId), texto);
      }
      return abrirNoWhatsApp(ctx, cotacao.id, lojaId);
    },
    'mandar-com-fotos': (el) => {
      const lojaId = el.dataset.loja;
      // Já enviada: a folha de compartilhar abre direto do toque (o débito já foi feito) e só depois anota a mensagem.
      if (cotacao.situacao !== 'pronta' && links.has(lojaId)) {
        const indo = mandarComFotos({ texto, arquivos: comFoto.arquivos, titulo: `Cotação nº ${cotacao.numero}` });
        return indo.then((como) => {
          if (como === 'falhou') aviso('Este aparelho não mandou as fotos agora. Tente de novo ou salve as fotos.', { tipo: 'erro' });
          return guardarMensagemDeSaida(cotacao, porLoja.get(lojaId), texto);
        });
      }
      return mandarComAsFotos(ctx, cotacao.id, lojaId, { texto, arquivos: comFoto.arquivos });
    },
    'salvar-fotos': () => salvarAsFotos(naTela.fotos.map((f) => f.id), `cotacao-${cotacao.numero}-foto`),
    'ver-foto': acaoVerFoto(naTela.fotos),
    'simular-resposta': (el) => simularResposta(ctx, cotacao.id, el.dataset.loja),
    'registrar-resposta': (el) => ctx.ir(rota(ctx, 'resposta', cotacao.id, el.dataset.loja)),
    'copiar-mensagem': async () => {
      aviso((await copiar(texto)) ? 'Mensagem copiada.' : 'Não deu para copiar. Selecione o texto e copie.', { tipo: 'info' });
    },
    'tirar-loja': async (el) => {
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      const atual = await atualDoBanco();
      if (!atual || atual.situacao !== 'pronta') {
        aviso('A cotação já foi enviada: a loja continua nela.', { tipo: 'erro' });
        return;
      }
      await dados.alterar('cotacoes', atual.id, { lojas: (atual.lojas || []).filter((id) => id !== el.dataset.loja) });
    },
    'por-loja': async (form, evento, valores) => {
      const lojaId = valores.loja;
      if (!lojaId) return;
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      const atual = await atualDoBanco();
      if (!atual) return;
      const lista = atual.lojas || [];
      if (lista.includes(lojaId)) return;
      const pode = atual.situacao === 'pronta' || ((atual.situacao === 'enviada' || atual.situacao === 'respondida')
        && (atual.enviadaPor !== 'app' || lista.length < LOJAS_PELO_APP));
      if (!pode) {
        aviso(atual.enviadaPor === 'app' ? `Pelo app, a cotação vai para até ${LOJAS_PELO_APP} lojas. Para outra loja, faça uma cotação nova.` : 'Esta cotação já terminou.', { tipo: 'erro' });
        return;
      }
      await dados.alterar('cotacoes', atual.id, { lojas: [...lista, lojaId] });
      await sessao.registrar(ctx.obraId, 'pôs loja na cotação', `cotacoes/${atual.id}`);
    },
    'credenciadas-sim': async () => {
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      const atual = await atualDoBanco();
      if (!atual || atual.situacao !== 'pronta') return;
      await dados.alterar('cotacoes', atual.id, { credenciadas: 'sim', lojas: [...new Set([...(atual.lojas || []), ...credenciadasPerto.map((l) => l.id)])] });
    },
    'credenciadas-nao': async () => {
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      await dados.alterar('cotacoes', cotacao.id, { credenciadas: 'nao' });
    },
    'cotacao-nova': async () => {
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      const [todas, numeroInicial] = await Promise.all([dados.listar('cotacoes', { obra: ctx.obraId }), numeroInicialDaCotacao(ctx.obra)]);
      const nova = await dados.gravar('cotacoes', {
        obra: ctx.obraId,
        numero: proximoNumeroDeCotacao(todas, numeroInicial),
        pedidos: [...(cotacao.pedidos || [])],
        itens: (cotacao.itens || []).map((l) => ({ ...l })),
        lojas: [],
        situacao: 'pronta',
        enviadaEm: null,
        deCotacao: cotacao.id,
      });
      await sessao.registrar(ctx.obraId, 'fez cotação nova para outra loja', `cotacoes/${nova.id}`);
      aviso(`Cotação nº ${nova.numero} pronta. Escolha a loja.`, { tipo: 'ok' });
      ctx.ir(rota(ctx, 'cotacao', nova.id));
    },
  });

  const blocoDaLoja = (loja) => {
    const temZap = links.has(loja.id);
    const botoes = [];
    if (aberta && temZap) botoes.push(botao({ rotulo: 'Abrir no WhatsApp', acao: 'abrir-whatsapp', dados: { loja: loja.id }, icone: 'enviar' }));
    if (aberta && temZap && comFoto.comFotos) botoes.push(botao({ rotulo: 'Mandar com as fotos', acao: 'mandar-com-fotos', dados: { loja: loja.id }, icone: 'camera', tipo: 'secundario' }));
    if (aberta && simulavel(cotacao, loja)) botoes.push(botao({ rotulo: 'Simular resposta', acao: 'simular-resposta', dados: { loja: loja.id }, tipo: 'secundario' }));
    if (aceitaProposta(cotacao)) botoes.push(botao({ rotulo: 'Registrar a resposta', acao: 'registrar-resposta', dados: { loja: loja.id }, tipo: 'secundario' }));
    if (cotacao.situacao === 'pronta') botoes.push(botao({ rotulo: 'Tirar da cotação', acao: 'tirar-loja', dados: { loja: loja.id }, tipo: 'texto' }));
    const info = [origemDaOferta(loja)];
    if (Number.isFinite(Number(loja.avaliacao)) && loja.avaliacao !== null && loja.avaliacao !== '') info.push(`avaliação ${numero(Number(loja.avaliacao), 1)}`);
    return html`<li class="compras-loja pilha-p" data-loja="${loja.id}">
      <div class="lado entre"><strong class="cresce">${loja.nome || 'Loja'}</strong>${estadoDaLoja(loja, mensagens, propostas)}</div>
      <p class="mudo pequeno">${info.join(' · ')} · ${lojaTemWhatsApp(loja) ? `WhatsApp ${celular(loja.whatsapp)}` : 'sem WhatsApp: só "simular resposta"'}</p>
      <details class="compras-mensagem-loja" data-mensagem-da-loja="${loja.id}"><summary>Mensagem para esta loja</summary><p class="compras-mensagem">${texto}</p></details>
      ${aberta && recusados.has(loja.id) ? html`<p class="mudo pequeno" data-whatsapp-recusado="${recusados.get(loja.id)}">${recusados.get(loja.id) === 'dado-sensivel'
    ? 'Sem o botão do WhatsApp: a mensagem levaria CPF, Pix ou documento, que não saem do app. Tire esse dado da cotação ou do pedido.'
    : 'Sem o botão do WhatsApp: o app não conseguiu montar o link para este número. Confira o WhatsApp da loja.'}</p>` : ''}
      ${botoes.length ? html`<div class="acoes-lado">${botoes}</div>` : ''}
    </li>`;
  };

  const envio = enviada
    ? nota({ tipo: 'info', texto: `Enviada ${cotacao.enviadaPor === 'app' ? 'pelo app' : 'pelo WhatsApp'} em ${dataHora(cotacao.enviadaEm)}${horasEntre(cotacao.enviadaEm, instante) >= 1 ? `, há ${numero(Math.floor(horasEntre(cotacao.enviadaEm, instante)), 0)} h` : ''}. Tocar de novo não custa.` })
    : '';
  const alertas = pedidos.filter((p) => p.situacao !== 'cancelado').flatMap((p) => p.alertas || []);

  return html`<div class="pilha compras" data-cotacao="${cotacao.id}" data-situacao="${cotacao.situacao}">
    ${cartao({
    titulo: `Cotação nº ${cotacao.numero}`,
    sub: `${pedidos.length === 1 ? '1 pedido' : `${pedidos.length} pedidos`}${pedidos.length ? ` · ${[...new Set(pedidos.map((p) => p.quemNome).filter(Boolean))].join(', ')}` : ''}`,
    selos: [etiquetaDaCotacao(cotacao.situacao), esperando ? etiqueta('aguardando o titular', 'alerta') : ''],
    conteudo: html`<ul class="compras-linhas">${(cotacao.itens || []).map((l) => html`<li class="compras-linha">${figuraDoMaterial(l)}<span>${textoDaLinha(l)}</span></li>`)}</ul>`,
  })}
    ${alertas.length ? html`<div class="pilha-p" data-alertas>${alertas.map((a) => nota({ tipo: 'alerta', texto: a.texto }))}</div>` : ''}
    ${comFoto.ids.length ? html`<div data-fotos-da-cotacao="${comFoto.comFotos ? 'com-fotos' : 'salvar'}">${secao(comFoto.ids.length === 1 ? 'Foto do pedido' : 'Fotos do pedido', html`<div class="pilha-p">
      ${miniaturas(naTela.fotos, { faltam: naTela.faltam })}
      ${comFoto.comFotos
    ? html`<p class="mudo pequeno">A mensagem para a loja continua a mesma. "Mandar com as fotos" abre o compartilhar do celular com a mensagem e as fotos: escolha o WhatsApp e a loja.</p>`
    : html`<p class="mudo pequeno">Este aparelho não manda a foto junto com a mensagem. A mensagem avisa a loja: "Tem foto da lista: peça para o comprador mandar." Salve as fotos para mandar depois.</p>
        ${naTela.fotos.length ? botao({ rotulo: 'Salvar as fotos', acao: 'salvar-fotos', icone: 'baixar', tipo: 'secundario', largo: true }) : ''}`}
    </div>`)}</div>` : ''}
    ${esperando ? nota({ tipo: 'alerta', titulo: 'Aguardando o titular.', texto: 'Faltam Tijolos do app na conta do titular. A cotação fica pronta até ele comprar.' }) : ''}
    ${semResposta ? html`<div data-sem-resposta>${nota({ tipo: 'alerta', titulo: `Sem resposta há mais de ${HORAS_SEM_RESPOSTA} horas.`, texto: 'Mande para outra loja: ponha a loja abaixo e toque em "Abrir no WhatsApp" ou em "Simular resposta".' })}</div>` : ''}
    ${cotacao.devolvidaEm ? html`<div data-devolvida>${nota({ tipo: 'ok', texto: Number(cotacao.devolvidos) > 0
    ? `Sem resposta em ${HORAS_PARA_DEVOLVER} horas: ${cotacao.devolvidos === 1 ? '1 Tijolo do app voltou' : `${numero(Number(cotacao.devolvidos) || 0, 0)} Tijolos do app voltaram`} para o titular.`
    // Modo servidor: o que seria devolvido já tinha vencido (a devolução é de zero; a cotação fica marcada).
    : `Sem resposta em ${HORAS_PARA_DEVOLVER} horas. Os Tijolos do app desta cotação já tinham vencido.` })}</div>` : ''}
    ${envio}
    ${credenciadasPerto.length ? cartao({
    titulo: 'Incluir lojas credenciadas?',
    sub: `${credenciadasPerto.length === 1 ? '1 loja credenciada' : `${credenciadasPerto.length} lojas credenciadas`} perto da obra (lojas de exemplo, sem telefone).`,
    rodape: html`<div class="acoes-lado">${botao({ rotulo: 'Incluir', acao: 'credenciadas-sim' })}${botao({ rotulo: 'Não incluir', acao: 'credenciadas-nao', tipo: 'secundario' })}</div>`,
  }) : ''}
    ${secao('Lojas', html`<div class="pilha">
      ${cotacao.situacao === 'pronta' ? blocoDeCustos(custos) : ''}
      ${daCotacao.length
    ? html`<ul class="compras-lojas pilha">${daCotacao.map(blocoDaLoja)}</ul>`
    : nota({ tipo: 'alerta', titulo: 'Sem loja.', texto: 'A obra não tem loja para este material. Busque um fornecedor ou cadastre a loja.' })}
      ${aberta ? html`<div class="pilha-p" data-por-loja>
        ${podeAcrescentar && foraDaCotacao.length ? html`<form data-acao="por-loja" class="pilha-p" novalidate>
          ${campo({ tipo: 'select', nome: 'loja', rotulo: enviada ? 'Mandar para outra loja' : 'Pôr outra loja', opcoes: [{ valor: '', rotulo: 'Escolha a loja' }, ...lojasDaCasa(foraDaCotacao).map((l) => ({ valor: l.id, rotulo: l.nome || 'Loja' })), ...foraDaCotacao.filter((l) => l.origem === 'credenciado').map((l) => ({ valor: l.id, rotulo: `${l.nome || 'Loja'} (credenciada, ${numero(Number(l.distanciaKm) || 0, 1)} km)` }))] })}
          ${botao({ rotulo: 'Pôr na cotação', envia: true, tipo: 'secundario', largo: true })}
        </form>` : ''}
        ${enviada ? html`<p class="mudo pequeno">${cotacao.enviadaPor === 'app' && !podeAcrescentar ? `Pelo app, a cotação já está com ${LOJAS_PELO_APP} lojas. ` : ''}${cotacao.enviadaPor === 'app' ? 'Mandar para outra loja pelo app, além das 3, é uma cotação nova.' : 'Esta cotação saiu pelo WhatsApp. Mandar pelo app para uma loja sem WhatsApp é uma cotação nova.'}</p>${botao({ rotulo: 'Fazer cotação nova para outra loja', acao: 'cotacao-nova', tipo: 'secundario', largo: true })}` : ''}
        <div class="acoes-lado">${botao({ rotulo: 'Cadastrar loja', href: `#${rota(ctx, 'nova', 'loja')}`, tipo: 'texto' })}${botao({ rotulo: 'Buscar fornecedor', href: `#${rota(ctx, 'buscar', 'loja')}`, tipo: 'texto' })}</div>
      </div>` : ''}
      ${daCotacao.length ? botao({ rotulo: 'Copiar a mensagem', acao: 'copiar-mensagem', icone: 'copiar', tipo: 'texto' }) : ''}
    </div>`, ladoComDuvida('', 'compras', { rotulo: 'a cotação e as propostas' }))}
    ${propostas.length ? secao('Propostas', html`<div class="pilha" data-resumo>
      ${resumo.menor ? html`<p class="compras-menor" data-menor-total>Menor preço: <strong class="dinheiro">${dinheiro(resumo.menor.total)}</strong> · ${resumo.menor.lojaNome || 'loja'} (${resumo.menor.origem})${resumo.menor.simulado ? html` ${selo('simulacao')}` : ''}</p>` : ''}
      ${resumo.ofertas.map((o) => cartaoDaOferta(ctx, o, resumo.menor, cotacao, propostas.find((p) => p.id === o.proposta)))}
      ${resumo.porItem.length > 1 ? html`<details class="recolhe"><summary>Menor preço de cada item</summary><div class="recolhe-corpo"><ul class="compras-linhas">${resumo.porItem.map((i) => html`<li class="compras-linha"><span class="cresce">${i.descricao || 'item'}</span><span>${i.menor ? html`<span class="dinheiro">${dinheiro(i.menor.preco)}</span> · ${i.menor.lojaNome}` : 'sem preço'}</span></li>`)}</ul></div></details>` : ''}
      ${resumo.semResposta.length ? html`<p class="mudo pequeno">Sem resposta: ${resumo.semResposta.map((id) => (porLoja.get(id) || {}).nome || 'loja').join(', ')}.</p>` : ''}
    </div>`) : (enviada ? html`<p class="mudo">Nenhuma proposta ainda. Quando a loja responder, toque em "Registrar a resposta".</p>` : '')}
    ${compras.length ? secao('Compras desta cotação', lista(compras.map((c) => ({
    titulo: c.lojaNome || 'Compra',
    sub: `${dataNaTela(c.data)} · ${resumoDasLinhas(c.itens)}`,
    lado: ctx.pode('verPrecos') ? html`<span class="dinheiro">${dinheiro(Number(c.valor) || 0)}</span>` : '',
    href: `#${rota(ctx, 'compra', c.id)}`,
  })))) : ''}
    ${ctx.pode('registrarCompra') && aberta ? botao({ rotulo: 'Comprei sem proposta registrada', href: `#${rota(ctx, 'comprei', cotacao.id)}`, tipo: 'secundario', largo: true, icone: 'caminhao' }) : ''}
  </div>`;
}

// ───────────────────────── proposta da loja ─────────────────────────

function textoDaResposta(cotacao, precos, prazoDias, frete) {
  const linhas = precos.map((p) => {
    const l = (cotacao.itens || [])[p.indice] || {};
    return `- ${l.descricao || 'item'}: ${formatarReais(p.preco)} por ${l.unidade || 'unidade'}`;
  });
  return [
    `Proposta para a cotação nº ${cotacao.numero}:`,
    ...linhas,
    `Frete: ${formatarReais(frete)}`,
    `Prazo: ${prazoDias === null ? 'a combinar' : `${prazoDias} ${prazoDias === 1 ? 'dia' : 'dias'}`}`,
  ].join('\n');
}

function valorEmTexto(centavos) {
  if (typeof centavos !== 'number' || !Number.isFinite(centavos)) return '';
  return (centavos / 100).toFixed(2).replace('.', ',');
}

async function renderProposta(ctx, simulada, cotacaoId, lojaId) {
  if (!podeCotar(ctx)) return semAcesso(ctx, SEM_ACESSO);
  const cotacao = await lerDaMesmaObra('cotacoes', cotacaoId, ctx.obraId);
  if (!cotacao) return naoAchado(ctx, 'Cotação não encontrada');
  const lojas = await lojasConhecidas(ctx.obra);
  const loja = lojasPorId(lojas).get(lojaId);
  if (!loja || !vale(loja)) return naoAchado(ctx, 'Loja não encontrada');
  ctx.titulo(simulada ? 'Resposta simulada' : `Resposta · nº ${cotacao.numero}`);
  const voltar = botao({ rotulo: `Voltar para a cotação nº ${cotacao.numero}`, href: `#${rota(ctx, 'cotacao', cotacao.id)}`, tipo: 'secundario', largo: true });
  if (!aceitaProposta(cotacao)) {
    const texto = cotacao.situacao === 'pronta'
      ? 'A cotação ainda não foi enviada. Envie pela cotação ("Abrir no WhatsApp" ou "Simular resposta") e depois registre a resposta.'
      : 'Esta cotação já terminou: não recebe mais proposta.';
    return html`<div class="pilha compras">${nota({ tipo: 'alerta', texto })}${voltar}</div>`;
  }
  if (simulada && !(cotacao.lojas || []).includes(loja.id)) {
    return html`<div class="pilha compras">${nota({ tipo: 'alerta', texto: 'Esta loja não está na cotação.' })}${voltar}</div>`;
  }
  const linhas = cotacao.itens || [];
  // Simulação: o preço de exemplo de cada item (tabela da obra × multiplicador do padrão). Obra do pacote sem tabela:
  // os campos abrem vazios. À mão: abre com a última resposta desta loja, se houver.
  let iniciais = linhas.map(() => '');
  let prazoInicial = '';
  let freteInicial = '';
  if (simulada) {
    const [{ itens }, contexto] = await Promise.all([lerDaObra(ctx.obraId, ['itens']), bases.contextoDaObra(ctx.obra).catch(() => null)]);
    const mapa = porId(itens);
    iniciais = linhas.map((l) => {
      if (!contexto) return '';
      const item = l.item && mapa.get(l.item) ? mapa.get(l.item) : { codigo: l.codigo, categoria: 'material' };
      const r = precoDoItem(item, contexto);
      return r.origem === 'tabela' ? valorEmTexto(r.preco) : '';
    });
    prazoInicial = String(Number.isFinite(Number(loja.prazoDias)) && loja.prazoDias !== null && loja.prazoDias !== '' ? loja.prazoDias : 2);
    freteInicial = '0,00';
  } else {
    const anterior = (await dados.listar('propostas', { obra: ctx.obraId, onde: { cotacao: cotacao.id, loja: loja.id }, ordem: '-recebidoEm' }))[0];
    if (anterior) {
      iniciais = linhas.map((l, i) => valorEmTexto((anterior.precos || []).find((p) => p.indice === i)?.preco));
      prazoInicial = anterior.prazoDias === null || anterior.prazoDias === undefined ? '' : String(anterior.prazoDias);
      freteInicial = valorEmTexto(anterior.frete);
    }
  }

  ctx.acoes({
    'guardar-proposta': async (form, evento, valores) => {
      const erro = form.querySelector('[data-erro]');
      const recusar = (texto) => {
        erro.textContent = texto;
        erro.hidden = false;
      };
      // Preço digitado que não dá para ler recusa com recado: nunca vira outro valor (achado da conferência do Marco 1).
      const preenchido = (texto) => typeof texto === 'string' && texto.trim() !== '';
      const ilegiveis = linhas
        .map((l, i) => (preenchido(valores[`preco-${i}`]) && lerDinheiro(valores[`preco-${i}`]) === null ? (l.descricao || `item ${i + 1}`) : null))
        .filter(Boolean);
      if (preenchido(valores.frete) && lerDinheiro(valores.frete) === null) ilegiveis.push('frete');
      if (ilegiveis.length) {
        recusar(`Não deu para ler o valor de: ${ilegiveis.join(', ')}. Escreva só o valor em reais, como 1.234,56.`);
        return;
      }
      const precos = linhas
        .map((l, i) => ({ indice: i, preco: preenchido(valores[`preco-${i}`]) ? lerDinheiro(valores[`preco-${i}`]) : null }))
        .filter((p) => Number.isSafeInteger(p.preco) && p.preco > 0);
      if (!precos.length) {
        recusar('Escreva o preço de pelo menos um item.');
        return;
      }
      erro.hidden = true;
      if (!(await exigir(ctx, 'enviarCotacao'))) return;
      const atual = await dados.ler('cotacoes', cotacao.id);
      if (!aceitaProposta(atual)) {
        aviso('Esta cotação não recebe mais proposta.', { tipo: 'erro' });
        return;
      }
      const prazo = valores.prazo ? lerQuantidade(valores.prazo) : null;
      const prazoDias = prazo === null || prazo < 0 ? null : Math.round(prazo);
      const frete = preenchido(valores.frete) ? lerDinheiro(valores.frete) || 0 : 0;
      const instante = tempo.agora();
      const proposta = {
        id: dados.novoId(),
        obra: ctx.obraId,
        cotacao: cotacao.id,
        loja: loja.id,
        origemLoja: ['titular', 'indicado', 'credenciado'].includes(loja.origem) ? loja.origem : 'titular',
        precos,
        prazoDias,
        frete,
        anexo: null,
        simulado: simulada,
        recebidoEm: instante,
      };
      const colada = !simulada ? limpo(valores.colada, 2000) : '';
      if (colada) proposta.respostaColada = String(valores.colada).slice(0, 2000);
      await dados.gravarVarios([
        { colecao: 'propostas', doc: proposta },
        { colecao: 'cotacoes', doc: cotacaoAposResposta(atual, { agora: instante }) },
      ]);
      if (simulada) {
        const texto = await textoDaCotacao(atual, ctx.obra);
        const saida = await guardarMensagemDeSaida(atual, loja, texto);
        await mensageria.simularResposta({ obra: ctx.obraId, cotacao: cotacao.id, de: loja.nome || 'Loja', texto: textoDaResposta(atual, precos, prazoDias, frete), respondeA: saida ? saida.id : undefined });
      }
      await sessao.registrar(ctx.obraId, simulada ? 'registrou resposta simulada' : 'registrou a resposta da loja', `propostas/${proposta.id}`);
      aviso('Proposta guardada.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'cotacao', cotacao.id));
    },
  });

  return html`<div class="pilha compras" data-proposta="${simulada ? 'simulada' : 'manual'}">
    ${cartao({ titulo: loja.nome || 'Loja', sub: origemDaOferta(loja), selos: simulada ? selo('simulacao') : '' })}
    ${simulada ? nota({ tipo: 'info', texto: 'Simulação da resposta da loja: os preços vêm preenchidos com o preço de exemplo de cada item. Mude se quiser.' }) : ''}
    <form data-acao="guardar-proposta" class="pilha" novalidate>
      ${linhas.map((l, i) => campo({ nome: `preco-${i}`, rotulo: `${textoDaLinha(l)}: preço por ${l.unidade || 'unidade'} (R$)`, modo: 'decimal', valor: iniciais[i], exemplo: '0,00' }))}
      <div class="grade-2">
        ${campo({ nome: 'prazo', rotulo: 'Prazo (dias)', modo: 'numeric', valor: prazoInicial, exemplo: '2' })}
        ${campo({ nome: 'frete', rotulo: 'Frete (R$)', modo: 'decimal', valor: freteInicial, exemplo: '0,00' })}
      </div>
      ${!simulada ? campoComVoz({ tipo: 'textarea', nome: 'colada', rotulo: 'Colar a resposta da loja (opcional)', linhas: 3, maximo: 2000, dica: 'Fica guardada junto da proposta, para conferir depois.' }) : ''}
      <p class="campo-erro" data-erro hidden>Escreva o preço de pelo menos um item.</p>
      ${botao({ rotulo: 'Guardar a proposta', envia: true, largo: true })}
    </form>
    ${voltar}
  </div>`;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-cotacoes$/, titulo: 'Cotações', simulado: false, exemplo: false, render: renderCotacoes },
  { padrao: /^obra-([a-z0-9]+)-cotacao-([a-z0-9]+)$/, titulo: 'Cotação', simulado: false, exemplo: false, render: renderCotacao },
  {
    padrao: /^obra-([a-z0-9]+)-resposta-([a-z0-9]+)-([a-z0-9]+)$/, titulo: 'Resposta da loja', simulado: false, exemplo: false,
    render: (ctx, _obra, cotacaoId, lojaId) => renderProposta(ctx, false, cotacaoId, lojaId),
  },
  {
    padrao: /^obra-([a-z0-9]+)-simular-([a-z0-9]+)-([a-z0-9]+)$/, titulo: 'Resposta simulada', simulado: true, exemplo: 'obra',
    render: (ctx, _obra, cotacaoId, lojaId) => renderProposta(ctx, true, cotacaoId, lojaId),
  },
];
