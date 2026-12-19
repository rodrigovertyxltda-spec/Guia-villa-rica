// Comunidade: o cartão de publicação e o de perfil (desenho, seções 3.6, 3.7 e 3.10), e o que as telas de ver usam em
// comum: os nomes dos ofícios, serviços e assuntos (dos arquivos de dados), a foto pequena da pessoa, as fotos que
// entram como blob: (nunca direto do servidor), os toques do cartão ("Mandou bem", "Guardar", menu, "De onde veio
// isto", "ver mais", foto inteira), "Conversar com {apelido}" e "Bloquear".
//
// Regras do cartão: "Mandou bem" nunca mostra número para quem vê (só se ele mesmo marcou); o número de "Quem mandou
// bem" é só do autor; nada de telefone, e-mail ou número de amigos; texto de fora entra sempre como texto. Nada daqui
// lê ou grava a obra: tudo passa pela porta (js/servicos/comunidade.js).

import * as ui from '../../ui.js';
import * as tempo from '../../tempo.js';
import * as porta from '../../servicos/comunidade.js';
import { OFICIO_OUTRO } from '../../nucleo/comunidade-perfil.js';
import { temAntesEDepois } from '../../nucleo/comunidade-tipos.js';
import { avisos, codigoDoErro } from '../../nucleo/comunidade-filtro.js';
import { campoComVoz } from '../voz.js';
import { t, temTexto } from './textos.js';
import { iconeDoEspaco } from './icones.js';
import { podeAgir, fraseDoErro } from './casca.js';
import { carregarOficios, carregarListas, listasLidas, oficiosLidos } from './listas.js';
// O mesmo "Bloquear {apelido}?" da conversa (um diálogo só para bloquear, em todo o espaço).
import { perguntarBloqueio } from './denunciar.js';
// Interage leve: ícones finos, vídeo, toque duplo, compartilhar e a tela cheia.
import { ic, ehVideo, duracaoCurta, ligarToqueDuplo, estrelaNaMidia, textoDeAdmiraram, compartilhar } from './leve.js';
import { abrirVisor } from './visor.js';

const { html } = ui;

/** O ícone de cada tipo (desenho, seção 3.4). */
export const ICONE_DO_TIPO = Object.freeze({
  servico: 'aventalDeFerramentas',
  trabalho: 'antesEDepois',
  obra: 'paredeSubindo',
  dica: 'caderninhoComLapis',
  tendencia: 'amostraDeCores',
  'dia-a-dia': 'marmita',
  causo: 'radinhoDeObra',
  meme: 'betoneiraRindo',
});

/** Texto maior que isto (em letras, ou com mais de 2 quebras) fica em 3 linhas com "ver mais". */
const TEXTO_LONGO = 150;

/** O id que vai num endereço do app (só minúsculas e números, 16). */
export const FORMATO_DO_ID_NA_ROTA = /^[a-z0-9]{16}$/;

// ───────────────────────── ofícios, serviços e assuntos ─────────────────────────

// As listas vêm do módulo único do espaço (listas.js): pedidas uma vez e lembradas para todas as telas.
export { carregarOficios, carregarListas };

/** Os ofícios já lidos (ou lista vazia). */
export function listaDeOficios() {
  return oficiosLidos();
}

/** Os assuntos já lidos (`[{ id, nome }]`, ou lista vazia). */
export function listaDeAssuntos() {
  const listas = listasLidas();
  return listas && Array.isArray(listas.assuntos) ? listas.assuntos.filter((a) => a && typeof a.id === 'string' && typeof a.nome === 'string') : [];
}

/** As palavras que não podem ir no apelido (do arquivo de listas). */
export function palavrasReservadas() {
  const listas = listasLidas();
  return listas && Array.isArray(listas.palavrasReservadas) ? listas.palavrasReservadas : [];
}

/** O nome de um ofício para a tela. Sem a lista (sem internet), o id com espaços. */
export function nomeDoOficio(id) {
  if (typeof id !== 'string' || !id) return '';
  if (id === OFICIO_OUTRO) return t('entrar.semOficio');
  const o = oficiosLidos().find((x) => x.id === id);
  return o ? o.nome : id.replace(/-/g, ' ');
}

/** O nome de um serviço (de "Serviço feito" e "Meu serviço"). */
export function nomeDoServico(id) {
  if (typeof id !== 'string' || !id) return '';
  const listas = listasLidas();
  const porOficio = listas && listas.servicosPorOficio && typeof listas.servicosPorOficio === 'object' ? listas.servicosPorOficio : {};
  for (const itens of Object.values(porOficio)) {
    const s = Array.isArray(itens) ? itens.find((x) => x && x.id === id) : null;
    if (s && typeof s.nome === 'string') return s.nome;
  }
  return id.replace(/-/g, ' ');
}

/** O nome de um assunto (Dica e Tendência). */
export function nomeDoAssunto(id) {
  if (typeof id !== 'string' || !id) return '';
  const a = listaDeAssuntos().find((x) => x.id === id);
  return a ? a.nome : id.replace(/-/g, ' ');
}

/** "Campinas/SP" (ou ''). */
export function cidadeDe(c) {
  return c && typeof c.nome === 'string' && c.nome ? `${c.nome}${c.uf ? `/${c.uf}` : ''}` : '';
}

/** Os ofícios de um perfil por extenso ("Pedreiro, Pintor"). */
export function oficiosDe(p) {
  return (p && Array.isArray(p.oficios) ? p.oficios : []).map(nomeDoOficio).filter(Boolean).join(', ');
}

/** O nome do tipo ("Serviço feito"). */
export function nomeDoTipo(tipo) {
  return typeof tipo === 'string' && temTexto(`tipo.${tipo}`) ? t(`tipo.${tipo}`) : '';
}

/** O selo de registro conferido (só o que foi conferido), ou ''. */
export function textoDoSelo(p) {
  if (p && p.selo === 'cnpj') return t('selo.cnpj');
  if (p && p.selo === 'conselho') return t('selo.conselho');
  return '';
}

/** "há 2 dias" de uma data (ou ''). */
export function haQuanto(quando) {
  return typeof quando === 'string' && quando ? tempo.haQuanto(quando) : '';
}

// ───────────────────────── fotos (blob:) ─────────────────────────

/**
 * Uma foto do servidor: o <img> nasce sem endereço e recebe o blob: quando chega perto da vista (carregarFotos).
 * @param {string} id id da mídia
 * @param {{tamanho?: 'grande'|'mini', alt?: string, classe?: string}} [o]
 */
