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
# O que a esteira não consegue ler fica contado em "meta" (linhas com unidade que ela não conhece,
# cópias e blocos deixados de fora), para nada sumir sem aviso.
#
# Uso: python3 -I ingestao/planilha.py <arquivo.txt> [sinapi.json]
import json, os, re, statistics, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arquivos import ler_json, ler_texto

# Unidade escrita na planilha -> unidade padrão. Inclui todas as unidades que o SINAPI 11/2026 usa em
# composições e insumos (UNXKM, MXKM, PAR, CENTO, KWH, M2XMES...) e as formas comuns em planilha de prefeitura.
UNIDADES = {
    'M': 'M', 'ML': 'M', 'M1': 'M', 'MT': 'M', 'METRO': 'M', 'METROS': 'M',
    'M2': 'M2', 'M²': 'M2', 'M3': 'M3', 'M³': 'M3', 'KM': 'KM', 'HA': 'HA',
    'KG': 'KG', 'T': 'T', 'TON': 'T', 'L': 'L', 'LT': 'L', 'LITRO': 'L', 'LITROS': 'L',
    'UN': 'UN', 'UND': 'UN', 'UNID': 'UN', 'UD': 'UN', 'UNIDADE': 'UN', 'UNIDADES': 'UN', 'U': 'UN',
    'PC': 'UN', 'PÇ': 'UN', 'PECA': 'UN', 'PEÇA': 'UN',
    'PT': 'PT', 'PTO': 'PT', 'PONTO': 'PT', 'PONTOS': 'PT',
    'CJ': 'CJ', 'CONJ': 'CJ', 'CONJUNTO': 'CJ', 'JG': 'CJ', 'JOGO': 'CJ', 'PAR': 'PAR', 'CX': 'CX', 'CAIXA': 'CX',
    'SC': 'SC', 'SACO': 'SC', 'SACOS': 'SC', 'SC25KG': 'SC25KG', 'CENTO': 'CENTO', 'MIL': 'MIL',
    'VB': 'VB', 'VERBA': 'VB', 'GL': 'GL', 'GLB': 'GL', 'GLOBAL': 'GL',
    'H': 'H', 'HR': 'H', 'HORA': 'H', 'HORAS': 'H', 'DIA': 'DIA', 'DIAS': 'DIA', 'MES': 'MES', 'MÊS': 'MES', 'MESES': 'MES',
    'KWH': 'KWH', 'CHP': 'CHP', 'CHI': 'CHI',
    'M3XKM': 'M3XKM', 'TXKM': 'TXKM', 'UNXKM': 'UNXKM', 'MXKM': 'MXKM', 'M2XKM': 'M2XKM', 'KGXKM': 'KGXKM', 'LXKM': 'LXKM',
    'M2XMES': 'M2XMES', 'MXMES': 'MXMES', 'UNXMES': 'UNXMES',
}
# campo curto, sem espaço, que parece unidade (para contar o que ficou de fora por unidade desconhecida)
RE_PARECE_UNIDADE = re.compile(r'[A-Za-zÀ-ú][A-Za-zÀ-ú0-9²³/.]{0,9}')
BASES = r'SINAPI|SICRO\d?|ORSE|SEINFRA|GOINFRA|AGETOP|SUDECAP|SETOP|SIURB|EMOP|CDHU|SBC|IOPES|FDE|SEDOP|CAEMA|COMPESA|EMBASA|DER\S*|PR[ÓO]PRI[AO]|COMPOSI[ÇC][ÃA]O|CPU|COTA[ÇC][ÃA]O|MERCADO'
RE_BASE = re.compile(rf'\b({BASES})\b', re.I)
RE_ITEM = re.compile(r'^\s*(\d{1,3}(?:\.\d{1,3}){0,6})\.?(?=\s|\||$)')
RE_COD = re.compile(r'(?<![\w.,/])(\d{4,6}(?:[_-]ADP[\w-]*)?|[A-Z]{1,6}[-_ ]?\d{1,6}(?:[.-]\d{1,4})?)(?![\w,/])')
RE_NUM_BR = re.compile(r'^-?\d{1,3}(?:\.\d{3})*,\d+$|^-?\d+,\d+$')
RE_NUM = re.compile(r'^-?\d+(?:\.\d+)?$')
RE_NUM_MILHARES = re.compile(r'^-?\d{1,3}(?:\.\d{3}){2,}$')  # vários grupos de milhar, sem vírgula: 1.234.567
RE_NUM_EXP = re.compile(r'^-?\d+(?:\.\d+)?[eE][-+]?\d+$')  # como o Excel grava número muito pequeno ou muito grande
MESES = {'jan': 1, 'fev': 2, 'mar': 3, 'abr': 4, 'mai': 5, 'jun': 6, 'jul': 7, 'ago': 8, 'set': 9, 'out': 10, 'nov': 11, 'dez': 12}


