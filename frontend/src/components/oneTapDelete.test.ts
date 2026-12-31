import { expect, it } from 'vitest'

const sources = import.meta.glob<string>(['../components/**/*.tsx', '../pages/**/*.tsx', '!../**/*.test.tsx'], { query: '?raw', import: 'default', eager: true })

const deletesOnTap = /on(?:Click|Select)[=:]\s*\{?\(\) => [^\n]*(?:\.delete[A-Z]\w*\(|Api\.(?:remove|delete)\()/

const removingWords = '(?:移除|刪除|拿掉|清空|放棄)'
const saysRemove = new RegExp(`aria-label=(?:"|\\{\`)${removingWords}|>\\s*${removingWords}|label: '${removingWords}`)
const handler = /on(?:Click|Select)(?:=\{|: )/
const undoable = /^(?:\(\) => )?\w*[rR]emoval\.remove\(/
const opensConfirm = /^\(\) => (?:set[A-Z]\w*|deleting\.open)\((?:true|'\w+'|\w+(?:\.id)?)\)$/
const offersUndoElsewhere: readonly string[] = [
  '../pages/PhotoSpotPage.tsx: () => void removeShown()',
  './report/ReportSheet.tsx: () => change(withPhoto({ page, note, photo, preview }, null))',
  './ContractClause.tsx: onRemove',
  './LineItemsEditor.tsx: () => remove(item)',
  './NeedLandings.tsx: onUnlink',
  './PhotoUploader.tsx: () => removePhoto(id, index)',
  './PhotoUploader.tsx: () => removePending(item)',
  './ProposalEditor.tsx: () => removeOption(option)',
  './case/DesignStepForm.tsx: onDelete',
  './cash/NextCaseCard.tsx: () => onRemove(change, plan.name)',
  "./desk/GridRow.tsx: () => onAct('remove', key)",
  './dimensions/DimensionEditor.tsx: () => removeLine(line.id)',
  './proposal/PhotoSheet.tsx: onRemove',
  './proposal/SpaceLayout.tsx: onRemove, danger: true',
  "./trial/TrialItem.tsx: () => onEdit(edit?.how === 'drop' ? null : { how: 'drop' }, true)",
  './weekly/WeekEditor.tsx: onRemove',
]
const isTheConfirmation: readonly string[] = ['./BlankEstimateNotice.tsx: onRemove', './case/DismissReportForm.tsx: ']

function balanced(source: string, start: number): string {
  let depth = 0
  for (let index = start; index < source.length; index++) {
    if ('({['.includes(source[index])) {
      depth++
    } else if (')}]'.includes(source[index])) {
      depth--
      if (depth < 0) {
        return source.slice(start, index).trim()
      }
    }
  }
  return source.slice(start)
}

function handlerOf(control: string): string {
  const found = handler.exec(control)
  return found ? balanced(control, found.index + found[0].length) : ''
}

function removingControls(source: string): string[] {
  const buttons = source.match(/<button\b[\s\S]*?<\/button>/g) ?? []
  const menuActions = source.match(/\{ label: '[^\n]*onSelect: [^\n]*\}/g) ?? []
  return [...buttons, ...menuActions].filter((control) => saysRemove.test(control))
}

function filtersOnTap(source: string): string[] {
  return [...source.matchAll(/onClick=\{/g)].map((found) => balanced(source, found.index + found[0].length)).filter((body) => /\.filter\(/.test(body) && !/ \? |\[\.\.\./.test(body))
}

it('asks before deleting anything that is already saved', () => {
  expect(Object.keys(sources).length).toBeGreaterThan(100)
  expect(Object.entries(sources).flatMap(([path, source]) => source.split('\n').filter((line) => deletesOnTap.test(line)).map((line) => `${path}: ${line.trim()}`))).toEqual([])
})

it('lets every removing button be undone or confirmed first', () => {
  const controls = Object.entries(sources).flatMap(([path, source]) => removingControls(source).map((control) => ({ path, body: handlerOf(control) })))
  expect(controls.length).toBeGreaterThan(20)
  const unprotected = controls.filter(({ body }) => !undoable.test(body) && !opensConfirm.test(body)).map(({ path, body }) => `${path}: ${body}`)
  expect(unprotected.sort()).toEqual([...offersUndoElsewhere, ...isTheConfirmation].sort())
})

it('never drops a row from a list straight from a tap', () => {
  expect(Object.entries(sources).flatMap(([path, source]) => filtersOnTap(source).map((body) => `${path}: ${body}`))).toEqual([])
})
