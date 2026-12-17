// As perguntas e sugestões da hora certa nas telas de outras frentes (docs/inicio-do-app.md, seção 6), ligadas de
// fora. Enquanto a calculadora (js/telas/inicio/calculadora.js), a tela inicial (js/telas/inicio.js) e "Obras em que
// trabalho" (js/telas/pessoas.js) não chamam a pergunta rápida elas mesmas (pedidos da junção em docs/PROGRESSO.md),
// esta peça põe uma caixa vazia na tela já desenhada e chama perguntarNaHora no momento certo:
// - tela inicial, embaixo do resultado da calculadora: avisa 'calculou' (o cadastro se completa com o uso) e mostra
//   'primeiro-preco' (só quando o preço muda com o estado) ou, se nada apareceu, 'depois-do-resultado';
// - tela inicial, embaixo da grade dos grupos: 'tela-inicial' (as sugestões de um toque), uma por visita, depois da
//   conferência do perfil;
// - "Obras em que trabalho", no alto: 'algo-de-profissional';
// - o Resumo da obra sem estado, embaixo da faixa de custo: 'primeiro-preco' (o estado respondido vai para a obra).
// Uma por tela: com um cartão à vista, o outro momento não mostra nada. Quem decide SE e QUAL pergunta cabe são as
// regras de js/nucleo/perfil.js (perguntaDaVez); o cartão que aparece sozinho não pega o foco (o título é anunciado
// ao leitor de tela). A tela que já tiver a própria caixa ([data-pergunta-da-vez]) manda: esta peça não faz nada nela.
// Provisório: quando a junção ligar as telas, elas chamam js/perfil.js direto e esta peça sai.
//
// js/app.js chama ligarNaTela depois de cada tela desenhada. Em "ver como", sem conta ou com o perfil desligado (o
// interruptor dos testes, seção 12.1), nada. Ao terminar, marca #tela com data-perguntas-prontas = a vez da tela
// (os testes esperam por isto antes de mexer no perfil).

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import * as precos from '../servicos/precos.js';
import { ligado, perguntarNaHora, qualPergunta, avisar, conferirUmaVez, garantirEstilo, esvaziarCaixa } from './pergunta-rapida.js';
import { lugarDoPerfilAgora } from '../perfil.js';
import { EVENTO_DE_REFAZER } from './inicio/calculadora.js';
import { AREA_DE_LAZER_DO_CAMINHO } from '../nucleo/calculadora.js';

// O tipo que diz "área de lazer" ao perfil (objetivoPeloTipo: uma-area).
const TIPO_DA_AREA_DE_LAZER = 'area-gourmet';

// O que já apareceu NESTA visita da tela (o redesenho da mesma tela mostra o mesmo cartão de novo, sem contar outra vez)
// e, por caixa, a pergunta seguinte em curso (o ofício depois de "Profissional da construção"): a tela que se redesenha
// quando o perfil muda ("Obras em que trabalho" olha a coleção contas) desenha de novo o cartão que estava na caixa,
// em vez de deixá-lo sumir no meio da resposta (achado do fiscal).
let visita = { rota: null, apareceu: [], emCurso: {} };
// Os vigias da tela de antes (o resultado da calculadora): saem quando outra tela é desenhada.
const vigias = new Set();

/** O preço de referência muda com o estado? (desde a junção do MVP, etapa B, sim): a pergunta do estado aparece. */
const precoPorEstado = () => precos.porEstado === true;

function lembrar(r) {
  if (r && !visita.apareceu.includes(r.id)) visita.apareceu.push(r.id);
}

/**
 * As opções de perguntarNaHora para a caixa `nome` nesta visita: o que já apareceu, a pergunta seguinte em curso e o
 * aviso da resposta, que guarda a seguinte (ou a tira, quando a pessoa respondeu ou pulou a última).
 */
