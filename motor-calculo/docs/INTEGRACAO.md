# Encaixe no app — para o Luiz

> **Estimativa de custo das 10 opções e do serviço avulso:** ver `docs/ESTIMATIVA.md` (funções, termômetro e proposta de tela). Este arquivo trata do cálculo de cobertura e galpão em aço.

O motor é um pacote à parte. Você copia a pasta `motor-calculo/` e liga em três pontos. Nada no app precisa ser apagado.

## 1. Os três problemas que o Rodrigo viu, e onde estão

| Problema | Onde está no código atual | O que fazer |
|---|---|---|
| Só calcula até 60 m | `dados/modelos/serralheria-cobertura.json`: `comprimento.maximo: 60` e `largura.maximo: 30`. `dados/modelos/galpao.json`: `largura.maximo: 60`. `js/nucleo/levantamento.js`: `LIMITES.lado.maximo: 60` | Subir os máximos (sugestão: 300 m de comprimento e 120 m de largura). O motor divide em vãos e avisa a junta de dilatação, então não quebra. |
| Mistura cobertura metálica com policarbonato | `serralheria-cobertura.json`: um modelo só, com campo `telha` (1 = policarbonato, **padrão**; 2 = metálica) | Separar em dois modelos (`cobertura-metalica` e `cobertura-policarbonato`) ou, no mínimo, trocar o padrão para metálica e mostrar a escolha. Pelo motor: `adaptador-app.js` já traduz 1 → `policarbonato_alveolar` e 2 → `aco_trapezoidal`. Cada telha tem peso e distância de terça próprios. |
| Estrutura metálica não aparece no 3D | `js/nucleo/obra-3d.js` tem `receitaGalpao` (linha ~1180) e `receitaCoberturaMetalica` (~1317). No `jadeuobra.com.br`, `dados/instalacao.json` está com `planta3d: true`. | Conferir na versão publicada se as receitas são chamadas para esses tipos e se a camada `estrutura` está ligada. Se precisar redesenhar, use `paraObra3d(resultado)`: já entrega pilares, pórticos e terças em cm, com x = largura e y = comprimento, igual ao `obra-3d.js`. |

## 2. Como ligar

```js
import { calcularParaOApp } from './motor-calculo/src/adaptador-app.js';

// tipoModelo: 'galpao' | 'serralheria-cobertura' | 'quadra'
// completos: os campos que o usuário preencheu (os mesmos que vão para a receita do 3D)
const { resultado, desenho } = calcularParaOApp('galpao', completos, { V0: ventoDaCidade });
```

- **Orçamento:** `resultado.pecas` (kg por peça) e `resultado.totais.kg_aco_estrutura`. Preço = kg × preço do kg do estado (o app já tem a tabela de referência por UF).
- **Telha:** `resultado.totais.area_telha_m2`.
- **Fundação:** `resultado.fundacao.concreto_m3` e `aco_ca50_kg`.
- **Avisos:** `resultado.avisos`. Mostrar todos; o primeiro é sempre o da ART.
- **3D:** `desenho.pilares`, `desenho.porticos`, `desenho.tercas`.

## 3. Cuidados

- O motor lê `dados/*.json` com `fs` (Node). No navegador, troque as duas linhas de `ler()` em `src/secoes.js` por `import ... with { type: 'json' }` ou por `fetch`. O resto não muda.
- Não mostrar marca de fabricante. O catálogo W só fornece medidas.
- Vento (`V0`): enquanto não houver a tabela por cidade, o motor usa 40 m/s e avisa. Quando o engenheiro passar a tabela, é só mandar o `V0` certo.
- `npm test` dentro de `motor-calculo/` precisa continuar com 35 testes passando.
