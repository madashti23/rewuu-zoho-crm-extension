import {
  RewuuApi,
  REWUU_API_KEYS_URL,
  REWUU_DASHBOARD_URL,
  conversationTitle,
  errorMessage,
  formStatusLabel,
  latestCustomerMessage,
  normalizeApiKey,
  safeRewuuUrl,
  scopeLabels,
} from './api.js';

const STORAGE_KEY = 'rewuu_zoho_crm_api_key';
const ORG_VAR_KEY = 'rewuu_api_key';

const state = {
  apiKey: '',
  api: null,
  record: null,
  zohoAvailable: false,
  selectedFormId: null,
};

const el = {
  recordContext: document.getElementById('record-context'),
  connectionBadge: document.getElementById('connection-badge'),
  alertBanner: document.getElementById('alert-banner'),
  connectCard: document.getElementById('connect-card'),
  connectForm: document.getElementById('connect-form'),
  apiKeyInput: document.getElementById('api-key-input'),
  connectBtn: document.getElementById('connect-btn'),
  orgVarBtn: document.getElementById('org-var-btn'),
  apiKeysLink: document.getElementById('api-keys-link'),
  accountBar: document.getElementById('account-bar'),
  businessName: document.getElementById('business-name'),
  keyScopes: document.getElementById('key-scopes'),
  dashboardLink: document.getElementById('dashboard-link'),
  disconnectBtn: document.getElementById('disconnect-btn'),
  workspace: document.getElementById('workspace'),
  recordHint: document.getElementById('record-hint'),
  createForm: document.getElementById('create-form'),
  formNameInput: document.getElementById('form-name-input'),
  formPurposeInput: document.getElementById('form-purpose-input'),
  createFormBtn: document.getElementById('create-form-btn'),
  refreshFormsBtn: document.getElementById('refresh-forms-btn'),
  formsList: document.getElementById('forms-list'),
  formsEmpty: document.getElementById('forms-empty'),
  clearFilterBtn: document.getElementById('clear-filter-btn'),
  refreshConversationsBtn: document.getElementById('refresh-conversations-btn'),
  conversationsList: document.getElementById('conversations-list'),
  conversationsEmpty: document.getElementById('conversations-empty'),
};

function readStoredKey() {
  try {
    return normalizeApiKey(window.localStorage.getItem(STORAGE_KEY) || '');
  } catch {
    return '';
  }
}

function writeStoredKey(key) {
  try {
    if (key) {
      window.localStorage.setItem(STORAGE_KEY, key);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions in embedded contexts.
  }
}

function showAlert(message, tone = 'info') {
  if (!message) {
    el.alertBanner.className = 'alert hidden';
    el.alertBanner.textContent = '';
    return;
  }
  el.alertBanner.className = `alert alert-${tone}`;
  el.alertBanner.textContent = message;
}

function setConnectedUi(connected, profile = null) {
  el.connectCard.classList.toggle('hidden', connected);
  el.accountBar.classList.toggle('hidden', !connected);
  el.workspace.classList.toggle('hidden', !connected);

  if (connected) {
    el.connectionBadge.textContent = 'Connected';
    el.connectionBadge.className = 'pill pill-online';
    const orgName = profile?.business?.name || profile?.organization?.name || 'Connected Rewuu workspace';
    el.businessName.textContent = orgName;
    const scopes = scopeLabels(profile?.scopes);
    el.keyScopes.textContent = scopes.length > 0 ? `Permissions: ${scopes.join(', ')}` : 'API key active';
  } else {
    el.connectionBadge.textContent = 'Not connected';
    el.connectionBadge.className = 'pill pill-offline';
    el.businessName.textContent = 'Connected workspace';
    el.keyScopes.textContent = '';
  }
}

function applyRecordContext(record) {
  state.record = record;
  if (!record) {
    el.recordContext.textContent = state.zohoAvailable ? 'Zoho CRM' : 'Local Preview';
    el.recordHint.textContent = '';
    return;
  }
  const label = record.displayName ? `${record.entity}: ${record.displayName}` : record.entity;
  el.recordContext.textContent = label;
  el.recordHint.textContent = `Context: ${label}`;
  if (!el.formNameInput.value.trim() && record.displayName) {
    el.formNameInput.value = `Feedback from ${record.displayName}`;
  }
  if (!el.formPurposeInput.value.trim()) {
    el.formPurposeInput.value = `Collect clear customer feedback for ${label}.`;
  }
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return true;
  }
  return false;
}

