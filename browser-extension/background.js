console.log('web-guard-extension: background service worker started');

// Listen for tab updates (page load complete)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  console.log('onUpdated', { tabId, changeInfo, url: tab && tab.url });
  if (changeInfo.status === "complete" && tab && tab.active && tab.url && tab.url.startsWith('http')) {
    maybeSendUrlToAgent(tabId, tab.url);
  }
});

// Listen for tab activation (switching tabs)
chrome.tabs.onActivated.addListener(activeInfo => {
  console.log('onActivated', activeInfo);
  chrome.tabs.get(activeInfo.tabId, (tab) => {
    console.log('tabs.get', tab);
    if (tab && tab.url && tab.url.startsWith('http')) {
      maybeSendUrlToAgent(activeInfo.tabId, tab.url);
    }
  });
});

// Track last-processed URL per tab to avoid duplicate requests from multiple events
const lastProcessedUrlByTab = {};

function maybeSendUrlToAgent(tabId, url) {
  try {
    const last = lastProcessedUrlByTab[tabId];
    if (last === url) {
      console.log('Skipping duplicate send for same URL', { tabId, url });
      return;
    }
    lastProcessedUrlByTab[tabId] = url;
    sendUrlToAgent(tabId, url);
  } catch (e) {
    console.error('maybeSendUrlToAgent error', e);
    sendUrlToAgent(tabId, url);
  }
}

// Clean up when tabs are closed
chrome.tabs.onRemoved.addListener((tabId) => {
  delete lastProcessedUrlByTab[tabId];
});

// Fetch IAM token using an API key (IBM Cloud)
async function fetchIamToken(apiKey) {
  const params = new URLSearchParams();
  params.append('grant_type', 'urn:ibm:params:oauth:grant-type:apikey');
  params.append('apikey', apiKey);

  const res = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });

  if (!res.ok) {
    const err = await res.text().catch(() => String(res.status));
    throw new Error('IAM token request failed: ' + err);
  }
  const data = await res.json();
  // data.access_token and data.expires_in
  return { token: data.access_token, expiresIn: data.expires_in };
}

// Get cached IAM token from storage or fetch a new one
async function getCachedIamToken(apiKey) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(['iamToken'], async (result) => {
      const now = Date.now();
      const cached = result.iamToken;
      if (cached && cached.token && cached.expiry && cached.expiry > now + 5000) {
        resolve(cached.token);
        return;
      }
      try {
        const { token, expiresIn } = await fetchIamToken(apiKey);
        const expiry = Date.now() + (expiresIn * 1000);
        chrome.storage.local.set({ iamToken: { token, expiry } }, () => {});
        resolve(token);
      } catch (e) {
        reject(e);
      }
    });
  });
}

