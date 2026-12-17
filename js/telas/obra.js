// Obra: criar pela frase (tela de confirmação), resumo, e o registro das telas da obra:
// locais, etapas, lista de material com o detalhe do item, cronograma, orçamento e planilha (js/telas/obra/).
// As contas ficam em js/obras.js e em js/nucleo: aqui é só tela.

import * as obras from '../obras.js';
import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import * as permissoes from '../permissoes.js';
import * as perfil from '../perfil.js';
import { avisoDasEstimativasSemCusto as avisoDasSemCusto } from '../nucleo/tijolos.js';
import { parteLigada } from '../instalacao.js';
import { ROTULOS, SELO_REFERENCIA, vale } from '../nucleo/modelo.js';
import { medicoesParaConfirmar } from '../nucleo/medicoes.js';
import { AVISO_ESTRUTURAL } from '../nucleo/estimador.js';
import { previstoDaObra, enderecoDaImagem } from '../nucleo/conteudo.js';
import { tijolosDoApp } from '../nucleo/tijolos.js';
import { tijolosDasDuasObras, NOME_DA_OBRA_DE_LAZER } from '../nucleo/calculadora.js';
import { TEXTOS_DO_ORCAMENTO } from '../nucleo/orcamento-referencia.js';
import {
  html, botao, campo, cartao, secao, lista, linhaValor, nota, progresso, selo, etiqueta, vazio, aviso,
  dinheiro, data, cru, tijolosComIcone, explica, numeros as numerosEmCartoes, icone, avisoDaEstimativa, seloReferencia,
} from '../ui.js';
import { rotaDaObra, nomeCurtoDaEtapa } from './obra/comum.js';
import { imagensDaObra, topicosDaObra, atributoDaImagem, ligarImagensDoPacote } from './conteudo/comum.js';
import { renderLista, renderItem } from './obra/lista.js';
import { renderLocais, renderEtapas } from './obra/locais.js';
import { renderCronograma } from './obra/cronograma.js';
import { renderEtapa } from './obra/etapa.js';
import { renderOrcamento, blocoDaReferenciaNoResumo, explicacaoDaReferencia, origemDaFaixa, origemDoTotal } from './obra/orcamento.js';
import { renderPlanilha, documentos as documentosDaPlanilha } from './obra/planilha.js';
import { renderNovaObraLivre, notaDosTijolosSemConta } from './obra/livre.js';
import { renderPlanta3d, vePlanta3d } from './obra/planta3d.js';
import { rotas as rotasDaPlanta, cartaoDaPlantaDoApp } from './obra/planta.js';
import { rotas as rotasDosDesenhos } from './obra/desenhos.js';
import { renderEstimativa, TEXTOS_DA_TELA_ESTIMATIVA, plantaE3dNoResumo } from './obra/estimativa.js';
import { emEstimativa } from '../nucleo/fase.js';
import { novidadeLigada } from './pergunta-rapida.js';
import { cartaoDoProjetoDaObra } from './revisoes/projeto.js';
import {
  numeroDeTela, medidaDeTela, campoDoModelo, camposDosBlocos, duvidaDeMedida, blocosDeMedidas, caixaDeAvisos, ligarMedidas, medidasDaObra,
  caixaDoAvisoDoCusto, parametrosDoFormulario,
} from './obra/medidas.js';
import { cartaoEstimadoConfirmado, rotaDaRevisao, tituloDaRevisao } from './revisoes/comum.js';
import { lerEquipe, folhaDaObra, fimDoPeriodo, rotaDaRemessa } from './equipe/comum.js';
import { resumoDaEquipeEPrazo, cartaoDaEquipeEPrazo } from './equipe/prazo.js';
import { cartaoDoFechamento } from './fechamento/aviso.js';
import { cartaoDoMaterialDoMes } from './fiscal/material.js';
import { cartoesDeLembrete } from './documentos/lembretes.js';
import { gastoEOrcado } from '../nucleo/gasto-do-mes.js';
import { iconesDaObra, iconesDaGrade, gradeDeIcones } from './inicio/icones.js';
import { desenharBarra, continuarAnexo } from './inicio/barra.js';
import { tirarIntencaoDeAnexar, tirarDestinoDaEstimativa, anotarEstimativaMontada } from './inicio/pedido.js';
import { contaParaCliente, plantaE3dDoTipo } from './inicio/calculadora.js';
import { nomesDasPessoasDaConta } from './compras/pedidos.js';
import * as ia from '../servicos/ia.js';
import * as bases from '../bases.js';
import { campoComVoz } from './voz.js';
import { pensandoEm, linhaDasRegras, linhaDePrivacidade } from './ia-selo.js';
import { campoComDuvida, linhaComDuvida } from './duvida.js';

export const FRASE_DE_EXEMPLO = 'casa térrea de 80 m², 2 quartos, padrão médio';

/** Os exemplos de um toque embaixo do campo da frase (preenchem o campo). */
export const EXEMPLOS_DA_FRASE = Object.freeze([
  Object.freeze({ rotulo: 'Casa de 80 m²', frase: FRASE_DE_EXEMPLO }),
  Object.freeze({ rotulo: 'Muro de 30 m', frase: 'muro de 30 metros com 2 de altura' }),
  Object.freeze({ rotulo: 'Galpão 10 × 20', frase: 'galpão de 10 por 20' }),
]);

/**
 * Liga os exemplos de um toque do formulário da frase (um ouvinte só, no documento: vale para "Minhas obras", "Criar
 * obra" e a obra nova da vida). O texto vai para o campo e o cursor fica no fim dele.
 */
let exemplosLigados = false;
function ligarExemplosDaFrase() {
  if (exemplosLigados || typeof document === 'undefined') return;
  exemplosLigados = true;
  document.addEventListener('click', (evento) => {
    const el = evento.target instanceof Element ? evento.target.closest('[data-frase-exemplo]') : null;
    if (!el) return;
    const form = el.closest('form');
    const caixa = form ? form.querySelector('[name=frase]') : null;
    if (!caixa) return;
    caixa.value = el.dataset.fraseExemplo || '';
    caixa.dispatchEvent(new Event('input', { bubbles: true }));
    caixa.focus();
    try { caixa.setSelectionRange(caixa.value.length, caixa.value.length); } catch { /* campo sem seleção */ }
  });
}

/** O rótulo do campo da frase para quem faz orçamento para um cliente (estimativa primeiro). */
export const FRASE_PARA_O_CLIENTE = 'Conte em uma frase o que o cliente vai construir';

/**
 * Campo da frase (com o microfone) e o botão de montar a estimativa. Usado na tela inicial e em "Criar obra".
 * Com a IA ligada, a linha de privacidade fica perto do botão (a frase vai para a IA).
 * o.duvida: o botão de dúvida na linha do rótulo (em "Criar obra"; a tela inicial é de outra frente).
 * o.comecada: a obra já começou (o objetivo do perfil é "Organizar uma obra que já começou"): o rótulo fala da obra que
 * a pessoa está fazendo, não de uma obra nova (docs/inicio-do-app.md, achado 11d).
 * o.paraCliente: quem faz orçamento para um cliente (estimativa primeiro): "o que o cliente vai construir".
 */
export function formularioDaFrase(valor = '', o = {}) {
  ligarExemplosDaFrase();
  const comIA = Boolean(ia.estadoAgora() && ia.estadoAgora().ligada);
  const campoDaFrase = campoComVoz({
    // paraCliente (estimativa primeiro): quem faz orçamento para um cliente não é quem vai construir.
    rotulo: o.comecada ? 'Conte em uma frase a obra que está fazendo' : (o.paraCliente ? FRASE_PARA_O_CLIENTE : 'Conte em uma frase o que você vai construir'),
    nome: 'frase',
    tipo: 'textarea',
    linhas: 3,
    maximo: 300,
    valor,
    // "Ex.:" na frente e cor mais clara (css/base.css, --texto-exemplo): o exemplo não parece texto já escrito.
    exemplo: `Ex.: ${FRASE_DE_EXEMPLO}`,
    dica: 'Diga o tipo de obra e as medidas.',
  });
  // Exemplos de um toque: preenchem o campo (a pessoa confere e muda o que quiser).
  const exemplos = html`<div class="frase-exemplos" role="group" aria-label="Exemplos para preencher" data-frase-exemplos>
    ${EXEMPLOS_DA_FRASE.map((ex) => html`<button class="chip frase-exemplo" type="button" data-frase-exemplo="${ex.frase}">${ex.rotulo}</button>`)}
  </div>`;
  return html`<form class="pilha frase" data-acao="frase" novalidate>
    ${o.duvida ? campoComDuvida(campoDaFrase, 'frase-da-obra', { rotulo: 'o que escrever na frase' }) : campoDaFrase}
    ${exemplos}
    <div data-ia-pensando-frase></div>
    ${comIA ? linhaDePrivacidade() : ''}
    ${botao({ rotulo: o.paraEstimativa ? TEXTOS_DA_NOVA_ESTIMATIVA.montar : 'Montar estimativa', envia: true, icone: 'avancar', largo: true })}
  </form>`;
}

// "Mudar detalhes" tocado: a confirmação de obra nova mostra o formulário inteiro até a obra nascer ou a frase mudar.
let detalhesAbertos = null; // a frase do rascunho com os detalhes abertos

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
    detalhesAbertos = null;
    if (ctx.rota === 'nova-obra') ctx.atualizar();
    else ctx.ir('nova-obra');
  };
}

