// Comunidade: o espaço aparece para a pessoa? Módulo folha (não importa nada) para a barra que acha tudo da tela
// inicial (js/telas/inicio/barra.js, desenho da Comunidade, seção 2.7) perguntar sem carregar a porta. A porta
// (js/servicos/comunidade.js) se registra aqui quando carrega; com a chave `comunidade` da instalação desligada ela nem
// é carregada, e a resposta para a parte `comunidade` é sempre "não".

let visivelAgora = null;

/** Só a porta chama: diz como saber se o espaço aparece (o `visivel()` dela, síncrono). */
export function registrarVisivel(fn) {
  visivelAgora = typeof fn === 'function' ? fn : null;
}

/**
 * Para a barra que acha tudo (seção 2.7): devolve `(parte) => boolean` que, para a parte `comunidade`, responde se o
 * espaço aparece (sem a porta carregada: não) e, para as outras, repassa `parteLigada`.
 * @param {(parte: string) => boolean} parteLigada
 */
export function ligadaComOEspaco(parteLigada) {
  return (parte) => {
    if (parte !== 'comunidade') return Boolean(parteLigada(parte));
    try {
      return Boolean(visivelAgora && visivelAgora() === true);
    } catch {
      return false;
    }
  };
}
