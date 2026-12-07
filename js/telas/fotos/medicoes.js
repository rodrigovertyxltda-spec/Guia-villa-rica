// "Medições para confirmar" (seção 5.7): de cada etapa, a medição mais nova que ainda não foi confirmada.
// Só o titular e o consultor confirmam (podeFazer('confirmarMedicao')): quem fotografou não confirma a própria
// medição sem essa permissão. Confirmar sem mudar o número vale como está; corrigir muda também o cronograma
// (etapas.percentual). O percentual que vale para a folha é o da última medição confirmada da etapa.
// Nenhum valor em reais nesta tela.

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { confirmarMedicao, medicoesParaConfirmar, percentualConfirmadoDaEtapa } from '../../nucleo/medicoes.js';
import { percentualDaEtapa } from '../../nucleo/cronograma.js';
import { vale, rotulo } from '../../nucleo/modelo.js';
import { html, botao, campo, cartao, lista, linhaValor, secao, selo, etiqueta, vazio, aviso, confirmar, lerNumero, percentual, dataHora } from '../../ui.js';
import { campoComDuvida } from '../duvida.js';
import {
  rota, rotaDaFoto, veFotos, semAcesso, exigir, quemAge, registroDoHistorico, lerBase, nomeDaEtapa,
  enderecosDasFotos, lerDaObra, nomesDasPessoas,
} from './comum.js';

const FORMAS_POR_MEDICAO = Object.freeze(['empreitada', 'm2']);

function lerPercentual(texto) {
  const n = lerNumero(String(texto ?? ''));
  return n === null || !Number.isFinite(n) ? null : Math.round(n);
}

/** Quem trabalha por empreitada ou por m² nesta etapa: a medição confirmada entra na folha dessas pessoas. */
function pessoasDaEtapa(etapaId, combinados, equipe) {
  const nomes = new Map(equipe.map((p) => [p.id, p.nome || 'Sem nome']));
  return combinados
    .filter((c) => c.ativo !== false && FORMAS_POR_MEDICAO.includes(c.forma) && Array.isArray(c.etapas) && c.etapas.includes(etapaId))
    .map((c) => `${nomes.get(c.pessoa) || 'Sem nome'} (${rotulo('forma', c.forma)})`);
}

