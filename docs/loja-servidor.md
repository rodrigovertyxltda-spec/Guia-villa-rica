# Lojas e profissionais: o pedido de orçamento (contrato para o servidor)

Escrito em 19/12/2026, junto com as telas novas "Lojas perto de você", "Profissionais perto de você", "Sou loja",
"Onde e quando atendo" e "Orçamentos e contatos" (Interage). Hoje tudo roda **só no aparelho**; este documento diz o
que o servidor precisa fazer para o pedido passar de um aparelho (cliente) para o outro (loja ou profissional).

Se este arquivo for juntado ao `docs/loja-servidor.md` antigo (o do checkout com Tijolos e Pix), esta parte vale para
o fluxo novo; a parte antiga continua valendo para o painel da loja piloto (`#painel-loja`).

## O que o app faz e o que ele não faz

- O cliente monta a lista **sem preço** (item, quantidade, unidade, observação) e escolhe **Entregar** ou **Vou
  retirar**. O app abre o WhatsApp da loja com a mensagem pronta e grava o pedido como **Enviado**.
- Quem dá o preço é a loja (ou o profissional), na resposta.
- **O app nunca processa pagamento.** Ele só anota o que foi combinado ("Pix", "dinheiro na entrega"...). O dinheiro
  vai direto do cliente para a loja ou o profissional, fora do app. O servidor também não deve receber, guardar nem
  repassar dinheiro neste fluxo.
- **Localização:** o GPS só é lido quando a pessoa toca em "Usar minha localização", e a coordenada fica no aparelho
  (serve só para calcular a distância). Na mensagem e no pedido vão **só bairro e cidade**; endereço completo nunca
  vai na mensagem automática. O servidor não deve pedir nem guardar coordenada do cliente.
- A coordenada da loja e do profissional (opcional, eles mesmos põem) é pública: é o que deixa o cliente ver a
  distância.

## Coleções no aparelho (hoje)

Seguem o padrão de `js/dados.js` / `js/nucleo/modelo.js` (`COLECOES_DO_INTERAGE`), ficam fora da sincronização
(`COLECOES_QUE_NAO_SINCRONIZAM` e `FICAM_NO_APARELHO` em `js/nucleo/colecoes-da-nuvem.js`):

- `contatosSalvos` — lojas e profissionais que o cliente "Adicionou" (ou que recebeu pedido dele).
  `{ id: 'loja-<ref>' | 'profissional-<ref>', tipo, ref, nome, sub, exemplo, em }`
- `orcamentosPedidos` — os pedidos (formato abaixo).

O cadastro da loja ("Sou loja") e o atendimento do profissional ficam na chave local `mercado`
(`js/servicos/mercado.js`). Quando o servidor existir, esses dois viram públicos (aparecem para os outros).

## O pedido

```
{
  id, tipo: 'loja' | 'profissional', ref (id da loja ou do profissional), nome, exemplo,
  conta (id de quem pediu), situacao, linha: [{ situacao, em, quem: 'cliente'|'vendedor', texto }],
  mensagem (o texto que foi para o WhatsApp), sub,

  // loja
  linhas: [{ item, nome, unidade, quantidade }], obs, entrega: 'entregar' | 'retirar',
  onde: { bairro, cidade, uf },

  // profissional
  servico, profissao, oQue, quando, onde: { bairro, cidade, uf }, medidas (texto curto da obra atual),

  resposta: null | (abaixo), respostaAnterior (quando pediu ajuste), ajustePedido (texto),
  pagamento: null | { forma, pago: boolean, obs },
  avaliacao: null | { nota: 1..5, comentario (até 200), em }   // só profissional
}
```

Resposta da **loja** (`validarRespostaDaLoja` em `js/nucleo/mercado.js`; valores em centavos):

```
{ itens: [{ nome, unidade, quantidade, preco|null, total }], taxa, total, prazo, formas: [..], validade, obs, simulada }
```

Resposta do **profissional** (`validarRespostaDoProfissional`):

```
{ valor, forma: 'total' | 'diaria' | 'm2', inclui, inicio: 'AAAA-MM-DD', formas: [..], sinal, obs, simulada }
```

