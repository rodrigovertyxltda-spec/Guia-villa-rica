// "Onde e quando atendo" do profissional (pedido do dono, 19/12/2026): para cada serviço que faz, o raio de
// atendimento em km (com o padrão sugerido pela profissão, que ele muda: pedreiro, pintor, eletricista 30; serralheiro,
// marceneiro, vidraceiro 40; terraplenagem 80; poço e energia solar 150; arquiteto e engenheiro 100 e "atende online"),
// a cidade base e a localização opcional, o WhatsApp que recebe os pedidos, a agenda simples (dias da semana e turnos)
// e os dias ocupados num calendário pequeno, com a próxima data livre. Embaixo, os pedidos de orçamento que chegaram e
// a resposta do profissional (valor, o que inclui, data de começar, formas de pagamento, sinal) e as etapas dele.
// Fica neste aparelho (js/servicos/mercado.js); o pagamento é combinado direto com o cliente, fora do app.

import * as tempo from '../../tempo.js';
import * as servico from '../../servicos/mercado.js';
import * as regras from '../../nucleo/mercado.js';
import * as whatsapp from '../../whatsapp.js';
import { somarMeses, mesDoDia, somarDias } from '../../nucleo/datas.js';
import { html, botao, vazio, nota, secao, campo, aviso, lista as listaDeLinhas, acaoPrincipal, cru, lerDinheiro, confirmar } from '../../ui.js';
import { ESTADOS } from '../comunidade/cidades.js';
import { cadastroDaConta } from '../profissional/comum.js';
import { calendarioDoMes, nomeDaProfissao } from './profissionais.js';
import { etiquetaDaSituacao, linhaDoTempo, respostaDoProfissionalHtml, recadoDoPagamento, seloExemplo } from './comum.js';
import * as rede from '../../servicos/rede.js';

export const ROTA_DO_ATENDIMENTO = 'profissional-atendimento';
export const rotaDaRespostaDoProfissional = (id) => `profissional-resposta-${id}`;

const DIAS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function marcado(v) {
  return v ? cru(' checked') : '';
}

async function base(ctx) {
  if (!ctx.conta) return { erro: vazio({ icone: 'pessoa', titulo: 'Entre na sua conta', acoes: botao({ rotulo: 'Entrar', href: '#entrar' }) }) };
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) {
    return { erro: vazio({ icone: 'cartaoDeVisita', titulo: 'Faça o cadastro de profissional primeiro', texto: 'Depois você diz onde e quando atende.', acoes: botao({ rotulo: 'Fazer meu cadastro', href: '#profissional-cadastro', icone: 'avancar' }) }) };
  }
  const lista = await rede.listaDeProfissoes().then((l) => l.profissoes || []).catch(() => []);
  return { cadastro, lista };
}

