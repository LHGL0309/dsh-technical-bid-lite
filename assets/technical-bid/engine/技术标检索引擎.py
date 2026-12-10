# coding: utf-8
"""本地技术标证据检索。结构和倒排索引均可从原件重建。"""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import time
import zipfile
import xml.etree.ElementTree as ET

# 图谱根目录随插件走：默认取同级 references/检索图谱，可用 --root 或环境变量 JSB_ROOT 覆盖。
VAULT = Path(__file__).resolve().parents[1] / 'references'
ROOT = VAULT / '检索图谱'
DATA = ROOT / '.data'
DB = DATA / 'evidence.sqlite3'
if os.environ.get('JSB_ROOT'):
    ROOT = Path(os.environ['JSB_ROOT']).resolve()
    DATA = ROOT / '.data'
    DB = DATA / 'evidence.sqlite3'
TASKS = {
    'T01': ('沟槽开挖与支护', ['沟槽开挖', '沟槽支护', '基坑支护', '钢板桩', '放坡开挖']),
    'T02': ('降水与排水', ['降排水', '基坑降水', '井点降水', '明沟排水', '集水井', '施工排水']),
    'T03': ('管道敷设与接口', ['管道安装', '管道敷设', '管道基础', '热熔连接', '承插接口', '电熔连接']),
    'T04': ('管道试验与验收', ['闭水试验', '严密性试验', '水压试验', '管道试压', '通水试验']),
    'T05': ('道路基层与面层', ['水泥稳定', '沥青混凝土', '沥青摊铺', '路基压实', '路面恢复', '道路恢复']),
    'T06': ('钢筋模板与混凝土', ['钢筋工程', '钢筋绑扎', '模板工程', '模板支撑', '混凝土浇筑', '混凝土养护']),
    'T07': ('砌筑防水与装修', ['砌体工程', '砌筑工程', '防水施工', '防水工程', '装饰装修', '抹灰工程']),
    'T08': ('电气与设备安装', ['电缆敷设', '电气安装', '设备安装', '配电箱', '接地装置']),
    'T09': ('施工部署与现场布置', ['施工部署', '总体部署', '施工总平面', '施工平面布置', '施工组织安排']),
    'T10': ('工期与资源配置', ['工期保证', '进度计划', '进度控制', '劳动力计划', '机械设备配置', '资源配置']),
    'T11': ('质量控制与检验', ['质量保证', '质量控制', '质量管理', '隐蔽验收', '检验批', '质量检验']),
    'T12': ('安全文明与应急', ['安全生产', '安全管理', '文明施工', '应急预案', '应急处置', '安全防护']),
    'T13': ('既有设施与交通组织', ['地下管线保护', '既有管线', '管线保护', '交通疏解', '交通导改', '交通组织']),
    'T14': ('季节施工与环境保护', ['雨季施工', '冬季施工', '高温施工', '扬尘控制', '环境保护', '噪声控制']),
    'T15': ('顶管与非开挖', ['泥水平衡顶管', '顶管施工', '顶进施工', '工作井', '非开挖']),
    'T16': ('桩基与地基处理', ['冲击成孔', '灌注桩', '清孔', '水下混凝土', '地基处理']),
    'T17': ('幕墙与门窗', ['幕墙', '淋水试验', '淋水检测', '门窗安装', '玻璃安装']),
    'T18': ('室外景观与附属设施', ['调蓄池', 'PP模块', '景观绿化', '游步道', '栈道', '室外配套']),
}
OBJECTS = {
    'O01': '排水与污水工程', 'O02': '给水工程', 'O03': '道路工程', 'O04': '电力管沟工程',
    'O05': '建筑装修与改造', 'O06': '住宅与安置建筑', 'O07': '公共与产业建筑',
    'O08': '复合或范围待核验',
    'O09': '室外景观与附属工程',
}

