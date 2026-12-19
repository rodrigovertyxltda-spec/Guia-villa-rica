// Miolo do servidor do espaço (desenho da Comunidade, seções 5.2 a 5.4): cada função da porta vira uma chamada da API
// /v1/comunidade/*, por `chamar` (o chamarServidor de js/servicos/auth.js: token no cabeçalho, tempo máximo, bytes).
// A `chave` de idempotência vai no corpo JSON, nunca em cabeçalho próprio (5.2).
//
// Além da chamada:
// - cópia para ver sem internet (seção 4.2): as listas e telas que a tela mostra sem internet guardam a última
//   resposta (só a primeira página); sem resposta do servidor, volta a cópia com { semInternet: true, guardadoEm };
// - fila sem internet: curtir, guardar, comentar, mensagem de texto, "lida" e sinais, sem rede, vão para a fila e a
//   função responde como se tivesse ido, com { naFila: true } (a tela mostra "Vai quando a internet voltar.").
//
// Este arquivo não decide nada do espaço: o servidor decide (travas, filtro, moderação). Ele só confere a forma do
// que sai (ids, tamanhos das fotos) para não mandar lixo.

import { ErroDaComunidade, ehSemRede, ehSemResposta } from './erro.js';
import * as guarda from './guarda.js';
import * as fila from './fila.js';
import { milissegundos } from '../../tempo.js';

/** Começo de todos os caminhos do espaço. */
export const CAMINHO = '/v1/comunidade';

/** Versão da pergunta da idade mandada em POST /idade. */
export const VERSAO_DA_IDADE = 1;

/** Tamanhos máximos das fotos (seção 7.6): grande até 3 MB, miniatura até 300 KB. */
export const MAXIMOS_DA_FOTO = Object.freeze({ grande: 3 * 1024 * 1024, mini: 300 * 1024 });

/** Foto para a IA conferir: até 2 MB (seção 5.4). */
export const MAXIMO_DA_FOTO_DA_IA = 2 * 1024 * 1024;

/** Id do servidor (seção 3.1): 16 letras e números. */
export const FORMATO_DO_ID = /^[A-Za-z0-9]{16}$/;

/** Tipos de foto aceitos. */
export const TIPOS_DE_FOTO = Object.freeze(['image/jpeg', 'image/png', 'image/webp']);

const TEMPO_DA_FOTO = 120000;

/** Vídeo curto (Interage leve, 19/12/2026): até 60 s e 40 MB, nos tipos que o celular grava. */
export const MAXIMO_DO_VIDEO = 40 * 1024 * 1024;
export const DURACAO_MAXIMA_DO_VIDEO = 60;
export const TIPOS_DE_VIDEO = Object.freeze(['video/mp4', 'video/webm', 'video/quicktime']);
const TEMPO_DO_VIDEO = 300000;

/** Confere um vídeo antes de mandar (tipo, tamanho e duração). */
export function conferirVideo(blob, duracao) {
  if (!ehBlob(blob) || !blob.size) throw new ErroDaComunidade('video-invalido', 422, { motivo: 'sem-video' });
  const tipo = String(blob.type || '').split(';')[0];
  if (!TIPOS_DE_VIDEO.includes(tipo)) throw new ErroDaComunidade('video-invalido', 422, { motivo: 'tipo' });
  if (blob.size > MAXIMO_DO_VIDEO) throw new ErroDaComunidade('video-invalido', 422, { motivo: 'grande' });
  if (!Number.isFinite(duracao) || duracao <= 0 || duracao > DURACAO_MAXIMA_DO_VIDEO + 1) throw new ErroDaComunidade('video-invalido', 422, { motivo: 'longo' });
}

function consulta(parametros) {
  const partes = [];
  for (const [nome, valor] of Object.entries(parametros || {})) {
    if (valor === undefined || valor === null || valor === '') continue;
    partes.push(`${encodeURIComponent(nome)}=${encodeURIComponent(String(valor))}`);
  }
  return partes.length ? `?${partes.join('&')}` : '';
}

function so(objeto, campos) {
  const saida = {};
  if (!objeto || typeof objeto !== 'object') return saida;
  for (const c of campos) if (objeto[c] !== undefined) saida[c] = objeto[c];
  return saida;
}

function ehBlob(v) {
  return typeof Blob !== 'undefined' && v instanceof Blob;
}

