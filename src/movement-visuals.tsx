import { House, Landmark, Receipt } from 'lucide-react'
import { linked, num, periodName, type Entry } from './model.ts'

// Un único criterio visual para el libro, el informe en pantalla y la impresión.
export function MovementIcon({ entry }: { entry: Entry }) {
  const Icon = linked(entry.category) ? House : entry.amount > 0 ? Landmark : Receipt
  return (
    <span aria-hidden="true" className={'symbol ' + (entry.amount > 0 ? 'tone-blue' : 'tone-slate')}>
      <Icon size={17} />
    </span>
  )
}

export function CategoryBadge({ entry, applied = false }: { entry: Entry; applied?: boolean }) {
  const tone =
    entry.amount < 0
      ? 'category-expense'
      : entry.category === 'Cuota'
        ? 'category-fee'
        : 'category-income'
  return (
    <span className={'tag ' + tone}>
      {applied && entry.period ? periodName(entry.period) : entry.category}
    </span>
  )
}

export function AmountCell({ amount }: { amount: number }) {
  return (
    <td className={'number bold movement-amount ' + (amount > 0 ? 'green' : 'red')}>
      {amount > 0 ? '+' : ''}
      {num(amount)}
    </td>
  )
}
