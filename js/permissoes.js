// Permissões: a única porta por onde as telas perguntam "pode?".
// Junta três coisas: o papel da pessoa na obra (js/nucleo/papeis.js), as permissões que o titular ligou
// para ela, e o saldo de Tijolos do app da conta do titular (js/nucleo/tijolos.js).
// O gasto de Tijolos do app sai sempre da conta do titular da obra: convidado nunca paga.
// Tijolos do app do mês (decisão do dono, 06/12/2026): a renovação do mês (o que venceu sai, os grátis do ciclo ou os
// do plano entram) é gravada na abertura do app e antes de gastar (renovarAgora), sempre pelo relógio único
// (js/tempo.js). O gasto usa primeiro os do mês e depois os comprados (regras.lotesDoMes).

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import { ACOES, pode as podeNoPapel, valeNoArquivo } from './nucleo/papeis.js';
import * as regras from './nucleo/tijolos.js';
import { semanaJaFechada, diaMarcadoMaisRecente, agoraDoFechamento } from './nucleo/fechamento.js';
import { ehDia, somarDias } from './nucleo/datas.js';
import * as tempo from './tempo.js';
import { abrirFolhaDeTrava, aviso, confirmarGasto } from './ui.js';

// Ação de papel que gasta Tijolos do app → qual linha da tabela ela usa. "enviarCotacao" é a cotação enviada pelo
// app; a cotação pelo WhatsApp de quem toca é a ação 'cotacaoWhatsApp' da tabela (veja regras.ACAO_DO_BOTAO_DA_COTACAO).
const GASTA = Object.freeze({ enviarCotacao: 'cotacao', fecharSemana: 'fecharSemana', gerarMaterialMes: 'materialMes' });

// Ação da tabela de Tijolos do app → o que a pessoa precisa poder na obra para fazer.
const EXIGE = Object.freeze({
  cotacao: 'enviarCotacao', cotacaoWhatsApp: 'enviarCotacao', fecharSemana: 'fecharSemana', materialMes: 'gerarMaterialMes',
  // Marco 5: a planta completa ('projeto') e a planta 3D são de quem cuida da planta (titular e consultor).
  projeto: 'cuidarPlanta', planta3d: 'cuidarPlanta',
});

// Ações da tabela que só titular e consultor disparam (gastam bastante e não estão na matriz de papéis).
const SO_QUEM_GERE = Object.freeze(['planta3d', 'video', 'videoFotos', 'projeto']);

// Ações da tabela que valem também na obra fechada (arquivo): a leitura por IA da foto da nota (anexar nota vale no
// arquivo). A tela que lê confere o resto (quem pode gravar o que foi lido).
const VALEM_NO_ARQUIVO = Object.freeze(['leituraIA']);

// Ações da tabela que não ficam "aguardando o titular" quando o convidado esbarra na falta de Tijolos do app: a
// leitura por IA é na hora; sem ela, a pessoa preenche à mão.
const NAO_AGUARDAM = Object.freeze(['leituraIA']);

const TEXTOS = Object.freeze({
  'sem-conta': 'Entre com o seu número para continuar.',
  'sem-obra': 'Obra não encontrada.',
  'sem-acesso': 'Você não participa desta obra.',
  papel: 'O seu papel nesta obra não permite isso.',
  'obra-fechada': 'Esta obra está fechada. No arquivo só dá para ver e completar o que faltou.',
  'acao-desconhecida': 'Ação desconhecida.',
  'primeira-compra': `${regras.TITULO_DA_PRIMEIRA_COMPRA}.`,
  cancelado: 'Nada foi usado.',
  'custo-mudou': 'O custo desta ação mudou. Confira e tente de novo.',
});

let tabelaPronta = null;

/** Tabela sugerida dos Tijolos do app (dados/tijolos.json). Lida uma vez. */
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

/** Extrato de Tijolos do app de uma conta, do mais novo para o mais antigo. */
export async function extrato(contaId) {
  if (!contaId) return [];
  return dados.listar('tijolos', { onde: { conta: contaId }, ordem: '-criadoEm' });
}

/** O dia local de um instante, pelo relógio único (para os lotes do mês e o dia da conta). */
function diaDe(instante) {
  return tempo.diaLocal(instante);
}

/**
 * Saldo de Tijolos do app de uma conta: o que dá para usar hoje (a soma do extrato, menos os Tijolos do app do mês
 * cujo fim já passou e que ainda não foram tirados pelo vencimento).
 */
export async function saldoDe(contaId) {
  return regras.separarSaldo(await extrato(contaId), tempo.diaLocal(), diaDe).usavel;
}

/**
 * O saldo de uma conta dividido em "do mês" (grátis ou do plano: vencem no fim do ciclo) e "comprados" (não vencem).
 * @returns {Promise<{total: number, usavel: number, doMes: number, comprados: number, aVencer: number, lotes: object[]}>}
 */
export async function saldoSeparadoDe(contaId) {
  return regras.separarSaldo(await extrato(contaId), tempo.diaLocal(), diaDe);
}

/**
 * O dia em que entram os próximos Tijolos do app do mês: no plano que não acumula, o começo do ciclo seguinte (no
 * último ciclo, o dia depois do fim do plano, quando os grátis voltam); sem plano, o começo do ciclo grátis seguinte;
 * no plano antigo (que acumula), o dia depois do fim do plano, quando os grátis do mês começam (null sem grátis).
 */
function proximaRenovacao(o) {
  if (o.plano !== 'nenhum') {
    if (!regras.tijolosVencem(o.plano, o.tabela)) {
      if (!regras.tijolosGratisPorMes(o.tabela)) return null;
      const fim = [o.ciclo && o.ciclo.valeAte, o.assinatura && o.assinatura.ate].find((d) => ehDia(d));
      return fim ? somarDias(fim, 1) : null;
    }
    if (!o.ciclo) return null;
    if (o.ciclo.renovaEm) return o.ciclo.renovaEm;
    return ehDia(o.ciclo.valeAte) ? somarDias(o.ciclo.valeAte, 1) : null;
  }
  if (!regras.tijolosGratisPorMes(o.tabela)) return null;
  const ciclo = regras.cicloGratis(o.diaDaConta, o.hoje);
  return ciclo ? ciclo.renovaEm : null;
}

