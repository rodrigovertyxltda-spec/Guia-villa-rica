// Índice de funções do app para a barra de baixo (decisão do dono, 06/12/2026: "quando ele perguntar, a gente
// consegue puxar tudo no chat: o cara quiser puxar uma planilha, puxar as coisas que não entende, não sabe mexer").
// Uma entrada para cada função que a pessoa pode querer abrir: as 52 dos 8 grupos (js/grupos.js, a fonte da lista),
// as telas dos grupos, Tijolos do app e planos, Configurações, trocar de obra, nova obra e a calculadora.
//
// Entrada:
//   chave       única (a mesma id da função em js/grupos.js; os grupos são 'grupo-<chave>')
//   nome, grupo, icone
//   endereco    a rota, com {obra} no lugar da obra atual ('obra-{obra}-planilha', 'tijolos', 'grupo-material')
//   regra de quem abre: os MESMOS campos de js/grupos.js (sufixo | rota | acao | casa, pode, titular, aberta, criaObra,
//               trabalha, semExemplo, pagaTijolos), lidos pela mesma conta das telas dos grupos (js/telas/grupo.js,
//               destinoDaFuncao). Os grupos abrem quando têm alguma função para o papel (gruposVisiveis).
//   especial    'trocar' (a folha "Trocar de obra"), 'resumo' (o Resumo da obra) ou 'calculadora' (a calculadora da
//               tela inicial)
//   alternativa a chave que abre no lugar quando o papel não abre esta (o cronograma vira as etapas; as presenças, a
//               equipe; a folha, a equipe com o próprio pagamento; o "Detalhar a obra" sem obra aberta, a conversa da
//               calculadora, que não gasta nada)
//   semObra     só abre quando não há obra aberta (a conversa da calculadora: com obra aberta vale a da obra)
//   sinonimos   o jeito que dono de obra, mestre e pedreiro falam (sem acento; plural e erro comum o leitor entende)
//   acoes       o que dá para fazer além de abrir, só onde a tela já tem o botão:
//               exportar: abre a tela e toca o botão de GERAR o arquivo (o mesmo da tela; não gasta nem manda nada);
//                         o arquivo só sai quando a pessoa toca "Enviar ou salvar". `para`: a função cuja tela gera.
//                         `gerar`: a ação do botão por formato; `foco`: o botão de enviar que fica em destaque.
//               nova:     abre a tela de criar ('equipe-cadastrar', 'convidar', 'nova-loja'), com a mesma regra dela.
// Puro: só dados (roda também no Node). Quem pode abrir é conferido na tela (js/telas/inicio/barra.js).

import { GRUPOS } from './grupos.js';
import { NOME_DO_ESPACO, PALAVRA_DO_ESPACO } from './nucleo/comunidade-nome.js';

