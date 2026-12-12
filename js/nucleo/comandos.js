// Regras da barra de baixo para achar e abrir qualquer função do app pelo que a pessoa escreve ou fala (decisão do
// dono, 06/12/2026: "as funções em camadas podem ficar escondidas, porque vai ter a IA; quando ele perguntar, a gente
// consegue puxar tudo no chat"). Sem IA: estas regras. Com IA (dentro do Claude): js/servicos/ia.js, entenderComando,
// com a lista fechada das funções; o que a IA devolve é conferido em js/nucleo/ia-validar.js (validarComando).
//
// - acharFuncoes(texto, indice, obras): até 3 funções do índice (js/comandos.js), cada uma com a nota de confiança
//   (0 a 100), a ação ("abrir", "exportar" ou "nova") e a obra citada pelo nome ("planilha da piscina aquecida").
//   Entende frase de conversa ("quero ver", "abre", "cadê", "onde fica", "me mostra", "como faço para"), sem acento,
//   maiúscula, plural, erro de digitação comum e fala transcrita. HTML colado vira texto (as marcas saem).
// - perguntaDeNumero(texto): a pergunta de número da obra atual que o app já sabe responder (gasto do mês, previsto,
//   andamento, quem veio hoje, pedidos abertos, saldo de Tijolos do app). respostaDoNumero monta o texto com os números
//   de js/nucleo/painel.js (painelDaObra): nenhuma conta nova aqui.
// - Quem pode abrir o quê NÃO é decidido aqui: a tela marca no índice o que o papel da pessoa abre (`liberada`), pela
//   mesma conta das telas dos grupos (js/telas/grupo.js, destinoDaFuncao). Função não liberada volta marcada, para a
//   tela dizer "Essa parte não está liberada para você nesta obra." sem mostrar valor (critério 4).
// Puro: sem tela, sem banco, sem rede, sem relógio. Roda também no Node (testes de unidade).

import { formatarReais } from './dinheiro.js';

/** Abaixo desta nota a função não entra na resposta. */
export const NOTA_MINIMA = 50;
/**
 * Sem verbo de abrir ("quero ver", "abre", "cadê"...), a melhor função precisa chegar a esta nota. Exceção
 * (conferência do Painel da obra, 06/12/2026): o sinônimo exato que explica metade das palavras ("garantia do piso",
 * "pix do pedreiro") também vale, marcado como `provavel` (a resposta mostra as candidatas).
 */
export const NOTA_SEGURA = 70;
/** A parte do texto que o sinônimo exato precisa explicar para valer abaixo da NOTA_SEGURA (não vale em pergunta). */
export const COBERTURA_DO_EXATO = 0.5;
const COMECO_DE_PERGUNTA = /^(quanto|quantos|quantas|qual|quais|quem|como|onde|quando|por que|porque)\b/;
/**
 * Funções que valem só pela NOTA_SEGURA: nome de material ("tijolo baiano", "comprar tijolos" é pedido de material) e
 * Estilos de casa, cujo sinônimo "fachada" também é parte da obra ("emboço da fachada" é serviço, não a galeria).
 */
const SO_PELA_NOTA_SEGURA = new Set(['tijolos', 'estilos']);
/** Quantas funções a resposta mostra (a primeira e mais duas). */
export const MAXIMO_DE_RESULTADOS = 3;
/** O que dá para fazer com uma função pela barra (além de abrir, só onde a tela já tem o botão). */
export const ACOES_DO_COMANDO = Object.freeze(['abrir', 'exportar', 'nova']);
/** Formatos do "exportar" (o botão de gerar que a tela já tem). */
export const FORMATOS = Object.freeze(['pdf', 'csv']);
/** O que a pessoa lê quando a função (ou o número) não é do papel dela na obra. */
export const NAO_LIBERADA = 'Essa parte não está liberada para você nesta obra.';
/** Tamanho máximo do texto lido (o resto não entra). */
export const TEXTO_MAXIMO = 500;

/**
 * As perguntas de número que o app já sabe responder da obra atual. `abre`: as funções do índice que a resposta
 * oferece (a primeira liberada vira o botão principal); `valores`: a resposta mostra dinheiro (só para quem vê preço).
 */
export const NUMEROS = Object.freeze([
  Object.freeze({ chave: 'gasto', nome: 'Gasto do mês', abre: Object.freeze(['planilha', 'orcamento']), valores: true }),
  Object.freeze({ chave: 'previsto', nome: 'Previsto do mês', abre: Object.freeze(['previsto', 'planilha']), valores: true }),
  Object.freeze({ chave: 'andamento', nome: 'Andamento da obra', abre: Object.freeze(['cronograma']), valores: false }),
  Object.freeze({ chave: 'presenca', nome: 'Quem veio hoje', abre: Object.freeze(['presencas']), valores: false }),
  Object.freeze({ chave: 'pedidos', nome: 'Pedidos abertos', abre: Object.freeze(['compras']), valores: false }),
  Object.freeze({ chave: 'saldo', nome: 'Saldo de Tijolos do app', abre: Object.freeze(['tijolos']), valores: false }),
]);

