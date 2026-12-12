// Ponto ("Registro de presença"): o "Cheguei" e o "Saí" de quem trabalha na obra, conferidos pela localização do
// celular (pedido do dono, 12/12/2026). As regras são de js/nucleo/ponto.js; aqui ficam a tela, o pedido da posição e
// a gravação.
//
// - A localização é pedida UMA vez, só no toque do "Cheguei" ou do "Saí" (getCurrentPosition). Nada de
//   acompanhar a pessoa: nunca watchPosition, nunca em segundo plano.
// - Do ponto, fica gravado só o resultado (na obra, fora do local, sem localização), a precisão e a distância de
//   10 em 10 m. A posição de quem bateu o ponto não é guardada em lugar nenhum.
// - Sem permissão, sem GPS ou sem o local da obra, o ponto fica marcado do mesmo jeito ("sem localização").
// - O "Cheguei" marca a presença do dia (dia inteiro) quando ninguém marcou nada; o resto continua com quem toca a
//   obra, nos três botões de sempre. Nada desconta sozinho.
// - Quem trabalha vê só o próprio ponto; titular, consultor e construtor veem e batem o da equipe e marcam o local.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { html, botao, campo, lista, nota, secao, aviso, etiqueta, vazio, icone, folha as abrirFolha } from '../../ui.js';
import { marcarPresenca, idDaPresenca, pessoaRemovida } from '../../nucleo/folha.js';
import {
  RAIO_PADRAO, RAIO_MINIMO, RAIO_MAXIMO, conferirPonto, registroDoPonto, resumoDoDia, montarLocalDaObra,
  localDaObraValido, raioValido, textoDaHora, textoDoSelo, tomDoSelo, ajudaSemLocal, textoDaDistancia,
} from '../../nucleo/ponto.js';
import { somarDias } from '../../nucleo/datas.js';
import {
  lerEquipe, exigir, registroDoHistorico, diaJaPago, quemAge, euNaEquipe, OBSERVADAS, semAcesso, seloSimulado,
  rotaDaEquipe, NOME_DA_FRACAO,
} from './comum.js';
import { presencaDoDia, naoVeioNoDia, textoDoDia } from './presencas.js';
import { seloDoPonto, sugestaoDoPonto } from './ponto-selo.js';

export { seloDoPonto, sugestaoDoPonto };

/** A frase de sempre sobre a localização (aparece antes do primeiro ponto e no pé da tela). */
export const FRASE_DA_LOCALIZACAO = 'O app usa a localização só na hora de bater o ponto, para conferir se você está na obra. Não acompanha você.';

/** Rota da tela do ponto de uma obra. */
export function rotaDoPonto(obraId) {
  return `obra-${obraId}-equipe-ponto`;
}

// ───────────────────────── a escolha de usar a localização (neste aparelho) ─────────────────────────

function chaveDaEscolha(ctx) {
  const conta = ctx.conta && ctx.conta.id ? String(ctx.conta.id).replace(/[^a-z0-9]/gi, '') : 'sem-conta';
  return `ponto-localizacao-${conta}`;
}

/** 'sim' (usa a localização), 'nao' (bate sem) ou null (ainda não respondeu neste aparelho). */
export function escolhaDaLocalizacao(ctx) {
  const v = dados.local.ler(chaveDaEscolha(ctx));
  return v === 'sim' || v === 'nao' ? v : null;
}

function guardarEscolha(ctx, valor) {
  dados.local.gravar(chaveDaEscolha(ctx), valor === 'sim' ? 'sim' : 'nao');
}

/** A folha da primeira vez: a frase da localização e as duas saídas. Resolve 'sim', 'nao' ou null (fechou). */
function perguntarALocalizacao() {
  const f = abrirFolha({
    titulo: 'Ponto com a localização',
    conteudo: html`<div class="pilha" data-pergunta-localizacao>
      <p class="folha-texto">${FRASE_DA_LOCALIZACAO}</p>
      <p class="folha-texto mudo">O que fica guardado é só se você estava na obra, a que distância (de 10 em 10 metros) e a hora. Onde você está não fica guardado.</p>
      <div class="folha-acoes">
        ${botao({ rotulo: 'Usar a localização', acao: 'sim', icone: 'pinoRelogio', largo: true })}
        ${botao({ rotulo: 'Bater sem localização', acao: 'nao', tipo: 'secundario', largo: true })}
      </div>
    </div>`,
    acoes: { sim: () => f.fechar('sim'), nao: () => f.fechar('nao') },
  });
  return f.fechada;
}

