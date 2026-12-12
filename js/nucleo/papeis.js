// Papéis e permissões da obra. Regras puras: sem tela, sem banco, sem rede.
// A matriz abaixo é a tabela "quem pode o quê". Cada célula vale:
//   'sim'     pode sempre
//   'nao'     não pode nunca
//   'liberar' só pode se o titular ligou essa ação para a pessoa

export const PAPEIS = Object.freeze([
  'titular', 'consultor', 'engenheiro', 'arquiteto', 'paisagista', 'agronomo', 'construtor', 'executor', 'contador',
]);

export const NOMES_PAPEIS = Object.freeze({
  titular: 'Titular',
  consultor: 'Consultor',
  engenheiro: 'Engenheiro',
  arquiteto: 'Arquiteto',
  paisagista: 'Paisagista',
  agronomo: 'Agrônomo',
  construtor: 'Construtor',
  executor: 'Executor',
  contador: 'Contador',
});

export const ACOES = Object.freeze([
  'verPrecos', 'verLoja', 'pedirMaterial', 'enviarCotacao', 'registrarCompra', 'confirmarChegada',
  'mandarFoto', 'confirmarMedicao', 'cadastrarEquipe', 'verCpfPix', 'verCpfNoMes',
  'marcarPresencaPropria', 'marcarPresencaOutros', 'verFolha', 'verProprioPagamento',
  'publicarRevisao', 'ajustarQuantidade', 'aprovarRevisao', 'fecharSemana', 'prepararFechamento',
  'verFiscal', 'convidar', 'verCartaoNota',
  'pagarEquipe', 'gerarMaterialMes', 'indicarLoja', 'cancelarPedido', 'informarPreco', 'fecharObra',
  'abrirCofre', 'cuidarDocumentos', 'cuidarPlanta',
  // Ações próprias do que continua valendo com a obra no arquivo (veja ACOES_NO_ARQUIVO).
  'anexarNota', 'anexarGarantia', 'confirmarRecebimento',
]);

export const NOMES_ACOES = Object.freeze({
  verPrecos: 'Ver preços, orçamento e custo',
  verLoja: 'Ver nome e contato de loja',
  pedirMaterial: 'Pedir material',
  enviarCotacao: 'Enviar cotação às lojas e registrar respostas',
  registrarCompra: 'Registrar compra',
  confirmarChegada: 'Confirmar chegada do material com foto',
  mandarFoto: 'Mandar fotos da obra',
  confirmarMedicao: 'Confirmar medição que gera pagamento',
  cadastrarEquipe: 'Cadastrar pessoa da equipe',
  verCpfPix: 'Ver CPF e Pix da equipe',
  verCpfNoMes: 'Ver CPF no material do mês',
  marcarPresencaPropria: 'Marcar a própria presença',
  marcarPresencaOutros: 'Marcar presença de outras pessoas',
  verFolha: 'Ver folha e remessa',
  verProprioPagamento: 'Ver o próprio pagamento',
  publicarRevisao: 'Montar e publicar revisão de projeto',
  ajustarQuantidade: 'Ajustar quantidade à mão',
  aprovarRevisao: 'Aprovar revisão',
  fecharSemana: 'Fechar a semana',
  prepararFechamento: 'Preparar o fechamento da semana',
  verFiscal: 'Ver parte fiscal',
  convidar: 'Convidar pessoas',
  verCartaoNota: 'Ver o cartão com os dados da nota',
  pagarEquipe: 'Lançar vale e marcar "pago"',
  gerarMaterialMes: 'Gerar o material do mês',
  indicarLoja: 'Indicar loja',
  cancelarPedido: 'Cancelar pedido',
  informarPreco: 'Informar preço de item sem preço de referência',
  fecharObra: 'Fechar, reabrir e excluir a obra',
  abrirCofre: 'Abrir o cofre e ver o orçamento do projeto',
  cuidarDocumentos: 'Cuidar da documentação da obra',
  cuidarPlanta: 'Escolher a opção da planta e abrir a planta completa e o 3D',
  anexarNota: 'Anexar nota que faltava',
  anexarGarantia: 'Anexar garantia',
  confirmarRecebimento: 'Registrar a confirmação de recebimento que faltava',
});

