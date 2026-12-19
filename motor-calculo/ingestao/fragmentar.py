# Fragmentação: cada linha lida da planilha ganha uma ETAPA da obra e uma quantidade POR MEDIDA
# (por m² de casa, por metro de muro, por fossa...). É isso que permite comparar obras de tamanhos
# diferentes e montar as regras do motor com número medido.
#
# Etapa: primeiro pelo grupo oficial da composição SINAPI (quando o código existe no índice);
# senão, por palavras da descrição. A origem fica gravada na linha ("etapaPor").
import json
import os
import re

# códigos que saíram do SINAPI e a composição atual de mesma função (para achar a etapa e o preço de hoje)
SUBSTITUTAS = {'92541': '92539', '91338': '91341', '99804': '99810', '99807': '99813'}

ETAPAS = ['preliminares', 'administracao', 'fundacao', 'estrutura', 'alvenaria', 'cobertura', 'impermeabilizacao',
          'eletrica', 'hidraulica', 'loucas', 'revestimento', 'piso', 'esquadrias', 'forro', 'pintura', 'externos',
          'limpeza', 'outros']

# grupo SINAPI -> etapa (mesma tabela usada para montar a casa de referência)
POR_GRUPO = [
    ('preliminares', r'Locação de Obras|Canteiros|Supressão|Sinalização Vertical|Transporte, Carga|Proteção Coletiva|Demoli'),
    ('limpeza', r'Limpeza'),
    ('fundacao', r'Fundações|Escavação de Valas|Aterro e Reaterro|Escoramento|Estacas|Drenos|Aterros, Bases|Movimento de Terra'),
    ('estrutura', r'Armação para|Fôrmas|Concretagem|Produção de Concreto|Vergas|Lajes Pré|Estruturas Pré|Estruturas Metálicas|Estruturas de Concreto'),
    ('alvenaria', r'Alvenaria|Rasgos|Divisórias'),
    ('cobertura', r'Cobertura|Telhamento|Calhas|Rufos'),
    ('impermeabilizacao', r'Impermeabiliza'),
    ('eletrica', r'Elétric|Iluminação|Descargas Atmosf|Postes|Cabeamento'),
    ('hidraulica', r'Água Fria|Água Quente|Válvulas|Caixas de Água|Reservação|Esgoto|Caixas Enterradas|Fossas|Poços de Visita|Sistemas de Medição|Drenagem Pluvial|Incêndio'),
    ('loucas', r'Louças|Metais'),
    ('revestimento', r'Chapisco|Massa Única|Revestimentos Cerâmicos|Emboço|Reboco|Revestimento'),
    ('piso', r'Contrapiso|^Pisos|Lastro|Radier'),
    ('esquadrias', r'Esquadrias|Peitoris|Vidros|Ferragens'),
    ('forro', r'Forros'),
    ('pintura', r'Pintura|Textura'),
    ('externos', r'Passeios|Guias|Acessibilidade|Pavimenta|Paisagismo|Cercamentos|Muros|Gradis'),
]

