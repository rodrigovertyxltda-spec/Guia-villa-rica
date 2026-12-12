// Liga os leitores dos projetos de engenharia e do memorial (js/nucleo/projeto-*.js, docs/projetos-ler.md) ao
// registro da leitura de cada anexo (js/nucleo/leitura-de-anexos.js). Quem usa o registro importa este arquivo
// (a tela do levantamento e as quantidades na obra): assim o estrutural, o elétrico, o hidráulico e o memorial são
// lidos de verdade no app, não só nos testes.
//
// Pedido do dono (12/12/2026): "levantamento tem que ter uma fórmula só; quando vai anexando a planta, projeto, as
// coisas tem que usar somente pra aprimorar informações e ir agregando chegando mais perto do oficial, inclusive da
// quantidade de material". Por isso cada leitor só:
// - mede (medicoes): troca, item por item, só item estimado da obra (proposta = propostaDasMedicoes, pelos grupos de
//   projeto-medicoes.js); o que não tem item no modelo (SEM_ITEM_NO_MODELO) fica só como informação, sem preço;
// - diz parâmetros (parametros): a resposta do "Detalhar a obra" ou o campo do modelo (respostaDoDetalhar), que a
//   pessoa confirma no cartão de parâmetros, e a mesma conta da calculadora refaz o preço.

import { registrarLeitor } from './leitura-de-anexos.js';
import { lerArquivoDoProjeto } from './projeto-arquivo.js';
import { itensDaMedicao, propostaDasMedicoes, respostaDoDetalhar, TIPOS_LIDOS } from './projeto-medicoes.js';
import { LIMITE_DO_PDF } from './pdf-ler.js';

/** Os tipos de anexo que estes leitores leem. */
export const TIPOS_DOS_PROJETOS = TIPOS_LIDOS;

/** O arquivo é uma foto que a IA pode ler (o mesmo filtro da leitura da planta por foto). */
export function ehFotoParaIA(arquivo) {
  const tipo = String((arquivo && arquivo.type) || '').toLowerCase();
  return ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(tipo);
}

/**
 * Lê o arquivo anexado (Blob) de um projeto: PDF com texto, DXF ou texto, aqui no aparelho. Foto ou PDF escaneado:
 * { precisaIA: true } (a tela oferece a leitura com IA).
 * @param {string} tipo estrutural | eletrico | hidraulico | memorial
 * @param {Blob} arquivo
 * @param {{nome?: string}} [o]
 */
export async function lerAnexoDoProjeto(tipo, arquivo, o = {}) {
  if (!arquivo || typeof arquivo.arrayBuffer !== 'function') return { ok: false, tipo, medicoes: [], parametros: [], avisos: [], naoLido: ['Não deu para abrir este arquivo.'] };
  if (arquivo.size > LIMITE_DO_PDF) return { ok: false, tipo, medicoes: [], parametros: [], avisos: [], naoLido: ['O arquivo passa de 25 MB e não foi lido.'] };
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const r = await lerArquivoDoProjeto(tipo, { bytes, nome: o.nome || arquivo.name || '', mime: arquivo.type || '' });
  return { ...r, foto: ehFotoParaIA(arquivo) || undefined };
}

/**
 * O parâmetro na conta: o mesmo respostaDoDetalhar dos leitores, na forma do registro ({campo, valor} ou
 * {pergunta, opcao}). As respostas "ligadas" (muro, esgoto) são perguntas do mesmo "Detalhar a obra". O que o app
 * não tem (fundação, piscina, padrão: o padrão é o da casa) fica de fora.
 */
export function alvoDoProjeto(parametro, o = {}) {
  const r = respostaDoDetalhar(parametro, o.tipoDaObra === 'sobrado' ? 'sobrado' : 'casa-terrea');
  if (!r || r.semOpcao) return null;
  if (r.ligado) return { pergunta: r.ligado, opcao: r.opcao };
  if (r.pergunta) return { pergunta: r.pergunta, opcao: r.opcao };
  if (r.campo) return { campo: r.campo, valor: r.valor };
  return null;
}

for (const tipo of TIPOS_DOS_PROJETOS) {
  registrarLeitor(tipo, {
    ler: (arquivo, o) => lerAnexoDoProjeto(tipo, arquivo, o),
    itensDaMedicao,
    proposta: propostaDasMedicoes,
    respostaDoDetalhar: alvoDoProjeto,
  });
}
