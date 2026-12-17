// Permissões: a única porta por onde as telas perguntam "pode?".
// Junta três coisas: o papel da pessoa na obra (js/nucleo/papeis.js), as permissões que o titular ligou
// para ela, e o saldo de Tijolos do app da conta do titular (js/nucleo/tijolos.js).
// O gasto de Tijolos do app sai sempre da conta do titular da obra: convidado nunca paga.
// Tijolos do app do mês (decisão do dono, 06/12/2026): a renovação do mês (o que venceu sai, os grátis do ciclo ou os
// do plano entram) é gravada na abertura do app e antes de gastar (renovarAgora), sempre pelo relógio único
// (js/tempo.js). O gasto usa primeiro os do mês e depois os comprados (regras.lotesDoMes).

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import { ACOES } from './nucleo/papeis.js';
import * as regras from './nucleo/tijolos.js';
// A decisão do gasto (papel, permissões, obra fechada, primeira compra, saldo e limite do plano) é a MESMA do servidor
// de referência (servidor/modulos/tijolos.mjs): as listas e decidirGasto vêm de js/nucleo/gasto.js, nunca copiadas.
import { GASTA, decidirGasto, FORMATO_DO_ALVO } from './nucleo/gasto.js';
import { semanaJaFechada, diaMarcadoMaisRecente, agoraDoFechamento } from './nucleo/fechamento.js';
import { ehDia, somarDias, formatarDiaCurto } from './nucleo/datas.js';
import * as tempo from './tempo.js';
import { abrirFolhaDeTrava, aviso, confirmarGasto } from './ui.js';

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

// ───────────────────────── modo servidor ─────────────────────────
// Com o endereço do servidor do app preenchido (modo servidor), o saldo que vale é o da conta no servidor: a porta
// continua a mesma para as telas, mas fazerComCusto e lerComIA pedem a conta (ação paga pede conta), gastam no servidor
// (pagamentos.gastarNoServidor) e devolvem lá (estornarNoServidor) quando o que a ação grava não deu certo. O saldo e o
// extrato deste aparelho não mudam. Sem o endereço, tudo segue como antes. js/servicos/pagamentos.js importa esta
// porta: ele vem aqui só na hora (import dinâmico).

/** js/servicos/pagamentos.js no modo servidor, ou null (sem servidor: a porta segue como antes). */
async function pagamentosDoServidor() {
  const pagamentos = await import('./servicos/pagamentos.js');
  return (await pagamentos.modoServidor()) ? pagamentos : null;
}

/**
 * A compra de Tijolos do app está ligada nesta instalação? Com o servidor do app (o pagamento é lá) ou com a senha de
 * liberação conferida neste aparelho. Sem nenhum dos dois (a versão de teste), não dá para comprar pelo app.
 * @returns {Promise<boolean>} sem conseguir saber, true (as telas ficam como sempre foram)
 */
export async function compraLigada() {
  try {
    const pagamentos = await import('./servicos/pagamentos.js');
    return (await pagamentos.modoServidor()) || (await pagamentos.liberacaoDisponivel());
  } catch {
    return true;
  }
}

/**
 * Estimativa primeiro ligada? O interruptor mora em js/telas/pergunta-rapida.js, que chega a esta porta pelos serviços
 * que importa: por isso ele vem aqui só na hora (import dinâmico), e só no navegador (fora dele, desligado).
 */
async function estimativaPrimeiroLigada() {
  if (typeof document === 'undefined') return false;
  try {
    return (await import('./telas/pergunta-rapida.js')).novidadeLigada('estimativaPrimeiro') === true;
  } catch {
    return false;
  }
}

/**
 * A folha de trava que vai para a tela. Estimativa primeiro, com a compra de Tijolos do app ainda desligada: a folha
 * diz isso numa frase e não oferece "Comprar Tijolos do app" nem "Ver planos" (regras.folhaSemCompra). No resto, a
 * mesma folha de sempre.
 */
async function folhaParaATela(folha) {
  if (!folha || !(await estimativaPrimeiroLigada()) || (await compraLigada())) return folha;
  return regras.folhaSemCompra(folha);
}

/** true no modo servidor antes de entrar com o número (os Tijolos do app são da conta da nuvem: aqui não há nenhum). */
async function semContaNoServidor() {
  try {
    const pagamentos = await pagamentosDoServidor();
    return Boolean(pagamentos) && !(await pagamentos.contaDoServidor());
  } catch {
    return false;
  }
}

/** O que as telas dizem dos Tijolos do app no modo servidor sem a conta da nuvem (achado 5 da junção C0). */
export const TEXTOS_SEM_CONTA_NO_SERVIDOR = Object.freeze({
  primeira: 'A primeira obra não gasta Tijolos do app.',
  entrar: 'Entre para usar os Tijolos do app.',
  // A área de lazer da calculadora é outra obra na mesma casa: com a primeira de graça, ela já pede para entrar.
  lazer: 'Para a área de lazer, entre para usar os Tijolos do app.',
});

/**
 * A linha dos Tijolos do app no modo servidor sem a conta da nuvem, no lugar do custo e do saldo deste aparelho (que
 * não valem lá): a primeira obra não gasta; da segunda em diante, é preciso entrar. Fora disso (sem servidor, ou
 * com a conta): null, e a tela mostra o custo e o saldo como sempre.
 * @param {{semContaNoServidor?: boolean, primeiraObraSemConta?: boolean}|null} perm o contexto()
 * @returns {string|null}
 */
export function linhaDosTijolosSemConta(perm) {
  if (!perm || perm.semContaNoServidor !== true) return null;
  return perm.primeiraObraSemConta ? TEXTOS_SEM_CONTA_NO_SERVIDOR.primeira : TEXTOS_SEM_CONTA_NO_SERVIDOR.entrar;
}

/**
 * A conta do servidor neste aparelho, para o contexto: null fora do modo servidor ou antes de entrar com o número;
 * { resumo } com a cópia da última resposta do servidor (pagamentos.tijolosGuardados); { resumo: null } enquanto a
 * cópia não chegou. Nunca falha (sem a cópia, valem os números do aparelho).
 */
async function contaNoServidor() {
  try {
    const pagamentos = await pagamentosDoServidor();
    if (!pagamentos) return null;
    const t = await pagamentos.tijolosGuardados();
    if (t.ok) return { resumo: t.resumo };
    return t.motivo === 'atualizando' ? { resumo: null } : null;
  } catch (erro) {
    console.error('Não deu para ler o saldo guardado do servidor:', erro);
    return null;
  }
}

