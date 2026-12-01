import { $ } from './ui.js';
import { api } from './api.js';
import { state } from './state.js';
import { initA11y } from './a11y.js';
import { initRouter } from './router.js';
import { initDictionary } from './dictionary.js';
import { initAlphabet } from './alphabet.js';
import { initLearn } from './learn.js';
import { initCommunicate } from './communicate.js';
import { initCaptions } from './captions.js';
import { initSoundAlert } from './soundalert.js';
import { initProgress } from './progress.js';
import { initAssistant } from './assistant.js';
import { initAuth } from './auth.js';

async function updateNetStatus() {
  const chip = $('#net-status');
  if (state.source !== 'server') {
    chip.textContent = 'Modo offline (dados do aparelho)';
    chip.classList.add('is-warn');
    return;
  }
  let provider = null;
  try {
    provider = (await api.request('/api/health')).provider;
  } catch {
    /* mostra só "Conectado" */
  }
  if (provider === 'memory') {
    chip.textContent = 'Servidor de teste (sem banco)';
    chip.classList.add('is-warn');
  } else {
    chip.textContent = provider ? `Conectado (banco: ${provider})` : 'Conectado ao servidor';
    chip.classList.remove('is-warn');
    chip.classList.add('is-ok');
  }
}

async function boot() {
  initA11y();

  const catalog = await api.loadCatalog();
  Object.assign(state, {
    categories: catalog.categories,
    signs: catalog.signs,
    lessons: catalog.lessons,
    phrases: catalog.phrases,
    source: catalog.source
  });
  await api.restoreSession();
  state.favorites = new Set(await api.loadFavorites());
  state.attempts = await api.loadAttempts();
  updateNetStatus();

  initDictionary();
  initAlphabet();
  initLearn();
  initCommunicate();
  initCaptions();
  initSoundAlert();
  initProgress();
  initAssistant();
  initAuth();
  initRouter();

  if ('serviceWorker' in navigator && window.APP_CONFIG?.PWA !== false && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

boot();
