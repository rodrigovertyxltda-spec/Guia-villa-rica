// O que a tela da documentação e os cartões de lembrete usam juntos: a base de textos e quem cuida dos passos.

/**
 * Ação que deixa cuidar dos passos (mudar a situação, anexar, escolher a data do lembrete): 'cuidarDocumentos' de
 * js/nucleo/papeis.js (titular e consultor, sem "liberar"; não vale no arquivo: obra fechada é só leitura).
 */
export const ACAO_DOCUMENTOS = 'cuidarDocumentos';

let base = null;

/** dados/documentacao.json, lido uma vez: { observacao, avisos, passos: [{ tipo, nome, oQueE, quemEmite }] }. */
export function baseDaDocumentacao() {
  if (!base) {
    base = fetch(new URL('../../../dados/documentacao.json', import.meta.url))
      .then((r) => {
        if (!r.ok) throw new Error('não deu para ler dados/documentacao.json');
        return r.json();
      })
      .catch((erro) => {
        base = null;
        throw erro;
      });
  }
  return base;
}

/** Rota da documentação de uma obra. */
export function rotaDosDocumentos(obraId) {
  return `obra-${obraId}-documentos`;
}
