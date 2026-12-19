# Correções do motor de cálculo — 19/12/2026

## Resumo para o dono

- A conferência achou **96 pontos**. Todos foram tratados: **58 corrigidos**, **37 corrigidos com uma pendência** (a conta ficou do lado seguro e falta uma decisão de engenheiro, um dado novo ou um teste com internet) e **1 só documentado** (não dava para provar sem consultar o PNCP, então nenhum número mudou).
- O erro grave foi corrigido: o valor mínimo da faixa não sai mais negativo. O termômetro não engana mais: não anda para trás e só marca 100% com tudo respondido, faixa fina e 5 obras ou mais por trás (2ª correção).
- As 14 abas trazem os dois valores: o de referência e a faixa de mercado medida em licitações reais. Onde há poucas licitações, o texto diz.
- Nenhum número veio de memória. O que não foi medido está escrito como "regra de cautela, não medida". Nenhuma obra foi apagada; a que sai da conta tem o motivo escrito.
- `npm test` passa inteiro: **151 testes em Node e 79 em Python** (eram 138 e 75 ao fim da 1ª correção; a 2ª correção, abaixo, trouxe os outros).
- O motor **ainda não está ligado ao app**. A tela das 14 abas é trabalho a fazer (`docs/ESTIMATIVA.md`).
- O que depende de engenheiro está em `docs/RELATORIO-ENGENHEIRO.md`, seção "Pendências para o engenheiro (dezembro/2026)".

## O que ainda falta fazer (não depende de engenheiro)

São passos que ficaram entre um grupo de correção e outro. Nenhum quebra os testes.

1. ~~Gerar de novo `dados/esteira-casa.json`~~ **Feito.** O arquivo foi gerado de novo com a esteira corrigida (releitura das 12 licitações) e `node ferramentas/conferir-casas.mjs --gravar` foi rodado. Os números do resumo não mudaram (mediana R$ 2.957,08 por m²; Q1 2.768,09; Q3 2.999,96; 176 serviços); mudou o registro das obras (ex.: Corumbiara não tem mais R$ 8,70/m² gravado; Guiratinga passou de 3.948,53 para 3.954,28 por m² e continua fora).
2. ~~Regravar as razões de `dados/obras-reais-ampliacao.json` com a receita de hoje.~~ **Feito** (2ª correção): `ferramentas/medir-fatores.mjs` roda o motor de hoje em cada obra e regrava as razões, a conferência e o fator de `dados/opcoes.json` (cômodo 0,73; banheiro 1,62; coberta 0,74, já com a casa de referência acertada pelo engenheiro automático). O mesmo para a reforma.
3. ~~Medir de novo os fatores do galpão com o pilar corrigido.~~ **Feito** (2ª correção): estrutura 1,57 (era 1,58), fundação 4,68 (igual); margem do galpão -24% / +58% (era -22% / +60%). Mesma ferramenta.
4. ~~Pôr em dia o resumo de preço fechado ÷ estimado dentro de `obras-reais-pintura.json`, `-terraplenagem.json` e `-reservatorio.json`, e gravar o preço do aterro por m³ em cada obra de terraplenagem.~~ **Feito** (2ª rodada): os três resumos saem das obras do próprio arquivo e batem com `dados/opcoes.json`; o aterro por m³ está no campo `aterroPorM3` de cada obra. Testes novos em `teste/dados.test.js`.
5. **Arquivo de ligação para navegador** (o Galpão depende de `src/secoes.js`, que lê dados do jeito do Node).
6. **Ferramenta Nível do terreno, no app:** oferecer as duas formas de terreno (degrau e rampa), como o motor.
7. **Ler as obras baixadas e ainda não lidas** (18 de piscina, 10 de fossa).
8. **Guardar no pacote os programas que montam os outros arquivos de obras reais** (`dados/obras-reais-*.json`, fora o das casas) **e o `dados/precos-reais.json`**. Hoje só a casa tem o caminho inteiro no pacote; os outros arquivos não dá para gerar de novo só com o que está aqui (ver `dados/CATALOGO.md`, "Como atualizar", e `docs/ESTIMATIVA.md`, seção 6).
9. ~~Leitor da esteira e "1.234.567".~~ **Feito** (2ª correção): `numero()` de `ingestao/planilha.py` testa primeiro o padrão de milhar com vários grupos; um teste compara esse leitor, o leitor antigo e o leitor de número do motor com a mesma lista (`teste/numeros-br.json`).

## 2ª correção (19/12/2026): sobras e engenheiro automático

Depois dos 96 achados, uma nova conferência achou sobras. O que foi feito, cada item com teste:

