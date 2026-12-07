// Remessa da equipe: quem recebe, quanto, o cálculo e a chave Pix de cada um (com botão de copiar, só para quem
// pode ver CPF e Pix), as medições que ainda esperam confirmação e o "pago" (com o comprovante do banco e a nota
// fiscal de serviço, opcionais). Marcar "pago" grava o pagamento, o percentual pago dos combinados por medição e o
// desconto dos vales em UMA transação; depois o app gera o comprovante em PDF e só então mostra "Enviar".
// Abre pela tela da equipe e pelo fechamento de sexta (rotaDaRemessa).

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import {
  html, botao, campo, lista, nota, secao, aviso, dinheiro, etiqueta, folha as abrirFolha, copiar, escolherArquivo,
  reduzirImagem, lerDinheiro, lerNumero, cartao, dataCurta, comoFunciona, vazio,
} from '../../ui.js';
import { vale, porId } from '../../nucleo/modelo.js';
import {
  linhasDaRemessa, linhasDoCalculo, montarPagamento, marcarPago, aPagarSubstituidos, notaDeServico, AVISO_PAGAR_PESSOAS, AVISO_REGISTRADO,
} from '../../nucleo/folha.js';
import { confirmarMedicao } from '../../nucleo/medicoes.js';
import { formatarDiaCurto } from '../../nucleo/datas.js';
import { entregarArquivo } from '../../compartilhar.js';
import { arquivoDoComprovante } from './comprovante.js';
import {
  rota, lerEquipe, folhaDaObra, exigir, registroDoHistorico, quemAge, nomeDaEtapa, OBSERVADAS, semAcesso,
  medicoesQueMexemNaFolha, combinadosSemValor, textoDoPeriodo, etiquetaDoRecibo, seloSimulado, nomeDeAnexo,
  LIMITE_DE_ARQUIVO, rotaDaEquipe, frase,
} from './comum.js';

// ───────────────────────── anexos ─────────────────────────

/**
 * Escolhe um arquivo (foto, galeria ou PDF), reduz a foto e guarda. Devolve o id do arquivo, ou null.
 * A escolha abre logo no toque (o iPhone não abre a escolha de arquivo depois de uma espera); a porta
 * (podeFazer) é conferida depois da escolha e antes de gravar.
 * @param {string} prefixo começo do nome do arquivo guardado (só com a data depois)
 * @param {() => Promise<boolean>} porta confere, na hora de gravar, se a pessoa pode
 */
export async function anexarArquivo(prefixo, porta) {
  const arquivo = await escolherArquivo({ aceita: 'image/*,application/pdf' });
  if (!arquivo) return null;
  if (arquivo.size > LIMITE_DE_ARQUIVO) {
    aviso('Arquivo grande demais: o limite é 20 MB.', { tipo: 'erro' });
    return null;
  }
  if (!(await porta())) return null;
  const pronto = /^image\//.test(arquivo.type || '') ? await reduzirImagem(arquivo) : arquivo;
  return dados.gravarArquivo(pronto, { nome: nomeDeAnexo(prefixo, pronto) });
}

// ───────────────────────── pagar ─────────────────────────

/**
 * Marca "pago" o valor que a folha de hoje deve a uma pessoa. Confere de novo, na hora, a permissão e o valor
 * (se mudou desde que a tela abriu, não paga e avisa). Grava pagamento, combinados, vales e histórico juntos.
 * @param {object} ctx
 * @param {{pessoaId: string, valorVisto: number, comprovante?: string|null, nota?: object|null}} o
 * @returns {Promise<object|null>} o pagamento gravado, ou null
 */