/** O número pela chave (ou null). */
export function numeroDaChave(chave) {
  return NUMEROS.find((n) => n.chave === chave) || null;
}

// ───────────────────────── o texto ─────────────────────────

// Palavras de ligação: saem do texto e dos sinônimos.
const LIGACAO = new Set([
  'a', 'o', 'as', 'os', 'um', 'uma', 'uns', 'umas', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'nas', 'nos',
  'num', 'numa', 'para', 'pra', 'pro', 'pras', 'pros', 'por', 'pelo', 'pela', 'pelos', 'pelas', 'com', 'e', 'ao', 'aos',
  'd', 'q', 'pa',
]);

// Palavras de conversa e de pedido de abrir: ficam no texto (um sinônimo pode usar), mas não contam contra a nota
// quando sobram ("quero ver a planilha" é tão certo quanto "planilha").
const CONVERSA = new Set([
  'eu', 'me', 'mim', 'meu', 'minha', 'meus', 'minha', 'nosso', 'nossa', 'voce', 'vc', 'ce', 'oi', 'ola', 'ai', 'la',
  'aqui', 'ali', 'isso', 'esse', 'essa', 'este', 'esta', 'aquele', 'aquela', 'aquilo', 'tudo', 'todo', 'toda', 'todos',
  'todas', 'so', 'ja', 'agora', 'hoje', 'favor', 'pfv', 'pf', 'pfvr', 'obrigado', 'obrigada', 'ne', 'entao', 'tipo',
  'mesmo', 'que', 'quero', 'queria', 'gostaria', 'preciso', 'precisava', 'pode', 'poderia', 'podia', 'consegue',
  'consigo', 'tenho', 'temos', 'dar', 'deixa', 'vamos', 'vai', 'ver', 'abrir', 'mostrar', 'cade', 'onde', 'fica', 'ficar', 'esta', 'ta',
  'tem', 'achar', 'encontrar', 'como', 'fazer', 'ir', 'entrar', 'acessar', 'olhar', 'olhada', 'quanto', 'quantos',
  'quanta', 'quantas', 'qual', 'quais', 'quem', 'mandar', 'enviar', 'baixar', 'imprimir', 'compartilhar', 'exportar',
  'gerar', 'pdf', 'csv', 'excel', 'whatsapp', 'zap', 'wpp', 'novo', 'nova', 'obra', 'app', 'aplicativo', 'tela',
  'parte', 'coisa', 'negocio', 'ponto', 'virgula', 'interrogacao', 'exclamacao', 'final', 'rapido', 'rapidinho', 'la',
  'ate', 'sobre', 'mais', 'ainda', 'bem', 'certo', 'sim', 'nao', 'tambem', 'tb', 'tbm', 'e', 'era', 'ser', 'foi',
]);

// Formas de verbo e da fala que viram uma só ("abre" e "abra" viram "abrir").
const FORMAS = Object.freeze({
  abre: 'abrir', abra: 'abrir', abri: 'abrir', abrindo: 'abrir', mostra: 'mostrar', mostre: 'mostrar', mostrando: 'mostrar',
  manda: 'mandar', mande: 'mandar', mandem: 'mandar', envia: 'enviar', envie: 'enviar', baixa: 'baixar', baixe: 'baixar',
  imprime: 'imprimir', imprima: 'imprimir', compartilha: 'compartilhar', compartilhe: 'compartilhar', exporta: 'exportar',
  exporte: 'exportar', gera: 'gerar', gere: 'gerar', paga: 'pagar', pague: 'pagar', pagando: 'pagar', tira: 'tirar',
  tire: 'tirar', fecha: 'fechar', feche: 'fechar', faz: 'fazer', faca: 'fazer', faco: 'fazer', cadastra: 'cadastrar',
  cadastre: 'cadastrar', convida: 'convidar', convide: 'convidar', marca: 'marcar', marque: 'marcar', pede: 'pedir',
  ve: 'ver', veja: 'ver', calcula: 'calcular', calcule: 'calcular', simula: 'simular', simule: 'simular', troca: 'trocar',
  troque: 'trocar', muda: 'mudar', mude: 'mudar', confirma: 'confirmar', confirme: 'confirmar', aprova: 'aprovar',
  aprove: 'aprovar', registra: 'registrar', registre: 'registrar', lanca: 'lancar', lance: 'lancar', acerta: 'acertar',
  acerte: 'acertar', termina: 'terminar', encerra: 'encerrar', bate: 'bater', bata: 'bater', fotografa: 'fotografar',
  indica: 'indicar', indique: 'indicar', adiciona: 'adicionar', adicione: 'adicionar', inclui: 'incluir', inclua: 'incluir',
  coloca: 'colocar', coloque: 'colocar', bota: 'colocar', bote: 'colocar', cria: 'criar', crie: 'criar', acha: 'achar',
  ache: 'achar', procura: 'procurar', procure: 'procurar', consulta: 'consultar', consulte: 'consultar', cad: 'cade',
  kd: 'cade', vc: 'voce', tbm: 'tambem', pdf: 'pdf', zapzap: 'zap', uatsap: 'whatsapp', watsap: 'whatsapp',
  whats: 'whatsapp', wats: 'whatsapp', zapp: 'zap', orcamentos: 'orcamento',
});

