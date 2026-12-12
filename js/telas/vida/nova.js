// Obra nova (obra, reforma ou adaptação) na mesma casa (seção 5.10). Parte da casa ou da obra fechada.
// Usa o caminho de criação que já existe, com a casa já escolhida: a frase (lida por obras.lerFrase, conferida na
// tela de confirmação) ou o modo livre (serviços e medidas). A obra nasce por obras.criarObraNaCasa ou
// obras.criarObraLivreNaCasa: a mesma porta das ações com custo (Tijolos do app da ação "estimativa"), na mesma
// transação, e com o endereço, os locais e os dados de nota da casa.

import * as obras from '../../obras.js';
import * as bases from '../../bases.js';
import { servicosDoModoLivre } from '../../nucleo/estimador.js';
import { lerQuantidade, formatarQuantidade } from '../../nucleo/dinheiro.js';
import { ROTULOS, PADROES } from '../../nucleo/modelo.js';
import {
  html, cru, botao, campo, cartao, nota, linhaValor, aviso, vazio, tijolosComIcone,
  seloReferencia,
} from '../../ui.js';
import { formularioDaFrase } from '../obra.js';
import { notaDosTijolosSemConta } from '../obra/livre.js';
import {
  campoDoModelo, camposDosBlocos, duvidaDeMedida, blocosDeMedidas, caixaDeAvisos, caixaDoAvisoDoCusto, ligarMedidas,
  parametrosDoFormulario,
} from '../obra/medidas.js';

// O que a pessoa já escreveu, enquanto o app está aberto (por conta e por casa).
const rascunhos = new Map();

function rascunhoDe(contaId, casaId) {
  const chave = `${contaId}:${casaId}`;
  if (!rascunhos.has(chave)) rascunhos.set(chave, { frase: '', tipo: null, respostas: {}, modo: 'frase', linhas: [{ servico: '', medida: '', local: '' }], nome: '', padrao: 'medio' });
  return rascunhos.get(chave);
}

function esquecer(contaId, casaId) {
  rascunhos.delete(`${contaId}:${casaId}`);
}

/** O cartão do que a obra nova herda da casa. */
function cartaoDaCasa(alvo) {
  // Os mesmos locais e a mesma nota que a obra nova vai gravar (obras.casaParaNovaObra).
  const { casa, locais, notaEm } = alvo;
  const lugar = [casa.endereco, [casa.cidade, casa.uf].filter(Boolean).join('/')].filter(Boolean).join(' · ');
  return cartao({
    titulo: 'A obra nova nasce com os dados da casa',
    conteudo: html`<div class="pilha-p" data-herda-da-casa="${casa.id}">
      ${linhaValor('Endereço', lugar || 'não informado')}
      ${linhaValor('Locais da casa', locais.length ? String(locais.length) : 'nenhum')}
      ${locais.length ? html`<p class="mudo pequeno" data-locais-da-casa>${locais.slice(0, 12).map((l) => l.nome).join(', ')}${locais.length > 12 ? '…' : ''}</p>` : ''}
      ${linhaValor('Nota em nome de', notaEm && notaEm.nome ? [notaEm.nome, notaEm.documento].filter(Boolean).join(' · ') : 'não informado')}
      ${alvo.anterior ? html`<p class="mudo pequeno" data-obra-anterior="${alvo.anterior.id}">Obra anterior: ${alvo.anterior.nome || 'sem nome'}</p>` : ''}
    </div>`,
    rodape: botao({ rotulo: 'Ver a memória da casa', href: `#casa-${casa.id}`, tipo: 'texto', icone: 'chaveDaCasa' }),
  });
}