/**
 * Carrega tudo que é preciso para responder "pode?" em uma obra, de uma vez.
 * Use o resultado para várias perguntas na mesma tela (o roteador já entrega isso em ctx.pode).
 * @param {string|null} obraId id da obra, ou null para ações fora de obra (gerar a estimativa de uma obra nova)
 * @returns {Promise<{obra: object|null, conta: object|null, atuante: object|null, papel: string|null, permissoes: string[],
 *   contaQuePaga: string|null, saldo: number, assinante: boolean, plano: string, assinatura: object|null,
 *   ciclo: object|null, usoNoCiclo: Record<string, number>, usoNoMes: Record<string, number>, jaComprou: boolean,
 *   pendentes: object[], tabela: object, pode: (acao: string) => boolean, detalhe: (acao: string) => object}>}
 *   plano: o que está valendo hoje na conta que paga (plano vencido vale como 'nenhum').
 *   ciclo: o ciclo do plano de hoje (regras.cicloDoPlano: número, início, fim, renovaEm), ou null sem plano.
 *   usoNoCiclo: quantas vezes cada ação que custa já saiu dentro do plano neste ciclo (para o limite do plano).
 *   usoNoMes: o nome antigo de usoNoCiclo (o mesmo objeto: também conta por ciclo, não por mês do calendário).
 *   jaComprou: a conta que paga já comprou Tijolos do app ou um plano (destrava as ações "só depois da primeira compra").
 *   saldo: o que dá para usar hoje; saldoDoMes e saldoComprado: a divisão dele ("do mês": grátis ou do plano, vencem
 *   no fim do ciclo; "comprados": não vencem); lotes: os lotes do mês que valem hoje ({resto, vence}); renovaEm: o
 *   dia em que entram os próximos Tijolos do app do mês (null quando nada entra sozinho: plano antigo).
 *   pendentes: o que a renovação do mês ainda tem de gravar (vencimentos, ciclos do plano, grátis do ciclo;
 *   creditarCiclosPendentes grava).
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
  const hoje = tempo.diaLocal();
  // O saldo que vale é o que dá para usar hoje; o total do extrato só muda dele enquanto um vencimento não foi gravado.
  const separado = regras.separarSaldo(movimentos, hoje, diaDe);
  const saldo = separado.usavel;
  const saldoDe = (lista) => regras.separarSaldo(lista, hoje, diaDe).usavel;
  const contaViva = contaDoTitular && !contaDoTitular.removido ? contaDoTitular : null;
  const assinatura = (contaDoTitular && contaDoTitular.assinatura) || null;
  const plano = regras.planoVigente(assinatura, hoje);
  const assinante = plano !== 'nenhum';
  // O limite do plano conta por ciclo (30 dias desde o início do plano), e só o que foi feito dentro do plano que vale
  // hoje: o que a pessoa pagou antes de assinar não come o limite.
  // O ciclo vem do pedido que vale hoje (o mesmo passo dos Tijolos do app do plano) e do ciclo gravado nos gastos.
  const ciclo = regras.cicloDoPlano(assinatura, hoje, movimentos);
  const contarUso = (lista) => regras.usoNoCiclo(lista, ciclo, (instante) => tempo.diaLocal(instante));
  const usoNoCiclo = contarUso(movimentos);
  const comprou = regras.jaComprou(movimentos) || assinante;
  // A renovação do mês que falta gravar: a mesma conta que renovarAgora faz (e refaz dentro da transação).
  const renovacaoDe = (lista) => (contaQuePaga ? regras.renovacaoDoMes({
    assinatura, movimentos: lista, hoje, tabela, diaDaConta: regras.diaDaContaDe(contaViva, lista, diaDe), diaDe, comConta: Boolean(contaViva),
  }) : []);
  const pendentes = renovacaoDe(movimentos);
  const renovaEm = proximaRenovacao({
    assinatura, plano, ciclo, hoje, tabela, diaDaConta: regras.diaDaContaDe(contaViva, movimentos, diaDe),
  });
  // Quem está na tela é quem paga? Fora de obra, a conta paga por ela mesma; na obra, só o titular paga.
  // O convidado (de verdade ou no "ver como") não vê saldo nem loja: os Tijolos não são dele.
  const pagaTijolos = Boolean(conta) && (!obraOk || Boolean(atuante && atuante.titular === true));
  const papel = atuante ? atuante.papel : null;
  const permissoes = atuante ? atuante.permissoes : [];

  function negar(motivo, extra = {}) {
    return {
      ok: false, motivo, texto: TEXTOS[motivo] || 'Não é possível agora.', custo: 0, falta: 0, saldo, acaoTijolos: null, limite: false, contaUso: false, confirmar: false, ...extra,
    };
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
      if (obraOk.situacao === 'fechada' && !VALEM_NO_ARQUIVO.includes(acao) && !valeNoArquivo(acaoPapel || acao)) return negar('obra-fechada');
    } else if (acao !== 'estimativa') {
      // Fora de uma obra, só existe uma ação: gerar a estimativa de uma obra nova.
      return negar('sem-obra');
    }

    if (acaoTijolos) {
      const convidado = !!(atuante && !atuante.titular);
      // Cotação pelo app, vídeo por IA e leitura de projeto: só depois da primeira compra (de Tijolos do app ou de plano).
      if (regras.soDepoisDaPrimeiraCompra(acaoTijolos, tabela) && !comprou) {
        const folha = regras.folhaDaPrimeiraCompra({ convidado });
        return negar('primeira-compra', { texto: folha.texto, acaoTijolos, folha });
      }
      const gasto = regras.podeGastar(saldo, acaoTijolos, { plano, usoNoCiclo }, tabela);
      // Com limite no plano (ou com plantas 3D incluídas), até o uso sem custo fica no extrato: é por ele que o app conta o ciclo.
      const contaUso = regras.contaUsoNoPlano(acaoTijolos, plano, tabela);
      // O uso desta ação no ciclo, quando o plano tem limite para ela ("3 de 3 usadas · renova em 24/01"): a tela da
      // ação mostra junto do custo (o cartão da estimativa, por exemplo).
      const usoDoPlano = ciclo ? (regras.usoDoPlanoNaTela(plano, tabela, usoNoCiclo, ciclo).find((l) => l.acao === acaoTijolos) || null) : null;
      if (!gasto.ok) {
        // folha: o que a folha de trava mostra (título, texto e botões); é a mesma para todas as ações com custo.
        // O convidado não vê nada do saldo do titular ("Aguardando o titular", sem "Faltam N" nem "acabaram").
        const folha = regras.folhaDeTrava({ falta: gasto.falta, limite: gasto.limite, convidado, saldo, ciclo, renovaDoMes: renovaEm });
        // Saldo zero: "acabaram". Saldo que não cobre: "não bastam". No limite: "Renova em DD/MM." (no último ciclo do
        // plano, "O plano vale até DD/MM e não renova sozinho.").
        const quantos = gasto.falta === 1 ? 'Falta 1 Tijolo do app.' : `Faltam ${gasto.falta} Tijolos do app.`;
        let texto = folha.texto;
        if (!convidado) {
          texto = gasto.limite
            ? ['Você chegou ao limite do plano.', regras.textoDoFimDoCiclo(ciclo), quantos].filter(Boolean).join(' ')
            : [regras.textoDeFalta({ saldo }), quantos, regras.textoDaRenovacaoDoMes(renovaEm)].filter(Boolean).join(' ');
        }
        return negar('tijolos', { texto, custo: gasto.custo, falta: gasto.falta, acaoTijolos, limite: gasto.limite, contaUso, usoDoPlano, folha });
      }
      // confirmar: a porta pergunta antes de gastar quando a ação gasta metade do saldo ou mais ("Vai usar N dos seus
      // S Tijolos do app"), quando o assinante passou do limite do plano no ciclo e a ação passa a custar ("Você chegou
      // ao limite do plano. Renova em DD/MM."), e sempre que quem toca é convidado (os Tijolos do app são do titular;
      // perguntar sempre faz a pergunta não contar nada do saldo dele).
      const confirmar = gasto.custo > 0 && (gasto.limite || convidado || regras.pedeConfirmacao(gasto.custo, saldo));
      return {
        ok: true, motivo: null, texto: '', custo: gasto.custo, falta: 0, saldo, acaoTijolos, limite: gasto.limite, contaUso, usoDoPlano, confirmar,
      };
    }
    return { ok: true, motivo: null, texto: '', custo: 0, falta: 0, saldo, acaoTijolos: null, limite: false, contaUso: false, confirmar: false };
  }

  return {
    obra: obraOk,
    conta,
    atuante,
    papel,
    permissoes,
    contaQuePaga,
    saldo,
    saldoDoMes: separado.doMes,
    saldoComprado: separado.comprados,
    lotes: separado.lotes,
    renovaEm,
    assinante,
    plano,
    assinatura,
    ciclo,
    usoNoCiclo,
    usoNoMes: usoNoCiclo,
    jaComprou: comprou,
    pendentes,
    pagaTijolos,
    // Para gastar(): a mesma conta do limite e do saldo, para refazer dentro da transação.
    contarUso,
    saldoDe,
    tabela,
    pode: (acao) => detalhe(acao).ok,
    detalhe,
  };
}

/**
 * A pessoa que está agindo pode fazer esta ação nesta obra?
 * Junta o papel, as permissões ligadas pelo titular e o saldo de Tijolos do app do titular.
 * @param {string} acao id de ação de papel (js/nucleo/papeis.js) ou da tabela de Tijolos do app (js/nucleo/tijolos.js)
 * @param {{obra?: string}} [onde] id da obra. Sem obra, só vale para 'estimativa'.
 * @returns {Promise<{ok: boolean, motivo: null|'papel'|'tijolos'|'primeira-compra'|'sem-acesso'|'sem-obra'|'sem-conta'|'obra-fechada'|'acao-desconhecida',
 *   texto: string, custo: number, falta: number, saldo: number, limite: boolean, confirmar: boolean,
 *   folha?: {titulo: string, texto: string, botoes: Array<{id: 'comprar'|'planos', rotulo: string}>, aguardando: boolean}}>}
 *   texto: frase pronta para mostrar quando ok é false; custo: Tijolos do app que a ação vai gastar;
 *   limite: true quando o assinante paga (ou trava) porque chegou ao limite do plano no ciclo;
 *   confirmar: fazerComCusto pergunta antes de gastar (a ação gasta metade do saldo ou mais; ou passou do limite do
 *   plano e vai custar Tijolos do app; ou quem toca é convidado);
 *   usoDoPlano: com plano que tem limite para a ação, a linha do uso no ciclo ({usadas, vezes, texto: "3 de 3 usadas ·
 *   renova em 24/01"}, veja regras.usoDoPlanoNaTela); senão null;
 *   folha: quando o motivo é 'tijolos' ou 'primeira-compra': o que a folha de trava mostra ("Faltam N Tijolos do app",
 *   "Você chegou ao limite do plano" com "Renova em DD/MM" ou, no último ciclo, "O plano vale até DD/MM", ou
 *   "Disponível depois da primeira compra"; com "Comprar Tijolos do app" e "Ver planos"; o convidado vê "Aguardando o
 *   titular", sem botões e sem nada do saldo do titular).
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

// ───────────────────────── Tijolos do app do mês: renovação ─────────────────────────

/**
 * Grava, em UMA transação, a renovação do mês que falta (sem fila: quem chama já está na fila desta aba):
 * 1. o vencimento dos lotes do mês cujo fim já passou ("Venceram 15 Tijolos do app do mês");
 * 2. os créditos dos ciclos do plano que já começaram e faltam (no plano que não acumula, só o de hoje);
 * 3. os grátis do ciclo de hoje, para quem não tem plano valendo.
 * A conta é refeita dentro da transação com o extrato de AGORA: se outra aba gravou entre a conta e a gravação (ou um
 * gasto mudou o que sobra de um lote), nada é gravado e a conta é refeita. Cada item tem a sua chave e o seu id fixo:
 * nada entra (nem vence) duas vezes.
 */
