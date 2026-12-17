// Calculadora "Quanto custa a sua obra?" no alto da tela inicial (decisão do dono, 06/12/2026).
// A conta fica em js/nucleo/calculadora.js (pura); aqui, o formulário, os toques e o que vem de fora: os modelos, as
// composições, a tabela de preços do mês e o padrão (o mesmo contexto de obras.criarObra).
// Calcular é de graça: nada é gravado nas obras e nenhum Tijolo do app sai. Só a última conta fica neste aparelho
// (chave local "goi-calculadora", da conta que entrou). "Criar a obra da casa" leva à mesma tela de conferência de
// hoje (nova-obra), já preenchida, e quem gasta é ela (a mesma porta 'estimativa').
// Casa e sobrado (decisão do dono, 06/12/2026): a casa primeiro e o terreno num link "Tenho as medidas do terreno",
// que abre o bloco (conferência do Painel da obra: o Calcular e a grade cabem acima da barra); com os dois, "Sobram
// uns N m² livres no terreno. Quer que eu sugira o que fazer?" (dados/lazer.json; a área de lazer é sob pedido: começa
// em "Não construir agora" e "Criar também a área de lazer" vem desmarcado), o resultado com a casa, a área de lazer e
// o total, e o desenho do terreno em escala (SVG com o texto como texto).
// A barra de baixo preenche a calculadora quando o texto descreve uma obra ou a área de lazer (evento
// 'goi-preencher-calculadora') e a conta já sai (com a dúvida "terreno ou construção?", depois da resposta).
// Texto de fora (a frase da barra, o que a IA leu) entra como texto, nunca como HTML.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as precos from '../../servicos/precos.js';
import * as tempo from '../../tempo.js';
import * as obras from '../../obras.js';
import * as sessao from '../../sessao.js';
import * as permissoes from '../../permissoes.js';
import * as perfil from '../../perfil.js';
import { NOME } from '../../marca.js';
import {
  atalhosDeTipo, atalhoDoTipo, formaDoModelo, limparEntrada, areaNaHora, avisoDaArea, calcularFaixa, resumoParaMandar,
  entendidoDaCalculadora, fraseDaCalculadora, entradaDaLeitura, extrasDoModelo, lazerForaDaConta, PADROES_DA_CALCULADORA,
  terrenoDaEntrada, planoDoLazer, custoDoLazer, faixaDoTotal, desenhoDoTerreno, itensParaEscolher, linhaDoItem, nomeDaConstrucao,
  lerLazerDaFrase, conferirLazerDaIA, entradaDoLazerLido, falaSoDoLazer, tijolosDasDuasObras, lazerParaORascunho, resumoComLazer, falaDaAreaDeLazer,
  entradaComMedidaDaFoto, falaDeSoUmaArea, entradaDeSoUmaArea, entradaDoCaminho, medidaDaLeituraParaArea, AREA_DE_LAZER_DO_CAMINHO, tipoDaAreaNaFrase, falaDaCasaQueExiste,
  TEXTO_DO_CROQUI, TEXTO_SEM_LAZER, LINHA_DA_ESTIMATIVA,
} from '../../nucleo/calculadora.js';
import { formatarQuantidade, formatarReais } from '../../nucleo/dinheiro.js';
import {
  separar, orcamentoDaArea, desenhoDaSeparacao, linhasDaSeparacao, imovelParaAObra, tiposComImovel, CAMPOS_DO_IMOVEL,
  TEXTO_FORA_DO_ORCAMENTO,
} from '../../nucleo/imovel-e-area.js';
import { html, botao, nota, dinheiro, tijolosComIcone, selo, icone, mes, aviso } from '../../ui.js';
import { tomarValorParaCalculadora, valorSeparadoParaCalculadora } from '../fotos/medida-para-calculadora.js';
import { blocoDoTipo } from '../../nucleo/detalhes.js';
import { plantaSeAplica } from '../../nucleo/planta.js';
import { temReceita } from '../../nucleo/obra-3d.js';
import { parteLigada } from '../../instalacao.js';
import { guardarDestinoDaEstimativa } from './pedido.js';
import { comLinhaDeEstudo } from '../../nucleo/fase.js';
import { botaoDuvida, linhaComDuvida } from '../duvida.js';
import { mostrarParaCopiar } from '../../compartilhar.js';
import { linkDosTermos } from '../termos.js';

const CHAVE = 'calculadora';
const TIPO_INICIAL = 'casa-terrea';
// O símbolo de cada atalho de tipo (js/ui.js, cara nova de 06/12/2026).
const ICONE_DO_TIPO = Object.freeze({
  casa: 'tipoCasa', sobrado: 'tipoSobrado', predio: 'tipoPredio', apartamento: 'tipoApartamento', chale: 'tipoChale',
  piscina: 'tipoPiscina', gourmet: 'tipoGourmet', reforma: 'tipoReforma', muro: 'tipoMuro', serralheria: 'tipoSerralheria',
  esquadria: 'tipoEsquadria', vidro: 'tipoVidro', eletricista: 'tipoEletricista', encanador: 'tipoEncanador', outra: 'tipoOutra',
});
// O rótulo da escolha do subtipo: a reforma, o serviço avulso (eletricista e encanador) e o resto.
const ROTULO_DO_SUBTIPO = Object.freeze({
  reforma: 'Reforma de quê?', apartamento: 'O que vai fazer no apartamento?', serralheria: 'Que peça de serralheria?',
  vidro: 'Que serviço de vidro?', esquadria: 'Janela ou porta?', eletricista: 'Qual serviço?', encanador: 'Qual serviço?',
});
// "Só uma área" (junção do MVP, etapa B; docs/imovel-e-area.md): a casa que já existe fica fora da conta. O botão fica
// na fila dos tipos, logo depois de Casa e Sobrado (a primeira pergunta: casa nova, só uma área, reforma).
const ROTULO_SO_UMA_AREA = 'Só uma área';
// Logo depois de Casa (achado da conferência da etapa B: na terceira posição, a pílula ficava cortada em 390 px).
const POSICAO_DO_SO_UMA_AREA = 1;
const NOME_DA_AREA_DE_LAZER = 'Área de lazer';
// Prédio acima dos andares que o app conta item por item (o alerta "soFaixa" do modelo): só a faixa.
const TEXTO_SO_FAIXA = 'Esta obra pede projeto e cálculo de profissional: o app mostra só a faixa de custo, sem a lista de material.';

// Estimativa primeiro (pedido do dono, 12/2026; js/nucleo/fase.js): com a novidade ligada (perfil.nasceComoEstimativa),
// o resultado leva à estimativa completa, não à obra. A obra só começa depois, em "Iniciar a obra", na tela Estimativa.
// O botão continua o mesmo (data-acao="calc-criar"); mudam os rótulos, e entra o bloco "Planta e 3D".
const TEXTOS_DA_ESTIMATIVA = Object.freeze({
  criar: 'Ver a estimativa completa',
  casaELazer: 'Ver a estimativa da casa e do lazer',
  soLazer: 'Ver a estimativa da área de lazer',
  oQueTem: 'Com o custo por etapa, o prazo e a lista de material.',
  custo: 'Montar a estimativa',
  custoDaCasa: 'Montar a estimativa da casa',
  custoDoLazer: 'Montar a estimativa da área de lazer',
  marcaDoLazer: 'Montar também a estimativa da área de lazer, na mesma casa',
  semSaldoParaAsDuas: 'Os Tijolos do app não bastam para as duas estimativas. Desmarque a área de lazer para ver só a da casa.',
});

/** O nome do evento que a barra de baixo manda para a calculadora. */
export const EVENTO_DE_PREENCHER = 'goi-preencher-calculadora';
/**
 * Com obra, a calculadora inteira fica recolhida na tela inicial (as contas rápidas no lugar dela). Quem precisa dela
 * aberta (a barra, a conversa do assistente) manda este evento para a caixa recolhida ([data-calc-outra]).
 */
export const EVENTO_DE_ABRIR = 'goi-abrir-calculadora';

/** Abre a calculadora recolhida da tela inicial, se estiver recolhida. */
export function abrirCalculadoraRecolhida(raiz = document) {
  const caixa = raiz.querySelector('#tela [data-calc-outra]:not([data-aberta])') || raiz.querySelector('[data-calc-outra]:not([data-aberta])');
  if (caixa) caixa.dispatchEvent(new CustomEvent(EVENTO_DE_ABRIR));
}
/** O nome do evento que refaz a conta (a pergunta do estado respondida: o preço passa a ser o do estado). */
export const EVENTO_DE_REFAZER = 'goi-refazer-calculadora';

/** A última conta desta conta neste aparelho (ou a calculadora vazia). */
export function entradaGuardada(modelos) {
  const guardado = dados.local.ler(CHAVE);
  const entrada = guardado && guardado.conta === sessao.contaAtivaId() ? limparEntrada(guardado.entrada) : limparEntrada({});
  if (!modelos.some((m) => m.tipo === entrada.tipo)) entrada.tipo = modelos.some((m) => m.tipo === TIPO_INICIAL) ? TIPO_INICIAL : (modelos[0] ? modelos[0].tipo : '');
  // A medida da foto ("Usar na calculadora", na tela de medir) entra no campo certo (área ou comprimento) e fica na
  // conta guardada; a tela de medir esquece o valor. ligarCalculadora põe o foco no campo e diz onde ela entrou.
  if (!sessao.contaAtivaId() || !valorSeparadoParaCalculadora()) return entrada;
  const medida = tomarValorParaCalculadora();
  const modelo = modelos.find((m) => m.tipo === entrada.tipo) || null;
  const daFoto = medida ? entradaComMedidaDaFoto(entrada, modelo, medida) : null;
  if (!daFoto) {
    // O tipo de agora não tem campo para essa medida (a área no muro, o comprimento na reforma de banheiro): a tela
    // avisa em vez de perder a medida calada (achado da conferência da etapa B).
    if (medida) {
      const texto = `${formatarQuantidade(medida.valor)} ${medida.tipo === 'area' ? 'm²' : 'm'}`;
      medidaQueChegou = { conta: sessao.contaAtivaId(), semCampo: true, tipo: medida.tipo, texto, nome: modelo ? String(modelo.nome || modelo.tipo) : '' };
    }
    return entrada;
  }
  guardar(daFoto.entrada);
  medidaQueChegou = { conta: sessao.contaAtivaId(), campo: daFoto.campo, rotulo: daFoto.rotulo, texto: daFoto.texto };
  return daFoto.entrada;
}

// A medida da foto que acabou de entrar na conta guardada (entradaGuardada): a calculadora mostra uma vez.
let medidaQueChegou = null;

/** Uma medida da foto está chegando agora (a tela inicial abre a calculadora recolhida para ela). */
export function medidaChegando() {
  return Boolean(medidaQueChegou && medidaQueChegou.conta === sessao.contaAtivaId());
}
// A conta estava na tela quando a pessoa tocou num botão de dúvida da calculadora (a conta ativa): na volta, refaz.
let contaNaDuvida = null;

function guardar(entrada) {
  dados.local.gravar(CHAVE, { conta: sessao.contaAtivaId(), entrada: limparEntrada(entrada) });
}

/**
 * Guarda a entrada da calculadora desta conta (a conversa "Detalhar a obra" guarda aqui as respostas, em
 * entrada.detalhes: ficam só neste aparelho, na chave local "goi-calculadora", e nada vira obra).
 * @param {object} entrada limparEntrada
 */
export function guardarEntrada(entrada) {
  guardar(entrada);
}

function idDoCampo(campo) {
  return `calc-${campo.replace(/[^a-zA-Z]/g, '')}`;
}

function entradaDeNumero(campo, rotulo, valor, o = {}) {
  const id = idDoCampo(campo);
  // o.soLeitor: o nome fica só para o leitor de tela (a caixa mostra a dica; o bloco diz o que é).
  return html`<div class="calc-campo${o.classe ? ` ${o.classe}` : ''}">
    <label class="calc-rotulo${o.soLeitor ? ' so-leitor' : ''}" for="${id}">${rotulo}</label>
    <input class="entrada calc-numero" id="${id}" name="v-${campo}" type="text" inputmode="decimal" autocomplete="off" maxlength="12" value="${valor || ''}" data-calc-valor="${campo}"${o.dica ? html` placeholder="${o.dica}"` : ''}>
  </div>`;
}

function contador(def, rotulo, valor) {
  const atual = Number.isFinite(Number(valor)) && String(valor).trim() !== '' ? Math.round(Number(valor)) : Number(def.padrao) || Number(def.minimo) || 0;
  // A caixa de 48 px: − e + nas pontas e, no meio, o número com o nome embaixo.
  return html`<div class="calc-contador" data-calc-contador="${def.campo}">
    <span class="calc-contador-nome" id="${idDoCampo(def.campo)}-nome">${rotulo}</span>
    <button class="calc-passo" type="button" data-acao="calc-menos" data-campo="${def.campo}" aria-label="Menos ${rotulo.toLocaleLowerCase('pt-BR')}"${atual <= def.minimo ? html` disabled` : ''}>${icone('menos')}</button>
    <output class="calc-contador-valor" aria-labelledby="${idDoCampo(def.campo)}-nome" data-calc-conta="${def.campo}">${String(atual)}</output>
    <button class="calc-passo" type="button" data-acao="calc-mais" data-campo="${def.campo}" aria-label="Mais ${rotulo.toLocaleLowerCase('pt-BR')}"${atual >= def.maximo ? html` disabled` : ''}>${icone('mais')}</button>
  </div>`;
}

function textoDaArea(area, forma, modelo) {
  if (!area) return '';
  const m2 = `${formatarQuantidade(area, 2)} m²`;
  // A área de verdade (sem o corte da faixa) e, fora da faixa, até onde a conta vai.
  const fora = modelo ? avisoDaArea(area, modelo) : '';
  return `${forma && forma.andares ? `Área construída: ${m2}` : `= ${m2}`}${fora ? ` (${fora})` : ''}`;
}

function textoDoTerreno(entrada, modelo) {
  const t = terrenoDaEntrada(entrada, modelo);
  return t && !entrada.terrenoSoArea ? `= ${formatarQuantidade(t.area, 2)} m²` : '';
}

/** O terreno já tem alguma coisa escrita (o bloco abre sozinho: valores guardados, a frase da barra). */
function terrenoPreenchido(entrada, forma) {
  const v = entrada.valores;
  const campos = [forma.terreno.largura, forma.terreno.comprimento, forma.terrenoArea, 'terrenoFundo'].filter(Boolean);
  return Boolean(entrada.terrenoSoArea || entrada.fundoDiferente || campos.some((c) => String(v[c] ?? '').trim() !== ''));
}

// ───────── "Só uma área": o que já existe e a área da obra (js/nucleo/imovel-e-area.js) ─────────

const DO_IMOVEL = new Map(CAMPOS_DO_IMOVEL.map((d) => [d.campo, d]));

/**
 * Os tipos do caminho "Só uma área": a área de lazer (da casa térrea que já existe) primeiro e as obras de uma área só
 * (garagem, muro, calçada, piscina, reforma de um cômodo...), pelo nome. O sobrado sai: a área de lazer é a mesma.
 * @returns {Array<{tipo: string, nome: string, onde: string}>}
 */
export function tiposDoCaminho(modelos, lazer) {
  const todos = tiposComImovel(modelos, lazer).filter((t) => t.onde !== 'lazer' || t.tipo === AREA_DE_LAZER_DO_CAMINHO);
  const daArea = todos.filter((t) => t.tipo === AREA_DE_LAZER_DO_CAMINHO).map((t) => ({ ...t, nome: NOME_DA_AREA_DE_LAZER }));
  return [...daArea, ...todos.filter((t) => t.tipo !== AREA_DE_LAZER_DO_CAMINHO)];
}

/**
 * O botão de dúvida ao lado de cada campo da calculadora (js/telas/duvida.js; lista em ONDE_ENTRA): a chave do assunto
 * de dados/ajuda.json e o nome para o leitor de tela ("Dúvida sobre ...").
 */
