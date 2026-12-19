# Testes da esteira de ingestão com dados SINTÉTICOS (nada baixado da internet).
# Rodar: python3 -I -m unittest discover -s teste -p '*_test.py'
import ast, datetime, glob, json, os, re, sys, tempfile, unittest, zipfile

AQUI = os.path.dirname(os.path.abspath(__file__))
INGESTAO = os.path.join(AQUI, '..', 'ingestao')
sys.path.insert(0, INGESTAO)
import analise, esteira, fragmentar, ibge, planilha, pncp, sinapi_indice, texto  # noqa: E402
from arquivos import ler_json, gravar_json, ler_texto  # noqa: E402


def ler_bytes(caminho):
    with open(caminho, 'rb') as f:
        return f.read()


def gravar_texto(caminho, conteudo):
    with open(caminho, 'w', encoding='utf-8') as f:
        f.write(conteudo)

br = lambda x: f'{x:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')

INDICE = {
    '96522': {'desc': 'ESCAVAÇÃO MANUAL PARA BLOCO DE COROAMENTO OU SAPATA', 'un': 'M3', 'grupo': 'Escavação de Valas'},
    '87471': {'desc': 'ALVENARIA DE VEDAÇÃO DE BLOCOS CERÂMICOS', 'un': 'M2', 'grupo': 'Alvenaria de Vedação'},
    '92539': {'desc': 'TRAMA DE MADEIRA COMPOSTA POR RIPAS, CAIBROS E TERÇAS', 'un': 'M2', 'grupo': 'Estruturas para Telhado'},
}


def planilha_pdf(bdi=0.25, n=8, repetir=False):
    """Planilha no formato de texto do PDF: item, base, código, descrição, un, qtd, pu sem BDI, pu com BDI, total com BDI."""
    linhas = ['ORÇAMENTO SINTÉTICO     BDI: 25,00 %     SINAPI 03/2025 (N DES.)']
    for i in range(1, n + 1):
        q, pu = 10.0 * i, 12.34 + i
        puc = round(pu * (1 + bdi), 2)
        br = lambda x: f'{x:.2f}'.replace('.', ',')
        linhas.append(f'1.{i}    SINAPI    87471    ALVENARIA DE VEDAÇÃO TIPO {i}    M2    {br(q)}    {br(pu)}    {br(puc)}    {br(q * puc)}')
    if repetir:
        linhas += linhas[1:]
    return '\n'.join(linhas)


