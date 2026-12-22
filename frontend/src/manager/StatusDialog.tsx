import { useEffect, useRef, useState, type FormEvent } from 'react'

import type { OrderStatus } from '../api/client'
import { statusLabels, transitionLabels } from '../lib/statuses'

/** Модальное окно смены статуса.
 *
 * Самостоятельное задание №3: вместо window.prompt — своё окно с комментарием.
 * Фокус переходит в поле при открытии, Escape закрывает окно, а возврат фокуса
 * на кнопку делает вызывающий компонент (он знает, какую кнопку нажали).
 * Причина обязательна для отмены — та же проверка есть на сервере.
 */
export default function StatusDialog({
  orderId,
  status,
  isPending,
  error,
  onConfirm,
  onClose,
}: {
  orderId: number
  status: OrderStatus
  isPending: boolean
  error: Error | null
  onConfirm: (comment: string) => void
  onClose: () => void
}) {
  const [comment, setComment] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    field.current?.focus()
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (status === 'cancelled' && comment.trim() === '') {
      setLocalError('Укажите причину отмены заказа.')
      return
    }
    onConfirm(comment.trim())
  }

  return (
    <div
      className="modal-backdrop"
      // Escape обрабатывается на уровне подложки: событие всплывает от textarea,
      // в которую переведён фокус.
      onKeyDown={(event) => {
        if (event.key === 'Escape') onClose()
      }}
    >
      <form
        className="modal form"
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-dialog-title"
        onSubmit={submit}
      >
        <h2 id="status-dialog-title">
          Заказ №{orderId}: {transitionLabels[status].toLowerCase()}
        </h2>
        <p className="muted">
          Новый статус: <b>{statusLabels[status]}</b>
        </p>
        <label>
          Комментарий{status === 'cancelled' ? ' (обязательно)' : ''}
          <textarea
            ref={field}
            rows={3}
            value={comment}
            onChange={(event) => {
              setComment(event.target.value)
              setLocalError(null)
            }}
          />
        </label>
        {(localError || error) && (
          <p className="error" role="alert">
            {localError ?? error?.message}
          </p>
        )}
        <div className="modal-actions">
          <button type="submit" disabled={isPending}>
            {isPending ? 'Сохраняем…' : 'Подтвердить'}
          </button>
          <button type="button" className="secondary" onClick={onClose}>
            Отмена
          </button>
        </div>
      </form>
    </div>
  )
}
