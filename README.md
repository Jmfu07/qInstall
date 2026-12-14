<div align="center">

  <img src="ui/icons/qinstall_logo.svg" alt="qInstall Logo" width="108" height="108" />

  <h1><code>qInstall</code></h1>

  <p>
    <b>Instalador por lotes 100% portable para Pendrives USB, Tarjetas SD y Discos / SSD Externos en Windows 10 / 11</b><br />
    <sub>Alternativa moderna, visual y online/offline a Ninite · Pensada para post-formateo, Windows LTSC, soporte técnico y despliegue rápido</sub>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Plataforma-Windows%2010%20%7C%2011%20(x64)-0078D4?style=for-the-badge&logo=windows&logoColor=white" alt="Windows 10/11" />
    <img src="https://img.shields.io/badge/Modo-100%25%20Portable%20USB%20%7C%20SD%20%7C%20SSD%20Ext-8B5CF6?style=for-the-badge" alt="100% Portable USB SD SSD Externo" />
    <img src="https://img.shields.io/badge/Cat%C3%A1logo-151%20Apps%20%C2%B7%2015%20Categor%C3%ADas-10B981?style=for-the-badge" alt="151 Apps" />
    <img src="https://img.shields.io/badge/Motor-.NET%204.8%20%2B%20WebView2-06B6D4?style=for-the-badge&logo=dotnet&logoColor=white" alt=".NET 4.8 + WebView2" />
    <img src="https://img.shields.io/badge/Licencia-GNU%20GPLv3-F59E0B?style=for-the-badge&logo=gnu&logoColor=white" alt="Licencia GNU GPLv3" />
  </p>

  <p>
    <img src="ui/icons/chrome.png" width="26" />&nbsp;
    <img src="ui/icons/firefox.png" width="26" />&nbsp;
    <img src="ui/icons/protonvpn.png" width="26" />&nbsp;
    <img src="ui/icons/bitdefender.png" width="26" />&nbsp;
    <img src="ui/icons/vscode.png" width="26" />&nbsp;
    <img src="ui/icons/jetbrains_toolbox.png" width="26" />&nbsp;
    <img src="ui/icons/chatgpt.png" width="26" />&nbsp;
    <img src="ui/icons/claude.png" width="26" />&nbsp;
    <img src="ui/icons/gemini.png" width="26" />&nbsp;
    <img src="ui/icons/nvidia_app.png" width="26" />&nbsp;
    <img src="ui/icons/amd_autodetect.png" width="26" />&nbsp;
    <img src="ui/icons/office.png" width="26" />&nbsp;
    <img src="ui/icons/discord.png" width="26" />&nbsp;
    <img src="ui/icons/steam.png" width="26" />&nbsp;
    <img src="ui/icons/xbox_app.png" width="26" />&nbsp;
    <img src="ui/icons/7zip.png" width="26" />
  </p>

</div>

---

## ✨ ¿Qué hace diferente a `qInstall`?

> [!IMPORTANT]
> **`qInstall` es 100% portable y está diseñado para medios extraíbles (`Pendrives USB`, `Memorias SD` y `Discos Duros / SSD Externos`):** no necesita instalación previa en Windows, protege tus discos del sistema bloqueando copias accidentales sobre unidades donde esté instalado **Windows o Linux**, y gestiona todo desde su interfaz gráfica.

