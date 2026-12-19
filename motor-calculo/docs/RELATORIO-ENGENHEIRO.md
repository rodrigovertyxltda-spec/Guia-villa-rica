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

## Estimativa de custo (9 opções): pontos para o engenheiro

Método: quantidades de obra real × preço SINAPI 11/2026 do estado + administração local (casa) + BDI. Detalhes em `docs/ESTIMATIVA.md`.

**Casa.** Quantidades da planilha da licitação de 20 casas (53,86 m²) de Monte Alegre de Minas (MG), PNCP 18431155000148/2026/55. Conferida contra 8 licitações do mesmo projeto: a conta do motor fica dentro de -8% / +22% em volta da mediana (`dados/obras-reais-casas.json`, `conferencia`). A mediana é 0,876 porque as licitações usaram tabelas de meses anteriores; a atualização de preço medida em 4 delas foi de 1,06 a 1,19.

Pontos que **não são medidos** (marcados `revisarEngenheiro` na saída):

1. **Sobrado**: telhado e piso térreo pela metade; laje entre andares (101963, metade da área) e escada (102073, 0,9 m³). Viga e pilar a mais ficam só na margem de cima (+15%). Precisa de regra melhor.
2. **Padrão médio e alto**: troca de piso, revestimento, louça, porta e pintura por composições SINAPI. O que a tabela não tem (projeto, automação, esquadria grande) entra só como margem de cima: +10% (médio) e +30% (alto). Regra de cautela.
3. **Casa fora de 48 a 60 m²**: menor usa a margem medida em Guiratinga (42,71 m², +34% por m²); maior usa -10% / +5% (cautela).
4. **Administração local 5,61%**: medida em uma obra só (Monte Alegre).
5. **Ampliação "garagem/varanda" e "gourmet"**: elétrica a 30% da casa; pontos de água e esgoto da gourmet por contagem.
6. **Reforma**: parede do cômodo = 4 × √área × 2,6 m − 1,7 m² de porta. Reforma completa usa as razões da casa de referência (piso 0,881 m²/m², rodapé 0,692 m/m², parede pintada 2,09 m²/m², azulejo 0,445 m²/m²).
7. **Muro**: baldrame 30 × 40 cm (0,045 m³/m de concreto), pilarete 15 × 15 cm a cada 3 m, aço 1,6 kg/m e 0,6 kg/m de estribo. Conferir.
8. **Piscina**: não existe composição de piscina; a conta junta escavação, lastro, laje de fundo 12 cm (6 kg/m² de aço), alvenaria estrutural, manta, argamassa impermeável, azulejo e bomba. Filtro e casa de máquinas ficam fora. Margem +30%.
9. **Galpão**: aço pelo motor de cobertura; preço do kg = custo da tesoura de aço 92620 (12 m) ÷ 189,5 kg de aço da própria composição. Escavação = 1,5 × volume das sapatas.
10. **Escada avulsa**: 0,9 m³ de concreto por escada de 1 lance.
11. **Fossa**: tanque, filtro e sumidouro escolhidos pelo "PARA N CONTRIBUINTES" da descrição de cada composição. O sumidouro depende do solo (teste de infiltração): conferir.
