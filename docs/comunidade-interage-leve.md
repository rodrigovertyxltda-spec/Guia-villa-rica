# Interage mais leve: o que muda no servidor da Comunidade

Escrito em 19/12/2026, junto com as telas novas do Interage (perfil em grade, "Agora na obra", "Vídeos de obra",
publicar em dois toques, comentário rápido, "Admirar" e "Acompanhar"). Hoje tudo roda **só no aparelho**, no modo
demonstração (`js/servicos/comunidade/demonstracao.js`, que imita estas mesmas rotas sobre o IndexedDB). Este
documento diz o que o servidor precisa ter a mais, em cima das rotas `/v1/comunidade/*` que já existem.

O cliente HTTP é `js/servicos/comunidade/servidor.js`. Ids seguem a mesma regra de sempre: 16 letras/números
(`/^[A-Za-z0-9]{16}$/`). Erros no mesmo formato de hoje (`{ erro, campos? }` com 401/403/404/409/422/429).

## Palavras (não trocar no servidor)

- **Admirar** é a curtida. Na tela: "Admirar" / "Admirado" / "N admiraram". O campo continua `curtidas` e a rota
  continua a que já existe (`PUT/DELETE /publicacoes/:id/curtida`).
- **Acompanhar** é seguir (sem ser amizade e sem nada "mútuo"). No perfil aparece "N obras · N seguidores · N seguindo".
- **Agora na obra** são as histórias de 24 horas. **Vídeos de obra** é o feed de vídeos curtos.

## 1. Vídeo curto (até 60 s)

`POST /midias` aceita um campo novo:

```
{ uso: 'publicacao' | 'historia', largura, altura, video?: { duracao: <segundos, 1..60> } }
```

Com `video`, a mídia só fica pronta depois de três envios:

| Rota | Corpo | Observação |
|---|---|---|
| `PUT /midias/:id/grande` | JPEG/WebP (capa) | a capa é um quadro do vídeo, feito no aparelho |
| `PUT /midias/:id/mini` | JPEG/WebP (capa pequena) | |
| `PUT /midias/:id/video` | `video/mp4`, `video/webm` ou `video/quicktime`, até **40 MB** | novo |
| `GET /midias/:id/video` | bytes do vídeo | novo; mesmas regras de quem pode ver a foto |

O servidor deve:

- recusar `duracao` acima de 60 s (conferir de novo no arquivo, não confiar só no número do aparelho) e arquivo acima
  de 40 MB (`422 imagem-invalida`, campo `midia`);
- tirar metadados (local, aparelho) do vídeo, como já faz com a foto;
- passar o vídeo pela mesma moderação das fotos (fila de análise quando precisar);
- se falhar no meio, o app apaga a mídia com `DELETE /midias/:id`.

Na publicação, cada item de `fotos` pode vir com `video: { duracao }`. Uma publicação com vídeo leva **um** vídeo
(e nenhuma outra foto).

## 2. Publicar em dois toques

O app agora publica direto (sem a tela de revisão) com `POST /publicacoes`, a mesma rota de sempre, com chave de
idempotência (`chave`). O que vai no corpo:

```
{
  tipo: 'obra' | 'dia-a-dia',          // "Vai para: Obras" ou "Pessoal"
  texto, fotos: [{ midia: idDaMidia }, ...],   // até 10 fotos ou 1 vídeo
  cidade: { nome, uf, codigo? },       // a do perfil
  marcados: [], visibilidade: 'todos',
  conferiFotos: true,                  // a pessoa viu a frase "Sem rosto de cliente, placa ou documento"
  extra: { lugar: 'meu' | 'cliente-deixou' | 'nao-da-para-saber' }   // tipo obra
      ou { pessoasNaFoto: 'nao' | 'deixou' }                          // tipo dia-a-dia com foto
  chave
}
```

As diretrizes curtas aparecem **uma vez** (na primeira publicação); a moderação no servidor continua igual
(filtro de golpe/contato, fila de análise, denúncia). Nada disso saiu do servidor.

