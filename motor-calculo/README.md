# Motor de cálculo — estimativa de obra e cobertura em aço

Duas partes:

1. **Estimativa de custo** (`src/estimar.js`): 14 opções de obra (casa, ampliação, reforma, telhado, galpão, muro, piscina, calçada, fossa, terraplenagem, pintura, poço artesiano, caixa d'água metálica, energia solar) e serviço avulso. Valor de referência (SINAPI do estado; no poço, na caixa d'água e na energia solar com placas, preço medido em licitações; no aquecedor solar, equipamento pelo SINAPI e instalação por preço medido), faixa de mercado medida em licitações reais, faixa que fecha a cada resposta e termômetro de precisão. Tudo em `docs/ESTIMATIVA.md`.
2. **Cobertura e galpão em aço** (`src/motor.js`): pré-dimensionamento (abaixo).

```js
import { estimador } from './src/estimar-node.js';
estimador.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 55 }, respostas: { padrao: 'medio' } });
```

**Estado em 19/12/2026.** O motor passou por uma conferência (96 achados) e foi corrigido: a lista, achado por achado, está em `docs/CORRECOES-2026-12-19.md`. O que depende de engenheiro está em `docs/RELATORIO-ENGENHEIRO.md`, seção "Pendências para o engenheiro (dezembro/2026)". O motor **ainda não está ligado ao app**: nenhuma tela do site usa este pacote.

---

Pacote separado do app. Não depende de nada (só Node 18+ ou navegador com módulos ES).

**O que faz:** recebe largura, comprimento, altura, telha e vento. Devolve:
- lista de peças com perfil e kg;
- kg de aço por m²;
- fundação (sapatas, concreto, aço CA-50), pela carga para baixo e também pelo vento puxando a cobertura para cima;
- avisos;
- dados prontos para o 3D.

**O que não é:** projeto estrutural. É pré-dimensionamento para orçamento. O engenheiro faz o projeto e assina a ART.

## Usar

```js
import { calcularCobertura, compararSistemas } from './src/motor.js';

const r = calcularCobertura({ largura: 30, comprimento: 100, alturaPilar: 8, V0: 35 });
r.totais;    // kg de aço, kg/m², área de telha, terça escolhida
r.pecas;     // lista de peças
r.fundacao;  // sapata só pela carga para baixo; r.fundacao.com_arrancamento = a que também segura o vento
r.avisos;    // o que o usuário precisa saber
r.desenho3d; // pórticos, pilares, terças, telha
```

| Entrada | Padrão | Observação |
|---|---|---|
| `largura`, `comprimento` (m) | — | sem trava de 60 m; acima de 100 m de comprimento avisa a junta de dilatação |
| `alturaPilar` (m) | 6 | pilar de concreto (30x40 cm) só até 8,7 m |
| `sistema` | `auto` | `auto` calcula `portico`, `trelica` e `arco` e fica com o mais leve |
| `telha` | `aco_trapezoidal` | também `aco_ondulada`, `termoacustica`, `policarbonato_alveolar`, `fibrocimento` |
| `pilares` | `metal` | ou `concreto` |
| `V0` (m/s) | 40 | vento da cidade; sem ele o motor usa 40 m/s e avisa que isso não é garantia de segurança; valor que não é número dá erro |
| `tensaoSolo` (kPa) | 150 | trocar pelo valor da sondagem |
| `espacamentoPorticos` (m) | 6 | |
| `uso` | `galpao` | `quadra` ou `cobertura` |
| `vaos` | — | `2` põe uma fila de pilares no meio (o motor avisa quando isso economiza aço). Cada vão precisa ter pelo menos 4 m: número maior que isso dá erro em português |
| `pilarTravadoMeiaAltura` | `true` | `false` faz a conta do pilar de aço sem o travamento a meia altura |

## Testes

`npm test` roda tudo: **151 testes em Node e 79 em Python**, todos passando em 19/12/2026.