async function renovarAgora(contaId, hoje = tempo.diaLocal()) {
  if (!dados.idValido(contaId)) return [];
  const tabela = await tabelaDeTijolos();
  for (let volta = 0; volta < VOLTAS_DO_GASTO; volta += 1) {
    const doc = await dados.ler('contas', contaId);
    const conta = doc && !doc.removido ? doc : null;
    const assinatura = (conta && conta.assinatura) || null;
    const calcular = (lista) => regras.renovacaoDoMes({
      assinatura, movimentos: lista, hoje, tabela, diaDaConta: regras.diaDaContaDe(conta, lista, diaDe), diaDe, comConta: Boolean(conta),
    });
    const pendentes = calcular(await extrato(contaId));
    if (!pendentes.length) return [];
    const chave = regras.chaveDaRenovacao(pendentes);
    const linhas = regras.movimentosDaRenovacao(pendentes, contaId, tempo.agora(), tabela);
    const r = await gravarNoExtrato(contaId, (vivos) => regras.chaveDaRenovacao(calcular(vivos)) === chave, linhas.map((linha) => ({ colecao: 'tijolos', doc: linha })));
    if (r.gravou) return r.docs;
  }
  return [];
}

/**
 * Renovação do mês da conta: tira o que venceu dos Tijolos do app do mês, credita os ciclos do plano que já começaram
 * (plano anual: um crédito a cada 30 dias) e os grátis do ciclo de hoje (quem não tem plano valendo), em UMA
 * transação. Nunca repete: duas abas, abrir duas vezes ou o relógio voltar não gravam o mesmo item de novo.
 * O app chama na abertura (js/app.js) e a porta chama antes de gastar. Usa o relógio único (js/tempo.js).
 * @param {string} contaId
 * @param {string} [hoje] dia local (padrão: hoje no relógio do app)
 * @returns {Promise<object[]>} os movimentos gravados agora (lista vazia quando não faltava nada)
 */