function daVisita(nome, mais = {}) {
  const v = visita; // a resposta que chega depois que a pessoa saiu da tela não mexe na visita da tela nova
  const depois = typeof mais.aoResponder === 'function' ? mais.aoResponder : null;
  return {
    ...mais,
    apareceu: v.apareceu,
    emCurso: v.emCurso[nome] || null,
    aoResponder: (r) => {
      v.emCurso[nome] = r && r.seguinte ? r.seguinte : null;
      if (depois) depois(r);
    },
  };
}

function novaCaixa(nome) {
  const caixa = document.createElement('div');
  caixa.className = 'pnt-caixa';
  caixa.hidden = true;
  caixa.setAttribute('data-perguntas-nas-telas', nome);
  return caixa;
}

/** Algum cartão desta peça (ou da tela) já está à vista, fora de `caixa`? Uma pergunta por tela. */
function outroCartaoAVista(tela, caixa) {
  // A linha "Sem medidas? Medir pela foto" não é cartão: não segura as perguntas.
  return [...tela.querySelectorAll('[data-perguntas-nas-telas]:not([data-perguntas-nas-telas="sem-medida"]), [data-pergunta-da-vez]')]
    .some((c) => c !== caixa && !c.hidden && c.childElementCount > 0);
}

/** As medidas da calculadora à vista estão todas vazias? */
function medidasVazias(calc) {
  const campos = [...calc.querySelectorAll('[data-calc-valor]')].filter((el) => el.offsetParent !== null);
  return campos.length > 0 && campos.every((el) => !String(el.value || '').trim());
}

/**
 * O tipo de obra da conta (o rascunho que a calculadora grava antes de calcular). No caminho "Só uma área" a área de
 * lazer usa o tipo da casa (AREA_DE_LAZER_DO_CAMINHO, com a casa que já existe fora da conta): para o perfil ela é
 * uma área (dados/perguntas-iniciais.json, objetivoPeloTipo), não uma casa nova (junção do MVP, etapa B).
 */
function tipoDaCalculadora() {
  const guardado = dados.local.ler('calculadora');
  const entrada = guardado && typeof guardado === 'object' && guardado.conta === sessao.contaAtivaId() ? guardado.entrada : null;
  if (!entrada || typeof entrada.tipo !== 'string') return null;
  if (entrada.soUmaArea === true && entrada.tipo === AREA_DE_LAZER_DO_CAMINHO) return TIPO_DA_AREA_DE_LAZER;
  return entrada.tipo;
}

/**
 * Liga as perguntas da hora certa na tela que acabou de ser desenhada.
 * @param {{rota: string, tela: HTMLElement, vez: number|string, redesenho?: boolean}} o tela: #tela; redesenho: a
 *   mesma tela desenhada de novo (ctx.atualizar), que mantém o que já apareceu nesta visita
 */
export async function ligarNaTela({ rota, tela, vez, redesenho = false } = {}) {
  for (const v of vigias) v.disconnect();
  vigias.clear();
  if (!redesenho || visita.rota !== rota) visita = { rota, apareceu: [], emCurso: {} };
  if (!tela) return;
  const ainda = () => tela.isConnected && tela.dataset.vez === String(vez);
  try {
    if (ligado('perfil') && sessao.contaAtivaId() && !sessao.emVerComo() && !tela.querySelector('[data-pergunta-da-vez]')) {
      if (rota === 'inicio') await ligarNoInicio(tela, ainda);
      else if (rota === 'obras-em-que-trabalho') await ligarNoTrabalho(tela, ainda);
      else if (ROTA_DO_RESUMO.test(rota)) await ligarNoResumo(tela, ainda, rota.slice('obra-'.length));
    }
  } catch (erro) {
    console.warn('As perguntas da hora certa não entraram nesta tela:', erro);
  } finally {
    if (ainda()) tela.dataset.perguntasProntas = String(vez);
  }
}

