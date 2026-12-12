const path = require('path');

// Load server/.env by absolute path so it works from any working directory.
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const mongoose = require('mongoose');
const { loadConfig } = require('./utils/config');

async function start() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    console.error(`[config] ${err.message}`);
    process.exit(1);
  }

  // Required after config is loaded so app.js sees CLIENT_ORIGIN.
  const app = require('./app');

  try {
    await mongoose.connect(config.mongodbUri);
    // Log the host only, never the URI (it contains credentials).
    console.log(`[db] MongoDB connected (host: ${mongoose.connection.host})`);
  } catch (err) {
    console.error(`[db] MongoDB connection failed: ${err.message}`);
    process.exit(1);
  }

  app.listen(config.port, () => {
    console.log(`[server] Listening on port ${config.port}`);
  });
}

start();