// Palavras que existem e que o leitor não troca por outra parecida (só palavra desconhecida, que tem cara de erro de
// digitação, é comparada por semelhança): "areia" não vira "área", "pessoal" não vira "pessoa".
const PALAVRAS_CONHECIDAS = [
  'pessoal', 'bom', 'boa', 'dia', 'tarde', 'noite', 'cimento', 'areia', 'brita', 'tijolo', 'bloco', 'ferro', 'telha',
  'laje', 'reboco', 'piso', 'parede', 'porta', 'janela', 'massa', 'tinta', 'cal', 'argamassa', 'viga', 'pilar',
  'sapata', 'muro', 'telhado', 'banheiro', 'cozinha', 'sala', 'quarto', 'quintal', 'garagem', 'area', 'semana', 'mes',
  'ano', 'ontem', 'amanha', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado', 'domingo', 'registro', 'chuva',
  'sol', 'vale', 'valor', 'preco', 'custa', 'custo', 'dinheiro', 'conta', 'contas', 'tudo', 'certo', 'errado', 'ok',
  'beleza', 'valeu', 'blz', 'nota', 'notas', 'mestre', 'loja', 'lojas', 'cliente', 'arquiteto', 'engenheiro',
  'paisagista', 'agronomo', 'construtor', 'contador', 'pedreiro', 'servente', 'pintor', 'eletricista', 'encanador', 'pagamento',
  'fazer', 'falta', 'faltou', 'acabou', 'chegou', 'veio', 'vem', 'saiu', 'gastei', 'gasto', 'paguei', 'pago',
];

/** Texto sem acento, em minúsculas, sem marca de HTML e sem pontuação. */
export function textoDeComando(texto) {
  return String(texto ?? '').slice(0, TEXTO_MAXIMO)
    .replace(/<[^>]*>/g, ' ')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Plural para singular, do jeito simples do português ("notas" → "nota", "cotações" → "cotacao"). */
export function singular(palavra) {
  const p = String(palavra || '');
  if (p.length <= 3 || /^\d+$/.test(p)) return p;
  if (/oes$|aes$/.test(p)) return `${p.slice(0, -3)}ao`;
  if (/ais$/.test(p)) return `${p.slice(0, -2)}l`;
  if (/eis$/.test(p) && p.length > 4) return `${p.slice(0, -3)}el`;
  if (/ois$|uis$/.test(p)) return `${p.slice(0, -2)}l`;
  if (/(r|z)es$/.test(p)) return p.slice(0, -2);
  if (/ns$/.test(p)) return `${p.slice(0, -2)}m`;
  if (/[aeiou]s$/.test(p)) return p.slice(0, -1);
  return p;
}

/** A chave de som: "orçamento" e "orsamento", "planilha" e "planilia" ficam iguais. */
function som(palavra) {
  return palavra
    .replace(/ss/g, 's').replace(/ch/g, 'x').replace(/lh/g, 'li').replace(/nh/g, 'ni')
    .replace(/c(?=[ei])/g, 's').replace(/z/g, 's').replace(/y/g, 'i').replace(/w/g, 'v').replace(/k/g, 'c')
    .replace(/^h/, '')
    .replace(/(.)\1+/g, '$1');
}

// As palavras de conversa como ficam depois do singular ("todos" → "todo", "mais" → "mal").
const CONVERSA_S = new Set([...CONVERSA].map((p) => singular(p)));

function forma(palavra) {
  return Object.hasOwn(FORMAS, palavra) ? FORMAS[palavra] : palavra;
}

/** As palavras do texto, prontas para comparar (sem ligação, na forma de dicionário e no singular). */
export function palavrasDoComando(texto) {
  return textoDeComando(texto).split(' ').filter(Boolean).map(forma).filter((p) => !LIGACAO.has(p)).map(singular);
}

// Distância de edição com troca de vizinhas ("planilah" → "planilha" é 1).
function distancia(a, b, limite) {
  if (Math.abs(a.length - b.length) > limite) return limite + 1;
  const linhas = [];
  for (let i = 0; i <= a.length; i += 1) {
    linhas.push(new Array(b.length + 1).fill(0));
    linhas[i][0] = i;
  }
  for (let j = 0; j <= b.length; j += 1) linhas[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    let menor = Infinity;
    for (let j = 1; j <= b.length; j += 1) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(linhas[i - 1][j] + 1, linhas[i][j - 1] + 1, linhas[i - 1][j - 1] + custo);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, linhas[i - 2][j - 2] + 1);
      linhas[i][j] = v;
      if (v < menor) menor = v;
    }
    if (menor > limite) return limite + 1;
  }
  return linhas[a.length][b.length];
}

