// Comunidade: revisar antes de publicar (`comunidade-revisar-<rascunho>`, desenho, seção 3.5). Nada é publicado sem
// passar aqui e tocar "Publicar". Ordem fixa, com o mínimo de telas:
// 1. as diretrizes curtas, só se a versão vista não é a de agora (as vistas ao montar o perfil contam);
// 2. uma tela por foto, com a conferência e o borrar juntos (conferencia.js): "Nada disso aparece" (a única coisa que
//    deixa a foto conferida) e "Aparece: borrar" (o editor; depois de "Usar esta foto", volta a esta mesma tela). A IA
//    que só avisa aparece aqui, se a pessoa ligou e o dono também;
// 3. "Como vai ficar" e "Publicar" juntos: o cartão como os outros vão ver. "Publicar" só fica apagado quando falta
//    algo do tipo (a linha de cima do botão diz o quê);
// 4. publicar: o toque em "Publicar" roda a conferência automática no aparelho (js/nucleo/comunidade-checagem.js:
//    telefone, e-mail, link, documento, endereço, placa, valor, golpe, chamar para fora, palavra ofensiva, tamanho e
//    o básico das fotos). Não passou: nada sai, a caixa amarela diz numa frase só o que mudar, o trecho fica marcado
//    e o campo abre para trocar ali mesmo; o rascunho fica. Passou: manda as fotos e o texto, o servidor (ou a
//    demonstração) confere de novo e responde na hora; publicada, mostra "Publicado." e leva ao Mural, onde ela
//    aparece no topo. Ninguém da equipe olha antes. O rascunho só é apagado do aparelho depois da resposta (a porta
//    cuida disso).

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { TIPOS, validarPublicacao, temAntesEDepois, TAMANHOS } from '../../nucleo/comunidade-tipos.js';
import { checarPublicacao } from '../../nucleo/comunidade-checagem.js';
import { t, temTexto } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { abrirComGuarda, fraseDoErro, PRINCIPAL } from './casca.js';
import { diretrizesCurtas, acoesDasDiretrizes } from './diretrizes.js';
import { abrirEditor } from './editor-foto.js';
import { iaPodeOlhar, avisosDaIA, blocoDaConferencia, blocoDaIA, pedeFachada } from './conferencia.js';
import { memeEmHtml } from './moldes.js';
import {
  ICONE_DO_TIPO, carregarListas, lerMeuPerfil, paraGuardar, paraConferir, frasesDasFaltas, nomeDaCidade, nomeDoServico,
  nomeDoAssunto, abrirRascunho, rascunhoDoAparelho, fraseDaRecusa, motivoDaRecusa, blocoDaRecusa,
} from './publicar.js';

const { html } = ui;

/** A frase do motivo de um trecho marcado (da conferência automática ou da resposta 422 do servidor). */
export function fraseDoMotivo(motivo) {
  const m = motivo === 'palavra' || motivo === 'ofensa' ? 'ofensa' : motivo;
  if (temTexto(`checagem.${m}`)) return t(`checagem.${m}`);
  return temTexto(`texto.motivo.${m}`) ? t(`texto.motivo.${m}`) : t('texto.trocar');
}

/**
 * O texto com os trechos marcados: o texto entra como texto; cada trecho vai num <mark> com o motivo para o leitor.
 * @param {string} texto
 * @param {{inicio: number, fim: number, motivo: string}[]} marcas
 */
export function textoComMarcas(texto, marcas) {
  const s = typeof texto === 'string' ? texto : '';
  const ordem = (Array.isArray(marcas) ? marcas : [])
    .filter((m) => Number.isInteger(m.inicio) && Number.isInteger(m.fim) && m.fim > m.inicio && m.inicio >= 0 && m.fim <= s.length)
    .sort((a, b) => a.inicio - b.inicio);
  const pedacos = [];
  let ate = 0;
  for (const m of ordem) {
    if (m.inicio < ate) continue;
    pedacos.push(s.slice(ate, m.inicio));
    pedacos.push(html`<mark class="esp-marca" data-esp-marca="${m.motivo}">${s.slice(m.inicio, m.fim)}<span class="so-leitor"> (${t('leitor.marcado', { motivo: fraseDoMotivo(m.motivo) })})</span></mark>`);
    ate = m.fim;
  }
  pedacos.push(s.slice(ate));
  return html`${pedacos}`;
}