export function fotoDoServidor(id, { tamanho = 'grande', alt = '', classe = '' } = {}) {
  return html`<img class="esp-foto${classe ? ` ${classe}` : ''}" data-esp-foto="${id}" data-esp-tam="${tamanho}" alt="${alt}" decoding="async">`;
}

function pedirFoto(img) {
  if (img.dataset.espPedida) return;
  img.dataset.espPedida = 'sim';
  porta.urlDaFoto(img.dataset.espFoto, img.dataset.espTam === 'mini' ? 'mini' : 'grande')
    .then((url) => {
      img.src = url;
    })
    .catch(() => {
      img.dataset.espFalhou = 'sim';
    });
}

/**
 * Pede as fotos que ainda não têm endereço dentro de `raiz` (quando chegam perto da vista).
 * @param {Element} raiz
 */
export function carregarFotos(raiz) {
  if (!raiz) return;
  const imgs = [...raiz.querySelectorAll('img[data-esp-foto]:not([data-esp-pedida])')];
  if (!imgs.length) return;
  if (typeof IntersectionObserver !== 'function') {
    imgs.forEach(pedirFoto);
    return;
  }
  const vigia = new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      vigia.unobserve(e.target);
      pedirFoto(e.target);
    }
  }, { rootMargin: '600px 600px' });
  for (const img of imgs) vigia.observe(img);
}

/**
 * A foto pequena da pessoa (decorativa: o apelido está ao lado, em texto). Sem foto: a primeira letra do apelido.
 * @param {{foto?: string|null, apelido?: string}} p
 * @param {{grande?: boolean}} [o]
 */
export function avatarDe(p, { grande = false } = {}) {
  const classe = `esp-av${grande ? ' esp-av-grande' : ''}`;
  if (p && typeof p.foto === 'string' && p.foto) {
    return html`<span class="${classe}" aria-hidden="true">${fotoDoServidor(p.foto, { tamanho: 'mini', classe: 'esp-av-img' })}</span>`;
  }
  const letra = ([...String((p && p.apelido) || '').trim()][0] || '').toLocaleUpperCase('pt-BR');
  return html`<span class="${classe} esp-av-letra" aria-hidden="true">${letra || iconeDoEspaco('retratoDeCapacete')}</span>`;
}

/** O selo "exemplo" da demonstração (cartão, perfil e comentário de exemplo). */
export function seloDeExemplo(x) {
  return x && x.exemplo === true ? ui.selo('exemplo', t('comum.exemplo')) : '';
}

// ───────────────────────── cartão de publicação ─────────────────────────

/** O nome para o leitor de tela: "{tipo} de {apelido}, {cidade}, {haQuanto}". */
export function rotuloDoCartao(p) {
  const autor = (p && p.autor) || {};
  return t('leitor.cartao', {
    tipo: nomeDoTipo(p && p.tipo),
    apelido: autor.apelido || '',
    cidade: cidadeDe(p && p.cidade) || t('comum.semCidade'),
    haQuanto: haQuanto(p && p.publicadaEm),
  }).replace(/,\s*$/, '');
}

function textoAlternativo(p, f, n, total) {
  if (f && typeof f.alt === 'string' && f.alt.trim()) return f.alt.trim();
  return t('leitor.fotoAlt', { n, total, apelido: (p.autor && p.autor.apelido) || '' });
}

function fotosValidas(p) {
  return (Array.isArray(p && p.fotos) ? p.fotos : []).filter((f) => f && typeof f.id === 'string' && f.id);
}

/**
 * Uma foto (ou a capa de um vídeo) do cartão. Um toque abre em tela cheia (o vídeo abre em Vídeos de obra); dois
 * toques admiram (ligarCartoes). O leitor de tela tem o botão "Admirar" logo embaixo.
 */
function fotoDoCartao(p, f, i, total, { papel = '' } = {}) {
  const alt = textoAlternativo(p, f, i + 1, total);
  const video = ehVideo(f);
  return html`<figure class="esp-pub-foto${video ? ' esp-pub-video' : ''}" data-esp-foto-n="${i + 1}">
    <button class="esp-pub-foto-botao" type="button" data-leve-midia data-pub="${p.id}" data-n="${i}" aria-label="${video ? `${t('leve.video')}: ${alt}` : alt}">${fotoDoServidor(f.id, { tamanho: 'grande', alt })}${video ? html`<span class="leve-play" aria-hidden="true">${ic('tocar', { cheio: true })}<span>${duracaoCurta(f.video.duracao)}</span></span>` : ''}</button>
    ${papel ? html`<figcaption class="esp-pub-papel">${papel}</figcaption>` : ''}
  </figure>`;
}

function carrossel(p, fotos) {
  const total = fotos.length;
  const papeis = { antes: t('trabalho.antes'), durante: t('trabalho.durante'), depois: t('trabalho.depois') };
  return html`<div class="esp-pub-fotos${total > 1 ? ' esp-pub-fotos-varias' : ''}" data-esp-fotos="${total}">
    <div class="esp-pub-trilho" data-esp-trilho>${fotos.map((f, i) => fotoDoCartao(p, f, i, total, { papel: p.tipo === 'trabalho' && papeis[f.papel] ? papeis[f.papel] : '' }))}</div>
    ${total > 1 ? html`<p class="esp-pub-conta" aria-hidden="true" data-esp-conta>${t('pub.fotoDe', { n: 1, total })}</p>` : ''}
  </div>`;
}

/** As fotos: Serviço feito com Antes e Depois lado a lado; os outros, a primeira grande e "1 de 4" passando de lado. */
function fotosDoCartao(p, { aberta = false } = {}) {
  const fotos = fotosValidas(p);
  if (!fotos.length) return '';
  const total = fotos.length;
  if (p.tipo === 'trabalho' && temAntesEDepois(fotos)) {
    const iAntes = fotos.findIndex((f) => f.papel === 'antes');
    let iDepois = -1;
    fotos.forEach((f, i) => { if (f.papel === 'depois') iDepois = i; });
    const lado = html`<div class="esp-pub-ad" role="group" aria-label="${t('leitor.antesEDepois')}" data-esp-antes-depois>
      ${fotoDoCartao(p, fotos[iAntes], iAntes, total, { papel: t('pub.antes') })}
      ${fotoDoCartao(p, fotos[iDepois], iDepois, total, { papel: t('pub.depois') })}
    </div>`;
    if (!aberta || total <= 2) return lado;
    return html`${lado}${carrossel(p, fotos)}`;
  }
  return carrossel(p, fotos);
}

