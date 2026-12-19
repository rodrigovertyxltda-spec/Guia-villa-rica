// Casca do app: partida, roteador por hash, cabeçalho, barra de baixo da obra e a lista única
// das rotas e dos documentos simulados ou com dado de exemplo.
// O contrato para criar telas está no README, em "Como criar uma tela".

import * as dados from './dados.js';
import * as ui from './ui.js';
import * as sessao from './sessao.js';
import * as permissoes from './permissoes.js';
import * as acesso from './acesso.js';
import { lerInstalacao, parteLigada, conferirLinkDeTeste, usarGuardaDoTeste, ligarPorTeste } from './instalacao.js';
import * as conteudo from './conteudo.js';
import * as aparelho from './aparelho.js';
import { entrarSoComNome, modoServidor, entrouNoServidor, aoMudarServidor } from './servicos/auth.js';
import { nomeDoPapel } from './nucleo/papeis.js';
import { obraUsaExemplo } from './nucleo/orcamento.js';
import { emEstimativa, rotaNaFase, DEPOIS_DE_INICIAR } from './nucleo/fase.js';
import * as tempo from './tempo.js';
import './compartilhar.js'; // o texto para copiar quando o WhatsApp não abre dentro do Claude
import * as marca from './marca.js';
import * as sync from './servicos/sync.js';
import { simboloDaRota } from './grupos.js';
import { desenharAbas, rotaComAbas, quantosAvisosAgora } from './abas.js';

/** As telas que são a raiz de uma aba de baixo (sem voltar nem início no cabeçalho). */
const RAIZES_DAS_ABAS = Object.freeze(['avisos', 'obras', 'config']);
import { vigiarEtapas, lembrarEtapasDaObra } from './festa.js';
import { ligarPrumoNaNuvem } from './servicos/prumo-na-nuvem.js';
import { ligarPrecosNaNuvem } from './servicos/precos-na-nuvem.js';

const { html } = ui;

// O teste do espaço só neste aparelho (js/instalacao.js) guarda a marca dele pelas chaves locais do app. Fica aqui,
// antes de qualquer leitura da instalação: js/instalacao.js não importa nada.
usarGuardaDoTeste(dados.local);

/** Valor de `exemplo` da rota de obra cuja marca "preço de exemplo" depende da obra aberta. */
export const EXEMPLO_PELA_OBRA = 'obra';

/** Arquivos de js/telas/ que o app carrega, nesta ordem. Um arquivo com erro não derruba os outros. */
export const AREAS = Object.freeze([
  'inicio', 'entrar', 'obra', 'compras', 'mensagens', 'fotos', 'equipe', 'revisoes', 'pessoas',
  'fechamento', 'fiscal', 'documentos', 'vida', 'tijolos', 'casa', 'projetos', 'guias', 'consulta', 'cofre', 'mais', 'kit',
  'fontes', 'estilos', 'detalhar', 'assistente', 'boas-vindas', 'perfil', 'financiamento', 'termos', 'privacidade',
  'rede', 'consulta-online', 'profissional', 'loja', 'interage', 'nivel', 'cor-parede', 'portoes', 'portao-na-foto',
  // Prumo e crédito: as rotas existem sempre; as entradas (grupos e barra) só aparecem ligadas (js/telas/grupo.js).
  'prumo', 'credito',
  // O espaço da Comunidade: todas as rotas com parte 'comunidade'. Com a chave da instalação desligada o arquivo nem é
  // carregado (AREAS_COM_CHAVE): nenhuma rota é registrada e o endereço dá a tela "não encontrada" do app.
  'comunidade',
]);

/**
 * Áreas que só são carregadas com a parte ligada na instalação (área → parte de js/instalacao.js). Desligada, nada do
 * arquivo é baixado nem roda (desenho da Comunidade, seções 2.8 e 2.10).
 */
export const AREAS_COM_CHAVE = Object.freeze({ comunidade: 'comunidade' });

/** Abas da barra de baixo da obra. `areas`: arquivos de js/telas/ cujas rotas acendem a aba. */
export const ABAS_DA_OBRA = Object.freeze([
  { id: 'resumo', rotulo: 'Resumo', icone: 'placaDeObra', sufixo: '', areas: ['obra'] },
  { id: 'compras', rotulo: 'Compras', icone: 'caminhao', sufixo: '-compras', areas: ['compras'] },
  { id: 'fotos', rotulo: 'Fotos', icone: 'filme', sufixo: '-fotos', areas: ['fotos'] },
  { id: 'equipe', rotulo: 'Equipe', icone: 'turma', sufixo: '-equipe', areas: ['equipe'] },
  { id: 'mais', rotulo: 'Mais', icone: 'pontos', sufixo: '-mais', areas: [] },
]);

/**
 * Papéis que, dentro da obra, só abrem uma parte do app (seção 4). O contador "vê só a parte fiscal e os fechamentos do
 * mês" (o material do mês, seção 5.9): fora das áreas da lista, a rota da obra mostra "Esta parte não é da sua função"
 * com "Abrir Notas e contador"; o Resumo da obra abre a parte dele (`inicio`); o "Mais" e a barra de baixo só levam
 * ao que ele pode (`abas`).
 */
export const PARTE_DO_PAPEL = Object.freeze({
  contador: Object.freeze({
    areas: Object.freeze(['fiscal', 'mais']),
    inicio: '-fiscal',
    abas: Object.freeze([
      Object.freeze({ id: 'fiscal', rotulo: 'Notas', icone: 'notaFiscal', sufixo: '-fiscal', areas: Object.freeze(['fiscal']) }),
      Object.freeze({ id: 'material', rotulo: 'Material do mês', icone: 'caixaDePapelao', sufixo: '-material-do-mes', areas: Object.freeze([]) }),
      ABAS_DA_OBRA.find((a) => a.id === 'mais'),
    ]),
  }),
});

/** A rota é da parte que o papel abre dentro da obra? (Papel sem parte própria abre todas.) */
export function rotaDoPapel(def, papel) {
  const parte = papel ? PARTE_DO_PAPEL[papel] : null;
  return !parte || Boolean(def && parte.areas.includes(def.area));
}

// ───────────────────────── obra atual ─────────────────────────
// Decisão do dono (06/12/2026): a tela inicial mostra a "obra atual", a última obra aberta, guardada por conta neste
// aparelho (chave local "goi-obra-atual-<conta>"). Abrir uma obra a faz obra atual.

function chaveDaObraAtual(contaId) {
  return `obra-atual-${String(contaId || '').replace(/[^a-z0-9]/gi, '')}`;
}

/** Id da obra atual guardada para a conta (ou null). Quem usa confere se a obra ainda existe. */
export function obraAtualGuardada(contaId) {
  if (!contaId) return null;
  const id = dados.local.ler(chaveDaObraAtual(contaId));
  return typeof id === 'string' && /^[a-z0-9]+$/.test(id) ? id : null;
}

/** Guarda a obra atual da conta (a última aberta, ou a escolhida em "Trocar"). */
export function guardarObraAtual(contaId, obraId) {
  if (!contaId || typeof obraId !== 'string' || !/^[a-z0-9]+$/.test(obraId)) return;
  if (obraAtualGuardada(contaId) !== obraId) dados.local.gravar(chaveDaObraAtual(contaId), obraId);
}

/**
 * Abas da obra enquanto ela é só estimativa (estimativa primeiro, js/nucleo/fase.js): a própria Estimativa e o "Mais".
 * Compras, Fotos e Equipe são da obra iniciada. A planta, o 3D, o custo por etapa e a lista são da área 'obra'; o
 * prazo (área 'equipe') e o detalhar (área 'detalhar') também acendem "Estimativa", que é de onde a pessoa chegou.
 */
export const ABAS_DA_ESTIMATIVA = Object.freeze([
  Object.freeze({ id: 'resumo', rotulo: 'Estimativa', icone: 'calculadora', sufixo: '', areas: Object.freeze(['obra', 'equipe', 'detalhar']) }),
  ABAS_DA_OBRA.find((a) => a.id === 'mais'),
]);

/**
 * Abas da barra de baixo para o papel (o contador tem as dele) e para a fase da obra (a estimativa tem as dela).
 * @param {string|null} papel
 * @param {object|null} [obra] o documento da obra; sem ele, as abas de sempre
 */
export function abasDoPapel(papel, obra = null) {
  const parte = papel ? PARTE_DO_PAPEL[papel] : null;
  if (parte) return parte.abas;
  return emEstimativa(obra) ? ABAS_DA_ESTIMATIVA : ABAS_DA_OBRA;
}

const FORMATO_ROTA = /^[a-z0-9-]*$/;
const ROTA_DE_OBRA = /^obra-([a-z0-9]+)(?:-|$)/;
const ROTA_DE_CONVITE = /^convite-[a-z0-9]+-[a-z]+$/;

// aoAbrir: funções que as áreas pedem para rodar uma vez quando o app abre (depois da primeira tela).
// foraDaFuncao: a tela "Esta parte não é da sua função" (exportada pela área fiscal como naoEDaSuaFuncao).
// blocos: partes simuladas dentro de uma tela que não é simulada (o vídeo por IA dentro da tela da planta 3D, Marco 5).
const registro = { rotas: [], documentos: [], blocos: [], aoAbrir: [], foraDaFuncao: null };
let carregado = null;

const elTopo = () => document.getElementById('topo');
const elTela = () => document.getElementById('tela');
const elBarra = () => document.getElementById('barra');
const elAbas = () => document.getElementById('abas');

// A última frase mandada pela barra de baixo ("preciso de um eletricista"): quando a barra abre a busca da rede
// (Marco 6), a busca recebe a frase para ler a profissão. Só fica alguns minutos e só vale para essa rota.
const ROTA_DA_BUSCA_DA_REDE = 'profissionais';
const ROTA_DA_LOJA = 'loja';

// ───────────────────────── link de teste da loja ─────────────────────────
// Pedido do dono (11/12/2026): o endereço do app com "#teste-loja" liga a Loja do app em DEMONSTRAÇÃO só no aparelho
// que abrir. A marca fica numa chave local ("goi-loja-teste"), fora do banco do app; o "#teste-loja" some do endereço
// depois de lido. Vale até "Desligar o teste da loja" (Configurações), que apaga a marca e os dados da demonstração.
export const ROTA_DO_TESTE_DA_LOJA = 'teste-loja';
export const CHAVE_DO_TESTE_DA_LOJA = 'loja-teste';

/** O teste da loja está ligado neste aparelho? (A instalação passa a ver a parte 'loja' ligada.) */
export function testeDaLojaLigado() {
  return dados.local.ler(CHAVE_DO_TESTE_DA_LOJA) === 'sim';
}