/** 'profissional-atendimento'. */
export async function renderAtendimento(ctx) {
  const b = await base(ctx);
  if (b.erro) return b.erro;
  const { cadastro, lista } = b;
  ctx.observar([servico.COLECAO_PEDIDOS]);
  const hoje = tempo.diaLocal();
  const a = servico.atendimento(cadastro.id) || {};
  const profs = (cadastro.profissoes || []).filter(Boolean);
  const grupoDe = (id) => (lista.find((p) => p.id === id) || {}).grupo || '';
  const servicos = profs.map((id) => {
    const salvo = (a.servicos || []).find((s) => s.profissao === id);
    return { profissao: id, atende: salvo ? true : !a.servicos, raioKm: salvo ? salvo.raioKm : regras.raioSugerido(id, grupoDe(id)).raioKm };
  });
  const onlineSugerido = profs.some((id) => regras.raioSugerido(id, grupoDe(id)).online);
  const agenda = { semana: a.semana || { 1: ['manha', 'tarde'], 2: ['manha', 'tarde'], 3: ['manha', 'tarde'], 4: ['manha', 'tarde'], 5: ['manha', 'tarde'] }, ocupados: a.ocupados || [] };
  const livre = regras.proximaDataLivre(agenda, hoje);
  const pedidos = await servico.pedidosRecebidos('profissional', cadastro.id);
  const feito = Boolean(a.servicos && a.servicos.length);
  ctx.acoes({
    gps: async (el) => {
      const form = el.closest('form');
      const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
      if (!geo) return;
      await new Promise((resolver) => geo.getCurrentPosition((p) => {
        form.elements.lat.value = String(Math.round(p.coords.latitude * 10000) / 10000);
        form.elements.lng.value = String(Math.round(p.coords.longitude * 10000) / 10000);
        form.querySelector('[data-pro-gps]').textContent = 'Localização guardada.';
        resolver();
      }, () => {
        aviso('Não deu para pegar a localização. Use a cidade e o bairro.', { tipo: 'erro' });
        resolver();
      }, { timeout: 15000 }));
    },
    salvar: (_f, _e, v) => {
      const lidos = profs.filter((id) => v[`s_${id}`]).map((id) => {
        const r = Number(String(v[`r_${id}`] || '').replace(',', '.'));
        return { profissao: id, raioKm: Number.isFinite(r) && r > 0 ? Math.min(500, Math.round(r)) : regras.raioSugerido(id, grupoDe(id)).raioKm };
      });
      if (!lidos.length) {
        aviso('Marque pelo menos um serviço.', { tipo: 'erro' });
        return;
      }
      const numero = whatsapp.numeroDoLink(v.whatsapp);
      if (!numero) {
        aviso('Escreva o WhatsApp com DDD: é por ele que o cliente pede o orçamento.', { tipo: 'erro' });
        return;
      }
      if (!String(v.cidade || '').trim()) {
        aviso('Diga a cidade onde você mora ou trabalha.', { tipo: 'erro' });
        return;
      }
      const semana = {};
      for (let d = 0; d < 7; d += 1) {
        const t = ['manha', 'tarde'].filter((x) => v[`t_${d}_${x}`]);
        if (t.length) semana[String(d)] = t;
      }
      const ponto = regras.pontoDe({ lat: v.lat, lng: v.lng });
      servico.salvarAtendimento(cadastro.id, {
        servicos: lidos, online: v.online === true, cidade: String(v.cidade).trim().slice(0, 60), uf: v.uf, bairro: String(v.bairro || '').trim().slice(0, 60),
        lat: ponto ? ponto.lat : null, lng: ponto ? ponto.lng : null, whatsapp: numero, semana, ocupados: agenda.ocupados,
      });
      aviso('Guardado. Os clientes perto de você já te acham.', { tipo: 'ok' });
      ctx.atualizar();
    },
    dia: (el) => {
      const d = el.dataset.dia;
      const atual = new Set(servico.atendimento(cadastro.id)?.ocupados || agenda.ocupados);
      if (atual.has(d)) atual.delete(d);
      else atual.add(d);
      servico.salvarAtendimento(cadastro.id, { semana: agenda.semana, ocupados: [...atual].filter((x) => x >= hoje).sort() });
      ctx.atualizar();
    },
  });
  const mes = mesDoDia(hoje);
  return html`<div class="pilha mkt" data-atendimento="${feito ? 'feito' : 'novo'}">
    ${feito ? html`<p class="lado"><span data-proxima-livre="${livre || ''}">Próxima data livre: <strong>${livre ? regras.textoDoDia(livre, hoje) : 'nenhuma'}</strong></span></p>` : nota({ tipo: 'info', texto: 'Diga onde e quando você atende. Quem está dentro do seu raio te acha e pede orçamento no seu WhatsApp.' })}
    ${pedidos.length ? secao('Pedidos de orçamento', listaDeLinhas(pedidos.map((p) => ({
      titulo: `${p.servico || 'Serviço'} · ${[p.onde && p.onde.bairro, p.onde && p.onde.cidade].filter(Boolean).join(', ')}`,
      sub: (regras.SITUACOES_DO_PEDIDO[p.situacao] || {}).espera || '', selos: etiquetaDaSituacao(p), icone: 'orcamentoPedido',
      href: `#${rotaDaRespostaDoProfissional(p.id)}`, dados: { 'pedido-recebido': p.id },
    })))) : ''}
    <form class="pilha" data-acao="salvar" novalidate data-form-atendimento>
      ${secao('Serviços e até onde você vai', html`<div class="pilha-p">
        ${profs.length ? servicos.map((s) => html`<div class="mkt-servico">
          <label class="campo campo-marca"><input type="checkbox" name="s_${s.profissao}"${marcado(s.atende)}><span>${nomeDaProfissao(s.profissao, lista)}</span></label>
          ${campo({ rotulo: 'Raio (km)', nome: `r_${s.profissao}`, tipo: 'number', modo: 'numeric', valor: String(s.raioKm), dica: `Sugerido: ${regras.raioSugerido(s.profissao, grupoDe(s.profissao)).raioKm} km` })}
        </div>`) : html`<p class="mudo">O seu cadastro ainda não tem profissão. ${html`<a href="#profissional-cadastro">Editar cadastro</a>`}</p>`}
        <label class="campo campo-marca"><input type="checkbox" name="online"${marcado(a.online ?? onlineSugerido)}><span>Também atendo online (de qualquer lugar)</span></label>
      </div>`)}
      ${secao('Onde você fica', html`<div class="pilha-p">
        ${campo({ rotulo: 'WhatsApp para receber pedidos', nome: 'whatsapp', tipo: 'tel', modo: 'tel', valor: a.whatsapp ? a.whatsapp.slice(2) : '', exemplo: '(62) 90000-0000' })}
        ${campo({ rotulo: 'Cidade', nome: 'cidade', valor: a.cidade || (cadastro.cidades || [])[0] || '' })}
        ${campo({ rotulo: 'Estado', nome: 'uf', tipo: 'select', valor: a.uf || cadastro.uf || 'GO', opcoes: ESTADOS.map(([uf, nome]) => ({ valor: uf, rotulo: nome })) })}
        ${campo({ rotulo: 'Bairro', nome: 'bairro', valor: a.bairro || '' })}
        <input type="hidden" name="lat" value="${String(a.lat ?? '')}"><input type="hidden" name="lng" value="${String(a.lng ?? '')}">
        <p class="lado pequeno"><span data-pro-gps>${a.lat ? 'Localização guardada.' : 'Sem a localização, o raio conta pela cidade.'}</span>${botao({ rotulo: 'Usar minha localização', acao: 'gps', tipo: 'texto', icone: 'pino' })}</p>
        <p class="mudo pequeno">A localização serve só para medir a distância. O cliente vê o bairro e a cidade, nunca o endereço.</p>
      </div>`)}
      ${secao('Dias e turnos que você atende', html`<div class="mkt-semana">${[1, 2, 3, 4, 5, 6, 0].map((d) => html`<div class="mkt-dia mkt-turnos"><span>${DIAS[d]}</span>
        <label class="campo campo-marca"><input type="checkbox" name="t_${d}_manha"${marcado((agenda.semana[String(d)] || []).includes('manha'))}><span>manhã</span></label>
        <label class="campo campo-marca"><input type="checkbox" name="t_${d}_tarde"${marcado((agenda.semana[String(d)] || []).includes('tarde'))}><span>tarde</span></label>
      </div>`)}</div>`)}
      ${acaoPrincipal(botao({ rotulo: 'Guardar onde e quando atendo', envia: true, largo: true }))}
    </form>
    ${secao('Dias ocupados', html`<div class="pilha-p">
      <p class="mudo pequeno">Toque no dia para marcar ou desmarcar ocupado. O orçamento aceito pelo cliente marca sozinho.</p>
      ${calendarioDoMes(agenda, mes, hoje, { editar: true })}
      ${calendarioDoMes(agenda, somarMeses(mes, 1), hoje, { editar: true })}
    </div>`)}
  </div>`;
}

/** 'profissional-resposta-<id>': o pedido que chegou, a resposta do profissional e as etapas dele. */
export async function renderRespostaDoProfissional(ctx, id) {
  const b = await base(ctx);
  if (b.erro) return b.erro;
  const { cadastro } = b;
  const p = await servico.pedido(id);
  if (!p || p.tipo !== 'profissional' || p.ref !== cadastro.id) return vazio({ icone: 'orcamentoPedido', titulo: 'Pedido não encontrado', acoes: botao({ rotulo: 'Voltar', href: `#${ROTA_DO_ATENDIMENTO}` }) });
  ctx.observar([servico.COLECAO_PEDIDOS]);
  const hoje = tempo.diaLocal();
  const a = servico.atendimento(cadastro.id) || {};
  const livre = regras.proximaDataLivre({ semana: a.semana || {}, ocupados: a.ocupados || [] }, somarDias(hoje, 1)) || somarDias(hoje, 1);
  const pode = regras.acoesPossiveis(p, 'vendedor');
  const agir = async (acao, extra = {}) => {
    const r = await servico.agir(p.id, acao, { quem: 'vendedor', ...extra });
    if (r.erro) aviso('O pedido mudou. Veja de novo.', { tipo: 'erro' });
    else aviso('Pronto.', { tipo: 'ok' });
    ctx.atualizar();
  };
  ctx.acoes({
    responder: (_f, _e, v) => {
      const r = regras.validarRespostaDoProfissional({
        valor: lerDinheiro(v.valor), forma: v.forma, inclui: v.inclui, inicio: v.inicio, sinal: v.sinal, obs: v.obs,
        formas: regras.FORMAS_DE_PAGAR.filter((f, i) => v[`f${i}`]),
      });
      if (!r.ok) {
        aviso(Object.values(r.erros)[0], { tipo: 'erro' });
        return;
      }
      return agir('responder', { resposta: r.resposta });
    },
    vendedor: async (el) => {
      if (el.dataset.faz === 'nao-atende' && !(await confirmar({ titulo: 'Não vai atender?', sim: 'Não vou atender', perigo: true }))) return;
      await agir(el.dataset.faz);
    },
  });
  const outras = pode.filter((x) => x !== 'responder');
  return html`<div class="pilha mkt" data-resposta-do-profissional="${p.id}" data-situacao-do-pedido="${p.situacao}">
    <p class="lado">${etiquetaDaSituacao(p)}${p.exemplo ? seloExemplo() : ''}</p>
    ${secao('O que o cliente pediu', html`<div class="pilha-p">
      <p><strong>${p.servico}</strong></p>
      ${p.oQue ? html`<p class="pequeno">${p.oQue}</p>` : ''}
      <p class="pequeno">Onde: ${[p.onde && p.onde.bairro, p.onde && p.onde.cidade].filter(Boolean).join(', ') || 'combinar'} · Quando: ${p.quando || 'combinar'}</p>
      ${p.medidas ? html`<p class="pequeno">Medidas: ${p.medidas}</p>` : ''}
      ${p.ajustePedido ? html`<p class="pequeno"><strong>Pediu ajuste:</strong> ${p.ajustePedido}</p>` : ''}
    </div>`)}
    ${pode.includes('responder') ? html`<form class="pilha cartao" data-acao="responder" novalidate data-form-resposta>
      <h3>Mandar o orçamento</h3>
      <div class="grade-2">
        ${campo({ rotulo: 'Valor (R$)', nome: 'valor', modo: 'decimal', exemplo: '250,00' })}
        ${campo({ rotulo: 'Cobrado', nome: 'forma', tipo: 'select', valor: 'total', opcoes: [{ valor: 'total', rotulo: 'pelo serviço' }, { valor: 'diaria', rotulo: 'por diária' }, { valor: 'm2', rotulo: 'por m²' }] })}
      </div>
      ${campo({ rotulo: 'O que inclui', nome: 'inclui', tipo: 'textarea', linhas: 2, exemplo: 'Ex.: mão de obra; o material é por conta do cliente' })}
      ${campo({ rotulo: 'Posso começar em', nome: 'inicio', tipo: 'date', valor: livre, min: hoje, dica: 'Sugerido: a sua próxima data livre.' })}
      <fieldset class="mkt-marcas"><legend>Como você aceita receber</legend>${regras.FORMAS_DE_PAGAR.map((f, i) => html`<label class="campo campo-marca"><input type="checkbox" name="f${i}"${marcado(i < 2)}><span>${f}</span></label>`)}</fieldset>
      ${campo({ rotulo: 'Sinal (opcional)', nome: 'sinal', exemplo: 'Ex.: 30% no começo' })}
      ${campo({ rotulo: 'Recado (opcional)', nome: 'obs', tipo: 'textarea', linhas: 2 })}
      ${botao({ rotulo: 'Mandar o orçamento', envia: true, largo: true })}
    </form>` : ''}
    ${p.resposta ? secao('O orçamento que você mandou', respostaDoProfissionalHtml(p, hoje)) : ''}
    ${p.pagamento ? html`<p class="pequeno" data-pagamento-combinado>Pagamento: <strong>${p.pagamento.forma}</strong>${p.pagamento.obs ? ` · ${p.pagamento.obs}` : ''}${p.pagamento.pago ? ' · o cliente disse que já pagou' : ''}</p>` : ''}
    ${p.avaliacao ? html`<p class="pequeno">Nota do cliente: <strong>${String(p.avaliacao.nota)} de 5</strong>${p.avaliacao.comentario ? ` · "${p.avaliacao.comentario}"` : ''}</p>` : ''}
    ${outras.length ? html`<div class="pilha-p">${outras.map((x) => botao({ rotulo: regras.ACOES_DO_PEDIDO[x].nome, acao: 'vendedor', dados: { faz: x }, tipo: x === 'nao-atende' ? 'texto' : 'primario', largo: true }))}</div>` : ''}
    ${recadoDoPagamento('profissional')}
    ${secao('Linha do tempo', linhaDoTempo(p))}
  </div>`;
}
