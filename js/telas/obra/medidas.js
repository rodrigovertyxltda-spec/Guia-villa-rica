// Medidas de terreno e de construção na tela de confirmação ("Criar obra"), os avisos de tamanho e as linhas de
// medidas da planilha. O terreno nunca vira área construída: a estimativa usa só a área da construção.
// As contas ficam em js/nucleo/estimador.js (avisosDasMedidas, completar); aqui é só tela.
//
// Para usar em outra tela de confirmação (ex.: nova obra na mesma casa):
//   const corpo = html`${duvidaDeMedida(leitura)}${blocosDeMedidas(leitura)}
//     ${leitura.campos.filter((d) => !camposDosBlocos(leitura.modelo).has(d.campo)).map((d) => campoDoModelo(d, leitura))}
//     ${caixaDeAvisos(leitura)}`;
//   ctx.acoes({ ...ligarMedidas(ctx, form, leitura), 'terreno-ou-construcao': (el) => { /* guardar a resposta e atualizar */ } });

import * as obras from '../../obras.js';
import { ROTULOS } from '../../nucleo/modelo.js';
import { avisosDasMedidas, RESUMO_DOS_TIPOS } from '../../nucleo/estimador.js';
import { formatarQuantidade, lerQuantidade } from '../../nucleo/dinheiro.js';
import { html, cru, botao, campo, nota } from '../../ui.js';
import { botaoDuvida, linhaComDuvida, campoComDuvida } from '../duvida.js';

/** Número para o campo da tela: vírgula decimal, até duas casas ("12,5"). Vazio quando não é número. */
export function numeroDeTela(valor) {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '';
  return String(Number(valor.toFixed(2))).replace('.', ',');
}

/** Medida para ler na tela: uma casa decimal, vírgula ("94,7"). */
export function medidaDeTela(valor) {
  return formatarQuantidade(Number(valor), 1);
}

function blocosDoModelo(modelo) {
  const { terreno = null, construcao = null } = modelo?.medidas || {};
  return { terreno, construcao };
}

/** Campos do modelo que a tela mostra dentro dos blocos "Terreno" e "Construção" (não se repetem fora). */
export function camposDosBlocos(modelo) {
  const { terreno, construcao } = blocosDoModelo(modelo);
  return new Set([
    ...(terreno ? [terreno.largura, terreno.comprimento, terreno.area] : []),
    ...(construcao ? [construcao.largura, construcao.comprimento, construcao.area, construcao.andares] : []),
    ...camposDosComodos(modelo).map((c) => c.campo),
  ].filter(Boolean));
}

/** Campos do modelo com grupo "comodos" (suítes, lavabos, vagas, varanda, escritório…). */
function camposDosComodos(modelo) {
  return (modelo?.campos || []).filter((c) => c.grupo === 'comodos');
}

/**
 * Os parâmetros que vão para obras.criarObra, a partir dos valores do formulário (lerFormulario): campo vazio não vai,
 * e cômodo opcional sem marcar também não (não manda 0 nem false: fica de fora, como se não existisse).
 * @param {Record<string, unknown>} valores
 * @param {object|null} modelo
 */
export function parametrosDoFormulario(valores, modelo) {
  const parametros = { tipo: valores.tipo };
  const definicao = (nome) => (modelo?.campos || []).find((c) => c.campo === nome);
  for (const [chave, valor] of Object.entries(valores)) {
    if (!chave.startsWith('p-')) continue;
    const nome = chave.slice(2);
    if (valor === '' || valor === null || valor === undefined) continue;
    const def = definicao(nome);
    // "padraoDe" (a churrasqueira da casa segue a área gourmet): o "não" marcado vai, senão a área gourmet traria de volta
    if (valor === false && def && def.opcional === true && def.padrao === undefined && !def.padraoDe) continue;
    parametros[nome] = valor;
  }
  return parametros;
}