/** Sinônimos a mais de cada função de js/grupos.js (as palavras de lá entram também). */
const SINONIMOS = Object.freeze({
  // Obras
  obras: ['minhas obras', 'lista de obras', 'todas as obras', 'ver as obras', 'outras obras', 'obras'],
  'nova-obra': ['nova obra', 'obra nova', 'criar obra', 'criar uma obra', 'cadastrar obra', 'comecar uma obra', 'comecar obra nova', 'iniciar obra', 'adicionar obra', 'abrir obra nova', 'nova construcao', 'cadastro da obra', 'cadastro de obra'],
  'obras-em-que-trabalho': ['obras em que trabalho', 'obras que trabalho', 'meus clientes', 'obras dos clientes', 'clientes', 'onde eu trabalho', 'obras de outras pessoas'],
  exemplo: ['obra de exemplo', 'carregar exemplo', 'exemplo', 'demonstracao', 'obra modelo', 'testar o app', 'conhecer o app'],
  // Material
  pedir: ['pedir material', 'pedido de material', 'fazer pedido', 'fazer um pedido', 'novo pedido', 'pedido novo', 'pedir', 'encomendar material', 'falta material', 'acabou o material', 'mandar pedido'],
  compras: ['compras', 'cotacao', 'cotacoes', 'cotar', 'cotar material', 'proposta', 'propostas', 'pedidos', 'meus pedidos', 'compras da obra', 'comparar precos', 'preco das lojas', 'acompanhar pedido', 'status do pedido', 'entrega', 'entregas', 'material chegou', 'chegada do material', 'conferir entrega', 'falta chegar', 'o que falta chegar', 'nao chegou', 'ainda nao chegou'],
  'cotacao-anexada': ['anexar cotacao', 'anexar a cotacao', 'anexar uma cotacao', 'cotacao do fornecedor', 'cotacao da loja', 'orcamento do fornecedor', 'orcamento da loja', 'anexar orcamento da loja', 'anexar orcamento do fornecedor', 'colar cotacao', 'colar a cotacao', 'preco do fornecedor', 'precos do fornecedor', 'atualizar preco', 'atualizar os precos', 'preco real'],
  lista: ['lista de material', 'lista de materiais', 'lista da obra', 'material da obra', 'materiais da obra', 'relacao de material', 'levantamento de material', 'quantidade de material', 'o que a obra vai usar'],
  lojas: ['lojas', 'loja', 'fornecedor', 'fornecedores', 'deposito', 'depositos', 'loja de material', 'contato da loja', 'telefone da loja'],
  quantitativos: ['quantitativos', 'quantitativo', 'quantidades do projeto', 'levantamento de quantidades', 'quantidade do projeto'],
  'quantidades-pela-planta': ['quantidades pela planta', 'atualizar quantidades', 'atualizar as quantidades', 'recalcular pela planta', 'medir pela planta', 'atualizar a lista pela planta', 'quantidade de parede', 'quantidade de piso', 'metragem de parede', 'metragem de piso', 'quanto de parede', 'quanto de piso'],
  // Loja do app (chave 'loja')
  'comprar-material': ['comprar material', 'comprar na loja', 'comprar cimento', 'comprar areia', 'comprar bloco', 'comprar brita', 'comprar tinta', 'comprar piso', 'comprar fio', 'comprar cano', 'comprar geladeira', 'comprar fogao', 'comprar eletrodomestico', 'comprar a lista da obra', 'comprar a lista', 'comprar esta lista', 'comprar o material da obra', 'loja do app', 'carrinho', 'meu carrinho'],
  'pedidos-da-loja': ['meus pedidos', 'meus pedidos na loja', 'pedidos na loja', 'minhas compras na loja', 'acompanhar compra', 'acompanhar a compra', 'cade minha compra', 'recebi a compra'],
  'sou-loja': ['sou loja', 'tenho uma loja', 'cadastrar minha loja', 'cadastrar a minha loja', 'cadastro de loja', 'minha loja', 'vender no app', 'vender pelo app', 'estoque da loja', 'meu estoque', 'cadastrar estoque', 'pedidos recebidos', 'meus repasses', 'repasse da loja'],
  // Equipe
  equipe: ['ver a equipe', 'minha equipe', 'equipe da obra', 'pedreiro', 'pedreiros', 'servente', 'serventes', 'funcionarios', 'funcionario', 'trabalhadores', 'mao de obra', 'quem trabalha', 'turma da obra', 'pessoal da obra', 'empreiteiro', 'diarista', 'diaristas', 'ajudante', 'ajudantes', 'mestre de obras', 'meu pagamento', 'quanto vou receber', 'quanto tenho para receber', 'minha diaria', 'cheguei', 'marcar meu dia'],
  presencas: ['presenca', 'presencas', 'marcar presenca', 'quem veio', 'quem veio hoje', 'chamada', 'folha de ponto', 'quem faltou', 'dias trabalhados', 'dia trabalhado', 'frequencia', 'marcar o dia do pessoal'],
  // "Bater ponto" abre o ponto (Cheguei/Saí com a localização); "folha de ponto" e "quem faltou" seguem nas presenças.
  ponto: ['ponto', 'bater ponto', 'bater o ponto', 'bater meu ponto', 'cartao de ponto', 'cheguei na obra', 'cheguei na obra agora', 'chegada na obra', 'registrar entrada', 'registrar a entrada', 'marcar entrada', 'marcar a entrada', 'sai da obra', 'saindo da obra', 'registrar saida', 'registrar a saida', 'marcar saida', 'marcar a saida', 'fui embora', 'indo embora', 'registro de presenca', 'ponto com localizacao', 'ponto pelo gps', 'local da obra', 'localizacao da obra', 'marcar o local da obra'],
  pagamentos: ['pagar o pessoal', 'pagar a peaozada', 'pagar os peoes', 'pagar peao', 'pagar o servente', 'pagar o empreiteiro', 'pagar a semana', 'acerto', 'acerto da semana', 'acertar com o pessoal', 'acertar o pessoal', 'diaria', 'diarias', 'pagar diaria', 'vale', 'vales', 'adiantamento', 'quanto pagar', 'salario', 'quinzena', 'pix do pessoal', 'pagamento do pessoal', 'folha de pagamento', 'quanto devo', 'quanto eu devo', 'pagar o pedreiro', 'pix do pedreiro', 'pix do servente', 'vale do pedreiro', 'vale do servente', 'diaria do pedreiro', 'diaria do servente', 'folha do pessoal', 'folha da equipe', 'folha da semana', 'folha da quinzena', 'folha do mes', 'fechar a folha', 'pagar a folha', 'ver a folha', 'abrir a folha'],
  'equipe-prazo': ['equipe e prazo', 'quantos pedreiros preciso', 'quantos pedreiros', 'quantos serventes preciso', 'quanta gente preciso',
    'quanta gente a obra precisa', 'quantas pessoas preciso', 'quantos funcionarios preciso', 'tamanho da equipe', 'equipe necessaria',
    'em quanto tempo termino', 'em quanto tempo termina', 'quanto tempo leva a obra', 'quanto tempo demora a obra', 'quanto tempo vai levar',
    'terminar em quantos meses', 'prazo com a equipe', 'calcular a equipe', 'calcular o prazo', 'dimensionar a equipe', 'homem dia', 'homens dia'],
  fechamento: ['fechar a semana', 'fechar semana', 'fechamento', 'fechamento da semana', 'fechamento de sexta', 'fechar sexta', 'relatorio da semana', 'resumo da semana', 'balanco da semana', 'semana fechada', 'semanas fechadas'],
  'fechamento-dia': ['dia do fechamento', 'hora do fechamento', 'mudar o dia do fechamento', 'trocar o dia do fechamento', 'dia de fechar'],
  // Dinheiro
  orcamento: ['orcamento', 'ver orcamento', 'orcamento da obra', 'quanto vai custar', 'custo da obra', 'custo total', 'valor da obra', 'preco da obra', 'quanto custa a obra', 'orcamento total', 'total da obra', 'estimativa de custo'],
  detalhar: ['detalhar minha obra', 'detalhar a obra', 'detalhar obra', 'quero detalhar a obra', 'quero melhorar o orcamento', 'melhorar o orcamento', 'melhorar o preco', 'o preco ta muito por cima', 'preco muito por cima', 'preco muito alto', 'orcamento muito alto', 'orcamento muito caro', 'preco mais certo', 'orcamento mais certo', 'acertar o orcamento', 'responder perguntas da obra', 'perguntas da obra'],
  planilha: ['planilha', 'ver a planilha', 'planilha da obra', 'planilha de custo', 'planilha de custos', 'orcamento detalhado', 'lista de servicos', 'orcado e realizado', 'orcado realizado', 'orcado x realizado', 'custos da obra', 'gastos da obra', 'gasto', 'gastos', 'gastei', 'quanto gastei', 'quanto ja gastei', 'gastou', 'despesa', 'despesas', 'controle de gastos', 'tabela de custos'],
  previsto: ['previsto', 'previsto e realizado', 'cronograma previsto', 'previsto do mes', 'grafico do previsto', 'cronograma financeiro', 'desembolso', 'quanto vou gastar por mes'],
  fiscal: ['nota fiscal', 'notas fiscais', 'notas', 'nota', 'notas da obra', 'cupom', 'cupons', 'cupom fiscal', 'recibo', 'recibos', 'boleto', 'boletos', 'nf', 'nfe', 'nota de compra', 'nota pendente', 'notas que faltam', 'comprovante de compra'],
  'material-do-mes': ['material do mes', 'pacote do contador', 'mandar para o contador', 'material para o contador', 'fechamento do mes', 'fechar o mes', 'relatorio do mes', 'documentos do mes'],
  'estimativa-de-impostos': ['impostos', 'imposto', 'inss', 'estimativa de impostos', 'quanto de imposto', 'tributos', 'tributo', 'receita federal'],
  contadores: ['contador', 'contadores', 'contadora', 'falar com contador', 'achar um contador', 'contabilidade'],
  cofre: ['cofre', 'area trancada', 'senha do cofre', 'orcamento do projeto'],
  // Fotos
  fotografar: ['tirar foto', 'tirar uma foto', 'fotografar', 'mandar foto', 'bater foto', 'bater uma foto', 'foto do andamento', 'registrar foto', 'nova foto', 'foto nova', 'enviar foto', 'camera'],
  fotos: ['fotos', 'foto', 'ver as fotos', 'fotos da obra', 'foto da obra', 'andamento pelas fotos', 'imagens'],
  galeria: ['galeria', 'todas as fotos', 'album', 'albuns'],
  medir: ['medir pela foto', 'medir na foto', 'medir por foto', 'medida pela foto', 'medidas pela foto', 'medir parede', 'medir a parede', 'medir o chao', 'medir o piso', 'medir com a regua', 'medir com regua', 'medir com a trena', 'medir com a folha', 'quanto mede', 'quanto mede a parede', 'tirar medida pela foto', 'tirar medida', 'tirar as medidas', 'tirar a medida', 'calcular medida', 'area pela foto', 'metragem pela foto', 'regua na foto', 'mandar foto com medida', 'foto com medida', 'foto com as medidas', 'medir com a folha a4', 'medir com folha', 'folha a4', 'papel a4', 'folha sulfite', 'medir com o cartao', 'medir com cartao', 'medir com o azulejo', 'medir com azulejo', 'medir com a peca', 'medir com a porta', 'medir', 'medida', 'regua', 'trena', 'medir por imagem', 'medir pela imagem', 'medida pela imagem', 'medida por imagem', 'medida pela regua', 'medida com a regua', 'medir area', 'medir a janela', 'medir o banheiro', 'medir a cozinha', 'medir a sala', 'medir o quarto', 'medir o comodo', 'medir o muro', 'medida da parede', 'medida da janela', 'medida do comodo'],
  nivel: ['nivel do terreno', 'nivel do lote', 'medir desnivel', 'medir o desnivel', 'medir desnivel do terreno', 'medir o desnivel do terreno', 'desnivel', 'desnivel do terreno', 'desnivel do lote', 'terreno em declive', 'terreno inclinado', 'terreno caido', 'lote inclinado', 'terraplenagem', 'terraplanagem', 'terraplenagem do lote', 'nivelar o terreno', 'nivelar o lote', 'corte e aterro', 'quanto de aterro', 'mangueira de nivel', 'nivel de mangueira', 'medir com mangueira', 'nivel com o celular', 'medir inclinacao', 'inclinacao do terreno', 'caimento do terreno'],
  'cor-parede': ['cor da parede', 'cor das paredes', 'cor da parede pela foto', 'pintar parede', 'pintar a parede', 'pintar as paredes', 'pintar pela foto', 'pintar na foto', 'simular cor', 'simular a cor', 'simular cor da parede', 'simular pintura', 'simular a pintura', 'simular tinta', 'que cor fica', 'qual cor fica', 'que cor fica melhor', 'qual cor fica melhor', 'que cor pintar', 'qual cor pintar', 'testar cor', 'testar a cor', 'cor pela foto', 'ver a parede pintada', 'parede pintada', 'escolher a cor da parede', 'escolher cor da parede', 'escolher a cor da tinta', 'cor da tinta', 'trocar a cor da parede', 'mudar a cor da parede', 'mudar a cor', 'pintura pela foto', 'cor do quarto', 'cor da sala', 'cor da fachada'],
  // Portão na foto: "portão" sozinho abre os Modelos de portão (Projetos); com foto, simular ou experimentar, vem para cá.
  'portao-na-foto': ['portao na foto', 'portao pela foto', 'simular portao', 'simular o portao', 'ver o portao na foto', 'experimentar portao', 'experimentar o portao', 'portao na minha casa', 'como fica o portao', 'como fica o portao na casa', 'colocar portao na foto', 'testar portao', 'testar o portao', 'portao na frente da casa'],
  medicoes: ['medicao', 'medicoes', 'confirmar medicao', 'aprovar medicao', 'medicao para confirmar', 'medicao do empreiteiro', 'medir o servico'],
  embutidos: ['canos e fios', 'embutidos', 'canos', 'cano', 'fiacao', 'encanamento', 'tubulacao', 'eletrica', 'hidraulica', 'conduite', 'foto dos canos', 'antes de fechar a parede'],
  // Projetos
  // "planta" sozinha abre a Planta do app (pedido do dono, 12/2026: os caminhos da planta); "planta baixa", o desenho
  // do profissional, continua em Projetos.
  projetos: ['projeto', 'projetos', 'pranchas', 'prancha', 'planta baixa', 'desenho', 'desenhos', 'projeto arquitetonico', 'projeto estrutural', 'projeto eletrico', 'projeto hidraulico'],
  planta: ['planta', 'plantas', 'planta da casa', 'planta do app', 'planta da obra', 'desenhar a planta', 'desenho da casa', 'estudo da planta', 'opcoes de planta', 'planta completa', 'planta arquitetonica', 'divisao dos comodos', 'distribuicao dos comodos', 'como fica a divisao', 'planta em pdf', 'planta dxf', 'dxf', 'autocad', 'planta em png'],
  // "fachada" sozinha continua nos Estilos de casa (inspiração); a fachada da obra, o corte e as esquadrias vêm para cá.
  desenhos: ['desenhos do estudo', 'desenhos da planta', 'corte', 'cortes', 'corte da casa', 'corte aa', 'corte bb', 'corte longitudinal', 'corte transversal',
    'fachada da obra', 'fachadas da obra', 'fachada lateral', 'fachada dos fundos', 'fachada da frente', 'fachadas e cortes', 'vista da fachada',
    'esquadrias', 'quadro de esquadrias', 'tabela de esquadrias', 'lista de portas e janelas', 'planta de cobertura', 'cobertura da casa', 'planta do telhado',
    'implantacao', 'implantacao da casa', 'situacao do lote', 'casa no lote', 'planta com moveis', 'planta com layout', 'layout da casa'],
  'planta-3d': ['planta 3d', '3d', 'maquete', 'maquete 3d', 'imagem 3d', 'video da obra', 'video', 'como vai ficar',
    // Junção da frente m5: com a função Planta ("planta da casa"), "planta 3d da casa" ficava empatada e ia para a Planta.
    'planta 3d da casa', 'planta 3d da obra', '3d da casa', 'casa em 3d'],
  revisoes: ['revisao', 'revisoes', 'revisao de projeto', 'mudanca no projeto', 'mudancas do projeto', 'alteracao de projeto', 'aprovar revisao'],
  locais: ['locais', 'local', 'comodos', 'comodo', 'ambientes', 'partes da obra'],
  etapas: ['etapas', 'etapa', 'andamento', 'servicos', 'proxima etapa', 'fases', 'fase da obra', 'o que fazer'],
  cronograma: ['cronograma', 'prazo', 'prazos', 'datas da obra', 'quando termina', 'quando acaba a obra', 'previsao de entrega', 'data de entrega', 'calendario da obra', 'tempo da obra'],
  guias: ['guia', 'guias', 'como fazer', 'passo a passo', 'tutorial', 'manual de servico', 'ensinar'],
  // Estilos de casa: só explica (inspiração para conversar com o arquiteto); nenhuma conta muda e nada é escolhido
  // pela pessoa. O nome "Estilos de casa" e os sinônimos com "casa" ou "chalé" ("casa americana", "chalé de
  // montanha"...) o leitor da frase lê como casa térrea; a barra abre a galeria porque o sinônimo explica a frase
  // inteira (cobertura 1 em js/nucleo/intencao.js), sem verbo de obra nem medida. "quero fazer uma casa americana" e
  // "casa americana de 2 quartos" continuam indo para a calculadora (testes/unidade/fontes-estilos-app.test.js).
  estilos: ['estilos de casa', 'estilo de casa', 'estilo da casa', 'estilos', 'estilo', 'fachada', 'fachadas',
    'fachada da casa', 'tipo de fachada', 'modelo de fachada', 'cara da casa', 'jeito da casa', 'casa americana',
    'estilo americano', 'casa de campo americana', 'farmhouse', 'casa colonial', 'estilo colonial', 'casa moderna',
    'estilo moderno', 'estilo contemporaneo', 'casa de fazenda', 'estilo fazenda', 'chale', 'chale de montanha',
    'estilo rustico', 'casa rustica', 'estilo mediterraneo', 'estilo toscano', 'estilo japones', 'estilo nordico',
    'estilo escandinavo', 'estilo industrial', 'estilo minimalista', 'casa minimalista', 'estilo tropical',
    'estilo portugues', 'estilo balines', 'estilo de arquitetura', 'estilos de arquitetura',
    'inspiracao', 'inspiracoes', 'ideia de fachada', 'ideias de fachada', 'galeria de estilos', 'palavras de arquitetura',
    // O nome de cada estilo com "casa" (conferência da junção A1, 07/12/2026): "casa estilo japonês" abre o balão com a
    // ficha do estilo (js/nucleo/estilos.js, estiloPelaPalavra); com medida ou verbo de obra continua a calculadora.
    'casa estilo japones', 'casa japonesa', 'casa estilo portugues', 'casa portuguesa', 'casa estilo balines', 'casa balinesa',
    'casa estilo nordico', 'casa nordica', 'casa escandinava', 'casa estilo mediterraneo', 'casa mediterranea',
    'casa estilo toscano', 'casa toscana', 'casa estilo minimalista', 'casa estilo industrial', 'casa industrial',
    'casa estilo colonial', 'casa estilo americano', 'casa estilo fazenda', 'casa estilo praia', 'casa de praia',
    'estilo casa de praia', 'casa estilo tropical', 'casa tropical', 'casa estilo rustico', 'casa estilo contemporaneo',
    'casa contemporanea', 'casa estilo moderno', 'casa alpina', 'estilo alpino', 'estilo chale'],
  // Fachadas de casa comum: "fachada" sozinha e "modelo de fachada" continuam nos Estilos de casa (a galeria leva às
  // fachadas); aqui, a frente de casa comum pelo jeito (platibanda, sobrado, varanda, lote estreito).
  fachadas: ['fachada de casa comum', 'fachada simples', 'fachada de casa simples', 'frente da casa', 'frente de casa', 'fachada com platibanda', 'casa com platibanda', 'platibanda', 'fachada de sobrado', 'fachada com varanda', 'fachada de casa terrea', 'fachada de lote estreito', 'casa de frente estreita', 'materiais da fachada'],
  portoes: ['portao', 'portoes', 'modelo de portao', 'modelos de portao', 'tipo de portao', 'tipos de portao', 'portao de garagem', 'portao basculante', 'portao de correr', 'portao de abrir', 'portao pivotante', 'portao social', 'portao de pedestre', 'portao de madeira', 'portao de vidro', 'portao de grade', 'gradil', 'portao lambril', 'portao de chapa', 'qual portao', 'que portao colocar', 'escolher o portao', 'motor de portao'],
  // Papéis
  documentos: ['documentacao', 'documentos', 'documento', 'alvara', 'habite se', 'habitese', 'prefeitura', 'licenca', 'licencas', 'art', 'rrt', 'cartorio', 'matricula', 'escritura', 'iptu', 'lembrete', 'lembretes', 'papelada da prefeitura'],
  arquivo: ['arquivo da obra', 'obra arquivada', 'obras fechadas', 'obras antigas', 'obras terminadas', 'arquivo'],
  fim: ['fim da obra', 'terminar a obra', 'fechar a obra', 'encerrar a obra', 'finalizar a obra', 'concluir a obra', 'entregar a obra', 'acabou a obra', 'obra terminou'],
  casa: ['memoria da casa', 'garantia', 'garantias', 'manutencao', 'historico da casa', 'manual da casa'],
  // Mais
  // Tirar dúvida (o assistente de dúvidas, pedido do dono de 06/12/2026): o jeito que a pessoa confusa fala. Cada um tem
  // uma palavra que não é só de conversa ("como faço" sozinho já leva aos Guias). "Só a área" fica na entrada
  // 'duvida-so-uma-area' (EXTRAS), que abre o assistente já no assunto. A barra dá a vez a estas duas entradas sobre o
  // pedido e a obra nova quando o texto tem palavra de dúvida ou pede só uma área (js/nucleo/intencao.js).
  assistente: ['seu ze', 'perguntar ao seu ze', 'pergunta pro seu ze', 'falar com o seu ze', 'tirar duvida', 'tirar uma duvida', 'tenho uma duvida', 'tenho duvida', 'estou com duvida', 'fiquei com duvida', 'duvida', 'duvidas', 'nao entendi', 'nao entendo', 'nao sei mexer', 'como faco aqui', 'como funciona o app', 'como usar o app', 'ajuda', 'me ajuda', 'preciso de ajuda', 'socorro', 'assistente', 'assistente de duvidas'],
  pessoas: ['pessoas', 'pessoas da obra', 'quem participa', 'participantes', 'acesso', 'permissoes', 'permissao', 'liberar acesso', 'tirar acesso', 'convites'],
  consulta: ['consultar', 'consultar a obra', 'procurar na obra', 'buscar na obra', 'pesquisar na obra', 'pesquisar', 'procurar', 'buscar'],
  mensagens: ['mensagens', 'mensagem', 'conversas', 'conversa com a loja', 'whatsapp das lojas', 'resposta da loja', 'respostas das lojas', 'whatsapp', 'zap'],
  // De onde vêm os números: a biblioteca de fontes (preço de exemplo, consumo, faixa por m², estilos). Só explica.
  fontes: ['de onde vem os numeros', 'de onde vem esse numero', 'de onde vem esse preco', 'de onde vem o preco',
    'de onde vem os precos', 'de onde vem esse valor', 'de onde vem essa conta', 'de onde saiu esse preco',
    'de onde tirou esse preco', 'de onde vem o consumo', 'origem do preco', 'origem dos precos', 'origem dos numeros',
    'fonte', 'fontes', 'fonte do preco', 'fonte dos precos', 'fonte dos numeros', 'fontes dos dados', 'referencias',
    'referencias tecnicas', 'referencias do brasil e do mundo', 'catalogo tecnico', 'catalogos tecnicos',
    'catalogo de fabricante', 'catalogos de fabricante', 'tabela publica', 'biblioteca de fontes', 'bibliografia',
    'citacao', 'citacoes', 'esse preco e confiavel', 'preco de referencia', 'custo de referencia', 'custo por metro quadrado de referencia'],
  // Termos de uso (pedido do dono, 13/12/2026): os números são estimativas para estudo (js/telas/termos.js).
  termos: ['termos de uso', 'termo de uso', 'termos do app', 'termos', 'regras do app', 'regras de uso', 'condicoes de uso',
    'contrato de uso', 'aviso legal', 'responsabilidade do app', 'o app garante o preco', 'o preco e garantido', 'a estimativa vale'],
  // Política de privacidade (js/telas/privacidade.js): onde ficam os dados, a IA e os direitos da pessoa.
  privacidade: ['politica de privacidade', 'privacidade', 'privacidade dos dados', 'protecao de dados', 'lgpd',
    'o que o app faz com meus dados', 'onde ficam meus dados', 'quem ve meus dados', 'meus dados vao para onde', 'apagar meus dados'],
  'mais-da-obra': ['mais da obra', 'mais desta obra', 'mais opcoes', 'outras opcoes', 'menu da obra', 'outro link', 'ia', 'inteligencia artificial', 'link da ia'],
  tijolos: ['tijolos', 'tijolos do app', 'meus tijolos', 'creditos', 'extrato', 'extrato de tijolos'],
  // Prumo (só no modo servidor) e crédito (só com a chave do crédito ligada): veja PARTES_QUE_LIGAM.
  // Sem "prumo" sozinho: é também o prumo de pedreiro (dados/materiais.json).
  prumo: ['meu prumo', 'ver meu prumo', 'meu prumo da semana', 'minha pontuacao', 'meu nivel', 'nivel do prumo', 'pontuacao do prumo'],
  credito: ['simular credito', 'simular um credito', 'credito para a obra', 'credito para obra', 'emprestimo para a obra', 'emprestimo para obra', 'pegar emprestimo', 'dinheiro emprestado'],
  // Financiamento da obra (pedido do dono, 12/12/2026): o simulador, sempre ligado (não pede nada nem envia nada).
  financiamento: ['financiamento', 'financiamentos', 'financiamento da obra', 'financiamento da casa', 'financiar a obra', 'financiar a casa', 'financiar a construcao', 'financiamento imobiliario', 'financiamento de obra', 'simular financiamento', 'simulacao de financiamento', 'simulador de financiamento', 'financiamento da caixa', 'financiamento na caixa', 'taxa da caixa', 'caixa economica', 'financiar pela caixa', 'banco do brasil', 'sac', 'price', 'tabela price', 'tabela sac', 'sac ou price', 'minha casa minha vida', 'mcmv', 'juros de obra', 'taxa de juros do banco'],
  autorizacoes: ['autorizacoes', 'autorizacao', 'minhas autorizacoes', 'retirar autorizacao', 'cancelar autorizacao', 'tirar a autorizacao', 'quem recebe meus dados'],
  config: ['configuracoes', 'configuracao', 'ajustes', 'ajuste', 'tema escuro', 'modo escuro', 'tema claro', 'modo claro', 'backup', 'fazer backup', 'copia de seguranca', 'apagar os dados', 'sair da conta', 'minha conta', 'letra grande', 'tamanho da letra', 'nuvem', 'guardar na nuvem', 'salvar na nuvem', 'entrar com o numero', 'usar em outro celular', 'outro celular', 'celular novo', 'baixar meus dados', 'apagar minha conta'],
  // "Guardar na nuvem" (só no modo servidor e sem a conta da nuvem: veja PARTES_SO_DO_APP). Com a conta, ou sem
  // servidor, a função não existe e estas frases que também estão em 'config' levam a Configurações, como antes.
  'guardar-na-nuvem': ['guardar na nuvem', 'salvar na nuvem', 'guardar minhas obras na nuvem', 'guardar as obras', 'nao perder as obras', 'nao quero perder a obra', 'entrar com o numero', 'entrar com meu numero', 'entrar com o celular', 'entrar na conta', 'fazer login', 'usar em outro celular', 'usar em outro aparelho', 'ja uso em outro celular', 'troquei de celular', 'celular novo'],
  perfil: ['meu perfil', 'perfil', 'meus dados', 'o que o app sabe de mim', 'o que o app sabe', 'meu estado', 'mudar meu estado', 'trocar meu estado', 'minha cidade', 'mudar minha cidade', 'meu nome', 'mudar meu nome', 'trocar meu nome', 'meu oficio', 'mudar meu oficio', 'trocar meu oficio', 'minha profissao', 'mudar minha profissao', 'meu cadastro', 'completar cadastro', 'completar meu cadastro', 'editar cadastro', 'mudar cadastro', 'sou profissional', 'sou pedreiro'],
  // Rede de profissionais (Marco 6). "preciso de um eletricista", "quero falar com um arquiteto": a busca da rede, com o
  // texto (frasesDaRede, abaixo). "chamar o arquiteto" continua sendo convidar para a obra; "cadastrar pedreiro" e
  // "contratei", a equipe.
  profissionais: ['achar profissional', 'procurar profissional', 'buscar profissional', 'contratar profissional', 'rede de profissionais', 'profissionais da rede', 'indicacao de profissional', 'preciso de um profissional', 'lista de profissionais'],
  'minhas-consultas': ['minhas consultas', 'consulta online', 'consultas online', 'consulta marcada', 'consultas marcadas', 'videochamada', 'chamada de video', 'consulta por video', 'consultoria online', 'sala da consulta'],
  'pedidos-de-orcamento': ['meus pedidos de orcamento', 'pedidos de orcamento', 'pedido de orcamento', 'orcamento de profissional', 'orcamento do profissional', 'resposta do orcamento', 'respostas dos orcamentos'],
  'sou-profissional': ['sou profissional', 'trabalho com obra', 'cadastro de profissional', 'meu cadastro de profissional', 'perfil profissional', 'meu perfil de profissional', 'meus recebimentos', 'receber clientes', 'minha agenda de consultas', 'pedidos que recebi', 'meus trabalhos', 'sacar recebimentos',
    // Conferência do Marco 6 (uso 5): o jeito que o profissional fala para se cadastrar (antes, caía em criar obra).
    'me cadastrar como profissional', 'quero me cadastrar', 'me cadastrar no app', 'trabalhar pelo app', 'trabalhar com o app', 'oferecer meu servico',
    'oferecer meus servicos', 'oferecer servico', 'aparecer para os clientes', 'aparecer para clientes', 'conseguir clientes', 'arrumar clientes',
    'divulgar meu trabalho', 'anunciar meu servico', 'pegar servico pelo app'],
});

