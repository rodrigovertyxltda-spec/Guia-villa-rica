// Envio da cotação e o que vem com ele: o primeiro toque que debita os Tijolos do app (uma vez por cotação),
// o link do WhatsApp (só texto sem CPF e sem Pix), a mensagem guardada na tela "Mensagens" e a devolução dos
// Tijolos do app da cotação pelo app que ficou 24 horas sem resposta (até 2 vezes por ciclo).
// O débito passa sempre pela porta única (permissoes.fazerComCusto): esta tela não tem outro caminho de trava.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import * as whatsapp from '../../whatsapp.js';
import * as mensageria from '../../servicos/mensageria.js';
import { html, folha, botao, campo, aviso } from '../../ui.js';
import { vale } from '../../nucleo/modelo.js';
import { enviarCotacao, mensagemDeCotacao } from '../../nucleo/pedidos.js';
import { ACAO_DO_BOTAO_DA_COTACAO, DIAS_DO_CICLO } from '../../nucleo/tijolos.js';
import { horasEntre, somarDias, diaDoInstante, ehDia } from '../../nucleo/datas.js';
import { temDocumento } from '../../nucleo/privacidade.js';
import { exigir, lojasConhecidas, lojasPorId } from './comum.js';
import { fotosDosPedidos, arquivosDasFotos, podeMandarArquivos, mandarComFotos } from './fotos-do-pedido.js';

/** A cotação pelo app vai para até 3 lojas (seção 5.11). */
export const LOJAS_PELO_APP = 3;
/** Cotação pelo app sem resposta nesse tempo devolve os Tijolos do app. */
export const HORAS_PARA_DEVOLVER = 24;
/** Quantas devoluções por ciclo do titular. */
export const DEVOLUCOES_POR_CICLO = 2;
/** Motivo da devolução no extrato (é por ele que o app conta as devoluções do ciclo). */
export const MOTIVO_DA_DEVOLUCAO = 'Cotação pelo app sem resposta em 24 horas: Tijolos do app devolvidos';

/**
 * Texto da mensagem para a loja (o mesmo para todas as lojas da cotação).
 * `complemento`: o de complementoDaCotacao(obra), quando quem chama já leu (várias cotações de uma vez).
 * `opcoes.avisoDeFoto`: põe a linha "Tem foto da lista: peça para o comprador mandar." (pedido com foto, e este
 * aparelho não manda a foto junto com a mensagem). Sem a opção, o app confere sozinho (fotosDaCotacao).
 */
export async function textoDaCotacao(cotacao, obra, pedidos = null, complemento = undefined, opcoes = {}) {
  const [lista, extra] = await Promise.all([
    pedidos || dados.listar('pedidos', { obra: cotacao.obra }),
    complemento === undefined ? complementoDaCotacao(obra) : complemento,
  ]);
  const avisoDeFoto = typeof opcoes.avisoDeFoto === 'boolean' ? opcoes.avisoDeFoto : (await fotosDaCotacao(cotacao, lista)).avisoDeFoto;
  return mensagemDeCotacao({ cotacao, obra, pedidos: lista, complemento: extra, avisoDeFoto });
}

/**
 * As fotos dos pedidos da cotação e como elas vão para a loja: com o aparelho que manda arquivo junto
 * (navigator.canShare com files), "Mandar com as fotos"; sem, a mensagem avisa que tem foto e o app oferece salvar.
 * A foto que ainda não chegou a este aparelho conta como "não vai junto": a mensagem avisa que tem foto.
 * @param {object} cotacao
 * @param {object[]} pedidos os da obra (ou os da cotação)
 * @returns {Promise<{ids: string[], arquivos: File[], comFotos: boolean, avisoDeFoto: boolean}>}
 */