// O campo veio da frase (ou da IA) e não do valor inicial do modelo.
function veioDaLeitura(leitura, nome) {
  return Object.hasOwn(leitura.lido.entendido || {}, nome) && !leitura.presumido.includes(nome);
}

// Área do bloco que sai de largura × comprimento (e não da frase).
function areaCalculada(leitura, nome) {
  const { terreno, construcao } = blocosDoModelo(leitura.modelo);
  for (const bloco of [terreno, construcao]) {
    if (bloco && bloco.area === nome && leitura.parametros[bloco.largura] > 0 && leitura.parametros[bloco.comprimento] > 0) return bloco;
  }
  return null;
}

// O comprimento do muro (ou da cerca) que saiu do perímetro do terreno: a frase não diz esse número, a conta diz.
function dicaDoPerimetro(leitura) {
  const { terreno } = blocosDoModelo(leitura.modelo);
  const largura = terreno && leitura.parametros[terreno.largura];
  const comprimento = terreno && leitura.parametros[terreno.comprimento];
  if (!(largura > 0 && comprimento > 0)) return '';
  return `Perímetro do terreno: 2 × (${medidaDeTela(largura)} + ${medidaDeTela(comprimento)}) = ${medidaDeTela(2 * (largura + comprimento))} m. Confira.`;
}

// O botão de dúvida de alguns campos do modelo (conferência de 07/12/2026: "o que é padrão médio" e "como meço a
// parede" não tinham botão em lugar nenhum). A chave é a de um assunto de dados/ajuda.json.
const DUVIDA_DO_CAMPO = Object.freeze({
  padrao: Object.freeze({ chave: 'calc-padrao', rotulo: 'o padrão de acabamento' }),
  peDireito: Object.freeze({ chave: 'medir-parede', rotulo: 'medir a parede' }),
  altura: Object.freeze({ chave: 'medir-parede', rotulo: 'medir a altura' }),
});

/** Os campos do modelo que ganham o botão de dúvida, com o assunto (para js/telas/duvida.js, ONDE_ENTRA). */
export function duvidaDoCampo(campo) {
  return Object.hasOwn(DUVIDA_DO_CAMPO, campo) ? DUVIDA_DO_CAMPO[campo] : null;
}

/**
 * Um campo do modelo na tela de confirmação, com a dica de onde o valor veio (e o botão de dúvida, nos campos de
 * DUVIDA_DO_CAMPO).
 * @param {object} def campo do modelo
 * @param {import('../../obras.js').Leitura} leitura
 * @param {{rotulo?: string}} [extra]
 */
export function campoDoModelo(def, leitura, extra = {}) {
  const trecho = campoDoModeloSemDuvida(def, leitura, extra);
  const duvida = def.tipo !== 'sim-nao' ? duvidaDoCampo(def.campo) : null;
  return duvida ? campoComDuvida(trecho, duvida.chave, { rotulo: duvida.rotulo }) : trecho;
}

