import { screen } from '@testing-library/react'
import { expect, test } from 'vitest'

import { categories } from '../test/fixtures'
import { renderRoute } from '../test/render'
import Breadcrumbs from './Breadcrumbs'

test('хлебные крошки показывают цепочку родителей категории', () => {
  renderRoute(<Breadcrumbs categories={categories} slug="programming" />)
  const nav = screen.getByRole('navigation', { name: 'Хлебные крошки' })
  expect(nav).toHaveTextContent('Все товары / Книги / Программирование')
  expect(screen.getByRole('link', { name: 'Книги' })).toHaveAttribute('href', '/?category=books')
})
