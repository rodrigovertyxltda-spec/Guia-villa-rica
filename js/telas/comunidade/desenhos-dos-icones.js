// Comunidade: os desenhos dos ícones novos do espaço (desenho da Comunidade, seções 2.4, 3.4 e 3.6), no formato de
// `DESENHOS` de js/ui.js: grade de 24, traço de 2, camadas (b atrás, f miolo, d recorte, x detalhe, s contorno, si/sl
// linhas, k pontos; fs/xs/ds = preenchido e contornado). Família `comunidade` (as cores vêm dos tokens de css/base.css).
// Módulo folha: não importa nada. Assim js/ui.js (que junta estes desenhos em DESENHOS) e js/telas/comunidade/icones.js
// (que desenha com eles) não fazem roda de importação, e a ordem em que os dois carregam não muda nada.
// Nenhum desenho repete outro de js/ui.js (testes/unidade/comunidade-icones.test.js).

const s = (papel, camadas) => Object.freeze({ fam: 'comunidade', papel, ...camadas });

export const DESENHOS_DA_COMUNIDADE = Object.freeze({
  // Cabeçalho, botão da tela inicial e barra de baixo (2.2 e 2.4).
  capacetesConversando: s('funcao', { // dois capacetes de frente um para o outro, o da direita mais alto, e o balãozinho
    fs: '<path d="M2.4 19.4a3.8 3.8 0 0 1 7.6 0z"/><rect x="1.6" y="19.4" width="9.4" height="1.9" rx=".9"/>'
      + '<path d="M14 16.2a3.8 3.8 0 0 1 7.6 0z"/><rect x="13" y="16.2" width="9.4" height="1.9" rx=".9"/>',
    xs: '<path d="M12 2.4c2.3 0 4.1 1.6 4.1 3.6s-1.8 3.6-4.1 3.6c-.6 0-1.1-.1-1.6-.3L8.6 10.4l.6-1.9c-.8-.6-1.3-1.5-1.3-2.5 0-2 1.8-3.6 4.1-3.6z"/>',
    k: '<circle cx="10.4" cy="6" r=".8"/><circle cx="12.2" cy="6" r=".8"/><circle cx="14" cy="6" r=".8"/>',
  }),
  apito: s('funcao', { // o apito do mestre de obras: corpo redondo, boquilha e cordão
    fs: '<path d="M8.6 9.2H21v3.8h-7.4A5.2 5.2 0 1 1 8.6 9.2z"/>',
    ds: '<circle cx="8.6" cy="14.4" r="1.8"/>',
    si: '<path d="M16.6 9.2v2.2"/>',
    s: '<path d="M4.4 10.6C3 8.2 3.6 5.2 6 3.8c2-1.1 4.4-.6 5.6 1"/>',
  }),
  mapaDaCidade: s('funcao', { // quadras vistas de cima, com o pino na rua
    fs: '<rect x="2.6" y="11" width="7" height="4.4" rx="1"/><rect x="12.6" y="11" width="8.8" height="4.4" rx="1"/>'
      + '<rect x="2.6" y="17.4" width="7" height="4" rx="1"/><rect x="12.6" y="17.4" width="8.8" height="4" rx="1"/>',
    xs: '<path d="M11.1 12.2c-2.4-2.8-3.6-4.8-3.6-6.6a3.6 3.6 0 0 1 7.2 0c0 1.8-1.2 3.8-3.6 6.6z"/>',
    d: '<circle cx="11.1" cy="5.6" r="1.3"/>',
  }),
  doisBaloes: s('funcao', { // dois balões de fala, um na frente do outro
    b: '<path d="M10.4 3h8.8a2 2 0 0 1 2 2v5.6a2 2 0 0 1-2 2h-.6v2.8l-3-2.8h-5.2a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/>',
    s: '<path d="M8.4 9V5a2 2 0 0 1 2-2h8.8a2 2 0 0 1 2 2v5.6a2 2 0 0 1-2 2h-.6v2.8l-3-2.8"/>',
    fs: '<path d="M4.8 9h8.8a2 2 0 0 1 2 2v5.6a2 2 0 0 1-2 2H8.8l-3.4 2.8v-2.8h-.6a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z"/>',
  }),
  retratoDeCapacete: s('funcao', { // retrato de parede (moldura pendurada) com a cabeça de capacete dentro
    s: '<rect x="3.4" y="3.2" width="17.2" height="18.2" rx="1.6"/>',
    sl: '<path d="M12 1.2L7.6 3.2M12 1.2l4.4 2"/>',
    fs: '<path d="M8 11.8a4 4 0 0 1 8 0z"/>',
    ds: '<circle cx="12" cy="14.2" r="2.4"/>',
    si: '<path d="M7.2 11.8h9.6M7.6 18.8c.8-1.6 2.4-2.2 4.4-2.2s3.6.6 4.4 2.2"/>',
  }),
  celularFotografando: s('funcao', { // celular em pé, de lado, com a lente e o raiozinho do flash
    fs: '<rect x="4.6" y="2.8" width="10.4" height="18.4" rx="2.2"/>',
    ds: '<circle cx="8.2" cy="6.8" r="1.8"/>',
    k: '<circle cx="11.8" cy="6.6" r=".9"/>',
    xs: '<path d="M20.4 3.6l-3 4.4h2.4l-2.2 4.4 4.6-5.8h-2.4l1.6-3z"/>',
  }),

  // Os 8 tipos de publicação (3.4).
  aventalDeFerramentas: s('funcao', { // avental de couro com martelo e trena nos bolsos
    fs: '<path d="M6.4 7.6h11.2l1.4 13a1 1 0 0 1-1 1.1H6a1 1 0 0 1-1-1.1z"/>',
    s: '<path d="M8.6 7.6c0-2.6 1.4-4.4 3.4-4.4s3.4 1.8 3.4 4.4M5.8 10.4H2.8M18.2 10.4h3M9 14.6v-3.8"/>',
    xs: '<rect x="7.2" y="9.2" width="3.6" height="1.8" rx=".4"/><rect x="13" y="11.6" width="3.4" height="3" rx=".8"/>',
    si: '<path d="M6.4 14.6h11.2"/>',
  }),
  antesEDepois: s('funcao', { // parede cortada ao meio: metade tijolo cru, metade pintada
    fs: '<rect x="2.6" y="5" width="18.8" height="14" rx="1"/>',
    x: '<rect x="12" y="5" width="9.4" height="14"/>',
    si: '<path d="M2.6 9.6H12M2.6 14.4H12M7.2 5v4.6M4.8 9.6v4.8M9.6 9.6v4.8M7.2 14.4V19"/>',
    s: '<path d="M12 5v14"/>',
  }),
  paredeSubindo: s('funcao', { // fiadas de tijolo subindo em degrau
    fs: '<rect x="2.4" y="16.8" width="6.2" height="3.6" rx=".6"/><rect x="8.9" y="16.8" width="6.2" height="3.6" rx=".6"/>'
      + '<rect x="15.4" y="16.8" width="6.2" height="3.6" rx=".6"/><rect x="5.6" y="12.8" width="6.2" height="3.6" rx=".6"/>'
      + '<rect x="12.1" y="12.8" width="6.2" height="3.6" rx=".6"/>',
    xs: '<rect x="8.9" y="8.8" width="6.2" height="3.6" rx=".6"/>',
  }),
  caderninhoComLapis: s('funcao', { // caderninho de bolso com o lápis de carpinteiro
    fs: '<rect x="3.6" y="3" width="11.6" height="18" rx="1.4"/>',
    si: '<path d="M6.6 8.2h5.6M6.6 11.8h5.6M6.6 15.4h3.6"/>',
    xs: '<path d="M14.8 19.4L19.8 8l2 .9-5 11.4-1.6 1.7z"/>',
  }),
  amostraDeCores: s('funcao', { // leque de cores aberto
    fs: '<rect x="3" y="4" width="4.4" height="16" rx="1.2" transform="rotate(56 5.2 18)"/>',
    ds: '<rect x="3" y="4" width="4.4" height="16" rx="1.2" transform="rotate(28 5.2 18)"/>',
    xs: '<rect x="3" y="4" width="4.4" height="16" rx="1.2"/>',
    k: '<circle cx="5.2" cy="17.6" r="1"/>',
  }),
  marmita: s('funcao', { // marmita com a tampa, a alça e o vapor
    fs: '<rect x="3" y="10.4" width="18" height="9.4" rx="2"/>',
    xs: '<rect x="2.4" y="8" width="19.2" height="3" rx="1.2"/>',
    s: '<path d="M8 8V6.2a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1V8"/>',
    sl: '<path d="M10 3.6c.6-.6.6-1.2 0-1.8M14 3.6c.6-.6.6-1.2 0-1.8"/>',
    k: '<rect x="10.8" y="10.4" width="2.4" height="2.2" rx=".5"/>',
  }),
  radinhoDeObra: s('funcao', { // radinho de obra com alça, antena e alto-falante
    fs: '<rect x="2.6" y="8.4" width="18.8" height="11.6" rx="2"/>',
    s: '<path d="M6.4 8.4V6.2A1.2 1.2 0 0 1 7.6 5h8.8a1.2 1.2 0 0 1 1.2 1.2v2.2M18.4 5l2.6-3.2"/>',
    ds: '<circle cx="8.4" cy="14.2" r="3.2"/>',
    k: '<circle cx="8.4" cy="14.2" r="1"/>',
    xs: '<rect x="13.6" y="11" width="5.6" height="2.6" rx=".6"/>',
    si: '<path d="M14.2 16.8h1.6M17.2 16.8h1.6"/>',
  }),
  betoneiraRindo: s('funcao', { // betoneira com a boca virada em sorriso
    fs: '<circle cx="11.4" cy="10" r="6.4"/>',
    ds: '<path d="M7.8 10.2a3.6 3.6 0 0 0 7.2 0z"/>',
    k: '<circle cx="9.2" cy="7.4" r=".9"/><circle cx="13.6" cy="7.4" r=".9"/>',
    s: '<path d="M8 15.8L5.8 21.2M14.8 15.8l2.2 5.4M3.8 21.2h4M15 21.2h4"/>',
  }),

  // A publicação (3.6).
  nivelCerto: s('funcao', { // nível de bolha com a bolha bem no meio ("Mandou bem")
    fs: '<rect x="1.8" y="8.6" width="20.4" height="6.8" rx="1.4"/>',
    ds: '<rect x="8.2" y="10.2" width="7.6" height="3.6" rx="1.8"/>',
    x: '<circle cx="12" cy="12" r="1.1"/>',
    si: '<path d="M10.4 10.2v3.6M13.6 10.2v3.6"/>',
  }),

  // Parte 4: o editor de foto (3.5).
  cortarFoto: s('funcao', { // os dois cantos em L que se cruzam (cortar a foto)
    s: '<path d="M6.4 2.4v13.4a1.8 1.8 0 0 0 1.8 1.8h13.4M2.4 6.4h13.4a1.8 1.8 0 0 1 1.8 1.8v13.4"/>',
  }),
  mosaico: s('funcao', { // os quadradinhos do borrar, um sim, um não
    s: '<rect x="3" y="3" width="18" height="18" rx="2"/>',
    f: '<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/>'
      + '<rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>',
    si: '<path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
  }),
  tarjaNaFoto: s('funcao', { // a foto com a faixa cheia atravessada
    s: '<rect x="2.6" y="4.4" width="18.8" height="15.2" rx="1.8"/>',
    si: '<path d="M5.4 17.2l4-4 3 2.8 2.4-2.2 3.8 3.4"/>',
    xs: '<rect x="1.6" y="7.6" width="20.8" height="4.2" rx=".8"/>',
  }),
  // As quatro setas do quadrado de borrar: seta com cabo (as de js/ui.js, "voltar" e "avancar", são só a ponta).
  setaParaCima: s('glifo', { s: '<path d="M12 19.4V4.8M5.8 11L12 4.8l6.2 6.2"/>' }),
  setaParaBaixo: s('glifo', { s: '<path d="M12 4.6v14.6M5.8 13l6.2 6.2 6.2-6.2"/>' }),
  setaParaEsquerda: s('glifo', { s: '<path d="M19.4 12H4.8M11 5.8L4.8 12l6.2 6.2"/>' }),
  setaParaDireita: s('glifo', { s: '<path d="M4.6 12h14.6M13 5.8l6.2 6.2-6.2 6.2"/>' }),
  girarFoto: s('funcao', { // a foto deitada e a seta de um quarto de volta por cima dela
    fs: '<rect x="2.6" y="9.6" width="12.4" height="11.4" rx="1.6"/>',
    si: '<path d="M4.8 18.6l2.8-2.8 2 2 1.6-1.4 2 1.8"/>',
    s: '<path d="M9.4 4.4h2.2a7.6 7.6 0 0 1 7.6 7.6v1.6M16.4 11.2l2.8 2.8 2.8-2.8"/>',
  }),
  desfazer: s('glifo', { // a seta que faz a curva e volta para trás
    s: '<path d="M8.6 4.8L4 9.4 8.6 14M4 9.4h10.4a5.4 5.4 0 0 1 0 10.8H10"/>',
  }),
});
