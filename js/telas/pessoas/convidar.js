// Convidar pessoa: nome, celular digitado, papel e, para engenheiro, arquiteto, paisagista e agrônomo, as disciplinas.
// Titular e consultor convidam qualquer papel (menos titular). O construtor convida só com a permissão ligada pelo
// titular, e só a própria equipe: papel executor, ligado a uma pessoa já cadastrada na equipe da obra.
// Convite não gasta Tijolos do app.
// MODO SERVIDOR (obra de verdade): o convite é criado na nuvem (auth.criarConviteNoServidor), preso ao número
// digitado; sem a conta da nuvem, a folha de entrar abre antes (motivo "convidar"). O link leva o id que o servidor
// sorteou; quando a pessoa aceita, o espelho dos membros troca o convite pela pessoa (js/servicos/sync.js).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as tempo from '../../tempo.js';
import { cancelarConviteNoServidor, conviteVaiPelaNuvem, novoConvite } from '../../servicos/auth.js';
import * as rede from '../../servicos/rede.js';
import { html, botao, campo, lista, nota, secao, selo, vazio, aviso } from '../../ui.js';
import { nomeDoPapel } from '../../nucleo/papeis.js';
import { rotulo, vale } from '../../nucleo/modelo.js';
import { disciplinasDaObra } from '../../nucleo/revisoes.js';
import { profissoesDoTexto } from '../../nucleo/profissionais.js';
import {
  ESSENCIAIS_DO_CONVITE, limparOutraProfissao, nomeCurto, papelDaProfissao, paraComparar, profissaoEscolhida,
} from '../../nucleo/profissoes.js';
import { VALOR_DA_OUTRA, ligarSeletor, seletorDeProfissao } from '../escolher-profissao.js';
import { parteLigada } from '../../instalacao.js';
import {
  DESCRICAO_DO_PAPEL, PAPEIS_COM_DISCIPLINA, PAPEIS_DA_EQUIPE, conferirConvite, disciplinaSugerida, papeisParaConvidar,
  participa, soAPropriaEquipe,
} from './regras.js';
import {
  convidarPelaNuvem, exigir, nomeDe, quemAge, quemAgeAgora, registroDoHistorico, rotaDaPessoa, rotaDasPessoas, rotaDoConvite, semAcesso,
} from './comum.js';

/** Quantos cadastros da rede o convite mostra (os mais perto da obra); o resto fica em "Ver todos na rede". */
export const DA_REDE_NO_CONVITE = 4;

/** Mais perto primeiro (sem distância no fim), depois o nome. */
function pertoPrimeiro(a, b) {
  const da = Number.isFinite(a.distanciaKm) ? a.distanciaKm : Infinity;
  const db = Number.isFinite(b.distanciaKm) ? b.distanciaKm : Infinity;
  if (da !== db) return da - db;
  return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR', { sensitivity: 'base' }) || String(a.id || '').localeCompare(String(b.id || ''));
}

/**
 * Os blocos da rede no convite: um por papel que dá para convidar, cada um com os DA_REDE_NO_CONVITE mais perto, e um
 * sem papel (a pessoa ainda não escolheu: só a linha que pede o papel). A tela mostra só o bloco do papel escolhido.
 */
function blocosDaRede(daRede, papeis) {
  const perto = (lista) => [...lista].sort(pertoPrimeiro).slice(0, DA_REDE_NO_CONVITE);
  return [{ papel: '', itens: null }, ...papeis.map((papel) => ({ papel, itens: perto(daRede.filter((p) => p.papel === papel)) }))];
}

function blocoDaRede(b) {
  if (!b.itens) return html`<p class="mudo pequeno">Escolha o papel acima para ver os profissionais da rede mais perto.</p>`;
  // "Ver todos na rede" (a busca do Marco 6) só existe com a chave 'rede' ligada (js/instalacao.js).
  if (!b.itens.length) return html`<p class="mudo pequeno">Nenhum cadastro de exemplo com este papel.${parteLigada('rede') ? ' Veja todos na rede.' : ''}</p>`;
  return lista(b.itens.map((p) => ({
    titulo: p.nome || 'Profissional de exemplo',
    sub: [nomeDoPapel(p.papel), p.especialidade, Number.isFinite(p.distanciaKm) ? `${p.distanciaKm} km` : ''].filter(Boolean).join(' · '),
    icone: 'pessoa',
    acao: 'da-rede',
    dados: { id: p.id },
  })));
}

