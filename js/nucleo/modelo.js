// Referência do modelo de dados: o formato de cada coleção e as listas de valores aceitos.
// Dinheiro: centavos inteiros. Percentual: 0 a 100. Dia: 'AAAA-MM-DD'. Mês: 'AAAA-MM'.
// Instante: ISO completo. Ids de valores: minúsculas, sem acento, com hífen.
//
// Mapa das regras de cálculo (js/nucleo). Tudo é função pura: recebe os dados, devolve valores
// novos, não usa tela nem banco. Quando precisa de id ou de data, recebe `novoId`, `hoje`
// (dia) ou `agora` (instante) por parâmetro.
//   dinheiro.js     centavos, leitura e formato pt-BR, somas, repartição sem perder centavo
//   datas.js        dias, meses, períodos, semana de fechamento
//   csv.js          planilha em texto (ponto e vírgula, pt-BR, campos escapados)
//   privacidade.js  máscara de CPF e limpeza de documento em texto de mensagem
//   orcamento.js    contextoDePreco, precoDoItem, orcamentoDaObra, custoReal, planilha, planilhaCsv
//   revisoes.js     numeração, mudanças, publicar, aprovar, recusar, ajusteManual, avisos de item comprado
//   cronograma.js   filaDeFotos, efeitoDaFoto, sugerirPercentual, avancoDaObra, datasDasEtapas
//   medicoes.js     medição da foto, lista para confirmar, confirmarMedicao, percentual que vale para a folha
//   folha.js        calcularFolha, montarPagamentos, marcarPago, linhasDaRemessa, marcarPresenca
//   pedidos.js      novoPedido (alertas), encaminharPedido (junta), enviarCotacao, mensagemDeCotacao, resumoDaCotacao, placar
//   fechamento.js   período, pendenciasDaSemana, congelarPlanilha, montarFechamento, aviso de fechamento
//   fiscal.js       materialDoMes, materialDoMesCsv (só somas e listas)

/**
 * Campos que todo documento pode ter.
 * @typedef {object} Comum
 * @property {string} id
 * @property {string} [obra] id da obra, quando o documento é de uma obra
 * @property {string} [criadoEm] instante
 * @property {string} [atualizadoEm] instante
 * @property {boolean} [_pend] ainda não enviado ao servidor
 * @property {boolean} [removido] remover é marcar, nunca apagar
 * @property {boolean} [simulado] ação feita em "ver como"
 * @property {string[]} [camposSimulados] em registro de verdade mexido em "ver como": os campos mexidos
 * @property {boolean} [doCofre] veio do cofre aberto neste aparelho: não sincroniza
 */

/** @typedef {{de: string|null, ate: string}} Periodo */

/**
 * assinatura: gravada quando um pedido de plano é liberado. desde: o dia da liberação; ate: o último dia do plano
 * (dia local; 30 dias depois no mensal, 365 no anual). Plano vencido (ate antes de hoje) vale como 'nenhum'.
 * Conta antiga pode não ter periodo nem ate: sem ate, o plano vale enquanto existir.
 * @typedef {Comum & {
 *   nome: string, celular: string, perfis: Array<'construir'|'profissional'>,
 *   assinatura: {plano: 'nenhum'|'inicial'|'maior', periodo: 'mensal'|'anual'|null, desde: string|null, ate: string|null}
 * }} Conta
 */

/**
 * Dados de compra que o cofre traz para a casa (só existem com o cofre aberto neste aparelho).
 * @typedef {object} DadosDeCompraDaCasa
 * @property {{nome: string, linhas: string[]}} comprador
 * @property {{titulo: string, linhas: string[], obs: string}} entrega
 * @property {{titulo: string, linhas: string[]}} faturamento
 * @property {string[]} assinatura
 * @property {string} rodape
 * @property {string[]} instrucoesPedido
 * @property {string[]} instrucoesCotacao
 * @property {number} numeroInicialCotacao
 */

/**
 * Os campos opcionais vêm da carga do pacote (nome, meses, pacotes, desembolso, pacote) e do cofre (compras).
 * pacotes: frentes de serviço do empreendimento, com o percentual previsto em cada mês.
 * desembolso: percentual previsto da obra geral ao fim de cada mês. Só percentual, sem valor em reais.
 * @typedef {Comum & {
 *   endereco: string, cidade: string, uf: string,
 *   locais: Array<{nome: string, tipo: string}>,
 *   notaEm: {nome: string, documento: string},
 *   nome?: string, meses?: string[], pacotes?: Array<{nome: string, noMes: number[]}>,
 *   desembolso?: Array<{mes: string, percentual: number}>, pacote?: boolean,
 *   compras?: DadosDeCompraDaCasa
 * }} Casa
 */

