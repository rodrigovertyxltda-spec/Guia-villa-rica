# Motor de cálculo — estimativa de obra e cobertura em aço

Duas partes:

1. **Estimativa de custo** (`src/estimar.js`): 14 opções de obra (casa, ampliação, reforma, telhado, galpão, muro, piscina, calçada, fossa, terraplenagem, pintura, poço artesiano, caixa d'água metálica, energia solar) e serviço avulso. Preço oficial SINAPI do estado, faixa que fecha a cada resposta e termômetro de precisão. Tudo em `docs/ESTIMATIVA.md`.
2. **Cobertura e galpão em aço** (`src/motor.js`): pré-dimensionamento (abaixo).

```js
import { estimador } from './src/estimar-node.js';
estimador.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 55 }, respostas: { padrao: 'medio' } });
```

---

Pacote separado do app. Não depende de nada (só Node 18+ ou navegador com módulos ES).

**O que faz:** recebe largura, comprimento, altura, telha e vento. Devolve:
- lista de peças com perfil e kg;
- kg de aço por m²;
- fundação (sapatas, concreto, aço CA-50);
- avisos;
- dados prontos para o 3D.

**O que não é:** projeto estrutural. É pré-dimensionamento para orçamento. O engenheiro faz o projeto e assina a ART.

## Usar

```js
import { calcularCobertura, compararSistemas } from './src/motor.js';

const r = calcularCobertura({ largura: 30, comprimento: 100, alturaPilar: 8, V0: 35 });
r.totais;    // kg de aço, kg/m², área de telha, terça escolhida
r.pecas;     // lista de peças
r.fundacao;  // sapatas, m³ de concreto, kg de CA-50
r.avisos;    // o que o usuário precisa saber
r.desenho3d; // pórticos, pilares, terças, telha
```

| Entrada | Padrão | Observação |
|---|---|---|
| `largura`, `comprimento` (m) | — | sem trava de 60 m; acima de 100 m de comprimento avisa a junta de dilatação |
| `alturaPilar` (m) | 6 | |
| `sistema` | `auto` | `auto` calcula `portico`, `trelica` e `arco` e fica com o mais leve |
| `telha` | `aco_trapezoidal` | também `aco_ondulada`, `termoacustica`, `policarbonato_alveolar`, `fibrocimento` |
| `pilares` | `metal` | ou `concreto` |
| `V0` (m/s) | 40 | vento da cidade; sem ele o motor avisa |
| `tensaoSolo` (kPa) | 150 | trocar pelo valor da sondagem |
| `espacamentoPorticos` (m) | 6 | |
| `uso` | `galpao` | `quadra` ou `cobertura` |

## Testes

`npm test` roda os testes da estimativa (14 opções nos 27 estados, termômetro, conta segura, fossa, galpão, serviço avulso, conferência com licitações reais, coerência entre opções) e 19 do motor de cobertura:
- uma grade de mais de 900 combinações (5 a 300 m, todos os sistemas e telhas);
- a conferência contra 14 obras públicas reais.

## Pastas

- `src/motor.js` — o cálculo.
- `src/secoes.js` — perfis W (do catálogo) e Ue (calculados pela geometria).
- `src/adaptador-app.js` — ponte com os modelos e o 3D do app.
- `dados/perfis-w.json` — 99 perfis W, com fonte.
- `dados/obras-reais-pncp.json` — 14 obras do PNCP, com link e a linha da planilha de cada número.
- `dados/constantes.json` — cada valor de partida, com a origem e a marca `conferir`.
- `src/estimar.js` e `src/estimar-node.js` — estimativa de custo.
- `dados/opcoes.json`, `dados/servicos-avulsos.json`, `dados/sinapi-2026-11.json`, `dados/casa-referencia.json`, `dados/obras-reais-casas.json` — dados da estimativa, cada número com fonte.
- `ferramentas/` — scripts que geram os dados (ver `docs/ESTIMATIVA.md`, seção 6).
- `docs/ESTIMATIVA.md` — estimativa: como ligar, termômetro, proposta de tela.
- `docs/INTEGRACAO.md` — para o Luiz encaixar no app.
- `docs/RELATORIO-ENGENHEIRO.md` — para o engenheiro revisar o método.
- `docs/ESTEIRA.md` e `ingestao/` — como obras reais do PNCP entram no banco (captura, extração, fragmentação, análise com IBGE).
- `dados/CATALOGO.md` — cada arquivo de dados com fonte e data.
- `exemplos/` — saídas de exemplo.
