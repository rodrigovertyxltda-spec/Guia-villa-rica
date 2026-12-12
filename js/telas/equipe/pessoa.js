// Uma pessoa da equipe: cadastro, combinados, quanto tem a receber, presença desde o último pagamento (com as
// correções), vales, pagamentos, a ligação com uma pessoa da obra no app (para o "cheguei" dela), editar e remover.
// Quem abre: titular, consultor e construtor. Valor só para quem vê a folha; CPF (mascarado) e Pix só para quem
// pode ver CPF e Pix.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import {
  html, botao, campo, lista, nota, secao, aviso, dinheiro, etiqueta, folha as abrirFolha, lerDinheiro, linhaValor,
  cpfMascarado, dataCurta, dataHora, confirmar, escolher,
} from '../../ui.js';
import { vale, rotulo } from '../../nucleo/modelo.js';
import {
  pessoaRemovida, saldoDoVale, diaJaPago, linhasDoCalculo as linhasDoNucleo, AVISO_REGISTRADO, AVISO_PESSOA_REMOVIDA, pagoEMedido,
} from '../../nucleo/folha.js';
import { ehDia } from '../../nucleo/datas.js';
import {
  rota, lerEquipe, folhaDaObra, exigir, registroDoHistorico, OBSERVADAS, semAcesso, naoAchado, textoDoCombinado,
  formasDe, textoDoPeriodo, etiquetaDoRecibo, seloSimulado, NOME_DA_FRACAO, rotaDaEquipe, rotaDaRemessa,
} from './comum.js';
import { textoDoDia, correcoesDaPessoa } from './presencas.js';
import { rotaDoConvidar } from '../pessoas/comum.js';

const PAPEIS_QUE_LIGAM = Object.freeze(['executor', 'construtor']);

/** Dias com presença que ainda não foram pagos (mais novo primeiro). */
export function diasEmAberto(base, pessoaId) {
  return (base.presencas || [])
    .filter((p) => vale(p) && p.pessoa === pessoaId && ehDia(p.dia) && !diaJaPago(base.pagamentos, pessoaId, p.dia))
    .sort((a, b) => b.dia.localeCompare(a.dia));
}

/** Linhas do cálculo de uma pessoa, para a tela (sem Pix). A medição abaixo do já pago aparece com "nada a pagar". */
export function linhasDoCalculo(calculo) {
  if (!calculo) return [];
  return [
    ...linhasDoNucleo(calculo),
    ...(calculo.vales > 0 ? [`vale descontado: -${dinheiro(calculo.vales)}`] : []),
    ...(calculo.valesQueSobram > 0 ? [`vale que fica para o próximo pagamento: ${dinheiro(calculo.valesQueSobram)}`] : []),
  ];
}

function nomeDoPapel(papel) {
  return rotulo('papel', papel) || papel || '';
}

function abrirFolhaDoVale(ctx, pessoa) {
  const hoje = tempo.diaLocal();
  const f = abrirFolha({
    titulo: 'Lançar vale',
    conteudo: html`<form data-acao="lancar" class="pilha" novalidate data-folha-vale>
      <p class="folha-texto">${pessoa.nome || 'pessoa da equipe'}</p>
      <p class="mudo pequeno">O vale (ou adiantamento) é descontado uma vez só, no próximo pagamento. Se for maior que o valor devido, o resto fica para o pagamento seguinte.</p>
      ${campo({ nome: 'valor', rotulo: 'Valor do vale (R$)', modo: 'decimal', exemplo: '0,00' })}
      ${campo({ tipo: 'date', nome: 'dia', rotulo: 'Dia', valor: hoje })}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: 'Lançar o vale', envia: true, largo: true, icone: 'certo' })}
    </form>`,
    acoes: {
      lancar: async (form, _e, valores) => {
        const erro = form.querySelector('[data-erro]');
        erro.hidden = true;
        const valor = lerDinheiro(valores.valor || '');
        if (valor === null || valor <= 0) {
          erro.textContent = 'Escreva o valor do vale, como 100,00.';
          erro.hidden = false;
          return;
        }
        const dia = ehDia(valores.dia) ? valores.dia : '';
        if (!dia || dia > tempo.diaLocal()) {
          erro.textContent = 'Escolha um dia até hoje.';
          erro.hidden = false;
          return;
        }
        if (!(await exigir(ctx, 'pagarEquipe'))) return;
        await dados.gravarVarios([
          { colecao: 'vales', doc: { obra: ctx.obraId, pessoa: pessoa.id, valor, dia, descontado: 0 } },
          registroDoHistorico(ctx, `lançou vale de ${dinheiro(valor)} para ${pessoa.nome || 'pessoa da equipe'}`, `equipe/${pessoa.id}`),
        ]);
        f.fechar(true);
        aviso('Vale lançado.', { tipo: 'ok' });
      },
    },
  });
  return f;
}

