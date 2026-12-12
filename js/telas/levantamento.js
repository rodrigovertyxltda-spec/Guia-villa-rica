// Levantamento pela planta (pedido do dono, 12/12/2026: "preciso fazer um levantamento anexando as plantas"):
// rota 'levantamento', aberta pelo botão "Anexar planta" da tela inicial (aba Planta), pela folha "Anexar" do clipe da
// barra e pela barra ("levantamento", "quantitativo pela planta").
// UMA conta só (pedido do dono, 12/12/2026: "com a planta saiu R$ 100 mil; a casa custou uns R$ 500 mil; digitando na
// calculadora sai certo"): o preço é o da calculadora, a casa inteira pelo modelo (casa térrea ou sobrado), com a área
// construída, os andares, os quartos e os banheiros que a planta mostra (calcularFaixa com as mesmas bases da
// calculadora: precoDaCalculadora). As medidas que a planta tira (piso, parede, reboco, azulejo, pintura, portas,
// janelas) não fazem outro preço: na obra, elas entram no lugar das da conta, item por item, pelo mesmo caminho do
// "Atualizar quantidades pela planta" (antes → depois, item confirmado não muda, diferença grande destacada). Cada
// planta nova muda só o que ela mediu: as plantas se somam.
// 1. Anexar: o seletor do aparelho sem filtro (o arquivo do WhatsApp chega com nome e tipo estranhos); o tipo sai do
//    conteúdo (tipoPeloConteudo) e, sem ele, do nome.
// 2. Ler: DXF e PDF vetorial no aparelho, sem IA; foto ou print pela IA quando o app está aberto no Claude.
// 3. Conferir: a casa (área construída, andares, quartos, banheiros, padrão) e a tabela dos cômodos. Sem cômodos
//    lidos (PDF sem "A=…m²", DWG, imagem sem IA, arquivo que não abre): a tela "Medidas da casa", só com a casa. Nunca
//    para num erro.
// 4. Resultado: "Preço estimado da casa" (a faixa da calculadora) e, embaixo, as medidas tiradas da planta.
// 5. "Criar obra com esta planta" (obras.criarObra: a mesma obra da calculadora, a mesma ação 'estimativa') e, com
//    medidas, as medidas da planta na obra nova; com obra aberta, a planta vai direto para as medidas na obra.
// Vários arquivos de uma vez (pedido do dono, 12/12/2026: "tudo no mesmo botão de anexar; o app guarda cada um
// separado; até 5 ou 6 anexos"): o seletor deixa escolher vários (até LIMITE_DE_ANEXOS; o resto fica de fora, com uma
// linha dizendo). Cada arquivo é lido sozinho e ganha um tipo (arquitetônico, estrutural, elétrico, hidráulico,
// memorial, outro), pelo nome e pelo texto; na dúvida, a tela "O que é cada arquivo?" pergunta antes. A primeira planta
// de arquitetura faz a casa (o preço); cada arquivo com leitura propõe as suas medidas (js/nucleo/leitura-de-anexos.js:
// medições e parâmetros, a mesma forma para todo tipo de projeto). Duas plantas que medem o mesmo item diferente: a
// tela mostra os dois números e a pessoa escolhe (nunca a média). Na obra, cada arquivo fica guardado à parte
// (obras.anexosDaPlanta), com o tipo e a data, e sai sozinho (o que ele mudou volta, onde ninguém mudou depois).
// Parâmetros (varanda, área gourmet, garagem e, de outros leitores, respostas do "Detalhar a obra"): antes → depois,
// a pessoa confirma, e a mesma conta da calculadora refaz o preço.
// O trabalho fica só nesta visita (memória da página); na obra, só os anexos e os ajustes de sempre.

import * as dados from '../dados.js';
import * as bases from '../bases.js';
import * as ia from '../servicos/ia.js';
import * as permissoes from '../permissoes.js';
import * as perfil from '../perfil.js';
import * as obras from '../obras.js';
import { lerDxf, LIMITE_DO_DXF } from '../nucleo/dxf-ler.js';
import { textoDoPdf, levantamentoDoTextoDoPdf, areaConstruidaDoTexto, andaresDoTexto, areaDoTerrenoDoTexto, LIMITE_DO_PDF } from '../nucleo/pdf-ler.js';
import {
  limparLevantamento, levantamentoVazio, levantamentoDoDxf, levantamentoDoPdf, contasDoLevantamento, medidasDoLevantamento,
  casaDoLevantamento, entradaDaCasa, tipoPeloConteudo, tipoDoProjeto, lerNumero, TEXTO_CONFIRA, LIMITES, LIMITES_DA_CASA, ORIGENS_DA_AREA,
  LIMITE_DE_ANEXOS, TIPOS_DE_PROJETO,
} from '../nucleo/levantamento.js';
import {
  TEXTO_SEM_LEITOR, temLeitura, leitorDoTipo, leituraLimpa, linhasParaATela, parametrosDaArquitetura, alvoDoParametro, linhaDoParametro, entradaComParametros,
} from '../nucleo/leitura-de-anexos.js';
import { SEM_ITEM_NO_MODELO } from '../nucleo/projeto-medicoes.js';
// Liga os leitores do estrutural, do elétrico, do hidráulico e do memorial ao registro (só o efeito do import).
import '../nucleo/leitores-de-projeto.js';
import { lerProjetoComIA } from '../servicos/ia-projetos.js';
import { LINHA_DA_ESTIMATIVA, PADROES_DA_CALCULADORA, parametrosDaCalculadora, fraseDaCalculadora } from '../nucleo/calculadora.js';
import { VERSAO_DOS_DETALHES } from '../nucleo/detalhes.js';
import { gruposDaProposta, juntarPropostas, diferencaGrande } from '../nucleo/planta-quantidades.js';
import { formatarQuantidade } from '../nucleo/dinheiro.js';
import { html, cru, botao, cartao, nota, aviso, confirmar, escolherArquivo, lista, linhaValor, etiqueta, selo, dinheiro, dataCurta } from '../ui.js';
import { precoDaCalculadora } from './inicio/calculadora.js';
import { obraAtual } from './inicio/obra-atual.js';
import { tipoDoArquivo } from './revisoes/acoes.js';
import {
  propostaDoLevantamento, propostaDasMedicoesNaObra, textoDaBase, blocoDoNaoMudou, origensDasQuantidades, nomeCurtoDaPlanta, PELA_FORMULA,
  anexosDaObra, guardarAnexos, aplicarDoAnexo, tirarAnexo,
} from './revisoes/quantidades.js';
import { textoMudo, rotaDaRevisao, medida } from './revisoes/comum.js';

export const ROTA_DO_LEVANTAMENTO = 'levantamento';
/**
 * O seletor do aparelho não filtra (pedido do dono: "não está aceitando arquivo nenhum"): o arquivo do WhatsApp chega
 * com nome e tipo estranhos e o filtro escondia. O tipo sai do conteúdo, na leitura.
 */
export const ACEITA_DO_LEVANTAMENTO = '';

const novo = () => ({
  passo: 'anexar', arquivos: [], excesso: 0, principal: -1, arquivo: null, qual: null, levantamento: null, avisos: [], tamanhos: null, lido: {},
  casa: null, sugerida: null, casaTela: null, naoLido: '', voltar: 'conferir', obraParaAtualizar: null, obraNova: false,
  // escolhas: grupo de parâmetro → índice da opção escolhida ('' = fica como está); guardados: os anexos gravados na
  // obra (na ordem dos arquivos); plano: o que a tela "na obra" mostrou (para aplicar o mesmo).
  escolhas: {}, guardados: null, guardadosDaObra: null, guardando: null, plano: null, gruposNaTela: [],
});
let trabalho = novo();

/** Só para os testes: esquece o trabalho desta visita. */
export function esquecerLevantamento() {
  trabalho = novo();
}

/**
 * Começa o levantamento com os arquivos escolhidos (da tela inicial ou da folha "Anexar" da barra): até
 * LIMITE_DE_ANEXOS; o resto fica de fora (a tela diz). A leitura acontece na tela. Devolve a rota para abrir.
 * @param {Blob[]} arquivos
 */
export function comecarComArquivos(arquivos) {
  trabalho = novo();
  const lista = (Array.isArray(arquivos) ? arquivos : []).filter((a) => a instanceof Blob);
  if (lista.length) {
    trabalho.arquivos = lista.slice(0, LIMITE_DE_ANEXOS).map((arquivo) => ({
      arquivo, nome: String(arquivo.name || 'planta').slice(0, 120), tipo: null, certo: false, leitura: null, outra: null,
    }));
    trabalho.excesso = Math.max(0, lista.length - LIMITE_DE_ANEXOS);
    trabalho.passo = 'ler';
  }
  return ROTA_DO_LEVANTAMENTO;
}

/** Um arquivo só (o caminho de antes). */
export function comecarComArquivo(arquivo) {
  return comecarComArquivos(arquivo ? [arquivo] : []);
}

/** Abre o seletor do aparelho (chame dentro do toque), com vários arquivos, e a tela do levantamento. */
export function anexarPlanta(ir) {
  return escolherArquivo({ aceita: ACEITA_DO_LEVANTAMENTO, varios: true }).then((arquivos) => {
    const lista = Array.isArray(arquivos) ? arquivos : arquivos ? [arquivos] : [];
    if (!lista.length) return null;
    ir(comecarComArquivos(lista));
    return lista;
  });
}

const NOMES_DA_ORIGEM = Object.freeze({
  dxf: 'Lido do DXF',
  pdf: 'Lido do PDF: o nome e a área de cada cômodo. Os lados saem da área (estimados).',
  ia: 'Lido pela IA na imagem da planta',
  manual: 'Escrito à mão',
});

// ───────────────────────── a leitura ─────────────────────────

/** Sem cômodos lidos: a tela "Medidas da casa", com o que deu para ler (a área escrita, os andares). */
function paraMedidas(texto) {
  trabalho.naoLido = texto;
  trabalho.levantamento = null;
  trabalho.casa = casaDoLevantamento({ ...trabalho.lido });
  trabalho.sugerida = { ...trabalho.casa };
  trabalho.casaTela = null;
  trabalho.voltar = 'medidas';
  trabalho.passo = 'medidas';
}

