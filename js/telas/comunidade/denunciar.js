// Comunidade: denunciar (`comunidade-denunciar-<alvo>-<id>`; desenho, seções 3.13 e 5.6) e a pergunta "Bloquear
// {apelido}?". Alvo: publicação, comentário, perfil, conversa ou uma mensagem (pelo menu da mensagem). Uma tela só, de
// cima para baixo: 1) "O que está errado?" (uma escolha; a lista muda pelo alvo; cada motivo com um desenho pequeno, os
// mesmos das diretrizes e da conferência de foto); 2) "Quer contar mais?" (até 500, pode ficar vazio); 3) em conversa
// ou mensagem, "Mandar as últimas mensagens desta conversa para a equipe olhar?" (Sim / Não; começa em Não: só com Sim
// a equipe lê, contando as apagadas para os dois há pouco); 4) "Bloquear também"; 5) "Denúncia enviada. A equipe olha e
// te avisa o que decidiu." e "Quem você denunciou não fica sabendo que foi você."
// Bloquear é silencioso: a outra pessoa não é avisada. A lista e o "Desbloquear" ficam em `comunidade-bloqueados`.

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import { ALVOS, motivosDoAlvo } from '../../nucleo/comunidade-moderacao.js';
import { campoComVoz } from '../voz.js';
import { t, temTexto } from './textos.js';
import { desenhoDaDiretriz, desenhoDaConferencia } from './desenhos-das-diretrizes.js';
import { abrirComGuarda, fraseDoErro, voltarNoEspaco, PRINCIPAL } from './casca.js';
import { FORMATO_DO_ID_NA_ROTA } from './cartao.js';
import { estadoVazio } from './conversas.js';

const { html } = ui;

/** O desenho pequeno de cada motivo (das diretrizes e da conferência de foto; os que não têm, um ícone do app). */
const DESENHO_DO_MOTIVO = Object.freeze({
  'endereco-placa-menor': () => desenhoDaDiretriz('endereco'),
  golpe: () => ui.icone('cedula'),
  'violencia-nudez-odio': () => desenhoDaDiretriz('respeito'),
  'ameaca-assedio': () => ui.icone('alerta'),
  'menor-de-idade': () => desenhoDaDiretriz('menor'),
  'perfil-falso': () => desenhoDaConferencia('documento'),
  'venda-insistente': () => desenhoDaDiretriz('propaganda'),
  'foto-sem-permissao': () => ui.icone('camera'),
  'zomba-de-pessoa': () => ui.icone('balao'),
  'julga-preco': () => desenhoDaDiretriz('preco'),
  'gambiarra-perigosa': () => desenhoDaDiretriz('gambiarra'),
  'copia-de-terceiros': () => ui.icone('copiar'),
  outro: () => ui.icone('balaoPergunta'),
});

function desenhoDoMotivo(id) {
  const f = DESENHO_DO_MOTIVO[id];
  if (!f) return ui.icone('alerta');
  try {
    return f();
  } catch {
    return ui.icone('alerta');
  }
}

/** Alvos em que a denúncia pode levar as últimas mensagens. */
const DE_CONVERSA = new Set(['conversa', 'mensagem']);

// ───────────────────────── bloquear ─────────────────────────

/**
 * "Bloquear {apelido}?": o que acontece em 3 linhas e o botão. Silencioso: a outra pessoa não é avisada.
 * @param {{id: string, apelido?: string}} perfil
 * @returns {Promise<boolean>} true quando bloqueou
 */