# 2026-11-13读取相应PDF第1页的项目范围，作为检索分类依据。
VERIFIED_OBJECTS = {
    '双龙老旧工业园区': ('O09', 'PDF第1页：室外管网、景观绿化及室外水电'),
    '武阳': ('O09', 'PDF第1页：游步道、栈道与节点景观提升'),
    '04-B-60b': ('O07', 'PDF第1页：物流仓储用房'),
    '慈城古县城公共厕所': ('O05', 'PDF第1页：室内装修和外立面改造'),
    '霓潮海驿': ('O07', 'PDF第1页：建筑主体及附属配套'),
}

def now():
    return datetime.now(timezone(timedelta(hours=8))).isoformat(timespec='seconds')

def digest(value):
    return hashlib.sha256(value.encode('utf-8')).hexdigest()[:12]

def compact(text):
    return re.sub(r'\s+', '', text).lower()

def tokens(text):
    result = []
    for word in re.findall(r'[\u3400-\u9fff]+|[a-z0-9]+', text.lower()):
        if re.match(r'[\u3400-\u9fff]', word):
            result.extend(word[i:i+2] for i in range(len(word)-1))
            if len(word) == 1: result.append(word)
        else: result.append(word)
    return result

def object_for(name):
    # 检索分组，不是投标资质认定。含糊的项目不强塞进房建或市政。
    for key, (oid, reason) in VERIFIED_OBJECTS.items():
        if key in name: return oid
    if any(k in name for k in ['附属工程', '整村提升', '058号', '公共厕所']): return 'O08'
    if any(k in name for k in ['排水', '污水', '雨污', '尾水', '净水']): return 'O01'
    if '给水' in name: return 'O02'
    if any(k in name for k in ['电力', '电缆管沟']): return 'O04'
    if any(k in name for k in ['道路', '路网', '五号路', '海风路']): return 'O03'
    if any(k in name for k in ['装修', '健身馆']): return 'O05'
    if any(k in name for k in ['宿舍', '安置', '解困房']): return 'O06'
    return 'O07'

def project_name(folder):
    return folder.split('+', 1)[-1].strip()

def write(relative, content):
    p = ROOT / relative
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(content, encoding='utf-8')

def wikilink(path, label=None):
    return '[[' + path + ('|' + label if label else '') + ']]'

def path_for(kind, key, title):
    return '检索图谱/' + kind + '/' + key + ' ' + title + '.md'

