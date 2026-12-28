import { load, store } from './deviceStore.ts'

export type ScheduleView = 'board' | 'list'

const viewKey = 'scheduleView'

export function rememberedScheduleView(): ScheduleView {
  return load<{ view: ScheduleView }>(viewKey, ({ view }) => view === 'board' || view === 'list')?.view ?? 'board'
}

export function rememberScheduleView(view: ScheduleView): void {
  store(viewKey, { view })
}