export async function perguntarBloqueio(perfil) {
  if (!perfil || typeof perfil.id !== 'string') return false;
  const apelido = perfil.apelido || t('conversa.outraPessoa');
  const f = ui.folha({
    titulo: t('bloquear.titulo', { apelido }),
    conteudo: html`<div class="pilha" data-esp-bloquear="${perfil.id}">
      <ul class="esp-bloquear-linhas" role="list">
        <li>${ui.icone('olho')}<span>${t('bloquear.linha1')}</span></li>
        <li>${ui.icone('balao')}<span>${t('bloquear.linha2')}</span></li>
        <li>${ui.icone('pessoa')}<span>${t('bloquear.linha3', { apelido })}</span></li>
      </ul>
      <div class="folha-acoes">
        ${ui.botao({ rotulo: t('bloquear.sim'), acao: 'sim', icone: 'cadeado', tipo: 'perigo', largo: true })}
        ${ui.botao({ rotulo: t('comum.cancelar'), acao: 'nao', tipo: 'secundario', largo: true })}
      </div>
    </div>`,
    acoes: {
      sim: () => f.fechar(true),
      nao: () => f.fechar(false),
    },
  });
  if ((await f.fechada) !== true) return false;
  try {
    await porta.bloquear(perfil.id);
  } catch (erro) {
    ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    return false;
  }
  ui.aviso(t('bloquear.feito'), { tipo: 'ok' });
  return true;
}

// ───────────────────────── denunciar ─────────────────────────

function formularioHtml(alvo, motivos) {
  const deConversa = DE_CONVERSA.has(alvo);
  return html`<form class="pilha esp-denuncia" data-acao="denunciar-enviar" novalidate data-esp-denuncia>
    <fieldset class="esp-escolha esp-motivos" data-esp-motivos aria-describedby="esp-denuncia-erro">
      <legend class="esp-sub">${t('denunciar.titulo')}</legend>
      ${motivos.map((m) => html`<label class="esp-motivo" data-esp-motivo="${m}">
        <input type="radio" name="motivo" value="${m}">
        <span class="esp-motivo-desenho" aria-hidden="true">${desenhoDoMotivo(m)}</span>
        <span class="esp-motivo-texto">${t(`denunciar.motivo.${m}`)}</span>
      </label>`)}
    </fieldset>
    <p class="campo-erro" id="esp-denuncia-erro" data-esp-denuncia-erro role="alert" hidden></p>
    ${campoComVoz({ rotulo: t('denunciar.contar'), nome: 'texto', tipo: 'textarea', linhas: 3, maximo: TAMANHOS.denuncia, dica: t('denunciar.contarDica') })}
    ${deConversa ? html`<fieldset class="esp-escolha esp-sim-nao" data-esp-mandar-mensagens>
      <legend class="campo-rotulo">${t('denunciar.mensagens')}</legend>
      <p class="mudo pequeno">${t('denunciar.mensagensLinha')}</p>
      <div class="esp-sim-nao-opcoes">
        <label class="campo campo-marca esp-radio"><input type="radio" name="mensagens" value="sim"><span>${t('comum.sim')}</span></label>
        <label class="campo campo-marca esp-radio"><input type="radio" name="mensagens" value="nao" checked><span>${t('comum.nao')}</span></label>
      </div>
    </fieldset>` : ''}
    <div class="esp-chave-bloco" data-esp-bloquear-junto>
      ${ui.campo({ rotulo: t('denunciar.bloquearJunto'), nome: 'bloquear', tipo: 'checkbox' })}
      <p class="mudo pequeno">${t('denunciar.bloquearLinha')}</p>
    </div>
    <p class="esp-denuncia-anonimo">${ui.icone('cadeado')}<span>${t('denunciar.anonimo')}</span></p>
    ${ui.botao({ rotulo: t('denunciar.enviar'), envia: true, largo: true, icone: 'alerta', dados: PRINCIPAL })}
  </form>`;
}

/**
 * A tela `comunidade-denunciar-<alvo>-<id>`.
 * @param {object} ctx
 * @param {string} alvo publicacao | comentario | perfil | conversa | mensagem
 * @param {string} id
 */