| Item | O que era | O que foi feito |
|---|---|---|
| a | Fossa de alvenaria usava fator tirado de 3 licitações sem avisar; termômetro chegava a "afinada" | Todo fator, bloco ou preço medido em menos de 5 licitações gera aviso na tela ("tirado de N licitações, poucas: confira com quem vai fazer"), o termômetro não passa de 89% e o rótulo não diz "afinada". Vale para fossa (3), terraplenagem de lote pequeno (4), prédio coletivo com poucas obras e preços medidos com poucas obras. |
| b | Rótulo do termômetro contradizia o número | O rótulo sai só do número, e o número é o menor entre perguntas respondidas, largura real da faixa e teto de poucas obras. |
| c | Primeira faixa larga demais (reforma de banheiro de 4 m²: máximo +1.203%) | Com pergunta obrigatória aberta, a faixa mostrada vale para a resposta suposta; o resto vem em `referencia.seMudar`. Margens não se somam (vale a maior). Com menos de 5 obras a margem deixou de ser a distância inteira da menor à maior obra para os dois lados. Hoje: -25% / +89%. Regra escrita em `docs/ESTIMATIVA.md`. |
| d | Obras reais de casa eram comparadas com o BDI de cada planilha, não com o valor da tela | A margem da casa é medida contra o valor que a tela mostra (`razaoTela`): mediana 0,953, de 0,886 a 1,144; faixa -11% / +14%. Teste: nenhuma das 9 obras fica fora da faixa mostrada. |
| e | "3.000" era lido como 3 e "1.234" como 1,234 | Ponto de milhar do jeito brasileiro ("3.000", "1.234,5", "1.234.567"), igual nos leitores de planilha. Teste compara os leitores. |
| f | Caixa d'água de 12.000 L ou "abc" dava mensagem que não ajudava | A mensagem diz os tamanhos aceitos (5, 10, 15, 20, 30 ou 50 mil litros). |
| g | `vaos` sem teto; sapata do arrancamento 1,6% abaixo da força | `vaos` tem limite (cada vão com 4 m ou mais), com erro em português; os lados da sapata são arredondados para cima, e o teste confere que o peso nunca fica abaixo do arrancamento. |
| h | Esteira: motivo do IBGE com mês errado; "CAIXA", "PONTO", "CONJUNTO" na descrição viravam unidade; desconto ficava fora da soma sem anotação; regra de 97% a 103% sem marca; relatório com Guiratinga antigo | Corrigidos os três pontos do leitor (com teste); a regra de 97% a 103% está marcada como provisória em `docs/ESTEIRA.md`; Guiratinga está com R$ 3.954/m² no relatório. |
| i | Documentos com contagens e frases velhas | Catálogo, README, relatório e este documento postos em dia; itens 2, 3 e 9 da lista acima feitos. O documento para o Luiz (pasta de documentos de cima) também foi posto em dia: 58, 37 e 1, contagem de testes atual e o engenheiro automático. |

**Engenheiro automático** (`npm run engenheiro`, `ferramentas/engenheiro-automatico.mjs`, resultado em `docs/ENGENHEIRO-AUTOMATICO.md`). Para cada quantidade por unidade das receitas, a ferramenta busca a mesma quantidade nas obras reais lidas pela esteira e calcula mediana e quartis. Com 5 obras ou mais e o valor do motor fora do que as obras mostram, propõe a mediana e, com `-- --aplicar`, grava com a origem (`conferidoPor`: fonte, número de obras, mediana, quartis, obras, data, valor de antes). Com menos de 5 obras não muda nada e marca "poucas obras para conferir". Coeficiente de norma ela não muda: só lista, com o lado em que a conta fica.

O que mudou na casa de referência (9 linhas): fôrma 1,5262 → 0,9835 m²/m²; chapisco 4,3775 → 4,244; contrapiso 1,1812 → 1,1784; pintura 3,5798 → 3,692; emboço (87545) 0,445 → 0,4361; piso cerâmico (87246) 0,2146 → 0,241; rodapé (88648) 0,6916 → 0,7185; limpeza de janela (99821) 0,2183 → 0,0917; limpeza de porta (99822) 0,1872 → 0,3119. O valor do meio da casa de 55 m² em GO passou de R$ 160.928,24 para R$ 156.581,11. No aço do galpão o motor já fica acima da mediana real (fator 1, nada mudou). Muro e calçada: só relatório, nada fora do que as obras mostram com 5 obras ou mais.

**Limite que precisa ficar claro:** as 9 licitações de casa são do mesmo projeto-padrão de casa popular. A conferência mostra que a receita bate com esse projeto; não prova nada sobre casa de outro tipo. Ampliação, reforma, telhado, piscina, fossa, terraplenagem, pintura, poço, caixa d'água e energia solar não têm quantidade por serviço lida nas obras: ficam de fora, e o documento da ferramenta diz isso.