// Palavras de js/grupos.js que ficam com outra entrada (mais certa).
const TIRAR = Object.freeze({
  obras: ['trocar de obra', 'trocar a obra', 'outra obra'],
  tijolos: ['plano', 'planos', 'assinatura', 'saldo'],
  equipe: ['cadastrar pessoa'],
  pessoas: ['convidar', 'convite', 'chamar arquiteto', 'chamar engenheiro'],
  compras: ['registrar compra'],
  // "folha" sozinha é também a folha A4 de "Medir pela foto": a folha de pagamento fica com as frases de duas palavras.
  pagamentos: ['folha'],
});

/** O que dá para fazer além de abrir (só onde a tela já tem o botão). */
const ACOES = Object.freeze({
  planilha: {
    exportar: {
      rotulo: 'Abrir e gerar o PDF', rotuloCsv: 'Abrir e gerar o CSV', formatos: ['pdf', 'csv'],
      gerar: { pdf: 'gerar-pdf', csv: 'gerar-csv' }, foco: { pdf: 'enviar-pdf', csv: 'enviar-csv' },
      sinonimos: ['planilha em pdf', 'baixar a planilha', 'mandar a planilha', 'enviar a planilha', 'imprimir a planilha', 'planilha em excel', 'planilha csv', 'exportar a planilha', 'gerar a planilha', 'compartilhar a planilha'],
    },
  },
  orcamento: {
    exportar: {
      rotulo: 'Abrir a planilha e gerar o PDF', rotuloCsv: 'Abrir a planilha e gerar o CSV', formatos: ['pdf', 'csv'], para: 'planilha',
      gerar: { pdf: 'gerar-pdf', csv: 'gerar-csv' }, foco: { pdf: 'enviar-pdf', csv: 'enviar-csv' },
      sinonimos: ['mandar o orcamento', 'orcamento em pdf', 'mandar o orcamento no whatsapp', 'imprimir o orcamento', 'baixar o orcamento', 'enviar o orcamento', 'compartilhar o orcamento'],
    },
  },
  fechamento: {
    exportar: {
      rotulo: 'Abrir o relatório da semana', formatos: ['pdf'], foco: { pdf: 'enviar-relatorio' },
      sinonimos: ['mandar o relatorio da semana', 'relatorio da semana em pdf', 'enviar o relatorio da semana', 'baixar o relatorio da semana'],
    },
  },
  'material-do-mes': {
    exportar: {
      rotulo: 'Abrir o material do mês', formatos: ['pdf', 'csv'], foco: { pdf: 'enviar-arquivo', csv: 'enviar-arquivo' },
      sinonimos: ['mandar para o contador', 'mandar o material do mes', 'material do mes em pdf', 'enviar para o contador'],
    },
  },
  equipe: {
    nova: {
      rotulo: 'Cadastrar pessoa', sufixo: 'equipe-cadastrar', pode: ['cadastrarEquipe'],
      sinonimos: ['cadastrar pessoa', 'cadastrar na equipe', 'cadastrar pedreiro', 'cadastrar servente', 'cadastrar funcionario', 'novo funcionario', 'novo pedreiro', 'adicionar na equipe', 'colocar na equipe', 'incluir na equipe', 'contratar', 'contratei', 'cadastro de pedreiro', 'cadastro de equipe', 'cadastro na equipe', 'cadastro de funcionario'],
    },
  },
  pessoas: {
    nova: {
      rotulo: 'Convidar pessoa', sufixo: 'convidar', pode: ['convidar'],
      sinonimos: ['convidar', 'convidar pessoa', 'convite', 'mandar convite', 'chamar o arquiteto', 'chamar arquiteto', 'chamar o engenheiro', 'chamar engenheiro', 'convidar o arquiteto', 'convidar o engenheiro', 'convidar o contador', 'chamar o construtor'],
    },
  },
  lojas: {
    nova: {
      rotulo: 'Indicar loja', sufixo: 'nova-loja', pode: ['indicarLoja'],
      sinonimos: ['indicar loja', 'indicar uma loja', 'nova loja', 'cadastrar loja', 'adicionar loja', 'incluir fornecedor', 'cadastrar fornecedor'],
    },
  },
});

