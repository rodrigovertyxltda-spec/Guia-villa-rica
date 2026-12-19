// Camada de dados do app.
// - Banco IndexedDB "goi-app": documentos por coleção e id, com índice por coleção e por [coleção, obra].
// - Depósito de arquivos (fotos, notas, projetos, comprovantes).
// - Chaves pequenas no armazenamento local, sempre com o prefixo "goi-".
// - Quando o navegador não deixa usar o banco (moldura restrita, por exemplo), tudo fica na memória
//   até a página fechar, e modo() devolve 'memoria'.
// A API está descrita no README, em "Dados".

import * as tempo from './tempo.js';
import { COLECOES_DO_COFRE, COLECOES_DA_REDE as DA_REDE, COLECOES_DO_ENXOVAL, COLECOES_DO_INTERAGE } from './nucleo/modelo.js';

const PREFIXO = 'goi-';
// Nome de coleção: começa com minúscula; aceita maiúscula no meio porque o contrato tem nomes como "orcamentoLinhas".
const FORMATO_COLECAO = /^[a-z][a-zA-Z0-9]{0,39}$/;
const FORMATO_ID = /^[a-z0-9][a-z0-9-]{0,79}$/;

/**
 * Coleções que são só deste aparelho: nunca entram na fila de envio da sincronização.
 * - controle: marcas de carga (o pacote de conteúdo já carregado para a conta, com o resumo dele);
 * - as três do cofre: o que só existe aqui depois que a pessoa digitou a senha.
 */
export const COLECOES_SO_DO_APARELHO = Object.freeze(['controle', ...COLECOES_DO_COFRE]);

/**
 * true para o documento que nunca sai do aparelho pela sincronização: os das coleções só do aparelho
 * e tudo o que veio do cofre (marca doCofre), em qualquer coleção.
 */
export function ficaNoAparelho(colecao, doc) {
  return COLECOES_SO_DO_APARELHO.includes(colecao) || Boolean(doc && doc.doCofre === true);
}

/**
 * Campos só deste aparelho dentro de um documento comum: os que o cofre põe (os dados de compra da casa) e a vaga da
 * reserva de consulta no movimento de Tijolos. O documento sincroniza, mas estes campos não: saem da cópia que vai
 * para a fila de envio e, no que chega de fora, vale o que já está neste aparelho.
 */
export const CAMPOS_SO_DO_APARELHO = Object.freeze({
  casas: Object.freeze(['compras']),
  // A vaga da reserva de consulta ('<id do profissional>/<início>'): diz com quem e quando foi a consulta (Marco 6).
  tijolos: Object.freeze(['vaga']),
});

function semCamposDoAparelho(colecao, doc) {
  const campos = CAMPOS_SO_DO_APARELHO[colecao];
  if (!campos || !campos.some((campo) => Object.hasOwn(doc, campo))) return doc;
  const copia = { ...doc };
  for (const campo of campos) delete copia[campo];
  return copia;
}

/**
 * Coleções com dados de pessoas (seção 7 da especificação): não são enviadas nesta entrega. Continuam no aparelho
 * e no backup; só não entram na fila de envio nem são aceitas de fora pela sincronização.
 */
export const COLECOES_DE_PESSOAS = Object.freeze(['contas', 'membros', 'equipe', 'combinados', 'presencas', 'vales', 'pagamentos', 'fiscal', 'pontos']);

/**
 * Coleções da rede de profissionais (Marco 6: cadastro, consultas, chat, recebimentos, saques, chave Pix, pedidos de
 * orçamento, trabalhos e avaliações). Como as de pessoas: ficam no aparelho e no backup, não entram na fila de envio
 * nem são aceitas de fora. A sincronização delas espera o servidor (docs/interfaces.md, "Rede").
 */
export const COLECOES_DA_REDE = DA_REDE;

/**
 * Todas as coleções que a sincronização não envia nem recebe por serem de pessoas: as de pessoas, as da rede e o
 * enxoval da casa nova (quantas pessoas moram na casa e o que já compraram: fica só no aparelho e no backup).
 */
export const COLECOES_QUE_NAO_SINCRONIZAM = Object.freeze([...COLECOES_DE_PESSOAS, ...COLECOES_DA_REDE, ...COLECOES_DO_ENXOVAL, ...COLECOES_DO_INTERAGE]);

/** Campos que saem vazios na cópia enviada: em nome de quem saem as notas (nome e CPF ou CNPJ). */
export const CAMPOS_QUE_SAEM_VAZIOS = Object.freeze({
  obras: Object.freeze({ notaEm: Object.freeze({ nome: '', documento: '' }) }),
  casas: Object.freeze({ notaEm: Object.freeze({ nome: '', documento: '' }) }),
});

/**
 * Coleções que a sincronização envia mas não aceita de fora nesta entrega: os Tijolos do app (o saldo é da conta
 * deste aparelho; um movimento vindo do servidor passaria por cima das travas de gasto e de liberação).
 */
export const COLECOES_QUE_NAO_ENTRAM = Object.freeze(['tijolos']);

/**
 * true para o registro do histórico que fala de uma pessoa da equipe, de um membro ou de um pagamento: o alvo é de
 * uma coleção de pessoas (pagamentos/…, vales/…, presencas/…, equipe/…, combinados/…, membros/…, fiscal/…) ou da
 * rede (consultas/…, profissionais/…, recebimentos/…). O texto dele traz nome e valor ("marcou pago: <nome>, R$ …"),
 * então ele fica no aparelho como as pessoas.
 */
export function historicoDePessoa(colecao, doc) {
  if (colecao !== 'historico' || !doc || typeof doc.alvo !== 'string') return false;
  return COLECOES_QUE_NAO_SINCRONIZAM.includes(doc.alvo.split('/')[0]);
}

/**
 * true para o documento que a sincronização não envia nem recebe: o que é só deste aparelho (ficaNoAparelho),
 * as coleções com dados de pessoas e as da rede (COLECOES_QUE_NAO_SINCRONIZAM) e o histórico que fala delas
 * (historicoDePessoa).
 */
export function naoSincroniza(colecao, doc) {
  return ficaNoAparelho(colecao, doc) || COLECOES_QUE_NAO_SINCRONIZAM.includes(colecao) || historicoDePessoa(colecao, doc);
}

/** Texto da pendência de pagamento da equipe na cópia que sai: sem nome, sem valor e sem a pessoa. */
export const PENDENCIA_DE_PAGAMENTO_QUE_SAI = Object.freeze({
  tipo: 'pagamento', texto: 'Pagamento da equipe a fazer', textoSimples: 'Pagamento da equipe a fazer', alvo: null,
});

/**
 * A cópia congelada da planilha na cópia que sai: sem os totais de mão de obra (com uma pessoa só, eles são a folha
 * dela) e sem o que deixa calcular esses totais (o realizado e o saldo da obra e de cada etapa, que somam a mão de
 * obra paga). Ficam o orçado, as compras, o avanço e os itens (o realizado de um item é só compra).
 */
function planilhaQueSai(planilha) {
  if (!planilha || typeof planilha !== 'object') return planilha;
  const copia = { ...planilha };
  if (planilha.resumo && typeof planilha.resumo === 'object') {
    copia.resumo = { ...planilha.resumo, maoDeObra: null, realizado: null, saldo: null };
  }
  if (Object.hasOwn(planilha, 'maoDeObraSemEtapa')) copia.maoDeObraSemEtapa = null;
  if (Object.hasOwn(planilha, 'adiantamentos')) copia.adiantamentos = null;
  if (Array.isArray(planilha.etapas)) {
    copia.etapas = planilha.etapas.map((e) => (e && typeof e === 'object' ? { ...e, maoDeObraPaga: null, realizado: null, saldo: null } : e));
  }
  if (planilha.semEtapa && typeof planilha.semEtapa === 'object' && Object.hasOwn(planilha.semEtapa, 'realizado')) {
    // O realizado sem etapa soma compras sem item com a mão de obra sem etapa.
    copia.semEtapa = { ...planilha.semEtapa, realizado: null };
  }
  return copia;
}

