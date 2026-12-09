const normalized = value => String(value ?? '').trim().toLowerCase();

export function matchingRegisterProducts(products, query, category = 'all', exact = false) {
  const term = normalized(query);
  return products.filter(product => {
    if (category !== 'all' && product.category !== category) return false;
    return term === '' ? !exact : [product.name, product.code].some(value => {
      const field = normalized(value);
      return exact ? field === term : field.includes(term);
    });
  });
}
