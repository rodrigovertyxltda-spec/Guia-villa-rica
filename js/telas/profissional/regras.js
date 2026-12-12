// O lado do profissional ("Sou profissional"), regras puras das telas: os passos do cadastro, a leitura dos campos
// do formulário, os avisos do texto de um trabalho publicado (telefone, e-mail, CPF, endereço com número, placa), os
// selos automáticos de um trabalho, os tamanhos das imagens para o WhatsApp, as listas das consultas e os pedidos de
// orçamento de exemplo. Sem tela, sem banco, sem relógio e sem rede: roda também no Node (testes de unidade).
// As regras do cadastro, da consulta e do recebimento ficam em js/nucleo (profissionais.js, consultas.js,
// recebimentos.js); aqui só o que é da tela.

import { NOME } from '../../marca.js';
import { normalizar, PADROES, UFS } from '../../nucleo/modelo.js';
import { paraCentavos, formatarValor } from '../../nucleo/dinheiro.js';
import {
  validarCadastro, conselhosDasProfissoes, temContato, perfilPublico, textoDaCobranca, textoDoRegistro, nomeDoEstado,
  LIMITES, tijolosDaConsulta, nomesDasProfissoesDoCadastro, nomeDaEmpresaDe, selosDosJeitos, textoDaEquipe,
} from '../../nucleo/profissionais.js';
import { SITUACOES_FINAIS, ehMomento, minutosEntre, podeEntrar, somarMinutos } from '../../nucleo/consultas.js';
import { dividir, divisaoValida } from '../../nucleo/recebimentos.js';

/** As coleções desta área. Todas ficam no aparelho e no backup; nenhuma deve ir na sincronização (pedido à integração). */
export const COLECOES = Object.freeze({
  cadastro: 'profissionais',
  consultas: 'consultas',
  mensagens: 'consultaMensagens',
  recebimentos: 'recebimentos',
  saques: 'saques',
  chaves: 'chavesPix',
  pedidos: 'pedidosDeOrcamento',
  trabalhos: 'trabalhos',
});

/** Textos fixos da área (um lugar só). */
export const TEXTOS = Object.freeze({
  convite: 'Você trabalha com obra? Cadastre-se e receba clientes.',
  semCusto: 'O cadastro não custa nada a mais.',
  contador: 'Como declarar o que recebe é com o seu contador.',
  saqueSimulado: 'simulação: o dinheiro de verdade chega com o servidor',
  videoSimulado: 'simulação: a chamada de verdade chega com o servidor',
  vitrineSimulada: 'simulação: a vitrine para todo mundo chega com o servidor',
  antesDePublicar: 'Não mostre endereço, número da casa, placa de carro nem rosto de quem não deixou.',
  aceite: 'Usar os meus preços, sem o meu nome, para a referência de preços da região',
  explicaAceite: 'Os seus preços entram na conta da faixa de preço da região só junto com os de pelo menos mais 4 pessoas, sem nome. A faixa deixa de fora o preço mais alto e o mais baixo e sai arredondada, para ninguém ser descoberto.',
  pdfSimulado: 'simulado neste aparelho',
});

// ───────────────────────── passos do cadastro ─────────────────────────

/**
 * Todos os passos, na ordem natural da conversa: quem é, o que faz, como trabalha, onde atende, a formação (e o
 * registro, só quando alguma profissão escolhida tem conselho), como cobra, e o que é opcional no fim (consulta online
 * e fotos) antes de conferir e gravar.
 */
export const PASSOS = Object.freeze(['nome', 'profissoes', 'como', 'onde', 'formacao', 'registro', 'cobranca', 'consulta', 'portfolio', 'aceite']);

/** Título de cada passo (uma pergunta por tela). */
export const TITULOS_DOS_PASSOS = Object.freeze({
  nome: 'Seu nome no perfil',
  profissoes: 'O que você faz?',
  formacao: 'Sua formação',
  registro: 'Registro no conselho',
  onde: 'Onde você atende?',
  como: 'Como você trabalha?',
  cobranca: 'Como você cobra?',
  consulta: 'Consulta online (opcional)',
  portfolio: 'Fotos do seu trabalho (opcional)',
  aceite: 'Confira e grave',
});

/** Campos de validarCadastro que cada passo mostra (prefixo: 'cobrancas' pega 'cobrancas.0.valorMin'). */
const CAMPOS_DO_PASSO = Object.freeze({
  nome: ['nome', 'especialidade'],
  profissoes: ['profissoes', 'outraProfissao'],
  formacao: ['formacao'],
  registro: ['registro'],
  onde: ['uf', 'cidades'],
  como: ['jeitos', 'equipe', 'pessoa', 'temEmpresa', 'nomeDaEmpresa'],
  cobranca: ['cobrancas'],
  consulta: ['precoDaConsulta', 'online', 'agenda'],
  portfolio: ['portfolio'],
  aceite: ['aceiteReferencia'],
});

/** Fotos do portfólio e tamanho da legenda. */
export const PORTFOLIO = Object.freeze({ maximo: 12, legenda: 120 });

/**
 * Os passos que valem para este cadastro (sem o de registro quando nenhuma profissão escolhida tem conselho).
 * @param {object} cadastro
 * @param {object|object[]} profissoes dados/profissoes.json
 * @returns {string[]}
 */
