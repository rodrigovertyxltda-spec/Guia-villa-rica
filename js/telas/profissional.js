// "Sou profissional": o lado do profissional da rede (Marco 6). Cadastro em passos, a página do profissional, as
// consultas e a sala, os recebimentos em reais com o saque simulado por Pix, os pedidos de orçamento (de exemplo) e
// "Meus trabalhos". Tudo fica neste aparelho e no backup; o outro lado (o cliente), o vídeo, o Pix e a vitrine para
// todo mundo são simulação até o servidor chegar.
//
// Rotas (nenhum endereço abre duas telas: app.rotasQueColidem):
//   profissional                     a página do profissional (ou o convite para o cadastro)
//   profissional-cadastro            o cadastro em passos (também para editar)
//   profissional-consultas           próximas, em andamento e passadas
//   profissional-consulta-<id>       a sala, do lado do profissional
//   profissional-recebimentos        a liberar, disponível, pago; saque por Pix (simulação); comprovante em PDF
//   profissional-pedidos             pedidos de orçamento recebidos (de exemplo) e "Responder"
//   profissional-trabalhos           "Meus trabalhos"
//   profissional-publicar            publicar um trabalho
//   profissional-trabalho-<id>       um trabalho, com a imagem para o status e para o feed
//   profissional-atendimento         "Onde e quando atendo": serviços com raio, cidade, WhatsApp, agenda e dias ocupados
//                                    (19/12/2026, js/telas/mercado/atendimento.js), e os pedidos de orçamento do WhatsApp
//   profissional-resposta-<id>       responder o pedido de orçamento (valor, o que inclui, data, formas, sinal) e as etapas
// A área do cliente usa 'profissional-<id>-perfil', '-orcamento', '-marcar' e '-trabalho-<id>' (js/telas/rede/comum.js):
// nenhum endereço daqui casa com aqueles.
//
// Documentos (lista única de js/app.js): 'comprovante-de-controle-dos-recebimentos' (PDF, simulado neste aparelho).

import { renderInicio } from './profissional/inicio.js';
import { renderCadastro } from './profissional/cadastro.js';
import { renderConsultas } from './profissional/consultas.js';
import { renderSala } from './profissional/sala.js';
import { renderRecebimentos, arquivoDoComprovanteDeControle } from './profissional/recebimentos.js';
import { cadastroDaConta } from './profissional/comum.js';
import * as sessao from '../sessao.js';
import { renderPedidos } from './profissional/pedidos.js';
import { renderTrabalhos, renderTrabalhoNovo, renderTrabalho } from './profissional/trabalhos.js';
import { renderAtendimento, renderRespostaDoProfissional } from './mercado/atendimento.js';

// Fora do MVP: as rotas levam parte 'rede' e só abrem com a chave 'rede' da instalação ligada (js/instalacao.js).
export const rotas = [
  {
    padrao: /^profissional$/,
    parte: 'rede',
    titulo: 'Sou profissional',
    simulado: true,
    exemplo: false,
    // A entrada fica no grupo Equipe da primeira tela (js/grupos.js, 'sou-profissional') e na barra de baixo
    // (js/comandos.js): não é uma parte da obra.
    render: renderInicio,
  },
  { padrao: /^profissional-cadastro$/, parte: 'rede', titulo: 'Cadastro de profissional', simulado: false, exemplo: false, render: renderCadastro },
  { padrao: /^profissional-consultas$/, parte: 'rede', titulo: 'Minhas consultas de profissional', simulado: true, exemplo: false, render: renderConsultas },
  { padrao: /^profissional-consulta-([a-z0-9]+)$/, parte: 'rede', titulo: 'Consulta', simulado: true, exemplo: false, render: renderSala },
  { padrao: /^profissional-recebimentos$/, parte: 'rede', titulo: 'Recebimentos', simulado: true, exemplo: false, render: renderRecebimentos },
  { padrao: /^profissional-pedidos$/, parte: 'rede', titulo: 'Pedidos de orçamento recebidos', simulado: true, exemplo: 'pedidos de exemplo', render: renderPedidos },
  { padrao: /^profissional-trabalhos$/, parte: 'rede', titulo: 'Meus trabalhos', simulado: true, exemplo: false, render: renderTrabalhos },
  { padrao: /^profissional-publicar$/, parte: 'rede', titulo: 'Publicar um trabalho', simulado: true, exemplo: false, render: renderTrabalhoNovo },
  { padrao: /^profissional-trabalho-([a-z0-9]+)$/, parte: 'rede', titulo: 'Trabalho', simulado: true, exemplo: false, render: renderTrabalho },
  { padrao: /^profissional-atendimento$/, parte: 'rede', titulo: 'Onde e quando atendo', simulado: false, exemplo: false, render: renderAtendimento },
  { padrao: /^profissional-resposta-([a-z0-9]+)$/, parte: 'rede', titulo: 'Pedido de orçamento', simulado: false, exemplo: false, render: (ctx, id) => renderRespostaDoProfissional(ctx, id) },
];

/**
 * Gerador para a lista única de documentos (js/app.js, critério 18): o comprovante de controle dos recebimentos,
 * simulado neste aparelho. É da conta que entrou (a rede é da pessoa, não da obra); no "ver como", sai zerado.
 */
export const documentos = [
  {
    id: 'comprovante-de-controle-dos-recebimentos',
    titulo: 'Comprovante de controle dos recebimentos',
    formato: 'pdf',
    simulado: true,
    exemplo: false,
    gerar: async () => {
      const conta = sessao.emVerComo() ? null : await sessao.contaAtiva();
      const cadastro = conta ? await cadastroDaConta(conta.id) : null;
      return arquivoDoComprovanteDeControle(cadastro ? cadastro.id : null);
    },
  },
];
