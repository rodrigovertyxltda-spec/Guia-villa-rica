// Obra: criar pela frase (tela de confirmação), resumo, e o registro das telas da obra:
// locais, etapas, lista de material com o detalhe do item, cronograma, orçamento e planilha (js/telas/obra/).
// As contas ficam em js/obras.js e em js/nucleo: aqui é só tela.

import * as obras from '../obras.js';
import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import * as permissoes from '../permissoes.js';
import { UFS, ROTULOS, SELO_REFERENCIA, vale } from '../nucleo/modelo.js';
import { medicoesParaConfirmar } from '../nucleo/medicoes.js';
import { AVISO_ESTRUTURAL } from '../nucleo/estimador.js';
import { previstoDaObra, enderecoDaImagem } from '../nucleo/conteudo.js';
import { tijolosDoApp } from '../nucleo/tijolos.js';
import { tijolosDasDuasObras, NOME_DA_OBRA_DE_LAZER } from '../nucleo/calculadora.js';
import {
  html, botao, campo, cartao, secao, lista, linhaValor, nota, progresso, selo, etiqueta, vazio, aviso,
  dinheiro, data, mes, cru, tijolosComIcone, explica,
} from '../ui.js';
import { rotaDaObra } from './obra/comum.js';
import { imagensDaObra, topicosDaObra, atributoDaImagem, ligarImagensDoPacote } from './conteudo/comum.js';
import { renderLista, renderItem } from './obra/lista.js';
import { renderLocais, renderEtapas } from './obra/locais.js';
import { renderCronograma } from './obra/cronograma.js';
import { renderOrcamento } from './obra/orcamento.js';
import { renderPlanilha, documentos as documentosDaPlanilha } from './obra/planilha.js';
import { renderNovaObraLivre, camposDaNotaEm } from './obra/livre.js';
import { renderPlanta3d, geraPlanta3d } from './obra/planta3d.js';
import {
  numeroDeTela, medidaDeTela, campoDoModelo, camposDosBlocos, duvidaDeMedida, blocosDeMedidas, caixaDeAvisos, ligarMedidas, medidasDaObra,
  caixaDoAvisoDoCusto, parametrosDoFormulario,
} from './obra/medidas.js';
import { cartaoEstimadoConfirmado, rotaDaRevisao, tituloDaRevisao } from './revisoes/comum.js';
import { lerEquipe, folhaDaObra, fimDoPeriodo, rotaDaRemessa } from './equipe/comum.js';
import { cartaoDoFechamento } from './fechamento/aviso.js';
import { cartaoDoMaterialDoMes } from './fiscal/material.js';
import { cartoesDeLembrete } from './documentos/lembretes.js';
import { gastoEOrcado } from '../nucleo/gasto-do-mes.js';
import { iconesDaObra, iconesDaGrade, gradeDeIcones } from './inicio/icones.js';
import { desenharBarra } from './inicio/barra.js';
import { nomesDasPessoasDaConta } from './compras/pedidos.js';
import * as ia from '../servicos/ia.js';
import * as bases from '../bases.js';
import { campoComVoz } from './voz.js';
import { pensandoEm, linhaDasRegras, linhaDePrivacidade } from './ia-selo.js';

export const FRASE_DE_EXEMPLO = 'casa térrea de 80 m², 2 quartos, padrão médio';

/**
 * Campo da frase (com o microfone) e o botão de montar a estimativa. Usado na tela inicial e em "Criar obra".
 * Com a IA ligada, a linha de privacidade fica perto do botão (a frase vai para a IA).
 */
export function formularioDaFrase(valor = '') {
  const comIA = Boolean(ia.estadoAgora() && ia.estadoAgora().ligada);
  return html`<form class="pilha frase" data-acao="frase" novalidate>
    ${campoComVoz({
      rotulo: 'Conte em uma frase o que você vai construir',
      nome: 'frase',
      tipo: 'textarea',
      linhas: 3,
      maximo: 300,
      valor,
      exemplo: FRASE_DE_EXEMPLO,
      dica: 'Diga o tipo de obra e as medidas. Exemplos: "muro de 30 metros com 2 de altura", "galpão de 10 por 20".',
    })}
    <div data-ia-pensando-frase></div>
    ${comIA ? linhaDePrivacidade() : ''}
    ${botao({ rotulo: 'Montar estimativa', envia: true, icone: 'avancar', largo: true })}
  </form>`;
}

// A frase que a IA não conseguiu ler (falha ou recusa): a tela de conferência diz o motivo junto da linha das regras.
let avisoDaFrase = null;

async function iaLigada() {
  try {
    return (await ia.estado()).ligada === true;
  } catch {
    return false;
  }
}

/**
 * Lê a frase pela IA, quando ela está ligada. O que a IA entendeu volta para a mesma conferência (obras.lerEntendido),
 * com "Lido pela IA, confira"; se ela falhar, valem as regras do app (interpretar) e a tela diz isso.
 * @returns {Promise<object|null>} o entendido da IA, ou null (sem IA, falhou ou a pessoa parou)
 */
