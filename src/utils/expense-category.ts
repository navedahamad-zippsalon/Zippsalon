const expenseCategoryTranslationKeys: Record<string, string> = {
  rent: 'rent',
  electricity: 'electricity',
  'products & supplies': 'products_supplies',
  salary: 'salary',
  marketing: 'marketing',
  repairs: 'repairs',
  misc: 'misc',
  miscellaneous: 'misc',
}

export function getExpenseCategoryTranslationKey(name: string) {
  return expenseCategoryTranslationKeys[name.trim().toLowerCase()]
}
