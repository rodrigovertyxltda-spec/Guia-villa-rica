// A etapa da obra (revisão 3, achado 4): o toque numa etapa (Etapas e Cronograma) abre esta tela, com a situação, o
// andamento, "Marcar como feita" (e "Desfazer"), a foto de conclusão (o caminho das fotos de sempre) e o material da
// etapa (a lista de material já filtrada).
// - O andamento continua sendo o da etapa (situação e percentual, js/nucleo/cronograma.js): a etapa feita à mão vale
//   100, como a concluída pela foto, e entra igual no avanço, no painel da tela inicial e no Feito/Agora/Depois.
// - Quem marca e desfaz: quem confirma o andamento que gera pagamento (a ação 'confirmarMedicao' da tabela de papéis:
//   titular e consultor). Os outros veem a situação e o caminho da foto (quem pode mandar foto). Obra fechada: só
//   leitura (permissoes.podeFazer nega).
// - A festinha (js/festa.js) sai sozinha: ela ouve a coleção `etapas`, e esta tela mostra a etapa.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import * as permissoes from '../../permissoes.js';
import { percentualDaEtapa, marcarEtapaFeita, desfazerEtapaFeita, feitaAMao } from '../../nucleo/cronograma.js';
import { html, botao, cartao, progresso, nota, aviso, selo, etiqueta, dataCurta, confirmar } from '../../ui.js';
import { rotaDaObra, definirFiltrosDaLista, naoEncontrado, nomeCurtoDaEtapa, situacaoDaEtapa } from './comum.js';
import { quemAge, registroDoHistorico } from '../fotos/comum.js';

/** O endereço da tela de uma etapa. */
export function rotaDaEtapa(obraId, etapaId) {
  return rotaDaObra(obraId, `etapa-${etapaId}`);
}

export async function renderEtapa(ctx, obraId, etapaId) {
  ctx.observar(['etapas', 'locais', 'obras']);
  const etapa = await dados.ler('etapas', etapaId);
  if (!etapa || etapa.removido || etapa.obra !== obraId) {
    ctx.mostrar(naoEncontrado(obraId, 'Etapa não encontrada'));
    return;
  }
  const local = etapa.local ? await dados.ler('locais', etapa.local).catch(() => null) : null;
  const nome = nomeCurtoDaEtapa(etapa);
  const percentual = percentualDaEtapa(etapa);
  const concluida = etapa.situacao === 'concluida';
  const aMao = feitaAMao(etapa);
  const podeMarcar = ctx.pode('confirmarMedicao');
  const podeFoto = ctx.pode('mandarFoto');
  const datas = etapa.inicioPrevisto ? `${dataCurta(etapa.inicioPrevisto)} a ${dataCurta(etapa.fimPrevisto)}` : '';

  let acaoDeMarcar = '';
  if (podeMarcar && !concluida) {
    acaoDeMarcar = botao({ rotulo: 'Marcar como feita', acao: 'etapa-feita', icone: 'certo', largo: true, dados: { principal: '' } });
  } else if (podeMarcar && aMao) {
    acaoDeMarcar = botao({ rotulo: 'Desfazer', acao: 'etapa-desfazer', icone: 'desfazer', tipo: 'secundario', largo: true });
  }
  let foto = '';
  if (podeFoto && !concluida) {
    foto = botao({
      rotulo: etapa.situacao === 'em-andamento' ? 'Tirar foto de conclusão' : 'Tirar foto da etapa',
      href: `#${rotaDaObra(obraId, 'fotografar')}`, icone: 'camera', tipo: 'secundario', largo: true, dados: { caminho: 'fotografar' },
    });
  }
  const comoFicou = concluida
    ? (aMao ? 'Marcada como feita à mão.' : 'Concluída com a foto de conclusão.')
    : (etapa.situacao === 'em-andamento' ? 'Em andamento.' : 'Ainda não começou.');

  ctx.mostrar(html`<div class="pilha" data-etapa="${etapa.id}" data-situacao-da-etapa="${etapa.situacao}">
    ${cartao({
    titulo: nome,
    sub: [local && local.nome ? local.nome : 'Toda a obra', datas].filter(Boolean).join(' · '),
    icone: 'degraus',
    selos: [concluida ? etiqueta('feita', 'ok') : etiqueta(situacaoDaEtapa(etapa)), etapa.simulado ? selo('simulado') : ''].filter(Boolean),
    conteudo: html`${progresso({ valor: percentual, rotulo: 'Andamento da etapa' })}
      <p class="mudo" data-como-ficou>${comoFicou}</p>`,
  })}
    <div class="acoes etapa-acoes">
      ${acaoDeMarcar}
      ${foto}
      ${botao({ rotulo: 'Ver material desta etapa', acao: 'etapa-material', icone: 'caderneta', tipo: 'texto', largo: true })}
    </div>
    ${!podeMarcar && !concluida && podeFoto ? nota({ tipo: 'info', texto: 'A etapa fica pronta com a foto de conclusão.' }) : ''}
  </div>`);

  /** Grava a etapa mudada (lida de novo na hora: outra aba pode ter mudado) e o registro do histórico. */
  async function gravar(mudar, oQue) {
    const d = await permissoes.podeFazer('confirmarMedicao', { obra: obraId });
    if (!d.ok) {
      aviso(d.texto || 'Você não pode fazer isso nesta obra.', { tipo: 'erro' });
      return false;
    }
    await dados.gravarVarios([
      { colecao: 'etapas', doc: { id: etapa.id }, mudar },
      registroDoHistorico(ctx, `${oQue} a etapa ${nome}`, `etapas/${etapa.id}`),
    ]);
    return true;
  }

  ctx.acoes({
    'etapa-feita': async () => {
      const quem = quemAge(ctx);
      const feito = await gravar((atual) => marcarEtapaFeita(atual, { quando: tempo.agora(), por: quem.id }), 'marcou como feita');
      if (feito) ctx.atualizar();
    },
    'etapa-desfazer': async () => {
      const sim = await confirmar({ titulo: 'Desfazer?', texto: `${nome} volta para como estava antes.`, sim: 'Desfazer', nao: 'Voltar' });
      if (!sim) return;
      const feito = await gravar((atual) => desfazerEtapaFeita(atual), 'desfez a marca de feita em');
      if (feito) {
        aviso('Pronto: a etapa voltou para como estava.', { tipo: 'ok' });
        ctx.atualizar();
      }
    },
    'etapa-material': () => {
      definirFiltrosDaLista(obraId, { etapa: etapa.id }, { limpar: true });
      ctx.ir(rotaDaObra(obraId, 'lista'));
    },
  });
}
