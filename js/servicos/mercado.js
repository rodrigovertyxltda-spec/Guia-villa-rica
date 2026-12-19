// Serviço das Lojas e dos Profissionais perto de você (pedido do dono, 19/12/2026). NESTA VERSÃO, SEM SERVIDOR:
// - os EXEMPLOS (5 lojas e 5 profissionais inventados, sem telefone) vêm de dados/exemplos-mercado.json;
// - a loja de verdade cadastrada neste aparelho ("Sou loja") e o "Onde e quando atendo" do profissional deste aparelho
//   ficam numa chave local ("goi-mercado", js/dados.js local), junto com onde a pessoa está e os carrinhos;
// - os contatos salvos e os pedidos de orçamento ficam nas coleções 'contatosSalvos' e 'orcamentosPedidos' (no
//   aparelho e no backup; não vão na sincronização: js/nucleo/modelo.js, COLECOES_DO_INTERAGE).
// A localização ("Usar minha localização") fica só neste aparelho e nunca é enviada.
// Sem servidor, o pedido e a resposta não passam de um aparelho a outro: a loja/profissional de EXEMPLO responde
// sozinho (resposta simulada) e a loja/profissional deste aparelho responde pelo próprio painel. O contrato do
// servidor está em docs/loja-servidor.md.
// NADA DE PAGAMENTO: o pagamento é combinado direto com a loja ou o profissional, fora do app.

import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import { somarDias } from '../nucleo/datas.js';
import * as regras from '../nucleo/mercado.js';

export const CHAVE = 'mercado';
export const COLECAO_CONTATOS = 'contatosSalvos';
export const COLECAO_PEDIDOS = 'orcamentosPedidos';
/** Quanto tempo a loja/profissional de EXEMPLO leva para "responder" (simulação). */
export const ESPERA_DA_RESPOSTA_SIMULADA_MS = 4000;

let exemplosProntos = null;

/** Os exemplos (dados/exemplos-mercado.json), com os dias ocupados contados a partir de hoje. */
export function exemplos() {
  if (!exemplosProntos) {
    exemplosProntos = fetch(new URL('../../dados/exemplos-mercado.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error(`exemplos: ${r.status}`);
        return r.json();
      })
      .then((d) => ({
        bairros: Array.isArray(d.bairrosConhecidos) ? d.bairrosConhecidos : [],
        lojas: (Array.isArray(d.lojas) ? d.lojas : []).map((l) => ({ ...l, exemplo: true, whatsapp: '' })),
        profissionais: (Array.isArray(d.profissionais) ? d.profissionais : []).map((p) => ({ ...p, exemplo: true, whatsapp: '' })),
      }))
      .catch((e) => {
        exemplosProntos = null;
        throw e;
      });
  }
  return exemplosProntos;
}

// ───────────────────────── a chave local ─────────────────────────

function ler() {
  const e = dados.local.ler(CHAVE);
  const o = e && typeof e === 'object' ? e : {};
  return {
    onde: o.onde && typeof o.onde === 'object' ? o.onde : null,
    carrinhos: o.carrinhos && typeof o.carrinhos === 'object' ? o.carrinhos : {},
    minhaLoja: o.minhaLoja && typeof o.minhaLoja === 'object' ? o.minhaLoja : null,
    atendimentos: o.atendimentos && typeof o.atendimentos === 'object' ? o.atendimentos : {},
    ocupadosDosExemplos: o.ocupadosDosExemplos && typeof o.ocupadosDosExemplos === 'object' ? o.ocupadosDosExemplos : {},
  };
}

function gravar(estado) {
  if (!dados.local.gravar(CHAVE, estado)) throw new Error('Não deu para guardar neste aparelho (sem espaço?).');
}

function mudar(fn) {
  const e = ler();
  fn(e);
  gravar(e);
  return e;
}

// ───────────────────────── onde a pessoa está ─────────────────────────

/** Onde a pessoa disse que está: { cidade, uf, bairro, lat, lng, fonte } ou null. Só neste aparelho. */
export function onde() {
  return ler().onde;
}

/** Guarda onde a pessoa está (só neste aparelho). */
export function guardarOnde(o) {
  const limpo = o ? {
    cidade: String(o.cidade || '').trim().slice(0, 60),
    uf: String(o.uf || '').trim().toUpperCase().slice(0, 2),
    bairro: String(o.bairro || '').trim().slice(0, 60),
    lat: regras.pontoDe(o) ? Number(o.lat) : null,
    lng: regras.pontoDe(o) ? Number(o.lng) : null,
    fonte: ['gps', 'bairro', 'escrito'].includes(o.fonte) ? o.fonte : 'escrito',
  } : null;
  mudar((e) => { e.onde = limpo; });
  return limpo;
}