function campoDoModeloSemDuvida(def, leitura, extra) {
  const nome = `p-${def.campo}`;
  const valor = leitura.parametros[def.campo];
  const pergunta = leitura.lido.perguntas.find((p) => p.campo === def.campo);
  const faltou = leitura.faltou.includes(def.campo);
  const daIa = leitura.lido.origem === 'ia';
  const daCalculadora = leitura.lido.origem === 'calculadora';
  const veioDaFrase = veioDaLeitura(leitura, def.campo);
  // Número da frase fora da faixa do modelo: a tela diz o que a frase dizia e a faixa, nunca "Lido da sua frase."
  const ajustado = veioDaFrase && (leitura.ajustado || []).includes(def.campo);
  const unidade = def.unidade ? ` ${def.unidade}` : '';
  const calculada = !veioDaFrase && areaCalculada(leitura, def.campo);
  const doPerimetro = (leitura.medidasPresumidas || {})[def.campo] === 'perimetro' && dicaDoPerimetro(leitura);
  // O número veio de uma resposta do "Detalhar a obra" (o pé-direito "Alto: 3,20 m"): se a pessoa mudar aqui, vale o
  // número daqui (obras.criarObra tira a resposta que não bate).
  const doDetalhar = leitura.doDetalhar && Object.hasOwn(leitura.doDetalhar, def.campo) ? leitura.doDetalhar[def.campo] : null;
  let dica;
  if (faltou) dica = 'O app não achou na frase. Informe para continuar.';
  else if (doDetalhar) dica = `Da sua resposta no "Detalhar a obra"${doDetalhar.rotulo ? ` (${doDetalhar.rotulo})` : ''}. Mudou aqui, vale o número daqui.`;
  else if (doPerimetro && !(leitura.ajustado || []).includes(def.campo)) dica = doPerimetro;
  else if (ajustado) dica = `${daIa ? 'A IA leu' : (daCalculadora ? 'A calculadora tinha' : 'Sua frase dizia')} ${numeroDeTela(leitura.lido.entendido[def.campo])}${unidade}, mas ${obras.faixaDoCampo(def)}. Confira.`;
  else if (veioDaFrase) dica = daIa ? 'Lido pela IA, confira.' : (daCalculadora ? 'Da calculadora.' : 'Lido da sua frase.');
  else if (calculada) dica = calculada.andares ? 'Térreo vezes os andares. Confira.' : 'Largura vezes comprimento. Confira.';
  else if (def.opcional && valor === undefined) dica = '';
  else dica = 'Valor inicial do app. Confira.';
  if (def.tipo === 'sim-nao') {
    const caixa = campo({ rotulo: def.rotulo, nome, tipo: 'checkbox', marcado: valor === true });
    return doDetalhar ? html`${caixa}<p class="campo-dica" data-do-detalhar="${def.campo}">${dica}</p>` : caixa;
  }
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
  const entrada = campo({
    rotulo: faltou && pergunta ? pergunta.texto : (extra.rotulo || `${def.rotulo}${def.unidade ? ` (${def.unidade})` : ''}`),
    nome,
    valor: numeroDeTela(valor),
    modo: def.tipo === 'inteiro' ? 'numeric' : 'decimal',
    obrigatorio: def.obrigatorio === true,
    maximo: 12,
    ...(dica ? { dica } : {}),
  });
  return doDetalhar ? html`<div data-do-detalhar="${def.campo}">${entrada}</div>` : entrada;
}

// ───────────────────────── dúvida: terreno ou construção ─────────────────────────

/** "15 x 25 é o terreno ou a construção?", com dois botões (data-acao="terreno-ou-construcao", data-valor). */
export function duvidaDeMedida(leitura) {
  const duvida = (leitura.duvidas || [])[0];
  if (!duvida) return '';
  return html`<section class="cartao medidas-duvida" data-duvida-de-medida>
    ${linhaComDuvida(html`<p class="forte" data-pergunta-da-duvida>${duvida.texto}</p>`, 'calc-terreno', { rotulo: 'o terreno' })}
    <p class="mudo pequeno">O terreno não entra na área construída. A estimativa usa só a construção.</p>
    <div class="medidas-duvida-acoes">${duvida.opcoes.map((o) => botao({ rotulo: o.rotulo, acao: 'terreno-ou-construcao', tipo: 'secundario', largo: true, dados: { valor: o.valor } }))}</div>
  </section>`;
}

// ───────────────────────── blocos "Terreno" e "Construção" ─────────────────────────

function dicaDoBloco(qual, bloco, leitura) {
  const presumida = (leitura.medidasPresumidas || {})[qual];
  if (presumida === 'maior') return 'O app achou que o maior é o terreno. Confira.';
  if (presumida === 'menor') return 'O app achou que o menor é a construção. Confira.';
  const daIa = leitura.lido.origem === 'ia';
  const daCalculadora = leitura.lido.origem === 'calculadora';
  const lido = [bloco.largura, bloco.comprimento].some((c) => veioDaLeitura(leitura, c));
  const deOnde = lido ? (daIa ? 'Lido pela IA, confira. ' : (daCalculadora ? 'Da calculadora. ' : 'Lido da sua frase. ')) : '';
  if (qual === 'terreno') return `${deOnde}Se souber, informe. O terreno não entra na área construída.`;
  if (bloco.andares) return `${deOnde}Largura vezes comprimento é o térreo. A área construída soma os andares.`;
  return `${deOnde}Largura vezes comprimento dá a área.`;
}

