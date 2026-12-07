// "Fotos da obra": a sequência guiada, como fotografar documento (seção 5.7).
// O app pede, uma por vez, só as etapas EM ANDAMENTO ("Quarto 1 · Chapisco e reboco" → câmera → próxima), com
// "pular". Depois de cada foto sugere o avanço (último percentual mais 10 pontos, até 90; simulação da leitura de
// foto por IA, js/servicos/ia.js) e a pessoa confirma ou corrige. Só a "foto de conclusão" leva a 100% e tira a etapa
// da sequência. No fim pergunta "começar outra etapa?" e lista as não iniciadas: a foto de início põe a etapa em
// andamento; antes de etapa que cobre instalações (reboco, contrapiso, forro) pede as fotos dos embutidos.
//
// A posição da sequência fica guardada no aparelho (chave goi-fotos-sequencia-<obra>-<membro>) e é gravada ANTES de
// abrir a câmera: se a página recarregar com a câmera aberta, a tela volta no mesmo passo e pede a foto de novo.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as ia from '../../servicos/ia.js';
import {
  efeitoDaFoto, filaDeFotos, pedeFotosDeEmbutidos, embutidosQueFaltam, percentualDaEtapa, rotuloDaEtapa, TETO_SEM_CONCLUSAO,
} from '../../nucleo/cronograma.js';
import { medicaoDaFoto } from '../../nucleo/medicoes.js';
import { verPendente, pegarPendente, avisoDoPendente } from '../inicio/pendentes.js';
import { vale, rotulo } from '../../nucleo/modelo.js';
import { html, botao, campo, lista, nota, vazio, selo, icone, aviso, confirmar, escolherArquivo, lerNumero, percentual, dataHora } from '../../ui.js';
import { botaoDuvida } from '../duvida.js';
import {
  INSTALACOES, rota, veFotos, semAcesso, exigir, quemAge, registroDoHistorico, lerBase, etapasPermitidas,
  guardarFoto, enderecosDasFotos, lerDaObra, FOTO_QUE_NAO_ABRE,
} from './comum.js';

const VERSAO = 1;
// Sequência parada há mais de 12 horas não é retomada: começa outra (a obra já mudou).
const VALIDADE_MS = 12 * 60 * 60 * 1000;
const FASES = new Set(['andamento', 'outra', 'embutidos', 'inicio', 'fim']);

const chave = (obraId, membroId) => `fotos-sequencia-${obraId}-${membroId}`;

function membroDe(ctx) {
  const a = ctx.atuante;
  return (a && a.membro && a.membro.id) || (ctx.conta && ctx.conta.id) || 'eu';
}

/** Sequência guardada desta pessoa nesta obra, ou null (nenhuma, de outra versão ou velha demais). */
export function lerSequencia(ctx) {
  const s = dados.local.ler(chave(ctx.obraId, membroDe(ctx)));
  if (!s || typeof s !== 'object' || s.v !== VERSAO || s.obra !== ctx.obraId || !FASES.has(s.fase) || !Array.isArray(s.fila)) return null;
  if (!Number.isFinite(s.desde) || tempo.milissegundos() - s.desde > VALIDADE_MS) return null;
  return s;
}

/** Esquece a sequência guardada (e a foto que ainda esperava confirmação). */
export function esquecerSequencia(ctx) {
  const s = dados.local.ler(chave(ctx.obraId, membroDe(ctx)));
  if (s && s.pendente && dados.idValido(s.pendente.arquivo)) dados.apagarArquivo(s.pendente.arquivo).catch(() => {});
  dados.local.apagar(chave(ctx.obraId, membroDe(ctx)));
}

function novaSequencia(ctx, base, permitida) {
  const fila = filaDeFotos(base.etapas.filter(permitida), base.locais);
  return {
    v: VERSAO,
    obra: ctx.obraId,
    membro: membroDe(ctx),
    desde: tempo.milissegundos(),
    fila: fila.emAndamento.map((e) => e.etapa),
    i: 0,
    fase: fila.emAndamento.length ? 'andamento' : 'outra',
    etapa: null,
    voltarPara: null,
    pendente: null,
    camera: null,
    perdida: false,
    feitas: [],
    puladas: [],
    pulouEmbutidos: [],
  };
}

/**
 * Percentual do campo numérico: o número que o campo entende (valueAsNumber), arredondado. "1e2" é 100, e não 12;
 * "55,5" que o campo não entende é null. Sem o campo numérico, lê o texto do jeito brasileiro.
 */
export function lerPercentual(campoDoPercentual, texto) {
  const doCampo = campoDoPercentual && typeof campoDoPercentual.valueAsNumber === 'number' && campoDoPercentual.type === 'number'
    ? campoDoPercentual.valueAsNumber
    : lerNumero(String(texto ?? ''));
  if (doCampo === null || !Number.isFinite(doCampo)) return null;
  return Math.round(doCampo);
}