/** Liga ou desliga o teste da loja neste aparelho (só a marca; os dados da demonstração saem por js/servicos/loja.js). */
export function marcarTesteDaLoja(ligado) {
  if (ligado) dados.local.gravar(CHAVE_DO_TESTE_DA_LOJA, 'sim');
  else {
    dados.local.apagar(CHAVE_DO_TESTE_DA_LOJA);
    dados.local.apagar(CHAVE_DO_PAINEL_DA_LOJA);
  }
  ligarPorTeste('loja', Boolean(ligado));
}

// ───────────────────────── link do painel do lojista ─────────────────────────
// Pedido do dono (12/12/2026): "#painel-loja" é o link só do lojista. Liga o teste da loja (como o "#teste-loja"), entra
// no lado da loja como a loja piloto e abre o painel. Enquanto o modo está ligado (marca local "goi-loja-painel", a mesma
// que js/servicos/loja.js lê), o app mostra só as telas da loja, sem o cabeçalho e a barra do app de obra; qualquer
// outro endereço volta para o painel. "Sair do painel" apaga a marca e volta ao app de sempre.
export const ROTA_DO_PAINEL_DA_LOJA = 'painel-loja';
const ROTA_PARA_SAIR_DO_PAINEL = 'sair-do-painel';
const CHAVE_DO_PAINEL_DA_LOJA = 'loja-painel';
const ROTAS_DO_PAINEL = /^(painel-loja|sou-loja-(pedidos|pedido-[a-z0-9]+|estoque|importar|repasses)|loja-ver-[a-z0-9]+|loja-produto-[a-z0-9]+-[a-z0-9]+)$/;

// A primeira tela desta abertura do app ainda não passou pela conferência do modo painel (navegar).
let primeiraTelaDaAbertura = true;

/** O modo "painel do lojista" está ligado neste aparelho? */
export function painelDaLojaLigado() {
  return dados.local.ler(CHAVE_DO_PAINEL_DA_LOJA) === 'sim';
}
const VALIDADE_DA_FRASE_MS = 5 * 60 * 1000;
let fraseDaBarra = null; // { texto, em }

function guardarFraseDaBarra(barra) {
  if (barra.dataset.guardaFrase) return;
  barra.dataset.guardaFrase = '1';
  // Antes da barra ler (fase de captura): a barra limpa o campo quando abre a tela.
  barra.addEventListener('submit', (evento) => {
    const campo = evento.target && evento.target.elements ? evento.target.elements.mensagem : null;
    const texto = campo && typeof campo.value === 'string' ? campo.value.trim() : '';
    if (texto) fraseDaBarra = { texto: texto.slice(0, 300), em: performance.now() };
  }, true);
}

/** Abre a rota pedida pela barra; a busca da rede leva junto a frase que a pessoa mandou. */
function irPelaBarra(ir, rota) {
  const frase = fraseDaBarra && performance.now() - fraseDaBarra.em < VALIDADE_DA_FRASE_MS ? fraseDaBarra.texto : '';
  fraseDaBarra = null;
  // A Loja do app: "comprar cimento" abre a loja já procurando o que a pessoa escreveu.
  if (rota === ROTA_DA_LOJA && frase) {
    import('./telas/loja.js')
      .then((m) => m.buscarPelaBarra(frase))
      .catch((erro) => console.error('Não deu para levar a frase para a loja:', erro))
      .finally(() => ir(rota));
    return;
  }
  if (rota !== ROTA_DA_BUSCA_DA_REDE || !frase) {
    ir(rota);
    return;
  }
  import('./telas/rede.js')
    .then((m) => m.buscarPelaBarra(frase))
    .catch((erro) => console.error('Não deu para levar a frase para a busca:', erro))
    .finally(() => ir(rota));
}
const elApp = () => document.getElementById('app');

/** Esconde a barra de baixo (as abas da obra ou a barra "como o WhatsApp"). */
function esconderBarra() {
  const barra = elBarra();
  barra.hidden = true;
  if (barra.dataset.barraDe) {
    delete barra.dataset.barraDe;
    barra.className = 'barra';
    barra.setAttribute('aria-label', 'Áreas da obra');
    barra.innerHTML = '';
    barra.dispatchEvent(new CustomEvent('barra-saiu'));
  }
  elApp().classList.remove('com-barra', 'com-barra-zap', 'com-abas');
  const abas = elAbas();
  if (abas) {
    abas.hidden = true;
    abas.replaceChildren();
  }
}

// ───────────────────────── registro de telas ─────────────────────────

/** `exemplo` de uma rota ou de um documento: true, um texto não vazio (o selo, ou 'obra') ou false. */
function marcaDeExemplo(valor) {
  if (valor === true) return true;
  return typeof valor === 'string' && valor ? valor : false;
}

function registrarRota(area, def) {
  const ok = def && def.padrao instanceof RegExp && def.padrao.source.startsWith('^') && def.padrao.source.endsWith('$')
    && def.padrao.flags === '' && typeof def.titulo === 'string' && typeof def.render === 'function';
  if (!ok) {
    console.error(`Rota inválida em js/telas/${area}.js: precisa de padrao (RegExp de ^ a $, sem marcas), titulo e render.`, def);
    return;
  }
  // Dois arquivos com o mesmo padrão: a segunda tela nunca abriria. Recusa com erro, para o teste acusar.
  const repetida = registro.rotas.find((r) => r.padrao.source === def.padrao.source);
  if (repetida) {
    console.error(`Rota repetida: o padrão ${def.padrao.source} de js/telas/${area}.js já foi registrado por js/telas/${repetida.area}.js. A segunda foi recusada.`);
    return;
  }
  const rota = { ...def, area, simulado: def.simulado === true, exemplo: marcaDeExemplo(def.exemplo) };
  if (def.aba !== undefined && !ABAS_DA_OBRA.some((a) => a.id === def.aba)) {
    console.error(`Rota ${def.padrao.source} de js/telas/${area}.js: a aba "${String(def.aba)}" não existe (use ${ABAS_DA_OBRA.map((a) => a.id).join(', ')}).`);
    delete rota.aba;
  }
  if (def.menu && typeof def.menu.rotulo === 'string') {
    const mesmoMenu = registro.rotas.find((r) => r.menu && r.menu.rotulo === def.menu.rotulo);
    if (mesmoMenu) console.error(`Menu repetido: "${def.menu.rotulo}" está em js/telas/${area}.js e em js/telas/${mesmoMenu.area}.js.`);
  }
  registro.rotas.push(rota);
}

/**
 * Confere se algum endereço abre mais de uma tela: para cada rota, monta endereços de exemplo e vê quais padrões casam.
 * A primeira rota registrada ganha, então a outra tela nunca abriria. Os testes chamam isto e esperam lista vazia.
 * @returns {Promise<{endereco: string, rotas: string[], areas: string[]}[]>}
 */
export async function rotasQueColidem() {
  await carregarTelas();
  const exemplos = new Set();
  for (const r of registro.rotas) {
    for (const [id, palavra, numero] of [['ab12', 'executor', '7'], ['z9', 'x', '12']]) {
      const endereco = r.padrao.source.replace(/^\^/, '').replace(/\$$/, '')
        .split('([a-z0-9]+(?:-[a-z0-9]+)*)').join(`${id}-${id}`)
        .replace(/\(\[a-z0-9\]\+\)/g, id).replace(/\(\[a-z0-9-\]\+\)/g, id)
        .replace(/\(\[a-z\]\+\)/g, palavra).replace(/\(\[0-9\]\+\)/g, numero).replace(/\(\\d\+\)/g, numero);
      if (FORMATO_ROTA.test(endereco) && r.padrao.test(endereco)) exemplos.add(endereco);
    }
  }
  const colisoes = [];
  for (const endereco of exemplos) {
    const casam = registro.rotas.filter((r) => r.padrao.test(endereco));
    if (casam.length > 1) colisoes.push({ endereco, rotas: casam.map((r) => r.padrao.source), areas: casam.map((r) => r.area) });
  }
  return colisoes;
}

function registrarDocumento(area, def) {
  const ok = def && typeof def.id === 'string' && typeof def.titulo === 'string' && typeof def.gerar === 'function';
  if (!ok) {
    console.error(`Documento inválido em js/telas/${area}.js: precisa de id, titulo e gerar.`, def);
    return;
  }
  // `exemplo`: true, um texto para o selo, ou 'obra' (EXEMPLO_PELA_OBRA): a marca depende da obra do documento,
  // como nas rotas de obra (o resultado de gerar() traz `exemplo` da obra).
  registro.documentos.push({ ...def, area, simulado: def.simulado === true, exemplo: marcaDeExemplo(def.exemplo) });
}

/**
 * Parte simulada (ou de exemplo) dentro de uma tela de verdade: { id, titulo, rota (o padrão da rota onde fica),
 * seletor (o elemento que leva o selo), simulado, exemplo }. Entra na lista única de simulados (critério 18).
 */
function registrarBloco(area, def) {
  const ok = def && typeof def.id === 'string' && typeof def.titulo === 'string' && def.rota instanceof RegExp
    && typeof def.seletor === 'string' && def.seletor;
  if (!ok) {
    console.error(`Bloco simulado inválido em js/telas/${area}.js: precisa de id, titulo, rota (RegExp) e seletor.`, def);
    return;
  }
  registro.blocos.push({ ...def, area, simulado: def.simulado === true, exemplo: marcaDeExemplo(def.exemplo) });
}

/** Carrega o arquivo de uma área; área com chave (AREAS_COM_CHAVE) só depois de ler a instalação, e só se ligada. */
function importarArea({ area, caminho }) {
  const parte = AREAS_COM_CHAVE[area];
  if (!parte) return import(caminho);
  return lerInstalacao().catch(() => null).then(() => (parteLigada(parte) ? import(caminho) : {}));
}

function carregarTelas() {
  if (!carregado) {
    const fontes = [...AREAS.map((a) => ({ area: a, caminho: `./telas/${a}.js` })), { area: 'config', caminho: './config.js' }];
    carregado = Promise.allSettled(fontes.map((f) => importarArea(f))).then((resultados) => {
      resultados.forEach((r, i) => {
        const { area } = fontes[i];
        if (r.status !== 'fulfilled') {
          console.error(`Não foi possível carregar a área "${area}":`, r.reason);
          return;
        }
        for (const def of r.value.rotas || []) registrarRota(area, def);
        for (const def of r.value.documentos || []) registrarDocumento(area, def);
        for (const def of r.value.blocos || []) registrarBloco(area, def);
        if (typeof r.value.aoAbrir === 'function') registro.aoAbrir.push({ area, fn: r.value.aoAbrir });
        if (typeof r.value.naoEDaSuaFuncao === 'function' && !registro.foraDaFuncao) registro.foraDaFuncao = r.value.naoEDaSuaFuncao;
      });
    });
  }
  return carregado;
}