const S = 'sim';
const N = 'nao';
const L = 'liberar';

// Colunas: titular, consultor, projetista (engenheiro, arquiteto, paisagista e agrônomo), construtor, executor, contador.
const LINHAS = {
  //                        titular consultor projetista construtor executor contador
  verPrecos:             [S, S, L, L, N, N],
  verLoja:               [S, S, N, L, N, N],
  pedirMaterial:         [S, S, S, S, S, N],
  enviarCotacao:         [S, S, N, L, N, N],
  registrarCompra:       [S, S, N, L, N, N],
  confirmarChegada:      [S, S, N, S, S, N],
  mandarFoto:            [S, S, S, S, S, N],
  confirmarMedicao:      [S, S, N, N, N, N],
  cadastrarEquipe:       [S, S, N, S, N, N],
  verCpfPix:             [S, L, N, N, N, N],
  verCpfNoMes:           [S, L, N, N, N, S],
  marcarPresencaPropria: [S, S, N, S, S, N],
  marcarPresencaOutros:  [S, S, N, S, N, N],
  verFolha:              [S, S, N, N, N, N],
  verProprioPagamento:   [S, S, N, N, S, N],
  publicarRevisao:       [N, N, S, N, N, N],
  ajustarQuantidade:     [S, S, N, S, N, N],
  aprovarRevisao:        [S, L, N, N, N, N],
  fecharSemana:          [S, S, N, N, N, N],
  prepararFechamento:    [S, S, N, S, N, N],
  verFiscal:             [S, S, N, N, N, S],
  convidar:              [S, S, N, L, N, N],
  verCartaoNota:         [S, S, L, L, L, L],
  pagarEquipe:           [S, S, N, N, N, N],
  gerarMaterialMes:      [S, S, N, N, N, S],
  indicarLoja:           [S, S, S, S, S, N],
  cancelarPedido:        [S, S, N, N, N, N],
  informarPreco:         [S, S, N, N, N, N],
  fecharObra:            [S, N, N, N, N, N],
  abrirCofre:            [S, L, N, N, N, N],
  // A tabela da seção 4 não tem a linha da documentação (seção 5.2): cuida dela quem gere a obra. Não vale no
  // arquivo (obra fechada é só leitura); a garantia tem a ação própria (anexarGarantia).
  cuidarDocumentos:      [S, S, N, N, N, N],
  // Marco 5 (decisão do dono): a planta da obra. Escolher a opção do estudo, mudar as preferências, guardar as medidas
  // da planta, liberar a planta completa e o 3D e gerar os arquivos é de quem gere a obra. Ver é de todo papel que vê a
  // obra. Não vale no arquivo (obra fechada é só leitura).
  cuidarPlanta:          [S, S, N, N, N, N],
  // As três abaixo não estão na tabela "quem pode o quê": existem para o arquivo (obra fechada) não precisar
  // reabrir "registrar compra" nem "marcar pago". Quem registra compra anexa nota e garantia (veja INCLUI),
  // e o titular também pode ligar só essas duas para o construtor;
  // a confirmação de recebimento é de quem paga a equipe e de quem recebeu (o próprio executor).
  anexarNota:            [S, S, N, L, N, N],
  anexarGarantia:        [S, S, N, L, N, N],
  confirmarRecebimento:  [S, S, N, N, S, N],
};

const COLUNA = { titular: 0, consultor: 1, engenheiro: 2, arquiteto: 2, paisagista: 2, agronomo: 2, construtor: 3, executor: 4, contador: 5 };

function montarMatriz() {
  const matriz = {};
  for (const papel of PAPEIS) {
    const linha = {};
    for (const acao of ACOES) linha[acao] = LINHAS[acao][COLUNA[papel]];
    matriz[papel] = Object.freeze(linha);
  }
  return Object.freeze(matriz);
}

/** papel → ação → 'sim' | 'nao' | 'liberar' */
export const MATRIZ = montarMatriz();

