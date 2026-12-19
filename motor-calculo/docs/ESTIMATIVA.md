# Estimativa de custo: 14 opções + serviço avulso (para o Luiz)

O estimador fica em `src/estimar.js`. Ele não lê arquivos: recebe os JSON de `dados/` e devolve o preço. Valores sempre em **centavos** (inteiro).

**Estado em 19/12/2026:** o motor foi conferido e corrigido (lista em `docs/CORRECOES-2026-12-19.md`). Ele **ainda não está ligado ao app**: nenhuma tela do site chama o motor. A tela das 14 abas é trabalho a fazer; este documento diz como.

## 1. Ligar

```js
// Node (pronto, é o que os testes usam)
import { estimador } from './motor-calculo/src/estimar-node.js';
```

No navegador, `src/estimar.js` funciona como está (não usa nada do Node). Carregue os mesmos 6 arquivos e chame `criarEstimador`:

```js
import { criarEstimador } from './motor-calculo/src/estimar.js';

// caminho relativo ao arquivo que importa: funciona em qualquer pasta do site (ex.: /Guia-villa-rica/)
const pasta = new URL('./motor-calculo/dados/', import.meta.url);
const ler = (n) => fetch(new URL(n, pasta)).then((r) => r.json());

const estimador = criarEstimador({
  opcoes: await ler('opcoes.json'),
  avulsos: await ler('servicos-avulsos.json'),
  sinapi: await ler('sinapi-2026-11.json'),
  casa: await ler('casa-referencia.json'),
  obras: await ler('obras-reais-casas.json'),
  reais: await ler('precos-reais.json'), // preço medido em licitações (poço, caixa d'água, solar, aterro)
  // cobertura: calcularCobertura,       // só o Galpão usa; ver o aviso abaixo
});
```

**Aviso sobre o Galpão no navegador.** O Galpão precisa do motor de cobertura (`calcularCobertura`, de `src/motor.js`). Esse arquivo importa `src/secoes.js`, que hoje lê os dados com `node:fs`: **no navegador o `import` de `src/motor.js` falha**. Antes de ligar o Galpão, troque as duas linhas de leitura em `src/secoes.js` por `import ... with { type: 'json' }` ou por `fetch` (`docs/INTEGRACAO.md`, "Cuidados"). Sem `cobertura`, as outras 13 abas e o serviço avulso funcionam; o Galpão responde com o erro "galpão precisa do motor de cobertura". Ainda não existe no pacote um arquivo de ligação pronto e testado para navegador (está na lista do que falta, em `docs/CORRECOES-2026-12-19.md`).

## 2. Funções

| Função | O que devolve |
|---|---|
| `ufs`, `mes` | os 27 estados aceitos e o mês da tabela de preços (`2026-11`) |
| `listarOpcoes()` | as 14 opções: `id`, `titulo`, `absorve` (palavras que caem nela, para a busca) |
| `formulario(opcao, respostas)` | `entradas` (medidas) e `perguntas` com as opções. As perguntas obrigatórias vêm primeiro, com `obrigatoria: true`. Pergunta ou medida que depende de outra resposta só aparece quando vale |
| `estimar({ opcao, uf, entradas, respostas })` | a estimativa completa (abaixo) |
| `maisPedidos()` | os grupos do serviço avulso com até 6 serviços mais pedidos cada |
| `buscarServicos(texto)` | `servicos` que batem com o texto (acha plural e frase com palavra a mais; "trocar", "instalar", "colocar" e outras palavras de ação não contam quando o texto diz a coisa, ex.: "trocar torneira" acha a torneira; vem primeiro o serviço que tem a palavra como nome) e `semReferencia` (ex.: "box", "portão": sem preço oficial, pede 3 orçamentos) |
| `estimarAvulso({ servico, uf, q, opcao })` | preço de um serviço avulso (`q` = quantidade; multiplica o kit inteiro) |

Ids das opções: `casa`, `ampliacao`, `reforma`, `telhado`, `galpao`, `muro`, `piscina`, `calcada`, `fossa`, `terraplenagem`, `pintura`, `poco`, `caixa-dagua`, `energia-solar`.

