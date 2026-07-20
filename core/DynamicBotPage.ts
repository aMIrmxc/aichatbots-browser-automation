import { Page } from 'playwright';
import * as fs from 'fs';
import * as path from 'path';

import settings from '../config/settings';

// --- TypeScript Interfaces ---
export interface Selectors {
  is_generating_indicator: string;
  chat_input: string;
  send_button: string;
  copy_button: string;
  edit_button: string;
  response_block?: string;
}

export interface ProviderConfig {
  url: string;
  selectors: Selectors;
}

class DynamicBotPage {
  public page: Page;
  public config: ProviderConfig;
  public selectors: Selectors;

  constructor(page: Page, providerConfig: ProviderConfig) {
    this.page = page;
    this.config = providerConfig;
    this.selectors = providerConfig.selectors;
  }

  // --- NEW: Helper method to ensure generation completes ---
  private async _waitForGenerationToComplete(): Promise<void> {
    // 1. Give the UI a short moment to register the click and start the animation
    await this.page.waitForTimeout(1000);

    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    
    // 2. Wait for the generating indicator to appear (catch if it happens too fast)
    await indicator.waitFor({ state: "attached", timeout: 5000 }).catch(() => {});
    
    // 3. Wait for the generating indicator to disappear (AI is done typing)
    // Timeout set to 3 minutes (180000ms) for long AI responses
    await indicator.waitFor({ state: "hidden", timeout: 180000 });
    
    // 4. Give the UI a tiny breather before the next action
    await this.page.waitForTimeout(500);
  }

  async send_message(input: string): Promise<void> {
    // Ensure no previous generation is running
    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    if ((await indicator.count()) > 0) {
      await indicator.waitFor({ state: "hidden", timeout: 120000 });
    }

    const inputLocator = this.page.locator(this.selectors.chat_input);
    await inputLocator.waitFor({ state: "visible", timeout: 90000 });
    await inputLocator.fill(input);

    const sendBtn = this.page.locator(this.selectors.send_button);
    await sendBtn.waitFor({ state: "visible", timeout: 30000 });
    await sendBtn.click();

    // WAIT UNTIL RESPONSE IS COMPLETE BEFORE PROCEEDING TO NEXT ACTION
    await this._waitForGenerationToComplete();
  }

  async save_response(workflowPath: string, botName: string, beforeText: string = "", afterText: string = ""): Promise<void> {
    // Because send_message/edit_message already wait for completion, 
    // we only need a minor safety check here.
    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    await indicator.waitFor({ state: "hidden", timeout: 120000 }).catch(() => {});

    // Find copy buttons
    const copyButtons = this.page.locator(this.selectors.copy_button);
    await copyButtons.last().waitFor({ state: "attached", timeout: 10000 }).catch(() => {});

    const count = await copyButtons.count();
    if (count === 0) {
      throw new Error(`No copy buttons found for selector: ${this.selectors.copy_button}`);
    }

    const lastCopyBtn = copyButtons.nth(count - 1);

    // Grant clipboard permissions
    await this.page.context().grantPermissions(["clipboard-read", "clipboard-write"]);

    // Click with force
    await lastCopyBtn.click({ force: true });

    // Wait for text to hit the system clipboard
    await this.page.waitForTimeout(1000);

    // Read clipboard
    const text: string = await this.page.evaluate(async () => {
      return await navigator.clipboard.readText();
    });

    // FIX IMPLEMENTED: Throw error if empty so the Retry Mechanism kicks in
    if (!text || text.trim() === "") {
      throw new Error(`Clipboard was empty after clicking copy on ${botName}`);
    }

    // Save to file
    const resultsDir = path.join("workflows", workflowPath, "results");
    if (!fs.existsSync(resultsDir)) {
      fs.mkdirSync(resultsDir, { recursive: true });
    }

    const filePath = path.join(resultsDir, `${botName}.md`);
    const content = `${beforeText}${text.trim()}${afterText}\n`;

    if (fs.existsSync(filePath)) {
      fs.appendFileSync(filePath, content);
    } else {
      fs.writeFileSync(filePath, content);
    }
  }

  async edit_message(input: string, offset: number = 0): Promise<void> {
    const editButtons = this.page.locator(this.selectors.edit_button);

    await editButtons.last().waitFor({ state: "attached", timeout: 10000 }).catch(() => {});

    const count = await editButtons.count();
    if (count === 0) {
      throw new Error(`No edit buttons found for selector: ${this.selectors.edit_button}`);
    }

    const targetIndex = count - 1 - offset;

    if (targetIndex < 0 || targetIndex >= count) {
      throw new Error(`Invalid edit_message offset. Total buttons: ${count}, Requested offset: ${offset}`);
    }

    const targetEditBtn = editButtons.nth(targetIndex);
    await targetEditBtn.click({ force: true });

    const inputLocator = this.page.locator(this.selectors.chat_input);
    await inputLocator.waitFor({ state: "visible", timeout: 30000 });
    await inputLocator.fill(input);

    const sendBtn = this.page.locator(this.selectors.send_button);
    await sendBtn.click();

    // WAIT UNTIL RE-GENERATION IS COMPLETE BEFORE PROCEEDING TO NEXT ACTION
    await this._waitForGenerationToComplete();
  }

  async new_chat(): Promise<void> {
    const currentPage = this.page;
    const context = currentPage.context();
    const url = this.config.url;

    // بررسی تنظیمات برای بستن یا باز گذاشتن تب فعلی
    if (!settings.keep_tabs_open) {
      console.log(`[BotPage] keep_tabs_open is false. Closing current tab...`);
      await currentPage.close().catch(() => {});
    } else {
      console.log(`[BotPage] keep_tabs_open is true. Leaving current tab open...`);
    }

    // در هر دو حالت، یک تب کاملاً جدید باز می‌شود
    console.log(`[BotPage] Opening a new tab for new chat: ${url}`);
    const newPage = await context.newPage();
    await newPage.goto(url, { waitUntil: "networkidle", timeout: 90000 });
    
    // آپدیت کردن رفرنس صفحه تا اکشن‌های بعدی روی این تب جدید اعمال شوند
    this.page = newPage;
  }
}

export default DynamicBotPage;