// O "Detalhar a obra" (e os assuntos da barra: "telha térmica" abre no telhado) tem duas portas para a MESMA conversa
// (js/telas/detalhar.js): com obra aberta, a da obra ('obra-<id>-detalhar'); sem obra, a da calculadora ('detalhar'),
// de graça, com a regra da calculadora (criaObra). Uma aponta para a outra como alternativa, e a da obra não pede obra
// para a barra (senão a barra para em "Escolha a obra antes, ou crie uma", que leva a uma ação paga).
const ASSUNTOS_DO_DETALHAR = Object.freeze([
  ['telhado', 'Detalhar a obra: telhado', ['telha termica', 'telha sanduiche', 'tipo de telha', 'qual telha', 'que telha usar', 'tipo de telhado', 'telha metalica', 'telha de barro', 'manta termica', 'cobertura do galpao'], 'o telhado'],
  ['altura', 'Detalhar a obra: pé-direito (altura)', ['pe direito', 'pe direito alto', 'altura do pe direito', 'altura do galpao', 'teto alto', 'teto mais alto'], 'a altura'],
  ['paredes', 'Detalhar a obra: paredes', ['tipo de parede', 'parede de bloco', 'parede de tijolo', 'fechamento do galpao', 'fechamento lateral'], 'as paredes'],
  ['piso', 'Detalhar a obra: piso', ['tipo de piso', 'qual piso', 'escolher o piso', 'piso porcelanato', 'piso de porcelanato'], 'o piso'],
  ['terreno', 'Detalhar a obra: terreno', ['terreno em declive', 'terreno inclinado', 'terreno em morro', 'chao fraco', 'solo fraco', 'tipo de terreno'], 'o terreno'],
]);
const SEM_OBRA_VAI_PARA = Object.freeze(Object.fromEntries([
  ['detalhar', 'detalhar-calculadora'],
  ...ASSUNTOS_DO_DETALHAR.map(([assunto]) => [`detalhar-${assunto}`, `detalhar-${assunto}-calculadora`]),
]));
const COM_OBRA_VAI_PARA = Object.freeze(Object.fromEntries(Object.entries(SEM_OBRA_VAI_PARA).map(([obra, calc]) => [calc, obra])));