export function passosDoCadastro(cadastro, profissoes) {
  const temConselho = conselhosDasProfissoes((cadastro && cadastro.profissoes) || [], profissoes).length > 0;
  return PASSOS.filter((p) => p !== 'registro' || temConselho);
}

/** O passo seguinte (null no último). */
export function passoSeguinte(passo, passos) {
  const i = passos.indexOf(passo);
  return i >= 0 && i < passos.length - 1 ? passos[i + 1] : null;
}

/** O passo anterior (null no primeiro). Um passo que saiu da lista volta para o primeiro. */
export function passoAnterior(passo, passos) {
  const i = passos.indexOf(passo);
  return i > 0 ? passos[i - 1] : null;
}

function campoDoPasso(passo, campo) {
  return (CAMPOS_DO_PASSO[passo] || []).some((c) => campo === c || campo.startsWith(`${c}.`));
}

/** Erros do portfólio (a regra do cadastro não confere as fotos). */
export function errosDoPortfolio(portfolio) {
  const erros = [];
  const lista = Array.isArray(portfolio) ? portfolio : [];
  if (lista.length > PORTFOLIO.maximo) erros.push({ campo: 'portfolio', texto: `Ponha até ${PORTFOLIO.maximo} fotos.` });
  lista.forEach((f, i) => {
    const legenda = typeof (f && f.legenda) === 'string' ? f.legenda.trim() : '';
    if (legenda.length > PORTFOLIO.legenda) erros.push({ campo: `portfolio.${i}`, texto: `A legenda pode ter até ${PORTFOLIO.legenda} letras.` });
    else if (temContato(legenda)) erros.push({ campo: `portfolio.${i}`, texto: 'O perfil não mostra contato: tire telefone, e-mail e documento da legenda.' });
  });
  return erros;
}

/**
 * Os erros do cadastro que são deste passo.
 * @param {string} passo
 * @param {object} cadastro
 * @param {{profissoes: object, rede: object}} contexto
 * @returns {{campo: string, texto: string}[]}
 */
export function errosDoPasso(passo, cadastro, contexto) {
  if (passo === 'portfolio') return errosDoPortfolio(cadastro && cadastro.portfolio);
  const { erros } = validarCadastro(cadastro, contexto);
  return erros.filter((e) => campoDoPasso(passo, e.campo));
}

/**
 * O cadastro inteiro está pronto para gravar? Devolve o primeiro passo com erro (para a tela voltar a ele).
 * @returns {{ok: boolean, erros: object[], passo: string|null}}
 */
export function conferirCadastroInteiro(cadastro, contexto) {
  const { erros } = validarCadastro(cadastro, contexto);
  const todos = [...erros, ...errosDoPortfolio(cadastro && cadastro.portfolio)];
  const passos = passosDoCadastro(cadastro, contexto.profissoes);
  const passo = passos.find((p) => todos.some((e) => campoDoPasso(p, e.campo))) || null;
  return { ok: todos.length === 0, erros: todos, passo };
}

// ───────────────────────── leitura dos campos ─────────────────────────

function texto(valor) {
  return typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : '';
}

/** "Cidade A, Cidade B; Cidade C" → ['Cidade A', 'Cidade B', 'Cidade C'] (sem repetir, na ordem). */
export function lerCidades(valor) {
  const vistas = new Set();
  const saida = [];
  // Falado ("Goiânia e Aparecida") ou escrito com vírgula: " e " também separa.
  for (const parte of String(valor ?? '').split(/[,;\n]+|\s+e\s+/i)) {
    const nome = texto(parte);
    if (!nome) continue;
    const chave = normalizar(nome);
    if (vistas.has(chave)) continue;
    vistas.add(chave);
    saida.push(nome);
  }
  return saida;
}

/** Nomes dos dias, de domingo (0) a sábado (6). */
export const DIAS_DA_SEMANA = Object.freeze(['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']);

/**
 * A agenda da semana a partir do formulário: dia-N (marcado), inicio-N e fim-N ('HH:MM').
 * @param {object} valores lerFormulario
 * @returns {{diaDaSemana: number, inicio: string, fim: string}[]}
 */
export function lerAgenda(valores) {
  const agenda = [];
  for (let d = 0; d < 7; d += 1) {
    if (valores[`dia-${d}`] !== true) continue;
    agenda.push({ diaDaSemana: d, inicio: texto(valores[`inicio-${d}`]), fim: texto(valores[`fim-${d}`]) });
  }
  return agenda;
}

/**
 * Lê um valor de cobrança digitado: reais (centavos) ou, na forma 'percentual', pontos inteiros.
 * @returns {{valor: number|null, erro: string}} valor null quando o campo está vazio
 */
export function lerValorDaCobranca(valor, percentual) {
  const bruto = texto(valor).replace(/%$/, '').trim();
  if (!bruto) return { valor: null, erro: '' };
  if (percentual) {
    const n = Number(bruto.replace(',', '.'));
    return Number.isInteger(n) ? { valor: n, erro: '' } : { valor: null, erro: 'Escreva o percentual em número inteiro, como 10.' };
  }
  const centavos = paraCentavos(bruto);
  return centavos === null || centavos < 0 ? { valor: null, erro: 'Escreva o valor em reais, como 250 ou 1.500,00.' } : { valor: centavos, erro: '' };
}

