import { expect, test } from 'vitest'

import { categories } from '../test/fixtures'
import { buildCategoryTree, categoryPath } from './categoryTree'

test('дочерние категории вкладываются в родительские', () => {
  const tree = buildCategoryTree(categories)
  expect(tree.map((node) => node.slug)).toEqual(['books', 'electronics'])
  expect(tree[0].children.map((node) => node.slug)).toEqual(['programming'])
})

test('цепочка родителей ведёт от корня к самой категории', () => {
  expect(categoryPath(categories, 'programming').map((node) => node.slug)).toEqual([
    'books',
    'programming',
  ])
  expect(categoryPath(categories, 'electronics').map((node) => node.slug)).toEqual(['electronics'])
})

test('неизвестная категория не даёт крошек', () => {
  expect(categoryPath(categories, 'nope')).toEqual([])
})
