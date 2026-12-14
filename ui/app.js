/* ==========================================================================
   QINSTALL — PRODUCTION WEBVIEW2 CONTROLLER
   Bridges all prototype UX features with real C# InstallerEngine backend.
   ========================================================================== */
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>';
const LOADER_DURATION_MS = 7000;

const loaderState = {
  running: false,
  startTime: 0,
  rafId: null,
  backendReady: false,
  lastText: 'Verificando red y Winget runtime...',
  pendingOutdated: null
};

const state = {
  apps: [],
  onlineResults: [],
  selectedKeys: new Set(),
  selectedOnlineMap: new Map(),
  env: {
    hasInternet: true,
    wingetAvailable: true,
    wingetVersion: '',
    isAdmin: false,
    localDir: 'local\\',
    installedCount: 0,
    outdatedCount: 0
  },
  isBusy: false,
  isSearchingOnline: false,
  searchQuery: '',
  searchSeq: 0,
  searchTimer: null,
  viewMode: 'table',
  catLayout: localStorage.getItem('qinstall_cat_layout') || 'sidebar',
  galleryCategory: '',
  themeMode: localStorage.getItem('qinstall_theme') || 'dark',
  contextKey: null
};

const CATEGORY_GRADIENTS = {
  'navegadores': ['#2563eb', '#06b6d4'],
  'utilidades': ['#4f46e5', '#8b5cf6'],
  'optimizacion': ['#d97706', '#f59e0b'],
  'arranque y reparacion': ['#dc2626', '#f97316'],
  'soporte y drivers': ['#059669', '#0ea5e9'],
  'multimedia': ['#db2777', '#ec4899'],
  'comunicacion': ['#059669', '#10b981'],
  'oficina': ['#0284c7', '#3b82f6'],
  'ia y agentes': ['#7c3aed', '#06b6d4'],
  'ides y jetbrains': ['#ec4899', '#8b5cf6'],
  'desarrollo': ['#0d9488', '#22d3ee'],
  'juegos': ['#9333ea', '#ec4899'],
  'runtimes': ['#475569', '#64748b'],
  'java': ['#b45309', '#ea580c'],
  'seguridad y vpn': ['#6d28d9', '#0ea5e9'],
  'vpn y privacidad': ['#6d28d9', '#0ea5e9'],
  'instaladores locales': ['#0f766e', '#14b8a6'],
  'resultados online (winget)': ['#059669', '#22c55e']
};

const CATEGORY_ICONS = {
  'navegadores': 'compass',
  'utilidades': 'wrench',
  'optimizacion': 'gauge',
  'optimización': 'gauge',
  'arranque y reparacion': 'hard-drive',
  'arranque y reparación': 'hard-drive',
  'soporte y drivers': 'shield-check',
  'multimedia': 'film',
  'comunicacion': 'message-square',
  'comunicación': 'message-square',
  'oficina': 'file-text',
  'ia y agentes': 'sparkles',
  'ides y jetbrains': 'terminal',
  'desarrollo': 'code-2',
  'juegos': 'gamepad-2',
  'runtimes': 'cpu',
  'runtimes y java': 'cpu',
  'java': 'coffee',
  'seguridad y vpn': 'shield',
  'vpn y privacidad': 'shield',
  'instaladores locales': 'folder-down',
  'resultados online (winget)': 'globe'
};

const APP_ICON_ALIASES = {
  amd_legacy: 'amd_autodetect',
  nvidia_legacy: 'nvidia_app',
  xbox_gamebar: 'xbox_app',
  gaming_services: 'xbox_app',
  office2024: 'office',
  office2021: 'office',
  office2019: 'office',
  office2016: 'office',
  codex_cli: 'chatgpt',
  claude_code: 'claude',
  gemini_cli: 'gemini',
  antigravity_ide: 'antigravity',
  antigravity_cli: 'antigravity',
  opencode_cli: 'opencode',
  copilot_app: 'copilot',
  copilot_cli: 'copilot',
  intellij_community: 'intellij',
  pycharm_community: 'pycharm',
  eclipse_jee: 'eclipse',
  eclipse_cpp: 'eclipse',
  devcpp_592: 'devcpp',
  vcredist_aio: 'vcredist',
  vcredist_x86: 'vcredist',
  vcredist_2013_x64: 'vcredist',
  vcredist_2013_x86: 'vcredist',
  vcredist_2012_x64: 'vcredist',
  vcredist_2012_x86: 'vcredist',
  vcredist_2010_x64: 'vcredist',
  vcredist_2010_x86: 'vcredist',
  vcredist_2008_x64: 'vcredist',
  vcredist_2008_x86: 'vcredist',
  vcredist_2005_x64: 'vcredist',
  vcredist_2005_x86: 'vcredist',
  dotnet6: 'dotnet',
  dotnet8: 'dotnet',
  dotnet9: 'dotnet',
  dotnet10: 'dotnet',
  dotnet11: 'dotnet',
  java8: 'java',
  java25: 'java',
  java11_jre: 'temurin',
  java11_jdk: 'temurin',
  java17_jre: 'temurin',
  java17: 'temurin',
  java21_jre: 'temurin',
  java21: 'temurin'
};

function getAppIconSrc(app) {
  if (!app || app.isOnlineSearch) return null;
  const rawId = (app.id || '').toLowerCase().trim();
  if (!rawId || rawId.startsWith('local_')) return null;
  const iconKey = APP_ICON_ALIASES[rawId] || rawId;
  return `icons/${encodeURIComponent(iconKey)}.png`;
}

function renderMiniAppIcon(app) {
  const src = getAppIconSrc(app);
  const catIcon = CATEGORY_ICONS[(app.category || '').toLowerCase()] || 'box';
  if (!src) {
    return `<span class="app-mini-icon fallback"><i data-lucide="${catIcon}" style="width:13px;height:13px;"></i></span>`;
  }
  return `<span class="app-mini-icon"><img src="${src}" alt="" loading="lazy" decoding="async" onerror="this.parentElement.classList.add('fallback'); this.remove();"><i data-lucide="${catIcon}" class="mini-fallback-svg" style="width:13px;height:13px;"></i></span>`;
}

const BASE_GENERAL_APPS = [
  'Google Chrome',
  'WhatsApp',
  'Telegram Desktop',
  '7-Zip',
  'WinRAR',
  'PDFgear',
  'SumatraPDF',
  'Visual C++ AIO (2005-2022)',
  'DirectX Runtime',
  '.NET Desktop Runtime 8 LTS',
  '.NET Desktop Runtime 10 LTS',
  'WebView2 Runtime'
];

const ESSENTIAL_PRESETS = {
  standard: [...BASE_GENERAL_APPS],
  ltsc: [
    'Microsoft Store (Instalar/Reparar)',
    'Xbox (App PC / LTSC)',
    'Xbox Game Bar (LTSC)',
    'Xbox Gaming Services (LTSC)',
    'Visual C++ AIO (2005-2022)',
    'DirectX Runtime',
    '.NET Desktop Runtime 8 LTS',
    '.NET Desktop Runtime 10 LTS',
    'WebView2 Runtime'
  ]
};

const PRESET_EXTRAS = {};

const PRESET_LABELS = {
  standard: 'Básico',
  ltsc: 'Windows LTSC'
};

let currentPresetName = localStorage.getItem('qinstall_active_preset') || 'standard';
let currentEssentialApps = JSON.parse(localStorage.getItem('qinstall_essentials_list') || 'null');
let customProfiles = JSON.parse(localStorage.getItem('qinstall_custom_profiles') || '{}');
if (!customProfiles || typeof customProfiles !== 'object' || Array.isArray(customProfiles)) {
  customProfiles = {};
}

const RESERVED_PROFILE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeProfileKey(key) {
  const clean = String(key || '').trim();
  return clean.length > 0 && !RESERVED_PROFILE_KEYS.has(clean);
}

function normalizeActiveProfile() {
  if (Object.prototype.hasOwnProperty.call(ESSENTIAL_PRESETS, currentPresetName)) {
    currentEssentialApps = [...ESSENTIAL_PRESETS[currentPresetName]];
  } else if (
    customProfiles &&
    isSafeProfileKey(currentPresetName) &&
    Object.prototype.hasOwnProperty.call(customProfiles, currentPresetName) &&
    Array.isArray(customProfiles[currentPresetName]) &&
    customProfiles[currentPresetName].length > 0
  ) {
    currentEssentialApps = [...customProfiles[currentPresetName]];
  } else {
    currentPresetName = 'standard';
    currentEssentialApps = [...ESSENTIAL_PRESETS.standard];
  }
  localStorage.setItem('qinstall_active_preset', currentPresetName);
  localStorage.setItem('qinstall_essentials_list', JSON.stringify(currentEssentialApps));
}

normalizeActiveProfile();

function postToHost(payload) {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage(payload);
  }
}

let iconRafId = null;
function refreshIcons() {
  if (iconRafId) return;
  iconRafId = requestAnimationFrame(() => {
    iconRafId = null;
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  });
}