/** Os números do resumo do servidor (GET /v1/tijolos) no formato do contexto. Puro. */
function numerosDoServidor(resumo) {
  const s = resumo.saldo;
  const plano = resumo.plano && resumo.plano.plano ? resumo.plano.plano : 'nenhum';
  const c = resumo.ciclo;
  const ciclo = c && plano !== 'nenhum' ? {
    numero: c.numero, total: c.total, inicio: c.inicio, fim: c.fim, valeAte: resumo.plano.ate || c.fim, renovaEm: resumo.renovaEm || null,
    ultimo: Boolean(c.total && c.numero && c.numero >= c.total),
  } : null;
  return {
    separado: { total: s.total, usavel: s.usavel, doMes: s.doMes, comprados: s.comprados, aVencer: s.aVencer, lotes: s.lotes },
    plano,
    assinante: plano !== 'nenhum',
    ciclo,
    usoNoCiclo: { ...resumo.usoNoCiclo },
    usoDaFranquia: { ...(resumo.usoDaFranquia || {}) },
    cicloDaFranquia: resumo.cicloDaFranquia || null,
    renovaEm: resumo.renovaEm || null,
  };
}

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

/**
 * Os grátis do cadastro (modelo de 12/12/2026) são um por APARELHO nesta versão sem servidor: a conta só recebe se
 * nenhuma outra conta deste aparelho já recebeu (no servidor, quem decide é o CPF). Tabela de antes: sempre.
 * @returns {Promise<boolean>}
 */
