// Profissionais perto de você, o lado do cliente (pedido do dono, 19/12/2026). A busca por serviço mostra só quem
// atende onde a pessoa está (a distância até ele ≤ o raio daquele serviço; quem atende online aparece à parte), em
// ordem de perto ou da próxima data livre, com o filtro "livre no dia". O "Pedir orçamento" monta a mensagem pronta
// (serviço, o que precisa, bairro e cidade, quando, as medidas da obra atual se a pessoa quiser) para o WhatsApp do
// profissional e guarda o pedido no Interage. O profissional de EXEMPLO não tem número: o botão mostra o aviso.

import * as tempo from '../../tempo.js';
import * as servico from '../../servicos/mercado.js';
import * as rede from '../../servicos/rede.js';
import * as regras from '../../nucleo/mercado.js';
import { somarDias, diaDaSemana, ultimoDiaDoMes, mesDoDia, formatarMes } from '../../nucleo/datas.js';
import { html, botao, vazio, secao, campo, aviso, acaoPrincipal, icone, cru } from '../../ui.js';
import {
  ROTA_DOS_PROFISSIONAIS, ROTA_DO_INTERAGE, rotaDoPedido, rotaDoOrcamentoDoProfissional, seloExemplo, barraDoLugar, lugarInicial,
  mudarLugar, abrirWhatsApp, linkDoWhatsApp, botaoAdicionar,
} from './comum.js';

const filtro = { profissao: '', ordem: 'perto', dia: '', texto: '' };
const ouvintes = new WeakMap();