async function lerFrasePelaIA(form, frase) {
  avisoDaFrase = null;
  if (!(await iaLigada())) return null;
  const enviar = form.querySelector('button[type=submit]');
  if (enviar) enviar.disabled = true;
  const lugar = form.querySelector('[data-ia-pensando-frase]') || form;
  const vez = pensandoEm(lugar);
  try {
    const [modelos, composicoes, pessoas] = await Promise.all([bases.modelos(), bases.composicoes(), nomesDasPessoasDaConta()]);
    const r = await ia.entenderFrase(frase, modelos, { composicoes, pessoas, aoComecar: vez.aoComecar, aoTerminar: vez.aoTerminar });
    if (r && r.ok && r.entendido) return r.entendido;
    avisoDaFrase = { frase, aviso: r && !r.cancelado && r.aviso ? r.aviso : '' };
    return null;
  } catch {
    avisoDaFrase = { frase, aviso: '' };
    return null;
  } finally {
    vez.aoTerminar();
    if (enviar) enviar.disabled = false;
  }
}

/**
 * Trata o envio do formulário da frase: com a IA ligada, a IA lê primeiro; guarda a frase (e o que a IA entendeu) e
 * abre a tela de confirmação. Nada é criado aqui: a obra só nasce com o toque em "Criar obra".
 */
export function aoEnviarFrase(ctx) {
  return async (form, evento, valores) => {
    const frase = String(valores.frase || '').trim();
    if (!frase) {
      aviso('Escreva o que você vai construir.');
      const caixa = form.querySelector('[name=frase]');
      if (caixa) caixa.focus();
      return;
    }
    const entendido = await lerFrasePelaIA(form, frase);
    obras.guardarRascunho(entendido ? { frase, entendido } : { frase });
    if (ctx.rota === 'nova-obra') ctx.atualizar();
    else ctx.ir('nova-obra');
  };
}

// ───────────────────────── criar obra ─────────────────────────