function paraConferir() {
  trabalho.casa = casaDoLevantamento({ levantamento: trabalho.levantamento, ...trabalho.lido });
  trabalho.sugerida = { ...trabalho.casa };
  trabalho.casaTela = null;
  trabalho.voltar = 'conferir';
  trabalho.passo = 'conferir';
}

const leituraVazia = (qual, naoLido) => ({ qual, levantamento: null, lido: {}, avisos: [], tamanhos: null, naoLido, imagem: false, linhas: null });

/** Lê UM arquivo (sem mexer no trabalho): o tipo pelo conteúdo, os cômodos (DXF, PDF) e o que dá para ler da casa. */
async function lerUm(arquivo) {
  const cabeca = new Uint8Array(await arquivo.slice(0, 65536).arrayBuffer());
  const qual = tipoPeloConteudo(cabeca, tipoDoArquivo(arquivo));
  if (qual === 'dwg') return leituraVazia(qual, 'O app não lê DWG. Para tirar as medidas cômodo por cômodo, salve a planta como DXF ou PDF e anexe de novo.');
  if (qual === 'dxf') {
    if (arquivo.size > LIMITE_DO_DXF) return leituraVazia(qual, 'O DXF passa de 5 MB e não foi lido.');
    const lido = lerDxf(await arquivo.text());
    if (!lido.ok) return leituraVazia(qual, 'O app não achou os cômodos neste DXF.');
    const lev = levantamentoDoDxf(lido);
    return {
      ...leituraVazia(qual, ''), levantamento: lev, tamanhos: lev.tamanhos, lido: { areaDoDesenho: lido.areaConstruida || null },
      avisos: [`Unidade do desenho: ${lido.unidade}.`, ...lido.avisos],
    };
  }
  if (qual === 'pdf') {
    if (arquivo.size > LIMITE_DO_PDF) return leituraVazia(qual, 'O PDF passa de 25 MB e não foi lido.');
    const texto = await textoDoPdf(new Uint8Array(await arquivo.arrayBuffer()));
    if (!texto.ok) return leituraVazia(qual, 'O app não conseguiu ler o texto deste PDF.');
    const area = areaConstruidaDoTexto(texto.linhas);
    const terreno = areaDoTerrenoDoTexto(texto.linhas);
    const lido = { areaEscrita: area ? area.valor : null, andares: andaresDoTexto(texto.linhas), areaDoTerreno: terreno ? terreno.valor : null };
    const comodos = levantamentoDoTextoDoPdf(texto.linhas);
    if (!comodos || !comodos.comodos.length) return { ...leituraVazia(qual, 'O app não achou os cômodos com a área escrita (A=…m²) neste PDF.'), lido, linhas: texto.linhas };
    const lev = levantamentoDoPdf(comodos);
    return {
      ...leituraVazia(qual, ''), levantamento: lev, tamanhos: lev.tamanhos, lido, linhas: texto.linhas,
      avisos: ['Sem as medidas das paredes no texto do PDF: parede e reboco saem dos cômodos (estimativa).'],
    };
  }
  if (qual === 'imagem') return { ...leituraVazia(qual, ''), imagem: true };
  return leituraVazia(qual, 'O app não reconheceu este arquivo como planta (DXF, PDF ou imagem).');
}

/** A leitura da planta principal vira o trabalho da tela (conferir, imagem ou medidas da casa). */
function usarLeitura(l) {
  trabalho.qual = l.qual;
  trabalho.avisos = [...l.avisos];
  trabalho.tamanhos = l.tamanhos;
  trabalho.lido = { ...l.lido };
  trabalho.levantamento = l.levantamento;
  if (l.imagem) trabalho.passo = 'imagem';
  else if (l.levantamento) paraConferir();
  else paraMedidas(l.naoLido);
}

/** Lê cada arquivo ainda não lido e dá o tipo de projeto de cada um. */
async function lerOsArquivos() {
  for (const a of trabalho.arquivos) {
    if (a.leitura) continue;
    try {
      a.leitura = await lerUm(a.arquivo);
    } catch (erro) {
      console.warn('A planta não abriu:', erro && erro.message ? erro.message : erro);
      a.leitura = leituraVazia(null, 'Não deu para abrir este arquivo.');
    }
    const t = tipoDoProjeto({ nome: a.nome, texto: a.leitura.linhas || '', comComodos: Boolean(a.leitura.levantamento) });
    a.tipo = t.tipo;
    a.certo = t.certo;
    a.leitura.linhas = null;
  }
}

/** Os arquivos dos outros tipos com leitor (estrutural, elétrico…): a leitura de cada um, na forma de sempre. */
async function lerOsOutros() {
  for (const a of trabalho.arquivos) {
    if (a.tipo === 'arquitetonico' || a.outra || !temLeitura(a.tipo)) continue;
    try {
      a.outra = leituraLimpa(await leitorDoTipo(a.tipo).ler(a.arquivo, { nome: a.nome }), a.tipo);
    } catch (erro) {
      console.warn('O projeto não foi lido:', erro && erro.message ? erro.message : erro);
      a.outra = leituraLimpa({ ok: false, naoLido: 'Não deu para ler este arquivo.' }, a.tipo);
    }
  }
}

/** Com os tipos conferidos: a primeira planta de arquitetura faz a casa; sem ela, as medidas da casa à mão. */
async function seguirComOsArquivos() {
  await lerOsOutros();
  const i = trabalho.arquivos.findIndex((a) => a.tipo === 'arquitetonico');
  trabalho.principal = i;
  trabalho.arquivo = i >= 0 ? trabalho.arquivos[i].arquivo : null;
  trabalho.escolhas = {};
  if (i >= 0) {
    usarLeitura(trabalho.arquivos[i].leitura);
    return;
  }
  trabalho.lido = {};
  trabalho.levantamento = null;
  const obra = await obraAbertaAgora();
  if (obra) {
    trabalho.obraParaAtualizar = obra;
    trabalho.obraNova = false;
    trabalho.passo = 'atualizar';
    return;
  }
  paraMedidas('Nenhum destes arquivos é a planta de arquitetura. Escreva as medidas da casa: os arquivos ficam guardados na obra.');
}

async function iaDisponivel() {
  try {
    const e = await ia.estado();
    return Boolean(e && e.ligada && e.imagens && !e.servidor);
  } catch {
    return false;
  }
}

// ───────────────────────── as partes da tela ─────────────────────────

function topo(sub, titulo = 'Levantamento pela planta') {
  return html`<header class="levantamento-topo"><h2>${titulo}</h2>${sub ? html`<p class="mudo">${sub}</p>` : ''}</header>`;
}

function nomeDoArquivo() {
  return trabalho.arquivo && trabalho.arquivo.name ? String(trabalho.arquivo.name).slice(0, 80) : '';
}

/** Os arquivos já guardados na obra aberta: o tipo, a data e "Tirar". */
function blocoDosAnexos(obra, anexos) {
  if (!obra || !anexos.length) return '';
  return html`<div data-anexos-da-obra="${anexos.length}">${cartao({
    titulo: `Arquivos da obra ${obra.nome || ''}`.trim(),
    conteudo: html`${lista(anexos.map((a) => ({
      titulo: nomeCurtoDaPlanta(a.nome),
      sub: `${TIPOS_DE_PROJETO[a.tipo] || 'Outro'} · ${dataCurta(a.em)}`,
      lado: html`<button class="botao botao-texto" type="button" data-acao="lev-tirar-anexo" data-anexo="${a.id}" aria-label="Tirar ${nomeCurtoDaPlanta(a.nome)}">Tirar</button>`,
      dados: { anexo: a.id, tipo: a.tipo },
    })))}
    ${textoMudo('Tirar um arquivo volta as medidas que ele pôs ao número de antes, onde ninguém mudou depois.')}`,
  })}</div>`;
}

async function telaAnexar(ctx) {
  const obra = await obraAbertaAgora();
  const anexos = obra ? anexosDaObra(obra) : [];
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="anexar">
    ${topo('Anexe a planta: o app lê as medidas e faz o preço da casa pela mesma conta da calculadora.')}
    <div class="acoes">
      ${botao({ rotulo: 'Anexar planta', acao: 'lev-anexar', icone: 'clipe', largo: true })}
      ${botao({ rotulo: 'Escrever as medidas da casa', acao: 'lev-so-casa', icone: 'lapis', tipo: 'secundario', largo: true })}
      ${botao({ rotulo: 'Escrever cômodo por cômodo', acao: 'lev-manual', icone: 'lapis', tipo: 'texto', largo: true })}
    </div>
    ${textoMudo(`Pode escolher até ${LIMITE_DE_ANEXOS} arquivos de uma vez: arquitetura, estrutural, elétrico, hidráulico, memorial. Cada um fica guardado à parte na obra.`)}
    ${textoMudo('DXF e PDF do programa de desenho são lidos aqui no aparelho. Foto ou print da planta: a IA lê quando o app está aberto no Claude. Outro arquivo: você escreve a área e os cômodos, e o arquivo fica junto.')}
    ${blocoDosAnexos(obra, anexos)}
  </div>`);
}

/** O que a leitura achou num arquivo, numa linha curta. */
function resumoDaLeitura(a) {
  const l = a.leitura || {};
  if (a.tipo !== 'arquitetonico') {
    if (!temLeitura(a.tipo)) return 'Fica guardado. A leitura deste tipo de projeto vem depois.';
    return 'O app lê as quantidades deste projeto depois de seguir.';
  }
  if (l.levantamento) return `${l.levantamento.comodos.length} ${l.levantamento.comodos.length === 1 ? 'cômodo lido' : 'cômodos lidos'}.`;
  if (l.imagem) return 'Imagem da planta.';
  return l.naoLido || 'Sem cômodos lidos.';
}

function telaTipos(ctx) {
  const n = trabalho.arquivos.length;
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="tipos" data-arquivos="${n}">
    ${topo(`${n} ${n === 1 ? 'arquivo' : 'arquivos'}`, 'O que é cada arquivo?')}
    ${trabalho.excesso ? html`<p class="levantamento-excesso" data-excesso="${trabalho.excesso}">Só os ${LIMITE_DE_ANEXOS} primeiros arquivos entram de uma vez. Anexe o resto depois.</p>` : ''}
    ${textoMudo('Confira o tipo de cada um. Cada arquivo fica guardado à parte; a planta de arquitetura faz o preço da casa.')}
    ${trabalho.arquivos.map((a, i) => html`<div class="levantamento-anexo" data-arquivo="${i}" data-tipo="${a.tipo}"${a.certo ? cru(' data-certo') : ''}>
      <p class="rotulo">${nomeCurtoDaPlanta(a.nome)}${a.certo ? '' : html` ${etiqueta('confira o tipo', 'alerta')}`}</p>
      <p class="mudo pequeno">${resumoDaLeitura(a)}</p>
      <div class="levantamento-chips" role="group" aria-label="Tipo de ${nomeCurtoDaPlanta(a.nome)}">
        ${Object.entries(TIPOS_DE_PROJETO).map(([tipo, rotulo]) => html`<button class="chip" type="button" data-acao="lev-tipo" data-i="${i}" data-tipo="${tipo}" aria-pressed="${a.tipo === tipo ? 'true' : 'false'}">${rotulo}</button>`)}
      </div>
    </div>`)}
    <div class="acoes">${botao({ rotulo: 'Seguir', acao: 'lev-seguir', icone: 'avancar', largo: true })}</div>
    ${botao({ rotulo: 'Começar de novo', acao: 'lev-de-novo', tipo: 'texto', icone: 'voltar' })}
  </div>`);
}