async function ligarNoInicio(tela, ainda) {
  garantirEstilo();
  const calc = tela.querySelector('section[data-calculadora]');
  const saida = calc ? calc.querySelector('[data-calc-resultado]') : null;

  // Embaixo do resultado: o que a conta diz e, no máximo, um cartão.
  let primeiro = null;
  const estaVisita = visita;
  let caixaSemMedida = null; // "Sem medidas? Medir pela foto" (abaixo): sai quando a pessoa digita ou o resultado chega
  const fecharSemMedida = () => {
    if (caixaSemMedida && caixaSemMedida.childElementCount) {
      caixaSemMedida.replaceChildren();
      caixaSemMedida.hidden = true;
    }
    // A linha discreta que saiu sozinha não segura a pergunta do primeiro preço (uma por tela vale para os cartões
    // à vista): ela sai da lista do que apareceu nesta visita.
    const i = estaVisita.apareceu.indexOf('medidas');
    if (i >= 0) estaVisita.apareceu.splice(i, 1);
  };
  if (saida) {
    const caixa = novaCaixa('resultado');
    saida.after(caixa);
    let visto = null;
    const olhar = () => {
      const resultado = saida.querySelector('[data-calc-saida]');
      if (!resultado) {
        // O resultado saiu (a pessoa mudou uma medida): o cartão sai junto; volta com o próximo resultado.
        visto = null;
        caixa.replaceChildren();
        caixa.hidden = true;
        return null;
      }
      if (resultado === visto) return null;
      visto = resultado;
      fecharSemMedida();
      // A caixa volta para embaixo do resultado (a sugestão do estado a leva para junto do total, dentro do resultado
      // de antes, que pode ter saído com ele).
      if (caixa.previousElementSibling !== saida) {
        caixa.replaceChildren();
        caixa.hidden = true;
        saida.after(caixa);
      }
      return depoisDoResultado(caixa, tela, ainda, saida).catch((erro) => console.warn('Pergunta embaixo do resultado:', erro));
    };
    const vigia = new MutationObserver(() => { olhar(); });
    vigia.observe(saida, { childList: true });
    vigias.add(vigia);
    primeiro = olhar(); // o resultado que já veio desenhado (o rascunho da calculadora)
  }

  // Embaixo das medidas e do "Calcular", com as medidas vazias (junção do MVP, etapa B): uma linha discreta "Sem
  // medidas? Medir pela foto" (a tela de medir; "Usar na calculadora" volta com a medida no campo certo). Antes era o
  // cartão "Já tem as medidas?", de 196 px, que em 360 × 640 empurrava o "Calcular" para baixo da dobra (achado da
  // conferência da etapa B); a linha vem logo depois do botão, para não empurrar nada. Começar a digitar ou o
  // resultado tiram a linha. Não é pergunta: não conta como cartão à vista.
  const miolo = calc ? calc.querySelector('[data-calc-miolo]') : null;
  if (miolo && !primeiro && medidasVazias(calc)) {
    const caixa = novaCaixa('sem-medida');
    caixaSemMedida = caixa;
    (calc.querySelector('[data-acao-principal]') || miolo).after(caixa);
    const linha = document.createElement('p');
    linha.className = 'pnt-sem-medida';
    linha.setAttribute('data-sem-medida-linha', '');
    linha.append('Sem medidas? ');
    const link = document.createElement('a');
    link.className = 'pnt-link';
    link.href = '#medir';
    link.textContent = 'Medir pela foto';
    linha.append(link);
    caixa.append(linha);
    caixa.hidden = false;
    calc.addEventListener('input', (evento) => {
      const el = evento.target;
      if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-valor') && el.value.trim()) fecharSemMedida();
    });
  }

  // Embaixo da grade dos grupos (a calculadora e os 8 grupos ficam no alto, sem nada no meio): as sugestões, uma por
  // visita, depois da conferência do perfil (a sugestão que a conferência acabou de criar já aparece nesta abertura).
  // Na tela inicial única (com obra), a calculadora inteira fica recolhida: as sugestões vão embaixo dos 5 atalhos.
  const calcAVista = calc && !calc.closest('[hidden]') ? calc : null;
  const depoisDe = tela.querySelector('[data-grade-dos-grupos]') || tela.querySelector('[data-atalhos]') || calcAVista || tela.querySelector('[data-painel-da-obra]');
  const caixa = novaCaixa('tela-inicial');
  if (depoisDe) depoisDe.after(caixa);
  else (tela.querySelector('[data-inicio]') || tela.firstElementChild || tela).prepend(caixa);
  await Promise.all([conferirUmaVez(), primeiro]);
  if (!ainda() || outroCartaoAVista(tela, caixa)) return;
  // "Usar MG" com um resultado à vista: a conta se refaz com o preço de referência do estado, como na pergunta do
  // estado embaixo do resultado (reconferência da etapa B, achado 12).
  lembrar(await perguntarNaHora(caixa, 'tela-inicial', daVisita('tela-inicial', { aoDecidir: refazerSeUsouOEstado(tela) })));
}