def build():
    from pypdf import PdfReader
    DATA.mkdir(parents=True, exist_ok=True)
    temporary = DATA / 'evidence.next.sqlite3'
    if temporary.exists(): temporary.unlink()
    con = sqlite3.connect(str(temporary))
    con.executescript('''
    CREATE TABLE projects(id TEXT PRIMARY KEY, name TEXT, object_id TEXT, note TEXT, folders TEXT);
    CREATE TABLE sources(id TEXT PRIMARY KEY, project_id TEXT, path TEXT, aliases TEXT, sha256 TEXT,
      size INTEGER, mtime_ns INTEGER, kind TEXT, pages INTEGER, status TEXT, note TEXT);
    CREATE TABLE chunks(id TEXT PRIMARY KEY, source_id TEXT, project_id TEXT, page INTEGER,
      ordinal INTEGER, heading TEXT, text TEXT, normalized TEXT, is_toc INTEGER, note TEXT);
    CREATE TABLE task_hits(task_id TEXT, chunk_id TEXT, terms TEXT, strength INTEGER);
    CREATE INDEX hits_task ON task_hits(task_id);
    CREATE INDEX chunks_source ON chunks(source_id);
    CREATE INDEX chunks_project ON chunks(project_id);
    CREATE VIRTUAL TABLE search USING fts5(chunk_id UNINDEXED, body, tokenize='unicode61');
    CREATE TABLE metadata(key TEXT PRIMARY KEY, value TEXT);
    ''')
    excluded = {'.obsidian', '_deck', '分类图谱', '检索图谱'}
    folders = sorted(p for p in VAULT.iterdir() if p.is_dir() and p.name not in excluded and '+' in p.name)
    projects, sources, chunks, pending, by_hash = {}, {}, [], [], {}
    for folder in folders:
        name = project_name(folder.name); pid = 'P' + digest(name)
        if pid not in projects:
            oid = object_for(name)
            projects[pid] = {'id':pid, 'name':name, 'object_id':oid, 'folders':[], 'note':path_for('02项目',pid,name)}
        projects[pid]['folders'].append(folder.name)
    file_items = [(p, pid) for pid, pr in projects.items() for folder in pr['folders']
                  for p in sorted((VAULT/folder).rglob('*'))
                  if p.suffix.lower() in ('.pdf','.docx','.zip') and p.is_file()]
    # 根目录还有同项目的技术标原件，旧索引没有覆盖。
    for p in sorted(VAULT.iterdir()):
        if p.is_file() and p.suffix.lower() in ('.pdf','.docx'):
            match = [pid for pid, pr in projects.items() if pr['name'] in p.stem]
            if len(match) == 1: file_items.append((p, match[0]))
            else: pending.append({'路径':p.name,'状态':'项目归属待核验'})
    for number, (p,pid) in enumerate(file_items):
        rel = p.relative_to(VAULT).as_posix()
        if p.suffix.lower() == '.zip':
            try:
                with zipfile.ZipFile(str(p)) as z:
                    members = [i.filename for i in z.infolist() if not i.is_dir()]
                pending.append({'路径':rel,'状态':'仅列清单，未解压研读','成员':members})
            except Exception as exc: pending.append({'路径':rel,'状态':'无法列出压缩包：'+type(exc).__name__})
            continue
        blob_hash = hashlib.sha256(p.read_bytes()).hexdigest()
        if blob_hash in by_hash:
            sources[by_hash[blob_hash]]['aliases'].append(rel)
            continue
        sid = 'S' + blob_hash[:12]; by_hash[blob_hash] = sid
        st=p.stat()
        source={'id':sid,'project_id':pid,'path':rel,'aliases':[], 'sha256':blob_hash,'size':st.st_size,
                'mtime_ns':st.st_mtime_ns,'kind':p.suffix.lower()[1:],'pages':0,'status':'已提取，未核验',
                'note':path_for('03来源',sid,p.stem),'empty_pages':[], 'short_forms':[], 'figure_pages':[]}
        sources[sid]=source
        page_texts=[]
        try:
            if source['kind']=='pdf':
                reader=PdfReader(str(p)); source['pages']=len(reader.pages)
                for page in reader.pages:
                    try: page_texts.append(page.extract_text() or '')
                    except Exception: page_texts.append('')
            else:
                with zipfile.ZipFile(str(p)) as z: tree=ET.fromstring(z.read('word/document.xml'))
                ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
                paras=[''.join(n.text or '' for n in el.findall('.//w:t',ns)) for el in tree.findall('.//w:p',ns)]
                page_texts=['\n'.join(paras)]
        except Exception as exc:
            source['status']='提取失败：'+type(exc).__name__
        for page_index, body in enumerate(page_texts, 1):
            if len(compact(body)) < 120 and re.search(r'网络图|横道图|平面布置图', body):
                source['figure_pages'].append(page_index)
            if len(compact(body)) < 30:
                if re.search(r'其他资料|按招标|无',body): source['short_forms'].append(page_index)
                else: source['empty_pages'].append(page_index)
                continue
            lines=[line.strip() for line in body.splitlines() if line.strip()]
            heading=' / '.join(lines[:3])[:110]
            toc=bool(re.search(r'目\s*录\s*(?:\n|$)',body[:160])) or sum(bool(re.search(r'\.{3,}|…{2,}',line)) for line in lines)>4
            # 900字片段，180字重叠，保留原始字符与页序；不跨页拼凑证据。
            for ordinal,start in enumerate(range(0,len(body),720),1):
                segment=body[start:start+900]
                if len(compact(segment))<30: continue
                cid='E'+digest(sid+':'+str(page_index)+':'+str(ordinal))
                chunk={'id':cid,'source_id':sid,'project_id':pid,'page':page_index if source['kind']=='pdf' else 0,
                       'ordinal':ordinal,'heading':heading,'text':segment,'normalized':compact(segment),
                       'is_toc':int(toc),'note':'','tasks':[]}
                for tid,(title,terms) in TASKS.items():
                    found=[t for t in terms if compact(t) in chunk['normalized']]
                    if found:
                        strength=sum(chunk['normalized'].count(compact(t)) for t in found)
                        chunk['tasks'].append((tid,found,strength))
                chunks.append(chunk)
        if source['empty_pages'] or source['figure_pages']:
            source['status']='正文已提取，部分短文本或图表页待视觉核验'
        if number % 10 == 0: print('Processed',number+1,'/',len(file_items),flush=True)
    # 每个任务每个项目保留最多2个代表片段，全部片段仍进入数据库。
    hits=defaultdict(list)
    for c in chunks:
        for tid,terms,strength in c['tasks']: hits[(tid,c['project_id'])].append((c,terms,strength))
    selected=set()
    representatives={}
    for key,items in hits.items():
        items.sort(key=lambda v:(-v[0]['is_toc'],v[2],len(v[0]['text'])),reverse=True)
        chosen=[]; seen_pages=set()
        for c,terms,strength in items:
            pagekey=(c['source_id'],c['page'])
            if pagekey in seen_pages: continue
            chosen.append(c); seen_pages.add(pagekey); selected.add(c['id'])
            if len(chosen)==2: break
        representatives[key]=chosen
    for c in chunks:
        if c['id'] in selected: c['note']=path_for('04证据',c['id'],'原文片段')
    for pr in projects.values():
        con.execute('INSERT INTO projects VALUES(?,?,?,?,?)',(pr['id'],pr['name'],pr['object_id'],pr['note'],json.dumps(pr['folders'],ensure_ascii=False)))
    for s in sources.values():
        con.execute('INSERT INTO sources VALUES(?,?,?,?,?,?,?,?,?,?,?)',tuple(s[k] if k!='aliases' else json.dumps(s[k],ensure_ascii=False) for k in ('id','project_id','path','aliases','sha256','size','mtime_ns','kind','pages','status','note')))
    for c in chunks:
        con.execute('INSERT INTO chunks VALUES(?,?,?,?,?,?,?,?,?,?)',tuple(c[k] for k in ('id','source_id','project_id','page','ordinal','heading','text','normalized','is_toc','note')))
        con.execute('INSERT INTO search(chunk_id,body) VALUES(?,?)',(c['id'],' '.join(tokens(c['text']))))
        for tid,terms,strength in c['tasks']:
            con.execute('INSERT INTO task_hits VALUES(?,?,?,?)',(tid,c['id'],json.dumps(terms,ensure_ascii=False),strength))
    stats={'generated':now(),'project_folders':len(folders),'projects':len(projects),'sources':len(sources),
           'pdf_sources':sum(s['kind']=='pdf' for s in sources.values()),'pdf_pages':sum(s['pages'] for s in sources.values()),
           'chunks':len(chunks),'evidence_cards':len(selected),'identical_copies':sum(len(s['aliases']) for s in sources.values()),
           'pending_files':len(pending),'sparse_pages':sum(len(s['empty_pages']) for s in sources.values()),
           'short_form_pages':sum(len(s['short_forms']) for s in sources.values()),
           'figure_pages':sum(len(s['figure_pages']) for s in sources.values())}
    con.execute('INSERT INTO metadata VALUES(?,?)',('stats',json.dumps(stats,ensure_ascii=False)))
    con.commit(); con.execute("INSERT INTO search(search) VALUES('optimize')"); con.commit(); con.close()
    temporary.replace(DB)
    (DATA/'manifest.json').write_text(json.dumps({'stats':stats,'projects':list(projects.values()),'sources':list(sources.values()),'pending':pending},ensure_ascii=False,indent=2),encoding='utf-8')
    generate_pages(projects,sources,chunks,representatives,pending,stats)
    print(json.dumps(stats,ensure_ascii=False,indent=2))