async function telaImagem(ctx) {
  const comIA = await iaDisponivel();
  if (!comIA) {
    paraMedidas('Ler a imagem da planta pede a IA, que só existe com o app aberto no Claude.');
    return telaMedidas(ctx);
  }
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="imagem">
    ${topo(nomeDoArquivo())}
    ${nota({ tipo: 'info', texto: 'A IA lê os cômodos e as medidas escritas na planta. Depois você confere tudo numa tabela.' })}
    <div class="acoes">
      ${botao({ rotulo: 'Ler a planta com IA', acao: 'lev-ler-ia', icone: 'olho', largo: true })}
      ${botao({ rotulo: 'Escrever as medidas da casa', acao: 'lev-so-casa', icone: 'lapis', tipo: 'secundario', largo: true })}
    </div>
    ${textoMudo('A leitura por IA usa Tijolos do app só quando a IA responde.')}
    ${botao({ rotulo: 'Anexar outro arquivo', acao: 'lev-anexar', icone: 'clipe', tipo: 'texto' })}
  </div>`);
  return undefined;
}

function textoDoNumero(valor, inteiro = false) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return String(valor ?? '');
  return inteiro ? String(Math.round(valor)) : valor.toFixed(2).replace('.', ',');
}

function entradaNumero(nome, valor, rotulo, classe = '') {
  // Medida em metros com 2 casas ("2,80"); quantidade (portas, janelas) sem casas.
  const inteiro = /levantamento-qtd/.test(classe);
  return html`<input class="entrada levantamento-numero ${classe}" type="text" inputmode="decimal" name="${nome}" value="${textoDoNumero(valor, inteiro)}" aria-label="${rotulo}" autocomplete="off" maxlength="8">`;
}

/** Os valores da casa como a tela mostra (o que a pessoa escreveu fica, ao pôr ou tirar cômodo). */
function casaParaATela() {
  const c = trabalho.casa || casaDoLevantamento({});
  const t = trabalho.casaTela;
  return {
    area: t ? t.area : textoDoNumero(c.area ?? ''),
    andares: t ? t.andares : String(c.andares),
    quartos: t ? t.quartos : String(c.quartos),
    banheiros: t ? t.banheiros : String(c.banheiros),
    padrao: t ? t.padrao : c.padrao,
  };
}

/** O bloco "A casa": o que a conta da calculadora usa. */
function blocoDaCasa() {
  const v = casaParaATela();
  const origem = trabalho.casa && trabalho.casa.area ? trabalho.casa.areaOrigem : null;
  const linha = (nome, rotulo, valor, classe) => html`<label class="levantamento-linha"><span>${rotulo}</span><input class="entrada levantamento-numero ${classe}" type="text" inputmode="decimal" name="${nome}" value="${valor}" autocomplete="off" maxlength="8"></label>`;
  return html`<fieldset class="levantamento-grupo" data-casa>
    <legend>A casa (para o preço)</legend>
    ${linha('area', 'Área construída (m²)', v.area, 'levantamento-area-casa')}
    <p class="mudo pequeno levantamento-dica" data-origem-da-area="${origem || 'vazia'}">${origem ? ORIGENS_DA_AREA[origem] : 'Todos os andares somados, com as paredes.'}</p>
    ${linha('andares', 'Andares', v.andares, 'levantamento-qtd')}
    ${linha('quartos', 'Quartos (com as suítes)', v.quartos, 'levantamento-qtd')}
    ${linha('banheiros', 'Banheiros', v.banheiros, 'levantamento-qtd')}
    <label class="levantamento-linha"><span>Padrão</span><select class="entrada levantamento-padrao" name="padrao">${PADROES_DA_CALCULADORA.map((p) => html`<option value="${p.valor}"${p.valor === v.padrao ? cru(' selected') : ''}>${p.rotulo}</option>`)}</select></label>
  </fieldset>`;
}

function telaMedidas(ctx) {
  const comArquivo = trabalho.arquivos.length > 0;
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="medidas">
    ${topo(nomeDoArquivo(), 'Medidas da casa')}
    ${trabalho.naoLido ? html`<div data-nao-lido>${nota({ tipo: 'info', texto: `${trabalho.naoLido}${/guardados na obra\.$/.test(trabalho.naoLido) ? '' : ` Escreva a área e os cômodos da casa${comArquivo ? ': o arquivo fica guardado na obra' : ''}.`}` })}</div>` : ''}
    <form class="pilha" data-acao="lev-medidas" novalidate data-form-medidas>
      ${blocoDaCasa()}
      ${botao({ rotulo: 'Ver o preço da casa', envia: true, icone: 'avancar', largo: true })}
    </form>
    ${botao({ rotulo: 'Escrever cômodo por cômodo', acao: 'lev-manual', icone: 'lapis', tipo: 'texto', largo: true })}
    ${botao({ rotulo: 'Anexar outro arquivo', acao: 'lev-anexar', icone: 'clipe', tipo: 'texto', largo: true })}
  </div>`);
}