def numero(tok, xlsx):
    """Um campo sem espaço comum dentro -> número, ou None. Campo com espaço ("1 234,56", "10 5,00") é com
    leituras_do_campo(), que sabe se é milhar com espaço ou duas colunas coladas."""
    t = tok.replace('R$', '').replace('\u2212', '-').strip()
    t = re.sub(r'[\u00a0\u202f\u2009]', '', t)  # espaço que não quebra, usado como separador de milhar
    if len(t) > 2 and t[0] == '(' and t[-1] == ')':  # negativo de contador: (1.234,56)
        t = '-' + t[1:-1].strip()
    t = re.sub(r'^-\s+', '-', t)
    if xlsx and RE_NUM_EXP.match(t):
        return float(t)
    if RE_NUM_BR.match(t):
        return float(t.replace('.', '').replace(',', '.'))
    if RE_NUM_MILHARES.match(t):
        return float(t.replace('.', ''))  # 1.234.567: dois ou mais pontos só pode ser milhar (PDF ou XLSX)
    if RE_NUM.match(t):
        if not xlsx and re.fullmatch(r'-?\d{1,3}(?:\.\d{3})+', t):
            return float(t.replace('.', ''))  # 1.234 no PDF = mil duzentos e trinta e quatro
        return float(t)
    return None


RE_MILHAR_INI = re.compile(r'^\(?-?(?:R\$)?\d{1,3}$')  # começo de número com milhar separado por espaço: "1", "12", "125"
RE_MILHAR_MEIO = re.compile(r'^\d{3}$')
RE_MILHAR_FIM = re.compile(r'^\d{3}(?:,\d+)?\)?$')


def leituras_do_campo(x, xlsx):
    """Todos os jeitos de ler os números de UM campo, do mais provável para o menos. Cada jeito é uma lista.
    "1.234,56" -> [[1234.56]]. Campo com espaço dentro pode ser milhar separado por espaço ("1 234,56" =
    1234,56) ou duas colunas coladas no PDF ("10 5,00" = 10 e 5,00). Quando só um jeito existe, é ele.
    Quando existem os dois ("10 500,00"), vêm os dois: primeiro o número colado, depois o separado; quem
    decide é a conta quantidade × preço = total (ver melhor_leitura). Campo que não é número: []."""
    v = numero(x, xlsx)
    if v is not None:
        return [[v]]
    pedacos = x.replace('R$', ' ').split()
    if len(pedacos) < 2 or len(pedacos) > 8:
        return []
    jeitos = []

    def partir(i, feito):
        if i == len(pedacos):
            jeitos.append(feito)
            return
        # grupo colado mais longo primeiro: "1 234 567,89" antes de "1 | 234 567,89"
        for j in range(len(pedacos), i, -1):
            g = pedacos[i:j]
            if len(g) == 1:
                n = numero(g[0], xlsx)
            elif RE_MILHAR_INI.match(g[0]) and all(RE_MILHAR_MEIO.match(m) for m in g[1:-1]) and RE_MILHAR_FIM.match(g[-1]):
                n = numero(''.join(g), xlsx)
            else:
                n = None
            if n is not None:
                partir(j, feito + [n])

    partir(0, [])
    jeitos.sort(key=len)  # menos números = mais colado = mais provável (a ordem entre iguais se mantém)
    return jeitos


