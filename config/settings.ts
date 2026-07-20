export interface Settings {
  cdpEndpoint: string;
  // browserExecutablePath: string | null;
  retryAttempts: number;
  retryDelay: number;
  // logLevel: string;
  keep_tabs_open: boolean; 
  use_existing_tabs: boolean; 

}

const settings: Settings = {
  cdpEndpoint: process.env.CDP_ENDPOINT || 'http://127.0.0.1:9222',
  // browserExecutablePath: process.env.BROWSER_PATH || null,

  retryAttempts: 3,
  retryDelay: 5000,

  // logLevel: process.env.LOG_LEVEL || 'info',
  
  keep_tabs_open: true , // <-- Set to false if you want tabs to close automatically


  use_existing_tabs: true //   اگر true باشد، ابتدا بین تب‌های باز می‌گردد  اگر false باشد، همیشه تب جدید باز می‌کند

};

export default settings;