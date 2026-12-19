# Engenheiro automático

Gerado por `npm run engenheiro` (ferramentas/engenheiro-automatico.mjs) em 2026-12-19. Não edite à mão: rode a ferramenta de novo.

## O que é

É uma conferência que o computador faz no lugar de uma primeira revisão de engenheiro: pega cada quantidade que o motor usa (m² de parede por m² de casa, kg de aço por metro de muro, kg de aço por m² de galpão) e compara com as licitações reais que estão gravadas no repositório. Não usa internet e não usa número de memória.

## A regra

1. Para cada serviço, junta a quantidade das obras reais por unidade e tira a mediana e os quartis.
2. Com 5 obras ou mais: se a receita está fora do miolo das obras (entre o 1º e o 3º quartil), a ferramenta propõe a mediana. Com `--aplicar` ela grava a mediana na receita, com o campo `conferidoPor` (fonte, quantas obras, mediana, quartis, lista das obras, data e a quantidade de antes).
3. Com menos de 5 obras: não muda nada. Marca "poucas obras para conferir" e diz de que lado fica o custo maior.
4. Coeficiente de norma (vento, majoração de carga, resistência): a norma não está no repositório. A ferramenta não inventa número; só mostra para que lado cada um pesa e lista para o engenheiro.
5. Depois de gravar, ela mede de novo as margens que dependem da receita (ferramentas/conferir-casas.mjs e ferramentas/medir-fatores.mjs).

## Aviso importante sobre as casas

As licitações de casa são quase todas do **mesmo projeto federal de 53,86 m²**. Então esta conferência pega erro de orçamento (uma planilha que contou diferente das outras), não erro de projeto. Onde todas as obras têm o mesmo número, o miolo é um ponto só: a receita ou bate nele ou é trazida para ele.

## 1. Casa: por tipo de serviço

Quantidade somada por m² de casa. "Receita" é o que o motor usa hoje.

| Tipo de serviço | Receita | Obras | 1º quartil | Mediana | 3º quartil | Resultado |
|---|---|---|---|---|---|---|
| concreto (m³) | 0,1185 | 6 | 0,1185 | 0,1719 | 0,2254 | dentro do que as obras mostram |
| aço de armação (kg) | 8,4218 | 9 | 8,4218 | 8,5483 | 11,7118 | dentro do que as obras mostram |
| fôrma (m²) | 0,9835 | 9 | 0,7252 | 0,9835 | 1,2558 | acertado pela ferramenta (ver abaixo) |
| laje (m²) | 0,1071 | 9 | 0,1071 | 0,1071 | 0,1071 | dentro do que as obras mostram |
| alvenaria (m² de parede) | 1,606 | 9 | 1,606 | 1,606 | 1,606 | dentro do que as obras mostram |
| forro (m²) | 0,6665 | 9 | 0,6665 | 0,6665 | 0,6665 | dentro do que as obras mostram |
| telha (m² de telhado) | 1,3645 | 9 | 1,3645 | 1,3645 | 1,3645 | dentro do que as obras mostram |
| madeiramento do telhado (m²) | 1,3645 | 9 | 1,3645 | 1,3645 | 1,3645 | dentro do que as obras mostram |
| chapisco (m²) | 4,244 | 9 | 3,7382 | 4,244 | 4,3667 | acertado pela ferramenta (ver abaixo) |
| reboco, emboço ou massa única (m²) | 3,7382 | 9 | 3,7382 | 3,7382 | 3,7471 | dentro do que as obras mostram |
| azulejo de parede (m²) | 0,445 | 9 | 0,4361 | 0,4361 | 0,445 | dentro do que as obras mostram |
| contrapiso (m²) | 1,1784 | 7 | 0,88 | 1,1784 | 1,1798 | acertado pela ferramenta (ver abaixo) |
| piso de acabamento (m²) | 0,9075 | 9 | 0,8812 | 0,9075 | 0,9075 | dentro do que as obras mostram |
| pintura (m²) | 3,692 | 9 | 3,692 | 3,692 | 3,692 | acertado pela ferramenta (ver abaixo) |
| escavação (m³) | 0,2636 | 9 | 0,2326 | 0,2326 | 0,2636 | dentro do que as obras mostram |
| aterro e reaterro (m³) | 0,1912 | 9 | 0,0126 | 0,0555 | 0,1912 | dentro do que as obras mostram |
| tomadas, interruptores e pontos de luz (un) | 0,5756 | 9 | 0,5756 | 0,5756 | 0,5756 | dentro do que as obras mostram |
| caixas de esgoto: inspeção, gordura e passagem (un) | 0,0186 | 8 | 0,0186 | 0,0186 | 0,0186 | dentro do que as obras mostram |
| portas (un) | 0,0557 | 9 | 0,0557 | 0,0557 | 0,0557 | dentro do que as obras mostram |
| tubos de água e esgoto (m) | 1,6684 | 9 | 1,6684 | 1,6684 | 1,6684 | dentro do que as obras mostram |
| fios e cabos elétricos (m) | 7,7182 | 9 | 7,5641 | 7,7013 | 7,7182 | dentro do que as obras mostram |
| eletrodutos (m) | 2,3219 | 9 | 2,3219 | 2,3219 | 2,3219 | dentro do que as obras mostram |

