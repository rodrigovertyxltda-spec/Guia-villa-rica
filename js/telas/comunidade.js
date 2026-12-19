// Comunidade: a área do espaço (desenho, seção 3.1). Todas as rotas `comunidade-*`, com `parte: 'comunidade'` (com a
// chave da instalação desligada o app nem registra a tela: abre "não encontrada"), o cabeçalho próprio do espaço e,
// nas que têm barra, a barra de baixo do espaço (`barra: 'comunidade'`). Cada tela vem do arquivo dela em
// js/telas/comunidade/, pelos nomes combinados na seção 9 do desenho.
// O link do convite (`comunidade-convite-<codigo>`) não é tela: é pública (abre sem conta), não desenha cabeçalho e
// só guarda o código antes de voltar para `#inicio`.

import { NOME_DO_ESPACO } from '../nucleo/comunidade-nome.js';
import { t } from './comunidade/textos.js';
import { cabecalhoDoEspaco, barraDoEspaco } from './comunidade/casca.js';
import { telaEntrar, telaMontar, telaConvite } from './comunidade/entrar.js';
import { telaConfig, telaBloqueados } from './comunidade/config.js';
import { telaDiretrizes } from './comunidade/diretrizes.js';
import { telaOrdem } from './comunidade/ordem.js';
import { telaConvites } from './comunidade/convites.js';
// Parte 4
import { telaPublicar, telaMontar as telaMontarPublicacao, telaEditarPublicacao } from './comunidade/publicar.js';
import { telaRevisar } from './comunidade/revisar.js';
// Parte 5
import { telaInicio } from './comunidade/inicio.js';
import { telaPublicacao } from './comunidade/publicacao.js';
import { telaEditarPerfil } from './comunidade/perfil.js';
import { telaProcurar } from './comunidade/procurar.js';
import { telaAmigos } from './comunidade/amigos.js';
import { telaGuardados } from './comunidade/guardados.js';
// Parte 6
import { telaConversas } from './comunidade/conversas.js';
import { telaConversa } from './comunidade/conversa.js';
import { telaAvisos } from './comunidade/avisos.js';
import { telaDenunciar } from './comunidade/denunciar.js';
import { telaMinhasDenuncias } from './comunidade/denuncias.js';
// Interage leve (19/12/2026): publicar em dois toques, perfil em grade e Vídeos de obra.
import { telaPublicarRapido } from './comunidade/rapido.js';
import { telaPerfilLeve, telaEuLeve } from './comunidade/perfil-grade.js';
import { telaVideos } from './comunidade/videos.js';

/**
 * O id do servidor (16 letras e números) e o do rascunho no aparelho (mesmo formato). Só minúsculas, como todo endereço
 * do app (FORMATO_ROTA de js/app.js recusa maiúscula antes de achar a rota).
 */
const ID = '([a-z0-9]{16})';
/** Os 8 tipos de publicação (js/nucleo/comunidade-tipos.js). */
const TIPO = '(servico|trabalho|obra|dica|tendencia|dia-a-dia|causo|meme)';
/** O que se denuncia (js/nucleo/comunidade-moderacao.js, ALVOS). */
const ALVO = '(publicacao|comentario|perfil|conversa|mensagem)';
/** O código do convite: 8 letras minúsculas e números, sem 0, o, 1, i, l. */
const CODIGO = '([a-hjkmnp-z2-9]{8})';

/**
 * Uma rota do espaço.
 * @param {RegExp} padrao
 * @param {string} titulo
 * @param {Function} render
 * @param {{principal?: boolean, barra?: 'inicio'|'procurar'|'conversas'|'perfil'|'publicar'|null|false, semAvisos?: boolean, voltarPara?: string, curto?: string}} [o]
 *   barra: o botão aceso da barra de baixo (null: barra sem botão aceso; false: tela sem barra). curto: o título que
 *   os olhos veem no cabeçalho quando o título repete o nome do espaço (o leitor de tela lê o inteiro)
 */
function rota(padrao, titulo, render, { principal = false, barra = false, semAvisos = false, voltarPara = '', curto = '', semVoltar = false } = {}) {
  const def = {
    padrao,
    titulo,
    simulado: false,
    exemplo: false,
    parte: 'comunidade',
    cabecalho: cabecalhoDoEspaco({ principal, titulo, semAvisos, voltarPara, curto, semVoltar }),
    render,
  };
  if (barra !== false) {
    def.barraDeBaixo = barraDoEspaco(barra);
    def.barra = 'comunidade';
  }
  return def;
}

