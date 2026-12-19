# Extração das linhas de uma planilha orçamentária (texto vindo de PDF ou de XLSX), sem depender de layout fixo.
#
# Cada linha de serviço vira: item, base (SINAPI, ORSE, própria...), código, descrição, unidade, quantidade,
# preço unitário (sem e com BDI, quando houver), total. A linha só é aceita como "conferida" quando os
# próprios números dela fecham: quantidade × preço unitário = total (tolerância de 1% ou R$ 0,05).
# Isso derruba sozinho leitura torta de coluna, número de página, CPF, data etc.
#
# Também lê da planilha: BDI declarado, BDI medido (preço com BDI ÷ preço sem BDI, mediana das linhas),
# mês da tabela SINAPI usada (data-base) e se é desonerada.
#
# Uso: python3 -I ingestao/planilha.py <arquivo.txt> [sinapi.json]
import json, re, statistics, sys

UNIDADES = {
    'M': 'M', 'ML': 'M', 'M1': 'M', 'MT': 'M', 'METRO': 'M', 'M2': 'M2', 'M²': 'M2', 'M3': 'M3', 'M³': 'M3',
    'KG': 'KG', 'UN': 'UN', 'UND': 'UN', 'UNID': 'UN', 'U': 'UN', 'PC': 'UN', 'PÇ': 'UN', 'PECA': 'UN', 'PEÇA': 'UN',
    'CJ': 'CJ', 'CONJ': 'CJ', 'JG': 'CJ', 'VB': 'VB', 'H': 'H', 'HR': 'H', 'L': 'L', 'T': 'T', 'TON': 'T',
    'MES': 'MES', 'MÊS': 'MES', 'DIA': 'DIA', 'M3XKM': 'M3XKM', 'TXKM': 'TXKM', 'M3XKM': 'M3XKM', 'CHP': 'CHP', 'CHI': 'CHI',
}
BASES = r'SINAPI|SICRO\d?|ORSE|SEINFRA|GOINFRA|AGETOP|SUDECAP|SETOP|SIURB|EMOP|CDHU|SBC|IOPES|FDE|SEDOP|CAEMA|COMPESA|EMBASA|DER\S*|PR[ÓO]PRI[AO]|COMPOSI[ÇC][ÃA]O|CPU|COTA[ÇC][ÃA]O|MERCADO'
RE_BASE = re.compile(rf'\b({BASES})\b', re.I)
RE_ITEM = re.compile(r'^\s*(\d{1,3}(?:\.\d{1,3}){0,6})\.?(?=\s|\||$)')
RE_COD = re.compile(r'(?<![\w.,/])(\d{4,6}(?:[_-]ADP[\w-]*)?|[A-Z]{1,6}[-_ ]?\d{1,6}(?:[.-]\d{1,4})?)(?![\w,/])')
RE_NUM_BR = re.compile(r'^-?\d{1,3}(?:\.\d{3})*,\d+$|^-?\d+,\d+$')
RE_NUM = re.compile(r'^-?\d+(?:\.\d+)?$')
MESES = {'jan': 1, 'fev': 2, 'mar': 3, 'abr': 4, 'mai': 5, 'jun': 6, 'jul': 7, 'ago': 8, 'set': 9, 'out': 10, 'nov': 11, 'dez': 12}


def numero(tok, xlsx):
    t = tok.strip().replace('R$', '').replace(' ', '')
    if RE_NUM_BR.match(t):
        return float(t.replace('.', '').replace(',', '.'))
    if RE_NUM.match(t):
        if not xlsx and re.fullmatch(r'-?\d{1,3}(?:\.\d{3})+', t):
            return float(t.replace('.', ''))  # 1.234 no PDF = mil duzentos e trinta e quatro
        return float(t)
    return None


def campos(linha, xlsx):
    if xlsx:
        return [c.strip() for c in linha.split('|')]
    return [c.strip() for c in re.split(r'\s{2,}|\t', linha.strip())]


def fecha(a, b, c):
    return c > 0 and abs(a * b - c) <= max(0.05, 0.01 * c)