/** Refaz a conta da calculadora à vista (EVENTO_DE_REFAZER; sem resultado na tela, a calculadora não faz nada). */
function refazerAConta(tela) {
  const calc = tela.querySelector('section[data-calculadora]');
  if (calc && calc.isConnected) calc.dispatchEvent(new CustomEvent(EVENTO_DE_REFAZER));
}

/** aoDecidir da sugestão: "Usar MG" (o estado) refaz a conta com o preço de referência do estado. */
function refazerSeUsouOEstado(tela) {
  return (r) => {
    if (r && r.usou && r.sugestao === SUGESTAO_DO_ESTADO) refazerAConta(tela);
  };
}

// A sugestão de um toque do estado ("Usar MG como seu estado?"), deduzida das obras da conta.
const SUGESTAO_DO_ESTADO = 'sugestao-estado';

async function depoisDoResultado(caixa, tela, ainda, saida) {
  const tipoDaObra = tipoDaCalculadora();
  if (tipoDaObra) await avisar({ tipo: 'calculou', tipoDaObra });
  if (!ainda() || !caixa.isConnected) return;
  // A sugestão do estado que a tela inicial mostrou embaixo dos grupos, longe do resultado (reconferência da etapa B,
  // achado 12: "Usar MG" ficava 800 px abaixo do total e não refazia a conta): com o resultado à vista, ela vem para
  // junto dele ("É em MG? Usar MG"), sem contar outra vez; o toque refaz a conta com o preço de referência do estado.
  const embaixoDosGrupos = tela.querySelector('[data-perguntas-nas-telas="tela-inicial"]');
  if (embaixoDosGrupos && embaixoDosGrupos.querySelector(`[data-sugestao="${SUGESTAO_DO_ESTADO}"]`)) {
    esvaziarCaixa(embaixoDosGrupos);
    lembrar({ id: SUGESTAO_DO_ESTADO });
  }
  if (outroCartaoAVista(tela, caixa)) return;
  // O estado respondido (leva.recalcula) ou a sugestão do estado usada: a conta se refaz com o preço de referência do
  // estado, no mesmo lugar.
  const refazer = (resposta) => {
    if (resposta && resposta.leva && resposta.leva.recalcula === true) refazerAConta(tela);
  };
  const doPreco = daVisita('resultado', {
    tem: { precoPorEstado: precoPorEstado() }, aoResponder: refazer, aoDecidir: refazerSeUsouOEstado(tela), noResultado: true,
  });
  // A sugestão do estado ("É em MG? Usar MG", pequena) fica junto do total: logo depois da linha de onde vem o preço.
  // A pergunta do estado com a lista (grande) fica embaixo do resultado, sem esconder nada dele.
  const vez = await qualPergunta('primeiro-preco', doPreco).catch(() => null);
  const origem = saida ? saida.querySelector('[data-calc-saida] [data-calc-origem]') : null;
  if (vez && vez.tipo === 'sugestao' && vez.id === SUGESTAO_DO_ESTADO && origem) origem.after(caixa);
  let r = await perguntarNaHora(caixa, 'primeiro-preco', doPreco);
  // "Para um cliente" (ou "Para a minha obra"): o botão principal do resultado muda (calculadora.contaParaCliente), e
  // a conta se redesenha no mesmo lugar.
  const doResultado = daVisita('resultado', {
    aoResponder: (resposta) => { if (resposta && resposta.pergunta === 'para-quem' && !resposta.pulou) refazerAConta(tela); },
  });
  if (!r && ainda()) r = await perguntarNaHora(caixa, 'depois-do-resultado', doResultado);
  lembrar(r);
}

