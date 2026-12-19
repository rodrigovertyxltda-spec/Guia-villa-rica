// Os 8 grupos da tela inicial (decisão do dono, 06/12/2026: "as funções em camadas podem ficar escondidas, porque
// vai ter a IA: o cara quiser puxar uma planilha, as coisas que não entende, puxa tudo no chat").
// Cada grupo abre a rota 'grupo-<chave>' (js/telas/grupo.js) com as funções dele; as rotas das funções não mudam.
// Aqui ficam só os dados (chave, nome, ícone, funções e as palavras que a barra de baixo reconhece) e a busca pura
// pela função (acharFuncao): quem pode abrir o quê é conferido na tela, com as regras de hoje (rotaDoPapel, o `se` do
// menu e as ações de permissões.js). Puro: roda também no Node.
//
// Função:
//   id       único entre todas
//   nome, sub, icone (símbolo de js/ui.js, único entre todos os grupos e funções; a cor vem da família do grupo)
//   destino: sufixo (rota 'obra-<id>-<sufixo>' da obra atual) | rota (rota fixa) | acao ('exemplo') | casa (a memória
//            da casa da obra atual, pela rota do menu)
//   pode:    ações (permissoes.js); basta uma. Vale para as rotas sem `se` no menu (a mesma conta da tela)
//   titular: só o titular da obra; aberta: só com a obra aberta; criaObra: só quem cria obra (a mesma regra da
//            calculadora); trabalha: só quem trabalha em obra de outra pessoa; semExemplo: só sem obra de exemplo;
//            pagaTijolos: só quem paga os Tijolos do app (o mesmo do cabeçalho); rede: só com conta e fora do "ver
//            como" (a rede de profissionais é da pessoa, não da obra: Marco 6)
//   palavras: o que a pessoa escreve ou fala na barra para abrir a função (sem acento, minúsculas)
//   gasto:   a barra mostra o gasto do mês junto (só para quem vê valores)
//   prumo:   só no modo servidor (o Prumo não existe sem servidor); credito: só com a chave do crédito ligada
//            (`credito: true` em dados/instalacao.json, desligada por padrão); autorizacoes: com o crédito ligado ou
//            quando a conta já deu alguma autorização (retirar tem de ser sempre possível). Conferidos em
//            js/telas/grupo.js (contextoDosGrupos).
//   principal: uma das 3 ou 4 funções do dia a dia do grupo (pesquisa com usuários, rodada 2: "opções demais
//            assustam"). A tela do grupo mostra essas primeiro e o resto em "Mais opções deste grupo".
//   soBarra: um caminho só por função (pedido do dono, rodada 2: "caminhos que chegam no mesmo resultado, deixar
//            enxuto"). A função não aparece na lista do grupo porque já tem a porta dela dentro de outra tela (o texto
//            diz onde; soBarraComConta: só quando a porta existe, com conta); a barra de baixo e o "Tirar dúvida" continuam achando pela palavra, e a rota não muda.
//   nuvem:   só no modo servidor e enquanto este aparelho não entrou na conta da nuvem (auth.mostrarGuardarNaNuvem);
//            sem servidor a função não existe em lugar nenhum. Conferido em js/telas/grupo.js (contextoDosGrupos).

/** @typedef {{id: string, nome: string, sub: string, icone: string, sufixo?: string, rota?: string, acao?: string,
 *   casa?: boolean, pode?: string[], titular?: boolean, aberta?: boolean, criaObra?: boolean, trabalha?: boolean,
 *   semExemplo?: boolean, pagaTijolos?: boolean, rede?: boolean, prumo?: boolean, credito?: boolean, autorizacoes?: boolean,
 *   nuvem?: boolean, principal?: boolean, soBarra?: string, soBarraComConta?: boolean,
 *   palavras: string[], gasto?: boolean}} Funcao */

const f = (o) => Object.freeze({ ...o, palavras: Object.freeze([...(o.palavras || [])]), ...(o.pode ? { pode: Object.freeze([...o.pode]) } : {}) });

