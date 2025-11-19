// Utility: render response into the UI
function renderResponse(response) {
  const container = document.getElementById('responseContainer');
  if (!response) {
    container.innerHTML = 'No response yet. Visit a webpage to evaluate it.';
    container.classList.add('empty');
    return;
  }

  container.classList.remove('empty');
  container.innerHTML = '';

  if (response.safety) {
    const safetyDiv = document.createElement('div');
    safetyDiv.className = 'field';
    const statusClass = response.safety.toLowerCase();
    safetyDiv.innerHTML = `
      <div class="field-label">Safety Status</div>
      <div><span class="status ${statusClass}">${response.safety}</span></div>
    `;
    container.appendChild(safetyDiv);
  }

  for (const [key, value] of Object.entries(response)) {
    if (key === 'safety') continue;

    const fieldDiv = document.createElement('div');
    fieldDiv.className = 'field';

    const labelDiv = document.createElement('div');
    labelDiv.className = 'field-label';
    labelDiv.textContent = key.charAt(0).toUpperCase() + key.slice(1);

    const valueDiv = document.createElement('div');
    valueDiv.className = 'field-value';

    if (typeof value === 'object') {
      valueDiv.textContent = JSON.stringify(value, null, 2);
    } else {
      valueDiv.textContent = String(value);
    }

    fieldDiv.appendChild(labelDiv);
    fieldDiv.appendChild(valueDiv);
    container.appendChild(fieldDiv);
  }

  if (response.timestamp) {
    const tsDiv = document.createElement('div');
    tsDiv.className = 'field';
    tsDiv.style.borderTop = '1px solid #ddd';
    tsDiv.style.paddingTop = '8px';
    tsDiv.style.marginTop = '12px';
    tsDiv.style.fontSize = '12px';
    tsDiv.style.color = '#999';
    const date = new Date(response.timestamp);
    tsDiv.textContent = `Updated: ${date.toLocaleString()}`;
    container.appendChild(tsDiv);
  }
}

// Load and render stored response
chrome.storage.local.get(['lastResponse'], (result) => {
  renderResponse(result.lastResponse);
});

// --- API key settings handling ---
const apiKeyInput = document.getElementById('apiKeyInput');
const saveKeyBtn = document.getElementById('saveKeyBtn');
const keyStatus = document.getElementById('keyStatus');

function maskKey(key) {
  if (!key) return '';
  return key.length > 8 ? `${key.slice(0,4)}••••${key.slice(-4)}` : '••••';
}

// Load stored API key and show masked
chrome.storage.local.get(['apiKey'], (res) => {
  if (res.apiKey) {
    apiKeyInput.value = res.apiKey;
    keyStatus.textContent = 'Stored API key: ' + maskKey(res.apiKey);
  } else {
    keyStatus.textContent = 'No API key configured. Enter one to enable calls.';
  }
});

saveKeyBtn.addEventListener('click', () => {
  const value = apiKeyInput.value && apiKeyInput.value.trim();
  if (!value) {
    chrome.storage.local.remove(['apiKey', 'iamToken'], () => {
      keyStatus.textContent = 'API key removed.';
    });
    return;
  }
  // Save API key and clear cached token
  chrome.storage.local.set({ apiKey: value }, () => {
    chrome.storage.local.remove('iamToken', () => {
      keyStatus.textContent = 'Saved API key — testing...';
      // Ask background to test the key by fetching a token
      chrome.runtime.sendMessage({ type: 'testApiKey', apiKey: value }, (resp) => {
        if (!resp) {
          keyStatus.textContent = 'No response from background (extension may be suspended).';
          return;
        }
        if (resp.ok) {
          keyStatus.textContent = 'Stored API key: ' + maskKey(value) + ' (token fetch OK)';
        } else {
          keyStatus.textContent = 'Token test failed: ' + (resp.error || 'unknown error');
        }
      });
    });
  });
});

// --- Endpoint settings handling ---
const endpointInput = document.getElementById('endpointInput');
const saveEndpointBtn = document.getElementById('saveEndpointBtn');
const endpointStatus = document.getElementById('endpointStatus');

const defaultEndpoint = 'https://eu-gb.watson-orchestrate.cloud.ibm.com/api/agent/e308ae7a-d3d0-4d67-bfc9-cba96a51b7ef';

// Load stored endpoint or show default
chrome.storage.local.get(['endpoint'], (res) => {
  const ep = res.endpoint || defaultEndpoint;
  endpointInput.value = ep;
  if (res.endpoint) {
    endpointStatus.textContent = 'Stored endpoint (custom)';
  } else {
    endpointStatus.textContent = 'Using default endpoint';
  }
});

saveEndpointBtn.addEventListener('click', () => {
  const value = endpointInput.value && endpointInput.value.trim();
  if (!value) {
    chrome.storage.local.remove('endpoint', () => {
      endpointInput.value = defaultEndpoint;
      endpointStatus.textContent = 'Using default endpoint';
    });
    return;
  }
  // Basic validation: must start with https://
  if (!value.startsWith('https://') && !value.startsWith('http://')) {
    endpointStatus.textContent = 'Error: URL must start with http:// or https://';
    return;
  }
  // Save endpoint
  chrome.storage.local.set({ endpoint: value }, () => {
    endpointStatus.textContent = 'Endpoint saved (custom)';
  });
});
