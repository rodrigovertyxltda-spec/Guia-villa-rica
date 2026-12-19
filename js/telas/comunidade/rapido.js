// Comunidade, Interage leve: publicar em dois toques (`comunidade-publicar`). Escolher a foto (uma ou várias) ou o
// vídeo (até 60 s), escrever a legenda se quiser e tocar "Publicar". Sem revisar, sem conferir foto por foto: a
// tela já diz numa linha o que não pode aparecer, e tocar "Publicar" é a confirmação. Por baixo continua tudo:
// a foto é redesenhada sem dados escondidos, o filtro de contato e golpe roda na legenda, a IA olha as fotos (quando
// a pessoa aceitou) e só avisa quando acha algo, e o servidor confere de novo antes de pôr no ar.
// As regras aparecem uma vez só, curtinhas, antes da primeira publicação. Os tipos de antes (serviço, dica, causo,
// meme...) ficam em "Outros tipos" (`comunidade-publicar-tipos`).

import * as ui from '../../ui.js';
import * as porta from '../../servicos/comunidade.js';
import { TAMANHOS, ehCidade } from '../../nucleo/comunidade-tipos.js';
import { t } from './textos.js';
import { abrirComGuarda, podeAgir, fraseDoErro, irMontarOPerfil, PRINCIPAL } from './casca.js';
import { ic, prepararMidia, fraseDaMidia } from './leve.js';
import { filtroDoTexto, fraseDoMotivo, marcasDoServidor } from './cartao.js';
import { lerMeuPerfil, motivoDaRecusa, fraseDaRecusa, frasesDasFaltas } from './publicar.js';
import { iaPodeOlhar, avisosDaIA } from './conferencia.js';
import { novaHistoria } from './historias.js';

const { html, cru } = ui;

const MAXIMO_DE_FOTOS = 10;

/** O que está sendo montado (fica se a pessoa sair e voltar sem publicar, enquanto o app está aberto). */
let montando = null;

function soltar() {
  if (montando) for (const m of montando.midias) URL.revokeObjectURL(m.previa);
  montando = null;
}

function cidadeDe(perfil) {
  const c = perfil && perfil.cidade;
  if (!c || typeof c !== 'object') return null;
  const cidade = { nome: c.nome, uf: c.uf, ...(c.codigo ? { codigo: c.codigo } : {}) };
  return ehCidade(cidade) ? cidade : null;
}

/** As regras, uma vez só e curtinhas. Devolve true quando a pessoa tocou "Combinado". */
async function regrasDaPrimeiraVez() {
  if (await porta.regrasRapidasVistas()) return true;
  const f = ui.folha({
    titulo: t('leve.primeiraVez'),
    conteudo: html`<div class="pilha" data-leve-regras>
      <ul class="leve-regras" role="list">
        <li>${ic('obras')}<span>${t('leve.regra1')}</span></li>
        <li>${ic('pessoa')}<span>${t('leve.regra2')}</span></li>
        <li>${ic('conversas')}<span>${t('leve.regra3')}</span></li>
        <li>${ic('admirar')}<span>${t('leve.regra4')}</span></li>
      </ul>
      ${ui.botao({ rotulo: t('eu.diretrizes'), href: '#comunidade-diretrizes', tipo: 'texto', largo: true })}
      ${ui.botao({ rotulo: t('leve.combinado'), acao: 'regras-ok', largo: true })}
    </div>`,
    acoes: { 'regras-ok': () => f.fechar(true) },
  });
  const ok = await f.fechada;
  if (ok === true) await porta.marcarRegrasRapidas();
  return ok === true;
}

function chip(nome, valor, rotulo, atual) {
  return html`<label class="leve-chip"><input type="radio" name="${nome}" value="${valor}"${valor === atual ? cru(' checked') : ''}><span>${rotulo}</span></label>`;
}

function telaDeEscolher() {
  return html`<section class="leve-publicar pilha" data-esp-tela="publicar" data-leve-publicar="escolher">
    <p class="mudo">${t('leve.escolherLinha')}</p>
    <div class="leve-escolhas">
      <button class="leve-escolha" type="button" data-acao="rapido-foto">${ic('foto')}<span>${t('leve.escolherFoto')}</span></button>
      <button class="leve-escolha" type="button" data-acao="rapido-video">${ic('video')}<span>${t('leve.escolherVideo')}</span></button>
      <button class="leve-escolha" type="button" data-acao="rapido-camera">${ic('camera')}<span>${t('leve.escolherCamera')}</span></button>
      <button class="leve-escolha" type="button" data-acao="rapido-agora">${ic('agora')}<span>${t('leve.escolherAgora')}</span></button>
    </div>
    <a class="leve-link" href="#comunidade-publicar-tipos">${t('leve.maisTipos')}</a>
  </section>`;
}