/** Sequência guardada que passou das 12 horas com uma foto ainda sem confirmar (ou null). */
function sequenciaVelhaComFoto(ctx) {
  const s = dados.local.ler(chave(ctx.obraId, membroDe(ctx)));
  if (!s || typeof s !== 'object' || s.v !== VERSAO || s.obra !== ctx.obraId || !FASES.has(s.fase) || !Array.isArray(s.fila)) return null;
  if (!s.pendente || !dados.idValido(s.pendente.arquivo)) return null;
  return Number.isFinite(s.desde) && tempo.milissegundos() - s.desde > VALIDADE_MS ? s : null;
}

/** Antes de descartar a foto não confirmada de uma sequência velha, a pessoa decide. */
function telaDaFotoVelha(ctx, velha) {
  ctx.mostrar(html`<div class="pilha fotos-seq" data-foto-velha>
    ${nota({ tipo: 'alerta', titulo: 'Uma foto não confirmada vai ser descartada.', texto: `Ela foi tirada${velha.pendente.quando ? ` em ${dataHora(velha.pendente.quando)}` : ''} e a sequência ficou parada mais de 12 horas.` })}
    ${botao({ rotulo: 'Voltar e confirmar a foto', acao: 'retomar-velha', icone: 'certo', largo: true })}
    ${botao({ rotulo: 'Descartar e começar de novo', acao: 'descartar-velha', tipo: 'secundario', largo: true })}
  </div>`);
  ctx.acoes({
    'retomar-velha': () => {
      dados.local.gravar(chave(ctx.obraId, membroDe(ctx)), { ...velha, desde: tempo.milissegundos() });
      ctx.atualizar();
    },
    'descartar-velha': () => {
      esquecerSequencia(ctx);
      ctx.atualizar();
    },
  });
  return null;
}

