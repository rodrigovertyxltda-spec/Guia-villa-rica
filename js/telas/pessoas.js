// Pessoas: quem participa da obra, o que cada uma pode, convites e "Obras em que trabalho".
// As telas ficam em js/telas/pessoas/; este arquivo junta as rotas e exporta o que outras áreas usam:
// - rotaDoConvidar(obraId, equipeId?): o formulário do convite (com a pessoa da equipe já escolhida);
// - rotaDaPessoa(obraId, membroId) e rotaDasPessoas(obraId).
// Rotas:
//   #obra-<id>-pessoas                  lista (titular primeiro), convidar e "ver como"
//   #obra-<id>-convidar[-<equipe>]      formulário do convite
//   #obra-<id>-convite-<membro>         mensagem, link e WhatsApp
//   #obra-<id>-pessoa-<membro>          papel, situação, disciplinas, permissões, corte do acesso e histórico
//   #convite-<id>-<papel>               link do convite (simulação; abre sem conta)
//   #obras-em-que-trabalho              obras de outros titulares em que a conta trabalha

import { renderPessoas } from './pessoas/lista.js';
import { renderConvidar } from './pessoas/convidar.js';
import { renderEnviarConvite } from './pessoas/enviar.js';
import { renderPessoa } from './pessoas/pessoa.js';
import { renderConvite } from './pessoas/convite.js';
import { renderTrabalho } from './pessoas/trabalho.js';

export { rotaDoConvidar, rotaDaPessoa, rotaDasPessoas } from './pessoas/comum.js';

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-pessoas$/,
    titulo: 'Pessoas e convites',
    simulado: false,
    exemplo: false,
    menu: { rotulo: 'Pessoas e convites', icone: 'convite', ordem: 30 },
    render: renderPessoas,
  },
  { padrao: /^obra-([a-z0-9]+)-convidar$/, titulo: 'Convidar pessoa', simulado: false, exemplo: false, render: (ctx, obraId) => renderConvidar(ctx, obraId) },
  { padrao: /^obra-([a-z0-9]+)-convidar-([a-z0-9]+)$/, titulo: 'Convidar pessoa', simulado: false, exemplo: false, render: renderConvidar },
  { padrao: /^obra-([a-z0-9]+)-convite-([a-z0-9]+)$/, titulo: 'Enviar convite', simulado: false, exemplo: false, render: renderEnviarConvite },
  { padrao: /^obra-([a-z0-9]+)-pessoa-([a-z0-9]+)$/, titulo: 'Pessoa da obra', simulado: false, exemplo: false, render: renderPessoa },
  // Link de convite: só um identificador aleatório e o papel. Abre sem conta (publica: true). Simulação só sem
  // servidor (simuladoSoSemServidor): no modo servidor o convite é de verdade e o cabeçalho fica sem o selo.
  {
    padrao: /^convite-([a-z0-9]+)-([a-z]+)$/,
    titulo: 'Convite',
    simulado: true,
    simuladoSoSemServidor: true,
    exemplo: false,
    publica: true,
    render: renderConvite,
  },
  { padrao: /^obras-em-que-trabalho$/, titulo: 'Obras em que trabalho', simulado: false, exemplo: false, render: renderTrabalho },
];
