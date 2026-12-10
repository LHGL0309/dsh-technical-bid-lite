# coding: utf-8
"""统一入口：SQLite倒排索引检索，兼容空格分隔的关键词。随 dsh-technical-bid 插件分发。"""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from 技术标检索引擎 import main

if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    main()