async function renderNovaObra(ctx) {
  await iaLigada(); // o estado da IA já calculado: o formulário sabe se mostra a linha de privacidade
  const rascunho = obras.rascunho();
  if (!rascunho) {
    ctx.mostrar(html`
      <p class="mudo">O app lê a frase, monta a estimativa e mostra tudo para você conferir antes de criar a obra.</p>
      ${formularioDaFrase()}`);
    ctx.acoes({ frase: aoEnviarFrase(ctx) });
    return;
  }

  // O que a IA leu (quando veio) passa pela mesma validação e pela mesma tela; sem IA, valem as regras do app.
  // O que veio da calculadora da tela inicial tem o mesmo formato e passa pelo mesmo caminho (decisão do dono, 06/12/2026).
  const daCalculadora = rascunho.origem === 'calculadora' && Boolean(rascunho.entendido);
  const leitura = (rascunho.origem === 'ia' || daCalculadora) && rascunho.entendido
    ? await obras.lerEntendido(rascunho.entendido, rascunho.tipo, rascunho.respostas)
    : await obras.lerFrase(rascunho.frase, rascunho.tipo, rascunho.respostas);
  if (daCalculadora) leitura.lido.origem = 'calculadora';
  const nosBlocos = camposDosBlocos(leitura.modelo);
  const custo = ctx.permissao('estimativa');
  const opcoesDeTipo = [
    ...(leitura.tipo ? [] : [{ valor: '', rotulo: 'Escolha o tipo de obra' }]),
    ...leitura.modelos.map((m) => ({ valor: m.tipo, rotulo: m.nome })),
    { valor: 'livre', rotulo: 'Outro tipo (montar por serviços)' },
  ];
  const semModelo = !leitura.tipo && leitura.lido.modoLivre;
  const citado = leitura.lido.citado || '';
  // A área de lazer da calculadora (decisão do dono, 06/12/2026): outra obra na mesma casa, criada logo depois da
  // casa, com as linhas que a calculadora mostrou (a mesma conta). Nada nasce sem o toque em "Criar obra".
  const lazer = rascunho.lazer || null;
  const duas = lazer ? tijolosDasDuasObras(await permissoes.contexto(null)) : null;
  const blocoDoLazer = lazer && leitura.modelo ? html`<section class="cartao pilha-p" data-lazer-da-calculadora>
      <h3>Área de lazer</h3>
      <p class="mudo">Outra obra na mesma casa, com os serviços de cada item.</p>
      <ul class="entendi-lista" data-lazer-itens>${lazer.itens.map((i) => html`<li>${i.nome}${i.tamanho ? ` ${i.tamanho}` : ''}</li>`)}</ul>
      <p data-lazer-faixa>Fica entre ${dinheiro(lazer.faixa.minimo)} e ${dinheiro(lazer.faixa.maximo)} ${selo('exemplo', 'preço de exemplo')}</p>
      <label class="campo campo-marca"><input type="checkbox" name="criarLazer" data-criar-lazer${lazer.criar ? html` checked` : ''}><span>Criar também a área de lazer como outra obra na mesma casa</span></label>
      ${duas ? linhaValor('Montar a estimativa da área de lazer', duas.lazer > 0 ? tijolosComIcone(duas.lazer) : (custo.usoDoPlano ? 'incluído no plano' : 'sem custo')) : ''}
      ${duas && !duas.cobre ? html`<div data-lazer-sem-saldo>${nota({ tipo: 'alerta', texto: 'Os Tijolos do app não bastam para as duas obras. Desmarque a área de lazer para criar só a casa.' })}</div>` : ''}
    </section>` : '';

  const recadoDoTipo = leitura.tipo ? ''
    : html`<div class="pilha-p" data-sem-modelo>${nota({
      tipo: 'alerta',
      titulo: semModelo ? `Ainda não há modelo pronto para ${citado || 'esse tipo de obra'}.` : 'O app não entendeu o tipo de obra.',
      texto: semModelo
        ? 'Monte a obra escolhendo os serviços e as medidas, ou escolha abaixo o tipo mais parecido.'
        : 'Escolha o tipo abaixo, troque a frase ou monte a obra escolhendo os serviços.',
    })}
    ${botao({ rotulo: 'Montar por serviços', href: '#nova-obra-livre', icone: 'lista', tipo: semModelo ? 'primario' : 'secundario', largo: true })}</div>`;

  // O que a frase disse e não entrou na estimativa. Só vale quando o tipo é o que o app leu na frase.
  const sobrou = leitura.tipo && leitura.lido.tipo === leitura.tipo ? leitura.lido.naoEntendido : [];
  const recadoDaSobra = sobrou.length ? html`<div data-nao-entendido>${nota({
    tipo: 'alerta',
    titulo: `Não entendi: ${sobrou.join(', ')}.`,
    texto: 'Isso ficou fora da estimativa. Incluir como serviço à parte chega na próxima etapa do app.',
  })}</div>` : '';

  // Tipo sem medidas de terreno (piscina, calçada, laje, reformas...): o terreno que a frase citou não entra em campo
  // nenhum. A linha diz isso, para nada sumir calado. O terreno nunca vira a medida da obra. Lido pela IA, quem diz o
  // que é do terreno são as regras do app, lendo a mesma frase.
  const semBlocoDoTerreno = Boolean(leitura.modelo) && !leitura.modelo.medidas?.terreno;
  const doTerreno = !semBlocoDoTerreno ? []
    : Array.isArray(leitura.lido.doTerreno) ? leitura.lido.doTerreno
      : rascunho.frase ? (await obras.lerFrase(rascunho.frase, leitura.tipo)).lido.doTerreno || [] : [];
  const terrenoFora = semBlocoDoTerreno && doTerreno.length > 0
    ? html`<p class="mudo pequeno" data-terreno-fora>O terreno que a frase cita não entra na estimativa deste tipo de obra.</p>` : '';

  const corpo = leitura.modelo ? html`
      ${daCalculadora ? html`<div data-da-calculadora>${nota({ tipo: 'info', texto: 'Veio da calculadora: confira cada campo antes de criar a obra.' })}</div>` : ''}
      ${!daCalculadora && leitura.lido.origem === 'ia'
    ? html`<div data-lido-pela-ia>${nota({ tipo: 'info', texto: 'Lido pela IA, confira cada campo antes de criar a obra.' })}</div>`
    : ''}
      ${!daCalculadora && leitura.lido.origem !== 'ia' ? linhaDasRegras(avisoDaFrase && avisoDaFrase.frase === rascunho.frase ? avisoDaFrase.aviso : '') : ''}
      ${terrenoFora}
      ${duvidaDeMedida(leitura)}
      ${blocosDeMedidas(leitura)}
      ${leitura.campos.filter((def) => !nosBlocos.has(def.campo)).map((def) => campoDoModelo(def, leitura))}
      ${caixaDeAvisos(leitura)}
      ${caixaDoAvisoDoCusto()}
      ${campo({ rotulo: 'Nome da obra', nome: 'nome', valor: leitura.lido.tipo === leitura.tipo && leitura.lido.nomeSugerido ? leitura.lido.nomeSugerido : leitura.modelo.nome, obrigatorio: true, maximo: 80 })}
      <div class="dupla">
        ${campo({ rotulo: 'Cidade', nome: 'cidade', maximo: 80, completar: 'address-level2' })}
        ${campo({ rotulo: 'UF', nome: 'uf', tipo: 'select', valor: '', opcoes: [{ valor: '', rotulo: 'UF' }, ...UFS.map((uf) => ({ valor: uf, rotulo: uf }))] })}
      </div>
      <p class="campo-dica">Toda cidade usa a mesma tabela de preços nesta versão. ${selo('exemplo')}</p>
      ${camposDaNotaEm({ nome: ctx.conta?.nome || '' })}
      ${cartao({
        conteudo: html`
          ${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${custo.usoDoPlano ? html`<div data-uso-do-plano-na-estimativa>${linhaValor('No seu plano', custo.usoDoPlano.texto)}</div>` : ''}
          ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
      })}
      ${custo.ok && custo.limite ? html`<div data-limite-do-plano>${nota({ tipo: 'alerta', titulo: 'Você chegou ao limite do plano.', texto: `Esta estimativa vai usar ${tijolosDoApp(custo.custo)}. O app pergunta antes de usar.` })}</div>` : ''}
      ${custo.ok ? '' : nota({ tipo: 'alerta', texto: html`${custo.texto} <a href="#tijolos-comprar">Comprar Tijolos do app</a>` })}
      ${blocoDoLazer}
      ${nota({ tipo: 'info', texto: `Estimativa não é projeto. Tudo nasce "estimado" e vale como ${SELO_REFERENCIA}.` })}
      ${botao({ rotulo: 'Criar obra', envia: true, icone: 'certo', largo: true })}` : '';

  ctx.mostrar(html`
    <section class="cartao frase-lida">
      <p class="rotulo">${daCalculadora ? 'Da calculadora' : 'Você escreveu'}</p>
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

  const formulario = ctx.raiz.querySelector('form[data-confirmacao]');
  ctx.acoes({
    ...ligarMedidas(ctx, formulario, leitura),
    trocar: () => {
      obras.esquecerRascunho();
      ctx.atualizar();
    },
    tipo: (el) => {
      if (el.value === 'livre') {
        ctx.ir('nova-obra-livre');
        return;
      }
      obras.guardarRascunho({ ...rascunho, tipo: el.value });
      ctx.atualizar();
    },
    // "15 x 25 é o terreno ou a construção?": a resposta fica no rascunho e a tela lê de novo
    'terreno-ou-construcao': (el) => {
      const valor = el.dataset.valor;
      if (valor !== 'terreno' && valor !== 'construcao') return;
      obras.guardarRascunho({ ...rascunho, respostas: { ...(rascunho.respostas || {}), terrenoOuConstrucao: valor } });
      ctx.atualizar();
    },
    criar: async (form, evento, valores) => {
      const enviar = form.querySelector('button[type=submit]');
      const marcaDoLazer = form.querySelector('[data-criar-lazer]');
      const criarLazer = Boolean(lazer && marcaDoLazer && marcaDoLazer.checked);
      if (criarLazer) {
        // As duas obras ou nenhuma: sem Tijolos do app para as duas, nada nasce (a pessoa desmarca e cria só a casa).
        const agora = tijolosDasDuasObras(await permissoes.contexto(null));
        if (agora && !agora.cobre) {
          aviso('Os Tijolos do app não bastam para as duas obras. Desmarque a área de lazer para criar só a casa.', { tipo: 'erro' });
          return;
        }
      }
      if (enviar) enviar.disabled = true;
      const parametros = parametrosDoFormulario(valores, leitura.modelo);
      let feito;
      try {
        feito = await obras.criarObra({
          conta: ctx.conta, frase: rascunho.frase, nome: valores.nome, cidade: valores.cidade, uf: valores.uf, parametros,
          notaEm: { nome: valores.notaNome, documento: valores.notaDocumento },
        });
      } finally {
        if (enviar && (!feito || !feito.ok)) enviar.disabled = false;
      }
      if (!feito.ok) {
        // Sem Tijolos do app a folha de trava já abriu (permissoes.fazerComCusto): a obra não nasce e nada foi gasto.
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        // Número ilegível ou fora da faixa: o cursor vai para o campo a corrigir.
        const corrigir = (feito.campos || feito.faltou || [])[0];
        const entrada = corrigir ? form.querySelector(`[name="p-${corrigir}"]`) : null;
        if (entrada) entrada.focus();
        return;
      }
      obras.esquecerRascunho();
      if (criarLazer) {
        const segunda = await obras.criarObraLivreNaCasa({
          conta: ctx.conta, casa: feito.obra.casa, origem: feito.obra.id, frase: rascunho.frase, nome: NOME_DA_OBRA_DE_LAZER,
          padrao: lazer.padrao, linhas: lazer.linhas, lazer: true,
        });
        if (segunda.ok) aviso('Criadas a obra da casa e a da área de lazer, na mesma casa.', { tipo: 'ok' });
        else if (!segunda.avisado) aviso(`A obra da casa foi criada. A área de lazer não: ${segunda.texto}`, { tipo: 'erro' });
      } else {
        aviso('Obra criada com a estimativa do app.', { tipo: 'ok' });
      }
      ctx.ir(`obra-${feito.obra.id}`);
    },
  });
}

