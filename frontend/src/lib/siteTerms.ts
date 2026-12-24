const terms: { found: RegExp; meaning: string }[] = [
  { found: /放樣/, meaning: '在現場畫出隔間和櫃子的位置' },
  { found: /粗底|打底/, meaning: '先把牆面抹平，之後才能貼磚或上漆' },
  { found: /洩水坡?/, meaning: '讓水自己流向排水口的斜度' },
  { found: /試水/, meaning: '放水測試防水做得好不好' },
  { found: /批土/, meaning: '把牆面的小洞和接縫補平' },
  { found: /(?:下|立)角[料材]/, meaning: '天花板和隔間的骨架' },
  { found: /封板/, meaning: '釘上板子，把管線包起來' },
  { found: /配管|配線/, meaning: '把水管和電線走進牆裡' },
  { found: /矽利康|填縫/, meaning: '把縫隙補滿，不積水也不藏污' },
  { found: /壓條|收邊/, meaning: '把邊角做整齊' },
]

const tradeWorks: { trade: RegExp; work: string }[] = [
  { trade: /拆除/, work: '把舊的裝潢拆掉清走' },
  { trade: /水電/, work: '牽好水管、電線和插座' },
  { trade: /泥作/, work: '抹平牆面、做防水和貼磁磚' },
  { trade: /磁磚/, work: '貼牆面和地面的磁磚' },
  { trade: /木作|木工/, work: '做天花板和木作櫃' },
  { trade: /油漆|塗料/, work: '把牆面補平再上漆' },
  { trade: /系統/, work: '把工廠裁好的櫃子組裝起來' },
  { trade: /鋁窗|窗戶/, work: '換上新的窗戶' },
  { trade: /空調|冷氣/, work: '裝冷氣和管線' },
  { trade: /地板/, work: '鋪地板' },
  { trade: /廚具/, work: '裝廚房的櫃子和檯面' },
  { trade: /玻璃/, work: '裝玻璃和鏡子' },
  { trade: /燈/, work: '裝燈' },
  { trade: /清潔/, work: '全室細部打掃' },
]

export function plainSiteText(lines: string[]): string[] {
  const explained = new Set<string>()
  return lines.map((line) => {
    const term = terms.find(({ found, meaning }) => found.test(line) && !explained.has(meaning))
    if (!term || line.includes('（')) {
      return line
    }
    explained.add(term.meaning)
    return `${line}（${term.meaning}）`
  })
}

export function tradeWork(trade: string): string {
  return tradeWorks.find((entry) => entry.trade.test(trade))?.work ?? ''
}
