// Planta 3D e vídeo (seção 6.2): NESTA ENTREGA É SIMULAÇÃO. O serviço de IA (js/servicos/ia.js) devolve uma imagem
// de exemplo com a legenda "ilustração de exemplo"; a tela mostra a imagem, a legenda e os selos.
// Cada geração custa Tijolos do app pela tabela (ações "planta3d" e "video" de dados/tijolos.json) e passa pela porta
// única das ações com custo (permissoes.fazerComCusto): sem saldo, a folha de trava abre; o vídeo só depois da primeira
// compra; sempre em Tijolos do app, com ou sem plano (só o plano antigo Plano Construtor ainda inclui plantas 3D por ciclo, até o fim do que foi pago). Só titular e consultor geram (a porta confere).
// A última geração de cada uma é lida do extrato (o gasto com a obra e a ação): nada novo é gravado além dele e do
// histórico. Depois de gerada, o botão sai: a ilustração de exemplo é sempre a mesma, e gerar de novo cobraria outra
// vez por nada (as tentativas da tabela entram com a IA de verdade).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import * as ia from '../../servicos/ia.js';
import { html, botao, cartao, nota, selo, linhaValor, vazio, tijolosComIcone, data as dataNaTela } from '../../ui.js';
import { rotaDaObra } from './comum.js';

const GERACOES = Object.freeze([
  { acao: 'planta3d', titulo: 'Planta 3D', rotulo: 'Gerar a planta 3D', historico: 'gerou a planta 3D (ilustração de exemplo)', servico: () => ia.planta3d() },
  { acao: 'video', titulo: 'Vídeo por IA, 8 s', rotulo: 'Gerar o vídeo', historico: 'gerou o vídeo (ilustração de exemplo)', servico: () => ia.video() },
]);

/** Quem gera: titular e consultor (as mesmas da porta: permissoes.SO_QUEM_GERE). */
export function geraPlanta3d(ctx) {
  return ctx.papel === 'titular' || ctx.papel === 'consultor';
}

/** O último gasto da ação nesta obra (a geração mais nova), ou null. */
async function ultimaGeracao(obraId, acao) {
  const gastos = await dados.listar('tijolos', { onde: (m) => m.tipo === 'gasto' && m.acao === acao && m.obra === obraId, ordem: '-criadoEm', limite: 1 });
  return gastos[0] || null;
}

function imagemDeExemplo(resultado) {
  return html`<figure class="planta3d-figura" data-ilustracao-de-exemplo>
    <img src="${resultado.imagem}" alt="Ilustração de exemplo" width="320" height="200" loading="lazy">
    <figcaption class="mudo pequeno">${resultado.legenda} ${selo('simulacao')}</figcaption>
  </figure>`;
}

export async function renderPlanta3d(ctx, obraId) {
  if (!geraPlanta3d(ctx)) {
    ctx.mostrar(vazio({
      icone: 'cadeado',
      titulo: 'Planta 3D e vídeo',
      texto: 'Só o titular e o consultor geram a planta 3D e o vídeo da obra.',
      acoes: botao({ rotulo: 'Voltar para a obra', href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'voltar' }),
    }));
    return;
  }
  ctx.observar(['tijolos']);
  const fechada = ctx.obra && ctx.obra.situacao === 'fechada';
  const ultimas = await Promise.all(GERACOES.map((g) => ultimaGeracao(obraId, g.acao)));
  const resultados = await Promise.all(GERACOES.map((g, i) => (ultimas[i] ? g.servico() : null)));

  const bloco = (g, i) => {
    const custo = ctx.permissao(g.acao);
    const ultima = ultimas[i];
    return html`<div data-geracao="${g.acao}">${cartao({
      titulo: g.titulo,
      conteudo: html`<div class="pilha-p">
        ${resultados[i] ? html`${imagemDeExemplo(resultados[i])}<p class="mudo pequeno" data-gerada-em>Gerada em ${dataNaTela(ultima.criadoEm)}.</p>` : html`<p class="mudo">Ainda não gerada nesta obra.</p>`}
        ${linhaValor('Custo', custo.motivo === 'primeira-compra' ? 'disponível depois da primeira compra' : (custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo'))}
        ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
        ${resultados[i] ? html`<p class="mudo pequeno" data-sem-gerar-de-novo>Nesta versão a ilustração é sempre a mesma: gerar de novo não mudaria nada e não gasta Tijolos do app.</p>` : ''}
        ${fechada || resultados[i] ? '' : botao({ rotulo: g.rotulo, acao: 'gerar', icone: 'mais', largo: true, dados: { geracao: g.acao } })}
      </div>`,
    })}</div>`;
  };

  ctx.mostrar(html`<div class="pilha" data-planta3d-e-video>
    ${nota({ tipo: 'info', titulo: 'Simulação.', texto: 'Nesta versão o app não gera planta nem vídeo de verdade: mostra uma ilustração de exemplo. O custo em Tijolos do app é o da tabela.' })}
    ${GERACOES.map(bloco)}
  </div>`);

  ctx.acoes({
    gerar: async (el) => {
      const g = GERACOES.find((x) => x.acao === el.dataset.geracao);
      if (!g) return;
      el.disabled = true;
      try {
        const r = await permissoes.fazerComCusto(g.acao, { obra: obraId, motivo: `${g.titulo}: ${ctx.obra?.nome || 'obra'}` });
        if (!r.ok) return;
        await sessao.registrar(obraId, g.historico, `obras/${obraId}`);
        ctx.atualizar();
      } finally {
        el.disabled = false;
      }
    },
  });
}
