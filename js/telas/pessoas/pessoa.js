// Uma pessoa da obra: papel, situação, disciplinas, o que ela pode (as chaves "liberar" da tabela, ligadas pelo
// titular), o convite, o "ver como", o corte do acesso e o que ela fez na obra.
// Cortar o acesso não apaga ninguém: a situação vira "removido", a pessoa sai das ações e do "ver como", e o que
// ela fez continua no histórico, com o nome dela.
// MODO SERVIDOR: com a pessoa na nuvem, cortar o acesso, cancelar o convite e ligar/desligar o que ela pode (ou as
// disciplinas) passam PRIMEIRO pelo servidor (auth.tirarDaObraNoServidor, cancelarConviteNoServidor,
// mudarPapelNoServidor); só com a resposta certa a tela grava no aparelho. Convite da nuvem esperando resposta: o que
// a pessoa pode fica para depois que ela aceitar (o servidor guarda o que valia no convite).

import * as dados from '../../dados.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import { cancelarConviteNoServidor, mudarPapelNoServidor, tirarDaObraNoServidor } from '../../servicos/auth.js';
import {
  html, aviso, botao, cartao, celular, confirmar, dataCurta, dataHora, etiqueta, linhaValor, lista, nota, secao,
} from '../../ui.js';
import { NOMES_ACOES } from '../../nucleo/papeis.js';
import { rotulo } from '../../nucleo/modelo.js';
import { disciplinasDaObra } from '../../nucleo/revisoes.js';
import { vale } from '../../nucleo/modelo.js';
import { estadoDoEstudo, cartaoDoEstudo, ligarEstudo } from '../revisoes/estudo.js';
import {
  PAPEIS_COM_DISCIPLINA, acoesDoPapel, chavesDePermissao, oQuePode, papelEDisciplinas, participa, situacaoDe, trocarPermissao,
} from './regras.js';
import {
  OBSERVADAS, ehTitular, etiquetaDaSituacao, exigirTitular, garantirContaDaNuvem, gereAsPessoas, lerMembro, meuMembroId,
  naoAchado, nomeDe, pessoaDaNuvem, podeConvidarEste, podeVerCelular, podeVerPessoa, registroDoHistorico, rotaDasPessoas,
  rotaDoConvite, selosDeSimulacao, semAcesso, titularDeVerdade,
} from './comum.js';

/**
 * MODO SERVIDOR: muda o que a pessoa da nuvem pode (ou as disciplinas) no servidor antes de gravar aqui.
 * @returns {Promise<{ok: true, membro: object|null} | {ok: false, texto: string}>} membro: o que ficou valendo na nuvem
 *   (null quando a pessoa não é da nuvem: grava só aqui)
 */
async function mudarNaNuvem(obraId, membro, mudar) {
  if (!pessoaDaNuvem(membro) || !dados.idValido(membro.conta)) return { ok: true, membro: null };
  if (!(await garantirContaDaNuvem())) return { ok: false, texto: 'Entre com o seu número para mudar o acesso de quem está na nuvem.' };
  const r = await mudarPapelNoServidor(obraId, membro.conta, mudar);
  return r.ok ? { ok: true, membro: r.membro } : { ok: false, texto: r.texto };
}

/**
 * MODO SERVIDOR: corta o acesso (ou cancela o convite que espera resposta) no servidor antes de gravar aqui. A pessoa
 * que o servidor já não tem na obra conta como cortada.
 * @returns {Promise<{ok: boolean, texto?: string}>}
 */
async function cortarNaNuvem(obraId, membro) {
  if (!pessoaDaNuvem(membro)) return { ok: true };
  if (!(await garantirContaDaNuvem())) return { ok: false, texto: 'Entre com o seu número para mudar o acesso de quem está na nuvem.' };
  if (dados.idValido(membro.conta)) {
    const r = await tirarDaObraNoServidor(obraId, membro.conta);
    return r.ok || r.motivo === 'nao-encontrado' ? { ok: true } : { ok: false, texto: r.texto };
  }
  if (membro.conviteNaNuvem === true && membro.convite) {
    const r = await cancelarConviteNoServidor(obraId, membro.convite);
    return r.ok ? { ok: true } : { ok: false, texto: r.texto };
  }
  return { ok: true };
}

