// Modo livre (seção 5.1): obra de um tipo sem modelo pronto, montada pelos serviços que a pessoa escolhe,
// com a medida de cada um. Custa o mesmo que a estimativa e passa pela mesma porta das ações com custo
// (permissoes.fazerComCusto('estimativa')): sem Tijolos do app a obra não nasce e a folha de trava abre.
// A obra nasce como a da frase: locais, etapas, lista, cronograma e a R00, tudo "estimado".

import * as bases from '../../bases.js';
import * as obras from '../../obras.js';
import * as precos from '../../servicos/precos.js';
import * as tempo from '../../tempo.js';
import * as perfil from '../../perfil.js';
import { servicosDoModoLivre, AVISO_ESTRUTURAL } from '../../nucleo/estimador.js';
import { lerQuantidade, formatarQuantidade } from '../../nucleo/dinheiro.js';
import { PADROES, ROTULOS } from '../../nucleo/modelo.js';
import { faixaDosServicos } from '../../nucleo/calculadora.js';
import { html, cru, botao, campo, cartao, nota, linhaValor, etiqueta, aviso, tijolosComIcone, dinheiro, selo, seloReferencia } from '../../ui.js';

// A obra é gravada por obras.criarObraLivre (js/obras.js), o mesmo caminho de obras.criarObra.
// Cidade, UF e em nome de quem saem as notas não entram aqui: o app pergunta na primeira compra (Comprei) ou em Notas
// (conferência da junção A1, 07/12/2026).
const { MAXIMO_DE_SERVICOS } = obras;

/**
 * Modo servidor sem a conta da nuvem (ctx.tijolosSemConta, de permissoes.linhaDosTijolosSemConta): no lugar do custo e
 * do saldo deste aparelho, que não valem lá, uma linha só ("A primeira obra não gasta Tijolos do app." ou "Entre para
 * usar os Tijolos do app."). A folha de entrar abre sozinha ao criar, quando precisa.
 * @param {string} texto
 */
export function notaDosTijolosSemConta(texto) {
  return html`<div data-tijolos-sem-conta>${nota({ tipo: 'info', texto })}</div>`;
}

// ───────────────────────── tela ─────────────────────────

// Ver quanto fica é de graça, como na calculadora (achado da conferência da junção A2, 07/12/2026): a faixa dos
// serviços aparece ao vivo, antes de "Criar obra"; os Tijolos do app só saem ao criar a obra.
const TEXTO_SEM_FAIXA = 'Escolha o serviço e ponha a medida para ver quanto fica.';
const TEXTO_FAIXA_DE_GRACA = 'Ver quanto fica é de graça. Os Tijolos do app só saem ao criar a obra.';

/** A faixa dos serviços escolhidos (o mesmo contexto de preço de obras.criarObraLivre). Não grava nada. */
async function faixaDaTela(r) {
  const linhas = r.linhas
    .filter((l) => l.servico)
    .map((l) => ({ servico: l.servico, medida: lerQuantidade(l.medida) }))
    .filter((l) => l.medida > 0);
  if (!linhas.length) return { ok: false, motivo: 'faltou' };
  const [composicoes, mes, tabela] = await Promise.all([bases.composicoes(), precos.mesAtual(), precos.tabelaInteira()]);
  const contexto = await bases.contextoDaObra({ padrao: r.padrao, tabelaPrecos: { regiao: tabela.regiao, mes } });
  return faixaDosServicos(linhas, { composicoes, contexto, padrao: r.padrao, hoje: tempo.diaLocal(), agora: tempo.agora() });
}

/** O cartão da faixa: "Fica entre R$ X e R$ Y" e a parte da mão de obra (texto como texto). */
function htmlDaFaixa(f) {
  if (!f || !f.ok) {
    const texto = f && f.motivo === 'sem-preco' ? 'Sem preço de referência para esses serviços agora.' : TEXTO_SEM_FAIXA;
    return html`<p class="calc-linha" data-livre-sem-faixa>${texto}</p>`;
  }
  return html`<p class="calc-faixa" data-livre-faixa-valor><span class="calc-fica">Fica entre </span><strong class="v" data-livre-minimo="${f.faixa.minimo}">${dinheiro(f.faixa.minimo)}</strong> e <strong class="v" data-livre-maximo="${f.faixa.maximo}">${dinheiro(f.faixa.maximo)}</strong></p>
    ${f.maoDeObra ? html`<p class="calc-parte" data-livre-mao-de-obra>Só a mão de obra: entre <strong>${dinheiro(f.maoDeObra.minimo)}</strong> e <strong>${dinheiro(f.maoDeObra.maximo)}</strong></p>` : ''}
    <p class="calc-linha" data-livre-linha>${f.linha} ${selo('exemplo', 'preço de exemplo')}</p>
    <p class="calc-linha" data-livre-de-graca>${TEXTO_FAIXA_DE_GRACA}</p>`;
}