/** O ponto aproximado de um bairro conhecido (a lista dos exemplos), ou null. */
export async function pontoDoBairro(cidade, bairro) {
  const { bairros } = await exemplos();
  const b = bairros.find((x) => regras.simples(x.cidade) === regras.simples(cidade) && regras.simples(x.bairro) === regras.simples(bairro));
  return b ? { lat: b.lat, lng: b.lng } : null;
}

/** Os bairros conhecidos de uma cidade (para a escolha rápida). */
export async function bairrosDaCidade(cidade) {
  const { bairros } = await exemplos();
  return bairros.filter((x) => regras.simples(x.cidade) === regras.simples(cidade)).map((x) => x.bairro);
}

// ───────────────────────── lojas ─────────────────────────

/** Todas as lojas: a deste aparelho (cadastro completo) e as de exemplo. */
export async function lojas() {
  const { lojas: ex } = await exemplos();
  const minha = ler().minhaLoja;
  return [...(minha && minha.nome && minha.whatsapp ? [minha] : []), ...ex];
}

export async function loja(id) {
  return (await lojas()).find((l) => l.id === id) || null;
}

/** A loja cadastrada neste aparelho ("Sou loja"), ou null. */
export function minhaLoja() {
  return ler().minhaLoja;
}

/** Grava o cadastro da loja (mantém os itens). */
export function salvarMinhaLoja(cadastro) {
  let salva = null;
  mudar((e) => {
    const antes = e.minhaLoja || {};
    salva = { ...antes, ...cadastro, id: antes.id || `loja${dados.idAleatorio(10)}`, itens: Array.isArray(antes.itens) ? antes.itens : [], exemplo: false };
    e.minhaLoja = salva;
  });
  return salva;
}

/** Põe itens na lista da loja (sem preço). Os repetidos (mesmo nome) não entram de novo. */
export function porItensNaMinhaLoja(itens) {
  let postos = 0;
  mudar((e) => {
    if (!e.minhaLoja) throw new Error('Cadastre a loja primeiro.');
    const lista = Array.isArray(e.minhaLoja.itens) ? e.minhaLoja.itens : [];
    for (const bruto of itens) {
      if (lista.length >= regras.LIMITE_DE_ITENS_DA_LOJA) break;
      const r = regras.validarItemDaLoja(bruto);
      if (!r.ok || lista.some((i) => regras.simples(i.nome) === regras.simples(r.item.nome))) continue;
      lista.push({ ...r.item, id: `i${dados.idAleatorio(8)}` });
      postos += 1;
    }
    e.minhaLoja.itens = lista;
  });
  return postos;
}

export function tirarItemDaMinhaLoja(itemId) {
  mudar((e) => {
    if (e.minhaLoja) e.minhaLoja.itens = (e.minhaLoja.itens || []).filter((i) => i.id !== itemId);
  });
}

// ───────────────────────── carrinho (um por loja, sem preço) ─────────────────────────

const carrinhoVazio = () => ({ linhas: [], obs: '', entrega: 'entregar', obra: null });

export function carrinho(lojaId) {
  const c = ler().carrinhos[lojaId];
  return c && Array.isArray(c.linhas) ? { ...carrinhoVazio(), ...c } : carrinhoVazio();
}

/** Os carrinhos com alguma coisa: [{ lojaId, carrinho }]. */
export function carrinhos() {
  return Object.entries(ler().carrinhos).filter(([, c]) => c && Array.isArray(c.linhas) && c.linhas.length).map(([lojaId, c]) => ({ lojaId, carrinho: { ...carrinhoVazio(), ...c } }));
}

/** Muda a quantidade de uma linha (0 tira). A linha: { item?, nome, unidade }. */
export function porNoCarrinho(lojaId, linha, quantidade) {
  mudar((e) => {
    const c = e.carrinhos[lojaId] && Array.isArray(e.carrinhos[lojaId].linhas) ? e.carrinhos[lojaId] : carrinhoVazio();
    const chave = (l) => l.item || regras.simples(l.nome);
    const i = c.linhas.findIndex((l) => chave(l) === chave(linha));
    const q = Math.max(0, Math.min(99999, Math.round(Number(quantidade) * 100) / 100 || 0));
    if (i >= 0 && q === 0) c.linhas.splice(i, 1);
    else if (i >= 0) c.linhas[i].quantidade = q;
    else if (q > 0) c.linhas.push({ item: linha.item || null, nome: String(linha.nome).slice(0, 120), unidade: String(linha.unidade || 'un').slice(0, 20), quantidade: q });
    e.carrinhos[lojaId] = c;
  });
}

