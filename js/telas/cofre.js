// Cofre (área trancada): telas. Só para quem pode "Abrir o cofre" (titular; consultor, se o titular liberou).
// Em "ver como" de quem não pode, nada do cofre aparece, nem a entrada no "Mais".
// A busca e a cifra ficam em js/cofre.js; as regras puras em js/nucleo/cofre.js.
//
// Rotas:
//   obra-<id>-cofre             senha (uma vez por aparelho) ou o resumo: orçamento do projeto desta obra,
//                               previsto × realizado do mês, dados de compra, arquivos para baixar e "trancar de novo"
//   obra-<id>-cofre-orcamento   orçamento do projeto do empreendimento: total, frentes de serviço, grupos de serviço,
//                               desembolso mês a mês e riscos
//   obra-<id>-cofre-linhas      linhas de serviço, com busca e filtro por frente
//   obra-<id>-cofre-compra      dados de compra da casa
// Os valores do cofre são do projeto: não levam o selo de exemplo. Todo texto do cofre é texto de fora (escapado).

import {
  html, cru, botao, botaoIcone, cartao, lista, campo, nota, secao, linhaValor, vazio, dinheiro, quantidade, tamanho,
  mes as nomeDoMes, aviso, confirmar, etiqueta,
} from '../ui.js';
import * as dados from '../dados.js';
import * as tempo from '../tempo.js';
import { atualizar } from '../app.js';
import * as cofre from '../cofre.js';
import { frentesDaObra, filtrarLinhas, previstoRealizadoDoMes, arquivosDaObra } from '../nucleo/cofre.js';
import { somarMeses, ehMes } from '../nucleo/datas.js';
import { normalizar } from '../nucleo/modelo.js';

const POR_PAGINA = 50;
const ORIGENS = Object.freeze({ medido: 'medido no projeto', estimado: 'estimado', outro: 'outra origem' });

// Estado de cada obra nesta abertura do app (nunca a senha): o recado da última tentativa, o mês do
// previsto × realizado e a busca das linhas.
const estados = new Map();
function estadoDe(obraId) {
  if (!estados.has(obraId)) estados.set(obraId, { erro: '', mes: '', busca: '', frente: '', mostrar: POR_PAGINA });
  return estados.get(obraId);
}

// ───────────────────────── entrada no "Mais" ─────────────────────────

// Casas com o cofre aberto neste aparelho (lido do banco por trás; o menu precisa da resposta na hora).
const abertasNoAparelho = new Set();

/**
 * A obra tem a entrada "Cofre"? Só obra do pacote e só para quem pode abrir o cofre; e só com cofre publicado, ou
 * com o cofre ainda aberto neste aparelho (o publicado saiu ou ficou vazio depois de aberto): a entrada fica para a
 * pessoa poder "Trancar de novo" (achado da conferência do Marco 1).
 */
function temEntrada(ctx) {
  if (!ctx.obra || ctx.obra.pacote !== true || !ctx.pode('abrirCofre')) return false;
  const rota = ctx.rota;
  const redesenhar = () => {
    if (typeof location !== 'undefined' && location.hash === `#${rota}`) atualizar();
  };
  if (!cofre.conferidoAgora()) {
    // Confere o cofre publicado por trás (uma vez por abertura); mudou, o "Mais" se redesenha.
    const antes = cofre.publicadoTemItens();
    cofre.conferirPublicado()
      .then((agora) => { if (agora !== antes) redesenhar(); })
      .catch(() => {});
  }
  const casa = ctx.obra.casa;
  if (!cofre.publicadoTemItens() && dados.idValido(casa)) {
    const antes = abertasNoAparelho.has(casa);
    cofre.cofreAberto(casa)
      .then((registro) => {
        if (Boolean(registro) === antes) return;
        if (registro) abertasNoAparelho.add(casa);
        else abertasNoAparelho.delete(casa);
        redesenhar();
      })
      .catch(() => {});
  }
  return cofre.publicadoTemItens() || abertasNoAparelho.has(casa);
}

