# Catálogo do banco de dados

Todo número tem fonte e data. Nada vem de memória. Obra de Villa Rica não entra.

As contagens abaixo são as de 19/12/2026, depois da conferência (`docs/CORRECOES-2026-12-19.md`). "Na conta" quer dizer: entra na mediana e na margem. Obra que sai tem o motivo escrito no arquivo; nenhuma foi apagada.

| Arquivo | O que é | Fonte | Data |
|---|---|---|---|
| `sinapi-2026-11.json` | 286 composições SINAPI (exatamente as que o motor usa), preço por UF, sem desoneração. Os 7.722 preços foram comparados um a um com a planilha oficial e nenhum difere (campo `conferido`); preço muito diferente num estado (ex.: 103669 e 103682 no AC) é o oficial daquele estado | Caixa, planilha SINAPI_Referência_2026_11.xlsx | 11/2026 |
| `ibge-custo-m2.json` | Custo médio do m² por UF (total, material, mão de obra, variação em 12 meses), mensal | IBGE, SIDRA tabela 2296 | 01/2016 – 11/2026 |
| `casa-referencia.json` | Quantidades da casa de referência (53,86 m²): 178 serviços, por m², por casa ou por banheiro. A linha que o engenheiro automático acertou traz `conferidoPor` (fonte, quantas obras, mediana, quartis, obras, data, valor de antes); a que tem menos de 5 obras traz `poucasObrasParaConferir` | Planilha da licitação de Monte Alegre de Minas (MG), PNCP 18431155000148/2026/55; conferida por `ferramentas/engenheiro-automatico.mjs` contra `esteira-casa.json` | 2026 |
| `obras-reais-casas.json` | 12 licitações de casa popular: área, unidades, valor estimado e homologado; BDI de 11; preço fechado de 7. `conferencia` = motor × real na mesma data, com 9 obras na conta e 3 fora com motivo. Duas licitações de Presidente Venceslau podem ser a mesma obra licitada de novo (campo `aConfirmar`) | PNCP (link em cada obra) | baixado em 12/2026 |
| `esteira-casa.json` | Saída da esteira para casa (12 licitações): R$/m² atualizado, etapas, 176 serviços por m² (com o valor de cada obra em `porObra`), quantidade por m² de cada tipo de serviço (`quantidades`), motivo de cada obra fora. Gerado de novo em 19/12/2026 com a esteira corrigida | PNCP + IBGE, por `ingestao/` |
| `classes-quantidade.json` | Os 22 tipos de serviço (fôrma, chapisco, alvenaria, pintura...) que a esteira e o engenheiro automático usam para comparar quantidades: palavras da descrição e unidade de cada tipo | regra de leitura do pacote (não é preço nem medida) | 12/2026 |
| `obras-reais-galpao.json` | 18 licitações de galpão (12 na conta, 6 fora com motivo): partes do serviço, kg de aço, fatores medidos de estrutura e fundação, conferência | PNCP (link e arquivo em cada obra) + IBGE | 12/2026 |
| `obras-reais-telhado.json` | 15 licitações de troca/reforma de telhado (8 na conta; 3 fora da conferência e 4 fora da leitura, todos com motivo): partes, BDI, mês, razão contra o motor | PNCP + IBGE | 12/2026 |
| `obras-reais-piscina.json` | 38 licitações de piscina (5 na conta, 15 fora com motivo da obra, 18 baixadas e ainda não lidas; bloco `contagem`). A margem sai de 5 obras e pode mudar quando as outras forem lidas: medidas, quantidades por m², filtro, bomba, revestimento, razão antes e depois da correção | PNCP + IBGE | 12/2026 |
| `obras-reais-fossa.json` | 31 licitações de fossa e sumidouro (6 com razão: 4 na conta e 2 fora pela faixa; 15 fora com motivo da obra; 10 baixadas e ainda não conferidas; bloco `contagem`). A margem sai de 4 obras: pessoas, material, filtro, razão | PNCP + IBGE | 12/2026 |
| `obras-reais-muro.json` | 29 licitações de muro (10 na conta, 3 fora da conferência, 16 fora com motivo): aço, concreto, pilar, reboco por metro, razão antes e depois | PNCP + IBGE | 12/2026 |
| `obras-reais-calcada.json` | 33 licitações de calçada (10 na conta, 1 fora da conferência, 22 fora com motivo): piso, espessura, base, tátil, meio-fio, razão antes e depois | PNCP + IBGE | 12/2026 |
| `obras-reais-reforma.json` | 52 licitações de reforma: 30 com razão (28 na conta e 2 fora pela faixa: banheiro 11, cozinha 4, piso 5, pintura 4, completa 4) e 22 fora com motivo; quase todas de prédio público; razão com resposta casa e com o fator coletivo. Em 7 o mês da tabela é suposto (3 meses antes do edital) | PNCP + IBGE | 12/2026 |
| `obras-reais-ampliacao.json` | 18 licitações de ampliação: 15 com razão (14 na conta e 1 fora pela faixa: salas 5, sanitários 3, cobertas 4, gourmet 1, cozinha 1) e 3 fora com motivo. Em 4 o mês da tabela é suposto. As razões gravadas aqui ainda são da receita antiga; o fator que o motor usa (`opcoes.json`, campo `medido`) já é o da receita de hoje | PNCP + IBGE | 12/2026 |
| `obras-reais-pncp.json` | 14 coberturas e galpões públicos (11 usados na conferência do aço): kg de aço por m² | PNCP (linha da planilha e link) | 12/2026 |
| `opcoes.json` | As 14 opções de obra: perguntas, efeitos e serviços; `mercados` = faixa de mercado de cada opção, com a regra e cada licitação usada (link do PNCP) | Composições SINAPI; regras medidas nas obras acima; o que não foi medido está marcado "regra de cautela" | 12/2026 |
| `precos-reais.json` | Preço medido em licitações (com BDI, nacional) para o que o SINAPI não tem: poço (fixo + metro, bomba), caixa d'água metálica de 5 a 50 mil litros, base (reta pelas 2 obras que têm planilha), energia solar (fixo + kWp), instalação do aquecedor, aterro com terra comprada ou de jazida e frete da máquina de terraplenagem | PNCP; conta de cada item em `como` e as obras no arquivo de conferência | 12/2026 |
| `obras-reais-terraplenagem.json` | 12 licitações de terraplenagem com razão (11 na conta, 1 fora da conferência), 2 só nos preços e 31 fora com motivo. Em 3 o mês da tabela é suposto: medidas, terra comprada ou de jazida, mobilização, razão antes e depois do fator de lote pequeno | PNCP + IBGE | 12/2026 |
| `obras-reais-pintura.json` | 13 orçamentos de pintura conferidos por m² pintado (preparo, acabamento, área pintada por m² construído) e 4 fora com motivo | PNCP + IBGE | 12/2026 |
| `obras-reais-poco.json` | 14 licitações de poço artesiano com razão (12 na conta, 2 fora da conferência) e 8 fora com motivo: profundidade, bomba, razão antes e depois | PNCP + IBGE | 12/2026 |
| `obras-reais-reservatorio.json` | 17 licitações de reservatório metálico na conta (taça e tubular) e 16 fora com motivo: litros, base, razão | PNCP + IBGE | 12/2026 |
| `obras-reais-solar.json` | 17 licitações de usina fotovoltaica com razão (15 na conta, 2 fora da conferência), 15 fora com motivo e os registros do aquecedor solar | PNCP + IBGE | 12/2026 |
| `servicos-avulsos.json` | Serviço avulso (tomada, porta...) como kit de composições. A margem (-10% / +35%) é regra de cautela, não medida | SINAPI | 11/2026 |
| `perfis-w.json` | Perfis W (dimensões e massa) | Catálogo público de fabricante nacional, NBR 15980 | 12/2026 |
| `constantes.json` | Cargas, telhas, flechas e fundação para o pré-dimensionamento | Valores de partida do pré-dimensionamento; os marcados `conferir` vão para o engenheiro (`docs/RELATORIO-ENGENHEIRO.md`) | 12/2026 |