export async function fotosDaCotacao(cotacao, pedidos) {
  const daCotacao = (pedidos || []).filter((p) => vale(p) && (cotacao.pedidos || []).includes(p.id) && p.situacao !== 'cancelado');
  const ids = fotosDosPedidos(daCotacao);
  if (!ids.length) return { ids, arquivos: [], comFotos: false, avisoDeFoto: false };
  const arquivos = podeMandarArquivos() ? await arquivosDasFotos(ids) : [];
  const comFotos = arquivos.length === ids.length && podeMandarArquivos(arquivos);
  return { ids, arquivos: comFotos ? arquivos : [], comFotos, avisoDeFoto: !comFotos };
}

// Linha com cara de endereço (rua, avenida, CEP…) não vai na mensagem: endereço completo nunca sai por link (regra 6).
const PARECE_ENDERECO = /(?:^|[\s,(])(?:rua|r\.|av\.?|avenida|travessa|tv\.|rodovia|estrada|alameda|al\.|pra[çc]a|quadra|qd\.?|lote|cep|bairro|km)(?=[\s.,:]|$)|\d{5}-?\d{3}/i;

async function casaDaObra(obra) {
  if (!obra || !obra.casa || !dados.idValido(obra.casa)) return null;
  const casa = await dados.ler('casas', obra.casa);
  return casa && !casa.removido ? casa : null;
}

/**
 * Instruções de cotação e assinatura dos dados de compra do cofre (casa.compras), para o fim da mensagem.
 * Só para quem abre o cofre (no "ver como" de quem não abre, a mensagem sai sem elas). Fica de fora a linha com
 * CPF, CNPJ, Pix, cara de endereço ou qualquer dado que não sai por link (o da nota, o de quem recebe na obra).
 * @returns {Promise<{instrucoes: string[], assinatura: string[]}|null>}
 */
export async function complementoDaCotacao(obra) {
  const casa = await casaDaObra(obra);
  const compras = casa && casa.compras;
  if (!compras) return null;
  const porta = await permissoes.podeFazer('abrirCofre', { obra: obra.id });
  if (!porta || !porta.ok) return null;
  const blocos = [compras.faturamento, compras.entrega].filter((b) => b && typeof b === 'object');
  const sensiveis = [
    ...(await dadosQueNaoSaem(obra)),
    ...blocos.flatMap((b) => (Array.isArray(b.linhas) ? b.linhas : [])),
  ].filter((v) => typeof v === 'string' && v.trim().length >= 3);
  const limpar = (linhas) => (Array.isArray(linhas) ? linhas : [])
    .map((l) => String(l ?? '').trim())
    .filter((l) => l && !temDocumento(l) && !PARECE_ENDERECO.test(l) && !whatsapp.temDadoSensivel(l, sensiveis));
  const saida = { instrucoes: limpar(compras.instrucoesCotacao), assinatura: limpar(compras.assinatura) };
  return saida.instrucoes.length || saida.assinatura.length ? saida : null;
}

/** Primeiro número de cotação da casa (dados de compra do cofre), ou 1. */
export async function numeroInicialDaCotacao(obra) {
  const casa = await casaDaObra(obra);
  const n = Number(casa && casa.compras && casa.compras.numeroInicialCotacao);
  return Number.isSafeInteger(n) && n > 1 ? n : 1;
}

/**
 * Valores que nunca podem sair por link: em nome de quem saem as notas (obra e casa) e CPF e Pix da equipe.
 * O link confere também qualquer CPF ou CNPJ escrito (js/whatsapp.js).
 */
export async function dadosQueNaoSaem(obra) {
  if (!obra) return [];
  const lista = [obra.notaEm && obra.notaEm.documento];
  if (obra.casa && dados.idValido(obra.casa)) {
    const casa = await dados.ler('casas', obra.casa);
    if (casa && casa.notaEm) lista.push(casa.notaEm.documento);
  }
  for (const pessoa of await dados.listar('equipe', { obra: obra.id })) lista.push(pessoa.cpf, pessoa.pix);
  return lista.filter((v) => typeof v === 'string' && v.trim().length >= 3);
}

/**
 * Link do WhatsApp para uma loja, montado só com o número que alguém digitou no cadastro da loja.
 * `sensiveis`: a lista de dadosQueNaoSaem(obra), quando quem chama já leu (várias lojas de uma vez).
 * @returns {Promise<{ok: boolean, link?: string, motivo?: string}>}
 */
export async function linkParaLoja(loja, texto, obra, sensiveis = null) {
  if (!loja || !loja.whatsapp) return { ok: false, motivo: 'numero-invalido' };
  return whatsapp.montarLink({ numero: loja.whatsapp, texto, sensiveis: sensiveis || (await dadosQueNaoSaem(obra)) });
}

/** A loja tem um número que dá link? (a de exemplo não tem telefone) */
export function lojaTemWhatsApp(loja) {
  return Boolean(loja && loja.whatsapp && whatsapp.numeroDoLink(loja.whatsapp));
}

/**
 * "Simular resposta" vale para a loja desta cotação? Na cotação que saiu pelo app (ou que ainda vai sair), sim.
 * Na que saiu pelo WhatsApp, só para a loja que recebeu pelo WhatsApp (a resposta dela é simulada); mandar pelo app
 * para uma loja sem WhatsApp é cotação nova (seção 5.11: o débito é por cotação, pelo caminho tocado).
 */
export function simulavel(cotacao, loja) {
  if (!cotacao || cotacao.situacao === 'pronta' || cotacao.enviadaPor !== 'whatsapp') return true;
  return lojaTemWhatsApp(loja);
}

// Folha "Pelo app, a cotação vai para até 3 lojas": a pessoa escolhe quais. Devolve os ids, ou null.
function escolherLojasDoApp(lojas, tocada) {
  const marcadas = new Set([...new Set([tocada, ...lojas.map((l) => l.id)].filter(Boolean))].slice(0, LOJAS_PELO_APP));
  const f = folha({
    titulo: `Pelo app, até ${LOJAS_PELO_APP} lojas`,
    conteudo: html`<form data-acao="escolher-lojas" class="pilha" novalidate>
      <p class="folha-texto">A cotação enviada pelo app vai para até ${LOJAS_PELO_APP} lojas. Escolha quais. As outras saem desta cotação; para elas, use o WhatsApp ou uma cotação nova.</p>
      <div class="pilha-p">${lojas.map((l) => campo({ tipo: 'checkbox', nome: `loja-${l.id}`, rotulo: l.nome || 'Loja sem nome', marcado: marcadas.has(l.id) }))}</div>
      <p class="campo-erro" data-erro hidden>Escolha de 1 a ${LOJAS_PELO_APP} lojas.</p>
      <div class="folha-acoes">
        ${botao({ rotulo: 'Enviar para estas lojas', envia: true, largo: true })}
        ${botao({ rotulo: 'Voltar', acao: 'desistir', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      'escolher-lojas': (form, evento, valores) => {
        const ids = lojas.map((l) => l.id).filter((id) => valores[`loja-${id}`] === true);
        if (!ids.length || ids.length > LOJAS_PELO_APP) {
          form.querySelector('[data-erro]').hidden = false;
          return;
        }
        f.fechar(ids);
      },
      desistir: () => f.fechar(null),
    },
  });
  return f.fechada;
}

/**
 * O primeiro toque em "abrir no WhatsApp" ou em "simular resposta": a cotação passa de 'pronta' a 'enviada'
 * (com enviadaEm e enviadaPor), os pedidos dela passam a 'cotando' e os Tijolos do app são debitados, tudo na mesma
 * transação. Cotação já enviada não debita de novo: devolve ok sem gravar nada.
 * Sem Tijolos do app (ou antes da primeira compra, na cotação pelo app), a porta abre a folha de trava e a cotação
 * continua pronta; o convidado deixa a cotação "aguardando o titular".
 * @param {object} ctx contexto da tela
 * @param {string} cotacaoId
 * @param {'abrir-whatsapp'|'simular-resposta'} qual botão tocado
 * @param {{loja?: string}} [opcoes] loja tocada (a primeira marcada na escolha das 3 lojas do app)
 * @returns {Promise<{ok: boolean, cotacao?: object, agora?: boolean, motivo?: string}>}
 */
export async function enviarNoPrimeiroToque(ctx, cotacaoId, qual, opcoes = {}) {
  const acao = ACAO_DO_BOTAO_DA_COTACAO[qual];
  if (!acao) return { ok: false };
  const cotacao = await dados.ler('cotacoes', cotacaoId);
  if (!cotacao || !vale(cotacao) || cotacao.obra !== ctx.obraId) {
    aviso('Cotação não encontrada.', { tipo: 'erro' });
    return { ok: false };
  }
  if (cotacao.situacao !== 'pronta') {
    if (cotacao.situacao === 'cancelada' || cotacao.situacao === 'comprada') {
      aviso('Esta cotação já terminou.', { tipo: 'erro' });
      return { ok: false };
    }
    return { ok: true, cotacao, agora: false };
  }
  if (!(await exigir(ctx, 'enviarCotacao'))) return { ok: false };
  if (!(cotacao.lojas || []).length) {
    aviso('Ponha pelo menos uma loja na cotação antes de enviar.', { tipo: 'erro' });
    return { ok: false };
  }

  let lojas = [...(cotacao.lojas || [])];
  if (qual === 'simular-resposta' && lojas.length > LOJAS_PELO_APP) {
    const conhecidas = lojasPorId(await lojasConhecidas(ctx.obra));
    const escolha = await escolherLojasDoApp(lojas.map((id) => conhecidas.get(id) || { id, nome: 'Loja' }), opcoes.loja);
    if (!escolha) return { ok: false, motivo: 'cancelado' };
    lojas = escolha;
  }

  const pedidos = await dados.listar('pedidos', { obra: ctx.obraId });
  const instante = tempo.agora();
  const r = enviarCotacao({ ...cotacao, lojas }, pedidos, { agora: instante });
  if (!r.enviou) return { ok: false };
  const enviada = { ...r.cotacao, enviadaPor: qual === 'abrir-whatsapp' ? 'whatsapp' : 'app' };
  const junto = [{ colecao: 'cotacoes', doc: enviada }, ...r.pedidos.map((p) => ({ colecao: 'pedidos', doc: p }))];

  const gasto = await permissoes.fazerComCusto(
    acao,
    { obra: ctx.obraId, alvo: `cotacoes/${cotacao.id}`, motivo: `Cotação nº ${cotacao.numero}` },
    null,
    { junto, motivoDoEstorno: 'Cotação que não foi gravada: Tijolos do app devolvidos' },
  );
  if (!gasto.ok) return { ok: false, motivo: gasto.motivo };
  if (gasto.repetido) {
    // Já estava paga (outra aba, toque duplo): a cotação dessa outra vez já saiu enviada. Só confere.
    const atual = await dados.ler('cotacoes', cotacao.id);
    if (atual && atual.situacao === 'pronta') await dados.gravarVarios(junto);
  }
  await sessao.registrar(ctx.obraId, qual === 'abrir-whatsapp' ? 'enviou a cotação pelo WhatsApp' : 'enviou a cotação pelo app', `cotacoes/${cotacao.id}`);
  return { ok: true, cotacao: enviada, agora: true };
}

/**
 * Guarda na tela "Mensagens" a mensagem de saída para a loja (uma por loja e cotação) e marca como enviada.
 * @returns {Promise<object|null>} a mensagem
 */
export async function guardarMensagemDeSaida(cotacao, loja, texto, { enviada = true } = {}) {
  const nome = (loja && loja.nome) || 'Loja';
  const ja = (await mensageria.listar(cotacao.obra, { cotacao: cotacao.id }))
    .find((m) => m.sentido === 'saida' && m.para === nome);
  let mensagem = ja;
  if (!mensagem) mensagem = await mensageria.enviar({ obra: cotacao.obra, cotacao: cotacao.id, para: nome, texto });
  if (enviada && mensagem && mensagem.situacao === 'a-enviar') mensagem = await mensageria.marcarEnviada(mensagem.id);
  return mensagem;
}

/**
 * "Abrir no WhatsApp" de uma loja. O link é montado antes do débito (texto com CPF ou Pix não sai e não cobra).
 * Na primeira vez, envia a cotação (débito); depois, só abre o link de novo.
 */
export async function abrirNoWhatsApp(ctx, cotacaoId, lojaId) {
  const cotacao = await dados.ler('cotacoes', cotacaoId);
  if (!cotacao || !vale(cotacao) || cotacao.obra !== ctx.obraId) return false;
  const loja = lojasPorId(await lojasConhecidas(ctx.obra)).get(lojaId);
  if (!lojaTemWhatsApp(loja)) {
    aviso('Esta loja não tem WhatsApp cadastrado. Cadastre o número da loja ou use "simular resposta".', { tipo: 'erro' });
    return false;
  }
  const texto = await textoDaCotacao(cotacao, ctx.obra);
  const link = await linkParaLoja(loja, texto, ctx.obra);
  if (!link.ok) {
    aviso(whatsapp.TEXTO_DO_MOTIVO[link.motivo] || 'Não deu para montar o link.', { tipo: 'erro' });
    return false;
  }
  const envio = await enviarNoPrimeiroToque(ctx, cotacaoId, 'abrir-whatsapp', { loja: lojaId });
  if (!envio.ok) return false;
  // Depois da confirmação do gasto o navegador pode barrar a janela nova (o toque "já passou"): o aviso traz o
  // botão para abrir de novo, num toque novo da pessoa.
  whatsapp.abrir(link.link);
  await guardarMensagemDeSaida(envio.cotacao, loja, texto);
  if (envio.agora) {
    aviso('Cotação enviada. O WhatsApp abriu com a mensagem pronta: toque em enviar lá.', {
      tipo: 'ok',
      acao: { rotulo: 'Abrir o WhatsApp', fn: () => whatsapp.abrir(link.link) },
    });
  }
  return true;
}

/**
 * "Mandar com as fotos" de uma loja (o aparelho manda arquivo junto com o texto): na primeira vez envia a cotação
 * (o débito é o do WhatsApp, pela porta única); depois abre a folha de compartilhar do aparelho com a mensagem e as
 * fotos (a pessoa escolhe o WhatsApp e a loja). O texto passa pela mesma conferência do link (sem CPF nem Pix).
 * Se o aparelho recusar porque o toque "já passou", o aviso traz o botão para mandar num toque novo.
 * @param {{texto: string, arquivos: File[]}} o
 */
export async function mandarComAsFotos(ctx, cotacaoId, lojaId, o) {
  const cotacao = await dados.ler('cotacoes', cotacaoId);
  if (!cotacao || !vale(cotacao) || cotacao.obra !== ctx.obraId) return false;
  const loja = lojasPorId(await lojasConhecidas(ctx.obra)).get(lojaId);
  if (!lojaTemWhatsApp(loja)) {
    aviso('Esta loja não tem WhatsApp cadastrado. Cadastre o número da loja ou use "simular resposta".', { tipo: 'erro' });
    return false;
  }
  if (!o.arquivos || !o.arquivos.length) {
    aviso('As fotos não estão neste aparelho.', { tipo: 'erro' });
    return false;
  }
  const conferido = await linkParaLoja(loja, o.texto, ctx.obra);
  if (!conferido.ok) {
    aviso(whatsapp.TEXTO_DO_MOTIVO[conferido.motivo] || 'Não deu para montar a mensagem.', { tipo: 'erro' });
    return false;
  }
  const envio = await enviarNoPrimeiroToque(ctx, cotacaoId, 'abrir-whatsapp', { loja: lojaId });
  if (!envio.ok) return false;
  const mandar = () => mandarComFotos({ texto: o.texto, arquivos: o.arquivos, titulo: `Cotação nº ${cotacao.numero}` });
  const como = await mandar();
  await guardarMensagemDeSaida(envio.cotacao, loja, o.texto);
  if (como === 'falhou') {
    aviso(envio.agora ? 'Cotação enviada. Toque para mandar a mensagem com as fotos.' : 'Toque para mandar a mensagem com as fotos.', {
      tipo: 'info',
      acao: { rotulo: 'Mandar com as fotos', fn: () => mandar() },
    });
  } else if (envio.agora) {
    aviso('Cotação enviada. Escolha o WhatsApp e a loja para mandar a mensagem com as fotos.', { tipo: 'ok' });
  }
  return true;
}

/**
 * "Simular resposta" de uma loja: envia a cotação no primeiro toque (débito da cotação pelo app) e abre o
 * formulário da proposta já preenchido com o preço de exemplo.
 */
export async function simularResposta(ctx, cotacaoId, lojaId) {
  const antes = await dados.ler('cotacoes', cotacaoId);
  if (antes && !simulavel(antes, lojasPorId(await lojasConhecidas(ctx.obra)).get(lojaId))) {
    aviso('Esta cotação saiu pelo WhatsApp. Para mandar pelo app a esta loja, faça uma cotação nova.', { tipo: 'info' });
    return false;
  }
  const envio = await enviarNoPrimeiroToque(ctx, cotacaoId, 'simular-resposta', { loja: lojaId });
  if (!envio.ok) return false;
  if (!(envio.cotacao.lojas || []).includes(lojaId)) {
    aviso('Esta loja ficou fora da cotação pelo app. Escolha outra loja.', { tipo: 'info' });
    return false;
  }
  ctx.ir(`obra-${ctx.obraId}-simular-${cotacaoId}-${lojaId}`);
  return true;
}

// De quanto em quanto tempo este aparelho pede a devolução ao servidor por obra (a tarefa do servidor roda de hora em
// hora mesmo sem ninguém abrir o app; aqui é só para a pessoa ver a devolução logo ao abrir as telas de compras).
const ESPERA_DA_DEVOLUCAO_NA_NUVEM_MS = 10 * 60 * 1000;
const pedidaNaNuvemEm = new Map();

/**
 * Modo servidor (junção do MVP, etapa C; docs/servidor-api.md, seção 10): a cotação pelo app sem resposta é devolvida
 * por POST /v1/tijolos/devolver-cotacoes. O servidor confere tudo de novo (24 horas pelo relógio dele, sem proposta nos
 * registros sincronizados, até 2 por ciclo do titular); o aparelho só pede, e só quando tem cotação nessa situação.
 * Cada cotação devolvida fica marcada aqui (devolvidaEm), como na devolução do aparelho.
 * @returns {Promise<string[]|null>} null fora do modo servidor (vale a devolução do aparelho); com servidor, os ids das
 *   cotações devolvidas agora ([] sem a conta da nuvem, sem internet ou quando o servidor não devolveu nenhuma)
 */
async function devolverPelaNuvem(obraId, candidatas, instante) {
  let pagamentos;
  try {
    pagamentos = await import('../../servicos/pagamentos.js');
    if (!(await pagamentos.modoServidor())) return null;
  } catch {
    return null;
  }
  // Sem a conta da nuvem não houve gasto lá (cotação pelo app pede a conta): nada a devolver, aqui nem lá.
  if (!(await pagamentos.contaDoServidor())) return [];
  const agora = tempo.milissegundos();
  const ultima = pedidaNaNuvemEm.get(obraId);
  if (ultima !== undefined && agora - ultima >= 0 && agora - ultima < ESPERA_DA_DEVOLUCAO_NA_NUVEM_MS) return [];
  pedidaNaNuvemEm.set(obraId, agora);
  const r = await pagamentos.devolverCotacoesNoServidor(obraId).catch(() => ({ ok: false, motivo: 'servidor', devolvidas: [] }));
  if (!r.ok) {
    // Sem internet ou servidor fora do ar: tenta de novo na próxima vez que a tela abrir.
    if (r.motivo === 'sem-internet' || r.motivo === 'servidor') pedidaNaNuvemEm.delete(obraId);
    return [];
  }
  const daqui = new Map(candidatas.map((c) => [c.id, c]));
  const feitas = [];
  for (const d of r.devolvidas) {
    if (!daqui.has(d.cotacao)) continue;
    await dados.alterar('cotacoes', d.cotacao, { devolvidaEm: instante, devolvidos: d.quantidade });
    feitas.push(d.cotacao);
  }
  // O saldo do cabeçalho é o da conta no servidor: pede a cópia de novo.
  if (feitas.length && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent('goi-tijolos-do-servidor'));
  }
  return feitas;
}

function janelaDoCiclo(ciclo, hoje) {
  if (ciclo && ehDia(ciclo.inicio) && ehDia(ciclo.fim)) return { inicio: ciclo.inicio, fim: ciclo.fim };
  // Sem plano não há ciclo de plano: vale a janela dos últimos 30 dias.
  return { inicio: somarDias(hoje, -(DIAS_DO_CICLO - 1)), fim: hoje };
}

/**
 * Devolve os Tijolos do app das cotações pelo app que ficaram 24 horas sem nenhuma proposta, até 2 por ciclo do
 * titular. Uma vez por cotação (a devolução confere, na mesma transação, se o gasto já foi devolvido). Só devolve
 * Tijolos que saíram de verdade (gasto com quantidade): a cotação dentro do plano não custou Tijolos do app.
 * Não roda no "ver como" (a simulação não mexe no extrato do titular).
 * @returns {Promise<string[]>} ids das cotações devolvidas agora
 */
export function devolverCotacoesSemResposta(obraId) {
  if (!obraId || sessao.emVerComo()) return Promise.resolve([]);
  return dados.emOrdemNoAparelho('goi-devolucao-cotacao', async () => {
    const instante = tempo.agora();
    const [cotacoes, propostas] = await Promise.all([
      dados.listar('cotacoes', { obra: obraId }),
      dados.listar('propostas', { obra: obraId }),
    ]);
    const respondidas = new Set(propostas.filter(vale).map((p) => p.cotacao));
    const candidatas = cotacoes
      .filter((c) => vale(c) && c.enviadaPor === 'app' && c.situacao === 'enviada' && !c.devolvidaEm
        && !respondidas.has(c.id) && horasEntre(c.enviadaEm, instante) >= HORAS_PARA_DEVOLVER)
      .sort((a, b) => String(a.enviadaEm).localeCompare(String(b.enviadaEm)));
    if (!candidatas.length) return [];
    // Modo servidor: os Tijolos do app da cotação saíram da conta da nuvem, então quem devolve é o servidor.
    const pelaNuvem = await devolverPelaNuvem(obraId, candidatas, instante);
    if (pelaNuvem) return pelaNuvem;
    const perm = await permissoes.contexto(obraId);
    if (!perm.contaQuePaga) return [];
    const movimentos = await permissoes.extrato(perm.contaQuePaga);
    const janela = janelaDoCiclo(perm.ciclo, tempo.diaLocal());
    const devolvidos = new Set(movimentos.filter((m) => m.tipo === 'ajuste' && m.estornoDe).map((m) => m.estornoDe));
    let usadas = movimentos.filter((m) => {
      if (m.tipo !== 'ajuste' || m.motivo !== MOTIVO_DA_DEVOLUCAO) return false;
      const dia = diaDoInstante(m.criadoEm);
      return dia && dia >= janela.inicio && dia <= janela.fim;
    }).length;
    const feitas = [];
    for (const cotacao of candidatas) {
      if (usadas >= DEVOLUCOES_POR_CICLO) break;
      const gasto = movimentos.find((m) => m.tipo === 'gasto' && m.acao === 'cotacao' && m.alvo === `cotacoes/${cotacao.id}`
        && Number(m.quantidade) < 0 && !devolvidos.has(m.id));
      if (!gasto) continue;
      const devolucao = await permissoes.estornar(gasto, MOTIVO_DA_DEVOLUCAO);
      if (!devolucao) continue;
      usadas += 1;
      await dados.alterar('cotacoes', cotacao.id, { devolvidaEm: instante, devolvidos: Math.abs(Number(gasto.quantidade) || 0) });
      feitas.push(cotacao.id);
    }
    return feitas;
  });
}