| Pilar | Cómo funciona |
| :--- | :--- |
| 💾 **Panel `Almacenamiento` seguro** | Copia `qInstall` limpio únicamente a **pendrives USB, tarjetas SD o discos/SSD externos** (excluyendo discos internos y particiones con Windows o Linux), revisa el espacio libre en vivo y gestiona el kit offline de **Winget** (`local\winget\`). |
| 🎒 **Perfiles inteligentes + Exportar/Importar** | Incluye 2 perfiles universales rápidos (**Básico Post-Formateo** y **Windows LTSC**) con **vista previa instantánea en chips** al pasar el ratón, filtro rápido **Seleccionadas (N)** y **Mis Perfiles** para crear tus propios perfiles en `profiles.json` y **exportarlos / importarlos** en `.json`. |
| 🎨 **Tabla rápida + Navegación Lateral o Superior** | Vista de **Tabla densa** con acciones en 1 clic, **161 íconos locales**, botón `×` de limpieza en búsqueda, **Modo Oscuro / Claro / Sistema**, barra **Nyan Cat** fluida al 100% real y navegación de categorías configurable en **Ajustes** (**Barra Lateral Izquierda** con contadores o **Barra Superior de 1 fila** con flechas y rueda del ratón). |
| ⚡ **Descarga Turbo + Avisos del Pendrive** | Baja instaladores offline a `local\cache\` con **4 conexiones paralelas + 2 apps simultáneas** y verificación **SHA-256**. Al conectar el USB con Internet, muestra un **banner directo** arriba del catálogo para **actualizar todos los ejecutables obsoletos del pendrive en 1 clic**. |
| 🔄 **Auto-actualización blindada** | Se actualiza desde **GitHub Releases** usando exclusivamente **HTTPS (TLS 1.2 / 1.3)** con lista blanca de dominios oficiales, verificación **SHA-256** contra `SHA256SUMS.txt`, extracción protegida contra *Zip Slip*, **rollback automático** a `.exe.old` si la nueva versión falla al arrancar, registro en `local\update.log` y preservación intacta de `profiles.json`, apps personalizadas y `local\`. |
| 🌐 **Detección real de Ethernet y Wi-Fi** | Sondeo paralelo multi-endpoint + respaldo HTTP (compatible con proxies/firewalls) que detecta al instante conexiones por cable **Ethernet** (PCIe/USB GbE) y **Wi-Fi (con SSID)**, mostrando el icono y etiqueta exacta en la cabecera. |
| 🧹 **Desinstalador Universal + Office C2R** | Desinstala cualquier app desde la tabla o clic derecho: **Office Click-to-Run** dedicado (`ODT` + `OfficeClickToRun`), **Winget**, **ID real ARP/MSIX**, **Microsoft Store (`Remove-AppxPackage`)**, **Registro nativo (100% offline)** y herramientas `.zip`. |
| 🪟 **Respaldo nativo automático** | Si abres el pendrive en un Windows recién instalado sin *WebView2 Runtime*, `qInstall` cae limpiamente a su interfaz clásica nativa WinForms (`MainForm`). |

---

## 📏 Requisitos del Sistema, Espacio y Seguridad

> [!WARNING]
> **Unidades permitidas para copia portable:** únicamente **pendrives USB, tarjetas SD/MMC y discos duros o SSD externos** con al menos **`2 GB`** de capacidad total y espacio libre (**`4 GB+` recomendados**, `16 GB+` para colecciones offline grandes). Las unidades internas y cualquier unidad con **Windows o Linux** instalado quedan bloqueadas automáticamente.

- **Sistema Operativo:** Windows 10 (`1809+`, incluido **Windows 10/11 LTSC**) o Windows 11 (`64-bit`), ejecutado con permisos UAC de Administrador.
- **Sin dependencias externas:** Compilado sobre `.NET Framework 4.8` + librerías `WebView2` embebidas. Incluye instalador multicapa de **Winget + dependencias** (con kit reutilizable offline en `local\winget\`) y herramientas auto-cerrables para **Microsoft Store** y **drivers AMD/NVIDIA** (sin bloquear la app esperando cerrar consolas).
- **Aislamiento de seguridad WebView2:** Navegación bloqueada exclusivamente al origen virtual `https://qinstall.local/`, bloqueo de ventanas emergentes y validación estricta de origen en cada mensaje hacia el puente C#.

> [!NOTE]
> **⚡ Prueba real de campo:** `qInstall` fue verificado en una **memoria USB Patriot de 4 GB (USB 2.0)** llenando los 4 GB de instaladores offline en **~30 minutos** sobre una conexión de 40 Mbps, gracias a que la **Descarga Turbo** ensambla primero en `%TEMP%` y escribe de una sola pasada al pendrive.

---

## 📦 Catálogo Curado (`151 Apps` · `15 Categorías`)

Catálogo depurado sin duplicados ni software obsoleto, con IDs verificados en `winget` / `msstore`:

### 🌐 Navegadores, 💬 Comunicación & 🛡️ Seguridad y VPN
| Categoría | Aplicaciones incluidas |
| :--- | :--- |
| **Navegadores (6)** | <img src="ui/icons/chrome.png" width="16" align="absmiddle" /> Google Chrome · <img src="ui/icons/firefox.png" width="16" align="absmiddle" /> Mozilla Firefox · <img src="ui/icons/brave.png" width="16" align="absmiddle" /> Brave · <img src="ui/icons/operagx.png" width="16" align="absmiddle" /> Opera GX · <img src="ui/icons/vivaldi.png" width="16" align="absmiddle" /> Vivaldi · <img src="ui/icons/librewolf.png" width="16" align="absmiddle" /> LibreWolf |
| **Comunicación (7)** | <img src="ui/icons/discord.png" width="16" align="absmiddle" /> Discord · <img src="ui/icons/whatsapp.png" width="16" align="absmiddle" /> WhatsApp *(MS Store)* · <img src="ui/icons/telegram.png" width="16" align="absmiddle" /> Telegram Desktop · <img src="ui/icons/zoom.png" width="16" align="absmiddle" /> Zoom Workplace · <img src="ui/icons/slack.png" width="16" align="absmiddle" /> Slack · <img src="ui/icons/signal.png" width="16" align="absmiddle" /> Signal · <img src="ui/icons/thunderbird.png" width="16" align="absmiddle" /> Mozilla Thunderbird |
| **Seguridad y VPN (13)** | <img src="ui/icons/bitdefender.png" width="16" align="absmiddle" /> Bitdefender Antivirus · <img src="ui/icons/eset_nod32.png" width="16" align="absmiddle" /> ESET NOD32 · <img src="ui/icons/malwarebytes.png" width="16" align="absmiddle" /> Malwarebytes · <img src="ui/icons/adwcleaner.png" width="16" align="absmiddle" /> AdwCleaner · <img src="ui/icons/bitwarden.png" width="16" align="absmiddle" /> Bitwarden · <img src="ui/icons/keepassxc.png" width="16" align="absmiddle" /> KeePassXC · <img src="ui/icons/protonvpn.png" width="16" align="absmiddle" /> Proton VPN · <img src="ui/icons/mullvad.png" width="16" align="absmiddle" /> Mullvad VPN · <img src="ui/icons/cloudflare_warp.png" width="16" align="absmiddle" /> Cloudflare WARP · <img src="ui/icons/wireguard.png" width="16" align="absmiddle" /> WireGuard · <img src="ui/icons/tailscale.png" width="16" align="absmiddle" /> Tailscale · <img src="ui/icons/nordvpn.png" width="16" align="absmiddle" /> NordVPN · <img src="ui/icons/windscribe.png" width="16" align="absmiddle" /> Windscribe |

### 🛠️ Técnico, Drivers (Actuales y Legacy), Reparación & Optimización
| Categoría | Aplicaciones incluidas |
| :--- | :--- |
| **Soporte y Drivers (18)** | <img src="ui/icons/restore_point.png" width="16" align="absmiddle" /> Punto de Restauración · <img src="ui/icons/amd_autodetect.png" width="16" align="absmiddle" /> AMD Adrenalin + Chipset *(Auto-Detect)* · <img src="ui/icons/amd_autodetect.png" width="16" align="absmiddle" /> AMD Radeon Antiguas *(Legacy HD / R5-R9)* · <img src="ui/icons/nvcleanstall.png" width="16" align="absmiddle" /> NVCleanstall · <img src="ui/icons/nvidia_app.png" width="16" align="absmiddle" /> NVIDIA App, PhysX & GeForce Antiguas *(Legacy)* · <img src="ui/icons/intel_dsa.png" width="16" align="absmiddle" /> Intel DSA · <img src="ui/icons/sdio.png" width="16" align="absmiddle" /> SDIO · <img src="ui/icons/ddu.png" width="16" align="absmiddle" /> DDU · <img src="ui/icons/hwinfo.png" width="16" align="absmiddle" /> HWiNFO64 · <img src="ui/icons/gpuz.png" width="16" align="absmiddle" /> GPU-Z · <img src="ui/icons/cpuz.png" width="16" align="absmiddle" /> CPU-Z · <img src="ui/icons/crystaldisk.png" width="16" align="absmiddle" /> CrystalDiskInfo · <img src="ui/icons/nzxt_cam.png" width="16" align="absmiddle" /> NZXT CAM · <img src="ui/icons/msi_afterburner.png" width="16" align="absmiddle" /> MSI Afterburner · <img src="ui/icons/anydesk.png" width="16" align="absmiddle" /> AnyDesk · <img src="ui/icons/parsec.png" width="16" align="absmiddle" /> Parsec |
| **Utilidades (8)** | <img src="ui/icons/7zip.png" width="16" align="absmiddle" /> 7-Zip · <img src="ui/icons/winrar.png" width="16" align="absmiddle" /> WinRAR · <img src="ui/icons/qbittorrent.png" width="16" align="absmiddle" /> qBittorrent · <img src="ui/icons/everything.png" width="16" align="absmiddle" /> Everything · <img src="ui/icons/powertoys.png" width="16" align="absmiddle" /> PowerToys · <img src="ui/icons/rufus.png" width="16" align="absmiddle" /> Rufus · <img src="ui/icons/wiztree.png" width="16" align="absmiddle" /> WizTree · <img src="ui/icons/msstore_install.png" width="16" align="absmiddle" /> Instalar/Reparar Microsoft Store *(auto-cierre)* |
| **Optimización (9)** | <img src="ui/icons/winutil.png" width="16" align="absmiddle" /> Chris Titus WinUtil · <img src="ui/icons/revios_setup.png" width="16" align="absmiddle" /> ReviOS *(AME + Playbook)* · <img src="ui/icons/shutup10.png" width="16" align="absmiddle" /> O&O ShutUp10++ · <img src="ui/icons/winaero.png" width="16" align="absmiddle" /> Winaero Tweaker · <img src="ui/icons/bleachbit.png" width="16" align="absmiddle" /> BleachBit · <img src="ui/icons/revo.png" width="16" align="absmiddle" /> Revo Uninstaller · <img src="ui/icons/autoruns.png" width="16" align="absmiddle" /> Autoruns · <img src="ui/icons/processlasso.png" width="16" align="absmiddle" /> Process Lasso · <img src="ui/icons/windhawk.png" width="16" align="absmiddle" /> Windhawk |
| **Arranque y Reparación (6)** | <img src="ui/icons/ventoy.png" width="16" align="absmiddle" /> Ventoy · <img src="ui/icons/diskgenius.png" width="16" align="absmiddle" /> DiskGenius · <img src="ui/icons/minitool_partition.png" width="16" align="absmiddle" /> MiniTool Partition Wizard · <img src="ui/icons/efibooteditor.png" width="16" align="absmiddle" /> EFI Boot Editor · <img src="ui/icons/repair_dism_sfc.png" width="16" align="absmiddle" /> DISM + SFC · <img src="ui/icons/backup_bcd.png" width="16" align="absmiddle" /> Respaldo BCD |

### 🤖 IA, 💻 IDEs & Desarrollo
| Categoría | Aplicaciones incluidas |
| :--- | :--- |
| **IA y Agentes (14)** | <img src="ui/icons/chatgpt.png" width="16" align="absmiddle" /> ChatGPT & Codex CLI · <img src="ui/icons/claude.png" width="16" align="absmiddle" /> Claude Desktop & Claude Code · <img src="ui/icons/gemini.png" width="16" align="absmiddle" /> Google Gemini & Gemini CLI · <img src="ui/icons/antigravity.png" width="16" align="absmiddle" /> Google Antigravity · <img src="ui/icons/opencode.png" width="16" align="absmiddle" /> OpenCode Desktop · <img src="ui/icons/copilot.png" width="16" align="absmiddle" /> GitHub Copilot · <img src="ui/icons/cursor.png" width="16" align="absmiddle" /> Cursor · <img src="ui/icons/windsurf.png" width="16" align="absmiddle" /> Windsurf (Devin) · <img src="ui/icons/ollama.png" width="16" align="absmiddle" /> Ollama · <img src="ui/icons/lmstudio.png" width="16" align="absmiddle" /> LM Studio · <img src="ui/icons/comfyui.png" width="16" align="absmiddle" /> ComfyUI |
| **IDEs y JetBrains (15)** | <img src="ui/icons/jetbrains_toolbox.png" width="16" align="absmiddle" /> JetBrains Toolbox · <img src="ui/icons/intellij.png" width="16" align="absmiddle" /> IntelliJ IDEA Community · <img src="ui/icons/pycharm.png" width="16" align="absmiddle" /> PyCharm Community · <img src="ui/icons/vs2022_community.png" width="16" align="absmiddle" /> Visual Studio 2022 · <img src="ui/icons/android_studio.png" width="16" align="absmiddle" /> Android Studio · <img src="ui/icons/eclipse.png" width="16" align="absmiddle" /> Eclipse *(Java/Web & C/C++)* · <img src="ui/icons/sublime_text.png" width="16" align="absmiddle" /> Sublime Text 4 · <img src="ui/icons/zed.png" width="16" align="absmiddle" /> Zed · <img src="ui/icons/neovim.png" width="16" align="absmiddle" /> Neovim · <img src="ui/icons/devcpp.png" width="16" align="absmiddle" /> Embarcadero Dev-C++ · <img src="ui/icons/codeblocks.png" width="16" align="absmiddle" /> Code::Blocks *(MinGW)* · <img src="ui/icons/arduino_ide.png" width="16" align="absmiddle" /> Arduino IDE 2 · <img src="ui/icons/godot.png" width="16" align="absmiddle" /> Godot Engine · <img src="ui/icons/unity_hub.png" width="16" align="absmiddle" /> Unity Hub |
| **Desarrollo (10)** | <img src="ui/icons/vscode.png" width="16" align="absmiddle" /> VS Code · <img src="ui/icons/github_desktop.png" width="16" align="absmiddle" /> GitHub Desktop · <img src="ui/icons/git.png" width="16" align="absmiddle" /> Git · <img src="ui/icons/notepadpp.png" width="16" align="absmiddle" /> Notepad++ · <img src="ui/icons/windows_terminal.png" width="16" align="absmiddle" /> Windows Terminal · <img src="ui/icons/python.png" width="16" align="absmiddle" /> Python 3.12 · <img src="ui/icons/nodejs.png" width="16" align="absmiddle" /> Node.js LTS · <img src="ui/icons/postman.png" width="16" align="absmiddle" /> Postman · <img src="ui/icons/dbeaver.png" width="16" align="absmiddle" /> DBeaver Community · <img src="ui/icons/docker_desktop.png" width="16" align="absmiddle" /> Docker Desktop |

### 📄 Oficina, 🎬 Multimedia, 🎮 Juegos (PC & LTSC), ⚙️ Runtimes & ☕ Java
| Categoría | Aplicaciones incluidas |
| :--- | :--- |
| **Oficina (10)** | <img src="ui/icons/office.png" width="16" align="absmiddle" /> Microsoft Office `2024` / `2021` / `2019` / `2016` *(ODT)* · <img src="ui/icons/libreoffice.png" width="16" align="absmiddle" /> LibreOffice · <img src="ui/icons/pdfgear.png" width="16" align="absmiddle" /> PDFgear · <img src="ui/icons/sumatrapdf.png" width="16" align="absmiddle" /> SumatraPDF · <img src="ui/icons/adobereader.png" width="16" align="absmiddle" /> Adobe Acrobat Reader · <img src="ui/icons/obsidian.png" width="16" align="absmiddle" /> Obsidian · <img src="ui/icons/google_drive.png" width="16" align="absmiddle" /> Google Drive |
| **Multimedia (14)** | <img src="ui/icons/vlc.png" width="16" align="absmiddle" /> VLC · <img src="ui/icons/spotify.png" width="16" align="absmiddle" /> Spotify · <img src="ui/icons/obs.png" width="16" align="absmiddle" /> OBS Studio · <img src="ui/icons/audacity.png" width="16" align="absmiddle" /> Audacity · <img src="ui/icons/sharex.png" width="16" align="absmiddle" /> ShareX · <img src="ui/icons/handbrake.png" width="16" align="absmiddle" /> HandBrake · <img src="ui/icons/kdenlive.png" width="16" align="absmiddle" /> Kdenlive · <img src="ui/icons/capcut.png" width="16" align="absmiddle" /> CapCut · <img src="ui/icons/adobe_cc.png" width="16" align="absmiddle" /> Adobe Creative Cloud · <img src="ui/icons/gimp.png" width="16" align="absmiddle" /> GIMP · <img src="ui/icons/paintnet.png" width="16" align="absmiddle" /> Paint.NET · <img src="ui/icons/inkscape.png" width="16" align="absmiddle" /> Inkscape · <img src="ui/icons/krita.png" width="16" align="absmiddle" /> Krita · <img src="ui/icons/blender.png" width="16" align="absmiddle" /> Blender |
| **Juegos (11)** | <img src="ui/icons/steam.png" width="16" align="absmiddle" /> Steam · <img src="ui/icons/epic.png" width="16" align="absmiddle" /> Epic Games · <img src="ui/icons/gog_galaxy.png" width="16" align="absmiddle" /> GOG Galaxy · <img src="ui/icons/ea_app.png" width="16" align="absmiddle" /> EA App · <img src="ui/icons/ubisoft_connect.png" width="16" align="absmiddle" /> Ubisoft Connect · <img src="ui/icons/battlenet.png" width="16" align="absmiddle" /> Battle.net · <img src="ui/icons/playnite.png" width="16" align="absmiddle" /> Playnite · <img src="ui/icons/minecraft_launcher.png" width="16" align="absmiddle" /> Minecraft Launcher · <img src="ui/icons/xbox_app.png" width="16" align="absmiddle" /> Xbox App *(LTSC)* · <img src="ui/icons/xbox_app.png" width="16" align="absmiddle" /> Xbox Game Bar *(LTSC)* · <img src="ui/icons/xbox_app.png" width="16" align="absmiddle" /> Xbox Gaming Services *(LTSC)* |
| **Runtimes (6)** | <img src="ui/icons/vcredist.png" width="16" align="absmiddle" /> Visual C++ AIO *(2005–2022)* · <img src="ui/icons/directx.png" width="16" align="absmiddle" /> DirectX Runtime · <img src="ui/icons/dotnet.png" width="16" align="absmiddle" /> .NET Desktop Runtime `8 LTS` / `10 LTS` / `11` · <img src="ui/icons/webview2.png" width="16" align="absmiddle" /> WebView2 Runtime |
| **Java (4)** | <img src="ui/icons/java.png" width="16" align="absmiddle" /> Java 8 *(Oracle JRE)* · <img src="ui/icons/temurin.png" width="16" align="absmiddle" /> Eclipse Temurin JDK `17 LTS` / `21 LTS` · <img src="ui/icons/java.png" width="16" align="absmiddle" /> Oracle JDK `25 LTS` |

---

## 🤫 Parámetros Silenciosos Explicados

> [!TIP]
> Con **Instalación silenciosa** activada, los programas se instalan solos en segundo plano sin asistentes interactivos. En apps de **Winget** (`--silent`) y en **instaladores descargados offline** (`.yaml` automático) `qInstall` lo configura solo.

Cuando agregas un instalador propio con **`+ Local`**, puedes elegir una plantilla rápida según el fabricante:

| Tipo de instalador | Parámetro recomendado | Ejemplo común |
| :--- | :--- | :--- |
| **NSIS** | `/S` | 7-Zip, VLC, Notepad++, Dev-C++ |
| **Inno Setup** | `/VERYSILENT /NORESTART` | Utilidades e instaladores independientes |
| **Windows Installer (`.msi`)** | `/qn /norestart` | *Automático si lo dejas en blanco* |
| **Microsoft / WiX / Burn** | `/quiet /norestart` | Runtimes e instaladores oficiales |
| **Instalación guiada normal** | *(Dejar vacío)* | Abre el asistente habitual del programa |

---

## ⌨️ Atajos y Controles Rápidos

- <kbd>/</kbd> — Enfocar instantáneamente la barra de búsqueda (con botón `×` para limpiar).
- <kbd>Enter</kbd> *(en el buscador)* — Lanzar búsqueda directa en el repositorio online de Winget.
- <kbd>Esc</kbd> — Limpiar búsqueda o cerrar cualquier menú / ventana modal abierta.
- **Clic derecho sobre una app** — **Desinstalar** *(si ya está instalada)*, **Actualizar / Reemplazar caché** o **Quitar del catálogo**.
- **Ajustes (`⚙`) → Navegación de Categorías** — Alternar al instante entre **Lateral** (sidebar izquierda) y **Superior** (barra de 1 sola fila con flechas y scroll con rueda).

---

## 🚀 Cómo llevarlo en tu Pendrive USB, SD o Disco Externo

1. Abre **`Qinstall.exe`**.
2. Pulsa arriba a la derecha en **`Almacenamiento`**.
3. En **Copiar qInstall a Otra Unidad**, selecciona tu **pendrive USB, tarjeta SD o disco/SSD externo** (mínimo **2 GB**, recomendado **4 GB+**) y pulsa **`Copiar a unidad`**.

<details>
<summary><b>📂 Ver estructura portable que viaja en tu unidad</b></summary>

```text
Qinstall/
├── Qinstall.exe                        # Ejecutable principal (x64, UAC Admin, Per-Monitor DPI)
├── Microsoft.Web.WebView2.Core.dll     # Motor WebView2 embebido
├── Microsoft.Web.WebView2.WinForms.dll
├── WebView2Loader.dll
├── apps.json                           # Catálogo editable de 151 aplicaciones
├── profiles.json                       # Tus perfiles propios y ajustes portables
├── ui/                                 # Interfaz 100% offline + 161 íconos en ui/icons/
├── office/                             # Microsoft Office Deployment Tool (setup.exe + XMLs 2016-2024)
└── local/                              # Instaladores locales, kit Winget (local/winget/), caché (local/cache/) y update.log
```

</details>

<details>
<summary><b>🧩 Compilación QA y Publicación Local de Releases (Desarrollo)</b></summary>

No requiere instalar Visual Studio ni SDKs externos; usa `csc.exe` nativo de `.NET Framework 4.8` incluido en Windows:

```powershell
# Ejecutar las 16 pruebas automatizadas de contrato C#/JS y actualizar Qinstall.exe
powershell -NoProfile -ExecutionPolicy Bypass -File ".\.agents\skills\thorough-code-testing\scripts\verify_qinstall.ps1" -UpdateExe

# Empaquetar ZIP portable + SHA256SUMS.txt y publicar Release en GitHub (usa release-notes/<tag>.md)
powershell -NoProfile -ExecutionPolicy Bypass -File ".\release.ps1" -Tag v1.1.2
```

</details>

---

## 📄 Licencia

Este proyecto está protegido bajo la licencia **[GNU General Public License v3.0 (GPLv3)](LICENSE)**.

- **Autor:** Juan Medina (`Jmfu07`) · Copyright © 2026
- Puedes usar, estudiar y compartir `qInstall` libremente.
- **No está permitido apropiarse del código, redistribuirlo en versión cerrada ni vender copias sin liberar el código fuente bajo la misma licencia GPLv3 y conservar los avisos originales de autoría y copyright.**