| Arquivo | Testes | O que confere |
|---|---|---|
| `teste/estimar.test.js` | 60 | as 14 opções nos 27 estados, faixa (mínimo nunca negativo, o conjunto de cenários nunca abre), termômetro (o menor de três números, rótulo pela mesma regra), poucas obras, número no jeito brasileiro, perguntas obrigatórias, faixa de mercado, serviço avulso, conferência com licitações reais contra o valor da tela |
| `teste/receitas.test.js` | 14 | as receitas de cada opção (sobrado, laje, reforma, terraplenagem, caixa d'água, ampliação) e de onde vem cada faixa de mercado |
| `teste/dados.test.js` | 15 | os arquivos de obras reais, a casa de referência e o SINAPI (fonte, link, mês-base, contagens) |
| `teste/motor.test.js` | 30 | cobertura e galpão em aço: grade de mais de 900 combinações (5 a 300 m, todos os sistemas e telhas), pilar, vento, fundação (sapata nunca abaixo do arrancamento), arco com tirante, limite de `vaos` |
| `teste/adaptador.test.js` | 11 | a ponte com os modelos e o 3D do app |
| `teste/calibracao.test.js` | 2 | o kg de aço do motor contra as 14 obras públicas reais |
| `teste/docs.test.js` | 11 | os documentos e os exemplos batem com o código e os dados |
| `teste/engenheiro.test.js` | 8 | o engenheiro automático (mediana e quartis, regra das 5 obras, origem gravada, aço, coeficientes de norma) e a varredura das 14 abas em GO, SP, MA e RS: mínimo maior que zero, nenhum valor inválido, custo não cai quando o tamanho sobe |
| `teste/ingestao_test.py` | 79 | a esteira (leitura de planilha, PNCP, IBGE, índice SINAPI) e os dois leitores de número lendo igual |

## Pastas

- `src/motor.js` — o cálculo.
- `src/secoes.js` — perfis W (do catálogo) e Ue (calculados pela geometria).
- `src/adaptador-app.js` — ponte com os modelos e o 3D do app.
- `dados/perfis-w.json` — 99 perfis W, com fonte.
- `dados/obras-reais-pncp.json` — 14 obras do PNCP, com link e a linha da planilha de cada número.
- `dados/constantes.json` — cada valor de partida, com a origem e a marca `conferir`.
- `src/estimar.js` e `src/estimar-node.js` — estimativa de custo.
- `dados/opcoes.json`, `dados/servicos-avulsos.json`, `dados/sinapi-2026-11.json`, `dados/casa-referencia.json`, `dados/obras-reais-casas.json`, `dados/precos-reais.json` — dados da estimativa, cada número com fonte.
- `ferramentas/` — scripts que geram os dados (ver `docs/ESTIMATIVA.md`, seção 6).
- `ferramentas/engenheiro-automatico.mjs` (`npm run engenheiro`) — confere as quantidades das receitas contra as obras reais e escreve `docs/ENGENHEIRO-AUTOMATICO.md`; com `-- --aplicar` grava o que mudou, com a origem. `ferramentas/medir-fatores.mjs` (`npm run medir`) mede de novo os fatores de reforma, ampliação e galpão. `ferramentas/gerar-exemplos.mjs` (`npm run exemplos`) regrava `exemplos/`.
- `docs/ESTIMATIVA.md` — estimativa: como ligar, termômetro, proposta de tela.
- `docs/INTEGRACAO.md` — para o Luiz encaixar no app.
- `docs/RELATORIO-ENGENHEIRO.md` — para o engenheiro revisar o método.
- `docs/CORRECOES-2026-12-19.md` — o que a conferência de 19/12/2026 achou e o que foi feito em cada achado.
- `docs/ESTEIRA.md` e `ingestao/` — como obras reais do PNCP entram no banco (captura, extração, fragmentação, análise com IBGE).
- `dados/CATALOGO.md` — cada arquivo de dados com fonte e data.
- `exemplos/` — saídas de exemplo, iguais ao que o motor calcula hoje (os testes comparam).