function telaConferir(ctx) {
  const lev = trabalho.levantamento;
  const linhas = lev.comodos.map((c, i) => html`<tr data-comodo="${i}">
      <td><input class="entrada levantamento-nome" type="text" name="nome-${i}" value="${c.nome}" maxlength="${LIMITES.nome}" aria-label="Nome do cômodo ${i + 1}" autocomplete="off">${c.estimado ? html`<input type="hidden" name="estimado-${i}" value="sim">` : ''}</td>
      <td>${entradaNumero(`largura-${i}`, c.largura, `Largura do cômodo ${i + 1}, em metros`)}</td>
      <td>${entradaNumero(`comprimento-${i}`, c.comprimento, `Comprimento do cômodo ${i + 1}, em metros`)}</td>
      <td class="levantamento-area" data-area-do-comodo="${i}">${formatarQuantidade(c.largura * c.comprimento)}${c.estimado ? html`<span class="levantamento-estimado" title="lados estimados pela área">*</span>` : ''}</td>
      <td><button class="botao-icone levantamento-tirar" type="button" data-acao="lev-tirar" data-i="${i}" aria-label="Tirar o cômodo ${i + 1}">×</button></td>
    </tr>`);
  const tamanhos = (l) => (l || []).map((t) => (t.largura && t.altura ? `${t.quantidade} de ${formatarQuantidade(t.largura)} × ${formatarQuantidade(t.altura)}` : `${t.quantidade} sem medida`)).join('; ');
  const lidosNoPdf = trabalho.tamanhos
    ? [trabalho.tamanhos.portas.length ? `Portas lidas: ${tamanhos(trabalho.tamanhos.portas)}.` : '', trabalho.tamanhos.janelas.length ? `Janelas lidas: ${tamanhos(trabalho.tamanhos.janelas)}.` : '',
      trabalho.tamanhos.portas.length > 1 || trabalho.tamanhos.janelas.length > 1 ? 'Com tamanhos diferentes, a tabela usa a largura média (a mesma área de vão).' : ''].filter(Boolean)
    : [];
  const estimados = lev.comodos.some((c) => c.estimado);
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="conferir">
    ${topo(nomeDoArquivo() || NOMES_DA_ORIGEM.manual)}
    <div data-confira>${nota({ tipo: 'alerta', titulo: 'Confira as medidas antes de usar.', texto: 'A leitura da planta é uma estimativa. Corrija o que estiver diferente.' })}</div>
    <p class="mudo pequeno" data-origem-da-leitura="${lev.origem}">${NOMES_DA_ORIGEM[lev.origem] || ''}</p>
    ${trabalho.avisos.map((t) => textoMudo(t))}
    <form class="pilha" data-acao="lev-conferir" novalidate data-form-levantamento>
      ${blocoDaCasa()}
      <div class="levantamento-tabela-caixa">
        <table class="levantamento-tabela" data-tabela-de-comodos="${lev.comodos.length}">
          <thead><tr><th scope="col">Cômodo</th><th scope="col">Largura (m)</th><th scope="col">Compr. (m)</th><th scope="col">m²</th><th scope="col"><span class="so-leitor">Tirar</span></th></tr></thead>
          <tbody>${linhas.length ? linhas : html`<tr><td colspan="5" class="mudo">Nenhum cômodo ainda. Toque em "Pôr cômodo".</td></tr>`}</tbody>
        </table>
      </div>
      ${estimados ? textoMudo('* lados estimados pela área (proporção de referência da casa). Ponha os lados de verdade quando souber.') : ''}
      ${botao({ rotulo: 'Pôr cômodo', acao: 'lev-mais', icone: 'mais', tipo: 'secundario' })}
      <fieldset class="levantamento-grupo">
        <legend>Altura e aberturas</legend>
        <p class="mudo pequeno levantamento-dica">Portas e janelas: quantas, largura × altura em metros.</p>
        <label class="levantamento-linha"><span>Pé-direito (m)</span>${entradaNumero('peDireito', lev.peDireito, 'Pé-direito em metros')}</label>
        <div class="levantamento-linha" role="group" aria-label="Portas"><span>Portas</span>
          ${entradaNumero('portas', lev.portas.quantidade, 'Quantas portas', 'levantamento-qtd')}
          ${entradaNumero('portaLargura', lev.portas.largura, 'Largura da porta em metros')}<span aria-hidden="true">×</span>${entradaNumero('portaAltura', lev.portas.altura, 'Altura da porta em metros')}
        </div>
        <div class="levantamento-linha" role="group" aria-label="Janelas"><span>Janelas</span>
          ${entradaNumero('janelas', lev.janelas.quantidade, 'Quantas janelas', 'levantamento-qtd')}
          ${entradaNumero('janelaLargura', lev.janelas.largura, 'Largura da janela em metros')}<span aria-hidden="true">×</span>${entradaNumero('janelaAltura', lev.janelas.altura, 'Altura da janela em metros')}
        </div>
        ${lidosNoPdf.map((t) => textoMudo(t))}
        ${lev.paredesLinhasMetros ? textoMudo(`Linhas de parede no desenho: ${formatarQuantidade(lev.paredesLinhasMetros)} m.`) : ''}
      </fieldset>
      ${botao({ rotulo: 'Seguir', envia: true, icone: 'avancar', largo: true })}
    </form>
    ${botao({ rotulo: 'Começar de novo', acao: 'lev-de-novo', tipo: 'texto', icone: 'voltar' })}
  </div>`);
}

/** O que está escrito na casa agora (texto como a pessoa escreveu). */
function casaDosValores(v) {
  const antes = casaParaATela();
  return {
    area: v.area ?? antes.area,
    andares: v.andares ?? antes.andares,
    quartos: v.quartos ?? antes.quartos,
    banheiros: v.banheiros ?? antes.banheiros,
    padrao: v.padrao ?? antes.padrao,
  };
}

/** O que está escrito na tabela agora (para não perder ao pôr ou tirar um cômodo). */
function lerTabela(raiz) {
  const form = raiz.querySelector('[data-form-levantamento]');
  if (!form) return trabalho.levantamento;
  const v = Object.fromEntries(new FormData(form).entries());
  trabalho.casaTela = casaDosValores(v);
  return levantamentoDosValores(v);
}

function levantamentoDosValores(v) {
  const lev = trabalho.levantamento;
  const comodos = lev.comodos.map((c, i) => ({
    nome: v[`nome-${i}`] ?? c.nome,
    largura: v[`largura-${i}`] ?? c.largura,
    comprimento: v[`comprimento-${i}`] ?? c.comprimento,
    estimado: v[`estimado-${i}`] === 'sim',
  }));
  return {
    ...lev,
    comodos,
    peDireito: v.peDireito ?? lev.peDireito,
    portas: { quantidade: v.portas ?? lev.portas.quantidade, largura: v.portaLargura ?? lev.portas.largura, altura: v.portaAltura ?? lev.portas.altura },
    janelas: { quantidade: v.janelas ?? lev.janelas.quantidade, largura: v.janelaLargura ?? lev.janelas.largura, altura: v.janelaAltura ?? lev.janelas.altura },
  };
}

/** O que a tabela tem, para mostrar de novo: números como a pessoa escreveu (ou o que estava). */
function paraMostrar(bruto) {
  const n = (x, padrao) => {
    if (typeof x === 'number') return x;
    const t = String(x ?? '').trim().replace(',', '.');
    return t && Number.isFinite(Number(t)) ? Number(t) : padrao;
  };
  return {
    ...bruto,
    comodos: bruto.comodos.map((c) => ({ nome: String(c.nome ?? ''), largura: n(c.largura, ''), comprimento: n(c.comprimento, ''), ...(c.estimado ? { estimado: true } : {}) })),
    peDireito: n(bruto.peDireito, LIMITES.peDireito.padrao),
    portas: { quantidade: n(bruto.portas.quantidade, 0), largura: n(bruto.portas.largura, ''), altura: n(bruto.portas.altura, '') },
    janelas: { quantidade: n(bruto.janelas.quantidade, 0), largura: n(bruto.janelas.largura, ''), altura: n(bruto.janelas.altura, '') },
  };
}

/**
 * A casa conferida: o campo que a pessoa não mexeu segue a leitura de agora (os cômodos podem ter mudado na tabela);
 * o que ela escreveu vale. null (com o aviso) quando a área não serve.
 */
function casaConferida(texto, levantamento) {
  const antes = trabalho.sugerida || casaDoLevantamento({});
  const agora = casaDoLevantamento({ levantamento, ...trabalho.lido });
  const mexeu = (campo, inteiro) => String(texto[campo] ?? '').trim() !== textoDoNumero(antes[campo] ?? '', inteiro);
  const area = mexeu('area', false) ? lerNumero(texto.area) : agora.area;
  if (area === null || area < LIMITES_DA_CASA.area.minimo || area > LIMITES_DA_CASA.area.maximo) {
    aviso(`Confira a área construída: de ${LIMITES_DA_CASA.area.minimo} a ${formatarQuantidade(LIMITES_DA_CASA.area.maximo)} m², só com números (ex.: 120,5).`, { tipo: 'erro' });
    return null;
  }
  const inteiro = (campo) => {
    if (!mexeu(campo, true)) return agora[campo];
    const n = lerNumero(texto[campo]);
    const f = LIMITES_DA_CASA[campo];
    return n === null ? agora[campo] : Math.min(f.maximo, Math.max(f.minimo, Math.round(n)));
  };
  return {
    area,
    areaOrigem: mexeu('area', false) ? 'pessoa' : agora.areaOrigem,
    andares: inteiro('andares'),
    quartos: inteiro('quartos'),
    banheiros: inteiro('banheiros'),
    padrao: PADROES_DA_CALCULADORA.some((p) => p.valor === texto.padrao) ? texto.padrao : 'medio',
    contagem: agora.contagem,
  };
}

// ───────────────────────── os parâmetros (o que muda a conta) ─────────────────────────

function origemDoArquivo(i) {
  const a = trabalho.arquivos[i];
  if (!a) return i === -2 ? 'escrita à mão' : 'pelos cômodos';
  const nome = nomeCurtoDaPlanta(a.nome);
  return a.tipo === 'arquitetonico' ? `pela planta ${nome}` : `pelo projeto ${String(TIPOS_DE_PROJETO[a.tipo] || '').toLocaleLowerCase('pt-BR')} ${nome}`;
}

/** Os campos da casa que o bloco "A casa" já tem: o número de outro arquivo é escolha da pessoa (nunca automático). */
const CAMPOS_DA_CASA = Object.freeze({ area: 'area', quartos: 'quartos', banheiros: 'banheiros' });

/** casa-terrea | sobrado: a conta de agora (a casa conferida) ou a obra. */
function tipoDaObraAgora(obra) {
  if (obra) return obra.tipo === 'sobrado' ? 'sobrado' : 'casa-terrea';
  return trabalho.casa && Number(trabalho.casa.andares) > 1 ? 'sobrado' : 'casa-terrea';
}

/**
 * Os parâmetros de todos os arquivos, juntos pelo que mudam na conta (um campo do modelo ou uma pergunta do "Detalhar
 * a obra"): [{chave, alvo, opcoes: [{valor, alvo, i, confianca, parametro}]}]. Valores diferentes para o mesmo alvo
 * ficam lado a lado (a pessoa escolhe; nunca a média). paraOPreco: sem os andares e o pé-direito da arquitetura, que
 * o bloco da casa e a tabela já mostram. Área, quartos e banheiros de outro arquivo, diferentes dos da planta, ficam
 * ao lado do número da planta.
 * @param {boolean} paraOPreco
 * @param {object|null} [obra] a obra (o tipo dela dá o nome da pergunta do "Detalhar a obra")
 */
function gruposDeParametros(paraOPreco, obra = null) {
  const tipoDaObra = tipoDaObraAgora(obra);
  const brutos = [];
  if (trabalho.casa) {
    const daArquitetura = parametrosDaArquitetura({
      casa: trabalho.casa, peDireito: trabalho.levantamento ? lerNumero(trabalho.levantamento.peDireito) : null, areaDoTerreno: trabalho.lido.areaDoTerreno,
    });
    for (const p of daArquitetura) {
      if (paraOPreco && (p.chave === 'andares' || p.chave === 'pe-direito')) continue;
      brutos.push({ p, tipo: 'arquitetonico', i: trabalho.principal });
    }
  }
  trabalho.arquivos.forEach((a, i) => {
    if (a.tipo !== 'arquitetonico' && a.outra && a.outra.ok) for (const p of a.outra.parametros) brutos.push({ p, tipo: a.tipo, i });
  });
  const grupos = new Map();
  for (const b of brutos) {
    const alvo = alvoDoParametro(b.p, b.tipo, { tipoDaObra });
    if (!alvo) continue;
    // Os andares entram pelo bloco da casa: no preço, o "pavimentos" de outro arquivo só aparece na obra.
    if (paraOPreco && alvo.campo === 'pavimentos') continue;
    const chave = alvo.campo ? `campo:${alvo.campo}` : `detalhar:${alvo.pergunta}`;
    if (!grupos.has(chave)) grupos.set(chave, { chave, alvo, opcoes: [] });
    const g = grupos.get(chave);
    const valor = alvo.campo ? JSON.stringify(alvo.valor) : alvo.opcao;
    if (!g.opcoes.some((o) => o.valor === valor)) g.opcoes.push({ valor, alvo, i: b.i, confianca: b.p.confianca, parametro: b.p });
  }
  for (const g of grupos.values()) {
    // Área, quartos, banheiros: o número da casa (da planta ou escrito) é o "fica como está"; o de outro arquivo,
    // diferente, vai para a escolha (radio), nunca marcado sozinho. O mesmo número: nada a escolher.
    const campo = g.alvo.campo && CAMPOS_DA_CASA[g.alvo.campo];
    if (campo && trabalho.casa && typeof trabalho.casa[campo] === 'number') {
      g.daCasa = true;
      g.opcoes = g.opcoes.filter((o) => Number(o.alvo.valor) !== trabalho.casa[campo]);
    }
    // Ar-condicionado de um projeto e aquecimento solar de outro: os dois (não é média, é juntar).
    if (/-conforto$/.test(g.alvo.pergunta || '') && ['ar', 'solar'].every((v) => g.opcoes.some((o) => o.valor === v)) && !g.opcoes.some((o) => o.valor === 'os-dois')) {
      const base = g.opcoes.find((o) => o.valor === 'ar');
      g.opcoes.push({ ...base, valor: 'os-dois', alvo: { pergunta: g.alvo.pergunta, opcao: 'os-dois' }, parametro: { ...base.parametro, valor: 'os-dois' }, juntos: true });
    }
  }
  return [...grupos.values()].filter((g) => g.opcoes.length);
}

/** A opção que vale no grupo: a que a pessoa marcou; sem marcar, a única (menos a de confiança baixa). */
function escolhaDoGrupo(g) {
  if (Object.hasOwn(trabalho.escolhas, g.chave)) {
    const v = trabalho.escolhas[g.chave];
    return v === '' ? null : g.opcoes[Number(v)] || null;
  }
  const unica = g.opcoes.length === 1 && !g.daCasa ? g.opcoes[0] : null;
  return unica && unica.confianca !== 'baixa' && !unica.alvo.foraDoPreco ? unica : null;
}

/** A entrada da casa conferida, sem os parâmetros (varanda, gourmet e garagem entram pelos parâmetros). */
function entradaSemParametros() {
  const k = trabalho.casa.contagem || {};
  return entradaDaCasa({
    ...trabalho.casa, contagem: { ...k, varanda: false, gourmet: false, vagas: 0 }, ...(trabalho.levantamento ? { peDireito: trabalho.levantamento.peDireito } : {}),
  });
}

/** A entrada da calculadora para a casa conferida, com os parâmetros que valem. */
function entradaAgora() {
  const alvos = gruposDeParametros(true).map(escolhaDoGrupo).filter(Boolean).map((o) => o.alvo);
  return entradaComParametros(entradaSemParametros(), alvos, VERSAO_DOS_DETALHES);
}

/** O cartão "O que mais a planta diz": cada parâmetro antes → depois, marcado ou não; valores diferentes, escolha. */
function cartaoDosParametros(grupos, o) {
  trabalho.gruposNaTela = grupos.map((g) => g.chave);
  if (!grupos.length) return '';
  const linha = (op) => linhaDoParametro(op.parametro, op.alvo, o);
  const marcado = (sim) => (sim ? cru(' checked') : '');
  const linhas = grupos.map((g, n) => {
    const escolhida = escolhaDoGrupo(g);
    if (g.opcoes.length === 1 && !g.daCasa) {
      const op = g.opcoes[0];
      const l = linha(op);
      if (op.alvo.foraDoPreco) return html`<p class="mudo pequeno" data-parametro="${g.chave}">${l.rotulo}: ${l.depois} (${origemDoArquivo(op.i)}). Fica fora do preço da casa.</p>`;
      return html`<label class="levantamento-parametro" data-parametro="${g.chave}"><input type="checkbox" name="g-${n}" value="0"${marcado(escolhida)}><span>${l.rotulo}: ${l.antes} → ${l.depois} (${origemDoArquivo(op.i)})</span></label>`;
    }
    const l0 = linha(g.opcoes[0]);
    return html`<fieldset class="levantamento-grupo" data-parametro="${g.chave}" data-opcoes="${g.opcoes.length}">
      <legend>${l0.rotulo}: os arquivos dizem diferente</legend>
      <label class="levantamento-parametro"><input type="radio" name="g-${n}" value=""${marcado(!escolhida)}><span>Fica como está: ${l0.antes}${g.daCasa ? ` (${origemDoArquivo(trabalho.principal >= 0 ? trabalho.principal : -2)})` : ''}</span></label>
      ${g.opcoes.map((op, k) => html`<label class="levantamento-parametro"><input type="radio" name="g-${n}" value="${k}"${marcado(escolhida === op)}><span>${linha(op).depois} (${op.juntos ? 'os dois projetos juntos' : origemDoArquivo(op.i)})</span></label>`)}
    </fieldset>`;
  });
  return html`<form class="pilha-p" data-acao="lev-parametros" novalidate data-form-parametros>${cartao({
    titulo: 'O que mais a planta diz',
    sub: 'Marque o que vale. O preço é refeito pela mesma conta.',
    conteudo: html`${linhas}${botao({ rotulo: 'Refazer o preço', envia: true, icone: 'avancar', tipo: 'secundario' })}`,
  })}</form>`;
}

const m2 = (v) => `${formatarQuantidade(v)} m²`;

function cartaoDasMedidas(contas) {
  const estimada = (sim) => (sim ? '' : html` ${etiqueta('estimado')}`);
  return html`<div data-quantidades-do-levantamento>${cartao({
    titulo: 'Medidas tiradas da planta',
    sub: `${contas.comodos.length} ${contas.comodos.length === 1 ? 'cômodo' : 'cômodos'} · pé-direito ${contas.peDireito.toFixed(2).replace('.', ',')} m`,
    selos: selo('estimado', 'estimativa'),
    conteudo: html`${linhaValor('Contrapiso e piso', m2(contas.pisoM2))}
      ${linhaValor(html`Paredes (comprimento)${estimada(contas.paredesMedidas)}`, `${formatarQuantidade(contas.paredesMetros)} m`)}
      ${linhaValor('Alvenaria (parede menos portas e janelas)', m2(contas.alvenariaM2))}
      ${linhaValor('Reboco de dentro', m2(contas.paredeDentroM2))}
      ${linhaValor(html`Reboco e pintura de fora${estimada(contas.contornoMedido)}`, m2(contas.foraM2))}
      ${linhaValor('Azulejo (cozinha, banheiros, serviço)', m2(contas.revestimentoM2))}
      ${linhaValor('Pintura de dentro', m2(contas.pinturaM2))}
      ${linhaValor('Portas', String(contas.portas))}
      ${linhaValor('Janelas', String(contas.janelas))}
      ${textoMudo('Na obra, estas medidas entram no lugar das da conta, item por item, e o material acompanha. Você confere antes.')}`,
  })}</div>`;
}

async function obraAbertaAgora() {
  const { atual } = await obraAtual().catch(() => ({ atual: null }));
  return atual && atual.obra && atual.obra.situacao !== 'fechada' && atual.obra.exemplo !== true ? atual.obra : null;
}

async function telaResultado(ctx) {
  const entrada = entradaAgora();
  const [r, banco] = await Promise.all([precoDaCalculadora(entrada), bases.detalhesOuNada().catch(() => null)]);
  const obra = trabalho.levantamento || trabalho.arquivos.length ? await obraAbertaAgora() : null;
  const casa = trabalho.casa;
  const parametros = cartaoDosParametros(gruposDeParametros(true), { entrada: entradaSemParametros(), modelo: r.modelo || null, banco });
  const preco = r.ok
    ? html`<div data-preco-da-casa data-minimo="${r.faixa.minimo}" data-maximo="${r.faixa.maximo}" data-total="${r.total}">${cartao({
      destaque: true,
      titulo: 'Preço estimado da casa',
      selos: selo('estimado', 'estimativa'),
      conteudo: html`<p class="levantamento-faixa"><span>Entre </span><strong>${dinheiro(r.faixa.minimo)}</strong><span> e </span><strong>${dinheiro(r.faixa.maximo)}</strong></p>
        <p class="mudo" data-frase-da-casa>${fraseDaCalculadora(entrada, r.modelo)}</p>
        ${textoMudo(`Área construída: ${m2(casa.area)}. ${ORIGENS_DA_AREA[casa.areaOrigem] || ''}`)}
        ${textoMudo(`${LINHA_DA_ESTIMATIVA} É a mesma conta da calculadora.`)}`,
    })}</div>`
    : html`<div data-preco-erro>${nota({ tipo: 'alerta', texto: r.texto || 'Não deu para fazer a conta agora.' })}</div>`;
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="resultado">
    ${topo(nomeDoArquivo(), 'Preço pela planta')}
    ${preco}
    ${parametros}
    ${trabalho.levantamento ? cartaoDasMedidas(contasDoLevantamento(trabalho.levantamento)) : ''}
    <div class="acoes">
      ${r.ok ? botao({ rotulo: 'Criar obra com esta planta', acao: 'lev-criar', icone: 'pa', largo: true }) : ''}
      ${obra ? botao({ rotulo: `${trabalho.levantamento ? 'Usar as medidas na obra' : 'Guardar os arquivos na obra'} ${obra.nome || ''}`.trim(), acao: 'lev-atualizar', icone: 'plantaComRegua', tipo: 'secundario', largo: true, dados: { obra: obra.id } }) : ''}
      ${botao({ rotulo: 'Corrigir as medidas', acao: 'lev-corrigir', icone: 'lapis', tipo: 'texto', largo: true })}
    </div>
  </div>`);
  trabalho.obraParaAtualizar = obra;
  if (typeof window !== 'undefined' && window.scrollY > 0) window.scrollTo(0, 0);
}

