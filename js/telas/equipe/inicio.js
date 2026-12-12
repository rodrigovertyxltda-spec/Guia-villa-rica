// Tela da equipe de uma obra (aba "Equipe"), por papel:
// - titular e consultor: a folha de hoje (total, medições para confirmar, "Ver a remessa"), a presença de hoje
//   e a equipe com o valor a receber de cada um;
// - construtor: a presença de hoje e a equipe, sem nenhum valor;
// - executor (ligado a uma pessoa da equipe): o ponto (Cheguei/Saí com a localização; o "Cheguei" do ponto é o único
//   botão grande e marca o dia), o ajuste do dia já marcado (meio dia/dia inteiro), os próprios dias e os próprios
//   pagamentos.
//   O valor dele só aparece depois de um toque ("Quanto vou receber"), em uma folha que sobe, e só o dele;
// - contador e projetistas: esta parte não é da função deles.

import * as tempo from '../../tempo.js';
import { html, botao, lista, nota, secao, dinheiro, etiqueta, vazio, folha as abrirFolha, dataCurta } from '../../ui.js';
import { vale } from '../../nucleo/modelo.js';
import { pessoaRemovida, AVISO_PESSOA_REMOVIDA } from '../../nucleo/folha.js';
import { formatarDiaCurto } from '../../nucleo/datas.js';
import {
  rota, lerEquipe, folhaDaObra, euNaEquipe, OBSERVADAS, formasDe, textoDoPeriodo, etiquetaDoRecibo,
  seloSimulado, medicoesQueMexemNaFolha, combinadosSemValor, rotaDaRemessa, NOME_DA_FRACAO, diaJaPago,
} from './comum.js';
import { gravarPresenca, linhaDePresenca, presencaDoDia, textoDoDia, botaoTodosVieram, acoesDePresenca, naoVeioNoDia } from './presencas.js';
import { diasEmAberto, linhasDoCalculo } from './pessoa.js';
import { cartaoDoMeuPonto, acoesDoPonto, rotaDoPonto } from './ponto.js';

// ───────────────────────── executor: o próprio "cheguei" e o próprio pagamento ─────────────────────────

// Com o cartão do ponto na tela, o "Cheguei" grande é o do ponto. Aqui fica só o ajuste do dia já marcado (um
// botão pequeno, para a outra fração) e o "Desmarcar"; sem nada marcado, só a frase que aponta para o ponto.
function ajusteDoDia(eu, hoje, presenca, pago) {
  if (pago) return html`<p>${etiqueta('dia já pago', 'neutro')}</p>`;
  if (!presenca) return html`<p class="mudo pequeno" data-sem-presenca>Toque em "Cheguei" no ponto para marcar o dia.</p>`;
  const meio = Number(presenca.fracao) === 0.5;
  return html`<div class="pilha-p" data-ajuste-do-dia>
    ${botao({ rotulo: meio ? 'Marcar dia inteiro' : 'Marcar meio dia', acao: 'cheguei', tipo: 'texto', largo: true, dados: { pessoa: eu.id, dia: hoje, fracao: meio ? '1' : '0.5' } })}
    ${botao({ rotulo: 'Desmarcar o dia de hoje', acao: 'cheguei', tipo: 'texto', largo: true, dados: { pessoa: eu.id, dia: hoje, fracao: '0' } })}
  </div>`;
}

function abrirMeuValor(ctx, calculo) {
  return abrirFolha({
    titulo: 'Quanto vou receber',
    conteudo: html`<div class="pilha" data-meu-valor>
      ${calculo && calculo.calculada
    ? html`<p class="mudo pequeno">Período ${textoDoPeriodo(calculo.periodo)}</p>
        <p class="equipe-valor-grande" data-valor-a-receber="${calculo.valor}">${dinheiro(calculo.valor)}</p>
        ${linhasDoCalculo(calculo).length ? html`<ul class="equipe-calculo">${linhasDoCalculo(calculo).map((t) => html`<li>${t}</li>`)}</ul>` : html`<p class="mudo">Nada em aberto nesta semana.</p>`}
        <p class="mudo pequeno">Dias depois de ${formatarDiaCurto(calculo.periodo.ate)} entram no próximo fechamento. Medição só entra depois de confirmada pelo titular. Quem paga confere e marca "pago".</p>`
    : html`<p class="mudo">Nada a calcular agora.</p>`}
      ${botao({ rotulo: 'Fechar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
    </div>`,
  });
}