## Os 96 achados

### Estimativa (faixa, termômetro, entradas) (19)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `estimativa-1` | Valor mínimo da faixa saía negativo (pintura, energia solar, reforma de prédio) | A faixa agora é o menor e o maior valor entre os cenários das perguntas abertas, cada um com a sua margem. O mínimo nunca é zero nem negativo, na referência, no valor por m² e no mercado. Um teste varre todas as opções nos limites das medidas. | Corrigido |
| `estimativa-2` | Faixa da casa e do telhado estava deslocada para cima | A margem medida em volta da mediana das obras foi trazida para a conta do motor (casa, 2ª correção: as 9 obras ficaram entre 0,886 e 1,144 vez o valor da tela; com tudo respondido a faixa é -11% / +14%). O mesmo no telhado, no muro e na calçada. As obras reais da conferência caem dentro da faixa mostrada. | Corrigido |
| `estimativa-3` | Termômetro caía, marcava "boa" com faixa enorme e chegava a 100% com pergunta aberta | O termômetro agora sai da própria faixa: 25% só com as medidas e o resto conforme a faixa das perguntas fecha. Nunca anda para trás e só marca 100% sem pergunta aberta. 2ª rodada: medida que a tela escondeu (campo desligado por uma resposta) não entra em nada, e a largura do começo é medida com esses campos no valor padrão; o termômetro não muda nem cai quando o campo some (antes: energia solar com consumo 9000 dava 77% com o campo escondido no pedido e 25% sem ele). 2ª correção: o termômetro é o menor entre perguntas, largura real da faixa e teto de poucas obras; 100% só com tudo respondido, faixa fina e 5 obras ou mais. | Corrigido |
| `estimativa-4` | Responder a opção que a conta já supunha mudava o preço (muro) | Responder exatamente o que a conta já supunha não muda mais o valor (muro, reforma, ampliação). | Corrigido |
| `estimativa-5` | 8 das 14 opções não tinham faixa de mercado | As 14 opções trazem a faixa de mercado em número, tirada das licitações gravadas (preço fechado ÷ valor estimado). O serviço avulso diz por escrito que não há licitação de um serviço só. Com menos de 5 licitações (telhado, poço, fossa, pintura, piscina) o número sai marcado como "poucas licitações": o dono decide se mostra. | Corrigido, com pendência |
| `estimativa-6` | Terraplenagem: 1 m² a mais derrubava o preço 39% | O ajuste de lote pequeno (1,78) vale inteiro até 3.000 m² e desce aos poucos acima disso. Lote maior nunca sai mais barato. Não há licitação medida entre 3.000 e 5.340 m²: o engenheiro decide onde o ajuste acaba. | Corrigido, com pendência |
| `estimativa-7` | Casa: degraus na faixa em 48 e 60 m² | Fora de 48 a 60 m² a margem cresce aos poucos, sem degrau, e o aviso lê a área das obras nos dados. Acima de 60 m² não há obra real medida: a margem é regra de cautela, para o engenheiro confirmar. | Corrigido, com pendência |
| `estimativa-8` | Base da caixa d'água: "8.000 + 0,45 por litro" sem fonte | Saiu a fórmula sem fonte. Entrou a reta que passa pelas 2 obras reais (R$ 3.183,63 + R$ 515,94 por mil litros), com a conta escrita no dado. São só 2 obras: o engenheiro decide se serve para caixa pequena. | Corrigido, com pendência |
| `estimativa-9` | Pergunta obrigatória não era cobrada | A pergunta que muda a obra inteira (tipo, uso, como fica o terreno, onde pintar, placas ou aquecedor) vem primeiro e é cobrada. Sem ela o valor do meio sai marcado como suposto, com aviso, e o termômetro fica em "Estimativa inicial". O dono decide se a tela esconde o valor até a pessoa responder. | Corrigido, com pendência |
| `estimativa-10` | Faixa de mercado não batia com a frase | A faixa de mercado virou uma conta só: valor do meio vezes o que as licitações fecharam (menor, mediana, maior). Bate com a frase. | Corrigido |
| `estimativa-11` | Entradas: vírgula recusada, lixo aceito, erro em inglês | Aceita "70,5". Recusa hexadecimal, lista e "1e2". Medida ou pergunta que a opção não tem dá erro. Todo erro sai em português. | Corrigido |
| `estimativa-12` | Caixa d'água acima de 50 mil litros dava erro genérico | Pedido fora de 5 a 50 mil litros responde: "Só fazemos a conta para caixa de 5 mil a 50 mil litros. Acima de 50 mil litros: procure um engenheiro." | Corrigido |
| `estimativa-13` | Pintura só por dentro pedia "quantos andares" | A medida que a resposta esconde não aparece mais e não gera alerta nem folga na faixa. | Corrigido |
| `estimativa-14` | Medida escondida travava a conta | Medida que a tela não mostra para aquela resposta deixou de ser conferida: não trava mais a conta. | Corrigido |
| `estimativa-15` | Poço, caixa d'água e solar citavam SINAPI e BDI como fonte | A lista de fontes só traz o que a conta usou. Nessas abas a saída diz que é preço medido em licitações (`composicao.precoMedido`), sem custo direto nem BDI. | Corrigido |
| `estimativa-16` | Galpão: de 40 m para 40,5 m o preço caía 21% | Perto do limite do vão livre (treliça de 30 a 40 m, pórtico de 20 a 25 m) o motor avisa quantos kg de aço sairiam com pilares no meio e aceita o pedido `vaos: 2`. Quando a largura já sai dividida em vãos (60 m em 2 vãos, 60,5 m em 3), o motor também avisa quantos kg sairiam com mais uma fila de pilares; a regra de dividir não mudou. O aviso fala em kg, não em reais. Perguntar "pode ter pilar no meio?" depende da tela. | Corrigido, com pendência |
| `estimativa-17` | Busca do serviço avulso não achava plural | A busca acha plural e frase com palavra a mais ("tomadas novas na sala"). Busca vazia não traz nada. 2ª rodada: palavra de ação ("trocar", "instalar", "colocar") não conta quando o pedido diz a coisa, e nenhum serviço que bate com a coisa é cortado ("trocar torneira" acha a torneira; antes achava o disjuntor). | Corrigido |
| `estimativa-18` | Ponte com o app não tinha limite de medida | A ponte com o app recusa largura fora de 4 a 120 m, comprimento fora de 4 a 300 m e pilar fora de 2,5 a 15 m (cobertura pequena a partir de 1 m de lado; galpão só pela área a partir de 16 m²), com erro em português. Formulário nulo dá erro em português. Altura ou telha preenchida errada dá erro em vez de virar o padrão sem avisar. | Corrigido |
| `estimativa-19` | Margem do serviço avulso (-10% / +35%) não é medida | O dado e a saída agora dizem que a margem é regra de cautela, não medida. Os textos do banco foram postos em dia. Falta medir com serviços pequenos reais. | Corrigido, com pendência |

