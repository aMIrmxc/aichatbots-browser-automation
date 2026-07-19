export interface Settings {
  cdpPort: number;
  cdpEndpoint: string;
  browserExecutablePath: string | null;
  timeout: number;
  navigationTimeout: number;
  retryAttempts: number;
  retryDelay: number;
  logLevel: string;
  keep_tabs_open: boolean; // <-- NEW FEATURE
}

const settings: Settings = {
  cdpPort: 9222,
  cdpEndpoint: process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222',
  browserExecutablePath: process.env.BROWSER_PATH || null,
  timeout: 30000,
  navigationTimeout: 60000,
  retryAttempts: 3,
  retryDelay: 5000,
  logLevel: process.env.LOG_LEVEL || 'info',
  keep_tabs_open: true // <-- Set to false if you want tabs to close automatically
};

export default settings;