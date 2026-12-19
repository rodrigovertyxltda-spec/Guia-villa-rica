# Testes da esteira de ingestão com dados SINTÉTICOS (nada baixado da internet).
# Rodar: python3 -I -m unittest discover -s teste -p '*_test.py'
import os, sys, unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ingestao'))
import analise, fragmentar, ibge, planilha  # noqa: E402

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


class Fragmentar(unittest.TestCase):
    def test_etapas(self):
        casos = {
            'ESCAVAÇÃO MANUAL DE VALA': 'fundacao', 'ARMAÇÃO DE SAPATA': 'estrutura', 'TABEIRA DE MADEIRA': 'cobertura',
            'CARGA E DESCARGA DE ENTULHO': 'preliminares', 'DPS 20KA': 'eletrica', 'ADAPTADOR PVC SOLDÁVEL': 'hidraulica',
            'CALÇADA EM CONCRETO': 'externos', 'CONTRAPISO 3CM': 'piso', 'XYZ SEM SENTIDO': 'outros',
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


if __name__ == '__main__':
    unittest.main()
