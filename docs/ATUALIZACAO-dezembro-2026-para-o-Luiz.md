# Já deu Obra — o que mudou em dezembro de 2026 (para o Luiz)

Escrito em 19/12/2026 para o Luiz Felipe (VLR SISTEMAS E TECNOLOGIA LTDA) levar ao jadeuobra.com.br.

O app de referência é o link de teste: https://rodrigovertyxltda-spec.github.io/Guia-villa-rica/

O código está no GitHub, repositório `rodrigovertyxltda-spec/Guia-villa-rica`, ramo `main`.

O documento geral do projeto continua sendo o `PASSAGEM-para-o-Luiz.md`, na raiz. Este aqui junta **só o que foi combinado e feito agora**, na ordem em que você vai precisar.

---

## Sumário

1. Resumo em 1 minuto
2. Motor de cálculo (estimativa das 14 abas; pronto e testado, ainda não ligado ao app)
3. Ferramentas novas
4. O que saiu: "Medir com foto"
5. Seu Zé mentor
6. Menu "Mais" enxuto (de 37 para 10 itens)
7. Lojas no jeito delivery e profissionais com agenda e raio
8. Interage novo (perfil em grade, Agora na obra, Vídeos de obra)
9. O que o servidor precisa fazer
10. Regras que não podem ser quebradas
11. Onde está cada coisa e como testar
12. Decisões do Rodrigo e o que está em espera
13. Conferência no celular pequeno (360 px)

---

## 1. Resumo em 1 minuto