def ler_linha(linha, xlsx, indice=None):
    cs = campos(linha, xlsx)
    # posição da unidade: o primeiro campo que é só uma unidade conhecida e tem número logo depois
    for k, c in enumerate(cs):
        u = UNIDADES.get(c.upper().replace('.', '').strip())
        if not u:
            continue
        nums = []
        for x in cs[k + 1:]:
            v = numero(x, xlsx)
            if v is not None:
                nums.append(v)
        if len(nums) < 2:
            continue
        # procura quantidade × preço = total, com a quantidade sendo o primeiro número
        q = nums[0]
        trincas = [(q, nums[j], nums[l]) for j in range(1, len(nums)) for l in range(j + 1, len(nums)) if fecha(q, nums[j], nums[l])]
        antes = cs[:k]
        texto_antes = ' | '.join(antes)
        item = RE_ITEM.match(antes[0]).group(1) if antes and RE_ITEM.match(antes[0]) else None
        mb = RE_BASE.search(texto_antes)
        base = mb.group(1).upper() if mb else None
        cod = None
        for a in antes:
            if a == item or (mb and a.upper() == base):
                continue
            m = RE_COD.match(a.strip())  # o código pode vir colado na palavra seguinte ("92463_ADP-01 COMPOSIÇÃO")
            if m and (m.end() == len(a.strip()) or a.strip()[m.end()] == ' '):
                cod = m.group(1)
                break
        if not cod:  # código no meio do texto ("SINAPI 96521 ESCAVAÇÃO ...")
            m = re.search(r'(?:' + BASES + r')\S*\s+(\d{4,6}(?:_ADP[\w-]*)?)\b', texto_antes, re.I)
            if m:
                cod = m.group(1)
        com_letra = [a for a in antes if re.search(r'[A-Za-zÀ-ú]{3}', a) and not RE_BASE.fullmatch(a.strip())]
        desc = max(com_letra, key=len) if com_letra else ''
        r = {'item': item, 'base': base, 'cod': cod, 'desc': desc[:200], 'un': u, 'qtd': q}
        if not (item or cod) or not (cod or desc):
            continue  # sem item nem código, ou sem texto: não é linha de serviço
        r['_nums'] = nums
        if trincas:
            trincas.sort(key=lambda t: t[1])
            r.update(pu=trincas[0][1], total=trincas[0][2], conferida=True)
            if len(trincas) > 1 and trincas[-1][1] > trincas[0][1] * 1.01:
                r.update(puAlto=trincas[-1][1], totalAlto=trincas[-1][2])
        else:
            r.update(pu=nums[1], total=None, conferida=False)
        if indice and cod:
            base_cod = re.match(r'\d{4,6}', cod)
            c = indice.get(base_cod.group()) if base_cod else None
            if c:
                r['sinapi'] = base_cod.group()
                r['mesmaUnidade'] = UNIDADES.get((c.get('un') or '').upper().replace('.', ''), (c.get('un') or '').upper()) == u
        return r
    return None


def classificar_bdi(linhas):
    """1ª passada: razão entre dois preços da mesma linha (preço com BDI ÷ sem BDI) em todas as linhas;
    o valor que mais se repete é o BDI da planilha. 2ª passada: cada linha diz se o preço conferido é com ou sem BDI."""
    razoes = []
    for l in linhas:
        if not l['conferida']:
            continue
        for x in l['_nums'][1:]:
            if x and l['pu'] and 1.05 < max(x, l['pu']) / min(x, l['pu']) < 1.6:
                razoes.append(round(max(x, l['pu']) / min(x, l['pu']), 3))
    fator = None
    if len(razoes) >= 5:
        grupos = {}
        for r in razoes:
            grupos.setdefault(round(r, 2), []).append(r)
        top = max(grupos.values(), key=len)
        if len(top) >= max(3, 0.2 * len(razoes)):
            fator = statistics.median(top)
    for l in linhas:
        nums = l.pop('_nums')
        l['precoTem'] = None
        if not (fator and l['conferida']):
            continue
        for x in nums[1:]:
            if abs(x - l['pu'] * fator) <= max(0.02, 0.006 * x):
                l.update(puSemBdi=l['pu'], puComBdi=x, precoTem='semBdi'); break
            if abs(x * fator - l['pu']) <= max(0.02, 0.006 * l['pu']):
                l.update(puSemBdi=x, puComBdi=l['pu'], precoTem='comBdi'); break
        if l.get('puAlto') and not l['precoTem'] and abs(l['puAlto'] / l['pu'] - fator) < 0.01:
            l.update(puSemBdi=l['pu'], puComBdi=l['puAlto'], precoTem='semBdi')
    return fator


