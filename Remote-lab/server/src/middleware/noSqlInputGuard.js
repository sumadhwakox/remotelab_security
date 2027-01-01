function containsMongoOperator(value, depth = 0) {
  if (depth > 12) return true;
  if (Array.isArray(value)) return value.some((item) => containsMongoOperator(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([key, child]) => key.startsWith('$') || key.includes('.') || containsMongoOperator(child, depth + 1));
  }
  return false;
}

function noSqlInputGuard(req, res, next) {
  if (containsMongoOperator(req.body)) {
    return res.status(400).json({ message: 'Request contains unsupported query operators.' });
  }
  next();
}

module.exports = noSqlInputGuard;
