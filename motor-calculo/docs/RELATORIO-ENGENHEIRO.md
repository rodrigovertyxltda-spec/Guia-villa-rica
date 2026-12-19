# Relatório para o engenheiro revisor

O motor faz **pré-dimensionamento para orçamento**. Este relatório mostra o método, as hipóteses e a conferência com obras reais, para que você possa validar ou corrigir.

## Método
1. **Cargas** (kN/m² de projeção):
   - telha: peso calculado pela espessura;
   - estrutura: valor iterado;
   - sobrecarga: 0,25;
   - vento: q = 0,613·(V0·S2)², sucção com coeficiente 1,2.
2. **Combinações:**
   - gravidade = 1,4·g + 1,5·q;
   - sucção = 1,5·w − 1,0·g.

   Vale a maior das duas.
3. **Terças:** Ue com h/t ≤ 80, biapoiadas. Momento M = pL²/8, com resistência 0,9·fy·0,85·W e flecha L/180. Se nenhum Ue atende, o motor usa perfil W.
4. **Pórtico de alma cheia:** perfil W, com M = wL²/10 e flecha L/250 (com fator 0,6).
5. **Treliça plana:** altura L/10. Força no banzo F = M/h, com χ = 0,5. Diagonais e montantes pesam 0,6 × os dois banzos.
6. **Arco treliçado:** flecha L/7. Esforço no banzo N/2 + M_assimétrico/d, com χ = 0,5.
7. **Pilares:** perfil W para o vento na parede e o momento do pórtico, com esbeltez 2H/r ≤ 200.
8. **Acréscimos:** +10% para ligações e +0,8 kg/m² para contraventamento.
9. **Fundação:** sapata isolada por pilar, área = reação / tensão do solo.

Todos os valores estão em `dados/constantes.json`. Os que precisam de confirmação têm a marca `conferir: true`.

## Conferência com 14 obras públicas (PNCP, editais 2024–2026)
- **Arcos:** 6 de 6 caíram na faixa do motor (±15%).
  - Norte, Nordeste e Sudeste, com vento de 30 a 35 m/s: real 9,0 a 10,0 kg/m², motor 9,3 a 12,3.
  - Jóia (RS), com vento de 40 a 45 m/s: real 15,5, motor 13,2 a 15,9.
- **Treliça plana:** os editais variam de 5,9 a 29,6 kg/m², e o motor dá 11 a 24. Nos galpões pequenos o motor sai mais pesado que o edital. Peço revisão especialmente de:
  - χ;
  - o fator de alma;
  - o coeficiente de sucção.
- A lista completa, com link e a linha da planilha de cada número, está em `dados/obras-reais-pncp.json`.

## Pontos para decidir
1. Tabela de V0 por cidade (mapa de isopletas). Hoje o padrão é 40 m/s, com aviso.
2. Coeficientes de vento por geometria. Hoje usa um único coeficiente de sucção.
3. Terças contínuas (M = pL²/10), que deixam a estrutura mais leve.
4. Verificação de flexo-compressão nos pilares e banzos.
5. Distância máxima entre terças por telha, que deve vir da tabela do fabricante.

## Estimativa de custo (14 opções): pontos para o engenheiro

Método: quantidades de obra real × preço SINAPI 11/2026 do estado + administração local (casa) + BDI. Detalhes em `docs/ESTIMATIVA.md`.

**Casa.** Quantidades da planilha da licitação de 20 casas (53,86 m²) de Monte Alegre de Minas (MG), PNCP 18431155000148/2026/55. Conferida contra 9 licitações de casa popular lidas pela esteira (`dados/esteira-casa.json`), com cada valor levado a 11/2026 pelo custo do m² do estado (IBGE) e o BDI medido na própria planilha: a conta do motor fica dentro de -8% / +18% em volta da mediana (`dados/obras-reais-casas.json`, `conferencia`). A mediana é 0,911: na mesma data, as prefeituras orçam cerca de 9% abaixo da conta cheia do SINAPI (itens com quantidade menor que a casa de referência e preços próprios). Guiratinga (MT) ficou fora: R$ 3.949/m², acima da faixa de Tukey (R$ 3.734).