async function telaDoExecutor(ctx, obraId, base, eu) {
  const hoje = tempo.diaLocal();
  if (!eu) {
    return vazio({
      icone: 'turma',
      titulo: 'Seu nome ainda não está na equipe',
      texto: 'Peça ao titular para ligar o seu nome a uma pessoa da equipe. Depois disso você marca o seu "cheguei" aqui.',
      acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${obraId}`, tipo: 'secundario' }),
    });
  }
  if (pessoaRemovida(eu)) {
    return vazio({ icone: 'turma', titulo: 'Você saiu da equipe desta obra', texto: 'O que ficou em aberto continua na remessa de quem paga.', acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${obraId}`, tipo: 'secundario' }) });
  }
  if (eu.registrado === true) {
    return nota({ tipo: 'info', titulo: 'Carteira assinada:', texto: 'o seu pagamento é pela folha do contador, fora do app.' });
  }
  const presenca = presencaDoDia(base.presencas, eu.id, hoje);
  const pago = diaJaPago(eu.id, hoje, base.pagamentos);
  const dias = diasEmAberto(base, eu.id);
  const verProprio = ctx.pode('verProprioPagamento');
  const meus = verProprio ? base.pagamentos.filter((p) => vale(p) && p.pessoa === eu.id && p.situacao === 'pago')
    .sort((a, b) => String(b.pagoEm || '').localeCompare(String(a.pagoEm || ''))) : [];
  const semRecibo = meus.filter((p) => p.recebimentoConfirmado !== true).length;

  const comPonto = ctx.pode('marcarPresencaPropria');
  let marcar = html`<p class="mudo">Quem marca a presença é o titular ou o construtor.</p>`;
  if (comPonto) marcar = ajusteDoDia(eu, hoje, presenca, pago);

  ctx.mostrar(html`
    ${comPonto ? cartaoDoMeuPonto(ctx, base, eu, ctx.obra || {}, { comLink: true }) : ''}
    <section class="cartao${comPonto ? '' : ' cartao-destaque'}" data-cheguei-de="${eu.id}">
      <header class="cartao-topo"><div class="cartao-titulos">
        <h3>${eu.nome || 'Você'}</h3>
        <p class="mudo" data-hoje="${hoje}">Hoje: ${textoDoDia(hoje)}</p>
      </div><div class="selos">${presenca ? seloSimulado(presenca) : ''}</div></header>
      <div class="cartao-corpo pilha-p">
        ${presenca ? html`<p data-presenca-marcada="${presenca.fracao}">Marcado: <strong>${NOME_DA_FRACAO[Number(presenca.fracao) === 0.5 ? 0.5 : 1]}</strong></p>` : ''}
        ${marcar}
      </div>
    </section>
    ${secao('Seus dias desde o último pagamento', dias.length
    ? html`<div data-meus-dias="${dias.length}">${lista(dias.slice(0, 31).map((p) => ({ titulo: textoDoDia(p.dia), lado: NOME_DA_FRACAO[Number(p.fracao) === 0.5 ? 0.5 : 1], selos: seloSimulado(p) })))}</div>`
    : html`<p class="mudo">Nenhum dia marcado ainda.</p>`)}
    ${verProprio ? html`<div class="pilha-p">
      ${botao({ rotulo: 'Quanto vou receber', acao: 'meu-valor', tipo: 'secundario', icone: 'envelope', largo: true })}
    </div>` : ''}
    ${verProprio ? secao('Seus pagamentos', meus.length
    ? html`${semRecibo ? nota({ tipo: 'alerta', texto: `${semRecibo === 1 ? 'Um pagamento espera' : `${semRecibo} pagamentos esperam`} você confirmar que recebeu.` }) : ''}
        <div data-meus-pagamentos="${meus.length}">${lista(meus.map((p) => ({
    titulo: textoDoPeriodo(p.periodo),
    sub: `pago em ${dataCurta(p.pagoEm)}`,
    selos: [etiquetaDoRecibo(p), seloSimulado(p)],
    href: `#${rota(ctx, 'equipe', 'pagamento', p.id)}`,
  })))}</div>`
    : html`<p class="mudo">Nenhum pagamento ainda.</p>`) : ''}`);

  ctx.acoes({
    ...acoesDoPonto(ctx),
    cheguei: async (el) => {
      await gravarPresenca(ctx, { pessoaId: el.dataset.pessoa, dia: el.dataset.dia, fracao: el.dataset.fracao });
    },
    'meu-valor': async () => {
      // Lê de novo na hora do toque: só o cálculo desta pessoa vai para a tela.
      const fresca = await lerEquipe(obraId);
      const calculo = folhaDaObra(fresca, ctx.obra).pessoas.find((p) => p.pessoa === eu.id) || null;
      abrirMeuValor(ctx, calculo);
    },
  });
  return undefined;
}

