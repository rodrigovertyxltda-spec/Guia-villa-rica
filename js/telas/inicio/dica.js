// "Dica do dia" na tela inicial com obra (pedido do dono, 12/12/2026: a pessoa gosta de voltar; nada de pressa falsa).
// O texto vem do banco de respostas que o app já tem (dados/ajuda.json, o mesmo do assistente de dúvidas): o título do
// assunto e a primeira frase da resposta do próprio app. Nenhuma frase nova de técnica, de lei ou de imposto.
// - Um assunto por dia, em rodízio, da lista abaixo (os que servem a quem tem obra), pela fase da obra (revisão 3,
//   achado 9): em 0%, os da primeira semana (medir e marcar, pedir o material, organizar a equipe); depois, os do meio
//   e os do fim (o campo `fases` de cada assunto em dados/ajuda.json). O texto é a frase da resposta que acrescenta ao
//   título (não a que só repete o que ele é).
// - "Agora não" esconde até o dia seguinte (chave local "goi-dica-dispensada" com o dia).
// - "Saber mais" abre o assunto no assistente (#assistente-<chave>).

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as ajuda from '../../nucleo/ajuda.js';
import { html, icone, botao, familiaDoIcone } from '../../ui.js';

const CHAVE = 'dica-dispensada';
const ARQUIVO = new URL('../../../dados/ajuda.json', import.meta.url).href;

/** Os assuntos que viram dica, na ordem do rodízio (chaves de dados/ajuda.json). */
export const ASSUNTOS_DA_DICA = Object.freeze([
  'fotos', 'medir-trena', 'compras', 'equipe', 'medir-parede', 'fechamento', 'medir-piso', 'orcamento-previo', 'so-o-profissional', 'material-do-mes',
  'medir-terreno',
]);

let banco = null;

function lerBanco() {
  if (!banco) {
    banco = fetch(ARQUIVO)
      .then((r) => {
        if (!r.ok) throw new Error('sem o banco de respostas');
        return r.json();
      })
      .then((json) => ajuda.prepararBanco(json))
      .catch((erro) => {
        banco = null;
        throw erro;
      });
  }
  return banco;
}

/** O número do dia (dias desde 1970), para o rodízio. */
function numeroDoDia(dia) {
  const [a, m, d] = String(dia).split('-').map(Number);
  return Math.floor(Date.UTC(a, (m || 1) - 1, d || 1) / 86400000);
}

/** A primeira frase de um texto (até o primeiro ponto final seguido de espaço). */
export function primeiraFrase(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return m ? m[1] : t;
}

/** As frases de um texto, na ordem. */
function frasesDe(texto) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  return (t.match(/[^.!?]+[.!?]+(?=\s|$)/g) || [t]).map((f) => f.trim()).filter(Boolean);
}

const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * O texto da dica: a primeira frase da resposta que acrescenta alguma coisa ao título (revisão 3, achado 9). A frase
 * que só diz o que o título é ("Material do mês é o pacote…") fica de fora quando há outra depois.
 */
export function textoDaDica(titulo, resposta) {
  const frases = frasesDe(resposta);
  const inteiro = semAcento(titulo).replace(/[?!.:]+$/, '').trim();
  const nome = inteiro.split(/\s+(?:e|de|da|do)\s+/)[0].trim();
  const repete = (f) => {
    const s = semAcento(f);
    return [inteiro, nome].some((n) => Boolean(n) && (s.startsWith(`${n} e `) || s.startsWith(`${n} sao `))) || s === inteiro;
  };
  return frases.find((f) => !repete(f)) || frases[0] || '';
}

/**
 * A fase da obra para a dica: 'comeco' com o andamento em 0% (a primeira semana: medir e marcar, pedir o material,
 * organizar a equipe), 'meio' até 60% e 'fim' depois. Sem o andamento, null (o rodízio de todos os assuntos).
 */
export function faseDaObra(percentual) {
  if (percentual === null || percentual === undefined || !Number.isFinite(Number(percentual))) return null;
  const p = Number(percentual);
  if (p <= 0) return 'comeco';
  return p < 60 ? 'meio' : 'fim';
}

/**
 * A dica de um dia: { chave, titulo, texto } ou null. Com a fase, só os assuntos marcados para ela (o campo `fases` de
 * dados/ajuda.json); sem assunto da fase, o rodízio de todos.
 */
export function dicaDe(dia, b, fase = null) {
  const lista = ASSUNTOS_DA_DICA.map((c) => ajuda.ajudaDe(c, b)).filter(Boolean);
  const daFase = fase ? lista.filter((a) => Array.isArray(a.fases) && a.fases.includes(fase)) : [];
  const escolhidos = daFase.length ? daFase : lista;
  if (!escolhidos.length) return null;
  const a = escolhidos[((numeroDoDia(dia) % escolhidos.length) + escolhidos.length) % escolhidos.length];
  return { chave: a.chave, titulo: a.titulo, texto: textoDaDica(a.titulo, a.resposta) };
}

/** O cartão da dica de hoje ('' quando a pessoa dispensou hoje ou o banco não veio). fase: faseDaObra(percentual). */
export async function dicaDoDia(fase = null) {
  const hoje = tempo.diaLocal();
  if (dados.local.ler(CHAVE) === hoje) return '';
  let d = null;
  try {
    d = dicaDe(hoje, await lerBanco(), fase);
  } catch {
    return '';
  }
  if (!d) return '';
  return html`<section class="dica-do-dia" data-dica-do-dia="${d.chave}" aria-label="Dica do dia">
    <span class="azulejo g-${familiaDoIcone('lampada')} dica-do-dia-icone">${icone('lampada')}</span>
    <div class="dica-do-dia-corpo">
      <p class="dica-do-dia-rotulo">Dica do dia</p>
      <h2 class="dica-do-dia-titulo">${d.titulo}</h2>
      <p class="dica-do-dia-texto">${d.texto}</p>
      <div class="dica-do-dia-acoes">
        ${botao({ rotulo: 'Saber mais', href: `#assistente-${d.chave}`, tipo: 'secundario' })}
        ${botao({ rotulo: 'Agora não', acao: 'dica-agora-nao', tipo: 'texto' })}
      </div>
    </div>
  </section>`;
}

/** As ações do cartão (a tela inicial junta às dela). */
export function acoesDaDica(ctx) {
  return {
    'dica-agora-nao': () => {
      dados.local.gravar(CHAVE, tempo.diaLocal());
      const el = ctx.raiz.querySelector('[data-dica-do-dia]');
      if (el) el.remove();
    },
  };
}
