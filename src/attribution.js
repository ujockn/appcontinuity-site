const STORAGE_KEY = 'ac_attribution';
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

function readStored() {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function writeStored(data) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Private mode or blocked storage: in-memory copy is still used this visit.
  }
}

function stripHash(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return String(url).split('#')[0];
  }
}

export function captureAttribution() {
  if (typeof window === 'undefined') return;
  const stored = readStored();
  const params = new URLSearchParams(window.location.search);
  const next = { ...stored };

  for (const key of UTM_KEYS) {
    const value = (params.get(key) || '').trim();
    if (value && !next[key]) next[key] = value;
  }
  if (!next.landing_page) {
    next.landing_page = `${window.location.pathname}${window.location.search}`;
  }
  if (!next.referrer) {
    const referrer = stripHash(document.referrer || '');
    if (referrer) next.referrer = referrer;
  }

  writeStored(next);
  captureAttribution.memory = next;
}

export function getAttribution() {
  const stored = { ...(captureAttribution.memory || {}), ...readStored() };
  return {
    utm_source: stored.utm_source || '',
    utm_medium: stored.utm_medium || '',
    utm_campaign: stored.utm_campaign || '',
    utm_content: stored.utm_content || '',
    utm_term: stored.utm_term || '',
    landing_page: stored.landing_page || '',
    referrer: stored.referrer || '',
    submitted_from: `${window.location.pathname}${window.location.search}`,
  };
}

function ensureHidden(form, name, value) {
  let input = form.elements.namedItem(name);
  if (input instanceof RadioNodeList) input = input[0];
  if (!input) {
    input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    form.appendChild(input);
  }
  input.value = value || '';
}

export function applyAttribution(form) {
  if (!form) return;
  captureAttribution();
  const data = getAttribution();
  for (const [name, value] of Object.entries(data)) {
    ensureHidden(form, name, value);
  }
}

captureAttribution();