/**
 * Os campos opcionais vêm da carga do pacote: obra do pacote tem `pacote: true`, `exemplo: false`,
 * `tabelaPrecos: null` e `notaEm` vazio.
 * resumo: os parágrafos do resumo da obra. imagens: cada uma com o endereço relativo (montado com
 * enderecoDaImagem()) e a legenda. curvas: o cronograma previsto, alinhado a `meses`: o percentual de cada mês
 * (noMes) e o acumulado até ele.
 * @typedef {Comum & {
 *   casa: string, nome: string, tipo: string, cidade: string, uf: string,
 *   posicao: {lat: number, lng: number}|null, area: number,
 *   padrao: 'economico'|'medio'|'alto', situacao: 'ativa'|'fechada',
 *   titular: string, notaEm: {nome: string, documento: string},
 *   inicioPrevisto: string, tabelaPrecos: {regiao: string, mes: string}|null,
 *   diaFechamento: number, horaFechamento: string, raioKm: number,
 *   lojasCredenciadas: 'sempre'|'perguntar'|'nunca',
 *   parametros: object, exemplo: boolean,
 *   codigo?: string, descricao?: string, resumo?: string[], imagens?: Array<{url: string, legenda: string}>,
 *   curvas?: Array<{nome: string, noMes: number[], acumulado: number[]}>, pacote?: boolean, ordem?: number, meses?: string[],
 *   localDoPonto?: {lat: number, lng: number, raio: number, precisao: number|null, marcadoEm: string|null, marcadoPor: string|null}|null
 * }} Obra
 * localDoPonto: o "Local da obra" do ponto (js/nucleo/ponto.js), marcado por quem toca a obra em "Estou na obra agora".
 * Opcional: sem ele, o ponto fica "sem localização".
 */

/**
 * @typedef {Comum & {
 *   conta: string|null, nome: string, celular: string,
 *   papel: 'titular'|'consultor'|'engenheiro'|'arquiteto'|'paisagista'|'agronomo'|'construtor'|'executor'|'contador',
 *   disciplinas: string[], permissoes: string[], situacao: 'convidado'|'ativo'|'removido',
 *   convite: string|null, equipe: string|null
 * }} Membro
 */

/** @typedef {Comum & {nome: string, tipo: string, ordem: number}} Local */

/**
 * quantitativos: só em etapa do pacote (que nasce sem datas previstas); o formato é o do conversor de conteúdo.
 * @typedef {Comum & {
 *   local: string, servico: string, nome: string, disciplina: string, ordem: number,
 *   inicioPrevisto: string|null, fimPrevisto: string|null, duracaoDias: number,
 *   situacao: 'nao-iniciada'|'em-andamento'|'concluida', percentual: number,
 *   cobreInstalacoes: boolean, estrutural: boolean,
 *   quantitativos?: Array<object>
 * }} Etapa
 */

/**
 * @typedef {Comum & {
 *   etapa: string|null, local: string|null, disciplina: string, codigo: string,
 *   descricao: string, unidade: string, quantidade: number,
 *   categoria: 'material'|'mao-de-obra', origem: 'estimado'|'confirmado',
 *   confirmadoPor: string|null, precoInformado: number|null, ativo: boolean,
 *   grupo?: string, observacao?: string
 * }} Item
 */

/**
 * @typedef {object} Mudanca
 * @property {'altera'|'inclui'|'retira'|'confirma'} tipo
 * @property {string|null} item id do item (em 'inclui', o id que o item novo vai ter, se já foi escolhido)
 * @property {{quantidade: number, codigo: string, descricao: string, unidade: string}|null} de
 * @property {{quantidade?: number, codigo?: string, descricao?: string, unidade?: string, categoria?: string}|null} para
 * @property {string|null} [etapa] etapa do item novo, em 'inclui'
 * @property {string|null} [local] local do item novo, em 'inclui'
 */

/**
 * numero: 0, 1, 2… (R00, R01…) nas revisões de estimativa e de projeto; null no tipo 'ajuste', que não ocupa número.
 * @typedef {Comum & {
 *   disciplina: string, numero: number|null, autor: string, autorNome: string,
 *   tipo: 'estimativa'|'ajuste'|'projeto', arquivo: string|null, mudancas: Mudanca[],
 *   impacto: number, situacao: 'rascunho'|'publicada'|'aprovada'|'recusada',
 *   motivo: string, publicadaEm: string|null, decididaEm: string|null
 * }} Revisao
 */

/**
 * @typedef {object} LinhaDePedido
 * @property {string|null} item id do item da lista da obra, ou null se está fora da lista
 * @property {string} codigo
 * @property {string} descricao
 * @property {string} unidade
 * @property {number} quantidade
 */

/**
 * fotos: ids dos arquivos (fotos da lista ou do material) que vieram com o pedido. porFoto: o pedido saiu só com a
 * foto, sem itens; quem compra monta os itens a partir dela (Marco 4).
 * @typedef {Comum & {
 *   quem: string, quemNome: string, itens: LinhaDePedido[], urgente: boolean,
 *   paraQuando: string|null, situacao: 'pedido'|'cotando'|'comprado'|'chegou'|'cancelado',
 *   cotacao: string|null, alertas: Array<{tipo: string, texto: string}>,
 *   fotos?: string[], porFoto?: boolean
 * }} Pedido
 */