// ───────────────────────── comum ─────────────────────────

/** Guarda das telas do cofre: obra do pacote e permissão. Devolve a tela de recado, ou a casa. */
async function conferirAcesso(ctx) {
  if (!ctx.pode('abrirCofre')) {
    return { tela: vazio({ icone: 'cadeado', titulo: 'Área trancada', texto: 'Só quem pode abrir o cofre usa esta área.', acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${ctx.obraId}`, tipo: 'secundario' }) }) };
  }
  if (!ctx.obra || ctx.obra.pacote !== true || !dados.idValido(ctx.obra.casa)) {
    return { tela: vazio({ icone: 'cadeado', titulo: 'Sem cofre nesta obra', texto: 'O cofre é do empreendimento que veio com o conteúdo do app.', acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${ctx.obraId}`, tipo: 'secundario' }) }) };
  }
  const casa = ctx.obra.casa;
  const registro = await cofre.cofreAberto(casa);
  return { casa, registro };
}

function nomesDasObras(obras) {
  return new Map(obras.map((o) => [o.id, o.nome || 'Obra sem nome']));
}

function juntarNomes(nomes) {
  if (nomes.length <= 1) return nomes.join('');
  return `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

function voltarAoCofre(ctx) {
  return botao({ rotulo: 'Voltar ao cofre', href: `#obra-${ctx.obraId}-cofre`, tipo: 'texto', icone: 'voltar' });
}

/** Telas internas: com o cofre trancado, mandam para a senha. */
function pedeSenha(ctx) {
  return vazio({ icone: 'cadeado', titulo: 'O cofre está trancado', texto: 'Abra o cofre com a senha para ver isto.', acoes: botao({ rotulo: 'Abrir o cofre', href: `#obra-${ctx.obraId}-cofre`, icone: 'cadeado' }) });
}

function valoresDaFrente(f) {
  return `Material ${dinheiro(f.material)} · Mão de obra ${dinheiro(f.maoDeObra)}`;
}

// ───────────────────────── senha ─────────────────────────

async function renderTrancado(ctx) {
  const estado = estadoDe(ctx.obraId);
  ctx.observar(['cofre']);
  const temCofre = await cofre.conferirPublicado();
  const semRede = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (!temCofre) {
    return vazio({
      icone: semRede ? 'semSinal' : 'cadeado',
      titulo: semRede ? 'Sem internet agora' : 'Não há cofre publicado',
      texto: semRede ? 'Para abrir o cofre, conecte e tente de novo.' : 'Quando o cofre do empreendimento for publicado, ele aparece aqui.',
      acoes: botao({ rotulo: 'Voltar para a obra', href: `#obra-${ctx.obraId}`, tipo: 'secundario' }),
    });
  }
  const espera = cofre.esperaAgora();
  if (espera > 0) {
    const relogio = setTimeout(() => ctx.atualizar(), espera * 1000 + 200);
    ctx.aoSair(() => clearTimeout(relogio));
  }

  ctx.acoes({
    abrir: async (form) => {
      const entrada = form.elements.senha;
      const senha = entrada ? entrada.value : '';
      // A senha sai do campo na hora: não fica na tela nem volta para o HTML.
      if (entrada) entrada.value = '';
      const r = await cofre.abrir(senha, { obraId: ctx.obraId });
      if (r.ok) {
        estado.erro = '';
        aviso(r.situacao === 'ja-aberto' ? 'O cofre já estava aberto neste aparelho.' : 'Cofre aberto neste aparelho.', { tipo: 'ok' });
      } else {
        estado.erro = r.motivo === 'espere' && r.espera ? `Muitas tentativas. Espere ${r.espera} segundos e tente de novo.` : r.texto;
      }
      ctx.atualizar();
    },
  });

  return html`<div class="cofre pilha">
    ${cartao({
      titulo: 'Área trancada',
      sub: 'Orçamento do projeto, dados de compra e arquivos de projeto do empreendimento.',
      conteudo: html`<form data-acao="abrir" class="pilha cofre-senha" novalidate autocomplete="off">
        <p>Digite a senha do cofre uma vez. Depois disso, este aparelho não pede de novo.</p>
        ${semRede ? nota({ tipo: 'alerta', texto: 'Sem internet agora. Para abrir o cofre, conecte e tente de novo.' }) : ''}
        ${espera > 0 && !estado.erro ? nota({ tipo: 'alerta', texto: `Muitas tentativas. Espere ${espera} segundos e tente de novo.` }) : ''}
        ${campo({ rotulo: 'Senha do cofre', nome: 'senha', tipo: 'password', erro: estado.erro, completar: 'off', maximo: 200 })}
        ${botao({ rotulo: 'Abrir o cofre', envia: true, largo: true, icone: 'cadeado', desligado: espera > 0 })}
        <p class="mudo cofre-miudo">A senha não fica guardada e não sai do aparelho.</p>
      </form>`,
    })}
  </div>`;
}