function cartaoDoCusto(ctx) {
  const custo = ctx.permissao('estimativa');
  // Modo servidor sem a conta da nuvem: o custo e o saldo deste aparelho não valem lá (só a linha de entrar).
  if (ctx.tijolosSemConta) {
    return html`${notaDosTijolosSemConta(ctx.tijolosSemConta)}
  ${nota({ tipo: 'info', texto: html`Estimativa não é projeto: tudo nasce "estimado" e dá para mudar depois. ${seloReferencia()}` })}`;
  }
  return html`${cartao({
    conteudo: html`${linhaValor('Montar a estimativa', custo.custo > 0 ? tijolosComIcone(custo.custo) : 'sem custo')}
      ${custo.usoDoPlano ? linhaValor('No seu plano', custo.usoDoPlano.texto) : ''}
      ${linhaValor('Seu saldo', tijolosComIcone(custo.saldo))}`,
  })}
  ${custo.ok ? '' : nota({ tipo: 'alerta', texto: html`${custo.texto} <a href="#tijolos-comprar">Comprar Tijolos do app</a>` })}
  ${nota({ tipo: 'info', texto: html`Estimativa não é projeto: tudo nasce "estimado" e dá para mudar depois. ${seloReferencia()}` })}`;
}

/**
 * @param {object} ctx
 * @param {string} casaId
 * @param {string} [origemId] a obra de onde a pessoa partiu (rota casa-<casa>-nova-obra-de-<obra>, do arquivo)
 */
export async function renderNovaObraNaCasa(ctx, casaId, origemId = null) {
  const alvo = await obras.casaParaNovaObra(casaId, ctx.conta, origemId);
  if (!alvo.ok) {
    ctx.mostrar(vazio({ icone: 'chaveDaCasa', titulo: 'Não dá para abrir obra nesta casa', texto: alvo.texto, acoes: botao({ rotulo: 'Voltar ao início', href: '#inicio', tipo: 'secundario' }) }));
    return;
  }
  const r = rascunhoDe(ctx.conta.id, casaId);
  const criada = (feito) => {
    esquecer(ctx.conta.id, casaId);
    aviso(`Obra criada na mesma casa com ${formatarQuantidade(feito.estimativa.itens.length)} itens estimados.`, { tipo: 'ok' });
    ctx.ir(`obra-${feito.obra.id}`);
  };

  if (r.modo === 'livre') {
    await renderLivre(ctx, alvo, r, criada);
    return;
  }

  if (!r.frase) {
    ctx.mostrar(html`<div class="pilha vida" data-nova-obra-na-casa="${casaId}">
      ${cartaoDaCasa(alvo)}
      <p class="mudo">Conte o que vai fazer na casa: uma reforma, uma ampliação, uma adaptação. O app lê a frase e mostra tudo para você conferir antes de criar a obra.</p>
      ${formularioDaFrase()}
      ${botao({ rotulo: 'Montar por serviços', acao: 'modo-livre', tipo: 'texto', icone: 'lista' })}
    </div>`);
    ctx.acoes({
      frase: (form, evento, valores) => {
        const frase = String(valores.frase || '').trim().slice(0, 300);
        if (!frase) {
          aviso('Escreva o que você vai fazer.');
          return;
        }
        r.frase = frase;
        r.tipo = null;
        r.respostas = {};
        ctx.atualizar();
      },
      'modo-livre': () => {
        r.modo = 'livre';
        ctx.atualizar();
      },
    });
    return;
  }

  const leitura = await obras.lerFrase(r.frase, r.tipo, r.respostas);
  const nosBlocos = camposDosBlocos(leitura.modelo);
  const opcoesDeTipo = [
    ...(leitura.tipo ? [] : [{ valor: '', rotulo: 'Escolha o tipo de obra' }]),
    ...leitura.modelos.map((m) => ({ valor: m.tipo, rotulo: m.nome })),
    { valor: 'livre', rotulo: 'Outro tipo (montar por serviços)' },
  ];
  ctx.mostrar(html`<div class="pilha vida" data-nova-obra-na-casa="${casaId}">
    ${cartaoDaCasa(alvo)}
    <section class="cartao frase-lida">
      <p class="rotulo">Você escreveu</p>
      <p class="frase-texto" data-frase>${r.frase}</p>
      ${botao({ rotulo: 'Trocar a frase', acao: 'trocar', tipo: 'texto' })}
    </section>
    ${leitura.tipo ? '' : nota({ tipo: 'alerta', titulo: 'O app não entendeu o tipo de obra.', texto: 'Escolha o tipo abaixo, troque a frase ou monte a obra escolhendo os serviços.' })}
    <form class="pilha" data-acao="criar-na-casa" data-confirmacao novalidate>
      <h2>${leitura.tipo ? 'Confira o que o app entendeu' : 'Escolha o tipo de obra'}</h2>
      <div class="campo">
        <label class="campo-rotulo" for="tipo-na-casa">Tipo de obra</label>
        <select class="entrada" id="tipo-na-casa" name="tipo" data-mudou="tipo">
          ${opcoesDeTipo.map((o) => html`<option value="${o.valor}"${o.valor === (leitura.tipo || '') ? cru(' selected') : ''}>${o.rotulo}</option>`)}
        </select>
      </div>
      ${leitura.modelo ? html`
        ${duvidaDeMedida(leitura)}
        ${blocosDeMedidas(leitura)}
        ${leitura.campos.filter((def) => !nosBlocos.has(def.campo)).map((def) => campoDoModelo(def, leitura))}
        ${caixaDeAvisos(leitura)}
        ${caixaDoAvisoDoCusto()}
        ${campo({ rotulo: 'Nome da obra', nome: 'nome', valor: leitura.lido.nomeSugerido || leitura.modelo.nome, maximo: 80 })}
        ${cartaoDoCusto(ctx)}
        ${botao({ rotulo: 'Criar obra nesta casa', envia: true, icone: 'certo', largo: true })}` : ''}
    </form>
  </div>`);

  const formulario = ctx.raiz.querySelector('form[data-confirmacao]');
  ctx.acoes({
    ...ligarMedidas(ctx, formulario, leitura),
    trocar: () => {
      r.frase = '';
      r.tipo = null;
      r.respostas = {};
      ctx.atualizar();
    },
    // "15 x 25 é o terreno ou a construção?": a resposta fica no rascunho e a tela lê de novo
    'terreno-ou-construcao': (el) => {
      const valor = el.dataset.valor;
      if (valor !== 'terreno' && valor !== 'construcao') return;
      r.respostas = { ...(r.respostas || {}), terrenoOuConstrucao: valor };
      ctx.atualizar();
    },
    tipo: (el) => {
      if (el.value === 'livre') r.modo = 'livre';
      else r.tipo = el.value || null;
      ctx.atualizar();
    },
    'criar-na-casa': async (form, evento, valores) => {
      const enviar = form.querySelector('button[type=submit]');
      if (enviar) enviar.disabled = true;
      const parametros = parametrosDoFormulario(valores, leitura.modelo);
      let feito;
      try {
        feito = await obras.criarObraNaCasa({ conta: ctx.conta, casa: casaId, origem: alvo.anterior?.id || null, frase: r.frase, nome: valores.nome, parametros });
      } finally {
        if (enviar && (!feito || !feito.ok)) enviar.disabled = false;
      }
      if (!feito.ok) {
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        const corrigir = (feito.campos || feito.faltou || [])[0];
        const entrada = corrigir ? form.querySelector(`[name="p-${corrigir}"]`) : null;
        if (entrada) entrada.focus();
        return;
      }
      criada(feito);
    },
  });
}