/** O valor de volta para o campo ("250,00" ou "10"). */
export function valorParaCampo(valor, percentual) {
  if (valor === null || valor === undefined) return '';
  return percentual ? String(valor) : formatarValor(valor);
}

function formaEhPercentual(rede, forma) {
  const f = rede && Array.isArray(rede.formasDeCobrar) ? rede.formasDeCobrar.find((x) => x.id === forma) : null;
  return Boolean(f && f.valor === 'percentual');
}

/**
 * As formas de cobrar a partir do formulário do passo "Como você cobra": linhas 0..n-1 com forma-i, min-i, max-i,
 * combinar-i e obs-i. Linha sem forma e sem nada escrito é ignorada.
 * @param {object} valores lerFormulario
 * @param {number} linhas quantas linhas o formulário tem
 * @param {object} rede dados/rede.json
 * @returns {{cobrancas: object[], erros: {campo: string, texto: string}[]}} erros: valor que não deu para ler
 */
export function lerCobrancas(valores, linhas, rede) {
  const cobrancas = [];
  const erros = [];
  for (let i = 0; i < linhas; i += 1) {
    const forma = texto(valores[`forma-${i}`]);
    const min = valores[`min-${i}`];
    const max = valores[`max-${i}`];
    const obs = texto(valores[`obs-${i}`]);
    const combinar = valores[`combinar-${i}`] === true;
    // "até" em branco é preço fechado (o mesmo valor nas duas pontas); "ou mais" só com "a partir de" marcado.
    const aPartir = valores[`apartir-${i}`] === true;
    if (!forma && !texto(min) && !texto(max) && !obs && !combinar) continue;
    const n = cobrancas.length;
    const percentual = formaEhPercentual(rede, forma);
    const a = lerValorDaCobranca(min, percentual);
    const b = lerValorDaCobranca(max, percentual);
    if (a.erro) erros.push({ campo: `cobrancas.${n}.valorMin`, texto: a.erro });
    if (b.erro) erros.push({ campo: `cobrancas.${n}.valorMax`, texto: b.erro });
    let cob;
    if (percentual) {
      cob = { forma, percentual: a.valor ?? b.valor, observacao: obs };
      if (a.valor !== null && b.valor !== null && b.valor !== a.valor) cob.percentualMax = b.valor;
    } else if (combinar) {
      cob = { forma, valorMin: null, valorMax: null, aCombinar: true, observacao: obs };
    } else {
      const fechado = a.valor !== null && b.valor === null && !aPartir;
      cob = { forma, valorMin: a.valor, valorMax: fechado ? a.valor : b.valor, observacao: obs };
    }
    cobrancas.push(cob);
  }
  return { cobrancas, erros };
}

// ───────────────────────── o perfil que o cliente vê ─────────────────────────

/**
 * O perfil para mostrar (a prévia e o cartão da tela inicial): sem telefone, e-mail, CPF, CNPJ e chave Pix.
 * @param {object} cadastro
 * @param {{profissoes: object, rede: object, valorDoTijolo?: number}} contexto
 * @returns {{nome: string, profissoes: string[], especialidade: string, registro: string, lugar: string,
 *   empresa: string, equipe: string, jeitos: string[], cobrancas: string[], consulta: {preco: number, tijolos:
 *   number|null}|null, online: boolean, fotos: number}} profissoes: as da lista e a escrita pela pessoa; jeitos: os
 *   selos ("Autônomo", "MEI", "Empresa", "Consultor")
 */
export function perfilParaMostrar(cadastro, contexto) {
  const p = perfilPublico(cadastro || {});
  const nomes = nomesDasProfissoesDoCadastro(p, contexto.profissoes);
  const cidades = Array.isArray(p.cidades) ? p.cidades.filter(Boolean) : [];
  const estado = UFS.includes(p.uf) ? nomeDoEstado(p.uf) : '';
  const preco = Number.isSafeInteger(p.precoDaConsulta) ? p.precoDaConsulta : null;
  return {
    nome: texto(p.nome),
    profissoes: nomes,
    especialidade: texto(p.especialidade),
    registro: textoDoRegistro(p.registro),
    lugar: [cidades.join(', '), estado].filter(Boolean).join(' · '),
    empresa: texto(nomeDaEmpresaDe(p, contexto.rede)),
    equipe: textoDaEquipe(p, contexto.rede),
    jeitos: selosDosJeitos(p, contexto.rede),
    cobrancas: (Array.isArray(p.cobrancas) ? p.cobrancas : []).map((c) => [textoDaCobranca(c, contexto.rede), texto(c && c.observacao)].filter(Boolean).join(' · ')).filter(Boolean),
    consulta: preco === null ? null : {
      preco,
      tijolos: tijolosDaConsulta(preco, contexto.valorDoTijolo),
      duracaoMin: contexto.rede && contexto.rede.consulta && Number.isInteger(contexto.rede.consulta.duracaoMin) ? contexto.rede.consulta.duracaoMin : 30,
    },
    online: p.online === true && preco !== null,
    fotos: Array.isArray(p.portfolio) ? p.portfolio.length : 0,
  };
}

