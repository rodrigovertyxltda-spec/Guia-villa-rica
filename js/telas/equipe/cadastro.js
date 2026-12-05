// Cadastro da equipe: pessoa (nome, função, CPF e Pix opcionais, carteira assinada) e combinados
// (diária, empreitada, por m², fixo). CPF e Pix só aparecem e só são digitados por quem pode ver CPF e Pix.
// Valor combinado só aparece e só é digitado por quem vê a folha: o construtor cadastra a forma e o titular
// escreve o valor depois. Carteira assinada: o cadastro guarda só o nome e o aviso "peça a folha ao seu contador".

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { html, botao, campo, nota, secao, aviso, dinheiro, lerDinheiro, lerNumero, confirmar, numero, digitos, etiqueta } from '../../ui.js';
import { vale, porId } from '../../nucleo/modelo.js';
import { AVISO_REGISTRADO, conferirEtapasDoCombinado, valorJaPago } from '../../nucleo/folha.js';
import {
  rota, lerEquipe, folhaDaObra, exigir, registroDoHistorico, lerDaObra, nomeDaEtapa, nomeDoDia, OBSERVADAS,
  semAcesso, naoAchado, combinadosDe, NOME_DA_FORMA, rotaDaEquipe, centavosParaCampo,
} from './comum.js';

const FORMAS = Object.freeze(['diaria', 'empreitada', 'm2', 'fixo']);
const PERIODOS = Object.freeze([
  { valor: 'semanal', rotulo: 'Por semana' },
  { valor: 'quinzenal', rotulo: 'Por quinzena' },
  { valor: 'mensal', rotulo: 'Por mês' },
]);
const ROTULO_DO_VALOR = Object.freeze({
  diaria: 'Valor do dia (R$)',
  empreitada: 'Valor combinado pelas etapas (R$)',
  m2: 'Preço por m² (R$)',
  fixo: 'Valor do período (R$)',
});
const MAX_NOME = 80;
const MAX_FUNCAO = 60;
const MAX_PIX = 80;

const textoDoValor = centavosParaCampo;