function renderForms(forms) {
  el.formsList.replaceChildren();
  if (!Array.isArray(forms) || forms.length === 0) {
    el.formsEmpty.classList.remove('hidden');
    return;
  }
  el.formsEmpty.classList.add('hidden');

  for (const form of forms) {
    const li = document.createElement('li');
    li.className = 'item-row';

    const top = document.createElement('div');
    top.className = 'item-top';

    const title = document.createElement('span');
    title.className = 'item-title';
    title.textContent = form.name || 'Untitled form';

    const status = document.createElement('span');
    status.className = 'pill pill-muted';
    status.textContent = formStatusLabel(form.status);

    top.append(title, status);
    li.append(top);

    if (form.purpose) {
      const purpose = document.createElement('p');
      purpose.className = 'item-body';
      purpose.textContent = form.purpose;
      li.append(purpose);
    }

    const actions = document.createElement('div');
    actions.className = 'actions';

    const shareUrl = safeRewuuUrl(form.share_url || form.url || form.link);
    if (shareUrl) {
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-secondary btn-sm';
      copyBtn.textContent = 'Copy Link';
      copyBtn.addEventListener('click', async () => {
        const copied = await copyText(shareUrl).catch(() => false);
        showAlert(copied ? 'Form link copied to clipboard.' : `Share link: ${shareUrl}`, 'success');
      });
      actions.append(copyBtn);

      const openLink = document.createElement('a');
      openLink.className = 'btn btn-ghost btn-sm';
      openLink.href = shareUrl;
      openLink.target = '_blank';
      openLink.rel = 'noopener noreferrer';
      openLink.textContent = 'Open';
      actions.append(openLink);
    }

    if (form.id) {
      const filterBtn = document.createElement('button');
      filterBtn.type = 'button';
      filterBtn.className = 'btn btn-ghost btn-sm';
      filterBtn.textContent = 'Conversations';
      filterBtn.addEventListener('click', async () => {
        state.selectedFormId = form.id;
        el.clearFilterBtn.classList.remove('hidden');
        await loadConversations();
      });
      actions.append(filterBtn);
    }

    if (actions.childNodes.length > 0) {
      li.append(actions);
    }

    el.formsList.append(li);
  }
}

function renderConversations(conversations) {
  el.conversationsList.replaceChildren();
  if (!Array.isArray(conversations) || conversations.length === 0) {
    el.conversationsEmpty.classList.remove('hidden');
    return;
  }
  el.conversationsEmpty.classList.add('hidden');

  for (const conversation of conversations) {
    const li = document.createElement('li');
    li.className = 'item-row';

    const top = document.createElement('div');
    top.className = 'item-top';

    const title = document.createElement('span');
    title.className = 'item-title';
    title.textContent = conversationTitle(conversation);

    const meta = document.createElement('span');
    meta.className = 'meta-text';
    meta.textContent = conversation.status || '';

    top.append(title, meta);
    li.append(top);

    const preview = latestCustomerMessage(conversation) || conversation.summary || '';
    if (preview) {
      const body = document.createElement('p');
      body.className = 'item-body';
      body.textContent = preview;
      li.append(body);
    }

    const link = safeRewuuUrl(conversation.url);
    if (link) {
      const actions = document.createElement('div');
      actions.className = 'actions';
      const anchor = document.createElement('a');
      anchor.className = 'text-link';
      anchor.href = link;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = 'View in Rewuu';
      actions.append(anchor);
      li.append(actions);
    }

    el.conversationsList.append(li);
  }
}

async function loadForms() {
  if (!state.api) return;
  try {
    const result = await state.api.listForms({ limit: 25 });
    renderForms(result.data);
  } catch (error) {
    showAlert(errorMessage(error), 'error');
  }
}

async function loadConversations() {
  if (!state.api) return;
  try {
    const result = await state.api.listConversations({
      formId: state.selectedFormId || undefined,
      limit: 15,
    });
    renderConversations(result.data);
  } catch (error) {
    showAlert(errorMessage(error), 'error');
  }
}

async function connectWithKey(rawKey) {
  const key = normalizeApiKey(rawKey);
  if (!key) {
    showAlert('Enter a valid Rewuu API key.', 'error');
    return;
  }

  el.connectBtn.disabled = true;
  showAlert('Connecting to Rewuu...', 'info');
  try {
    const api = new RewuuApi(key);
    const profile = await api.me();
    state.apiKey = key;
    state.api = api;
    writeStoredKey(key);
    setConnectedUi(true, profile);
    showAlert('Connected to Rewuu.', 'success');
    await Promise.all([loadForms(), loadConversations()]);
  } catch (error) {
    state.apiKey = '';
    state.api = null;
    setConnectedUi(false);
    showAlert(errorMessage(error), 'error');
  } finally {
    el.connectBtn.disabled = false;
  }
}

