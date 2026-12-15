// O nome do app, num lugar só (decisão do dono, 15/12/2026): "Já Deu Obra" (antes "BateLaje"), o app da obra, da VLR.
// Todo texto do código que escreve o nome do app lê daqui. Os dados guardados não mudam de nome: o banco continua
// "goi-app", as chaves "goi-" e os caches "goi-" (trocar seria perder o que já está nos aparelhos).

/** O nome do app. */
export const NOME = 'Já Deu Obra';

/** O nome curto, embaixo do ícone na tela do celular. */
export const NOME_CURTO = 'Já Deu Obra';

/** O complemento que explica o nome. */
export const COMPLEMENTO = 'o app da obra';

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
export const NOMES_ANTIGOS = Object.freeze(['Guia de Obra Inteligente', 'BateLaje']);