/** Meme de molde sem foto: o texto de cima e o de baixo em volta do desenho do tipo. */
function memeDeMolde(p) {
  const e = p.extra && typeof p.extra === 'object' ? p.extra : {};
  const cima = typeof e.textoDeCima === 'string' ? e.textoDeCima : '';
  const baixo = typeof e.textoDeBaixo === 'string' ? e.textoDeBaixo : '';
  if (!cima && !baixo) return '';
  return html`<div class="esp-meme" role="img" aria-label="${[cima, baixo].filter(Boolean).join('. ')}" data-esp-meme>
    ${cima ? html`<p class="esp-meme-texto" aria-hidden="true">${cima}</p>` : ''}
    <span class="esp-meme-desenho" aria-hidden="true">${iconeDoEspaco('betoneiraRindo')}</span>
    ${baixo ? html`<p class="esp-meme-texto" aria-hidden="true">${baixo}</p>` : ''}
  </div>`;
}

/** As linhas do que é próprio do tipo: ofícios e serviços, onde atende, assunto. */
function linhaDoTipo(p) {
  const e = p.extra && typeof p.extra === 'object' ? p.extra : {};
  const partes = [];
  if (p.tipo === 'servico' && Array.isArray(e.oficios)) partes.push(e.oficios.map(nomeDoOficio).filter(Boolean).join(', '));
  if ((p.tipo === 'servico' || p.tipo === 'trabalho') && Array.isArray(e.servicos)) partes.push(e.servicos.map(nomeDoServico).filter(Boolean).join(', '));
  if ((p.tipo === 'dica' || p.tipo === 'tendencia') && typeof e.assunto === 'string') partes.push(nomeDoAssunto(e.assunto));
  const linhas = partes.filter(Boolean).map((x) => html`<p class="esp-pub-extra">${x}</p>`);
  if (p.tipo === 'servico' && Array.isArray(e.cidadesAtendidas) && e.cidadesAtendidas.length) {
    const cidades = e.cidadesAtendidas.map((c) => (c && typeof c.nome === 'string' ? c.nome : '')).filter(Boolean).join(', ');
    if (cidades) linhas.push(html`<p class="esp-pub-extra">${t('cartao.atende', { cidade: cidades })}</p>`);
  }
  return linhas;
}

/** A publicação é do meu perfil? */
export function ehMinha(p, eu) {
  return Boolean(eu && p && p.autor && p.autor.id === eu);
}

/**
 * O cartão de uma publicação.
 * @param {object} p a publicação (forma da porta)
 * @param {{eu?: string|null, aberta?: boolean, porque?: boolean, quemMandouBem?: boolean, titulo?: 'h2'|'h3'}} [o]
 *   eu: o id do meu perfil (a publicação minha ganha as marcas e o menu do autor); aberta: a tela da publicação
 *   (texto inteiro, todas as fotos, marcados); porque: a linha "De onde veio isto" (só no início); quemMandouBem: o
 *   botão do autor com o número (só em "Publicadas"); titulo: o nível do título do apelido
 */