/**
 * Nasce 'pronta' e passa a 'enviada' no primeiro toque em "abrir no WhatsApp" ou em "simular resposta".
 * enviadaEm é gravado nesse toque (a contagem das 2 horas parte dele). Quando nasceu: o criadoEm comum.
 * @typedef {Comum & {
 *   numero: number, pedidos: string[], itens: LinhaDePedido[], lojas: string[],
 *   situacao: 'pronta'|'enviada'|'respondida'|'comprada'|'cancelada', enviadaEm: string|null
 * }} Cotacao
 */

/**
 * Proposta: a resposta de uma loja a uma cotação. O preço é unitário, em centavos.
 * @typedef {Comum & {
 *   cotacao: string, loja: string, origemLoja: 'titular'|'indicado'|'credenciado',
 *   precos: Array<{indice: number, preco: number}>, prazoDias: number|null, frete: number,
 *   anexo: string|null, simulado: boolean, recebidoEm: string
 * }} Proposta
 */

/**
 * @typedef {object} LinhaDeCompra
 * @property {string|null} item
 * @property {string} codigo
 * @property {string} descricao
 * @property {number} quantidade
 * @property {number} valor total da linha, em centavos
 */

/**
 * tabelaMes: o mês ('AAAA-MM') da tabela de preços que valia na obra quando a compra foi registrada.
 * recebimento.observacao: o que a pessoa anotou na chegada do material (opcional, até 300 letras; Marco 4).
 * @typedef {Comum & {
 *   cotacao: string|null, proposta: string|null, loja: string|null, lojaNome: string,
 *   tipo: 'material'|'servico', itens: LinhaDeCompra[], valor: number, data: string,
 *   nota: {numero: string, cnpj: string, data: string, valor: number, arquivo: string|null}|null,
 *   situacaoFiscal: 'com-nota'|'sem-nota'|'nota-outro-nome',
 *   tabelaMes: string|null,
 *   recebimento: {por: string, foto: string|null, quando: string, observacao?: string}|null,
 *   devolucao: {motivo: string, foto: string|null, valor: number}|null
 * }} Compra
 */

/**
 * @typedef {Comum & {
 *   nome: string, whatsapp: string, categorias: string[],
 *   origem: 'titular'|'indicado'|'credenciado', indicadoPor: string|null, indicadoPorNome: string,
 *   distanciaKm: number|null, avaliacao: number|null, pedidoMinimo: number|null, exemplo: boolean,
 *   documento?: string, endereco?: string, cidade?: string, contato?: string, email?: string
 * }} Fornecedor
 */

/**
 * Projeto da obra: as páginas são endereços do pacote ou ids de arquivo guardado no aparelho.
 * @typedef {Comum & {
 *   codigo: string, titulo: string, disciplina: string, disciplinaNome: string,
 *   paginas: string[], miniatura: string|null, origem: 'pacote'|'revisao'
 * }} Projeto
 */

/** @typedef {Comum & {titulo: string, texto: string, palavras: string[], referencias: string[]}} Guia */

/**
 * Fato do conteúdo: não é de uma obra só. `obras: []` vale para todas as obras.
 * @typedef {Comum & {texto: string, projetos: string[], obras: string[]}} Fato
 */

/**
 * Orçamento do projeto, vindo do cofre: um por casa (id 'orcamento-projeto-<casa>'), sempre com doCofre.
 * Valores em centavos; noMes segue a ordem de `meses`.
 * @typedef {Comum & {
 *   casa: string, meses: string[], total: number,
 *   frentes: Array<{nome: string, material: number, maoDeObra: number, total: number, noMes: number[], obras: string[]}>,
 *   pacotes: Array<{nome: string, total: number, noMes: number[]}>,
 *   desembolso: Array<{mes: string, valor: number, acumulado: number, material: number, maoDeObra: number}>,
 *   riscos: Array<{texto: string, colunas: Array<string|number|null>}>
 * }} OrcamentoProjeto
 */

/**
 * Linha do orçamento do projeto, vinda do cofre (sempre com doCofre). Preços e totais em centavos.
 * @typedef {Comum & {
 *   casa: string, frente: string, pacote: string, etapa: string, servico: string, unidade: string,
 *   quantidade: number, origem: 'medido'|'estimado'|'outro',
 *   precoMaterial: number, precoMaoDeObra: number, totalMaterial: number, totalMaoDeObra: number
 * }} OrcamentoLinha
 */

/**
 * Controle do cofre aberto neste aparelho: um por casa (id 'cofre-<casa>').
 * chaveArquivos é uma CryptoKey que não pode ser extraída; a senha do cofre nunca é guardada.
 * @typedef {Comum & {casa: string, abertoEm: string, itens: string[], chaveArquivos: object|null}} Cofre
 */

