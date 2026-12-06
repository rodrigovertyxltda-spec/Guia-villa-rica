// Código de acesso do teste fechado.
// É uma barreira leve, não é segurança: serve para o app não abrir para quem cai no link por acaso.
// Aqui fica só o resultado de PBKDF2-SHA256 do código, com sal. O código em si não está em nenhum arquivo.
// Para trocar o código: npm run codigo (ferramentas/gerar-codigo-acesso.mjs).

import { local } from './dados.js';
import { html, botao, campo, logo, nota, selo, ligar } from './ui.js';
import * as tempo from './tempo.js';
import { NOME, COMPLEMENTO } from './marca.js';
import { conferirResultado } from './nucleo/liberacao.js';

// <guardado> (bloco reescrito pela ferramenta; não edite à mão)
const GUARDADO = Object.freeze({
  sal: '6b44dd6404a2cd64b776e4329bbde675',
  iteracoes: 250000,
  resultado: '922d5206bede400ae85fdbb44c0a239eef6c9e715c75233e2cf2d6d86501ec6f',
});
// </guardado>

const CHAVE = 'acesso';
const VALOR = 'sim';
const MAXIMO_DE_ERROS = 5;
const ESPERA_MS = 30000;

let erros = 0;
let liberaEm = 0;

/** Deixa o código do jeito que foi gerado: minúsculas, sem espaços e sem traços. */
export function normalizar(codigo) {
  return String(codigo ?? '').toLowerCase().replace(/[\s-]/g, '');
}

/** true se este aparelho já foi liberado. */
export function liberado() {
  return local.ler(CHAVE) === VALOR;
}

/** Marca este aparelho como liberado. Os testes usam isto (ou gravam a chave "goi-acesso" direto). */
export function liberar() {
  local.gravar(CHAVE, VALOR);
}

/** true se o navegador consegue conferir o código (precisa de endereço seguro). */
export function disponivel() {
  return Boolean(globalThis.crypto && globalThis.crypto.subtle);
}

/**
 * Confere um código contra o resultado guardado.
 * A conta (PBKDF2-SHA256 e a comparação) é a mesma da senha de liberação: js/nucleo/liberacao.js, conferirResultado.
 * Muda só o jeito de limpar o que foi digitado (aqui saem também os espaços do meio e os traços).
 * @param {string} codigo
 * @param {{sal: string, iteracoes: number, resultado: string}} [guardado]
 * @returns {Promise<boolean>}
 */
export async function conferir(codigo, guardado = GUARDADO) {
  const texto = normalizar(codigo);
  if (!texto || !disponivel()) return false;
  return conferirResultado(texto, guardado);
}

/**
 * Tenta liberar o aparelho com o código digitado.
 * @returns {Promise<{ok: boolean, motivo: null|'errado'|'espere'|'indisponivel', espera: number}>} espera em segundos
 */
export async function tentar(codigo) {
  if (!disponivel()) return { ok: false, motivo: 'indisponivel', espera: 0 };
  const falta = liberaEm - tempo.milissegundos();
  if (falta > 0) return { ok: false, motivo: 'espere', espera: Math.ceil(falta / 1000) };
  if (await conferir(codigo)) {
    erros = 0;
    liberar();
    return { ok: true, motivo: null, espera: 0 };
  }
  erros += 1;
  if (erros >= MAXIMO_DE_ERROS) {
    erros = 0;
    liberaEm = tempo.milissegundos() + ESPERA_MS;
    return { ok: false, motivo: 'espere', espera: Math.ceil(ESPERA_MS / 1000) };
  }
  return { ok: false, motivo: 'errado', espera: 0 };
}

/**
 * Desenha a tela do código de acesso dentro de `raiz`.
 * @param {HTMLElement} raiz
 * @param {() => void} aoLiberar chamada quando o código confere
 */
export function mostrar(raiz, aoLiberar) {
  raiz.innerHTML = html`<div class="porta">
    <div class="porta-marca">
      ${logo()}
      <h1>${NOME}</h1>
      <p class="porta-complemento">${COMPLEMENTO}</p>
      ${selo('teste')}
    </div>
    ${disponivel() ? '' : nota({ tipo: 'alerta', texto: 'Este endereço não é seguro para conferir o código. Abra o app pelo link que você recebeu.' })}
    <form class="pilha" data-acao="entrar" novalidate>
      <p class="mudo">Este app está em teste fechado. Digite o código de acesso que você recebeu.</p>
      ${campo({ rotulo: 'Código de acesso', nome: 'codigo', tipo: 'text', completar: 'off', maximo: 40 })}
      <p class="campo-erro" data-erro role="alert" hidden></p>
      ${botao({ rotulo: 'Entrar', envia: true, largo: true })}
    </form>
  </div>`.toString();
  const entrada = raiz.querySelector('input[name=codigo]');
  entrada.setAttribute('autocapitalize', 'none');
  entrada.setAttribute('autocorrect', 'off');
  entrada.setAttribute('spellcheck', 'false');
  const erro = raiz.querySelector('[data-erro]');
  const botaoEntrar = raiz.querySelector('button[type=submit]');
  ligar(raiz, {
    entrar: async (form, evento, valores) => {
      erro.hidden = true;
      if (!normalizar(valores.codigo)) {
        erro.textContent = 'Digite o código.';
        erro.hidden = false;
        entrada.focus();
        return;
      }
      botaoEntrar.disabled = true;
      let r;
      try {
        r = await tentar(valores.codigo);
      } finally {
        botaoEntrar.disabled = false;
      }
      if (r.ok) {
        aoLiberar();
        return;
      }
      erro.textContent = {
        errado: 'Código errado. Confira e tente de novo.',
        espere: `Muitas tentativas. Espere ${r.espera} segundos e tente de novo.`,
        indisponivel: 'Não foi possível conferir o código neste endereço.',
      }[r.motivo];
      erro.hidden = false;
      entrada.focus();
      entrada.select();
    },
  });
}
