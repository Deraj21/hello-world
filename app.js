// ─── Constants ───────────────────────────────────────────────────────────────
const STORAGE_LOG  = 'pt_log_v1';
const STORAGE_KEY  = 'pt_api_key';
const STORAGE_GOAL = 'pt_goal';
const DEFAULT_GOAL = 100;

// ─── State ───────────────────────────────────────────────────────────────────
let entries = [];
let goal    = DEFAULT_GOAL;
let apiKey  = '';
let forcedSettings = false;
let pendingFood = null; // { query, name, proteinPer100g, measures, selectedLabel }

// ─── Init ────────────────────────────────────────────────────────────────────
function init() {
  apiKey = localStorage.getItem(STORAGE_KEY) || '';
  goal   = parseInt(localStorage.getItem(STORAGE_GOAL), 10) || DEFAULT_GOAL;
  loadEntries();
  render();

  if (!apiKey) {
    openSettings(true);
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

// ─── Persistence ─────────────────────────────────────────────────────────────
function loadEntries() {
  try {
    const raw = localStorage.getItem(STORAGE_LOG);
    if (!raw) { entries = []; return; }
    const data = JSON.parse(raw);
    if (data.date !== new Date().toDateString()) {
      entries = [];
      localStorage.removeItem(STORAGE_LOG);
    } else {
      entries = Array.isArray(data.entries) ? data.entries : [];
    }
  } catch { entries = []; }
}

function saveEntries() {
  localStorage.setItem(STORAGE_LOG, JSON.stringify({
    date: new Date().toDateString(),
    entries
  }));
}

// ─── API ─────────────────────────────────────────────────────────────────────
async function lookupProtein(query) {
  const url = 'https://api.nal.usda.gov/fdc/v1/foods/search?api_key='
    + encodeURIComponent(apiKey)
    + '&query=' + encodeURIComponent(query)
    + '&pageSize=1&dataType=Foundation,SR%20Legacy';
  let res;
  try {
    res = await fetch(url);
  } catch {
    throw new Error('Network error — check your connection.');
  }

  if (res.status === 403) {
    throw new Error('Invalid API key. Tap the settings icon to update it.');
  }
  if (!res.ok) {
    throw new Error('API error (' + res.status + '). Try again.');
  }

  const data = await res.json();
  if (!data.foods || data.foods.length === 0) {
    throw new Error('Food not found. Try a simpler name, e.g. "chicken breast" or "greek yogurt".');
  }

  const food = data.foods[0];
  const nutrient = (food.foodNutrients || []).find(n => n.nutrientId === 1003);
  const proteinPer100g = nutrient ? nutrient.value : 0;
  const name = food.description || query;
  const measures = (food.foodMeasures || [])
    .filter(m => m.gramWeight > 0)
    .map(m => ({ label: m.disseminationText, gramWeight: m.gramWeight }));
  return { name, proteinPer100g, measures };
}

// ─── Actions ─────────────────────────────────────────────────────────────────
async function logFood(raw) {
  const query = raw.trim();
  if (!query) return;
  if (pendingFood) return; // confirmation already in progress

  if (!apiKey) { openSettings(true); return; }

  setStatus('Looking up...', 'loading');
  setLogBtnDisabled(true);
  clearInputError();

  try {
    const result = await lookupProtein(query);
    pendingFood = { query, selectedLabel: null, ...result };
    setStatus('');
    showConfirmPanel();
  } catch (err) {
    setStatus(err.message, 'error');
    document.getElementById('foodInput').classList.add('has-error');
  } finally {
    setLogBtnDisabled(false);
  }
}

function removeEntry(id) {
  entries = entries.filter(e => e.id !== id);
  saveEntries();
  render();
}

// ─── Confirm Panel ───────────────────────────────────────────────────────────
function calcProtein(proteinPer100g, grams) {
  return Math.round((proteinPer100g * grams / 100) * 10) / 10;
}

function showConfirmPanel() {
  const p = pendingFood;

  document.getElementById('confirmFoodName').textContent = p.name;

  const btnContainer = document.getElementById('confirmMeasures');
  const measuresSection = document.getElementById('confirmMeasuresSection');
  btnContainer.innerHTML = '';

  if (p.measures.length > 0) {
    measuresSection.style.display = '';
    p.measures.forEach(m => {
      const protein = calcProtein(p.proteinPer100g, m.gramWeight);
      const btn = document.createElement('button');
      btn.className = 'measure-btn';
      btn.dataset.grams = m.gramWeight;
      btn.innerHTML =
        '<span class="measure-label">' + esc(m.label) + '</span>' +
        '<span class="measure-protein">' + protein + 'g</span>';
      btn.addEventListener('click', () => selectMeasure(m.gramWeight, m.label));
      btnContainer.appendChild(btn);
    });
  } else {
    measuresSection.style.display = 'none';
  }

  document.getElementById('confirmGrams').value = '100';
  updateGramPreview();
  document.getElementById('confirmPanel').classList.remove('hidden');
}

function hideConfirmPanel() {
  pendingFood = null;
  document.getElementById('confirmPanel').classList.add('hidden');
}

function selectMeasure(gramWeight, label) {
  pendingFood.selectedLabel = label;
  document.getElementById('confirmGrams').value = gramWeight;
  updateGramPreview();
  document.querySelectorAll('.measure-btn').forEach(btn => {
    btn.classList.toggle('selected', Number(btn.dataset.grams) === gramWeight);
  });
}

function updateGramPreview() {
  if (!pendingFood) return;
  const raw = parseFloat(document.getElementById('confirmGrams').value);
  const valid = !isNaN(raw) && raw > 0;
  const previewEl = document.getElementById('confirmProteinPreview');
  previewEl.textContent = valid ? calcProtein(pendingFood.proteinPer100g, raw) + 'g protein' : '—';
  document.getElementById('confirmLogBtn').disabled = !valid;
}

function commitConfirm() {
  if (!pendingFood) return;
  const raw = parseFloat(document.getElementById('confirmGrams').value);
  if (isNaN(raw) || raw <= 0) return;

  const protein = calcProtein(pendingFood.proteinPer100g, raw);
  const servingLabel = pendingFood.selectedLabel
    ? '(' + pendingFood.selectedLabel + ', ' + raw + 'g)'
    : '(' + raw + 'g)';
  const name = pendingFood.name + ' ' + servingLabel;

  entries.push({ id: Date.now(), query: pendingFood.query, name, protein });
  saveEntries();
  document.getElementById('foodInput').value = '';
  hideConfirmPanel();
  render();
}

function setStatus(msg, type) {
  const el = document.getElementById('statusMsg');
  el.textContent = msg;
  el.className = 'status' + (type ? ' ' + type : '');
}

function setLogBtnDisabled(v) {
  document.getElementById('logBtn').disabled = v;
}

function clearInputError() {
  document.getElementById('foodInput').classList.remove('has-error');
}

// ─── Render ──────────────────────────────────────────────────────────────────
function render() {
  const total  = Math.round(entries.reduce((s, e) => s + e.protein, 0) * 10) / 10;
  const pct    = Math.min((total / goal) * 100, 100);
  const done   = total >= goal;

  document.getElementById('totalDisplay').textContent = total + 'g';
  document.getElementById('goalLabel').textContent    = 'of ' + goal + 'g goal';

  const bar = document.getElementById('barFill');
  bar.style.width = pct + '%';
  bar.classList.toggle('done', done);

  document.getElementById('goalBanner').classList.toggle('visible', done);

  const list  = document.getElementById('entryList');
  const empty = document.getElementById('emptyState');

  if (entries.length === 0) {
    empty.style.display = 'block';
    list.innerHTML = '';
    return;
  }

  empty.style.display = 'none';
  list.innerHTML = entries.map(e => {
    const showResolved = e.name && e.name.toLowerCase() !== e.query.toLowerCase();
    return '<div class="entry">' +
      '<div class="entry-info">' +
        '<div class="entry-query">' + esc(e.query) + '</div>' +
        (showResolved ? '<div class="entry-resolved">' + esc(e.name) + '</div>' : '') +
      '</div>' +
      '<div class="entry-protein">' + e.protein + '<span class="unit">g</span></div>' +
      '<button class="del-btn" data-id="' + e.id + '" aria-label="Remove">&#x2715;</button>' +
    '</div>';
  }).join('');
}

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── Settings ────────────────────────────────────────────────────────────────
function openSettings(force) {
  forcedSettings = !!force;
  document.getElementById('apiKeyInput').value = apiKey;
  document.getElementById('goalInput').value   = goal;
  document.getElementById('cancelBtn').style.display = force ? 'none' : '';
  document.getElementById('overlay').classList.remove('hidden');
}

function closeSettings() {
  if (forcedSettings) return;
  document.getElementById('overlay').classList.add('hidden');
}

function saveSettings() {
  const newKey  = document.getElementById('apiKeyInput').value.trim();
  const newGoal = parseInt(document.getElementById('goalInput').value, 10);

  const keyEl  = document.getElementById('apiKeyInput');
  const goalEl = document.getElementById('goalInput');
  keyEl.classList.remove('invalid');
  goalEl.classList.remove('invalid');

  if (!newKey) { keyEl.classList.add('invalid'); keyEl.focus(); return; }
  if (!newGoal || newGoal < 10) { goalEl.classList.add('invalid'); goalEl.focus(); return; }

  apiKey = newKey;
  goal   = newGoal;
  localStorage.setItem(STORAGE_KEY, apiKey);
  localStorage.setItem(STORAGE_GOAL, String(goal));
  forcedSettings = false;
  document.getElementById('overlay').classList.add('hidden');
  render();
}

// ─── Event Listeners ─────────────────────────────────────────────────────────
document.getElementById('logBtn').addEventListener('click', () => {
  logFood(document.getElementById('foodInput').value);
});

document.getElementById('foodInput').addEventListener('keydown', e => {
  if (e.key === 'Enter') logFood(e.target.value);
});

document.getElementById('foodInput').addEventListener('input', clearInputError);

document.getElementById('settingsBtn').addEventListener('click', () => openSettings(false));
document.getElementById('cancelBtn').addEventListener('click', closeSettings);
document.getElementById('saveBtn').addEventListener('click', saveSettings);

document.getElementById('overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('overlay')) closeSettings();
});

document.getElementById('entryList').addEventListener('click', e => {
  const btn = e.target.closest('.del-btn');
  if (btn) removeEntry(Number(btn.dataset.id));
});

document.getElementById('confirmLogBtn').addEventListener('click', commitConfirm);
document.getElementById('confirmCancelBtn').addEventListener('click', hideConfirmPanel);

document.getElementById('confirmGrams').addEventListener('input', () => {
  if (pendingFood) pendingFood.selectedLabel = null;
  document.querySelectorAll('.measure-btn').forEach(btn => btn.classList.remove('selected'));
  updateGramPreview();
});

document.getElementById('confirmGrams').addEventListener('keydown', e => {
  if (e.key === 'Enter') commitConfirm();
});

// ─── Boot ────────────────────────────────────────────────────────────────────
init();
