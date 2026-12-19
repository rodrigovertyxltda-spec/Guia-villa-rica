# Monta dados/casa-referencia.json a partir da planilha real de uma obra (texto já extraído do PDF do PNCP)
# e do índice do SINAPI. Uso: python3 -I montar_casa_referencia.py <sinapi.json> <planilha.txt> <saida.json>
# Regras (todas registradas em cada linha, campo "origem"):
#  sinapi            código da planilha existe no SINAPI 11/2026 com a mesma unidade -> preço oficial do mês
#  sinapi-adaptada   a planilha usa a composição oficial adaptada (sufixo _ADP) -> preço da composição oficial
#  sinapi-substituta código antigo que saiu do SINAPI -> composição atual de mesma função (ver SUBSTITUTAS)
#  planilha          item sem preço oficial -> preço unitário da própria planilha x razão de atualização medida
#  percentual        administração local -> % do custo direto medido na própria planilha
import json,re,sys,statistics as st
import os
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
import leitor_planilha as LP
LP.SINAPI=sys.argv[1]
from leitor_planilha import ler_tudo
SI=json.load(open(sys.argv[1])); CO=SI['composicoes']
txt=open(sys.argv[2],errors='replace').read()
UNID=20; AREA=53.86; UF='MG'
SUBSTITUTAS={'92541':('92539','trama de madeira (ripas, caibros e terças) para telhado de até 2 águas: código de 2019 substituído'),
             '91338':('91341','porta de alumínio de abrir com guarnição, em m²: código antigo substituído'),
             '99804':('99810','limpeza de piso cerâmico com detergente neutro: código antigo substituído'),
             '99807':('99813','limpeza de revestimento cerâmico em parede com detergente neutro: código antigo substituído')}
DESC={'CPU-01':'PRESSURIZADOR ACOPLADO AO CHUVEIRO (composição própria da prefeitura)','10776':'LOCAÇÃO DE CONTÊINER PARA CANTEIRO (insumo SINAPI)'}
# um por casa, qualquer que seja a área. 86934 (bancada da cozinha) e 86925 (tanque): a planilha traz 20 para 20 casas.
PORCASA={'101493','101509','101873','97741','104994','102605','102591','102593','94703','94704','94796','98104','103689','86934','86925'}
# Ficam por m² até o engenheiro decidir (ver docs/RELATORIO-ENGENHEIRO.md): caixa de esgoto enterrada 97902, disjuntores, registros e conexões.
PORBANHEIRO={'86931','86943','100860','95546','89707','104327','89985','99818','CPU-01'}
ET=[('preliminares',r'Locação de Obras|Canteiros|Limpeza|Supressão|Sinalização Vertical|Transporte, Carga|Proteção Coletiva'),
('fundacao',r'Fundações|Escavação de Valas|Aterro e Reaterro|Escoramento|Estacas|Drenos|Aterros, Bases'),
('estrutura',r'Armação para|Fôrmas|Concretagem|Produção de Concreto|Vergas|Lajes Pré|Estruturas Pré'),
('alvenaria',r'Alvenaria|Alvenarias|Rasgos'),('cobertura',r'Cobertura'),('impermeabilizacao',r'Impermeabiliza'),
('eletrica',r'Elétric|Iluminação|Descargas Atmosf|Postes'),
('hidraulica',r'Água Fria|Válvulas|Caixas de Água|Reservação|Esgoto|Caixas Enterradas|Fossas|Poços de Visita|Sistemas de Medição'),
('loucas',r'Louças'),('revestimento',r'Chapisco|Massa Única|Revestimentos Cerâmicos'),
('piso',r'Contrapiso|^Pisos|Lastro|Radier'),('esquadrias',r'Esquadrias|Peitoris'),('forro',r'Forros'),('pintura',r'Pintura'),
('externos',r'Passeios|Guias|Acessibilidade')]
def unidade(u):
    # mesma escrita do dados/sinapi-2026-11.json (montar_sinapi_subset.py): m², m³, un, kg, m, mes
    return u.lower().replace('m2','m²').replace('m3','m³')