## 2. Casa: por composição (código SINAPI)

São 167 composições na receita: 140 dentro do que as obras mostram, 0 fora, 11 acertadas junto com o tipo de serviço, 9 com poucas obras e 7 sem obra real.

**Poucas obras para conferir (não muda)**

| Código | Serviço | Receita por m² | Obras | Mediana das obras | Lado do custo maior |
|---|---|---|---|---|---|
| 104919 | ARMAÇÃO DE SAPATA ISOLADA, VIGA BALDRAME E SAPATA CORRIDA UTILIZANDO A | 0,9413 | 4 | 0,9413 | receita (seguro) |
| 96556 | CONCRETAGEM DE SAPATA, FCK 30 MPA, COM USO DE JERICA - LANÇAMENTO, ADE | 0,0262 | 3 | 0,0262 | receita (seguro) |
| 96555 | CONCRETAGEM DE BLOCO DE COROAMENTO OU VIGA BALDRAME, FCK 30 MPA, COM U | 0,0355 | 3 | 0,0355 | receita (seguro) |
| 105022 | VERGA PRÉ-MOLDADA COM ATÉ 1,5 M DE VÃO, ESPESSURA DE *10* CM. AF_03/20 | 0,3008 | 3 | 0,3008 | receita (seguro) |
| 94589 | CONTRAMARCO DE ALUMÍNIO, FIXAÇÃO COM ARGAMASSA - FORNECIMENTO E INSTAL | 0,401 | 4 | 0,401 | receita (seguro) |
| 105812 | GUARNIÇÃO DE ALUMÍNIO. AF_11/2024 | 0,8021 | 4 | 0,8021 | receita (seguro) |
| 95241 | LASTRO DE CONCRETO MAGRO, APLICADO EM PISOS, LAJES SOBRE SOLO OU RADIE | 1,0002 | 4 | 1,0002 | receita (seguro) |
| 101873 | QUADRO DE DISTRIBUIÇÃO DE LUZ EM PVC PARA 12 DISJUNTORES - FORNECIMENT | 0,0186 | 4 | 0,0186 | receita (seguro) |
| 101560 | CABO DE COBRE FLEXÍVEL ISOLADO, 10 MM², 0,6/1,0 KV, PARA REDE AÉREA DE | 0,1541 | 3 | 0,1541 | receita (seguro) |

**Sem obra real (não conferido)**

| Código | Serviço | Receita por m² | Obras | Mediana das obras | Lado do custo maior |
|---|---|---|---|---|---|
| 101509 | ENTRADA DE ENERGIA ELÉTRICA, AÉREA, TRIFÁSICA, COM CAIXA DE EMBUTIR, C | 0,0009 | 0 | — | — |
| 10776 | LOCAÇÃO DE CONTÊINER PARA CANTEIRO (insumo SINAPI) | 0,0084 | 0 | — | — |
| 96541 | FABRICAÇÃO, MONTAGEM E DESMONTAGEM DE FÔRMA PARA SAPATA, EM CHAPA DE M | 0,1742 | 0 | — | — |
| 105028 | CONTRAVERGA PRÉ-MOLDADA, ESPESSURA DE *10* CM. AF_03/2024 | 0,1708 | 0 | — | — |
| 102197 | PINTURA FUNDO NIVELADOR ALQUÍDICO BRANCO EM MADEIRA. AF_01/2021 | 0,2778 | 0 | — | — |
| CPU-01 | PRESSURIZADOR ACOPLADO AO CHUVEIRO (composição própria da prefeitura) | 0,0186 | 0 | — | — |
| 98104 | CAIXA DE GORDURA SIMPLES (CAPACIDADE: 36L), RETANGULAR, EM ALVENARIA D | 0,0186 | 0 | — | — |

