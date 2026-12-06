// Conteúdo de obra que chega pronto em um pacote (conteudo/pacote.json): conferência do arquivo,
// registros que o app grava na primeira carga, busca por palavras (sem IA), previsto contra
// realizado e o resumo do desenho de chapa.
// Regras puras: sem tela, sem banco, sem rede, sem relógio e sem sorteio. Nada aqui altera a entrada.

/** Versão do pacote que o app entende. */
export const VERSAO_DO_PACOTE = 1;
/** Chave do local que vale para a obra inteira ("Toda a obra"). */
export const CHAVE_DO_LOCAL_GERAL = 'geral';
/** Diferença, em pontos, até a qual a obra está no prazo. */
export const TOLERANCIA_DO_PRAZO = 5;
/** Quantos resultados a busca devolve quando ninguém diz o limite. */
export const LIMITE_DA_BUSCA = 20;
/**
 * Peso de cada tipo de resultado na busca: guia vale mais que fato, que vale mais que projeto,
 * item e quantitativo. As chaves são os tipos de resultado que existem.
 */
export const PESO_NA_BUSCA = Object.freeze({ guia: 3, fato: 2, projeto: 1, item: 1, quantitativo: 1 });
/**
 * Pasta do site onde fica o pacote e de onde saem as imagens dele: `conteudo/pacote.json`,
 * `conteudo/p/…`, `conteudo/pt/…` e `conteudo/f/…`. É a pasta que o service worker guarda no cache do conteúdo.
 */
export const PASTA_DO_CONTEUDO = 'conteudo/';

import { etapaCobreInstalacoes } from './cronograma.js';