const DUVIDA = Object.freeze({
  // O título fala da conta toda (o orçamento prévio); "Só uma área" tem o botão dele na escolha da área (achado da
  // conferência da etapa B: dois "?" iguais, no título e em "Qual área?").
  titulo: ['orcamento-previo', 'o orçamento prévio'],
  tipo: ['calc-tipo', 'o tipo de obra'],
  terreno: ['calc-terreno', 'o terreno'],
  medidas: ['calc-medidas', 'as medidas e a área'],
  comodos: ['calc-comodos', 'quartos, banheiros e andares'],
  padrao: ['calc-padrao', 'o padrão de acabamento'],
  lazer: ['calc-lazer', 'o resto do terreno e a área de lazer'],
  resultado: ['calc-resultado', 'o resultado da conta'],
  tijolos: ['tijolos', 'os Tijolos do app'],
  caminho: ['calc-so-uma-area', 'calcular só uma área'],
  casaExistente: ['calc-casa-existente', 'a casa que já existe'],
});
const duvida = (qual) => botaoDuvida(DUVIDA[qual][0], { rotulo: DUVIDA[qual][1] });
const comDuvida = (conteudo, qual) => linhaComDuvida(conteudo, DUVIDA[qual][0], { rotulo: DUVIDA[qual][1] });

/** No caminho "Só uma área", a obra é a área de lazer (a casa que já existe fica fora). */
function ehDaAreaDeLazer(entrada) {
  return entrada.soUmaArea === true && entrada.tipo === AREA_DE_LAZER_DO_CAMINHO;
}

/** A separação de agora: só no caminho "Só uma área" (fora dele, a conta de sempre). */
function separacaoDe(entrada, modelo, lazer) {
  if (entrada.soUmaArea !== true || !modelo) return null;
  const sep = separar(entrada, modelo, lazer);
  return sep.ok && sep.separa ? sep : null;
}

/** O resto do terreno na tela: na casa de sempre e na área de lazer do caminho "Só uma área"; nos outros, nada. */
function planoNaTela(entrada, modelo, lazer) {
  if (!lazer) return null;
  if (entrada.soUmaArea === true && !ehDaAreaDeLazer(entrada)) return null;
  return planoDoLazer(entrada, modelo, lazer);
}

/**
 * O bloco "O que já existe" (cinza, opcional): largura × comprimento (ou só a área), os andares e onde fica no
 * terreno. Fica fora do orçamento. Tipos sem o bloco do terreno (piscina, calçada) ganham "Tenho a medida do terreno",
 * para o desenho e o espaço livre.
 */