export function creditarCiclosPendentes(contaId, hoje = tempo.diaLocal()) {
  return emFila(() => renovarAgora(contaId, hoje));
}

/** O mesmo que creditarCiclosPendentes (nome novo). */
export const renovarMes = creditarCiclosPendentes;

/** Contexto com a renovação do mês já gravada (quando faltava alguma coisa). Sem fila: quem chama já está nela. */
async function contextoRenovado(obraId) {
  const ctx = await contexto(obraId);
  if (!ctx.pendentes.length) return ctx;
  await renovarAgora(ctx.contaQuePaga);
  return contexto(obraId);
}

/**
 * Faz o gasto de Tijolos do app da ação e grava o movimento no extrato.
 * Debita sempre da conta do titular da obra, não importa quem tocou no botão, na ordem de sempre: primeiro os Tijolos
 * do app do mês (grátis ou do plano), depois os comprados.
 * Antes, grava a renovação do mês que falta (creditarCiclosPendentes: o que venceu sai, os do ciclo entram).
 * Confere de novo se pode (papel, permissões, primeira compra e saldo) antes de debitar. Ação sem custo não debita nada.
 * A conferência do saldo (e do limite do plano no ciclo) e a gravação do movimento acontecem na MESMA transação do
 * banco: duas abas gastando juntas não deixam o saldo negativo, e o mesmo `alvo` não é debitado duas vezes.
 *
 * Passe sempre `alvo`: a chave do que está sendo pago ('cotacoes/<id>', 'fechamentos/<id>'…). Com a mesma chave
 * o débito acontece UMA vez: chamar de novo (toque duplo, outra aba, tentar de novo depois de um erro) devolve
 * ok: true, repetido: true e o movimento que já existia, sem debitar. Se o gasto foi devolvido (estornar), a
 * chave fica livre de novo. A cotação paga uma vez por cotação, pelo botão tocado primeiro: com a mesma chave,
 * 'cotacao' (simular resposta) e 'cotacaoWhatsApp' (abrir no WhatsApp) valem como a mesma.
 * @param {string} acao
 * @param {{obra?: string, motivo?: string, alvo?: string}} [onde]
 * @param {{junto?: {colecao: string, doc: object}[], obraDoGasto?: string, custoAceito?: number}} [extras]
 *   junto: documentos que entram na MESMA transação do movimento (a obra nova, por exemplo): ou entra o gasto com
 *   eles, ou nada entra. Sem custo, eles são gravados do mesmo jeito. obraDoGasto: a obra que o movimento cita,
 *   quando ela ainda não existe (a estimativa de uma obra nova). custoAceito: o custo que a pessoa confirmou; se na
 *   hora de gravar a ação custar mais, nada é gravado (motivo 'custo-mudou').
 * @returns {Promise<{ok: boolean, motivo: string|null, texto: string, custo: number, saldo: number, movimento: object|null, repetido: boolean}>}
 */