/**
 * @typedef {Comum & {
 *   local: string, etapa: string, tipo: 'inicio'|'andamento'|'conclusao'|'embutidos',
 *   arquivo: string, percentualSugerido: number|null, percentualInformado: number|null,
 *   quem: string, quemNome: string, quando: string
 * }} Foto
 */

/**
 * @typedef {Comum & {
 *   nome: string, funcao: string, cpf: string, pix: string, conta: string|null,
 *   registrado: boolean, situacao: 'ativo'|'removido'
 * }} PessoaDaEquipe
 */

/**
 * valor: valor do dia (diária), valor combinado (empreitada), preço por m² (m2) ou valor do período (fixo).
 * diaPagamento (fixo): semanal = dia da semana (0 = domingo … 6 = sábado);
 * quinzenal = dia do mês da primeira quinzena (a segunda cai 15 dias depois); mensal = dia do mês.
 * percentualPago é resultado de conta, não de digitação: pode ter até duas casas decimais (média das etapas
 * do combinado, ou área medida corrigida à mão). Arredondar para inteiro faria pagar a mais ou a menos no
 * meio do caminho. Percentual digitado ou medido por foto (etapas, medições, fotos) é inteiro de 0 a 100.
 * @typedef {Comum & {
 *   pessoa: string, forma: 'diaria'|'empreitada'|'m2'|'fixo', valor: number,
 *   etapas: string[], areaTotal: number|null,
 *   periodicidade: 'semanal'|'quinzenal'|'mensal'|null, diaPagamento: number|null,
 *   percentualPago: number, ativo: boolean
 * }} Combinado
 */

/** @typedef {Comum & {pessoa: string, dia: string, fracao: 1|0.5, marcadoPor: string}} Presenca */

/**
 * Ponto (coleção 'pontos', js/nucleo/ponto.js): um "Cheguei" ou "Saí". Guarda só o resultado da conferência do local
 * (situacao, distancia arredondada de 10 em 10 m, precisao), nunca as coordenadas de quem bateu o ponto.
 * @typedef {Comum & {
 *   pessoa: string, dia: string, tipo: 'entrada'|'saida', quando: string, hora: string,
 *   situacao: 'dentro'|'fora'|'sem-local', distancia: number|null, precisao: number|null, motivo: string|null,
 *   registradoPor: string|null, paraOutro: boolean
 * }} Ponto
 */

/** @typedef {Comum & {pessoa: string, valor: number, dia: string, descontado: number}} Vale */

/**
 * Cotação anexada (coleção 'cotacoesAnexadas', js/nucleo/cotacao-anexada.js): a cotação de um fornecedor que a pessoa
 * anexou (texto, PDF ou foto). Guarda só o nome do fornecedor, os itens e os preços (centavos por unidade); nunca
 * telefone, e-mail, documento ou endereço. codigo: o material da obra ligado à linha (a pessoa confirmou).
 * @typedef {Comum & {
 *   fornecedor: string, data: string|null, entregaDias: number|null, origem: 'texto'|'pdf'|'foto',
 *   arquivo: string|null, lida: boolean,
 *   linhas: Array<{descricao: string, quantidade: number|null, unidade: string, preco: number, codigo: string|null, comprei: boolean}>
 * }} CotacaoAnexada
 */

/**
 * @typedef {Comum & {
 *   etapa: string, percentual: number, foto: string|null,
 *   confirmadaPor: string|null, confirmadaEm: string|null
 * }} Medicao
 */

/**
 * @typedef {object} LinhaDePagamento
 * @property {string} combinado
 * @property {'diaria'|'empreitada'|'m2'|'fixo'} forma
 * @property {string} base texto do cálculo
 * @property {number} valor centavos
 * @property {string[]} [dias] dias pagos nesta linha (diária e fixo)
 * @property {number} [fracoes] soma das presenças (diária)
 * @property {number} [percentualMedido] percentual medido na hora do cálculo (empreitada e m2)
 * @property {number} [percentualAntes] percentual que já estava pago ou lançado (empreitada e m2)
 * @property {number} [valorCombinado] valor total do combinado (empreitada e m2)
 * @property {number} [areaMedida] área medida (m2)
 */

/**
 * @typedef {Comum & {
 *   pessoa: string, periodo: Periodo, linhas: LinhaDePagamento[], bruto: number, vales: number,
 *   valor: number, situacao: 'a-pagar'|'pago', comprovante: string|null,
 *   recebimentoConfirmado: boolean, pagoEm: string|null,
 *   nota: {numero: string, valor: number, arquivo: string|null}|null
 * }} Pagamento
 */

/**
 * @typedef {object} Pendencia
 * @property {string} tipo
 * @property {string} texto texto completo, para quem pode ver preço e loja
 * @property {string} [textoSimples] o mesmo aviso sem valor em reais e sem nome de loja
 * @property {string|null} alvo id do registro que resolve a pendência
 */

