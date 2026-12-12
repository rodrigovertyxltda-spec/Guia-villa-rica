// Levantamento pela planta (pedido do dono, 12/12/2026: "preciso fazer um levantamento anexando as plantas"):
// rota 'levantamento', aberta pelo botão "Anexar planta" da tela inicial (aba Planta), pela folha "Anexar" do clipe da
// barra e pela barra ("levantamento", "quantitativo pela planta").
// 1. Anexar: o seletor do aparelho (imagem, PDF, DXF; DWG não é lido: a tela pede DXF ou PDF).
// 2. Ler: DXF e PDF vetorial no aparelho, sem IA (js/nucleo/dxf-ler.js, js/nucleo/pdf-ler.js); foto ou print da planta
//    pela IA, quando o app está aberto no Claude (ia.lerPlantaDaFoto, cobrada pela porta da leitura por IA,
//    permissoes.lerComIA, ação 'leituraIA'); sem IA, a tabela à mão.
// 3. Conferir: SEMPRE a tabela para editar (cômodos, pé-direito de 2,80 m de começo, portas e janelas).
// 4. Resultado: as quantidades (js/nucleo/levantamento.js) e a lista de material pelas composições do app (a montagem
//    do modo livre), com a faixa de preço como a calculadora mostra (estimativa).
// 5. "Criar obra com este levantamento" (obras.criarObraLivre, a ação 'estimativa' de sempre) ou "Atualizar a obra"
//    (as regras do "Atualizar quantidades pela planta": item confirmado não muda, o antes → depois aparece antes de
//    aplicar). A planta anexada fica guardada na obra, no arquivo da revisão (o mesmo lugar do arquivo de projeto).
// O trabalho fica só nesta visita (memória da página): nada novo é gravado fora das coleções de sempre.

import * as dados from '../dados.js';
import * as bases from '../bases.js';
import * as precos from '../servicos/precos.js';
import * as ia from '../servicos/ia.js';
import * as permissoes from '../permissoes.js';
import * as perfil from '../perfil.js';
import * as tempo from '../tempo.js';
import * as obras from '../obras.js';
import { lerDxf, LIMITE_DO_DXF } from '../nucleo/dxf-ler.js';
import { textoDoPdf, levantamentoDoTextoDoPdf, LIMITE_DO_PDF } from '../nucleo/pdf-ler.js';
import {
  limparLevantamento, levantamentoVazio, levantamentoDoDxf, levantamentoDoPdf, contasDoLevantamento,
  servicosDoLevantamento, medidasDoLevantamento, materiaisDosItens, TEXTO_CONFIRA, LIMITES,
} from '../nucleo/levantamento.js';
import { montarLivre } from '../nucleo/estimador.js';
import { faixaDosServicos, LINHA_DA_ESTIMATIVA } from '../nucleo/calculadora.js';
import { gruposDaProposta, mudancasDaProposta } from '../nucleo/planta-quantidades.js';
import { formatarQuantidade } from '../nucleo/dinheiro.js';
import { html, botao, cartao, nota, aviso, confirmar, escolherArquivo, lista, linhaValor, etiqueta, selo } from '../ui.js';
import { reaisCurtos } from './inicio/ferramentas.js';
import { obraAtual } from './inicio/obra-atual.js';
import { tipoDoArquivo } from './revisoes/acoes.js';
import { propostaDoLevantamento, aplicarPeloLevantamento, textoDaBase, linhaDoItem, blocoDoNaoMudou } from './revisoes/quantidades.js';
import { textoMudo, rotaDaRevisao } from './revisoes/comum.js';

export const ROTA_DO_LEVANTAMENTO = 'levantamento';
/** O que o seletor do aparelho oferece. DXF e DWG vão pelo nome (o aparelho quase nunca sabe o tipo deles). */
export const ACEITA_DO_LEVANTAMENTO = 'image/*,application/pdf,.pdf,.dxf,.dwg';

const novo = () => ({ passo: 'anexar', arquivo: null, qual: null, levantamento: null, avisos: [], erro: '', tamanhos: null });
let trabalho = novo();