## 3. Agora na obra (histórias de 24 horas)

| Rota | O que faz |
|---|---|
| `GET /historias` | `{ grupos: [{ autor: <perfil curto>, minha, todasVistas, itens: [historia...] }] }`. A minha primeiro; depois quem tem coisa nova; as vistas por último. Sem bloqueados e sem perfis escondidos. |
| `POST /historias` | corpo `{ midia, texto?, chave }` → `201 { historia }`. `midia` criada com `uso: 'historia'`. `texto` até o tamanho da legenda, passando pelo filtro de comentário. Idempotente pela `chave`. |
| `POST /historias/:id/visto` | marca que eu vi. |
| `GET /historias/:id/vistos` | **só o dono**: `{ itens: [{ perfil, em }] }`. Para os outros, 404. |
| `PUT` / `DELETE /historias/:id/admirado` | admirar / desfazer. |
| `DELETE /historias/:id` | só o dono; apaga a mídia junto. |

Uma história:

```
{ id, midia: { id, video?: { duracao } }, texto, criadoEm, expiraEm, visto, admirado, vistos?, exemplo? }
```

- `expiraEm` = `criadoEm` + 24 h. **Depois disso o servidor apaga a história e a mídia** (não só esconde).
- `vistos` (número) só vem para o dono.
- Responder a uma história abre conversa normal (`POST /conversas`); denunciar uma história vira denúncia do
  **perfil** (`#comunidade-denunciar-perfil-:id`), com o motivo de sempre.
- Histórias **não** têm "Compartilhar" (são temporárias e podem mostrar o dia a dia da pessoa).

## 4. Vídeos de obra

`GET /videos?cursor=` → `{ itens: [publicacao...], cursor }`. As publicações publicadas e visíveis que têm vídeo,
a mais nova primeiro, 10 por página. Mesmo filtro do feed (bloqueados, escondidas, situação).

## 5. Perfil em grade e Acompanhar

`GET /perfis/:id?aba=` aceita as abas novas `obras` (tipos serviço, trabalho e obra), `pessoal` (o resto) e
`videos`; `trabalhos` e `tudo` continuam valendo. A resposta ganha:

```
numeros: { obras, videos, seguidores, seguindo },
relacao: { ..., acompanho: true | false }
```

| Rota | O que faz |
|---|---|
| `PUT` / `DELETE /perfis/:id/acompanho` | acompanhar / deixar de acompanhar → `{ acompanho }`. Não dá para acompanhar a si mesmo nem perfil escondido/bloqueado. |
| `GET /eu/acompanhamentos?lista=me-acompanham\|acompanho&cursor=` | `{ itens: [perfil curto], cursor }`. Só o dono vê as próprias listas ("Quem acompanha você" e "Você acompanha"). |

Acompanhar **não** libera conversa nem nada além de ver as publicações públicas (que já são públicas). Não existe
selo de "mútuo".

## 6. Admirar (curtida) visível

`curtidas` (número) agora vem para **todo mundo** em cada publicação, não só para o dono, porque a tela mostra
"N admiraram". A lista "Quem admirou" continua só para o dono.

## 7. Compartilhar

Só no aparelho: usa o compartilhar do celular (ou copia o link). Só publicação **pública**; o texto é
"Olha este trabalho no Já deu Obra Interage" + o link `#comunidade-publicacao-:id`. Nenhum dado pessoal vai junto.
O servidor não precisa de rota nova; se quiser contar compartilhamentos depois, é opcional.

## 8. Dados de exemplo

`dados/comunidade-exemplo.json` ganhou: 3 publicações com "vídeo" (desenhos animados em SVG, não vídeo de verdade),
5 histórias de exemplo (contadas a partir da hora em que o app abre, para não vencerem) e a lista `acompanham`.
Tudo com selo "exemplo", sem telefone, CPF, e-mail ou foto de pessoa real. No servidor de verdade, esses exemplos
**não** devem ir para o banco.
