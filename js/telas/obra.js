// Obra: criar (frase e tela de confirmação) e resumo.
// CAMINHO MÍNIMO: prova o encaixe entre a casca, o estimador, o orçamento e os Tijolos do app.
// A etapa da obra refaz estas duas telas com capricho e acrescenta locais, etapas, lista de
// material, cronograma e planilha. As contas ficam em js/obras.js e em js/nucleo: aqui é só tela.

import * as obras from '../obras.js';
import * as permissoes from '../permissoes.js';
import { UFS, ROTULOS, SELO_REFERENCIA } from '../nucleo/modelo.js';
import { AVISO_ESTRUTURAL } from '../nucleo/estimador.js';
import { tijolosDoApp } from '../nucleo/tijolos.js';
import {
  html, botao, campo, cartao, secao, lista, linhaValor, nota, progresso, selo, etiqueta, vazio, aviso,
  dinheiro, percentual, data, mes, cru, tijolosComIcone,
} from '../ui.js';

export const FRASE_DE_EXEMPLO = 'casa térrea de 80 m², 2 quartos, padrão médio';

/** Campo da frase com o botão de montar a estimativa. Usado na tela inicial e em "Criar obra". */
export function formularioDaFrase(valor = '') {
  return html`<form class="pilha frase" data-acao="frase" novalidate>
    ${campo({
      rotulo: 'Conte em uma frase o que você vai construir',
      nome: 'frase',
      tipo: 'textarea',
      linhas: 3,
      maximo: 300,
      valor,
      exemplo: FRASE_DE_EXEMPLO,
      dica: 'Diga o tipo de obra e as medidas. Exemplos: "muro de 30 metros com 2 de altura", "galpão de 10 por 20".',
    })}
    ${botao({ rotulo: 'Montar estimativa', envia: true, icone: 'avancar', largo: true })}
  </form>`;
}

/** Trata o envio do formulário da frase: guarda a frase e abre a tela de confirmação. */
export function aoEnviarFrase(ctx) {
  return (form, evento, valores) => {
    const frase = String(valores.frase || '').trim();
    if (!frase) {
      aviso('Escreva o que você vai construir.');
      const caixa = form.querySelector('[name=frase]');
      if (caixa) caixa.focus();
      return;
    }
    obras.guardarRascunho({ frase });
    if (ctx.rota === 'nova-obra') ctx.atualizar();
    else ctx.ir('nova-obra');
  };
}

// ───────────────────────── criar obra ─────────────────────────

function numeroDeTela(valor) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '';
  return String(Number(valor.toFixed(2))).replace('.', ',');
}

function campoDoModelo(def, leitura) {
  const nome = `p-${def.campo}`;
  const valor = leitura.parametros[def.campo];
  const pergunta = leitura.lido.perguntas.find((p) => p.campo === def.campo);
  const faltou = leitura.faltou.includes(def.campo);
  const veioDaFrase = Object.hasOwn(leitura.lido.entendido, def.campo) && !leitura.presumido.includes(def.campo);
  const dica = faltou ? 'O app não achou na frase. Informe para continuar.'
    : (veioDaFrase ? 'Lido da sua frase.' : 'Valor inicial do app. Confira.');
  if (def.tipo === 'sim-nao') return campo({ rotulo: def.rotulo, nome, tipo: 'checkbox', marcado: valor === true });
  if (def.tipo === 'opcao') {
    return campo({
      rotulo: def.rotulo,
      nome,
      tipo: 'select',
      valor: valor ?? def.padrao,
      opcoes: def.opcoes.map((o) => ({ valor: o, rotulo: ROTULOS.padrao?.[o] || o })),
      dica,
    });
  }
  return campo({
    rotulo: faltou && pergunta ? pergunta.texto : `${def.rotulo}${def.unidade ? ` (${def.unidade})` : ''}`,
    nome,
    valor: numeroDeTela(valor),
    modo: def.tipo === 'inteiro' ? 'numeric' : 'decimal',
    obrigatorio: def.obrigatorio === true,
    maximo: 12,
    dica,
  });
}