async function renderLivre(ctx, alvo, r, criada) {
  const composicoes = await bases.composicoes();
  const servicos = servicosDoModoLivre(composicoes);
  const porCodigo = new Map(servicos.map((s) => [s.codigo, s]));
  const locais = alvo.locais || [];
  const ler = (form) => {
    const v = Object.fromEntries(new FormData(form).entries());
    r.linhas = r.linhas.map((_, i) => ({ servico: String(v[`servico-${i}`] ?? ''), medida: String(v[`medida-${i}`] ?? '').slice(0, 12), local: String(v[`local-${i}`] ?? '').slice(0, 60) }));
    r.nome = String(v.nome ?? '').slice(0, 80);
    r.padrao = PADROES.includes(v.padrao) ? v.padrao : 'medio';
  };
  const linha = (l, i) => {
    const s = porCodigo.get(l.servico);
    return html`<fieldset class="cartao pilha-p" data-linha="${i}">
      <legend class="forte">Serviço ${i + 1}</legend>
      <div class="campo">
        <label class="campo-rotulo" for="na-casa-servico-${i}">Serviço</label>
        <select class="entrada" id="na-casa-servico-${i}" name="servico-${i}" data-mudou="servico">
          <option value="">Escolha o serviço</option>
          ${servicos.map((x) => html`<option value="${x.codigo}"${x.codigo === l.servico ? cru(' selected') : ''}>${x.nome} (${x.unidade})</option>`)}
        </select>
      </div>
      ${campo({ rotulo: s ? `Medida (${s.unidade})` : 'Medida', nome: `medida-${i}`, valor: l.medida, modo: 'decimal', maximo: 12 })}
      ${campo({ rotulo: 'Onde', nome: `local-${i}`, tipo: 'select', valor: l.local, opcoes: [{ valor: '', rotulo: 'Toda a obra' }, ...locais.map((x) => ({ valor: x.nome, rotulo: x.nome }))] })}
      ${r.linhas.length > 1 ? botao({ rotulo: 'Tirar este serviço', acao: 'tirar-servico', tipo: 'texto', icone: 'fechar', dados: { i } }) : ''}
    </fieldset>`;
  };
  ctx.mostrar(html`<div class="pilha vida" data-nova-obra-na-casa="${alvo.casa.id}" data-modo-livre-na-casa>
    ${cartaoDaCasa(alvo)}
    <p class="mudo">Escolha os serviços e informe a medida de cada um. O local pode ser um dos locais da casa.</p>
    <form class="pilha" data-acao="criar-livre-na-casa" novalidate>
      ${r.linhas.map(linha)}
      ${r.linhas.length < obras.MAXIMO_DE_SERVICOS ? botao({ rotulo: 'Adicionar outro serviço', acao: 'mais-servico', tipo: 'secundario', icone: 'mais', largo: true }) : ''}
      ${campo({ rotulo: 'Nome da obra', nome: 'nome', valor: r.nome, exemplo: 'Reforma', maximo: 80 })}
      ${campo({ rotulo: 'Padrão de acabamento', nome: 'padrao', tipo: 'select', valor: r.padrao, opcoes: PADROES.map((p) => ({ valor: p, rotulo: ROTULOS.padrao?.[p] || p })) })}
      ${cartaoDoCusto(ctx)}
      ${botao({ rotulo: 'Criar obra nesta casa', envia: true, icone: 'certo', largo: true })}
    </form>
    ${botao({ rotulo: 'Voltar para a frase', acao: 'modo-frase', tipo: 'texto', icone: 'voltar' })}
  </div>`);
  const form = () => ctx.raiz.querySelector('form[data-acao="criar-livre-na-casa"]');
  ctx.acoes({
    servico: () => { ler(form()); ctx.atualizar(); },
    'mais-servico': () => {
      ler(form());
      if (r.linhas.length < obras.MAXIMO_DE_SERVICOS) r.linhas.push({ servico: '', medida: '', local: '' });
      ctx.atualizar();
    },
    'tirar-servico': (el) => {
      ler(form());
      const i = Number(el.dataset.i);
      if (r.linhas.length > 1 && Number.isInteger(i)) r.linhas.splice(i, 1);
      ctx.atualizar();
    },
    'modo-frase': () => { r.modo = 'frase'; ctx.atualizar(); },
    'criar-livre-na-casa': async (f) => {
      ler(f);
      const escolhidas = r.linhas.filter((l) => l.servico);
      if (!escolhidas.length) {
        aviso('Escolha pelo menos um serviço.', { tipo: 'erro' });
        return;
      }
      const ruim = escolhidas.find((l) => !(lerQuantidade(l.medida) > 0));
      if (ruim) {
        aviso(`Informe a medida de "${porCodigo.get(ruim.servico)?.nome || 'serviço'}" só com números. Exemplo: 12,5`, { tipo: 'erro' });
        return;
      }
      const enviar = f.querySelector('button[type=submit]');
      if (enviar) enviar.disabled = true;
      let feito;
      try {
        feito = await obras.criarObraLivreNaCasa({
          conta: ctx.conta, casa: alvo.casa.id, origem: alvo.anterior?.id || null, frase: r.frase, nome: r.nome, padrao: r.padrao,
          linhas: escolhidas.map((l) => ({ servico: l.servico, medida: lerQuantidade(l.medida), local: l.local })),
        });
      } finally {
        if (enviar && (!feito || !feito.ok)) enviar.disabled = false;
      }
      if (!feito.ok) {
        if (!feito.avisado) aviso(feito.texto, { tipo: 'erro' });
        return;
      }
      criada(feito);
    },
  });
}

