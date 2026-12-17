// O perfil da pessoa neste aparelho (docs/inicio-do-app.md, seções 7 e 11): a porta única que as outras telas usam.
// Usar primeiro, perguntar depois (decisão do dono, 06/12/2026): o cadastro se completa com o uso.
//
// O perfil fica no documento da conta (`contas.perfil`, como a configuração da conta): vai no backup com a conta e,
// como a coleção `contas`, não sai pela sincronização de hoje. No modo servidor, com a conta da nuvem, os 6 campos do
// perfil vão campo a campo por auth.enviarPerfil e voltam de lá (sincronizarComANuvem; docs/servidor-api.md, seção 10). As regras são de js/nucleo/perfil.js (puro); o jeito
// de ler e gravar no aparelho e o componente da pergunta rápida são de js/telas/pergunta-rapida.js. Este arquivo só
// reúne o que as telas de outras frentes chamam, para elas não dependerem de onde cada peça mora.
//
// Como uma tela usa (os pedidos tela por tela estão em docs/PROGRESSO.md, "Início do app: pedidos para a junção"):
//   import * as perfil from '../perfil.js';
//   perfil.avisar({ tipo: 'calculou', tipoDaObra: 'casa-terrea' });             // não espera: nunca segura a tela
//   const r = await perfil.perguntarNaHora(caixa, 'depois-do-resultado', { apareceu });
//   const uf = await perfil.ufDoPerfilAgora();                                    // o estado do perfil, ou null
// Em "ver como", sem conta ou com o interruptor dos testes desligado, nada aparece e nada é gravado.

export {
  avisar, conferirUmaVez, ufDoPerfilAgora, qualPergunta, perguntarNaHora, mostrarPergunta, mostrarSugestao,
  lerPerfil, mudarPerfil, carregarPerguntas, ligado, novidadeLigada, anunciar, sincronizarComANuvem, contaParaAsRegras,
} from './telas/pergunta-rapida.js';
export { ufDoPerfil, completarPeloUso, perguntaDaVez } from './nucleo/perfil.js';

import * as dados from './dados.js';
import * as sessao from './sessao.js';
import { ufDoPerfilAgora as ufAgora, lerPerfil as lerAgora, avisar as avisarAgora, novidadeLigada as novidade } from './telas/pergunta-rapida.js';

/**
 * A pessoa disse que quer "Organizar uma obra que já começou" (o objetivo do perfil)? Nunca segura a tela: erro ou
 * perfil sem resposta é false.
 * @returns {Promise<boolean>}
 */
export async function obraJaComecadaAgora() {
  try {
    const p = await lerAgora();
    const o = p && p.campos && p.campos.objetivo;
    return Boolean(o && o.valor === 'obra-comecada');
  } catch {
    return false;
  }
}

/**
 * A obra que a calculadora e a conferência criam nasce como estimativa (estimativa primeiro, js/nucleo/fase.js)? Com a
 * novidade 'estimativaPrimeiro' ligada e sem a pessoa ter dito que a obra dela já começou (essa continua nascendo
 * iniciada, como antes). A calculadora (os rótulos do resultado) e a conferência (o pedido com fase: 'estimativa')
 * perguntam aqui, para dizerem a mesma coisa.
 * @returns {Promise<boolean>}
 */
export async function nasceComoEstimativa() {
  if (!novidade('estimativaPrimeiro')) return false;
  ultimaResposta = !(await obraJaComecadaAgora());
  return ultimaResposta;
}

// A última resposta de nasceComoEstimativa nesta sessão do app (null: ainda não perguntada).
let ultimaResposta = null;

/**
 * A última resposta de nasceComoEstimativa, sem esperar o banco (null quando ainda não foi perguntada). Serve ao título
 * que a casca mostra antes de a tela desenhar: quem disse que a obra já começou não vê "Nova estimativa" piscar antes
 * de "Criar obra".
 * @returns {boolean|null}
 */
export function nasceComoEstimativaJaSabida() {
  return novidade('estimativaPrimeiro') ? ultimaResposta : false;
}

