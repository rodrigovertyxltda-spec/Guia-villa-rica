# Captura de licitações no PNCP (Portal Nacional de Contratações Públicas).
# Só leitura, API pública, sem conta. Tudo que baixa vai para a pasta da própria licitação,
# e o arquivo baixado é tratado como dado (nunca executado).
# Uso:
#   python3 -I ingestao/pncp.py buscar "<termos>" [paginas]      -> lista JSON (id, órgão, uf, objeto, valor)
#   python3 -I ingestao/pncp.py baixar <id> <pasta-base> [filtro] -> compra.json, arquivos.json e os arquivos
# id = "<cnpj>-1-<seq>_<ano>" (o mesmo formato de dados/obras-reais-casas.json)
import json, os, re, subprocess, sys, time, urllib.parse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from arquivos import gravar_json

BASE = 'https://www.pncp.gov.br'  # sem "www." o certificado do servidor não confere
LIMITE_ARQUIVO = 80_000_000


def endereco_seguro(url):
    """O endereço vem da resposta da API (dado de fora). Só vale https://, sem espaço nem caractere de controle.
    Assim um valor começando com "-" não vira opção do curl e "file://" não copia arquivo deste computador."""
    if not isinstance(url, str) or not re.fullmatch(r'https://[^\s\x00-\x1f]+', url):
        raise ValueError(f'endereço recusado (só https): {str(url)[:120]!r}')
    return url


def _get(url, destino=None, tentativas=3, pausa=2):
    endereco_seguro(url)
    for t in range(tentativas):
        cmd = ['curl', '-sS', '-L', '--proto', '=https', '--proto-redir', '=https', '--max-time', '180', '--max-filesize', str(LIMITE_ARQUIVO)]
        if destino:
            cmd += ['-o', destino, '-w', '%{http_code}']
        r = subprocess.run(cmd + ['--', url], capture_output=True, text=True)  # "--": depois dele nada é opção
        if r.returncode == 0:
            return r.stdout
        time.sleep(pausa * (t + 1))
    raise RuntimeError(f'falhou: {url}: {r.stderr.strip()[:200]}')


def partes(id_):
    m = re.fullmatch(r'(\d{14})-1-0*(\d+)_(\d{4})', id_)
    if not m:
        raise ValueError(f'id inválido: {id_}')
    return m.group(1), m.group(3), m.group(2)


def link(id_):
    cnpj, ano, seq = partes(id_)
    return f'https://pncp.gov.br/app/editais/{cnpj}/{ano}/{seq}'


def buscar(termos, paginas=1, tam=50):
    out = []
    for p in range(1, paginas + 1):
        q = urllib.parse.quote(termos)
        txt = _get(f'{BASE}/api/search/?q={q}&tipos_documento=edital&ordenacao=relevancia&pagina={p}&tam_pagina={tam}')
        itens = json.loads(txt).get('items', [])
        for i in itens:
            out.append({'id': f"{i['orgao_cnpj']}-1-{int(i['numero_sequencial']):06d}_{i['ano']}",
                        'orgao': i.get('orgao_nome'), 'municipio': i.get('municipio_nome'), 'uf': i.get('uf'),
                        'objeto': (i.get('description') or '')[:300], 'valorGlobal': i.get('valor_global'),
                        'publicadoEm': (i.get('data_publicacao_pncp') or '')[:10], 'situacao': i.get('situacao_nome')})
        if len(itens) < tam:
            break
    return out


def compra(id_):
    cnpj, ano, seq = partes(id_)
    return json.loads(_get(f'{BASE}/api/consulta/v1/orgaos/{cnpj}/compras/{ano}/{seq}'))


def arquivos(id_):
    cnpj, ano, seq = partes(id_)
    return json.loads(_get(f'{BASE}/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{seq}/arquivos'))


INTERESSA = re.compile(r'planilha|or[cç]ament|quantitativ|memorial|descritivo|arquitet|planta|projeto|anexo|\bPO\b|termo de refer|\.(xlsx?|ods|zip|rar|pdf)$', re.I)
NAO = re.compile(r'\bata\b|homolog|adjudic|minuta|declara|impugna|esclarec|recurso|aviso|publica[cç]', re.I)


def baixar(id_, pasta_base, filtro=INTERESSA):
    pasta = os.path.join(pasta_base, id_)
    os.makedirs(pasta, exist_ok=True)
    c = compra(id_)
    gravar_json(os.path.join(pasta, 'compra.json'), c, indent=1)
    arqs = arquivos(id_)
    gravar_json(os.path.join(pasta, 'arquivos.json'), arqs, indent=1)
    baixados, falhas = [], []
    for i, a in enumerate(arqs):
        titulo = a.get('titulo') or ''
        if not filtro.search(titulo) or NAO.search(titulo):
            continue
        destino = os.path.join(pasta, f'arq{i}')
        if not os.path.exists(destino):
            # baixa para "arqN.parte" e só vira "arqN" quando veio inteiro (resposta 200 e dentro do limite):
            # download cortado no meio nunca é reaproveitado como arquivo inteiro na rodada seguinte
            parte = destino + '.parte'
            motivo = None
            try:
                codigo = _get(a.get('url'), parte)
                if codigo != '200':
                    motivo = f'resposta {codigo}'
                elif not os.path.exists(parte):
                    motivo = 'nada foi gravado'
                elif os.path.getsize(parte) > LIMITE_ARQUIVO:
                    motivo = f'arquivo maior que o limite de {LIMITE_ARQUIVO // 1_000_000} MB'
            except (RuntimeError, ValueError) as e:
                motivo = str(e)[:200]
            if motivo:
                if os.path.exists(parte):
                    os.remove(parte)
                falhas.append({'arq': f'arq{i}', 'titulo': titulo, 'url': a.get('url'), 'motivo': motivo})
                continue
            os.replace(parte, destino)
        baixados.append({'arq': f'arq{i}', 'titulo': titulo, 'url': a['url']})
    gravar_json(os.path.join(pasta, 'baixados.json'), baixados, indent=1)
    # o que não veio fica escrito (anexo que falhou não some sem aviso)
    gravar_json(os.path.join(pasta, 'falhas.json'), falhas, indent=1)
    return pasta, c, baixados


def resumo_compra(c):
    """Campos que importam da compra, com nomes estáveis."""
    u = c.get('unidadeOrgao') or {}
    return {'orgao': (c.get('orgaoEntidade') or {}).get('razaoSocial'), 'municipio': u.get('municipioNome'),
            'uf': u.get('ufSigla'), 'objeto': c.get('objetoCompra'), 'valorEstimado': c.get('valorTotalEstimado'),
            'valorHomologado': c.get('valorTotalHomologado'), 'situacao': c.get('situacaoCompraNome'),
            'publicadoEm': (c.get('dataPublicacaoPncp') or '')[:10], 'modalidade': c.get('modalidadeNome')}


if __name__ == '__main__':
    if sys.argv[1] == 'buscar':
        print(json.dumps(buscar(sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1), ensure_ascii=False, indent=1))
    elif sys.argv[1] == 'baixar':
        pasta, c, b = baixar(sys.argv[2], sys.argv[3])
        print(json.dumps({'pasta': pasta, **resumo_compra(c), 'arquivos': b}, ensure_ascii=False, indent=1))
