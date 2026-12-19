# Análise: junta o que a esteira leu de cada licitação e tira números confiáveis.
#
#   1. Mesma data: cada valor é levado do mês da tabela da licitação (data-base) para o mês do motor
#      pela variação do custo do m² do próprio estado (IBGE). Sem isso, licitação de 2024 parece barata.
#   2. Cobertura: soma das linhas conferidas ÷ valor estimado no PNCP. Planilha lida pela metade não entra.
#   3. Estatística robusta: mediana e quartis (não média). Obra fora da faixa
#      [Q1 − 1,5·IQR ; Q3 + 1,5·IQR] sai da conta com o motivo escrito, nunca em silêncio.
#   4. Conferência com o motor: valor atualizado ÷ (custo direto do motor × (1 + BDI medido na planilha)).
import json, os, statistics, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ibge as IBGE

MES_MOTOR = '2026-11'
COBERTURA_MIN = 0.85


def carregar_ibge(caminho):
    d = json.load(open(caminho))
    serie = {uf: {m: {'total': v[0]} for m, v in zip(d['meses'], vals) if v[0]} for uf, vals in d['serie'].items()}
    return serie


def mes_anterior(mes, n):
    a, m = map(int, mes.split('-'))
    m -= n
    while m <= 0:
        m += 12
        a -= 1
    return f'{a}-{m:02d}'


def data_base(meta, publicado_em):
    """Mês da tabela usada. Se a planilha não diz, usa 3 meses antes da publicação (prática comum) e marca como suposto."""
    if meta.get('mesBase'):
        return meta['mesBase'], 'planilha'
    if publicado_em:
        return mes_anterior(publicado_em[:7], 3), 'suposto: 3 meses antes da publicação'
    return None, 'sem data'


def atualizar(valor, uf, mes, serie, para=MES_MOTOR):
    if not (valor and uf and mes):
        return None, None
    try:
        v = IBGE.atualizar(valor, uf, mes, para, serie)
        return round(v, 2), round(v / valor, 4)
    except KeyError:
        return None, None


def quartis(xs):
    o = sorted(xs)
    if len(o) < 4:
        return o[0], statistics.median(o), o[-1]
    q = statistics.quantiles(o, n=4, method='inclusive')
    return q[0], q[1], q[2]


def robusta(valores, rotulos=None, chave='valor'):
    """Mediana, quartis, mínimo e máximo; marca quem está fora da faixa de Tukey e diz por quê."""
    rotulos = rotulos or [str(i) for i in range(len(valores))]
    pares = [(r, v) for r, v in zip(rotulos, valores) if v is not None]
    if not pares:
        return {'n': 0}
    xs = [v for _, v in pares]
    q1, med, q3 = quartis(xs)
    iqr = q3 - q1
    lo, hi = q1 - 1.5 * iqr, q3 + 1.5 * iqr
    fora = {r: (f'{chave} {v:.4g} abaixo de {lo:.4g} (Q1 − 1,5×IQR)' if v < lo else f'{chave} {v:.4g} acima de {hi:.4g} (Q3 + 1,5×IQR)')
            for r, v in pares if len(xs) >= 5 and (v < lo or v > hi)}
    dentro = [v for r, v in pares if r not in fora]
    return {'n': len(dentro), 'nFora': len(fora), 'mediana': round(statistics.median(dentro), 4),
            'q1': round(quartis(dentro)[0], 4), 'q3': round(quartis(dentro)[2], 4),
            'min': round(min(dentro), 4), 'max': round(max(dentro), 4), 'fora': fora}


def registro_obra(id_, compra, meta, linhas, medida, medida_como, serie, opcao, link):
    """O registro canônico de uma licitação, com fonte em cada número."""
    est = compra.get('valorEstimado')
    conf = meta.get('totalComBdi') or meta.get('totalConferido') or 0  # valor da obra com BDI, como o estimado
    cobertura = round(conf / est, 4) if est else None
    mes, mes_como = data_base(meta, compra.get('publicadoEm'))
    base_valor = conf if (cobertura and 0.97 <= cobertura <= 1.03) else (est or conf)
    atual, fator = atualizar(base_valor, compra.get('uf'), mes, serie)
    bdi = meta.get('bdiMedido') or meta.get('bdiDeclarado')
    motivos = []
    if not conf:
        motivos.append('sem planilha legível')
    elif not est:
        motivos.append('valor estimado não publicado no PNCP: não dá para conferir se a planilha foi lida inteira')
    elif cobertura is not None and cobertura < COBERTURA_MIN:
        motivos.append(f'planilha lida só em parte ({cobertura:.0%} do valor estimado)')
    elif cobertura is not None and cobertura > 1.15:
        motivos.append(f'soma das linhas passa do valor estimado ({cobertura:.0%}): planilha repetida ou de outro lote')
    if not medida:
        motivos.append('sem a medida da obra (área, comprimento, pessoas...)')
    return {
        'id': id_, 'opcao': opcao, 'pncp': link, 'municipio': compra.get('municipio'), 'uf': compra.get('uf'),
        'objeto': (compra.get('objeto') or '')[:240], 'publicadoEm': compra.get('publicadoEm'), 'situacao': compra.get('situacao'),
        'valorEstimado': est, 'valorHomologado': compra.get('valorHomologado'),
        'razaoHomologado': round(compra['valorHomologado'] / est, 4) if est and compra.get('valorHomologado') else None,
        'planilha': {'linhasLidas': meta.get('linhasLidas'), 'linhasConferidas': meta.get('linhasConferidas'),
                     'totalConferido': meta.get('totalConferido'), 'totalComBdi': conf, 'versoes': meta.get('versoes'), 'cobertura': cobertura, 'totaisDasLinhas': meta.get('totaisDasLinhas')},
        'bdi': {'medido': meta.get('bdiMedido'), 'medidoEmLinhas': meta.get('bdiMedidoN'), 'declarado': meta.get('bdiDeclarado'), 'usado': bdi},
        'mesBase': mes, 'mesBaseComo': mes_como, 'desonerado': meta.get('desonerado'),
        'medida': medida, 'medidaComo': medida_como,
        'valorAtualizado': atual, 'fatorIbge': fator, 'mesAtualizado': MES_MOTOR,
        'porMedidaAtualizado': round(atual / medida, 2) if atual and medida else None,
        'fora': '; '.join(motivos) or None,
    }