function applyNyanBarPosition(bar, runner, pct) {
  const safe = Math.max(0, Math.min(100, Number(pct) || 0));
  if (safe <= 0.05) {
    if (bar) {
      bar.style.width = '0%';
      bar.style.borderRadius = '6px 0 0 6px';
    }
    if (runner) runner.style.left = '16px';
    return;
  }
  // El arcoiris recorre el 100% real del track sin dejar hueco al final; el gato se mantiene dentro del borde derecho
  if (bar) {
    bar.style.width = `${safe.toFixed(2)}%`;
    bar.style.borderRadius = safe >= 99.5 ? '6px' : '6px 0 0 6px';
  }
  if (runner) {
    runner.style.left = `clamp(16px, ${safe.toFixed(2)}%, 100%)`;
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function encodeJsArg(str) {
  return encodeURIComponent(String(str || '')).replace(/'/g, '%27');
}

/* ==========================================================================
   HOST MESSAGE HANDLER (C# -> JS)
   ========================================================================== */
if (window.chrome && window.chrome.webview) {
  window.chrome.webview.addEventListener('message', (ev) => {
    const msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
    if (!msg || !msg.type) return;

    switch (msg.type) {
      case 'loaderStep':
        if (msg.text) loaderState.lastText = msg.text;
        if (msg.pct >= 100) loaderState.backendReady = true;
        break;
      case 'stateUpdate':
        state.apps = msg.apps || [];
        state.env = msg.env || state.env;
        if (msg.storage) state.storage = msg.storage;
        if (msg.profiles && !state.portableProfilesLoaded) {
          state.portableProfilesLoaded = true;
          applyPortableProfiles(msg.profiles);
        }
        updateEnvHeader();
        updateStorageSettingsView();
        if (loaderState.running) {
          // Diferir el renderizado para no trabar la animacion fluida del loader
          setTimeout(() => {
            renderActiveView();
            updateCounter();
          }, 50);
        } else {
          renderActiveView();
          updateCounter();
        }
        const pathEl = document.getElementById('settingsLocalPath');
        if (pathEl && state.env.localDir) pathEl.textContent = state.env.localDir;
        if (!state.isBusy) {
          setStatusText(
            `Listo: ${state.apps.length} apps en catálogo · ${state.env.installedCount || 0} detectadas instaladas` +
            (state.env.outdatedCount > 0 ? ` · ${state.env.outdatedCount} caché(s) desactualizada(s)` : ''),
            0
          );
        }
        break;
      case 'onlineResults':
        if (msg.seq === state.searchSeq) {
          state.onlineResults = msg.items || [];
          state.isSearchingOnline = false;
          renderActiveView();
        }
        break;
      case 'log':
        appendLog(msg.time, msg.message, msg.level);
        break;
      case 'progress':
        setBusyState(!!msg.busy, msg.mode || 'idle');
        setStatusText(msg.statusText || '', msg.pct || 0);
        break;
      case 'downloadPct':
        if (state.isBusy) {
          const curEl = document.getElementById('statusMessageText');
          const curText = (curEl ? curEl.textContent : '').replace(/\s*\(\d+%\)$/, '');
          const batchMatch = curText.match(/\((\d+)\s*\/\s*(\d+)\)/);
          if (batchMatch && parseInt(batchMatch[2], 10) > 1) {
            if (curEl) curEl.textContent = `${curText} (${msg.pct}%)`;
          } else {
            setStatusText(`${curText} (${msg.pct}%)`, msg.pct);
          }
        }
        break;
      case 'appUpdated':
        applySingleAppUpdate(msg);
        break;
      case 'outdatedAlert':
        if (loaderState.running) {
          loaderState.pendingOutdated = msg.items || [];
        } else {
          showOutdatedModal(msg.items || [], false);
        }
        break;
      case 'mandatoryReplacePrompt':
        showOutdatedModal(msg.items || [], true, msg.silent, msg.upgrade);
        break;
      case 'offlinePrompt':
        showOfflinePromptModal(msg.needsInternet || [], msg.offlineCount || 0);
        break;
      case 'drivesList':
        renderExportDrivesList(msg.drives || []);
        break;
      case 'exportFolderPicked':
        if (msg.path) {
          state.exportTargetPath = msg.path;
          const inp = document.getElementById('exportDestInput');
          if (inp) inp.value = msg.path;
          document.querySelectorAll('.drive-card').forEach(el => el.classList.remove('selected'));
        }
        break;
      case 'exportDone':
        handleExportDone(msg);
        break;
      case 'localInstallerPicked':
        handleLocalInstallerPicked(msg);
        break;
      case 'localInstallerSaved':
        handleLocalInstallerSaved(msg);
        break;
      case 'selfUpdateStatus':
        state.env.selfUpdate = msg.selfUpdate || null;
        updateEnvHeader();
        if (state.env.selfUpdate && state.env.selfUpdate.available) {
          if (msg.userInitiated) {
            openSelfUpdateModal();
          } else if (!window.__qinstallSelfUpdatePrompted && !state.isBusy) {
            window.__qinstallSelfUpdatePrompted = true;
            openSelfUpdateModal();
          }
        }
        break;
      case 'networkUpdate': {
        const wasOnline = !!state.env.hasInternet;
        state.env.hasInternet = !!msg.hasInternet;
        state.env.networkLabel = msg.networkLabel || '';
        updateEnvHeader();
        renderActiveView();
        if (wasOnline !== state.env.hasInternet) {
          if (state.env.hasInternet) {
            const via = state.env.networkLabel ? ` (${state.env.networkLabel})` : '';
            showToast(`Conexión detectada automáticamente${via}.`, 'success');
          } else {
            showToast('Se perdió la conexión — Modo Offline activado automáticamente.', 'warn');
          }
        }
        break;
      }
      case 'summary':
        setBusyState(false, 'idle');
        showSummaryModal(msg.title, msg.headline, msg.items || [], !!msg.hasFailures);
        break;
      case 'toast':
        showToast(msg.message, msg.level || 'info');
        break;
    }
  });
}

/* ==========================================================================
   LOADING OVERLAY (7 SEGUNDOS FLUIDOS A 60 FPS)
   ========================================================================== */
function startSmoothLoader(waitForBackend) {
  if (loaderState.rafId) cancelAnimationFrame(loaderState.rafId);

  const ov = document.getElementById('loadingOverlay');
  const bar = document.getElementById('loaderBar');
  const runner = document.getElementById('loaderNyanRunner');
  const span = document.getElementById('loaderStatusSpan');

  if (ov) ov.classList.remove('hidden');
  loaderState.running = true;
  loaderState.startTime = performance.now();
  if (!waitForBackend) loaderState.backendReady = true;

  let lastShownText = '';

  function tick(now) {
    const elapsed = now - loaderState.startTime;
    const rawRatio = Math.min(1, elapsed / LOADER_DURATION_MS);
    // Curva suave ease-in-out cubica
    const eased = rawRatio < 0.5
      ? 2 * rawRatio * rawRatio
      : 1 - Math.pow(-2 * rawRatio + 2, 2) / 2;

    let pct = eased * 100;
    if (waitForBackend && !loaderState.backendReady && pct > 95) {
      pct = 95;
    }

    applyNyanBarPosition(bar, runner, pct);

    let stepText;
    if (pct < 25) {
      stepText = 'Verificando red y Winget runtime...';
    } else if (pct < 55) {
      stepText = state.apps.length > 0
        ? `Cargando catálogo (${state.apps.length} aplicaciones y carpeta local\\)...`
        : 'Cargando catálogo apps.json y carpeta local\\...';
    } else if (pct < 88) {
      stepText = state.apps.length > 0
        ? `Escaneando Windows (${state.env.installedCount || 0} aplicaciones detectadas)...`
        : 'Escaneando aplicaciones instaladas en Windows...';
    } else {
      stepText = '¡Todo listo! Preparando interfaz...';
    }

    if (span && stepText !== lastShownText) {
      lastShownText = stepText;
      span.textContent = stepText;
    }

    if (elapsed >= LOADER_DURATION_MS && (!waitForBackend || loaderState.backendReady)) {
      applyNyanBarPosition(bar, runner, 100);
      loaderState.running = false;
      loaderState.rafId = null;
      setTimeout(() => {
        if (ov) ov.classList.add('hidden');
        if (loaderState.pendingOutdated && loaderState.pendingOutdated.length > 0) {
          const items = loaderState.pendingOutdated;
          loaderState.pendingOutdated = null;
          showOutdatedModal(items, false);
        }
      }, 300);
      return;
    }

    loaderState.rafId = requestAnimationFrame(tick);
  }

  loaderState.rafId = requestAnimationFrame(tick);
}

function replayLoadingScreen() {
  const modal = document.getElementById('settingsBackdrop');
  if (modal) modal.classList.remove('show');
  startSmoothLoader(false);
}

/* ==========================================================================
   HEADER BADGES & THEME SYSTEM
   ========================================================================== */
function updateEnvHeader() {
  const netBadge = document.getElementById('netBadge');
  const netIconWrap = document.getElementById('netBadgeIconWrap');
  const netLabelEl = document.getElementById('netBadgeLabel');
  const diagNet = document.getElementById('diagNetVal');
  let iconName = 'wifi-off';

  if (state.env.hasInternet) {
    const rawLabel = (state.env.networkLabel || '').trim();
    const low = rawLabel.toLowerCase();
    const isEth = low.includes('ethernet');
    const netTitle = rawLabel ? `${rawLabel} (Conectado)` : 'Internet: Conectado';
    netBadge.className = 'env-badge icon-pill';
    netBadge.title = netTitle;
    iconName = isEth ? 'ethernet-port' : 'wifi';
    if (netLabelEl) {
      if (low.includes('ethernet') && low.includes('wi-fi')) netLabelEl.textContent = 'Ethernet + Wi-Fi';
      else if (isEth) netLabelEl.textContent = 'Ethernet';
      else if (low.includes('wi-fi') || low.includes('wifi')) netLabelEl.textContent = 'Wi-Fi';
      else netLabelEl.textContent = 'Online';
    }
    if (diagNet) diagNet.textContent = rawLabel ? rawLabel : 'Conectado (OK)';
  } else {
    netBadge.className = 'env-badge icon-pill offline';
    netBadge.title = 'Sin Internet (Modo Offline)';
    iconName = 'wifi-off';
    if (netLabelEl) netLabelEl.textContent = 'Offline';
    if (diagNet) diagNet.textContent = 'Sin conexión';
  }

  if (netIconWrap && netIconWrap.dataset.icon !== iconName) {
    netIconWrap.dataset.icon = iconName;
    netIconWrap.innerHTML = `<i data-lucide="${iconName}" style="width: 14px; height: 14px;"></i>`;
    refreshIcons();
  }

  const diagVer = document.getElementById('diagAppVerVal');
  if (diagVer) diagVer.textContent = `v${state.env.appVersion || '1.1.2'}`;

  const selfBtn = document.getElementById('btnSelfUpdate');
  const selfLbl = document.getElementById('btnSelfUpdateLabel');
  const su = state.env.selfUpdate;
  if (selfBtn) {
    if (su && su.available && state.env.hasInternet) {
      if (selfLbl) selfLbl.textContent = `Actualizar qInstall ${su.tagName || ''}`.trim();
      selfBtn.title = `Nueva versión ${su.tagName || ''} disponible (actual: v${su.currentVersion || state.env.appVersion || '1.1.2'})`;
      selfBtn.style.display = 'inline-flex';
    } else {
      selfBtn.style.display = 'none';
    }
  }

  const outdatedCount = getOutdatedUsbApps().length || state.env.outdatedCount || 0;
  const storBadge = document.getElementById('storageOutdatedBadge');
  if (storBadge) {
    if (outdatedCount > 0) {
      storBadge.textContent = String(outdatedCount);
      storBadge.style.display = 'inline-flex';
      storBadge.title = `${outdatedCount} ejecutable(s) en el pendrive con nueva versión`;
    } else {
      storBadge.style.display = 'none';
    }
  }
  updateUsbUpdatesBanner();

  const wgBadge = document.getElementById('wingetBadge');
  const wgIcon = document.getElementById('wingetBadgeIcon');
  const btnWg = document.getElementById('btnInstallWinget');
  const btnWgLbl = document.getElementById('btnInstallWingetLabel');
  const diagWg = document.getElementById('diagWingetVal');
  if (state.env.wingetAvailable) {
    const wgLabel = state.env.wingetVersion ? `Winget OK (${state.env.wingetVersion})` : 'Winget OK';
    wgBadge.className = 'env-badge icon-pill';
    wgBadge.title = wgLabel;
    if (wgIcon) wgIcon.setAttribute('data-lucide', 'package-check');
    if (diagWg) diagWg.textContent = state.env.wingetVersion || 'Disponible';
    btnWg.style.display = 'none';
  } else {
    const hasOffKit = !!state.env.wingetOfflineReady;
    wgBadge.className = 'env-badge icon-pill error';
    wgBadge.title = hasOffKit ? 'Winget no instalado (kit offline listo en local\\winget\\)' : 'Winget no instalado';
    if (wgIcon) wgIcon.setAttribute('data-lucide', 'package-x');
    if (diagWg) diagWg.textContent = hasOffKit ? 'No instalado (Kit USB listo)' : 'No instalado';
    if (btnWgLbl) {
      btnWgLbl.textContent = (!state.env.hasInternet && hasOffKit) ? 'Instalar Winget (Offline)' : 'Instalar Winget';
    }
    btnWg.style.display = (state.env.hasInternet || hasOffKit) ? 'inline-flex' : 'none';
  }

  const saveKitLbl = document.getElementById('btnSaveWingetKitLabel');
  if (saveKitLbl) {
    saveKitLbl.textContent = state.env.wingetOfflineReady
      ? `Kit Winget listo (${formatBytes(state.env.wingetKitSizeBytes || 0)})`
      : 'Guardar Winget offline';
  }

  const upBadge = document.getElementById('upgradeCountBadge');
  const upBtn = document.getElementById('btnUpgradeAll');
  const upCount = Number(state.env.updatesCount || 0);
  if (upBadge) {
    if (upCount > 0) {
      upBadge.textContent = String(upCount);
      upBadge.style.display = 'inline-flex';
    } else {
      upBadge.style.display = 'none';
    }
  }
  if (upBtn) {
    upBtn.title = upCount > 0
      ? `${upCount} aplicación(es) con nueva versión disponible (conserva tus datos y configuraciones)`
      : 'Buscar y aplicar actualizaciones disponibles vía Winget (conserva tus datos y configuraciones)';
  }
  refreshIcons();
}

function toggleThemeMenu() {
  document.getElementById('themeMenu').classList.toggle('show');
}

function selectTheme(mode) {
  state.themeMode = mode;
  localStorage.setItem('qinstall_theme', mode);
  applyTheme(mode);
  persistPortableProfiles();
  document.getElementById('themeMenu').classList.remove('show');
}

function applyTheme(mode) {
  let effective = mode;
  if (mode === 'system') {
    effective = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', effective);
  postToHost({ action: 'setWindowTheme', dark: effective === 'dark' });

  document.querySelectorAll('.theme-option').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.themeVal === mode);
  });

  const btn = document.getElementById('themeToggleBtn');
  const icon = document.getElementById('currentThemeIcon');
  if (icon) {
    if (mode === 'dark') {
      if (btn) btn.title = 'Tema: Modo Oscuro';
      icon.setAttribute('data-lucide', 'moon');
      icon.style.color = '#60a5fa';
    } else if (mode === 'light') {
      if (btn) btn.title = 'Tema: Modo Claro';
      icon.setAttribute('data-lucide', 'sun');
      icon.style.color = '#f59e0b';
    } else {
      if (btn) btn.title = 'Tema: Sistema';
      icon.setAttribute('data-lucide', 'laptop');
      icon.style.color = '#10b981';
    }
    refreshIcons();
  }
}

/* ==========================================================================
   RENDERING (GRID + DENSE TABLE + ONLINE WINGET SEARCH)
   ========================================================================== */
function getBadgesHtml(app) {
  const src = (app.source || 'winget').toLowerCase();
  if (src === 'powershell') {
    const netBadge = !state.env.hasInternet && app.requiresInternet
      ? { text: 'SIN RED', cls: 'badge-nonet' }
      : (app.requiresInternet
        ? { text: 'ONLINE', cls: 'badge-online' }
        : { text: 'OFFLINE', cls: 'badge-offline' });
    return `<span class="badge-group"><span class="badge badge-tool badge-compact">TOOL</span><span class="badge ${netBadge.cls} badge-compact">${netBadge.text}</span></span>`;
  }

  const encKey = encodeJsArg(app.key || '');
  if (app.installed && app.hasUpdate) {
    const vTip = `Clic para actualizar de v${escapeHtml(app.installedVersion || '?')} a v${escapeHtml(app.availableVersion || '?')} (conserva tus datos)`;
    return `<span class="badge-group"><span class="badge badge-installed badge-compact">INSTALADO</span><button type="button" class="badge badge-update badge-compact badge-update-btn" title="${vTip}" onclick="event.stopPropagation(); confirmSingleAppAction(decodeURIComponent('${encKey}'), 'update', false)">↻ v${escapeHtml(app.availableVersion || 'NUEVA')}</button></span>`;
  }
  if (app.installed) return '<span class="badge badge-installed">INSTALADO</span>';
  if (app.outdated) {
    const cTip = `Clic para reemplazar caché local v${escapeHtml(app.cachedVersion || '?')} por v${escapeHtml(app.latestVersion || 'nueva')}`;
    return `<button type="button" class="badge badge-update badge-update-btn" title="${cTip}" onclick="event.stopPropagation(); replaceSingleOutdatedCache(decodeURIComponent('${encKey}'))">ACTUALIZAR</button>`;
  }
  if (app.hasOffline && !app.requiresInternet) return '<span class="badge badge-offline">DESCARGADO</span>';
  if (!state.env.hasInternet && app.requiresInternet) return '<span class="badge badge-nonet">SIN RED</span>';
  if (src === 'winget') return '<span class="badge badge-online">ONLINE</span>';
  if (src === 'url') return '<span class="badge badge-url">URL</span>';
  return app.requiresInternet
    ? '<span class="badge badge-online">ONLINE</span>'
    : '<span class="badge badge-offline">DESCARGADO</span>';
}

function getAppTooltip(app) {
  if (app.outdated) {
    return `INSTALADOR LOCAL DESACTUALIZADO: tienes v${app.cachedVersion} y existe v${app.latestVersion}. Debes reemplazarlo antes de instalar.`;
  }
  const parts = [];
  if (app.description) parts.push(app.description);
  if (app.offlineBlocked && app.offlineBlockReason) parts.push(`Restricción de espacio: ${app.offlineBlockReason}`);
  if (app.hasOffline && app.cachedVersion) parts.push(`Caché local: v${app.cachedVersion} (funciona sin Internet)`);
  if (app.target) parts.push(`Destino: ${app.target}`);
  if (!app.isOnlineSearch) parts.push('Clic derecho para quitar del catálogo');
  return parts.join('\n');
}

function getFilteredApps() {
  let list = state.apps;
  if (state.showSelectedOnly) {
    list = list.filter(a => state.selectedKeys.has(a.key));
  }
  const q = state.searchQuery.toLowerCase().trim();
  if (!q) return list;
  return list.filter(a =>
    (a.name && a.name.toLowerCase().includes(q)) ||
    (a.category && a.category.toLowerCase().includes(q)) ||
    (a.description && a.description.toLowerCase().includes(q)) ||
    (a.target && a.target.toLowerCase().includes(q))
  );
}

const CATEGORY_LABELS = {
  'Optimizacion': 'Optimización',
  'Arranque y Reparacion': 'Arranque y Reparación',
  'Comunicacion': 'Comunicación'
};

function getCategoryDisplayName(cat) {
  if (cat === '__ALL__') return 'Todas';
  return CATEGORY_LABELS[cat] || cat;
}

function getCategoryFilteredApps(baseList) {
  if (!state.galleryCategory) return [];
  if (state.galleryCategory === '__ALL__') return baseList;
  return baseList.filter(a => (a.category || 'Otros') === state.galleryCategory);
}

function getVisibleCatalogApps() {
  return getCategoryFilteredApps(getFilteredApps());
}

function applyCategoryLayout(layout) {
  const safe = layout === 'topbar' ? 'topbar' : 'sidebar';
  state.catLayout = safe;
  localStorage.setItem('qinstall_cat_layout', safe);
  const shell = document.getElementById('catalogShell');
  if (shell) {
    shell.classList.toggle('layout-sidebar', safe === 'sidebar');
    shell.classList.toggle('layout-topbar', safe === 'topbar');
  }
  document.querySelectorAll('.cat-layout-opt').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.catLayout === safe);
  });
}

