// Entrada no app. Por enquanto o app pede só o nome (dados/instalacao.json sem conta inicial).
// A entrada pelo número do celular continua aqui, como simulação: o código aparece na tela.
// Faz parte da casca do app. O serviço por trás é js/servicos/auth.js.

import { html, botao, campo, logo, selo, nota, focar, celular as formatarCelular } from '../ui.js';
import * as auth from '../servicos/auth.js';
import { avisarEntrou } from '../perfil.js';
import { NOME, COMPLEMENTO } from '../marca.js';

const PERFIS = [
  { id: 'construir', rotulo: 'Vou construir', sub: 'Tenho uma obra para tocar', perfis: ['construir'] },
  { id: 'profissional', rotulo: 'Sou profissional', sub: 'Trabalho em obras de outras pessoas', perfis: ['profissional'] },
  { id: 'os-dois', rotulo: 'Os dois', sub: 'Tenho obra minha e trabalho em outras', perfis: ['construir', 'profissional'] },
];

const ERROS = {
  'numero-invalido': 'Digite o DDD e o número, só com números.',
  'codigo-errado': 'Código errado. Confira e tente de novo.',
  'codigo-vencido': 'O código venceu. Peça outro.',
  'numero-nao-confirmado': 'Confirme o número de novo.',
  'falta-nome': 'Digite o seu nome.',
  'falta-perfil': 'Escolha uma das opções.',
};

function topo(texto, simulacao = true) {
  return html`<div class="porta-marca">
    ${logo()}
    <h1>${NOME}</h1>
    <p class="porta-complemento">${COMPLEMENTO}</p>
    <div class="selos">${selo('teste')}${simulacao ? selo('simulacao') : ''}</div>
    <p class="mudo">${texto}</p>
  </div>`;
}