/** Uma linha do antes → depois, com a origem do número de agora e o destaque da diferença grande. */
function linhaDaMudanca(l, origens, daPlanta) {
  const agora = origens.get(l.item) || PELA_FORMULA;
  return {
    titulo: l.descricao || 'Item',
    sub: html`<span data-de-para="${l.item}"${l.grande ? cru(' data-grande') : ''}>${medida(l.de, l.unidade)} (${agora}) → ${medida(l.para, l.unidade)} (${daPlanta})</span>`,
    selos: l.grande ? etiqueta('diferença grande', 'alerta') : '',
    dados: { item: l.item },
  };
}

/** O que mediu cada grupo: a base da planta, ou cada troca do projeto (aço, concreto, forma) uma vez. */
function basesDoGrupo(g) {
  const doProjeto = [];
  for (const l of g.linhas) if (l.base && l.base.texto && !doProjeto.some((b) => b.texto === l.base.texto)) doProjeto.push(l.base);
  return doProjeto.length ? doProjeto : [g.base];
}

/** Guarda cada arquivo à parte na obra (uma vez por obra), com o tipo de cada um. */
async function garantirGuardados(obra) {
  if (trabalho.guardadosDaObra === obra.id) return { ok: true };
  if (!trabalho.guardando) {
    const t = trabalho;
    t.guardando = (async () => {
      const validos = t.arquivos.map((a, i) => ({ a, i })).filter(({ a }) => a.arquivo instanceof Blob && a.arquivo.size > 0);
      const r = validos.length ? await guardarAnexos({ obra, arquivos: validos.map(({ a }) => ({ arquivo: a.arquivo, tipo: a.tipo || 'outro' })) }) : { ok: true, anexos: [] };
      if (r.ok) {
        t.guardados = [];
        validos.forEach(({ i }, k) => { t.guardados[i] = r.anexos[k] || null; });
        t.guardadosDaObra = obra.id;
      }
      return r;
    })().finally(() => { t.guardando = null; });
  }
  return trabalho.guardando;
}