// ───────────────────────── a posição, uma vez ─────────────────────────

/**
 * Pede a posição do celular UMA vez (alta precisão, sem posição guardada de antes).
 * @returns {Promise<{lat: number, lng: number, precisao: number}|{erro: 'negado'|'sem-gps'}>}
 */
export function pedirPosicao({ espera = 20000 } = {}) {
  const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null;
  if (!geo || typeof geo.getCurrentPosition !== 'function') return Promise.resolve({ erro: 'sem-gps' });
  return new Promise((resolver) => {
    let pronto = false;
    const fim = (v) => {
      if (pronto) return;
      pronto = true;
      resolver(v);
    };
    // Rede de segurança: alguns aparelhos nunca chamam de volta quando a pessoa não responde ao pedido.
    const relogio = setTimeout(() => fim({ erro: 'sem-gps' }), espera + 2000);
    try {
      geo.getCurrentPosition((p) => {
        clearTimeout(relogio);
        const c = p && p.coords;
        if (!c) return fim({ erro: 'sem-gps' });
        return fim({ lat: c.latitude, lng: c.longitude, precisao: c.accuracy });
      }, (e) => {
        clearTimeout(relogio);
        fim({ erro: e && e.code === 1 ? 'negado' : 'sem-gps' });
      }, { enableHighAccuracy: true, timeout: espera, maximumAge: 0 });
    } catch {
      clearTimeout(relogio);
      fim({ erro: 'sem-gps' });
    }
  });
}

// ───────────────────────── pedaços de tela ─────────────────────────

function textoDoRegistro(p) {
  const tipo = p.tipo === 'entrada' ? 'Chegada' : 'Saída';
  return `${tipo} ${p.hora || ''}`.trim();
}

function subDoRegistro(p, nomes) {
  const partes = [];
  if (p.situacao !== 'sem-local' && Number.isFinite(p.distancia)) partes.push(`a ${textoDaDistancia(p.distancia)} do local`);
  if (Number.isFinite(p.precisao)) partes.push(`precisão de ${textoDaDistancia(p.precisao)}`);
  if (p.paraOutro) partes.push(`batido por ${nomes.get(p.registradoPor) || 'quem toca a obra'}`);
  return partes.join(' · ') || undefined;
}

function listaDeRegistros(pontos, nomes, { comDia = false } = {}) {
  return lista(pontos.map((p) => ({
    titulo: comDia ? `${textoDoDia(p.dia)} · ${textoDoRegistro(p)}` : textoDoRegistro(p),
    sub: subDoRegistro(p, nomes),
    selos: [etiqueta(p.situacao === 'dentro' ? 'na obra' : (p.situacao === 'fora' ? 'fora do local' : 'sem localização'), tomDoSelo(p)), seloSimulado(p)],
  })));
}

/** O botão grande do ponto de uma pessoa: "Cheguei" ou "Saí". */
export function botaoDoPonto(pessoa, proximo, { pequeno = false } = {}) {
  const rotulo = proximo === 'saida' ? 'Saí' : 'Cheguei';
  const nome = pequeno ? `${rotulo}: ${pessoa.nome || 'pessoa'}` : `${rotulo} (bater o ponto)`;
  return html`<button type="button" class="ponto-botao${pequeno ? ' ponto-botao-pequeno' : ''}" data-acao="bater-ponto" data-pessoa="${pessoa.id}" data-tipo="${proximo}" aria-label="${nome}">
    ${icone('pinoRelogio')}<span>${rotulo}</span>
  </button>`;
}

/**
 * O cartão do próprio ponto (quem trabalha): o botão grande, o que já foi batido hoje e as linhas de ajuda.
 * Usado na tela do ponto e na tela da equipe de quem trabalha.
 */
