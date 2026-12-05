// Link de convite aberto no app (#convite-<id>-<papel>). Abre sem conta (rota pública).
// SIMULAÇÃO: sempre mostra "Convite de demonstração: a obra compartilhada chega com o login real.". O link não dá
// acesso à obra nesta entrega: com o login real, a obra chega pelo Sync no aparelho de quem foi convidado.
// Quem não participa da obra não vê nenhum dado dela (nome, pessoas, cidade).

import { TEXTO_DA_DEMONSTRACAO, situacaoDoConvite } from '../../servicos/auth.js';
import { html, botao, cartao, nota, selo } from '../../ui.js';
import { papelEDisciplinas } from './regras.js';

const RECADOS = Object.freeze({
  incompleto: { tipo: 'alerta', texto: 'Este link de convite não está completo. Peça um novo a quem convidou você.' },
  'nao-confere': { tipo: 'alerta', texto: 'Este link não confere com o convite. Peça um novo a quem convidou você.' },
  cancelado: { tipo: 'alerta', texto: 'Este convite não vale mais: quem convidou cancelou o convite ou cortou o acesso.' },
  'obra-sua': { tipo: 'info', texto: 'Este convite é de uma obra sua. Mande o link para a pessoa convidada: com o login real, a obra abre no aparelho dela.' },
  'ja-participa': { tipo: 'ok', texto: 'Você já participa desta obra.' },
  demonstracao: { tipo: 'info', texto: 'Nesta versão de teste o convite mostra como o app funciona. Com o login real, a obra compartilhada abre por este mesmo link, no aparelho de quem foi convidado.' },
});

export async function renderConvite(ctx, convite, papel) {
  const s = await situacaoDoConvite(convite, papel);
  const recado = RECADOS[s.estado] || RECADOS.demonstracao;
  const { membro, obra } = s;
  // Só quem já tem a obra (o titular, ou quem participa dela) vê de que obra e de quem é o convite.
  const resumo = membro && obra
    ? cartao({
      titulo: obra.nome || 'Obra',
      sub: [[obra.cidade, obra.uf].filter(Boolean).join('/'), papelEDisciplinas(membro)].filter(Boolean).join(' · '),
      conteudo: html`<p data-convite-para>Convite para <strong>${membro.nome || 'pessoa convidada'}</strong>.</p>`,
    })
    : '';
  let acao = '';
  if (s.estado === 'obra-sua') acao = botao({ rotulo: 'Ver as pessoas da obra', href: `#obra-${obra.id}-pessoas`, largo: true });
  else if (s.estado === 'ja-participa') acao = botao({ rotulo: 'Abrir a obra', href: `#obra-${obra.id}`, largo: true });
  const saida = ctx.conta
    ? botao({ rotulo: 'Ir para o início', href: '#inicio', tipo: 'secundario', largo: true })
    : botao({ rotulo: 'Conhecer o app', href: '#entrar', tipo: 'secundario', largo: true });

  return html`<div class="pilha pessoas" data-convite-aberto data-estado="${s.estado}">
    <div class="selos">${selo('simulacao')}</div>
    <p class="pessoas-demonstracao" data-convite-demo>${TEXTO_DA_DEMONSTRACAO}</p>
    ${resumo}
    ${nota({ tipo: recado.tipo, texto: recado.texto })}
    <div class="acoes">${acao}${saida}</div>
  </div>`;
}