export function cartaoDePublicacao(p, o = {}) {
  if (!p || typeof p.id !== 'string') return '';
  const { eu = null, aberta = false, porque = false, quemMandouBem = false } = o;
  const autor = p.autor && typeof p.autor === 'object' && typeof p.autor.id === 'string' ? p.autor : null;
  const minha = ehMinha(p, eu);
  // Uma linha só, leve: ofício, o tipo, a cidade e quando (o tipo deixou de ser um bloco à parte).
  const linhaDoAutor = [oficiosDe(autor), nomeDoTipo(p.tipo), cidadeDe(p.cidade), haQuanto(p.publicadaEm)].filter(Boolean).join(' · ');
  const selo = textoDoSelo(autor);
  const texto = typeof p.texto === 'string' ? p.texto.trim() : '';
  const longo = !aberta && (texto.length > TEXTO_LONGO || (texto.match(/\n/g) || []).length > 2);
  const fotos = fotosDoCartao(p, { aberta });
  const meme = p.tipo === 'meme' && !fotos ? memeDeMolde(p) : '';
  const nComentarios = Number.isInteger(p.comentarios) && p.comentarios > 0 ? p.comentarios : 0;
  const curti = Boolean(p.eu && p.eu.curti);
  const situacao = minha && typeof p.situacao === 'string' ? p.situacao : 'publicada';
  const publicada = situacao === 'publicada';
  const marcados = aberta && Array.isArray(p.marcados) ? p.marcados.filter((m) => m && typeof m.apelido === 'string' && m.apelido) : [];
  const motivo = minha && situacao === 'recusada' && typeof p.motivo === 'string' && temTexto(`recusa.${p.motivo}`) ? t(`recusa.${p.motivo}`) : '';
  const nomeDoAutor = autor ? html`<span class="esp-pub-apelido">${autor.apelido || ''}</span>` : '';
  const titulo = o.titulo === 'h2' ? html`<h2 class="esp-pub-nome">${nomeDoAutor}</h2>` : html`<h3 class="esp-pub-nome">${nomeDoAutor}</h3>`;
  const nAdmiraram = Number.isInteger(p.curtidas) ? p.curtidas : 0;
  const menu = html`<button class="leve-botao-icone esp-pub-menu" type="button" data-acao="pub-menu" data-pub="${p.id}" aria-label="${t('pub.mais')}" title="${t('pub.mais')}">${ic('mais')}</button>`;
  return html`<article class="esp-pub leve-pub${aberta ? ' esp-pub-aberta' : ''}" data-esp-cartao="publicacao" data-esp-pub="${p.id}" data-tipo="${p.tipo || ''}" data-situacao="${situacao}" aria-label="${rotuloDoCartao(p)}">
    <header class="esp-pub-topo">
      ${autor ? html`<a class="esp-pub-autor" href="#comunidade-perfil-${autor.id}">${avatarDe(autor)}<span class="esp-pub-quem">${titulo}<span class="esp-pub-linha">${linhaDoAutor}</span></span></a>` : ''}
      <div class="esp-pub-selos">${seloDeExemplo(p)}${selo ? ui.selo('confirmado', selo) : ''}${situacao === 'em-analise' ? ui.etiqueta(t('comum.emAnalise'), 'alerta') : ''}${situacao === 'recusada' ? ui.etiqueta(t('comum.recusada'), 'perigo') : ''}</div>
      ${menu}
    </header>
    ${motivo ? html`<p class="esp-pub-motivo" data-esp-motivo>${t('eu.recusadaPor', { motivo })}</p>` : ''}
    ${minha && p.versaoNova ? html`<p class="esp-pub-motivo mudo" data-esp-versao-nova>${t('pub.mudarLinha')}</p>` : ''}
    ${p.etiqueta === 'nao-copie' ? html`<p class="esp-pub-naocopie" role="note" data-esp-nao-copie>${ui.icone('alerta')}<span>${t('pub.naoCopie')}</span></p>` : ''}
    ${fotos}${meme}
    ${publicada ? html`<div class="esp-pub-acoes leve-acoes">
      <button class="leve-acao${curti ? ' leve-acao-acesa' : ''}" type="button" data-acao="pub-mandou-bem" data-pub="${p.id}" aria-pressed="${curti ? 'true' : 'false'}"${minha ? ui.cru(' disabled') : ''}>${ic('admirar', { cheio: curti })}<span>${curti ? t('leve.admirado') : t('leve.admirar')}</span></button>
      ${aberta
        ? html`<button class="leve-acao" type="button" data-acao="pub-comentar" data-pub="${p.id}" aria-label="${rotuloDeComentar(nComentarios)}">${ic('comentar')}<span>${t('leve.comentar')}</span></button>`
        : html`<a class="leve-acao" href="#comunidade-publicacao-${p.id}" data-esp-comentar aria-label="${rotuloDeComentar(nComentarios)}">${ic('comentar')}<span>${t('leve.comentar')}</span></a>`}
      <button class="leve-acao" type="button" data-acao="pub-compartilhar" data-pub="${p.id}">${ic('compartilhar')}<span>${t('leve.compartilhar')}</span></button>
    </div>
    <p class="leve-admiraram" data-leve-admiraram="${p.id}"${nAdmiraram > 0 ? '' : ui.cru(' hidden')}>${textoDeAdmiraram(nAdmiraram)}</p>` : ''}
    ${!publicada && !aberta ? html`<a class="leve-acao" href="#comunidade-publicacao-${p.id}">${ui.icone('olho')}<span>${t('pub.abrir')}</span></a>` : ''}
    ${texto ? html`<p class="esp-pub-texto${longo ? ' esp-pub-texto-curto' : ''}" data-esp-texto>${autor ? html`<b class="leve-legenda-autor">${autor.apelido || ''}</b> ` : ''}${texto}</p>` : ''}
    ${longo ? html`<button class="esp-pub-vermais" type="button" data-acao="pub-ver-mais">${t('comum.verMais')}</button>` : ''}
    ${linhaDoTipo(p)}
    ${marcados.length ? html`<p class="esp-pub-extra" data-esp-marcados>${t('cartao.com', { apelido: marcados.map((m) => m.apelido).join(', ') })}</p>` : ''}
    ${minha && quemMandouBem && publicada ? html`<div class="esp-pub-autor-linha">${ui.botao({ rotulo: t('eu.quemMandouBem', { n: nAdmiraram }), acao: 'pub-quem-mandou-bem', tipo: 'texto', icone: 'lista', dados: { pub: p.id } })}</div>` : ''}
    ${publicada && !aberta && nComentarios ? html`<a class="leve-ver-comentarios" href="#comunidade-publicacao-${p.id}">${nComentarios === 1 ? t('leve.verComentario') : t('leve.verComentarios', { n: nComentarios })}</a>` : ''}
    ${publicada && !aberta ? html`<ul class="leve-comentarios-novos" role="list" data-leve-novos="${p.id}"></ul>
    <form class="leve-comentar" data-acao="pub-comentar-rapido" data-pub="${p.id}" novalidate>
      <label class="so-leitor" for="leve-c-${p.id}">${t('pub.escrever')}</label>
      <input id="leve-c-${p.id}" name="texto" type="text" maxlength="500" autocomplete="off" enterkeyhint="send" placeholder="${t('leve.comenteAqui')}">
      <button class="leve-botao-icone" type="submit" aria-label="${t('leve.enviar')}">${ic('enviar')}</button>
      <p class="leve-comentar-erro" role="alert" data-leve-erro hidden></p>
    </form>` : ''}
    ${porque && !minha ? html`<span hidden data-esp-tem-porque></span>` : ''}
  </article>`;
}

/**
 * Uma linha de perfil (Procurar, amigos, guardados, "Quem já está aqui"): foto pequena, apelido, ofício e cidade.
 * O toque no nome abre o perfil; `acoes` entram embaixo, à direita (botões da tela).
 * @param {object} p PerfilCurto
 * @param {{linha?: string, acoes?: import('../../ui.js').Trecho|import('../../ui.js').Trecho[], semLink?: boolean}} [o]
 */
export function cartaoDePerfil(p, o = {}) {
  if (!p || typeof p.id !== 'string') return '';
  // Ofício e cidade/UF em linhas próprias: com letra grande a 360 px a linha juntada quebrava palavra no meio
  // ("assentador", "SP"; rodada 1, achado 14).
  const oficio = oficiosDe(p);
  const cidade = cidadeDe(p.cidade);
  const selo = textoDoSelo(p);
  const selos = html`${seloDeExemplo(p)}${selo ? ui.selo('confirmado', selo) : ''}`;
  // Os selos ficam junto do nome (o leitor de tela lê "exemplo" no mesmo link); os botões, à direita ou embaixo.
  const corpo = html`${avatarDe(p)}<span class="esp-pessoa-texto"><span class="esp-pessoa-apelido">${p.apelido || ''}</span>${oficio ? html`<span class="esp-pessoa-linha">${oficio}</span>` : ''}${cidade ? html`<span class="esp-pessoa-linha esp-pessoa-cidade">${cidade}</span>` : ''}${o.linha ? html`<span class="esp-pessoa-linha">${o.linha}</span>` : ''}${String(selos) ? html`<span class="esp-pessoa-selos">${selos}</span>` : ''}</span>`;
  const temAcoes = Array.isArray(o.acoes) ? o.acoes.some((a) => a && String(a) !== '') : Boolean(o.acoes && String(o.acoes) !== '');
  return html`<div class="esp-pessoa" data-esp-cartao="perfil" data-esp-perfil="${p.id}">
    ${o.semLink ? html`<span class="esp-pessoa-abre">${corpo}</span>` : html`<a class="esp-pessoa-abre" href="#comunidade-perfil-${p.id}">${corpo}</a>`}
    ${temAcoes ? html`<span class="esp-pessoa-acoes">${o.acoes}</span>` : ''}
  </div>`;
}

