"""Render an uploaded DOCX through the locally installed Microsoft Word."""
import os
import subprocess
import tempfile
import threading
from pathlib import Path
from template_parser import parse_template

RENDER_LOCK = threading.Lock()


def render_pdf(data):
    if os.name != 'nt':
        raise ValueError('原版分页预览需要在 Windows 上安装 Microsoft Word；可继续使用原文预览。')
    if parse_template(data)['kind'] != 'word':
        raise ValueError('原版分页预览仅支持 DOCX。')
    if not RENDER_LOCK.acquire(blocking=False):
        raise ValueError('另一个文档正在生成分页预览，请稍后重试。')
    try:
        with tempfile.TemporaryDirectory(prefix='bid-preview-') as directory:
            source = Path(directory) / 'source.docx'
            output = Path(directory) / 'preview.pdf'
            source.write_bytes(data)
            try:
                result = subprocess.run(
                    ['powershell.exe', '-NoProfile', '-NonInteractive', '-File',
                     str(Path(__file__).with_name('render_word.ps1')), str(source), str(output)],
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=120,
                    creationflags=subprocess.CREATE_NO_WINDOW)
            except subprocess.TimeoutExpired:
                raise ValueError('Word 分页预览超时，请先使用原文预览。')
            if result.returncode or not output.exists():
                raise ValueError('Word 分页预览失败，请确认本机 Microsoft Word 已安装并可正常打开文档。')
            return output.read_bytes()
    finally:
        RENDER_LOCK.release()