/** Mostra só o bloco da rede do papel escolhido. */
function mostrarDaRede(raiz, papel) {
  for (const bloco of raiz.querySelectorAll('[data-rede-do-papel]')) bloco.hidden = bloco.dataset.redeDoPapel !== papel;
}

/**
 * Quem a pessoa costuma ser na obra, ao lado do nome do papel na escolha ("Construtor (mestre de obras, empreiteiro)"),
 * para quem vai convidar o mestre ou o pedreiro saber qual escolher. Os papéis não mudam.
 */
export const QUEM_E_NO_PAPEL = Object.freeze({
  consultor: 'quem cuida da obra pelo dono',
  construtor: 'mestre de obras, empreiteiro',
  executor: 'pedreiro, ajudante',
  agronomo: 'solo, irrigação, árvores',
});

/** O rótulo do papel na escolha do convite: o nome do papel e, quando ajuda, quem ele é na obra. */
export function rotuloDoPapelNoConvite(papel) {
  const quem = QUEM_E_NO_PAPEL[papel];
  return quem ? `${nomeDoPapel(papel)} (${quem})` : nomeDoPapel(papel);
}

/** Pessoas da equipe da obra que ainda não estão ligadas a ninguém da obra no app. */
function equipeLivre(equipe, membros) {
  const ligadas = new Set(membros.filter(participa).map((m) => m.equipe).filter(Boolean));
  return equipe.filter((p) => vale(p) && p.situacao !== 'removido' && !ligadas.has(p.id));
}

async function lerBase(obraId) {
  const [membros, equipe, itens, revisoes] = await Promise.all([
    dados.listar('membros', { obra: obraId }),
    dados.listar('equipe', { obra: obraId }),
    dados.listar('itens', { obra: obraId }),
    dados.listar('revisoes', { obra: obraId }),
  ]);
  return { membros, equipe, disciplinas: disciplinasDaObra(itens, revisoes, membros) };
}

function caixaDeDisciplina(valor, marcada) {
  return html`<label class="campo campo-marca"><input type="checkbox" name="disciplina" value="${valor}"${marcada ? html` checked` : ''}><span>${rotulo('disciplina', valor)}</span></label>`;
}

function erroDe(nome) {
  return html`<p class="campo-erro" data-erro-de="${nome}" role="alert" hidden></p>`;
}

function limparErros(form) {
  for (const el of form.querySelectorAll('[data-erro-de]')) {
    el.hidden = true;
    el.textContent = '';
  }
  for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
}

function mostrarErros(form, erros) {
  let primeiro = null;
  for (const [nome, texto] of Object.entries(erros)) {
    const alvo = form.querySelector(`[data-erro-de="${nome}"]`) || form.querySelector('[data-erro-de="geral"]');
    if (alvo) {
      alvo.textContent = texto;
      alvo.hidden = false;
    }
    const campoDoErro = nome === 'disciplinas' ? form.querySelector('input[name="disciplina"]') : form.elements[nome];
    if (campoDoErro && campoDoErro.setAttribute) {
      if (nome !== 'disciplinas') campoDoErro.setAttribute('aria-invalid', 'true');
      if (!primeiro) primeiro = campoDoErro;
    }
  }
  if (primeiro && typeof primeiro.focus === 'function') primeiro.focus();
}

/** Mostra ou esconde as disciplinas e a pessoa da equipe conforme o papel escolhido. */
function ajustarAoPapel(form) {
  const papel = form.elements.papel ? form.elements.papel.value : '';
  const grupo = form.querySelector('[data-disciplinas]');
  if (grupo) {
    const comDisciplina = PAPEIS_COM_DISCIPLINA.includes(papel);
    grupo.hidden = !comDisciplina;
    const caixas = [...grupo.querySelectorAll('input[name="disciplina"]')];
    const sugerida = disciplinaSugerida(papel);
    if (comDisciplina && sugerida && !caixas.some((c) => c.checked)) {
      const caixa = caixas.find((c) => c.value === sugerida);
      if (caixa) caixa.checked = true;
    }
  }
  const daEquipe = form.querySelector('[data-campo-equipe]');
  if (daEquipe) daEquipe.hidden = !PAPEIS_DA_EQUIPE.includes(papel);
  const descricao = form.querySelector('[data-descricao-papel]');
  if (descricao) descricao.textContent = DESCRICAO_DO_PAPEL[papel] || 'O papel define o que a pessoa vê e faz na obra.';
  const tela = form.closest('.pessoas');
  if (tela) mostrarDaRede(tela, papel);
}

