# Esteira de dados reais do motor: captura -> extração -> fragmentação -> análise.
#
#   python3 -I ingestao/esteira.py obra <id> <opcao> <pasta-base> [--medida N --como "texto"] [--sem-baixar]
#       baixa a licitação do PNCP (ou usa a pasta já baixada), converte os arquivos em texto, lê a planilha
#       que melhor fecha com o valor estimado, separa por etapa e grava <pasta-base>/<id>/obra.json
#
#   python3 -I ingestao/esteira.py juntar <opcao> <pasta-base> <saida.json>
#       junta as obras da opção, atualiza pelo IBGE, tira as fora do padrão (com motivo) e grava o resumo
#
# Os arquivos de índice: o IBGE do repositório (dados/ibge-custo-m2.json) e o índice SINAPI completo, que não
# cabe no repositório: o caminho dele vem da variável de ambiente SINAPI_IDX (ver docs/ESTEIRA.md).
import argparse, glob, json, os, statistics, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import pncp, texto, planilha, fragmentar, analise
from arquivos import ler_json, gravar_json, ler_texto

RAIZ = os.path.dirname(AQUI)
IBGE_JSON = os.path.join(RAIZ, 'dados', 'ibge-custo-m2.json')


class FaltaIndice(Exception):
    """Erro de preparo (falta o índice SINAPI), com mensagem para a pessoa."""


def indice_sinapi(caminho=None):
    """Composições e insumos do SINAPI (os insumos entram com grupo 'INSUMO').
    O caminho vem do argumento ou da variável de ambiente SINAPI_IDX. Não existe caminho padrão."""
    caminho = caminho or os.environ.get('SINAPI_IDX')
    como = ('Diga onde está o arquivo com a variável SINAPI_IDX, por exemplo:\n'
            '  SINAPI_IDX=/pasta/sinapi.json python3 -I ingestao/esteira.py obra ...\n'
            'O arquivo é o índice com todas as composições e insumos do SINAPI do mês do motor '
            '(como montar: docs/ESTEIRA.md, parte "Índice SINAPI completo").')
    if not caminho:
        raise FaltaIndice('Falta o índice SINAPI completo. ' + como)
    if not os.path.isfile(caminho):
        raise FaltaIndice(f'Não achei o índice SINAPI em "{caminho}". ' + como)
    try:
        d = ler_json(caminho)
        idx = dict(d['composicoes'])
    except (ValueError, KeyError, TypeError):
        raise FaltaIndice(f'O arquivo "{caminho}" não é um índice SINAPI (precisa ser JSON com "composicoes" e "insumos"). ' + como) from None
    for k, v in d.get('insumos', {}).items():
        idx.setdefault(k, {'grupo': 'INSUMO', 'desc': v['desc'], 'un': v['un'], 'insumo': True})
    return idx


def melhor_planilha(pasta, estimado, indice):
    """Entre todos os textos da licitação, a planilha cuja soma conferida mais se aproxima do valor estimado."""
    cands = []
    for f in glob.glob(os.path.join(pasta, '**', '*.txt'), recursive=True):
        try:
            L, M = planilha.ler(ler_texto(f), indice, estimado)
        except Exception:
            continue
        if not M['linhasConferidas']:
            continue
        dist = abs(M['totalComBdi'] / estimado - 1) if estimado else -M['totalComBdi']
        cands.append((dist, f, L, M))
    if not cands:
        return None, [], {'linhasLidas': 0, 'linhasConferidas': 0, 'totalConferido': 0}
    cands.sort(key=lambda c: c[0])
    _, f, L, M = cands[0]
    return f, L, M


