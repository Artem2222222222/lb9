import { useRef, type KeyboardEvent } from 'react'

const STARS = [1, 2, 3, 4, 5]

/** Оценка звёздами, доступная с клавиатуры.
 *
 * Роли radiogroup/radio и стрелки влево-вправо повторяют поведение радиокнопок:
 * без этого «звёздочки» были бы доступны только мышью. Работает в паре
 * с react-hook-form через Controller.
 */
export default function RatingInput({
  value,
  onChange,
  label = 'Оценка',
}: {
  value: number
  onChange: (value: number) => void
  label?: string
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  function select(index: number) {
    const next = STARS[(index + STARS.length) % STARS.length]
    onChange(next)
    buttons.current[next - 1]?.focus()
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      select(index + 1)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      select(index - 1)
    }
  }

  return (
    <div className="rating" role="radiogroup" aria-label={label}>
      {STARS.map((star, index) => (
        <button
          key={star}
          ref={(element) => {
            buttons.current[index] = element
          }}
          type="button"
          role="radio"
          aria-checked={value === star}
          aria-label={`${star} из 5`}
          className={star <= value ? 'star on' : 'star'}
          tabIndex={value === star ? 0 : -1}
          onClick={() => onChange(star)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          ★
        </button>
      ))}
      <span className="muted">{value} из 5</span>
    </div>
  )
}
