# Índice SINAPI completo: lê a planilha oficial da Caixa (SINAPI_Referência_AAAA_MM.xlsx) e grava o sinapi.json
# que a esteira e as ferramentas usam (todas as composições e todos os insumos, com o preço de cada estado).
#
#   python3 -I ingestao/sinapi_indice.py <SINAPI_Referência_AAAA_MM.xlsx> <saida/sinapi.json>
#   python3 -I ingestao/sinapi_indice.py <SINAPI_Referência_AAAA_MM.xlsx> --conferir <sinapi.json já existente>
#
# De onde vem cada coisa (abas da planilha, sem desoneração):
#   ISD        -> insumos: classe, código, descrição, unidade, origem do preço e preço por estado
#   CSD        -> composições: grupo, código, descrição, unidade, custo por estado e a parte (%AS) de cada estado
#   Analítico  -> itens de cada composição (tipo, código, descrição, unidade, coeficiente, situação)
# Nada aqui é digitado: todo número sai da planilha. Preço em branco na planilha fica null.
# A planilha é só dado (zip + xml lidos direto, sem biblioteca externa); nada dela é executado.
import json, os, re, sys, zipfile
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arquivos import ler_json, gravar_json

M = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
LIMITE_ABERTO = 2_000_000_000  # a planilha de 11/2026 aberta tem cerca de 110 MB; acima disto não é a planilha da Caixa
UFS = ['AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
       'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO']


class PlanilhaInvalida(Exception):
    """A planilha não tem o formato esperado. A mensagem diz o que faltou."""


def _col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def abrir(caminho):
    if not os.path.isfile(caminho):
        raise PlanilhaInvalida(f'Não achei a planilha "{caminho}".')
    try:
        z = zipfile.ZipFile(caminho)
    except zipfile.BadZipFile:
        raise PlanilhaInvalida(f'"{caminho}" não é uma planilha .xlsx.') from None
    if sum(i.file_size for i in z.infolist()) > LIMITE_ABERTO:
        raise PlanilhaInvalida('Planilha grande demais para ser a do SINAPI.')
    return z