class Planilha(unittest.TestCase):
    def test_linha_conferida_e_bdi_medido(self):
        L, M = planilha.ler(planilha_pdf(), INDICE)
        self.assertEqual(len(L), 8)
        self.assertTrue(all(l['conferida'] for l in L))
        self.assertAlmostEqual(M['bdiMedido'], 25.0, delta=0.2)
        self.assertEqual(M['bdiDeclarado'], 25.0)
        self.assertEqual(M['mesBase'], '2025-03')
        self.assertIs(M['desonerado'], False)
        self.assertEqual(L[0]['sinapi'], '87471')

    def test_linha_que_nao_fecha_nao_e_conferida(self):
        L, _ = planilha.ler('1.1    SINAPI    87471    ALVENARIA X    M2    10,00    5,00    999,00', INDICE)
        self.assertFalse(L[0]['conferida'])

    def test_lixo_sem_item_nem_codigo_e_ignorado(self):
        L, _ = planilha.ler('Página    M2    10,00    5,00    50,00', INDICE)
        self.assertEqual(L, [])

    def test_planilha_repetida_nao_soma_duas_vezes(self):
        um, M1 = planilha.ler(planilha_pdf())
        dois, M2 = planilha.ler(planilha_pdf(repetir=True))
        self.assertEqual(len(dois), len(um))
        self.assertEqual(M1['totalConferido'], M2['totalConferido'])

    def test_codigo_adp_colado(self):
        r = planilha.ler_linha('1.1    92463_ADP-01 COMPOSIÇÃO    FÔRMA DE PILAR    M2    10,00    5,00    50,00', False)
        self.assertEqual(r['cod'], '92463_ADP-01')

    def test_versoes_por_item_repetido(self):
        base = [{'item': f'1.{i}'} for i in range(1, 25)]
        self.assertEqual(len(planilha.versoes(base + base)), 2)
        self.assertEqual(len(planilha.versoes(base[:5])), 1)  # poucos itens numerados: fica tudo junto

    # --- material e mão de obra em colunas separadas: vale o total da linha, não a menor parte
    def test_material_e_mao_de_obra_separados_vale_o_total(self):
        r = planilha.ler_linha('1.2    SINAPI    87471    ALVENARIA    M2    100,00    30,00    20,00    50,00    3.000,00    2.000,00    5.000,00', False)
        self.assertEqual((r['pu'], r['total'], r['conferida']), (50.0, 5000.0, True))
        self.assertEqual(sorted(r['puPartes']), [20.0, 30.0])
        self.assertNotIn('puAlto', r)
        r = planilha.ler_linha('1.3    SINAPI    87471    ALVENARIA    M2    2,00    10,00    10,00    20,00    20,00    20,00    40,00', False)
        self.assertEqual((r['pu'], r['total']), (20.0, 40.0))  # material igual à mão de obra
        linhas, real = [], 0
        for i in range(1, 31):
            q, m, o = 10.0 * i, 30 + i, 20 + i
            linhas.append(f'1.{i}    SINAPI    87471    ALVENARIA TIPO {i}    M2    {br(q)}    {br(m)}    {br(o)}    {br(m + o)}    {br(q * m)}    {br(q * o)}    {br(q * (m + o))}')
            real += q * (m + o)
        L, M = planilha.ler('\n'.join(linhas))
        self.assertEqual(M['linhasConferidas'], 30)
        self.assertAlmostEqual(M['totalConferido'], real, places=2)
        self.assertAlmostEqual(M['totalComBdi'], real, places=2)  # as partes não viram "BDI"
        self.assertIsNone(M.get('bdiMedido'))

    def test_partes_mais_bdi_na_mesma_linha(self):
        # material, mão de obra, total sem BDI e total com BDI: o preço da linha é o total sem BDI; o com BDI fica como puAlto
        r = planilha.ler_linha('1.1    SINAPI    87471    ALVENARIA    M2    10,00    30,00    20,00    50,00    62,50    300,00    200,00    500,00    625,00', False)
        self.assertEqual((r['pu'], r['total'], r['puAlto'], r['totalAlto']), (50.0, 500.0, 62.5, 625.0))

    def test_sem_bdi_e_com_bdi_continua_pegando_o_menor(self):
        r = planilha.ler_linha('1.3    SINAPI    87471    PLACA    M2    2,00    350,00    437,50    700,00    875,00', False)
        self.assertEqual((r['pu'], r['total'], r['puAlto']), (350.0, 700.0, 437.5))
        self.assertNotIn('puPartes', r)

    # --- XLSX: item guardado como número (1.10 chega como 1.1)
    def planilha_xlsx_itens_numero(self):
        ls, real = ['=== ABA: Orc ==='], 0
        for g in (1, 2, 3):
            for i in range(1, 11):
                item = str(float(f'{g}.{i}'))  # como o Excel guarda: 1.10 -> 1.1
                q, pu = 3.0 * i + g, 7.0 + i + g
                real += q * pu
                ls.append(f'{item} | SINAPI | 8747{g} | SERVICO {g} {i} | m² | {q} | {pu} | {q * pu}')
        return '\n'.join(ls), real

    def test_xlsx_item_1_10_nao_some(self):
        txt, real = self.planilha_xlsx_itens_numero()
        L, M = planilha.ler(txt)
        self.assertEqual(M['linhasLidas'], 30)
        self.assertAlmostEqual(M['totalConferido'], real, places=2)
        self.assertEqual(M['itensConsertados'], 3)
        self.assertEqual([l['item'] for l in L if l.get('itemConsertado')], ['1.10', '2.10', '3.10'])

    def test_xlsx_copia_de_grupo_com_9_itens_nao_vira_1_10(self):
        um = [f'1.{i} | SINAPI | 87471 | SERVICO {i} | m² | {i}.0 | 5.0 | {i * 5.0}' for i in range(1, 10)]
        L, M = planilha.ler('\n'.join(['=== ABA: A ==='] + um + ['=== ABA: B ==='] + um))
        self.assertEqual(len(L), 9)  # a segunda aba é cópia: 1.1 depois de 1.9 com o mesmo serviço fica 1.1
        self.assertNotIn('itensConsertados', M)
        self.assertEqual(M['foraDaSoma']['linhasRepetidas'], 9)

    def test_xlsx_item_numero_com_lixo_de_ponto_flutuante(self):
        r = planilha.ler_linha('1.1000000000000001 | SINAPI | 87471 | SERVICO | m² | 10 | 5 | 50', True)
        self.assertEqual(r['item'], '1.1')

    # --- unidades
    def test_unidades_comuns_e_do_sinapi_sao_lidas(self):
        for un, padrao in {'KM': 'KM', 'PT': 'PT', 'PONTO': 'PT', 'GL': 'GL', 'GLB': 'GL', 'SC': 'SC', 'SACO': 'SC', 'PAR': 'PAR',
                           'UNIDADE': 'UN', 'UD': 'UN', 'HA': 'HA', 'CX': 'CX', 'KWH': 'KWH', 'LT': 'L', 'M2XMES': 'M2XMES',
                           'MXMES': 'MXMES', 'KGXKM': 'KGXKM', 'UNXKM': 'UNXKM', 'M²': 'M2', 'VB': 'VB'}.items():
            r = planilha.ler_linha(f'1.2    SINAPI    87471    SERVICO QUALQUER    {un}    10,00    5,00    50,00', False)
            self.assertIsNotNone(r, un)
            self.assertEqual((r['un'], r['conferida']), (padrao, True), un)

    def test_lista_de_unidades_sem_chave_repetida(self):
        arvore = ast.parse(ler_texto(os.path.join(INGESTAO, 'planilha.py')))
        dic = next(n.value for n in arvore.body if isinstance(n, ast.Assign) and n.targets[0].id == 'UNIDADES')
        chaves = [k.value for k in dic.keys]
        self.assertEqual(len(chaves), len(set(chaves)), sorted(k for k in chaves if chaves.count(k) > 1))

    def test_unidade_desconhecida_fica_contada_e_nao_entra_na_soma(self):
        txt = '\n'.join(['1.1    SINAPI    87471    SERVICO A    M2    10,00    5,00    50,00',
                         '1.2    SINAPI    87472    SERVICO B    BALDE    10,00    5,00    50,00',
                         '1.3    SINAPI    87473    SERVICO C    BALDE    2,00    5,00    10,00'])
        L, M = planilha.ler(txt)
        self.assertEqual(len(L), 1)
        self.assertEqual(M['totalConferido'], 50.0)
        self.assertEqual(M['foraDaSoma']['unidadeDesconhecida'], {'linhas': 2, 'total': 60.0, 'unidades': ['BALDE']})
        reg = analise.registro_obra('x', {'valorEstimado': 110.0, 'uf': 'GO', 'publicadoEm': '2025-06-01'}, M, L, 10, 'm²', Analise.SERIE, 'casa', 'link')
        self.assertIn('lida só em parte', reg['fora'])
        self.assertIn('2 linhas ficaram de fora por unidade que a esteira não conhece (BALDE)', reg['fora'])
        self.assertEqual(reg['planilha']['foraDaSoma']['unidadeDesconhecida']['linhas'], 2)

    def test_lixo_com_palavra_curta_nao_vira_unidade_desconhecida(self):
        _, M = planilha.ler('Página    TOTAL    10,00    5,00    50,00\nFolha 3    de    10,00    5,00    50,00')
        self.assertEqual(M['foraDaSoma'], {})

    # --- linhas iguais e blocos que recomeçam a numeração
    def test_duas_linhas_iguais_sem_item_sao_dois_servicos(self):
        L, M = planilha.ler('\n'.join(['SINAPI    87471    ALVENARIA BLOCO A    M2    10,00    5,00    50,00'] * 2))
        self.assertEqual((len(L), M['totalConferido']), (2, 100.0))

    def test_tres_linhas_iguais_sem_item_em_planilha_pequena_ficam_as_tres(self):
        ls = [f'SINAPI    8747{i}    SERVICO {i}    M2    10,00    5,00    50,00' for i in range(5)]
        ls += ['SINAPI    99999    PORTA    UN    1,00    300,00    300,00'] * 3
        L, M = planilha.ler('\n'.join(ls))
        self.assertEqual((len(L), M['totalConferido'], M['foraDaSoma']), (8, 1150.0, {}))

    def test_planilha_sem_item_repetida_em_bloco_nao_soma_duas_vezes(self):
        um = [f'SINAPI    8747{i}    SERVICO {i}    M2    {br(10.0 * i)}    5,00    {br(50.0 * i)}' for i in range(1, 9)]
        L, M = planilha.ler('\n'.join(um + um))
        self.assertEqual(len(L), 8)
        self.assertEqual(M['foraDaSoma']['linhasRepetidas'], 8)

    def blocos(self):
        ls, tot = [], 0
        for bloco in (1, 2):
            ls.append(f'BLOCO {bloco}')
            for i in range(1, 26):
                q, pu = 3.0 * i + bloco, 7.0 + i * bloco
                tot += q * pu
                ls.append(f'1.{i}    SINAPI    87471    SERVICO B{bloco} {i}    M2    {br(q)}    {br(pu)}    {br(q * pu)}')
        return '\n'.join(ls), round(tot, 2)

    def test_blocos_que_recomecam_a_numeracao_sao_somados_quando_fecha_com_o_estimado(self):
        txt, real = self.blocos()
        L, M = planilha.ler(txt, None, real)
        self.assertEqual(len(L), 50)
        self.assertAlmostEqual(M['totalConferido'], real, places=2)
        self.assertEqual((M['foraDaSoma']['blocosComNumeracaoRecomecada'], M['foraDaSoma']['blocosSomados']), (1, True))
        # sem o valor estimado não dá para saber: fica só o primeiro bloco, mas o outro fica anotado
        L, M = planilha.ler(txt)
        self.assertEqual(len(L), 25)
        self.assertEqual((M['foraDaSoma']['blocosComNumeracaoRecomecada'], M['foraDaSoma']['blocosSomados']), (1, False))

    def test_copia_sem_bdi_e_com_bdi_nunca_e_somada(self):
        sem = [f'1.{i}    SINAPI    87471    SERVICO {i}    M2    {br(10.0 * i)}    10,00    {br(100.0 * i)}' for i in range(1, 26)]
        com = [f'1.{i}    SINAPI    87471    SERVICO {i}    M2    {br(10.0 * i)}    12,50    {br(125.0 * i)}' for i in range(1, 26)]
        soma_sem, soma_com = sum(100.0 * i for i in range(1, 26)), sum(125.0 * i for i in range(1, 26))
        L, M = planilha.ler('\n'.join(sem + com), None, soma_sem + soma_com)  # mesmo com o alvo igual à soma das duas
        self.assertEqual(len(L), 25)
        self.assertNotIn('blocosComNumeracaoRecomecada', M['foraDaSoma'])
        self.assertEqual(len(M['versoes']), 2)

    def test_copia_pequena_descartada_fica_anotada(self):
        um = [f'1.{i}    SINAPI    87471    SERVICO {i}    M2    {br(10.0 * i)}    10,00    {br(100.0 * i)}' for i in range(1, 26)]
        resumo = ['1.1    SINAPI    87471    RESUMO    M2    1,00    7,00    7,00', '1.2    SINAPI    87471    RESUMO    M2    1,00    8,00    8,00']
        _, M = planilha.ler('\n'.join(um + resumo))
        self.assertEqual(M['foraDaSoma']['copiasPequenasOuSemItem'], [{'linhas': 2, 'total': 15.0}])

    # --- mês da tabela, desoneração, BDI e total declarado
    def test_mes_base_so_de_texto_que_e_data_de_tabela(self):
        for t in ['SUB-BASE DE BRITA GRADUADA 10-20', 'Processo de referência 07/2019', 'BASE DE CONCRETO 10/20', 'base 02/2025', 'referência 05/11/25']:
            self.assertNotIn('mesBase', planilha.metadados(t, []), t)
        for t, mes in {'SINAPI 03/2026': '2026-03', 'SINAPI - MARÇO/2026': '2026-03', 'data base: 02/2025': '2025-02',
                       'DATA-BASE 02/2025': '2025-02', 'Mês de referência: 08/2025': '2025-08', 'Data base: 10/12/2025': '2025-12',
                       'Tabela base 01-24 SINAPI 06/2025': '2025-06', 'SINAPI 08-25 (N DES.)': '2025-08'}.items():
            self.assertEqual(planilha.metadados(t, []).get('mesBase'), mes, t)

    def test_mes_base_no_empate_prefere_o_que_veio_com_sinapi(self):
        m = planilha.metadados('data base 01/2024\nSINAPI 06/2025', [])
        self.assertEqual(m['mesBase'], '2025-06')
        self.assertEqual(m['mesBaseOrdem'], ['2025-06', '2024-01'])

    def test_desonerado_em_formato_de_campo(self):
        self.assertIs(planilha.metadados('DESONERADO: NÃO', [])['desonerado'], False)
        self.assertIs(planilha.metadados('Desonerado: Sim', [])['desonerado'], True)
        self.assertIs(planilha.metadados('SINAPI não desonerado', [])['desonerado'], False)
        self.assertIs(planilha.metadados('SINAPI desonerado', [])['desonerado'], True)

    def test_bdi_declarado_sem_casa_decimal(self):
        self.assertEqual(planilha.metadados('BDI: 25%', [])['bdiDeclarado'], 25.0)
        self.assertEqual(planilha.metadados('BDI 25,00%', [])['bdiDeclarado'], 25.0)
        self.assertNotIn('bdiDeclarado', planilha.metadados('BDI: 5%', []))

    def test_total_declarado_vira_segunda_conferencia(self):
        L, M = planilha.ler(planilha_pdf() + '\nTOTAL GERAL    ' + br(sum(10.0 * i * round((12.34 + i) * 1.25, 2) for i in range(1, 9))))
        self.assertAlmostEqual(M['somaSobreTotalDeclarado'], 1.0, places=3)

    # --- formatos de número
    def test_formatos_de_numero(self):
        n = planilha.numero
        self.assertEqual(n('1\u00a0234,56', False), 1234.56)       # espaço que não quebra como milhar
        self.assertEqual(n('\u22125,00', False), -5.0)            # sinal de menos tipográfico
        self.assertEqual(n('(1.234,56)', False), -1234.56)        # negativo entre parênteses
        self.assertEqual(n('5.0000000000000001E-3', True), 0.005) # como o Excel grava número pequeno
        self.assertIsNone(n('5.0E-3', False))                     # no PDF isso não é número
        self.assertIsNone(n('10 5,00', False))                    # dois números não são colados
        self.assertEqual(planilha.numeros(['10 5,00', 'R$ 50,00', 'abc'], False), [10.0, 5.0, 50.0])
        self.assertEqual(n('R$ 1.234,56', False), 1234.56)
        self.assertEqual(n('1.234', False), 1234.0)
        self.assertEqual(n('1.234', True), 1.234)

    def test_os_dois_leitores_leem_igual_a_mesma_lista(self):
        # item 9 das correções: "1.234.567" (dois pontos de milhar) ficava sem leitura na esteira
        self.assertEqual(planilha.numero('1.234.567', False), 1234567.0)
        self.assertEqual(planilha.numero('1.234.567', True), 1234567.0)
        self.assertEqual(planilha.numero('-1.234.567', False), -1234567.0)
        sys.path.insert(0, os.path.join(AQUI, '..', 'ferramentas'))
        import leitor_planilha
        lista = ler_json(os.path.join(AQUI, 'numeros-br.json'))
        self.assertGreaterEqual(len(lista['casos']), 12)
        for texto_, valor in lista['casos']:
            self.assertEqual(planilha.numero(texto_, False), float(valor), texto_)
            self.assertEqual(leitor_planilha.n(texto_), float(valor), texto_)
            # o padrão do leitor antigo acha o número inteiro dentro de uma linha
            self.assertEqual(re.match(leitor_planilha.NUM, texto_).group(1), texto_, texto_)
        for texto_ in lista['naoSaoNumero']:
            self.assertIsNone(planilha.numero(texto_, False), texto_)

    def test_descricao_que_e_so_palavra_de_unidade_nao_vira_unidade(self):
        # item h da 2ª correção: "CAIXA", "PONTO" e "CONJUNTO" são unidade e também nome de serviço
        for palavra in ('CAIXA', 'PONTO', 'CONJUNTO'):
            r = planilha.ler_linha(f'1.1    SINAPI    87471    {palavra}    UN    10,00    5,00    50,00', False)
            self.assertEqual((r['un'], r['desc'], r['qtd'], r['conferida']), ('UN', palavra, 10.0, True), palavra)
        # com descrição de verdade nada muda
        r = planilha.ler_linha('1.3    SINAPI    87471    ALVENARIA DE BLOCO    M2    10,00    5,00    50,00', False)
        self.assertEqual((r['un'], r['desc']), ('M2', 'ALVENARIA DE BLOCO'))

    def test_linha_negativa_de_desconto_sai_da_soma_e_fica_anotada(self):
        # item h da 2ª correção: o desconto ficava fora da soma sem nenhuma anotação
        txt = '\n'.join(f'1.{i}    SINAPI    8747{i % 10}    SERVICO NUMERO {i}    M2    10,00    {i + 5},00    {10 * (i + 5)},00' for i in range(1, 31))
        soma = sum(10 * (i + 5) for i in range(1, 31))
        _, sem = planilha.ler(txt)
        self.assertEqual(sem['totalConferido'], soma)
        self.assertNotIn('descontos', sem)
        _, com = planilha.ler(txt + '\n2.1    DESCONTO CONCEDIDO    VB    1,00    -500,00    -500,00')
        self.assertEqual(com['totalConferido'], soma - 500)
        self.assertEqual((com['descontos']['linhas'], com['descontos']['total']), (1, -500.0))
        self.assertIn('desconto', com['descontos']['explica'].lower())

    def test_linha_xlsx_com_quantidade_em_notacao_do_excel(self):
        r = planilha.ler_linha('1.1 | SINAPI | 87471 | SERVICO | M2 | 5.0000000000000001E-3 | 1000 | 5', True)
        self.assertEqual((r['qtd'], r['pu'], r['total'], r['conferida']), (0.005, 1000.0, 5.0, True))

    def test_colunas_coladas_por_um_espaco_sao_separadas(self):
        r = planilha.ler_linha('1.1    SINAPI    87471    SERVICO    M2    10,00 5,00    50,00', False)
        self.assertEqual((r['qtd'], r['pu'], r['total'], r['conferida']), (10.0, 5.0, 50.0, True))

    def test_milhar_separado_por_espaco_comum_em_linha_de_pdf(self):
        r = planilha.ler_linha('1.1    SINAPI    87471    ALVENARIA    M2    1 234,56    10,00    12 345,60', False)
        self.assertEqual((r['qtd'], r['pu'], r['total'], r['conferida']), (1234.56, 10.0, 12345.6, True))
        r = planilha.ler_linha('1.1    SINAPI    87471    ALVENARIA    M2    100,00    1 250,00    125 000,00', False)
        self.assertEqual((r['qtd'], r['pu'], r['total'], r['conferida']), (100.0, 1250.0, 125000.0, True))
        self.assertEqual(planilha.numeros(['1 234 567,89'], False), [1234567.89])
        self.assertEqual(planilha.numeros(['R$ 1 234,56', '-1 234,56', '12 UN'], False), [1234.56, -1234.56])
        # as duas linhas entram na soma da planilha
        _, M = planilha.ler('1.1    SINAPI    87471    ALVENARIA    M2    1 234,56    10,00    12 345,60\n'
                            '1.2    SINAPI    87472    REBOCO    M2    100,00    1 250,00    125 000,00')
        self.assertEqual((M['linhasConferidas'], M['totalConferido']), (2, 137345.6))

    def test_campo_que_serve_dos_dois_jeitos_fica_com_o_que_fecha_a_conta(self):
        # "10 500,00" pode ser dez mil e quinhentos ou "10" e "500,00" colados
        self.assertEqual(planilha.leituras_do_campo('10 500,00', False), [[10500.0], [10.0, 500.0]])
        r = planilha.ler_linha('1.1    SINAPI    87471    SERVICO    M2    10 500,00    5.000,00', False)
        self.assertEqual((r['qtd'], r['pu'], r['total'], r['conferida']), (10.0, 500.0, 5000.0, True))
        r = planilha.ler_linha('1.1    SINAPI    87471    SERVICO    M2    2,00    10 500,00    21 000,00', False)
        self.assertEqual((r['qtd'], r['pu'], r['total'], r['conferida']), (2.0, 10500.0, 21000.0, True))
        # quando só um jeito existe, é ele
        self.assertEqual(planilha.leituras_do_campo('10 5,00', False), [[10.0, 5.0]])
        self.assertEqual(planilha.leituras_do_campo('abc 5,00', False), [])


