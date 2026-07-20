
# 🤖 Universal AI Chatbot Automation Engine

<p align="center">
  <img src="logo.png" alt="Logo" width="400">
</p>

<p align="center">
  A fully agnostic, data-driven Node.js & Playwright engine designed to automate interactions with
  <strong>any</strong> AI chatbot (ChatGPT, Claude, Gemini, etc.) based entirely on YAML configurations.
</p>

---

## ✨ Features

- **Agnostic Architecture:** Zero hardcoded URLs or selectors. Everything is injected via YAML files.
- **Bypass Anti-Bot:** Uses `connectOverCDP` to interact through your normal user profile.
- **Smart Copying:** Uses the AI provider's native "Copy" button and the system clipboard to ensure perfectly formatted Markdown extraction.
- **Advanced Target Editing:** Supports dynamic editing of previous messages (e.g., `edit_message_1` targets the second-to-last prompt).
- **Auto-Resumption:** Tracks completed workflows using `.done` files. If the script drops or is restarted, it skips already completed providers.
- **Resilient Execution:** Built-in auto-retry logic (3 attempts, 5-second delays) for network hiccups or slow page loads. Gracefully skips to the next provider on hard failures.
- **Auto Tab Management:** Opens new tabs dynamically. *Note: Tabs are configured to stay open after completion for manual review.*





## 📦 Prerequisites

1. **Node.js** (v18 or higher)
2. A Chromium-based browser (Google Chrome, Edge, or Brave)
3. Installed NPM packages:
```bash
npm install playwright yaml
```





## 🚀 Step 1: Starting the Browser (Crucial)

Before running the engine, you must start your browser with Remote Debugging enabled on port `9222`. Completely close all instances of your browser, then run one of the following commands in your terminal:

**Linux:**
```bash
chromium --remote-debugging-port=9222
```

**Windows:**
```cmd
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222
```

**MacOS:**
```bash
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222
```

*Note: Make sure you log into your AI accounts (ChatGPT, Claude) manually in this browser before running the script!*





## 📂 Step 2: Project Structure

Ensure your project follows this directory structure:

```text
project_root/
├── config/
│   └── providers/
│       ├── chatgpt.yaml        # Selector definitions for ChatGPT
│       └── claude.yaml         # Selector definitions for Claude
├── core/
│   └── DynamicBotPage.ts       # Playwright execution logic
├── workflows/
│   └── my_workflow/
│       ├── index.yaml          # Sequence of actions
│       └── results/            # Auto-generated responses (.md / .done files)
├── index.ts                    # Main engine runner
└── package.json
```





## ⚙️ Configuration (`config/settings.ts`)

The `settings.ts` file is the central configuration hub for the automation engine. It controls browser connection, tab management, and error handling behaviors.

Create or edit `config/settings.ts` with the following structure:

```typescript
// config/settings.ts
export default {
  // CDP (Chrome DevTools Protocol) endpoint to connect to an existing browser instance
  // Example: Run chrome with `--remote-debugging-port=9222`
  cdpEndpoint: 'http://127.0.0.1:9222',

  // Retry mechanism for resilient automation
  retryAttempts: 3,        // Number of times to retry a failed action
  retryDelay: 2000,        // Delay between retries in milliseconds

  // Tab Management
  use_existing_tabs: true, // If true, the engine searches for an already open tab of the provider instead of opening a new one
  keep_tabs_open: false    // If true, prevents tabs from closing after a workflow finishes or when starting a `new_chat`
};
```

### 🧠 AI Providers (`config/providers/`)

This engine is completely **Data-Driven**. Instead of hardcoding logic for each AI bot, we use YAML configuration files to define how Playwright should interact with any web-based LLM.

Currently supported out-of-the-box (or easily configurable):
`ChatGPT`, `Claude`, `Gemini`, `DeepSeek`, `Qwen`, `ZAI` (and you can add any other!).

To add or modify a provider, create a YAML file in `config/providers/` (e.g., `deepseek.yaml`).

#### Provider YAML Structure

Every provider requires a `url` and a `selectors` object. Here is an example of what a provider file looks like:

```yaml
# config/providers/deepseek.yaml
url: "https://chat.deepseek.com"
selectors:
  # The locator for the loading/generating animation or "Stop" button.
  # The engine waits for this to DISAPPEAR to know the AI is done typing.
  is_generating_indicator: "div.animate-pulse" 
  
  # The main textarea where the prompt is typed
  chat_input: "textarea#chat-input"
  
  # The button to submit the prompt
  send_button: "button[aria-label='Send']"
  
  # The button to copy the AI's response to the clipboard
  copy_button: "button.copy-response-btn"
  
  # The button to edit the user's previous prompt
  edit_button: "button.edit-prompt-btn"
```

#### How Selectors Work:
*   **`is_generating_indicator`:** **(Crucial)** This is the secret sauce for stable automation. The engine waits for this element to appear and then *disappear* before proceeding to the next step. It represents the "Stop generating" button or a loading spinner.
*   **`chat_input` & `send_button`:** Used by the `send_message` action.
*   **`copy_button`:** Used by the `save_response` action. The engine always interacts with the *last* copy button on the page (the latest response) and reads the clipboard.
*   **`edit_button`:** Used by the `edit_message_X` action (where X is the offset from the last message).

> **💡 Tip for adding new providers (like Qwen or ZAI):**
> Simply open the bot in your browser, use Inspect Element (F12) to find the unique CSS selectors for the chat box, send button, copy button, and generating state, and paste them into a new `[provider_name].yaml` file. No code changes required!




## Workflow Configs (`workflows/my_workflow/index.yaml`)
This file tells the engine what to *do*. It will run these steps sequentially for every provider listed.

```yaml
providers:
  - chatgpt
  - claude  
steps:
  - action: send_message
    input: "Act as an expert copywriter."
  
  - action: send_message
    input: "Write a short poem about a robot."
  
  - action: save_response
    before_text: "### Poem Output\n\n"
    after_text: "\n---\n"
  
  - action: edit_message
    input: "Act as a grumpy copywriter."

  - action: send_message
    input: "Write a short poem about a robot."
  
  - action: save_response
    before_text: "### Poem Output 2\n\n"
    after_text: "\n---\n"
```


### 📖 Action Reference

You can use the following commands under `action:` in your workflow steps:

| Action | Description |
| :--- | :--- |
| `send_message` | Waits for the bot to finish generating, types the `input` text, and clicks send. |
| `save_response` | Waits for generation to finish, clicks the last **Copy** button on the page, reads the clipboard, and saves the text to `results/<provider>.md`. Supports `before_text` and `after_text` wrappers. |
| `edit_message` | Clicks the **last** user message's edit button, replaces text with `input`, and submits. |
| `edit_message_<N>` | Edits older messages. `edit_message_1` edits the 2nd-to-last message. `edit_message_2` edits the 3rd-to-last, etc. |
| `new_chat` | Opens a fresh tab and navigates back to the provider's base URL, ensuring a clean slate. |





## ▶️ Running the Engine

Once your browser is running with `--remote-debugging-port=9222` and your YAML files are set up, start the engine:

```bash
npm start
```

### 🛡️ Error Handling & Resumption
- **Retries:** If an element isn't found or an action fails, the engine waits 5 seconds and tries again (up to 3 times).
- **Graceful Skipping:** If an action permanently fails after 3 retries, the engine aborts the current provider and moves to the next one to prevent crashing the whole suite.
- **Resumption:** Upon successful completion of a workflow for a provider, a `<provider>.done` file is created in the `results` folder. Rerunning the script will automatically skip completed providers.

---
*Built with Node.js & Playwright.*