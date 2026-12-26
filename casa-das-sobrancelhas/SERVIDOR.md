# Casa das Sobrancelhas — Estrutura para o servidor (VPS)

Este site funciona **sozinho**, sem servidor (dados no próprio aparelho, via `localStorage`).
Quando houver um **VPS**, ele passa a:
1. Receber cada agendamento feito no site.
2. Guardar a agenda num banco de verdade (acessível de qualquer aparelho).
3. **Disparar o WhatsApp automático** de confirmação e o **lembrete 30 min antes** — isto é o que o site sozinho NÃO consegue fazer.

## Como o app liga no servidor
Na área da Eliane → Configurações → campo **"Servidor (VPS)"**, basta colar o endereço (ex.: `https://api.casadassobrancelhas.com.br`).
A partir daí, ao confirmar um agendamento, o site faz:

```
POST {servidor}/api/agendamentos
Content-Type: application/json

{
  "nome":    "Maria Silva",
  "whats":   "61 98888-7777",
  "email":   "maria@email.com",
  "servico": "Design de sobrancelhas",
  "data":    "2026-12-28",   // AAAA-MM-DD
  "hora":    "14:00",
  "obs":     "",
  "origem":  "site"
}
```
Resposta esperada: `200 OK`. O site não trava se o servidor estiver fora do ar (o agendamento continua salvo no aparelho).

## O que o VPS precisa ter
1. **Endpoint `POST /api/agendamentos`** — valida e grava no banco (Postgres/MySQL/SQLite).
   - Enviar na hora um WhatsApp de **confirmação** pra cliente e pra Eliane.
2. **Agendador (cron/worker)** rodando o tempo todo:
   - A cada minuto, procura agendamentos cujo horário é daqui a ~30 min e que ainda não foram lembrados.
   - Dispara o WhatsApp de lembrete e marca `lembrado = true`.
3. **Integração de WhatsApp** — uma destas:
   - **WhatsApp Cloud API (oficial, Meta)** — número verificado, templates aprovados, custo por conversa. Mais robusto/legal.
   - **Biblioteca não-oficial** (ex.: baileys/venom via QR do número da Eliane) — grátis, porém com risco de bloqueio e sem garantia. Serve pra testar.
4. **CORS liberado** pro domínio do site (GitHub Pages) para o `POST` funcionar do navegador.
5. **HTTPS** (Let's Encrypt) — obrigatório, o site é https.

## Sugestão de stack simples
- Node.js + Express (ou Fastify) + Postgres.
- Fila/relógio com `node-cron` ou BullMQ.
- WhatsApp: começar com Cloud API oficial.

## Campos do agendamento (modelo de banco sugerido)
`id, nome, whats, email, servico, data, hora, obs, status, criado_em, lembrado(bool), confirmado(bool)`

## Importante
- O número de lembrete/confirmação sai do **número oficial** que o VPS controlar — não precisa ser o WhatsApp pessoal da Eliane.
- Enquanto não houver VPS, o app já: salva na agenda, abre o WhatsApp pronto pra cliente confirmar, gera lembrete no calendário do celular dela (.ics, 30 min antes) e mostra pra Eliane os próximos horários com botão "Lembrar no WhatsApp".

## Pagamento online (Pix) — porta pronta
A sala de aula já tem a **porta do pagamento** aberta pro gateway. Na área da Eliane → **Pagamento online (Pix)**, cola-se o link de cobrança (Mercado Pago, InfinitePay, Asaas, Pagar.me, etc.). Com o link preenchido, aparece o botão **"Pagar com Pix"** nos cards de venda (aula ao vivo e consultoria).

- Guardado em `D.config.pagamento = { ativo, link, texto }` no `localStorage`.
- Função `pagarPix()` abre o `link` numa aba nova; `pagamentoAtivo()` só libera o botão se o link for `https://`.
- **Sem link = continua só no WhatsApp** (nada quebra).
- Para o VPS: no futuro, em vez de um link fixo, o servidor pode gerar uma cobrança Pix por aluno/aula (QR Code + copia-e-cola) e confirmar o pagamento por webhook do gateway, liberando a vaga/aula automaticamente. O ponto de entrada no app é a função `pagarPix()` — é só trocar o `window.open(link)` por uma chamada ao `{servidor}/api/pix`.