function textoDoResultado(bloco, largura, comprimento) {
  if (!(largura > 0 && comprimento > 0)) return '';
  const area = medidaDeTela(largura * comprimento);
  return bloco.andares ? `Térreo: ${area} m²` : `= ${area} m²`;
}

function blocoDeMedidas(qual, leitura) {
  const bloco = blocosDoModelo(leitura.modelo)[qual];
  if (!bloco) return '';
  const p = leitura.parametros;
  const def = (nome) => leitura.campos.find((c) => c.campo === nome);
  const largura = p[bloco.largura];
  const comprimento = p[bloco.comprimento];
  // Só com a área (ex.: "casa de 80 m²"), o bloco abre no "sei só a área"; a pessoa pode voltar para os lados.
  const soArea = !(largura > 0) && !(comprimento > 0) && p[bloco.area] > 0;
  const lado = (nome, rotulo) => campo({ rotulo, nome: `p-${nome}`, valor: numeroDeTela(p[nome]), modo: 'decimal', maximo: 12 });
  const perimetro = qual === 'terreno' && leitura.modelo.medidas.perimetro;
  return html`<fieldset class="medidas-bloco" data-bloco="${qual}"${soArea ? cru(' data-so-area') : ''}>
    <legend class="medidas-titulo">${qual === 'terreno' ? 'Terreno' : 'Construção'}${qual === 'terreno' ? html` <span class="mudo">(opcional)</span>` : ''}${qual === 'terreno' ? botaoDuvida('calc-terreno', { rotulo: 'o terreno' }) : botaoDuvida('calc-medidas', { rotulo: 'as medidas da construção' })}</legend>
    <p class="campo-dica" data-dica-do-bloco>${dicaDoBloco(qual, bloco, leitura)}</p>
    <div class="medidas-lados" data-lados${soArea ? cru(' hidden') : ''}>
      ${lado(bloco.largura, 'Largura (m)')}
      <span class="medidas-vezes" aria-hidden="true">×</span>
      ${lado(bloco.comprimento, 'Comprimento (m)')}
    </div>
    <output class="medidas-resultado" data-resultado aria-live="polite"${soArea ? cru(' hidden') : ''}>${textoDoResultado(bloco, largura, comprimento)}</output>
    ${bloco.andares && def(bloco.andares) ? campoDoModelo(def(bloco.andares), leitura) : ''}
    ${def(bloco.area) ? campoDoModelo(def(bloco.area), leitura) : ''}
    ${botao({ rotulo: soArea ? 'Informar largura e comprimento' : 'Sei só a área', acao: 'so-a-area', tipo: 'texto', dados: { qual } })}
    ${perimetro ? html`<div class="medidas-perimetro" data-perimetro-do-terreno hidden>
      <p>Perímetro do terreno: <strong data-perimetro></strong></p>
      ${botao({ rotulo: 'Usar no comprimento', acao: 'usar-perimetro', tipo: 'secundario' })}
    </div>` : ''}
  </fieldset>`;
}

/**
 * Os blocos "Terreno" e "Construção" do modelo e o bloco "Cômodos (opcional)" (vazio quando o modelo não tem nada
 * disso).
 */
export function blocosDeMedidas(leitura) {
  if (!leitura?.modelo) return '';
  const medidas = leitura.modelo.medidas ? html`${blocoDeMedidas('terreno', leitura)}${blocoDeMedidas('construcao', leitura)}` : '';
  return html`${medidas}${blocoDeComodos(leitura)}`;
}