// ───────────────────────── toques do cartão ─────────────────────────

/** Atualiza o contador "1 de 4" ao passar as fotos de lado. */
function ligarContadores(raiz) {
  for (const trilho of raiz.querySelectorAll('[data-esp-trilho]:not([data-esp-ligado])')) {
    trilho.dataset.espLigado = 'sim';
    const caixa = trilho.closest('[data-esp-fotos]');
    const conta = caixa && caixa.querySelector('[data-esp-conta]');
    if (!conta) continue;
    const total = Number(caixa.dataset.espFotos) || 1;
    trilho.addEventListener('scroll', () => {
      const largura = trilho.clientWidth || 1;
      const n = Math.min(total, Math.max(1, Math.round(trilho.scrollLeft / largura) + 1));
      conta.textContent = t('pub.fotoDe', { n, total });
    }, { passive: true });
  }
}

/** As fotos e vídeos da publicação em tela cheia, passando de lado. */
function abrirFotoInteira(p, i) {
  const fotos = fotosValidas(p);
  if (!fotos[i]) return;
  abrirVisor(fotos.map((f, n) => ({ id: f.id, video: f.video || null, alt: textoAlternativo(p, f, n + 1, fotos.length) })), i);
}

/** A foto inteira numa folha, com "Aproximar" (o jeito de antes; fica para quem chamar direto). */
export function abrirFotoNaFolha(p, i) {
  const fotos = fotosValidas(p);
  const f = fotos[i];
  if (!f) return;
  const alt = textoAlternativo(p, f, i + 1, fotos.length);
  const folha = ui.folha({
    titulo: t('pub.fotoDe', { n: i + 1, total: fotos.length }),
    conteudo: html`<div class="esp-foto-inteira" data-esp-foto-inteira data-perto="nao">${fotoDoServidor(f.id, { tamanho: 'grande', alt })}</div>
      <div class="folha-acoes">${ui.botao({ rotulo: t('pub.aproximar'), acao: 'foto-perto', icone: 'lupa', tipo: 'secundario', largo: true })}</div>`,
    acoes: {
      'foto-perto': (el) => {
        const caixa = folha.raiz.querySelector('[data-esp-foto-inteira]');
        const perto = caixa.dataset.perto !== 'sim';
        caixa.dataset.perto = perto ? 'sim' : 'nao';
        const rotulo = el.querySelector('span');
        if (rotulo) rotulo.textContent = perto ? t('pub.afastar') : t('pub.aproximar');
      },
    },
  });
  for (const img of folha.raiz.querySelectorAll('img[data-esp-foto]')) pedirFoto(img);
}

/** "De onde veio isto": os motivos do cartão e o caminho para "Como a ordem é escolhida". */
function abrirPorque(p) {
  const codigos = Array.isArray(p.porque) ? p.porque.filter((c) => typeof c === 'string' && temTexto(`porque.${c}`)) : [];
  const f = ui.folha({
    titulo: t('inicio.porQue'),
    conteudo: html`<div class="pilha" data-esp-porque>
      ${codigos.length ? html`<ul class="esp-linhas" role="list">${codigos.map((c) => html`<li data-esp-porque-codigo="${c}">${ui.icone('certo')}<span>${t(`porque.${c}`)}</span></li>`)}</ul>` : ''}
      ${ui.botao({ rotulo: t('eu.ordem'), href: '#comunidade-ordem', tipo: 'secundario', largo: true })}
    </div>`,
  });
  f.raiz.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('a[href]')) f.fechar(null);
  });
}

/** "N pessoas. Só você vê." (1: "1 pessoa."). */
export function linhaDoQuemMandouBem(total) {
  if (!Number.isInteger(total) || total <= 0) return t('pub.ninguemMandouBem');
  return total === 1 ? t('pub.quemMandouBemUma') : t('pub.quemMandouBemTotal', { n: total });
}

/** O rótulo de Comentar para o leitor de tela ("Comentar, 1 comentário" / "Comentar, {n} comentários"). */
export function rotuloDeComentar(n) {
  return n === 1 ? t('leitor.comentarioUm') : t('leitor.comentarios', { n });
}

/**
 * A lista de "Quem mandou bem" (só o autor vê, com o número no alto). Vem de 20 em 20 (contrato 5.4: `cursor`); com
 * mais, "Carregar mais" pede a página seguinte e junta embaixo, sem repetir.
 */
export async function abrirQuemMandouBem(id) {
  let r;
  try {
    r = await porta.quemMandouBem(id);
  } catch (erro) {
    ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    return;
  }
  const validos = (x) => (Array.isArray(x && x.itens) ? x.itens.filter((p) => p && typeof p.id === 'string') : []);
  const cursorDe = (x) => (x && typeof x.cursor === 'string' && x.cursor ? x.cursor : null);
  const vistos = new Set();
  const novos = (lista) => lista.filter((p) => !vistos.has(p.id) && vistos.add(p.id));
  const itens = novos(validos(r));
  const total = Number.isInteger(r && r.total) ? r.total : itens.length;
  let cursor = cursorDe(r);
  let pedindo = false;
  const botaoMais = () => (cursor ? ui.botao({ rotulo: t('comum.carregarMais'), acao: 'quem-mais', tipo: 'secundario', largo: true }) : '');
  const f = ui.folha({
    titulo: t('pub.quemMandouBem'),
    conteudo: html`<div class="pilha" data-esp-quem-mandou-bem="${total}">
      <p>${linhaDoQuemMandouBem(total)}</p>
      <ul class="esp-pessoas" role="list" data-esp-quem-lista${itens.length ? '' : ui.cru(' hidden')}>${itens.map((x) => html`<li>${cartaoDePerfil(x)}</li>`)}</ul>
      <div data-esp-quem-mais>${botaoMais()}</div>
    </div>`,
    acoes: {
      'quem-mais': async () => {
        if (!cursor || pedindo) return;
        pedindo = true;
        let mais;
        try {
          mais = await porta.quemMandouBem(id, cursor);
        } catch (erro) {
          ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
          return;
        } finally {
          pedindo = false;
        }
        const chegaram = novos(validos(mais));
        cursor = cursorDe(mais);
        const lista = f.raiz.querySelector('[data-esp-quem-lista]');
        const lugarDoBotao = f.raiz.querySelector('[data-esp-quem-mais]');
        if (lista && chegaram.length) {
          lista.insertAdjacentHTML('beforeend', chegaram.map((x) => String(html`<li>${cartaoDePerfil(x)}</li>`)).join(''));
          lista.hidden = false;
          carregarFotos(lista);
        }
        if (lugarDoBotao) lugarDoBotao.innerHTML = String(botaoMais());
        // O foco não se perde quando o botão some ou é trocado: vai para a primeira pessoa nova (ou fica no botão novo).
        const foco = (chegaram.length && lista && lista.querySelector(`[data-esp-perfil="${chegaram[0].id}"] a`))
          || (lugarDoBotao && lugarDoBotao.querySelector('button'));
        if (foco) foco.focus();
      },
    },
  });
  carregarFotos(f.raiz);
  f.raiz.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('a[href]')) f.fechar(null);
  });
}

