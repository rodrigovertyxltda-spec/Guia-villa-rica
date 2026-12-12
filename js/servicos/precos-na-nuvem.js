// Preços de referência pela nuvem (junção do MVP, etapa C; docs/servidor-api.md, seção 10, pedido 16).
// No modo servidor, a referência do estado vem de GET {servidor}/v1/precos/<UF>/ultimo (rota pública, sem conta), com a
// cópia de dados/precos-oficiais/ como reserva quando o servidor não tem o estado, não responde ou manda um arquivo
// fora do formato. Quem pede, confere, guarda a cópia no aparelho e escolhe o mês é js/servicos/precos.js
// (usarServidor, referenciasDaUF); este arquivo só entrega a ele o endereço e a função que faz o pedido (a do cliente
// do servidor, js/servicos/auth.js). Sem servidor, nada é ligado: a referência continua vindo só do pacote do app.

import * as auth from './auth.js';
import * as precos from './precos.js';

let vigiando = false;

/** O pedido GET pelo cliente do servidor, na forma que js/servicos/precos.js espera (ok, status, json). */
async function buscarNaNuvem(url, opcoes = {}) {
  const endereco = auth.enderecoDoServidor();
  if (!endereco || typeof url !== 'string' || !url.startsWith(`${endereco}/v1/precos/`)) return { ok: false, status: 0 };
  // O servidor disse que não tem preços (GET /v1/status, precos: false: sem PASTA_DOS_PRECOS): nem pede, para não
  // deixar um 404 no console a cada estado (conferência da etapa C). Sem a resposta do status, pede como antes.
  const situacao = await auth.statusDoServidor().catch(() => null);
  if (situacao && situacao.precos === false) return { ok: false, status: 404 };
  const r = await auth.chamarServidor(url.slice(endereco.length), { semToken: true, sinal: opcoes.signal, tempoMaximo: precos.TEMPO_DO_SERVIDOR });
  return { ok: r.ok === true, status: r.status, json: async () => r.json };
}

function ligarAgora() {
  const endereco = auth.enderecoDoServidor();
  if (endereco) precos.usarServidor(endereco, buscarNaNuvem);
  else if (precos.servidorEmUso()) precos.usarServidor(null);
}

/**
 * Liga os preços de referência ao servidor configurado em dados/instalacao.json (js/app.js chama na partida). Sem
 * servidor, não faz nada. Nunca falha.
 */
export async function ligarPrecosNaNuvem() {
  try {
    await auth.prepararServidor();
    ligarAgora();
    if (!vigiando) {
      vigiando = true;
      auth.aoMudarServidor(ligarAgora);
    }
  } catch (erro) {
    console.warn('Os preços pela nuvem não foram ligados:', erro && erro.message ? erro.message : erro);
  }
}