def converter_arquivos(pasta):
    """Converte em texto os arquivos da licitação que ainda não têm texto e grava em
    <pasta>/arquivos-lidos.json o que aconteceu com cada um: tipo, se virou texto e, quando não virou,
    o motivo (recusado por ser grande demais, erro ao abrir, tipo que a esteira não lê).
    Assim arquivo que ficou de fora não some calado. Devolve a lista gravada."""
    caminho = os.path.join(pasta, 'arquivos-lidos.json')
    lidos = {}
    if os.path.exists(caminho):
        try:
            lidos = {a['arquivo']: a for a in ler_json(caminho)}
        except (ValueError, KeyError, TypeError):
            lidos = {}
    mudou = False
    for n in sorted(os.listdir(pasta)):
        if not (n.startswith('arq') and '.' not in n) or os.path.exists(os.path.join(pasta, n + '.txt')):
            continue
        # tira o que estava anotado antes para este arquivo (e para o que saiu de dentro dele)
        lidos = {k: v for k, v in lidos.items() if k != n and not k.startswith(n + '.d' + os.sep)}
        for arq, txt, tipo in texto.processar(os.path.join(pasta, n)):
            rel = os.path.relpath(arq, pasta)
            reg = {'arquivo': rel, 'tipo': tipo.split(':')[0], 'virouTexto': bool(txt)}
            if not txt:
                reg['motivo'] = motivo_sem_texto(tipo)
            lidos[rel] = reg
        mudou = True
    lista = sorted(lidos.values(), key=lambda a: a['arquivo'])
    if mudou:
        gravar_json(caminho, lista, indent=1)
    return lista


def motivo_sem_texto(tipo):
    """O que texto.processar() devolveu no lugar do tipo -> frase simples."""
    if ': recusado, ' in tipo:
        return 'recusado: ' + tipo.split(': recusado, ', 1)[1]
    if ': erro ' in tipo:
        return 'não abriu (erro ' + tipo.split(': erro ', 1)[1] + ')'
    if tipo in ('pdf', 'xlsx', 'ole', 'odf', 'texto'):
        return 'abriu, mas não saiu texto nenhum (pode ser imagem escaneada ou arquivo vazio)'
    return 'tipo de arquivo que a esteira não lê'


def obra(id_, opcao, base, medida=None, como=None, baixar=True):
    pasta = os.path.join(base, id_)
    if baixar:
        pasta, c, _ = pncp.baixar(id_, base)
    else:
        c = ler_json(os.path.join(pasta, 'compra.json'))
    compra = pncp.resumo_compra(c)
    converter_arquivos(pasta)
    idx = indice_sinapi()
    arq, linhas, meta = melhor_planilha(pasta, compra.get('valorEstimado'), idx)
    fragmentar.fragmentar(linhas, idx)
    serie = analise.carregar_ibge(IBGE_JSON)
    reg = analise.registro_obra(id_, compra, meta, linhas, medida, como, serie, opcao, pncp.link(id_))
    reg['planilha']['arquivo'] = os.path.relpath(arq, pasta) if arq else None
    reg['etapas'] = fragmentar.por_etapa(linhas)
    reg['servicos'] = fragmentar.por_medida(linhas, medida) if medida else None
    reg['quantidades'] = fragmentar.por_classe(linhas, medida) if medida else None
    gravar_json(os.path.join(pasta, 'obra.json'), reg, indent=1)
    return reg