## Campos novos nas obras (dezembro/2026)

| Campo | O que diz |
|---|---|
| `mesBaseComo` | de onde veio o mês da tabela de preços: `planilha` (com `mesBaseTrecho`, o trecho lido) ou `suposto: 3 meses antes da publicação` |
| `mesSinapiCorrigido` | o mês estava errado e foi corrigido: guarda o valor de antes, o motivo e o trecho da planilha |
| `bdiComo` | quando a planilha não diz o BDI: qual foi suposto |
| `lida` | `false` = obra baixada que ninguém leu ainda (não é "fora com motivo") |
| `aConfirmar` | suspeita que não deu para provar sem consultar o PNCP (ex.: mesma obra licitada duas vezes) |
| `contagem` | no topo do arquivo: quantas obras, quantas com razão, quantas na conta, quantas fora e por quê |
| `conferido` | no SINAPI: quando e contra qual planilha oficial os preços foram comparados |

## Como atualizar

- **SINAPI novo:** `docs/ESTIMATIVA.md`, seção 6 (`ingestao/sinapi_indice.py` e `ferramentas/montar_sinapi_subset.py`).
- **IBGE:** `python3 -I ingestao/ibge.py baixar <pasta>` e depois `python3 -I ingestao/ibge.py montar <pasta> dados/ibge-custo-m2.json`.
- **Casa** (`esteira-casa.json`, `obras-reais-casas.json`, `casa-referencia.json`): tem o caminho inteiro no pacote. Ver `docs/ESTEIRA.md` e `docs/ESTIMATIVA.md`, seção 6.
- **Conferência das receitas e fatores medidos:** `npm run engenheiro -- --aplicar` confere as quantidades da casa contra as obras reais e grava a origem em `casa-referencia.json`; `npm run medir -- --gravar` refaz, com o motor de hoje, as razões e os fatores de `obras-reais-reforma.json`, `obras-reais-ampliacao.json` e `obras-reais-galpao.json` (o que muda nesses arquivos é só a conta; as obras são as mesmas). Ver `docs/ENGENHEIRO-AUTOMATICO.md`.
- **Os outros `obras-reais-*.json` e o `precos-reais.json`:** foram montados a partir das planilhas baixadas do PNCP e lidas pela esteira, mas os scripts que juntaram cada arquivo **não estão no pacote**. Cada obra traz o link do PNCP, o arquivo lido e a conta, então dá para conferir obra por obra; não dá para regerar o arquivo com um comando. Para pôr obra nova: baixar e ler com a esteira (`docs/ESTEIRA.md`) e acrescentar no arquivo com os mesmos campos.