/** Só para os testes: esquece o trabalho desta visita. */
export function esquecerLevantamento() {
  trabalho = novo();
}

/**
 * Começa o levantamento com o arquivo escolhido (da tela inicial ou da folha "Anexar" da barra). A leitura acontece
 * na tela. Devolve a rota para abrir.
 * @param {Blob|null} arquivo
 */
export function comecarComArquivo(arquivo) {
  trabalho = novo();
  if (arquivo) {
    trabalho.arquivo = arquivo;
    trabalho.passo = 'ler';
  }
  return ROTA_DO_LEVANTAMENTO;
}

/** Abre o seletor do aparelho (chame dentro do toque) e, com o arquivo, a tela do levantamento. */
export function anexarPlanta(ir) {
  return escolherArquivo({ aceita: ACEITA_DO_LEVANTAMENTO }).then((arquivo) => {
    if (!arquivo) return null;
    ir(comecarComArquivo(arquivo));
    return arquivo;
  });
}

const NOMES_DA_ORIGEM = Object.freeze({
  dxf: 'Lido do DXF',
  pdf: 'Lido do PDF: o nome e a área de cada cômodo. Os lados saem da área (estimados).',
  ia: 'Lido pela IA na imagem da planta',
  manual: 'Escrito à mão',
});

// ───────────────────────── a leitura ─────────────────────────

async function lerArquivo(arquivo) {
  const qual = tipoDoArquivo(arquivo);
  trabalho.qual = qual;
  trabalho.erro = '';
  trabalho.avisos = [];
  trabalho.tamanhos = null;
  if (qual === 'dwg') {
    trabalho.erro = 'O app não lê DWG. No programa de desenho, salve a planta como DXF ou exporte em PDF e anexe de novo. Ou escreva as medidas à mão.';
    trabalho.passo = 'anexar';
    return;
  }
  if (qual === 'dxf') {
    if (arquivo.size > LIMITE_DO_DXF) {
      trabalho.erro = 'O DXF passa de 5 MB. Mande só a planta baixa, ou escreva as medidas à mão.';
      trabalho.passo = 'anexar';
      return;
    }
    const lido = lerDxf(await arquivo.text());
    if (!lido.ok) {
      trabalho.erro = lido.texto;
      trabalho.passo = 'anexar';
      return;
    }
    const lev = levantamentoDoDxf(lido);
    trabalho.tamanhos = lev.tamanhos;
    trabalho.levantamento = lev;
    trabalho.avisos = [`Unidade do desenho: ${lido.unidade}.${lido.areaConstruida ? ` Área construída: ${formatarQuantidade(lido.areaConstruida)} m².` : ''}`, ...lido.avisos];
    trabalho.passo = 'conferir';
    return;
  }
  if (qual === 'pdf') {
    if (arquivo.size > LIMITE_DO_PDF) {
      trabalho.erro = 'O PDF passa de 25 MB. Mande só a folha da planta baixa, ou escreva as medidas à mão.';
      trabalho.passo = 'anexar';
      return;
    }
    const texto = await textoDoPdf(new Uint8Array(await arquivo.arrayBuffer()));
    const lido = texto.ok ? levantamentoDoTextoDoPdf(texto.linhas) : null;
    if (!lido || !lido.comodos.length) {
      trabalho.erro = `${texto.ok ? 'O app não achou cômodos com a área escrita (A=…m²) neste PDF.' : texto.texto} Tire um print ou uma foto da planta e anexe a imagem (a IA lê quando o app está aberto no Claude), ou escreva as medidas à mão.`;
      trabalho.passo = 'anexar';
      return;
    }
    const lev = levantamentoDoPdf(lido);
    trabalho.tamanhos = lev.tamanhos;
    trabalho.levantamento = lev;
    trabalho.avisos = ['Sem as medidas das paredes no texto do PDF: parede e reboco saem dos cômodos (estimativa).'];
    trabalho.passo = 'conferir';
    return;
  }
  if (qual === 'imagem') {
    trabalho.passo = 'imagem';
    return;
  }
  trabalho.erro = 'Anexe a planta em DXF, PDF ou imagem.';
  trabalho.passo = 'anexar';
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

function topo(sub) {
  return html`<header class="levantamento-topo"><h2>Levantamento pela planta</h2>${sub ? html`<p class="mudo">${sub}</p>` : ''}</header>`;
}

function nomeDoArquivo() {
  return trabalho.arquivo && trabalho.arquivo.name ? String(trabalho.arquivo.name).slice(0, 80) : '';
}

function telaAnexar(ctx) {
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="anexar">
    ${topo('Anexe a planta e o app tira parede, piso, reboco, azulejo, pintura, portas, janelas e o material.')}
    ${trabalho.erro ? html`<div data-levantamento-erro>${nota({ tipo: 'alerta', texto: trabalho.erro })}</div>` : ''}
    <div class="acoes">
      ${botao({ rotulo: 'Anexar planta', acao: 'lev-anexar', icone: 'clipe', largo: true })}
      ${botao({ rotulo: 'Escrever as medidas à mão', acao: 'lev-manual', icone: 'lapis', tipo: 'secundario', largo: true })}
    </div>
    ${textoMudo('DXF e PDF do programa de desenho são lidos aqui no aparelho. Foto ou print da planta: a IA lê quando o app está aberto no Claude. DWG: salve como DXF ou PDF.')}
  </div>`);
}

async function telaImagem(ctx) {
  const comIA = await iaDisponivel();
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="imagem">
    ${topo(nomeDoArquivo())}
    ${comIA
    ? html`${nota({ tipo: 'info', texto: 'A IA lê os cômodos e as medidas escritas na planta. Depois você confere tudo numa tabela.' })}
      <div class="acoes">
        ${botao({ rotulo: 'Ler a planta com IA', acao: 'lev-ler-ia', icone: 'olho', largo: true })}
        ${botao({ rotulo: 'Escrever as medidas à mão', acao: 'lev-manual', icone: 'lapis', tipo: 'secundario', largo: true })}
      </div>
      ${textoMudo('A leitura por IA usa Tijolos do app só quando a IA responde.')}`
    : html`<div data-sem-ia>${nota({ tipo: 'info', texto: 'Ler a foto da planta pede a IA, que só existe com o app aberto no Claude. Escreva as medidas à mão: a imagem fica junto.' })}</div>
      <div class="acoes">${botao({ rotulo: 'Escrever as medidas à mão', acao: 'lev-manual', icone: 'lapis', largo: true })}</div>`}
    ${botao({ rotulo: 'Anexar outro arquivo', acao: 'lev-anexar', icone: 'clipe', tipo: 'texto' })}
  </div>`);
}