function telaDeMontar(m, aviso) {
  const video = m.midias.some((x) => x.tipo === 'video');
  return html`<form class="leve-publicar leve-montar pilha" data-esp-tela="publicar" data-leve-publicar="montar" data-acao="rapido-publicar" novalidate>
    <div class="leve-previas${m.midias.length > 1 ? ' leve-previas-varias' : ''}">${m.midias.map((x) => html`<div class="leve-previa">${x.tipo === 'video'
      ? html`<video src="${x.previa}" muted playsinline loop autoplay aria-label="${t('leve.video')}"></video>`
      : html`<img src="${x.previa}" alt="">`}</div>`)}</div>
    <button class="leve-trocar" type="button" data-acao="rapido-trocar">${ic('voltar')}<span>${t('leve.trocarMidia')}</span></button>
    <label class="leve-campo"><span class="so-leitor">${t('leve.legenda')}</span>
      <textarea name="texto" rows="2" maxlength="${TAMANHOS.legenda * 7}" placeholder="${t('leve.legenda')}">${m.texto}</textarea></label>
    <p class="leve-comentar-erro" role="alert" data-leve-erro hidden></p>
    <fieldset class="leve-chips"><legend>${t('leve.onde')}</legend>
      ${chip('onde', 'obras', t('leve.ondeObras'), m.onde)}${chip('onde', 'pessoal', t('leve.ondePessoal'), m.onde)}
    </fieldset>
    <fieldset class="leve-chips" data-leve-se="obras"${m.onde === 'obras' ? '' : cru(' hidden')}><legend>${t('leve.lugar')}</legend>
      ${chip('lugar', 'nao-da-para-saber', t('leve.lugarNaoDa'), m.lugar)}${chip('lugar', 'meu', t('leve.lugarMeu'), m.lugar)}${chip('lugar', 'cliente-deixou', t('leve.lugarCliente'), m.lugar)}
    </fieldset>
    <fieldset class="leve-chips" data-leve-se="pessoal"${m.onde === 'pessoal' ? '' : cru(' hidden')}><legend>${t('leve.pessoas')}</legend>
      ${chip('pessoas', 'nao', t('leve.pessoasNao'), m.pessoas)}${chip('pessoas', 'deixou', t('leve.pessoasDeixou'), m.pessoas)}
    </fieldset>
    ${aviso ? html`<p class="leve-aviso" role="alert" data-leve-ia>${ui.icone('alerta')}<span>${aviso}</span></p>` : ''}
    <p class="leve-confere">${ui.icone('cadeado')}<span>${t('leve.confere')}</span></p>
    ${ui.botao({ rotulo: aviso ? t('leve.publicarMesmo') : t('leve.publicar'), envia: true, largo: true, icone: video ? 'filme' : 'enviar', dados: PRINCIPAL })}
  </form>`;
}

