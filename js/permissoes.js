// Permissões: a única porta por onde as telas perguntam "pode?".
// Junta três coisas: o papel da pessoa na obra (js/nucleo/papeis.js), as permissões que o titular ligou
// para ela, e o saldo de Tijolos da conta do titular (js/nucleo/tijolos.js).
// O gasto de Tijolos sai sempre da conta do titular da obra: convidado nunca paga.

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import { ACOES, pode as podeNoPapel, valeNoArquivo } from './nucleo/papeis.js';
import * as regras from './nucleo/tijolos.js';
import * as tempo from './tempo.js';
import { abrirFolhaDeTrava, aviso } from './ui.js';

// Ação de papel que gasta Tijolos → qual linha da tabela ela usa.
const GASTA = Object.freeze({ enviarCotacao: 'cotacao', fecharSemana: 'fecharSemana', gerarMaterialMes: 'materialMes' });

// Ação da tabela de Tijolos → o que a pessoa precisa poder na obra para fazer.
const EXIGE = Object.freeze({ cotacao: 'enviarCotacao', fecharSemana: 'fecharSemana', materialMes: 'gerarMaterialMes' });

// Ações da tabela de Tijolos que só titular e consultor disparam (gastam bastante e não estão na matriz).
const SO_QUEM_GERE = Object.freeze(['planta3d', 'video']);

const TEXTOS = Object.freeze({
  'sem-conta': 'Entre com o seu número para continuar.',
  'sem-obra': 'Obra não encontrada.',
  'sem-acesso': 'Você não participa desta obra.',
  papel: 'O seu papel nesta obra não permite isso.',
  'obra-fechada': 'Esta obra está fechada. No arquivo só dá para ver e completar o que faltou.',
  'acao-desconhecida': 'Ação desconhecida.',
});

let tabelaPronta = null;

/** Tabela sugerida dos Tijolos (dados/tijolos.json). Lida uma vez. */
export function tabelaDeTijolos() {
  if (!tabelaPronta) {
    tabelaPronta = fetch(new URL('../dados/tijolos.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error(`tabela de Tijolos: ${r.status}`);
        return r.json();
      })
      .catch((erro) => {
        tabelaPronta = null;
        throw erro;
      });
  }
  return tabelaPronta;
}

/** Extrato de Tijolos de uma conta, do mais novo para o mais antigo. */
export async function extrato(contaId) {
  if (!contaId) return [];
  return dados.listar('tijolos', { onde: { conta: contaId }, ordem: '-criadoEm' });
}

/** Saldo de Tijolos de uma conta. */
export async function saldoDe(contaId) {
  return regras.saldo(await extrato(contaId));
}

/**
 * Carrega tudo que é preciso para responder "pode?" em uma obra, de uma vez.
 * Use o resultado para várias perguntas na mesma tela (o roteador já entrega isso em ctx.pode).
 * @param {string|null} obraId id da obra, ou null para ações fora de obra (gerar a estimativa de uma obra nova)
 * @returns {Promise<{obra: object|null, conta: object|null, atuante: object|null, papel: string|null, permissoes: string[],
 *   contaQuePaga: string|null, saldo: number, assinante: boolean, plano: string, usoNoMes: Record<string, number>,
 *   tabela: object, pode: (acao: string) => boolean, detalhe: (acao: string) => object}>}
 *   plano: o que está valendo hoje na conta que paga (plano vencido vale como 'nenhum').
 *   usoNoMes: quantas vezes cada ação que custa já foi usada neste mês do calendário (para o limite do plano).
 */
