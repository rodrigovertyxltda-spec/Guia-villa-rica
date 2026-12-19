# Esteira de dados de obras reais (`ingestao/`)

Como o banco do motor é alimentado com obras reais, sem número de memória. Python 3, só biblioteca padrão.
Para PDF usa `pdftotext` (poppler). Para .doc/.xls usa LibreOffice e para .rar usa `unar`, quando estão instalados.

## Os 4 passos

| Passo | Arquivo | O que faz |
|---|---|---|
| 1. Captura | `pncp.py` | Busca editais no PNCP e lê o valor estimado e o homologado. Baixa só os anexos que interessam (planilha, orçamento, projeto), até 80 MB cada. Grava `compra.json`, `arquivos.json`, `baixados.json` e `falhas.json` (o que não veio, com o motivo) na pasta da obra. |
| 2. Extração | `texto.py`, `planilha.py` | Transforma PDF, XLSX, XLS, ODS, ZIP e RAR (com pacotes dentro de pacotes) em texto e lê as linhas de serviço: item, base, código, descrição, unidade, quantidade, preço e total. |
| 3. Fragmentação | `fragmentar.py` | Cada linha ganha a etapa da obra (pelo grupo oficial do SINAPI ou por palavras) e a quantidade por medida (por m² de casa, por metro de muro...). |
| 4. Análise | `analise.py`, `ibge.py` | Leva cada valor ao mês do motor pelo custo do m² do estado (IBGE). Confere se a planilha foi lida inteira. Calcula mediana e quartis e tira obra fora do padrão, sempre com o motivo. Junta também a quantidade por m² de cada tipo de serviço (`quantidades`; os tipos estão em `dados/classes-quantidade.json`) e de cada composição por obra (`servicos[].porObra`), que o engenheiro automático usa (`docs/ENGENHEIRO-AUTOMATICO.md`). |

`esteira.py` liga os quatro:

```sh
# onde está o índice SINAPI completo (obrigatório para "obra"; não existe caminho padrão)
export SINAPI_IDX=/pasta/sinapi.json
# uma licitação (id do PNCP: cnpj-1-sequencial_ano)
python3 -I ingestao/esteira.py obra 18431155000148-1-000055_2026 casa <pasta> --medida 1077.2 --como "20 casas de 53,86 m²"
# junta todas as obras de uma opção numa pasta
python3 -I ingestao/esteira.py juntar casa <pasta> dados/esteira-casa.json
# série do IBGE (tabela 2296), quando sair mês novo
python3 -I ingestao/ibge.py baixar <pasta-download> && python3 -I ingestao/ibge.py montar <pasta-download> dados/ibge-custo-m2.json
```

### Índice SINAPI completo

O índice (`sinapi.json`, cerca de 25 MB) tem todas as composições e todos os insumos do SINAPI com o preço de cada estado. Ele não fica no repositório por causa do tamanho. É feito a partir da planilha oficial da Caixa, por um script do pacote:

```sh
# baixar da Caixa o arquivo SINAPI_Referência_AAAA_MM.xlsx do mês e rodar:
python3 -I ingestao/sinapi_indice.py SINAPI_Referência_2026_11.xlsx /pasta/sinapi.json
# conferir um índice que já existe contra a planilha (diz o que difere, ou "confere")
python3 -I ingestao/sinapi_indice.py SINAPI_Referência_2026_11.xlsx --conferir /pasta/sinapi.json
```

O script lê três abas, todas sem desoneração: `ISD` (insumos), `CSD` (composições, com o custo por estado) e `Analítico` (itens de cada composição). Nenhum número é digitado. Preço em branco na planilha fica vazio no índice.
Rodado sobre a planilha de 11/2026, ele reproduz o índice usado até aqui em todos os preços, descrições, unidades, grupos e itens. A única diferença é o campo `sit` das composições: no índice antigo ele trazia a descrição repetida, e agora traz a situação da planilha ("COM CUSTO" ou "SEM CUSTO"). Nenhuma conta usa esse campo.

Sem a variável `SINAPI_IDX`, ou com um caminho que não existe, a esteira para e explica em português o que fazer.

### Série do IBGE

