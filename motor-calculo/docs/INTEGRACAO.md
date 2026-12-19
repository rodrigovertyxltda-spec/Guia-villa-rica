# Encaixe no app — para o Luiz

> **Estimativa de custo das 14 opções e do serviço avulso:** ver `docs/ESTIMATIVA.md` (funções, termômetro e proposta de tela). Este arquivo trata do cálculo de cobertura e galpão em aço.

O motor é um pacote à parte. Você copia a pasta `motor-calculo/` e liga em três pontos. Nada no app precisa ser apagado.

## 1. Os três problemas que o Rodrigo viu, e onde estão

| Problema | Onde está no código atual | O que fazer |
|---|---|---|
| Só calcula até 60 m | `dados/modelos/serralheria-cobertura.json`: `comprimento.maximo: 60` e `largura.maximo: 30`. `dados/modelos/galpao.json`: `largura.maximo: 60`. `js/nucleo/levantamento.js`: `LIMITES.lado.maximo: 60` | Subir os máximos (sugestão: 300 m de comprimento e 120 m de largura; o adaptador recusa acima disso, com erro em português). Pórtico e treliça são divididos em vãos com pilares no meio, e o motor avisa a junta de dilatação. **Arco não é dividido:** é sempre vão único. Acima de 40 m o arco sai da escolha automática; se o app pedir arco à força, limite a largura (sugestão: 40 m) ou mostre o aviso que vem junto. |
| Mistura cobertura metálica com policarbonato | `serralheria-cobertura.json`: um modelo só, com campo `telha` (1 = policarbonato, **padrão**; 2 = metálica) | Separar em dois modelos (`cobertura-metalica` e `cobertura-policarbonato`) ou, no mínimo, trocar o padrão para metálica e mostrar a escolha. Pelo motor: `adaptador-app.js` já traduz 1 → `policarbonato_alveolar` e 2 → `aco_trapezoidal`. Cada telha tem peso e distância de terça próprios. |
| Estrutura metálica não aparece no 3D | `js/nucleo/obra-3d.js` tem `receitaGalpao` (linha ~1180) e `receitaCoberturaMetalica` (~1317). No `jadeuobra.com.br`, `dados/instalacao.json` está com `planta3d: true`. | Conferir na versão publicada se as receitas são chamadas para esses tipos e se a camada `estrutura` está ligada. Se precisar redesenhar, use `paraObra3d(resultado)`: já entrega pilares, pórticos e terças em cm, com x = largura e y = comprimento, igual ao `obra-3d.js`. |

## 2. Como ligar

```js
import { calcularParaOApp } from './motor-calculo/src/adaptador-app.js';

// tipoModelo: 'galpao' | 'serralheria-cobertura' | 'quadra'
// completos: os campos que o usuário preencheu (os mesmos que vão para a receita do 3D)
const { resultado, desenho, orcamento } = calcularParaOApp('galpao', completos, { V0: ventoDaCidade });
```

- **`quadra` ainda não existe no app.** Em `dados/modelos/` não há modelo de quadra; a ponte já está pronta para quando ele for criado (campos `largura`, `comprimento`, `altura`).
- **Altura da cobertura:** o modelo `serralheria-cobertura` não tem campo de altura (só largura, comprimento, telha e calha). Enquanto não tiver, a cobertura é calculada com 2,8 m de altura de pilar. Para mudar, crie o campo `altura` no modelo.
- **Campo vazio e campo errado:** a altura (`peDireito` no galpão, `altura` na cobertura e na quadra) e a `telha` da cobertura usam o padrão só quando vêm vazios ou não vêm (galpão 5 m, cobertura 2,8 m, quadra 7 m, telha de aço). Se vierem preenchidos com algo que não serve (`'abc'`, telha `9`), o adaptador devolve erro em português em vez de trocar pelo padrão. Se `completos` vier nulo, o erro pede a largura e o comprimento.
- **Vento (`V0`):** se a cidade ainda não tem vento na tabela, `ventoDaCidade` chega `undefined` e o motor usa o vento de partida (40 m/s) com um aviso de que isso não é garantia de segurança. Se chegar `null`, zero, vazio ou texto que não é número, o motor dá erro que fala de vento. Texto com número (`'37,5'`) é aceito.
- **Orçamento:** use `orcamento` (já vem pronto):
  - `orcamento.aco_estrutura_kg`: kg de aço da estrutura (igual a `resultado.totais.kg_aco_estrutura`). Preço = kg × preço do kg do estado. A lista por peça está em `resultado.pecas`; no arco ela já inclui o tirante.
  - `orcamento.telha_m2`: área de telha.
  - `orcamento.fundacao_concreto_m3` e `orcamento.fundacao_aco_ca50_kg`: fundação que segura a carga para baixo **e** o vento puxando a cobertura para cima.
