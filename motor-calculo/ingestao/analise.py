# Análise: junta o que a esteira leu de cada licitação e tira números confiáveis.
#
#   1. Mesma data: cada valor é levado do mês da tabela da licitação (data-base) para o mês do motor
#      pela variação do custo do m² do próprio estado (IBGE). Sem isso, licitação de 2024 parece barata.
#   2. Cobertura: soma das linhas conferidas ÷ valor estimado no PNCP. Planilha lida pela metade não entra.
#   3. Estatística robusta: mediana e quartis (não média). Obra fora da faixa
#      [Q1 − 1,5·IQR ; Q3 + 1,5·IQR] sai da conta com o motivo escrito, nunca em silêncio.
#   4. Conferência com o motor: valor atualizado ÷ (custo direto do motor × (1 + BDI medido na planilha)).
import glob, json, os, re, statistics, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ibge as IBGE
from arquivos import ler_json

DADOS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'dados')


def mes_do_motor(pasta=DADOS):
    """O mês do motor vem de um lugar só: a tabela SINAPI que está em dados/ (campo "mes" de sinapi-AAAA-MM.json).
    Trocar a tabela troca o mês para onde os valores das obras reais são levados."""
    arquivos = sorted(glob.glob(os.path.join(pasta, 'sinapi-[0-9][0-9][0-9][0-9]-[0-9][0-9].json')))
    if not arquivos:
        raise FileNotFoundError(f'Falta a tabela SINAPI do motor (sinapi-AAAA-MM.json) na pasta {pasta}')
    with open(arquivos[-1], encoding='utf-8') as f:
        m = re.search(r'"mes"\s*:\s*"(\d{4}-\d{2})"', f.read(2000))
    return m.group(1) if m else re.search(r'sinapi-(\d{4}-\d{2})\.json$', arquivos[-1]).group(1)


MES_MOTOR = mes_do_motor()
COBERTURA_MIN = 0.85
COBERTURA_MAX = 1.15
# faixa em que a soma lida vale como o valor da obra (a mesma usada contra o valor estimado do PNCP).
# PROVISÓRIA quando serve para aceitar obra sem valor estimado no PNCP (a soma fecha com o total escrito na própria
# planilha): os 97% a 103% não vêm de norma nem de obra medida. Pendência: docs/ESTEIRA.md, "O que falta decidir".
SOMA_FECHA = (0.97, 1.03)
# A tabela de preços de uma licitação não pode ser mais nova que a publicação. Para trás, o limite é PROVISÓRIO
# (pendência: ver docs/ESTEIRA.md, "O que falta decidir"): mês lido mais velho que isso é tratado como leitura errada.
MESES_ANTES_MAX = 24


def br(v):
    """Número em português: 13805.3 -> '13.805'; 0.3 -> '0,30'. Nunca em notação científica."""
    txt = f'{v:,.0f}' if abs(v) >= 100 else f'{v:,.2f}'
    return txt.replace(',', 'X').replace('.', ',').replace('X', '.')


def carregar_ibge(caminho):
    d = ler_json(caminho)
    serie = {uf: {m: {'total': v[0]} for m, v in zip(d['meses'], vals) if v[0]} for uf, vals in d['serie'].items()}
    return serie


def mes_anterior(mes, n):
    a, m = map(int, mes.split('-'))
    m -= n
    while m <= 0:
        m += 12
        a -= 1
    return f'{a}-{m:02d}'


def pct(x):
    return 'menos de 1%' if 0 < x < 0.01 else f'{x:.0%}'


def meses_entre(de, ate):
    return (int(ate[:4]) - int(de[:4])) * 12 + int(ate[5:7]) - int(de[5:7])


