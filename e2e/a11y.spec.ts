import { AxeBuilder } from '@axe-core/playwright'
import { test, expect, btn, tab, tool } from './academy'
test('interactive pages expose labels, names, roles, focus and readable text', async ({ ready: p }) => {
  test.setTimeout(130_000)
  const issues = new Set<string>()
  const audit = async (name: string) => {
    const axe = await new AxeBuilder({ page: p })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    for (const v of axe.violations) {
      for (const node of v.nodes.slice(0, 5)) {
        const contrast =
          node.failureSummary?.match(/contrast of ([^.]*(?:\.[0-9]+)?)[^(]*\(([^)]+)/)?.[0] ?? ''
        issues.add([name, v.id, node.target.join(' '), contrast].join(' '))
      }
    }
  }
  await audit('Practice')
  await btn(p, 'Connect OP-1').click()
  await audit('Connect')
  await btn(p, 'Done').click()
  for (const name of ['Course', 'Library', 'My takes', 'Jam']) {
    await tab(p, name)
    await audit(name)
  }
  for (const name of ['Sound', 'Sequencer', 'Sample', 'Tape', 'Scales', 'Ear', 'Arrange']) {
    await tool(p, name)
    await audit(name)
  }
  expect([...issues], 'axe reports').toEqual([])
})