// O que a pessoa já escolheu, enquanto o app está aberto (some ao criar a obra ou ao trocar de conta).
let rascunho = null;

function rascunhoDaConta(contaId) {
  if (!rascunho || rascunho.conta !== contaId) {
    rascunho = { conta: contaId, linhas: [{ servico: '', medida: '', local: '' }], nome: '', padrao: 'medio' };
  }
  return rascunho;
}

/**
 * O serviço e a medida ditos na barra ("contrapiso de 30 m²", lerServicoDaFrase) já marcados na tela "Por serviços"
 * (conferência da junção A1, 07/12/2026). Sem a medida, o campo fica vazio e a tela põe o foco nele.
 * @param {string|null} contaId
 * @param {{codigo: string, medida: number|null, local?: string}} servico
 */
export function prepararObraLivre(contaId, servico) {
  if (!servico || typeof servico.codigo !== 'string' || !servico.codigo) return;
  const medida = Number(servico.medida) > 0 ? String(servico.medida).replace('.', ',').slice(0, 12) : '';
  rascunho = null;
  const r = rascunhoDaConta(contaId);
  r.linhas = [{ servico: servico.codigo, medida, local: String(servico.local || '').slice(0, 60) }];
}

/** Lê o formulário para o rascunho (antes de redesenhar a tela). */
function lerFormulario(form, r) {
  const valores = Object.fromEntries(new FormData(form).entries());
  r.linhas = r.linhas.map((_, i) => ({
    servico: String(valores[`servico-${i}`] ?? ''),
    medida: String(valores[`medida-${i}`] ?? '').slice(0, 12),
    local: String(valores[`local-${i}`] ?? '').slice(0, 60),
  }));
  r.nome = String(valores.nome ?? '').slice(0, 80);
  r.padrao = PADROES.includes(valores.padrao) ? valores.padrao : 'medio';
  return r;
}