def numeros(campos_, xlsx):
    """Os números de uma lista de campos, na ordem, pelo jeito mais provável de cada campo:
    milhar com espaço vira um número só ("1 234,56"); o que não tem cara de milhar vira dois ("10 5,00")."""
    out = []
    for x in campos_:
        jeitos = leituras_do_campo(x, xlsx)
        if jeitos:
            out += jeitos[0]
    return out


def leituras(campos_, xlsx, limite=64):
    """Os jeitos de ler a lista inteira, do mais provável para o menos (no máximo "limite")."""
    por_campo = [j for j in (leituras_do_campo(x, xlsx) for x in campos_) if j]
    out = [[]]
    for jeitos in por_campo:
        out = [feito + j for feito in out for j in jeitos][:limite]
    # o primeiro é sempre o mais provável; os outros, por quantos campos mudaram (menos números primeiro)
    return out[:1] + sorted(out[1:], key=len)


def melhor_leitura(campos_, xlsx):
    """Os números da linha. Quando algum campo dá para ler de dois jeitos, fica o primeiro jeito em que
    a conta fecha (o primeiro número × algum preço = algum total). Se nenhum fecha, fica o mais provável."""
    todas = leituras(campos_, xlsx)
    for nums in todas:
        if len(nums) >= 3 and any(fecha(nums[0], nums[j], nums[l]) for j in range(1, len(nums)) for l in range(j + 1, len(nums))):
            return nums
    return todas[0]


def campos(linha, xlsx):
    if xlsx:
        return [c.strip() for c in linha.split('|')]
    return [c.strip() for c in re.split(r'\s{2,}|\t', linha.strip())]


def fecha(a, b, c):
    return c > 0 and abs(a * b - c) <= max(0.05, 0.01 * c)


def soma_de_partes(trincas):
    """Planilha com colunas separadas de material e de mão de obra: a linha traz preço de material, preço de
    mão de obra e preço total, e os três totais. As três contas fecham. O preço da linha é o TOTAL, que é a
    soma das outras duas (no preço e no total). Devolve (posição do total, posições das partes) ou None."""
    n = len(trincas)
    for c in range(n):  # trincas em ordem de preço: o primeiro total que é soma de duas partes menores
        _, pc, tc = trincas[c]
        for a in range(c):
            for b in range(a + 1, c):
                pa, ta = trincas[a][1], trincas[a][2]
                pb, tb = trincas[b][1], trincas[b][2]
                if pa > 0 and pb > 0 and abs(pa + pb - pc) <= max(0.02, 0.005 * pc) and abs(ta + tb - tc) <= max(0.05, 0.01 * tc):
                    return c, (a, b)
    return None


def unidade_desconhecida(cs, xlsx):
    """Linha que tem número de item ou código, um campo curto no lugar da unidade e números que fecham
    (quantidade × preço = total), mas a unidade não está em UNIDADES. Não entra na soma; fica contada."""
    for k, c in enumerate(cs[:-1]):
        if k == 0 or not RE_PARECE_UNIDADE.fullmatch(c) or UNIDADES.get(c.upper().replace('.', '').strip()):
            continue
        if RE_BASE.fullmatch(c) or not numeros(cs[k + 1:k + 2], xlsx):
            continue  # a unidade fica logo antes da quantidade
        nums = melhor_leitura(cs[k + 1:], xlsx)
        if len(nums) < 3 or nums[0] <= 0:
            continue
        totais = [nums[l] for j in range(1, len(nums)) for l in range(j + 1, len(nums)) if fecha(nums[0], nums[j], nums[l])]
        antes = cs[:k]
        tem_item = bool(RE_ITEM.match(antes[0]))
        tem_cod = any(RE_COD.fullmatch(a.strip()) for a in antes[1:] if not RE_ITEM.fullmatch(a.strip()))
        tem_texto = any(re.search(r'[A-Za-zÀ-ú]{3}', a) for a in antes)
        if totais and (tem_item or tem_cod) and tem_texto:
            return {'unidadeDesconhecida': c.upper().replace('.', '').strip(), 'total': max(totais)}
    return None


