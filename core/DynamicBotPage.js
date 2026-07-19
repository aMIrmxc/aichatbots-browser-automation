const fs = require("fs");
const path = require("path");

class DynamicBotPage {
  constructor(page, providerConfig) {
    this.page = page;
    this.config = providerConfig;
    this.selectors = providerConfig.selectors;
  }

  async send_message(input) {
    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    if ((await indicator.count()) > 0) {
      await indicator.waitFor({ state: "hidden", timeout: 120000 });
    }

    const inputLocator = this.page.locator(this.selectors.chat_input);
    await inputLocator.waitFor({ state: "visible", timeout: 30000 });
    await inputLocator.fill(input);

    const sendBtn = this.page.locator(this.selectors.send_button);
    await sendBtn.waitFor({ state: "visible", timeout: 30000 });
    await sendBtn.click();
  }

  // روش برداشتن متن با دکمه ی کپی خود وبسایت ( نیاز به خواندن کلیپ بورد)
  async save_response(workflowPath, botName, beforeText = "", afterText = "") {
    // 1. صبر کردن برای اتمام تولید متن
    const indicator = this.page.locator(this.selectors.is_generating_indicator);
    await indicator
      .waitFor({ state: "attached", timeout: 5000 })
      .catch(() => {});
    await indicator
      .waitFor({ state: "hidden", timeout: 120000 })
      .catch(() => {});

    await this.page.waitForTimeout(1000);

    // 2. پیدا کردن دکمه‌های کپی
    const copyButtons = this.page.locator(this.selectors.copy_button);
    await copyButtons
      .last()
      .waitFor({ state: "attached", timeout: 10000 })
      .catch(() => {});

    const count = await copyButtons.count();
    if (count === 0) {
      throw new Error(
        `No copy buttons found for selector: ${this.selectors.copy_button}`,
      );
    }

    // 3. انتخاب آخرین دکمه کپی
    const lastCopyBtn = copyButtons.nth(count - 1);

    // 4. دادن دسترسی کلیپ‌بورد به مرورگر برای خواندن متن کپی شده
    await this.page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);

    // 5. کلیک روی دکمه (استفاده از force: true برای دکمه‌هایی که فقط در حالت Hover ظاهر می‌شوند)
    await lastCopyBtn.click({ force: true });

    // یک مکث کوتاه برای اینکه متن کامل وارد کلیپ‌بورد سیستم شود
    await this.page.waitForTimeout(500);

    // 6. خواندن متن از کلیپ‌بورد
    const text = await this.page.evaluate(async () => {
      return await navigator.clipboard.readText();
    });

    if (!text) {
      console.warn(
        `[Warning] Clipboard was empty after clicking copy on ${botName}`,
      );
    }

    // 7. ذخیره در فایل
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

  // روش برداشتن متن با استفاده از متن نمایش داده شده در تگ های html
  // async save_response(workflowPath, botName, beforeText = '', afterText = '') {
  //   const indicator = this.page.locator(this.selectors.is_generating_indicator);
  //   await indicator.waitFor({ state: 'attached', timeout: 30000 }).catch(() => {});
  //   await indicator.waitFor({ state: 'hidden', timeout: 120000 }).catch(() => {});

  //   await this.page.waitForTimeout(1000);

  //   const responses = this.page.locator(this.selectors.response_block);
  //   const count = await responses.count();

  //   if (count === 0) {
  //     throw new Error('No response blocks found');
  //   }

  //   const lastResponse = responses.nth(count - 1);
  //   const text = await lastResponse.textContent();

  //   const resultsDir = path.join('workflows', workflowPath, 'results');
  //   if (!fs.existsSync(resultsDir)) {
  //     fs.mkdirSync(resultsDir, { recursive: true });
  //   }

  //   const filePath = path.join(resultsDir, `${botName}.md`);
  //   const content = `${beforeText}${text.trim()}${afterText}\n`;

  //   if (fs.existsSync(filePath)) {
  //     fs.appendFileSync(filePath, content);
  //   } else {
  //     fs.writeFileSync(filePath, content);
  //   }
  // }

  // اضافه شدن پارامتر offset (پیش‌فرض 0 یعنی آخرین پیام)
  async edit_message(input, offset = 0) {
    const editButtons = this.page.locator(this.selectors.edit_button);

    // صبر می‌کنیم تا حداقل یک دکمه ادیت در صفحه وجود داشته باشد
    await editButtons
      .last()
      .waitFor({ state: "attached", timeout: 10000 })
      .catch(() => {});

    const count = await editButtons.count();
    if (count === 0) {
      throw new Error(
        `No edit buttons found for selector: ${this.selectors.edit_button}`,
      );
    }

    // محاسبه ایندکس هدف بر اساس offset
    // اگر offset = 0 باشد: count - 1 (آخرین دکمه)
    // اگر offset = 1 باشد: count - 2 (یکی مانده به آخر)
    const targetIndex = count - 1 - offset;

    if (targetIndex < 0 || targetIndex >= count) {
      throw new Error(
        `Invalid edit_message offset. Total buttons: ${count}, Requested offset: ${offset}`,
      );
    }

    const targetEditBtn = editButtons.nth(targetIndex);

    // استفاده از force:true بسیار مهم است، چون در هوش مصنوعی‌ها دکمه ادیت معمولا مخفی است و فقط با Hover نشان داده میشود
    // با force:true پلای‌رایت بدون نیاز به Hover مستقیما روی آن کلیک میکند (از طریق DOM)
    await targetEditBtn.click({ force: true });

    const inputLocator = this.page.locator(this.selectors.chat_input);
    await inputLocator.waitFor({ state: "visible", timeout: 30000 });
    // پاک کردن متن قبلی (در صورت نیاز) و تایپ متن جدید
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
    await newPage.goto(url, { waitUntil: "networkidle", timeout: 60000 });
    this.page = newPage;
  }
}

module.exports = DynamicBotPage;
