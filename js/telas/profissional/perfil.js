// O cartão do perfil do profissional, como o cliente vê: sem telefone, e-mail, CPF, CNPJ e chave Pix (o perfil sai de
// perfilPublico, js/nucleo/profissionais.js). O registro aparece sempre com "registro informado, não conferido".
// Tudo o que veio da pessoa entra como texto (html`` escapa).

import { html, etiqueta, icone, tijolosComIcone } from '../../ui.js';

/**
 * @param {ReturnType<import('./regras.js').perfilParaMostrar>} p
 * @param {{fotos?: string[]}} [o] fotos: endereços (blob:) das fotos do portfólio para mostrar (até 3)
 * @returns {import('../../ui.js').Trecho}
 */
export function cartaoDoPerfil(p, o = {}) {
  const fotos = (o.fotos || []).filter((u) => typeof u === 'string' && u.startsWith('blob:')).slice(0, 3);
  return html`<section class="cartao prof-perfil" data-perfil>
    <header class="cartao-topo">
      <div class="cartao-titulos">
        <h3 data-perfil-nome>${p.nome || 'Sem nome'}</h3>
        ${p.profissoes.length ? html`<p class="mudo" data-perfil-profissoes>${p.profissoes.join(' · ')}</p>` : ''}
      </div>
      ${p.online ? html`<div class="selos">${etiqueta('online agora', 'ok')}</div>` : ''}
    </header>
    <div class="cartao-corpo pilha-p">
      ${(p.jeitos || []).length ? html`<p class="selos prof-perfil-jeitos" data-perfil-jeitos>${p.jeitos.map((j) => html`<span class="selo etiqueta etiqueta-neutro" data-jeito="${j}">${j}</span>`)}</p>` : ''}
      ${p.especialidade ? html`<p data-perfil-especialidade>${p.especialidade}</p>` : ''}
      ${p.registro ? html`<p class="pequeno prof-perfil-linha" data-perfil-registro>${icone('documento')}<span>${p.registro}</span></p>` : ''}
      ${p.lugar ? html`<p class="pequeno prof-perfil-linha" data-perfil-lugar>${icone('casa')}<span>${p.lugar}</span></p>` : ''}
      ${p.empresa ? html`<p class="pequeno prof-perfil-linha" data-perfil-empresa>${icone('loja')}<span>${p.empresa}${p.equipe ? ` · equipe: ${p.equipe.toLocaleLowerCase('pt-BR')}` : ''}</span></p>` : ''}
      ${p.cobrancas.length ? html`<ul class="prof-perfil-cobrancas" data-perfil-cobrancas>${p.cobrancas.map((t) => html`<li>${t}</li>`)}</ul>` : ''}
      ${p.consulta ? html`<p class="prof-perfil-linha" data-perfil-consulta>${icone('mensagem')}<span>Consulta online de ${p.consulta.duracaoMin || 30} minutos:</span> ${tijolosComIcone(p.consulta.tijolos)}</p>` : ''}
      ${fotos.length ? html`<div class="prof-perfil-fotos">${fotos.map((u, i) => html`<img src="${u}" alt="Foto ${i + 1} do trabalho" loading="lazy">`)}</div>` : ''}
    </div>
  </section>`;
}
