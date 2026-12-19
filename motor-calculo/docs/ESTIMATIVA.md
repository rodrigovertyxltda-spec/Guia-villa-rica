# Estimativa de custo: 14 opções + serviço avulso (para o Luiz)

O estimador fica em `src/estimar.js`. Ele não lê arquivos: recebe os JSON de `dados/` e devolve o preço. Funciona no navegador e no Node. Valores sempre em **centavos** (inteiro).

## 1. Ligar

```js
// Node
import { estimador } from './motor-calculo/src/estimar-node.js';

// Navegador: carregue os mesmos 6 arquivos e chame criarEstimador
import { criarEstimador } from './motor-calculo/src/estimar.js';
import { calcularCobertura } from './motor-calculo/src/motor.js'; // só o galpão usa (ver nota em INTEGRACAO.md sobre o fs)
const ler = (n) => fetch(`/motor-calculo/dados/${n}`).then((r) => r.json());
const estimador = criarEstimador({
  opcoes: await ler('opcoes.json'),
  avulsos: await ler('servicos-avulsos.json'),
  sinapi: await ler('sinapi-2026-11.json'),
  casa: await ler('casa-referencia.json'),
  obras: await ler('obras-reais-casas.json'),
  reais: await ler('precos-reais.json'), // poço, caixa d'água metálica e solar: preço medido em licitações
  cobertura: calcularCobertura,
});
```

## 2. Funções

| Função | O que devolve |
|---|---|
| `listarOpcoes()` | as 14 opções: `id`, `titulo`, `absorve` (palavras que caem nela, para a busca) |
| `formulario(opcao, respostas)` | `entradas` (medidas) e `perguntas` com as opções. Perguntas que dependem de outra (ex.: "trocar encanamento?" só na reforma de banheiro e cozinha) aparecem quando valem |
| `estimar({ opcao, uf, entradas, respostas })` | a estimativa completa (abaixo) |
| `maisPedidos()` | os grupos do serviço avulso com até 6 serviços mais pedidos cada |
| `buscarServicos(texto)` | `servicos` que batem com o texto e `semReferencia` (ex.: "box", "portão": sem preço oficial, pede 3 orçamentos) |
| `estimarAvulso({ servico, uf, q, opcao })` | preço de um serviço avulso (`q` = quantidade; multiplica o kit inteiro) |

Resposta que não existe, opção avulsa que não existe ou opção que não cabe na medida dá erro com texto claro (ex.: reforma completa pede casa de 30 m² ou mais: a opção traz `areaMin` no `formulario`, para a tela esconder ou avisar).

Ids das opções: `casa`, `ampliacao`, `reforma`, `telhado`, `galpao`, `muro`, `piscina`, `calcada`, `fossa`, `terraplenagem`, `pintura`, `poco`, `caixa-dagua`, `energia-solar`.

Medida que depende de uma resposta (ex.: "consumo de luz" só na energia solar fotovoltaica) só vem em `entradas` quando a resposta pede. Mande para `formulario` as respostas que a pessoa já deu.

Erros (estado errado, medida fora do limite, resposta que não existe) saem como `Error` com texto em português.

## 3. O que `estimar` devolve

Exemplo completo em `exemplos/estimativa-casa-go-55m2.json`.

| Campo | Mostrar como |
|---|---|
| `referencia.{min,provavel,max}` | **Referência oficial**: o preço pela tabela da Caixa do estado (SINAPI), com BDI de construtora. Não é teto: é o preço de obra pública. |
| `porM2` | R$/m² (casa, ampliação, reforma, telhado, calçada) |
| `mercado` | **Faixa de mercado**: na casa, quanto as construtoras fecharam de verdade em licitação (76% a 98% da referência). No poço, na caixa d'água, no solar, na terraplenagem e na pintura, vem a faixa medida (preço fechado ÷ estimado nas licitações). Nas outras opções vem só `texto`. |
| `precisao.pct` | **Termômetro** de 25 a 100 |
| `precisao.rotulo` | "Estimativa inicial" / "Estimativa boa" / "Estimativa afinada" |
| `precisao.faixaPct` | quanto a faixa vai para baixo e para cima, em % |
| `precisao.proxima` | a próxima pergunta a fazer (a que mais mexe no preço) |
| `precisao.faltam` | perguntas sem resposta, da que mais mexe para a que menos mexe, com `supostoComo` (o que a conta supôs) e `impacto` (centavos) |
| `etapas` | quanto vai em cada etapa (telhado, fundação, ...), já com BDI, e o % |
| `linhas` | cada serviço: código SINAPI, descrição, quantidade, preço unitário, valor e fonte |
| `avisos` | mostrar todos |
| `revisarEngenheiro` | partes da conta que ainda são regra de geometria (não medida). Mostrar o selo "conta a conferir" |
| `fontes` | rodapé com link |

### Como o termômetro anda

