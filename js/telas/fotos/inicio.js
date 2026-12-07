// A aba "Fotos" da obra: começar (ou continuar) "Fotos da obra", o avanço da obra, as medições para confirmar,
// a galeria, as fotos de canos e fios e as fotos mais novas. Tudo funciona sem internet e sem Tijolos do app:
// mandar foto não custa nada.

import * as dados from '../../dados.js';
import * as bases from '../../bases.js';
import * as sync from '../../servicos/sync.js';
import { avancoDaObra, filaDeFotos } from '../../nucleo/cronograma.js';
import { medicoesParaConfirmar } from '../../nucleo/medicoes.js';
import { orcadoPorEtapa } from '../../nucleo/orcamento.js';
import { itemAtivo } from '../../nucleo/modelo.js';
import { html, botao, cartao, lista, nota, progresso, secao } from '../../ui.js';
import { linhaComDuvida } from '../duvida.js';
import { rota, veFotos, semAcesso, lerBase, etapasPermitidas, enderecosDasFotos, grade, nomeDaEtapa, textoDoTipo, maisNovasPrimeiro } from './comum.js';
import { lerSequencia, esquecerSequencia } from './sequencia.js';

export async function renderInicio(ctx) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  ctx.observar(['fotos', 'etapas', 'medicoes', 'itens', 'locais']);
  const [base, itens, contexto, permitidas, guardado] = await Promise.all([
    lerBase(ctx.obraId),
    dados.listar('itens', { obra: ctx.obraId }),
    bases.contextoDaObra(ctx.obra),
    etapasPermitidas(ctx),
    sync.estado().catch(() => null),
  ]);
  const permitida = (e) => !permitidas || permitidas.has(e.id);
  const fila = filaDeFotos(base.etapas.filter(permitida), base.locais);
  // Avanço da obra: média dos percentuais das etapas com peso igual ao valor orçado de cada uma (só o percentual
  // aparece; nenhum valor em reais).
  const avanco = avancoDaObra(base.etapas, orcadoPorEtapa(itens.filter(itemAtivo), contexto));
  const podeMandar = ctx.pode('mandarFoto');
  const podeConfirmar = ctx.pode('confirmarMedicao');
  const sequencia = podeMandar ? lerSequencia(ctx) : null;
  const paraConfirmar = podeConfirmar ? medicoesParaConfirmar(base.medicoes).filter((m) => base.etapas.some((e) => e.id === m.etapa)).length : 0;
  const novas = maisNovasPrimeiro(base.fotos).slice(0, 6);
  const enderecos = await enderecosDasFotos(novas);
  const embutidos = base.fotos.filter((f) => f.tipo === 'embutidos').length;

  ctx.acoes({
    comecar: () => {
      esquecerSequencia(ctx);
      ctx.ir(rota(ctx.obraId, 'fotografar'));
    },
    continuar: () => ctx.ir(rota(ctx.obraId, 'fotografar')),
  });

  const n = fila.emAndamento.length;
  const resumoDaFila = n ? (n === 1 ? '1 etapa em andamento' : `${n} etapas em andamento`) : 'Nenhuma etapa em andamento';
  const porta = ctx.permissao('mandarFoto');
  const botoes = !podeMandar ? '' : html`<div class="fotos-botoes">${sequencia
    ? html`${botao({ rotulo: 'Continuar de onde parou', acao: 'continuar', icone: 'camera', largo: true })}
        ${botao({ rotulo: 'Começar de novo', acao: 'comecar', tipo: 'secundario', largo: true })}`
    : botao({ rotulo: 'Começar', acao: 'comecar', icone: 'camera', largo: true })}</div>`;

  const atalhos = [
    podeConfirmar ? {
      titulo: 'Medições para confirmar',
      sub: paraConfirmar ? (paraConfirmar === 1 ? '1 para conferir' : `${paraConfirmar} para conferir`) : 'Nada para conferir',
      icone: 'esquadro',
      href: `#${rota(ctx.obraId, 'medicoes')}`,
      dados: { 'medicoes-pendentes': paraConfirmar },
    } : null,
    { titulo: 'Todas as fotos', sub: base.fotos.length === 1 ? '1 foto, por local e por data' : `${base.fotos.length} fotos, por local e por data`, icone: 'pilhaDeFotos', href: `#${rota(ctx.obraId, 'galeria')}` },
    { titulo: 'Canos e fios', sub: embutidos ? `Memória da casa · ${embutidos === 1 ? '1 foto' : `${embutidos} fotos`}` : 'Memória da casa', icone: 'tomada', href: `#${rota(ctx.obraId, 'embutidos')}` },
  ].filter(Boolean);

  return html`<div class="pilha" data-fotos-inicio>
    <div data-fotos-da-obra>${cartao({
    titulo: 'Fotos da obra',
    icone: 'camera',
    sub: resumoDaFila,
    destaque: true,
    conteudo: html`${linhaComDuvida(html`<p class="explica">Uma foto de cada etapa em andamento, uma por vez. Funciona sem internet e não gasta Tijolos do app.</p>`, 'fotos', { rotulo: 'as fotos da obra' })}
      ${!podeMandar ? nota({ tipo: 'info', texto: porta.texto || 'Você só vê as fotos desta obra.' }) : ''}`,
    rodape: botoes || undefined,
  })}</div>
    <div data-avanco-da-obra="${avanco}">${progresso({ valor: avanco, rotulo: 'Avanço da obra' })}</div>
    ${lista(atalhos)}
    ${novas.length ? html`<div data-fotos-recentes>${secao('Fotos mais novas', grade(novas, enderecos, { obraId: ctx.obraId, legenda: (f) => nomeDaEtapa(f.etapa, base), sub: (f) => textoDoTipo(f) }), undefined, 'pilhaDeFotos')}</div>` : ''}
    ${guardado && guardado.texto ? html`<p class="mudo pequeno" data-guardado>${guardado.texto}</p>` : ''}
  </div>`;
}