/**
 * As fontes de medida, uma por arquivo (e a tabela escrita à mão, sem arquivo): a proposta de cada uma para a obra,
 * ou a linha do porquê de não ter (guardado, sem leitura, sem cômodos).
 * @returns {Promise<Array<{chave: string, i: number, mudam?: object[], naoMudam?: object[], medidas?: object, estado?: string}>>}
 */
async function fontesDaObra(obra) {
  const fontes = [];
  if (trabalho.principal < 0 && trabalho.levantamento) {
    const medidas = medidasDoLevantamento(contasDoLevantamento(trabalho.levantamento));
    const { proposta } = await propostaDoLevantamento(obra, medidas);
    fontes.push(proposta.ok ? { chave: 'mao', i: -2, mudam: proposta.mudam, naoMudam: proposta.naoMudam, medidas } : { chave: 'mao', i: -2, estado: proposta.texto });
  }
  for (const [i, a] of trabalho.arquivos.entries()) {
    const chave = String(i);
    if (a.tipo === 'arquitetonico') {
      const lev = i === trabalho.principal ? trabalho.levantamento : a.leitura && a.leitura.levantamento;
      if (!lev) {
        fontes.push({ chave, i, estado: a.leitura && a.leitura.imagem && i !== trabalho.principal ? 'Guardado. Para ler as medidas desta imagem, anexe só ela.' : 'Guardado. O app não achou os cômodos neste arquivo.' });
        continue;
      }
      const medidas = medidasDoLevantamento(contasDoLevantamento(lev));
      const { proposta } = await propostaDoLevantamento(obra, medidas);
      fontes.push(proposta.ok ? { chave, i, mudam: proposta.mudam, naoMudam: proposta.naoMudam, medidas } : { chave, i, estado: proposta.texto });
    } else if (!temLeitura(a.tipo)) {
      fontes.push({ chave, i, estado: TEXTO_SEM_LEITOR });
    } else if (a.outra && a.outra.precisaIA) {
      fontes.push({ chave, i, ...(await estadoSemTexto(a)) });
    } else if (!a.outra || !a.outra.ok || !a.outra.medicoes.length) {
      const soEscolhas = Boolean(a.outra && a.outra.ok && a.outra.parametros.length);
      fontes.push({ chave, i, estado: soEscolhas ? 'Lido. Este arquivo não mede quantidades: o que ele diz da casa está nas escolhas abaixo.' : `Guardado. ${(a.outra && a.outra.naoLido) || 'O app não achou medidas neste arquivo.'}` });
    } else {
      const { proposta } = await propostaDasMedicoesNaObra(obra, a.outra);
      fontes.push({ chave, i, mudam: proposta.mudam, naoMudam: proposta.naoMudam, avisos: proposta.avisos || [] });
    }
  }
  return fontes;
}

/**
 * Foto ou PDF sem texto de um projeto: a mesma leitura por IA da foto da planta (com a mesma pergunta antes de
 * gastar), quando a IA existe; sem ela, o arquivo fica guardado e uma linha diz.
 */
async function estadoSemTexto(a) {
  if (!a.outra.foto) return { estado: 'Guardado. Este PDF não tem texto (escaneado). Para a IA ler, anexe uma foto ou print da folha.' };
  if (!(await iaDisponivel())) return { estado: 'Guardado. Sem a IA, o app não lê esta foto.' };
  return { estado: a.outra.iaFalhou ? `Não lido. ${a.outra.iaFalhou}` : 'Foto do projeto: a IA lê as quantidades. Depois você confere.', ia: true };
}

/** O que a leitura do projeto diz além das trocas: o que fica fora da conta, o que conferir e o que não leu. */
function blocoDaLeituraDoProjeto(a, f) {
  const l = a && a.tipo !== 'arquitetonico' ? a.outra : null;
  if (!l || l.precisaIA) return '';
  const fora = l.medicoes.filter((m) => SEM_ITEM_NO_MODELO.includes(m.chave));
  const conferir = linhasParaATela([...l.avisos, ...((f && f.avisos) || [])], 4);
  const naoLido = l.ok && l.medicoes.length ? l.naoLido : '';
  if (!fora.length && !conferir.length && !naoLido) return '';
  return html`<div class="pilha-p" data-leitura-do-projeto="${a.tipo}">
    ${fora.length ? html`<div data-so-informacao="${fora.length}"><p class="mudo pequeno">Lido, só para conferir (fica fora do preço: a conta do app não tem este item):</p>
      <ul class="levantamento-info">${fora.map((m) => html`<li data-medicao="${m.chave}">${m.nome}: ${formatarQuantidade(m.quantidade)} ${m.unidade}</li>`)}</ul></div>` : ''}
    ${conferir.length ? html`<div data-conferir-do-projeto="${conferir.length}">${conferir.map((t) => textoMudo(`Confira: ${t}`))}</div>` : ''}
    ${naoLido ? html`<div data-nao-lido-do-projeto>${textoMudo(`Não lido: ${naoLido}`)}</div>` : ''}
  </div>`;
}

/** A entrada da obra, para o "antes" dos parâmetros. */
function entradaDaObra(obra) {
  const p = obra.parametros && typeof obra.parametros === 'object' ? obra.parametros : {};
  return { tipo: p.tipo || obra.tipo, padrao: p.padrao || obra.padrao || 'medio', valores: { ...p }, detalhes: obras.escolhasDaConversa(obra) || undefined };
}

