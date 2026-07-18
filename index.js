const { chromium } = require('playwright');
const fs = require('fs/promises');
const path = require('path');
const yaml = require('yaml');
const settings = require('./config/settings');
const DynamicBotPage = require('./core/DynamicBotPage');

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
    const { action: actionType, input } = action;

    switch (actionType) {
      case 'send_message':
        await botPage.send_message(input);
        break;
      case 'save_response':
        await botPage.save_response(
          workflowName,
          providerName,
          action.before_text,
          action.after_text
        );
        break;
      case 'edit_message':
        await botPage.edit_message(input);
        break;
      case 'new_chat':
        await botPage.new_chat();
        break;
      default:
        console.warn(`[Engine] Unknown action: ${actionType}`);
    }
  }

  async runProvider(workflowName, providerName, steps) {
    if (await this.isWorkflowComplete(workflowName, providerName)) {
      console.log(`[Engine] Skipping ${providerName}, workflow already completed`);
      return;
    }

    const providerConfig = await this.loadProviderConfig(providerName);
    const page = await this.context.newPage();

    try {
      console.log(`[Engine] Opening new tab for ${providerName}`);
      await page.goto(providerConfig.url, { waitUntil: 'domcontentloaded' });
      console.log(`[Engine] Page loaded: ${providerConfig.url}`);

      const botPage = new DynamicBotPage(page, providerConfig);

      for (const step of steps) {
        console.log(`[Engine] Executing: ${step.action}`);
        await this.processAction(step, botPage, workflowName, providerName);
      }

      await this.markWorkflowComplete(workflowName, providerName);
      console.log(`[Engine] Completed provider: ${providerName}`);

    } finally {
      await page.close();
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
      await this.runProvider(workflowName, providerName, steps);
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