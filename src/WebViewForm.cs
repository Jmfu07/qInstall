using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Qinstall
{
    public class WebViewForm : Form
    {
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateFile(
            string lpFileName,
            uint dwDesiredAccess,
            uint dwShareMode,
            IntPtr lpSecurityAttributes,
            uint dwCreationDisposition,
            uint dwFlagsAndAttributes,
            IntPtr hTemplateFile);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool DeviceIoControl(
            IntPtr hDevice,
            uint dwIoControlCode,
            byte[] lpInBuffer,
            int nInBufferSize,
            byte[] lpOutBuffer,
            int nOutBufferSize,
            out int lpBytesReturned,
            IntPtr lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CloseHandle(IntPtr hObject);

        private const uint FILE_SHARE_READ = 0x00000001;
        private const uint FILE_SHARE_WRITE = 0x00000002;
        private const uint OPEN_EXISTING = 3;
        private const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x002D1400;

        private const int DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1 = 19;
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;

        private readonly InstallerEngine _engine;
        private readonly JavaScriptSerializer _json;
        private WebView2 _webView;
        private AppCatalog _catalog;
        private readonly List<AppItem> _autoDiscoveredLocals = new List<AppItem>();
        private readonly HashSet<string> _installedKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, OfflineCacheUpdateInfo> _outdatedCaches = new Dictionary<string, OfflineCacheUpdateInfo>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, InstalledUpdateInfo> _availableUpdates = new Dictionary<string, InstalledUpdateInfo>(StringComparer.OrdinalIgnoreCase);
        private SelfUpdateInfo _selfUpdateInfo;
        private bool _hasInternet = true;
        private string _networkLabel = string.Empty;
        private System.Windows.Forms.Timer _netDebounceTimer;
        private System.Windows.Forms.Timer _bgSyncTimer;
        private System.Windows.Forms.Timer _fsDebounceTimer;
        private FileSystemWatcher _localWatcher;
        private bool _netEventsWired;
        private bool _isCheckingNet;
        private int _bgSyncTicks;
        private bool _wingetAvailable;
        private string _wingetVersion = string.Empty;
        private bool _isBusy;
        private bool _isRefreshing;
        private int _searchSeq;

        public WebViewForm()
        {
            _engine = new InstallerEngine();
            _engine.LogMessage += OnEngineLog;
            _engine.DownloadProgress += OnDownloadProgress;
            _json = new JavaScriptSerializer();
            _json.MaxJsonLength = 16 * 1024 * 1024;

            this.Text = "qInstall";
            this.Size = new Size(1280, 820);
            this.MinimumSize = new Size(860, 580);
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = Color.FromArgb(9, 11, 16);
            try { this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            _webView = new WebView2();
            _webView.Dock = DockStyle.Fill;
            _webView.DefaultBackgroundColor = Color.FromArgb(9, 11, 16);
            this.Controls.Add(_webView);

            this.Load += WebViewForm_Load;
            this.FormClosing += WebViewForm_FormClosing;

            _netDebounceTimer = new System.Windows.Forms.Timer();
            _netDebounceTimer.Interval = 1500;
            _netDebounceTimer.Tick += NetDebounceTimer_Tick;

            _bgSyncTimer = new System.Windows.Forms.Timer();
            _bgSyncTimer.Interval = 6000;
            _bgSyncTimer.Tick += BgSyncTimer_Tick;

            _fsDebounceTimer = new System.Windows.Forms.Timer();
            _fsDebounceTimer.Interval = 2200;
            _fsDebounceTimer.Tick += FsDebounceTimer_Tick;
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (_netEventsWired)
                {
                    NetworkChange.NetworkAvailabilityChanged -= OnSystemNetworkChanged;
                    NetworkChange.NetworkAddressChanged -= OnSystemNetworkChanged;
                    _netEventsWired = false;
                }
                if (_netDebounceTimer != null)
                {
                    _netDebounceTimer.Stop();
                    _netDebounceTimer.Dispose();
                    _netDebounceTimer = null;
                }
                if (_bgSyncTimer != null)
                {
                    _bgSyncTimer.Stop();
                    _bgSyncTimer.Dispose();
                    _bgSyncTimer = null;
                }
                if (_fsDebounceTimer != null)
                {
                    _fsDebounceTimer.Stop();
                    _fsDebounceTimer.Dispose();
                    _fsDebounceTimer = null;
                }
                if (_localWatcher != null)
                {
                    try
                    {
                        _localWatcher.EnableRaisingEvents = false;
                        _localWatcher.Dispose();
                    }
                    catch { }
                    _localWatcher = null;
                }
                if (_engine != null)
                {
                    _engine.LogMessage -= OnEngineLog;
                    _engine.DownloadProgress -= OnDownloadProgress;
                }
                if (_webView != null && !_webView.IsDisposed)
                {
                    _webView.Dispose();
                }
            }
            base.Dispose(disposing);
        }

        private void InitLocalFolderWatcher()
        {
            try
            {
                if (_localWatcher != null) return;
                string localDir = AppCatalog.GetLocalInstallersDirectory();
                Directory.CreateDirectory(localDir);
                _localWatcher = new FileSystemWatcher(localDir);
                _localWatcher.IncludeSubdirectories = true;
                _localWatcher.NotifyFilter = NotifyFilters.FileName | NotifyFilters.DirectoryName | NotifyFilters.LastWrite;
                _localWatcher.Created += OnLocalFolderChanged;
                _localWatcher.Deleted += OnLocalFolderChanged;
                _localWatcher.Renamed += OnLocalFolderChanged;
                _localWatcher.EnableRaisingEvents = true;
            }
            catch { }
        }

        private void OnLocalFolderChanged(object sender, FileSystemEventArgs e)
        {
            if (this.IsDisposed || !this.IsHandleCreated || _isBusy) return;
            try
            {
                this.BeginInvoke(new Action(delegate
                {
                    if (_fsDebounceTimer != null && !this.IsDisposed && !_isBusy)
                    {
                        _fsDebounceTimer.Stop();
                        _fsDebounceTimer.Start();
                    }
                }));
            }
            catch { }
        }

        private async void FsDebounceTimer_Tick(object sender, EventArgs e)
        {
            if (_fsDebounceTimer != null) _fsDebounceTimer.Stop();
            if (this.IsDisposed || _isBusy || _isRefreshing) return;
            await RunSilentBackgroundSyncAsync(false, true);
        }

        private void OnSystemNetworkChanged(object sender, EventArgs e)
        {
            if (this.IsDisposed || !this.IsHandleCreated) return;
            try
            {
                this.BeginInvoke(new Action(delegate
                {
                    if (_netDebounceTimer != null && !this.IsDisposed)
                    {
                        _netDebounceTimer.Stop();
                        _netDebounceTimer.Start();
                    }
                }));
            }
            catch { }
        }

        private async void NetDebounceTimer_Tick(object sender, EventArgs e)
        {
            if (_netDebounceTimer != null) _netDebounceTimer.Stop();
            if (this.IsDisposed) return;
            await CheckNetworkAndAutoSyncAsync();
        }

        private async void BgSyncTimer_Tick(object sender, EventArgs e)
        {
            if (this.IsDisposed || _isBusy) return;
            await CheckNetworkAndAutoSyncAsync();

            _bgSyncTicks++;
            if (_bgSyncTicks >= 10)
            {
                _bgSyncTicks = 0;
                if (!_isBusy && !_isRefreshing)
                {
                    await RunSilentBackgroundSyncAsync(false, false);
                }
            }
        }

        private async Task CheckNetworkAndAutoSyncAsync()
        {
            if (_isCheckingNet || this.IsDisposed) return;
            _isCheckingNet = true;
            try
            {
                bool wasOnline = _hasInternet;
                bool onlineNow = await InstallerEngine.CheckInternetAsync();
                string labelNow = onlineNow ? await Task.Run(delegate { return InstallerEngine.GetActiveNetworkSummary(); }) : string.Empty;
                if (this.IsDisposed) return;

                if (onlineNow != _hasInternet || !string.Equals(labelNow, _networkLabel, StringComparison.OrdinalIgnoreCase))
                {
                    _hasInternet = onlineNow;
                    _networkLabel = labelNow ?? string.Empty;
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "networkUpdate" },
                        { "hasInternet", _hasInternet },
                        { "networkLabel", _networkLabel }
                    });
                    PostLog(
                        _hasInternet
                            ? ("[*] Conexion detectada automaticamente: " + (string.IsNullOrEmpty(_networkLabel) ? "Internet OK" : _networkLabel))
                            : "[!] Se perdio la conexion a Internet — cambiando automaticamente a modo offline.",
                        _hasInternet ? "success" : "warn");

                    // Al recuperar Internet, refrescar silenciosamente Winget, apps instaladas, actualizaciones y caches obsoletas
                    if (!wasOnline && _hasInternet && !_isBusy && !_isRefreshing)
                    {
                        await RunSilentBackgroundSyncAsync(true, false);
                    }
                }
            }
            finally
            {
                _isCheckingNet = false;
            }
        }

        private async Task RunSilentBackgroundSyncAsync(bool checkOutdatedCaches, bool forcePostState)
        {
            if (_isBusy || _isRefreshing || this.IsDisposed) return;
            _isRefreshing = true;
            try
            {
                int prevInstalledCount = _installedKeys.Count;
                int prevUpdatesCount = _availableUpdates.Count;
                int prevCatalogCount = GetAllApps().Count;

                string ver = await Task.Run(delegate { return InstallerEngine.GetWingetVersion(); });
                bool wgNow = !string.IsNullOrEmpty(ver);
                bool wgChanged = (wgNow != _wingetAvailable);
                _wingetAvailable = wgNow;
                _wingetVersion = ver ?? string.Empty;

                ReloadCatalogInternal();
                List<AppItem> allApps = GetAllApps();

                HashSet<string> detected = await _engine.DetectInstalledAppKeysAsync(allApps);
                bool installedChanged = (detected.Count != prevInstalledCount);
                if (!installedChanged)
                {
                    foreach (string k in detected)
                    {
                        if (!_installedKeys.Contains(k)) { installedChanged = true; break; }
                    }
                }
                _installedKeys.Clear();
                foreach (string k in detected) _installedKeys.Add(k);

                bool updatesChanged = false;
                if (_hasInternet && _wingetAvailable)
                {
                    Dictionary<string, InstalledUpdateInfo> updMap = await _engine.DetectAvailableUpdatesAsync(allApps);
                    if (updMap.Count != prevUpdatesCount) updatesChanged = true;
                    else
                    {
                        foreach (KeyValuePair<string, InstalledUpdateInfo> kv in updMap)
                        {
                            InstalledUpdateInfo oldU;
                            if (!_availableUpdates.TryGetValue(kv.Key, out oldU) ||
                                !string.Equals(oldU.AvailableVersion, kv.Value.AvailableVersion, StringComparison.OrdinalIgnoreCase))
                            {
                                updatesChanged = true;
                                break;
                            }
                        }
                    }
                    _availableUpdates.Clear();
                    foreach (KeyValuePair<string, InstalledUpdateInfo> kv in updMap)
                    {
                        _availableUpdates[kv.Key] = kv.Value;
                    }
                }

                bool outdatedChanged = false;
                if (checkOutdatedCaches && _hasInternet && _wingetAvailable)
                {
                    Dictionary<string, OfflineCacheUpdateInfo> outdated = await _engine.CheckOutdatedOfflineCachesAsync(allApps);
                    if (outdated.Count != _outdatedCaches.Count) outdatedChanged = true;
                    _outdatedCaches.Clear();
                    foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in outdated)
                    {
                        _outdatedCaches[kv.Key] = kv.Value;
                    }
                }

                bool catalogChanged = (allApps.Count != prevCatalogCount);
                if (forcePostState || wgChanged || installedChanged || updatesChanged || outdatedChanged || catalogChanged)
                {
                    PostStateUpdate();
                    if (updatesChanged && _availableUpdates.Count > prevUpdatesCount)
                    {
                        PostLog(string.Format("[*] Actualizaciones detectadas en segundo plano: {0} app(s) con nueva version disponible.", _availableUpdates.Count), "info");
                    }
                    if (checkOutdatedCaches && _outdatedCaches.Count > 0)
                    {
                        PostOutdatedAlert(_outdatedCaches);
                    }
                }
            }
            catch
            {
            }
            finally
            {
                _isRefreshing = false;
            }
        }

        private void ApplyNativeTitlebarTheme(bool dark)
        {
            try
            {
                int val = dark ? 1 : 0;
                if (DwmSetWindowAttribute(this.Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref val, sizeof(int)) != 0)
                {
                    DwmSetWindowAttribute(this.Handle, DWMWA_USE_IMMERSIVE_DARK_MODE_BEFORE_20H1, ref val, sizeof(int));
                }
                this.BackColor = dark ? Color.FromArgb(9, 11, 16) : Color.FromArgb(216, 220, 230);
                if (_webView != null)
                {
                    _webView.DefaultBackgroundColor = this.BackColor;
                }
            }
            catch
            {
            }
        }

        private void WebViewForm_FormClosing(object sender, FormClosingEventArgs e)
        {
            if (_isBusy)
            {
                _engine.CancelCurrent();
            }
        }

        private async void WebViewForm_Load(object sender, EventArgs e)
        {
            ApplyNativeTitlebarTheme(true);
            if (!_netEventsWired)
            {
                NetworkChange.NetworkAvailabilityChanged += OnSystemNetworkChanged;
                NetworkChange.NetworkAddressChanged += OnSystemNetworkChanged;
                _netEventsWired = true;
            }
            try
            {
                string userDataDir = Path.Combine(Path.GetTempPath(), "QinstallWebView2");
                Directory.CreateDirectory(userDataDir);

                CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions(
                    "--disable-extensions --disable-background-networking --disable-sync --disable-default-apps --disable-component-update");
                CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, userDataDir, options);
                await _webView.EnsureCoreWebView2Async(env);

                CoreWebView2 core = _webView.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreDevToolsEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = false;

                string uiDir = Path.Combine(AppCatalog.GetAppBaseDirectory(), "ui");
                if (!Directory.Exists(uiDir))
                {
                    throw new DirectoryNotFoundException("No se encontro la carpeta ui\\ junto a Qinstall.exe.");
                }

                core.SetVirtualHostNameToFolderMapping(
                    "qinstall.local",
                    uiDir,
                    CoreWebView2HostResourceAccessKind.Allow);

                core.NavigationStarting += delegate(object ns, CoreWebView2NavigationStartingEventArgs ne)
                {
                    string uri = ne != null ? (ne.Uri ?? string.Empty) : string.Empty;
                    bool allowed = uri.StartsWith("https://qinstall.local/", StringComparison.OrdinalIgnoreCase) ||
                                   uri.StartsWith("blob:https://qinstall.local/", StringComparison.OrdinalIgnoreCase);
                    if (!allowed)
                    {
                        ne.Cancel = true;
                    }
                };
                core.NewWindowRequested += delegate(object nw, CoreWebView2NewWindowRequestedEventArgs nwe)
                {
                    if (nwe != null) nwe.Handled = true;
                };

                core.WebMessageReceived += Core_WebMessageReceived;
                core.Navigate("https://qinstall.local/index.html");
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    this,
                    "No se pudo inicializar WebView2 (" + ex.Message + "). Se abrira la interfaz clasica de respaldo.",
                    "qInstall",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning);

                MainForm fallback = new MainForm();
                fallback.FormClosed += delegate { this.Close(); };
                this.Hide();
                fallback.Show();
            }
        }

        private async void Core_WebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                string srcUri = e != null ? (e.Source ?? string.Empty) : string.Empty;
                if (!srcUri.StartsWith("https://qinstall.local/", StringComparison.OrdinalIgnoreCase))
                {
                    return;
                }
                string raw = e.WebMessageAsJson;
                Dictionary<string, object> msg = _json.Deserialize<Dictionary<string, object>>(raw);
                if (msg == null) return;
                string action = GetStr(msg, "action");

                switch (action)
                {
                    case "init":
                        await HandleInitAsync();
                        break;
                    case "refresh":
                        await HandleRefreshAsync();
                        break;
                    case "searchWinget":
                        HandleSearchWingetAsync(GetStr(msg, "query"), GetInt(msg, "seq"));
                        break;
                    case "quickSaveOnline":
                        HandleQuickSaveOnline(msg);
                        break;
                    case "removeApp":
                        HandleRemoveApp(GetStr(msg, "key"));
                        break;
                    case "addLocalInstaller":
                        HandleAddLocalInstaller();
                        break;
                    case "pickLocalInstallerFile":
                        HandlePickLocalInstallerFile();
                        break;
                    case "saveLocalInstaller":
                        HandleSaveLocalInstaller(msg);
                        break;
                    case "installSelected":
                        await HandleInstallSelectedAsync(msg);
                        break;
                    case "downloadOffline":
                        await HandleDownloadOfflineAsync(msg);
                        break;
                    case "replaceOutdated":
                        await HandleReplaceOutdatedAsync(msg);
                        break;
                    case "cancel":
                        _engine.CancelCurrent();
                        break;
                    case "installWinget":
                        await HandleInstallWingetAsync();
                        break;
                    case "downloadWingetKit":
                        await HandleDownloadWingetKitAsync();
                        break;
                    case "checkSelfUpdate":
                        await HandleCheckSelfUpdateAsync(true);
                        break;
                    case "performSelfUpdate":
                        await HandlePerformSelfUpdateAsync();
                        break;
                    case "runAsAdmin":
                        if (InstallerEngine.RelaunchAsAdministrator())
                        {
                            Application.Exit();
                        }
                        break;
                    case "openLocalFolder":
                        OpenLocalFolder();
                        break;
                    case "purgeCache":
                        HandlePurgeCache(GetBool(msg, "includeOfflineCache"));
                        break;
                    case "purgeOutdated":
                        HandlePurgeOutdated(msg);
                        break;
                    case "deleteSingleCache":
                        HandleDeleteSingleCache(GetStr(msg, "key"));
                        break;
                    case "uninstallApp":
                        await HandleUninstallAppAsync(msg);
                        break;
                    case "upgradeApp":
                        await HandleUpgradeSingleAppAsync(msg);
                        break;
                    case "upgradeAll":
                        await HandleUpgradeAllAsync(msg);
                        break;
                    case "createRestorePoint":
                        await HandleCreateRestorePointAsync();
                        break;
                    case "saveProfiles":
                        HandleSaveProfiles(msg);
                        break;
                    case "listDrives":
                        HandleListDrives();
                        break;
                    case "pickExportFolder":
                        HandlePickExportFolder();
                        break;
                    case "exportPortable":
                        await HandleExportPortableAsync(msg);
                        break;
                    case "openFolder":
                        OpenSpecificFolder(GetStr(msg, "path"));
                        break;
                    case "setWindowTheme":
                        ApplyNativeTitlebarTheme(GetBool(msg, "dark"));
                        break;
                }
            }
            catch (Exception ex)
            {
                PostLog("[X] Error interno UI: " + ex.Message, "warn");
            }
        }

        private async Task HandleInitAsync()
        {
            PostMessage(new Dictionary<string, object>
            {
                { "type", "loaderStep" },
                { "pct", 20 },
                { "dot", 0 },
                { "text", "Verificando red y Winget runtime..." }
            });

            Task<bool> netTask = InstallerEngine.CheckInternetAsync();
            Task<string> wingetTask = Task.Run(delegate { return InstallerEngine.GetWingetVersion(); });

            _hasInternet = await netTask;
            _networkLabel = _hasInternet ? await Task.Run(delegate { return InstallerEngine.GetActiveNetworkSummary(); }) : string.Empty;
            string ver = await wingetTask;
            _wingetAvailable = !string.IsNullOrEmpty(ver);
            _wingetVersion = ver ?? string.Empty;

            PostMessage(new Dictionary<string, object>
            {
                { "type", "loaderStep" },
                { "pct", 50 },
                { "dot", 1 },
                { "text", "Cargando catalogo apps.json y carpeta local\\..." }
            });

            ReloadCatalogInternal();

            PostMessage(new Dictionary<string, object>
            {
                { "type", "loaderStep" },
                { "pct", 78 },
                { "dot", 2 },
                { "text", "Escaneando aplicaciones instaladas en Windows..." }
            });

            List<AppItem> allApps = GetAllApps();
            HashSet<string> detected = await _engine.DetectInstalledAppKeysAsync(allApps);
            _installedKeys.Clear();
            foreach (string k in detected) _installedKeys.Add(k);

            PostMessage(new Dictionary<string, object>
            {
                { "type", "loaderStep" },
                { "pct", 94 },
                { "dot", 3 },
                { "text", "Verificando instaladores locales y actualizaciones..." }
            });

            _outdatedCaches.Clear();
            _availableUpdates.Clear();
            if (_hasInternet && _wingetAvailable)
            {
                // Ejecutar primero DetectAvailableUpdatesAsync para refrescar el indice SQLite de Winget una sola vez sin contencion
                Dictionary<string, InstalledUpdateInfo> availUpd = await _engine.DetectAvailableUpdatesAsync(allApps);
                foreach (KeyValuePair<string, InstalledUpdateInfo> kv in availUpd)
                {
                    _availableUpdates[kv.Key] = kv.Value;
                }
                Dictionary<string, OfflineCacheUpdateInfo> outdated = await _engine.CheckOutdatedOfflineCachesAsync(allApps);
                foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in outdated)
                {
                    _outdatedCaches[kv.Key] = kv.Value;
                }
            }

            PostStateUpdate();
            InitLocalFolderWatcher();
            if (_bgSyncTimer != null && !_bgSyncTimer.Enabled) _bgSyncTimer.Start();

            PostMessage(new Dictionary<string, object>
            {
                { "type", "loaderStep" },
                { "pct", 100 },
                { "dot", 3 },
                { "text", "¡Todo listo! Iniciando interfaz..." }
            });

            PostLog(string.Format(
                "Entorno listo: qInstall v{0}, Internet={1}, Winget={2}, {3} apps en catalogo, {4} detectadas instaladas.",
                InstallerEngine.CurrentAppVersion,
                _hasInternet ? "OK" : "OFFLINE",
                _wingetAvailable ? _wingetVersion : "No disponible",
                allApps.Count,
                _installedKeys.Count), "success");

            if (_outdatedCaches.Count > 0)
            {
                PostOutdatedAlert(_outdatedCaches);
            }

            if (_hasInternet)
            {
                CheckSelfUpdateInBackgroundAsync();
            }
        }

        private async Task HandleRefreshAsync()
        {
            if (_isBusy || _isRefreshing) return;
            _isRefreshing = true;
            try
            {
                PostLog("Re-escaneando red, carpeta local\\ y aplicaciones instaladas...", "info");

                Task<bool> netTask = InstallerEngine.CheckInternetAsync();
                Task<string> wingetTask = Task.Run(delegate { return InstallerEngine.GetWingetVersion(); });
                _hasInternet = await netTask;
                _networkLabel = _hasInternet ? await Task.Run(delegate { return InstallerEngine.GetActiveNetworkSummary(); }) : string.Empty;
                string ver = await wingetTask;
                _wingetAvailable = !string.IsNullOrEmpty(ver);
                _wingetVersion = ver ?? string.Empty;

                ReloadCatalogInternal();
                List<AppItem> allApps = GetAllApps();
                HashSet<string> detected = await _engine.DetectInstalledAppKeysAsync(allApps);
                _installedKeys.Clear();
                foreach (string k in detected) _installedKeys.Add(k);

                _outdatedCaches.Clear();
                _availableUpdates.Clear();
                if (_hasInternet && _wingetAvailable)
                {
                    Dictionary<string, InstalledUpdateInfo> availUpd = await _engine.DetectAvailableUpdatesAsync(allApps);
                    foreach (KeyValuePair<string, InstalledUpdateInfo> kv in availUpd)
                    {
                        _availableUpdates[kv.Key] = kv.Value;
                    }
                    Dictionary<string, OfflineCacheUpdateInfo> outdated = await _engine.CheckOutdatedOfflineCachesAsync(allApps);
                    foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in outdated)
                    {
                        _outdatedCaches[kv.Key] = kv.Value;
                    }
                }

                PostStateUpdate();
                PostToast(string.Format("Actualizado: {0} apps en catalogo, {1} instaladas.", allApps.Count, _installedKeys.Count), "success");

                if (_outdatedCaches.Count > 0)
                {
                    PostOutdatedAlert(_outdatedCaches);
                }
            }
            finally
            {
                _isRefreshing = false;
            }
        }

        private async void HandleSearchWingetAsync(string query, int seq)
        {
            int mySeq = ++_searchSeq;
            if (!_hasInternet || !_wingetAvailable || string.IsNullOrWhiteSpace(query) || query.Trim().Length < 2)
            {
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "onlineResults" },
                    { "seq", seq },
                    { "query", query ?? string.Empty },
                    { "items", new List<object>() }
                });
                return;
            }

            List<WingetSearchEntry> entries = await _engine.SearchWingetAsync(query.Trim(), 12);
            if (this.IsDisposed || mySeq != _searchSeq) return;

            HashSet<string> existingTargets = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            List<AppItem> all = GetAllApps();
            for (int i = 0; i < all.Count; i++)
            {
                if (!string.IsNullOrWhiteSpace(all[i].Target)) existingTargets.Add(all[i].Target.Trim());
            }

            List<object> resultDtos = new List<object>();
            for (int i = 0; i < entries.Count; i++)
            {
                WingetSearchEntry e = entries[i];
                if (existingTargets.Contains(e.Id)) continue;
                string id = "winget_" + e.Id.ToLowerInvariant().Replace(".", "_");
                string key = id + "|" + e.Id;
                resultDtos.Add(new Dictionary<string, object>
                {
                    { "key", key },
                    { "id", id },
                    { "name", e.Name },
                    { "category", "Resultados Online (Winget)" },
                    { "description", "Paquete Winget: " + e.Id + (string.IsNullOrEmpty(e.Version) ? string.Empty : " (v" + e.Version + ")") },
                    { "source", "winget" },
                    { "target", e.Id },
                    { "version", e.Version ?? string.Empty },
                    { "silentArgs", string.Empty },
                    { "essential", false },
                    { "installed", false },
                    { "hasOffline", false },
                    { "requiresInternet", true },
                    { "isOnlineSearch", true }
                });
            }

            PostMessage(new Dictionary<string, object>
            {
                { "type", "onlineResults" },
                { "seq", seq },
                { "query", query },
                { "items", resultDtos }
            });
        }

        private void HandleQuickSaveOnline(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            Dictionary<string, object> appDict = msg.ContainsKey("app") ? msg["app"] as Dictionary<string, object> : null;
            if (appDict == null) return;

            AppItem item = new AppItem();
            item.Id = GetStr(appDict, "id");
            item.Name = GetStr(appDict, "name");
            item.Category = "Utilidades";
            item.Description = GetStr(appDict, "description");
            item.Source = "winget";
            item.Target = GetStr(appDict, "target");
            item.SilentArgs = string.Empty;
            item.Essential = false;

            if (string.IsNullOrWhiteSpace(item.Name) || string.IsNullOrWhiteSpace(item.Target)) return;

            for (int i = 0; i < _catalog.Apps.Count; i++)
            {
                if (string.Equals(_catalog.Apps[i].Target, item.Target, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(_catalog.Apps[i].Id, item.Id, StringComparison.OrdinalIgnoreCase))
                {
                    PostToast("'" + item.Name + "' ya esta en tu catalogo.", "info");
                    return;
                }
            }

            _catalog.Apps.Add(item);
            AppCatalog.Save(_catalog);
            ReloadCatalogInternal();
            PostStateUpdate();
            PostToast("'" + item.Name + "' guardada en tu catalogo (Utilidades).", "success");
            PostLog("Guardada en apps.json desde busqueda online: " + item.Name + " (" + item.Target + ")", "success");
        }

        private void HandleRemoveApp(string key)
        {
            if (_isBusy || string.IsNullOrWhiteSpace(key)) return;
            AppItem target = null;
            for (int i = 0; i < _catalog.Apps.Count; i++)
            {
                if (string.Equals(GetAppKey(_catalog.Apps[i]), key, StringComparison.OrdinalIgnoreCase))
                {
                    target = _catalog.Apps[i];
                    break;
                }
            }
            if (target == null)
            {
                for (int i = 0; i < _autoDiscoveredLocals.Count; i++)
                {
                    if (string.Equals(GetAppKey(_autoDiscoveredLocals[i]), key, StringComparison.OrdinalIgnoreCase))
                    {
                        PostToast("Este archivo se detecta automaticamente en local\\. Abre Almacenamiento -> Abrir local\\ para borrarlo.", "info");
                        return;
                    }
                }
                return;
            }

            _catalog.Apps.Remove(target);
            _outdatedCaches.Remove(key);
            AppCatalog.Save(_catalog);
            ReloadCatalogInternal();
            PostStateUpdate();
            PostToast("'" + target.Name + "' quitada del catalogo.", "info");
        }

        private void HandlePickLocalInstallerFile()
        {
            try
            {
                using (OpenFileDialog ofd = new OpenFileDialog())
                {
                    ofd.Title = "Seleccionar instalador (.exe o .msi)";
                    ofd.Filter = "Instaladores Windows (*.exe;*.msi)|*.exe;*.msi|Todos los archivos (*.*)|*.*";
                    if (ofd.ShowDialog(this) == DialogResult.OK && File.Exists(ofd.FileName))
                    {
                        FileInfo fi = new FileInfo(ofd.FileName);
                        string rawName = Path.GetFileNameWithoutExtension(ofd.FileName);
                        string cleanName = rawName.Replace('_', ' ').Replace('-', ' ').Trim();
                        string ext = Path.GetExtension(ofd.FileName).ToLowerInvariant();
                        string suggestedArgs = ext == ".msi" ? "/qn /norestart" : string.Empty;

                        PostMessage(new Dictionary<string, object>
                        {
                            { "type", "localInstallerPicked" },
                            { "path", ofd.FileName },
                            { "fileName", fi.Name },
                            { "suggestedName", cleanName },
                            { "sizeBytes", fi.Length },
                            { "suggestedSilentArgs", suggestedArgs }
                        });
                    }
                }
            }
            catch (Exception ex)
            {
                PostToast("No se pudo abrir el selector de archivos: " + ex.Message, "warn");
            }
        }

        private void HandleSaveLocalInstaller(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            string filePath = GetStr(msg, "filePath").Trim();
            string name = GetStr(msg, "name").Trim();
            string category = GetStr(msg, "category").Trim();
            string desc = GetStr(msg, "description").Trim();
            string silentArgs = GetStr(msg, "silentArgs").Trim();
            bool copyToLocal = GetBool(msg, "copyToLocal", true);
            bool essential = GetBool(msg, "essential", false);

            if (string.IsNullOrWhiteSpace(filePath) || !File.Exists(filePath))
            {
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "localInstallerSaved" },
                    { "success", false },
                    { "message", "Selecciona un archivo instalador (.exe o .msi) valido." }
                });
                return;
            }

            if (string.IsNullOrWhiteSpace(name))
            {
                name = Path.GetFileNameWithoutExtension(filePath).Replace('_', ' ').Replace('-', ' ').Trim();
            }
            if (string.IsNullOrWhiteSpace(category))
            {
                category = "Instaladores Locales";
            }

            try
            {
                FileInfo srcFi = new FileInfo(filePath);
                string finalTarget = filePath;

                if (copyToLocal)
                {
                    string localDir = AppCatalog.GetLocalInstallersDirectory();
                    Directory.CreateDirectory(localDir);

                    // Validar espacio libre suficiente en la unidad antes de copiar instalador grande
                    string localRoot = Path.GetPathRoot(localDir);
                    if (!string.IsNullOrEmpty(localRoot))
                    {
                        DriveInfo di = new DriveInfo(localRoot);
                        long safetyMargin = 256L * 1024L * 1024L;
                        if (di.IsReady && di.AvailableFreeSpace < (srcFi.Length + safetyMargin))
                        {
                            double needMb = (srcFi.Length + safetyMargin) / (1024.0 * 1024.0);
                            double freeMb = di.AvailableFreeSpace / (1024.0 * 1024.0);
                            PostMessage(new Dictionary<string, object>
                            {
                                { "type", "localInstallerSaved" },
                                { "success", false },
                                { "message", string.Format("Espacio insuficiente en el almacenamiento ({0:0.0} MB libres; se requieren {1:0.0} MB incluyendo margen).", freeMb, needMb) }
                            });
                            return;
                        }
                    }

                    string destPath = Path.Combine(localDir, srcFi.Name);
                    if (!string.Equals(Path.GetFullPath(filePath), Path.GetFullPath(destPath), StringComparison.OrdinalIgnoreCase))
                    {
                        File.Copy(filePath, destPath, true);
                    }
                    finalTarget = Path.Combine("local", srcFi.Name);
                }

                AppItem item = new AppItem();
                string baseId = "local_" + DateTime.Now.ToString("yyyyMMddHHmmss");
                string uniqueId = baseId;
                int suffix = 1;
                while (HasCatalogId(uniqueId))
                {
                    suffix++;
                    uniqueId = baseId + "_" + suffix;
                }
                item.Id = uniqueId;
                item.Name = name;
                item.Category = category;
                item.Description = string.IsNullOrWhiteSpace(desc) ? ("Instalador local offline (" + srcFi.Name + ")") : desc;
                item.Source = "local";
                item.Target = finalTarget;
                item.SilentArgs = silentArgs;
                item.Essential = essential;

                _catalog.Apps.Add(item);
                AppCatalog.Save(_catalog);
                ReloadCatalogInternal();
                PostStateUpdate();
                PostLog("Instalador local agregado a apps.json: " + item.Name + " (" + item.Target + ")", "success");
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "localInstallerSaved" },
                    { "success", true },
                    { "message", "Instalador local agregado: " + item.Name }
                });
            }
            catch (Exception ex)
            {
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "localInstallerSaved" },
                    { "success", false },
                    { "message", "No se pudo agregar el instalador: " + ex.Message }
                });
            }
        }

        private void HandleAddLocalInstaller()
        {
            if (_isBusy) return;
            List<string> cats = new List<string>();
            List<AppItem> all = GetAllApps();
            for (int i = 0; i < all.Count; i++)
            {
                string c = all[i].Category;
                if (!string.IsNullOrWhiteSpace(c) && !cats.Contains(c)) cats.Add(c);
            }

            using (AddAppDialog dlg = new AddAppDialog(_engine, cats))
            {
                if (dlg.ShowDialog(this) == DialogResult.OK && dlg.CreatedApp != null)
                {
                    _catalog.Apps.Add(dlg.CreatedApp);
                    AppCatalog.Save(_catalog);
                    ReloadCatalogInternal();
                    PostStateUpdate();
                    PostToast("Instalador local agregado: " + dlg.CreatedApp.Name, "success");
                    PostLog("Instalador local agregado a apps.json: " + dlg.CreatedApp.Name + " (" + dlg.CreatedApp.Target + ")", "success");
                }
            }
        }

        private async Task HandleInstallSelectedAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;

            List<AppItem> selected = ResolveRequestedApps(msg);
            if (selected.Count == 0)
            {
                PostToast("Selecciona al menos una aplicacion para instalar.", "warn");
                return;
            }

            bool silent = GetBool(msg, "silent", true);
            bool upgrade = GetBool(msg, "upgrade", true);
            bool skipOnline = GetBool(msg, "skipOnline", false);
            bool forceReplace = GetBool(msg, "forceReplace", false);

            PostProgress(false, "idle", 0, "Verificando conexion a Internet...");
            bool onlineNow = await InstallerEngine.CheckInternetAsync();
            _hasInternet = onlineNow;

            if (!onlineNow)
            {
                List<AppItem> needsNet = new List<AppItem>();
                List<AppItem> offlineReady = new List<AppItem>();
                for (int i = 0; i < selected.Count; i++)
                {
                    if (InstallerEngine.AppRequiresInternet(selected[i])) needsNet.Add(selected[i]);
                    else offlineReady.Add(selected[i]);
                }

                if (needsNet.Count > 0 && !skipOnline)
                {
                    PostStateUpdate();
                    List<string> needNames = new List<string>();
                    for (int i = 0; i < needsNet.Count; i++) needNames.Add(needsNet[i].Name);
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "offlinePrompt" },
                        { "needsInternet", needNames },
                        { "offlineCount", offlineReady.Count }
                    });
                    PostProgress(false, "idle", 0, "Sin conexion a Internet.");
                    return;
                }

                if (skipOnline)
                {
                    selected = offlineReady;
                    if (selected.Count == 0)
                    {
                        PostToast("No hay aplicaciones offline seleccionadas.", "warn");
                        return;
                    }
                }
            }
            else if (_wingetAvailable)
            {
                PostProgress(false, "idle", 0, "Verificando versiones de instaladores locales...");
                Dictionary<string, OfflineCacheUpdateInfo> stale = await _engine.CheckOutdatedOfflineCachesAsync(selected);
                if (stale.Count > 0 && !forceReplace)
                {
                    List<object> staleList = new List<object>();
                    foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in stale)
                    {
                        _outdatedCaches[kv.Key] = kv.Value;
                        staleList.Add(new Dictionary<string, object>
                        {
                            { "key", kv.Key },
                            { "name", kv.Value.App.Name },
                            { "localVersion", kv.Value.LocalVersion },
                            { "latestVersion", kv.Value.LatestVersion }
                        });
                    }
                    PostStateUpdate();
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "mandatoryReplacePrompt" },
                        { "items", staleList },
                        { "silent", silent },
                        { "upgrade", upgrade }
                    });
                    PostProgress(false, "idle", 0, "Instalacion bloqueada: debes reemplazar instaladores locales desactualizados.");
                    return;
                }

                if (stale.Count > 0 && forceReplace)
                {
                    _isBusy = true;
                    _engine.ResetCancellation();
                    List<AppItem> toReplace = new List<AppItem>();
                    foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in stale) toReplace.Add(kv.Value.App);

                    for (int r = 0; r < toReplace.Count; r++)
                    {
                        AppItem sApp = toReplace[r];
                        int pct = (int)Math.Round(((double)r / toReplace.Count) * 100.0);
                        PostProgress(true, "download", pct, string.Format("Reemplazando instalador ({0}/{1}): {2}...", r + 1, toReplace.Count, sApp.Name));
                        InstallResult dlRes = await _engine.DownloadForOfflineAsync(sApp);
                        string rKey = GetAppKey(sApp);
                        if (dlRes.Status == InstallStatus.Success)
                        {
                            _outdatedCaches.Remove(rKey);
                            PostAppUpdated(sApp, _installedKeys.Contains(rKey), true, false, false);
                        }
                        else
                        {
                            selected.Remove(sApp);
                        }
                        if (dlRes.Status == InstallStatus.Cancelled)
                        {
                            _isBusy = false;
                            PostProgress(false, "idle", 0, "Reemplazo cancelado.");
                            return;
                        }
                    }
                    _isBusy = false;
                    if (selected.Count == 0)
                    {
                        PostToast("No se pudieron reemplazar los instaladores desactualizados.", "warn");
                        PostProgress(false, "idle", 0, "Instalacion detenida.");
                        return;
                    }
                }
            }

            // Verificar si necesita Winget y no esta disponible
            bool needsWinget = false;
            for (int i = 0; i < selected.Count; i++)
            {
                if (string.Equals(selected[i].Source, "winget", StringComparison.OrdinalIgnoreCase) && !InstallerEngine.HasOfflineCache(selected[i]))
                {
                    needsWinget = true;
                    break;
                }
            }
            if (needsWinget && !_wingetAvailable)
            {
                PostToast("Winget no esta instalado en este equipo. Usa el boton 'Instalar Winget' arriba.", "warn");
                return;
            }

            _isBusy = true;
            _engine.ResetCancellation();
            List<InstallResult> results = new List<InstallResult>();
            try
            {
                for (int i = 0; i < selected.Count; i++)
                {
                    AppItem app = selected[i];
                    string key = GetAppKey(app);
                    int basePct = (int)Math.Round(((double)i / selected.Count) * 100.0);
                    bool alreadyInstalled = _installedKeys.Contains(key);
                    bool shouldUpgradeOnline = upgrade && alreadyInstalled && _hasInternet && _wingetAvailable &&
                                               string.Equals(app.Source ?? "winget", "winget", StringComparison.OrdinalIgnoreCase);

                    PostProgress(
                        true,
                        "install",
                        basePct,
                        string.Format(shouldUpgradeOnline ? "Actualizando ({0}/{1}): {2}..." : "Instalando ({0}/{1}): {2}...", i + 1, selected.Count, app.Name));

                    InstallResult res = shouldUpgradeOnline
                        ? await _engine.UpgradeSingleAppAsync(app, silent)
                        : await _engine.InstallAppAsync(app, silent, upgrade);
                    results.Add(res);

                    if (res.Status == InstallStatus.Success || res.Status == InstallStatus.AlreadyInstalled)
                    {
                        bool isTool = string.Equals(app.Source, "powershell", StringComparison.OrdinalIgnoreCase);
                        if (!isTool) _installedKeys.Add(key);
                        if (shouldUpgradeOnline || res.Status == InstallStatus.Success)
                        {
                            _availableUpdates.Remove(key);
                        }
                        PostAppUpdated(app, !isTool, InstallerEngine.HasOfflineCache(app), _outdatedCaches.ContainsKey(key), true);
                    }

                    if (res.Status == InstallStatus.Cancelled) break;

                    int donePct = (int)Math.Round(((double)(i + 1) / selected.Count) * 100.0);
                    PostProgress(true, "install", donePct, string.Format("Completado ({0}/{1}): {2}", i + 1, selected.Count, app.Name));
                }
            }
            finally
            {
                _isBusy = false;
            }
            PostSummary(results, false);
        }

        private async Task HandleDownloadOfflineAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            List<AppItem> selected = ResolveRequestedApps(msg);
            if (selected.Count == 0)
            {
                PostToast("Marca las aplicaciones que deseas descargar para tu pendrive.", "warn");
                return;
            }

            PostProgress(false, "idle", 0, "Verificando conexion a Internet...");
            bool onlineNow = await InstallerEngine.CheckInternetAsync();
            _hasInternet = onlineNow;
            if (!onlineNow)
            {
                PostStateUpdate();
                PostToast("Necesitas conexion a Internet para descargar instaladores offline.", "warn");
                PostProgress(false, "idle", 0, "Sin conexion a Internet.");
                return;
            }

            List<AppItem> downloadable = new List<AppItem>();
            List<string> skipped = new List<string>();
            for (int i = 0; i < selected.Count; i++)
            {
                string blockReason = InstallerEngine.GetOfflineBlockReason(selected[i]);
                if (!string.IsNullOrEmpty(blockReason))
                {
                    skipped.Add(selected[i].Name + " (" + blockReason + ")");
                }
                else if (InstallerEngine.CanDownloadOffline(selected[i]))
                {
                    downloadable.Add(selected[i]);
                }
                else
                {
                    skipped.Add(selected[i].Name);
                }
            }

            if (downloadable.Count == 0)
            {
                PostToast("Ninguna de las apps seleccionadas puede guardarse offline en pendrive (por tamaño o modo interactivo).", "warn");
                if (skipped.Count > 0) PostLog("Omitidas de descarga offline: " + string.Join("; ", skipped.ToArray()), "warn");
                return;
            }

            // Verificar margen minimo libre en la unidad actual antes de descargar instaladores
            try
            {
                string curRoot = Path.GetPathRoot(AppCatalog.GetAppBaseDirectory());
                if (!string.IsNullOrEmpty(curRoot))
                {
                    DriveInfo curDrive = new DriveInfo(curRoot);
                    if (curDrive.IsReady && curDrive.AvailableFreeSpace < InstallerEngine.MinFreeSpaceForOfflineDownloadBytes)
                    {
                        PostToast("Espacio insuficiente en la unidad (< 512 MB libres). Libera espacio antes de descargar instaladores offline.", "warn");
                        return;
                    }
                }
            }
            catch { }

            if (skipped.Count > 0)
            {
                PostLog("Omitidas de descarga offline (restriccion de espacio / solo online): " + string.Join("; ", skipped.ToArray()), "warn");
            }

            await RunOfflineDownloadBatchAsync(downloadable);
        }

        private async Task HandleReplaceOutdatedAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            List<AppItem> list = new List<AppItem>();
            List<string> keys = GetStringList(msg, "keys");
            if (keys.Count > 0)
            {
                for (int i = 0; i < keys.Count; i++)
                {
                    OfflineCacheUpdateInfo info;
                    if (_outdatedCaches.TryGetValue(keys[i], out info)) list.Add(info.App);
                }
            }
            else
            {
                foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in _outdatedCaches) list.Add(kv.Value.App);
            }

            if (list.Count == 0) return;
            await RunOfflineDownloadBatchAsync(list);
        }

        private async Task RunOfflineDownloadBatchAsync(List<AppItem> downloadable)
        {
            _isBusy = true;
            _engine.ResetCancellation();
            List<InstallResult> results = new List<InstallResult>();
            Dictionary<string, int> activePcts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            Dictionary<string, string> activeNames = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            object resLock = new object();
            int completed = 0;
            int lastReportedPct = 1;
            int total = downloadable.Count;

            Action emitBatchProgress = delegate
            {
                int overallPct;
                string statusText;
                lock (resLock)
                {
                    double partialSum = 0;
                    foreach (KeyValuePair<string, int> kv in activePcts)
                    {
                        partialSum += Math.Max(0, Math.Min(100, kv.Value)) / 100.0;
                    }
                    double ratio = total > 0 ? (completed + partialSum) / total : 1.0;
                    overallPct = (int)Math.Round(ratio * 100.0);
                    if (completed < total) overallPct = Math.Max(1, Math.Min(99, overallPct));
                    else overallPct = 100;

                    if (overallPct < lastReportedPct) overallPct = lastReportedPct;
                    lastReportedPct = overallPct;

                    List<string> curLabels = new List<string>();
                    foreach (KeyValuePair<string, string> kv in activeNames)
                    {
                        int p;
                        activePcts.TryGetValue(kv.Key, out p);
                        curLabels.Add(p > 0 ? string.Format("{0} ({1}%)", kv.Value, p) : kv.Value);
                    }
                    string runningLabel = curLabels.Count > 0 ? string.Join(" · ", curLabels.ToArray()) : "Finalizando...";
                    statusText = string.Format("Descargando ({0}/{1}): {2}", completed, total, runningLabel);
                }
                PostProgress(true, "download", overallPct, statusText);
            };

            try
            {
                PostProgress(true, "download", 1, string.Format("Iniciando descarga turbo (0/{0})...", total));
                using (SemaphoreSlim sem = new SemaphoreSlim(2, 2))
                {
                    List<Task> tasks = new List<Task>();
                    for (int i = 0; i < total; i++)
                    {
                        AppItem app = downloadable[i];
                        string appKey = GetAppKey(app);
                        tasks.Add(Task.Run(async delegate
                        {
                            await sem.WaitAsync();
                            try
                            {
                                lock (resLock)
                                {
                                    activePcts[appKey] = 0;
                                    activeNames[appKey] = app.Name;
                                }
                                emitBatchProgress();

                                int lastAppPct = 0;
                                InstallResult res = await _engine.DownloadForOfflineAsync(app, delegate(int pct)
                                {
                                    int clamped = Math.Max(0, Math.Min(100, pct));
                                    if (clamped <= lastAppPct) return;
                                    if (clamped - lastAppPct < 3 && clamped < 100) return;
                                    lastAppPct = clamped;
                                    lock (resLock)
                                    {
                                        int prev;
                                        activePcts.TryGetValue(appKey, out prev);
                                        if (clamped > prev) activePcts[appKey] = clamped;
                                    }
                                    emitBatchProgress();
                                });

                                lock (resLock)
                                {
                                    activePcts.Remove(appKey);
                                    activeNames.Remove(appKey);
                                    results.Add(res);
                                    completed++;
                                    if (res.Status == InstallStatus.Success || res.Status == InstallStatus.AlreadyInstalled)
                                    {
                                        _outdatedCaches.Remove(appKey);
                                    }
                                }

                                if (res.Status == InstallStatus.Success || res.Status == InstallStatus.AlreadyInstalled)
                                {
                                    PostAppUpdated(app, _installedKeys.Contains(appKey), true, false, true);
                                }

                                emitBatchProgress();
                            }
                            finally
                            {
                                sem.Release();
                            }
                        }));
                    }
                    await Task.WhenAll(tasks.ToArray());
                }
            }
            finally
            {
                _isBusy = false;
            }
            PostStateUpdate();
            PostSummary(results, true);
        }

        private async Task HandleInstallWingetAsync()
        {
            if (_isBusy) return;
            _isBusy = true;
            _engine.ResetCancellation();
            bool ok = false;
            try
            {
                bool hasLocalKit = InstallerEngine.HasOfflineWingetKit();
                PostProgress(
                    true,
                    "install",
                    20,
                    hasLocalKit
                        ? "Instalando Winget y sus dependencias desde local\\winget\\..."
                        : "Descargando e instalando Winget + dependencias (VCLibs + UI.Xaml)...");
                ok = await _engine.InstallWingetAsync();
            }
            finally
            {
                _isBusy = false;
            }
            PostProgress(false, "idle", ok ? 100 : 0, ok ? "Winget instalado y verificado correctamente." : "No se pudo instalar Winget.");
            if (ok)
            {
                PostToast("Winget instalado y listo (kit guardado para uso offline).", "success");
                await HandleRefreshAsync();
            }
            else
            {
                PostStateUpdate();
                PostToast("No se pudo instalar Winget automaticamente (revisa el registro para detalles).", "warn");
            }
        }

        private async Task HandleDownloadWingetKitAsync()
        {
            if (_isBusy) return;
            bool onlineNow = await InstallerEngine.CheckInternetAsync();
            _hasInternet = onlineNow;
            if (!onlineNow)
            {
                PostStateUpdate();
                PostToast("Se requiere Internet para descargar el kit offline de Winget al USB.", "warn");
                return;
            }

            _isBusy = true;
            _engine.ResetCancellation();
            bool ok = false;
            try
            {
                PostProgress(true, "download", 5, "Descargando kit completo de Winget + dependencias a local\\winget\\...");
                ok = await _engine.DownloadWingetOfflineKitAsync(delegate(int pct)
                {
                    PostProgress(true, "download", Math.Max(5, Math.Min(99, pct)), "Guardando kit offline de Winget en local\\winget\\ (" + pct + "%)...");
                });
            }
            finally
            {
                _isBusy = false;
            }

            PostProgress(false, "idle", ok ? 100 : 0, ok ? "Kit offline de Winget guardado en local\\winget\\." : "No se pudo guardar el kit offline de Winget.");
            PostStateUpdate();
            if (ok)
            {
                PostToast("Kit de Winget + dependencias guardado en local\\winget\\ para equipos sin Internet.", "success");
            }
            else
            {
                PostToast("No se pudo descargar el kit offline de Winget.", "warn");
            }
        }

        private void HandleDeleteSingleCache(string key)
        {
            if (_isBusy || string.IsNullOrWhiteSpace(key)) return;
            List<AppItem> all = GetAllApps();
            AppItem target = null;
            for (int i = 0; i < all.Count; i++)
            {
                if (string.Equals(GetAppKey(all[i]), key, StringComparison.OrdinalIgnoreCase))
                {
                    target = all[i];
                    break;
                }
            }
            if (target == null) return;

            long freed = InstallerEngine.DeleteSingleOfflineCache(target);
            _outdatedCaches.Remove(key);
            PostStateUpdate();
            double mb = freed / (1024.0 * 1024.0);
            string msg = string.Format("Instalador descargado de '{0}' eliminado ({1:0.0} MB liberados).", target.Name, mb);
            PostLog(msg, "success");
            PostToast(msg, "success");
        }

        private async Task HandleUninstallAppAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            string key = GetStr(msg, "key");
            bool silent = GetBool(msg, "silent", true);
            if (string.IsNullOrWhiteSpace(key)) return;

            List<AppItem> all = GetAllApps();
            AppItem target = null;
            for (int i = 0; i < all.Count; i++)
            {
                if (string.Equals(GetAppKey(all[i]), key, StringComparison.OrdinalIgnoreCase))
                {
                    target = all[i];
                    break;
                }
            }
            if (target == null) return;

            _isBusy = true;
            _engine.ResetCancellation();
            InstallResult res;
            try
            {
                PostProgress(true, "install", 30, "Desinstalando " + target.Name + "...");
                res = await _engine.UninstallAppAsync(target, silent);
            }
            finally
            {
                _isBusy = false;
            }

            if (res.Status == InstallStatus.Success)
            {
                _installedKeys.Remove(key);
                _availableUpdates.Remove(key);
                PostAppUpdated(target, false, InstallerEngine.HasOfflineCache(target), _outdatedCaches.ContainsKey(key), true);
                PostProgress(false, "idle", 100, target.Name + " desinstalada correctamente.");
                PostToast(target.Name + " desinstalada correctamente.", "success");
            }
            else if (res.Status == InstallStatus.Cancelled)
            {
                PostProgress(false, "idle", 0, "Desinstalacion cancelada.");
                PostToast("Desinstalacion cancelada.", "warn");
            }
            else
            {
                PostProgress(false, "idle", 0, "No se pudo desinstalar " + target.Name + ".");
                PostToast("No se pudo desinstalar " + target.Name + ": " + res.Message, "warn");
            }
        }

        private async Task HandleUpgradeSingleAppAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            string key = GetStr(msg, "key");
            bool silent = GetBool(msg, "silent", true);
            if (string.IsNullOrEmpty(key)) return;

            AppItem target = null;
            List<AppItem> all = GetAllApps();
            for (int i = 0; i < all.Count; i++)
            {
                if (string.Equals(GetAppKey(all[i]), key, StringComparison.OrdinalIgnoreCase))
                {
                    target = all[i];
                    break;
                }
            }
            if (target == null) return;

            bool onlineNow = await InstallerEngine.CheckInternetAsync();
            _hasInternet = onlineNow;
            if (!onlineNow)
            {
                PostStateUpdate();
                PostToast("Se requiere conexion a Internet para actualizar " + target.Name + ".", "warn");
                return;
            }
            string src = (target.Source ?? "winget").Trim().ToLowerInvariant();
            if (src == "winget" && !_wingetAvailable)
            {
                PostToast("Winget no esta disponible en este equipo.", "warn");
                return;
            }

            _isBusy = true;
            _engine.ResetCancellation();
            InstallResult res;
            try
            {
                PostProgress(true, "install", 30, "Actualizando " + target.Name + " (conservando tus datos)...");
                res = await _engine.UpgradeSingleAppAsync(target, silent);
            }
            finally
            {
                _isBusy = false;
            }

            if (res.Status == InstallStatus.Success || res.Status == InstallStatus.AlreadyInstalled)
            {
                _availableUpdates.Remove(key);
                _installedKeys.Add(key);
                PostAppUpdated(target, true, InstallerEngine.HasOfflineCache(target), _outdatedCaches.ContainsKey(key), true);
                PostProgress(false, "idle", 100, target.Name + " actualizada correctamente (datos conservados).");
                PostToast(target.Name + " actualizada correctamente.", "success");
            }
            else if (res.Status == InstallStatus.Cancelled)
            {
                PostProgress(false, "idle", 0, "Actualizacion cancelada.");
                PostToast("Actualizacion cancelada.", "warn");
            }
            else
            {
                PostProgress(false, "idle", 0, "No se pudo actualizar " + target.Name + ".");
                PostToast("No se pudo actualizar " + target.Name + ": " + res.Message, "warn");
            }
        }

        private async Task HandleUpgradeAllAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            bool silent = GetBool(msg, "silent", true);
            bool includeSystem = GetBool(msg, "includeSystem", false);

            PostProgress(false, "idle", 0, "Verificando red y Winget...");
            bool onlineNow = await InstallerEngine.CheckInternetAsync();
            _hasInternet = onlineNow;
            if (!onlineNow)
            {
                PostStateUpdate();
                PostToast("Necesitas conexion a Internet para actualizar las apps instaladas.", "warn");
                return;
            }
            if (!_wingetAvailable)
            {
                PostToast("Winget no esta disponible en este equipo.", "warn");
                return;
            }

            List<AppItem> catalogTargets = new List<AppItem>();
            List<AppItem> allApps = GetAllApps();
            for (int i = 0; i < allApps.Count; i++)
            {
                string k = GetAppKey(allApps[i]);
                if (_installedKeys.Contains(k) && _availableUpdates.ContainsKey(k))
                {
                    catalogTargets.Add(allApps[i]);
                }
            }

            _isBusy = true;
            _engine.ResetCancellation();
            List<InstallResult> catalogResults = new List<InstallResult>();
            int sysCode = 0;
            bool ranSystemScan = false;

            try
            {
                if (catalogTargets.Count > 0)
                {
                    for (int i = 0; i < catalogTargets.Count; i++)
                    {
                        AppItem app = catalogTargets[i];
                        string key = GetAppKey(app);
                        int maxScale = includeSystem ? 75 : 100;
                        int pct = Math.Max(5, (int)Math.Round(((double)i / catalogTargets.Count) * maxScale));
                        PostProgress(true, "install", pct, string.Format("Actualizando ({0}/{1}): {2}...", i + 1, catalogTargets.Count, app.Name));

                        InstallResult res = await _engine.UpgradeSingleAppAsync(app, silent);
                        catalogResults.Add(res);

                        if (res.Status == InstallStatus.Success || res.Status == InstallStatus.AlreadyInstalled)
                        {
                            _availableUpdates.Remove(key);
                            _installedKeys.Add(key);
                            PostAppUpdated(app, true, InstallerEngine.HasOfflineCache(app), _outdatedCaches.ContainsKey(key), true);
                        }

                        if (res.Status == InstallStatus.Cancelled)
                        {
                            sysCode = -2;
                            break;
                        }
                    }
                }

                if (sysCode != -2 && (includeSystem || catalogTargets.Count == 0))
                {
                    ranSystemScan = true;
                    PostProgress(true, "install", catalogTargets.Count > 0 ? 80 : 30, "Buscando y aplicando actualizaciones del resto del sistema via Winget...");
                    sysCode = await _engine.UpgradeAllInstalledAsync(silent);
                }
            }
            finally
            {
                _isBusy = false;
            }

            if (sysCode == -2)
            {
                PostProgress(false, "idle", 0, "Actualizacion masiva cancelada.");
                PostToast("Actualizacion masiva cancelada.", "warn");
                return;
            }

            PostProgress(false, "idle", 100, "Actualizacion completada.");
            if (catalogResults.Count > 0 && !ranSystemScan)
            {
                PostSummary(catalogResults, false);
            }
            else
            {
                PostToast(sysCode == 0 ? "Todas las aplicaciones compatibles fueron actualizadas." : "Actualizacion completada (revisa el registro para detalles).", sysCode == 0 ? "success" : "info");
                await HandleRefreshAsync();
            }
        }

        private async void CheckSelfUpdateInBackgroundAsync()
        {
            await HandleCheckSelfUpdateAsync(false);
        }

        private async Task HandleCheckSelfUpdateAsync(bool userInitiated)
        {
            if (userInitiated)
            {
                bool onlineNow = await InstallerEngine.CheckInternetAsync();
                _hasInternet = onlineNow;
                if (!onlineNow)
                {
                    PostStateUpdate();
                    PostToast("Se requiere Internet para buscar actualizaciones de qInstall en GitHub.", "warn");
                    return;
                }
                PostToast("Buscando nueva version de qInstall en GitHub Releases...", "info");
            }

            SelfUpdateInfo info = await _engine.CheckSelfUpdateAsync();
            if (this.IsDisposed) return;
            _selfUpdateInfo = info;

            PostMessage(new Dictionary<string, object>
            {
                { "type", "selfUpdateStatus" },
                { "selfUpdate", BuildSelfUpdateDto() },
                { "userInitiated", userInitiated }
            });

            if (info != null && info.Available)
            {
                PostLog(string.Format("[*] Nueva version de qInstall disponible en GitHub: {0} (actual: v{1}).", info.TagName, info.CurrentVersion), "info");
            }
            else if (userInitiated)
            {
                PostToast("Ya tienes la ultima version de qInstall (v" + InstallerEngine.CurrentAppVersion + ").", "success");
            }
        }

        private async Task HandlePerformSelfUpdateAsync()
        {
            if (_isBusy) return;
            bool onlineNow = await InstallerEngine.CheckInternetAsync();
            _hasInternet = onlineNow;
            if (!onlineNow)
            {
                PostStateUpdate();
                PostToast("Se requiere Internet para descargar la actualizacion de qInstall.", "warn");
                return;
            }

            if (_selfUpdateInfo == null || !_selfUpdateInfo.Available)
            {
                _selfUpdateInfo = await _engine.CheckSelfUpdateAsync();
                if (_selfUpdateInfo == null || !_selfUpdateInfo.Available)
                {
                    PostToast("qInstall ya esta en su ultima version (v" + InstallerEngine.CurrentAppVersion + ").", "info");
                    return;
                }
            }

            _isBusy = true;
            _engine.ResetCancellation();
            bool ok = false;
            try
            {
                PostProgress(true, "download", 5, "Descargando qInstall " + _selfUpdateInfo.TagName + " desde GitHub Releases...");
                ok = await _engine.PerformSelfUpdateAsync(_selfUpdateInfo, delegate(int pct)
                {
                    PostProgress(
                        true,
                        "download",
                        Math.Max(5, Math.Min(100, pct)),
                        pct < 85
                            ? string.Format("Descargando qInstall {0} ({1}%)...", _selfUpdateInfo.TagName, pct)
                            : "Aplicando actualizacion portable y conservando tus datos...");
                });
            }
            finally
            {
                _isBusy = false;
            }

            if (ok)
            {
                PostProgress(false, "idle", 100, "Reiniciando en la nueva version de qInstall...");
                Application.Exit();
                Environment.Exit(0);
            }
            else
            {
                PostProgress(false, "idle", 0, "No se pudo actualizar qInstall.");
                PostToast("No se pudo aplicar la actualizacion de qInstall (revisa el registro).", "warn");
            }
        }

        private async Task HandleCreateRestorePointAsync()
        {
            if (_isBusy) return;
            _isBusy = true;
            _engine.ResetCancellation();
            bool ok = false;
            try
            {
                PostProgress(true, "install", 40, "Creando punto de restauracion de Windows...");
                ok = await _engine.CreateSystemRestorePointAsync("Qinstall_" + DateTime.Now.ToString("yyyyMMdd_HHmm"));
            }
            finally
            {
                _isBusy = false;
            }

            PostProgress(false, "idle", ok ? 100 : 0, ok ? "Punto de restauracion creado." : "No se pudo crear el punto de restauracion.");
            PostToast(
                ok ? "Punto de restauracion creado correctamente en Windows." : "Windows no permitio crear el punto ahora (revisa el registro o proteccion del sistema).",
                ok ? "success" : "warn");
        }

        private void HandleSaveProfiles(Dictionary<string, object> msg)
        {
            try
            {
                Dictionary<string, object> data = new Dictionary<string, object>();
                data["activePreset"] = GetStr(msg, "activePreset");
                data["customApps"] = GetStringList(msg, "customApps");
                data["silent"] = GetBool(msg, "silent", true);
                data["upgrade"] = GetBool(msg, "upgrade", true);
                data["theme"] = GetStr(msg, "theme");
                data["viewMode"] = GetStr(msg, "viewMode");
                data["catLayout"] = GetStr(msg, "catLayout");
                if (msg != null && msg.ContainsKey("customProfiles"))
                {
                    Dictionary<string, object> rawMap = msg["customProfiles"] as Dictionary<string, object>;
                    if (rawMap != null)
                    {
                        Dictionary<string, List<string>> cleanMap = new Dictionary<string, List<string>>();
                        foreach (KeyValuePair<string, object> kv in rawMap)
                        {
                            string pName = (kv.Key ?? string.Empty).Trim();
                            if (string.IsNullOrEmpty(pName)) continue;
                            List<string> items = new List<string>();
                            System.Collections.IEnumerable seq = kv.Value as System.Collections.IEnumerable;
                            if (seq != null && !(kv.Value is string))
                            {
                                foreach (object o in seq)
                                {
                                    if (o != null)
                                    {
                                        string s = o.ToString().Trim();
                                        if (!string.IsNullOrEmpty(s)) items.Add(s);
                                    }
                                }
                            }
                            if (items.Count > 0) cleanMap[pName] = items;
                        }
                        data["customProfiles"] = cleanMap;
                    }
                }
                data["updatedAt"] = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss");

                string path = AppCatalog.GetProfilesPath();
                string json = _json.Serialize(data);
                File.WriteAllText(path, json, new UTF8Encoding(false));
                PostLog("Perfiles portables guardados en: " + path, "success");
            }
            catch (Exception ex)
            {
                PostLog("[!] No se pudo guardar profiles.json: " + ex.Message, "warn");
            }
        }

        private Dictionary<string, object> LoadPortableProfiles()
        {
            try
            {
                string path = AppCatalog.GetProfilesPath();
                if (File.Exists(path))
                {
                    string raw = File.ReadAllText(path, Encoding.UTF8);
                    Dictionary<string, object> parsed = _json.Deserialize<Dictionary<string, object>>(raw);
                    if (parsed != null) return parsed;
                }
            }
            catch
            {
            }
            return null;
        }

        private Dictionary<string, object> BuildStorageInfo()
        {
            string localDir = AppCatalog.GetLocalInstallersDirectory();
            string cacheDir = Path.Combine(localDir, "cache");
            long cacheBytes = InstallerEngine.GetDirectorySizeBytes(cacheDir);
            long driveFree = 0;
            long driveTotal = 0;
            string driveName = string.Empty;
            string driveTypeLabel = "Disco Duro";
            try
            {
                string root = Path.GetPathRoot(AppCatalog.GetAppBaseDirectory());
                if (!string.IsNullOrEmpty(root))
                {
                    DriveInfo di = new DriveInfo(root);
                    if (di.IsReady)
                    {
                        driveFree = di.AvailableFreeSpace;
                        driveTotal = di.TotalSize;
                        driveName = string.IsNullOrWhiteSpace(di.VolumeLabel) ? di.Name : (di.VolumeLabel + " (" + di.Name.TrimEnd('\\') + ")");
                        driveTypeLabel = di.DriveType == DriveType.Removable ? "Pendrive USB" : "Disco Duro";
                    }
                }
            }
            catch { }

            return new Dictionary<string, object>
            {
                { "cacheTotalBytes", cacheBytes },
                { "driveFreeBytes", driveFree },
                { "driveTotalBytes", driveTotal },
                { "driveName", driveName },
                { "driveTypeLabel", driveTypeLabel }
            };
        }

        private static int GetDriveBusType(string driveRoot)
        {
            if (string.IsNullOrWhiteSpace(driveRoot) || driveRoot.Length < 2) return -1;
            string volPath = "\\\\.\\" + driveRoot.Substring(0, 2);
            IntPtr handle = CreateFile(volPath, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
            if (handle == IntPtr.Zero || handle == new IntPtr(-1)) return -1;
            try
            {
                // STORAGE_PROPERTY_QUERY: PropertyId = 0 (StorageDeviceProperty), QueryType = 0 (PropertyStandardQuery)
                byte[] query = new byte[12];
                byte[] outBuf = new byte[512];
                int returned;
                if (DeviceIoControl(handle, IOCTL_STORAGE_QUERY_PROPERTY, query, query.Length, outBuf, outBuf.Length, out returned, IntPtr.Zero))
                {
                    // Offset 28 en STORAGE_DEVICE_DESCRIPTOR = STORAGE_BUS_TYPE (4=1394, 7=USB, 12=SD, 13=MMC)
                    if (returned > 28) return outBuf[28];
                }
            }
            catch { }
            finally
            {
                try { CloseHandle(handle); } catch { }
            }
            return -1;
        }

        private static bool HasOperatingSystemInstalled(string root)
        {
            if (string.IsNullOrWhiteSpace(root)) return true;
            try
            {
                string sysRoot = Path.GetPathRoot(Environment.SystemDirectory);
                if (!string.IsNullOrEmpty(sysRoot) && string.Equals(root, sysRoot, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
                // Otra instalacion de Windows (dual-boot)
                if (Directory.Exists(Path.Combine(root, "Windows", "System32")) ||
                    File.Exists(Path.Combine(root, "Windows", "explorer.exe")))
                {
                    return true;
                }
                // Instalacion de Linux (ext/btrfs montado en Windows, raiz Linux o particion /boot dedicada)
                bool hasEtc = Directory.Exists(Path.Combine(root, "etc"));
                bool hasUsr = Directory.Exists(Path.Combine(root, "usr"));
                bool hasBin = Directory.Exists(Path.Combine(root, "bin"));
                bool hasVar = Directory.Exists(Path.Combine(root, "var"));
                bool hasGrub = Directory.Exists(Path.Combine(root, "boot", "grub")) || Directory.Exists(Path.Combine(root, "boot", "grub2"));
                bool hasStandaloneBoot = File.Exists(Path.Combine(root, "grub", "grub.cfg")) || File.Exists(Path.Combine(root, "grub2", "grub.cfg"));
                if ((hasEtc && (hasUsr || (hasBin && hasVar) || hasGrub)) || hasStandaloneBoot)
                {
                    return true;
                }
            }
            catch { }
            return false;
        }

        private static bool ValidatePortableTargetDrive(DriveInfo d, out string driveKind, out bool isExternalUsbOrSd, out string rejectReason)
        {
            driveKind = "PENDRIVE USB";
            isExternalUsbOrSd = false;
            rejectReason = string.Empty;

            if (d == null || !d.IsReady)
            {
                rejectReason = "La unidad destino no esta lista.";
                return false;
            }

            string root = d.RootDirectory.FullName;
            if (HasOperatingSystemInstalled(root))
            {
                rejectReason = "No se permite usar una unidad donde este instalado Windows o Linux. Elige un pendrive USB, memoria SD o disco/SSD externo.";
                return false;
            }

            if (d.DriveType != DriveType.Removable && d.DriveType != DriveType.Fixed)
            {
                rejectReason = "Solo se permiten pendrives USB, memorias SD y discos/SSD externos extraibles.";
                return false;
            }

            int busType = GetDriveBusType(root);
            bool isSd = (busType == 12 || busType == 13); // SD / MMC
            bool isUsbBus = (busType == 7 || busType == 4); // USB / 1394

            if (d.DriveType == DriveType.Removable)
            {
                isExternalUsbOrSd = true;
                driveKind = isSd ? "TARJETA SD" : "PENDRIVE USB";
                return true;
            }

            // DriveType.Fixed: solo permitir si es disco duro o SSD externo por USB / SD / MMC / 1394
            if (isSd || isUsbBus)
            {
                isExternalUsbOrSd = true;
                driveKind = isSd ? "TARJETA SD" : "DISCO / SSD EXT";
                return true;
            }

            rejectReason = "Solo se permiten pendrives USB, memorias SD y discos/SSD externos extraibles (los discos internos no estan permitidos).";
            return false;
        }

        private void HandleListDrives()
        {
            List<object> list = new List<object>();
            string currentRoot = string.Empty;
            try { currentRoot = Path.GetPathRoot(AppCatalog.GetAppBaseDirectory()) ?? string.Empty; } catch { }

            try
            {
                DriveInfo[] drives = DriveInfo.GetDrives();
                for (int i = 0; i < drives.Length; i++)
                {
                    try
                    {
                        DriveInfo d = drives[i];
                        string driveKind;
                        bool isExt;
                        string rejectReason;
                        if (!ValidatePortableTargetDrive(d, out driveKind, out isExt, out rejectReason)) continue;

                        bool isCurrent = string.Equals(d.RootDirectory.FullName, currentRoot, StringComparison.OrdinalIgnoreCase);
                        bool isUsb = d.DriveType == DriveType.Removable;
                        bool meetsMin = d.TotalSize >= InstallerEngine.MinPortableDriveBytes && d.AvailableFreeSpace >= InstallerEngine.MinPortableDriveBytes;
                        bool meetsRecommended = d.TotalSize >= InstallerEngine.RecommendedPortableDriveBytes && d.AvailableFreeSpace >= InstallerEngine.RecommendedPortableDriveBytes;
                        string defaultLabel = driveKind == "TARJETA SD" ? "Memoria SD" : (isUsb ? "Pendrive USB" : "Disco / SSD externo");
                        string label = string.IsNullOrWhiteSpace(d.VolumeLabel) ? defaultLabel : d.VolumeLabel;
                        string defaultDest = Path.Combine(d.RootDirectory.FullName, "Qinstall");

                        list.Add(new Dictionary<string, object>
                        {
                            { "root", d.RootDirectory.FullName },
                            { "letter", d.Name.TrimEnd('\\') },
                            { "label", label },
                            { "isUsb", isUsb },
                            { "driveKind", driveKind },
                            { "isCurrent", isCurrent },
                            { "meetsMin", meetsMin },
                            { "meetsRecommended", meetsRecommended },
                            { "freeBytes", d.AvailableFreeSpace },
                            { "totalBytes", d.TotalSize },
                            { "suggestedPath", defaultDest }
                        });
                    }
                    catch { }
                }
            }
            catch { }

            // Mostrar pendrives USB y tarjetas SD primero, luego discos/SSD externos
            list.Sort(delegate(object a, object b)
            {
                Dictionary<string, object> da = (Dictionary<string, object>)a;
                Dictionary<string, object> db = (Dictionary<string, object>)b;
                bool ua = (bool)da["isUsb"];
                bool ub = (bool)db["isUsb"];
                if (ua != ub) return ua ? -1 : 1;
                return string.Compare((string)da["letter"], (string)db["letter"], StringComparison.OrdinalIgnoreCase);
            });

            PostMessage(new Dictionary<string, object>
            {
                { "type", "drivesList" },
                { "drives", list },
                { "currentBaseDir", AppCatalog.GetAppBaseDirectory() }
            });
        }

        private void HandlePickExportFolder()
        {
            try
            {
                using (FolderBrowserDialog fbd = new FolderBrowserDialog())
                {
                    fbd.Description = "Selecciona un pendrive USB, memoria SD o disco/SSD externo para copiar qInstall portable";
                    fbd.ShowNewFolderButton = true;
                    if (fbd.ShowDialog(this) == DialogResult.OK && !string.IsNullOrWhiteSpace(fbd.SelectedPath))
                    {
                        string chosen = fbd.SelectedPath.Trim();
                        try
                        {
                            string root = Path.GetPathRoot(chosen);
                            if (string.IsNullOrEmpty(root) || root.StartsWith("\\\\", StringComparison.Ordinal))
                            {
                                PostToast("Las rutas de red (UNC) no estan permitidas. Selecciona un pendrive USB, memoria SD o disco/SSD externo.", "warn");
                                return;
                            }
                            DriveInfo pickedDrive = new DriveInfo(root);
                            string kind;
                            bool isExt;
                            string rejectReason;
                            if (!ValidatePortableTargetDrive(pickedDrive, out kind, out isExt, out rejectReason))
                            {
                                PostToast(rejectReason, "warn");
                                return;
                            }
                            if (string.Equals(chosen.TrimEnd('\\') + "\\", root, StringComparison.OrdinalIgnoreCase))
                            {
                                chosen = Path.Combine(root, "Qinstall");
                            }
                        }
                        catch (Exception ex)
                        {
                            PostToast("No se pudo validar la unidad seleccionada: " + ex.Message, "warn");
                            return;
                        }

                        PostMessage(new Dictionary<string, object>
                        {
                            { "type", "exportFolderPicked" },
                            { "path", chosen }
                        });
                    }
                }
            }
            catch (Exception ex)
            {
                PostToast("No se pudo abrir el selector de carpeta: " + ex.Message, "warn");
            }
        }

        private async Task HandleExportPortableAsync(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            string destRaw = GetStr(msg, "destinationPath").Trim();
            bool includeCache = GetBool(msg, "includeCache", true);
            bool includeOffice = GetBool(msg, "includeOffice", true);

            if (string.IsNullOrWhiteSpace(destRaw))
            {
                PostToast("Selecciona un pendrive USB, memoria SD o disco/SSD externo.", "warn");
                return;
            }

            string srcDir;
            string destDir;
            try
            {
                srcDir = Path.GetFullPath(AppCatalog.GetAppBaseDirectory()).TrimEnd('\\');
                destDir = Path.GetFullPath(destRaw).TrimEnd('\\');
            }
            catch (Exception ex)
            {
                PostToast("Ruta destino invalida: " + ex.Message, "warn");
                return;
            }

            if (string.Equals(srcDir, destDir, StringComparison.OrdinalIgnoreCase) ||
                destDir.StartsWith(srcDir + "\\", StringComparison.OrdinalIgnoreCase))
            {
                PostToast("El destino no puede ser la misma carpeta (ni subcarpeta) donde esta qInstall actualmente.", "warn");
                return;
            }

            // Validar unidad extraible (pendrive USB, memoria SD, disco/SSD externo) sin Windows ni Linux y minimo 2 GB (fail-closed)
            try
            {
                string destRoot = Path.GetPathRoot(destDir);
                if (string.IsNullOrEmpty(destRoot) || destRoot.StartsWith("\\\\", StringComparison.Ordinal))
                {
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "exportDone" },
                        { "success", false },
                        { "path", destDir },
                        { "message", "Ruta no permitida: selecciona un pendrive USB, memoria SD o disco/SSD externo conectado localmente." }
                    });
                    return;
                }

                DriveInfo destDrive = new DriveInfo(destRoot);
                string kind;
                bool isExt;
                string rejectReason;
                if (!ValidatePortableTargetDrive(destDrive, out kind, out isExt, out rejectReason))
                {
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "exportDone" },
                        { "success", false },
                        { "path", destDir },
                        { "message", rejectReason }
                    });
                    return;
                }
                if (destDrive.TotalSize < InstallerEngine.MinPortableDriveBytes)
                {
                    double totalGb = destDrive.TotalSize / (1024.0 * 1024.0 * 1024.0);
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "exportDone" },
                        { "success", false },
                        { "path", destDir },
                        { "message", string.Format("Unidad no permitida: esta unidad tiene {0:0.1} GB y qInstall requiere un minimo obligatorio de 2 GB (4 GB recomendados).", totalGb) }
                    });
                    return;
                }
                if (destDrive.AvailableFreeSpace < InstallerEngine.MinPortableDriveBytes)
                {
                    double freeGb = destDrive.AvailableFreeSpace / (1024.0 * 1024.0 * 1024.0);
                    PostMessage(new Dictionary<string, object>
                    {
                        { "type", "exportDone" },
                        { "success", false },
                        { "path", destDir },
                        { "message", string.Format("Espacio libre insuficiente ({0:0.2} GB libres). Se requieren al menos 2 GB libres (4 GB recomendados) para instalar qInstall en esta unidad.", freeGb) }
                    });
                    return;
                }
            }
            catch (Exception ex)
            {
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "exportDone" },
                    { "success", false },
                    { "path", destDir },
                    { "message", "No se pudo validar la unidad destino: " + ex.Message }
                });
                return;
            }

            _isBusy = true;
            int filesCopied = 0;
            long bytesCopied = 0;
            string errMsg = null;

            try
            {
                PostProgress(true, "download", 10, "Preparando paquete portable para " + destDir + "...");
                PostLog("--------------------------------------------------", "info");
                PostLog("[*] Exportando qInstall portable hacia: " + destDir, "info");

                await Task.Run(delegate
                {
                    Directory.CreateDirectory(destDir);

                    // 1. Archivos principales
                    string[] coreFiles = new[]
                    {
                        "Qinstall.exe",
                        "apps.json",
                        "profiles.json",
                        "Microsoft.Web.WebView2.Core.dll",
                        "Microsoft.Web.WebView2.WinForms.dll",
                        "WebView2Loader.dll"
                    };

                    for (int i = 0; i < coreFiles.Length; i++)
                    {
                        string fName = coreFiles[i];
                        string sPath = Path.Combine(srcDir, fName);
                        if (!File.Exists(sPath) && fName.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
                        {
                            sPath = Path.Combine(Path.Combine(Path.Combine(srcDir, "lib"), "webview2"), fName);
                        }
                        if (File.Exists(sPath))
                        {
                            string dPath = Path.Combine(destDir, fName);
                            File.Copy(sPath, dPath, true);
                            filesCopied++;
                            bytesCopied += new FileInfo(dPath).Length;
                        }
                    }

                    PostProgress(true, "download", 35, "Copiando interfaz e iconos offline (ui\\)...");
                    string uiSrc = Path.Combine(srcDir, "ui");
                    if (Directory.Exists(uiSrc))
                    {
                        CopyDirectoryRecursive(uiSrc, Path.Combine(destDir, "ui"), null, ref filesCopied, ref bytesCopied);
                    }

                    if (includeOffice)
                    {
                        PostProgress(true, "download", 60, "Copiando instalador de Office (office\\)...");
                        string offSrc = Path.Combine(srcDir, "office");
                        if (Directory.Exists(offSrc))
                        {
                            CopyDirectoryRecursive(offSrc, Path.Combine(destDir, "office"), null, ref filesCopied, ref bytesCopied);
                        }
                    }

                    PostProgress(true, "download", 82, includeCache ? "Copiando instaladores locales y descargados (local\\)..." : "Copiando instaladores locales (sin cache)...");
                    string locSrc = Path.Combine(srcDir, "local");
                    if (Directory.Exists(locSrc))
                    {
                        string skipSub = includeCache ? null : Path.Combine(locSrc, "cache");
                        CopyDirectoryRecursive(locSrc, Path.Combine(destDir, "local"), skipSub, ref filesCopied, ref bytesCopied);
                    }
                    else
                    {
                        Directory.CreateDirectory(Path.Combine(destDir, "local"));
                    }
                });
            }
            catch (Exception ex)
            {
                errMsg = ex.Message;
                PostLog("[X] Error exportando a pendrive/HDD: " + ex.Message, "warn");
            }
            finally
            {
                _isBusy = false;
            }

            if (errMsg == null)
            {
                double mb = bytesCopied / (1024.0 * 1024.0);
                string okText = string.Format("qInstall copiado listo para usar ({0} archivos, {1:0.1} MB) en {2}", filesCopied, mb, destDir);
                PostProgress(false, "idle", 100, "Exportacion portable completada.");
                PostLog("[OK] " + okText, "success");
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "exportDone" },
                    { "success", true },
                    { "path", destDir },
                    { "filesCopied", filesCopied },
                    { "totalBytes", bytesCopied },
                    { "message", okText }
                });
            }
            else
            {
                PostProgress(false, "idle", 0, "Error en la exportacion portable.");
                PostMessage(new Dictionary<string, object>
                {
                    { "type", "exportDone" },
                    { "success", false },
                    { "path", destDir },
                    { "message", errMsg }
                });
            }
        }

        private static void CopyDirectoryRecursive(string sourceDir, string destDir, string skipDirFullPath, ref int filesCopied, ref long bytesCopied)
        {
            if (!string.IsNullOrEmpty(skipDirFullPath))
            {
                string normSrc = Path.GetFullPath(sourceDir).TrimEnd('\\');
                string normSkip = Path.GetFullPath(skipDirFullPath).TrimEnd('\\');
                if (string.Equals(normSrc, normSkip, StringComparison.OrdinalIgnoreCase)) return;
            }

            Directory.CreateDirectory(destDir);
            string[] files = Directory.GetFiles(sourceDir);
            for (int i = 0; i < files.Length; i++)
            {
                string dstFile = Path.Combine(destDir, Path.GetFileName(files[i]));
                File.Copy(files[i], dstFile, true);
                filesCopied++;
                try { bytesCopied += new FileInfo(dstFile).Length; } catch { }
            }

            string[] subDirs = Directory.GetDirectories(sourceDir);
            for (int i = 0; i < subDirs.Length; i++)
            {
                CopyDirectoryRecursive(subDirs[i], Path.Combine(destDir, Path.GetFileName(subDirs[i])), skipDirFullPath, ref filesCopied, ref bytesCopied);
            }
        }

        private void OpenSpecificFolder(string path)
        {
            try
            {
                if (!string.IsNullOrWhiteSpace(path))
                {
                    string clean = Path.GetFullPath(path).TrimEnd('\\');
                    bool isDriveRoot = clean.Length == 2 && clean[1] == ':';
                    string checkPath = isDriveRoot ? (clean + "\\") : clean;
                    string explorerArg = isDriveRoot ? (clean + "\\\\") : clean;
                    if (Directory.Exists(checkPath))
                    {
                        Process.Start("explorer.exe", "\"" + explorerArg + "\"");
                    }
                }
            }
            catch (Exception ex)
            {
                PostToast("No se pudo abrir la carpeta: " + ex.Message, "warn");
            }
        }

        private void OpenLocalFolder()
        {
            try
            {
                string dir = Path.GetFullPath(AppCatalog.GetLocalInstallersDirectory()).TrimEnd('\\');
                Directory.CreateDirectory(dir);
                Process.Start("explorer.exe", "\"" + dir + "\"");
            }
            catch (Exception ex)
            {
                PostToast("No se pudo abrir la carpeta local\\: " + ex.Message, "warn");
            }
        }

        private void HandlePurgeOutdated(Dictionary<string, object> msg)
        {
            if (_isBusy) return;
            List<string> keys = GetStringList(msg, "keys");
            if (keys.Count == 0)
            {
                foreach (string k in _outdatedCaches.Keys) keys.Add(k);
            }

            if (keys.Count == 0)
            {
                PostToast("No hay instaladores descargados obsoletos para purgar.", "info");
                return;
            }

            long freedBytes = 0;
            int purgedCount = 0;
            for (int i = 0; i < keys.Count; i++)
            {
                OfflineCacheUpdateInfo info;
                if (_outdatedCaches.TryGetValue(keys[i], out info))
                {
                    string cacheDir = InstallerEngine.GetOfflineCacheDirForApp(info.App);
                    freedBytes += DeleteDirectoryContents(cacheDir);
                    try { if (Directory.Exists(cacheDir)) Directory.Delete(cacheDir, true); } catch { }
                    _outdatedCaches.Remove(keys[i]);
                    purgedCount++;
                }
            }

            double mb = freedBytes / (1024.0 * 1024.0);
            PostStateUpdate();
            string text = string.Format("Se purgaron {0} instalador(es) obsoleto(s) ({1:0.0} MB liberados).", purgedCount, mb);
            PostLog(text, "success");
            PostToast(text, "success");
        }

        private void HandlePurgeCache(bool includeOfflineCache)
        {
            if (_isBusy) return;
            long freedBytes = 0;

            freedBytes += DeleteDirectoryContents(Path.Combine(Path.GetTempPath(), "Qinstall"));
            if (includeOfflineCache)
            {
                freedBytes += DeleteDirectoryContents(Path.Combine(AppCatalog.GetLocalInstallersDirectory(), "cache"));
                _outdatedCaches.Clear();
            }

            double mb = freedBytes / (1024.0 * 1024.0);
            PostStateUpdate();
            string msg = string.Format("Cache limpiada correctamente ({0:0.0} MB liberados).", mb);
            PostLog(msg, "success");
            PostToast(msg, "success");
        }

        private static long DeleteDirectoryContents(string dir)
        {
            long bytes = 0;
            if (!Directory.Exists(dir)) return 0;
            try
            {
                string[] files = Directory.GetFiles(dir, "*", SearchOption.AllDirectories);
                for (int i = 0; i < files.Length; i++)
                {
                    try
                    {
                        FileInfo fi = new FileInfo(files[i]);
                        bytes += fi.Length;
                        fi.Delete();
                    }
                    catch { }
                }
                string[] dirs = Directory.GetDirectories(dir);
                for (int i = 0; i < dirs.Length; i++)
                {
                    try { Directory.Delete(dirs[i], true); } catch { }
                }
            }
            catch { }
            return bytes;
        }

        private void ReloadCatalogInternal()
        {
            _catalog = AppCatalog.LoadOrCreateDefault();
            _autoDiscoveredLocals.Clear();
            List<AppItem> extra = AppCatalog.DiscoverFolderLocalInstallers(_catalog);
            for (int i = 0; i < extra.Count; i++) _autoDiscoveredLocals.Add(extra[i]);
        }

        private List<AppItem> GetAllApps()
        {
            List<AppItem> all = new List<AppItem>();
            if (_catalog != null && _catalog.Apps != null) all.AddRange(_catalog.Apps);
            if (_autoDiscoveredLocals.Count > 0) all.AddRange(_autoDiscoveredLocals);
            return all;
        }

        private List<AppItem> ResolveRequestedApps(Dictionary<string, object> msg)
        {
            List<AppItem> selected = new List<AppItem>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            List<string> keys = GetStringList(msg, "keys");

            Dictionary<string, AppItem> map = new Dictionary<string, AppItem>(StringComparer.OrdinalIgnoreCase);
            List<AppItem> all = GetAllApps();
            for (int i = 0; i < all.Count; i++)
            {
                map[GetAppKey(all[i])] = all[i];
            }

            for (int i = 0; i < keys.Count; i++)
            {
                AppItem found;
                if (map.TryGetValue(keys[i], out found) && seen.Add(keys[i]))
                {
                    selected.Add(found);
                }
            }

            System.Collections.IEnumerable onlineRaw = msg.ContainsKey("onlineApps") ? msg["onlineApps"] as System.Collections.IEnumerable : null;
            if (onlineRaw != null && !(onlineRaw is string))
            {
                foreach (object entry in onlineRaw)
                {
                    Dictionary<string, object> d = entry as Dictionary<string, object>;
                    if (d == null) continue;
                    AppItem oa = new AppItem();
                    oa.Id = GetStr(d, "id");
                    oa.Name = GetStr(d, "name");
                    oa.Category = "Resultados Online (Winget)";
                    oa.Description = GetStr(d, "description");
                    oa.Source = "winget";
                    oa.Target = GetStr(d, "target");
                    oa.SilentArgs = string.Empty;
                    oa.Essential = false;
                    string k = GetAppKey(oa);
                    if (!string.IsNullOrWhiteSpace(oa.Target) && seen.Add(k))
                    {
                        selected.Add(oa);
                    }
                }
            }

            return selected;
        }

        private void PostStateUpdate()
        {
            List<AppItem> all = GetAllApps();
            List<object> appDtos = new List<object>();

            for (int i = 0; i < all.Count; i++)
            {
                AppItem app = all[i];
                string key = GetAppKey(app);
                bool installed = _installedKeys.Contains(key);
                bool hasOffline = InstallerEngine.HasOfflineCache(app);
                bool reqNet = InstallerEngine.AppRequiresInternet(app);
                string cachedVer = hasOffline ? InstallerEngine.GetCachedOfflineVersion(app) : string.Empty;
                long cachedSize = hasOffline ? InstallerEngine.GetOfflineCacheSizeBytes(app) : 0;
                string offlineBlockReason = InstallerEngine.GetOfflineBlockReason(app);

                OfflineCacheUpdateInfo upd;
                bool isOutdated = _outdatedCaches.TryGetValue(key, out upd);
                InstalledUpdateInfo appUpd = null;
                bool hasAppUpdate = installed && _availableUpdates.TryGetValue(key, out appUpd);

                appDtos.Add(new Dictionary<string, object>
                {
                    { "key", key },
                    { "id", app.Id ?? string.Empty },
                    { "name", app.Name ?? string.Empty },
                    { "category", string.IsNullOrWhiteSpace(app.Category) ? "Otros" : app.Category },
                    { "description", app.Description ?? string.Empty },
                    { "source", (app.Source ?? "winget").ToLowerInvariant() },
                    { "target", app.Target ?? string.Empty },
                    { "silentArgs", app.SilentArgs ?? string.Empty },
                    { "essential", app.Essential },
                    { "installed", installed },
                    { "hasOffline", hasOffline },
                    { "requiresInternet", reqNet },
                    { "cachedVersion", cachedVer ?? string.Empty },
                    { "cachedSizeBytes", cachedSize },
                    { "offlineBlocked", !string.IsNullOrEmpty(offlineBlockReason) },
                    { "offlineBlockReason", offlineBlockReason ?? string.Empty },
                    { "outdated", isOutdated },
                    { "latestVersion", isOutdated ? upd.LatestVersion : string.Empty },
                    { "hasUpdate", hasAppUpdate },
                    { "installedVersion", hasAppUpdate ? (appUpd.CurrentVersion ?? string.Empty) : string.Empty },
                    { "availableVersion", hasAppUpdate ? (appUpd.AvailableVersion ?? string.Empty) : string.Empty }
                });
            }

            Dictionary<string, object> statePayload = new Dictionary<string, object>
            {
                { "type", "stateUpdate" },
                { "apps", appDtos },
                { "storage", BuildStorageInfo() },
                { "env", new Dictionary<string, object>
                    {
                        { "appVersion", InstallerEngine.CurrentAppVersion },
                        { "hasInternet", _hasInternet },
                        { "networkLabel", _networkLabel ?? string.Empty },
                        { "wingetAvailable", _wingetAvailable },
                        { "wingetVersion", _wingetVersion },
                        { "wingetOfflineReady", InstallerEngine.HasOfflineWingetKit() },
                        { "wingetKitSizeBytes", InstallerEngine.GetOfflineWingetKitSizeBytes() },
                        { "isAdmin", InstallerEngine.IsAdministrator() },
                        { "localDir", AppCatalog.GetLocalInstallersDirectory() },
                        { "installedCount", _installedKeys.Count },
                        { "outdatedCount", _outdatedCaches.Count },
                        { "updatesCount", _availableUpdates.Count },
                        { "selfUpdate", BuildSelfUpdateDto() }
                    }
                }
            };
            Dictionary<string, object> portableProfiles = LoadPortableProfiles();
            if (portableProfiles != null)
            {
                statePayload["profiles"] = portableProfiles;
            }
            PostMessage(statePayload);
        }

        private Dictionary<string, object> BuildSelfUpdateDto()
        {
            if (_selfUpdateInfo == null)
            {
                return new Dictionary<string, object>
                {
                    { "available", false },
                    { "currentVersion", InstallerEngine.CurrentAppVersion },
                    { "latestVersion", InstallerEngine.CurrentAppVersion },
                    { "tagName", "v" + InstallerEngine.CurrentAppVersion },
                    { "releaseUrl", "https://github.com/" + InstallerEngine.GithubRepoSlug + "/releases/latest" },
                    { "notes", string.Empty }
                };
            }
            return new Dictionary<string, object>
            {
                { "available", _selfUpdateInfo.Available },
                { "currentVersion", _selfUpdateInfo.CurrentVersion ?? InstallerEngine.CurrentAppVersion },
                { "latestVersion", _selfUpdateInfo.LatestVersion ?? InstallerEngine.CurrentAppVersion },
                { "tagName", _selfUpdateInfo.TagName ?? ("v" + InstallerEngine.CurrentAppVersion) },
                { "releaseUrl", _selfUpdateInfo.ReleaseUrl ?? string.Empty },
                { "notes", _selfUpdateInfo.Notes ?? string.Empty }
            };
        }

        private void PostAppUpdated(AppItem app, bool installed, bool hasOffline, bool outdated, bool uncheck)
        {
            string key = GetAppKey(app);
            InstalledUpdateInfo appUpd = null;
            bool hasAppUpdate = installed && _availableUpdates.TryGetValue(key, out appUpd);
            PostMessage(new Dictionary<string, object>
            {
                { "type", "appUpdated" },
                { "key", key },
                { "installed", installed },
                { "hasOffline", hasOffline },
                { "requiresInternet", InstallerEngine.AppRequiresInternet(app) },
                { "cachedVersion", hasOffline ? InstallerEngine.GetCachedOfflineVersion(app) : string.Empty },
                { "cachedSizeBytes", hasOffline ? InstallerEngine.GetOfflineCacheSizeBytes(app) : 0 },
                { "outdated", outdated },
                { "hasUpdate", hasAppUpdate },
                { "installedVersion", hasAppUpdate ? (appUpd.CurrentVersion ?? string.Empty) : string.Empty },
                { "availableVersion", hasAppUpdate ? (appUpd.AvailableVersion ?? string.Empty) : string.Empty },
                { "updatesCount", _availableUpdates.Count },
                { "uncheck", uncheck }
            });
        }

        private void PostOutdatedAlert(Dictionary<string, OfflineCacheUpdateInfo> outdated)
        {
            List<object> items = new List<object>();
            foreach (KeyValuePair<string, OfflineCacheUpdateInfo> kv in outdated)
            {
                items.Add(new Dictionary<string, object>
                {
                    { "key", kv.Key },
                    { "name", kv.Value.App.Name },
                    { "localVersion", kv.Value.LocalVersion },
                    { "latestVersion", kv.Value.LatestVersion }
                });
            }
            PostMessage(new Dictionary<string, object>
            {
                { "type", "outdatedAlert" },
                { "items", items }
            });
        }

        private void PostSummary(List<InstallResult> results, bool isOfflineDownload)
        {
            int okCount = 0;
            int alreadyCount = 0;
            int failCount = 0;
            List<object> rows = new List<object>();

            for (int i = 0; i < results.Count; i++)
            {
                InstallResult r = results[i];
                string statusStr = "failed";
                if (r.Status == InstallStatus.Success) { okCount++; statusStr = "ok"; }
                else if (r.Status == InstallStatus.AlreadyInstalled) { alreadyCount++; statusStr = "already"; }
                else if (r.Status == InstallStatus.Cancelled) { statusStr = "cancelled"; }
                else { failCount++; }

                rows.Add(new Dictionary<string, object>
                {
                    { "name", r.App.Name },
                    { "status", statusStr },
                    { "message", r.Message }
                });
            }

            string headline = isOfflineDownload
                ? string.Format("Descarga offline finalizada — Guardadas: {0} | Fallidas: {1}", okCount + alreadyCount, failCount)
                : string.Format("Finalizado — Instaladas: {0} | Ya al dia: {1} | Fallidas: {2}", okCount, alreadyCount, failCount);

            PostProgress(false, "idle", 100, headline);
            PostMessage(new Dictionary<string, object>
            {
                { "type", "summary" },
                { "title", isOfflineDownload ? "Resumen de descarga offline" : "Resumen de instalacion" },
                { "headline", headline },
                { "hasFailures", failCount > 0 },
                { "items", rows }
            });
        }

        private void PostProgress(bool busy, string mode, int pct, string statusText)
        {
            PostMessage(new Dictionary<string, object>
            {
                { "type", "progress" },
                { "busy", busy },
                { "mode", mode },
                { "pct", Math.Max(0, Math.Min(100, pct)) },
                { "statusText", statusText ?? string.Empty }
            });
        }

        private void PostToast(string message, string level)
        {
            PostMessage(new Dictionary<string, object>
            {
                { "type", "toast" },
                { "message", message },
                { "level", level }
            });
        }

        private void OnEngineLog(string message)
        {
            string level = "info";
            if (message.StartsWith("[OK]")) level = "success";
            else if (message.StartsWith("[X]") || message.StartsWith("[!]")) level = "warn";
            PostLog(message, level);
        }

        private void OnDownloadProgress(int percent)
        {
            PostMessage(new Dictionary<string, object>
            {
                { "type", "downloadPct" },
                { "pct", percent }
            });
        }

        private void PostLog(string message, string level)
        {
            PostMessage(new Dictionary<string, object>
            {
                { "type", "log" },
                { "time", DateTime.Now.ToString("HH:mm:ss") },
                { "message", message ?? string.Empty },
                { "level", level ?? "info" }
            });
        }

        private void PostMessage(Dictionary<string, object> payload)
        {
            if (this.IsDisposed || _webView == null || _webView.IsDisposed) return;
            string jsonStr = _json.Serialize(payload);
            if (this.InvokeRequired)
            {
                try
                {
                    this.BeginInvoke(new Action<string>(SendRawJson), jsonStr);
                }
                catch { }
            }
            else
            {
                SendRawJson(jsonStr);
            }
        }

        private void SendRawJson(string jsonStr)
        {
            try
            {
                if (_webView != null && !_webView.IsDisposed && _webView.CoreWebView2 != null)
                {
                    _webView.CoreWebView2.PostWebMessageAsJson(jsonStr);
                }
            }
            catch
            {
            }
        }

        private bool HasCatalogId(string id)
        {
            if (_catalog == null || _catalog.Apps == null) return false;
            for (int i = 0; i < _catalog.Apps.Count; i++)
            {
                if (string.Equals(_catalog.Apps[i].Id, id, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string GetAppKey(AppItem app)
        {
            return (app.Id ?? app.Name ?? string.Empty) + "|" + (app.Target ?? string.Empty);
        }

        private static string GetStr(Dictionary<string, object> d, string key)
        {
            object v;
            return (d != null && d.TryGetValue(key, out v) && v != null) ? v.ToString() : string.Empty;
        }

        private static int GetInt(Dictionary<string, object> d, string key)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                int n;
                if (int.TryParse(v.ToString(), out n)) return n;
            }
            return 0;
        }

        private static bool GetBool(Dictionary<string, object> d, string key, bool defaultVal = false)
        {
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null)
            {
                if (v is bool) return (bool)v;
                bool b;
                if (bool.TryParse(v.ToString(), out b)) return b;
            }
            return defaultVal;
        }

        private static List<string> GetStringList(Dictionary<string, object> d, string key)
        {
            List<string> res = new List<string>();
            object v;
            if (d != null && d.TryGetValue(key, out v) && v != null && !(v is string))
            {
                System.Collections.IEnumerable seq = v as System.Collections.IEnumerable;
                if (seq != null)
                {
                    foreach (object item in seq)
                    {
                        if (item != null) res.Add(item.ToString());
                    }
                }
            }
            return res;
        }
    }
}
