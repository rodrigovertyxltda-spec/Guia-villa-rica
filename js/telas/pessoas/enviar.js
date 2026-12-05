// Convite pronto: a mensagem, o link do convite e o botão que abre o WhatsApp para o número digitado.
// O link wa.me leva o número e o texto. O texto nunca leva CPF, Pix, endereço nem código de acesso: o link só é
// montado depois de conferir os dados sensíveis da obra (whatsapp.montarLink).

import * as dados from '../../dados.js';
import * as tempo from '../../tempo.js';
import { conviteValido, linkDoConvite, novoConvite, textoDoConvite } from '../../servicos/auth.js';
import { abrir as abrirWhatsApp, montarLink, TEXTO_DO_MOTIVO } from '../../whatsapp.js';
import {
  html, aviso, botao, campo, cartao, celular, copiar, dataHora, nota, perguntar, secao, vazio,
} from '../../ui.js';
import { celularParaGuardar, papelEDisciplinas, participa, sensiveisDaObra, situacaoDe } from './regras.js';
import {
  etiquetaDaSituacao, exigir, lerMembro, naoAchado, nomeDe, podeConvidarEste, podeVerPessoa, quemAge, registroDoHistorico,
  rotaDaPessoa, rotaDasPessoas, selosDeSimulacao, semAcesso,
} from './comum.js';

/** Monta a mensagem e o link do WhatsApp. Devolve o que a tela mostra. */
async function montar(ctx, membro) {
  const obra = ctx.obra;
  const [casa, equipe] = await Promise.all([
    obra.casa && dados.idValido(obra.casa) ? dados.ler('casas', obra.casa) : null,
    dados.listar('equipe', { obra: obra.id, removidos: true }),
  ]);
  if (!conviteValido(membro.convite)) return { link: null, texto: '', whatsapp: null };
  const link = linkDoConvite(membro.convite, membro.papel);
  const texto = textoDoConvite({
    nome: membro.nome,
    quemConvida: quemAge(ctx).nome,
    obraNome: obra.nome,
    cidade: obra.cidade || (casa && casa.cidade) || '',
    uf: obra.uf || (casa && casa.uf) || '',
    papel: membro.papel,
    disciplinas: membro.disciplinas,
    link,
  });
  const whatsapp = celularParaGuardar(membro.celular)
    ? montarLink({ numero: membro.celular, texto, sensiveis: sensiveisDaObra({ casa, obra, equipe }) })
    : null;
  return { link, texto, whatsapp };
}

/** Guarda o número novo da pessoa (digitado por quem convida). */
async function guardarNumero(ctx, membro, digitado) {
  const numero = celularParaGuardar(digitado);
  if (!numero) {
    aviso('Digite o celular com DDD, como (00) 00000-0000.', { tipo: 'erro' });
    return false;
  }
  if (!(await exigir(ctx, 'convidar'))) return false;
  await dados.gravarVarios([
    { colecao: 'membros', doc: { id: membro.id }, mudar: (atual) => (participa(atual) && !atual.conta ? { ...atual, celular: numero } : null) },
    registroDoHistorico(ctx, `trocou o número do convite de ${nomeDe(membro)}`, `membros/${membro.id}`),
  ]);
  aviso('Número guardado.', { tipo: 'ok' });
  return true;
}