def ler_linha(linha, xlsx, indice=None):
    cs = campos(linha, xlsx)
    # posição da unidade: o primeiro campo que é só uma unidade conhecida e tem número logo depois
    for k, c in enumerate(cs):
        u = UNIDADES.get(c.upper().replace('.', '').strip())
        if not u:
            continue
        # descrição que é só uma palavra de unidade ("CAIXA", "PONTO", "CONJUNTO") seguida da unidade de verdade
        # ("CAIXA | UN | 10,00"): a unidade é o campo colado na quantidade, este aqui é a descrição
        if (k + 2 < len(cs) and UNIDADES.get(cs[k + 1].upper().replace('.', '').strip())
                and numeros(cs[k + 2:k + 3], xlsx) and not numeros(cs[k + 1:k + 2], xlsx)):
            continue
        nums = melhor_leitura(cs[k + 1:], xlsx)
        if len(nums) < 2:
            continue
        # procura quantidade × preço = total, com a quantidade sendo o primeiro número
        q = nums[0]
        trincas = [(q, nums[j], nums[l]) for j in range(1, len(nums)) for l in range(j + 1, len(nums)) if fecha(q, nums[j], nums[l])]
        antes = cs[:k]
        texto_antes = ' | '.join(antes)
        item = RE_ITEM.match(antes[0]).group(1) if antes and RE_ITEM.match(antes[0]) else None
        if xlsx and not item and antes and re.fullmatch(r'\d{1,3}\.\d{9,}', antes[0].strip()):
            item = repr(round(float(antes[0]), 6))  # item guardado como número: "1.1000000000000001" = 1.1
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
        if not com_letra:  # descrição de uma palavra só e curta ("PAR", "DIA")
            com_letra = [a for a in antes if UNIDADES.get(a.upper().replace('.', '').strip()) and a != item]
        desc = max(com_letra, key=len) if com_letra else ''
        r = {'item': item, 'base': base, 'cod': cod, 'desc': desc[:200], 'un': u, 'qtd': q}
        if not (item or cod) or not (cod or desc):
            continue  # sem item nem código, ou sem texto: não é linha de serviço
        r['_nums'] = nums
        if trincas:
            trincas.sort(key=lambda t: (t[1], t[2]))
            base = 0
            partes = soma_de_partes(trincas)
            if partes:  # material + mão de obra = total: vale o total, e as partes não entram na conta do BDI
                base, (a, b) = partes
                r['puPartes'] = [trincas[a][1], trincas[b][1]]
                resto = nums[1:]
                for x in (trincas[a][1], trincas[b][1], trincas[a][2], trincas[b][2]):
                    if x in resto:
                        resto.remove(x)
                r['_nums'] = [q] + resto
            r.update(pu=trincas[base][1], total=trincas[base][2], conferida=True)
            if len(trincas) > base + 1 and trincas[-1][1] > trincas[base][1] * 1.01:
                r.update(puAlto=trincas[-1][1], totalAlto=trincas[-1][2])
        else:
            r.update(pu=nums[1], total=None, conferida=False)
            # linha negativa (desconto, glosa): quantidade × preço = total negativo. Não é serviço (não entra em
            # etapa nem na conta do BDI), mas o total é descontado da soma e fica anotado (meta['descontos']).
            neg = [nums[l] for j in range(1, len(nums)) for l in range(j + 1, len(nums))
                   if nums[l] < 0 and abs(q * nums[j] - nums[l]) <= max(0.05, 0.01 * abs(nums[l]))]
            if neg:
                r['totalNegativo'] = min(neg)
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
    bdis = [float(x.replace(',', '.')) for x in re.findall(r'BDI[^\n\d%]{0,40}?(\d{1,2}(?:[,.]\d{1,4})?)\s*%', txt, re.I)]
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
    # data-base: "SINAPI 03/2026", "SINAPI - MARÇO/2026", "data base: 02/2025", "mês de referência 02/2025".
    # A palavra solta "base" ou "referência" NÃO vale: "SUB-BASE DE BRITA 10-20" e "processo de referência
    # 07/2019" não são data de tabela.
    quem = r'(SINAPI|data[- ]?base|m[êe]s\s+(?:de\s+)?refer[êe]ncia|refer[êe]ncia\s+(?:de\s+|dos\s+)?pre[çc]os?|base\s+de\s+pre[çc]os?)'
    achados, do_sinapi = [], set()
    def achou(rotulo, mes_, peso=1):
        achados.extend([mes_] * peso)
        if rotulo.upper() == 'SINAPI':
            do_sinapi.add(mes_)
    for rot, a, b in re.findall(quem + r'\D{0,25}?(\d{1,2})\s*[/-]\s*(20\d{2}|\d{2})\b', txt, re.I):
        ano = int(b) + (2000 if len(b) == 2 else 0)
        if 1 <= int(a) <= 12 and 2018 <= ano <= 2027:
            achou(rot, f'{ano}-{int(a):02d}')
    for rot, a, b in re.findall(quem + r'\D{0,25}?\d{1,2}/(\d{1,2})/(20\d{2})\b', txt, re.I):  # data inteira: "data base: 10/12/2025"
        if 1 <= int(a) <= 12 and 2018 <= int(b) <= 2027:
            achou(rot, f'{b}-{int(a):02d}')
    for rot, nome, ano in re.findall(quem + r'\D{0,25}?\b(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-zç]*\.?\s*(?:/|de|-)?\s*(20\d{2})', txt, re.I):
        achou(rot, f'{ano}-{MESES[nome.lower()[:3]]:02d}')
    # cabeçalho padrão da Caixa: "08-25 (DES.)" ou "02-25 (N DES.)" = mês-ano da tabela e desoneração
    caixa = re.findall(r'\b(\d{2})-(\d{2})\s*\((N\.?\s*)?DES', txt)
    for mm, aa, n in caixa:
        if 1 <= int(mm) <= 12:
            achou('SINAPI', f'20{aa}-{mm}', 3)  # pesa mais: é o campo próprio da data-base
    if achados:
        # o mês mais citado; no empate, o que veio escrito junto de "SINAPI"; depois, o que aparece primeiro
        ordem = sorted(set(achados), key=lambda x: (-achados.count(x), x not in do_sinapi, achados.index(x)))
        m['mesBase'] = ordem[0]
        m['mesBaseCandidatos'] = sorted(set(achados))[:6]
        m['mesBaseOrdem'] = ordem[:6]  # do mais provável para o menos (analise.data_base confere contra a publicação)
    t = txt.lower()
    campo = re.search(r'desonerad[oa]s?\s*[:=?-]\s*\(?\s*(n[ãa]o|sim|s|n)\b', t)  # campo "Desonerado: Não"
    if caixa:
        m['desonerado'] = not caixa[0][2]
    elif campo:
        m['desonerado'] = campo.group(1) in ('sim', 's')
    elif re.search(r'n[ãa]o[\s-]*desonerad|sem desonera|\(n\.? ?des', t):
        m['desonerado'] = False
    elif re.search(r'\bdesonerad[oa]\b|com desonera', t):
        m['desonerado'] = True
    return m


