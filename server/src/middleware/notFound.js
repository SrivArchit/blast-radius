// Express 5: registered with app.use and no path, after all routers,
// so it only runs when no route matched.
function notFound(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: 'Route not found', details: [] },
  });
}

module.exports = notFound;
