// Aplica o tema antes da primeira pintura, para a tela não piscar.
// Cara nova (decisão do dono, 06/12/2026): sem escolha guardada, o tema é igual ao do aparelho ('sistema'): escuro se
// o aparelho está escuro, senão claro. A escolha fica na chave local 'goi-tema': 'claro', 'escuro' ou 'sistema'.
// Enquanto a escolha for 'sistema', o app acompanha a troca do aparelho.
(function () {
  'use strict';
  var COR_DA_BARRA = { claro: '#ECEAE6', escuro: '#151A1B' };
  var escuroNoAparelho = null;
  try {
    escuroNoAparelho = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  } catch (e) { /* sem matchMedia: segue no claro */ }

  function escolha() {
    try {
      var guardado = window.localStorage.getItem('goi-tema');
      if (guardado) {
        try { guardado = JSON.parse(guardado); } catch (e) { /* valor antigo, em texto puro */ }
        if (guardado === 'claro' || guardado === 'escuro' || guardado === 'sistema') return guardado;
      }
    } catch (e) {
      // Sem acesso ao armazenamento (moldura restrita): segue igual ao aparelho.
    }
    return 'sistema';
  }

  function aplicar() {
    var qual = escolha();
    var tema = qual === 'sistema' ? (escuroNoAparelho && escuroNoAparelho.matches ? 'escuro' : 'claro') : qual;
    var raiz = document.documentElement;
    raiz.setAttribute('data-tema', tema);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', COR_DA_BARRA[tema]);
  }

  aplicar();

  // "Letra maior" (pesquisa com usuários, rodada 2): a escolha fica na chave local 'goi-letra' ('maior' ou 'normal') e
  // vale antes da primeira pintura, como o tema. Com ela, todo o texto do app cresce junto (o css usa rem).
  try {
    var letra = window.localStorage.getItem('goi-letra');
    try { letra = JSON.parse(letra); } catch (e) { /* valor em texto puro */ }
    if (letra === 'maior') document.documentElement.setAttribute('data-letra', 'maior');
  } catch (e) { /* sem armazenamento: letra normal */ }

  // Sem pulo na abertura (achado M-3 da conferência do Painel da obra): com a conta já entrada e a tela inicial no
  // endereço, o lugar do cabeçalho fica guardado até o app desenhar o de verdade (js/app.js tira a marca).
  try {
    var sessao = JSON.parse(window.localStorage.getItem('goi-sessao') || 'null');
    var rota = String(window.location.hash || '').replace(/^#/, '');
    if (sessao && typeof sessao.conta === 'string' && sessao.conta && (rota === '' || rota === 'inicio')) {
      document.documentElement.setAttribute('data-reserva-topo', '');
    }
  } catch (e) { /* sem armazenamento: sem reserva */ }

  if (escuroNoAparelho) {
    var trocou = function () { if (escolha() === 'sistema') aplicar(); };
    if (escuroNoAparelho.addEventListener) escuroNoAparelho.addEventListener('change', trocou);
    else if (escuroNoAparelho.addListener) escuroNoAparelho.addListener(trocou);
  }
})();
