// Cadastro de profissional, em passos curtos: um assunto por tela, "Continuar" sempre no mesmo lugar (embaixo), "Voltar"
// sem perder o que foi digitado e rascunho guardado neste aparelho a cada passo.
// Passos: nome · profissões (busca com sinônimo, lista por grupo, várias, e "Outra profissão" para quem não acha a sua)
// · como trabalha (Autônomo, MEI, Empresa, Consultor; Empresa pede o nome e, se quiser, o tamanho da equipe) · onde
// atende · formação · registro (só quando alguma profissão escolhida tem conselho; "registro informado, não
// conferido") · como cobra
// (campos e a caixa "Escreva ou fale como você cobra", lida pela IA quando ligada ou pelas regras do app) · consulta
// online (preço em reais por consulta, com a duração de dados/rede.json, Tijolos do app e a parte do profissional, agenda da semana, online agora) ·
// fotos do trabalho (até 12, reduzidas) · aceite da referência de preços e a prévia do perfil.
// Nada é gravado na coleção antes de "Gravar meu cadastro". Texto de fora entra sempre como texto.

import * as dados from '../../dados.js';
import * as ia from '../../servicos/ia.js';
import {
  html, campo, botao, nota, progresso, acaoPrincipal, aviso, escolherArquivo, reduzirImagem, lerFormulario,
  tijolosComIcone, dinheiro, secao, focar,
} from '../../ui.js';
import { campoComVoz, botaoDoMicrofone, linhaDaVoz } from '../voz.js';
import { pensandoEm, linhaDePrivacidade, marcaLidoPelaIA } from '../ia-selo.js';
import {
  cadastroVazio, NIVEIS_DE_FORMACAO, conselhosDasProfissoes, ESTADOS, LIMITES, lerCobrancaDoTexto, profissoesDoTexto,
  TEXTO_DO_REGISTRO, LINHA_DAS_REGRAS, jeitosDaRede, tamanhosDeEquipeDaRede, jeitosDoCadastro, aplicarJeitos,
  outraProfissaoDe,
} from '../../nucleo/profissionais.js';
import { normalizar, UFS } from '../../nucleo/modelo.js';
import {
  COLECOES, TEXTOS, PASSOS, TITULOS_DOS_PASSOS, PORTFOLIO, DIAS_DA_SEMANA, passosDoCadastro, passoSeguinte,
  passoAnterior, errosDoPasso, conferirCadastroInteiro, lerCidades, lerAgenda, lerCobrancas, lerValorDaCobranca,
  valorParaCampo, perfilParaMostrar, contasDaConsulta,
} from './regras.js';
import {
  bases, cadastroDaConta, podeMexer, lerRascunho, gravarRascunho, apagarRascunho, recusado, erroDe, garantirEstilo,
} from './comum.js';
import { cartaoDoPerfil } from './perfil.js';

const MAXIMO_DE_LINHAS = LIMITES.cobrancas;

function primeiraMaiuscula(t) {
  return t ? t.charAt(0).toLocaleUpperCase('pt-BR') + t.slice(1) : t;
}

function copia(valor) {
  return structuredClone(valor);
}

/** O rascunho novo: do cadastro que já existe (editar) ou um vazio com o nome da conta. */
function rascunhoNovo(conta, existente) {
  const cadastro = existente ? copia(existente) : { ...cadastroVazio(), nome: String(conta.nome || '').slice(0, LIMITES.nome), conta: conta.id, portfolio: [] };
  for (const campoDeControle of ['criadoEm', 'atualizadoEm', '_pend', 'simulado', 'camposSimulados', 'removido']) delete cadastro[campoDeControle];
  if (!Array.isArray(cadastro.portfolio)) cadastro.portfolio = [];
  return { cadastro, passo: PASSOS[0], linhas: Math.max(1, (cadastro.cobrancas || []).length), textoDaCobranca: '', leitura: null };
}

// ───────────────────────── o que cada passo mostra ─────────────────────────

function passoNome(c, erros) {
  return html`${campoComVoz({ rotulo: 'Nome com que você trabalha', nome: 'nome', valor: c.nome, maximo: LIMITES.nome, erro: erroDe(erros, 'nome') })}
    ${campoComVoz({ rotulo: 'O que você faz, em poucas palavras (opcional)', nome: 'especialidade', valor: c.especialidade, maximo: LIMITES.especialidade, exemplo: 'Ex.: reboco e acabamento', erro: erroDe(erros, 'especialidade') })}
    <p class="mudo pequeno">O perfil não mostra telefone, e-mail nem documento.</p>`;
}

