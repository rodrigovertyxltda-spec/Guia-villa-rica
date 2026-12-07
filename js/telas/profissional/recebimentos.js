// Recebimentos do profissional, em reais: a liberar (7 dias depois da consulta), disponível e pago; a lista por consulta
// (data, Tijolos do app, valor, a parte do profissional, situação); "Sacar por Pix" (simulação: o dinheiro de verdade
// chega com o servidor); a chave Pix fica só neste aparelho e aparece sempre escondida; comprovante de controle em PDF
// ("simulado neste aparelho"). A única linha sobre imposto: "Como declarar o que recebe é com o seu contador."

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import {
  html, botao, nota, secao, lista, etiqueta, aviso, dinheiro, tijolosComIcone, acaoPrincipal, folha, campo, data,
  confirmar,
} from '../../ui.js';
import {
  saldoDeRecebimentos, pedidoDeSaque, marcarSaquePago, validarChavePix, mascararChavePix, TIPOS_DE_CHAVE_PIX,
  NOMES_DOS_TIPOS_DE_CHAVE, NOMES_DAS_SITUACOES,
} from '../../nucleo/recebimentos.js';
import { formatarReais } from '../../nucleo/dinheiro.js';
import { COLECOES, TEXTOS, lerValorDaCobranca, valorParaCampo } from './regras.js';
import {
  bases, cadastroDaConta, podeMexer, semCadastro, recusado, garantirEstilo, seloSimulacao, linhaDoContador, hoje,
} from './comum.js';
import { conferirConsultas } from './consultas.js';

const NOMES_DO_SAQUE = Object.freeze({ pedido: 'Pedido (simulação)', pago: 'Pago (simulação)' });

/** Quando o saldo mudou entre abrir a folha e pedir o saque (outra aba pediu antes, por exemplo). */
export const TEXTO_DO_SALDO_QUE_MUDOU = 'O disponível mudou enquanto você pedia. Confira o valor e peça de novo.';

/** Os recebimentos, os saques e a chave Pix guardada deste cadastro. */
export async function dadosDosRecebimentos(cadastroId) {
  const [recebimentos, saques, chaves] = await Promise.all([
    dados.listar(COLECOES.recebimentos, { onde: { profissional: cadastroId } }),
    dados.listar(COLECOES.saques, { onde: { profissional: cadastroId }, ordem: '-pedidoEm' }),
    dados.listar(COLECOES.chaves, { onde: { profissional: cadastroId } }),
  ]);
  return { recebimentos, saques, chave: chaves[0] || null };
}

/**
 * Pede o saque por Pix (simulação) em UMA transação do banco: os recebimentos e os saques são lidos de novo DENTRO
 * da transação que grava o pedido, e o pedido só entra se ainda couber no disponível. Assim duas abas (ou dois
 * toques) não sacam o mesmo dinheiro duas vezes: a segunda já vê o saque da primeira.
 * A chave inteira vai só para a coleção 'chavesPix' (que o profissional apaga quando quiser); o saque leva a
 * chave mascarada.
 * @param {{id: string}} cadastro o cadastro de profissional
 * @param {string} contaId a conta que pede
 * @param {{valor: number, chave: string, tipo?: string}} pedido valor em centavos
 * @param {{quando?: string, dia?: string}} [momento] o instante e o dia do pedido (js/tempo.js)
 * @returns {Promise<{ok: boolean, erros: {campo: string, texto: string}[], saque: object|null}>}
 */
