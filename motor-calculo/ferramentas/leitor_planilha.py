# Lê linhas de planilha orçamentária (texto) e devolve as que têm código SINAPI com a MESMA unidade da composição oficial.
import re,sys,json
# Leitor de planilha orçamentária em texto (pdftotext -layout ou csv). SINAPI = caminho do índice JSON do SINAPI.
SINAPI=None
_C=None
def comps():
    global _C
    if _C is None:
        d=json.load(open(SINAPI))
        _C=dict(d['composicoes'])
        for k,v in d['insumos'].items():
            if k not in _C: _C[k]={'grupo':'INSUMO','desc':v['desc'],'un':v['un'],'insumo':True}
    return _C
def nu(u):
    u=u.upper().replace('²','2').replace('³','3').replace('Ê','E').replace('.','')
    return {'UND':'UN','UNID':'UN','U':'UN','PC':'UN','PÇ':'UN','ML':'M','MES':'MES','KG':'KG'}.get(u,u)
# ordem: 1.234,56 | 12,5 | 1.234 ou 1.234.567 (ponto de milhar sem vírgula) | 12.5 | 12
NUM=r'(\d{1,3}(?:\.\d{3})+,\d{1,4}|\d+,\d{1,4}|\d{1,3}(?:\.\d{3})+(?![\d.,])|\d+\.\d{1,4}|\d+)'
UNRE=r'(M2|M²|m2|m²|M3|M³|m3|m³|M|m|ML|ml|KG|Kg|kg|UN|Un|un|UND|Und|und|UNID|unid|H|h|L|l|T|t|MES|MÊS|mês|Mês|CHP|CHI)'
PAD=re.compile(r'(?<![\d,.])'+UNRE+r'\s+'+NUM+r'(?![\d])')
COD=re.compile(r'(?<![\d.,/])(\d{4,6})(?![\d.,/])')
def n(s):
    # mesma regra da esteira (ingestao/planilha.py, numero() para texto de PDF):
    # vírgula é decimal; sem vírgula, grupos de 3 dígitos separados por ponto são milhar (1.234 = 1234)
    if ',' in s: return float(s.replace('.','').replace(',','.'))
    if re.fullmatch(r'\d{1,3}(?:\.\d{3})+',s): return float(s.replace('.',''))
    return float(s)
def ler(txt):
    C=comps(); out=[]
    for l in txt.splitlines():
        cods=[c for c in COD.findall(l) if c in C and not C[c]['grupo'].startswith('Livro SINAPI')]
        if not cods: continue
        cod=None
        m=re.search(r'SINAPI\S*\s+(\d{4,6})\b',l)
        if m and m.group(1) in C: cod=m.group(1)
        cands=[cod] if cod else cods
        for c in cands:
            pos=l.find(c)+len(c)
            for mu in PAD.finditer(l,pos):
                if nu(mu.group(1))==nu(C[c]['un'] or ''):
                    q=n(mu.group(2))
                    pr=[n(x) for x in re.findall(r'(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)',l[mu.end():])]
                    out.append({'insumo':bool(C[c].get('insumo')),'cod':c,'un':nu(C[c]['un']),'qtd':q,'precos':pr[:4],'desc':C[c]['desc'][:100]})
                    break
            else: continue
            break
    return out
if __name__=='__main__':
    L=ler(open(sys.argv[1],errors='replace').read()); print(len(L))
    for x in L[:int(sys.argv[2]) if len(sys.argv)>2 else 30]: print(x['cod'],x['un'],x['qtd'],x['precos'][:2],x['desc'][:60])

# --- leitor completo: também linhas cujo código não está no SINAPI atual (ADP, código antigo, próprio, outra base)
FONTE=re.compile(r'(SINAPI|SICRO|ORSE|SEINFRA|GOINFRA|AGETOP|SUDECAP|SETOP|SIURB|EMOP|CDHU|SBC|IOPES|DER\S*|PR[ÓO]PRIA|COMPOSI[ÇC][ÃA]O\S*|CPU|COTA[ÇC][ÃA]O|MERCADO)\b\S*\s+([A-Z0-9][A-Z0-9_./-]{1,20})\s',re.I)
def ler_tudo(txt):
    C=comps(); out=[]; Ls=txt.splitlines()
    for i,l in enumerate(Ls):
        m=FONTE.search(l)
        if not m: continue
        base=m.group(1).upper(); cod=m.group(2)
        mu=PAD.search(l,m.end())
        if not mu: continue
        pr=[n(x) for x in re.findall(r'(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)',l[mu.end():])]
        if not pr: continue
        q=n(mu.group(2)); un=nu(mu.group(1))
        b=re.match(r'(\d{4,6})(?:_ADP\S*|-ADP\S*)?$',cod)
        c=b.group(1) if b else None
        atual = c if (c and base.startswith('SINAPI') or (c and '_ADP' in cod)) and c in C and not C[c].get('insumo') and nu(C[c]['un'] or '')==un and not C[c]['grupo'].startswith('Livro') else None
        desc=' '.join(x.strip() for x in Ls[max(0,i-2):i+2])
        desc=re.sub(r'\s+',' ',desc)
        out.append({'base':base,'codOriginal':cod,'cod':atual,'adaptada':bool(atual and cod!=atual),'un':un,'qtd':q,'pu':pr[0],'desc':(C[atual]['desc'] if atual else desc)[:160]})
    return out