// ───────────────────────── criar obra ─────────────────────────

/** O objetivo do perfil é "Organizar uma obra que já começou"? Nunca segura a tela: erro ou perfil desligado é false. */
async function obraJaComecada() {
  return perfil.obraJaComecadaAgora();
}

/**
 * Estimativa primeiro (js/nucleo/fase.js): os textos da conferência quando o que nasce é uma estimativa (a obra só
 * começa no "Iniciar a obra"). Com a novidade desligada, ou para quem disse que a obra já começou, valem os de sempre.
 */
const TEXTOS_DA_NOVA_ESTIMATIVA = Object.freeze({
  titulo: 'Nova estimativa',
  semFrase: 'O app lê a frase e mostra tudo para você conferir antes de montar a estimativa.',
  pronto: 'Pronto para montar a estimativa',
  montar: 'Montar a estimativa',
  feita: 'Estimativa pronta. A obra só começa quando você tocar em Iniciar a obra.',
  feitasAsDuas: 'Estimativas prontas: a da casa e a da área de lazer. A obra só começa quando você tocar em Iniciar a obra.',
  soACasa: 'A estimativa da casa ficou pronta. A da área de lazer não:',
  feitaADoLazer: 'Estimativa da área de lazer pronta. A casa que já existe ficou fora do orçamento.',
  daCalculadora: 'Veio da calculadora: confira cada campo antes de montar a estimativa.',
  lidoPelaIa: 'Lido pela IA, confira cada campo antes de montar a estimativa.',
  marcaDoLazer: 'Montar também a estimativa da área de lazer, na mesma casa',
  outraNaCasa: 'Outra estimativa na mesma casa, com os serviços de cada item.',
  semSaldoParaAsDuas: 'Os Tijolos do app não bastam para as duas estimativas. Desmarque a área de lazer para montar só a da casa.',
  soOLazer: 'A casa que já existe fica fora do orçamento. Só a área de lazer entra na estimativa.',
  nome: 'Nome da estimativa',
  nomeDoOrcamento: 'Nome do orçamento',
  exemploDoNome: 'Ex.: Casa da rua de cima',
});

/**
 * Para onde a conferência leva depois de montar a estimativa: a tela Estimativa, ou a planta (ou o 3D) quando a pessoa
 * veio pelo bloco "Planta e 3D" da calculadora e o tipo criado aceita. O destino só vale para a frase em que foi pedido.
 */
function rotaDepoisDeMontar(obra, frase) {
  const destino = tirarDestinoDaEstimativa(frase);
  const base = `obra-${obra.id}`;
  if (!destino) return base;
  const tem = plantaE3dDoTipo({ tipo: (obra.parametros && obra.parametros.tipo) || obra.tipo });
  if (destino === 'planta' && tem.planta) return `${base}-planta`;
  if (destino === 'planta-3d' && tem.tresD) return `${base}-planta-3d`;
  return base;
}

/**
 * De onde vem a faixa da área de lazer na conferência (achado da conferência da etapa B): com a referência do estado
 * no total, "referência do estado + preço de loja de exemplo"; sem ela, o selo "preço de exemplo".
 */
function origemDaFaixaDoLazer(lazer) {
  if (lazer && lazer.referencia && lazer.referencia.noTotal) return html`<span class="mudo pequeno" data-origem-da-faixa>${TEXTOS_DO_ORCAMENTO.origemDaFaixa}</span>`;
  return selo('exemplo', 'preço de exemplo');
}

/**
 * A linha curta da obra para a confirmação ("Casa térrea · 80 m² · Quartos: 2 · Banheiros: 1"): os campos que o
 * modelo sempre pede e os opcionais que vieram marcados.
 */