### Abas (11)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `abas-1` | Mínimo negativo na pintura e na energia solar | Mesmo conserto do estimativa-1: o mínimo nunca é zero nem negativo. | Corrigido |
| `abas-2` | Termômetro dizia "afinada" com faixa de +450% | Mesmo conserto do estimativa-3: o termômetro segue a largura da faixa. 2ª correção: o rótulo sai só do número do termômetro, e o número já leva em conta a largura real da faixa (máximo ÷ mínimo). Com tudo respondido e número abaixo de 60 o texto é "Tudo respondido, mas a faixa ainda é larga". Os limites são regra de apresentação, provisórios (pendência 37). | Corrigido, com pendência |
| `abas-3` | 8 abas e o avulso sem faixa de mercado em número | Toda aba traz a faixa de mercado em número ou diz por escrito quantas licitações há; nunca vem vazio. O engenheiro e o dono decidem se com poucos casos o número aparece. | Corrigido, com pendência |
| `abas-4` | Com poucas respostas a faixa ficava larga demais | As perguntas que mudam a obra inteira viraram obrigatórias e vêm primeiro. A primeira faixa continua larga (é o preço de não saber) e fecha a cada resposta. O dono decide se a primeira tela mostra a faixa inteira. | Corrigido, com pendência |
| `abas-5` | Casa de padrão alto saía só 5,6% acima da popular | A conta não mudou (não há obra real de padrão médio ou alto para medir). O aviso agora aparece junto do valor, diz que não foi medido e manda olhar a parte de cima da faixa. Cada folga extra diz de onde vem. Falta receita própria ou obra real. | Corrigido, com pendência |
| `abas-6` | Caixa d'água: responder "base: sim" subia o máximo | A folga extra, o aviso e a marca para o engenheiro valem para o que está na conta, respondido ou suposto. Responder o padrão não muda mais nada. | Corrigido |
| `abas-7` | Poço, caixa d'água e solar citavam SINAPI sem usar | Mesmo conserto do estimativa-15. | Corrigido |
| `abas-8` | Serviço avulso: linha sem fonte e quantidade quebrada | Cada linha do avulso traz a fonte. Serviço contado por unidade só aceita número inteiro. | Corrigido |
| `abas-9` | Textos com erro: "1 andares", "1 licitações", "1.4 m" | Singular e plural certos, vírgula no lugar do ponto, e o aviso das placas só aparece nas placas. | Corrigido |
| `abas-10` | Aceitava 2,6 andares e 4 banheiros em casa de 20 m² | Andares e pessoas só inteiros. Muitos banheiros em casa pequena gera aviso ("confira na planta se cabem"). O limite de banheiros por área fica para o engenheiro. | Corrigido, com pendência |
| `abas-11` | Preços do SINAPI muito diferentes em alguns estados | Os 7.722 preços do arquivo foram comparados um a um com a planilha oficial da Caixa: nenhum difere. Os preços diferentes (ex.: Acre) são os oficiais. O arquivo guarda essa conferência. | Corrigido |

