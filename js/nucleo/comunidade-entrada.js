// Comunidade: em que passo da entrada a pessoa está (desenho, seções 3.2 e 7.1). A idade vem sempre antes de tudo:
// quem disse ter menos de 18 nunca chega à tela da cidade, e nenhum dado de menor (nem a cidade) sai do aparelho.
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda no Node e no navegador.

import { ehObjeto } from './comunidade-comum.js';

export const PASSOS_DA_ENTRADA = Object.freeze(['sem-conta', 'idade', 'regiao', 'so-olhar', 'montar', 'em-analise', 'pronto']);
export const PASSOS_DA_IDADE = Object.freeze(['declarar', 'confirmar', 'menor', 'pronto']);

/** A idade conta como 18+ confirmada? Com `metodo: 'declaracao'` (só demonstração), a declaração basta. */
function idadeOk(e) {
  if (e.idade !== '18+') return false;
  return e.idadeConfirmada === true || e.metodoDaIdade === 'declaracao';
}

/**
 * O passo da idade: `declarar` (ainda não disse), `confirmar` (disse 18+ e falta o sinal confiável), `menor` (disse ou
 * ficou marcado com menos de 18) ou `pronto`.
 */
export function passoDaIdade(estado) {
  const e = ehObjeto(estado) ? estado : {};
  if (e.idade === 'menor') return 'menor';
  if (e.idade !== '18+') return 'declarar';
  return idadeOk(e) ? 'pronto' : 'confirmar';
}

/**
 * Mostra "Errei: confirmar minha idade" / "Confirmar minha idade"? Com 18+ declarado e sem sinal confiável, sim. Com
 * "menor", só quando o "menor" veio do toque da própria pessoa (origem `pessoa`); da equipe ou do provedor, nunca.
 * Aceita o `podeConfirmarIdade` que o servidor já mandou no `/estado`.
 */
export function podeConfirmarIdade(estado) {
  const e = ehObjeto(estado) ? estado : {};
  if (e.idade === '18+') return !idadeOk(e);
  if (e.idade !== 'menor') return false;
  const origem = e.origemDaIdade ?? (ehObjeto(e.marca) && ehObjeto(e.marca.idade) ? e.marca.idade.origem : undefined);
  if (origem !== undefined) return origem === 'pessoa';
  return e.podeConfirmarIdade === true;
}

/**
 * O passo da entrada (3.2), na ordem fixa: sem conta → idade → região (cidade, convite ou espera) → "Só olhar" →
 * montar → em análise → pronto.
 * @param {{
 *   conta?: boolean,                // entrou no servidor
 *   idade?: null | '18+' | 'menor', idadeConfirmada?: boolean, metodoDaIdade?: 'confiavel' | 'declaracao',
 *   cidade?: object | null,         // a cidade escolhida no passo da região (só existe depois da idade)
 *   regiao?: { fase: 'fechada' | 'convite' | 'aberta' } | null,
 *   convite?: boolean,              // já usou um convite válido
 *   perfil?: null | { situacao: string, soOlhar: boolean },
 *   querMontar?: boolean            // tocou "Montar meu perfil" (ou "crie seu apelido")
 * }} estado
 * @returns {'sem-conta' | 'idade' | 'regiao' | 'so-olhar' | 'montar' | 'em-analise' | 'pronto'}
 */
export function passoDaEntrada(estado) {
  const e = ehObjeto(estado) ? estado : {};
  if (e.conta !== true) return 'sem-conta';
  if (passoDaIdade(e) !== 'pronto') return 'idade';
  const perfil = ehObjeto(e.perfil) ? e.perfil : null;
  if (!perfil) {
    const fase = ehObjeto(e.regiao) ? e.regiao.fase : null;
    const entra = fase === 'aberta' || ((fase === 'convite' || fase === 'fechada') && e.convite === true);
    if (!ehObjeto(e.cidade) || !entra) return 'regiao';
    return e.querMontar === true ? 'montar' : 'so-olhar';
  }
  if (perfil.soOlhar === true) return e.querMontar === true ? 'montar' : 'pronto';
  if (perfil.situacao === 'em-analise') return 'em-analise';
  if (perfil.situacao === 'recusado') return 'montar';
  return 'pronto';
}