## 3. O que a ferramenta já mudou na receita da casa

| Código | Serviço | Quantidade antes | Quantidade agora | Como | Obras |
|---|---|---|---|---|---|
| 96541 | FABRICAÇÃO, MONTAGEM E DESMONTAGEM DE FÔRMA PARA SAPATA, EM  | 0,27033 | 0,174202 | tipo de serviço: fôrma (m²) | 9 |
| 96536 | FABRICAÇÃO, MONTAGEM E DESMONTAGEM DE FÔRMA PARA VIGA BALDRA | 0,530635 | 0,341944 | tipo de serviço: fôrma (m²) | 9 |
| 87878 | CHAPISCO APLICADO EM ALVENARIAS E ESTRUTURAS DE CONCRETO INT | 0,630338 | 0,611115 | tipo de serviço: chapisco (m²) | 9 |
| 92427 | MONTAGEM E DESMONTAGEM DE FÔRMA DE PILARES RETANGULARES E ES | 0,267174 | 0,172168 | tipo de serviço: fôrma (m²) | 9 |
| 92463 | MONTAGEM E DESMONTAGEM DE FÔRMA DE VIGA, ESCORAMENTO COM GAR | 0,381359 | 0,245749 | tipo de serviço: fôrma (m²) | 9 |
| 92463 | MONTAGEM E DESMONTAGEM DE FÔRMA DE VIGA, ESCORAMENTO COM GAR | 0,07668 | 0,049413 | tipo de serviço: fôrma (m²) | 9 |
| 87879 | CHAPISCO APLICADO EM ALVENARIAS E ESTRUTURAS DE CONCRETO INT | 2,535834 | 2,458501 | tipo de serviço: chapisco (m²) | 9 |
| 87882 | CHAPISCO APLICADO NO TETO OU EM ALVENARIA E ESTRUTURA, COM R | 0,082436 | 0,079922 | tipo de serviço: chapisco (m²) | 9 |
| 87545 | EMBOÇO, EM ARGAMASSA TRAÇO 1:2:8, PREPARO MECÂNICO, APLICADO | 0,445043 | 0,436131 | composição | 9 |
| 87905 | CHAPISCO APLICADO EM ALVENARIA (COM PRESENÇA DE VÃOS) E ESTR | 0,563498 | 0,546314 | tipo de serviço: chapisco (m²) | 9 |
| 87894 | CHAPISCO APLICADO EM ALVENARIA (SEM PRESENÇA DE VÃOS) E ESTR | 0,565355 | 0,548114 | tipo de serviço: chapisco (m²) | 9 |
| 104640 | PINTURA LÁTEX ACRÍLICA STANDARD, APLICAÇÃO MANUAL EM TETO, D | 0,082436 | 0,085018 | tipo de serviço: pintura (m²) | 9 |
| 104642 | PINTURA LÁTEX ACRÍLICA STANDARD, APLICAÇÃO MANUAL EM PAREDES | 2,090791 | 2,156287 | tipo de serviço: pintura (m²) | 9 |
| 104642 | PINTURA LÁTEX ACRÍLICA STANDARD, APLICAÇÃO MANUAL EM PAREDES | 1,128853 | 1,164215 | tipo de serviço: pintura (m²) | 9 |
| 102219 | PINTURA TINTA DE ACABAMENTO (PIGMENTADA) ESMALTE SINTÉTICO A | 0,277757 | 0,286458 | tipo de serviço: pintura (m²) | 9 |
| 87745 | CONTRAPISO EM ARGAMASSA TRAÇO 1:4 (CIMENTO E AREIA), PREPARO | 0,280913 | 0,280251 | tipo de serviço: contrapiso (m²) | 7 |
| 87630 | CONTRAPISO EM ARGAMASSA TRAÇO 1:4 (CIMENTO E AREIA), PREPARO | 0,600446 | 0,599031 | tipo de serviço: contrapiso (m²) | 7 |
| 87246 | REVESTIMENTO CERÂMICO PARA PISO COM PLACAS TIPO ESMALTADA DE | 0,214631 | 0,240995 | composição | 8 |
| 88648 | RODAPÉ CERÂMICO DE 7CM DE ALTURA COM PLACAS TIPO ESMALTADA D | 0,691608 | 0,71853 | composição | 9 |
| 99811 | LIMPEZA DE CONTRAPISO COM VASSOURA A SECO. AF_10/2025 | 0,299851 | 0,299144 | tipo de serviço: contrapiso (m²) | 7 |
| 99821 | LIMPEZA DE JANELA DE VIDRO COM CAIXILHO EM AÇO/ALUMÍNIO/PVC. | 0,218344 | 0,09172 | composição | 6 |
| 99822 | LIMPEZA DE PORTA DE MADEIRA. AF_10/2025_PS | 0,187152 | 0,31192 | composição | 5 |

