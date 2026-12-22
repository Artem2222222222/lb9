import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router'

import { ordersQuery } from '../api/orders'
import Pagination from '../components/Pagination'
import { formatDate, formatPrice } from '../lib/format'

export default function OrdersPage() {
  const [searchParams] = useSearchParams()
  // Номер страницы живёт в адресе: ссылку на третью страницу заказов можно отправить.
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const { data, isPending, isError, error, isPlaceholderData } = useQuery(ordersQuery({ page }))

  if (isPending) return <p className="muted">Загрузка…</p>
  if (isError) return <p className="error">Не удалось загрузить заказы: {error.message}</p>

  return (
    <section className="details">
      <h1>Мои заказы</h1>
      {data.results.length === 0 ? (
        <p className="muted">
          Заказов пока нет. <Link to="/">В каталог</Link>
        </p>
      ) : (
        <>
          <table className={isPlaceholderData ? 'table stale' : 'table'}>
            <tbody>
              {data.results.map((order) => (
                <tr key={order.id}>
                  <td>
                    <Link to={`/orders/${order.id}`}>Заказ №{order.id}</Link>
                  </td>
                  <td>{formatDate(order.created_at)}</td>
                  <td>{order.status_display}</td>
                  <td>{formatPrice(order.total)}</td>
                </tr>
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