/** Os grupos, na ordem da grade (duas linhas de 4). */
export const GRUPOS = Object.freeze([
  Object.freeze({
    chave: 'obras', nome: 'Obras', icone: 'guindaste', sub: 'Suas obras, obra nova e a de exemplo',
    palavras: Object.freeze(['obras']),
    funcoes: Object.freeze([
      f({ id: 'obras', nome: 'Minhas obras', sub: 'Todas as obras, com busca', icone: 'predios', rota: 'obras', principal: true, palavras: ['minhas obras', 'lista de obras', 'todas as obras', 'trocar de obra', 'trocar a obra', 'outra obra'] }),
      f({ id: 'nova-obra', nome: 'Nova obra', sub: 'Escreva a obra numa frase', icone: 'pa', rota: 'nova-obra', criaObra: true, principal: true, palavras: ['nova obra', 'criar obra', 'criar uma obra', 'cadastrar obra'] }),
      f({ id: 'obras-em-que-trabalho', nome: 'Obras em que trabalho', sub: 'Com o cliente de cada obra', icone: 'martelo', rota: 'obras-em-que-trabalho', trabalha: true, principal: true, palavras: ['obras em que trabalho', 'obras que trabalho', 'meus clientes'] }),
      f({ id: 'exemplo', nome: 'Obra de exemplo', sub: 'Uma casa inventada para conhecer o app', icone: 'lampada', acao: 'exemplo', criaObra: true, semExemplo: true, principal: true, palavras: ['obra de exemplo', 'carregar exemplo'] }),
    ]),
  }),
  Object.freeze({
    chave: 'material', nome: 'Material', icone: 'carrinhoDeMao', sub: 'Pedidos, compras, lista e lojas',
    palavras: Object.freeze(['material', 'materiais']),
    funcoes: Object.freeze([
      f({ id: 'pedir', nome: 'Pedir material', sub: 'Escreva ou fale o que falta', icone: 'sacoDeCimento', sufixo: 'pedir', pode: ['pedirMaterial'], principal: true, palavras: ['pedir material', 'pedido de material', 'fazer pedido', 'fazer um pedido', 'novo pedido'] }),
      f({ id: 'compras', nome: 'Compras e cotações', sub: 'Pedidos, preços das lojas e o que chegou', icone: 'caminhao', sufixo: 'compras', pode: ['pedirMaterial', 'enviarCotacao', 'verPrecos', 'registrarCompra', 'confirmarChegada'], principal: true, palavras: ['compras', 'cotacao', 'cotacoes', 'proposta', 'propostas', 'pedidos', 'meus pedidos', 'registrar compra'] }),
      // A cotação do fornecedor anexada (pedido do dono, 13/12/2026): PDF, foto ou texto; o preço real entra no lugar da
      // conta e ajusta o que não foi cotado (js/telas/compras/anexada.js).
      f({ id: 'cotacao-anexada', nome: 'Cotação do fornecedor', sub: 'Anexe e o preço fica mais real', icone: 'notaComClipe', sufixo: 'anexar-cotacao', pode: ['ajustarQuantidade', 'registrarCompra', 'enviarCotacao', 'verPrecos'], palavras: ['anexar cotacao', 'cotacao do fornecedor', 'orcamento do fornecedor', 'anexar orcamento da loja'] }),
      f({ id: 'lista', nome: 'Lista de material', sub: 'Tudo o que a obra vai usar', icone: 'caderneta', sufixo: 'lista', principal: true, palavras: ['lista de material', 'lista de materiais', 'lista da obra'] }),
      f({ id: 'lojas', nome: 'Lojas da obra', sub: 'Para pedir cotação', icone: 'deposito', sufixo: 'lojas', pode: ['verLoja', 'indicarLoja'], palavras: ['lojas', 'loja', 'fornecedor', 'fornecedores'] }),
      f({ id: 'quantitativos', nome: 'Quantitativos', sub: 'Quanto de cada material o projeto pede', icone: 'trena', sufixo: 'quantitativos', palavras: ['quantitativos', 'quantitativo', 'quantidades do projeto'] }),
      // Lojas perto de você (pedido do dono, 19/12/2026: "igual iFood"): itens sem preço, carrinho por loja e o pedido
      // de orçamento no WhatsApp da loja; o pagamento é direto com a loja. Da pessoa, com ou sem obra. Só com a chave
      // 'loja' da instalação ligada. Os pedidos e os contatos ficam no Interage ('orcamentos-e-contatos', abaixo).
      f({ id: 'comprar-material', nome: 'Lojas perto de você', sub: 'Monte o pedido e peça o orçamento no WhatsApp', icone: 'sacolaDeCompras', rota: 'loja', parte: 'loja', rede: true, principal: true, palavras: ['lojas perto', 'loja perto', 'lojas perto de mim', 'comprar material', 'comprar na loja', 'pedir material na loja', 'pedir material perto', 'orcamento de material', 'loja de material perto', 'deposito perto'] }),
      f({ id: 'pedidos-da-loja', nome: 'Orçamentos e contatos', sub: 'Pedidos às lojas e aos profissionais, e quem você salvou', icone: 'caixaComEtiqueta', rota: 'interage', rede: true, soBarra: 'Interage: "Orçamentos e contatos de obra"', palavras: ['meus contatos', 'meus orcamentos', 'orcamentos pedidos', 'meus pedidos de orcamento na loja', 'acompanhar orcamento', 'pedidos na loja', 'acompanhar compra da loja'] }),
      f({ id: 'sou-loja', nome: 'Sou loja', sub: 'Cadastro, itens e pedidos de orçamento', icone: 'balcaoDaLoja', rota: 'sou-loja', parte: 'loja', rede: true, palavras: ['sou loja', 'cadastrar minha loja', 'minha loja', 'estoque da loja', 'pedidos recebidos', 'meus repasses'] }),
      f({ id: 'quantidades-pela-planta', nome: 'Quantidades pela planta', sub: 'A lista de material pela planta escolhida', icone: 'plantaComRegua', sufixo: 'quantidades-pela-planta', pode: ['ajustarQuantidade'], palavras: ['quantidades pela planta', 'atualizar quantidades', 'recalcular pela planta'] }),
    ]),
  }),
  Object.freeze({
    chave: 'equipe', nome: 'Equipe', icone: 'capacete', sub: 'Pessoas, presença e pagamentos',
    palavras: Object.freeze(['equipe', 'peao', 'peoes', 'equipe da obra']),
    funcoes: Object.freeze([
      f({ id: 'equipe', nome: 'Equipe', sub: 'Quem trabalha e o combinado', icone: 'turma', sufixo: 'equipe', pode: ['verFolha', 'cadastrarEquipe', 'marcarPresencaOutros', 'marcarPresencaPropria', 'verProprioPagamento'], principal: true, palavras: ['ver a equipe', 'minha equipe', 'cadastrar pessoa', 'pedreiro', 'pedreiros', 'servente'] }),
      // O ponto (pedido do dono, 12/12/2026): "Cheguei" e "Saí" com a localização conferida, de quem trabalha (o
      // próprio) e de quem toca a obra (o da equipe e o local da obra).
      f({ id: 'ponto', nome: 'Ponto', sub: 'Cheguei e saí, com a localização', icone: 'pinoRelogio', sufixo: 'equipe-ponto', pode: ['marcarPresencaPropria', 'marcarPresencaOutros'], palavras: ['bater ponto', 'bater o ponto', 'cheguei na obra', 'registrar entrada', 'sai da obra', 'registrar saida', 'registro de presenca'] }),
      f({ id: 'presencas', nome: 'Presenças', sub: 'Quem veio hoje', icone: 'cracha', sufixo: 'equipe-presencas', pode: ['marcarPresencaOutros'], soBarra: 'Equipe: "Outro dia ou correção"', palavras: ['presenca', 'presencas', 'marcar presenca', 'quem veio', 'chamada'] }),
      f({ id: 'pagamentos', nome: 'Pagamentos e folha', sub: 'Quanto pagar a cada pessoa', icone: 'envelope', sufixo: 'remessa', pode: ['verFolha'], principal: true, palavras: ['pagar o pessoal', 'pagar a equipe', 'pagar pessoal', 'pagar equipe', 'pagar o pedreiro', 'pagamento', 'pagamentos', 'folha', 'folha de pagamento', 'remessa', 'acerto da semana'] }),
      f({ id: 'fechamento', nome: 'Fechar a semana', sub: 'O que falta e a planilha da semana', icone: 'folhinha', sufixo: 'fechamento', principal: true, palavras: ['fechar a semana', 'fechamento', 'fechamento da semana', 'semana fechada', 'semanas fechadas'] }),
      // Equipe e prazo (pedido do dono, 12/12/2026): quanta gente a obra pede e em quanto tempo termina.
      f({ id: 'equipe-prazo', nome: 'Equipe e prazo', sub: 'Quanta gente e em quanto tempo', icone: 'ampulheta', sufixo: 'equipe-prazo', palavras: ['equipe e prazo', 'quantos pedreiros preciso', 'quanta gente preciso', 'em quanto tempo termino'] }),
      f({ id: 'fechamento-dia', nome: 'Dia do fechamento', sub: 'O dia e a hora de fechar a semana', icone: 'despertador', sufixo: 'fechamento-dia', titular: true, aberta: true, soBarra: 'Fechar a semana: "Mudar o dia e a hora"', palavras: ['dia do fechamento', 'hora do fechamento'] }),
      // A rede de profissionais (Marco 6): da pessoa, com ou sem obra. Fora do MVP: só com a chave 'rede' da instalação
      // ligada (js/instalacao.js); desligada, as quatro somem do grupo, da barra e das rotas.
      f({ id: 'profissionais', nome: 'Profissionais perto de você', sub: 'Quem atende aí, com a próxima data livre', icone: 'lupaPessoa', rota: 'profissionais', parte: 'rede', rede: true, principal: true, palavras: ['achar profissional', 'procurar profissional', 'contratar profissional', 'rede de profissionais', 'profissionais', 'achar pedreiro', 'procurar pedreiro', 'achar eletricista', 'achar encanador', 'achar arquiteto', 'achar engenheiro', 'achar pintor', 'profissionais perto', 'profissional perto', 'orcamento de pedreiro', 'orcamento de eletricista', 'orcamento de pintor', 'orcamento de encanador'] }),
      f({ id: 'minhas-consultas', nome: 'Minhas consultas', sub: 'Consultas online com profissionais', icone: 'videoConsulta', rota: 'minhas-consultas', parte: 'rede', rede: true, palavras: ['minhas consultas', 'consulta online', 'consultas online', 'videochamada', 'chamada de video', 'consultoria'] }),
      f({ id: 'pedidos-de-orcamento', nome: 'Meus pedidos de orçamento', sub: 'O que você pediu aos profissionais', icone: 'orcamentoPedido', rota: 'pedidos-de-orcamento', parte: 'rede', rede: true, palavras: ['meus pedidos de orcamento', 'pedidos de orcamento', 'orcamento de profissional', 'resposta do orcamento'] }),
      f({ id: 'sou-profissional', nome: 'Sou profissional', sub: 'Cadastro, onde e quando atendo, pedidos e trabalhos', icone: 'cartaoDeVisita', rota: 'profissional', parte: 'rede', rede: true, palavras: ['sou profissional', 'cadastro de profissional', 'meu cadastro de profissional', 'meu perfil de profissional', 'perfil profissional', 'meus recebimentos', 'receber clientes', 'minha agenda de consultas', 'onde e quando atendo', 'raio de atendimento', 'minha agenda', 'dias ocupados'] }),
    ]),
  }),
  Object.freeze({
    chave: 'dinheiro', nome: 'Dinheiro', icone: 'cofrinho', sub: 'Quanto custa, quanto gastou e as notas',
    palavras: Object.freeze(['dinheiro', 'financeiro', 'financas', 'custos']),
    funcoes: Object.freeze([
      f({ id: 'orcamento', nome: 'Orçamento', sub: 'Quanto a obra vai custar, por etapa', icone: 'calculadora', sufixo: 'orcamento', principal: true, palavras: ['orcamento', 'ver orcamento', 'orcamento da obra', 'quanto vai custar', 'custo da obra'] }),
      f({ id: 'detalhar', nome: 'Detalhar a obra', sub: 'Perguntas que deixam o preço mais certo', icone: 'balaoPergunta', sufixo: 'detalhar', pode: ['verPrecos', 'ajustarQuantidade', 'aprovarRevisao', 'publicarRevisao'], aberta: true, principal: true, palavras: ['detalhar minha obra', 'detalhar a obra', 'detalhar obra', 'melhorar o orcamento', 'preco muito por cima'] }),
      f({ id: 'planilha', nome: 'Planilha', sub: 'Gasto × previsto, em PDF', icone: 'tabela', sufixo: 'planilha', gasto: true, principal: true, palavras: ['planilha', 'ver a planilha', 'planilha da obra', 'planilha em pdf', 'gasto', 'gastos', 'gastei', 'quanto gastei', 'gasto do mes', 'quanto ja gastei', 'gastou'] }),
      f({ id: 'previsto', nome: 'Cronograma previsto', sub: 'Previsto × gasto, mês a mês', icone: 'curva', sufixo: 'previsto', palavras: ['previsto', 'previsto e realizado', 'cronograma previsto'] }),
      f({ id: 'fiscal', nome: 'Notas e contador', sub: 'As notas da obra', icone: 'notaFiscal', sufixo: 'fiscal', principal: true, palavras: ['nota fiscal', 'notas fiscais', 'notas', 'notas da obra', 'cupom fiscal'] }),
      f({ id: 'material-do-mes', nome: 'Material do mês', sub: 'O pacote do mês para o contador', icone: 'caixaDePapelao', sufixo: 'material-do-mes', pode: ['verFiscal'], soBarra: 'Notas e contador', palavras: ['material do mes', 'pacote do contador', 'mandar para o contador'] }),
      f({ id: 'estimativa-de-impostos', nome: 'Estimativa de impostos', sub: 'Uma ideia, para conferir com o contador', icone: 'porcento', sufixo: 'estimativa-de-impostos', pode: ['verFiscal'], soBarra: 'Notas e contador', palavras: ['impostos', 'imposto', 'inss', 'estimativa de impostos'] }),
      f({ id: 'contadores', nome: 'Falar com um contador', sub: 'Contadores para a obra', icone: 'contador', sufixo: 'contadores', pode: ['verFiscal'], soBarra: 'Notas e contador', palavras: ['contador', 'contadores', 'falar com contador'] }),
      // Financiamento da obra (pedido do dono, 12/12/2026): simula SAC e PRICE com as taxas de referência dos bancos, o
      // Minha Casa, Minha Vida e o dinheiro próprio. Abre com ou sem obra; nada é enviado nem guardado.
      f({ id: 'financiamento', nome: 'Financiamento da obra', sub: 'Simule as parcelas nos bancos', icone: 'casaComMoeda', rota: 'financiamento', principal: true, palavras: ['financiamento', 'financiamento da obra', 'financiar a obra', 'simular financiamento'] }),
      f({ id: 'cofre', nome: 'Cofre', sub: 'A área trancada com senha', icone: 'cofreForte', sufixo: 'cofre', palavras: ['cofre'] }),
      f({ id: 'credito', nome: 'Simular crédito para a obra', sub: 'Só com a sua autorização', icone: 'maoComMoeda', rota: 'credito', prumo: true, credito: true, palavras: ['simular credito', 'credito para a obra', 'emprestimo para a obra'] }),
      f({ id: 'autorizacoes', nome: 'Autorizações', sub: 'O que você autorizou, para ver ou retirar', icone: 'termoAssinado', rota: 'autorizacoes', prumo: true, autorizacoes: true, palavras: ['autorizacoes', 'minhas autorizacoes', 'retirar autorizacao'] }),
    ]),
  }),
  Object.freeze({
    chave: 'fotos', nome: 'Fotos', icone: 'fotoRevelada', sub: 'Fotos, ferramentas e canos e fios',
    palavras: Object.freeze([]),
    funcoes: Object.freeze([
      f({ id: 'fotografar', nome: 'Tirar foto', sub: 'Foto do andamento da obra', icone: 'camera', sufixo: 'fotografar', pode: ['mandarFoto'], principal: true, palavras: ['tirar foto', 'tirar uma foto', 'fotografar', 'mandar foto'] }),
      f({ id: 'fotos', nome: 'Fotos da obra', sub: 'O andamento pelas fotos', icone: 'filme', sufixo: 'fotos', pode: ['mandarFoto', 'confirmarMedicao'], principal: true, palavras: ['fotos', 'foto', 'ver as fotos', 'fotos da obra'] }),
      f({ id: 'galeria', nome: 'Todas as fotos', sub: 'A galeria inteira', icone: 'pilhaDeFotos', sufixo: 'galeria', pode: ['mandarFoto', 'confirmarMedicao'], soBarra: 'Fotos da obra: "Todas as fotos"', palavras: ['galeria', 'todas as fotos'] }),
      // Nível do terreno (pedido do dono, 19/12/2026): o desnível do lote (digitado, pelo sensor do celular ou com a
      // mangueira de nível) e a terra que corta e aterra. Abre sem obra (js/telas/nivel.js; contas em js/nucleo/nivel.js).
      f({ id: 'nivel', nome: 'Nível do terreno', sub: 'O desnível do lote e a terra que corta e aterra', icone: 'nivelDeBolha', rota: 'nivel', palavras: ['nivel do terreno', 'medir desnivel', 'medir o desnivel', 'desnivel do terreno', 'desnivel do lote', 'terraplenagem', 'terraplanagem'] }),
      // Cor da parede pela foto (pedido do dono, 19/12/2026): toca na parede da foto e vê com outra cor, com a luz e a
      // sombra da foto. Abre sem obra; a foto não sai do aparelho (js/telas/cor-parede.js; contas em js/nucleo/cor-parede.js).
      f({ id: 'cor-parede', nome: 'Cor da parede pela foto', sub: 'Toque na parede e veja com outra cor', icone: 'roloNaFoto', rota: 'cor-parede', palavras: ['cor da parede', 'pintar parede', 'pintar a parede', 'simular cor', 'simular pintura', 'que cor fica'] }),
      // Portão na foto (pedido do dono, 19/12/2026): marca os 4 cantos do vão na foto da frente da casa e vê o modelo
      // de portão ali, em perspectiva, na cor escolhida. Abre sem obra; a foto não sai do aparelho
      // (js/telas/portao-na-foto.js; contas em js/nucleo/portao-na-foto.js).
      f({ id: 'portao-na-foto', nome: 'Portão na foto', sub: 'Marque o vão e veja o portão na frente da casa', icone: 'portaoNaFoto', rota: 'portao-na-foto', palavras: ['portao na foto', 'simular portao', 'ver o portao na foto', 'experimentar portao'] }),
      f({ id: 'medicoes', nome: 'Medições para confirmar', sub: 'O que ficou pronto, para pagar certo', icone: 'esquadro', sufixo: 'medicoes', soBarra: 'Fotos da obra: "Medições para confirmar"', palavras: ['medicao', 'medicoes', 'confirmar medicao'] }),
      f({ id: 'embutidos', nome: 'Canos e fios', sub: 'Fotos antes de fechar a parede', icone: 'tomada', sufixo: 'embutidos', principal: true, palavras: ['canos e fios', 'embutidos', 'canos', 'fiacao', 'encanamento'] }),
    ]),
  }),
  Object.freeze({
    chave: 'projetos', nome: 'Projetos', icone: 'plantaEnrolada', sub: 'Projetos, etapas, cronograma e estilos',
    palavras: Object.freeze([]),
    funcoes: Object.freeze([
      f({ id: 'projetos', nome: 'Projetos', sub: 'Os desenhos da obra: planta, corte e fachada', icone: 'prancha', sufixo: 'projetos', principal: true, palavras: ['projeto', 'projetos', 'pranchas', 'planta baixa'] }),
      f({ id: 'planta', nome: 'Planta', sub: 'Estudo grátis e a planta completa', icone: 'compasso', sufixo: 'planta', principal: true, palavras: ['planta da casa', 'planta do app', 'estudo da planta', 'planta completa'] }),
      // Fora do MVP: só com a chave planta3d de dados/instalacao.json ligada (campo `parte`, js/instalacao.js).
      // Levantamento pela planta (pedido do dono, 12/12/2026): anexar a planta (DXF, PDF ou foto) e tirar parede, piso e
      // material. Fora da obra: cria obra nova ou atualiza a obra atual (js/telas/levantamento.js).
      f({ id: 'levantamento', nome: 'Levantamento pela planta', sub: 'Mede paredes, piso e material pela planta', icone: 'plantaComClipe', rota: 'levantamento', principal: true, palavras: ['levantamento', 'levantamento pela planta', 'quantitativo pela planta', 'quantitativos pela planta', 'anexar planta', 'anexar a planta', 'ler a planta', 'ler planta', 'levantamento de material', 'medir pela planta'] }),
      // Desenhos do estudo (parte 3 do 3D): fachadas, cortes, cobertura, implantação e esquadrias da planta escolhida.
      f({ id: 'desenhos', nome: 'Desenhos do estudo', sub: 'Fachadas, cortes e esquadrias da planta', icone: 'fachadaComCorte', sufixo: 'desenhos', palavras: ['desenhos do estudo', 'corte', 'cortes', 'esquadrias', 'quadro de esquadrias'] }),
      f({ id: 'planta-3d', nome: 'Planta 3D e vídeo', sub: 'A obra em 3D', icone: 'cubo', sufixo: 'planta-3d', parte: 'planta3d', palavras: ['planta 3d', '3d', 'video da obra'] }),
      f({ id: 'revisoes', nome: 'Revisões de projeto', sub: 'O que mudou e quem aprovou', icone: 'carimbo', sufixo: 'revisoes', palavras: ['revisao', 'revisoes', 'revisao de projeto'] }),
      f({ id: 'locais', nome: 'Locais', sub: 'Cômodos e partes da obra', icone: 'pino', sufixo: 'locais', palavras: ['locais', 'comodos'] }),
      f({ id: 'etapas', nome: 'Etapas', sub: 'O que fazer, uma coisa depois da outra', icone: 'degraus', sufixo: 'etapas', principal: true, palavras: ['etapas', 'etapa', 'andamento'] }),
      f({ id: 'cronograma', nome: 'Cronograma', sub: 'As datas de cada etapa', icone: 'gantt', sufixo: 'cronograma', principal: true, palavras: ['cronograma', 'prazo', 'prazos', 'datas da obra'] }),
      f({ id: 'guias', nome: 'Guias', sub: 'Como fazer cada serviço', icone: 'colher', sufixo: 'guias', palavras: ['guia', 'guias', 'como fazer'] }),
      f({ id: 'estilos', nome: 'Estilos de casa', sub: 'Inspiração para conversar com o arquiteto', icone: 'arquitetura', rota: 'estilos', palavras: ['estilos de casa', 'estilo de casa', 'estilos', 'fachada'] }),
      // Fachadas de casa comum e modelos de portão (pedido do dono, 19/12/2026): desenhos do próprio app, sem marca e
      // sem preço (js/telas/estilos.js, rota 'fachadas'; js/telas/portoes.js, dados/portoes.json).
      f({ id: 'fachadas', nome: 'Fachadas de casa', sub: 'Frentes de casa comum, com desenho e materiais', icone: 'frenteDeCasa', rota: 'fachadas', palavras: ['fachada de casa comum', 'frente da casa', 'fachada com platibanda'] }),
      f({ id: 'portoes', nome: 'Modelos de portão', sub: 'Tipos, onde serve e cuidados', icone: 'portao', rota: 'portoes', palavras: ['portao', 'portoes', 'modelo de portao', 'modelos de portao', 'tipos de portao'] }),
    ]),
  }),
  Object.freeze({
    chave: 'papeis', nome: 'Papéis', icone: 'prancheta', sub: 'Documentação, arquivo e a casa',
    palavras: Object.freeze(['papeis', 'papelada']),
    funcoes: Object.freeze([
      f({ id: 'documentos', nome: 'Documentação', sub: 'Alvará, habite-se e lembretes', icone: 'pasta', sufixo: 'documentos', principal: true, palavras: ['documentacao', 'documentos', 'documento', 'alvara', 'habite se', 'habitese', 'prefeitura'] }),
      f({ id: 'arquivo', nome: 'Arquivo da obra', sub: 'A obra fechada, para consulta', icone: 'gaveteiro', sufixo: 'arquivo', principal: true, palavras: ['arquivo da obra', 'obra arquivada'] }),
      f({ id: 'fim', nome: 'Fim da obra', sub: 'Fechar a obra e guardar tudo', icone: 'bandeira', sufixo: 'fim', principal: true, palavras: ['fim da obra', 'terminar a obra', 'fechar a obra', 'encerrar a obra'] }),
      f({ id: 'casa', nome: 'Memória da casa', sub: 'Garantias e obras da mesma casa', icone: 'chaveDaCasa', casa: true, principal: true, palavras: ['memoria da casa', 'garantia', 'garantias'] }),
      // Enxoval da casa nova (pedido do dono, 12/12/2026): só o titular; abre com a obra aberta ou no arquivo.
      f({ id: 'enxoval', nome: 'Enxoval da casa', sub: 'O que comprar para a casa nova', icone: 'camaArrumada', sufixo: 'enxoval', titular: true, palavras: ['enxoval', 'enxoval da casa', 'enxoval da casa nova', 'enxoval sugerido', 'o que comprar para a casa nova', 'comprar para a casa nova', 'lista da casa nova', 'coisas para a casa nova'] }),
    ]),
  }),
  Object.freeze({
    chave: 'mais', nome: 'Mais', icone: 'caixaDeFerramentas', sub: 'Dúvidas, fontes, perfil e o app',
    palavras: Object.freeze([]),
    funcoes: Object.freeze([
      f({ id: 'assistente', nome: 'Seu Zé', sub: 'Tire sua dúvida com o assistente do app', icone: 'seuZe', rota: 'assistente', principal: true, palavras: ['seu ze', 'tirar duvida', 'tirar uma duvida', 'tenho uma duvida', 'assistente de duvidas'] }),
      f({ id: 'pessoas', nome: 'Pessoas e convites', sub: 'Quem participa da obra', icone: 'convite', sufixo: 'pessoas', principal: true, palavras: ['pessoas', 'convidar', 'convite', 'convites', 'chamar arquiteto', 'chamar engenheiro'] }),
      f({ id: 'consulta', nome: 'Consultar a obra', sub: 'Procure no projeto, guias e lista', icone: 'lupa', sufixo: 'consulta', palavras: ['consultar', 'consulta', 'procurar na obra', 'buscar na obra'] }),
      f({ id: 'mensagens', nome: 'Mensagens', sub: 'As mensagens com as lojas', icone: 'balao', sufixo: 'mensagens', palavras: ['mensagens', 'mensagem', 'conversas', 'whatsapp das lojas'] }),
      f({ id: 'mais-da-obra', nome: 'Mais desta obra', sub: 'Tudo da obra atual, a IA e o outro link', icone: 'balde', sufixo: 'mais', soBarra: 'a aba "Mais" da obra', palavras: ['mais da obra', 'mais opcoes', 'outras opcoes', 'outro link'] }),
      f({ id: 'fontes', nome: 'De onde vêm os números', sub: 'De onde vêm os preços e as contas do app', icone: 'estante', rota: 'fontes', palavras: ['de onde vem os numeros', 'de onde vem esse preco', 'fontes', 'fonte'] }),
      // Termos de uso: a porta fica nas Configurações, no cartão da tela inicial e no link perto dos totais (um caminho
      // só por função: soBarra); a barra acha pela palavra.
      // Política de privacidade: como os termos, a porta fica nas Configurações (e no cartão da tela inicial e na tela dos
      // termos); a barra acha pela palavra.
      f({ id: 'privacidade', nome: 'Política de privacidade', sub: 'Onde ficam os seus dados', icone: 'privacidade', rota: 'privacidade', soBarra: 'Configurações: "Ler a política de privacidade"', palavras: ['politica de privacidade', 'privacidade', 'protecao de dados'] }),
      f({ id: 'termos', nome: 'Termos de uso', sub: 'Os números são estimativas para estudo', icone: 'termosDeUso', rota: 'termos', soBarra: 'Configurações: "Ler os termos de uso"', palavras: ['termos de uso', 'termo de uso', 'termos do app', 'regras do app'] }),
      f({ id: 'tijolos', nome: 'Tijolos do app', sub: 'Saldo, planos e compra', icone: 'tijolos', rota: 'tijolos', pagaTijolos: true, soBarra: 'o saldo no alto da tela inicial', palavras: ['tijolos', 'tijolos do app', 'saldo', 'creditos', 'plano', 'planos', 'assinatura'] }),
      f({ id: 'perfil', nome: 'Meu perfil', sub: 'O que o app sabe de você', icone: 'fichaDaPessoa', rota: 'perfil', principal: true, palavras: ['meu perfil', 'perfil', 'meus dados', 'o que o app sabe de mim'] }),
      f({ id: 'prumo', nome: 'Meu Prumo', sub: 'O seu número e o nível, toda semana', icone: 'fioDePrumo', rota: 'prumo', prumo: true, palavras: ['meu prumo', 'minha pontuacao', 'meu nivel'] }),
      f({ id: 'guardar-na-nuvem', nome: 'Guardar na nuvem', sub: 'Para não perder as obras', icone: 'nuvemComSeta', rota: 'entrar-na-nuvem', nuvem: true, principal: true, palavras: ['guardar na nuvem', 'salvar na nuvem', 'entrar com o numero', 'usar em outro celular'] }),
      f({ id: 'config', nome: 'Configurações', sub: 'Tema, conta e dados do aparelho', icone: 'chaveDeBoca', rota: 'config', soBarra: 'a chave no alto da tela inicial (com conta)', soBarraComConta: true, palavras: ['configuracoes', 'configuracao', 'ajustes', 'tema escuro', 'modo escuro'] }),
    ]),
  }),
]);