function setCategoryLayout(layout) {
  applyCategoryLayout(layout);
  persistPortableProfiles();
  showToast(layout === 'topbar' ? 'Categorías en barra superior (1 fila).' : 'Categorías en barra lateral izquierda.', 'info');
}

function scrollCategoryBar(delta) {
  const bar = document.getElementById('galleryCatBar');
  if (bar) bar.scrollBy({ left: delta, behavior: 'smooth' });
}

function renderCategoryBar(filtered) {
  const catBar = document.getElementById('galleryCatBar');
  if (!catBar) return;

  const combined = [...filtered];
  if (state.searchQuery.trim().length >= 2 && state.onlineResults.length > 0) {
    combined.push(...state.onlineResults);
  }

  const cats = [];
  const counts = new Map();
  const selCounts = new Map();
  let totalSel = 0;

  for (const app of combined) {
    const c = app.category || 'Otros';
    if (!counts.has(c)) {
      cats.push(c);
      counts.set(c, 0);
      selCounts.set(c, 0);
    }
    counts.set(c, counts.get(c) + 1);
    if (state.selectedKeys.has(app.key)) {
      selCounts.set(c, selCounts.get(c) + 1);
      totalSel++;
    }
  }

  if (cats.length === 0) {
    state.galleryCategory = '';
    catBar.innerHTML = '';
    return;
  }

  if (state.galleryCategory !== '__ALL__' && !cats.includes(state.galleryCategory)) {
    state.galleryCategory = cats[0];
  }

  const allActive = state.galleryCategory === '__ALL__' ? 'active' : '';
  const allSelHtml = totalSel > 0 ? `<span class="cat-sel-dot" title="${totalSel} seleccionada(s)">${totalSel}</span>` : '';
  const allBtn = `<button class="gallery-cat-pill ${allActive}" onclick="selectGalleryCategory('__ALL__')"><i data-lucide="layers" style="width:13px;height:13px;"></i><span class="cat-label">Todas</span><span class="cat-meta">${allSelHtml}<span class="cat-count">${combined.length}</span></span></button>`;

  const catBtns = cats.map(c => {
    const enc = encodeJsArg(c);
    const active = state.galleryCategory === c ? 'active' : '';
    const iconName = CATEGORY_ICONS[c.toLowerCase()] || 'box';
    const label = getCategoryDisplayName(c);
    const cnt = counts.get(c) || 0;
    const sCnt = selCounts.get(c) || 0;
    const selHtml = sCnt > 0 ? `<span class="cat-sel-dot" title="${sCnt} seleccionada(s)">${sCnt}</span>` : '';
    return `<button class="gallery-cat-pill ${active}" onclick="selectGalleryCategory(decodeURIComponent('${enc}'))"><i data-lucide="${iconName}" style="width:13px;height:13px;"></i><span class="cat-label">${escapeHtml(label)}</span><span class="cat-meta">${selHtml}<span class="cat-count">${cnt}</span></span></button>`;
  }).join('');

  catBar.innerHTML = allBtn + catBtns;
}

function renderActiveView() {
  const filtered = getFilteredApps();
  renderCategoryBar(filtered);

  const combined = [...filtered];
  if (state.searchQuery.trim().length >= 2 && state.onlineResults.length > 0) {
    combined.push(...state.onlineResults);
  }
  const visible = getCategoryFilteredApps(combined);

  renderTableView(visible);
  refreshIcons();
  updateCounter();
}

function selectGalleryCategory(cat) {
  state.galleryCategory = cat;
  renderActiveView();
  const scrollTarget = document.getElementById('appTableContainer');
  if (scrollTarget) scrollTarget.scrollTop = 0;
}

function renderAllViews() {
  renderActiveView();
}

function renderCardsView(filtered) {
  const grid = document.getElementById('appGrid');
  if (!grid) return;
  const groups = new Map();

  for (const app of filtered) {
    const cat = app.category || 'Otros';
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(app);
  }

  let html = '';
  for (const [catName, list] of groups.entries()) {
    const iconName = CATEGORY_ICONS[catName.toLowerCase()] || 'box';
    html += `
      <section class="category-card">
        <div class="category-header">
          <div class="category-title-wrap">
            <div class="category-icon"><i data-lucide="${iconName}" style="width:15px;height:15px;"></i></div>
            <span class="category-title">${escapeHtml(catName)}</span>
          </div>
          <span class="category-counter">${list.length} ${list.length === 1 ? 'app' : 'apps'}</span>
        </div>
        <div class="app-list">
          ${list.map(app => renderCardRow(app, false)).join('')}
        </div>
      </section>`;
  }

  // Tarjeta de resultados online en Winget cuando el usuario escribe en Buscar:
  const q = state.searchQuery.trim();
  if (q.length >= 2 && state.env.hasInternet && state.env.wingetAvailable) {
    if (state.onlineResults.length > 0) {
      html += `
        <section class="category-card online-search-card">
          <div class="category-header">
            <div class="category-title-wrap">
              <div class="category-icon"><i data-lucide="globe" style="width:15px;height:15px;"></i></div>
              <span class="category-title">Resultados Online (Winget)</span>
            </div>
            <span class="category-counter">${state.onlineResults.length} online</span>
          </div>
          <div class="app-list">
            ${state.onlineResults.map(app => renderCardRow(app, true)).join('')}
          </div>
        </section>`;
    } else if (state.isSearchingOnline) {
      html += `
        <section class="category-card online-search-card">
          <div class="category-header">
            <div class="category-title-wrap">
              <div class="category-icon"><i data-lucide="loader" style="width:15px;height:15px;"></i></div>
              <span class="category-title">Buscando en Winget...</span>
            </div>
          </div>
          <div class="app-list" style="padding:14px; color:var(--text-muted); font-size:12.5px;">
            Consultando "${escapeHtml(q)}" en el repositorio oficial de Winget...
          </div>
        </section>`;
    }
  }

  if (!html) {
    html = `
      <section class="category-card" style="grid-column: 1 / -1; padding: 28px; text-align:center; color:var(--text-muted);">
        Sin coincidencias para "${escapeHtml(q)}".
      </section>`;
  }

  grid.innerHTML = html;
}

function renderCardRow(app, isOnlineSearch) {
  const isSel = state.selectedKeys.has(app.key);
  const badgesHtml = getBadgesHtml(app);
  const tip = escapeHtml(getAppTooltip(app));
  const encodedKey = encodeJsArg(app.key);
  const ctxAttr = isOnlineSearch ? '' : `oncontextmenu="openContextMenu(event, decodeURIComponent('${encodedKey}'))"`;
  const saveBtn = isOnlineSearch
    ? `<button class="btn-quick-save" title="Guardar en tu catálogo" onclick="event.stopPropagation(); quickSaveOnline(decodeURIComponent('${encodedKey}'))">+</button>`
    : '';

  return `
    <div class="app-row ${isSel ? 'selected' : ''}" data-key="${escapeHtml(app.key)}" title="${tip}"
         onclick="toggleAppSelection(decodeURIComponent('${encodedKey}'), ${isOnlineSearch})" ${ctxAttr}>
      <div class="app-left">
        <div class="custom-checkbox">${CHECK_SVG}</div>
        ${renderMiniAppIcon(app)}
        <span class="app-name">${escapeHtml(app.name)}</span>
      </div>
      <div class="app-right">
        ${saveBtn}
        ${badgesHtml}
      </div>
    </div>`;
}

function renderTableView(items) {
  const tbody = document.getElementById('denseTableBody');
  if (!tbody) return;
  if (!items || items.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-muted);">Sin aplicaciones para mostrar.</td></tr>`;
    return;
  }

  tbody.innerHTML = items.map(app => {
    const isSel = state.selectedKeys.has(app.key);
    const badgesHtml = getBadgesHtml(app);
    const encodedKey = encodeJsArg(app.key);
    const isOnline = !!app.isOnlineSearch;
    const catIcon = CATEGORY_ICONS[(app.category || '').toLowerCase()] || 'box';
    const cacheCol = app.outdated
      ? `v${escapeHtml(app.cachedVersion)} → v${escapeHtml(app.latestVersion)}`
      : (app.cachedVersion ? `v${escapeHtml(app.cachedVersion)}` : (app.hasOffline ? 'Local listo' : '—'));
    const sourceLabel = (app.source || 'winget').toUpperCase();
    const canUninstall = !!app.installed && (app.source || 'winget') !== 'powershell';
    const ctxAttr = isOnline ? '' : `oncontextmenu="openContextMenu(event, decodeURIComponent('${encodedKey}'))"`;

    let actionButtons = '';
    if (isOnline) {
      actionButtons = `
        <button class="table-action-btn" title="Guardar en tu catálogo" onclick="event.stopPropagation(); quickSaveOnline(decodeURIComponent('${encodedKey}'))">+ Guardar</button>
        <button class="table-action-btn action-install" title="Instalar ahora" onclick="event.stopPropagation(); confirmSingleAppAction(decodeURIComponent('${encodedKey}'), 'install', true)">Instalar</button>`;
    } else if (app.installed) {
      const updBtn = app.hasUpdate
        ? `<button class="table-action-btn action-update" title="Actualizar de v${escapeHtml(app.installedVersion || '?')} a v${escapeHtml(app.availableVersion || '?')} (conserva tus datos)" onclick="event.stopPropagation(); confirmSingleAppAction(decodeURIComponent('${encodedKey}'), 'update', false)">Actualizar</button>`
        : `<span class="table-uptodate-tag" title="Instalada y al día">Al día</span>`;
      const unBtn = canUninstall
        ? `<button class="table-action-btn action-danger" title="Desinstalar esta aplicación del equipo" onclick="event.stopPropagation(); confirmUninstallApp(decodeURIComponent('${encodedKey}'))">Desinstalar</button>`
        : '';
      actionButtons = updBtn + unBtn;
    } else if (app.outdated) {
      actionButtons = `<button class="table-action-btn action-warn" title="Reemplazar instalador antiguo e instalar" onclick="event.stopPropagation(); confirmSingleAppAction(decodeURIComponent('${encodedKey}'), 'install', false)">Reemplazar</button>`;
    } else {
      const tipIns = (app.hasOffline && !app.requiresInternet) ? 'Instalar offline desde tu pendrive' : 'Instalar en esta PC';
      actionButtons = `<button class="table-action-btn action-install" title="${tipIns}" onclick="event.stopPropagation(); confirmSingleAppAction(decodeURIComponent('${encodedKey}'), 'install', false)">Instalar</button>`;
    }

    return `
      <tr class="table-row ${isSel ? 'selected' : ''}" data-key="${escapeHtml(app.key)}"
          onclick="toggleAppSelection(decodeURIComponent('${encodedKey}'), ${isOnline})" ${ctxAttr}>
        <td style="text-align:center;">
          <div class="custom-checkbox" style="margin:auto;">${CHECK_SVG}</div>
        </td>
        <td><div class="table-app-cell">${renderMiniAppIcon(app)}<span class="table-app-name">${escapeHtml(app.name)}</span></div></td>
        <td>
          <span class="table-cat-badge">
            <i data-lucide="${catIcon}" style="width:12px;height:12px;"></i>
            <span>${escapeHtml(getCategoryDisplayName(app.category || 'Otros'))}</span>
          </span>
        </td>
        <td class="table-mono">${cacheCol}</td>
        <td class="table-mono">${escapeHtml(sourceLabel)}</td>
        <td>${badgesHtml}</td>
        <td style="text-align:right;">
          <div class="table-actions-wrap">${actionButtons}</div>
        </td>
      </tr>`;
  }).join('');
}

function applySingleAppUpdate(msg) {
  const app = state.apps.find(a => a.key === msg.key);
  if (app) {
    app.installed = !!msg.installed;
    app.hasOffline = !!msg.hasOffline;
    app.requiresInternet = !!msg.requiresInternet;
    app.cachedVersion = msg.cachedVersion || '';
    if (typeof msg.cachedSizeBytes === 'number') app.cachedSizeBytes = msg.cachedSizeBytes;
    app.outdated = !!msg.outdated;
    if (typeof msg.hasUpdate === 'boolean') app.hasUpdate = msg.hasUpdate;
    if (typeof msg.installedVersion === 'string') app.installedVersion = msg.installedVersion;
    if (typeof msg.availableVersion === 'string') app.availableVersion = msg.availableVersion;
  }
  if (typeof msg.updatesCount === 'number') {
    state.env.updatesCount = msg.updatesCount;
  }
  state.env.outdatedCount = getOutdatedUsbApps().length;
  updateEnvHeader();
  if (msg.uncheck) {
    state.selectedKeys.delete(msg.key);
    state.selectedOnlineMap.delete(msg.key);
  }
  renderAllViews();
  updateStorageSettingsView();
  updateCounter();
}

/* ==========================================================================
   SELECTION, ESSENTIALS PROFILES & VIEW SWITCHING
   ========================================================================== */
