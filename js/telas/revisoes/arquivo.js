// Arquivo do projeto de uma revisão (seção 6.1): imagem abre na tela, com zoom (o mesmo visor das pranchas);
// PDF, DWG e DXF têm o botão "Abrir ou baixar" (compartilhamento do sistema ou download). Não há leitor de PDF embutido.
// Limite de 20 MB por arquivo, com aviso antes de gravar.

import * as dados from '../../dados.js';
import { entregarArquivo } from '../../compartilhar.js';
import { html, botao, botaoIcone, cartao, nota, aviso, escolherArquivo, tamanho, etiqueta } from '../../ui.js';
import { ligarVisor } from '../conteudo/visor.js';
import { anexarArquivo, tipoDoArquivo, recusaDoArquivo } from './acoes.js';
import {
  rotaDaRevisao, tituloDaRevisao, revisaoNaoEncontrada, semRevisoesParaOPapel, textoMudo,
} from './comum.js';
import { vale } from '../../nucleo/modelo.js';

/** Tipos que a escolha de arquivo oferece. DWG e DXF vão pelo nome (o aparelho quase nunca sabe o tipo deles). */
export const ACEITA = 'application/pdf,.pdf,.dwg,.dxf,image/*';

export const NOME_DO_TIPO = Object.freeze({ imagem: 'imagem', pdf: 'PDF', dwg: 'DWG', dxf: 'DXF' });

/** Dados do arquivo guardado, com o tipo do projeto: { id, nome, tipo, tamanho, qual: 'imagem'|'pdf'|'dwg'|'dxf'|null }, ou null. */
export async function infoDoProjeto(arquivoId) {
  if (!arquivoId) return null;
  const info = await dados.infoArquivo(arquivoId);
  if (!info) return null;
  return { ...info, qual: tipoDoArquivo({ type: info.tipo, name: info.nome }) };
}

/**
 * Cartão do arquivo do projeto.
 * @param {{obraId: string, revisao: object, info: object|null, podeTrocar?: boolean}} o
 */