/**
 * @typedef {Comum & {
 *   semana: number, de: string, ate: string, pendencias: Pendencia[],
 *   planilha: object, relatorio: string|null, fechadoEm: string
 * }} Fechamento
 */

/**
 * totais em centavos: material = compras de material − devoluções; servico = compras de serviço − devoluções;
 * folha = pagamentos pagos + vales; total = a soma dos três. avisos: o que não é pendência
 * (nota incompleta, valor da nota diferente do valor da compra, CPF não informado).
 * @typedef {Comum & {
 *   mes: string,
 *   totais: {material: number, servico: number, folha: number, total: number, notasMaterial: number, notasServico: number,
 *     semNota: number, devolvido: number, pagamentos: number, vales: number},
 *   pendencias: Pendencia[], avisos?: Pendencia[], arquivos: {pdf: string|null, csv: string|null}
 * }} FiscalDoMes
 */

/**
 * @typedef {Comum & {
 *   tipo: string, situacao: 'a-fazer'|'em-andamento'|'feito'|'nao-se-aplica',
 *   arquivo: string|null, lembrarEm: string|null
 * }} DocumentoDaObra
 */

/**
 * Movimento do extrato de Tijolos. quantidade: positiva no crédito, negativa no gasto (ou zero no uso
 * incluso no plano, que conta para o uso justo do ciclo). O saldo é a soma das quantidades.
 * Modelo de 12/12/2026: 'gratis' só no cadastro (vence 30 dias depois; também a oferta de volta da repescagem) e
 * 'plano' que acumula até o teto e vence 90 dias depois do fim do plano. No modelo de antes (06/12/2026), 'gratis'
 * entrava todo ciclo e 'plano' vencia no fim do ciclo. Cada crédito com prazo tem `vence`;
 * o que sobra vira um 'vencimento' (venceuDe: o id do crédito). 'boas-vindas' só existe em conta de antes.
 * liberacao: 'senha' quando o crédito foi liberado pela senha de liberação. pedido: o que foi pedido na loja.
 * alvo: chave que impede debitar duas vezes a mesma coisa. estornoDe: id do gasto devolvido. cicloInicio: no gasto
 * feito dentro do plano, o dia em que o ciclo começou (é por ele que o uso justo conta).
 * Reserva da consulta online (Marco 6, js/nucleo/tijolos.js): tipo 'reserva', quantidade negativa (já sai do saldo),
 * alvo 'consultas/<id>', soPagos: true (só Tijolos do app comprados ou do plano) e vaga ('<id do profissional>/<início>',
 * só do aparelho: sai vazia na sincronização). O acerto, uma vez por reserva: 'gasto' de 0 com reservaDe (o id da
 * reserva) e consumido (quanto virou gasto), 'ajuste' com estornoDe (o que voltou) e, quando o que voltou é do plano e
 * o ciclo já acabou, 'vencimento' com venceuDaDevolucao (o id da devolução).
 * @typedef {Comum & {
 *   conta: string, obra: string|null,
 *   tipo: 'boas-vindas'|'compra'|'plano'|'gasto'|'ajuste'|'gratis'|'vencimento'|'reserva',
 *   acao: string|null, quantidade: number, liberacao: 'senha'|null,
 *   pedido: {tipo: 'pacote'|'plano', item: string, preco: number|null}|null, criadoEm: string,
 *   motivo?: string, quemNome?: string, alvo?: string, estornoDe?: string,
 *   vence?: string, venceuDe?: string, cicloInicio?: string|null,
 *   soPagos?: boolean, vaga?: string, reservaDe?: string, consumido?: number, venceuDaDevolucao?: string
 * }} MovimentoDeTijolos
 */

/**
 * @typedef {Comum & {
 *   cotacao: string|null, para: string, canal: 'whatsapp', sentido: 'saida'|'entrada',
 *   texto: string, simulada: boolean, situacao: 'a-enviar'|'enviada'|'respondida', quando: string
 * }} Mensagem
 */

/**
 * @typedef {Comum & {
 *   quem: string, quemNome: string, acao: string, alvo: string, quando: string
 * }} Historico
 */

/**
 * Tabela de preços de referência (arquivo de exemplo).
 * @typedef {object} TabelaDePrecos
 * @property {boolean} exemplo
 * @property {string} regiao
 * @property {Record<string, Record<string, {descricao: string, unidade: string, preco: number, categoria: string}>>} meses
 */

/**
 * Multiplicadores do padrão da obra (arquivo de exemplo).
 * @typedef {object} Padroes
 * @property {boolean} exemplo
 * @property {{material: number, 'mao-de-obra': number}} economico
 * @property {{material: number, 'mao-de-obra': number}} medio
 * @property {{material: number, 'mao-de-obra': number}} alto
 */

/** Coleções que a carga do pacote de conteúdo acrescenta. */
export const COLECOES_DO_PACOTE = Object.freeze(['projetos', 'guias', 'fatos']);