## 4. Muro: quantidade do motor contra cada obra

Para cada licitação, o motor foi rodado com as mesmas medidas e respostas da obra. A tabela mostra a razão **obra ÷ motor** da quantidade por metro de muro. Razão 1 = igual. A receita está "dentro" quando o 1 cai no miolo das razões.

| Tipo de serviço | Obras | 1º quartil | Mediana | 3º quartil | Resultado |
|---|---|---|---|---|---|
| aço de armação (kg) | 9 | 0,79 | 1,44 | 2,18 | dentro do que as obras mostram |
| alvenaria (m² de parede) | 7 | 0,88 | 0,92 | 1 | dentro do que as obras mostram |
| concreto (m³) | 9 | 0,75 | 1,52 | 1,65 | dentro do que as obras mostram |
| chapisco (m²) | 4 | 0,95 | 0,98 | 1 | poucas obras para conferir (não muda) |
| escavação (m³) | 4 | 1,14 | 1,61 | 2,44 | poucas obras para conferir (não muda) |
| fôrma (m²) | 6 | 0,41 | 1 | 1,25 | dentro do que as obras mostram |
| pintura (m²) | 3 | 0,96 | 1 | 1,17 | poucas obras para conferir (não muda) |
| aterro e reaterro (m³) | 2 | 2,85 | 3,48 | 4,11 | poucas obras para conferir (não muda) |
| reboco, emboço ou massa única (m²) | 3 | 0,94 | 0,96 | 0,98 | poucas obras para conferir (não muda) |

A gravação automática só existe para a casa e para o aço do galpão. No muro a ferramenta só mostra: as obras misturam tipos (bloco de concreto, tijolo, com e sem estaca) e algumas planilhas repetem a mesma armação em mais de uma linha. Se um tipo de serviço sair "FORA", fica para o engenheiro decidir com o número acima. O preço total da aba já é conferido pela margem medida.

## 5. Calçada: quantidade do motor contra cada obra

Para cada licitação, o motor foi rodado com as mesmas medidas e respostas da obra. A tabela mostra a razão **obra ÷ motor** da quantidade por m² de calçada. Razão 1 = igual. A receita está "dentro" quando o 1 cai no miolo das razões.

Nenhum tipo de serviço com quantidade dos dois lados.

## 6. Aço do galpão (kg por m²)

kg de aço por m² que o motor calcula para as medidas de cada galpão real, contra o kg por m² que está na planilha da obra.

| Obra | Vão (m) | Obra real (kg/m²) | Motor (kg/m²) |
|---|---|---|---|
| Cavalcante | 11 | 16,07 | 14,67 |
| Aparecida do Rio Doce | 15 | 14,24 | 15,9 |
| Faina | 22,5 | 7,6 | 17,64 |
| Professor Jamil | 12 | 28,04 | 16,18 |
| Porto Alegre | 10 | 18,92 | 15,99 |
| Itatiba | 11,4 | 12 | 15,8 |
| Pedra Azul | 12 | 8,52 | 14,2 |

| Faixa de vão | Obras | 1º quartil real | Mediana real | Mediana do motor | Resultado |
|---|---|---|---|---|---|
| vão até 15 m | 6 | 12,56 | 15,16 | 15,85 | motor não está abaixo das obras: sem fator |
| vão acima de 15 m | 1 | 7,6 | 7,6 | 17,64 | poucas obras para conferir |
| todos os vãos com obra real (10 a 22,5 m) | 7 | 10,26 | 14,24 | 15,9 | motor não está abaixo das obras: sem fator |

