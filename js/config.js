// Tela de Configurações: conta, tema, backup, espaço usado, uso sem internet, tabela de preços (simulação),
// bloco Avançado (sincronização) e "apagar os dados".
// Faz parte da casca do app. O bloco Avançado (sincronização) só fala com js/servicos/sync.js.

import * as dados from './dados.js';
import * as ui from './ui.js';
import * as sessao from './sessao.js';
import * as backup from './backup.js';
import * as marca from './marca.js';
import { blocoDaIA, acoesDoOutroLink } from './telas/link-ia.js';
import { entregarArquivo } from './compartilhar.js';
import { estadoSemInternet, ir, testeDaLojaLigado, marcarTesteDaLoja } from './app.js';
import { apagarDemonstracao } from './servicos/loja.js';
import * as aparelho from './aparelho.js';
import * as auth from './servicos/auth.js';
import { parteLigada, testeDoEspacoLigado, ligarTesteDoEspaco, desligarTesteDoEspaco, lerInstalacao, CHAVE_DO_TESTE_DO_ESPACO } from './instalacao.js';
import { NOME_DO_ESPACO } from './nucleo/comunidade-nome.js';
import * as sync from './servicos/sync.js';
import * as precos from './servicos/precos.js';

const { html } = ui;
const OPCOES_DE_TEMA = Object.freeze([
  { valor: 'claro', rotulo: 'Claro', icone: 'sol' },
  { valor: 'escuro', rotulo: 'Escuro', icone: 'lua' },
  { valor: 'sistema', rotulo: 'Igual ao celular', sub: 'Segue o claro ou o escuro do celular', icone: 'celular' },
]);

// Tema (cara nova, decisão do dono, 06/12/2026): claro, escuro ou igual ao celular ('sistema', o padrão). A escolha
// fica na chave local 'goi-tema'; lib/goi-tema.js aplica antes da primeira pintura e acompanha a troca do celular.
const TEMAS = ['claro', 'escuro', 'sistema'];
const COR_DA_BARRA = { claro: '#ECEAE6', escuro: '#151A1B' };

function escuroNoAparelho() {
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return false;
  }
}

/** Tema em uso na tela: 'claro' ou 'escuro'. */
export function temaAtual() {
  return document.documentElement.getAttribute('data-tema') === 'escuro' ? 'escuro' : 'claro';
}

/** A escolha guardada neste aparelho: 'claro', 'escuro' ou 'sistema' (igual ao celular; sem escolha, 'sistema'). */
export function escolhaDoTema() {
  const guardado = dados.local.ler('tema');
  return TEMAS.includes(guardado) ? guardado : 'sistema';
}