# palavras na descrição -> etapa (para composição própria, ORSE, código antigo etc.). A ordem importa:
# segue o grupo oficial do SINAPI (armação e concretagem de sapata = estrutura; escavação e lastro = fundação).
# Palavra curta leva limite de palavra (\b): "CARGA" não pode pegar "VÁLVULA DE DESCARGA", "TÊ" não pode
# pegar "CORTE", "PORTA" não pode pegar "COMPORTA", "CABO" não pode pegar "CABO DE AÇO" de estrutura.
POR_PALAVRA = [
    ('eletrica', r'DESCARGAS? ATMOSF'),
    ('loucas', r'(V[ÁA]LVULA|CAIXA|BACIA COM CAIXA) DE DESCARGA|DESCARGA.{0,20}(VASO|BACIA|SANIT)|\bPORTA-(PAPEL|TOALHA|SABONETE)'),
    ('preliminares', r'\bCARGA\b|\bDESCARGA\b|TRANSPORTE|\bFRETE\b|MOBILIZA'),
    ('administracao', r'ADMINISTRA[ÇC][ÃA]O LOCAL|ENGENHEIRO|MESTRE DE OBRAS|ENCARREGADO'),
    ('preliminares', r'PLACA DE OBRA|CANTEIRO|BARRAC[ÃA]O|TAPUME|LOCA[ÇC][ÃA]O (DE|CONVENCIONAL)|MOBILIZA|DEMOLI|RETIRADA|REMO[ÇC][ÃA]O|CONT[ÊE]INER|ENTRADA PROVIS'),
    ('limpeza', r'LIMPEZA'),
    ('fundacao', r'LASTRO.*(SAPATA|BLOCO|BALDRAME)|ESCAVA|REATERRO|ATERRO|FUNDO DE VALA|ESTACA|BROCA'),
    ('externos', r'CAL[ÇC]ADA|PASSEIO|MEIO-?FIO|MEIO FIO|SARJETA|INTERTRAVADO|PISO T[ÁA]TIL|MURO|ALAMBRADO'),
    ('piso', r'CONTRAPISO|PISO (DE|EM) CONCRETO|LASTRO DE CONCRETO|RODAP[ÉE]'),
    ('cobertura', r'TABEIRA|BEIRAL|TELHA|TELHADO|CUMEEIRA|RUFO|CALHA|TESOURA|TRAMA|RIPA|CAIBRO|TER[ÇC]A|COBERTURA'),
    ('estrutura', r'ESCORAMENTO|ARMA[ÇC][ÃA]O|F[ÔO]RMA|CONCRETAGEM|CONCRETO|PILAR|VIGA|LAJE|VERGA|CINTA|SAPATA|BALDRAME|RADIER|A[ÇC]O CA'),
    ('alvenaria', r'ALVENARIA|BLOCO CER|BLOCO DE CONCRETO|TIJOLO|ENCUNHAMENTO|COBOG'),
    ('impermeabilizacao', r'IMPERMEABILIZ|MANTA ASF|EMULS[ÃA]O ASF'),
    ('estrutura', r'\bCABO DE A[ÇC]O\b'),
    ('eletrica', r'EL[ÉE]TRIC|TOMADA|INTERRUPTOR|DISJUNTOR|QUADRO DE DISTRIB|\bCABOS?\b|\bFIOS?\b|ELETRODUTO|LUMIN|L[ÂA]MPADA|PADR[ÃA]O DE ENTRADA|SPDA|ATERRAMENTO|\bDPS\b|\bDISPOSITIVO DR\b|CORDOALHA|HASTE DE ATERR'),
    ('hidraulica', r'REGISTRO DE (GAVETA|ESFERA)|\bCOMPORTAS?\b'),
    ('loucas', r'VASO SANIT|BACIA|LAVAT[ÓO]RIO|CHUVEIRO|TORNEIRA|\bPIA\b|CUBA|TANQUE|REGISTRO|ASSENTO|PAPELEIRA|SABONETEIRA|BARRA DE APOIO|METAIS'),
    ('hidraulica', r'ADAPTADOR|\bCAP\b|TUBO|CONEX|JOELHO|LUVA|\bT[ÊE]S?\b|ESGOTO|CAIXA D|CAIXA SIFONADA|RALO|HIDR[ÔO]METRO|FOSSA|FILTRO ANA|SUMIDOURO|INSPE[ÇC][ÃA]O|GORDURA|RESERVAT|ADUTORA|BOMBA'),
    ('revestimento', r'CHAPISCO|EMBO[ÇC]O|REBOCO|MASSA [ÚU]NICA|AZULEJO|REVESTIMENTO CER|PASTILHA'),
    ('piso', r'CONTRAPISO|PISO|PORCELANATO|RODAP[ÉE]|SOLEIRA|LASTRO|REGULARIZA'),
    ('esquadrias', r'\bPORTAS?\b(?!-)|JANELA|BASCULANTE|VIDRO|FECHADURA|DOBRADI[ÇC]A|PEITORIL|GRADE|PORT[ÃA]O|ESQUADRIA'),
    ('forro', r'FORRO'),
    ('pintura', r'PINTURA|TINTA|L[ÁA]TEX|ACR[ÍI]LIC|ESMALTE|SELADOR|MASSA CORRIDA|TEXTURA|VERNIZ|EMASSAMENTO'),
    ('externos', r'CAL[ÇC]ADA|PASSEIO|MEIO-FIO|MEIO FIO|GUIA|SARJETA|INTERTRAVADO|GRAMA|PAISAG|MURO|ALAMBRADO|CERCA|PISO T[ÁA]TIL'),
]