const TEXTO_DO_LIMITE = Object.freeze({
  'so-propria-equipe': 'só a própria equipe',
  'so-o-proprio-valor': 'só o próprio valor',
  'so-a-propria': 'só a própria',
  'so-o-proprio-pagamento': 'só o próprio pagamento',
  'so-notas-e-folha-do-mes': 'só notas e folha do mês',
  'so-no-material-do-mes': 'só no material do mês',
});

function comLimite(nome, limite) {
  return limite && TEXTO_DO_LIMITE[limite] ? `${nome} (${TEXTO_DO_LIMITE[limite]})` : nome;
}

/** As chaves que o titular liga e desliga. Cada mudança vale na hora. */
function chaves(membro) {
  const linhas = chavesDePermissao(membro.papel, membro.permissoes);
  if (!linhas.length) return html`<p class="mudo">Para este papel não há nada a ligar: vale o que a tabela "quem pode o quê" diz.</p>`;
  return html`<div class="pessoas-chaves" data-chaves>${linhas.map((l) => html`<div class="pessoas-chave" data-mudou="permissao" data-permissao="${l.acao}" data-ligada="${l.ligada ? 'sim' : 'nao'}" data-vale="${l.vale ? 'sim' : 'nao'}">
      <label class="campo campo-marca"><input type="checkbox" name="permissao-${l.acao}"${l.vale ? html` checked` : ''}${l.vemJuntoCom ? html` disabled` : ''}><span>${comLimite(l.nome, l.limite)}</span></label>
      ${l.vemJuntoCom ? html`<p class="campo-dica" data-vem-junto>Vem junto com "${NOMES_ACOES[l.vemJuntoCom] || l.vemJuntoCom}".</p>` : ''}
    </div>`)}</div>`;
}

/** O que a pessoa pode, só para ler (para o consultor e para a própria pessoa). */
function oQuePodeEmTexto(membro) {
  const pode = oQuePode(membro.papel, membro.permissoes);
  if (!pode.length) return html`<p class="mudo">Nada nesta obra.</p>`;
  return html`<ul class="pessoas-pode" data-pode>${pode.map((p) => html`<li>${p.nome}</li>`)}</ul>`;
}

function sempre(membro) {
  const acoes = acoesDoPapel(membro.papel);
  if (!acoes.length) return '';
  return html`<details class="recolhe" data-sempre>
    <summary>Pelo papel, sempre pode</summary>
    <div class="recolhe-corpo"><ul class="pessoas-pode">${acoes.map((a) => html`<li>${comLimite(a.nome, a.limite)}</li>`)}</ul></div>
  </details>`;
}

/** Disciplinas: o titular muda; os outros só leem. */
async function disciplinas(ctx, membro, podeMudar) {
  if (!PAPEIS_COM_DISCIPLINA.includes(membro.papel)) return '';
  const escolhidas = Array.isArray(membro.disciplinas) ? membro.disciplinas : [];
  if (!podeMudar) {
    return secao('Disciplinas', html`<p data-disciplinas-da-pessoa>${escolhidas.length ? escolhidas.map((d) => rotulo('disciplina', d)).join(', ') : 'Todas as da obra.'}</p>`);
  }
  const [itens, revisoes, membros] = await Promise.all([
    dados.listar('itens', { obra: ctx.obraId }), dados.listar('revisoes', { obra: ctx.obraId }), dados.listar('membros', { obra: ctx.obraId }),
  ]);
  const todas = disciplinasDaObra(itens, revisoes, membros);
  return secao('Disciplinas', html`<form data-acao="salvar-disciplinas" class="pilha-p" novalidate data-form-disciplinas>
    <p class="mudo">A pessoa monta e publica revisão só das disciplinas marcadas.</p>
    ${todas.map((d) => html`<label class="campo campo-marca"><input type="checkbox" name="disciplina" value="${d}"${escolhidas.includes(d) ? html` checked` : ''}><span>${rotulo('disciplina', d)}</span></label>`)}
    <p class="campo-erro" data-erro-disciplinas role="alert" hidden>Escolha pelo menos uma disciplina.</p>
    ${botao({ rotulo: 'Guardar as disciplinas', envia: true, tipo: 'secundario', largo: true })}
  </form>`);
}

// Ações que chegam ao histórico com código (as de "Medir pela foto", js/telas/fotos/medir.js): o texto que a pessoa lê.
const ACOES_COM_CODIGO = Object.freeze({
  'medidas-da-foto-guardadas': 'guardou medidas de uma foto',
  'medidas-da-foto-alteradas': 'alterou medidas de uma foto',
});

