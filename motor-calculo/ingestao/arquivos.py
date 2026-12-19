# Leitura e gravação de arquivo fechando o arquivo na hora (nada fica aberto nem gravado pela metade em silêncio).
import json


def ler_json(caminho):
    with open(caminho, encoding='utf-8') as f:
        return json.load(f)


def gravar_json(caminho, obj, **opcoes):
    opcoes.setdefault('ensure_ascii', False)
    with open(caminho, 'w', encoding='utf-8') as f:
        json.dump(obj, f, **opcoes)


def ler_texto(caminho):
    with open(caminho, encoding='utf-8', errors='replace') as f:
        return f.read()
