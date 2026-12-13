// Termos de uso: a tela (#termos), o cartão "Antes de usar" da tela inicial (com o link da política de privacidade,
// js/telas/privacidade.js, embaixo dos botões; a tela dos termos também leva esse link) e o link pequeno "Estimativa para estudo ·
// ver termos" que vai perto dos totais (calculadora, orçamento da obra, planta, financiamento e crédito).
// O texto e a versão são de js/nucleo/termos.js; quem oferece o app (razão social, CNPJ e suporte) vem da `empresa`
// de dados/instalacao.json e, vazia, deixa o texto como sempre.
//
// O aceite NUNCA trava nada: o cartão aparece no alto da tela inicial até a pessoa tocar "Entendi e aceito"; calcular,
// criar obra e todo o resto seguem funcionando sem o aceite. Quando a versão dos termos muda, o cartão volta.
//
// Onde o aceite fica: `termosAceitos: { versao, em }` no documento da conta (como o perfil, `contas.perfil`: vai no
// backup com a conta; a coleção `contas` não vai na sincronização, e a nuvem do perfil só aceita os campos dela) e,
// igual, na chave local "goi-termos-aceitos" deste aparelho (o aceite vale também antes de a conta existir e depois de
// trocar de conta no mesmo aparelho). Vale qualquer um dos dois com a versão de agora.
// Em "ver como" o cartão não aparece e nada é gravado (quem age é outra pessoa).
// Interruptor dos testes (window.GOI_INICIO_DO_APP, como as outras novidades da primeira tela): com o global, o cartão
// só aparece com `termos: true` (os testes de antes continuam vendo a tela inicial de antes; testes/e2e/ajuda.cjs).

import * as dados from '../dados.js';
import * as sessao from '../sessao.js';
import * as tempo from '../tempo.js';
import { html, botao, aviso, data } from '../ui.js';
import { novidadeLigada } from './pergunta-rapida.js';
import { lerInstalacao } from '../instalacao.js';
import { linkDaPolitica } from './privacidade.js';
import {
  VERSAO_DOS_TERMOS, ROTA_DOS_TERMOS, TEXTOS_DOS_TERMOS, secoesDosTermos, dataDaVersao, aceitouAVersao, lerAceite, novoAceite,
} from '../nucleo/termos.js';

/** A chave local do aceite neste aparelho (sem o prefixo "goi-", que js/dados.js põe). */
export const CHAVE_DO_ACEITE = 'termos-aceitos';

/** O aceite que vale para a conta (ou só o deste aparelho, sem conta): `{ versao, em }` ou null. */
export function aceiteGuardado(conta) {
  const daConta = lerAceite(conta && conta.termosAceitos);
  const doAparelho = lerAceite(dados.local.ler(CHAVE_DO_ACEITE));
  if (daConta && daConta.versao === VERSAO_DOS_TERMOS) return daConta;
  if (doAparelho && doAparelho.versao === VERSAO_DOS_TERMOS) return doAparelho;
  return daConta || doAparelho;
}

/** A pessoa já aceitou a versão de agora (na conta ou neste aparelho)? */
export function termosAceitos(conta) {
  return aceitouAVersao(conta && conta.termosAceitos, dados.local.ler(CHAVE_DO_ACEITE));
}

/**
 * Guarda o aceite da versão de agora neste aparelho e na conta que entrou (fora do "ver como"). Nunca falha: erro ao
 * gravar na conta vira aviso no console (o aceite do aparelho já vale).
 * @returns {Promise<{versao: string, em: string}|null>} o aceite gravado, ou null em "ver como"
 */
export async function aceitarTermos() {
  if (sessao.emVerComo()) return null;
  const aceite = novoAceite(tempo.agora());
  dados.local.gravar(CHAVE_DO_ACEITE, aceite);
  const id = sessao.contaAtivaId();
  if (id) {
    try {
      await dados.alterar('contas', id, { termosAceitos: aceite });
    } catch (erro) {
      console.warn('O aceite dos termos não foi para a conta agora:', erro && erro.message ? erro.message : erro);
    }
  }
  return aceite;
}

/**
 * O cartão "Antes de usar" do alto da tela inicial, enquanto a pessoa não aceitou a versão de agora. '' quando já
 * aceitou, em "ver como" ou com o interruptor dos testes sem `termos: true`. A ação 'termos-aceitar' vem de
 * acoesDoCartao.
 * @param {{conta?: object|null, verComo?: boolean}} ctx
 */
