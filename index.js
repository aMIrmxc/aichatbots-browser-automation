const { chromium } = require('playwright');
const fs = require('fs/promises');
const path = require('path');
const yaml = require('yaml');
const settings = require('./config/settings');
const DynamicBotPage = require('./core/DynamicBotPage');

// تابع کمکی برای ایجاد توقف (تایمر)
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class UniversalBotEngine {
  constructor() {
    this.browser = null;
    this.context = null;
  }

  async connect() {
    try {
      this.browser = await chromium.connectOverCDP('http://localhost:9222');
      this.context = this.browser.contexts()[0];
      console.log('[Engine] Connected to browser via CDP');
    } catch (error) {
      console.error('[Engine] Failed to connect to browser:', error.message);
      throw error;
    }
  }

  async disconnect() {
    if (this.browser) {
      await this.browser.close();
      console.log('[Engine] Disconnected from browser');
    }
  }

  async loadProviderConfig(providerName) {
    const configPath = path.join(__dirname, 'config', 'providers', `${providerName}.yaml`);
    return yaml.parse(await fs.readFile(configPath, 'utf8'));
  }

  async loadWorkflow(workflowPath) {
    const indexPath = path.join(__dirname, 'workflows', workflowPath, 'index.yaml');
    return yaml.parse(await fs.readFile(indexPath, 'utf8'));
  }

  async ensureResultsDir(workflowName) {
    const resultsDir = path.join(__dirname, 'workflows', workflowName, 'results');
    try {
      await fs.mkdir(resultsDir, { recursive: true });
    } catch (error) {}
    return resultsDir;
  }

  async isWorkflowComplete(workflowName, providerName) {
    const donePath = path.join(__dirname, 'workflows', workflowName, 'results', `${providerName}.done`);
    try {
      await fs.access(donePath);
      return true;
    } catch {
      return false;
    }
  }

  async markWorkflowComplete(workflowName, providerName) {
    const resultsDir = await this.ensureResultsDir(workflowName);
    const donePath = path.join(resultsDir, `${providerName}.done`);
    await fs.writeFile(donePath, '');
  }

  async processAction(action, botPage, workflowName, providerName) {
    const { action: actionType, input, before_text, after_text } = action;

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

  // ---------------------------------------------------------
  // متد جدید: اجرای اکشن همراه با 3 بار تلاش مجدد و 5 ثانیه صبر
  // ---------------------------------------------------------
  async processActionWithRetry(action, botPage, workflowName, providerName) {
    const maxRetries = 3;
    const retryDelay = 5000; // 5 ثانیه

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        // تلاش برای اجرای اکشن
        await this.processAction(action, botPage, workflowName, providerName);
        return; // اگر موفق بود، از حلقه خارج شو
        
      } catch (error) {
        console.warn(`[Engine] ⚠️ Action '${action.action}' failed (Attempt ${attempt}/${maxRetries}). Error: ${error.message}`);
        
        if (attempt === maxRetries) {
          // اگر بار سوم هم شکست خورد، خطا را پرتاب کن تا کل این پروایدر لغو شود
          throw new Error(`Action '${action.action}' failed permanently after ${maxRetries} attempts.`);
        }
        
        console.log(`[Engine] ⏳ Waiting 5 seconds before retrying...`);
        await delay(retryDelay); // 5 ثانیه صبر کن
      }
    }
  }

  async runProvider(workflowName, providerName, steps) {
    if (await this.isWorkflowComplete(workflowName, providerName)) {
      console.log(`[Engine] Skipping ${providerName}, workflow already completed`);
      return;
    }

    const providerConfig = await this.loadProviderConfig(providerName);
    const page = await this.context.newPage();
    let botPage = null;

    try {
      console.log(`[Engine] Opening new tab for ${providerName}`);
      await page.goto(providerConfig.url, { waitUntil: 'domcontentloaded' });
      console.log(`[Engine] Page loaded: ${providerConfig.url}`);

      botPage = new DynamicBotPage(page, providerConfig);

      for (const step of steps) {
        console.log(`[Engine] Executing: ${step.action}`);
        // استفاده از متد جدید که دارای Retry است
        await this.processActionWithRetry(step, botPage, workflowName, providerName);
      }

      // این فایل فقط در صورتی ساخته می‌شود که تمام مراحل با موفقیت تمام شده باشند
      await this.markWorkflowComplete(workflowName, providerName);
      console.log(`[Engine] Completed provider: ${providerName}`);

    } finally {
      // طبق درخواست شما: تب مرورگر باز می‌ماند (کامنت شده است)
      /*
      if (botPage && botPage.page) {
        await botPage.page.close().catch(() => {});
      } else {
        await page.close().catch(() => {});
      }
      */
    }
  }

  async scanWorkflows() {
    const workflowsDir = path.join(__dirname, 'workflows');
    const entries = await fs.readdir(workflowsDir, { withFileTypes: true });
    const workflowFolders = entries
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .sort();

    console.log(`[Engine] Found ${workflowFolders.length} workflow(s): ${workflowFolders.join(', ')}`);
    return workflowFolders;
  }

  async runWorkflow(workflowName) {
    console.log(`\n[Engine] Processing workflow: ${workflowName}`);

    const workflow = await this.loadWorkflow(workflowName);
    const providers = workflow.providers || [];
    const steps = workflow.steps || [];

    for (const providerName of providers) {
      try {
        await this.runProvider(workflowName, providerName, steps);
      } catch (error) {
        // اگر اکشنی بعد از 3 بار تست با خطا مواجه شود، اینجا کنترل می‌شود
        // پروایدر فعلی متوقف می‌شود و حلقه سراغ پروایدر بعدی می‌رود
        console.error(`[Engine] ❌ Skipping to next provider. Reason: ${error.message}`);
      }
    }
  }

  async run() {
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