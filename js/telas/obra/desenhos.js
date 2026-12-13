// Desenhos do estudo (parte 3 do 3D): rota obra-<id>-desenhos (e obra-<id>-desenhos-<desenho>, que abre num desenho).
//
// O conjunto de desenhos de ESTUDO que sai da planta escolhida e do mesmo modelo do 3D: a planta baixa com os códigos
// das esquadrias e as linhas dos cortes (uma por pavimento), as quatro fachadas, os cortes AA e BB, a planta de
// cobertura, a implantação (o lote só quando a obra tem as medidas do terreno; o norte não aparece, a obra não tem),
// o quadro de esquadrias e a planta com layout. A regra é pura (js/nucleo/desenhos*.js, cortes.js, fachadas.js,
// esquadrias.js); esta tela só mostra e monta os arquivos.
//
// Custo: nenhum novo. Os desenhos fazem parte da planta completa: aparecem quando ela já foi liberada (a mesma porta
// da tela da planta, ação 'projeto', uma vez por obra) e a obra tem a opção escolhida com as medidas de agora.
// Quem VÊ: todo papel que vê a obra (como a planta completa). Quem gera arquivos: titular e consultor.
// Arquivos: PDF (todos, uma folha por desenho, na escala que cabe), SVG (o desenho aberto) e DXF (fachadas, cortes,
// cobertura e implantação, cada um na sua camada). Primeiro "Gerar", depois "Enviar ou salvar".
// Todo desenho leva o carimbo com a obra, o nome do desenho, a data, a escala (ou "sem escala") e a nota fixa
// AVISO_DOS_DESENHOS; o que é número de estrutura leva TEXTO_DO_ESTUDO.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as tempo from '../../tempo.js';
import * as sessao from '../../sessao.js';
import { plantaSeAplica, gerarPlantas, assinaturaDaOpcao } from '../../nucleo/planta.js';
import { receita3d } from '../../nucleo/obra-3d.js';
import { AVISO_DOS_DESENHOS, modeloDoEstudo } from '../../nucleo/desenhos-base.js';
import {
  desenhosDoEstudo, desenhosParaDxf, dxfDosDesenhos, nomeDoArquivoDosDesenhos, svgDoDesenho,
} from '../../nucleo/desenhos.js';
import { desenharPdfDosDesenhos } from '../../nucleo/desenhos-pdf.js';
import { carregarJsPdf, faixaDoPdf } from '../../pdf.js';
import { ASSINATURA } from '../../marca.js';
import { entregarArquivo } from '../../compartilhar.js';
import {
  html, cru, botao, botaoIcone, nota, secao, vazio, data as dataNaTela, dataHora as dataHoraNaTela,
} from '../../ui.js';
import { rotaDaObra } from './comum.js';
import {
  arquitetonicaLiberada, entradaParaPlanta, assinaturaDaEntrada, ligarVisor, rotaDaPlanta, dataDoPdf, idDoPdf,
} from './planta.js';
import { entradaDaObra3d } from './planta3d.js';

/** O desenho no endereço: o id sem hífen ("fachada-frente" vira "fachadafrente"). */
export function desenhoNaRota(id) {
  return String(id || '').replace(/[^a-z0-9]/g, '');
}

/** A rota dos desenhos (com o desenho a abrir, quando vier). */
export function rotaDosDesenhos(obraId, desenho = '') {
  return rotaDaObra(obraId, desenho ? `desenhos-${desenhoNaRota(desenho)}` : 'desenhos');
}

/** O que cada grupo de desenhos tem (para a lista da tela da planta, sem montar nada). */
export const GRUPOS_DOS_DESENHOS = Object.freeze([
  Object.freeze({ id: 'planta-0', nome: 'Planta baixa com esquadrias e cortes' }),
  Object.freeze({ id: 'fachada-frente', nome: 'Fachadas: frente, fundos e laterais' }),
  Object.freeze({ id: 'corte-aa', nome: 'Cortes AA e BB' }),
  Object.freeze({ id: 'cobertura', nome: 'Planta de cobertura' }),
  Object.freeze({ id: 'implantacao', nome: 'Implantação' }),
  Object.freeze({ id: 'esquadrias', nome: 'Quadro de esquadrias' }),
  Object.freeze({ id: 'layout-0', nome: 'Planta com layout' }),
]);

/**
 * O bloco "Desenhos do estudo" da tela da planta (só com a planta completa liberada): a lista e o botão que abre.
 * @param {string} obraId
 */