/**
 * "Conversar com {apelido}": a primeira mensagem (com o cartão da publicação, quando vem de uma) e a conversa aberta.
 * @param {{id: string, apelido?: string}} perfil
 * @param {{publicacao?: string|null}} [o]
 */
export function conversarCom(perfil, { publicacao = null } = {}) {
  if (!perfil || typeof perfil.id !== 'string') return Promise.resolve(false);
  const f = ui.folha({
    titulo: t('pub.conversar', { apelido: perfil.apelido || '' }),
    conteudo: html`<form class="pilha" data-acao="conversa-mandar" novalidate data-esp-conversar>
      <p class="mudo">${t('conversa.lembrete1')}</p>
      <p class="mudo">${t('conversa.lembrete2')}</p>
      ${campoComVoz({ rotulo: t('conversa.escrever'), nome: 'texto', tipo: 'textarea', linhas: 3, maximo: 2000 })}
      <p class="campo-erro" data-esp-conversa-erro role="alert" hidden></p>
      <div class="folha-acoes">${ui.botao({ rotulo: t('conversa.mandar'), envia: true, largo: true, icone: 'enviar' })}</div>
    </form>`,
    acoes: {
      'conversa-mandar': async (form, evento, valores) => {
        const texto = String(valores.texto || '').trim();
        const erro = form.querySelector('[data-esp-conversa-erro]');
        const dizer = (frase) => {
          erro.textContent = frase;
          erro.hidden = !frase;
        };
        if (!texto) {
          form.elements.texto.focus();
          return;
        }
        if (avisos(texto, { onde: 'conversa' }).length) {
          dizer(t('conversa.contatoAquiDentro'));
          return;
        }
        dizer('');
        try {
          const r = await porta.abrirConversa(perfil.id, texto, publicacao ? { publicacao } : null);
          f.fechar(true);
          const conversa = r && r.conversa && typeof r.conversa.id === 'string' ? r.conversa.id : null;
          location.hash = conversa && FORMATO_DO_ID_NA_ROTA.test(conversa) ? `#comunidade-conversa-${conversa}` : '#comunidade-conversas';
        } catch (falha) {
          // Pedido que ainda espera (ou que foi recusado há pouco): nada sai, e a frase é a mesma da conversa.
          if (falha && falha.codigo === 'pedido-pendente') dizer(t('conversa.esperando', { apelido: perfil.apelido || t('conversa.outraPessoa') }));
          else dizer(fraseDoErro(falha));
        }
      },
    },
  });
  return f.fechada;
}

/** Apagar a minha publicação (pergunta antes). Devolve true quando apagou. */
export async function apagarPublicacao(p, { aoSumir } = {}) {
  const sim = await ui.confirmar({ titulo: t('pub.apagar'), texto: t('pub.apagarCerteza'), sim: t('comum.apagar'), nao: t('comum.cancelar'), perigo: true });
  if (!sim) return false;
  try {
    await porta.apagarPublicacao(p.id);
  } catch (erro) {
    ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
    return false;
  }
  ui.aviso(t('pub.apagada'), { tipo: 'ok' });
  if (aoSumir) aoSumir(p.id);
  return true;
}

function acender(botao, sim, { rotuloSim = null, rotuloNao = null } = {}) {
  if (!botao) return;
  botao.setAttribute('aria-pressed', sim ? 'true' : 'false');
  botao.classList.toggle('esp-acao-acesa', sim);
  botao.classList.toggle('leve-acao-acesa', sim);
  const desenho = botao.querySelector('.ic-leve');
  if (desenho) desenho.classList.toggle('ic-leve-cheio', sim);
  const rotulo = botao.querySelector('span');
  if (rotulo && rotuloSim && rotuloNao) rotulo.textContent = sim ? rotuloSim : rotuloNao;
}

function botoesDa(id, acao) {
  return [...document.querySelectorAll(`#tela [data-acao="${acao}"][data-pub="${id}"]`)];
}

async function guardar(p, aoMudar) {
  const sim = !(p.eu && p.eu.salvei);
  try {
    const r = await porta.salvar(p.id, sim);
    const salvei = r && typeof r.salvei === 'boolean' ? r.salvei : sim;
    p.eu = { ...(p.eu || {}), salvei };
    for (const b of botoesDa(p.id, 'pub-guardar')) acender(b, salvei, { rotuloSim: t('pub.guardado'), rotuloNao: t('pub.guardar') });
    if (r && r.naFila) ui.aviso(t('estado.vaiQuandoVoltar'), { tipo: 'info' });
    if (aoMudar) aoMudar(p);
  } catch (erro) {
    ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
  }
}

async function mandouBem(p, estado, aoMudar, { so = null } = {}) {
  if (!podeAgir(estado, 'mandouBem')) return;
  const sim = so === null ? !(p.eu && p.eu.curti) : so;
  // Toque duplo em quem já admirou: nada muda (o duplo só admira, nunca desfaz).
  if (Boolean(p.eu && p.eu.curti) === sim) return;
  try {
    const r = await porta.mandouBem(p.id, sim);
    const curti = r && typeof r.curti === 'boolean' ? r.curti : sim;
    const antes = Boolean(p.eu && p.eu.curti);
    p.eu = { ...(p.eu || {}), curti };
    if (Number.isInteger(p.curtidas) && antes !== curti) p.curtidas = Math.max(0, p.curtidas + (curti ? 1 : -1));
    for (const b of botoesDa(p.id, 'pub-mandou-bem')) acender(b, curti, { rotuloSim: t('leve.admirado'), rotuloNao: t('leve.admirar') });
    for (const l of document.querySelectorAll(`#tela [data-leve-admiraram="${p.id}"]`)) {
      l.textContent = textoDeAdmiraram(p.curtidas);
      l.hidden = !textoDeAdmiraram(p.curtidas);
    }
    if (r && r.naFila) ui.aviso(t('estado.vaiQuandoVoltar'), { tipo: 'info' });
    if (aoMudar) aoMudar(p);
  } catch (erro) {
    ui.aviso(fraseDoErro(erro), { tipo: 'erro' });
  }
}