### Receitas e tabela de preços (12)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `sinapi-1` | Sobrado com laje contava uma laje e meia | O sobrado dobra só vigas, pilares e fôrmas; a laje não dobra mais. Entram a laje entre andares, a escada e o teto debaixo dela. Não há sobrado nas obras reais: quantidades e folga ficam para o engenheiro confirmar. | Corrigido, com pendência |
| `sinapi-2` | Reforma completa: fiação com só 30% das quantidades | A fiação da reforma completa usa as quantidades por m² inteiras da casa de referência (16 códigos). Não entra quadro, disjuntor nem luminária: o engenheiro decide se entram. | Corrigido, com pendência |
| `sinapi-3` | Terraplenagem "plano no meio" com o dobro do volume | Pergunta nova "Como o terreno cai?": desce por igual = área × desnível ÷ 8; degrau = ÷ 4. Sem resposta fica o degrau (conta maior). O engenheiro decide o padrão. | Corrigido, com pendência |
| `sinapi-4` | Forro de laje cobria só 66,65% da casa | A laje de forro cobre a casa inteira (área ÷ andares) e leva o acabamento do teto. O engenheiro confirma a área de teto acabado. | Corrigido, com pendência |
| `sinapi-5` | Base da caixa d'água não passava pelas 2 obras citadas | Mesmo conserto do estimativa-8: reta pelas 2 obras reais, com aviso para caixa abaixo de 20 mil litros. | Corrigido, com pendência |
| `sinapi-6` | Ampliação de banheiro levava bancada de cozinha e azulejo em dobro | O banheiro não leva mais bancada de cozinha nem azulejo em dobro; a cozinha recebeu o mesmo cuidado. Os fatores medidos da ampliação foram refeitos com a receita nova (cômodo 0,70; banheiro 1,58; coberta 0,70). | Corrigido |
| `sinapi-7` | Bancada, tanque e caixas de esgoto cresciam com a área | Bancada da cozinha e tanque passaram a 1 por casa. Outras peças (caixa de esgoto, disjuntores, registros, tomadas) continuam por m² até o engenheiro dizer quais são fixas. | Corrigido, com pendência |
| `sinapi-8` | Laje pré-moldada caía na etapa "Piso" | A laje foi para a etapa "estrutura" e o rasgo para eletroduto para "elétrica". | Corrigido |
| `sinapi-9` | Arquivo do SINAPI com 1 composição que ninguém usa | O arquivo ficou com 286 composições: exatamente as que o motor usa. | Corrigido |
| `sinapi-10` | Preço do aterro por m³ não estava no arquivo de obras | Cada caso do preço do aterro foi gravado com município, link do PNCP e valor por m³ sem e com BDI; dá para refazer a conta. 2ª rodada: o mesmo número foi gravado em cada obra de `dados/obras-reais-terraplenagem.json` (campo `aterroPorM3`) e o teste confere que o preço sai dessas obras. Falta conferir o BDI de São Felipe (BA). | Corrigido, com pendência |
| `sinapi-11` | Unidades em dois formatos (M2 e m²) | A casa de referência escreve a unidade igual ao SINAPI (m², m³, un). | Corrigido |
| `sinapi-12` | Kits e textos com pequenas incoerências | Porta da reforma: 0,0557 por m², seguindo o padrão. Chuveiro: kit igual (a norma elétrica não está no repositório), com aviso de que o eletricista escolhe o disjuntor. O texto que trocava manta e proteção da manta no relatório do engenheiro foi corrigido. | Corrigido, com pendência |

