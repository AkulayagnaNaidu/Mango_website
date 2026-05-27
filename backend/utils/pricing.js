const { calculateCartTotals } = require('../services/catalogService');

function rupeesToPaise(rupees) {
  return Math.round(Number(rupees) * 100);
}

module.exports = { calculateCartTotals, rupeesToPaise };