/** O menu de uma publicação: ver menos (só no início), guardar, ver perfil, denunciar e bloquear; do autor, mudar e apagar. */
async function menuDaPublicacao(p, { eu, noInicio, aoSumir, aoMudar, aoBloquear }) {
  const minha = ehMinha(p, eu);
  const salvei = Boolean(p.eu && p.eu.salvei);
  const opcoes = [];
  if (noInicio && !minha) opcoes.push({ valor: 'ver-menos', rotulo: t('inicio.verMenos'), icone: 'menos' });
  if (noInicio && !minha && Array.isArray(p.porque) && p.porque.length) opcoes.push({ valor: 'porque', rotulo: t('inicio.porQue'), icone: 'info' });
  if (!minha) opcoes.push({ valor: 'guardar', rotulo: salvei ? t('pub.guardado') : t('pub.guardar'), icone: 'bandeira' });
  if (!minha && p.autor && typeof p.autor.id === 'string') opcoes.push({ valor: 'perfil', rotulo: t('pub.verPerfil'), icone: 'pessoa' });
  if (minha) {
    opcoes.push({ valor: 'mudar', rotulo: t('pub.mudar'), sub: t('pub.mudarLinha'), icone: 'lapis' });
    opcoes.push({ valor: 'apagar', rotulo: t('pub.apagar'), icone: 'lixeira' });
  } else {
    opcoes.push({ valor: 'denunciar', rotulo: t('pub.denunciar'), icone: 'alerta' });
    // Bloquear pelo menu da publicação (desenho, seção 3.13): a mesma pergunta do perfil e da conversa.
    if (p.autor && typeof p.autor.id === 'string') opcoes.push({ valor: 'bloquear', rotulo: t('perfil.bloquear'), icone: 'cadeado' });
  }
  const escolha = await ui.escolher({ titulo: t('pub.mais'), opcoes });
  if (escolha === 'ver-menos') {
    const qual = await ui.escolher({
      titulo: t('inicio.verMenos'),
      opcoes: [
        { valor: 'ver-menos-autor', rotulo: t('inicio.verMenosAutor', { apelido: (p.autor && p.autor.apelido) || '' }), icone: 'pessoa' },
        { valor: 'ver-menos-tipo', rotulo: t('inicio.verMenosTipo', { tipo: nomeDoTipo(p.tipo) }), icone: 'lista' },
      ],
    });
    if (!qual) return;
    try {
      await porta.sinal(p.id, qual);
    } catch {
      // o sinal é só ajuda para a ordem: o cartão sai da tela do mesmo jeito
    }
    ui.aviso(t('inicio.verMenosFeito'), { tipo: 'ok' });
    if (aoSumir) aoSumir(p.id);
    return;
  }
  if (escolha === 'porque') abrirPorque(p);
  else if (escolha === 'guardar') await guardar(p, aoMudar);
  else if (escolha === 'perfil') location.hash = `#comunidade-perfil-${p.autor.id}`;
  else if (escolha === 'denunciar') location.hash = `#comunidade-denunciar-publicacao-${p.id}`;
  else if (escolha === 'mudar') location.hash = `#comunidade-editar-${p.id}`;
  else if (escolha === 'apagar') await apagarPublicacao(p, { aoSumir });
  else if (escolha === 'bloquear' && await perguntarBloqueio(p.autor) && aoBloquear) aoBloquear(p.autor.id);
}

/**
 * Liga os toques dos cartões de uma tela.
 * @param {object} ctx o contexto da tela
 * @param {{estado: object, achar: (id: string) => object|null, noInicio?: boolean, aoSumir?: (id: string) => void,
 *   aoMudar?: (p: object) => void, aoComentar?: () => void, aoBloquear?: (perfil: string) => void}} o
 *   aoBloquear: depois de bloquear o autor pelo menu (sem ela, a tela é desenhada de novo).
 */
export function ligarCartoes(ctx, o) {
  const { estado, achar } = o;
  const eu = estado && estado.perfil ? estado.perfil.id : null;
  const pub = (el) => (el && el.dataset && el.dataset.pub ? achar(el.dataset.pub) : null);
  cartoesNovos(ctx.raiz);
  // A mídia do cartão: um toque abre (foto em tela cheia; vídeo em Vídeos de obra), dois toques admiram.
  ligarToqueDuplo(ctx.raiz, '[data-leve-midia]', {
    simples: (el) => {
      const p = pub(el);
      if (!p) return;
      const n = Number(el.dataset.n) || 0;
      const f = fotosValidas(p)[n];
      if (f && ehVideo(f)) location.hash = `#comunidade-videos-${p.id}`;
      else abrirFotoInteira(p, n);
    },
    duplo: (el) => {
      const p = pub(el);
      if (!p || ehMinha(p, eu) || (ehMinha(p, eu) === false && p.situacao && p.situacao !== 'publicada')) return;
      estrelaNaMidia(el);
      mandouBem(p, estado, o.aoMudar, { so: true });
    },
  });
  ctx.acoes({
    'pub-mandou-bem': (el) => {
      const p = pub(el);
      return p ? mandouBem(p, estado, o.aoMudar) : null;
    },
    'pub-guardar': (el) => {
      const p = pub(el);
      return p ? guardar(p, o.aoMudar) : null;
    },
    'pub-menu': (el) => {
      const p = pub(el);
      // Depois de bloquear, a tela pede tudo de novo (quem foi bloqueado some das listas); a publicação aberta sai.
      const aoBloquear = o.aoBloquear || (() => ctx.atualizar());
      return p ? menuDaPublicacao(p, { eu, noInicio: Boolean(o.noInicio), aoSumir: o.aoSumir, aoMudar: o.aoMudar, aoBloquear }) : null;
    },
    'pub-porque': (el) => {
      const p = pub(el);
      if (p) abrirPorque(p);
    },
    'pub-foto': (el) => {
      const p = pub(el);
      if (p) abrirFotoInteira(p, Number(el.dataset.n) || 0);
    },
    'pub-compartilhar': (el) => {
      const p = pub(el);
      return p ? compartilhar(p) : null;
    },
    'pub-comentar-rapido': (form, evento, valores) => {
      const p = pub(form);
      return p ? comentarRapido(form, p, estado, valores) : null;
    },
    'pub-ver-mais': (el) => {
      const cartao = el.closest('[data-esp-pub]');
      const texto = cartao && cartao.querySelector('[data-esp-texto]');
      el.remove();
      if (!texto) return;
      texto.classList.remove('esp-pub-texto-curto');
      texto.tabIndex = -1;
      ui.focar(texto);
    },
    'pub-quem-mandou-bem': (el) => (el.dataset.pub ? abrirQuemMandouBem(el.dataset.pub) : null),
    'pub-comentar': () => {
      if (o.aoComentar) o.aoComentar();
    },
  });
}

