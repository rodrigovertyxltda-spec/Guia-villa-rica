// Erro do espaço (desenho da Comunidade, seções 5.3 e 9): toda falha que a porta devolve às telas é um
// ErroDaComunidade { codigo, status, dados }. A tela escolhe a frase pelo código (TEXTOS_DA_COMUNIDADE, seção "Erros");
// nada aqui é texto de tela.
//
// Códigos que vêm do servidor: os de MENSAGENS_DA_COMUNIDADE (5.3) e os comuns (nao-encontrado, campo-invalido,
// corpo-grande, tipo-de-conteudo, imagem-invalida, limite, sem-token, token-invalido, sessao-revogada).
// Códigos do próprio aparelho (não vêm do servidor):
// - 'sem-rede': sem internet agora (a fila guarda o que pode esperar; publicar e criar perfil esperam a internet);
// - 'fora-do-ar': o servidor não respondeu;
// - 'sessao-vencida': a conta da nuvem saiu ou venceu (entrar de novo);
// - 'sem-conta': ninguém entrou (estado "Sem conta" da seção 3.1);
// - 'sem-servidor': instalação ligada, sem servidor e sem demonstração (seção 6);
// - 'comunidade-desligada': também quando a chave da instalação está desligada (nenhuma chamada sai);
// - 'so-na-demonstracao': simularAprovacao e simularResposta fora da demonstração.

/** Códigos que nascem no aparelho (os outros vêm do servidor ou da demonstração, iguais aos do servidor). */
export const CODIGOS_DO_APARELHO = Object.freeze([
  'sem-rede', 'fora-do-ar', 'sessao-vencida', 'sem-conta', 'sem-servidor', 'comunidade-desligada', 'so-na-demonstracao',
]);

const FORMATO_DO_CODIGO = /^[a-z0-9][a-z0-9-]{0,63}$/;

export class ErroDaComunidade extends Error {
  /**
   * @param {string} codigo código curto ('regiao-fechada', 'sem-rede')
   * @param {number} [status] status HTTP (0 quando não houve resposta)
   * @param {object|null} [dados] o resto da resposta ({ podeEm }, { sugestoes }, { campos }, { parte }, { ate })
   */
  constructor(codigo, status = 0, dados = null) {
    const c = typeof codigo === 'string' && FORMATO_DO_CODIGO.test(codigo) ? codigo : 'erro';
    super(c);
    this.name = 'ErroDaComunidade';
    this.codigo = c;
    this.status = Number.isInteger(status) ? status : 0;
    this.dados = dados && typeof dados === 'object' && !Array.isArray(dados) ? { ...dados } : null;
  }

  /**
   * Converte qualquer falha num ErroDaComunidade: o próprio, o ErroDoServidor de js/servicos/auth.js ({ motivo,
   * status, extra }) ou um erro qualquer (vira 'fora-do-ar').
   */
  static de(erro) {
    if (erro instanceof ErroDaComunidade) return erro;
    if (erro && typeof erro.motivo === 'string') {
      const motivo = erro.motivo === 'cortada' ? 'fora-do-ar' : erro.motivo;
      return new ErroDaComunidade(motivo, Number(erro.status) || 0, erro.extra && typeof erro.extra === 'object' ? erro.extra : null);
    }
    return new ErroDaComunidade('fora-do-ar', 0, null);
  }
}

/** true quando a falha é de internet (sem rede): o que pode esperar vai para a fila. */
export function ehSemRede(erro) {
  return Boolean(erro && erro.codigo === 'sem-rede');
}

/** true quando não houve resposta (sem rede ou servidor fora do ar): vale a cópia guardada. */
export function ehSemResposta(erro) {
  return Boolean(erro && (erro.codigo === 'sem-rede' || erro.codigo === 'fora-do-ar'));
}
