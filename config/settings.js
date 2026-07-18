module.exports = {
  cdpPort: 9222,
  cdpEndpoint: process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222',
  browserExecutablePath: process.env.BROWSER_PATH || null,
  timeout: 30000,
  navigationTimeout: 60000,
  retryAttempts: 3,
  retryDelay: 2000,
  logLevel: process.env.LOG_LEVEL || 'info'
};