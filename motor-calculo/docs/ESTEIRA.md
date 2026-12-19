# Esteira de dados de obras reais (`ingestao/`)

Como o banco do motor é alimentado com obras reais, sem número de memória. Python 3, só biblioteca padrão.
Para PDF usa `pdftotext` (poppler). Para .doc/.xls usa LibreOffice e para .rar usa `unar`, quando estão instalados.

## Os 4 passos

| Passo | Arquivo | O que faz |
|---|---|---|
| 1. Captura | `pncp.py` | Busca editais no PNCP e lê o valor estimado e o homologado. Baixa só os anexos que interessam (planilha, orçamento, projeto), até 80 MB cada. Grava `compra.json`, `arquivos.json` e `baixados.json` na pasta da obra. |
| 2. Extração | `texto.py`, `planilha.py` | Transforma PDF, XLSX, XLS, ODS, ZIP e RAR (com pacotes dentro de pacotes) em texto e lê as linhas de serviço: item, base, código, descrição, unidade, quantidade, preço e total. |
| 3. Fragmentação | `fragmentar.py` | Cada linha ganha a etapa da obra (pelo grupo oficial do SINAPI ou por palavras) e a quantidade por medida (por m² de casa, por metro de muro...). |
| 4. Análise | `analise.py`, `ibge.py` | Leva cada valor ao mês do motor pelo custo do m² do estado (IBGE). Confere se a planilha foi lida inteira. Calcula mediana e quartis e tira obra fora do padrão, sempre com o motivo. |

`esteira.py` liga os quatro:

```sh
# uma licitação (id do PNCP: cnpj-1-sequencial_ano)
python3 -I ingestao/esteira.py obra 18431155000148-1-000055_2026 casa <pasta> --medida 1077.2 --como "20 casas de 53,86 m²"
# junta todas as obras de uma opção numa pasta
python3 -I ingestao/esteira.py juntar casa <pasta> dados/esteira-casa.json
# série do IBGE (tabela 2296), quando sair mês novo
python3 -I ingestao/ibge.py baixar <pasta-download> && python3 -I ingestao/ibge.py montar <pasta-download> dados/ibge-custo-m2.json
```

O índice SINAPI completo, com todas as composições e insumos, vem da variável `SINAPI_IDX`.

## Travas de qualidade (por que dá para confiar)

1. **Autoconferência de cada linha.** A linha só é contada quando quantidade × preço = total, com tolerância de 1% ou R$ 0,05. Isso derruba sozinho a leitura torta de coluna, o número de página e a data.
2. **BDI medido, não suposto.** Primeiro, o BDI é a razão entre dois preços da mesma linha que mais se repete. Depois, cada linha diz se o preço dela tem BDI ou não. Exemplo: Monte Alegre de Minas declara 25,61% no cabeçalho, e a esteira mediu 25,61% em 180 linhas.
3. **Cópias da planilha.** O mesmo número de item voltando a aparecer indica outra cópia (sintética, com BDI, resumo). A esteira escolhe a cópia que fecha com o valor estimado.
4. **Cobertura.** É a soma das linhas ÷ o valor estimado no PNCP. Abaixo de 85% (planilha lida pela metade) ou acima de 115% (planilha repetida), a obra sai.
5. **Mesma data.** O mês da tabela vem da planilha, por exemplo "SINAPI 03/2025" ou "08-25 (DES.)" no padrão da Caixa. Se a planilha não diz, a esteira usa 3 meses antes da publicação e marca "suposto". O valor é levado a 11/2026 pelo índice do próprio estado.
6. **Fora do padrão.** Uma obra fora de [Q1 − 1,5·IQR ; Q3 + 1,5·IQR] sai, com o motivo escrito. Só corta com 5 obras ou mais.
7. **Nada baixado é executado.** Cada obra fica numa pasta própria. Pacotes com caminho para fora da pasta ou com link simbólico são recusados. O Python roda com `-I`.

## Resultado de hoje: casa popular (`dados/esteira-casa.json`)

São 12 licitações de 2025-2026. Ficaram 9 na conta e 3 saíram com o motivo:
- uma sem planilha legível;
- uma sem valor estimado publicado;
- Guiratinga (MT), com R$ 3.949/m², acima da faixa.

| | R$/m² em 11/2026 |
|---|---|
| mediana | 2.957 |
| Q1 – Q3 | 2.768 – 3.000 |
| mín – máx | 2.453 – 3.391 |

A parte de cada etapa (mediana) está em `etapas`. Os 175 serviços SINAPI que aparecem em pelo menos 1/3 das obras, com a quantidade por m², estão em `servicos`.

A conferência do motor (`npm run conferir`) usa esses valores: o motor erra no máximo -8% / +18% em volta da mediana, com a mesma data dos dois lados.

## Testes

`teste/ingestao_test.py` usa só dados sintéticos e roda dentro de `npm test`.