/** Troca o tema, guarda a escolha neste aparelho e devolve o tema em uso ('claro' ou 'escuro'). */
export function definirTema(escolha) {
  const e = TEMAS.includes(escolha) ? escolha : 'sistema';
  const t = e === 'sistema' ? (escuroNoAparelho() ? 'escuro' : 'claro') : e;
  document.documentElement.setAttribute('data-tema', t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', COR_DA_BARRA[t]);
  dados.local.gravar('tema', e);
  return t;
}

/** Dentro do Claude o uso sem internet não vale (sem service worker). */
export const TEXTO_SEM_INTERNET_NO_CLAUDE = 'O uso sem internet não vale neste link: aqui o app abre dentro do Claude. Para usar sem internet, abra o app sem IA.';

const AVISO_DO_BACKUP = 'Este arquivo contém CPF, chave Pix e fotos; guarde em lugar seguro.';

/**
 * Fluxo de exportar, em dois toques (o iPhone só aceita o compartilhamento logo depois de um toque):
 * 1. "Exportar backup" monta o arquivo; 2. com o arquivo pronto, "Enviar ou salvar" entrega.
 * A folha só fecha quando o arquivo foi entregue. Se o aparelho não deixou salvar, ela continua aberta com o erro.
 * @returns {Promise<boolean>} true se o arquivo foi entregue
 */
export async function fluxoExportar() {
  let pronto = null;
  const f = ui.folha({
    titulo: 'Guardar uma cópia',
    conteudo: html`
      ${ui.nota({ tipo: 'alerta', texto: AVISO_DO_BACKUP })}
      <p class="folha-texto">O backup leva todas as obras, pessoas, fotos e notas deste aparelho em um arquivo só.${parteLigada('rede') ? ' Leva também o seu cadastro de profissional, as consultas, as conversas e os recebimentos, que não vão na sincronização.' : ''} O nome do arquivo tem só a data.</p>
      <div data-estado-do-backup role="status"></div>
      <div class="folha-acoes">
        ${ui.botao({ rotulo: 'Exportar backup', acao: 'exportar', icone: 'baixar', largo: true })}
        ${ui.botao({ rotulo: 'Voltar', acao: 'fechar-folha', tipo: 'secundario', largo: true })}
      </div>`,
    acoes: {
      exportar: async (el) => {
        const estado = f.raiz.querySelector('[data-estado-do-backup]');
        el.disabled = true;
        estado.innerHTML = ui.nota({ tipo: 'info', texto: 'Montando o backup…' }).toString();
        try {
          pronto = await backup.exportar();
        } catch (erro) {
          console.error('Erro ao montar o backup:', erro);
          el.disabled = false;
          estado.innerHTML = ui.nota({ tipo: 'perigo', texto: 'Não deu para montar o backup. Tente de novo.' }).toString();
          return;
        }
        estado.innerHTML = ui.nota({ tipo: 'ok', texto: `Backup pronto: ${pronto.registros} registros e ${pronto.arquivos} arquivos.` }).toString();
        el.outerHTML = ui.botao({ rotulo: 'Enviar ou salvar o arquivo', acao: 'enviar', icone: 'compartilhar', largo: true }).toString();
        const enviar = f.raiz.querySelector('[data-acao=enviar]');
        if (enviar) enviar.focus({ preventScroll: true });
      },
      enviar: async () => {
        if (!pronto) return;
        const estado = f.raiz.querySelector('[data-estado-do-backup]');
        const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: `Backup do ${marca.NOME}`, avisar: false });
        if (r.como === 'compartilhado' || r.como === 'baixado') {
          backup.registrarBackupEntregue();
          f.fechar(true);
          ui.aviso(`Backup ${r.como === 'baixado' ? 'salvo' : 'enviado'}: ${pronto.registros} registros e ${pronto.arquivos} arquivos. Guarde em lugar seguro.`, { tipo: 'ok' });
        } else if (r.como === 'indisponivel') {
          // Nada foi guardado: a folha fica aberta, com o erro à vista.
          estado.innerHTML = html`<div data-backup-nao-saiu>${ui.nota({ tipo: 'perigo', titulo: 'O backup não foi salvo.', texto: r.texto || 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
        }
      },
    },
  });
  return (await f.fechada) === true;
}

/** Fluxo de importar: escolhe o arquivo, mostra o que tem dentro, pede confirmação e substitui tudo do app. */
export async function fluxoImportar() {
  const arquivo = await ui.escolherArquivo({ aceita: '.zip,application/zip' });
  if (!arquivo) return false;
  const lido = await backup.ler(arquivo);
  if (!lido.ok) {
    ui.aviso(lido.motivo, { tipo: 'erro' });
    return false;
  }
  const f = ui.folha({
    titulo: 'Importar este backup?',
    conteudo: html`
      <div>
        ${ui.linhaValor('Feito em', lido.geradoEm ? ui.dataHora(lido.geradoEm) : 'data não informada')}
        ${ui.linhaValor('Registros', String(lido.registros))}
        ${ui.linhaValor('Arquivos (fotos, notas…)', String(lido.arquivos))}
        ${ui.linhaValor('Tamanho', ui.tamanho(lido.tamanho))}
      </div>
      ${lido.ignorados ? ui.nota({ tipo: 'alerta', texto: `${lido.ignorados} registros do arquivo estão fora do formato e não serão importados.` }) : ''}
      ${lido.naoBatem ? html`<div data-backup-nao-bate="${lido.naoBatem}">${ui.nota({ tipo: 'alerta', titulo: 'Tijolos do app ou plano que não batem com a tabela do app.', texto: `${lido.naoBatem === 1 ? '1 lançamento' : `${lido.naoBatem} lançamentos`} deste backup não ${lido.naoBatem === 1 ? 'bate' : 'batem'} com a tabela de Tijolos do app. Pode ser um arquivo mexido fora do app, ou uma tabela que mudou depois do backup.` })}</div>` : ''}
      ${ui.nota({ tipo: 'perigo', texto: 'Importar troca tudo que está neste app, neste aparelho, pelo conteúdo do backup. Não dá para desfazer.' })}
      <div class="folha-acoes">
        ${ui.botao({ rotulo: 'Exportar o que tenho hoje antes', acao: 'antes', tipo: 'secundario', icone: 'baixar', largo: true })}
        ${ui.botao({ rotulo: 'Substituir tudo pelo backup', acao: 'importar', tipo: 'perigo', largo: true })}
        ${ui.botao({ rotulo: 'Desistir', acao: 'fechar-folha', tipo: 'texto', largo: true })}
      </div>`,
    acoes: {
      antes: () => fluxoExportar(),
      importar: async (el) => {
        el.disabled = true;
        const andamento = ui.aviso('Importando o backup…', { duracao: 0 });
        const teste = testeDoEspacoLigado();
        try {
          const r = await lido.aplicar();
          manterOTeste(teste);
          andamento.fechar();
          f.fechar(true);
          const mantidas = r.mantidas ? ` ${r.mantidas === 1 ? '1 consulta que já tinha terminado neste aparelho ficou' : `${r.mantidas} consultas que já tinham terminado neste aparelho ficaram`} como estava${r.mantidas === 1 ? '' : 'm'}.` : '';
          ui.aviso(`Backup importado: ${r.registros} registros e ${r.arquivos} arquivos.${r.comDefeito ? ` ${r.comDefeito} arquivos estavam com defeito e ficaram de fora.` : ''}${mantidas}`, { tipo: 'ok' });
          ir('inicio');
        } catch (erro) {
          manterOTeste(teste);
          andamento.fechar();
          el.disabled = false;
          console.error('Erro ao importar o backup:', erro);
          ui.aviso('Não deu para importar. O arquivo pode estar com defeito.', { tipo: 'erro' });
        }
      },
    },
  });
  return (await f.fechada) === true;
}

// ── O espaço da Comunidade (desenho da Comunidade, seções 2.8 e 4.2): a chave "Mostrar" (ou, com a instalação
// desligada e perfil criado neste aparelho, só "Meus dados") e o que ele guardou no aparelho.

const SEM_ESPACO = Object.freeze({ html: '', acoes: {} });

/**
 * O espaço tem por que aparecer nas Configurações? Ligado nesta instalação (o teste no aparelho já conta) ou com alguma
 * chave goi-comunidade-* guardada aqui (para "Meus dados" de quem já tem perfil). Sem nada disso, nenhum arquivo do
 * espaço é pedido (achado da junção D: o espaço desligado não faz pedido de rede).
 */
async function espacoTemPorQueAparecer() {
  try {
    if ((await lerInstalacao()).comunidade === true) return true;
  } catch {
    // sem a instalação: segue pelo que há no aparelho
  }
  return dados.local.chaves().some((k) => k.startsWith('goi-comunidade') && k !== CHAVE_DO_TESTE_DO_ESPACO);
}

/** As opções do espaço nas Configurações do app (nada quando ele não aparece nem tem perfil neste aparelho). */
async function opcoesDoEspaco() {
  if (!(await espacoTemPorQueAparecer())) return SEM_ESPACO;
  try {
    return await (await import('./telas/comunidade/config.js')).opcoesNoApp();
  } catch {
    return SEM_ESPACO;
  }
}

/**
 * Apaga o banco e as chaves do espaço neste aparelho (vale também com a instalação desligada) e o que a entrada dele
 * guardou na memória (a cidade e o rascunho do perfil). Nunca falha.
 */
async function apagarOEspacoDoAparelho() {
  try {
    await (await import('./servicos/comunidade.js')).apagarTudoDoAparelho();
    (await import('./telas/comunidade/entrar.js')).esquecerEntrada();
  } catch {
    // sem o espaço nesta cópia: nada a apagar
  }
}

// ── Teste do espaço só neste aparelho (pedido do dono, 07/12/2026; js/instalacao.js): quem abriu o app pelo link de
// teste vê aqui "Desligar o teste". Sem o teste ligado, nada disto aparece.

/**
 * "Apagar os dados" e "Importar backup" apagam as chaves locais do app. O teste ligado pelo link continua valendo até
 * a pessoa tocar em "Desligar o teste": quem apaga ou importa lê antes se o teste estava ligado e chama isto logo
 * depois, na mesma volta (sem espera no meio: o aviso de "apagar" dos dados redesenha a tela e fecha a folha).
 */
function manterOTeste(estavaLigado) {
  if (estavaLigado) ligarTesteDoEspaco();
}

/** O cartão do teste nas Configurações (só com o teste ligado neste aparelho). */
function blocoDoTeste() {
  if (!testeDoEspacoLigado()) return '';
  return ui.secao('Teste', ui.cartao({
    selos: [ui.selo('exemplo', 'exemplo')],
    conteudo: html`<p class="mudo" data-teste-do-espaco>O ${NOME_DO_ESPACO} está ligado para teste só neste aparelho. Tudo lá é exemplo e nada sai do aparelho.</p>`,
    rodape: ui.botao({ rotulo: 'Desligar o teste', acao: 'desligar-teste', tipo: 'secundario' }),
  }));
}

/** "Desligar o teste": apaga o que o espaço guardou neste aparelho e a marca do teste, e abre o app de novo, sem ele. */
async function desligarOTeste(el) {
  const ok = await ui.confirmar({ titulo: 'Desligar o teste?', texto: 'O que você fez no teste é apagado deste aparelho. As suas obras ficam como estão.', sim: 'Desligar', nao: 'Voltar' });
  if (!ok) return;
  if (el) el.disabled = true;
  await apagarOEspacoDoAparelho();
  desligarTesteDoEspaco();
  // A instalação é lida uma vez por partida: o app abre de novo na tela inicial, já sem o espaço.
  try {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  } catch {
    // sem histórico: abre de novo no mesmo endereço
  }
  location.reload();
}

/** Fluxo de apagar os dados: explica, oferece o backup e apaga só o que é deste app. */
export async function fluxoApagar() {
  const f = ui.folha({
    titulo: 'Apagar os dados deste aparelho?',
    conteudo: html`
      ${ui.nota({ tipo: 'perigo', texto: 'Apaga todas as obras, pessoas, fotos e notas guardadas neste app, neste aparelho. Não dá para desfazer.' })}
      <p class="folha-texto">Só os dados deste app são apagados. Depois você entra de novo, como na primeira vez.</p>
      <div class="folha-acoes">
        ${ui.botao({ rotulo: 'Exportar backup antes', acao: 'antes', tipo: 'secundario', icone: 'baixar', largo: true })}
        ${ui.botao({ rotulo: 'Apagar tudo', acao: 'apagar', tipo: 'perigo', icone: 'lixeira', largo: true })}
        ${ui.botao({ rotulo: 'Desistir', acao: 'fechar-folha', tipo: 'texto', largo: true })}
      </div>`,
    acoes: {
      antes: () => fluxoExportar(),
      apagar: async (el) => {
        el.disabled = true;
        // O espaço da Comunidade antes: o aviso de "apagar" dos dados redesenha a tela (e fecha esta folha) logo depois.
        const teste = testeDoEspacoLigado();
        await apagarOEspacoDoAparelho();
        await dados.apagarTudo();
        manterOTeste(teste);
        f.fechar(true);
        ui.aviso('Dados apagados deste aparelho.', { tipo: 'ok' });
      },
    },
  });
  return (await f.fechada) === true;
}

async function blocoEspaco() {
  const e = await dados.espaco();
  if (!e.disponivel) return html`<p class="mudo">Este navegador não informa o espaço usado.</p>`;
  const pontos = Math.round(e.fracao * 100);
  return html`
    ${ui.progresso({ valor: pontos, rotulo: 'Espaço usado', detalhe: `${ui.tamanho(e.usado)} de ${ui.tamanho(e.total)}` })}
    ${e.alerta ? ui.nota({ tipo: 'alerta', texto: 'O espaço do app passou de 60%. Faça um backup e apague obras antigas para liberar espaço.' }) : ''}
    <p class="mudo pequeno" data-protecao>${e.protegido ? 'O navegador prometeu não apagar estes dados sozinho.' : 'O navegador pode apagar estes dados se o aparelho ficar sem espaço. Faça backup de vez em quando.'}</p>`;
}

function blocoDoAparelho() {
  const quando = backup.ultimoBackup();
  return html`<div data-do-aparelho>
    ${ui.linhaValor('Instalado na tela inicial', aparelho.instalado() ? 'sim' : 'não')}
    ${ui.linhaValor('Último backup', quando ? ui.dataHora(quando) : 'nenhum feito neste aparelho')}
  </div>`;
}

async function blocoSemInternet() {
  const e = await estadoSemInternet();
  // Dentro do Claude o app não guarda a cópia para usar sem internet (o visor não deixa o service worker).
  if (e.noClaude) return html`<div data-sem-internet="no-claude">${ui.nota({ tipo: 'info', texto: TEXTO_SEM_INTERNET_NO_CLAUDE })}</div>`;
  if (e.pronto) return html`<div data-sem-internet="pronto">${ui.nota({ tipo: 'ok', texto: 'Pronto para usar sem internet.' })}</div>`;
  const texto = e.disponivel ? 'Abra uma vez com internet para o app ficar guardado no aparelho.' : 'Neste endereço o app só funciona com internet.';
  return html`<div data-sem-internet="${e.disponivel ? 'falta' : 'nao'}">${ui.nota({ tipo: 'alerta', texto })}</div>`;
}

function blocoPrecos() {
  // O mês só é conhecido aqui depois da primeira virada: a tabela de exemplo é lida só quando a pessoa toca no botão.
  const mes = dados.local.ler('precos-mes');
  return html`
    <p class="mudo">${typeof mes === 'string' ? `Mês de referência da tabela de exemplo: ${ui.mes(mes)}.` : 'Passa a tabela de preços de exemplo para o mês seguinte, para ver o orçamento das obras mudar.'}</p>
    ${ui.botao({ rotulo: 'Simular virada do mês da tabela', acao: 'virar-mes', tipo: 'secundario', largo: true })}`;
}

// ───────────────────────── Avançado: sincronização (js/servicos/sync.js) ─────────────────────────
// O endereço e a chave ficam só neste aparelho e não entram no backup. A chave nunca volta para a tela.
// A parte viva (situação da fila e botões) se redesenha sozinha quando a sincronização avisa que mudou.

function situacaoDoSync(estado) {
  const erro = estado.ligada && estado.ultimo && typeof estado.ultimo.erro === 'string' && estado.ultimo.erro ? estado.ultimo.erro : '';
  return html`
    <p data-sync-estado>${estado.texto}</p>
    <div>
      ${ui.linhaValor('Sincronização', estado.ligada ? 'ligada' : 'desligada')}
      ${estado.ligada ? ui.linhaValor('Na fila', estado.pendentes ? `${estado.pendentes} para enviar` : 'nada para enviar') : ''}
      ${estado.endereco ? ui.linhaValor('Último envio', estado.ultimoEnvio ? ui.dataHora(estado.ultimoEnvio) : 'nenhum ainda') : ''}
    </div>
    ${erro ? html`<div data-sync-erro>${ui.nota({ tipo: 'alerta', texto: erro })}</div>` : ''}`;
}

function marcaDosBotoes(estado) {
  return [estado.endereco ? 1 : 0, estado.temChave ? 1 : 0, estado.ligada ? 1 : 0].join('');
}

function botoesDoSync(estado) {
  const pronto = Boolean(estado.endereco && estado.temChave);
  return html`
    ${ui.botao({ rotulo: 'Testar o servidor', acao: 'testar-sync', tipo: 'secundario', largo: true, desligado: !pronto })}
    ${estado.ligada
      ? html`${ui.botao({ rotulo: 'Sincronizar agora', acao: 'sincronizar-agora', icone: 'recarregar', largo: true })}
        ${ui.botao({ rotulo: 'Desligar a sincronização', acao: 'desligar-sync', tipo: 'secundario', largo: true })}`
      : ui.botao({ rotulo: 'Ligar a sincronização', acao: 'ligar-sync', largo: true, desligado: !pronto })}
    ${pronto ? '' : html`<p class="mudo pequeno">Salve o endereço e a chave para testar e ligar.</p>`}`;
}

async function blocoAvancado() {
  const [estado, cfg] = await Promise.all([sync.estado(), Promise.resolve(sync.configuracao())]);
  return html`
    ${ui.nota({ tipo: 'alerta', texto: 'Use só um servidor criado para este app.' })}
    <div class="pilha" data-sync-vivo>
      <div class="pilha-p" data-sync-situacao role="status">${situacaoDoSync(estado)}</div>
      <div class="pilha-p" data-sync-botoes="${marcaDosBotoes(estado)}">${botoesDoSync(estado)}</div>
      <div data-sync-resposta></div>
    </div>
    <form class="pilha" data-acao="salvar-sync" novalidate>
      ${ui.campo({ rotulo: 'Endereço do servidor', nome: 'endereco', tipo: 'url', modo: 'url', valor: cfg.endereco, dica: 'Nesta versão, só o servidor de exemplo: http://localhost:8768 ou http://127.0.0.1:8768. Deixe vazio e salve para guardar só neste aparelho.' })}
      ${ui.campo({ rotulo: 'Chave do servidor', nome: 'chave', tipo: 'password', completar: 'off', dica: cfg.temChave ? 'Já existe uma chave guardada neste aparelho. Escreva outra só para trocar.' : 'A chave fica só neste aparelho e não entra no backup.' })}
      ${ui.botao({ rotulo: 'Salvar e testar', envia: true, tipo: 'secundario', largo: true })}
    </form>
    <p class="mudo pequeno">O servidor de exemplo guarda tudo na memória e não separa pessoas: quem tem a chave recebe tudo. Os dados das pessoas (contas, equipe, presenças, vales, pagamentos) e em nome de quem saem as notas não são enviados.</p>`;
}

/** Mostra a resposta de um botão do bloco, em texto simples. */
function respostaDoSync(raiz, tipo, texto) {
  const lugar = raiz.querySelector('[data-sync-resposta]');
  if (lugar) lugar.innerHTML = html`<div data-sync-resposta-tipo="${tipo}">${ui.nota({ tipo, texto })}</div>`.toString();
}

/** Redesenha só a parte viva do bloco (o formulário e o que a pessoa digitou ficam como estão). */
async function redesenharSync(raiz) {
  const vivo = raiz.querySelector('[data-sync-vivo]');
  if (!vivo) return;
  const estado = await sync.estado();
  const situacao = vivo.querySelector('[data-sync-situacao]');
  if (situacao) situacao.innerHTML = situacaoDoSync(estado).toString();
  const botoes = vivo.querySelector('[data-sync-botoes]');
  const marca = marcaDosBotoes(estado);
  if (botoes && botoes.dataset.syncBotoes !== marca) {
    botoes.dataset.syncBotoes = marca;
    botoes.innerHTML = botoesDoSync(estado).toString();
  }
}

/** Liga o bloco Avançado na tela: ações e redesenho quando a sincronização muda. */
function ligarAvancado(ctx) {
  const cancelar = sync.aoMudar(() => {
    redesenharSync(ctx.raiz).catch((erro) => console.warn('Não deu para mostrar a situação da sincronização:', erro));
  });
  ctx.aoSair(cancelar);
  const raiz = ctx.raiz;
  const testarAgora = async () => {
    const r = await sync.testar();
    respostaDoSync(raiz, r.ok ? 'ok' : 'alerta', r.texto);
    await redesenharSync(raiz);
    return r;
  };
  return {
    'salvar-sync': async (form, evento, valores) => {
      const r = await sync.configurar({ endereco: valores.endereco, chave: valores.chave });
      if (!r.ok) {
        respostaDoSync(raiz, 'alerta', r.texto || sync.TEXTOS.enderecoNaoLiberado);
        return;
      }
      const chave = form.querySelector('[name=chave]');
      if (chave) chave.value = '';
      const vivo = raiz.querySelector('[data-sync-bloco]');
      if (vivo) vivo.innerHTML = (await blocoAvancado()).toString();
      if (r.esquecido) {
        respostaDoSync(raiz, 'ok', 'Servidor esquecido. Tudo fica guardado só neste aparelho.');
        return;
      }
      if (!sync.configuracao().temChave) {
        respostaDoSync(raiz, 'alerta', sync.TEXTOS.faltaChave);
        return;
      }
      await testarAgora();
    },
    'testar-sync': () => testarAgora(),
    'ligar-sync': async () => {
      const r = await sync.configurar({ ligada: true });
      respostaDoSync(raiz, r.ok ? 'ok' : 'alerta', r.ok ? 'Sincronização ligada. A fila vai para o servidor agora.' : r.texto);
      await redesenharSync(raiz);
    },
    'desligar-sync': async () => {
      await sync.configurar({ ligada: false });
      respostaDoSync(raiz, 'info', 'Sincronização desligada. O que mudar daqui em diante fica guardado só neste aparelho.');
      await redesenharSync(raiz);
    },
    'sincronizar-agora': async () => {
      const r = await sync.sincronizar();
      if (r.ok) respostaDoSync(raiz, 'ok', `Pronto. Enviados: ${r.enviados}. Recebidos: ${r.recebidos}.`);
      else respostaDoSync(raiz, 'alerta', r.texto || 'A sincronização está desligada.');
      await redesenharSync(raiz);
    },
  };
}

async function render(ctx) {
  const conta = ctx.conta;
  const tema = escolhaDoTema();
  // O perfil só aparece quando a pessoa respondeu (a conta com celular escolhe na entrada). A conta só com o nome nasce
  // com o padrão "vou construir" sem ter sido perguntada: não mostra (conferência da junção A1, 07/12/2026).
  const perguntouPerfil = Boolean(conta && conta.celular);
  const perfis = (perguntouPerfil && Array.isArray(conta.perfis) ? conta.perfis : []).map((p) => ({ construir: 'vou construir', profissional: 'sou profissional' }[p] || p)).join(' e ');
  const [espaco, semInternet, tabela, avancado, daIA, doEspaco] = await Promise.all([blocoEspaco(), blocoSemInternet(), blocoPrecos(), blocoAvancado(), blocoDaIA(), opcoesDoEspaco()]);

  ctx.mostrar(html`
    ${conta ? ui.secao('Conta', ui.cartao({
      conteudo: html`
        ${ui.linhaValor('Nome', conta.nome || 'Sem nome')}
        ${ui.linhaValor('Celular', ui.celular(conta.celular) || 'não informado')}
        ${perfis ? ui.linhaValor('Perfil', perfis) : ''}`,
      rodape: ui.botao({ rotulo: 'Sair da conta', acao: 'sair', tipo: 'secundario', icone: 'sair' }),
    }), undefined, 'pessoa') : ui.nota({ tipo: 'info', texto: 'Você ainda não entrou. Daqui dá para importar um backup deste app e voltar de onde parou.' })}

    ${ui.secao('Aparência', html`<div class="opcoes" role="group" aria-label="Tema">
      ${OPCOES_DE_TEMA.map((o) => html`<button class="opcao" type="button" data-acao="tema" data-tema-opcao="${o.valor}" aria-pressed="${tema === o.valor ? 'true' : 'false'}">${ui.icone(o.icone)}<span class="opcao-texto"><span>${o.rotulo}</span>${o.sub ? html`<small>${o.sub}</small>` : ''}</span></button>`)}
    </div>`, undefined, 'sol')}

    ${ui.secao('IA', ui.cartao({ conteudo: daIA }), undefined, 'info')}

    ${ui.secao('Backup', ui.cartao({
      conteudo: html`<p class="mudo">Guarde uma cópia de tudo em um arquivo, ou traga de volta uma cópia guardada.</p>`,
      rodape: html`${ui.botao({ rotulo: 'Exportar backup', acao: 'exportar', icone: 'baixar' })}${ui.botao({ rotulo: 'Importar backup', acao: 'importar', tipo: 'secundario' })}`,
    }), undefined, 'baixar')}

    ${ui.secao('Neste aparelho', ui.cartao({ conteudo: html`<div class="pilha">${blocoDoAparelho()}${semInternet}${espaco}</div>` }), undefined, 'celular')}

    ${blocoDoTeste()}

    ${doEspaco.html}

    ${ui.secao('Tabela de preços', ui.cartao({ selos: [ui.selo('simulacao'), ui.selo('exemplo')], conteudo: html`<div class="pilha">${tabela}</div>` }), undefined, 'tabela')}

    <details class="recolhe" data-avancado>
      <summary>Avançado</summary>
      <div class="recolhe-corpo">
        <h3>Sincronização</h3>
        <div class="pilha" data-sync-bloco>${avancado}</div>
      </div>
    </details>

    ${testeDaLojaLigado() ? ui.secao('Teste da loja', ui.cartao({
      selos: ui.selo('exemplo', 'demonstração'),
      conteudo: html`<p class="mudo">A Loja do app está ligada só neste aparelho, em demonstração. Desligar apaga as lojas, o estoque, os pedidos e o saldo da demonstração.</p>`,
      rodape: ui.botao({ rotulo: 'Desligar o teste da loja', acao: 'desligar-teste-da-loja', tipo: 'secundario', icone: 'sacolaDeCompras' }),
    }), undefined, 'sacolaDeCompras') : ''}

    ${ui.secao('Apagar', ui.cartao({
      conteudo: html`<p class="mudo">Apaga as obras, pessoas, fotos e notas deste app, neste aparelho.</p>`,
      rodape: ui.botao({ rotulo: 'Apagar os dados', acao: 'apagar', tipo: 'perigo', icone: 'lixeira' }),
    }), undefined, 'lixeira')}

    <p class="mudo pequeno centro" data-rodape-config>${marca.ASSINATURA} · versão de teste</p>
  `);

  ctx.acoes({
    tema: (el) => {
      definirTema(el.dataset.temaOpcao);
      for (const b of ctx.raiz.querySelectorAll('[data-tema-opcao]')) b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
    },
    sair: async () => {
      const ok = await ui.confirmar({ titulo: 'Sair da conta?', texto: 'As obras continuam guardadas neste aparelho. Para voltar, entre do mesmo jeito: com o mesmo nome ou com o mesmo número.', sim: 'Sair', nao: 'Ficar' });
      if (ok) auth.sair();
    },
    exportar: () => fluxoExportar(),
    importar: () => fluxoImportar(),
    'desligar-teste-da-loja': async () => {
      const ok = await ui.confirmar({ titulo: 'Desligar o teste da loja?', texto: 'A loja some deste aparelho e os dados da demonstração saem. As compras que já entraram na obra continuam.', sim: 'Desligar', nao: 'Voltar' });
      if (!ok) return;
      apagarDemonstracao();
      marcarTesteDaLoja(false);
      ui.aviso('O teste da loja foi desligado.', { tipo: 'ok' });
      ctx.atualizar();
    },
    ...acoesDoOutroLink({ exportar: fluxoExportar }),
    apagar: async () => {
      if (await fluxoApagar()) ctx.ir('entrar');
    },
    'virar-mes': async () => {
      const r = await precos.simularViradaDoMes();
      if (r.ok) {
        ui.aviso(`Tabela de exemplo agora em ${ui.mes(r.para)}.`, { tipo: 'ok' });
        ctx.atualizar();
      } else {
        ui.aviso(r.motivo === 'ultimo-mes' ? 'A tabela de exemplo não tem um mês seguinte.' : 'A tabela de preços de exemplo ainda não foi carregada.', { tipo: 'info' });
      }
    },
    ...ligarAvancado(ctx),
    ...doEspaco.acoes,
    'desligar-teste': (el) => desligarOTeste(el),
  });
}

export const rotas = [
  // Pública: quem troca de aparelho importa o backup antes de entrar.
  { padrao: /^config$/, titulo: 'Configurações', simulado: false, exemplo: false, publica: true, render },
];