// ───────────────────────── o índice preparado ─────────────────────────

const preparados = new WeakMap();

function prepararSinonimo(s) {
  const palavras = palavrasDoComando(s);
  return palavras.length ? { palavras, sons: palavras.map(som) } : null;
}

/**
 * O índice pronto para comparar (guardado por índice): os sinônimos de cada entrada já em palavras, e o vocabulário
 * das palavras conhecidas.
 */
function prepararIndice(indice) {
  const lista = Array.isArray(indice) ? indice : [];
  if (preparados.has(lista)) return preparados.get(lista);
  const conhecidas = new Set();
  const juntar = (texto) => {
    for (const p of palavrasDoComando(texto)) {
      conhecidas.add(p);
      conhecidas.add(som(p));
    }
  };
  for (const p of [...CONVERSA, ...PALAVRAS_CONHECIDAS, ...Object.keys(FORMAS), ...Object.values(FORMAS)]) juntar(p);
  const entradas = [];
  for (const e of lista) {
    if (!e || typeof e !== 'object' || typeof e.chave !== 'string') continue;
    const sinonimos = [];
    const vistos = new Set();
    const somar = (texto, acao) => {
      if (typeof texto !== 'string') return;
      const s = prepararSinonimo(texto);
      if (!s) return;
      const chave = `${acao}|${s.palavras.join(' ')}`;
      if (vistos.has(chave)) return;
      vistos.add(chave);
      sinonimos.push({ ...s, acao });
      juntar(texto);
    };
    if (typeof e.nome === 'string' && e.nomeBusca !== false) somar(e.nome, 'abrir');
    for (const s of Array.isArray(e.sinonimos) ? e.sinonimos : []) somar(s, 'abrir');
    const acoes = e.acoes && typeof e.acoes === 'object' ? e.acoes : {};
    for (const acao of ['exportar', 'nova']) {
      const a = acoes[acao];
      if (!a || typeof a !== 'object') continue;
      for (const s of Array.isArray(a.sinonimos) ? a.sinonimos : []) somar(s, acao);
    }
    entradas.push({ entrada: e, sinonimos });
  }
  const pronto = { entradas, conhecidas };
  preparados.set(lista, pronto);
  return pronto;
}

// ───────────────────────── a comparação ─────────────────────────

/** Uma palavra do sinônimo contra uma do texto: 1 igual, 0,9 parecida (erro de digitação), 0 diferente. */
function parecida(sinonimo, somDoSinonimo, palavra, somDaPalavra, conhecidas) {
  if (sinonimo === palavra || somDoSinonimo === somDaPalavra) return 1;
  // Palavra que existe não vira outra; número e palavra curta só valem iguais.
  if (conhecidas.has(palavra) || conhecidas.has(somDaPalavra)) return 0;
  if (sinonimo.length < 5 || palavra.length < 4 || /\d/.test(palavra) || sinonimo[0] !== palavra[0]) return 0;
  const limite = sinonimo.length >= 9 ? 2 : 1;
  const d = Math.min(distancia(sinonimo, palavra, limite), distancia(somDoSinonimo, somDaPalavra, limite));
  return d <= limite ? 0.9 : 0;
}

/** Cada palavra do sinônimo acha uma do texto (cada palavra do texto serve uma vez). null se faltar alguma. */
function casar(sinonimo, texto, conhecidas) {
  const usadas = new Set();
  let soma = 0;
  for (let i = 0; i < sinonimo.palavras.length; i += 1) {
    let melhor = 0;
    let onde = -1;
    for (let j = 0; j < texto.palavras.length; j += 1) {
      if (usadas.has(j)) continue;
      const q = parecida(sinonimo.palavras[i], sinonimo.sons[i], texto.palavras[j], texto.sons[j], conhecidas);
      if (q > melhor) {
        melhor = q;
        onde = j;
        if (q === 1) break;
      }
    }
    if (!melhor) return null;
    usadas.add(onde);
    soma += melhor;
  }
  return { qualidade: soma / sinonimo.palavras.length, usadas };
}

function especificidade(n) {
  if (n >= 3) return 1;
  return n === 2 ? 0.92 : 0.85;
}