/**
 * O estado e a cidade do perfil, para a obra nova (docs/inicio-do-app.md, seção 11: "UF e cidade já marcadas com o
 * perfil"): `{}` sem estado; a cidade só vai junto com o estado. Nunca segura a tela: erro vira `{}`.
 * @returns {Promise<{uf?: string, cidade?: string}>}
 */
export async function lugarDoPerfilAgora() {
  try {
    const uf = await ufAgora();
    if (!uf) return {};
    const p = await lerAgora();
    const c = p && p.campos && p.campos.cidade;
    const cidade = c && typeof c.valor === 'string' && c.valor.trim() ? c.valor.trim() : '';
    return cidade ? { uf, cidade } : { uf };
  } catch {
    return {};
  }
}

/**
 * A obra nova ensina o perfil (completarPeloUso, acontecimento 'obra-criada'): só id, nome, tipo, estado e cidade; nada
 * de endereço. Não espera (nunca segura a tela). A obra de exemplo e as do pacote, o núcleo ignora.
 * @param {object|null} obra o documento da obra criada
 */
export function avisarObraCriada(obra) {
  if (!obra || typeof obra !== 'object') return;
  const tipo = (obra.parametros && obra.parametros.tipo) || obra.tipo;
  avisarAgora({ tipo: 'obra-criada', obra: { id: obra.id, nome: obra.nome, tipo, uf: obra.uf, cidade: obra.cidade, exemplo: obra.exemplo, pacote: obra.pacote } })
    .catch(() => null);
}

/**
 * A entrada ensina o perfil (completarPeloUso, acontecimento 'entrou'; junção do MVP, etapa B): o nome digitado na
 * tela de entrar e, pelo número, o que a pessoa disse que vai fazer. Não espera (nunca segura a tela).
 * @param {object|null} conta o documento da conta que entrou
 * @param {'nome'|'celular'|'conta-inicial'|'convite'} como
 */
export function avisarEntrou(conta, como) {
  if (!conta || typeof conta !== 'object') return;
  avisarAgora({ tipo: 'entrou', nome: conta.nome || '', como, perfis: Array.isArray(conta.perfis) ? [...conta.perfis] : [] })
    .catch(() => null);
}

let paraDeVigiar = null;

/**
 * A equipe ensina o perfil (acontecimento 'entrou-na-equipe'; junção do MVP, etapa B): quando a conta ativa passa a
 * participar da obra de outra pessoa (o convite aceito chega pela sincronização ou por outra aba), o perfil sugere,
 * uma vez, o lado de profissional pelo papel. A obra de exemplo, a do pacote e a própria não contam. Ligado uma vez
 * por js/app.js; a conferência da abertura (conferirUmaVez) cobre o que chegou com o app fechado.
 */
export function vigiarEquipe() {
  if (paraDeVigiar) return;
  const vistos = new Set();
  paraDeVigiar = dados.aoMudar(['membros'], ({ mudancas }) => {
    const contaId = sessao.contaAtivaId();
    if (!contaId || sessao.emVerComo()) return;
    for (const m of mudancas) {
      if (!m || m.colecao !== 'membros' || !m.id || vistos.has(`${contaId}/${m.id}`)) continue;
      avisarMembro(m.id, contaId, vistos).catch(() => null);
    }
  });
}

async function avisarMembro(id, contaId, vistos) {
  const membro = await dados.ler('membros', id);
  if (!membro || membro.removido === true || membro.conta !== contaId || membro.papel === 'titular' || membro.situacao !== 'ativo') return;
  const obra = membro.obra ? await dados.ler('obras', membro.obra) : null;
  if (!obra || obra.removido === true || obra.titular === contaId || obra.exemplo === true || obra.pacote === true) return;
  if (vistos.has(`${contaId}/${id}`)) return;
  vistos.add(`${contaId}/${id}`);
  await avisarAgora({ tipo: 'entrou-na-equipe', obra: { id: obra.id, nome: obra.nome }, papel: membro.papel, nome: membro.nome || '' });
}