/**
 * As contas da consulta para o profissional: quantos Tijolos do app o cliente paga e quanto ele recebe.
 * @param {number} preco centavos (por consulta, de duracaoMin minutos)
 * @param {{rede: object, valorDoTijolo: number}} contexto
 * @returns {{tijolos: number|null, parte: number, percentual: number}|null}
 */
export function contasDaConsulta(preco, contexto) {
  if (!Number.isSafeInteger(preco) || preco <= 0) return null;
  const divisao = contexto.rede.consulta.divisao;
  // Divisão errada no arquivo da rede: sem conta (a tela não mostra o que não dá para calcular).
  if (!divisaoValida(divisao)) return null;
  return { tijolos: tijolosDaConsulta(preco, contexto.valorDoTijolo), parte: dividir(preco, divisao).profissional, percentual: divisao.profissional };
}

// ───────────────────────── consultas ─────────────────────────

/** Clientes de exemplo (o outro lado simulado). */
export const CLIENTES_DE_EXEMPLO = Object.freeze([
  Object.freeze({ id: 'clienteexemploa', nome: 'Cliente Exemplo A' }),
  Object.freeze({ id: 'clienteexemplob', nome: 'Cliente Exemplo B' }),
  Object.freeze({ id: 'clienteexemploc', nome: 'Cliente Exemplo C' }),
]);

/** O próximo cliente de exemplo (gira pela lista conforme quantas consultas já existem). */
export function clienteDeExemplo(quantas) {
  return CLIENTES_DE_EXEMPLO[Math.abs(Math.trunc(Number(quantas) || 0)) % CLIENTES_DE_EXEMPLO.length];
}

/**
 * Separa as consultas do profissional em próximas, em andamento e passadas.
 * Em andamento: 'em-andamento' ou com a sala aberta agora. Passadas: as que terminaram. Próximas: o resto, pela hora.
 * @param {object[]} consultas
 * @param {string} agora momento 'AAAA-MM-DDTHH:MM'
 * @param {object} rede
 * @returns {{proximas: object[], emAndamento: object[], passadas: object[]}}
 */
export function separarConsultas(consultas, agora, rede) {
  const vivas = (Array.isArray(consultas) ? consultas : []).filter((c) => c && !c.removido && ehMomento(c.inicio));
  const antes = (rede && rede.consulta && rede.consulta.entrarAntesMin) || 0;
  const emAndamento = [];
  const passadas = [];
  const proximas = [];
  for (const c of vivas) {
    if (SITUACOES_FINAIS.includes(c.situacao)) passadas.push(c);
    else if (c.situacao === 'em-andamento' || (ehMomento(agora) && minutosEntre(agora, c.inicio) <= antes)) emAndamento.push(c);
    else proximas.push(c);
  }
  const pelaHora = (a, b) => a.inicio.localeCompare(b.inicio);
  return { proximas: proximas.sort(pelaHora), emAndamento: emAndamento.sort(pelaHora), passadas: passadas.sort((a, b) => pelaHora(b, a)) };
}

/**
 * O que a sala mostra agora, do lado do profissional, pela situação e pelo relógio.
 * @param {object} consulta
 * @param {string} agora momento 'AAAA-MM-DDTHH:MM'
 * @param {object} rede dados/rede.json
 */
export function estadoDaSala(consulta, agora, rede) {
  const regras = rede.consulta;
  const final = SITUACOES_FINAIS.includes(consulta.situacao);
  const entrar = podeEntrar(consulta, agora, rede);
  const euEntrei = Boolean(consulta.entrouProfissional);
  const clienteEntrou = Boolean(consulta.entrouCliente);
  const toleranciaAte = somarMinutos(consulta.inicio, regras.toleranciaDeAtrasoMin);
  const passouTolerancia = minutosEntre(toleranciaAte, agora) >= 0;
  const acabou = minutosEntre(consulta.fim, agora) >= 0;
  return {
    final,
    podeEntrar: !final && !euEntrei && entrar.pode,
    abreEm: entrar.abreEm,
    euEntrei,
    clienteEntrou,
    emAndamento: consulta.situacao === 'em-andamento',
    clienteNaoVeio: !final && euEntrei && !clienteEntrou,
    passouTolerancia,
    toleranciaAte,
    acabou,
    chat: euEntrei || consulta.situacao === 'em-andamento' || final,
  };
}

// ───────────────────────── pedidos de orçamento ─────────────────────────

/** Limites da resposta a um pedido de orçamento. */
export const RESPOSTA = Object.freeze({ texto: 1000, prazoMaximo: 3650 });

/**
 * A ação de Tijolos do app que cobra a resposta a um pedido de orçamento, quando dados/rede.json
 * (pedidoDeOrcamento.custo) passar de 0. A porta (permissoes.podeFazer e fazerComCusto) ainda não tem esta ação fora
 * de uma obra: está pedido à integração. Até lá, com custo, a resposta fica fechada (veja cobrancaDaResposta).
 */
export const ACAO_DA_RESPOSTA = 'responderOrcamento';

/** Motivos da porta que dizem que a ação ainda não tem caminho no app (fora de obra). */
const SEM_CAMINHO_NA_PORTA = Object.freeze(['acao-desconhecida', 'sem-obra']);

