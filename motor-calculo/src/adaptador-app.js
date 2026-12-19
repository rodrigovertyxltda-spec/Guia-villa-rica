// Ponte entre o app (modelos dados/modelos/*.json e js/nucleo/obra-3d.js) e o motor.
// O motor não depende do app. Só este arquivo conhece os nomes de campo do app.

import { calcularCobertura } from './motor.js';

// Campo "telha" do modelo serralheria-cobertura: 1 = policarbonato, 2 = telha metálica.
const TELHA_DO_MODELO = { 1: 'policarbonato_alveolar', 2: 'aco_trapezoidal' };

export function entradaDoModelo(tipoModelo, completos, extra = {}) {
  const n = (x) => (typeof x === 'string' ? Number(x.replace(',', '.')) : Number(x));
  if (tipoModelo === 'galpao') {
    let largura = n(completos.largura), comprimento = n(completos.comprimento);
    if (!(largura > 0 && comprimento > 0) && n(completos.area) > 0) {
      // mesma regra do app: galpão comum é 2,5 vezes mais comprido que largo
      largura = Math.sqrt(n(completos.area) / 2.5);
      comprimento = 2.5 * largura;
    }
    return { largura, comprimento, alturaPilar: n(completos.peDireito) || 5, uso: 'galpao', ...extra };
  }
  if (tipoModelo === 'serralheria-cobertura') {
    return {
      largura: n(completos.largura), comprimento: n(completos.comprimento),
      telha: TELHA_DO_MODELO[n(completos.telha)] || 'aco_trapezoidal',
      alturaPilar: n(completos.altura) || 2.8, uso: 'cobertura', ...extra,
    };
  }
  if (tipoModelo === 'quadra') {
    return { largura: n(completos.largura), comprimento: n(completos.comprimento), alturaPilar: n(completos.altura) || 7, uso: 'quadra', ...extra };
  }
  throw new Error(`modelo sem ponte para o motor: ${tipoModelo}`);
}

// Converte o desenho do motor (metros, x = comprimento) para o jeito do obra-3d.js
// (centímetros, x = largura, y = comprimento).
export function paraObra3d(resultado) {
  const cm = (m) => Math.round(m * 100);
  const d = resultado.desenho3d;
  return {
    largura: cm(resultado.entrada.largura),
    comprimento: cm(resultado.entrada.comprimento),
    pilares: d.pilares.map((p) => ({ x: cm(p.y), y: cm(p.x), altura: cm(p.altura), material: p.material, perfil: (resultado.pecas.find((q) => q.grupo === 'pilares') || {}).perfil || 'concreto 30x40' })),
    porticos: d.porticos.map((p) => ({ y: cm(p.x), tipo: p.tipo, modulos: p.modulos, vao: cm(p.vao), alturaPilar: cm(p.alturaPilar), flecha: cm(p.flecha) })),
    tercas: { linhas: d.tercas.linhas, perfil: d.tercas.perfil },
    telha: d.telha,
  };
}

export function calcularParaOApp(tipoModelo, completos, extra) {
  const r = calcularCobertura(entradaDoModelo(tipoModelo, completos, extra));
  return { resultado: r, desenho: paraObra3d(r) };
}