| Parte | O que muda no jadeuobra.com.br |
|---|---|
| Motor de cálculo | Entrar com as 14 abas + Serviço avulso. Cada aba dá **dois valores**: o de referência (SINAPI 11/2026 do estado; no poço, na caixa d'água e na energia solar com placas é preço medido em licitações, que não muda por estado) e a **faixa de mercado** medida em licitações reais (PNCP). O **termômetro de precisão** sobe e a faixa fecha conforme a pessoa responde. **O motor está pronto e testado, mas ainda não está ligado ao app: a tela das 14 abas é trabalho seu.** |
| Ferramentas | Entram: Nível do terreno, Cor da parede pela foto, Fachadas de casa, Modelos de portão e Portão na foto. |
| Medir com foto | **Sai** do menu e do app. |
| Seu Zé | Vira mentor: explica papéis, impostos, meio ambiente, profissionais e ajuda o iniciante. |
| Menu Mais | Sai de 37 itens para 10 (tabela na seção 6). |
| Lojas e profissionais | Lojas perto, carrinho **sem preço**, pedido no WhatsApp da loja; profissionais com raio e agenda; tudo acompanhado no Interage até o "Recebi" ou o "Concluído". O app **não processa pagamento**. |
| Interage | Perfil em grade, histórias de 24 h ("Agora na obra"), "Vídeos de obra", publicar em 2 toques, comentário na hora. Botão **Acompanhar**; curtir vira **Admirar**. |

---

## 2. Motor de cálculo

**Onde está:** pasta `motor-calculo/`, um pacote separado com `package.json` próprio.

**Estado:** o motor ainda **não está ligado** ao app. Nenhuma tela do site chama o motor, e o link de teste não mostra os dois valores nem o termômetro. Hoje dá para testar o motor só pela linha de comando (seção 11). A tela das 14 abas é trabalho a fazer; a proposta está em `motor-calculo/docs/ESTIMATIVA.md`.

**Testes:** `cd motor-calculo && npm test`. Hoje: 151 testes em Node e 79 em Python, todos passando.

### 2.1 As abas

Casa nova, Ampliação, Reforma, Telhado, Galpão, Muro e cerca, Piscina, Calçada e piso, Fossa e esgoto, Terraplenagem, Pintura, Poço artesiano, Caixa d'água metálica e Energia solar, mais o **Serviço avulso**.

- **Caixa d'água metálica:** estima 5, 10, 15, 20, 30 e 50 mil litros. Fora disso o motor responde com um texto pronto: "Só fazemos a conta para caixa de 5 mil a 50 mil litros. Acima de 50 mil litros: procure um engenheiro."
- **Terraplenagem:** pede a área do terreno e o desnível, e calcula o volume sozinha. Não existe entrada de volume. O desnível pode vir da ferramenta Nível do terreno, mas essa ligação ainda não existe: é trabalho a fazer. O motor também pergunta como o terreno cai (degrau ou rampa por igual); a ferramenta Nível do terreno ainda só faz a conta do degrau.

### 2.2 De onde vêm os números

- **SINAPI 11/2026**, por estado. O recorte usado tem 286 composições, em `motor-calculo/dados/sinapi-2026-11.json`. Os 7.722 preços foram comparados um a um com a planilha oficial da Caixa: nenhum difere.
- **Obras reais** de licitações públicas (PNCP), cada uma com fonte, link e data.
  - Ficam em `motor-calculo/dados/obras-reais-*.json`: casas, ampliação, reforma, telhado, galpão, muro, calçada, piscina, fossa, terraplenagem, pintura, poço, reservatório e solar.
  - Os valores são atualizados pelo índice do IBGE até 11/2026.
  - Os casos fora da curva são retirados, sempre com o motivo escrito. Obra baixada e ainda não lida aparece como "não lida", separada.
- **Nenhuma obra do Complexo Villa Rica** entra no motor. Foi decisão do Rodrigo: só obra real com fonte.
- **Preço medido** (`dados/precos-reais.json`): usado no que o SINAPI não tem (poço, caixa d'água metálica, energia solar, aterro). É preço de licitação, já com BDI, igual no país inteiro: **não muda por estado**. A linha mostra "medido em N licitações reais (PNCP), preço nacional".
- O que não foi medido em obra real está escrito no dado e na tela como "regra de cautela, não medida".

### 2.3 Os dois valores e o termômetro

- **Valor de referência:** na maioria das abas, a conta pelo SINAPI do estado. No poço, na caixa d'água e na energia solar com placas, é preço medido em licitações; a saída avisa (`composicao.precoMedido`) e a tela deve trocar o rótulo para "Preço medido em licitações (igual no país inteiro)". Na energia solar esse rótulo só vale depois de a pessoa escolher placas: antes disso a faixa ainda inclui o aquecedor e o mínimo e o máximo mudam por estado.
- **Faixa de mercado:** o que as licitações realmente fecharam, nas 14 abas. Exemplo de texto, da terraplenagem: "Nas licitações de terraplenagem, o preço fechado ficou entre 60% e 98% do valor estimado pela prefeitura (mediana 75%, 10 licitações)." Com menos de 5 licitações (telhado, poço, fossa, pintura e piscina) o texto diz que são poucas.
- **Termômetro de precisão:** começa em 25% só com as medidas e sobe conforme a faixa fecha. Nunca anda para trás e só marca 100% quando não falta pergunta. Pedido do Rodrigo: "quanto mais informação, mais perto do custo".
- **Faixa:** começa larga (sem resposta, a obra pode ser a mais barata ou a mais cara) e fecha a cada resposta. O valor mínimo nunca é zero nem negativo.
- **Perguntas obrigatórias:** as que mudam a obra inteira (o que vai reformar, casa ou prédio, como fica o terreno, onde pintar, placas ou aquecedor) vêm primeiro. Sem elas o valor do meio é de uma opção suposta e sai marcado (`referencia.provavelSuposto`): a tela deve pedir a resposta antes de mostrar esse valor.
- **Formulário:** o `formulario()` só pede a medida que a resposta usa. Por exemplo, o consumo de energia só aparece se a pessoa escolher fotovoltaica.

### 2.4 Como ligar no site (trabalho a fazer)

| Arquivo | O que tem |
|---|---|
| `motor-calculo/docs/ESTIMATIVA.md` | As funções `estimar`/`formulario`, todos os campos da saída, o termômetro e a proposta de tela |
| `motor-calculo/docs/INTEGRACAO.md` | Cobertura e galpão em aço (vão até 300 m, metálica separada de policarbonato, 3D da estrutura) |
| `motor-calculo/docs/RELATORIO-ENGENHEIRO.md` | O método e, no fim, as "Pendências para o engenheiro (dezembro/2026)" |
| `motor-calculo/docs/CORRECOES-2026-12-19.md` | O que a conferência achou (96 pontos) e o que foi feito em cada um |
| `motor-calculo/dados/CATALOGO.md` | O que é cada arquivo do banco |
| `motor-calculo/exemplos/` | Saídas de exemplo, iguais ao que o motor calcula hoje |

Cuidado no navegador: `src/estimar.js` roda como está. O Galpão depende de `src/motor.js`, que hoje lê os dados do jeito do Node; sem trocar duas linhas em `src/secoes.js` (seção 9.3), o Galpão não carrega no navegador. As outras 13 abas e o serviço avulso funcionam.

### 2.5 O que mudou na conferência de 19/12/2026

O motor passou por uma conferência com 96 achados. Todos foram tratados (58 corrigidos, 37 corrigidos com pendência, 1 só documentado; lista em `motor-calculo/docs/CORRECOES-2026-12-19.md`). Os principais:

- **Valor mínimo negativo** (pintura, energia solar, reforma de prédio): corrigido.
- **Termômetro** que caía ou marcava "afinada" com a faixa aberta: corrigido.
- **Faixa da casa e do telhado** estava deslocada para cima: agora as obras reais caem dentro dela (casa com tudo respondido: -11% / +14%; as 9 obras reais da conferência ficam dentro).
- **Faixa de mercado** em número nas 14 abas (antes eram 6).
- **Degraus de preço** (terraplenagem em 3.000 m², casa em 48 e 60 m²): tirados.
- **Receitas** corrigidas: sobrado com laje, forro de laje, fiação da reforma, terraplenagem "plano no meio", base da caixa d'água, ampliação de banheiro.
- **Galpão em aço:** pilar mais forte (confere os dois sentidos e a carga do telhado), tirante no arco, fundação que segura o vento puxando para cima, avisos de vento sem promessa de segurança.
- **Esteira** (leitura das licitações): consertos de leitura de planilha (milhar "1.234.567", colunas de material e mão de obra, item 1.10, unidades, descontos) e 79 testes em Python.
- **Engenheiro automático** (`npm run engenheiro`): confere cada quantidade das receitas e o aço do galpão contra as obras reais licitadas (projetos assinados por engenheiros). Com 5 obras ou mais, o que estiver fora do miolo das obras é corrigido para a mediana real e grava de onde veio (`conferidoPor`). Com menos de 5, não muda e avisa. Na casa: 167 composições conferidas, 9 corrigidas (ex.: fôrma 1,53 → 0,98 m²/m²); casa de 55 m² em GO passou de R$ 160.928 para R$ 156.581. Aço do galpão até 15 m de vão bate com as obras (motor 15,85 kg/m², mediana real 15,16). Relatório em `motor-calculo/docs/ENGENHEIRO-AUTOMATICO.md`.
- **Poucas obras:** todo número tirado de menos de 5 licitações avisa na tela, e o termômetro não passa de 89%.

### 2.6 O que fica para o engenheiro

A lista inteira está em `motor-calculo/docs/RELATORIO-ENGENHEIRO.md`, seção "Pendências para o engenheiro (dezembro/2026)". Em todos os itens o motor já faz uma conta provisória e avisa o usuário. Os mais importantes:

- **Vento:** tabela de vento por cidade e por altura. Hoje o motor usa 40 m/s e avisa que não é garantia.
- **Pilar de aço:** a conta supõe um travamento a meia altura nos pilares das laterais. O engenheiro confirma a hipótese e troca a fórmula pela da norma.
- **Fundação do galpão:** o motor mostra a sapata que segura o vento só com o peso do concreto (conta mais cautelosa). O engenheiro escolhe a solução (estaca, bloco, terra por cima).
- **Sobrado e padrão médio e alto:** não há obra real para medir; a folga é regra de cautela.
- **Chuveiro:** o par de disjuntor e cabo fica para o eletricista ou engenheiro confirmar.
- **Poucas obras:** piscina (5 na conta), fossa (4) e alguns fatores saem de poucas licitações; há obras baixadas e ainda não lidas.

---

## 3. Ferramentas novas

| Ferramenta | Rota no app | Arquivos | O que faz |
|---|---|---|---|
| Nível do terreno | `#nivel` | `js/telas/nivel.js`, `js/nucleo/nivel.js`, `css/nivel.css` | Mostra o desnível do lote e a terra que se tira ou se põe. Mede de 3 jeitos: digitando, com o celular deitado numa tábua ou com mangueira de nível. |
| Cor da parede pela foto | `#cor-parede` | `js/telas/cor-parede.js`, `js/nucleo/cor-parede.js`, `css/cor-parede.css` | A pessoa toca na parede da foto e vê outra cor, mantendo a luz e a sombra. A foto não sai do celular. As cores usam nomes genéricos, sem marca de tinta. |
| Fachadas de casa | dentro de `#estilos` e de Projetos | `img/fachadas/*.svg` (9), `dados/estilos.json` (chave `fachadas`) | 9 modelos: térrea, platibanda, 2 águas, 4 águas, sobrado, contemporânea, colonial, com varanda e frente estreita. |
| Modelos de portão | `#portoes` | `js/telas/portoes.js`, `js/nucleo/portoes.js`, `dados/portoes.json`, `css/portoes.css` | 10 tipos, sem marca e sem preço, com "Antes de encomendar". |
| Portão na foto | `#portao-na-foto` | `js/telas/portao-na-foto.js`, `js/nucleo/portao-na-foto.js` | A pessoa marca os 4 cantos do vão e o portão aparece em perspectiva. A conta de perspectiva está em `js/nucleo/medir-foto.js`, que **fica no app**. |

Os textos das fachadas e dos portões levam o selo "exemplo". Vale uma revisão de arquiteto e de serralheiro.

---

## 4. O que saiu: "Medir com foto"

Decisão do Rodrigo: "tira, todo celular tem" (os celulares já vêm com régua de medida).

- **Saíram do app:**
  - a tela;
  - o item do menu;
  - a dica na barra e a opção no "Anexar";
  - o botão "Medir" da galeria;
  - os pontos de dúvida.
- **O Seu Zé** agora responde: "O app não mede pela foto. Meça com a trena e ponha na calculadora."
- **No jadeuobra.com.br:** tirar o item **"Medir com uma foto"** do menu Mais.

---

## 5. Seu Zé mentor

- **Lema:** "Com a tecnologia até eu aprendi coisa nova: agora explico obra do jeito que a gente fala."
- **Assuntos novos (11):**
  - documentação da obra;
  - impostos e tributos;
  - meio ambiente;
  - quando chamar engenheiro ou arquiteto;
  - papel de cada profissional;
  - dúvidas de iniciante (medida, centímetro, nomes de material).
- **Fontes:** 8 desses assuntos são orientação geral com fontes e sempre terminam com "confirme na prefeitura / com o contador / com o engenheiro".
- **Tom:** humor leve, trata todo mundo igual, do iniciante ao engenheiro.
- **Sempre marcado como IA.** Nunca se passa por uma pessoa.
- **Arquivos:** `dados/ajuda.json`, `js/nucleo/ajuda.js`, `js/nucleo/assistente-validar.js`, `js/telas/assistente.js`, `js/marca.js`.

---

## 6. Menu "Mais" enxuto (de 37 para 10)

Hoje o menu Mais do jadeuobra.com.br tem 37 itens numa lista só. No app de teste, as funções ficam em grupos.

**Proposta do Rodrigo:**

| Fica no Mais | O que entra dentro |
|---|---|
| Minhas obras | Cômodos, Datas, Resumo completo, Terminar a obra, Garantias da casa (passam para dentro da obra) |
| Fazer outra estimativa | — |
| Compras | Pedir material, Lista de material, Pedidos e preços, Guardar o preço de uma loja, Lojas onde eu compro, Mensagens das lojas, **Lojas perto de você** (seção 7) |
| Equipe | Chamar alguém para a obra, Bater o ponto, Pagar a equipe, **Profissionais perto de você** (seção 7) |
| Gastos e notas | Relatório de gastos, Notas fiscais |
| Projeto | Desenhos do projeto, Medir pela planta, Fachadas e cortes, Ideias de casa, Modelos de portão |
| Fotos e ferramentas | Tirar foto, Fotos de canos e fios, Nível do terreno, Cor da parede, Portão na foto |
| Financiar a obra | — |
| Seu Zé (IA) | — |
| Tijolos e conta | Tijolos, Meus dados, Avisos, Ajustes, Privacidade, Regras de uso, Sair, **Excluir minha conta** |

**Saem do menu:**
- **Medir com uma foto:** saiu do app.
- **Procurar dentro da obra:** a busca do alto já faz isso.
- **Quanto custa cada passo** e **Quanta gente eu preciso:** vão para dentro da obra / Passos.
- **De onde vêm os preços:** vira um link "de onde vem esse valor?" no resultado da estimativa.

**Atenção:**
- **Excluir minha conta** precisa continuar fácil de achar. As lojas de aplicativos e a LGPD pedem isso.
- **"Serralheiro"** aparece no menu de vocês e não sabemos o que é. Se for o perfil profissional, deve ir para Meus dados.

---

## 7. Lojas no jeito delivery e profissionais com agenda e raio

O contrato completo está em **`docs/loja-servidor.md`**.

### 7.1 Lojas perto de você

- **Cartão da loja:**
  - distância;
  - "Entrega no seu bairro", "Fora da área de entrega" ou "Retira na loja";
  - aberta ou fechada, e o horário em que abre ou fecha;
  - prazo de entrega;
  - taxa "a combinar".
- **Ordem:** perto primeiro, entrega hoje ou aberta agora.
- **Filtros:** Básico, Hidráulica, Elétrica, Acabamento, Tintas, Ferragens, Madeira e telhado.
- **Localização:** a cidade e o bairro do perfil, ou "Usar minha localização". O GPS só é usado com o toque da pessoa, e a coordenada **fica no aparelho**.
- **Itens sem preço:** nome, unidade, categoria e foto opcional.

### 7.2 Fluxo do pedido na loja

1. O cliente monta o carrinho sem preço, com observação, e escolhe **Entregar** (vão só o bairro e a cidade) ou **Vou retirar**.
2. **"Pedir orçamento no WhatsApp"** abre o WhatsApp da loja com a mensagem pronta. O pedido nasce no Interage como **Enviado**.
3. **A loja responde:** preço de cada item, total, taxa de entrega, prazo, formas de pagamento e validade.
4. **O cliente decide:** Aceita, Recusa ou Pede ajuste.
5. **Pagamento combinado:** o cliente marca como vai pagar e se já pagou. O pagamento é **direto com a loja, fora do app**.
6. **A loja marca** "Saiu para entrega" ou "Pronto para retirar".
7. **O cliente marca "Recebi"** e pode lançar a compra nos gastos da obra.

O pedido pode ser cancelado até o passo 6.

### 7.3 Profissionais perto de você

- **Raio sugerido por serviço** (o profissional pode mudar):

| Serviço | Raio sugerido |
|---|---|
| Pedreiro, pintor, eletricista, encanador, gesseiro, azulejista | 30 km |
| Serralheiro, marceneiro, vidraceiro | 40 km |
| Terraplenagem | 80 km |
| Poço artesiano, energia solar | 150 km |
| Arquiteto e engenheiro | 100 km + "atende online" |

- **Agenda:** dias da semana e turnos (manhã/tarde), as datas ocupadas num calendário do mês e a "próxima data livre".
- **Busca:** mostra só quem atende o local do cliente (a distância tem que estar dentro do raio daquele serviço). Tem o filtro "livre no dia".

### 7.4 Fluxo do pedido para o profissional

1. **O cliente pede o orçamento** (WhatsApp + Interage "Enviado").
2. **O profissional responde:**
   - valor (pelo serviço, por diária ou por m²);
   - o que está incluído;
   - data de começar (o app sugere a próxima data livre);
   - formas de pagamento;
   - se cobra sinal.
3. **O cliente aceita.** A data entra **ocupada** na agenda do profissional.
4. **Pagamento combinado:** sinal ou parcelas, fora do app.
5. **O profissional marca** "Serviço começou" e, depois, "Serviço terminado".
6. **O cliente conclui** e dá uma **nota de 1 a 5** com comentário. A nota só é liberada depois de concluído.

### 7.5 Interage: Contatos e orçamentos

- **Adicionar:** em qualquer loja ou profissional, guarda o contato. Pedir orçamento já adiciona.
- **No Interage:** tem o atalho **"Contatos e orçamentos"**, que mostra os contatos salvos e os pedidos com a linha do tempo de cada um.

### 7.6 Exemplos para testar

- **Quantidade:** 5 lojas e 5 profissionais, em Anápolis-GO, em bairros diferentes.
- **Tudo num arquivo:** `dados/exemplos-mercado.json`, que se troca fácil pelos cadastros reais. O começo do arquivo explica como.
- **Lojas:** cada uma tem um **mix pequeno**, de 6 a 8 itens, misturando material grande e miúdo, sem preço.
- **Marcação:** todos levam o selo **"exemplo"** e não têm telefone, CNPJ, CPF ou e-mail. O botão de WhatsApp só mostra o aviso "Isto é um exemplo".
- **Sem servidor:** os exemplos **respondem sozinhos** em uns 4 segundos, com o selo "resposta simulada". O botão "Avançar (simulação)" passa as etapas do lado da loja ou do profissional.

### 7.7 Arquivos

| Tipo | Arquivos |
|---|---|
| Novos | `js/nucleo/mercado.js` (regras), `js/servicos/mercado.js` (o que fica no aparelho), `js/telas/mercado/` (`comum`, `lojas`, `minha-loja`, `interage`, `profissionais`, `atendimento`), `js/telas/interage.js`, `css/mercado.css` |
| Mudados | `js/telas/loja.js` (as rotas de sempre abrem as telas novas; o checkout antigo com Tijolos e Pix ficou no código, mas **ninguém chega nele**), `js/telas/rede.js`, `js/telas/rede/busca.js`, `js/telas/profissional.js` |
| Coleções no aparelho | `contatosSalvos` e `orcamentosPedidos` |

---

## 8. Interage novo

O contrato está em **`docs/comunidade-interage-leve.md`**.

### 8.1 Palavras (decididas pelo Rodrigo)

| Em outros apps | No Já deu Obra |
|---|---|
| Seguir | **Acompanhar** / **Acompanhando** |
| Seguidores / seguindo | **seguidores** / **seguindo** (pode mostrar o número) |
| Curtir | **Admirar** ("Admirado", "N admiraram") |
| Stories | **Agora na obra** (some em 24 h) |
| Vídeos curtos | **Vídeos de obra** |

- **Proibido:** a palavra **"acompanhante"**, porque tem sentido ruim.
- **Sem rótulo de relação:** não usar "Parceiros de obra" nem nenhum selo de quem se acompanha. Acompanhar é só admirar o trabalho do outro.
- **Ações embaixo de cada postagem:** **Admirar**, **Comentar** e **Compartilhar**.
- **Sem copiar:** a inspiração vem dos jeitos de usar comuns às redes sociais. Nada de nome, ícone, cor ou tela igual a Instagram, WhatsApp ou TikTok.

### 8.2 O que mudou

- **Perfil em grade:**
  - cabeçalho com "N obras · N seguidores · N seguindo";
  - botões Acompanhar e Mensagem, e "⋯" com denunciar e bloquear;
  - abas **Obras**, **Pessoal** e (no próprio perfil) **Salvos**;
  - grade de 3 colunas, com marca de vídeo, que abre em tela cheia.
- **Agora na obra:**
  - bolinhas no alto;
  - foto ou vídeo com texto curto;
  - tela cheia com barras de progresso;
  - some em 24 h;
  - "Visto por" só o dono vê.
- **Vídeos de obra:** feed vertical em tela cheia, sem som automático, com vídeos de até 60 s e 40 MB.
- **Publicar em 2 toques:** escolher a mídia e publicar. As regras aparecem uma vez só, curtas, na primeira publicação.
- **Comentário rápido:**
  - campo sempre visível, e o comentário aparece na hora;
  - emojis rápidos;
  - dois toques na mídia admiram.
- **Barra de baixo do Interage:** Início, Vídeos, "+", Conversas, Perfil.
- **Segurança:** continua, mas discreta.
  - Denunciar e bloquear ficam no "⋯".
  - O filtro de golpe e de contato (telefone, Pix) e a idade mínima continuam.
  - A moderação do servidor não muda.

### 8.3 Arquivos

| Tipo | Arquivos |
|---|---|
| Novos | `js/telas/comunidade/leve.js`, `visor.js`, `historias.js`, `videos.js`, `rapido.js` e `perfil-grade.js` |
| Mudados | `js/servicos/comunidade*`, `js/telas/comunidade/*` (cartão, casca, início, publicação, entrar, textos), `css/comunidade.css` (seção "Interage leve") e `dados/comunidade-exemplo.json` |

---

## 9. O que o servidor precisa fazer

Hoje tudo roda **no aparelho**, em modo demonstração. Para funcionar entre aparelhos:

### 9.1 Pedidos (lojas e profissionais)

- **Levar o pedido e a resposta de um aparelho para o outro.** Estados, campos e "quem pode mudar cada etapa" estão em `docs/loja-servidor.md`.
- **Loja com vários vendedores:** fila da loja, e o **primeiro vendedor que responder assume** o pedido. Até o servidor existir, cada loja usa **um WhatsApp** (o WhatsApp Business, aberto no celular de cada vendedor).
- **Não receber, guardar nem repassar dinheiro** neste fluxo.
- **Não guardar a coordenada do cliente.** A coordenada da loja e do profissional é pública, porque eles mesmos a informam.
- **Nota de 1 a 5:** só depois do pedido "Concluído", e só de quem fez o pedido.

### 9.2 Interage

- **Vídeo:** `/midias/:id/video`.
- **Agora na obra:** `/historias*`, com `expiraEm` de 24 h e **apagar de verdade** quando expirar.
- **Vídeos de obra:** `GET /videos`.
- **Acompanhar:** `/perfis/:id/acompanho` e `/eu/acompanhamentos`.
- **Perfil:** os números do perfil e a relação `acompanho`.
- **Abas do perfil:** `obras|pessoal|videos`.
- **Admirar:** o número aparece para todos.
- **Detalhes:** `docs/comunidade-interage-leve.md`.

### 9.3 Motor

- **No navegador:** `src/estimar.js` roda como está. Para o Galpão, trocar o `fs` de `src/secoes.js` por `fetch` ou `import json` (`motor-calculo/docs/INTEGRACAO.md`, "Cuidados"). Carregar os dados com caminho relativo (o exemplo está em `motor-calculo/docs/ESTIMATIVA.md`, seção 1).
- **Vento:** o motor usa 40 m/s e avisa que isso não é garantia de segurança, até chegar a tabela por cidade.
- **Tela:** o motor ainda não está ligado ao app. Ligar é criar a tela das 14 abas (seção 2.4).

---

## 10. Regras que não podem ser quebradas

1. **Pagamento desligado:** o app não processa pagamento até o Rodrigo dizer que está "rodando 100%". Pedido e orçamento vão só até "pagamento combinado".
2. **Exemplos sempre marcados:** selo "exemplo", sem telefone, CPF, CNPJ ou e-mail que pareça real. Nunca apresentar pessoa ou loja fictícia como real.
3. **Dados pessoais:**
   - localização opcional, e ela fica no aparelho;
   - endereço completo nunca vai na mensagem automática;
   - nada de CPF, renda ou dado de banco nas telas de crédito.
4. **Seu Zé:** sempre identificado como IA. Assunto de lei, imposto ou meio ambiente é sempre "orientação geral, confirme com o profissional".
5. **Marcas:** nenhuma logo de banco ou fabricante. Cores de tinta com nome genérico. A marca Constrular só aparece no link do GitHub.
6. **Motor:** só obra real com fonte, link e data. Nenhuma obra do Villa Rica. Nenhum número "de cabeça".
7. **Arquivos protegidos:** `data.json`, `fin.enc.json`, `cmp.enc.json` e `dl/`. Não mexer nem tentar abrir.
8. **Senhas:** só por telefone, nunca por escrito.
9. **Fotos e aprendizado:** só com autorização da pessoa, anonimizados e com revisão de advogado.

---

## 11. Onde está cada coisa e como testar

| Assunto | Onde |
|---|---|
| App (estático) | raiz do repo: `index.html`, `js/`, `css/`, `dados/`, `img/`, `sw.js`, `precache.json` |
| Motor de cálculo | `motor-calculo/` (`npm test`). Ainda não aparece no app |
| Contrato de lojas e profissionais | `docs/loja-servidor.md` |
| Contrato do Interage | `docs/comunidade-interage-leve.md` |
| Documento geral | `PASSAGEM-para-o-Luiz.md` |
| Exemplos de lojas e profissionais | `dados/exemplos-mercado.json` |

**Rodar em casa:** na raiz, `python3 -m http.server 8765` e abrir `http://localhost:8765/`.

**Cache do app:** quando mudar arquivo, troque a `versao` em `precache.json` e a `VERSAO` em `sw.js` (as duas iguais) e coloque os arquivos novos na lista do `precache.json`.

**Teste do motor (na linha de comando; ele ainda não aparece no link):**

1. `cd motor-calculo && npm test`: devem passar 151 testes em Node e 79 em Python.
2. Rodar uma estimativa de Casa nova, de dentro da pasta `motor-calculo/`:

```
node -e "import('./src/estimar-node.js').then(({ estimador }) => { const r = estimador.estimar({ opcao: 'casa', uf: 'GO', entradas: { area: 55 } }); console.log(r.referencia, r.mercado, r.precisao.pct, r.precisao.rotulo); })"
```

   A resposta traz o valor de referência com a faixa, a faixa de mercado e o termômetro em 25% ("Estimativa inicial"). O resultado inteiro está em `motor-calculo/exemplos/estimativa-casa-go-55m2.json`.

**Roteiro rápido de teste no link:**

1. **Início:** abrir o app. A conta de obra que aparece ali é a calculadora que o app já tinha (`js/nucleo/calculadora.js` e `js/nucleo/estimador.js`), não o motor novo. Os dois valores e o termômetro ainda não estão no link.
2. **Grupo Fotos:** abrir Nível do terreno, Cor da parede e Portão na foto.
3. **Lojas perto de você:**
   - montar o carrinho;
   - pedir o orçamento;
   - esperar a resposta simulada;
   - Aceitar, marcar o Pagamento combinado, Avançar (simulação) e marcar Recebi.
4. **Profissionais perto de você:** pedir orçamento ao pedreiro, aceitar, ver a data na agenda, concluir e dar a nota.
5. **Interage:**
   - ver Agora na obra;
   - publicar uma foto;
   - comentar;
   - Admirar;
   - abrir o perfil;
   - Acompanhar;
   - Vídeos de obra.

---

## 12. Decisões do Rodrigo (19/12/2026) e o que ainda está em espera

Decidido:
- "Pedir material" na barra continua abrindo o pedido da obra. Lá dentro, no fim da tela, tem o botão "Pedir numa loja perto", que abre Lojas perto de você (`js/telas/compras/pedidos.js`, só com a chave `loja` ligada).
- Um WhatsApp por loja (WhatsApp Business dividido pelos vendedores) até o servidor fazer o rodízio de vendedores.
- Raios aprovados: 30 km pedreiro, pintor, eletricista e encanador; 40 km serralheiro; 80 km terraplenagem; 150 km poço e energia solar; 100 km + atendimento online para engenheiro e arquiteto.

Em espera:
- Alerta de árvores protegidas pela câmera: em espera (só 5 espécies confirmadas até agora).

---

## 13. Conferência no celular pequeno (360 px)

Conferido em 19/12/2026, no tema claro e no escuro, numa tela de 360 px de largura (celular pequeno):
- o app inteiro: 85 telas;
- o Interage: perfil, Agora na obra, publicar, comentar e Vídeos de obra;
- Lojas e Profissionais perto de você: 71 passos do fluxo, do carrinho até o Recebi e a nota.

Resultado: nenhuma tela passa da largura e nenhum erro no console.

O que estava cortado e foi corrigido:

| Onde | Antes | Agora | Arquivo |
|---|---|---|---|
| Perfil do Interage | página com 384 px, botão "⋯" cortado, "Acompanhando" cortado | cabeçalho e botões cabem; abaixo de 380 px os botões ficam sem ícone | `css/comunidade.css` |
| Agora na obra | nome branco ilegível em foto clara | sombra escura no alto da foto e sombra no texto | `css/comunidade.css` |
| Abas do Interage (Contatos e orçamentos) | "Meus contatos" cortado | as abas dividem a largura e quebram linha | `css/mercado.css` |
| Cadastro da loja, campo Tipo | "O app escol…" | "Automático" | `js/telas/mercado/minha-loja.js` |
| Início, cartão da obra | "Casa de..." | nome em até 2 linhas | `css/inicio.css` |
| Lista de material, filtros | "Todos os locai", "Todas as etapa" | "Todos", "Todas" | `js/telas/obra/lista.js` |
| Consultar a obra, exemplo do campo | "Ex.: sapata, telh" | "Ex.: telha" | `js/telas/consulta.js` |
| Seu Zé, exemplo da busca | cortado | "Ex.: área de lazer" | `js/telas/assistente.js` |

Fica de propósito com rolagem para o lado: a fila de chips de especialidade e a fila de abas de Compras.

Para o servidor: nada muda no contrato. A conferência usou os nomes dos exemplos. Quando ligar o servidor, teste também com nomes bem compridos (loja, obra, profissional) num celular pequeno.

