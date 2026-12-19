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