def versoes(linhas, descartadas=None):
    """Separa cópias da mesma planilha dentro do arquivo (sintética sem BDI, com BDI, resumo...).
    Quando o mesmo número de item volta a aparecer, começa outra cópia. Linhas sem número de item
    (composição analítica, insumos) ficam de fora se a planilha numera os itens.
    Cópia pequena (menos de 20% da primeira) é descartada; se "descartadas" for uma lista, ela recebe essas cópias."""
    com_item = [l for l in linhas if l.get('item')]
    if len(com_item) < max(20, 0.1 * len(linhas)):
        return [linhas]  # planilha sem numeração de item: fica tudo
    vistos, vers = {}, []
    for l in com_item:
        k = vistos.get(l['item'], 0)
        vistos[l['item']] = k + 1
        while len(vers) <= k:
            vers.append([])
        vers[k].append(l)
    if descartadas is not None:
        descartadas += [v for v in vers if len(v) < 0.2 * len(vers[0])]
        sem_item = [l for l in linhas if not l.get('item')]
        if sem_item:
            descartadas.append(sem_item)
    return [v for v in vers if len(v) >= 0.2 * len(vers[0])]


def consertar_itens_xlsx(linhas):
    """No Excel, o item guardado como número perde o zero do fim: 1.10 chega como 1.1, 1.20 como 1.2.
    Dá para saber pela ordem: "1.1" logo depois de "1.9" (ou "1.2" depois de "1.19") é o 1.10 (1.20).
    Se a linha for igual à primeira "1.1" (mesmo código e descrição), é cópia da planilha e fica como está."""
    primeiro, anterior, n = {}, None, 0
    for l in linhas:
        it = l.get('item')
        if not it:
            continue
        assinatura = (l.get('cod'), l.get('desc'))
        if anterior and '.' in it and it in primeiro and primeiro[it] != assinatura:
            pai, _, fim = it.rpartition('.')
            pai_ant, _, fim_ant = anterior.rpartition('.')
            if pai_ant == pai and fim.isdigit() and fim_ant.isdigit() and len(fim) <= 2:
                for zeros in (1, 2):
                    if len(fim) + zeros <= 3 and int(fim_ant) + 1 == int(fim) * 10 ** zeros:
                        it = l['item'] = f'{pai}.{fim}' + '0' * zeros
                        l['itemConsertado'] = True
                        n += 1
                        break
        primeiro.setdefault(it, assinatura)
        anterior = it
    return n