/**
 * O fechamento da semana na cópia que sai: a pendência de pagamento vai sem nome, valor nem pessoa, e o gasto da
 * semana vai sem a parte da equipe (pagamentos, vales, ajustes e o total, que com uma pessoa só seria a folha dela).
 * O total gasto e o saldo do resumo e os totais de mão de obra da cópia congelada da planilha também vão vazios
 * (planilhaQueSai). No aparelho o documento continua inteiro.
 */
function fechamentoQueSai(doc) {
  let copia = doc;
  if (Array.isArray(doc.pendencias) && doc.pendencias.some((p) => p && p.tipo === 'pagamento')) {
    copia = { ...copia, pendencias: doc.pendencias.map((p) => (p && p.tipo === 'pagamento' ? { ...PENDENCIA_DE_PAGAMENTO_QUE_SAI } : p)) };
  }
  if (doc.resumo && typeof doc.resumo === 'object') {
    const resumo = { ...doc.resumo };
    const gasto = doc.resumo.gastoDaSemana;
    if (gasto && typeof gasto === 'object') {
      const semEquipe = { ...gasto, pagamentos: null, vales: null, total: null };
      if (Object.hasOwn(gasto, 'ajustes')) semEquipe.ajustes = null;
      resumo.gastoDaSemana = semEquipe;
    }
    if (Object.hasOwn(resumo, 'totalGasto')) resumo.totalGasto = null;
    if (Object.hasOwn(resumo, 'saldo')) resumo.saldo = null;
    copia = { ...copia, resumo };
  }
  if (doc.planilha && typeof doc.planilha === 'object') copia = { ...copia, planilha: planilhaQueSai(doc.planilha) };
  return copia;
}

/**
 * Campos que saem mudados (fechamentoQueSai): no que chega de fora, vale o que já está neste aparelho, como nos
 * campos que saem vazios.
 */
export const CAMPOS_QUE_SAEM_MUDADOS = Object.freeze({ fechamentos: Object.freeze(['pendencias', 'resumo', 'planilha']) });

/**
 * Marcas de "já foi aberto" que nunca voltam a vazio na sincronização (Marco 5): a planta 3D (obras.planta3dEm) e a
 * planta arquitetônica (obras.planta.arquitetonicaEm) foram pagas uma vez por obra. Se o registro que chega de fora
 * vem sem a marca (aparelho que ainda não sabia), fica a daqui; se os dois têm, fica a mais antiga (a primeira).
 * Cada item é o caminho do campo dentro do documento.
 * obras.iniciadaEm (estimativa primeiro, js/nucleo/fase.js): a obra que saiu da estimativa em "Iniciar a obra" não
 * volta a ser estimativa por causa de um aparelho atrasado; a regra da fase olha esta marca antes do campo `fase`.
 */
export const MARCAS_QUE_FICAM = Object.freeze({
  obras: Object.freeze([Object.freeze(['planta3dEm']), Object.freeze(['planta', 'arquitetonicaEm']), Object.freeze(['iniciadaEm'])]),
});

function marcaDe(doc, caminho) {
  let atual = doc;
  for (const parte of caminho) {
    if (!atual || typeof atual !== 'object') return '';
    atual = atual[parte];
  }
  return typeof atual === 'string' && atual ? atual : '';
}

/**
 * Os campos que ficam junto com a marca quando a marca daqui vence (por coleção e por marca): a obra iniciada aqui
 * continua com a fase e com o dia de início escolhido aqui, para a obra e as etapas dela não discordarem.
 */
const CAMPOS_DA_MARCA = Object.freeze({
  obras: Object.freeze({ iniciadaEm: Object.freeze(['fase', 'inicioPrevisto']) }),
});

/** O documento que chegou, com as marcas que já existiam aqui (função pura, testada no Node). */
export function manterMarcas(colecao, chegou, daqui) {
  const caminhos = MARCAS_QUE_FICAM[colecao];
  if (!caminhos || !daqui || !chegou || typeof chegou !== 'object') return chegou;
  let saida = chegou;
  for (const caminho of caminhos) {
    const aqui = marcaDe(daqui, caminho);
    if (!aqui) continue;
    const fora = marcaDe(saida, caminho);
    if (fora && fora <= aqui) continue;
    // Copia só o caminho da marca (e os campos que andam com ela); o resto do que chegou fica como veio.
    saida = { ...saida };
    const junto = caminho.length === 1 && CAMPOS_DA_MARCA[colecao] ? CAMPOS_DA_MARCA[colecao][caminho[0]] : null;
    for (const campo of junto || []) {
      if (daqui[campo] !== undefined) saida[campo] = daqui[campo];
    }
    let alvo = saida;
    let fonte = daqui;
    for (let i = 0; i < caminho.length - 1; i += 1) {
      const parte = caminho[i];
      fonte = fonte[parte];
      const dentro = alvo[parte] && typeof alvo[parte] === 'object' && !Array.isArray(alvo[parte]) ? alvo[parte] : null;
      // O que chegou nem tem o objeto (aparelho sem a planta): fica o objeto daqui inteiro.
      alvo[parte] = dentro ? { ...dentro } : structuredClone(fonte);
      alvo = alvo[parte];
    }
    alvo[caminho[caminho.length - 1]] = aqui;
  }
  return saida;
}

/**
 * Cópia que vai para a fila de envio: sem os campos só do aparelho, com os campos pessoais vazios e, no fechamento,
 * sem nome e valor da equipe. A sincronização compara o enviado com o atual por esta mesma cópia.
 */
export function copiaParaEnviar(colecao, doc) {
  let limpo = semCamposDoAparelho(colecao, doc);
  if (colecao === 'fechamentos' && limpo && typeof limpo === 'object') limpo = fechamentoQueSai(limpo);
  const vazios = CAMPOS_QUE_SAEM_VAZIOS[colecao];
  if (!vazios) return limpo;
  const copia = { ...limpo };
  for (const [campo, valor] of Object.entries(vazios)) {
    if (Object.hasOwn(copia, campo)) copia[campo] = structuredClone(valor);
  }
  return copia;
}

/** Campos pessoais que remover(…, { pessoais: true }) esvazia, por coleção. */
export const CAMPOS_PESSOAIS = Object.freeze({
  contas: ['celular'],
  membros: ['celular'],
  equipe: ['cpf', 'pix'],
  fornecedores: ['whatsapp'],
  chavesPix: ['chave'],
  saques: ['chavePix'],
});

// ───────────────────────── ids ─────────────────────────

const LETRAS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Texto aleatório só com [a-z0-9]. Use em convites e em tudo que não pode ser adivinhado. */
export function idAleatorio(tamanho = 16) {
  const bytes = new Uint8Array(tamanho * 2);
  globalThis.crypto.getRandomValues(bytes);
  let saida = '';
  for (let i = 0; i < bytes.length && saida.length < tamanho; i += 1) {
    // 252 é o maior múltiplo de 36 abaixo de 256: descarta o resto para não favorecer nenhuma letra.
    if (bytes[i] < 252) saida += LETRAS[bytes[i] % 36];
  }
  return saida.length === tamanho ? saida : saida + idAleatorio(tamanho - saida.length);
}

/** Id novo de documento: só [a-z0-9], começa pela hora (ordena por criação) e termina aleatório. */
export function novoId() {
  return tempo.milissegundos().toString(36).padStart(9, '0') + idAleatorio(7);
}

// ───────────────────────── armazenamento local (chaves goi-*) ─────────────────────────

const memoriaLocal = new Map();
let localDisponivel = null;

function armazenamento() {
  if (localDisponivel === false) return null;
  try {
    const s = globalThis.localStorage;
    if (!s) throw new Error('sem armazenamento');
    if (localDisponivel === null) {
      s.getItem(`${PREFIXO}sonda`);
      localDisponivel = true;
    }
    return s;
  } catch {
    localDisponivel = false;
    return null;
  }
}