export function resumoCurtoDaObra(leitura) {
  const partes = [];
  const num = (v) => String(Number(Number(v).toFixed(2))).replace('.', ',');
  for (const def of leitura.campos || []) {
    const v = leitura.parametros ? leitura.parametros[def.campo] : undefined;
    if (v === undefined || v === null || v === '' || v === false) continue;
    if (def.opcional && def.tipo !== 'sim-nao' && !(Number(v) > 0)) continue;
    if (/^(terreno|construcao)/.test(def.campo)) continue;
    const curto = String(def.rotulo || def.campo).replace(/\s*[(,].*$/, '');
    if (def.tipo === 'sim-nao') partes.push(curto);
    else if (def.tipo === 'opcao') {
      const rotulo = (ROTULOS[def.campo] && ROTULOS[def.campo][v]) || (ROTULOS.padrao && ROTULOS.padrao[v]) || v;
      partes.push(def.campo === 'padrao' ? `Padrão ${String(rotulo).toLocaleLowerCase('pt-BR')}` : `${curto}: ${rotulo}`);
    } else if (def.unidade === 'm²' && partes.length === 0) partes.push(`${num(v)} m²`);
    else partes.push(`${curto}: ${typeof v === 'number' ? num(v) : v}${def.unidade ? ` ${def.unidade}` : ''}`);
  }
  return partes;
}

/**
 * A nota do saldo que não cobre a estimativa, no formulário inteiro da conferência. Com a novidade desligada, a de
 * sempre (a frase com o link "Comprar Tijolos do app"). Estimativa primeiro: a frase e, embaixo, o botão de 44 px
 * "Comprar Tijolos do app", só quando a compra está ligada nesta versão (sem ela, o botão levaria a uma tela onde não
 * dá para comprar; a folha de trava de "Montar a estimativa" diz isso).
 */
async function notaDoSaldoQueNaoCobre(custo) {
  if (!novidadeLigada('estimativaPrimeiro')) return nota({ tipo: 'alerta', texto: html`${custo.texto} <a href="#tijolos-comprar">Comprar Tijolos do app</a>` });
  const comprar = custo.motivo === 'tijolos' && await permissoes.compraLigada();
  return html`<div class="pilha-p" data-sem-saldo-no-formulario>${nota({ tipo: 'alerta', texto: custo.texto })}
    ${comprar ? botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar', tipo: 'texto', icone: 'tijolos', largo: true, dados: { 'comprar-na-conferencia': '' } }) : ''}</div>`;
}

async function renderNovaObra(ctx) {
  await iaLigada(); // o estado da IA já calculado: o formulário sabe se mostra a linha de privacidade
  const rascunho = obras.rascunho();
  // Estimativa primeiro: o que nasce aqui é uma estimativa (fase: 'estimativa'); a obra começa no "Iniciar a obra".
  const paraEstimativa = await perfil.nasceComoEstimativa();
  const T = TEXTOS_DA_NOVA_ESTIMATIVA;
  if (paraEstimativa) ctx.titulo(T.titulo);
  else if (novidadeLigada('estimativaPrimeiro')) ctx.titulo('Criar obra'); // a obra que já começou nasce iniciada
  // "Pra um cliente": o nome é o do orçamento (o prestador faz vários) e fica à vista na confirmação curta.
  const paraCliente = paraEstimativa && await contaParaCliente();
  if (!rascunho) {
    const comecada = await obraJaComecada();
    ctx.mostrar(html`
      <p class="mudo">${paraEstimativa ? T.semFrase : 'O app lê a frase, monta a estimativa e mostra tudo para você conferir antes de criar a obra.'}</p>
      ${formularioDaFrase('', { duvida: true, comecada, paraCliente, paraEstimativa })}`);
    ctx.acoes({ frase: aoEnviarFrase(ctx) });
    return;
  }
  // A casa que já existe (calculadora, js/nucleo/imovel-e-area.js): a casa fica fora; só a obra da área de lazer nasce.
  if (rascunho.imovel && rascunho.imovel.onde === 'lazer' && rascunho.lazer) {
    await renderSoDaAreaDeLazer(ctx, rascunho, { paraEstimativa, paraCliente });
    return;
  }

  // O que a IA leu (quando veio) passa pela mesma validação e pela mesma tela; sem IA, valem as regras do app.
  // O que veio da calculadora da tela inicial tem o mesmo formato e passa pelo mesmo caminho (decisão do dono, 06/12/2026).
  const daCalculadora = rascunho.origem === 'calculadora' && Boolean(rascunho.entendido);
  const leitura = (rascunho.origem === 'ia' || daCalculadora) && rascunho.entendido
    ? await obras.lerEntendido(rascunho.entendido, rascunho.tipo, rascunho.respostas)
    : await obras.lerFrase(rascunho.frase, rascunho.tipo, rascunho.respostas);
  if (daCalculadora) leitura.lido.origem = 'calculadora';
  // As respostas do "Detalhar a obra" que mudam um campo (pé-direito, altura do muro, fundura...): o campo mostra o
  // número da resposta, marcado "Da sua resposta", e o que a pessoa deixar aqui vence (obras.criarObra tira a resposta
  // que não bate). Achado da conferência, 06/12/2026: antes o campo mostrava o valor antigo e a resposta passava por cima.
  const doDetalhar = rascunho.detalhes && leitura.modelo ? await obras.camposDasEscolhas(leitura.modelo, leitura.parametros, rascunho.detalhes) : {};
  for (const [nome, c] of Object.entries(doDetalhar)) {
    leitura.parametros[nome] = c.valor;
    leitura.presumido = (leitura.presumido || []).filter((x) => x !== nome);
  }
  leitura.doDetalhar = doDetalhar;
  leitura.detalhes = rascunho.detalhes || null;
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
  // Modo servidor sem a conta da nuvem: o custo e o saldo deste aparelho não valem lá (permissoes.linhaDosTijolosSemConta).
  const semConta = ctx.tijolosSemConta || null;
  const duas = lazer && !semConta ? tijolosDasDuasObras(await permissoes.contexto(null)) : null;
  const lazerSemConta = semConta === permissoes.TEXTOS_SEM_CONTA_NO_SERVIDOR.primeira ? permissoes.TEXTOS_SEM_CONTA_NO_SERVIDOR.lazer : '';
  const blocoDoLazer = lazer && leitura.modelo ? html`<section class="cartao pilha-p" data-lazer-da-calculadora>
      ${linhaComDuvida(html`<h3>Área de lazer</h3>`, 'calc-lazer', { rotulo: 'a área de lazer' })}
      <p class="mudo">${paraEstimativa ? T.outraNaCasa : 'Outra obra na mesma casa, com os serviços de cada item.'}</p>
      <ul class="entendi-lista" data-lazer-itens>${lazer.itens.map((i) => html`<li>${i.nome}${i.tamanho ? ` ${i.tamanho}` : ''}</li>`)}</ul>
      <p data-lazer-faixa>Fica entre ${dinheiro(lazer.faixa.minimo)} e ${dinheiro(lazer.faixa.maximo)} ${origemDaFaixaDoLazer(lazer)}</p>
      <label class="campo campo-marca"><input type="checkbox" name="criarLazer" data-criar-lazer${lazer.criar ? html` checked` : ''}><span>${paraEstimativa ? T.marcaDoLazer : 'Criar também a área de lazer como outra obra na mesma casa'}</span></label>
      ${duas ? linhaValor('Montar a estimativa da área de lazer', duas.lazer > 0 ? tijolosComIcone(duas.lazer) : (custo.usoDoPlano ? 'incluído no plano' : 'sem custo')) : ''}
      ${duas && !duas.cobre ? html`<div data-lazer-sem-saldo>${nota({ tipo: 'alerta', texto: paraEstimativa ? T.semSaldoParaAsDuas : 'Os Tijolos do app não bastam para as duas obras. Desmarque a área de lazer para criar só a casa.' })}</div>` : ''}
      ${lazerSemConta ? html`<p class="mudo" data-lazer-sem-conta>${lazerSemConta}</p>` : ''}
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
  // Conferência de 07/12/2026: quem escreveu "área de lazer" se perde aqui; o botão de dúvida explica como calcular só
  // esse pedaço.
  const recadoDaSobra = sobrou.length ? html`<div data-nao-entendido>${linhaComDuvida(nota({
    tipo: 'alerta',
    titulo: `Não entendi: ${sobrou.join(', ')}.`,
    texto: 'Isso ficou fora da estimativa. Se precisar, calcule esse pedaço à parte.',
  }), 'calc-so-uma-area', { rotulo: 'calcular só esse pedaço' })}</div>` : '';

  // Tipo sem medidas de terreno (piscina, calçada, laje, reformas...): o terreno que a frase citou não entra em campo
  // nenhum. A linha diz isso, para nada sumir calado. O terreno nunca vira a medida da obra. Lido pela IA, quem diz o
  // que é do terreno são as regras do app, lendo a mesma frase.
  const semBlocoDoTerreno = Boolean(leitura.modelo) && !leitura.modelo.medidas?.terreno;
  const doTerreno = !semBlocoDoTerreno ? []
    : Array.isArray(leitura.lido.doTerreno) ? leitura.lido.doTerreno
      : rascunho.frase ? (await obras.lerFrase(rascunho.frase, leitura.tipo)).lido.doTerreno || [] : [];
  const terrenoFora = semBlocoDoTerreno && doTerreno.length > 0
    ? html`<p class="mudo pequeno" data-terreno-fora>O terreno que a frase cita não entra na estimativa deste tipo de obra.</p>` : '';

  // Revisão de uso (rodada 2, item 8): com tudo entendido (tipo, medidas, nada faltando e nenhuma pergunta), a tela é
  // uma confirmação curta ("Casa térrea · 80 m² · Quartos: 2…", o custo e "Criar obra"); "Mudar detalhes" abre o
  // formulário inteiro, que continua na página (é ele que vai no "Criar obra"). Número fora da faixa, medida presumida
  // pergunta da leitura ou o limite do plano: o formulário inteiro, para a pessoa conferir.
  // Estimativa primeiro (acabamentos, 12/2026): o saldo que não paga a estimativa também fica na confirmação curta (antes
  // vinha o formulário inteiro, com o nome no fim da página). A tela curta diz que o saldo não cobre, e "Montar a
  // estimativa" abre a folha de trava da porta (js/permissoes.js), como sempre: nada nasce sem os Tijolos do app.
  const semSaldo = !custo.ok && custo.motivo === 'tijolos';
  const custoNaCurta = custo.ok ? (!custo.limite || Boolean(paraEstimativa && custo.semCusto)) : (paraEstimativa && semSaldo);
  const curta = Boolean(leitura.modelo && leitura.tipo) && !(leitura.faltou || []).length && !(leitura.duvidas || []).length
    && !(leitura.ajustado || []).length && !Object.keys(leitura.medidasPresumidas || {}).length && !leitura.lido?.perguntas?.length && !Object.keys(leitura.doDetalhar || {}).length && leitura.lido?.origem !== 'ia'
    && !sobrou.length && !lazer && !semConta && custoNaCurta && !terrenoFora && detalhesAbertos !== rascunho.frase;
  // O campo do nome é um só (name="nome"). Na confirmação curta do prestador ele fica à vista, em cima do resumo, e não
  // é exigido: vazio, vale o nome do tipo. "Mudar detalhes" leva o mesmo campo para o lugar dele no formulário inteiro.
  const nomeSugerido = leitura.modelo
    ? (leitura.lido.tipo === leitura.tipo && leitura.lido.nomeSugerido ? leitura.lido.nomeSugerido : leitura.modelo.nome) : '';
  const nomeAVista = curta && paraCliente;
  const campoDoNome = !leitura.modelo ? ''
    : nomeAVista ? campo({ rotulo: T.nomeDoOrcamento, nome: 'nome', valor: '', exemplo: T.exemploDoNome, maximo: 80 })
      : campo({
        rotulo: paraCliente ? T.nomeDoOrcamento : (paraEstimativa ? T.nome : 'Nome da obra'), nome: 'nome', valor: nomeSugerido,
        ...(paraCliente ? { exemplo: T.exemploDoNome } : {}), obrigatorio: true, maximo: 80,
      });
  const resumoCurto = curta ? html`<section class="cartao pilha-p obra-curta" data-confirmacao-curta>
      <p class="obra-curta-tipo">${leitura.modelo.nome}</p>
      <p class="obra-curta-linha" data-resumo-curto>${resumoCurtoDaObra(leitura).join(' · ')}</p>
      ${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : (custo.usoDoPlano ? 'incluído no plano' : 'sem custo'))}
      ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}
      ${custo.semCusto ? html`<p class="pequeno" data-sem-custo-usadas>${avisoDasSemCusto(custo).titulo} ${avisoDasSemCusto(custo).texto}</p>` : ''}
      ${semSaldo ? html`<div data-sem-saldo-na-curta>${nota({ tipo: 'alerta', texto: custo.texto })}</div>` : ''}
      <p class="mudo pequeno">Estimativa, não projeto. Dá para mudar tudo depois. ${seloReferencia()}</p>
    </section>` : '';
  // O saldo que não cobre, no formulário inteiro. Estimativa primeiro: o caminho de comprar é um botão de 44 px (o link
  // dentro da frase tinha 37 px) e só aparece quando dá para comprar nesta versão; sem a compra, a folha de trava diz.
  const semSaldoNoFormulario = custo.ok ? '' : await notaDoSaldoQueNaoCobre(custo);

  const corpo = leitura.modelo ? html`
      ${daCalculadora ? html`<div data-da-calculadora>${nota({ tipo: 'info', texto: paraEstimativa ? T.daCalculadora : 'Veio da calculadora: confira cada campo antes de criar a obra.' })}</div>` : ''}
      ${rascunho.detalhes ? html`<p class="mudo pequeno" data-com-escolhas>Vai com as escolhas do "Detalhar a obra". Trocar o tipo de obra deixa as escolhas de fora.${Object.keys(doDetalhar).length ? ' Os campos que vieram das suas respostas estão marcados: se mudar um deles aqui, vale o número daqui e a resposta sai das escolhas.' : ''}</p>` : ''}
      ${!daCalculadora && leitura.lido.origem === 'ia'
    ? html`<div data-lido-pela-ia>${nota({ tipo: 'info', texto: paraEstimativa ? T.lidoPelaIa : 'Lido pela IA, confira cada campo antes de criar a obra.' })}</div>`
    : ''}
      ${!daCalculadora && leitura.lido.origem !== 'ia' ? linhaDasRegras(avisoDaFrase && avisoDaFrase.frase === rascunho.frase ? avisoDaFrase.aviso : '') : ''}
      ${terrenoFora}
      ${duvidaDeMedida(leitura)}
      ${blocosDeMedidas(leitura)}
      ${leitura.campos.filter((def) => !nosBlocos.has(def.campo)).map((def) => campoDoModelo(def, leitura))}
      ${caixaDeAvisos(leitura)}
      ${caixaDoAvisoDoCusto()}
      <div data-lugar-do-nome>${nomeAVista ? '' : campoDoNome}</div>
      ${semConta ? notaDosTijolosSemConta(semConta) : html`${cartao({
        conteudo: html`
          ${linhaComDuvida(linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo'), 'tijolos', { rotulo: 'os Tijolos do app' })}
          ${custo.usoDoPlano ? html`<div data-uso-do-plano-na-estimativa>${linhaValor('No seu plano', custo.usoDoPlano.texto)}</div>` : ''}
          ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
      })}
      ${custo.ok && custo.limite ? html`<div data-limite-do-plano>${nota({ tipo: 'alerta', titulo: custo.semCusto ? avisoDasSemCusto(custo).titulo : 'Você chegou ao limite do plano.', texto: custo.semCusto ? avisoDasSemCusto(custo).texto : `Esta estimativa vai usar ${tijolosDoApp(custo.custo)}. O app pergunta antes de usar.` })}</div>` : ''}
      ${semSaldoNoFormulario}`}
      ${blocoDoLazer}
      ${linhaComDuvida(nota({ tipo: 'info', texto: html`Estimativa não é projeto: tudo nasce "estimado" e dá para mudar depois. ${seloReferencia()}` }), 'orcamento-previo', { rotulo: 'o orçamento prévio' })}` : '';
  const botoesDeCriar = leitura.modelo ? html`<div class="pilha-p" data-botoes-de-criar>
      ${botao({ rotulo: paraEstimativa ? T.montar : 'Criar obra', envia: true, icone: 'certo', largo: true, dados: { principal: '' } })}
      ${curta ? botao({ rotulo: 'Mudar detalhes', acao: 'mudar-detalhes', tipo: 'secundario', icone: 'lapis', largo: true }) : ''}
    </div>` : '';

  ctx.mostrar(html`
    <section class="cartao frase-lida${curta ? ' frase-lida-curta' : ''}">
      <p class="rotulo">${daCalculadora ? 'Da calculadora' : 'Você escreveu'}</p>
      <p class="frase-texto" data-frase>${rascunho.frase}</p>
      ${botao({ rotulo: 'Trocar a frase', acao: 'trocar', tipo: 'texto' })}
    </section>
    ${recadoDoTipo}
    <form class="pilha" data-acao="criar" data-confirmacao${curta ? cru(' data-curta') : ''}>
      <h2>${curta ? (paraEstimativa ? T.pronto : 'Pronto para criar a obra') : (leitura.tipo ? 'Confira o que o app entendeu' : 'Escolha o tipo de obra')}</h2>
      ${nomeAVista ? html`<div data-nome-a-vista>${campoDoNome}</div>` : ''}
      ${resumoCurto}
      <div class="pilha" data-detalhes-da-obra${curta ? cru(' hidden') : ''}>
        ${recadoDaSobra}
        <div class="campo">
          ${linhaComDuvida(html`<label class="campo-rotulo" for="tipo-da-obra">Tipo de obra</label>`, 'frase-da-obra', { rotulo: 'o tipo de obra' })}
          <select class="entrada" id="tipo-da-obra" name="tipo" data-mudou="tipo">
            ${opcoesDeTipo.map((o) => html`<option value="${o.valor}"${o.valor === (leitura.tipo || '') ? html` selected` : ''}>${o.rotulo}</option>`)}
          </select>
        </div>
        ${corpo}
      </div>
      ${botoesDeCriar}
    </form>`);

  const formulario = ctx.raiz.querySelector('form[data-confirmacao]');
  // Abre o formulário inteiro no lugar da confirmação curta ("Mudar detalhes", ou um aviso das medidas ou do custo
  // por m², que a pessoa precisa ver).
  function abrirDetalhes(focar) {
    if (!formulario.hasAttribute('data-curta')) return;
    detalhesAbertos = rascunho.frase;
    const detalhes = formulario.querySelector('[data-detalhes-da-obra]');
    if (detalhes) detalhes.hidden = false;
    const curto = formulario.querySelector('[data-confirmacao-curta]');
    if (curto) curto.hidden = true;
    // O nome que estava à vista (prestador) vai para o lugar dele no formulário inteiro: o mesmo campo, com o que já foi escrito.
    const aVista = formulario.querySelector('[data-nome-a-vista]');
    const lugarDoNome = formulario.querySelector('[data-lugar-do-nome]');
    if (aVista && lugarDoNome) {
      lugarDoNome.append(...aVista.childNodes);
      aVista.remove();
    }
    formulario.removeAttribute('data-curta');
    const titulo = formulario.querySelector('h2');
    if (titulo) titulo.textContent = 'Confira o que o app entendeu';
    const mudar = formulario.querySelector('[data-acao=mudar-detalhes]');
    if (mudar) mudar.hidden = true;
    const primeiro = focar && detalhes && detalhes.querySelector('select, input, textarea');
    if (primeiro) primeiro.focus();
  }
  const comAviso = () => {
    const custo = formulario.querySelector('[data-aviso-do-custo]');
    const medidas = formulario.querySelector('[data-avisos-das-medidas]');
    if ((custo && custo.dataset.direcao) || (medidas && medidas.textContent.trim())) abrirDetalhes(false);
  };
  if (formulario.hasAttribute('data-curta')) {
    comAviso();
    const vigia = new MutationObserver(comAviso);
    vigia.observe(formulario, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-direcao'] });
    ctx.aoSair(() => vigia.disconnect());
  }
  ctx.acoes({
    ...ligarMedidas(ctx, formulario, leitura),
    trocar: () => {
      obras.esquecerRascunho();
      detalhesAbertos = null;
      ctx.atualizar();
    },
    'mudar-detalhes': () => abrirDetalhes(true),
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
      if (criarLazer && !semConta) {
        // As duas obras ou nenhuma: sem Tijolos do app para as duas, nada nasce (a pessoa desmarca e cria só a casa).
        // No modo servidor sem a conta, o saldo deste aparelho não vale: a área de lazer pede para entrar ao ser criada.
        const agora = tijolosDasDuasObras(await permissoes.contexto(null));
        if (agora && !agora.cobre) {
          aviso(paraEstimativa ? T.semSaldoParaAsDuas : 'Os Tijolos do app não bastam para as duas obras. Desmarque a área de lazer para criar só a casa.', { tipo: 'erro' });
          return;
        }
      }
      if (enviar) enviar.disabled = true;
      const parametros = parametrosDoFormulario(valores, leitura.modelo);
      // Caixa de marcar que veio de uma resposta e a pessoa desmarcou: vai como "não", para valer o que está na tela.
      for (const nome of Object.keys(doDetalhar)) {
        const caixa = form.querySelector(`input[type=checkbox][name="p-${nome}"]`);
        if (caixa && parametros[nome] === undefined) parametros[nome] = caixa.checked;
      }
      let feito;
      try {
        // Cidade, UF e em nome de quem saem as notas não são perguntados aqui: o app pergunta na primeira compra
        // (Comprei) ou em Notas (conferência da junção A1, 07/12/2026). O estado e a cidade que o perfil já sabe vão
        // junto (junção do MVP, etapa B): o orçamento da obra usa o mesmo preço do estado da calculadora. As escolhas
        // do "Detalhar a obra" (da calculadora) vão junto: a obra nasce com elas, pela mesma conta da conversa.
        const lugar = await perfil.lugarDoPerfilAgora();
        feito = await obras.criarObra({
          // Nome em branco (o do orçamento do prestador não é exigido): vale o nome do tipo.
          conta: ctx.conta, frase: rascunho.frase, nome: String(valores.nome || '').trim() || nomeSugerido, parametros, ...lugar,
          ...(paraEstimativa ? { fase: 'estimativa' } : {}),
          ...(rascunho.detalhes ? { detalhes: rascunho.detalhes } : {}),
          // O que já existe (calculadora, "Só uma área"): só referência, fora do orçamento (obras.parametros.imovel).
          ...(rascunho.imovel ? { imovel: rascunho.imovel } : {}),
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
      detalhesAbertos = null;
      // O cadastro se completa com o uso (completarPeloUso): não espera.
      perfil.avisarObraCriada(feito.obra);
      // A resposta do "Detalhar a obra" que não batia com o número deixado na conferência saiu das escolhas.
      const tiradas = feito.escolhasTiradas || [];
      const daConferencia = tiradas.length
        ? ` Valeu o número que você deixou na conferência: ${tiradas.map((t) => `"${t.rotulo}"`).join(', ')} saiu das escolhas.`
        : '';
      if (criarLazer) {
        const segunda = await obras.criarObraLivreNaCasa({
          conta: ctx.conta, casa: feito.obra.casa, origem: feito.obra.id, frase: rascunho.frase, nome: NOME_DA_OBRA_DE_LAZER,
          padrao: lazer.padrao, linhas: lazer.linhas, lazer: true,
          ...(paraEstimativa ? { fase: 'estimativa' } : {}),
        });
        if (segunda.ok) aviso(`${paraEstimativa ? T.feitasAsDuas : 'Criadas a obra da casa e a da área de lazer, na mesma casa.'}${daConferencia}`, { tipo: 'ok' });
        else if (!segunda.avisado) aviso(`${paraEstimativa ? T.soACasa : 'A obra da casa foi criada. A área de lazer não:'} ${segunda.texto}`, { tipo: 'erro' });
      } else {
        aviso(`${paraEstimativa ? T.feita : 'Obra criada com a estimativa do app.'}${daConferencia}`, { tipo: 'ok' });
      }
      // A conta da calculadora virou a estimativa: a tela inicial recolhe a calculadora, limpa (inicio/pedido.js).
      if (paraEstimativa) anotarEstimativaMontada();
      // Estimativa primeiro: a estimativa toma o lugar da conferência no histórico (o Voltar cai no Início, e não na
      // tela "Nova estimativa" em branco).
      if (paraEstimativa) ctx.irNoLugar(rotaDepoisDeMontar(feito.obra, rascunho.frase));
      else ctx.ir(`obra-${feito.obra.id}`);
    },
  });
}

/**
 * A conferência da área de lazer quando a casa já existe: os itens e a faixa da calculadora, o nome, a cidade e o
 * custo. "Criar obra" cria só a obra da área de lazer (obras.criarObraLivre com lazer: true), com o que já existe
 * guardado como referência (parametros.imovel).
 */
async function renderSoDaAreaDeLazer(ctx, rascunho, o = {}) {
  const lazer = rascunho.lazer;
  const custo = ctx.permissao('estimativa');
  const paraEstimativa = o.paraEstimativa === true;
  const paraCliente = o.paraCliente === true;
  const T = TEXTOS_DA_NOVA_ESTIMATIVA;
  const semSaldoNoFormulario = custo.ok ? '' : await notaDoSaldoQueNaoCobre(custo);
  ctx.mostrar(html`
    <section class="cartao frase-lida">
      <p class="rotulo">Da calculadora</p>
      <p class="frase-texto" data-frase>${rascunho.frase}</p>
      ${botao({ rotulo: 'Trocar a frase', acao: 'trocar', tipo: 'texto' })}
    </section>
    <form class="pilha" data-acao="criar-so-do-lazer" data-confirmacao data-so-da-area-de-lazer>
      <h2>Área de lazer da casa que já existe</h2>
      ${nota({ tipo: 'info', texto: paraEstimativa ? T.soOLazer : 'A casa que já existe fica fora do orçamento. Só a área de lazer vira obra.' })}
      <section class="cartao pilha-p" data-lazer-da-calculadora>
        <ul class="entendi-lista" data-lazer-itens>${lazer.itens.map((i) => html`<li>${i.nome}${i.tamanho ? ` ${i.tamanho}` : ''}</li>`)}</ul>
        <p data-lazer-faixa>Fica entre ${dinheiro(lazer.faixa.minimo)} e ${dinheiro(lazer.faixa.maximo)} ${origemDaFaixaDoLazer(lazer)}</p>
      </section>
      ${campo({
        rotulo: paraCliente ? T.nomeDoOrcamento : (paraEstimativa ? T.nome : 'Nome da obra'), nome: 'nome', valor: NOME_DA_OBRA_DE_LAZER,
        ...(paraCliente ? { exemplo: T.exemploDoNome } : {}), obrigatorio: true, maximo: 80,
      })}
      ${cartao({
        conteudo: html`
          ${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
          ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
      })}
      ${semSaldoNoFormulario}
      ${nota({ tipo: 'info', texto: html`Estimativa não é projeto: tudo nasce "estimado" e dá para mudar depois. ${seloReferencia()}` })}
      ${botao({ rotulo: paraEstimativa ? T.montar : 'Criar obra', envia: true, icone: 'certo', largo: true })}
    </form>`);
  ctx.acoes({
    trocar: () => {
      obras.esquecerRascunho();
      ctx.atualizar();
    },
    'criar-so-do-lazer': async (form, evento, valores) => {
      const enviar = form.querySelector('button[type=submit]');
      if (enviar) enviar.disabled = true;
      let feito;
      try {
        // Como na conferência de sempre (junção A1): cidade, UF e notas não são perguntados aqui; o estado e a cidade
        // que o perfil já sabe vão junto.
        const lugar = await perfil.lugarDoPerfilAgora();
        feito = await obras.criarObraLivre({
          conta: ctx.conta, frase: rascunho.frase, nome: valores.nome, ...lugar,
          padrao: lazer.padrao, linhas: lazer.linhas, lazer: true, imovel: rascunho.imovel,
          ...(paraEstimativa ? { fase: 'estimativa' } : {}),
        });
      } finally {
        if (enviar && (!feito || !feito.ok)) enviar.disabled = false;
      }
      if (!feito.ok) {
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        return;
      }
      obras.esquecerRascunho();
      perfil.avisarObraCriada(feito.obra);
      aviso(paraEstimativa ? T.feitaADoLazer : 'Obra da área de lazer criada. A casa que já existe ficou fora do orçamento.', { tipo: 'ok' });
      // O destino guardado (Planta e 3D) não vale para a área de lazer sozinha: sai da memória e a tela é a Estimativa.
      tirarDestinoDaEstimativa(rascunho.frase);
      if (paraEstimativa) {
        anotarEstimativaMontada();
        ctx.irNoLugar(`obra-${feito.obra.id}`);
      } else ctx.ir(`obra-${feito.obra.id}`);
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
    return { titulo: `${h.quemNome || 'Alguém da obra'}: ${h.acao.replace(/^aguardando o titular: /, '')}`, sub: `${data(h.quando)}${falta}`, icone: 'tijolos' };
  });
  return html`<div data-aguardando-titular="${pendentes.length}">${secao('Aguardando você', html`
    ${explica('Não aconteceram: faltaram Tijolos do app ou a sua primeira compra. Dá para fazer de novo.')}
    ${lista(linhas)}
    <div class="acoes">${botao({ rotulo: 'Comprar Tijolos do app', href: '#tijolos-comprar', icone: 'tijolos', tipo: 'secundario', largo: true })}</div>`, undefined, 'tijolos')}</div>`;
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
    icone: 'placaDeObra',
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
 * Com `rede` (o padrão, para a primeira tela), entram também as consultas online de hoje da conta que entrou: as que
 * ela marcou como cliente (js/telas/rede/consultas.js) e as do cadastro de profissional dela
 * (js/telas/profissional/consultas.js). No "ver como" elas ficam de fora (não são da obra).
 * @param {{lembretes?: boolean, rede?: boolean}} [o] lembretes: false deixa de fora os lembretes de documentação;
 *   rede: false deixa de fora as consultas online (o Resumo de uma obra)
 * @returns {Promise<Array>} trechos prontos (vazio quando não há nada)
 */
export async function cartoesParaFazer(ctx, obras, { lembretes = true, rede = true } = {}) {
  const semCartao = (qual) => (erro) => {
    console.error(`Não deu para montar o cartão de ${qual}:`, erro);
    return '';
  };
  // A estimativa fica de fora (js/nucleo/fase.js): fechar a semana e o material do mês são da obra iniciada.
  const abertas = (obras || []).filter((o) => o && !o.removido && o.situacao !== 'fechada' && !emEstimativa(o));
  const porObra = await Promise.all(abertas.map((o) => Promise.all([
    cartaoDoFechamento(ctx, o).catch(semCartao('fechamento')),
    cartaoDoMaterialDoMes(ctx, o).catch(semCartao('material do mês')),
  ])));
  const deDocumentos = lembretes ? await cartoesDeLembrete(ctx).catch(semCartao('lembrete')) : '';
  const daRede = rede ? await cartoesDaRede(ctx).catch(semCartao('consulta online')) : [];
  // A consulta de hoje tem hora marcada: vem primeiro (a primeira tela com obra mostra só o primeiro item).
  return [...[].concat(daRede), ...porObra.flat(), deDocumentos].filter(Boolean);
}

/**
 * As consultas online de hoje da conta que entrou (cliente e profissional). Fora da obra: no "ver como" e sem conta,
 * nada. As telas da rede são lidas só quando precisa (a obra não carrega a rede junto).
 */
async function cartoesDaRede(ctx) {
  // Fora do MVP: com a chave 'rede' desligada (js/instalacao.js), nenhuma consulta entra no "Para hoje".
  if (!parteLigada('rede')) return [];
  if (!ctx || !ctx.conta || ctx.verComo) return [];
  if (typeof ctx.observar === 'function') ctx.observar(['consultas', 'profissionais']);
  const [doCliente, doProfissional] = await Promise.all([
    import('./rede/consultas.js').then((m) => m.cartoesDeHoje()),
    import('./profissional/consultas.js').then((m) => m.cartaoDasProximas(ctx)),
  ]);
  return [...doCliente, doProfissional];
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
        icone: 'esquadro',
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
        icone: 'carimbo',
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
          icone: 'envelope',
          href: `#${rotaDaRemessa(obra.id)}`,
          dados: { aviso: 'remessa', quantos: aReceber.length },
        });
      }
    }
  }
  // As consultas online não são da obra: ficam no "Para hoje" da primeira tela.
  const cartoes = await cartoesParaFazer(ctx, [obra], { rede: false });
  if (!itens.length && !cartoes.length) return '';
  return html`<div data-avisos-do-resumo>${secao('Para fazer', html`<div class="pilha-p">${cartoes}${itens.length ? lista(itens) : ''}</div>`, undefined, 'prancheta')}</div>`;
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
    icone: 'chaveDaCasa',
    sub: fechada ? 'Fechada: só para leitura. A planilha final, as garantias e o que ainda vale estão no arquivo.' : 'Esta obra é de uma casa que já teve obra: projetos finais, notas e garantias das obras anteriores.',
    rodape: html`<div class="acoes">
      ${fechada ? botao({ rotulo: 'Abrir o arquivo da obra', href: `#${rotaDaObra(obra.id, 'arquivo')}`, icone: 'gaveteiro', tipo: 'secundario', largo: true, dados: { caminho: 'arquivo' } }) : ''}
      ${comCasa ? botao({ rotulo: 'Abrir a memória da casa', href: `#casa-${obra.casa}`, icone: 'chaveDaCasa', tipo: fechada ? 'texto' : 'secundario', largo: true, dados: { caminho: 'casa' } }) : ''}
    </div>`,
  })}</div>`;
}