/** "Cômodos (opcional)": caixas de marcar para o que a casa tem e número para suítes, lavabos e vagas. */
export function blocoDeComodos(leitura) {
  const comodos = camposDosComodos(leitura?.modelo);
  if (!comodos.length) return '';
  const marcar = comodos.filter((c) => c.tipo === 'sim-nao');
  const numeros = comodos.filter((c) => c.tipo !== 'sim-nao');
  return html`<fieldset class="medidas-bloco" data-bloco="comodos">
    <legend class="medidas-titulo">Cômodos <span class="mudo">(opcional)</span>${botaoDuvida('calc-comodos', { rotulo: 'os cômodos' })}</legend>
    <p class="campo-dica">Marque o que a casa vai ter. O que ficar sem marcar não entra na estimativa.</p>
    ${numeros.map((def) => campoDoModelo(def, leitura))}
    <div class="medidas-comodos" data-comodos-da-obra>${marcar.map((def) => campoDoModelo(def, leitura))}</div>
  </fieldset>`;
}

/** Lugar do aviso do custo por m² (ligarMedidas preenche quando o total fica fora do comum). */
export function caixaDoAvisoDoCusto() {
  return html`<div class="pilha-p" data-aviso-do-custo aria-live="polite"></div>`;
}

const ATALHO_DO_CUSTO = { area: 'Mudar a área', pessoas: 'Mudar as pessoas', comprimento: 'Mudar o comprimento' };

// ───────────────────────── avisos ─────────────────────────

function desenharAvisos(avisos, escondidos) {
  return html`${avisos.filter((a) => !escondidos.has(a.tipo)).map((a) => html`<div class="medidas-aviso" data-aviso-de-medida="${a.tipo}">
    ${nota({ tipo: 'alerta', texto: html`<span data-texto-do-aviso>${a.texto}</span>${a.detalhe ? html` <span class="medidas-aviso-detalhe">${a.detalhe}</span>` : ''}` })}
    <div class="medidas-aviso-acoes">
      ${a.atalhos.map((x) => botao({ rotulo: x.rotulo, acao: 'ir-ao-campo', tipo: 'secundario', dados: { campo: x.campo } }))}
      ${botao({ rotulo: 'Está certo', acao: 'aviso-certo', tipo: 'texto', dados: { aviso: a.tipo } })}
    </div>
  </div>`)}`;
}

/** Caixa dos avisos de tamanho (atualiza enquanto a pessoa digita). Nenhum aviso trava a criação da obra. */
export function caixaDeAvisos(leitura) {
  if (!leitura?.modelo) return '';
  return html`<div class="pilha-p" data-avisos-das-medidas aria-live="polite">${desenharAvisos(leitura.avisos || [], new Set())}</div>`;
}

/**
 * Liga a tela: largura × comprimento = área enquanto digita (sem desenhar a tela de novo), "Sei só a área", o
 * perímetro do terreno (muro e cerca) e os avisos. Devolve as ações para ctx.acoes.
 * @param {object} ctx contexto da tela (usa ctx.aoSair)
 * @param {HTMLFormElement} form o formulário de confirmação
 * @param {import('../../obras.js').Leitura} leitura
 */
