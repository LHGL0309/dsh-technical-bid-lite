/**
 * dsh-technical-bid-lite: 施工技术标方法论技能（公开精简版）。
 * 不含客户样本与证据索引；只提供出件规范、骨架与自检口径。
 */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

export const name = 'technical-bid-lite'
export const inject = ['skills']

const PROVIDER_NAME = 'dsh-technical-bid-lite'
const SKILL_NAME = 'technical-bid-lite'
const SKILL_URL = new URL('./assets/technical-bid/SKILL.md', import.meta.url)
const RESOURCE_BASE = {
  kind: 'directory',
  path: fileURLToPath(new URL('./assets/technical-bid/', import.meta.url)),
}

const DESCRIPTION = '按招标文件编制、改写、审查施工技术标（施工组织设计）时使用：页数预算、暗标匿名、全表格化版式、正文骨架、文风三原则、三张附表算法、自检与审查闸门。用户提到技术标、施工组织设计、暗标、页数上限、附表、审查闸门时先加载本技能。不含任何客户样本与证据库。'

const CANDIDATE = {
  name: SKILL_NAME,
  description: DESCRIPTION,
  invocation: { modelInvocable: true, userInvocable: true },
  provider: PROVIDER_NAME,
  source: 'bundled',
  resourceBase: RESOURCE_BASE,
  rank: 100,
  locator: SKILL_URL,
}

const provider = {
  name: PROVIDER_NAME,
  list: () => Promise.resolve([CANDIDATE]),
  async get(candidate) {
    const target = candidate && candidate.locator ? candidate.locator : SKILL_URL
    return {
      name: CANDIDATE.name,
      description: CANDIDATE.description,
      invocation: CANDIDATE.invocation,
      provider: CANDIDATE.provider,
      source: CANDIDATE.source,
      resourceBase: RESOURCE_BASE,
      content: await readFile(target, 'utf8'),
    }
  },
}

export function apply(ctx) {
  ctx.skills.registerProvider(() => provider)
}