def etapa(cod,desc):
    if cod in CO:
        g=CO[cod]['grupo']; d=CO[cod]['desc']
        if d.startswith('LAJE '): return 'estrutura'   # laje pré-moldada "PARA PISO" é estrutura, não acabamento de piso
        if 'RASGO' in d and 'PARA ELETRODUTOS' in d: return 'eletrica'
        if re.search(r'PARA PISO|RODAPÉ|SOLEIRA',d) : return 'piso'
        if 'LASTRO DE CONCRETO MAGRO, APLICADO EM BLOCOS' in d: return 'fundacao'
        if 'HIDRÔMETRO' in d or 'CAVALETE' in d: return 'hidraulica'
        if 'IMUNIZANTE PARA MADEIRA' in d: return 'cobertura'  # tratamento da madeira do telhado
        for e,p in ET:
            if re.search(p,g): return e
    if re.search(r'PRESSURIZADOR',desc): return 'loucas'
    if re.search(r'CONTAINER|CONTÊINER',desc): return 'preliminares'
    return 'outros'
L=ler_tudo(txt)
# razão de atualização: preço oficial 11/2026 no estado / preço unitário da planilha, nas linhas com código atual
raz=[CO[x['cod']]['custo'][UF]/x['pu'] for x in L if x['cod'] and x['pu']>0 and (CO[x['cod']]['custo'].get(UF) or 0)>0 and not x['adaptada']]
RAZAO=round(st.median(raz),4)
linhas=[]; adm=None; direto=0
for x in L:
    co=x['codOriginal']; v=x['qtd']*x['pu']
    if co=='CPU-02': adm=v; continue
    if co=='10777': continue   # aluguel de contêiner do canteiro: unidade lida errada na planilha; fica fora
    direto+=v
    cod=x['cod']; origem='sinapi-adaptada' if x['adaptada'] else 'sinapi'; nota=None
    if not cod and co in SUBSTITUTAS: cod,nota=SUBSTITUTAS[co]; origem='sinapi-substituta'
    precoPlanilha=None
    if cod and not any((CO[cod]['custo'].get(u) or 0)>0 for u in CO[cod]['custo']):
        origem='planilha'; nota='composição oficial sem preço em nenhum estado em 11/2026'
    if not cod: origem='planilha'
    if origem=='planilha': precoPlanilha=round(x['pu']*RAZAO*100)
    regra='banheiro' if (cod or co) in PORBANHEIRO or co in PORBANHEIRO else ('casa' if (cod or co) in PORCASA else 'm2')
    q=x['qtd']/UNID
    linhas.append({'cod':cod or co,'origem':origem,'etapa':etapa(cod or '',x['desc']),'regra':regra,
        'qtd': round(q/AREA,6) if regra=='m2' else round(q,4),'un':unidade(CO[cod]['un'] if cod in CO else x['un']),
        'desc':(CO[cod]['desc'] if cod in CO else DESC.get(co,x['desc']))[:140],**({'precoCentavosMG':precoPlanilha} if precoPlanilha else {}),**({'nota':nota} if nota else {})})
out={'fonte':{'obra':'Provisão habitacional, Monte Alegre de Minas (MG): 20 casas do projeto federal de 53,86 m² (47,46 m² úteis)',
  'pncp':'https://pncp.gov.br/app/editais/18431155000148/2026/55','orgaoCnpj':'18431155000148','ano':2026,'sequencial':55,
  'unidades':UNID,'areaConstruidaM2':AREA,'uf':UF,'arquivo':'Planilha orçamentária anexa ao edital (PDF), lida em 2026-12-19',
  'porQue':'das 10 obras do mesmo projeto com planilha legível, é a de custo por m² mais perto da mediana e a de menor distância somada etapa a etapa'},
 'razaoAtualizacao':{'valor':RAZAO,'explica':'mediana de (custo SINAPI 11/2026 em MG / preço unitário da planilha) nas linhas de código atual; usada só nos itens sem preço oficial'},
 'administracaoLocal':{'percentual':round(adm/direto*100,2),'explica':'administração local da obra / custo direto, na própria planilha'},
 'regras':{'m2':'quantidade por m² de área construída','casa':'quantidade por casa','banheiro':'quantidade por banheiro'},
 'linhas':linhas}
json.dump(out,open(sys.argv[3],'w'),ensure_ascii=False,indent=1)
print('linhas',len(linhas),'razao',RAZAO,'adm %',out['administracaoLocal']['percentual'],{o:sum(1 for l in linhas if l['origem']==o) for o in set(l['origem'] for l in linhas)})