/**
 * Como fica a cobrança da resposta a um pedido de orçamento:
 * - 'gratis': custo 0 (hoje, dados/rede.json);
 * - 'cobrada': custo maior que 0 e a porta conhece a ação (cobra pela porta, com a mesma folha de trava);
 * - 'fechada': custo maior que 0 e a porta ainda não conhece a ação: a tela não oferece uma cobrança que não funciona.
 * @param {unknown} custo dados/rede.json: pedidoDeOrcamento.custo (Tijolos do app)
 * @param {{ok: boolean, motivo: string|null, custo?: number}|null} porta o que permissoes.podeFazer(ACAO_DA_RESPOSTA)
 *   devolveu (null quando não foi perguntado)
 * @returns {{modo: 'gratis'|'cobrada'|'fechada', custo: number}} custo: o que a tela mostra (o da porta, quando ela diz)
 */
export function cobrancaDaResposta(custo, porta) {
  const n = Math.max(0, Math.round(Number(custo) || 0));
  if (!n) return { modo: 'gratis', custo: 0 };
  if (!porta || SEM_CAMINHO_NA_PORTA.includes(porta.motivo)) return { modo: 'fechada', custo: n };
  return { modo: 'cobrada', custo: Number.isInteger(porta.custo) && porta.custo > 0 ? porta.custo : n };
}

/**
 * Manda a resposta pela cobrança certa (sem tela: quem chama dá os passos).
 * - grátis: grava;
 * - cobrada: cobra (a resposta entra na MESMA transação do gasto); já paga antes, com a mesma chave (mudar a
 *   resposta, toque duplo): grava sem cobrar de novo; sem Tijolos do app (a porta abriu a trava) ou "Agora não": nada;
 * - fechada: nada.
 * @param {{modo: 'gratis'|'cobrada'|'fechada'}} cobranca de cobrancaDaResposta
 * @param {{cobrar: () => Promise<{feito?: boolean, repetido?: boolean}>, gravar: () => Promise<unknown>}} passos
 *   cobrar: permissoes.fazerComCusto(ACAO_DA_RESPOSTA, {alvo}, null, {junto}); gravar: a resposta sem cobrança
 * @returns {Promise<{ok: boolean, motivo: null|'fechada'|'nao-cobrou', cobrou: boolean}>}
 */
export async function mandarResposta(cobranca, passos) {
  const modo = cobranca && cobranca.modo;
  if (modo === 'gratis') {
    await passos.gravar();
    return { ok: true, motivo: null, cobrou: false };
  }
  if (modo !== 'cobrada') return { ok: false, motivo: 'fechada', cobrou: false };
  const r = await passos.cobrar();
  if (r && r.feito) return { ok: true, motivo: null, cobrou: true };
  if (r && r.repetido) {
    await passos.gravar();
    return { ok: true, motivo: null, cobrou: false };
  }
  return { ok: false, motivo: 'nao-cobrou', cobrou: false };
}

/** A frase da tela quando a resposta tem custo e a cobrança ainda não funciona neste aparelho. */
export function textoDaRespostaFechada(custo) {
  const n = Math.max(0, Math.round(Number(custo) || 0));
  return `Responder pedido de orçamento vai custar ${n === 1 ? '1 Tijolo do app' : `${n} Tijolos do app`}, mas essa cobrança ainda não funciona neste aparelho. Por enquanto, não dá para responder.`;
}

// Pedidos de exemplo por grupo de profissão (sem nome de pessoa, sem endereço, sem número de casa).
const PEDIDOS_POR_GRUPO = Object.freeze({
  'Projeto e consultoria': ['Quero fazer o projeto de uma casa térrea de dois quartos.', 'Preciso de uma visita para ver uma rachadura na parede da sala.'],
  Execução: ['Preciso levantar um muro de 15 metros no fundo do terreno.', 'Quero rebocar a fachada da casa.'],
  Instalações: ['Preciso trocar a fiação da cozinha e pôr mais duas tomadas.', 'O banheiro está com vazamento embaixo da pia.'],
  Acabamento: ['Quero pintar a casa por dentro, são três quartos e sala.', 'Preciso assentar piso na varanda, uns 20 m².'],
  'Serviços e máquinas': ['Preciso de uma caçamba para tirar entulho da reforma.', 'Quero limpar o terreno antes de começar a obra.'],
});

/**
 * Pedidos de orçamento de exemplo para o profissional (o outro lado simulado): textos pelo grupo da profissão,
 * clientes de exemplo, a cidade do cadastro. Ids fixos por cadastro: gerar de novo não repete.
 * @param {object} cadastro
 * @param {object|object[]} profissoes
 * @param {string} hoje 'AAAA-MM-DD'
 * @returns {object[]} no formato da coleção 'pedidosDeOrcamento'
 */
export function pedidosDeExemplo(cadastro, profissoes, hoje) {
  const lista = Array.isArray(profissoes) ? profissoes : ((profissoes && profissoes.profissoes) || []);
  const grupos = [...new Set((cadastro.profissoes || []).map((id) => (lista.find((p) => p.id === id) || {}).grupo).filter(Boolean))];
  const textos = grupos.flatMap((g) => PEDIDOS_POR_GRUPO[g] || []);
  const usados = (textos.length ? textos : PEDIDOS_POR_GRUPO['Execução']).slice(0, 3);
  const cidade = Array.isArray(cadastro.cidades) && cadastro.cidades.length ? cadastro.cidades[0] : '';
  return usados.map((t, i) => {
    const cliente = clienteDeExemplo(i);
    return {
      id: `pedidoexemplo${'abc'[i]}${cadastro.id}`.slice(0, 80),
      profissional: cadastro.id,
      cliente: cliente.id,
      clienteNome: cliente.nome,
      texto: t,
      cidade,
      uf: cadastro.uf || '',
      recebidoEm: hoje,
      situacao: 'novo',
      resposta: null,
      exemplo: true,
      simulado: true,
    };
  });
}