function chaveLocal(nome) {
  const texto = String(nome);
  return texto.startsWith(PREFIXO) ? texto : PREFIXO + texto;
}

/**
 * Chaves pequenas (preferências, sessão, marcas). Toda chave ganha o prefixo "goi-".
 * Os valores são guardados em JSON. Sem acesso ao armazenamento do navegador, ficam na memória.
 */
export const local = Object.freeze({
  ler(nome, padrao = null) {
    const chave = chaveLocal(nome);
    const s = armazenamento();
    let bruto = null;
    try {
      bruto = s ? s.getItem(chave) : (memoriaLocal.has(chave) ? memoriaLocal.get(chave) : null);
    } catch {
      bruto = null;
    }
    if (bruto === null || bruto === undefined) return padrao;
    try {
      return JSON.parse(bruto);
    } catch {
      return bruto;
    }
  },
  gravar(nome, valor) {
    const chave = chaveLocal(nome);
    const texto = JSON.stringify(valor);
    const s = armazenamento();
    try {
      if (s) s.setItem(chave, texto);
      else memoriaLocal.set(chave, texto);
      return true;
    } catch {
      memoriaLocal.set(chave, texto);
      return false;
    }
  },
  apagar(nome) {
    const chave = chaveLocal(nome);
    const s = armazenamento();
    try {
      if (s) s.removeItem(chave);
    } catch { /* segue */ }
    memoriaLocal.delete(chave);
  },
  /** Nomes completos das chaves do app (só as que começam com "goi-"). */
  chaves() {
    const nomes = new Set(memoriaLocal.keys());
    const s = armazenamento();
    try {
      if (s) {
        for (let i = 0; i < s.length; i += 1) {
          const chave = s.key(i);
          if (chave && chave.startsWith(PREFIXO)) nomes.add(chave);
        }
      }
    } catch { /* segue */ }
    return [...nomes];
  },
  /** true quando o navegador guarda as chaves de verdade; false quando ficam só na memória. */
  duravel() {
    return armazenamento() !== null;
  },
});

// ───────────────────────── motores (banco de verdade e memória) ─────────────────────────

function pedido(req) {
  return new Promise((resolver, rejeitar) => {
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rejeitar(req.error);
  });
}

function fimDaTransacao(tx) {
  return new Promise((resolver, rejeitar) => {
    tx.oncomplete = () => resolver();
    tx.onerror = () => rejeitar(tx.error);
    tx.onabort = () => rejeitar(tx.error || new Error('gravação interrompida'));
  });
}

function motorBanco(db) {
  let conexao = db;
  let reabrindo = null;
  conexao.onclose = () => { conexao = null; };

  async function banco() {
    if (conexao) return conexao;
    if (!reabrindo) {
      reabrindo = globalThis.GOI_BANCO.abrir().then((novo) => {
        conexao = novo;
        novo.onclose = () => { conexao = null; };
        reabrindo = null;
        return novo;
      }, (erro) => { reabrindo = null; throw erro; });
    }
    return reabrindo;
  }

  async function transacao(depositos, modo) {
    const d = await banco();
    try {
      return d.transaction(depositos, modo);
    } catch (erro) {
      // A conexão pode ter sido fechada por uma troca de versão: abre de novo e tenta uma vez.
      if (erro && erro.name === 'InvalidStateError') {
        conexao = null;
        return (await banco()).transaction(depositos, modo);
      }
      throw erro;
    }
  }

  return {
    nome: 'banco',
    async pegar(k) {
      const tx = await transacao('docs', 'readonly');
      return (await pedido(tx.objectStore('docs').get(k))) || null;
    },
    async porColecao(c) {
      const tx = await transacao('docs', 'readonly');
      return pedido(tx.objectStore('docs').index('porColecao').getAll(IDBKeyRange.only(c)));
    },
    async porObra(c, o) {
      const tx = await transacao('docs', 'readonly');
      return pedido(tx.objectStore('docs').index('porObra').getAll(IDBKeyRange.only([c, o])));
    },
    async pendentes() {
      const tx = await transacao('docs', 'readonly');
      return pedido(tx.objectStore('docs').index('porPend').getAll(IDBKeyRange.only(1)));
    },
    async todos() {
      const tx = await transacao('docs', 'readonly');
      return pedido(tx.objectStore('docs').getAll());
    },
    async contar() {
      const tx = await transacao('docs', 'readonly');
      return pedido(tx.objectStore('docs').count());
    },
    async por(registros) {
      const tx = await transacao('docs', 'readwrite');
      const fim = fimDaTransacao(tx);
      const deposito = tx.objectStore('docs');
      for (const r of registros) deposito.put(r);
      await fim;
    },
    /** Lê, transforma e grava dentro da mesma transação. fn devolve o registro novo ou null para não gravar. */
    async transformar(k, fn) {
      const tx = await transacao('docs', 'readwrite');
      const fim = fimDaTransacao(tx);
      const deposito = tx.objectStore('docs');
      let saida = null;
      let falha = null;
      const leitura = deposito.get(k);
      leitura.onsuccess = () => {
        try {
          saida = fn(leitura.result || null);
          if (saida) deposito.put(saida);
        } catch (erro) {
          falha = erro;
          saida = null;
          try { tx.abort(); } catch { /* já terminou */ }
        }
      };
      try {
        await fim;
      } catch (erro) {
        throw falha || erro;
      }
      return saida;
    },
    /**
     * Lê vários registros e grava o que fn devolver, tudo na mesma transação.
     * fn recebe a lista dos registros atuais (null onde não existe) e devolve a lista de registros a gravar.
     */
    async transformarVarios(chaves, fn) {
      const tx = await transacao('docs', 'readwrite');
      const fim = fimDaTransacao(tx);
      const deposito = tx.objectStore('docs');
      const atuais = new Array(chaves.length).fill(null);
      let faltam = chaves.length;
      let saida = [];
      let falha = null;
      const concluir = () => {
        try {
          saida = fn(atuais) || [];
          for (const r of saida) deposito.put(r);
        } catch (erro) {
          falha = erro;
          saida = [];
          try { tx.abort(); } catch { /* já terminou */ }
        }
      };
      if (!faltam) concluir();
      chaves.forEach((k, i) => {
        const leitura = deposito.get(k);
        leitura.onsuccess = () => {
          atuais[i] = leitura.result || null;
          faltam -= 1;
          if (!faltam) concluir();
        };
      });
      try {
        await fim;
      } catch (erro) {
        throw falha || erro;
      }
      return saida;
    },
    /**
     * Como transformarVarios, mas fn recebe também todos os registros de uma coleção, lidos na MESMA transação:
     * fn(daColecao, atuais) devolve a lista de registros a gravar ([] para não gravar nada).
     * Transações de gravação no mesmo depósito não andam juntas, nem entre abas: a segunda já vê a primeira.
     */
    async transformarComColecao(c, chaves, fn) {
      const tx = await transacao('docs', 'readwrite');
      const fim = fimDaTransacao(tx);
      const deposito = tx.objectStore('docs');
      const atuais = new Array(chaves.length).fill(null);
      // Uma coleção ou várias (o saque confere recebimentos e saques juntos): todas lidas na MESMA transação.
      const colecoes = Array.isArray(c) ? c : [c];
      const daColecao = [];
      let faltam = chaves.length + colecoes.length;
      let saida = [];
      let falha = null;
      const concluir = () => {
        try {
          saida = fn(daColecao, atuais) || [];
          for (const r of saida) deposito.put(r);
        } catch (erro) {
          falha = erro;
          saida = [];
          try { tx.abort(); } catch { /* já terminou */ }
        }
      };
      for (const nome of colecoes) {
        const lista = deposito.index('porColecao').getAll(IDBKeyRange.only(nome));
        lista.onsuccess = () => {
          daColecao.push(...(lista.result || []));
          faltam -= 1;
          if (!faltam) concluir();
        };
      }
      chaves.forEach((k, i) => {
        const leitura = deposito.get(k);
        leitura.onsuccess = () => {
          atuais[i] = leitura.result || null;
          faltam -= 1;
          if (!faltam) concluir();
        };
      });
      try {
        await fim;
      } catch (erro) {
        throw falha || erro;
      }
      return saida;
    },
    async limparDocs() {
      const tx = await transacao('docs', 'readwrite');
      const fim = fimDaTransacao(tx);
      tx.objectStore('docs').clear();
      await fim;
    },
    async pegarArquivo(id) {
      const tx = await transacao('blobs', 'readonly');
      return (await pedido(tx.objectStore('blobs').get(id))) || null;
    },
    async porArquivo(registro) {
      const tx = await transacao('blobs', 'readwrite');
      const fim = fimDaTransacao(tx);
      tx.objectStore('blobs').put(registro);
      await fim;
    },
    async apagarArquivo(id) {
      const tx = await transacao('blobs', 'readwrite');
      const fim = fimDaTransacao(tx);
      tx.objectStore('blobs').delete(id);
      await fim;
    },
    async idsDeArquivos() {
      const tx = await transacao('blobs', 'readonly');
      return pedido(tx.objectStore('blobs').getAllKeys());
    },
    async limparArquivos() {
      const tx = await transacao('blobs', 'readwrite');
      const fim = fimDaTransacao(tx);
      tx.objectStore('blobs').clear();
      await fim;
    },
  };
}