async function gratisDoAparelhoLivre(contaId, tabela) {
  if (!contaId || !regras.gratisSoNoCadastro(tabela)) return true;
  const gratis = await dados.listar('tijolos', { onde: { tipo: 'gratis' } });
  return !gratis.some((m) => m && !m.removido && m.conta !== contaId && typeof m.alvo === 'string' && m.alvo.startsWith('gratis/ciclo/'));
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
 *   semContaNoServidor: modo servidor e ninguém entrou neste aparelho (os Tijolos do app ficam na conta: sem conta,
 *   a tela não mostra saldo nem custo; linhaDosTijolosSemConta diz o texto). primeiraObraSemConta: além disso, a
 *   obra nova seria a primeira do aparelho (não gasta Tijolos do app).
 */
export async function contexto(obraId = null) {
  const [tabela, conta, naNuvem, semConta] = await Promise.all([tabelaDeTijolos(), sessao.contaAtiva(), contaNoServidor(), semContaNoServidor()]);
  const obra = obraId ? await dados.ler('obras', obraId) : null;
  const obraOk = obra && !obra.removido ? obra : null;
  // Modo servidor sem a conta da nuvem: fora de obra, a próxima obra é a primeira deste aparelho (não gasta)?
  const primeiraObraSemConta = Boolean(semConta && PRIMEIRA_OBRA_SEM_CONTA && !obraOk && (await primeiraObraDoAparelho()));
  const atuante = obraOk ? await sessao.atuante(obraOk) : null;
  const contaQuePaga = obraOk ? (obraOk.titular || null) : (conta ? conta.id : null);
  let contaDoTitular = null;
  if (contaQuePaga) contaDoTitular = conta && conta.id === contaQuePaga ? conta : await dados.ler('contas', contaQuePaga);
  const movimentos = await extrato(contaQuePaga);
  const hoje = tempo.diaLocal();
  // Quem está na tela é quem paga? Fora de obra, a conta paga por ela mesma; na obra, só o titular paga.
  // O convidado (de verdade ou no "ver como") não vê saldo nem loja: os Tijolos não são dele.
  const pagaTijolos = Boolean(conta) && (!obraOk || Boolean(atuante && atuante.titular === true));
  // O saldo que vale é o que dá para usar hoje; o total do extrato só muda dele enquanto um vencimento não foi gravado.
  let separado = regras.separarSaldo(movimentos, hoje, diaDe);
  const saldoDe = (lista) => regras.separarSaldo(lista, hoje, diaDe).usavel;
  const contaViva = contaDoTitular && !contaDoTitular.removido ? contaDoTitular : null;
  const assinatura = (contaDoTitular && contaDoTitular.assinatura) || null;
  let plano = regras.planoVigente(assinatura, hoje);
  let assinante = plano !== 'nenhum';
  // O limite do plano conta por ciclo (30 dias desde o início do plano), e só o que foi feito dentro do plano que vale
  // hoje: o que a pessoa pagou antes de assinar não come o limite.
  // O ciclo vem do pedido que vale hoje (o mesmo passo dos Tijolos do app do plano) e do ciclo gravado nos gastos.
  let ciclo = regras.cicloDoPlano(assinatura, hoje, movimentos);
  const contarUso = (lista) => regras.usoNoCiclo(lista, ciclo, (instante) => tempo.diaLocal(instante));
  let usoNoCiclo = contarUso(movimentos);
  // A franquia da tabela (ex.: orçamentos de obra nova sem gastar) conta no ciclo do plano ou, sem plano, no da conta.
  let cicloDaFranquia = regras.cicloDaFranquia(assinatura, hoje, movimentos, regras.diaDaContaDe(contaViva, movimentos, diaDe));
  const contarFranquia = (lista) => regras.usoDaFranquia(lista, cicloDaFranquia);
  let usoDaFranquia = contarFranquia(movimentos);
  let comprou = regras.jaComprou(movimentos) || assinante;
  // A renovação do mês que falta gravar: a mesma conta que renovarAgora faz (e refaz dentro da transação).
  // Grátis do cadastro (modelo de 12/12/2026): um por aparelho na demonstração (gratisDoAparelhoLivre).
  const gratisPermitido = await gratisDoAparelhoLivre(contaQuePaga, tabela);
  const renovacaoDe = (lista) => (contaQuePaga ? regras.renovacaoDoMes({
    assinatura, movimentos: lista, hoje, tabela, diaDaConta: regras.diaDaContaDe(contaViva, lista, diaDe), diaDe, comConta: Boolean(contaViva), gratisPermitido,
  }) : []);
  const pendentes = renovacaoDe(movimentos);
  let renovaEm = proximaRenovacao({
    assinatura, plano, ciclo, hoje, tabela, diaDaConta: regras.diaDaContaDe(contaViva, movimentos, diaDe),
  });
  // Modo servidor com a conta do servidor: o saldo que vale é o da conta no servidor (regra do dono). Quem paga vê e
  // decide com os números do servidor (a cópia da última resposta; até ela chegar, os do aparelho). O convidado não
  // sabe do saldo do titular: o aparelho não trava por saldo e quem decide é o servidor, na hora de gastar.
  let saldoParaDecidir = null;
  if (naNuvem && pagaTijolos && naNuvem.resumo) {
    const n = numerosDoServidor(naNuvem.resumo);
    ({ separado, plano, assinante, ciclo, usoNoCiclo, renovaEm } = n);
    usoDaFranquia = n.usoDaFranquia;
    if (n.cicloDaFranquia) cicloDaFranquia = n.cicloDaFranquia;
    comprou = true; // a primeira compra é conferida pelo servidor, na hora de gastar
  } else if (naNuvem && obraOk && !pagaTijolos) {
    saldoParaDecidir = Number.MAX_SAFE_INTEGER;
    comprou = true;
  }
  const saldo = separado.usavel;
  const papel = atuante ? atuante.papel : null;
  const permissoes = atuante ? atuante.permissoes : [];

  function negar(motivo, extra = {}) {
    return {
      ok: false, motivo, texto: TEXTOS[motivo] || 'Não é possível agora.', custo: 0, falta: 0, saldo, acaoTijolos: null, limite: false, contaUso: false, confirmar: false, ...extra,
    };
  }

  function detalhe(acao) {
    if (!ACOES.includes(acao) && !regras.ACOES_QUE_CUSTAM.includes(acao)) return negar('acao-desconhecida');
    if (!conta) return negar('sem-conta');
    // A obra pedida que não existe (ou foi excluída) neste aparelho: nem a estimativa passa.
    if (obraId && !obraOk) return negar('sem-obra');

    // A decisão é a de js/nucleo/gasto.js, a mesma que o servidor usa (regra única, nos dois lados): papel e permissões,
    // ação só de quem gere, obra fechada (vale só o que está em ACOES_NO_ARQUIVO de js/nucleo/papeis.js e em
    // VALEM_NO_ARQUIVO), fora de obra só a estimativa, primeira compra, saldo e limite do plano no ciclo. Daqui saem só
    // os textos da tela (folhas de trava).
    const d = decidirGasto({
      acao, obra: obraOk, atuante, saldo: saldoParaDecidir === null ? saldo : saldoParaDecidir, plano, usoNoCiclo, usoDaFranquia, comprou, tabela,
    });
    if (!d.ok && d.motivo !== 'tijolos' && d.motivo !== 'primeira-compra') return negar(d.motivo);
    const { acaoTijolos, convidado } = d;
    if (!acaoTijolos) {
      return { ok: true, motivo: null, texto: '', custo: 0, falta: 0, saldo, acaoTijolos: null, limite: false, contaUso: false, confirmar: false };
    }
    // Cotação pelo app, vídeo por IA e leitura de projeto: só depois da primeira compra (de Tijolos do app ou de plano).
    if (d.motivo === 'primeira-compra') {
      const folha = regras.folhaDaPrimeiraCompra({ convidado });
      return negar('primeira-compra', { texto: folha.texto, acaoTijolos, folha });
    }
    // O uso desta ação no ciclo, quando o plano tem limite para ela ("3 de 3 usadas · renova em 24/01"): a tela da
    // ação mostra junto do custo (o cartão da estimativa, por exemplo). contaUso: com limite no plano (ou com plantas
    // 3D incluídas), até o uso sem custo fica no extrato: é por ele que o app conta o ciclo.
    const usoDoPlano = ciclo ? (regras.usoDoPlanoNaTela(plano, tabela, usoNoCiclo, ciclo).find((l) => l.acao === acaoTijolos) || null) : null;
    if (d.motivo === 'tijolos') {
      // folha: o que a folha de trava mostra (título, texto e botões); é a mesma para todas as ações com custo.
      // O convidado não vê nada do saldo do titular ("Aguardando o titular", sem "Faltam N" nem "acabaram").
      const folha = regras.folhaDeTrava({
        falta: d.falta,
        limite: d.limite,
        franquia: d.franquiaAcabou,
        convidado,
        saldo,
        ciclo: d.franquiaAcabou ? null : ciclo,
        renovaEm: d.franquiaAcabou && cicloDaFranquia ? cicloDaFranquia.renovaEm : undefined,
        renovaDoMes: renovaEm,
        // Sem plano, nada entra na conta no dia da renovação: a folha não promete Tijolos do app "do plano".
        semPlano: plano === 'nenhum',
        vezes: d.franquiaAcabou ? regras.franquiaDaAcao(acaoTijolos, tabela) : undefined,
        tabela,
      });
      // Saldo zero: "acabaram". Saldo que não cobre: "não bastam". No limite: "Renova em DD/MM." (no último ciclo do
      // plano, "O plano vale até DD/MM e não renova sozinho.").
      const quantos = d.falta === 1 ? 'Falta 1 Tijolo do app.' : `Faltam ${d.falta} Tijolos do app.`;
      let texto = folha.texto;
      if (!convidado) {
        texto = d.limite
          ? [d.franquiaAcabou ? `${regras.tituloDasVezesSemCusto(regras.franquiaDaAcao(acaoTijolos, tabela))}.` : 'Você chegou ao limite do plano.', d.franquiaAcabou ? (cicloDaFranquia && cicloDaFranquia.renovaEm ? `Volta em ${formatarDiaCurto(cicloDaFranquia.renovaEm)}.` : '') : regras.textoDoFimDoCiclo(ciclo), quantos].filter(Boolean).join(' ')
          : [regras.textoDeFalta({ saldo }), quantos, regras.textoDaRenovacaoDoMes(renovaEm, tabela, { semPlano: plano === 'nenhum' })].filter(Boolean).join(' ');
      }
      return negar('tijolos', { texto, custo: d.custo, falta: d.falta, acaoTijolos, limite: d.limite, contaUso: d.contaUso, usoDoPlano, folha });
    }
    // confirmar (decidirGasto): a porta pergunta antes de gastar quando a ação gasta metade do saldo ou mais ("Vai usar
    // N dos seus S Tijolos do app"), quando o assinante passou do limite do plano no ciclo e a ação passa a custar
    // ("Você chegou ao limite do plano. Renova em DD/MM."), e sempre que quem toca é convidado (os Tijolos do app são
    // do titular; perguntar sempre faz a pergunta não contar nada do saldo dele).
    return {
      ok: true, motivo: null, texto: '', custo: d.custo, falta: 0, saldo, acaoTijolos, limite: d.limite, contaUso: d.contaUso, usoDoPlano, confirmar: d.confirmar,
      franquia: d.franquia, franquiaAcabou: d.franquiaAcabou,
      // As vezes sem custo desta ação acabaram: quantas eram e o dia em que voltam (a tela diz as duas coisas).
      ...(d.franquiaAcabou ? { semCusto: { vezes: regras.franquiaDaAcao(acaoTijolos, tabela), voltaEm: cicloDaFranquia && cicloDaFranquia.renovaEm ? cicloDaFranquia.renovaEm : null } } : {}),
    };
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
    usoDaFranquia,
    cicloDaFranquia,
    jaComprou: comprou,
    pendentes,
    pagaTijolos,
    // Modo servidor sem a conta da nuvem: o saldo e o custo deste aparelho não valem (linhaDosTijolosSemConta).
    semContaNoServidor: semConta,
    primeiraObraSemConta,
    // Para gastar(): a mesma conta do limite e do saldo, para refazer dentro da transação.
    contarUso,
    contarFranquia,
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
    const gratisPermitido = await gratisDoAparelhoLivre(contaId, tabela);
    const calcular = (lista) => regras.renovacaoDoMes({
      assinatura, movimentos: lista, hoje, tabela, diaDaConta: regras.diaDaContaDe(conta, lista, diaDe), diaDe, comConta: Boolean(conta), gratisPermitido,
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
        cicloInicio: d.franquia && ctx.cicloDaFranquia ? ctx.cicloDaFranquia.inicio : (ctx.assinante && ctx.ciclo ? ctx.ciclo.inicio : null),
        // Saiu sem gastar pela franquia da tabela: é por esta marca que a franquia conta o ciclo.
        franquia: d.franquia === true,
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
        const agora = regras.podeGastar(ctx.saldoDe(vivos), d.acaoTijolos, { plano: ctx.plano, usoNoCiclo: ctx.contarUso(vivos), usoDaFranquia: ctx.contarFranquia(vivos) }, ctx.tabela);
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
  const franquia = d.franquiaAcabou && d.acaoTijolos ? {
    acao: d.acaoTijolos, vezes: regras.franquiaDaAcao(d.acaoTijolos, previa.tabela), renovaEm: previa.cicloDaFranquia ? previa.cicloDaFranquia.renovaEm : null,
  } : null;
  const texto = d.limite
    // Estimativa primeiro: a frase das vezes sem custo com as palavras da tela ("Você já fez as 10 estimativas sem custo
    // deste ciclo."); com a novidade desligada, a de antes.
    ? regras.confirmacaoDoLimite({ custo: d.custo, saldo: d.saldo, convidado, ciclo: previa.ciclo, franquia, tabela: previa.tabela, simples: franquia ? await estimativaPrimeiroLigada() : false })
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
  // Modo servidor: o saldo que vale é o da conta no servidor (veja fazerComCustoNoServidor).
  const pagamentos = await pagamentosDoServidor();
  if (pagamentos) return fazerComCustoNoServidor(pagamentos, acao, onde, fazer, opcoes, { mostrar, perguntar });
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
      if (comFolha) abrirFolhaDeTrava(await folhaParaATela(gasto.folha));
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
  // Modo servidor: começa pela porta da leitura do servidor (pagamentos.lerComIANoServidor), que pede a conta quando a
  // leitura vai para uma IA, cobra só no servidor e nunca toca no saldo nem no extrato deste aparelho.
  const pagamentos = await pagamentosDoServidor();
  if (pagamentos) {
    const r = await pagamentos.lerComIANoServidor(onde, ler, opcoes);
    if (r) {
      if (r.gasto) avisarSaldoDoServidor();
      return r;
    }
  }
  const naTela = typeof document !== 'undefined';
  const mostrar = opcoes.mostrar !== false && naTela;
  const antes = await perguntarAntesDeGastar('leituraIA', onde, { confirmar: opcoes.confirmar || (mostrar ? confirmarGasto : null) });
  const d = antes.detalhe;
  if (antes.cancelado) return { ok: false, motivo: 'cancelado', texto: TEXTOS.cancelado, resposta: null, gasto: null, avisado: false };
  if (!d.ok) {
    if (mostrar) {
      if (d.folha) abrirFolhaDeTrava(await folhaParaATela(d.folha));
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

// ───────────────────────── a porta no modo servidor ─────────────────────────

/**
 * Decisão do dono (docs/servidor-api.md, seção 8, decisão 1): com o servidor ligado, a PRIMEIRA obra deste aparelho
 * nasce sem conta e sem gastar (usa primeiro, cadastra depois); o número só é pedido a partir da segunda obra, para
 * guardar na nuvem, usar em outro aparelho, convidar e comprar. Quando a pessoa entra, essa obra sobe como as outras.
 * Para pedir o número já na primeira obra, troque para false.
 */
export const PRIMEIRA_OBRA_SEM_CONTA = true;

/**
 * Esta seria a primeira obra da conta deste aparelho? Conta as obras em que ela é titular, até as removidas (criar e
 * apagar não abre outra vez de graça); a obra de exemplo e as de simulação não contam.
 */
async function primeiraObraDoAparelho() {
  const conta = sessao.contaAtivaId();
  const obras = await dados.listar('obras', { removidos: true });
  return !obras.some((o) => o && o.exemplo !== true && o.simulado !== true && (!conta || o.titular === conta));
}

export const TEXTOS_DO_SERVIDOR = Object.freeze({
  'sem-conta': 'Esta ação usa Tijolos do app. Para usar, entre com o seu número.',
  'sem-internet': 'Sem internet agora. Nada foi usado. Tente de novo quando a internet voltar.',
  // Sem resposta não quer dizer que nada foi usado (o pedido pode ter chegado): o mesmo alvo nunca é cobrado duas vezes.
  'sem-resposta': 'A sua conta não respondeu agora. Tente de novo daqui a pouco: a mesma ação não é cobrada duas vezes.',
  'nao-encontrado': 'Esta obra ainda não está na nuvem com a sua conta. Guarde na nuvem em Configurações e tente de novo.',
  'conta-em-analise': 'A sua conta está em análise. Nada foi usado.',
  // Convidado que chegou ao teto do dia dos Tijolos do app do titular (js/nucleo/gasto.js, TETO_DO_CONVIDADO_POR_DIA).
  'teto-do-convidado': 'Hoje você já usou o que dava dos Tijolos do app desta obra. Nada foi usado. O titular pode fazer esta ação.',
  servidor: 'Não deu para usar os Tijolos do app agora. Nada foi usado. Tente de novo.',
});
// Recusas do servidor que querem dizer "esta obra não está lá com esta conta".
const OBRA_FORA_DO_SERVIDOR = Object.freeze(['nao-encontrado', 'fora-da-obra', 'obra-apagada', 'sem-obra']);

/**
 * O alvo do gasto no formato que o servidor aceita (FORMATO_DO_ALVO de js/nucleo/gasto.js; o mesmo alvo não gasta duas
 * vezes). Letra fora do formato vira "-"; alvo que mesmo assim não serve (ou sem alvo): um novo.
 */
function alvoParaOServidor(acao, alvo) {
  const limpo = typeof alvo === 'string' ? alvo.replace(/[^A-Za-z0-9/_:.-]/g, '-').replace(/\.\.+/g, '-') : '';
  return FORMATO_DO_ALVO.test(limpo) ? limpo : `${acao}/${dados.novoId()}`;
}

/** Avisa a página que o saldo do servidor mudou (o cabeçalho pede a cópia de novo: js/app.js). */
function avisarSaldoDoServidor() {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function' || typeof CustomEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent('goi-tijolos-do-servidor'));
}

/** Grava os documentos de `junto` que ainda não estão neste aparelho (o gasto já tinha sido feito no servidor). */
async function gravarOQueFalta(junto) {
  const faltam = [];
  for (const par of junto) {
    if (!par || !par.doc || !par.doc.id || !(await dados.ler(par.colecao, par.doc.id))) faltam.push(par);
  }
  if (faltam.length) await dados.gravarVarios(faltam);
}

/**
 * fazerComCusto no modo servidor. A mesma porta para as telas, com o saldo da conta no servidor:
 * 1. as regras do aparelho que não são de saldo (papel, permissões, obra fechada) param aqui, como antes; ação que
 *    não custa segue sem o servidor;
 * 2. ação paga pede conta: sem ela, a folha de entrar ("Esta ação usa Tijolos do app. Para usar, entre com o seu
 *    número.") e, se a pessoa não entrar, nada acontece (motivo 'sem-conta'). Exceção: a primeira obra do aparelho
 *    (PRIMEIRA_OBRA_SEM_CONTA) nasce sem conta e sem gastar (semConta: true);
 * 3. a pergunta de antes ("Usar" / "Agora não") com os números do servidor (a cópia é pedida de novo antes);
 * 4. gasta no servidor (POST /v1/tijolos/gastar, o mesmo `alvo` não gasta duas vezes). Sem saldo lá: a folha de trava
 *    (o convidado fica "aguardando o titular", como antes). Outra recusa: o aviso;
 * 5. grava o que vai junto e roda `fazer`. Se der erro, os Tijolos do app voltam no servidor (estornarNoServidor,
 *    razão 'nao-gravou') e o erro sobe. O saldo e o extrato deste aparelho nunca mudam.
 * Devolve o mesmo formato de fazerComCusto, com noServidor: true.
 */
async function fazerComCustoNoServidor(pagamentos, acao, onde, fazer, opcoes, { mostrar, perguntar }) {
  let junto = Array.isArray(opcoes.junto) ? opcoes.junto : [];
  const vazio = {
    ok: false, custo: 0, falta: 0, saldo: null, limite: false, movimento: null, repetido: false, feito: false, resultado: undefined, avisado: false, confirmou: false, noServidor: true,
  };
  const recusar = (motivo, texto, extra = {}) => {
    if (mostrar) {
      if (extra.folha) abrirFolhaDeTrava(extra.folha);
      else aviso(texto || 'Não é possível agora.', { tipo: 'erro' });
    }
    return { ...vazio, motivo, texto, ...extra, avisado: mostrar };
  };

  // 1. Papel, permissões, obra fechada: as regras do aparelho (as mesmas do servidor, js/nucleo/gasto.js).
  const previa = await contexto(onde.obra || null);
  const d = previa.detalhe(acao);
  if (!d.ok && d.motivo !== 'tijolos' && d.motivo !== 'primeira-compra') return recusar(d.motivo, d.texto);
  if (!d.acaoTijolos) {
    // Não custa: nada vai para o servidor.
    if (junto.length) await dados.gravarVarios(junto);
    const gasto = { ...d, movimento: null, repetido: false, noServidor: true };
    const resultado = typeof fazer === 'function' ? await fazer(gasto) : undefined;
    return { ...gasto, feito: true, resultado, avisado: false, confirmou: false };
  }

  // 2. Ação paga pede conta. A exceção é a primeira obra do aparelho (PRIMEIRA_OBRA_SEM_CONTA): nasce aqui, sem
  //    gastar em lugar nenhum; quando a pessoa entrar, ela sobe para a nuvem como as outras.
  if (!(await pagamentos.contaDoServidor())) {
    if (PRIMEIRA_OBRA_SEM_CONTA && d.acaoTijolos === 'estimativa' && !onde.obra && (await primeiraObraDoAparelho())) {
      if (junto.length) await dados.gravarVarios(junto);
      const gasto = {
        ...d, ok: true, motivo: null, texto: '', custo: 0, falta: 0, movimento: null, repetido: false, noServidor: true, semConta: true,
      };
      const resultado = typeof fazer === 'function' ? await fazer(gasto) : undefined;
      return { ...gasto, feito: true, resultado, avisado: false, confirmou: false };
    }
    const contaAntes = sessao.contaAtivaId();
    try {
      await pagamentos.pedirParaEntrar('acao-paga');
    } catch (erro) {
      console.error('Não deu para abrir a folha de entrar:', erro);
    }
    if (!(await pagamentos.contaDoServidor())) {
      // A folha de entrar já disse o porquê: sem aviso a mais.
      return { ...vazio, motivo: 'sem-conta', texto: TEXTOS_DO_SERVIDOR['sem-conta'], custo: d.custo, acaoTijolos: d.acaoTijolos, avisado: mostrar };
    }
    // Ao entrar, a conta do aparelho pode ganhar o id da conta da nuvem (auth.trocarContaLocal): o que vai junto
    // foi montado antes (a obra nova com o titular de antes) e passa a apontar para a conta de agora.
    const contaAgora = sessao.contaAtivaId();
    if (junto.length && contaAntes && contaAgora && contaAntes !== contaAgora) {
      const { trocarIdNoValor } = await import('./servicos/auth.js');
      junto = junto.map((par) => ({ ...par, doc: trocarIdNoValor(par.doc, contaAntes, contaAgora) }));
    }
  }

  // 3. A pergunta de antes, com os números do servidor de agora.
  let custoAceito = typeof opcoes.custoAceito === 'number' ? opcoes.custoAceito : undefined;
  let confirmou = false;
  if (custoAceito === undefined && perguntar) {
    await pagamentos.tijolosDoServidor();
    const antes = await perguntarAntesDeGastar(acao, onde, { confirmar: perguntar });
    if (antes.cancelado) return { ...vazio, motivo: 'cancelado', texto: TEXTOS.cancelado, custo: antes.detalhe.custo, acaoTijolos: d.acaoTijolos };
    confirmou = antes.confirmou;
    custoAceito = antes.custoAceito;
  }

  // 4. Gasta no servidor.
  const g = await pagamentos.gastarNoServidor({
    acao, obra: onde.obra || null, alvo: alvoParaOServidor(d.acaoTijolos, onde.alvo), motivo: onde.motivo, custoAceito,
  });
  if (!g.ok) {
    const det = g.detalhe && typeof g.detalhe === 'object' ? g.detalhe : {};
    const custo = Number.isInteger(g.custo) ? g.custo : d.custo;
    if (g.motivo === 'tijolos' || g.motivo === 'primeira-compra') {
      const convidado = det.titulo === regras.TITULO_DO_CONVIDADO || Boolean(previa.atuante && !previa.atuante.titular);
      const falta = Number.isInteger(det.falta) ? det.falta : 0;
      const folha = g.motivo === 'primeira-compra'
        ? regras.folhaDaPrimeiraCompra({ convidado })
        : regras.folhaDeTrava({ falta, limite: det.limite === true, convidado });
      const recusa = { motivo: g.motivo, acaoTijolos: d.acaoTijolos, custo, falta, folha };
      if (folha.aguardando && onde.obra && !NAO_AGUARDAM.includes(d.acaoTijolos)) await guardarAguardando(acao, onde, recusa);
      return recusar(g.motivo, folha.texto, { custo, falta, limite: det.limite === true, folha, acaoTijolos: d.acaoTijolos, confirmou });
    }
    const chave = OBRA_FORA_DO_SERVIDOR.includes(g.motivo) ? 'nao-encontrado' : g.motivo;
    return recusar(g.motivo, TEXTOS_DO_SERVIDOR[chave] || TEXTOS[chave] || TEXTOS_DO_SERVIDOR.servidor, { custo, acaoTijolos: d.acaoTijolos, confirmou });
  }
  avisarSaldoDoServidor();
  const gasto = {
    ...d, ok: true, motivo: null, texto: '', custo: g.custo, falta: 0, saldo: Number.isInteger(g.saldo) ? g.saldo : null, movimento: g.movimento, repetido: g.repetido, noServidor: true,
  };
  if (g.repetido) {
    // Já pago (toque duplo, outra aba, outro aparelho): não faz de novo. O que ia junto e não chegou a ser gravado
    // neste aparelho entra agora (a página pode ter fechado entre o gasto e a gravação).
    if (junto.length) await gravarOQueFalta(junto);
    return { ...gasto, feito: false, resultado: undefined, avisado: false, confirmou };
  }

  // 5. Grava o que vai junto e faz. Deu erro: os Tijolos do app voltam no servidor.
  let resultado;
  try {
    if (junto.length) await dados.gravarVarios(junto);
    resultado = typeof fazer === 'function' ? await fazer(gasto) : undefined;
  } catch (erro) {
    if (g.movimento && typeof g.movimento.id === 'string') {
      try {
        await pagamentos.estornarNoServidor(g.movimento.id, opcoes.motivoDoEstorno || 'Ação que não foi gravada: Tijolos do app devolvidos');
        avisarSaldoDoServidor();
      } catch (erroDoEstorno) {
        console.error('Não deu para devolver os Tijolos do app no servidor:', erroDoEstorno);
      }
    }
    throw erro;
  }
  return { ...gasto, feito: true, resultado, avisado: false, confirmou };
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
 * grátis do mês a partir de agora. Modelo de 12/12/2026 (gratisNoCadastro): só a primeira conta do aparelho ganha os
 * grátis, uma vez; as contas de antes ficam com o que têm.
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

// ───────────────────────── Reserva de Tijolos do app (consulta online, Marco 6) ─────────────────────────
//
// A irmã de fazerComCusto para a consulta com profissional. Os Tijolos do app da consulta ficam RESERVADOS até ela
// acontecer: a reserva já tira do saldo (o saldo continua a soma do extrato e nunca fica negativo). Depois, uma vez
// só, o acerto: consome (a consulta aconteceu, ou o cliente faltou), devolve tudo (o profissional cancelou ou faltou,
// o cliente cancelou com antecedência) ou devolve uma parte (o cliente cancelou perto da hora). Quanto consome e quanto
// devolve vem das regras de js/nucleo/consultas.js. Com soPagos (o padrão, dados/rede.json: consulta.soTijolosPagos),
// só Tijolos do app comprados ou do plano pagam consulta; sem eles, abre a MESMA folha de trava das outras ações,
// com "A consulta só pode ser paga com Tijolos do app comprados ou do plano." e os botões de comprar e de ver planos.
// A consulta não é ação de obra: quem pode é a conta que entrou no app, e no "ver como" nada é reservado.

const TEXTOS_DA_RESERVA = Object.freeze({
  'sem-conta': TEXTOS['sem-conta'],
  'ver-como': 'No "ver como" nada é reservado: os Tijolos do app são de quem entrou no app.',
  quantidade: 'A consulta precisa de um número inteiro de Tijolos do app.',
  'sem-alvo': 'Falta dizer qual é a consulta.',
  'vaga-ocupada': 'Este horário acabou de ser marcado por outra pessoa. Escolha outro horário.',
  'sem-reserva': 'Não há Tijolos do app reservados para esta consulta.',
});

function negarReserva(motivo, extra = {}) {
  return {
    ok: false, motivo, texto: TEXTOS_DA_RESERVA[motivo] || 'Não é possível agora.', custo: 0, falta: 0, saldo: 0, saldoPago: 0, folha: null,
    confirmar: false, avisoDoCiclo: null, jaReservada: null, movimento: null, repetido: false, ...extra,
  };
}

/** O dia de um horário 'AAAA-MM-DDTHH:MM' (relógio do app), ou null. */
function diaDoHorario(momento) {
  const [dia] = String(momento || '').split('T');
  return ehDia(dia) ? dia : null;
}

/** A conta de agora (sem gravar nada): saldo pago, trava, pergunta e aviso do fim do ciclo. */
async function previaDaReserva(conta, pedido) {
  const movimentos = await extrato(conta.id);
  const hoje = tempo.diaLocal();
  const quantidade = Number(pedido.quantidade);
  const r = regras.podeReservar(movimentos, quantidade, { hoje, diaDe, soPagos: pedido.soPagos !== false });
  if (r.motivo === 'quantidade') return negarReserva('quantidade');
  const diaDaConsulta = diaDoHorario(pedido.inicio);
  const avisoDoCiclo = diaDaConsulta ? regras.avisoDoCicloDaReserva(movimentos, quantidade, diaDaConsulta, hoje, diaDe) : null;
  const jaReservada = pedido.alvo ? regras.reservaDoAlvo(movimentos, String(pedido.alvo)) : null;
  if (!r.ok) {
    const folha = regras.folhaDaReserva(r);
    return negarReserva('tijolos', {
      texto: folha.texto, folha, custo: quantidade, falta: r.falta, saldo: r.saldo, saldoPago: r.saldoPago, avisoDoCiclo, jaReservada,
    });
  }
  return {
    ok: true, motivo: null, texto: '', custo: quantidade, falta: 0, saldo: r.saldo, saldoPago: r.saldoPago, folha: null,
    confirmar: regras.pedeConfirmacao(quantidade, r.saldoPago), avisoDoCiclo, jaReservada, movimento: null, repetido: false,
  };
}

/**
 * A conta que entrou pode reservar os Tijolos do app desta consulta? Só confere: não grava nada.
 * @param {{quantidade: number, alvo?: string, inicio?: string, soPagos?: boolean}} pedido quantidade: os Tijolos do
 *   app da consulta (consultas.js: consulta.tijolos); alvo: 'consultas/<id>'; inicio: o horário da consulta
 *   ('AAAA-MM-DDTHH:MM'), para o aviso do fim do ciclo; soPagos: false deixa os grátis do mês pagarem (o padrão, true,
 *   é o de dados/rede.json)
 * @returns {Promise<{ok: boolean, motivo: null|'sem-conta'|'ver-como'|'quantidade'|'tijolos', texto: string, custo: number,
 *   falta: number, saldo: number, saldoPago: number, folha: object|null, confirmar: boolean,
 *   avisoDoCiclo: {quantidade: number, vence: string, texto: string}|null, jaReservada: object|null}>}
 *   folha: com motivo 'tijolos', a folha de trava ("Faltam N Tijolos do app", a frase da consulta, os botões);
 *   confirmar: a reserva usa metade do saldo pago ou mais (reservarComCusto pergunta); avisoDoCiclo: a tela mostra
 *   antes de marcar (Tijolos do app do plano que vencem antes do dia da consulta); jaReservada: a reserva desta
 *   consulta que já está no extrato
 */
export async function podeReservar(pedido = {}) {
  const conta = await sessao.contaAtiva();
  if (!conta) return negarReserva('sem-conta');
  if (sessao.emVerComo()) return negarReserva('ver-como');
  return previaDaReserva(conta, pedido);
}

/**
 * Reserva os Tijolos do app da consulta e grava o movimento no extrato da conta que entrou. Antes, grava a renovação
 * do mês que falta. A conferência (o saldo pago cobre? esta consulta já tem reserva? a vaga do profissional está
 * livre?) e a gravação acontecem na MESMA transação: toque duplo, outra aba ou dois clientes no mesmo horário não
 * reservam duas vezes. Com o mesmo `alvo`, a reserva acontece UMA vez: chamar de novo devolve ok: true, repetido: true
 * e a reserva que já existia.
 * O texto do extrato é sempre "Reservado para a consulta de DD/MM às HH:MM" (sem nome de pessoa).
 * @param {{quantidade: number, alvo: string, inicio?: string, vaga?: string, soPagos?: boolean}} pedido
 *   vaga: a vaga do profissional ('<id do profissional>/<inicio>', consultas.js: vagaDaConsulta); sem ela, não confere
 * @param {{junto?: {colecao: string, doc: object}[]}} [extras] documentos gravados na MESMA transação (a consulta):
 *   ou entra a reserva com eles, ou nada entra
 * @returns {Promise<object>} o mesmo formato de podeReservar, mais movimento (a reserva) e repetido; motivo
 *   'vaga-ocupada' quando outra pessoa marcou o horário antes
 */
export function reservar(pedido = {}, extras = {}) {
  return emFila(async () => {
    const alvo = typeof pedido.alvo === 'string' ? pedido.alvo : '';
    const quantidade = Number(pedido.quantidade);
    if (!alvo) return negarReserva('sem-alvo');
    if (!Number.isInteger(quantidade) || quantidade <= 0) return negarReserva('quantidade');
    const conta = await sessao.contaAtiva();
    if (!conta) return negarReserva('sem-conta');
    if (sessao.emVerComo()) return negarReserva('ver-como');
    const junto = Array.isArray(extras.junto) ? extras.junto : [];
    const soPagos = pedido.soPagos !== false;
    const vaga = typeof pedido.vaga === 'string' && pedido.vaga ? pedido.vaga : null;
    for (let volta = 0; volta < VOLTAS_DO_GASTO; volta += 1) {
      await renovarAgora(conta.id);
      const previa = await previaDaReserva(conta, pedido);
      if (previa.jaReservada) {
        return { ...previa, ok: true, motivo: null, texto: '', custo: 0, falta: 0, folha: null, movimento: previa.jaReservada, repetido: true };
      }
      if (!previa.ok) return previa;
      const hoje = tempo.diaLocal();
      const linha = regras.movimento({
        id: dados.novoId(),
        conta: conta.id,
        obra: null,
        tipo: 'reserva',
        acao: regras.ACAO_DA_CONSULTA,
        quantidade: -quantidade,
        motivo: regras.textoDaReserva(pedido.inicio),
        alvo,
        soPagos,
        vaga,
        quemNome: conta.nome || '',
        criadoEm: tempo.agora(),
      });
      let jaFeita = null;
      let ocupada = null;
      // Com a vaga, a conferência lê também os movimentos de outras contas que seguram a mesma vaga.
      const onde = vaga ? (m) => m.conta === conta.id || m.vaga === vaga : { conta: conta.id };
      const r = await dados.gravarSeConferir({ colecao: 'tijolos', onde }, (docs) => {
        const vivos = docs.filter((m) => !m.removido);
        const daConta = vivos.filter((m) => m.conta === conta.id);
        jaFeita = regras.reservaDoAlvo(daConta, alvo);
        if (jaFeita) return false;
        ocupada = vaga ? regras.vagaOcupada(vivos, vaga) : null;
        if (ocupada) return false;
        // Um vencimento gravado depois deste instante (outra aba, na virada do dia) mudaria de onde a reserva sai.
        if (daConta.some((m) => m.tipo === 'vencimento' && String(m.criadoEm) > String(linha.criadoEm))) return false;
        return regras.podeReservar(daConta, quantidade, { hoje, diaDe, soPagos }).ok;
      }, [{ colecao: 'tijolos', doc: linha }, ...junto]);
      if (r.gravou) {
        return { ...previa, saldo: previa.saldo - quantidade, saldoPago: previa.saldoPago - quantidade, movimento: r.docs[0], repetido: false };
      }
      if (jaFeita) return { ...previa, custo: 0, movimento: jaFeita, repetido: true };
      if (ocupada) return negarReserva('vaga-ocupada', { custo: quantidade });
      // O extrato mudou entre a conta e a gravação: confere tudo de novo.
    }
    throw new Error('Não deu para reservar os Tijolos do app agora. Tente de novo.');
  });
}

/**
 * O acerto da reserva de uma consulta, uma vez só: consome o que a consulta usou e devolve o resto para os mesmos
 * baldes de onde saiu (primeiro os comprados, depois os do plano). O que volta do plano depois do fim do ciclo vence na
 * hora (um vencimento no extrato). Antes, grava a renovação do mês que falta da conta da reserva. A conferência ("a
 * reserva ainda está aberta?") e a gravação acontecem na MESMA transação, com ids fixos: tocar duas vezes, outra aba ou
 * recarregar no meio não acertam duas vezes (a segunda vez devolve repetido: true).
 * @param {string} alvo a chave da consulta ('consultas/<id>')
 * @param {{devolver: number|'tudo', inicio?: string}} acerto devolver: quantos Tijolos do app voltam (o resto é
 *   consumido; consultas.js: transicao(...).tijolos.devolver); inicio: o horário da consulta, para o texto do extrato
 * @param {{junto?: {colecao: string, doc: object}[]}} [extras] documentos gravados na MESMA transação (a consulta com a
 *   situação nova, o recebimento do profissional)
 * @returns {Promise<{ok: boolean, motivo: string|null, texto: string, repetido: boolean,
 *   acerto: {consumir: number, devolver: number, vence: number}|null, movimentos: object[], situacao: object|null}>}
 *   situacao: regras.situacaoDaReserva depois do acerto
 */
export function acertarReserva(alvo, acerto = {}, extras = {}) {
  return emFila(async () => {
    const chave = typeof alvo === 'string' ? alvo : '';
    if (!chave) return { ...negarReserva('sem-alvo'), acerto: null, movimentos: [], situacao: null };
    const quem = await sessao.contaAtiva();
    if (!quem) return { ...negarReserva('sem-conta'), acerto: null, movimentos: [], situacao: null };
    if (sessao.emVerComo()) return { ...negarReserva('ver-como'), acerto: null, movimentos: [], situacao: null };
    const devolver = acerto.devolver === 'tudo' ? 'tudo' : Number(acerto.devolver);
    if (devolver !== 'tudo' && (!Number.isInteger(devolver) || devolver < 0)) return { ...negarReserva('quantidade'), acerto: null, movimentos: [], situacao: null };
    const junto = Array.isArray(extras.junto) ? extras.junto : [];
    for (let volta = 0; volta < VOLTAS_DO_GASTO; volta += 1) {
      const achada = (await dados.listar('tijolos', { onde: { alvo: chave } })).find((m) => !m.removido && regras.TIPOS_DA_RESERVA.includes(m.tipo));
      if (!achada) return { ...negarReserva('sem-reserva'), acerto: null, movimentos: [], situacao: null };
      await renovarAgora(achada.conta);
      const movimentos = await extrato(achada.conta);
      const antes = regras.situacaoDaReserva(movimentos, chave);
      if (!antes) return { ...negarReserva('sem-reserva'), acerto: null, movimentos: [], situacao: null };
      if (!antes.aberta) return { ok: true, motivo: null, texto: '', repetido: true, acerto: null, movimentos: [], situacao: antes };
      const hoje = tempo.diaLocal();
      const conta = regras.acertoDaReserva(movimentos, antes.reserva, devolver, hoje, diaDe);
      const linhas = regras.movimentosDoAcerto({ reserva: antes.reserva, acerto: conta, criadoEm: tempo.agora(), inicio: acerto.inicio, quemNome: antes.reserva.quemNome || '' });
      const esperado = JSON.stringify(conta);
      let jaAcertada = null;
      const r = await gravarNoExtrato(achada.conta, (vivos) => {
        const agora = regras.situacaoDaReserva(vivos, chave);
        if (!agora) return false;
        if (!agora.aberta) {
          jaAcertada = agora;
          return false;
        }
        if (vivos.some((m) => m.tipo === 'vencimento' && linhas.length && String(m.criadoEm) > String(linhas[0].criadoEm))) return false;
        return JSON.stringify(regras.acertoDaReserva(vivos, agora.reserva, devolver, hoje, diaDe)) === esperado;
      }, [...linhas.map((doc) => ({ colecao: 'tijolos', doc })), ...junto]);
      if (r.gravou) {
        const gravados = r.docs.slice(0, linhas.length);
        return { ok: true, motivo: null, texto: '', repetido: false, acerto: conta, movimentos: gravados, situacao: regras.situacaoDaReserva([...movimentos, ...gravados], chave) };
      }
      if (jaAcertada) return { ok: true, motivo: null, texto: '', repetido: true, acerto: null, movimentos: [], situacao: jaAcertada };
    }
    throw new Error('Não deu para acertar os Tijolos do app da consulta agora. Tente de novo.');
  });
}

/** A consulta aconteceu (ou o cliente faltou): a reserva inteira vira gasto. Veja acertarReserva. */
export function consumirReserva(alvo, extras = {}) {
  return acertarReserva(alvo, { devolver: 0, inicio: extras.inicio }, extras);
}

/** Devolve a reserva, toda ('tudo', o padrão) ou em parte (o resto é consumido). Veja acertarReserva. */
export function devolverReserva(alvo, quantidade = 'tudo', extras = {}) {
  return acertarReserva(alvo, { devolver: quantidade, inicio: extras.inicio }, extras);
}

/**
 * A porta da consulta paga com Tijolos do app (irmã de fazerComCusto, com a mesma folha de trava):
 * 1. pergunta antes, com "Reservar" e "Agora não", quando a reserva usa metade do saldo pago ou mais, ou quando parte
 *    dos Tijolos do app sai de um lote do plano que vence antes do dia da consulta (o aviso do fim do ciclo vai junto).
 *    "Agora não" não grava nada (motivo 'cancelado');
 * 2. reserva com `reservar` (na mesma transação dos documentos de `junto`);
 * 3. sem Tijolos do app pagos que bastem, nada acontece e abre a folha de trava ("Faltam N Tijolos do app", "A consulta
 *    só pode ser paga com Tijolos do app comprados ou do plano.", "Comprar Tijolos do app", "Ver planos"). Outra
 *    recusa (sem conta, "ver como", horário que outra pessoa marcou) aparece como aviso;
 * 4. com a reserva feita, roda `fazer(reserva)`. Se `fazer` der erro, a reserva volta inteira e o erro sobe.
 * Com o mesmo `alvo`, a reserva acontece uma vez só: `fazer` não roda de novo e a resposta vem com `repetido: true`.
 * @param {{quantidade: number, alvo: string, inicio?: string, vaga?: string, soPagos?: boolean}} pedido veja reservar
 * @param {(reserva: object) => any} [fazer]
 * @param {{mostrar?: boolean, junto?: {colecao: string, doc: object}[], confirmar?: Function}} [opcoes] como em
 *   fazerComCusto (a pergunta traz também `aviso`: o aviso do fim do ciclo, ou null)
 * @returns {Promise<object>} o que reservar devolveu, mais feito, resultado, avisado e confirmou
 */
export async function reservarComCusto(pedido = {}, fazer = null, opcoes = {}) {
  const naTela = typeof document !== 'undefined';
  const mostrar = opcoes.mostrar !== false && naTela;
  const perguntar = typeof opcoes.confirmar === 'function' ? opcoes.confirmar : (mostrar ? confirmarGasto : null);
  let confirmou = false;
  if (perguntar) {
    const previa = await emFila(async () => {
      const conta = await sessao.contaAtiva();
      if (conta && !sessao.emVerComo()) await renovarAgora(conta.id);
      return podeReservar(pedido);
    });
    if (previa.ok && !previa.jaReservada && (previa.confirmar || previa.avisoDoCiclo)) {
      const texto = regras.confirmacaoDaReserva({ custo: previa.custo, saldo: previa.saldoPago, aviso: previa.avisoDoCiclo });
      const pergunta = { ...texto, custo: previa.custo, saldo: previa.saldoPago, limite: false, aviso: previa.avisoDoCiclo };
      if (!(await perguntar(pergunta))) {
        return { ...previa, ok: false, motivo: 'cancelado', texto: TEXTOS.cancelado, movimento: null, repetido: false, feito: false, resultado: undefined, avisado: false, confirmou: false };
      }
      confirmou = true;
    }
  }
  const reserva = await reservar(pedido, { junto: opcoes.junto });
  if (!reserva.ok) {
    if (mostrar) {
      if (reserva.folha) abrirFolhaDeTrava(await folhaParaATela(reserva.folha));
      else aviso(reserva.texto || 'Não é possível agora.', { tipo: 'erro' });
    }
    return { ...reserva, feito: false, resultado: undefined, avisado: mostrar, confirmou };
  }
  if (reserva.repetido) return { ...reserva, feito: false, resultado: undefined, avisado: false, confirmou };
  let resultado;
  try {
    resultado = typeof fazer === 'function' ? await fazer(reserva) : undefined;
  } catch (erro) {
    await acertarReserva(String(pedido.alvo), { devolver: 'tudo', inicio: pedido.inicio });
    throw erro;
  }
  return { ...reserva, feito: true, resultado, avisado: false, confirmou };
}
