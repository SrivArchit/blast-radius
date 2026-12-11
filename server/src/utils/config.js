const REQUIRED = ['MONGODB_URI', 'JWT_SECRET'];

// Reads configuration from process.env. Throws one clear error naming every
// missing required variable, so startup fails fast instead of half-working.
function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((name) => !env[name] || !env[name].trim());
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. ` +
        'Copy server/.env.example to server/.env and fill them in.'
    );
  }

  return {
    port: Number(env.PORT) || 4000,
    mongodbUri: env.MONGODB_URI,
    jwtSecret: env.JWT_SECRET,
    jwtExpiresIn: env.JWT_EXPIRES_IN || '1d',
    clientOrigin: env.CLIENT_ORIGIN || 'http://localhost:5173',
  };
}

module.exports = { loadConfig };