// ───────────────────────── resumo ─────────────────────────

function parametrosDaObra(obra) {
  const p = obra.parametros || {};
  const partes = [];
  // terreno: só quando foi informado (obra antiga não tem); nunca entra na área construída
  const { areaDoTerreno } = medidasDaObra(obra);
  if (typeof obra.area === 'number') partes.push(`${numeroDeTela(obra.area)} m²${areaDoTerreno ? ' construídos' : ''}`);
  if (areaDoTerreno) partes.push(`terreno de ${medidaDeTela(areaDoTerreno)} m²`);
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
    ${explica('Não aconteceram: faltaram Tijolos do app ou a sua primeira compra. Dá para fazer de novo.')}
    ${lista(linhas)}
    <div class="acoes">${botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar', icone: 'tijolo', tipo: 'secundario', largo: true })}</div>`)}</div>`;
}

/**
 * "Sobre a obra" (obra do pacote): a descrição, o resumo em tópicos e as imagens (3D e fotos) que o pacote traz.
 * Toque na imagem abre no visor, com zoom. As imagens carregam só quando aparecem na tela.
 */
function cartaoSobreAObra(obra) {
  const topicos = topicosDaObra(obra);
  const imagens = imagensDaObra(obra);
  const descricao = typeof obra.descricao === 'string' ? obra.descricao.trim() : '';
  if (!topicos.length && !imagens.length && !descricao) return '';
  return html`<div data-sobre-a-obra>${cartao({
    titulo: 'Sobre a obra',
    conteudo: html`
      ${descricao ? html`<p data-descricao>${descricao}</p>` : ''}
      ${topicos.length ? html`<ul class="sobre-topicos" data-topicos>${topicos.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
      ${imagens.length ? html`<ul class="sobre-imagens" data-imagens-da-obra>${imagens.map((imagem, i) => html`<li>
        <a class="sobre-imagem" href="#${rotaDaObra(obra.id, `imagem-${i + 1}`)}" data-imagem="${i + 1}">
          <span class="sobre-imagem-quadro"><img${atributoDaImagem(enderecoDaImagem(imagem.url))} alt="" width="160" height="110" loading="lazy" decoding="async" data-imagem-da-obra-mini></span>
          <span class="sobre-legenda">${imagem.legenda || `Imagem ${i + 1}`}</span>
        </a></li>`)}</ul>` : ''}`,
  })}</div>`;
}

/**
 * Cartões de lembrete calculados quando a tela abre (seção 7.1), para a tela inicial e para o Resumo: fechamento da
 * semana (no dia e na hora escolhidos e depois, até fechar), material do mês (no começo do mês) e os lembretes de
 * documentação na data digitada. Cada cartão confere sozinho se quem está agindo pode agir.
 * Um cartão que não conseguiu ser montado não derruba a tela: fica de fora, com o erro no console.
 * @param {object} ctx contexto da tela
 * @param {object[]} obras as obras (só as abertas entram)
 * @param {{lembretes?: boolean}} [o] lembretes: false deixa de fora os lembretes de documentação
 * @returns {Promise<Array>} trechos prontos (vazio quando não há nada)
 */
export async function cartoesParaFazer(ctx, obras, { lembretes = true } = {}) {
  const semCartao = (qual) => (erro) => {
    console.error(`Não deu para montar o cartão de ${qual}:`, erro);
    return '';
  };
  const abertas = (obras || []).filter((o) => o && !o.removido && o.situacao !== 'fechada');
  const porObra = await Promise.all(abertas.map((o) => Promise.all([
    cartaoDoFechamento(ctx, o).catch(semCartao('fechamento')),
    cartaoDoMaterialDoMes(ctx, o).catch(semCartao('material do mês')),
  ])));
  const deDocumentos = lembretes ? await cartoesDeLembrete(ctx).catch(semCartao('lembrete')) : '';
  return [...porObra.flat(), deDocumentos].filter(Boolean);
}

/**
 * "Para fazer" do Resumo: só o que quem está agindo pode resolver (ninguém vê aviso de coisa que não pode fazer).
 * - fechamento da semana, material do mês e lembretes de documentação (cartoesParaFazer, seção 7.1);
 * - medições para confirmar (seção 5.7): quem confirma medição (titular e consultor);
 * - revisão publicada esperando aprovação (seção 5.3): quem aprova (o titular);
 * - remessa do dia (seção 5.6, "no dia do pagamento, quem paga vê a remessa"): quem paga a equipe e vê a folha,
 *   no dia de fechamento da obra, quando alguém tem valor a receber.
 */
async function avisosDoResumo(ctx, r) {
  const { obra } = ctx;
  const itens = [];
  if (ctx.pode('confirmarMedicao')) {
    const etapas = new Set(r.etapas.filter(vale).map((e) => e.id));
    const n = medicoesParaConfirmar(await dados.listar('medicoes', { obra: obra.id })).filter((m) => etapas.has(m.etapa)).length;
    if (n) {
      itens.push({
        titulo: n === 1 ? '1 medição para confirmar' : `${n} medições para confirmar`,
        sub: 'A folha só usa a medição confirmada',
        icone: 'camera',
        href: `#obra-${obra.id}-medicoes`,
        dados: { aviso: 'medicoes', quantos: n },
      });
    }
  }
  if (ctx.pode('aprovarRevisao')) {
    const publicadas = r.revisoes.filter((rv) => vale(rv) && rv.situacao === 'publicada');
    if (publicadas.length) {
      const uma = publicadas.length === 1 ? publicadas[0] : null;
      itens.push({
        titulo: uma ? 'Revisão publicada espera a sua aprovação' : `${publicadas.length} revisões publicadas esperam a sua aprovação`,
        sub: uma ? [tituloDaRevisao(uma), uma.autorNome].filter(Boolean).join(' · ') : 'O orçamento só muda quando você aprova',
        icone: 'lapis',
        href: uma ? `#${rotaDaRevisao(obra.id, uma.id)}` : `#${rotaDaObra(obra.id, 'revisoes')}`,
        dados: { aviso: 'revisoes', quantos: publicadas.length },
      });
    }
  }
  if (ctx.pode('pagarEquipe') && ctx.pode('verFolha')) {
    const hoje = tempo.diaLocal();
    if (fimDoPeriodo(obra, hoje) === hoje) {
      const folha = folhaDaObra(await lerEquipe(obra.id), obra, hoje);
      const aReceber = folha.pessoas.filter((p) => p.calculada && p.valor > 0);
      if (aReceber.length) {
        itens.push({
          titulo: 'Hoje é dia de pagar a equipe',
          sub: `${aReceber.length} ${aReceber.length === 1 ? 'pessoa' : 'pessoas'} · ${dinheiro(folha.total)}`,
          icone: 'equipe',
          href: `#${rotaDaRemessa(obra.id)}`,
          dados: { aviso: 'remessa', quantos: aReceber.length },
        });
      }
    }
  }
  const cartoes = await cartoesParaFazer(ctx, [obra]);
  if (!itens.length && !cartoes.length) return '';
  return html`<div data-avisos-do-resumo>${secao('Para fazer', html`<div class="pilha-p">${cartoes}${itens.length ? lista(itens) : ''}</div>`)}</div>`;
}

