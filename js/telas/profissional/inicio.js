// A página do profissional ('profissional'). Sem cadastro: o convite e "Fazer meu cadastro". Com cadastro: o cartão do
// perfil como o cliente vê, "Online agora" (fica guardado no cadastro), as próximas consultas, os pedidos de orçamento
// recebidos, os recebimentos em reais, "Editar cadastro" e "Meus trabalhos" com "Publicar um trabalho".

import * as dados from '../../dados.js';
import { html, botao, nota, secao, lista, aviso, acaoPrincipal, vazio } from '../../ui.js';
import { COLECOES, TEXTOS, perfilParaMostrar } from './regras.js';
import {
  bases, cadastroDaConta, podeMexer, recusado, garantirEstilo, lerRascunho, hoje,
} from './comum.js';
import { cartaoDoPerfil } from './perfil.js';
import { conferirConsultas, proximasParaResumo, linhaDaConsulta } from './consultas.js';
import { pedidosDoCadastro } from './pedidos.js';
import { dadosDosRecebimentos, cartoesDoSaldo } from './recebimentos.js';
import { trabalhosDoCadastro } from './trabalhos.js';
import { saldoDeRecebimentos } from '../../nucleo/recebimentos.js';

/** A linha embaixo de "Online agora", conforme o interruptor (antes dizia "Ligado" mesmo desligado). */
export function textoDoOnline(ligado) {
  return ligado
    ? 'Ligado: clientes podem chamar você para uma consulta na hora.'
    : 'Desligado: ninguém chama você agora. Ligue quando puder atender na hora.';
}

