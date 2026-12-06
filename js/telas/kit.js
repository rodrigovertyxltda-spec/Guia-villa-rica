// Mostruário do kit de tela: todos os componentes de js/ui.js em uma página só.
// Serve de referência para quem cria telas e para os testes de contraste e de largura (360 px).
// Faz parte da casca do app. Abre em #kit.

import * as ui from '../ui.js';

const { html } = ui;

// Os desenhos de js/ui.js por papel: os 8 grupos, as funções, os tipos de obra e os glifos.
const GRUPOS_DO_MOSTRUARIO = Object.freeze([
  ['grupo', 'Grupos da primeira tela'],
  ['funcao', 'Funções e lugares fixos'],
  ['tipo', 'Tipos de obra da calculadora'],
  ['glifo', 'Glifos (ações e conteúdo)'],
]);

async function render(ctx) {
  ctx.mostrar(html`
    ${ui.secao('Selos', html`<div class="lado">${ui.selo('simulacao')}${ui.selo('exemplo')}${ui.selo('estimado')}${ui.selo('confirmado')}${ui.selo('confirmado', 'confirmado por Ana Exemplo')}${ui.selo('simulado')}${ui.selo('teste')}${ui.etiqueta('fechada')}${ui.etiqueta('chegou', 'ok')}${ui.etiqueta('urgente', 'alerta')}${ui.etiqueta('sem nota', 'perigo')}</div>`)}

    ${ui.secao('Botões', html`<div class="acoes">
      ${ui.botao({ rotulo: 'Botão principal', acao: 'avisar', largo: true })}
      ${ui.botao({ rotulo: 'Com ícone', acao: 'avisar', icone: 'camera', largo: true })}
      ${ui.botao({ rotulo: 'Secundário', acao: 'avisar-ok', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: 'Perigo', acao: 'avisar-erro', tipo: 'perigo', largo: true })}
      ${ui.botao({ rotulo: 'Só texto', acao: 'avisar', tipo: 'texto', largo: true })}
      ${ui.botao({ rotulo: 'Desligado', desligado: true, largo: true })}
      <div class="lado">${ui.botaoIcone({ rotulo: 'Copiar', icone: 'copiar', acao: 'copiar' })}${ui.botaoIcone({ rotulo: 'Compartilhar', icone: 'compartilhar', acao: 'avisar' })}${ui.botaoIcone({ rotulo: 'Apagar', icone: 'lixeira', acao: 'avisar' })}</div>
    </div>`)}

    ${ui.secao('Cartões', html`
      ${ui.cartao({
        titulo: 'Orçamento da obra',
        sub: 'Quantidade vigente × preço de mercado',
        selos: [ui.selo('exemplo'), ui.selo('estimado')],
        conteudo: html`<p class="numero-grande dinheiro">${ui.dinheiro(12345678)}</p>
          ${ui.linhaValor('Confirmado por profissional', ui.percentual(40))}
          ${ui.linhaValor('Faixa de custo', `${ui.dinheiro(10493826)} a ${ui.dinheiro(14814814)}`, ui.selo('exemplo'))}
          ${ui.progresso({ valor: 40, rotulo: 'Andamento da obra' })}`,
        rodape: html`${ui.botao({ rotulo: 'Ver planilha', acao: 'avisar', tipo: 'secundario' })}${ui.botao({ rotulo: 'Pedir material', acao: 'avisar' })}`,
      })}
      ${ui.cartao({ titulo: 'Cartão em destaque', destaque: true, conteudo: html`<p class="mudo">Use para o próximo passo mais importante da tela.</p>` })}`)}

    ${ui.secao('Lista', ui.lista([
      { titulo: 'Cimento CP II 50 kg', sub: 'Fundação · 10 sc', lado: ui.dinheiro(38900), selos: ui.selo('exemplo'), icone: 'sacoDeCimento', acao: 'avisar' },
      { titulo: 'Quarto 1 · reboco', sub: 'Em andamento', lado: '60%', icone: 'camera', acao: 'avisar' },
      { titulo: 'Linha sem toque', sub: 'Só para ler', lado: ui.quantidade(12.5, 'm²') },
    ]), ui.botao({ rotulo: 'Ver tudo', acao: 'avisar', tipo: 'texto' }))}

    ${ui.secao('Abas', ui.abas({ itens: [{ id: 'a', rotulo: 'Pedidos', contagem: 3 }, { id: 'b', rotulo: 'Cotações' }, { id: 'c', rotulo: 'Compras' }, { id: 'd', rotulo: 'Fornecedores' }], ativa: 'a', acao: 'aba' }))}

    ${ui.secao('Campos', html`<form class="pilha" data-acao="formulario" novalidate>
      ${ui.campo({ rotulo: 'Nome', nome: 'nome', exemplo: 'Como você se chama?', dica: 'Aparece para as pessoas da obra.' })}
      ${ui.campo({ rotulo: 'Valor do dia', nome: 'valor', modo: 'decimal', valor: '150,00', erro: 'Digite um valor maior que zero.' })}
      ${ui.campo({ rotulo: 'Forma', nome: 'forma', tipo: 'select', valor: 'diaria', opcoes: [{ valor: 'diaria', rotulo: 'Diária' }, { valor: 'empreitada', rotulo: 'Empreitada' }, { valor: 'm2', rotulo: 'Por m²' }, { valor: 'fixo', rotulo: 'Fixo' }] })}
      ${ui.campo({ rotulo: 'Data', nome: 'data', tipo: 'date', valor: '2026-01-05' })}
      ${ui.campo({ rotulo: 'Observação', nome: 'obs', tipo: 'textarea', linhas: 3, exemplo: 'Escreva aqui' })}
      ${ui.campo({ rotulo: 'Urgente: para hoje', nome: 'urgente', tipo: 'checkbox' })}
      ${ui.botao({ rotulo: 'Salvar', envia: true, largo: true })}
    </form>`)}

    ${ui.secao('Recados', html`
      ${ui.nota({ tipo: 'info', texto: 'Referência: confirmar com profissional.' })}
      ${ui.nota({ tipo: 'alerta', titulo: 'Atenção.', texto: 'Precisa de projeto e de responsável técnico.' })}
      ${ui.nota({ tipo: 'perigo', texto: 'Não deu para gravar. Tente de novo.' })}
      ${ui.nota({ tipo: 'ok', texto: 'Guardado neste aparelho.' })}`)}

    ${ui.secao('Organização da tela', html`
      <p class="explica">Uma linha só de explicação embaixo do título (ui.explica).</p>
      ${ui.nota({ tipo: 'info', texto: 'Recado que dá para esconder: "Entendi" guarda que foi lido, por conta.', entendi: 'kit-mostruario' })}
      ${ui.comoFunciona(html`<p>A explicação maior fica aqui, fechada (ui.comoFunciona).</p>`)}
      ${ui.maisOpcoes(html`${ui.botao({ rotulo: 'Ação rara', acao: 'avisar', tipo: 'secundario', largo: true })}`)}
      <p class="mudo">O botão principal da tela (ui.acaoPrincipal) fica embaixo, sempre no mesmo lugar.</p>`)}

    ${ui.secao('Folha, perguntas e avisos', html`<div class="acoes">
      ${ui.botao({ rotulo: 'Abrir folha', acao: 'folha', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: 'Confirmar (sim ou não)', acao: 'confirmar', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: 'Perguntar um texto', acao: 'perguntar', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: 'Escolher uma opção', acao: 'escolher', tipo: 'secundario', largo: true })}
      ${ui.botao({ rotulo: 'Aviso rápido', acao: 'avisar-ok', tipo: 'secundario', largo: true })}
    </div>`)}

    ${ui.secao('Estado vazio', ui.vazio({ icone: 'sacoDeCimento', titulo: 'Nenhum pedido ainda', texto: 'Quando alguém pedir material, o pedido aparece aqui.', acoes: ui.botao({ rotulo: 'Pedir material', acao: 'avisar' }) }))}

    ${ui.secao('Ícones', html`
      ${GRUPOS_DO_MOSTRUARIO.map(([papel, titulo]) => html`<h3 class="kit-icones-titulo">${titulo}</h3>
        <div class="kit-icones" data-kit-icones="${papel}">${ui.DESENHOS_DE_ICONES.filter((nome) => ui.papelDoIcone(nome) === papel).map((nome) => html`<span class="kit-icone" data-kit-icone="${nome}"><span class="azulejo g-${ui.familiaDoIcone(nome)}">${ui.icone(nome)}</span><span class="kit-icone-nome">${nome}</span></span>`)}</div>`)}
      <p class="mudo pequeno" data-kit-apelidos>Nomes de antes que continuam valendo: ${Object.entries(ui.APELIDOS_DE_ICONES).map(([antes, agora]) => `${antes} → ${agora}`).join(' · ')}.</p>`)}

    ${ui.secao('Textos', html`
      <h1>Título 1 em Archivo</h1>
      <h2>Título 2 em Archivo</h2>
      <h3>Título 3 em Archivo</h3>
      <p>Texto comum em Inter Tight. <a href="#kit">Um link</a>. <strong>Texto forte.</strong></p>
      <p class="mudo">Texto secundário, para o que é detalhe.</p>
      <p class="rotulo">Rótulo em Inter Tight, em frase comum</p>
      <p class="cor-ok">Cor de confirmação</p><p class="cor-alerta">Cor de atenção</p><p class="cor-perigo">Cor de erro</p>`)}
    ${ui.acaoPrincipal(ui.botao({ rotulo: 'Botão principal', acao: 'avisar', largo: true }))}
  `);

  ctx.acoes({
    avisar: () => ui.aviso('Este é um aviso rápido.'),
    'avisar-ok': () => ui.aviso('Guardado neste aparelho.', { tipo: 'ok' }),
    'avisar-erro': () => ui.aviso('Não deu certo. Tente de novo.', { tipo: 'erro', acao: { rotulo: 'Tentar', fn: () => ui.aviso('Tentando de novo.') } }),
    copiar: async () => ui.aviso((await ui.copiar('texto de exemplo')) ? 'Copiado.' : 'Não deu para copiar.', { tipo: 'ok' }),
    aba: (el) => {
      for (const aba of el.parentNode.querySelectorAll('.aba')) aba.setAttribute('aria-selected', aba === el ? 'true' : 'false');
    },
    formulario: (form, evento, valores) => ui.aviso(`Formulário lido: ${Object.keys(valores).length} campos.`, { tipo: 'ok' }),
    folha: () => {
      const f = ui.folha({
        titulo: 'Folha que sobe de baixo',
        selos: ui.selo('simulacao'),
        conteudo: html`<p class="folha-texto">Use para uma tarefa curta, sem sair da tela.</p>
          ${ui.campo({ rotulo: 'Quantidade', nome: 'quantidade', modo: 'decimal', valor: '10' })}
          <div class="folha-acoes">${ui.botao({ rotulo: 'Salvar', acao: 'salvar', largo: true })}${ui.botao({ rotulo: 'Aviso por cima da folha', acao: 'avisar', tipo: 'secundario', largo: true })}</div>`,
        acoes: { salvar: () => f.fechar('salvo'), avisar: () => ui.aviso('Aviso por cima da folha.') },
      });
    },
    confirmar: async () => ui.aviso((await ui.confirmar({ titulo: 'Cancelar o pedido?', texto: 'Quem pediu vai ver "cancelado".', sim: 'Cancelar o pedido', nao: 'Voltar', perigo: true })) ? 'Você confirmou.' : 'Você voltou.'),
    perguntar: async () => {
      const r = await ui.perguntar({ titulo: 'Motivo da recusa', rotulo: 'Por que você recusou?', linhas: 3 });
      ui.aviso(r === null ? 'Você desistiu.' : `Resposta: ${r}`);
    },
    escolher: async () => {
      const r = await ui.escolher({ titulo: 'Lojas credenciadas', opcoes: [{ valor: 'sempre', rotulo: 'Sempre', sub: 'Cotar com elas em todo pedido' }, { valor: 'perguntar', rotulo: 'Perguntar', sub: 'Decidir a cada pedido' }, { valor: 'nunca', rotulo: 'Nunca' }] });
      ui.aviso(r === null ? 'Nada escolhido.' : `Escolhido: ${r}`);
    },
  });
}

export const rotas = [
  // exemplo: true → entra na lista única de simulados (os cartões mostram valores inventados, com o selo).
  { padrao: /^kit$/, titulo: 'Mostruário', simulado: false, exemplo: true, render },
];
