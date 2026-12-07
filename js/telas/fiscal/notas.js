// "Notas e contador" (obra-<o>-fiscal): em nome de quem saem as notas, o cartão para pedir a nota no balcão, as compras
// do mês por situação fiscal (cada uma leva à compra, onde se anexa a nota), os avisos fiscais do mês, o material do
// mês, o dossiê (obra fechada) e o caminho para o contador.

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as tempo from '../../tempo.js';
import { html, botao, lista, nota, secao, selo, campo, folha, aviso } from '../../ui.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { formatarDia, mesDoInstante } from '../../nucleo/datas.js';
import { vale } from '../../nucleo/modelo.js';
import { materialDoMes, mesesComRegistro, mesesParaEscolher, avisoDoMaterialDoMes } from '../../nucleo/fiscal.js';
import { cartaoDaNota, notaEmDaObra, acaoCopiarNota } from '../compras/compra.js';
import {
  rotaFiscal, veFiscal, veValores, modoDoCpf, abreACompra, lerRegistros, lerGerados, selosDaObra, etiquetaFiscal, nomeDoTipo,
  mesNaFrase, escolhaDoMes, textoDoItem, semFuncao,
} from './comum.js';
import { gerarDossieDaObra, blocoDeArquivos, enviarArquivo } from './material.js';

const mesEscolhido = new Map();
// O dossiê pronto fica na memória da tela, marcado com a obra, o jeito do CPF e se é simulação: outra pessoa no
// "ver como" (ou com o CPF mascarado) não envia o arquivo que outra gerou.
let dossiePronto = null;

function chaveDoDossie(ctx) {
  return [ctx.obraId, modoDoCpf(ctx), ctx.verComo ? 'simulado' : 'real'].join('/');
}

function dossieDaTela(ctx) {
  return dossiePronto && dossiePronto.chave === chaveDoDossie(ctx) ? dossiePronto : null;
}

const SITUACOES = Object.freeze([
  { id: 'sem-nota', titulo: 'Sem nota', vazio: 'Nenhuma compra sem nota no mês.' },
  { id: 'nota-outro-nome', titulo: 'Nota em outro nome', vazio: 'Nenhuma nota em outro nome no mês.' },
  { id: 'com-nota', titulo: 'Com nota', vazio: 'Nenhuma compra com nota no mês.' },
]);

function limpo(texto, maximo) {
  return String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, maximo);
}

/** Só o titular troca em nome de quem saem as notas, e só com a obra aberta. */
function trocaANota(ctx) {
  return ctx.papel === 'titular' && ctx.pode('fecharObra') && ctx.obra && ctx.obra.situacao !== 'fechada';
}

function mesmaNota(a, b) {
  const x = a || {};
  const y = b || {};
  return String(x.nome || '') === String(y.nome || '') && String(x.documento || '') === String(y.documento || '');
}

/** Grava o novo "em nome de quem" na obra e, se a casa tinha o mesmo (ou nada), na casa também, na mesma transação. */
async function gravarNotaEm(ctx, notaEm) {
  const porta = await permissoes.podeFazer('fecharObra', { obra: ctx.obraId });
  if (!porta.ok) {
    aviso(porta.texto || 'Só o titular troca este dado.', { tipo: 'erro' });
    return false;
  }
  const obra = await dados.ler('obras', ctx.obraId);
  if (!obra || obra.removido || obra.situacao === 'fechada') {
    aviso('Esta obra está fechada. No arquivo só dá para ver e completar o que faltou.', { tipo: 'erro' });
    return false;
  }
  const pares = [{ colecao: 'obras', doc: { ...obra, notaEm } }];
  if (obra.casa && dados.idValido(obra.casa)) {
    const casa = await dados.ler('casas', obra.casa);
    const semNada = !casa || !casa.notaEm || (!casa.notaEm.nome && !casa.notaEm.documento);
    if (casa && !casa.removido && (semNada || mesmaNota(casa.notaEm, obra.notaEm))) pares.push({ colecao: 'casas', doc: { ...casa, notaEm } });
  }
  await dados.gravarVarios(pares);
  await sessao.registrar(ctx.obraId, 'trocou em nome de quem saem as notas', `obras/${ctx.obraId}`);
  return true;
}

function abrirFolhaDaNota(ctx, atual) {
  const f = folha({
    titulo: 'Em nome de quem saem as notas',
    conteudo: html`<form data-acao="salvar-nota-em" class="pilha" novalidate>
      <p class="folha-texto">A loja põe na nota o nome e o CPF ou CNPJ que você informar aqui.</p>
      ${campo({ rotulo: 'Nome', nome: 'nome', valor: (atual && atual.nome) || '', maximo: 120, obrigatorio: true, completar: 'name' })}
      ${campo({ rotulo: 'CPF ou CNPJ', nome: 'documento', valor: (atual && atual.documento) || '', maximo: 30, modo: 'numeric' })}
      <p class="campo-erro" data-erro-da-nota hidden>Escreva o nome.</p>
      <div class="folha-acoes">
        ${botao({ rotulo: 'Salvar', envia: true, largo: true })}
        ${botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
      </div>
    </form>`,
    acoes: {
      'salvar-nota-em': async (form, _evento, valores) => {
        const nome = limpo(valores.nome, 120);
        const documento = limpo(valores.documento, 30);
        if (!nome) {
          form.querySelector('[data-erro-da-nota]').hidden = false;
          return;
        }
        if (await gravarNotaEm(ctx, { nome, documento })) {
          f.fechar(true);
          aviso('Dados da nota salvos.', { tipo: 'ok' });
          ctx.atualizar();
        }
      },
    },
  });
}

