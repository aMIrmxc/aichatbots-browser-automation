const { chromium } = require('playwright');
const fs = require('fs');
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
    const cdpHttpUrl = settings.cdpEndpoint;

    try {
      const response = await fetch(`${cdpHttpUrl}/json/version`);
      const data = await response.json();
      const wsUrl = data.webSocketDebuggerUrl;

      this.browser = await chromium.connectOverCDP(wsUrl);
      this.context = this.browser.contexts()[0] || await this.browser.newContext();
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

  loadProviderConfig(providerName) {
    const configPath = path.join(__dirname, 'config', 'providers', `${providerName}.yaml`);
    if (!fs.existsSync(configPath)) {
      throw new Error(`Provider config not found: ${configPath}`);
    }
    const content = fs.readFileSync(configPath, 'utf8');
    return yaml.parse(content);
  }

  loadWorkflow(workflowPath) {
    const indexPath = path.join(__dirname, 'workflows', workflowPath, 'index.yaml');
    if (!fs.existsSync(indexPath)) {
      throw new Error(`Workflow config not found: ${indexPath}`);
    }
    const content = fs.readFileSync(indexPath, 'utf8');
    return yaml.parse(content);
  }

  resultExists(workflowName, providerName) {
    const resultPath = path.join(__dirname, 'workflows', workflowName, 'results', `${providerName}.md`);
    return fs.existsSync(resultPath);
  }

  async processAction(action, botPage, workflowName, providerName) {
    const { action: actionType, input, before_text, after_text } = action;

    switch (actionType) {
      case 'send_message':
        await botPage.send_message(input);
        break;
      case 'save_response':
        await botPage.save_response(
          workflowName,
          providerName,
          before_text || '### Response\n\n',
          after_text || '\n---\n'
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

  async runWorkflow(workflowName) {
    console.log(`\n[Engine] Processing workflow: ${workflowName}`);

    const workflow = this.loadWorkflow(workflowName);
    const providers = workflow.providers || [];
    const steps = workflow.steps || [];

    for (const providerName of providers) {
      if (this.resultExists(workflowName, providerName)) {
        console.log(`[Engine] Skipping ${providerName}, result already exists`);
        continue;
      }

      console.log(`[Engine] Starting provider: ${providerName}`);

      let page = null;
      let retries = 0;

      while (retries < settings.retryAttempts) {
        try {
          const providerConfig = this.loadProviderConfig(providerName);

          page = await this.context.newPage();
          console.log(`[Engine] Opening new tab for ${providerName}`);
          await page.goto(providerConfig.url, { waitUntil: 'networkidle', timeout: settings.navigationTimeout });
          console.log(`[Engine] Page loaded: ${providerConfig.url}`);

          const botPage = new DynamicBotPage(page, providerConfig);

          for (const step of steps) {
            console.log(`[Engine] Executing: ${step.action}`);
            await this.processAction(step, botPage, workflowName, providerName);
          }

          await page.close();
          console.log(`[Engine] Completed provider: ${providerName}`);
          break;

        } catch (error) {
          console.error(`[Engine] Error on ${providerName} (attempt ${retries + 1}):`, error.message);
          if (page) {
            try {
              await page.close();
            } catch (e) {}
          }
          retries++;
          if (retries >= settings.retryAttempts) {
            console.error(`[Engine] Max retries reached for ${providerName}, moving on`);
          } else {
            await new Promise(resolve => setTimeout(resolve, settings.retryDelay));
          }
        }
      }
    }
  }

  async scanWorkflows() {
    const workflowsDir = path.join(__dirname, 'workflows');
    const entries = fs.readdirSync(workflowsDir, { withFileTypes: true });
    const workflowFolders = entries
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .sort();

    console.log(`[Engine] Found ${workflowFolders.length} workflow(s): ${workflowFolders.join(', ')}`);
    return workflowFolders;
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