async function telaAtualizar(ctx) {
  const obra = trabalho.obraParaAtualizar;
  const nova = trabalho.obraNova;
  const titulo = nova ? 'Medidas da planta na obra nova' : `Medidas da planta na obra ${obra.nome || ''}`.trim();
  const saida = nova
    ? botao({ rotulo: 'Agora não: abrir a obra', acao: 'lev-abrir-obra', tipo: 'texto', icone: 'avancar', largo: true })
    : html`${trabalho.casa ? botao({ rotulo: 'Ver o preço de uma casa nova com esta planta', acao: 'lev-voltar-resultado', tipo: 'texto', icone: 'voltar', largo: true }) : ''}
      ${trabalho.levantamento ? botao({ rotulo: 'Corrigir as medidas', acao: 'lev-corrigir', tipo: 'texto', icone: 'lapis', largo: true }) : ''}`;
  const guardado = await garantirGuardados(obra);
  const [fontes, revisoes, modelo, banco] = await Promise.all([
    fontesDaObra(obra), dados.listar('revisoes', { obra: obra.id }),
    obra.tipo && obra.tipo !== 'livre' ? bases.modelo(obra.tipo).catch(() => null) : Promise.resolve(null), bases.detalhesOuNada().catch(() => null),
  ]);
  const comProposta = fontes.filter((f) => f.mudam);
  const { porPlanta, conflitos } = juntarPropostas(comProposta.map((f) => ({ chave: f.chave, mudam: f.mudam })));
  const origens = origensDasQuantidades(revisoes);
  const origemDaFonte = (chave) => origemDoArquivo((fontes.find((f) => f.chave === chave) || { i: -1 }).i);
  const linhas = [...porPlanta.values()].flat();
  const mudam = linhas.length;
  const grandes = linhas.filter((m) => m.grande).length + conflitos.filter((c) => c.opcoes.some((o) => diferencaGrande(c.de, o.para))).length;
  const areaDaObra = Number(obra.area) || 0;
  const areaDiferente = Boolean(trabalho.casa && areaDaObra > 0 && trabalho.casa.area && diferencaGrande(areaDaObra, trabalho.casa.area));
  const primeira = comProposta[0] || null;

  // Parâmetros: a resposta do "Detalhar a obra" a pessoa marca (fica guardada na obra, para aplicar no Detalhar); o
  // campo do modelo (andares, pé-direito, varanda…) só aparece quando é diferente do da obra (a conta da casa
  // inteira: a obra fica como está).
  const entradaObra = entradaDaObra(obra);
  const grupos = gruposDeParametros(false, obra).map((g) => ({ ...g, linha: linhaDoParametro(g.opcoes[0].parametro, g.opcoes[0].alvo, { entrada: entradaObra, modelo, banco }) }))
    .filter((g) => g.opcoes.length > 1 || g.linha.antes !== g.linha.depois);
  const detalhar = grupos.filter((g) => g.alvo.pergunta);
  const campos = grupos.filter((g) => g.alvo.campo && !g.alvo.foraDoPreco);
  trabalho.plano = { porPlanta, conflitos, detalhar: detalhar.map((g, n) => ({ n, g })) };

  const blocoDaFonte = (f) => {
    const a = trabalho.arquivos[f.i];
    const nome = a ? `${nomeCurtoDaPlanta(a.nome)} · ${TIPOS_DE_PROJETO[a.tipo] || 'Outro'}` : 'Cômodos escritos à mão';
    const minhas = porPlanta.get(f.chave) || [];
    // "O aço do projeto troca…" vale para todas as etapas: aparece só uma vez por arquivo.
    const jaDitas = new Set();
    const corpo = f.estado
      ? html`<p class="mudo" data-estado-do-anexo>${f.estado}</p>${f.ia ? html`${botao({ rotulo: 'Ler este projeto com IA', acao: 'lev-ler-ia-projeto', icone: 'olho', tipo: 'secundario', dados: { i: String(f.i) } })}${textoMudo('A leitura por IA usa Tijolos do app só quando a IA responde.')}` : ''}`
      : minhas.length
        ? gruposDaProposta(minhas).map((g) => html`<div class="revisoes-grupo-planta" data-grupo="${g.chave}">
            <p class="rotulo">${[g.etapaNome, g.localNome].filter(Boolean).join(' · ')}</p>
            ${basesDoGrupo(g).filter((b) => !b || !b.texto || (!jaDitas.has(b.texto) && jaDitas.add(b.texto))).map((b) => html`<p class="mudo pequeno">${textoDaBase(b, { peDireito: f.medidas ? f.medidas.peDireito : 280 })}</p>`)}
            ${lista(g.linhas.map((l) => linhaDaMudanca(l, origens, origemDoArquivo(f.i))))}
          </div>`)
        : html`<p class="mudo" data-estado-do-anexo>${f.mudam && f.mudam.length ? 'As medidas deste arquivo estão na escolha abaixo.' : 'Este arquivo não muda nenhuma quantidade desta obra.'}</p>`;
    return html`<section class="pilha-p" data-anexo-da-leitura="${f.chave}" data-tipo="${a ? a.tipo : 'mao'}" data-mudam="${minhas.length}">
      <p class="rotulo">${nome}</p>${corpo}${blocoDaLeituraDoProjeto(a, f)}</section>`;
  };
  const blocoDosConflitos = conflitos.length ? html`<div class="pilha-p" data-conflitos="${conflitos.length}">
      <p class="rotulo">As plantas mediram diferente</p>
      ${textoMudo('Escolha o número de cada item. O app não tira a média.')}
      ${conflitos.map((c, n) => html`<fieldset class="levantamento-grupo" data-conflito="${c.item}">
        <legend>${c.descricao || 'Item'}</legend>
        <label class="levantamento-parametro"><input type="radio" name="conf-${n}" value="" checked><span>Fica como está: ${medida(c.de, c.unidade)} (${origens.get(c.item) || PELA_FORMULA})</span></label>
        ${c.opcoes.map((o) => html`<label class="levantamento-parametro"><input type="radio" name="conf-${n}" value="${o.chave}"><span>${medida(o.para, c.unidade)} (${origemDaFonte(o.chave)})${diferencaGrande(c.de, o.para) ? html` ${etiqueta('diferença grande', 'alerta')}` : ''}</span></label>`)}
      </fieldset>`)}
    </div>` : '';
  const blocoDetalhar = detalhar.length ? html`<div class="pilha-p" data-parametros-detalhar="${detalhar.length}">
      <p class="rotulo">Escolhas do "Detalhar a obra"</p>
      ${detalhar.map((g, n) => {
        const op = escolhaDoGrupo(g) || g.opcoes[0];
        return html`<label class="levantamento-parametro" data-parametro="${g.chave}"><input type="checkbox" name="g-${n}" value="0"${escolhaDoGrupo(g) ? cru(' checked') : ''}><span>${g.linha.rotulo}: ${g.linha.antes} → ${linhaDoParametro(op.parametro, op.alvo, { entrada: entradaObra, modelo, banco }).depois} (${origemDoArquivo(op.i)})</span></label>`;
      })}
      ${textoMudo('Ficam guardadas na obra. O orçamento muda quando você aplicar no "Detalhar a obra".')}
    </div>` : '';
  const blocoDosCampos = campos.length ? html`<div class="pilha-p" data-parametros-da-casa="${campos.length}">
      <p class="rotulo">A planta diz diferente da obra</p>
      ${campos.map((g) => html`<p class="mudo" data-parametro="${g.chave}">${g.linha.rotulo}: a obra tem ${g.linha.antes}; ${origemDoArquivo(g.opcoes[0].i)}, ${g.linha.depois}.</p>`)}
      ${textoMudo('Isto muda a conta da casa inteira. A obra fica como está; o preço de uma casa nova com esta planta mostra a diferença.')}
    </div>` : '';
  const temOQueAplicar = mudam > 0 || conflitos.length > 0 || detalhar.length > 0;
  ctx.mostrar(html`<div class="pilha levantamento revisoes" data-levantamento="atualizar" data-mudam="${mudam}" data-grandes="${grandes}" data-conflitos="${conflitos.length}">
    ${topo(nomeDoArquivo() || obra.nome || '', titulo)}
    ${guardado.ok ? '' : html`<div data-nao-guardado>${nota({ tipo: 'alerta', texto: guardado.texto })}</div>`}
    ${nota({ tipo: 'info', texto: 'A medida de cada arquivo entra no lugar da conta só nos itens que ele mediu; o resto fica pela conta. Nada muda até você tocar em "Aplicar". Item confirmado pelo profissional não muda.' })}
    ${areaDiferente ? html`<div data-area-diferente>${nota({ tipo: 'alerta', texto: `A área desta planta (${m2(trabalho.casa.area)}) é bem diferente da área da obra (${m2(areaDaObra)}). Confira se é a planta desta obra e se está inteira.` })}</div>` : ''}
    ${grandes ? html`<div data-aviso-grande>${nota({ tipo: 'alerta', texto: `${grandes} ${grandes === 1 ? 'item muda' : 'itens mudam'} mais de 30%. A planta pode estar incompleta ou mal lida: confira antes de aplicar.` })}</div>` : ''}
    <form class="pilha" data-acao="lev-aplicar" novalidate data-form-aplicar>
      <div class="pilha-p" data-muda="${mudam}">
        <p class="rotulo">Muda (${mudam} ${mudam === 1 ? 'item' : 'itens'})</p>
        ${fontes.length ? fontes.map(blocoDaFonte) : html`<p class="mudo">Nenhum arquivo nesta leitura.</p>`}
      </div>
      ${blocoDosConflitos}
      ${blocoDetalhar}
      ${temOQueAplicar ? html`<div class="acoes">${botao({ rotulo: 'Aplicar as medidas da planta', envia: true, icone: 'certo', largo: true })}</div>
        ${textoMudo('Cada arquivo vira um ajuste no histórico das revisões, valendo na hora, com o arquivo junto. Outro arquivo depois muda só o que ele medir.')}` : ''}
    </form>
    ${blocoDosCampos}
    ${primeira ? blocoDoNaoMudou(primeira.naoMudam) : ''}
    ${saida}
  </div>`);
}

// ───────────────────────── a rota ─────────────────────────

