// Área 'rede' (Marco 6): a rede de profissionais pelo lado do cliente. Achar profissional, ver o perfil (sem
// telefone, e-mail, CPF nem chave Pix), pedir orçamento (grátis), marcar ou começar consulta online (paga com Tijolos
// do app comprados ou do plano), ver as consultas e os pedidos, chamar o profissional para a obra e "fazer uma
// igual" a um trabalho do portfólio (abre a calculadora da primeira tela preenchida; nada é gravado).
// A sala da consulta fica em js/telas/consulta-online.js (a mesma para o cliente e para o profissional).
//
// PROFISSIONAIS PERTO DE VOCÊ (pedido do dono, 19/12/2026): 'profissionais' abre a busca nova (js/telas/mercado/
// profissionais.js): só quem atende onde a pessoa está (distância ≤ raio do serviço), em ordem de perto ou da próxima
// data livre, com "livre no dia"; e 'profissional-<id>-orcamento' abre o pedido de orçamento pelo WhatsApp do
// profissional, com o pedido no Interage. A busca antiga (rede/busca.js) e o pedido antigo (rede/orcamento.js) ficaram
// no código, sem rota.
//
// Rotas (todas simuladas nesta versão: sem servidor, a rede é deste aparelho e dos cadastros de exemplo):
//   profissionais                              Profissionais perto de você
//   profissional-<id>-perfil                   perfil público
//   profissional-<id>-orcamento[-<trabalho>]   pedir orçamento no WhatsApp (o trabalho citado não muda nada)
//   profissional-<id>-marcar                   horários livres para marcar consulta
//   profissional-<id>-trabalho-<trabalho>      um trabalho do portfólio, grande
//   pedidos-de-orcamento                       Meus pedidos de orçamento
//   minhas-consultas                           próximas e passadas, com reservas e devoluções de Tijolos
// O perfil é 'profissional-<id>-perfil' (e não 'profissional-<id>') porque a área do profissional já usa
// 'profissional-cadastro' e outras rotas fixas com o mesmo começo; sem lookahead nas rotas, o sufixo evita a colisão.

import { limparBusca } from './rede/busca.js';
import { renderBusca, buscarPor, buscarPelaBarra, renderPedirOrcamento as pedirPeloWhatsApp } from './mercado/profissionais.js';
import { renderPerfil, renderTrabalho, fazerUmaIgual, trabalhosDe } from './rede/perfil.js';
import { renderPedirOrcamento as pedirPeloApp, renderMeusPedidos, medidasDaObra, respostaDeExemplo } from './rede/orcamento.js';
import { profissional as profissionalPerto } from '../servicos/mercado.js';

// O pedido de orçamento: pelo WhatsApp quando o profissional está nos "perto de você" (os exemplos novos e quem fez
// "Onde e quando atendo"); o cadastro antigo da rede, sem WhatsApp, continua com o pedido antigo dentro do app.
async function pedirOrcamento(ctx, id, trabalhoId = null) {
  return (await profissionalPerto(id)) ? pedirPeloWhatsApp(ctx, id) : pedirPeloApp(ctx, id, trabalhoId);
}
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
  { padrao: /^profissionais$/, parte: 'rede', titulo: 'Profissionais perto de você', simulado: true, exemplo: false, render: (ctx) => renderBusca(ctx) },
  { padrao: /^profissional-([a-z0-9]+)-perfil$/, parte: 'rede', titulo: 'Profissional', simulado: true, exemplo: false, render: (ctx, id) => renderPerfil(ctx, id) },
  { padrao: /^profissional-([a-z0-9]+)-orcamento$/, parte: 'rede', titulo: 'Pedir orçamento', simulado: true, exemplo: false, render: (ctx, id) => pedirOrcamento(ctx, id) },
  { padrao: /^profissional-([a-z0-9]+)-orcamento-([a-z0-9]+)$/, parte: 'rede', titulo: 'Pedir orçamento', simulado: true, exemplo: false, render: (ctx, id, tid) => pedirOrcamento(ctx, id, tid) },
  { padrao: /^profissional-([a-z0-9]+)-marcar$/, parte: 'rede', titulo: 'Marcar consulta', simulado: true, exemplo: false, render: (ctx, id) => renderMarcar(ctx, id) },
  { padrao: /^profissional-([a-z0-9]+)-trabalho-([a-z0-9]+)$/, parte: 'rede', titulo: 'Trabalho', simulado: true, exemplo: false, render: (ctx, id, tid) => renderTrabalho(ctx, id, tid) },
  { padrao: /^pedidos-de-orcamento$/, parte: 'rede', titulo: 'Meus pedidos de orçamento', simulado: true, exemplo: false, render: (ctx) => renderMeusPedidos(ctx) },
  { padrao: /^minhas-consultas$/, parte: 'rede', titulo: 'Minhas consultas', simulado: true, exemplo: false, render: (ctx) => renderMinhasConsultas(ctx) },
];
