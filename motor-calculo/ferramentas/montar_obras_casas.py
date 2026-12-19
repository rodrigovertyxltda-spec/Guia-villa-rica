"""Monta dados/obras-reais-casas.json.
Uso: python3 -I montar_obras_casas.py <pasta-de-leitura> <saida.json> [<pasta-da-esteira> <esteira-casa.json>]
<pasta-de-leitura> tem resumo.json (leitura das planilhas dos editais), pncpval/<id>.json (resposta da API de consulta
do PNCP) e arquivos.json (resultado da busca do PNCP, com a data de publicação de cada licitação).
<pasta-da-esteira> tem <id>/arquivos.json (lista de anexos da compra no PNCP) e <esteira-casa.json> diz qual anexo foi lido;
com os dois, cada obra ganha o campo "arquivo" (título e link do anexo lido).
Depois de montar, rode: node ferramentas/conferir-casas.mjs --gravar (grava o bloco "conferencia")."""
import json,os,sys
B=sys.argv[1].rstrip('/')+'/'  # pasta com resumo.json e pncpval/
R=json.load(open(B+'resumo.json'))
def pn(k):
  try: return json.load(open(B+'pncpval/'+k+'.json'))
  except FileNotFoundError: return {}
def link(k):
  cnpj,_,rest=k.split('-'); seq,ano=rest.split('_'); return 'https://pncp.gov.br/app/editais/%s/%s/%d'%(cnpj,ano,int(seq))
def num(s): return float(s.replace(',','.'))
try: BUSCA=json.load(open(B+'arquivos.json'))
except FileNotFoundError: BUSCA={}
def publicado(k,p):
  d=(p.get('dataPublicacaoPncp') or '')[:10]
  if not d: d=((BUSCA.get(k.replace('_','/')) or {}).get('it',{}).get('data_publicacao_pncp') or '')[:10]
  return d or None
EST=sys.argv[3].rstrip('/')+'/' if len(sys.argv)>4 else None
LIDA={o['id']:o for o in json.load(open(sys.argv[4]))['obras']} if len(sys.argv)>4 else {}
def anexo(k):
  """Título e link do anexo do PNCP de onde a esteira leu a planilha (arqN = N-ésimo anexo da compra)."""
  cam=(LIDA.get(k,{}).get('planilha') or {}).get('arquivo')
  if not cam: return None
  topo,_,dentro=cam.partition('.d/')
  try: a=json.load(open(EST+k+'/arquivos.json'))[int(topo.split('.')[0][3:])]
  except (FileNotFoundError,IndexError,ValueError): return None
  return {'titulo':a.get('titulo'),'url':a['url'],'dentro':dentro[:-4] if dentro.endswith('.txt') else (dentro or None)}
LIMPAS={'03347127000170-1-000074_2026':(10,42.71),'04217786000154-1-000017_2026':(20,53.86),'07673114000141-1-000018_2026':(20,53.86),
 '18431155000148-1-000055_2026':(20,53.86),'46476131000140-1-000027_2026':(40,53.86),'46476131000140-1-000699_2025':(20,53.86),
 '87613170000120-1-000058_2026':(20,53.86),'92454826000149-1-000014_2026':(20,53.86),'94577632000166-1-000102_2026':(20,53.86),
 '07673114000141-1-000006_2026':(25,53.86),'13752415000163-1-000004_2026':(25,53.86),'63762041000135-1-000025_2026':(21,53.86)}
EXCL={'03347127000170-1-000074_2026':'outro projeto (casa de 42,71 m², 10 casas): fica fora da margem geral e serve de medida para casa pequena (ver faixaMedida em opcoes.json)',
 '13752415000163-1-000004_2026':'licitação revogada: sem valor estimado no PNCP','63762041000135-1-000025_2026':'licitação anulada: sem valor estimado no PNCP'}
# Obra que já esteve fora e voltou: o motivo antigo fica escrito aqui para ninguém perder a história.
NOTA={'07673114000141-1-000006_2026':'esteve fora da conferência porque a primeira leitura da planilha contava itens em dobro (dava R$ 184 mil por casa). A esteira leu a planilha de novo (dados/esteira-casa.json): as linhas lidas somam %s do valor estimado do PNCP, sem dobra. Por isso voltou para a conferência.'}
# Dúvida que só se tira abrindo o PNCP. Não muda a conta; fica escrita em cada obra (campo aConfirmar).
ACONFIRMAR={k:'Presidente Venceslau tem duas licitações do mesmo programa e com os mesmos preços por casa: 699/2025 (processo 1049/2025, 20 casas, suspensa depois de homologada) e 27/2026 (processo 57/2026, 40 casas). As duas entram na margem da casa. A confirmar no PNCP se a segunda substituiu a primeira; se substituiu, o mesmo orçamento está contado duas vezes e uma delas deve sair, com este motivo.'
  for k in ('46476131000140-1-000027_2026','46476131000140-1-000699_2025')}
BDI={'03347127000170-1-000074_2026':22.23,'04217786000154-1-000017_2026':22.47,'07673114000141-1-000018_2026':25.45,'14946265000191-1-000004_2026':21.60,
 '16418766000120-1-000021_2026':21.50,'18240119000105-1-000232_2026':22.47,'18404889000138-1-000084_2026':22.12,'63762041000135-1-000025_2026':20.50,
 '92454776000108-1-000022_2025':23.70,'92454826000149-1-000014_2026':20.34,'18401059000157-1-000169_2025':24.23}
obras=[]
for k,(u,a) in LIMPAS.items():
  r=R[k]; p=pn(k)
  o={'id':k,'municipio':r['mun'],'uf':r['uf'],'pncp':link(k),'unidades':u,'areaConstruidaM2':a,
     'bdiPct':BDI.get(k),'valorEstimado':p.get('valorTotalEstimado') or None,'valorHomologado':p.get('valorTotalHomologado'),
     'situacao':p.get('situacaoCompraNome'),'publicadoEm':(p.get('dataPublicacaoPncp') or '')[:10],
     **({'arquivo':anexo(k)} if anexo(k) else {}),
     'unidadesComo':'contadas pelos chuveiros e tanques da planilha (1 por casa) e pelo texto do edital'}
  if k in EXCL: o['foraDaConferencia']=EXCL[k]
  if k in ACONFIRMAR: o['aConfirmar']=ACONFIRMAR[k]
  if k in NOTA:
    cob=(LIDA.get(k,{}).get('planilha') or {}).get('cobertura')
    o['nota']=NOTA[k]%(('%d%%'%round(cob*100)) if cob else 'quase tudo')
  obras.append(o)
bdis=[{'id':k,'municipio':R[k]['mun'],'uf':R[k]['uf'],'pncp':link(k),'publicadoEm':publicado(k,pn(k)),'bdiPct':v} for k,v in BDI.items()]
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
   'nota':'Presidente Venceslau 699/2025 está suspensa, mas o valor foi homologado antes.'}}
json.dump(out,open(sys.argv[2],'w'),ensure_ascii=False,indent=1)
print(out['bdi']['mediana'],out['mercado'])