function passoProfissoes(c, erros, base) {
  const grupos = Array.isArray(base.profissoes.grupos) ? base.profissoes.grupos : [];
  const escolhidas = new Set(c.profissoes || []);
  const erroDaLista = erroDe(erros, 'profissoes');
  // A busca aceita a fala ("pedreiro e azulejista"): o filtro lê as profissões do texto (profissoesDoTexto). Quem não
  // acha a sua escreve em "Outra profissão" (logo abaixo da busca, à vista).
  return html`<div class="campo voz-grupo" data-voz-grupo>
      <label class="campo-rotulo" for="busca-profissao">Procure a sua profissão (escreva ou fale)</label>
      <div class="voz-entrada"><input class="entrada" id="busca-profissao" type="search" data-busca-profissao autocomplete="off" enterkeyhint="search" maxlength="60" placeholder="Ex.: pedreiro, bombeiro, arquiteta">${botaoDoMicrofone('busca-profissao')}</div>
      ${linhaDaVoz()}<p class="voz-estado" data-voz-estado role="status" aria-live="polite" hidden></p>
    </div>
    <p class="mudo pequeno" data-escolhidas>Escolha uma ou mais, até ${LIMITES.profissoes}.</p>
    ${erroDaLista ? html`<p class="campo-erro" data-erro-profissoes>${erroDaLista}</p>` : ''}
    <div class="pilha-p prof-nada-achado" data-nada-achado hidden>
      <p class="mudo">Não está na lista. Escreva a sua profissão em "Outra profissão".</p>
      ${botao({ rotulo: 'Usar o que escrevi', acao: 'usar-busca', tipo: 'secundario', icone: 'lapis' })}
    </div>
    <div class="prof-outra" data-outra-profissao>
      ${campoComVoz({ rotulo: 'Outra profissão (se não achar na lista)', nome: 'outraProfissao', valor: outraProfissaoDe(c), maximo: LIMITES.outraProfissao, exemplo: 'Ex.: restaurador de fachada', erro: erroDe(erros, 'outraProfissao') })}
    </div>
    ${grupos.map((g) => html`<fieldset class="prof-grupo" data-grupo="${g}">
      <legend>${g}</legend>
      <div class="prof-opcoes">${base.lista.filter((p) => p.grupo === g).map((p) => html`<label class="campo campo-marca prof-opcao" data-profissao="${p.id}" data-busca="${normalizar([p.nome, ...(p.palavras || [])].join(' '))}"><input type="checkbox" name="prof-${p.id}"${escolhidas.has(p.id) ? html` checked` : ''}><span>${p.nome}</span></label>`)}</div>
    </fieldset>`)}`;
}

function passoFormacao(c, erros) {
  const formacao = c.formacao || {};
  return html`${campo({ tipo: 'select', rotulo: 'Nível de formação', nome: 'nivel', valor: formacao.nivel || '', opcoes: [{ valor: '', rotulo: 'Escolha' }, ...NIVEIS_DE_FORMACAO.map((n) => ({ valor: n, rotulo: primeiraMaiuscula(n) }))], erro: erroDe(erros, 'formacao.nivel') })}
    ${campoComVoz({ rotulo: 'Curso (opcional)', nome: 'curso', valor: formacao.curso, maximo: LIMITES.curso, exemplo: 'Ex.: técnico em edificações', erro: erroDe(erros, 'formacao.curso') })}`;
}

function passoRegistro(c, erros, base) {
  const permitidos = conselhosDasProfissoes(c.profissoes, base.lista);
  const r = c.registro || {};
  return html`${nota({ tipo: 'info', texto: `O app não confere registro. No perfil, ele aparece como "${TEXTO_DO_REGISTRO}".` })}
    ${campo({ tipo: 'select', rotulo: 'Conselho', nome: 'conselho', valor: r.conselho || permitidos[0] || '', opcoes: permitidos.map((x) => ({ valor: x, rotulo: x })), erro: erroDe(erros, 'registro.conselho') })}
    ${campo({ rotulo: 'Número do registro (opcional)', nome: 'numero', valor: r.numero, maximo: LIMITES.registro, dica: 'Se não quiser informar agora, deixe em branco.', erro: erroDe(erros, 'registro.numero') || erroDe(erros, 'registro') })}
    ${campo({ tipo: 'select', rotulo: 'Estado do registro', nome: 'ufDoRegistro', valor: r.uf || c.uf || '', opcoes: [{ valor: '', rotulo: 'Escolha' }, ...UFS.map((uf) => ({ valor: uf, rotulo: uf }))], erro: erroDe(erros, 'registro.uf') })}`;
}

function passoOnde(c, erros) {
  return html`${campo({ tipo: 'select', rotulo: 'Estado', nome: 'uf', valor: c.uf || '', opcoes: [{ valor: '', rotulo: 'Escolha' }, ...ESTADOS.map((e) => ({ valor: e.uf, rotulo: e.nome }))], erro: erroDe(erros, 'uf') })}
    ${campoComVoz({ tipo: 'textarea', rotulo: 'Cidades que você atende', nome: 'cidades', valor: (c.cidades || []).join(', '), linhas: 2, maximo: LIMITES.cidades * (LIMITES.cidade + 2), dica: `Separe por vírgula. Até ${LIMITES.cidades} cidades.`, erro: erroDe(erros, 'cidades') })}`;
}