export function gastar(acao, onde = {}, extras = {}) {
  return emFila(async () => {
    const junto = Array.isArray(extras.junto) ? extras.junto : [];
    for (let volta = 0; volta < VOLTAS_DO_GASTO; volta += 1) {
      // A renovação do mês que falta (o que venceu sai; os grátis do ciclo ou os do plano entram) vem antes do gasto.
      const ctx = await contextoRenovado(onde.obra || null);
      const d = ctx.detalhe(acao);
      // Recusa que não é de Tijolos do app (papel, obra fechada…) para aqui. Falta de saldo e primeira compra ainda
      // conferem antes se a mesma coisa já foi paga (a cotação paga pelo WhatsApp não trava no "simular resposta").
      if (!d.ok && d.motivo !== 'tijolos' && d.motivo !== 'primeira-compra') return { ...d, movimento: null, repetido: false };
      if (d.acaoTijolos && onde.alvo) {
        const feito = regras.gastoJaFeito(await extrato(ctx.contaQuePaga), d.acaoTijolos, String(onde.alvo));
        if (feito) return { ...d, ok: true, motivo: null, texto: '', custo: 0, falta: 0, movimento: feito, repetido: true };
      }
      if (!d.ok) return { ...d, movimento: null, repetido: false };
      if (typeof extras.custoAceito === 'number' && d.custo > extras.custoAceito) {
        return { ...d, ok: false, motivo: 'custo-mudou', texto: TEXTOS['custo-mudou'], movimento: null, repetido: false };
      }
      // Sem custo (no plano) e sem alvo, nada vai para o extrato. Com alvo, vai um movimento de 0 Tijolos do app com
      // a chave: é ele que, na mesma transação, impede duas abas de fazer a mesma coisa duas vezes (dois fechamentos
      // da mesma semana) e que faz a mesma coisa feita no plano não ser cobrada depois que o plano acaba (o mesmo
      // mês do material) (achados da conferência do Marco 3).
      if (!d.acaoTijolos || (!d.custo && !d.contaUso && !onde.alvo)) {
        if (junto.length) await dados.gravarVarios(junto);
        return { ...d, movimento: null, repetido: false };
      }
      const linha = regras.movimento({
        id: dados.novoId(),
        conta: ctx.contaQuePaga,
        obra: onde.obra || extras.obraDoGasto || null,
        tipo: 'gasto',
        acao: d.acaoTijolos,
        quantidade: d.custo ? -d.custo : 0,
        motivo: onde.motivo,
        alvo: onde.alvo,
        quemNome: ctx.atuante ? ctx.atuante.nome : (ctx.conta ? ctx.conta.nome || '' : ''),
        // Feito dentro de um plano: fica marcado com o plano e o ciclo, para o limite contar só o que é do plano.
        plano: ctx.assinante ? ctx.plano : null,
        ciclo: ctx.assinante && ctx.ciclo ? ctx.ciclo.numero : null,
        // O dia em que o ciclo começou: o limite conta por ele (o fuso ou o relógio que muda não trocam o ciclo do gasto).
        cicloInicio: ctx.assinante && ctx.ciclo ? ctx.ciclo.inicio : null,
        criadoEm: tempo.agora(),
      });
      let jaFeito = null;
      const r = await gravarNoExtrato(ctx.contaQuePaga, (vivos) => {
        // Dentro da transação: o que está no banco AGORA (outra aba pode ter gastado entre a conta e aqui).
        if (onde.alvo) jaFeito = regras.gastoJaFeito(vivos, d.acaoTijolos, String(onde.alvo));
        if (jaFeito) return false;
        // Um vencimento gravado depois do instante deste gasto (outra aba, na virada do dia) mudaria de onde ele sai:
        // confere tudo de novo, com um instante novo.
        if (vivos.some((m) => m.tipo === 'vencimento' && String(m.criadoEm) > String(linha.criadoEm))) return false;
        const agora = regras.podeGastar(ctx.saldoDe(vivos), d.acaoTijolos, { plano: ctx.plano, usoNoCiclo: ctx.contarUso(vivos) }, ctx.tabela);
        return agora.ok && agora.custo === d.custo;
      }, [{ colecao: 'tijolos', doc: linha }, ...junto]);
      if (r.gravou) return { ...d, saldo: ctx.saldo - d.custo, movimento: r.docs[0], repetido: false };
      if (jaFeito) return { ...d, ok: true, motivo: null, texto: '', custo: 0, falta: 0, movimento: jaFeito, repetido: true };
      // O extrato mudou entre a conta e a gravação: confere tudo de novo (pode ter faltado saldo agora).
    }
    throw new Error('Não deu para gravar o gasto de Tijolos do app agora. Tente de novo.');
  });
}

/**
 * A pergunta de antes do gasto, sem gastar nada: grava a renovação do mês que falta, confere a ação e, quando a porta
 * pergunta (gasto grande, passou do limite do plano, convidado), pergunta com "Usar" e "Agora não".
 * É a primeira metade de fazerComCusto; serve para quem precisa perguntar ANTES de fazer o trabalho e só gastar depois
 * (a leitura por IA: pergunta, chama a IA, e só gasta quando ela respondeu).
 * @param {string} acao
 * @param {{obra?: string, alvo?: string}} [onde]
 * @param {{confirmar?: Function}} [opcoes] quem responde a pergunta (sem ela, a folha "Usar / Agora não" na tela; fora
 *   do navegador, não pergunta)
 * @returns {Promise<{cancelado: boolean, confirmou: boolean, custoAceito: number|undefined, detalhe: object}>}
 *   detalhe: o que podeFazer diria agora (com ok false, a ação não vai passar: quem chama mostra a folha ou o aviso);
 *   custoAceito: o custo que a pessoa aceitou (só quando a pergunta apareceu)
 */
export async function perguntarAntesDeGastar(acao, onde = {}, opcoes = {}) {
  const perguntar = typeof opcoes.confirmar === 'function' ? opcoes.confirmar : (typeof document !== 'undefined' ? confirmarGasto : null);
  const previa = await emFila(() => contextoRenovado(onde.obra || null));
  const d = previa.detalhe(acao);
  const nada = { cancelado: false, confirmou: false, custoAceito: undefined, detalhe: d };
  if (!perguntar || !d.ok || !d.confirmar) return nada;
  const jaPago = d.acaoTijolos && onde.alvo ? regras.gastoJaFeito(await extrato(previa.contaQuePaga), d.acaoTijolos, String(onde.alvo)) : null;
  if (jaPago) return nada;
  const convidado = !!(previa.atuante && !previa.atuante.titular);
  // Acima do limite do plano: "Você chegou ao limite do plano. Renova em DD/MM. Esta ação vai usar N dos seus S
  // Tijolos do app." Gasto grande: "Vai usar N dos seus S Tijolos do app". O convidado não vê o saldo do titular.
  const texto = d.limite
    ? regras.confirmacaoDoLimite({ custo: d.custo, saldo: d.saldo, convidado, ciclo: previa.ciclo })
    : regras.confirmacaoDeGasto({ custo: d.custo, saldo: d.saldo, convidado });
  const pergunta = { ...texto, custo: d.custo, saldo: convidado ? null : d.saldo, limite: d.limite };
  if (!(await perguntar(pergunta))) return { ...nada, cancelado: true };
  return { cancelado: false, confirmou: true, custoAceito: d.custo, detalhe: d };
}