/**
 * Confere a resposta a um pedido de orçamento: texto, valor (ou faixa) e prazo em dias.
 * @param {{texto: string, valorMin: string, valorMax: string, prazo: string}} campos o que a pessoa digitou
 * @returns {{ok: boolean, erros: {campo: string, texto: string}[], resposta: object|null}}
 */
export function lerResposta(campos) {
  const erros = [];
  const t = texto(campos.texto);
  if (!t) erros.push({ campo: 'texto', texto: 'Escreva a resposta ao cliente.' });
  else if (t.length > RESPOSTA.texto) erros.push({ campo: 'texto', texto: `A resposta pode ter até ${RESPOSTA.texto} letras.` });
  else if (temContato(t)) erros.push({ campo: 'texto', texto: 'Nesta versão a conversa fica no app: tire telefone, e-mail e documento da resposta.' });
  const a = lerValorDaCobranca(campos.valorMin, false);
  const b = lerValorDaCobranca(campos.valorMax, false);
  if (a.erro) erros.push({ campo: 'valorMin', texto: a.erro });
  if (b.erro) erros.push({ campo: 'valorMax', texto: b.erro });
  if (!a.erro && !b.erro && a.valor === null && b.valor === null) erros.push({ campo: 'valorMin', texto: 'Escreva o valor (ou de quanto a quanto).' });
  if (a.valor !== null && b.valor !== null && b.valor < a.valor) erros.push({ campo: 'valorMax', texto: 'O valor maior precisa ser igual ou maior que o menor.' });
  if ((a.valor !== null && a.valor <= 0) || (b.valor !== null && b.valor <= 0)) erros.push({ campo: 'valorMin', texto: 'O valor precisa ser maior que zero.' });
  const prazoTexto = texto(campos.prazo);
  const prazo = prazoTexto ? Number(prazoTexto) : null;
  if (prazoTexto && (!Number.isInteger(prazo) || prazo < 1 || prazo > RESPOSTA.prazoMaximo)) erros.push({ campo: 'prazo', texto: `Escreva o prazo em dias, de 1 a ${RESPOSTA.prazoMaximo}.` });
  if (!prazoTexto) erros.push({ campo: 'prazo', texto: 'Escreva o prazo em dias.' });
  if (erros.length) return { ok: false, erros, resposta: null };
  const min = a.valor ?? b.valor;
  const max = b.valor ?? a.valor;
  return { ok: true, erros, resposta: { texto: t, valorMin: min, valorMax: max, prazoDias: prazo } };
}

// ───────────────────────── trabalhos publicados ─────────────────────────

/** Limites do trabalho publicado. */
export const TRABALHO = Object.freeze({ fotos: 10, titulo: 80, texto: 1000, prazoMaximo: 3650 });

/**
 * Estilos para o trabalho publicado. Decisão tomada na construção: o app ainda não tem a lista de estilos de casa;
 * quando ela chegar, esta lista dá lugar a ela (pedido à integração).
 */
export const ESTILOS = Object.freeze(['Contemporâneo', 'Moderno', 'Clássico', 'Rústico', 'Industrial', 'Colonial', 'Minimalista', 'Outro']);

/** Os padrões de acabamento do app (os mesmos da calculadora). */
export const PADROES_DO_TRABALHO = Object.freeze(PADROES.map((p) => Object.freeze({ valor: p, rotulo: { economico: 'Simples', medio: 'Médio', alto: 'Alto' }[p] || p })));

// Placa: "ABC1D23", "ABC-1234", "ABC 1234" (com espaço, só em maiúscula: "por 1500" não é placa).
const PLACA = /(?<![\p{L}\d])(?:[A-Z]{3}\s?\d[A-Z0-9]\d{2}|[A-Za-z]{3}-?\d[A-Za-z0-9]\d{2})(?![\p{L}\d])/gu;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const CPF = /(?<!\d)\d{3}\.?\d{3}\.?\d{3}\s?-?\s?\d{2}(?!\d)/g;
const TELEFONE = /(?<![\d,.])(?:\+?55\s?)?(?:\(?\d{2}\)?[\s.-]?)?\d{4,5}[\s.-]?\d{4}(?![\d])/g;
const LOGRADOURO = String.raw`(?:rua|r\.|avenida|av\.?|travessa|tv\.?|alameda|al\.|estrada|rodovia|rod\.|pra[çc]a|p[çc]a\.?|quadra|qd\.?|lote|lt\.?|condom[ií]nio|cond\.)`;
const ENDERECO = new RegExp(String.raw`(?<![\p{L}])${LOGRADOURO}\s+[^\n,;]{0,60}?,?\s*(?:n[º°o.]?\s*|n[úu]mero\s*)?\d{1,5}(?![\d])`, 'giu');
const NUMERO_DA_CASA = /(?<![\p{L}])(?:n[º°]\s*|n\.\s*|n[úu]mero\s+|casa\s+(?:n[º°.]?\s*)?)\d{1,5}(?!\d)/giu;

