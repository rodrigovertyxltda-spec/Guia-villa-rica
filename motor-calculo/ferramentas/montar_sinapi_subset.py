"""Monta dados/sinapi-2026-11.json: só as composições que o motor usa, com o custo de cada estado.

Uso: python3 -I montar_sinapi_subset.py <sinapi.json> <pasta dados/>

<sinapi.json> é o índice gerado a partir das planilhas oficiais da Caixa
(SINAPI_Referência, aba CSD = sem desoneração). Custo 0 na planilha = sem preço (null).
"""
import json
import os
import re
import statistics
import sys

GALPAO = ['92620', '92616', '94213', '94216', '94207', '96556', '104918', '96521']
ACO_KG_ITENS = ('40598', '4777')  # perfil U e cantoneira dentro da tesoura de aço


def codigos(obj, achados):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k in ('cod', 'para') and isinstance(v, str) and v.isdigit():
                achados.add(v)
            elif k in ('de', 'cods') and isinstance(v, list):
                achados.update(x for x in v if isinstance(x, str) and x.isdigit())
            else:
                codigos(v, achados)
    elif isinstance(obj, list):
        for v in obj:
            if isinstance(v, str) and v.isdigit() and len(v) >= 5:
                achados.add(v)
            else:
                codigos(v, achados)


def main(sinapi_path, dados):
    S = json.load(open(sinapi_path))
    C = S['composicoes']
    ufs = S['ufs']
    casa = json.load(open(os.path.join(dados, 'casa-referencia.json')))
    usados = set(GALPAO)
    usados.update(l['cod'] for l in casa['linhas'] if l['origem'].startswith('sinapi'))
    for nome in ('opcoes.json', 'servicos-avulsos.json'):
        codigos(json.load(open(os.path.join(dados, nome))), usados)
    faltam = sorted(c for c in usados if c not in C)
    if faltam:
        sys.exit('códigos que não existem no SINAPI: %s' % faltam)
    comps = {}
    for c in sorted(usados, key=int):
        x = C[c]
        custos = [round(x['custo'][u] * 100) if x['custo'].get(u) else None for u in ufs]
        item = {'un': x['un'].lower().replace('m2', 'm²').replace('m3', 'm³'), 'desc': x['desc'], 'c': custos}
        m = re.search(r'(\d+)\s*CONTRIBUINTES', x['desc'])
        if m:
            item['contribuintes'] = int(m.group(1))
        comps[c] = item

    def kg(c):
        return sum(i['coef'] for i in C[c]['itens'] if i['cod'] in ACO_KG_ITENS)

    # fator de estado para as poucas linhas sem preço oficial (preço da planilha de MG):
    # custo da casa de referência no estado / custo em MG, só com linhas de preço oficial
    area = casa['fonte']['areaConstruidaM2']
    tot = {u: 0.0 for u in ufs}
    for l in casa['linhas']:
        if l['origem'] not in ('sinapi', 'sinapi-adaptada', 'sinapi-substituta'):
            continue
        q = l['qtd'] * (area if l['regra'] == 'm2' else 1)
        cu = C[l['cod']]['custo']
        if not all(cu.get(u) for u in ufs):
            continue
        for u in ufs:
            tot[u] += q * cu[u]
    fator = {u: round(tot[u] / tot['MG'], 4) for u in ufs}
    saida = {
        'mes': S['mes'],
        'fonte': 'SINAPI (Caixa Econômica Federal), relatório de composições, mês de referência %s, sem desoneração. Valores em centavos, na ordem de "ufs". null = sem preço publicado naquele estado.' % S['mes'],
        'ufs': ufs,
        'composicoes': comps,
        'acoKgPorTesoura': {c: round(kg(c), 3) for c in ('92620', '92616')},
        'fatorEstadoPlanilha': {'explica': 'custo da casa de referência no estado / custo em MG (só linhas com preço oficial em todos os estados); multiplica os itens que só têm preço da planilha de MG', 'valor': fator},
    }
    with open(os.path.join(dados, 'sinapi-%s.json' % S['mes']), 'w') as f:
        json.dump(saida, f, ensure_ascii=False, separators=(',', ':'))
    sem = sum(1 for v in comps.values() for x in v['c'] if x is None)
    print('%d composições, %d preços vazios, fator AC..TO %s' % (len(comps), sem, fator))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