Pontos que **não são medidos** (marcados `revisarEngenheiro` na saída):

1. **Sobrado**: telhado, forro e piso térreo pela metade; laje entre andares (101963, metade da área) e escada (102073, 0,9 m³). Estrutura (viga, pilar, laje) conta em dobro, por cautela: assim o sobrado sai 5% a 4% mais caro que a térrea de mesma área (54 e 100 m²). Precisa de regra melhor.
2. **Padrão médio e alto**: troca de piso, revestimento, louça, porta e pintura por composições SINAPI. O que a tabela não tem (projeto, automação, esquadria grande) entra só como margem de cima: +10% (médio) e +30% (alto). Regra de cautela.
3. **Casa fora de 48 a 60 m²**: menor usa a margem medida em Guiratinga (42,71 m², +34% por m²); maior usa -10% / +5% (cautela).
4. **Administração local 5,61%**: medida em uma obra só (Monte Alegre).
5. **Ampliação "garagem/varanda" e "gourmet"**: elétrica a 30% da casa; pontos de água e esgoto da gourmet por contagem.
6. **Reforma**: parede do cômodo = 4 × √área × 2,6 m − 1,7 m² de porta (pintura usa o maior entre isso e 2,09 m²/m²). Reforma completa (a partir de 30 m²) usa as razões da casa de referência: demolição de piso e azulejo, piso 0,881 m²/m², rodapé, azulejo 0,445 m²/m², parede 2,09 m²/m², teto 0,881 m²/m², mais 1 banheiro inteiro e a pia e o encanamento da cozinha. (Atualizado no item 17.)
7. **Muro**: viga baldrame 15 × 30 cm numa vala de 30 × 40 cm (0,045 m³/m de concreto); pilarete 15 × 15 cm a cada 3 m com 4 barras de 8 mm (1,6 kg/m, aço 92761) e 0,6 kg/m de estribo. Conferir.
8. **Piscina** (conferida em 5 licitações reais, dados/obras-reais-piscina.json): não existe composição de piscina. A conta junta escavação, lastro, laje de fundo 12 cm, alvenaria estrutural **ou** concreto armado (pergunta nova: paredes 15 cm, 80 kg de aço por m³, fôrma 92415 nas duas faces), **argamassa polimérica 98555** (antes: manta + argamassa, cobrança dobrada), **pastilha 5×5 104617** (antes: azulejo 33×45, 3× mais barato que o usado nas obras) e bomba (0,5 CV até 30 m² de fundo, 1 CV acima). Antes da correção o real ficava 1,26–2,55× a conta; agora 0,96–1,62 (mediana 1,26). O que ainda falta e não tem preço oficial: filtro (R$ 2,1–2,8 mil em 3 obras), casa de máquinas, aquecimento (3 de 5 obras) e estacas (piscina elevada). **Pergunta ao engenheiro:** taxa de aço das paredes (as obras deram 18–59 kg por m² de espelho) e se a fôrma em duas faces é o certo para piscina enterrada.
8b. **Fossa** (conferida em 6 licitações reais, dados/obras-reais-fossa.json): (1) acima de 12 pessoas o motor punha 2 sumidouros 98065; o edital real usou um só. Agora usa um só, o maior, e manda pedir projeto (depende do solo). (2) A de alvenaria (composição oficial em bloco de concreto, tanque de 2,8 m³) saía o dobro das melhorias sanitárias reais (bloco cerâmico, tanque de ~1,9 m³). Recebeu fator medido 0,55 (n=3). Atenção: o fator foi medido nas mesmas 3 obras, então a conferência dela não é independente. Pré-moldado bate (Canoinhas/SC 1,08). Faixa nova: −27% / +19%.
9. **Galpão**: aço pelo motor de cobertura, só pórtico ou treliça (o mais leve que passa; arco fica fora porque o preço oficial é de tesoura); até 2 águas. Preço do kg = custo da tesoura de aço 92620 (12 m) ÷ 189,5 kg de aço da própria composição. Sapata: concreto 96556, armação 104918; escavação = 1,5 × volume das sapatas. **Conferido em 12 licitações reais de galpão** (PNCP 2024-2026, GO, MG, RS, PA e SP), todas levadas a 11/2026 pelo IBGE (`dados/obras-reais-galpao.json`). Sem ajuste, o motor ficava abaixo do real em todas, com mediana de 1,68 vez. Há duas causas medidas:
   - (a) A estrutura real custa 1,58 vez a conta do motor (12 obras, de 0,63 a 3,53). O SINAPI não tem estrutura de galpão fabricada por kg, e as prefeituras usam tabelas estaduais (GOINFRA 150204/150206, CDHU, SETOP) que pagam o kg cerca de 2,2 vezes mais caro. O peso do aço do motor está certo na média: 14,2 kg/m² real contra 13,7 a 17,5.
   - (b) A fundação real custa 4,68 vezes a sapata do motor (11 obras), porque as obras levam baldrame, fôrma, bloco e estaca.

   O motor aplica esses dois fatores, e a linha mostra "× fator medido em N licitações". Telha (1,11) e piso (1,10) ficaram sem ajuste. Depois do ajuste, o real fica entre 0,78 e 1,60 vez o motor (mediana 1,10); essa é a faixa. É calibração feita nas mesmas obras, não prova independente. **Peço ao engenheiro:** confirmar se o fator da fundação deve virar linhas (baldrame no perímetro) em vez de multiplicador.

   Também foram acrescentados o fechamento lateral (telha de aço 94213, meia altura ou inteira) e a calha (94228, nos dois lados). A pintura da estrutura fica como aviso.