// Quem tem a ação da esquerda tem também as da direita.
// Ligar "enviar cotação" para uma pessoa liga junto "ver loja" e "ver preços" (ela precisa dos dois para cotar).
const INCLUI = Object.freeze({
  enviarCotacao: ['verLoja', 'verPrecos'],
  verCpfPix: ['verCpfNoMes'],
  registrarCompra: ['anexarNota', 'anexarGarantia'],
});

// Limites que a tabela traz em palavras. As telas consultam para ajustar o que mostram.
export const LIMITES = Object.freeze({
  construtor: Object.freeze({ convidar: 'so-propria-equipe' }),
  executor: Object.freeze({ verProprioPagamento: 'so-o-proprio-valor', marcarPresencaPropria: 'so-a-propria', confirmarRecebimento: 'so-o-proprio-pagamento' }),
  contador: Object.freeze({ verFiscal: 'so-notas-e-folha-do-mes', verCpfNoMes: 'so-no-material-do-mes' }),
});

/**
 * O que continua valendo com a obra fechada (no arquivo, que é só para leitura). Lista escrita por extenso,
 * de propósito: ação nova não passa a valer no arquivo só por causa do nome.
 * - ver: tudo o que é só leitura;
 * - fecharObra: é por ela que o titular reabre a obra;
 * - anexar nota que faltava, registrar a confirmação de recebimento que faltava (do pagamento e da chegada
 *   do material), anexar garantia e gerar de novo o material do mês.
 */
export const ACOES_NO_ARQUIVO = Object.freeze([
  'verPrecos', 'verLoja', 'verCpfPix', 'verCpfNoMes', 'verFolha', 'verProprioPagamento', 'verFiscal', 'verCartaoNota',
  'abrirCofre', 'fecharObra',
  'anexarNota', 'anexarGarantia', 'confirmarRecebimento', 'confirmarChegada', 'gerarMaterialMes',
]);

/** A ação continua valendo com a obra fechada? (Ainda depende do papel: use junto com pode().) */
export function valeNoArquivo(acao) {
  return ACOES_NO_ARQUIVO.includes(acao);
}

function celula(papel, acao) {
  const linha = MATRIZ[papel];
  return linha && Object.hasOwn(linha, acao) ? linha[acao] : N;
}

function podeDireto(papel, ligadas, acao) {
  const valor = celula(papel, acao);
  if (valor === S) return true;
  if (valor === L) return ligadas.includes(acao);
  return false;
}

/**
 * Diz se o papel pode fazer a ação.
 * @param {string} papel um dos PAPEIS
 * @param {string[]} permissoesLigadas ações que o titular ligou para a pessoa
 * @param {string} acao uma das ACOES
 * @returns {boolean}
 */
export function pode(papel, permissoesLigadas, acao) {
  const ligadas = Array.isArray(permissoesLigadas) ? permissoesLigadas : [];
  if (podeDireto(papel, ligadas, acao)) return true;
  for (const [maior, menores] of Object.entries(INCLUI)) {
    if (menores.includes(acao) && celula(papel, acao) !== N && podeDireto(papel, ligadas, maior)) return true;
  }
  return false;
}

/** Ações que o titular pode ligar ou desligar para quem tem este papel. */
export function liberaveis(papel) {
  return ACOES.filter((acao) => celula(papel, acao) === L);
}

/** Tira da lista o que não é ação liberável para o papel. Devolve uma lista nova. */
export function limparPermissoes(papel, permissoes) {
  const aceitas = liberaveis(papel);
  return [...new Set((Array.isArray(permissoes) ? permissoes : []).filter((acao) => aceitas.includes(acao)))];
}

/** Papéis que alguém com este papel pode convidar (antes de olhar a permissão "convidar"). */
export function papeisQuePodeConvidar(papel) {
  if (papel === 'titular' || papel === 'consultor') return PAPEIS.filter((p) => p !== 'titular');
  if (papel === 'construtor') return ['executor'];
  return [];
}

/** Texto curto do papel para a tela. */
export function nomeDoPapel(papel) {
  return NOMES_PAPEIS[papel] || 'Pessoa da obra';
}