export async function pagar(ctx, o) {
  if (!(await exigir(ctx, 'pagarEquipe'))) return null;
  const base = await lerEquipe(ctx.obraId);
  const obra = (await dados.ler('obras', ctx.obraId)) || ctx.obra;
  const folha = folhaDaObra(base, obra);
  const calculo = folha.pessoas.find((p) => p.pessoa === o.pessoaId);
  if (!calculo || !calculo.calculada || calculo.bruto <= 0) {
    aviso('Não há valor a pagar para esta pessoa agora.', { tipo: 'erro' });
    return null;
  }
  if (calculo.valor !== o.valorVisto) {
    aviso(`O valor mudou desde que a tela abriu: agora é ${dinheiro(calculo.valor)}. Confira e marque de novo.`, { tipo: 'erro' });
    return null;
  }
  const agora = tempo.agora();
  const quem = quemAge(ctx);
  // Se o fechamento da semana já lançou o "a pagar" desta pessoa neste período, é esse registro que vira "pago".
  // Os outros "a pagar" dela até este período saem (o que eles traziam está no cálculo de agora).
  const aPagar = base.pagamentos.find((p) => vale(p) && p.pessoa === o.pessoaId && p.situacao === 'a-pagar'
    && p.periodo && p.periodo.ate === calculo.periodo.ate);
  const novoId = aPagar ? () => aPagar.id : dados.novoId;
  const pagamento = montarPagamento(calculo, { obra: ctx.obraId, periodo: calculo.periodo, novoId, agora });
  const r = marcarPago({ pagamento, combinados: base.combinados, vales: base.vales }, { agora, comprovante: o.comprovante || null, nota: o.nota || null });
  const pago = { ...r.pagamento, pagoPor: quem.id, pagoPorNome: quem.nome };
  const substituidos = aPagarSubstituidos(base.pagamentos, pago);
  const nome = calculo.nome || 'pessoa da equipe';
  // Pagamentos "pago" desta pessoa que o cálculo já conhecia. A conferência e a gravação ficam na mesma
  // transação: se outra aba pagou esta pessoa depois que o cálculo foi feito (um "pago" novo, ou o mesmo
  // "a pagar" virou "pago"), esta não grava nada (não paga duas vezes).
  const pagosConhecidos = new Set(base.pagamentos.filter((p) => vale(p) && p.pessoa === o.pessoaId && p.situacao === 'pago').map((p) => p.id));
  const r2 = await dados.gravarSeConferir(
    { colecao: 'pagamentos', onde: (p) => p.obra === ctx.obraId && p.pessoa === o.pessoaId },
    (docs) => !docs.some((p) => !p.removido && p.situacao === 'pago' && !pagosConhecidos.has(p.id)),
    [
      { colecao: 'pagamentos', doc: pago },
      ...substituidos.map((s) => ({
        colecao: 'pagamentos',
        doc: { id: s.id },
        mudar: (atual) => (atual.situacao === 'a-pagar' && !atual.removido
          ? { ...atual, removido: true, removidoEm: agora, substituidoPor: pago.id } : null),
      })),
      ...r.combinados.map((doc) => ({ colecao: 'combinados', doc })),
      ...r.vales.map((doc) => ({ colecao: 'vales', doc })),
      registroDoHistorico(ctx, `marcou pago: ${nome}, ${dinheiro(pago.valor)} (${textoDoPeriodo(pago.periodo)})`, `pagamentos/${pago.id}`),
    ],
  );
  if (!r2.gravou) {
    aviso('Esta pessoa acabou de ser paga (talvez em outra aba). Confira a remessa.', { tipo: 'erro' });
    return null;
  }
  return r2.docs[0];
}

/** Bloco "comprovante": gera o PDF e só então mostra "Enviar" (o compartilhamento precisa vir logo depois de um toque). */
export function blocoDoComprovante(rotulo = 'Gerar o comprovante') {
  return html`<div class="pilha-p" data-comprovante>
    <div data-estado-do-comprovante></div>
    ${botao({ rotulo, acao: 'gerar-comprovante', icone: 'documento', largo: true })}
  </div>`;
}

/**
 * Liga o bloco do comprovante: o toque em "Gerar" monta o PDF; depois aparece "Enviar ou salvar o comprovante".
 * @param {(acao: object) => void} ligar ctx.acoes ou o mapa de ações da folha
 * @returns {object} as ações
 */
