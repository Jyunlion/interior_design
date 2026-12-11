import { describe, expect, it } from 'vitest'
import { crewGreeting } from './greeting.ts'

describe('crewGreeting', () => {
  it('greets crews as 師傅 unless the name already says so or is a shop', () => {
    expect(crewGreeting('水電阿明')).toBe('水電阿明師傅您好')
    expect(crewGreeting('阿明師傅')).toBe('阿明師傅您好')
    expect(crewGreeting('冠軍建材行')).toBe('冠軍建材行您好')
    expect(crewGreeting('大同工程有限公司')).toBe('大同工程有限公司您好')
    expect(crewGreeting('阿明 0912')).toBe('您好')
    expect(crewGreeting('阿明(水電)')).toBe('您好')
    expect(crewGreeting('  ')).toBe('您好')
  })

  it('uses the given fallback when the name cannot be used', () => {
    expect(crewGreeting('', '師傅您好')).toBe('師傅您好')
    expect(crewGreeting('阿明 0912', '師傅您好')).toBe('師傅您好')
    expect(crewGreeting('阿明', '師傅您好')).toBe('阿明師傅您好')
  })
})