export async function renderFotografar(ctx) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  const porta = ctx.permissao('mandarFoto');
  if (!porta.ok) {
    return vazio({
      icone: 'camera',
      titulo: 'Fotos da obra',
      texto: porta.texto || 'Você não pode mandar fotos nesta obra.',
      acoes: botao({ rotulo: 'Ver as fotos', href: `#${rota(ctx.obraId, 'galeria')}`, tipo: 'secundario' }),
    });
  }

  const permitidas = await etapasPermitidas(ctx);
  const permitida = (etapa) => !permitidas || permitidas.has(etapa.id);
  let base = await lerBase(ctx.obraId);
  let s = lerSequencia(ctx);
  if (!s) {
    const velha = sequenciaVelhaComFoto(ctx);
    if (velha) return telaDaFotoVelha(ctx, velha);
    esquecerSequencia(ctx);
    s = novaSequencia(ctx, base, permitida);
  } else if (s.camera) {
    // A página recarregou com a câmera aberta: a foto não chegou. Volta no mesmo passo e pede de novo.
    s.camera = null;
    s.perdida = true;
  }
  const salvar = () => dados.local.gravar(chave(ctx.obraId, s.membro), s);
  salvar();

  const etapaDoc = (id) => {
    const e = base.mapaDeEtapas.get(id);
    return e && vale(e) ? e : null;
  };
  const rotuloDe = (etapa) => rotuloDaEtapa(etapa, base.mapaDeLocais);

  function descartarPendente() {
    if (s.pendente && dados.idValido(s.pendente.arquivo)) dados.apagarArquivo(s.pendente.arquivo).catch(() => {});
    s.pendente = null;
  }

  // Põe a sequência num passo que ainda vale: etapa concluída em outro lugar, removida ou que não é desta pessoa
  // sai da fila; o passo de embutidos ou de início de uma etapa que já começou volta para a pergunta.
  function ajustar() {
    for (let volta = 0; volta < 1000; volta += 1) {
      if (s.fase === 'andamento') {
        if (s.i >= s.fila.length) {
          descartarPendente();
          s.fase = 'outra';
          continue;
        }
        const e = etapaDoc(s.fila[s.i]);
        if (!e || e.situacao !== 'em-andamento' || !permitida(e)) {
          descartarPendente();
          s.i += 1;
          s.perdida = false;
          continue;
        }
        if (s.pendente && s.pendente.etapa !== e.id) descartarPendente();
        return;
      }
      if (s.fase === 'embutidos' || s.fase === 'inicio') {
        const e = etapaDoc(s.etapa);
        const aindaVale = e && permitida(e) && (s.fase === 'embutidos' ? e.situacao !== 'concluida' : e.situacao === 'nao-iniciada');
        if (!aindaVale) {
          s.fase = s.voltarPara === 'andamento' ? 'andamento' : 'outra';
          s.etapa = null;
          s.voltarPara = null;
          s.perdida = false;
          continue;
        }
        return;
      }
      return;
    }
  }

  // ───────── desenho de cada passo ─────────

  // O botão de dúvida fica na linha do alto, ao lado de "Parar": não aumenta a tela (na confirmação, o "Confirmar"
  // precisa caber acima da barra de baixo em 360 × 740).
  const topo = (texto, sobre = 'as fotos da obra') => html`<div class="fotos-seq-topo">
    <p class="fotos-passo mudo">${texto}</p>
    <span class="lado-com-duvida">${botaoDuvida('fotos', { rotulo: sobre })}${botao({ rotulo: 'Parar', href: `#${rota(ctx.obraId, 'fotos')}`, tipo: 'texto' })}</span>
  </div>`;

  const avisoDaCamera = () => (s.perdida ? html`<div data-foto-perdida>${nota({ tipo: 'alerta', texto: 'A página recarregou antes de a foto chegar. Tire a foto de novo.' })}</div>` : '');

  function passoAndamento() {
    const etapa = etapaDoc(s.fila[s.i]);
    const atual = percentualDaEtapa(etapa);
    const sugestao = ia.sugerirAvanco(atual);
    const nome = rotuloDe(etapa);
    const contagem = `Etapa ${s.i + 1} de ${s.fila.length} em andamento`;
    if (s.pendente && s.pendente.tipo === 'conclusao') {
      return html`<div class="pilha fotos-seq" data-confirmar-foto data-fase="andamento" data-tipo="conclusao" data-etapa="${etapa.id}">
        ${topo(contagem)}
        <h2 class="fotos-alvo" tabindex="-1" data-foco data-rotulo-da-etapa>${nome}</h2>
        <figure class="fotos-previa" data-previa>${previa(nome)}</figure>
        ${nota({ tipo: 'ok', texto: 'Foto de conclusão: a etapa vai para 100% e sai da sequência.' })}
        <div class="fotos-botoes">
          ${botao({ rotulo: 'Concluir a etapa (100%)', acao: 'confirmar-conclusao', icone: 'certo', largo: true })}
          ${botao({ rotulo: 'Não é a conclusão', acao: 'nao-e-conclusao', tipo: 'secundario', largo: true })}
          ${botao({ rotulo: 'Tirar outra foto', acao: 'tirar', dados: { tipo: 'conclusao' }, tipo: 'texto', icone: 'camera', largo: true })}
        </div>
      </div>`;
    }
    if (s.pendente) {
      return html`<div class="pilha fotos-seq" data-confirmar-foto data-fase="andamento" data-tipo="andamento" data-etapa="${etapa.id}">
        ${topo(contagem, 'quanto a etapa andou')}
        <h2 class="fotos-alvo" tabindex="-1" data-foco data-rotulo-da-etapa>${nome}</h2>
        <figure class="fotos-previa" data-previa>${previa(nome)}</figure>
        <form data-acao="confirmar-foto" class="pilha-p" novalidate>
          ${campo({ rotulo: 'Quanto da etapa está pronto (%)', nome: 'percentual', tipo: 'number', modo: 'numeric', valor: sugestao, dica: `Estava em ${atual}%. Sugestão do app: ${sugestao}%. Corrija se for diferente.` })}
          <p class="campo-erro" data-erro-percentual hidden></p>
          <p class="lado pequeno mudo">${selo('simulacao', 'sugestão por regra')}<span>Último percentual mais 10 pontos, até 90.</span></p>
          ${botao({ rotulo: 'Confirmar', envia: true, icone: 'certo', largo: true })}
        </form>
        <div class="fotos-botoes">
          ${botao({ rotulo: 'É a foto de conclusão', acao: 'e-conclusao', tipo: 'secundario', largo: true })}
          ${botao({ rotulo: 'Tirar outra foto', acao: 'tirar', dados: { tipo: 'andamento' }, tipo: 'texto', icone: 'camera', largo: true })}
          ${botao({ rotulo: 'Pular esta etapa', acao: 'pular', tipo: 'texto', largo: true })}
        </div>
      </div>`;
    }
    const faltamEmbutidos = pedeFotosDeEmbutidos(etapa, base.fotos) ? embutidosQueFaltam(etapa, base.fotos) : [];
    return html`<div class="pilha fotos-seq fotos-captura" data-captura data-fase="andamento" data-etapa="${etapa.id}">
      ${topo(contagem)}
      <h2 class="fotos-alvo" tabindex="-1" data-foco data-rotulo-da-etapa>${nome}</h2>
      <p class="fotos-agora">Agora em <strong data-percentual-atual="${atual}">${percentual(atual)}</strong>. Depois da foto, o app sugere <strong data-sugestao="${sugestao}">${percentual(sugestao)}</strong>.</p>
      ${avisoDaCamera()}
      ${faltamEmbutidos.length ? html`<div class="pilha-p" data-faltam-embutidos="${faltamEmbutidos.join(' ')}">${nota({ tipo: 'alerta', texto: textoDoQueFalta(faltamEmbutidos) })}${botao({ rotulo: 'Fotografar canos e fios', acao: 'ir-embutidos', tipo: 'secundario', largo: true })}</div>` : ''}
      <div class="fotos-botoes">
        ${botao({ rotulo: 'Tirar foto', acao: 'tirar', dados: { tipo: 'andamento' }, icone: 'camera', largo: true })}
        ${botao({ rotulo: 'Foto de conclusão', acao: 'tirar', dados: { tipo: 'conclusao' }, tipo: 'secundario', icone: 'certo', largo: true })}
        ${botao({ rotulo: 'Pular', acao: 'pular', tipo: 'texto', largo: true })}
      </div>
      <p class="mudo pequeno">Só a foto de conclusão leva a etapa a 100%.</p>
    </div>`;
  }

  function passoOutra() {
    const naoIniciadas = filaDeFotos(base.etapas.filter(permitida), base.locais).naoIniciadas;
    const feitas = s.feitas.length;
    return html`<div class="pilha fotos-seq" data-outra data-fase="outra">
      ${topo(feitas ? `${feitas === 1 ? '1 foto guardada' : `${feitas} fotos guardadas`} nesta sequência` : 'Etapas em andamento: pronto')}
      <h2 tabindex="-1" data-foco>Começar outra etapa?</h2>
      ${botao({ rotulo: 'Não, terminar', acao: 'terminar', tipo: 'secundario', largo: true })}
      ${naoIniciadas.length
    ? html`<p class="mudo">Ou toque na etapa que vai começar. A foto de início põe a etapa em andamento.</p>
          <div data-nao-iniciadas>${lista(naoIniciadas.map((e) => ({
    titulo: e.rotulo,
    sub: e.cobreInstalacoes ? 'Pede antes as fotos de canos e fios' : 'Não iniciada',
    icone: 'camera',
    acao: 'comecar-etapa',
    dados: { etapa: e.etapa },
  })))}</div>`
    : html`<p class="mudo" data-sem-nao-iniciadas>Não há etapa por começar.</p>`}
      ${botao({ rotulo: 'Fotografar canos e fios', href: `#${rota(ctx.obraId, 'fotografar-embutidos')}`, tipo: 'texto', icone: 'camera', largo: true })}
    </div>`;
  }

  function passoEmbutidos() {
    const etapa = etapaDoc(s.etapa);
    const nome = rotuloDe(etapa);
    const contar = (instalacao) => base.fotos.filter((f) => f.etapa === etapa.id && f.tipo === 'embutidos' && f.instalacao === instalacao).length;
    const linha = (instalacao) => {
      const n = contar(instalacao);
      const nomeDaInstalacao = INSTALACOES[instalacao];
      return html`<div class="fotos-embutido" data-instalacao="${instalacao}" data-quantas="${n}">
        <div class="cresce"><strong>Foto da ${nomeDaInstalacao}</strong><p class="mudo pequeno">${n ? (n === 1 ? '1 foto guardada' : `${n} fotos guardadas`) : 'Ainda sem foto'}</p></div>
        ${botao({ rotulo: n ? 'Tirar mais uma' : `Fotografar a ${nomeDaInstalacao}`, acao: 'tirar', dados: { tipo: 'embutidos', instalacao }, tipo: n ? 'secundario' : 'primario', icone: 'camera' })}
      </div>`;
    };
    const algumaFoto = contar('eletrica') + contar('hidraulica') > 0;
    const faltam = embutidosQueFaltam(etapa, base.fotos);
    return html`<div class="pilha fotos-seq fotos-captura" data-captura data-fase="embutidos" data-etapa="${etapa.id}">
      ${topo('Antes de fechar as paredes e o piso')}
      <h2 class="fotos-alvo" tabindex="-1" data-foco data-rotulo-da-etapa>${nome}</h2>
      <p>Esta etapa cobre canos e fios. Fotografe a elétrica e a hidráulica embutidas antes de começar. As fotos vão para a memória da casa.</p>
      ${avisoDaCamera()}
      <div class="pilha-p">${linha('eletrica')}${linha('hidraulica')}</div>
      ${algumaFoto && faltam.length ? html`<div data-falta-instalacao="${faltam.join(' ')}">${nota({ tipo: 'alerta', texto: textoDoQueFalta(faltam) })}</div>` : ''}
      <div class="fotos-botoes">
        ${botao({ rotulo: 'Continuar', acao: 'continuar-embutidos', tipo: algumaFoto ? 'primario' : 'secundario', icone: 'avancar', largo: true })}
        ${botao({ rotulo: 'Pular estas fotos', acao: 'pular-embutidos', tipo: 'texto', largo: true })}
      </div>
    </div>`;
  }

  function passoInicio() {
    const etapa = etapaDoc(s.etapa);
    const nome = rotuloDe(etapa);
    return html`<div class="pilha fotos-seq fotos-captura" data-captura data-fase="inicio" data-etapa="${etapa.id}">
      ${topo('Foto de início')}
      <h2 class="fotos-alvo" tabindex="-1" data-foco data-rotulo-da-etapa>${nome}</h2>
      <p>A foto de início põe a etapa em andamento.</p>
      ${avisoDaCamera()}
      <div class="fotos-botoes">
        ${botao({ rotulo: 'Tirar foto de início', acao: 'tirar', dados: { tipo: 'inicio' }, icone: 'camera', largo: true })}
        ${botao({ rotulo: 'Voltar', acao: 'voltar-para-outra', tipo: 'secundario', icone: 'voltar', largo: true })}
      </div>
    </div>`;
  }

  function passoFim(resumo) {
    const linhas = resumo.feitas.map((f) => {
      const etapa = base.mapaDeEtapas.get(f.etapa);
      return {
        titulo: etapa ? rotuloDe(etapa) : 'Etapa removida',
        sub: f.tipo === 'andamento' ? `andamento · ${percentual(f.percentual)}` : rotulo('tipoDeFoto', f.tipo),
        icone: f.tipo === 'conclusao' ? 'certo' : 'camera',
      };
    });
    const n = resumo.feitas.length;
    const puladas = resumo.puladas.length;
    return html`<div class="pilha fotos-seq" data-fim data-fase="fim">
      <div class="vazio"><div class="vazio-icone">${icone('certo')}</div><h2 tabindex="-1" data-foco>Pronto</h2>
        <p class="mudo" data-quantas-fotos="${n}">${n ? (n === 1 ? '1 foto guardada neste aparelho.' : `${n} fotos guardadas neste aparelho.`) : 'Nenhuma foto nova.'}${puladas ? ` ${puladas === 1 ? '1 etapa pulada.' : `${puladas} etapas puladas.`}` : ''}</p>
      </div>
      ${n ? lista(linhas) : ''}
      ${botao({ rotulo: 'Ver as fotos', href: `#${rota(ctx.obraId, 'galeria')}`, icone: 'pilhaDeFotos', largo: true })}
      ${botao({ rotulo: 'Voltar para Fotos', href: `#${rota(ctx.obraId, 'fotos')}`, tipo: 'secundario', largo: true })}
    </div>`;
  }

  let enderecoDaPrevia = null;
  const previa = (nome) => (enderecoDaPrevia
    ? html`<img class="fotos-previa-img" src="${enderecoDaPrevia}" alt="${`Foto de ${nome}`}" decoding="async">`
    : html`<p class="mudo">A foto não está neste aparelho.</p>`);

  let vezDoDesenho = 0;
  let passoAnterior = null;
  async function desenhar(resumoDoFim = null) {
    const minhaVez = ++vezDoDesenho;
    base = await lerBase(ctx.obraId);
    if (minhaVez !== vezDoDesenho) return;
    let conteudo;
    if (resumoDoFim) {
      conteudo = passoFim(resumoDoFim);
    } else {
      ajustar();
      salvar();
      enderecoDaPrevia = null;
      if (s.pendente) {
        const mapa = await enderecosDasFotos([{ arquivo: s.pendente.arquivo }]);
        if (minhaVez !== vezDoDesenho) return;
        enderecoDaPrevia = mapa.get(s.pendente.arquivo) || null;
      }
      if (s.fase === 'andamento') conteudo = passoAndamento();
      else if (s.fase === 'embutidos') conteudo = passoEmbutidos();
      else if (s.fase === 'inicio') conteudo = passoInicio();
      else conteudo = passoOutra();
    }
    // A foto que veio da barra de baixo da tela inicial: o próximo "Tirar a foto" usa ela, sem abrir a câmera.
    const daBarra = !resumoDoFim && s.fase !== 'fim' ? verPendente('foto-da-obra', ctx.obraId) : null;
    if (daBarra && !s.pendente) conteudo = html`${avisoDoPendente(daBarra, 'Ela entra no lugar da próxima foto que você tirar aqui: toque em tirar a foto na etapa certa.')}${conteudo}`;
    ctx.mostrar(conteudo);
    const passo = resumoDoFim ? 'fim' : `${s.fase}:${s.fase === 'andamento' ? s.fila[s.i] : s.etapa}:${s.pendente ? s.pendente.tipo : ''}`;
    if (passoAnterior !== null && passo !== passoAnterior) {
      window.scrollTo(0, 0);
      const foco = ctx.raiz.querySelector('[data-foco]');
      if (foco) foco.focus({ preventScroll: true });
    }
    passoAnterior = passo;
  }

  // ───────── gravação ─────────

  // Grava a foto (e o que ela muda) numa transação. Lê a etapa de novo: outra aba pode tê-la concluído ou
  // começado. Devolve a foto, null (não gravou) ou 'repetida' (este arquivo já tem foto: outra aba confirmou).
  async function gravarFoto(o) {
    const etapa = await lerDaObra('etapas', o.etapa, ctx.obraId);
    if (!etapa || !vale(etapa)) {
      aviso('Esta etapa não existe mais.', { tipo: 'erro' });
      return null;
    }
    if ((o.tipo === 'andamento' || o.tipo === 'conclusao') && etapa.situacao !== 'em-andamento') {
      aviso(etapa.situacao === 'concluida' ? 'Esta etapa já foi concluída.' : 'Esta etapa não está em andamento.', { tipo: 'erro' });
      return null;
    }
    if (o.tipo === 'inicio' && etapa.situacao !== 'nao-iniciada') {
      aviso('Esta etapa já começou.', { tipo: 'erro' });
      return null;
    }
    if (o.tipo === 'embutidos' && etapa.situacao === 'concluida') {
      aviso('Esta etapa já foi concluída.', { tipo: 'erro' });
      return null;
    }
    const quem = quemAge(ctx);
    const agora = tempo.agora();
    const foto = {
      id: dados.novoId(),
      obra: ctx.obraId,
      local: etapa.local || null,
      etapa: etapa.id,
      tipo: o.tipo,
      arquivo: o.arquivo,
      percentualSugerido: o.sugerido ?? null,
      percentualInformado: o.informado ?? null,
      quem: quem.id,
      quemNome: quem.nome,
      // A hora da foto é a de quando ela chegou do aparelho, não a do toque em "Confirmar".
      quando: o.quando || agora,
    };
    if (o.tipo === 'embutidos') foto.instalacao = o.instalacao;
    const pares = [{ colecao: 'fotos', doc: foto }];
    if (o.tipo !== 'embutidos') {
      pares.push({ colecao: 'etapas', doc: { id: etapa.id }, mudar: (atual) => efeitoDaFoto(atual, o.tipo, o.informado) });
    }
    const medicao = medicaoDaFoto(foto, { novoId: dados.novoId, agora });
    if (medicao) pares.push({ colecao: 'medicoes', doc: medicao });
    const nome = rotuloDe(etapa);
    if (o.tipo === 'inicio') pares.push(registroDoHistorico(ctx, `começou a etapa ${nome} com a foto de início`, `etapas/${etapa.id}`));
    if (o.tipo === 'conclusao') pares.push(registroDoHistorico(ctx, `concluiu a etapa ${nome} com a foto de conclusão`, `etapas/${etapa.id}`));
    const r = await dados.gravarSeConferir(
      { colecao: 'fotos', onde: { obra: ctx.obraId } },
      (docs) => !docs.some((f) => !f.removido && f.arquivo === o.arquivo),
      pares,
    );
    if (!r.gravou) {
      aviso('Esta foto já foi guardada (talvez em outra aba).', { tipo: 'info' });
      return 'repetida';
    }
    return foto;
  }

  async function receberFoto(arquivo, pedido) {
    if (s.camera !== pedido) return; // outro toque já pediu outra foto
    s.camera = null;
    if (!arquivo) {
      salvar();
      return;
    }
    if (!(await exigir(ctx, 'mandarFoto'))) {
      salvar();
      return;
    }
    const id = await guardarFoto(arquivo);
    if (!id) {
      salvar();
      aviso(/^image\//.test(arquivo.type || '') ? FOTO_QUE_NAO_ABRE : 'Escolha uma foto.', { tipo: 'erro' });
      return;
    }
    s.perdida = false;
    if (pedido.tipo === 'andamento' || pedido.tipo === 'conclusao') {
      descartarPendente();
      s.pendente = { arquivo: id, tipo: pedido.tipo, etapa: pedido.etapa, quando: tempo.agora() };
      salvar();
      await desenhar();
      return;
    }
    const foto = await gravarFoto({ tipo: pedido.tipo, etapa: pedido.etapa, arquivo: id, instalacao: pedido.instalacao });
    if (!foto || foto === 'repetida') {
      if (!foto) dados.apagarArquivo(id).catch(() => {});
      salvar();
      await desenhar();
      return;
    }
    if (pedido.tipo === 'inicio') {
      s.feitas.push({ etapa: pedido.etapa, tipo: 'inicio', percentual: null });
      s.fase = 'outra';
      s.etapa = null;
      s.voltarPara = null;
      aviso('Etapa começada. Ela entra na sequência da próxima vez.', { tipo: 'ok' });
    } else {
      s.feitas.push({ etapa: pedido.etapa, tipo: 'embutidos', percentual: null });
      aviso(`Foto da ${INSTALACOES[pedido.instalacao] || 'instalação'} guardada.`, { tipo: 'ok' });
    }
    salvar();
    await desenhar();
  }

  function etapaDoPasso() {
    if (s.fase === 'andamento') return s.fila[s.i] || null;
    return s.etapa || null;
  }

  function seguirDepoisDosEmbutidos() {
    if (s.voltarPara === 'andamento') {
      s.fase = 'andamento';
      s.etapa = null;
    } else if (s.voltarPara === 'outra') {
      s.fase = 'outra';
      s.etapa = null;
    } else {
      s.fase = 'inicio';
    }
    s.voltarPara = null;
    s.perdida = false;
  }

  async function avancar() {
    descartarPendente();
    s.i += 1;
    s.perdida = false;
    salvar();
    await desenhar();
  }

  async function terminar() {
    const resumo = { feitas: [...s.feitas], puladas: [...s.puladas] };
    descartarPendente();
    esquecerSequencia(ctx);
    await desenhar(resumo);
  }

  ctx.acoes({
    // Abre a câmera. A posição é gravada ANTES (localStorage é síncrono): se a página recarregar, volta aqui.
    // Sem "return" da promessa: se o aparelho não avisar a desistência da câmera, o botão não fica preso.
    tirar: (el) => {
      const etapa = etapaDoPasso();
      if (!etapa) return;
      const tipo = el.dataset.tipo;
      if (!['andamento', 'conclusao', 'embutidos', 'inicio'].includes(tipo)) return;
      const instalacao = tipo === 'embutidos' && Object.hasOwn(INSTALACOES, el.dataset.instalacao) ? el.dataset.instalacao : null;
      if (tipo === 'embutidos' && !instalacao) return;
      const pedido = { tipo, etapa, instalacao, desde: tempo.agora() };
      s.camera = pedido;
      salvar();
      const daBarra = pegarPendente('foto-da-obra', ctx.obraId);
      (daBarra ? Promise.resolve(daBarra.arquivo) : escolherArquivo({ aceita: 'image/*', camera: true }))
        .then((arquivo) => receberFoto(arquivo, pedido))
        .catch((erro) => {
          console.error('Erro ao guardar a foto:', erro);
          aviso('Não deu para guardar a foto. Tente de novo.', { tipo: 'erro' });
        });
    },
    'confirmar-foto': async (form, evento, valores) => {
      const erro = form.querySelector('[data-erro-percentual]');
      const n = lerPercentual(form.elements.percentual, valores.percentual);
      const mostrarErro = (texto) => {
        erro.textContent = texto;
        erro.hidden = false;
        form.elements.percentual.setAttribute('aria-invalid', 'true');
        form.elements.percentual.focus();
        delete form.dataset.enviado;
      };
      if (n === null || n < 0 || n > 100) return mostrarErro('Escreva um número de 0 a 99.');
      if (n > TETO_SEM_CONCLUSAO) return mostrarErro('100% só com a foto de conclusão.');
      if (!s.pendente || s.fase !== 'andamento') return desenhar();
      if (!(await exigir(ctx, 'mandarFoto'))) return null;
      const etapa = etapaDoc(s.fila[s.i]);
      if (!etapa) return desenhar();
      const sugerido = ia.sugerirAvanco(percentualDaEtapa(etapa));
      const foto = await gravarFoto({ tipo: 'andamento', etapa: etapa.id, arquivo: s.pendente.arquivo, sugerido, informado: n, quando: s.pendente.quando });
      if (!foto) return desenhar();
      if (foto === 'repetida') {
        s.pendente = null;
        return avancar();
      }
      s.pendente = null;
      s.feitas.push({ etapa: etapa.id, tipo: 'andamento', percentual: n });
      aviso(`Foto guardada. ${rotuloDe(etapa)}: ${n}%.`, { tipo: 'ok' });
      return avancar();
    },
    'confirmar-conclusao': async () => {
      if (!s.pendente || s.pendente.tipo !== 'conclusao' || s.fase !== 'andamento') return desenhar();
      if (!(await exigir(ctx, 'mandarFoto'))) return null;
      const etapa = etapaDoc(s.fila[s.i]);
      if (!etapa) return desenhar();
      const foto = await gravarFoto({ tipo: 'conclusao', etapa: etapa.id, arquivo: s.pendente.arquivo, sugerido: 100, informado: 100, quando: s.pendente.quando });
      if (!foto) return desenhar();
      if (foto === 'repetida') {
        s.pendente = null;
        return avancar();
      }
      s.pendente = null;
      s.feitas.push({ etapa: etapa.id, tipo: 'conclusao', percentual: 100 });
      aviso(`Etapa concluída: ${rotuloDe(etapa)}.`, { tipo: 'ok' });
      return avancar();
    },
    'e-conclusao': () => {
      if (!s.pendente) return desenhar();
      s.pendente.tipo = 'conclusao';
      salvar();
      return desenhar();
    },
    'nao-e-conclusao': () => {
      if (!s.pendente) return desenhar();
      s.pendente.tipo = 'andamento';
      salvar();
      return desenhar();
    },
    pular: () => {
      if (s.fase !== 'andamento') return desenhar();
      const etapa = s.fila[s.i];
      if (etapa && !s.puladas.includes(etapa)) s.puladas.push(etapa);
      return avancar();
    },
    'ir-embutidos': () => {
      if (s.fase !== 'andamento') return desenhar();
      descartarPendente();
      s.etapa = s.fila[s.i];
      s.voltarPara = 'andamento';
      s.fase = 'embutidos';
      s.perdida = false;
      salvar();
      return desenhar();
    },
    'comecar-etapa': (el) => {
      const etapa = etapaDoc(el.dataset.etapa);
      if (!etapa || etapa.situacao !== 'nao-iniciada' || !permitida(etapa)) return desenhar();
      s.etapa = etapa.id;
      s.voltarPara = null;
      s.perdida = false;
      s.fase = pedeFotosDeEmbutidos(etapa, base.fotos) && !s.pulouEmbutidos.includes(etapa.id) ? 'embutidos' : 'inicio';
      salvar();
      return desenhar();
    },
    'continuar-embutidos': async () => {
      if (s.fase !== 'embutidos') return desenhar();
      const etapa = etapaDoc(s.etapa);
      if (etapa && pedeFotosDeEmbutidos(etapa, base.fotos)) {
        // Faltando uma das duas (ou as duas): é o mesmo que pular, com o aviso do que falta.
        if (!(await confirmarPulo(embutidosQueFaltam(etapa, base.fotos)))) return null;
        if (!s.pulouEmbutidos.includes(etapa.id)) s.pulouEmbutidos.push(etapa.id);
      }
      seguirDepoisDosEmbutidos();
      salvar();
      return desenhar();
    },
    'pular-embutidos': async () => {
      if (s.fase !== 'embutidos') return desenhar();
      const daEtapa = etapaDoc(s.etapa);
      if (!(await confirmarPulo(daEtapa ? embutidosQueFaltam(daEtapa, base.fotos) : []))) return null;
      if (s.etapa && !s.pulouEmbutidos.includes(s.etapa)) s.pulouEmbutidos.push(s.etapa);
      seguirDepoisDosEmbutidos();
      salvar();
      return desenhar();
    },
    'voltar-para-outra': () => {
      s.fase = 'outra';
      s.etapa = null;
      s.voltarPara = null;
      s.perdida = false;
      salvar();
      return desenhar();
    },
    terminar: () => terminar(),
  });

  await desenhar();
  return null;
}

/**
 * "Fotografar canos e fios": escolhe qualquer etapa não concluída e abre a sequência no passo das fotos da elétrica
 * e da hidráulica embutidas (também para etapa que o app não marcou como "esconde canos e fios", como as do pacote
 * carregado antes desta regra). Depois das fotos, a sequência volta para "começar outra etapa?".
 */
export async function renderEscolherEmbutidos(ctx) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  const porta = ctx.permissao('mandarFoto');
  if (!porta.ok) {
    return vazio({
      icone: 'tomada',
      titulo: 'Canos e fios',
      texto: porta.texto || 'Você não pode mandar fotos nesta obra.',
      acoes: botao({ rotulo: 'Ver as fotos de canos e fios', href: `#${rota(ctx.obraId, 'embutidos')}`, tipo: 'secundario' }),
    });
  }
  ctx.observar(['etapas', 'fotos']);
  const permitidas = await etapasPermitidas(ctx);
  const permitida = (etapa) => !permitidas || permitidas.has(etapa.id);
  const base = await lerBase(ctx.obraId);
  const fila = filaDeFotos(base.etapas.filter(permitida), base.locais);
  const abertas = [...fila.emAndamento, ...fila.naoIniciadas];
  const subDe = (e) => {
    const etapa = base.mapaDeEtapas.get(e.etapa);
    const faltam = etapa ? embutidosQueFaltam(etapa, base.fotos) : [];
    if (!faltam.length) return 'Já tem as fotos da elétrica e da hidráulica';
    return faltam.length === 1 ? `Falta a foto da ${INSTALACOES[faltam[0]]}` : 'Sem foto de canos e fios';
  };
  ctx.mostrar(html`<div class="pilha fotos-seq" data-escolher-embutidos>
    <h2 tabindex="-1" data-foco>Fotografar canos e fios</h2>
    <p class="explica">Fotografe a elétrica e a hidráulica antes de fechar parede, piso ou forro.</p>
    ${abertas.length
    ? html`<div data-etapas-abertas="${abertas.length}">${lista(abertas.map((e) => ({
      titulo: e.rotulo,
      sub: subDe(e),
      icone: 'camera',
      acao: 'escolher-embutidos',
      dados: { etapa: e.etapa },
    })))}</div>`
    : html`<p class="mudo" data-sem-etapas-abertas>Todas as etapas estão concluídas.</p>`}
    ${botao({ rotulo: 'Voltar para Fotos', href: `#${rota(ctx.obraId, 'fotos')}`, tipo: 'secundario', largo: true })}
  </div>`);
  ctx.acoes({
    'escolher-embutidos': (el) => {
      const etapa = base.mapaDeEtapas.get(el.dataset.etapa);
      if (!etapa || !vale(etapa) || etapa.situacao === 'concluida' || !permitida(etapa)) return;
      let s = lerSequencia(ctx);
      if (!s) {
        esquecerSequencia(ctx);
        s = novaSequencia(ctx, base, permitida);
      }
      // Depois das fotos, volta para onde estava (a etapa em andamento da fila, ou "começar outra etapa?").
      s.voltarPara = s.fase === 'andamento' ? 'andamento' : 'outra';
      s.etapa = etapa.id;
      s.fase = 'embutidos';
      s.camera = null;
      s.perdida = false;
      dados.local.gravar(chave(ctx.obraId, s.membro), s);
      ctx.ir(rota(ctx.obraId, 'fotografar'));
    },
  });
  return null;
}

/** "Esta etapa ainda não tem as fotos de canos e fios" ou, faltando uma só, a que falta. */
function textoDoQueFalta(faltam) {
  if (faltam.length === 1) return `Falta a foto da ${INSTALACOES[faltam[0]] || 'instalação'} embutida.`;
  return 'Esta etapa ainda não tem as fotos de canos e fios embutidos.';
}

function confirmarPulo(faltam = []) {
  return confirmar({
    titulo: faltam.length === 1 ? `Seguir sem a foto da ${INSTALACOES[faltam[0]] || 'instalação'}?` : 'Pular as fotos de canos e fios?',
    texto: 'Depois do reboco, do contrapiso ou do forro, os canos e fios ficam escondidos. Sem estas fotos, a memória da casa fica sem o caminho deles.',
    sim: 'Pular mesmo assim',
    nao: 'Voltar e fotografar',
    perigo: true,
  });
}