/** Coleções que só existem com o cofre aberto neste aparelho. Nada delas sincroniza. */
export const COLECOES_DO_COFRE = Object.freeze(['orcamentoProjeto', 'orcamentoLinhas', 'cofre']);

/**
 * Coleções da obra que vieram depois da base (campos em docs/interfaces.md). Como as outras da obra: entram no backup,
 * sincronizam (quando a pessoa liga a sincronização) e ficam ligadas à obra pelo campo `obra`.
 * medidasDaFoto: "Medir pela foto" (js/telas/fotos/medir.js), uma por foto medida e guardada na obra.
 */
export const COLECOES_NOVAS = Object.freeze(['medidasDaFoto']);

/**
 * Coleções da rede de profissionais (Marco 6). Têm cadastro, contato, conversa, recebimentos e chave Pix: ficam no
 * aparelho e no backup e NÃO vão na sincronização (dados.naoSincroniza), como as de pessoas.
 * - profissionais: o cadastro de quem diz "Sou profissional" (js/nucleo/profissionais.js);
 * - consultas: as consultas online, dos dois lados (js/nucleo/consultas.js);
 * - consultaMensagens: o chat da sala da consulta;
 * - recebimentos e saques: o que o profissional recebe e o que pediu para sacar (js/nucleo/recebimentos.js);
 * - chavesPix: a chave Pix do profissional, inteira, só neste aparelho;
 * - pedidosDeOrcamento: os pedidos de orçamento ao profissional e as respostas;
 * - trabalhos: os trabalhos que o profissional mostra no perfil;
 * - avaliacoes: a nota que o cliente deu depois da consulta.
 */
export const COLECOES_DA_REDE = Object.freeze([
  'profissionais', 'consultas', 'consultaMensagens', 'recebimentos', 'saques', 'chavesPix', 'pedidosDeOrcamento',
  'trabalhos', 'avaliacoes',
]);

/**
 * O enxoval da casa nova (js/nucleo/enxoval.js, js/telas/vida/enxoval.js): um documento por casa (id = a casa), com as
 * pessoas, o padrão e o que a pessoa marcou. É da pessoa, não da obra: fica no aparelho e no backup e NÃO vai na
 * sincronização (dados.naoSincroniza), como as da rede.
 */
export const COLECOES_DO_ENXOVAL = Object.freeze(['enxovais']);

/**
 * O Interage das lojas e dos profissionais perto de você (19/12/2026, js/servicos/mercado.js): os contatos salvos
 * (lojas e profissionais) e os pedidos de orçamento com as etapas. São da pessoa, não da obra: ficam no aparelho e no
 * backup e NÃO vão na sincronização (dados.naoSincroniza), como as da rede. O servidor que levar o pedido de um
 * aparelho ao outro segue docs/loja-servidor.md.
 */
export const COLECOES_DO_INTERAGE = Object.freeze(['contatosSalvos', 'orcamentosPedidos']);

/** Todas as coleções do app: as 26 da base, a do ponto, a da cotação anexada, as do pacote, as do cofre, as novas, as da rede, a do enxoval e as do Interage. */
export const COLECOES = Object.freeze([
  'contas', 'casas', 'obras', 'membros', 'locais', 'etapas', 'itens', 'revisoes', 'pedidos',
  'cotacoes', 'propostas', 'compras', 'fornecedores', 'fotos', 'equipe', 'combinados', 'presencas',
  'vales', 'medicoes', 'pagamentos', 'fechamentos', 'fiscal', 'documentos', 'tijolos', 'mensagens',
  'historico',
  // O ponto (12/12/2026): o "Cheguei" e o "Saí" com a localização conferida (js/nucleo/ponto.js). Dado de pessoa.
  'pontos',
  // A cotação anexada (13/12/2026): a cotação do fornecedor que a pessoa anexou na obra (js/nucleo/cotacao-anexada.js).
  'cotacoesAnexadas',
  ...COLECOES_DO_PACOTE,
  ...COLECOES_DO_COFRE,
  ...COLECOES_NOVAS,
  ...COLECOES_DA_REDE,
  ...COLECOES_DO_ENXOVAL,
  ...COLECOES_DO_INTERAGE,
]);

/** Coleções com dados de pessoas: nesta entrega não saem do aparelho pela sincronização. */
export const COLECOES_DE_PESSOAS = Object.freeze([
  'contas', 'membros', 'equipe', 'combinados', 'presencas', 'vales', 'pagamentos', 'fiscal', 'pontos',
]);

/**
 * Coleções que não pertencem a uma obra só (as do cofre são da casa; um fato pode valer para várias obras; as da rede
 * são da pessoa: um pedido de orçamento pode citar uma obra, mas não é dela).
 */
export const COLECOES_SEM_OBRA = Object.freeze(['contas', 'casas', 'obras', 'tijolos', 'fatos', ...COLECOES_DO_COFRE, ...COLECOES_DA_REDE, ...COLECOES_DO_ENXOVAL, ...COLECOES_DO_INTERAGE]);