### Obras reais (12)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `obras-reais-1` | Faixa de mercado de pintura e terraplenagem citava casos fora do arquivo | Toda faixa de mercado agora sai de casos gravados, um por licitação, com link do PNCP (pintura: 3 casos; terraplenagem: 10). O número sem obra apontável saiu. 2ª rodada: o resumo dentro dos arquivos de obras (pintura, terraplenagem e reservatório) foi regravado a partir das obras do próprio arquivo, com a regra e os casos, e bate com o mercado que o motor usa (pintura 3, terraplenagem 10, reservatório 14 licitações). | Corrigido |
| `obras-reais-2` | Margem da casa contava obra marcada como fora | A marca era antiga: a leitura nova leu a planilha inteira dessa obra, então a marca saiu e ficou uma nota com a história. A margem não mudou naquela hora (9 obras, mediana 0,911); na 2ª correção ela passou a ser medida contra o valor da tela (mediana 0,953). | Corrigido |
| `obras-reais-3` | Fatores e faixas tirados de 3 a 5 obras | Fator tirado de menos de 5 obras diz isso, avisa na tela ("confira com quem vai fazer") e segura o termômetro em 89%. 2ª correção: a margem é a mesma conta das outras (da mediana até a obra mais barata e a mais cara), não mais a distância inteira para os dois lados. Nenhum número foi inventado. Falta juntar mais obras. | Corrigido, com pendência |
| `obras-reais-4` | Ampliações de 2026 com mês de preço de 09/2024 | O mês tinha sido lido do nome da composição. Foi corrigido em 10 obras (7 de ampliação, 3 de reforma) com o trecho da planilha que diz o mês. As razões foram reescaladas; falta rodar de novo no motor e regravar. | Corrigido, com pendência |
| `obras-reais-5` | Mês de preço suposto sem marca | Toda obra agora diz de onde veio o mês: da planilha (com o trecho) ou suposto (3 meses antes do edital). O engenheiro decide se aceita a regra dos 3 meses. | Corrigido, com pendência |
| `obras-reais-6` | Campo de arquivo com "?" e registros incompletos | Os campos com "?" foram preenchidos a partir da leitura já feita; as obras ganharam id e link conferidos. | Corrigido |
| `obras-reais-7` | Telhado: conta gravada em 6 obras não era a de hoje | As 11 linhas do telhado foram regravadas com o motor de hoje. | Corrigido |
| `obras-reais-8` | Reservatório: faixa de mercado contava unidades | A faixa de mercado do reservatório conta uma razão por licitação (14). | Corrigido |
| `obras-reais-9` | Obra fora com motivo "não analisada" | Obra baixada e não lida aparece como "não lida", separada de "fora com motivo". Piscina: 5 na conta, 15 fora, 18 não lidas. Fossa: 4 na conta, 2 fora pela faixa, 15 fora, 10 não conferidas. Falta ler as que sobram. | Corrigido, com pendência |
| `obras-reais-10` | Rótulos e contagens que não batiam | O tipo da obra passou a ser o usado na conta, e cada arquivo ganhou a contagem (com razão, na conta, fora). | Corrigido |
| `obras-reais-11` | Possíveis repetições da mesma obra | Não dá para provar sem consultar o PNCP, então nenhum número mudou. As suspeitas (Presidente Venceslau, Tejuçuoca, Curuçá) ficaram marcadas "a confirmar", com a conta de quanto mudaria. | Só documentado |
| `obras-reais-12` | Texto de mercado da casa dizia "da referência oficial" | A faixa de mercado da casa passou a ser preço fechado ÷ conta do motor (67% a 92%, mediana 82%, 7 licitações) e o texto diz isso. | Corrigido |