def metadados(txt, linhas):
    m = {}
    bdis = [float(x.replace(',', '.')) for x in re.findall(r'BDI[^\n\d%]{0,40}?(\d{1,2}[,.]\d{1,4})\s*%', txt, re.I)]
    bdis = [b for b in bdis if 10 <= b <= 40]
    if bdis:
        m['bdiDeclarado'] = statistics.mode(bdis)
    razoes = [l['puComBdi'] / l['puSemBdi'] for l in linhas if l.get('puComBdi')]
    if len(razoes) >= 5:
        m['bdiMedido'] = round((statistics.median(razoes) - 1) * 100, 2)
        m['bdiMedidoN'] = len(razoes)
        tem = [l['precoTem'] for l in linhas if l.get('precoTem')]
        m['totaisDasLinhas'] = statistics.mode(tem)  # 'comBdi' ou 'semBdi': o total de cada linha usa esse preço
    tg = re.findall(r'(?:TOTAL\s+GERAL|VALOR\s+TOTAL\s+(?:GERAL|DA\s+OBRA|DO\s+OR[ÇC]AMENTO)|TOTAL\s+DA\s+OBRA|TOTAL\s+COM\s+BDI)\D{0,30}?(\d{1,3}(?:\.\d{3})*,\d{2})', txt, re.I)
    if tg:
        m['totalGeralDeclarado'] = max(float(x.replace('.', '').replace(',', '.')) for x in tg)
    # data-base: "SINAPI 03/2026", "SINAPI - MARÇO/2026", "data base: 02/2025", "02-25 (N DES.)"
    achados = []
    for a, b in re.findall(r'(?:SINAPI|data[- ]?base|refer[êe]ncia|base)\D{0,25}?(\d{1,2})\s*[/-]\s*(20\d{2}|\d{2})\b', txt, re.I):
        ano = int(b) + (2000 if len(b) == 2 else 0)
        if 1 <= int(a) <= 12 and 2018 <= ano <= 2027:
            achados.append(f'{ano}-{int(a):02d}')
    for nome, ano in re.findall(r'(?:SINAPI|data[- ]?base|refer[êe]ncia)\D{0,25}?\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?\s*(?:/|de|-)?\s*(20\d{2})', txt, re.I):
        achados.append(f'{ano}-{MESES[nome.lower()[:3]]:02d}')
    # cabeçalho padrão da Caixa: "08-25 (DES.)" ou "02-25 (N DES.)" = mês-ano da tabela e desoneração
    caixa = re.findall(r'\b(\d{2})-(\d{2})\s*\((N\.?\s*)?DES', txt)
    for mm, aa, n in caixa:
        if 1 <= int(mm) <= 12:
            achados += [f'20{aa}-{mm}'] * 3  # pesa mais: é o campo próprio da data-base
    if achados:
        m['mesBase'] = statistics.mode(achados)
        m['mesBaseCandidatos'] = sorted(set(achados))[:6]
    t = txt.lower()
    if caixa:
        m['desonerado'] = not caixa[0][2]
    elif re.search(r'n[ãa]o[\s-]*desonerad|sem desonera|\(n\.? ?des', t):
        m['desonerado'] = False
    elif re.search(r'\bdesonerad[oa]\b|com desonera', t):
        m['desonerado'] = True
    return m


def versoes(linhas):
    """Separa cópias da mesma planilha dentro do arquivo (sintética sem BDI, com BDI, resumo...).
    Quando o mesmo número de item volta a aparecer, começa outra cópia. Linhas sem número de item
    (composição analítica, insumos) ficam de fora se a planilha numera os itens."""
    com_item = [l for l in linhas if l['item']]
    if len(com_item) < max(20, 0.1 * len(linhas)):
        return [linhas]  # planilha sem numeração de item: fica tudo
    vistos, vers = {}, []
    for l in com_item:
        k = vistos.get(l['item'], 0)
        vistos[l['item']] = k + 1
        while len(vers) <= k:
            vers.append([])
        vers[k].append(l)
    return [v for v in vers if len(v) >= 0.2 * len(vers[0])]


def ler(txt, indice=None, alvo=None):
    """alvo = valor estimado da licitação (quando se sabe): escolhe a cópia da planilha que fecha com ele."""
    xlsx = txt.startswith('=== ABA:') or txt.count(' | ') > txt.count('\n') * 0.5
    linhas = []
    for bruta in txt.splitlines():
        if not bruta.strip():
            continue
        r = ler_linha(bruta, xlsx, indice)
        if r and r['qtd'] > 0:
            linhas.append(r)
    # tira repetidas (a mesma planilha aparece em mais de uma aba ou no resumo)
    vistas, unicas = set(), []
    for l in linhas:
        k = (l['item'], l['cod'] or l['desc'][:40], l['un'], round(l['qtd'], 4), l.get('pu'), l.get('total'))
        if k in vistas:
            continue
        vistas.add(k)
        unicas.append(l)
    vs = versoes(unicas)
    for v in vs:
        classificar_bdi(v)
    def total(v, com_bdi=True):
        t = sum(l['total'] for l in v if l['conferida'])
        tem = [l.get('precoTem') for l in v if l.get('precoTem')]
        if com_bdi and tem and statistics.mode(tem) == 'semBdi':
            r = [l['puComBdi'] / l['puSemBdi'] for l in v if l.get('puComBdi')]
            t *= statistics.median(r) if r else 1
        return t
    if alvo and len(vs) > 1:
        unicas = min(vs, key=lambda v: abs(total(v) / alvo - 1))
    else:
        unicas = vs[0]
    meta = metadados(txt, unicas)
    meta['versoes'] = [{'linhas': len(v), 'total': round(sum(l['total'] for l in v if l['conferida']), 2)} for v in vs]
    meta['totalComBdi'] = round(total(unicas), 2)
    conf = [l for l in unicas if l['conferida']]
    meta.update(linhasLidas=len(unicas), linhasConferidas=len(conf),
                totalConferido=round(sum(l['total'] for l in conf), 2))
    return unicas, meta


if __name__ == '__main__':
    indice = json.load(open(sys.argv[2]))['composicoes'] if len(sys.argv) > 2 else None
    L, M = ler(open(sys.argv[1], errors='replace').read(), indice)
    print(json.dumps(M, ensure_ascii=False))
    for l in L[:25]:
        print(('OK ' if l['conferida'] else '?? ') + f"{l['item'] or '':10} {l['base'] or '':8} {l['cod'] or '':14} {l['un']:3} {l['qtd']:>10} {l.get('pu')} {l.get('precoTem')} {l.get('total')} | {l['desc'][:50]}")