export async function contexto(obraId = null) {
  const [tabela, conta] = await Promise.all([tabelaDeTijolos(), sessao.contaAtiva()]);
  const obra = obraId ? await dados.ler('obras', obraId) : null;
  const obraOk = obra && !obra.removido ? obra : null;
  const atuante = obraOk ? await sessao.atuante(obraOk) : null;
  const contaQuePaga = obraOk ? (obraOk.titular || null) : (conta ? conta.id : null);
  let contaDoTitular = null;
  if (contaQuePaga) contaDoTitular = conta && conta.id === contaQuePaga ? conta : await dados.ler('contas', contaQuePaga);
  const movimentos = await extrato(contaQuePaga);
  const saldo = regras.saldo(movimentos);
  const plano = regras.planoVigente(contaDoTitular && contaDoTitular.assinatura, tempo.diaLocal());
  const assinante = plano !== 'nenhum';
  // O limite do plano conta só o que foi feito desde o início do plano que vale hoje (o que a pessoa pagou antes
  // de assinar não come o limite).
  const doPlano = assinante ? { desde: contaDoTitular.assinatura.desde || null, diaDe: (instante) => tempo.diaLocal(instante) } : {};
  const contarUso = (lista) => regras.usoNoMes(lista, tempo.mesLocal(), (instante) => tempo.mesLocal(instante), doPlano);
  const usoNoMes = contarUso(movimentos);
  // Quem está na tela é quem paga? Fora de obra, a conta paga por ela mesma; na obra, só o titular paga.
  // O convidado (de verdade ou no "ver como") não vê saldo nem loja: os Tijolos não são dele.
  const pagaTijolos = Boolean(conta) && (!obraOk || Boolean(atuante && atuante.titular === true));
  const papel = atuante ? atuante.papel : null;
  const permissoes = atuante ? atuante.permissoes : [];

  function negar(motivo, extra = {}) {
    return { ok: false, motivo, texto: TEXTOS[motivo] || 'Não é possível agora.', custo: 0, falta: 0, saldo, acaoTijolos: null, limite: false, contaUso: false, ...extra };
  }

  function detalhe(acao) {
    const ehDePapel = ACOES.includes(acao);
    const ehDeTijolos = regras.ACOES_QUE_CUSTAM.includes(acao);
    if (!ehDePapel && !ehDeTijolos) return negar('acao-desconhecida');
    if (!conta) return negar('sem-conta');

    const acaoPapel = ehDePapel ? acao : (EXIGE[acao] || null);
    const acaoTijolos = ehDeTijolos ? acao : (GASTA[acao] || null);

    if (obraId) {
      if (!obraOk) return negar('sem-obra');
      if (!atuante) return negar('sem-acesso');
      if (acaoPapel && !podeNoPapel(papel, permissoes, acaoPapel)) return negar('papel');
      if (SO_QUEM_GERE.includes(acao) && papel !== 'titular' && papel !== 'consultor') return negar('papel');
      // Obra fechada é arquivo, só para leitura. Continua valendo o que está na lista ACOES_NO_ARQUIVO de
      // js/nucleo/papeis.js: ver, reabrir, anexar nota e garantia, confirmar recebimento e gerar o material do mês.
      if (obraOk.situacao === 'fechada' && !valeNoArquivo(acaoPapel || acao)) return negar('obra-fechada');
    } else if (acao !== 'estimativa') {
      // Fora de uma obra, só existe uma ação: gerar a estimativa de uma obra nova.
      return negar('sem-obra');
    }

    if (acaoTijolos) {
      const gasto = regras.podeGastar(saldo, acaoTijolos, { plano, usoNoMes }, tabela);
      // Com limite no plano (ou com plantas 3D incluídas), até o uso sem custo fica no extrato: é por ele que o app conta o mês.
      const contaUso = regras.contaUsoNoPlano(acaoTijolos, plano, tabela);
      if (!gasto.ok) {
        const convidado = !!(atuante && !atuante.titular);
        // Saldo zero: "acabaram". Saldo que não cobre: "não bastam". Convidado no limite: o plano é do titular.
        const deQuem = regras.textoDeFalta({ saldo, convidado });
        const doLimite = convidado ? 'O plano do titular chegou ao limite neste mês.' : 'Você chegou ao limite do plano neste mês.';
        const texto = gasto.limite ? `${doLimite} Faltam ${gasto.falta} Tijolos.` : `${deQuem} Faltam ${gasto.falta}.`;
        // folha: o que a folha de trava mostra (título, texto e botões); é a mesma para todas as ações com custo.
        const folha = regras.folhaDeTrava({ falta: gasto.falta, limite: gasto.limite, convidado, saldo });
        return negar('tijolos', { texto, custo: gasto.custo, falta: gasto.falta, acaoTijolos, limite: gasto.limite, contaUso, folha });
      }
      return { ok: true, motivo: null, texto: '', custo: gasto.custo, falta: 0, saldo, acaoTijolos, limite: gasto.limite, contaUso };
    }
    return { ok: true, motivo: null, texto: '', custo: 0, falta: 0, saldo, acaoTijolos: null, limite: false, contaUso: false };
  }

  return {
    obra: obraOk,
    conta,
    atuante,
    papel,
    permissoes,
    contaQuePaga,
    saldo,
    assinante,
    plano,
    usoNoMes,
    pagaTijolos,
    // Para gastar(): a mesma conta do limite, para refazer dentro da transação.
    contarUso,
    tabela,
    pode: (acao) => detalhe(acao).ok,
    detalhe,
  };
}