10. **Escada avulsa**: 0,9 m³ de concreto por escada de 1 lance.
11. **Fossa**: tanque, filtro e sumidouro escolhidos pelo "PARA N CONTRIBUINTES" da descrição de cada composição. O sumidouro depende do solo (teste de infiltração): conferir.
12. **Laje no lugar do telhado**: sem telhado e sem forro; entra laje 101963, contrapiso 98546 (5% a mais), manta 98565, rufo 94231 (4 × √área), chapisco, emboço, massa e pintura do teto. Fica só 0,3% a 0,6% acima do telhado cerâmico na casa inteira (54 e 100 m²): parece barato; conferir aço e espessura da laje de cobertura.
13. **Trocas sem par na tabela**: no SINAPI não existe lavatório de padrão alto nem cumeeira de telha termoacústica, e a cumeeira de telha de aço (100326) está sem preço. O padrão alto usa o lavatório do médio. A termoacústica e a telha de aço ficam sem cumeeira (há nota no arquivo).
14. **Telhado (troca ou reforma)**: conferido em 11 licitações reais (PNCP 2024-2026; RS, SC, SP, PR, MG e PB), levadas a 11/2026 pelo IBGE (`dados/obras-reais-telhado.json`).
    - **Erro corrigido:** com "só trocar as telhas", a tesoura 92558 continuava na conta quando a telha era fibrocimento ou termoacústica. Agora sai (teste cobre as 5 telhas).
    - **Novidades:** telha de aço (94213) e a pergunta "Tem telhado velho para tirar?" (remoção 97647 e 97650).
    - **Resultado:** 8 obras na conta. Na mesma data, a licitação fica em mediana 14% abaixo da conta cheia do SINAPI, com faixa de -13% / +20%.
    - **Fora da conta, com o motivo:**
      - Selbach: só terças novas e telha semi-sanduíche própria.
      - São Bonifácio: telha termoacústica comprada por cotação.
      - Cruz Alta (fibrocimento): muitos prédios pequenos, com cumeeira de 0,75 m por m².
    - **Peço ao engenheiro:**
      - as obras reais têm cerca de metade das tesouras por m² que a casa de referência (0,024 a 0,030 contra 0,054). Os prédios são maiores; para casa, a referência fica.
      - A telha "sanduíche" das escolas sai mais barata que a 94216.