async function readZohoOrgKey() {
  if (!window.ZOHO?.CRM?.API?.getOrgVariable) return '';
  try {
    const response = await window.ZOHO.CRM.API.getOrgVariable(ORG_VAR_KEY);
    const val = response?.Success?.Content ?? response?.[ORG_VAR_KEY] ?? '';
    return normalizeApiKey(typeof val === 'string' ? val : '');
  } catch {
    return '';
  }
}

async function initZohoSdk() {
  if (!window.ZOHO?.embeddedApp) {
    applyRecordContext(null);
    return;
  }

  state.zohoAvailable = true;
  el.orgVarBtn.classList.remove('hidden');

  try {
    window.ZOHO.embeddedApp.on('PageLoad', async (data) => {
      const entity = data?.Entity || 'Record';
      const entityId = Array.isArray(data?.EntityId) ? data.EntityId[0] : data?.EntityId;
      let displayName = '';

      if (entity && entityId && window.ZOHO?.CRM?.API?.getRecord) {
        try {
          const res = await window.ZOHO.CRM.API.getRecord({ Entity: entity, RecordID: entityId });
          const rec = Array.isArray(res?.data) ? res.data[0] : null;
          displayName =
            rec?.Full_Name ||
            rec?.Deal_Name ||
            rec?.Account_Name?.name ||
            rec?.Account_Name ||
            rec?.Last_Name ||
            rec?.Email ||
            '';
        } catch {
          // Record lookup is optional enhancement.
        }
      }

      applyRecordContext({ entity, entityId, displayName });
    });

    await Promise.race([
      window.ZOHO.embeddedApp.init(),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Graceful fallback for local preview or restricted environments.
    applyRecordContext(null);
  }
}

function bindEvents() {
  const safeKeysUrl = safeRewuuUrl(REWUU_API_KEYS_URL);
  if (safeKeysUrl) el.apiKeysLink.href = safeKeysUrl;

  const safeDashUrl = safeRewuuUrl(REWUU_DASHBOARD_URL);
  if (safeDashUrl) el.dashboardLink.href = safeDashUrl;

  el.connectForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    await connectWithKey(el.apiKeyInput.value);
  });

  el.orgVarBtn.addEventListener('click', async () => {
    const orgKey = await readZohoOrgKey();
    if (!orgKey) {
      showAlert('No rewuu_api_key organization variable found in Zoho CRM.', 'error');
      return;
    }
    el.apiKeyInput.value = orgKey;
    await connectWithKey(orgKey);
  });

  el.disconnectBtn.addEventListener('click', () => {
    state.apiKey = '';
    state.api = null;
    state.selectedFormId = null;
    writeStoredKey('');
    el.apiKeyInput.value = '';
    el.formsList.replaceChildren();
    el.conversationsList.replaceChildren();
    setConnectedUi(false);
    showAlert('Disconnected from Rewuu.', 'info');
  });

  el.createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!state.api) return;
    const name = el.formNameInput.value.trim();
    const purpose = el.formPurposeInput.value.trim();
    if (!name || !purpose) return;

    el.createFormBtn.disabled = true;
    try {
      const created = await state.api.createForm({ name, purpose });
      el.formNameInput.value = '';
      el.formPurposeInput.value = '';
      const shareUrl = safeRewuuUrl(created?.share_url || created?.url || created?.link);
      showAlert(
        shareUrl ? `Created feedback form. Share link: ${shareUrl}` : 'Created feedback form.',
        'success'
      );
      await loadForms();
    } catch (error) {
      showAlert(errorMessage(error), 'error');
    } finally {
      el.createFormBtn.disabled = false;
    }
  });

  el.refreshFormsBtn.addEventListener('click', () => loadForms());
  el.refreshConversationsBtn.addEventListener('click', () => loadConversations());
  el.clearFilterBtn.addEventListener('click', () => {
    state.selectedFormId = null;
    el.clearFilterBtn.classList.add('hidden');
    loadConversations();
  });
}

async function bootstrap() {
  bindEvents();
  await initZohoSdk();

  const savedKey = readStoredKey() || (await readZohoOrgKey());
  if (savedKey) {
    el.apiKeyInput.value = savedKey;
    await connectWithKey(savedKey);
  } else {
    setConnectedUi(false);
  }
}

bootstrap();
