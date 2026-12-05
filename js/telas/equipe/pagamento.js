// Um pagamento da equipe: valor, cálculo, comprovante do banco, nota fiscal de serviço e recibo.
// Quem vê: quem vê a folha (titular, consultor) e a própria pessoa que recebeu (o executor ligado a ela).
// "Gerar o comprovante" monta o PDF; só depois aparece "Enviar ou salvar o comprovante".
// A pessoa confirma o recebimento aqui (em "ver como", fica "simulado neste aparelho").

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { html, botao, campo, nota, secao, aviso, dinheiro, etiqueta, folha as abrirFolha, lerDinheiro, linhaValor, dataHora, confirmar } from '../../ui.js';
import { anexarNotaDeServico, confirmarRecebimento, pessoaRemovida, AVISO_PESSOA_REMOVIDA, AVISO_PAGAR_PESSOAS } from '../../nucleo/folha.js';
import {
  lerDaObra, exigir, registroDoHistorico, NOME_DA_FORMA, OBSERVADAS, semAcesso, naoAchado, textoDoPeriodo,
  etiquetaDoRecibo, seloSimulado, rotaDaEquipe, rota, centavosParaCampo, frase,
} from './comum.js';
import { blocoDoComprovante, acoesDoComprovante, anexarArquivo } from './remessa.js';

/** O pagamento é da pessoa que está agindo (o executor ligado a essa pessoa da equipe)? */
export function pagamentoMeu(ctx, pagamento) {
  const eu = ctx.atuante && ctx.atuante.membro ? ctx.atuante.membro.equipe : null;
  return Boolean(eu && pagamento && pagamento.pessoa === eu);
}