/**
 * Os dois exemplos da caixa "Não achou?" de cada tela de grupo (cara nova, júri de 06/12/2026). Tocar põe a frase no
 * campo da barra de baixo (não envia). Cada um é achado por acharFuncao numa função do próprio grupo (um teste de
 * unidade garante); o exemplo cuja função o papel não abre não aparece.
 */
export const EXEMPLOS_DOS_GRUPOS = Object.freeze({
  obras: Object.freeze(['criar uma obra nova', 'trocar de obra']),
  material: Object.freeze(['pedir material', 'ver as cotações']),
  equipe: Object.freeze(['pagar o pessoal', 'quem veio hoje']),
  dinheiro: Object.freeze(['quanto gastei esse mês?', 'ver a planilha']),
  fotos: Object.freeze(['tirar uma foto', 'ver as fotos']),
  projetos: Object.freeze(['ver o cronograma', 'planta 3D']),
  papeis: Object.freeze(['ver o alvará', 'garantias da casa']),
  mais: Object.freeze(['convidar o engenheiro', 'modo escuro']),
});

/** O grupo pela chave (ou null). */
export function grupoDaChave(chave) {
  return GRUPOS.find((g) => g.chave === chave) || null;
}

/** Todas as funções, cada uma com a chave do grupo. */
export function todasAsFuncoes() {
  return GRUPOS.flatMap((g) => g.funcoes.map((fn) => ({ ...fn, grupo: g.chave })));
}

