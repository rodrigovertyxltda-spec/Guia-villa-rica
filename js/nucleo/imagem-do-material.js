// Qual desenho (js/desenhos-de-material.js) mostra um material: pelo insumo, depois por palavras do nome (e dos
// sinônimos), depois pela categoria. Serve para o material do catálogo (dados/materiais.json), o item da lista da obra
// (codigo = insumo, descricao), a linha do pedido e o produto da loja (nome, categoria, secao).
// Regra pura: não lê banco, rede nem tela. Roda também no Node.

import { normalizar } from './modelo.js';

const POR_INSUMO = Object.freeze({
  // básico
  areia: 'areia', brita: 'brita', cacamba: 'cacamba', cal: 'saco-branco', cimento: 'cimento', compactador: 'retro',
  'esteio-eucalipto': 'toras', 'grama-placa': 'grama', impermeabilizante: 'balde-produto', 'kit-limpeza': 'galao',
  lona: 'lona', 'manta-asfaltica': 'rolo-manta', 'mourao-curral': 'toras', 'mourao-eucalipto': 'toras',
  'mourao-reforcado': 'toras', 'muda-planta': 'grama', 'placa-cimenticia': 'placa', porteira: 'portao',
  'primer-asfaltico': 'balde-produto', 'regua-eucalipto': 'toras', retroescavadeira: 'retro', 'saco-entulho': 'cacamba',
  'tabua-cocho': 'tabua', 'terra-vegetal': 'terra',
  // estrutura
  aco: 'vergalhao', 'aco-estrutura': 'perfil-i', cantoneira: 'cantoneira', 'chapa-aco': 'chapa-metal',
  'chapa-xadrez': 'chapa-metal', concreto: 'betoneira', eletrodo: 'vergalhao', forma: 'compensado', 'laje-pre': 'laje',
  'perfil-aluminio-portao': 'portao', pontalete: 'toras', 'porta-enrolar': 'porta-enrolar',
  'portao-seccionado': 'porta-enrolar', tabua: 'tabua', 'tela-aco': 'tela-soldada', 'tubo-aco': 'tubo-quadrado',
  'tubo-galvanizado': 'tubo-metal', escoramento: 'tubo-metal', chumbador: 'parafuso',
  // alvenaria
  'argamassa-refrataria': 'saco', 'bloco-ceramico': 'bloco-ceramico', 'bloco-concreto': 'bloco-concreto',
  'tijolo-macico': 'tijolo', 'tijolo-refratario': 'tijolo',
  // hidráulica
  'adesivo-pvc': 'bisnaga', 'anel-vedacao': 'vaso', boia: 'caixa-dagua', 'caixa-dagua': 'caixa-dagua',
  'caixa-esgoto': 'caixa-inspecao', 'conexao-cobre': 'conexao', 'conexao-ppr': 'conexao', 'conexao-pvc': 'conexao',
  'dispositivos-retorno': 'ralo', 'filtro-bomba': 'bomba', pressurizador: 'bomba', registro: 'registro',
  'registro-gas': 'registro', 'sifao-engate': 'sifao', 'tubo-agua': 'tubo', 'tubo-cobre': 'tubo-metal',
  'tubo-esgoto': 'tubo-esgoto', 'tubo-ppr': 'tubo', 'veda-rosca': 'fita',
  // elétrica
  'automatizador-portao': 'portao', 'cabo-eletrico': 'fio', 'cabo-entrada': 'fio', 'cabo-pp': 'fio',
  'caixa-luz': 'caixa-luz', disjuntor: 'disjuntor', dps: 'disjuntor', dr: 'disjuntor', eletroduto: 'corrugado',
  'fita-isolante': 'fita-isolante', 'fita-led': 'lampada', 'kit-entrada-energia': 'quadro', luminaria: 'luminaria',
  'luminaria-jardim': 'lampada', 'perfil-led': 'lampada', 'quadro-luz': 'quadro', 'tomada-carro': 'tomada',
  'tomada-interruptor': 'tomada',
  // cobertura
  caibro: 'caibro', calha: 'calha', 'chapa-policarbonato': 'telha-ondulada', 'cumeeira-ceramica': 'telha-ceramica',
  'cumeeira-metalica': 'telha-ondulada', 'parafuso-telha': 'parafuso', 'parafuso-telheiro': 'parafuso',
  'perfil-policarbonato': 'cantoneira', ripa: 'caibro', rufo: 'calha', 'telha-ceramica': 'telha-ceramica',
  'telha-fibrocimento': 'telha-ondulada', 'telha-metalica': 'telha-ondulada', terca: 'caibro',
  // acabamento
  'argamassa-ac3': 'saco', 'argamassa-colante': 'saco', 'arremate-forro': 'forro', 'bloco-intertravado': 'paver',
  'borda-atermica': 'paver', 'box-vidro': 'vidro', 'cola-espelho': 'cartucho', contramarco: 'janela',
  'deck-regua': 'piso-madeira', envidracamento: 'vidro', espelho: 'vidro', 'espuma-expansiva': 'cartucho',
  'esquadria-aluminio': 'janela', 'esquadria-ferro': 'janela', 'esquadria-madeira': 'janela', 'esquadria-pvc': 'janela',
  'estrutura-forro': 'forro', 'forro-pvc': 'forro', granito: 'pedra-chapa', 'guarda-corpo': 'guarda-corpo',
  'guarda-corpo-inox': 'guarda-corpo', 'guia-concreto': 'paver', janela: 'janela', pastilha: 'azulejo',
  'perfil-fachada': 'vidro', 'perfil-guarda-corpo': 'guarda-corpo', 'piso-antiderrapante': 'piso',
  'piso-ceramico': 'piso', 'porta-madeira': 'porta', 'portao-garagem': 'portao', 'portao-metalico': 'portao',
  rejunte: 'saco-branco', 'rejunte-epoxi': 'balde-produto', 'revestimento-ceramico': 'azulejo',
  'serralheria-guarda-corpo-aluminio': 'guarda-corpo', silicone: 'cartucho', 'vidro-comum': 'vidro',
  'vidro-laminado': 'vidro', 'vidro-temperado': 'vidro',
  // ferragens
  'arame-farpado': 'arame', 'arame-liso': 'arame', catraca: 'arame', 'disco-corte': 'disco',
  'dobradica-portao': 'dobradica', fechadura: 'fechadura', 'fechadura-portao': 'fechadura',
  'ferragem-porteira': 'dobradica', 'ferragem-temperado': 'dobradica', 'grampo-cerca': 'prego',
  'kit-basculante': 'portao', 'kit-box': 'vidro', 'kit-porta-correr': 'porta', parafuso: 'parafuso',
  'parafuso-frances': 'parafuso', prego: 'prego', 'roldana-portao': 'portao', 'suporte-bancada': 'cantoneira',
  'tela-alambrado': 'tela-soldada', 'trilho-portao': 'portao',
  // louças e metais
  'aquecedor-gas': 'chuveiro', 'aquecedor-solar': 'chuveiro', chuveiro: 'chuveiro', 'coluna-ducha': 'chuveiro',
  'cuba-inox': 'pia', lavatorio: 'lavatorio', 'pia-cozinha': 'pia', tanque: 'tanque', torneira: 'torneira',
  'vaso-sanitario': 'vaso',
  // pintura
  'esmalte-sintetico': 'lata-tinta', lixa: 'lixa', 'massa-corrida': 'balde-massa', selador: 'lata-tinta',
  stain: 'lata-tinta', 'tinta-acrilica': 'lata-tinta', 'tinta-anticorrosiva': 'lata-tinta', 'verniz-madeira': 'lata-tinta',
});