export function acoesDoComprovante(obraId, pagamentoId) {
  let pronto = null;
  return {
    'gerar-comprovante': async (el) => {
      const caixa = el.closest('[data-comprovante]');
      const estado = caixa.querySelector('[data-estado-do-comprovante]');
      el.disabled = true;
      estado.innerHTML = nota({ tipo: 'info', texto: 'Montando o comprovante…' }).toString();
      try {
        pronto = await arquivoDoComprovante(typeof pagamentoId === 'function' ? pagamentoId() : pagamentoId, { obraId });
      } catch (erro) {
        console.error('Erro ao montar o comprovante:', erro);
        el.disabled = false;
        estado.innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para montar o comprovante. Tente de novo.' }).toString();
        return;
      }
      estado.innerHTML = html`<div data-comprovante-pronto>${nota({ tipo: 'ok', texto: `Comprovante pronto: ${pronto.nome}` })}</div>`.toString();
      el.outerHTML = botao({ rotulo: 'Enviar ou salvar o comprovante', acao: 'enviar-comprovante', icone: 'compartilhar', largo: true }).toString();
      const enviar = caixa.querySelector('[data-acao=enviar-comprovante]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'enviar-comprovante': async (el) => {
      if (!pronto) return;
      const estado = el.closest('[data-comprovante]').querySelector('[data-estado-do-comprovante]');
      const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: 'Comprovante de controle da obra', avisar: false });
      if (r.como === 'indisponivel') {
        estado.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
      } else if (r.como !== 'desistiu') {
        estado.innerHTML = html`<div data-arquivo-entregue>${nota({ tipo: 'ok', texto: r.como === 'baixado' ? 'Comprovante salvo.' : 'Comprovante enviado.' })}</div>`.toString();
      }
    },
  };
}

