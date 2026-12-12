// Área 'rede' (Marco 6): a rede de profissionais pelo lado do cliente. Achar profissional, ver o perfil (sem
// telefone, e-mail, CPF nem chave Pix), pedir orçamento (grátis), marcar ou começar consulta online (paga com Tijolos
// do app comprados ou do plano), ver as consultas e os pedidos, chamar o profissional para a obra e "fazer uma
// igual" a um trabalho do portfólio (abre a calculadora da primeira tela preenchida; nada é gravado).
// A sala da consulta fica em js/telas/consulta-online.js (a mesma para o cliente e para o profissional).
//
// Rotas (todas simuladas nesta versão: sem servidor, a rede é deste aparelho e dos cadastros de exemplo):
//   profissionais                              busca com microfone e filtros
//   profissional-<id>-perfil                   perfil público
//   profissional-<id>-orcamento[-<trabalho>]   pedir orçamento (com o trabalho citado, quando vem de um trabalho)
//   profissional-<id>-marcar                   horários livres para marcar consulta
//   profissional-<id>-trabalho-<trabalho>      um trabalho do portfólio, grande
//   pedidos-de-orcamento                       Meus pedidos de orçamento
//   minhas-consultas                           próximas e passadas, com reservas e devoluções de Tijolos
// O perfil é 'profissional-<id>-perfil' (e não 'profissional-<id>') porque a área do profissional já usa
// 'profissional-cadastro' e outras rotas fixas com o mesmo começo; sem lookahead nas rotas, o sufixo evita a colisão.

import { renderBusca, buscarPor, buscarPelaBarra, limparBusca } from './rede/busca.js';
import { renderPerfil, renderTrabalho, fazerUmaIgual, trabalhosDe } from './rede/perfil.js';
import { renderPedirOrcamento, renderMeusPedidos, medidasDaObra, respostaDeExemplo } from './rede/orcamento.js';
import { renderMarcar, renderMinhasConsultas, pedirConsulta, cartoesDeHoje } from './rede/consultas.js';
import {
  ROTA_DA_BUSCA, ROTA_DOS_PEDIDOS, ROTA_DAS_CONSULTAS, rotaDoPerfil, rotaDoOrcamento, rotaDoMarcar, rotaDoTrabalho,
  rotaDaSala, COLECOES,
} from './rede/comum.js';

export {
  buscarPor, buscarPelaBarra, limparBusca, pedirConsulta, cartoesDeHoje, fazerUmaIgual, trabalhosDe, medidasDaObra, respostaDeExemplo,
  ROTA_DA_BUSCA, ROTA_DOS_PEDIDOS, ROTA_DAS_CONSULTAS, rotaDoPerfil, rotaDoOrcamento, rotaDoMarcar, rotaDoTrabalho,
  rotaDaSala, COLECOES,
};

// Fora do MVP: as rotas levam parte 'rede' e só abrem com a chave 'rede' da instalação ligada (js/instalacao.js).
export const rotas = [
  { padrao: /^profissionais$/, parte: 'rede', titulo: 'Achar profissional', simulado: true, exemplo: false, render: (ctx) => renderBusca(ctx) },
  { padrao: /^profissional-([a-z0-9]+)-perfil$/, parte: 'rede', titulo: 'Profissional', simulado: true, exemplo: false, render: (ctx, id) => renderPerfil(ctx, id) },
  { padrao: /^profissional-([a-z0-9]+)-orcamento$/, parte: 'rede', titulo: 'Pedir orçamento', simulado: true, exemplo: false, render: (ctx, id) => renderPedirOrcamento(ctx, id) },
  { padrao: /^profissional-([a-z0-9]+)-orcamento-([a-z0-9]+)$/, parte: 'rede', titulo: 'Pedir orçamento', simulado: true, exemplo: false, render: (ctx, id, tid) => renderPedirOrcamento(ctx, id, tid) },
  { padrao: /^profissional-([a-z0-9]+)-marcar$/, parte: 'rede', titulo: 'Marcar consulta', simulado: true, exemplo: false, render: (ctx, id) => renderMarcar(ctx, id) },
  { padrao: /^profissional-([a-z0-9]+)-trabalho-([a-z0-9]+)$/, parte: 'rede', titulo: 'Trabalho', simulado: true, exemplo: false, render: (ctx, id, tid) => renderTrabalho(ctx, id, tid) },
  { padrao: /^pedidos-de-orcamento$/, parte: 'rede', titulo: 'Meus pedidos de orçamento', simulado: true, exemplo: false, render: (ctx) => renderMeusPedidos(ctx) },
  { padrao: /^minhas-consultas$/, parte: 'rede', titulo: 'Minhas consultas', simulado: true, exemplo: false, render: (ctx) => renderMinhasConsultas(ctx) },
];