export function cartaoDoMeuPonto(ctx, base, eu, obra, { comLink = false } = {}) {
  const hoje = tempo.diaLocal();
  const resumo = resumoDoDia(base.pontos, eu.id, hoje);
  const ultimo = resumo.pontos[resumo.pontos.length - 1] || null;
  const escolha = escolhaDaLocalizacao(ctx);
  const comLocal = localDaObraValido(obra && obra.localDoPonto);
  let ajuda = '';
  if (ultimo && ultimo.situacao === 'sem-local') ajuda = ajudaSemLocal(ultimo.motivo);
  else if (!comLocal) ajuda = ajudaSemLocal('sem-local-da-obra');
  return html`<section class="cartao cartao-destaque ponto-cartao" data-meu-ponto="${eu.id}" data-proximo="${resumo.proximo}">
    <header class="cartao-topo"><div class="cartao-titulos">
      <h3>Ponto de hoje</h3>
      <p class="mudo" data-ponto-dia="${hoje}">${textoDoDia(hoje)}</p>
    </div></header>
    <div class="cartao-corpo pilha-p">
      ${resumo.entrada ? html`<p data-ponto-hoje>${seloDoPonto(resumo)}</p>` : html`<p class="mudo" data-ponto-hoje="">Ainda sem ponto hoje.</p>`}
      ${botaoDoPonto(eu, resumo.proximo)}
      ${escolha === null && comLocal ? html`<p class="mudo pequeno" data-frase-localizacao>${FRASE_DA_LOCALIZACAO}</p>` : ''}
      ${escolha === 'nao' && comLocal ? html`<p class="mudo pequeno" data-sem-localizacao-escolhido>Neste celular o ponto está sem localização. ${botao({ rotulo: 'Usar a localização', acao: 'ponto-usar-localizacao', tipo: 'texto' })}</p>` : ''}
      ${ajuda ? html`<p class="mudo pequeno" data-ajuda-localizacao>${ajuda}</p>` : ''}
      ${comLink ? botao({ rotulo: 'Ver meus registros de ponto', href: `#${rotaDoPonto(ctx.obraId)}`, tipo: 'texto', icone: 'pinoRelogio', largo: true }) : ''}
    </div>
  </section>`;
}

// ───────────────────────── gravar ─────────────────────────

/**
 * Bate o ponto de uma pessoa agora: pergunta a localização (só se a obra tem o local marcado), confere, grava o
 * registro e, no "Cheguei" sem nada marcado no dia, a presença (dia inteiro). Tudo na mesma transação.
 * @returns {Promise<object|null>} o registro gravado, ou null
 */
export async function baterPonto(ctx, pessoaId, { aoEsperar } = {}) {
  const hoje = tempo.diaLocal();
  const base = await lerEquipe(ctx.obraId);
  const pessoa = base.ativos.find((p) => p.id === pessoaId);
  if (!pessoa) {
    aviso('Essa pessoa não está mais na equipe.', { tipo: 'erro' });
    return null;
  }
  const eu = euNaEquipe(ctx, base);
  const minha = Boolean(eu && eu.id === pessoaId);
  const acao = minha && !ctx.pode('marcarPresencaOutros') ? 'marcarPresencaPropria' : 'marcarPresencaOutros';
  if (!(await exigir(ctx, acao))) return null;
  const tipo = resumoDoDia(base.pontos, pessoaId, hoje).proximo;

  // A localização: só com o local da obra marcado, e só depois de a pessoa dizer que pode (uma vez por aparelho).
  const obra = (await dados.ler('obras', ctx.obraId)) || ctx.obra || {};
  const local = obra.localDoPonto;
  let posicao = null;
  let motivo = null;
  if (localDaObraValido(local)) {
    let escolha = escolhaDaLocalizacao(ctx);
    if (escolha === null) {
      escolha = await perguntarALocalizacao();
      if (escolha === null) return null; // fechou a folha: nada marcado
      guardarEscolha(ctx, escolha);
    }
    if (escolha === 'sim') {
      if (typeof aoEsperar === 'function') aoEsperar();
      const r = await pedirPosicao();
      if (r.erro) motivo = r.erro;
      else posicao = r;
    } else {
      motivo = 'recusou';
    }
  }
  const resultado = conferirPonto({ local, posicao, motivo });
  posicao = null; // a posição não sai daqui

  const quem = quemAge(ctx);
  const agora = tempo.agora();
  const hora = textoDaHora(tempo.horaLocal(agora));
  const registro = { id: dados.novoId(), ...registroDoPonto({ obra: ctx.obraId, pessoa: pessoaId, dia: hoje, tipo, quando: agora, hora, resultado, registradoPor: quem.id, paraOutro: !minha }) };
  const nome = pessoa.nome || 'pessoa da equipe';
  const oQue = tipo === 'entrada' ? 'chegada' : 'saída';
  const pares = [
    { colecao: 'pontos', doc: registro },
    registroDoHistorico(ctx, minha ? `bateu o ponto: ${oQue} às ${hora} (${textoDoSelo({ ...registro, hora: '' })})` : `bateu o ponto de ${nome}: ${oQue} às ${hora} (${textoDoSelo({ ...registro, hora: '' })})`, `pontos/${registro.id}`),
  ];
  // O "Cheguei" conta como presença (dia inteiro) quando o dia ainda não tem nada marcado. Presença já marcada,
  // "Não veio" marcado por alguém ou dia já pago: fica como está (quem toca a obra decide).
  let marcouPresenca = false;
  if (tipo === 'entrada' && !presencaDoDia(base.presencas, pessoaId, hoje) && !naoVeioNoDia(base.naoVieram, pessoaId, hoje) && !diaJaPago(pessoaId, hoje, base.pagamentos)) {
    const id = idDaPresenca(pessoaId, hoje);
    const doc = marcarPresenca(base.presencas, { obra: ctx.obraId, pessoa: pessoaId, dia: hoje, fracao: 1, marcadoPor: quem.id, agora });
    pares.push({ colecao: 'presencas', doc: { ...doc, id, removido: false, origem: 'ponto' } });
    pares.push(registroDoHistorico(ctx, minha ? `marcou "cheguei" pelo ponto (${NOME_DA_FRACAO[1]})` : `marcou ${NOME_DA_FRACAO[1]} para ${nome} pelo ponto`, `presencas/${id}`));
    marcouPresenca = true;
  }
  await dados.gravarVarios(pares);
  const comoFicou = registro.situacao === 'dentro' ? 'na obra' : (registro.situacao === 'fora' ? 'fora do local' : 'sem localização');
  const quemTexto = minha ? '' : `${nome}: `;
  aviso(`${quemTexto}${tipo === 'entrada' ? 'Chegada' : 'Saída'} às ${hora}, ${comoFicou}.${marcouPresenca ? ' Presença do dia marcada.' : ''}`, { tipo: registro.situacao === 'dentro' ? 'ok' : 'info' });
  return registro;
}

/** Ações do ponto para qualquer tela que mostre o botão (a do ponto, a da equipe). */
export function acoesDoPonto(ctx) {
  return {
    // O ligar() da tela já ignora o segundo toque enquanto o primeiro não termina (aria-busy).
    'bater-ponto': async (el) => {
      const rotulo = el.querySelector('span');
      const antes = rotulo ? rotulo.textContent : '';
      try {
        await baterPonto(ctx, el.dataset.pessoa, {
          aoEsperar: () => { if (rotulo && el.isConnected) rotulo.textContent = 'Pegando a localização…'; },
        });
      } finally {
        if (rotulo && el.isConnected) rotulo.textContent = antes;
      }
    },
    'ponto-usar-localizacao': () => {
      guardarEscolha(ctx, 'sim');
      ctx.atualizar();
    },
  };
}

// ───────────────────────── o local da obra ─────────────────────────

async function gravarLocalDaObra(ctx, mudar, texto) {
  if (!(await exigir(ctx, 'marcarPresencaOutros'))) return false;
  const obra = await dados.ler('obras', ctx.obraId);
  if (!obra || obra.removido || obra.situacao === 'fechada') {
    aviso('Esta obra está fechada. No arquivo só dá para ver.', { tipo: 'erro' });
    return false;
  }
  const novo = mudar(obra.localDoPonto || null);
  if (!novo) return false;
  await dados.gravarVarios([
    { colecao: 'obras', doc: { ...obra, localDoPonto: novo } },
    registroDoHistorico(ctx, texto(novo), `obras/${ctx.obraId}`),
  ]);
  return true;
}

function cartaoDoLocal(ctx, obra) {
  const local = obra && obra.localDoPonto;
  const tem = localDaObraValido(local);
  const pode = ctx.pode('marcarPresencaOutros');
  return html`<section class="cartao" data-local-da-obra="${tem ? 'marcado' : 'sem'}">
    <header class="cartao-topo"><span class="cartao-icone azulejo g-equipe">${icone('pino')}</span><div class="cartao-titulos">
      <h3>Local da obra</h3>
      <p class="mudo">${tem ? `Marcado · raio de ${raioValido(local.raio)} m${Number.isFinite(local.precisao) ? ` · precisão de ${textoDaDistancia(local.precisao)}` : ''}` : 'Ainda não marcado. Sem ele, o ponto fica sem localização.'}</p>
    </div></header>
    ${pode ? html`<div class="cartao-corpo pilha-p">
      <p class="mudo pequeno">${tem ? 'Para marcar de novo, vá até o meio da obra e toque abaixo.' : 'Uma vez só: vá até o meio da obra e toque abaixo. O app guarda esse ponto e confere o ponto de quem chega.'}</p>
      ${botao({ rotulo: 'Estou na obra agora', acao: 'marcar-local', icone: 'pino', largo: true, tipo: tem ? 'secundario' : 'primario' })}
      ${tem ? html`<form class="ponto-raio" data-acao="salvar-raio" novalidate>
        ${campo({ tipo: 'number', nome: 'raio', rotulo: 'Raio (metros)', valor: raioValido(local.raio), modo: 'numeric', dica: `De ${RAIO_MINIMO} a ${RAIO_MAXIMO} m. Até essa distância do ponto marcado conta como "na obra".` })}
        ${botao({ rotulo: 'Salvar o raio', envia: true, tipo: 'secundario', largo: true })}
      </form>` : ''}
    </div>` : ''}
  </section>`;
}

// ───────────────────────── a tela ─────────────────────────

async function renderPonto(ctx, obraId) {
  ctx.observar([...OBSERVADAS, 'obras']);
  const gere = ctx.pode('marcarPresencaOutros');
  const proprio = ctx.pode('marcarPresencaPropria');
  if (!gere && !proprio) {
    return semAcesso(ctx, 'O ponto é de quem trabalha na obra e de quem toca a obra.');
  }
  const base = await lerEquipe(obraId);
  const obra = (await dados.ler('obras', obraId)) || ctx.obra || {};
  const eu = euNaEquipe(ctx, base);
  const euAtivo = eu && !pessoaRemovida(eu) ? eu : null;
  const hoje = tempo.diaLocal();
  if (!gere && !euAtivo) {
    return vazio({
      icone: 'turma',
      titulo: 'Seu nome ainda não está na equipe',
      texto: 'Peça a quem toca a obra para ligar o seu nome a uma pessoa da equipe. Depois disso você bate o seu ponto aqui.',
      acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${obraId}`, tipo: 'secundario' }),
    });
  }
  const nomes = new Map([
    ...base.membros.map((m) => [m.id, m.nome || '']),
    ...(ctx.conta && ctx.conta.id ? [[ctx.conta.id, ctx.conta.nome || '']] : []),
  ]);
  const calculaveis = base.ativos.filter((p) => p.registrado !== true);
  // Quem trabalha vê só o próprio ponto: os da equipe nem são lidos para a tela.
  const desde = somarDias(hoje, -6);
  const meus = euAtivo ? base.pontos.filter((p) => p.pessoa === euAtivo.id && p.dia >= desde && p.removido !== true)
    .sort((a, b) => String(b.quando).localeCompare(String(a.quando))) : [];
  const daEquipeHoje = gere ? base.pontos.filter((p) => p.dia === hoje && p.removido !== true)
    .sort((a, b) => String(b.quando).localeCompare(String(a.quando))) : [];
  const nomeDaPessoa = new Map(base.equipe.map((p) => [p.id, p.nome || 'Sem nome']));

  // Quem toca a obra e ainda não marcou o local: o "Local da obra" vem primeiro (é o primeiro passo).
  const localPrimeiro = gere && !localDaObraValido(obra.localDoPonto);
  ctx.mostrar(html`
    ${localPrimeiro ? cartaoDoLocal(ctx, obra) : ''}
    ${euAtivo && proprio ? cartaoDoMeuPonto(ctx, base, euAtivo, obra) : ''}
    ${gere ? secao('Equipe hoje', calculaveis.length
    ? html`<p class="mudo pequeno">${textoDoDia(hoje)}. Ao bater o ponto por outra pessoa, o local conferido é o do seu celular.</p>
        <ul class="equipe-presencas" data-ponto-da-equipe>${calculaveis.map((p) => {
    const r = resumoDoDia(base.pontos, p.id, hoje);
    const presenca = presencaDoDia(base.presencas, p.id, hoje);
    return html`<li class="equipe-linha-presenca ponto-linha" data-ponto-de="${p.id}">
            <div class="equipe-linha-topo">
              <span class="equipe-nome">${p.nome || 'Sem nome'}</span>
              <span class="mudo pequeno">${p.funcao || ''}</span>
              ${seloDoPonto(r)}
            </div>
            ${presenca ? html`<p class="mudo pequeno">Presença: ${NOME_DA_FRACAO[Number(presenca.fracao) === 0.5 ? 0.5 : 1]}</p>` : ''}
            ${sugestaoDoPonto(r, presenca)}
            ${botaoDoPonto(p, r.proximo, { pequeno: true })}
          </li>`;
  })}</ul>
        ${botao({ rotulo: 'Ajustar a presença de hoje', href: `#${rotaDaEquipe(obraId)}`, tipo: 'texto', icone: 'turma', largo: true })}`
    : html`<p class="mudo">Ninguém na equipe ainda.</p>`, undefined, 'turma') : ''}
    ${localPrimeiro ? '' : cartaoDoLocal(ctx, obra)}
    ${euAtivo && proprio ? secao('Seus registros (7 dias)', meus.length
    ? html`<div data-meus-registros="${meus.length}">${listaDeRegistros(meus, nomes, { comDia: true })}</div>`
    : html`<p class="mudo" data-meus-registros="0">Nenhum registro ainda.</p>`) : ''}
    ${gere ? secao('Registros de hoje', daEquipeHoje.length
    ? html`<div data-registros-da-equipe="${daEquipeHoje.length}">${lista(daEquipeHoje.map((p) => ({
      titulo: `${nomeDaPessoa.get(p.pessoa) || 'Sem nome'} · ${textoDoRegistro(p)}`,
      sub: subDoRegistro(p, nomes),
      selos: [etiqueta(p.situacao === 'dentro' ? 'na obra' : (p.situacao === 'fora' ? 'fora do local' : 'sem localização'), tomDoSelo(p)), seloSimulado(p)],
    })))}</div>`
    : html`<p class="mudo" data-registros-da-equipe="0">Ninguém bateu o ponto hoje.</p>`) : ''}
    ${nota({ tipo: 'info', texto: html`${FRASE_DA_LOCALIZACAO} O ponto é um registro simples, para quem toca a obra conferir; a presença e o pagamento continuam decididos por quem toca a obra.` })}
    ${botao({ rotulo: 'Voltar para a equipe', href: `#${rotaDaEquipe(obraId)}`, tipo: 'secundario', largo: true })}`);

  ctx.acoes({
    ...acoesDoPonto(ctx),
    'marcar-local': async (el) => {
      const rotulo = el.querySelector('span');
      if (rotulo) rotulo.textContent = 'Pegando a localização…';
      try {
        const r = await pedirPosicao();
        if (r.erro) {
          aviso(r.erro === 'negado' ? ajudaSemLocal('negado') : ajudaSemLocal('sem-gps'), { tipo: 'erro' });
          return;
        }
        const ok = await gravarLocalDaObra(ctx, (atual) => montarLocalDaObra(r, {
          raio: atual && Number.isFinite(atual.raio) ? atual.raio : RAIO_PADRAO, agora: tempo.agora(), marcadoPor: quemAge(ctx).id,
        }), (novo) => `marcou o local da obra para o ponto (raio de ${novo.raio} m)`);
        if (ok) {
          const fraco = Number.isFinite(r.precisao) && r.precisao > 100;
          aviso(fraco ? `Local da obra marcado, mas o sinal estava fraco (precisão de ${textoDaDistancia(Math.round(r.precisao))}). Se puder, marque de novo do lado de fora.` : 'Local da obra marcado.', { tipo: fraco ? 'info' : 'ok' });
        }
      } finally {
        if (rotulo && el.isConnected) rotulo.textContent = 'Estou na obra agora';
      }
    },
    'salvar-raio': async (form, evento, valores) => {
      const n = Number(String(valores.raio || '').replace(',', '.'));
      if (!Number.isFinite(n) || n < RAIO_MINIMO || n > RAIO_MAXIMO) {
        aviso(`O raio vai de ${RAIO_MINIMO} a ${RAIO_MAXIMO} metros.`, { tipo: 'erro' });
        return;
      }
      const ok = await gravarLocalDaObra(ctx, (atual) => (localDaObraValido(atual) ? { ...atual, raio: raioValido(n) } : null), (novo) => `mudou o raio do local da obra para ${novo.raio} m`);
      if (ok) aviso(`Raio de ${raioValido(n)} m salvo.`, { tipo: 'ok' });
    },
  });
  return undefined;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe-ponto$/, titulo: 'Ponto', simulado: false, exemplo: false, render: renderPonto },
];