function abrirFolhaDePagar(ctx, linha) {
  const anexos = { comprovante: null, nota: null };
  let pagamentoId = null;
  const nome = linha.nome || 'pessoa da equipe';
  const comprovante = acoesDoComprovante(ctx.obraId, () => pagamentoId);
  const f = abrirFolha({
    titulo: `Pagar ${nome}`,
    conteudo: html`<form data-acao="confirmar-pago" class="pilha" novalidate data-folha-pagar="${linha.pessoa}">
      <p class="equipe-valor-grande" data-valor-a-pagar="${linha.valor}">${dinheiro(linha.valor)}</p>
      ${linha.aviso ? html`<p>${etiqueta(linha.aviso, 'perigo')}</p>` : ''}
      <ul class="equipe-calculo">${linha.calculo.map((t) => html`<li>${t}</li>`)}</ul>
      <p class="mudo pequeno">O app não movimenta dinheiro: pague por fora (Pix, dinheiro) e marque aqui.</p>
      <div class="pilha-p">
        <p class="rotulo">Comprovante do banco (opcional)</p>
        <p class="mudo pequeno" data-nome-do-anexo="comprovante">Nenhum arquivo anexado.</p>
        ${botao({ rotulo: 'Anexar comprovante do banco', acao: 'anexar-comprovante', tipo: 'secundario', icone: 'documento', largo: true })}
      </div>
      <fieldset class="equipe-grupo">
        <legend>Nota fiscal de serviço de quem recebeu (opcional)</legend>
        ${campo({ nome: 'notaNumero', rotulo: 'Número da nota', maximo: 40 })}
        ${campo({ nome: 'notaValor', rotulo: 'Valor da nota (R$)', modo: 'decimal', exemplo: '0,00' })}
        <p class="mudo pequeno" data-nome-do-anexo="nota">Nenhum arquivo anexado.</p>
        ${botao({ rotulo: 'Anexar o arquivo da nota', acao: 'anexar-nota', tipo: 'secundario', icone: 'documento', largo: true })}
      </fieldset>
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: linha.valor > 0 ? `Confirmar: paguei ${dinheiro(linha.valor)}` : 'Confirmar: o vale cobre tudo', envia: true, largo: true, icone: 'certo' })}
    </form>`,
    acoes: {
      ...comprovante,
      'anexar-comprovante': async () => {
        const id = await anexarArquivo('comprovante', () => exigir(ctx, 'pagarEquipe'));
        if (!id) return;
        anexos.comprovante = id;
        const onde = f.raiz.querySelector('[data-nome-do-anexo=comprovante]');
        if (onde) onde.textContent = 'Comprovante do banco anexado.';
      },
      'anexar-nota': async () => {
        const id = await anexarArquivo('nota-de-servico', () => exigir(ctx, 'pagarEquipe'));
        if (!id) return;
        anexos.nota = id;
        const onde = f.raiz.querySelector('[data-nome-do-anexo=nota]');
        if (onde) onde.textContent = 'Arquivo da nota anexado.';
      },
      'confirmar-pago': async (form, _evento, valores) => {
        const erro = form.querySelector('[data-erro]');
        erro.hidden = true;
        let valorDaNota;
        if (valores.notaValor) {
          valorDaNota = lerDinheiro(valores.notaValor);
          if (valorDaNota === null) {
            erro.textContent = 'Valor da nota não entendido. Escreva só o número, como 350,00.';
            erro.hidden = false;
            return;
          }
        }
        const notaPronta = notaDeServico({ numero: valores.notaNumero, valor: valorDaNota, arquivo: anexos.nota });
        const pago = await pagar(ctx, { pessoaId: linha.pessoa, valorVisto: linha.valor, comprovante: anexos.comprovante, nota: notaPronta });
        if (!pago) {
          f.fechar(null);
          return;
        }
        pagamentoId = pago.id;
        f.raiz.innerHTML = html`<div class="pilha" data-pago="${pago.id}">
          ${nota({ tipo: 'ok', titulo: 'Pago.', texto: html`${nome}: ${dinheiro(pago.valor)} (${textoDoPeriodo(pago.periodo)}). Fica "sem recibo" até a pessoa confirmar que recebeu.` })}
          ${pago.simulado ? html`<p>${seloSimulado(pago)}</p>` : ''}
          ${blocoDoComprovante()}
          ${botao({ rotulo: 'Ver o pagamento', href: `#${rota(ctx, 'equipe', 'pagamento', pago.id)}`, tipo: 'secundario', largo: true, acao: 'ver-pagamento' })}
          ${botao({ rotulo: 'Fechar', acao: 'fechar-folha', tipo: 'texto', largo: true })}
        </div>`.toString();
        const gerar = f.raiz.querySelector('[data-acao=gerar-comprovante]');
        if (gerar) gerar.focus({ preventScroll: true });
      },
      'ver-pagamento': () => {
        f.fechar(null);
        if (pagamentoId) ctx.ir(rota(ctx, 'equipe', 'pagamento', pagamentoId));
      },
    },
  });
  return f;
}

// ───────────────────────── confirmar medição ─────────────────────────

/**
 * Confirma (e, se quiser, corrige) uma medição. Quem confirma é o titular ou o consultor. Se corrigir, o cronograma
 * é corrigido junto (mesma transação).
 */
export async function confirmarMedicaoDaFolha(ctx, medicaoId, percentual) {
  if (!(await exigir(ctx, 'confirmarMedicao'))) return false;
  const medicao = await dados.ler('medicoes', medicaoId);
  if (!medicao || medicao.removido || medicao.obra !== ctx.obraId || medicao.confirmadaPor) {
    aviso('Esta medição já foi confirmada ou não existe mais.', { tipo: 'info' });
    return false;
  }
  const etapa = medicao.etapa ? await dados.ler('etapas', medicao.etapa) : null;
  const quem = quemAge(ctx);
  const r = confirmarMedicao(medicao, etapa && !etapa.removido ? etapa : null, { por: quem.id, agora: tempo.agora(), percentual });
  const pares = [{ colecao: 'medicoes', doc: r.medicao }];
  // O cronograma muda só no percentual e na situação, sobre o que está gravado agora.
  if (r.corrigida && r.etapa) {
    pares.push({ colecao: 'etapas', doc: { id: r.etapa.id }, mudar: (atual) => ({ ...atual, percentual: r.etapa.percentual, situacao: r.etapa.situacao }) });
  }
  const texto = r.corrigida
    ? `confirmou a medição de ${(etapa && etapa.nome) || 'etapa'} corrigindo para ${r.medicao.percentual}%`
    : `confirmou a medição de ${(etapa && etapa.nome) || 'etapa'} em ${r.medicao.percentual}%`;
  pares.push(registroDoHistorico(ctx, texto, `medicoes/${medicao.id}`));
  await dados.gravarVarios(pares);
  return true;
}

function abrirFolhaDeMedicao(ctx, medicao, etapaNome) {
  const f = abrirFolha({
    titulo: 'Confirmar medição',
    conteudo: html`<form data-acao="confirmar" class="pilha" novalidate data-folha-medicao="${medicao.id}">
      <p class="folha-texto">${etapaNome}</p>
      <p class="mudo">Confirmada, a medição entra na folha de quem trabalha por empreitada ou por m² nesta etapa. Se corrigir, o cronograma é corrigido junto.</p>
      ${campo({ nome: 'percentual', rotulo: 'Percentual medido (%)', modo: 'numeric', valor: String(medicao.percentual ?? ''), dica: 'Só a foto de conclusão leva a 100%.' })}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: 'Confirmar medição', envia: true, largo: true, icone: 'certo' })}
    </form>`,
    acoes: {
      confirmar: async (form, _e, valores) => {
        const erro = form.querySelector('[data-erro]');
        const n = lerNumero(valores.percentual);
        if (n === null || n < 0 || n > 100) {
          erro.textContent = 'Escreva um percentual de 0 a 100.';
          erro.hidden = false;
          return;
        }
        if (n === 100 && medicao.percentual !== 100) {
          erro.textContent = '100% só com a foto de conclusão.';
          erro.hidden = false;
          return;
        }
        const ok = await confirmarMedicaoDaFolha(ctx, medicao.id, n);
        if (ok) {
          f.fechar(true);
          aviso('Medição confirmada.', { tipo: 'ok' });
        }
      },
    },
  });
  return f;
}

// ───────────────────────── tela: remessa ─────────────────────────

function linhaDaRemessa(ctx, l, calculo, verPix, podePagar) {
  return html`<li class="cartao equipe-remessa" data-remessa-de="${l.pessoa}">
    <div class="equipe-remessa-topo">
      <div class="equipe-remessa-nome">
        <h3>${l.nome || 'Sem nome'}</h3>
        ${l.funcao ? html`<p class="mudo pequeno">${l.funcao}</p>` : ''}
        ${l.aviso ? html`<p>${etiqueta(l.aviso, 'perigo')}</p>` : ''}
      </div>
      <strong class="equipe-valor" data-valor="${l.valor}">${dinheiro(l.valor)}</strong>
    </div>
    <p class="mudo pequeno">Período ${textoDoPeriodo(calculo ? calculo.periodo : null)}</p>
    <ul class="equipe-calculo" data-calculo>${l.calculo.map((t) => html`<li>${t}</li>`)}</ul>
    ${l.valor === 0 ? html`<p class="mudo pequeno">O vale cobre o valor desta semana: marcar "pago" desconta o vale.</p>` : ''}
    ${verPix
    ? (l.pix
      ? html`<div class="equipe-pix" data-pix-de="${l.pessoa}"><span class="rotulo">Chave Pix</span><code class="equipe-chave">${l.pix}</code>
          ${botao({ rotulo: 'Copiar a chave Pix', acao: 'copiar-pix', tipo: 'secundario', icone: 'copiar', dados: { pessoa: l.pessoa }, largo: true })}</div>`
      : html`<p class="mudo pequeno" data-sem-pix>Chave Pix não informada.</p>`)
    : html`<p class="mudo pequeno">A chave Pix só aparece para quem tem a permissão de ver CPF e Pix.</p>`}
    ${podePagar ? botao({ rotulo: 'Marcar pago', acao: 'pagar', icone: 'certo', tipo: 'secundario', dados: { pessoa: l.pessoa }, largo: true }) : ''}
  </li>`;
}

async function renderRemessa(ctx, obraId) {
  ctx.observar(OBSERVADAS);
  if (!ctx.pode('verFolha')) return semAcesso(ctx, 'A remessa é de quem paga a equipe: o titular e o consultor.');
  const base = await lerEquipe(obraId);
  const folha = folhaDaObra(base, ctx.obra);
  const linhas = linhasDaRemessa(folha, base.equipe);
  const calculos = new Map(folha.pessoas.map((p) => [p.pessoa, p]));
  const verPix = ctx.pode('verCpfPix');
  const podePagar = ctx.pode('pagarEquipe');
  const podeConfirmar = ctx.pode('confirmarMedicao');
  const medicoes = medicoesQueMexemNaFolha(base);
  const etapas = porId(base.etapas);
  const locais = porId(base.locais);
  const semValor = combinadosSemValor(base);
  const pessoas = porId(base.equipe);
  const registrados = base.ativos.filter((p) => p.registrado === true);
  const pagosAgora = base.pagamentos
    .filter((p) => vale(p) && p.situacao === 'pago' && p.periodo && p.periodo.ate >= folha.periodo.ate)
    .sort((a, b) => String(b.pagoEm || '').localeCompare(String(a.pagoEm || '')));
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  // Quem não tem nada a receber porque a medição ficou abaixo do que já foi pago: a linha aparece, com valor zero.
  const abaixoDoPago = folha.pessoas.filter((p) => p.calculada && p.bruto <= 0 && p.linhas.some((l) => l.abaixoDoPago === true));
  // A chave Pix fica só na memória desta tela, para o botão de copiar (não vai para atributo nem para o console).
  const pixPorPessoa = new Map(verPix ? linhas.map((l) => [l.pessoa, l.pix]) : []);
  const medicoesPorId = new Map(medicoes.map((m) => [m.id, m]));

  ctx.mostrar(html`
    ${nota({ tipo: 'alerta', texto: frase(AVISO_PAGAR_PESSOAS) })}
    <p class="explica" data-fim-do-periodo="${folha.periodo.ate}">Folha até ${formatarDiaCurto(folha.periodo.ate)}, o dia de fechamento mais recente.</p>
    ${medicoes.length ? secao('Medições para confirmar', html`<div class="pilha-p" data-medicoes-para-confirmar="${medicoes.length}">
      ${nota({ tipo: 'alerta', texto: 'Medição ainda não confirmada não entra na folha.' })}
      ${botao({ rotulo: 'Ver as fotos das medições', href: `#obra-${obraId}-medicoes`, tipo: 'texto', icone: 'esquadro', largo: true })}
      ${lista(medicoes.map((m) => ({
    titulo: nomeDaEtapa(etapas.get(m.etapa), locais),
    sub: `${m.percentual}% medido${m.criadoEm ? ` em ${dataCurta(m.criadoEm)}` : ''}`,
    lado: podeConfirmar ? 'Confirmar' : 'espera o titular',
    acao: podeConfirmar ? 'confirmar-medicao' : undefined,
    dados: { id: m.id },
  })))}
    </div>`, undefined, 'esquadro') : ''}
    ${semValor.length ? nota({ tipo: 'alerta', titulo: 'Falta o valor de um combinado.', texto: html`${semValor.map((c) => (pessoas.get(c.pessoa) || {}).nome || 'pessoa').join(', ')}: abra a pessoa na equipe e escreva o valor combinado.` }) : ''}
    ${secao('A pagar', linhas.length
    ? html`<ul class="pilha-p equipe-lista-remessa" data-remessa="${linhas.length}">${linhas.map((l) => linhaDaRemessa(ctx, l, calculos.get(l.pessoa), verPix, podePagar))}</ul>
        <div class="cartao equipe-total" data-total-da-remessa="${total}"><span>Total da remessa</span><strong>${dinheiro(total)}</strong></div>`
    : nota({ tipo: 'ok', texto: 'Ninguém tem valor a receber nesta folha.' }), undefined, 'envelope')}
    ${abaixoDoPago.length ? secao('Nada a pagar nesta folha', html`<div class="pilha-p" data-abaixo-do-pago="${abaixoDoPago.length}">${lista(abaixoDoPago.map((p) => ({
    titulo: p.nome || 'Sem nome',
    sub: linhasDoCalculo(p).join(' · '),
    lado: dinheiro(0),
  })))}</div>`) : ''}
    ${registrados.length ? secao('Carteira assinada', html`<div data-registrados>${lista(registrados.map((p) => ({ titulo: p.nome || 'Sem nome', sub: AVISO_REGISTRADO })))}</div>`, undefined, 'cracha') : ''}
    ${pagosAgora.length ? secao('Pagos nesta folha', html`<div data-pagos-nesta-folha="${pagosAgora.length}">${lista(pagosAgora.map((p) => ({
    titulo: (pessoas.get(p.pessoa) || {}).nome || 'pessoa da equipe',
    sub: textoDoPeriodo(p.periodo),
    lado: dinheiro(p.valor),
    selos: [etiquetaDoRecibo(p), seloSimulado(p)],
    href: `#${rota(ctx, 'equipe', 'pagamento', p.id)}`,
  })))}</div>`, undefined, 'envelope') : ''}
    <div class="pilha-p">
      ${botao({ rotulo: 'Pagamentos feitos', href: `#${rota(ctx, 'equipe', 'pagamentos')}`, tipo: 'secundario', icone: 'envelope', largo: true })}
      ${botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(obraId)}`, tipo: 'texto', largo: true })}
    </div>
    ${comoFunciona(html`<p>Cada pessoa entra na folha desde o dia seguinte ao último pagamento dela.</p>`)}`);

  ctx.acoes({
    'copiar-pix': async (el) => {
      const chave = pixPorPessoa.get(el.dataset.pessoa);
      if (!chave) return;
      const ok = await copiar(chave);
      aviso(ok ? 'Chave Pix copiada.' : 'Não deu para copiar. Selecione a chave e copie.', { tipo: ok ? 'ok' : 'erro' });
    },
    pagar: (el) => {
      const linha = linhas.find((l) => l.pessoa === el.dataset.pessoa);
      if (linha) abrirFolhaDePagar(ctx, linha);
    },
    'confirmar-medicao': (el) => {
      const m = medicoesPorId.get(el.dataset.id);
      if (m) abrirFolhaDeMedicao(ctx, m, nomeDaEtapa(etapas.get(m.etapa), locais));
    },
  });
  return undefined;
}

// ───────────────────────── tela: pagamentos feitos ─────────────────────────

async function renderPagamentos(ctx, obraId) {
  ctx.observar(OBSERVADAS);
  if (!ctx.pode('verFolha')) return semAcesso(ctx, 'Os pagamentos da equipe são do titular e do consultor.');
  const base = await lerEquipe(obraId);
  const pessoas = porId(base.equipe);
  const pagos = base.pagamentos
    .filter((p) => vale(p) && p.situacao === 'pago')
    .sort((a, b) => String(b.pagoEm || '').localeCompare(String(a.pagoEm || '')));
  const semRecibo = pagos.filter((p) => p.recebimentoConfirmado !== true).length;
  const total = pagos.reduce((s, p) => s + (Number(p.valor) || 0), 0);
  ctx.mostrar(html`
    ${pagos.length
    ? html`${cartao({ titulo: `${pagos.length} ${pagos.length === 1 ? 'pagamento' : 'pagamentos'}`, sub: `${semRecibo} sem recibo`, conteudo: html`<p class="equipe-valor-grande" data-total-pago="${total}">${dinheiro(total)}</p>` })}
        <div data-pagamentos="${pagos.length}">${lista(pagos.map((p) => ({
    titulo: (pessoas.get(p.pessoa) || {}).nome || 'pessoa da equipe',
    sub: `${textoDoPeriodo(p.periodo)} · pago em ${dataCurta(p.pagoEm)}${p.nota ? ' · com nota de serviço' : ''}`,
    lado: dinheiro(p.valor),
    selos: [etiquetaDoRecibo(p), seloSimulado(p)],
    href: `#${rota(ctx, 'equipe', 'pagamento', p.id)}`,
  })))}</div>`
    : vazio({ icone: 'envelope', titulo: 'Nenhum pagamento marcado ainda', texto: 'Os pagamentos saem da remessa: lá está quanto cada um tem a receber.', acoes: botao({ rotulo: 'Ver a remessa', href: `#${rota(ctx, 'remessa')}`, icone: 'envelope' }) })}
    ${pagos.length ? botao({ rotulo: 'Ver a remessa', href: `#${rota(ctx, 'remessa')}`, icone: 'envelope', largo: true }) : ''}`);
  return undefined;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-remessa$/, titulo: 'Remessa da equipe', simulado: false, exemplo: false, aba: 'equipe', render: renderRemessa },
  { padrao: /^obra-([a-z0-9]+)-equipe-pagamentos$/, titulo: 'Pagamentos feitos', simulado: false, exemplo: false, render: renderPagamentos },
];