/** A frase da barra ("orçamento de pedreiro", "achar eletricista") escolhe o serviço quando a profissão é conhecida. */
export function buscarPelaBarra(frase) {
  filtro.texto = regras.simples(frase).replace(/\b(quero|preciso|de|um|uma|achar|procurar|buscar|orcamento|contratar|falar|com|perto|o|a)\b/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  filtro.profissao = '';
}

/** Deixa um texto pronto para a busca (as outras telas usam: "Escolher da rede"). */
export function buscarPor(texto) {
  buscarPelaBarra(texto);
}

let profissoesProntas = null;
async function profissoes() {
  if (!profissoesProntas) profissoesProntas = rede.listaDeProfissoes().then((l) => l.profissoes || []).catch(() => []);
  return profissoesProntas;
}

export function nomeDaProfissao(id, lista) {
  const p = (lista || []).find((x) => x.id === id);
  return p ? p.nome : String(id || '');
}

// ───────────────────────── o calendário pequeno do mês ─────────────────────────

/**
 * O mês da agenda: cada dia livre, ocupado, sem atendimento ou já passado. Com `editar`, os dias viram botões
 * (data-acao="dia") para o profissional marcar ocupado.
 */
export function calendarioDoMes(agenda, mes, hoje, { editar = false } = {}) {
  const primeiro = `${mes}-01`;
  const ultimo = ultimoDiaDoMes(mes);
  const antes = diaDaSemana(primeiro);
  const dias = [];
  for (let d = primeiro; d <= ultimo; d = somarDias(d, 1)) dias.push(d);
  const estado = (d) => {
    if (d < hoje) return 'passado';
    if ((agenda.ocupados || []).includes(d)) return 'ocupado';
    return regras.livreNoDia(agenda, d) ? 'livre' : 'fechado';
  };
  const nomes = { livre: 'livre', ocupado: 'ocupado', fechado: 'não atende', passado: 'já passou' };
  return html`<div class="mkt-cal" data-calendario="${mes}">
    <p class="mkt-cal-mes"><strong>${formatarMes(mes)}</strong></p>
    <div class="mkt-cal-grade" role="grid">
      ${['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((l) => html`<span class="mkt-cal-cab" aria-hidden="true">${l}</span>`)}
      ${Array.from({ length: antes }, () => html`<span></span>`)}
      ${dias.map((d) => {
        const e = estado(d);
        const n = String(Number(d.slice(8)));
        const rotulo = `${n}: ${nomes[e]}`;
        return editar && e !== 'passado'
          ? html`<button class="mkt-cal-dia mkt-cal-${e}${d === hoje ? ' mkt-cal-hoje' : ''}" type="button" data-acao="dia" data-dia="${d}" aria-label="${rotulo}" aria-pressed="${e === 'ocupado' ? 'true' : 'false'}">${n}</button>`
          : html`<span class="mkt-cal-dia mkt-cal-${e}${d === hoje ? ' mkt-cal-hoje' : ''}" data-dia="${d}" data-estado="${e}" aria-label="${rotulo}">${n}</span>`;
      })}
    </div>
    <p class="mkt-cal-legenda pequeno"><span class="mkt-cal-dia mkt-cal-livre" aria-hidden="true"></span> livre <span class="mkt-cal-dia mkt-cal-ocupado" aria-hidden="true"></span> ocupado <span class="mkt-cal-dia mkt-cal-fechado" aria-hidden="true"></span> não atende</p>
  </div>`;
}

// ───────────────────────── a busca ─────────────────────────

function cartaoDoProfissional(x, lista, hoje) {
  const { pro, at, livre } = x;
  const servicos = (pro.servicos || []).map((s) => `${nomeDaProfissao(s.profissao, lista)} · até ${s.raioKm} km`);
  return html`<li class="cartao mkt-pro" data-profissional="${pro.id}" data-atende="${String(at.atende)}">
    <div class="mkt-loja-nome"><span class="lista-icone avatar g-equipe" aria-hidden="true">${pro.nome.split(' ').map((p) => p[0]).slice(0, 2).join('')}</span><strong>${pro.nome}</strong>${pro.exemplo ? seloExemplo() : ''}</div>
    <p class="pequeno">${servicos.join(' · ')}${pro.online ? ' · atende online' : ''}</p>
    <p class="pequeno">${at.dist.texto ? html`<span data-distancia="${at.km ?? ''}">${at.dist.texto}</span> · ` : ''}${[pro.bairro, pro.cidade].filter(Boolean).join(', ')}</p>
    <p class="pequeno" data-proxima-livre="${livre || ''}">${icone('data')} Próxima data livre: <strong>${livre ? regras.textoDoDia(livre, hoje) : 'sem data nos próximos meses'}</strong></p>
    ${pro.sobre ? html`<p class="mudo pequeno">${pro.sobre}</p>` : ''}
    <details class="recolhe"><summary>Ver a agenda</summary><div class="recolhe-corpo pilha-p">
      ${regras.linhasDaSemana(pro.agenda && pro.agenda.semana).map((l) => html`<p class="pequeno">${l}</p>`)}
      ${calendarioDoMes(pro.agenda || {}, mesDoDia(hoje), hoje)}
    </div></details>
    <div class="lado">
      ${botao({ rotulo: 'Pedir orçamento', href: `#${rotaDoOrcamentoDoProfissional(pro.id)}`, icone: 'balao' })}
      <button class="botao botao-texto" type="button" data-acao="adicionar" data-pro="${pro.id}" aria-pressed="${x.salvo ? 'true' : 'false'}">${icone(x.salvo ? 'certo' : 'mais')}<span>${x.salvo ? 'Nos contatos' : 'Adicionar'}</span></button>
      ${pro.doAparelho ? botao({ rotulo: 'Ver perfil', href: `#profissional-${pro.id}-perfil`, tipo: 'texto' }) : ''}
    </div>
  </li>`;
}

/** 'profissionais': Profissionais perto de você. */
export async function renderBusca(ctx) {
  const [todos, onde, lista, contatos] = await Promise.all([servico.profissionais(), lugarInicial(), profissoes(), servico.contatos()]);
  const hoje = tempo.diaLocal();
  // A profissão pelo texto da barra ("pedreiro"): o nome ou o id da lista.
  if (filtro.texto && !filtro.profissao) {
    const t = filtro.texto;
    const achada = lista.find((p) => regras.simples(p.nome).split(' ').some((w) => w && t.includes(w) && w.length > 4) || t.includes(p.id));
    if (achada) {
      filtro.profissao = achada.id;
      filtro.texto = '';
    }
  }
  const salvos = new Set(contatos.filter((c) => c.tipo !== 'loja').map((c) => c.ref));
  const comServico = todos.filter((p) => !filtro.profissao || (p.servicos || []).some((s) => s.profissao === filtro.profissao))
    .filter((p) => !filtro.texto || regras.simples(`${p.nome} ${p.sobre || ''} ${(p.servicos || []).map((s) => nomeDaProfissao(s.profissao, lista)).join(' ')}`).includes(filtro.texto));
  const calculados = comServico.map((pro) => ({
    pro, at: regras.atendeNoLocal(pro, filtro.profissao, onde), livre: regras.proximaDataLivre(pro.agenda, hoje), salvo: salvos.has(pro.id),
  })).filter((x) => !filtro.dia || regras.livreNoDia(x.pro.agenda, filtro.dia));
  const perto = (x) => (x.at.km !== null ? x.at.km : x.at.dist.mesmaCidade ? 5 : 1000);
  const ordenar = filtro.ordem === 'livre'
    ? (a, b) => String(a.livre || '9999').localeCompare(String(b.livre || '9999')) || perto(a) - perto(b)
    : (a, b) => perto(a) - perto(b);
  const atendem = calculados.filter((x) => x.at.atende !== false).sort(ordenar);
  const online = calculados.filter((x) => x.at.atende === false && x.pro.online).sort(ordenar);
  const longe = calculados.filter((x) => x.at.atende === false && !x.pro.online).length;
  const existentes = new Set(todos.flatMap((p) => (p.servicos || []).map((s) => s.profissao)));
  const chips = ['pedreiro', 'eletricista', 'encanador', 'pintor', 'serralheiro', 'engenheiro-civil', 'arquiteto', ...existentes].filter((v, i, a) => a.indexOf(v) === i);
  ctx.acoes({
    'mudar-lugar': async () => {
      if (await mudarLugar(onde)) ctx.atualizar();
    },
    servico: (el) => {
      filtro.profissao = el.dataset.id || '';
      filtro.texto = '';
      ctx.atualizar();
    },
    ordem: (el) => {
      filtro.ordem = el.dataset.id === 'livre' ? 'livre' : 'perto';
      ctx.atualizar();
    },
    dia: (el) => {
      filtro.dia = /^\d{4}-\d{2}-\d{2}$/.test(el.value) ? el.value : '';
      ctx.atualizar();
    },
    'limpar-texto': () => {
      filtro.texto = '';
      ctx.atualizar();
    },
    adicionar: async (el) => {
      const pro = todos.find((p) => p.id === el.dataset.pro);
      if (!pro) return;
      if (salvos.has(pro.id)) {
        ctx.ir(ROTA_DO_INTERAGE);
        return;
      }
      await servico.salvarContato('profissional', pro, { sub: (pro.servicos || []).map((s) => nomeDaProfissao(s.profissao, lista)).join(', ') });
      aviso('Profissional nos seus contatos, no Interage.', { tipo: 'ok' });
      ctx.atualizar();
    },
  });
  return html`<div class="pilha mkt" data-profissionais-perto>
    ${barraDoLugar(onde)}
    <div class="mkt-chips" role="group" aria-label="Serviço">
      <button class="chip mkt-chip" type="button" data-acao="servico" data-id="" aria-pressed="${filtro.profissao ? 'false' : 'true'}">Todos</button>
      ${chips.map((id) => html`<button class="chip mkt-chip" type="button" data-acao="servico" data-id="${id}" aria-pressed="${filtro.profissao === id ? 'true' : 'false'}">${nomeDaProfissao(id, lista).replace(/ \(.*\)$/, '')}</button>`)}
    </div>
    ${filtro.texto ? html`<p class="lado"><span class="mudo pequeno">Procurando "${filtro.texto}"</span>${botao({ rotulo: 'Limpar', acao: 'limpar-texto', tipo: 'texto' })}</p>` : ''}
    <div class="mkt-chips" role="group" aria-label="Ordenar">
      <button class="chip mkt-chip mkt-chip-ordem" type="button" data-acao="ordem" data-id="perto" aria-pressed="${filtro.ordem === 'perto' ? 'true' : 'false'}">Perto primeiro</button>
      <button class="chip mkt-chip mkt-chip-ordem" type="button" data-acao="ordem" data-id="livre" aria-pressed="${filtro.ordem === 'livre' ? 'true' : 'false'}">Livre mais cedo</button>
    </div>
    <div class="campo"><label class="campo-rotulo" for="mkt-dia">Livre no dia (opcional)</label><input class="entrada" id="mkt-dia" type="date" min="${hoje}" value="${filtro.dia}" data-mudou="dia"></div>
    ${atendem.length ? html`<ul class="mkt-pros" data-quantos-atendem="${atendem.length}">${atendem.map((x) => cartaoDoProfissional(x, lista, hoje))}</ul>`
      : vazio({ icone: 'lupaPessoa', titulo: 'Ninguém atende aí com esse filtro', texto: regras.temLugar(onde) ? 'Tente outro serviço ou outro dia.' : 'Diga onde você está para ver quem atende.', pequeno: true, acoes: botao({ rotulo: 'Ver todos', acao: 'servico', dados: { id: '' }, tipo: 'secundario' }) })}
    ${online.length ? secao('Atendem online (de longe)', html`<ul class="mkt-pros" data-online="${online.length}">${online.map((x) => cartaoDoProfissional(x, lista, hoje))}</ul>`) : ''}
    ${longe ? html`<p class="mudo pequeno" data-fora-do-raio="${longe}">${longe === 1 ? '1 profissional não atende' : `${longe} profissionais não atendem`} onde você está (fica fora do raio dele).</p>` : ''}
    <p class="mudo pequeno">Sem preço aqui: o profissional responde com o orçamento. Acompanhe no ${html`<a href="#${ROTA_DO_INTERAGE}">Interage</a>`}.</p>
    ${botao({ rotulo: 'Sou profissional: onde e quando atendo', href: '#profissional-atendimento', tipo: 'texto', icone: 'cartaoDeVisita' })}
  </div>`;
}

// ───────────────────────── pedir orçamento ─────────────────────────

async function medidasDaObraAtual() {
  try {
    const { obraAtual } = await import('../inicio/obra-atual.js');
    const obra = await obraAtual();
    if (!obra) return null;
    const partes = [];
    if (Number.isFinite(obra.area) && obra.area > 0) partes.push(`${String(obra.area).replace('.', ',')} m² de área`);
    const p = obra.parametros || {};
    if (Number(p.pavimentos) > 1) partes.push(`${p.pavimentos} pavimentos`);
    if (Number(p.quartos) > 0) partes.push(`${p.quartos} quartos`);
    if (Number(p.banheiros) > 0) partes.push(`${p.banheiros} banheiros`);
    return partes.length ? { obra: obra.id, nome: obra.nome || 'obra atual', texto: partes.join(', ') } : null;
  } catch {
    return null;
  }
}

/** 'profissional-<id>-orcamento': o formulário curto e a mensagem pronta para o WhatsApp do profissional. */
export async function renderPedirOrcamento(ctx, id) {
  const [pro, onde, lista, medidas] = await Promise.all([servico.profissional(id), lugarInicial(), profissoes(), medidasDaObraAtual()]);
  if (!pro) return vazio({ icone: 'lupaPessoa', titulo: 'Profissional não encontrado', acoes: botao({ rotulo: 'Ver profissionais perto', href: `#${ROTA_DOS_PROFISSIONAIS}` }) });
  ctx.titulo(`Orçamento: ${pro.nome}`);
  const hoje = tempo.diaLocal();
  const livre = regras.proximaDataLivre(pro.agenda, hoje);
  const at = regras.atendeNoLocal(pro, '', onde);
  const estado = { servico: (pro.servicos[0] || {}).profissao || '', oQue: '', quando: livre ? 'livre' : 'logo', dia: '', medidas: Boolean(medidas) };
  const montar = () => {
    const quandoTexto = estado.quando === 'livre' && livre ? `na sua próxima data livre (${regras.textoDoDia(livre, hoje)})` : estado.quando === 'dia' && estado.dia ? regras.textoDoDia(estado.dia, hoje) : 'o quanto antes';
    return regras.mensagemParaProfissional({
      servico: nomeDaProfissao(estado.servico, lista).replace(/ \(.*\)$/, ''), oQue: estado.oQue, quando: quandoTexto,
      onde: onde ? { bairro: onde.bairro, cidade: onde.cidade, uf: onde.uf } : {}, medidas: estado.medidas && medidas ? medidas.texto : '',
    });
  };
  const desenhar = () => {
    const mensagem = montar();
    ctx.mostrar(html`<form class="pilha mkt" data-acao="pedir" novalidate data-pedir-profissional="${pro.id}">
      <p class="lado"><strong>${pro.nome}</strong>${pro.exemplo ? seloExemplo() : ''}</p>
      ${at.atende === false && !pro.online ? html`<p class="campo-erro">Você está fora do raio deste profissional. Pode pedir assim mesmo: ele diz se atende.</p>` : ''}
      ${campo({ rotulo: 'Serviço', nome: 'servico', tipo: 'select', valor: estado.servico, opcoes: pro.servicos.map((s) => ({ valor: s.profissao, rotulo: nomeDaProfissao(s.profissao, lista) })) })}
      ${campo({ rotulo: 'O que você precisa', nome: 'oQue', tipo: 'textarea', linhas: 3, valor: estado.oQue, maximo: 400, exemplo: 'Ex.: levantar um muro de 15 m e rebocar' })}
      ${barraDoLugar(onde)}
      <fieldset class="pilha-p"><legend>Quando</legend>
        ${livre ? html`<label class="campo campo-marca"><input type="radio" name="quando" value="livre"${estado.quando === 'livre' ? cru(' checked') : ''}><span>Na próxima data livre dele: <strong>${regras.textoDoDia(livre, hoje)}</strong></span></label>` : ''}
        <label class="campo campo-marca"><input type="radio" name="quando" value="logo"${estado.quando === 'logo' ? cru(' checked') : ''}><span>O quanto antes</span></label>
        <label class="campo campo-marca"><input type="radio" name="quando" value="dia"${estado.quando === 'dia' ? cru(' checked') : ''}><span>Num dia que eu escolho</span></label>
        ${estado.quando === 'dia' ? html`<input class="entrada" type="date" name="dia" min="${hoje}" value="${estado.dia}" aria-label="Dia">` : ''}
      </fieldset>
      ${medidas ? html`<label class="campo campo-marca"><input type="checkbox" name="medidas"${estado.medidas ? cru(' checked') : ''}><span>Mandar as medidas da obra ${medidas.nome}: ${medidas.texto}</span></label>` : ''}
      <details class="recolhe"><summary>Ver a mensagem</summary><pre class="mkt-mensagem recolhe-corpo" data-mensagem-pronta>${mensagem}</pre></details>
      ${acaoPrincipal(html`<button class="botao botao-primario botao-largo" type="submit" data-whatsapp-link="${linkDoWhatsApp(pro, mensagem)}">${icone('balao')}<span>Pedir orçamento no WhatsApp</span></button><p class="mudo pequeno">O pedido fica no Interage. O profissional entra nos seus contatos.</p>`)}
    </form>`);
  };
  const ler = (form) => {
    const v = Object.fromEntries(new FormData(form).entries());
    estado.servico = v.servico || estado.servico;
    estado.oQue = String(v.oQue || '').slice(0, 400);
    estado.quando = v.quando || estado.quando;
    estado.dia = v.dia || estado.dia;
    estado.medidas = Boolean(form.elements.medidas && form.elements.medidas.checked);
  };
  ctx.acoes({
    'mudar-lugar': async (el) => {
      ler(el.closest('form'));
      if (await mudarLugar(onde)) ctx.atualizar();
    },
    pedir: async (form) => {
      ler(form);
      if (!estado.oQue.trim()) {
        aviso('Escreva o que você precisa.', { tipo: 'erro' });
        return;
      }
      const mensagem = montar();
      const nomeServico = nomeDaProfissao(estado.servico, lista).replace(/ \(.*\)$/, '');
      const pedido = await servico.criarPedido(ctx.conta ? ctx.conta.id : null, pro, 'profissional', {
        servico: nomeServico, profissao: estado.servico, oQue: estado.oQue.trim(),
        quando: estado.quando === 'livre' && livre ? regras.textoDoDia(livre, hoje) : estado.quando === 'dia' ? estado.dia : 'o quanto antes',
        onde: onde ? { bairro: onde.bairro, cidade: onde.cidade, uf: onde.uf } : {}, medidas: estado.medidas && medidas ? medidas.texto : '',
        obra: medidas ? medidas.obra : null, mensagem, sub: nomeServico,
      });
      await abrirWhatsApp(pro, mensagem);
      ctx.ir(rotaDoPedido(pedido.id));
    },
  });
  // Trocar o "Quando" redesenha (aparece o dia); o resto fica no estado.
  const aoTrocar = (e) => {
    const alvo = e.target;
    if (!(alvo instanceof HTMLInputElement) && !(alvo instanceof HTMLSelectElement) && !(alvo instanceof HTMLTextAreaElement)) return;
    const form = alvo.closest('form[data-pedir-profissional]');
    if (!form) return;
    ler(form);
    if (alvo.name === 'quando' || alvo.name === 'medidas' || alvo.name === 'servico' || alvo.name === 'dia') {
      desenhar();
      return;
    }
    // O texto mudou: só a prévia da mensagem e o link acompanham (sem redesenhar a tela e perder o foco).
    const mensagem = montar();
    const previa = form.querySelector('[data-mensagem-pronta]');
    if (previa) previa.textContent = mensagem;
    const enviar = form.querySelector('[data-whatsapp-link]');
    if (enviar) enviar.setAttribute('data-whatsapp-link', linkDoWhatsApp(pro, mensagem));
  };
  // Um ouvinte só por raiz: o de agora fica guardado nela (redesenhar não soma ouvintes).
  ouvintes.set(ctx.raiz, aoTrocar);
  if (!ctx.raiz.dataset.mktOuve) {
    ctx.raiz.dataset.mktOuve = 'sim';
    const raiz = ctx.raiz;
    raiz.addEventListener('change', (e) => {
      const fn = ouvintes.get(raiz);
      if (fn) fn(e);
    });
  }
  desenhar();
  return undefined;
}