export async function renderInicio(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  ctx.observar([COLECOES.cadastro]);
  const cadastro = await cadastroDaConta(ctx.conta.id);
  if (!cadastro) {
    const comecado = Boolean(lerRascunho(ctx.conta.id));
    return html`<div class="pilha prof-inicio" data-prof-inicio data-sem-cadastro>
      ${vazio({
        icone: 'pessoa',
        titulo: TEXTOS.convite,
        texto: TEXTOS.semCusto,
        acoes: acaoPrincipal(botao({ rotulo: 'Fazer meu cadastro', href: '#profissional-cadastro', icone: 'avancar' })),
      })}
      ${comecado ? html`<p class="mudo pequeno" data-cadastro-comecado>Você tem um cadastro começado neste aparelho: ele continua de onde parou.</p>` : ''}
      <p class="mudo pequeno">Os seus dados de profissional ficam neste aparelho e no backup. O perfil não mostra telefone, e-mail, CPF nem chave Pix.</p>
    </div>`;
  }

  const base = await bases();
  ctx.observar([COLECOES.consultas, COLECOES.pedidos, COLECOES.recebimentos, COLECOES.saques, COLECOES.trabalhos]);
  const consultas = await conferirConsultas(cadastro.id, base);
  const [pedidos, receb, trabalhos] = await Promise.all([
    pedidosDoCadastro(cadastro.id),
    dadosDosRecebimentos(cadastro.id),
    trabalhosDoCadastro(cadastro.id),
  ]);
  const saldo = saldoDeRecebimentos(receb.recebimentos, receb.saques, hoje());
  const proximas = proximasParaResumo(consultas, base, 3);
  const novos = pedidos.filter((p) => p.situacao !== 'respondido').length;
  const fotos = [];
  for (const f of (cadastro.portfolio || []).slice(0, 3)) fotos.push(f && f.arquivo ? await dados.enderecoDoArquivo(f.arquivo) : null);
  const perfil = perfilParaMostrar(cadastro, base);
  const darConsulta = Number.isSafeInteger(cadastro.precoDaConsulta) && cadastro.precoDaConsulta > 0;

  ctx.acoes({
    online: async (el) => {
      const porta2 = podeMexer(ctx);
      if (!porta2.ok) {
        aviso(porta2.texto, { tipo: 'erro' });
        el.checked = !el.checked;
        return;
      }
      const ligado = el.checked === true;
      const linha = el.closest('[data-online]') && el.closest('[data-online]').querySelector('[data-online-texto]');
      if (linha) linha.textContent = textoDoOnline(ligado);
      await dados.alterar(COLECOES.cadastro, cadastro.id, { online: ligado });
      aviso(ligado ? 'Você está online: clientes podem chamar agora.' : 'Você saiu do online.', { tipo: 'ok' });
    },
  });

  return html`<div class="pilha prof-inicio" data-prof-inicio data-com-cadastro>
    ${secao('Onde e quando atendo', html`<div class="pilha-p" data-resumo-atendimento>
      <p class="mudo pequeno">Raio de cada serviço, agenda, dias ocupados e os pedidos de orçamento que chegam no seu WhatsApp.</p>
      ${botao({ rotulo: 'Onde e quando atendo', href: '#profissional-atendimento', icone: 'pino' })}
    </div>`)}
    ${secao('Seu perfil, como o cliente vê', html`<div class="pilha-p">
      ${cartaoDoPerfil(perfil, { fotos: fotos.filter(Boolean) })}
      ${botao({ rotulo: 'Editar cadastro', href: '#profissional-cadastro', tipo: 'secundario', icone: 'lapis' })}
    </div>`)}
    <section class="cartao prof-online" data-online>
      <label class="campo campo-marca prof-chave">
        <input type="checkbox" name="online" role="switch" data-mudou="online"${cadastro.online === true ? html` checked` : ''}${darConsulta ? '' : html` disabled`}>
        <span><strong>Online agora</strong><br><span class="mudo pequeno" data-online-texto>${textoDoOnline(cadastro.online === true)}</span></span>
      </label>
      ${darConsulta ? '' : html`<p class="mudo pequeno" data-sem-preco>Para ficar online, ponha o preço da consulta online no cadastro.</p>`}
    </section>
    ${secao('Próximas consultas', html`<div class="pilha-p" data-resumo-consultas>
      ${proximas.length ? lista(proximas.map(linhaDaConsulta)) : html`<p class="mudo pequeno">Nenhuma consulta marcada.</p>`}
      ${botao({ rotulo: 'Ver consultas', href: '#profissional-consultas', tipo: 'secundario', icone: 'calendario' })}
    </div>`)}
    ${secao('Pedidos de orçamento', html`<div class="pilha-p" data-resumo-pedidos>
      <p data-pedidos-novos>${pedidos.length ? (novos ? `${novos} sem resposta.` : 'Todos respondidos.') : 'Nenhum pedido ainda.'}</p>
      ${botao({ rotulo: 'Ver pedidos', href: '#profissional-pedidos', tipo: 'secundario', icone: 'documento' })}
    </div>`)}
    ${secao('Recebimentos', html`<div class="pilha-p" data-resumo-recebimentos>
      ${cartoesDoSaldo(saldo)}
      ${botao({ rotulo: 'Ver recebimentos', href: '#profissional-recebimentos', tipo: 'secundario', icone: 'moeda' })}
    </div>`)}
    ${secao('Meus trabalhos', html`<div class="pilha-p" data-resumo-trabalhos>
      <p>${trabalhos.length ? `${trabalhos.length} ${trabalhos.length === 1 ? 'trabalho publicado' : 'trabalhos publicados'} neste aparelho.` : 'Nenhum trabalho publicado ainda.'}</p>
      ${acaoPrincipal(botao({ rotulo: 'Publicar um trabalho', href: '#profissional-publicar', icone: 'camera' }))}
      ${trabalhos.length ? botao({ rotulo: 'Ver meus trabalhos', href: '#profissional-trabalhos', tipo: 'secundario', icone: 'grade' }) : ''}
    </div>`)}
    ${nota({ tipo: 'info', texto: 'Sem o servidor, os clientes ainda não chegam de verdade: consultas e pedidos desta parte são de exemplo, para você ver como funciona.' })}
  </div>`;
}