// "quero ver", "abre", "cadê", "onde fica", "me mostra", "como faço para", "ir para"...
const PEDIDO_DE_ABRIR = /\b(quero ver|queria ver|quero olhar|deixa eu ver|deixa ver|abre|abra|abrir|abri|cade|kd|onde (fica|esta|ta|tem|acho|encontro|vejo)|me mostra|mostra|mostre|mostrar|como (faco|faz|que faz|que faco|eu faco|posso) (para|pra|pro)?|ir (para|pra|pro)|vai (para|pra|pro)|entrar (em|no|na)|acessar|ver (a|o|as|os|minha|meu|minhas|meus)|da uma olhada|dar uma olhada|preciso ver|quero acessar|quero abrir)\b/;
// "manda a planilha em PDF", "baixar a planilha", "mandar o orçamento no WhatsApp".
const PEDIDO_DE_EXPORTAR = /\b(manda|mande|mandar|envia|envie|enviar|baixa|baixe|baixar|imprime|imprima|imprimir|compartilha|compartilhe|compartilhar|exporta|exportar|gera|gerar|pdf|csv|excel|whatsapp|whats|zap|wpp|por email|no email|salvar o arquivo|salva o arquivo)\b/;
const PEDIDO_EM_CSV = /\b(csv|excel|planilha eletronica)\b/;
// "nova obra", "novo pedido", "cadastrar na equipe".
const PEDIDO_DE_NOVA = /\b(novo|nova|novos|novas|cadastra|cadastrar|cadastre|adiciona|adicionar|adicione|inclui|incluir|inclua|criar|cria|crie|registrar|registra|colocar|coloca|botar|bota|contratar|contratei|convidar|convida|convide|indicar|indica)\b/;

/**
 * Lê a obra citada pelo nome no texto ("planilha da piscina aquecida"). As palavras gerais do nome ("casa", "obra",
 * "reforma") podem faltar quando as outras estão lá. Duas obras empatadas: nenhuma (a pessoa escolhe).
 * @returns {{obra: {id: string, nome: string}, usadas: Set<number>}|null}
 */
function acharObra(texto, obras, conhecidas) {
  const GERAIS = new Set(['casa', 'obra', 'reforma', 'construcao', 'predio', 'sobrado', 'galpao', 'apartamento', 'apto', 'projeto', 'terreno']);
  let melhor = null;
  let empate = false;
  for (const o of Array.isArray(obras) ? obras.slice(0, 500) : []) {
    if (!o || typeof o.id !== 'string' || typeof o.nome !== 'string') continue;
    const palavras = palavrasDoComando(o.nome).filter((p) => !CONVERSA_S.has(p) || GERAIS.has(p));
    if (!palavras.length) continue;
    const proprias = palavras.filter((p) => !GERAIS.has(p));
    const sinonimo = (lista) => ({ palavras: lista, sons: lista.map(som) });
    let r = casar(sinonimo(palavras), texto, conhecidas);
    let peso = r ? 1 : 0;
    if (!r && proprias.length && proprias.length < palavras.length) {
      r = casar(sinonimo(proprias), texto, conhecidas);
      peso = r ? 0.8 : 0;
    }
    if (!r) continue;
    const valor = peso * r.qualidade * 100 + palavras.length;
    if (!melhor || valor > melhor.valor) {
      melhor = { valor, obra: { id: o.id, nome: o.nome }, usadas: r.usadas };
      empate = false;
    } else if (valor === melhor.valor && melhor.obra.id !== o.id) {
      empate = true;
    }
  }
  return melhor && !empate ? { obra: melhor.obra, usadas: melhor.usadas } : null;
}

function prepararTexto(texto) {
  const palavras = palavrasDoComando(texto);
  return { palavras, sons: palavras.map(som) };
}

/** A nota de cada entrada do índice para o texto (só as que passam da mínima), da maior para a menor. */
function notasDasEntradas(entradas, t, conhecidas, sinais) {
  const contam = t.palavras.map((p) => !CONVERSA_S.has(p));
  const quantasContam = contam.filter(Boolean).length;
  const notas = [];
  for (const { entrada, sinonimos } of entradas) {
    let melhor = null;
    for (const s of sinonimos) {
      const r = casar(s, t, conhecidas);
      if (!r) continue;
      let explicadas = 0;
      for (const j of r.usadas) if (contam[j]) explicadas += 1;
      const cobertura = quantasContam ? explicadas / quantasContam : 1;
      const base = r.qualidade * especificidade(s.palavras.length);
      const nota = base * (sinais.pedeAbrir ? 0.7 + 0.3 * cobertura : 0.55 + 0.45 * cobertura);
      if (!melhor || nota > melhor.nota || (nota === melhor.nota && s.acao !== 'abrir')) melhor = { nota, acao: s.acao, cobertura, exata: r.qualidade === 1 };
    }
    if (!melhor) continue;
    // A função ganha do grupo no empate ("fotos": Fotos da obra antes do grupo Fotos).
    const nota = Math.round(melhor.nota * 100 * (entrada.tipo === 'grupo' ? 0.99 : 1));
    if (nota < NOTA_MINIMA) continue;
    const acoes = entrada.acoes && typeof entrada.acoes === 'object' ? entrada.acoes : {};
    let acao = melhor.acao;
    if (acao === 'abrir' && sinais.exportar && acoes.exportar) acao = 'exportar';
    else if (acao === 'abrir' && sinais.nova && acoes.nova && acoes.nova.peloVerbo !== false) acao = 'nova';
    const formatos = acoes.exportar && Array.isArray(acoes.exportar.formatos) ? acoes.exportar.formatos : ['pdf'];
    notas.push({
      chave: entrada.chave,
      nome: String(entrada.nome || ''),
      nota,
      acao,
      formato: acao === 'exportar' ? (formatos.includes(sinais.formato) ? sinais.formato : formatos[0]) : null,
      // A parte das palavras que contam (fora as de conversa e o nome da obra citada) que o sinônimo explica: 1 quando
      // explica todas ("Estilos de casa", "quero ver estilos de casa"). A intenção usa (js/nucleo/intencao.js).
      cobertura: Math.min(1, Math.round(melhor.cobertura * 100) / 100),
      // Se o sinônimo bate letra por letra (o sinônimo exato vale abaixo da NOTA_SEGURA, como provável).
      exata: melhor.exata,
      obra: null,
      precisaDeObra: entrada.precisaDeObra === true,
      liberada: entrada.liberada !== false,
      // Função da rede de profissionais (Marco 6): a intenção usa para não ler "preciso de um eletricista" como pedido.
      ...(entrada.rede === true ? { rede: true } : {}),
    });
  }
  return notas.sort((a, b) => b.nota - a.nota);
}

