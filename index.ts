import { chromium, Browser, BrowserContext } from 'playwright';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as yaml from 'yaml';
import DynamicBotPage, { ProviderConfig } from './core/DynamicBotPage';

// --- NEW: Import settings ---
import settings from './config/settings';

interface ActionStep {
  action: string;
  input?: string;
  before_text?: string;
  after_text?: string;
}

interface WorkflowConfig {
  providers: string[];
  steps: ActionStep[];
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class UniversalBotEngine {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;

  async connect(): Promise<void> {
    try {
      // --- CHANGED: Use endpoint from settings ---
      this.browser = await chromium.connectOverCDP(settings.cdpEndpoint);
      this.context = this.browser.contexts()[0];
      console.log(`[Engine] Connected to browser via CDP at ${settings.cdpEndpoint}`);
    } catch (error: any) {
      console.error('[Engine] Failed to connect to browser:', error.message);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.browser) {
      // Note: We don't close the actual browser here when using CDP, we just disconnect.
      await this.browser.close(); 
      console.log('[Engine] Disconnected from browser');
    }
  }

  async loadProviderConfig(providerName: string): Promise<ProviderConfig> {
    const configPath = path.join(__dirname, 'config', 'providers', `${providerName}.yaml`);
    const fileContent = await fs.readFile(configPath, 'utf8');
    return yaml.parse(fileContent);
  }

  async loadWorkflow(workflowPath: string): Promise<WorkflowConfig> {
    const indexPath = path.join(__dirname, 'workflows', workflowPath, 'index.yaml');
    const fileContent = await fs.readFile(indexPath, 'utf8');
    return yaml.parse(fileContent);
  }

  async ensureResultsDir(workflowName: string): Promise<string> {
    const resultsDir = path.join(__dirname, 'workflows', workflowName, 'results');
    try {
      await fs.mkdir(resultsDir, { recursive: true });
    } catch (error) {}
    return resultsDir;
  }

  async isWorkflowComplete(workflowName: string, providerName: string): Promise<boolean> {
    const donePath = path.join(__dirname, 'workflows', workflowName, 'results', `${providerName}.done`);
    try {
      await fs.access(donePath);
      return true;
    } catch {
      return false;
    }
  }

  async markWorkflowComplete(workflowName: string, providerName: string): Promise<void> {
    const resultsDir = await this.ensureResultsDir(workflowName);
    const donePath = path.join(resultsDir, `${providerName}.done`);
    await fs.writeFile(donePath, '');
  }

  async processAction(action: ActionStep, botPage: DynamicBotPage, workflowName: string, providerName: string): Promise<void> {
    const { action: actionType, input = "", before_text = "", after_text = "" } = action;

    if (actionType === 'send_message') {
      await botPage.send_message(input);
    } 
    else if (actionType === 'save_response') {
      await botPage.save_response(workflowName, providerName, before_text, after_text);
    } 
    else if (actionType.startsWith('edit_message')) {
      let offset = 0; 
      const match = actionType.match(/^edit_message_(\d+)$/);
      if (match) {
        offset = parseInt(match[1], 10);
      }
      await botPage.edit_message(input, offset);
    } 
    else if (actionType === 'new_chat') {
      await botPage.new_chat();
    } 
    else {
      console.warn(`[Engine] Unknown action: ${actionType}`);
    }
  }

  async processActionWithRetry(action: ActionStep, botPage: DynamicBotPage, workflowName: string, providerName: string): Promise<void> {
    // --- CHANGED: Use retry limits from settings ---
    const maxRetries = settings.retryAttempts;
    const retryDelay = settings.retryDelay; 

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        await this.processAction(action, botPage, workflowName, providerName);
        return; 
        
      } catch (error: any) {
        console.warn(`[Engine] ⚠️ Action '${action.action}' failed (Attempt ${attempt}/${maxRetries}). Error: ${error.message}`);
        
        if (attempt === maxRetries) {
          throw new Error(`Action '${action.action}' failed permanently after ${maxRetries} attempts.`);
        }
        
        console.log(`[Engine] ⏳ Waiting ${retryDelay / 1000} seconds before retrying...`);
        await delay(retryDelay);
      }
    }
  }