function htmlDoImovel(entrada, modelo, forma, sep, aberta = false) {
  if (!sep || sep.onde === 'lazer') return '';
  const v = entrada.valores;
  const lado = (campo, dica) => entradaDeNumero(campo, `${DO_IMOVEL.get(campo).rotulo} (m)`, v[campo], { classe: 'calc-lado', soLeitor: true, dica });
  const medidas = entrada.imovelSoArea
    ? entradaDeNumero('imovelArea', `${DO_IMOVEL.get('imovelArea').rotulo} (m²)`, v.imovelArea)
    : html`<div class="calc-lados">
        ${lado('imovelLargura', 'largura')}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${lado('imovelComprimento', 'comprimento')}
      </div>`;
  const comTerreno = Boolean((forma && forma.casa) || entrada.comTerreno);
  const ondeDaObra = sep.onde === 'sobre' || sep.onde === 'divisa' ? [] : ['areaDaFrente', 'areaDoLado'];
  // Aberto quando alguma distância já está preenchida (nada fica escondido valendo na conta).
  const comDistancia = ['imovelDaFrente', 'imovelDoLado', ...ondeDaObra].some((campo) => String(v[campo] ?? '').trim() !== '');
  const distancias = comTerreno ? html`<details class="calc-onde" data-calc-onde${comDistancia ? html` open` : ''}>
      <summary class="calc-link">Onde fica no terreno (opcional)</summary>
      <p class="calc-linha">Medido da frente (a rua) e do lado esquerdo de quem olha da rua.</p>
      ${['imovelDaFrente', 'imovelDoLado', ...ondeDaObra].map((campo) => entradaDeNumero(campo, `${DO_IMOVEL.get(campo).rotulo} (m)`, v[campo]))}
    </details>` : '';
  // Piscina e calçada não têm o bloco do terreno no modelo: a mesma marca do muro, com os mesmos campos.
  const pedeTerreno = !(forma && forma.terreno) && (sep.onde === 'fora' || sep.onde === 'colada');
  const terreno = pedeTerreno ? html`<div class="calc-terreno">
      <label class="campo campo-marca calc-marca"><input type="checkbox" name="calc-com-terreno" data-calc-com-terreno${entrada.comTerreno ? html` checked` : ''}><span>Tenho a medida do terreno</span></label>
      ${entrada.comTerreno ? html`<div class="calc-lados" data-calc-terreno>
        ${entradaDeNumero('terrenoLargura', 'Terreno: largura (m)', v.terrenoLargura, { classe: 'calc-lado' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero('terrenoComprimento', 'Terreno: comprimento (m)', v.terrenoComprimento, { classe: 'calc-lado' })}
      </div>` : ''}
    </div>` : '';
  // Fechado num link, como "A casa que já existe (opcional)" da área de lazer (conferência da etapa C: no muro, 3 campos
  // a mais à vista e fácil de digitar ali por engano). Abre quando já tem medida ou quando estava aberto antes do
  // redesenho (o.aberto).
  const preenchido = ['imovelLargura', 'imovelComprimento', 'imovelArea', 'imovelDaFrente', 'imovelDoLado'].some((campo) => String(v[campo] ?? '').trim() !== '');
  const aberto = aberta || preenchido || entrada.imovelSoArea === true;
  return html`<details class="calc-onde calc-bloco-imovel" data-calc-bloco="imovel"${aberto ? html` open` : ''}>
      <summary class="calc-link" id="calc-bloco-imovel">O que já existe (opcional)</summary>
      <div class="calc-bloco-topo">
        <button class="calc-link" type="button" data-acao="calc-imovel-so-area" aria-pressed="${entrada.imovelSoArea ? 'true' : 'false'}">${entrada.imovelSoArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>
        ${duvida('casaExistente')}
      </div>
      ${medidas}
      <div class="calc-contadores">${contador(DO_IMOVEL.get('imovelAndares'), 'Andares', v.imovelAndares)}</div>
      <p class="calc-linha" data-calc-fora-do-orcamento>${TEXTO_FORA_DO_ORCAMENTO}</p>
      ${distancias}
    </details>
    ${terreno}`;
}

/**
 * Casa e sobrado: a casa primeiro e, embaixo, o terreno (decisão do dono, 06/12/2026). O terreno começa fechado num
 * link "Tenho as medidas do terreno" (conferência do Painel da obra) e abre com o toque ou quando já tem medida.
 * Área gourmet, garagem, galpão e ampliação também têm o terreno e a construção: o bloco leva o nome do tipo (junção
 * A1, 07/12/2026: antes, a área gourmet aparecia como "Casa").
 */
function blocosDaCasa(entrada, modelo, forma, o = {}) {
  const v = entrada.valores;
  const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
  // Cara nova (06/12/2026): o nome do bloco e "Sei só a área" na mesma linha; as caixas com a dica dentro
  // ("frente (m)"); a área e "O fundo é diferente" embaixo, na mesma linha. Tudo para o "Calcular" caber sem rolar.
  const terreno = entrada.terrenoSoArea
    ? html`${entradaDeNumero(forma.terrenoArea, 'Área do terreno (m²)', v[forma.terrenoArea])}`
    : html`<div class="calc-lados">
        ${entradaDeNumero(forma.terreno.largura, 'Frente (m)', v[forma.terreno.largura], { classe: 'calc-lado', soLeitor: true, dica: 'frente' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero(forma.terreno.comprimento, 'Comprimento (m)', v[forma.terreno.comprimento], { classe: 'calc-lado', soLeitor: true, dica: 'comprimento' })}
      </div>
      ${entrada.fundoDiferente ? entradaDeNumero('terrenoFundo', 'Fundo (m)', v.terrenoFundo, { classe: 'calc-fundo' }) : ''}
      <div class="calc-area-linha">
        <p class="calc-area" data-calc-area-terreno aria-live="polite">${textoDoTerreno(entrada, modelo)}</p>
        <button class="calc-link" type="button" data-acao="calc-fundo" aria-pressed="${entrada.fundoDiferente ? 'true' : 'false'}">${entrada.fundoDiferente ? 'O fundo é igual à frente' : 'O fundo é diferente da frente'}</button>
      </div>`;
  const soArea = html`<button class="calc-link" type="button" data-acao="calc-terreno-so-area" aria-pressed="${entrada.terrenoSoArea ? 'true' : 'false'}">${entrada.terrenoSoArea ? 'Tenho a frente e o comprimento' : 'Sei só a área do terreno'}</button>`;
  const casa = entrada.soArea
    ? html`${entradaDeNumero(forma.lados.area, `${defs.get(forma.lados.area)?.rotulo || 'Área'} (m²)`, v[forma.lados.area])}`
    : html`<div class="calc-lados">
        ${entradaDeNumero(forma.lados.largura, 'Largura (m)', v[forma.lados.largura], { classe: 'calc-lado', soLeitor: true, dica: 'largura' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero(forma.lados.comprimento, 'Comprimento (m)', v[forma.lados.comprimento], { classe: 'calc-lado', soLeitor: true, dica: 'comprimento' })}
      </div>
      <p class="calc-area" data-calc-area aria-live="polite">${textoDaArea(areaNaHora(entrada, modelo), forma, modelo)}</p>`;
  const blocoDaCasa = html`<div class="calc-bloco" role="group" aria-labelledby="calc-bloco-casa" data-calc-bloco="casa">
      <div class="calc-bloco-topo">
        <p class="calc-bloco-nome" id="calc-bloco-casa">${forma.moradia && forma.andares ? 'Casa (o térreo, no chão)' : nomeDaConstrucao(modelo).nome}</p>
        ${entrada.soArea ? '' : html`<span class="calc-bloco-un">em metros</span>`}
        <button class="calc-link" type="button" data-acao="calc-so-area" aria-pressed="${entrada.soArea ? 'true' : 'false'}">${entrada.soArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>
        ${duvida('medidas')}
      </div>
      ${casa}
    </div>`;
  const blocoDoTerreno = html`<div class="calc-bloco" role="group" aria-labelledby="calc-bloco-terreno" data-calc-bloco="terreno">
      <div class="calc-bloco-topo">
        <p class="calc-bloco-nome" id="calc-bloco-terreno">Terreno</p>
        ${entrada.terrenoSoArea ? '' : html`<span class="calc-bloco-un">em metros</span>`}
        ${duvida('terreno')}
        ${soArea}
      </div>
      ${terreno}
    </div>`;
  // "Só uma área" com a área de lazer (achado da conferência da etapa B): só a medida da própria área (largura ×
  // comprimento, ou "Sei só a área"); a casa que já existe fica num "A casa que já existe (opcional)" fechado, cinza,
  // fora do orçamento (docs/imovel-e-area.md). Os campos são os do terreno do modelo (a área de lazer ocupa a medida
  // dada inteira; a casa nunca tira espaço dela).
  if (o.daArea) {
    const area = entrada.terrenoSoArea
      ? html`${entradaDeNumero(forma.terrenoArea, 'Área de lazer (m²)', v[forma.terrenoArea])}`
      : html`<div class="calc-lados">
          ${entradaDeNumero(forma.terreno.largura, 'Largura da área de lazer (m)', v[forma.terreno.largura], { classe: 'calc-lado', soLeitor: true, dica: 'largura' })}
          <span class="calc-vezes" aria-hidden="true">×</span>
          ${entradaDeNumero(forma.terreno.comprimento, 'Comprimento da área de lazer (m)', v[forma.terreno.comprimento], { classe: 'calc-lado', soLeitor: true, dica: 'comprimento' })}
        </div>`;
    const daCasa = [forma.lados.largura, forma.lados.comprimento, forma.lados.area]
      .some((campo) => String(v[campo] ?? '').trim() !== '');
    return html`<div class="calc-bloco" role="group" aria-labelledby="calc-bloco-terreno" data-calc-bloco="terreno">
        <div class="calc-bloco-topo">
          <p class="calc-bloco-nome" id="calc-bloco-terreno">Área de lazer</p>
          ${entrada.terrenoSoArea ? '' : html`<span class="calc-bloco-un">em metros</span>`}
          <button class="calc-link" type="button" data-acao="calc-terreno-so-area" aria-pressed="${entrada.terrenoSoArea ? 'true' : 'false'}">${entrada.terrenoSoArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>
        </div>
        ${area}
      </div>
      <details class="calc-onde calc-bloco-imovel" data-calc-bloco="casa"${daCasa ? html` open` : ''}>
        <summary class="calc-link" id="calc-bloco-casa">A casa que já existe (opcional)</summary>
        <div class="calc-bloco-topo">
          <button class="calc-link" type="button" data-acao="calc-so-area" aria-pressed="${entrada.soArea ? 'true' : 'false'}">${entrada.soArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>
          ${duvida('casaExistente')}
        </div>
        ${casa}
        <p class="calc-linha" data-calc-fora-do-orcamento>${TEXTO_FORA_DO_ORCAMENTO}</p>
      </details>`;
  }
  if (!o.terrenoAberto && !terrenoPreenchido(entrada, forma)) {
    return html`${blocoDaCasa}
      <button class="calc-link calc-abrir-terreno" type="button" data-acao="calc-terreno-abrir" aria-expanded="false" data-calc-terreno-fechado>${icone('mais')}<span>Tenho as medidas do terreno</span></button>`;
  }
  return html`${blocoDaCasa}
    ${blocoDoTerreno}`;
}

/**
 * O miolo da calculadora (tipo, medidas, quartos, padrão, terreno): redesenhado quando o tipo muda.
 * @param {{terrenoAberto?: boolean, lazer?: object|null, imovelAberto?: boolean}} [o] terrenoAberto: a pessoa tocou em
 *   "Tenho as medidas do terreno" (só na tela); lazer: dados/lazer.json (o caminho "Só uma área" precisa dele);
 *   imovelAberto: "O que já existe (opcional)" estava aberto antes do redesenho
 */
function miolo(entrada, modelos, o = {}) {
  const modelo = modelos.find((m) => m.tipo === entrada.tipo) || null;
  const forma = formaDoModelo(modelo);
  const atalhos = atalhosDeTipo(modelos);
  const lazer = o.lazer || null;
  const caminho = lazer ? tiposDoCaminho(modelos, lazer) : [];
  // O caminho "Só uma área" só aparece com os tipos que separam (dados/lazer.json carregado).
  const soUmaArea = entrada.soUmaArea === true && caminho.some((t) => t.tipo === entrada.tipo);
  const atalho = modelo && !soUmaArea ? atalhoDoTipo(modelo.tipo, modelos) : null;
  const v = entrada.valores;
  const sep = soUmaArea ? separacaoDe(entrada, modelo, lazer) : null;
  const escolhaDaArea = soUmaArea ? html`<div class="calc-campo" data-calc-subtipo-caixa>
      ${comDuvida(html`<label class="calc-rotulo" for="calc-subtipo">Qual área?</label>`, 'caminho')}
      <select class="entrada" id="calc-subtipo" name="calc-subtipo" data-calc-subtipo>
        ${caminho.map((t) => html`<option value="${t.tipo}"${t.tipo === entrada.tipo ? html` selected` : ''}>${t.nome}</option>`)}
      </select>
    </div>` : '';
  const escolhaDoTipo = soUmaArea ? escolhaDaArea : atalho && atalho.tipos.length > 1 ? html`<div class="calc-campo" data-calc-subtipo-caixa>
      <label class="calc-rotulo" for="calc-subtipo">${ROTULO_DO_SUBTIPO[atalho.chave] || 'Qual obra?'}</label>
      <select class="entrada" id="calc-subtipo" name="calc-subtipo" data-calc-subtipo>
        ${atalho.tipos.map((t) => html`<option value="${t.tipo}"${t.tipo === entrada.tipo ? html` selected` : ''}>${t.nome}</option>`)}
      </select>
    </div>` : '';
  let medidas = '';
  if (forma && forma.casa) {
    medidas = blocosDaCasa(entrada, modelo, forma, { ...o, daArea: soUmaArea && ehDaAreaDeLazer(entrada) });
  } else if (forma && forma.lados) {
    const defs = new Map(modelo.campos.map((c) => [c.campo, c]));
    medidas = entrada.soArea
      ? html`${entradaDeNumero(forma.lados.area, `${defs.get(forma.lados.area)?.rotulo || 'Área'} (m²)`, v[forma.lados.area])}`
      : html`<div class="calc-lados">
          ${entradaDeNumero(forma.lados.largura, 'Largura (m)', v[forma.lados.largura], { classe: 'calc-lado' })}
          <span class="calc-vezes" aria-hidden="true">×</span>
          ${entradaDeNumero(forma.lados.comprimento, 'Comprimento (m)', v[forma.lados.comprimento], { classe: 'calc-lado' })}
        </div>
        <p class="calc-area" data-calc-area aria-live="polite">${textoDaArea(areaNaHora(entrada, modelo), forma, modelo)}</p>`;
    medidas = html`${medidas}<div class="calc-area-linha calc-area-linha-duvida"><button class="calc-link" type="button" data-acao="calc-so-area" aria-pressed="${entrada.soArea ? 'true' : 'false'}">${entrada.soArea ? 'Tenho a largura e o comprimento' : 'Sei só a área'}</button>${duvida('medidas')}</div>`;
  }
  const campos = forma ? forma.campos.map((def) => entradaDeNumero(def.campo, `${def.rotulo}${def.unidade ? ` (${def.unidade})` : ''}`, v[def.campo])) : [];
  // Na área de lazer do caminho "Só uma área", a casa já existe: quartos, banheiros e andares não entram.
  const contadores = forma && !(soUmaArea && ehDaAreaDeLazer(entrada)) ? [
    forma.quartos ? contador(forma.quartos, 'Quartos', v.quartos) : '',
    forma.banheiros ? contador(forma.banheiros, 'Banheiros', v.banheiros) : '',
    forma.andares ? contador(forma.andares, 'Andares', v[forma.andares.campo]) : '',
  ].filter(Boolean) : [];
  // Tipos avulsos com o bloco do terreno (o muro): como antes, "Tenho a medida do terreno".
  const terreno = forma && forma.terreno && !forma.casa ? html`<div class="calc-terreno">
      <label class="campo campo-marca calc-marca"><input type="checkbox" name="calc-com-terreno" data-calc-com-terreno${entrada.comTerreno ? html` checked` : ''}><span>Tenho a medida do terreno</span></label>
      ${entrada.comTerreno ? html`<div class="calc-lados" data-calc-terreno>
        ${entradaDeNumero(forma.terreno.largura, 'Terreno: largura (m)', v[forma.terreno.largura], { classe: 'calc-lado' })}
        <span class="calc-vezes" aria-hidden="true">×</span>
        ${entradaDeNumero(forma.terreno.comprimento, 'Terreno: comprimento (m)', v[forma.terreno.comprimento], { classe: 'calc-lado' })}
      </div>` : ''}
    </div>` : '';
  const extras = extrasDoModelo(entrada, modelo);
  const curto = (rotulo) => rotulo.replace(/\s*\(.*$/, '').toLocaleLowerCase('pt-BR');
  const linhaDosExtras = extras.length ? html`<p class="calc-extras" data-calc-extras>Da sua frase também: ${extras.map((x) => (typeof x.valor === 'boolean' ? `${curto(x.rotulo)}${x.valor ? '' : ' (não)'}` : `${curto(x.rotulo)} ${formatarQuantidade(x.valor)}`)).join('; ')}.</p>` : '';
  // A moldura mostra a sombra na borda da fila quando há mais tipos para o lado (achado da conferência da junção A2,
  // 07/12/2026: em 390 e 360 px, "Área gourmet", "Reforma", "Muro" e "Outra" ficavam fora da tela sem aviso).
  const chips = atalhos.map((a) => html`<button class="calc-chip calc-tipo" type="button" data-acao="calc-tipo" data-chave="${a.chave}" aria-pressed="${atalho && atalho.chave === a.chave ? 'true' : 'false'}">${icone(ICONE_DO_TIPO[a.chave] || 'tipoOutra')}<span>${a.rotulo}</span></button>`);
  if (caminho.length) {
    chips.splice(Math.min(POSICAO_DO_SO_UMA_AREA, chips.length), 0, html`<button class="calc-chip calc-tipo" type="button" data-acao="calc-so-uma-area" aria-pressed="${soUmaArea ? 'true' : 'false'}">${icone('tipoArea')}<span>${ROTULO_SO_UMA_AREA}</span></button>`);
  }
  return html`<div class="calc-tipos-moldura" data-calc-tipos-moldura><div class="calc-tipos" role="group" aria-label="Tipo de obra" data-calc-tipos>
      ${chips}${duvida('tipo')}
    </div></div>
    ${escolhaDoTipo}
    <div class="calc-medidas${forma && forma.casa ? ' calc-medidas-casa' : ''}" role="group" aria-label="Medidas"${soUmaArea ? html` data-calc-so-uma-area="${entrada.tipo}"` : ''}>${medidas}${campos}</div>
    ${contadores.length ? html`<div class="calc-contadores-linha"><div class="calc-contadores">${contadores}</div>${duvida('comodos')}</div>` : ''}
    ${htmlDoImovel(entrada, modelo, forma, sep, o.imovelAberto === true)}
    <div class="calc-padroes" role="group" aria-label="Padrão de acabamento">
      <span class="calc-rotulo calc-rotulo-duvida">Padrão${duvida('padrao')}</span>
      ${PADROES_DA_CALCULADORA.map((p) => html`<button class="calc-chip calc-padrao" type="button" data-acao="calc-padrao" data-valor="${p.valor}" aria-pressed="${entrada.padrao === p.valor ? 'true' : 'false'}">${p.rotulo}</button>`)}
    </div>
    ${terreno}
    ${linhaDosExtras}`;
}

const MODOS = Object.freeze([
  Object.freeze({ modo: 'nao', rotulo: 'Não construir agora' }),
  Object.freeze({ modo: 'sugerir', rotulo: 'Sugerir pelo padrão' }),
  Object.freeze({ modo: 'escolher', rotulo: 'Escolher eu mesmo' }),
]);

/**
 * "Piscina não coube: pede 3 × 5 m e o piso em volta." e o porquê de cada um (achado da conferência da etapa B: ao
 * lado de "Fica livre: 127 m²" a frase parecia contradição). "Não tem esse tamanho inteiro num lugar só" só vale para o
 * item que não cabe em nenhum retângulo livre (motivo 'formato').
 */
function htmlDoQueNaoCoube(lista, folga = '') {
  if (!lista.length) return '';
  const nomes = (itens) => nomesEmFrase(itens.map((x) => (x.pede ? `${x.nome} (pede ${x.pede})` : x.nome)));
  const falta = lista.filter((x) => x.motivo !== 'formato');
  const formato = lista.filter((x) => x.motivo === 'formato');
  const partes = [];
  // Uma frase só por item (conferência da etapa C: "Não coube… Não sobra espaço livre para isso." dizia duas vezes).
  if (falta.length === 1) {
    const x = falta[0];
    const nome = x.nome.charAt(0).toLocaleUpperCase('pt-BR') + x.nome.slice(1);
    partes.push(x.pede ? `${nome} não coube: pede ${x.pede}.` : `${nome} não coube no espaço livre.`);
  } else if (falta.length) {
    partes.push(`Não couberam no espaço livre: ${nomes(falta)}.`);
  }
  if (formato.length) {
    const comeco = falta.length ? 'Também não coube' : 'Não coube no espaço livre';
    partes.push(`${comeco}: ${nomes(formato)}. O espaço livre que sobra não tem esse tamanho inteiro num lugar só.`);
  }
  if (folga) partes.push(folga);
  return html`<p class="calc-linha" data-calc-nao-coube>${partes.join(' ')}</p>`;
}

/**
 * O que a sugestão deixou de fora, mas que cabe nesta área se for escolhido (reconferência da etapa B: a ducha
 * aparecia em "Não coube" com 27 m² livres; na 2ª rodada, a ducha de 6 × 8 e o jardim de 5 × 6). Não é "não coube":
 * ou sobra espaço livre ('espaco-livre'), ou os itens de mais prioridade ficaram com o lugar ('outros-itens').
 */
function htmlDoQueFicouForaDaSugestao(lista) {
  if (!Array.isArray(lista) || !lista.length) return '';
  const nomes = (itens) => nomesEmFrase(itens.map((x) => x.nome));
  const livre = lista.filter((x) => x.motivo !== 'outros-itens');
  const outros = lista.filter((x) => x.motivo === 'outros-itens');
  const partes = [];
  if (livre.length) partes.push(`Fora da sugestão, para sobrar espaço livre: ${nomes(livre)}.`);
  if (outros.length) partes.push(`${livre.length ? 'Também fora' : 'Fora da sugestão'}, para dar lugar aos outros itens: ${nomes(outros)}.`);
  partes.push('Dá para escolher em "Escolher eu mesmo".');
  return html`<p class="calc-linha" data-calc-fora-da-sugestao>${partes.join(' ')}</p>`;
}

function nomesEmFrase(nomes) {
  const lista = nomes.map((n) => n.toLocaleLowerCase('pt-BR'));
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
}

/** "Sobram uns N m² livres no terreno. O que fazer com esse espaço?" (só com o terreno e a casa). */
function htmlDoResto(plano, entrada, lazer) {
  if (!plano) return '';
  const daArea = ehDaAreaDeLazer(entrada);
  if (!plano.ok && daArea) {
    // "Só uma área": a casa que já existe é opcional; a medida que falta é a da própria área de lazer.
    if (plano.motivo === 'sem-espaco') return html`<p class="calc-lazer-nota" data-calc-sem-espaco>A área de lazer ficou pequena demais. Confira a medida.</p>`;
    return html`<p class="calc-lazer-nota" data-calc-lazer-falta>Para a área de lazer, diga a largura e o comprimento dela.</p>`;
  }
  if (!plano.ok) {
    if (plano.motivo === 'sem-espaco') return html`<p class="calc-lazer-nota" data-calc-sem-espaco>A casa ocupa o terreno todo: não sobra espaço livre.</p>`;
    const pedidos = entrada.lazer && Array.isArray(entrada.lazer.escolhidos) ? entrada.lazer.escolhidos : [];
    if ((plano.motivo === 'sem-terreno' || plano.motivo === 'sem-casa') && pedidos.length) {
      const nomes = itensParaEscolher(lazer).filter((i) => pedidos.includes(i.chave)).map((i) => i.nome);
      return html`<p class="calc-lazer-nota" data-calc-lazer-falta>Para a área de lazer (${nomesEmFrase(nomes)}), diga a medida do terreno e da casa.</p>`;
    }
    // A área de lazer pedida sem os itens ("quanto custa a área de lazer"): o mesmo aviso, sem a lista.
    if ((plano.motivo === 'sem-terreno' || plano.motivo === 'sem-casa') && entrada.lazer && entrada.lazer.modo === 'sugerir') {
      return html`<p class="calc-lazer-nota" data-calc-lazer-falta>Para a área de lazer, diga a medida do terreno e da casa.</p>`;
    }
    return '';
  }
  const escolher = plano.modo === 'escolher'
    ? html`<div class="calc-escolher" role="group" aria-label="O que fazer no resto do terreno" data-calc-escolher>
        ${itensParaEscolher(lazer).map((i) => html`<label class="calc-marca calc-item-marca"><input type="checkbox" data-calc-lazer-item="${i.chave}"${plano.escolhidos.includes(i.chave) ? html` checked` : ''}><span>${i.nome}</span></label>`)}
      </div>`
    : '';
  const sugestao = plano.modo === 'sugerir' && plano.itens.length
    ? html`<p class="calc-lazer-nota" data-calc-sugestao>Pelo padrão ${PADROES_DA_CALCULADORA.find((p) => p.valor === plano.padrao)?.rotulo.toLocaleLowerCase('pt-BR') || ''}: ${nomesEmFrase(plano.itens.map((i) => i.nome))}.</p>`
    : '';
  const livre = formatarQuantidade(Math.floor(plano.livre), 0);
  const titulo = daArea ? `Uns ${livre} m² livres para a área de lazer. O que pôr nela?` : `Sobram uns ${livre} m² livres no terreno. Quer que eu sugira o que fazer?`;
  return html`<div class="calc-lazer" data-calc-lazer-caixa>
    ${comDuvida(html`<p class="calc-lazer-titulo" data-calc-livre="${String(Math.floor(plano.livre))}">${titulo}</p>`, 'lazer')}
    <div class="calc-modos${daArea ? ' calc-modos-2' : ''}" role="group" aria-label="${daArea ? 'A área de lazer' : 'O resto do terreno'}">
      ${MODOS.filter((m) => !(daArea && m.modo === 'nao')).map((m) => html`<button class="calc-modo" type="button" data-acao="calc-lazer-modo" data-modo="${m.modo}" aria-pressed="${plano.modo === m.modo ? 'true' : 'false'}"${m.modo === 'sugerir' && plano.sugeridos.length ? html` data-cabe` : ''}>${m.rotulo}</button>`)}
    </div>
    ${sugestao}
    ${escolher}
  </div>`;
}

/** O título da calculadora de quem faz orçamento para um cliente (estimativa primeiro): a obra não é "a sua". */
export const TITULO_DA_CALCULADORA_DO_CLIENTE = 'Quanto custa a obra?';

/**
 * A calculadora inteira (no alto da tela inicial: o cartão com a fita da trena em cima).
 * @param {object} entrada limparEntrada
 * @param {object[]} modelos
 * @param {object|null} [lazer] dados/lazer.json (sem ele, a calculadora segue só com a casa)
 * @param {{paraCliente?: boolean}} [o] paraCliente: quem faz orçamento para um cliente (estimativa primeiro) não lê
 *   "a sua obra": o título vira "Quanto custa a obra?"
 */
export function htmlDaCalculadora(entrada, modelos, lazer = null, o = {}) {
  const modelo = modelos.find((m) => m.tipo === entrada.tipo) || null;
  const plano = planoNaTela(entrada, modelo, lazer);
  return html`<section class="calc" data-calculadora aria-labelledby="calc-titulo">
    <span class="calc-trena" aria-hidden="true"></span>
    <div class="calc-titulo-linha"><h2 class="calc-titulo" id="calc-titulo">${o && o.paraCliente === true ? TITULO_DA_CALCULADORA_DO_CLIENTE : 'Quanto custa a sua obra?'}</h2>${duvida('titulo')}</div>
    <p class="calc-sub">Ponha as medidas e veja na hora.</p>
    <form class="calc-form" data-calc-form data-acao="calc-enviar" novalidate>
      <div data-calc-miolo>${miolo(entrada, modelos, { lazer })}</div>
      <div data-calc-lazer>${htmlDoResto(plano, entrada, lazer)}</div>
      <div data-calc-duvida></div>
      <div class="calc-acoes" data-acao-principal>${botao({ rotulo: 'Calcular', acao: 'calc-calcular', icone: 'certo', largo: true, envia: true, dados: { principal: '' } })}</div>
    </form>
    <div class="calc-resultado" data-calc-resultado aria-live="polite"></div>
  </section>`;
}

/** O texto da área usada no resultado. */
function linhaDaArea(r) {
  if (r.area) return `Área usada: ${formatarQuantidade(r.area, 2)} m²`;
  return r.detalhes && r.detalhes.length ? `Medidas usadas: ${r.detalhes.join(', ')}` : '';
}

function textoDoCusto(det) {
  if (det.usoDoPlano) return html`<span>incluído no plano</span>`;
  if (det.custo > 0) return tijolosComIcone(det.custo);
  return html`<span>sem custo</span>`;
}

function textoDeTijolos(n, det) {
  if (n > 0) return tijolosComIcone(n);
  return html`<span>${det && det.usoDoPlano ? 'incluído no plano' : 'sem custo'}</span>`;
}

/** O desenho do terreno visto de cima, em escala (SVG: o texto entra como texto). */
function htmlDoCroqui(plano) {
  const d = desenhoDoTerreno(plano, { largura: 320, alturaMaxima: 420 });
  if (!d) return '';
  const pontos = d.lote.map(([x, y]) => `${x},${y}`).join(' ');
  const rotulo = (r, texto, numero) => (r.rotulo && r.rotulo.dentro
    ? html`<text class="croqui-texto" x="${String(r.x + r.w / 2)}" y="${String(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central">${texto}</text>`
    : html`<text class="croqui-texto croqui-numero" x="${String(r.x + r.w / 2)}" y="${String(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central">${String(numero)}</text>`);
  const legenda = plano.itens.map((i) => {
    const desenhado = d.itens.find((x) => x.chave === i.chave);
    const numero = desenhado && !desenhado.rotulo.dentro ? `${desenhado.numero}. ` : '';
    return html`<li data-croqui-item="${i.chave}"><span class="croqui-cor croqui-${i.cor || 'calcada'}" aria-hidden="true"></span><span>${numero}${linhaDoItem(i)}</span></li>`;
  });
  return html`<figure class="calc-croqui" data-calc-croqui>
    <svg class="croqui" viewBox="0 0 ${String(d.largura)} ${String(d.altura)}" role="img" aria-labelledby="croqui-titulo" data-escala="${String(d.escala)}" data-frente="${String(plano.terreno.frente)}" data-comprimento="${String(plano.terreno.comprimento)}">
      <title id="croqui-titulo">Desenho do terreno visto de cima: a frente embaixo, a casa na frente e a área de lazer no fundo.</title>
      <polygon class="croqui-lote${d.muro ? ' croqui-muro' : ''}" points="${pontos}" data-croqui-lote></polygon>
      ${d.contorno.map((r) => html`<rect class="croqui-${r.cor || 'calcada'}" x="${String(r.x)}" y="${String(r.y)}" width="${String(r.w)}" height="${String(r.h)}"></rect>`)}
      ${d.calcadaDaFrente ? html`<rect class="croqui-${d.calcadaDaFrente.cor || 'calcada'}" x="${String(d.calcadaDaFrente.x)}" y="${String(d.calcadaDaFrente.y)}" width="${String(d.calcadaDaFrente.w)}" height="${String(d.calcadaDaFrente.h)}" data-croqui-calcada-frente></rect>` : ''}
      <rect class="croqui-casa" x="${String(d.casa.x)}" y="${String(d.casa.y)}" width="${String(d.casa.w)}" height="${String(d.casa.h)}" data-croqui-casa data-metros-largura="${String(d.casa.metros.largura)}" data-metros-comprimento="${String(d.casa.metros.comprimento)}"></rect>
      ${rotulo(d.casa, 'Casa', '')}
      ${d.itens.map((i) => html`${i.piso ? html`<rect class="croqui-piso" x="${String(i.piso.x)}" y="${String(i.piso.y)}" width="${String(i.piso.w)}" height="${String(i.piso.h)}"></rect>` : ''}<rect class="croqui-${i.cor || 'calcada'}" x="${String(i.x)}" y="${String(i.y)}" width="${String(i.w)}" height="${String(i.h)}" data-croqui-desenho="${i.chave}" data-metros-largura="${String(i.metros.largura)}" data-metros-comprimento="${String(i.metros.comprimento)}"></rect>${rotulo(i, i.nome, i.numero)}`)}
      <text class="croqui-texto croqui-rua" x="${String(d.rua.x)}" y="${String(d.rua.y)}">${d.rua.texto}</text>
      <line class="croqui-regua" x1="${String(d.regua.x)}" y1="${String(d.regua.y)}" x2="${String(d.regua.x + d.regua.w)}" y2="${String(d.regua.y)}"></line>
      <text class="croqui-texto croqui-rua" x="${String(d.regua.x + d.regua.w / 2)}" y="${String(d.regua.y - 5)}" text-anchor="middle" data-croqui-regua="${String(d.regua.metros)}">${`${d.regua.metros} m`}</text>
    </svg>
    ${legenda.length ? html`<ul class="croqui-legenda" data-croqui-legenda>${legenda}</ul>` : ''}
    <figcaption class="croqui-linha" data-croqui-linha>${TEXTO_DO_CROQUI}</figcaption>
    ${d.suposto ? html`<p class="croqui-linha" data-croqui-suposto>Com só a área, o desenho supõe o formato. ${plano.terreno.suposto ? `Terreno de uns ${formatarQuantidade(plano.terreno.frente, 1)} × ${formatarQuantidade(plano.terreno.comprimento, 1)} m.` : ''}</p>` : ''}
  </figure>`;
}

/**
 * O desenho do que já existe e da área da obra (desenhoDaSeparacao): o mesmo jeito do desenho do terreno, em SVG com o
 * texto como texto. O que já existe em cinza ("Já existe"), a área da obra destacada, o muro e a cerca na divisa.
 */
function htmlDoDesenhoDaSeparacao(d) {
  const ponto = ([x, y]) => `${x},${y}`;
  const retangulo = (r, marca) => html`<rect class="croqui-${r.cor || 'calcada'}" x="${String(r.x)}" y="${String(r.y)}" width="${String(r.w)}" height="${String(r.h)}"${marca ? html` ${marca}` : ''}></rect>`;
  const rotulo = (r, texto, numero = '') => (r.rotulo && r.rotulo.dentro
    ? html`<text class="croqui-texto" x="${String(r.x + r.w / 2)}" y="${String(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central">${r.rotulo.texto || texto}</text>`
    : numero ? html`<text class="croqui-texto croqui-numero" x="${String(r.x + r.w / 2)}" y="${String(r.y + r.h / 2)}" text-anchor="middle" dominant-baseline="central">${String(numero)}</text>` : '');
  const metros = (r) => (r.metros ? html`data-metros-largura="${String(r.metros.largura)}" data-metros-comprimento="${String(r.metros.comprimento)}"` : '');
  const legenda = [
    ...d.legenda.map((l) => html`<li data-croqui-cor="${l.cor}"><span class="croqui-cor croqui-${l.cor}" aria-hidden="true"></span><span>${l.texto}</span></li>`),
    ...d.itens.map((i) => html`<li data-croqui-item="${i.chave}"><span class="croqui-cor croqui-${i.cor || 'calcada'}" aria-hidden="true"></span><span>${i.rotulo && !i.rotulo.dentro ? `${i.numero}. ` : ''}${i.nome}</span></li>`),
  ];
  return html`<figure class="calc-croqui" data-calc-separa-desenho="${d.onde}">
    <svg class="croqui" viewBox="0 0 ${String(d.largura)} ${String(d.altura)}" role="img" aria-labelledby="separa-titulo" data-escala="${String(d.escala)}">
      <title id="separa-titulo">Desenho visto de cima: a frente embaixo, o que já existe em cinza e a área da obra em destaque.</title>
      ${d.lote ? html`<polygon class="croqui-lote${d.muro ? ' croqui-muro' : ''}" points="${d.lote.map(ponto).join(' ')}" data-croqui-lote></polygon>` : ''}
      ${d.contorno.map((r) => retangulo(r))}
      ${d.calcadaDaFrente ? retangulo(d.calcadaDaFrente) : ''}
      ${d.imovel ? html`${retangulo(d.imovel, html`data-croqui-existente ${metros(d.imovel)}`)}${rotulo(d.imovel, d.imovel.nome)}` : ''}
      ${d.itens.map((i) => html`${i.piso ? retangulo({ ...i.piso, cor: 'piso' }) : ''}${retangulo(i, html`data-croqui-desenho="${i.chave}"`)}${rotulo(i, i.nome, i.numero)}`)}
      ${d.area ? html`${retangulo(d.area, html`data-croqui-obra ${metros(d.area)}`)}${rotulo(d.area, d.area.nome)}` : ''}
      ${d.divisa ? html`<polyline class="croqui-divisa" points="${d.divisa.pontos.map(ponto).join(' ')}" data-croqui-divisa="${String(d.divisa.metros)}"></polyline>` : ''}
      <text class="croqui-texto croqui-rua" x="${String(d.rua.x)}" y="${String(d.rua.y)}">${d.rua.texto}</text>
      <line class="croqui-regua" x1="${String(d.regua.x)}" y1="${String(d.regua.y)}" x2="${String(d.regua.x + d.regua.w)}" y2="${String(d.regua.y)}"></line>
      <text class="croqui-texto croqui-rua" x="${String(d.regua.x + d.regua.w / 2)}" y="${String(d.regua.y - 5)}" text-anchor="middle" data-croqui-regua="${String(d.regua.metros)}">${`${d.regua.metros} m`}</text>
    </svg>
    ${legenda.length ? html`<ul class="croqui-legenda" data-croqui-legenda>${legenda}</ul>` : ''}
    <figcaption class="croqui-linha" data-croqui-linha>${d.texto}</figcaption>
    ${d.suposto ? html`<p class="croqui-linha" data-croqui-suposto>Com só a área, o desenho supõe o formato.</p>` : ''}
  </figure>`;
}

/** O que já existe, o que entra no orçamento, o que fica livre, o desenho, os avisos e as explicações. */
function htmlDaSeparacaoNoResultado(sep) {
  if (!sep || !sep.separa) return '';
  const d = desenhoDaSeparacao(sep, { largura: 320, alturaMaxima: 420 });
  return html`<div class="calc-separa" data-calc-separa="${sep.onde}">
    <ul class="calc-separa-linhas" data-calc-separa-linhas>${linhasDaSeparacao(sep).map((t) => html`<li>${t}</li>`)}</ul>
    ${d ? htmlDoDesenhoDaSeparacao(d) : ''}
    ${sep.avisos.length ? html`<div class="calc-avisos" data-calc-separa-avisos>${sep.avisos.map((a) => html`<p class="calc-aviso" data-aviso="${a.codigo}">${a.texto}</p>`)}</div>` : ''}
    ${sep.notas.map((t) => html`<p class="calc-linha" data-calc-nota-de-estrutura>${t}</p>`)}
  </div>`;
}

/**
 * "Só uma área" com a área de lazer: o resultado é só a área de lazer (a faixa, os itens com o X, o desenho) e a obra
 * dela. A casa que já existe fica fora do total.
 */
function htmlDoResultadoSoDoLazer(custo, sep, det, extra = {}) {
  if (!custo.ok) return html`<div data-calc-erro="${custo.motivo}">${nota({ tipo: 'alerta', texto: custo.texto })}</div>`;
  const naoCouberam = sep.plano && sep.plano.ok ? sep.plano.naoCouberam.filter((x) => !sep.plano.tirados.includes(x.chave)) : [];
  const custoDeUma = det.usoDoPlano ? 0 : Math.max(0, Math.round(Number(det.custo) || 0));
  // Modo servidor sem a conta da nuvem (extra.semConta: permissoes.linhaDosTijolosSemConta): a mesma linha do resultado
  // da casa, sem custo nem saldo deste aparelho, e o botão sem número.
  const semConta = typeof extra.semConta === 'string' && extra.semConta ? extra.semConta : null;
  // Estimativa primeiro: o botão leva à estimativa da área de lazer (a obra só começa depois). Sem o bloco "Planta e
  // 3D": a área de lazer não tem planta de cômodos.
  const paraEstimativa = extra.paraEstimativa === true;
  const linhaDoCusto = semConta
    ? html`<p class="calc-custo" data-calc-custo data-calc-sem-conta>${semConta}</p>`
    : comDuvida(html`<p class="calc-custo" data-calc-custo>${paraEstimativa ? TEXTOS_DA_ESTIMATIVA.custoDoLazer : 'Criar a obra da área de lazer'}: ${textoDoCusto(det)}</p>`, 'tijolos');
  const rotuloDeCriar = paraEstimativa ? TEXTOS_DA_ESTIMATIVA.soLazer : 'Criar a obra da área de lazer';
  return html`<div class="calc-saida" data-calc-saida data-calc-so-da-area="lazer" data-calc-conta-total="${custo.total}">
    ${comDuvida(html`<p class="calc-faixa" data-calc-faixa><span class="calc-fica">Área de lazer: entre </span><strong class="v" data-calc-minimo="${custo.faixa.minimo}">${dinheiro(custo.faixa.minimo)}</strong> e <strong class="v" data-calc-maximo="${custo.faixa.maximo}">${dinheiro(custo.faixa.maximo)}</strong></p>`, 'resultado')}
    <p class="calc-linha forte" data-calc-texto-da-separacao>${TEXTO_FORA_DO_ORCAMENTO}</p>
    <ul class="calc-itens" data-calc-itens>
      ${custo.itens.map((i) => html`<li class="calc-item" data-calc-item="${i.chave}">
        <span class="calc-item-texto"><span class="forte">${i.nome} ${i.tamanhoTexto}</span>${i.complemento ? html`<span class="calc-item-mais">${i.complemento}</span>` : ''}</span>
        <button class="calc-tirar" type="button" data-acao="calc-tirar" data-chave="${i.chave}" aria-label="Tirar ${i.nome.toLocaleLowerCase('pt-BR')}" title="Tirar">${icone('fechar')}</button>
      </li>`)}
    </ul>
    ${htmlDoQueNaoCoube(naoCouberam, naoCouberam.some((x) => x.motivo !== 'formato') ? sep.plano.textoDaFolga : '')}
    ${htmlDoQueFicouForaDaSugestao(sep.plano && sep.plano.ok ? sep.plano.foraDaSugestao : [])}
    ${htmlDaSeparacaoNoResultado(sep)}
    ${htmlDaOrigem(custo, extra.mesDaLoja)}
    ${linhaDoCusto}
    ${!det.ok && !semConta ? html`<p class="calc-custo-falta" data-calc-sem-saldo>${det.texto}</p>` : ''}
    ${botoesDoResultado(`${rotuloDeCriar}${semConta ? '' : tijolosDoBotao(custoDeUma)}`, extra.paraCliente === true, false, { paraEstimativa })}
  </div>`;
}

/**
 * O resumo para o WhatsApp no caminho "Só uma área": a conta só da área (ou só da área de lazer), as linhas da
 * separação e o nome do app. Sem nome, endereço nem telefone.
 */
function resumoDaSeparacao(r, sep, nomeDoApp) {
  const linhas = linhasDaSeparacao(sep);
  if (sep.onde !== 'lazer') {
    const partes = resumoParaMandar(r, nomeDoApp).split('\n');
    const assinatura = partes.pop();
    return [...partes, ...linhas, assinatura].join('\n');
  }
  return [
    `Quanto custa a área de lazer: ${r.itens.map((i) => linhaDoItem(i).toLocaleLowerCase('pt-BR')).join('; ')}.`,
    `Fica entre ${formatarReais(r.faixa.minimo)} e ${formatarReais(r.faixa.maximo)}.`,
    ...linhas,
    `Calculado no ${String(nomeDoApp || '').trim()}.`,
  ].join('\n');
}

/** A área de lazer no resultado: a faixa, os itens com o tamanho e o X de cada um, e o total. */
function htmlDoLazerNoResultado(plano, custo, r) {
  if (!plano || !plano.ok) return '';
  if (plano.modo === 'nao' || !plano.itens.length) {
    let antes = '';
    if (plano.modo !== 'nao') antes = plano.tirados.length || plano.modo === 'escolher' ? 'Nenhum item na área de lazer. ' : 'Nenhum item da área de lazer coube. ';
    return html`<p class="calc-linha" data-calc-sem-lazer>${antes}${TEXTO_SEM_LAZER}</p>`;
  }
  if (!custo || !custo.ok) return html`<div data-calc-lazer-erro>${nota({ tipo: 'alerta', texto: custo ? custo.texto : 'Não deu para calcular a área de lazer agora.' })}</div>`;
  const total = faixaDoTotal(r, custo);
  const naoCouberam = plano.naoCouberam.filter((x) => !plano.tirados.includes(x.chave));
  return html`<div class="calc-lazer-resultado" data-calc-lazer-resultado>
    <p class="calc-parte" data-calc-lazer-faixa>Área de lazer: entre <strong data-calc-lazer-minimo="${custo.faixa.minimo}">${dinheiro(custo.faixa.minimo)}</strong> e <strong data-calc-lazer-maximo="${custo.faixa.maximo}">${dinheiro(custo.faixa.maximo)}</strong></p>
    <ul class="calc-itens" data-calc-itens>
      ${custo.itens.map((i) => html`<li class="calc-item" data-calc-item="${i.chave}">
        <span class="calc-item-texto"><span class="forte">${i.nome} ${i.tamanhoTexto}</span>${i.complemento ? html`<span class="calc-item-mais">${i.complemento}</span>` : ''}</span>
        <button class="calc-tirar" type="button" data-acao="calc-tirar" data-chave="${i.chave}" aria-label="Tirar ${i.nome.toLocaleLowerCase('pt-BR')}" title="Tirar">${icone('fechar')}</button>
      </li>`)}
    </ul>
    ${htmlDoQueNaoCoube(naoCouberam, plano.textoDaFolga)}
    ${htmlDoQueFicouForaDaSugestao(plano.foraDaSugestao)}
    ${total ? html`<p class="calc-total" data-calc-total>Total: entre <strong data-calc-total-minimo="${total.faixa.minimo}">${dinheiro(total.faixa.minimo)}</strong> e <strong data-calc-total-maximo="${total.faixa.maximo}">${dinheiro(total.faixa.maximo)}</strong></p>` : ''}
  </div>`;
}

/** Quantos Tijolos do app o botão diz ("(20 Tijolos)"); nada quando o plano inclui ou não custa. */
function tijolosDoBotao(n) {
  return n > 0 ? ` (${formatarQuantidade(n, 0)} ${n === 1 ? 'Tijolo' : 'Tijolos'})` : '';
}

/**
 * O bloco "Planta e 3D" do resultado (estimativa primeiro): do preço à planta em dois toques ("Ver a planta e o 3D" e
 * "Montar a estimativa", na conferência). Só para o tipo que tem planta ou 3D; o texto diz que é estudo.
 * @param {{planta?: boolean, tresD?: boolean}|null} o planta: o tipo tem planta de cômodos; tresD: tem 3D (e o 3D
 *   está ligado nesta instalação)
 */
function htmlDaPlantaE3d(o) {
  const planta = Boolean(o && o.planta);
  const tresD = Boolean(o && o.tresD);
  if (!planta && !tresD) return '';
  let titulo = 'Planta e 3D';
  let rotulo = 'Ver a planta e o 3D';
  if (!tresD) [titulo, rotulo] = ['Planta', 'Ver a planta'];
  else if (!planta) [titulo, rotulo] = ['Obra em 3D', 'Ver em 3D'];
  const linha = planta ? 'O app desenha a planta desta obra. É estudo, não é projeto.' : 'O app monta esta obra em 3D. É estudo, não é projeto.';
  return html`<div class="calc-planta-e-3d" data-calc-planta-e-3d="${planta ? 'planta' : 'planta-3d'}">
    <p class="calc-planta-titulo">${icone(planta ? 'compasso' : 'cubo')}<span>${titulo}</span></p>
    <p class="calc-linha">${linha}</p>
    ${botao({ rotulo, acao: 'calc-ver-planta', icone: 'avancar', tipo: 'secundario', largo: true })}
  </div>`;
}

/**
 * @param {object} extra plano, custo e duas (a área de lazer); criar: o rótulo do botão de criar, com o nome da
 *   construção ("Criar a obra da casa", "Criar a obra da área gourmet"; nomeDaConstrucao); de: o nome no meio da
 *   frase ("da casa", "da área gourmet"), para "Essas medidas são da casa?"; comPerguntas: o tipo tem perguntas no
 *   banco do "Detalhar a obra" (o botão "Detalhar minha obra" aparece); paraEstimativa: estimativa primeiro (o botão
 *   de criar vira "Ver a estimativa completa"); plantaE3d: { planta, tresD } do tipo, para o bloco "Planta e 3D"
 */
function htmlDoResultado(r, det, extra = {}) {
  if (!r.ok) {
    // Só o terreno preenchido: "Essas medidas são da casa?" (um toque passa as medidas para a casa; na área gourmet,
    // na garagem... o nome do tipo, como em nomeDaConstrucao).
    const de = extra.de || 'da casa';
    // A frase falou da área de lazer ("área de lazer de 6 por 8 com piscina"): a medida é do terreno ou da área, não
    // da casa; a pergunta não aparece (achado da conferência da junção A2, 07/12/2026).
    const daCasa = r.soTerreno && !extra.falouDeLazer ? html`<div class="calc-duvida" data-calc-so-terreno>
        <p class="forte">Essas medidas são ${de}?</p>
        <div class="calc-botoes">${botao({ rotulo: `Sim, são ${de}`, acao: 'calc-terreno-para-casa', tipo: 'secundario', largo: true })}</div>
      </div>` : '';
    return html`<div data-calc-erro="${r.motivo}">${nota({ tipo: 'alerta', texto: r.texto })}${daCasa}</div>`;
  }
  const { plano, custo, duas } = extra;
  // Estimativa primeiro: o resultado leva à estimativa completa (a obra só começa depois, em "Iniciar a obra").
  const paraEstimativa = extra.paraEstimativa === true;
  const T = TEXTOS_DA_ESTIMATIVA;
  extra = { ...extra, criar: paraEstimativa ? T.criar : (extra.criar || 'Criar a obra e ver o orçamento') };
  const comTerreno = Boolean(plano && plano.ok);
  const comLazer = Boolean(comTerreno && custo && custo.ok && plano.modo !== 'nao' && plano.itens.length);
  const respondidas = r.escolhas ? Object.keys(r.escolhas.respostas || {}).length : 0;
  const avisos = [...(r.avisos || []).map((a) => a.texto), ...(r.avisoDoCusto ? [r.avisoDoCusto.texto] : [])];
  const criarLazer = comLazer && plano.criar === true;
  // Modo servidor sem a conta da nuvem (extra.semConta: permissoes.linhaDosTijolosSemConta): o custo e o saldo deste
  // aparelho não valem lá. Uma linha só, sem número; a área de lazer é outra obra (a segunda pede para entrar).
  const semConta = typeof extra.semConta === 'string' && extra.semConta ? extra.semConta : null;
  let linhaDoCusto;
  if (semConta) {
    const textos = permissoes.TEXTOS_SEM_CONTA_NO_SERVIDOR;
    const doLazer = criarLazer && semConta === textos.primeira ? ` ${textos.lazer}` : '';
    linhaDoCusto = html`<p class="calc-custo" data-calc-custo data-calc-sem-conta>${semConta}${doLazer}</p>`;
  } else if (comLazer && duas) {
    linhaDoCusto = comDuvida(html`<p class="calc-custo" data-calc-custo>${paraEstimativa ? T.custoDaCasa : 'Criar a obra da casa'}: ${textoDeTijolos(duas.casa, det)}${criarLazer ? html`. A área de lazer, outra ${paraEstimativa ? 'estimativa' : 'obra'} na mesma casa: ${duas.lazer > 0 ? html`mais ${tijolosComIcone(duas.lazer)}` : textoDeTijolos(0, det)}` : ''}</p>`, 'tijolos');
  } else {
    linhaDoCusto = comDuvida(html`<p class="calc-custo" data-calc-custo>${paraEstimativa ? T.custo : extra.criar}: ${textoDoCusto(det)}</p>`, 'tijolos');
  }
  const semSaldoParaAsDuas = paraEstimativa ? T.semSaldoParaAsDuas : 'Os Tijolos do app não bastam para as duas obras. Desmarque a área de lazer para criar só a casa.';
  let semSaldo = !det.ok ? det.texto : (criarLazer && duas && !duas.cobre ? semSaldoParaAsDuas : '');
  if (semConta) semSaldo = '';
  // O botão diz o que cria e quanto custa (conferência do Painel da obra): "Criar a obra da casa (20 Tijolos)" ou
  // "Criar casa e lazer (40 Tijolos)".
  const custoDeUma = det.usoDoPlano ? 0 : Math.max(0, Math.round(Number(det.custo) || 0));
  // Modo servidor sem a conta da nuvem: o botão também vai sem número (o custo deste aparelho não vale lá).
  const criarAsDuas = paraEstimativa ? T.casaELazer : 'Criar casa e lazer';
  let rotuloDeCriar = criarLazer && duas
    ? `${criarAsDuas}${tijolosDoBotao(duas.total)}`
    : `${extra.criar}${tijolosDoBotao(custoDeUma)}`;
  if (semConta) rotuloDeCriar = criarLazer && duas ? criarAsDuas : extra.criar;
  // O bloco "Planta e 3D": logo depois do preço para quem faz a conta para si; para quem faz para um cliente, entre os
  // botões, depois de "Mandar para o cliente" (botoesDoResultado). Fora da obra que mostra só a faixa (o prédio alto).
  const plantaE3d = paraEstimativa && !r.soFaixa ? htmlDaPlantaE3d(extra.plantaE3d) : '';
  const paraCliente = extra.paraCliente === true;
  // Quanto custa montar a estimativa (e a marca da área de lazer): em cima dos botões, como sempre. Para o cliente na
  // estimativa primeiro, "Mandar para o cliente" e o bloco "Planta e 3D" vêm antes: a linha desce para junto do botão
  // de que ela fala (botoesDoResultado, antesDeCriar).
  const doCusto = r.soFaixa ? '' : html`${linhaDoCusto}
    ${semSaldo ? html`<p class="calc-custo-falta" data-calc-sem-saldo>${semSaldo}</p>` : ''}
    ${comLazer ? html`<label class="campo campo-marca calc-criar-lazer"><input type="checkbox" data-calc-criar-lazer${criarLazer ? html` checked` : ''}><span>${paraEstimativa ? T.marcaDoLazer : 'Criar também a área de lazer como outra obra na mesma casa'}</span></label>` : ''}`;
  const custoJuntoDoBotao = paraCliente && paraEstimativa && !r.soFaixa;
  // A pergunta foi da mão de obra ("quanto cobrar de mão de obra num banheiro de 4 m²"): a resposta em destaque é a
  // faixa da mão de obra; a obra toda, com o material, fica embaixo (reconferência do I-4: a faixa da obra inteira não
  // responde a pergunta de uma parte; achado da conferência da junção A2, 07/12/2026: nada de beco sem saída).
  const soMaoDeObra = Boolean(extra.maoDeObra && r.maoDeObra && !comTerreno);
  const faixaToda = soMaoDeObra
    ? html`${comDuvida(html`<p class="calc-faixa" data-calc-faixa data-calc-mao-de-obra><span class="calc-fica">Mão de obra: entre </span><strong class="v" data-calc-mao-minimo="${r.maoDeObra.minimo}">${dinheiro(r.maoDeObra.minimo)}</strong> e <strong class="v" data-calc-mao-maximo="${r.maoDeObra.maximo}">${dinheiro(r.maoDeObra.maximo)}</strong></p>`, 'resultado')}
      <p class="calc-parte" data-calc-com-material>Com o material: entre <strong data-calc-minimo="${r.faixa.minimo}">${dinheiro(r.faixa.minimo)}</strong> e <strong data-calc-maximo="${r.faixa.maximo}">${dinheiro(r.faixa.maximo)}</strong></p>`
    : html`${comDuvida(html`<p class="calc-faixa" data-calc-faixa><span class="calc-fica">${comTerreno ? 'Casa: entre ' : 'Fica entre '}</span><strong class="v" data-calc-minimo="${r.faixa.minimo}">${dinheiro(r.faixa.minimo)}</strong> e <strong class="v" data-calc-maximo="${r.faixa.maximo}">${dinheiro(r.faixa.maximo)}</strong></p>`, 'resultado')}
      ${r.porM2 && !r.soFaixa ? html`<p class="calc-por-m2" data-calc-por-m2>uns ${dinheiro(r.porM2)} por m²</p>` : ''}`;
  return html`<div class="calc-saida" data-calc-saida data-calc-conta-total="${r.total}"${r.soDaArea ? html` data-calc-so-da-area="${r.onde || ''}"` : ''}>
    ${faixaToda}
    ${linkDosTermos()}
    <p class="calc-area-usada" data-calc-area-usada>${linhaDaArea(r)}</p>
    ${r.soDaArea ? html`<p class="calc-linha forte" data-calc-texto-da-separacao>${r.texto}</p>` : ''}
    ${htmlDaSeparacaoNoResultado(extra.separacao)}
    ${htmlDoLazerNoResultado(plano, custo, r)}
    ${comTerreno ? htmlDoCroqui(plano) : ''}
    ${avisos.length ? html`<div class="calc-avisos" data-calc-avisos>${avisos.map((t) => html`<p class="calc-aviso">${t}</p>`)}</div>` : ''}
    <p class="calc-linha" data-calc-linha>${r.linha}</p>
    ${htmlDaOrigem(r, extra.mesDaLoja)}
    ${respondidas ? html`<p class="calc-linha" data-calc-com-escolhas>Com as suas respostas do "Detalhar a obra".</p>` : ''}
    ${paraCliente ? '' : plantaE3d}
    ${extra.comPerguntas && !r.soFaixa ? html`<div class="calc-detalhar" data-calc-detalhar>
      <p class="calc-linha">Quer o preço mais certo? Responda umas perguntas.</p>
      ${botao({ rotulo: paraEstimativa && paraCliente ? 'Detalhar a obra' : 'Detalhar minha obra', href: '#detalhar', icone: 'balaoPergunta', tipo: 'secundario', largo: true })}
    </div>` : ''}
    ${r.soFaixa ? html`<p class="calc-linha forte" data-calc-so-faixa>${TEXTO_SO_FAIXA}</p>` : ''}
    ${custoJuntoDoBotao ? '' : doCusto}
    ${botoesDoResultado(rotuloDeCriar, paraCliente, r.soFaixa === true, { paraEstimativa, plantaE3d: paraCliente ? plantaE3d : '', antesDeCriar: custoJuntoDoBotao ? doCusto : '' })}
  </div>`;
}

/**
 * De onde vem o preço, com o mês (docs/precos-oficiais.md), embaixo da faixa: com o estado do perfil, a referência
 * pública do estado (a frase de fraseDaReferencia, "…, SP, outubro de 2026. Não é cotação da sua loja. A conferir na
 * fonte oficial.") e o resto no preço de loja de exemplo, com o selo e "a conferir"; sem o estado, ou no padrão em que o
 * total segue o preço de loja, o preço de loja de exemplo com o mês, "a conferir na fonte oficial" (não tem valor
 * oficial). As outras frases ficam em "De onde vem o preço", fechado. O "Detalhar a obra" usa as mesmas frases, numa
 * linha corrida (htmlDaOrigemCurta; achado da conferência da etapa B).
 * @param {{referencia?: object|null}} r o resultado de calcularFaixa (ou de custoDoLazer)
 * @param {string|null} mesDaLoja o mês da tabela de loja ('2026-11'), quando a conta não traz
 */
export function htmlDaOrigem(r, mesDaLoja) {
  const o = partesDaOrigem(r, mesDaLoja);
  return html`<div class="calc-origem" data-calc-origem="${o.qual}" data-calc-uf="${o.uf}" data-calc-mes="${o.mes}">
    ${o.linhas.map((t) => html`<p class="calc-linha">${t}</p>`)}
    ${selo('exemplo', 'preço de exemplo')}
    ${o.mais.length ? html`<details class="calc-de-onde" data-calc-de-onde><summary>De onde vem o preço</summary>${o.mais.map((t) => html`<p class="calc-linha">${t}</p>`)}</details>` : ''}
  </div>`;
}

/**
 * As mesmas frases de htmlDaOrigem numa linha corrida, com o selo no fim (o "Detalhar a obra": em 360 × 640 a linha
 * em blocos empurrava a primeira opção para baixo da barra). Sem o "De onde vem o preço".
 * @param {{referencia?: object|null}} r
 * @param {string|null} mesDaLoja
 */
export function htmlDaOrigemCurta(r, mesDaLoja) {
  const o = partesDaOrigem(r, mesDaLoja);
  return html`<span class="calc-origem-curta" data-calc-origem="${o.qual}" data-calc-uf="${o.uf}" data-calc-mes="${o.mes}">${o.linhas.join(' ')} ${selo('exemplo', 'preço de exemplo')}</span>`;
}

/** As frases da origem do preço (htmlDaOrigem e htmlDaOrigemCurta). */
function partesDaOrigem(r, mesDaLoja) {
  const ref = r.referencia;
  const mesLoja = (ref && ref.mesDaLoja) || mesDaLoja;
  const daLoja = mesLoja ? `preço de loja de exemplo, ${mes(mesLoja)}` : 'preço de loja de exemplo';
  const usa = Boolean(ref && ref.noTotal && ref.etapas > 0);
  const [primeira, ...resto] = ref ? ref.frases : [];
  // Com o estado, "O resto" (as etapas sem referência) continua preço de loja de exemplo: com o selo e o "a conferir"
  // também (achado da conferência da etapa B: antes a linha do resto saía sem os dois).
  const linhas = usa
    ? [primeira, `O resto: ${daLoja}. Não tem valor oficial: a conferir na fonte oficial.`]
    : [`${daLoja.charAt(0).toUpperCase()}${daLoja.slice(1)}. Não tem valor oficial: a conferir na fonte oficial.`];
  return {
    linhas,
    mais: usa ? resto : (ref ? ref.frases : []),
    qual: usa ? 'estado' : 'loja',
    uf: ref ? ref.uf : '',
    mes: usa ? ref.mes : (mesLoja || ''),
  };
}

/**
 * O estado do perfil (perfil.ufDoPerfilAgora) e as tabelas de referência pública dele (precos.referenciasDaUF), para a
 * conta; null sem estado (a conta fica no preço de loja de exemplo, e a pergunta do estado aparece no primeiro preço).
 * @returns {Promise<{uf: string, tabelas: object[], dePara: object|null, atualizando: Promise<object>|null}|null>}
 */
export async function referenciaDoPerfil() {
  try {
    const uf = await perfil.ufDoPerfilAgora();
    if (!uf) return null;
    const refs = await precos.referenciasDaUF(uf);
    return refs && refs.uf ? { uf: refs.uf, tabelas: refs.tabelas, dePara: refs.dePara, atualizando: refs.atualizando } : null;
  } catch {
    return null;
  }
}

/**
 * As bases da conta da calculadora (o que calcularFaixa recebe): o modelo, as composições, o contexto de preço do
 * padrão (a tabela do mês), as referências de custo, o banco do "Detalhar a obra", o dia e, com o estado do perfil, o
 * preço de referência do estado (a mesma conta do orçamento da obra criada). Um lugar só: a calculadora e o
 * levantamento pela planta (js/telas/levantamento.js) fazem a mesma conta com as mesmas bases.
 * @param {object} entrada limparEntrada (o padrão escolhe o contexto)
 * @param {object|null} modelo
 * @returns {Promise<{daConta: object, mesDaTabela: string}>}
 */
export async function basesDaCalculadora(entrada, modelo) {
  const [composicoes, referencias, mesDaTabela, tabela, banco, refs] = await Promise.all([
    bases.composicoes(), bases.referencias().catch(() => null), precos.mesAtual(), precos.tabelaInteira(),
    bases.detalhesOuNada(), referenciaDoPerfil(),
  ]);
  const contexto = await bases.contextoDaObra({ padrao: limparEntrada(entrada).padrao, tabelaPrecos: { regiao: tabela.regiao, mes: mesDaTabela } });
  // As respostas do "Detalhar a obra" (entrada.detalhes) entram na conta pelo banco de perguntas.
  return {
    daConta: { modelo, composicoes, contexto, referencias, detalhes: banco, hoje: tempo.diaLocal(), agora: tempo.agora(), referencia: refs },
    mesDaTabela,
  };
}

/**
 * A conta da calculadora para uma entrada (limparEntrada), com o modelo do tipo: o mesmo calcularFaixa e as mesmas
 * bases do botão "Calcular". O levantamento pela planta usa esta: com as mesmas medidas, o mesmo preço.
 * @returns {Promise<object>} o resultado de calcularFaixa (com `modelo`)
 */
export async function precoDaCalculadora(entrada) {
  const limpa = limparEntrada(entrada);
  const modelo = await bases.modelo(limpa.tipo).catch(() => null);
  const { daConta } = await basesDaCalculadora(limpa, modelo);
  return { ...calcularFaixa(limpa, daConta), modelo };
}

/**
 * A pessoa disse que a conta é "Para um cliente" (pergunta 'para-quem' do perfil): "Mandar para o cliente" vira o
 * botão principal do resultado (seção 5.2 do desenho). Sem conta ou sem resposta: false.
 */
export async function contaParaCliente() {
  try {
    const p = await perfil.lerPerfil();
    const r = p && p.perguntas ? p.perguntas['para-quem'] : null;
    return Boolean(r && r.resposta === 'cliente');
  } catch {
    return false;
  }
}

/**
 * O que a estimativa deste tipo de obra abre além do preço: a planta de cômodos (casa, sobrado, chalé, ampliação,
 * garagem, área gourmet, galpão) e o 3D (os tipos com modelo, com o 3D ligado nesta instalação).
 * @param {object|null} modelo
 * @returns {{planta: boolean, tresD: boolean}}
 */
export function plantaE3dDoTipo(modelo) {
  const tipo = modelo && typeof modelo.tipo === 'string' ? modelo.tipo : '';
  return { planta: plantaSeAplica(tipo).aplica === true, tresD: parteLigada('planta3d') && temReceita(tipo) };
}

/**
 * Os botões do resultado: com a conta "Para um cliente", mandar vem primeiro, criar vira secundário e "Limpar" vira
 * "Novo orçamento" (o prestador de serviço começa o orçamento do próximo cliente do zero; pedido do dono, 17/12/2026).
 * Estimativa primeiro (o.paraEstimativa): embaixo do botão de criar ("Ver a estimativa completa"), a linha que diz o
 * que ela traz; para o cliente, o bloco "Planta e 3D" (o.plantaE3d) entra depois de "Mandar para o cliente".
 * @param {{paraEstimativa?: boolean, plantaE3d?: import('../../ui.js').Trecho|string}} [o]
 */
function botoesDoResultado(rotuloDeCriar, paraCliente, soFaixa = false, o = {}) {
  const mandar = botao({ rotulo: paraCliente ? 'Mandar para o cliente' : 'Mandar no WhatsApp', acao: 'calc-whatsapp', icone: 'enviar', tipo: paraCliente || soFaixa ? 'primario' : 'secundario', largo: true });
  // Obra que pede projeto e cálculo de profissional (o prédio alto): só a faixa, sem criar a obra com a lista do app.
  if (soFaixa) {
    return html`<div class="calc-botoes" data-calc-so-faixa-botoes>
      ${mandar}
      ${botao({ rotulo: 'Limpar', acao: 'calc-limpar', icone: 'lixeira', tipo: 'texto', largo: true })}
    </div>`;
  }
  const paraEstimativa = o.paraEstimativa === true;
  const botaoDeCriar = botao({ rotulo: rotuloDeCriar, acao: 'calc-criar', icone: paraEstimativa ? 'calculadora' : 'pa', tipo: paraCliente ? 'secundario' : 'primario', largo: true });
  const criar = paraEstimativa
    ? html`${botaoDeCriar}<p class="calc-linha calc-o-que-tem" data-calc-o-que-tem>${TEXTOS_DA_ESTIMATIVA.oQueTem}</p>`
    : botaoDeCriar;
  return html`<div class="calc-botoes"${paraCliente ? html` data-calc-para-cliente` : ''}${paraEstimativa ? html` data-calc-para-estimativa` : ''}>
      ${paraCliente ? mandar : criar}
      ${paraCliente && paraEstimativa ? (o.plantaE3d || '') : ''}
      ${paraCliente && paraEstimativa && o.antesDeCriar ? html`<div class="calc-antes-de-criar" data-calc-antes-de-criar>${o.antesDeCriar}</div>` : ''}
      ${paraCliente ? criar : mandar}
      ${paraCliente
    ? botao({ rotulo: 'Novo orçamento', acao: 'calc-limpar', icone: 'mais', tipo: 'texto', largo: true })
    : botao({ rotulo: 'Limpar', acao: 'calc-limpar', icone: 'lixeira', tipo: 'texto', largo: true })}
    </div>`;
}

/** Lê o formulário para a entrada (o que a pessoa digitou fica como texto; a conta lê depois). */
function lerDaTela(raiz, entrada) {
  const nova = { ...entrada, valores: { ...entrada.valores } };
  for (const el of raiz.querySelectorAll('[data-calc-valor]')) nova.valores[el.dataset.calcValor] = el.value;
  for (const el of raiz.querySelectorAll('[data-calc-conta]')) nova.valores[el.dataset.calcConta] = el.textContent.trim();
  const marca = raiz.querySelector('[data-calc-com-terreno]');
  if (marca) nova.comTerreno = marca.checked;
  const itens = [...raiz.querySelectorAll('[data-calc-lazer-item]')];
  if (itens.length) nova.lazer = { ...(entrada.lazer || {}), escolhidos: itens.filter((el) => el.checked).map((el) => el.dataset.calcLazerItem) };
  const criar = raiz.querySelector('[data-calc-criar-lazer]');
  if (criar) nova.lazer = { ...(nova.lazer || {}), criar: criar.checked };
  return limparEntrada(nova);
}

/**
 * Manda o resumo: o compartilhar do aparelho quando tem (a pessoa escolhe o WhatsApp); senão, ou quando ele falha, o
 * texto para copiar (js/compartilhar.js). O link do WhatsApp com número fica só em js/whatsapp.js: aqui não há número.
 * @param {string} textoDeQuemChama o texto da estimativa, uma frase por linha
 * @param {{titulo?: string}} [o] titulo: o título da folha de copiar (o nome do botão tocado); sem ele, "Mandar no
 *   WhatsApp", como antes
 */
export async function mandarResumo(textoDeQuemChama, o = {}) {
  // Estimativa primeiro: todo texto de estimativa que sai do app diz "para estudo" e "preço de exemplo", como a tela
  // (achado da conferência: a linha de referência da calculadora não dizia). Com a novidade desligada, o texto de antes.
  const texto = perfil.novidadeLigada('estimativaPrimeiro')
    ? comLinhaDeEstudo(textoDeQuemChama, { linhaDeAntes: LINHA_DA_ESTIMATIVA, exemplo: true })
    : textoDeQuemChama;
  // O título da folha de copiar é o nome do botão que a pessoa tocou ("Mandar para o cliente").
  const titulo = (o && typeof o.titulo === 'string' && o.titulo) || 'Mandar no WhatsApp';
  // A folha mostra o texto inteiro, sem rolar dentro da caixa.
  const linhasDaCaixa = o && o.titulo ? Math.min(12, Math.max(5, texto.split('\n').length + 3)) : undefined;
  // Estimativa primeiro: a caixa cresce até caber o texto todo, com qualquer título (a folha "Mandar no WhatsApp" de
  // quem faz a própria obra cortava a última linha).
  const inteiro = perfil.novidadeLigada('estimativaPrimeiro');
  const nav = globalThis.navigator;
  let podeCompartilhar = false;
  try {
    podeCompartilhar = Boolean(nav) && typeof nav.share === 'function' && (typeof nav.canShare !== 'function' || nav.canShare({ text: texto }));
  } catch {
    podeCompartilhar = false;
  }
  if (podeCompartilhar) {
    try {
      await nav.share({ text: texto });
      return 'compartilhado';
    } catch (erro) {
      if (erro && erro.name === 'AbortError') return 'cancelado';
      mostrarParaCopiar({ titulo, explica: 'Não deu para abrir o compartilhamento. Copie o texto e mande pelo WhatsApp.', texto, linhas: linhasDaCaixa, inteiro });
      return 'copiar';
    }
  }
  mostrarParaCopiar({ titulo, explica: 'Este aparelho não abre o compartilhamento por aqui. Copie o texto e mande pelo WhatsApp.', texto, linhas: linhasDaCaixa, inteiro });
  return 'copiar';
}

/**
 * Liga a calculadora: os toques, a área na hora, o resto do terreno, a conta, "Criar a obra", WhatsApp, "Limpar" e o
 * preenchimento pela barra de baixo.
 * @param {object} ctx contexto da tela inicial
 * @param {{modelos: object[], entrada: object, lazer?: object|null}} o
 */
export function ligarCalculadora(ctx, { modelos, entrada: inicial, lazer = null }) {
  const secao = ctx.raiz.querySelector('[data-calculadora]');
  if (!secao) return;
  let entrada = inicial;
  let terrenoAberto = false; // a pessoa tocou em "Tenho as medidas do terreno" (só nesta tela; não fica guardado)
  let resultado = null;
  let doLazer = null; // { plano, custo } da última conta
  let separacao = null; // separar() da última conta, no caminho "Só uma área" (o que já existe fica fora do orçamento)
  let duvida = null; // { texto, opcoes, reler }
  // A frase que veio da barra (e o que a IA leu dela): enquanto a pessoa não muda nada na calculadora, "Criar a obra"
  // leva a frase para a conferência, como antes ("Você escreveu", "Lido da sua frase").
  let daFrase = null; // { frase, entendido, respostas, entrada }
  const modeloAgora = () => modelos.find((m) => m.tipo === entrada.tipo) || null;
  const saida = () => secao.querySelector('[data-calc-resultado]');
  const limparSaida = () => {
    resultado = null;
    doLazer = null;
    separacao = null;
    saida().replaceChildren();
  };
  // A fila dos tipos corre de lado: o tipo escolhido fica à vista depois de redesenhar (sem mexer na rolagem da tela).
  // A sombra de cada borda da fila: só quando há tipo escondido daquele lado.
  const marcarBordas = () => {
    const fila = secao.querySelector('[data-calc-tipos]');
    const moldura = fila && fila.parentElement;
    if (!fila || !moldura || !moldura.hasAttribute('data-calc-tipos-moldura')) return;
    const resto = fila.scrollWidth - fila.clientWidth - fila.scrollLeft;
    moldura.toggleAttribute('data-mais-esquerda', fila.scrollLeft > 1);
    moldura.toggleAttribute('data-mais-direita', resto > 1);
  };
  const mostrarOTipo = () => {
    const fila = secao.querySelector('[data-calc-tipos]');
    const escolhido = fila && fila.querySelector('[aria-pressed="true"]');
    if (fila && escolhido) {
      const fim = escolhido.offsetLeft + escolhido.offsetWidth;
      if (escolhido.offsetLeft < fila.scrollLeft || fim > fila.scrollLeft + fila.clientWidth) fila.scrollLeft = Math.max(0, escolhido.offsetLeft - 16);
    }
    marcarBordas();
  };
  // A rolagem da fila não sobe (captura); a largura da janela muda a conta também.
  secao.addEventListener('scroll', (evento) => {
    if (evento.target instanceof Element && evento.target.hasAttribute('data-calc-tipos')) marcarBordas();
  }, { capture: true, passive: true });
  globalThis.addEventListener('resize', marcarBordas, { passive: true });
  ctx.aoSair(() => globalThis.removeEventListener('resize', marcarBordas));
  // A letra chega depois da tela: as pílulas mudam de largura.
  if (globalThis.document && document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (secao.isConnected) marcarBordas(); }).catch(() => {});
  const desenharMiolo = () => {
    const imovel = secao.querySelector('details[data-calc-bloco=imovel]');
    const imovelAberto = Boolean(imovel && imovel.open);
    secao.querySelector('[data-calc-miolo]').innerHTML = miolo(entrada, modelos, { terrenoAberto, lazer, imovelAberto }).toString();
    mostrarOTipo();
  };
  // O resto do terreno: aparece quando o terreno e a casa estão preenchidos (o cartão cresce aos poucos).
  let restoDesenhado = '';
  const desenharResto = (forcar = false) => {
    const caixa = secao.querySelector('[data-calc-lazer]');
    if (!caixa) return;
    const novo = htmlDoResto(planoNaTela(entrada, modeloAgora(), lazer), entrada, lazer).toString();
    if (!forcar && novo === restoDesenhado) return;
    restoDesenhado = novo;
    caixa.innerHTML = novo;
  };
  const desenharDuvida = () => {
    const caixa = secao.querySelector('[data-calc-duvida]');
    caixa.innerHTML = duvida ? html`<div class="calc-duvida" data-duvida-da-calculadora>
      <p class="forte" data-pergunta-da-duvida>${duvida.texto}</p>
      <p class="calc-linha">O terreno não entra na área construída.</p>
      <div class="calc-botoes">${duvida.opcoes.map((op) => botao({ rotulo: op.rotulo, acao: 'calc-duvida', tipo: 'secundario', largo: true, dados: { valor: op.valor } }))}</div>
    </div>`.toString() : '';
  };
  const mudou = () => {
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    const area = secao.querySelector('[data-calc-area]');
    if (area) area.textContent = textoDaArea(areaNaHora(entrada, modeloAgora()), formaDoModelo(modeloAgora()), modeloAgora());
    const doTerreno = secao.querySelector('[data-calc-area-terreno]');
    if (doTerreno) doTerreno.textContent = textoDoTerreno(entrada, modeloAgora());
    desenharResto();
    if (resultado) limparSaida();
  };
  /** Redesenha o miolo e o resto do terreno, e devolve o foco ao botão que a pessoa tocou. */
  const redesenhar = (seletorDoFoco) => {
    guardar(entrada);
    desenharMiolo();
    desenharResto(true);
    limparSaida();
    const foco = seletorDoFoco ? secao.querySelector(seletorDoFoco) : null;
    if (foco) foco.focus();
  };
  desenharResto(true);
  mostrarOTipo();
  secao.addEventListener('input', (evento) => {
    if (evento.target instanceof HTMLInputElement && evento.target.hasAttribute('data-calc-valor')) mudou();
  });
  secao.addEventListener('change', (evento) => {
    const el = evento.target;
    if (el instanceof HTMLSelectElement && el.hasAttribute('data-calc-subtipo')) {
      const lida = { ...lerDaTela(secao, entrada), soArea: false, extras: undefined, detalhes: undefined };
      // "Só uma área": a outra área continua no caminho (a casa que já existe fora da conta).
      entrada = entrada.soUmaArea === true ? entradaDoCaminho(lida, el.value) : limparEntrada({ ...lida, tipo: el.value });
      redesenhar('[data-calc-subtipo]');
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-com-terreno')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      desenharMiolo();
      const foco = el.checked ? secao.querySelector('[data-calc-terreno] input') : secao.querySelector('[data-calc-com-terreno]');
      if (foco) foco.focus();
      if (resultado) limparSaida();
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-lazer-item')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      // Com o resultado na tela, a conta se refaz sozinha (achado da conferência da junção A2, 07/12/2026).
      if (resultado) calcular(null, { rolar: false });
      return;
    }
    if (el instanceof HTMLInputElement && el.hasAttribute('data-calc-criar-lazer')) {
      entrada = lerDaTela(secao, entrada);
      guardar(entrada);
      // Só o texto do custo muda (uma obra ou duas): a conta é a mesma.
      if (resultado && resultado.ok) mostrarResultado(ultimaPermissao, true);
    }
  });

  let ultimaPermissao = null; // permissoes.contexto(null) da última conta
  let mesDaLoja = null; // o mês da tabela de preço de loja da última conta
  let comPerguntas = false; // o tipo da última conta tem perguntas no banco do "Detalhar a obra"
  let paraCliente = false; // a pessoa disse que a conta é "Para um cliente" (contaParaCliente)
  let paraEstimativa = false; // estimativa primeiro: o resultado leva à estimativa, não à obra (perfil.nasceComoEstimativa)
  // A conta se refaz sozinha a cada toque no lazer: dois toques seguidos fazem duas contas, e só a última aparece.
  let vezDaConta = 0;
  function mostrarResultado(foraDaObra, manterFoco = false) {
    const plano = doLazer ? { ...doLazer.plano, criar: Boolean(entrada.lazer && entrada.lazer.criar === true) } : null;
    const duas = foraDaObra ? tijolosDasDuasObras(foraDaObra) : null;
    const { criar, de } = nomeDaConstrucao(modeloAgora());
    const lido = daFrase && daFrase.lazerLido;
    const falouDeLazer = Boolean(lido && ((Array.isArray(lido.itens) && lido.itens.length) || lido.geral === true));
    const det = foraDaObra.detalhe('estimativa');
    const semConta = permissoes.linhaDosTijolosSemConta(foraDaObra);
    const plantaE3d = paraEstimativa ? plantaE3dDoTipo(modeloAgora()) : null;
    saida().innerHTML = (separacao && separacao.onde === 'lazer'
      ? htmlDoResultadoSoDoLazer(resultado, separacao, det, { mesDaLoja, semConta, paraCliente, paraEstimativa })
      : htmlDoResultado(resultado, det, { plano, custo: doLazer && doLazer.custo, duas, criar, de, comPerguntas, maoDeObra: entrada.maoDeObra === true, falouDeLazer, mesDaLoja, separacao, semConta, paraCliente, paraEstimativa, plantaE3d })).toString();
    if (manterFoco) {
      const marca = secao.querySelector('[data-calc-criar-lazer]');
      if (marca) marca.focus();
    }
  }

  /**
   * A conta (de graça: nada gravado nas obras, nenhum Tijolo do app sai).
   * @param {string|null} focoDepois o seletor que recebe o foco depois da conta
   * @param {{rolar?: boolean}} [o] rolar: false quando a conta se refaz sozinha (a tela não pula para o resultado)
   */
  async function calcular(focoDepois = null, { rolar = true } = {}) {
    const botaoDeCalcular = secao.querySelector('[data-acao=calc-calcular]');
    const pedido = secao.querySelector('[data-calc-falta-casa]');
    if (pedido) pedido.remove();
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    const modelo = modeloAgora();
    const vez = ++vezDaConta;
    if (botaoDeCalcular) botaoDeCalcular.disabled = true;
    try {
      const [doPreco, foraDaObra] = await Promise.all([basesDaCalculadora(entrada, modelo), permissoes.contexto(null)]);
      const [cliente, estimativa] = await Promise.all([contaParaCliente(), perfil.nasceComoEstimativa()]);
      if (vez !== vezDaConta) return;
      paraCliente = cliente;
      paraEstimativa = estimativa;
      const { daConta, mesDaTabela } = doPreco;
      const { composicoes, contexto, hoje, agora, referencia: refs } = daConta;
      mesDaLoja = contexto && typeof contexto.mes === 'string' ? contexto.mes : mesDaTabela;
      // "Só uma área": o que já existe fica fora do orçamento; só a área da obra entra na conta (orcamentoDaArea, com
      // as mesmas bases e o mesmo preço do estado).
      separacao = separacaoDe(entrada, modelo, lazer);
      resultado = separacao ? orcamentoDaArea(entrada, { ...daConta, modelos, lazer }) : calcularFaixa(entrada, daConta);
      if (refs && refs.atualizando) {
        // O servidor mandou um mês novo: a conta se refaz com ele (a tela não espera o servidor).
        refs.atualizando.then((a) => { if (a && a.ok && secao.isConnected && vez === vezDaConta) calcular(null, { rolar: false }); }).catch(() => {});
      }
      comPerguntas = Boolean(modelo && blocoDoTipo(daConta.detalhes, modelo.tipo));
      doLazer = null;
      if (separacao && separacao.onde === 'lazer') {
        // A área de lazer da casa que já existe: o X de cada item tira da conta, como no resto do terreno.
        if (resultado.ok) doLazer = { plano: separacao.plano, custo: resultado };
      } else if (resultado.ok && lazer && entrada.soUmaArea !== true) {
        const plano = planoDoLazer(entrada, modelo, lazer);
        if (plano.ok) {
          const custo = plano.modo !== 'nao' && plano.itens.length
            ? custoDoLazer(plano, { modelos, lazer, composicoes, contexto, hoje, agora, referencia: refs })
            : null;
          doLazer = { plano, custo };
        }
      }
      ultimaPermissao = foraDaObra;
      if (!secao.isConnected) return;
      mostrarResultado(foraDaObra);
      if (!resultado.ok) {
        const campo = (resultado.campos || [])[0];
        // Na área de lazer sem a medida: o cursor no terreno.
        const alvo = campo ? secao.querySelector(`[data-calc-valor="${campo}"]`) : (ehDaAreaDeLazer(entrada) ? secao.querySelector('[data-calc-bloco=terreno] input') : null);
        if (alvo) alvo.focus();
        return;
      }
      if (focoDepois) {
        const alvo = secao.querySelector(focoDepois);
        if (alvo) alvo.focus();
      }
      if (rolar) saida().scrollIntoView({ block: 'nearest' });
    } finally {
      if (botaoDeCalcular) botaoDeCalcular.disabled = false;
    }
  }

  /**
   * Guarda a conta como rascunho e abre a conferência (nova-obra). Nada é gravado nas obras e nada é gasto aqui.
   * @param {''|'planta'|'planta-3d'} destino para onde ir depois de montar a estimativa (estimativa primeiro): '' é a
   *   tela dela; o destino vale só para este rascunho (js/telas/inicio/pedido.js)
   */
  function irParaAConferencia(destino) {
    const modelo = modeloAgora();
    if (!modelo || !resultado || !resultado.ok) return;
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    const soDoLazer = Boolean(separacao && separacao.onde === 'lazer');
    const plano = doLazer && doLazer.plano ? { ...doLazer.plano, criar: soDoLazer || Boolean(entrada.lazer && entrada.lazer.criar === true) } : null;
    const doLazerNoRascunho = plano && doLazer.custo ? lazerParaORascunho(doLazer.custo, plano) : null;
    // O que já existe vai junto (obras.parametros.imovel): na área de lazer, só a obra dela nasce.
    const imovel = separacao ? imovelParaAObra(separacao, entrada) : null;
    const comLazer = { ...(doLazerNoRascunho ? { lazer: doLazerNoRascunho } : {}), ...(imovel ? { imovel } : {}) };
    // A frase da barra sem mudança nas medidas da casa: a conferência lê a frase (ou o que a IA leu dela), como antes.
    const semLazer = (e) => JSON.stringify({ ...limparEntrada(e), lazer: undefined });
    const mesmaDaFrase = daFrase && semLazer(entrada) === semLazer(daFrase.entrada);
    if (soDoLazer) {
      // A casa já existe: a conferência mostra só a área de lazer (a frase diz isso, sem a casa).
      const itens = doLazer.custo.itens.map((i) => linhaDoItem(i).toLocaleLowerCase('pt-BR')).join('; ');
      obras.guardarRascunho({ frase: `Área de lazer na casa que já existe: ${itens}.`, ...comLazer });
    } else if (mesmaDaFrase) {
      obras.guardarRascunho({ frase: daFrase.frase, respostas: daFrase.respostas, ...(daFrase.entendido ? { origem: 'ia', entendido: daFrase.entendido } : {}), ...comLazer });
    } else {
      obras.guardarRascunho({ frase: fraseDaCalculadora(entrada, modelo), origem: 'calculadora', entendido: entendidoDaCalculadora(entrada, modelo), detalhes: entrada.detalhes, ...comLazer });
    }
    const guardado = obras.rascunho();
    guardarDestinoDaEstimativa(destino, guardado ? guardado.frase : '');
    ctx.ir('nova-obra');
  }

  const passo = (el, quanto) => {
    const campo = el.dataset.campo;
    const def = (modeloAgora()?.campos || []).find((c) => c.campo === campo) || DO_IMOVEL.get(campo);
    const caixa = secao.querySelector(`[data-calc-conta="${campo}"]`);
    if (!def || !caixa) return;
    const atual = Number(caixa.textContent) || 0;
    const novo = Math.min(def.maximo, Math.max(def.minimo, atual + quanto));
    caixa.textContent = String(novo);
    const pai = caixa.closest('[data-calc-contador]');
    pai.querySelector('[data-acao=calc-menos]').disabled = novo <= def.minimo;
    pai.querySelector('[data-acao=calc-mais]').disabled = novo >= def.maximo;
    mudou();
  };

  ctx.acoes({
    // Enter num campo: o mesmo que tocar em "Calcular".
    'calc-enviar': (form) => {
      const calcular = form.querySelector('[data-acao=calc-calcular]');
      if (calcular && !calcular.disabled) calcular.click();
    },
    'calc-tipo': (el) => {
      const atalho = atalhosDeTipo(modelos).find((a) => a.chave === el.dataset.chave);
      if (!atalho) return;
      const tipo = atalho.tipos.some((t) => t.tipo === entrada.tipo) ? entrada.tipo : atalho.tipos[0].tipo;
      const lida = lerDaTela(secao, entrada);
      // Saiu do caminho "Só uma área": a conta de sempre (a casa volta a entrar; a área de lazer volta a ser sob pedido).
      const foraDoCaminho = lida.soUmaArea === true ? { soUmaArea: undefined, casaExiste: undefined, imovelSoArea: undefined, lazer: undefined } : {};
      // Outro tipo, outra conta: a pergunta da mão de obra era do tipo de antes.
      entrada = limparEntrada({ ...lida, ...foraDoCaminho, tipo, soArea: false, extras: tipo === lida.tipo ? lida.extras : undefined, detalhes: tipo === lida.tipo ? lida.detalhes : undefined, maoDeObra: tipo === lida.tipo && lida.maoDeObra === true });
      duvida = null;
      desenharDuvida();
      redesenhar(`[data-acao=calc-tipo][data-chave="${atalho.chave}"]`);
    },
    'calc-so-area': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), soArea: !entrada.soArea });
      redesenhar('[data-acao=calc-so-area]');
    },
    // "Só uma área": a casa que já existe fica fora da conta; começa na área de lazer (ou fica na área de agora).
    'calc-so-uma-area': () => {
      if (!lazer) return;
      const lida = lerDaTela(secao, entrada);
      const doCaminho = tiposDoCaminho(modelos, lazer);
      const tipo = lida.soUmaArea === true && doCaminho.some((t) => t.tipo === lida.tipo) ? lida.tipo : AREA_DE_LAZER_DO_CAMINHO;
      entrada = entradaDoCaminho({ ...lida, extras: undefined, detalhes: undefined, maoDeObra: undefined }, tipo);
      duvida = null;
      daFrase = null;
      desenharDuvida();
      redesenhar('[data-acao=calc-so-uma-area]');
    },
    'calc-imovel-so-area': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), imovelSoArea: !entrada.imovelSoArea });
      redesenhar('[data-acao=calc-imovel-so-area]');
    },
    'calc-fundo': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), fundoDiferente: !entrada.fundoDiferente });
      redesenhar(entrada.fundoDiferente ? '[data-calc-valor="terrenoFundo"]' : '[data-acao=calc-fundo]');
    },
    // "Tenho as medidas do terreno": abre o bloco do terreno e põe o cursor na frente.
    'calc-terreno-abrir': () => {
      terrenoAberto = true;
      entrada = lerDaTela(secao, entrada);
      redesenhar('[data-calc-bloco=terreno] input');
    },
    // "Essas medidas são da casa?" → "Sim": as medidas do terreno passam para a casa, e a conta sai.
    'calc-terreno-para-casa': () => {
      const forma = formaDoModelo(modeloAgora());
      if (!forma || !forma.casa) return;
      const lida = lerDaTela(secao, entrada);
      const valores = { ...lida.valores, [forma.lados.largura]: lida.valores[forma.terreno.largura], [forma.lados.comprimento]: lida.valores[forma.terreno.comprimento] };
      delete valores[forma.terreno.largura];
      delete valores[forma.terreno.comprimento];
      terrenoAberto = false;
      entrada = limparEntrada({ ...lida, soArea: false, valores });
      redesenhar(null);
      calcular('[data-calc-faixa]');
    },
    'calc-terreno-so-area': () => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), terrenoSoArea: !entrada.terrenoSoArea });
      redesenhar('[data-acao=calc-terreno-so-area]');
    },
    'calc-menos': (el) => passo(el, -1),
    'calc-mais': (el) => passo(el, 1),
    'calc-padrao': (el) => {
      entrada = limparEntrada({ ...lerDaTela(secao, entrada), padrao: el.dataset.valor });
      for (const b of secao.querySelectorAll('[data-acao=calc-padrao]')) b.setAttribute('aria-pressed', b.dataset.valor === entrada.padrao ? 'true' : 'false');
      guardar(entrada);
      desenharResto();
      if (resultado) limparSaida();
    },
    // "Não construir agora", "Sugerir pelo padrão" ou "Escolher eu mesmo" (este já vem com a sugestão marcada).
    'calc-lazer-modo': (el) => {
      const modo = el.dataset.modo;
      const lida = lerDaTela(secao, entrada);
      const plano = lazer ? planoDoLazer(lida, modeloAgora(), lazer) : null;
      if (!plano || !plano.ok) return;
      const antes = lida.lazer || {};
      const novo = { ...antes, modo };
      if (modo === 'escolher' && !Array.isArray(antes.escolhidos)) novo.escolhidos = plano.sugeridos;
      entrada = limparEntrada({ ...lida, lazer: novo });
      guardar(entrada);
      desenharResto(true);
      const seletor = `[data-acao=calc-lazer-modo][data-modo="${modo}"]`;
      const foco = secao.querySelector(seletor);
      if (foco) foco.focus();
      // "Sugerir pelo padrão" e "Escolher eu mesmo" com o resultado na tela: a conta se refaz sozinha, sem apagar o
      // resultado (achado da conferência da junção A2, 07/12/2026).
      if (resultado) return calcular(seletor, { rolar: false });
      return undefined;
    },
    // O X de um item no resultado: sai da conta (na sugestão, os outros ficam do mesmo tamanho) e o total refaz.
    'calc-tirar': (el) => {
      const chave = el.dataset.chave;
      if (!doLazer || !doLazer.plano) return;
      const lida = lerDaTela(secao, entrada);
      const antes = lida.lazer || {};
      const novo = doLazer.plano.modo === 'escolher'
        ? { ...antes, modo: 'escolher', escolhidos: (antes.escolhidos || doLazer.plano.escolhidos).filter((c) => c !== chave) }
        : { ...antes, modo: doLazer.plano.modo, tirados: [...new Set([...(antes.tirados || []), chave])] };
      entrada = limparEntrada({ ...lida, lazer: novo });
      guardar(entrada);
      desenharResto(true);
      calcular('[data-calc-lazer-faixa], [data-calc-sem-lazer]');
    },
    'calc-duvida': async (el) => {
      if (!duvida || typeof duvida.reler !== 'function') return;
      const valor = el.dataset.valor;
      if (valor !== 'terreno' && valor !== 'construcao') return;
      const leitura = await duvida.reler({ terrenoOuConstrucao: valor });
      const frase = daFrase ? { ...daFrase, respostas: { ...daFrase.respostas, terrenoOuConstrucao: valor } } : null;
      preencher(leitura, duvida.reler, frase, daFrase ? daFrase.lazerLido : null, entrada.maoDeObra === true);
    },
    'calc-calcular': () => calcular(),
    // "Criar a obra" (ou "Ver a estimativa completa"): a conferência, e depois a obra (ou a tela Estimativa).
    'calc-criar': () => irParaAConferencia(''),
    // "Ver a planta e o 3D" (estimativa primeiro): o mesmo caminho, e, montada a estimativa, a planta (ou o 3D) dela.
    'calc-ver-planta': () => {
      const o = paraEstimativa ? plantaE3dDoTipo(modeloAgora()) : null;
      let destino = '';
      if (o && o.planta) destino = 'planta';
      else if (o && o.tresD) destino = 'planta-3d';
      irParaAConferencia(destino);
    },
    'calc-whatsapp': async () => {
      if (!resultado || !resultado.ok) return;
      // Estimativa primeiro, "Pra um cliente": a folha de copiar leva o nome do botão ("Mandar para o cliente").
      const daFolha = paraEstimativa && paraCliente ? { titulo: 'Mandar para o cliente' } : {};
      if (separacao) {
        await mandarResumo(resumoDaSeparacao(resultado, separacao, NOME), daFolha);
        return;
      }
      const custo = doLazer && doLazer.plano && doLazer.plano.modo !== 'nao' ? doLazer.custo : null;
      await mandarResumo(custo && custo.ok ? resumoComLazer(resultado, custo, NOME) : resumoParaMandar(resultado, NOME), daFolha);
    },
    'calc-limpar': () => {
      // "Só uma área": continua no caminho, na mesma área.
      entrada = entrada.soUmaArea === true ? entradaDoCaminho({ padrao: entrada.padrao }, entrada.tipo) : limparEntrada({ tipo: entrada.tipo });
      terrenoAberto = false;
      duvida = null;
      daFrase = null;
      desenharDuvida();
      redesenhar(null);
    },
  });

  /** O que a frase disse do resto do terreno: as regras do app e, quando veio, o que a IA leu (conferido). */
  function lazerDaFrase(frase, entendido) {
    if (!lazer || typeof frase !== 'string') return null;
    const lido = lerLazerDaFrase(frase, lazer);
    const daIA = entendido ? conferirLazerDaIA(entendido.lazer, frase, lazer) : null;
    if (daIA) {
      lido.itens = [...new Set([...lido.itens, ...daIA.itens])];
      lido.nada = lido.nada || (daIA.nada && !lido.itens.length);
    }
    // "quanto custa a área de lazer": sem os itens, a sugestão do padrão (junção A1, 07/12/2026).
    if (!lido.itens.length && !lido.nada && falaDaAreaDeLazer(frase)) lido.geral = true;
    return lido;
  }

  /**
   * Preenche com a leitura da barra e já faz a conta (de graça); com a dúvida "terreno ou construção?", a conta espera a
   * resposta. Sem tipo de obra, mas com a área de lazer ("quero um jardim e uma ducha"), marca os itens em "Escolher eu
   * mesmo" na casa de agora. Devolve false quando a leitura não serve (a barra pergunta).
   */
  /**
   * A frase pede só uma área da casa que já existe ("quero fazer a área aqui de casa", "só a área de lazer", "lazer 6
   * por 8 no fundo de casa"): a calculadora entra no caminho "Só uma área", com a medida da frase na área (o terreno
   * da área de lazer) e a casa que já existe fora da conta. Com a medida, a conta já sai; sem ela, o cursor vai para o
   * primeiro campo vazio.
   */
  function preencherSoUmaArea(leitura, frase, lazerLido) {
    const texto = frase && typeof frase.frase === 'string' ? frase.frase : '';
    if (!lazer) return false;
    const doCaminho = tiposDoCaminho(modelos, lazer);
    // "A casa já existe, quero fazer o muro": a leitura acha a casa (vem primeiro); a frase é lida de novo como a área
    // que ela pede (as medidas que a frase disse, lidas como desse tipo).
    const tipoDaFrase = tipoDaAreaNaFrase(texto, modelos, doCaminho.map((t) => t.tipo));
    if (!falaDeSoUmaArea(texto) && !(tipoDaFrase && falaDaCasaQueExiste(texto))) return false;
    const achouACasa = !leitura || !leitura.modelo || Boolean(formaDoModelo(leitura.modelo)?.moradia);
    if (tipoDaFrase && achouACasa) {
      obras.lerFrase(texto, tipoDaFrase)
        .then((outra) => aplicarSoUmaArea(outra, texto, lazerLido, doCaminho))
        .catch(() => aplicarSoUmaArea(null, texto, lazerLido, doCaminho));
      return true;
    }
    return aplicarSoUmaArea(leitura, texto, lazerLido, doCaminho);
  }

  function aplicarSoUmaArea(leitura, texto, lazerLido, doCaminho) {
    const lida = leitura && leitura.modelo ? entradaDaLeitura(leitura, entrada, lazerLido) : null;
    const nova = entradaDeSoUmaArea(lida, entrada, lazerLido, modelos, doCaminho.map((t) => t.tipo), {
      daAreaDeLazer: falaDaAreaDeLazer(texto), medida: medidaDaLeituraParaArea(leitura && leitura.lido),
    });
    if (!nova || !doCaminho.some((t) => t.tipo === nova.tipo)) return false;
    entrada = entradaDoCaminho(nova, nova.tipo);
    duvida = null;
    daFrase = null;
    desenharMiolo();
    desenharDuvida();
    desenharResto(true);
    limparSaida();
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    secao.scrollIntoView({ block: 'start' });
    const modelo = modeloAgora();
    const pronto = ehDaAreaDeLazer(entrada)
      ? planoDoLazer(entrada, modelo, lazer).ok
      : Object.values(entrada.valores).some((v) => String(v ?? '').trim() !== '');
    if (pronto) {
      calcular();
      return true;
    }
    const vazio = [...secao.querySelectorAll('[data-calc-miolo] [data-calc-valor]')].find((el) => !el.value.trim());
    if (vazio) vazio.focus();
    return true;
  }

  function preencher(leitura, reler, frase = null, lazerLido = null, maoDeObra = false) {
    if (!maoDeObra && preencherSoUmaArea(leitura, frase, lazerLido)) return true;
    let nova = leitura && leitura.modelo ? entradaDaLeitura(leitura, entrada, lazerLido) : null;
    // "quanto cobrar de mão de obra num banheiro de 4 m²": o resultado mostra a parte da mão de obra.
    if (nova && maoDeObra) nova = limparEntrada({ ...nova, maoDeObra: true });
    // "Só a casa, sem área de lazer" (sem medida): a casa fica como está e só o resto do terreno muda.
    if (falaSoDoLazer(nova, entrada, lazerLido)) nova = null;
    const soLazer = !nova;
    if (soLazer) nova = entradaDoLazerLido(entrada, lazerLido, modelos);
    if (!nova || !modelos.some((m) => m.tipo === nova.tipo)) return false;
    entrada = nova;
    const d = soLazer ? null : (leitura.duvidas || [])[0];
    duvida = d && Array.isArray(d.opcoes) ? { texto: String(d.texto || ''), opcoes: d.opcoes.map((o) => ({ valor: o.valor, rotulo: o.rotulo })), reler } : null;
    desenharMiolo();
    desenharDuvida();
    desenharResto(true);
    limparSaida();
    // O que está na tela agora (com os valores iniciais dos contadores) é "a frase como veio".
    entrada = lerDaTela(secao, entrada);
    guardar(entrada);
    daFrase = !soLazer && frase && typeof frase.frase === 'string' && frase.frase.trim()
      ? { frase: frase.frase, entendido: frase.entendido || null, respostas: frase.respostas || {}, entrada: limparEntrada(entrada), lazerLido }
      : null;
    secao.scrollIntoView({ block: 'start' });
    if (soLazer) {
      const plano = planoDoLazer(entrada, modeloAgora(), lazer);
      if (!plano.ok) {
        const falta = secao.querySelector('[data-calc-bloco] input');
        if (falta) falta.focus();
        return true;
      }
    }
    // Só o terreno (por exemplo, depois de "É o terreno"): em vez do erro, pede a medida da casa, com o cursor nela
    // (na área gourmet, na garagem... o nome do tipo, como em nomeDaConstrucao).
    const forma = formaDoModelo(modeloAgora());
    if (!duvida && forma && forma.casa && !areaNaHora(entrada, modeloAgora())) {
      secao.querySelector('[data-calc-duvida]').innerHTML = html`<p class="calc-linha forte" data-calc-falta-casa>Agora a medida ${nomeDaConstrucao(modeloAgora()).de}: largura e comprimento.</p>`.toString();
      const campo = secao.querySelector(`[data-calc-valor="${entrada.soArea ? forma.lados.area : forma.lados.largura}"]`);
      if (campo) campo.focus();
      return true;
    }
    // O que a frase pediu e não cabe neste tipo ("... com piscina e churrasqueira" na conta da piscina): a tela diz.
    const fora = soLazer || duvida ? [] : lazerForaDaConta(modeloAgora(), lazerLido, lazer);
    if (fora.length) {
      secao.querySelector('[data-calc-duvida]').innerHTML = html`<p class="calc-linha" data-calc-fora-da-conta>Fica fora desta conta: ${nomesEmFrase(fora)}.</p>`.toString();
    }
    if (!duvida) calcular();
    return true;
  }

  // De volta da conversa "Detalhar a obra" (com respostas): a faixa nova já aparece, sem tocar em "Calcular".
  if (entrada && entrada.detalhes) calcular();
  // De volta do assistente (o botão de dúvida, js/telas/duvida.js), com a conta na tela quando saiu: a conta volta
  // como estava, sem tocar em "Calcular" de novo (junção do MVP, etapa B).
  else if (contaNaDuvida && contaNaDuvida === sessao.contaAtivaId()) calcular(null, { rolar: false });
  contaNaDuvida = null;
  secao.addEventListener('click', (evento) => {
    const alvo = evento.target instanceof Element ? evento.target.closest('a[data-duvida]') : null;
    if (alvo) contaNaDuvida = resultado ? sessao.contaAtivaId() : null;
  });
  // De volta da tela de medir ("Usar na calculadora"): a medida já está no campo (entradaGuardada); o campo ganha o
  // foco e a tela diz onde ela entrou.
  const daFoto = medidaQueChegou;
  medidaQueChegou = null;
  if (daFoto && daFoto.conta === sessao.contaAtivaId() && daFoto.semCampo) {
    const outra = daFoto.tipo === 'area' ? 'o comprimento' : 'a área';
    aviso(`Esta medida (${daFoto.texto}) não tem campo em "${daFoto.nome}": escolha outro tipo de obra ou meça ${outra}.`, { tipo: 'info' });
  } else if (daFoto && daFoto.conta === sessao.contaAtivaId()) {
    const campo = secao.querySelector(`[data-calc-valor="${daFoto.campo}"]`);
    if (campo) {
      campo.setAttribute('data-calc-da-foto', '');
      campo.focus();
    }
    aviso(`A medida da foto entrou em "${daFoto.rotulo}": ${daFoto.texto}.`, { tipo: 'ok' });
  }

  secao.addEventListener(EVENTO_DE_PREENCHER, (evento) => {
    const d = evento.detail || {};
    const frase = typeof d.frase === 'string' ? { frase: d.frase, entendido: d.entendido || null, respostas: {} } : null;
    const lazerLido = lazerDaFrase(d.frase, d.entendido);
    if (preencher(d.leitura, d.reler, frase, lazerLido, d.maoDeObra === true)) evento.preventDefault();
  });
  // A pergunta do estado, respondida debaixo do resultado (js/telas/perguntas-nas-telas.js): a conta se refaz com o
  // preço de referência do estado, sem pular a tela.
  secao.addEventListener(EVENTO_DE_REFAZER, () => {
    if (resultado) calcular(null, { rolar: false });
  });
}