/**
 * Lê o texto da barra: a obra citada, as funções do índice que ele pede e se é pedido de abrir.
 * @param {string} texto
 * @param {object[]} indice as entradas de js/comandos.js (com `liberada` quando a tela já conferiu o papel)
 * @param {{id: string, nome: string}[]} [obras] as obras da pessoa, para achar a obra citada pelo nome
 * @returns {{funcoes: Array<{chave: string, nome: string, nota: number, acao: string, formato: string|null,
 *   cobertura: number, exata: boolean, obra: {id: string, nome: string}|null, liberada: boolean}>,
 *   obra: {id: string, nome: string}|null, pedeAbrir: boolean, vazio: boolean, restante: string, provavel: boolean,
 *   candidatas: object[]}}
 *   restante: as palavras do texto (sem acento) que sobraram tirando o nome da obra citada; cobertura (0 a 1): a parte
 *   das palavras que contam (fora as de conversa e o nome da obra citada) que o sinônimo da função explica; exata: o
 *   sinônimo bate letra por letra; provavel: a primeira ficou abaixo da NOTA_SEGURA e vale pelo sinônimo exato;
 *   candidatas: as até 3 funções acima da mínima, mesmo quando nenhuma vale (a folha "O que você quer fazer?" oferece)
 */
export function lerComando(texto, indice, obras = []) {
  const bruto = textoDeComando(texto);
  const saida = { funcoes: [], obra: null, pedeAbrir: false, vazio: !bruto, restante: bruto, provavel: false, candidatas: [] };
  if (!bruto) return saida;
  const { entradas, conhecidas } = prepararIndice(indice);
  const inteiro = prepararTexto(bruto);
  saida.pedeAbrir = PEDIDO_DE_ABRIR.test(bruto);
  const sinais = {
    exportar: PEDIDO_DE_EXPORTAR.test(bruto),
    nova: PEDIDO_DE_NOVA.test(bruto),
    formato: PEDIDO_EM_CSV.test(bruto) ? 'csv' : 'pdf',
    pedeAbrir: saida.pedeAbrir,
  };
  const achada = acharObra(inteiro, obras, conhecidas);
  let t = inteiro;
  let notas = notasDasEntradas(entradas, inteiro, conhecidas, sinais);
  if (achada) {
    const palavras = inteiro.palavras.filter((_, i) => !achada.usadas.has(i));
    const semAObra = { palavras, sons: palavras.map(som) };
    const comAObra = notasDasEntradas(entradas, semAObra, conhecidas, sinais);
    // "obra de exemplo" é a função, não a obra "Casa de exemplo": fica a leitura que explica melhor o texto. Só o nome
    // da obra com pedido de abrir vale o Resumo dela (nota 75, abaixo).
    const sobra = semAObra.palavras.filter((p) => !CONVERSA_S.has(p)).length;
    const soAObra = !comAObra.length && (saida.pedeAbrir || !sobra) ? 75 : 0;
    const melhorSem = comAObra.length ? comAObra[0].nota : soAObra;
    const melhorCom = notas.length ? notas[0].nota : 0;
    if (melhorSem + 5 >= melhorCom) {
      saida.obra = achada.obra;
      t = semAObra;
      notas = comAObra;
    }
  }
  for (const n of notas) n.obra = n.precisaDeObra ? saida.obra : null;
  saida.restante = t.palavras.join(' ');
  const quantasContam = t.palavras.filter((p) => !CONVERSA_S.has(p)).length;

  // Só o nome de uma obra ("abre a piscina aquecida"): o Resumo daquela obra.
  if (saida.obra && !notas.length && (saida.pedeAbrir || !quantasContam)) {
    const resumo = entradas.find((e) => e.entrada.especial === 'resumo');
    if (resumo) notas.push({ chave: resumo.entrada.chave, nome: String(resumo.entrada.nome || ''), nota: 75, acao: 'abrir', formato: null, cobertura: quantasContam ? 0 : 1, obra: saida.obra, liberada: resumo.entrada.liberada !== false });
  }
  if (!notas.length) return saida;
  saida.candidatas = notas.slice(0, MAXIMO_DE_RESULTADOS);
  // Sem pedido de abrir, a primeira precisa ser segura; com pedido, basta passar da mínima. O sinônimo exato que
  // explica metade das palavras ("garantia do piso") também vale, como provável.
  // Pergunta ("quanto vale o tijolo") não entra pelo sinônimo exato: o "vale" ali não é o vale do pessoal.
  if (!saida.pedeAbrir && notas[0].nota < NOTA_SEGURA) {
    if (!(notas[0].exata && notas[0].cobertura >= COBERTURA_DO_EXATO) || COMECO_DE_PERGUNTA.test(bruto) || SO_PELA_NOTA_SEGURA.has(notas[0].chave)) return saida;
    saida.provavel = true;
  }
  saida.funcoes = notas.slice(0, MAXIMO_DE_RESULTADOS);
  return saida;
}