`ibge.py baixar <pasta>` pede a série até o mês de hoje. Se esse mês ainda não foi publicado e o IBGE recusar, diga o último mês publicado: `ibge.py baixar <pasta> 202612`. É tudo ou nada: as 4 séries (total, material, mão de obra e variação) são baixadas e conferidas primeiro; só quando as 4 chegam inteiras os arquivos antigos são trocados e a data do download é gravada. Se uma delas falhar, nada é trocado e a pasta fica como estava.
A data do download e o endereço pedido ficam em `<pasta>/baixado.json`, e `montar` copia os dois para o campo `fonte` do arquivo gerado. Não há data nem mês fixo no código.

O mês para onde os valores são levados (o "mês do motor") vem de um lugar só: o campo `mes` da tabela `dados/sinapi-AAAA-MM.json`.

## Travas de qualidade (por que dá para confiar)

1. **Autoconferência de cada linha.** A linha só é contada quando quantidade × preço = total, com tolerância de 1% ou R$ 0,05. Isso derruba sozinho a leitura torta de coluna, o número de página e a data. A mesma conta decide o número escrito com espaço: "1 234,56" é lido como 1.234,56 (milhar com espaço); "10 5,00" são duas colunas coladas (10 e 5,00); e "10 500,00", que serve dos dois jeitos, fica com o jeito em que a conta da linha fecha.
2. **Material e mão de obra em colunas separadas.** Quando a linha traz preço de material, preço de mão de obra e preço total, as três contas fecham. Vale o total (o preço que é a soma dos outros dois), nunca só uma das partes.
3. **BDI medido, não suposto.** Primeiro, o BDI é a razão entre dois preços da mesma linha que mais se repete. Depois, cada linha diz se o preço dela tem BDI ou não. Exemplo: Governador Lindenberg (ES) declara 22,47% no cabeçalho, e a esteira mediu 22,47% em 192 linhas.
4. **Cópias e blocos da planilha.** O mesmo número de item voltando a aparecer indica outra cópia (sintética, com BDI, resumo). A esteira escolhe a cópia que fecha com o valor estimado. Se as linhas da "cópia" são outras (outro serviço ou outra quantidade no mesmo número de item), é um bloco que recomeçou a numeração (Bloco A, Bloco B): os blocos são somados quando a soma fecha melhor com o valor estimado. Cópia sem BDI e cópia com BDI nunca são somadas.
5. **Item do Excel.** No XLSX, o item guardado como número perde o zero do fim (1.10 chega como 1.1). A esteira conserta pela ordem: "1.1" logo depois de "1.9" com outro serviço é o 1.10.
6. **Cobertura.** É a soma das linhas ÷ o valor estimado no PNCP. Abaixo de 85% (planilha lida pela metade) ou acima de 115% (planilha repetida), a obra sai. Obra que sai por leitura não fica com valor por medida gravado.
7. **Segunda conferência.** Quando a planilha traz o total geral escrito, a esteira grava a soma das linhas ÷ esse total. Se o PNCP não publicou o valor estimado, a obra só entra quando a soma fecha com o total da própria planilha (entre 97% e 103%).
8. **Nada some sem aviso.** O que ficou fora da soma fica contado no campo `planilha.foraDaSoma` da obra: linhas repetidas (sem número de item, só quando várias linhas diferentes voltam a aparecer; uma linha igual solta, mesmo três vezes, é serviço de verdade e fica), cópias pequenas ou sem número de item, blocos que recomeçaram a numeração, e linhas que fecham a conta mas têm unidade que a esteira não conhece (com a lista das unidades e o valor). E cada arquivo da licitação fica anotado em `arquivos-lidos.json`, na pasta da obra: o tipo, se virou texto e, quando não virou, o motivo (recusado por ser grande demais, não abriu, saiu sem texto). **Linha negativa (desconto):** linha em que quantidade × preço dá total negativo não é serviço (não entra em etapa nem no BDI), mas o valor é descontado da soma e fica anotado em `planilha.descontos` (quantas linhas e quanto). **Descrição que é só palavra de unidade:** quando o texto do serviço é só "CAIXA", "PONTO" ou "CONJUNTO", a palavra fica como descrição e a unidade é a coluna seguinte; ela não vira unidade.
9. **Mesma data.** O mês da tabela vem da planilha, por exemplo "SINAPI 03/2025", "data-base 03/2025" ou "08-25 (DES.)" no padrão da Caixa. A palavra solta "base" ou "referência" não vale ("SUB-BASE DE BRITA 10-20" não é data). O mês lido é conferido contra a publicação: não pode ser depois dela nem mais de 24 meses antes (esse limite de 24 meses é provisório, ver "O que falta decidir"). Se a planilha não diz, ou o mês não passa na conferência, a esteira usa 3 meses antes da publicação e marca "suposto", com o motivo. O valor é levado ao mês do motor pelo índice do próprio estado.
10. **Fora do padrão.** Uma obra fora de [Q1 − 1,5·IQR ; Q3 + 1,5·IQR] sai, com o motivo escrito em reais (por exemplo "R$ por medida 13.805 acima de 3.617"). Só corta com 5 obras ou mais. A razão homologado ÷ estimado usa todas as obras que têm os dois valores no PNCP, e quem sai aparece pelo id da licitação.
11. **Nada baixado é executado.** Cada obra fica numa pasta própria. O endereço de cada anexo vem do PNCP e só é aceito se for `https://`. Download cortado no meio é apagado e pedido de novo na rodada seguinte. Pacotes com caminho para fora da pasta ou com link simbólico são recusados. ZIP, XLSX e RAR com mais de 400 MB abertos são recusados, com o motivo. O Python roda com `-I`.

