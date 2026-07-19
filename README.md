
# 🤖 Universal AI Chatbot Automation Engine

![logo](image.png)

A fully agnostic, data-driven Node.js & Playwright engine designed to automate interactions with **any** AI chatbot (ChatGPT, Claude, Gemini, etc.) based entirely on YAML configurations. 

To bypass strict anti-bot measures (like Cloudflare or CAPTCHAs), this engine **does not launch a new automated browser**. Instead, it connects to your existing, manually opened Chromium browser via the Chrome DevTools Protocol (CDP).

## ✨ Features

- **Agnostic Architecture:** Zero hardcoded URLs or selectors. Everything is injected via YAML files.
- **Bypass Anti-Bot:** Uses `connectOverCDP` to interact through your normal user profile.
- **Smart Copying:** Uses the AI provider's native "Copy" button and the system clipboard to ensure perfectly formatted Markdown extraction.
- **Advanced Target Editing:** Supports dynamic editing of previous messages (e.g., `edit_message_1` targets the second-to-last prompt).
- **Auto-Resumption:** Tracks completed workflows using `.done` files. If the script drops or is restarted, it skips already completed providers.
- **Resilient Execution:** Built-in auto-retry logic (3 attempts, 5-second delays) for network hiccups or slow page loads. Gracefully skips to the next provider on hard failures.
- **Auto Tab Management:** Opens new tabs dynamically. *Note: Tabs are configured to stay open after completion for manual review.*

---

## 📦 Prerequisites

1. **Node.js** (v18 or higher)
2. A Chromium-based browser (Google Chrome, Edge, or Brave)
3. Installed NPM packages:
```bash
npm install playwright yaml
```

---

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

---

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

---

## ⚙️ Step 3: Configuration Guide

### 1. Provider Configs (`config/providers/chatgpt.yaml`)
This file teaches the engine how to "see" the specific AI provider like chatgpt.com.

```yaml
url: "https://chatgpt.com"
selectors:
  chat_input: "#prompt-textarea"
  send_button: "[data-testid='send-button']"
  user_message_block: "[data-message-author-role='user']"
  edit_button: "button.edit-btn" # The edit icon next to prompts
  copy_button: "button[aria-label='Copy']" # The copy icon under responses
  is_generating_indicator: "button[aria-label='Stop generating']"
```

### 2. Workflow Configs (`workflows/my_workflow/index.yaml`)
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
  
  - action: edit_message_1     # Edits the FIRST message ("Act as an expert...")
    input: "Act as a grumpy copywriter."

  - action: send_message
    input: "Write a short poem about a robot."
  
  - action: save_response
    before_text: "### Poem Output 2\n\n"
    after_text: "\n---\n"
```

---

## 📖 Action Reference

You can use the following commands under `action:` in your workflow steps:

| Action | Description |
| :--- | :--- |
| `send_message` | Waits for the bot to finish generating, types the `input` text, and clicks send. |
| `save_response` | Waits for generation to finish, clicks the last **Copy** button on the page, reads the clipboard, and saves the text to `results/<provider>.md`. Supports `before_text` and `after_text` wrappers. |
| `edit_message` | Clicks the **last** user message's edit button, replaces text with `input`, and submits. |
| `edit_message_<N>` | Edits older messages. `edit_message_1` edits the 2nd-to-last message. `edit_message_2` edits the 3rd-to-last, etc. |
| `new_chat` | Opens a fresh tab and navigates back to the provider's base URL, ensuring a clean slate. |

---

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