/**
 * Uma linha no cartão do orçamento quando as escolhas do "Detalhar a obra" guardadas na obra deixaram avisos ou itens
 * com preço aproximado ou sem preço de referência, e o caminho para o Orçamento, onde as linhas aparecem inteiras
 * (junção do MVP, etapa A2, pedido 1 da frente Detalhar). Só monta dentro do cartão, que só existe para quem vê preços.
 */
function escolhasNoResumo(obra, escolhas) {
  const linhas = escolhas?.linhas || [];
  if (!linhas.length) return '';
  const quantas = (tipo) => linhas.filter((l) => l.tipo === tipo).length;
  const partes = [
    [quantas('aviso'), 'aviso', 'avisos'],
    [quantas('aproximado'), 'escolha com preço aproximado', 'escolhas com preço aproximado'],
    [quantas('sem-preco'), 'escolha sem preço de referência', 'escolhas sem preço de referência'],
  ].filter(([n]) => n > 0).map(([n, um, varios]) => `${n} ${n === 1 ? um : varios}`);
  if (!partes.length) return '';
  return html`<div class="pilha-p" data-escolhas-no-resumo>
    <p class="mudo pequeno">Das escolhas do "Detalhar a obra": ${partes.join(', ')}.</p>
    ${botao({ rotulo: 'Ver no Orçamento', href: `#${rotaDaObra(obra.id, 'orcamento')}`, tipo: 'texto', icone: 'calculadora', dados: { 'escolhas-no-orcamento': '' } })}
  </div>`;
}

/**
 * Onde a obra está, em três passos (como o acompanhamento de um pedido): a última etapa feita, a de agora e a próxima,
 * pela ordem das datas previstas. Cada passo diz "Feito", "Agora" ou "Depois" em texto; o ícone é decorativo.
 * Obra nova, nada começado (revisão 3, achado 5): "Feito" diz "nada ainda" (sem o certo), "Agora" é a primeira etapa
 * que falta, com "a começar", e a linha entre os dois fica vazia até a primeira etapa feita.
 * Sem etapas, nada.
 * @param {object[]} etapas
 * @param {string} obraId
 */
export function passosDoRastreio(etapas) {
  const vivas = (etapas || []).filter((e) => e && !e.removido);
  if (!vivas.length) return [];
  const ordem = [...vivas].sort((a, b) => String(a.inicioPrevisto || '9999').localeCompare(String(b.inicioPrevisto || '9999')) || (a.ordem || 0) - (b.ordem || 0));
  const feitas = ordem.filter((e) => e.situacao === 'concluida');
  const emAndamento = ordem.find((e) => e.situacao === 'em-andamento') || null;
  const agora = emAndamento || ordem.find((e) => e.situacao !== 'concluida') || null;
  const depois = ordem.find((e) => e.situacao !== 'concluida' && e !== agora) || null;
  const feita = feitas[feitas.length - 1] || null;
  return [
    { qual: 'feito', rotulo: 'Feito', etapa: feita, nome: feita ? nomeCurtoDaEtapa(feita) : 'nada ainda', icone: feita ? 'certo' : null },
    { qual: 'agora', rotulo: 'Agora', etapa: agora, nome: agora ? nomeCurtoDaEtapa(agora) : 'tudo pronto', aComecar: Boolean(agora && !emAndamento), icone: 'martelo' },
    { qual: 'depois', rotulo: 'Depois', etapa: depois, nome: depois ? nomeCurtoDaEtapa(depois) : '—', icone: 'bandeira' },
  ];
}

function rastreioDasEtapas(etapas, obraId) {
  const passos = passosDoRastreio(etapas);
  if (!passos.length) return '';
  const falado = (p) => `${p.rotulo}: ${p.etapa ? `${p.nome}${p.aComecar ? ', a começar' : ''}` : (p.qual === 'depois' ? 'nenhuma' : p.nome)}`;
  return html`<a class="rastreio" href="#${rotaDaObra(obraId, 'etapas')}" data-rastreio-das-etapas aria-label="Etapas: ${passos.map(falado).join('; ')}">
    <span class="rastreio-topo" aria-hidden="true">${icone('degraus')}<span>Etapas</span><span class="rastreio-seta">${icone('avancar')}</span></span>
    <ol class="rastreio-passos" aria-hidden="true">${passos.map((p) => html`<li class="rastreio-passo rastreio-${p.qual}${p.etapa ? '' : ' rastreio-vazio'}${p.aComecar ? ' rastreio-a-comecar' : ''}" data-passo-da-obra="${p.qual}">
      <span class="rastreio-bolha">${p.icone ? icone(p.icone) : ''}</span>
      <span class="rastreio-rotulo">${p.rotulo}</span>
      <span class="rastreio-nome">${p.nome}</span>
      ${p.aComecar ? html`<span class="rastreio-quando" data-a-comecar>a começar</span>` : ''}
    </li>`)}</ol>
  </a>`;
}

async function renderResumo(ctx) {
  // Além da obra, o Resumo ouve o que muda os avisos (medições, revisões, folha) e o estimado × confirmado.
  // Os cartões de "Para fazer" ouvem também o fechamento, o material do mês e as compras (a documentação, o cartão
  // dos lembretes ouve sozinho).
  ctx.observar(['obras', 'itens', 'etapas', 'locais', 'revisoes', 'historico', 'tijolos', 'medicoes', 'equipe', 'combinados', 'presencas', 'vales', 'pagamentos', 'fechamentos', 'fiscal', 'compras']);
  const { obra } = ctx;
  // Estimativa primeiro (js/nucleo/fase.js): enquanto a obra é só estimativa, este endereço mostra a tela Estimativa
  // (js/telas/obra/estimativa.js), com o mesmo orçamento daqui. Avisos, atalhos e gasto são da obra iniciada: nem são lidos.
  const estimativa = emEstimativa(obra);
  const [r, aguardando, icones] = await Promise.all([obras.resumoDaObra(obra), estimativa ? '' : blocoAguardando(ctx), estimativa ? [] : iconesDaObra(ctx)]);
  const avisos = estimativa ? '' : await avisosDoResumo(ctx, r);
  // Equipe e prazo (pedido do dono, 12/12/2026): com a equipe típica, em quanto tempo a obra termina. Só quantidades.
  const equipeEPrazo = obra.pacote === true ? null : await resumoDaEquipeEPrazo(obra, r.etapas).catch(() => null);
  // O mesmo orçamento da aba Orçamento, com os dois preços (docs/precos-oficiais.md, "Como ligar no orçamento").
  const o = r.orcamento;
  if (r.atualizandoReferencia) {
    r.atualizandoReferencia.then((x) => { if (x.ok && location.hash === `#${rotaDaObra(obra.id)}`) ctx.atualizar(); });
  }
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

  // De onde vem o total: com a referência do estado no total, o subtítulo e o "orçado" dizem isso (não "preço de
  // exemplo"); sem ela, a tabela do mês e o selo de sempre (reconferência da etapa B).
  const doTotal = origemDoTotal(r.referencia, { mesDaLoja: r.mes, seloExemplo: seloDePreco });
  // Com a referência no total, o material e a mão de obra (do preço de loja) não somam o total: saem do Resumo e ficam
  // no "Como foi calculado" da aba Orçamento; o selo do cabeçalho diz "referência do estado + exemplo" (reconferência
  // da etapa B, achados 10 e 18).
  ctx.seloDeExemplo?.(r.referencia.referenciaNoTotal && r.exemplo ? TEXTOS_DO_ORCAMENTO.seloComReferencia : null);
  // Um aviso só no Resumo (revisão 3, achado 10): o selo "estimativa" e o "Saiba mais" com a fonte dos preços, a
  // referência e, com etapa de estrutura, "precisa de projeto e de responsável técnico" (uma vez, aqui). Quem não vê
  // preço tem o mesmo bloco no alto, sem a fonte dos preços.
  const textoDoSaibaMais = html`
    ${vePrecos ? explicacaoDaReferencia(r.referencia, { uf: obra.uf }) : ''}
    ${doPacote ? '' : html`<p>Os números são estimativa: tudo nasce "estimado" e dá para mudar depois.</p><p data-referencia>${SELO_REFERENCIA}</p>`}
    ${r.temEstrutural && !doPacote ? html`<p data-aviso-estrutural><strong>Fundação e estrutura</strong> ${AVISO_ESTRUTURAL}. Aqui o app dá só quantidade global para orçamento.</p>` : ''}`;
  const temSaibaMais = !semItens && (!doPacote || (vePrecos && explicacaoDaReferencia(r.referencia, { uf: obra.uf })));
  const saibaMaisDoResumo = temSaibaMais && vePrecos ? avisoDaEstimativa(textoDoSaibaMais) : '';
  const saibaMaisNoAlto = temSaibaMais && !vePrecos ? avisoDaEstimativa(textoDoSaibaMais) : '';
  const orcamento = !vePrecos ? '' : cartao({
    destaque: true,
    titulo: 'Orçamento da obra',
    icone: 'calculadora',
    sub: doTotal.sub,
    selos: doTotal.selo,
    conteudo: html`
      <p class="${semNenhumPreco ? 'forte' : 'numero-grande'}" data-orcamento${semNenhumPreco ? cru(' data-sem-preco') : ''}>${valor(o.total)}</p>
      <div class="faixa-de-custo" data-faixa>
        <p class="faixa-de-custo-topo"><span class="mudo">Faixa de custo</span>${origemDaFaixa(r.referencia, seloDePreco)}</p>
        <p class="faixa-de-custo-valores">${semNenhumPreco ? html`<span class="mudo">sem preço de referência</span>` : html`<strong>${dinheiro(o.minimo)}</strong> <span class="mudo">a</span> <strong>${dinheiro(o.maximo)}</strong>`}</p>
      </div>
      ${semNenhumPreco || r.referencia.referenciaNoTotal ? '' : html`<div class="par-de-valores">
        <div data-material>${icone('sacoDeCimento', 'par-icone')}<p class="mudo">Material</p><p class="forte dinheiro">${valor(o.material)}</p>${seloDePreco}</div>
        <div data-mao-de-obra>${icone('colher', 'par-icone')}<p class="mudo">Mão de obra</p><p class="forte dinheiro">${valor(o.maoDeObra)}</p>${seloDePreco}</div>
      </div>`}
      ${blocoDaReferenciaNoResumo(r.referencia, { uf: obra.uf, exemplo: Boolean(r.exemplo), explicacao: false })}
      ${semNenhumPreco
    // Nenhum preço: uma frase só, sem repetir "sem preço de referência" em cada número (achado da conferência).
    ? nota({ tipo: 'alerta', texto: 'Nenhum item tem preço ainda. Informe o preço de um item na lista e ele entra no total.' })
    : (o.semPreco > 0 ? nota({ tipo: 'alerta', texto: `${o.semPreco} ${o.semPreco === 1 ? 'item está' : 'itens estão'} sem preço de referência e ${o.semPreco === 1 ? 'ficou' : 'ficaram'} fora do total.` }) : '')}
      ${escolhasNoResumo(obra, r.escolhas)}
      ${saibaMaisDoResumo}`,
  });

  if (estimativa) {
    await renderEstimativa(ctx, {
      r, orcamento, saibaMaisNoAlto, equipeEPrazo, vePrecos, semItens,
      parametros: [parametrosDaObra(obra), lugar].filter(Boolean).join(' · '),
    });
    return;
  }

  // Estimado × confirmado (seção 5.3), o mesmo cartão da tela de revisões: quem vê preço vê o percentual pelo valor;
  // quem não vê, só a contagem de itens. Quem aprova revisão vê o aviso em "Para fazer"; os outros, no cartão.
  // O "Estimado" é o do total grande e o da aba Orçamento (o orçamento com a referência do estado), não o preço de loja.
  const estimadoConfirmado = cartaoEstimadoConfirmado({
    obra,
    itens: r.listaDeItens,
    contexto: r.contexto,
    orcamento: o,
    selos: doTotal.selo,
    origem: doTotal.texto,
    vePrecos,
    publicadas: ctx.pode('aprovarRevisao') ? 0 : r.revisoes.filter((rv) => vale(rv) && rv.situacao === 'publicada').length,
    comLink: ctx.papel !== 'contador',
  });

  // Marco 5: as duas plantas da obra. O projeto do profissional (revisão aprovada com arquivo) e o cartão "Planta do
  // app" (estudo de graça; vira "estudo do app (antes do projeto)" quando há projeto do profissional). Os dois cartões
  // somem sozinhos quando não se aplicam (sem projeto aprovado; tipo de obra sem planta).
  const revisoesQueValem = r.revisoes.filter(vale);
  // Conferência, rodada 1: na obra que nasceu como estimativa e já começou, a planta e o 3D continuam no alto, num
  // cartão só, logo abaixo das etapas. Sem projeto do profissional, o cartão "Planta do app" de baixo não repete.
  const cartaoDoProjeto = String(cartaoDoProjetoDaObra({ obra, revisoes: revisoesQueValem, comLink: ctx.papel !== 'contador' }));
  const plantaNoAlto = novidadeLigada('estimativaPrimeiro') && obra.iniciadaEm && !obra.exemplo ? await plantaE3dNoResumo(obra, r.locais) : '';
  const cartoesDasPlantas = String(html`${cru(cartaoDoProjeto)}${plantaNoAlto && !cartaoDoProjeto ? '' : cartaoDaPlantaDoApp(obra, { revisoes: revisoesQueValem })}`);
  const plantasDaObra = cartoesDasPlantas ? html`<div class="pilha-p" data-plantas-da-obra>${cru(cartoesDasPlantas)}</div>` : '';

  // Os números do que foi montado e as datas previstas num cartão só (o avanço já está no alto da tela).
  const numeros = cartao({
    titulo: doPacote ? 'O que veio do projeto' : 'O que o app montou',
    icone: 'caderneta',
    // Em cartões pequenos (tela mais visual, 12/12/2026): o ícone, o número grande e o rótulo curto.
    conteudo: numerosEmCartoes([
      { rotulo: 'Locais', valor: String(r.locais.length), icone: 'pino' },
      { rotulo: `Etapas · ${r.etapas.filter((e) => e.situacao === 'concluida').length} prontas`, valor: String(r.etapas.length), icone: 'degraus', progresso: r.etapas.length ? (r.etapas.filter((e) => e.situacao === 'concluida').length / r.etapas.length) * 100 : 0 },
      { rotulo: 'Itens de material', valor: String(r.materiais), icone: 'sacoDeCimento' },
      { rotulo: 'Itens de mão de obra', valor: String(r.maoDeObra), icone: 'colher' },
      { rotulo: 'Estimados', valor: `${r.estimados} de ${r.itens}`, icone: 'calculadora', selos: r.estimados > 0 ? selo('estimado') : '' },
      { rotulo: 'Revisões', valor: r.revisoes.length ? String(r.revisoes.length) : 'nenhuma', icone: 'carimbo' },
      ...(doPacote && !r.inicioPrevisto ? [] : [
        { rotulo: 'Início previsto', valor: r.inicioPrevisto ? data(r.inicioPrevisto) : 'a definir', icone: 'data' },
        { rotulo: 'Fim previsto', valor: r.fimPrevisto ? data(r.fimPrevisto) : 'a definir', icone: 'bandeira' },
      ]),
    ]),
    rodape: html`${botao({ rotulo: 'Ver o cronograma', href: `#${rotaDaObra(obra.id, 'cronograma')}`, tipo: 'texto', icone: 'gantt' })}
      ${ctx.pode('mandarFoto') ? botao({ rotulo: 'Fotos da obra', href: `#${rotaDaObra(obra.id, 'fotos')}`, tipo: 'texto', icone: 'filme', dados: { caminho: 'fotos' } }) : ''}`,
  });

  // As telas da obra. Orçamento e planilha só para quem pode ver preços: para os outros nem o link existe.
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const telasDaObra = html`<div data-telas-da-obra>${lista([
    { titulo: 'Lista de material', sub: `${plural(r.itens, 'item', 'itens')} · ${r.estimados} estimados`, icone: 'caderneta', href: `#${rotaDaObra(obra.id, 'lista')}`, dados: { tela: 'lista' } },
    { titulo: 'Locais', sub: plural(r.locais.length, 'local', 'locais'), icone: 'pino', href: `#${rotaDaObra(obra.id, 'locais')}`, dados: { tela: 'locais' } },
    { titulo: 'Etapas', sub: plural(r.etapas.length, 'etapa', 'etapas'), icone: 'degraus', href: `#${rotaDaObra(obra.id, 'etapas')}`, dados: { tela: 'etapas' } },
    { titulo: 'Cronograma', sub: r.fimPrevisto ? `até ${data(r.fimPrevisto)}` : 'andamento das etapas', icone: 'gantt', href: `#${rotaDaObra(obra.id, 'cronograma')}`, dados: { tela: 'cronograma' } },
    vePrecos ? { titulo: 'Orçamento', sub: 'Por etapa, por local e revisões', icone: 'calculadora', href: `#${rotaDaObra(obra.id, 'orcamento')}`, dados: { tela: 'orcamento' } } : null,
    vePrecos ? { titulo: 'Planilha', sub: 'Orçado × realizado, em CSV e PDF', icone: 'tabela', href: `#${rotaDaObra(obra.id, 'planilha')}`, dados: { tela: 'planilha' } } : null,
  ].filter(Boolean))}</div>`;

  // Caminhos para o conteúdo da obra (projeto, guias, curva prevista) e para a consulta por palavra: na mesma seção.
  const doConteudo = html`<div data-caminhos-da-obra>${lista([
    doPacote ? { titulo: 'Projetos', sub: 'Pranchas por disciplina, com zoom', icone: 'prancha', href: `#${rotaDaObra(obra.id, 'projetos')}`, dados: { caminho: 'projetos' } } : null,
    doPacote ? { titulo: 'Guias', sub: 'Guias de execução do projeto', icone: 'colher', href: `#${rotaDaObra(obra.id, 'guias')}`, dados: { caminho: 'guias' } } : null,
    previstoDaObra(obra).length ? { titulo: 'Cronograma previsto', sub: 'Previsto × realizado, mês a mês', icone: 'curva', href: `#${rotaDaObra(obra.id, 'previsto')}`, dados: { caminho: 'previsto' } } : null,
    { titulo: 'Consultar a obra', sub: 'Busca por palavra no projeto, nos guias e na lista', icone: 'lupa', href: `#${rotaDaObra(obra.id, 'consulta')}`, dados: { caminho: 'consulta' } },
  ].filter(Boolean))}</div>`;
  const daObra = secao('Da obra', html`<div class="pilha-p">${telasDaObra}${doConteudo}</div>`, undefined, 'placaDeObra');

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
    gastoNoTopo = html`<p class="resumo-numero" data-gasto-e-orcado="${g.percentual ?? ''}"><span class="mudo">Gasto</span> <strong class="dinheiro">${dinheiro(g.gasto)}</strong> <span class="mudo">de</span> <strong class="dinheiro">${dinheiro(g.orcado)}</strong> <span class="mudo">orçado</span>${doTotal.origem}</p>`;
  }
  const grade = gradeDeIcones(iconesDaGrade(icones, obra.id), 'Atalhos da obra');
  // O anexo pedido antes de ter obra (a folha "Anexar" da tela inicial, revisão 3, achado 17): com a obra criada, o
  // Resumo oferece continuar. Vale uma vez, na primeira obra que abre depois do pedido.
  const intencao = !obra.exemplo ? tirarIntencaoDeAnexar() : null;
  const nomesDoAnexo = { foto: 'a foto da obra', nota: 'a nota ou o recibo', projeto: 'a planta ou o projeto' };
  const continuarOAnexo = intencao ? html`<div class="pilha-p" data-continuar-anexo="${intencao}">${nota({ tipo: 'info', texto: `Obra criada. Agora dá para anexar ${nomesDoAnexo[intencao]}.` })}
    <div class="acoes">${botao({ rotulo: 'Anexar agora', acao: 'continuar-anexo', icone: 'clipe', tipo: 'secundario', largo: true })}</div></div>` : '';

  ctx.mostrar(html`
    <header class="resumo-topo">
      <h2 data-nome-da-obra>${obra.nome || 'Obra sem nome'}</h2>
      <p class="mudo" data-parametros-da-obra>${[parametrosDaObra(obra), lugar].filter(Boolean).join(' · ')}</p>
      <div class="selos">${obra.exemplo ? selo('exemplo', 'obra de exemplo') : ''}${obra.situacao === 'fechada' ? etiqueta('fechada') : ''}</div>
      <div class="resumo-numeros" data-numeros-do-topo>
        ${progresso({ valor: r.avanco, rotulo: 'Avanço' })}
        ${gastoNoTopo}
      </div>
      ${rastreioDasEtapas(r.etapas, obra.id)}
      ${saibaMaisNoAlto}
    </header>
    ${plantaNoAlto}
    ${continuarOAnexo}
    ${grade}
    ${avisos}
    ${blocoDaVidaDaObra(ctx)}
    ${aguardando}
    ${semItens ? html`${vazio({ icone: 'caderneta', titulo: 'Esta obra ainda não tem lista', texto: 'A lista de material e as etapas aparecem aqui.', acoes: botao({ rotulo: 'Abrir a lista de material', href: `#obra-${obra.id}-lista`, tipo: 'secundario', icone: 'caderneta' }) })}${plantasDaObra}` : html`
      ${orcamento}
      ${estimadoConfirmado}
      ${plantasDaObra}
      ${daObra}
      ${cartaoDaEquipeEPrazo(obra.id, equipeEPrazo, { mesesInteiros: novidadeLigada('estimativaPrimeiro') })}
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
  if (intencao) {
    ctx.acoes({
      'continuar-anexo': () => {
        const lugar = ctx.raiz.querySelector('[data-continuar-anexo]');
        if (lugar) lugar.remove();
        return continuarAnexo(intencao, obra.id, ctx.ir);
      },
    });
  }
}

// Quem pode ver preços vê orçamento e planilha no "Mais"; para os outros as entradas nem aparecem.
const podeVerPrecos = (ctx) => ctx.pode('verPrecos');

// exemplo: 'obra' → a marca "preço de exemplo" depende da obra aberta (obraUsaExemplo): quantidades, datas e
// valores da estimativa vêm de índices e preços de exemplo; a obra do pacote sem tabela não leva a marca.
export const rotas = [
  // tituloAntes: o título que a casca mostra antes de a tela desenhar (js/app.js), para não piscar o de sempre.
  {
    padrao: /^nova-obra$/, titulo: 'Criar obra', simulado: false, exemplo: false, render: renderNovaObra,
    // Quem disse que a obra já começou cria a obra iniciada: o título dela é "Criar obra" desde o começo (a resposta
    // do perfil já lida nesta sessão; sem ela, vale o da maioria).
    tituloAntes: () => {
      if (!novidadeLigada('estimativaPrimeiro')) return '';
      return perfil.nasceComoEstimativaJaSabida() === false ? 'Criar obra' : TEXTOS_DA_NOVA_ESTIMATIVA.titulo;
    },
  },
  // Modo livre: tipo sem modelo pronto, montado pelos serviços escolhidos (js/telas/obra/livre.js).
  { padrao: /^nova-obra-livre$/, titulo: 'Por serviços', simulado: false, exemplo: false, render: renderNovaObraLivre },
  {
    padrao: /^obra-([a-z0-9]+)$/, titulo: 'Resumo', simulado: false, exemplo: 'obra', render: renderResumo, barraDeBaixo: desenharBarra,
    // Enquanto a obra é só estimativa, este endereço é a tela Estimativa (js/telas/obra/estimativa.js).
    tituloAntes: ({ obra }) => (emEstimativa(obra) ? TEXTOS_DA_TELA_ESTIMATIVA.titulo : ''),
  },
  {
    padrao: /^obra-([a-z0-9]+)-lista$/, titulo: 'Lista de material', simulado: false, exemplo: 'obra', render: renderLista,
    menu: { rotulo: 'Lista de material', sub: 'Itens por etapa, com busca e filtros', icone: 'caderneta', ordem: 2 },
  },
  { padrao: /^obra-([a-z0-9]+)-item-([a-z0-9]+)$/, titulo: 'Item da lista', simulado: false, exemplo: 'obra', render: renderItem },
  // Planta 3D e vídeo (Marco 5, js/telas/obra/planta3d.js): a planta 3D é de verdade, desenhada pelo app a partir da
  // opção de planta escolhida (sem selo). O vídeo continua simulado (seção 6.2): o selo "simulação" e a ilustração de
  // exemplo ficam no bloco dele, dentro da tela, e a lista única de simulados tem a entrada própria dele (VIDEO_SIMULADO).
  {
    // Fora do MVP: só com a chave planta3d de dados/instalacao.json ligada (js/app.js pula a rota; o menu some).
    padrao: /^obra-([a-z0-9]+)-planta-3d$/, titulo: 'Planta 3D e vídeo', simulado: false, exemplo: false, render: renderPlanta3d, parte: 'planta3d',
    menu: { rotulo: 'Planta 3D e vídeo', sub: 'A planta da obra em 3D', icone: 'cubo', ordem: 40, se: (ctx) => parteLigada('planta3d') && vePlanta3d(ctx) },
  },
  {
    padrao: /^obra-([a-z0-9]+)-locais$/, titulo: 'Locais', simulado: false, exemplo: false, render: renderLocais,
    menu: { rotulo: 'Locais', sub: 'Cômodos, lados e partes da obra', icone: 'pino', ordem: 3 },
  },
  {
    padrao: /^obra-([a-z0-9]+)-etapas$/, titulo: 'Etapas', simulado: false, exemplo: 'obra', render: renderEtapas,
    menu: { rotulo: 'Etapas', sub: 'Por local e por serviço', icone: 'degraus', ordem: 4 },
  },
  // A etapa (revisão 3, achado 4): situação, "Marcar como feita", a foto de conclusão e o material dela.
  { padrao: /^obra-([a-z0-9]+)-etapa-([a-z0-9]+)$/, titulo: 'Etapa', simulado: false, exemplo: false, render: renderEtapa },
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
  // Planta da obra (Marco 5): estudo grátis e a planta completa (js/telas/obra/planta.js).
  ...rotasDaPlanta,
  // Desenhos do estudo (parte 3 do 3D): fachadas, cortes, cobertura, implantação e esquadrias (js/telas/obra/desenhos.js).
  ...rotasDosDesenhos,
];

/**
 * Partes simuladas dentro de uma tela de verdade (lista única de simulados de js/app.js, critério 18): o vídeo por IA
 * continua simulação (seção 6.2), com o selo no bloco dele, dentro da tela da planta 3D (que é de verdade). O bloco só
 * aparece para quem gera (titular e consultor).
 */
export const blocos = [
  { id: 'video', titulo: 'Vídeo por IA, 8 s', rota: /^obra-([a-z0-9]+)-planta-3d$/, seletor: 'div[data-geracao=video]', simulado: true, exemplo: false },
];

/** Geradores de documento da área (entram na lista única de simulados e de exemplo de js/app.js). */
export const documentos = [...documentosDaPlanilha];
