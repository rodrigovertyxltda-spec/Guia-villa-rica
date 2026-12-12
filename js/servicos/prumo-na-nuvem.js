// Liga o cliente do Prumo (js/servicos/prumo.js) ao cliente do servidor (js/servicos/auth.js): junção C0, seção 9 dos
// pedidos da frente Prumo (docs/prumo-servidor.md, "No app").
// - chamar: a chamada autenticada do cliente do servidor (o token vai só no cabeçalho, nunca no caminho nem no corpo);
// - temServidor: o modo servidor (o endereço em dados/instalacao.json);
// - temConta: o id da conta da nuvem deste aparelho (a conta do aparelho não conta);
// - rotaDeEntrar: 'entrar-na-nuvem' (js/telas/entrar.js), que abre a folha do número e volta para a tela de onde veio;
// - politica: a rota da política de privacidade, do campo `politica` de dados/instalacao.json. Sem ela, o Prumo não
//   aparece em lugar nenhum. No link publicado (sem servidor e sem política) nada do Prumo aparece.
// - prumoNoServidor: o campo `prumo` de GET /v1/status (o módulo do Prumo montado e o cálculo ligado). Com o Prumo
//   desligado no servidor, nada do Prumo aparece no app, mesmo com a política (prumoNoServidor, abaixo);
// - contaApagada: a conta da nuvem deste aparelho foi apagada (auth.contaApagadaNaNuvem): o Prumo some do app e a
//   tela dele diz só isso, sem "Entrar".
// - demonstração (chave `prumoDemo` de dados/instalacao.json, SÓ sem servidor): o cliente do Prumo recebe a `chamar` de
//   js/servicos/prumo-demonstracao.js (carregado só então), com os números fixos de dados/prumo-demo.json. A política
//   aponta para "Dúvidas sobre o Prumo" (ROTA_DA_POLITICA_NA_DEMONSTRACAO: o texto de "Quem vê?" que o app já tem; a
//   demonstração não traz texto legal). Nada sai do aparelho. Com servidor, a chave é ignorada.
// Entrar na nuvem pergunta logo as autorizações (temAutorizacoes) e sair esquece o que o Prumo guardou: auth.js.

import * as auth from './auth.js';
import { configurarPrumo, emDemonstracao } from './prumo.js';
import { lerInstalacao } from '../instalacao.js';
import * as dados from '../dados.js';
import * as tempo from '../tempo.js';

/** No máximo tanto tempo esperando o GET /v1/status (o mesmo prazo das telas que desenham com o estado da IA). */
export const ESPERA_DO_STATUS_MS = 4 * 1000;

// goi-prumo-no-servidor: { endereco, ligado } (a última resposta do status; fora do backup e do sync). Sem resposta
// (sem internet, servidor fora), vale a última deste mesmo servidor.
const CHAVE_DO_STATUS = 'prumo-no-servidor';

/** A rota que entra na conta do servidor e volta (o botão "Entrar" das telas do Prumo e do crédito). */
export const ROTA_DE_ENTRAR_NA_NUVEM = 'entrar-na-nuvem';

/** Na demonstração, a "política" é a tela de dúvidas do Prumo (o texto de privacidade que o app já tem). */
export const ROTA_DA_POLITICA_NA_DEMONSTRACAO = 'prumo-duvidas';

/** A conta da demonstração (não é conta de verdade: só separa o "último visto" da demonstração das contas da nuvem). */
export const CONTA_DA_DEMONSTRACAO = 'demonstracao';

/**
 * A chamada do Prumo pelo cliente do servidor: (metodo, caminho, corpo?) → { status, json } para qualquer resposta.
 * Sem rede, servidor fora do ar ou sessão vencida, rejeita com o ErroDoServidor (com `status` 401 na sessão vencida).
 */
export function chamarPeloServidor(metodo, caminho, corpo) {
  const o = { metodo: String(metodo || 'GET').toUpperCase() };
  if (corpo !== undefined) o.corpo = corpo;
  return auth.chamarServidor(caminho, o);
}

/** true no modo servidor (espera a leitura do endereço na partida). */
export async function temServidorDoPrumo() {
  await auth.prepararServidor();
  return auth.modoServidor();
}

/** O id da conta da nuvem deste aparelho, ou null. */
export function contaDoPrumo() {
  const s = auth.sessaoDoServidor();
  return s ? s.conta : null;
}

function statusGuardado(endereco) {
  try {
    const g = dados.local.ler(CHAVE_DO_STATUS);
    return g && typeof g === 'object' && g.endereco === endereco && typeof g.ligado === 'boolean' ? g.ligado : null;
  } catch {
    return null;
  }
}

/** O que comPrazo devolve quando o prazo acaba antes da promessa. */
const PASSOU_DO_PRAZO = Symbol('passou do prazo');

/** A promessa, ou PASSOU_DO_PRAZO se ela não terminar em `ms` (a promessa segue; quem chama não espera mais). */
function comPrazo(promessa, ms) {
  let relogio = null;
  const esgotou = new Promise((resolver) => { relogio = setTimeout(() => resolver(PASSOU_DO_PRAZO), ms); });
  return Promise.race([promessa, esgotou]).finally(() => clearTimeout(relogio));
}

// O que esta visita já sabe do GET /v1/status (cada endereço; uma visita é uma abertura da página):
// - lido: a última resposta { endereco, ligado };
// - noAr: o pedido que ainda não voltou { endereco, promessa } (um só por vez; auth.js também junta os pedidos);
// - semEsperar: o endereço cujo status já passou do prazo uma vez nesta visita. Daí em diante nenhuma tela espera por
//   ele (sinal fraco, servidor lento): cada desenho do início e dos grupos usa o guardado na hora e o pedido segue no
//   ar; quando ele volta, a resposta fica guardada para o próximo desenho. Como o js/servicos/ia.js faz.
let lido = null;
let noAr = null;
let semEsperar = null;