def data_base(meta, publicado_em):
    """Mês da tabela usada. O mês lido da planilha só vale se não for depois da publicação nem mais de
    MESES_ANTES_MAX meses antes dela (senão é texto lido errado, como "SUB-BASE 10-20").
    Se a planilha não diz, usa 3 meses antes da publicação (prática comum) e marca como suposto."""
    candidatos = [m for m in [meta.get('mesBase')] + list(meta.get('mesBaseOrdem') or []) if m]
    recusados = []
    for m in dict.fromkeys(candidatos):
        if publicado_em and not (0 <= meses_entre(m, publicado_em[:7]) <= MESES_ANTES_MAX):
            recusados.append(m)
            continue
        return m, 'planilha'
    if publicado_em:
        como = 'suposto: 3 meses antes da publicação'
        if recusados:
            como += (f' (o mês lido na planilha, {", ".join(recusados)}, não foi aceito: fica depois da publicação '
                     f'ou mais de {MESES_ANTES_MAX} meses antes dela)')
        return mes_anterior(publicado_em[:7], 3), como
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
    fora = {r: (f'{chave} {br(v)} abaixo de {br(lo)} (Q1 − 1,5×IQR)' if v < lo else f'{chave} {br(v)} acima de {br(hi)} (Q3 + 1,5×IQR)')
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
    # segunda conferência: soma lida ÷ total geral escrito na própria planilha
    declarado = meta.get('totalGeralDeclarado')
    sobre_declarado = round(conf / declarado, 4) if declarado and conf else None
    fecha_declarado = sobre_declarado is not None and SOMA_FECHA[0] <= sobre_declarado <= SOMA_FECHA[1]
    mes, mes_como = data_base(meta, compra.get('publicadoEm'))
    if cobertura and SOMA_FECHA[0] <= cobertura <= SOMA_FECHA[1]:
        base_valor, valor_de = conf, 'soma das linhas da planilha (fecha com o valor estimado do PNCP)'
    elif est:
        base_valor, valor_de = est, 'valor estimado do PNCP'
    elif fecha_declarado:
        base_valor, valor_de = conf, 'soma das linhas da planilha (fecha com o total escrito nela; o PNCP não publicou o valor estimado)'
    else:
        base_valor, valor_de = None, None
    bdi = meta.get('bdiMedido') or meta.get('bdiDeclarado')
    fora_soma = meta.get('foraDaSoma') or {}
    sem_un = fora_soma.get('unidadeDesconhecida')
    motivos = []  # motivos de leitura: com qualquer um deles a obra não tem valor confiável
    if not conf:
        motivos.append('sem planilha legível')
    elif not est:
        if not fecha_declarado:
            motivos.append('valor estimado não publicado no PNCP: não dá para conferir se a planilha foi lida inteira'
                           + (f' (a soma lida é {pct(sobre_declarado)} do total escrito na planilha)' if sobre_declarado is not None else ''))
    elif cobertura is not None and cobertura < COBERTURA_MIN:
        motivos.append(f'planilha lida só em parte ({pct(cobertura)} do valor estimado)'
                       + (f'; {sem_un["linhas"]} linhas ficaram de fora por unidade que a esteira não conhece ({", ".join(sem_un["unidades"][:8])})' if sem_un else ''))
    elif cobertura is not None and cobertura > COBERTURA_MAX:
        motivos.append(f'soma das linhas passa do valor estimado ({cobertura:.0%}): planilha repetida ou de outro lote')
    if motivos:
        base_valor, valor_de = None, None  # obra que saiu por leitura não fica com valor gravado
    atual, fator = atualizar(base_valor, compra.get('uf'), mes, serie)
    if base_valor and atual is None:
        # diz o mês que falta de verdade: o da obra ou o do motor (quando a tabela SINAPI é mais nova que o arquivo do IBGE)
        do_estado = serie.get(compra.get('uf')) or {}
        falta = mes if not do_estado.get(mes) else MES_MOTOR
        motivos.append(f'sem custo do m² do IBGE para {compra.get("uf") or "o estado"} em {falta or "data desconhecida"}'
                       + (' (mês do motor: atualize dados/ibge-custo-m2.json)' if falta == MES_MOTOR and falta != mes else '')
                       + ': não dá para levar o valor ao mês do motor')
    if not medida:
        motivos.append('sem a medida da obra (área, comprimento, pessoas...)')
    return {
        'id': id_, 'opcao': opcao, 'pncp': link, 'municipio': compra.get('municipio'), 'uf': compra.get('uf'),
        'objeto': (compra.get('objeto') or '')[:240], 'publicadoEm': compra.get('publicadoEm'), 'situacao': compra.get('situacao'),
        'valorEstimado': est, 'valorHomologado': compra.get('valorHomologado'),
        'razaoHomologado': round(compra['valorHomologado'] / est, 4) if est and compra.get('valorHomologado') else None,
        'planilha': {'linhasLidas': meta.get('linhasLidas'), 'linhasConferidas': meta.get('linhasConferidas'),
                     'totalConferido': meta.get('totalConferido'), 'totalComBdi': conf, 'versoes': meta.get('versoes'), 'cobertura': cobertura, 'totaisDasLinhas': meta.get('totaisDasLinhas'),
                     'totalDeclarado': declarado, 'somaSobreTotalDeclarado': sobre_declarado, 'foraDaSoma': fora_soma},
        'bdi': {'medido': meta.get('bdiMedido'), 'medidoEmLinhas': meta.get('bdiMedidoN'), 'declarado': meta.get('bdiDeclarado'), 'usado': bdi},
        'mesBase': mes, 'mesBaseComo': mes_como, 'desonerado': meta.get('desonerado'),
        'medida': medida, 'medidaComo': medida_como,
        'valorUsado': base_valor, 'valorUsadoDe': valor_de,
        'valorAtualizado': atual, 'fatorIbge': fator, 'mesAtualizado': MES_MOTOR,
        'porMedidaAtualizado': round(atual / medida, 2) if atual and medida else None,
        'fora': '; '.join(motivos) or None,
    }