class Fragmentar(unittest.TestCase):
    def test_etapas(self):
        casos = {
            'ESCAVAÇÃO MANUAL DE VALA': 'fundacao', 'ARMAÇÃO DE SAPATA': 'estrutura', 'TABEIRA DE MADEIRA': 'cobertura',
            'CARGA E DESCARGA DE ENTULHO': 'preliminares', 'DPS 20KA': 'eletrica', 'ADAPTADOR PVC SOLDÁVEL': 'hidraulica',
            'CALÇADA EM CONCRETO': 'externos', 'CONTRAPISO 3CM': 'piso', 'XYZ SEM SENTIDO': 'outros',
        }
        for desc, esperado in casos.items():
            self.assertEqual(fragmentar.etapa({'desc': desc})[0], esperado, desc)

    def test_palavra_dentro_de_outra_palavra_e_ordem_das_regras(self):
        casos = {
            'VÁLVULA DE DESCARGA': 'loucas', 'CAIXA DE DESCARGA': 'loucas', 'DESCARGA DE VASO SANITÁRIO': 'loucas',
            'CORTE RASO DE ÁRVORE': 'outros', 'SUPORTE PARA EXTINTOR': 'outros', 'RECARGA DE EXTINTOR': 'outros',
            'FRETE DE MATERIAL': 'preliminares', 'CARGA MANUAL DE ENTULHO': 'preliminares',
            'REGISTRO DE GAVETA 3/4': 'hidraulica', 'REGISTRO DE PRESSÃO COM CANOPLA': 'loucas', 'COMPORTA': 'hidraulica',
            'CABO DE AÇO PARA ESTRUTURA': 'estrutura', 'CABO DE COBRE 2,5 MM': 'eletrica', 'FIO RÍGIDO 2,5 MM': 'eletrica',
            'TÊ PVC SOLDÁVEL 25 MM': 'hidraulica', 'TE, PVC, SOLDÁVEL': 'hidraulica', 'PORTA DE MADEIRA': 'esquadrias',
            'PORTA-PAPEL DE LOUÇA': 'loucas', 'DISPOSITIVO DR, 4 POLOS, CORRENTE DE 63 A': 'eletrica',
            'CAPTOR DE DESCARGAS ATMOSFÉRICAS': 'eletrica', 'MEIO FIO DE CONCRETO': 'externos',
        }
        for desc, esperado in casos.items():
            self.assertEqual(fragmentar.etapa({'desc': desc})[0], esperado, desc)

    def test_grupo_sinapi_vence_palavra_e_codigo_antigo_e_substituido(self):
        self.assertEqual(fragmentar.etapa({'desc': 'QUALQUER', 'sinapi': '96522'}, INDICE), ('fundacao', 'sinapi-grupo'))
        l = {'desc': '', 'cod': '92541'}
        self.assertEqual(fragmentar.etapa(l, INDICE)[0], 'cobertura')
        self.assertEqual(l['sinapi'], '92539')

    def test_por_etapa_soma_um(self):
        L = fragmentar.fragmentar([{'desc': 'ALVENARIA', 'total': 60.0, 'conferida': True},
                                   {'desc': 'PINTURA', 'total': 40.0, 'conferida': True}])
        partes = fragmentar.por_etapa(L)
        self.assertAlmostEqual(sum(v['parte'] for v in partes.values()), 1.0, places=6)


