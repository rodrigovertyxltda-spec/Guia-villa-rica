// Aplica o tema guardado antes da primeira pintura, para a tela não piscar.
(function () {
  'use strict';
  var tema = 'escuro';
  try {
    var guardado = window.localStorage.getItem('goi-tema');
    if (guardado) {
      try { guardado = JSON.parse(guardado); } catch (e) { /* valor antigo, em texto puro */ }
      if (guardado === 'claro' || guardado === 'escuro') tema = guardado;
    }
  } catch (e) {
    // Sem acesso ao armazenamento (moldura restrita): segue no tema padrão.
  }
  document.documentElement.setAttribute('data-tema', tema);
})();
