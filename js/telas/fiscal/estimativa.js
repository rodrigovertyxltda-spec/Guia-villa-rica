// Estimativa de impostos (regra 8): a tela mostra só o texto fixo "peça essa estimativa ao seu contador" e o atalho
// para convidar o contador. Nenhuma conta, nenhum valor.
// "Falar com um contador": contadores de exemplo da rede (simulação, sem telefone e sem contato).

import * as rede from '../../servicos/rede.js';
import { html, botao, lista, nota, selo } from '../../ui.js';
import { AVISO_ESTIMATIVA_DE_IMPOSTOS } from '../../nucleo/fiscal.js';
import { rotaFiscal, veFiscal, semFuncao } from './comum.js';

function renderEstimativa(ctx) {
  if (!veFiscal(ctx)) return semFuncao(ctx, 'As notas e o material do mês são de quem gere a obra e do contador.');
  return html`<div class="pilha fiscal" data-estimativa-de-impostos>
    <p class="fiscal-frase" data-aviso-estimativa>${AVISO_ESTIMATIVA_DE_IMPOSTOS}</p>
    ${ctx.pode('convidar')
    ? botao({ rotulo: 'Convidar o contador', href: `#obra-${ctx.obraId}-convidar`, icone: 'convite', largo: true, dados: { 'convidar-contador': '1' } })
    : ''}
    ${botao({ rotulo: 'Voltar para Notas e contador', href: `#${rotaFiscal(ctx.obraId)}`, tipo: 'texto', largo: true })}
  </div>`;
}

async function renderContadores(ctx) {
  if (!veFiscal(ctx)) return semFuncao(ctx, 'As notas e o material do mês são de quem gere a obra e do contador.');
  const contadores = await rede.contadores();
  return html`<div class="pilha fiscal" data-contadores="${contadores.length}">
    ${nota({ tipo: 'info', texto: 'Contadores de exemplo da rede, sem telefone e sem contato. Nesta versão o app não fala com contadores: convide o seu para a obra ou mande para ele o material do mês.' })}
    ${contadores.length
    ? lista(contadores.map((c) => ({
      titulo: c.nome || 'Contador de exemplo',
      sub: [c.especialidade, typeof c.distanciaKm === 'number' ? `a ${c.distanciaKm} km` : ''].filter(Boolean).join(' · '),
      avatar: c.nome || '',
      avatarGrupo: 'dinheiro',
      selos: selo('simulacao', 'exemplo'),
    })))
    : html`<p class="mudo">Nenhum contador de exemplo.</p>`}
    ${ctx.pode('convidar') ? botao({ rotulo: 'Convidar o seu contador', href: `#obra-${ctx.obraId}-convidar`, icone: 'convite', tipo: 'secundario', largo: true }) : ''}
    ${botao({ rotulo: 'Voltar para Notas e contador', href: `#${rotaFiscal(ctx.obraId)}`, tipo: 'texto', largo: true })}
  </div>`;
}

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-estimativa-de-impostos$/,
    titulo: 'Estimativa de impostos',
    simulado: false,
    exemplo: false,
    render: renderEstimativa,
  },
  {
    padrao: /^obra-([a-z0-9]+)-contadores$/,
    titulo: 'Falar com um contador',
    simulado: true,
    exemplo: false,
    render: renderContadores,
  },
];