function toggleAppSelection(key, isOnlineSearch) {
  if (state.isBusy) return;
  if (state.selectedKeys.has(key)) {
    state.selectedKeys.delete(key);
    state.selectedOnlineMap.delete(key);
  } else {
    state.selectedKeys.add(key);
    if (isOnlineSearch) {
      const found = state.onlineResults.find(a => a.key === key);
      if (found) state.selectedOnlineMap.set(key, found);
    }
  }
  if (state.showSelectedOnly) {
    renderAllViews();
  } else {
    syncSelectionVisuals();
  }
  updateCounter();
}

function syncSelectionVisuals() {
  document.querySelectorAll('.app-row, .table-row').forEach(el => {
    const k = el.getAttribute('data-key');
    const isSel = state.selectedKeys.has(k);
    el.classList.toggle('selected', isSel);
  });
  renderCategoryBar(getFilteredApps());
  refreshIcons();
}

function updateCounter() {
  const selCount = state.selectedKeys.size;
  document.getElementById('selectedCount').textContent = selCount;
  const selBtn = document.getElementById('filterSelectedOnly');
  const selLbl = document.getElementById('filterSelectedOnlyLabel');
  if (selBtn) {
    if (selCount > 0) {
      selBtn.style.display = 'inline-flex';
      selBtn.classList.toggle('active', !!state.showSelectedOnly);
      if (selLbl) selLbl.textContent = `Seleccionadas (${selCount})`;
    } else {
      selBtn.style.display = 'none';
      selBtn.classList.remove('active');
      if (state.showSelectedOnly) {
        state.showSelectedOnly = false;
        renderAllViews();
      }
    }
  }
  const visible = getVisibleCatalogApps();
  const hdrChk = document.getElementById('tableHeaderCheck');
  if (hdrChk) {
    hdrChk.checked = visible.length > 0 && visible.every(a => state.selectedKeys.has(a.key));
  }
  updateInstallButtonLabel();
}

function updateInstallButtonLabel() {
  if (state.isBusy) return;
  const lbl = document.getElementById('btnInstallLabel');
  const btn = document.getElementById('btnInstall');
  if (!lbl || !btn) return;

  const apps = getSelectedAppsInfo();
  if (apps.length === 0) {
    lbl.textContent = 'Instalar en esta PC';
    btn.title = 'Instala en esta PC las apps seleccionadas: usa primero tus instaladores guardados sin Internet (DESCARGADO/LOCAL) y solo usa Internet si alguna no está descargada';
    return;
  }

  let offlineCount = 0;
  let onlineCount = 0;
  for (const a of apps) {
    if (a.hasOffline && !a.requiresInternet) offlineCount++;
    else onlineCount++;
  }

  if (offlineCount > 0 && onlineCount === 0) {
    lbl.textContent = `Instalar offline (${offlineCount})`;
    btn.title = `Todas las seleccionadas (${offlineCount}) ya están guardadas en tu pendrive: se instalarán 100% sin Internet.`;
  } else if (offlineCount > 0 && onlineCount > 0) {
    lbl.textContent = `Instalar (${offlineCount} offline + ${onlineCount} online)`;
    btn.title = `${offlineCount} se instalarán offline desde tu pendrive y ${onlineCount} desde Internet.`;
  } else {
    lbl.textContent = `Instalar en esta PC (${onlineCount})`;
    btn.title = `Instalará ${onlineCount} ${onlineCount === 1 ? 'aplicación' : 'aplicaciones'} en esta PC usando Internet (o usa "Descargar offline" primero para guardarlas en el pendrive).`;
  }
}

function switchView(mode, persist = true) {
  state.viewMode = 'table';
  localStorage.setItem('qinstall_view', 'table');
  const tbl = document.getElementById('appTableContainer');
  if (tbl) tbl.style.display = 'flex';
  if (state.apps.length > 0) {
    renderActiveView();
    if (persist) persistPortableProfiles();
  }
}

function toggleEssentials() {
  if (state.isBusy) return;
  const btn = document.getElementById('filterEssentials');
  if (btn.classList.contains('active')) {
    clearSelection();
    btn.classList.remove('active');
    return;
  }
  state.selectedKeys.clear();
  state.selectedOnlineMap.clear();
  for (const app of state.apps) {
    if (currentEssentialApps.includes(app.name) && !app.installed) {
      state.selectedKeys.add(app.key);
    }
  }
  btn.classList.add('active');
  syncSelectionVisuals();
  updateCounter();
}

function toggleEssentialsMenu(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('essentialsMenu');
  menu.classList.toggle('show');
  if (menu.classList.contains('show')) {
    renderCustomProfiles();
    renderEssentialsPicker();
    updatePresetBadge();
    previewActiveProfile();
  }
}

function getProfileDisplayName(name) {
  if (!name) return 'Básico';
  return PRESET_LABELS[name] || (name.charAt(0).toUpperCase() + name.slice(1));
}

function renderProfilePreview(label, appList, presetKey) {
  const titleEl = document.getElementById('profilePreviewTitle');
  const chipsEl = document.getElementById('profilePreviewChips');
  if (!titleEl || !chipsEl) return;
  const list = Array.isArray(appList) ? appList : [];
  const installedSet = new Set((state.apps || []).filter(a => a && a.installed).map(a => a.name));
  const pendingCount = list.filter(n => !installedSet.has(n)).length;

  titleEl.textContent = list.length === 0
    ? `${label}: sin aplicaciones`
    : `${label} — ${list.length} apps en total (${pendingCount} por instalar):`;

  if (list.length === 0) {
    chipsEl.innerHTML = '<span class="custom-profiles-empty">Marca apps en el catálogo y créalo arriba.</span>';
    return;
  }

  // Para perfiles complementarios (Oficina, Gamer, Dev, Técnico, LTSC), mostrar la Base General compactada + solo sus extras
  const extras = presetKey && PRESET_EXTRAS[presetKey] ? PRESET_EXTRAS[presetKey] : null;
  if (extras) {
    const basePending = BASE_GENERAL_APPS.filter(n => !installedSet.has(n)).length;
    const baseTip = `Base obligatoria (${BASE_GENERAL_APPS.length} apps): ${BASE_GENERAL_APPS.join(', ')}`;
    const baseChip = `<span class="profile-preview-chip base-badge" title="${escapeHtml(baseTip)}">★ Base General (${BASE_GENERAL_APPS.length}${basePending > 0 ? `, ${basePending} pend.` : ', ✓'})</span>`;
    const extraChips = extras.map(name => {
      const isInst = installedSet.has(name);
      const tip = isInst ? 'Ya instalada en esta PC' : 'Complemento de este perfil';
      return `<span class="profile-preview-chip${isInst ? ' installed' : ''}" title="${tip}">${isInst ? '✓ ' : '+ '}${escapeHtml(name)}</span>`;
    }).join('');
    chipsEl.innerHTML = baseChip + extraChips;
    return;
  }

  chipsEl.innerHTML = list.map(name => {
    const isInst = installedSet.has(name);
    const tip = isInst ? 'Ya instalada en esta PC' : 'Se marcará para instalar';
    return `<span class="profile-preview-chip${isInst ? ' installed' : ''}" title="${tip}">${isInst ? '✓ ' : ''}${escapeHtml(name)}</span>`;
  }).join('');
}

function previewPresetApps(presetKey) {
  if (!ESSENTIAL_PRESETS[presetKey]) return;
  renderProfilePreview(getProfileDisplayName(presetKey), ESSENTIAL_PRESETS[presetKey], presetKey);
}

function previewCustomProfileApps(name) {
  const list = customProfiles && customProfiles[name];
  if (!Array.isArray(list)) return;
  renderProfilePreview(name, list, null);
}

function previewActiveProfile() {
  const pk = ESSENTIAL_PRESETS[currentPresetName] ? currentPresetName : null;
  renderProfilePreview(getProfileDisplayName(currentPresetName), currentEssentialApps, pk);
}

function exportCustomProfiles() {
  const names = Object.keys(customProfiles || {});
  const payload = {
    app: 'qInstall',
    exportedAt: new Date().toISOString(),
    activePreset: currentPresetName,
    customProfiles: names.length > 0 ? customProfiles : { [getProfileDisplayName(currentPresetName)]: currentEssentialApps }
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = names.length === 1
    ? `qinstall-perfil-${names[0].toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}.json`
    : 'qinstall-perfiles.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Perfiles exportados en archivo .json.', 'success');
}

function triggerImportProfiles() {
  const inp = document.getElementById('importProfilesInput');
  if (inp) {
    inp.value = '';
    inp.click();
  }
}

function handleImportProfilesFile(ev) {
  const file = ev && ev.target && ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || '{}'));
      const incoming = parsed && parsed.customProfiles && typeof parsed.customProfiles === 'object'
        ? parsed.customProfiles
        : (parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null);
      if (!incoming) throw new Error('Formato no válido');
      let imported = 0;
      for (const [k, v] of Object.entries(incoming)) {
        const name = String(k || '').trim();
        if (!isSafeProfileKey(name) || Object.prototype.hasOwnProperty.call(ESSENTIAL_PRESETS, name) || !Array.isArray(v)) continue;
        const clean = v.map(x => String(x || '').trim()).filter(Boolean);
        if (clean.length > 0) {
          customProfiles[name] = clean;
          imported++;
        }
      }
      if (imported === 0) {
        showToast('El archivo no contiene perfiles válidos.', 'warn');
        return;
      }
      localStorage.setItem('qinstall_custom_profiles', JSON.stringify(customProfiles));
      persistPortableProfiles();
      renderCustomProfiles();
      showToast(`${imported} perfil(es) importado(s) y guardados en profiles.json.`, 'success');
    } catch {
      showToast('No se pudo leer el archivo JSON de perfiles.', 'warn');
    }
  };
  reader.readAsText(file);
}

function renderCustomProfiles() {
  const wrap = document.getElementById('customProfilesList');
  if (!wrap) return;
  const names = Object.keys(customProfiles || {}).filter(isSafeProfileKey);
  if (names.length === 0) {
    wrap.innerHTML = '<span class="custom-profiles-empty">Marca tus apps en el catálogo, pon un nombre y pulsa + Crear (luego puedes Exportar).</span>';
    return;
  }
  wrap.innerHTML = names.map(name => {
    const count = Array.isArray(customProfiles[name]) ? customProfiles[name].length : 0;
    const active = currentPresetName === name ? ' active' : '';
    const enc = encodeJsArg(name);
    return `<span class="custom-profile-pill${active}" onmouseenter="previewCustomProfileApps(decodeURIComponent('${enc}'))" onmouseleave="previewActiveProfile()">
      <button type="button" class="custom-profile-apply" onclick="applyNamedCustomProfile(decodeURIComponent('${enc}'))" title="Aplicar perfil (${count} apps)">${escapeHtml(name)} <small>(${count})</small></button>
      <button type="button" class="custom-profile-del" onclick="deleteNamedCustomProfile(decodeURIComponent('${enc}'))" title="Eliminar perfil">&times;</button>
    </span>`;
  }).join('');
}

function saveSelectionAsNamedProfile() {
  const inp = document.getElementById('newProfileNameInput');
  const rawName = inp ? inp.value.trim() : '';
  if (!rawName || !isSafeProfileKey(rawName) || Object.prototype.hasOwnProperty.call(ESSENTIAL_PRESETS, rawName)) {
    showToast('Escribe un nombre válido para el perfil (ej. "PC Cliente").', 'warn');
    if (inp) inp.focus();
    return;
  }
  const selectedNames = [];
  for (const app of state.apps) {
    if (state.selectedKeys.has(app.key)) selectedNames.push(app.name);
  }
  const listToSave = selectedNames.length > 0 ? selectedNames : [...currentEssentialApps];
  if (listToSave.length === 0) {
    showToast('Selecciona al menos 1 aplicación en el catálogo para guardarla.', 'warn');
    return;
  }
  customProfiles[rawName] = listToSave;
  currentPresetName = rawName;
  currentEssentialApps = [...listToSave];
  localStorage.setItem('qinstall_custom_profiles', JSON.stringify(customProfiles));
  localStorage.setItem('qinstall_active_preset', currentPresetName);
  localStorage.setItem('qinstall_essentials_list', JSON.stringify(currentEssentialApps));
  persistPortableProfiles();
  if (inp) inp.value = '';
  renderCustomProfiles();
  updatePresetBadge();
  previewActiveProfile();
  showToast(`Perfil "${rawName}" guardado (${listToSave.length} apps). Puedes exportarlo con Exportar.`, 'success');
}

function applyNamedCustomProfile(name) {
  const list = customProfiles && customProfiles[name];
  if (!Array.isArray(list) || list.length === 0) return;
  currentPresetName = name;
  currentEssentialApps = [...list];
  localStorage.setItem('qinstall_active_preset', currentPresetName);
  localStorage.setItem('qinstall_essentials_list', JSON.stringify(currentEssentialApps));
  persistPortableProfiles();
  updatePresetBadge();
  renderCustomProfiles();
  document.getElementById('filterEssentials').classList.remove('active');
  toggleEssentials();
  document.getElementById('essentialsMenu').classList.remove('show');
  showToast(`Perfil "${name}" aplicado (${state.selectedKeys.size} por instalar).`, 'info');
}

function deleteNamedCustomProfile(name) {
  if (!customProfiles || !customProfiles[name]) return;
  delete customProfiles[name];
  localStorage.setItem('qinstall_custom_profiles', JSON.stringify(customProfiles));
  if (currentPresetName === name) {
    currentPresetName = 'standard';
    currentEssentialApps = [...ESSENTIAL_PRESETS.standard];
    localStorage.setItem('qinstall_active_preset', currentPresetName);
    localStorage.setItem('qinstall_essentials_list', JSON.stringify(currentEssentialApps));
  }
  persistPortableProfiles();
  renderCustomProfiles();
  updatePresetBadge();
  previewActiveProfile();
  showToast(`Perfil "${name}" eliminado.`, 'info');
}

function toggleSelectedOnlyFilter() {
  if (state.selectedKeys.size === 0) {
    state.showSelectedOnly = false;
  } else {
    state.showSelectedOnly = !state.showSelectedOnly;
  }
  renderAllViews();
  updateCounter();
}

function renderEssentialsPicker() {
  const picker = document.getElementById('essentialsPicker');
  if (!picker) return;
}

function togglePickerApp(name, checked) {
  if (checked) {
    if (!currentEssentialApps.includes(name)) currentEssentialApps.push(name);
  } else {
    currentEssentialApps = currentEssentialApps.filter(n => n !== name);
  }
  currentPresetName = 'Personalizado';
  updatePresetBadge();
  previewActiveProfile();
  document.getElementById('essentialsCountLabel').textContent = `${currentEssentialApps.length} apps`;
}