export function ligarMedidas(ctx, form, leitura) {
  const modelo = leitura?.modelo;
  if (!form || !modelo) return {};
  const blocos = blocosDoModelo(modelo);
  const perimetroPara = modelo.medidas?.perimetro || null;
  const escondidos = new Set();
  const entrada = (nome) => (nome ? form.querySelector(`[name="p-${nome}"]`) : null);
  const ler = (nome) => {
    const el = entrada(nome);
    if (!el || el.disabled) return null;
    const valor = lerQuantidade(el.value.trim());
    return typeof valor === 'number' && valor > 0 ? valor : null;
  };
  const caixaDoBloco = (qual) => form.querySelector(`[data-bloco="${qual}"]`);

  for (const el of form.querySelectorAll('[data-bloco][data-so-area] [data-lados] input')) el.disabled = true;
  // A área que saiu de largura × comprimento (data-da-conta): se um lado for apagado, ela sai junto, em vez de ficar
  // um número velho que ninguém digitou.
  for (const bloco of Object.values(blocos)) {
    if (bloco && ler(bloco.largura) && ler(bloco.comprimento) && entrada(bloco.area)) entrada(bloco.area).dataset.daConta = '';
  }

  function contarBloco(qual) {
    const bloco = blocos[qual];
    const caixa = caixaDoBloco(qual);
    if (!bloco || !caixa) return;
    const largura = ler(bloco.largura);
    const comprimento = ler(bloco.comprimento);
    const saida = caixa.querySelector('[data-resultado]');
    if (saida) saida.textContent = textoDoResultado(bloco, largura, comprimento);
    const area = entrada(bloco.area);
    if (!area) return;
    if (!(largura && comprimento)) {
      if (area.hasAttribute('data-da-conta')) {
        area.value = '';
        delete area.dataset.daConta;
        trocarDica(area, 'Informe a largura e o comprimento, ou a área.');
      }
      return;
    }
    const andares = bloco.andares ? (ler(bloco.andares) || 1) : 1;
    area.value = medidaDeTela(largura * comprimento * andares);
    area.dataset.daConta = '';
    trocarDica(area, bloco.andares ? 'Térreo vezes os andares. Confira.' : 'Largura vezes comprimento. Confira.');
  }

  // A dica do campo de área diz de onde o número veio agora (a conta), não "o app não achou na frase".
  function trocarDica(el, texto) {
    const caixa = el.closest('.campo');
    if (!caixa) return;
    let dica = caixa.querySelector('.campo-dica');
    if (!dica) {
      dica = document.createElement('p');
      dica.className = 'campo-dica';
      dica.id = `${el.id}-dica`;
      caixa.append(dica);
      el.setAttribute('aria-describedby', dica.id);
    }
    dica.textContent = texto;
  }

  // A pessoa digitou a área: largura e comprimento saem (a área vale sozinha).
  function soAAreaDigitada(qual) {
    const bloco = blocos[qual];
    for (const nome of [bloco.largura, bloco.comprimento]) {
      const el = entrada(nome);
      if (el && !el.disabled) el.value = '';
    }
    const saida = caixaDoBloco(qual)?.querySelector('[data-resultado]');
    if (saida) saida.textContent = '';
    // O número agora é o que a pessoa digitou: a dica de onde ele veio (frase, conta, valor inicial) sai.
    const area = entrada(bloco.area);
    if (area) delete area.dataset.daConta;
    const dica = area?.closest('.campo')?.querySelector('.campo-dica');
    if (dica) {
      dica.remove();
      area.removeAttribute('aria-describedby');
    }
  }

  function contarPerimetro() {
    const caixa = form.querySelector('[data-perimetro-do-terreno]');
    if (!caixa || !blocos.terreno) return null;
    const largura = ler(blocos.terreno.largura);
    const comprimento = ler(blocos.terreno.comprimento);
    const perimetro = largura && comprimento ? 2 * (largura + comprimento) : null;
    caixa.hidden = !perimetro;
    const valor = caixa.querySelector('[data-perimetro]');
    if (valor) valor.textContent = perimetro ? `${medidaDeTela(perimetro)} m` : '';
    return perimetro;
  }

  function parametrosDaTela() {
    const parametros = { tipo: leitura.tipo };
    for (const el of form.querySelectorAll('[name^="p-"]')) {
      if (el.disabled) continue;
      parametros[el.name.slice(2)] = el.type === 'checkbox' ? el.checked : el.value;
    }
    return parametros;
  }

  function atualizarAvisos() {
    const caixa = form.querySelector('[data-avisos-das-medidas]');
    if (!caixa) return;
    caixa.innerHTML = desenharAvisos(avisosDasMedidas(parametrosDaTela(), modelo), escondidos).toString();
  }

  // O aviso do custo por m² (dados/referencias.json): conta de novo quando a pessoa muda um campo, sem gravar nada e
  // sem gastar Tijolos do app. Referência, nunca regra: nada trava. Só o texto, sem valor.
  const caixaDoCusto = form.querySelector('[data-aviso-do-custo]');
  let vezDoCusto = 0;
  let esperaDoCusto = null;
  async function contarCusto() {
    if (!caixaDoCusto) return;
    vezDoCusto += 1;
    const minha = vezDoCusto;
    // Com as escolhas do "Detalhar a obra" que vão com a obra: a mesma conta de criarObra (achado das contas, 06/12/2026).
    const previa = await obras.previaDoCusto(parametrosDaTela(), leitura.detalhes || null);
    if (minha !== vezDoCusto || !caixaDoCusto.isConnected) return;
    const aviso = previa?.aviso;
    caixaDoCusto.dataset.direcao = aviso ? aviso.direcao : '';
    caixaDoCusto.innerHTML = aviso ? html`<div class="medidas-aviso">
      ${nota({ tipo: 'alerta', texto: aviso.texto })}
      ${previa.campo ? html`<div class="medidas-aviso-acoes">${botao({ rotulo: ATALHO_DO_CUSTO[previa.campo] || 'Conferir as medidas', acao: 'ir-ao-campo', tipo: 'secundario', dados: { campo: previa.campo } })}</div>` : ''}
    </div>`.toString() : '';
  }
  const aoMudar = (evento) => {
    if (!caixaDoCusto || !evento.target?.name?.startsWith('p-')) return;
    clearTimeout(esperaDoCusto);
    esperaDoCusto = setTimeout(contarCusto, 300);
  };
  form.addEventListener('change', aoMudar);
  ctx.aoSair(() => {
    clearTimeout(esperaDoCusto);
    form.removeEventListener('change', aoMudar);
  });
  contarCusto();

  const aoDigitar = (evento) => {
    const alvo = evento.target;
    if (!(alvo instanceof HTMLInputElement) || !alvo.name.startsWith('p-')) return;
    const nome = alvo.name.slice(2);
    for (const [qual, bloco] of Object.entries(blocos)) {
      if (!bloco) continue;
      if (nome === bloco.area) soAAreaDigitada(qual);
      else if ([bloco.largura, bloco.comprimento, bloco.andares].includes(nome)) contarBloco(qual);
    }
    contarPerimetro();
    atualizarAvisos();
  };
  form.addEventListener('input', aoDigitar);
  ctx.aoSair(() => form.removeEventListener('input', aoDigitar));
  contarPerimetro();

  function focar(nome) {
    let el = entrada(nome);
    if (el && el.disabled) {
      const qual = Object.keys(blocos).find((q) => blocos[q] && [blocos[q].largura, blocos[q].comprimento].includes(nome));
      el = qual ? entrada(blocos[qual].area) : null;
    }
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  }

  function alternar(qual, botaoDaVez) {
    const caixa = caixaDoBloco(qual);
    if (!caixa) return;
    const soArea = !caixa.hasAttribute('data-so-area');
    caixa.toggleAttribute('data-so-area', soArea);
    for (const el of caixa.querySelectorAll('[data-lados], [data-resultado]')) el.hidden = soArea;
    for (const el of caixa.querySelectorAll('[data-lados] input')) el.disabled = soArea;
    const rotulo = botaoDaVez.querySelector('span');
    if (rotulo) rotulo.textContent = soArea ? 'Informar largura e comprimento' : 'Sei só a área';
    if (soArea) focar(blocos[qual].area);
    else {
      // Voltando aos lados: com os dois lados, a área sai de novo da conta; com um lado só, ele é velho e sai.
      const bloco = blocos[qual];
      if (!(ler(bloco.largura) && ler(bloco.comprimento))) {
        for (const nome of [bloco.largura, bloco.comprimento]) if (entrada(nome)) entrada(nome).value = '';
      }
      contarBloco(qual);
      focar(blocos[qual].largura);
    }
    contarPerimetro();
    atualizarAvisos();
  }

  return {
    'ir-ao-campo': (el) => focar(el.dataset.campo),
    'aviso-certo': (el) => {
      escondidos.add(el.dataset.aviso);
      atualizarAvisos();
    },
    'so-a-area': (el) => alternar(el.dataset.qual, el),
    'usar-perimetro': () => {
      const perimetro = contarPerimetro();
      const el = entrada(perimetroPara);
      if (!perimetro || !el) return;
      el.value = medidaDeTela(perimetro);
      atualizarAvisos();
      el.focus({ preventScroll: true });
    },
  };
}