export function cartaoDoArquivo(o) {
  const { obraId, revisao, info, podeTrocar } = o;
  let conteudo;
  if (!revisao.arquivo) {
    conteudo = html`<p class="mudo" data-sem-arquivo>Sem arquivo de projeto.</p>
      ${podeTrocar ? html`<div class="acoes">${botao({ rotulo: 'Anexar projeto', acao: 'anexar', icone: 'documento', tipo: 'secundario', largo: true })}</div>
        ${textoMudo('PDF, DWG, DXF ou imagem, até 20 MB por arquivo.')}` : ''}`;
  } else if (!info) {
    conteudo = html`${nota({ tipo: 'alerta', texto: 'O arquivo do projeto não está neste aparelho.' })}
      ${podeTrocar ? html`<div class="acoes">${botao({ rotulo: 'Anexar de novo', acao: 'anexar', icone: 'documento', tipo: 'secundario', largo: true })}</div>` : ''}`;
  } else {
    const verNaTela = info.qual === 'imagem' ? rotaDaRevisao(obraId, revisao.id, 'arquivo') : null;
    conteudo = html`<div class="revisoes-arquivo" data-arquivo="${info.qual || 'outro'}">
        <p class="revisoes-arquivo-nome forte" data-nome-do-arquivo>${info.nome || 'projeto'}</p>
        <p class="mudo pequeno">${NOME_DO_TIPO[info.qual] || 'arquivo'} · ${tamanho(info.tamanho)}</p>
      </div>
      <div class="acoes">
        ${verNaTela ? botao({ rotulo: 'Ver na tela', href: `#${verNaTela}`, icone: 'olho', largo: true, dados: { ver: 'arquivo' } }) : ''}
        ${botao({ rotulo: 'Abrir ou baixar', acao: 'abrir-arquivo', icone: 'baixar', tipo: verNaTela ? 'secundario' : 'primario', largo: true })}
        ${podeTrocar ? botao({ rotulo: 'Trocar arquivo', acao: 'anexar', icone: 'documento', tipo: 'texto', largo: true }) : ''}
      </div>
      ${info.qual === 'imagem' ? '' : textoMudo('PDF, DWG e DXF abrem no aplicativo do aparelho: o app não mostra esses arquivos dentro dele.')}`;
  }
  return html`<div data-cartao-do-arquivo>${cartao({ titulo: 'Arquivo do projeto', conteudo })}</div>`;
}

/** "Abrir ou baixar": entrega o arquivo guardado (compartilhamento do sistema, senão download). Chame dentro do toque. */
export async function abrirOuBaixar(revisao) {
  const [blob, info] = await Promise.all([dados.lerArquivo(revisao.arquivo), dados.infoArquivo(revisao.arquivo)]);
  if (!blob) {
    aviso('O arquivo do projeto não está neste aparelho.', { tipo: 'erro' });
    return;
  }
  const nome = info && info.nome ? info.nome : `projeto-${String(revisao.numero ?? '')}`;
  const r = await entregarArquivo({ blob, nome, titulo: tituloDaRevisao(revisao) });
  if (r.como === 'baixado') aviso('Arquivo baixado.', { tipo: 'ok' });
}

/**
 * Escolhe o arquivo no aparelho e anexa ao rascunho. Arquivo acima de 20 MB (ou de outro tipo) é recusado com
 * aviso, sem gravar nada. Chame dentro do toque.
 * @returns {Promise<boolean>} true se anexou
 */
export async function escolherEAnexar(obra, revisaoId) {
  const arquivo = await escolherArquivo({ aceita: ACEITA });
  if (!arquivo) return false;
  const recusa = recusaDoArquivo(arquivo);
  if (recusa) {
    aviso(recusa, { tipo: 'erro' });
    return false;
  }
  const r = await anexarArquivo({ obra, revisaoId, arquivo });
  if (!r.ok) {
    aviso(r.texto, { tipo: 'erro' });
    return false;
  }
  aviso('Projeto anexado.', { tipo: 'ok' });
  return true;
}

/** Tela do arquivo em imagem, no visor com zoom. PDF, DWG e DXF mostram só o "Abrir ou baixar". */
export async function renderArquivo(ctx, obraId, revisaoId) {
  if (ctx.papel === 'contador') {
    ctx.mostrar(semRevisoesParaOPapel(obraId));
    return;
  }
  const revisao = await dados.ler('revisoes', revisaoId);
  if (!revisao || !vale(revisao) || revisao.obra !== obraId) {
    ctx.mostrar(revisaoNaoEncontrada(obraId));
    return;
  }
  const info = await infoDoProjeto(revisao.arquivo);
  const voltar = botao({ rotulo: 'Voltar para a revisão', href: `#${rotaDaRevisao(obraId, revisao.id)}`, tipo: 'texto', icone: 'voltar' });
  if (!info || info.qual !== 'imagem') {
    ctx.mostrar(html`<div class="pilha">
      <header class="revisoes-topo"><h2>${tituloDaRevisao(revisao)}</h2></header>
      ${cartaoDoArquivo({ obraId, revisao, info, podeTrocar: false })}
      ${voltar}
    </div>`);
    ctx.acoes({ 'abrir-arquivo': () => abrirOuBaixar(revisao) });
    return;
  }
  ctx.mostrar(html`<div class="pilha conteudo-projeto" data-arquivo-na-tela>
    <header class="revisoes-topo">
      <h2>${tituloDaRevisao(revisao)}</h2>
      <p class="mudo revisoes-arquivo-nome" data-nome-do-arquivo>${info.nome || 'projeto'}</p>
      <div class="selos">${etiqueta(`imagem · ${tamanho(info.tamanho)}`)}</div>
    </header>
    <div class="visor" data-visor data-escala="1.00" tabindex="0" role="group" aria-label="Projeto. Use dois dedos ou os botões para aproximar e um dedo para arrastar.">
      <img class="visor-imagem" alt="" data-pagina-img draggable="false">
      <p class="visor-espera mudo" data-esperando>Abrindo o projeto…</p>
      <div class="visor-falta" data-falta hidden>${nota({ tipo: 'alerta', titulo: 'Este aparelho não abriu a imagem.', texto: 'Use "Abrir ou baixar" para ver no aplicativo do aparelho.' })}</div>
    </div>
    <div class="visor-controles" role="group" aria-label="Zoom">
      ${botaoIcone({ rotulo: 'Afastar', icone: 'menos', acao: 'afastar' })}
      <span class="visor-escala" data-escala-texto aria-live="polite">100%</span>
      ${botaoIcone({ rotulo: 'Aproximar', icone: 'mais', acao: 'aproximar' })}
      ${botao({ rotulo: 'Ajustar', acao: 'ajustar', tipo: 'texto' })}
    </div>
    ${botao({ rotulo: 'Abrir ou baixar', acao: 'abrir-arquivo', icone: 'baixar', tipo: 'secundario', largo: true })}
    ${voltar}
  </div>`);

  const caixa = ctx.raiz.querySelector('[data-visor]');
  const imagem = caixa.querySelector('[data-pagina-img]');
  const esperando = caixa.querySelector('[data-esperando]');
  const falta = caixa.querySelector('[data-falta]');
  const textoDaEscala = ctx.raiz.querySelector('[data-escala-texto]');
  const visor = ligarVisor(caixa, imagem, {
    aoMudar: ({ relativa }) => { textoDaEscala.textContent = `${Math.round(relativa * 100)}%`; },
  });
  const aoCarregar = () => {
    esperando.hidden = true;
    falta.hidden = true;
    imagem.hidden = false;
    caixa.dataset.carregada = 'sim';
  };
  const aoFalhar = () => {
    esperando.hidden = true;
    falta.hidden = false;
    imagem.hidden = true;
    caixa.dataset.carregada = 'falhou';
  };
  imagem.addEventListener('load', aoCarregar);
  imagem.addEventListener('error', aoFalhar);
  ctx.aoSair(() => {
    visor.desligar();
    imagem.removeEventListener('load', aoCarregar);
    imagem.removeEventListener('error', aoFalhar);
  });
  imagem.hidden = true;
  const endereco = await dados.enderecoDoArquivo(revisao.arquivo);
  imagem.alt = `Projeto da ${tituloDaRevisao(revisao)}`;
  if (endereco) imagem.src = endereco;
  else aoFalhar();

  ctx.acoes({
    aproximar: () => visor.aproximar(),
    afastar: () => visor.afastar(),
    ajustar: () => visor.ajustar(),
    'abrir-arquivo': () => abrirOuBaixar(revisao),
  });
}
