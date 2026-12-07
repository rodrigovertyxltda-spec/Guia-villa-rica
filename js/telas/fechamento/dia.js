// Dia e hora do fechamento: o titular escolhe (padrão: sexta, 16h). O aviso de fechar a semana aparece dentro do
// app a partir desse dia e dessa hora, e a folha da equipe vai até esse dia (seção 5.6).

import * as dados from '../../dados.js';
import * as permissoes from '../../permissoes.js';
import * as sessao from '../../sessao.js';
import { momentoDoFechamento, horaValida } from '../../nucleo/fechamento.js';
import { NOMES_DOS_DIAS } from '../../nucleo/datas.js';
import {
  html, cartao, campo, botao, linhaValor, aviso, vazio, comoFunciona,
} from '../../ui.js';
import { campoComDuvida } from '../duvida.js';
import { quemE, rotaDoFechamento, textoDoMomento } from './comum.js';

/** O titular de verdade, agindo como ele mesmo (no "ver como" de outra pessoa, não). */
async function ehOTitular(obraId) {
  const a = await sessao.atuante(obraId);
  return Boolean(a && a.titular === true);
}

export async function renderDia(ctx, obraId) {
  ctx.observar(['obras']);
  const { obra } = ctx;
  const quem = quemE(ctx);
  const atual = momentoDoFechamento(obra);
  if (!quem.titular || obra.situacao === 'fechada') {
    ctx.mostrar(vazio({
      icone: 'despertador',
      titulo: 'Fechamento: ' + textoDoMomento(obra),
      texto: obra.situacao === 'fechada' ? 'A obra está no arquivo.' : 'Só o titular escolhe o dia e a hora do fechamento.',
      acoes: botao({ rotulo: 'Voltar', href: quem.prepara ? `#${rotaDoFechamento(obraId)}` : `#obra-${obraId}`, tipo: 'secundario', icone: 'voltar' }),
    }));
    return;
  }
  ctx.mostrar(html`<div class="pilha fechamento" data-dia-e-hora>
    ${cartao({
    titulo: 'Quando a semana fecha',
    conteudo: html`${linhaValor('Agora', textoDoMomento(obra))}
      <form data-acao="salvar-dia" class="pilha" novalidate data-form-do-dia>
        ${campoComDuvida(campo({ rotulo: 'Dia da semana', nome: 'dia', tipo: 'select', valor: String(atual.dia), opcoes: NOMES_DOS_DIAS.map((nome, i) => ({ valor: String(i), rotulo: nome })) }), 'fechamento', { rotulo: 'o dia do fechamento' })}
        ${campo({ rotulo: 'Hora do aviso', nome: 'hora', tipo: 'time', valor: atual.hora, dica: 'O aviso aparece dentro do app a partir desta hora e volta nos dias seguintes até alguém fechar.' })}
        <p class="campo-erro" data-erro hidden>Escolha uma hora entre 00:00 e 23:59.</p>
        ${botao({ rotulo: 'Salvar', envia: true, icone: 'certo', largo: true })}
      </form>`,
  })}
    ${botao({ rotulo: 'Voltar para o fechamento', href: `#${rotaDoFechamento(obraId)}`, tipo: 'texto', icone: 'voltar', largo: true })}
    ${comoFunciona(html`<p>A folha da equipe também vai até o dia do fechamento: quem trabalha por diária, empreitada ou m² recebe pela semana que fecha neste dia.</p>`)}
  </div>`);

  ctx.acoes({
    'salvar-dia': async (form, _evento, valores) => {
      const dia = Number(valores.dia);
      const hora = String(valores.hora || '').slice(0, 5);
      const erro = form.querySelector('[data-erro]');
      if (!Number.isInteger(dia) || dia < 0 || dia > 6 || !horaValida(hora)) {
        if (erro) erro.hidden = false;
        return;
      }
      if (erro) erro.hidden = true;
      // A porta, na hora do toque: o papel (e a obra não fechada) e só o titular.
      const d = await permissoes.podeFazer('prepararFechamento', { obra: obraId });
      if (!d.ok || !(await ehOTitular(obraId))) {
        aviso(d.ok ? 'Só o titular escolhe o dia e a hora do fechamento.' : (d.texto || 'Não é possível agora.'), { tipo: 'erro' });
        return;
      }
      const texto = `${NOMES_DOS_DIAS[dia]}, às ${hora}`;
      await dados.alterar('obras', obraId, { diaFechamento: dia, horaFechamento: hora });
      await sessao.registrar(obraId, `mudou o fechamento da semana para ${texto}`, `obras/${obraId}`);
      aviso(`Fechamento: ${textoDoMomento({ diaFechamento: dia, horaFechamento: hora })}.`, { tipo: 'ok' });
      ctx.ir(rotaDoFechamento(obraId));
    },
  });
}