// ───────────────────────── planilha e resumo ─────────────────────────

function blocosDoTipo(tipo) {
  return RESUMO_DOS_TIPOS.find((r) => r.tipo === tipo)?.medidas || {};
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * As medidas da obra em texto, para o topo da planilha (tela e PDF) e para o Resumo. Obra antiga, sem terreno nem
 * área por cômodo, só fica sem essas linhas.
 * @param {object} obra
 * @param {object[]} [locais] locais da obra (os cômodos com `area`)
 * @returns {{terreno: string, construcao: string, areaConstruida: string, quartos: string, comodos: Array<{nome: string, area: string}>,
 *   areaDoTerreno: number|null}}
 */
export function medidasDaObra(obra, locais = []) {
  const p = obra?.parametros || {};
  const { terreno, construcao } = blocosDoTipo(obra?.tipo);
  const numero = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
  const saida = { terreno: '', construcao: '', areaConstruida: '', quartos: '', comodos: [], areaDoTerreno: null };

  if (terreno) {
    const largura = numero(p[terreno.largura]);
    const comprimento = numero(p[terreno.comprimento]);
    const area = numero(p[terreno.area]) ?? (largura && comprimento ? largura * comprimento : null);
    saida.areaDoTerreno = area;
    if (largura && comprimento) saida.terreno = `Terreno: ${medidaDeTela(largura)} × ${medidaDeTela(comprimento)} m = ${medidaDeTela(area)} m²`;
    else if (area) saida.terreno = `Terreno: ${medidaDeTela(area)} m²`;
  }
  const area = numero(obra?.area) ?? numero(p.area);
  if (construcao) {
    const largura = numero(p[construcao.largura]);
    const comprimento = numero(p[construcao.comprimento]);
    const andares = construcao.andares ? numero(p[construcao.andares]) : null;
    if (largura && comprimento) {
      saida.construcao = `Construção: ${medidaDeTela(largura)} × ${medidaDeTela(comprimento)} m = ${medidaDeTela(largura * comprimento)} m²${andares ? ' por andar' : ''}`;
    }
    // a área construída aparece quando soma andares, quando não há os lados ou quando a pessoa deu outra área
    const outra = largura && comprimento && area && Math.abs(area - largura * comprimento) > 0.05;
    if (area && (andares || !saida.construcao || outra)) saida.areaConstruida = `Área construída: ${medidaDeTela(area)} m²${andares ? ` (${plural(andares, 'andar', 'andares')})` : ''}`;
  } else if (area) saida.areaConstruida = `Área: ${medidaDeTela(area)} m²`;

  const partes = [];
  if (typeof p.quartos === 'number') partes.push(plural(p.quartos, 'quarto', 'quartos'));
  if (typeof p.banheiros === 'number') partes.push(plural(p.banheiros, 'banheiro', 'banheiros'));
  saida.quartos = partes.join(' · ');
  saida.comodos = (locais || [])
    .filter((l) => l && !l.removido && typeof l.area === 'number' && l.area > 0)
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
    .map((l) => ({ nome: String(l.nome || 'Cômodo'), area: `${medidaDeTela(l.area)} m²` }));
  return saida;
}
