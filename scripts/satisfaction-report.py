"""Convert the aggregate DOCX to inert blocks. Keep inputs and outputs outside Git."""
import base64
import hashlib
import json
import re
import sys
from pathlib import Path
from docx import Document
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

def extract(source):
    doc = Document(source)
    blocks = []
    headings = {'Title': 'title', 'Heading 1': 'h2', 'Heading 2': 'h3', 'Caption': 'caption'}
    for node in doc.element.body.iterchildren():
        if node.tag == qn('w:tbl'):
            table = Table(node, doc)
            blocks.append({'type': 'table', 'rows': [[c.text.strip() for c in r.cells] for r in table.rows]})
        elif node.tag == qn('w:p'):
            p = Paragraph(node, doc)
            if p.text.strip():
                kind = headings.get(p.style.name, 'p')
                if kind == 'h3' and re.match(r'^\d+\. ', p.text):
                    kind = 'h2'
                blocks.append({'type': kind, 'text': p.text.strip()})
            for img in node.xpath('.//a:blip'):
                blob = doc.part.related_parts[img.get(qn('r:embed'))].blob
                if not blob.startswith(b'\x89PNG\r\n\x1a\n'):
                    raise ValueError('Gráfico fora do formato PNG')
                blocks.append({'type': 'chart', 'png': base64.b64encode(blob).decode('ascii')})
    if not blocks or not any(b['type'] == 'title' for b in blocks):
        raise ValueError('Relatório sem título')
    return blocks

if __name__ == '__main__':
    source, period, dest = Path(sys.argv[1]), sys.argv[2], Path(sys.argv[3])
    if not re.fullmatch(r'20\d{2}-[12]', period):
        raise ValueError('Use AAAA-1 ou AAAA-2')
    blocks = extract(source)
    body = json.dumps(blocks, ensure_ascii=False, separators=(',', ':'))
    if len(body.encode()) > 900000:
        raise ValueError('Documento acima do limite')
    digest = hashlib.sha256(body.encode()).hexdigest()
    dest.write_text(json.dumps(dict(period=period, revision=digest, body=body), ensure_ascii=False), encoding='utf-8')
    print(period, digest, len(blocks), 'blocos', sum(b['type']=='chart' for b in blocks), 'gráficos', sum(b['type']=='table' for b in blocks), 'tabelas')