async function sendUrlToAgent(tabId, url) {
  // Start per-tab badge animation to indicate work in progress
  console.log('sendUrlToAgent start', { tabId, url });
  startBadgeAnimation(tabId);

  // Load API key and endpoint from storage
  const settings = await new Promise((res) => chrome.storage.local.get(['apiKey', 'endpoint'], r => res(r)));
  const apiKey = settings.apiKey;
  const endpoint = settings.endpoint;
  
  if (!apiKey || !endpoint) {
    const missing = !apiKey ? 'API key' : 'endpoint';
    const errObj = { code: 400, message: `Missing ${missing} in extension settings` };
    console.error(`No ${missing} configured`);
    stopBadgeAnimation(tabId);
    const responseToStore = { ...errObj, safety: 'UNKNOWN', url, timestamp: new Date().toISOString() };
    chrome.storage.local.set({ lastResponse: responseToStore }, () => {});
    setResultBadge(tabId, 'ERROR');
    return;
  }

  // Get cached IAM token (or fetch a new one)
  let accessToken;
  try {
    accessToken = await getCachedIamToken(apiKey);
  } catch (e) {
    console.error('Failed to obtain IAM token', e);
    stopBadgeAnimation(tabId);
    const responseToStore = { code: 401, message: 'Failed to obtain IAM token', safety: 'UNKNOWN', url, timestamp: new Date().toISOString() };
    chrome.storage.local.set({ lastResponse: responseToStore }, () => {});
    setResultBadge(tabId, 'ERROR');
    return;
  }

  console.log('Using endpoint:', endpoint);
  fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${accessToken}`
    },
    body: JSON.stringify({ url })
  })
  .then(res => {
    console.log('fetch response status:', res.status);
    return res.json();
  })
  .then(data => {
    console.log('agent response data:', data);
    // Assume agent returns { safety: "SAFE" | "CAUTION" | "AVOID" }
    const safety = data.safety || "UNKNOWN";
    stopBadgeAnimation(tabId);
    
    // Store the full response for the popup to display
    const responseToStore = {
      ...data,
      safety,
      url,
      timestamp: new Date().toISOString()
    };
    chrome.storage.local.set({ lastResponse: responseToStore }, () => {
      console.log('stored response in chrome.storage.local:', responseToStore);
    });
    
    console.log('attempting executeScript with safety:', safety);
    chrome.scripting.executeScript({
      target: { tabId },
      func: showBadge,
      args: [safety]
    }, (result) => {
      if (chrome.runtime.lastError) {
        console.error('executeScript error:', chrome.runtime.lastError);
      } else {
        console.log('executeScript succeeded');
      }
    });
    // Reflect result briefly on the extension action badge
    setResultBadge(tabId, safety);
  })
  .catch(err => {
    console.error("Error sending URL:", err);
    stopBadgeAnimation(tabId);
    // Show an error marker on the badge so the user knows something failed
    setResultBadge(tabId, 'ERROR');
  });
}

// Inject badge into page
function showBadge(safety) {
  let badge = document.getElementById("watson-orchestrate-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "watson-orchestrate-badge";
    badge.style.position = "fixed";
    badge.style.bottom = "20px";
    badge.style.right = "20px";
    badge.style.padding = "10px 15px";
    badge.style.borderRadius = "8px";
    badge.style.color = "#fff";
    badge.style.fontWeight = "bold";
    badge.style.zIndex = "9999";
    document.body.appendChild(badge);
  }

  if (safety === "SAFE") {
    badge.style.backgroundColor = "green";
    badge.textContent = "✅ SAFE";
  } else if (safety === "CAUTION") {
    badge.style.backgroundColor = "orange";
    badge.textContent = "⚠️ CAUTION";
  } else if (safety === "AVOID") {
    badge.style.backgroundColor = "red";
    badge.textContent = "⛔ AVOID";
  } else {
    badge.style.backgroundColor = "gray";
    badge.textContent = "❓ UNKNOWN";
  }
}

// --- Extension action (toolbar) badge helpers ---
const badgeAnimations = {};
const spinFrames = [".  ", ".. ", "...", ".. "];

function startBadgeAnimation(tabId) {
  try {
    chrome.action.setBadgeBackgroundColor({ color: '#0078D4', tabId });
  } catch (e) {
    // ignore if tabId not supported
  }
  let i = 0;
  stopBadgeAnimation(tabId);
  const id = setInterval(() => {
    const frame = spinFrames[i % spinFrames.length];
    try {
      chrome.action.setBadgeText({ text: frame, tabId });
    } catch (e) {
      chrome.action.setBadgeText({ text: frame });
    }
    i++;
  }, 400);
  badgeAnimations[tabId] = id;
}

function stopBadgeAnimation(tabId) {
  const id = badgeAnimations[tabId];
  if (id) {
    clearInterval(id);
    delete badgeAnimations[tabId];
  }
}

function setResultBadge(tabId, safety) {
  let text = '';
  let color = '#808080';
  if (safety === 'SAFE') { text = 'OK'; color = '#228B22'; }
  else if (safety === 'CAUTION') { text = '!'; color = '#FFA500'; }
  else if (safety === 'AVOID') { text = 'X'; color = '#B22222'; }
  else if (safety === 'ERROR') { text = 'ERR'; color = '#8B0000'; }
  else { text = '?'; color = '#808080'; }

  console.log('setResultBadge', { tabId, safety, text, color });
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });

  // Revert to 'ON' after a short delay
  setTimeout(() => {
    chrome.action.setBadgeBackgroundColor({ color: '#0A84FF' });
    chrome.action.setBadgeText({ text: 'ON' });
  }, 3000);
}

// Set initial badge to indicate the extension is running when the service worker starts
try {
  chrome.runtime.onStartup && chrome.runtime.onStartup.addListener(() => {
    try { chrome.action.setBadgeBackgroundColor({ color: '#0A84FF' }); } catch (e) {}
    try { chrome.action.setBadgeText({ text: 'ON' }); } catch (e) {}
  });
} catch (e) {}

// Also set badge immediately (service worker may start while the extension is loaded)
try { chrome.action.setBadgeBackgroundColor({ color: '#0A84FF' }); } catch (e) {}
try { chrome.action.setBadgeText({ text: 'ON' }); } catch (e) {}