export async function pedirSaque(cadastro, contaId, pedido, momento = {}) {
  const quando = momento.quando || tempo.agora();
  const dia = momento.dia || hoje();
  const base = { id: dados.novoId(), profissional: cadastro.id, valor: pedido.valor, chave: pedido.chave, tipo: pedido.tipo };
  const { recebimentos, saques } = await dadosDosRecebimentos(cadastro.id);
  const antes = pedidoDeSaque(base, { recebimentos, saques, hoje: dia, quando });
  if (!antes.ok) return { ok: false, erros: antes.erros, saque: null };
  let dentro = null;
  const docChave = {
    id: `chave${cadastro.id}`,
    profissional: cadastro.id,
    conta: contaId,
    tipo: antes.saque.tipoDaChave,
    chave: antes.chave,
    chaveMascarada: antes.saque.chaveMascarada,
  };
  const g = await dados.gravarSeConferir(
    { colecoes: [COLECOES.recebimentos, COLECOES.saques], onde: { profissional: cadastro.id } },
    (porColecao) => {
      dentro = pedidoDeSaque(base, { recebimentos: porColecao[COLECOES.recebimentos], saques: porColecao[COLECOES.saques], hoje: dia, quando });
      return dentro.ok;
    },
    [{ colecao: COLECOES.saques, doc: { ...antes.saque, conta: contaId } }, { colecao: COLECOES.chaves, doc: docChave }],
  );
  if (!g.gravou) {
    const erros = dentro && !dentro.ok && dentro.erros.some((e) => e.campo !== 'valor')
      ? dentro.erros
      : [{ campo: 'valor', texto: TEXTO_DO_SALDO_QUE_MUDOU }];
    return { ok: false, erros, saque: null };
  }
  return { ok: true, erros: [], saque: g.docs[0] };
}

/**
 * Apaga a chave Pix guardada: o documento fica marcado como removido e SEM a chave; os saques antigos já não têm a
 * chave inteira, e os de antes desta versão também perdem a chave inteira (fica a mascarada).
 * @param {{id: string}} cadastro
 * @returns {Promise<void>}
 */
export async function apagarChavePix(cadastro) {
  const [chaves, saques] = await Promise.all([
    dados.listar(COLECOES.chaves, { onde: { profissional: cadastro.id } }),
    dados.listar(COLECOES.saques, { onde: { profissional: cadastro.id } }),
  ]);
  for (const c of chaves) await dados.remover(COLECOES.chaves, c.id, { pessoais: true });
  const comChave = saques.filter((q) => q.chavePix);
  if (comChave.length) {
    await dados.gravarVarios(comChave.map((q) => ({ colecao: COLECOES.saques, doc: { id: q.id }, mudar: (atual) => ({ ...atual, chaveMascarada: atual.chaveMascarada || mascararChavePix(atual.chavePix, atual.tipoDaChave), chavePix: '' }) })));
  }
}

/**
 * O comprovante de controle dos recebimentos, em PDF: simulado neste aparelho, não vale como recibo. A chave Pix sai
 * sempre escondida. Sem cadastro, sai com o resumo zerado. Também é o gerador da lista única de documentos
 * (js/telas/profissional.js, 'comprovante-de-controle-dos-recebimentos').
 * @param {string|null} cadastroId
 * @returns {Promise<{blob: Blob, nome: string, exemplo: false, simulado: true, paginas: number}>}
 */
