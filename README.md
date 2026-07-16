# Custom Desktop Sidebar

An elegant, glassmorphic desktop widget sidebar for Windows. It runs inside a borderless Microsoft Edge App window and is orchestrated by a PowerShell background controller that utilizes Win32 APIs to attach it directly to the Windows Desktop Wallpaper (WorkerW layer) or display it as a topmost interactive overlay.

## Features

- 🖥️ **Dual Modes (via System Tray)**:
  - **Wallpaper Mode**: Attaches the sidebar behind your desktop icons directly on the wallpaper layer (`WorkerW`).
  - **Interactive Mode**: Puts the sidebar as a topmost window that is fully clickable and interactive.
- 📰 **RSS News Feed**:
  - Dynamically fetches, caches, and aggregates news articles from customizable feeds.
  - Filter news articles by source.
  - Adjustable auto-refresh rate.
- 🔗 **Quick Web Shortcuts**:
  - Manage and launch your favorite websites with a single click.
  - Add, edit, or delete links from the UI or settings tab.
- 🌤️ **Widgets**:
  - **Detailed Weather Forecast**: Automatically displays current conditions, temperature, humidity, and wind speed.
  - **Quick Notes (Scratchpad)**: Auto-saving note-taking area for rapid jotting of thoughts, URLs, or to-dos.
- 🎨 **Curated Theme Options**:
  - **Glassmorphic Dark**: Semi-transparent, blur-backed dark aesthetics.
  - **Glassmorphic Light**: Bright, clean glass styling.
  - **Solid Windows Dark**: High-contrast solid dark mode.
  - **Cyberpunk Neon**: Sleek, vibrant neon aesthetics.
- ⚙️ **Comprehensive Settings**: Fully customize feeds, shortcuts, display modes, and reset configuration.

---

## File Structure

- [`sidebar.html`](file:///c:/Users/filip/.gemini/antigravity-ide/scratch/CustomSidebar/sidebar.html) - Main layout structure for the sidebar app.
- [`sidebar.css`](file:///c:/Users/filip/.gemini/antigravity-ide/scratch/CustomSidebar/sidebar.css) - Advanced CSS styling implementing custom themes, layouts, animations, and glassmorphism.
- [`sidebar.js`](file:///c:/Users/filip/.gemini/antigravity-ide/scratch/CustomSidebar/sidebar.js) - App logic handling RSS feed aggregation, local storage settings, weather API integrations, notes saving, and UI state.
- [`launch.ps1`](file:///c:/Users/filip/.gemini/antigravity-ide/scratch/CustomSidebar/launch.ps1) - The main PowerShell controller script. Pinpoints the sidebar window, strips window borders, manages Win32 parent relationships, and hosts the System Tray notification icon.
- [`create_shortcut.ps1`](file:///c:/Users/filip/.gemini/antigravity-ide/scratch/CustomSidebar/create_shortcut.ps1) - Helper script to quickly generate a desktop shortcut to launch the sidebar invisibly in the background.

---

## Quick Start

### 1. Initialize Git & Clone (Optional)
If you haven't yet, clone this repository locally:
```bash
git clone <repository-ssh-or-https-url>
cd CustomSidebar
```

### 2. Create the Desktop Launcher
To start the sidebar easily, right-click [`create_shortcut.ps1`](file:///c:/Users/filip/.gemini/antigravity-ide/scratch/CustomSidebar/create_shortcut.ps1) and select **Run with PowerShell**, or execute:
```powershell
.\create_shortcut.ps1
```
This creates a **Custom Sidebar** shortcut on your Windows Desktop.

### 3. Launching
- Double-click the **Custom Sidebar** icon on your Desktop.
- The sidebar will load in the background. An icon will appear in your system tray (notification area).

### 4. Switch Display Modes
- Locate the sidebar icon in the **System Tray**.
- Right-click the icon to:
  - Toggle between **Wallpaper Mode** and **Interactive Mode**.
  - Access settings or **Exit** the sidebar completely.