export async function renderMedicoes(ctx) {
  if (!veFotos(ctx)) return semAcesso(ctx.obraId);
  const porta = ctx.permissao('confirmarMedicao');
  if (!porta.ok) {
    return vazio({
      icone: 'esquadro',
      titulo: 'Medições para confirmar',
      texto: porta.motivo === 'papel' ? 'Só o titular e o consultor confirmam as medições.' : (porta.texto || 'Não é possível confirmar medições agora.'),
      acoes: botao({ rotulo: 'Ver as fotos', href: `#${rota(ctx.obraId, 'galeria')}`, tipo: 'secundario' }),
    });
  }
  ctx.observar(['medicoes', 'fotos', 'etapas']);
  const [base, nomes, combinados, equipe] = await Promise.all([
    lerBase(ctx.obraId),
    nomesDasPessoas(ctx),
    dados.listar('combinados', { obra: ctx.obraId }),
    dados.listar('equipe', { obra: ctx.obraId, removidos: true }),
  ]);
  const ordem = new Map(base.etapas.map((e, i) => [e.id, i]));
  const abertas = medicoesParaConfirmar(base.medicoes)
    .filter((m) => ordem.has(m.etapa))
    .sort((a, b) => ordem.get(a.etapa) - ordem.get(b.etapa));
  const fotosPorId = new Map(base.fotos.map((f) => [f.id, f]));
  const enderecos = await enderecosDasFotos(abertas.map((m) => fotosPorId.get(m.foto)).filter(Boolean));

  ctx.acoes({
    'confirmar-medicao': async (form, evento, valores) => {
      const erro = form.querySelector('[data-erro-percentual]');
      const mostrarErro = (texto) => {
        erro.textContent = texto;
        erro.hidden = false;
        form.elements.percentual.setAttribute('aria-invalid', 'true');
        form.elements.percentual.focus();
        delete form.dataset.enviado;
      };
      const n = lerPercentual(valores.percentual);
      if (n === null || n < 0 || n > 100) return mostrarErro('Escreva um número de 0 a 100.');
      if (!(await exigir(ctx, 'confirmarMedicao'))) return null;
      const medicao = await lerDaObra('medicoes', form.dataset.medicao, ctx.obraId);
      if (!medicao || !vale(medicao) || medicao.confirmadaPor) {
        aviso('Esta medição já foi confirmada ou não existe mais.', { tipo: 'info' });
        return ctx.atualizar();
      }
      const etapa = await lerDaObra('etapas', medicao.etapa, ctx.obraId);
      const nome = nomeDaEtapa(medicao.etapa, base);
      const corrige = n !== medicao.percentual;
      if (corrige && n === 100 && medicao.percentual !== 100 && !(etapa && etapa.situacao === 'concluida')) {
        return mostrarErro('100% só com a foto de conclusão.');
      }
      if (corrige) {
        const sim = await confirmar({
          titulo: `Corrigir para ${n}%?`,
          texto: `A foto dizia ${medicao.percentual}%. O cronograma de ${nome} também passa para ${n}%.`,
          sim: `Corrigir para ${n}%`,
          nao: 'Voltar',
        });
        if (!sim) {
          delete form.dataset.enviado;
          return null;
        }
      }
      const quem = quemAge(ctx);
      const r = confirmarMedicao(medicao, etapa && vale(etapa) ? etapa : null, { por: quem.id, agora: tempo.agora(), percentual: n });
      const pares = [{ colecao: 'medicoes', doc: r.medicao }];
      if (r.corrigida && r.etapa) {
        pares.push({
          colecao: 'etapas',
          doc: { id: r.etapa.id },
          mudar: (atual) => ({ ...atual, percentual: r.etapa.percentual, situacao: r.etapa.situacao }),
        });
      }
      pares.push(registroDoHistorico(
        ctx,
        r.corrigida ? `corrigiu a medição de ${nome} para ${r.medicao.percentual}%` : `confirmou a medição de ${nome}: ${r.medicao.percentual}%`,
        `medicoes/${medicao.id}`,
      ));
      await dados.gravarVarios(pares);
      aviso(r.corrigida ? `Medição corrigida: ${r.medicao.percentual}%. O cronograma foi corrigido junto.` : `Medição confirmada: ${r.medicao.percentual}%.`, { tipo: 'ok' });
      return ctx.atualizar();
    },
  });

  const cartoes = abertas.map((m) => {
    const etapa = base.mapaDeEtapas.get(m.etapa);
    const foto = m.foto ? fotosPorId.get(m.foto) : null;
    const endereco = foto ? enderecos.get(foto.arquivo) : null;
    const destino = foto ? rotaDaFoto(ctx.obraId, foto.id) : null;
    const pessoas = pessoasDaEtapa(m.etapa, combinados, equipe);
    const imagem = endereco
      ? html`<img class="fotos-medicao-img" src="${endereco}" alt="${`Foto de ${nomeDaEtapa(m.etapa, base)}`}" width="160" height="120" loading="lazy" decoding="async">`
      : '';
    return html`<div data-medicao="${m.id}" data-etapa="${m.etapa}">${cartao({
      titulo: nomeDaEtapa(m.etapa, base),
      sub: foto ? `Foto de ${foto.quemNome || 'sem nome'} · ${foto.quando ? dataHora(foto.quando) : ''}` : 'Sem foto',
      selos: [m.percentual === 100 ? etiqueta('conclusão') : '', m.simulado ? selo('simulado') : ''].filter(Boolean),
      conteudo: html`<div class="pilha-p">
        ${imagem ? (destino ? html`<a class="fotos-medicao-foto" href="#${destino}">${imagem}</a>` : html`<span class="fotos-medicao-foto">${imagem}</span>`) : ''}
        ${linhaValor('Cronograma agora', percentual(percentualDaEtapa(etapa)))}
        ${linhaValor('Vale para a folha agora', percentual(percentualConfirmadoDaEtapa(m.etapa, base.medicoes)))}
        ${pessoas.length ? html`<p class="mudo pequeno" data-entra-na-folha>Entra na folha de: ${pessoas.join(', ')}</p>` : ''}
        <form data-acao="confirmar-medicao" data-medicao="${m.id}" class="pilha-p" novalidate>
          ${campoComDuvida(campo({ rotulo: 'Percentual medido (%)', nome: 'percentual', tipo: 'number', modo: 'numeric', valor: m.percentual, dica: 'Confira na foto. Se corrigir, o cronograma da etapa muda junto.' }), 'fotos', { rotulo: 'a medição' })}
          <p class="campo-erro" data-erro-percentual hidden></p>
          ${botao({ rotulo: 'Confirmar', envia: true, icone: 'certo', largo: true })}
        </form>
      </div>`,
    })}</div>`;
  });

  const confirmadas = base.medicoes
    .filter((m) => m.confirmadaPor && ordem.has(m.etapa))
    .sort((a, b) => String(b.confirmadaEm || '').localeCompare(String(a.confirmadaEm || '')))
    .slice(0, 10);

  return html`<div class="pilha" data-medicoes>
    <p class="mudo">O percentual de quem trabalha por empreitada ou por m² só entra na folha depois de confirmado aqui.</p>
    ${abertas.length
    ? html`<div class="pilha" data-para-confirmar="${abertas.length}">${cartoes}</div>`
    : vazio({ icone: 'esquadro', titulo: 'Nenhuma medição para confirmar', texto: 'Cada foto de andamento ou de conclusão gera uma medição para conferir aqui.', acoes: ctx.pode('mandarFoto') ? botao({ rotulo: 'Tirar foto', href: `#${rota(ctx.obraId, 'fotografar')}`, tipo: 'secundario', icone: 'camera' }) : botao({ rotulo: 'Voltar para Fotos', href: `#${rota(ctx.obraId, 'fotos')}`, tipo: 'secundario', icone: 'filme' }) })}
    ${confirmadas.length ? html`<div data-confirmadas>${secao('Confirmadas por último', lista(confirmadas.map((m) => ({
    titulo: nomeDaEtapa(m.etapa, base),
    sub: `${nomes.get(m.confirmadaPor) || 'Sem nome'} · ${m.confirmadaEm ? dataHora(m.confirmadaEm) : ''}`,
    lado: percentual(m.percentual),
    selos: [etiqueta('medição confirmada', 'ok'), m.simulado ? selo('simulado') : ''].filter(Boolean),
  }))))}</div>` : ''}
    ${botao({ rotulo: 'Ver as fotos', href: `#${rota(ctx.obraId, 'galeria')}`, tipo: 'secundario', largo: true })}
  </div>`;
}
