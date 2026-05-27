/**
 * Normalize weight tiers and compute display pricing for PDP / API.
 */

function isBulkWeight(weight) {
  if (!weight) return false;
  if (weight.bulk === true) return true;
  const label = String(weight.label || '').toLowerCase();
  return label.includes('bulk') || label.includes('society');
}

function normalizeWeights(weights) {
  if (!Array.isArray(weights)) return [];
  return weights
    .map((w) => {
      const label = String(w?.label || '').trim() || 'Standard';
      const price = Number(w?.price) || 0;
      const originalPrice =
        w?.originalPrice != null
          ? Number(w.originalPrice)
          : w?.original_price != null
            ? Number(w.original_price)
            : null;
      return {
        label,
        price,
        originalPrice: Number.isFinite(originalPrice) && originalPrice > 0 ? originalPrice : null,
        bulk: isBulkWeight({ ...w, label }),
      };
    })
    .filter((w) => w.label);
}

function clampWeightIndex(weights, index, defaultIndex = 0) {
  const list = normalizeWeights(weights);
  if (!list.length) return 0;
  const i = Number(index);
  if (Number.isFinite(i) && i >= 0 && i < list.length) return i;
  const def = Number(defaultIndex);
  if (Number.isFinite(def) && def >= 0 && def < list.length) return def;
  return 0;
}

function getWeightAt(weights, index, defaultIndex = 0) {
  const list = normalizeWeights(weights);
  const idx = clampWeightIndex(list, index, defaultIndex);
  return list[idx] || null;
}

function getDefaultWeightIndex(weights, defaultIndex = 0) {
  return clampWeightIndex(weights, defaultIndex, defaultIndex);
}

function getRetailPrice(weights, index, defaultIndex = 0) {
  const w = getWeightAt(weights, index, defaultIndex);
  if (!w || w.bulk) return 0;
  return w.price;
}

/**
 * Strike price + discount badge for a tier.
 * Per-tier originalPrice wins; else product-level discount %; else product originalPrice.
 */
function getTierPricing(weight, productDiscount, productOriginalPrice) {
  if (!weight || weight.bulk) {
    return { price: 0, originalPrice: null, discount: null };
  }

  const price = Number(weight.price) || 0;
  const tierOriginal = weight.originalPrice;

  if (tierOriginal != null && tierOriginal > price) {
    const discount = Math.round((1 - price / tierOriginal) * 100);
    return { price, originalPrice: tierOriginal, discount: discount > 0 ? discount : null };
  }

  const discountPct = Number(productDiscount) || 0;
  if (discountPct > 0 && discountPct < 100) {
    const originalPrice = Math.round(price / (1 - discountPct / 100));
    return { price, originalPrice, discount: discountPct };
  }

  const productOriginal = Number(productOriginalPrice) || 0;
  if (productOriginal > price) {
    const discount = Math.round((1 - price / productOriginal) * 100);
    return { price, originalPrice: productOriginal, discount: discount > 0 ? discount : null };
  }

  return { price, originalPrice: null, discount: null };
}

module.exports = {
  isBulkWeight,
  normalizeWeights,
  clampWeightIndex,
  getWeightAt,
  getDefaultWeightIndex,
  getRetailPrice,
  getTierPricing,
};