/** O que cada aviso diz. */
export const AVISOS_DO_TEXTO = Object.freeze({
  telefone: 'O texto tem um telefone.',
  email: 'O texto tem um e-mail.',
  cpf: 'O texto tem um CPF.',
  endereco: 'O texto tem um endereço com número.',
  placa: 'O texto tem uma placa de carro.',
});

/**
 * Os avisos antes de publicar: telefone, e-mail, CPF, endereço com número e placa de carro no texto. Não bloqueia:
 * a tela mostra e a pessoa decide (as fotos não são conferidas).
 * @param {string} valor
 * @returns {{tipo: 'telefone'|'email'|'cpf'|'endereco'|'placa', trecho: string, texto: string}[]}
 */
export function avisosDoTexto(valor) {
  let resto = String(valor ?? '');
  const achados = [];
  const tirar = (re, tipo) => {
    resto = resto.replace(new RegExp(re.source, re.flags), (m) => {
      achados.push({ tipo, trecho: m.trim(), texto: AVISOS_DO_TEXTO[tipo] });
      return ' '.repeat(m.length);
    });
  };
  tirar(EMAIL, 'email');
  tirar(CPF, 'cpf');
  tirar(ENDERECO, 'endereco');
  tirar(NUMERO_DA_CASA, 'endereco');
  // Valor em dinheiro ("R$ 12.000", "1.500,00") não é telefone. O telefone sai antes da placa ("tel 3333-4444" não é placa).
  resto = resto.replace(/r\$\s*[\d.,]+|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?/gi, (m) => ' '.repeat(m.length));
  tirar(TELEFONE, 'telefone');
  tirar(PLACA, 'placa');
  const vistos = new Set();
  return achados.filter((a) => {
    if (vistos.has(a.tipo)) return false;
    vistos.add(a.tipo);
    return true;
  });
}

/** Os selos que um trabalho pode ter. Nunca um selo inventado: cada um sai de um dado do app. */
export const SELOS_DO_TRABALHO = Object.freeze({
  orcado: `Orçado com o ${NOME}`,
  planta: 'Planta feita pelo app',
  contratado: `Contratado pelo ${NOME}`,
});

/**
 * Os selos automáticos de um trabalho, tirados dos dados do app:
 * - "Orçado com o …": ligado a uma obra do app que tem orçamento (lista de material com item);
 * - "Planta feita pelo app": a obra ligada tem planta feita no app;
 * - "Contratado pelo …": veio de um pedido de orçamento respondido ou de uma consulta concluída no app.
 * Sem obra ligada, nenhum selo de obra.
 * @param {{obra?: object|null, temOrcamento?: boolean, temPlanta?: boolean, origem?: {tipo: string, conferida: boolean}|null}} dados
 * @returns {{id: 'orcado'|'planta'|'contratado', texto: string}[]}
 */
export function selosDoTrabalho(dados) {
  const selos = [];
  const obra = dados && dados.obra && !dados.obra.removido ? dados.obra : null;
  if (obra && dados.temOrcamento === true) selos.push({ id: 'orcado', texto: SELOS_DO_TRABALHO.orcado });
  if (obra && dados.temPlanta === true) selos.push({ id: 'planta', texto: SELOS_DO_TRABALHO.planta });
  const origem = dados && dados.origem;
  if (origem && ['pedido', 'consulta'].includes(origem.tipo) && origem.conferida === true) selos.push({ id: 'contratado', texto: SELOS_DO_TRABALHO.contratado });
  return selos;
}

/**
 * Os textos dos selos que vão na imagem para o status e o feed (fora do app). Selo de exemplo (a origem é um pedido ou
 * uma consulta de exemplo, simulados) não sai do app: fora dele não dá para mostrar a marca "exemplo", e um selo sem
 * ela seria inventado. O texto vem sempre da lista do app (SELOS_DO_TRABALHO), nunca do que está gravado.
 * @param {{selosTexto?: {id: string, exemplo?: boolean}[], origem?: {exemplo?: boolean}|null}} trabalho
 * @returns {string[]}
 */
export function selosParaAImagem(trabalho) {
  const origemDeExemplo = Boolean(trabalho && trabalho.origem && trabalho.origem.exemplo);
  const lista = trabalho && Array.isArray(trabalho.selosTexto) ? trabalho.selosTexto : [];
  const vistos = new Set();
  return lista.filter((s) => s && Object.hasOwn(SELOS_DO_TRABALHO, s.id) && s.exemplo !== true && !(s.id === 'contratado' && origemDeExemplo))
    .filter((s) => (vistos.has(s.id) ? false : vistos.add(s.id)))
    .map((s) => SELOS_DO_TRABALHO[s.id]);
}

/**
 * Confere o trabalho antes de publicar.
 * @param {{titulo: string, texto: string, fotos: string[], tipo: string, estilo: string, padrao: string,
 *   prazo: string, custoMin: string, custoMax: string}} campos
 * @param {{tipos: string[]}} contexto os tipos de obra do app (dados/modelos)
 * @returns {{ok: boolean, erros: {campo: string, texto: string}[], trabalho: object|null}}
 */
