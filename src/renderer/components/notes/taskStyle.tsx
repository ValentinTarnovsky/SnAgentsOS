/**
 * How a task state looks in the table (app 2.13.0): a pill with a colored
 * dot and the state's name, so the color is never the only signal
 * (STYLEGUIDE 9). A value that names no state of the list (an agent wrote
 * it) is a neutral pill with a hollow dot. Class names are literal so
 * Tailwind sees them.
 */
import type { TaskColor, TaskState } from '@shared/taskNote'
import type { MessageKey } from '@/i18n'
import { cn } from '@/lib/cn'

export const TASK_DOT: Record<TaskColor, string> = {
  idle: 'bg-state-idle',
  working: 'bg-state-working',
  action: 'bg-state-action',
  done: 'bg-state-done',
  error: 'bg-state-error',
  blue: 'bg-accent-blue',
}

const TASK_PILL: Record<TaskColor, string> = {
  idle: 'bg-state-idle/20',
  working: 'bg-state-working/20',
  action: 'bg-state-action/20',
  done: 'bg-state-done/20',
  error: 'bg-state-error/20',
  blue: 'bg-accent-blue/20',
}

export const TASK_COLOR_LABEL: Record<TaskColor, MessageKey> = {
  idle: 'wsnotes.tasks.color.idle',
  working: 'wsnotes.tasks.color.working',
  action: 'wsnotes.tasks.color.action',
  done: 'wsnotes.tasks.color.done',
  error: 'wsnotes.tasks.color.error',
  blue: 'wsnotes.tasks.color.blue',
}

export function TaskDot({ color, className }: { color: TaskColor | null; className?: string }) {
  return <span aria-hidden className={cn('inline-block h-2 w-2 shrink-0 rounded-full', color ? TASK_DOT[color] : 'ring-1 ring-text-secondary', className)} />
}

/** The pill of a state cell: the state it names, or the raw value. */
export function TaskStatePill({ value, state }: { value: string; state: TaskState | null }) {
  return (
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] leading-4 text-text-primary',
        state ? TASK_PILL[state.color] : 'border border-dashed border-border text-text-secondary',
      )}
      data-task-pill={state ? state.color : 'unknown'}
    >
      <TaskDot color={state ? state.color : null} />
      <span className="truncate">{state ? state.name : value}</span>
    </span>
  )
}