- Só com as medidas (área, comprimento...) o termômetro marca **25%**.
- Cada pergunta respondida soma pelo seu peso: o peso é o quanto ela mexe no preço. Na casa, "Que telhado?" pesa mais que "Térrea ou sobrado?".
- Tudo respondido = **100%**.
- Pergunta que depende de outra (ex.: "trocar encanamento?" na reforma de banheiro) também pesa: o termômetro só chega a 100% quando ela é respondida.
- Pergunta sem resposta e sem padrão entra pela opção de preço do meio (`supostoComo`); ela não gera aviso nem selo "conta a conferir": isso só aparece para o que a pessoa escolheu.
- A faixa vai fechando junto: o que a pessoa não respondeu entra como "pode ser qualquer opção". Exemplo real (casa 55 m² em GO):

| Respostas | Termômetro | Faixa |
|---|---|---|
| só a área | 25% | -10% / +21% |
| + telhado | 43% | -8% / +21% |
| + padrão, esgoto, forro, banheiros, andares | 100% | -8% / +18% |

A margem que sobra no fim é medida (-8% / +18%, mais a variação do BDI entre construtoras): é o quanto 9 licitações reais, todas levadas ao mesmo mês pelo IBGE, variaram em volta da conta do motor (ver `dados/obras-reais-casas.json`, campo `conferencia`). Não é chute.

## 4. Proposta de tela (sugestão; a tela é sua)

1. **O que você vai fazer?** 14 cartões grandes (Casa nova, Ampliação, Reforma, Telhado, Galpão, Muro e cerca, Piscina, Calçada e piso, Fossa e esgoto, Terraplenagem, Pintura, Poço artesiano, Caixa d'água metálica, Energia solar) + um 15º: **Serviço avulso**.
2. **Medidas**: os campos de `entradas`. Estado vem do perfil.
3. **Resultado na hora**, já com a primeira faixa:
   - número grande: `referencia.provavel`;
   - embaixo: "de R$ X a R$ Y";
   - **termômetro** (barra de 0 a 100 com o `rotulo`);
   - botão **"Afinar a conta"** que faz `precisao.proxima` (uma pergunta por vez, opções em botões grandes, com "Não sei" que pula).
4. A cada resposta, chamar `estimar` de novo e animar o termômetro e a faixa.
5. Abaixo, duas caixas lado a lado:
   - **Referência oficial** (Caixa/SINAPI do estado, mês);
   - **Faixa de mercado** (o que construtoras fecharam em licitação), na casa, no poço, na caixa d'água, no solar, na terraplenagem e na pintura.
6. "Ver de onde vem" abre `etapas` (barras) e `linhas`.
7. Rodapé: `fontes` e `avisos`.

**Serviço avulso**: grupos (Eletricista, Encanador, Vidraceiro, Janela, Porta, Escada, Guarda-corpo) com os 6 de `maisPedidos()` em botões + caixa de busca (`buscarServicos`). Escolheu, pergunta a quantidade (`pergunta`, `un`) e mostra `estimarAvulso`. Se a busca cair em `semReferencia`, mostrar o texto "Não tem preço oficial... peça pelo menos 3 orçamentos".

## 5. De onde vem cada número

| Arquivo | O que tem | Fonte |
|---|---|---|
| `dados/sinapi-2026-11.json` | 287 composições usadas, preço nos 27 estados | SINAPI, Caixa, 11/2026, sem desoneração |
| `dados/casa-referencia.json` | 178 serviços com quantidade por m², por casa ou por banheiro | planilha da licitação de 20 casas de Monte Alegre de Minas (MG), PNCP |
| `dados/obras-reais-casas.json` | 12 licitações de casas, BDI de 11, preço fechado de 7, conferência do motor | PNCP (API de consulta e planilhas dos editais) |
| `dados/opcoes.json` | as 14 opções: perguntas, opções e o que cada resposta troca na lista | códigos SINAPI; regras de geometria marcadas `revisarEngenheiro` |
| `dados/precos-reais.json` | preço medido em licitações para o que o SINAPI não tem (poço, caixa d'água metálica, solar). Código `R:<id>` nas linhas; valor nacional com BDI; o motor tira o BDI e põe de novo, então o número final é o medido | PNCP (`n`, `como` e `obras` em cada item) |
| `dados/servicos-avulsos.json` | kits do serviço avulso | códigos SINAPI; metros de fio e cano por ponto medidos na casa de referência |

## 6. Atualizar quando sair SINAPI novo

1. Baixar as planilhas da Caixa e gerar o índice `sinapi.json` (mesmo formato).
2. `python3 -I ferramentas/montar_sinapi_subset.py <sinapi.json> dados` → grava `dados/sinapi-AAAA-MM.json` e o fator de estado.
3. Trocar o nome do arquivo em `src/estimar-node.js` (e no `fetch` do app).
4. `node ferramentas/conferir-casas.mjs --gravar` → refaz a margem medida.
5. `npm test`.

Para trocar a casa de referência: `python3 -I ferramentas/montar_casa_referencia.py <sinapi.json> <planilha.txt> dados/casa-referencia.json`. Para refazer as obras: `python3 -I ferramentas/montar_obras_casas.py <pasta-de-leitura> dados/obras-reais-casas.json` e depois o passo 4.