export async function telaDenunciar(ctx, alvo, id) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const motivos = ALVOS.includes(alvo) ? motivosDoAlvo(alvo).filter((m) => temTexto(`denunciar.motivo.${m}`)) : [];
  if (!motivos.length || typeof id !== 'string' || !FORMATO_DO_ID_NA_ROTA.test(id)) {
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="denunciar">
      ${estadoVazio({ icone: 'apito', titulo: t('erro.nao-encontrado'), marca: 'denunciar-sem-alvo', acoes: [ui.botao({ rotulo: t('comum.voltar'), acao: 'denunciar-voltar', icone: 'voltar', tipo: 'secundario', largo: true })] })}
    </section>`);
    ctx.acoes({ 'denunciar-voltar': () => voltarNoEspaco() });
    return;
  }

  g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="denunciar" data-esp-alvo="${alvo}" data-esp-alvo-id="${id}">
    ${formularioHtml(alvo, motivos)}
  </section>`);

  function feito({ bloqueou }) {
    g.mostrar(html`<section class="esp-tela pilha" data-esp-tela="denunciar" data-esp-denuncia-feita>
      <div class="esp-estado" data-esp-vazio="denuncia-enviada" role="status">
        <span class="esp-estado-desenho azulejo g-comunidade" aria-hidden="true">${ui.icone('certo')}</span>
        <h2 class="esp-estado-titulo" tabindex="-1" data-esp-denuncia-titulo>${t('denunciar.enviada')}</h2>
        <p>${t('denunciar.anonimo')}</p>
        ${bloqueou ? html`<p class="mudo">${t('bloquear.feito')}</p>` : ''}
        ${porta.emDemonstracao() ? html`<p class="mudo pequeno" data-esp-demo-denuncia>${ui.selo('exemplo', t('comum.exemplo'))} ${t('demo.denuncia')}</p>` : ''}
        <div class="esp-estado-acoes pilha">
          ${ui.botao({ rotulo: t('comum.voltar'), acao: 'denunciar-voltar', icone: 'voltar', largo: true, dados: PRINCIPAL })}
          ${ui.botao({ rotulo: t('eu.denuncias'), href: '#comunidade-denuncias', tipo: 'texto', largo: true })}
        </div>
      </div>
    </section>`);
    const titulo = ctx.raiz.querySelector('[data-esp-denuncia-titulo]');
    if (titulo) ui.focar(titulo);
  }

  ctx.acoes({
    'denunciar-voltar': () => {
      // Denunciou e bloqueou: a tela de antes (o perfil, a conversa) já não existe para mim; vai para o início.
      if (ctx.raiz.querySelector('[data-esp-denuncia-feita][data-esp-bloqueou]')) ctx.ir('comunidade');
      else voltarNoEspaco();
    },
    'denunciar-enviar': async (form, evento, valores) => {
      const erroEl = form.querySelector('[data-esp-denuncia-erro]');
      const dizer = (frase) => {
        erroEl.textContent = frase || '';
        erroEl.hidden = !frase;
      };
      const motivo = valores && typeof valores.motivo === 'string' ? valores.motivo : '';
      if (!motivos.includes(motivo)) {
        dizer(t('denunciar.escolha'));
        const primeiro = form.querySelector('input[name="motivo"]');
        if (primeiro) primeiro.focus();
        return;
      }
      const texto = String((valores && valores.texto) || '').trim();
      if ([...texto].length > TAMANHOS.denuncia) {
        dizer(t('erro.campo-invalido'));
        return;
      }
      dizer('');
      const bloquear = valores.bloquear === true;
      try {
        await porta.denunciar({
          alvo: { tipo: alvo, id },
          motivo,
          ...(texto ? { texto } : {}),
          mandarMensagens: DE_CONVERSA.has(alvo) && valores.mensagens === 'sim',
          bloquear,
        });
      } catch (erro) {
        dizer(fraseDoErro(erro));
        return;
      }
      feito({ bloqueou: bloquear });
      if (bloquear) {
        const sec = ctx.raiz.querySelector('[data-esp-denuncia-feita]');
        if (sec) sec.dataset.espBloqueou = 'sim';
      }
    },
  });
}