// ───────────────────────── titular, consultor e construtor ─────────────────────────

function cartaoDaFolha(ctx, obraId, base, folha) {
  const pagar = folha.pessoas.filter((p) => p.calculada && p.bruto > 0);
  const medicoes = medicoesQueMexemNaFolha(base);
  const semValor = combinadosSemValor(base);
  return html`<section class="cartao cartao-destaque" data-folha-de-hoje="${folha.total}">
    <header class="cartao-topo"><div class="cartao-titulos">
      <h3>Folha até ${formatarDiaCurto(folha.periodo.ate)}</h3>
      <p class="mudo">${pagar.length} ${pagar.length === 1 ? 'pessoa a pagar' : 'pessoas a pagar'}</p>
    </div></header>
    <div class="cartao-corpo pilha-p">
      <p class="equipe-valor-grande">${dinheiro(folha.total)}</p>
      ${medicoes.length ? html`<p>${etiqueta(`${medicoes.length} ${medicoes.length === 1 ? 'medição para confirmar' : 'medições para confirmar'}`, 'alerta')}</p>
        ${ctx.pode('confirmarMedicao') ? botao({ rotulo: 'Conferir as medições', href: `#obra-${obraId}-medicoes`, tipo: 'secundario', icone: 'esquadro', largo: true, dados: { caminho: 'medicoes' } }) : ''}` : ''}
      ${semValor.length ? html`<p>${etiqueta(`${semValor.length} ${semValor.length === 1 ? 'combinado sem valor' : 'combinados sem valor'}`, 'alerta')}</p>` : ''}
      ${botao({ rotulo: 'Ver a remessa', href: `#${rotaDaRemessa(obraId)}`, icone: 'envelope', largo: true })}
    </div>
  </section>`;
}

async function telaDeQuemGere(ctx, obraId, base) {
  const hoje = tempo.diaLocal();
  const veFolha = ctx.pode('verFolha');
  const folha = folhaDaObra(base, ctx.obra, hoje);
  const calculos = new Map(folha.pessoas.map((p) => [p.pessoa, p]));
  const podePresenca = ctx.pode('marcarPresencaOutros');
  const marcados = base.ativos.filter((p) => p.registrado !== true && (presencaDoDia(base.presencas, p.id, hoje) || naoVeioNoDia(base.naoVieram, p.id, hoje))).length;
  const calculaveis = base.ativos.filter((p) => p.registrado !== true);
  // Removida com valor em aberto: continua aparecendo (com o aviso) até ser paga.
  const removidasComValor = veFolha ? base.equipe.filter((p) => pessoaRemovida(p) && calculos.has(p.id)) : [];

  const itemDaPessoa = (p) => {
    const c = calculos.get(p.id);
    let lado;
    if (p.registrado === true) lado = 'carteira assinada';
    else if (veFolha && c && c.calculada) lado = dinheiro(c.valor);
    return {
      titulo: p.nome || 'Sem nome',
      avatar: p.nome || '',
      sub: [p.funcao, formasDe(p, base.combinados)].filter(Boolean).join(' · '),
      lado,
      selos: pessoaRemovida(p) ? etiqueta(AVISO_PESSOA_REMOVIDA, 'perigo') : seloSimulado(p),
      href: `#${rota(ctx, 'equipe', 'pessoa', p.id)}`,
    };
  };

  ctx.mostrar(html`
    ${veFolha ? cartaoDaFolha(ctx, obraId, base, folha) : ''}
    ${secao('Presença de hoje', calculaveis.length
    ? html`<p class="mudo pequeno" data-marcados-hoje="${marcados}"><span data-dia-da-presenca>${textoDoDia(hoje)}</span> · ${marcados} de ${calculaveis.length} marcados</p>
        ${podePresenca ? botaoTodosVieram(base, calculaveis, hoje) : ''}
        <ul class="equipe-presencas" data-lista-de-presenca>${calculaveis.map((p) => linhaDePresenca(ctx, base, p, hoje))}</ul>
        ${podePresenca ? botao({ rotulo: 'Ponto: cheguei e saí', href: `#${rotaDoPonto(obraId)}`, tipo: 'secundario', icone: 'pinoRelogio', largo: true }) : ''}
        ${podePresenca ? botao({ rotulo: 'Outro dia ou correção', href: `#${rota(ctx, 'equipe', 'presencas')}`, tipo: 'secundario', icone: 'cracha', largo: true }) : ''}`
    : html`<p class="mudo">Ninguém na equipe para marcar presença.</p>`, undefined, 'cracha')}
    ${secao('Equipe', html`<div class="pilha-p" data-equipe="${base.ativos.length}">
      ${base.ativos.length || removidasComValor.length
    ? lista([...base.ativos, ...removidasComValor].map(itemDaPessoa))
    : vazio({ icone: 'turma', titulo: 'Ninguém na equipe ainda', texto: ctx.pode('cadastrarEquipe') ? 'Cadastre o primeiro: leva um minuto. Depois é só marcar quem veio, e o app faz a conta do pagamento.' : 'Quem toca a obra cadastra as pessoas da equipe.', pequeno: true, acoes: ctx.pode('cadastrarEquipe') ? botao({ rotulo: 'Cadastrar pessoa', href: `#${rota(ctx, 'equipe', 'cadastrar')}`, icone: 'mais' }) : botao({ rotulo: 'Voltar para a obra', href: `#obra-${ctx.obraId}`, tipo: 'secundario' }) })}
      ${ctx.pode('cadastrarEquipe') && (base.ativos.length || removidasComValor.length) ? botao({ rotulo: 'Cadastrar pessoa', href: `#${rota(ctx, 'equipe', 'cadastrar')}`, icone: 'mais', largo: true, tipo: veFolha ? 'secundario' : 'primario' }) : ''}
    </div>`, undefined, 'turma')}
    ${veFolha ? botao({ rotulo: 'Pagamentos feitos', href: `#${rota(ctx, 'equipe', 'pagamentos')}`, tipo: 'texto', icone: 'envelope', largo: true }) : ''}
    ${botao({ rotulo: 'Quanta gente a obra pede (equipe e prazo)', href: `#${rota(ctx, 'equipe', 'prazo')}`, tipo: 'texto', icone: 'ampulheta', largo: true, dados: { caminho: 'equipe-prazo' } })}`);

  ctx.acoes({
    ...acoesDePresenca(ctx, (b) => b.ativos.filter((p) => p.registrado !== true)),
  });
  return undefined;
}

// ───────────────────────── a tela ─────────────────────────

async function renderEquipe(ctx, obraId) {
  ctx.observar(OBSERVADAS);
  const gere = ctx.pode('verFolha') || ctx.pode('cadastrarEquipe') || ctx.pode('marcarPresencaOutros');
  if (gere) return telaDeQuemGere(ctx, obraId, await lerEquipe(obraId));
  if (ctx.pode('marcarPresencaPropria') || ctx.pode('verProprioPagamento')) {
    const base = await lerEquipe(obraId);
    return telaDoExecutor(ctx, obraId, base, euNaEquipe(ctx, base));
  }
  const contador = ctx.pode('verFiscal');
  return vazio({
    icone: 'turma',
    titulo: 'Esta parte não é da sua função',
    texto: contador ? 'A folha do mês para o contador fica em Fiscal, no material do mês.' : 'A equipe e a folha são de quem toca a obra.',
    acoes: contador ? botao({ rotulo: 'Abrir Notas e contador', href: `#obra-${obraId}-fiscal`, tipo: 'secundario' }) : botao({ rotulo: 'Voltar para a obra', href: `#obra-${obraId}`, tipo: 'secundario' }),
  });
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe$/, titulo: 'Equipe', simulado: false, exemplo: false, render: renderEquipe },
];
