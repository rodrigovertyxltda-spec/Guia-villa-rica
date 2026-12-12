// Demonstração do Prumo e do crédito para a obra, sem servidor (chave `prumoDemo` de dados/instalacao.json; pedido do
// dono, 12/12/2026). Uma `chamar` de mentira para o cliente do Prumo (js/servicos/prumo.js, configurarPrumo): responde
// as mesmas formas fechadas da API, com os números FIXOS de dados/prumo-demo.json.
// - Nada aqui calcula o Prumo nem olha os dados da pessoa: o número, o nível e a evolução são sempre os do arquivo.
//   Este arquivo é publicado: nada de fórmula, pesos, sinais ou critérios (eles ficam só no servidor).
// - O parceiro é de exemplo e as ofertas são valores de exemplo, os mesmos para qualquer valor e meses.
// - Nada sai do aparelho: nenhuma chamada de rede além de ler dados/prumo-demo.json do próprio app.
// - As autorizações de exemplo ficam só neste aparelho (dados.local, CHAVE_DAS_AUTORIZACOES_DE_EXEMPLO): retirar marca
//   como retirada e apagarDemonstracao() apaga tudo o que a demonstração guardou.
// - "Continuar com o parceiro" e os pedidos sobre o Prumo não existem na demonstração: as telas param antes (a tela do
//   crédito mostra "Na demonstração para aqui") e esta chamada responde que não dá.

import * as tempo from '../tempo.js';

/** Onde ficam as autorizações de exemplo (chave local, fora do backup e do sync). */
export const CHAVE_DAS_AUTORIZACOES_DE_EXEMPLO = 'prumo-demo-autorizacoes';

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const DIA_MS = 24 * 60 * 60 * 1000;