/** Quem abre no lugar quando o papel (ou a falta de obra) não abre esta função. */
const ALTERNATIVAS = Object.freeze({ cronograma: 'etapas', presencas: 'equipe', pagamentos: 'equipe', ...SEM_OBRA_VAI_PARA, ...COM_OBRA_VAI_PARA });

// Campos da regra de quem abre (os de js/grupos.js), copiados como estão.
// `parte`: a chave da instalação que liga a função (js/instalacao.js, parteLigada); desligada, a função sai do índice.
// `foraDosGrupos`: a função não está em nenhum grupo (só a entrada do espaço da Comunidade).
const CAMPOS_DA_REGRA = ['sufixo', 'rota', 'acao', 'casa', 'pode', 'titular', 'aberta', 'criaObra', 'trabalha', 'semExemplo', 'pagaTijolos', 'parte', 'semObra', 'rede', 'prumo', 'credito', 'autorizacoes', 'nuvem', 'foraDosGrupos'];

/**
 * As profissões que a barra reconhece para abrir a busca da rede (os nomes de dados/profissoes.json que mais se falam,
 * sem acento; o teste confere que cada uma está lá). A busca acha a profissão no texto pela lista inteira.
 */
export const PROFISSOES_DA_BARRA = Object.freeze([
  'arquiteto', 'arquiteta', 'engenheiro', 'engenheira', 'engenheiro civil', 'calculista', 'topografo', 'designer de interiores',
  'decorador', 'paisagista', 'agronomo', 'engenheiro agronomo', 'desenhista', 'orcamentista', 'construtor', 'empreiteiro', 'mestre de obras', 'pedreiro',
  'servente', 'carpinteiro', 'armador', 'telhadista', 'calheiro', 'impermeabilizador', 'cerqueiro', 'eletricista',
  'encanador', 'bombeiro hidraulico', 'pintor', 'gesseiro', 'azulejista', 'marmorista', 'serralheiro', 'vidraceiro',
  'marceneiro', 'montador de moveis', 'jardineiro', 'piscineiro', 'poceiro', 'desentupidor', 'soldador', 'chaveiro',
  'dedetizador', 'calceteiro', 'rebocador', 'ladrilheiro',
]);