const MAXIMO_DE_ERROS = 30;
const ORIGENS = ['estimado', 'confirmado'];
const MES = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const CHAVE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Chave de etapa: <chave do local>--<nome da etapa em minúsculas, com hífen>.
const CHAVE_DE_ETAPA = /^[a-z0-9]+(?:-[a-z0-9]+)*--[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Endereço de imagem aceito: relativo, dentro de p/, pt/ ou f/, só com letras, dígitos, ponto,
// hífen e sublinhado. Fica de fora: barra inicial, "..", esquema (http:, data:, javascript:),
// barra invertida, espaço, "%", "?" e "#".
const URL_SEGURA = /^(?:p|pt|f)\/[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const ehTexto = (valor) => typeof valor === 'string';
const ehNumero = (valor) => typeof valor === 'number' && Number.isFinite(valor);
const ehMedida = (valor) => ehNumero(valor) && valor >= 0;
const ehPercentual = (valor) => ehNumero(valor) && valor >= 0 && valor <= 100;

/**
 * Endereço relativo de imagem que o app aceita abrir.
 * @param {unknown} url
 * @returns {boolean}
 */
export function urlSegura(url) {
  return ehTexto(url) && url.length <= 200 && URL_SEGURA.test(url) && !url.includes('..');
}

/**
 * Endereço final de uma imagem do pacote, relativo ao index.html do app. É o único lugar que sabe
 * onde as imagens ficam: toda tela usa esta função para montar o `src` de prancha, miniatura e foto.
 * O pacote guarda `p/…`, `pt/…` e `f/…`; no site, esses arquivos ficam dentro de `conteudo/`.
 * @param {unknown} url endereço como veio no pacote (ex.: 'p/exa-01-1.webp')
 * @returns {string} ex.: 'conteudo/p/exa-01-1.webp'; '' quando o endereço não é aceito
 */
export function enderecoDaImagem(url) {
  return urlSegura(url) ? `${PASTA_DO_CONTEUDO}${url}` : '';
}

/**
 * Pacote vazio: é o que fica no repositório do app (`{versao:1, obras:[]}`) até a publicação
 * trocar pelo pacote de verdade. Não tem nada para carregar.
 * @param {unknown} pacote
 * @returns {boolean}
 */
export function pacoteVazio(pacote) {
  return ehObjeto(pacote) && pacote.versao === VERSAO_DO_PACOTE && Array.isArray(pacote.obras) && pacote.obras.length === 0;
}

/**
 * Resumo (hash) do pacote: um texto curto que muda quando qualquer coisa do pacote muda.
 * Serve para o app saber se o conteudo/pacote.json publicado é outro. Não é segredo nem assinatura.
 * O mesmo pacote dá sempre o mesmo resumo (conta feita sobre o JSON compacto do pacote).
 * @param {unknown} pacote pacote já lido (o objeto, não o texto do arquivo)
 * @returns {string} ex.: 'k3f9-0a1b2c3d4e5f6a7b'
 */
export function resumoDoPacote(pacote) {
  const texto = JSON.stringify(pacote) ?? '';
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < texto.length; i += 1) {
    const letra = texto.charCodeAt(i);
    h1 = Math.imul(h1 ^ letra, 2654435761);
    h2 = Math.imul(h2 ^ letra, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hexa = (numero) => (numero >>> 0).toString(16).padStart(8, '0');
  return `${texto.length.toString(36)}-${hexa(h2)}${hexa(h1)}`;
}

// ───────────────────────── conferência do pacote ─────────────────────────

function detalheValido(detalhe) {
  if (!ehObjeto(detalhe)) return false;
  for (const campo of ['L', 'S', 'e', 'n', 'd']) if (!ehMedida(detalhe[campo])) return false;
  if (detalhe.f !== null && detalhe.f !== undefined) {
    if (!Array.isArray(detalhe.f)) return false;
    for (const ponto of detalhe.f) {
      if (!Array.isArray(ponto) || ponto.length !== 2 || !ehMedida(ponto[0]) || !ehMedida(ponto[1])) return false;
    }
  }
  return detalhe.ref === undefined || ehTexto(detalhe.ref);
}

/**
 * Confere o pacote de conteúdo antes de usar. Não confia no arquivo: olha a versão, os tipos,
 * as ligações entre local, etapa e item e se todo endereço de imagem é relativo e seguro.
 * O pacote vazio (`{versao:1, obras:[]}`) passa: não tem erro, só não tem o que carregar
 * (use `pacoteVazio` para saber).
 * @param {unknown} pacote
 * @returns {{ok: boolean, erros: string[]}}
 */
export function validarPacote(pacote) {
  const erros = [];
  let aMais = 0;
  const erro = (onde, frase) => {
    if (erros.length < MAXIMO_DE_ERROS) erros.push(onde ? `${onde}: ${frase}` : frase);
    else aMais += 1;
  };
  const fim = () => {
    if (aMais) erros.push(`E mais ${aMais} problema(s).`);
    return { ok: erros.length === 0, erros };
  };
  /** Devolve a lista, ou uma lista vazia (com erro) quando o campo não é lista. */
  const lista = (valor, onde) => {
    if (Array.isArray(valor)) return valor;
    erro(onde, 'precisa ser uma lista');
    return [];
  };
  const textoEm = (valor, onde, obrigatorio) => {
    if (!ehTexto(valor)) erro(onde, 'precisa ser um texto');
    else if (obrigatorio && !valor.trim()) erro(onde, 'não pode ficar em branco');
  };
  const serie = (valor, onde, tamanho) => {
    if (!Array.isArray(valor) || !valor.every(ehNumero)) erro(onde, 'precisa ser uma lista de números');
    else if (valor.length !== tamanho) erro(onde, `precisa ter um número para cada mês (${tamanho})`);
    else if (!valor.every(ehPercentual)) erro(onde, 'cada percentual precisa ficar entre 0 e 100');
  };

  if (!ehObjeto(pacote)) {
    erro('', 'O pacote de conteúdo não tem o formato esperado.');
    return fim();
  }
  if (pacote.versao !== VERSAO_DO_PACOTE) {
    erro('versao', `este app entende só a versão ${VERSAO_DO_PACOTE} do pacote`);
    return fim();
  }
  if (pacoteVazio(pacote)) return fim();
  textoEm(pacote.nome, 'nome', true);
  if (!ehObjeto(pacote.casa)) {
    erro('casa', 'precisa ter nome, cidade e uf');
  } else {
    textoEm(pacote.casa.nome, 'casa.nome', true);
    textoEm(pacote.casa.cidade, 'casa.cidade', false);
    if (!ehTexto(pacote.casa.uf) || !/^(?:[A-Z]{2})?$/.test(pacote.casa.uf)) erro('casa.uf', 'precisa ter 2 letras ou ficar em branco');
  }

  const meses = lista(pacote.meses, 'meses');
  meses.forEach((mes, i) => {
    if (!ehTexto(mes) || !MES.test(mes)) erro(`meses[${i}]`, 'precisa ser um mês no formato AAAA-MM');
    else if (i > 0 && ehTexto(meses[i - 1]) && mes <= meses[i - 1]) erro(`meses[${i}]`, 'os meses precisam estar em ordem, sem repetir');
  });

  const obras = lista(pacote.obras, 'obras');
  const codigosDeObra = new Set();
  obras.forEach((obra, o) => {
    const aqui = `obras[${o}]`;
    if (!ehObjeto(obra)) {
      erro(aqui, 'não tem o formato esperado');
      return;
    }
    textoEm(obra.codigo, `${aqui}.codigo`, true);
    if (ehTexto(obra.codigo)) {
      if (codigosDeObra.has(obra.codigo)) erro(`${aqui}.codigo`, `o código ${obra.codigo} está repetido`);
      codigosDeObra.add(obra.codigo);
    }
    textoEm(obra.nome, `${aqui}.nome`, true);
    textoEm(obra.descricao, `${aqui}.descricao`, false);
    lista(obra.resumo, `${aqui}.resumo`).forEach((frase, i) => textoEm(frase, `${aqui}.resumo[${i}]`, false));

    lista(obra.imagens, `${aqui}.imagens`).forEach((imagem, i) => {
      const onde = `${aqui}.imagens[${i}]`;
      if (!ehObjeto(imagem)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      if (!urlSegura(imagem.url)) erro(`${onde}.url`, 'o endereço da imagem não é aceito');
      textoEm(imagem.legenda, `${onde}.legenda`, false);
    });

    lista(obra.curvas, `${aqui}.curvas`).forEach((curva, i) => {
      const onde = `${aqui}.curvas[${i}]`;
      if (!ehObjeto(curva)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      textoEm(curva.nome, `${onde}.nome`, true);
      serie(curva.noMes, `${onde}.noMes`, meses.length);
      serie(curva.acumulado, `${onde}.acumulado`, meses.length);
    });

    const chavesDeLocal = new Set();
    lista(obra.locais, `${aqui}.locais`).forEach((local, i) => {
      const onde = `${aqui}.locais[${i}]`;
      if (!ehObjeto(local)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      if (!ehTexto(local.chave) || !CHAVE.test(local.chave)) erro(`${onde}.chave`, 'precisa ter só letras minúsculas, dígitos e hífen');
      else if (chavesDeLocal.has(local.chave)) erro(`${onde}.chave`, `a chave ${local.chave} está repetida`);
      else chavesDeLocal.add(local.chave);
      textoEm(local.nome, `${onde}.nome`, true);
    });

    const chavesDeEtapa = new Set();
    lista(obra.etapas, `${aqui}.etapas`).forEach((etapa, i) => {
      const onde = `${aqui}.etapas[${i}]`;
      if (!ehObjeto(etapa)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      if (!ehTexto(etapa.chave) || !CHAVE_DE_ETAPA.test(etapa.chave)) {
        erro(`${onde}.chave`, 'precisa ter o formato <chave do local>--<nome>, só com letras minúsculas, dígitos e hífen');
      } else if (chavesDeEtapa.has(etapa.chave)) {
        erro(`${onde}.chave`, `a chave ${etapa.chave} está repetida`);
      } else {
        chavesDeEtapa.add(etapa.chave);
        // Local que não existe já é erro logo abaixo: aqui só entra a chave que não combina com um local de verdade.
        if (chavesDeLocal.has(etapa.local) && !etapa.chave.startsWith(`${etapa.local}--`)) erro(`${onde}.chave`, 'precisa começar pela chave do local da etapa');
      }
      if (!chavesDeLocal.has(etapa.local)) erro(`${onde}.local`, 'aponta para um local que não existe');
      textoEm(etapa.nome, `${onde}.nome`, true);
      textoEm(etapa.disciplina, `${onde}.disciplina`, false);
      if (!ehNumero(etapa.ordem)) erro(`${onde}.ordem`, 'precisa ser um número');
      lista(etapa.quantitativos, `${onde}.quantitativos`).forEach((linha, q) => {
        const la = `${onde}.quantitativos[${q}]`;
        if (!ehObjeto(linha)) {
          erro(la, 'não tem o formato esperado');
          return;
        }
        textoEm(linha.descricao, `${la}.descricao`, true);
        textoEm(linha.unidade, `${la}.unidade`, false);
        if (!ehMedida(linha.quantidade)) erro(`${la}.quantidade`, 'precisa ser um número');
        if (!ORIGENS.includes(linha.origem)) erro(`${la}.origem`, 'precisa ser estimado ou confirmado');
        if (linha.grupo !== undefined) textoEm(linha.grupo, `${la}.grupo`, false);
        if (linha.observacao !== undefined) textoEm(linha.observacao, `${la}.observacao`, false);
      });
    });

    lista(obra.itens, `${aqui}.itens`).forEach((item, i) => {
      const onde = `${aqui}.itens[${i}]`;
      if (!ehObjeto(item)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      if (!chavesDeEtapa.has(item.etapa)) erro(`${onde}.etapa`, 'aponta para uma etapa que não existe');
      textoEm(item.grupo, `${onde}.grupo`, false);
      textoEm(item.codigo, `${onde}.codigo`, false);
      textoEm(item.descricao, `${onde}.descricao`, true);
      textoEm(item.unidade, `${onde}.unidade`, false);
      if (!ehMedida(item.quantidade)) erro(`${onde}.quantidade`, 'precisa ser um número');
      if (!ORIGENS.includes(item.origem)) erro(`${onde}.origem`, 'precisa ser estimado ou confirmado');
      textoEm(item.observacao, `${onde}.observacao`, false);
      if (item.detalhe !== undefined && item.detalhe !== null && !detalheValido(item.detalhe)) {
        erro(`${onde}.detalhe`, 'o desenho de chapa não tem o formato esperado');
      }
    });

    lista(obra.projetos, `${aqui}.projetos`).forEach((projeto, i) => {
      const onde = `${aqui}.projetos[${i}]`;
      if (!ehObjeto(projeto)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      textoEm(projeto.codigo, `${onde}.codigo`, true);
      textoEm(projeto.titulo, `${onde}.titulo`, false);
      textoEm(projeto.disciplina, `${onde}.disciplina`, false);
      textoEm(projeto.disciplinaNome, `${onde}.disciplinaNome`, false);
      lista(projeto.paginas, `${onde}.paginas`).forEach((url, p) => {
        if (!urlSegura(url)) erro(`${onde}.paginas[${p}]`, 'o endereço da página não é aceito');
      });
      if (projeto.miniatura !== null && !urlSegura(projeto.miniatura)) erro(`${onde}.miniatura`, 'o endereço da miniatura não é aceito');
    });

    lista(obra.guias, `${aqui}.guias`).forEach((guia, i) => {
      const onde = `${aqui}.guias[${i}]`;
      if (!ehObjeto(guia)) {
        erro(onde, 'não tem o formato esperado');
        return;
      }
      textoEm(guia.titulo, `${onde}.titulo`, true);
      textoEm(guia.texto, `${onde}.texto`, true);
      textoEm(guia.palavras, `${onde}.palavras`, false);
      textoEm(guia.referencias, `${onde}.referencias`, false);
    });
  });

  lista(pacote.fatos, 'fatos').forEach((fato, i) => {
    const onde = `fatos[${i}]`;
    if (!ehObjeto(fato)) {
      erro(onde, 'não tem o formato esperado');
      return;
    }
    textoEm(fato.texto, `${onde}.texto`, true);
    if (!Array.isArray(fato.projetos) || !fato.projetos.every(ehTexto)) erro(`${onde}.projetos`, 'precisa ser uma lista de códigos');
    if (!Array.isArray(fato.obras) || !fato.obras.every(ehTexto)) erro(`${onde}.obras`, 'precisa ser uma lista de códigos');
  });

  lista(pacote.pacotes, 'pacotes').forEach((linha, i) => {
    const onde = `pacotes[${i}]`;
    if (!ehObjeto(linha)) {
      erro(onde, 'não tem o formato esperado');
      return;
    }
    textoEm(linha.nome, `${onde}.nome`, true);
    serie(linha.noMes, `${onde}.noMes`, meses.length);
  });

  lista(pacote.desembolso, 'desembolso').forEach((linha, i) => {
    const onde = `desembolso[${i}]`;
    if (!ehObjeto(linha)) {
      erro(onde, 'não tem o formato esperado');
      return;
    }
    if (!ehTexto(linha.mes) || !MES.test(linha.mes)) erro(`${onde}.mes`, 'precisa ser um mês no formato AAAA-MM');
    if (!ehNumero(linha.percentual)) erro(`${onde}.percentual`, 'precisa ser um número');
    else if (!ehPercentual(linha.percentual)) erro(`${onde}.percentual`, 'precisa ficar entre 0 e 100');
  });

  return fim();
}

// ───────────────────────── registros da primeira carga ─────────────────────────

function copiaDoDetalhe(detalhe) {
  if (!ehObjeto(detalhe)) return null;
  const copia = { ...detalhe };
  if (Array.isArray(detalhe.f)) copia.f = detalhe.f.map((ponto) => [...ponto]);
  return copia;
}

/**
 * Registros que o app grava na primeira carga do pacote para uma conta.
 * A carga é uma só por conta: quem chama confere antes se o registro `controle` já existe.
 * As imagens não entram no banco: ficam como endereço relativo (use `enderecoDaImagem` para mostrar).
 * Pacote vazio não tem o que carregar: todas as listas voltam vazias e o `controle` volta nulo.
 *
 * Campos que saem daqui além dos campos comuns de cada coleção:
 * - casas: `nome`, `pacote: true`, `meses`, `pacotes` e `desembolso` (quadro geral do empreendimento).
 * - obras: `pacote: true`, `codigo`, `ordem` (posição no pacote, a partir de 1), `descricao`, `resumo`,
 *   `imagens`, `curvas` e `meses` (cópia dos meses da casa: `previstoDaObra` lê os meses da própria obra).
 *   O pacote não diz tipo, área nem padrão: `tipo: 'outro'`, `area: null` e `padrao: null`.
 * - locais: `chave` (a do pacote). etapas: `chave` (a do pacote) e `quantitativos`
 *   (`{descricao, unidade, quantidade, origem, grupo, observacao}`).
 * - itens: `grupo`, `observacao` e `detalhe` (desenho de chapa, ou null).
 * - etapas, itens e revisoes: `disciplina` é o texto da frente de serviço, como veio no pacote
 *   (ex.: "Estrutura"); não é um id da lista de disciplinas do app.
 * - fatos: `obras` com os ids das obras; lista vazia quer dizer que o fato vale para todas as obras. O fato que só
 *   cita obras que não estão no pacote fica de fora (senão viraria "vale para todas").
 * @param {object} pacote pacote já lido (a função confere de novo e recusa pacote com problema)
 * @param {{conta: string, contaNome?: string, novoId: () => string, agora: string}} opcoes
 * @returns {{casas: object[], obras: object[], membros: object[], locais: object[], etapas: object[],
 *   itens: object[], revisoes: object[], projetos: object[], guias: object[], fatos: object[], controle: object|null}}
 */
export function registrosDoPacote(pacote, opcoes) {
  const { conta, contaNome, novoId, agora } = opcoes || {};
  if (!ehTexto(conta) || !conta) throw new TypeError('registrosDoPacote: faltou a conta');
  if (typeof novoId !== 'function') throw new TypeError('registrosDoPacote: faltou novoId');
  if (!ehTexto(agora) || !agora) throw new TypeError('registrosDoPacote: faltou agora');
  const conferencia = validarPacote(pacote);
  if (!conferencia.ok) throw new Error(`O pacote de conteúdo tem problema: ${conferencia.erros[0]}`);

  const saida = {
    casas: [], obras: [], membros: [], locais: [], etapas: [], itens: [], revisoes: [],
    projetos: [], guias: [], fatos: [], controle: null,
  };
  if (pacoteVazio(pacote)) return saida;

  const comum = (campos) => ({ id: novoId(), ...campos, criadoEm: agora, atualizadoEm: agora });
  const meses = [...pacote.meses];

  const casa = comum({
    nome: pacote.casa.nome,
    endereco: '',
    cidade: pacote.casa.cidade,
    uf: pacote.casa.uf,
    locais: [],
    notaEm: { nome: '', documento: '' },
    pacote: true,
    // Cronograma previsto do empreendimento inteiro: meses, pacotes de serviço e desembolso.
    meses: [...meses],
    pacotes: pacote.pacotes.map((linha) => ({ nome: linha.nome, noMes: [...linha.noMes] })),
    desembolso: pacote.desembolso.map((linha) => ({ mes: linha.mes, percentual: linha.percentual })),
  });

  saida.casas.push(casa);
  const idDaObra = new Map();

  pacote.obras.forEach((daObra, posicao) => {
    const obra = comum({
      casa: casa.id,
      nome: daObra.nome,
      tipo: 'outro',
      cidade: pacote.casa.cidade,
      uf: pacote.casa.uf,
      posicao: null,
      area: null,
      padrao: null,
      situacao: 'ativa',
      titular: conta,
      notaEm: { nome: '', documento: '' },
      inicioPrevisto: null,
      tabelaPrecos: null,
      diaFechamento: 5,
      horaFechamento: '16:00',
      raioKm: 15,
      lojasCredenciadas: 'perguntar',
      parametros: {},
      exemplo: false,
      pacote: true,
      ordem: posicao + 1,
      codigo: daObra.codigo,
      descricao: daObra.descricao,
      resumo: [...daObra.resumo],
      imagens: daObra.imagens.map((imagem) => ({ url: imagem.url, legenda: imagem.legenda })),
      curvas: daObra.curvas.map((curva) => ({ nome: curva.nome, noMes: [...curva.noMes], acumulado: [...curva.acumulado] })),
      meses: [...meses],
    });
    saida.obras.push(obra);
    idDaObra.set(daObra.codigo, obra.id);

    saida.membros.push(comum({
      obra: obra.id,
      conta,
      nome: ehTexto(contaNome) ? contaNome : '',
      celular: '',
      papel: 'titular',
      disciplinas: [],
      permissoes: [],
      situacao: 'ativo',
      convite: null,
      equipe: null,
    }));

    const idDoLocal = new Map();
    daObra.locais.forEach((local, i) => {
      const registro = comum({
        obra: obra.id,
        nome: local.nome,
        tipo: local.chave === CHAVE_DO_LOCAL_GERAL ? 'geral' : 'setor',
        ordem: i + 1,
        chave: local.chave,
      });
      idDoLocal.set(local.chave, registro.id);
      saida.locais.push(registro);
    });

    const etapaDaChave = new Map();
    const disciplinas = [];
    daObra.etapas.forEach((etapa) => {
      const registro = comum({
        obra: obra.id,
        local: idDoLocal.get(etapa.local),
        servico: null,
        nome: etapa.nome,
        disciplina: etapa.disciplina,
        ordem: etapa.ordem,
        inicioPrevisto: null,
        fimPrevisto: null,
        duracaoDias: null,
        situacao: 'nao-iniciada',
        percentual: 0,
        // O pacote não diz quais etapas escondem canos e fios: vale o nome (reboco, contrapiso, forro, gesso…).
        cobreInstalacoes: etapaCobreInstalacoes(etapa.nome),
        estrutural: false,
        quantitativos: etapa.quantitativos.map((linha) => ({ ...linha })),
        chave: etapa.chave,
      });
      etapaDaChave.set(etapa.chave, registro);
      saida.etapas.push(registro);
      if (!disciplinas.includes(etapa.disciplina)) disciplinas.push(etapa.disciplina);
    });

    daObra.itens.forEach((item) => {
      const etapa = etapaDaChave.get(item.etapa);
      saida.itens.push(comum({
        obra: obra.id,
        etapa: etapa.id,
        local: etapa.local,
        disciplina: etapa.disciplina,
        codigo: item.codigo,
        descricao: item.descricao,
        unidade: item.unidade,
        quantidade: item.quantidade,
        categoria: 'material',
        origem: item.origem,
        confirmadoPor: item.origem === 'confirmado' ? 'projeto' : null,
        precoInformado: null,
        ativo: true,
        grupo: item.grupo,
        observacao: item.observacao,
        detalhe: copiaDoDetalhe(item.detalhe),
      }));
    });

    // R00 de cada disciplina: é o próprio conteúdo do projeto, já aprovado e sem mudança.
    [...disciplinas].sort().forEach((disciplina) => {
      saida.revisoes.push(comum({
        obra: obra.id,
        disciplina,
        numero: 0,
        autor: null,
        autorNome: 'projeto',
        tipo: 'estimativa',
        arquivo: null,
        mudancas: [],
        impacto: 0,
        situacao: 'aprovada',
        motivo: '',
        publicadaEm: agora,
        decididaEm: agora,
      }));
    });

    daObra.projetos.forEach((projeto) => {
      saida.projetos.push(comum({
        obra: obra.id,
        codigo: projeto.codigo,
        titulo: projeto.titulo,
        disciplina: projeto.disciplina,
        disciplinaNome: projeto.disciplinaNome,
        paginas: [...projeto.paginas],
        miniatura: projeto.miniatura,
        origem: 'pacote',
      }));
    });

    daObra.guias.forEach((guia) => {
      saida.guias.push(comum({
        obra: obra.id,
        titulo: guia.titulo,
        texto: guia.texto,
        palavras: guia.palavras,
        referencias: guia.referencias,
      }));
    });
  });

  pacote.fatos.forEach((fato) => {
    // Código de obra que não está no pacote não vira id: fica de fora.
    const obras = [...new Set(fato.obras.map((codigo) => idDaObra.get(codigo)).filter(Boolean))];
    // Fato que cita obras, mas nenhuma delas está no pacote, fica de fora inteiro: com a lista vazia ele passaria
    // a valer para TODAS as obras (é a mesma regra de novidadesDoPacote para obra apagada).
    if (fato.obras.length && !obras.length) return;
    saida.fatos.push(comum({
      texto: fato.texto,
      projetos: [...fato.projetos],
      obras,
    }));
  });

  saida.controle = {
    id: `pacote-${conta}`,
    conta,
    versao: pacote.versao,
    nome: pacote.nome,
    casa: casa.id,
    // Resumo do pacote carregado: se o pacote publicado mudar, o resumo dele não bate mais com este.
    resumo: resumoDoPacote(pacote),
    carregadoEm: agora,
    criadoEm: agora,
    atualizadoEm: agora,
  };
  return saida;
}

// ───────────────────────── busca por palavras ─────────────────────────

/**
 * Palavras que não ajudam a achar nada. Já sem acento.
 * Termo de obra não entra aqui: "vão" (vão livre) fica de fora da lista de propósito.
 */
const PALAVRAS_VAZIAS = new Set([
  'uma', 'uns', 'umas', 'das', 'dos', 'nos', 'nas', 'num', 'numa', 'aos', 'para', 'pra', 'pro', 'por',
  'pelo', 'pela', 'pelos', 'pelas', 'com', 'sem', 'que', 'qual', 'quais', 'como', 'onde', 'quando',
  'quanto', 'quanta', 'quantos', 'quantas', 'ser', 'sao', 'foi', 'tem', 'ter', 'vai', 'esta',
  'estao', 'este', 'esse', 'essa', 'isso', 'isto', 'aquele', 'aquela', 'meu', 'minha', 'seu', 'sua',
  'sobre', 'entre', 'ate', 'mas', 'nem', 'tambem', 'muito', 'mais', 'fazer', 'faz', 'faco', 'feito',
  'preciso', 'precisa', 'quero', 'ver', 'saber', 'ele', 'ela', 'eles', 'elas', 'voce', 'the',
  // Palavras de pergunta falada ("onde fica o registro?", "qual o tamanho do quarto?", "quantos sacos tem na lista?").
  'fica', 'ficam', 'tamanho', 'lista', 'tenho', 'temos', 'tinha', 'existe', 'existem', 'pode', 'posso', 'deve',
  'devo', 'dizer', 'diz', 'cade', 'achar', 'acho',
]);

const PEDACO = /[a-z0-9]+(?:-[a-z0-9]+)*/g;
/** Grupo de dígitos ou grupo de letras dentro de um pedaço ("24x36" → "24", "x", "36"). */
const GRUPO = /\d+|[a-z]+/g;
/** Identificador curto: 1 ou 2 letras e um número ("p3", "v12", "ca50"). */
const IDENTIFICADOR = /^[a-z]{1,2}\d+$/;

function semAcento(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

const temDigito = (pedaco) => /\d/.test(pedaco);
const temLetra = (pedaco) => /[a-z]/.test(pedaco);
/** Pedaço que parece código: tem hífen e dígito ("exb-01", "ex-01-xb-0001"). */
const pareceCodigo = (pedaco) => pedaco.includes('-') && temDigito(pedaco);

/**
 * Palavras de um texto do conteúdo: cada palavra e, quando é código, o código inteiro também.
 * Palavra que mistura letra e número ("16a", "25mm", "24x36", "fck25") entra inteira e em grupos
 * ("16" e "a"), para a pergunta "16" achar "16A".
 */
function palavrasDoTexto(texto) {
  const palavras = new Set();
  for (const pedaco of semAcento(texto).match(PEDACO) || []) {
    if (pareceCodigo(pedaco)) palavras.add(pedaco);
    for (const parte of pedaco.split('-')) {
      palavras.add(parte);
      if (temDigito(parte) && temLetra(parte)) for (const grupo of parte.match(GRUPO)) palavras.add(grupo);
    }
  }
  return palavras;
}

/**
 * Formas de uma palavra da pergunta: singular e plural, masculino e feminino.
 * - `comecos` valem como começo de palavra: "sapata" acha "sapatas"; "concret" acha "concreto".
 * - `inteiras` só valem como palavra inteira.
 * Forma tirada da palavra que fica curta (até 4 letras) só vale inteira: "cores" acha "cor" e não acha "corte".
 * @param {string} palavra sem acento e em minúsculas
 * @returns {{comecos: string[], inteiras: string[]}}
 */
function formasDaPalavra(palavra) {
  const comecos = new Set([palavra]);
  const inteiras = new Set();
  const outraForma = (forma) => {
    if (forma.length > 4) comecos.add(forma);
    else if (forma.length > 1) inteiras.add(forma);
  };
  const n = palavra.length;
  const sem = (letras) => palavra.slice(0, n - letras);
  // Do plural para o singular.
  if (n > 3) {
    if (/(?:oes|aes)$/.test(palavra)) outraForma(`${sem(3)}ao`); // fundações → fundação; pães → pão
    if (/[aeou]is$/.test(palavra)) outraForma(`${sem(2)}l`); // metais → metal; anéis → anel
    if (/[^aeiou]is$/.test(palavra)) outraForma(`${sem(1)}l`); // funis → funil; perfis → perfil
    if (palavra.endsWith('ns')) outraForma(`${sem(2)}m`); // itens → item; jardins → jardim
    if (n > 4 && /[rzs]es$/.test(palavra)) outraForma(sem(2)); // cores → cor; luzes → luz; meses → mês
    if (palavra.endsWith('s')) outraForma(sem(1)); // sapatas → sapata
  }
  // Do singular para o plural (o plural só com "s" já é achado pelo começo da palavra).
  if (n > 2) {
    if (palavra.endsWith('ao')) {
      outraForma(`${sem(2)}oes`); // fundação → fundações
      outraForma(`${sem(2)}aes`); // pão → pães
    }
    if (/[aeou]l$/.test(palavra)) outraForma(`${sem(1)}is`); // metal → metais; anel → anéis
    if (palavra.endsWith('il')) outraForma(`${sem(1)}s`); // funil → funis; perfil → perfis
    if (palavra.endsWith('m')) outraForma(`${sem(1)}ns`); // item → itens; jardim → jardins
  }
  // Masculino e feminino, em palavra com mais de 4 letras: "enterrado" acha "enterrada" e "enterradas".
  const singular = /[ao]s$/.test(palavra) ? sem(1) : palavra;
  if (singular.length > 4 && /[ao]$/.test(singular) && !singular.endsWith('ao')) {
    const trocada = `${singular.slice(0, -1)}${singular.endsWith('o') ? 'a' : 'o'}`;
    inteiras.add(trocada);
    inteiras.add(`${trocada}s`);
  }
  return { comecos: [...comecos], inteiras: [...inteiras] };
}

/**
 * Palavras que contam em uma pergunta, sem acento e sem maiúscula.
 * - Código com hífen e dígito fica inteiro ("exb-01").
 * - Pedaço com dígito conta sempre, de qualquer tamanho, e só casa com a palavra inteira:
 *   "16" não acha "160" e "p3" não acha "p9". Número colado em letra é separado
 *   ("16a" → "16"; "24x36" → "24" e "36"; "fck25" → "fck" e "25"); identificador de 1 ou 2 letras
 *   e um número fica inteiro ("p3", "v12").
 * - Palavra de 1 ou 2 letras, sem dígito, sai.
 * - Palavra vazia ("para", "com", "como"…) sai, a não ser que a pergunta só tenha palavras assim:
 *   aí a busca é por elas mesmas.
 * @param {unknown} texto
 * @returns {Array<{palavra: string, tipo: 'codigo'|'exata'|'palavra', comecos: string[], inteiras: string[]}>}
 */
function palavrasDaPergunta(texto) {
  const vistas = new Set();
  const fortes = [];
  const vazias = [];
  const entra = (palavra, tipo) => {
    if (vistas.has(palavra)) return;
    vistas.add(palavra);
    if (tipo !== 'palavra') fortes.push({ palavra, tipo, comecos: [], inteiras: [] });
    else (PALAVRAS_VAZIAS.has(palavra) ? vazias : fortes).push({ palavra, tipo, ...formasDaPalavra(palavra) });
  };
  const entraPalavra = (palavra) => {
    if (palavra.length > 2) entra(palavra, 'palavra');
  };
  for (const pedaco of semAcento(texto).match(PEDACO) || []) {
    if (pareceCodigo(pedaco)) {
      entra(pedaco, 'codigo');
      continue;
    }
    for (const parte of pedaco.split('-')) {
      if (!temDigito(parte)) {
        entraPalavra(parte);
      } else if (!temLetra(parte) || IDENTIFICADOR.test(parte)) {
        entra(parte, 'exata');
      } else {
        for (const grupo of parte.match(GRUPO)) {
          if (temDigito(grupo)) entra(grupo, 'exata');
          else entraPalavra(grupo);
        }
      }
    }
  }
  return fortes.length > 0 ? fortes : vazias;
}

/** 0 = não achou; 1 = achou pelo começo da palavra, por outra forma dela ou por um pedaço do código; 2 = achou a palavra inteira. */
function achou(procurada, palavras) {
  if (palavras.has(procurada.palavra)) return 2;
  if (procurada.tipo === 'codigo') {
    for (const palavra of palavras) if (palavra.includes(procurada.palavra)) return 1;
    return 0;
  }
  // Número e identificador ("16", "p3") chegam aqui sem outras formas e sem começos: só casam com a palavra inteira.
  for (const forma of procurada.inteiras) if (palavras.has(forma)) return 1;
  for (const palavra of palavras) {
    for (const comeco of procurada.comecos) if (palavra.startsWith(comeco)) return 1;
  }
  return 0;
}

function agruparMilhar(inteiro) {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 1480.5 → "1.480,5"; 45 → "45". Até 3 casas, sem zero sobrando. */
function numeroBr(numero) {
  if (!ehNumero(numero)) return '';
  const [inteiro, decimal = ''] = Math.abs(numero).toFixed(3).split('.');
  const limpo = decimal.replace(/0+$/, '');
  return `${numero < 0 ? '-' : ''}${agruparMilhar(inteiro)}${limpo ? `,${limpo}` : ''}`;
}

/** Pedaço do texto em volta da primeira palavra achada, com reticências onde cortou. */
// ───────────────────────── texto dos fatos ─────────────────────────

// Mesmas regras do conversor (ferramentas/converter-conteudo.cjs, PARECE_CORTADO e CAMINHO_DE_ARQUIVO): lá elas
// contam os fatos para o aviso da publicação; aqui elas acertam o texto na tela.
const PARECE_CORTADO = /[\p{L}·,(+=/–-]$/u;
const CAMINHO_DE_ARQUIVO = /(^|[\s(])(?:\/[\w.-]+){2,}\.[A-Za-z0-9]{2,5}\b|(^|[\s(])[A-Za-z]:\\[^\s]+\.[A-Za-z0-9]{2,5}\b/g;

/**
 * O fato termina como frase cortada no meio (letra, vírgula, parêntese aberto, sinal de conta)?
 * @param {unknown} texto
 * @returns {boolean}
 */
export function pareceCortado(texto) {
  return PARECE_CORTADO.test(String(texto ?? '').trim());
}

/**
 * Texto de um fato pronto para a tela: sem caminho de arquivo do computador de quem montou o pacote
 * ("/pasta/planilha.xlsx") e com "…" no fim quando a frase veio cortada no meio. Só texto (a tela escapa).
 * @param {unknown} texto
 * @returns {string}
 */
export function textoDoFato(texto) {
  let limpo = String(texto ?? '').replace(CAMINHO_DE_ARQUIVO, (_, antes1, antes2) => antes1 || antes2 || '');
  limpo = limpo.replace(/\(\s*(?:ver|veja|em|na|no)?\s*\)/giu, '').replace(/\s+([,.;:])/g, '$1').replace(/\s+/g, ' ').trim();
  limpo = limpo.replace(/\s*[:;,(]+$/u, '').trim();
  if (!limpo) return '';
  return pareceCortado(limpo) ? `${limpo}…` : limpo;
}

function trechoDe(texto, procuradas, tamanho = 180) {
  const inteiro = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (inteiro.length <= tamanho) return inteiro;
  let alvo = 0;
  const palavra = /\S+/g;
  for (let m = palavra.exec(inteiro); m; m = palavra.exec(inteiro)) {
    const daqui = palavrasDoTexto(m[0]);
    if (procuradas.some((procurada) => achou(procurada, daqui))) {
      alvo = m.index;
      break;
    }
  }
  let inicio = Math.max(0, alvo - Math.floor(tamanho / 3));
  if (inicio > 0) {
    const espaco = inteiro.indexOf(' ', inicio);
    inicio = espaco >= 0 && espaco < alvo ? espaco + 1 : alvo;
  }
  let fim = Math.min(inteiro.length, inicio + tamanho);
  if (fim < inteiro.length) {
    const espaco = inteiro.lastIndexOf(' ', fim);
    if (espaco > inicio) fim = espaco;
  }
  return `${inicio > 0 ? '… ' : ''}${inteiro.slice(inicio, fim)}${fim < inteiro.length ? ' …' : ''}`;
}

/**
 * Códigos de projeto citados em um texto livre ("EXB-01, EXA-01 e o memorial"), na ordem do texto.
 * Só devolve código de projeto conhecido, e só quando ele aparece solto no texto: "CA-50" não é
 * referência, e "EXB-01" não é achado dentro de "XEXB-010".
 */
function codigosNoTexto(texto, codigosConhecidos) {
  const doTexto = semAcento(texto);
  const solto = (letra) => letra === undefined || !/[a-z0-9-]/.test(letra);
  const achados = [];
  for (const codigo of codigosConhecidos) {
    const procurado = semAcento(codigo);
    if (!procurado) continue;
    for (let onde = doTexto.indexOf(procurado); onde >= 0; onde = doTexto.indexOf(procurado, onde + 1)) {
      if (solto(doTexto[onde - 1]) && solto(doTexto[onde + procurado.length])) {
        achados.push({ onde, codigo });
        break;
      }
    }
  }
  achados.sort((a, b) => a.onde - b.onde);
  const codigos = [];
  const vistos = new Set();
  for (const { codigo } of achados) {
    const chave = semAcento(codigo);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    codigos.push(codigo);
  }
  return codigos;
}

const valido = (documento) => ehObjeto(documento) && documento.removido !== true;

/**
 * Busca por palavras no conteúdo da obra. Sem IA: só compara palavras.
 * - Não liga para acento nem para maiúscula; aceita singular e plural, masculino e feminino.
 * - Número conta, de qualquer tamanho, e só casa com o número inteiro: "disjuntor 16" não traz o de 160.
 * - Ignora palavra de 1 ou 2 letras sem dígito e palavra vazia ("para", "com", "como"…).
 * - Um resultado só entra quando tem TODAS as palavras da pergunta.
 * - O item e o quantitativo também são achados pelo nome da etapa, do local e da obra (com peso menor),
 *   quando `etapas`, `locais` e `obras` vêm junto.
 * - Guia pesa mais que fato, que pesa mais que projeto, item e quantitativo. Para a lista de material não
 *   ficar atrás dos guias e dos fatos, a tela pede os itens em uma busca própria:
 *   `{tipos: ['item', 'quantitativo']}`.
 * - Com filtro de obra, o fato sem obra nenhuma (vale para todas) também entra.
 * @param {{fatos?: object[], guias?: object[], projetos?: object[], itens?: object[],
 *   etapas?: object[], locais?: object[], obras?: object[]}} conteudo registros do app
 * @param {string} texto a pergunta
 * @param {{obra?: string|null, limite?: number, tipos?: string[], parte?: boolean}} [opcoes] obra: id da obra, para
 *   buscar só nela; tipos: só estes tipos de resultado (lista vazia ou ausente: todos); parte: aceita o que tem pelo
 *   menos a metade das palavras (a tela usa quando nada tem todas)
 * @returns {Array<{tipo: 'guia'|'fato'|'projeto'|'item'|'quantitativo', id: string, titulo: string, trecho: string,
 *   referencias: string[], pontos: number}>} no quantitativo, `id` é o id da etapa;
 *   `referencias` só traz código de projeto: nos guias, só os que estão em `projetos`
 */
export function buscarNoConteudo(conteudo, texto, opcoes = {}) {
  const procuradas = palavrasDaPergunta(texto);
  if (procuradas.length === 0) return [];
  const lista = (valor) => (Array.isArray(valor) ? valor.filter(valido) : []);
  const origem = ehObjeto(conteudo) ? conteudo : {};
  const obra = opcoes && ehTexto(opcoes.obra) && opcoes.obra ? opcoes.obra : null;
  const limite = opcoes && Number.isFinite(Number(opcoes.limite)) && Number(opcoes.limite) > 0
    ? Math.floor(Number(opcoes.limite))
    : LIMITE_DA_BUSCA;
  const pedidos = opcoes && Array.isArray(opcoes.tipos) ? opcoes.tipos.filter((tipo) => Object.hasOwn(PESO_NA_BUSCA, tipo)) : [];
  const quer = (tipo) => pedidos.length === 0 || pedidos.includes(tipo);
  const daObra = (documento) => !obra || documento.obra === obra;
  const projetosValidos = lista(origem.projetos);
  const codigosConhecidos = [...new Set(projetosValidos.map((p) => p.codigo).filter((c) => ehTexto(c) && c))];

  // Nome da etapa, do local e da obra de cada item. As palavras de cada nome são separadas uma vez só.
  const porId = (registros) => new Map(lista(registros).map((registro) => [registro.id, registro]));
  const etapaDoId = porId(origem.etapas);
  const localDoId = porId(origem.locais);
  const obraDoId = porId(origem.obras);
  const palavrasDoNome = new Map();
  const nome = (registro) => (registro && ehTexto(registro.nome) ? registro.nome : '');
  const doNome = (escrito) => {
    if (!palavrasDoNome.has(escrito)) palavrasDoNome.set(escrito, palavrasDoTexto(escrito));
    return palavrasDoNome.get(escrito);
  };
  /** Onde fica: nome da etapa, do local (o local geral não conta: é a obra inteira) e da obra. */
  const onde = (idDaEtapa, idDoLocal, idDaObra) => {
    const local = localDoId.get(idDoLocal);
    return {
      etapa: nome(etapaDoId.get(idDaEtapa)),
      local: local && local.tipo !== 'geral' ? nome(local) : '',
      obra: nome(obraDoId.get(idDaObra)),
    };
  };
  const camposDeOnde = (lugar) => [[doNome(lugar.etapa), 4], [doNome(lugar.local), 4], [doNome(lugar.obra), 2]];

  const resultados = [];
  // Com `parte`, basta a metade das palavras (arredondada para cima); quem tem todas fica na frente.
  const minimo = opcoes && opcoes.parte === true ? Math.max(1, Math.ceil(procuradas.length / 2)) : procuradas.length;
  /** Soma os pontos dos campos; devolve null quando faltam palavras da pergunta (mais que o permitido). */
  const qualidade = (campos) => {
    const prontos = campos.map(([valor, peso]) => [valor instanceof Set ? valor : palavrasDoTexto(valor), peso]);
    let soma = 0;
    let achadas = 0;
    for (const procurada of procuradas) {
      let melhor = 0;
      for (const [palavras, peso] of prontos) {
        const como = achou(procurada, palavras);
        if (como) melhor = Math.max(melhor, peso + (como === 2 ? 2 : 0));
      }
      if (melhor > 0) achadas += 1;
      else if (minimo === procuradas.length) return null;
      soma += melhor;
    }
    if (achadas < minimo) return null;
    return Math.min(99, Math.round((soma / procuradas.length / 12) * 99));
  };
  const entra = (tipo, id, campos, montar) => {
    const nota = qualidade(campos);
    if (nota === null) return;
    resultados.push({ tipo, id, ...montar(), pontos: PESO_NA_BUSCA[tipo] * 100 + nota });
  };

  if (quer('guia')) {
    for (const guia of lista(origem.guias).filter(daObra)) {
      entra('guia', guia.id, [[guia.titulo, 10], [guia.palavras, 8], [guia.referencias, 6], [guia.texto, 4]], () => ({
        titulo: String(guia.titulo ?? ''),
        trecho: trechoDe(guia.texto, procuradas),
        referencias: codigosNoTexto(guia.referencias, codigosConhecidos),
      }));
    }
  }

  if (quer('fato')) {
    for (const fato of lista(origem.fatos)) {
      // Fato sem obra nenhuma vale para todas as obras.
      const obrasDoFato = Array.isArray(fato.obras) ? fato.obras : [];
      if (obra && obrasDoFato.length > 0 && !obrasDoFato.includes(obra)) continue;
      const codigos = Array.isArray(fato.projetos) ? fato.projetos.filter(ehTexto) : [];
      entra('fato', fato.id, [[codigos.join(' '), 8], [fato.texto, 6]], () => ({
        titulo: codigos.length ? codigos.join(', ') : 'Informação do projeto',
        trecho: trechoDe(textoDoFato(fato.texto), procuradas),
        referencias: [...codigos],
      }));
    }
  }

  if (quer('projeto')) {
    // Sem filtro de obra, o mesmo projeto em várias obras aparece uma vez só. Dois projetos diferentes
    // com o mesmo código (títulos ou páginas diferentes) aparecem os dois.
    const projetosVistos = new Set();
    for (const projeto of projetosValidos.filter(daObra)) {
      const paginas = Array.isArray(projeto.paginas) ? projeto.paginas : [];
      if (!obra) {
        const igual = JSON.stringify([projeto.codigo, projeto.titulo, paginas[0] ?? null]);
        if (projetosVistos.has(igual)) continue;
        projetosVistos.add(igual);
      }
      entra('projeto', projeto.id, [[projeto.codigo, 10], [projeto.titulo, 8], [projeto.disciplinaNome, 4]], () => {
        const partes = [projeto.disciplinaNome, paginas.length === 1 ? '1 página' : `${paginas.length} páginas`].filter(Boolean);
        return {
          titulo: [projeto.codigo, projeto.titulo].filter(Boolean).join(' · '),
          trecho: partes.join(' · '),
          referencias: projeto.codigo ? [projeto.codigo] : [],
        };
      });
    }
  }

  const quantidadeCom = (linha) => `${numeroBr(linha.quantidade)} ${linha.unidade ?? ''}`.trim();

  if (quer('item')) {
    for (const item of lista(origem.itens).filter(daObra)) {
      if (item.ativo === false) continue;
      const lugar = onde(item.etapa, item.local, item.obra);
      const campos = [[item.codigo, 10], [item.descricao, 8], [item.grupo, 5], [item.observacao, 3], ...camposDeOnde(lugar)];
      entra('item', item.id, campos, () => {
        const partes = [quantidadeCom(item), item.grupo, item.observacao, lugar.etapa, lugar.local].filter(Boolean);
        const ref = ehObjeto(item.detalhe) && ehTexto(item.detalhe.ref) && item.detalhe.ref ? [item.detalhe.ref] : [];
        return {
          titulo: String(item.descricao ?? ''),
          trecho: trechoDe(partes.join(' · '), procuradas),
          referencias: ref,
        };
      });
    }
  }

  if (quer('quantitativo')) {
    // Quantitativos de execução: ficam dentro da etapa; o resultado aponta para a etapa.
    for (const etapa of lista(origem.etapas).filter(daObra)) {
      const lugar = onde(etapa.id, etapa.local, etapa.obra);
      const doLugar = camposDeOnde(lugar);
      for (const linha of Array.isArray(etapa.quantitativos) ? etapa.quantitativos : []) {
        if (!ehObjeto(linha)) continue;
        entra('quantitativo', etapa.id, [[linha.descricao, 8], [linha.grupo, 5], [linha.observacao, 3], ...doLugar], () => {
          const partes = [quantidadeCom(linha), linha.grupo, linha.observacao, lugar.etapa, lugar.local].filter(Boolean);
          return {
            titulo: String(linha.descricao ?? ''),
            trecho: trechoDe(partes.join(' · '), procuradas),
            referencias: [],
          };
        });
      }
    }
  }

  // A ordenação é estável: com os mesmos pontos, vale a ordem de entrada (guias, fatos, projetos, itens, quantitativos).
  resultados.sort((a, b) => b.pontos - a.pontos);
  return resultados.slice(0, limite);
}

// ───────────────────────── previsto e realizado ─────────────────────────

const umaCasa = (numero) => Math.round(numero * 10) / 10;

/**
 * Cronograma previsto da obra: média das curvas da obra, mês a mês, com 1 casa.
 * Curva que não tem um número para cada mês da obra não entra na média (o registro da obra pode
 * vir de backup ou de sincronização, sem passar pela conferência do pacote).
 * @param {{meses?: string[], curvas?: Array<{noMes: number[], acumulado: number[]}>}|null|undefined} obra
 * @returns {Array<{mes: string, noMes: number, acumulado: number}>} lista vazia quando a obra não tem curva que sirva
 */
export function previstoDaObra(obra) {
  const meses = Array.isArray(obra?.meses) ? obra.meses : [];
  const curvas = (Array.isArray(obra?.curvas) ? obra.curvas : [])
    .filter((curva) => ehObjeto(curva) && Array.isArray(curva.noMes) && Array.isArray(curva.acumulado))
    .filter((curva) => curva.noMes.length === meses.length && curva.acumulado.length === meses.length);
  if (meses.length === 0 || curvas.length === 0) return [];
  const media = (campo, i) => umaCasa(curvas.reduce((soma, curva) => soma + (Number(curva[campo][i]) || 0), 0) / curvas.length);
  return meses.map((mes, i) => ({ mes, noMes: media('noMes', i), acumulado: media('acumulado', i) }));
}

/**
 * Realizado da obra: média simples do percentual das etapas. Etapa concluída vale 100.
 * @param {Array<{percentual?: number, situacao?: string, removido?: boolean}>|null|undefined} etapas
 * @returns {number} percentual inteiro de 0 a 100 (0 quando não há etapa)
 */
export function realizadoDaObra(etapas) {
  const validas = (etapas || []).filter(valido);
  if (validas.length === 0) return 0;
  const percentual = (etapa) => {
    if (etapa.situacao === 'concluida') return 100;
    const numero = Number(etapa.percentual);
    return Number.isFinite(numero) ? Math.min(100, Math.max(0, numero)) : 0;
  };
  return Math.round(validas.reduce((soma, etapa) => soma + percentual(etapa), 0) / validas.length);
}

/**
 * Previsto contra realizado até um mês. O previsto é o acumulado do mês pedido
 * (antes do primeiro mês do cronograma vale 0; depois do último, vale o último).
 * No prazo: diferença de até 5 pontos, para mais ou para menos. Antes do primeiro mês do cronograma, dentro dessa
 * diferença, a obra "ainda não começou" (não "no prazo"); adiantada, continua adiantada.
 * @param {object} obra registro da obra (com `meses` e `curvas`)
 * @param {object[]} etapas etapas da obra
 * @param {string} mes 'AAAA-MM'
 * @returns {{previsto: number|null, realizado: number, diferenca: number|null,
 *   situacao: 'adiantada'|'no-prazo'|'atrasada'|'antes-do-inicio'|'sem-previsao'}}
 */
export function comparativoDoMes(obra, etapas, mes) {
  const realizado = realizadoDaObra(etapas);
  const previstoPorMes = previstoDaObra(obra);
  if (previstoPorMes.length === 0 || !ehTexto(mes) || !MES.test(mes)) {
    return { previsto: null, realizado, diferenca: null, situacao: 'sem-previsao' };
  }
  let previsto = 0;
  for (const linha of previstoPorMes) {
    if (linha.mes <= mes) previsto = linha.acumulado;
  }
  const diferenca = umaCasa(realizado - previsto);
  let situacao = 'no-prazo';
  if (diferenca > TOLERANCIA_DO_PRAZO) situacao = 'adiantada';
  else if (diferenca < -TOLERANCIA_DO_PRAZO) situacao = 'atrasada';
  else if (mes < previstoPorMes[0].mes) situacao = 'antes-do-inicio';
  return { previsto, realizado, diferenca, situacao };
}


// ───────────────────────── atualização do pacote ─────────────────────────

function nomeSimples(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Campo sem valor: lista vazia, texto vazio, null ou ausente. */
function campoVazio(valor) {
  if (Array.isArray(valor)) return valor.length === 0;
  if (typeof valor === 'string') return valor.trim() === '';
  return valor === null || valor === undefined;
}

/** Os campos que estão vazios em `atual` e têm valor em `novo` (cópias), ou null quando não falta nada. */
function camposQueFaltam(atual, novo, nomes) {
  const campos = {};
  for (const nome of nomes) {
    if (campoVazio(atual[nome]) && !campoVazio(novo[nome])) campos[nome] = structuredClone(novo[nome]);
  }
  return Object.keys(campos).length ? campos : null;
}

/**
 * Preenche no registro só os campos que ainda estão vazios. Serve para aplicar `completar` (de novidadesDoPacote)
 * na hora de gravar, com o registro lido na mesma transação: se a pessoa ou outra aba já preencheu, nada muda.
 * @param {object|null} atual registro como está agora
 * @param {object} campos campos a preencher
 * @returns {object|null} o registro novo, ou null quando não há o que preencher (ou o registro sumiu)
 */
export function completarVazios(atual, campos) {
  if (!ehObjeto(atual) || atual.removido === true || !ehObjeto(campos)) return null;
  const faltam = camposQueFaltam(atual, campos, Object.keys(campos));
  return faltam ? { ...atual, ...faltam } : null;
}

/**
 * O que um pacote novo acrescenta ao que a conta já tem. Só acrescenta: nada do que existe muda ou some.
 * Chave de cada tipo: obra = codigo; item = obra + codigo; projeto = obra + codigo; guia = obra + titulo;
 * fato = texto. Local e etapa que faltarem para um item novo são criados (o local é achado pelo nome;
 * a etapa, pelo nome dentro do local). Obra que a pessoa apagou não volta, nem recebe nada.
 * Completar não é mudar: o projeto do pacote que ficou sem páginas (ou sem miniatura) recebe as do pacote novo, e a
 * obra do pacote sem imagens (ou sem resumo) recebe as do pacote novo (`completar`). Só campo vazio é preenchido;
 * o que tem valor fica como está. Isso conserta a conta que carregou um pacote publicado sem as imagens.
 * Função pura: não lê nem grava nada.
 * @param {ReturnType<typeof registrosDoPacote>} registros os registros do pacote novo, com ids novos
 * @param {{obras?: object[], locais?: object[], etapas?: object[], itens?: object[], revisoes?: object[],
 *   projetos?: object[], guias?: object[], fatos?: object[]}} existentes o que a conta já tem (com os removidos)
 * @param {string|null} casaId casa do pacote que já existe: as obras novas entram nela
 * @returns {{casas: object[], obras: object[], membros: object[], locais: object[], etapas: object[], itens: object[],
 *   revisoes: object[], projetos: object[], guias: object[], fatos: object[],
 *   completar: {obras: {id: string, campos: object}[], projetos: {id: string, obra: string, codigo: string, campos: object}[]}}}
 *   completar: o que preencher nos registros que já existem (aplicar com `completarVazios`, de novo na hora de gravar)
 */
export function novidadesDoPacote(registros, existentes, casaId) {
  const tem = (nome) => (Array.isArray(existentes && existentes[nome]) ? existentes[nome] : []);
  const saida = {
    casas: [], obras: [], membros: [], locais: [], etapas: [], itens: [], revisoes: [], projetos: [], guias: [], fatos: [],
    completar: { obras: [], projetos: [] },
  };

  // Obras: a chave é o código. A obra que já existe fica como está; a nova entra inteira.
  const obraDoCodigo = new Map();
  for (const obra of tem('obras')) if (obra.pacote === true && !obraDoCodigo.has(obra.codigo)) obraDoCodigo.set(obra.codigo, obra);
  const destino = new Map(); // id da obra no pacote novo → id da obra que já existe
  const novas = new Set(); // ids das obras que entram agora
  const apagadas = new Set(); // ids (no pacote novo) das obras que a pessoa apagou
  for (const obra of registros.obras) {
    const ja = obraDoCodigo.get(obra.codigo);
    if (!ja) {
      novas.add(obra.id);
      saida.obras.push(casaId ? { ...obra, casa: casaId } : obra);
    } else if (ja.removido === true) apagadas.add(obra.id);
    else {
      destino.set(obra.id, ja.id);
      const campos = camposQueFaltam(ja, obra, ['imagens', 'resumo']);
      if (campos) saida.completar.obras.push({ id: ja.id, campos });
    }
  }
  // Sem a casa do pacote (não deveria acontecer), a casa nova entra junto com as obras novas.
  if (!casaId && saida.obras.length) saida.casas.push(...registros.casas);

  for (const nome of ['membros', 'locais', 'etapas', 'itens', 'revisoes', 'projetos', 'guias']) {
    saida[nome].push(...registros[nome].filter((doc) => novas.has(doc.obra)));
  }

  // Obras que já existem: só o que tem chave nova.
  const localDoNome = new Map(); // "obra|nome" → id do local
  for (const local of tem('locais')) {
    const chave = `${local.obra}|${nomeSimples(local.nome)}`;
    if (local.removido !== true && !localDoNome.has(chave)) localDoNome.set(chave, local.id);
  }
  const etapaDoNome = new Map(); // "local|nome" → id da etapa
  for (const etapa of tem('etapas')) {
    const chave = `${etapa.local}|${nomeSimples(etapa.nome)}`;
    if (etapa.removido !== true && !etapaDoNome.has(chave)) etapaDoNome.set(chave, etapa.id);
  }
  const itens = new Set(tem('itens').map((item) => `${item.obra}|${item.codigo}`));
  const projetos = new Set(tem('projetos').map((projeto) => `${projeto.obra}|${projeto.codigo}`));
  // Projeto do pacote que já existe, pela chave (vale o primeiro, como na atualização): pode receber o que falta.
  const projetoDaChave = new Map();
  for (const projeto of tem('projetos')) {
    const chave = `${projeto.obra}|${projeto.codigo}`;
    if (!projetoDaChave.has(chave)) projetoDaChave.set(chave, projeto);
  }
  const completados = new Set();
  const guias = new Set(tem('guias').map((guia) => `${guia.obra}|${guia.titulo}`));
  const revisoes = new Set(tem('revisoes').map((revisao) => `${revisao.obra}|${revisao.disciplina}`));
  const localNovo = new Map(registros.locais.map((local) => [local.id, local]));
  const etapaNova = new Map(registros.etapas.map((etapa) => [etapa.id, etapa]));
  const revisaoNova = new Map(registros.revisoes.map((revisao) => [`${revisao.obra}|${revisao.disciplina}`, revisao]));

  for (const item of registros.itens) {
    const obra = destino.get(item.obra);
    if (!obra || itens.has(`${obra}|${item.codigo}`)) continue;
    itens.add(`${obra}|${item.codigo}`);
    // O local do item: o que já existe com o mesmo nome, ou um novo.
    const doLocal = localNovo.get(item.local);
    const chaveDoLocal = `${obra}|${nomeSimples(doLocal ? doLocal.nome : '')}`;
    let local = localDoNome.get(chaveDoLocal);
    if (!local && doLocal) {
      local = doLocal.id;
      localDoNome.set(chaveDoLocal, local);
      saida.locais.push({ ...doLocal, obra });
    }
    // A etapa do item: a que já existe com o mesmo nome dentro do local, ou uma nova.
    const daEtapa = etapaNova.get(item.etapa);
    const chaveDaEtapa = `${local}|${nomeSimples(daEtapa ? daEtapa.nome : '')}`;
    let etapa = etapaDoNome.get(chaveDaEtapa);
    if (!etapa && daEtapa) {
      etapa = daEtapa.id;
      etapaDoNome.set(chaveDaEtapa, etapa);
      saida.etapas.push({ ...daEtapa, obra, local });
      // Frente de serviço que a obra ainda não tinha: entra a R00 dela.
      const daRevisao = revisaoNova.get(`${item.obra}|${daEtapa.disciplina}`);
      if (daRevisao && !revisoes.has(`${obra}|${daEtapa.disciplina}`)) {
        revisoes.add(`${obra}|${daEtapa.disciplina}`);
        saida.revisoes.push({ ...daRevisao, obra });
      }
    }
    saida.itens.push({ ...item, obra, local: local || null, etapa: etapa || null });
  }
  for (const projeto of registros.projetos) {
    const obra = destino.get(projeto.obra);
    if (!obra) continue;
    const ja = projetoDaChave.get(`${obra}|${projeto.codigo}`);
    if (ja && ja.removido !== true && ja.origem === 'pacote' && !completados.has(ja.id)) {
      const campos = camposQueFaltam(ja, projeto, ['paginas', 'miniatura']);
      if (campos) {
        completados.add(ja.id);
        saida.completar.projetos.push({ id: ja.id, obra, codigo: ja.codigo, campos });
      }
    }
    if (projetos.has(`${obra}|${projeto.codigo}`)) continue;
    projetos.add(`${obra}|${projeto.codigo}`);
    saida.projetos.push({ ...projeto, obra });
  }
  for (const guia of registros.guias) {
    const obra = destino.get(guia.obra);
    if (!obra || guias.has(`${obra}|${guia.titulo}`)) continue;
    guias.add(`${obra}|${guia.titulo}`);
    saida.guias.push({ ...guia, obra });
  }

  // Fatos: a chave é o texto. As obras citadas passam a apontar para as obras que já existem.
  const fatos = new Set(tem('fatos').map((fato) => fato.texto));
  for (const fato of registros.fatos) {
    if (fatos.has(fato.texto)) continue;
    fatos.add(fato.texto);
    const citadas = (fato.obras || []).filter((id) => !apagadas.has(id)).map((id) => destino.get(id) || id);
    // Fato só de obra apagada não entra (lista vazia quer dizer "todas as obras", o que não é o caso).
    if ((fato.obras || []).length && !citadas.length) continue;
    saida.fatos.push({ ...fato, obras: [...new Set(citadas)] });
  }
  return saida;
}


// ───────────────────────── desenho de chapa ─────────────────────────

/**
 * Texto curto do desenho de chapa de um item.
 * Ex.: "Chapa 640 × 280 mm, espessura 18 mm, 4 furos de 23 mm".
 * @param {{L?: number, S?: number, e?: number, n?: number, d?: number, arr?: unknown}|null|undefined} detalhe
 * @returns {string} '' quando o item não tem detalhe
 */
export function resumoDoDetalhe(detalhe) {
  if (!ehObjeto(detalhe)) return '';
  const medida = (valor) => (ehNumero(valor) && valor > 0 ? valor : 0);
  const largura = medida(detalhe.L);
  const altura = medida(detalhe.S);
  const espessura = medida(detalhe.e);
  const furos = Math.floor(medida(detalhe.n));
  const diametro = medida(detalhe.d);
  const peca = detalhe.arr ? 'Arruela' : 'Chapa';
  const temMedida = largura > 0 && altura > 0;
  if (!temMedida && !espessura && !furos) return `${peca} com medidas a confirmar`;
  const partes = [temMedida ? `${peca} ${numeroBr(largura)} × ${numeroBr(altura)} mm` : peca];
  if (espessura) partes.push(`espessura ${numeroBr(espessura)} mm`);
  if (furos) {
    const quantos = furos === 1 ? '1 furo' : `${furos} furos`;
    partes.push(diametro ? `${quantos} de ${numeroBr(diametro)} mm` : quantos);
  } else {
    partes.push('sem furo');
  }
  return partes.join(', ');
}