/**
 * A porta única das ações que custam Tijolos do app (gerar a estimativa, enviar a cotação, fechar a semana, gerar o
 * material do mês, planta 3D, vídeo). Toda tela que tem uma dessas ações chama esta função, e só ela:
 * 1. pergunta antes, com "Usar" e "Agora não", quando: o gasto é grande (metade do saldo ou mais: "Vai usar N dos seus
 *    S Tijolos do app"); o assinante passou do limite do plano no ciclo e o saldo paga a ação ("Você chegou ao limite
 *    do plano. Renova em DD/MM. Esta ação vai usar N dos seus S Tijolos do app."; no último ciclo, "O plano vale até
 *    DD/MM e não renova sozinho."); ou quem toca é convidado (sempre, e sem dizer nada do saldo do titular: "Esta ação
 *    usa N Tijolos do app do titular da obra"). "Agora não" não grava nada (resposta com motivo 'cancelado');
 * 2. confere e debita com `gastar` (papel, permissões ligadas, obra fechada, primeira compra, saldo e limite do plano
 *    no ciclo; o débito sai sempre da conta do titular da obra, e o saldo nunca fica negativo);
 * 3. sem Tijolos do app, acima do limite do plano sem saldo para pagar, ou antes da primeira compra numa ação que só
 *    vale depois dela, a ação NÃO acontece e abre a folha de trava (js/ui.js, abrirFolhaDeTrava): "Faltam N Tijolos
 *    do app", "Você chegou ao limite do plano" (com "Renova em DD/MM") ou "Disponível depois da primeira compra", com
 *    "Comprar Tijolos do app" e "Ver planos". O convidado vê "aguardando o titular", sem botão de compra. Outra recusa
 *    (papel, obra fechada) aparece como aviso;
 * 4. com o débito feito, roda `fazer(gasto)`. Se `fazer` der erro, os Tijolos do app voltam (estornar) e o erro sobe.
 * Com a mesma chave `alvo`, o débito acontece uma vez só: se a ação já foi paga (toque duplo, outra aba), `fazer`
 * não roda de novo e a resposta vem com `repetido: true`.
 * Ver e registrar o dia a dia não passam por aqui: não custam e nunca travam.
 * @param {string} acao id da ação de papel ('enviarCotacao', 'fecharSemana', 'gerarMaterialMes') ou da tabela de
 *   Tijolos do app ('estimativa', 'cotacao', 'cotacaoWhatsApp', 'planta3d', 'video'…)
 * @param {{obra?: string, motivo?: string, alvo?: string}} [onde]
 * @param {(gasto: object) => any} [fazer] o que a ação grava; roda só depois do débito
 * @param {{mostrar?: boolean, motivoDoEstorno?: string, junto?: {colecao: string, doc: object}[], obraDoGasto?: string,
 *   confirmar?: (pergunta: {titulo: string, texto: string, sim: string, nao: string, custo: number, saldo: number|null,
 *     limite: boolean}) => boolean|Promise<boolean>, custoAceito?: number}} [opcoes]
 *   custoAceito: quem chama já perguntou (perguntarAntesDeGastar) e a pessoa aceitou este custo: não pergunta de novo;
 *   se na hora de gravar custar mais, nada é gravado (motivo 'custo-mudou').
 *   mostrar: false não abre folha nem aviso (quem chama mostra); motivoDoEstorno: texto do extrato quando os
 *   Tijolos do app voltam; junto: documentos gravados na MESMA transação do gasto (ou entram os dois, ou nada: a
 *   página fechar no meio não deixa gasto sem o que foi pago); obraDoGasto: a obra que o movimento cita;
 *   confirmar: quem responde a pergunta (sem ela, a folha "Usar / Agora não" abre na tela; fora do navegador, ou com
 *   mostrar: false e sem confirmar, o gasto segue sem perguntar). Na pergunta ao convidado, `saldo` vem null.
 * O convidado que esbarra na falta de Tijolos do app do titular (ou na primeira compra que o titular ainda não fez)
 * deixa a ação guardada como "aguardando o titular" (veja aguardandoTitular): o titular vê na obra o que ficou esperando.
 * @returns {Promise<{ok: boolean, motivo: string|null, texto: string, custo: number, falta: number, saldo: number,
 *   limite: boolean, folha?: object, movimento: object|null, repetido: boolean, feito: boolean, resultado: any,
 *   avisado: boolean, confirmou: boolean}>} feito: `fazer` rodou; avisado: a folha de trava (ou o aviso) já apareceu
 *   na tela; confirmou: a pergunta do gasto grande apareceu e a pessoa tocou em "Usar"
 */
export async function fazerComCusto(acao, onde = {}, fazer = null, opcoes = {}) {
  const naTela = typeof document !== 'undefined';
  const mostrar = opcoes.mostrar !== false && naTela;
  const perguntar = typeof opcoes.confirmar === 'function' ? opcoes.confirmar : (mostrar ? confirmarGasto : null);
  let custoAceito;
  let confirmou = false;
  if (typeof opcoes.custoAceito === 'number') {
    // Quem chama já perguntou (perguntarAntesDeGastar): não pergunta de novo.
    custoAceito = opcoes.custoAceito;
  } else if (perguntar) {
    const antes = await perguntarAntesDeGastar(acao, onde, { confirmar: perguntar });
    if (antes.cancelado) {
      // "Agora não": nada é gravado.
      return {
        ...antes.detalhe, ok: false, motivo: 'cancelado', texto: TEXTOS.cancelado, movimento: null, repetido: false, feito: false, resultado: undefined, avisado: false, confirmou: false,
      };
    }
    confirmou = antes.confirmou;
    custoAceito = antes.custoAceito;
  }
  const gasto = await gastar(acao, onde, { junto: opcoes.junto, obraDoGasto: opcoes.obraDoGasto, custoAceito });
  if (!gasto.ok) {
    const comFolha = (gasto.motivo === 'tijolos' || gasto.motivo === 'primeira-compra') && gasto.folha;
    // Convidado sem os Tijolos do app do titular: a ação fica guardada como "aguardando o titular" (seção 5.11).
    if (comFolha && gasto.folha.aguardando && onde.obra && !NAO_AGUARDAM.includes(gasto.acaoTijolos)) await guardarAguardando(acao, onde, gasto);
    if (mostrar) {
      if (comFolha) abrirFolhaDeTrava(gasto.folha);
      else aviso(gasto.texto || 'Não é possível agora.', { tipo: 'erro' });
    }
    return { ...gasto, feito: false, resultado: undefined, avisado: mostrar, confirmou };
  }
  if (gasto.repetido) return { ...gasto, feito: false, resultado: undefined, avisado: false, confirmou };
  let resultado;
  try {
    resultado = typeof fazer === 'function' ? await fazer(gasto) : undefined;
  } catch (erro) {
    if (gasto.movimento) await estornar(gasto.movimento, opcoes.motivoDoEstorno || 'Ação que não foi gravada: Tijolos do app devolvidos');
    throw erro;
  }
  return { ...gasto, feito: true, resultado, avisado: false, confirmou };
}