## Resultado de hoje: casa popular (`dados/esteira-casa.json`)

São 12 licitações de 2025-2026. Ficaram 9 na conta e 3 saíram com o motivo:
- uma sem planilha legível;
- uma sem valor estimado publicado;
- Guiratinga (MT), com valor por m² acima da faixa (o número está no campo `fora` da obra).

| | R$/m² em 11/2026 |
|---|---|
| mediana | 2.957 |
| Q1 – Q3 | 2.768 – 3.000 |
| mín – máx | 2.453 – 3.391 |

A parte de cada etapa (mediana) está em `etapas`. Os serviços SINAPI que aparecem em pelo menos 1/3 das obras, com a quantidade por m², estão em `servicos`.

A conferência do motor (`npm run conferir`) usa esses valores, com a mesma data dos dois lados. A margem que resulta está em `docs/ESTIMATIVA.md`.

## O que falta decidir

- **Limite de 24 meses para o mês da tabela.** A esteira não aceita mês de tabela mais de 24 meses anterior à publicação da licitação (trata como texto lido errado e usa o mês suposto). Esse número é provisório e está em `analise.py` (`MESES_ANTES_MAX`). Nas 12 licitações de casa, o mês da tabela fica entre 3 e 10 meses antes da publicação. Falta o responsável técnico dizer qual é o maior atraso aceitável.
- **Mês suposto (3 meses antes da publicação).** Já existia e continua marcado como "suposto" em cada obra. Vale para 3 das 12 licitações de casa.
- **Soma entre 97% e 103%.** Quando o PNCP não publica o valor estimado, a obra só entra se a soma das linhas lidas ficar entre 97% e 103% do total escrito na própria planilha. Esse intervalo é **provisório**: é uma trava contra planilha lida pela metade, não vem de norma nem de dado medido. Está em `analise.py` (`SOMA_FECHA`). Falta decidir se fica assim (pendência 33 de `docs/RELATORIO-ENGENHEIRO.md`).
- **Limite do RAR.** O RAR não informa o tamanho antes de abrir. A esteira abre e só depois confere os 400 MB; se passar, apaga tudo. Para recusar antes de abrir seria preciso outra ferramenta.

## Testes

`teste/ingestao_test.py` usa só dados sintéticos e roda dentro de `npm test`. Cobre a leitura da planilha, as etapas, a análise, o IBGE, a leitura de XLSX e ZIP (com as travas de segurança), o PNCP (id, link, endereço seguro, download cortado), o índice SINAPI e este documento (os números citados aqui têm que bater com `dados/esteira-casa.json`).