function secaoDaNota(ctx, notaEm) {
  const troca = trocaANota(ctx);
  const botaoTrocar = troca
    ? botao({ rotulo: notaEm ? 'Trocar os dados da nota' : 'Informar os dados da nota', acao: 'trocar-nota-em', icone: 'lapis', tipo: 'secundario', largo: true })
    : '';
  // Quem tem o cartão liberado vê o cartão para mostrar no balcão, com "Copiar". Quem vê a parte fiscal sem o cartão
  // (o contador, se o titular não liberou) vê só o dado, sem o cartão.
  if (ctx.pode('verCartaoNota')) {
    return html`<div class="pilha-p" data-nota-em>${cartaoDaNota(ctx, notaEm)}${botaoTrocar}</div>`;
  }
  const texto = notaEm ? [notaEm.nome, notaEm.documento].filter(Boolean).join(' · ') : '';
  return html`<div class="pilha-p" data-nota-em>
    <p class="fiscal-nota-em">${texto ? html`Notas em nome de: <strong>${texto}</strong>` : 'Em nome de quem sai a nota ainda não foi informado.'}</p>
    ${botaoTrocar}
  </div>`;
}

function listaDaSituacao(ctx, compras, situacao, comValor) {
  const daSituacao = compras.filter((c) => (c.situacaoFiscal || 'sem-nota') === situacao.id);
  const abre = abreACompra(ctx);
  const corpo = daSituacao.length
    ? lista(daSituacao.map((c) => ({
      titulo: c.lojaNome || 'loja não informada',
      sub: [formatarDia(c.data), nomeDoTipo(c.tipo), situacao.id !== 'com-nota' && abre ? 'toque para anexar a nota' : ''].filter(Boolean).join(' · '),
      lado: comValor ? formatarReais(Number(c.valor) || 0) : '',
      selos: [etiquetaFiscal(c.situacaoFiscal), c.simulado === true ? selo('simulado') : ''].filter(Boolean),
      href: abre ? `#obra-${ctx.obraId}-compra-${c.id}` : undefined,
      dados: { 'compra-fiscal': c.id },
    })))
    : html`<p class="mudo">${situacao.vazio}</p>`;
  return html`<div class="pilha-p" data-situacao="${situacao.id}" data-quantas="${daSituacao.length}">
    <h3 class="fiscal-subtitulo">${situacao.titulo} (${daSituacao.length})</h3>
    ${corpo}
  </div>`;
}