export function lerTrabalho(campos, contexto) {
  const erros = [];
  const titulo = texto(campos.titulo);
  const corpo = texto(campos.texto);
  const fotos = Array.isArray(campos.fotos) ? campos.fotos : [];
  if (!fotos.length) erros.push({ campo: 'fotos', texto: 'Ponha pelo menos uma foto.' });
  if (fotos.length > TRABALHO.fotos) erros.push({ campo: 'fotos', texto: `Ponha até ${TRABALHO.fotos} fotos.` });
  if (!titulo) erros.push({ campo: 'titulo', texto: 'Dê um título curto ao trabalho.' });
  else if (titulo.length > TRABALHO.titulo) erros.push({ campo: 'titulo', texto: `O título pode ter até ${TRABALHO.titulo} letras.` });
  if (!corpo) erros.push({ campo: 'texto', texto: 'Conte o que foi feito.' });
  else if (corpo.length > TRABALHO.texto) erros.push({ campo: 'texto', texto: `O texto pode ter até ${TRABALHO.texto} letras.` });
  const tipos = Array.isArray(contexto && contexto.tipos) ? contexto.tipos : [];
  if (!tipos.includes(campos.tipo)) erros.push({ campo: 'tipo', texto: 'Escolha o tipo de obra.' });
  if (campos.estilo && !ESTILOS.includes(campos.estilo)) erros.push({ campo: 'estilo', texto: 'Escolha o estilo na lista.' });
  if (campos.padrao && !PADROES.includes(campos.padrao)) erros.push({ campo: 'padrao', texto: 'Escolha o padrão na lista.' });
  const prazoTexto = texto(campos.prazo);
  const prazo = prazoTexto ? Number(prazoTexto) : null;
  if (prazoTexto && (!Number.isInteger(prazo) || prazo < 1 || prazo > TRABALHO.prazoMaximo)) erros.push({ campo: 'prazo', texto: `Escreva o prazo em dias, de 1 a ${TRABALHO.prazoMaximo}.` });
  const a = lerValorDaCobranca(campos.custoMin, false);
  const b = lerValorDaCobranca(campos.custoMax, false);
  if (a.erro) erros.push({ campo: 'custoMin', texto: a.erro });
  if (b.erro) erros.push({ campo: 'custoMax', texto: b.erro });
  if (a.valor !== null && b.valor !== null && b.valor < a.valor) erros.push({ campo: 'custoMax', texto: 'O valor maior precisa ser igual ou maior que o menor.' });
  if (erros.length) return { ok: false, erros, trabalho: null };
  const faixa = a.valor === null && b.valor === null ? null : { min: a.valor ?? b.valor, max: b.valor ?? a.valor };
  return {
    ok: true,
    erros,
    trabalho: { titulo, texto: corpo, fotos: fotos.slice(), tipo: campos.tipo, estilo: campos.estilo || '', padrao: campos.padrao || '', prazoDias: prazo, faixa },
  };
}

// ───────────────────────── imagem para o WhatsApp ─────────────────────────

/** Tamanhos da imagem feita no aparelho: status (vertical) e feed (quadrada), em pixels. */
export const TAMANHOS_DA_IMAGEM = Object.freeze({
  status: Object.freeze({ largura: 1080, altura: 1920 }),
  feed: Object.freeze({ largura: 1080, altura: 1080 }),
});

/**
 * O endereço do perfil (para escrever na imagem): o endereço do app com a rota do perfil que o cliente abre
 * ('profissional-<id>-perfil', a mesma da área do cliente, js/telas/rede/comum.js).
 */
export function enderecoDoPerfil(base, cadastroId) {
  const limpo = String(base || '').split('#')[0];
  return `${limpo}#profissional-${String(cadastroId || '').replace(/[^a-z0-9]/g, '')}-perfil`;
}

/**
 * Quebra um texto em linhas que cabem numa largura, medindo com a função dada (canvas measureText).
 * @param {string} valor
 * @param {number} largura
 * @param {(t: string) => number} medir
 * @param {number} [maximo] linhas no máximo (a última ganha "…")
 * @returns {string[]}
 */
export function quebrarLinhas(valor, largura, medir, maximo = 4) {
  const palavras = String(valor ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const linhas = [];
  let atual = '';
  for (const p of palavras) {
    const teste = atual ? `${atual} ${p}` : p;
    if (medir(teste) <= largura || !atual) {
      atual = teste;
    } else {
      linhas.push(atual);
      atual = p;
    }
  }
  if (atual) linhas.push(atual);
  if (linhas.length > maximo) {
    const cortadas = linhas.slice(0, maximo);
    cortadas[maximo - 1] = `${cortadas[maximo - 1].replace(/\s+\S*$/, '')}…`;
    return cortadas;
  }
  return linhas;
}

/** Nome do arquivo da imagem (sem dado de pessoa). */
export function nomeDaImagem(formato, dia) {
  return `trabalho-${formato === 'feed' ? 'feed' : 'status'}-${String(dia || '').replace(/[^0-9-]/g, '')}.png`;
}

/** Limite do texto do trabalho e da legenda (para o maxlength dos campos). */
export const LIMITE_DO_TEXTO = LIMITES.texto;
