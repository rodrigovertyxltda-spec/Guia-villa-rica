# Catálogo do banco de dados

Todo número tem fonte e data. Nada vem de memória. Obra de Villa Rica não entra.

| Arquivo | O que é | Fonte | Data |
|---|---|---|---|
| `sinapi-2026-11.json` | 287 composições SINAPI usadas pelo motor, preço por UF, sem desoneração | Caixa, relatório de composições | 11/2026 |
| `ibge-custo-m2.json` | Custo médio do m² por UF (total, material, mão de obra, variação em 12 meses), mensal | IBGE, SIDRA tabela 2296 | 01/2016 – 11/2026 |
| `casa-referencia.json` | Quantidades da casa de referência (53,86 m²) | Planilha da licitação de Monte Alegre de Minas (MG), PNCP 18431155000148/2026/55 | 2026 |
| `obras-reais-casas.json` | Licitações de casa popular: área, unidades, valor estimado e homologado. `conferencia` = motor × real na mesma data | PNCP (link em cada obra) | baixado em 12/2026 |
| `esteira-casa.json` | Saída da esteira para casa: R$/m² atualizado, etapas, serviços por m², motivo de cada obra fora | PNCP + IBGE, por `ingestao/` | 12/2026 |
| `obras-reais-galpao.json` | 18 licitações de galpão (12 na conta, 6 fora com motivo): partes do serviço, kg de aço, fatores medidos de estrutura e fundação, conferência | PNCP (link e arquivo em cada obra) + IBGE | 12/2026 |
| `obras-reais-telhado.json` | 15 licitações de troca/reforma de telhado (8 na conta; 3 fora da conferência e 4 fora da leitura, todos com motivo): partes, BDI, mês, razão contra o motor | PNCP + IBGE | 12/2026 |
| `obras-reais-piscina.json` | 38 licitações de piscina (5 na conta, 33 fora com motivo): medidas, quantidades por m², filtro, bomba, revestimento, razão antes e depois da correção | PNCP + IBGE | 12/2026 |
| `obras-reais-fossa.json` | 31 licitações de fossa e sumidouro (6 com razão, 2 fora da conferência, 25 fora com motivo; 230 conjuntos): pessoas, material, filtro, razão | PNCP + IBGE | 12/2026 |
| `obras-reais-muro.json` | 29 licitações de muro (10 na conta, 3 fora da conferência, 16 fora com motivo): aço, concreto, pilar, reboco por metro, razão antes e depois | PNCP + IBGE | 12/2026 |
| `obras-reais-calcada.json` | 33 licitações de calçada (10 na conta, 1 fora da conferência, 22 fora com motivo): piso, espessura, base, tátil, meio-fio, razão antes e depois | PNCP + IBGE | 12/2026 |
| `obras-reais-reforma.json` | 52 licitações de reforma (30 na conta: banheiro, cozinha, piso, pintura, completa), quase todas de prédio público; razão com resposta casa e com o fator coletivo | PNCP + IBGE | 12/2026 |
| `obras-reais-ampliacao.json` | 18 licitações de ampliação (15 na conta: salas, sanitários, cobertas, gourmet, cozinha) com a mesma conferência | PNCP + IBGE | 12/2026 |
| `obras-reais-pncp.json` | Coberturas e galpões públicos: kg de aço por m² | PNCP (linha da planilha e link) | 12/2026 |
| `opcoes.json` | As 14 opções de obra: perguntas, efeitos e serviços | Composições SINAPI; regras medidas nas obras acima | 12/2026 |
| `precos-reais.json` | Preço medido em licitações (com BDI, nacional) para o que o SINAPI não tem: poço (fixo + metro, bomba), caixa d'água metálica de 5 a 50 mil litros, base, energia solar (fixo + kWp), instalação do aquecedor, aterro com terra comprada ou de jazida e frete da máquina de terraplenagem | PNCP; conta de cada item em `como` e as obras no arquivo de conferência | 12/2026 |
| `obras-reais-terraplenagem.json` | 12 licitações de terraplenagem com razão (11 na conta, 1 fora da conferência), 3 só nos preços e 31 fora com motivo: medidas, terra comprada ou de jazida, mobilização, razão antes e depois do fator de lote pequeno | PNCP + IBGE | 12/2026 |
| `obras-reais-pintura.json` | 13 orçamentos de pintura conferidos por m² pintado (preparo, acabamento, área pintada por m² construído) e 4 fora com motivo | PNCP + IBGE | 12/2026 |
| `obras-reais-poco.json` | 12 licitações de poço artesiano na conta (2 fora da conferência): profundidade, bomba, razão antes e depois | PNCP + IBGE | 12/2026 |
| `obras-reais-reservatorio.json` | 17 licitações de reservatório metálico (taça e tubular): litros, base, razão | PNCP + IBGE | 12/2026 |
| `obras-reais-solar.json` | 15 licitações de usina fotovoltaica (2 fora da conferência) e o caso do aquecedor solar | PNCP + IBGE | 12/2026 |
| `servicos-avulsos.json` | Serviço avulso (tomada, porta...) como kit de composições | SINAPI | 11/2026 |
| `perfis-w.json` | Perfis W (dimensões e massa) | Catálogo público de fabricante nacional, NBR 15980 | 12/2026 |
| `constantes.json` | Cargas, telhas, flechas e fundação para o pré-dimensionamento | Valores de partida do pré-dimensionamento; os marcados `conferir` vão para o engenheiro (`docs/RELATORIO-ENGENHEIRO.md`) | 12/2026 |

Para atualizar: `docs/ESTEIRA.md`.