async runProvider(workflowName: string, providerName: string, steps: ActionStep[]): Promise<void> {
    if (await this.isWorkflowComplete(workflowName, providerName)) {
      console.log(`[Engine] Skipping ${providerName}, workflow already completed`);
      return;
    }

    if (!this.context) {
        throw new Error("Browser context is not initialized.");
    }

    const providerConfig = await this.loadProviderConfig(providerName);
    
    // متغیرهای مربوط به تب
    let page: import('playwright').Page | null = null;
    let isExistingTab = false;

    // --- منطق جدید: جستجو در تب‌های باز در صورت فعال بودن تنظیمات ---
    if (settings.use_existing_tabs) {
      try {
        const providerDomain = new URL(providerConfig.url).hostname.replace('www.', '');
        const pages = this.context.pages(); // گرفتن تمام تب‌های باز
        
        for (const p of pages) {
          if (p.url().includes(providerDomain)) {
            page = p;
            isExistingTab = true;
            console.log(`[Engine] Found existing tab for ${providerName} (${p.url()})`);
            
            // آوردن تب به جلو (Focus)
            await page.bringToFront();
            break;
          }
        }
      } catch (error) {
        console.warn(`[Engine] Error parsing provider URL for ${providerName}. Falling back to new tab.`);
      }
    }

    // اگر تبی پیدا نشد یا تنظیمات غیرفعال بود، تب جدید باز کن
    if (!page) {
      console.log(`[Engine] Opening new tab for ${providerName}`);
      page = await this.context.newPage();
      await page.goto(providerConfig.url, { waitUntil: 'domcontentloaded' });
      console.log(`[Engine] Page loaded: ${providerConfig.url}`);
    } else {
      console.log(`[Engine] Using already open tab for ${providerName}, skipping navigation.`);
    }

    let botPage: DynamicBotPage | null = null;

    try {
      botPage = new DynamicBotPage(page, providerConfig);

      for (const step of steps) {
        console.log(`[Engine] Executing: ${step.action}`);
        await this.processActionWithRetry(step, botPage, workflowName, providerName);
      }

      await this.markWorkflowComplete(workflowName, providerName);
      console.log(`[Engine] Completed provider: ${providerName}`);

    } finally {
      if (!settings.keep_tabs_open) {
        // در صورتی که تب از قبل باز بوده (دستی باز کردید)، بهتر است آن را نبندیم
        if (isExistingTab) {
          console.log(`[Engine] Leaving tab open for ${providerName} because it was an existing manual tab.`);
        } else {
          console.log(`[Engine] Closing tab for ${providerName}...`);
          if (botPage && botPage.page && !botPage.page.isClosed()) {
            await botPage.page.close().catch(() => {});
          } else if (page && !page.isClosed()) {
            await page.close().catch(() => {});
          }
        }
      } else {
        console.log(`[Engine] Leaving tab open for ${providerName} (keep_tabs_open is true)`);
      }
    }
  }

  async scanWorkflows(): Promise<string[]> {
    const workflowsDir = path.join(__dirname, 'workflows');
    const entries = await fs.readdir(workflowsDir, { withFileTypes: true });
    const workflowFolders = entries
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .sort();

    console.log(`[Engine] Found ${workflowFolders.length} workflow(s): ${workflowFolders.join(', ')}`);
    return workflowFolders;
  }

  async runWorkflow(workflowName: string): Promise<void> {
    console.log(`\n[Engine] Processing workflow: ${workflowName}`);

    const workflow = await this.loadWorkflow(workflowName);
    const providers = workflow.providers || [];
    const steps = workflow.steps || [];

    for (const providerName of providers) {
      try {
        await this.runProvider(workflowName, providerName, steps);
      } catch (error: any) {
        console.error(`[Engine] ❌ Skipping to next provider. Reason: ${error.message}`);
      }
    }
  }

  async run(): Promise<void> {
    try {
      await this.connect();
      const workflows = await this.scanWorkflows();

      for (const workflowName of workflows) {
        await this.runWorkflow(workflowName);
      }

      console.log('\n[Engine] All workflows completed');
    } catch (error) {
      console.error('[Engine] Fatal error:', error);
    } finally {
      await this.disconnect();
    }
  }
}

const engine = new UniversalBotEngine();
engine.run().catch(console.error);