export function blocoDosDesenhosNaPlanta(obraId) {
  return html`<div class="pilha-p" data-desenhos-na-planta>
    <p class="mudo pequeno">Fachadas, cortes, cobertura, implantação e o quadro de esquadrias, do mesmo modelo do 3D. ${AVISO_DOS_DESENHOS}</p>
    <ul class="lista-simples" data-desenhos-lista>
      ${GRUPOS_DOS_DESENHOS.map((g) => html`<li><a href="#${rotaDosDesenhos(obraId, g.id)}" data-desenho-link="${g.id}">${g.nome}</a></li>`)}
    </ul>
    ${botao({ rotulo: 'Abrir os desenhos do estudo', href: `#${rotaDosDesenhos(obraId)}`, tipo: 'secundario', icone: 'fachadaComCorte', largo: true, dados: { caminho: 'desenhos' } })}
  </div>`;
}

function tipoDaObra(obra) {
  return String((obra && (obra.tipo || (obra.parametros && obra.parametros.tipo))) || '');
}

// estado da visita (por obra): o desenho aberto, o zoom de cada um, os arquivos prontos e os desenhos montados
const ESTADOS = new Map();
function estadoDe(obraId) {
  if (!ESTADOS.has(obraId)) ESTADOS.set(obraId, { aberto: '', vistas: new Map(), prontos: {}, chave: '', lista: null });
  return ESTADOS.get(obraId);
}

/** A opção escolhida com as medidas de agora (a mesma conta da tela da planta). null quando falta ou mudou. */
function opcaoDeAgora(obra, entrada) {
  const guardada = obra.planta && obra.planta.opcao && Array.isArray(obra.planta.opcao.pavimentos) ? obra.planta : null;
  if (!guardada) return { opcao: null, mudou: false };
  if (guardada.assinatura && guardada.assinatura !== assinaturaDaEntrada(entrada)) return { opcao: null, mudou: true };
  let opcao = guardada.opcao;
  try {
    const deNovo = gerarPlantas(entrada, guardada.preferencias || {}).opcoes.find((x) => x.id === guardada.opcao.id);
    if (deNovo && assinaturaDaOpcao(deNovo) === guardada.opcao.assinatura) opcao = deNovo;
  } catch {
    opcao = guardada.opcao;
  }
  return { opcao, mudou: false };
}

function semDesenhos(ctx, obraId, texto) {
  ctx.mostrar(html`<div class="desenhos-tela pilha" data-desenhos-sem>${vazio({
    icone: 'fachadaComCorte',
    titulo: 'Desenhos do estudo',
    texto,
    acoes: botao({ rotulo: 'Ir para a planta', href: `#${rotaDaPlanta(obraId)}`, tipo: 'secundario', icone: 'compasso' }),
  })}</div>`);
}

function linhaDoPronto(chave, pronto) {
  return html`<div data-arquivo-pronto="${chave}">${nota({ tipo: 'ok', texto: `Arquivo pronto: ${pronto.nome}` })}</div>`;
}
function botaoDeEnviar(chave) {
  return botao({ rotulo: 'Enviar ou salvar o arquivo', acao: 'desenhos-enviar', icone: 'compartilhar', largo: true, dados: { arquivo: chave } });
}
function blocoDeArquivo(chave, rotulo, icone, pronto) {
  return html`<div class="planta-arquivo" data-arquivo="${chave}">
    ${pronto ? botaoDeEnviar(chave) : botao({ rotulo, acao: 'desenhos-gerar', icone, tipo: 'secundario', largo: true, dados: { arquivo: chave } })}
    <div data-estado-do-arquivo role="status" aria-live="polite">${pronto ? linhaDoPronto(chave, pronto) : ''}</div>
  </div>`;
}

/**
 * A tela dos desenhos do estudo.
 * @param {object} ctx
 * @param {string} obraId
 * @param {string} [qual] o desenho a abrir (id de desenhosDoEstudo sem hífen, desenhoNaRota)
 */
export async function renderDesenhos(ctx, obraId, qual) {
  ctx.observar(['obras', 'locais', 'tijolos', 'itens', 'etapas']);
  const obra = ctx.obra;
  if (!obra) return;
  const tipo = tipoDaObra(obra);
  const aplica = plantaSeAplica(tipo);
  if (!aplica.aplica) {
    semDesenhos(ctx, obraId, aplica.motivo);
    return;
  }
  const [modeloDaObra, locais, liberada] = await Promise.all([
    bases.modelo(tipo).catch(() => null),
    dados.listar('locais', { obra: obraId }),
    arquitetonicaLiberada(obra),
  ]);
  if (!liberada) {
    semDesenhos(ctx, obraId, 'Os desenhos do estudo fazem parte da planta completa. Libere a planta completa na tela da planta para ver.');
    return;
  }
  const entrada = entradaParaPlanta(obra, modeloDaObra, locais);
  const { opcao, mudou } = opcaoDeAgora(obra, entrada);
  if (!opcao) {
    semDesenhos(ctx, obraId, mudou
      ? 'As medidas da obra mudaram depois da escolha da planta. Escolha a opção de novo na tela da planta.'
      : 'Escolha uma opção de planta primeiro: os desenhos saem dela.');
    return;
  }

  const e = estadoDe(obraId);
  const gere = ctx.papel === 'titular' || ctx.papel === 'consultor';
  const hoje = dataNaTela(tempo.agora());
  const nomeDaObra = String(obra.nome || 'Obra');
  const entrada3d = await entradaDaObra3d(obra, { opcao });
  const chave = JSON.stringify([opcao.assinatura || opcao.id, entrada3d.chave, nomeDaObra]);
  if (e.chave !== chave || !e.lista) {
    const cena = receita3d(tipo, entrada3d.parametros, {
      modelo: entrada3d.modelo, orcamento: entrada3d.orcamento, opcao: entrada3d.opcao, lazer: entrada3d.lazer,
    });
    const modelo = modeloDoEstudo({ opcao, cena: cena && Array.isArray(cena.pecas) ? cena : null, tipo, nomeDaObra });
    e.lista = modelo ? desenhosDoEstudo(modelo) : [];
    e.chave = chave;
    e.prontos = {};
  }
  const lista = e.lista;
  if (!lista.length) {
    semDesenhos(ctx, obraId, 'Não deu para montar os desenhos desta planta.');
    return;
  }
  // cada desenho tem o seu endereço (a lista abaixo são links): o da rota é o aberto
  const daRota = qual ? lista.find((x) => desenhoNaRota(x.id) === qual) : null;
  if (daRota) e.aberto = daRota.id;
  if (!lista.some((d) => d.id === e.aberto)) e.aberto = lista[0].id;
  const d = lista.find((x) => x.id === e.aberto);
  const svg = svgDoDesenho(d, { obra: nomeDaObra, data: hoje });

  const escolha = html`<div class="planta-chips desenhos-escolha" role="group" aria-label="Qual desenho" data-desenhos-escolha>
    ${lista.map((x) => html`<a class="chip planta-chip" href="#${rotaDosDesenhos(obraId, x.id)}"${x.id === d.id ? cru(' aria-current="page"') : ''} data-desenho="${x.id}">${x.nome}</a>`)}
  </div>`;
  const visor = html`<div class="planta-completa" data-planta-completa>
    <div class="planta-visor" data-planta-visor data-andar="${d.id}" data-zoom="100">
      <div class="planta-visor-desenho" data-visor-desenho>${cru(svg)}</div>
    </div>
    <div class="planta-visor-botoes" data-visor-botoes>
      ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
      ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
      ${botao({ rotulo: 'Ajustar à tela', acao: 'ajustar', tipo: 'secundario' })}
    </div>
    <p class="mudo pequeno">Dois dedos aproximam; um dedo arrasta o desenho.</p>
  </div>`;
  const pronto = (k) => e.prontos[k];
  const arquivos = gere ? html`<div class="pilha-p" data-desenhos-arquivos>
    <p class="mudo pequeno">Primeiro o app monta o arquivo; depois você envia ou salva. O PDF tem uma folha por desenho; o DXF leva fachadas, cortes, cobertura e implantação, cada um na sua camada.</p>
    ${blocoDeArquivo('pdf', 'Gerar PDF com todos os desenhos', 'documento', pronto('pdf'))}
    ${blocoDeArquivo(`svg-${d.id}`, 'Gerar SVG deste desenho', 'camera', pronto(`svg-${d.id}`))}
    ${blocoDeArquivo('dxf', 'Gerar DXF (para o computador)', 'baixar', pronto('dxf'))}
  </div>` : html`<p class="mudo pequeno" data-so-quem-gere>Só o titular e o consultor geram os arquivos dos desenhos.</p>`;

  ctx.mostrar(html`<div class="desenhos-tela planta-tela pilha" data-desenhos-tela>
    <div data-aviso-dos-desenhos>${nota({ tipo: 'info', texto: AVISO_DOS_DESENHOS })}</div>
    <p class="forte">Opção ${opcao.id}${opcao.nome ? `: ${opcao.nome}` : ''}</p>
    ${secao('Desenhos do estudo', html`<div class="pilha-p">${escolha}${visor}</div>`, '', 'fachadaComCorte')}
    ${secao('Arquivos', arquivos)}
    ${botao({ rotulo: 'Voltar para a planta', href: `#${rotaDaPlanta(obraId)}`, tipo: 'secundario', icone: 'voltar', largo: true })}
  </div>`);

  const visorLigado = ligarVisor(ctx.raiz, e);
  if (visorLigado) ctx.aoSair(() => visorLigado.parar());

  const fazerArquivo = async (k) => {
    const dia = tempo.diaLocal();
    if (k === 'pdf') {
      const JsPdf = await carregarJsPdf();
      const quando = dataHoraNaTela(tempo.agora());
      const r = desenharPdfDosDesenhos(JsPdf, lista, {
        obra: nomeDaObra, data: hoje, quando, faixa: faixaDoPdf(false), simulado: sessao.emVerComo(), assinatura: ASSINATURA,
        criacao: dataDoPdf(tempo.data()), id: idDoPdf(`desenhos|${chave}|${hoje}`),
      });
      return { blob: r.doc.output('blob'), nome: nomeDoArquivoDosDesenhos('pdf', { dia }) };
    }
    if (k === 'dxf') {
      const texto = dxfDosDesenhos(desenhosParaDxf(lista), { obra: nomeDaObra, data: hoje });
      return { blob: new Blob([texto], { type: 'application/dxf' }), nome: nomeDoArquivoDosDesenhos('dxf', { dia }) };
    }
    const id = k.slice(4);
    const desenho = lista.find((x) => x.id === id) || d;
    const texto = svgDoDesenho(desenho, { obra: nomeDaObra, data: hoje });
    return { blob: new Blob([texto], { type: 'image/svg+xml' }), nome: nomeDoArquivoDosDesenhos('svg', { dia, desenho: desenho.id }) };
  };

  ctx.acoes({
    afastar: () => { if (visorLigado) visorLigado.zoom('menos'); },
    aproximar: () => { if (visorLigado) visorLigado.zoom('mais'); },
    ajustar: () => { if (visorLigado) visorLigado.zoom('ajustar'); },
    'desenhos-gerar': async (el) => {
      if (!gere) return;
      const k = el.dataset.arquivo;
      const bloco = () => ctx.raiz.querySelector(`[data-arquivo="${k}"]`);
      const lugar = () => (bloco() ? bloco().querySelector('[data-estado-do-arquivo]') : null);
      el.disabled = true;
      if (lugar()) lugar().innerHTML = nota({ tipo: 'info', texto: 'Montando o arquivo…' }).toString();
      try {
        e.prontos[k] = await fazerArquivo(k);
      } catch (erro) {
        console.error('Erro ao montar o arquivo dos desenhos:', erro);
        const gerar = bloco() && bloco().querySelector('[data-acao=desenhos-gerar]');
        if (gerar) gerar.disabled = false;
        if (lugar()) lugar().innerHTML = nota({ tipo: 'perigo', texto: 'Não deu para montar o arquivo. Tente de novo.' }).toString();
        return;
      }
      const agora = bloco();
      if (!agora) return;
      agora.querySelector('[data-estado-do-arquivo]').innerHTML = linhaDoPronto(k, e.prontos[k]).toString();
      const gerar = agora.querySelector('[data-acao=desenhos-gerar]');
      if (gerar) gerar.outerHTML = botaoDeEnviar(k).toString();
      const enviar = agora.querySelector('[data-acao=desenhos-enviar]');
      if (enviar) enviar.focus({ preventScroll: true });
    },
    'desenhos-enviar': async (el) => {
      const k = el.dataset.arquivo;
      const p = e.prontos[k];
      if (!p) return;
      const r = await entregarArquivo({ blob: p.blob, nome: p.nome, titulo: 'Desenhos do estudo', avisar: false });
      const lugar = ctx.raiz.querySelector(`[data-arquivo="${k}"] [data-estado-do-arquivo]`);
      if (!lugar) return;
      if (r.como === 'indisponivel') {
        lugar.innerHTML = html`<div data-arquivo-nao-saiu>${nota({ tipo: 'perigo', titulo: 'O arquivo não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui.' })}</div>`.toString();
      } else if (r.como !== 'desistiu') {
        const texto = r.zip ? r.texto : (r.como === 'baixado' ? 'Arquivo salvo.' : 'Arquivo enviado.');
        lugar.innerHTML = html`<div data-arquivo-entregue="${k}"${r.zip ? cru(' data-em-zip') : ''}>${nota({ tipo: 'ok', texto })}</div>`.toString();
      }
    },
  });
}

/** As rotas desta área (registradas pela lista de rotas da obra, js/telas/obra.js). */
export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-desenhos$/, titulo: 'Desenhos do estudo', simulado: false, exemplo: false, render: renderDesenhos },
  // o mesmo, já aberto num desenho (os links da lista e da tela da planta)
  { padrao: /^obra-([a-z0-9]+)-desenhos-([a-z0-9]+)$/, titulo: 'Desenhos do estudo', simulado: false, exemplo: false, render: renderDesenhos },
];