**Perguntas obrigatórias.** São as que mudam a obra inteira: o tipo e o uso (reforma e ampliação), o tipo (muro), como fica o terreno (terraplenagem), onde pintar (pintura), placas ou aquecedor (energia solar) e de quantos litros (caixa d'água). Sem elas o motor ainda devolve um valor do meio, mas ele é de uma resposta suposta e sai marcado (`referencia.provavelSuposto`). A faixa mostrada também vale só para essa resposta suposta; o que as outras respostas dariam vem em `referencia.seMudar`. A tela deve pedir essas respostas antes de mostrar o valor do meio.

**Medidas.** Aceita número ou texto no jeito brasileiro: `"70,5"` é setenta e meio; `"3.000"` e `"1.234"` são três mil e mil duzentos e trinta e quatro (ponto de milhar); `"1.234,5"` também vale. Ponto com uma, duas ou quatro casas (`"70.5"`) continua sendo decimal. É a mesma leitura do leitor de planilhas (`ingestao/planilha.py`); um teste compara os dois com a lista `teste/numeros-br.json`. Recusa texto que não é número, lista, hexadecimal e `"1e2"`. Medida ou pergunta que a opção não tem dá erro. Número de andares e de pessoas só inteiro; serviço avulso contado por unidade também. Medida que a resposta esconde (ex.: "consumo de luz" quando a pessoa escolhe aquecedor) não aparece e não trava a conta.

**Erros.** Estado errado, medida fora do limite, resposta que não existe ou opção que não cabe na medida saem como `Error` com texto em português, pronto para mostrar. Exemplos: reforma completa pede casa de 30 m² ou mais (a opção traz `areaMin` no `formulario`); caixa d'água acima de 50 mil litros responde "Só fazemos a conta para caixa de 5 mil a 50 mil litros. Acima de 50 mil litros: procure um engenheiro."; tamanho que não está na lista (12 mil, 4 mil) ou texto que não é número responde "A conta da caixa d'água metálica aceita estes tamanhos: 5 mil, 10 mil, 15 mil, 20 mil, 30 mil ou 50 mil litros. Escolha o mais perto do que você precisa."

## 3. O que `estimar` devolve

Exemplo inteiro (as 178 linhas de serviço) em `exemplos/estimativa-casa-go-55m2.json`: casa de 55 m² em GO, só com a área. O formulário da casa está em `exemplos/formulario-casa.json` e um serviço avulso em `exemplos/avulso-tomada-go.json`. Os três arquivos são a saída do motor de hoje (um teste compara).

| Campo | O que é e como mostrar |
|---|---|
| `opcao`, `titulo`, `uf`, `mes` | o que foi pedido e o mês da tabela de preços |
| `referencia.{min,provavel,max}` | **Valor de referência**, com a faixa. Na maioria das abas é o preço pela tabela da Caixa (SINAPI) do estado, com BDI de construtora. **No poço, na caixa d'água e na energia solar com placas não é SINAPI nem muda por estado**: é preço medido em licitações do país inteiro (ver `composicao.precoMedido`). No aquecedor solar o equipamento é SINAPI e a instalação é preço medido. Na energia solar, enquanto a pessoa não responder "placas ou aquecedor", a faixa mostrada supõe placas; o aquecedor (que muda por estado) aparece só em `referencia.seMudar`. O mínimo é sempre maior que zero. Não é teto: é preço de obra pública |
| `referencia.provavelSuposto` | `true` quando falta pergunta obrigatória: o valor do meio é de uma opção suposta. Mostrar só a faixa, ou o valor apagado com o aviso junto |
| `referencia.seMudar.{min,max,perguntas,texto}` | só aparece quando falta pergunta obrigatória e outra resposta levaria o valor para fora da faixa mostrada. `min` e `max` cobrem todas as respostas ainda possíveis; `perguntas` diz quais respostas a conta supôs; `texto` é a frase pronta ("A faixa mostrada vale para: ... Se a sua resposta for outra, o valor pode ir de R$ ... a R$ ..."). A frase também vem em `avisos` e em `referencia.avisos` |
| `referencia.avisos` | avisos que andam colados no valor (pergunta obrigatória que falta, a frase de `seMudar`, escolha sem obra real conferida, parte da conta tirada de poucas licitações) |
| `porM2` | R$/m², nas opções que têm a medida `area`: casa, ampliação, reforma, telhado, calçada, terraplenagem e pintura |
| `mercado.{min,provavel,max,n,texto}` | **Faixa de mercado**: o valor do meio vezes o que as licitações fecharam (menor, mediana e maior de preço fechado ÷ valor estimado), com `n` licitações. Vem em número nas 14 opções. `texto` é a frase pronta |
| `mercado.poucasLicitacoes` | `true` quando há menos de 5 licitações (hoje: telhado 4, poço 4, fossa 3, pintura 3, piscina 2). O texto diz isso; mostrar o texto junto do número |
| `composicao.{direto,administracaoLocal,bdiPct}` | custo direto, administração local (só a casa) e o BDI usado, em % |
| `composicao.precoMedido` | `true` quando a conta inteira é preço medido em licitações (poço, caixa d'água, energia solar com placas). Aí `direto` e `bdiPct` vêm `null`: não mostrar "custo direto" nem "BDI"; mostrar `composicao.explica`. Na energia solar sem a resposta "placas ou aquecedor" o campo já vem `true` (a conta supõe placas) junto com `referencia.provavelSuposto`: pedir a resposta antes de escrever "igual no país inteiro" |
| `composicao.explica` | texto para a tela quando a conta usa preço medido (inteira ou em parte, como na terraplenagem e no aquecedor solar) |
| `precisao.pct` | **Termômetro**, de 25 a 100. É o **menor** de três números (ver `precisao.partes`): perguntas respondidas, largura real da faixa e teto de poucas obras |
| `precisao.nivel`, `precisao.rotulo` | `baixa` / `media` / `alta` e o texto. **Saem só do número do termômetro**, pela mesma regra: "Estimativa inicial" (abaixo de 60), "Estimativa boa" (60 a 89), "Estimativa afinada" (90 ou mais). Com tudo respondido e o número ainda abaixo de 60, o texto é "Tudo respondido, mas a faixa ainda é larga" |
| `precisao.partes.{perguntas,faixa,poucasObras}` | os três números de que o termômetro é o menor: quanto as perguntas já fecharam (100 com tudo respondido); o teto que a largura da faixa dá (100 quando o máximo é até 1,56 vez o mínimo; 59 quando chega a 2,5 vezes; menos que isso além); e o teto de poucas obras (89 quando parte da conta vem de menos de 5 licitações; senão 100) |
| `precisao.faixaLarga`, `precisao.explicaFaixa` | só aparecem quando é a largura da faixa (e não as perguntas) que segura o termômetro: `true` e a frase pronta para mostrar junto dele |
| `precisao.poucasObras`, `precisao.explicaPoucasObras` | `poucasObras: true` quando algum cenário ainda possível usa fator ou preço tirado de menos de 5 licitações (ex.: fossa de alvenaria, 3 licitações; terraplenagem de lote pequeno, 4). O termômetro não passa de 89 e o rótulo nunca diz "afinada". `explicaPoucasObras` vem quando é isso que segura o termômetro. Cada parte gera também um aviso: "... foi tirado de N licitações, poucas: confira com quem vai fazer." |
| `precisao.faixaPct` | quanto a faixa vai para baixo e para cima do valor do meio, em % |
| `precisao.proxima` | a próxima pergunta a fazer (obrigatória primeiro; depois a que mais mexe no preço). `null` quando não falta nenhuma |
| `precisao.obrigatorias` | as perguntas obrigatórias que ainda faltam |
| `precisao.faltam` | perguntas sem resposta, com `supostoComo` (o que a conta supôs), `impacto` (centavos) e `obrigatoria` |
| `precisao.entradasPresumidas` | medidas opcionais que a pessoa não informou e a conta supôs (cada uma gera um aviso "Usamos ... = ...") |
| `etapas` | quanto vai em cada etapa (telhado, fundação, ...), já com BDI, e o % |
| `linhas` | cada serviço: `cod` (código SINAPI, ou `R:...` para preço medido), `desc`, `un`, `etapa`, `qtd`, `unitario`, `valor`, `fonte` e, às vezes, `nota` |
| `avisos` | mostrar todos |
| `revisarEngenheiro` | partes da conta que ainda são regra de geometria ou de cautela (não medida). Mostrar o selo "conta a conferir" |
| `fontes` | rodapé com link. Só lista o que a conta usou: SINAPI e BDI não aparecem quando nenhuma linha é do SINAPI |

`estimarAvulso` devolve `servico`, `titulo`, `uf`, `mes`, `q`, `referencia` (com `medida: false` e o aviso "Regra de cautela, não medida"), `mercado` (só `texto`: não há licitação de um serviço só), `linhas` (com `fonte`), `avisos`, `revisarEngenheiro` e `fontes`.

### Como a faixa e o termômetro andam

Regras de hoje (2ª correção de 19/12/2026). Os limites estão em `dados/opcoes.json`, campo `termometro`.

- **Faixa:** é o menor e o maior valor entre os cenários que as perguntas ainda abertas deixam acontecer, cada um com a sua margem. O mínimo é sempre maior que zero.
- **Pergunta obrigatória aberta:** a faixa mostrada vale para a resposta que a conta supõe (a mais comum; ex.: "casa", e não "prédio coletivo"). Ela não junta mais, por exemplo, banheiro de casa com banheiro de escola. O que as outras respostas dariam fica em `referencia.seMudar`, com a frase pronta. Exemplo: reforma de banheiro de 4 m² sem dizer o uso saía com máximo +1.203%; agora a faixa é a da casa (-25% / +89%, que ainda cobre o padrão e o encanamento) e `seMudar` diz até onde vai se for prédio coletivo.
- **O conjunto todo só fecha:** contando todos os cenários (a faixa mostrada ou, quando existe, `seMudar`), cada resposta só tira cenários: o mínimo nunca desce e o máximo nunca sobe. A faixa mostrada pode mudar de lugar quando a pessoa dá uma resposta diferente da suposta numa pergunta obrigatória; por isso a tela deve pedir essas perguntas primeiro.
- **Margens não se somam.** Cada cenário tem uma margem só: a medida nas obras reais da aba. Quando a resposta usa um bloco com margem própria (prédio coletivo), vale a **maior** entre a margem da aba e a do bloco, nunca as duas somadas. A margem da casa já inclui a diferença de BDI entre as obras (foi medida contra o valor que a tela mostra), então não entra outra folga de BDI.
- **Poucas obras (menos de 5):** a margem é a mesma conta de sempre, da mediana até a obra mais barata e a mais cara (cobre todas as obras vistas, mínimo de 15%). O que muda é o aviso na tela ("tirado de N licitações, poucas: confira com quem vai fazer") e o teto de 89 no termômetro. Antes a margem virava a distância inteira entre a menor e a maior obra para os dois lados, e o máximo explodia (cozinha de prédio coletivo: +293%; agora +65%).
- **Termômetro:** é o menor de três números. (a) Perguntas: só com as medidas marca 25; as respostas enchem os outros 75, na proporção de quanto da largura da faixa das perguntas já fechou; com pergunta obrigatória aberta não passa de 59. (b) Largura da faixa: se o máximo é até 1,56 vez o mínimo, não segura nada; daí até 2,5 vezes o teto desce de 100 a 59; além disso continua descendo até 25. (c) Poucas obras: teto de 89. Nunca anda para trás. **100% só com tudo respondido, faixa fina e 5 obras ou mais por trás.**
- **Rótulo:** sai só do número do termômetro (abaixo de 60 "Estimativa inicial"; 60 a 89 "Estimativa boa"; 90 ou mais "Estimativa afinada"). Não existe mais número alto com rótulo de faixa larga. Com tudo respondido e número abaixo de 60 o texto é "Tudo respondido, mas a faixa ainda é larga" (hoje: pintura, poço, caixa d'água e cozinha de prédio coletivo). Os limites são regra de apresentação, provisórios (pendência 37 do relatório do engenheiro).
- **Medida que a tela esconde:** quando uma resposta desliga um campo (ex.: "aquecedor" desliga o consumo de energia; pintura "só por dentro" desliga os pavimentos), o valor mandado nesse campo não entra em nada: a saída é igual à de quem não mandou.
- Pergunta sem resposta entra pelo padrão ou pela opção do meio (`supostoComo`).
- Exemplo real (casa de 55 m² em GO; valor do meio R$ 156.581,11 em todas as linhas):

| Respostas | Termômetro | Faixa |
|---|---|---|
| só a área | 25% | -19% / +76% |
| + forro (PVC) | 38% | -17% / +70% |
| + telhado (cerâmica) | 54% | -11% / +68% |
| + térrea | 63% | -11% / +58% |
| + padrão popular | 80% | -11% / +25% |
| + rede de esgoto | 91% | -11% / +19% |
| + 1 banheiro | 100% | -11% / +14% |

A primeira faixa é larga de propósito: sem resposta, a casa pode ser sobrado de padrão alto. Ela fecha a cada resposta.

A margem que sobra no fim (-11% / +14%) é medida: 9 licitações reais de casas, todas levadas ao mesmo mês pelo IBGE, ficaram entre 0,886 e 1,144 vez **o valor que a tela mostra** (`dados/obras-reais-casas.json`, campo `conferencia`: mediana 0,953, 7,1% abaixo e 20,1% acima da mediana; campo `razaoTela` de cada obra). A comparação usa o mesmo BDI da tela dos dois lados, e um teste confere que nenhuma das 9 fica fora da faixa. As 3 que não entram têm o motivo escrito (uma é de outro projeto, duas não têm valor estimado publicado). O motor traz essa margem para a conta dele. O mesmo vale no telhado, no muro e na calçada. Fora de 48 a 60 m² a margem da casa cresce aos poucos e um aviso diz que não há obra real medida daquele tamanho.

**Galpão e terraplenagem sem degrau.** Galpão com mais de 40 m de largura ganha uma fila de pilares no meio e a estrutura fica mais leve; para o preço não cair quando a largura sobe, o aço e a sapata não ficam abaixo dos do galpão de 40 m (`dados/opcoes.json`, galpão, `semDegrau`; regra de cautela). Na terraplenagem, acima de 3.000 m² cada linha fica no valor que teria no lote de 3.000 m² até a conta sem ajuste alcançar esse valor.

## 4. Proposta de tela (sugestão; a tela é sua)

1. **O que você vai fazer?** 14 cartões grandes (Casa nova, Ampliação, Reforma, Telhado, Galpão, Muro e cerca, Piscina, Calçada e piso, Fossa e esgoto, Terraplenagem, Pintura, Poço artesiano, Caixa d'água metálica, Energia solar) + um 15º: **Serviço avulso**.
2. **Medidas**: os campos de `entradas`. Estado vem do perfil.
3. **Perguntas obrigatórias** (`obrigatoria: true` no `formulario`): pedir antes do resultado. Se a pessoa ainda não respondeu (`referencia.provavelSuposto`), mostrar só a faixa, ou o valor do meio apagado com o texto de `referencia.avisos`.
4. **Resultado na hora**:
   - número grande: `referencia.provavel`;
   - embaixo: "de R$ X a R$ Y";
   - **termômetro** (barra de 0 a 100 com o `rotulo`);
   - botão **"Afinar a conta"** que faz `precisao.proxima` (uma pergunta por vez, opções em botões grandes, com "Não sei" que pula).
5. A cada resposta, chamar `estimar` de novo e animar o termômetro e a faixa.
6. Abaixo, duas caixas lado a lado:
   - **Valor de referência.** Rótulo "Referência oficial (Caixa/SINAPI do estado, mês)" nas abas que usam o SINAPI. Quando `composicao.precoMedido` for `true` (poço, caixa d'água, energia solar com placas), o rótulo é outro: **"Preço medido em licitações (igual no país inteiro)"**, sem "custo direto" e sem "BDI". **Na energia solar esse rótulo só vale depois de a pessoa escolher placas.** Enquanto a pergunta "placas ou aquecedor" estiver aberta (`referencia.provavelSuposto` = `true`), a conta só supõe placas; o aquecedor, que muda por estado, está em `referencia.seMudar`: pedir a resposta primeiro.
   - **Faixa de mercado** (o que as construtoras fecharam em licitação): `mercado`, nas 14 abas. Com `mercado.poucasLicitacoes`, mostrar o texto junto do número. Se `mercado` vier só com `texto` (serviço avulso), mostrar só o texto.
7. "Ver de onde vem" abre `etapas` (barras) e `linhas`.
8. Rodapé: `fontes` e `avisos`.

**Serviço avulso**: grupos (Eletricista, Encanador, Vidraceiro, Janela, Porta, Escada, Guarda-corpo e corrimão) com os serviços de `maisPedidos()` em botões + caixa de busca (`buscarServicos`). Escolheu, pergunta a quantidade (`pergunta`, `un`) e mostra `estimarAvulso`. Se a busca cair em `semReferencia`, mostrar o texto "Não tem preço oficial para este serviço. Peça pelo menos 3 orçamentos."

## 5. De onde vem cada número

| Arquivo | O que tem | Fonte |
|---|---|---|
| `dados/sinapi-2026-11.json` | 286 composições usadas, preço nos 27 estados. Os 7.722 preços foram comparados um a um com a planilha oficial e nenhum difere (campo `conferido`) | SINAPI, Caixa, 11/2026, sem desoneração |
| `dados/casa-referencia.json` | 178 serviços com quantidade por m², por casa ou por banheiro | planilha da licitação de 20 casas de Monte Alegre de Minas (MG), PNCP |
| `dados/obras-reais-casas.json` | 12 licitações de casas, BDI de 11, preço fechado de 7, conferência do motor em 9 | PNCP (API de consulta e planilhas dos editais) |
| `dados/opcoes.json` | as 14 opções: perguntas, opções e o que cada resposta troca na lista; `mercados` (faixa de mercado de cada opção, com a fonte, a regra e cada licitação usada) | códigos SINAPI; regras de geometria marcadas `revisarEngenheiro`; margens não medidas marcadas "regra de cautela" |
| `dados/precos-reais.json` | preço medido em licitações para o que o SINAPI não tem (poço, caixa d'água metálica e a base dela, solar, aterro, frete da máquina). Código `R:<id>` nas linhas; valor nacional com BDI | PNCP (`n`, `como` e os casos em cada item) |
| `dados/servicos-avulsos.json` | kits do serviço avulso | códigos SINAPI; metros de fio e cano por ponto medidos na casa de referência; a margem (-10% / +35%) é regra de cautela, não medida |

O catálogo de todos os arquivos, com contagem de obras, está em `dados/CATALOGO.md`.

## 6. Atualizar quando sair SINAPI novo

1. Baixar a planilha `SINAPI_Referência_AAAA_MM.xlsx` da Caixa e gerar o índice completo: `python3 -I ingestao/sinapi_indice.py <SINAPI_Referência_AAAA_MM.xlsx> <sinapi.json>`. O índice (cerca de 25 MB) não fica no repositório.
2. `python3 -I ferramentas/montar_sinapi_subset.py <sinapi.json> dados [<SINAPI_Referência_AAAA_MM.xlsx>]` → grava `dados/sinapi-AAAA-MM.json` e o fator de estado. Com a planilha oficial no terceiro lugar, compara preço por preço e grava o campo `conferido`.
3. Trocar o nome do arquivo em `src/estimar-node.js` (e no `fetch` do app).
4. `npm run engenheiro -- --aplicar` → confere as quantidades das receitas contra as obras reais (`docs/ENGENHEIRO-AUTOMATICO.md`), refaz a margem medida da casa (`ferramentas/conferir-casas.mjs`) e mede de novo os fatores de reforma, ampliação e galpão (`ferramentas/medir-fatores.mjs`).
5. `node ferramentas/gerar-exemplos.mjs` → regrava os arquivos de `exemplos/`.
6. `npm test`.

Para trocar a casa de referência: `python3 -I ferramentas/montar_casa_referencia.py <sinapi.json> <planilha.txt> dados/casa-referencia.json`. Para refazer as obras de casa: `python3 -I ferramentas/montar_obras_casas.py <pasta-de-leitura> dados/obras-reais-casas.json [<pasta-da-esteira> dados/esteira-casa.json]` e depois os passos 4 a 6. A esteira (`docs/ESTEIRA.md`) precisa da variável `SINAPI_IDX` apontando para o índice do passo 1; sem ela, para com uma mensagem dizendo o que fazer.

**O que não dá para refazer só com o pacote.** Só a casa tem o caminho inteiro no pacote (esteira → `esteira-casa.json` → `obras-reais-casas.json`). Os outros arquivos `obras-reais-*.json` e o `precos-reais.json` foram montados a partir das planilhas baixadas do PNCP e lidas pela esteira, mas os scripts que juntaram cada um não estão no pacote. Cada obra tem o link do PNCP, o arquivo lido e a conta escrita, então dá para conferir obra por obra; não dá para regerar o arquivo com um comando.