export function cartaoDosTermos(ctx) {
  if (!novidadeLigada('termos') || (ctx && ctx.verComo) || sessao.emVerComo()) return '';
  if (termosAceitos(ctx ? ctx.conta : null)) return '';
  return html`<section class="termos-cartao" data-termos-cartao aria-label="${TEXTOS_DOS_TERMOS.titulo}">
    <p class="termos-cartao-texto">${TEXTOS_DOS_TERMOS.cartao}</p>
    <div class="termos-cartao-botoes">
      ${botao({ rotulo: TEXTOS_DOS_TERMOS.ler, href: `#${ROTA_DOS_TERMOS}`, tipo: 'texto', dados: { 'termos-ler': '' } })}
      ${botao({ rotulo: TEXTOS_DOS_TERMOS.aceitar, acao: 'termos-aceitar', tipo: 'secundario', icone: 'certo' })}
    </div>
    ${linkDaPolitica()}
  </section>`;
}

/** A ação do cartão: guarda o aceite e tira o cartão da tela, sem redesenhar o resto. */
export function acoesDoCartao(ctx) {
  return {
    'termos-aceitar': async () => {
      await aceitarTermos();
      const cartao = ctx.raiz.querySelector('[data-termos-cartao]');
      if (cartao) cartao.remove();
      aviso(TEXTOS_DOS_TERMOS.aceitou, { tipo: 'ok' });
    },
  };
}

/** O link pequeno, numa linha, perto dos totais: "Estimativa para estudo · ver termos". */
export function linkDosTermos() {
  return html`<p class="termos-link" data-link-dos-termos><a href="#${ROTA_DOS_TERMOS}">${TEXTOS_DOS_TERMOS.link}</a></p>`;
}

async function renderTermos(ctx) {
  const conta = ctx.conta || null;
  // Quem oferece o app (dados/instalacao.json, empresa): vazia, o texto de sempre. Não muda a versão nem o aceite.
  const instalacao = await lerInstalacao().catch(() => null);
  const secoes = secoesDosTermos(instalacao ? instalacao.empresa : null);
  const aceite = aceiteGuardado(conta);
  const aceitou = termosAceitos(conta);
  const rodape = () => (aceitou || ctx.verComo
    ? html`<p class="mudo pequeno" data-termos-aceitos>${aceite && aceite.versao === VERSAO_DOS_TERMOS ? `Você aceitou esta versão em ${data(aceite.em)}.` : ''}</p>`
    : html`<div class="termos-aceitar" data-termos-aceitar>
        ${botao({ rotulo: TEXTOS_DOS_TERMOS.aceitar, acao: 'termos-aceitar-tela', icone: 'certo', largo: true })}
        <p class="mudo pequeno">Aceitar não trava nada: o app continua igual.</p>
      </div>`);
  ctx.mostrar(html`<article class="pilha termos" data-termos data-versao="${VERSAO_DOS_TERMOS}">
    <header class="termos-topo">
      <p class="termos-versao" data-termos-versao>Versão de ${dataDaVersao()}</p>
      <p>${TEXTOS_DOS_TERMOS.abertura}</p>
    </header>
    ${secoes.map((s, i) => html`<section class="termos-secao" data-termos-secao="${s.id}" aria-labelledby="termos-${s.id}">
      <h2 id="termos-${s.id}">${i + 1}. ${s.titulo}</h2>
      ${s.paragrafos.map((p) => html`<p>${p}</p>`)}
      ${s.link ? html`<p class="termos-suporte"><a href="${s.link.href}" target="_blank" rel="noopener noreferrer" data-termos-suporte>${s.link.rotulo}</a></p>` : ''}
    </section>`)}
    ${linkDaPolitica()}
    <div data-termos-rodape>${rodape()}</div>
  </article>`);
  ctx.acoes({
    'termos-aceitar-tela': async () => {
      const novo = await aceitarTermos();
      const lugar = ctx.raiz.querySelector('[data-termos-rodape]');
      if (lugar && novo) lugar.innerHTML = html`<p class="mudo pequeno" data-termos-aceitos>Você aceitou esta versão em ${data(novo.em)}.</p>`.toString();
      aviso(TEXTOS_DOS_TERMOS.aceitou, { tipo: 'ok' });
    },
  });
}

export const rotas = [
  // Pública: dá para ler os termos antes de criar a conta (e de dentro do link com IA, sem nada de fora).
  { padrao: /^termos$/, titulo: TEXTOS_DOS_TERMOS.titulo, simulado: false, exemplo: false, publica: true, render: renderTermos },
];