async function renderNotas(ctx) {
  // Sem 'fiscal': o dossiê grava o material dos meses que faltavam, e a tela não pode se redesenhar no meio dele.
  ctx.observar(['compras', 'pagamentos', 'vales', 'equipe', 'obras', 'casas']);
  const notaEm = await notaEmDaObra(ctx.obra, ctx);
  if (!veFiscal(ctx)) {
    if (!ctx.pode('verCartaoNota')) return semFuncao(ctx, 'As notas e o material do mês são de quem gere a obra e do contador.');
    // Quem só tem o cartão liberado (construtor, executor ou projetista): só o cartão, para pedir a nota no balcão.
    ctx.acoes({ 'copiar-nota': acaoCopiarNota(notaEm) });
    return html`<div class="pilha fiscal" data-so-cartao>
      ${secao('Peça a nota em nome de', cartaoDaNota(ctx, notaEm))}
      <p class="mudo">Mostre este cartão no balcão. As compras e o material do mês ficam com quem gere a obra e com o contador.</p>
    </div>`;
  }

  const hoje = tempo.diaLocal();
  const [registros, gerados] = await Promise.all([lerRegistros(ctx.obraId), lerGerados(ctx.obraId)]);
  const meses = mesesParaEscolher({ hoje, meses: mesesComRegistro(registros) });
  let mes = mesEscolhido.get(ctx.obraId);
  if (!meses.includes(mes)) mes = hoje.slice(0, 7);
  const comValor = veValores(ctx);
  const material = materialDoMes({ obra: ctx.obra, ...registros }, mes, { cpf: modoDoCpf(ctx) });
  const comprasDoMes = registros.compras.filter((c) => vale(c) && mesDoInstante(c.data) === mes)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)) || String(a.id).localeCompare(String(b.id)));
  const lembrete = avisoDoMaterialDoMes({ hoje, meses: mesesComRegistro(registros), gerados: ctx.verComo ? gerados.map((g) => ({ ...g, simulado: false })) : gerados });
  const fechada = ctx.obra && ctx.obra.situacao === 'fechada';
  const avisos = material.avisos;

  ctx.acoes({
    'copiar-nota': acaoCopiarNota(notaEm),
    'trocar-nota-em': () => abrirFolhaDaNota(ctx, notaEm),
    'trocar-mes-das-notas': (el) => {
      mesEscolhido.set(ctx.obraId, el.value);
      ctx.atualizar();
    },
    'gerar-dossie': async (el) => {
      const bloco = el.closest('[data-bloco-de-arquivos]');
      const estado = bloco.querySelector('[data-estado-dos-arquivos]');
      estado.innerHTML = nota({ tipo: 'info', texto: 'Montando o dossiê…' }).toString();
      let r;
      try {
        r = await gerarDossieDaObra(ctx.obraId);
      } catch (erro) {
        console.error('Erro ao gerar o dossiê:', erro);
        estado.innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para gerar o dossiê. Tente de novo.' }).toString();
        return;
      }
      if (!r) {
        estado.innerHTML = '';
        return;
      }
      dossiePronto = { chave: chaveDoDossie(ctx), arquivos: r.arquivos };
      if (!bloco.isConnected) {
        ctx.atualizar();
        return;
      }
      bloco.outerHTML = blocoDeArquivos({ qual: 'dossie', pronto: dossiePronto, rotulo: 'Gerar o dossiê de novo' }).toString();
      const enviar = document.querySelector('[data-arquivos-prontos=dossie] [data-acao=enviar-arquivo]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'enviar-arquivo': (el) => enviarArquivo(el, dossieDaTela(ctx), 'Dossiê da obra'),
  });

  const linksDoContador = [
    { titulo: 'Material do mês', sub: 'PDF e CSV com notas, folha e pendências', icone: 'caixaDePapelao', href: `#${rotaFiscal(ctx.obraId, 'material-do-mes')}` },
    { titulo: 'Estimativa de impostos', sub: 'Quem faz é o contador', icone: 'porcento', href: `#${rotaFiscal(ctx.obraId, 'estimativa-de-impostos')}` },
    ctx.pode('convidar') ? { titulo: 'Convidar o contador', sub: 'Ele vê só as notas, a folha e o material do mês', icone: 'convite', href: `#obra-${ctx.obraId}-convidar` } : null,
    { titulo: 'Falar com um contador', sub: 'Contadores de exemplo da rede', icone: 'contador', href: `#${rotaFiscal(ctx.obraId, 'contadores')}`, selos: selo('simulacao') },
  ].filter(Boolean);

  return html`<div class="pilha fiscal" data-fiscal="${mes}">
    ${selosDaObra(ctx.obra).length ? html`<div class="selos">${selosDaObra(ctx.obra)}</div>` : ''}
    ${secao('Em nome de quem saem as notas', secaoDaNota(ctx, notaEm), undefined, 'notaFiscal')}
    ${lembrete ? html`<div data-lembrete-do-material="${lembrete.mes}">${nota({ tipo: 'alerta', titulo: 'Material do mês', texto: `O material de ${mesNaFrase(lembrete.mes)} ainda não foi gerado.` })}</div>` : ''}
    ${secao('Compras do mês', html`<div class="pilha">
      ${escolhaDoMes(meses, mes, 'trocar-mes-das-notas')}
      <p class="mudo pequeno">A compra entra no mês da data da compra.${abreACompra(ctx) ? ' Toque na compra para anexar a foto e os dados da nota.' : ''}</p>
      ${SITUACOES.map((s) => listaDaSituacao(ctx, comprasDoMes, s, comValor))}
    </div>`, undefined, 'caixaDePapelao')}
    ${secao(`Avisos fiscais (${avisos.length})`, avisos.length
    ? html`<ul class="fiscal-itens" data-avisos-fiscais="${avisos.length}">${avisos.map((a) => html`<li data-tipo="${a.tipo}" data-alvo="${a.alvo}">${textoDoItem(a, material, comValor)}</li>`)}</ul>`
    : html`<p class="mudo" data-sem-avisos>Nenhum aviso no mês.</p>`)}
    ${fechada ? secao('Dossiê da obra', html`<div class="pilha-p" data-dossie>
      <p class="mudo">Os meses da obra juntos, em PDF e CSV, para o contador. Os meses já gerados não gastam de novo.</p>
      ${blocoDeArquivos({ qual: 'dossie', pronto: dossieDaTela(ctx), rotulo: dossieDaTela(ctx) ? 'Gerar o dossiê de novo' : 'Gerar o dossiê da obra' })}
    </div>`, undefined, 'pasta') : ''}
    ${secao('Contador', lista(linksDoContador), undefined, 'contador')}
  </div>`;
}

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-fiscal$/,
    titulo: 'Notas e contador',
    simulado: false,
    exemplo: false,
    menu: {
      rotulo: 'Notas e contador',
      sub: 'Em nome de quem, compras, material do mês',
      icone: 'notaFiscal',
      ordem: 40,
      se: (ctx) => ctx.pode('verFiscal') || ctx.pode('verCartaoNota'),
    },
    render: renderNotas,
  },
];
