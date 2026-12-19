# Série oficial do IBGE (SINAPI, tabela 2296): custo médio do m² por estado, mês a mês.
# Serve para duas coisas:
#   1. tendência real do custo (dados/ibge-custo-m2.json);
#   2. trazer o valor de uma licitação antiga para o mês do motor: atualizar(valor, uf, de, para).
# Uso: python3 -I ingestao/ibge.py baixar <pasta-de-download> [AAAAMM]   (baixa do SIDRA até o mês dado; sem o mês, até o mês de hoje)
#      python3 -I ingestao/ibge.py montar <pasta-de-download> <saida.json>
# "baixar" grava na pasta o arquivo baixado.json com a data real do download e o endereço pedido;
# "montar" copia essa data e esse endereço para a fonte do arquivo gerado (nada de data fixa no código).
import datetime, json, os, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arquivos import ler_json, gravar_json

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


def mes_de_hoje(hoje=None):
    return (hoje or datetime.date.today()).strftime('%Y%m')


def url(var, inicio='201601', fim=None):
    """Endereço da série no SIDRA, de "inicio" até "fim" (AAAAMM). Sem "fim", vai até o mês de hoje,
    para o mês novo entrar sozinho quando o IBGE publicar."""
    fim = fim or mes_de_hoje()
    if not (len(inicio) == 6 and inicio.isdigit() and len(fim) == 6 and fim.isdigit() and inicio <= fim):
        raise ValueError(f'Período inválido: {inicio}-{fim}. Use AAAAMM, por exemplo 202611.')
    return f'https://apisidra.ibge.gov.br/values/t/{TABELA}/n1/all/n2/all/n3/all/v/{var}/p/{inicio}-{fim}/f/n'


def mes(texto):
    """'novembro 2026' -> '2026-11'"""
    nome, ano = texto.rsplit(' ', 1)
    return f'{ano}-{MESES.index(nome.lower()) + 1:02d}'


def baixar(pasta, fim=None, hoje=None):
    """Baixa as 4 variáveis e grava baixado.json (data real e endereço). Tudo ou nada: as 4 chegam primeiro
    em arquivos .parte e são conferidas; só quando as 4 são tabelas de verdade os arquivos da pasta são
    trocados e a data é gravada. Se qualquer uma falhar (download cortado, resposta de erro), os .parte
    são apagados e a pasta fica exatamente como estava."""
    os.makedirs(pasta, exist_ok=True)
    fim = fim or mes_de_hoje(hoje)
    destinos = {var: os.path.join(pasta, f'v{var}.json') for var in VARS}
    partes = {var: destinos[var] + '.parte' for var in VARS}

    def limpar():
        for parte in partes.values():
            if os.path.exists(parte):
                os.remove(parte)

    limpar()  # sobra de uma rodada interrompida
    for var in VARS:
        try:
            subprocess.run(['curl', '-sS', '--fail', '--proto', '=https', '--max-time', '120', '-o', partes[var], '--', url(var, fim=fim)], check=True)
            dados = ler_json(partes[var])
            if not (isinstance(dados, list) and len(dados) > 1 and isinstance(dados[1], dict) and 'V' in dados[1]):
                raise ValueError('não é tabela')
        except (subprocess.CalledProcessError, ValueError, OSError):
            limpar()
            raise SystemExit(f'O IBGE não entregou a série (variável {var}) até {fim}. Nada foi trocado: os arquivos antigos da pasta ficaram como estavam. '
                             'Se esse mês ainda não saiu, rode de novo dizendo o último mês publicado: '
                             f'python3 -I ingestao/ibge.py baixar {pasta} AAAAMM') from None
    # as 4 chegaram inteiras: agora sim troca tudo e grava a data
    for var in VARS:
        os.replace(partes[var], destinos[var])
    info = {'baixadoEm': (hoje or datetime.date.today()).isoformat(), 'api': url('48', fim=fim), 'pedidoAte': fim}
    gravar_json(os.path.join(pasta, 'baixado.json'), info, indent=1)
    return info


def info_do_download(pasta):
    """Data real do download e endereço pedido. Pasta baixada antes de existir o baixado.json:
    vale a data de gravação do arquivo baixado e o endereço fica sem o último mês (não se sabe qual foi pedido)."""
    caminho = os.path.join(pasta, 'baixado.json')
    if os.path.exists(caminho):
        return ler_json(caminho)
    quando = datetime.date.fromtimestamp(os.path.getmtime(os.path.join(pasta, 'v48.json')))
    return {'baixadoEm': quando.isoformat(), 'api': None, 'pedidoAte': None}


def montar(pasta):
    serie, ultimo = {}, None
    for var, campo in VARS.items():
        linhas = ler_json(os.path.join(pasta, f'v{var}.json'))[1:]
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


def arquivo(pasta):
    """O conteúdo de dados/ibge-custo-m2.json, montado a partir da pasta baixada (com a data real do download)."""
    serie, ultimo = montar(pasta)
    info = info_do_download(pasta)
    ufs = sorted(k for k in serie if k not in REGIOES)
    meses = sorted(serie['BR'])
    return {
        'fonte': {
            'nome': 'IBGE, Sistema Nacional de Pesquisa de Custos e Índices da Construção Civil (SINAPI), tabela 2296',
            'link': 'https://sidra.ibge.gov.br/tabela/2296',
            'api': info.get('api') or url('48', fim=ultimo.replace('-', '')),
            'baixadoEm': info['baixadoEm'],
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


if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'baixar':
        info = baixar(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
        print('baixado em', info['baixadoEm'], 'pedido até', info['pedidoAte'])
    elif cmd == 'montar':
        out = arquivo(sys.argv[2])
        gravar_json(sys.argv[3], out, separators=(',', ':'))
        print('ufs', len(out['ufs']), 'meses', len(out['meses']), out['meses'][0], '->', out['ultimoMes'], 'baixado em', out['fonte']['baixadoEm'])