// O jeito de pedir um profissional ("preciso de um", "quero falar com um"); o artigo sai sozinho na leitura.
const PEDIDOS_DE_PROFISSIONAL = Object.freeze(['preciso de', 'procuro', 'procurar', 'buscar', 'achar', 'falar com', 'contratar', 'indicacao de', 'conhece']);

/** As frases da busca da rede: cada jeito de pedir com cada profissão ("preciso de eletricista", "falar com arquiteto"). */
function frasesDaRede() {
  return PROFISSOES_DA_BARRA.flatMap((p) => PEDIDOS_DE_PROFISSIONAL.map((pedido) => `${pedido} ${p}`));
}

// O jeito de o profissional dizer o que é ("sou pedreiro", "me cadastrar como eletricista"): leva ao cadastro dele.
const SOU_PROFISSIONAL = Object.freeze(['sou', 'trabalho como', 'me cadastrar como', 'cadastrar como', 'sou um', 'sou uma']);

/** As frases de "Sou profissional" com cada profissão da barra. */
function frasesDoProfissional() {
  return PROFISSOES_DA_BARRA.flatMap((p) => SOU_PROFISSIONAL.map((jeito) => `${jeito} ${p}`));
}

function congelarAcoes(acoes) {
  if (!acoes) return undefined;
  const saida = {};
  for (const [nome, a] of Object.entries(acoes)) {
    saida[nome] = Object.freeze({
      ...a,
      ...(a.formatos ? { formatos: Object.freeze([...a.formatos]) } : {}),
      ...(a.pode ? { pode: Object.freeze([...a.pode]) } : {}),
      ...(a.gerar ? { gerar: Object.freeze({ ...a.gerar }) } : {}),
      ...(a.foco ? { foco: Object.freeze({ ...a.foco }) } : {}),
      sinonimos: Object.freeze([...(a.sinonimos || [])]),
    });
  }
  return Object.freeze(saida);
}

function enderecoDa(fn) {
  if (fn.sufixo) return `obra-{obra}-${fn.sufixo}`;
  if (fn.rota) return fn.rota;
  if (fn.casa) return 'casa-{casa}';
  if (fn.especial === 'resumo') return 'obra-{obra}';
  return '';
}

function entrada(fn, grupo, extra = {}) {
  const tirar = new Set(TIRAR[fn.id] || []);
  const daRede = fn.id === 'profissionais' ? frasesDaRede() : fn.id === 'sou-profissional' ? frasesDoProfissional() : [];
  const sinonimos = [...new Set([...(fn.palavras || []), ...(SINONIMOS[fn.id] || []), ...daRede])].filter((s) => !tirar.has(s));
  const regra = {};
  for (const campo of CAMPOS_DA_REGRA) if (fn[campo] !== undefined) regra[campo] = Array.isArray(fn[campo]) ? Object.freeze([...fn[campo]]) : fn[campo];
  return Object.freeze({
    chave: fn.id,
    nome: fn.nome,
    grupo,
    icone: fn.icone,
    tipo: 'funcao',
    ...regra,
    endereco: enderecoDa(fn),
    // Sem obra, o "Detalhar a obra" abre a conversa da calculadora (a alternativa): para a barra, não pede obra.
    precisaDeObra: Boolean(fn.sufixo || fn.casa || fn.especial === 'resumo') && !Object.hasOwn(SEM_OBRA_VAI_PARA, fn.id),
    ...(ALTERNATIVAS[fn.id] ? { alternativa: ALTERNATIVAS[fn.id] } : {}),
    ...(ACOES[fn.id] ? { acoes: congelarAcoes(ACOES[fn.id]) } : {}),
    ...extra,
    sinonimos: Object.freeze(sinonimos),
  });
}

