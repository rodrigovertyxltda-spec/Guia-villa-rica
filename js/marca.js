// O nome do app, num lugar só (decisão do dono, 15/12/2026): "Já deu Obra" (antes "BateLaje"), o app da obra, da VLR.
// A grafia é esta (dono, 17/12/2026): só o "deu" em minúscula. O nome com "Deu" maiúsculo ficou em NOMES_ANTIGOS.
// Todo texto do código que escreve o nome do app lê daqui. Os dados guardados não mudam de nome: o banco continua
// "goi-app", as chaves "goi-" e os caches "goi-" (trocar seria perder o que já está nos aparelhos).

/** O nome do app. */
export const NOME = 'Já deu Obra';

/** O nome curto, embaixo do ícone na tela do celular. */
export const NOME_CURTO = 'Já deu Obra';

/** O complemento que explica o nome. */
export const COMPLEMENTO = 'o app da obra';

/**
 * O assistente de dúvidas do app (pedido do dono, 15/12/2026): o "Seu Zé", o mestre de obras de confiança. É a IA do
 * app, não uma pessoa: a tela diz isso sempre (ASSISTENTE_E_IA), e o desenho é de bonequinho, nunca foto.
 */
export const ASSISTENTE = 'Seu Zé';

/**
 * O lema do Seu Zé (pedido do dono, 19/12/2026: "com a tecnologia até ele se aperfeiçoou para transmitir numa linguagem
 * mais brasileira as coisas menos compreendidas de uma obra"). Vai no pedido para a IA e na tela de dúvidas.
 */
export const ASSISTENTE_LEMA = 'Com a tecnologia até eu aprendi coisa nova: agora explico obra do jeito que a gente fala.';

/** A linha que fica embaixo do nome dele, na tela de dúvidas. */
export const ASSISTENTE_E_IA = 'Assistente do app, feito com inteligência artificial. Não é uma pessoa.';

/** A empresa. */
export const EMPRESA = 'VLR';

/** Nome com o complemento: título da janela e nome do app instalado. */
export const NOME_COMPLETO = `${NOME} · ${COMPLEMENTO}`;

/** Nome com a empresa: rodapé de PDF e da tela de Configurações. */
export const ASSINATURA = `${NOME} · ${EMPRESA}`;

/**
 * Nomes que o app já teve. Só para reconhecer arquivos antigos (o backup feito antes da troca de nome continua
 * entrando); nada novo sai com eles.
 */
export const NOMES_ANTIGOS = Object.freeze(['Guia de Obra Inteligente', 'BateLaje', 'Já Deu Obra']);