/**
 * Leitura por IA (foto da nota ou da lista de material) com a cobrança da ação 'leituraIA' da tabela:
 * 1. antes de chamar a IA, confere e pergunta sem gastar nada (perguntarAntesDeGastar). Sem Tijolos do app (ou sem
 *    poder), a IA não é chamada e abre a folha de trava (ou o aviso), como em fazerComCusto;
 * 2. chama `ler()` (a IA);
 * 3. só gasta quando a IA respondeu (`resposta.ok === true` e não simulada). Sem IA, erro, demora ou "não deu para
 *    ler": nada é usado. No plano, a leitura sai sem gastar até o uso justo do ciclo; depois, como sem plano.
 * Frase e pedido escrito ou falado não passam por aqui: não gastam.
 * @param {{obra?: string, motivo?: string}} onde a obra (o gasto sai do titular dela; sem obra, da conta ativa)
 * @param {() => Promise<object>} ler a chamada da IA (js/servicos/ia.js: lerNota, lerListaDaFoto)
 * @param {{mostrar?: boolean, confirmar?: Function}} [opcoes] como em fazerComCusto
 * @returns {Promise<{ok: boolean, motivo: string|null, texto: string, resposta: object|null, gasto: object|null,
 *   avisado: boolean}>} ok false: a IA não foi chamada (motivo 'cancelado', 'tijolos', 'papel'...); resposta: o que a
 *   IA devolveu; gasto: o resultado da cobrança (null quando nada foi cobrado)
 */
export async function lerComIA(onde = {}, ler, opcoes = {}) {
  const naTela = typeof document !== 'undefined';
  const mostrar = opcoes.mostrar !== false && naTela;
  const antes = await perguntarAntesDeGastar('leituraIA', onde, { confirmar: opcoes.confirmar || (mostrar ? confirmarGasto : null) });
  const d = antes.detalhe;
  if (antes.cancelado) return { ok: false, motivo: 'cancelado', texto: TEXTOS.cancelado, resposta: null, gasto: null, avisado: false };
  if (!d.ok) {
    if (mostrar) {
      if (d.folha) abrirFolhaDeTrava(d.folha);
      else aviso(d.texto || 'Não é possível agora.', { tipo: 'erro' });
    }
    return { ok: false, motivo: d.motivo, texto: d.texto, resposta: null, gasto: null, avisado: mostrar };
  }
  const resposta = typeof ler === 'function' ? await ler() : null;
  if (!resposta || resposta.ok !== true || resposta.simulado === true) {
    return { ok: true, motivo: null, texto: '', resposta, gasto: null, avisado: false };
  }
  // A IA respondeu: agora gasta (sem perguntar de novo). Se não der para gastar (outra aba gastou o saldo entre a
  // pergunta e a resposta), a leitura fica com a pessoa do mesmo jeito: a IA já respondeu.
  let gasto = null;
  try {
    gasto = await fazerComCusto('leituraIA', { obra: onde.obra, motivo: onde.motivo }, null, { mostrar: false, custoAceito: antes.custoAceito });
  } catch (erro) {
    console.error('Não deu para gravar o uso da leitura por IA:', erro);
  }
  return { ok: true, motivo: null, texto: '', resposta, gasto, avisado: false };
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
    alvo: porque.alvo,
    ciclo: porque.ciclo,
    vence: porque.vence,
    criadoEm: tempo.agora(),
  });
}

async function lancarCredito(contaId, quantos, porque) {
  const linha = montarCredito(contaId, quantos, porque);
  return linha ? dados.gravar('tijolos', linha) : null;
}

/**
 * Põe Tijolos do app em uma conta e grava o movimento no extrato.
 * @param {string} contaId
 * @param {number} quantos
 * @param {{tipo: 'compra'|'plano'|'ajuste', motivo?: string, acao?: string, liberacao?: 'senha'|null,
 *   pedido?: {tipo: 'pacote'|'plano', item: string, preco: number|null}, obra?: string, estornoDe?: string}} porque
 *   tipo 'compra': Tijolos do app avulsos; 'plano': Tijolos do app do plano; 'ajuste': acerto (para devolver um gasto,
 *   use estornar). O crédito do plano por ciclo usa creditarCiclosPendentes (ou a liberação do pedido), não esta função.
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
    const total = Math.abs(Math.round(Number(gasto.quantidade) || 0));
    // O que saiu dos Tijolos do app do mês que já venceram não volta (eles não acumulam); o resto volta para onde saiu.
    const valor = regras.quantoDevolver(await extrato(gasto.conta), gasto, tempo.diaLocal(), diaDe);
    const texto = motivo || 'Tijolos do app devolvidos';
    const linha = regras.movimento({
      id: dados.novoId(),
      conta: gasto.conta,
      obra: gasto.obra || null,
      tipo: 'ajuste',
      acao: gasto.acao,
      quantidade: valor,
      motivo: valor < total ? `${texto} (os Tijolos do app do mês que já venceram não voltam)` : texto,
      estornoDe: gasto.id,
      criadoEm: tempo.agora(),
    });
    // "Já devolvido?" e a devolução na mesma transação: duas abas não devolvem o mesmo gasto duas vezes.
    const r = await gravarNoExtrato(gasto.conta, (vivos) => !vivos.some((m) => m.tipo === 'ajuste' && m.estornoDe === gasto.id), [{ colecao: 'tijolos', doc: linha }]);
    return r.gravou ? r.docs[0] : null;
  });
}

/**
 * Entrada na conta (conta nova ou que voltou): grava a renovação do mês que falta. Na conta nova, são os Tijolos do
 * app grátis do primeiro ciclo (decisão do dono, 06/12/2026: no lugar das boas-vindas de antes, todo mês). Nunca
 * repete: o crédito de cada ciclo tem a sua chave, conferida na mesma transação da gravação.
 * A conta antiga, que já ganhou as boas-vindas, fica com elas (contam como comprados, não vencem) e passa a ganhar os
 * grátis do mês a partir de agora.
 * @returns {Promise<object|null>} o crédito grátis gravado agora, ou null (já tinha, ou a conta tem plano valendo)
 */