/**
 * A pessoa que está agindo pode fazer esta ação nesta obra?
 * Junta o papel, as permissões ligadas pelo titular e o saldo de Tijolos do titular.
 * @param {string} acao id de ação de papel (js/nucleo/papeis.js) ou da tabela de Tijolos (js/nucleo/tijolos.js)
 * @param {{obra?: string}} [onde] id da obra. Sem obra, só vale para 'estimativa'.
 * @returns {Promise<{ok: boolean, motivo: null|'papel'|'tijolos'|'sem-acesso'|'sem-obra'|'sem-conta'|'obra-fechada'|'acao-desconhecida',
 *   texto: string, custo: number, falta: number, saldo: number, limite: boolean,
 *   folha?: {titulo: string, texto: string, botoes: Array<{id: 'comprar'|'planos', rotulo: string}>, aguardando: boolean}}>}
 *   texto: frase pronta para mostrar quando ok é false; custo: Tijolos que a ação vai gastar;
 *   limite: true quando o assinante paga (ou trava) porque chegou ao limite do plano no mês;
 *   folha: só quando o motivo é 'tijolos': o que a folha de trava mostra ("Faltam N Tijolos" ou o limite do plano,
 *   com "Comprar Tijolos" e "Ver planos"; o convidado vê "aguardando o titular", sem botões).
 */
export async function podeFazer(acao, onde = {}) {
  return (await contexto(onde.obra || null)).detalhe(acao);
}

let fila = Promise.resolve();

// Ordem dentro desta aba (toque duplo). Entre abas, quem garante é a transação: o gasto confere o extrato e grava
// na MESMA transação do banco (dados.gravarSeConferir), e duas abas não passam juntas por ela.
function emFila(fn) {
  const proxima = fila.then(fn, fn);
  fila = proxima.catch(() => {});
  return proxima;
}

/** Grava no extrato de uma conta só se a conferência, feita dentro da transação, deixar. */
function gravarNoExtrato(contaId, se, pares) {
  return dados.gravarSeConferir({ colecao: 'tijolos', onde: { conta: contaId } }, (docs) => se(docs.filter((m) => !m.removido)), pares);
}

// Quantas vezes o gasto confere de novo quando o extrato mudou entre a conta e a gravação (outra aba gastou).
const VOLTAS_DO_GASTO = 5;

/**
 * Faz o gasto de Tijolos da ação e grava o movimento no extrato.
 * Debita sempre da conta do titular da obra, não importa quem tocou no botão.
 * Confere de novo se pode (papel, permissões e saldo) antes de debitar. Ação sem custo não debita nada.
 * A conferência do saldo (e do limite do plano) e a gravação do movimento acontecem na MESMA transação do banco:
 * duas abas gastando juntas não deixam o saldo negativo, e o mesmo `alvo` não é debitado duas vezes.
 *
 * Passe sempre `alvo`: a chave do que está sendo pago ('cotacoes/<id>', 'fechamentos/<id>'…). Com a mesma chave
 * o débito acontece UMA vez: chamar de novo (toque duplo, outra aba, tentar de novo depois de um erro) devolve
 * ok: true, repetido: true e o movimento que já existia, sem debitar. Se o gasto foi devolvido (estornar), a
 * chave fica livre de novo.
 * @param {string} acao
 * @param {{obra?: string, motivo?: string, alvo?: string}} [onde]
 * @param {{junto?: {colecao: string, doc: object}[], obraDoGasto?: string}} [extras]
 *   junto: documentos que entram na MESMA transação do movimento (a obra nova, por exemplo): ou entra o gasto com
 *   eles, ou nada entra. Sem custo, eles são gravados do mesmo jeito. obraDoGasto: a obra que o movimento cita,
 *   quando ela ainda não existe (a estimativa de uma obra nova).
 * @returns {Promise<{ok: boolean, motivo: string|null, texto: string, custo: number, saldo: number, movimento: object|null, repetido: boolean}>}
 */