### Cobertura e galpão em aço (9)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `aco-1` | Pilar de aço saía fino demais | O pilar agora confere os dois sentidos, a carga do telhado e o vento juntos, e muda com o vão. Laterais e meio são calculados separados. A conta supõe um travamento a meia altura nas laterais (o aviso diz); a curva da norma e essa hipótese ficam para o engenheiro. | Corrigido, com pendência |
| `aco-2` | Vento indefinido quebrava; vento zero calculava sem avisar | Vento não informado usa o vento de partida e avisa. Vento nulo, zero, negativo ou texto dá erro em português. Fora de 30 a 45 m/s calcula e avisa. | Corrigido |
| `aco-3` | Fundação ignorava o vento puxando para cima | O motor calcula o arrancamento por pilar e a sapata que segura isso só com o peso do concreto, e avisa os dois volumes. O preço do galpão continua pela sapata da carga para baixo vezes o fator medido. É a conta mais cautelosa: o engenheiro decide a solução. | Corrigido, com pendência |
| `aco-4` | Arco sem tirante ganhava como "o mais leve" | O arco passou a contar o tirante. O empuxo que o tirante segura sai com nome próprio (`empuxo_tirante_kN`), separado do empuxo da carga que define os banzos. Arco de vão único acima de 40 m saiu da escolha automática. O vento invertendo o arco não é conferido: fica para o engenheiro. | Corrigido, com pendência |
| `aco-5` | Aviso dizia que 40 m/s é "a favor da segurança" | Saiu o texto que prometia segurança. O aviso diz que 40 m/s não é garantia e que o fator de terreno é fixo. Os valores não mudaram: falta a tabela de vento por cidade e por altura. | Corrigido, com pendência |
| `aco-6` | Entradas opcionais sem conferência | Solo, distância entre pórticos e inclinação são conferidos, com erro em português que cita o campo. A distância entre pórticos só é aceita de 2 a 20 m (trava contra número digitado errado, a confirmar pelo engenheiro). | Corrigido |
| `aco-7` | Pilar de concreto sempre 30×40 cm | Pilar de concreto 30×40 é recusado acima de 8,7 m. O aviso diz que o aço dele é provisório. Seção e armadura por altura ficam para o engenheiro. | Corrigido, com pendência |
| `aco-8` | Manual de integração desatualizado | O manual não fixa mais o número de testes e explica que o arco é sempre vão único. | Corrigido |
| `aco-9` | Trecho morto e contas dobradas (sem efeito no número) | O trecho morto saiu; o momento e o peso do pilar não são mais contados duas vezes. | Corrigido |

### Esteira (leitura das licitações) (19)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `esteira-1` | Planilha com material e mão de obra separados era lida pelo menor | Quando material + mão de obra = total, a esteira usa o total. | Corrigido |
| `esteira-2` | Em XLSX o item 1.10 virava 1.1 e sumia | O item é consertado pela sequência; a quantidade de itens consertados fica gravada. | Corrigido |
| `esteira-3` | Linhas com unidade fora da lista sumiam | A lista de unidades cresceu, e linha com unidade desconhecida fica contada e anotada em vez de sumir. | Corrigido |
| `esteira-4` | Mês da tabela lido de texto que não é data | O mês só é lido de texto que fala de tabela de preços e é conferido contra a publicação (de 0 a 24 meses antes). O limite de 24 meses é provisório. | Corrigido, com pendência |
| `esteira-5` | Motivo da exclusão em notação científica | Os motivos saem com número no formato brasileiro. | Corrigido |
| `esteira-6` | Atualização do IBGE com mês e data fixos no código | O pedido vai até o mês de hoje e a data gravada é a do download. O download é tudo ou nada: as 4 séries chegam e são conferidas antes de trocar qualquer arquivo; se uma falhar, a pasta e a data ficam como estavam. Não deu para testar com o IBGE de verdade (sem internet). | Corrigido, com pendência |
| `esteira-7` | Índice do SINAPI apontava para pasta temporária | A esteira exige a variável `SINAPI_IDX` e explica o que fazer se faltar. O gerador do índice entrou no pacote (`ingestao/sinapi_indice.py`). | Corrigido |
| `esteira-8` | Etapa por palavra errava em casos comuns | A palavra tem de ser inteira e a ordem das regras foi acertada. | Corrigido |
| `esteira-9` | Razão fechado/estimado identificava a obra pelo número de ordem | A obra fora passa a ser identificada pelo id da licitação. Os números não mudaram. | Corrigido |
| `esteira-10` | Linhas iguais de verdade eram tratadas como cópia | Só é cópia se vier em bloco repetido (várias linhas diferentes voltando a aparecer); serviço repetido de verdade fica, mesmo três vezes em planilha pequena. O que sai da soma fica anotado. | Corrigido |
| `esteira-11` | "DESONERADO: NÃO" era lido como desonerado | O campo agora é lido certo: "NÃO" não vira mais desonerado. | Corrigido |
| `esteira-12` | Total geral da planilha nunca era conferido | O total escrito na planilha virou segunda conferência, e BDI sem casa decimal é lido. A regra para obra sem estimado no PNCP é nova: o engenheiro confirma. | Corrigido, com pendência |
| `esteira-13` | Download: endereço da API ia direto para o comando | O endereço é conferido (só https), o arquivo só vale se terminou certo, e o que falhou fica anotado. Testado com rede simulada. | Corrigido, com pendência |
| `esteira-14` | XLSX sem limite de tamanho | XLSX e ZIP acima do limite são recusados com motivo; célula estranha não derruba mais o arquivo. Decidir se RAR continua aceito. | Corrigido, com pendência |
| `esteira-15` | Manual da esteira não batia com o dado | O manual foi reescrito com exemplo que existe no arquivo. | Corrigido |
| `esteira-16` | Obra excluída ficava com R$ 8,70/m² gravado | O código não grava mais valor por medida em obra excluída. O arquivo `dados/esteira-casa.json` foi gerado de novo com a esteira corrigida: Corumbiara está sem valor por medida, com o motivo. Os números do resumo não mudaram. | Corrigido |
| `esteira-17` | Testes não cobriam leitura de arquivo nem PNCP | Os testes da esteira foram de 14 para 69. | Corrigido |
| `esteira-18` | Leitor antigo lia "1.234" como 1,234 | Os dois leitores leem igual ("1.234" = 1234). Nenhum dado mudou. Falta um caso: "1.234.567" (dois pontos de milhar), que o leitor antigo lê 1234567 e o da esteira (`ingestao/planilha.py`) não lê; o conserto é em arquivo da esteira e está em "O que ainda falta fazer", item 9. | Corrigido, com pendência |
| `esteira-19` | Formatos de número que o leitor não entendia | O leitor entende espaço de milhar (o que não quebra e o comum: "1 234,56"), sinal de menos tipográfico, negativo entre parênteses e colunas coladas ("10 5,00"). Quando o campo serve dos dois jeitos ("10 500,00"), fica o jeito em que quantidade × preço = total fecha. | Corrigido |