function applyEssentialPreset(presetKey) {
  if (!ESSENTIAL_PRESETS[presetKey]) return;
  currentPresetName = presetKey;
  currentEssentialApps = [...ESSENTIAL_PRESETS[presetKey]];
  localStorage.setItem('qinstall_active_preset', presetKey);
  localStorage.setItem('qinstall_essentials_list', JSON.stringify(currentEssentialApps));
  persistPortableProfiles();
  updatePresetBadge();
  renderCustomProfiles();
  renderEssentialsPicker();
  document.getElementById('filterEssentials').classList.remove('active');
  toggleEssentials();
  document.getElementById('essentialsMenu').classList.remove('show');
  showToast(`Perfil "${getProfileDisplayName(presetKey)}" aplicado (${state.selectedKeys.size} por instalar).`, 'info');
}

function saveCustomEssentials() {
  localStorage.setItem('qinstall_active_preset', currentPresetName);
  localStorage.setItem('qinstall_essentials_list', JSON.stringify(currentEssentialApps));
  persistPortableProfiles();
  updatePresetBadge();
  document.getElementById('filterEssentials').classList.remove('active');
  toggleEssentials();
  document.getElementById('essentialsMenu').classList.remove('show');
  showToast(`Perfil "${getProfileDisplayName(currentPresetName)}" guardado (${currentEssentialApps.length} apps).`, 'success');
}

function resetEssentialsToDefault() {
  applyEssentialPreset('standard');
}

function updatePresetBadge() {
  const label = getProfileDisplayName(currentPresetName);
  const badge = document.getElementById('currentPresetBadge');
  if (badge) badge.textContent = label;
  const btnLbl = document.getElementById('essentialsBtnLabel');
  if (btnLbl) btnLbl.textContent = label;
  document.querySelectorAll('.btn-preset').forEach(b => {
    b.classList.toggle('active', b.dataset.preset === currentPresetName);
  });
}

function toggleAllFromHeader(chk) {
  if (state.isBusy) return;
  if (chk.checked) {
    const visible = getVisibleCatalogApps();
    for (const app of visible) state.selectedKeys.add(app.key);
    document.getElementById('filterEssentials').classList.remove('active');
    syncSelectionVisuals();
    updateCounter();
  } else {
    clearSelection();
  }
}

function clearSelection() {
  if (state.isBusy) return;
  state.selectedKeys.clear();
  state.selectedOnlineMap.clear();
  state.showSelectedOnly = false;
  document.getElementById('filterEssentials').classList.remove('active');
  renderAllViews();
  syncSelectionVisuals();
  updateCounter();
}

/* ==========================================================================
   HOST ACTIONS (INSTALL, OFFLINE DOWNLOAD, SEARCH, LOCAL, SETTINGS)
   ========================================================================== */
function getSelectionPayload() {
  const keys = [];
  const onlineApps = [];
  for (const k of state.selectedKeys) {
    if (state.selectedOnlineMap.has(k)) {
      onlineApps.push(state.selectedOnlineMap.get(k));
    } else {
      keys.push(k);
    }
  }
  return { keys, onlineApps };
}

function getSelectedAppsInfo() {
  const list = [];
  for (const k of state.selectedKeys) {
    if (state.selectedOnlineMap.has(k)) {
      list.push(state.selectedOnlineMap.get(k));
    } else {
      const found = state.apps.find(a => a.key === k);
      if (found) list.push(found);
    }
  }
  return list;
}

function startOrCancelInstall() {
  if (state.isBusy) {
    postToHost({ action: 'cancel' });
    setStatusText('Cancelando operación...', parseInt(document.getElementById('statusPct').textContent, 10) || 0);
    return;
  }

  const apps = getSelectedAppsInfo();
  if (apps.length === 0) {
    showToast('Selecciona al menos una aplicación para instalar.', 'warn');
    return;
  }

  const silent = document.getElementById('chkSilent').checked;
  const upgrade = document.getElementById('chkUpgrade').checked;
  let offlineCount = 0;
  let onlineCount = 0;
  const rows = apps.map(a => {
    const isOff = a.hasOffline && !a.requiresInternet;
    if (isOff) offlineCount++;
    else onlineCount++;
    const modeTag = isOff ? 'OFFLINE · PENDRIVE' : (a.source === 'powershell' ? 'TOOL' : 'ONLINE');
    return `<div class="dialog-row-ok">• ${escapeHtml(a.name)} <span style="opacity:0.65;">[${modeTag}]</span></div>`;
  }).join('');

  const modeSummary = offlineCount > 0 && onlineCount === 0
    ? `<span style="color:var(--cta-green); font-weight:600;">⚡ Instalación 100% offline desde tu pendrive (no requiere Internet).</span>`
    : (offlineCount > 0 && onlineCount > 0
      ? `<span style="color:var(--primary); font-weight:600;">⚡ ${offlineCount} offline desde tu pendrive · ${onlineCount} desde Internet.</span>`
      : `<span style="color:var(--text-muted);">Instalación desde Internet (si quieres llevarlas sin Internet, usa primero "Descargar offline").</span>`);

  openDialogModal(
    'Confirmar instalación',
    `<p style="font-size:13px; color:var(--text-secondary);">¿Estás seguro de que deseas <b>instalar ${apps.length} ${apps.length === 1 ? 'aplicación' : 'aplicaciones'}</b> en este equipo?<br>${modeSummary}<br><span style="font-size:11.5px; color:var(--text-muted);">Instalación silenciosa: <b>${silent ? 'Sí' : 'No'}</b> · Actualizar si ya existe: <b>${upgrade ? 'Sí' : 'No'}</b></span></p><div class="dialog-list">${rows}</div>`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executeConfirmedInstall()">Sí, instalar ahora (${apps.length})</button>`
  );
}

function executeConfirmedInstall() {
  closeDialogModal();
  const sel = getSelectionPayload();
  postToHost({
    action: 'installSelected',
    keys: sel.keys,
    onlineApps: sel.onlineApps,
    silent: document.getElementById('chkSilent').checked,
    upgrade: document.getElementById('chkUpgrade').checked
  });
}

function startOfflineDownload() {
  if (state.isBusy) return;

  const apps = getSelectedAppsInfo();
  if (apps.length === 0) {
    showToast('Marca las aplicaciones que deseas descargar para tu pendrive.', 'warn');
    return;
  }

  let eligibleCount = 0;
  const rows = apps.map(a => {
    const isTool = a.source === 'powershell';
    const isBlocked = !!a.offlineBlocked;
    if (!isTool && !isBlocked) eligibleCount++;
    const cls = (isTool || isBlocked) ? 'dialog-row-warn' : 'dialog-row-ok';
    const note = isBlocked
      ? ` (omitida: ${escapeHtml(a.offlineBlockReason || 'solo instalación online por espacio')})`
      : (isTool ? ' (se omitirá: herramienta interactiva)' : '');
    return `<div class="${cls}">• ${escapeHtml(a.name)}${note}</div>`;
  }).join('');

  const confirmBtn = eligibleCount > 0
    ? `<button class="btn-offline-dl" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executeConfirmedOfflineDownload()">Sí, descargar offline (${eligibleCount})</button>`
    : '';

  const intro = eligibleCount > 0
    ? `¿Estás seguro de que deseas <b>descargar los instaladores</b> de ${eligibleCount} ${eligibleCount === 1 ? 'aplicación' : 'aplicaciones'} en <b>local\\cache\\</b> para llevarlos offline en tu almacenamiento?<br><span style="font-size:11.5px; color:var(--text-muted);">No se instalarán en esta PC; solo se guardarán los archivos instaladores permitidos.</span>`
    : `Ninguna de las aplicaciones seleccionadas puede guardarse en modo offline en un pendrive por <b>restricción de espacio</b> o por ser interactiva. Puedes instalarlas normalmente con <b>Instalar seleccionadas</b> cuando tengas Internet.`;

  openDialogModal(
    'Confirmar descarga offline',
    `<p style="font-size:13px; color:var(--text-secondary);">${intro}</p><div class="dialog-list">${rows}</div>`,
    `<button class="btn-header" onclick="closeDialogModal()">${eligibleCount > 0 ? 'Cancelar' : 'Entendido'}</button>${confirmBtn}`
  );
}

function executeConfirmedOfflineDownload() {
  closeDialogModal();
  const sel = getSelectionPayload();
  postToHost({
    action: 'downloadOffline',
    keys: sel.keys,
    onlineApps: sel.onlineApps
  });
}

function quickSaveOnline(key) {
  const app = state.onlineResults.find(a => a.key === key);
  if (!app) return;
  state.onlineResults = state.onlineResults.filter(a => a.key !== key);
  state.selectedOnlineMap.delete(key);
  postToHost({ action: 'quickSaveOnline', app });
}

function requestAddLocalInstaller() {
  if (state.isBusy) {
    showToast('Espera a que termine la operación actual.', 'warn');
    return;
  }
  const modal = document.getElementById('addLocalBackdrop');
  if (!modal) return;

  // Reset campos y poblar categorias existentes + Instaladores Locales
  document.getElementById('addLocalFilePath').value = '';
  document.getElementById('addLocalFileMeta').textContent = 'Ningún archivo seleccionado';
  document.getElementById('addLocalName').value = '';
  document.getElementById('addLocalDesc').value = '';
  document.getElementById('addLocalSilentArgs').value = '';
  document.getElementById('addLocalPreset').value = '';
  document.getElementById('addLocalCopyChk').checked = true;
  document.getElementById('addLocalEssential').checked = false;

  const sel = document.getElementById('addLocalCategory');
  const cats = ['Instaladores Locales'];
  for (const app of state.apps) {
    const c = app.category || 'Otros';
    if (!cats.includes(c)) cats.push(c);
  }
  sel.innerHTML = cats.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
  sel.value = 'Instaladores Locales';

  modal.classList.add('show');
  refreshIcons();
}

function closeAddLocalModal() {
  const modal = document.getElementById('addLocalBackdrop');
  if (modal) modal.classList.remove('show');
}

function applySilentArgPreset(val) {
  if (val) document.getElementById('addLocalSilentArgs').value = val;
}

function handleLocalInstallerPicked(msg) {
  if (!msg || !msg.path) return;
  document.getElementById('addLocalFilePath').value = msg.path;
  document.getElementById('addLocalFileMeta').textContent = `${msg.fileName || ''} · ${formatBytes(msg.sizeBytes || 0)}`;
  const nameInp = document.getElementById('addLocalName');
  if (nameInp && !nameInp.value.trim() && msg.suggestedName) {
    nameInp.value = msg.suggestedName;
  }
  const argsInp = document.getElementById('addLocalSilentArgs');
  if (argsInp && !argsInp.value.trim() && msg.suggestedSilentArgs) {
    argsInp.value = msg.suggestedSilentArgs;
  }
}

function submitAddLocalInstaller() {
  const filePath = document.getElementById('addLocalFilePath').value.trim();
  const name = document.getElementById('addLocalName').value.trim();
  const category = document.getElementById('addLocalCategory').value;
  const description = document.getElementById('addLocalDesc').value.trim();
  const silentArgs = document.getElementById('addLocalSilentArgs').value.trim();
  const copyToLocal = document.getElementById('addLocalCopyChk').checked;
  const essential = document.getElementById('addLocalEssential').checked;

  if (!filePath) {
    showToast('Primero selecciona un archivo .exe o .msi con Examinar.', 'warn');
    return;
  }
  if (!name) {
    showToast('Escribe un nombre para mostrar.', 'warn');
    return;
  }

  postToHost({
    action: 'saveLocalInstaller',
    filePath,
    name,
    category,
    description,
    silentArgs,
    copyToLocal,
    essential
  });
}

function handleLocalInstallerSaved(msg) {
  if (msg && msg.success) {
    closeAddLocalModal();
    showToast(msg.message || 'Instalador local agregado correctamente.', 'success');
  } else {
    showToast((msg && msg.message) || 'No se pudo agregar el instalador local.', 'warn');
  }
}
function requestRefresh() { postToHost({ action: 'refresh' }); }
function requestInstallWinget() { postToHost({ action: 'installWinget' }); }
function requestRunAsAdmin() { postToHost({ action: 'runAsAdmin' }); }

const progressSim = {
  rafId: null,
  lastTs: 0,
  displayPct: 0,
  floorPct: 0,
  ceilingPct: 0
};

function renderFooterProgressFrame(pct) {
  const bar = document.getElementById('statusProgress');
  const runner = document.getElementById('nyanRunner');
  const pctEl = document.getElementById('statusPct');
  applyNyanBarPosition(bar, runner, pct);
  if (pctEl) pctEl.textContent = Math.round(pct) + '%';
}

function tickFooterProgress(now) {
  if (!progressSim.lastTs) progressSim.lastTs = now;
  const dt = Math.min(0.1, (now - progressSim.lastTs) / 1000);
  progressSim.lastTs = now;

  // 1. Si el progreso real del backend es mayor que el mostrado, deslizar suavemente hacia arriba
  if (progressSim.displayPct < progressSim.floorPct) {
    const diff = progressSim.floorPct - progressSim.displayPct;
    progressSim.displayPct += Math.max(diff * Math.min(1, dt * 8.5), dt * 22);
    if (progressSim.displayPct > progressSim.floorPct) {
      progressSim.displayPct = progressSim.floorPct;
    }
  } else if (state.isBusy && progressSim.displayPct < progressSim.ceilingPct) {
    // 2. Mientras descarga/instala en segundo plano, avanzar poco a poco (1% -> 2% -> ...) sin quedarse congelado
    const remaining = progressSim.ceilingPct - progressSim.displayPct;
    // Velocidad inicial ~1.5%/seg que desacelera asintóticamente al acercarse al techo del paso actual
    const speed = Math.max(0.22, Math.min(1.6, remaining * 0.055));
    progressSim.displayPct = Math.min(progressSim.ceilingPct, progressSim.displayPct + speed * dt);
  }

  renderFooterProgressFrame(progressSim.displayPct);

  const stillCatchingUp = Math.abs(progressSim.floorPct - progressSim.displayPct) > 0.15;
  if (state.isBusy || stillCatchingUp) {
    progressSim.rafId = requestAnimationFrame(tickFooterProgress);
  } else {
    renderFooterProgressFrame(progressSim.floorPct);
    progressSim.rafId = null;
    progressSim.lastTs = 0;
  }
}