export const rotas = [
  // Entrada (sem barra; antes de existir perfil, sem o botão dos avisos)
  rota(/^comunidade-entrar$/, t('titulo.entrar'), telaEntrar, { semAvisos: true, semVoltar: true, curto: t('titulo.entrarCurto') }),
  rota(/^comunidade-eu-montar$/, t('entrar.perfilTitulo'), telaMontar, { semAvisos: true, curto: t('titulo.montarCurto') }),
  // O link do convite: não é tela (pública, sem cabeçalho; guarda o código e volta para #inicio).
  {
    padrao: new RegExp(`^comunidade-convite-${CODIGO}$`),
    titulo: NOME_DO_ESPACO,
    simulado: false,
    exemplo: false,
    parte: 'comunidade',
    publica: true,
    semCabecalho: true,
    render: telaConvite,
  },

  // As quatro principais (símbolo e nome do espaço no cabeçalho)
  rota(/^comunidade$/, NOME_DO_ESPACO, telaInicio, { principal: true, barra: 'inicio' }),
  rota(/^comunidade-procurar$/, t('procurar.titulo'), telaProcurar, { principal: true, barra: 'procurar' }),
  rota(/^comunidade-conversas$/, t('conversas.titulo'), telaConversas, { principal: true, barra: 'conversas' }),
  rota(/^comunidade-eu$/, t('barra.perfil'), telaEuLeve, { principal: true, barra: 'perfil' }),
  rota(/^comunidade-videos$/, t('leve.videosDeObra'), (ctx) => telaVideos(ctx), { barra: 'videos' }),
  rota(new RegExp(`^comunidade-videos-${ID}$`), t('leve.videosDeObra'), (ctx, id) => telaVideos(ctx, id), { barra: 'videos' }),

  // Publicar (parte 4)
  rota(/^comunidade-publicar$/, t('barra.publicar'), telaPublicarRapido, { barra: 'publicar' }),
  rota(/^comunidade-publicar-tipos$/, t('barra.publicar'), telaPublicar, { barra: 'publicar' }),
  rota(new RegExp(`^comunidade-publicar-${TIPO}$`), t('barra.publicar'), telaMontarPublicacao),
  rota(new RegExp(`^comunidade-revisar-${ID}$`), t('revisar.titulo'), telaRevisar),
  rota(new RegExp(`^comunidade-editar-${ID}$`), t('titulo.editarPublicacao'), telaEditarPublicacao),

  // Publicações, perfis, amigos e guardados (parte 5)
  rota(new RegExp(`^comunidade-publicacao-${ID}$`), t('titulo.publicacao'), telaPublicacao, { barra: null }),
  rota(new RegExp(`^comunidade-perfil-${ID}$`), t('barra.perfil'), telaPerfilLeve, { barra: null }),
  rota(/^comunidade-eu-editar$/, t('eu.mudar'), telaEditarPerfil),
  rota(/^comunidade-amigos$/, t('amigos.titulo'), telaAmigos, { barra: 'perfil' }),
  rota(/^comunidade-guardados$/, t('guardados.titulo'), telaGuardados, { barra: 'perfil' }),

  // Conversas, avisos e denúncias (parte 6)
  rota(new RegExp(`^comunidade-conversa-${ID}$`), t('titulo.conversa'), telaConversa),
  rota(/^comunidade-avisos$/, t('avisos.titulo'), telaAvisos, { barra: null }),
  rota(new RegExp(`^comunidade-denunciar-${ALVO}-${ID}$`), t('titulo.denunciar'), telaDenunciar),
  rota(/^comunidade-denuncias$/, t('denuncias.titulo'), telaMinhasDenuncias, { barra: 'perfil' }),

  // Convites, configurações, bloqueados, ordem e diretrizes (parte 3)
  rota(/^comunidade-convites$/, t('convites.titulo'), telaConvites, { barra: 'perfil' }),
  rota(/^comunidade-config$/, t('config.titulo'), telaConfig, { barra: 'perfil', curto: t('eu.config') }),
  rota(/^comunidade-bloqueados$/, t('bloqueados.titulo'), telaBloqueados, { barra: 'perfil' }),
  rota(/^comunidade-ordem$/, t('ordem.titulo'), telaOrdem, { barra: 'perfil' }),
  rota(/^comunidade-diretrizes$/, t('eu.diretrizes'), telaDiretrizes, { barra: 'perfil' }),
];