export async function arquivoDoComprovanteDeControle(cadastroId) {
  const atual = cadastroId ? await dadosDosRecebimentos(cadastroId) : { recebimentos: [], saques: [] };
  const s = saldoDeRecebimentos(atual.recebimentos, atual.saques, hoje());
  const { novoPdf } = await import('../../pdf.js');
  const pdf = await novoPdf({ titulo: 'Comprovante de controle', subtitulo: 'Recebimentos das consultas', exemplo: false, simulado: true });
  pdf.selo(TEXTOS.pdfSimulado);
  pdf.texto(`${TEXTOS.saqueSimulado}.`, { mudo: true });
  pdf.titulo('Resumo');
  pdf.linha('A liberar', formatarReais(s.aLiberar));
  pdf.linha('Disponível para saque', formatarReais(s.disponivel));
  pdf.linha('Saque pedido', formatarReais(s.sacando));
  pdf.linha('Pago', formatarReais(s.pago));
  pdf.titulo('Consultas');
  if (atual.recebimentos.length) {
    pdf.tabela(
      [{ titulo: 'Data' }, { titulo: 'Tijolos do app', alinhar: 'direita' }, { titulo: 'Valor', alinhar: 'direita' }, { titulo: 'Sua parte', alinhar: 'direita' }, { titulo: 'Situação', largura: 1.4 }],
      [...atual.recebimentos].sort((a, b) => String(a.diaDaConsulta).localeCompare(String(b.diaDaConsulta))).map((r) => {
        const st = s.situacoes.get(r.id);
        return [`${data(r.diaDaConsulta)}${r.exemplo ? ' (exemplo)' : ''}`, String(r.tijolosConsumidos), formatarReais(r.valor), formatarReais(r.parteDoProfissional), NOMES_DAS_SITUACOES[st ? st.situacao : 'a-liberar']];
      }),
    );
  } else {
    pdf.texto('Nenhum recebimento ainda.', { mudo: true });
  }
  if (atual.saques.length) {
    pdf.titulo('Saques');
    pdf.tabela(
      [{ titulo: 'Pedido em' }, { titulo: 'Valor', alinhar: 'direita' }, { titulo: 'Chave Pix' }, { titulo: 'Situação' }],
      atual.saques.map((q) => [data(q.pedidoEm), formatarReais(q.valor), q.chaveMascarada || mascararChavePix(q.chavePix, q.tipoDaChave), NOMES_DO_SAQUE[q.situacao] || q.situacao]),
    );
  }
  pdf.espaco(2);
  pdf.texto(TEXTOS.contador, { mudo: true });
  const pronto = pdf.finalizar();
  return { blob: pronto.blob, nome: `comprovante-de-controle-${hoje()}.pdf`, exemplo: false, simulado: true, paginas: pronto.paginas };
}

/** O resumo do saldo (a liberar, disponível, pago) para a página do profissional e para esta tela. */
export function cartoesDoSaldo(saldo) {
  return html`<div class="prof-saldo" data-saldo>
    <div class="prof-saldo-item" data-saldo-item="a-liberar"><span class="mudo pequeno">A liberar</span><strong data-valor>${dinheiro(saldo.aLiberar)}</strong></div>
    <div class="prof-saldo-item" data-saldo-item="disponivel"><span class="mudo pequeno">Disponível</span><strong data-valor>${dinheiro(saldo.disponivel)}</strong></div>
    <div class="prof-saldo-item" data-saldo-item="pago"><span class="mudo pequeno">Pago</span><strong data-valor>${dinheiro(saldo.pago)}</strong></div>
  </div>`;
}

function linhasDosRecebimentos(recebimentos, saldo) {
  return [...recebimentos]
    .sort((a, b) => String(b.diaDaConsulta || '').localeCompare(String(a.diaDaConsulta || '')))
    .map((r) => {
      const s = saldo.situacoes.get(r.id);
      const situacao = s ? s.situacao : 'a-liberar';
      return {
        titulo: `Consulta de ${data(r.diaDaConsulta)}`,
        sub: html`${tijolosComIcone(r.tijolosConsumidos)} · valor ${dinheiro(r.valor)}`,
        lado: dinheiro(r.parteDoProfissional),
        selos: html`${etiqueta(NOMES_DAS_SITUACOES[situacao] || situacao, situacao === 'disponivel' ? 'ok' : 'neutro')}${r.exemplo ? etiqueta('exemplo', 'neutro') : ''}`,
        icone: 'moeda',
        dados: { recebimento: r.id, situacao },
      };
    });
}