function objeto(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

const copia = (v) => JSON.parse(JSON.stringify(v));
const resposta = (status, corpo) => ({ status, corpo });
const erro = (status, codigo, extra = {}) => resposta(status, { erro: codigo, ...extra });

async function lerDoApp() {
  const r = await fetch(new URL('../../dados/prumo-demo.json', import.meta.url));
  if (!r.ok) throw new Error(`dados/prumo-demo.json: ${r.status}`);
  return r.json();
}

/**
 * Cria a `chamar` da demonstração.
 * @param {object} [o]
 * @param {() => Promise<object>} [o.lerDados] o conteúdo de dados/prumo-demo.json (padrão: lido do app)
 * @param {{ler: Function, gravar: Function, apagar?: Function}} o.guarda as chaves locais do app (dados.local)
 * @param {() => string} [o.agora] o instante de agora, ISO (só para a data do aceite e da retirada)
 * @returns {(metodo: string, caminho: string, corpo?: object) => Promise<{status: number, corpo: object}>}
 */
export function criarChamarDaDemonstracao({ lerDados = lerDoApp, guarda, agora = () => tempo.agora() } = {}) {
  let lidos = null;
  const dados = () => {
    if (!lidos) lidos = Promise.resolve().then(lerDados).catch((e) => { lidos = null; throw e; });
    return lidos;
  };

  const lerAutorizacoes = () => {
    try {
      const g = guarda.ler(CHAVE_DAS_AUTORIZACOES_DE_EXEMPLO);
      return Array.isArray(g) ? g.filter((a) => objeto(a) && typeof a.id === 'string' && ID.test(a.id)) : [];
    } catch {
      return [];
    }
  };
  const gravarAutorizacoes = (lista) => {
    try {
      guarda.gravar(CHAVE_DAS_AUTORIZACOES_DE_EXEMPLO, lista);
    } catch { /* sem armazenamento: fica como estava */ }
  };
  /** Vencida quando passou do "vale até" (só para a lista ficar coerente com o tempo). */
  const comSituacao = (a) => (a.situacao === 'valida' && a.validaAte && Date.parse(a.validaAte) < Date.parse(agora()) ? { ...a, situacao: 'vencida' } : a);
  const validaPara = (lista, parceiro) => lista.map(comSituacao).find((a) => a.situacao === 'valida' && a.parceiro && a.parceiro.id === parceiro) || null;

  return async function chamarDaDemonstracao(metodo, caminho, corpo) {
    const m = String(metodo || 'GET').toUpperCase();
    const c = String(caminho || '');
    let d;
    try {
      d = await dados();
    } catch {
      return resposta(0, {});
    }
    const parceiro = d.termo && d.termo.parceiro ? d.termo.parceiro : null;

    if (m === 'GET' && c === '/v1/prumo') return resposta(200, copia(d.prumo));
    if (m === 'GET' && c === '/v1/prumo/pedidos') return resposta(200, { pedidos: copia(Array.isArray(d.pedidos) ? d.pedidos : []) });
    // Pedidos sobre o Prumo: a demonstração não recebe (as telas nem mostram os botões).
    if (m === 'POST' && c === '/v1/prumo/pedidos') return erro(403, 'demonstracao');

    if (m === 'GET' && c === '/v1/credito/autorizacoes') return resposta(200, { autorizacoes: lerAutorizacoes().map(comSituacao) });
    const retirar = /^\/v1\/credito\/autorizacoes\/([^/]+)$/.exec(c);
    if (m === 'DELETE' && retirar) {
      const id = decodeURIComponent(retirar[1]);
      const lista = lerAutorizacoes();
      const a = lista.find((x) => x.id === id);
      if (!a) return erro(404, 'nao-encontrado');
      if (a.situacao === 'valida') Object.assign(a, { situacao: 'retirada', retiradaEm: agora() });
      gravarAutorizacoes(lista);
      return resposta(200, { autorizacao: comSituacao(a) });
    }

    if (m === 'GET' && c === '/v1/credito') return resposta(200, copia(d.credito));
    const termo = /^\/v1\/credito\/termos\/([^/]+)$/.exec(c);
    if (m === 'GET' && termo) {
      return parceiro && decodeURIComponent(termo[1]) === parceiro.id ? resposta(200, copia(d.termo)) : erro(404, 'nao-encontrado');
    }
    if (m === 'POST' && c === '/v1/credito/autorizacoes') {
      if (!objeto(corpo) || corpo.aceito !== true) return erro(400, 'aceite-necessario');
      if (!parceiro || corpo.parceiro !== parceiro.id) return erro(404, 'nao-encontrado');
      if (corpo.versao !== d.termo.versao) return erro(409, 'termo-mudou', { versao: d.termo.versao });
      const lista = lerAutorizacoes();
      const inicio = agora();
      const dias = Number.isInteger(d.termo.validadeDias) ? d.termo.validadeDias : 30;
      const a = {
        id: `exemplo-${lista.length + 1}`,
        parceiro: { id: parceiro.id, nome: parceiro.nome },
        termoVersao: d.termo.versao,
        aceitaEm: inicio,
        validaAte: new Date(Date.parse(inicio) + dias * DIA_MS).toISOString(),
        situacao: 'valida',
        retiradaEm: null,
        vai: copia(d.termo.vai || []),
        envios: [],
      };
      lista.push(a);
      gravarAutorizacoes(lista);
      return resposta(201, { autorizacao: a });
    }
    if (m === 'POST' && c === '/v1/credito/simulacoes') {
      if (!objeto(corpo) || !parceiro || corpo.parceiro !== parceiro.id) return erro(404, 'nao-encontrado');
      if (!validaPara(lerAutorizacoes(), parceiro.id)) return erro(409, 'precisa-autorizar', { versao: d.termo.versao });
      // Nada é enviado na demonstração: a autorização continua "Ainda não enviado".
      // As ofertas são as do arquivo, sempre as mesmas: o valor e os meses pedidos não mudam nenhum número.
      return resposta(201, {
        simulacao: {
          id: 'simulacao-de-exemplo',
          parceiro: { id: parceiro.id, nome: parceiro.nome },
          valor: null,
          prazoMeses: null,
          criadaEm: agora(),
          situacao: 'com-ofertas',
          ofertas: copia(Array.isArray(d.ofertas) ? d.ofertas : []),
          contato: null,
          simulado: false,
        },
      });
    }
    // "Continuar com o parceiro": a demonstração para antes (a tela não chama); nada é enviado.
    if (m === 'POST' && /^\/v1\/credito\/simulacoes\/[^/]+\/continuar$/.test(c)) return erro(403, 'demonstracao');
    return erro(404, 'nao-encontrado');
  };
}

/** Apaga o que a demonstração guardou neste aparelho (as autorizações de exemplo). */
export function apagarDemonstracao(guarda) {
  try {
    if (guarda && typeof guarda.apagar === 'function') guarda.apagar(CHAVE_DAS_AUTORIZACOES_DE_EXEMPLO);
  } catch { /* nada guardado */ }
}