/** Arquivo anexado, para abrir: foto aparece na tela; PDF e outros abrem por um link. */
async function arquivoNaTela(id, rotulo) {
  if (!id) return '';
  const [endereco, info] = await Promise.all([dados.enderecoDoArquivo(id).catch(() => null), dados.infoArquivo(id).catch(() => null)]);
  if (!endereco) return html`<p class="mudo pequeno">Arquivo não encontrado neste aparelho.</p>`;
  if (info && /^image\//.test(info.tipo || '')) return html`<img class="equipe-anexo" src="${endereco}" alt="${rotulo}">`;
  return html`<a class="botao botao-secundario botao-largo" href="${endereco}" target="_blank" rel="noopener" download="${(info && info.nome) || 'anexo'}"><span>Abrir ${rotulo}</span></a>`;
}

/** Grava a confirmação de recebimento (com o histórico). */
export async function gravarRecebimento(ctx, pagamentoId) {
  if (!(await exigir(ctx, 'confirmarRecebimento'))) return false;
  const pagamento = await lerDaObra('pagamentos', pagamentoId, ctx.obraId);
  if (!pagamento || pagamento.removido) {
    aviso('Esse pagamento não está mais neste aparelho.', { tipo: 'erro' });
    return false;
  }
  // O executor só confirma o próprio pagamento; quem paga a equipe registra a confirmação que faltava.
  if (!pagamentoMeu(ctx, pagamento) && !ctx.pode('verFolha')) {
    aviso('Só a pessoa que recebeu confirma este pagamento.', { tipo: 'erro' });
    return false;
  }
  if (pagamento.situacao !== 'pago' || pagamento.recebimentoConfirmado === true) return true;
  const novo = confirmarRecebimento(pagamento, { agora: tempo.agora() });
  const texto = pagamentoMeu(ctx, pagamento) ? `confirmou que recebeu ${dinheiro(pagamento.valor)}` : `registrou que a pessoa confirmou o recebimento de ${dinheiro(pagamento.valor)}`;
  await dados.gravarVarios([
    { colecao: 'pagamentos', doc: novo },
    registroDoHistorico(ctx, texto, `pagamentos/${pagamento.id}`),
  ]);
  return true;
}

function abrirFolhaDaNota(ctx, pagamento) {
  let arquivo = pagamento.nota && pagamento.nota.arquivo ? pagamento.nota.arquivo : null;
  const atual = pagamento.nota || {};
  const f = abrirFolha({
    titulo: 'Nota fiscal de serviço',
    conteudo: html`<form data-acao="salvar-nota" class="pilha" novalidate>
      <p class="mudo">A nota de quem recebeu. Tudo é opcional: número, valor ou o arquivo.</p>
      ${campo({ nome: 'numero', rotulo: 'Número da nota', valor: atual.numero || '', maximo: 40 })}
      ${campo({ nome: 'valor', rotulo: 'Valor da nota (R$)', modo: 'decimal', exemplo: '0,00', valor: centavosParaCampo(atual.valor) })}
      <p class="mudo pequeno" data-nome-do-anexo="nota">${arquivo ? 'Arquivo da nota anexado.' : 'Nenhum arquivo anexado.'}</p>
      ${botao({ rotulo: 'Anexar o arquivo da nota', acao: 'anexar-nota', tipo: 'secundario', icone: 'documento', largo: true })}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: 'Salvar a nota', envia: true, largo: true, icone: 'certo' })}
    </form>`,
    acoes: {
      'anexar-nota': async () => {
        const id = await anexarArquivo('nota-de-servico', () => exigir(ctx, 'anexarNota'));
        if (!id) return;
        arquivo = id;
        const onde = f.raiz.querySelector('[data-nome-do-anexo=nota]');
        if (onde) onde.textContent = 'Arquivo da nota anexado.';
      },
      'salvar-nota': async (form, _e, valores) => {
        const erro = form.querySelector('[data-erro]');
        erro.hidden = true;
        let valor;
        if (valores.valor) {
          valor = lerDinheiro(valores.valor);
          if (valor === null) {
            erro.textContent = 'Valor da nota não entendido. Escreva só o número, como 350,00.';
            erro.hidden = false;
            return;
          }
        }
        if (!valores.numero && valor === undefined && !arquivo) {
          erro.textContent = 'Escreva o número, o valor ou anexe o arquivo da nota.';
          erro.hidden = false;
          return;
        }
        if (!(await exigir(ctx, 'anexarNota'))) return;
        const fresco = await lerDaObra('pagamentos', pagamento.id, ctx.obraId);
        if (!fresco || fresco.situacao !== 'pago') return;
        const novo = anexarNotaDeServico(fresco, { numero: valores.numero, valor, arquivo }, { agora: tempo.agora() });
        await dados.gravarVarios([
          { colecao: 'pagamentos', doc: novo },
          registroDoHistorico(ctx, 'anexou a nota fiscal de serviço de um pagamento', `pagamentos/${pagamento.id}`),
        ]);
        f.fechar(true);
        aviso('Nota de serviço salva.', { tipo: 'ok' });
      },
    },
  });
  return f;
}

async function renderPagamento(ctx, obraId, pagamentoId) {
  ctx.observar(OBSERVADAS);
  const veFolha = ctx.pode('verFolha');
  if (!veFolha && !ctx.pode('verProprioPagamento')) return semAcesso(ctx, 'Os pagamentos da equipe são de quem paga e de quem recebeu.');
  const pagamento = await lerDaObra('pagamentos', pagamentoId, obraId);
  if (!pagamento || pagamento.removido) return naoAchado(ctx, 'Pagamento não encontrado');
  const meu = pagamentoMeu(ctx, pagamento);
  // O executor vê só o próprio pagamento: o de outra pessoa é como se não existisse.
  if (!veFolha && !meu) return naoAchado(ctx, 'Pagamento não encontrado');
  const pessoa = await dados.ler('equipe', pagamento.pessoa);
  const pago = pagamento.situacao === 'pago';
  const linhas = pagamento.linhas || [];
  const podeConfirmar = pago && pagamento.recebimentoConfirmado !== true && ctx.pode('confirmarRecebimento') && (meu || veFolha);
  const podeAnexar = pago && veFolha && ctx.pode('anexarNota');
  const [comprovante, arquivoDaNota] = await Promise.all([
    veFolha ? arquivoNaTela(pagamento.comprovante, 'o comprovante do banco') : '',
    veFolha && pagamento.nota ? arquivoNaTela(pagamento.nota.arquivo, 'o arquivo da nota') : '',
  ]);

  ctx.mostrar(html`
    <section class="cartao" data-pagamento="${pagamento.id}">
      <header class="cartao-topo"><div class="cartao-titulos">
        <h3>${meu ? 'O seu pagamento' : (pessoa && pessoa.nome) || 'pessoa da equipe'}</h3>
        <p class="mudo">${textoDoPeriodo(pagamento.periodo)}</p>
      </div><div class="selos">${etiquetaDoRecibo(pagamento)} ${seloSimulado(pagamento)}</div></header>
      <div class="cartao-corpo pilha-p">
        <p class="equipe-valor-grande" data-valor-do-pagamento="${pagamento.valor}">${dinheiro(pagamento.valor)}</p>
        ${pessoaRemovida(pessoa) ? html`<p>${etiqueta(AVISO_PESSOA_REMOVIDA, 'perigo')}</p>` : ''}
        <ul class="equipe-calculo" data-calculo>
          ${linhas.filter((l) => Number(l.valor) > 0 || linhas.length === 1).map((l) => html`<li>${NOME_DA_FORMA[l.forma] || 'Combinado'}: ${l.base} = ${dinheiro(Number(l.valor) || 0)}</li>`)}
          ${Number(pagamento.vales) > 0 ? html`<li>vale descontado: -${dinheiro(Number(pagamento.vales))}</li>` : ''}
        </ul>
        ${pago ? linhaValor('Pago em', dataHora(pagamento.pagoEm)) : ''}
        ${pago && pagamento.pagoPorNome && veFolha ? linhaValor('Marcado por', pagamento.pagoPorNome) : ''}
        ${pago ? html`<p class="mudo pequeno">${pagamento.recebimentoConfirmado === true ? 'Com recibo: a pessoa confirmou que recebeu.' : 'Sem recibo: pago, e a pessoa ainda não confirmou.'} ${seloSimulado(pagamento, ['recebimentoConfirmado'])}</p>` : ''}
      </div>
    </section>
    ${podeConfirmar ? html`<div class="pilha-p" data-confirmar-recebimento>
      ${meu ? html`<p>Recebeu este valor? Confirme aqui: o pagamento passa a ser "com recibo".</p>` : html`<p class="mudo">Se a pessoa confirmou por fora (recibo assinado, mensagem), registre aqui.</p>`}
      ${botao({ rotulo: meu ? 'Confirmar que recebi' : 'Registrar que a pessoa confirmou', acao: 'confirmar-recebimento', icone: 'certo', largo: true, tipo: meu ? 'primario' : 'secundario' })}
    </div>` : ''}
    ${pago ? secao('Comprovante', html`<div class="pilha-p">
      <p class="mudo pequeno">"Comprovante de controle da obra": gerado por quem pagou; não substitui recibo assinado.</p>
      ${blocoDoComprovante()}
    </div>`) : ''}
    ${veFolha && pago ? secao('Anexos', html`<div class="pilha-p" data-anexos>
      <p class="rotulo">Comprovante do banco</p>
      ${pagamento.comprovante ? comprovante : html`<p class="mudo pequeno">Nenhum comprovante do banco anexado.</p>`}
      ${podeAnexar ? botao({ rotulo: pagamento.comprovante ? 'Trocar o comprovante do banco' : 'Anexar comprovante do banco', acao: 'anexar-comprovante', tipo: 'secundario', icone: 'documento', largo: true }) : ''}
      <p class="rotulo">Nota fiscal de serviço</p>
      ${pagamento.nota ? html`<div data-nota-de-servico>
        ${pagamento.nota.numero ? linhaValor('Número', pagamento.nota.numero) : ''}
        ${typeof pagamento.nota.valor === 'number' ? linhaValor('Valor da nota', dinheiro(pagamento.nota.valor)) : ''}
        ${pagamento.nota.arquivo ? arquivoDaNota : ''}
      </div>` : html`<p class="mudo pequeno">Nenhuma nota de serviço anexada.</p>`}
      ${podeAnexar ? botao({ rotulo: pagamento.nota ? 'Trocar a nota de serviço' : 'Anexar nota de serviço', acao: 'anexar-nota', tipo: 'secundario', icone: 'documento', largo: true }) : ''}
    </div>`) : ''}
    ${veFolha ? nota({ tipo: 'alerta', texto: frase(AVISO_PAGAR_PESSOAS) }) : ''}
    <div class="pilha-p">
      ${veFolha ? botao({ rotulo: 'Pagamentos feitos', href: `#${rota(ctx, 'equipe', 'pagamentos')}`, tipo: 'secundario', largo: true }) : ''}
      ${botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(obraId)}`, tipo: 'texto', largo: true })}
    </div>`);

  ctx.acoes({
    ...acoesDoComprovante(obraId, pagamento.id),
    'confirmar-recebimento': async () => {
      if (!meu) {
        const ok = await confirmar({ titulo: 'Registrar o recebimento', texto: 'Só registre se a pessoa confirmou que recebeu este valor.', sim: 'Registrar' });
        if (!ok) return;
      }
      if (await gravarRecebimento(ctx, pagamento.id)) aviso('Pronto: agora está "com recibo".', { tipo: 'ok' });
    },
    'anexar-comprovante': async () => {
      const id = await anexarArquivo('comprovante', () => exigir(ctx, 'anexarNota'));
      if (!id) return;
      const fresco = await lerDaObra('pagamentos', pagamento.id, obraId);
      if (!fresco || fresco.situacao !== 'pago') return;
      await dados.gravarVarios([
        { colecao: 'pagamentos', doc: { ...fresco, comprovante: id, atualizadoEm: tempo.agora() } },
        registroDoHistorico(ctx, 'anexou o comprovante do banco de um pagamento', `pagamentos/${pagamento.id}`),
      ]);
      aviso('Comprovante do banco anexado.', { tipo: 'ok' });
    },
    'anexar-nota': () => { abrirFolhaDaNota(ctx, pagamento); },
  });
  return undefined;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe-pagamento-([a-z0-9]+)$/, titulo: 'Pagamento', simulado: false, exemplo: false, render: renderPagamento },
];