/**
 * Até 3 funções do índice que o texto pede, da mais certa para a menos certa, com a nota de confiança (0 a 100).
 * @param {string} texto
 * @param {object[]} indice
 * @param {{id: string, nome: string}[]} [obras]
 */
export function acharFuncoes(texto, indice, obras = []) {
  return lerComando(texto, indice, obras).funcoes;
}

// ───────────────────────── perguntas de número ─────────────────────────

const PERGUNTA = /\b(quanto|quantos|quantas|qual|quais|quem|como|total|ja|ate agora|interrogado)\b/;
const DO_MES = /\b(mes|neste mes|nesse mes|este mes|esse mes|do mes|no mes|mensal)\b/;

const REGRAS_DOS_NUMEROS = [
  // Saldo de Tijolos do app ("quantos tijolos eu tenho?", "meu saldo"); não o saldo do orçamento.
  ['saldo', (t) => !/\b(orcamento|planilha|obra|banco|conta)\b/.test(t)
    && (/\bsaldo\b/.test(t) || /\bquant[oa]s? tijolos?\b.*\b(tenho|sobr|rest|ainda|app)/.test(t) || /\bquant[oa]s? (eu )?(tenho|temos|sobrou|resta|falta) (de )?tijolos?\b/.test(t) || /\btijolos? (do app )?(eu )?(tenho|sobr|rest)/.test(t) || /\bmeus tijolos\b/.test(t) || /\bquant[oa]s? creditos?\b/.test(t))],
  // Previsto do mês ("quanto era para gastar este mês?", "qual o previsto?").
  ['previsto', (t) => (/\b(previsto|prevista|previsao de gasto)\b/.test(t) && (PERGUNTA.test(t) || DO_MES.test(t)) && !/\brealizado\b/.test(t))
    || /\b(quanto|qual) .*\b(era|devia|deveria|posso|podia|pode|vou|vamos) (para |pra )?gastar\b/.test(t)],
  // Gasto do mês ("quanto gastei esse mês?", "gasto do mês").
  ['gasto', (t) => /\b(gastei|gastamos|gastou|gastaram|gasto|gastos|torrei|despesa|despesas|saiu de dinheiro|foi gasto)\b/.test(t)
    && (/\b(quanto|qual|total|quantos|interrogado)\b/.test(t) || DO_MES.test(t))
    && !/\b(previsto|planilha|orcamento|loja|nota)\b/.test(t)],
  // Andamento ("como está a obra?", "quantos por cento", "quanto falta para terminar").
  ['andamento', (t) => (/\b(andamento|avanco)\b/.test(t) && (PERGUNTA.test(t) || /\b(da obra|qual|como)\b/.test(t) || /^andamento( da obra)?$/.test(t)))
    || /\b(quantos por cento|porcentagem da obra|percentual da obra|em que pe|quanto (ja )?(fez|andou|avancou|anda)|quanto falta (para|pra) (terminar|acabar)|como (esta|ta|anda|vai) a obra)\b/.test(t)],
  // Quem veio hoje ("quem veio hoje?", "quantos vieram", "quem bateu o ponto").
  ['presenca', (t) => /\b(quem (e que )?(veio|vem|esta|ta|apareceu|chegou|trabalhou|faltou|trabalha hoje)|quantos (vieram|estao|tao|trabalharam|chegaram|tem hoje)|quem bateu (o )?ponto|presenca de hoje|presencas de hoje|quem ta na obra|quem esta na obra)\b/.test(t)],
  // Pedidos abertos ("quantos pedidos abertos?"). "O que falta chegar" não é este número (ele não conta o comprado que
  // não chegou; conferência do Painel da obra): abre Compras pelo índice.
  ['pedidos', (t) => /\b(pedidos? (aberto|abertos|em aberto|pendente|pendentes)|quantos pedidos|tem pedido)\b/.test(t)],
];