/**
 * Ligações da vida da obra no Resumo (seção 5.10): obra fechada leva ao arquivo; obra de uma casa com obra anterior
 * (ou já fechada) leva à memória da casa.
 */
function blocoDaVidaDaObra(ctx) {
  const { obra } = ctx;
  const fechada = obra.situacao === 'fechada';
  const comCasa = Boolean(obra.casa) && (fechada || Boolean(obra.obraAnterior));
  if (!fechada && !comCasa) return '';
  return html`<div data-vida-da-obra>${cartao({
    titulo: fechada ? 'Obra no arquivo' : 'Memória da casa',
    sub: fechada ? 'Fechada: só para leitura. A planilha final, as garantias e o que ainda vale estão no arquivo.' : 'Esta obra é de uma casa que já teve obra: projetos finais, notas e garantias das obras anteriores.',
    rodape: html`<div class="acoes">
      ${fechada ? botao({ rotulo: 'Abrir o arquivo da obra', href: `#${rotaDaObra(obra.id, 'arquivo')}`, icone: 'cadeado', tipo: 'secundario', largo: true, dados: { caminho: 'arquivo' } }) : ''}
      ${comCasa ? botao({ rotulo: 'Abrir a memória da casa', href: `#casa-${obra.casa}`, icone: 'chaveDaCasa', tipo: fechada ? 'texto' : 'secundario', largo: true, dados: { caminho: 'casa' } }) : ''}
    </div>`,
  })}</div>`;
}