function textoDaAcao(acao) {
  const chave = String(acao || '');
  return Object.prototype.hasOwnProperty.call(ACOES_COM_CODIGO, chave) ? ACOES_COM_CODIGO[chave] : chave;
}

async function historicoDa(ctx, membro) {
  const alvo = `membros/${membro.id}`;
  const registros = await dados.listar('historico', { obra: ctx.obraId, onde: (h) => h.quem === membro.id || h.alvo === alvo, ordem: '-quando', limite: 30 });
  if (!registros.length) return html`<p class="mudo">Nada registrado ainda.</p>`;
  return lista(registros.map((h) => ({
    titulo: `${h.quemNome || 'Alguém'} ${textoDaAcao(h.acao)}`.trim(),
    sub: dataHora(h.quando),
    selos: h.simulado === true ? [etiqueta('simulado neste aparelho')] : undefined,
    dados: { historico: h.id },
  })));
}

export async function renderPessoa(ctx, obraId, membroId) {
  ctx.observar(OBSERVADAS);
  const membro = await lerMembro(obraId, membroId);
  if (!membro) return naoAchado(ctx);
  if (!podeVerPessoa(ctx, membro)) return semAcesso(ctx, 'Cada pessoa vê o próprio cadastro. O cadastro das outras pessoas é do titular e do consultor.');
  const nome = nomeDe(membro);
  ctx.titulo(membro.nome || 'Pessoa');
  const titular = ehTitular(ctx);
  const gestor = gereAsPessoas(ctx);
  const souEu = Boolean(membro.id) && membro.id === meuMembroId(ctx);
  const situacao = situacaoDe(membro);
  const ativo = participa(membro);
  const ehOTitular = membro.papel === 'titular';
  // Obra fechada é arquivo (critério 13): o titular só vê o que a pessoa pode, sem chaves nem "Cortar o acesso".
  const fechada = ctx.permissao('convidar').motivo === 'obra-fechada';
  const podeAjustar = titular && ativo && !ehOTitular && !fechada;
  // Convite da nuvem esperando resposta: o que a pessoa pode é o do convite (guardado no servidor) até ela aceitar.
  const esperandoNaNuvem = situacao === 'convidado' && membro.conviteNaNuvem === true && !membro.conta;
  const podeAjustarAgora = podeAjustar && !esperandoNaNuvem;

  const dadosDaPessoa = html`
    ${podeVerCelular(ctx, membro) ? linhaValor('Celular', membro.celular ? celular(membro.celular) : 'não informado') : ''}
    ${membro.convidadoPorNome ? linhaValor('Convidado por', `${membro.convidadoPorNome}${membro.convidadoEm ? ` em ${dataCurta(membro.convidadoEm)}` : ''}`) : ''}
    ${membro.aceitoEm ? linhaValor('Aceitou o convite', dataCurta(membro.aceitoEm)) : ''}
    ${situacao === 'removido' ? nota({ tipo: 'alerta', texto: `Acesso cortado${membro.removidoEm ? ` em ${dataCurta(membro.removidoEm)}` : ''}. A pessoa não participa mais da obra; o que ela fez continua no histórico, com o nome.` }) : ''}`;

  let permissoes = '';
  if (podeAjustar && esperandoNaNuvem) {
    permissoes = secao('O que esta pessoa pode', html`<div class="pilha-p" data-espera-aceitar>
      ${nota({ tipo: 'info', texto: `Depois que ${nome} aceitar o convite, você liga aqui o que a pessoa pode.` })}
      ${sempre(membro)}
    </div>`);
  } else if (podeAjustar) {
    permissoes = secao('O que esta pessoa pode', html`<div class="pilha-p">
      <p class="mudo">Ligue o que o titular libera para ${nome}. Vale na hora, neste aparelho e no "ver como".</p>
      ${chaves(membro)}
      ${sempre(membro)}
    </div>`);
  } else if (ativo && (gestor || souEu) && !ehOTitular) {
    permissoes = secao(souEu ? 'O que você pode nesta obra' : 'O que esta pessoa pode', html`<div class="pilha-p">${oQuePodeEmTexto(membro)}
      ${fechada && titular
    ? html`<div data-obra-fechada>${nota({ tipo: 'info', texto: 'Obra fechada: só leitura. Para mudar o que esta pessoa pode, reabra a obra.' })}</div>`
    : html`<p class="mudo pequeno">Quem liga e desliga o que cada pessoa pode é o titular.</p>`}</div>`);
  }

  const acoes = [];
  if (podeConvidarEste(ctx, membro) && (!membro.rede || situacao === 'convidado')) {
    let rotuloDoConvite = situacao === 'convidado' ? 'Enviar o convite' : 'Enviar um convite pelo WhatsApp';
    if (membro.rede) rotuloDoConvite = 'Simular a resposta do convite';
    acoes.push(botao({ rotulo: rotuloDoConvite, href: `#${rotaDoConvite(obraId, membro.id)}`, icone: 'enviar', largo: true }));
  }
  if (titularDeVerdade(ctx) && ativo && !souEu && !ehOTitular) {
    acoes.push(botao({ rotulo: 'Ver o app como esta pessoa', acao: 'ver-como', icone: 'olho', tipo: 'secundario', largo: true }));
  }
  if (podeAjustar) {
    acoes.push(botao({ rotulo: situacao === 'convidado' ? 'Cancelar o convite' : 'Cortar o acesso', acao: 'cortar', icone: 'cadeado', tipo: 'perigo', largo: true }));
  }

  // Marco 5: na pessoa arquiteto ou engenheiro, o titular manda o estudo da planta (PDF e DXF) para começar o projeto.
  // estadoDoEstudo devolve null para quem não é o titular e em obra sem planta; aí o cartão nem aparece.
  let estudo = null;
  let obraDoEstudo = null;
  if (ativo && (membro.papel === 'arquiteto' || membro.papel === 'engenheiro')) {
    obraDoEstudo = ctx.obra && ctx.obra.id === obraId ? ctx.obra : await dados.ler('obras', obraId);
    if (obraDoEstudo) estudo = await estadoDoEstudo(ctx, obraDoEstudo, (await dados.listar('revisoes', { obra: obraId })).filter(vale));
  }

  ctx.mostrar(html`<div class="pilha pessoas" data-pessoa="${membro.id}" data-situacao="${situacao}">
    ${cartao({ titulo: nome, sub: papelEDisciplinas(membro), selos: [etiquetaDaSituacao(membro), souEu ? etiqueta('você') : '', ...selosDeSimulacao(membro)].filter(Boolean), conteudo: dadosDaPessoa })}
    ${await disciplinas(ctx, membro, podeAjustarAgora)}
    ${permissoes}
    ${acoes.length ? html`<div class="acoes" data-acoes-da-pessoa>${acoes}</div>` : ''}
    ${estudo ? cartaoDoEstudo({ obra: obraDoEstudo, estado: estudo }) : ''}
    ${gestor ? html`<div data-historico-da-pessoa>${secao('Histórico', await historicoDa(ctx, membro))}</div>` : ''}
    ${botao({ rotulo: 'Ver as pessoas da obra', href: `#${rotaDasPessoas(obraId)}`, tipo: 'secundario', largo: true })}
  </div>`);

  ctx.acoes({
    permissao: async (el, evento) => {
      const caixa = evento && evento.target;
      const acao = el.dataset.permissao;
      if (!(caixa instanceof HTMLInputElement) || !acao) return;
      const ligar = caixa.checked;
      if (!(await exigirTitular(ctx))) {
        caixa.checked = !ligar;
        return;
      }
      const nuvem = await mudarNaNuvem(obraId, membro, { permissoes: trocarPermissao(membro.papel, membro.permissoes, acao, ligar) });
      if (!nuvem.ok) {
        caixa.checked = !ligar;
        aviso(nuvem.texto, { tipo: 'erro' });
        return;
      }
      await dados.gravarVarios([
        {
          colecao: 'membros',
          doc: { id: membro.id },
          mudar: (atual) => (atual.obra === obraId && participa(atual) && atual.papel !== 'titular'
            ? { ...atual, permissoes: nuvem.membro ? nuvem.membro.permissoes : trocarPermissao(atual.papel, atual.permissoes, acao, ligar) } : null),
        },
        registroDoHistorico(ctx, `${ligar ? 'ligou' : 'desligou'} "${NOMES_ACOES[acao] || acao}" para ${nome}`, `membros/${membro.id}`),
      ]);
      const juntas = chavesDePermissao(membro.papel, trocarPermissao(membro.papel, membro.permissoes, acao, ligar)).filter((l) => l.vemJuntoCom === acao);
      aviso(ligar
        ? `Ligado para ${nome}.${juntas.length ? ` Vem junto: ${juntas.map((l) => `"${l.nome}"`).join(' e ')}.` : ''}`
        : `Desligado para ${nome}.`, { tipo: 'ok' });
    },
    'salvar-disciplinas': async (form) => {
      const escolhidas = [...form.querySelectorAll('input[name="disciplina"]:checked')].map((c) => c.value);
      const erro = form.querySelector('[data-erro-disciplinas]');
      if (!escolhidas.length) {
        erro.hidden = false;
        return;
      }
      erro.hidden = true;
      if (!(await exigirTitular(ctx))) return;
      const validas = new Set([...form.querySelectorAll('input[name="disciplina"]')].map((c) => c.value));
      let novas = [...new Set(escolhidas.filter((d) => validas.has(d)))];
      const nuvem = await mudarNaNuvem(obraId, membro, { disciplinas: novas });
      if (!nuvem.ok) {
        aviso(nuvem.texto, { tipo: 'erro' });
        return;
      }
      if (nuvem.membro) novas = nuvem.membro.disciplinas;
      await dados.gravarVarios([
        { colecao: 'membros', doc: { id: membro.id }, mudar: (atual) => (participa(atual) ? { ...atual, disciplinas: novas } : null) },
        registroDoHistorico(ctx, `mudou as disciplinas de ${nome} para ${novas.map((d) => rotulo('disciplina', d)).join(', ')}`, `membros/${membro.id}`),
      ]);
      aviso('Disciplinas guardadas.', { tipo: 'ok' });
    },
    'ver-como': async () => {
      if (!titularDeVerdade(ctx)) return;
      const ok = await sessao.verComoPessoa(obraId, membro.id);
      if (!ok) {
        aviso('Essa pessoa não está mais na obra.', { tipo: 'erro' });
        return;
      }
      ctx.ir(`obra-${obraId}`);
    },
    cortar: async () => {
      const convidado = situacao === 'convidado';
      const sim = await confirmar({
        titulo: convidado ? 'Cancelar o convite?' : 'Cortar o acesso?',
        texto: `${nome} deixa de participar da obra e sai das ações e do "ver como". O que já fez continua no histórico, com o nome. ${convidado ? 'O link do convite deixa de valer.' : ''}`.trim(),
        sim: convidado ? 'Cancelar o convite' : 'Cortar o acesso',
        nao: 'Voltar',
        perigo: true,
      });
      if (!sim) return;
      if (!(await exigirTitular(ctx))) return;
      // Na nuvem, quem decide é o servidor: corta lá primeiro; só com a resposta certa grava aqui.
      const nuvem = await cortarNaNuvem(obraId, membro);
      if (!nuvem.ok) {
        aviso(nuvem.texto, { tipo: 'erro' });
        return;
      }
      const agora = tempo.agora();
      // O corte só grava se a pessoa ainda participa (outra aba pode ter cortado antes): conferência na mesma transação.
      const r = await dados.gravarSeConferir(
        { colecao: 'membros', onde: (m) => m.id === membro.id },
        (docs) => docs.some((m) => m.obra === obraId && participa(m) && m.papel !== 'titular'),
        [
          // O celular sai do cadastro (dado pessoal). Ficam o nome, o papel e o identificador do convite: o histórico
          // continua com o nome, e o link antigo mostra que não vale mais.
          { colecao: 'membros', doc: { id: membro.id }, mudar: (atual) => ({ ...atual, situacao: 'removido', removidoEm: agora, celular: '', permissoes: [] }) },
          registroDoHistorico(ctx, convidado ? `cancelou o convite de ${nome}` : `cortou o acesso de ${nome}`, `membros/${membro.id}`),
        ],
      );
      aviso(r.gravou ? (convidado ? 'Convite cancelado.' : `Acesso de ${nome} cortado.`) : 'Esta pessoa já não participava da obra.', { tipo: r.gravou ? 'ok' : 'info' });
    },
  });
  if (estudo) ligarEstudo(ctx, obraDoEstudo, estudo);
  return undefined;
}