function ensureFooterProgressLoop() {
  if (!progressSim.rafId) {
    progressSim.lastTs = 0;
    progressSim.rafId = requestAnimationFrame(tickFooterProgress);
  }
}

function setBusyState(busy, mode) {
  const wasBusy = state.isBusy;
  state.isBusy = busy;
  const btnInstall = document.getElementById('btnInstall');
  const lbl = document.getElementById('btnInstallLabel');
  const btnDl = document.getElementById('btnDownloadOffline');

  if (busy) {
    if (!wasBusy) {
      progressSim.displayPct = 0;
      progressSim.floorPct = 1;
      progressSim.ceilingPct = 90;
    }
    btnInstall.classList.add('cancel-mode');
    lbl.textContent = 'Cancelar';
    btnDl.style.display = 'none';
    ensureFooterProgressLoop();
  } else {
    btnInstall.classList.remove('cancel-mode');
    updateInstallButtonLabel();
    btnDl.style.display = 'inline-flex';
  }
}

function setStatusText(text, pct) {
  const span = document.getElementById('statusMessageText');
  if (span && text) span.textContent = text;
  if (typeof pct !== 'number') return;

  const safe = Math.max(0, Math.min(100, pct));

  if (!state.isBusy) {
    if (safe === 0) {
      progressSim.displayPct = 0;
      progressSim.floorPct = 0;
      progressSim.ceilingPct = 0;
      if (progressSim.rafId) {
        cancelAnimationFrame(progressSim.rafId);
        progressSim.rafId = null;
      }
      renderFooterProgressFrame(0);
      return;
    }
    progressSim.floorPct = safe;
    progressSim.ceilingPct = safe;
    ensureFooterProgressLoop();
    return;
  }

  // Calcular el tramo del paso actual si el texto incluye "(i/N)" (ej. "Instalando (1/3)" o "Descargando (0/21)")
  let stepCeiling = Math.min(94, Math.max(safe + 18, 90));
  const m = String(text || '').match(/\((\d+)\s*\/\s*(\d+)\)/);
  if (m) {
    const idx = parseInt(m[1], 10);
    const total = Math.max(1, parseInt(m[2], 10));
    const isCompletedCounter = idx === 0 || /^Descargando|^Iniciando descarga/i.test(String(text || ''));
    const sliceStart = isCompletedCounter ? (idx / total) * 100 : ((idx - 1) / total) * 100;
    const sliceEnd = isCompletedCounter ? (Math.min(total, idx + 1) / total) * 100 : (idx / total) * 100;
    stepCeiling = sliceStart + (sliceEnd - sliceStart) * 0.9;
  }

  // Arrancar al menos en 1% al iniciar una operación para dar feedback visual inmediato (y nunca retroceder)
  const effectiveFloor = Math.max(safe, progressSim.displayPct < 1 ? 1 : safe);
  progressSim.floorPct = Math.max(progressSim.floorPct, effectiveFloor);
  progressSim.ceilingPct = Math.max(progressSim.floorPct, progressSim.displayPct, Math.min(96, stepCeiling));
  ensureFooterProgressLoop();
}

function showSilentParamsHelpModal() {
  openDialogModal(
    '¿Qué son los parámetros silenciosos?',
    `<div style="font-size:13px; color:var(--text-secondary); display:flex; flex-direction:column; gap:10px; line-height:1.5;">
      <p>La <b>Instalación silenciosa</b> permite que los programas se instalen automáticamente en segundo plano sin abrir asistentes ni pedirte pulsar <i>«Siguiente → Acepto → Instalar → Finalizar»</i>.</p>
      <div class="dialog-list" style="font-size:11.5px;">
        <div class="dialog-row-ok">• <b>Apps de Winget:</b> qInstall aplica <code>--silent</code> automáticamente (no necesitas configurar nada).</div>
        <div class="dialog-row-ok">• <b>Instaladores descargados offline:</b> qInstall lee el parámetro oficial del manifiesto <code>.yaml</code> automáticamente.</div>
        <div class="dialog-row-warn">• <b>Tus propios archivos .exe / .msi (+ Local):</b> cada fabricante usa un comando distinto:</div>
        <div style="padding-left:12px; color:var(--text-secondary);">
          <code>/S</code> → NSIS (7-Zip, VLC, Notepad++, Dev-C++)<br>
          <code>/VERYSILENT /NORESTART</code> → Inno Setup<br>
          <code>/qn /norestart</code> → Paquetes <code>.msi</code> (qInstall lo pone solo)<br>
          <code>/quiet /norestart</code> → Instaladores Microsoft
        </div>
      </div>
      <p style="font-size:11.5px; color:var(--text-muted);">Si desmarcas <b>Instalación silenciosa</b> abajo, verás las ventanas normales del instalador (útil si quieres cambiar la carpeta de destino de un programa).</p>
    </div>`,
    `<button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="closeDialogModal()">Entendido</button>`
  );
}

/* ==========================================================================
   CONSOLE, CONTEXT MENU, MODALS & TOASTS
   ========================================================================== */
function toggleConsole() {
  document.getElementById('consoleDrawer').classList.toggle('open');
}

function appendLog(time, message, level) {
  const body = document.getElementById('consoleBody');
  const div = document.createElement('div');
  div.className = level === 'success' ? 'log-success' : (level === 'warn' ? 'log-warn' : 'log-info');
  div.textContent = `[${time}] ${message}`;
  body.appendChild(div);
  while (body.childElementCount > 400) {
    body.removeChild(body.firstChild);
  }
  body.scrollTop = body.scrollHeight;
}

function formatBytes(bytes) {
  const n = Number(bytes || 0);
  if (n <= 0) return '0 MB';
  if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}

function persistPortableProfiles() {
  postToHost({
    action: 'saveProfiles',
    activePreset: currentPresetName,
    customApps: currentEssentialApps,
    customProfiles: customProfiles,
    silent: document.getElementById('chkSilent').checked,
    upgrade: document.getElementById('chkUpgrade').checked,
    theme: state.themeMode,
    viewMode: state.viewMode,
    catLayout: state.catLayout
  });
}

function applyPortableProfiles(p) {
  if (!p) return;
  if (p.customProfiles && typeof p.customProfiles === 'object' && !Array.isArray(p.customProfiles)) {
    const clean = {};
    for (const [k, v] of Object.entries(p.customProfiles)) {
      if (isSafeProfileKey(k) && !Object.prototype.hasOwnProperty.call(ESSENTIAL_PRESETS, k) && Array.isArray(v)) {
        clean[k] = v;
      }
    }
    customProfiles = clean;
    localStorage.setItem('qinstall_custom_profiles', JSON.stringify(customProfiles));
  }
  if (p.activePreset) {
    currentPresetName = p.activePreset;
  }
  if (Array.isArray(p.customApps) && p.customApps.length > 0) {
    currentEssentialApps = [...p.customApps];
  }
  normalizeActiveProfile();
  updatePresetBadge();
  if (typeof p.silent === 'boolean') document.getElementById('chkSilent').checked = p.silent;
  if (typeof p.upgrade === 'boolean') document.getElementById('chkUpgrade').checked = p.upgrade;
  if (p.theme && (p.theme === 'dark' || p.theme === 'light' || p.theme === 'system')) {
    state.themeMode = p.theme;
    localStorage.setItem('qinstall_theme', p.theme);
    applyTheme(p.theme);
  }
  if (p.catLayout === 'sidebar' || p.catLayout === 'topbar') {
    applyCategoryLayout(p.catLayout);
  }
  if (p.viewMode) {
    switchView('table', false);
  }
}

function updateStorageSettingsView() {
  const drvEl = document.getElementById('storageDriveLabel');
  const cacheEl = document.getElementById('storageCacheLabel');
  const freeEl = document.getElementById('storageFreeLabel');
  const fillEl = document.getElementById('storageBarFill');
  const listEl = document.getElementById('cachedAppsManager');
  if (!drvEl || !listEl) return;

  const st = state.storage || {};
  const total = Number(st.driveTotalBytes || 0);
  const free = Number(st.driveFreeBytes || 0);
  const used = Math.max(0, total - free);
  const usedPct = total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0;

  drvEl.textContent = st.driveName
    ? `${st.driveTypeLabel || 'Unidad'}: ${st.driveName}`
    : 'Unidad local';
  cacheEl.textContent = `Instaladores descargados: ${formatBytes(st.cacheTotalBytes || 0)}`;
  freeEl.textContent = total > 0 ? `Libre: ${formatBytes(free)} de ${formatBytes(total)} (${usedPct}% usado)` : 'Espacio no disponible';
  if (fillEl) fillEl.style.width = usedPct + '%';

  const cachedApps = state.apps.filter(a => a.hasOffline && Number(a.cachedSizeBytes || 0) > 0);
  if (cachedApps.length === 0) {
    listEl.innerHTML = '<div style="font-size:11.5px; color:var(--text-muted); padding:6px;">No hay instaladores descargados en local\\cache\\.</div>';
    return;
  }

  cachedApps.sort((a, b) => (b.cachedSizeBytes || 0) - (a.cachedSizeBytes || 0));
  listEl.innerHTML = cachedApps.map(app => {
    const enc = encodeJsArg(app.key);
    const ver = app.cachedVersion ? `v${escapeHtml(app.cachedVersion)} · ` : '';
    const staleTag = app.outdated ? ` · OBSOLETO (nueva v${escapeHtml(app.latestVersion || '?')})` : '';
    const updBtn = app.outdated
      ? `<button class="cached-upd-btn" onclick="replaceSingleOutdatedCache(decodeURIComponent('${enc}'))" title="Descargar última versión al pendrive"><i data-lucide="refresh-cw" style="width:11px;height:11px;"></i> Actualizar</button>`
      : '';
    return `
      <div class="cached-item">
        <div class="cached-item-info">
          <span class="cached-item-name">${escapeHtml(app.name)}</span>
          <span class="cached-item-sub">${ver}${formatBytes(app.cachedSizeBytes)}${staleTag}</span>
        </div>
        <div style="display:flex; align-items:center; gap:6px;">
          ${updBtn}
          <button class="cached-del-btn" onclick="deleteSingleCachedApp(decodeURIComponent('${enc}'))">
            <i data-lucide="trash-2" style="width:11px;height:11px;"></i> Eliminar
          </button>
        </div>
      </div>`;
  }).join('');
  refreshIcons();
}

function deleteSingleCachedApp(key) {
  if (state.isBusy) return;
  postToHost({ action: 'deleteSingleCache', key });
}

function replaceSingleOutdatedCache(key) {
  if (state.isBusy) return;
  if (!state.env.hasInternet) {
    showToast('Se requiere Internet para actualizar el instalador guardado en el USB.', 'warn');
    return;
  }
  closePortableExportModal();
  postToHost({ action: 'replaceOutdated', keys: [key] });
}

function replaceAllOutdatedFromStorage() {
  if (state.isBusy) return;
  const staleKeys = state.apps.filter(a => a.outdated).map(a => a.key);
  if (staleKeys.length === 0) {
    showToast('Todos tus instaladores descargados en local\\cache\\ están al día.', 'info');
    return;
  }
  if (!state.env.hasInternet) {
    showToast('Se requiere Internet para actualizar los instaladores obsoletos.', 'warn');
    return;
  }
  closePortableExportModal();
  postToHost({ action: 'replaceOutdated', keys: staleKeys });
}

function requestDownloadWingetKit() {
  if (state.isBusy) return;
  if (!state.env.hasInternet) {
    showToast('Conéctate a Internet para descargar el kit offline de Winget en tu USB.', 'warn');
    return;
  }
  closePortableExportModal();
  postToHost({ action: 'downloadWingetKit' });
}

function requestCheckSelfUpdate() {
  if (state.isBusy) return;
  postToHost({ action: 'checkSelfUpdate' });
}

function openSelfUpdateModal() {
  if (state.isBusy) return;
  const su = state.env.selfUpdate;
  if (!su || !su.available) {
    requestCheckSelfUpdate();
    return;
  }
  document.getElementById('settingsBackdrop').classList.remove('show');
  const rawNotes = (su.notes || '').trim();
  const shortNotes = rawNotes
    ? `<div class="dialog-list" style="white-space:pre-wrap; font-size:11.5px; max-height:160px; overflow-y:auto;">${escapeHtml(rawNotes.slice(0, 900))}${rawNotes.length > 900 ? '…' : ''}</div>`
    : '';
  openDialogModal(
    `Nueva versión de qInstall (${escapeHtml(su.tagName || su.latestVersion)})`,
    `<p style="font-size:13px; color:var(--text-secondary);">Hay una nueva versión oficial publicada en GitHub Releases (<b>v${escapeHtml(su.currentVersion || '1.1.0')} → ${escapeHtml(su.tagName || su.latestVersion)}</b>).<br><span style="color:var(--cta-green); font-size:12px; font-weight:600;">🔒 Tus perfiles (profiles.json), apps personalizadas y carpeta local\\ de tu USB se conservan intactos.</span></p>${shortNotes}`,
    `<button class="btn-header" onclick="closeDialogModal()">Más tarde</button>
     <button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executePerformSelfUpdate()">Actualizar y reiniciar qInstall</button>`
  );
}

function executePerformSelfUpdate() {
  closeDialogModal();
  postToHost({ action: 'performSelfUpdate' });
}

