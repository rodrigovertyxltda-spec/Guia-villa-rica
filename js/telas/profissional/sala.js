// A sala da consulta, do lado do profissional ('profissional-consulta-<id>'). A sala é uma peça só para os dois lados:
// js/telas/consulta-online.js (renderSala com lado 'profissional'), com o motor único de
// js/telas/profissional/consultas.js (fazerNaConsulta). Aqui fica só a porta da área: conta que entrou, fora do
// "ver como", com cadastro de profissional, e a consulta do cadastro dela.

import * as dados from '../../dados.js';
import { botao, vazio } from '../../ui.js';
import { COLECOES } from './regras.js';
import { cadastroDaConta, podeMexer, semCadastro, recusado, garantirEstilo } from './comum.js';
import { renderSala as salaDaConsulta } from '../consulta-online.js';

export async function renderSala(ctx, consultaId) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) return semCadastro();
  const consulta = dados.idValido(consultaId) ? await dados.ler(COLECOES.consultas, consultaId) : null;
  if (!consulta || consulta.removido || consulta.profissional !== cadastro.id) {
    return vazio({
      icone: 'mensagem',
      titulo: 'Consulta não encontrada',
      texto: 'Ela pode ter sido apagada deste aparelho.',
      acoes: botao({ rotulo: 'Ver minhas consultas', href: '#profissional-consultas' }),
    });
  }
  return salaDaConsulta(ctx, consulta.id, { lado: 'profissional' });
}