/** Texto sem acento, minúsculas, sem pontuação e com um espaço só entre as palavras. */
export function textoDeBusca(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Acha no texto da barra a função (ou o grupo) que a pessoa quer abrir: a palavra mais comprida que aparece inteira
 * no texto ganha. Puro: não sabe quem pode abrir o quê (a tela confere).
 * @param {string} texto
 * @returns {{tipo: 'funcao', grupo: string, id: string}|{tipo: 'grupo', grupo: string}|null}
 */
export function acharFuncao(texto) {
  const t = ` ${textoDeBusca(texto).slice(0, 300)} `;
  if (!t.trim()) return null;
  let melhor = null;
  const tentar = (palavra, achado) => {
    const p = textoDeBusca(palavra);
    if (!p || !t.includes(` ${p} `)) return;
    if (!melhor || p.length > melhor.tamanho) melhor = { tamanho: p.length, achado };
  };
  for (const g of GRUPOS) {
    for (const fn of g.funcoes) for (const p of fn.palavras) tentar(p, { tipo: 'funcao', grupo: g.chave, id: fn.id });
  }
  // O grupo só ganha quando nenhuma função apareceu ("dinheiro", "material").
  if (!melhor) for (const g of GRUPOS) for (const p of g.palavras) tentar(p, { tipo: 'grupo', grupo: g.chave });
  return melhor ? melhor.achado : null;
}

// ───────────────────────── o símbolo de cada tela ─────────────────────────
// Cara nova no app inteiro (decisão do dono, 06/12/2026): o cabeçalho de toda tela mostra, ao lado do título, o
// símbolo da função que ela abre, na cor do grupo, o mesmo da grade, da tela de grupo e do menu "Mais". A tela de uma
// função usa o símbolo da função; as telas de dentro dela (um pedido, uma cotação, uma pessoa da equipe) usam o da
// função de onde vieram. Puro: recebe a fonte da expressão da rota (def.padrao.source) e a área.

const OBRA = '\\^obra-\\(\\[a-z0-9\\]\\+\\)';
const SIMBOLO_DO_TRECHO = Object.freeze([
  [new RegExp(`^${OBRA}-(pedir|pedido)`), 'sacoDeCimento'],
  [new RegExp(`^${OBRA}-(lojas|loja|nova-loja|buscar-loja)`), 'deposito'],
  [new RegExp(`^${OBRA}-(item-|lista\\$)`), 'caderneta'],
  [new RegExp(`^${OBRA}-(galeria|foto-)`), 'pilhaDeFotos'],
  [new RegExp(`^${OBRA}-fotografar-embutidos`), 'tomada'],
  [new RegExp(`^${OBRA}-fotografar`), 'camera'],
  [new RegExp(`^${OBRA}-(remessa|equipe-pagamento)`), 'envelope'],
  [new RegExp(`^${OBRA}-(quantitativos)`), 'trena'],
  [new RegExp(`^${OBRA}-(convidar|convite|pessoa-)`), 'convite'],
  [new RegExp(`^${OBRA}-(cofre)`), 'cofreForte'],
  [new RegExp(`^${OBRA}-imagem-`), 'cubo'],
  [/^\^casa-.*nova-obra/, 'pa'],
  [/^\^(nova-obra|obras-nova)/, 'pa'],
  [/^\^convite-/, 'convite'],
  [/^\^tijolos/, 'tijolos'],
  [/^\^sou-loja/, 'balcaoDaLoja'],
  [/^\^loja-pedido/, 'caixaComEtiqueta'],
]);

const SIMBOLO_DA_AREA = Object.freeze({
  obra: 'placaDeObra', compras: 'caminhao', mensagens: 'balao', fotos: 'filme', equipe: 'turma', revisoes: 'carimbo',
  pessoas: 'convite', fechamento: 'folhinha', fiscal: 'notaFiscal', documentos: 'pasta', vida: 'bandeira',
  tijolos: 'tijolos', casa: 'chaveDaCasa', projetos: 'prancha', guias: 'colher', consulta: 'lupa', cofre: 'cofreForte',
  mais: 'balde', config: 'chaveDeBoca', loja: 'sacolaDeCompras',
});

let simboloDasFuncoes = null;

/**
 * O símbolo da tela (nome de js/ui.js) pela fonte da expressão da rota e pela área do arquivo; null quando a tela não
 * tem um (entrar, mostruário, conteúdo novo, a primeira tela, que tem o cabeçalho dela).
 * @param {string} fonte def.padrao.source ("^obra-([a-z0-9]+)-pedir$")
 * @param {string} [area] o arquivo de js/telas/ ("compras")
 * @param {string} [menu] o símbolo do menu "Mais" da rota, quando houver
 */
export function simboloDaRota(fonte, area, menu) {
  const f = String(fonte || '');
  if (!simboloDasFuncoes) {
    simboloDasFuncoes = new Map();
    for (const g of GRUPOS) {
      simboloDasFuncoes.set(`^grupo-${g.chave}$`, g.icone);
      for (const fn of g.funcoes) {
        if (fn.rota) simboloDasFuncoes.set(`^${fn.rota}$`, fn.icone);
        if (fn.sufixo) simboloDasFuncoes.set(`^obra-([a-z0-9]+)-${fn.sufixo}$`, fn.icone);
      }
    }
    simboloDasFuncoes.set('^obra-([a-z0-9]+)$', 'placaDeObra');
  }
  if (simboloDasFuncoes.has(f)) return simboloDasFuncoes.get(f);
  for (const [expressao, nome] of SIMBOLO_DO_TRECHO) if (expressao.test(f)) return nome;
  if (menu) return menu;
  return (area && Object.hasOwn(SIMBOLO_DA_AREA, area)) ? SIMBOLO_DA_AREA[area] : null;
}
