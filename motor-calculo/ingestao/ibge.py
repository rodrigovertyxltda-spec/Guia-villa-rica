# Série oficial do IBGE (SINAPI, tabela 2296): custo médio do m² por estado, mês a mês.
# Serve para duas coisas:
#   1. tendência real do custo (dados/ibge-custo-m2.json);
#   2. trazer o valor de uma licitação antiga para o mês do motor: atualizar(valor, uf, de, para).
# Uso: python3 -I ingestao/ibge.py baixar <pasta-de-download>     (baixa do SIDRA)
#      python3 -I ingestao/ibge.py montar <pasta-de-download> <saida.json>
import json, os, subprocess, sys

TABELA = 2296
VARS = {'48': 'total', '2119': 'material', '2120': 'maoDeObra', '1198': 'variacao12m'}
UF = {'Acre': 'AC', 'Alagoas': 'AL', 'Amapá': 'AP', 'Amazonas': 'AM', 'Bahia': 'BA', 'Ceará': 'CE',
      'Distrito Federal': 'DF', 'Espírito Santo': 'ES', 'Goiás': 'GO', 'Maranhão': 'MA', 'Mato Grosso': 'MT',
      'Mato Grosso do Sul': 'MS', 'Minas Gerais': 'MG', 'Pará': 'PA', 'Paraíba': 'PB', 'Paraná': 'PR',
      'Pernambuco': 'PE', 'Piauí': 'PI', 'Rio de Janeiro': 'RJ', 'Rio Grande do Norte': 'RN',
      'Rio Grande do Sul': 'RS', 'Rondônia': 'RO', 'Roraima': 'RR', 'Santa Catarina': 'SC', 'São Paulo': 'SP',
      'Sergipe': 'SE', 'Tocantins': 'TO', 'Brasil': 'BR', 'Norte': 'N', 'Nordeste': 'NE', 'Sudeste': 'SE_',
      'Sul': 'S', 'Centro-Oeste': 'CO'}
REGIOES = {'BR', 'N', 'NE', 'SE_', 'S', 'CO'}
MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro',
         'novembro', 'dezembro']


def url(var, inicio='201601', fim='202611'):
    return f'https://apisidra.ibge.gov.br/values/t/{TABELA}/n1/all/n2/all/n3/all/v/{var}/p/{inicio}-{fim}/f/n'


def mes(texto):
    """'novembro 2026' -> '2026-11'"""
    nome, ano = texto.rsplit(' ', 1)
    return f'{ano}-{MESES.index(nome.lower()) + 1:02d}'


def montar(pasta):
    serie, ultimo = {}, None
    for var, campo in VARS.items():
        linhas = json.load(open(os.path.join(pasta, f'v{var}.json')))[1:]
        for l in linhas:
            if l['V'] in ('...', '-', 'X', ''):
                continue
            uf = UF[l['D1N']]
            m = mes(l['D3N'])
            serie.setdefault(uf, {}).setdefault(m, {})[campo] = float(l['V'])
            ultimo = max(ultimo or m, m)
    return serie, ultimo


def atualizar(valor, uf, de, para, serie):
    """Leva um valor de um mês para outro pela variação do custo do m² do estado (IBGE)."""
    a, b = serie[uf].get(de), serie[uf].get(para)
    if not a or not b:
        raise KeyError(f'IBGE sem dado para {uf} em {de if not a else para}')
    return valor * b['total'] / a['total']


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'baixar':
        os.makedirs(sys.argv[2], exist_ok=True)
        for var in VARS:
            destino = os.path.join(sys.argv[2], f'v{var}.json')
            subprocess.run(['curl', '-sS', '--max-time', '120', '-o', destino, url(var)], check=True)
    elif cmd == 'montar':
        serie, ultimo = montar(sys.argv[2])
        ufs = sorted(k for k in serie if k not in REGIOES)
        meses = sorted(serie['BR'])
        out = {
            'fonte': {
                'nome': 'IBGE, Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil (SINAPI), tabela 2296',
                'link': 'https://sidra.ibge.gov.br/tabela/2296',
                'api': url('48'),
                'baixadoEm': '2026-12-19',
                'explica': 'Custo médio do m² de construção em reais, por estado, mês a mês (moeda corrente). '
                           'total = material + mão de obra. variacao12m = % em 12 meses.',
            },
            'ultimoMes': ultimo,
            'meses': meses,
            'campos': ['total', 'material', 'maoDeObra', 'variacao12m'],
            'ufs': ufs,
            'regioes': ['BR', 'N', 'NE', 'SE_', 'S', 'CO'],
            # compacto: serie[uf] = lista na ordem de "meses"; cada item = [total, material, maoDeObra, variacao12m]
            'serie': {uf: [[serie[uf].get(m, {}).get(c) for c in ['total', 'material', 'maoDeObra', 'variacao12m']]
                           for m in meses] for uf in serie},
        }
        json.dump(out, open(sys.argv[3], 'w'), ensure_ascii=False, separators=(',', ':'))
        print('ufs', len(ufs), 'meses', len(meses), meses[0], '->', ultimo)