function passoComo(c, erros, base) {
  const jeitos = new Set(jeitosDoCadastro(c, base.rede));
  const daRede = jeitosDaRede(base.rede);
  const comEmpresa = daRede.filter((j) => j.empresa === true).map((j) => j.id);
  // Com "Empresa" marcado, aparecem logo abaixo o nome da empresa e o tamanho da equipe (css/profissional.css, pelo
  // :has do "Empresa" marcado; nada fica atrás de outro toque).
  return html`<fieldset class="prof-jeitos-trabalho pilha-p" data-jeitos>
      <legend class="campo-rotulo">Marque um ou mais</legend>
      ${erroDe(erros, 'jeitos') ? html`<p class="campo-erro" data-erro-jeitos>${erroDe(erros, 'jeitos')}</p>` : ''}
      <div class="prof-opcoes">${daRede.map((j) => html`<label class="campo campo-marca prof-opcao" data-jeito="${j.id}"><input type="checkbox" name="jeito-${j.id}"${j.empresa === true ? html` data-com-empresa` : ''}${jeitos.has(j.id) ? html` checked` : ''}><span>${j.nome}</span></label>`)}</div>
    </fieldset>
    ${comEmpresa.length ? html`<div class="prof-empresa pilha-p" data-empresa>
      ${campo({ rotulo: 'Nome da empresa', nome: 'nomeDaEmpresa', valor: c.nomeDaEmpresa, maximo: LIMITES.empresa, erro: erroDe(erros, 'nomeDaEmpresa') || erroDe(erros, 'temEmpresa') })}
      ${campo({ tipo: 'select', rotulo: 'Tamanho da equipe (opcional)', nome: 'equipe', valor: c.equipe || '', opcoes: [{ valor: '', rotulo: 'Não dizer' }, ...tamanhosDeEquipeDaRede(base.rede).map((t) => ({ valor: t.id, rotulo: t.nome }))], erro: erroDe(erros, 'equipe') })}
    </div>` : ''}`;
}

function linhaDeCobranca(i, cob, rede, erros, total) {
  const forma = (rede.formasDeCobrar || []).find((f) => f.id === (cob && cob.forma));
  const pct = Boolean(forma && forma.valor === 'percentual');
  const min = cob ? (pct ? cob.percentual : cob.valorMin) : null;
  const max = cob ? (pct ? cob.percentualMax : cob.valorMax) : null;
  const pre = `cobrancas.${i}`;
  return html`<fieldset class="prof-linha" data-linha="${i}">
    <legend>Jeito ${i + 1}</legend>
    ${campo({ tipo: 'select', rotulo: 'Forma de cobrar', nome: `forma-${i}`, valor: (cob && cob.forma) || '', opcoes: [{ valor: '', rotulo: 'Escolha' }, ...(rede.formasDeCobrar || []).map((f) => ({ valor: f.id, rotulo: f.nome }))], erro: erroDe(erros, `${pre}.forma`) })}
    <div class="grade-2">
      ${campo({ rotulo: pct ? 'Percentual (ou de)' : 'Valor em reais (ou de)', nome: `min-${i}`, valor: valorParaCampo(min, pct), modo: 'decimal', maximo: 16, erro: erroDe(erros, `${pre}.valorMin`) || erroDe(erros, `${pre}.percentual`) })}
      ${campo({ rotulo: 'até (se for faixa)', nome: `max-${i}`, valor: max === min ? '' : valorParaCampo(max, pct), modo: 'decimal', maximo: 16, erro: erroDe(erros, `${pre}.valorMax`) || erroDe(erros, `${pre}.percentualMax`) })}
    </div>
    ${pct ? '' : campo({ tipo: 'checkbox', rotulo: 'É a partir deste valor (pode ser mais)', nome: `apartir-${i}`, marcado: Boolean(cob && cob.aCombinar !== true && cob.valorMin != null && cob.valorMax == null) })}
    ${campo({ tipo: 'checkbox', rotulo: 'A combinar (depende do serviço)', nome: `combinar-${i}`, marcado: Boolean(cob && cob.aCombinar === true) })}
    ${campo({ rotulo: 'Observação (opcional)', nome: `obs-${i}`, valor: cob && cob.observacao, maximo: LIMITES.observacao, exemplo: 'Ex.: reboco, só mão de obra', erro: erroDe(erros, `${pre}.observacao`) })}
    ${total > 1 ? botao({ rotulo: 'Tirar este jeito', acao: 'tirar-linha', tipo: 'texto', icone: 'lixeira', dados: { i } }) : ''}
  </fieldset>`;
}

function marcaDaLeitura(leitura) {
  if (!leitura) return '';
  const avisos = (leitura.avisos || []).filter(Boolean);
  return html`<div class="pilha-p" data-leitura="${leitura.origem}">
    ${leitura.origem === 'ia' ? marcaLidoPelaIA() : html`<p class="mudo pequeno" data-linha-das-regras>${leitura.avisoDaIA ? `${leitura.avisoDaIA} ` : ''}${LINHA_DAS_REGRAS}</p>`}
    ${leitura.nada ? nota({ tipo: 'alerta', texto: 'Não achei no texto um jeito de cobrar com valor. Preencha os campos.' }) : ''}
    ${avisos.map((t) => html`<p class="mudo pequeno" data-aviso-da-leitura>${t}</p>`)}
  </div>`;
}

