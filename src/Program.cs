using System;
using System.IO;
using System.Net;
using System.Reflection;

using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

[assembly: AssemblyTitle("qInstall")]
[assembly: AssemblyProduct("qInstall")]
[assembly: AssemblyCompany("Juan Medina (Jmfu07)")]
[assembly: AssemblyCopyright("Copyright (C) 2026 Juan Medina (Jmfu07) - GNU GPLv3")]
[assembly: AssemblyVersion("1.1.2.0")]
[assembly: AssemblyFileVersion("1.1.2.0")]

namespace Qinstall
{
    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [STAThread]
        private static void Main()
        {
            try
            {
                SetProcessDPIAware();
            }
            catch
            {
            }

            CleanupOldSelfUpdateBinary();
            ScheduleUpdateConfirmation();

            // Habilitar exclusivamente TLS 1.3 y TLS 1.2 (descartando TLS 1.0/1.1 inseguros) en .NET Framework 4.8
            try
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)12288 | (SecurityProtocolType)3072;
            }
            catch
            {
                ServicePointManager.SecurityProtocol = (SecurityProtocolType)3072;
            }
            ServicePointManager.DefaultConnectionLimit = 32;
            ServicePointManager.Expect100Continue = false;

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (CanUseWebView2())
            {
                Application.Run(new WebViewForm());
            }
            else
            {
                Application.Run(new MainForm());
            }
        }

        private static System.Threading.Timer _updateConfirmTimer;

        // Si venimos de una auto-actualizacion, confirmar tras unos segundos de ejecucion estable:
        // se borra el marcador (cancela el rollback) y el .old de respaldo.
        private static void ScheduleUpdateConfirmation()
        {
            try
            {
                string marker = InstallerEngine.UpdatePendingMarkerPath();
                if (!File.Exists(marker)) return;
                _updateConfirmTimer = new System.Threading.Timer(delegate
                {
                    try
                    {
                        File.Delete(marker);
                        InstallerEngine.LogUpdate("Arranque confirmado correctamente.");
                        string baseDir = AppCatalog.GetAppBaseDirectory();
                        string[] oldFiles = Directory.GetFiles(baseDir, "*.exe.old");
                        for (int i = 0; i < oldFiles.Length; i++)
                        {
                            try { File.Delete(oldFiles[i]); } catch { }
                        }
                    }
                    catch { }
                    finally
                    {
                        try
                        {
                            if (_updateConfirmTimer != null)
                            {
                                _updateConfirmTimer.Dispose();
                                _updateConfirmTimer = null;
                            }
                        }
                        catch { }
                    }
                }, null, 6000, System.Threading.Timeout.Infinite);
            }
            catch { }
        }

        private static void CleanupOldSelfUpdateBinary()
        {
            try
            {
                // Mientras haya una actualizacion pendiente de confirmar, conservar el .old para el rollback
                if (File.Exists(InstallerEngine.UpdatePendingMarkerPath())) return;
                string baseDir = AppCatalog.GetAppBaseDirectory();
                if (string.IsNullOrEmpty(baseDir) || !Directory.Exists(baseDir)) return;
                string[] oldFiles = Directory.GetFiles(baseDir, "*.exe.old");
                for (int i = 0; i < oldFiles.Length; i++)
                {
                    try { File.Delete(oldFiles[i]); } catch { }
                }
            }
            catch
            {
            }
        }

        private static bool CanUseWebView2()
        {
            try
            {
                string uiIndex = Path.Combine(AppCatalog.GetAppBaseDirectory(), "ui", "index.html");
                if (!File.Exists(uiIndex)) return false;

                string ver = CoreWebView2Environment.GetAvailableBrowserVersionString();
                return !string.IsNullOrWhiteSpace(ver);
            }
            catch
            {
                return false;
            }
        }
    }
}