- **Fundação, cuidado com os dois números:**
  - `resultado.fundacao.concreto_m3` e `aco_ca50_kg` são da sapata **só pela carga para baixo**. Sozinhos ficam várias vezes abaixo da fundação real. Só servem junto com o fator medido nas licitações de galpão (é o que `src/estimar.js` faz: sapata × 4,68).
  - `resultado.fundacao.com_arrancamento` é a sapata que também segura o vento só com o peso do concreto (é o que vai em `orcamento`). É a conta mais cautelosa; o engenheiro costuma reduzir com estaca, bloco mais fundo ou contando a terra.
  - Não multiplique `com_arrancamento` pelo fator 4,68: dobra a conta.
- **Avisos:** `resultado.avisos`. Mostrar todos; o primeiro é sempre o da ART.
- **3D:** `desenho.pilares` (cada pilar com o seu `perfil`; os do meio são mais grossos que os das laterais), `desenho.porticos` (no arco, `tirante: true`: desenhar a barra ligando os dois apoios), `desenho.tercas`.
- **Pilar no meio:** perto do limite do vão livre (treliça de 30 a 40 m) o motor avisa quanto aço sairia com uma fila de pilares no meio. Se o usuário aceitar, mande `{ vaos: 2 }` no terceiro argumento. Quando a largura já sai dividida em vãos (treliça acima de 40 m, pórtico acima de 25 m), o aviso mostra quanto aço sairia com mais uma fila de pilares; para aceitar, mande `{ vaos: N }` com a quantidade de vãos que o aviso cita. A quantidade de vãos muda em degraus com a largura (60 m sai em 2 vãos, 60,5 m em 3), por isso o peso pode cair quando a largura passa de uma divisa: o aviso deixa isso à vista.
- **Distância entre pórticos (`espacamentoPorticos`):** opcional, padrão 6 m. O motor aceita de 2 a 20 m (trava contra número digitado errado, em `dados/constantes.json`); fora disso dá erro em português.
- **Arco, dois empuxos:** `resultado.sistema.empuxo_tirante_kN` é o empurrão do peso + sobrecarga, que o tirante segura (é o número que aparece no aviso). `empuxo_kN` (o mesmo que `empuxo_carga_que_manda_kN`) é o da carga que definiu os banzos; com vento forte ele é maior. `empuxo_como_ler` explica isso na própria saída.
- **Pilar sem travamento:** o pilar de aço é calculado contando com um travamento a meia altura nos pilares das laterais (o aviso diz isso). Para a conta sem esse travamento, mande `{ pilarTravadoMeiaAltura: false }`.

## 3. Cuidados

- O motor lê `dados/*.json` com `fs` (Node). No navegador, troque as duas linhas de `ler()` em `src/secoes.js` por `import ... with { type: 'json' }` ou por `fetch`. O resto não muda.
- Não mostrar marca de fabricante. O catálogo W só fornece medidas.
- Vento (`V0`): enquanto não houver a tabela por cidade, o motor usa 40 m/s e avisa. Esse número é só um ponto de partida: não é garantia de segurança, e há lugares em que o vento é maior. Quando o engenheiro passar a tabela, é só mandar o `V0` certo.
- Medidas: o adaptador aceita largura de 4 a 120 m, comprimento de 4 a 300 m e altura de pilar de 2,5 a 15 m (`dados/constantes.json`, `limites_app`; os mínimos são os do galpão em `dados/opcoes.json`). Galpão informado só pela área: a partir de 16 m². Na cobertura pequena (`serralheria-cobertura`) largura e comprimento começam em 1 m, como no modelo do app. Fora disso devolve erro em português, pronto para mostrar.
- `npm test` dentro de `motor-calculo/` precisa continuar com todos os testes passando (os do Node e os do Python; o próprio comando mostra a contagem).
