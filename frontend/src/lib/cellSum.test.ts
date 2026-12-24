import { describe, expect, it } from 'vitest'
import { computeSum, isSum } from './cellSum.ts'

describe('sums typed in a cell', () => {
  it('computes money to whole dollars with the usual order of operations', () => {
    const sums = ['=6000*2', '=1200*3+500', '=1,200 * 3', '＝６０００×２', '=(1200+300)*2', '=9000÷4', '=-5000', '=100-2*30', '=2--3', '= 12000']
    expect(sums.map((text) => computeSum(text, 0))).toEqual(['12000', '4100', '3600', '12000', '3000', '2250', '-5000', '40', '5', '12000'])
  })

  it('rounds halves away from zero without floating point drift', () => {
    expect(['=1.005*100', '=0.1*5', '=10/3', '=-2.5', '=1.1*1.1*100'].map((text) => computeSum(text, 0))).toEqual(['101', '1', '3', '-3', '121'])
    expect(['=10/3', '=3.6*2.7', '=0.0005', '=0.1+0.2'].map((text) => computeSum(text, 3))).toEqual(['3.333', '9.72', '0.001', '0.3'])
  })

  it('refuses anything that is not a sum', () => {
    const others = ['6000*2', '=', '=6000*', '=1/0', '=(1+2', '=1+2)', '=2(3)', '=SUM(A1)', '=1e9', '=1.2.3', '=alert(1)', '=99999999*99999999*99999999', `=1${'+1'.repeat(60)}`]
    expect(others.filter((text) => computeSum(text, 0) !== null)).toEqual([])
    expect([isSum('=1'), isSum(' ＝1'), isSum('1')]).toEqual([true, true, false])
  })
})