/**
 * A pergunta de número da obra que o texto faz (ou null): gasto, previsto, andamento, presenca, pedidos ou saldo.
 * @param {string} texto
 * @returns {{chave: string, nome: string}|null}
 */
export function perguntaDeNumero(texto) {
  const base = textoDeComando(texto).split(' ').map(forma).join(' ');
  if (!base) return null;
  // O ponto de interrogação some na limpeza do texto: vira uma marca.
  const t = /\?\s*$/.test(String(texto ?? '').slice(0, TEXTO_MAXIMO)) ? `${base} interrogado` : base;
  for (const [chave, regra] of REGRAS_DOS_NUMEROS) {
    if (regra(t)) {
      const n = numeroDaChave(chave);
      return { chave, nome: n.nome };
    }
  }
  return null;
}

/**
 * O texto da resposta de número, com os números que o app já calcula (painelDaObra e o saldo do cabeçalho).
 * Quem chama confere antes se a pessoa pode ver (critério 4): aqui não se decide permissão.
 * @param {string} chave de NUMEROS
 * @param {{painel?: ReturnType<typeof import('./painel.js').painelDaObra>|null, saldo?: number|null}} d
 * @returns {{texto: string, sub: string, valores: boolean, previsto: boolean}|null} null quando falta o dado
 */
export function respostaDoNumero(chave, d = {}) {
  const p = d && d.painel ? d.painel : null;
  if (chave === 'saldo') {
    const saldo = Number(d && d.saldo);
    if (!Number.isFinite(saldo)) return null;
    const n = Math.max(0, Math.round(saldo));
    return { texto: `Tijolos do app: ${n}`, sub: n === 0 ? 'Acabaram. Toque para comprar ou ver os planos.' : '', valores: false, previsto: false };
  }
  if (!p) return null;
  if (chave === 'gasto' || chave === 'previsto') {
    const g = p.gasto;
    if (!g || !Number.isSafeInteger(g.valor)) return null;
    const previsto = Number.isSafeInteger(g.previsto) && g.previsto > 0 ? g.previsto : null;
    if (chave === 'gasto') {
      let sub = 'Sem previsto para este mês.';
      if (previsto) sub = `${g.percentual}% do previsto${g.acima ? ', acima do previsto' : ''}.`;
      return { texto: `Gasto do mês: ${formatarReais(g.valor)}${previsto ? ` de ${formatarReais(previsto)}` : ''}`, sub, valores: true, previsto: Boolean(previsto) };
    }
    if (!previsto) return { texto: 'Previsto do mês: nenhuma etapa com data e valor neste mês', sub: `Gasto até agora: ${formatarReais(g.valor)}.`, valores: true, previsto: false };
    return { texto: `Previsto do mês: ${formatarReais(previsto)}`, sub: `Gasto até agora: ${formatarReais(g.valor)} (${g.percentual}%).`, valores: true, previsto: true };
  }
  if (chave === 'andamento') {
    const a = p.andamento;
    if (!a) return null;
    return { texto: `Andamento: ${a.texto}`, sub: '', valores: false, previsto: false };
  }
  if (chave === 'presenca') {
    const e = p.equipe;
    if (!e) return null;
    let texto = 'Ninguém cadastrado na equipe ainda';
    if (!e.vazia) texto = e.naObra > 0 ? `${e.naObra} de ${e.total} na obra hoje` : `Ninguém marcou presença hoje (${e.total} na equipe)`;
    return { texto: `Equipe hoje: ${texto}`, sub: '', valores: false, previsto: false };
  }
  if (chave === 'pedidos') {
    const q = p.pedidos ? Number(p.pedidos.abertos) || 0 : 0;
    return { texto: q === 0 ? 'Pedidos: nenhum aberto' : `Pedidos: ${q} ${q === 1 ? 'aberto' : 'abertos'}`, sub: '', valores: false, previsto: false };
  }
  return null;
}

/**
 * O nome da função com o nome da obra, para o balão da barra ("Planilha da obra Casa da Rua 3", "Resumo da obra Casa
 * da Rua 3"). O nome que já termina em "obra" ("Consultar a obra", "Fotos da obra", "Mais desta obra") ganha só o nome
 * da obra, sem repetir "da obra" (achado da conferência da junção A2, 07/12/2026: antes, "Consultar a obra da obra
 * Casa de exemplo"); "desta obra" vira "da obra" ("Mais da obra Casa de exemplo").
 * @param {string} nome o nome da função (js/comandos.js)
 * @param {{nome?: string}|null} obra
 * @returns {string}
 */
export function nomeComAObra(nome, obra) {
  const funcao = String(nome ?? '').trim();
  if (!obra) return funcao;
  const obraNome = String(obra.nome || '').trim() || 'sem nome';
  if (/\bobra$/i.test(funcao)) return `${funcao.replace(/\bdesta obra$/i, 'da obra')} ${obraNome}`;
  return `${funcao} da obra ${obraNome}`;
}