/** Etapas da obra em ordem (local, depois a ordem da etapa), com o nome "Local · Etapa". */
export function etapasEmOrdem(base) {
  const locais = porId(base.locais);
  const ordemDoLocal = (e) => {
    const l = locais.get(e.local);
    return l && Number.isFinite(l.ordem) ? l.ordem : 9999;
  };
  return (base.etapas || [])
    .filter(vale)
    .sort((a, b) => ordemDoLocal(a) - ordemDoLocal(b) || String(a.local || '').localeCompare(String(b.local || ''))
      || (Number(a.ordem) || 0) - (Number(b.ordem) || 0) || String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR'))
    .map((e) => ({ id: e.id, nome: nomeDaEtapa(e, locais), local: (locais.get(e.local) || {}).nome || 'Sem local', etapa: e.nome || 'etapa' }));
}

function escondido(condicao) {
  return condicao ? '' : html` hidden`;
}

/**
 * Campos de um combinado. A forma (e a periodicidade do fixo) mostram e escondem os campos que valem para ela.
 * @param {{combinado?: object|null, comValor: boolean, etapas: object[], diaFechamento: number, formaFixa?: boolean}} o
 */
export function camposDoCombinado(o) {
  const c = o.combinado || {};
  const forma = FORMAS.includes(c.forma) ? c.forma : 'diaria';
  const periodicidade = PERIODOS.some((p) => p.valor === c.periodicidade) ? c.periodicidade : 'semanal';
  const marcadas = new Set(c.etapas || []);
  const diaSemana = Number.isInteger(c.diaPagamento) && periodicidade === 'semanal' ? c.diaPagamento : o.diaFechamento;
  const diaMes = Number.isInteger(c.diaPagamento) && periodicidade !== 'semanal' ? String(c.diaPagamento) : '';
  const porLocal = new Map();
  for (const e of o.etapas) {
    if (!porLocal.has(e.local)) porLocal.set(e.local, []);
    porLocal.get(e.local).push(e);
  }
  return html`<div class="pilha" data-campos-do-combinado>
    ${o.formaFixa
    ? html`<p class="rotulo">Forma: <strong>${NOME_DA_FORMA[forma]}</strong></p><input type="hidden" name="forma" value="${forma}">`
    : html`<div data-mudou="ver-forma">${campo({ tipo: 'select', nome: 'forma', rotulo: 'Como vai ser pago', valor: forma, opcoes: FORMAS.map((f) => ({ valor: f, rotulo: NOME_DA_FORMA[f] })) })}</div>`}
    <p class="mudo pequeno" data-so-forma="diaria"${escondido(forma === 'diaria')}>Conta pelo "cheguei": dia inteiro ou meio dia.</p>
    <p class="mudo pequeno" data-so-forma="empreitada"${escondido(forma === 'empreitada')}>Paga pela medição confirmada das etapas marcadas.</p>
    <p class="mudo pequeno" data-so-forma="m2"${escondido(forma === 'm2')}>Preço por m² vezes a área total, pago pela medição confirmada.</p>
    <p class="mudo pequeno" data-so-forma="fixo"${escondido(forma === 'fixo')}>Mesmo valor a cada período, no dia de pagamento.</p>
    ${o.comValor ? FORMAS.map((f) => html`<div data-so-forma="${f}"${escondido(forma === f)}>
      ${campo({ nome: `valor-${f}`, rotulo: ROTULO_DO_VALOR[f], modo: 'decimal', exemplo: '0,00', valor: forma === f ? textoDoValor(c.valor) : '' })}
    </div>`) : html`<p class="mudo pequeno">O valor combinado fica com o titular: ele escreve depois.</p>`}
    <div data-so-forma="m2"${escondido(forma === 'm2')}>
      ${campo({ nome: 'areaTotal', rotulo: 'Área total (m²)', modo: 'decimal', exemplo: '0', valor: Number(c.areaTotal) > 0 ? numero(Number(c.areaTotal)) : '' })}
    </div>
    <div data-so-forma="empreitada m2"${escondido(forma === 'empreitada' || forma === 'm2')}>
      <fieldset class="equipe-grupo" data-etapas-do-combinado>
        <legend>Etapas do combinado</legend>
        ${o.etapas.length ? [...porLocal.entries()].map(([local, lista]) => html`<details class="equipe-local"${lista.some((e) => marcadas.has(e.id)) ? html` open` : ''}>
          <summary>${local} <span class="mudo pequeno">(${lista.length})</span></summary>
          <div class="pilha-p">${lista.map((e) => campo({ tipo: 'checkbox', nome: `etapa-${e.id}`, rotulo: e.etapa, marcado: marcadas.has(e.id) }))}</div>
        </details>`) : nota({ tipo: 'alerta', texto: 'Esta obra ainda não tem etapas no cronograma. Empreitada e por m² precisam de etapas.' })}
      </fieldset>
    </div>
    <div data-so-forma="fixo"${escondido(forma === 'fixo')} class="pilha">
      <div data-mudou="ver-forma">${campo({ tipo: 'select', nome: 'periodicidade', rotulo: 'De quanto em quanto tempo', valor: periodicidade, opcoes: PERIODOS })}</div>
      <div data-so-periodo="semanal"${escondido(periodicidade === 'semanal')}>
        ${campo({ tipo: 'select', nome: 'diaSemana', rotulo: 'Dia de pagamento', valor: String(diaSemana), opcoes: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ valor: String(d), rotulo: nomeDoDia(d) })) })}
      </div>
      <div data-so-periodo="quinzenal mensal"${escondido(periodicidade !== 'semanal')}>
        ${campo({ nome: 'diaMes', rotulo: 'Dia do mês do pagamento', modo: 'numeric', valor: diaMes, exemplo: '5', dica: 'Por quinzena: o segundo pagamento cai 15 dias depois. Mês curto: vale o último dia.' })}
      </div>
    </div>
  </div>`;
}

/** Mostra só os campos da forma e da periodicidade escolhidas (chamado pelo data-mudou="ver-forma"). */
export function mostrarCamposDaForma(form) {
  if (!form) return;
  const forma = form.elements.forma ? form.elements.forma.value : 'diaria';
  const periodo = form.elements.periodicidade ? form.elements.periodicidade.value : 'semanal';
  for (const el of form.querySelectorAll('[data-so-forma]')) el.hidden = !el.dataset.soForma.split(' ').includes(forma);
  for (const el of form.querySelectorAll('[data-so-periodo]')) el.hidden = !el.dataset.soPeriodo.split(' ').includes(periodo);
}

/**
 * Lê e confere os campos de um combinado. Devolve {erro} ou {campos} (sem obra, pessoa e id).
 * @param {object} valores lerFormulario
 * @param {{comValor: boolean, etapas: object[], anterior?: object|null}} o
 */
export function lerCombinado(valores, o) {
  const forma = FORMAS.includes(valores.forma) ? valores.forma : null;
  if (!forma) return { erro: 'Escolha como vai ser pago.' };
  const anterior = o.anterior || null;
  let valor = anterior && typeof anterior.valor === 'number' ? anterior.valor : 0;
  if (o.comValor) {
    const texto = valores[`valor-${forma}`];
    if (!texto) return { erro: `Escreva o ${ROTULO_DO_VALOR[forma].replace(' (R$)', '').toLowerCase()}.` };
    const lido = lerDinheiro(texto);
    if (lido === null || lido <= 0) return { erro: 'Valor não entendido. Escreva só o número, como 150,00.' };
    valor = lido;
  }
  const campos = { forma, valor, etapas: [], areaTotal: null, periodicidade: null, diaPagamento: null };
  if (forma === 'empreitada' || forma === 'm2') {
    const validas = new Set(o.etapas.map((e) => e.id));
    campos.etapas = Object.keys(valores)
      .filter((k) => k.startsWith('etapa-') && valores[k] === true)
      .map((k) => k.slice('etapa-'.length))
      .filter((id) => validas.has(id));
    if (!campos.etapas.length) return { erro: 'Marque pelo menos uma etapa do combinado.' };
  }
  if (forma === 'm2') {
    const area = lerNumero(valores.areaTotal || '');
    if (area === null || area <= 0 || area > 1000000) return { erro: 'Escreva a área total em m², maior que zero.' };
    campos.areaTotal = Math.round(area * 100) / 100;
  }
  if (forma === 'fixo') {
    const periodicidade = PERIODOS.some((p) => p.valor === valores.periodicidade) ? valores.periodicidade : 'semanal';
    campos.periodicidade = periodicidade;
    if (periodicidade === 'semanal') {
      const d = Number(valores.diaSemana);
      if (!Number.isInteger(d) || d < 0 || d > 6) return { erro: 'Escolha o dia de pagamento.' };
      campos.diaPagamento = d;
    } else {
      const d = Number(digitos(valores.diaMes || ''));
      const maximo = periodicidade === 'quinzenal' ? 15 : 31;
      if (!valores.diaMes || !Number.isInteger(d) || d < 1 || d > maximo) return { erro: `Escreva o dia do pagamento, de 1 a ${maximo}.` };
      campos.diaPagamento = d;
    }
  }
  return { campos };
}

function mostrarErro(form, texto) {
  const erro = form.querySelector('[data-erro]');
  if (!erro) return;
  erro.textContent = texto;
  erro.hidden = false;
  erro.scrollIntoView({ block: 'nearest' });
}

/** Já tem diária ativa? (Só uma diária por pessoa conta os dias.) */
function temDiaria(pessoaId, combinados, exceto) {
  return combinadosDe(pessoaId, combinados).some((c) => c.forma === 'diaria' && c.id !== exceto);
}

/** Texto da recusa de conferirEtapasDoCombinado, com o nome das etapas. */
function erroDasEtapas(conferido, base) {
  const locais = porId(base.locais);
  const etapas = porId(base.etapas);
  const nomes = conferido.etapas.map((id) => nomeDaEtapa(etapas.get(id), locais)).join(', ');
  if (conferido.motivo === 'etapa-em-outro-combinado') {
    return `${nomes}: já está em outro combinado desta pessoa. Encerre o outro antes, ou tire a etapa deste.`;
  }
  return `${nomes}: parte já foi paga num combinado encerrado desta pessoa. Faça o combinado novo com as mesmas etapas do encerrado: o que já foi pago não é pago de novo.`;
}

function diaDeFechamento(obra) {
  return obra && Number.isInteger(obra.diaFechamento) ? obra.diaFechamento : 5;
}

/** Confere o CPF e a chave Pix digitados. CPF: 11 dígitos (com ou sem pontos). */
function lerCpfPix(valores) {
  const cpf = String(valores.cpf || '').trim();
  const pix = String(valores.pix || '').trim();
  if (cpf && digitos(cpf).length !== 11) return { erro: 'O CPF tem 11 números. Confira ou deixe em branco.' };
  if (pix.length > MAX_PIX) return { erro: 'Chave Pix grande demais.' };
  const d = digitos(cpf);
  return { cpf: cpf ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : '', pix };
}

// ───────────────────────── tela: cadastrar pessoa ─────────────────────────

async function renderCadastrar(ctx, obraId) {
  ctx.observar(['etapas', 'locais']);
  if (!ctx.pode('cadastrarEquipe')) return semAcesso(ctx, 'Cadastrar pessoa da equipe é do titular, do consultor e do construtor.');
  const base = await lerEquipe(obraId);
  const etapas = etapasEmOrdem(base);
  const verCpfPix = ctx.pode('verCpfPix');
  const comValor = ctx.pode('verFolha');

  ctx.mostrar(html`<form data-acao="salvar" class="pilha" novalidate data-cadastro-de-pessoa>
    ${campo({ nome: 'nome', rotulo: 'Nome', obrigatorio: true, maximo: MAX_NOME, completar: 'off' })}
    ${campo({ nome: 'funcao', rotulo: 'Função', exemplo: 'Pedreiro, servente, eletricista…', maximo: MAX_FUNCAO })}
    ${verCpfPix ? html`${campo({ nome: 'cpf', rotulo: 'CPF (opcional)', modo: 'numeric', maximo: 14, exemplo: '11 números' })}
      ${campo({ nome: 'pix', rotulo: 'Chave Pix (opcional)', maximo: MAX_PIX })}` : ''}
    <div data-mudou="ver-registrado">${campo({ tipo: 'checkbox', nome: 'registrado', rotulo: 'Carteira assinada (empregado registrado)' })}</div>
    <div data-so-registrado hidden>${nota({ tipo: 'alerta', titulo: 'Carteira assinada:', texto: `o app não calcula. O cadastro guarda só o nome: ${AVISO_REGISTRADO}.` })}</div>
    <div data-so-sem-registro>
      ${secao('Combinado', camposDoCombinado({ comValor, etapas, diaFechamento: diaDeFechamento(ctx.obra) }))}
    </div>
    <p class="campo-erro" data-erro hidden></p>
    ${botao({ rotulo: 'Cadastrar', envia: true, largo: true, icone: 'certo' })}
    ${botao({ rotulo: 'Voltar', href: `#${rotaDaEquipe(obraId)}`, tipo: 'texto', largo: true })}
  </form>`);

  ctx.acoes({
    'ver-forma': (el) => mostrarCamposDaForma(el.closest('form')),
    'ver-registrado': (el) => {
      const form = el.closest('form');
      const marcado = Boolean(form.elements.registrado && form.elements.registrado.checked);
      form.querySelector('[data-so-registrado]').hidden = !marcado;
      form.querySelector('[data-so-sem-registro]').hidden = marcado;
    },
    salvar: async (form, _e, valores) => {
      form.querySelector('[data-erro]').hidden = true;
      const nome = String(valores.nome || '').trim().slice(0, MAX_NOME);
      if (!nome) return mostrarErro(form, 'Escreva o nome da pessoa.');
      const registrado = valores.registrado === true;
      let cpfPix = { cpf: '', pix: '' };
      if (verCpfPix && !registrado) {
        cpfPix = lerCpfPix(valores);
        if (cpfPix.erro) return mostrarErro(form, cpfPix.erro);
      }
      let combinado = null;
      if (!registrado) {
        const r = lerCombinado(valores, { comValor, etapas });
        if (r.erro) return mostrarErro(form, r.erro);
        combinado = r.campos;
      }
      if (!(await exigir(ctx, 'cadastrarEquipe'))) return undefined;
      const pessoaId = dados.novoId();
      const pares = [{
        colecao: 'equipe',
        doc: {
          id: pessoaId,
          obra: obraId,
          nome,
          funcao: registrado ? '' : String(valores.funcao || '').trim().slice(0, MAX_FUNCAO),
          cpf: cpfPix.cpf,
          pix: cpfPix.pix,
          conta: null,
          registrado,
          situacao: 'ativo',
        },
      }];
      if (combinado) pares.push({ colecao: 'combinados', doc: { obra: obraId, pessoa: pessoaId, ...combinado, percentualPago: 0, ativo: true } });
      pares.push(registroDoHistorico(ctx, `cadastrou ${nome} na equipe${registrado ? ' (carteira assinada)' : ''}`, `equipe/${pessoaId}`));
      await dados.gravarVarios(pares);
      aviso(`${nome} entrou na equipe.`, { tipo: 'ok' });
      ctx.ir(rota(ctx, 'equipe', 'pessoa', pessoaId));
      return undefined;
    },
  });
  return undefined;
}

// ───────────────────────── tela: editar pessoa ─────────────────────────

async function renderEditar(ctx, obraId, pessoaId) {
  ctx.observar(['equipe']);
  if (!ctx.pode('cadastrarEquipe')) return semAcesso(ctx, 'Editar pessoa da equipe é do titular, do consultor e do construtor.');
  const pessoa = await lerDaObra('equipe', pessoaId, obraId);
  if (!pessoa || pessoa.removido) return naoAchado(ctx, 'Pessoa não encontrada');
  const verCpfPix = ctx.pode('verCpfPix');

  ctx.mostrar(html`<form data-acao="salvar" class="pilha" novalidate data-edicao-de-pessoa="${pessoa.id}">
    ${campo({ nome: 'nome', rotulo: 'Nome', obrigatorio: true, maximo: MAX_NOME, valor: pessoa.nome || '' })}
    ${pessoa.registrado === true ? '' : campo({ nome: 'funcao', rotulo: 'Função', maximo: MAX_FUNCAO, valor: pessoa.funcao || '' })}
    ${verCpfPix && pessoa.registrado !== true ? html`${campo({ nome: 'cpf', rotulo: 'CPF (opcional)', modo: 'numeric', maximo: 14, valor: pessoa.cpf || '', exemplo: '11 números' })}
      ${campo({ nome: 'pix', rotulo: 'Chave Pix (opcional)', maximo: MAX_PIX, valor: pessoa.pix || '' })}` : ''}
    ${campo({ tipo: 'checkbox', nome: 'registrado', rotulo: 'Carteira assinada (empregado registrado)', marcado: pessoa.registrado === true })}
    <p class="mudo pequeno">Com carteira assinada, o app guarda só o nome (${AVISO_REGISTRADO}): a função, o CPF, o Pix e os combinados saem.</p>
    <p class="campo-erro" data-erro hidden></p>
    ${botao({ rotulo: 'Salvar', envia: true, largo: true, icone: 'certo' })}
    ${botao({ rotulo: 'Voltar', href: `#${rota(ctx, 'equipe', 'pessoa', pessoa.id)}`, tipo: 'texto', largo: true })}
  </form>`);

  ctx.acoes({
    salvar: async (form, _e, valores) => {
      form.querySelector('[data-erro]').hidden = true;
      const nome = String(valores.nome || '').trim().slice(0, MAX_NOME);
      if (!nome) return mostrarErro(form, 'Escreva o nome da pessoa.');
      const registrado = valores.registrado === true;
      let cpfPix = null;
      if (verCpfPix && !registrado && pessoa.registrado !== true) {
        cpfPix = lerCpfPix(valores);
        if (cpfPix.erro) return mostrarErro(form, cpfPix.erro);
      }
      const base = await lerEquipe(obraId);
      const passaARegistrado = registrado && pessoa.registrado !== true;
      if (passaARegistrado) {
        const calculo = folhaDaObra(base, ctx.obra).pessoas.find((p) => p.pessoa === pessoa.id);
        if (calculo && calculo.calculada && calculo.bruto > 0) {
          return mostrarErro(form, ctx.pode('verFolha')
            ? `Esta pessoa tem ${dinheiro(calculo.valor)} em aberto na folha. Pague antes de marcar carteira assinada.`
            : 'Esta pessoa tem valor em aberto na folha. O titular paga antes de marcar carteira assinada.');
        }
        const ok = await confirmar({ titulo: 'Carteira assinada', texto: `O app vai guardar só o nome. A função, o CPF, o Pix e os combinados saem. ${AVISO_REGISTRADO}.`, sim: 'Marcar carteira assinada' });
        if (!ok) return undefined;
      }
      if (!(await exigir(ctx, 'cadastrarEquipe'))) return undefined;
      const agora = tempo.agora();
      const pares = [{
        colecao: 'equipe',
        doc: { id: pessoa.id },
        mudar: (atual) => {
          const novo = { ...atual, nome, registrado };
          if (registrado) {
            novo.funcao = '';
            novo.cpf = '';
            novo.pix = '';
          } else if (pessoa.registrado !== true) {
            novo.funcao = String(valores.funcao || '').trim().slice(0, MAX_FUNCAO);
            // Quem não vê CPF e Pix não mexe neles: ficam como estavam.
            if (cpfPix) {
              novo.cpf = cpfPix.cpf;
              novo.pix = cpfPix.pix;
            }
          }
          return novo;
        },
      }];
      if (passaARegistrado) {
        for (const c of combinadosDe(pessoa.id, base.combinados)) {
          pares.push({ colecao: 'combinados', doc: { id: c.id }, mudar: (atual) => ({ ...atual, ativo: false, atualizadoEm: agora }) });
        }
      }
      const texto = passaARegistrado ? `marcou ${nome} como carteira assinada` : `editou o cadastro de ${nome}`;
      pares.push(registroDoHistorico(ctx, texto, `equipe/${pessoa.id}`));
      await dados.gravarVarios(pares);
      aviso('Cadastro salvo.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'equipe', 'pessoa', pessoa.id));
      return undefined;
    },
  });
  return undefined;
}

// ───────────────────────── tela: novo combinado ─────────────────────────

async function renderNovoCombinado(ctx, obraId, pessoaId) {
  ctx.observar(['equipe', 'etapas', 'locais']);
  if (!ctx.pode('cadastrarEquipe')) return semAcesso(ctx, 'Combinados são do titular, do consultor e do construtor.');
  const pessoa = await lerDaObra('equipe', pessoaId, obraId);
  if (!pessoa || pessoa.removido) return naoAchado(ctx, 'Pessoa não encontrada');
  if (pessoa.registrado === true) {
    return html`${nota({ tipo: 'alerta', titulo: 'Carteira assinada:', texto: `o app não calcula. ${AVISO_REGISTRADO}.` })}
      ${botao({ rotulo: 'Voltar', href: `#${rota(ctx, 'equipe', 'pessoa', pessoa.id)}`, tipo: 'secundario', largo: true })}`;
  }
  const base = await lerEquipe(obraId);
  const etapas = etapasEmOrdem(base);
  const comValor = ctx.pode('verFolha');

  ctx.mostrar(html`<form data-acao="salvar" class="pilha" novalidate data-novo-combinado="${pessoa.id}">
    <p>Novo combinado de <strong>${pessoa.nome || 'pessoa da equipe'}</strong></p>
    ${camposDoCombinado({ comValor, etapas, diaFechamento: diaDeFechamento(ctx.obra) })}
    <p class="campo-erro" data-erro hidden></p>
    ${botao({ rotulo: 'Salvar o combinado', envia: true, largo: true, icone: 'certo' })}
    ${botao({ rotulo: 'Voltar', href: `#${rota(ctx, 'equipe', 'pessoa', pessoa.id)}`, tipo: 'texto', largo: true })}
  </form>`);

  ctx.acoes({
    'ver-forma': (el) => mostrarCamposDaForma(el.closest('form')),
    salvar: async (form, _e, valores) => {
      form.querySelector('[data-erro]').hidden = true;
      const r = lerCombinado(valores, { comValor, etapas });
      if (r.erro) return mostrarErro(form, r.erro);
      const atual = await lerEquipe(obraId);
      if (r.campos.forma === 'diaria' && temDiaria(pessoa.id, atual.combinados)) {
        return mostrarErro(form, 'Esta pessoa já tem uma diária. Mude o valor da que existe.');
      }
      // Etapa em outro combinado por medição desta pessoa: recusa; mesmas etapas de um encerrado que já pagou
      // parte: o novo começa com o percentual já pago (não paga de novo).
      const conferido = conferirEtapasDoCombinado({ ...r.campos, pessoa: pessoa.id }, atual.combinados);
      if (!conferido.ok) return mostrarErro(form, erroDasEtapas(conferido, atual));
      if (!(await exigir(ctx, 'cadastrarEquipe'))) return undefined;
      const [combinado] = await dados.gravarVarios([
        { colecao: 'combinados', doc: { obra: obraId, pessoa: pessoa.id, ...r.campos, percentualPago: conferido.percentualPago, ativo: true } },
        registroDoHistorico(ctx, `combinou ${NOME_DA_FORMA[r.campos.forma].toLowerCase()} com ${pessoa.nome || 'pessoa da equipe'}`, `equipe/${pessoa.id}`),
      ]);
      aviso('Combinado salvo.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'equipe', 'pessoa', pessoa.id));
      return combinado;
    },
  });
  return undefined;
}

// ───────────────────────── tela: editar combinado ─────────────────────────

async function renderCombinado(ctx, obraId, combinadoId) {
  ctx.observar(OBSERVADAS);
  // Mexer em combinado que já existe mexe no valor: é de quem vê a folha.
  if (!ctx.pode('verFolha')) return semAcesso(ctx, 'Mudar um combinado é do titular e do consultor.');
  const combinado = await lerDaObra('combinados', combinadoId, obraId);
  if (!combinado || !vale(combinado)) return naoAchado(ctx, 'Combinado não encontrado');
  const pessoa = await lerDaObra('equipe', combinado.pessoa, obraId);
  if (!pessoa) return naoAchado(ctx, 'Pessoa não encontrada');
  const base = await lerEquipe(obraId);
  const etapas = etapasEmOrdem(base);
  const ativo = combinado.ativo !== false;
  const calculo = folhaDaObra(base, ctx.obra).pessoas.find((p) => p.pessoa === pessoa.id);
  const linha = calculo ? calculo.linhas.find((l) => l.combinado === combinado.id) : null;
  const podeMudar = ctx.pode('cadastrarEquipe') && ativo && !pessoa.removido;

  ctx.mostrar(html`
    <p>Combinado de <strong>${pessoa.nome || 'pessoa da equipe'}</strong>${ativo ? '' : html` ${etiqueta('encerrado', 'neutro')}`}</p>
    ${linha && linha.valor > 0 ? nota({ tipo: 'info', texto: html`Em aberto neste combinado: <strong>${dinheiro(linha.valor)}</strong> (${linha.base}).` }) : ''}
    ${Number(combinado.percentualPago) > 0 ? html`<p class="mudo pequeno" data-ja-pago="${valorJaPago(combinado)}">Já pago: ${numero(Number(combinado.percentualPago))}% da medição (${dinheiro(valorJaPago(combinado))}). Se mudar a área ou o valor, o que já foi pago fica descontado do que a medição valer.</p>` : ''}
    ${podeMudar ? html`<form data-acao="salvar" class="pilha" novalidate data-edicao-de-combinado="${combinado.id}">
      ${camposDoCombinado({ combinado, comValor: true, etapas, diaFechamento: diaDeFechamento(ctx.obra), formaFixa: true })}
      <p class="campo-erro" data-erro hidden></p>
      ${botao({ rotulo: 'Salvar o combinado', envia: true, largo: true, icone: 'certo' })}
    </form>
    ${secao('Encerrar', html`<div class="pilha-p">
      <p class="mudo pequeno">Para mudar a forma de pagamento, encerre este combinado e faça outro.</p>
      ${botao({ rotulo: 'Encerrar este combinado', acao: 'encerrar', tipo: 'perigo', largo: true })}
    </div>`)}` : nota({ tipo: 'info', texto: ativo ? 'Este combinado não pode mais mudar.' : 'Combinado encerrado: não entra mais na folha.' })}
    ${botao({ rotulo: 'Voltar', href: `#${rota(ctx, 'equipe', 'pessoa', pessoa.id)}`, tipo: 'texto', largo: true })}`);

  ctx.acoes({
    'ver-forma': (el) => mostrarCamposDaForma(el.closest('form')),
    salvar: async (form, _e, valores) => {
      form.querySelector('[data-erro]').hidden = true;
      const r = lerCombinado(valores, { comValor: true, etapas, anterior: combinado });
      if (r.erro) return mostrarErro(form, r.erro);
      const campos = { ...r.campos, forma: combinado.forma };
      const atual = await lerEquipe(obraId);
      const conferido = conferirEtapasDoCombinado({ ...combinado, ...campos }, atual.combinados, { exceto: combinado.id });
      if (!conferido.ok) return mostrarErro(form, erroDasEtapas(conferido, atual));
      if (!(await exigir(ctx, 'cadastrarEquipe'))) return undefined;
      await dados.gravarVarios([
        { colecao: 'combinados', doc: { id: combinado.id }, mudar: (atual) => ({ ...atual, ...campos }) },
        registroDoHistorico(ctx, `mudou o combinado (${NOME_DA_FORMA[combinado.forma].toLowerCase()}) de ${pessoa.nome || 'pessoa da equipe'}`, `combinados/${combinado.id}`),
      ]);
      aviso('Combinado salvo.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'equipe', 'pessoa', pessoa.id));
      return undefined;
    },
    encerrar: async () => {
      const texto = linha && linha.valor > 0
        ? `Há ${dinheiro(linha.valor)} em aberto neste combinado: encerrado, ele sai da folha. Pague antes, se for o caso.`
        : 'Encerrado, o combinado não entra mais na folha.';
      const ok = await confirmar({ titulo: 'Encerrar o combinado?', texto, sim: 'Encerrar', perigo: true });
      if (!ok) return;
      if (!(await exigir(ctx, 'cadastrarEquipe'))) return;
      await dados.gravarVarios([
        { colecao: 'combinados', doc: { id: combinado.id }, mudar: (atual) => ({ ...atual, ativo: false }) },
        registroDoHistorico(ctx, `encerrou o combinado (${NOME_DA_FORMA[combinado.forma].toLowerCase()}) de ${pessoa.nome || 'pessoa da equipe'}`, `combinados/${combinado.id}`),
      ]);
      aviso('Combinado encerrado.', { tipo: 'ok' });
      ctx.ir(rota(ctx, 'equipe', 'pessoa', pessoa.id));
    },
  });
  return undefined;
}

export const rotas = [
  { padrao: /^obra-([a-z0-9]+)-equipe-cadastrar$/, titulo: 'Cadastrar pessoa', simulado: false, exemplo: false, render: renderCadastrar },
  { padrao: /^obra-([a-z0-9]+)-equipe-pessoa-([a-z0-9]+)-editar$/, titulo: 'Editar cadastro', simulado: false, exemplo: false, render: renderEditar },
  { padrao: /^obra-([a-z0-9]+)-equipe-pessoa-([a-z0-9]+)-combinado$/, titulo: 'Novo combinado', simulado: false, exemplo: false, render: renderNovoCombinado },
  { padrao: /^obra-([a-z0-9]+)-equipe-combinado-([a-z0-9]+)$/, titulo: 'Combinado', simulado: false, exemplo: false, render: renderCombinado },
];