function confirmUpgradeAll() {
  if (state.isBusy) return;
  if (!state.env.hasInternet) {
    showToast('Se requiere Internet para actualizar las aplicaciones instaladas.', 'warn');
    return;
  }
  if (!state.env.wingetAvailable) {
    showToast('Winget no está disponible en este equipo.', 'warn');
    return;
  }
  const updatable = state.apps.filter(a => a.installed && a.hasUpdate);
  const listHtml = updatable.length > 0
    ? `<div class="dialog-list">${updatable.map(a => `<div class="dialog-row-ok">• ${escapeHtml(a.name)} <span style="opacity:0.7;">(v${escapeHtml(a.installedVersion || '?')} → v${escapeHtml(a.availableVersion || '?')})</span></div>`).join('')}</div>`
    : `<p style="font-size:12px; color:var(--text-muted); margin-top:6px;">No hay actualizaciones pendientes detectadas en el catálogo de qInstall; se escanearán y actualizarán los demás programas compatibles del sistema.</p>`;
  const sysToggleHtml = updatable.length > 0
    ? `<label class="checkbox-label" style="margin-top:10px; display:inline-flex; font-size:12px;">
         <input type="checkbox" id="chkUpgradeIncludeSystem">
         <span>Incluir también otros programas instalados fuera del catálogo</span>
       </label>`
    : `<input type="checkbox" id="chkUpgradeIncludeSystem" checked style="display:none;">`;

  openDialogModal(
    updatable.length > 0 ? `Actualizar aplicaciones (${updatable.length} detectadas)` : 'Buscar actualizaciones en Windows',
    `<p style="font-size:13px; color:var(--text-secondary);">Se actualizarán las aplicaciones instaladas mediante Winget.<br><span style="color:var(--cta-green); font-size:12px; font-weight:600;">🔒 Tus datos, sesiones y configuraciones se conservan: solo se actualizan los archivos del programa.</span></p>${listHtml}${sysToggleHtml}`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executeConfirmedUpgradeAll()">Sí, actualizar ahora</button>`
  );
}

function executeConfirmedUpgradeAll() {
  const sysEl = document.getElementById('chkUpgradeIncludeSystem');
  const includeSystem = sysEl ? !!sysEl.checked : false;
  closeDialogModal();
  postToHost({
    action: 'upgradeAll',
    silent: document.getElementById('chkSilent').checked,
    includeSystem
  });
}

function confirmCreateRestorePoint() {
  if (state.isBusy) return;
  document.getElementById('settingsBackdrop').classList.remove('show');
  openDialogModal(
    'Crear punto de restauración',
    `<p style="font-size:13px; color:var(--text-secondary);">Se creará un <b>punto de restauración de Windows</b> antes de instalar drivers u optimizadores (funciona 100% sin Internet).</p>`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="closeDialogModal(); postToHost({ action: 'createRestorePoint' })">Crear ahora</button>`
  );
}

function confirmSingleAppAction(key, mode, isOnlineSearch) {
  if (state.isBusy) return;
  const app = isOnlineSearch
    ? state.onlineResults.find(a => a.key === key)
    : state.apps.find(a => a.key === key);
  if (!app) return;

  const enc = encodeJsArg(key);
  const isUpdate = mode === 'update';
  const isOff = !isOnlineSearch && app.hasOffline && !app.requiresInternet;
  const title = isUpdate ? 'Confirmar actualización' : 'Confirmar instalación';
  const verLine = isUpdate && app.availableVersion
    ? ` <span style="opacity:0.75;">(v${escapeHtml(app.installedVersion || '?')} → v${escapeHtml(app.availableVersion)})</span>`
    : '';
  const modeNote = isUpdate
    ? '<span style="color:var(--cta-green); font-weight:600;">🔒 Tus datos, sesiones y configuraciones se conservan intactos: Winget actualiza solo los archivos del programa.</span>'
    : (isOff
      ? '<span style="color:var(--cta-green); font-weight:600;">⚡ Se usará tu instalador offline guardado en el pendrive.</span>'
      : '<span style="color:var(--text-muted);">Se descargará y ejecutará desde Internet.</span>');

  openDialogModal(
    title,
    `<p style="font-size:13px; color:var(--text-secondary);">¿Deseas <b>${isUpdate ? 'actualizar' : 'instalar'} "${escapeHtml(app.name)}"</b>${verLine} en este equipo?<br>${modeNote}</p>`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executeSingleAppAction(decodeURIComponent('${enc}'), '${isUpdate ? 'update' : 'install'}', ${!!isOnlineSearch})">${isUpdate ? 'Sí, actualizar' : 'Sí, instalar'}</button>`
  );
}

function executeSingleAppAction(key, mode, isOnlineSearch) {
  closeDialogModal();
  const silent = document.getElementById('chkSilent').checked;
  if (mode === 'update' && !isOnlineSearch) {
    postToHost({ action: 'upgradeApp', key, silent });
    return;
  }
  const upgrade = document.getElementById('chkUpgrade').checked;
  if (isOnlineSearch) {
    const app = state.onlineResults.find(a => a.key === key);
    if (!app) return;
    postToHost({ action: 'installSelected', keys: [], onlineApps: [app], silent, upgrade });
  } else {
    postToHost({ action: 'installSelected', keys: [key], onlineApps: [], silent, upgrade });
  }
}

function confirmUninstallApp(key) {
  const app = state.apps.find(a => a.key === key);
  if (!app || state.isBusy) return;
  const enc = encodeJsArg(key);
  openDialogModal(
    'Confirmar desinstalación',
    `<p style="font-size:13px; color:var(--text-secondary);">¿Estás seguro de que deseas <b>desinstalar "${escapeHtml(app.name)}"</b> de este equipo?</p>`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install cancel-mode" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="closeDialogModal(); postToHost({ action: 'uninstallApp', key: decodeURIComponent('${enc}'), silent: document.getElementById('chkSilent').checked })">Sí, desinstalar</button>`
  );
}

function openContextMenu(e, key) {
  e.preventDefault();
  if (state.isBusy) return;
  const app = state.apps.find(a => a.key === key);
  if (!app) return;
  state.contextKey = key;

  const canUpgrade = !!app.installed && !!app.hasUpdate;
  const canUninstall = !!app.installed && (app.source || 'winget') !== 'powershell';
  const hasCache = !!app.hasOffline && Number(app.cachedSizeBytes || 0) > 0;

  const upBtn = document.getElementById('ctxUpgradeBtn');
  const unBtn = document.getElementById('ctxUninstallBtn');
  const dcBtn = document.getElementById('ctxDeleteCacheBtn');
  const sep = document.getElementById('ctxExtraSep');

  if (upBtn) {
    upBtn.style.display = canUpgrade ? 'flex' : 'none';
    if (canUpgrade) {
      document.getElementById('ctxUpgradeLabel').textContent = `Actualizar "${app.name}" a v${app.availableVersion || 'nueva'}`;
    }
  }

  unBtn.style.display = canUninstall ? 'flex' : 'none';
  if (canUninstall) {
    document.getElementById('ctxUninstallLabel').textContent = `Desinstalar "${app.name}"`;
  }

  dcBtn.style.display = hasCache ? 'flex' : 'none';
  if (hasCache) {
    document.getElementById('ctxDeleteCacheLabel').textContent = `Borrar descargado (${formatBytes(app.cachedSizeBytes)})`;
  }

  sep.style.display = (canUpgrade || canUninstall || hasCache) ? 'block' : 'none';
  document.getElementById('ctxRemoveLabel').textContent = `Quitar "${app.name}" del catálogo`;

  const menu = document.getElementById('appContextMenu');
  const menuHeight = 46 + (canUpgrade ? 36 : 0) + (canUninstall ? 36 : 0) + (hasCache ? 36 : 0);
  menu.style.left = Math.min(e.clientX, window.innerWidth - 260) + 'px';
  menu.style.top = Math.min(e.clientY, window.innerHeight - menuHeight - 12) + 'px';
  menu.classList.add('show');
}

document.getElementById('ctxUpgradeBtn').addEventListener('click', () => {
  const k = state.contextKey;
  document.getElementById('appContextMenu').classList.remove('show');
  if (k) confirmSingleAppAction(k, 'update', false);
});

document.getElementById('ctxUninstallBtn').addEventListener('click', () => {
  const k = state.contextKey;
  document.getElementById('appContextMenu').classList.remove('show');
  if (k) confirmUninstallApp(k);
});

document.getElementById('ctxDeleteCacheBtn').addEventListener('click', () => {
  const k = state.contextKey;
  document.getElementById('appContextMenu').classList.remove('show');
  if (k) deleteSingleCachedApp(k);
});