/** Pede o status (ou junta-se ao pedido no ar); quando volta, guarda. Resolve com true/false, ou null sem resposta. */
function pedirStatus(endereco) {
  if (noAr && noAr.endereco === endereco) return noAr.promessa;
  const este = { endereco, promessa: null };
  este.promessa = Promise.resolve()
    .then(() => auth.statusDoServidor())
    .catch(() => null)
    .then((status) => {
      if (!status || typeof status !== 'object') return null;
      const ligado = status.prumo === true;
      lido = { endereco, ligado };
      try {
        dados.local.gravar(CHAVE_DO_STATUS, { endereco, ligado });
      } catch { /* sem armazenamento: só não fica guardado */ }
      return ligado;
    })
    .finally(() => {
      if (noAr === este) noAr = null;
    });
  noAr = este;
  return este.promessa;
}

/** O que vale sem a resposta agora: a última desta visita; sem ela, a guardada deste servidor; sem nenhuma, false. */
function semResposta(endereco) {
  if (lido && lido.endereco === endereco) return lido.ligado;
  return statusGuardado(endereco) === true;
}

/**
 * O servidor diz que o Prumo existe agora? (GET /v1/status, campo `prumo`, pelo cliente do servidor, que guarda a
 * resposta na visita.) Espera no máximo ESPERA_DO_STATUS_MS, e só até a primeira vez que o prazo passar nesta visita:
 * daí em diante responde na hora com o que já sabe e o pedido segue no ar. Sem resposta: a última desta visita ou a
 * guardada deste servidor; sem nenhuma, false (nada do Prumo aparece). Sem servidor: false. Nunca lança.
 * @returns {Promise<boolean>}
 */
export async function prumoNoServidor() {
  try {
    await auth.prepararServidor();
    const endereco = auth.enderecoDoServidor();
    if (!endereco) return false;
    const pedido = pedirStatus(endereco);
    if (semEsperar === endereco) {
      // Já esperou uma vez nesta visita: não espera de novo. Uma resposta já guardada pelo cliente volta na hora.
      const agora = await comPrazo(pedido, 0);
      return typeof agora === 'boolean' ? agora : semResposta(endereco);
    }
    const ligado = await comPrazo(pedido, ESPERA_DO_STATUS_MS);
    if (ligado === PASSOU_DO_PRAZO) {
      semEsperar = endereco;
      return semResposta(endereco);
    }
    return typeof ligado === 'boolean' ? ligado : semResposta(endereco);
  } catch {
    return false;
  }
}

/** Sem servidor? (espera a leitura do endereço; erro vale como "tem", para a demonstração nunca cobrir o servidor.) */
async function semServidor() {
  try {
    await auth.prepararServidor();
    return auth.modoServidor() !== true;
  } catch {
    return false;
  }
}

// Um servidor que aparece depois (o endereço definido com o app aberto) tira a demonstração: liga o cliente de verdade.
let ouvindoOServidor = false;

/** Liga a demonstração (sem servidor). Devolve false se não deu para carregar o arquivo dela. */
async function ligarDemonstracao(ler) {
  try {
    const { criarChamarDaDemonstracao } = await import('./prumo-demonstracao.js');
    const chamar = criarChamarDaDemonstracao({ guarda: dados.local, agora: () => tempo.agora() });
    configurarPrumo({
      chamar,
      demonstracao: true,
      temServidor: true,
      temConta: CONTA_DA_DEMONSTRACAO,
      rotaDeEntrar: ROTA_DE_ENTRAR_NA_NUVEM,
      politica: ROTA_DA_POLITICA_NA_DEMONSTRACAO,
      prumoNoServidor: true,
      contaApagada: false,
    });
    if (!ouvindoOServidor) {
      ouvindoOServidor = true;
      auth.aoMudarServidor(() => {
        if (auth.modoServidor() && emDemonstracao()) ligarPrumoNaNuvem({ lerInstalacao: ler }).catch(() => {});
      });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Liga o Prumo na partida do app. Nunca falha: instalação ausente ou quebrada vale como sem política (sem Prumo).
 * Com `prumoDemo` e sem servidor, liga a demonstração.
 * @param {{lerInstalacao?: () => Promise<object>}} [o] para os testes: outra leitura da instalação
 * @returns {Promise<{politica: string|null, demonstracao?: true}>}
 */
export async function ligarPrumoNaNuvem({ lerInstalacao: ler = lerInstalacao } = {}) {
  let politica = null;
  let demo = false;
  try {
    const instalacao = await ler();
    politica = instalacao && typeof instalacao.politica === 'string' ? instalacao.politica : null;
    demo = Boolean(instalacao && instalacao.prumoDemo === true);
  } catch {
    politica = null;
  }
  if (demo && (await semServidor()) && (await ligarDemonstracao(ler))) {
    return { politica: ROTA_DA_POLITICA_NA_DEMONSTRACAO, demonstracao: true };
  }
  configurarPrumo({
    chamar: chamarPeloServidor,
    temServidor: temServidorDoPrumo,
    temConta: contaDoPrumo,
    rotaDeEntrar: ROTA_DE_ENTRAR_NA_NUVEM,
    politica,
    prumoNoServidor,
    contaApagada: () => auth.contaApagadaNaNuvem(),
  });
  return { politica };
}
