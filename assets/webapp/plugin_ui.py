"""Backend helpers for the dsh-technical-bid plugin web console."""
import json
import os
import sqlite3
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent
PLUGIN_ROOT = Path(os.environ.get('TECHBID_ASSET_ROOT') or (ROOT.parent / 'technical-bid'))
PREFLIGHT = PLUGIN_ROOT / 'engine' / 'preflight'
EVIDENCE = PLUGIN_ROOT / 'references' / '检索图谱' / '.data' / 'evidence.sqlite3'


def safe_path(relative):
    if not relative:
        raise ValueError('缺少路径')
    target = (PLUGIN_ROOT / unquote(relative)).resolve()
    if not str(target).startswith(str(PLUGIN_ROOT.resolve()) + os.sep):
        raise ValueError('路径超出插件目录')
    if not target.is_file():
        raise ValueError('文件不存在')
    return target


def list_assets():
    items = []
    for path in sorted(PLUGIN_ROOT.rglob('*')):
        if not path.is_file():
            continue
        relative = path.relative_to(PLUGIN_ROOT).as_posix()
        items.append({'path': relative, 'name': path.name, 'size': path.stat().st_size,
                      'text': path.suffix.lower() in ('.md', '.py', '.yml', '.json', '.txt', '.ps1')})
    return {'root': PLUGIN_ROOT.name, 'files': items}


def read_asset(relative, max_chars=200000):
    path = safe_path(relative)
    content = path.read_text(encoding='utf-8', errors='replace')
    return {'path': relative, 'content': content[:max_chars], 'truncated': len(content) > max_chars}


def evidence_summary():
    if not EVIDENCE.exists():
        return {'tables': [], 'error': '证据库文件不存在'}
    connection = sqlite3.connect('file:{}?mode=ro'.format(EVIDENCE.as_posix()), uri=True)
    try:
        names = [row[0] for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")]
        tables = []
        for name in names[:40]:
            count = connection.execute('SELECT COUNT(*) FROM "{}"'.format(name.replace('"', '""'))).fetchone()[0]
            columns = [row[1] for row in connection.execute('PRAGMA table_info("{}")'.format(name.replace('"', '""')))]
            sample = []
            for row in connection.execute('SELECT * FROM "{}" LIMIT 5'.format(name.replace('"', '""'))):
                sample.append([str(value)[:160] if value is not None else '' for value in row])
            tables.append({'name': name, 'count': count, 'columns': columns, 'sample': sample})
        return {'tables': tables}
    finally:
        connection.close()


def run_plan_dates(open_date, days, nodes):
    script = PREFLIGHT / 'plan_dates.py'
    args = [sys.executable, str(script), '--open', str(open_date)]
    if days:
        args += ['--days', str(days)]
    if nodes:
        args += ['--nodes', str(nodes)]
    result = subprocess.run(args, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=30)
    return {'code': result.returncode,
            'output': (result.stdout or '') + (('\n[stderr]\n' + result.stderr) if result.stderr else '')}