/** Confere uma foto antes de mandar (tipo e tamanho). */
export function conferirBlobDaFoto(blob, maximo) {
  if (!ehBlob(blob) || !blob.size) throw new ErroDaComunidade('imagem-invalida', 422, { motivo: 'sem-foto' });
  if (!TIPOS_DE_FOTO.includes(blob.type)) throw new ErroDaComunidade('imagem-invalida', 422, { motivo: 'tipo' });
  if (blob.size > maximo) throw new ErroDaComunidade('imagem-invalida', 422, { motivo: 'grande' });
}

/**
 * Monta o miolo do servidor.
 * @param {{chamar: (caminho: string, o?: object) => Promise<{ok: boolean, status: number, json: any, blob?: Blob}>,
 *   contaDeAgora: () => string|null, agoraMs?: () => number}} ctx
 */
export function criarMioloDoServidor(ctx) {
  const agora = () => (typeof ctx.agoraMs === 'function' ? ctx.agoraMs() : milissegundos());
  const P = CAMINHO;

  /** Chama o servidor; resposta de erro vira ErroDaComunidade { codigo, status, dados }. */
  async function pedir(caminho, o = {}) {
    let r;
    try {
      r = await ctx.chamar(caminho, o);
    } catch (falha) {
      throw ErroDaComunidade.de(falha);
    }
    if (!r || !r.ok) {
      const j = r && r.json && typeof r.json === 'object' && !Array.isArray(r.json) ? r.json : null;
      const codigo = j && typeof j.erro === 'string' && j.erro ? j.erro : 'recusou';
      throw new ErroDaComunidade(codigo, r ? Number(r.status) || 0 : 0, j);
    }
    if (o.bytes) return r.blob;
    return r.json;
  }

  /** GET com cópia para ver sem internet (idDaCopia null: sem cópia). */
  async function comCopia(idDaCopia, caminho, o = {}) {
    try {
      const json = await pedir(caminho, o);
      if (idDaCopia && json && typeof json === 'object') guarda.guardarCopia(idDaCopia, json, agora()).catch(() => {});
      return json;
    } catch (falha) {
      if (!idDaCopia || !ehSemResposta(falha)) throw falha;
      const c = await guarda.copia(idDaCopia, agora()).catch(() => null);
      if (!c) throw falha;
      return { ...c.json, semInternet: true, guardadoEm: c.guardadoEm };
    }
  }

  /** Pedido que pode esperar a internet: sem rede, vai para a fila e responde `otimista` com { naFila: true }. */
  async function ouFila(acao, caminho, metodo, corpo, otimista) {
    // A conta de quem fez o pedido, lida antes da chamada: se ela muda enquanto a resposta não chega, o pedido não
    // entra na fila (nem com a conta nova, nem com a de antes).
    const conta = ctx.contaDeAgora();
    try {
      return await pedir(caminho, { metodo, corpo });
    } catch (falha) {
      if (!ehSemRede(falha) || !conta || ctx.contaDeAgora() !== conta) throw falha;
      await fila.enfileirar({ contaId: conta, acao, caminho, metodo, corpo }, agora());
      return { ...otimista, naFila: true };
    }
  }

  const json = (metodo, corpo) => ({ metodo, corpo });

  return Object.freeze({
    tipo: 'servidor',
    demonstracao: false,

    /** Chamada crua (a fila manda por aqui). */
    chamarCru: (caminho, o) => ctx.chamar(caminho, o),

    // ───────── estado e entrada ─────────
    ligada: () => pedir(`${P}/ligada`, { semToken: true }),
    estado: ({ uf, cidade } = {}) => comCopia(uf || cidade ? null : 'estado', `${P}/estado${consulta({ uf, cidade })}`),
    ordem: () => comCopia('ordem', `${P}/ordem`),
    declararIdade: (tenho18) => pedir(`${P}/idade`, json('POST', { tenho18: tenho18 === true, versao: VERSAO_DA_IDADE })),
    confirmarIdade: (sinal) => pedir(`${P}/idade/confirmar`, json('POST', { sinal: so(sinal, ['fonte', 'prova']) })),
    aceitar: (o) => pedir(`${P}/aceites`, json('POST', so(o, ['diretrizes', 'termos', 'iaNasFotos']))),
    usarConvite: (codigo) => pedir(`${P}/convites/usar`, json('POST', { codigo })),
    esperar: (cidade) => pedir(`${P}/espera`, json('PUT', { cidade: so(cidade, ['codigo', 'nome', 'uf']) })),
    naoEsperar: () => pedir(`${P}/espera`, { metodo: 'DELETE' }),
    convites: () => pedir(`${P}/convites`),
    criarConvite: (chave) => pedir(`${P}/convites`, json('POST', { chave })),
    novidade: () => pedir(`${P}/novidade`),

    // ───────── perfil ─────────
    soOlhar: (cidade, chave) => pedir(`${P}/perfil`, json('POST', { soOlhar: true, cidade: so(cidade, ['codigo', 'nome', 'uf']), chave })),
    criarPerfil: (d, chave) => pedir(`${P}/perfil`, json('POST', {
      ...so(d, ['apelido', 'foto', 'oficios', 'cidade', 'oQueFaz', 'ofereceServico']), chave,
    })),
    montarPerfil: (d) => pedir(`${P}/perfil/eu/montar`, json('POST', so(d, ['apelido', 'foto', 'oficios', 'oQueFaz', 'ofereceServico']))),
    meuPerfil: () => comCopia('perfil-eu', `${P}/perfil/eu`),
    mudarPerfil: (d) => pedir(`${P}/perfil/eu`, json('PATCH', so(d, ['apelido', 'foto', 'oficios', 'cidade', 'oQueFaz', 'ofereceServico']))),
    mudarPrivacidade: (d) => pedir(`${P}/perfil/eu/privacidade`, json('PUT', so(d, ['publicacoes', 'mensagens', 'comentarios', 'aparecerEmProcurar', 'sugerirParaAmizade']))),
    mudarAvisos: (d) => pedir(`${P}/perfil/eu/avisos`, json('PUT', so(d, ['pontinho', 'porTipo']))),
    sair: () => pedir(`${P}/perfil/eu/sair`, { metodo: 'POST' }),
    voltar: () => pedir(`${P}/perfil/eu/voltar`, { metodo: 'POST' }),
    apagarPerfil: () => pedir(`${P}/perfil/eu`, json('DELETE', { confirmo: 'apagar' })),
    pedirSelo: (d) => pedir(`${P}/perfil/eu/selo`, json('POST', so(d, ['tipo', 'numero', 'conselho', 'uf', 'autorizo']))),
    perfil: (id) => comCopia(`perfil-${id}`, `${P}/perfis/${id}`),
    publicacoesDoPerfil: (id, aba, cursor) => pedir(`${P}/perfis/${id}/publicacoes${consulta({ aba, cursor })}`),
    minhasPublicacoes: (situacao, cursor) => pedir(`${P}/eu/publicacoes${consulta({ situacao, cursor })}`),
    pedirExportacao: () => pedir(`${P}/eu/exportar`, { metodo: 'POST' }),
    exportacao: () => pedir(`${P}/eu/exportar`),
    baixarExportacao: () => pedir(`${P}/eu/exportar/arquivo`, { bytes: true, tempoMaximo: TEMPO_DA_FOTO }),

    // ───────── amizades e guardados ─────────
    amizades: (lista, cursor) => pedir(`${P}/amizades${consulta({ lista, cursor })}`),
    pedirAmizade: (id) => pedir(`${P}/amizades`, json('POST', { perfil: id })),
    aceitarAmizade: (id) => pedir(`${P}/amizades/${id}/aceitar`, { metodo: 'POST' }),
    recusarAmizade: (id) => pedir(`${P}/amizades/${id}/recusar`, { metodo: 'POST' }),
    desfazerAmizade: (id) => pedir(`${P}/amizades/${id}`, { metodo: 'DELETE' }),
    sugestoes: () => pedir(`${P}/amizades/sugestoes`),
    agoraNao: (id) => pedir(`${P}/amizades/sugestoes/${id}/agora-nao`, { metodo: 'POST' }),
    guardarPerfil: (id, sim) => pedir(`${P}/perfis/${id}/guardado`, { metodo: sim ? 'PUT' : 'DELETE' }),
    guardados: (tipo, cursor) => pedir(`${P}/eu/guardados${consulta({ tipo, cursor })}`),

    // ───────── fotos ─────────
    /**
     * Cria a mídia e manda os dois tamanhos. Devolve o id da mídia. Se parar depois de criar (passou dos máximos que o
     * servidor mandou, ou o PUT do grande ou do mini falhou), apaga a mídia criada (DELETE /midias/:id, 5.4) para ela
     * não ficar largada no servidor; sem resposta, o servidor apaga a não usada sozinho (rodada 1, achado 20).
     */
    async enviarFoto({ uso, grande, mini, largura, altura }) {
      conferirBlobDaFoto(grande, MAXIMOS_DA_FOTO.grande);
      conferirBlobDaFoto(mini, MAXIMOS_DA_FOTO.mini);
      const criada = await pedir(`${P}/midias`, json('POST', { uso, largura, altura }));
      const id = criada && typeof criada.id === 'string' ? criada.id : null;
      if (!id || !FORMATO_DO_ID.test(id)) throw new ErroDaComunidade('recusou', 0, null);
      try {
        const maximos = criada.maximos && typeof criada.maximos === 'object' ? criada.maximos : MAXIMOS_DA_FOTO;
        if (grande.size > (Number(maximos.grande) || MAXIMOS_DA_FOTO.grande) || mini.size > (Number(maximos.mini) || MAXIMOS_DA_FOTO.mini)) {
          throw new ErroDaComunidade('imagem-invalida', 422, { motivo: 'grande' });
        }
        await pedir(`${P}/midias/${id}/grande`, { metodo: 'PUT', corpo: grande, tipo: grande.type, tempoMaximo: TEMPO_DA_FOTO });
        await pedir(`${P}/midias/${id}/mini`, { metodo: 'PUT', corpo: mini, tipo: mini.type, tempoMaximo: TEMPO_DA_FOTO });
      } catch (falha) {
        await pedir(`${P}/midias/${id}`, { metodo: 'DELETE' }).catch(() => {});
        throw falha;
      }
      return id;
    },
    /**
     * Vídeo curto: cria a mídia com `video: { duracao }`, manda a capa (grande e mini, JPEG, como a foto) e o vídeo
     * (PUT /midias/:id/video). Devolve o id. Falhou no meio: apaga a mídia criada.
     */
    async enviarVideo({ uso, video, grande, mini, largura, altura, duracao }) {
      conferirVideo(video, duracao);
      conferirBlobDaFoto(grande, MAXIMOS_DA_FOTO.grande);
      conferirBlobDaFoto(mini, MAXIMOS_DA_FOTO.mini);
      const segundos = Math.max(1, Math.round(duracao));
      const criada = await pedir(`${P}/midias`, json('POST', { uso, largura, altura, video: { duracao: segundos } }));
      const id = criada && typeof criada.id === 'string' ? criada.id : null;
      if (!id || !FORMATO_DO_ID.test(id)) throw new ErroDaComunidade('recusou', 0, null);
      try {
        await pedir(`${P}/midias/${id}/grande`, { metodo: 'PUT', corpo: grande, tipo: grande.type, tempoMaximo: TEMPO_DA_FOTO });
        await pedir(`${P}/midias/${id}/mini`, { metodo: 'PUT', corpo: mini, tipo: mini.type, tempoMaximo: TEMPO_DA_FOTO });
        await pedir(`${P}/midias/${id}/video`, { metodo: 'PUT', corpo: video, tipo: String(video.type).split(';')[0], tempoMaximo: TEMPO_DO_VIDEO });
      } catch (falha) {
        await pedir(`${P}/midias/${id}`, { metodo: 'DELETE' }).catch(() => {});
        throw falha;
      }
      return id;
    },
    video: (id) => pedir(`${P}/midias/${id}/video`, { bytes: true, tempoMaximo: TEMPO_DO_VIDEO }),

    /** DELETE /midias/:id: apaga uma mídia minha que não está em uso (5.4). */
    apagarFoto: (id) => pedir(`${P}/midias/${id}`, { metodo: 'DELETE' }),
    foto: (id, tamanho) => pedir(`${P}/midias/${id}/${tamanho}`, { bytes: true, tempoMaximo: TEMPO_DA_FOTO }),

    // ───────── publicações e comentários ─────────
    criarPublicacao: (corpo) => pedir(`${P}/publicacoes`, json('POST', corpo)),
    publicacao: (id) => comCopia(`publicacao-${id}`, `${P}/publicacoes/${id}`),
    mudarPublicacao: (id, d) => pedir(`${P}/publicacoes/${id}`, json('PATCH', so(d, ['texto', 'extra', 'fotos', 'cidade', 'visibilidade', 'comentariosFechados']))),
    apagarPublicacao: (id) => pedir(`${P}/publicacoes/${id}`, { metodo: 'DELETE' }),
    responderMarcacao: (id, aceitar) => pedir(`${P}/publicacoes/${id}/marcacao/${aceitar ? 'aceitar' : 'recusar'}`, { metodo: 'POST' }),
    mandouBem: (id, sim) => ouFila(sim ? 'curtir' : 'descurtir', `${P}/publicacoes/${id}/curtida`, sim ? 'PUT' : 'DELETE', null, { curti: Boolean(sim) }),
    quemMandouBem: (id, cursor) => pedir(`${P}/publicacoes/${id}/curtidas${consulta({ cursor })}`),
    salvar: (id, sim) => ouFila(sim ? 'salvar' : 'dessalvar', `${P}/publicacoes/${id}/salvo`, sim ? 'PUT' : 'DELETE', null, { salvei: Boolean(sim) }),
    comentarios: (id, cursor) => pedir(`${P}/publicacoes/${id}/comentarios${consulta({ cursor })}`),
    comentar: (id, texto, respostaA, chave) => ouFila('comentar', `${P}/publicacoes/${id}/comentarios`, 'POST',
      { texto, ...(respostaA ? { respostaA } : {}), chave },
      { comentario: { id: null, autor: null, texto, respostaA: respostaA || null, criadoEm: new Date(agora()).toISOString() } }),
    apagarComentario: (id) => pedir(`${P}/comentarios/${id}`, { metodo: 'DELETE' }),

    // ───────── início e Procurar ─────────
    inicio: (filtro, cursor) => (cursor
      ? pedir(`${P}/inicio${consulta({ filtro, cursor })}`)
      : comCopia(`inicio-${filtro || 'tudo'}`, `${P}/inicio${consulta({ filtro })}`)),
    // A cópia do Procurar é uma por filtro (ofício ou serviço, cidade e UF): sem internet, outro filtro não mostra a
    // lista do filtro de antes; sem cópia daquele filtro, é "sem internet" e nada guardado.
    procurarPessoas: (f) => (f && f.cursor
      ? pedir(`${P}/procurar/pessoas${consulta(so(f, ['oficio', 'cidade', 'uf', 'cursor']))}`)
      : comCopia(`procurar-pessoas${consulta(so(f, ['oficio', 'cidade', 'uf']))}`, `${P}/procurar/pessoas${consulta(so(f, ['oficio', 'cidade', 'uf']))}`)),
    procurarTrabalhos: (f) => (f && f.cursor
      ? pedir(`${P}/procurar/trabalhos${consulta(so(f, ['servico', 'cidade', 'uf', 'cursor']))}`)
      : comCopia(`procurar-trabalhos${consulta(so(f, ['servico', 'cidade', 'uf']))}`, `${P}/procurar/trabalhos${consulta(so(f, ['servico', 'cidade', 'uf']))}`)),
    procurarAssunto: (assunto, cursor) => (cursor
      ? pedir(`${P}/procurar/assuntos/${encodeURIComponent(assunto)}${consulta({ cursor })}`)
      : comCopia(`procurar-assunto-${assunto}`, `${P}/procurar/assuntos/${encodeURIComponent(assunto)}`)),
    mandarSinais: (lote) => ouFila('sinais', `${P}/sinais`, 'POST', { lote }, { ok: true }),

    // ───────── conversas ─────────
    conversas: (lista, cursor) => (cursor || (lista && lista !== 'conversas')
      ? pedir(`${P}/conversas${consulta({ lista, cursor })}`)
      : comCopia('conversas', `${P}/conversas${consulta({ lista })}`)),
    abrirConversa: (para, texto, cartao, chave) => pedir(`${P}/conversas`, json('POST', {
      para, texto, ...(cartao && cartao.publicacao ? { cartao: { publicacao: cartao.publicacao } } : {}), chave,
    })),
    mensagens: (id, antesDe) => (antesDe
      ? pedir(`${P}/conversas/${id}/mensagens${consulta({ antesDe })}`)
      : comCopia(`conversa-${id}`, `${P}/conversas/${id}/mensagens`)),
    /** Mensagem: texto espera a internet na fila; foto e cartão precisam de internet. */
    mandar(id, m, chave) {
      const caminho = `${P}/conversas/${id}/mensagens`;
      if (m.tipo === 'texto') {
        return ouFila('mensagem', caminho, 'POST', { tipo: 'texto', texto: m.texto, chave }, {
          mensagem: {
            id: null, de: 'eu', tipo: 'texto', texto: m.texto, foto: null, fotoCoberta: false, publicacao: null,
            avisoDeGolpe: false, chamouParaFora: false, criadoEm: new Date(agora()).toISOString(), apagada: false,
          },
        });
      }
      return pedir(caminho, json('POST', { ...so(m, ['tipo', 'texto', 'midia', 'publicacao']), chave }));
    },
    aceitarConversa: (id) => pedir(`${P}/conversas/${id}/aceitar`, { metodo: 'POST' }),
    recusarConversa: (id) => pedir(`${P}/conversas/${id}/recusar`, { metodo: 'POST' }),
    marcarLida: (id, ate) => ouFila('lida', `${P}/conversas/${id}/lida`, 'POST', { ate }, { ok: true }),
    preferenciasDaConversa: (id, d) => pedir(`${P}/conversas/${id}/preferencias`, json('PUT', so(d, ['silenciada', 'arquivada']))),
    apagarMensagem: (id, para) => pedir(`${P}/mensagens/${id}${consulta({ para })}`, { metodo: 'DELETE' }),

    // ───────── Agora na obra (histórias de 24 h), Vídeos de obra e Acompanhar ─────────
    historias: () => pedir(`${P}/historias`),
    criarHistoria: (corpo) => pedir(`${P}/historias`, json('POST', so(corpo, ['midia', 'texto', 'chave']))),
    verHistoria: (id) => pedir(`${P}/historias/${id}/visto`, { metodo: 'POST' }),
    quemViuHistoria: (id) => pedir(`${P}/historias/${id}/vistos`),
    apagarHistoria: (id) => pedir(`${P}/historias/${id}`, { metodo: 'DELETE' }),
    admirarHistoria: (id, sim) => pedir(`${P}/historias/${id}/admirado`, { metodo: sim ? 'PUT' : 'DELETE' }),
    videos: (cursor) => pedir(`${P}/videos${consulta({ cursor })}`),
    acompanhar: (id, sim) => pedir(`${P}/perfis/${id}/acompanho`, { metodo: sim ? 'PUT' : 'DELETE' }),
    acompanhamentos: (lista, cursor) => pedir(`${P}/eu/acompanhamentos${consulta({ lista, cursor })}`),

    // ───────── segurança, avisos e IA ─────────
    bloqueios: () => pedir(`${P}/bloqueios`),
    bloquear: (perfil) => pedir(`${P}/bloqueios/${perfil}`, { metodo: 'PUT' }),
    desbloquear: (id) => pedir(`${P}/bloqueios/${id}`, { metodo: 'DELETE' }),
    denunciar: (d, chave) => pedir(`${P}/denuncias`, json('POST', {
      alvo: so(d.alvo, ['tipo', 'id']), motivo: d.motivo, ...(d.texto ? { texto: d.texto } : {}),
      mandarMensagens: d.mandarMensagens === true, bloquear: d.bloquear === true, chave,
    })),
    minhasDenuncias: (lista, cursor) => pedir(`${P}/eu/denuncias${consulta({ lista, cursor })}`),
    pedirRevisao: (decisao, texto) => pedir(`${P}/decisoes/${decisao}/revisao`, json('POST', { texto })),
    falarComAEquipe: (d) => pedir(`${P}/contato`, json('POST', so(d, ['assunto', 'texto']))),
    avisos: (cursor) => (cursor ? pedir(`${P}/avisos${consulta({ cursor })}`) : comCopia('avisos', `${P}/avisos`)),
    avisosLidos: (ate) => pedir(`${P}/avisos/lidos`, json('POST', { ate })),
    async conferirFoto(blob) {
      conferirBlobDaFoto(blob, MAXIMO_DA_FOTO_DA_IA);
      if (blob.type !== 'image/jpeg') throw new ErroDaComunidade('imagem-invalida', 422, { motivo: 'tipo' });
      return pedir(`${P}/ia/conferir-foto`, { metodo: 'POST', corpo: blob, tipo: 'image/jpeg', tempoMaximo: TEMPO_DA_FOTO });
    },
  });
}