def etapa(linha, indice=None):
    cod = linha.get('sinapi')
    if not cod and linha.get('cod'):
        m = re.match(r'\d{4,6}', linha['cod'])
        cod = SUBSTITUTAS.get(m.group(), m.group()) if m else None
        if indice and cod in indice:
            linha['sinapi'] = cod
    if indice and cod and cod in indice:
        c = indice[cod]
        d = c.get('desc', '').upper()
        if re.search(r'PARA PISO|RODAPÉ|SOLEIRA', d):
            return 'piso', 'sinapi-descricao'
        if 'IMUNIZANTE PARA MADEIRA' in d:
            return 'cobertura', 'sinapi-descricao'
        if 'HIDRÔMETRO' in d or 'CAVALETE' in d:
            return 'hidraulica', 'sinapi-descricao'
        for e, p in POR_GRUPO:
            if re.search(p, c.get('grupo', '')):
                return e, 'sinapi-grupo'
        for e, p in POR_PALAVRA:  # insumo ou grupo sem etapa: palavras da descrição OFICIAL
            if re.search(p, d):
                return e, 'sinapi-descricao'
    d = (linha.get('desc') or '').upper()
    for e, p in POR_PALAVRA:
        if re.search(p, d):
            return e, 'palavra'
    return 'outros', 'nenhum'


# ---- tipo de serviço para comparar quantidades (laje, forro, alvenaria, concreto, aço...)
# A lista fica em dados/classes-quantidade.json: a mesma que ferramentas/engenheiro-automatico.mjs usa na receita.
_CLASSES = None


def classes_quantidade():
    global _CLASSES
    if _CLASSES is None:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'dados', 'classes-quantidade.json'), encoding='utf-8') as f:
            _CLASSES = [(c['id'], c['un'], re.compile(c['tem']), re.compile(c['naoTem']) if c['naoTem'] else None) for c in json.load(f)['classes']]
    return _CLASSES


def unidade_simples(un):
    return (un or '').upper().replace('²', '2').replace('³', '3').replace('.', '').strip()


def classe(desc, un):
    """O tipo de serviço (id de dados/classes-quantidade.json) de uma descrição e unidade, ou None."""
    d, u = (desc or '').upper(), unidade_simples(un)
    for id_, un_, tem, nao in classes_quantidade():
        if u == un_ and tem.search(d) and not (nao and nao.search(d)):
            return id_
    return None


def fragmentar(linhas, indice=None):
    for l in linhas:
        l['etapa'], l['etapaPor'] = etapa(l, indice)
        # tipo de serviço: pela descrição OFICIAL quando o código existe no índice; senão, pela da planilha
        oficial = indice.get(l['sinapi'], {}).get('desc') if indice and l.get('sinapi') else None
        l['classe'] = classe(oficial or l.get('desc'), l.get('un'))
    return linhas


def por_classe(linhas, medida):
    """Quantidade de cada tipo de serviço por unidade da medida da obra (ex.: m² de alvenaria por m² de casa)."""
    out = {}
    for l in linhas:
        if not l.get('conferida') or not l.get('classe'):
            continue
        out[l['classe']] = out.get(l['classe'], 0) + l['qtd']
    return {k: {'qtd': round(v, 4), 'porMedida': round(v / medida, 6)} for k, v in sorted(out.items())}


def por_etapa(linhas, so_conferidas=True):
    """Total (com o que a planilha usa nos totais) por etapa, e a parte de cada uma."""
    tot = {}
    for l in linhas:
        if so_conferidas and not l.get('conferida'):
            continue
        tot[l['etapa']] = tot.get(l['etapa'], 0) + (l.get('total') or 0)
    soma = sum(tot.values()) or 1
    return {e: {'valor': round(v, 2), 'parte': round(v / soma, 4)} for e, v in sorted(tot.items(), key=lambda x: -x[1])}


def por_medida(linhas, medida, chave='sinapi'):
    """Quantidade de cada serviço por unidade da medida da obra (m² de casa, m de muro...). Soma os repetidos."""
    out = {}
    for l in linhas:
        if not l.get('conferida'):
            continue
        k = l.get(chave) or l.get('cod') or l['desc'][:60]
        o = out.setdefault(k, {'un': l['un'], 'qtd': 0, 'desc': l['desc'][:100], 'etapa': l['etapa']})
        if o['un'] == l['un']:
            o['qtd'] += l['qtd']
    for o in out.values():
        o['porMedida'] = round(o['qtd'] / medida, 6)
    return out