Fator de segurança do kg em vigor: **1** (1 = não precisou). Só dá para conferir vão de 10 a 15 m (faixa com 5 obras ou mais). Fora disso há menos de 5 obras reais: não conferido. O valor em reais do galpão já leva os fatores medidos de estrutura e de fundação (dados/opcoes.json, galpão, medido).

## 7. Coeficientes de norma (a ferramenta não mexe)

A norma de vento e a de estrutura de aço não estão no repositório. Estes números são de partida. **Pré-cálculo para estudo; projeto final com engenheiro responsável (ART).**

"Para que lado pesa" foi medido mexendo 10% em cada número em dois galpões de exemplo (20 × 40 m, pilar de 6 m; e 40 × 100 m, pilar de 9 m; treliça), olhando o peso do aço e o concreto das sapatas.

| Número | Valor | Para que lado pesa | O que deu para conferir | Para o engenheiro |
|---|---|---|---|---|
| aco.E_MPa | 200000 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| aco.fy_perfil_W_MPa | 345 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| aco.fy_perfil_dobrado_MPa | 250 | número menor = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| aco.fator_resistencia | 0,9 | número menor = obra mais pesada (mais cara) | reduz a resistência do aço (lado seguro) | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.sobrecarga_cobertura_kN_m2 | 0,25 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.vento_V0_padrao_m_s | 40 | número maior = obra mais pesada (mais cara) | a tela avisa que é valor de partida | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.fator_vento_terreno_S2 | 0,9 | número maior = obra mais pesada (mais cara) | a tela avisa que é fixo | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.coef_pressao_parede | 0,8 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.coef_succao_cobertura | 1,2 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.gamma_permanente | 1,4 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | aumenta a carga (lado seguro) | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.gamma_variavel | 1,5 | número maior = obra mais pesada (mais cara) | aumenta a carga (lado seguro) | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| cargas.gamma_permanente_favoravel | 1 | número menor = obra mais pesada (mais cara) | não aumenta o peso que ajuda (lado seguro) | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.inclinacao_padrao_graus | 10 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.inclinacao_max_graus | 45 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.flecha_arco_sobre_vao | 0,14 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.altura_trelica_sobre_vao | 0,1 | número menor = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.espacamento_porticos_padrao_m | 6 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.vao_min_por_modulo_m | 4 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.vao_max_por_modulo_m | 40 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| geometria.junta_dilatacao_a_cada_m | 100 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| flechas.terca | 180 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| flechas.viga_portico | 250 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| pilar.esbeltez_max | 200 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| pilar.k_eixo_forte | 2 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| pilar.travamento_eixo_fraco_lateral | 0,5 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| fundacao.tensao_solo_kPa | 150 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| fundacao.aco_ca50_kg_por_m3 | 60 | não muda os galpões de exemplo (mexer 10% não troca nenhuma peça) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| fundacao.lado_min_sapata_m | 0,8 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| fundacao.altura_sapata_m | 0,5 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| fundacao.peso_concreto_kN_m3 | 25 | número menor = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| acrescimos.ligacoes_chapas | 0,1 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |
| acrescimos.contraventamento_kg_m2 | 0,8 | número maior = obra mais pesada (mais cara) | sem conferência possível no repositório | pré-cálculo para estudo; projeto final com engenheiro responsável (ART) |

## 8. O que não dá para conferir com os dados de hoje

- **Ampliação e reforma:** as licitações são de prédio público (escola, posto) e a receita é de casa: as quantidades não são do mesmo tipo de obra. O que existe é o fator medido de "prédio coletivo" (dados/opcoes.json, medido).
- **Terraplenagem:** o volume de terra das obras depende do desnível de cada terreno, que as planilhas não dizem; o desnível "equivalente" sairia do próprio volume (conta em círculo).
- **Pintura (aba):** só 3 obras dizem a área pintada e a área construída juntas: poucas obras para conferir.
- **Piscina, fossa, poço, caixa d'água, energia solar e telhado:** as obras gravadas trazem preço, não quantidade por unidade. Estão conferidas só pelo preço total (margem medida de cada aba).
- **Calçada:** a quantidade é 1 m² de piso por m² de calçada (geometria); as espessuras variam com o tipo e há menos de 5 obras por tipo com a mesma camada.
- **Sobrado, padrão médio e alto:** não há obra real desses tipos no repositório.