// ───────────────────────── resumo (cofre aberto) ─────────────────────────

function cartaoDoOrcamento(ctx, orcamento, nomes) {
  const frentes = frentesDaObra(orcamento, ctx.obraId);
  const itens = frentes.map((f) => {
    const outras = f.outras.map((id) => nomes.get(id) || 'outra obra');
    return {
      titulo: f.nome,
      sub: html`${valoresDaFrente(f)}${outras.length ? html`<span class="cofre-dividida">dividida com ${juntarNomes(outras)}</span>` : ''}`,
      lado: dinheiro(f.total),
      dados: { frente: f.nome },
    };
  });
  return cartao({
    titulo: 'Orçamento do projeto',
    sub: 'Do empreendimento, só leitura. Não muda o orçamento nem o custo desta obra.',
    conteudo: html`<div class="pilha" data-cofre="orcamento">
      ${linhaValor('Total do empreendimento', dinheiro(orcamento.total))}
      <h4 class="cofre-subtitulo">Frentes de serviço desta obra</h4>
      ${itens.length ? lista(itens) : nota({ texto: 'Nenhuma frente de serviço do orçamento tem o nome de uma etapa do cronograma desta obra.' })}
    </div>`,
    rodape: html`${botao({ rotulo: 'Orçamento completo', href: `#obra-${ctx.obraId}-cofre-orcamento`, tipo: 'secundario', icone: 'grafico' })}
      ${botao({ rotulo: 'Linhas de serviço', href: `#obra-${ctx.obraId}-cofre-linhas`, tipo: 'secundario', icone: 'lista' })}`,
  });
}

async function cartaoDoPrevisto(ctx, orcamento, obras) {
  const estado = estadoDe(ctx.obraId);
  if (!ehMes(estado.mes)) estado.mes = tempo.mesLocal();
  const veValores = ctx.pode('verPrecos');
  let comparacao;
  if (veValores) {
    const ids = new Set(obras.map((o) => o.id));
    const daCasa = { onde: (d) => ids.has(d.obra) };
    const [compras, pagamentos, vales] = await Promise.all([dados.listar('compras', daCasa), dados.listar('pagamentos', daCasa), dados.listar('vales', daCasa)]);
    comparacao = previstoRealizadoDoMes(orcamento, compras, pagamentos, estado.mes, { vales });
  } else {
    comparacao = previstoRealizadoDoMes(orcamento, [], [], estado.mes);
  }
  const { previsto, realizado, diferenca } = comparacao;
  ctx.acoes({
    'mes-anterior': () => { estado.mes = somarMeses(estado.mes, -1); ctx.atualizar(); },
    'mes-seguinte': () => { estado.mes = somarMeses(estado.mes, 1); ctx.atualizar(); },
  });
  let resultado = '';
  if (veValores && previsto) {
    resultado = diferenca > 0
      ? html`<p class="cofre-diferenca" data-tom="acima">${dinheiro(diferenca)} acima do previsto</p>`
      : html`<p class="cofre-diferenca" data-tom="abaixo">${diferenca === 0 ? 'Igual ao previsto' : `${dinheiro(-diferenca)} abaixo do previsto`}</p>`;
  }
  return cartao({
    titulo: 'Previsto × realizado do mês',
    sub: 'Desembolso previsto do empreendimento e o que as obras da casa gastaram no mês.',
    conteudo: html`<div class="pilha" data-cofre="previsto">
      <div class="cofre-mes">
        ${botaoIcone({ rotulo: 'Mês anterior', icone: 'voltar', acao: 'mes-anterior' })}
        <strong class="cofre-mes-nome" data-mes="${estado.mes}">${nomeDoMes(estado.mes)}</strong>
        ${botaoIcone({ rotulo: 'Mês seguinte', icone: 'avancar', acao: 'mes-seguinte' })}
      </div>
      ${previsto ? linhaValor('Previsto no mês', dinheiro(previsto.valor)) : nota({ texto: 'O orçamento do projeto não tem desembolso previsto para este mês.' })}
      ${previsto ? linhaValor('Previsto acumulado', dinheiro(previsto.acumulado)) : ''}
      ${veValores
        ? html`${linhaValor('Realizado no mês', dinheiro(realizado.total))}
          <p class="mudo cofre-miudo">Material ${dinheiro(realizado.material)} · Serviço ${dinheiro(realizado.servico)} · Equipe ${dinheiro(realizado.folha)}</p>
          ${linhaValor('Realizado acumulado', dinheiro(realizado.acumulado))}
          ${resultado}`
        : nota({ texto: 'O realizado aparece para quem pode ver preços e custos.' })}
    </div>`,
  });
}

function blocoDeTexto(titulo, linhas) {
  const lidas = (linhas || []).filter(Boolean);
  if (!titulo && !lidas.length) return '';
  return html`<div class="cofre-bloco">${titulo ? html`<p class="cofre-bloco-titulo">${titulo}</p>` : ''}${lidas.map((l) => html`<p>${l}</p>`)}</div>`;
}

function cartaoDaCompra(ctx, compras, fornecedores) {
  if (!compras) return '';
  return cartao({
    titulo: 'Dados de compra',
    sub: 'Já estão na casa: saem na mensagem e no PDF de cotação.',
    conteudo: html`<div class="pilha" data-cofre="compra">
      ${compras.comprador && compras.comprador.nome ? linhaValor('Comprador', compras.comprador.nome) : ''}
      ${compras.faturamento && compras.faturamento.titulo ? linhaValor('Nota em nome de', compras.faturamento.titulo) : ''}
      ${compras.entrega && compras.entrega.titulo ? linhaValor('Entrega', compras.entrega.titulo) : ''}
      ${linhaValor('Lojas do cofre na lista', String(fornecedores.length))}
    </div>`,
    rodape: html`${botao({ rotulo: 'Ver os dados de compra', href: `#obra-${ctx.obraId}-cofre-compra`, tipo: 'secundario', icone: 'documento' })}
      ${botao({ rotulo: 'Ver as lojas', href: `#obra-${ctx.obraId}-lojas`, tipo: 'secundario', icone: 'loja' })}`,
  });
}

function itensDeArquivo(arquivos) {
  return arquivos.map((a) => ({
    titulo: a.titulo,
    sub: [a.grupo, tamanho(a.tamanho)].filter(Boolean).join(' · '),
    icone: 'documento',
    lado: botao({ rotulo: 'Baixar', acao: 'baixar', dados: { id: a.id }, tipo: 'secundario', icone: 'baixar' }),
  }));
}

function cartaoDosArquivos(ctx, registro, obras) {
  const todos = Array.isArray(registro.arquivos) ? registro.arquivos : [];
  if (!todos.length) return '';
  const { daObra, gerais } = arquivosDaObra(todos, ctx.obra);
  const outras = [];
  for (const obra of obras) {
    if (obra.id === ctx.obraId || !obra.codigo) continue;
    const deles = todos.filter((a) => a.obra === obra.codigo);
    if (deles.length) outras.push({ obra, deles });
  }
  const semChave = !registro.chaveArquivos;
  ctx.acoes({
    baixar: async (el) => {
      const r = await cofre.baixar({ obraId: ctx.obraId, arquivoId: el.dataset.id });
      if (!r.ok) aviso(r.texto, { tipo: 'erro' });
      else if (r.como === 'baixado') aviso('Arquivo baixado.', { tipo: 'ok' });
    },
  });
  return cartao({
    titulo: 'Arquivos de projeto para baixar',
    sub: 'O arquivo é aberto no aparelho na hora de baixar e não fica guardado no app.',
    conteudo: html`<div class="pilha cofre-arquivos" data-cofre="arquivos">
      ${semChave ? nota({ tipo: 'alerta', texto: 'A chave dos arquivos não está neste aparelho. Para baixar, tranque e abra o cofre de novo.' }) : ''}
      ${daObra.length ? html`<h4 class="cofre-subtitulo">Desta obra</h4>${lista(itensDeArquivo(daObra))}` : ''}
      ${gerais.length ? html`<h4 class="cofre-subtitulo">Do empreendimento</h4>${lista(itensDeArquivo(gerais))}` : ''}
      ${outras.map(({ obra, deles }) => html`<h4 class="cofre-subtitulo">${obra.nome || 'Outra obra'}</h4>${lista(itensDeArquivo(deles))}`)}
    </div>`,
  });
}

async function renderAberto(ctx, casa, registro) {
  ctx.observar(['cofre', 'orcamentoProjeto', 'casas']);
  const [orcamento, casaDoc, obras, fornecedores] = await Promise.all([
    cofre.orcamentoDoProjeto(casa),
    dados.ler('casas', casa),
    dados.listar('obras', { onde: { casa } }),
    dados.listar('fornecedores', { onde: (f) => f.doCofre === true && f.casa === casa }),
  ]);
  const nomes = nomesDasObras(obras);
  ctx.acoes({
    trancar: async () => {
      const sim = await confirmar({
        titulo: 'Trancar o cofre de novo?',
        texto: 'O orçamento do projeto e a chave dos arquivos saem deste aparelho. Para ver de novo, vai precisar da senha. Os dados de compra e as lojas que já entraram ficam.',
        sim: 'Trancar',
        nao: 'Voltar',
        perigo: true,
      });
      if (!sim) return;
      const r = await cofre.trancar({ obraId: ctx.obraId });
      if (!r.ok) {
        aviso(r.texto, { tipo: 'erro' });
        return;
      }
      estadoDe(ctx.obraId).erro = '';
      abertasNoAparelho.delete(casa);
      aviso('Cofre trancado neste aparelho.', { tipo: 'ok' });
      ctx.atualizar();
    },
  });
  abertasNoAparelho.add(casa);
  // O cofre publicado saiu ou ficou vazio depois de aberto: o que veio dele continua aqui até trancar de novo.
  const semPublicado = cofre.conferidoAgora() && !cofre.publicadoTemItens();
  return html`<div class="cofre pilha" data-cofre-aberto>
    <p class="mudo">Aberto neste aparelho. ${etiqueta('valores do projeto')}</p>
    ${semPublicado ? html`<div data-cofre-sem-publicado>${nota({ tipo: 'alerta', titulo: 'O cofre publicado mudou.', texto: 'O site não traz mais este cofre. O que veio dele continua só neste aparelho: tranque de novo para tirar.' })}</div>` : ''}
    ${orcamento ? cartaoDoOrcamento(ctx, orcamento, nomes) : ''}
    ${orcamento ? await cartaoDoPrevisto(ctx, orcamento, obras) : ''}
    ${cartaoDaCompra(ctx, casaDoc && casaDoc.compras, fornecedores)}
    ${cartaoDosArquivos(ctx, registro, obras)}
    ${secao('Trancar de novo', html`<div class="pilha">
      <p class="mudo">Tira deste aparelho o orçamento do projeto e a chave dos arquivos. Os dados de compra e as lojas ficam.</p>
      ${botao({ rotulo: 'Trancar de novo', acao: 'trancar', tipo: 'perigo', icone: 'cadeado', largo: true })}
    </div>`)}
  </div>`;
}

async function renderCofre(ctx) {
  const acesso = await conferirAcesso(ctx);
  if (acesso.tela) return acesso.tela;
  return acesso.registro ? renderAberto(ctx, acesso.casa, acesso.registro) : renderTrancado(ctx);
}

// ───────────────────────── orçamento completo ─────────────────────────

function listaDeRiscos(orcamento) {
  const cabecalho = Array.isArray(orcamento.cabecalhoDosRiscos) ? orcamento.cabecalhoDosRiscos : [];
  return html`<ul class="cofre-riscos">${(orcamento.riscos || []).map((r) => html`<li class="cofre-risco">
    <p>${r.texto}</p>
    ${(r.colunas || []).some((v) => v !== null && v !== '') ? html`<dl class="cofre-valores">${(r.colunas || []).map((v, i) => (v === null || v === '' ? '' : html`<div><dt>${cabecalho[i + 1] || `Coluna ${i + 2}`}</dt><dd>${typeof v === 'number' ? dinheiro(v) : v}</dd></div>`))}</dl>` : ''}
  </li>`)}</ul>`;
}

async function renderOrcamento(ctx) {
  const acesso = await conferirAcesso(ctx);
  if (acesso.tela) return acesso.tela;
  if (!acesso.registro) return pedeSenha(ctx);
  ctx.observar(['cofre', 'orcamentoProjeto']);
  const [orcamento, obras] = await Promise.all([cofre.orcamentoDoProjeto(acesso.casa), dados.listar('obras', { onde: { casa: acesso.casa } })]);
  if (!orcamento) return html`${voltarAoCofre(ctx)}${nota({ texto: 'O cofre deste empreendimento não trouxe o orçamento do projeto.' })}`;
  const nomes = nomesDasObras(obras);
  const frentes = (orcamento.frentes || []).map((f) => {
    const ligadas = (f.obras || []).map((id) => nomes.get(id)).filter(Boolean);
    return {
      titulo: f.nome,
      sub: html`${valoresDaFrente(f)}<span class="cofre-dividida">${ligadas.length ? (ligadas.length > 1 ? `dividida entre ${juntarNomes(ligadas)}` : ligadas[0]) : 'só no empreendimento'}</span>`,
      lado: dinheiro(f.total),
    };
  });
  const grupos = (orcamento.pacotes || []).map((p) => ({ titulo: p.nome, lado: dinheiro(p.total) }));
  const desembolso = (orcamento.desembolso || []).map((d) => ({
    titulo: nomeDoMes(d.mes),
    sub: `Material ${dinheiro(d.material)} · Mão de obra ${dinheiro(d.maoDeObra)} · Acumulado ${dinheiro(d.acumulado)}`,
    lado: dinheiro(d.valor),
  }));
  return html`<div class="cofre pilha" data-cofre="orcamento-completo">
    ${voltarAoCofre(ctx)}
    ${cartao({ titulo: 'Orçamento do projeto', sub: 'Empreendimento inteiro, só leitura.', conteudo: linhaValor('Total do empreendimento', dinheiro(orcamento.total)) })}
    ${frentes.length ? secao('Por frente de serviço', lista(frentes)) : ''}
    ${grupos.length ? secao('Por grupo de serviço', lista(grupos)) : ''}
    ${desembolso.length ? secao('Desembolso previsto, mês a mês', lista(desembolso)) : ''}
    ${(orcamento.riscos || []).length ? secao('Riscos', listaDeRiscos(orcamento)) : ''}
    ${botao({ rotulo: 'Linhas de serviço', href: `#obra-${ctx.obraId}-cofre-linhas`, tipo: 'secundario', icone: 'lista', largo: true })}
  </div>`;
}

// ───────────────────────── linhas de serviço ─────────────────────────

function cartaoDaLinha(l) {
  return html`<li class="cofre-linha">
    <p class="cofre-linha-servico">${l.servico}</p>
    <p class="mudo cofre-miudo">${[l.frente, l.pacote, l.etapa].filter(Boolean).join(' · ')} · ${ORIGENS[l.origem] || ORIGENS.outro}</p>
    <dl class="cofre-valores">
      <div><dt>Quantidade</dt><dd>${quantidade(l.quantidade, l.unidade)}</dd></div>
      <div><dt>Material (unid.)</dt><dd>${dinheiro(l.precoMaterial)}</dd></div>
      <div><dt>Mão de obra (unid.)</dt><dd>${dinheiro(l.precoMaoDeObra)}</dd></div>
      <div><dt>Total de material</dt><dd>${dinheiro(l.totalMaterial)}</dd></div>
      <div><dt>Total de mão de obra</dt><dd>${dinheiro(l.totalMaoDeObra)}</dd></div>
    </dl>
  </li>`;
}

async function renderLinhas(ctx) {
  const acesso = await conferirAcesso(ctx);
  if (acesso.tela) return acesso.tela;
  if (!acesso.registro) return pedeSenha(ctx);
  ctx.observar(['cofre', 'orcamentoLinhas']);
  const estado = estadoDe(ctx.obraId);
  const linhas = await cofre.linhasDoOrcamento(acesso.casa);
  const frentes = [...new Map(linhas.map((l) => [normalizar(l.frente), l.frente])).values()].filter(Boolean);
  if (estado.frente && !frentes.some((f) => normalizar(f) === normalizar(estado.frente))) estado.frente = '';
  const achadas = filtrarLinhas(linhas, { busca: estado.busca, frente: estado.frente });
  const mostradas = achadas.slice(0, estado.mostrar);
  ctx.acoes({
    buscar: (form, evento, valores) => {
      estado.busca = String(valores.busca || '').slice(0, 80);
      estado.frente = String(valores.frente || '');
      estado.mostrar = POR_PAGINA;
      ctx.atualizar();
    },
    'trocar-frente': (el) => {
      estado.frente = el.value;
      // O texto da busca que ainda não foi enviado vale junto.
      if (el.form && el.form.elements.busca) estado.busca = String(el.form.elements.busca.value || '').trim().slice(0, 80);
      estado.mostrar = POR_PAGINA;
      ctx.atualizar();
    },
    'mostrar-mais': () => {
      estado.mostrar += POR_PAGINA;
      ctx.atualizar();
    },
  });
  const opcoes = [{ valor: '', rotulo: 'Todas as frentes' }, ...frentes.map((f) => ({ valor: f, rotulo: f }))];
  // O filtro por frente vale assim que muda (data-mudou); o HTML vem de campo(), com o texto de fora já escapado.
  const filtro = cru(campo({ rotulo: 'Frente de serviço', nome: 'frente', tipo: 'select', valor: estado.frente, opcoes }).toString()
    .replace('<select class="entrada"', '<select class="entrada" data-mudou="trocar-frente"'));
  return html`<div class="cofre pilha" data-cofre="linhas">
    ${voltarAoCofre(ctx)}
    <form data-acao="buscar" class="pilha cofre-busca" role="search" novalidate>
      ${campo({ rotulo: 'Buscar serviço', nome: 'busca', tipo: 'search', valor: estado.busca, exemplo: 'Ex.: alvenaria', maximo: 80 })}
      ${filtro}
      ${botao({ rotulo: 'Buscar', envia: true, largo: true, tipo: 'secundario' })}
    </form>
    <p class="mudo" data-cofre-contagem="${achadas.length}">${achadas.length === 1 ? '1 linha' : `${achadas.length} linhas`}${estado.busca || estado.frente ? ' encontradas' : ''}</p>
    ${mostradas.length ? html`<ul class="cofre-linhas">${mostradas.map(cartaoDaLinha)}</ul>` : nota({ texto: 'Nenhuma linha com esta busca.' })}
    ${achadas.length > mostradas.length ? botao({ rotulo: `Mostrar mais (${achadas.length - mostradas.length})`, acao: 'mostrar-mais', tipo: 'secundario', largo: true }) : ''}
  </div>`;
}

// ───────────────────────── dados de compra ─────────────────────────

async function renderCompra(ctx) {
  const acesso = await conferirAcesso(ctx);
  if (acesso.tela) return acesso.tela;
  ctx.observar(['casas', 'fornecedores']);
  const [casa, fornecedores] = await Promise.all([
    dados.ler('casas', acesso.casa),
    dados.listar('fornecedores', { onde: (f) => f.doCofre === true && f.casa === acesso.casa }),
  ]);
  const c = casa && casa.compras;
  if (!c) return acesso.registro ? html`${voltarAoCofre(ctx)}${nota({ texto: 'O cofre deste empreendimento não trouxe dados de compra.' })}` : pedeSenha(ctx);
  const lojas = fornecedores.map((f) => ({
    titulo: f.nome,
    sub: [f.documento, f.cidade, f.contato].filter(Boolean).join(' · '),
    icone: 'loja',
  }));
  return html`<div class="cofre pilha" data-cofre="compra-completa">
    ${voltarAoCofre(ctx)}
    ${cartao({
      titulo: 'Dados de compra da casa',
      sub: 'Saem na mensagem e no PDF de cotação.',
      conteudo: html`<div class="pilha">
        ${blocoDeTexto(c.comprador && c.comprador.nome ? `Comprador: ${c.comprador.nome}` : 'Comprador', c.comprador && c.comprador.linhas)}
        ${blocoDeTexto(c.faturamento && c.faturamento.titulo ? `Nota em nome de: ${c.faturamento.titulo}` : 'Nota em nome de', c.faturamento && c.faturamento.linhas)}
        ${blocoDeTexto(c.entrega && c.entrega.titulo ? `Entrega: ${c.entrega.titulo}` : 'Entrega', [...((c.entrega && c.entrega.linhas) || []), c.entrega && c.entrega.obs])}
        ${blocoDeTexto('Assinatura', c.assinatura)}
        ${c.rodape ? blocoDeTexto('Rodapé', [c.rodape]) : ''}
        ${blocoDeTexto('Instruções do pedido', c.instrucoesPedido)}
        ${blocoDeTexto('Instruções da cotação', c.instrucoesCotacao)}
        ${linhaValor('Número da primeira cotação', String(c.numeroInicialCotacao || 1))}
      </div>`,
    })}
    ${lojas.length ? secao('Lojas que vieram do cofre', lista(lojas)) : ''}
    ${botao({ rotulo: 'Ver as lojas da obra', href: `#obra-${ctx.obraId}-lojas`, tipo: 'secundario', icone: 'loja', largo: true })}
  </div>`;
}

// ───────────────────────── rotas ─────────────────────────

export const rotas = [
  {
    padrao: /^obra-([a-z0-9]+)-cofre$/,
    titulo: 'Cofre',
    simulado: false,
    exemplo: false,
    menu: {
      rotulo: 'Cofre',
      sub: 'Área trancada: orçamento do projeto, dados de compra e arquivos',
      icone: 'cofreForte',
      ordem: 65,
      se: temEntrada,
    },
    render: renderCofre,
  },
  // O título do topo é curto (cabe em 360 px); o nome "Orçamento do projeto" vai no cartão da tela.
  { padrao: /^obra-([a-z0-9]+)-cofre-orcamento$/, titulo: 'Cofre', simulado: false, exemplo: false, render: renderOrcamento },
  { padrao: /^obra-([a-z0-9]+)-cofre-linhas$/, titulo: 'Linhas de serviço', simulado: false, exemplo: false, render: renderLinhas },
  { padrao: /^obra-([a-z0-9]+)-cofre-compra$/, titulo: 'Dados de compra', simulado: false, exemplo: false, render: renderCompra },
];
