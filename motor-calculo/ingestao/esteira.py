# Esteira de dados reais do motor: captura -> extração -> fragmentação -> análise.
#
#   python3 -I ingestao/esteira.py obra <id> <opcao> <pasta-base> [--medida N --como "texto"] [--sem-baixar]
#       baixa a licitação do PNCP (ou usa a pasta já baixada), converte os arquivos em texto, lê a planilha
#       que melhor fecha com o valor estimado, separa por etapa e grava <pasta-base>/<id>/obra.json
#
#   python3 -I ingestao/esteira.py juntar <opcao> <pasta-base> <saida.json>
#       junta as obras da opção, atualiza pelo IBGE, tira as fora do padrão (com motivo) e grava o resumo
#
# Os arquivos de índice: SINAPI (variável de ambiente SINAPI_IDX ou o caminho padrão abaixo) e o IBGE do repositório.
import argparse, glob, json, os, statistics, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
import pncp, texto, planilha, fragmentar, analise

RAIZ = os.path.dirname(AQUI)
IBGE_JSON = os.path.join(RAIZ, 'dados', 'ibge-custo-m2.json')
SINAPI_IDX = os.environ.get('SINAPI_IDX', '/tmp/claude-0/s/161740590280/scratchpad/sinapi/idx/sinapi.json')


def indice_sinapi():
    """Composições e insumos do SINAPI (os insumos entram com grupo 'INSUMO')."""
    d = json.load(open(SINAPI_IDX))
    idx = dict(d['composicoes'])
    for k, v in d.get('insumos', {}).items():
        idx.setdefault(k, {'grupo': 'INSUMO', 'desc': v['desc'], 'un': v['un'], 'insumo': True})
    return idx


def melhor_planilha(pasta, estimado, indice):
    """Entre todos os textos da licitação, a planilha cuja soma conferida mais se aproxima do valor estimado."""
    cands = []
    for f in glob.glob(os.path.join(pasta, '**', '*.txt'), recursive=True):
        try:
            L, M = planilha.ler(open(f, errors='replace').read(), indice, estimado)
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


def obra(id_, opcao, base, medida=None, como=None, baixar=True):
    pasta = os.path.join(base, id_)
    if baixar:
        pasta, c, _ = pncp.baixar(id_, base)
    else:
        c = json.load(open(os.path.join(pasta, 'compra.json')))
    compra = pncp.resumo_compra(c)
    for n in sorted(os.listdir(pasta)):
        if n.startswith('arq') and '.' not in n and not os.path.exists(os.path.join(pasta, n + '.txt')):
            texto.processar(os.path.join(pasta, n))
    idx = indice_sinapi()
    arq, linhas, meta = melhor_planilha(pasta, compra.get('valorEstimado'), idx)
    fragmentar.fragmentar(linhas, idx)
    serie = analise.carregar_ibge(IBGE_JSON)
    reg = analise.registro_obra(id_, compra, meta, linhas, medida, como, serie, opcao, pncp.link(id_))
    reg['planilha']['arquivo'] = os.path.relpath(arq, pasta) if arq else None
    reg['etapas'] = fragmentar.por_etapa(linhas)
    reg['servicos'] = fragmentar.por_medida(linhas, medida) if medida else None
    json.dump(reg, open(os.path.join(pasta, 'obra.json'), 'w'), ensure_ascii=False, indent=1)
    return reg


def juntar(opcao, base, saida):
    obras = [json.load(open(f)) for f in sorted(glob.glob(os.path.join(base, '*', 'obra.json')))]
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
            s = serv.setdefault(k, {'un': v['un'], 'desc': v['desc'], 'etapa': v['etapa'], 'valores': []})
            s['valores'].append(v['porMedida'])
    homol = [o['razaoHomologado'] for o in obras if o.get('razaoHomologado')]
    out = {
        'opcao': opcao, 'mesAtualizado': analise.MES_MOTOR,
        'explica': 'Licitações reais do PNCP lidas pela esteira (ingestao/). Valores levados ao mês do motor pelo custo '
                   'do m² do estado (IBGE). Mediana e quartis; obra fora do padrão sai com o motivo.',
        'porMedidaAtualizado': est,
        'etapas': {e: {'mediana': round(statistics.median(v), 4), 'n': len(v)} for e, v in sorted(etapas.items(), key=lambda x: -statistics.median(x[1]))},
        'servicos': {k: {'un': s['un'], 'desc': s['desc'], 'etapa': s['etapa'], 'medianaPorMedida': round(statistics.median(s['valores']), 6),
                         'min': round(min(s['valores']), 6), 'max': round(max(s['valores']), 6), 'nObras': len(s['valores'])}
                     for k, s in sorted(serv.items()) if len(s['valores']) >= max(2, len(dentro) // 3)},
        'homologadoSobreEstimado': analise.robusta(homol, None, 'razão') if homol else None,
        # cada obra sem a lista de serviços (fica no obra.json da pasta dela); o banco guarda a mediana acima
        'obras': [{**{k: v for k, v in o.items() if k != 'servicos'}, 'nServicos': len(o.get('servicos') or {})} for o in obras],
    }
    json.dump(out, open(saida, 'w'), ensure_ascii=False, indent=1)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd')
    ap.add_argument('args', nargs='*')
    ap.add_argument('--medida', type=float)
    ap.add_argument('--como')
    ap.add_argument('--sem-baixar', action='store_true')
    a = ap.parse_args()
    if a.cmd == 'obra':
        r = obra(a.args[0], a.args[1], a.args[2], a.medida, a.como, not a.sem_baixar)
        print(json.dumps({k: r[k] for k in ('id', 'uf', 'valorEstimado', 'planilha', 'bdi', 'mesBase', 'valorAtualizado', 'porMedidaAtualizado', 'fora')}, ensure_ascii=False, indent=1))
    elif a.cmd == 'juntar':
        r = juntar(a.args[0], a.args[1], a.args[2])
        print(json.dumps({'porMedidaAtualizado': r['porMedidaAtualizado'], 'etapas': r['etapas'], 'homologado': r['homologadoSobreEstimado']}, ensure_ascii=False, indent=1))