function passoCobranca(c, erros, base, r, iaLigada) {
  const cobrancas = c.cobrancas || [];
  const linhas = Math.max(1, Math.min(MAXIMO_DE_LINHAS, r.linhas || cobrancas.length || 1));
  return html`<div class="prof-cobranca-jeitos">
    <section class="prof-jeito pilha-p" data-jeito-texto>
      <h3>Escreva ou fale como você cobra</h3>
      ${campoComVoz({ tipo: 'textarea', nome: 'textoDaCobranca', rotulo: 'Como você cobra', valor: r.textoDaCobranca, linhas: 4, maximo: LIMITES.texto, exemplo: 'Ex.: cobro 250 a diária; reboco 45 o metro; projeto a partir de 3 mil' })}
      ${iaLigada ? linhaDePrivacidade() : ''}
      ${botao({ rotulo: 'Preencher os campos', acao: 'ler-cobranca', tipo: 'secundario', icone: 'lapis' })}
      <div data-pensando></div>
    </section>
    <section class="prof-jeito pilha-p" data-jeito-campos>
      <h3>Pelos campos</h3>
      ${marcaDaLeitura(r.leitura)}
      ${erroDe(erros, 'cobrancas') && !erros.some((e) => /^cobrancas\.\d/.test(e.campo)) ? html`<p class="campo-erro" data-erro-cobrancas>${erroDe(erros, 'cobrancas')}</p>` : ''}
      <p class="mudo pequeno">Na forma "% da obra", escreva só o número (10 para 10%).</p>
      ${Array.from({ length: linhas }, (_, i) => linhaDeCobranca(i, cobrancas[i], base.rede, erros, linhas))}
      ${linhas < MAXIMO_DE_LINHAS ? botao({ rotulo: 'Mais um jeito de cobrar', acao: 'mais-linha', tipo: 'secundario', icone: 'mais' }) : ''}
    </section>
  </div>`;
}

function contasDoPreco(centavos, base) {
  const contas = contasDaConsulta(centavos, base);
  if (!contas) return html`<p class="mudo pequeno">Escreva o preço para ver quanto o cliente paga e quanto você recebe.</p>`;
  const consulta = (base.rede && base.rede.consulta) || {};
  const doApp = centavos - contas.parte;
  const percentualDoApp = 100 - contas.percentual;
  const dias = Number.isInteger(consulta.diasParaLiberar) ? consulta.diasParaLiberar : null;
  return html`<p data-tijolos-da-consulta>O cliente paga ${dinheiro(centavos)} (${tijolosComIcone(contas.tijolos)})</p>
    <p data-parte-do-profissional>Você recebe ${dinheiro(contas.parte)} por consulta (${contas.percentual}%); o app fica com ${dinheiro(doApp)} (${percentualDoApp}%).</p>
    ${dias ? html`<p class="mudo pequeno" data-liberacao-da-consulta>O valor fica a liberar por ${dias} dias depois da consulta; depois, fica disponível para saque.</p>` : ''}`;
}

/** A duração da consulta, da configuração da rede (dados/rede.json). */
function duracaoDaConsulta(base) {
  const d = base && base.rede && base.rede.consulta && base.rede.consulta.duracaoMin;
  return Number.isInteger(d) && d > 0 ? d : 30;
}

function passoConsulta(c, erros, base) {
  const agenda = Array.isArray(c.agenda) ? c.agenda : [];
  const doDia = (d) => agenda.find((h) => h && h.diaDaSemana === d) || null;
  const duracao = duracaoDaConsulta(base);
  return html`${campo({ rotulo: `Preço da consulta de ${duracao} minutos, em reais`, nome: 'preco', valor: valorParaCampo(c.precoDaConsulta, false), modo: 'decimal', maximo: 12, exemplo: 'Ex.: 80', dica: 'Deixe em branco se não dá consulta online.', erro: erroDe(erros, 'precoDaConsulta') })}
    <div class="prof-contas pilha-p" data-contas aria-live="polite">${contasDoPreco(c.precoDaConsulta, base)}</div>
    <fieldset class="prof-agenda pilha-p" data-agenda>
      <legend>Agenda da semana</legend>
      <p class="mudo pequeno">Marque os dias e o horário em que você atende. Cada consulta tem ${duracao} minutos.</p>
      ${erroDe(erros, 'agenda') ? html`<p class="campo-erro" data-erro-agenda>${erroDe(erros, 'agenda')}</p>` : ''}
      ${DIAS_DA_SEMANA.map((nome, d) => {
        const h = doDia(d);
        return html`<div class="prof-dia" data-dia="${d}">
          ${campo({ tipo: 'checkbox', rotulo: nome, nome: `dia-${d}`, marcado: Boolean(h) })}
          <div class="grade-2 prof-dia-horas">
            ${campo({ tipo: 'time', rotulo: 'Das', nome: `inicio-${d}`, valor: h ? h.inicio : '09:00' })}
            ${campo({ tipo: 'time', rotulo: 'Até', nome: `fim-${d}`, valor: h ? h.fim : '12:00' })}
          </div>
        </div>`;
      })}
    </fieldset>
    ${campo({ tipo: 'checkbox', rotulo: 'Ficar online agora: aceitar consulta na hora', nome: 'online', marcado: c.online === true })}`;
}

