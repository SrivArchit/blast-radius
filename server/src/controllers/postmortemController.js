const { matchedData } = require('express-validator');
const postmortemService = require('../services/postmortemService');

// Thin controllers. matchedData(body) is the whitelist (C4): summary, rootCause, actionItems.

async function get(req, res) {
  const postmortem = await postmortemService.getOrCreatePostmortem(req.userId, req.params.id);
  res.status(200).json({ postmortem });
}

async function update(req, res) {
  const fields = matchedData(req, { locations: ['body'] });
  const postmortem = await postmortemService.updatePostmortem(req.userId, req.params.id, fields);
  res.status(200).json({ postmortem });
}

module.exports = { get, update };
