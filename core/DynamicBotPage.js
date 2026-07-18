const fs = require('fs');
const path = require('path');

class DynamicBotPage {
  constructor(page, providerConfig) {
    this.page = page;
    this.config = providerConfig;
    this.selectors = providerConfig.selectors;
  }

  async send_message(input) {
    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    if (await indicator.count() > 0) {
      await indicator.waitFor({ state: 'hidden', timeout: 120000 });
    }

    const inputLocator = this.page.locator(this.selectors.chat_input);
    await inputLocator.waitFor({ state: 'visible', timeout: 30000 });
    await inputLocator.fill(input);

    const sendBtn = this.page.locator(this.selectors.send_button);
    await sendBtn.waitFor({ state: 'visible', timeout: 30000 });
    await sendBtn.click();
  }

  async save_response(workflowPath, botName, beforeText = '', afterText = '') {
    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    await indicator.waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});
    await indicator.waitFor({ state: 'hidden', timeout: 120000 }).catch(() => {});

    await this.page.waitForTimeout(1000);

    const responses = this.page.locator(this.selectors.response_block);
    const count = await responses.count();

    if (count === 0) {
      throw new Error('No response blocks found');
    }

    const lastResponse = responses.nth(count - 1);
    const text = await lastResponse.textContent();

    const resultsDir = path.join('workflows', workflowPath, 'results');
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

  async edit_message(input) {
    const messages = this.page.locator(this.selectors.user_message_block);
    const count = await messages.count();

    if (count === 0) {
      throw new Error('No user message blocks found');
    }

    const lastMessage = messages.nth(count - 1);
    await lastMessage.hover();

    const editBtn = this.page.locator(this.selectors.edit_button);
    await editBtn.waitFor({ state: 'visible', timeout: 30000 });
    await editBtn.click();

    const inputLocator = this.page.locator(this.selectors.chat_input);
    await inputLocator.waitFor({ state: 'visible', timeout: 30000 });
    await inputLocator.fill(input);

    const sendBtn = this.page.locator(this.selectors.send_button);
    await sendBtn.click();
  }

  async new_chat() {
    const currentPage = this.page;
    const context = currentPage.context();
    const url = this.config.url;

    await currentPage.close();

    const newPage = await context.newPage();
    await newPage.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    this.page = newPage;
  }
}

module.exports = DynamicBotPage;