/**
 * "Pago: 42% do combinado · Medido: 30%" (rodada 2). Passou do medido: o alerta, sem travar nada.
 * @param {ReturnType<typeof pagoEMedido>} pm
 */
function linhaPagoEMedido(pm) {
  if (!pm) return '';
  const linha = `Pago até agora: ${pm.percentualPago}% do combinado · Medido: ${pm.percentualMedido}%.`;
  return html`<div data-pago-e-medido="${pm.passou ? 'passou' : 'ok'}">${pm.passou
    ? nota({ tipo: 'alerta', titulo: linha, texto: 'Já foi pago mais do que a obra andou. Combine o próximo pagamento pela medição.' })
    : html`<p class="mudo pequeno">${linha}</p>`}</div>`;
}

async function renderPessoa(ctx, obraId, pessoaId) {
  ctx.observar([...OBSERVADAS, 'historico']);
  const gere = ctx.pode('cadastrarEquipe') || ctx.pode('verFolha') || ctx.pode('marcarPresencaOutros');
  if (!gere) return semAcesso(ctx, 'O cadastro da equipe é do titular, do consultor e do construtor. A sua presença e o seu pagamento estão na tela da equipe.');
  const base = await lerEquipe(obraId);
  const pessoa = base.equipe.find((p) => p.id === pessoaId) || null;
  if (!pessoa) return naoAchado(ctx, 'Pessoa não encontrada');
  const veFolha = ctx.pode('verFolha');
  const verCpfPix = ctx.pode('verCpfPix');
  const podeCadastrar = ctx.pode('cadastrarEquipe');
  const removida = pessoaRemovida(pessoa);
  const registrado = pessoa.registrado === true;
  const folha = folhaDaObra(base, ctx.obra);
  const calculo = folha.pessoas.find((p) => p.pessoa === pessoa.id) || null;
  const combinados = base.combinados.filter((c) => vale(c) && c.pessoa === pessoa.id);
  const ativos = combinados.filter((c) => c.ativo !== false);
  const encerrados = combinados.filter((c) => c.ativo === false);
  const dias = diasEmAberto(base, pessoa.id);
  const correcoes = await correcoesDaPessoa(obraId, pessoa.id, 10);
  const pagamentos = veFolha ? base.pagamentos.filter((p) => vale(p) && p.pessoa === pessoa.id && p.situacao === 'pago')
    .sort((a, b) => String(b.pagoEm || '').localeCompare(String(a.pagoEm || ''))) : [];
  const vales = veFolha ? base.vales.filter((v) => vale(v) && v.pessoa === pessoa.id).sort((a, b) => String(b.dia || '').localeCompare(String(a.dia || ''))) : [];
  const membro = base.membros.find((m) => m.equipe === pessoa.id) || null;
  const valesPorId = new Map(vales.map((v) => [v.id, v]));
  const valesEmAberto = vales.reduce((t, v) => t + Math.max(0, saldoDoVale(v)), 0);

  ctx.mostrar(html`
    <section class="cartao" data-pessoa="${pessoa.id}">
      <header class="cartao-topo"><div class="cartao-titulos">
        <h3 class="equipe-nome">${pessoa.nome || 'Sem nome'}</h3>
        <p class="mudo">${[pessoa.funcao, formasDe(pessoa, base.combinados)].filter(Boolean).join(' · ')}</p>
      </div><div class="selos">${registrado ? etiqueta('carteira assinada', 'neutro') : ''}${removida ? etiqueta(AVISO_PESSOA_REMOVIDA, 'perigo') : ''}${seloSimulado(pessoa)}</div></header>
      <div class="cartao-corpo pilha-p">
        ${registrado ? nota({ tipo: 'alerta', titulo: 'Carteira assinada:', texto: `o app não calcula. ${AVISO_REGISTRADO}.` }) : ''}
        ${verCpfPix && !registrado ? html`<div data-cpf-pix>
          ${linhaValor('CPF', cpfMascarado(pessoa.cpf))}
          ${linhaValor('Chave Pix', pessoa.pix ? 'informada' : 'não informada')}
        </div>` : ''}
        ${removida ? html`<p class="mudo pequeno">Removida da equipe. O que ficou em aberto continua na remessa, com o aviso "${AVISO_PESSOA_REMOVIDA}".</p>` : ''}
      </div>
    </section>
    ${veFolha && calculo && calculo.calculada ? secao('A receber', html`<div class="cartao pilha-p" data-a-receber="${calculo.valor}">
      <p class="mudo pequeno">Período ${textoDoPeriodo(calculo.periodo)}</p>
      <p class="equipe-valor-grande">${dinheiro(calculo.valor)}</p>
      ${linhasDoCalculo(calculo).length ? html`<ul class="equipe-calculo">${linhasDoCalculo(calculo).map((t) => html`<li>${t}</li>`)}</ul>` : html`<p class="mudo pequeno">Nada em aberto nesta folha.</p>`}
      ${calculo.bruto > 0 ? botao({ rotulo: 'Ver a remessa', href: `#${rotaDaRemessa(obraId)}`, tipo: 'secundario', icone: 'envelope', largo: true }) : ''}
    </div>`) : ''}
    ${registrado ? '' : secao('Combinados', html`<div class="pilha-p" data-combinados="${ativos.length}">
      ${ativos.length ? lista(ativos.map((c) => ({
    titulo: textoDoCombinado(c, { comValor: veFolha }),
    selos: seloSimulado(c),
    href: veFolha ? `#${rota(ctx, 'equipe', 'combinado', c.id)}` : undefined,
  }))) : nota({ tipo: 'alerta', texto: 'Sem combinado: esta pessoa não entra na folha.' })}
      ${veFolha ? ativos.map((c) => linhaPagoEMedido(pagoEMedido(c, base.medicoes, valesEmAberto))) : ''}
      ${podeCadastrar && !removida ? botao({ rotulo: 'Novo combinado', href: `#${rota(ctx, 'equipe', 'pessoa', pessoa.id, 'combinado')}`, tipo: 'secundario', icone: 'mais', largo: true }) : ''}
      ${veFolha && encerrados.length ? html`<details class="equipe-encerrados"><summary>Combinados encerrados (${encerrados.length})</summary>
        ${lista(encerrados.map((c) => ({ titulo: textoDoCombinado(c, { comValor: true }), href: `#${rota(ctx, 'equipe', 'combinado', c.id)}` })))}</details>` : ''}
    </div>`)}
    ${registrado ? '' : secao('Presença desde o último pagamento', html`<div class="pilha-p" data-dias-em-aberto="${dias.length}">
      ${dias.length ? lista(dias.slice(0, 31).map((p) => ({ titulo: textoDoDia(p.dia), lado: NOME_DA_FRACAO[Number(p.fracao) === 0.5 ? 0.5 : 1], selos: seloSimulado(p) }))) : html`<p class="mudo">Nenhum dia marcado desde o último pagamento.</p>`}
      ${ctx.pode('marcarPresencaOutros') && !removida ? botao({ rotulo: 'Marcar ou corrigir presença', href: `#${rota(ctx, 'equipe', 'presencas')}`, tipo: 'secundario', icone: 'cracha', largo: true }) : ''}
      ${correcoes.length ? html`<details class="equipe-correcoes" data-correcoes-da-pessoa><summary>Histórico de presença (${correcoes.length})</summary>
        ${lista(correcoes.map((h) => ({ titulo: h.acao, sub: [h.quemNome, dataHora(h.quando)].filter(Boolean).join(' · '), selos: seloSimulado(h) })))}</details>` : ''}
    </div>`)}
    ${veFolha && !registrado ? secao('Vales', html`<div class="pilha-p" data-vales="${vales.length}">
      ${vales.length ? lista(vales.map((v) => ({
    titulo: dinheiro(v.valor),
    sub: `${dataCurta(v.dia)} · ${saldoDoVale(v) > 0 ? (Number(v.descontado) > 0 ? `falta descontar ${dinheiro(saldoDoVale(v))}` : 'ainda não descontado') : 'já descontado'}`,
    selos: seloSimulado(v),
    // Apagar o vale é de quem paga a equipe, com a obra aberta e a pessoa na equipe (obra fechada é só leitura).
    acao: Number(v.descontado) > 0 || !ctx.pode('pagarEquipe') || removida ? undefined : 'tocar-vale',
    dados: { id: v.id },
  }))) : html`<p class="mudo">Nenhum vale.</p>`}
      ${ctx.pode('pagarEquipe') && !removida ? botao({ rotulo: 'Lançar vale', acao: 'lancar-vale', tipo: 'secundario', icone: 'mais', largo: true }) : ''}
    </div>`) : ''}
    ${veFolha && pagamentos.length ? secao('Pagamentos', html`<div data-pagamentos-da-pessoa="${pagamentos.length}">${lista(pagamentos.map((p) => ({
    titulo: textoDoPeriodo(p.periodo),
    sub: `pago em ${dataCurta(p.pagoEm)}`,
    lado: dinheiro(p.valor),
    selos: [etiquetaDoRecibo(p), seloSimulado(p)],
    href: `#${rota(ctx, 'equipe', 'pagamento', p.id)}`,
  })))}</div>`) : ''}
    ${podeCadastrar && !registrado ? secao('No app', html`<div class="pilha-p" data-ligacao>
      ${membro
    ? html`<p>Ligada a <strong>${membro.nome || 'pessoa da obra'}</strong> (${nomeDoPapel(membro.papel)}): ela marca o próprio "cheguei" e vê só o próprio pagamento.</p>`
    : html`<p class="mudo">Ligue a uma pessoa da obra que usa o app para ela marcar o próprio "cheguei".</p>
        ${!removida && ctx.pode('convidar') ? botao({ rotulo: 'Ligar a uma pessoa da obra', acao: 'ligar', tipo: 'secundario', icone: 'pessoa', largo: true }) : ''}
        ${!removida && ctx.pode('convidar') ? botao({ rotulo: 'Convidar para o app', href: `#${rotaDoConvidar(obraId, pessoa.id)}`, tipo: 'texto', largo: true, dados: { caminho: 'convidar' } }) : ''}`}
    </div>`) : ''}
    <div class="pilha-p">
      ${podeCadastrar && !removida ? botao({ rotulo: 'Editar cadastro', href: `#${rota(ctx, 'equipe', 'pessoa', pessoa.id, 'editar')}`, tipo: 'secundario', icone: 'lapis', largo: true }) : ''}
      ${podeCadastrar && !removida ? botao({ rotulo: 'Remover da equipe', acao: 'remover', tipo: 'perigo', icone: 'lixeira', largo: true }) : ''}
      ${botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(obraId)}`, tipo: 'texto', largo: true })}
    </div>`);

  ctx.acoes({
    'lancar-vale': () => { abrirFolhaDoVale(ctx, pessoa); },
    'tocar-vale': async (el) => {
      const v = valesPorId.get(el.dataset.id);
      if (!v || !ctx.pode('pagarEquipe')) return;
      const ok = await confirmar({ titulo: 'Apagar este vale?', texto: `Vale de ${dinheiro(v.valor)} em ${dataCurta(v.dia)}. Ele ainda não foi descontado.`, sim: 'Apagar o vale', perigo: true });
      if (!ok || !(await exigir(ctx, 'pagarEquipe'))) return;
      await dados.gravarVarios([
        { colecao: 'vales', doc: { id: v.id }, mudar: (atual) => (Number(atual.descontado) > 0 ? null : { ...atual, removido: true, removidoEm: tempo.agora() }) },
        registroDoHistorico(ctx, `apagou o vale de ${dinheiro(v.valor)} de ${pessoa.nome || 'pessoa da equipe'}`, `vales/${v.id}`),
      ]);
      aviso('Vale apagado.', { tipo: 'ok' });
    },
    ligar: async () => {
      const livres = base.membros.filter((m) => PAPEIS_QUE_LIGAM.includes(m.papel) && !m.equipe && m.id);
      if (!livres.length) {
        aviso('Nenhuma pessoa da obra para ligar. Convide primeiro (executor ou construtor).', { tipo: 'info' });
        return;
      }
      const escolhido = await escolher({
        titulo: 'Ligar a quem?',
        texto: `${pessoa.nome || 'Esta pessoa'} vai marcar o próprio "cheguei" e ver só o próprio pagamento.`,
        opcoes: livres.map((m) => ({ valor: m.id, rotulo: m.nome || 'pessoa da obra', sub: nomeDoPapel(m.papel), icone: 'pessoa' })),
      });
      if (!escolhido) return;
      if (!(await exigir(ctx, 'convidar')) || !(await exigir(ctx, 'cadastrarEquipe'))) return;
      const membroEscolhido = livres.find((m) => m.id === escolhido);
      await dados.gravarVarios([
        { colecao: 'membros', doc: { id: escolhido }, mudar: (atual) => (atual.equipe ? null : { ...atual, equipe: pessoa.id }) },
        { colecao: 'equipe', doc: { id: pessoa.id }, mudar: (atual) => ({ ...atual, conta: (membroEscolhido && membroEscolhido.conta) || atual.conta || null }) },
        registroDoHistorico(ctx, `ligou ${pessoa.nome || 'pessoa da equipe'} a ${membroEscolhido ? membroEscolhido.nome : 'uma pessoa da obra'}`, `equipe/${pessoa.id}`),
      ]);
      aviso('Pessoa ligada.', { tipo: 'ok' });
    },
    remover: async () => {
      const aberto = calculo && calculo.calculada && calculo.bruto > 0;
      let texto = 'O CPF e a chave Pix saem do cadastro.';
      if (aberto) {
        texto = `${veFolha ? `Ela tem ${dinheiro(calculo.valor)} em aberto` : 'Ela tem valor em aberto na folha'}: continua na remessa com o aviso "${AVISO_PESSOA_REMOVIDA}". O CPF e a chave Pix saem do cadastro: combine esse pagamento por fora.`;
      }
      const ok = await confirmar({ titulo: `Remover ${pessoa.nome || 'esta pessoa'} da equipe?`, texto, sim: 'Remover', perigo: true });
      if (!ok || !(await exigir(ctx, 'cadastrarEquipe'))) return;
      const agora = tempo.agora();
      await dados.gravarVarios([
        { colecao: 'equipe', doc: { id: pessoa.id }, mudar: (atual) => ({ ...atual, removido: true, removidoEm: agora, situacao: 'removido', cpf: '', pix: '' }) },
        registroDoHistorico(ctx, `removeu ${pessoa.nome || 'pessoa da equipe'} da equipe`, `equipe/${pessoa.id}`),
      ]);
      aviso('Pessoa removida da equipe.', { tipo: 'ok' });
      ctx.ir(rotaDaEquipe(obraId));
    },
  });
  return undefined;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe-pessoa-([a-z0-9]+)$/, titulo: 'Pessoa da equipe', simulado: false, exemplo: false, render: renderPessoa },
];