// Funções que não estão nos grupos (ou que a pessoa pede com outras palavras).
const EXTRAS = Object.freeze([
  { grupo: 'obras', fn: { id: 'trocar-obra', nome: 'Trocar de obra', icone: 'trocar', especial: 'trocar', palavras: ['trocar de obra', 'trocar a obra', 'trocar obra', 'mudar de obra', 'mudar a obra', 'outra obra', 'escolher a obra', 'escolher outra obra', 'selecionar obra'] } },
  { grupo: 'obras', fn: { id: 'calculadora', nome: 'Quanto custa a sua obra', icone: 'tipoCasa', rota: 'inicio', criaObra: true, especial: 'calculadora', palavras: ['calculadora', 'calcular obra', 'calcular a obra', 'calcular uma obra', 'calcular casa', 'calcular custo', 'simular obra', 'simular construcao', 'simulador', 'fazer orcamento', 'fazer um orcamento', 'orcar obra', 'orcar', 'quanto custa construir', 'quanto custa uma casa', 'quanto custa fazer', 'estimar obra', 'fazer estimativa', 'fazer uma estimativa', 'calcular uma obra'] } },
  { grupo: 'obras', fn: { id: 'resumo', nome: 'Resumo da obra', icone: 'placaDeObra', especial: 'resumo', palavras: ['resumo da obra', 'resumo', 'abrir a obra', 'ver a obra', 'pagina da obra', 'obra atual'] } },
  { grupo: 'obras', fn: { id: 'inicio', nome: 'Tela inicial', icone: 'inicio', rota: 'inicio', palavras: ['tela inicial', 'inicio', 'voltar ao inicio', 'voltar para o inicio', 'pagina inicial', 'comeco'] } },
  { grupo: 'material', fn: { id: 'comprei', nome: 'Registrar compra', icone: 'caminhao', sufixo: 'comprei', pode: ['registrarCompra'], palavras: ['comprei', 'registrar compra', 'registrar uma compra', 'lancar compra', 'lancar a compra', 'anotar compra', 'ja comprei', 'paguei a loja'] } },
  { grupo: 'equipe', fn: { id: 'pagamentos-feitos', nome: 'Pagamentos feitos', icone: 'envelope', sufixo: 'equipe-pagamentos', pode: ['verFolha'], palavras: ['pagamentos feitos', 'o que ja paguei', 'quanto ja paguei', 'historico de pagamento', 'comprovantes de pagamento', 'recibos de pagamento'] } },
  // A conversa "Detalhar a obra" já aberta na pergunta do assunto (js/telas/detalhar.js; mesma regra da função detalhar).
  ...ASSUNTOS_DO_DETALHAR.map(([assunto, nome, palavras]) => ({ grupo: 'dinheiro', fn: { id: `detalhar-${assunto}`, nome, icone: 'balaoPergunta', sufixo: `detalhar-${assunto}`, pode: ['verPrecos', 'ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'], aberta: true, palavras } })),
  // A mesma conversa sem obra aberta: a da calculadora (de graça; a pessoa só gasta se tocar "Criar a obra"). Mesmo nome
  // e ícone: é a mesma conversa. A barra chega aqui pela alternativa da de cima.
  { grupo: 'dinheiro', fn: { id: 'detalhar-calculadora', nome: 'Detalhar a obra', icone: 'balaoPergunta', rota: 'detalhar', criaObra: true, semObra: true, palavras: ['detalhar a conta da calculadora'] } },
  ...ASSUNTOS_DO_DETALHAR.map(([assunto, nome, , oQue]) => ({ grupo: 'dinheiro', fn: { id: `detalhar-${assunto}-calculadora`, nome, icone: 'balaoPergunta', rota: `detalhar-${assunto}`, criaObra: true, semObra: true, palavras: [`detalhar ${oQue} na calculadora`] } })),
  { grupo: 'mais', fn: { id: 'tijolos-planos', nome: 'Planos', icone: 'tijolos', rota: 'tijolos-planos', pagaTijolos: true, palavras: ['planos', 'plano', 'ver os planos', 'assinatura', 'assinar', 'plano mensal', 'plano anual', 'renovar o plano'] } },
  // O caso real do dono (06/12/2026): "quero fazer só a área aqui de casa" abre o assistente já no assunto "Fazer só a
  // área de lazer" (dados/ajuda.json). Atalho para um assunto da função 'assistente' (o mesmo ícone, como os Planos e
  // o Comprar Tijolos usam o de Tijolos). "Só a área" vem sempre com "fazer", "medida", "calcular" ou "lazer", e "aqui
  // de casa" com "área". A leitura junta as palavras em qualquer ordem, então "só a casa, sem área de lazer" também acha
  // esta entrada; quem deixa essa frase na calculadora é a regra de js/nucleo/intencao.js (pede "só a área").
  { grupo: 'mais', fn: { id: 'duvida-so-uma-area', nome: 'Como fazer só a área de lazer', icone: 'duvida', rota: 'assistente-so-area-de-lazer', palavras: ['quero fazer so a area', 'fazer so a area', 'so a area de lazer', 'fazer so a area de lazer', 'so a medida da area', 'calcular so a area', 'medida so da area', 'colocar so a medida da area', 'por so a medida da area', 'area aqui de casa', 'area de lazer aqui de casa', 'fazer a area aqui de casa', 'area aqui em casa', 'area de lazer aqui em casa', 'area la de casa',
    // conferência de 07/12/2026: a casa dele, a da minha casa, a casa pronta ou que já existe, com lazer, piscina ou gourmet
    'area de lazer da minha casa', 'area de lazer na minha casa', 'lazer da minha casa', 'area de lazer da casa dele', 'area de lazer da casa dela',
    'casa pronta area de lazer', 'casa ja existe area de lazer', 'casa ja existe piscina', 'casa ja existe area gourmet', 'casa pronta piscina',
    'casa pronta area gourmet', 'piscina na minha casa', 'area gourmet na minha casa', 'ja tenho a casa area de lazer'] } },
  // As quatro dúvidas do roteiro (conferência de 07/12/2026), cada uma já no assunto do banco de respostas, como a de
  // cima (o mesmo ícone de dúvida). As palavras pedem a pergunta inteira ("o que é", "como meço", "de verdade"),
  // para "padrão médio" numa frase de obra, "meus tijolos" e "comprar tijolos" seguirem com as entradas de antes.
  { grupo: 'mais', fn: { id: 'duvida-medir-parede', nome: 'Como medir a parede', icone: 'duvida', rota: 'assistente-medir-parede', palavras: ['como medir a parede', 'como meco a parede', 'como mede a parede', 'como medir parede', 'medir a parede', 'medida da parede', 'altura da parede', 'area da parede', 'tamanho da parede'] } },
  { grupo: 'mais', fn: { id: 'duvida-padrao', nome: 'O que é o padrão de acabamento', icone: 'duvida', rota: 'assistente-calc-padrao', palavras: ['o que e padrao', 'o que e o padrao', 'o que e padrao medio', 'o que e padrao simples', 'o que e padrao alto', 'o que e padrao de acabamento', 'diferenca entre os padroes', 'qual a diferenca dos padroes', 'qual padrao escolher'] } },
  { grupo: 'mais', fn: { id: 'duvida-preco', nome: 'O preço da conta é de verdade?', icone: 'duvida', rota: 'assistente-calc-resultado', palavras: ['preco e de verdade', 'preco de verdade', 'valor de verdade', 'valor e de verdade', 'preco e real', 'valor e real', 'preco real', 'preco esta certo', 'preco ta certo', 'valor esta certo', 'o que e preco de exemplo'] } },
  { grupo: 'mais', fn: { id: 'duvida-tijolos', nome: 'O que são os Tijolos do app', icone: 'duvida', rota: 'assistente-tijolos', palavras: ['o que sao tijolos', 'o que sao os tijolos', 'o que e tijolos', 'o que e tijolo', 'o que sao tijolos do app', 'o que e tijolos do app', 'o que e tijolo do app', 'para que serve os tijolos', 'para que servem os tijolos', 'pra que serve tijolos', 'como funcionam os tijolos', 'como funciona os tijolos'] } },
  // O engenheiro agrônomo (12/12/2026): "agrônomo", "laudo de solo", "irrigação" abrem o assistente já no assunto do que
  // ele faz na obra (dados/ajuda.json, o-agronomo). Com a rede ligada, "preciso de um agrônomo" continua na busca da rede.
  { grupo: 'mais', fn: { id: 'duvida-agronomo', nome: 'O que faz o engenheiro agrônomo', icone: 'duvida', rota: 'assistente-o-agronomo', palavras: ['agronomo', 'agronoma', 'engenheiro agronomo', 'engenheira agronoma', 'o que faz o agronomo', 'o que faz um agronomo', 'agronomia', 'laudo de solo', 'analise de solo', 'analise do solo', 'irrigacao', 'projeto de irrigacao', 'drenagem rural', 'arborizacao', 'corte de arvore', 'cortar arvore', 'manejo de arvores', 'cadastro ambiental rural', 'recuperacao de area degradada', 'area degradada', 'projeto de pomar'] } },
  { grupo: 'mais', fn: { id: 'tijolos-comprar', nome: 'Comprar Tijolos do app', icone: 'tijolos', rota: 'tijolos-comprar', pagaTijolos: true, palavras: ['comprar tijolos do app', 'comprar tijolo do app', 'comprar creditos', 'comprar credito', 'recarga', 'recarregar', 'colocar credito', 'mais tijolos do app'] } },
  // O espaço da Comunidade (desenho da Comunidade, seção 2.7): fora dos grupos, só leva até a entrada do espaço. Sai do
  // índice quando o espaço não aparece para a pessoa (js/telas/inicio/barra.js manda ligadaComOEspaco).
  { grupo: null, fn: { id: 'comunidade', nome: NOME_DO_ESPACO, icone: 'capacetesConversando', rota: 'comunidade', parte: 'comunidade', foraDosGrupos: true, palavras: ['comunidade', 'abrir a comunidade', PALAVRA_DO_ESPACO.toLowerCase(), NOME_DO_ESPACO.toLowerCase(), 'rede de trabalho', 'rede social do app', 'postar foto do servico', 'mostrar meu trabalho', 'memes de obra', 'conversar com outros profissionais', 'meus amigos do app'] } },
]);