/** O valor da escolha "Outra profissão" entre as profissões à vista no convite. */
const OUTRA_NO_CONVITE = 'outra';

/**
 * As profissões à vista no convite: só as que caem num papel que quem convida pode dar (o construtor, que convida a
 * própria equipe como executor, vê só as de executor).
 * @param {string[]} papeis os papéis que quem convida pode dar
 */
export function profissoesDoConvite(papeis) {
  return ESSENCIAIS_DO_CONVITE.filter((e) => papeis.includes(e.papel));
}

/** A profissão da pessoa da equipe ("pedreiro"), quando é uma das profissões à vista. */
function profissaoDaEquipe(pessoa, essenciais) {
  const funcao = paraComparar(pessoa && pessoa.funcao);
  if (!funcao) return null;
  return essenciais.find((e) => paraComparar(e.rotulo) === funcao || paraComparar(e.id.replace(/-/g, ' ')) === funcao) || null;
}

function htmlDasProfissoes(essenciais, marcada) {
  const opcao = (valor, rotuloDaOpcao) => html`<label class="convite-prof" data-profissao-do-convite="${valor}"><input type="radio" name="profissaoRapida" value="${valor}"${marcada === valor ? html` checked` : ''}><span>${rotuloDaOpcao}</span></label>`;
  return html`<fieldset class="pessoas-grupo" data-profissoes-do-convite>
    <legend class="campo-rotulo">Profissão</legend>
    <p class="campo-dica">Toque na profissão: o papel na obra já vem escolhido abaixo (dá para trocar).</p>
    <div class="convite-profs">${essenciais.map((e) => opcao(e.id, e.rotulo))}${opcao(OUTRA_NO_CONVITE, 'Outra profissão')}</div>
    <div class="pilha-p" data-outra-do-convite hidden></div>
  </fieldset>`;
}

/**
 * A profissão escolhida no formulário do convite: { profissao: id|null, funcao: o nome que fica na pessoa }.
 * @param {HTMLFormElement} form
 * @param {object|null} lista dados/profissoes.json, quando já lida
 */
function profissaoDoFormulario(form, lista) {
  const rapida = form.querySelector('input[name="profissaoRapida"]:checked');
  if (!rapida) return { profissao: null, funcao: '' };
  if (rapida.value !== OUTRA_NO_CONVITE) return profissaoEscolhida({ profissao: rapida.value }, lista);
  const daLista = form.querySelector('input[name="profissaoLista"]:checked');
  if (!daLista) return { profissao: null, funcao: '' };
  if (daLista.value === VALOR_DA_OUTRA) {
    const escrita = form.querySelector('input[name="profissaoListaOutra"]');
    return { profissao: null, funcao: limparOutraProfissao(escrita ? escrita.value : '') };
  }
  return profissaoEscolhida({ profissao: daLista.value }, lista);
}

/** Põe o papel da profissão no campo "Papel", quando quem convida pode dar esse papel. */
function papelPelaProfissao(form, id, lista, papeis) {
  const papel = papelDaProfissao(id, lista);
  if (!papel || !papeis.includes(papel) || !form.elements.papel) return;
  form.elements.papel.value = papel;
  ajustarAoPapel(form);
}

/** A profissão do cadastro da rede (a primeira da lista, pelo nome curto) para a pessoa convidada da rede. */
function funcaoDaRede(cadastro, lista) {
  const id = cadastro && Array.isArray(cadastro.profissoes) ? cadastro.profissoes[0] : null;
  const p = id && lista && Array.isArray(lista.profissoes) ? lista.profissoes.find((x) => x.id === id) : null;
  const funcao = p ? limparOutraProfissao(nomeCurto(p)) : '';
  return funcao ? { funcao, profissao: p.id } : {};
}

