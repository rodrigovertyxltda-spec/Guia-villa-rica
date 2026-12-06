// Modo livre (seção 5.1): obra de um tipo sem modelo pronto, montada pelos serviços que a pessoa escolhe,
// com a medida de cada um. Custa o mesmo que a estimativa e passa pela mesma porta das ações com custo
// (permissoes.fazerComCusto('estimativa')): sem Tijolos do app a obra não nasce e a folha de trava abre.
// A obra nasce como a da frase: locais, etapas, lista, cronograma e a R00, tudo "estimado".

import * as bases from '../../bases.js';
import * as obras from '../../obras.js';
import { servicosDoModoLivre, AVISO_ESTRUTURAL } from '../../nucleo/estimador.js';
import { lerQuantidade, formatarQuantidade } from '../../nucleo/dinheiro.js';
import { UFS, PADROES, ROTULOS, SELO_REFERENCIA } from '../../nucleo/modelo.js';
import { html, cru, botao, campo, cartao, nota, linhaValor, etiqueta, selo, aviso, tijolosComIcone } from '../../ui.js';

// A obra é gravada por obras.criarObraLivre (js/obras.js), o mesmo caminho de obras.criarObra.
const { MAXIMO_DE_SERVICOS } = obras;

/**
 * Em nome de quem saem as notas (seção 5.9): nome e CPF ou CNPJ, perguntados ao criar a obra (pela frase e no modo
 * livre). O nome já vem com o da conta. Os dois campos se chamam notaNome e notaDocumento.
 * @param {{nome?: string, documento?: string}} valor
 */
export function camposDaNotaEm(valor) {
  return html`<fieldset class="pilha-p" data-nota-em-da-obra-nova>
    <legend class="forte">Em nome de quem saem as notas</legend>
    <p class="campo-dica">A loja põe na nota o nome e o CPF ou CNPJ que você informar aqui. Dá para trocar depois em Notas e contador.</p>
    ${campo({ rotulo: 'Nome', nome: 'notaNome', valor: valor?.nome || '', maximo: 120, completar: 'name' })}
    ${campo({ rotulo: 'CPF ou CNPJ', nome: 'notaDocumento', valor: valor?.documento || '', maximo: 30, modo: 'numeric' })}
  </fieldset>`;
}

// ───────────────────────── tela ─────────────────────────

// O que a pessoa já escolheu, enquanto o app está aberto (some ao criar a obra ou ao trocar de conta).
let rascunho = null;

function rascunhoDaConta(contaId) {
  if (!rascunho || rascunho.conta !== contaId) {
    rascunho = { conta: contaId, linhas: [{ servico: '', medida: '', local: '' }], nome: '', cidade: '', uf: '', padrao: 'medio', notaEm: null };
  }
  return rascunho;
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
  r.cidade = String(valores.cidade ?? '').slice(0, 80);
  r.uf = UFS.includes(valores.uf) ? valores.uf : '';
  r.padrao = PADROES.includes(valores.padrao) ? valores.padrao : 'medio';
  r.notaEm = { nome: String(valores.notaNome ?? '').slice(0, 120), documento: String(valores.notaDocumento ?? '').slice(0, 30) };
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
      ${temEstrutural ? nota({ tipo: 'alerta', titulo: 'Estrutura:', texto: `${AVISO_ESTRUTURAL}. O app dá só quantidade global.` }) : ''}
      ${campo({ rotulo: 'Nome da obra', nome: 'nome', valor: r.nome, exemplo: 'Obra montada por serviços', maximo: 80 })}
      ${campo({ rotulo: 'Padrão de acabamento', nome: 'padrao', tipo: 'select', valor: r.padrao, opcoes: PADROES.map((p) => ({ valor: p, rotulo: ROTULOS.padrao?.[p] || p })) })}
      <div class="dupla">
        ${campo({ rotulo: 'Cidade', nome: 'cidade', valor: r.cidade, maximo: 80, completar: 'address-level2' })}
        ${campo({ rotulo: 'UF', nome: 'uf', tipo: 'select', valor: r.uf, opcoes: [{ valor: '', rotulo: 'UF' }, ...UFS.map((uf) => ({ valor: uf, rotulo: uf }))] })}
      </div>
      <p class="campo-dica">Toda cidade usa a mesma tabela de preços nesta versão. ${selo('exemplo')}</p>
      ${camposDaNotaEm(r.notaEm || { nome: ctx.conta?.nome || '' })}
      ${cartao({
        conteudo: html`
          ${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
          ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
      })}
      ${custo.ok ? '' : nota({ tipo: 'alerta', texto: html`${custo.texto} <a href="#tijolos-comprar">Comprar Tijolos do app</a>` })}
      ${nota({ tipo: 'info', texto: `Estimativa não é projeto. Tudo nasce "estimado" e vale como ${SELO_REFERENCIA}.` })}
      ${botao({ rotulo: 'Criar obra', envia: true, icone: 'certo', largo: true })}
    </form>
    ${botao({ rotulo: 'Voltar para a frase', href: '#nova-obra', tipo: 'texto', icone: 'voltar' })}`);

  const form = () => ctx.raiz.querySelector('form[data-modo-livre]');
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
        feito = await obras.criarObraLivre({
          conta: ctx.conta,
          frase,
          nome: r.nome,
          cidade: r.cidade,
          uf: r.uf,
          padrao: r.padrao,
          notaEm: r.notaEm,
          linhas: escolhidas.map((l) => ({ servico: l.servico, medida: lerQuantidade(l.medida), local: l.local })),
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
      aviso(`Obra criada com ${formatarQuantidade(feito.estimativa.itens.length)} itens estimados.`, { tipo: 'ok' });
      ctx.ir(`obra-${feito.obra.id}`);
    },
  });
}