/** Troca o carrinho inteiro de uma loja (o "Comprar esta lista"). */
export function encherCarrinho(lojaId, linhas, obra = null) {
  mudar((e) => {
    e.carrinhos[lojaId] = { ...carrinhoVazio(), obra, linhas: linhas.slice(0, 200).map((l) => ({ item: l.item || null, nome: String(l.nome).slice(0, 120), unidade: String(l.unidade || 'un').slice(0, 20), quantidade: Math.round(Number(l.quantidade) * 100) / 100 || 1 })) };
  });
}

export function mudarCarrinho(lojaId, mudancas) {
  mudar((e) => {
    const c = e.carrinhos[lojaId] && Array.isArray(e.carrinhos[lojaId].linhas) ? e.carrinhos[lojaId] : carrinhoVazio();
    if (typeof mudancas.obs === 'string') c.obs = mudancas.obs.slice(0, 300);
    if (mudancas.entrega === 'entregar' || mudancas.entrega === 'retirar') c.entrega = mudancas.entrega;
    e.carrinhos[lojaId] = c;
  });
}

export function esvaziarCarrinho(lojaId) {
  mudar((e) => { delete e.carrinhos[lojaId]; });
}

// ───────────────────────── profissionais ─────────────────────────

/** O "Onde e quando atendo" de um cadastro deste aparelho, ou null. */
export function atendimento(cadastroId) {
  return ler().atendimentos[cadastroId] || null;
}

export function salvarAtendimento(cadastroId, a) {
  mudar((e) => { e.atendimentos[cadastroId] = { ...(e.atendimentos[cadastroId] || {}), ...a }; });
}

/** Os profissionais: os deste aparelho (com "Onde e quando atendo" feito) e os de exemplo, com a agenda pronta. */
export async function profissionais() {
  const [{ profissionais: ex }, cadastros] = await Promise.all([exemplos(), dados.listar('profissionais').catch(() => [])]);
  const e = ler();
  const hoje = tempo.diaLocal();
  const exemplosProntos = ex.map((p) => ({
    ...p,
    agenda: { semana: p.semana || {}, ocupados: [...new Set([...(p.ocupadosDaquiA || []).map((n) => somarDias(hoje, n)), ...(e.ocupadosDosExemplos[p.id] || [])])] },
  }));
  const daqui = cadastros
    .filter((c) => c && !c.removido && e.atendimentos[c.id] && Array.isArray(e.atendimentos[c.id].servicos) && e.atendimentos[c.id].servicos.length)
    .map((c) => {
      const a = e.atendimentos[c.id];
      return {
        id: c.id, nome: c.nome || 'Profissional', exemplo: false, conta: c.conta || null, servicos: a.servicos, online: a.online === true,
        cidade: a.cidade || '', uf: a.uf || c.uf || '', bairro: a.bairro || '', lat: a.lat ?? null, lng: a.lng ?? null,
        whatsapp: a.whatsapp || '', sobre: c.especialidade || '', agenda: { semana: a.semana || {}, ocupados: a.ocupados || [] }, doAparelho: true,
      };
    });
  return [...daqui, ...exemplosProntos];
}

export async function profissional(id) {
  return (await profissionais()).find((p) => p.id === id) || null;
}

/** Marca um dia como ocupado na agenda do profissional (o orçamento aceito). */
export function ocuparDia(pro, dia) {
  if (!pro || !/^\d{4}-\d{2}-\d{2}$/.test(String(dia))) return;
  mudar((e) => {
    if (pro.exemplo) {
      const l = new Set(e.ocupadosDosExemplos[pro.id] || []);
      l.add(dia);
      e.ocupadosDosExemplos[pro.id] = [...l].sort();
    } else if (e.atendimentos[pro.id]) {
      const l = new Set(e.atendimentos[pro.id].ocupados || []);
      l.add(dia);
      e.atendimentos[pro.id].ocupados = [...l].sort();
    }
  });
}

// ───────────────────────── contatos salvos (Interage) ─────────────────────────

/** Salva a loja ou o profissional nos contatos (o "Adicionar"). Devolve o contato. */
export async function salvarContato(tipo, alvo, extra = {}) {
  const id = regras.idDoContato(tipo, alvo.id);
  const antes = await dados.ler(COLECAO_CONTATOS, id);
  return dados.gravar(COLECAO_CONTATOS, {
    ...(antes || {}),
    id,
    tipo,
    ref: alvo.id,
    nome: alvo.nome,
    sub: extra.sub || (antes && antes.sub) || '',
    cidade: alvo.cidade || '',
    bairro: alvo.bairro || '',
    whatsapp: alvo.exemplo ? '' : (alvo.whatsapp || ''),
    exemplo: alvo.exemplo === true,
    removido: false,
  });
}