export function gastar(acao, onde = {}, extras = {}) {
  return emFila(async () => {
    const junto = Array.isArray(extras.junto) ? extras.junto : [];
    for (let volta = 0; volta < VOLTAS_DO_GASTO; volta += 1) {
      const ctx = await contexto(onde.obra || null);
      const d = ctx.detalhe(acao);
      if (!d.ok && d.motivo !== 'tijolos') return { ...d, movimento: null, repetido: false };
      if (d.acaoTijolos && onde.alvo) {
        const feito = regras.gastoJaFeito(await extrato(ctx.contaQuePaga), d.acaoTijolos, String(onde.alvo));
        if (feito) return { ...d, ok: true, motivo: null, texto: '', custo: 0, falta: 0, movimento: feito, repetido: true };
      }
      if (!d.ok) return { ...d, movimento: null, repetido: false };
      if (!d.acaoTijolos || (!d.custo && !d.contaUso)) {
        if (junto.length) await dados.gravarVarios(junto);
        return { ...d, movimento: null, repetido: false };
      }
      const linha = regras.movimento({
        id: dados.novoId(),
        conta: ctx.contaQuePaga,
        obra: onde.obra || extras.obraDoGasto || null,
        tipo: 'gasto',
        acao: d.acaoTijolos,
        quantidade: -d.custo,
        motivo: onde.motivo,
        alvo: onde.alvo,
        quemNome: ctx.atuante ? ctx.atuante.nome : (ctx.conta ? ctx.conta.nome || '' : ''),
        // Feito dentro de um plano: fica marcado, para o limite do mês contar só o que é do plano.
        plano: ctx.assinante ? ctx.plano : null,
        criadoEm: tempo.agora(),
      });
      let jaFeito = null;
      const r = await gravarNoExtrato(ctx.contaQuePaga, (vivos) => {
        // Dentro da transação: o que está no banco AGORA (outra aba pode ter gastado entre a conta e aqui).
        if (onde.alvo) jaFeito = regras.gastoJaFeito(vivos, d.acaoTijolos, String(onde.alvo));
        if (jaFeito) return false;
        const agora = regras.podeGastar(regras.saldo(vivos), d.acaoTijolos, { plano: ctx.plano, usoNoMes: ctx.contarUso(vivos) }, ctx.tabela);
        return agora.ok && agora.custo === d.custo;
      }, [{ colecao: 'tijolos', doc: linha }, ...junto]);
      if (r.gravou) return { ...d, saldo: ctx.saldo - d.custo, movimento: r.docs[0], repetido: false };
      if (jaFeito) return { ...d, ok: true, motivo: null, texto: '', custo: 0, falta: 0, movimento: jaFeito, repetido: true };
      // O extrato mudou entre a conta e a gravação: confere tudo de novo (pode ter faltado saldo agora).
    }
    throw new Error('Não deu para gravar o gasto de Tijolos agora. Tente de novo.');
  });
}

/**
 * A porta única das ações que custam Tijolos (gerar a estimativa, enviar a cotação, fechar a semana, gerar o
 * material do mês, planta 3D, vídeo). Toda tela que tem uma dessas ações chama esta função, e só ela:
 * 1. confere e debita com `gastar` (papel, permissões ligadas, obra fechada, saldo e limite do plano no mês;
 *    o débito sai sempre da conta do titular da obra, e o saldo nunca fica negativo);
 * 2. sem Tijolos, ou acima do limite do plano sem saldo para pagar, a ação NÃO acontece e abre a folha de trava
 *    (js/ui.js, abrirFolhaDeTrava): "Faltam N Tijolos" ou "Você chegou ao limite do plano neste mês", com
 *    "Comprar Tijolos" e "Ver planos". O convidado vê "aguardando o titular", sem botão de compra. Outra recusa
 *    (papel, obra fechada) aparece como aviso;
 * 3. com o débito feito, roda `fazer(gasto)`. Se `fazer` der erro, os Tijolos voltam (estornar) e o erro sobe.
 * Com a mesma chave `alvo`, o débito acontece uma vez só: se a ação já foi paga (toque duplo, outra aba), `fazer`
 * não roda de novo e a resposta vem com `repetido: true`.
 * Ver e registrar o dia a dia não passam por aqui: não custam e nunca travam.
 * @param {string} acao id da ação de papel ('enviarCotacao', 'fecharSemana', 'gerarMaterialMes') ou da tabela de
 *   Tijolos ('estimativa', 'planta3d', 'video')
 * @param {{obra?: string, motivo?: string, alvo?: string}} [onde]
 * @param {(gasto: object) => any} [fazer] o que a ação grava; roda só depois do débito
 * @param {{mostrar?: boolean, motivoDoEstorno?: string, junto?: {colecao: string, doc: object}[], obraDoGasto?: string}} [opcoes]
 *   mostrar: false não abre folha nem aviso (quem chama mostra); motivoDoEstorno: texto do extrato quando os
 *   Tijolos voltam; junto: documentos gravados na MESMA transação do gasto (ou entram os dois, ou nada: a página
 *   fechar no meio não deixa gasto sem o que foi pago); obraDoGasto: a obra que o movimento cita
 * O convidado que esbarra na falta de Tijolos do titular deixa a ação guardada como "aguardando o titular"
 * (veja aguardandoTitular): o titular vê na obra o que ficou esperando.
 * @returns {Promise<{ok: boolean, motivo: string|null, texto: string, custo: number, falta: number, saldo: number,
 *   limite: boolean, folha?: object, movimento: object|null, repetido: boolean, feito: boolean, resultado: any,
 *   avisado: boolean}>} feito: `fazer` rodou; avisado: a folha de trava (ou o aviso) já apareceu na tela
 */