def generate_pages(projects,sources,chunks,reps,pending,stats):
    chunk_by_id={c['id']:c for c in chunks}
    for pr in projects.values():
        object_path='检索图谱/01工程对象/'+pr['object_id']+' '+OBJECTS[pr['object_id']]+'.md'
        lines=['# '+pr['name'],'','项目编号：'+pr['id'],'','工程对象：'+wikilink(object_path)+'（检索初分）','',
               '分类依据：'+next((reason for key,(_,reason) in VERIFIED_OBJECTS.items() if key in pr['name']),'项目名称；尚未逐项目核验工程范围'),'',
               '## 版本目录','']+['- `'+folder+'`' for folder in pr['folders']]
        lines+=['','## 已索引来源','']
        own=[s for s in sources.values() if s['project_id']==pr['id']]
        lines += ['- '+wikilink(s['note'],s['path'].split('/')[-1])+' · '+s['status'] for s in own]
        if not own: lines+=['没有可读正文进入索引，见待处理队列。']
        lines+=['','## 有正文命中的任务','']
        for tid,(title,terms) in TASKS.items():
            if (tid,pr['id']) in reps:
                lines+=['- '+wikilink('检索图谱/01任务/'+tid+' '+title+'.md')]
        lines+=['','## 待处理原件','']
        lines += ['- '+wikilink(p['路径'])+' · '+p['状态'] for p in pending if any(p['路径'].startswith(f+'/') for f in pr['folders'])]
        write(pr['note'].split('检索图谱/',1)[1],'\n'.join(lines)+'\n')
    for oid,title in OBJECTS.items():
        lines=['# '+title,'','用于选择同类资料；专业认定及招标资质仍需按原件核验。','','入口：[[检索图谱/00检索入口]]','']
        lines+=['- '+wikilink(pr['note'],pr['name']) for pr in projects.values() if pr['object_id']==oid]
        write('01工程对象/'+oid+' '+title+'.md','\n'.join(lines)+'\n')
    for tid,(title,terms) in TASKS.items():
        lines=['# '+title,'','检索词：'+'、'.join(terms),'','入口：[[检索图谱/00检索入口]]','',
               '以下为自动匹配的代表证据，每项目最多展示两页。完整结果通过全文检索查询；命中不等于措施适用或完整。','']
        for (key,pid),examples in reps.items():
            if key!=tid: continue
            lines+=['## '+projects[pid]['name'],'',wikilink(projects[pid]['note'],'项目及版本'),'']
            lines+=['- '+wikilink(c['note'],c['id']+' · '+('PDF第'+str(c['page'])+'页' if c['page'] else 'DOCX片段')) for c in examples]
        write('01任务/'+tid+' '+title+'.md','\n'.join(lines)+'\n')
    for s in sources.values():
        lines=['# '+s['path'].split('/')[-1],'','来源编号：'+s['id'],'','项目：'+wikilink(projects[s['project_id']]['note']),'',
               '原文件：'+wikilink(s['path']),'','状态：'+s['status'],'','SHA256：`'+s['sha256']+'`','',
               'PDF页数：'+str(s['pages']) if s['kind']=='pdf' else 'DOCX使用片段编号，不推算排版页码。']
        if s['aliases']: lines+=['','完全相同文件：']+['- '+wikilink(a) for a in s['aliases']]
        if s['empty_pages']: lines+=['','文本不足的位置：'+str(s['empty_pages'])]
        if s['short_forms']: lines+=['','短表单页（不自动判断为解析失败）：'+str(s['short_forms'])]
        if s['figure_pages']: lines+=['','图表待视觉核验：'+str(s['figure_pages'])]
        lines+=['','## 代表证据','']+['- '+wikilink(c['note'],c['id']) for c in chunks if c['source_id']==s['id'] and c['note']]
        write(s['note'].split('检索图谱/',1)[1],'\n'.join(lines)+'\n')
    for c in chunks:
        if not c['note']: continue
        s=sources[c['source_id']]
        location=s['path']+('#page='+str(c['page']) if c['page'] else '')
        lines=['# '+c['id']+' · 原文证据','', '项目：'+wikilink(projects[c['project_id']]['note']),
               '', '来源：'+wikilink(s['note']), '', '位置：'+wikilink(location,'PDF物理页序 '+str(c['page']) if c['page'] else 'DOCX原件')+'；片段 '+str(c['ordinal']),
               '', '证据状态：文本自动提取，未逐页核验。'+('疑似目录页，检索降权。' if c['is_toc'] else ''),
               '', '任务：'+' · '.join(wikilink('检索图谱/01任务/'+tid+' '+TASKS[tid][0]+'.md') for tid,_,_ in c['tasks']),
               '', '## 原文片段','']+['> '+line for line in c['text'].splitlines()]
        write(c['note'].split('检索图谱/',1)[1],'\n'.join(lines)+'\n')
    lines=['# 技术标检索入口','','以问题定位证据，以项目核对条件。','','## 按问题找做法','']
    lines+=['- '+wikilink('检索图谱/01任务/'+tid+' '+title+'.md',title) for tid,(title,_) in TASKS.items()]
    lines+=['','## 按工程找样本','']+['- '+wikilink('检索图谱/01工程对象/'+oid+' '+title+'.md',title) for oid,title in OBJECTS.items()]
    lines+=['','## 使用方式','','1. 选任务或工程对象，进入项目与代表证据。','2. 原文卡片给出文件、物理页码和摘录；回到原件核验。',
            '3. 长问题、组合条件交给全文检索，避免先读整个图谱。','','[[检索图谱/检索路线图.canvas]] · [[检索图谱/维护/覆盖与待处理]] · [[检索图谱/维护/检索说明]]','',
            '## 当前覆盖','',str(stats['projects'])+'个合并项目，'+str(stats['project_folders'])+'个版本目录；'+str(stats['sources'])+'份去重来源；'+str(stats['pdf_pages'])+'个PDF页序；'+str(stats['chunks'])+'个检索片段。',
            '', '来源的历史通过状态来自原库命名，索引不证明当前规范适用。']
    write('00检索入口.md','\n'.join(lines)+'\n')
    lines=['# 覆盖与待处理','','更新时间：'+now(),'','```json',json.dumps(stats,ensure_ascii=False,indent=2),'```','',
           'PDF与DOCX正文参与检索；压缩包仅登记成员，不自动运行或解压。图像、图表及文本不足页面需单独核验。', '', '## 待处理文件','']
    lines+=['- '+wikilink(p['路径'])+'：'+p['状态']+'；成员数 '+str(len(p.get('成员',[]))) for p in pending]
    lines+=['','[[检索图谱/00检索入口]]']
    write('维护/覆盖与待处理.md','\n'.join(lines)+'\n')
    write('维护/检索说明.md', '''# 检索说明

工具入口：本机工作仓库 `知识库/检索技术标.py`。

```text
python 知识库/检索技术标.py "老城区排水管网沟槽开挖与降排水" --top 5
python 知识库/检索技术标.py 闭水试验 --工程 排水 --top 5
python 知识库/检索技术标.py 混凝土 --项目 卫生院 --top 5
python 知识库/检索技术标.py --证据 E编号
```

返回：证据编号、项目、原文件、PDF物理页序（DOCX仅片段号）、命中词与原文片段。

SQLite FTS5对中文二字片段建倒排索引，先用BM25召回，再按精确词、同义词、目录页和项目多样性排序。工程与项目过滤在召回前执行。支持任务词扩展，不是向量语义检索；全文仍需原件复核。

默认每项目最多两条结果，避免同项目重复版本占满结果。`--全部版本`允许查看更多。索引记录文件大小、修改时间和哈希；检索结果若标记原文件变化，应重建索引后引用。

主关系图只显示工程对象、任务和项目。来源及证据用于局部图和钻取，避免全局图拥挤。全局图筛选去掉排除项即可显示全部节点。

目录初分、关键词命中和自动摘录均不等于已验证知识。不要以得分作为工程适用性或规范正确性的依据。

[[检索图谱/00检索入口]]
''')
    # Canvas固定布局用于看清检索路线；原生图保留可探索关系。
    nodes=[{'id':'entry','type':'file','file':'检索图谱/00检索入口.md','x':0,'y':0,'width':420,'height':420}]
    edges=[]
    for i,(oid,title) in enumerate(OBJECTS.items()):
        nodes.append({'id':oid,'type':'file','file':'检索图谱/01工程对象/'+oid+' '+title+'.md','x':-1080+(i%2)*480,'y':-420+(i//2)*270,'width':440,'height':230,'color':'4'})
        edges.append({'id':'e'+oid,'fromNode':'entry','fromSide':'left','toNode':oid,'toSide':'right'})
    for i,(tid,(title,_)) in enumerate(TASKS.items()):
        nodes.append({'id':tid,'type':'file','file':'检索图谱/01任务/'+tid+' '+title+'.md','x':620+(i%3)*480,'y':-420+(i//3)*270,'width':440,'height':230,'color':'5'})
        edges.append({'id':'e'+tid,'fromNode':'entry','fromSide':'right','toNode':tid,'toSide':'left'})
    nodes.append({'id':'route','type':'text','text':'# 检索路线\n\n工程对象 / 具体任务 → 项目 → 来源 → 原文证据\n\n组合问题直接查询倒排索引。\n同项目合并，原始版本保留；图表与规范适用性需回查。','x':0,'y':510,'width':420,'height':290,'color':'3'})
    write('检索路线图.canvas',json.dumps({'nodes':nodes,'edges':edges},ensure_ascii=False,indent=2))
    # 旧代表卡片可能因新证据排序而被替换，归档后避免继续出现在图谱。
    valid={str((VAULT/item['note']).resolve()) for item in chunks if item['note']}
    for p in (ROOT/'04证据').glob('E* 原文片段.md'):
        if str(p.resolve()) not in valid:
            archive=DATA/'superseded'
            archive.mkdir(exist_ok=True)
            assert p.resolve().parent==(ROOT/'04证据').resolve()
            p.replace(archive/(str(time.time_ns())+'-'+p.name))

def search(query='', top=5, object_filter='', project_filter='', evidence='', all_versions=False):
    started=time.perf_counter()
    if not DB.exists(): raise ValueError('索引不存在，请先运行构建脚本。')
    con=sqlite3.connect(DB.as_uri()+'?mode=ro',uri=True); con.row_factory=sqlite3.Row
    join='''SELECT c.*,s.path,s.kind,s.size,s.mtime_ns,s.sha256,s.status,p.name AS project,p.object_id
        FROM chunks c JOIN sources s ON s.id=c.source_id JOIN projects p ON p.id=c.project_id'''
    if evidence:
        rows=con.execute(join+' WHERE c.id=?',(evidence,)).fetchall(); terms=[]; candidates=rows
        if not rows: con.close(); raise ValueError('证据编号不存在：'+evidence)
    else:
        if not query.strip(): con.close(); raise ValueError('请输入检索问题。')
        q=compact(query)
        exact_terms=[term for _,terms0 in TASKS.values() for term in terms0 if compact(term) in q]
        explicit=[t for t in re.split(r'[\s,，、;；]+',query) if len(t)>1 and len(t)<20]
        core=list(dict.fromkeys(exact_terms+explicit))
        expansions=[]
        # 每个具体术语才触发扩展，避免长问题因匹配一个泛词产生全库扩散。
        for _,terms0 in TASKS.values():
            if any(compact(t) in q for t in terms0): expansions.extend(terms0)
        for trigger,related in {'闭水':['闭水试验','严密性试验'],'降水':['井点降水','基坑降水','降排水'],'沟槽':['沟槽开挖','沟槽支护'],'混凝土':['混凝土浇筑','混凝土养护'],'进度':['进度计划','工期保证']}.items():
            if trigger in q: expansions.extend(related)
        expansions=list(dict.fromkeys(expansions))
        terms=list(dict.fromkeys(core+expansions))
        query_tokens=list(dict.fromkeys(tokens(query)))
        for term in expansions: query_tokens.extend(tokens(term))
        stop={'帮我','请问','如何','怎么','需要','方案','施工','措施','技术','可以','哪些','编写','有关','一个','项目','要求'}
        query_tokens=[t for t in dict.fromkeys(query_tokens) if t not in stop]
        if not query_tokens: query_tokens=tokens(query)
        if not query_tokens: con.close(); return {'查询':query,'结果':[],'说明':'没有可检索的文字'}
        match=' OR '.join('"'+t+'"' for t in query_tokens[:120])
        filters=[]; params=[match]
        if object_filter:
            ids=[key for key,value in OBJECTS.items() if object_filter in value or object_filter==key]
            if not ids: con.close(); return {'查询':query,'结果':[],'说明':'工程对象未匹配：'+object_filter,'可选工程对象':list(OBJECTS.values())}
            filters.append('p.object_id IN ('+','.join('?' for _ in ids)+')'); params+=ids
        if project_filter: filters.append('instr(p.name,?)>0'); params.append(project_filter)
        sql='''SELECT c.*,s.path,s.kind,s.size,s.mtime_ns,s.sha256,s.status,p.name AS project,p.object_id,bm25(search) AS rank
          FROM search JOIN chunks c ON c.id=search.chunk_id JOIN sources s ON s.id=c.source_id
          JOIN projects p ON p.id=c.project_id WHERE search MATCH ?'''
        if filters: sql+=' AND '+' AND '.join(filters)
        candidates=con.execute(sql+' ORDER BY rank LIMIT 600',params).fetchall()
        preferred_objects=[]
        for word,oid in [('排水','O01'),('污水','O01'),('给水','O02'),('道路','O03'),('电力','O04'),('装修','O05'),('住宅','O06')]:
            if word in q: preferred_objects.append(oid)
        def score(row):
            txt=row['normalized']; direct=sum(1 for t in core if compact(t) in txt)
            related=sum(1 for t in expansions if compact(t) in txt)
            exact=int(q in txt)
            scope=8 if row['object_id'] in preferred_objects else 0
            return exact*40+direct*12+min(related,5)*2+scope-row['is_toc']*30-float(row['rank'])
        rows=sorted(candidates,key=score,reverse=True)
        direct_rows=[r for r in rows if any(compact(t) in r['normalized'] for t in core)]
        if direct_rows: rows=direct_rows
    results=[]; used=Counter(); seen=set()
    for row in rows:
        pagekey=(row['source_id'],row['page']) if row['page'] else (row['source_id'],row['ordinal'])
        if not evidence and (pagekey in seen or (not all_versions and used[row['project_id']]>=2)): continue
        seen.add(pagekey); used[row['project_id']]+=1
        p=VAULT/row['path']
        try:
            st=p.stat(); fresh='索引与文件元数据一致' if st.st_size==row['size'] and st.st_mtime_ns==row['mtime_ns'] else '原文件已变化，需重建'
        except OSError: fresh='原文件不可访问'
        found=[t for t in terms if compact(t) in row['normalized']]
        results.append({'证据id':row['id'],'项目':row['project'],'工程对象':OBJECTS[row['object_id']],
            '文件':str(p),'PDF页序':row['page'] or None,'片段号':row['ordinal'],'命中词':list(dict.fromkeys(found)),
            '匹配方式':'证据编号回读' if evidence else ('原词命中' if any(compact(t) in row['normalized'] for t in core) else '扩展词或近似词命中'),
            '疑似目录':bool(row['is_toc']),'索引状态':fresh,'证据状态':row['status'],
            '原文片段':row['text'],'知识页':str(VAULT/row['note']) if row['note'] else None})
        if len(results)>=max(1,min(top,50)): break
    con.close()
    return {'查询':query or evidence,'检索耗时毫秒':round((time.perf_counter()-started)*1000,2),
            '候选片段数':len(candidates),'结果':results,'口径':'页码为PDF物理页序；DOCX仅片段号。自动匹配，引用前核验原件。'}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('query',nargs='*'); parser.add_argument('--build',action='store_true')
    parser.add_argument('--top',type=int,default=5); parser.add_argument('--工程',default=''); parser.add_argument('--项目',default='')
    parser.add_argument('--证据',default=''); parser.add_argument('--全部版本',action='store_true')
    args=parser.parse_args()
    if args.build: build()
    else: print(json.dumps(search(' '.join(args.query),args.top,args.工程,args.项目,args.证据,args.全部版本),ensure_ascii=False,indent=2))

if __name__=='__main__': main()