// Insumos largos: o nome diz qual peça é (joelho, tê, estribo, bocal, interruptor).
const REFINO = Object.freeze({
  'conexao-pvc': [[/joelho|curva/, 'joelho'], [/\bte\b|juncao/, 'te']],
  'conexao-ppr': [[/joelho|curva/, 'joelho'], [/\bte\b|juncao/, 'te']],
  aco: [[/estribo/, 'estribo']],
  luminaria: [[/bocal/, 'lampada']],
  'tomada-interruptor': [[/interruptor/, 'interruptor']],
  eletroduto: [[/rigido/, 'tubo-esgoto']],
});

// Palavras do nome, da mais certeira para a mais larga (a primeira que casa vale).
const PALAVRAS = Object.freeze([
  // eletrodomésticos (a loja vende)
  [/fogao|cooktop/, 'fogao'], [/geladeira|refrigerador|freezer/, 'geladeira'], [/maquina de lavar|lavadora|tanquinho/, 'maquina-lavar'],
  // produto de balde e peças de metal que têm "tubo", "argamassa", "vidro" ou "drywall" no nome
  [/aditivo|impermeabilizante para|manta liquida|emulsao|primer/, 'balde-produto'],
  [/tubo de aco|metalon/, 'tubo-quadrado'], [/montante|guia de aco/, 'cantoneira'], 
  [/telha ceramica|cumeeira ceramica|telha colonial|telha romana/, 'telha-ceramica'], [/\btelha|cumeeira/, 'telha-ondulada'],
  [/churrasqueira/, 'tijolo'],
  // ferramentas e proteção
  [/carrinho de mao|jerica/, 'carrinho-mao'], [/\bpa\b|enxada|picareta|cavadeira|enxadao/, 'pa'],
  [/colher de pedreiro|desempenadeira/, 'colher'], [/mangueira de nivel|\bnivel\b|prumo|linha de pedreiro/, 'nivel'],
  [/^balde|balde de pedreiro|masseira|peneira/, 'balde'], [/martelo|marreta|talhadeira/, 'martelo'], [/\btrena\b/, 'trena'],
  [/capacete|luva|oculos|mascara|\bbota/, 'capacete'], [/caixa de ferramenta/, 'caixa-ferramentas'],
  [/\bdisco/, 'disco'], [/cadeado/, 'cadeado'], [/fechadura|trinco|ferrolho|puxador|macaneta/, 'fechadura'],
  [/dobradica|gonzo/, 'dobradica'], [/prego|grampo/, 'prego'],
  [/parafuso|bucha|porca|arruela|rebite|barra roscada|chumbador/, 'parafuso'],
  [/arame|corrente|cabo de aco|abracadeira|fita metalica/, 'arame'],
  // elétrica
  [/lampada|fita led|bocal|espeto/, 'lampada'], [/plafon|spot|refletor|luminaria/, 'luminaria'],
  [/interruptor|campainha|interfone|sensor de presenca|fotocelula|fotoeletrico/, 'interruptor'], [/tomada/, 'tomada'],
  [/disjuntor|\bdr\b|\bdps\b/, 'disjuntor'], [/quadro de distribuicao|quadro de luz|quadro eletrico/, 'quadro'],
  [/caixa de luz|caixa de passagem eletrica|caixinha|placa cega|caixa octogonal/, 'caixa-luz'],
  [/fita isolante|autofusao/, 'fita-isolante'], [/eletroduto/, 'corrugado'],
  [/\bfio\b|\bfios\b|\bcabo\b|\bcabos\b|conector de emenda/, 'fio'],
  // hidráulica
  [/joelho|curva de/, 'joelho'], [/\bte\b|juncao/, 'te'],
  [/caixa d.?agua|reservatorio|boia|caminhao.?pipa|agua em/, 'caixa-dagua'],
  [/\bluva\b|uniao|adaptador|reducao|\bcap\b|plugue|niple|conexao/, 'conexao'],
  [/registro|valvula de retencao|canopla|cavalete/, 'registro'],
  [/\bralo|caixa sifonada|grelha de ralo|valvula de escoamento/, 'ralo'],
  [/caixa de gordura|caixa de inspecao|fossa|manilha|anel de concreto|tampa de concreto/, 'caixa-inspecao'],
  [/sifao|engate|tubo de ligacao/, 'sifao'], [/bomba|pressurizador/, 'bomba'], [/mangueira/, 'mangueira'],
  [/corrugado|drenagem|dreno/, 'corrugado'],
  // louças e metais
  [/vaso sanitario|bacia sanitaria|assento sanitario|descarga/, 'vaso'], [/ducha|chuveir|aquecedor/, 'chuveiro'],
  [/torneira|misturador/, 'torneira'], [/tanque/, 'tanque'], [/\bpia\b|cuba inox|cuba de aco/, 'pia'],
  [/lavatorio|cuba/, 'lavatorio'], [/papeleira|saboneteira|porta.?toalha|acessorios para banheiro|toalheiro/, 'papeleira'],
  [/esgoto|agua de chuva|pluvial/, 'tubo-esgoto'], [/\btubo|\bcano|\bpex\b|cpvc|\bppr\b/, 'tubo'],
  [/veda.?rosca|fita crepe|fita de papel/, 'fita'], [/adesivo|cola para pvc/, 'bisnaga'],
  [/silicone|selante|espuma expansiva|cola para espelho/, 'cartucho'],
  // pintura
  [/\brolo de (la|espuma)|bandeja de pintura/, 'rolo'], [/trincha|pincel|broxa/, 'pincel'], [/\blixa/, 'lixa'],
  [/massa corrida|massa acrilica|textura|massa para juntas/, 'balde-massa'],
  [/aguarras|thinner|acido|solvente|desmoldante|limpeza/, 'galao'],
  [/tinta|esmalte|verniz|selador|fundo |stain|zarcao|corante|hidrofugante/, 'lata-tinta'],
  // acabamento
  [/vinilico|laminado|deck|assoalho|\btaco/, 'piso-madeira'], [/azulejo|revestimento|pastilha/, 'azulejo'],
  [/granito|marmore|soleira|peitoril|sao tome|miracema|ardosia|quartzo/, 'pedra-chapa'],
  [/pedra portuguesa|paver|intertravado|meio.?fio/, 'paver'],
  [/porcelanato|piso|ladrilho|rodape|cruzeta|nivelador/, 'piso'], [/forro|lambri|sanca|moldura de gesso/, 'forro'],
  [/janela|vitro|esquadria|basculante|veneziana/, 'janela'], [/porta de aco|porta de enrolar|seccionado/, 'porta-enrolar'],
  [/\bporta\b|batente|guarnicao/, 'porta'], [/portao|porteira|grade|roldana|trilho/, 'portao'],
  [/guarda.?corpo|corrimao/, 'guarda-corpo'], [/vidro|espelho|\bbox\b/, 'vidro'],
  // alvenaria e estrutura
  [/drywall|chapa de gesso/, 'drywall'], [/cantoneira|barra chata|mao.?francesa/, 'cantoneira'],
  [/cobogo|elemento vazado/, 'cobogo'], [/mourao|esteio|eucalipto|pontalete/, 'toras'],
  [/bloco de concreto|canaleta de concreto|meio bloco|concreto celular|\bverga\b/, 'bloco-concreto'],
  [/bloco ceramico|canaleta ceramica/, 'bloco-ceramico'], [/tijolo/, 'tijolo'],
  [/estribo/, 'estribo'], [/armadura|trelica/, 'armadura'], [/vergalhao|\bca.?50\b|\bca.?60\b|ferro de|\bferro\b/, 'vergalhao'],
  [/vigota|\blaje|lajota|tavela|\beps\b/, 'laje'], [/compensado|madeirite/, 'compensado'],
  [/sarrafo|tabua/, 'tabua'], [/caibro|\bripa|terca|viga de madeira|ripao/, 'caibro'], [/escora/, 'tubo-metal'],
  [/perfil i\b|perfil u\b|viga de aco/, 'perfil-i'],
  [/chapa de aco|chapa xadrez/, 'chapa-metal'], [/espacador/, 'armadura'],
  [/tela/, 'tela-soldada'],
  // cobertura
  [/policarbonato/, 'telha-ondulada'], [/calha|rufo/, 'calha'],
  [/manta/, 'rolo-manta'],
  // básico
  [/placa cimenticia/, 'placa'], [/cimento/, 'cimento'], [/argamassa|concreto seco|graute|rejunte/, 'saco'],
  [/\bcal\b|gesso/, 'saco-branco'], [/areia/, 'areia'],
  [/brita|pedrisco|pedra de mao|rachao|po de pedra|bica corrida|cascalho/, 'brita'],
  [/terra|saibro|aterro/, 'terra'], [/cacamba|entulho/, 'cacamba'], [/betoneira|concreto/, 'betoneira'],
  [/retroescavadeira|compactador|escavadeira/, 'retro'], [/andaime/, 'andaime'], [/lona|geotextil/, 'lona'],
  [/impermeabilizante/, 'balde-produto'], [/grama|muda/, 'grama'],
  [/pedreiro|servente|carpinteiro|armador|serralheiro|eletricista|encanador|azulejista|pintor|ajudante|jardineiro|vidraceiro|cerqueiro|mao de obra/, 'trabalhador'],
]);

