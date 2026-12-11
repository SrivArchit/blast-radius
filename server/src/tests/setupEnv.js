// Runs before every test file. Tests set their own env and never load .env,
// so they can never reach Atlas. The DB URI comes from mongodb-memory-server.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-do-not-use-in-production';
process.env.JWT_EXPIRES_IN = '1h';
process.env.CLIENT_ORIGIN = 'http://localhost:5173';
delete process.env.MONGODB_URI;