export async function renderEnviarConvite(ctx, obraId, membroId) {
  ctx.observar(['membros']);
  const membro = await lerMembro(obraId, membroId);
  if (!membro) return naoAchado(ctx);
  if (!podeVerPessoa(ctx, membro)) return semAcesso(ctx, 'O convite desta pessoa é de quem convidou: titular, consultor ou o construtor da equipe.');
  const voltar = botao({ rotulo: 'Ver a pessoa', href: `#${rotaDaPessoa(obraId, membro.id)}`, tipo: 'secundario' });
  if (situacaoDe(membro) === 'removido') {
    return vazio({ icone: 'cadeado', titulo: 'Este convite não vale mais', texto: 'O acesso desta pessoa foi cortado. Quem abrir o link vê que ele não vale mais.', acoes: voltar });
  }
  if (membro.conta) {
    return vazio({ icone: 'pessoa', titulo: 'Convite aceito', texto: `${nomeDe(membro)} já participa da obra pelo app.`, acoes: voltar });
  }
  if (!podeConvidarEste(ctx, membro)) {
    const p = ctx.permissao('convidar');
    return semAcesso(ctx, p.motivo === 'obra-fechada' ? p.texto : 'Você não pode mandar o convite desta pessoa.');
  }

  // Profissional da rede de exemplo: sem telefone, sem WhatsApp; só a resposta simulada.
  if (membro.rede) {
    ctx.mostrar(html`<div class="pilha pessoas" data-convite-pronto data-membro="${membro.id}" data-da-rede>
      ${cartao({ titulo: nomeDe(membro), sub: papelEDisciplinas(membro), selos: [etiquetaDaSituacao(membro), ...selosDeSimulacao(membro)] })}
      ${nota({ tipo: 'info', texto: 'Profissional da rede de exemplo: o cadastro não tem telefone, então o convite não sai pelo WhatsApp. Nesta versão de teste, a resposta dele é simulada.' })}
      ${situacaoDe(membro) === 'convidado'
        ? botao({ rotulo: 'Simular resposta', acao: 'simular-resposta', icone: 'certo', largo: true })
        : nota({ tipo: 'ok', texto: 'Resposta simulada: o profissional aceitou o convite.' })}
      ${botao({ rotulo: 'Ver as pessoas da obra', href: `#${rotaDasPessoas(obraId)}`, tipo: 'secundario', largo: true })}
    </div>`);
    ctx.acoes({
      'simular-resposta': async () => {
        if (!(await exigir(ctx, 'convidar'))) return;
        const agora = tempo.agora();
        await dados.gravarVarios([
          {
            colecao: 'membros',
            doc: { id: membro.id },
            mudar: (atual) => (participa(atual) && atual.situacao === 'convidado' && atual.rede
              ? { ...atual, situacao: 'ativo', aceitoEm: agora, respostaSimulada: true } : null),
          },
          registroDoHistorico(ctx, `simulou a resposta de ${nomeDe(membro)}: aceitou o convite`, `membros/${membro.id}`),
        ]);
        aviso('Resposta simulada: o profissional aceitou o convite.', { tipo: 'ok' });
      },
    });
    return undefined;
  }

  const { link, texto, whatsapp } = await montar(ctx, membro);
  const temNumero = Boolean(celularParaGuardar(membro.celular));

  const numero = temNumero
    ? html`<div class="lado entre" data-numero>
        <p><span class="mudo">Para </span><strong>${celular(membro.celular)}</strong></p>
        ${botao({ rotulo: 'Trocar o número', acao: 'trocar-numero', tipo: 'texto' })}
      </div>`
    : html`<form data-acao="salvar-numero" class="pilha-p" novalidate data-sem-numero>
        ${campo({ rotulo: 'Celular (WhatsApp)', nome: 'celular', tipo: 'tel', modo: 'tel', exemplo: '(00) 00000-0000', dica: 'Com DDD. O convite sai pelo WhatsApp para este número.' })}
        ${botao({ rotulo: 'Guardar o número', envia: true, tipo: 'secundario', largo: true })}
      </form>`;

  let envio;
  if (!link) {
    envio = html`${nota({ tipo: 'alerta', texto: 'Esta pessoa ainda não tem link de convite.' })}
      ${botao({ rotulo: 'Criar o link do convite', acao: 'criar-link', largo: true })}`;
  } else {
    envio = html`
      ${secao('Mensagem', html`<p class="pessoas-mensagem" data-mensagem>${texto}</p>`)}
      ${secao('Link do convite', html`<p class="pessoas-link" data-link-do-convite>${link}</p>
        <p class="mudo pequeno">O link leva só o endereço do app, um identificador sorteado e o papel. Nada de nome, número ou obra.</p>
        ${botao({ rotulo: 'Copiar o link do convite', acao: 'copiar-link', tipo: 'secundario', icone: 'copiar', largo: true })}`)}
      ${whatsapp && whatsapp.ok ? botao({ rotulo: 'Abrir no WhatsApp', acao: 'whatsapp', icone: 'mensagem', largo: true }) : ''}
      ${whatsapp && !whatsapp.ok ? nota({ tipo: 'perigo', texto: TEXTO_DO_MOTIVO[whatsapp.motivo] || 'Não deu para montar a mensagem.' }) : ''}
      ${!temNumero ? nota({ tipo: 'info', texto: 'Guarde o número para abrir o WhatsApp com a mensagem pronta.' }) : ''}`;
  }

  ctx.mostrar(html`<div class="pilha pessoas" data-convite-pronto data-membro="${membro.id}">
    ${cartao({ titulo: nomeDe(membro), sub: papelEDisciplinas(membro), selos: [etiquetaDaSituacao(membro), ...selosDeSimulacao(membro)] })}
    ${numero}
    ${envio}
    ${membro.enviadoEm ? html`<p class="mudo pequeno" data-enviado>Último envio pelo WhatsApp: ${dataHora(membro.enviadoEm)}</p>` : ''}
    ${nota({ tipo: 'info', texto: 'Nesta versão de teste, quem abrir o link vê "convite de demonstração": a obra compartilhada chega com o login real.' })}
    ${botao({ rotulo: 'Ver as pessoas da obra', href: `#${rotaDasPessoas(obraId)}`, tipo: 'secundario', largo: true })}
  </div>`);

  ctx.acoes({
    whatsapp: () => {
      // Abre na hora do toque (o navegador só deixa abrir outra aba dentro do toque); depois anota o envio.
      if (!whatsapp || !whatsapp.ok || !abrirWhatsApp(whatsapp.link)) {
        aviso('Não deu para abrir o WhatsApp.', { tipo: 'erro' });
        return undefined;
      }
      return (async () => {
        if (!(await exigir(ctx, 'convidar'))) return;
        await dados.gravarVarios([
          { colecao: 'membros', doc: { id: membro.id }, mudar: (atual) => (participa(atual) ? { ...atual, enviadoEm: tempo.agora() } : null) },
          registroDoHistorico(ctx, `mandou o convite de ${nomeDe(membro)} pelo WhatsApp`, `membros/${membro.id}`),
        ]);
        aviso('WhatsApp aberto com a mensagem. Confira e envie por lá.', { tipo: 'ok' });
      })();
    },
    'copiar-link': async () => {
      const ok = link ? await copiar(link) : false;
      aviso(ok ? 'Link copiado.' : 'Não deu para copiar. Segure o dedo no link para copiar.', { tipo: ok ? 'ok' : 'erro' });
    },
    'trocar-numero': async () => {
      const resposta = await perguntar({
        titulo: 'Número do WhatsApp', rotulo: 'Celular com DDD', tipo: 'tel', modo: 'tel', valor: celular(membro.celular), exemplo: '(00) 00000-0000', sim: 'Guardar',
      });
      if (resposta === null) return;
      await guardarNumero(ctx, membro, resposta);
    },
    'salvar-numero': async (_form, _evento, valores) => {
      await guardarNumero(ctx, membro, valores.celular);
    },
    'criar-link': async () => {
      if (!(await exigir(ctx, 'convidar'))) return;
      const convite = novoConvite();
      await dados.gravarVarios([
        { colecao: 'membros', doc: { id: membro.id }, mudar: (atual) => (participa(atual) && !atual.conta && !conviteValido(atual.convite) ? { ...atual, convite } : null) },
      ]);
    },
  });
}