export const PERFIS = Object.freeze(['construir', 'profissional']);
export const PLANOS = Object.freeze(['nenhum', 'inicial', 'maior']);
export const PADROES = Object.freeze(['economico', 'medio', 'alto']);
/** Siglas dos estados e do Distrito Federal, em ordem alfabética (lista fixa da tela de criar obra). */
export const UFS = Object.freeze([
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA',
  'PB', 'PE', 'PI', 'PR', 'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]);
export const SITUACOES_DA_OBRA = Object.freeze(['ativa', 'fechada']);
export const LOJAS_CREDENCIADAS = Object.freeze(['sempre', 'perguntar', 'nunca']);
export const PAPEIS_DE_MEMBRO = Object.freeze([
  'titular', 'consultor', 'engenheiro', 'arquiteto', 'paisagista', 'agronomo', 'construtor', 'executor', 'contador',
]);
/** Papéis que anexam projeto e publicam revisão. */
export const PAPEIS_DE_PROJETO = Object.freeze(['engenheiro', 'arquiteto', 'paisagista', 'agronomo']);
export const SITUACOES_DO_MEMBRO = Object.freeze(['convidado', 'ativo', 'removido']);
export const DISCIPLINAS = Object.freeze([
  'arquitetura', 'estrutura', 'eletrica', 'hidraulica', 'paisagismo', 'outras',
]);
/**
 * Disciplina que a tela sugere primeiro para cada papel de projeto.
 * É só a sugestão inicial: o profissional escolhe qualquer disciplina da lista.
 */
export const DISCIPLINA_SUGERIDA_DO_PAPEL = Object.freeze({
  engenheiro: 'estrutura',
  arquiteto: 'arquitetura',
  paisagista: 'paisagismo',
  agronomo: 'outras',
});
export const SITUACOES_DA_ETAPA = Object.freeze(['nao-iniciada', 'em-andamento', 'concluida']);
export const CATEGORIAS_DE_ITEM = Object.freeze(['material', 'mao-de-obra']);
export const ORIGENS_DE_ITEM = Object.freeze(['estimado', 'confirmado']);
export const TIPOS_DE_REVISAO = Object.freeze(['estimativa', 'ajuste', 'projeto']);
export const TIPOS_DE_MUDANCA = Object.freeze(['altera', 'inclui', 'retira', 'confirma']);
export const SITUACOES_DA_REVISAO = Object.freeze(['rascunho', 'publicada', 'aprovada', 'recusada']);
export const SITUACOES_DO_PEDIDO = Object.freeze(['pedido', 'cotando', 'comprado', 'chegou', 'cancelado']);
export const SITUACOES_DA_COTACAO = Object.freeze(['pronta', 'enviada', 'respondida', 'comprada', 'cancelada']);
export const ORIGENS_DE_LOJA = Object.freeze(['titular', 'indicado', 'credenciado']);
export const TIPOS_DE_COMPRA = Object.freeze(['material', 'servico']);
export const SITUACOES_FISCAIS = Object.freeze(['com-nota', 'sem-nota', 'nota-outro-nome']);
export const TIPOS_DE_FOTO = Object.freeze(['inicio', 'andamento', 'conclusao', 'embutidos']);
export const SITUACOES_DA_PESSOA = Object.freeze(['ativo', 'removido']);
export const FORMAS_DE_COMBINADO = Object.freeze(['diaria', 'empreitada', 'm2', 'fixo']);
/** Formas pagas pela medição confirmada. */
export const FORMAS_POR_MEDICAO = Object.freeze(['empreitada', 'm2']);
export const PERIODICIDADES = Object.freeze(['semanal', 'quinzenal', 'mensal']);
export const FRACOES_DE_PRESENCA = Object.freeze([1, 0.5]);
export const SITUACOES_DO_PAGAMENTO = Object.freeze(['a-pagar', 'pago']);
export const SITUACOES_DO_DOCUMENTO = Object.freeze(['a-fazer', 'em-andamento', 'feito', 'nao-se-aplica']);
export const SENTIDOS_DE_MENSAGEM = Object.freeze(['saida', 'entrada']);
export const SITUACOES_DA_MENSAGEM = Object.freeze(['a-enviar', 'enviada', 'respondida']);

/** Selos fixos de exemplo e de referência, para tela, PDF, CSV e texto de mensagem. */
export const SELO_PRECO_DE_EXEMPLO = 'preço de exemplo';
export const SELO_REFERENCIA = 'referência: confirmar com profissional';
export const SELO_SIMULADO = 'simulado neste aparelho';

/** Nome de tela de cada valor, por grupo. */
export const ROTULOS = Object.freeze({
  perfil: { construir: 'vou construir', profissional: 'sou profissional' },
  plano: { nenhum: 'sem assinatura', inicial: 'plano inicial', maior: 'plano maior' },
  padrao: { economico: 'econômico', medio: 'médio', alto: 'alto' },
  situacaoDaObra: { ativa: 'ativa', fechada: 'fechada' },
  lojasCredenciadas: { sempre: 'sempre', perguntar: 'perguntar', nunca: 'nunca' },
  papel: {
    titular: 'titular', consultor: 'consultor', engenheiro: 'engenheiro', arquiteto: 'arquiteto',
    paisagista: 'paisagista', agronomo: 'agrônomo', construtor: 'construtor', executor: 'executor', contador: 'contador',
  },
  situacaoDoMembro: { convidado: 'convidado', ativo: 'ativo', removido: 'removido' },
  disciplina: {
    arquitetura: 'arquitetura', estrutura: 'estrutura', eletrica: 'elétrica',
    hidraulica: 'hidráulica', paisagismo: 'paisagismo', outras: 'outras',
  },
  situacaoDaEtapa: { 'nao-iniciada': 'não iniciada', 'em-andamento': 'em andamento', concluida: 'concluída' },
  categoria: { material: 'material', 'mao-de-obra': 'mão de obra' },
  origem: { estimado: 'estimado', confirmado: 'confirmado' },
  tipoDeRevisao: { estimativa: 'estimativa do app', ajuste: 'ajuste à mão', projeto: 'revisão de projeto' },
  tipoDeMudanca: { altera: 'altera', inclui: 'inclui', retira: 'retira', confirma: 'confirma' },
  situacaoDaRevisao: { rascunho: 'rascunho', publicada: 'publicada', aprovada: 'aprovada', recusada: 'recusada' },
  situacaoDoPedido: { pedido: 'pedido', cotando: 'cotando', comprado: 'comprado', chegou: 'chegou', cancelado: 'cancelado' },
  situacaoDaCotacao: { pronta: 'pronta', enviada: 'enviada', respondida: 'respondida', comprada: 'comprada', cancelada: 'cancelada' },
  origemDaLoja: { titular: 'sua loja', indicado: 'indicada', credenciado: 'credenciada' },
  tipoDeCompra: { material: 'material', servico: 'serviço' },
  situacaoFiscal: { 'com-nota': 'com nota', 'sem-nota': 'sem nota', 'nota-outro-nome': 'nota em outro nome' },
  tipoDeFoto: { inicio: 'início', andamento: 'andamento', conclusao: 'conclusão', embutidos: 'embutidos' },
  situacaoDaPessoa: { ativo: 'ativo', removido: 'removido' },
  forma: { diaria: 'diária', empreitada: 'empreitada', m2: 'por m²', fixo: 'fixo' },
  periodicidade: { semanal: 'por semana', quinzenal: 'por quinzena', mensal: 'por mês' },
  fracao: { 1: 'dia inteiro', 0.5: 'meio dia' },
  situacaoDoPagamento: { 'a-pagar': 'a pagar', pago: 'pago' },
  recibo: { 'com-recibo': 'com recibo', 'sem-recibo': 'sem recibo' },
  situacaoDoDocumento: { 'a-fazer': 'a fazer', 'em-andamento': 'em andamento', feito: 'feito', 'nao-se-aplica': 'não se aplica' },
  sentido: { saida: 'enviada', entrada: 'recebida' },
  situacaoDaMensagem: { 'a-enviar': 'a enviar', enviada: 'enviada', respondida: 'respondida' },
});

/**
 * Nome de tela de um valor. Sem rótulo conhecido, devolve o próprio valor como texto.
 * @param {keyof typeof ROTULOS} grupo
 * @param {string|number|null|undefined} valor
 * @returns {string}
 */
export function rotulo(grupo, valor) {
  const lista = ROTULOS[grupo];
  if (lista && Object.prototype.hasOwnProperty.call(lista, String(valor))) return lista[String(valor)];
  return valor === null || valor === undefined ? '' : String(valor);
}

/**
 * Documento que existe e não foi removido.
 * @param {{removido?: boolean}|null|undefined} documento
 * @returns {boolean}
 */
export function vale(documento) {
  return Boolean(documento) && documento.removido !== true;
}

/**
 * Item que conta no orçamento: não removido e não retirado por revisão.
 * @param {Item|null|undefined} item
 * @returns {boolean}
 */
export function itemAtivo(item) {
  return vale(item) && item.ativo !== false;
}

/**
 * Índice por id de uma lista de documentos.
 * @template {{id: string}} T
 * @param {T[]|null|undefined} lista
 * @returns {Map<string, T>}
 */
export function porId(lista) {
  const mapa = new Map();
  for (const documento of lista || []) if (documento && documento.id) mapa.set(documento.id, documento);
  return mapa;
}

/**
 * Texto sem acento, em minúsculas e com espaços simples: serve para comparar nomes e descrições.
 * @param {unknown} texto
 * @returns {string}
 */
export function normalizar(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