async function render(ctx) {
  if (ctx.conta) {
    ctx.ir(ctx.depoisDeEntrar());
    return;
  }
  const estado = { passo: 'nome', numero: '', codigo: '', erro: '', perfil: '', nome: '' };

  function desenhar() {
    if (estado.passo === 'nome') {
      ctx.mostrar(html`<div class="porta">
        ${topo('Para começar, diga como você se chama.')}
        <form class="pilha" data-acao="comecar" novalidate>
          ${campo({ rotulo: 'Seu nome', nome: 'nome', tipo: 'text', valor: estado.nome, completar: 'name', maximo: 80, erro: estado.erro })}
          ${botao({ rotulo: 'Começar', envia: true, largo: true })}
        </form>
        ${botao({ rotulo: 'Entrar com o número do celular', acao: 'pelo-numero', tipo: 'texto', largo: true })}
        ${botao({ rotulo: 'Já tenho um backup deste app', href: '#config', tipo: 'texto', largo: true })}
      </div>`);
    } else if (estado.passo === 'numero') {
      ctx.mostrar(html`<div class="porta">
        ${topo('Entre com o número do seu celular.')}
        <form class="pilha" data-acao="pedir" novalidate>
          ${campo({ rotulo: 'Celular com DDD', nome: 'celular', tipo: 'tel', modo: 'tel', valor: estado.numero, completar: 'tel-national', maximo: 20, erro: estado.erro })}
          ${botao({ rotulo: 'Receber código', envia: true, largo: true })}
        </form>
        ${nota({ tipo: 'info', texto: 'Nesta versão de teste nenhuma mensagem é enviada: o código aparece na tela.' })}
        ${botao({ rotulo: 'Entrar só com o nome', acao: 'so-o-nome', tipo: 'texto', largo: true })}
      </div>`);
    } else if (estado.passo === 'codigo') {
      ctx.mostrar(html`<div class="porta">
        ${topo(`Código para o número ${formatarCelular(estado.numero)}`)}
        <div class="pilha-p">
          <p class="rotulo centro">Seu código ${selo('simulacao')}</p>
          <p class="codigo-grande" data-codigo>${estado.codigo}</p>
        </div>
        <form class="pilha" data-acao="confirmar" novalidate>
          ${campo({ rotulo: 'Digite o código', nome: 'codigo', tipo: 'text', modo: 'numeric', completar: 'one-time-code', maximo: 6, erro: estado.erro })}
          ${botao({ rotulo: 'Confirmar', envia: true, largo: true })}
          ${botao({ rotulo: 'Trocar o número', acao: 'trocar', tipo: 'texto', largo: true })}
        </form>
      </div>`);
    } else {
      ctx.mostrar(html`<div class="porta">
        ${topo('Falta pouco. Conte quem é você.')}
        <form class="pilha" data-acao="criar" novalidate>
          ${campo({ rotulo: 'Seu nome', nome: 'nome', tipo: 'text', completar: 'name', maximo: 80 })}
          <div class="pilha-p">
            <p class="campo-rotulo" id="rotulo-perfil">O que você vai fazer no app?</p>
            <div class="opcoes" role="group" aria-labelledby="rotulo-perfil">
              ${PERFIS.map((p) => html`<button class="opcao" type="button" data-acao="perfil" data-id="${p.id}" aria-pressed="${estado.perfil === p.id ? 'true' : 'false'}"><span class="opcao-texto"><span>${p.rotulo}</span><small>${p.sub}</small></span></button>`)}
            </div>
          </div>
          ${estado.erro ? html`<p class="campo-erro" role="alert">${estado.erro}</p>` : ''}
          ${botao({ rotulo: 'Começar', envia: true, largo: true })}
        </form>
      </div>`);
    }
    const primeiro = ctx.raiz.querySelector('input');
    focar(primeiro);
  }

  ctx.acoes({
    comecar: async (form, evento, valores) => {
      const r = await auth.entrarSoComNome(valores.nome);
      if (!r.ok) {
        estado.nome = valores.nome;
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
        desenhar();
        return;
      }
      // O cadastro se completa com o uso (junção do MVP, etapa B): o nome digitado aqui vai para o perfil.
      avisarEntrou(r.conta, 'nome');
      ctx.ir(ctx.depoisDeEntrar());
    },
    'pelo-numero': () => {
      estado.passo = 'numero';
      estado.erro = '';
      desenhar();
    },
    'so-o-nome': () => {
      estado.passo = 'nome';
      estado.erro = '';
      desenhar();
    },
    pedir: async (form, evento, valores) => {
      const r = await auth.pedirCodigo(valores.celular);
      if (!r.ok) {
        estado.numero = valores.celular;
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
      } else {
        estado.numero = auth.limparCelular(valores.celular);
        estado.codigo = r.codigo || '';
        estado.erro = '';
        estado.passo = 'codigo';
      }
      desenhar();
    },
    trocar: () => {
      estado.passo = 'numero';
      estado.erro = '';
      desenhar();
    },
    confirmar: async (form, evento, valores) => {
      const r = await auth.confirmarCodigo(estado.numero, valores.codigo);
      if (!r.ok) {
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
        if (r.motivo === 'codigo-vencido') estado.passo = 'numero';
        desenhar();
        return;
      }
      if (r.conta) {
        avisarEntrou(r.conta, 'celular');
        ctx.ir(ctx.depoisDeEntrar());
        return;
      }
      estado.erro = '';
      estado.passo = 'perfil';
      desenhar();
    },
    perfil: (el) => {
      estado.perfil = el.dataset.id;
      for (const b of ctx.raiz.querySelectorAll('[data-acao=perfil]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
    },
    criar: async (form, evento, valores) => {
      const escolha = PERFIS.find((p) => p.id === estado.perfil);
      const r = await auth.criarConta({ celular: estado.numero, nome: valores.nome, perfis: escolha ? escolha.perfis : [] });
      if (!r.ok) {
        estado.erro = ERROS[r.motivo] || 'Não deu certo. Tente de novo.';
        const nome = valores.nome;
        desenhar();
        const entradaNome = ctx.raiz.querySelector('input[name=nome]');
        if (entradaNome) entradaNome.value = nome;
        return;
      }
      avisarEntrou(r.conta, 'celular');
      ctx.ir(ctx.depoisDeEntrar());
    },
  });

  desenhar();
}

export const rotas = [
  { padrao: /^entrar$/, titulo: 'Entrar', simulado: true, exemplo: false, publica: true, semCabecalho: true, render },
];
