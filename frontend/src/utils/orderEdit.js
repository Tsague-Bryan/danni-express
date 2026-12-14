export function getEditableOrderArticles(order) {
  let articles = order?.articles;
  if (typeof articles === 'string') {
    try { articles = JSON.parse(articles); } catch (_) { articles = []; }
  }
  if (!Array.isArray(articles) || articles.length === 0) {
    articles = [{
      stock_id: order?.stock_id || null,
      produit_nom: order?.produit_nom || 'Produit',
      produit_couleur: order?.produit_couleur || '',
      quantite: order?.quantite || 1,
    }];
  }
  return articles.map((article) => ({
    ...article,
    quantite: String(article.quantite ?? 1),
  }));
}

export function getEditedOrderQuantity(articles = []) {
  return articles.reduce((total, article) => total + (Number.parseInt(article.quantite, 10) || 0), 0);
}