15. **Muro** (10 licitações reais, dados/obras-reais-muro.json): o bloco de concreto saía 1,4× abaixo do real. Agora leva baldrame 15×40 (0,06 m³/m), aço do baldrame 3,2 kg/m, cinta de amarração no topo (0,0225 m³/m, 1,6 kg/m) e impermeabilização do baldrame (0,64 m²/m), como nas obras: no total ~0,10 m³ e ~6,6 kg por metro (real: mediana 0,10 e 8). O tijolo cerâmico já batia e ficou como estava. Novas: "só chapiscado", "pintado de um lado" e "chão fraco" (broca 30 cm, 1,2 m por metro de muro). Resultado: 0,89–1,15 (mediana 1,01). **Pergunta ao engenheiro:** o tijolo cerâmico sem cinta no topo está certo para muro de divisa? (as obras de tijolo não tinham cinta e batem com a conta).
16. **Calçada** (10 licitações reais, dados/obras-reais-calcada.json): intertravado trocado para o código de passeio 92396; concreto separado em simples 6 cm (94990), com tela 6 cm (94992) e para carro 8 cm com tela (94994); regularização do subleito 100576 sempre; piso tátil 104658 (m² informados) e brita 10 cm opcional. Limites de entrada subiram (20.000 m², 5.000 m de meio-fio). Resultado: 0,83–1,09 (mediana 1,02); antes 0,74–1,71.
17. **Reforma** (30 licitações reais na conta, dados/obras-reais-reforma.json): todas de prédio público (sanitário de escola, refeitório, piso e pintura de prédio, reforma geral de posto ou casa funcional). Por m², saíram muito acima da conta de casa: banheiro 5,5×, cozinha 8×, piso 1,9×, pintura 1,9×, completa 3,4× (medianas). O motivo está nas planilhas: sanitário coletivo tem boxes com divisória de granito, 0,30 louça por m² (casa: 4 peças fixas), azulejo 2,8 m²/m²; cozinha de escola tem bancada inox, coifa e gás; a reforma geral troca também cobertura, forro, esquadrias e elétrica. Mudanças: (a) pergunta nova "casa ou prédio coletivo": coletivo multiplica pelo fator medido de cada tipo, com margem medida (ex.: banheiro −31%/+64%); casa fica com as quantidades da geometria do cômodo; (b) pintura: "precisa lixar e passar massa" (88495 parede, 88494 teto); (c) piso: vinílico (101727) e contrapiso novo (87630); (d) completa: perguntas de telhado, forro, fiação e portas/janelas junto (razões da casa de referência); (e) área até 2.000 m². **Atenção:** o fator foi medido nas mesmas obras, então a conferência mostra a dispersão, não é prova independente. Não achamos reforma de casa com planilha publicada. **Pergunta ao engenheiro:** a conta de casa (parede = 4·√A·2,6 − 1,7) serve para banheiro de casa? E o fator coletivo deve valer para comércio pequeno?
18. **Ampliação** (15 licitações reais, dados/obras-reais-ampliacao.json): (a) garagem/varanda coberta saía ~3× o real (R$ 1.350–1.580/m² contra 340–1.140): tirava parede, mas deixava piso, impermeabilização, fundação e estrutura de casa e telhado 1,36 m²/m². Agora: telhado ×0,77 (1,05 m²/m²), fundação e estrutura pela metade, sem piso (pergunta à parte: concreto 8 cm com tela). Ficou 0,53–1,38 (mediana 0,70) para casa; coletivo usa 0,70. (b) banheiro: parede e azulejo pela parede do cômodo, sem bancada de cozinha e tanque que vinham da casa; ficou 1,50–1,74. (c) nova "cozinha fechada" (azulejo 1,5×área, bancada, pia e pontos), com 1 obra só (1,38). (d) salas de escola: o motor fica ~20% caro (mediana 0,80), fator coletivo 0,80. (e) área até 600 m². **Pergunta ao engenheiro:** coberta com pilar e viga de concreto pela metade da casa é razoável para garagem de casa, ou o normal é estrutura metálica leve?
19. **Terraplenagem** (conferida em 11 licitações reais, dados/obras-reais-terraplenagem.json; margem medida −43%/+29%). Volumes iguais aos da ferramenta Nível do terreno: "plano no meio" corta e aterra área × desnível / 4 cada (101114 + 96385); "baixar até a rua" tira área × desnível / 2 (101134) e leva ao bota-fora (95875, × 1,25 de empolamento × distância). **Mudanças com as licitações:** (a) "subir" usava a 104738 (aterro de vala, sem a terra); agora pergunta de onde vem a terra e usa o preço medido do aterro completo: terra comprada R$ 100/m³ (4 obras) ou de jazida perto R$ 21/m³ (3 obras), com BDI; (b) a regularização 100576 saiu (só 1 de 12 obras tinha); (c) entrou o frete da máquina (mobilização), R$ 3.784 com BDI, medido em 1 só licitação de lote parecido; (d) lote até 3.000 m² saiu 1,78 vez a conta da tabela (4 obras): o motor aplica esse fator, menos no frete da máquina. Terra dura troca para 101119/101139 e pede engenheiro; rocha fica fora. Desnível acima de 1,5 m: aviso de arrimo/talude. **Pergunta ao engenheiro:** (a) lote de casa (200 a 500 m²) é menor que todas as licitações medidas (a menor tem 1.482 m²): o fator 1,78 e o frete de R$ 3,8 mil servem? (b) falta remoção de solo mole e expurgo.
20. **Pintura** (conferida por m² pintado em 13 orçamentos reais, dados/obras-reais-pintura.json; margem medida −61%/+41%). A pessoa diz a área do chão; a parede sai de max(perímetro do cômodo × 2,6 − 1,7 de porta; 2,09 × área). Teto = área. Fachada = 4·√(área/andares) × 2,6 × andares × 0,85. Nas licitações, m² pintado por m² construído deu 4 a 4,8 (o motor dá 4,2). Preço por m² do acabamento bate com o real (parede interna 12,72 contra 13,77; teto 15,45 contra 16,33; externa 18,76 contra 16,87, sem BDI). Pacote completo: mediana real ÷ motor 0,95, sem fator. Os mais baratos (0,40 a 0,67) passaram massa só em parte da parede; o motor passa na parede inteira quando a pessoa escolhe massa. Sem raspagem nem andaime na tabela: viram aviso e margem. **Pergunta ao engenheiro:** o 2,09 m²/m² vale para casa térrea comum? O 0,85 de desconto de vãos na fachada está bom?
21. **Poço artesiano, caixa d'água metálica e energia solar** (novas). O SINAPI não tem esses serviços inteiros, então o preço vem de licitações reais (`dados/precos-reais.json`, preço nacional, já com BDI), conferido em `dados/obras-reais-poco.json`, `-reservatorio.json` e `-solar.json`.
    - **Poço:** parte fixa + metro perfurado (12 obras); bomba = fixo + metro. A dispersão é grande (−63% / +119%): o preço muda muito com a rocha e a região. **Pergunta:** vale pedir o tipo de rocha ou a região do aquífero?
    - **Caixa d'água metálica:** preço por capacidade (5, 10, 15, 20, 30 e 50 mil litros; 17 obras), tubular ×0,85. Acima de 50 mil litros manda procurar profissional. A base de concreto (fixo + por mil litros) foi medida em **2 obras só**. **Pergunta:** a base deve ser calculada pela carga (sapata) em vez de preço médio?
    - **Energia solar:** parte fixa + kWp (15 obras); kWp = consumo ÷ 120 kWh por kWp ao mês. Laje/telha cerâmica ×1,05, no chão ×1,15 (regra de cautela). **Pergunta:** 120 kWh/kWp serve para o Brasil todo ou deve variar por estado (irradiação)?
    - **Aquecedor solar:** equipamento pelo SINAPI (103517 a 103523, por número de pessoas); instalação de 1 caso só (Curitiba), margem larga.