async function renderResumo(ctx) {
  // Além da obra, o Resumo ouve o que muda os avisos (medições, revisões, folha) e o estimado × confirmado.
  // Os cartões de "Para fazer" ouvem também o fechamento, o material do mês e as compras (a documentação, o cartão
  // dos lembretes ouve sozinho).
  ctx.observar(['obras', 'itens', 'etapas', 'locais', 'revisoes', 'historico', 'tijolos', 'medicoes', 'equipe', 'combinados', 'presencas', 'vales', 'pagamentos', 'fechamentos', 'fiscal', 'compras']);
  const { obra } = ctx;
  const [r, aguardando, icones] = await Promise.all([obras.resumoDaObra(obra), blocoAguardando(ctx), iconesDaObra(ctx)]);
  const avisos = await avisosDoResumo(ctx, r);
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
      ${semNenhumPreco ? '' : html`<div class="par-de-valores">
        <div data-material><p class="mudo">Material</p><p class="forte dinheiro">${valor(o.material)}</p>${seloDePreco}</div>
        <div data-mao-de-obra><p class="mudo">Mão de obra</p><p class="forte dinheiro">${valor(o.maoDeObra)}</p>${seloDePreco}</div>
      </div>`}
      ${semNenhumPreco
    // Nenhum preço: uma frase só, sem repetir "sem preço de referência" em cada número (achado da conferência).
    ? nota({ tipo: 'alerta', texto: 'Nenhum item tem preço ainda. Informe o preço de um item na lista e ele entra no total.' })
    : (o.semPreco > 0 ? nota({ tipo: 'alerta', texto: `${o.semPreco} ${o.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${o.semPreco === 1 ? 'ficou' : 'ficaram'} fora do total.` }) : '')}`,
    rodape: doPacote ? '' : html`<p class="mudo" data-referencia>${SELO_REFERENCIA}</p>`,
  });

  // Estimado × confirmado (seção 5.3), o mesmo cartão da tela de revisões: quem vê preço vê o percentual pelo valor;
  // quem não vê, só a contagem de itens. Quem aprova revisão vê o aviso em "Para fazer"; os outros, no cartão.
  const estimadoConfirmado = cartaoEstimadoConfirmado({
    obra,
    itens: r.listaDeItens,
    contexto: r.contexto,
    vePrecos,
    publicadas: ctx.pode('aprovarRevisao') ? 0 : r.revisoes.filter((rv) => vale(rv) && rv.situacao === 'publicada').length,
    comLink: ctx.papel !== 'contador',
  });

  // Os números do que foi montado e as datas previstas num cartão só (o avanço já está no alto da tela).
  const numeros = cartao({
    titulo: doPacote ? 'O que veio do projeto' : 'O que o app montou',
    conteudo: html`
      ${linhaValor('Locais', String(r.locais.length))}
      ${linhaValor('Etapas', String(r.etapas.length))}
      ${linhaValor('Itens de material', String(r.materiais))}
      ${linhaValor('Itens de mão de obra', String(r.maoDeObra))}
      ${linhaValor('Estimados', `${r.estimados} de ${r.itens}`, r.estimados > 0 ? selo('estimado') : '')}
      ${linhaValor('Revisões', r.revisoes.length ? String(r.revisoes.length) : 'nenhuma')}
      ${doPacote && !r.inicioPrevisto ? '' : html`${linhaValor('Início previsto', r.inicioPrevisto ? data(r.inicioPrevisto) : 'a definir')}
      ${linhaValor('Fim previsto', r.fimPrevisto ? data(r.fimPrevisto) : 'a definir')}`}`,
    rodape: html`${botao({ rotulo: 'Ver o cronograma', href: `#${rotaDaObra(obra.id, 'cronograma')}`, tipo: 'texto', icone: 'calendario' })}
      ${ctx.pode('mandarFoto') ? botao({ rotulo: 'Fotos da obra', href: `#${rotaDaObra(obra.id, 'fotos')}`, tipo: 'texto', icone: 'camera', dados: { caminho: 'fotos' } }) : ''}`,
  });

  // As telas da obra. Orçamento e planilha só para quem pode ver preços: para os outros nem o link existe.
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const telasDaObra = html`<div data-telas-da-obra>${lista([
    { titulo: 'Lista de material', sub: `${plural(r.itens, 'item', 'itens')} · ${r.estimados} estimados`, icone: 'lista', href: `#${rotaDaObra(obra.id, 'lista')}`, dados: { tela: 'lista' } },
    { titulo: 'Locais', sub: plural(r.locais.length, 'local', 'locais'), icone: 'pino', href: `#${rotaDaObra(obra.id, 'locais')}`, dados: { tela: 'locais' } },
    { titulo: 'Etapas', sub: plural(r.etapas.length, 'etapa', 'etapas'), icone: 'degraus', href: `#${rotaDaObra(obra.id, 'etapas')}`, dados: { tela: 'etapas' } },
    { titulo: 'Cronograma', sub: r.fimPrevisto ? `até ${data(r.fimPrevisto)}` : 'andamento das etapas', icone: 'calendario', href: `#${rotaDaObra(obra.id, 'cronograma')}`, dados: { tela: 'cronograma' } },
    vePrecos ? { titulo: 'Orçamento', sub: 'Por etapa, por local e revisões', icone: 'moeda', href: `#${rotaDaObra(obra.id, 'orcamento')}`, dados: { tela: 'orcamento' } } : null,
    vePrecos ? { titulo: 'Planilha', sub: 'Orçado × realizado, em CSV e PDF', icone: 'documento', href: `#${rotaDaObra(obra.id, 'planilha')}`, dados: { tela: 'planilha' } } : null,
  ].filter(Boolean))}</div>`;

  // Caminhos para o conteúdo da obra (projeto, guias, curva prevista) e para a consulta por palavra: na mesma seção.
  const doConteudo = html`<div data-caminhos-da-obra>${lista([
    doPacote ? { titulo: 'Projetos', sub: 'Pranchas por disciplina, com zoom', icone: 'documento', href: `#${rotaDaObra(obra.id, 'projetos')}`, dados: { caminho: 'projetos' } } : null,
    doPacote ? { titulo: 'Guias', sub: 'Guias de execução do projeto', icone: 'lista', href: `#${rotaDaObra(obra.id, 'guias')}`, dados: { caminho: 'guias' } } : null,
    previstoDaObra(obra).length ? { titulo: 'Cronograma previsto', sub: 'Previsto × realizado, mês a mês', icone: 'grafico', href: `#${rotaDaObra(obra.id, 'previsto')}`, dados: { caminho: 'previsto' } } : null,
    { titulo: 'Consultar a obra', sub: 'Busca por palavra no projeto, nos guias e na lista', icone: 'info', href: `#${rotaDaObra(obra.id, 'consulta')}`, dados: { caminho: 'consulta' } },
  ].filter(Boolean))}</div>`;
  const daObra = secao('Da obra', html`<div class="pilha-p">${telasDaObra}${doConteudo}</div>`);

  // Os números principais no topo (decisão do dono, 06/12/2026): o avanço e, para quem vê preços, o gasto até hoje ×
  // o orçado (critério 4: para os outros o valor nem é calculado).
  let gastoNoTopo = '';
  if (vePrecos && !semItens && !semNenhumPreco) {
    const comFolha = ctx.pode('verFolha');
    const [compras, pagamentosDaObra] = await Promise.all([
      dados.listar('compras', { obra: obra.id }),
      comFolha ? dados.listar('pagamentos', { obra: obra.id }) : [],
    ]);
    const g = gastoEOrcado({ compras, pagamentos: pagamentosDaObra }, o.total, { comMaoDeObra: comFolha });
    gastoNoTopo = html`<p class="resumo-numero" data-gasto-e-orcado="${g.percentual ?? ''}"><span class="mudo">Gasto</span> <strong class="dinheiro">${dinheiro(g.gasto)}</strong> <span class="mudo">de</span> <strong class="dinheiro">${dinheiro(g.orcado)}</strong> <span class="mudo">orçado</span>${seloDePreco}</p>`;
  }
  const grade = gradeDeIcones(iconesDaGrade(icones, obra.id), 'Atalhos da obra');

  ctx.mostrar(html`
    <header class="resumo-topo">
      <h2 data-nome-da-obra>${obra.nome || 'Obra sem nome'}</h2>
      <p class="mudo" data-parametros-da-obra>${[parametrosDaObra(obra), lugar].filter(Boolean).join(' · ')}</p>
      <div class="selos">${obra.exemplo ? selo('exemplo', 'obra de exemplo') : ''}${obra.situacao === 'fechada' ? etiqueta('fechada') : ''}</div>
      <div class="resumo-numeros" data-numeros-do-topo>
        ${progresso({ valor: r.avanco, rotulo: 'Avanço' })}
        ${gastoNoTopo}
      </div>
    </header>
    ${grade}
    ${avisos}
    ${blocoDaVidaDaObra(ctx)}
    ${aguardando}
    ${semItens ? vazio({ icone: 'obra', titulo: 'Esta obra ainda não tem lista', texto: 'A lista de material e as etapas aparecem aqui.' }) : html`
      ${orcamento}
      ${estimadoConfirmado}
      ${r.temEstrutural && !doPacote ? nota({ tipo: 'alerta', titulo: 'Fundação e estrutura:', texto: `${AVISO_ESTRUTURAL}. Aqui o app dá só quantidade global para orçamento.` }) : ''}
      ${daObra}
      ${doPacote ? cartaoSobreAObra(obra) : ''}
      ${numeros}`}`);
  // Imagem da obra que não veio (sem internet e nunca vista): fica o quadro vazio, sem pedido e sem erro no console.
  const semImagem = (el) => {
    el.hidden = true;
    if (el.parentElement) el.parentElement.classList.add('sem-imagem');
  };
  const aoFalhar = (evento) => {
    if (evento.target instanceof HTMLImageElement && evento.target.matches('img[data-imagem-da-obra-mini]')) semImagem(evento.target);
  };
  ctx.raiz.addEventListener('error', aoFalhar, true);
  ctx.aoSair(() => ctx.raiz.removeEventListener('error', aoFalhar, true));
  ligarImagensDoPacote(ctx.raiz, semImagem);
}

// Quem pode ver preços vê orçamento e planilha no "Mais"; para os outros as entradas nem aparecem.
const podeVerPrecos = (ctx) => ctx.pode('verPrecos');

// exemplo: 'obra' → a marca "preço de exemplo" depende da obra aberta (obraUsaExemplo): quantidades, datas e
// valores da estimativa vêm de índices e preços de exemplo; a obra do pacote sem tabela não leva a marca.
export const rotas = [
  { padrao: /^nova-obra$/, titulo: 'Criar obra', simulado: false, exemplo: false, render: renderNovaObra },
  // Modo livre: tipo sem modelo pronto, montado pelos serviços escolhidos (js/telas/obra/livre.js).
  { padrao: /^nova-obra-livre$/, titulo: 'Por serviços', simulado: false, exemplo: false, render: renderNovaObraLivre },
  {
    padrao: /^obra-([a-z0-9]+)$/, titulo: 'Resumo', simulado: false, exemplo: 'obra', render: renderResumo, barraDeBaixo: desenharBarra,
  },
  {
    padrao: /^obra-([a-z0-9]+)-lista$/, titulo: 'Lista de material', simulado: false, exemplo: 'obra', render: renderLista,
    menu: { rotulo: 'Lista de material', sub: 'Itens por etapa, com busca e filtros', icone: 'caderneta', ordem: 2 },
  },
  { padrao: /^obra-([a-z0-9]+)-item-([a-z0-9]+)$/, titulo: 'Item da lista', simulado: false, exemplo: 'obra', render: renderItem },
  // Planta 3D e vídeo (seção 6.2): simulação com a ilustração de exemplo (js/telas/obra/planta3d.js).
  {
    padrao: /^obra-([a-z0-9]+)-planta-3d$/, titulo: 'Planta 3D e vídeo', simulado: true, exemplo: 'ilustração de exemplo', render: renderPlanta3d,
    menu: { rotulo: 'Planta 3D e vídeo', sub: 'Ilustração de exemplo nesta versão', icone: 'cubo', ordem: 40, se: (ctx) => geraPlanta3d(ctx) && !(ctx.obra && ctx.obra.situacao === 'fechada') },
  },
  {
    padrao: /^obra-([a-z0-9]+)-locais$/, titulo: 'Locais', simulado: false, exemplo: false, render: renderLocais,
    menu: { rotulo: 'Locais', sub: 'Cômodos, lados e partes da obra', icone: 'pino', ordem: 3 },
  },
  {
    padrao: /^obra-([a-z0-9]+)-etapas$/, titulo: 'Etapas', simulado: false, exemplo: 'obra', render: renderEtapas,
    menu: { rotulo: 'Etapas', sub: 'Por local e por serviço', icone: 'degraus', ordem: 4 },
  },
  {
    padrao: /^obra-([a-z0-9]+)-cronograma$/, titulo: 'Cronograma', simulado: false, exemplo: 'obra', render: renderCronograma,
    menu: { rotulo: 'Cronograma', sub: 'Datas, avanço e o que começa na semana', icone: 'gantt', ordem: 5 },
  },
  {
    padrao: /^obra-([a-z0-9]+)-orcamento$/, titulo: 'Orçamento', simulado: false, exemplo: 'obra', render: renderOrcamento,
    menu: { rotulo: 'Orçamento', sub: 'Por etapa, por local e revisões', icone: 'calculadora', ordem: 6, se: podeVerPrecos },
  },
  {
    padrao: /^obra-([a-z0-9]+)-planilha$/, titulo: 'Planilha', simulado: false, exemplo: 'obra', render: renderPlanilha,
    menu: { rotulo: 'Planilha', sub: 'Orçado × realizado, em CSV e PDF', icone: 'tabela', ordem: 7, se: podeVerPrecos },
  },
];

/** Geradores de documento da área (entram na lista única de simulados e de exemplo de js/app.js). */
export const documentos = [...documentosDaPlanilha];