function entradaNumero(nome, valor, rotulo, classe = '') {
  // Medida em metros com 2 casas ("2,80"); quantidade (portas, janelas) sem casas.
  const inteiro = classe === 'levantamento-qtd';
  const texto = typeof valor !== 'number' || !Number.isFinite(valor) ? String(valor ?? '') : (inteiro ? String(Math.round(valor)) : valor.toFixed(2).replace('.', ','));
  return html`<input class="entrada levantamento-numero ${classe}" type="text" inputmode="decimal" name="${nome}" value="${texto}" aria-label="${rotulo}" autocomplete="off" maxlength="7">`;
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
      ${botao({ rotulo: 'Ver o levantamento', envia: true, icone: 'avancar', largo: true })}
    </form>
    ${botao({ rotulo: 'Começar de novo', acao: 'lev-de-novo', tipo: 'texto', icone: 'voltar' })}
  </div>`);
}

/** O que está escrito na tabela agora (para não perder ao pôr ou tirar um cômodo). */
function lerTabela(raiz) {
  const form = raiz.querySelector('[data-form-levantamento]');
  if (!form) return trabalho.levantamento;
  const v = Object.fromEntries(new FormData(form).entries());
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

async function montarResultado() {
  const lev = trabalho.levantamento;
  const contas = contasDoLevantamento(lev);
  const linhas = servicosDoLevantamento(contas);
  const [composicoes, mes, tabela] = await Promise.all([bases.composicoes(), precos.mesAtual(), precos.tabelaInteira()]);
  const contexto = await bases.contextoDaObra({ padrao: 'medio', tabelaPrecos: { regiao: tabela.regiao, mes } });
  let n = 0;
  const estimativa = montarLivre(linhas, {
    composicoes, novoId: () => `levantamento${(n += 1)}`, hoje: tempo.diaLocal(), agora: tempo.agora(), obra: 'levantamento', contexto, parametros: { padrao: 'medio' },
  });
  const faixa = faixaDosServicos(linhas, { composicoes, contexto, padrao: 'medio', hoje: tempo.diaLocal(), agora: tempo.agora() });
  return { contas, linhas, materiais: materiaisDosItens(estimativa.itens), faixa };
}

const m2 = (v) => `${formatarQuantidade(v)} m²`;

async function telaResultado(ctx) {
  const { contas, materiais, faixa } = await montarResultado();
  const { atual } = await obraAtual().catch(() => ({ atual: null }));
  const obra = atual && atual.obra && atual.obra.situacao !== 'fechada' && atual.obra.exemplo !== true ? atual.obra : null;
  const estimada = (sim) => (sim ? '' : html` ${etiqueta('estimado')}`);
  ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="resultado">
    ${topo(`${contas.comodos.length} ${contas.comodos.length === 1 ? 'cômodo' : 'cômodos'} · ${m2(contas.pisoM2)} de piso · pé-direito ${contas.peDireito.toFixed(2).replace('.', ',')} m`)}
    <div data-quantidades-do-levantamento>${cartao({
    titulo: 'Quantidades',
    selos: selo('estimado', 'estimativa'),
    conteudo: html`${linhaValor('Contrapiso e piso', m2(contas.pisoM2))}
      ${linhaValor(html`Paredes (comprimento)${estimada(contas.paredesMedidas)}`, `${formatarQuantidade(contas.paredesMetros)} m`)}
      ${linhaValor('Alvenaria (parede menos portas e janelas)', m2(contas.alvenariaM2))}
      ${linhaValor('Reboco de dentro', m2(contas.paredeDentroM2))}
      ${linhaValor(html`Reboco e pintura de fora${estimada(contas.contornoMedido)}`, m2(contas.foraM2))}
      ${linhaValor('Azulejo (cozinha, banheiros, serviço)', m2(contas.revestimentoM2))}
      ${linhaValor('Pintura de dentro', m2(contas.pinturaM2))}
      ${linhaValor('Portas', String(contas.portas))}
      ${linhaValor('Janelas', String(contas.janelas))}`,
  })}</div>
    ${faixa.ok ? html`<div data-faixa-do-levantamento>${cartao({
    titulo: 'Quanto custa',
    selos: selo('estimado', 'estimativa'),
    conteudo: html`<p class="numero-grande dinheiro" data-faixa="${faixa.faixa.minimo}-${faixa.faixa.maximo}">${reaisCurtos(faixa.faixa.minimo)} a ${reaisCurtos(faixa.faixa.maximo)}</p>${textoMudo(`${LINHA_DA_ESTIMATIVA} Só os serviços do levantamento (sem fundação, telhado e instalações).`)}`,
  })}</div>` : ''}
    <div data-material-do-levantamento="${materiais.length}">${cartao({
    titulo: 'Material',
    sub: 'Pelas composições do app, padrão médio',
    conteudo: lista(materiais.map((m) => ({ titulo: m.descricao, lado: `${formatarQuantidade(m.quantidade)} ${m.unidade}` }))),
  })}</div>
    ${textoMudo('Estimativa pelas medidas conferidas. Não é projeto.')}
    <div class="acoes">
      ${botao({ rotulo: 'Criar obra com este levantamento', acao: 'lev-criar', icone: 'pa', largo: true })}
      ${obra ? botao({ rotulo: `Atualizar a obra ${obra.nome || ''}`.trim(), acao: 'lev-atualizar', icone: 'plantaComRegua', tipo: 'secundario', largo: true, dados: { obra: obra.id } }) : ''}
      ${botao({ rotulo: 'Corrigir as medidas', acao: 'lev-corrigir', icone: 'lapis', tipo: 'texto', largo: true })}
    </div>
  </div>`);
  trabalho.obraParaAtualizar = obra;
  if (typeof window !== 'undefined' && window.scrollY > 0) window.scrollTo(0, 0);
}

