import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'

import { api, toApiError } from '../api/client'
import { productQuery, reviewsQuery } from '../api/queries'
import { applyServerErrors } from '../lib/serverErrors'
import RatingInput from './RatingInput'

// Самостоятельное задание №1: схема оценки и текста повторяет правила модели,
// но решающая проверка — серверная (уникальность отзыва на товар).
const schema = z.object({
  rating: z.number().int().min(1, 'Поставьте оценку').max(5),
  text: z
    .string()
    .trim()
    .min(10, 'Расскажите хотя бы в двух словах')
    .max(2000, 'Не длиннее 2000 символов'),
})
type ReviewFormValues = z.infer<typeof schema>

export default function ReviewForm({ slug }: { slug: string }) {
  const queryClient = useQueryClient()
  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors },
  } = useForm<ReviewFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { rating: 5, text: '' },
  })

  const submit = useMutation({
    mutationFn: async (values: ReviewFormValues) => {
      const { data, error, response } = await api.POST('/api/catalog/products/{slug}/reviews/', {
        params: { path: { slug } },
        body: values,
      })
      if (error) throw toApiError(response, error)
      return data
    },
    onError: (error) => applyServerErrors(error, setError, ['rating', 'text']),
    onSuccess: () => {
      reset()
      // Отзыв меняет и список отзывов, и рейтинг в карточке товара.
      void queryClient.invalidateQueries({ queryKey: reviewsQuery(slug).queryKey })
      void queryClient.invalidateQueries({ queryKey: productQuery(slug).queryKey })
    },
  })

  return (
    <form className="form review-form" onSubmit={handleSubmit((values) => submit.mutate(values))}>
      <h3>Оставить отзыв</h3>
      {/* Ошибки-списки («Вы уже оставили отзыв…») не имеют полей, поэтому попадают
          в errors.root и показываются над формой. */}
      {errors.root && (
        <p className="error" role="alert">
          {errors.root.message}
        </p>
      )}
      <Controller
        control={control}
        name="rating"
        render={({ field }) => (
          <RatingInput value={field.value} onChange={field.onChange} label="Оценка" />
        )}
      />
      {errors.rating && <p className="error">{errors.rating.message}</p>}
      <label>
        Отзыв
        <textarea rows={4} {...register('text')} />
      </label>
      {errors.text && <p className="error">{errors.text.message}</p>}
      <button type="submit" disabled={submit.isPending}>
        {submit.isPending ? 'Отправляем…' : 'Отправить отзыв'}
      </button>
    </form>
  )
}