def textos(z):
    if 'xl/sharedStrings.xml' not in z.namelist():
        return []
    return [''.join(t.text or '' for t in si.iter(M + 't')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(M + 'si')]


def abas(z):
    """nome da aba -> caminho dentro do zip"""
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    alvo = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    out = {}
    for s in wb.find(M + 'sheets'):
        t = alvo[s.get(R + 'id')].lstrip('/')
        out[s.get('name')] = t if t.startswith('xl/') else 'xl/' + t
    return out


def linhas(z, caminho, comp):
    """Cada linha da aba como {coluna: valor}. Célula com fórmula vira ('f', texto da fórmula)."""
    with z.open(caminho) as f:
        for _, el in ET.iterparse(f):
            if el.tag != M + 'row':
                continue
            linha = {}
            for c in el.findall(M + 'c'):
                v, fo = c.find(M + 'v'), c.find(M + 'f')
                if fo is not None and fo.text:
                    linha[_col(c.get('r'))] = ('f', fo.text)
                elif v is not None and v.text is not None:
                    if c.get('t') == 's':
                        linha[_col(c.get('r'))] = comp[int(v.text)]
                    elif c.get('t') in ('str', 'inlineStr'):
                        linha[_col(c.get('r'))] = v.text
                    else:
                        linha[_col(c.get('r'))] = float(v.text)
                elif c.get('t') == 'inlineStr':
                    linha[_col(c.get('r'))] = ''.join(t.text or '' for t in c.iter(M + 't'))
            el.clear()
            yield linha


def codigo(v):
    """Código de composição ou insumo como texto. Na aba CSD o código é uma fórmula de link:
    HYPERLINK(... MATCH(104658, ...), 104658) -> '104658'."""
    if isinstance(v, tuple):
        m = re.search(r'MATCH\((\d+),', v[1]) or re.search(r',\s*(\d+)\)\s*$', v[1])
        return m.group(1) if m else None
    if isinstance(v, float):
        return str(int(v)) if v == int(v) else None
    if isinstance(v, str) and v.strip().isdigit():
        return v.strip()
    return None


def colunas_das_ufs(linha):
    """Na linha de cabeçalho que traz as siglas dos estados: {uf: coluna}. None se não for essa linha."""
    achadas = {v: k for k, v in linha.items() if isinstance(v, str) and v in UFS}
    return achadas if len(achadas) == len(UFS) else None


def num(v, casas):
    return round(v, casas) if isinstance(v, float) else None


def ler_insumos(z, caminho, comp):
    ufs, out = None, {}
    for l in linhas(z, caminho, comp):
        if ufs is None:
            ufs = colunas_das_ufs(l)
            continue
        cod = codigo(l.get(1))
        if not cod or not isinstance(l.get(2), str):
            continue
        out[cod] = {'classe': l.get(0), 'desc': l[2], 'un': l.get(3), 'origem': l.get(4),
                    'preco': {uf: num(l.get(k), 2) for uf, k in sorted(ufs.items())}}
    if ufs is None:
        raise PlanilhaInvalida('Na aba de insumos (ISD) não achei a linha com as siglas dos 27 estados.')
    return out


def ler_composicoes(z, caminho, comp):
    ufs, out = None, {}
    for l in linhas(z, caminho, comp):
        if ufs is None:
            ufs = colunas_das_ufs(l)
            continue
        cod = codigo(l.get(1))
        if not cod or not isinstance(l.get(2), str):
            continue
        out[cod] = {'grupo': l.get(0), 'desc': l[2], 'un': l.get(3),
                    'custo': {uf: num(l.get(k), 2) for uf, k in sorted(ufs.items())},
                    'pctSP': {uf: num(l.get(k + 1), 4) for uf, k in sorted(ufs.items())}}  # a coluna ao lado do custo é o %AS
    if ufs is None:
        raise PlanilhaInvalida('Na aba de composições (CSD) não achei a linha com as siglas dos 27 estados.')
    return out


def ler_analitico(z, caminho, comp, composicoes):
    """Põe em cada composição a situação dela e a lista de itens."""
    cabecalho = False
    for l in linhas(z, caminho, comp):
        if not cabecalho:
            cabecalho = any(isinstance(v, str) and 'Coeficiente' in v for v in l.values())
            continue
        cod = codigo(l.get(1))
        c = composicoes.get(cod)
        if not c:
            continue
        if l.get(2) is None and l.get(3) is None:  # a linha da própria composição
            c['sit'] = l.get(7)
            c.setdefault('itens', [])
        else:
            c.setdefault('itens', []).append({'tipo': l.get(2), 'cod': codigo(l.get(3)), 'desc': l.get(4), 'un': l.get(5),
                                              'coef': l.get(6), 'sit': l.get(7)})
    if not cabecalho:
        raise PlanilhaInvalida('Na aba "Analítico" não achei o cabeçalho com a coluna "Coeficiente".')


def mes_da_planilha(z, caminho, comp):
    """'MM/AAAA' escrito no alto da aba -> 'AAAA-MM'."""
    for k, l in enumerate(linhas(z, caminho, comp)):
        for v in l.values():
            m = re.fullmatch(r'\s*(\d{2})/(20\d{2})\s*', v) if isinstance(v, str) else None
            if m and 1 <= int(m.group(1)) <= 12:
                return f'{m.group(2)}-{m.group(1)}'
        if k > 12:
            break
    return None


def montar(caminho):
    z = abrir(caminho)
    comp, ab = textos(z), abas(z)
    for nome in ('ISD', 'CSD', 'Analítico'):
        if nome not in ab:
            raise PlanilhaInvalida(f'A planilha não tem a aba "{nome}". Use o arquivo SINAPI_Referência_AAAA_MM.xlsx da Caixa.')
    mes = mes_da_planilha(z, ab['CSD'], comp)
    if not mes:
        m = re.search(r'(20\d{2})_(\d{2})', os.path.basename(caminho))
        mes = f'{m.group(1)}-{m.group(2)}' if m else None
    if not mes:
        raise PlanilhaInvalida('Não achei o mês de referência (nem dentro da planilha, nem no nome do arquivo).')
    insumos = ler_insumos(z, ab['ISD'], comp)
    composicoes = ler_composicoes(z, ab['CSD'], comp)
    ler_analitico(z, ab['Analítico'], comp, composicoes)
    if not insumos or not composicoes:
        raise PlanilhaInvalida('Não li nenhum insumo ou nenhuma composição: a planilha não está no formato esperado.')
    return {'mes': mes, 'ufs': UFS, 'insumos': insumos, 'composicoes': composicoes}


def diferencas(novo, velho, limite=20):
    """Lista (curta) do que difere entre dois índices."""
    difs = []
    def cmp(a, b, onde):
        if len(difs) >= limite:
            return
        if isinstance(a, dict) and isinstance(b, dict):
            for k in sorted(set(a) | set(b)):
                if k not in a or k not in b:
                    difs.append(f'{onde}.{k}: só existe em um dos dois')
                else:
                    cmp(a[k], b[k], f'{onde}.{k}')
        elif isinstance(a, list) and isinstance(b, list) and len(a) == len(b):
            for i, (x, y) in enumerate(zip(a, b)):
                cmp(x, y, f'{onde}[{i}]')
        elif a != b:
            difs.append(f'{onde}: {a!r} na planilha, {b!r} no índice')
    cmp(novo, velho, '')
    return difs


if __name__ == '__main__':
    if len(sys.argv) not in (3, 4) or (len(sys.argv) == 4 and sys.argv[2] != '--conferir'):
        sys.exit('Uso: python3 -I ingestao/sinapi_indice.py <SINAPI_Referência_AAAA_MM.xlsx> <saida.json>\n'
                 '  ou: python3 -I ingestao/sinapi_indice.py <SINAPI_Referência_AAAA_MM.xlsx> --conferir <sinapi.json>')
    try:
        idx = montar(sys.argv[1])
    except PlanilhaInvalida as e:
        sys.exit(str(e))
    print('mês', idx['mes'], '| composições', len(idx['composicoes']), '| insumos', len(idx['insumos']))
    if len(sys.argv) == 4:
        difs = diferencas(idx, ler_json(sys.argv[3]))
        if difs:
            sys.exit('O índice NÃO bate com a planilha:\n  ' + '\n  '.join(difs))
        print('confere: o índice é igual ao que sai da planilha')
    else:
        gravar_json(sys.argv[2], idx)
        print('gravado em', sys.argv[2])