function passoPortfolio(c, erros, urls) {
  const fotos = Array.isArray(c.portfolio) ? c.portfolio : [];
  return html`<p class="mudo">Até ${PORTFOLIO.maximo} fotos de trabalhos seus. Cada foto fica menor, como as fotos da obra.</p>
    <p class="mudo pequeno" data-antes-de-publicar>${TEXTOS.antesDePublicar}</p>
    ${erroDe(erros, 'portfolio') ? html`<p class="campo-erro">${erroDe(erros, 'portfolio')}</p>` : ''}
    ${fotos.length < PORTFOLIO.maximo ? html`<div class="lado">
      ${botao({ rotulo: 'Tirar foto', acao: 'foto-camera', tipo: 'secundario', icone: 'camera' })}
      ${botao({ rotulo: 'Escolher fotos', acao: 'foto-galeria', tipo: 'secundario', icone: 'mais' })}
    </div>` : ''}
    <p class="mudo pequeno" data-contagem-fotos>${fotos.length} de ${PORTFOLIO.maximo} fotos</p>
    <ul class="prof-fotos">${fotos.map((f, i) => html`<li class="prof-foto" data-foto="${i}">
      ${urls[i] ? html`<img src="${urls[i]}" alt="Foto ${i + 1} do seu trabalho" loading="lazy">` : html`<p class="mudo pequeno">Foto não encontrada neste aparelho.</p>`}
      ${campo({ rotulo: `Legenda da foto ${i + 1}`, nome: `legenda-${i}`, valor: f.legenda, maximo: PORTFOLIO.legenda, erro: erroDe(erros, `portfolio.${i}`) })}
      ${botao({ rotulo: 'Tirar esta foto', acao: 'tirar-foto', tipo: 'texto', icone: 'lixeira', dados: { i } })}
    </li>`)}</ul>`;
}

function passoAceite(c, erros, base, urls) {
  return html`${campo({ tipo: 'checkbox', rotulo: TEXTOS.aceite, nome: 'aceiteReferencia', marcado: c.aceiteReferencia === true })}
    <p class="mudo pequeno" data-explica-aceite>${TEXTOS.explicaAceite}</p>
    ${secao('Como o cliente vê o seu perfil', cartaoDoPerfil(perfilParaMostrar(c, base), { fotos: urls }))}`;
}

// ───────────────────────── leitura de cada passo ─────────────────────────

/** Põe no cadastro o que o formulário do passo tem (sem conferir). Devolve os erros de leitura (valor ilegível). */
function lerPasso(r, valores, base) {
  const c = r.cadastro;
  switch (r.passo) {
    case 'nome':
      c.nome = valores.nome || '';
      c.especialidade = valores.especialidade || '';
      return [];
    case 'profissoes': {
      c.profissoes = base.lista.filter((p) => valores[`prof-${p.id}`] === true).map((p) => p.id);
      c.outraProfissao = typeof valores.outraProfissao === 'string' ? valores.outraProfissao.replace(/\s+/g, ' ').trim() : outraProfissaoDe(c);
      const permitidos = conselhosDasProfissoes(c.profissoes, base.lista);
      if (!permitidos.length) c.registro = null;
      else if (c.registro && !permitidos.includes(c.registro.conselho)) c.registro = { ...c.registro, conselho: permitidos[0] };
      return [];
    }
    case 'formacao':
      c.formacao = { nivel: valores.nivel || '', curso: valores.curso || '' };
      return [];
    case 'registro':
      c.registro = valores.numero ? { conselho: valores.conselho || '', numero: valores.numero, uf: valores.ufDoRegistro || '' } : null;
      return [];
    case 'onde':
      c.uf = valores.uf || '';
      c.cidades = lerCidades(valores.cidades);
      return [];
    case 'como':
      aplicarJeitos(c, jeitosDaRede(base.rede).map((j) => j.id).filter((id) => valores[`jeito-${id}`] === true), base.rede, {
        nomeDaEmpresa: valores.nomeDaEmpresa || '',
        equipe: valores.equipe || '',
      });
      return [];
    case 'cobranca': {
      r.textoDaCobranca = typeof valores.textoDaCobranca === 'string' ? valores.textoDaCobranca : r.textoDaCobranca;
      const lidas = lerCobrancas(valores, r.linhas || 1, base.rede);
      c.cobrancas = lidas.cobrancas;
      return lidas.erros;
    }
    case 'consulta': {
      const preco = lerValorDaCobranca(valores.preco, false);
      c.precoDaConsulta = preco.valor;
      c.agenda = lerAgenda(valores);
      c.online = valores.online === true;
      return preco.erro ? [{ campo: 'precoDaConsulta', texto: preco.erro }] : [];
    }
    case 'portfolio':
      c.portfolio = (c.portfolio || []).map((f, i) => ({ ...f, legenda: typeof valores[`legenda-${i}`] === 'string' ? valores[`legenda-${i}`] : f.legenda }));
      return [];
    case 'aceite':
      c.aceiteReferencia = valores.aceiteReferencia === true;
      return [];
    default:
      return [];
  }
}