export async function renderConvidar(ctx, obraId, equipeId = null) {
  if (!ctx.pode('convidar')) {
    const p = ctx.permissao('convidar');
    let texto = 'Convidar pessoas é do titular e do consultor.';
    if (p.motivo === 'obra-fechada') texto = p.texto;
    else if (ctx.papel === 'construtor') texto = 'O construtor convida a própria equipe quando o titular liga "Convidar pessoas" para ele.';
    return semAcesso(ctx, texto);
  }
  const papeis = papeisParaConvidar(ctx.papel, true);
  const soEquipe = soAPropriaEquipe(ctx.papel);
  const base = await lerBase(obraId);
  const livres = equipeLivre(base.equipe, base.membros);
  const pedida = equipeId ? base.equipe.find((p) => p.id === equipeId && vale(p)) || null : null;
  const jaNaObra = pedida ? base.membros.find((m) => participa(m) && m.equipe === pedida.id) || null : null;
  if (jaNaObra) {
    return vazio({
      icone: 'convite',
      titulo: 'Esta pessoa já está na obra',
      texto: `${nomeDe(jaNaObra)} já tem convite para esta obra.`,
      acoes: botao({ rotulo: 'Ver o convite', href: `#${rotaDaPessoa(obraId, jaNaObra.id)}`, tipo: 'secundario' }),
    });
  }
  if (soEquipe && !livres.length) {
    return vazio({
      icone: 'turma',
      titulo: 'Cadastre a pessoa na equipe primeiro',
      texto: 'Você convida só pessoas da sua equipe. Todas as pessoas cadastradas já estão no app, ou a equipe ainda está vazia.',
      acoes: botao({ rotulo: 'Ir para a equipe', href: `#obra-${obraId}-equipe`, tipo: 'secundario' }),
    });
  }

  // Profissionais da rede (cadastros de exemplo, sem telefone): só para quem convida qualquer papel, e só com a chave
  // 'rede' ligada (dados/instalacao.json); desligada, o convite não fala da rede.
  const daRede = soEquipe || !parteLigada('rede') ? [] : (await rede.profissionais()).filter((p) => papeis.includes(p.papel));
  const papelInicial = papeis.length === 1 ? papeis[0] : (pedida ? 'executor' : '');
  const blocos = blocosDaRede(daRede, papeis);
  const comDisciplina = PAPEIS_COM_DISCIPLINA.includes(papelInicial);
  const sugerida = disciplinaSugerida(papelInicial);
  const opcoesDeEquipe = [
    { valor: '', rotulo: soEquipe ? 'Escolha a pessoa' : 'Não está na equipe' },
    ...livres.map((p) => ({ valor: p.id, rotulo: [p.nome || 'Sem nome', p.funcao].filter(Boolean).join(' · ') })),
  ];

  const essenciais = profissoesDoConvite(papeis);
  const daEquipe = profissaoDaEquipe(pedida, essenciais);
  let listaDeProfissoes = null;
  const lerLista = async () => {
    if (!listaDeProfissoes) listaDeProfissoes = await rede.listaDeProfissoes().catch(() => null);
    return listaDeProfissoes;
  };

  ctx.mostrar(html`<div class="pilha pessoas">
    ${equipeId && !pedida ? nota({ tipo: 'info', texto: 'A pessoa da equipe não foi encontrada. Preencha o convite abaixo.' }) : ''}
    ${soEquipe ? nota({ tipo: 'info', texto: 'Você convida só pessoas da sua equipe, como executor.' }) : ''}
    <form data-acao="convidar" class="pilha" novalidate data-form-convite>
      ${erroDe('geral')}
      <div>${campo({ rotulo: 'Nome', nome: 'nome', valor: pedida ? pedida.nome : '', maximo: 80, completar: 'off' })}${erroDe('nome')}</div>
      <div>${campo({ rotulo: 'Celular (WhatsApp)', nome: 'celular', tipo: 'tel', modo: 'tel', exemplo: '(00) 00000-0000', dica: 'Com DDD. O convite sai pelo WhatsApp para este número.', completar: 'off' })}${erroDe('celular')}</div>
      ${essenciais.length ? htmlDasProfissoes(essenciais, daEquipe ? daEquipe.id : '') : ''}
      <div data-mudou="papel">
        ${campo({ rotulo: 'Papel', nome: 'papel', tipo: 'select', valor: papelInicial, opcoes: [...(papeis.length > 1 ? [{ valor: '', rotulo: 'Escolha o papel' }] : []), ...papeis.map((p) => ({ valor: p, rotulo: rotuloDoPapelNoConvite(p) }))] })}
        <p class="campo-dica" data-descricao-papel>${DESCRICAO_DO_PAPEL[papelInicial] || 'O papel define o que a pessoa vê e faz na obra.'}</p>
        ${erroDe('papel')}
      </div>
      <fieldset class="pessoas-grupo" data-disciplinas${comDisciplina ? '' : html` hidden`}>
        <legend class="campo-rotulo">Disciplinas</legend>
        <p class="campo-dica">O profissional monta e publica revisão só das disciplinas marcadas.</p>
        ${base.disciplinas.map((d) => caixaDeDisciplina(d, d === sugerida))}
        ${erroDe('disciplinas')}
      </fieldset>
      <div data-campo-equipe${PAPEIS_DA_EQUIPE.includes(papelInicial) ? '' : html` hidden`}>
        ${campo({ rotulo: 'Pessoa da equipe', nome: 'equipe', tipo: 'select', valor: pedida ? pedida.id : '', opcoes: opcoesDeEquipe, dica: soEquipe ? 'Quem não está na lista precisa ser cadastrado na equipe antes.' : 'Ligar à equipe faz o "cheguei" e o pagamento aparecerem para a pessoa.' })}
        ${erroDe('equipe')}
      </div>
      ${botao({ rotulo: 'Criar o convite', envia: true, largo: true, icone: 'enviar' })}
      <p class="mudo pequeno">Convidar não gasta Tijolos do app. Depois de criar, você confere a mensagem e abre o WhatsApp.</p>
    </form>
    ${daRede.length ? html`<div data-rede>${secao('Ou escolha um profissional da rede', html`<div class="pilha-p">
      <div class="selos">${selo('simulacao')}${selo('exemplo', 'cadastros de exemplo')}</div>
      <p class="mudo">A rede desta versão de teste tem só cadastros de exemplo, sem telefone: o convite não sai pelo WhatsApp, e a resposta do profissional é simulada.</p>
      ${blocos.map((b) => html`<div data-rede-do-papel="${b.papel}"${b.papel === papelInicial ? '' : html` hidden`}>${blocoDaRede(b)}</div>`)}
      ${parteLigada('rede') ? botao({ rotulo: 'Ver todos na rede', acao: 'ver-na-rede', tipo: 'texto', icone: 'avancar', largo: true }) : ''}
    </div>`)}</div>` : ''}
    ${botao({ rotulo: 'Voltar para as pessoas', href: `#${rotaDasPessoas(obraId)}`, tipo: 'secundario', largo: true })}
  </div>`);

  // A profissão escolhida põe o papel dela no campo "Papel" (quem convida pode trocar). "Outra profissão" abre a lista
  // grande, com busca e "Outra: escrever a minha".
  const formDoConvite = ctx.raiz.querySelector('[data-form-convite]');
  if (formDoConvite && essenciais.length) {
    let soltarSeletor = null;
    const aoMudar = async (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement)) return;
      if (el.name === 'profissaoRapida') {
        const caixa = formDoConvite.querySelector('[data-outra-do-convite]');
        if (el.value !== OUTRA_NO_CONVITE) {
          if (caixa) caixa.hidden = true;
          papelPelaProfissao(formDoConvite, el.value, listaDeProfissoes, papeis);
          return;
        }
        if (!caixa) return;
        caixa.hidden = false;
        if (!caixa.dataset.pronta) {
          caixa.innerHTML = html`<p class="mudo pequeno">Abrindo a lista...</p>`.toString();
          const lista = await lerLista();
          if (!caixa.isConnected) return;
          if (!lista) {
            caixa.innerHTML = html`<p class="mudo pequeno">A lista não abriu agora. Escolha o papel abaixo.</p>`.toString();
            return;
          }
          caixa.dataset.pronta = 'sim';
          caixa.innerHTML = seletorDeProfissao(lista, { nome: 'profissaoLista', rotulo: 'Procure a profissão', exemplo: 'Escreva 2 letras. Ex.: vidraceiro, soldador' }).toString();
          soltarSeletor = ligarSeletor(caixa, lista);
        }
        const busca = caixa.querySelector('[data-escprof-busca]');
        if (busca) busca.focus();
        return;
      }
      if (el.name === 'profissaoLista' && el.value !== VALOR_DA_OUTRA) papelPelaProfissao(formDoConvite, el.value, listaDeProfissoes, papeis);
    };
    formDoConvite.addEventListener('change', aoMudar);
    ctx.aoSair(() => {
      formDoConvite.removeEventListener('change', aoMudar);
      if (soltarSeletor) soltarSeletor();
    });
  }

  ctx.acoes({
    // A busca da rede ('profissionais') com o papel escolhido no texto, quando a lista de profissões entende o nome do
    // papel ("Engenheiro", "Arquiteto"); "Executor" não é profissão: a busca abre sem texto.
    'ver-na-rede': async (el) => {
      const form = el.closest('.pessoas') ? el.closest('.pessoas').querySelector('[data-form-convite]') : null;
      const papel = form && form.elements.papel ? form.elements.papel.value : '';
      const [busca, lido] = await Promise.all([
        import('../rede/busca.js'),
        papel ? rede.listaDeProfissoes().then((l) => profissoesDoTexto(nomeDoPapel(papel), l)).catch(() => null) : null,
      ]);
      busca.buscarPor(lido && lido.ids.length && !lido.resto.length ? nomeDoPapel(papel) : '');
      ctx.ir('profissionais');
    },
    'da-rede': async (el) => {
      const escolhido = daRede.find((p) => p.id === el.dataset.id);
      if (!escolhido) return;
      const agora = await permissoes.contexto(obraId);
      const porta = agora.detalhe('convidar');
      if (!porta.ok || !papeisParaConvidar(agora.papel, true).includes(escolhido.papel) || soAPropriaEquipe(agora.papel)) {
        aviso(porta.texto && !porta.ok ? porta.texto : 'O seu papel nesta obra não permite convidar este profissional.', { tipo: 'erro' });
        return;
      }
      const atual = await lerBase(obraId);
      const jaConvidado = atual.membros.find((m) => participa(m) && m.rede === escolhido.id);
      if (jaConvidado) {
        ctx.ir(rotaDaPessoa(obraId, jaConvidado.id));
        return;
      }
      if (!(await exigir(ctx, 'convidar'))) return;
      const quem = quemAge(ctx);
      const sugerida = disciplinaSugerida(escolhido.papel);
      const membro = {
        id: dados.novoId(),
        obra: obraId,
        conta: null,
        nome: String(escolhido.nome || 'Profissional de exemplo').slice(0, 80),
        celular: '',
        papel: escolhido.papel,
        disciplinas: PAPEIS_COM_DISCIPLINA.includes(escolhido.papel) && sugerida ? [sugerida] : [],
        permissoes: [],
        situacao: 'convidado',
        convite: novoConvite(),
        equipe: null,
        rede: escolhido.id,
        ...funcaoDaRede(escolhido, await lerLista()),
        convidadoPor: quem.id,
        convidadoPorNome: quem.nome,
        convidadoEm: tempo.agora(),
      };
      await dados.gravarVarios([
        { colecao: 'membros', doc: membro },
        registroDoHistorico(ctx, `convidou ${membro.nome}, da rede de exemplo, como ${nomeDoPapel(membro.papel).toLowerCase()}`, `membros/${membro.id}`),
      ]);
      aviso('Convite criado. A resposta deste profissional é simulada.', { tipo: 'ok' });
      ctx.ir(rotaDoConvite(obraId, membro.id));
    },
    papel: (el) => {
      const form = el.closest('form');
      if (form) ajustarAoPapel(form);
    },
    convidar: async (form, _evento, valores) => {
      limparErros(form);
      // Tudo de novo na hora do toque: o papel de quem convida, a permissão ligada e a equipe livre.
      const agora = await permissoes.contexto(obraId);
      const porta = agora.detalhe('convidar');
      if (!porta.ok) {
        mostrarErros(form, { geral: porta.texto || 'Você não pode convidar pessoas nesta obra.' });
        return;
      }
      const atual = await lerBase(obraId);
      const grupo = form.querySelector('[data-disciplinas]');
      const disciplinas = grupo && !grupo.hidden ? [...grupo.querySelectorAll('input[name="disciplina"]:checked')].map((c) => c.value) : [];
      const r = conferirConvite({ ...valores, disciplinas }, {
        papelDeQuem: agora.papel, podeConvidar: true, disciplinasDaObra: atual.disciplinas, equipeLivre: equipeLivre(atual.equipe, atual.membros),
      });
      if (!r.ok) {
        mostrarErros(form, r.erros);
        return;
      }
      if (!(await exigir(ctx, 'convidar'))) return;
      const c = r.convite;
      // Modo servidor: o convite nasce na nuvem, preso ao número (sem a conta da nuvem, a folha de entrar abre antes).
      let convite = novoConvite();
      let naNuvem = false;
      if (conviteVaiPelaNuvem(await dados.ler('obras', obraId))) {
        const enviar = form.querySelector('button[type="submit"]');
        if (enviar) enviar.disabled = true;
        let nuvem;
        try {
          nuvem = await convidarPelaNuvem(obraId, { celular: c.celular, papel: c.papel, disciplinas: c.disciplinas });
        } finally {
          if (enviar) enviar.disabled = false;
        }
        if (!nuvem.ok) {
          mostrarErros(form, { [nuvem.motivo === 'telefone-invalido' ? 'celular' : 'geral']: nuvem.texto });
          return;
        }
        convite = nuvem.convite;
        naNuvem = true;
      }
      const quem = naNuvem ? await quemAgeAgora(ctx) : quemAge(ctx);
      const membro = {
        id: dados.novoId(),
        obra: obraId,
        conta: null,
        nome: c.nome,
        celular: c.celular,
        papel: c.papel,
        disciplinas: c.disciplinas,
        permissoes: [],
        situacao: 'convidado',
        convite,
        equipe: c.equipe,
        convidadoPor: quem.id,
        convidadoPorNome: quem.nome,
        convidadoEm: tempo.agora(),
      };
      if (naNuvem) membro.conviteNaNuvem = true;
      // A profissão fica na pessoa ("Pedreiro"); o papel continua o que diz o que ela vê e faz.
      const escolha = profissaoDoFormulario(form, await lerLista());
      const daPessoaDaEquipe = c.equipe ? atual.equipe.find((p) => p.id === c.equipe) : null;
      const funcao = escolha.funcao || limparOutraProfissao(daPessoaDaEquipe && daPessoaDaEquipe.funcao);
      if (funcao) membro.funcao = funcao;
      if (escolha.profissao) membro.profissao = escolha.profissao;
      // A pessoa da equipe não pode ficar ligada a dois convites (duas abas, dois toques): confere na mesma transação.
      const gravado = await dados.gravarSeConferir(
        { colecao: 'membros', onde: (m) => m.obra === obraId },
        (docs) => !c.equipe || !docs.some((m) => participa(m) && m.equipe === c.equipe),
        [{ colecao: 'membros', doc: membro }, registroDoHistorico(ctx, `convidou ${c.nome} como ${nomeDoPapel(c.papel).toLowerCase()}`, `membros/${membro.id}`, quem)],
      );
      if (!gravado.gravou) {
        // O convite da nuvem que não ficou neste aparelho não vale: cancela lá também.
        if (naNuvem) await cancelarConviteNoServidor(obraId, convite).catch(() => null);
        mostrarErros(form, { equipe: 'Esta pessoa da equipe acabou de receber outro convite.' });
        return;
      }
      aviso('Convite criado. Confira a mensagem e abra o WhatsApp.', { tipo: 'ok' });
      ctx.ir(rotaDoConvite(obraId, membro.id));
    },
  });
}
