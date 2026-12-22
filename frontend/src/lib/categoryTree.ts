import type { Category } from '../api/client'

export type CategoryNode = Category & { children: CategoryNode[] }

// API отдаёт категории плоским списком со ссылкой на родителя: дерево строим на клиенте.
export function buildCategoryTree(categories: Category[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>(
    categories.map((category) => [category.slug, { ...category, children: [] }]),
  )
  const roots: CategoryNode[] = []
  for (const node of nodes.values()) {
    const parent = node.parent ? nodes.get(node.parent) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

/**
 * Цепочка категорий от корня до указанной — для хлебных крошек на странице товара.
 * Данные уже лежат в кэше категорий, отдельный запрос не нужен.
 */
export function categoryPath(categories: Category[], slug: string): Category[] {
  const bySlug = new Map(categories.map((category) => [category.slug, category]))
  const path: Category[] = []
  let current = bySlug.get(slug)
  // Защита от цикла: битые данные не должны подвешивать отрисовку.
  while (current && !path.includes(current)) {
    path.unshift(current)
    current = current.parent ? bySlug.get(current.parent) : undefined
  }
  return path
}
