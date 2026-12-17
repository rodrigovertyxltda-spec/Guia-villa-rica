// Locais da obra (cômodos, lados, partes, pavimentos) e as etapas, por local e por serviço.

import { percentualDaEtapa } from '../../nucleo/cronograma.js';
import { AVISO_ESTRUTURAL } from '../../nucleo/estimador.js';
import { emEstimativa } from '../../nucleo/fase.js';
import { html, lista, nota, secao, abas, botao, etiqueta, selo, vazio, dataCurta, progresso } from '../../ui.js';
import {
  lerDaObra, rotaDaObra, rotuloDoTipoDeLocal, situacaoDaEtapa, estadoDasEtapas,
  definirEstadoDasEtapas, definirFiltrosDaLista, rotuloDeVoltarParaAObra,
} from './comum.js';
import { medidaDeTela } from './medidas.js';

function contarPorLocal(etapas, itens, mapaDeEtapas) {
  const etapasDoLocal = new Map();
  const itensDoLocal = new Map();
  for (const etapa of etapas) etapasDoLocal.set(etapa.local, (etapasDoLocal.get(etapa.local) || 0) + 1);
  for (const item of itens) {
    const local = item.local || mapaDeEtapas.get(item.etapa)?.local || null;
    itensDoLocal.set(local, (itensDoLocal.get(local) || 0) + 1);
  }
  return { etapasDoLocal, itensDoLocal };
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export async function renderLocais(ctx, obraId) {
  ctx.observar(['locais', 'etapas', 'itens']);
  const { locais, etapas, ativos, mapaDeEtapas } = await lerDaObra(ctx.obra);
  if (!locais.length) {
    ctx.mostrar(vazio({ icone: 'pino', titulo: 'Esta obra ainda não tem locais', texto: 'Os locais (cômodos, lados ou partes) aparecem aqui quando a obra tem a lista.', acoes: botao({ rotulo: rotuloDeVoltarParaAObra(ctx.obra), href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'placaDeObra' }) }));
    return;
  }
  const { etapasDoLocal, itensDoLocal } = contarPorLocal(etapas, ativos, mapaDeEtapas);
  const tipos = [...new Set(locais.map((l) => rotuloDoTipoDeLocal(l.tipo)).filter(Boolean))];
  // Na estimativa (js/nucleo/fase.js) as etapas ainda não abrem: o toque no local leva à lista de material só desse
  // local (nunca ao recado "Isso é para depois de iniciar a obra"), a linha não conta etapas e o caminho de baixo
  // também leva à lista.
  const naEstimativa = emEstimativa(ctx.obra);

  ctx.mostrar(html`
    <p class="mudo" data-contagem-de-locais>${plural(locais.length, 'local', 'locais')}${tipos.length ? ` · ${tipos.join(', ')}` : ''}</p>
    <div data-lista-de-locais>${lista(locais.map((local) => ({
      titulo: local.nome || 'Local sem nome',
      sub: [rotuloDoTipoDeLocal(local.tipo), naEstimativa ? '' : plural(etapasDoLocal.get(local.id) || 0, 'etapa', 'etapas'), plural(itensDoLocal.get(local.id) || 0, 'item', 'itens')].filter(Boolean).join(' · '),
      // cômodo com a área que a estimativa deu a ele (obra antiga não tem: fica sem)
      lado: typeof local.area === 'number' && local.area > 0 ? `${medidaDeTela(local.area)} m²` : undefined,
      icone: 'pino',
      acao: 'ver-local',
      dados: { id: local.id, tipo: local.tipo || '', area: typeof local.area === 'number' && local.area > 0 ? medidaDeTela(local.area) : undefined },
      selos: local.simulado ? selo('simulado') : '',
    })))}</div>
    <div class="acoes">${naEstimativa
    ? botao({ rotulo: 'Ver a lista de material', href: `#${rotaDaObra(obraId, 'lista')}`, tipo: 'secundario', icone: 'caderneta', largo: true })
    : botao({ rotulo: 'Ver todas as etapas', href: `#${rotaDaObra(obraId, 'etapas')}`, tipo: 'secundario', icone: 'degraus', largo: true })}</div>`);

  ctx.acoes({
    'ver-local': (el) => {
      if (naEstimativa) {
        definirFiltrosDaLista(obraId, { local: el.dataset.id }, { limpar: true });
        ctx.ir(rotaDaObra(obraId, 'lista'));
        return;
      }
      definirEstadoDasEtapas(obraId, { modo: 'local', local: el.dataset.id });
      ctx.ir(rotaDaObra(obraId, 'etapas'));
    },
  });
}

function linhaDaEtapa(etapa, { titulo, sub }) {
  const percentual = percentualDaEtapa(etapa);
  const datas = etapa.inicioPrevisto ? `${dataCurta(etapa.inicioPrevisto)} a ${dataCurta(etapa.fimPrevisto)}` : '';
  return {
    titulo,
    sub: [sub, datas, situacaoDaEtapa(etapa)].filter(Boolean).join(' · '),
    lado: `${percentual}%`,
    selos: [etapa.estrutural ? etiqueta('estrutura', 'alerta') : '', etapa.simulado ? selo('simulado') : ''],
    acao: 'ver-etapa',
    dados: { id: etapa.id },
  };
}

export async function renderEtapas(ctx, obraId) {
  ctx.observar(['locais', 'etapas']);
  const { locais, etapas, mapaDeLocais } = await lerDaObra(ctx.obra);
  if (!etapas.length) {
    ctx.mostrar(vazio({ icone: 'degraus', titulo: 'Esta obra ainda não tem etapas', texto: 'As etapas aparecem aqui quando a obra tem a lista.', acoes: botao({ rotulo: 'Voltar para a obra', href: `#${rotaDaObra(obraId)}`, tipo: 'secundario', icone: 'placaDeObra' }) }));
    return;
  }
  let estado = estadoDasEtapas(obraId);
  if (estado.local && !mapaDeLocais.has(estado.local)) estado = definirEstadoDasEtapas(obraId, { local: '' });
  const temEstrutural = etapas.some((e) => e.estrutural === true);

  let corpo;
  if (estado.modo === 'servico') {
    // Por serviço: o mesmo serviço em cada local ("Contrapiso" no quarto, na sala…).
    const grupos = new Map();
    for (const etapa of etapas) {
      const chave = etapa.servico || etapa.nome || etapa.id;
      if (!grupos.has(chave)) grupos.set(chave, { nome: etapa.nome || etapa.servico || 'Etapa', etapas: [] });
      grupos.get(chave).etapas.push(etapa);
    }
    corpo = html`<div class="pilha" data-etapas-por="servico">${[...grupos.values()].map((g) => secao(g.nome, lista(g.etapas.map((e) => linhaDaEtapa(e, {
      titulo: mapaDeLocais.get(e.local)?.nome || 'Toda a obra',
    })))))}</div>`;
  } else {
    const escolhidos = estado.local ? locais.filter((l) => l.id === estado.local) : locais;
    const semLocal = estado.local ? [] : etapas.filter((e) => !mapaDeLocais.has(e.local));
    corpo = html`<div class="pilha" data-etapas-por="local">
      ${escolhidos.map((local) => {
        const doLocal = etapas.filter((e) => e.local === local.id);
        if (!doLocal.length) return '';
        return secao(local.nome || 'Local sem nome', lista(doLocal.map((e) => linhaDaEtapa(e, { titulo: e.nome || e.servico || 'Etapa' }))));
      })}
      ${semLocal.length ? secao('Sem local', lista(semLocal.map((e) => linhaDaEtapa(e, { titulo: e.nome || 'Etapa' })))) : ''}
      ${estado.local ? botao({ rotulo: 'Ver as etapas de todos os locais', acao: 'todos-os-locais', tipo: 'secundario', largo: true }) : ''}
    </div>`;
  }

  // Quanto já ficou pronto, numa barra (tela que dá vontade de seguir, 12/12/2026): o número em texto vai junto.
  const prontas = etapas.filter((e) => e.situacao === 'concluida').length;
  ctx.mostrar(html`
    <div data-etapas-prontas="${prontas}">${progresso({ valor: etapas.length ? (prontas / etapas.length) * 100 : 0, rotulo: 'Etapas prontas', detalhe: `${prontas} de ${etapas.length}` })}</div>
    <p class="mudo" data-contagem-de-etapas>${etapas.length} ${etapas.length === 1 ? 'etapa' : 'etapas'} em ${locais.length} ${locais.length === 1 ? 'local' : 'locais'}</p>
    ${abas({ itens: [{ id: 'local', rotulo: 'Por local' }, { id: 'servico', rotulo: 'Por serviço' }], ativa: estado.modo, acao: 'modo' })}
    ${temEstrutural && ctx.obra.pacote !== true ? nota({ tipo: 'alerta', titulo: 'Etapas de estrutura:', texto: `${AVISO_ESTRUTURAL}. O app dá só quantidade global.` }) : ''}
    ${corpo}
    <div data-proximo-passo="cronograma">${botao({ rotulo: 'Ver o cronograma', href: `#${rotaDaObra(obraId, 'cronograma')}`, icone: 'gantt', tipo: 'secundario', largo: true })}</div>`);

  ctx.acoes({
    modo: (el) => {
      definirEstadoDasEtapas(obraId, { modo: el.dataset.id === 'servico' ? 'servico' : 'local' });
      ctx.atualizar();
    },
    'todos-os-locais': () => {
      definirEstadoDasEtapas(obraId, { local: '' });
      ctx.atualizar();
    },
    // A etapa abre a tela dela (situação, "Marcar como feita", foto e o material: js/telas/obra/etapa.js).
    'ver-etapa': (el) => ctx.ir(rotaDaObra(obraId, `etapa-${el.dataset.id}`)),
  });
}