### Documentos (14)

| Achado | O que era | O que foi feito | Situação |
|---|---|---|---|
| `docs-1` | Roteiro do Luiz mandava ver o termômetro no link | O documento do Luiz agora diz que o motor ainda não está ligado ao app, e o roteiro de teste manda rodar `npm test` e o exemplo do README, que funcionam hoje. | Corrigido |
| `docs-2` | Poço, caixa d'água e solar chamados de "SINAPI do estado" | Os documentos dizem que nessas abas o valor é preço medido em licitações, igual no país inteiro, e a proposta de tela dá o rótulo certo. A saída do motor também diz (`composicao.precoMedido`). Na energia solar o rótulo "igual no país inteiro" só vale depois de a pessoa escolher placas: antes disso a faixa ainda inclui o aquecedor e muda por estado, e os documentos dizem isso. | Corrigido |
| `docs-3` | Exemplo para navegador não rodava como escrito | O exemplo usa caminho relativo e avisa que o Galpão depende de um arquivo que ainda lê dados do jeito do Node. Ainda não há arquivo de ligação pronto para navegador. | Corrigido, com pendência |
| `docs-4` | Manual de integração falava em 35 testes | O manual não cita mais número fixo de testes. | Corrigido |
| `docs-5` | Descrição do pacote dizia "9 opções" | A descrição diz 14 opções e o nome do pacote deixou de falar só de cobertura. | Corrigido |
| `docs-6` | Exemplo do formulário da casa sem a telha de aço | O exemplo foi gerado de novo pela saída do motor; um teste compara. | Corrigido |
| `docs-7` | "Exemplo completo" da casa tinha 6 das 178 linhas | O exemplo agora traz as 178 linhas; um teste compara com o motor. | Corrigido |
| `docs-8` | Manual da esteira dizia 175 serviços | O manual não fixa mais o número; um teste lê o dado. | Corrigido |
| `docs-9` | Contagens do catálogo e do relatório não batiam | O catálogo e o relatório do engenheiro dizem quantas obras entram na conta e quantas saíram, separado (reforma 28 + 2; ampliação 14 + 1; fossa 4 + 2; terraplenagem 2 só nos preços). Um teste compara com os arquivos. | Corrigido |
| `docs-10` | Frase de exemplo do mercado não era de nenhuma aba | A frase do documento do Luiz é a que o motor gera para a terraplenagem; um teste compara. | Corrigido |
| `docs-11` | Tabela de campos incompleta | A tabela explica todos os campos da saída, lista as 7 opções com valor por m², diz o que fazer quando o mercado vem só com texto e usa o nome certo dos grupos do avulso. Um teste confere campo por campo. | Corrigido |
| `docs-12` | Documento dizia que a terraplenagem "recebe os volumes" | O documento diz que a terraplenagem pede a área e o desnível e calcula o volume sozinha; a ligação com a ferramenta Nível do terreno ainda é trabalho a fazer. | Corrigido |
| `docs-13` | Manual citava o modelo "quadra", que não existe no app | O manual diz que o modelo quadra ainda não existe no app. | Corrigido |
| `docs-14` | Documentos mandavam "atualizar pela esteira" sem ter o script | O catálogo diz com clareza que só a casa tem o caminho inteiro no pacote; os scripts que montaram os outros arquivos de obras não estão nele. O gerador do índice SINAPI entrou e a esteira não aponta mais pasta temporária. | Corrigido, com pendência |
