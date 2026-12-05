// Tela de Configurações: conta, tema, backup, espaço usado, uso sem internet, tabela de preços (simulação),
// bloco Avançado (sincronização) e "apagar os dados".
// Faz parte da casca do app. O bloco Avançado só mostra o que js/servicos/sync.js oferece:
// a etapa da sincronização troca aquele serviço e completa o bloco aqui.

import * as dados from './dados.js';
import * as ui from './ui.js';
import * as sessao from './sessao.js';
import * as backup from './backup.js';
import { entregarArquivo } from './compartilhar.js';
import { estadoSemInternet, ir } from './app.js';
import * as aparelho from './aparelho.js';
import * as auth from './servicos/auth.js';
import * as sync from './servicos/sync.js';
import * as precos from './servicos/precos.js';

const { html } = ui;
const TEMAS = ['escuro', 'claro'];
const COR_DA_BARRA = { escuro: '#070A17', claro: '#F3F4FA' };

/** Tema em uso: 'escuro' (padrão) ou 'claro'. */
export function temaAtual() {
  const t = document.documentElement.getAttribute('data-tema');
  return TEMAS.includes(t) ? t : 'escuro';
}

/** Troca o tema e guarda a escolha neste aparelho. */
export function definirTema(tema) {
  const t = TEMAS.includes(tema) ? tema : 'escuro';
  document.documentElement.setAttribute('data-tema', t);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', COR_DA_BARRA[t]);
  dados.local.gravar('tema', t);
  return t;
}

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
      <p class="folha-texto">O backup leva todas as obras, pessoas, fotos e notas deste aparelho em um arquivo só. O nome do arquivo tem só a data.</p>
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
        const r = await entregarArquivo({ blob: pronto.blob, nome: pronto.nome, titulo: 'Backup do Guia de Obra Inteligente', avisar: false });
        if (r.como === 'compartilhado' || r.como === 'baixado') {
          backup.registrarBackupEntregue();
          f.fechar(true);
          ui.aviso(`Backup ${r.como === 'baixado' ? 'salvo' : 'enviado'}: ${pronto.registros} registros e ${pronto.arquivos} arquivos. Guarde em lugar seguro.`, { tipo: 'ok' });
        } else if (r.como === 'indisponivel') {
          // Nada foi guardado: a folha fica aberta, com o erro à vista.
          estado.innerHTML = html`<div data-backup-nao-saiu>${ui.nota({ tipo: 'perigo', titulo: 'O backup não foi salvo.', texto: 'Este aparelho não deixou salvar o arquivo aqui. Abra o app direto no navegador e tente de novo.' })}</div>`.toString();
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
        try {
          const r = await lido.aplicar();
          andamento.fechar();
          f.fechar(true);
          ui.aviso(`Backup importado: ${r.registros} registros e ${r.arquivos} arquivos.${r.comDefeito ? ` ${r.comDefeito} arquivos estavam com defeito e ficaram de fora.` : ''}`, { tipo: 'ok' });
          ir('inicio');
        } catch (erro) {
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
        await dados.apagarTudo();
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

async function blocoAvancado() {
  const [estado, cfg] = await Promise.all([sync.estado(), Promise.resolve(sync.configuracao())]);
  return html`
    <p data-sync-estado>${estado.texto}</p>
    ${ui.nota({ tipo: 'alerta', texto: 'Use só um servidor criado para este app.' })}
    <form class="pilha" data-acao="salvar-sync" novalidate>
      ${ui.campo({ rotulo: 'Endereço do servidor', nome: 'endereco', tipo: 'url', modo: 'url', valor: cfg.endereco, dica: 'Deixe vazio para guardar só neste aparelho.' })}
      ${ui.campo({ rotulo: 'Chave do servidor', nome: 'chave', tipo: 'password', completar: 'off', dica: cfg.temChave ? 'Já existe uma chave guardada.' : 'A chave fica só neste aparelho e não entra no backup.' })}
      ${ui.botao({ rotulo: 'Salvar e testar', envia: true, tipo: 'secundario', largo: true, desligado: !sync.implementada })}
      ${sync.implementada ? '' : html`<p class="mudo pequeno">A sincronização chega em uma próxima etapa. Por enquanto, tudo fica guardado só neste aparelho.</p>`}
    </form>`;
}

async function render(ctx) {
  const conta = ctx.conta;
  const tema = temaAtual();
  const perfis = (conta && Array.isArray(conta.perfis) ? conta.perfis : []).map((p) => ({ construir: 'vou construir', profissional: 'sou profissional' }[p] || p)).join(' e ');
  const [espaco, semInternet, tabela, avancado] = await Promise.all([blocoEspaco(), blocoSemInternet(), blocoPrecos(), blocoAvancado()]);

  ctx.mostrar(html`
    ${conta ? ui.secao('Conta', ui.cartao({
      conteudo: html`
        ${ui.linhaValor('Nome', conta.nome || 'Sem nome')}
        ${ui.linhaValor('Celular', ui.celular(conta.celular) || 'não informado')}
        ${perfis ? ui.linhaValor('Perfil', perfis) : ''}`,
      rodape: ui.botao({ rotulo: 'Sair da conta', acao: 'sair', tipo: 'secundario', icone: 'sair' }),
    })) : ui.nota({ tipo: 'info', texto: 'Você ainda não entrou. Daqui dá para importar um backup deste app e voltar de onde parou.' })}

    ${ui.secao('Aparência', html`<div class="opcoes grade-2" role="group" aria-label="Tema">
      <button class="opcao" type="button" data-acao="tema" data-tema-opcao="escuro" aria-pressed="${tema === 'escuro' ? 'true' : 'false'}">${ui.icone('lua')}<span class="opcao-texto"><span>Escuro</span></span></button>
      <button class="opcao" type="button" data-acao="tema" data-tema-opcao="claro" aria-pressed="${tema === 'claro' ? 'true' : 'false'}">${ui.icone('sol')}<span class="opcao-texto"><span>Claro</span></span></button>
    </div>`)}

    ${ui.secao('Backup', ui.cartao({
      conteudo: html`<p class="mudo">Guarde uma cópia de tudo em um arquivo, ou traga de volta uma cópia guardada.</p>`,
      rodape: html`${ui.botao({ rotulo: 'Exportar backup', acao: 'exportar', icone: 'baixar' })}${ui.botao({ rotulo: 'Importar backup', acao: 'importar', tipo: 'secundario' })}`,
    }))}

    ${ui.secao('Neste aparelho', ui.cartao({ conteudo: html`<div class="pilha">${blocoDoAparelho()}${semInternet}${espaco}</div>` }))}

    ${ui.secao('Tabela de preços', ui.cartao({ selos: [ui.selo('simulacao'), ui.selo('exemplo')], conteudo: html`<div class="pilha">${tabela}</div>` }))}

    <details class="recolhe" data-avancado>
      <summary>Avançado</summary>
      <div class="recolhe-corpo">
        <h3>Sincronização</h3>
        ${avancado}
      </div>
    </details>

    ${ui.secao('Apagar', ui.cartao({
      conteudo: html`<p class="mudo">Apaga as obras, pessoas, fotos e notas deste app, neste aparelho.</p>`,
      rodape: ui.botao({ rotulo: 'Apagar os dados', acao: 'apagar', tipo: 'perigo', icone: 'lixeira' }),
    }))}

    <p class="mudo pequeno centro">Guia de Obra Inteligente · VLR · versão de teste · <a href="#kit">mostruário</a></p>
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
    'salvar-sync': async (form, evento, valores) => {
      const r = await sync.configurar({ endereco: valores.endereco, chave: valores.chave });
      ui.aviso(r.ok ? 'Servidor guardado.' : 'A sincronização chega em uma próxima etapa.', { tipo: r.ok ? 'ok' : 'info' });
      if (r.ok) ctx.atualizar();
    },
  });
}

export const rotas = [
  // Pública: quem troca de aparelho importa o backup antes de entrar.
  { padrao: /^config$/, titulo: 'Configurações', simulado: false, exemplo: false, publica: true, render },
];