export async function fazerComCusto(acao, onde = {}, fazer = null, opcoes = {}) {
  const gasto = await gastar(acao, onde, { junto: opcoes.junto, obraDoGasto: opcoes.obraDoGasto });
  if (!gasto.ok) {
    // Convidado sem os Tijolos do titular: a ação fica guardada como "aguardando o titular" (seção 5.11).
    if (gasto.motivo === 'tijolos' && gasto.folha && gasto.folha.aguardando && onde.obra) await guardarAguardando(acao, onde, gasto);
    const mostrar = opcoes.mostrar !== false && typeof document !== 'undefined';
    if (mostrar) {
      if (gasto.motivo === 'tijolos' && gasto.folha) abrirFolhaDeTrava(gasto.folha);
      else aviso(gasto.texto || 'Não é possível agora.', { tipo: 'erro' });
    }
    return { ...gasto, feito: false, resultado: undefined, avisado: mostrar };
  }
  if (gasto.repetido) return { ...gasto, feito: false, resultado: undefined, avisado: false };
  let resultado;
  try {
    resultado = typeof fazer === 'function' ? await fazer(gasto) : undefined;
  } catch (erro) {
    if (gasto.movimento) await estornar(gasto.movimento, opcoes.motivoDoEstorno || 'Ação que não foi gravada: Tijolos devolvidos');
    throw erro;
  }
  return { ...gasto, feito: true, resultado, avisado: false };
}

function montarCredito(contaId, quantos, porque) {
  const valor = Math.max(0, Math.round(Number(quantos) || 0));
  if (!valor || !dados.idValido(contaId)) return null;
  return regras.movimento({
    id: dados.novoId(),
    conta: contaId,
    obra: porque.obra || null,
    tipo: porque.tipo,
    acao: porque.acao || null,
    quantidade: valor,
    liberacao: porque.liberacao || null,
    pedido: porque.pedido || null,
    motivo: porque.motivo,
    estornoDe: porque.estornoDe,
    criadoEm: tempo.agora(),
  });
}

async function lancarCredito(contaId, quantos, porque) {
  const linha = montarCredito(contaId, quantos, porque);
  return linha ? dados.gravar('tijolos', linha) : null;
}

/**
 * Põe Tijolos em uma conta e grava o movimento no extrato.
 * @param {string} contaId
 * @param {number} quantos
 * @param {{tipo: 'boas-vindas'|'compra'|'plano'|'ajuste', motivo?: string, acao?: string, liberacao?: 'senha'|null,
 *   pedido?: {tipo: 'pacote'|'plano', item: string, preco: number|null}, obra?: string, estornoDe?: string}} porque
 *   tipo 'compra': Tijolos avulsos; 'plano': Tijolos do plano; 'ajuste': acerto (para devolver um gasto, use estornar).
 */
export function creditar(contaId, quantos, porque) {
  return emFila(() => lancarCredito(contaId, quantos, porque));
}

/**
 * Devolve um gasto que não valeu (a gravação que ele pagava falhou). Só uma vez por gasto.
 * @param {object} gasto o movimento que gastar() devolveu
 * @param {string} [motivo]
 * @returns {Promise<object|null>} o movimento de devolução, ou null se não havia o que devolver
 */