/**
 * Comentar direto do cartão: o campo de uma linha embaixo da publicação. O mesmo filtro de contato e ofensa da tela
 * da publicação roda antes; o comentário aparece na hora embaixo do cartão.
 */
async function comentarRapido(form, p, estado, valores) {
  const campo = form.querySelector('input[name="texto"]');
  const erro = form.querySelector('[data-leve-erro]');
  const dizer = (frase) => {
    if (!erro) return;
    erro.textContent = frase;
    erro.hidden = !frase;
  };
  const texto = String((valores && valores.texto) || '').trim();
  if (!texto) {
    if (campo) campo.focus();
    return;
  }
  if (!podeAgir(estado, 'comentar')) return;
  const achou = filtroDoTexto(texto, 'comentario');
  if (achou) {
    dizer(achou.marcas.length ? fraseDoMotivo(achou.marcas[0].motivo) : t('texto.trocar'));
    return;
  }
  dizer('');
  try {
    const r = await porta.comentar(p.id, texto, null);
    if (campo) campo.value = '';
    const lista = document.querySelector(`#tela [data-leve-novos="${p.id}"]`);
    if (lista) lista.insertAdjacentHTML('beforeend', String(html`<li class="leve-comentario-novo"><b>${t('pub.voce')}</b> <span>${texto}</span></li>`));
    p.comentarios = (Number.isInteger(p.comentarios) ? p.comentarios : 0) + 1;
    if (r && r.naFila) ui.aviso(t('estado.vaiQuandoVoltar'), { tipo: 'info' });
  } catch (falha) {
    const marcas = marcasDoServidor(falha, texto, 'texto');
    dizer(marcas.length ? fraseDoMotivo(marcas[0].motivo) : fraseDoErro(falha));
  }
}

/** Depois de pôr cartões novos na tela (Carregar mais): contadores e fotos. */
export function cartoesNovos(raiz) {
  ligarContadores(raiz);
  carregarFotos(raiz);
}

// ───────────────────────── filtro de texto na tela (desenho, seção 7.4) ─────────────────────────

/** Quantos trechos marcados aparecem embaixo do campo (o resto some junto quando a pessoa troca). */
const TRECHOS_NA_TELA = 5;

/**
 * O que o filtro do aparelho acha num texto (comentário, "o que faz"): `{ codigo, marcas }` (código do erro do
 * servidor e os trechos `{ trecho, inicio, fim, motivo }`), ou null quando o texto pode ir.
 */
export function filtroDoTexto(texto, onde) {
  const marcas = avisos(texto, { onde });
  const codigo = codigoDoErro(marcas);
  return codigo ? { codigo, marcas } : null;
}

/** A frase do motivo de um trecho marcado (do filtro do aparelho ou da resposta 422 do servidor). */
export function fraseDoMotivo(motivo) {
  const m = motivo === 'palavra' || motivo === 'ofensa' ? 'ofensa' : (['telefone', 'email', 'link'].includes(motivo) ? 'contato' : motivo);
  return typeof m === 'string' && temTexto(`texto.motivo.${m}`) ? t(`texto.motivo.${m}`) : t('texto.trocar');
}

/**
 * Os trechos que o servidor barrou num campo (422 `texto-com-*`: `campos: [{ campo, trecho, motivo }]`, contrato 5.4),
 * achados no texto que a pessoa mandou. Trecho que não está no texto não entra.
 * @param {unknown} erro ErroDaComunidade
 * @param {string} texto
 * @param {string} campo 'texto' (comentário) ou 'oQueFaz' (perfil)
 */
export function marcasDoServidor(erro, texto, campo) {
  const dados = (erro && erro.dados) || {};
  const lista = Array.isArray(dados.campos) ? dados.campos : [];
  const s = typeof texto === 'string' ? texto : '';
  const marcas = [];
  for (const m of lista) {
    if (!m || typeof m !== 'object' || (m.campo && m.campo !== campo)) continue;
    if (typeof m.trecho !== 'string' || !m.trecho) continue;
    const inicio = s.indexOf(m.trecho);
    if (inicio < 0) continue;
    marcas.push({ trecho: m.trecho, inicio, fim: inicio + m.trecho.length, motivo: typeof m.motivo === 'string' ? m.motivo : '' });
  }
  return marcas;
}

/**
 * Os trechos marcados, para ir logo embaixo do campo: cada trecho num <mark> (o texto entra como texto), com o motivo
 * ao lado. Lista curta (o campo de comentar fica fixo embaixo: o texto inteiro não cabe ali).
 * @param {{trecho: string, motivo: string}[]} marcas
 */
export function trechosMarcados(marcas) {
  const vistos = new Set();
  const unicos = (Array.isArray(marcas) ? marcas : []).filter((m) => {
    if (!m || typeof m.trecho !== 'string' || !m.trecho.trim()) return false;
    const chave = `${m.motivo}\u0000${m.trecho}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  }).slice(0, TRECHOS_NA_TELA);
  return html`${unicos.map((m) => html`<li class="esp-trecho" data-esp-trecho="${m.motivo}"><mark class="esp-marca" data-esp-marca="${m.motivo}">${m.trecho}</mark><span class="esp-trecho-motivo">${fraseDoMotivo(m.motivo)}</span></li>`)}`;
}

/**
 * Mostra (ou esconde, sem marcas) os trechos marcados numa lista da tela (`<ul data-esp-trechos hidden>`).
 * @param {Element|null} lista
 * @param {{trecho: string, motivo: string}[]} marcas
 */
export function mostrarTrechos(lista, marcas) {
  if (!lista) return;
  const conteudo = Array.isArray(marcas) && marcas.length ? String(trechosMarcados(marcas)) : '';
  lista.innerHTML = conteudo;
  lista.hidden = !conteudo;
}

/** Admirar (ou deixar de admirar) uma publicação: o mesmo do botão, para as telas leves (Vídeos de obra). */
export { mandouBem as admirarPublicacao };