function motorMemoria() {
  const docs = new Map();
  const blobs = new Map();
  const copia = (r) => (r ? { ...r, d: structuredClone(r.d) } : null);
  return {
    nome: 'memoria',
    async pegar(k) { return copia(docs.get(k)); },
    async porColecao(c) { return [...docs.values()].filter((r) => r.c === c).map(copia); },
    async porObra(c, o) { return [...docs.values()].filter((r) => r.c === c && r.o === o).map(copia); },
    async pendentes() { return [...docs.values()].filter((r) => r.p === 1).map(copia); },
    async todos() { return [...docs.values()].map(copia); },
    async contar() { return docs.size; },
    async por(registros) { for (const r of registros) docs.set(r.k, copia(r)); },
    async transformar(k, fn) {
      const saida = fn(copia(docs.get(k)));
      if (saida) docs.set(k, copia(saida));
      return saida;
    },
    async transformarVarios(chaves, fn) {
      const saida = fn(chaves.map((k) => copia(docs.get(k)))) || [];
      for (const r of saida) docs.set(r.k, copia(r));
      return saida;
    },
    async transformarComColecao(c, chaves, fn) {
      const colecoes = Array.isArray(c) ? c : [c];
      const daColecao = [...docs.values()].filter((r) => colecoes.includes(r.c)).map(copia);
      const saida = fn(daColecao, chaves.map((k) => copia(docs.get(k)))) || [];
      for (const r of saida) docs.set(r.k, copia(r));
      return saida;
    },
    async limparDocs() { docs.clear(); },
    async pegarArquivo(id) { return blobs.get(id) || null; },
    async porArquivo(registro) { blobs.set(registro.id, registro); },
    async apagarArquivo(id) { blobs.delete(id); },
    async idsDeArquivos() { return [...blobs.keys()]; },
    async limparArquivos() { blobs.clear(); },
  };
}

let motorPronto = null;

/**
 * Abre o banco. Pode ser chamada várias vezes: abre uma vez só.
 * Nunca falha: sem banco, usa a memória.
 */
export function abrir() {
  if (!motorPronto) {
    motorPronto = (async () => {
      const esquema = globalThis.GOI_BANCO;
      if (!esquema || !globalThis.indexedDB) return motorMemoria();
      try {
        return motorBanco(await esquema.abrir());
      } catch {
        return motorMemoria();
      }
    })();
  }
  return motorPronto;
}

/** 'banco' quando os dados ficam guardados no aparelho; 'memoria' quando somem ao fechar a página. */
export async function modo() {
  return (await abrir()).nome;
}

// ───────────────────────── avisos de mudança ─────────────────────────

const ouvintes = new Set();
let filaDeAvisos = [];
let avisoMarcado = false;
let canal = null;

try {
  if (typeof BroadcastChannel === 'function') {
    canal = new BroadcastChannel(`${PREFIXO}dados`);
    canal.onmessage = (evento) => {
      const m = evento.data;
      if (m && Array.isArray(m.mudancas)) entregar(m.mudancas, 'outra-aba');
    };
  }
} catch {
  canal = null;
}

function entregar(mudancas, origem) {
  const colecoes = new Set(mudancas.map((m) => m.colecao));
  for (const o of [...ouvintes]) {
    // 'tudo' é o aviso de troca geral (importar backup, apagar os dados): chega para todo mundo.
    if (o.colecoes && !colecoes.has('tudo') && ![...colecoes].some((c) => o.colecoes.has(c))) continue;
    try {
      o.fn({ colecoes, mudancas, origem });
    } catch (erro) {
      console.error('Erro em quem ouve as mudanças de dados:', erro);
    }
  }
}

function avisar(mudancas, origem = 'local') {
  filaDeAvisos.push(...mudancas);
  if (avisoMarcado) return;
  avisoMarcado = true;
  queueMicrotask(() => {
    const lote = filaDeAvisos;
    filaDeAvisos = [];
    avisoMarcado = false;
    entregar(lote, origem);
    try {
      if (canal) canal.postMessage({ mudancas: lote });
    } catch { /* outra aba não é essencial */ }
  });
}

/**
 * Avisa quando algum documento muda (neste app ou em outra aba).
 * aoMudar(fn) ouve tudo; aoMudar(['pedidos', 'cotacoes'], fn) ouve só essas coleções.
 * fn recebe { colecoes: Set, mudancas: [{colecao, id, obra}], origem }.
 * @returns {() => void} função que cancela o aviso
 */