document.getElementById('ctxRemoveBtn').addEventListener('click', () => {
  const k = state.contextKey;
  document.getElementById('appContextMenu').classList.remove('show');
  if (!k) return;
  const app = state.apps.find(a => a.key === k);
  const appName = app ? app.name : 'esta aplicación';
  const enc = encodeJsArg(k);
  openDialogModal(
    'Quitar del catálogo',
    `<p style="font-size:13px; color:var(--text-secondary);">¿Seguro que deseas quitar <b>"${escapeHtml(appName)}"</b> de tu catálogo <b>apps.json</b>?</p>`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install cancel-mode" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executeRemoveCatalogApp(decodeURIComponent('${enc}'))">Sí, quitar</button>`
  );
});

function executeRemoveCatalogApp(key) {
  closeDialogModal();
  state.selectedKeys.delete(key);
  postToHost({ action: 'removeApp', key });
}

function toggleSettingsModal() {
  const modal = document.getElementById('settingsBackdrop');
  if (!modal.classList.contains('show')) {
    document.getElementById('setSilent').checked = document.getElementById('chkSilent').checked;
    document.getElementById('setUpgrade').checked = document.getElementById('chkUpgrade').checked;
    updateStorageSettingsView();
  }
  modal.classList.toggle('show');
}

function saveSettings() {
  const silent = document.getElementById('setSilent').checked;
  const upgrade = document.getElementById('setUpgrade').checked;
  document.getElementById('chkSilent').checked = silent;
  document.getElementById('chkUpgrade').checked = upgrade;
  localStorage.setItem('qinstall_prefs', JSON.stringify({ silent, upgrade }));
  persistPortableProfiles();
  toggleSettingsModal();
  showToast('Ajustes guardados en profiles.json.', 'success');
}

function confirmPurgeOfflineCache() {
  document.getElementById('settingsBackdrop').classList.remove('show');
  document.getElementById('exportBackdrop').classList.remove('show');
  openDialogModal(
    'Eliminar instaladores descargados',
    `<p style="font-size:13px; color:var(--text-secondary);">Se eliminarán todos los instaladores descargados con <b>Descargar offline</b> en <b>local\\cache\\</b>. Los instaladores que agregaste manualmente en <b>local\\</b> y <b>office\\</b> se conservarán.</p>`,
    `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
     <button class="btn-install cancel-mode" style="height:34px;padding:0 16px;font-size:12.5px;" onclick="closeDialogModal(); postToHost({ action: 'purgeCache', includeOfflineCache: true })">Eliminar descargados</button>`
  );
}

let usbBannerDismissedCount = -1;

function getOutdatedUsbApps() {
  return (state.apps || []).filter(a => a && a.outdated);
}

function updateUsbUpdatesBanner() {
  const banner = document.getElementById('usbUpdatesBanner');
  if (!banner) return;
  const outdated = getOutdatedUsbApps();
  if (!state.env.hasInternet || outdated.length === 0) {
    banner.style.display = 'none';
    if (outdated.length === 0) usbBannerDismissedCount = -1;
    return;
  }
  if (usbBannerDismissedCount === outdated.length) {
    banner.style.display = 'none';
    return;
  }

  const titleEl = document.getElementById('usbBannerTitle');
  const subEl = document.getElementById('usbBannerSub');
  const actLbl = document.getElementById('usbBannerActionLabel');
  const n = outdated.length;

  if (titleEl) {
    titleEl.textContent = n === 1
      ? '1 ejecutable en tu pendrive tiene una versión más reciente'
      : `${n} ejecutables en tu pendrive tienen una versión más reciente`;
  }
  if (subEl) {
    const preview = outdated.slice(0, 4).map(a => {
      const loc = a.cachedVersion ? `v${escapeHtml(a.cachedVersion)}` : 'anterior';
      const lat = a.latestVersion ? `v${escapeHtml(a.latestVersion)}` : 'nueva';
      return `<span class="usb-banner-chip"><b>${escapeHtml(a.name)}</b> <span>${loc} → ${lat}</span></span>`;
    }).join('');
    const more = n > 4 ? `<span class="usb-banner-chip more">+${n - 4} más</span>` : '';
    subEl.innerHTML = preview + more;
  }
  if (actLbl) {
    actLbl.textContent = n === 1 ? 'Actualizar en USB' : `Actualizar todos (${n})`;
  }
  banner.style.display = 'flex';
  refreshIcons();
}

function dismissUsbUpdatesBanner() {
  usbBannerDismissedCount = getOutdatedUsbApps().length;
  const banner = document.getElementById('usbUpdatesBanner');
  if (banner) banner.style.display = 'none';
}

function openOutdatedUsbModal() {
  const outdated = getOutdatedUsbApps();
  if (outdated.length === 0) {
    showToast('Todos los ejecutables de tu pendrive están al día.', 'success');
    return;
  }
  const items = outdated.map(a => ({
    key: a.key,
    name: a.name,
    localVersion: a.cachedVersion || '?',
    latestVersion: a.latestVersion || 'nueva'
  }));
  showOutdatedModal(items, false);
}

function updateAllOutdatedUsb() {
  if (state.isBusy) return;
  if (!state.env.hasInternet) {
    showToast('Se requiere Internet para actualizar los ejecutables del pendrive.', 'warn');
    return;
  }
  const keys = getOutdatedUsbApps().map(a => a.key);
  if (keys.length === 0) return;
  postToHost({ action: 'replaceOutdated', keys });
}

let pendingOutdatedModalKeys = [];

function executePurgeOutdatedModal() {
  const keys = [...pendingOutdatedModalKeys];
  pendingOutdatedModalKeys = [];
  closeDialogModal();
  if (keys.length > 0) postToHost({ action: 'purgeOutdated', keys });
}

function executeReplaceOutdatedModal() {
  const keys = [...pendingOutdatedModalKeys];
  pendingOutdatedModalKeys = [];
  closeDialogModal();
  if (keys.length > 0) postToHost({ action: 'replaceOutdated', keys });
}

function showOutdatedModal(items, isMandatoryBlock, silent, upgrade) {
  if (!items || items.length === 0) return;
  const rows = items.map(it =>
    `<div class="outdated-item-row">
      <span class="outdated-item-name">${escapeHtml(it.name)}</span>
      <span class="outdated-ver-flow">
        <span class="ver-pill old">v${escapeHtml(it.localVersion || '?')}</span>
        <span class="ver-arrow">→</span>
        <span class="ver-pill new">v${escapeHtml(it.latestVersion || 'nueva')}</span>
      </span>
    </div>`
  ).join('');

  pendingOutdatedModalKeys = items.map(it => it.key);
  const count = items.length;
  const title = isMandatoryBlock
    ? `Instaladores del pendrive desactualizados (${count})`
    : `Actualizaciones disponibles para tu pendrive (${count})`;
  const desc = isMandatoryBlock
    ? 'Para evitar errores de instalación, <b>reemplaza primero</b> estos ejecutables antiguos de tu pendrive antes de continuar:'
    : 'Se encontraron versiones más recientes para estos ejecutables guardados en tu pendrive. Puedes reemplazar todos automáticamente en 1 clic:';

  const purgeOnlyBtn = `<button class="btn-header" onclick="executePurgeOutdatedModal()">Solo purgar</button>`;

  const actionBtn = isMandatoryBlock
    ? `<button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="confirmMandatoryReplace(${!!silent}, ${!!upgrade})">Actualizar USB e instalar</button>`
    : `<button class="btn-offline-dl" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="executeReplaceOutdatedModal()">Actualizar todos (${count})</button>`;

  openDialogModal(
    title,
    `<p style="font-size:13px; color:var(--text-secondary); margin-bottom:10px;">${desc}</p><div class="dialog-list outdated-list">${rows}</div>`,
    `<button class="btn-header" onclick="closeDialogModal()">${isMandatoryBlock ? 'Cancelar' : 'Más tarde'}</button>${purgeOnlyBtn}${actionBtn}`
  );
}

function confirmMandatoryReplace(silent, upgrade) {
  closeDialogModal();
  const sel = getSelectionPayload();
  postToHost({
    action: 'installSelected',
    keys: sel.keys,
    onlineApps: sel.onlineApps,
    silent,
    upgrade,
    forceReplace: true
  });
}

function showOfflinePromptModal(needsInternet, offlineCount) {
  const rows = needsInternet.map(n => `<div class="dialog-row-err">• ${escapeHtml(n)} (requiere Internet)</div>`).join('');
  const footer = offlineCount > 0
    ? `<button class="btn-header" onclick="closeDialogModal()">Cancelar</button>
       <button class="btn-install" style="height:34px;padding:0 16px;font-size:12.5px;" onclick="confirmOfflineOnlyInstall()">Instalar solo las ${offlineCount} offline</button>`
    : `<button class="btn-header" onclick="closeDialogModal()">Entendido</button>`;

  openDialogModal(
    'Sin conexión a Internet',
    `<p style="font-size:13px; color:var(--text-secondary);">No se detectó conexión en este equipo. Estas apps requieren Internet y no se pueden instalar offline:</p><div class="dialog-list">${rows}</div>`,
    footer
  );
}

function confirmOfflineOnlyInstall() {
  closeDialogModal();
  const sel = getSelectionPayload();
  postToHost({
    action: 'installSelected',
    keys: sel.keys,
    onlineApps: sel.onlineApps,
    silent: document.getElementById('chkSilent').checked,
    upgrade: document.getElementById('chkUpgrade').checked,
    skipOnline: true
  });
}

function showSummaryModal(title, headline, items, hasFailures) {
  const rows = items.map(it => {
    const cls = it.status === 'ok' || it.status === 'already' ? 'dialog-row-ok' : (it.status === 'cancelled' ? 'dialog-row-warn' : 'dialog-row-err');
    const sym = it.status === 'ok' ? '[OK]' : (it.status === 'already' ? '[=]' : (it.status === 'cancelled' ? '[!]' : '[X]'));
    return `<div class="${cls}">${sym} ${escapeHtml(it.name)}: ${escapeHtml(it.message)}</div>`;
  }).join('');

  openDialogModal(
    title || 'Resumen',
    `<p style="font-size:13px; font-weight:600; color:var(--text-primary);">${escapeHtml(headline)}</p><div class="dialog-list">${rows}</div>`,
    `<button class="btn-install" style="height:34px;padding:0 18px;font-size:12.5px;" onclick="closeDialogModal()">Aceptar</button>`
  );
}

function openDialogModal(title, bodyHtml, footerHtml) {
  document.getElementById('dialogTitle').textContent = title;
  document.getElementById('dialogBody').innerHTML = bodyHtml;
  document.getElementById('dialogFooter').innerHTML = footerHtml;
  document.getElementById('dialogBackdrop').classList.add('show');
  refreshIcons();
}

function openPortableExportModal() {
  if (state.isBusy) {
    showToast('Espera a que termine la operación actual antes de abrir Almacenamiento.', 'warn');
    return;
  }
  const modal = document.getElementById('exportBackdrop');
  if (!modal) return;
  updateStorageSettingsView();
  modal.classList.add('show');
  postToHost({ action: 'listDrives' });
  refreshIcons();
}

function closePortableExportModal() {
  const modal = document.getElementById('exportBackdrop');
  if (modal) modal.classList.remove('show');
}

function renderExportDrivesList(drives) {
  const listEl = document.getElementById('exportDrivesList');
  const inp = document.getElementById('exportDestInput');
  if (!listEl) return;

  if (!drives || drives.length === 0) {
    listEl.innerHTML = '<div style="font-size:12px; color:var(--text-muted); padding:8px;">No se detectaron pendrives USB, memorias SD ni discos/SSD externos (las unidades con Windows o Linux están excluidas). Conecta tu unidad y pulsa <b>Re-escanear</b>.</div>';
    return;
  }

  let autoSelected = '';
  const firstUsb = drives.find(d => d.isUsb && !d.isCurrent && d.meetsMin !== false)
    || drives.find(d => !d.isCurrent && d.meetsMin !== false);
  if (firstUsb && (!inp.value || !inp.value.trim())) {
    autoSelected = firstUsb.suggestedPath;
    inp.value = autoSelected;
  } else if (inp && inp.value) {
    autoSelected = inp.value;
  }

  listEl.innerHTML = drives.map(d => {
    const encPath = encodeJsArg(d.suggestedPath);
    const meetsMin = d.meetsMin !== false;
    const meetsRec = d.meetsRecommended !== false;
    const isSel = meetsMin && autoSelected && autoSelected.toLowerCase() === String(d.suggestedPath || '').toLowerCase();
    const iconName = d.isUsb ? 'usb' : 'hard-drive';
    const iconCls = d.isUsb ? 'usb' : 'hdd';
    const badgeCls = !meetsMin ? 'blocked' : (!meetsRec ? 'tight' : (d.isUsb ? 'usb' : 'hdd'));
    const kindText = d.driveKind || (d.isUsb ? 'PENDRIVE USB' : 'DISCO / SSD EXT');
    const badgeText = !meetsMin
      ? '< 2 GB · NO APTO'
      : (!meetsRec ? 'AJUSTADO (< 4 GB)' : kindText);
    const currentNote = d.isCurrent ? ' · Unidad actual' : '';
    const clickAttr = meetsMin
      ? `onclick="selectExportDrive(this, decodeURIComponent('${encPath}'))"`
      : `onclick="showToast('Esta unidad tiene menos de 2 GB requeridos (4 GB recomendados). No se puede instalar qInstall aquí.', 'warn')"`;
    return `
      <div class="drive-card ${isSel ? 'selected' : ''} ${meetsMin ? '' : 'disabled'}" data-path="${escapeHtml(d.suggestedPath)}" ${clickAttr}>
        <div class="drive-card-left">
          <div class="drive-icon-box ${iconCls}"><i data-lucide="${iconName}" style="width:17px;height:17px;"></i></div>
          <div>
            <div class="drive-name">${escapeHtml(d.label)} (${escapeHtml(d.letter)})${currentNote}</div>
            <div class="drive-sub">Libre: ${formatBytes(d.freeBytes)} de ${formatBytes(d.totalBytes)} → ${escapeHtml(d.suggestedPath)}</div>
          </div>
        </div>
        <span class="drive-badge ${badgeCls}">${badgeText}</span>
      </div>`;
  }).join('');
  refreshIcons();
}

function selectExportDrive(el, suggestedPath) {
  document.querySelectorAll('.drive-card').forEach(c => c.classList.remove('selected'));
  if (el) el.classList.add('selected');
  const inp = document.getElementById('exportDestInput');
  if (inp) inp.value = suggestedPath;
}

function startPortableExport() {
  if (state.isBusy) return;
  const inp = document.getElementById('exportDestInput');
  const dest = inp ? inp.value.trim() : '';
  if (!dest) {
    showToast('Selecciona un pendrive, disco externo o carpeta destino.', 'warn');
    return;
  }
  const includeCache = document.getElementById('exportIncludeCache').checked;
  const includeOffice = document.getElementById('exportIncludeOffice').checked;
  closePortableExportModal();
  postToHost({
    action: 'exportPortable',
    destinationPath: dest,
    includeCache,
    includeOffice
  });
}

function handleExportDone(msg) {
  if (msg.success) {
    const encPath = encodeJsArg(msg.path || '');
    openDialogModal(
      'qInstall copiado a la unidad',
      `<p style="font-size:13px; color:var(--text-secondary);"><b>¡Listo para llevar!</b> Se copió la versión portable limpia en:<br><code style="font-family:'Cascadia Code', monospace; color:var(--primary);">${escapeHtml(msg.path)}</code></p><div class="dialog-list"><div class="dialog-row-ok">• Archivos copiados: ${msg.filesCopied || 0} (${formatBytes(msg.totalBytes || 0)})</div><div class="dialog-row-ok">• Incluye: Qinstall.exe, WebView2 DLLs, catálogo, perfiles, íconos offline y carpetas seleccionadas</div></div>`,
      `<button class="btn-header" onclick="closeDialogModal()">Cerrar</button>
       <button class="btn-install" style="height:36px;padding:0 18px;font-size:12.5px;" onclick="closeDialogModal(); postToHost({ action: 'openFolder', path: decodeURIComponent('${encPath}') })">Abrir carpeta</button>`
    );
    showToast('qInstall copiado correctamente a la unidad.', 'success');
  } else {
    openDialogModal(
      'No se pudo copiar a la unidad',
      `<p style="font-size:13px; color:var(--status-nonet-text);">${escapeHtml(msg.message || 'Error desconocido al copiar archivos.')}</p>`,
      `<button class="btn-header" onclick="closeDialogModal()">Entendido</button>`
    );
  }
}

function closeDialogModal() {
  document.getElementById('dialogBackdrop').classList.remove('show');
}

function showToast(message, level = 'info') {
  const cont = document.getElementById('toastContainer');
  const div = document.createElement('div');
  div.className = `toast ${level}`;
  div.textContent = message;
  cont.appendChild(div);
  setTimeout(() => {
    div.style.opacity = '0';
    div.style.transition = 'opacity 0.25s ease';
    setTimeout(() => div.remove(), 260);
  }, 3400);
}

/* ==========================================================================
   SEARCH INPUT & KEYBOARD SHORTCUTS
   ========================================================================== */
const searchInput = document.getElementById('searchInput');
const searchClearBtn = document.getElementById('searchClearBtn');
const searchKeyHint = document.getElementById('searchKeyHint');

function updateSearchClearState() {
  const hasText = searchInput && searchInput.value.length > 0;
  if (searchClearBtn) searchClearBtn.style.display = hasText ? 'inline-flex' : 'none';
  if (searchKeyHint) searchKeyHint.style.display = hasText ? 'none' : '';
}

function clearSearchInput() {
  if (!searchInput) return;
  searchInput.value = '';
  searchInput.dispatchEvent(new Event('input'));
  searchInput.focus();
}

searchInput.addEventListener('input', () => {
  clearTimeout(state.searchTimer);
  state.searchQuery = searchInput.value;
  updateSearchClearState();
  const q = state.searchQuery.trim();

  if (q.length < 2) {
    state.searchSeq++;
    state.onlineResults = [];
    state.isSearchingOnline = false;
    renderAllViews();
    return;
  }

  state.isSearchingOnline = state.env.hasInternet && state.env.wingetAvailable;
  renderAllViews();

  if (state.isSearchingOnline) {
    state.searchTimer = setTimeout(() => {
      const seq = ++state.searchSeq;
      postToHost({ action: 'searchWinget', query: q, seq });
    }, 380);
  }
});

searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    clearTimeout(state.searchTimer);
    const q = searchInput.value.trim();
    if (q.length >= 2 && state.env.hasInternet && state.env.wingetAvailable) {
      state.isSearchingOnline = true;
      renderAllViews();
      const seq = ++state.searchSeq;
      postToHost({ action: 'searchWinget', query: q, seq });
    }
  } else if (e.key === 'Escape') {
    searchInput.value = '';
    searchInput.dispatchEvent(new Event('input'));
    searchInput.blur();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  } else if (e.key === 'Escape') {
    document.getElementById('settingsBackdrop').classList.remove('show');
    document.getElementById('exportBackdrop').classList.remove('show');
    document.getElementById('addLocalBackdrop').classList.remove('show');
    document.getElementById('dialogBackdrop').classList.remove('show');
    document.getElementById('themeMenu').classList.remove('show');
    document.getElementById('essentialsMenu').classList.remove('show');
    document.getElementById('appContextMenu').classList.remove('show');
  }
});

document.addEventListener('click', (e) => {
  if (!document.getElementById('themeDropdownWrap').contains(e.target)) {
    document.getElementById('themeMenu').classList.remove('show');
  }
  if (!document.getElementById('essentialsWrap').contains(e.target)) {
    document.getElementById('essentialsMenu').classList.remove('show');
  }
  document.getElementById('appContextMenu').classList.remove('show');
});

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (state.themeMode === 'system') applyTheme('system');
});

/* ==========================================================================
   BOOT
   ========================================================================== */
(function boot() {
  try {
    const savedPrefs = JSON.parse(localStorage.getItem('qinstall_prefs') || 'null');
    if (savedPrefs) {
      document.getElementById('chkSilent').checked = savedPrefs.silent !== false;
      document.getElementById('chkUpgrade').checked = savedPrefs.upgrade !== false;
    }
  } catch {}

  applyTheme(state.themeMode);
  applyCategoryLayout(state.catLayout);
  updatePresetBadge();
  switchView(state.viewMode, false);
  const catBarEl = document.getElementById('galleryCatBar');
  if (catBarEl) {
    catBarEl.addEventListener('wheel', (e) => {
      if (state.catLayout === 'topbar' && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        catBarEl.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }
  refreshIcons();
  startSmoothLoader(true);
  postToHost({ action: 'init' });
})();