async function renderNovaObra(ctx) {
  const rascunho = obras.rascunho();
  if (!rascunho) {
    ctx.mostrar(html`
      <p class="mudo">O app lê a frase, monta a estimativa e mostra tudo para você conferir antes de criar a obra.</p>
      ${formularioDaFrase()}`);
    ctx.acoes({ frase: aoEnviarFrase(ctx) });
    return;
  }

  const leitura = await obras.lerFrase(rascunho.frase, rascunho.tipo);
  const custo = ctx.permissao('estimativa');
  const opcoesDeTipo = [
    ...(leitura.tipo ? [] : [{ valor: '', rotulo: 'Escolha o tipo de obra' }]),
    ...leitura.modelos.map((m) => ({ valor: m.tipo, rotulo: m.nome })),
  ];
  const semModelo = !leitura.tipo && leitura.lido.modoLivre;
  const citado = leitura.lido.citado || '';

  const recadoDoTipo = leitura.tipo ? ''
    : nota({
      tipo: 'alerta',
      titulo: semModelo ? `Ainda não há modelo pronto para ${citado || 'esse tipo de obra'}.` : 'O app não entendeu o tipo de obra.',
      texto: semModelo
        ? 'Escolha abaixo o tipo mais parecido. Montar a obra serviço por serviço chega na próxima etapa do app.'
        : 'Escolha o tipo abaixo ou troque a frase.',
    });

  // O que a frase disse e não entrou na estimativa. Só vale quando o tipo é o que o app leu na frase.
  const sobrou = leitura.tipo && leitura.lido.tipo === leitura.tipo ? leitura.lido.naoEntendido : [];
  const recadoDaSobra = sobrou.length ? html`<div data-nao-entendido>${nota({
    tipo: 'alerta',
    titulo: `Não entendi: ${sobrou.join(', ')}.`,
    texto: 'Isso ficou fora da estimativa. Incluir como serviço à parte chega na próxima etapa do app.',
  })}</div>` : '';

  const corpo = leitura.modelo ? html`
      ${leitura.campos.map((def) => campoDoModelo(def, leitura))}
      ${campo({ rotulo: 'Nome da obra', nome: 'nome', valor: leitura.lido.tipo === leitura.tipo && leitura.lido.nomeSugerido ? leitura.lido.nomeSugerido : leitura.modelo.nome, obrigatorio: true, maximo: 80 })}
      <div class="dupla">
        ${campo({ rotulo: 'Cidade', nome: 'cidade', maximo: 80, completar: 'address-level2' })}
        ${campo({ rotulo: 'UF', nome: 'uf', tipo: 'select', valor: '', opcoes: [{ valor: '', rotulo: 'UF' }, ...UFS.map((uf) => ({ valor: uf, rotulo: uf }))] })}
      </div>
      <p class="campo-dica">Toda cidade usa a mesma tabela de preços nesta versão. ${selo('exemplo')}</p>
      ${cartao({
        conteudo: html`
          ${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${custo.usoDoPlano ? html`<div data-uso-do-plano-na-estimativa>${linhaValor('No seu plano', custo.usoDoPlano.texto)}</div>` : ''}
          ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
      })}
      ${custo.ok && custo.limite ? html`<div data-limite-do-plano>${nota({ tipo: 'alerta', titulo: 'Você chegou ao limite do plano.', texto: `Esta estimativa vai usar ${tijolosDoApp(custo.custo)}. O app pergunta antes de usar.` })}</div>` : ''}
      ${custo.ok ? '' : nota({ tipo: 'alerta', texto: html`${custo.texto} <a href="#tijolos-comprar">Comprar Tijolos do app</a>` })}
      ${nota({ tipo: 'info', texto: `Estimativa não é projeto. Tudo nasce "estimado" e vale como ${SELO_REFERENCIA}.` })}
      ${botao({ rotulo: 'Criar obra', envia: true, icone: 'certo', largo: true })}` : '';

  ctx.mostrar(html`
    <section class="cartao frase-lida">
      <p class="rotulo">Você escreveu</p>
      <p class="frase-texto" data-frase>${rascunho.frase}</p>
      ${botao({ rotulo: 'Trocar a frase', acao: 'trocar', tipo: 'texto' })}
    </section>
    ${recadoDoTipo}
    <form class="pilha" data-acao="criar" data-confirmacao>
      <h2>${leitura.tipo ? 'Confira o que o app entendeu' : 'Escolha o tipo de obra'}</h2>
      ${recadoDaSobra}
      <div class="campo">
        <label class="campo-rotulo" for="tipo-da-obra">Tipo de obra</label>
        <select class="entrada" id="tipo-da-obra" name="tipo" data-mudou="tipo">
          ${opcoesDeTipo.map((o) => html`<option value="${o.valor}"${o.valor === (leitura.tipo || '') ? html` selected` : ''}>${o.rotulo}</option>`)}
        </select>
      </div>
      ${corpo}
    </form>`);

  ctx.acoes({
    trocar: () => {
      obras.esquecerRascunho();
      ctx.atualizar();
    },
    tipo: (el) => {
      obras.guardarRascunho({ frase: rascunho.frase, tipo: el.value });
      ctx.atualizar();
    },
    criar: async (form, evento, valores) => {
      const enviar = form.querySelector('button[type=submit]');
      if (enviar) enviar.disabled = true;
      const parametros = { tipo: valores.tipo };
      for (const [nome, valor] of Object.entries(valores)) if (nome.startsWith('p-')) parametros[nome.slice(2)] = valor;
      let feito;
      try {
        feito = await obras.criarObra({ conta: ctx.conta, frase: rascunho.frase, nome: valores.nome, cidade: valores.cidade, uf: valores.uf, parametros });
      } finally {
        if (enviar && (!feito || !feito.ok)) enviar.disabled = false;
      }
      if (!feito.ok) {
        // Sem Tijolos do app a folha de trava já abriu (permissoes.fazerComCusto): a obra não nasce e nada foi gasto.
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        return;
      }
      obras.esquecerRascunho();
      aviso('Obra criada com a estimativa do app.', { tipo: 'ok' });
      ctx.ir(`obra-${feito.obra.id}`);
    },
  });
}

// ───────────────────────── resumo ─────────────────────────

function parametrosDaObra(obra) {
  const p = obra.parametros || {};
  const partes = [];
  if (typeof obra.area === 'number') partes.push(`${numeroDeTela(obra.area)} m²`);
  if (typeof p.quartos === 'number') partes.push(`${p.quartos} ${p.quartos === 1 ? 'quarto' : 'quartos'}`);
  if (typeof p.banheiros === 'number') partes.push(`${p.banheiros} ${p.banheiros === 1 ? 'banheiro' : 'banheiros'}`);
  if (obra.padrao) partes.push(`padrão ${ROTULOS.padrao?.[obra.padrao] || obra.padrao}`);
  return partes.join(' · ');
}

/**
 * Para o titular: o que os convidados tentaram fazer e ficou "aguardando o titular" porque os Tijolos do app dele não
 * bastaram, ou porque ele ainda não fez a primeira compra (seção 5.11). Some sozinho quando a ação é feita (o gasto
 * aparece no extrato).
 */
async function blocoAguardando(ctx) {
  if (!ctx.atuante || ctx.atuante.titular !== true) return '';
  const pendentes = await permissoes.aguardandoTitular(ctx.obra.id);
  if (!pendentes.length) return '';
  const linhas = pendentes.map((h) => {
    const a = h.aguardandoTitular;
    let falta = a.falta ? ` · faltavam ${tijolosDoApp(a.falta)}` : '';
    if (a.motivo === 'primeira-compra') falta = ' · esperando a sua primeira compra';
    return { titulo: `${h.quemNome || 'Alguém da obra'}: ${h.acao.replace(/^aguardando o titular: /, '')}`, sub: `${data(h.quando)}${falta}`, icone: 'tijolo' };
  });
  return html`<div data-aguardando-titular="${pendentes.length}">${secao('Aguardando você', html`
    ${nota({ tipo: 'alerta', texto: 'Estas ações das pessoas da obra não aconteceram porque os seus Tijolos do app não bastaram, ou porque a ação só vale depois da primeira compra. Com Tijolos do app, elas podem ser feitas de novo.' })}
    ${lista(linhas)}
    <div class="acoes">${botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar', icone: 'tijolo', tipo: 'secundario', largo: true })}</div>`)}</div>`;
}

async function renderResumo(ctx) {
  ctx.observar(['obras', 'itens', 'etapas', 'locais', 'revisoes', 'historico', 'tijolos']);
  const { obra } = ctx;
  const [r, aguardando] = await Promise.all([obras.resumoDaObra(obra), blocoAguardando(ctx)]);
  const o = r.orcamento;
  const seloDePreco = r.exemplo ? selo('exemplo') : '';
  const lugar = [obra.cidade, obra.uf].filter(Boolean).join('/');
  const semItens = r.itens === 0;
  // Orçamento, faixa de custo e valores em reais só para quem pode ver preços (tabela de papéis).
  // Para os outros, o cartão nem é montado: o valor não vai para o HTML.
  const vePrecos = ctx.pode('verPrecos');
  // Obra do pacote de conteúdo: veio do projeto, não do estimador. A regra 9 ("referência: confirmar com
  // profissional") não vale para ela (seção 5.13), e o que está confirmado foi confirmado pelo projeto.
  const doPacote = obra.pacote === true;
  // Nenhum item com preço: o total seria R$ 0,00, que parece "de graça". A tela diz que falta o preço.
  const semNenhumPreco = o.total === 0 && o.semPreco > 0;
  const valor = (centavos) => (semNenhumPreco ? 'sem preço de referência' : dinheiro(centavos));

  const orcamento = !vePrecos ? '' : cartao({
    destaque: true,
    titulo: 'Orçamento da obra',
    sub: r.mes ? `Tabela de ${mes(r.mes)}` : 'Sem tabela de preços',
    selos: seloDePreco,
    conteudo: html`
      <p class="${semNenhumPreco ? 'forte' : 'numero-grande'}" data-orcamento${semNenhumPreco ? cru(' data-sem-preco') : ''}>${valor(o.total)}</p>
      <div class="faixa-de-custo" data-faixa>
        <p class="faixa-de-custo-topo"><span class="mudo">Faixa de custo</span>${seloDePreco}</p>
        <p class="faixa-de-custo-valores">${semNenhumPreco ? html`<span class="mudo">sem preço de referência</span>` : html`<strong>${dinheiro(o.minimo)}</strong> <span class="mudo">a</span> <strong>${dinheiro(o.maximo)}</strong>`}</p>
      </div>
      <div class="par-de-valores">
        <div data-material><p class="mudo">Material</p><p class="forte dinheiro">${valor(o.material)}</p>${seloDePreco}</div>
        <div data-mao-de-obra><p class="mudo">Mão de obra</p><p class="forte dinheiro">${valor(o.maoDeObra)}</p>${seloDePreco}</div>
      </div>
      ${progresso({ valor: o.percentualConfirmado, rotulo: doPacote ? 'Confirmado por projeto' : 'Confirmado por profissional', detalhe: percentual(o.percentualConfirmado) })}
      ${o.semPreco > 0 ? nota({ tipo: 'alerta', texto: `${o.semPreco} ${o.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${o.semPreco === 1 ? 'ficou' : 'ficaram'} fora do total.` }) : ''}`,
    rodape: doPacote ? '' : html`<p class="mudo" data-referencia>${SELO_REFERENCIA}</p>`,
  });

  const numeros = cartao({
    titulo: doPacote ? 'O que veio do projeto' : 'O que o app montou',
    conteudo: html`
      ${linhaValor('Locais', String(r.locais.length))}
      ${linhaValor('Etapas', String(r.etapas.length))}
      ${linhaValor('Itens de material', String(r.materiais))}
      ${linhaValor('Itens de mão de obra', String(r.maoDeObra))}
      ${linhaValor('Estimados', `${r.estimados} de ${r.itens}`, r.estimados > 0 ? selo('estimado') : '')}
      ${linhaValor('Revisões', r.revisoes.length ? String(r.revisoes.length) : 'nenhuma')}`,
  });

  const prazo = cartao({
    titulo: 'Cronograma previsto',
    conteudo: html`
      ${linhaValor('Início', r.inicioPrevisto ? data(r.inicioPrevisto) : 'a definir')}
      ${linhaValor('Fim', r.fimPrevisto ? data(r.fimPrevisto) : 'a definir')}
      ${progresso({ valor: r.avanco, rotulo: 'Avanço da obra' })}`,
  });

  ctx.mostrar(html`
    <header class="resumo-topo">
      <h2 data-nome-da-obra>${obra.nome || 'Obra sem nome'}</h2>
      <p class="mudo">${[parametrosDaObra(obra), lugar].filter(Boolean).join(' · ')}</p>
      <div class="selos">${obra.exemplo ? selo('exemplo', 'obra de exemplo') : ''}${obra.situacao === 'fechada' ? etiqueta('fechada') : ''}</div>
    </header>
    ${aguardando}
    ${semItens ? vazio({ icone: 'obra', titulo: 'Esta obra ainda não tem lista', texto: 'A lista de material e as etapas aparecem aqui.' }) : html`
      ${orcamento}
      ${r.temEstrutural ? nota({ tipo: 'alerta', titulo: 'Fundação e estrutura:', texto: `${AVISO_ESTRUTURAL}. Aqui o app dá só quantidade global para orçamento.` }) : ''}
      ${numeros}
      ${prazo}
      ${secao('Locais', lista(r.locais.map((l) => ({ titulo: l.nome, icone: 'obra' }))))}`}`);
}

export const rotas = [
  { padrao: /^nova-obra$/, titulo: 'Criar obra', simulado: false, exemplo: false, render: renderNovaObra },
  { padrao: /^obra-([a-z0-9]+)$/, titulo: 'Resumo', simulado: false, exemplo: 'obra', render: renderResumo },
];
