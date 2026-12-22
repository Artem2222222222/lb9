import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { api, toApiError, type Order, type OrderStatus } from '../api/client'
import { ordersQuery } from '../api/orders'
import Pagination from '../components/Pagination'
import { formatDate, formatPrice } from '../lib/format'
import { statusLabels, transitionLabels } from '../lib/statuses'
import StatusDialog from './StatusDialog'

const statuses = Object.keys(statusLabels) as OrderStatus[]

function isStatus(value: string | null): value is OrderStatus {
  return value !== null && (statuses as string[]).includes(value)
}

function OrderRow({ order }: { order: Order }) {
  const queryClient = useQueryClient()
  const [dialogStatus, setDialogStatus] = useState<OrderStatus | null>(null)
  // Кнопка, которая открыла окно: на неё же возвращается фокус после закрытия.
  const trigger = useRef<HTMLButtonElement | null>(null)

  const change = useMutation({
    mutationFn: async ({ status, comment }: { status: OrderStatus; comment: string }) => {
      const { data, error, response } = await api.POST('/api/orders/{id}/status/', {
        params: { path: { id: order.id } },
        body: { status, comment },
      })
      if (error) throw toApiError(response, error)
      return data
    },
    onSuccess: () => {
      close()
      void queryClient.invalidateQueries({ queryKey: ['orders'] })
    },
  })

  function close() {
    setDialogStatus(null)
    change.reset()
    trigger.current?.focus()
  }

  return (
    <tr>
      <td>
        <Link to={`/orders/${order.id}`}>№{order.id}</Link>
      </td>
      <td>{formatDate(order.created_at)}</td>
      <td>{order.full_name}</td>
      <td>{formatPrice(order.total)}</td>
      <td>{order.status_display}</td>
      <td className="actions">
        {/* Кнопки строятся по allowed_transitions из API: автомат статусов
            (Order.TRANSITIONS) не продублирован на клиенте. */}
        {order.allowed_transitions.map((status) => (
          <button
            key={status}
            type="button"
            className={status === 'cancelled' ? 'secondary' : undefined}
            disabled={change.isPending}
            onClick={(event) => {
              trigger.current = event.currentTarget
              change.reset()
              setDialogStatus(status)
            }}
          >
            {transitionLabels[status]}
          </button>
        ))}
        {dialogStatus && (
          <StatusDialog
            orderId={order.id}
            status={dialogStatus}
            isPending={change.isPending}
            error={change.error}
            onConfirm={(comment) => change.mutate({ status: dialogStatus, comment })}
            onClose={close}
          />
        )}
      </td>
    </tr>
  )
}

export default function ManagerOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const statusParam = searchParams.get('status')
  const status = isStatus(statusParam) ? statusParam : undefined
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const { data, isPending, isError, error, isPlaceholderData } = useQuery(
    ordersQuery({ status, page }),
  )

  function updateParams(next: Record<string, string>) {
    // Смена фильтра сбрасывает страницу: у нового фильтра страниц может быть меньше.
    setSearchParams(next)
  }

  return (
    <section className="details">
      <h1>Заказы магазина</h1>
      <label>
        Статус{' '}
        <select
          value={status ?? ''}
          onChange={(event) =>
            updateParams(event.target.value ? { status: event.target.value } : {})
          }
        >
          <option value="">Все</option>
          {statuses.map((value) => (
            <option key={value} value={value}>
              {statusLabels[value]}
            </option>
          ))}
        </select>
      </label>
      {isPending ? (
        <p className="muted">Загрузка…</p>
      ) : isError ? (
        <p className="error">{error.message}</p>
      ) : data.results.length === 0 ? (
        <p className="muted">Заказов нет.</p>
      ) : (
        <>
          <table className={isPlaceholderData ? 'table stale' : 'table'}>
            <tbody>
              {data.results.map((order) => (
                <OrderRow key={order.id} order={order} />
              ))}
            </tbody>
          </table>
          <Pagination
            count={data.count}
            resultsOnPage={data.results.length}
            hasNext={!!data.next}
          />
        </>
      )}
    </section>
  )
}