def juntar(opcao, base, saida):
    obras = [ler_json(f) for f in sorted(glob.glob(os.path.join(base, '*', 'obra.json')))]
    obras = [o for o in obras if o.get('opcao') == opcao]
    boas = [o for o in obras if not o.get('fora')]
    est = analise.robusta([o['porMedidaAtualizado'] for o in boas], [o['id'] for o in boas], 'R$ por medida')
    for o in obras:
        if o['id'] in est.get('fora', {}):
            o['fora'] = 'valor por medida fora do padrão: ' + est['fora'][o['id']]
    dentro = [o for o in obras if not o.get('fora')]
    # parte de cada etapa (mediana entre as obras)
    etapas = {}
    for o in dentro:
        for e, v in (o.get('etapas') or {}).items():
            etapas.setdefault(e, []).append(v['parte'])
    # quantidade de cada serviço SINAPI por medida (mediana entre as obras que têm o serviço)
    serv = {}
    for o in dentro:
        for k, v in (o.get('servicos') or {}).items():
            s = serv.setdefault(k, {'un': v['un'], 'desc': v['desc'], 'etapa': v['etapa'], 'valores': [], 'porObra': {}})
            s['valores'].append(v['porMedida'])
            s['porObra'][o['id']] = v['porMedida']
    # quantidade de cada TIPO de serviço por medida (m² de alvenaria por m² de casa, kg de aço por m²...), obra por obra
    nomes = {c['id']: c for c in ler_json(os.path.join(AQUI, '..', 'dados', 'classes-quantidade.json'))['classes']}
    quant = {}
    for o in dentro:
        for k, v in (o.get('quantidades') or {}).items():
            quant.setdefault(k, {})[o['id']] = v['porMedida']

    def resumo_quantidade(k, por_obra):
        vals = sorted(por_obra.values())
        q1, med, q3 = analise.quartis(vals)
        return {'nome': nomes[k]['nome'], 'un': nomes[k]['un'], 'mediana': round(med, 6), 'q1': round(q1, 6), 'q3': round(q3, 6),
                'min': vals[0], 'max': vals[-1], 'nObras': len(vals), 'porObra': dict(sorted(por_obra.items()))}
    # homologado ÷ estimado: os dois valores vêm do PNCP e não dependem da leitura da planilha. Por isso entram
    # todas as obras da opção que têm os dois valores, mesmo as que saíram da conta do valor por medida.
    com_homol = [o for o in obras if o.get('razaoHomologado')]
    out = {
        'opcao': opcao, 'mesAtualizado': analise.MES_MOTOR,
        'explica': 'Licitações reais do PNCP lidas pela esteira (ingestao/). Valores levados ao mês do motor pelo custo '
                   'do m² do estado (IBGE). Mediana e quartis; obra fora do padrão sai com o motivo.',
        'porMedidaAtualizado': est,
        'etapas': {e: {'mediana': round(statistics.median(v), 4), 'n': len(v)} for e, v in sorted(etapas.items(), key=lambda x: -statistics.median(x[1]))},
        'servicos': {k: {'un': s['un'], 'desc': s['desc'], 'etapa': s['etapa'], 'medianaPorMedida': round(statistics.median(s['valores']), 6),
                         'min': round(min(s['valores']), 6), 'max': round(max(s['valores']), 6), 'nObras': len(s['valores']),
                         # a quantidade de cada obra (id da licitação): é com ela que ferramentas/engenheiro-automatico.mjs
                         # calcula os quartis e confere a quantidade da receita
                         'porObra': dict(sorted(s['porObra'].items()))}
                     for k, s in sorted(serv.items()) if len(s['valores']) >= max(2, len(dentro) // 3)},
        'quantidades': {k: resumo_quantidade(k, v) for k, v in sorted(quant.items())},
        'homologadoSobreEstimado': {**analise.robusta([o['razaoHomologado'] for o in com_homol], [o['id'] for o in com_homol], 'razão'),
                                    'explica': 'Valor homologado ÷ valor estimado, os dois do PNCP. Entram todas as obras da opção que têm '
                                               'os dois valores, inclusive as que saíram da conta do valor por medida (essa razão não depende '
                                               'da leitura da planilha). Quem sai aqui aparece em "fora" pelo id da licitação.'} if com_homol else None,
        # cada obra sem a lista de serviços (fica no obra.json da pasta dela); o banco guarda a mediana acima
        'obras': [{**{k: v for k, v in o.items() if k not in ('servicos', 'quantidades')}, 'nServicos': len(o.get('servicos') or {})} for o in obras],
    }
    gravar_json(saida, out, indent=1)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd')
    ap.add_argument('args', nargs='*')
    ap.add_argument('--medida', type=float)
    ap.add_argument('--como')
    ap.add_argument('--sem-baixar', action='store_true')
    a = ap.parse_args()
    try:
        if a.cmd == 'obra':
            r = obra(a.args[0], a.args[1], a.args[2], a.medida, a.como, not a.sem_baixar)
            print(json.dumps({k: r[k] for k in ('id', 'uf', 'valorEstimado', 'planilha', 'bdi', 'mesBase', 'valorAtualizado', 'porMedidaAtualizado', 'fora')}, ensure_ascii=False, indent=1))
        elif a.cmd == 'juntar':
            r = juntar(a.args[0], a.args[1], a.args[2])
            print(json.dumps({'porMedidaAtualizado': r['porMedidaAtualizado'], 'etapas': r['etapas'], 'homologado': r['homologadoSobreEstimado']}, ensure_ascii=False, indent=1))
        else:
            sys.exit('Comando desconhecido. Use "obra" ou "juntar" (veja o começo deste arquivo).')
    except FaltaIndice as e:
        sys.exit(str(e))