async function renderLevantamento(ctx) {
  if (trabalho.passo === 'ler') {
    const n = trabalho.arquivos.length;
    ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="lendo">${topo(n === 1 ? nomeCurtoDaPlanta(trabalho.arquivos[0].nome) : `${n} arquivos`)}<p class="mudo" aria-live="polite">${n === 1 ? 'Lendo a planta…' : 'Lendo os arquivos…'}</p></div>`);
    await lerOsArquivos();
    // Um arquivo só, de arquitetura: direto para a casa (o caminho de antes). Vários, ou um de outro tipo: a pessoa
    // confere o tipo de cada um antes.
    if (n === 1 && trabalho.arquivos[0].tipo === 'arquitetonico') await seguirComOsArquivos();
    else trabalho.passo = 'tipos';
  }
  ctx.acoes({
    'lev-anexar': () => anexarPlanta(() => ctx.atualizar()),
    'lev-tipo': (el) => {
      const a = trabalho.arquivos[Number(el.dataset.i)];
      if (!a || !Object.hasOwn(TIPOS_DE_PROJETO, el.dataset.tipo)) return;
      if (a.tipo !== el.dataset.tipo) a.outra = null;
      a.tipo = el.dataset.tipo;
      a.certo = true;
      ctx.atualizar();
    },
    'lev-seguir': async () => {
      await seguirComOsArquivos();
      ctx.atualizar();
    },
    'lev-parametros': (form, evento, valores) => {
      trabalho.gruposNaTela.forEach((chave, n) => {
        const v = valores[`g-${n}`];
        trabalho.escolhas[chave] = v === undefined ? '' : String(v);
      });
      ctx.atualizar();
    },
    'lev-ler-ia-projeto': async (el) => {
      const a = trabalho.arquivos[Number(el.dataset.i)];
      if (!a || !a.outra || !a.outra.precisaIA) return;
      const obra = trabalho.obraParaAtualizar;
      const r = await lerProjetoComIA(a.tipo, a.arquivo, { obra: obra ? obra.id : undefined });
      if (r && r.cancelado) return;
      if (!r || !r.ok) {
        const motivo = linhasParaATela(r && r.naoLido, 1)[0] || 'A IA não leu esta imagem.';
        a.outra = { ...a.outra, iaFalhou: motivo };
        ctx.atualizar();
        return;
      }
      a.outra = leituraLimpa(r, a.tipo);
      if (!a.outra.ok && !a.outra.naoLido) a.outra.naoLido = 'A IA não achou medida escrita nesta imagem.';
      ctx.atualizar();
    },
    'lev-tirar-anexo': async (el) => {
      const obra = await obraAbertaAgora();
      const anexo = obra ? anexosDaObra(obra).find((a) => a.id === el.dataset.anexo) : null;
      if (!anexo) return;
      const sim = await confirmar({
        titulo: 'Tirar este arquivo da obra?',
        texto: `${nomeCurtoDaPlanta(anexo.nome)} sai da obra. As medidas que ele pôs voltam ao número de antes, onde ninguém mudou depois.`,
        sim: 'Tirar',
      });
      if (!sim) return;
      const r = await tirarAnexo({ obra, anexoId: anexo.id });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      const partes = ['Arquivo tirado.'];
      if (r.desfeitos) partes.push(`${r.desfeitos} ${r.desfeitos === 1 ? 'quantidade voltou' : 'quantidades voltaram'} ao número de antes.`);
      if (r.ficaram) partes.push(`${r.ficaram} ${r.ficaram === 1 ? 'ficou como está: mudou' : 'ficaram como estão: mudaram'} depois.`);
      aviso(partes.join(' '), { tipo: 'ok' });
      ctx.atualizar();
    },
    'lev-manual': () => {
      trabalho.levantamento = levantamentoVazio();
      trabalho.levantamento.comodos = [{ nome: 'Sala', largura: '', comprimento: '' }];
      trabalho.avisos = [];
      trabalho.tamanhos = null;
      paraConferir();
      ctx.atualizar();
    },
    'lev-so-casa': () => {
      paraMedidas('');
      ctx.atualizar();
    },
    'lev-de-novo': () => {
      trabalho = novo();
      ctx.atualizar();
    },
    'lev-mais': () => {
      const bruto = lerTabela(ctx.raiz);
      if (bruto.comodos.length >= LIMITES.comodos) {
        aviso(`Até ${LIMITES.comodos} cômodos.`, { tipo: 'erro' });
        return;
      }
      trabalho.levantamento = paraMostrar({ ...bruto, comodos: [...bruto.comodos, { nome: '', largura: '', comprimento: '' }] });
      ctx.atualizar();
      setTimeout(() => {
        const campos = ctx.raiz.querySelectorAll('.levantamento-nome');
        if (campos.length) campos[campos.length - 1].focus();
      }, 50);
    },
    'lev-tirar': (el) => {
      const bruto = lerTabela(ctx.raiz);
      const i = Number(el.dataset.i);
      trabalho.levantamento = paraMostrar({ ...bruto, comodos: bruto.comodos.filter((_, k) => k !== i) });
      ctx.atualizar();
    },
    'lev-conferir': async (form, evento, valores) => {
      const bruto = levantamentoDosValores(valores);
      trabalho.casaTela = casaDosValores(valores);
      const { levantamento, recusados } = limparLevantamento(bruto);
      if (recusados.length) {
        trabalho.levantamento = paraMostrar(bruto);
        aviso(`Confira o cômodo ${recusados[0] + 1}: largura e comprimento de 0,5 a 60 m, só com números (ex.: 3,45).`, { tipo: 'erro' });
        return;
      }
      if (!levantamento.comodos.length) {
        aviso('Ponha pelo menos um cômodo com as medidas.', { tipo: 'erro' });
        return;
      }
      const lev = { ...levantamento, origem: trabalho.levantamento.origem };
      const casa = casaConferida(trabalho.casaTela, lev);
      if (!casa) return;
      trabalho.levantamento = lev;
      trabalho.casa = casa;
      // Com obra aberta, a planta vai direto para as medidas na obra (o preço de uma casa nova fica a um toque).
      const obra = await obraAbertaAgora();
      trabalho.obraParaAtualizar = obra;
      trabalho.obraNova = false;
      trabalho.passo = obra ? 'atualizar' : 'resultado';
      ctx.atualizar();
    },
    'lev-medidas': (form, evento, valores) => {
      trabalho.casaTela = casaDosValores(valores);
      const casa = casaConferida(trabalho.casaTela, null);
      if (!casa) return;
      trabalho.casa = casa;
      trabalho.levantamento = null;
      trabalho.passo = 'resultado';
      ctx.atualizar();
    },
    'lev-corrigir': () => {
      trabalho.passo = trabalho.voltar === 'medidas' || !trabalho.levantamento ? 'medidas' : 'conferir';
      ctx.atualizar();
    },
    'lev-ler-ia': async () => {
      const r = await permissoes.lerComIA({ motivo: 'Levantamento pela planta' }, () => ia.lerPlantaDaFoto(trabalho.arquivo));
      if (!r.ok) return;
      const resposta = r.resposta;
      if (!resposta || !resposta.ok) {
        if (resposta && resposta.cancelado) return;
        paraMedidas(resposta && resposta.aviso ? resposta.aviso : 'A IA não leu os cômodos desta imagem.');
        ctx.atualizar();
        return;
      }
      trabalho.levantamento = resposta.levantamento;
      trabalho.avisos = resposta.aviso ? [resposta.aviso] : [];
      paraConferir();
      ctx.atualizar();
    },
    'lev-criar': async () => {
      if (!ctx.conta) {
        aviso('Entre na sua conta para criar a obra.', { tipo: 'erro' });
        return;
      }
      // A mesma obra da calculadora: o mesmo modelo, os mesmos parâmetros (parametrosDaCalculadora, com as escolhas
      // do "Detalhar a obra" que a pessoa marcou), a mesma ação 'estimativa' (obras.criarObra). Depois, cada arquivo
      // fica guardado à parte na obra nova.
      const entrada = entradaAgora();
      const modelo = await bases.modelo(entrada.tipo).catch(() => null);
      if (!modelo) {
        aviso('Não deu para abrir o modelo da casa. Confira a internet e tente de novo.', { tipo: 'erro' });
        return;
      }
      const lugar = await perfil.lugarDoPerfilAgora().catch(() => ({}));
      const feito = await obras.criarObra({
        conta: ctx.conta,
        frase: fraseDaCalculadora(entrada, modelo),
        parametros: parametrosDaCalculadora(entrada, modelo).parametros,
        ...lugar,
      });
      if (!feito.ok) {
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        return;
      }
      perfil.avisarObraCriada(feito.obra);
      const guardado = await garantirGuardados(feito.obra);
      const medem = Boolean(trabalho.levantamento) || trabalho.arquivos.some((a) => a.tipo !== 'arquitetonico' && a.outra && a.outra.ok && a.outra.medicoes.length);
      if (medem) {
        // Com medidas: elas entram no lugar das da conta, item por item, depois de conferir.
        trabalho.obraParaAtualizar = feito.obra;
        trabalho.obraNova = true;
        trabalho.passo = 'atualizar';
        aviso('Obra criada pela conta da calculadora. Agora confira as medidas da planta na obra.', { tipo: 'ok' });
        ctx.atualizar();
        return;
      }
      const n = trabalho.arquivos.length;
      trabalho = novo();
      aviso(n && guardado.ok ? `Obra criada pela conta da calculadora, com ${n === 1 ? 'o arquivo guardado' : `os ${n} arquivos guardados`}.` : 'Obra criada pela conta da calculadora.', { tipo: 'ok' });
      ctx.ir(`obra-${feito.obra.id}`);
    },
    'lev-atualizar': () => {
      if (!trabalho.obraParaAtualizar) return;
      trabalho.obraNova = false;
      trabalho.passo = 'atualizar';
      ctx.atualizar();
    },
    'lev-voltar-resultado': () => {
      trabalho.passo = 'resultado';
      ctx.atualizar();
    },
    'lev-abrir-obra': () => {
      const obra = trabalho.obraParaAtualizar;
      trabalho = novo();
      if (obra) ctx.ir(`obra-${obra.id}`);
      else ctx.atualizar();
    },
    'lev-aplicar': async (form, evento, valores) => {
      const obra = trabalho.obraParaAtualizar;
      const plano = trabalho.plano;
      if (!obra || !plano) return;
      const v = valores || {};
      // Cada arquivo com as suas linhas; o item que dois arquivos mediram diferente vai para o que a pessoa escolheu.
      const porArquivo = new Map([...plano.porPlanta].map(([chave, linhas]) => [chave, [...linhas]]));
      plano.conflitos.forEach((c, n) => {
        const escolhida = c.opcoes.find((o) => o.chave === v[`conf-${n}`]);
        if (escolhida && porArquivo.has(escolhida.chave)) porArquivo.get(escolhida.chave).push({ item: c.item, de: c.de, para: escolhida.para, grande: diferencaGrande(c.de, escolhida.para) });
      });
      const detalhar = plano.detalhar.filter(({ n }) => v[`g-${n}`] === '0').map(({ g }) => escolhaDoGrupo(g) || g.opcoes[0]);
      const todas = [...porArquivo.values()].flat();
      const quantas = todas.length;
      const grandes = todas.filter((l) => l.grande).length;
      if (!quantas && !detalhar.length) {
        aviso('Nada marcado para mudar.', { tipo: 'erro' });
        return;
      }
      const sim = await confirmar({
        titulo: grandes ? 'Aplicar com diferença grande?' : 'Aplicar as medidas da planta?',
        texto: [
          quantas ? `${quantas} ${quantas === 1 ? 'quantidade muda' : 'quantidades mudam'} na hora, um ajuste por arquivo.` : '',
          grandes ? `${grandes} ${grandes === 1 ? 'muda' : 'mudam'} mais de 30%: confira se a planta está inteira.` : '',
          detalhar.length ? `${detalhar.length} ${detalhar.length === 1 ? 'escolha fica guardada' : 'escolhas ficam guardadas'} para o "Detalhar a obra".` : '',
        ].filter(Boolean).join(' '),
        sim: 'Aplicar',
      });
      if (!sim) return;
      let ultima = null;
      let feitas = 0;
      for (const [chave, linhas] of porArquivo) {
        if (!linhas.length) continue;
        const i = Number(chave);
        const anexo = chave === 'mao' ? { id: null, arquivo: null, nome: 'escrita à mão' } : trabalho.guardados && trabalho.guardados[i];
        if (!anexo) {
          aviso('O arquivo não ficou guardado na obra. Anexe de novo.', { tipo: 'erro' });
          return;
        }
        const r = await aplicarDoAnexo({ obra, anexo, mudancas: linhas.map((l) => ({ item: l.item, de: l.de, quantidade: l.para })) });
        if (!r.ok) {
          aviso(r.texto, { tipo: 'erro' });
          if (r.recalcular || feitas) ctx.atualizar();
          return;
        }
        feitas += r.quantos || linhas.length;
        ultima = r.revisao;
      }
      if (detalhar.length) {
        const atual = (await dados.ler('obras', obra.id)) || obra;
        const respostas = { ...((obras.escolhasDaConversa(atual) || {}).respostas || {}) };
        for (const op of detalhar) respostas[op.alvo.pergunta] = op.alvo.opcao;
        const g = await obras.guardarEscolhasNaObra(obra.id, { versao: VERSAO_DOS_DETALHES, respostas });
        if (!g.ok) aviso(g.texto, { tipo: 'erro' });
      }
      aviso(feitas ? `Ajuste gravado: ${feitas} ${feitas === 1 ? 'quantidade mudou' : 'quantidades mudaram'}.` : 'Escolhas guardadas na obra.', { tipo: 'ok' });
      trabalho = novo();
      ctx.ir(ultima ? rotaDaRevisao(obra.id, ultima.id) || `obra-${obra.id}-revisoes` : `obra-${obra.id}`);
    },
  });
  if (trabalho.passo === 'tipos' && trabalho.arquivos.length) return telaTipos(ctx);
  if (trabalho.passo === 'imagem') return telaImagem(ctx);
  if (trabalho.passo === 'medidas') return telaMedidas(ctx);
  if (trabalho.passo === 'conferir' && trabalho.levantamento) return telaConferir(ctx);
  if (trabalho.passo === 'resultado' && trabalho.casa) return telaResultado(ctx);
  if (trabalho.passo === 'atualizar' && trabalho.obraParaAtualizar && (trabalho.levantamento || trabalho.arquivos.length)) return telaAtualizar(ctx);
  return telaAnexar(ctx);
}

export const rotas = [
  { padrao: /^levantamento$/, titulo: 'Levantamento pela planta', simulado: false, exemplo: false, render: renderLevantamento },
];

// Para a conferência das telas: o texto do aviso de conferir.
export { TEXTO_CONFIRA };