// Categoria do catálogo, da loja (categoria e secao) e do item da obra.
const POR_CATEGORIA = Object.freeze({
  basico: 'carrinho-mao', estrutura: 'vergalhao', alvenaria: 'parede', hidraulica: 'tubo', eletrica: 'plugue',
  cobertura: 'telhado', acabamento: 'piso', pintura: 'lata-tinta', ferragens: 'caixa-ferramentas',
  'loucas-e-metais': 'torneira',
  eletrico: 'plugue', hidraulico: 'tubo', ferramenta: 'caixa-ferramentas', ferramentas: 'caixa-ferramentas',
  eletrodomestico: 'plugue', pisos: 'piso', tintas: 'lata-tinta', metais: 'torneira', telhado: 'telhado',
  'mao-de-obra': 'trabalhador', material: 'caixa',
});

/** O desenho de quem não tem nenhuma pista. */
export const DESENHO_PADRAO = 'caixa';

function porPalavra(texto, regras) {
  if (!texto) return null;
  for (const [regra, id] of regras) if (regra.test(texto)) return id;
  return null;
}

/**
 * O desenho do material e de onde ele veio.
 * @param {object|string} material material do catálogo, item da obra, linha do pedido, produto da loja ou só o nome
 * @returns {{id: string, por: 'insumo'|'nome'|'sinonimo'|'categoria'|'padrao'}}
 */
