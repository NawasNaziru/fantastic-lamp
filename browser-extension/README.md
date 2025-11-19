# Browser Extension

This folder contains the **Browser extension** that connects to the IBM Watson Orchestrate agentic solution.  
The extension allows users to evaluate the safety and quality of the web page they are currently visiting.

---

## 📦 Installation

1. Open Chrome and navigate to:
chrome://extensions/
2. Enable **Developer mode** (toggle in the top right).
3. Click **Load unpacked**.
4. Select the `chrome-extension/` folder from this repository.
5. The extension will now appear in your Chrome toolbar.

---

## ⚙️ Configuration

1. Click the extension icon in the Chrome toolbar.  
2. A popup will appear with fields for:
- **API Endpoint** → The URL of your deployed orchestrator agent.  
- **API Key** → The authentication token provided by IBM Watson Orchestrate.  
3. Enter these values in the popup and save.  
- These values are required for the extension to communicate with your Watson Orchestrate agent.  
4. Once configured, the extension will send the current page URL to the orchestrator agent whenever you request an evaluation.

---

## 🚀 Usage

- Browse to any web page.    
- The extension will:
  - Capture the current page URL.
  - Send it to the orchestrator agent API using your configured endpoint and key.
  - Display a safety color code and the **Page Quality Report** returned by the agent (security risks, reputation, content quality, E-E-A-T signals).