// O Resumo da obra (obra-<id>, sem aba): a primeira vez que a obra mostra preço.
const ROTA_DO_RESUMO = /^obra-[a-z0-9]+$/;

/**
 * A obra que nasceu sem estado (pela frase, sem o perfil saber o estado: achado 13 da junção B) mostra o preço de loja
 * de exemplo. Na primeira vez que o Resumo mostra o preço, embaixo da faixa de custo, a mesma pergunta de um toque da
 * calculadora ('primeiro-preco': o estado, ou a sugestão "Usar MG como seu estado?"). Respondida, o estado (e a cidade,
 * se veio) entra no perfil e na obra, e na casa dela quando ainda não tem; o Resumo se refaz com o preço do estado.
 * Só para quem criou a obra e vê preço; nunca na obra de exemplo nem nas do pacote.
 */
async function ligarNoResumo(tela, ainda, obraId) {
  const faixa = tela.querySelector('[data-faixa]');
  if (!faixa) return; // quem não vê preço não vê a pergunta do preço
  const obra = await dados.ler('obras', obraId).catch(() => null);
  if (!obra || obra.removido === true || obra.uf || obra.exemplo === true || obra.pacote === true || obra.titular !== sessao.contaAtivaId()) return;
  if (!ainda() || !faixa.isConnected) return;
  garantirEstilo();
  const caixa = novaCaixa('obra-sem-estado');
  // Na tela Estimativa (js/telas/obra/estimativa.js) a pergunta tem lugar marcado, depois de "Iniciar a obra": dentro
  // do cartão do preço, a lista de estados empurrava a planta, o 3D e o botão de iniciar para longe do preço.
  const lugar = tela.querySelector('[data-lugar-da-pergunta-do-preco]');
  if (lugar) lugar.append(caixa);
  else faixa.after(caixa);
  const levarParaAObra = async () => {
    try {
      const lugar = await lugarDoPerfilAgora();
      if (!lugar.uf) return;
      const atual = await dados.ler('obras', obraId);
      if (!atual || atual.uf) return;
      const cidade = atual.cidade ? {} : (lugar.cidade ? { cidade: lugar.cidade } : {});
      await dados.alterar('obras', obraId, { uf: lugar.uf, ...cidade });
      const casa = atual.casa ? await dados.ler('casas', atual.casa).catch(() => null) : null;
      if (casa && casa.removido !== true && !casa.uf) await dados.alterar('casas', casa.id, { uf: lugar.uf, ...(casa.cidade ? {} : cidade) });
    } catch (erro) {
      console.warn('O estado não entrou na obra agora:', erro);
    }
  };
  lembrar(await perguntarNaHora(caixa, 'primeiro-preco', daVisita('obra', {
    tem: { precoPorEstado: precoPorEstado() },
    aoResponder: (r) => { if (r && !r.pulou) levarParaAObra(); },
    aoDecidir: (r) => { if (r && r.usou) levarParaAObra(); },
  })));
}

async function ligarNoTrabalho(tela, ainda) {
  garantirEstilo();
  const conteudo = tela.querySelector(':scope > .tela-conteudo') || tela;
  const caixa = novaCaixa('algo-de-profissional');
  conteudo.prepend(caixa);
  if (!ainda()) return;
  lembrar(await perguntarNaHora(caixa, 'algo-de-profissional', daVisita('algo-de-profissional')));
}