export async function contatoSalvo(tipo, ref) {
  const c = await dados.ler(COLECAO_CONTATOS, regras.idDoContato(tipo, ref));
  return c && !c.removido ? c : null;
}

export async function contatos() {
  return (await dados.listar(COLECAO_CONTATOS)).filter((c) => !c.removido).sort((a, b) => String(b.atualizadoEm).localeCompare(String(a.atualizadoEm)));
}

export async function tirarContato(id) {
  await dados.alterar(COLECAO_CONTATOS, id, { removido: true });
}

// ───────────────────────── pedidos de orçamento ─────────────────────────

/** Cria o pedido de orçamento (situação "enviado") e salva o contato junto. */
export async function criarPedido(conta, alvo, tipo, campos) {
  const agora = tempo.agora();
  const pedido = await dados.gravar(COLECAO_PEDIDOS, {
    tipo,
    ref: alvo.id,
    nome: alvo.nome,
    exemplo: alvo.exemplo === true,
    conta: conta || null,
    situacao: 'enviado',
    linha: [{ situacao: 'enviado', em: agora, quem: 'cliente', texto: 'Pedido enviado pelo WhatsApp' }],
    resposta: null,
    pagamento: null,
    avaliacao: null,
    respostaSimuladaEm: alvo.exemplo ? new Date(tempo.milissegundos() + ESPERA_DA_RESPOSTA_SIMULADA_MS).toISOString() : null,
    ...campos,
  });
  await salvarContato(tipo, alvo, { sub: campos.sub || '' });
  return pedido;
}

export async function pedido(id) {
  if (!dados.idValido(id)) return null;
  const p = await dados.ler(COLECAO_PEDIDOS, id);
  return p && !p.removido ? p : null;
}

/** Os pedidos que a pessoa fez (mais novos primeiro). */
export async function pedidosDoCliente(conta) {
  return (await dados.listar(COLECAO_PEDIDOS)).filter((p) => !p.removido && (!conta || !p.conta || p.conta === conta))
    .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

/** Os pedidos que chegaram para uma loja ou um profissional deste aparelho. */
export async function pedidosRecebidos(tipo, ref) {
  return (await dados.listar(COLECAO_PEDIDOS)).filter((p) => !p.removido && p.tipo === tipo && p.ref === ref)
    .sort((a, b) => String(b.criadoEm).localeCompare(String(a.criadoEm)));
}

/**
 * Faz uma ação no pedido (regras.agirNoPedido) e grava. Aceitar o orçamento do profissional ocupa o dia de começar
 * na agenda dele.
 * @returns {Promise<{pedido?: object, erro?: string}>}
 */
export async function agir(id, acao, o) {
  const atual = await pedido(id);
  if (!atual) return { erro: 'pedido' };
  const r = regras.agirNoPedido(atual, acao, { ...o, agora: tempo.agora() });
  if (r.erro) return r;
  const gravado = await dados.gravar(COLECAO_PEDIDOS, r.pedido);
  if (acao === 'aceitar' && gravado.tipo === 'profissional' && gravado.resposta && gravado.resposta.inicio) {
    ocuparDia(await profissional(gravado.ref), gravado.resposta.inicio);
  }
  return { pedido: gravado };
}

/**
 * A loja ou o profissional de EXEMPLO responde sozinho quando passa a hora (simulação, só para testar).
 * @returns {Promise<object>} o pedido (respondido ou como estava)
 */
export async function simularRespostaSeHora(p) {
  if (!p || !p.exemplo || p.situacao !== 'enviado' || !p.respostaSimuladaEm) return p;
  if (Date.parse(p.respostaSimuladaEm) > tempo.milissegundos()) return p;
  return (await simularVendedor(p)) || p;
}

/** O vendedor de EXEMPLO dá o próximo passo (o botão "Avançar (simulação)"). */
export async function simularVendedor(p) {
  if (!p || !p.exemplo) return null;
  const acao = regras.proximaDoVendedor(p);
  if (!acao) return null;
  const extra = {};
  if (acao === 'responder') {
    if (p.tipo === 'loja') extra.resposta = regras.respostaSimuladaDaLoja(p, await loja(p.ref));
    else {
      const pro = await profissional(p.ref);
      const hoje = tempo.diaLocal();
      extra.resposta = regras.respostaSimuladaDoProfissional(p, regras.proximaDataLivre(pro && pro.agenda, somarDias(hoje, 1)) || somarDias(hoje, 7));
    }
  }
  const r = await agir(p.id, acao, { quem: 'vendedor', ...extra });
  return r.pedido || null;
}