export function aoMudar(colecoesOuFn, talvezFn) {
  const fn = typeof colecoesOuFn === 'function' ? colecoesOuFn : talvezFn;
  const lista = typeof colecoesOuFn === 'function' ? null : colecoesOuFn;
  if (typeof fn !== 'function') throw new TypeError('aoMudar precisa de uma função');
  const ouvinte = { fn, colecoes: lista ? new Set([].concat(lista)) : null };
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

// ───────────────────────── documentos ─────────────────────────

let simuladoAgora = () => false;

/** A sessão informa aqui quando o app está em "ver como": toda gravação sai com simulado: true. */
export function definirSimulado(fn) {
  simuladoAgora = typeof fn === 'function' ? fn : () => false;
}

function conferirColecao(colecao) {
  if (typeof colecao !== 'string' || !FORMATO_COLECAO.test(colecao)) {
    throw new TypeError(`nome de coleção inválido: ${String(colecao)}`);
  }
}

function conferirId(id) {
  if (typeof id !== 'string' || !FORMATO_ID.test(id)) throw new TypeError(`id inválido: ${String(id)}`);
}

/** true se o texto serve como id de documento. */
export function idValido(id) {
  return typeof id === 'string' && FORMATO_ID.test(id);
}

/** true se o texto serve como nome de coleção. */
export function colecaoValida(colecao) {
  return typeof colecao === 'string' && FORMATO_COLECAO.test(colecao);
}

function registroDe(colecao, doc) {
  const r = { k: `${colecao}/${doc.id}`, c: colecao, o: typeof doc.obra === 'string' ? doc.obra : '', d: doc };
  if (doc._pend) r.p = 1;
  return r;
}

// Campos que a camada de dados põe sozinha: não contam como "campo que a pessoa mudou".
const CAMPOS_DE_CONTROLE = new Set(['id', 'criadoEm', 'atualizadoEm', '_pend', 'simulado', 'camposSimulados']);

function mesmoValor(a, b) {
  if (a === b) return true;
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

function camposMudados(antes, depois) {
  const mudados = [];
  for (const nome of new Set([...Object.keys(antes), ...Object.keys(depois)])) {
    if (!CAMPOS_DE_CONTROLE.has(nome) && !mesmoValor(antes[nome], depois[nome])) mudados.push(nome);
  }
  return mudados;
}

/**
 * Marca de simulação ("ver como").
 * - Documento que nasce em "ver como" é simulado por inteiro, para sempre (simulado: true).
 * - Documento de verdade alterado em "ver como": simulado: true e camposSimulados com os campos mexidos assim.
 *   Quando a pessoa, agindo como ela mesma, grava esses campos de novo, eles saem da lista; lista vazia,
 *   o documento volta a simulado: false. A marca não gruda no documento por causa de uma alteração antiga.
 */
function marcarSimulacao(pronto, anterior) {
  const emSimulacao = simuladoAgora() === true;
  if (!anterior) {
    pronto.simulado = pronto.simulado === true || emSimulacao;
    delete pronto.camposSimulados;
    return;
  }
  const inteiro = anterior.simulado === true && !Array.isArray(anterior.camposSimulados);
  const marcadoPorQuemChamou = pronto.simulado === true && anterior.simulado !== true;
  if (inteiro || marcadoPorQuemChamou) {
    // Só um "simulado: false" escrito de propósito, fora do "ver como", tira a marca de um documento simulado por inteiro.
    pronto.simulado = !(inteiro && pronto.simulado === false && !emSimulacao);
    delete pronto.camposSimulados;
    return;
  }
  const mudados = camposMudados(anterior, pronto);
  let campos = Array.isArray(anterior.camposSimulados) ? anterior.camposSimulados.filter((c) => typeof c === 'string') : [];
  campos = emSimulacao ? [...new Set([...campos, ...mudados])] : campos.filter((c) => !mudados.includes(c));
  pronto.simulado = campos.length > 0;
  if (campos.length) pronto.camposSimulados = campos.sort();
  else delete pronto.camposSimulados;
}

function preparar(colecao, doc, agora, anterior = null, real = false) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new TypeError('o documento precisa ser um objeto');
  const pronto = structuredClone(doc);
  if (pronto.id === undefined || pronto.id === null || pronto.id === '') pronto.id = novoId();
  conferirId(pronto.id);
  if (!pronto.criadoEm) pronto.criadoEm = (anterior && anterior.criadoEm) || agora;
  pronto.atualizadoEm = agora;
  // Falta enviar, menos o que é só deste aparelho (controle de carga e tudo o que veio do cofre).
  pronto._pend = !ficaNoAparelho(colecao, pronto);
  pronto.removido = pronto.removido === true;
  if (real) {
    // Carga feita pelo próprio app (o pacote de conteúdo): não é ato de quem está em "ver como".
    pronto.simulado = false;
    delete pronto.camposSimulados;
  } else {
    marcarSimulacao(pronto, anterior);
  }
  return pronto;
}

/**
 * Lê um documento. Devolve null se não existe.
 * Documento removido também vem (com removido: true), para o histórico continuar mostrando nomes.
 */
export async function ler(colecao, id) {
  conferirColecao(colecao);
  if (!idValido(id)) return null;
  const r = await (await abrir()).pegar(`${colecao}/${id}`);
  return r ? r.d : null;
}

function filtroDe(onde) {
  if (typeof onde === 'function') return onde;
  if (onde && typeof onde === 'object') {
    const pares = Object.entries(onde);
    return (doc) => pares.every(([campo, valor]) => doc[campo] === valor);
  }
  return null;
}

function ordenar(docs, ordem) {
  if (!ordem) return docs;
  if (typeof ordem === 'function') return docs.sort(ordem);
  const desce = ordem.startsWith('-');
  const campo = desce ? ordem.slice(1) : ordem;
  const sinal = desce ? -1 : 1;
  return docs.sort((a, b) => {
    const x = a[campo];
    const y = b[campo];
    if (x === y) return 0;
    if (x === undefined || x === null) return 1;
    if (y === undefined || y === null) return -1;
    return (x < y ? -1 : 1) * sinal;
  });
}

/**
 * Lista os documentos de uma coleção.
 * @param {string} colecao
 * @param {{obra?: string, onde?: object|function, ordem?: string|function, removidos?: boolean, limite?: number}} [opcoes]
 *   obra: só os documentos dessa obra (usa o índice [coleção, obra]; não lê o resto do banco).
 *         Se a opção estiver escrita e o valor vier vazio (undefined, null ou ''), a lista volta vazia e sai
 *         um erro no console. Para ler a coleção inteira (todas as obras), não escreva a opção "obra".
 *   onde: { campo: valor } ou função (doc) => boolean
 *   ordem: nome do campo ('ordem'), com '-' na frente para decrescente ('-quando'), ou função de comparação
 *   removidos: true para trazer também os removidos
 */
export async function listar(colecao, opcoes = {}) {
  conferirColecao(colecao);
  const motor = await abrir();
  const { obra, onde, ordem, removidos = false, limite } = opcoes;
  let registros;
  if (Object.hasOwn(opcoes, 'obra')) {
    // Quem escreveu "obra" quer só os documentos de uma obra. Se o valor veio vazio (undefined, null, ''),
    // é engano de quem chamou: devolve lista vazia, nunca a coleção inteira (misturaria obras e pessoas).
    if (typeof obra === 'string' && obra) {
      registros = await motor.porObra(colecao, obra);
    } else {
      console.error(`listar("${colecao}"): a opção "obra" veio vazia. Para ler a coleção inteira, não passe "obra".`);
      registros = [];
    }
  } else {
    registros = await motor.porColecao(colecao);
  }
  const filtro = filtroDe(onde);
  let docs = [];
  for (const r of registros) {
    const doc = r.d;
    if (!removidos && doc.removido === true) continue;
    if (filtro && !filtro(doc)) continue;
    docs.push(doc);
  }
  docs = ordenar(docs, ordem);
  return typeof limite === 'number' ? docs.slice(0, limite) : docs;
}

/** Primeiro documento que atende ao filtro, ou null. Aceita as mesmas opções de listar(). */
export async function primeiro(colecao, opcoes = {}) {
  const docs = await listar(colecao, opcoes);
  return docs.length ? docs[0] : null;
}

/** Quantos documentos (sem os removidos) a coleção tem. Aceita { obra, onde }. */
export async function contar(colecao, opcoes = {}) {
  return (await listar(colecao, opcoes)).length;
}

/**
 * Grava um documento inteiro (cria ou substitui). Sem id, cria um.
 * Marca _pend: true, criadoEm, atualizadoEm, removido e a simulação: documento que nasce em "ver como" sai com
 * simulado: true; documento que já existia segue a regra de alterar() (veja marcarSimulacao).
 * @returns {Promise<object>} o documento como ficou gravado
 */
export async function gravar(colecao, doc) {
  return (await gravarVarios([{ colecao, doc }]))[0];
}

/**
 * Grava vários documentos de uma vez, em uma transação só.
 * gravarVarios('itens', [doc, doc]) ou gravarVarios([{ colecao, doc }, …]).
 * @returns {Promise<object[]>} os documentos como ficaram gravados, na mesma ordem
 */
export async function gravarVarios(colecaoOuLista, talvezDocs) {
  const pares = typeof colecaoOuLista === 'string'
    ? (talvezDocs || []).map((doc) => ({ colecao: colecaoOuLista, doc }))
    : (colecaoOuLista || []);
  if (!pares.length) return [];
  const { prontos } = await gravarNaMesmaTransacao(pares);
  return prontos.map(({ doc }) => structuredClone(doc));
}

/**
 * Miolo de gravarVarios e de gravarComMarca: tudo em uma transação só.
 * @param {{colecao: string, doc: object}[]} pares
 * @param {{seAMarca?: (marcaAtual: object|null) => boolean, real?: boolean,
 *   conferir?: {colecao: string, onde?: object|function, se: (docs: object[]) => boolean}}} [opcoes]
 *   seAMarca: o primeiro par é a marca; a função recebe a que está no banco e, se devolver false, nada é gravado.
 *   real: os documentos não levam a marca de simulação, mesmo com o "ver como" ligado.
 *   conferir: lê a coleção inteira (filtrada por `onde`, com os removidos) DENTRO da transação e só grava se `se`
 *   devolver true.
 * @returns {Promise<{gravou: boolean, prontos: {colecao: string, doc: object}[]}>}
 */
async function gravarNaMesmaTransacao(pares, opcoes = {}) {
  const agora = tempo.agora();
  // O id nasce aqui, para a leitura do que já existe e a gravação caberem na mesma transação.
  const comId = pares.map(({ colecao, doc, mudar }) => {
    conferirColecao(colecao);
    if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new TypeError('o documento precisa ser um objeto');
    if (mudar !== undefined && typeof mudar !== 'function') throw new TypeError('mudar precisa ser uma função');
    if (mudar && !idValido(doc.id)) throw new TypeError('mudar precisa do id do documento que já existe');
    const id = doc.id === undefined || doc.id === null || doc.id === '' ? novoId() : doc.id;
    conferirId(id);
    return { colecao, doc: { ...doc, id }, mudar };
  });
  let prontos = [];
  let gravou = true;
  const motor = await abrir();
  const chaves = comId.map(({ colecao, doc }) => `${colecao}/${doc.id}`);
  const conferir = opcoes.conferir || null;
  const variasColecoes = Boolean(conferir) && Array.isArray(conferir.colecao);
  if (conferir) (variasColecoes ? conferir.colecao : [conferir.colecao]).forEach(conferirColecao);
  const filtroDaConferencia = conferir ? (filtroDe(conferir.onde) || (() => true)) : null;
  // Uma coleção: `se` recebe a lista; várias: um objeto { coleção: lista }.
  const lidosParaConferir = (daColecao) => {
    if (!variasColecoes) return daColecao.map((r) => structuredClone(r.d)).filter(filtroDaConferencia);
    const porColecao = Object.fromEntries(conferir.colecao.map((nome) => [nome, []]));
    for (const r of daColecao) {
      const doc = structuredClone(r.d);
      if (porColecao[r.c] && filtroDaConferencia(doc)) porColecao[r.c].push(doc);
    }
    return porColecao;
  };
  const decidir = (daColecao, atuais) => {
    if (conferir && !conferir.se(lidosParaConferir(daColecao))) {
      // O que está no banco agora não deixa gravar (outra aba chegou antes, por exemplo): não grava nada.
      gravou = false;
      prontos = [];
      return [];
    }
    if (typeof opcoes.seAMarca === 'function' && !opcoes.seAMarca(atuais[0] ? structuredClone(atuais[0].d) : null)) {
      // A marca no banco não é a esperada (outra aba, ou outra tentativa, chegou antes): não grava nada.
      gravou = false;
      prontos = [];
      return [];
    }
    // O mesmo documento duas vezes na lista: o segundo já vê o primeiro como o que existia.
    const jaVistos = new Map();
    prontos = [];
    comId.forEach(({ colecao, doc, mudar }, i) => {
      const chave = `${colecao}/${doc.id}`;
      const anterior = jaVistos.has(chave) ? jaVistos.get(chave) : (atuais[i] ? atuais[i].d : null);
      let base = doc;
      if (mudar) {
        // Par com `mudar`: o documento novo sai do que está no banco AGORA (lido nesta transação). Sem documento,
        // ou com `mudar` devolvendo null, esse par não grava nada (os outros seguem).
        if (!anterior) return;
        base = mudar(structuredClone(anterior));
        if (!base) return;
        base = { ...base, id: doc.id, criadoEm: anterior.criadoEm };
      }
      const pronto = preparar(colecao, base, agora, anterior, opcoes.real === true && !mudar);
      jaVistos.set(chave, pronto);
      prontos.push({ colecao, doc: pronto });
    });
    return prontos.map(({ colecao, doc }) => registroDe(colecao, doc));
  };
  await (conferir
    ? motor.transformarComColecao(conferir.colecao, chaves, decidir)
    : motor.transformarVarios(chaves, (atuais) => decidir([], atuais)));
  if (prontos.length) avisar(prontos.map(({ colecao, doc }) => ({ colecao, id: doc.id, obra: doc.obra || null })));
  return { gravou, prontos };
}

/**
 * Grava vários documentos em uma transação só, mas apenas se o que está agora na coleção `colecao` deixar:
 * a leitura da coleção e a gravação acontecem na MESMA transação, então duas abas não passam juntas
 * pela mesma conferência (a segunda já vê o que a primeira gravou).
 * Serve para gastar Tijolos: "o saldo ainda cobre?" e o lançamento do gasto não podem se separar.
 * @param {{colecao?: string, colecoes?: string[], onde?: object|function}} alvo a coleção conferida (com os removidos;
 *   filtre em `se`); com `colecoes`, várias coleções lidas na mesma transação (o mesmo `onde` vale para todas)
 * @param {(docs: object[]|Object<string, object[]>) => boolean} se recebe os documentos da coleção (com `colecoes`, um
 *   objeto { coleção: documentos }); true para gravar
 * @param {{colecao: string, doc: object}[]} pares o que gravar
 * @returns {Promise<{gravou: boolean, docs: object[]}>} gravou: false quando a conferência não deixou
 */
export async function gravarSeConferir(alvo, se, pares) {
  const varias = alvo && Array.isArray(alvo.colecoes);
  if (!alvo || (varias ? !alvo.colecoes.length || alvo.colecoes.some((c) => typeof c !== 'string') : typeof alvo.colecao !== 'string')) {
    throw new TypeError('a conferência precisa da coleção');
  }
  if (typeof se !== 'function') throw new TypeError('a conferência precisa da função que decide');
  if (!pares || !pares.length) return { gravou: false, docs: [] };
  const colecao = varias ? [...new Set(alvo.colecoes)] : alvo.colecao;
  const { gravou, prontos } = await gravarNaMesmaTransacao(pares, { conferir: { colecao, onde: alvo.onde, se } });
  return { gravou, docs: prontos.map(({ doc }) => structuredClone(doc)) };
}

/**
 * Carga que não pode repetir (o pacote de conteúdo, por exemplo): grava a marca e os documentos em UMA
 * transação, e só se a marca ainda não existir. Ou entra tudo, ou não entra nada.
 * Os documentos entram como de verdade (sem a marca de simulação), mesmo com o "ver como" ligado.
 * @param {{colecao: string, doc: object}} marca documento de controle, com id fixo (é ele que impede a repetição)
 * @param {{colecao: string, doc: object}[]} pares os documentos da carga
 * @returns {Promise<{gravou: boolean, quantos: number}>} gravou: false quando a marca já existia
 */
export async function gravarUmaVez(marca, pares) {
  return gravarComMarca(marca, pares, (atual) => !atual || atual.removido === true);
}

/**
 * Como gravarUmaVez, mas quem decide se grava é a função `seAMarca`, que recebe a marca que está no banco
 * (ou null) dentro da mesma transação. Serve para a atualização do pacote: só entra se a marca ainda for
 * a que foi lida antes (duas abas não aplicam a mesma atualização duas vezes).
 * @param {{colecao: string, doc: object}} marca documento de controle, com id fixo
 * @param {{colecao: string, doc: object}[]} pares os documentos que entram junto
 * @param {(marcaAtual: object|null) => boolean} seAMarca true para gravar
 * @returns {Promise<{gravou: boolean, quantos: number}>}
 */
// Um par pode trazer `mudar: (atual) => novo|null` (com `doc: { id }` do documento que já existe): o documento
// gravado sai do que está no banco na mesma transação; null não grava esse par.
export async function gravarComMarca(marca, pares, seAMarca) {
  if (!marca || !marca.doc || !idValido(marca.doc.id)) throw new TypeError('a gravação com marca precisa de uma marca com id');
  if (typeof seAMarca !== 'function') throw new TypeError('a gravação com marca precisa da função que confere a marca');
  const { gravou, prontos } = await gravarNaMesmaTransacao([marca, ...(pares || [])], { seAMarca, real: true });
  return { gravou, quantos: gravou ? prontos.length - 1 : 0 };
}

/**
 * Muda campos de um documento que já existe, sem perder os outros.
 * mudancas pode ser um objeto ({ situacao: 'comprado' }) ou uma função (docAtual) => docNovo.
 * @returns {Promise<object|null>} o documento novo, ou null se ele não existe
 */
export async function alterar(colecao, id, mudancas) {
  conferirColecao(colecao);
  conferirId(id);
  const agora = tempo.agora();
  const saida = await (await abrir()).transformar(`${colecao}/${id}`, (atual) => {
    if (!atual) return null;
    const base = atual.d;
    const novo = typeof mudancas === 'function' ? mudancas(structuredClone(base)) : { ...base, ...mudancas };
    if (!novo) return null;
    const pronto = preparar(colecao, { ...novo, id, criadoEm: base.criadoEm }, agora, base);
    return registroDe(colecao, pronto);
  });
  if (!saida) return null;
  avisar([{ colecao, id, obra: saida.d.obra || null }]);
  return structuredClone(saida.d);
}

function vazioDe(valor) {
  if (typeof valor === 'string') return '';
  if (Array.isArray(valor)) return [];
  return null;
}

/**
 * Remove um documento. Nada é apagado: o registro fica com removido: true.
 * @param {{esvaziar?: string[], pessoais?: boolean}} [opcoes]
 *   esvaziar: campos que ficam vazios no mesmo registro (['cpf', 'pix'])
 *   pessoais: true esvazia os campos pessoais conhecidos da coleção (CAMPOS_PESSOAIS)
 */
export async function remover(colecao, id, opcoes = {}) {
  const campos = [...(opcoes.esvaziar || []), ...(opcoes.pessoais ? (CAMPOS_PESSOAIS[colecao] || []) : [])];
  return alterar(colecao, id, (doc) => {
    const novo = { ...doc, removido: true, removidoEm: tempo.agora() };
    for (const campo of campos) {
      if (Object.hasOwn(novo, campo)) novo[campo] = vazioDe(novo[campo]);
    }
    return novo;
  });
}

// ───────────────────────── arquivos ─────────────────────────

const enderecos = new Map();

/**
 * Guarda um arquivo (foto, nota, projeto, comprovante) e devolve o id dele.
 * @param {Blob} blob
 * @param {{nome?: string, id?: string}} [opcoes]
 */
export async function gravarArquivo(blob, opcoes = {}) {
  if (!(blob instanceof Blob)) throw new TypeError('gravarArquivo precisa de um Blob');
  const id = opcoes.id || novoId();
  conferirId(id);
  await (await abrir()).porArquivo({
    id,
    blob,
    tipo: blob.type || 'application/octet-stream',
    tamanho: blob.size,
    nome: typeof opcoes.nome === 'string' ? opcoes.nome.slice(0, 120) : '',
    criadoEm: opcoes.criadoEm || tempo.agora(),
  });
  soltarEndereco(id);
  return id;
}

/** Lê um arquivo guardado. Devolve o Blob, ou null se não existe. */
export async function lerArquivo(id) {
  if (!idValido(id)) return null;
  const r = await (await abrir()).pegarArquivo(id);
  return r ? r.blob : null;
}

/** Dados do arquivo sem o conteúdo: { id, tipo, tamanho, nome, criadoEm }, ou null. */
export async function infoArquivo(id) {
  if (!idValido(id)) return null;
  const r = await (await abrir()).pegarArquivo(id);
  return r ? { id: r.id, tipo: r.tipo, tamanho: r.tamanho, nome: r.nome, criadoEm: r.criadoEm } : null;
}

/** Apaga um arquivo do depósito. */
export async function apagarArquivo(id) {
  if (!idValido(id)) return;
  await (await abrir()).apagarArquivo(id);
  soltarEndereco(id);
}

/** Ids de todos os arquivos guardados. */
export async function idsDeArquivos() {
  return (await abrir()).idsDeArquivos();
}

/**
 * Endereço (blob:) para mostrar o arquivo em <img> ou abrir em outra aba.
 * O app solta esses endereços sozinho ao trocar de tela.
 * @returns {Promise<string|null>}
 */
export async function enderecoDoArquivo(id) {
  if (enderecos.has(id)) return enderecos.get(id);
  const blob = await lerArquivo(id);
  if (!blob) return null;
  const endereco = URL.createObjectURL(blob);
  enderecos.set(id, endereco);
  return endereco;
}

function soltarEndereco(id) {
  const endereco = enderecos.get(id);
  if (endereco) {
    URL.revokeObjectURL(endereco);
    enderecos.delete(id);
  }
}

/** Solta todos os endereços criados por enderecoDoArquivo() (apagar os dados, limpar os arquivos). */
export function soltarEnderecos() {
  for (const id of [...enderecos.keys()]) soltarEndereco(id);
}

/**
 * Tira do cache os endereços criados até aqui (a tela nova pede os dela) e devolve a função que os solta.
 * O roteador chama ao começar a trocar de tela e só solta depois que a tela nova entrou na página: até lá a tela
 * velha continua à mostra, e a foto com loading="lazy" ainda pode pedir o arquivo (endereço solto antes da hora
 * dá "Failed to load resource" no console).
 * @returns {() => void}
 */
export function separarEnderecos() {
  const velhos = [...enderecos.values()];
  enderecos.clear();
  let soltos = false;
  return () => {
    if (soltos) return;
    soltos = true;
    for (const endereco of velhos) URL.revokeObjectURL(endereco);
  };
}

// ───────────────────────── espaço ─────────────────────────

/** Pede ao navegador para não apagar os dados sozinho. Devolve true se ele aceitou. */
export async function pedirPersistencia() {
  try {
    if (!navigator.storage || !navigator.storage.persist) return false;
    if (navigator.storage.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage.persist()) === true;
  } catch {
    return false;
  }
}

/**
 * Espaço usado no aparelho.
 * @returns {Promise<{disponivel: boolean, usado: number, total: number, fracao: number, alerta: boolean, protegido: boolean}>}
 *   usado e total em bytes; fracao de 0 a 1; alerta: true quando passa de 60%; protegido: o navegador prometeu não apagar.
 */
export async function espaco() {
  const vazio = { disponivel: false, usado: 0, total: 0, fracao: 0, alerta: false, protegido: false };
  try {
    if (!navigator.storage || !navigator.storage.estimate) return vazio;
    const e = await navigator.storage.estimate();
    const usado = Number(e.usage) || 0;
    const total = Number(e.quota) || 0;
    const fracao = total > 0 ? usado / total : 0;
    let protegido = false;
    try {
      protegido = navigator.storage.persisted ? (await navigator.storage.persisted()) === true : false;
    } catch {
      protegido = false;
    }
    return { disponivel: true, usado, total, fracao, alerta: fracao > 0.6, protegido };
  } catch {
    return vazio;
  }
}

// ───────────────────────── para a sincronização ─────────────────────────

/**
 * Documentos que ainda não foram enviados: [{ colecao, doc }].
 * Nunca traz o que é só deste aparelho (controle de carga e o que veio do cofre), mesmo que a marca de
 * envio tenha chegado ligada por um backup antigo, nem as coleções com dados de pessoas e as da rede
 * (COLECOES_QUE_NAO_SINCRONIZAM), nem o
 * histórico que fala delas. Em obras e casas, `notaEm` vai vazio; no fechamento, sem nome e valor da equipe
 * (copiaParaEnviar).
 */
export async function pendentes() {
  const registros = await (await abrir()).pendentes();
  return registros.filter((r) => !naoSincroniza(r.c, r.d)).map((r) => ({ colecao: r.c, doc: copiaParaEnviar(r.c, r.d) }));
}

/**
 * Põe de novo na fila de envio tudo o que sincroniza (servidor novo: ele começa sem nada daqui). Não muda
 * atualizadoEm nem o conteúdo; só a marca _pend. Um documento por vez, cada um na sua transação.
 * @returns {Promise<number>} quantos documentos voltaram para a fila
 */
export async function marcarTudoParaEnviar() {
  const motor = await abrir();
  const chaves = (await motor.todos()).filter((r) => r.d && !r.d._pend && !naoSincroniza(r.c, r.d)).map((r) => r.k);
  let marcados = 0;
  for (let i = 0; i < chaves.length; i += 200) {
    // Lido e gravado na mesma transação: o que mudou entre a lista e aqui não volta para trás.
    const feitos = await motor.transformarVarios(chaves.slice(i, i + 200), (atuais) => atuais
      .filter((atual) => atual && !atual.d._pend && !naoSincroniza(atual.c, atual.d))
      .map((atual) => registroDe(atual.c, { ...atual.d, _pend: true })));
    marcados += feitos.length;
  }
  if (marcados) avisar([{ colecao: 'tudo', id: '', obra: null }], 'sincronizacao');
  return marcados;
}

/**
 * Marca um documento como enviado, se ele não mudou depois do envio.
 * @param {string} atualizadoEm o valor de atualizadoEm que foi enviado
 * @returns {Promise<boolean>} true se marcou
 */
export async function marcarEnviado(colecao, id, atualizadoEm) {
  conferirColecao(colecao);
  conferirId(id);
  const saida = await (await abrir()).transformar(`${colecao}/${id}`, (atual) => {
    if (!atual || atual.d.atualizadoEm !== atualizadoEm) return null;
    return registroDe(colecao, { ...atual.d, _pend: false });
  });
  return saida !== null;
}

/**
 * Guarda um documento que veio do servidor. Não passa por cima do que ainda falta enviar daqui.
 * @returns {Promise<boolean>} true se gravou
 */
export async function receber(colecao, doc) {
  conferirColecao(colecao);
  if (!doc || !idValido(doc.id)) return false;
  // O que é só deste aparelho também não entra por aqui: servidor nenhum grava controle de carga nem dado do cofre.
  // Nem dados de pessoas: nesta entrega eles não sincronizam em nenhum sentido.
  if (naoSincroniza(colecao, doc) || COLECOES_QUE_NAO_ENTRAM.includes(colecao)) return false;
  const limpo = { ...semCamposDoAparelho(colecao, structuredClone(doc)), _pend: false, removido: doc.removido === true, simulado: doc.simulado === true };
  let gravou = false;
  await (await abrir()).transformar(`${colecao}/${doc.id}`, (atual) => {
    if (atual && atual.d._pend) return null;
    gravou = true;
    // O que é só deste aparelho dentro do documento (dados de compra da casa) continua como está aqui; o campo que
    // sai vazio (notaEm) ou mudado (a lista e o gasto do fechamento) também: o que vem de fora não apaga o daqui.
    const daqui = [...(CAMPOS_SO_DO_APARELHO[colecao] || []), ...Object.keys(CAMPOS_QUE_SAEM_VAZIOS[colecao] || {}), ...(CAMPOS_QUE_SAEM_MUDADOS[colecao] || [])];
    for (const campo of daqui) {
      if (atual && Object.hasOwn(atual.d, campo)) limpo[campo] = atual.d[campo];
    }
    return registroDe(colecao, atual ? manterMarcas(colecao, limpo, atual.d) : limpo);
  });
  if (gravou) avisar([{ colecao, id: doc.id, obra: limpo.obra || null }], 'sincronizacao');
  return gravou;
}

// ───────────────────────── para o backup e para "apagar os dados" ─────────────────────────

/** Todos os documentos do banco, como estão: [{ colecao, doc }]. */
export async function tudo() {
  const registros = await (await abrir()).todos();
  return registros.map((r) => ({ colecao: r.c, doc: r.d }));
}

/** Quantos documentos o banco tem, contando os removidos. */
export async function totalDeDocumentos() {
  return (await abrir()).contar();
}

/**
 * Troca todos os documentos pelos da lista, sem mexer nas marcas (_pend, datas, simulado).
 * Usada só pelo backup. Os arquivos são trocados à parte (limparArquivos + gravarArquivo).
 * @param {{colecao: string, doc: object}[]} pares
 */
export async function substituirDocumentos(pares) {
  const registros = [];
  for (const { colecao, doc } of pares) {
    if (!colecaoValida(colecao) || !doc || !idValido(doc.id)) continue;
    registros.push(registroDe(colecao, structuredClone(doc)));
  }
  const motor = await abrir();
  await motor.limparDocs();
  for (let i = 0; i < registros.length; i += 500) await motor.por(registros.slice(i, i + 500));
  avisar([{ colecao: 'tudo', id: '', obra: null }], 'importacao');
  return registros.length;
}

/** Apaga todos os arquivos do depósito. */
export async function limparArquivos() {
  await (await abrir()).limparArquivos();
  soltarEnderecos();
}

const filasLocais = new Map();

/**
 * Roda `fn` em ordem com as outras chamadas do mesmo nome, em TODAS as abas deste app no aparelho
 * (navigator.locks). Onde o navegador não tem navigator.locks, a ordem vale só dentro desta aba.
 * Não chame de dentro de outra chamada com o mesmo nome: a segunda esperaria a primeira para sempre.
 * @template T
 * @param {string} nome nome da fila, com o prefixo "goi-" (por exemplo 'goi-liberacao')
 * @param {() => Promise<T>|T} fn
 * @returns {Promise<T>}
 */
export function emOrdemNoAparelho(nome, fn) {
  const travas = typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function' ? navigator.locks : null;
  if (travas) return travas.request(nome, () => fn());
  const anterior = filasLocais.get(nome) || Promise.resolve();
  const proxima = anterior.then(fn, fn);
  filasLocais.set(nome, proxima.catch(() => {}));
  return proxima;
}

/**
 * Chaves locais que "apagar os dados" e "importar backup" não tocam: o aparelho continua liberado, com o mesmo
 * tema e a mesma letra, as contagens de senhas erradas (da liberação e do cofre) continuam (senão apagar ou importar zeraria a
 * espera) e a data do último backup feito neste aparelho também. A marca das boas-vindas ("goi-boas-vindas", só
 * { vista }: o aparelho já as viu; docs/inicio-do-app.md, seção 7.5) também fica: depois de apagar, o app abre na tela
 * de entrar, como antes. A escolha feita nelas ("goi-boas-vindas-escolha") é dado da pessoa e sai com o resto.
 */
export const CHAVES_QUE_FICAM = Object.freeze([
  `${PREFIXO}acesso`, `${PREFIXO}tema`, `${PREFIXO}letra`, `${PREFIXO}liberacao-tentativas`, `${PREFIXO}cofre-tentativas`, `${PREFIXO}ultimo-backup`,
  `${PREFIXO}boas-vindas`,
]);

/**
 * Nome da fila da sincronização (emOrdemNoAparelho): a volta de envio e chegada, "apagar os dados" e "importar
 * backup" usam a mesma, para o que chega do servidor nunca cair no banco que acabou de ser apagado ou trocado.
 */
export const FILA_DA_SINCRONIZACAO = `${PREFIXO}sync`;

/**
 * Apaga os dados do usuário neste aparelho: documentos, arquivos e chaves "goi-*" (uma a uma).
 * Não toca em nada que não seja deste app. A cópia do app para uso sem internet continua.
 * Espera a volta de sincronização que estiver no meio (FILA_DA_SINCRONIZACAO). Não chame de dentro dela.
 */
export function apagarTudo() {
  return emOrdemNoAparelho(FILA_DA_SINCRONIZACAO, apagarAgora);
}

async function apagarAgora() {
  const motor = await abrir();
  await motor.limparDocs();
  await motor.limparArquivos();
  soltarEnderecos();
  for (const chave of local.chaves()) {
    if (!CHAVES_QUE_FICAM.includes(chave)) local.apagar(chave);
  }
  avisar([{ colecao: 'tudo', id: '', obra: null }], 'apagar');
}