export function darBoasVindas(contaId) {
  return emFila(async () => {
    const gravados = await renovarAgora(contaId);
    return gravados.find((m) => m.tipo === 'gratis') || null;
  });
}

// ───────────────────────── aguardando o titular ─────────────────────────

/**
 * Guarda no histórico da obra a ação do convidado que não aconteceu porque os Tijolos do app do titular não
 * bastaram (ou porque o titular ainda não fez a primeira compra, nas ações que só valem depois dela).
 * É um registro comum do histórico ({obra, quem, quemNome, papel, acao, alvo, quando}) com o campo a mais
 * `aguardandoTitular: {acao, custo, falta, motivo}` (acao: id da ação da tabela; motivo: 'tijolos' ou
 * 'primeira-compra'). Não repete: se a mesma ação com o mesmo alvo já está esperando, não grava de novo.
 */
async function guardarAguardando(acao, onde, gasto) {
  try {
    const acaoTijolos = gasto.acaoTijolos || GASTA[acao] || acao;
    const alvo = String(onde.alvo || '');
    const pendentes = await aguardandoTitular(onde.obra);
    if (pendentes.some((p) => p.aguardandoTitular.acao === acaoTijolos && p.alvo === alvo)) return;
    const [quem, tabela] = await Promise.all([sessao.atuante(onde.obra), tabelaDeTijolos()]);
    await dados.gravar('historico', {
      obra: onde.obra,
      quem: quem && quem.membro && quem.membro.id ? quem.membro.id : null,
      quemNome: quem ? quem.nome : '',
      papel: quem ? quem.papel : null,
      acao: `aguardando o titular: ${regras.nomeDaAcao(acaoTijolos, tabela)}`,
      alvo,
      quando: tempo.agora(),
      aguardandoTitular: { acao: acaoTijolos, custo: gasto.custo || 0, falta: gasto.falta || 0, motivo: gasto.motivo === 'primeira-compra' ? 'primeira-compra' : 'tijolos' },
    });
  } catch (erro) {
    console.error('Não deu para guardar a ação que aguarda o titular:', erro);
  }
}

/**
 * Ações de convidados desta obra que estão esperando o titular (os Tijolos do app dele não bastaram, ou ele ainda
 * não fez a primeira compra). Deixa de esperar
 * quando o gasto dessa ação com o mesmo alvo (ou, sem alvo, qualquer gasto dessa ação) aparece no extrato do
 * titular depois do pedido: alguém fez a ação. Deixa também quando o alvo não espera mais: foi apagado, ou é uma
 * cotação que já saiu de "pronta" (enviada pelo plano, sem gasto, ou cancelada).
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
  const esperando = registros.filter((h) => {
    const acao = h.aguardandoTitular.acao;
    // Com alvo: o gasto dessa ação para esse alvo. Sem alvo: qualquer gasto dessa ação feito depois do pedido.
    const feito = h.alvo
      ? regras.gastoJaFeito(movimentos, acao, h.alvo)
      : movimentos.find((m) => m.tipo === 'gasto' && m.acao === acao && String(m.criadoEm) >= String(h.quando)) || null;
    return !(feito && String(feito.criadoEm) >= String(h.quando));
  });
  // A ação pode ter sido feita sem gasto (pelo plano) ou ter deixado de fazer sentido (pedido cancelado, cotação
  // apagada): então o alvo já não está esperando e o registro sai da lista (achado da conferência do Marco 1).
  const ainda = await Promise.all(esperando.map((h) => alvoAindaEspera(h.alvo)));
  return esperando.filter((h, i) => ainda[i]);
}

/**
 * A semana do fechamento (alvo "fechamentos/<obra>/<dia marcado>") ainda espera? Não espera quando a obra foi
 * fechada ou excluída, quando a semana já foi fechada (com plano, sem gasto, ou por outra pessoa) e quando o dia
 * marcado ficou para trás (a semana seguinte já chegou: fechar agora é outra semana).
 */
async function semanaAindaEspera(obraId, dia) {
  let obra;
  try {
    obra = await dados.ler('obras', obraId);
  } catch {
    return true;
  }
  if (!obra) return true;
  if (obra.removido === true || obra.situacao === 'fechada') return false;
  const fechamentos = (await dados.listar('fechamentos', { obra: obraId })).filter((f) => !f.removido);
  if (semanaJaFechada(fechamentos, dia)) return false;
  return diaMarcadoMaisRecente(obra, agoraDoFechamento(tempo.diaLocal(), tempo.horaLocal())) <= dia;
}

/**
 * O alvo ("colecao/id") ainda espera a ação? Registro apagado não espera; cotação só espera enquanto está pronta;
 * material do mês já gerado não espera; a semana do fechamento, veja semanaAindaEspera.
 * Alvo que não se acha neste aparelho (ou que não é registro) continua esperando: na dúvida, o titular vê.
 */
async function alvoAindaEspera(alvo) {
  const texto = typeof alvo === 'string' ? alvo : '';
  const [, obraDaSemana, diaDaSemana] = /^fechamentos\/([a-z0-9]+)\/([^/]+)$/.exec(texto) || [];
  if (obraDaSemana && ehDia(diaDaSemana)) return semanaAindaEspera(obraDaSemana, diaDaSemana);
  const [, colecao, id] = /^([a-zA-Z]+)\/([a-z0-9][a-z0-9-]*)$/.exec(texto) || [];
  if (!colecao) return true;
  let doc;
  try {
    doc = await dados.ler(colecao, id);
  } catch {
    return true;
  }
  if (!doc) return true;
  if (doc.removido === true) return false;
  if (colecao === 'cotacoes') return doc.situacao === 'pronta';
  if (colecao === 'fiscal') return false;
  return true;
}