// Palavras a mais dos grupos (o nome do grupo entra também, menos "Mais", que é palavra comum).
const SINONIMOS_DOS_GRUPOS = Object.freeze({
  obras: ['obras', 'parte das obras'],
  material: ['material', 'materiais', 'parte de material'],
  equipe: ['equipe', 'peaozada', 'turma'],
  dinheiro: ['dinheiro', 'financeiro', 'financas', 'custos', 'grana', 'parte do dinheiro'],
  fotos: ['parte das fotos'],
  projetos: ['parte dos projetos'],
  papeis: ['papeis', 'papelada'],
  mais: ['outras funcoes', 'todas as funcoes', 'menu'],
});

function entradaDoGrupo(g) {
  return Object.freeze({
    chave: `grupo-${g.chave}`,
    nome: g.nome,
    grupo: g.chave,
    icone: g.icone,
    tipo: 'grupo',
    rota: `grupo-${g.chave}`,
    endereco: `grupo-${g.chave}`,
    precisaDeObra: false,
    ...(g.chave === 'mais' ? { nomeBusca: false } : {}),
    sinonimos: Object.freeze([...new Set([...(g.palavras || []), ...(SINONIMOS_DOS_GRUPOS[g.chave] || [])])]),
  });
}

/** O índice inteiro: todas as funções dos grupos, as extras e as telas dos grupos. */
export const TODOS_OS_COMANDOS = Object.freeze([
  ...GRUPOS.flatMap((g) => g.funcoes.map((fn) => entrada(fn, g.chave))),
  ...EXTRAS.map(({ grupo, fn }) => entrada(fn, grupo, { especial: fn.especial })),
  ...GRUPOS.map(entradaDoGrupo),
]);

/**
 * As partes do app que só existem ligadas (campos da regra de js/grupos.js): o Prumo (modo servidor), o crédito (a
 * chave `credito` de dados/instalacao.json) e as autorizações (a conta já deu alguma). Desligada, a entrada nem entra
 * no índice: a barra não acha, não responde "não liberada" e a IA não recebe. Começam desligadas; js/telas/grupo.js
 * (contextoDosGrupos, que a barra chama antes de ler o texto) liga o que vale agora.
 */
export const PARTES_QUE_LIGAM = Object.freeze(['prumo', 'credito', 'autorizacoes']);

/**
 * Partes que só o app liga e que nunca vão para o servidor (não entram em `partes` do pedido da IA): "Guardar na
 * nuvem" só existe no modo servidor e enquanto este aparelho não entrou na conta da nuvem (auth.mostrarGuardarNaNuvem).
 */
export const PARTES_SO_DO_APP = Object.freeze(['nuvem']);

const TODAS_AS_PARTES = Object.freeze([...PARTES_QUE_LIGAM, ...PARTES_SO_DO_APP]);

let ligadas = '';

/**
 * O índice com só estas partes ligadas (função pura: não mexe em COMANDOS). É o que o servidor usa, pedido a pedido,
 * com as partes que valem para a conta (servidor/ia.mjs, listaDoComando): ligarPartes muda o estado do app, não o dele.
 * @param {{prumo?: boolean, credito?: boolean, autorizacoes?: boolean}} [partes]
 * @returns {readonly object[]}
 */
export function comandosCom(partes = {}) {
  const p = partes && typeof partes === 'object' ? partes : {};
  return Object.freeze(TODOS_OS_COMANDOS.filter((c) => TODAS_AS_PARTES.every((x) => !c[x] || p[x] === true)));
}

/** O índice de agora (sem as partes desligadas). Muda com ligarPartes (só o app chama). */
export let COMANDOS = comandosCom({});

/**
 * Liga ou desliga as partes do índice (as que não vierem ficam desligadas).
 * @param {{prumo?: boolean, credito?: boolean, autorizacoes?: boolean, nuvem?: boolean}} [partes]
 * @returns {readonly object[]} o índice de agora
 */
export function ligarPartes(partes = {}) {
  const p = partes && typeof partes === 'object' ? partes : {};
  const chave = TODAS_AS_PARTES.map((x) => (p[x] === true ? '1' : '0')).join('');
  if (chave !== ligadas) {
    ligadas = chave;
    COMANDOS = comandosCom(p);
  }
  return COMANDOS;
}
ligarPartes({});

// Frases que são de "Meu perfil" só enquanto a rede de profissionais está desligada (o MVP): com a chave 'rede' ligada,
// "sou profissional" e "sou pedreiro" levam ao cadastro de profissional ('sou-profissional'), que tem as mesmas frases.
const SO_SEM_A_REDE = Object.freeze({ perfil: Object.freeze(['sou profissional', 'sou pedreiro']) });

// Frases que são das Compras da obra só enquanto a Loja do app está desligada: com a chave 'loja' ligada, "meus pedidos"
// abre os pedidos na loja ('pedidos-da-loja'), que tem a mesma frase. Com a loja desligada, 'cadastrar loja' continua
// indicando a loja da obra (Lojas).
const SO_SEM_A_LOJA = Object.freeze({ compras: Object.freeze(['meus pedidos']) });

/**
 * O índice só com as funções ligadas nesta instalação (a Planta 3D e a rede de profissionais saem com a chave
 * desligada). Com a rede ligada, as frases de SO_SEM_A_REDE saem de "Meu perfil" (ficam com o cadastro de profissional).
 * @param {(parte: string) => boolean} ligada js/instalacao.js, parteLigada
 */
export function comandosLigados(ligada) {
  const liga = typeof ligada === 'function' ? ligada : () => true;
  const comRede = liga('rede') === true;
  const comLoja = liga('loja') === true;
  return COMANDOS.filter((c) => !c.parte || liga(c.parte)).map((c) => {
    const tirar = [...(comRede && SO_SEM_A_REDE[c.chave] ? SO_SEM_A_REDE[c.chave] : []), ...(comLoja && SO_SEM_A_LOJA[c.chave] ? SO_SEM_A_LOJA[c.chave] : [])];
    if (!tirar.length) return c;
    return tirar ? Object.freeze({ ...c, sinonimos: Object.freeze(c.sinonimos.filter((t) => !tirar.includes(t))) }) : c;
  });
}

/** A entrada pela chave (ou null), no índice de agora. */
export function comandoDaChave(chave) {
  return COMANDOS.find((c) => c.chave === chave) || null;
}

/** A rota de uma entrada com o lugar da obra atual preenchido ('' quando falta a obra). */
export function enderecoDoComando(comando, obraId = null) {
  const e = comando && typeof comando.endereco === 'string' ? comando.endereco : '';
  if (!e.includes('{obra}')) return e.includes('{') ? '' : e;
  return typeof obraId === 'string' && /^[a-z0-9]+$/.test(obraId) ? e.replace('{obra}', obraId) : '';
}

/**
 * Exemplos curtos que aparecem como botões quando a pessoa toca no campo vazio da barra, na ordem; a tela mostra os 3
 * primeiros que o papel dela abre. `precisa`: a chave da função (ou 'numero:<chave>') que tem de estar liberada.
 */
export const EXEMPLOS_DA_BARRA = Object.freeze([
  Object.freeze({ texto: 'Ver a planilha', precisa: 'planilha' }),
  Object.freeze({ texto: 'Quanto gastei este mês?', precisa: 'numero:gasto' }),
  Object.freeze({ texto: 'Pagar o pessoal', precisa: 'pagamentos' }),
  Object.freeze({ texto: 'Pedir material', precisa: 'pedir' }),
  Object.freeze({ texto: 'Tirar foto', precisa: 'fotografar' }),
  Object.freeze({ texto: 'Quem veio hoje?', precisa: 'numero:presenca' }),
  Object.freeze({ texto: 'Ver o cronograma', precisa: 'cronograma' }),
  Object.freeze({ texto: 'Notas fiscais', precisa: 'fiscal' }),
  Object.freeze({ texto: 'Calcular uma obra', precisa: 'calculadora' }),
  // Conferência de 07/12/2026: a ajuda à vista na primeira tela ("um itemzinho lá do lado" do pedido do dono).
  Object.freeze({ texto: 'Perguntar ao Seu Zé', precisa: 'assistente' }),
  Object.freeze({ texto: 'Minhas obras', precisa: 'obras' }),
  Object.freeze({ texto: 'Ver meus Tijolos', precisa: 'tijolos' }),
]);