async function telaAtualizar(ctx) {
  const obra = trabalho.obraParaAtualizar;
  const medidas = medidasDoLevantamento(contasDoLevantamento(trabalho.levantamento));
  const { proposta } = await propostaDoLevantamento(obra, medidas);
  const voltar = botao({ rotulo: 'Voltar para o levantamento', acao: 'lev-voltar-resultado', tipo: 'texto', icone: 'voltar' });
  if (!proposta.ok) {
    ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="atualizar">${topo(obra.nome || '')}${nota({ tipo: 'alerta', texto: proposta.texto })}${voltar}</div>`);
    return;
  }
  const { mudam, naoMudam } = proposta;
  const grupos = gruposDaProposta(mudam).map((g) => html`<div class="revisoes-grupo-planta" data-grupo="${g.chave}">
    <p class="rotulo">${[g.etapaNome, g.localNome].filter(Boolean).join(' · ')}</p>
    <p class="mudo pequeno">${textoDaBase(g.base, { peDireito: medidas.peDireito }).replace(/pela planta/g, 'pelo levantamento')}</p>
    ${lista(g.linhas.map((l) => linhaDoItem(l, { vePrecos: false })))}
  </div>`);
  ctx.mostrar(html`<div class="pilha levantamento revisoes" data-levantamento="atualizar" data-mudam="${mudam.length}">
    ${topo(`Atualizar a obra ${obra.nome || ''}`.trim())}
    ${nota({ tipo: 'info', texto: 'Nada muda até você tocar em "Aplicar como ajuste". Item confirmado pelo profissional não muda.' })}
    <div class="pilha-p" data-muda="${mudam.length}">
      <p class="rotulo">Muda (${mudam.length} ${mudam.length === 1 ? 'item' : 'itens'})</p>
      ${mudam.length ? grupos : html`<p class="mudo">O levantamento não muda nenhuma quantidade desta obra.</p>`}
    </div>
    ${blocoDoNaoMudou(naoMudam)}
    ${mudam.length ? html`<div class="acoes">${botao({ rotulo: 'Aplicar como ajuste', acao: 'lev-aplicar', icone: 'certo', largo: true })}</div>
      ${textoMudo('Vira um ajuste no histórico das revisões, valendo na hora, com a planta anexada junto.')}` : ''}
    ${voltar}
  </div>`);
  trabalho.mostradas = mudancasDaProposta(proposta);
}

// ───────────────────────── a rota ─────────────────────────

async function renderLevantamento(ctx) {
  if (trabalho.passo === 'ler') {
    ctx.mostrar(html`<div class="pilha levantamento" data-levantamento="lendo">${topo(nomeDoArquivo())}<p class="mudo" aria-live="polite">Lendo a planta…</p></div>`);
    try {
      await lerArquivo(trabalho.arquivo);
    } catch (erro) {
      console.warn('A planta não abriu:', erro && erro.message ? erro.message : erro);
      trabalho.erro = 'Não deu para abrir este arquivo. Tente outro, ou escreva as medidas à mão.';
      trabalho.passo = 'anexar';
    }
  }
  ctx.acoes({
    'lev-anexar': () => anexarPlanta(() => ctx.atualizar()),
    'lev-manual': () => {
      trabalho.levantamento = levantamentoVazio();
      trabalho.levantamento.comodos = [{ nome: 'Sala', largura: '', comprimento: '' }];
      trabalho.avisos = [];
      trabalho.tamanhos = null;
      trabalho.passo = 'conferir';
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
    'lev-conferir': (form, evento, valores) => {
      const bruto = levantamentoDosValores(valores);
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
      trabalho.levantamento = { ...levantamento, origem: trabalho.levantamento.origem };
      trabalho.passo = 'resultado';
      ctx.atualizar();
    },
    'lev-corrigir': () => {
      trabalho.passo = 'conferir';
      ctx.atualizar();
    },
    'lev-ler-ia': async () => {
      const r = await permissoes.lerComIA({ motivo: 'Levantamento pela planta' }, () => ia.lerPlantaDaFoto(trabalho.arquivo));
      if (!r.ok) return;
      const resposta = r.resposta;
      if (!resposta || !resposta.ok) {
        if (resposta && !resposta.cancelado && resposta.aviso) aviso(resposta.aviso, { tipo: 'erro' });
        return;
      }
      trabalho.levantamento = resposta.levantamento;
      trabalho.avisos = resposta.aviso ? [resposta.aviso] : [];
      trabalho.passo = 'conferir';
      ctx.atualizar();
    },
    'lev-criar': async () => {
      if (!ctx.conta) {
        aviso('Entre na sua conta para criar a obra.', { tipo: 'erro' });
        return;
      }
      const contas = contasDoLevantamento(trabalho.levantamento);
      let arquivoId = null;
      if (trabalho.arquivo instanceof Blob && trabalho.arquivo.size > 0) {
        arquivoId = await dados.gravarArquivo(trabalho.arquivo, { nome: String(trabalho.arquivo.name || 'planta') });
      }
      const lugar = await perfil.lugarDoPerfilAgora().catch(() => ({}));
      const feito = await obras.criarObraLivre({
        conta: ctx.conta,
        nome: 'Obra pelo levantamento da planta',
        padrao: 'medio',
        frase: `levantamento pela planta: ${contas.comodos.length} cômodos, ${formatarQuantidade(contas.pisoM2)} m²`,
        linhas: servicosDoLevantamento(contas),
        arquivo: arquivoId,
        historico: 'levantamento',
        ...lugar,
      });
      if (!feito.ok) {
        if (arquivoId) await dados.apagarArquivo(arquivoId);
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        return;
      }
      perfil.avisarObraCriada(feito.obra);
      trabalho = novo();
      aviso(`Obra criada com ${formatarQuantidade(feito.estimativa.itens.length)} itens estimados.`, { tipo: 'ok' });
      ctx.ir(`obra-${feito.obra.id}`);
    },
    'lev-atualizar': () => {
      if (!trabalho.obraParaAtualizar) return;
      trabalho.passo = 'atualizar';
      ctx.atualizar();
    },
    'lev-voltar-resultado': () => {
      trabalho.passo = 'resultado';
      ctx.atualizar();
    },
    'lev-aplicar': async () => {
      const obra = trabalho.obraParaAtualizar;
      const quantas = (trabalho.mostradas || []).length;
      const sim = await confirmar({
        titulo: 'Aplicar como ajuste?',
        texto: `${quantas} ${quantas === 1 ? 'quantidade muda' : 'quantidades mudam'} na hora, num ajuste só, pelo levantamento da planta.`,
        sim: 'Aplicar',
      });
      if (!sim) return;
      const medidas = medidasDoLevantamento(contasDoLevantamento(trabalho.levantamento));
      const r = await aplicarPeloLevantamento({ obra, medidas, arquivo: trabalho.arquivo, conferir: trabalho.mostradas });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        if (r.recalcular) ctx.atualizar();
        return;
      }
      aviso(`Ajuste gravado: ${r.quantos} ${r.quantos === 1 ? 'quantidade mudou' : 'quantidades mudaram'}.`, { tipo: 'ok' });
      trabalho = novo();
      ctx.ir(rotaDaRevisao(obra.id, r.revisao.id) || `obra-${obra.id}-revisoes`);
    },
  });
  if (trabalho.passo === 'imagem') return telaImagem(ctx);
  if (trabalho.passo === 'conferir' && trabalho.levantamento) return telaConferir(ctx);
  if (trabalho.passo === 'resultado' && trabalho.levantamento) return telaResultado(ctx);
  if (trabalho.passo === 'atualizar' && trabalho.obraParaAtualizar) return telaAtualizar(ctx);
  return telaAnexar(ctx);
}

export const rotas = [
  { padrao: /^levantamento$/, titulo: 'Levantamento pela planta', simulado: false, exemplo: false, render: renderLevantamento },
];

// Para a conferência das telas: o texto do aviso de conferir.
export { TEXTO_CONFIRA };