/** Todas as rotas registradas (cópia): [{ padrao, titulo, simulado, exemplo, area, menu, publica, … }]. */
export async function rotas() {
  await carregarTelas();
  return registro.rotas.map((r) => ({ ...r }));
}

/** Todos os geradores de documento registrados (cópia): [{ id, titulo, formato, simulado, exemplo, gerar, area }]. */
export async function documentos() {
  await carregarTelas();
  return registro.documentos.map((d) => ({ ...d }));
}

/**
 * Lista única do que é simulado ou usa dado de exemplo: rotas, geradores de documento e blocos dentro de uma tela.
 * O teste percorre esta lista conferindo o selo em cada um.
 * @returns {Promise<{tipo: 'rota'|'documento'|'bloco', id: string, titulo: string, simulado: boolean, exemplo: boolean|string,
 *   area: string, rota?: string, seletor?: string}[]>}
 *   para rota, `id` é o texto do padrão (padrao.source). `exemplo` pode ser true, um texto para o selo
 *   ou 'obra' (a marca aparece conforme a obra aberta: js/nucleo/orcamento.js, obraUsaExemplo). Para bloco, `rota` é
 *   o padrão da tela onde ele fica e `seletor`, o elemento que leva o selo.
 */
export async function simulados() {
  await carregarTelas();
  return [
    ...registro.rotas.filter((r) => r.simulado || r.exemplo).map((r) => ({ tipo: 'rota', id: r.padrao.source, titulo: r.titulo, simulado: r.simulado, exemplo: r.exemplo, area: r.area })),
    ...registro.documentos.filter((d) => d.simulado || d.exemplo).map((d) => ({ tipo: 'documento', id: d.id, titulo: d.titulo, simulado: d.simulado, exemplo: d.exemplo, area: d.area })),
    ...registro.blocos.filter((b) => b.simulado || b.exemplo).map((b) => ({
      tipo: 'bloco', id: b.id, titulo: b.titulo, simulado: b.simulado, exemplo: b.exemplo, area: b.area, rota: b.rota.source, seletor: b.seletor,
    })),
  ];
}

/** Acha um gerador de documento pelo id. */
export async function documento(id) {
  await carregarTelas();
  return registro.documentos.find((d) => d.id === id) || null;
}

// ───────────────────────── navegação ─────────────────────────

let vez = 0;
let atual = null;
let destinoDepoisDeEntrar = null;
const pilha = [];