class Analise(unittest.TestCase):
    SERIE = {'GO': {'2025-03': {'total': 1000.0}, '2026-11': {'total': 1100.0}}}

    def test_atualizar_pelo_ibge(self):
        self.assertEqual(analise.atualizar(500.0, 'GO', '2025-03', self.SERIE), (550.0, 1.1))
        self.assertEqual(analise.atualizar(500.0, 'GO', '2019-01', self.SERIE), (None, None))

    def test_data_base_suposta(self):
        self.assertEqual(analise.data_base({}, '2025-02-10')[0], '2024-11')
        self.assertEqual(analise.data_base({'mesBase': '2025-01'}, '2025-06-01'), ('2025-01', 'planilha'))

    def test_data_base_conferida_contra_a_publicacao(self):
        # mês depois da publicação: não vale; cai no suposto e o motivo fica escrito
        mes, como = analise.data_base({'mesBase': '2026-11'}, '2025-01-10')
        self.assertEqual(mes, '2024-10')
        self.assertTrue(como.startswith('suposto'))
        self.assertIn('2026-11', como)
        # mês velho demais (texto lido errado, como "SUB-BASE 10-20")
        mes, como = analise.data_base({'mesBase': '2020-10'}, '2026-05-08')
        self.assertEqual(mes, '2026-02')
        self.assertIn('2020-10', como)
        # o mês da publicação e o limite de trás valem
        self.assertEqual(analise.data_base({'mesBase': '2025-01'}, '2025-01-31'), ('2025-01', 'planilha'))
        self.assertEqual(analise.data_base({'mesBase': '2023-01'}, '2025-01-31'), ('2023-01', 'planilha'))
        self.assertTrue(analise.data_base({'mesBase': '2022-12'}, '2025-01-31')[1].startswith('suposto'))
        # se o primeiro candidato não vale, o seguinte que vale é usado
        self.assertEqual(analise.data_base({'mesBase': '2020-10', 'mesBaseOrdem': ['2020-10', '2025-08']}, '2026-02-06'), ('2025-08', 'planilha'))
        # sem data de publicação não há como conferir: fica o da planilha
        self.assertEqual(analise.data_base({'mesBase': '2020-10'}, None), ('2020-10', 'planilha'))

    def test_registro_nao_atualiza_a_partir_de_mes_impossivel(self):
        serie = {'GO': {'2024-10': {'total': 1000.0}, '2026-11': {'total': 1100.0}}}
        comp = {'valorEstimado': 1000.0, 'uf': 'GO', 'publicadoEm': '2025-01-10'}
        r = analise.registro_obra('x', comp, {'totalComBdi': 1000.0, 'mesBase': '2026-11'}, [], 10, 'm²', serie, 'casa', 'link')
        self.assertEqual(r['mesBase'], '2024-10')
        self.assertTrue(r['mesBaseComo'].startswith('suposto'))
        self.assertEqual(r['fatorIbge'], 1.1)

    def test_motivo_legivel_com_valor_acima_de_10_mil(self):
        r = analise.robusta([3000, 3100, 3200, 3300, 3400, 13805.06], list('abcdef'), 'R$ por medida')
        self.assertEqual(r['fora']['f'], 'R$ por medida 13.805 acima de 3.750 (Q3 + 1,5×IQR)')
        r = analise.robusta([1, 1, 1, 1, 1, 0.3], list('abcdef'), 'razão')
        self.assertEqual(r['fora']['f'], 'razão 0,30 abaixo de 1,00 (Q1 − 1,5×IQR)')
        self.assertEqual(analise.br(30000), '30.000')
        self.assertEqual(analise.br(1234567.4), '1.234.567')

    def test_obra_fora_por_leitura_nao_fica_com_valor_gravado(self):
        comp = {'valorEstimado': 0, 'uf': 'GO', 'publicadoEm': '2025-06-10'}
        r = analise.registro_obra('x', comp, {'totalComBdi': 9000.0, 'mesBase': '2025-03'}, [], 1000, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('não publicado', r['fora'])
        self.assertIsNone(r['valorAtualizado'])
        self.assertIsNone(r['porMedidaAtualizado'])
        comp = dict(comp, valorEstimado=100000.0)
        r = analise.registro_obra('x', comp, {'totalComBdi': 9000.0, 'mesBase': '2025-03'}, [], 1000, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('lida só em parte (9%', r['fora'])
        self.assertIsNone(r['valorAtualizado'])
        self.assertIsNone(r['porMedidaAtualizado'])
        r = analise.registro_obra('x', comp, {'totalComBdi': 300000.0, 'mesBase': '2025-03'}, [], 1000, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('passa do valor estimado', r['fora'])
        self.assertIsNone(r['porMedidaAtualizado'])

    def test_total_escrito_na_planilha_e_a_segunda_conferencia(self):
        comp = {'valorEstimado': 0, 'uf': 'GO', 'publicadoEm': '2025-06-10'}
        meta = {'totalComBdi': 99000.0, 'mesBase': '2025-03', 'totalGeralDeclarado': 100000.0}
        r = analise.registro_obra('x', comp, meta, [], 100, 'm²', self.SERIE, 'casa', 'link')
        self.assertIsNone(r['fora'])  # o PNCP não publicou o estimado, mas a soma fecha com o total da própria planilha
        self.assertEqual(r['planilha']['somaSobreTotalDeclarado'], 0.99)
        self.assertEqual(r['valorUsado'], 99000.0)
        self.assertIn('total escrito nela', r['valorUsadoDe'])
        self.assertEqual(r['porMedidaAtualizado'], 1089.0)
        r = analise.registro_obra('x', comp, dict(meta, totalComBdi=50000.0), [], 100, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('não publicado', r['fora'])
        self.assertIn('a soma lida é 50% do total escrito na planilha', r['fora'])
        self.assertIsNone(r['porMedidaAtualizado'])
        r = analise.registro_obra('x', comp, dict(meta, totalComBdi=200.0), [], 100, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('menos de 1%', r['fora'])

    def test_sem_indice_do_ibge_a_obra_sai_com_motivo(self):
        comp = {'valorEstimado': 1000.0, 'uf': 'AC', 'publicadoEm': '2025-06-01'}
        r = analise.registro_obra('x', comp, {'totalComBdi': 1000.0, 'mesBase': '2025-03'}, [], 10, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('IBGE', r['fora'])

    def test_motivo_do_ibge_diz_o_mes_que_falta_de_verdade(self):
        # item h da 2ª correção: o motivo apontava sempre o mês da obra, mesmo quando faltava o mês do motor
        comp = {'valorEstimado': 1000.0, 'uf': 'GO', 'publicadoEm': '2025-06-01'}
        tem_o_da_obra = {'GO': {'2025-03': 1500.0}}
        r = analise.registro_obra('x', comp, {'totalComBdi': 1000.0, 'mesBase': '2025-03'}, [], 10, 'm²', tem_o_da_obra, 'casa', 'link')
        self.assertIn(f'em {analise.MES_MOTOR}', r['fora'])
        self.assertIn('mês do motor: atualize dados/ibge-custo-m2.json', r['fora'])
        self.assertNotIn('em 2025-03', r['fora'])
        tem_o_do_motor = {'GO': {analise.MES_MOTOR: 2000.0}}
        r = analise.registro_obra('x', comp, {'totalComBdi': 1000.0, 'mesBase': '2025-03'}, [], 10, 'm²', tem_o_do_motor, 'casa', 'link')
        self.assertIn('em 2025-03', r['fora'])
        self.assertNotIn('atualize dados/ibge-custo-m2.json', r['fora'])

    def test_mes_do_motor_vem_da_tabela_sinapi_em_dados(self):
        with tempfile.TemporaryDirectory() as d:
            gravar_texto(os.path.join(d, 'sinapi-2027-02.json'), '{"mes":"2027-02","ufs":[]}')
            gravar_texto(os.path.join(d, 'sinapi-2026-11.json'), '{"mes":"2026-11","ufs":[]}')
            self.assertEqual(analise.mes_do_motor(d), '2027-02')
            with self.assertRaises(FileNotFoundError):
                analise.mes_do_motor(os.path.join(d, 'vazia'))
        arqs = sorted(glob.glob(os.path.join(AQUI, '..', 'dados', 'sinapi-*.json')))
        self.assertEqual(analise.MES_MOTOR, ler_json(arqs[-1])['mes'])
        fonte = ler_texto(os.path.join(INGESTAO, 'analise.py'))
        self.assertIsNone(re.search(r"MES_MOTOR\s*=\s*['\"]", fonte))  # nada de mês fixo no código

    def test_robusta_tira_fora_da_faixa_com_motivo(self):
        r = analise.robusta([100, 102, 98, 101, 99, 300], list('abcdef'))
        self.assertEqual(r['n'], 5)
        self.assertIn('f', r['fora'])
        self.assertIn('acima', r['fora']['f'])
        self.assertEqual(analise.robusta([1, 2, 300], list('abc'))['nFora'], 0)  # com menos de 5 não corta ninguém

    def test_registro_fora_por_cobertura_e_sem_estimado(self):
        comp = {'valorEstimado': 1000.0, 'uf': 'GO', 'publicadoEm': '2025-06-01'}
        meta = {'totalComBdi': 500.0, 'mesBase': '2025-03'}
        r = analise.registro_obra('x', comp, meta, [], 10, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('lida só em parte', r['fora'])
        r = analise.registro_obra('x', dict(comp, valorEstimado=0), meta, [], 10, 'm²', self.SERIE, 'casa', 'link')
        self.assertIn('não publicado', r['fora'])
        r = analise.registro_obra('x', comp, dict(meta, totalComBdi=1000.0), [], 10, 'm²', self.SERIE, 'casa', 'link')
        self.assertIsNone(r['fora'])
        self.assertEqual(r['porMedidaAtualizado'], 110.0)


class Ibge(unittest.TestCase):
    def test_atualizar(self):
        s = {'GO': {'2025-01': {'total': 2000.0}, '2026-11': {'total': 2200.0}}}
        self.assertAlmostEqual(ibge.atualizar(100.0, 'GO', '2025-01', '2026-11', s), 110.0)

    def test_ultimo_mes_do_pedido_nao_e_fixo(self):
        self.assertEqual(ibge.mes_de_hoje(datetime.date(2027, 1, 5)), '202701')
        self.assertTrue(ibge.url('48').endswith(f'/p/201601-{datetime.date.today():%Y%m}/f/n'))
        self.assertTrue(ibge.url('48', fim='202703').endswith('/p/201601-202703/f/n'))
        with self.assertRaises(ValueError):
            ibge.url('48', fim='2027-03')
        fonte = ler_texto(os.path.join(INGESTAO, 'ibge.py'))
        self.assertIsNone(re.search(r"['\"]20\d{2}-\d{2}-\d{2}['\"]|['\"]20\d{4}['\"](?!\s*,\s*fim)", fonte.replace("inicio='201601'", '')))

    def pasta_baixada(self, d):
        cab = {'V': 'Valor', 'D1N': 'Local', 'D3N': 'Mês'}
        for var, base in (('48', 1000.0), ('2119', 600.0), ('2120', 400.0), ('1198', 5.0)):
            linhas = [cab] + [{'V': str(base + k), 'D1N': local, 'D3N': mes}
                              for local in ('Brasil', 'Goiás') for k, mes in enumerate(('janeiro 2027', 'fevereiro 2027'))]
            gravar_json(os.path.join(d, f'v{var}.json'), linhas)

    def curl_falso(self, falha_em=None, lixo_em=None):
        """Troca o curl do ibge.py: grava uma tabela nova no arquivo pedido; falha (ou entrega lixo) na variável dada."""
        def run(cmd, **k):
            destino, endereco = cmd[cmd.index('-o') + 1], cmd[-1]
            var = endereco.split('/v/')[1].split('/')[0]
            if var == falha_em:
                gravar_texto(destino, '[{"V": "Val')  # download cortado no meio
                raise ibge.subprocess.CalledProcessError(22, cmd)
            if var == lixo_em:
                gravar_texto(destino, '{"erro": "fora do ar"}')
                return None
            cab = {'V': 'Valor', 'D1N': 'Local', 'D3N': 'Mês'}
            gravar_json(destino, [cab] + [{'V': '9999.0', 'D1N': local, 'D3N': 'março 2027'} for local in ('Brasil', 'Goiás')])
        return run

    def test_download_que_falha_no_meio_nao_troca_nada(self):
        antes = ibge.subprocess.run
        try:
            for defeito in ({'falha_em': '2119'}, {'lixo_em': '2119'}, {'falha_em': '1198'}):
                with tempfile.TemporaryDirectory() as d:
                    self.pasta_baixada(d)
                    velho = {'baixadoEm': '2027-02-10', 'api': ibge.url('48', fim='202702'), 'pedidoAte': '202702'}
                    gravar_json(os.path.join(d, 'baixado.json'), velho)
                    guardado = {n: ler_bytes(os.path.join(d, n)) for n in sorted(os.listdir(d))}
                    ibge.subprocess.run = self.curl_falso(**defeito)
                    with self.assertRaises(SystemExit) as e:
                        ibge.baixar(d, '202703', datetime.date(2027, 4, 2))
                    self.assertIn('Nada foi trocado', str(e.exception))
                    # a pasta ficou igual, byte a byte: nenhum arquivo novo, nenhum .parte, mesma data
                    self.assertEqual({n: ler_bytes(os.path.join(d, n)) for n in sorted(os.listdir(d))}, guardado)
                    out = ibge.arquivo(d)
                    self.assertEqual((out['ultimoMes'], out['fonte']['baixadoEm']), ('2027-02', '2027-02-10'))
        finally:
            ibge.subprocess.run = antes

    def test_download_inteiro_troca_os_quatro_e_grava_a_data(self):
        antes = ibge.subprocess.run
        try:
            with tempfile.TemporaryDirectory() as d:
                self.pasta_baixada(d)
                gravar_texto(os.path.join(d, 'v48.json.parte'), 'sobra de rodada interrompida')
                ibge.subprocess.run = self.curl_falso()
                info = ibge.baixar(d, '202703', datetime.date(2027, 4, 2))
                self.assertEqual((info['baixadoEm'], info['pedidoAte']), ('2027-04-02', '202703'))
                self.assertEqual(sorted(os.listdir(d)), ['baixado.json', 'v1198.json', 'v2119.json', 'v2120.json', 'v48.json'])
                out = ibge.arquivo(d)
                self.assertEqual((out['ultimoMes'], out['fonte']['baixadoEm']), ('2027-03', '2027-04-02'))
                self.assertEqual(out['serie']['GO'][0], [9999.0, 9999.0, 9999.0, 9999.0])
        finally:
            ibge.subprocess.run = antes

    def test_arquivo_gerado_leva_a_data_real_do_download(self):
        with tempfile.TemporaryDirectory() as d:
            self.pasta_baixada(d)
            gravar_json(os.path.join(d, 'baixado.json'), {'baixadoEm': '2027-03-07', 'api': ibge.url('48', fim='202703'), 'pedidoAte': '202703'})
            out = ibge.arquivo(d)
            self.assertEqual(out['fonte']['baixadoEm'], '2027-03-07')
            self.assertTrue(out['fonte']['api'].endswith('201601-202703/f/n'))
            self.assertEqual((out['ultimoMes'], out['meses'], out['ufs']), ('2027-02', ['2027-01', '2027-02'], ['GO']))
            self.assertEqual(out['serie']['GO'][1], [1001.0, 601.0, 401.0, 6.0])

    def test_pasta_antiga_sem_registro_usa_a_data_do_arquivo_baixado(self):
        with tempfile.TemporaryDirectory() as d:
            self.pasta_baixada(d)
            quando = datetime.datetime(2026, 12, 19, 12, 0).timestamp()
            os.utime(os.path.join(d, 'v48.json'), (quando, quando))
            out = ibge.arquivo(d)
            self.assertEqual(out['fonte']['baixadoEm'], '2026-12-19')
            self.assertTrue(out['fonte']['api'].endswith('201601-202702/f/n'))


def xlsx_minimo(caminho, linhas_xml, nome_aba='A'):
    """XLSX mínimo, feito à mão (zip + xml), para testar a leitura sem biblioteca externa."""
    ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    with zipfile.ZipFile(caminho, 'w') as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr('xl/workbook.xml', f'<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets><sheet name="{nome_aba}" sheetId="1" r:id="rId1"/></sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
        z.writestr('xl/worksheets/sheet1.xml', f'<worksheet xmlns="{ns}"><sheetData>{linhas_xml}</sheetData></worksheet>')
    return caminho


class Texto(unittest.TestCase):
    def test_xlsx_minimo_vira_texto_com_colunas(self):
        with tempfile.TemporaryDirectory() as d:
            f = xlsx_minimo(os.path.join(d, 'ok.xlsx'), '<row><c r="A1" t="inlineStr"><is><t>1.1</t></is></c><c r="C1"><v>10</v></c></row>'
                                                         '<row><c r="B2"><v>5</v></c></row>')
            self.assertEqual(texto.xlsx_texto(f), '=== ABA: A ===\n1.1 |  | 10\n | 5')

    def test_xlsx_celula_sem_endereco_usa_a_posicao(self):
        with tempfile.TemporaryDirectory() as d:
            f = xlsx_minimo(os.path.join(d, 'semr.xlsx'), '<row><c><v>1</v></c><c><v>2</v></c><c r="E1"><v>5</v></c><c><v>6</v></c></row>')
            self.assertEqual(texto.xlsx_texto(f).splitlines()[1], '1 | 2 |  |  | 5 | 6')
            (arq, txt, tipo), = texto.processar(f)
            self.assertEqual(tipo, 'xlsx')
            self.assertTrue(txt and os.path.getsize(txt) > 0)

    def test_xlsx_celula_perdida_em_coluna_distante_nao_gera_milhares_de_colunas(self):
        with tempfile.TemporaryDirectory() as d:
            f = xlsx_minimo(os.path.join(d, 'xfd.xlsx'), '<row><c r="A1"><v>1</v></c><c r="XFD1"><v>9</v></c></row>')
            self.assertEqual(texto.xlsx_texto(f).splitlines()[1], '1')

    def test_xlsx_barra_em_pe_dentro_da_celula_nao_vira_coluna(self):
        with tempfile.TemporaryDirectory() as d:
            f = xlsx_minimo(os.path.join(d, 'pipe.xlsx'), '<row><c r="A1" t="inlineStr"><is><t>ALVENARIA | COM BARRA</t></is></c><c r="B1"><v>2</v></c></row>', 'Orç | amento')
            self.assertEqual(texto.xlsx_texto(f), '=== ABA: Orç / amento ===\nALVENARIA / COM BARRA | 2')

    def test_xlsx_maior_que_o_limite_e_recusado_com_motivo(self):
        with tempfile.TemporaryDirectory() as d:
            f = xlsx_minimo(os.path.join(d, 'grande.xlsx'), '<row><c r="A1"><v>1</v></c></row>' * 50)
            antes = texto.LIMITE_DESCOMPACTADO
            texto.LIMITE_DESCOMPACTADO = 500
            try:
                with self.assertRaises(texto.ArquivoRecusado):
                    texto.xlsx_texto(f)
                (arq, txt, tipo), = texto.processar(f)
            finally:
                texto.LIMITE_DESCOMPACTADO = antes
            self.assertIsNone(txt)
            self.assertIn('recusado', tipo)
            self.assertIn('grande demais', tipo)

    def test_zip_com_caminho_para_fora_e_link_simbolico_e_recusado(self):
        with tempfile.TemporaryDirectory() as d:
            mal = os.path.join(d, 'mal.zip')
            with zipfile.ZipFile(mal, 'w') as z:
                z.writestr('dentro/ok.txt', 'ok')
                z.writestr('../fora.txt', 'fora')
                z.writestr('a/../../fora2.txt', 'fora')
                z.writestr('/tmp/esteira-teste-absoluto-nao-pode.txt', 'fora')
                link = zipfile.ZipInfo('link')
                link.external_attr = (0o120777 << 16)
                z.writestr(link, '/etc/hostname')
            destino = os.path.join(d, 'saida', 'x')
            os.makedirs(destino)
            texto.seguro_extrair_zip(mal, destino)
            achados = sorted(os.path.relpath(os.path.join(r, n), d) for r, _, ns in os.walk(d) for n in ns)
            self.assertEqual(achados, ['mal.zip', os.path.join('saida', 'x', 'dentro', 'ok.txt')])  # só o que fica dentro da pasta
            self.assertFalse(os.path.exists('/tmp/esteira-teste-absoluto-nao-pode.txt'))
            self.assertFalse(os.path.lexists(os.path.join(destino, 'link')))

    def test_zip_maior_que_o_limite_e_recusado(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, 'g.zip')
            with zipfile.ZipFile(f, 'w', zipfile.ZIP_DEFLATED) as z:
                z.writestr('a.txt', 'a' * 5000)
            antes = texto.LIMITE_DESCOMPACTADO
            texto.LIMITE_DESCOMPACTADO = 1000
            try:
                with self.assertRaises(texto.ArquivoRecusado):
                    texto.seguro_extrair_zip(f, d)
            finally:
                texto.LIMITE_DESCOMPACTADO = antes
            self.assertFalse(os.path.exists(os.path.join(d, 'a.txt')))


class Pncp(unittest.TestCase):
    ID = '18431155000148-1-000055_2026'

    def test_id_e_link(self):
        self.assertEqual(pncp.partes(self.ID), ('18431155000148', '2026', '55'))
        self.assertEqual(pncp.link(self.ID), 'https://pncp.gov.br/app/editais/18431155000148/2026/55')
        for ruim in ('abc', '../../etc/passwd', '18431155000148-1-000055_2026/..', '1843115500014-1-000055_2026', '18431155000148-2-000055_2026', ''):
            with self.assertRaises(ValueError):
                pncp.partes(ruim)

    def test_endereco_de_fora_so_https(self):
        self.assertEqual(pncp.endereco_seguro('https://pncp.gov.br/x?a=1'), 'https://pncp.gov.br/x?a=1')
        for ruim in ('file:///etc/hostname', '-V', '--output=/tmp/x', 'http://pncp.gov.br/x', 'https://a b', 'https://a\n-o x', '', None, 5):
            with self.assertRaises(ValueError, msg=repr(ruim)):
                pncp.endereco_seguro(ruim)
            with self.assertRaises(ValueError, msg=repr(ruim)):
                pncp._get(ruim)  # recusa antes de chamar o curl

    def test_curl_recebe_o_endereco_depois_de_dois_tracos(self):
        chamadas = []
        class R: returncode, stdout, stderr = 0, '200', ''
        antes = pncp.subprocess.run
        pncp.subprocess.run = lambda cmd, **k: chamadas.append(cmd) or R()
        try:
            pncp._get('https://pncp.gov.br/arquivo', '/tmp/nao-usado')
        finally:
            pncp.subprocess.run = antes
        cmd = chamadas[0]
        self.assertEqual(cmd[-2:], ['--', 'https://pncp.gov.br/arquivo'])
        self.assertEqual(cmd[cmd.index('--proto') + 1], '=https')
        self.assertEqual(cmd[cmd.index('--proto-redir') + 1], '=https')

    def baixar_com(self, d, respostas):
        """Roda pncp.baixar com a rede trocada por respostas combinadas: {endereço: (código, conteúdo ou erro)}."""
        arqs = [{'titulo': 'Planilha orçamentária.pdf', 'url': u} for u in respostas]
        pedidos = []
        def falso(url, destino=None, tentativas=3, pausa=2):
            pncp.endereco_seguro(url)
            if destino is None:
                return json.dumps(arqs if url.endswith('/arquivos') else {'valorTotalEstimado': 1.0})
            pedidos.append(url)
            codigo, corpo = respostas[url]
            if corpo is not None:
                with open(destino, 'wb') as f:
                    f.write(corpo)
            if codigo is None:
                raise RuntimeError('falhou: conexão caiu no meio')
            return codigo
        antes = pncp._get
        pncp._get = falso
        try:
            pasta, _, baixados = pncp.baixar(self.ID, d)
        finally:
            pncp._get = antes
        return pasta, baixados, pedidos

    def test_download_cortado_nao_e_reaproveitado(self):
        with tempfile.TemporaryDirectory() as d:
            u0, u1, u2 = 'https://pncp.gov.br/a0', 'https://pncp.gov.br/a1', 'https://pncp.gov.br/a2'
            pasta, baixados, _ = self.baixar_com(d, {u0: ('200', b'inteiro'), u1: (None, b'peda'), u2: ('404', b'<html>erro</html>')})
            self.assertEqual([b['arq'] for b in baixados], ['arq0'])
            self.assertEqual(sorted(n for n in os.listdir(pasta) if n.startswith('arq') and n != 'arquivos.json'), ['arq0'])  # nem pedaço, nem .parte
            falhas = ler_json(os.path.join(pasta, 'falhas.json'))
            self.assertEqual([(f['arq'], f['motivo'][:12]) for f in falhas], [('arq1', 'falhou: cone'), ('arq2', 'resposta 404')])
            # na rodada seguinte o que falhou é pedido de novo, e o que veio inteiro não
            pasta, baixados, pedidos = self.baixar_com(d, {u0: ('200', b'outro'), u1: ('200', b'agora inteiro'), u2: ('200', b'ok')})
            self.assertEqual(pedidos, [u1, u2])
            self.assertEqual(ler_bytes(os.path.join(pasta, 'arq1')), b'agora inteiro')
            self.assertEqual(ler_bytes(os.path.join(pasta, 'arq0')), b'inteiro')
            self.assertEqual(ler_json(os.path.join(pasta, 'falhas.json')), [])

    def test_endereco_estranho_vindo_da_api_fica_em_falhas_e_nao_e_baixado(self):
        with tempfile.TemporaryDirectory() as d:
            pasta, baixados, pedidos = self.baixar_com(d, {'file:///etc/hostname': ('200', b'x'), '-o/tmp/x': ('200', b'x')})
            self.assertEqual((baixados, pedidos), ([], []))
            self.assertEqual(len(ler_json(os.path.join(pasta, 'falhas.json'))), 2)

    def test_arquivo_maior_que_o_limite_e_apagado(self):
        with tempfile.TemporaryDirectory() as d:
            antes = pncp.LIMITE_ARQUIVO
            pncp.LIMITE_ARQUIVO = 10
            try:
                pasta, baixados, _ = self.baixar_com(d, {'https://pncp.gov.br/a0': ('200', b'x' * 11)})
            finally:
                pncp.LIMITE_ARQUIVO = antes
            self.assertEqual(baixados, [])
            self.assertFalse(os.path.exists(os.path.join(pasta, 'arq0')))


class Esteira(unittest.TestCase):
    def test_sem_indice_sinapi_o_erro_explica_o_que_fazer(self):
        antes = os.environ.pop('SINAPI_IDX', None)
        try:
            with self.assertRaises(esteira.FaltaIndice) as e:
                esteira.indice_sinapi()
            self.assertIn('SINAPI_IDX', str(e.exception))
            self.assertIn('docs/ESTEIRA.md', str(e.exception))
            os.environ['SINAPI_IDX'] = '/nao/existe/sinapi.json'
            with self.assertRaises(esteira.FaltaIndice) as e:
                esteira.indice_sinapi()
            self.assertIn('Não achei o índice SINAPI em "/nao/existe/sinapi.json"', str(e.exception))
            with tempfile.TemporaryDirectory() as d:
                ruim = os.path.join(d, 'x.json')
                gravar_texto(ruim, '{"outra": 1}')
                with self.assertRaises(esteira.FaltaIndice) as e:
                    esteira.indice_sinapi(ruim)
                self.assertIn('não é um índice SINAPI', str(e.exception))
                bom = os.path.join(d, 'sinapi.json')
                gravar_json(bom, {'composicoes': {'87471': {'desc': 'ALVENARIA', 'un': 'M2', 'grupo': 'Alvenaria'}},
                                  'insumos': {'1234': {'desc': 'TIJOLO', 'un': 'UN'}}})
                idx = esteira.indice_sinapi(bom)
                self.assertEqual(idx['1234'], {'grupo': 'INSUMO', 'desc': 'TIJOLO', 'un': 'UN', 'insumo': True})
        finally:
            os.environ.pop('SINAPI_IDX', None)
            if antes is not None:
                os.environ['SINAPI_IDX'] = antes

    def test_arquivo_sem_texto_fica_gravado_com_o_motivo(self):
        antes = esteira.texto.processar
        respostas = {'arq1': lambda p: [(p, p + '.txt', 'pdf')],
                     'arq2': lambda p: [(p, None, 'xlsx: recusado, planilha grande demais (limite 50 MB)')],
                     'arq3': lambda p: [(p, None, 'zip: erro BadZipFile')],
                     'arq4': lambda p: [(p, None, 'pdf')],
                     'arq5': lambda p: [(p, None, 'outro')]}
        chamados = []
        def falso(p):
            chamados.append(os.path.basename(p))
            r = respostas[os.path.basename(p)](p)
            for _, txt, _t in r:
                if txt:
                    gravar_texto(txt, 'texto')
            return r
        esteira.texto.processar = falso
        try:
            with tempfile.TemporaryDirectory() as d:
                for n in respostas:
                    gravar_texto(os.path.join(d, n), 'x')
                lista = esteira.converter_arquivos(d)
                self.assertEqual(lista, ler_json(os.path.join(d, 'arquivos-lidos.json')))
                por = {a['arquivo']: a for a in lista}
                self.assertEqual(por['arq1'], {'arquivo': 'arq1', 'tipo': 'pdf', 'virouTexto': True})
                self.assertEqual(por['arq2']['motivo'], 'recusado: planilha grande demais (limite 50 MB)')
                self.assertEqual(por['arq3']['motivo'], 'não abriu (erro BadZipFile)')
                self.assertIn('não saiu texto nenhum', por['arq4']['motivo'])
                self.assertEqual(por['arq5']['motivo'], 'tipo de arquivo que a esteira não lê')
                # rodar de novo: quem já virou texto não é refeito e continua na lista; os outros são tentados de novo
                chamados.clear()
                de_novo = esteira.converter_arquivos(d)
                self.assertEqual(chamados, ['arq2', 'arq3', 'arq4', 'arq5'])
                self.assertEqual(de_novo, lista)
        finally:
            esteira.texto.processar = antes

    def test_nenhum_caminho_de_pasta_temporaria_no_codigo(self):
        for f in glob.glob(os.path.join(INGESTAO, '*.py')):
            fonte = ler_texto(f)
            self.assertNotIn('scratchpad', fonte, f)
            self.assertIsNone(re.search(r"['\"]/tmp/", fonte), f)

    def test_juntar_identifica_pelo_id_quem_sai_da_razao_homologado(self):
        with tempfile.TemporaryDirectory() as d:
            ids = []
            for k in range(6):
                id_ = f'{k + 1:014d}-1-{k + 1:06d}_2026'
                ids.append(id_)
                os.makedirs(os.path.join(d, id_))
                reg = {'id': id_, 'opcao': 'casa', 'porMedidaAtualizado': 3000.0 + 50 * k if k < 5 else 13805.06,
                       'razaoHomologado': 0.9 if k < 5 else 0.3, 'fora': None, 'etapas': {'alvenaria': {'valor': 1.0, 'parte': 1.0}}, 'servicos': {}}
                gravar_json(os.path.join(d, id_, 'obra.json'), reg)
            # uma obra que já saiu por leitura: não entra no valor por medida, mas a razão dela (só PNCP) entra
            id_ = '00000000000007-1-000007_2026'
            os.makedirs(os.path.join(d, id_))
            gravar_json(os.path.join(d, id_, 'obra.json'), {'id': id_, 'opcao': 'casa', 'porMedidaAtualizado': None, 'razaoHomologado': 0.9,
                                                            'fora': 'sem planilha legível', 'etapas': {}, 'servicos': None})
            out = esteira.juntar('casa', d, os.path.join(d, 'saida.json'))
            h = out['homologadoSobreEstimado']
            self.assertEqual(h['fora'], {ids[5]: 'razão 0,30 abaixo de 0,90 (Q1 − 1,5×IQR)'})
            self.assertEqual(h['n'], 6)
            self.assertIn('inclusive as que saíram', h['explica'])
            self.assertEqual(out['porMedidaAtualizado']['fora'], {ids[5]: 'R$ por medida 13.805 acima de 3.375 (Q3 + 1,5×IQR)'})
            self.assertNotIn('e+', json.dumps(out))
            self.assertEqual(out['mesAtualizado'], analise.MES_MOTOR)


def planilha_caixa(caminho, sem_aba=None):
    """Planilha no formato da SINAPI_Referência da Caixa (abas ISD, CSD e Analítico), com 2 insumos e 2 composições inventados."""
    ns = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
    rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
    letras = lambda i: (letras(i // 26 - 1) if i >= 26 else '') + chr(65 + i % 26)
    def linha(n, celulas):
        xml = ''
        for i, v in enumerate(celulas):
            ref = f'{letras(i)}{n}'
            if v is None:
                continue
            if isinstance(v, tuple):
                xml += f'<c r="{ref}"><f>{v[0]}</f><v>0</v></c>'
            elif isinstance(v, str):
                xml += f'<c r="{ref}" t="inlineStr"><is><t>{v}</t></is></c>'
            else:
                xml += f'<c r="{ref}"><v>{v!r}</v></c>'
        return f'<row r="{n}">{xml}</row>'
    ufs = sinapi_indice.UFS
    link = lambda cod: (f'HYPERLINK("#"&amp;CELL("address",OFFSET(Analítico!$B$1,MATCH({cod},Analítico!$B:$B,0)-1,3)),{cod})',)
    isd = [linha(2, ['Mês de Referência', '02/2027']),
           linha(10, ['Classificação', 'Código do Insumo', 'Descrição do Insumo', 'Unidade', 'Origem de Preço'] + ufs),
           linha(11, ['MATERIAL', 1234.0, 'TIJOLO CERAMICO', 'UN', 'C'] + [1.0 + k / 100 for k in range(27)]),
           linha(12, ['MATERIAL', 370.0, 'AREIA MEDIA', 'M3', 'CR'] + [None, 72.84999999999999] + [100.0] * 25)]
    custos = lambda base: [x for k in range(27) for x in (base + k, 0.0017 if k == 2 else 0.0)]
    csd = [linha(3, ['Mês de Referência', '02/2027']),
           linha(9, [None, None, None, None] + [x for uf in ufs for x in (uf, None)]),
           linha(10, ['Grupo', 'Código da Composição', 'Descrição', 'Unidade'] + ['Custo (R$)', '%AS'] * 27),
           linha(11, ['Alvenaria de Vedação', link(87471), 'ALVENARIA DE VEDAÇÃO', 'M2'] + custos(50.0)),
           linha(12, ['Pisos', link(87620), 'CONTRAPISO', 'M2'] + custos(30.0))]
    ana = [linha(10, ['Grupo', 'Código da Composição', 'Tipo Item', 'Código do Item', 'Descrição', 'Unidade', 'Coeficiente', 'Situação']),
           linha(11, ['Alvenaria de Vedação', 87471.0, None, None, 'ALVENARIA DE VEDAÇÃO', 'M2', None, 'COM CUSTO']),
           linha(12, ['Alvenaria de Vedação', 87471.0, 'INSUMO', 1234.0, 'TIJOLO CERAMICO', 'UN', 27.5, 'COM PREÇO']),
           linha(13, ['Alvenaria de Vedação', 87471.0, 'COMPOSICAO', 87620.0, 'CONTRAPISO', 'M2', 0.1, 'COM CUSTO']),
           linha(14, ['Pisos', 87620.0, None, None, 'CONTRAPISO', 'M2', None, 'SEM CUSTO'])]
    folhas = [(n, x) for n, x in (('Menu', []), ('ISD', isd), ('CSD', csd), ('Analítico', ana)) if n != sem_aba]
    with zipfile.ZipFile(caminho, 'w') as z:
        z.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
        z.writestr('xl/workbook.xml', f'<workbook xmlns="{ns}" xmlns:r="{rel}"><sheets>'
                   + ''.join(f'<sheet name="{n}" sheetId="{i + 1}" r:id="rId{i + 1}"/>' for i, (n, _) in enumerate(folhas)) + '</sheets></workbook>')
        z.writestr('xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                   + ''.join(f'<Relationship Id="rId{i + 1}" Target="worksheets/sheet{i + 1}.xml"/>' for i in range(len(folhas))) + '</Relationships>')
        for i, (_, linhas_) in enumerate(folhas):
            z.writestr(f'xl/worksheets/sheet{i + 1}.xml', f'<worksheet xmlns="{ns}"><sheetData>{"".join(linhas_)}</sheetData></worksheet>')
    return caminho


class IndiceSinapi(unittest.TestCase):
    """O índice SINAPI completo sai da planilha oficial da Caixa por um script do pacote (ingestao/sinapi_indice.py)."""
    def test_le_insumos_composicoes_e_itens_da_planilha(self):
        with tempfile.TemporaryDirectory() as d:
            idx = sinapi_indice.montar(planilha_caixa(os.path.join(d, 'SINAPI_Referência_2027_02.xlsx')))
            self.assertEqual((idx['mes'], idx['ufs']), ('2027-02', sinapi_indice.UFS))
            self.assertEqual(sorted(idx['insumos']), ['1234', '370'])
            areia = idx['insumos']['370']
            self.assertEqual((areia['classe'], areia['desc'], areia['un'], areia['origem']), ('MATERIAL', 'AREIA MEDIA', 'M3', 'CR'))
            self.assertIsNone(areia['preco']['AC'])          # em branco na planilha = sem preço
            self.assertEqual(areia['preco']['AL'], 72.85)     # sem lixo de ponto flutuante
            c = idx['composicoes']['87471']                   # o código vem de dentro da fórmula de link
            self.assertEqual((c['grupo'], c['desc'], c['un'], c['sit']), ('Alvenaria de Vedação', 'ALVENARIA DE VEDAÇÃO', 'M2', 'COM CUSTO'))
            self.assertEqual((c['custo']['AC'], c['custo']['TO'], c['pctSP']['AM'], c['pctSP']['AC']), (50.0, 76.0, 0.0017, 0.0))
            self.assertEqual(c['itens'], [{'tipo': 'INSUMO', 'cod': '1234', 'desc': 'TIJOLO CERAMICO', 'un': 'UN', 'coef': 27.5, 'sit': 'COM PREÇO'},
                                          {'tipo': 'COMPOSICAO', 'cod': '87620', 'desc': 'CONTRAPISO', 'un': 'M2', 'coef': 0.1, 'sit': 'COM CUSTO'}])
            self.assertEqual((idx['composicoes']['87620']['itens'], idx['composicoes']['87620']['sit']), ([], 'SEM CUSTO'))
            # o que o script grava é o que a esteira lê
            saida = os.path.join(d, 'sinapi.json')
            gravar_json(saida, idx)
            lido = esteira.indice_sinapi(saida)
            self.assertEqual(lido['87471']['grupo'], 'Alvenaria de Vedação')
            self.assertEqual(lido['1234']['grupo'], 'INSUMO')
            self.assertEqual(sinapi_indice.diferencas(idx, ler_json(saida)), [])
            outro = ler_json(saida)
            outro['composicoes']['87471']['custo']['SP'] += 1
            self.assertEqual(len(sinapi_indice.diferencas(idx, outro)), 1)

    def test_planilha_errada_da_erro_em_portugues(self):
        with tempfile.TemporaryDirectory() as d:
            with self.assertRaises(sinapi_indice.PlanilhaInvalida) as e:
                sinapi_indice.montar(planilha_caixa(os.path.join(d, 'x_2027_02.xlsx'), sem_aba='CSD'))
            self.assertIn('não tem a aba "CSD"', str(e.exception))
            with self.assertRaises(sinapi_indice.PlanilhaInvalida) as e:
                sinapi_indice.montar(os.path.join(d, 'nao-existe.xlsx'))
            self.assertIn('Não achei a planilha', str(e.exception))
            lixo = os.path.join(d, 'lixo.xlsx')
            gravar_texto(lixo, 'isto não é planilha')
            with self.assertRaises(sinapi_indice.PlanilhaInvalida):
                sinapi_indice.montar(lixo)


class Documento(unittest.TestCase):
    """docs/ESTEIRA.md não pode afirmar o que o dado gravado não mostra."""
    def setUp(self):
        self.doc = ler_texto(os.path.join(AQUI, '..', 'docs', 'ESTEIRA.md'))
        self.dado = ler_json(os.path.join(AQUI, '..', 'dados', 'esteira-casa.json'))

    def test_exemplo_de_bdi_declarado_igual_ao_medido_existe_no_dado(self):
        m = re.search(r'Exemplo: (.+?) \(([A-Z]{2})\) declara ([\d,]+)% no cabeçalho, e a esteira mediu ([\d,]+)% em (\d+) linhas', self.doc)
        self.assertIsNotNone(m, 'a doc precisa trazer o exemplo no formato combinado')
        obra = next(o for o in self.dado['obras'] if o['municipio'] == m.group(1) and o['uf'] == m.group(2))
        self.assertEqual(obra['bdi']['declarado'], float(m.group(3).replace(',', '.')))
        self.assertEqual(obra['bdi']['medido'], float(m.group(4).replace(',', '.')))
        self.assertEqual(obra['bdi']['medidoEmLinhas'], int(m.group(5)))

    def test_doc_nao_fixa_numero_de_servicos_diferente_do_dado(self):
        for n in re.findall(r'(\d+) serviços SINAPI', self.doc):
            self.assertEqual(int(n), len(self.dado['servicos']))

    def test_tabela_de_valor_por_m2_bate_com_o_dado(self):
        p = self.dado['porMedidaAtualizado']
        mil = lambda v: f'{round(v):,}'.replace(',', '.')
        self.assertIn(f'| mediana | {mil(p["mediana"])} |', self.doc)
        self.assertIn(f'| Q1 – Q3 | {mil(p["q1"])} – {mil(p["q3"])} |', self.doc)
        self.assertIn(f'| mín – máx | {mil(p["min"])} – {mil(p["max"])} |', self.doc)


if __name__ == '__main__':
    unittest.main()