export function origemDaImagem(material) {
  const m = typeof material === 'string' ? { nome: material } : (material || {});
  const insumo = typeof m.insumo === 'string' ? m.insumo : (typeof m.codigo === 'string' ? m.codigo : '');
  const nome = normalizar(m.nome ?? m.descricao ?? m.titulo ?? '');
  if (insumo.startsWith('mo-')) return { id: 'trabalhador', por: 'insumo' };
  if (Object.hasOwn(POR_INSUMO, insumo)) {
    const refinado = Object.hasOwn(REFINO, insumo) ? porPalavra(nome, REFINO[insumo]) : null;
    return { id: refinado || POR_INSUMO[insumo], por: 'insumo' };
  }
  const doNome = porPalavra(nome, PALAVRAS);
  if (doNome) return { id: doNome, por: 'nome' };
  const outros = [...(Array.isArray(m.sinonimos) ? m.sinonimos : []), ...(Array.isArray(m.regionais) ? m.regionais : [])];
  for (const s of outros) {
    const doSinonimo = porPalavra(normalizar(s), PALAVRAS);
    if (doSinonimo) return { id: doSinonimo, por: 'sinonimo' };
  }
  for (const c of [m.categoria, m.secao]) if (typeof c === 'string' && Object.hasOwn(POR_CATEGORIA, c)) return { id: POR_CATEGORIA[c], por: 'categoria' };
  return { id: DESENHO_PADRAO, por: 'padrao' };
}

/** O nome do desenho (js/desenhos-de-material.js) que mostra o material. */
export function imagemDoMaterial(material) {
  return origemDaImagem(material).id;
}

/** Para o teste: os desenhos que o mapa usa. */
export const DESENHOS_USADOS = Object.freeze([...new Set([
  ...Object.values(POR_INSUMO), ...Object.values(REFINO).flat().map(([, id]) => id), ...PALAVRAS.map(([, id]) => id),
  ...Object.values(POR_CATEGORIA), DESENHO_PADRAO, 'trabalhador',
])]);