def tirar_repetidas(linhas):
    """Tira linhas repetidas (a mesma planilha aparece em mais de uma aba ou no resumo).
    Com número de item, linha igual é cópia. Sem número de item, só é cópia quando a repetição é em bloco
    (boa parte das linhas diferentes volta a aparecer); uma linha igual solta, mesmo repetida três vezes,
    é serviço de verdade e fica."""
    chave = lambda l: (l['item'], l['cod'] or l['desc'][:40], l['un'], round(l['qtd'], 4), l.get('pu'), l.get('total'))
    sem_item = [chave(l) for l in linhas if not l['item']]
    # "em bloco" = várias linhas DIFERENTES voltam a aparecer (não uma linha só repetida três vezes)
    voltaram = sum(1 for k in set(sem_item) if sem_item.count(k) > 1)
    em_bloco = voltaram >= max(2, 0.3 * len(set(sem_item)))
    vistas, unicas, tiradas = set(), [], 0
    for l in linhas:
        k = chave(l)
        if k in vistas and (l['item'] or em_bloco):
            tiradas += 1
            continue
        vistas.add(k)
        unicas.append(l)
    return unicas, tiradas


def bloco_diferente(v, primeira):
    """Uma "cópia" cujas linhas não batem com as da primeira (outra quantidade ou outro serviço no mesmo
    número de item) não é cópia: é outro bloco da planilha, que recomeçou a numeração (Bloco A, Bloco B)."""
    ref = {(l['item'], l['un'], round(l['qtd'], 4)) for l in primeira}
    iguais = sum((l['item'], l['un'], round(l['qtd'], 4)) in ref for l in v)
    return iguais < 0.5 * len(v)