export async function renderRecebimentos(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const base = await bases();
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  ctx.observar([COLECOES.recebimentos, COLECOES.saques, COLECOES.chaves]);
  await conferirConsultas(cadastro.id, base);
  const { recebimentos, saques, chave } = await dadosDosRecebimentos(cadastro.id);
  const dia = hoje();
  const saldo = saldoDeRecebimentos(recebimentos, saques, dia);

  ctx.acoes({
    sacar: () => abrirSaque(),
    'pagar-saque': async (el) => {
      const saque = await dados.ler(COLECOES.saques, el.dataset.saque);
      const pago = saque && saque.profissional === cadastro.id ? marcarSaquePago(saque, tempo.agora()) : null;
      if (!pago) return;
      await dados.gravar(COLECOES.saques, pago);
      aviso('Saque marcado como pago (simulação).', { tipo: 'ok' });
    },
    'apagar-chave': async () => {
      if (!chave) return;
      const sim = await confirmar({ titulo: 'Apagar a chave Pix deste aparelho?', texto: 'Para sacar de novo, você escreve a chave outra vez.', sim: 'Apagar', perigo: true });
      if (!sim) return;
      await apagarChavePix(cadastro);
      aviso('Chave Pix apagada deste aparelho.', { tipo: 'ok' });
    },
    comprovante: () => baixarComprovante(),
  });

  function abrirSaque() {
    const porta2 = podeMexer(ctx);
    if (!porta2.ok) {
      aviso(porta2.texto, { tipo: 'erro' });
      return;
    }
    const f = folha({
      titulo: 'Sacar por Pix',
      selos: seloSimulacao(TEXTOS.saqueSimulado),
      conteudo: html`<form class="pilha" data-acao="pedir-saque" data-form-saque novalidate>
        <p>Disponível para saque: <strong data-disponivel>${dinheiro(saldo.disponivel)}</strong></p>
        ${campo({ rotulo: 'Valor do saque, em reais', nome: 'valor', modo: 'decimal', maximo: 16, exemplo: 'Ex.: 100', valor: saldo.disponivel > 0 ? valorParaCampo(saldo.disponivel) : '' })}
        ${campo({ tipo: 'select', rotulo: 'Tipo da chave Pix', nome: 'tipo', valor: chave ? chave.tipo : '', opcoes: [{ valor: '', rotulo: 'Escolha' }, ...TIPOS_DE_CHAVE_PIX.map((t) => ({ valor: t, rotulo: NOMES_DOS_TIPOS_DE_CHAVE[t] }))] })}
        ${campo({ rotulo: 'Chave Pix', nome: 'chave', maximo: 80, completar: 'off', dica: chave ? `Em branco, usa a chave guardada: ${chave.chaveMascarada}` : 'A chave fica só neste aparelho e aparece escondida.' })}
        <p class="campo-erro" data-erro-saque role="alert" hidden></p>
        <p class="mudo pequeno">${TEXTOS.saqueSimulado}.</p>
        <div class="folha-acoes">
          ${botao({ rotulo: 'Pedir o saque', envia: true, largo: true, icone: 'moeda' })}
          ${botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
        </div>
      </form>`,
      acoes: {
        'pedir-saque': async (form, evento, valores) => {
          const erro = form.querySelector('[data-erro-saque]');
          const mostrarErro = (texto) => {
            erro.textContent = texto;
            erro.hidden = false;
          };
          const lido = lerValorDaCobranca(valores.valor, false);
          if (lido.erro || !lido.valor) {
            mostrarErro(lido.erro || 'Escreva o valor do saque.');
            return;
          }
          const usarGuardada = !String(valores.chave || '').trim() && chave;
          const tipo = valores.tipo || (usarGuardada ? chave.tipo : '');
          if (!tipo) {
            mostrarErro('Escolha o tipo da chave Pix.');
            return;
          }
          // Lê, confere e grava na MESMA transação (duas abas não sacam o mesmo disponível).
          const r = await pedirSaque(cadastro, ctx.conta.id, { valor: lido.valor, chave: usarGuardada ? chave.chave : valores.chave, tipo: usarGuardada ? chave.tipo : tipo });
          if (!r.ok) {
            mostrarErro(r.erros.map((e) => e.texto).join(' '));
            return;
          }
          f.fechar(true);
          aviso(`Saque de ${formatarReais(lido.valor)} pedido (simulação).`, { tipo: 'ok' });
        },
      },
    });
  }

  async function baixarComprovante() {
    const { entregarArquivo } = await import('../../compartilhar.js');
    const arquivo = await arquivoDoComprovanteDeControle(cadastro.id);
    await entregarArquivo({ blob: arquivo.blob, nome: arquivo.nome, titulo: 'Comprovante de controle' });
  }

  const linhasDosSaques = saques.map((q) => ({
    titulo: `Saque de ${formatarReais(q.valor)}`,
    sub: `Pedido em ${data(q.pedidoEm)} · chave ${q.chaveMascarada || mascararChavePix(q.chavePix, q.tipoDaChave)}`,
    selos: etiqueta(NOMES_DO_SAQUE[q.situacao] || q.situacao, q.situacao === 'pago' ? 'ok' : 'neutro'),
    icone: 'enviar',
    dados: { saque: q.id, situacao: q.situacao },
  }));
  const pedidos = saques.filter((q) => q.situacao === 'pedido');
  const chaveValida = chave && validarChavePix(chave.chave, chave.tipo).ok;

  return html`<div class="pilha prof-recebimentos" data-prof-recebimentos>
    ${seloSimulacao(TEXTOS.saqueSimulado)}
    ${cartoesDoSaldo(saldo)}
    ${saldo.proximaLiberacao ? html`<p class="mudo pequeno" data-proxima-liberacao>Próxima liberação: ${data(saldo.proximaLiberacao)}. O valor de cada consulta fica a liberar por ${base.rede.consulta.diasParaLiberar} dias.</p>` : ''}
    ${saldo.sacando ? html`<p class="mudo pequeno" data-sacando>Saque pedido: ${dinheiro(saldo.sacando)}.</p>` : ''}
    ${saldo.excedente > 0 ? html`<div data-saque-acima>${nota({ tipo: 'alerta', titulo: 'Os saques passam do que foi liberado.', texto: `São ${formatarReais(saldo.excedente)} a mais. Nenhum saque novo sai até isso ser conferido.` })}</div>` : ''}
    ${acaoPrincipal(botao({ rotulo: 'Sacar por Pix', acao: 'sacar', icone: 'moeda', desligado: saldo.disponivel <= 0 }))}
    ${saldo.disponivel <= 0 ? html`<p class="mudo pequeno" data-sem-disponivel>${saldo.proximaLiberacao ? `Nada disponível para saque agora. Libera em ${data(saldo.proximaLiberacao)}.` : 'Nada disponível para saque agora.'}</p>` : ''}
    ${secao('Por consulta', recebimentos.length
      ? html`<div data-lista-recebimentos>${lista(linhasDosRecebimentos(recebimentos, saldo))}</div>`
      : html`<p class="mudo pequeno" data-sem-recebimentos>Nenhum recebimento ainda. Cada consulta feita entra aqui.</p>`)}
    ${saques.length ? secao('Saques', html`<div class="pilha-p" data-lista-saques>${lista(linhasDosSaques)}
      ${pedidos.map((q) => botao({ rotulo: `Simular o pagamento de ${formatarReais(q.valor)}`, acao: 'pagar-saque', tipo: 'secundario', dados: { saque: q.id } }))}</div>`) : ''}
    ${chaveValida ? secao('Chave Pix', html`<div class="pilha-p" data-chave-guardada>
      <p>Guardada só neste aparelho: <strong data-chave-mascarada>${chave.chaveMascarada}</strong> (${NOMES_DOS_TIPOS_DE_CHAVE[chave.tipo] || ''})</p>
      ${botao({ rotulo: 'Apagar a chave deste aparelho', acao: 'apagar-chave', tipo: 'texto', icone: 'lixeira' })}
    </div>`) : ''}
    ${botao({ rotulo: 'Baixar o comprovante de controle (PDF)', acao: 'comprovante', tipo: 'secundario', icone: 'baixar' })}
    ${nota({ tipo: 'info', texto: 'O comprovante é só para o seu controle: é simulado neste aparelho e não vale como recibo.' })}
    ${linhaDoContador()}
  </div>`;
}