/** Os campos de texto que dá para trocar na última tela. */
const CAMPOS_DE_TEXTO = Object.freeze(['texto', 'extra.textoDeCima', 'extra.textoDeBaixo']);

/** O texto de um campo da publicação (texto, textos do meme). */
function textoDoCampo(r, campo) {
  if (campo === 'texto') return r.campos.texto || '';
  if (campo === 'extra.textoDeCima') return r.campos.extra.textoDeCima || '';
  if (campo === 'extra.textoDeBaixo') return r.campos.extra.textoDeBaixo || '';
  return '';
}

/** `comunidade-revisar-<rascunho>`. */
export async function telaRevisar(ctx, idDaRota) {
  const id = idDaRota || (ctx.grupos && ctx.grupos[0]);
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const e = g.estado;
  const [perfil, listas] = await Promise.all([lerMeuPerfil(e), carregarListas()]);
  if (!perfil || perfil.soOlhar || (e.perfil && e.perfil.soOlhar)) {
    location.replace('#comunidade-publicar');
    return;
  }
  let x = null;
  try {
    x = await porta.rascunho(id);
  } catch {
    x = null;
  }
  if (!x || !TIPOS[x.tipo]) {
    g.mostrar(html`<div class="esp-estado" data-esp-estado="sem-rascunho">
      <h2 class="esp-estado-titulo">${t('erro.nao-encontrado')}</h2>
      ${ui.botao({ rotulo: t('barra.publicar'), href: '#comunidade-publicar', largo: true, dados: PRINCIPAL })}
    </div>`);
    return;
  }

  const r = rascunhoDoAparelho(x);
  r.passo = 'revisar';
  const def = TIPOS[r.tipo];
  const total = r.fotos.length;
  const grandes = new Map(); // foto → endereço blob: da grande
  const soltarFoto = (f) => {
    if (f.url) URL.revokeObjectURL(f.url);
    if (grandes.has(f)) URL.revokeObjectURL(grandes.get(f));
    grandes.delete(f);
  };
  ctx.aoSair(() => {
    for (const f of r.fotos) soltarFoto(f);
  });
  const urlGrande = (f) => {
    if (!grandes.has(f)) grandes.set(f, URL.createObjectURL(f.grande));
    return grandes.get(f);
  };

  // ── gravar (uma por vez) ──
  let fila = Promise.resolve();
  const gravar = () => {
    fila = fila.then(async () => {
      const fotos = [...r.fotos];
      try {
        const salvo = await porta.guardarRascunho(paraGuardar(r));
        (salvo && Array.isArray(salvo.fotos) ? salvo.fotos : []).forEach((f, i) => {
          if (fotos[i] && f && f.imagem) fotos[i].imagem = f.imagem;
        });
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    });
    return fila;
  };

  // ── as diretrizes ──
  const versao = e.versoes && Number.isInteger(e.versoes.diretrizes) ? e.versoes.diretrizes : null;
  const vista = e.aceites ? e.aceites.diretrizes : null;
  let precisaDiretrizes = versao !== null && vista !== versao;
  const mudaram = precisaDiretrizes && Number.isInteger(vista);

  // ── a IA (só avisa) ──
  const podeIA = iaPodeOlhar(e);
  const daIA = new WeakMap(); // blob da foto → { situacao, avisos }
  const pedidosDaIA = new WeakMap();

  // ── a conferência automática: a frase da recusa (uma só) e os trechos que o servidor mandou de volta ──
  let checou = false;
  let recusa = null;
  let marcasDoServidor = [];

  let passo = null;
  const proximoPasso = () => {
    if (precisaDiretrizes) return 'diretrizes';
    const i = r.fotos.findIndex((f) => f.conferida !== true);
    return i >= 0 ? i : 'final';
  };

  const focarTitulo = () => {
    const h = ctx.raiz.querySelector('[data-esp-revisar-titulo]');
    if (h) ui.focar(h);
  };

  function mostrarDiretrizes() {
    g.mostrar(html`<div class="esp-tela esp-revisar" data-esp-revisar="diretrizes">
      <h2 class="esp-passo-titulo" tabindex="-1" data-esp-revisar-titulo>${t('entrar.diretrizesTitulo')}</h2>
      ${mudaram ? html`<p class="esp-linha-nota">${ui.icone('info')}<span>${t('dir.mudaram')}</span></p>` : ''}
      ${diretrizesCurtas({ deLado: true })}
      <div class="esp-passo-acoes">
        ${ui.botao({ rotulo: t('dir.entendi'), acao: 'diretrizes-entendi', largo: true, dados: PRINCIPAL })}
      </div>
    </div>`);
  }

  function pedirIA(f) {
    if (!podeIA || !f || !f.grande || daIA.has(f.grande) || pedidosDaIA.has(f.grande)) return;
    const blob = f.grande;
    const pedido = avisosDaIA(blob).then((res) => {
      daIA.set(blob, res);
      pedidosDaIA.delete(blob);
      const i = r.fotos.indexOf(f);
      if (passo !== i || f.grande !== blob || !ctx.raiz.isConnected) return;
      const caixa = ctx.raiz.querySelector('[data-esp-ia]');
      if (caixa) caixa.innerHTML = blocoDaIA(res).toString();
    });
    pedidosDaIA.set(blob, pedido);
  }

  function mostrarFoto(i) {
    const f = r.fotos[i];
    const ia = podeIA ? (daIA.get(f.grande) || { situacao: 'olhando' }) : null;
    g.mostrar(html`<div class="esp-tela esp-revisar" data-esp-revisar="foto" data-esp-revisar-foto="${i + 1}">
      <span class="so-leitor" tabindex="-1" data-esp-revisar-titulo>${t('revisar.titulo')}. ${t('revisar.foto', { n: i + 1, total })}</span>
      ${blocoDaConferencia({ url: urlGrande(f), n: i + 1, total, fachada: pedeFachada(r), ia, conferida: f.conferida === true })}
      <div class="esp-passo-acoes esp-conf-acoes">
        ${ui.botao({ rotulo: t('conf.nada'), acao: 'conf-nada', icone: 'certo', largo: true, dados: PRINCIPAL })}
        ${ui.botao({ rotulo: t('conf.borrar'), acao: 'conf-borrar', icone: 'mosaico', tipo: 'secundario', largo: true })}
      </div>
    </div>`);
    pedirIA(f);
  }

  // ── "Como vai ficar" ──
  const conferencia = () => checarPublicacao(paraGuardar(r));
  // Os trechos marcados só aparecem depois de um "Publicar" que não passou (antes, a tela não acusa nada).
  const marcasDeAgora = () => {
    if (!checou) return [];
    const daForma = conferencia().problemas.filter((m) => CAMPOS_DE_TEXTO.includes(m.campo) && Number.isInteger(m.inicio));
    const doServidor = [];
    for (const m of marcasDoServidor) {
      const texto = textoDoCampo(r, m.campo);
      const inicio = m.trecho ? texto.indexOf(m.trecho) : -1;
      if (inicio < 0) continue;
      if (daForma.some((d) => d.campo === m.campo && d.inicio < inicio + m.trecho.length && inicio < d.fim)) continue;
      doServidor.push({ campo: m.campo, trecho: m.trecho, inicio, fim: inicio + m.trecho.length, motivo: m.motivo });
    }
    return [...daForma, ...doServidor];
  };
  const forma = () => validarPublicacao(paraConferir(r), perfil, { listas, paraPublicar: true });

  let amigos = new Map();
  if (def.marcaAmigos && r.marcados.length) {
    try {
      const resposta = await porta.amizades('amigos');
      amigos = new Map((resposta && Array.isArray(resposta.itens) ? resposta.itens : []).filter((a) => a && a.perfil && typeof a.perfil.id === 'string').map((a) => [a.perfil.id, String(a.perfil.apelido || '')]));
    } catch {
      amigos = new Map();
    }
  }

  function previa(marcas) {
    const c = r.campos.cidade;
    const extra = r.campos.extra || {};
    const doCampo = (campo) => marcas.filter((m) => m.campo === campo);
    const antes = def.papeis ? r.fotos.find((f) => f.papel === 'antes') : null;
    const depois = def.papeis ? [...r.fotos].reverse().find((f) => f.papel === 'depois') : null;
    const lado = Boolean(antes && depois && temAntesEDepois(r.fotos));
    const etiquetas = [];
    if (Array.isArray(extra.servicos)) for (const s of extra.servicos) etiquetas.push(nomeDoServico(listas, s));
    if (extra.assunto) etiquetas.push(nomeDoAssunto(listas, extra.assunto));
    if (extra.momento && temTexto(`obra.momento.${extra.momento}`)) etiquetas.push(t(`obra.momento.${extra.momento}`));
    return html`<article class="esp-previa" data-esp-previa="${r.tipo}" aria-labelledby="esp-previa-tipo">
      <header class="esp-previa-topo">
        <span class="esp-tipo-icone azulejo g-comunidade" aria-hidden="true">${iconeDoEspaco(ICONE_DO_TIPO[r.tipo])}</span>
        <div>
          <p class="esp-previa-tipo" id="esp-previa-tipo">${t(`tipo.${r.tipo}`)}</p>
          <p class="mudo">${perfil.apelido || ''}${c ? html` · <span data-esp-previa-cidade>${nomeDaCidade(c)}</span>` : ''}</p>
        </div>
      </header>
      ${r.tipo === 'meme' ? memeEmHtml({
        molde: extra.molde || null,
        foto: r.fotos[0] ? r.fotos[0].url : null,
        alt: t('meme.foto'),
        cima: extra.textoDeCima || '',
        baixo: extra.textoDeBaixo || '',
      }) : ''}
      ${r.tipo !== 'meme' && lado ? html`<div class="esp-antes-depois" role="img" aria-label="${t('leitor.antesEDepois')}" data-esp-antes-depois>
        <figure><img src="${antes.url}" alt=""><figcaption aria-hidden="true">${t('trabalho.antes')}</figcaption></figure>
        <figure><img src="${depois.url}" alt=""><figcaption aria-hidden="true">${t('trabalho.depois')}</figcaption></figure>
      </div>` : ''}
      ${r.tipo !== 'meme' && r.fotos.length && !lado ? html`<ul class="esp-previa-fotos" role="list">
        ${r.fotos.map((f, i) => html`<li><img src="${f.url}" alt="${t('revisar.foto', { n: i + 1, total })}"></li>`)}
      </ul>` : ''}
      ${r.tipo === 'meme' && marcas.length ? html`<div class="esp-previa-meme-marcas">
        ${extra.textoDeCima ? html`<p>${textoComMarcas(extra.textoDeCima, doCampo('extra.textoDeCima'))}</p>` : ''}
        ${extra.textoDeBaixo ? html`<p>${textoComMarcas(extra.textoDeBaixo, doCampo('extra.textoDeBaixo'))}</p>` : ''}
      </div>` : ''}
      ${r.campos.texto ? html`<p class="esp-previa-texto" data-esp-previa-texto>${textoComMarcas(r.campos.texto, doCampo('texto'))}</p>` : ''}
      ${etiquetas.length ? html`<ul class="esp-previa-etiquetas" role="list">${etiquetas.map((x) => html`<li>${x}</li>`)}</ul>` : ''}
      ${r.marcados.length ? html`<ul class="esp-previa-marcados" role="list" data-esp-previa-marcados>${r.marcados.map((m) => html`<li>${amigos.get(m) || ''} <span class="mudo">(${t('revisar.aguardandoAceite')})</span></li>`)}</ul>` : ''}
      <p class="mudo esp-previa-quem">${t('publicar.quemVe')}: ${r.campos.visibilidade === 'amigos' ? t('publicar.quemVeAmigos') : t('publicar.quemVeTodos')}</p>
    </article>`;
  }

  const blocoDaFrase = () => (recusa ? blocoDaRecusa(recusa) : '');

  /** Os campos para trocar ali mesmo (só os que tiveram marca; ficam até a pessoa sair da tela). */
  const camposParaTrocar = new Set();
  function blocoDeTrocar() {
    if (!camposParaTrocar.size) return '';
    const partes = [];
    if (camposParaTrocar.has('texto')) {
      partes.push(ui.campo({ tipo: 'textarea', rotulo: t('texto.trocar'), nome: 'trocar-texto', valor: r.campos.texto || '', maximo: def.texto.maximo || undefined, linhas: 5 }));
    }
    if (camposParaTrocar.has('extra.textoDeCima')) partes.push(ui.campo({ rotulo: t('meme.cima'), nome: 'trocar-cima', valor: r.campos.extra.textoDeCima || '', maximo: TAMANHOS.meme }));
    if (camposParaTrocar.has('extra.textoDeBaixo')) partes.push(ui.campo({ rotulo: t('meme.baixo'), nome: 'trocar-baixo', valor: r.campos.extra.textoDeBaixo || '', maximo: TAMANHOS.meme }));
    return html`<div class="esp-trocar-campos" data-esp-trocar>${partes}</div>`;
  }

  // O que falta do tipo apaga "Publicar"; o tamanho passado fica para a conferência automática (dá a frase dela).
  function estadoDoPublicar() {
    const marcas = marcasDeAgora();
    const f = forma();
    const erros = f.ok ? [] : f.erros.filter((x) => x.motivo !== 'longo');
    const faltas = frasesDasFaltas(erros);
    return { marcas, pode: !faltas.length, faltas };
  }

  /** Depois de uma recusa, a frase acompanha o texto: trocou e passou, a caixa some. */
  function reconferir() {
    if (!checou) return;
    const c = conferencia();
    recusa = c.ok ? (marcasDoServidor.length ? recusa : null) : fraseDaRecusa(c.motivo);
  }

  function atualizarFinal() {
    const { marcas, pode, faltas } = estadoDoPublicar();
    const p = ctx.raiz.querySelector('[data-esp-parte="previa"]');
    if (p) p.innerHTML = previa(marcas).toString();
    const m = ctx.raiz.querySelector('[data-esp-parte="recusa"]');
    if (m) m.innerHTML = blocoDaFrase().toString();
    const falta = ctx.raiz.querySelector('[data-esp-falta]');
    if (falta) {
      falta.textContent = faltas.slice(0, 2).join(' ');
      falta.hidden = !faltas.length;
    }
    const botao = ctx.raiz.querySelector('[data-acao="publicar"]');
    if (botao && !botao.dataset.enviando) botao.disabled = !pode;
  }

  function mostrarFinal() {
    const { marcas, pode, faltas } = estadoDoPublicar();
    for (const m of marcas) camposParaTrocar.add(m.campo);
    g.mostrar(html`<div class="esp-tela esp-revisar" data-esp-revisar="final">
      <h2 class="esp-passo-titulo" tabindex="-1" data-esp-revisar-titulo>${t('revisar.comoVaiFicar')}</h2>
      <div data-esp-parte="previa">${previa(marcas)}</div>
      <div data-esp-parte="recusa" role="status" aria-live="polite">${blocoDaFrase()}</div>
      ${blocoDeTrocar()}
      <div class="esp-passo-acoes esp-revisar-acoes">
        <p class="esp-falta" data-esp-falta role="status" aria-live="polite"${faltas.length ? '' : ui.cru(' hidden')}>${faltas.slice(0, 2).join(' ')}</p>
        ${ui.botao({ rotulo: t('revisar.publicar'), acao: 'publicar', largo: true, desligado: !pode, dados: PRINCIPAL })}
        ${ui.botao({ rotulo: t('comum.mudar'), acao: 'voltar-montar', tipo: 'texto', largo: true })}
      </div>
    </div>`);
  }

  function mostrarPasso({ focar = true } = {}) {
    passo = proximoPasso();
    if (passo === 'diretrizes') mostrarDiretrizes();
    else if (passo === 'final') mostrarFinal();
    else mostrarFoto(passo);
    if (focar) focarTitulo();
  }

  // O texto trocado ali mesmo.
  let relogio = null;
  ctx.raiz.addEventListener('input', (evento) => {
    const el = evento.target;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
    if (el.name === 'trocar-texto') r.campos.texto = el.value;
    else if (el.name === 'trocar-cima') r.campos.extra.textoDeCima = el.value;
    else if (el.name === 'trocar-baixo') r.campos.extra.textoDeBaixo = el.value;
    else return;
    marcasDoServidor = [];
    reconferir();
    atualizarFinal();
    clearTimeout(relogio);
    relogio = setTimeout(() => {
      relogio = null;
      gravar();
    }, 350);
  });
  ctx.aoSair(() => {
    if (relogio) {
      clearTimeout(relogio);
      relogio = null;
      gravar();
    }
  });

  ctx.acoes({
    ...acoesDasDiretrizes(),
    'diretrizes-entendi': async () => {
      try {
        await porta.aceitar({ diretrizes: versao });
        precisaDiretrizes = false;
        mostrarPasso();
      } catch (erro) {
        ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
      }
    },
    'conf-nada': async () => {
      const f = r.fotos[passo];
      if (!f) return;
      f.conferida = true;
      await gravar();
      mostrarPasso();
    },
    'conf-borrar': async () => {
      const i = passo;
      const f = r.fotos[i];
      if (!f) return;
      let pronta = null;
      try {
        pronta = await abrirEditor(f.grande, { uso: 'publicacao' });
      } catch {
        ui.aviso(t('publicar.fotoRuim'), { tipo: 'erro' });
        pronta = null;
      }
      if (!pronta || !(pronta.grande instanceof Blob) || !(pronta.mini instanceof Blob)) {
        if (ctx.raiz.isConnected) focarTitulo();
        return;
      }
      soltarFoto(f);
      f.grande = pronta.grande;
      f.mini = pronta.mini;
      f.largura = pronta.largura;
      f.altura = pronta.altura;
      f.url = URL.createObjectURL(pronta.mini);
      f.conferida = false;
      await gravar();
      if (!ctx.raiz.isConnected) return;
      // A mesma foto de novo, agora editada: a pessoa confere e toca "Nada disso aparece".
      passo = i;
      mostrarFoto(i);
      focarTitulo();
    },
    'voltar-montar': async () => {
      clearTimeout(relogio);
      relogio = null;
      await gravar();
      abrirRascunho(r.id, r.tipo);
    },
    publicar: async (el) => {
      if (!estadoDoPublicar().pode || el.dataset.enviando) return;
      clearTimeout(relogio);
      relogio = null;
      await gravar();
      // A conferência automática, aqui no aparelho: não passou, nada sai e a frase diz o que mudar.
      const c = conferencia();
      if (!c.ok) {
        recusar(fraseDaRecusa(c.motivo), c.problemas);
        return;
      }
      const rotulo = el.querySelector('span');
      const antes = rotulo ? rotulo.textContent : '';
      el.dataset.enviando = 'sim';
      el.disabled = true;
      if (rotulo) rotulo.textContent = t('revisar.enviando');
      try {
        await porta.publicar(r.id);
        // Foi ao ar na hora. A frase segue o "Quem vê" escolhido ("Publicado." ou "Publicado para seus amigos.").
        ui.aviso(t(r.campos.visibilidade === 'amigos' ? 'revisar.publicadoAmigos' : 'revisar.publicado'), { tipo: 'ok' });
        location.hash = '#comunidade';
        return;
      } catch (erro) {
        delete el.dataset.enviando;
        if (rotulo) rotulo.textContent = antes;
        const c = erro && erro.codigo;
        const campos = erro && erro.dados && Array.isArray(erro.dados.campos) ? erro.dados.campos : [];
        const motivo = motivoDaRecusa(erro);
        if (c === 'sem-rede' || c === 'fora-do-ar') {
          ui.aviso(t('revisar.semInternet'), { tipo: 'erro' });
        } else if (c === 'limite' || (erro && erro.status === 429)) {
          ui.aviso(t('revisar.limite'), { tipo: 'erro' });
        } else if (motivo) {
          // O servidor confere de novo do jeito dele (a lista de palavras dele é maior) e recusa na hora, com o
          // motivo; o trecho, quando vem, fica marcado nesta tela.
          marcasDoServidor = campos.filter((m) => m && typeof m.campo === 'string' && typeof m.trecho === 'string' && m.trecho);
          recusar(fraseDaRecusa(motivo), campos);
          return;
        } else {
          ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
        }
        atualizarFinal();
      }
    },
  });

  /** Mostra a recusa: a frase, os trechos marcados e o campo para trocar. O rascunho continua no aparelho. */
  function recusar(frase, problemas) {
    checou = true;
    recusa = frase;
    for (const m of Array.isArray(problemas) ? problemas : []) if (m && CAMPOS_DE_TEXTO.includes(m.campo)) camposParaTrocar.add(m.campo);
    mostrarFinal();
    const caixa = ctx.raiz.querySelector('[data-esp-recusa]');
    if (caixa) {
      caixa.setAttribute('tabindex', '-1');
      ui.focar(caixa);
    }
  }

  mostrarPasso({ focar: false });
}