export async function renderNovaObraLivre(ctx) {
  const composicoes = await bases.composicoes();
  const servicos = servicosDoModoLivre(composicoes);
  const porCodigo = new Map(servicos.map((s) => [s.codigo, s]));
  const r = rascunhoDaConta(ctx.conta?.id || null);
  const frase = obras.rascunho()?.frase || '';
  const custo = ctx.permissao('estimativa');
  const temEstrutural = r.linhas.some((l) => porCodigo.get(l.servico)?.estrutural);
  // A faixa é do preço de referência (como a calculadora da primeira tela): nada da obra de ninguém entra nela.
  const faixa = await faixaDaTela(r);

  const linhaDoServico = (l, i) => {
    const s = porCodigo.get(l.servico);
    return html`<fieldset class="cartao pilha-p obra-livre-linha" data-linha="${i}">
      <legend class="forte">Serviço ${i + 1}${s && s.estrutural ? html` ${etiqueta('estrutura', 'alerta')}` : ''}</legend>
      <div class="campo">
        <label class="campo-rotulo" for="servico-${i}">Serviço</label>
        <select class="entrada" id="servico-${i}" name="servico-${i}" data-mudou="servico">
          <option value="">Escolha o serviço</option>
          ${servicos.map((x) => html`<option value="${x.codigo}"${x.codigo === l.servico ? cru(' selected') : ''}>${x.nome} (${x.unidade})</option>`)}
        </select>
      </div>
      ${campo({ rotulo: s ? `Medida (${s.unidade})` : 'Medida', nome: `medida-${i}`, valor: l.medida, modo: 'decimal', maximo: 12, dica: s ? `Informe a ${s.oQueMedir || 'medida'}.` : 'Escolha o serviço para ver o que medir.' })}
      ${campo({ rotulo: 'Onde (opcional)', nome: `local-${i}`, valor: l.local, maximo: 60, exemplo: 'Toda a obra', dica: 'Um nome de local: "Varanda", "Lado da frente". Vazio vale para a obra toda.' })}
      ${r.linhas.length > 1 ? botao({ rotulo: 'Tirar este serviço', acao: 'tirar-servico', tipo: 'texto', icone: 'fechar', dados: { i } }) : ''}
    </fieldset>`;
  };

  ctx.mostrar(html`
    ${frase ? html`<section class="cartao frase-lida">
      <p class="rotulo">Você escreveu</p>
      <p class="frase-texto" data-frase>${frase}</p>
    </section>` : ''}
    <p class="mudo">Escolha os serviços da obra e informe a medida de cada um. O app monta os locais, as etapas, a lista de material, o cronograma e o custo em faixa.</p>
    <form class="pilha" data-acao="criar-livre" data-modo-livre novalidate>
      <div class="pilha" data-servicos-escolhidos="${r.linhas.length}">${r.linhas.map(linhaDoServico)}</div>
      ${r.linhas.length < MAXIMO_DE_SERVICOS ? botao({ rotulo: 'Adicionar outro serviço', acao: 'mais-servico', tipo: 'secundario', icone: 'mais', largo: true }) : ''}
      <section class="cartao pilha-p" data-livre-faixa aria-live="polite">${htmlDaFaixa(faixa)}</section>
      ${temEstrutural ? nota({ tipo: 'alerta', titulo: 'Estrutura:', texto: `${AVISO_ESTRUTURAL}. O app dá só quantidade global.` }) : ''}
      ${campo({ rotulo: 'Nome da obra', nome: 'nome', valor: r.nome, exemplo: 'Obra montada por serviços', maximo: 80 })}
      ${campo({ rotulo: 'Padrão de acabamento', nome: 'padrao', tipo: 'select', valor: r.padrao, opcoes: PADROES.map((p) => ({ valor: p, rotulo: ROTULOS.padrao?.[p] || p })) })}
      ${ctx.tijolosSemConta ? notaDosTijolosSemConta(ctx.tijolosSemConta) : html`${cartao({
        conteudo: html`
          ${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
          ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
      })}
      ${custo.ok ? '' : nota({ tipo: 'alerta', texto: html`${custo.texto} <a href="#tijolos-comprar">Comprar Tijolos do app</a>` })}`}
      ${nota({ tipo: 'info', texto: html`Estimativa não é projeto: tudo nasce "estimado" e dá para mudar depois. ${seloReferencia()}` })}
      ${botao({ rotulo: 'Criar obra', envia: true, icone: 'certo', largo: true })}
    </form>
    ${botao({ rotulo: 'Voltar para a frase', href: '#nova-obra', tipo: 'texto', icone: 'voltar' })}`);

  const form = () => ctx.raiz.querySelector('form[data-modo-livre]');
  // A faixa ao vivo: cada número digitado refaz a conta (a última resposta vale; uma conta antiga não passa por cima).
  let vezDaFaixa = 0;
  const refazerFaixa = async () => {
    const f = form();
    const caixa = ctx.raiz.querySelector('[data-livre-faixa]');
    if (!f || !caixa) return;
    lerFormulario(f, r);
    vezDaFaixa += 1;
    const minha = vezDaFaixa;
    const nova = await faixaDaTela(r);
    if (minha !== vezDaFaixa || !caixa.isConnected) return;
    caixa.innerHTML = htmlDaFaixa(nova).toString();
  };
  const formulario = form();
  if (formulario) {
    formulario.addEventListener('input', (evento) => {
      const alvo = evento.target;
      if (alvo instanceof HTMLInputElement && /^medida-\d+$/.test(alvo.name)) refazerFaixa();
    });
    formulario.addEventListener('change', (evento) => {
      if (evento.target instanceof HTMLSelectElement && evento.target.name === 'padrao') refazerFaixa();
    });
  }
  ctx.acoes({
    servico: () => {
      lerFormulario(form(), r);
      ctx.atualizar();
    },
    'mais-servico': () => {
      lerFormulario(form(), r);
      if (r.linhas.length < MAXIMO_DE_SERVICOS) r.linhas.push({ servico: '', medida: '', local: '' });
      ctx.atualizar();
    },
    'tirar-servico': (el) => {
      lerFormulario(form(), r);
      const i = Number(el.dataset.i);
      if (r.linhas.length > 1 && Number.isInteger(i)) r.linhas.splice(i, 1);
      ctx.atualizar();
    },
    'criar-livre': async (f) => {
      lerFormulario(f, r);
      const escolhidas = r.linhas.filter((l) => l.servico);
      if (!escolhidas.length) {
        aviso('Escolha pelo menos um serviço.', { tipo: 'erro' });
        return;
      }
      const ruim = escolhidas.find((l) => !(lerQuantidade(l.medida) > 0));
      if (ruim) {
        aviso(`Informe a medida de "${porCodigo.get(ruim.servico)?.nome || 'serviço'}" só com números. Exemplo: 12,5`, { tipo: 'erro' });
        return;
      }
      const enviar = f.querySelector('button[type=submit]');
      if (enviar) enviar.disabled = true;
      let feito;
      try {
        // O estado e a cidade que o perfil já sabe vão junto (docs/inicio-do-app.md, seção 11).
        const lugar = await perfil.lugarDoPerfilAgora();
        feito = await obras.criarObraLivre({
          conta: ctx.conta,
          frase,
          nome: r.nome,
          padrao: r.padrao,
          linhas: escolhidas.map((l) => ({ servico: l.servico, medida: lerQuantidade(l.medida), local: l.local })),
          ...lugar,
        });
      } finally {
        if (enviar && (!feito || !feito.ok)) enviar.disabled = false;
      }
      if (!feito.ok) {
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        return;
      }
      rascunho = null;
      obras.esquecerRascunho();
      perfil.avisarObraCriada(feito.obra);
      aviso(`Obra criada com ${formatarQuantidade(feito.estimativa.itens.length)} itens estimados.`, { tipo: 'ok' });
      ctx.ir(`obra-${feito.obra.id}`);
    },
  });
}