`formas` só aceita: Pix, Dinheiro, Cartão na entrega, Boleto, Transferência (é texto; nada é cobrado pelo app).

## Situações e quem muda cada uma

Fonte única: `SITUACOES_DO_PEDIDO` e `ACOES_DO_PEDIDO` em `js/nucleo/mercado.js`. O servidor deve usar a mesma
tabela e **recusar** qualquer ação fora dela (quem errado ou situação errada).

| Ação | Quem pode | De | Para | Observação |
|---|---|---|---|---|
| responder | vendedor | enviado | respondido | grava `resposta` |
| nao-atende | vendedor | enviado | cancelado | |
| aceitar | cliente | respondido | aceito | profissional: a data `resposta.inicio` vira **ocupada** na agenda dele |
| recusar | cliente | respondido | recusado | fim |
| ajuste | cliente | respondido | enviado | guarda `respostaAnterior` e o texto do ajuste |
| pagamento | cliente | aceito | pagamento | grava `{ forma, pago, obs }` — só o combinado |
| pago | cliente | pagamento, saiu, pronto, comecou, terminado | (não muda) | marca `pagamento.pago = true` |
| saiu | vendedor (loja) | pagamento | saiu | só quando `entrega = 'entregar'` |
| pronto | vendedor (loja) | pagamento | pronto | só quando `entrega = 'retirar'` |
| recebi | cliente (loja) | saiu, pronto | recebido | fim; o cliente pode lançar a compra na obra |
| comecar | vendedor (profissional) | pagamento | comecou | |
| terminar | vendedor (profissional) | comecou | terminado | |
| concluir | cliente (profissional) | terminado | concluido | nota 1 a 5 obrigatória para concluir, comentário curto |
| cancelar | cliente | enviado, respondido, aceito, pagamento | cancelado | depois de "saiu/pronto/começou" não cancela pelo app |

Caminho da loja: enviado → respondido → aceito → pagamento → saiu (ou pronto) → recebido.
Caminho do profissional: enviado → respondido → aceito → pagamento → comecou → terminado → concluido.

Cada mudança acrescenta uma linha em `linha` (a linha do tempo que as duas pontas veem). O servidor grava `em` com o
relógio dele e `quem` pela sessão, nunca pelo que o aparelho mandou.

## Loja com vários vendedores (rodízio)

Uma loja pode ter vários números de WhatsApp (vendedores). Sugestão para o servidor:

1. O pedido entra na **fila da loja** (não de um vendedor).
2. O servidor escolhe o número do link `wa.me` por **rodízio** (o próximo da lista a cada pedido; quem está fora do
   horário dele pula a vez). O app hoje usa um número só; com o servidor ele pede o número na hora de abrir.
3. O pedido aparece no painel de **todos** os vendedores da loja como "Enviado".
4. **O primeiro que responder assume**: a ação `responder` grava `vendedor` no pedido, e a partir daí só ele (ou o
   dono da loja) faz `saiu`/`pronto`. Os outros veem "Atendido por Fulano".
5. Se ninguém responder em um tempo que a loja escolhe (ex.: 30 min no horário de funcionamento), o servidor avisa o
   próximo do rodízio. Fora do horário, o pedido espera a loja abrir e o cliente vê "A loja abre às ...".
6. Funciona com WhatsApp comum ou Business; o app não lê as conversas do WhatsApp, só abre o link.

O profissional é uma pessoa só: o pedido vai direto para ele.

## Exemplos e resposta simulada

As 5 lojas e os 5 profissionais de `dados/exemplos-mercado.json` são **exemplos**: selo "exemplo", sem telefone. Ao
tocar no WhatsApp de um exemplo aparece "Isto é um exemplo: na loja de verdade abre o WhatsApp dela". O orçamento de
um exemplo chega sozinho alguns segundos depois, com o selo "resposta simulada", e os passos do lado da loja avançam
pelo botão "Avançar (simulação)". O servidor **nunca** deve tratar um pedido com `exemplo: true` como pedido de
verdade (não manda para ninguém). Para trocar os exemplos por lojas reais, veja o começo do próprio JSON.
