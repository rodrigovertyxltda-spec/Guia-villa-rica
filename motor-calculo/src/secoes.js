// Seções de aço usadas pelo motor.
// Perfis W: medidas do catálogo (dados/perfis-w.json, com fonte).
// Perfis Ue (chapa dobrada, para terças): propriedades calculadas pela geometria.

import { readFileSync } from 'node:fs';

const aqui = new URL('../dados/', import.meta.url);
const ler = (nome) => JSON.parse(readFileSync(new URL(nome, aqui), 'utf8'));

export const CONST = ler('constantes.json');
export const CATALOGO_W = ler('perfis-w.json');

export const DENS = CONST.aco.densidade_kg_m3.valor;

// Perfis W em ordem de peso (o motor escolhe o mais leve que passa).
export const PERFIS_W = [...CATALOGO_W.perfis].sort((a, b) => a.kg_m - b.kg_m);

// Geometria usual de mercado para Ue (altura x aba x enrijecedor).
// Não é catálogo de fabricante: são medidas comuns. Confirmar disponibilidade com o fornecedor.
const SERIE_UE = [
  [75, 40, 15], [100, 50, 17], [127, 50, 17], [150, 60, 20],
  [200, 75, 25], [250, 85, 25], [300, 85, 25],
];
const ESPESSURAS = [1.5, 2.0, 2.25, 2.65, 3.0, 3.35, 3.75, 4.75];

export function propriedadesUe(h, b, c, t) {
  // linha média
  const hc = h - t, bc = b - t, cc = c - t / 2;
  const A = t * (hc + 2 * bc + 2 * cc); // mm²
  const Ix =
    (t * hc ** 3) / 12 +
    2 * (bc * t) * (hc / 2) ** 2 +
    2 * ((t * cc ** 3) / 12 + cc * t * (hc / 2 - cc / 2) ** 2); // mm⁴
  return {
    perfil: `Ue ${h}x${b}x${c}x${String(t).replace('.', ',')}`,
    h_mm: h, b_mm: b, c_mm: c, t_mm: t,
    A_cm2: +(A / 100).toFixed(3),
    Ix_cm4: +(Ix / 1e4).toFixed(2),
    Wx_cm3: +(Ix / (h / 2) / 1e3).toFixed(2),
    kg_m: +((A / 1e6) * DENS).toFixed(2),
  };
}

export const PERFIS_UE = SERIE_UE.flatMap(([h, b, c]) =>
  // chapa fina demais para a altura amassa (flambagem local): só h/t até 80
  ESPESSURAS.filter((t) => t >= h / 80).map((t) => propriedadesUe(h, b, c, t)),
).sort((a, b) => a.kg_m - b.kg_m);

// Peso de um tubo/barra genérica de área A (cm²) por metro.
export const kgPorMetro = (A_cm2) => (A_cm2 / 1e4) * DENS;
