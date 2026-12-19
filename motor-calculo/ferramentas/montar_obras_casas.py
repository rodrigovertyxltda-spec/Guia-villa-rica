"""Monta dados/obras-reais-casas.json. Uso: python3 -I montar_obras_casas.py <pasta-de-leitura> <saida.json>
<pasta-de-leitura> tem resumo.json (leitura das planilhas dos editais) e pncpval/<id>.json (resposta da API de consulta do PNCP)."""
import json,sys
B=sys.argv[1].rstrip('/')+'/'  # pasta com resumo.json e pncpval/
R=json.load(open(B+'resumo.json'))
def pn(k):
  try: return json.load(open(B+'pncpval/'+k+'.json'))
  except FileNotFoundError: return {}
def link(k):
  cnpj,_,rest=k.split('-'); seq,ano=rest.split('_'); return 'https://pncp.gov.br/app/editais/%s/%s/%d'%(cnpj,ano,int(seq))
def num(s): return float(s.replace(',','.'))
LIMPAS={'03347127000170-1-000074_2026':(10,42.71),'04217786000154-1-000017_2026':(20,53.86),'07673114000141-1-000018_2026':(20,53.86),
 '18431155000148-1-000055_2026':(20,53.86),'46476131000140-1-000027_2026':(40,53.86),'46476131000140-1-000699_2025':(20,53.86),
 '87613170000120-1-000058_2026':(20,53.86),'92454826000149-1-000014_2026':(20,53.86),'94577632000166-1-000102_2026':(20,53.86),
 '07673114000141-1-000006_2026':(25,53.86),'13752415000163-1-000004_2026':(25,53.86),'63762041000135-1-000025_2026':(21,53.86)}
EXCL={'03347127000170-1-000074_2026':'outro projeto (casa de 42,71 m², 10 casas): fica fora da margem geral e serve de medida para casa pequena (ver faixaMedida em opcoes.json)',
 '07673114000141-1-000006_2026':'a leitura da planilha conta itens em dobro (R$ 184 mil por casa); fica só na razão de mercado, que vem do PNCP',
 '13752415000163-1-000004_2026':'licitação revogada: sem valor estimado no PNCP','63762041000135-1-000025_2026':'licitação anulada: sem valor estimado no PNCP'}
BDI={'03347127000170-1-000074_2026':22.23,'04217786000154-1-000017_2026':22.47,'07673114000141-1-000018_2026':25.45,'14946265000191-1-000004_2026':21.60,
 '16418766000120-1-000021_2026':21.50,'18240119000105-1-000232_2026':22.47,'18404889000138-1-000084_2026':22.12,'63762041000135-1-000025_2026':20.50,
 '92454776000108-1-000022_2025':23.70,'92454826000149-1-000014_2026':20.34,'18401059000157-1-000169_2025':24.23}
obras=[]
for k,(u,a) in LIMPAS.items():
  r=R[k]; p=pn(k)
  o={'id':k,'municipio':r['mun'],'uf':r['uf'],'pncp':link(k),'unidades':u,'areaConstruidaM2':a,
     'bdiPct':BDI.get(k),'valorEstimado':p.get('valorTotalEstimado') or None,'valorHomologado':p.get('valorTotalHomologado'),
     'situacao':p.get('situacaoCompraNome'),'publicadoEm':(p.get('dataPublicacaoPncp') or '')[:10],
     'unidadesComo':'contadas pelos chuveiros e tanques da planilha (1 por casa) e pelo texto do edital'}
  if k in EXCL: o['foraDaConferencia']=EXCL[k]
  obras.append(o)
bdis=[{'id':k,'municipio':R[k]['mun'],'uf':R[k]['uf'],'pncp':link(k),'bdiPct':v} for k,v in BDI.items()]
vals=sorted(v['bdiPct'] for v in bdis)
merc=[]
for o in obras:
  if o['valorEstimado'] and o['valorHomologado']:
    merc.append({'id':o['id'],'municipio':o['municipio'],'uf':o['uf'],'razao':round(o['valorHomologado']/o['valorEstimado'],3),'situacao':o['situacao']})
rz=sorted(m['razao'] for m in merc)
med=lambda l:(l[len(l)//2] if len(l)%2 else (l[len(l)//2-1]+l[len(l)//2])/2)
out={'versao':'2026-12-19','explica':'Licitações reais de casas populares (projeto federal de 53,86 m², 1 banheiro) publicadas no Portal Nacional de Contratações Públicas (PNCP). Valores lidos pela API pública de consulta do PNCP em 2026-12-19; quantidades lidas das planilhas anexas aos editais.',
 'api':'https://pncp.gov.br/api/consulta/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}',
 'obras':obras,
 'bdi':{'explica':'BDI (lucro, impostos e despesas indiretas da construtora) lido no quadro de BDI de cada planilha','obras':bdis,'mediana':med(vals),'min':vals[0],'max':vals[-1],'n':len(vals)},
 'mercado':{'explica':'valor homologado (preço fechado com a construtora vencedora) / valor estimado pela prefeitura','obras':merc,'mediana':round(med(rz),3),'min':rz[0],'max':rz[-1],'n':len(rz),
   'nota':'Presidente Venceslau 699/2025 está suspensa, mas o valor foi homologado antes; Varjota 006 entra aqui porque os dois valores vêm do PNCP, não da planilha.'}}
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
print(out['bdi']['mediana'],out['mercado'])