function rotaDoEndereco() {
  // O que vem depois do "?" é da tela (o assistente lê "?sobre=<assunto>&volta=<rota>"); a rota é o que vem antes.
  const bruto = location.hash.replace(/^#/, '').split('?')[0];
  return FORMATO_ROTA.test(bruto) ? (bruto || 'inicio') : null;
}

/** Vai para uma rota (sem o "#"): ir('obra-abc-compras'). */
export function ir(rota) {
  const alvo = String(rota || 'inicio').replace(/^#/, '');
  if (!FORMATO_ROTA.test(alvo)) return;
  if (location.hash === `#${alvo}`) {
    navegar();
    return;
  }
  // Cancela na hora qualquer desenho em andamento: a troca de endereço começa o próximo.
  vez += 1;
  location.hash = `#${alvo}`;
}

function substituir(rota) {
  const novo = `${location.pathname}${location.search}#${rota}`;
  try {
    history.replaceState(null, '', novo);
  } catch {
    location.hash = `#${rota}`;
    return;
  }
  navegar();
}

/**
 * Abre a rota NO LUGAR da tela de agora: a tela de agora sai do histórico e o Voltar não cai nela de novo. Para a
 * conferência que acabou de montar a estimativa (estimativa primeiro): depois de montada, voltar não deve abrir a
 * tela "Nova estimativa" em branco.
 */
export function irNoLugar(rota) {
  const alvo = String(rota || 'inicio').replace(/^#/, '');
  if (!FORMATO_ROTA.test(alvo)) return;
  if (location.hash === `#${alvo}`) {
    navegar();
    return;
  }
  vez += 1;
  if (pilha.length && atual && pilha[pilha.length - 1] === atual.rota) pilha.pop();
  substituir(alvo);
}

function rotaPai(rota) {
  const m = ROTA_DE_OBRA.exec(rota);
  if (m && rota !== `obra-${m[1]}`) return `obra-${m[1]}`;
  return 'inicio';
}

/** Volta para a tela anterior; se não houver, sobe para a tela de cima (a obra ou o início). */
export function voltar() {
  if (pilha.length > 1) history.back();
  else ir(rotaPai(atual ? atual.rota : 'inicio'));
}

function anotarNaPilha(rota) {
  if (pilha.length > 1 && pilha[pilha.length - 2] === rota) pilha.pop();
  else if (pilha[pilha.length - 1] !== rota) pilha.push(rota);
}

/** Redesenha a tela atual, mantendo a rolagem. */
export function atualizar() {
  return navegar({ manterRolagem: true });
}

function acharRota(rota) {
  for (const def of registro.rotas) {
    // Tela de uma parte desligada na instalação (a Planta 3D fora do MVP): como se não existisse.
    if (def.parte && !parteLigada(def.parte)) continue;
    const m = def.padrao.exec(rota);
    if (m) return { def, grupos: m.slice(1) };
  }
  return null;
}

function telaDeRecado(o) {
  return ui.vazio({
    icone: o.icone || 'info',
    titulo: o.titulo,
    texto: o.texto,
    acoes: ui.botao({ rotulo: o.rotulo || 'Ir para o início', href: `#${o.rota || 'inicio'}`, tipo: o.tipo || 'secundario', icone: o.iconeDoBotao }),
    ...(o.dados ? { dados: o.dados } : {}),
  });
}

/** O recado da tela que é da obra iniciada, aberta enquanto a obra ainda é só estimativa (js/nucleo/fase.js). */
export const TEXTOS_DE_DEPOIS_DE_INICIAR = Object.freeze({
  titulo: DEPOIS_DE_INICIAR.titulo,
  texto: DEPOIS_DE_INICIAR.texto,
  voltar: DEPOIS_DE_INICIAR.voltar,
});

// Última conferência dos ciclos do plano: "<conta>|<dia>".
let ciclosConferidos = '';

async function creditarCiclosDoDia(contaId) {
  const chave = `${contaId}|${tempo.diaLocal()}`;
  if (!contaId || chave === ciclosConferidos) return;
  ciclosConferidos = chave;
  try {
    await permissoes.creditarCiclosPendentes(contaId);
  } catch (erro) {
    ciclosConferidos = '';
    console.error('Não deu para creditar os Tijolos do app do plano agora:', erro);
  }
}

async function navegar(opcoes = {}) {
  vez += 1;
  const minhaVez = vez;
  const rolagem = opcoes.manterRolagem ? window.scrollY : 0;
  const foco = opcoes.manterRolagem ? lembrarFoco() : null;
  const [instalacao] = await Promise.all([lerInstalacao(), carregarTelas()]);
  if (minhaVez !== vez) return;

  const rota = rotaDoEndereco();
  if (rota === null) {
    substituir('inicio');
    return;
  }
  // O link de teste da loja: grava a marca neste aparelho e tira o "#teste-loja" do endereço.
  if (rota === ROTA_DO_TESTE_DA_LOJA) {
    marcarTesteDaLoja(true);
    substituir('inicio');
    return;
  }
  // "Sair do painel": apaga a marca do modo painel e volta ao app de sempre (o teste da loja continua ligado).
  if (rota === ROTA_PARA_SAIR_DO_PAINEL) {
    dados.local.apagar(CHAVE_DO_PAINEL_DA_LOJA);
    substituir('inicio');
    return;
  }
  // Achado do dono (12/12/2026): o modo painel não prende quem abre o link normal. Na primeira tela desta abertura do
  // app, um endereço fora das telas do painel (o link sem "#", o início, qualquer outra rota) apaga a marca: o painel
  // só abre pelo "#painel-loja" ou pela entrada "Sou loja" da Loja. Recarregar uma tela do painel continua nele.
  if (primeiraTelaDaAbertura) {
    primeiraTelaDaAbertura = false;
    if (painelDaLojaLigado() && !ROTAS_DO_PAINEL.test(rota)) dados.local.apagar(CHAVE_DO_PAINEL_DA_LOJA);
  }
  // O link do painel do lojista: liga o teste da loja e o modo painel; com o modo ligado, só as telas da loja abrem.
  if (rota === ROTA_DO_PAINEL_DA_LOJA && !painelDaLojaLigado()) {
    marcarTesteDaLoja(true);
    dados.local.gravar(CHAVE_DO_PAINEL_DA_LOJA, 'sim');
  }
  const noPainel = painelDaLojaLigado();
  if (noPainel && !ROTAS_DO_PAINEL.test(rota)) {
    substituir(ROTA_DO_PAINEL_DA_LOJA);
    return;
  }
  ligarPorTeste('loja', testeDaLojaLigado());

  encerrarTela();

  // 1. Código de acesso: só quando dados/instalacao.json liga (acessoPorCodigo). Ligado, nada abre sem ele.
  if (instalacao.acessoPorCodigo && !acesso.liberado()) {
    atual = { rota, def: null, observa: new Set(), aoSair: [] };
    elTopo().innerHTML = '';
    esconderBarra();
    const raiz = novaRaiz();
    acesso.mostrar(raiz, () => navegar());
    trocarRaiz(raiz, 0);
    marcarPronta('acesso', minhaVez);
    return;
  }

  // 1b. iPhone fora do modo instalado, sem nenhum dado ainda: antes de criar qualquer dado, o aviso
  //     "Instale na tela inicial" com os 3 passos (seção 7.1). "Continuar no navegador" segue o caminho de sempre.
  if (await aparelho.precisaDoAvisoDoIphone()) {
    if (minhaVez !== vez) return;
    mostrarAvisoDoIphone(minhaVez);
    return;
  }
  if (minhaVez !== vez) return;

  // 2. Conta inicial: na primeira entrada neste aparelho, a conta nasce com o nome da instalação, sem formulário.
  //    Quem chega por um link de convite NÃO vira essa conta (ela é a do dono): diz o próprio nome e segue o convite.
  if (instalacao.contaInicial && !sessao.contaAtivaId() && ROTA_DE_CONVITE.test(rota) && !dados.local.ler(CHAVE_DA_ENTRADA_INICIAL)) {
    dados.local.gravar(CHAVE_DA_ENTRADA_INICIAL, 'convite');
    destinoDepoisDeEntrar = rota;
    substituir('entrar');
    return;
  }
  const criando = contaInicialPendente(instalacao);
  if (criando) {
    await criando;
    // Entrar na conta já chamou o desenho de novo (sessao.aoMudar). Se não entrou, segue para a tela de entrada.
    if (minhaVez !== vez) return;
  }

  // 3. Pacote de conteúdo: na primeira entrada da conta, as obras do pacote chegam antes da primeira tela.
  //    Depois disso a conferência é só uma leitura do banco (ou segue por trás) e a tela não espera.
  if (sessao.contaAtivaId()) {
    const espera = conteudo.esperaDaEntrada();
    if (espera) {
      const relogio = setTimeout(() => { if (minhaVez === vez) mostrarEsperaDoConteudo(rota); }, 300);
      await espera;
      clearTimeout(relogio);
      if (minhaVez !== vez) return;
    }
    // 3b. Plano anual: os Tijolos do app dos ciclos que já começaram e ainda não entraram entram agora, em UMA
    //     transação e sem repetir (duas abas, abrir duas vezes ou o relógio voltar não creditam de novo).
    //     Uma conferência por conta e por dia; a porta das ações com custo confere de novo antes de gastar.
    await creditarCiclosDoDia(sessao.contaAtivaId());
    if (minhaVez !== vez) return;
    // 3c. Início do app (docs/inicio-do-app.md, seção 2, passo 6): a escolha das boas-vindas feita antes de a conta
    //     existir vale uma vez (o tipo na calculadora, a obra de exemplo ou a obra nova, que toma o lugar da tela de
    //     sempre); e a conferência do perfil de quem já usa, uma vez por conta, sem segurar a tela.
    const depoisDaEscolha = await escolhaDasBoasVindas(rota);
    conferirPerfil();
    if (minhaVez !== vez) return;
    if (depoisDaEscolha && depoisDaEscolha !== rota) {
      substituir(depoisDaEscolha);
      return;
    }
  }

  let achada = acharRota(rota);
  const obraId = (ROTA_DE_OBRA.exec(rota) || [])[1] || null;

  // 4. "Ver como" vale só dentro da obra em que foi ligado: sair dela (outra obra, início, Tijolos…) encerra.
  //    Assim a faixa "Vendo como…" nunca aparece onde a pessoa age como ela mesma, e o que ela grava
  //    em outra obra não sai marcado como simulação.
  const vendoComo = sessao.verComo();
  if (vendoComo && vendoComo.obra !== obraId) {
    sessao.sairDoVerComo(); // avisa quem ouve a sessão, que chama o desenho de novo
    return;
  }

  // 4b. Boas-vindas (docs/inicio-do-app.md, seção 2, passo 4): só no aparelho que nunca as viu, sem conta nem obra,
  //     aberto pela tela inicial, depois do código, do aviso do iPhone e da conta inicial (com ela, não há boas-vindas:
  //     critério 27). Quem decide é js/nucleo/perfil.js (precisaDasBoasVindas). A tela de entrar de hoje vem depois.
  if (!sessao.contaAtivaId() && !noPainel) {
    const boasVindas = await rotaDasBoasVindas(instalacao, rota);
    if (minhaVez !== vez) return;
    if (boasVindas && rota !== boasVindas) {
      substituir(boasVindas);
      return;
    }
  }

  // 5. Sem conta: só as rotas públicas abrem (entrar, convite, boas-vindas).
  // O painel do lojista abre sem conta: quem está nele é a loja piloto, neste aparelho.
  if ((!achada || !(achada.def.publica || noPainel)) && !sessao.contaAtivaId()) {
    if (rota !== 'inicio' && rota !== 'entrar') destinoDepoisDeEntrar = rota;
    substituir('entrar');
    return;
  }

  let perm;
  try {
    perm = await permissoes.contexto(obraId);
  } catch (erro) {
    console.error('Erro ao preparar a tela:', erro);
    perm = null;
  }
  if (minhaVez !== vez) return;
  // Modo servidor: o saldo do cabeçalho é o do servidor (o contexto usa a cópia guardada; aqui ela é pedida de novo).
  atualizarSaldoDoServidor();

  // Conta apagada (dados apagados em outra aba, por exemplo): volta para a entrada.
  if (perm && !perm.conta && sessao.contaAtivaId()) {
    sessao.sair();
    return;
  }

  // A obra aberta vira a obra atual da tela inicial (decisão do dono, 06/12/2026).
  if (perm && perm.conta && obraId && perm.obra && perm.atuante) guardarObraAtual(perm.conta.id, obraId);
  // A festinha da etapa concluída (js/festa.js): o app lembra as etapas da obra aberta para saber o que mudou depois.
  if (perm && perm.conta && obraId && perm.obra && perm.atuante) {
    vigiarEtapas();
    lembrarEtapasDaObra(obraId);
  }
  // "Entendi" dos recados: lembrado por conta, neste aparelho (chaves "goi-entendi-<conta>-<recado>").
  ui.lembrarRecadosEm({
    ler: (chave) => dados.local.ler(chave),
    gravar: (chave, valor) => dados.local.gravar(chave, valor),
    conta: perm && perm.conta ? perm.conta.id : null,
  });

  // Papel com parte própria (o contador): o Resumo da obra abre a parte dele, no mesmo endereço.
  const parte = perm && perm.obra && perm.atuante && perm.papel ? PARTE_DO_PAPEL[perm.papel] : null;
  if (parte && rota === `obra-${obraId}`) achada = acharRota(`obra-${obraId}${parte.inicio}`) || achada;

  anotarNaPilha(rota);
  const def = achada ? achada.def : null;
  const raiz = novaRaiz();
  atual = { rota, def, obraId, perm, observa: new Set(), aoSair: [], tituloProprio: null, seloDeExemplo: null };
  // tituloAntes (opcional, na rota): o título que vale antes de a tela desenhar ("Estimativa" no lugar de "Resumo"
  // enquanto a obra é só estimativa), para o cabeçalho não piscar o título de sempre.
  if (def && typeof def.tituloAntes === 'function') {
    try {
      atual.tituloProprio = def.tituloAntes({ obra: perm ? perm.obra : null }) || null;
    } catch {
      atual.tituloProprio = null;
    }
  }

  const ctx = montarContexto({ rota, def, grupos: achada ? achada.grupos : [], raiz, perm, obraId, minhaVez, rolagem });
  await desenharCasca();
  if (minhaVez !== vez) return;

  let saida;
  try {
    if (!perm) {
      saida = telaDeRecado({ icone: 'alerta', titulo: 'Não deu para abrir', texto: 'Feche o app e abra de novo.' });
    } else if (!def) {
      saida = telaDeRecado({ icone: 'alerta', titulo: 'Tela não encontrada', texto: 'Este endereço não existe no app.' });
    } else if (obraId && !perm.obra) {
      saida = telaDeRecado({ icone: 'obra', titulo: 'Obra não encontrada', texto: 'Ela pode ter sido apagada deste aparelho.' });
    } else if (obraId && !perm.atuante) {
      saida = telaDeRecado({ icone: 'cadeado', titulo: 'Você não participa desta obra', texto: 'Peça o convite ao titular da obra.' });
    } else if (obraId && !rotaDoPapel(def, perm.papel)) {
      saida = registro.foraDaFuncao
        ? registro.foraDaFuncao(ctx, perm.obra)
        : telaDeRecado({ icone: 'cadeado', titulo: 'Esta parte não é da sua função', texto: 'Ela fica com outras pessoas da obra.', rotulo: 'Voltar para a obra', rota: `obra-${obraId}` });
    } else if (obraId && !rotaNaFase(rota, perm.obra)) {
      // Estimativa primeiro: compras, equipe, fotos, etapas… são da obra iniciada. A tela nem é desenhada (o cabeçalho
      // fica com o nome da tela pedida, para a pessoa saber o que é "isso").
      saida = telaDeRecado({
        icone: 'placaDeObra',
        titulo: TEXTOS_DE_DEPOIS_DE_INICIAR.titulo,
        texto: TEXTOS_DE_DEPOIS_DE_INICIAR.texto,
        rotulo: TEXTOS_DE_DEPOIS_DE_INICIAR.voltar,
        rota: `obra-${obraId}`,
        tipo: 'primario',
        dados: { 'depois-de-iniciar': rota },
      });
    } else {
      saida = await def.render(ctx, ...achada.grupos);
    }
  } catch (erro) {
    console.error(`Erro ao desenhar a rota "${rota}":`, erro);
    saida = ui.vazio({
      icone: 'alerta',
      titulo: 'Algo deu errado nesta tela',
      texto: 'Tente de novo. Se continuar, volte para o início.',
      acoes: [ui.botao({ rotulo: 'Tentar de novo', acao: 'tentar-de-novo' }), ui.botao({ rotulo: 'Ir para o início', href: '#inicio', tipo: 'secundario' })],
    });
    ui.ligar(raiz, { 'tentar-de-novo': () => navegar() });
  }
  if (minhaVez !== vez) return;
  if (saida !== undefined && saida !== null) ctx.mostrar(saida);
  trocarRaiz(raiz, rolagem);
  if (opcoes.manterRolagem) devolverFoco(foco);
  marcarPronta(rota, minhaVez);
  perguntasNaTela(rota, minhaVez, Boolean(opcoes.manterRolagem));
}

// Redesenho da mesma tela: o campo em que a pessoa estava continua com o foco (e o teclado do celular não fecha).
function lembrarFoco() {
  const el = document.activeElement;
  const tela = elTela();
  if (!el || !tela || !tela.contains(el) || !el.name || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return null;
  const form = el.closest('form[data-acao]');
  let selecao = null;
  try {
    if (typeof el.selectionStart === 'number') selecao = [el.selectionStart, el.selectionEnd];
  } catch { /* tipo de campo sem seleção */ }
  return { nome: el.name, acao: form ? form.dataset.acao : null, selecao };
}

function devolverFoco(foco) {
  if (!foco) return;
  const candidatos = [...elTela().querySelectorAll('input, textarea, select')].filter((el) => {
    if (el.name !== foco.nome || el.disabled) return false;
    const form = el.closest('form[data-acao]');
    return (form ? form.dataset.acao : null) === foco.acao;
  });
  if (candidatos.length !== 1) return; // sem campo igual, ou mais de um: não adivinha
  const el = candidatos[0];
  if (!ui.focar(el)) return;
  try {
    if (foco.selecao && typeof el.setSelectionRange === 'function') el.setSelectionRange(Math.min(foco.selecao[0], el.value.length), Math.min(foco.selecao[1], el.value.length));
  } catch { /* tipo de campo sem seleção */ }
}

// Marca local de que a conta inicial já foi criada neste aparelho: "Sair da conta" não cria outra.
// "Apagar os dados" apaga a marca junto, e a conta inicial nasce de novo na abertura seguinte.
// Valores: 'feita' (a conta inicial nasceu aqui) ou 'convite' (o aparelho chegou por um link de convite: é de um
// convidado, e a conta do dono não nasce nele).
const CHAVE_DA_ENTRADA_INICIAL = 'entrada-inicial';
let entradaInicial = null;

function contaInicialPendente(instalacao) {
  if (!instalacao.contaInicial || sessao.contaAtivaId() || dados.local.ler(CHAVE_DA_ENTRADA_INICIAL)) return null;
  if (!entradaInicial) {
    entradaInicial = entrarSoComNome(instalacao.contaInicial.nome)
      .then((r) => {
        if (r.ok) dados.local.gravar(CHAVE_DA_ENTRADA_INICIAL, 'feita');
      })
      .catch((erro) => console.error('Não foi possível criar a conta inicial:', erro))
      .finally(() => { entradaInicial = null; });
  }
  return entradaInicial;
}

// ───────────────────────── início do app (docs/inicio-do-app.md) ─────────────────────────
// As peças moram em js/telas/boas-vindas.js e js/perfil.js (já carregadas com as telas). Carregadas aqui sem travar a
// partida: se uma delas não abrir, a primeira abertura segue a de antes (código, conta inicial, tela de entrar).
// Depois da primeira carga o módulo fica guardado: o redesenho da mesma tela (ctx.atualizar) passa pelo passo 3c sem
// esperar um import() de novo, que custaria uma volta do navegador e deixaria o redesenho chegar depois do que a
// pessoa já digitou.
const modulosDoInicio = new Map();

async function moduloDoInicio(caminho) {
  if (modulosDoInicio.has(caminho)) return modulosDoInicio.get(caminho);
  try {
    const m = await import(caminho);
    modulosDoInicio.set(caminho, m);
    return m;
  } catch {
    return null; // carregarTelas já avisou no console
  }
}

/** Passo 4: 'boas-vindas' quando este aparelho precisa delas agora; senão null. */
async function rotaDasBoasVindas(instalacao, rota) {
  const m = await moduloDoInicio('./telas/boas-vindas.js');
  return m && typeof m.rotaDaPrimeiraAbertura === 'function' ? m.rotaDaPrimeiraAbertura(instalacao, rota) : null;
}

/** Passo 6: aplica uma vez a escolha guardada nas boas-vindas; devolve a rota do destino que não é a tela inicial. */
async function escolhaDasBoasVindas(rota) {
  const m = await moduloDoInicio('./telas/boas-vindas.js');
  if (!m || typeof m.aplicarEscolhaGuardada !== 'function') return null;
  try {
    return await m.aplicarEscolhaGuardada(rota);
  } catch (erro) {
    console.warn('A escolha das boas-vindas não foi aplicada agora:', erro);
    return null;
  }
}

/**
 * As perguntas da hora certa nas telas que ainda não as chamam (js/telas/perguntas-nas-telas.js, provisório até a
 * junção ligar a calculadora, a tela inicial e "Obras em que trabalho"). Não espera.
 */
function perguntasNaTela(rota, minhaVez, redesenho) {
  moduloDoInicio('./telas/perguntas-nas-telas.js')
    .then((m) => (m && typeof m.ligarNaTela === 'function' && minhaVez === vez ? m.ligarNaTela({ rota, tela: elTela(), vez: minhaVez, redesenho }) : null))
    .catch((erro) => console.warn('Perguntas da hora certa:', erro));
}

// Modo servidor com a conta da nuvem: o perfil deste aparelho e o da conta se juntam uma vez por abertura do app (o
// que a pessoa respondeu em outro aparelho chega aqui, e o app não pergunta de novo). Sem servidor ou sem a conta da
// nuvem, nenhum pedido sai. Ao entrar com o número, quem junta é auth.confirmarCodigoDoServidor.
let perfilDaNuvemConferidoPara = null;

/** A conferência do perfil de quem já usa o app (seção 3.4), uma vez por conta. Não espera. */
function conferirPerfil() {
  moduloDoInicio('./perfil.js')
    .then(async (m) => {
      // A equipe também ensina o perfil (o convite aceito que chega com o app aberto): uma vigia só, ligada aqui.
      if (m && typeof m.vigiarEquipe === 'function') m.vigiarEquipe();
      const sugestao = m && typeof m.conferirUmaVez === 'function' ? await m.conferirUmaVez() : null;
      const conta = sessao.contaAtivaId();
      if (m && typeof m.sincronizarComANuvem === 'function' && conta && perfilDaNuvemConferidoPara !== conta && modoServidor() && entrouNoServidor()) {
        perfilDaNuvemConferidoPara = conta;
        m.sincronizarComANuvem().catch((erro) => console.warn('O perfil não veio da nuvem agora:', erro && erro.message ? erro.message : erro));
      }
      return sugestao;
    })
    .catch((erro) => console.warn('Conferência do perfil:', erro));
}

// Enquanto o pacote de conteúdo entra pela primeira vez (pode levar alguns segundos em rede lenta), a tela diz
// o que está acontecendo. Não marca a rota como pronta: quem espera a tela inicial só a vê depois da carga.
function mostrarEsperaDoConteudo(rota) {
  atual = { rota, def: null, observa: new Set(), aoSair: [] };
  elTopo().innerHTML = '';
  esconderBarra();
  delete elTela().dataset.rota; // a tela anterior (a de entrar, por exemplo) já saiu
  const raiz = novaRaiz();
  raiz.innerHTML = html`<div data-espera-do-conteudo role="status">${ui.vazio({ icone: 'obra', titulo: 'Carregando o conteúdo da obra…', texto: 'Só na primeira vez. Pode levar alguns segundos.', semAcao: true })}</div>`.toString();
  trocarRaiz(raiz, 0);
}

// Aviso do iPhone (seção 7.1): aparece antes de qualquer dado nascer, só no iPhone fora do modo instalado.
function mostrarAvisoDoIphone(minhaVez) {
  atual = { rota: 'aviso-iphone', def: null, observa: new Set(), aoSair: [] };
  elTopo().innerHTML = '';
  esconderBarra();
  const raiz = novaRaiz();
  raiz.innerHTML = html`<div class="porta" data-aviso-iphone>
    <div class="porta-marca">${ui.logo()}<h1>Instale na tela inicial para não perder a obra</h1>
      <p class="mudo">No iPhone, o Safari apaga os dados de um site que não foi instalado depois de alguns dias sem uso. Instalado, o app guarda a obra neste aparelho.</p>
    </div>
    <ol class="passos pilha-p">
      <li>Toque no botão <strong>Compartilhar</strong> (o quadrado com uma seta para cima), na barra do Safari.</li>
      <li>Role a lista e toque em <strong>Adicionar à Tela de Início</strong>.</li>
      <li>Toque em <strong>Adicionar</strong> e abra o app pelo ícone novo na tela inicial.</li>
    </ol>
    ${ui.botao({ rotulo: 'Continuar no navegador', acao: 'continuar-no-navegador', tipo: 'secundario', largo: true })}
  </div>`.toString();
  ui.ligar(raiz, {
    'continuar-no-navegador': () => {
      aparelho.continuarNoNavegador();
      navegar();
    },
  });
  trocarRaiz(raiz, 0);
  marcarPronta('aviso-iphone', minhaVez);
}

// Marca na página qual rota terminou de ser desenhada (os testes esperam por isto).
function marcarPronta(rota, minhaVez) {
  const tela = elTela();
  tela.dataset.rota = rota;
  tela.dataset.vez = String(minhaVez);
}

function novaRaiz() {
  const raiz = document.createElement('div');
  raiz.className = 'tela-conteudo pilha';
  return raiz;
}

/**
 * Um botão principal por tela (limpeza visual, pedido do dono de 06/12/2026): fica principal o botão de
 * `ui.acaoPrincipal` (ou o marcado com data-principal); sem ele, o primeiro da tela. Os outros viram secundários.
 * Na tela inicial e no Resumo da obra a ação principal é a barra de baixo ("Escreva ou fale o que precisa"): lá só
 * fica principal o que a tela marcou.
 */
export function umBotaoPrincipal(raiz, temBarraDeBaixo = false) {
  const principais = [...raiz.querySelectorAll('.botao-primario')].filter((el) => !el.closest('dialog'));
  if (principais.length <= (temBarraDeBaixo ? 0 : 1)) return;
  const marcado = principais.find((el) => el.closest('[data-acao-principal]') || el.hasAttribute('data-principal'));
  const fica = marcado || (temBarraDeBaixo ? null : principais[0]);
  for (const el of principais) {
    if (el !== fica) el.classList.replace('botao-primario', 'botao-secundario');
  }
}

function trocarRaiz(raiz, rolagem) {
  const tela = elTela();
  if (!(raiz.parentNode === tela && tela.children.length === 1)) {
    tela.replaceChildren(raiz);
    window.scrollTo(0, rolagem || 0);
  }
  // A tela velha saiu da página: os endereços de arquivo dela podem ser soltos agora (veja encerrarTela).
  soltarEnderecosDaTelaQueSaiu();
}

// Endereços (blob:) das telas que já saíram, esperando a tela nova entrar para serem soltos.
let enderecosParaSoltar = [];

function soltarEnderecosDaTelaQueSaiu() {
  for (const soltar of enderecosParaSoltar.splice(0)) soltar();
}

// Documento sem janela: imagem posta nele não é pedida. Uma tela que terminou de desenhar depois que a pessoa já
// saiu dela escreve aqui, e não pede arquivo com endereço já solto.
let documentoInerte = null;

function inerte(raiz) {
  if (!documentoInerte) documentoInerte = document.implementation.createHTMLDocument('');
  if (raiz.ownerDocument !== documentoInerte) documentoInerte.adoptNode(raiz);
}

function rodarAoSair(fn) {
  try {
    fn();
  } catch (erro) {
    console.error('Erro ao sair da tela:', erro);
  }
}

function encerrarTela() {
  ui.fecharFolhas();
  if (atual) {
    // A lista é da tela que está saindo. Depois disto, ctx.aoSair dessa tela roda a função na hora.
    atual.encerrada = true;
    for (const fn of atual.aoSair.splice(0)) rodarAoSair(fn);
  }
  // A tela que sai continua à mostra até a nova entrar (trocarRaiz): os endereços dela só são soltos lá.
  enderecosParaSoltar.push(dados.separarEnderecos());
}

function montarContexto({ rota, def, grupos, raiz, perm, obraId, minhaVez, rolagem }) {
  const estado = atual;
  return {
    /** rota atual, sem o "#" */
    rota,
    /** pedaços capturados pelo padrão da rota */
    grupos,
    /** elemento onde a tela é desenhada */
    raiz,
    /** id e documento da obra, quando a rota é de obra (obra-<id>…) */
    obraId,
    obra: perm ? perm.obra : null,
    /** conta que entrou neste aparelho */
    conta: perm ? perm.conta : null,
    /** quem está agindo na obra: { membro, papel, permissoes, nome, simulado, titular, eu } */
    atuante: perm ? perm.atuante : null,
    papel: perm ? perm.papel : null,
    /** true quando o "ver como" está ligado */
    verComo: sessao.emVerComo(),
    /** saldo de Tijolos da conta que paga (o titular da obra) */
    saldo: perm ? perm.saldo : 0,
    /**
     * modo servidor sem a conta da nuvem: o texto que vai no lugar do custo e do saldo deste aparelho ("A primeira
     * obra não gasta Tijolos do app." ou "Entre para usar os Tijolos do app."); null fora disso
     */
    tijolosSemConta: perm ? permissoes.linhaDosTijolosSemConta(perm) : null,
    /** pode(acao) → true ou false; permissao(acao) → { ok, motivo, texto, custo, falta, saldo } */
    pode: (acao) => (perm ? perm.pode(acao) : false),
    permissao: (acao) => (perm ? perm.detalhe(acao) : { ok: false, motivo: 'sem-conta', texto: '', custo: 0, falta: 0, saldo: 0 }),
    /** põe o conteúdo na tela: html`…`, um elemento ou um texto */
    mostrar(conteudo) {
      // A pessoa já saiu desta tela e ela não está mais à mostra: desenha fora da página (sem pedir imagem).
      if (minhaVez !== vez && raiz.parentNode !== elTela()) inerte(raiz);
      if (conteudo instanceof Node) raiz.replaceChildren(conteudo);
      else raiz.innerHTML = conteudo instanceof ui.Trecho ? conteudo.toString() : ui.esc(conteudo);
      umBotaoPrincipal(raiz, Boolean(def && typeof def.barraDeBaixo === 'function'));
      if (minhaVez === vez) trocarRaiz(raiz, rolagem);
    },
    /**
     * liga os toques da tela: ctx.acoes({ nome: (elemento, evento) => … }).
     * Chamar de novo não soma ouvintes: as ações de mesmo nome são trocadas e as novas entram.
     */
    acoes(mapa) {
      ui.ligar(raiz, mapa);
    },
    ir,
    irNoLugar,
    voltar,
    atualizar,
    /** redesenha a tela sozinha quando algum documento dessas coleções muda */
    observar(colecoes) {
      for (const c of [].concat(colecoes)) estado.observa.add(c);
    },
    /**
     * roda a função quando a pessoa sai desta tela. Pode ser chamada a qualquer momento, até depois de um await:
     * se a pessoa já saiu, a função roda na hora (o relógio, o ouvinte ou a câmera não ficam ligados).
     */
    aoSair(fn) {
      if (typeof fn !== 'function') return;
      if (estado.encerrada) rodarAoSair(fn);
      else estado.aoSair.push(fn);
    },
    /**
     * troca o texto do selo "preço de exemplo" do cabeçalho (reconferência da etapa B: com a referência do estado no
     * total, o Resumo e o Orçamento dizem "referência do estado + exemplo"); null volta ao texto de sempre
     */
    seloDeExemplo(texto) {
      estado.seloDeExemplo = typeof texto === 'string' && texto ? texto : null;
      if (estado.encerrada || atual !== estado) return;
      const el = document.querySelector('#topo [data-selos-da-rota] [data-selo=exemplo]');
      if (el) el.textContent = estado.seloDeExemplo || ui.TEXTO_SELO.exemplo;
    },
    /** troca o título do cabeçalho (o nome de um item, por exemplo) */
    titulo(texto) {
      estado.tituloProprio = String(texto ?? '');
      const el = document.querySelector('#topo .topo-titulo');
      if (el) el.textContent = estado.tituloProprio;
    },
    /** para onde ir depois de entrar (a rota que a pessoa tentou abrir antes), ou 'inicio' */
    depoisDeEntrar() {
      const destino = destinoDepoisDeEntrar || 'inicio';
      destinoDepoisDeEntrar = null;
      return destino;
    },
    def,
  };
}

// ───────────────────────── cabeçalho e barra ─────────────────────────

function abaAtiva(def, rota, obraId, abas = ABAS_DA_OBRA) {
  if (!def) return 'mais';
  if (def.aba && abas.some((a) => a.id === def.aba)) return def.aba;
  if (rota === `obra-${obraId}` && abas.some((a) => a.id === 'resumo')) return 'resumo';
  // A aba cujo endereço é exatamente o da tela (a do material do mês do contador, por exemplo) vence a da área.
  const exata = abas.find((a) => a.sufixo && rota === `obra-${obraId}${a.sufixo}`);
  if (exata) return exata.id;
  const porArea = abas.find((a) => a.areas.includes(def.area));
  return porArea ? porArea.id : 'mais';
}

/**
 * Sem pulo na abertura (achado M-3 da conferência do Painel da obra): lib/goi-tema.js guarda a altura do cabeçalho da
 * tela inicial antes do primeiro desenho; o primeiro cabeçalho de verdade tira a reserva.
 */
function tirarReservaDoTopo() {
  document.documentElement.removeAttribute('data-reserva-topo');
}

/** As abas de baixo (js/abas.js): a classe com-abas na raiz dá o espaço embaixo da tela e sobe a barra da frase. */
async function porAsAbas(o) {
  let comAbas = false;
  try {
    comAbas = await desenharAbas(elAbas(), o);
  } catch (erro) {
    console.error('Erro ao desenhar as abas de baixo:', erro);
  }
  elApp().classList.toggle('com-abas', comAbas);
}

async function desenharCasca() {
  if (!atual || !atual.perm) {
    elTopo().innerHTML = '';
    tirarReservaDoTopo();
    esconderBarra();
    await porAsAbas({ rota: '', conta: null, obraId: null, esconder: true });
    return;
  }
  const { rota, def, obraId, perm } = atual;
  const naObra = Boolean(obraId && perm.obra && perm.atuante);
  // "Ver como" é do titular de verdade (o cadastro real da conta na obra): quem entrou por convite não troca de pessoa.
  const podeVerComo = naObra && Boolean(perm.atuante.eu && perm.atuante.eu.papel === 'titular');
  const noInicio = rota === 'inicio';
  // semCabecalho: true, ou uma função da conta (as boas-vindas ficam sem cabeçalho só enquanto não há conta).
  const semCasca = Boolean(def && (typeof def.semCabecalho === 'function' ? def.semCabecalho({ conta: perm.conta || null }) : def.semCabecalho));
  const titulo = atual.tituloProprio || (def ? def.titulo : marca.NOME);
  // exemplo: 'obra' → a marca depende da obra (obra do pacote sem tabela de preços não tem número de exemplo).
  const marcaDeExemplo = def && def.exemplo === EXEMPLO_PELA_OBRA ? obraUsaExemplo(perm.obra) : (def ? def.exemplo : false);
  // simuladoSoSemServidor: a rota é simulação só sem servidor (o convite, no modo servidor, é de verdade).
  const simuladoAgora = Boolean(def && def.simulado && !(def.simuladoSoSemServidor === true && modoServidor()));
  const textoDoExemplo = atual.seloDeExemplo || (typeof marcaDeExemplo === 'string' ? marcaDeExemplo : undefined);
  const selos = def ? [simuladoAgora ? ui.selo('simulacao') : '', marcaDeExemplo ? ui.selo('exemplo', textoDoExemplo) : ''].filter(Boolean) : [];

  let persona = '';
  const v = sessao.verComo();
  if (v) {
    const pessoas = await sessao.pessoasDaObra(v.obra);
    const p = pessoas.find((x) => x.membro.id === v.membro);
    if (p) {
      persona = html`<div class="persona" role="status">
        <span class="persona-texto">Vendo como <strong>${p.membro.nome || 'Sem nome'}</strong> · ${[p.papelNome, p.forma].filter(Boolean).join(' · ')} ${ui.selo('simulado')}</span>
        ${ui.botao({ rotulo: 'Voltar a ser eu', acao: 'sair-do-ver-como', tipo: 'secundario' })}
      </div>`;
    }
  }

  const modoMemoria = (await dados.modo()) === 'memoria'
    ? html`<div class="faixa faixa-memoria" role="status">${ui.icone('alerta')}<span>Modo de visualização: neste endereço os dados não ficam guardados.</span></div>`
    : '';

  // A classe das abas já antes do cabeçalho (o sino e a chave do cabeçalho somem com as abas): sem pulo na abertura.
  // Mesma conta de porAsAbas: sem abas em "ver como" e nas telas sem casca (o sino e a chave então ficam).
  elApp().classList.toggle('com-abas', !semCasca && !sessao.verComo() && rotaComAbas(rota, { conta: perm.conta || null, obraId }));

  // A rota pode trazer o próprio cabeçalho (a tela inicial "como app de banco": cor da marca, "Olá", saldo).
  const proprio = !semCasca && def && typeof def.cabecalho === 'function';
  elTopo().classList.toggle('topo-proprio', Boolean(proprio));
  if (semCasca) {
    elTopo().innerHTML = html`${modoMemoria}`.toString();
    tirarReservaDoTopo();
  } else if (proprio) {
    let feito = null;
    try {
      feito = await def.cabecalho({ rota, perm });
    } catch (erro) {
      console.error('Erro ao desenhar o cabeçalho:', erro);
    }
    if (!atual || atual.rota !== rota) return;
    elTopo().innerHTML = html`${feito ? feito.html : ''}${modoMemoria}`.toString();
    tirarReservaDoTopo();
    if (feito && feito.acoes) ui.ligar(elTopo(), feito.acoes);
  } else {
    // Limpeza visual (06/12/2026): a primeira linha fica só com voltar, início e o título (cabe numa linha em 360 px);
    // a segunda, a "linha de situação", tem os selos da tela à esquerda e o saldo e o "ver como" à direita, sempre no
    // mesmo lugar. Tela sem selo e fora da obra (Configurações, por exemplo) não ganha a segunda linha: o saldo fica no
    // canto da primeira.
    // Modo servidor sem a conta da nuvem: o saldo deste aparelho não vale lá; o chip leva a Tijolos do app sem número.
    const semContaNoServidor = permissoes.linhaDosTijolosSemConta(perm);
    let chipDoSaldo = '';
    if (perm.conta && perm.pagaTijolos && semContaNoServidor) {
      chipDoSaldo = html`<a class="chip chip-tijolos" href="#tijolos" aria-label="Tijolos do app: entrar" title="${semContaNoServidor}" data-saldo-sem-conta>${ui.icone('tijolos')}<span>Entrar</span></a>`;
    } else if (perm.conta && perm.pagaTijolos) {
      chipDoSaldo = html`<a class="chip chip-tijolos" href="#tijolos" aria-label="Tijolos do app: ${perm.saldo}" title="Tijolos do app: créditos de uso do app">${ui.icone('tijolos')}<span data-saldo>${perm.saldo}</span></a>`;
    }
    const comFaixa = Boolean(selos.length || naObra);
    // As raízes das abas de baixo (Avisos, Obras, Ajustes) não ganham voltar nem início: a aba já diz onde a pessoa
    // está e leva de volta (achado 25 da revisão 3).
    const raizDeAba = !naObra && RAIZES_DAS_ABAS.includes(rota) && rotaComAbas(rota, { conta: perm.conta || null, obraId }) && !sessao.verComo();
    // Dentro da obra as abas de baixo não aparecem: Avisos e Ajustes ficam na linha de situação (sino e chave).
    const avisosNaObra = naObra ? quantosAvisosAgora() : 0;
    const atalhosDaObra = naObra && perm.conta ? html`<a class="botao-icone topo-atalho" href="#avisos" data-topo-avisos aria-label="${avisosNaObra ? `Avisos: ${avisosNaObra}` : 'Avisos'}" title="Avisos">${ui.icone('sino')}${avisosNaObra ? html`<span class="banco-conta" aria-hidden="true">${avisosNaObra > 9 ? '9+' : String(avisosNaObra)}</span>` : ''}</a><a class="botao-icone topo-atalho" href="#config" data-topo-ajustes aria-label="Ajustes: Configurações" title="Ajustes">${ui.icone('chaveDeBoca')}</a>` : '';
    // Cara nova (06/12/2026): o símbolo da função da tela, na cor do grupo, ao lado do título (o mesmo da grade, da tela
    // de grupo e do menu "Mais"). A primeira tela tem o cabeçalho dela; a de entrar e as sem função não têm símbolo.
    const simbolo = def && !noInicio ? simboloDaRota(def.padrao.source, def.area, def.menu && def.menu.icone) : null;
    elTopo().innerHTML = html`
      <div class="topo-linha">
        ${noInicio
          ? html`<div class="topo-marca">${ui.logo()}</div>`
          : raizDeAba ? ''
          // Um toque volta para a tela inicial, de qualquer tela (decisão do dono, 06/12/2026).
          : html`${ui.botaoIcone({ rotulo: 'Voltar', icone: 'voltar', acao: 'voltar' })}<a class="botao-icone topo-casa" href="#inicio" aria-label="Início" title="Início" data-casa>${ui.icone('inicio')}</a>`}
        ${simbolo ? html`<span class="topo-simbolo azulejo g-${ui.familiaDoIcone(simbolo)}" data-simbolo-da-tela="${simbolo}">${ui.icone(simbolo)}</span>` : ''}
        <div class="topo-titulos">
          ${naObra ? html`<p class="rotulo topo-obra">${perm.obra.nome || 'Obra'}</p>` : ''}
          <h1 class="topo-titulo${noInicio ? ' topo-titulo-marca' : ''}">${titulo}</h1>
        </div>
        <div class="topo-lado">
          ${comFaixa && !naObra ? '' : chipDoSaldo}
          ${noInicio && perm.conta ? html`<a class="botao-icone" href="#config" aria-label="Configurações" title="Configurações">${ui.icone('chaveDeBoca')}</a>` : ''}
        </div>
      </div>
      ${comFaixa ? html`<div class="topo-faixa">
        <div class="selos" data-selos-da-rota>${selos}</div>
        <div class="topo-faixa-lado">
          ${naObra ? '' : chipDoSaldo}
          ${podeVerComo ? html`<button class="botao-icone chip-ver-como" type="button" data-acao="ver-como" aria-label="Ver como outra pessoa" title="Ver como outra pessoa">${ui.icone('lupaPessoa')}</button>` : ''}
          ${atalhosDaObra}
        </div>
      </div>` : ''}
      ${persona}
      ${modoMemoria}`.toString();
    tirarReservaDoTopo();
  }

  // As abas de baixo (Início, Obras, Interage, Avisos, Ajustes) antes da barra da frase: ela mede a altura das duas.
  await porAsAbas({ rota, conta: perm.conta || null, obraId, esconder: semCasca || Boolean(sessao.verComo()) });
  if (!atual || atual.rota !== rota) return;

  const barra = elBarra();
  // A barra "como o WhatsApp" (anexo, texto, foto e microfone): só na tela inicial e no Resumo da obra.
  // Desenhada uma vez por tela: redesenhar o cabeçalho (saldo que mudou) não apaga o que a pessoa escreveu.
  if (!semCasca && def && typeof def.barraDeBaixo === 'function' && (!obraId || naObra)) {
    const chave = `${rota}|${perm.conta ? perm.conta.id : ''}`;
    if (barra.dataset.barraDe !== chave) {
      barra.innerHTML = '';
      // A barra do espaço da Comunidade (barra: 'comunidade'): a própria, de 5 botões; o nome "Navegação do …" quem põe
      // é ela (js/telas/comunidade/casca.js, barraDoEspaco).
      const doEspaco = def.barra === 'comunidade';
      barra.className = doEspaco ? 'barra barra-comunidade' : 'barra barra-zap';
      if (doEspaco) barra.removeAttribute('aria-label');
      else barra.setAttribute('aria-label', 'Escrever, falar, foto ou anexo');
      barra.dataset.barraDe = chave;
      try {
        guardarFraseDaBarra(barra);
        def.barraDeBaixo(barra, { rota, obraId, ir: (destino) => irPelaBarra(ir, destino) });
      } catch (erro) {
        console.error('Erro ao desenhar a barra de baixo:', erro);
      }
    }
    barra.hidden = false;
    elApp().classList.remove('com-barra');
    elApp().classList.add('com-barra-zap');
    return;
  }
  elApp().classList.remove('com-barra-zap');
  if (barra.dataset.barraDe) {
    delete barra.dataset.barraDe;
    barra.className = 'barra';
    barra.setAttribute('aria-label', 'Áreas da obra');
    barra.dispatchEvent(new CustomEvent('barra-saiu'));
  }
  if (naObra && !semCasca) {
    const abas = abasDoPapel(perm.papel, perm.obra);
    const ativa = abaAtiva(def, rota, obraId, abas);
    barra.innerHTML = html`<div class="barra-dentro">${abas.map((a) => html`<a class="barra-item" href="#obra-${obraId}${a.sufixo}" data-aba="${a.id}"${a.id === ativa ? ui.cru(' aria-current="page"') : ''}>${ui.icone(a.icone)}<span>${a.rotulo}</span></a>`)}</div>`.toString();
    barra.hidden = false;
    elApp().classList.add('com-barra');
  } else {
    barra.hidden = true;
    barra.innerHTML = '';
    elApp().classList.remove('com-barra');
  }
}

async function abrirVerComo() {
  if (!atual || !atual.obraId) return;
  const obraId = atual.obraId;
  if (!(await sessao.podeVerComo(obraId))) return;
  const pessoas = await sessao.pessoasDaObra(obraId);
  const ligado = sessao.emVerComo();
  const f = ui.folha({
    titulo: 'Ver como',
    selos: ui.selo('simulacao'),
    conteudo: html`
      <p class="folha-texto">Veja o app como outra pessoa da obra, neste aparelho. O que for feito assim fica marcado como "simulado neste aparelho".</p>
      ${pessoas.length > 1
        ? ui.lista(pessoas.map((p) => ({
          titulo: p.membro.nome || 'Sem nome',
          sub: [p.papelNome, p.forma, p.eu ? 'você' : ''].filter(Boolean).join(' · '),
          lado: p.atual ? 'agora' : '',
          icone: 'pessoa',
          acao: 'escolher-pessoa',
          dados: { id: p.membro.id || '', eu: p.eu ? 'sim' : '' },
        })))
        : ui.nota({ tipo: 'info', texto: 'Esta obra ainda só tem você. Convide pessoas para ver como elas enxergam o app.' })}
      ${ligado ? ui.botao({ rotulo: 'Voltar a ser eu', acao: 'voltar-a-ser-eu', tipo: 'secundario', largo: true }) : ''}`,
    acoes: {
      'escolher-pessoa': async (el) => {
        f.fechar();
        if (el.dataset.eu === 'sim' || !el.dataset.id) {
          sessao.sairDoVerComo();
          return;
        }
        const ok = await sessao.verComoPessoa(obraId, el.dataset.id);
        if (!ok) ui.aviso('Essa pessoa não está mais na obra.', { tipo: 'erro' });
      },
      'voltar-a-ser-eu': () => {
        f.fechar();
        sessao.sairDoVerComo();
      },
    },
  });
}

// ───────────────────────── atualização sozinha ─────────────────────────

// A tela que tem um redesenho marcado (ou null). A marca é da tela: uma mudança que chega para a tela nova
// enquanto ainda está marcada a da tela anterior marca a nova (antes, ela se perdia junto com a marca velha).
let redesenhoMarcadoPara = null;
let cascaMarcada = false;

function marcarRedesenho() {
  if (redesenhoMarcadoPara && redesenhoMarcadoPara === atual) return;
  const tela = atual;
  redesenhoMarcadoPara = tela;
  const tentar = () => {
    // Outra marca (de uma tela mais nova) tomou o lugar desta.
    if (redesenhoMarcadoPara !== tela) return;
    // A pessoa já foi para outra tela: essa já nasceu com os dados novos.
    if (atual !== tela) {
      redesenhoMarcadoPara = null;
      return;
    }
    // Com uma folha aberta, ou com algo digitado na tela que ainda não foi enviado, a pessoa está no meio
    // de algo: o redesenho espera (senão apagaria o que ela escreveu).
    if (ui.folhasNaTela() > 0 || ui.temRascunho(elTela())) {
      setTimeout(tentar, 250);
      return;
    }
    redesenhoMarcadoPara = null;
    atualizar();
  };
  setTimeout(tentar, 60);
}

function marcarCasca() {
  if (cascaMarcada) return;
  cascaMarcada = true;
  setTimeout(async () => {
    cascaMarcada = false;
    // Com um redesenho marcado para esta tela, ele já desenha o cabeçalho de novo.
    if (!atual || !atual.perm || (redesenhoMarcadoPara && redesenhoMarcadoPara === atual)) return;
    const minhaVez = vez;
    try {
      const perm = await permissoes.contexto(atual.obraId || null);
      if (minhaVez !== vez) return;
      atual.perm = perm;
      await desenharCasca();
    } catch (erro) {
      console.error('Erro ao atualizar o cabeçalho:', erro);
    }
  }, 80);
}

// Modo servidor com a conta do servidor: o saldo do cabeçalho (e o de "pode?") é o da conta no servidor. O contexto
// (js/permissoes.js) lê a cópia que pagamentos.tijolosDoServidor guarda; ela é pedida de novo ao abrir uma tela (no
// máximo uma vez a cada 30 segundos), depois de cada gasto ou devolução no servidor e ao entrar com o número. Quando
// o número muda, o cabeçalho é desenhado de novo. Sem servidor, nada disso acontece.
const INTERVALO_DO_SALDO_DO_SERVIDOR_MS = 30 * 1000;
let saldoDoServidorPedidoEm = null;
let pedindoSaldoDoServidor = null;
let deNovoSaldoDoServidor = false;

function atualizarSaldoDoServidor(forcar = false) {
  if (!modoServidor() || !entrouNoServidor()) return;
  if (pedindoSaldoDoServidor) {
    if (forcar) deNovoSaldoDoServidor = true;
    return;
  }
  const agora = tempo.milissegundos();
  if (!forcar && saldoDoServidorPedidoEm !== null && agora - saldoDoServidorPedidoEm < INTERVALO_DO_SALDO_DO_SERVIDOR_MS) return;
  saldoDoServidorPedidoEm = agora;
  pedindoSaldoDoServidor = (async () => {
    const pagamentos = await import('./servicos/pagamentos.js');
    const numero = (t) => (t && t.ok ? t.resumo.saldo.usavel : null);
    const antes = numero(await pagamentos.tijolosGuardados());
    const depois = await pagamentos.tijolosDoServidor();
    if (depois.ok && numero(depois) !== antes) marcarCasca();
  })().catch((erro) => {
    console.error('Não deu para atualizar o saldo do servidor:', erro);
  }).finally(() => {
    pedindoSaldoDoServidor = null;
    if (deNovoSaldoDoServidor) {
      deNovoSaldoDoServidor = false;
      atualizarSaldoDoServidor(true);
    }
  });
}

function aoMudarDados(aviso) {
  if (aviso.colecoes.has('tudo')) {
    pilha.length = 0;
    navegar();
    return;
  }
  if (!atual) return;
  if ([...aviso.colecoes].some((c) => atual.observa.has(c))) marcarRedesenho();
  else if (['tijolos', 'contas', 'obras', 'membros', 'combinados'].some((c) => aviso.colecoes.has(c))) marcarCasca();
}

// ───────────────────────── service worker ─────────────────────────

let registroSw = null;
let pediuTroca = false;

function oferecerVersaoNova(reg) {
  ui.aviso('Nova versão: toque para atualizar.', {
    tipo: 'info',
    duracao: 0,
    acao: {
      rotulo: 'Atualizar',
      fn: () => {
        if (reg.waiting) {
          pediuTroca = true;
          reg.waiting.postMessage({ tipo: 'ativar' });
        } else {
          // Outra aba já trocou a versão (não há mais versão esperando): esta só precisa recarregar.
          location.reload();
        }
      },
    },
  });
}

async function ligarServiceWorker() {
  let sw;
  try {
    // Em moldura restrita, só ler esta propriedade já pode dar erro.
    sw = window.isSecureContext && 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  } catch {
    sw = null;
  }
  if (!sw || new URLSearchParams(location.search).has('sem-sw')) return;
  // Dentro do Claude (window.claude existe) o app não registra o service worker (docs de capacidades do visor).
  try {
    if (typeof window.claude !== 'undefined' && window.claude) return;
  } catch { /* segue */ }
  try {
    const reg = await sw.register('sw.js');
    registroSw = reg;
    sw.addEventListener('controllerchange', () => {
      if (pediuTroca) {
        pediuTroca = false;
        location.reload();
      }
    });
    if (reg.waiting && sw.controller) oferecerVersaoNova(reg);
    reg.addEventListener('updatefound', () => {
      const novo = reg.installing;
      if (!novo) return;
      novo.addEventListener('statechange', () => {
        if (novo.state === 'installed' && sw.controller) oferecerVersaoNova(reg);
      });
    });
    let ultimaBusca = tempo.milissegundos();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && tempo.milissegundos() - ultimaBusca > 30 * 60 * 1000) {
        ultimaBusca = tempo.milissegundos();
        reg.update().catch(() => {});
      }
    });
  } catch {
    // Sem service worker (navegador antigo, moldura restrita): o app segue funcionando com internet.
  }
}

/**
 * Situação do uso sem internet, perguntada ao service worker.
 * @returns {Promise<{disponivel: boolean, pronto: boolean, versao: string|null, total: number, noCache: number, naCopia: number,
 *   noClaude: boolean}>} noClaude: aberto dentro do Claude, onde o uso sem internet não vale
 */
export async function estadoSemInternet() {
  const nada = { disponivel: false, pronto: false, versao: null, total: 0, noCache: 0, naCopia: 0, noClaude: false };
  // Dentro do Claude o app não registra o service worker (ligarServiceWorker): o uso sem internet não vale aqui.
  if (typeof window.claude !== 'undefined' && window.claude) return { ...nada, noClaude: true };
  let sw;
  try {
    sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  } catch {
    sw = null;
  }
  if (!sw) return nada;
  const ativo = sw.controller || (registroSw && registroSw.active);
  if (!ativo) return { ...nada, disponivel: true };
  return new Promise((resolver) => {
    const canal = new MessageChannel();
    const relogio = setTimeout(() => resolver({ ...nada, disponivel: true }), 3000);
    canal.port1.onmessage = (evento) => {
      clearTimeout(relogio);
      const e = evento.data || {};
      const total = Number(e.total) || 0;
      const noCache = Number(e.noCache) || 0;
      const naCopia = Number(e.naCopia) || 0;
      resolver({ disponivel: true, pronto: total > 0 && (noCache >= total || naCopia >= total), versao: e.versao || null, total, noCache, naCopia });
    };
    try {
      ativo.postMessage({ tipo: 'estado' }, [canal.port2]);
    } catch {
      clearTimeout(relogio);
      resolver({ ...nada, disponivel: true });
    }
  });
}

// ───────────────────────── partida ─────────────────────────

let iniciado = false;

/** Liga o app. Chamada uma vez, quando a página abre. */
export async function iniciar() {
  if (iniciado) return;
  iniciado = true;
  await dados.abrir();
  ui.ligar(elTopo(), {
    voltar: () => voltar(),
    'ver-como': () => abrirVerComo(),
    'sair-do-ver-como': () => sessao.sairDoVerComo(),
  });
  window.addEventListener('hashchange', () => {
    // O link de teste do espaço aberto com o app já na tela: a marca fica guardada neste aparelho e o app abre de
    // novo, porque a instalação é lida uma vez por partida (js/instalacao.js, conferirLinkDeTeste).
    if (conferirLinkDeTeste()) {
      location.reload();
      return;
    }
    ui.limparAvisosDaTelaAnterior();
    navegar();
  });
  dados.aoMudar(aoMudarDados);
  sessao.aoMudar(() => navegar({ manterRolagem: true }));
  // Modo servidor: gasto ou devolução no servidor (js/permissoes.js) e entrar ou sair da conta mudam o saldo do cabeçalho.
  window.addEventListener('goi-tijolos-do-servidor', () => atualizarSaldoDoServidor(true));
  aoMudarServidor(() => {
    atualizarSaldoDoServidor(true);
    marcarCasca();
  });
  // Prumo: ligado ao cliente do servidor; só aparece no modo servidor e com a política em dados/instalacao.json.
  await ligarPrumoNaNuvem();
  // Preços de referência: no modo servidor vêm de lá (GET /v1/precos/<UF>/ultimo), com a cópia de dados/ como reserva.
  await ligarPrecosNaNuvem();
  const primeiraTela = navegar();
  // O service worker não fica esperando a carga do pacote de conteúdo: é registrado quando a primeira tela
  // sai ou depois de 2 segundos, o que vier primeiro.
  await Promise.race([primeiraTela.catch(() => {}), new Promise((resolver) => { setTimeout(resolver, 2000); })]);
  ligarServiceWorker();
  // Sincronização: só faz alguma coisa com o servidor ligado em Configurações › Avançado (desligada por padrão).
  sync.iniciar();
  ligarAvisosDaNuvem();
  dados.pedirPersistencia();
  await primeiraTela;
  rodarAoAbrir();
}

// Modo servidor (endereço preenchido em dados/instalacao.json): o que a sincronização tem a dizer à pessoa (conflito,
// obra de que ela saiu ou que o titular apagou, parte recusada) vira um aviso na tela, uma vez por sincronização.
// Sem servidor, nada muda aqui (a sincronização antiga mostra a situação em Configurações).
const CHAVE_DO_ULTIMO_AVISO_DA_NUVEM = 'servidor-ultimo-aviso';
const ESPERA_DO_AVISO_DA_NUVEM = 1500;
let conferenciaDaNuvem = null;

function ligarAvisosDaNuvem() {
  sync.aoMudar(() => {
    if (conferenciaDaNuvem || !modoServidor() || !entrouNoServidor()) return;
    conferenciaDaNuvem = setTimeout(async () => {
      conferenciaDaNuvem = null;
      try {
        const e = await sync.estado();
        const u = e && e.nuvem && !e.enviando ? e.ultimo : null;
        if (!u || u.motivo !== 'aviso' || typeof u.erro !== 'string' || !u.erro || typeof u.quando !== 'string') return;
        if (dados.local.ler(CHAVE_DO_ULTIMO_AVISO_DA_NUVEM) === u.quando) return;
        dados.local.gravar(CHAVE_DO_ULTIMO_AVISO_DA_NUVEM, u.quando);
        ui.aviso(u.erro, { tipo: 'info' });
      } catch (erro) {
        console.warn('Não deu para ler a situação da nuvem:', erro && erro.message ? erro.message : erro);
      }
    }, ESPERA_DO_AVISO_DA_NUVEM);
  });
}

/** Roda, uma de cada vez e sem segurar a tela, o que as áreas pediram para fazer quando o app abre. */
async function rodarAoAbrir() {
  await carregarTelas();
  for (const { area, fn } of registro.aoAbrir) {
    try {
      await fn();
    } catch (erro) {
      console.warn(`A área "${area}" não conseguiu terminar o que faz ao abrir o app:`, erro);
    }
  }
}

if (typeof document !== 'undefined') {
  iniciar().catch((erro) => {
    console.error('O app não conseguiu abrir:', erro);
    const tela = elTela();
    if (tela) {
      tela.innerHTML = ui.vazio({ icone: 'alerta', titulo: 'O app não conseguiu abrir', texto: 'Feche e abra de novo. Se você estiver sem internet, abra uma vez com internet.' }).toString();
    }
  });
}