export function estornar(gasto, motivo) {
  return emFila(async () => {
    if (!gasto || gasto.tipo !== 'gasto' || !dados.idValido(gasto.conta)) return null;
    const valor = Math.abs(Math.round(Number(gasto.quantidade) || 0));
    const linha = regras.movimento({
      id: dados.novoId(),
      conta: gasto.conta,
      obra: gasto.obra || null,
      tipo: 'ajuste',
      acao: gasto.acao,
      quantidade: valor,
      motivo: motivo || 'Tijolos devolvidos',
      estornoDe: gasto.id,
      criadoEm: tempo.agora(),
    });
    // "Já devolvido?" e a devolução na mesma transação: duas abas não devolvem o mesmo gasto duas vezes.
    const r = await gravarNoExtrato(gasto.conta, (vivos) => !vivos.some((m) => m.tipo === 'ajuste' && m.estornoDe === gasto.id), [{ colecao: 'tijolos', doc: linha }]);
    return r.gravou ? r.docs[0] : null;
  });
}

/** Dá os Tijolos de boas-vindas a uma conta nova. Só uma vez por conta (conferido na mesma transação da gravação). */
export function darBoasVindas(contaId) {
  return emFila(async () => {
    const linha = montarCredito(contaId, regras.boasVindas(await tabelaDeTijolos()), { tipo: 'boas-vindas' });
    if (!linha) return null;
    const r = await gravarNoExtrato(contaId, (vivos) => !vivos.some((m) => m.tipo === 'boas-vindas'), [{ colecao: 'tijolos', doc: linha }]);
    return r.gravou ? r.docs[0] : null;
  });
}

// ───────────────────────── aguardando o titular ─────────────────────────

/**
 * Guarda no histórico da obra a ação do convidado que não aconteceu porque os Tijolos do titular não bastaram.
 * É um registro comum do histórico ({obra, quem, quemNome, papel, acao, alvo, quando}) com o campo a mais
 * `aguardandoTitular: {acao, custo, falta}` (acao: id da ação da tabela de Tijolos). Não repete: se a mesma
 * ação com o mesmo alvo já está esperando, não grava de novo.
 */
async function guardarAguardando(acao, onde, gasto) {
  try {
    const acaoTijolos = gasto.acaoTijolos || GASTA[acao] || acao;
    const alvo = String(onde.alvo || '');
    const pendentes = await aguardandoTitular(onde.obra);
    if (pendentes.some((p) => p.aguardandoTitular.acao === acaoTijolos && p.alvo === alvo)) return;
    const quem = await sessao.atuante(onde.obra);
    await dados.gravar('historico', {
      obra: onde.obra,
      quem: quem && quem.membro && quem.membro.id ? quem.membro.id : null,
      quemNome: quem ? quem.nome : '',
      papel: quem ? quem.papel : null,
      acao: `aguardando o titular: ${regras.NOMES_ACOES[acaoTijolos] || acaoTijolos}`,
      alvo,
      quando: tempo.agora(),
      aguardandoTitular: { acao: acaoTijolos, custo: gasto.custo || 0, falta: gasto.falta || 0 },
    });
  } catch (erro) {
    console.error('Não deu para guardar a ação que aguarda o titular:', erro);
  }
}

/**
 * Ações de convidados desta obra que estão esperando o titular (os Tijolos dele não bastaram). Deixa de esperar
 * quando o gasto dessa ação com o mesmo alvo (ou, sem alvo, qualquer gasto dessa ação) aparece no extrato do
 * titular depois do pedido: alguém fez a ação.
 * @param {string} obraId
 * @returns {Promise<object[]>} registros do histórico com `aguardandoTitular`, do mais novo para o mais antigo
 */
export async function aguardandoTitular(obraId) {
  if (!dados.idValido(obraId)) return [];
  const obra = await dados.ler('obras', obraId);
  if (!obra || obra.removido) return [];
  const registros = await dados.listar('historico', { obra: obraId, onde: (h) => Boolean(h.aguardandoTitular && h.aguardandoTitular.acao), ordem: '-quando' });
  if (!registros.length) return [];
  const movimentos = await extrato(obra.titular);
  return registros.filter((h) => {
    const acao = h.aguardandoTitular.acao;
    // Com alvo: o gasto dessa ação para esse alvo. Sem alvo: qualquer gasto dessa ação feito depois do pedido.
    const feito = h.alvo
      ? regras.gastoJaFeito(movimentos, acao, h.alvo)
      : movimentos.find((m) => m.tipo === 'gasto' && m.acao === acao && String(m.criadoEm) >= String(h.quando)) || null;
    return !(feito && String(feito.criadoEm) >= String(h.quando));
  });
}
