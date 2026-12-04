# dsh-technical-bid-lite

施工技术标（施工组织设计）生成插件 · **公开精简版**。

注册一个 DSH 技能 `technical-bid-lite`，把技术标出件方法论带进会话：页数预算、暗标匿名红线、全表格化版式实测值、六章骨架、文风三原则、三张附表算法、自检清单与强制审查闸门。

## 装了什么

| 层 | 内容 |
| --- | --- |
| 指令 | `assets/technical-bid/references/技术标生成-提示词工程v1.0.md`（出件规范，内部正本 v2.8 的脱敏版） |
| 路由 | `assets/technical-bid/SKILL.md`：六条铁律 + Step 表 + 踩坑表 |
| 引擎 | `assets/technical-bid/engine/`：SQLite 证据检索脚本（需自备索引） |

**不含**：客户技术标样本、证据图谱、项目成果原件。涉及具体项目的段落已脱敏，见 `references/REFERENCES.md`。

## 安装

```
https://github.com/<owner>/dsh-technical-bid-lite
```

在 DSH「添加插件」弹窗粘贴上面地址，或本地解压后粘贴文件夹绝对路径。装完重开会话，技能表出现 `technical-bid-lite`。

## 许可

代码 MIT；文档（执行本等）仅供阅读学习，详见 `LICENSE`。