def ler(txt, indice=None, alvo=None):
    """alvo = valor estimado da licitação (quando se sabe): escolhe a cópia da planilha que fecha com ele."""
    xlsx = txt.startswith('=== ABA:') or txt.count(' | ') > txt.count('\n') * 0.5
    linhas, sem_unidade = [], []
    for bruta in txt.splitlines():
        if not bruta.strip():
            continue
        r = ler_linha(bruta, xlsx, indice)
        if r and r['qtd'] > 0:
            linhas.append(r)
        elif not r:
            d = unidade_desconhecida(campos(bruta, xlsx), xlsx)
            if d:
                sem_unidade.append(d)
    consertados = consertar_itens_xlsx(linhas) if xlsx else 0
    unicas, repetidas = tirar_repetidas(linhas)
    descartadas = []
    vs = versoes(unicas, descartadas)
    for v in vs + descartadas:
        classificar_bdi(v)
    def total(v, com_bdi=True):
        t = sum(l['total'] for l in v if l['conferida'])
        tem = [l.get('precoTem') for l in v if l.get('precoTem')]
        if com_bdi and tem and statistics.mode(tem) == 'semBdi':
            r = [l['puComBdi'] / l['puSemBdi'] for l in v if l.get('puComBdi')]
            t *= statistics.median(r) if r else 1
        return t
    # blocos que recomeçam a numeração: a soma deles é candidata, ao lado de cada cópia sozinha
    blocos = [v for v in vs[1:] if bloco_diferente(v, vs[0])]
    juntos = [l for v in [vs[0]] + blocos for l in v] if blocos else None
    usou_blocos = False
    if alvo and len(vs) > 1:
        unicas = min(vs, key=lambda v: abs(total(v) / alvo - 1))
        if juntos and abs(total(juntos) / alvo - 1) < abs(total(unicas) / alvo - 1):
            unicas, usou_blocos = juntos, True
    else:
        unicas = vs[0]
    meta = metadados(txt, unicas)
    resumo = lambda v: {'linhas': len(v), 'total': round(sum(l['total'] for l in v if l['conferida']), 2)}
    meta['versoes'] = [resumo(v) for v in vs]
    # nada some sem aviso: o que ficou de fora da soma, e por quê
    fora = {}
    if repetidas:
        fora['linhasRepetidas'] = repetidas
    if descartadas:
        fora['copiasPequenasOuSemItem'] = [resumo(v) for v in descartadas]
    if blocos:
        fora['blocosComNumeracaoRecomecada'] = len(blocos)
        fora['blocosSomados'] = usou_blocos
    if sem_unidade:
        fora['unidadeDesconhecida'] = {'linhas': len(sem_unidade), 'total': round(sum(d['total'] for d in sem_unidade), 2),
                                       'unidades': sorted({d['unidadeDesconhecida'] for d in sem_unidade})[:20]}
    if consertados:
        meta['itensConsertados'] = consertados  # item 1.10 que o Excel guardou como 1.1
    meta['foraDaSoma'] = fora
    meta['totalComBdi'] = round(total(unicas), 2)
    conf = [l for l in unicas if l['conferida']]
    meta.update(linhasLidas=len(unicas), linhasConferidas=len(conf),
                totalConferido=round(sum(l['total'] for l in conf), 2))
    negativas = [l for l in unicas if l.get('totalNegativo') is not None]
    if negativas:
        desconto = round(sum(l['totalNegativo'] for l in negativas), 2)
        meta['descontos'] = {'linhas': len(negativas), 'total': desconto,
                             'explica': 'linhas com total negativo (desconto). Já estão descontadas de totalConferido e de totalComBdi; não contam em linhasConferidas nem nas etapas.'}
        meta['totalConferido'] = round(meta['totalConferido'] + desconto, 2)
        meta['totalComBdi'] = round(meta['totalComBdi'] + desconto, 2)
    if meta.get('totalGeralDeclarado'):
        # segunda conferência, com o total escrito na própria planilha (a primeira é contra o valor do PNCP)
        meta['somaSobreTotalDeclarado'] = round(meta['totalComBdi'] / meta['totalGeralDeclarado'], 4)
    return unicas, meta


if __name__ == '__main__':
    indice = ler_json(sys.argv[2])['composicoes'] if len(sys.argv) > 2 else None
    L, M = ler(ler_texto(sys.argv[1]), indice)
    print(json.dumps(M, ensure_ascii=False))
    for l in L[:25]:
        print(('OK ' if l['conferida'] else '?? ') + f"{l['item'] or '':10} {l['base'] or '':8} {l['cod'] or '':14} {l['un']:3} {l['qtd']:>10} {l.get('pu')} {l.get('precoTem')} {l.get('total')} | {l['desc'][:50]}")