// ───────────────────────── a tela ─────────────────────────

export async function renderCadastro(ctx) {
  garantirEstilo();
  const porta = podeMexer(ctx);
  if (!porta.ok) return recusado(porta.texto);
  const base = await bases();
  const conta = ctx.conta;
  const existente = await cadastroDaConta(conta.id);
  const guardado = lerRascunho(conta.id);
  const r = guardado || rascunhoNovo(conta, existente);
  if (!Array.isArray(r.cadastro.portfolio)) r.cadastro.portfolio = [];
  const continuando = Boolean(guardado);
  let erros = [];
  let estadoDaIA = { ligada: false };
  try {
    estadoDaIA = await ia.estado();
  } catch {
    estadoDaIA = { ligada: false };
  }
  const contexto = { profissoes: base.profissoes, rede: base.rede, valorDoTijolo: base.valorDoTijolo };

  const guardar = () => gravarRascunho(conta.id, r);

  async function enderecosDasFotos() {
    const urls = [];
    for (const f of r.cadastro.portfolio) urls.push(f && f.arquivo ? await dados.enderecoDoArquivo(f.arquivo) : null);
    return urls;
  }

  async function desenhar({ rolar = false, focarEm = null } = {}) {
    const passos = passosDoCadastro(r.cadastro, base.lista);
    if (!passos.includes(r.passo)) r.passo = passos.find((p) => PASSOS.indexOf(p) > PASSOS.indexOf(r.passo)) || passos[passos.length - 1];
    const n = passos.indexOf(r.passo) + 1;
    const ultimo = n === passos.length;
    const c = r.cadastro;
    const urls = ['portfolio', 'aceite'].includes(r.passo) ? await enderecosDasFotos() : [];
    let corpo;
    if (r.passo === 'nome') corpo = passoNome(c, erros);
    else if (r.passo === 'profissoes') corpo = passoProfissoes(c, erros, base);
    else if (r.passo === 'formacao') corpo = passoFormacao(c, erros);
    else if (r.passo === 'registro') corpo = passoRegistro(c, erros, base);
    else if (r.passo === 'onde') corpo = passoOnde(c, erros);
    else if (r.passo === 'como') corpo = passoComo(c, erros, base);
    else if (r.passo === 'cobranca') corpo = passoCobranca(c, erros, base, r, estadoDaIA.ligada === true);
    else if (r.passo === 'consulta') corpo = passoConsulta(c, erros, base);
    else if (r.passo === 'portfolio') corpo = passoPortfolio(c, erros, urls);
    else corpo = passoAceite(c, erros, base, urls);
    ctx.mostrar(html`<div class="pilha prof-cadastro" data-cadastro data-passo="${r.passo}">
      ${progresso({ valor: Math.round((n / passos.length) * 100), rotulo: `Passo ${n} de ${passos.length}`, detalhe: `${n} de ${passos.length}` })}
      <h2 class="prof-passo-titulo" data-titulo-do-passo>${TITULOS_DOS_PASSOS[r.passo]}</h2>
      ${n === 1 ? html`<p class="explica" data-sem-custo>${TEXTOS.semCusto}</p>` : ''}
      ${n === 1 && continuando ? html`<div class="lado" data-continuando><p class="mudo pequeno">Você tinha um cadastro começado neste aparelho.</p>${botao({ rotulo: 'Começar de novo', acao: 'recomecar', tipo: 'texto' })}</div>` : ''}
      <form class="pilha" data-acao="continuar" data-form-passo novalidate>
        ${corpo}
        ${acaoPrincipal(html`<div class="prof-passos-botoes">
          ${n > 1 ? botao({ rotulo: 'Voltar', acao: 'voltar-passo', tipo: 'secundario', icone: 'voltar' }) : botao({ rotulo: 'Sair', href: '#profissional', tipo: 'secundario' })}
          ${botao({ rotulo: ultimo ? 'Gravar meu cadastro' : 'Continuar', envia: true, dados: { continuar: ultimo ? 'gravar' : 'seguir' } })}
        </div>`)}
      </form>
    </div>`);
    ligarDoPasso();
    if (rolar && typeof window !== 'undefined') window.scrollTo(0, 0);
    const alvo = focarEm ? ctx.raiz.querySelector(focarEm) : (erros.length ? ctx.raiz.querySelector('[aria-invalid="true"], .campo-erro') : null);
    if (alvo) {
      if (typeof alvo.scrollIntoView === 'function') alvo.scrollIntoView({ block: 'center' });
      if (alvo.matches('input, select, textarea')) focar(alvo);
    }
  }

  // Os ouvintes que não são toque (busca de profissão, preço da consulta): ligados a cada desenho, soltos ao sair.
  let soltar = [];
  ctx.aoSair(() => soltar.forEach((f) => f()));
  function ouvir(el, evento, fn) {
    if (!el) return;
    el.addEventListener(evento, fn);
    soltar.push(() => el.removeEventListener(evento, fn));
  }

  function ligarDoPasso() {
    soltar.forEach((f) => f());
    soltar = [];
    const raiz = ctx.raiz;
    if (r.passo === 'profissoes') {
      const busca = raiz.querySelector('[data-busca-profissao]');
      const filtrar = () => {
        const q = busca.value;
        const t = normalizar(q).trim();
        const achados = t ? new Set(profissoesDoTexto(q, base.lista).ids) : null;
        let visiveis = 0;
        for (const el of raiz.querySelectorAll('[data-profissao]')) {
          const marcado = el.querySelector('input').checked;
          const mostra = !t || marcado || achados.has(el.dataset.profissao) || el.dataset.busca.includes(t);
          el.hidden = !mostra;
          if (mostra) visiveis += 1;
        }
        for (const g of raiz.querySelectorAll('[data-grupo]')) g.hidden = ![...g.querySelectorAll('[data-profissao]')].some((x) => !x.hidden);
        const nada = raiz.querySelector('[data-nada-achado]');
        if (nada) nada.hidden = visiveis > 0;
      };
      ouvir(busca, 'input', filtrar);
      const outra = raiz.querySelector('input[name="outraProfissao"]');
      const contar = () => {
        const n = raiz.querySelectorAll('[data-profissao] input:checked').length + (outra && outra.value.trim() ? 1 : 0);
        const el = raiz.querySelector('[data-escolhidas]');
        if (el) el.textContent = n ? `${n} escolhida${n > 1 ? 's' : ''} (até ${LIMITES.profissoes}).` : `Escolha uma ou mais, até ${LIMITES.profissoes}.`;
      };
      ouvir(raiz.querySelector('[data-form-passo]'), 'change', contar);
      ouvir(outra, 'input', contar);
      contar();
    }
    if (r.passo === 'consulta') {
      const preco = raiz.querySelector('input[name="preco"]');
      const lugar = raiz.querySelector('[data-contas]');
      ouvir(preco, 'input', () => {
        const lido = lerValorDaCobranca(preco.value, false);
        lugar.innerHTML = contasDoPreco(lido.valor, contexto).toString();
      });
    }
  }

  function valoresDe(el) {
    const form = el instanceof HTMLFormElement ? el : (el && el.closest('form')) || ctx.raiz.querySelector('[data-form-passo]');
    return form ? lerFormulario(form) : {};
  }

  /** Guarda o que está na tela do passo (sem conferir) e o rascunho. */
  function guardarTela(el) {
    const lidos = lerPasso(r, valoresDe(el), base);
    guardar();
    return lidos;
  }

  async function gravarCadastro() {
    const conf = conferirCadastroInteiro(r.cadastro, contexto);
    if (!conf.ok) {
      erros = conf.erros;
      if (conf.passo) r.passo = conf.passo;
      guardar();
      await desenhar({ rolar: true });
      aviso('Falta acertar um passo do cadastro.', { tipo: 'erro' });
      return;
    }
    const porta2 = podeMexer(ctx);
    if (!porta2.ok) {
      aviso(porta2.texto, { tipo: 'erro' });
      return;
    }
    const atual = await cadastroDaConta(conta.id);
    const doc = { ...copia(r.cadastro), conta: conta.id };
    if (atual) doc.id = atual.id;
    else delete doc.id;
    await dados.gravar(COLECOES.cadastro, doc);
    apagarRascunho(conta.id);
    aviso(atual ? 'Cadastro atualizado.' : 'Cadastro gravado.', { tipo: 'ok' });
    ctx.ir('profissional');
  }

  ctx.acoes({
    continuar: async (form, evento, valores) => {
      const deLeitura = lerPasso(r, valores, base);
      r.leitura = null; // a pessoa conferiu: a marca "lido pela IA" sai
      erros = [...deLeitura, ...errosDoPasso(r.passo, r.cadastro, contexto)];
      if (deLeitura.length || erros.length) {
        guardar();
        await desenhar();
        return;
      }
      if (r.passo === 'cobranca') r.linhas = Math.max(1, r.cadastro.cobrancas.length);
      const passos = passosDoCadastro(r.cadastro, base.lista);
      const seguinte = passoSeguinte(r.passo, passos);
      if (!seguinte) {
        await gravarCadastro();
        return;
      }
      r.passo = seguinte;
      erros = [];
      guardar();
      await desenhar({ rolar: true });
    },
    'voltar-passo': async (el) => {
      guardarTela(el);
      const passos = passosDoCadastro(r.cadastro, base.lista);
      r.passo = passoAnterior(r.passo, passos) || passos[0];
      erros = [];
      guardar();
      await desenhar({ rolar: true });
    },
    recomecar: async () => {
      const novo = rascunhoNovo(conta, existente);
      Object.assign(r, novo);
      erros = [];
      apagarRascunho(conta.id);
      await desenhar({ rolar: true });
    },
    // "Não está na lista": o que a pessoa procurou vira a "Outra profissão" (ela confere antes de continuar).
    'usar-busca': () => {
      const busca = ctx.raiz.querySelector('[data-busca-profissao]');
      const outra = ctx.raiz.querySelector('input[name="outraProfissao"]');
      if (!busca || !outra) return;
      outra.value = busca.value.replace(/\s+/g, ' ').trim().slice(0, LIMITES.outraProfissao);
      outra.dispatchEvent(new Event('input', { bubbles: true }));
      focar(outra);
    },
    'mais-linha': async (el) => {
      guardarTela(el);
      r.linhas = Math.min(MAXIMO_DE_LINHAS, Math.max(r.linhas || 1, r.cadastro.cobrancas.length) + 1);
      guardar();
      await desenhar({ focarEm: `select[name="forma-${r.linhas - 1}"]` });
    },
    'tirar-linha': async (el) => {
      const i = Number(el.dataset.i);
      const valores = valoresDe(el);
      const total = r.linhas || 1;
      const deslocados = {};
      for (const [chave, valor] of Object.entries(valores)) {
        const m = /^(forma|min|max|combinar|obs)-(\d+)$/.exec(chave);
        if (!m) {
          deslocados[chave] = valor;
          continue;
        }
        const j = Number(m[2]);
        if (j === i) continue;
        deslocados[`${m[1]}-${j > i ? j - 1 : j}`] = valor;
      }
      r.linhas = Math.max(1, total - 1);
      lerPasso(r, deslocados, base);
      guardar();
      await desenhar();
    },
    'ler-cobranca': async (el) => {
      guardarTela(el);
      const texto = String(r.textoDaCobranca || '').trim();
      if (!texto) {
        aviso('Escreva ou fale como você cobra primeiro.', { tipo: 'info' });
        return;
      }
      let leitura = null;
      let avisoDaIA = '';
      if (estadoDaIA.ligada) {
        const lugar = ctx.raiz.querySelector('[data-pensando]');
        const resposta = await ia.entenderCadastroProfissional(texto, {
          rede: base.rede,
          nomes: [r.cadastro.nome, conta.nome].filter(Boolean),
          registro: r.cadastro.registro,
          ...pensandoEm(lugar),
        });
        if (resposta.cancelado) return;
        if (resposta.ok) leitura = { origem: 'ia', cobrancas: resposta.cobrancas, avisos: resposta.aviso ? [resposta.aviso] : [] };
        else avisoDaIA = resposta.aviso || '';
        if (resposta.desligada) estadoDaIA = { ligada: false };
      }
      if (!leitura) {
        const lido = lerCobrancaDoTexto(texto, { rede: base.rede });
        leitura = { origem: 'regras', cobrancas: lido.cobrancas, avisos: [...lido.faltou.map((f) => f.texto), ...lido.duvidas.map((d) => d.texto)], avisoDaIA };
      }
      if (leitura.cobrancas.length) {
        r.cadastro.cobrancas = leitura.cobrancas.slice(0, MAXIMO_DE_LINHAS);
        r.linhas = r.cadastro.cobrancas.length;
      }
      r.leitura = { origem: leitura.origem, avisos: leitura.avisos, avisoDaIA: leitura.avisoDaIA || '', nada: !leitura.cobrancas.length };
      erros = [];
      guardar();
      await desenhar({ focarEm: '[data-jeito-campos]' });
    },
    'foto-camera': (el) => porFotos(el, { camera: true }),
    'foto-galeria': (el) => porFotos(el, { varios: true }),
    'tirar-foto': async (el) => {
      guardarTela(el);
      const i = Number(el.dataset.i);
      const foto = r.cadastro.portfolio[i];
      r.cadastro.portfolio.splice(i, 1);
      guardar();
      if (foto && foto.arquivo && !(existente && (existente.portfolio || []).some((f) => f.arquivo === foto.arquivo))) {
        await dados.apagarArquivo(foto.arquivo);
      }
      await desenhar();
    },
  });

  async function porFotos(el, o) {
    guardarTela(el);
    const escolha = await escolherArquivo({ aceita: 'image/*', camera: o.camera === true, varios: o.varios === true });
    const arquivos = (Array.isArray(escolha) ? escolha : [escolha]).filter(Boolean);
    if (!arquivos.length) return;
    const cabem = PORTFOLIO.maximo - r.cadastro.portfolio.length;
    if (arquivos.length > cabem) aviso(`Cabem só mais ${cabem} foto${cabem === 1 ? '' : 's'}.`, { tipo: 'info' });
    for (const arquivo of arquivos.slice(0, Math.max(0, cabem))) {
      if (!/^image\//.test(arquivo.type || '')) continue;
      const reduzida = await reduzirImagem(arquivo);
      const id = await dados.gravarArquivo(reduzida, { nome: 'portfolio' });
      r.cadastro.portfolio.push({ arquivo: id, legenda: '' });
    }
    guardar();
    await desenhar();
  }

  await desenhar();
  return undefined;
}
