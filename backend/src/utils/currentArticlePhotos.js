async function getCurrentArticlePhotos(livraisons, Stock) {
  const articlesByDelivery = new Map();
  const ids = new Set();
  const parsedByDelivery = new Map();

  for (const livraison of livraisons) {
    let articles = livraison.articles;
    if (typeof articles === 'string') {
      try { articles = JSON.parse(articles); } catch (_) { articles = []; }
    }
    if (!Array.isArray(articles)) articles = [];
    parsedByDelivery.set(livraison.id, articles);
    articles.forEach((article) => {
      const id = Number(article?.stock_id);
      if (Number.isInteger(id) && id > 0) ids.add(id);
    });
  }

  const currentStocks = ids.size
    ? await Stock.findAll({ where: { id: [...ids] }, attributes: ['id', 'photo_path'] })
    : [];
  const photosByStock = new Map(currentStocks.map((stock) => [Number(stock.id), stock.photo_path]));

  for (const [deliveryId, articles] of parsedByDelivery) {
    articlesByDelivery.set(deliveryId, articles.map((article) => ({
      ...article,
      photo_path: photosByStock.get(Number(article.stock_id)) || article.photo_path || null,
    })));
  }
  return articlesByDelivery;
}

module.exports = { getCurrentArticlePhotos };
