const { matchedData } = require('express-validator');
const authService = require('../services/authService');

// Thin controllers: take the validated, sanitised fields, call the service,
// send the response. matchedData also drops any field we did not validate.

async function register(req, res) {
  const { email, password } = matchedData(req);
  const result = await authService.register(email, password);
  res.status(201).json(result);
}

async function login(req, res) {
  const { email, password } = matchedData(req);
  const result = await authService.login(email, password);
  res.status(200).json(result);
}

async function me(req, res) {
  const user = await authService.getCurrentUser(req.userId);
  res.status(200).json({ user });
}

module.exports = { register, login, me };