/** `comunidade-publicar` */
export async function telaPublicarRapido(ctx) {
  const g = await abrirComGuarda(ctx);
  if (!g) return;
  const { estado } = g;
  if (estado.perfil && estado.perfil.soOlhar === true) {
    g.mostrar(html`<section class="leve-publicar pilha" data-esp-tela="publicar">
      <p>${t('estado.precisaPerfil', { isso: t('estado.isso.publicar') })}</p>
      ${ui.botao({ rotulo: t('estado.criarApelido'), acao: 'rapido-apelido', largo: true, dados: PRINCIPAL })}
    </section>`);
    ctx.acoes({ 'rapido-apelido': () => irMontarOPerfil() });
    return;
  }
  const perfil = await lerMeuPerfil(estado);
  const cidade = cidadeDe(perfil);
  let avisoDaIA = '';

  const desenhar = () => {
    if (montando && montando.midias.length) g.mostrar(telaDeMontar(montando, avisoDaIA));
    else g.mostrar(telaDeEscolher());
    const form = ctx.raiz.querySelector('form[data-leve-publicar="montar"]');
    if (form) {
      form.addEventListener('change', () => {
        const onde = form.querySelector('input[name="onde"]:checked');
        if (onde && montando) montando.onde = onde.value;
        for (const fs of form.querySelectorAll('[data-leve-se]')) fs.hidden = fs.dataset.leveSe !== (montando && montando.onde);
        const lugar = form.querySelector('input[name="lugar"]:checked');
        if (lugar && montando) montando.lugar = lugar.value;
        const pessoas = form.querySelector('input[name="pessoas"]:checked');
        if (pessoas && montando) montando.pessoas = pessoas.value;
      });
      form.addEventListener('input', (e) => {
        if (montando && e.target && e.target.name === 'texto') montando.texto = e.target.value;
      });
      // Enter no celular pula linha; no teclado com Ctrl/⌘ + Enter publica.
      form.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
      });
    }
  };

  const escolher = async ({ aceita, camera = false, varios = false }) => {
    if (!(await regrasDaPrimeiraVez())) return;
    const escolhidos = await ui.escolherArquivo({ aceita, camera, varios });
    const arquivos = (Array.isArray(escolhidos) ? escolhidos : (escolhidos ? [escolhidos] : [])).slice(0, MAXIMO_DE_FOTOS);
    if (!arquivos.length) return;
    const temVideo = arquivos.some((a) => /^video\//.test(a.type || ''));
    const usar = temVideo ? [arquivos.find((a) => /^video\//.test(a.type || ''))] : arquivos;
    const midias = [];
    for (const a of usar) {
      try {
        midias.push(await prepararMidia(a));
      } catch (falha) {
        for (const x of midias) URL.revokeObjectURL(x.previa);
        ui.aviso(fraseDaMidia(falha), { tipo: 'erro' });
        return;
      }
    }
    soltar();
    montando = { midias, texto: '', onde: 'obras', lugar: 'nao-da-para-saber', pessoas: 'nao', assinatura: `${Date.now()}` };
    avisoDaIA = '';
    desenhar();
    // A IA olha as fotos por trás (só quando a pessoa aceitou); só aparece algo se ela achar.
    if (iaPodeOlhar(estado)) {
      const achados = new Set();
      for (const x of midias) {
        const r = await avisosDaIA(x.grande);
        for (const c of r.avisos || []) achados.add(t(`ia.aviso.${c}`));
      }
      if (achados.size && montando && montando.midias === midias) {
        avisoDaIA = [...achados].join(' ');
        desenhar();
      }
    }
  };

  desenhar();

  ctx.acoes({
    'rapido-foto': () => (podeAgir(estado, 'publicar') ? escolher({ aceita: 'image/*', varios: true }) : null),
    'rapido-video': () => (podeAgir(estado, 'publicar') ? escolher({ aceita: 'video/*' }) : null),
    'rapido-camera': () => (podeAgir(estado, 'publicar') ? escolher({ aceita: 'image/*,video/*', camera: true }) : null),
    'rapido-agora': () => (podeAgir(estado, 'publicar') ? novaHistoria(estado, () => ctx.ir('comunidade')) : null),
    'rapido-trocar': () => {
      soltar();
      desenhar();
    },
    'rapido-publicar': async (form, evento, valores) => {
      if (!montando) return;
      const erro = form.querySelector('[data-leve-erro]');
      const dizer = (x) => {
        erro.textContent = x;
        erro.hidden = !x;
        if (x) erro.scrollIntoView({ block: 'center' });
      };
      if (!cidade) {
        dizer(t('leve.semCidade'));
        return;
      }
      const texto = String(valores.texto || '').trim();
      const achou = texto ? filtroDoTexto(texto, 'publicacao') : null;
      if (achou) {
        dizer(achou.marcas.length ? fraseDoMotivo(achou.marcas[0].motivo) : t('texto.trocar'));
        return;
      }
      dizer('');
      const obras = montando.onde !== 'pessoal';
      const botao = form.querySelector('button[type="submit"] span');
      if (botao) botao.textContent = t('leve.publicando');
      try {
        await porta.publicarRapido({
          tipo: obras ? 'obra' : 'dia-a-dia',
          texto,
          extra: obras ? { lugar: montando.lugar } : { pessoasNaFoto: montando.pessoas === 'deixou' ? 'deixou' : 'nao' },
          cidade,
          midias: montando.midias,
          conferiFotos: true,
          assinatura: montando.assinatura,
        });
      } catch (falha) {
        if (botao) botao.textContent = avisoDaIA ? t('leve.publicarMesmo') : t('leve.publicar');
        const marcas = marcasDoServidor(falha, texto, 'texto');
        const motivo = motivoDaRecusa(falha);
        const faltas = falha && falha.codigo === 'campo-invalido' && falha.dados && Array.isArray(falha.dados.campos) ? frasesDasFaltas(falha.dados.campos) : [];
        dizer(marcas.length ? fraseDoMotivo(marcas[0].motivo) : (motivo ? fraseDaRecusa(motivo) : (faltas[0] || fraseDoErro(falha))));
        return;
      }
      soltar();
      ui.aviso(t('leve.publicado'), { tipo: 'ok' });
      ctx.ir('comunidade');
    },
  });
}
