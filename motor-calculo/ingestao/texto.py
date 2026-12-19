# Transforma os arquivos baixados de uma licitação em texto, um .txt ao lado de cada arquivo.
#   PDF                 -> pdftotext -layout (mantém as colunas da planilha)
#   XLSX                -> leitura direta (zip + xml, sem biblioteca externa), todas as abas, colunas separadas por " | "
#   XLS, ODS, ODT, DOC  -> LibreOffice converte para XLSX/PDF e depois o caminho acima
#   ZIP, RAR            -> abre numa subpasta própria (com trava contra caminho para fora) e trata cada arquivo
# O arquivo baixado é só dado: nada aqui executa conteúdo dele.
# Uso: python3 -I ingestao/texto.py <pasta-da-licitação>
import os, re, shutil, subprocess, sys, zipfile
import xml.etree.ElementTree as ET

NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
LIMITE_DESCOMPACTADO = 400_000_000


def tipo(caminho):
    r = subprocess.run(['file', '-b', caminho], capture_output=True, text=True).stdout
    if r.startswith('PDF'): return 'pdf'
    if 'Microsoft Excel 2007' in r or 'Microsoft OOXML' in r: return 'xlsx'
    if 'Zip archive' in r:
        try:
            nomes = zipfile.ZipFile(caminho).namelist()
        except zipfile.BadZipFile:
            return 'outro'
        if '[Content_Types].xml' in nomes and any(n.startswith('xl/') for n in nomes): return 'xlsx'
        if 'mimetype' in nomes: return 'odf'
        return 'zip'
    if 'RAR archive' in r: return 'rar'
    if 'Composite Document File' in r or 'CDFV2' in r: return 'ole'  # xls ou doc antigos
    if 'OpenDocument' in r: return 'odf'
    if r.startswith(('ASCII', 'UTF-8', 'ISO-8859', 'CSV')): return 'texto'
    return 'outro'


def col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group():
        n = n * 26 + ord(ch) - 64
    return n - 1


def xlsx_texto(caminho):
    z = zipfile.ZipFile(caminho)
    comp = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            comp.append(''.join(t.text or '' for t in si.iter(f'{{{NS["m"]}}}t')))
    wb = ET.fromstring(z.read('xl/workbook.xml'))
    nomes = [s.get('name') for s in wb.find('m:sheets', NS)]
    rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
    alvo = {r.get('Id'): r.get('Target') for r in rels}
    ids = [s.get('{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id') for s in wb.find('m:sheets', NS)]
    saida = []
    for nome, rid in zip(nomes, ids):
        t = alvo[rid].lstrip('/')
        t = t if t.startswith('xl/') else 'xl/' + t
        saida.append(f'=== ABA: {nome} ===')
        for row in ET.fromstring(z.read(t)).iter(f'{{{NS["m"]}}}row'):
            celulas = {}
            for c in row.findall('m:c', NS):
                v = c.find('m:v', NS)
                if c.get('t') == 's' and v is not None:
                    val = comp[int(v.text)]
                elif c.get('t') == 'inlineStr':
                    val = ''.join(x.text or '' for x in c.iter(f'{{{NS["m"]}}}t'))
                else:
                    val = v.text if v is not None else ''
                if val not in ('', None):
                    celulas[col(c.get('r'))] = re.sub(r'\s+', ' ', str(val)).strip()
            if celulas:
                saida.append(' | '.join(celulas.get(i, '') for i in range(max(celulas) + 1)))
    return '\n'.join(saida)


def seguro_extrair_zip(caminho, destino):
    z = zipfile.ZipFile(caminho)
    total = sum(i.file_size for i in z.infolist())
    if total > LIMITE_DESCOMPACTADO:
        raise RuntimeError('zip grande demais')
    raiz = os.path.realpath(destino)
    for i in z.infolist():
        if not i.flag_bits & 0x800:  # nome sem marca de UTF-8: zip feito no Windows em português (cp850)
            try:
                i.filename = i.filename.encode('cp437').decode('cp850')
            except UnicodeError:
                pass
        alvo = os.path.realpath(os.path.join(destino, i.filename))
        if not alvo.startswith(raiz + os.sep) or (i.external_attr >> 16) & 0o170000 == 0o120000:
            continue  # caminho para fora ou link simbólico: ignora
        if i.is_dir():
            os.makedirs(alvo, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(alvo), exist_ok=True)
        with z.open(i) as src, open(alvo, 'wb') as dst:
            shutil.copyfileobj(src, dst)


def converter_libreoffice(caminho, formato, pasta):
    subprocess.run(['libreoffice', '--headless', '--norestore', '--convert-to', formato, '--outdir', pasta, caminho],
                   capture_output=True, timeout=240)
    base = os.path.splitext(os.path.basename(caminho))[0]
    novo = os.path.join(pasta, f'{base}.{formato}')
    return novo if os.path.exists(novo) else None


def processar(caminho, nivel=0):
    """Devolve lista de (arquivo, .txt gerado, tipo)."""
    if caminho.endswith('.txt') or os.path.isdir(caminho):
        return []
    t = tipo(caminho)
    txt = caminho + '.txt'
    feitos = []
    try:
        if t == 'pdf':
            subprocess.run(['pdftotext', '-layout', caminho, txt], capture_output=True, timeout=240)
        elif t == 'xlsx':
            open(txt, 'w').write(xlsx_texto(caminho))
        elif t in ('ole', 'odf'):
            pasta = caminho + '.conv'
            os.makedirs(pasta, exist_ok=True)
            novo = converter_libreoffice(caminho, 'xlsx', pasta)
            if novo and tipo(novo) == 'xlsx':
                open(txt, 'w').write(xlsx_texto(novo))
            else:
                novo = converter_libreoffice(caminho, 'pdf', pasta)
                if novo:
                    subprocess.run(['pdftotext', '-layout', novo, txt], capture_output=True, timeout=240)
        elif t in ('zip', 'rar') and nivel < 2:
            pasta = caminho + '.d'
            os.makedirs(pasta, exist_ok=True)
            if t == 'zip':
                seguro_extrair_zip(caminho, pasta)
            else:
                subprocess.run(['unar', '-q', '-f', '-no-directory', '-o', pasta, caminho], capture_output=True, timeout=240)
            for raiz, _, nomes in os.walk(pasta):
                for n in nomes:
                    p = os.path.join(raiz, n)
                    if os.path.islink(p) or not os.path.realpath(p).startswith(os.path.realpath(pasta)):
                        continue
                    feitos += processar(p, nivel + 1)
            return feitos
        elif t == 'texto':
            shutil.copyfile(caminho, txt)
    except Exception as e:  # arquivo ruim não derruba a esteira: fica registrado
        return [(caminho, None, f'{t}: erro {type(e).__name__}')]
    ok = os.path.exists(txt) and os.path.getsize(txt) > 0
    return [(caminho, txt if ok else None, t)]


if __name__ == '__main__':
    pasta = sys.argv[1]
    for n in sorted(os.listdir(pasta)):
        if re.fullmatch(r'arq\d+', n):
            for arq, txt, t in processar(os.path.join(pasta, n)):
                tam = os.path.getsize(txt) if txt else 0
                print(f'{t:6} {tam:9} {os.path.relpath(arq, pasta)}')
